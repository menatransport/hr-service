import { ObjectId, type WithId } from "mongodb";

import { etlCol, hrCol } from "@/lib/db";
import { todayInBangkok } from "@/lib/record-case-flow";
import { findIssuedCodeByName, readDriver, readDrivers } from "@/app/recruitment/_lib/drivers/master";
import {
  isExitStatus,
  requisitionDailyKey,
  workStatusFullLabel,
  type DriverRequisitionRef,
} from "@/app/recruitment/_lib/drivers/types";
import { loadManualDays, setTraineeDaily } from "@/app/recruitment/_lib/drivers/registry";
import { listApplications, updateApplication } from "@/app/recruitment/_lib/applications";
import {
  exitReasonText,
  traineeExitOf,
  normalizeStatus,
  type ApplicationStatus,
  type ApplicationSummary,
  type TraineeExitKind,
} from "@/app/recruitment/_lib/types";
import type { Requisition } from "./types";
import {
  LIST_LIMIT,
  RequisitionError,
  attachMatchStatus,
  person,
  requisitions,
  syncRequisitionForApplication,
  toRequisition,
  vehicle,
  type RequisitionDoc,
} from "./store";
import {
  END_OUTCOMES,
  HANDOVER_PASS,
  SECTIONS,
  SECTION_SPECS,
  STEP_META,
  fieldApplies,
  handoverSince,
  isHandoverMark,
  stageOf,
  isOutcome,
  trainingStart,
  isSection,
  type AtmsBrief,
  type OnboardingPatch,
  type OnboardingRecord,
  type RegistryStatus,
  type SuggestKey,
  type Suggestions,
} from "./onboarding";
import { getRepairBoard, getRepairStatuses, type RepairStatus } from "./repair-status";
import { isIssuedDriverCode, syncRegistryFromRequisition } from "./registry-sync";
import { loadDrivers, loadVehicles, type DriverOption, type VehicleOption } from "./options";

/**
 * ชั้นข้อมูลของหน้า “ติดตามพนักงานใหม่” — **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 *
 * ไม่มีคอลเลกชันของตัวเอง: คำขอ (`recruitment_requests` + `onboarding`) เป็นแกน แล้ว**ยืมอ่าน**
 * ใบสมัคร · ทะเบียน พจส. · ATMS (`employee_work_status`) · บอร์ดซ่อม — ทั้งหมดอ่านอย่างเดียว
 * ยกเว้นจุด sync ที่ประกาศไว้ใน `updateOnboardingSection()`
 */

const MAX_SHORT = 120;
const MAX_LONG = 1000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/* --------------------------------------------------------------------- ATMS */

interface WorkStatusDoc {
  employee_code?: unknown;
  latest_status?: string;
  latest_work_date?: string;
  months?: Record<string, Record<string, string>>;
}

/** ก้อนเดือน `{ "01": "ฝ" … }` → `[วันที่, สถานะ]` เรียงตามวันจริง (คีย์ในก้อนไม่ได้เรียง) */
function atmsDays(doc: WorkStatusDoc): [string, string][] {
  const days: [string, string][] = [];
  for (const [month, byDay] of Object.entries(doc.months ?? {}))
    for (const [day, value] of Object.entries(byDay ?? {})) {
      const iso = day.length > 2 ? day : `${month}-${day.padStart(2, "0")}`;
      if (typeof value === "string" && value.trim()) days.push([iso, value.trim()]);
    }
  return days.sort((a, b) => a[0].localeCompare(b[0]));
}

/** สรุปไม่กี่ค่าจากสถานะรายวัน */
function atmsBrief(doc: WorkStatusDoc, days: [string, string][]): AtmsBrief {

  const training = days.filter(([, v]) => v === "ฝ");
  const firstTraining = training[0]?.[0] ?? "";
  /* ออกงาน = `A…` หลังเริ่มฝึก · ไม่เคยฝึกเลย (คนเก่าย้ายมา) ไม่นับ */
  const firstWork = firstTraining
    ? (days.find(([iso, v]) => v.toUpperCase().startsWith("A") && iso > firstTraining)?.[0] ?? "")
    : "";
  const latest = (doc.latest_status ?? days.at(-1)?.[1] ?? "").trim();

  return {
    trainingDays: training.length,
    firstTraining,
    lastTraining: training.at(-1)?.[0] ?? "",
    firstWork,
    latestStatus: latest,
    latestLabel: workStatusFullLabel(latest),
    latestDate: (doc.latest_work_date ?? days.at(-1)?.[0] ?? "").slice(0, 10),
    exited: isExitStatus(latest),
  };
}

interface AtmsRead {
  brief: AtmsBrief;
  /** วันที่ → สถานะ — ใช้นับวันฝึกงาน (`trainedDays`) ไม่ส่งออกไปหน้าจอ */
  days: Map<string, string>;
}

/** ATMS ของหลายรหัสในคิวรีเดียว — พังก็แค่ไม่มีข้อมูล ATMS */
async function readAtms(codes: string[]): Promise<Map<string, AtmsRead>> {
  const out = new Map<string, AtmsRead>();
  if (!codes.length) return out;
  try {
    const col = await etlCol<WorkStatusDoc>("workStatus");
    const docs = await col
      .find(
        { employee_code: { $in: [...codes, ...codes.map(Number).filter(Number.isFinite)] } },
        { projection: { employee_code: 1, latest_status: 1, latest_work_date: 1, months: 1 } },
      )
      .toArray();
    for (const doc of docs) {
      const days = atmsDays(doc);
      out.set(String(doc.employee_code), { brief: atmsBrief(doc, days), days: new Map(days) });
    }
  } catch (err) {
    console.warn("[onboarding] อ่าน ATMS ไม่สำเร็จ —", err);
  }
  return out;
}

/** สถานะในทะเบียน พจส. ของหลายรหัส — พังก็แค่ไม่มีสถานะ */
async function readRegistryStatus(codes: string[]): Promise<Map<string, RegistryStatus>> {
  const out = new Map<string, RegistryStatus>();
  if (!codes.length) return out;
  try {
    const docs = await readDrivers<{
      drivercode: string;
      active?: unknown;
      statusOverride?: unknown;
      resignation?: { dateISO?: unknown; reasonLabel?: unknown } | null;
    }>(["active", "statusOverride", "resignation"], { codes });
    for (const d of docs) {
      const active = d.statusOverride === "active" || d.statusOverride === "resigned" ? d.statusOverride === "active" : d.active === true;
      out.set(d.drivercode, {
        active,
        resignedOn: active ? "" : String(d.resignation?.dateISO ?? "").slice(0, 10),
        reason: active ? "" : String(d.resignation?.reasonLabel ?? "").trim(),
      });
    }
  } catch (err) {
    console.warn("[onboarding] อ่านทะเบียน พจส. ไม่สำเร็จ —", err);
  }
  return out;
}

/**
 * ทะเบียน/ยี่ห้อของรถที่สำเนาในคำขอว่าง — แถวนำเข้าจาก Google Sheet (4 พ.ย. 2569) เก็บแค่เลขรถ
 * (เช่น KP99) · เติมตอนอ่านจาก `Boom_ETL.vehicles` ไม่เขียนกลับ · พังก็แค่โชว์เลขรถอย่างเดียว
 */
async function readVehiclePlates(codes: string[]): Promise<Map<string, { plateNo: string; brand: string }>> {
  const out = new Map<string, { plateNo: string; brand: string }>();
  if (!codes.length) return out;
  try {
    const vehicles = await etlCol<{ code?: string; plate_no?: string; brand?: string }>("vehicles");
    const docs = await vehicles
      .find({ code: { $in: codes } }, { projection: { code: 1, plate_no: 1, brand: 1 } })
      .toArray();
    for (const d of docs) {
      const plateNo = (d.plate_no ?? "").trim();
      if (d.code && plateNo) out.set(d.code.trim(), { plateNo, brand: (d.brand ?? "").trim() });
    }
  } catch (err) {
    console.warn("[onboarding] อ่านทะเบียนรถไม่สำเร็จ —", err);
  }
  return out;
}

/** บันทึกรายวันที่ RC กรอกเอง (รหัส พจส. + `rq:<id>` ของคนที่ยังไม่มีรหัส) — พังก็แค่นับจาก ATMS อย่างเดียว */
async function readManualDays(keys: string[]): Promise<Map<string, Record<string, { code: string }>>> {
  try {
    return await loadManualDays(keys);
  } catch (err) {
    console.warn("[onboarding] อ่านบันทึกรายวันไม่สำเร็จ —", err);
    return new Map();
  }
}

/**
 * วันฝึกงานจริง — วันที่สถานะเป็น `ฝ` ตั้งแต่วันเริ่มฝึกถึงวันนี้ · RC กรอกเองชนะ ATMS (กติกาเดียวกับรายงาน RC Alert)
 * · บันทึกก่อนมีรหัส (`rq:<id>`) นับรวมด้วย ส่วนที่ซ้ำวันกับรหัสจริง รหัสจริงชนะ
 */
function countTrainedDays(
  start: string,
  atms: Map<string, string> | undefined,
  manual: (Record<string, { code: string }> | undefined)[],
): number {
  const today = todayInBangkok();
  const merged = new Map(atms ?? []);
  /* ลำดับใน `manual` = ตัวท้ายชนะ */
  for (const byDay of manual) for (const [iso, e] of Object.entries(byDay ?? {})) merged.set(iso, e.code);
  let n = 0;
  for (const [iso, code] of merged) if (code === "ฝ" && (!start || iso >= start) && iso <= today) n++;
  return n;
}

async function toRecords(docs: WithId<RequisitionDoc>[]): Promise<OnboardingRecord[]> {
  const codes = [...new Set(docs.map((d) => d.drivercode).filter(Boolean))];
  const dailyKeys = [...codes, ...docs.map((d) => requisitionDailyKey(d._id.toHexString()))];
  /* สถานะใบสมัครที่ผูกไม่ขึ้นกับ ATMS/ทะเบียน — อ่านพร้อมกันบน `toRequisition()` ชุดเดียวกับที่กางลงแถว */
  const base = docs.map(toRequisition);
  const noPlate = [...new Set(base.filter((r) => r.vehicle?.code && !r.vehicle.plateNo).map((r) => r.vehicle!.code))];
  const [atms, registry, manual, plates] = await Promise.all([
    readAtms(codes),
    readRegistryStatus(codes),
    readManualDays(dailyKeys),
    readVehiclePlates(noPlate),
    attachMatchStatus(base),
  ]);
  return docs.map((doc, i) => {
    const read = doc.drivercode ? atms.get(doc.drivercode) : undefined;
    const plate = base[i].vehicle && !base[i].vehicle.plateNo ? plates.get(base[i].vehicle.code) : undefined;
    const row: OnboardingRecord = {
      ...base[i],
      ...(plate ? { vehicle: { ...base[i].vehicle!, plateNo: plate.plateNo, brand: base[i].vehicle!.brand || plate.brand } } : {}),
      onboarding: doc.onboarding ?? {},
      atms: read?.brief ?? null,
      registry: doc.drivercode ? (registry.get(doc.drivercode) ?? null) : null,
    };
    const own = [
      manual.get(requisitionDailyKey(doc._id.toHexString())),
      doc.drivercode ? manual.get(doc.drivercode) : undefined,
    ];
    row.trainedDays = countTrainedDays(trainingStart(row), read?.days, own);
    /* รอรับรถ = RC ลง `ร` เอง (ไม่ดู ATMS) · บันทึกก่อนมีรหัสรวมด้วย วันซ้ำ = รหัสจริงชนะ (ตัวท้ายใน `own`) */
    const merged = new Map<string, string>();
    for (const byDay of own) for (const [iso, e] of Object.entries(byDay ?? {})) merged.set(iso, e.code);
    row.handoverMarkedOn = handoverSince(merged);
    /* ส่ง `ร`/`ฝ` ไปเฉพาะแถวขั้นฝึกงาน — หน้าจอใช้คิดรอรับรถใหม่ตอนกรอกช่อง (`withDayEdit`) */
    if (stageOf(row) === "training") {
      const marks = [...merged].filter(([, code]) => isHandoverMark(code));
      if (marks.length) row.handoverMarks = Object.fromEntries(marks);
    }
    return row;
  });
}

/* --------------------------------------------------------------------- อ่าน */

export interface Hub {
  records: OnboardingRecord[];
  /** ทะเบียน → สถานะซ่อม (เฉพาะคันที่ไม่ปกติ) */
  repairs: Record<string, RepairStatus>;
  /** ใบสมัครชุดเดียวกับที่ใช้คิดแถว — หน้าผู้สมัครใช้ต่อได้เลย ไม่ต้องอ่านซ้ำ */
  applications: ApplicationSummary[];
}

/** วันที่ไทยของเวลา ISO (UTC) */
const bangkokDay = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t + 7 * 3_600_000).toISOString().slice(0, 10);
};

/**
 * ใบสมัคร “ยกเลิก” ชุดเดียวกับหน้าผู้สมัคร → แถวของแท็บจบ/ยกเลิก
 * · เคยผูกอัตราไว้ → เติมคำขอ + ข้อมูลฝ่ายที่ถูกย้ายไป `pastOnboarding` · ไม่เคยผูก = แถวผู้สมัครเปล่า ๆ
 * · ใบที่ยังผูกอยู่ข้าม (แถวคำขอเดิมขึ้นเป็นจบเองผ่าน `stageOf()`)
 */
function cancelledRows(apps: ApplicationSummary[], docs: WithId<RequisitionDoc>[]): OnboardingRecord[] {
  const linked = new Set(docs.map((d) => d.match?.applicationId).filter(Boolean));
  const archived = new Map<
    string,
    { doc: WithId<RequisitionDoc>; past: NonNullable<RequisitionDoc["pastOnboarding"]>[number]; latest: boolean }
  >();
  for (const doc of docs)
    (doc.pastOnboarding ?? []).forEach((past, i, all) => {
      if (past.applicationId) archived.set(past.applicationId, { doc, past, latest: i === all.length - 1 });
    });
  /* ใบเก่าที่เก็บก่อนมี `past.drivercode` — รหัสบนคำขอยังเป็นของเขาถ้าเป็นคนล่าสุดที่หลุดและยังไม่มีใครมาผูกแทน */
  const exitCode = (hit: ReturnType<typeof archived.get>) =>
    hit ? hit.past.drivercode || (hit.latest && !hit.doc.match ? hit.doc.drivercode || "" : "") : "";

  return apps
    .filter((a) => a.status === "cancelled" && !linked.has(a.id))
    .map((a) => {
      const hit = archived.get(a.id);
      const onboarding = Object.fromEntries(SECTIONS.flatMap((s) => (hit?.past[s] ? [[s, hit.past[s]]] : [])));
      const base: Requisition = hit
        ? toRequisition(hit.doc)
        : {
            id: a.id,
            code: "",
            requestedOn: bangkokDay(a.createdAt),
            branch: "",
            position: "" as Requisition["position"],
            positionOther: "",
            customer: "",
            customerOther: "",
            plant: "",
            hireType: "unspecified",
            replace: null,
            vehicle: null,
            trainer: null,
            status: "cancelled",
            cancelReason: "",
            filledOn: "",
            match: null,
            drivercode: "",
            hireName: "",
            outcome: "",
            trainingStartOn: "",
            note: "",
            requester: { employeeId: "", name: "" },
            history: [],
            createdAt: a.createdAt,
            updatedAt: a.updatedAt,
          };
      return {
        ...base,
        id: a.id,
        match: null,
        hireName: a.fullName,
        drivercode: "",
        vehicle: null,
        trainer: null,
        filledOn: "",
        outcome: "",
        onboarding,
        atms: null,
        applicant: {
          applicationId: a.id,
          ref: a.ref,
          reason: a.exitReason ? exitReasonText(a) : "",
          cancelledOn: bangkokDay(a.cancelledAt || a.updatedAt),
          requisitionId: hit ? hit.doc._id.toHexString() : "",
          drivercode: exitCode(hit),
        },
      };
    });
}

/** ทุกคำขอ (อัตราว่างจนจบ) + ผู้สมัครที่ยกเลิก + ATMS + บอร์ดซ่อม — ขั้นของแต่ละแถวคิดฝั่ง client (`stageOf()`) */
export async function getHub(): Promise<Hub> {
  /* คำขอ → ATMS/ทะเบียน/ใบที่ผูก วิ่งคู่กับบอร์ดซ่อม + ใบสมัคร ไม่ต้องรอกันเป็นทอด (~530 → ~250 ms · 5 พ.ย. 2569) */
  const docsP = requisitions().then((col) =>
    col.find({}, { sort: { requestedOn: -1, code: -1 }, limit: LIST_LIMIT }).toArray(),
  );
  const [[docs, records], repairs, apps] = await Promise.all([
    docsP.then(async (docs) => [docs, await toRecords(docs)] as const),
    getRepairStatuses(),
    listApplications(),
  ]);
  /* ประวัติการแก้คำขอโชว์แค่ใน dialog ซึ่งโหลด journey เอง — ไม่ต้องลากของทุกแถวลงตาราง */
  const lean = records.map((r) => ({ ...r, history: [] }));
  return { records: [...lean, ...cancelledRows(apps, docs)], repairs, applications: apps };
}

/** คำขอที่ไม่ได้ยกเลิก + ATMS — ตัวเลขกำลังคนของแดชบอร์ด (ไม่ต้องใช้บอร์ดซ่อม/ใบสมัครที่ยกเลิก) */
export async function getOnboardingRecords(): Promise<OnboardingRecord[]> {
  const col = await requisitions();
  return toRecords(await col.find({ status: { $ne: "cancelled" } }, { limit: LIST_LIMIT }).toArray());
}

const SUGGEST_PATHS: Record<SuggestKey, string> = {
  rcName: "onboarding.rc.values.rcName",
};

async function getSuggestions(): Promise<Suggestions> {
  try {
    const col = await requisitions();
    const keys = Object.keys(SUGGEST_PATHS) as SuggestKey[];
    const lists = await Promise.all(keys.map((k) => col.distinct(SUGGEST_PATHS[k])));
    return Object.fromEntries(
      keys.map((k, i) => [
        k,
        (lists[i] as unknown[])
          .filter((v): v is string => typeof v === "string" && Boolean(v.trim()))
          .sort((a, b) => a.localeCompare(b, "th", { numeric: true })),
      ]),
    );
  } catch {
    return {};
  }
}

/* ------------------------------------------------------------ เส้นทางรายคน */

export interface JourneyApplication {
  ref: string;
  status: ApplicationStatus;
  createdAt: string;
  phone: string;
}

export interface Journey {
  record: OnboardingRecord;
  application: JourneyApplication | null;
  driver: { drivercode: string; name: string; startDate: string } | null;
  /** ยังไม่มีรหัส แต่ชื่อตรงกับคนในทะเบียน — ให้กดผูกได้ทันที */
  codeMatch: { drivercode: string; name: string } | null;
  /** บอร์ดซ่อมทั้งก้อน (ทะเบียน → สถานะ) — ขั้นยานยนต์ + ป้ายใต้ช่องเลือกรถของ KA · คันปกติไม่อยู่ในนี้ */
  repairs: Record<string, RepairStatus>;
  /** เวลาข้อมูลของบอร์ดซ่อม (`getRepairBoard().syncedAt`) — ขึ้นใต้สถานะในขั้นยานยนต์ */
  repairsSyncedAt: string | null;
  past: { fullName: string; archivedAt: string }[];
  suggestions: Suggestions;
  drivers: DriverOption[];
  vehicles: VehicleOption[];
}

async function readApplication(id: string): Promise<JourneyApplication | null> {
  if (!ObjectId.isValid(id)) return null;
  const col = await hrCol<{ _id: ObjectId; ref?: string; phone?: string; status?: unknown; createdAt?: string }>(
    "applications",
  );
  const doc = await col.findOne(
    { _id: new ObjectId(id) },
    { projection: { ref: 1, phone: 1, status: 1, createdAt: 1 } },
  );
  if (!doc) return null;
  return {
    ref: doc.ref ?? "",
    status: normalizeStatus(doc.status),
    createdAt: doc.createdAt ?? "",
    phone: doc.phone ?? "",
  };
}

/** ชื่อตรงตัว (ยุบช่องว่าง) กับรหัสที่ ATMS ออกให้ ซึ่งยังไม่ถูกผูกกับคำขออื่น */
async function findCodeByName(name: string, selfId: ObjectId): Promise<Journey["codeMatch"]> {
  const hit = await findIssuedCodeByName(name);
  if (!hit) return null;
  const taken = await (await requisitions()).findOne(
    { _id: { $ne: selfId }, drivercode: hit.drivercode, status: { $ne: "cancelled" } },
    { projection: { _id: 1 } },
  );
  return taken ? null : hit;
}

export async function getJourney(id: string): Promise<Journey | null> {
  if (!ObjectId.isValid(id)) return null;
  const col = await requisitions();
  const doc = await col.findOne({ _id: new ObjectId(id) });
  if (!doc) return null;

  const [record] = await toRecords([doc]);
  const soft = <T>(p: Promise<T>): Promise<T | null> =>
    p.catch((err) => {
      console.warn("[onboarding] อ่านข้อมูลเสริมไม่สำเร็จ —", err);
      return null;
    });

  const name = record.match?.fullName || record.hireName;
  const [application, driverDoc, codeMatch, repairBoard, suggestions, drivers, vehicles] = await Promise.all([
    record.match ? soft(readApplication(record.match.applicationId)) : null,
    record.drivercode
      ? soft(
          readDriver<{ driverName?: string; startDate?: string }>(record.drivercode, ["driverName", "startDate"]),
        )
      : null,
    record.drivercode ? null : soft(findCodeByName(name, doc._id)),
    getRepairBoard(),
    getSuggestions(),
    soft(loadDrivers()),
    soft(loadVehicles()),
  ]);

  return {
    record,
    application,
    driver: driverDoc
      ? {
          drivercode: record.drivercode,
          name: (driverDoc.driverName ?? "").trim(),
          startDate: (driverDoc.startDate ?? "").trim(),
        }
      : null,
    codeMatch,
    repairs: repairBoard.statuses,
    repairsSyncedAt: repairBoard.syncedAt,
    past: (doc.pastOnboarding ?? []).map((p) => ({ fullName: p.fullName, archivedAt: p.archivedAt })),
    suggestions,
    drivers: drivers ?? [],
    vehicles: vehicles?.vehicles ?? [],
  };
}

/**
 * คำขอสรรหาของ พจส. คนนี้ (ผูกรหัสไว้ ไม่นับใบยกเลิก · แก้ล่าสุดชนะ) — แท็บ “ข้อมูลฝึกงาน”
 * กับแถว “เอกสาร HR” บนหน้าประวัติรายคนอ่านจากนี่ · `null` = คนนี้ไม่ได้มาจากคำขอสรรหา
 */
export async function getDriverOnboarding(drivercode: string): Promise<OnboardingRecord | null> {
  const code = drivercode.trim();
  if (!code) return null;
  const doc = await (await requisitions()).findOne(
    { drivercode: code, status: { $ne: "cancelled" } },
    { sort: { updatedAt: -1 } },
  );
  if (!doc) return null;
  const [record] = await toRecords([doc]);
  return record;
}

/**
 * คำขอใบเดียว + วันที่สถานะเป็น `ฝ` ตั้งแต่วันเริ่มฝึก (กรอกเองชนะ ATMS · กติกาเดียวกับ `countTrainedDays()`)
 * — หน้าแบบประเมินฝึกงาน (`trainee-eval-store.ts`) ใช้ตรวจว่ายังฝึกงานอยู่ และนับ “ฝึกวันที่เท่าไร” · ใบยกเลิก = `null`
 */
export async function getTraineeRecord(id: string): Promise<{ record: OnboardingRecord; trainingDates: string[] } | null> {
  if (!ObjectId.isValid(id)) return null;
  const doc = await (await requisitions()).findOne({ _id: new ObjectId(id), status: { $ne: "cancelled" } });
  return doc ? traineeRecordOf(doc) : null;
}

/**
 * JR ปัจจุบันของผู้สมัคร (ใบที่ยังไม่ยกเลิกและผูกใบสมัครนี้อยู่ — `match_unique` = ใบเดียว) แบบ `getTraineeRecord()`
 * · การลงเวลา/ประเมินฝึกงานยึดผู้สมัคร ไม่ใช่ JR (Bew 14 ธ.ค. 2569) — RC ย้าย JR กลางทางแล้วคนขับไม่หลุด
 */
export async function getTraineeRecordByApplication(
  applicationId: string,
): Promise<{ record: OnboardingRecord; trainingDates: string[] } | null> {
  if (!ObjectId.isValid(applicationId)) return null;
  const doc = await (await requisitions()).findOne({ "match.applicationId": applicationId, status: { $ne: "cancelled" } });
  return doc ? traineeRecordOf(doc) : null;
}

async function traineeRecordOf(doc: WithId<RequisitionDoc>): Promise<{ record: OnboardingRecord; trainingDates: string[] }> {
  const id = doc._id.toHexString();
  const code = doc.drivercode;
  const [[record], atms, manual] = await Promise.all([
    toRecords([doc]),
    readAtms(code ? [code] : []),
    readManualDays([requisitionDailyKey(id), ...(code ? [code] : [])]),
  ]);
  const merged = new Map(code ? (atms.get(code)?.days ?? []) : []);
  for (const byDay of [manual.get(requisitionDailyKey(id)), code ? manual.get(code) : undefined])
    for (const [iso, e] of Object.entries(byDay ?? {})) merged.set(iso, e.code);
  const start = trainingStart(record);
  const trainingDates = [...merged]
    .filter(([iso, c]) => c === "ฝ" && (!start || iso >= start))
    .map(([iso]) => iso)
    .sort();
  return { record, trainingDates };
}

/**
 * คนที่อยู่ขั้นฝึกงานตอนนี้ **และมีใบสมัครผูก** — หน้าลงเวลาฝึกงาน (`trainee-checkin-store.ts`) ให้เลือกชื่อ
 * · คัดใบสมัครสถานะฝึกงานก่อน (ถูกกว่าอ่าน ATMS ของทุกคำขอ) แล้วตัดสินด้วย `stageOf()` ตัวเดียวกับตาราง
 * · แถวจาก Excel ที่ไม่มีใบสมัครไม่อยู่ในนี้ (ไม่มีวันเกิดให้ยืนยันตัวตน)
 */
export async function getTrainingRecords(): Promise<OnboardingRecord[]> {
  const apps = await hrCol<{ _id: ObjectId; status?: string }>("applications");
  const ids = await apps
    .find({ status: { $in: ["training", "hired"] } }, { projection: { _id: 1 } })
    .map((a) => a._id.toHexString())
    .toArray();
  if (!ids.length) return [];
  const docs = await (await requisitions())
    .find({ status: { $ne: "cancelled" }, "match.applicationId": { $in: ids } })
    .toArray();
  return (await toRecords(docs)).filter((r) => stageOf(r) === "training");
}

/**
 * `getDriverOnboarding()` ทีละหลายรหัส — `GET /api/drivers` ใช้เติมสถานะฝึกงาน + วันแจ้งสรรหา/เริ่มฝึก/รับรถ
 * · กติกาเดียวกัน (ไม่นับใบยกเลิก · แก้ล่าสุดชนะ) · รหัสที่ไม่ได้มาจากคำขอสรรหาไม่มีในผลลัพธ์
 */
export async function getDriversOnboarding(drivercodes: readonly string[]): Promise<Map<string, OnboardingRecord>> {
  const codes = [...new Set(drivercodes.map((c) => c.trim()).filter(Boolean))];
  if (!codes.length) return new Map();
  const docs = await (await requisitions())
    .find({ drivercode: { $in: codes }, status: { $ne: "cancelled" } }, { sort: { updatedAt: -1 } })
    .toArray();
  const latest = new Map<string, WithId<RequisitionDoc>>();
  for (const doc of docs) if (!latest.has(doc.drivercode)) latest.set(doc.drivercode, doc);
  const records = await toRecords([...latest.values()]);
  return new Map(records.map((r) => [r.drivercode, r]));
}

/**
 * JR ทุกใบที่เคยผูกรหัสเหล่านี้ — **รวมใบยกเลิก** (ต่างจาก `getDriversOnboarding()`) และอัตราที่คนหลุดไปแล้ว
 * (`pastOnboarding.drivercode`) · เรียงตามวันแจ้งสรรหา เก่า → ใหม่ · รหัสที่ไม่เคยมี JR ไม่มีในผลลัพธ์
 */
export async function getDriversRequisitionHistory(
  drivercodes: readonly string[],
): Promise<Map<string, DriverRequisitionRef[]>> {
  const codes = [...new Set(drivercodes.map((c) => c.trim()).filter(Boolean))];
  const out = new Map<string, DriverRequisitionRef[]>();
  if (!codes.length) return out;
  const docs = await (await requisitions())
    .find(
      { $or: [{ drivercode: { $in: codes } }, { "pastOnboarding.drivercode": { $in: codes } }] },
      { projection: { code: 1, requestedOn: 1, status: 1, drivercode: 1, "pastOnboarding.drivercode": 1 } },
    )
    .toArray();
  const wanted = new Set(codes);
  for (const doc of docs) {
    const linked = doc.drivercode ?? "";
    const holders = new Set([linked, ...(doc.pastOnboarding ?? []).map((p) => p.drivercode ?? "")]);
    for (const code of holders) {
      if (!wanted.has(code)) continue;
      const list = out.get(code) ?? [];
      list.push({
        jr: doc.code,
        requisitionId: doc._id.toHexString(),
        requestedOn: doc.requestedOn ?? "",
        status: doc.status,
        linked: code === linked,
      });
      out.set(code, list);
    }
  }
  for (const list of out.values())
    list.sort((a, b) => a.requestedOn.localeCompare(b.requestedOn) || a.jr.localeCompare(b.jr));
  return out;
}

export interface RcForm {
  record: OnboardingRecord;
  codeMatch: Journey["codeMatch"];
  /** RC ผู้แจ้งที่เคยกรอก — กันสะกดคนละแบบ */
  rcNames: string[];
}

/** ส่วน RC ของคำขอหนึ่งใบ — กล่อง “ข้อมูล RC” บนหน้าผู้สมัครอ่านจากนี่ (เบากว่า `getJourney()`) */
export async function getRcForm(id: string): Promise<RcForm | null> {
  if (!ObjectId.isValid(id)) return null;
  const doc = await (await requisitions()).findOne({ _id: new ObjectId(id) });
  if (!doc) return null;
  const [record] = await toRecords([doc]);
  const [codeMatch, suggestions] = await Promise.all([
    record.drivercode
      ? null
      : findCodeByName(record.match?.fullName || record.hireName, doc._id).catch(() => null),
    getSuggestions(),
  ]);
  return { record, codeMatch, rcNames: suggestions.rcName ?? [] };
}

/* -------------------------------------------------------------------- บันทึก */

function cleanValues(patch: OnboardingPatch, before: Record<string, string>, by: string): Record<string, string> {
  const spec = SECTION_SPECS[patch.section];
  const input = patch.values && typeof patch.values === "object" ? patch.values : {};
  const out: Record<string, string> = {};

  for (const field of spec.fields) {
    if (field.byUser) {
      out[field.key] = by;
      continue;
    }
    if (field.readOnly) {
      if (before[field.key]) out[field.key] = before[field.key];
      continue;
    }
    if (!fieldApplies(field, input as Record<string, string>)) continue;
    const raw = (input as Record<string, unknown>)[field.key];
    const v = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
    if (!v) continue;

    const max = field.kind === "textarea" ? MAX_LONG : MAX_SHORT;
    if (v.length > max) throw new RequisitionError(`${field.label}ยาวเกิน ${max} ตัวอักษร`);
    if (field.kind === "date" && !ISO.test(v)) throw new RequisitionError(`${field.label}ไม่ถูกต้อง`);
    if (field.past && v.slice(0, 10) > todayInBangkok())
      throw new RequisitionError(`${field.label}ต้องไม่เกินวันนี้${field.key === "handoverOn" ? " — ลงวันที่เมื่อรับรถแล้วจริง" : ""}`);
    if (field.kind === "number" && !(Number(v) >= 0 && Number(v) <= 1000))
      throw new RequisitionError(`${field.label}ต้องเป็นตัวเลข`);
    if (field.key === "outcome" ? !isOutcome(v) : field.kind === "select" && !field.options?.some((o) => o.value === v))
      throw new RequisitionError(`${field.label}: ไม่มีตัวเลือก “${v}”`);

    out[field.key] = v;
  }
  return out;
}

function changeNote(patch: OnboardingPatch, before: Record<string, string>, after: Record<string, string>): string[] {
  const changes: string[] = [];
  for (const field of SECTION_SPECS[patch.section].fields) {
    const a = before[field.key] ?? "";
    const b = after[field.key] ?? "";
    if (a === b) continue;
    if (!b) changes.push(`ล้าง${field.label}`);
    else if (field.kind === "select" || field.kind === "date" || field.kind === "number")
      changes.push(`${field.label} ${field.options?.find((o) => o.value === b)?.label ?? b}`);
    else changes.push(field.label);
  }
  return changes;
}

/**
 * บันทึกข้อมูลของ**ฝ่ายเดียว** (`$set` เฉพาะ `onboarding.<ฝ่าย>` — สองฝ่ายบันทึกพร้อมกันไม่ทับกัน)
 *
 * **จุด sync ที่ระบบทำให้เอง**
 * - RC `drivercode` → สะพานไปตารางฝึกงาน/ทะเบียน/ATMS (ต้องมีในทะเบียนหรือ ATMS ออกรหัสแล้ว)
 *   และ**รับเข้าทะเบียนประวัติ** · ผลสิ้นสุด + วันที่ → บันทึกพ้นสภาพในทะเบียน (`registry-sync.ts`)
 * - KA ครูฝึก/รถ → เขียนลงตัวคำขอ (แหล่งเดียวกับที่ตารางฝึกงานอ่าน)
 * - รับรถ “ผ่าน” + มีวันรับรถ → ใบสมัครที่ผูกไว้เป็น “ปฏิบัติงาน”
 */
export async function updateOnboardingSection(
  id: string,
  patch: OnboardingPatch,
  by: string,
): Promise<OnboardingRecord> {
  if (!isSection(patch.section)) throw new RequisitionError("ไม่รู้จักส่วนที่จะบันทึก");
  if (!ObjectId.isValid(id)) throw new RequisitionError("ไม่พบคำขอที่ระบุ");

  const col = await requisitions();
  const current = await col.findOne({ _id: new ObjectId(id) });
  if (!current) throw new RequisitionError("ไม่พบคำขอที่ระบุ");

  const before = current.onboarding?.[patch.section]?.values ?? {};
  const values = cleanValues(patch, before, by);
  if (patch.section === "rc" && patch.exit && typeof patch.exit === "object") {
    const outcome = typeof patch.exit.outcome === "string" ? patch.exit.outcome.trim() : "";
    const exitOn = typeof patch.exit.exitOn === "string" ? patch.exit.exitOn.trim() : "";
    /* ค่าเดิมที่นำเข้า (เช่น “รับรถแล้ว”) ส่งกลับมาได้ · ค่าใหม่ต้องเป็นผลสิ้นสุดจริง */
    if (outcome && outcome !== before.outcome && !END_OUTCOMES.some((o) => o.value === outcome))
      throw new RequisitionError(`ผลสิ้นสุด: ไม่มีตัวเลือก “${outcome}”`);
    if (exitOn && !ISO.test(exitOn)) throw new RequisitionError("วันที่สิ้นสุดไม่ถูกต้อง");
    if (outcome && END_OUTCOMES.some((o) => o.value === outcome) && !exitOn)
      throw new RequisitionError("ระบุวันที่สิ้นสุด");
    delete values.outcome;
    delete values.exitOn;
    if (outcome) values.outcome = outcome;
    if (exitOn) values.exitOn = exitOn;
  }
  const at = new Date().toISOString();
  const set: Record<string, unknown> = {
    [`onboarding.${patch.section}`]: { values, updatedAt: at, updatedBy: by },
    updatedAt: at,
  };
  const changes = changeNote(patch, before, values);

  if (patch.section === "rc" && typeof patch.drivercode === "string") {
    const code = patch.drivercode.trim();
    if (code !== (current.drivercode ?? "")) {
      if (code && !(await isIssuedDriverCode(code)))
        throw new RequisitionError(`รหัส พจส. ${code} ไม่ถูกต้อง — ใช้รหัสตัวเลขจากชีตรหัส พจส.`);
      set.drivercode = code;
      changes.push(code ? `ผูกรหัส ${code}` : "ถอดรหัส พจส.");
    }
  }

  if (patch.section === "ka") {
    if (typeof patch.trainerDrivercode === "string" && patch.trainerDrivercode !== (current.trainer?.drivercode ?? "")) {
      const trainer = patch.trainerDrivercode ? await person(patch.trainerDrivercode, "ครูฝึก") : null;
      set.trainer = trainer;
      changes.push(trainer ? `ครูฝึก ${trainer.name}` : "ถอดครูฝึก");
    }
    if (typeof patch.vehicleCode === "string" && patch.vehicleCode !== (current.vehicle?.code ?? "")) {
      const next = await vehicle(patch.vehicleCode);
      set.vehicle = next;
      changes.push(next ? `รถ ${next.code}` : "ถอดรถ");
    }
  }

  const note = `${STEP_META[patch.section].short}${changes.length ? ` — ${changes.slice(0, 4).join(" · ")}` : ""}`;
  const updated = await col.findOneAndUpdate(
    { _id: current._id },
    { $set: set, $push: { history: { at, by, from: current.status, to: current.status, note } } },
    { returnDocument: "after" },
  );
  if (!updated) throw new RequisitionError("ไม่พบคำขอที่ระบุ");

  /* รับรถผ่าน → ใบสมัครเป็น “ปฏิบัติงาน” (ล้มเหลวไม่ทำให้การบันทึกของฝ่ายนี้ล้ม) · ผลรับรถเว้นว่าง
     = ผ่าน เหมือน `stageOf()` ที่นับวันรับรถจริงเป็นรับรถแล้ว (DRV2611-0060 ค้างฝึกงาน 17 พ.ย. 2569) */
  if (patch.section === "handover" && values.handoverOn && (!values.result || values.result === HANDOVER_PASS) && current.match) {
    try {
      const app = await readApplication(current.match.applicationId);
      if (app?.status === "training") {
        await updateApplication(current.match.applicationId, { status: "working" }, by);
        await syncRequisitionForApplication(current.match.applicationId, "working", by);
      }
    } catch (err) {
      console.warn("[onboarding] อัปเดตใบสมัครเป็นปฏิบัติงานไม่สำเร็จ —", err);
    }
  }

  const [row] = await toRecords([updated]);

  /* รับเข้าทะเบียน/บันทึกพ้นสภาพ — ทุกครั้งที่ RC หรือขั้นรับรถบันทึก (ซ้ำได้ ไม่ทับคนที่อยู่ในทะเบียนแล้ว) */
  if (patch.section === "rc" || patch.section === "handover") {
    try {
      await syncRegistryFromRequisition(row, by);
    } catch (err) {
      console.warn("[onboarding] ส่งเข้าทะเบียนประวัติไม่สำเร็จ —", err);
    }
  }
  return row;
}

/**
 * พ้นสภาพระหว่างฝึกงาน — **จุดเดียวที่ปิดคนฝึกงาน** = ตารางผู้สมัคร → สถานะ → ยกเลิก (Bew 21 พ.ย. 2569)
 *
 * เดิม (25 ต.ค.) RC กด `ลอ`/`ปอ` ในตารางสถานะฝึกงานรายวันแล้วระบบปิดให้ (`exitFromDaily`) — ตอนนี้ตารางรายวัน
 * แสดงผลอย่างเดียว · เรียก **ก่อน** ยกเลิกใบสมัคร (ตอนที่ RQ ยังผูกใบนี้อยู่) แล้วผู้เรียกยกเลิกใบ + คืน JR ต่อเอง
 *
 * 1. ลงรหัส `ลอ`/`ปอ` (+`trial`) ในตารางรายวันวันที่พ้นสภาพ — RC Alert / ตารางรายวันเห็นตรงกัน ไม่ต้องคีย์ซ้ำ
 * 2. ผลสิ้นสุด RC + วันที่สิ้นสุด (`updateOnboardingSection` → `syncRegistryFromRequisition`):
 *    ฝึกงาน 1-2 วัน = ซ่อนจากทะเบียน (`excludeFromRegistry`) · ลาออก/ปลด = บันทึกพ้นสภาพ
 *
 * ไม่เจอ RQ ที่ผูกใบนี้ = ไม่ทำอะไร (คืน `false`) · ล้มที่ขั้นรายวันไม่ขวางขั้นอื่น
 */
export async function exitTrainee(
  applicationId: string,
  input: { kind: TraineeExitKind; dateISO: string; reason: string },
  by: string,
): Promise<boolean> {
  const exit = traineeExitOf(input.kind);
  if (!exit || !ISO.test(input.dateISO)) throw new RequisitionError("ข้อมูลพ้นสภาพไม่ถูกต้อง");
  const current = await (await requisitions()).findOne({
    "match.applicationId": applicationId,
    status: { $ne: "cancelled" },
  });
  if (!current) return false;

  const key = current.drivercode?.trim() || requisitionDailyKey(current._id.toHexString());
  try {
    await setTraineeDaily(key, { dateISO: input.dateISO, code: exit.code, note: input.reason, trial: exit.value === "trial" }, by);
  } catch (err) {
    console.warn("[onboarding] ลงรหัสพ้นสภาพในตารางรายวันไม่สำเร็จ —", err);
  }

  await updateOnboardingSection(
    current._id.toHexString(),
    {
      section: "rc",
      values: current.onboarding?.rc?.values ?? {},
      exit: { outcome: exit.outcome, exitOn: input.dateISO },
    },
    by,
  );
  return true;
}
