import { ObjectId, type Collection, type WithId } from "mongodb";

import { etlCol, hrCol } from "@/lib/db";
import { readDriver } from "@/app/recruitment/_lib/drivers/master";
import { nextSeq } from "@/lib/db/counters";
import { todayInBangkok } from "@/lib/record-case-flow";
import {
  isHiredStatus,
  normalizeStatus,
  type ApplicationStatus,
} from "@/app/recruitment/_lib/types";
import { fullNameOf } from "@/app/recruitment/_lib/applications";
import {
  BRANCHES,
  CANCEL_REASONS,
  CUSTOMERS,
  LINKABLE_STATUSES,
  MAX_HEADCOUNT,
  OTHER,
  POSITIONS,
  isMixerBranch,
  isRequisitionStatus,
  type CancelReason,
  type HireType,
  type ReplaceReason,
  type Requisition,
  type RequisitionPatch,
  type RequisitionPosition,
  type RequisitionStatus,
} from "./types";
import type { Onboarding } from "./onboarding";
import { updateDriverPlacement } from "@/app/recruitment/_lib/drivers/registry";
import { placementOf } from "./placement";
import { isIssuedDriverCode, syncRegistryFromRequisition } from "./registry-sync";
import { loadBranchCustomers } from "./options";

/**
 * ชั้นข้อมูลของ “ขอสรรหา” — **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 * (เรียกจาก `page.tsx` กับ `app/api/recruitment/requisitions/**` เท่านั้น
 * client ยิงผ่าน API — ห้าม import จาก client component)
 *
 * | คอลเลกชัน | เก็บอะไร |
 * |---|---|
 * | `hr_service.recruitment_requests` | ตัวคำขอ + ผู้สมัครที่ผูกไว้ + ประวัติ |
 * | `hr_service.recruitment_counters` | ตัวนับเลขที่รายเดือน (**ใช้ร่วมกับใบสมัคร** คนละคีย์ `_id`) |
 *
 * อ่านอีกสองที่แบบ **ยืมมาอ่านเฉย ๆ**: `hr_service.master_driver` (ชื่อ พจส.
 * ของครูฝึก/คนที่ถูกแทน) และ `Boom_ETL.vehicles` (รถ) — เก็บ**สำเนา**ชื่อกับ
 * ทะเบียนลงในคำขอ ไม่ใช่เก็บแค่รหัสแล้ว join ตอนอ่าน เพราะทะเบียนเปลี่ยนชื่อ/
 * ปลดรถได้ แต่คำขอต้องอ่านได้เหมือนวันที่แจ้ง · **ห้ามเขียนลง `Boom_ETL`**
 */

/**
 * จำนวนที่ดึงมาแสดงบนหน้าจอ — ค้นหา/กรองทำฝั่ง client บนชุดนี้
 * (ขยายจาก 500 ตอนนำเข้าไฟล์ Onboarding ปี 2026 ซึ่งมี 552 คนในไฟล์เดียว — 14 ต.ค. 2026)
 */
export const LIST_LIMIT = 2000;


const MAX_TEXT = 120;
const MAX_NOTE = 500;

export class RequisitionError extends Error {}

/* ------------------------------------------------------------ รูปในฐานข้อมูล */

interface PersonDoc {
  drivercode: string;
  name: string;
}

export interface RequisitionDoc {
  code: string;
  requestedOn: string;

  /** ไม่มี = ใบก่อนมีช่องสาขา (3 พ.ย. 2026) หรือใบที่นำเข้าจากไฟล์ */
  branch?: string;
  position: RequisitionPosition;
  positionOther: string;
  customer: string;
  customerOther: string;
  plant: string;

  hireType: HireType;
  replace: (PersonDoc & { reason: ReplaceReason; reasonLabel?: string; reasonNote: string }) | null;

  vehicle: { code: string; plateNo: string; brand: string } | null;
  trainer: PersonDoc | null;

  status: RequisitionStatus;
  cancelReason: CancelReason | "";
  filledOn: string;

  match: {
    applicationId: string;
    ref: string;
    fullName: string;
    linkedAt: string;
    linkedBy: string;
  } | null;

  drivercode: string;

  /** ข้อมูล 5 ฝ่ายหลังได้คน (ดู `onboarding.ts`) — ไม่มี = ยังไม่มีใครกรอก */
  onboarding?: Onboarding;
  /**
   * Onboarding ของคนก่อนหน้าที่หลุดจากอัตรานี้ (ปลดการผูก/ผู้สมัครยกเลิก) — ย้ายมาเก็บไว้
   * ไม่ลบทิ้ง และไม่ปล่อยค้างให้คนใหม่ที่มารับอัตราเดียวกันได้ผล Day 1 ของคนเก่าไปด้วย
   */
  pastOnboarding?: (Onboarding & { applicationId?: string; fullName: string; drivercode?: string; archivedAt: string })[];
  /** ร่องรอยการนำเข้าจากไฟล์ — `import_onboarding_xlsx.mjs` ใช้กันนำเข้าซ้ำ/ลบเฉพาะชุดที่นำเข้า */
  import?: { source: string; key: string; row: number };

  note: string;
  requester: { employeeId: string; name: string };
  history: { at: string; by: string; from: RequisitionStatus | null; to: RequisitionStatus; note: string }[];
  createdAt: string;
  updatedAt: string;
}

/**
 * ดัชนี (`code_unique` `status_requested` `drivercode` `match_unique`) ประกาศที่
 * `lib/db/registry.mjs` และมีบนฐานจริงแล้ว — `match_unique` เป็นเรื่องความถูกต้องจริง
 * (กันใบสมัครใบเดียวถูกผูกกับสองอัตรา) แต่ `linkApplication()` ก็ยังตรวจซ้ำอีกชั้นอยู่ดี
 */
export function requisitions(): Promise<Collection<RequisitionDoc>> {
  return hrCol<RequisitionDoc>("requisitions");
}

export function toRequisition(doc: WithId<RequisitionDoc>): Requisition {
  return {
    id: doc._id.toHexString(),
    code: doc.code,
    requestedOn: doc.requestedOn,
    branch: doc.branch ?? "",
    position: doc.position,
    positionOther: doc.positionOther ?? "",
    customer: doc.customer,
    customerOther: doc.customerOther ?? "",
    plant: doc.plant ?? "",
    hireType: doc.hireType,
    replace: doc.replace ? { ...doc.replace, reasonLabel: doc.replace.reasonLabel ?? "" } : null,
    vehicle: doc.vehicle,
    trainer: doc.trainer,
    status: doc.status,
    cancelReason: doc.cancelReason ?? "",
    filledOn: doc.filledOn ?? "",
    /* สถานะใบสมัครไม่ได้เก็บไว้ในคำขอ — `attachMatchStatus()` เติมให้สดทุกครั้ง
       ที่ลิสต์ เพราะใบสมัครเดินหน้าต่อได้เองโดยไม่ผ่านหน้านี้ */
    match: doc.match ? { ...doc.match, status: null } : null,
    drivercode: doc.drivercode ?? "",
    hireName: doc.onboarding?.rc?.values.fullName ?? "",
    outcome: doc.onboarding?.rc?.values.outcome ?? "",
    trainingStartOn: doc.onboarding?.rc?.values.trainingStartOn ?? "",
    note: doc.note ?? "",
    requester: doc.requester,
    history: doc.history ?? [],
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/* ---------------------------------------------------------------- เลขที่คำขอ */

/**
 * `yymm` ของ**เดือนที่แจ้งสรรหา** (`requestedOn`) ไม่ใช่วันที่กดบันทึก — แจ้งย้อนหลังเดือนก่อน
 * ก็ได้เลขของเดือนนั้นต่อจากใบล่าสุดของเดือน (Bew 4 พ.ย. 2569) · ปี **ค.ศ.** สองหลักท้าย
 */
function yymmOf(requestedOn: string): string {
  const [year, month] = requestedOn.split("-");
  return `${year.slice(-2)}${month}`;
}

/**
 * จอง `count` เลขรวดเดียว แล้วคืนเป็นชุด — `$inc` ครั้งเดียวจึง atomic
 * ทั้งก้อน สองคนกดขอ 3 อัตราพร้อมกันไม่มีทางได้เลขทับกัน
 *
 * (นับเองด้วย `countDocuments` จะชนกันแน่นอน — เหตุผลเดียวกับ `nextCode()`
 * ใน `lib/record-cases.ts`)
 */
async function reserveCodes(count: number, requestedOn: string): Promise<string[]> {
  const yymm = yymmOf(requestedOn);
  const last = await nextSeq("recruitmentCounters", `requisitions:${yymm}`, count);
  const first = last - count + 1;
  return Array.from(
    { length: count },
    (_, i) => `JR${yymm}-${String(first + i).padStart(3, "0")}`,
  );
}

/* --------------------------------------------------------------- ตรวจข้อมูล */

function text(value: unknown, field: string, max = MAX_TEXT, required = true): string {
  const v = typeof value === "string" ? value.trim() : "";
  if (!v && required) throw new RequisitionError(`กรุณากรอก${field}`);
  if (v.length > max) throw new RequisitionError(`${field}ยาวเกิน ${max} ตัวอักษร`);
  return v;
}

function ymd(value: unknown, field: string): string {
  const v = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new RequisitionError(`กรุณาเลือก${field}`);
  if (Number.isNaN(Date.parse(`${v}T00:00:00+07:00`)))
    throw new RequisitionError(`${field}ไม่ถูกต้อง`);
  return v;
}

const oneOf = <T extends string>(
  list: readonly { value: string }[],
  value: unknown,
  field: string,
): T => {
  const v = typeof value === "string" ? value.trim() : "";
  if (!list.some((o) => o.value === v)) throw new RequisitionError(`กรุณาเลือก${field}`);
  return v as T;
};

/**
 * ลูกค้า — รับได้สองแบบ: ชื่อที่อยู่ในรายการ หรือค่า `other` ที่ต้องมาคู่กับ
 * ข้อความที่พิมพ์เอง · ไม่ปล่อยให้พิมพ์ชื่ออิสระโดยไม่เลือก `other` เพราะ
 * คอลัมน์นี้ถูกกรองและรวมยอด ชื่อที่สะกดต่างกันนิดเดียวจะกลายเป็นสองลูกค้า
 */
function customer(value: unknown, other: unknown): { customer: string; customerOther: string } {
  const v = typeof value === "string" ? value.trim() : "";
  if (v === OTHER) return { customer: OTHER, customerOther: text(other, "ชื่อลูกค้า") };
  if (!(CUSTOMERS as readonly string[]).includes(v))
    throw new RequisitionError("กรุณาเลือกลูกค้า");
  return { customer: v, customerOther: "" };
}

function branch(value: unknown): string {
  const v = typeof value === "string" ? value.trim() : "";
  if (!(BRANCHES as readonly string[]).includes(v)) throw new RequisitionError("กรุณาเลือกสาขา");
  return v;
}

/**
 * ลูกค้าสระบุรี/บางปะกง — ต้องอยู่ในรายชื่อลูกค้าของทะเบียน พจส. สาขานั้น (`loadBranchCustomers()`)
 * · อ่านทะเบียนไม่ได้ = รับชื่อที่ส่งมา ไม่ให้แจ้งสรรหาค้างเพราะฐานข้อมูลสะดุด
 */
async function branchCustomer(
  branchName: string,
  value: unknown,
): Promise<{ customer: string; customerOther: string }> {
  const v = text(value, "ลูกค้า");
  const list = await loadBranchCustomers().catch(() => null);
  if (list && !(list[branchName] ?? []).includes(v))
    throw new RequisitionError(`ลูกค้านี้ไม่อยู่ในรายชื่อสาขา${branchName}`);
  return { customer: v, customerOther: "" };
}

/* ------------------------------------------------- อ่านทะเบียน พจส. และรถ */

/** ชื่อ พจส. จากรหัส — **ต้องมีอยู่จริงในทะเบียน** ไม่งั้นคำขอจะอ้างถึงคนที่ไม่มีตัวตน */
export async function person(drivercode: unknown, field: string): Promise<PersonDoc> {
  const code = text(drivercode, field);
  const doc = await readDriver<{ drivercode?: string; driverName?: string }>(code, [
    "drivercode",
    "driverName",
  ]);

  if (!doc) throw new RequisitionError(`ไม่พบ พจส. รหัส ${code} ในทะเบียนประวัติ`);
  return { drivercode: code, name: (doc.driverName ?? "").trim() || code };
}

/**
 * รถจากเลขรถ — อ่านจาก `Boom_ETL` (อ่านอย่างเดียว) แล้ว **เก็บสำเนา**
 * เลขรถ/ทะเบียน/ยี่ห้อ ลงในคำขอ ผู้ใช้จึงเลือกครั้งเดียวได้ครบสามค่า
 * ไม่ต้องกรอกทีละช่องเหมือนฟอร์มเดิมของ `mena-next-lb`
 */
export async function vehicle(code: unknown): Promise<RequisitionDoc["vehicle"]> {
  const v = typeof code === "string" ? code.trim() : "";
  if (!v) return null;

  const vehicles = await etlCol<{ code?: string; plate_no?: string; brand?: string }>("vehicles");
  const doc = await vehicles
    .findOne(
      { $or: [{ code: v }, { plate_no: v }] },
      { projection: { code: 1, plate_no: 1, brand: 1 } },
    );

  if (!doc) throw new RequisitionError(`ไม่พบรถเลข ${v} ในทะเบียนรถ`);
  return {
    code: (doc.code ?? "").trim() || v,
    plateNo: (doc.plate_no ?? "").trim(),
    brand: (doc.brand ?? "").trim(),
  };
}

/* ------------------------------------------------------ สถานะใบสมัครที่ผูกไว้ */

/**
 * เติมสถานะใบสมัครล่าสุดลงในแถวที่มีการผูกไว้ — คิวรีเดียวสำหรับทั้งตาราง
 *
 * **อ่านสดทุกครั้ง ไม่เก็บสำเนา** เพราะใบสมัครเดินหน้าต่อได้เองจากหน้าผู้สมัคร
 * สำเนาที่เก็บไว้จะกลายเป็นค่าเก่าที่ขัดกับอีกหน้าโดยไม่มีใครรู้
 *
 * **ชื่อ–นามสกุลก็อ่านสดด้วย** (29 ก.ย. 2026) — ช่อง `fullName` ของใบสมัครเก็บแค่ข้อ
 * “ชื่อ” ส่วนนามสกุลอยู่ในคำตอบอีกข้อ (ดู `composeName()`) สำเนาใน `match.fullName`
 * ของใบที่ผูกไว้ก่อนหน้านี้จึงมีแต่ชื่อ · อ่านสดยังตามทันเวลามีคนแก้ชื่อในใบสมัครด้วย
 *
 * อ่านไม่สำเร็จ = ปล่อยเป็น `null` แล้วจอขึ้นแค่ชื่อกับเลขที่ใบ — ไม่ทำให้
 * ทั้งตารางพังเพราะคอลัมน์เดียว
 */
export async function attachMatchStatus(rows: Requisition[]): Promise<void> {
  const ids = rows
    .map((r) => r.match?.applicationId)
    .filter((id): id is string => typeof id === "string" && ObjectId.isValid(id));
  if (!ids.length) return;

  try {
    const applications = await hrCol<ApplicationRow>("applications");
    const docs = await applications
      .find(
        { _id: { $in: ids.map((id) => new ObjectId(id)) } },
        { projection: { status: 1, fullName: 1, questionSnapshot: 1, answers: 1 } },
      )
      .toArray();

    const byId = new Map(docs.map((d) => [d._id.toHexString(), d]));
    for (const row of rows) {
      if (!row.match) continue;
      const doc = byId.get(row.match.applicationId);
      row.match.status = doc ? normalizeStatus(doc.status) : null;
      if (doc) row.match.fullName = fullNameOf(doc) || row.match.fullName;
    }
  } catch (err) {
    console.warn("[requisitions] อ่านสถานะใบสมัครที่ผูกไว้ไม่สำเร็จ —", err);
  }
}

/* --------------------------------------------------------------------- อ่าน */

export async function listRequisitions(): Promise<Requisition[]> {
  const col = await requisitions();
  const docs = await col
    .find({}, { sort: { requestedOn: -1, code: -1 }, limit: LIST_LIMIT })
    .toArray();

  const rows = docs.map(toRequisition);
  await attachMatchStatus(rows);
  return rows;
}

/** คำขอที่ใบสมัครนี้ผูกอยู่ (ไม่นับที่ยกเลิก) — หน้าเซ็นของผู้สมัครใช้หัวรายงาน */
export async function findRequisitionForApplication(applicationId: string): Promise<Requisition | null> {
  const doc = await (await requisitions()).findOne({
    "match.applicationId": applicationId,
    status: { $ne: "cancelled" },
  });
  return doc ? toRequisition(doc) : null;
}

async function byId(col: Collection<RequisitionDoc>, id: string) {
  if (!ObjectId.isValid(id)) throw new RequisitionError("ไม่พบคำขอที่ระบุ");
  const doc = await col.findOne({ _id: new ObjectId(id) });
  if (!doc) throw new RequisitionError("ไม่พบคำขอที่ระบุ");
  return doc;
}

/** รหัสพนักงานผู้ขอ — ด่านสิทธิ์ลบคำขอ (`cancel-rights.ts`) · ว่าง = นำเข้าจาก Excel */
export async function requesterIdOf(id: string): Promise<string> {
  return (await byId(await requisitions(), id)).requester?.employeeId ?? "";
}

/* -------------------------------------------------------------------- สร้าง */

export interface RequisitionInput {
  requestedOn: unknown;
  branch: unknown;
  position: unknown;
  positionOther: unknown;
  customer: unknown;
  customerOther: unknown;
  plant: unknown;
  hireType: unknown;
  replaceDrivercode: unknown;
  replaceReasonNote: unknown;
  vehicleCode: unknown;
  trainerDrivercode: unknown;
  note: unknown;
  headcount: unknown;
  /**
   * รถ + ครูฝึก **รายอัตรา** — ช่องที่ `i` ไปลงใบที่ `i` · ไม่ส่งมา = ใช้
   * `vehicleCode`/`trainerDrivercode` ชุดเดียวทุกใบ (ผู้เรียกเดิม)
   */
  slots?: unknown;
}

interface SlotInput {
  vehicleCode?: unknown;
  trainerDrivercode?: unknown;
}

/** รถ + ครูฝึกของแต่ละใบ — รถคันเดียวกันลงสองอัตราไม่ได้ */
async function readSlots(input: RequisitionInput, headcount: number) {
  const raw: SlotInput[] = Array.isArray(input.slots)
    ? (input.slots as SlotInput[])
    : [{ vehicleCode: input.vehicleCode, trainerDrivercode: input.trainerDrivercode }];
  if (raw.length > headcount)
    throw new RequisitionError("รายการรถและครูฝึกเกินจำนวนอัตรา");

  const slots = await Promise.all(
    Array.from({ length: headcount }, async (_, i) => {
      const s = raw[Array.isArray(input.slots) ? i : 0] ?? {};
      return {
        vehicle: await vehicle(s.vehicleCode),
        trainer: s.trainerDrivercode ? await person(s.trainerDrivercode, "ครูฝึก") : null,
      };
    }),
  );

  const codes = slots.map((s) => s.vehicle?.code).filter(Boolean);
  if (Array.isArray(input.slots) && new Set(codes).size !== codes.length)
    throw new RequisitionError("เลือกรถคันเดียวกันซ้ำในหลายอัตรา");
  return slots;
}

/**
 * สร้างคำขอ — **`headcount` มากกว่า 1 คือสร้างหลายใบ ใบละหนึ่งอัตรา**
 * (เจ้าของงานเลือกทางนี้ 21 ก.ย. 2026 ดู `.claude/docs/requisitions.md`)
 * ทุกใบมีเนื้อหาเหมือนกัน ยกเว้นรถ/ครูฝึกที่ระบุรายอัตราได้ (`slots`, 14 ต.ค. 2026)
 * และเดินอิสระต่อกันตั้งแต่วินาทีแรก
 *
 * `requester` มาจาก session เท่านั้น — ห้ามรับจาก body (กฎเดียวกับทั้งระบบ)
 */
export async function createRequisitions(
  input: RequisitionInput,
  requester: { employeeId: string; name: string },
): Promise<Requisition[]> {
  const headcount = Math.trunc(Number(input.headcount ?? 1));
  if (!Number.isFinite(headcount) || headcount < 1 || headcount > MAX_HEADCOUNT)
    throw new RequisitionError(`จำนวนอัตราต้องอยู่ระหว่าง 1 ถึง ${MAX_HEADCOUNT}`);

  const branchName = branch(input.branch);
  const mixer = isMixerBranch(branchName);
  /* สระบุรี/บางปะกง: ตำแหน่งเป็นชื่อตามทะเบียน พจส. (10W L · Trailer (ตู้) …) ไม่ใช่ ML/MS
     → เก็บเป็น `other` + ชื่อใน `positionOther` (Bew 11 พ.ย. 2569) */
  const position = mixer
    ? oneOf<RequisitionPosition>(POSITIONS, input.position, "ตำแหน่ง")
    : (OTHER as RequisitionPosition);
  const hireType =
    input.hireType === "replace" || input.hireType === "new_rate"
      ? (input.hireType as HireType)
      : null;
  if (!hireType) throw new RequisitionError("กรุณาเลือกประเภทการรับ");

  /* ช่อง `replace_*` ถูกอ่าน **เฉพาะตอนเป็นอัตราแทนคนเดิม** — อัตราใหม่จะได้
     `null` จริง ๆ ไม่ใช่ค่าเก่าที่ค้างมาจากฟอร์มตอนผู้ใช้สลับตัวเลือกไปมา */
  const replace =
    hireType === "replace"
      ? await (async () => {
          /* ชื่อคนที่ถูกแทนยังไม่บังคับ (Bew 4 พ.ย. 2569) — ไม่เลือก = ทดแทนโดยไม่ระบุชื่อ */
          const who = input.replaceDrivercode
            ? await person(input.replaceDrivercode, "พจส. ที่จะแทน")
            : { drivercode: "", name: "" };
          /* ช่อง “เหตุผลที่ต้องแทน” ถูกถอดออกจากฟอร์มตามคำสั่งเจ้าของงาน (29 ก.ย. 2026)
             — ใบใหม่เก็บ `reason` ว่าง · ใบเก่าที่มีรหัส master อยู่แล้วยังอ่านได้ตามเดิม */
          return {
            ...who,
            reason: "",
            reasonLabel: "",
            reasonNote: text(input.replaceReasonNote, "รายละเอียดเหตุผล", MAX_NOTE, false),
          };
        })()
      : null;

  const now = new Date().toISOString();
  const shared = {
    requestedOn: ymd(input.requestedOn, "วันที่แจ้งสรรหา"),
    branch: branchName,
    position,
    positionOther:
      position === OTHER ? text(input.positionOther, "ชื่อตำแหน่ง") : "",
    ...(mixer
      ? customer(input.customer, input.customerOther)
      : await branchCustomer(branchName, input.customer)),
    plant: text(input.plant, "แพล้นท์"),
    hireType,
    replace,
    status: "open" as const,
    cancelReason: "" as const,
    filledOn: "",
    match: null,
    drivercode: "",
    note: text(input.note, "หมายเหตุ", MAX_NOTE, false),
    requester,
    createdAt: now,
    updatedAt: now,
  };

  const slots = await readSlots(input, headcount);
  const codes = await reserveCodes(headcount, shared.requestedOn);
  const docs: RequisitionDoc[] = codes.map((code, i) => ({
    ...shared,
    ...slots[i],
    code,
    history: [
      { at: now, by: requester.name, from: null, to: "open" as const, note: "แจ้งขอสรรหา" },
    ],
  }));

  const col = await requisitions();
  const { insertedIds } = await col.insertMany(docs);
  return docs.map((doc, i) => toRequisition({ ...doc, _id: insertedIds[i] }));
}

/* -------------------------------------------------------------------- แก้ไข */

/** ต่อแถวประวัติ + `updatedAt` ในคำสั่งเดียว เพื่อไม่ให้มีจังหวะที่สองค่าไม่ตรงกัน */
async function apply(
  col: Collection<RequisitionDoc>,
  current: WithId<RequisitionDoc>,
  set: Partial<RequisitionDoc>,
  by: string,
  note: string,
): Promise<Requisition> {
  const at = new Date().toISOString();
  const to = (set.status ?? current.status) as RequisitionStatus;

  const updated = await col.findOneAndUpdate(
    /* เงื่อนไข `status` เดิมใน filter ทำให้การกดจากหน้าจอที่ค้างค่าเก่าอยู่
       **ไม่ผ่าน** แทนที่จะเขียนทับสิ่งที่คนอื่นเพิ่งเปลี่ยน */
    { _id: current._id, status: current.status },
    {
      $set: { ...set, updatedAt: at },
      $push: { history: { at, by, from: current.status, to, note } },
    },
    { returnDocument: "after" },
  );

  if (!updated)
    throw new RequisitionError(
      "คำขอนี้เพิ่งถูกเปลี่ยนโดยคนอื่น — กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง",
    );

  const row = toRequisition(updated);
  await attachMatchStatus([row]);
  return row;
}

export async function updateRequisition(
  id: string,
  patch: RequisitionPatch,
  by: string,
): Promise<Requisition> {
  const col = await requisitions();
  const current = await byId(col, id);

  /* ── ครูฝึก — แก้ได้ทุกสถานะรวมถึงคำขอที่ปิดแล้ว เพราะครูฝึกเปลี่ยนตัวได้
        ระหว่างที่คนใหม่ยังฝึกอยู่ ซึ่งเกิดหลังคำขอเป็น `filled` ไปแล้วเสมอ */
  if (patch.trainerDrivercode !== undefined) {
    const trainer = patch.trainerDrivercode
      ? await person(patch.trainerDrivercode, "ครูฝึก")
      : null;
    return apply(
      col,
      current,
      { trainer },
      by,
      trainer ? `ตั้งครูฝึกเป็น ${trainer.name}` : "ถอดครูฝึกออก",
    );
  }

  if (patch.vehicleCode !== undefined) {
    const next = await vehicle(patch.vehicleCode);
    return apply(
      col,
      current,
      { vehicle: next },
      by,
      next ? `เปลี่ยนรถเป็น ${next.code}` : "ถอดรถออก",
    );
  }

  if (patch.drivercode !== undefined) {
    const code = text(patch.drivercode, "รหัส พจส.", MAX_TEXT, false);
    if (code && !(await isIssuedDriverCode(code)))
      throw new RequisitionError(`รหัส พจส. ${code} ไม่ถูกต้อง — ใช้รหัสตัวเลขจากชีตรหัส พจส.`);
    const updated = await apply(
      col,
      current,
      { drivercode: code },
      by,
      code ? `ผูกรหัส พจส. ${code}` : "ถอดรหัส พจส. ออก",
    );
    /* ผูกรหัส = รับเข้าทะเบียนประวัติ (`registry-sync.ts`) · ล้มแล้วไม่ทำให้การผูกรหัสล้ม */
    await syncRegistryFromRequisition({ ...updated, onboarding: current.onboarding }, by).catch((err) =>
      console.warn("[requisitions] ส่งเข้าทะเบียนประวัติไม่สำเร็จ —", err),
    );
    return updated;
  }

  if (patch.note !== undefined) {
    return apply(
      col,
      current,
      { note: text(patch.note, "หมายเหตุ", MAX_NOTE, false) },
      by,
      "แก้หมายเหตุ",
    );
  }

  if (patch.applicationId !== undefined) {
    return patch.applicationId
      ? linkApplication(col, current, patch.applicationId, by)
      : unlinkApplication(col, current, by);
  }

  if (patch.status !== undefined) return changeStatus(col, current, patch, by);

  if (patch.details && typeof patch.details === "object")
    return updateDetails(col, current, patch.details as unknown as Record<string, unknown>, by);

  throw new RequisitionError("ไม่มีข้อมูลที่จะแก้ไข");
}

/* ------------------------------------------------- แก้คำขอ + KA ทั้งก้อน */

const same = (a: unknown, b: unknown) => (typeof a === "string" ? a.trim() : "") === (b ?? "");

/**
 * ฟอร์มขออัตราโหมดแก้ไข — ช่องเดียวกับตอนสร้าง + ครูฝึก/รถ (งานของ KA) บันทึกครั้งเดียว
 * · ค่าที่ส่งมาเท่าเดิมเก็บตามเดิมโดยไม่ตรวจซ้ำ — ใบนำเข้าจากไฟล์ที่ลูกค้า/ตำแหน่งไม่อยู่ในรายการ
 *   หรือครูฝึกที่ไม่มีรหัส ยังแก้ช่องอื่นได้ · วันที่แจ้งแก้ได้ (Bew 18 พ.ย. 2569 ปลดล็อก) แต่เลขที่คำขอคงเดิม
 */
async function updateDetails(
  col: Collection<RequisitionDoc>,
  current: WithId<RequisitionDoc>,
  input: Record<string, unknown>,
  by: string,
): Promise<Requisition> {
  if (current.status === "cancelled")
    throw new RequisitionError("คำขอนี้ถูกยกเลิกไปแล้ว — เปิดรับอีกครั้งก่อนจึงจะแก้ไขได้");

  const branchName = same(input.branch, current.branch) && current.branch ? current.branch : branch(input.branch);
  const mixer = isMixerBranch(branchName);

  const position: RequisitionPosition = !mixer
    ? (OTHER as RequisitionPosition)
    : current.position && same(input.position, current.position)
      ? current.position
      : oneOf<RequisitionPosition>(POSITIONS, input.position, "ตำแหน่ง");
  const positionOther =
    position !== OTHER
      ? ""
      : same(input.positionOther, current.positionOther) && current.positionOther
        ? current.positionOther
        : text(input.positionOther, "ชื่อตำแหน่ง");

  const keepCustomer =
    current.customer &&
    branchName === (current.branch ?? "") &&
    same(input.customer, current.customer) &&
    same(input.customerOther, current.customerOther);
  const customerSet = keepCustomer
    ? { customer: current.customer, customerOther: current.customerOther ?? "" }
    : mixer
      ? customer(input.customer, input.customerOther)
      : await branchCustomer(branchName, input.customer);

  const hireType: HireType =
    input.hireType === "replace" || input.hireType === "new_rate"
      ? input.hireType
      : input.hireType === "unspecified" && current.hireType === "unspecified"
        ? "unspecified"
        : (() => {
            throw new RequisitionError("กรุณาเลือกประเภทการรับ");
          })();

  const replace: RequisitionDoc["replace"] =
    hireType !== "replace"
      ? null
      : current.replace && same(input.replaceDrivercode, current.replace.drivercode)
        ? current.replace
        : {
            ...(input.replaceDrivercode
              ? await person(input.replaceDrivercode, "พจส. ที่จะแทน")
              : { drivercode: "", name: "" }),
            reason: "",
            reasonLabel: "",
            reasonNote: "",
          };

  const nextVehicle = same(input.vehicleCode, current.vehicle?.code) ? current.vehicle : await vehicle(input.vehicleCode);
  /* ครูฝึกที่นำเข้าโดยไม่มีรหัส (`drivercode` ว่าง) ส่งค่าว่างกลับมา = คงชื่อเดิม */
  const trainer = same(input.trainerDrivercode, current.trainer?.drivercode)
    ? current.trainer
    : input.trainerDrivercode
      ? await person(input.trainerDrivercode, "ครูฝึก")
      : null;

  const set: Partial<RequisitionDoc> = {
    requestedOn:
      input.requestedOn === undefined || same(input.requestedOn, current.requestedOn)
        ? current.requestedOn
        : ymd(input.requestedOn, "วันที่แจ้งสรรหา"),
    branch: branchName,
    position,
    positionOther,
    ...customerSet,
    plant: text(input.plant, "แพล้นท์"),
    hireType,
    replace,
    vehicle: nextVehicle,
    trainer,
    note: text(input.note, "หมายเหตุ", MAX_NOTE, false),
  };

  const changed = [
    set.requestedOn !== current.requestedOn && "วันที่แจ้ง",
    set.branch !== (current.branch ?? "") && "สาขา",
    (set.position !== (current.position ?? "") || set.positionOther !== (current.positionOther ?? "")) && "ตำแหน่ง",
    (set.customer !== (current.customer ?? "") || set.customerOther !== (current.customerOther ?? "")) && "ลูกค้า",
    set.plant !== (current.plant ?? "") && "แพล้นท์",
    (set.hireType !== current.hireType || replace?.drivercode !== current.replace?.drivercode) &&
      (replace ? `ทดแทน${replace.name ? ` ${replace.name}` : ""}` : "ประเภท"),
    nextVehicle?.code !== current.vehicle?.code && (nextVehicle ? `รถ ${nextVehicle.code}` : "ถอดรถ"),
    trainer?.drivercode !== current.trainer?.drivercode && (trainer ? `ครูฝึก ${trainer.name}` : "ถอดครูฝึก"),
    set.note !== (current.note ?? "") && "หมายเหตุ",
  ].filter((x): x is string => Boolean(x));

  if (!changed.length) {
    const row = toRequisition(current);
    await attachMatchStatus([row]);
    return row;
  }
  const updated = await apply(col, current, set, by, `แก้ไขคำขอ · ${changed.join(" · ")}`);

  /* คนที่ผูกอยู่เข้าทะเบียนแล้ว → ลูกค้า/แพล้นท์/ตำแหน่งในทะเบียนตามคำขอ · ล้มแล้วไม่ทำให้การแก้คำขอล้ม */
  if (updated.match && updated.drivercode)
    await updateDriverPlacement(
      updated.drivercode,
      placementOf(toRequisition(current)),
      placementOf(updated),
      { id: updated.id, code: updated.code, edited: true },
      by,
    ).catch((err) => console.warn("[requisitions] อัปเดตสังกัดในทะเบียนไม่สำเร็จ —", err));
  return updated;
}

/* --------------------------------------------------------- ผูก/ปลด ผู้สมัคร */

/** ใบสมัครเท่าที่หน้านี้อ่าน — คำตอบกับสแนปช็อตคำถามมาด้วยเพื่อต่อนามสกุล (`fullNameOf()`) */
type ApplicationRow = Parameters<typeof fullNameOf>[0] & {
  _id: ObjectId;
  ref?: string;
  status?: unknown;
};

async function linkApplication(
  col: Collection<RequisitionDoc>,
  current: WithId<RequisitionDoc>,
  applicationId: string,
  by: string,
): Promise<Requisition> {
  if (current.status === "cancelled")
    throw new RequisitionError("คำขอนี้ถูกยกเลิกไปแล้ว — เปิดรับอีกครั้งก่อนจึงจะผูกผู้สมัครได้");
  if (!ObjectId.isValid(applicationId))
    throw new RequisitionError("ไม่พบใบสมัครที่ระบุ");

  const applications = await hrCol<ApplicationRow>("applications");
  const doc = await applications
    .findOne(
      { _id: new ObjectId(applicationId) },
      { projection: { ref: 1, fullName: 1, status: 1, questionSnapshot: 1, answers: 1 } },
    );
  if (!doc) throw new RequisitionError("ไม่พบใบสมัครที่ระบุ");

  const status = normalizeStatus(doc.status);
  if (!LINKABLE_STATUSES.includes(status))
    throw new RequisitionError("ใบสมัครนี้ถูกยกเลิกแล้ว — ผูกกับคำขอไม่ได้");

  /* ตรวจซ้ำนอกเหนือจากดัชนี unique — ดัชนีอาจสร้างไม่สำเร็จ (ดู `ensureIndexesOnce()` ใน `lib/db`)
     และข้อความจากดัชนีก็อ่านไม่รู้เรื่องสำหรับผู้ใช้ */
  const taken = await col.findOne(
    {
      _id: { $ne: current._id },
      "match.applicationId": applicationId,
      status: { $ne: "cancelled" },
    },
    { projection: { code: 1 } },
  );
  if (taken)
    throw new RequisitionError(`ใบสมัครนี้ถูกผูกกับคำขอ ${taken.code} อยู่แล้ว`);

  const fullName = fullNameOf(doc) || (doc.ref ?? "");
  const at = new Date().toISOString();

  return apply(
    col,
    current,
    {
      match: { applicationId, ref: doc.ref ?? "", fullName, linkedAt: at, linkedBy: by },
      /* ใบที่กำลังฝึกงานอยู่แล้ว = อัตรานี้ได้คนตั้งแต่วินาทีที่ผูก ไม่ต้องรอให้
         ใครมากดเปลี่ยนสถานะอีกที (เกิดจริงตอนตามเก็บคำขอย้อนหลัง) */
      status: isHiredStatus(status) ? "filled" : "matched",
      filledOn: isHiredStatus(status) ? todayInBangkok() : "",
    },
    by,
    `ผูกผู้สมัคร ${fullName}`,
  );
}

async function unlinkApplication(
  col: Collection<RequisitionDoc>,
  current: WithId<RequisitionDoc>,
  by: string,
): Promise<Requisition> {
  if (!current.match) throw new RequisitionError("คำขอนี้ยังไม่ได้ผูกผู้สมัครไว้");

  return apply(
    col,
    current,
    {
      match: null,
      /* ปลดแล้วกลับไปเปิดรับ ยกเว้นคำขอที่ถูกยกเลิกไปแล้วซึ่งต้องคาสถานะเดิมไว้ */
      status: current.status === "cancelled" ? "cancelled" : "open",
      filledOn: "",
      ...archiveOnboarding(current),
    },
    by,
    `ปลดการผูก ${current.match.fullName}`,
  );
}

/**
 * คนที่ผูกไว้หลุดจากอัตรา → ย้าย Onboarding ของเขาไปเก็บใน `pastOnboarding` แล้วล้างของปัจจุบัน
 * · เก็บ `applicationId` ไว้ด้วย — แท็บ “จบ / ยกเลิก” ใช้ตามว่าผู้สมัครที่ยกเลิกเคยอยู่อัตราไหน
 * · ไม่มีใบผูกและไม่มีอะไรกรอกไว้ = ไม่ต้องย้าย (คืนก้อนว่างให้ `...` กระจายแล้วไม่เปลี่ยนอะไร)
 */
function archiveOnboarding(current: WithId<RequisitionDoc>): Partial<RequisitionDoc> {
  const onboarding = current.onboarding ?? {};
  if (!current.match && !Object.keys(onboarding).length) return {};
  return {
    onboarding: {},
    pastOnboarding: [
      ...(current.pastOnboarding ?? []),
      {
        ...onboarding,
        applicationId: current.match?.applicationId ?? "",
        fullName: current.match?.fullName || onboarding.rc?.values.fullName || "",
        /* รหัส พจส. ของคนที่หลุด — แท็บยกเลิกของหน้าผู้สมัครค้นด้วยรหัสได้ (13 พ.ย. 2569) */
        drivercode: current.drivercode ?? "",
        archivedAt: new Date().toISOString(),
      },
    ],
  };
}

/* -------------------------------------------------------------- เปลี่ยนสถานะ */

/**
 * สถานะที่ **คนกดเองได้** มีแค่สองตัว — ยกเลิก และเปิดรับอีกครั้ง
 *
 * `matched` กับ `filled` เป็นผลจากการผูกใบสมัครและความคืบหน้าของใบนั้น ระบบ
 * ตั้งให้เองเสมอ · ถ้าเปิดให้กดเองได้ จะเกิดคำขอที่ปิดแล้วโดยไม่มีใบสมัครผูกอยู่
 * ซึ่งตอบไม่ได้ว่าใครมารับอัตราไป
 */
async function changeStatus(
  col: Collection<RequisitionDoc>,
  current: WithId<RequisitionDoc>,
  patch: RequisitionPatch,
  by: string,
): Promise<Requisition> {
  const to = patch.status;
  if (!isRequisitionStatus(to)) throw new RequisitionError("สถานะที่ส่งมาไม่ถูกต้อง");
  if (to !== "cancelled" && to !== "open")
    throw new RequisitionError(
      "สถานะนี้ระบบตั้งให้เองตามความคืบหน้าของใบสมัคร — เปลี่ยนเองไม่ได้",
    );
  if (current.status === to) throw new RequisitionError("คำขอนี้อยู่ในสถานะนี้อยู่แล้ว");

  if (to === "cancelled") {
    const reason = oneOf<CancelReason>(
      CANCEL_REASONS,
      patch.cancelReason,
      "เหตุผลที่ยกเลิก",
    );
    return apply(
      col,
      current,
      { status: "cancelled", cancelReason: reason, filledOn: "" },
      by,
      `ยกเลิกคำขอ — ${CANCEL_REASONS.find((r) => r.value === reason)!.label}`,
    );
  }

  /* เปิดรับอีกครั้งได้เฉพาะจากคำขอที่ถูกยกเลิก — ดึงใบที่ `matched`/`filled`
     กลับมาเป็น `open` เฉย ๆ จะทิ้งผู้สมัครที่ผูกอยู่ค้างเติ่ง ต้องปลดการผูกก่อน */
  if (current.status !== "cancelled")
    throw new RequisitionError(
      "คำขอนี้มีผู้สมัครผูกอยู่ — ปลดการผูกก่อนจึงจะกลับไปเปิดรับได้",
    );

  return apply(
    col,
    current,
    { status: "open", cancelReason: "", match: null, filledOn: "" },
    by,
    "เปิดรับอีกครั้ง",
  );
}

/* ------------------------------------------------ ขาเชื่อมจากฝั่งใบสมัคร */

/**
 * ใบสมัครเปลี่ยนสถานะ → คำขอที่ผูกไว้ต้องตามไปด้วย
 *
 * เรียกจาก `PATCH /api/recruitment/applications/[id]` **จุดเดียว** — ไม่ได้
 * คำนวณตอนอ่าน เพราะสถานะที่คำนวณสด ๆ ตอนเรนเดอร์จะไม่ถูกบันทึกลงประวัติ
 * และหน้าอื่นที่อ่านคำขอจะเห็นไม่ตรงกัน
 *
 * ⚠️ **ล้มเหลวแล้วไม่โยนต่อ** — การเปลี่ยนสถานะใบสมัครต้องสำเร็จเสมอ ต่อให้
 * ฝั่งคำขอมีปัญหา ไม่งั้นฝ่ายบุคคลจะกดเปลี่ยนสถานะผู้สมัครไม่ได้เพราะเรื่อง
 * ที่ไม่เกี่ยวกับเขา
 */
export async function syncRequisitionForApplication(
  applicationId: string,
  status: ApplicationStatus,
  by: string,
  /** ยกเลิกใบสมัคร + เลือก “ยกเลิก JR ไปด้วย” — มี = ปิดคำขอด้วยเหตุผลนี้แทนการเปิดรับใหม่ (Bew 12 พ.ย. 2569) */
  cancelRequisition?: CancelReason,
): Promise<void> {
  try {
    const col = await requisitions();
    const current = await col.findOne({
      "match.applicationId": applicationId,
      status: { $ne: "cancelled" },
    });
    if (!current) return;

    /* ผู้สมัครถอนตัว → ปลดการผูกและ**เปิดอัตรารับใหม่**
       ไม่มีขั้นนี้ อัตราที่หลุดจะค้างเป็น `matched` ตลอดกาลโดยไม่มีใครเห็น */
    if (status === "cancelled" && cancelRequisition) {
      const reason = CANCEL_REASONS.find((r) => r.value === cancelRequisition)!.label;
      await apply(
        col,
        current,
        { match: null, status: "cancelled", cancelReason: cancelRequisition, filledOn: "", ...archiveOnboarding(current) },
        by,
        `${current.match?.fullName ?? "ผู้สมัคร"} ยกเลิก — ยกเลิกคำขอด้วย (${reason})`,
      );
      return;
    }
    /* สำรอง = ไม่ผูก JR (Bew 18 พ.ย. 2569) — ปลดแล้วเปิดรับใหม่แบบเดียวกับยกเลิก */
    if (status === "cancelled" || status === "reserve") {
      await apply(
        col,
        current,
        { match: null, status: "open", filledOn: "", ...archiveOnboarding(current) },
        by,
        `${current.match?.fullName ?? "ผู้สมัคร"} ${status === "reserve" ? "ย้ายเป็นสำรอง" : "ยกเลิก"} — เปิดรับอีกครั้ง`,
      );
      return;
    }

    if (isHiredStatus(status)) {
      if (current.status !== "filled") {
        const today = todayInBangkok();
        await apply(
          col,
          current,
          { status: "filled", filledOn: today },
          by,
          `${current.match?.fullName ?? "ผู้สมัคร"} เริ่มฝึกงาน — อัตรานี้ปิดรับแล้ว`,
        );
        /* วันเริ่มฝึกของส่วน RC ตามมาเอง ถ้ายังไม่มีใครกรอก — ไม่ต้องกรอกซ้ำสองที่ */
        if (!current.onboarding?.rc?.values.trainingStartOn)
          await col.updateOne(
            { _id: current._id },
            { $set: { "onboarding.rc.values.trainingStartOn": today } },
          );
      }
      /* เป็นฝึกงาน = เข้าทะเบียนประวัติทันทีถ้าผูกรหัส พจส. ไว้แล้ว (Bew 3 พ.ย. 2569) · ซ้ำได้ ไม่ทับคนที่อยู่แล้ว */
      const fresh = await col.findOne({ _id: current._id });
      if (fresh)
        await syncRegistryFromRequisition({ ...toRequisition(fresh), onboarding: fresh.onboarding }, by).catch((err) =>
          console.warn("[requisitions] ส่งเข้าทะเบียนประวัติไม่สำเร็จ —", err),
        );
      return;
    }

    /* ถอยจาก “กำลังฝึกงาน” กลับไปขั้นก่อนหน้า (แก้สถานะผิด) — อัตรายังไม่ปิด */
    if (!isHiredStatus(status) && current.status === "filled") {
      await apply(
        col,
        current,
        { status: "matched", filledOn: "" },
        by,
        "ใบสมัครถอยกลับก่อนเริ่มฝึกงาน",
      );
    }
  } catch (err) {
    console.warn("[requisitions] sync กับใบสมัครไม่สำเร็จ —", err);
  }
}
