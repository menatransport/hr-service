import { CarFront, IdCard } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Controllable, ExitType } from "@/app/recruitment/_lib/resign-reasons/types";
import { OTHER, POSITIONS, type RequisitionStatus } from "@/app/recruitment/_lib/requisitions/types";

/**
 * ทะเบียนประวัติ พจส. — ชนิดข้อมูลและตัวช่วยแสดงผล **ใช้ได้ทั้ง server และ client**
 *
 * แยกจาก `registry.ts` เพราะไฟล์นั้น `import "mongodb"` — ตารางฝั่ง client
 * จะลากไดรเวอร์ทั้งก้อนเข้าบันเดิลทันทีถ้าเอาชนิดข้อมูลไปไว้ด้วยกัน
 * (ท่าเดียวกับ `lib/recruitment/types.ts`)
 *
 * **คำศัพท์กับรหัสทั้งหมดในไฟล์นี้ลอกมาจากระบบที่ใช้งานจริง** —
 * `mena-next-lb/src/lib/main-driver-registry.ts` หน้า `/registry-history`
 * ฝ่ายบุคคลอ่านคำเหล่านี้อยู่ทุกวันแล้ว **ห้ามเปลี่ยนคำเอง** ("ลูกค้า" ไม่ใช่
 * "กลุ่มรถ", "แพล้นท์" ไม่ใช่ "โรงงาน", "พจส." ไม่ใช่ "พนักงานประจำ")
 *
 * **ทุกอย่างที่ต้องอ่านนาฬิกาถูกคิดมาจากฝั่งเซิร์ฟเวอร์แล้ว** (`licenseDaysLeft`,
 * `tenureMonths`) — ถ้าให้ client คำนวณเอง วันที่ของเครื่องผู้ใช้กับของเซิร์ฟเวอร์
 * จะให้ผลต่างกันตอน hydrate แล้ว React จะเตือนทั้งหน้า
 */

/* ------------------------------------------------------- ประเภทพนักงาน */

export type OwnerTypeKey = "1" | "2" | "3" | "4";

/** 1=พจส. 2=พจร. 3=สนง 4=พจส.สแปร์ — ตรงกับที่ ATMS ใช้ */
export const OWNER_TYPE_LABELS: Record<OwnerTypeKey, string> = {
  "1": "พจส.",
  "2": "พจร.",
  "3": "สนง",
  "4": "พจส.สแปร์",
};

export const OWNER_TYPE_KEYS: OwnerTypeKey[] = ["1", "2", "3", "4"];

/**
 * ค่าดิบของ `owner_type` มาปนกันสองแบบ — รหัสตัวเลข (`1`, `2.0`) กับข้อความไทย
 * (`ซัพพลายเออร์`, `พจส.สแปร์`, `สนง`) — ตัวนี้ยุบให้เหลือรหัสเดียว
 *
 * ลำดับการตรวจสำคัญ: `สแปร์` ต้องมาก่อน `พจส` เพราะ "พจส.สแปร์" เข้าเงื่อนไขทั้งคู่
 */
export function resolveOwnerTypeKey(raw: string | null | undefined): OwnerTypeKey | null {
  const value = (raw ?? "").trim();
  if (!value) return null;

  if (/สแปร์/.test(value)) return "4";
  if (/สนง/.test(value)) return "3";
  if (/พจร/.test(value)) return "2";
  if (/พจส/.test(value)) return "1";

  const num = value.replace(/\.0$/, "");
  return OWNER_TYPE_KEYS.includes(num as OwnerTypeKey) ? (num as OwnerTypeKey) : null;
}

export function ownerTypeLabel(raw: string | null | undefined): string {
  const key = resolveOwnerTypeKey(raw);
  return key ? OWNER_TYPE_LABELS[key] : (raw ?? "").trim();
}

/* -------------------------------------------------------------- สาขา */

export type DriverSiteKey = "latkrabang" | "saraburi" | "bangpakong";

/** รหัสสาขาดิบ → สาขาที่ฝ่ายบุคคลเรียก (ลอกจาก `DRIVER_SITE_TABS` ของระบบเดิม) */
export const DRIVER_SITES: { key: DriverSiteKey; label: string; branches: string[] }[] = [
  { key: "latkrabang", label: "ลาดกระบัง", branches: ["2", "5"] },
  { key: "saraburi", label: "สระบุรี", branches: ["3"] },
  { key: "bangpakong", label: "บางปะกง", branches: ["7"] },
];

/**
 * คุกกี้จำแท็บสาขาบนหน้าทะเบียน — เข้าไปดูประวัติแล้วกด “กลับ” ต้องกลับมาแท็บเดิม ไม่เด้งไปแท็บตาม site
 * (Bew 11 พ.ย. 2569) · หน้า server อ่านไปส่งเป็น `savedSite` จึงไม่กระพริบตอน hydrate · หมดเมื่อปิดเบราว์เซอร์
 */
export const DRIVER_SITE_COOKIE = "hrs.drivers-site";

export function siteOfBranch(branch: string): DriverSiteKey | null {
  const value = branch.trim().replace(/\.0$/, "");
  return DRIVER_SITES.find((site) => site.branches.includes(value))?.key ?? null;
}

/**
 * ตำแหน่งของ พจส. ลาดกระบัง (งานโม่) — ป้ายชุดเดียวกับฟอร์มขออัตรา (`POSITIONS` ไม่เอา “อื่นๆ”)
 * · กล่อง “เพิ่มพนักงาน” บังคับเลือกเมื่อสาขาเป็นลาดกระบัง (Bew 8 พ.ย. 2569)
 */
export const MIXER_POSITIONS: string[] = POSITIONS.filter((p) => p.value !== OTHER).map((p) => p.label);

/** ชื่อสาขาที่อ่านออก — รหัสที่ไม่อยู่ในสามสาขาหลักคืนค่าดิบไป ไม่เดาชื่อให้ */
export function siteLabel(branch: string): string {
  const key = siteOfBranch(branch);
  if (key) return DRIVER_SITES.find((s) => s.key === key)!.label;
  return branch.trim().replace(/\.0$/, "");
}

/* --------------------------------------------------------------- รถ */

/** Mixer 6 ล้อ → MS · 10 ล้อ → ML */
export type VehicleMix = "MS" | "ML";

export function vehicleMixLabel(vehicleType: string): VehicleMix | null {
  const t = vehicleType.trim();
  if (!t) return null;
  if (/10\s*ล้อ/.test(t)) return "ML";
  if (/6\s*ล้อ/.test(t)) return "MS";
  return null;
}

export interface DriverVehicle {
  /** เลขรถ — รหัสภายในที่ลาดกระบังใช้เรียกกันเป็นหลัก */
  code: string;
  /** ทะเบียนรถ */
  plateNo: string;
  vehicleType: string;
  mix: VehicleMix | null;
  brand: string;
  model: string;
  /** `fleet` ในฐานข้อมูล = **ลูกค้า** ในภาษาที่ฝ่ายบุคคลใช้ */
  fleet: string;
  /** แพล้นท์ต้นทาง */
  plant: string;
}

/* ------------------------------------------------- สถานะการทำงานรายวัน */

/** ตัวย่อสถานะจาก ATMS → ความหมายเต็ม (ลอกทั้งชุดจากระบบเดิม) */
export const WORK_STATUS_LABELS: Record<string, string> = {
  A: "ทำงานปกติ",
  A75: "ทำงาน 6 ชม.",
  A50: "ทำงาน 4 ชม.",
  A25: "ทำงาน 2 ชม.",
  "Aส": "พจส มาทำงานสาย",
  "Aป": "พจส.ปฏิเสธโอนย้าย",
  "Aน": "พจส.หนีกลับก่อนเวลา",
  "Aด": "พจส.ด่าว่าบริษัทฯเสียหาย",
  "Aค": "รถและคนทำงานเต็มวัน เป็นครูฝึก",
  "Aซ": "รถพจส.ซ่อมและพจส.ไปขับคันอื่นแทน",
  "Aล": "รถพจส.ซ่อมและพจส.ไปขับแทนคันที่ พจส.ลา",
  AX: "วันทำงานรถเช่าเหมา (จ่ายครึ่งราคา)",
  "ฝ": "พจส.ฝึกงาน",
  /* ไม่ใช่รหัสของ ATMS — RC กรอกเองในตารางสถานะฝึกงาน = ฝึกจบ รอรับรถ (`HANDOVER_CODE` · Bew 9 พ.ย. 2569) */
  "ร": "พจส.รอรับรถ",
  /* ไม่ใช่รหัสของ ATMS — RC กรอกเองในตารางสถานะฝึกงาน (Bew 16 พ.ย. 2569) */
  "ข": "พจส.ขาดงาน",
  "ล": "พจส.จองลาล่วงหน้า",
  "ก": "พจส.ลากิจฉุกเฉิน",
  "ป": "พจส.ลาป่วยฉุกเฉิน",
  "กด": "พจส.กักตัวได้ประกันรายได้",
  "กม": "พจส.กักตัวไม่ได้ประกันรายได้",
  "ย": "พจส.หยุดไม่ได้รับเงิน",
  "จ": "พจส.บาดเจ็บในการทำงาน",
  "ลอ": "พจส.ลาออก",
  "ปอ": "พจส.ถูกปลด",
  X: "ตกคิว/ไม่ได้งาน",
  "ลส": "พจส.อบรม ต่อบัตร สอบ",
  "ลพ": "รถว่างจากพจส.ถูกพักงาน",
  "ลข": "รถว่างจากพจส.ขาดงาน",
  "ลซ": "รถซ่อม ปฏิเสธไม่ขึ้นคันอื่น",
};

/**
 * รหัส “รับรถ” — **ตัวเดียวที่เปลี่ยนคนฝึกงานเป็นรอรับรถ** (แทน 3 เงื่อนไขเดิม · Bew 9 พ.ย. 2569)
 * · นับเฉพาะที่ RC กรอกเอง (`trainee_daily`) · กรอก `ฝ` ทีหลัง = กลับไปฝึกงาน (`handoverSince()`)
 */
export const HANDOVER_CODE = "ร";

export function workStatusFullLabel(code: string): string {
  const key = code.trim();
  if (!key) return "";
  if (WORK_STATUS_LABELS[key]) return WORK_STATUS_LABELS[key];

  const upper = key.toUpperCase();
  const match = Object.keys(WORK_STATUS_LABELS).find((k) => k.toUpperCase() === upper);
  return match ? WORK_STATUS_LABELS[match] : key;
}

/**
 * รหัสที่แปลว่า **พ้นสภาพ** — ลาออกเอง (`ลอ`) หรือถูกปลด (`ปอ`)
 *
 * สองตัวนี้ไม่ใช่ “วันที่ไม่ได้ทำงาน” เหมือน `ล` หรือ `X` แต่เป็น **วันสุดท้ายของ
 * การเป็นพนักงาน** · ทั้งระบบใช้สีแดง (`alert`) กับการพ้นสภาพอยู่แล้ว
 * (วงรูปใน `DriverAvatar` · ป้ายสถานะใน `DriverStatusControl`) รหัสสองตัวนี้
 * จึงต้องเป็นสีเดียวกันทุกที่ที่โผล่ ไม่ใช่จมอยู่กับกองลาหรือกองอื่น ๆ
 */
export const EXIT_STATUS_CODES = ["ลอ", "ปอ"];

export function isExitStatus(code: string): boolean {
  return EXIT_STATUS_CODES.includes(code.trim());
}

/**
 * โทนของชิปสถานะ — เขียว = ได้ออกงาน, เหลือง = ลา, **แดง = พ้นสภาพ**, ฟ้า = อื่น ๆ
 * ใช้ token ของธีม ไม่ใช่สี tailwind ดิบ (ดู `.claude/docs/design-system.md`)
 *
 * **ลำดับการตรวจสำคัญ** — `ลอ` ขึ้นต้นด้วย “ล” จึงเข้าเงื่อนไขของกองลาด้วย
 * ถ้าไม่เช็กการพ้นสภาพก่อน วันที่คนลาออกจะถูกย้อมเหลืองเหมือนวันลาธรรมดา
 * (เหตุผลเดียวกับที่ `resolveOwnerTypeKey()` ต้องเช็ก “สแปร์” ก่อน “พจส”)
 */
export function workStatusTone(code: string): "work" | "leave" | "exit" | "other" {
  const key = code.trim();
  if (!key) return "other";
  if (isExitStatus(key)) return "exit";
  if (key.toUpperCase().startsWith("A")) return "work";
  if (/^[ลL]/.test(key)) return "leave";
  return "other";
}

/* ------------------------------------------- ตัวเลือกสำหรับกรอกเอง */

export interface WorkStatusOption {
  value: string;
  /** `ฝ — พจส.ฝึกงาน` — โค้ดกับความหมายอยู่ด้วยกันเสมอ ดูเหตุผลที่ `WORK_STATUS_GROUPS` */
  label: string;
}

export interface WorkStatusGroup {
  label: string;
  options: WorkStatusOption[];
}

/**
 * รหัสสถานะจัดกลุ่มไว้ให้ dropdown ที่ฝ่ายบุคคลกรอกเอง — **โค้ดคู่กับความหมายเสมอ**
 *
 * คนกรอกจำ `ฝ` กับ `ล` ได้อยู่แล้ว แต่จำ `Aซ` กับ `ลซ` สลับกันได้ง่ายมาก
 * (ตัวหนึ่งคือรถซ่อมแล้วไปขับคันอื่น อีกตัวคือรถซ่อมแล้วปฏิเสธไม่ขึ้นคันอื่น) —
 * ป้ายจึงเป็น `โค้ด — ความหมายเต็ม` ทั้งในรายการและในช่องค้นหา พิมพ์ "ฝ" ก็เจอ
 * พิมพ์ "ฝึกงาน" ก็เจอ · **ความหมายลอกจาก {@link WORK_STATUS_LABELS} ทั้งหมด
 * ห้ามตั้งคำใหม่เอง** — ฝ่ายบุคคลอ่านคำชุดนี้อยู่ทุกวันแล้ว
 *
 * ลำดับกลุ่มเรียงตามความถี่ที่หน้าติดตามฝึกงานต้องใช้ ไม่ใช่ตามตัวอักษร —
 * ทั้งหน้าคือเรื่องการฝึก `ฝ` จึงอยู่บนสุดและเป็นกลุ่มของตัวเอง
 */
export const WORK_STATUS_GROUPS: WorkStatusGroup[] = [
  /* `ฝ` · `ร` · `ข` อยู่กลุ่มเดียว — ชุดที่ RC ใช้ทุกวันกับคนฝึกงาน (Bew 16 พ.ย. 2569) */
  { label: "ฝึกงาน", options: ["ฝ", HANDOVER_CODE, "ข"].map(opt) },
  {
    label: "มาทำงาน",
    options: ["A", "A75", "A50", "A25", "AX", "Aค", "Aซ", "Aล", "Aส", "Aป", "Aน", "Aด"].map(opt),
  },
  { label: "ลา / หยุด", options: ["ล", "ก", "ป", "ลส", "จ", "กด", "กม", "ย"].map(opt) },
  { label: "ไม่ได้งาน / รถว่าง", options: ["X", "ลพ", "ลข", "ลซ"].map(opt) },
  { label: "พ้นสภาพ", options: ["ลอ", "ปอ"].map(opt) },
];

function opt(value: string): WorkStatusOption {
  return { value, label: `${value} — ${WORK_STATUS_LABELS[value]}` };
}

/** รหัสที่กรอกเองได้ = รหัสที่มีความหมายกำกับเท่านั้น ไม่รับตัวอักษรมั่ว ๆ */
export function isWorkStatusCode(value: string): boolean {
  return Object.hasOwn(WORK_STATUS_LABELS, value.trim());
}

/* ------------------------------------------- บันทึกรายวันที่กรอกเอง */

/**
 * หนึ่งวันที่ฝ่ายบุคคลกรอกเอง — **ฟิลด์ของ hr-service ไม่ใช่ของ ETL**
 *
 * เก็บแยกคอลเลกชัน (`hr_service.trainee_daily`) แล้วประกบตอนอ่าน ด้วยเหตุผล
 * เดียวกับ `statusOverride`: `Boom_ETL` เป็นกระจกเงาที่ ETL ทับเป็นรอบ
 * เขียนลงไปตรง ๆ เมื่อไหร่ก็หายเมื่อนั้น
 */
export interface TraineeDailyEntry {
  /** ตัวย่อสถานะที่เลือกจาก {@link WORK_STATUS_GROUPS} */
  code: string;
  note: string;
  /** พ้นสภาพหลังฝึกแค่ 1–2 วัน (เฉพาะ `ลอ`/`ปอ`) — รายงานประจำวันแยกหัวข้อ “ฝึกงาน 1-2 วัน” */
  trial?: boolean;
  /** ISO timestamp */
  recordedAt: string;
  recordedBy: string;
}

/**
 * คีย์บันทึกรายวันของคนที่ยังไม่มีรหัส พจส. (ATMS ยังไม่ออกรหัส) — `rq:<requisitionId>`
 * ใช้แทน `drivercode` ใน `trainee_daily` · RC ผูกรหัสเมื่อไหร่ ย้ายไปรหัสจริงให้
 * (`moveRequisitionDaily()` · Bew 3 พ.ย. 2569)
 */
export const RQ_DAILY_PREFIX = "rq:";
export const requisitionDailyKey = (requisitionId: string) => `${RQ_DAILY_PREFIX}${requisitionId}`;

/** จำนวนวันออกงานรายเดือน — `key` เป็น `YYYY-MM` ของปี ค.ศ. */
export interface DriverWorkMonth {
  key: string;
  year: number;
  month: number;
  days: number;
}

export interface DriverWorkStatus {
  /** ตัวย่อสถานะล่าสุด เช่น `A`, `ล`, `X` */
  latestStatus: string;
  latestWorkDateISO: string;
  /**
   * สถานะรายวัน — คีย์เป็น `YYYY-MM-DD` (ค.ศ.) ค่าเป็นตัวย่อสถานะ
   *
   * นี่คือชุดที่ปฏิทินทั้งปีใช้ · ว่างได้ถ้าต้นทางส่งมาเป็นยอดรวมรายเดือนอย่างเดียว
   * (ดู `toWorkDays()` ใน `registry.ts` ว่ารับรูปแบบไหนได้บ้าง)
   */
  days: Record<string, string>;
  /** ยอดรวมรายเดือน — คิดจาก `days` ถ้ามี ไม่งั้นใช้ตัวเลขที่ต้นทางส่งมาตรง ๆ */
  months: DriverWorkMonth[];
}

/** ชื่อวันในสัปดาห์แบบสั้น เริ่มวันอาทิตย์ — ปฏิทินไทยขึ้นต้นด้วยอาทิตย์ */
export const THAI_WEEKDAYS_SHORT = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

/* ------------------------------------------------- การพ้นสภาพ */

/**
 * สถานะการจ้างที่ **hr-service เป็นเจ้าของ** — ทับค่า `active` ที่มาจาก ETL
 *
 * `active` ของ `Boom_ETL.main_driver` ถูก sync ทับทุกรอบ ถ้าฝ่ายบุคคลกดพ้นสภาพ
 * แล้วเราเขียนลงฟิลด์นั้นตรง ๆ รอบ sync ถัดไปจะดันกลับเป็นปฏิบัติงานเงียบ ๆ
 * จึงเก็บเป็นฟิลด์แยก (`statusOverride`) แล้วค่อยทับตอนอ่าน
 * (`null` = ไม่ทับ ใช้ค่าจาก ETL ตามเดิม)
 */
export type DriverStatus = "active" | "resigned";

/**
 * ชนิดของการพ้นสภาพ — `transfer` = ย้ายไปรถร่วม (พจส. → พจร.) · `pjs` = ย้ายไปพจส. (9 พ.ย. 2569)
 * · สองชนิดหลังบันทึกแค่วันที่ + หมายเหตุ ไม่มีรหัสเหตุผลจาก master
 */
export type DriverExitKind = "resign" | "transfer" | "pjs";

/** รหัสเหตุผลที่ใส่ให้การย้ายไปรถร่วม — ไม่ได้อยู่ใน Reason Code Master (ท่าเดียวกับ `XLS` `ONB`) */
export const TRANSFER_REASON_CODE = "TRF";
export const TRANSFER_LABEL = "ย้ายไปรถร่วม";
/** รหัสเหตุผลที่ใส่ให้การย้ายไปพจส. — ท่าเดียวกับ `TRF` */
export const TO_PJS_REASON_CODE = "PJS";
export const TO_PJS_LABEL = "ย้ายไปพจส.";

/** ป้ายของการพ้นสภาพแต่ละชนิด — ใช้ทั้งป้ายสถานะ หัวฟอร์ม และหน้าประวัติ */
export const EXIT_KIND_LABEL: Record<DriverExitKind, string> = {
  resign: "พ้นสภาพ",
  transfer: TRANSFER_LABEL,
  pjs: TO_PJS_LABEL,
};

/** ป้ายสถานะการจ้างบนตาราง/ไฟล์ส่งออก — ปฏิบัติงาน · พ้นสภาพ · ย้ายไปรถร่วม · ย้ายไปพจส. */
export function employmentLabel(d: { active: boolean; resignation: DriverResignation | null }): string {
  if (d.active) return "ปฏิบัติงาน";
  return EXIT_KIND_LABEL[d.resignation?.kind ?? "resign"];
}

/**
 * เหตุผลการพ้นสภาพมาจาก **Reason Code Master** ใน MongoDB (ก.ย. 2026) — แก้ได้ที่
 * หน้า `/recruitment/admin/settings/resign-reasons` ดู `_lib/resign-reasons/`
 * (ชุด `voluntary-*` / `dismiss-*` / `end-*` ที่เคยฝังอยู่ตรงนี้ถูกแทนทั้งชุดแล้ว)
 *
 * เก็บทั้ง `reasonCode` และ `reasonLabel` ลงฐานข้อมูล — ถ้าวันหนึ่งแก้ป้ายใน master
 * รายการเก่าจะยังอ่านได้ว่าตอนนั้นเลือกคำว่าอะไร
 */
export interface DriverResignation {
  /**
   * `transfer` = ย้ายไปรถร่วม (4 พ.ย. 2569) — นับเป็นพ้นสภาพทุกที่ (แท็บ · dashboard · ห้องเช่า)
   * ต่างแค่ป้ายสถานะ · ไม่มีรหัสเหตุผลจาก master (`reasonCode` = `TRF`)
   * · `pjs` = ย้ายไปพจส. (9 พ.ย. 2569) แบบเดียวกัน (`reasonCode` = `PJS`)
   */
  kind: DriverExitKind;
  /** วันที่พ้นสภาพ `YYYY-MM-DD` (ค.ศ.) */
  dateISO: string;
  reasonCode: string;
  /** ป้ายเหตุผล ณ เวลาที่บันทึก — กันรายการเหตุผลถูกแก้ทีหลังแล้วของเก่าอ่านไม่ออก */
  reasonLabel: string;
  /** หมวดใหญ่ ณ เวลาที่บันทึก · ว่างในระเบียนก่อนมี master */
  categoryLabel: string;
  /** ประเภทการออก (Vol/Inv/Disap) · ว่างในระเบียนก่อนมี master */
  exitType: ExitType | "";
  note: string;
  /** ควบคุมได้? ของรหัสหลัก ณ เวลาที่บันทึก (Exit Interview 24 พ.ย. 2569) · ว่างในระเบียนเก่า */
  controllable: Controllable | "";
  /** เจ้าของการแก้ไขของรหัสหลัก ณ เวลาที่บันทึก */
  owner: string;
  /** รหัสสาเหตุรอง ≤ 2 ตัว (ไม่ซ้ำรหัสหลัก) — บันทึกจาก Exit Interview */
  secondaryCodes: string[];
  /** รหัสหลักล่าสุดมาจากไหน — ฟอร์มพ้นสภาพ · Wave 1 · Wave 2 (ตามกติกาไฟล์: ยึด Wave 2) */
  reasonSource: "status" | "wave1" | "wave2";
  /** เวลาที่กดบันทึก (ISO) — คนละเรื่องกับวันที่พ้นสภาพ */
  recordedAt: string;
  /** รหัสพนักงานของคนที่กดบันทึก */
  recordedBy: string;
}

/* ------------------------------------------------- เอกสารในแฟ้มประวัติ */

/**
 * ประเภทเอกสารในแฟ้มประวัติ พจส. — **ชุดตั้งต้นสำหรับให้ฝ่ายบุคคลตรวจก่อนใช้จริง**
 * (ท่าเดียวกับ `RESIGN_REASON_GROUPS` ข้างบน)
 *
 * `required` คือ “ต้องมีในแฟ้มของทุกคน” ไม่ใช่ “ห้ามบันทึกถ้าไม่มี” — ที่ขาด
 * จะถูกนับให้เห็นบนหน้าประวัติ ไม่ได้ไปขวางการทำงานอะไร เพราะคนขับส่วนใหญ่
 * เข้าระบบมาทาง ETL ตั้งแต่ก่อนมีที่เก็บเอกสาร แฟ้มจึงว่างกันทั้งทะเบียน
 * การบล็อกอะไรสักอย่างเพราะเอกสารไม่ครบ = บล็อกทุกคนตั้งแต่วันแรก
 *
 * เก็บทั้ง `docType` (รหัส) ลงฐานข้อมูล แล้วแปลป้ายตอนอ่าน — ป้ายในนี้แก้ได้
 * โดยของเก่ายังอ่านออก · รหัสที่ไม่รู้จัก (เช่นลบประเภทออกทีหลัง) ตกไปอยู่
 * `เอกสารอื่น ๆ` แทนที่จะหายไปจากหน้าจอ
 */
export interface DriverDocType {
  code: string;
  label: string;
  /** ต้องมีในแฟ้มของทุกคน — ที่ขาดขึ้นโทนเตือนและถูกนับใน `missingRequiredDocs()` */
  required: boolean;
  /** บอกว่าเอกสารใบนั้นต้องเห็นอะไร — เขียนไว้ตรงจุดที่กดแนบ ไม่ใช่ในคู่มือเล่มอื่น */
  hint?: string;
  /**
   * เอกสาร HR ที่ระบบทำจากใบสมัครได้ (ฉบับใน `HR_DOCUMENTS`) — หน้าประวัติแยกไปกลุ่ม “เอกสาร HR”
   * เปิดฉบับจากใบสมัครได้เป็นค่าตั้งต้น แนบฉบับเซ็นแล้วทับได้ (Bew 8 พ.ย. 2569)
   */
  hr?: "profile" | "contract" | "deposit" | "refund";
}

/** รหัสของกองที่รับเอกสารซึ่งไม่เข้าประเภทไหน — **ต้องมีอยู่ใน `DRIVER_DOC_TYPES` เสมอ** */
export const DRIVER_DOC_OTHER = "other";

export const DRIVER_DOC_TYPES: DriverDocType[] = [
  {
    code: "id-card",
    label: "บัตรประชาชน",
    required: true,
    hint: "หน้าที่เห็นเลขบัตรและวันหมดอายุชัด พร้อมลายมือชื่อรับรอง",
  },
  { code: "house-registration", label: "ทะเบียนบ้าน", required: true },
  {
    code: "driver-license",
    label: "ใบขับขี่",
    required: true,
    hint: "ต้องเห็นประเภทใบขับขี่และวันหมดอายุ — ใช้ยืนยันวันที่ในทะเบียนว่าตรงกัน",
  },
  /* คู่กับช่อง `bank_book` ของกล่องเอกสาร — คนที่ไม่มีใบสมัครแนบหน้าสมุดบัญชีเข้าแฟ้มนี้ (Bew 11 พ.ย. 2569) */
  { code: "bank-book", label: "หน้าสมุดบัญชีธนาคาร", required: false },
  {
    code: "medical",
    label: "ใบรับรองแพทย์",
    required: true,
    hint: "ฉบับที่ใช้ตอนเริ่มงาน หรือฉบับล่าสุดถ้ามีการตรวจซ้ำ",
  },
  { code: "criminal-record", label: "ผลตรวจประวัติอาชญากรรม", required: true },
  /* เอกสาร HR สี่ฉบับ — ลำดับตาม `HR_DOCUMENTS` · สัญญาจ้างเป็นรหัสเดิม ไฟล์ที่แนบไว้ก่อนแล้วยังอยู่กองเดิม */
  { code: "hr-profile", label: "รายงานผู้สมัคร", required: false, hr: "profile" },
  {
    code: "contract",
    label: "สัญญาจ้าง",
    required: true,
    hint: "ฉบับที่ลงลายมือชื่อครบทั้งสองฝ่ายแล้ว",
    hr: "contract",
  },
  { code: "hr-deposit", label: "สัญญาค้ำ", required: false, hr: "deposit" },
  { code: "hr-refund", label: "ยินยอมคืนเงินค้ำ", required: false, hr: "refund" },
  {
    code: "bank-book",
    label: "หน้าสมุดบัญชีธนาคาร",
    required: true,
    hint: "ใช้โอนค่าจ้าง — ต้องเห็นชื่อบัญชีและเลขบัญชี",
  },
  {
    code: "training",
    label: "ใบรับรองการอบรม / บัตรประจำตัวผู้ขับรถ",
    required: false,
    hint: "เช่น อบรมขับขี่ปลอดภัย หรือใบอนุญาตขับรถวัตถุอันตราย",
  },
  {
    code: "resignation",
    label: "ใบลาออก / หนังสือแจ้งพ้นสภาพ",
    required: false,
    hint: "มักได้มาหลังคนคนนั้นออกไปแล้ว — แนบย้อนหลังได้ตลอด",
  },
  { code: DRIVER_DOC_OTHER, label: "เอกสารอื่น ๆ", required: false },
];

export function driverDocType(code: string): DriverDocType {
  return (
    DRIVER_DOC_TYPES.find((t) => t.code === code) ??
    DRIVER_DOC_TYPES.find((t) => t.code === DRIVER_DOC_OTHER)!
  );
}

export function driverDocTypeLabel(code: string): string {
  return driverDocType(code).label;
}

export function isDriverDocType(code: string): boolean {
  return DRIVER_DOC_TYPES.some((t) => t.code === code);
}

/**
 * เอกสารหนึ่งใบในแฟ้มประวัติ
 *
 * เก็บเป็น **id ของไฟล์ใน GridFS ไม่ใช่ URL** ต่างจาก `photoUrl` ที่อยู่บน Spaces
 * แบบเปิดสาธารณะ — สำเนาบัตรประชาชนกับสัญญาจ้างปล่อยให้ใครมีลิงก์ก็เปิดได้ไม่ได้
 * (เหตุผลเต็มอยู่ที่หัวไฟล์ `app/recruitment/_lib/drivers/documents.ts`)
 *
 * รูปร่างสี่ฟิลด์แรกตรงกับ `RecordAttachment` ของบันทึกเคสโดยตั้งใจ — ตัวช่วย
 * `attachmentKind()` / `formatFileSize()` ใน `lib/record-case-flow.ts` จึงใช้ซ้ำได้
 * ทั้งก้อน ไม่ต้องมีตารางไอคอนไฟล์ชุดที่สองในระบบ
 */
export interface DriverDocument {
  /** id ในแฟ้ม (ชื่อไฟล์ท้าย `key`) — ใช้ใน `/api/drivers/{code}/documents/{fileId}` */
  fileId: string;
  /** key บน S3 (`mass-image/drivers/…`) — เปิดตรงไม่ได้ ต้องผ่าน route ที่ตรวจสิทธิ์ */
  key: string;
  /** ชื่อไฟล์เดิมของผู้ใช้ */
  name: string;
  /** MIME type ตอนอัปโหลด */
  type: string;
  size: number;
  /** รหัสใน `DRIVER_DOC_TYPES` — ค่าที่ไม่รู้จักถือเป็น `other` ตอนแสดงผล */
  docType: string;
  note: string;
  /** เวลาที่อัปโหลด (ISO) */
  uploadedAt: string;
  /** รหัสพนักงานของคนที่อัป */
  uploadedBy: string;
}

export interface DriverDocGroup {
  type: DriverDocType;
  /** ใหม่สุดอยู่บน — ฉบับล่าสุดคือฉบับที่คนเปิดหน้านี้ตามหา */
  files: DriverDocument[];
}

/**
 * จัดเอกสารเข้ากองตามประเภท — **คืนครบทุกประเภทเสมอ รวมกองที่ยังว่าง**
 *
 * กองว่างต้องขึ้นบนหน้าจอด้วย ไม่งั้นแฟ้มที่ขาดสำเนาบัตรประชาชนจะดูเหมือน
 * แฟ้มที่ไม่ต้องมีสำเนาบัตรประชาชน — คนละเรื่องกันคนละครึ่งของงาน
 */
export function groupDriverDocuments(documents: DriverDocument[]): DriverDocGroup[] {
  return DRIVER_DOC_TYPES.map((type) => ({
    type,
    files: documents
      .filter((doc) => driverDocType(doc.docType).code === type.code)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
  }));
}

/**
 * ประเภทที่ต้องมีแต่ยังไม่มีสักใบ · `fromApplication` = มีใบสมัครผูกอยู่ — เอกสาร HR (สัญญาจ้าง)
 * นับว่ามีแล้วเพราะเปิดฉบับจากใบสมัครได้ (ค่าตั้งต้น ไม่ต้องแนบ)
 */
export function missingRequiredDocs(documents: DriverDocument[], fromApplication = false): DriverDocType[] {
  const present = new Set(documents.map((doc) => driverDocType(doc.docType).code));
  return DRIVER_DOC_TYPES.filter(
    (type) => type.required && !present.has(type.code) && !(fromApplication && type.hr),
  );
}

export const REQUIRED_DOC_COUNT = DRIVER_DOC_TYPES.filter((t) => t.required).length;

/** ลิงก์เปิดไฟล์ — ผ่าน API ที่ตรวจ session ไม่ใช่ลิงก์ตรงไปที่ไฟล์ */
export function driverDocumentUrl(drivercode: string, fileId: string): string {
  return `/api/drivers/${encodeURIComponent(drivercode)}/documents/${fileId}`;
}

/* ------------------------------------------------------------ คนขับ */

/** ป้าย “ใหม่” บนตารางทะเบียน — เข้าทะเบียนมาไม่เกินกี่ชั่วโมง */
export const NEW_DRIVER_HOURS = 8;

export interface DriverRecord {
  drivercode: string;
  name: string;
  /** ชื่อเล่นจากใบสมัครของคนนี้ (`./nickname.ts`) — ว่าง = ไม่มีใบสมัคร/ไม่ได้ตอบ · หน้าจอโชว์ “ชื่อ (ชื่อเล่น)” */
  nickname: string;
  /** วันเกิด `YYYY-MM-DD` — ของทะเบียน (กรอกที่หน้าประวัติ) ก่อน · ว่างค่อยใช้ของใบสมัคร · `""` = ไม่มีทั้งคู่ */
  birthDateISO: string;
  /** `birthDateISO` มาจากไหน — `application` = ยังไม่เคยกรอกที่ทะเบียน */
  birthDateSource: "registry" | "application" | "";
  /** อายุ ณ วันนี้จาก `birthDateISO` · ไม่มีวันเกิดใช้อายุที่ตอบในใบสมัคร (`./nickname.ts`) · `null` = ไม่รู้ */
  age: number | null;
  phone: string;
  /** เบอร์อื่น ๆ (คั่นด้วย `, `) — ว่างได้ */
  phoneAlt: string;
  /**
   * รูปประจำตัวที่ฝ่ายบุคคลอัปเองผ่านหน้านี้ — ว่าง = ยังไม่มีรูป
   *
   * **เป็นฟิลด์ของ hr-service ไม่ใช่ของ ETL** เก็บไว้ใน `master_driver` ซึ่ง ETL ไม่เคยเขียน
   * (ดู `master.ts`)
   */
  photoUrl: string;
  /** ค่าดิบของ `owner_type` — เก็บไว้ให้ตามกลับไปที่ต้นทางได้เวลาแปลไม่ออก */
  ownerType: string;
  ownerTypeKey: OwnerTypeKey | null;
  ownerTypeLabel: string;
  branch: string;
  siteKey: DriverSiteKey | null;
  siteLabel: string;
  /** เบอร์รถตามทะเบียน (ลาดกระบังใช้เลขรถ เช่น `ME009`) — ใช้หา `vehicle` ใน `Boom_ETL.vehicles` */
  vehicleRef: string;
  vehicle: DriverVehicle | null;
  /** ลูกค้า/แพล้นท์ตามทะเบียนของฝ่ายบุคคล — ว่างค่อยใช้ของรถใน ETL (`vehicle.fleet`/`vehicle.plant`) */
  customer: string;
  plant: string;
  /** ตำแหน่งตามทะเบียน เช่น `Mixer L` `Mixer S` `Spare Driver` — ว่างได้ */
  position: string;
  startDateISO: string;
  tenureMonths: number | null;
  tenureDays: number | null;
  /** เลขที่ใบขับขี่ เช่น `กท.00015/60` — ข้อมูลส่วนบุคคล **มีเฉพาะหน้าประวัติรายคน** (ตารางรายชื่อไม่ได้ขอมา) */
  licenseNo: string;
  /** ชนิดใบขับขี่ เช่น `ท.2` — ว่างได้ */
  licenseType: string;
  licenseExpiryISO: string;
  /** บวก = ยังไม่หมดอายุ · ลบ = หมดอายุมาแล้วกี่วัน · null = ไม่มีวันที่ให้คิด */
  licenseDaysLeft: number | null;
  /** เลขบัตรประชาชน 13 หลัก (ตัวเลขล้วน) — กติกาเดียวกับ `licenseNo` */
  nationalId: string;
  /**
   * วันหมดอายุบัตรประชาชน — **ฟิลด์ของ hr-service ไม่ใช่ของ ETL** เหมือน `photoUrl`
   *
   * มาจากทะเบียน Excel ของฝ่ายบุคคล (ตัวนำเข้า) · ใบสมัครตอนรับเข้าทะเบียน · หรือกรอกเองในหน้าประวัติ
   * (`setDriverIdCardExpiry()`) · ว่างได้ — ศูนย์เอกสารจึงต้องบอกได้ว่า “ยังไม่ได้กรอก” ไม่ใช่ “ไม่หมดอายุ”
   */
  idCardExpiryISO: string;
  /** กติกาเดียวกับ `licenseDaysLeft` */
  idCardDaysLeft: number | null;
  /** ผู้ติดต่อฉุกเฉิน — ข้อมูลส่วนบุคคล กติกาเดียวกับ `licenseNo` */
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  /** เลขบัญชีกสิกรไทย 10 หลัก (ตัวเลขล้วน) · สาขาที่เปิดบัญชี — กติกาเดียวกับ `licenseNo` */
  bankAccountNo: string;
  bankBranch: string;
  /** เข้าทะเบียนเมื่อไหร่ (ISO · `registeredAt`) — ว่าง = เข้ามาก่อนมีฟิลด์นี้ (3 พ.ย. 2569) · ตารางเรียงใหม่สุดก่อน */
  createdAt: string;
  /** เพิ่งเข้าทะเบียนภายใน `NEW_DRIVER_HOURS` ชั่วโมง — คิดฝั่งเซิร์ฟเวอร์ (ป้าย “ใหม่” บนตาราง) */
  isNew: boolean;
  /** แก้ประวัติบนหน้าทะเบียนล่าสุดเมื่อไหร่ (ISO) · โดยใคร — ว่าง = ยังไม่เคยแก้ */
  profileEditedAt: string;
  profileEditedBy: string;
  /** สถานะที่ใช้จริง — `true` = ปฏิบัติงาน · `false` = พ้นสภาพ (`statusOverride` ชนะเสมอ) */
  active: boolean;
  /** `null` = ไม่มีบันทึกสถานะ ใช้ `active` ในทะเบียนตรง ๆ */
  statusOverride: DriverStatus | null;
  /** มีค่าเมื่อบันทึกการพ้นสภาพไว้ (หน้าทะเบียน · นำเข้าจาก Excel · หน้าติดตามพนักงานใหม่) */
  resignation: DriverResignation | null;
  /**
   * เวลาที่รูปประจำตัวและเอกสารในแฟ้มถูกลบตามนโยบายเก็บ 1 เดือนหลังพ้นสภาพ (ISO) ·
   * ว่าง = ยังไม่ถูกลบ — ดู `resignedMediaPurgeDate()` และ `media-retention.ts`
   */
  mediaPurgedAt: string;
  /**
   * เอกสารในแฟ้มประวัติ — **ฟิลด์ของ hr-service ไม่ใช่ของ ETL** เหมือน `photoUrl`
   * ว่างเป็นปกติ เพราะทะเบียนทั้งชุดเข้ามาทาง ETL ตั้งแต่ก่อนมีที่เก็บเอกสาร
   */
  documents: DriverDocument[];
  work: DriverWorkStatus | null;
  /**
   * สถานะรายวันที่ฝ่ายบุคคลกรอกเอง — คีย์เป็น `YYYY-MM-DD` (ค.ศ.) เหมือน `work.days`
   *
   * **อยู่นอก `work` โดยตั้งใจ** ถึงจะเป็นข้อมูลชนิดเดียวกันก็ตาม — `work` คือก้อน
   * ที่ยกมาจาก `Boom_ETL` ทั้งดุ้นและเป็น `null` ได้เมื่อ ATMS ยังไม่มีแฟ้มของคนนี้
   * ถ้าเอาของที่กรอกเองไปฝากไว้ข้างใน วันที่กรอกไปจะหายทั้งชุดในกรณีนั้น ·
   * แยกสองแผนที่ไว้ยังทำให้ตอบได้เสมอว่าค่าไหนมาจากไหน (ดู `TRAINEE_DAILY`)
   */
  manualDays: Record<string, TraineeDailyEntry>;
}

export interface DriverRegistry {
  drivers: DriverRecord[];
  /** เวลาที่ทะเบียนถูกนำเข้า/รับคนเข้าล่าสุด — ISO หรือ null ถ้าไม่รู้ */
  syncedAt: string | null;
  /** ต่อ `Boom_ETL` เพื่อดึงรถ/สถานะงานไม่ติด — รายชื่อยังใช้ได้ แค่ข้อมูลเสริมหาย */
  enrichmentFailed: boolean;
  /**
   * อ่าน `trainee_daily` ไม่สำเร็จ — รายชื่อยังใช้ได้ แต่ **ห้ามให้กรอกทับ**
   * เพราะหน้าจอจะขึ้นว่ายังไม่มีใครกรอก ทั้งที่จริงแค่อ่านไม่ได้
   */
  manualFailed: boolean;
}

/**
 * ฟิลด์ที่ **ตารางทะเบียนไม่ใช้** — `getDriverList()` ไม่ส่งลง browser (~30% ของก้อน · 5 พ.ย. 2569)
 * · หน้าประวัติรายคนอ่าน `getDriverProfile()` เอง · Excel ดึงทะเบียนเต็มตอนกด (`POST /api/drivers/export`)
 */
export const DRIVER_DETAIL_FIELDS = [
  "phoneAlt",
  "licenseNo",
  "birthDateISO",
  "birthDateSource",
  "nationalId",
  /* วันหมดอายุบัตรประชาชนส่งลงตารางแล้ว — แจ้งเตือนเอกสารหมดอายุในหน้าทะเบียน (Bew 21 พ.ย. 2569) */
  "emergencyContactName",
  "emergencyContactRelation",
  "emergencyContactPhone",
  "bankAccountNo",
  "bankBranch",
  "profileEditedAt",
  "profileEditedBy",
  "mediaPurgedAt",
  "documents",
  "manualDays",
] as const satisfies readonly (keyof DriverRecord)[];

/**
 * ตัดข้อมูลแท็บ “เอกสาร” ทิ้งทั้งชุด — คนที่ไม่มีสิทธิ์ย่อย “↳ ประวัติ” (`registry-profile`)
 * เปิดหน้าประวัติรายคนได้แบบอ่านอย่างเดียว แต่ไม่เห็นเอกสาร (Bew 6 พ.ย. 2569)
 *
 * ตัดตั้งแต่ฝั่งเซิร์ฟเวอร์ ไม่ใช่แค่ซ่อนบนจอ — ก้อน `driver` ถูกส่งเป็น props ให้ client component
 * (รูป · ป้ายสถานะ) ถ้าไม่ตัด ข้อมูลจะไปโผล่ใน payload ของหน้า
 */
export function withoutDocsTab(driver: DriverRecord): DriverRecord {
  return {
    ...driver,
    licenseNo: "",
    licenseType: "",
    licenseExpiryISO: "",
    licenseDaysLeft: null,
    nationalId: "",
    idCardExpiryISO: "",
    idCardDaysLeft: null,
    bankAccountNo: "",
    bankBranch: "",
    documents: [],
  };
}

/** แถวของตารางทะเบียน — `DriverRecord` เต็มใส่แทนได้เสมอ (หน้าประวัติส่งตัวเต็มให้คอมโพเนนต์เดียวกัน) */
export type DriverListRecord = Omit<DriverRecord, (typeof DRIVER_DETAIL_FIELDS)[number] | "work"> & {
  work: Pick<DriverWorkStatus, "latestStatus" | "latestWorkDateISO"> | null;
};

export interface DriverListRegistry extends Omit<DriverRegistry, "drivers"> {
  /** เฉพาะ “พนักงานปัจจุบัน” — คนพ้นสภาพโหลดตอนกดแท็บ (`GET /api/drivers/resigned`) */
  drivers: DriverListRecord[];
  /** จำนวนคนทั้งทะเบียน (ปัจจุบัน + พ้นสภาพ) ต่อสาขา (`siteKey` · `other` · `all`) — ตัวเลขบนแท็บสาขา */
  siteTotals: Record<string, number>;
}

/* ------------------------------------------------- แก้ประวัติบนหน้าทะเบียน */

/** ทะเบียนใช้บัญชีกสิกรไทยอย่างเดียว (หัวคอลัมน์ในไฟล์ฝ่ายบุคคล “เลขที่บัญชี กสิกรไทยเท่านั้น”) */
export const DRIVER_BANK_NAME = "กสิกรไทย";

/** `customer` / `position` = ดรอปดาวน์ชุดเดียวกับฟอร์มขออัตรา (`CUSTOMERS` / `POSITIONS`) + “อื่นๆ ระบุเอง” — เก็บเป็นข้อความเหมือนเดิม */
export type DriverEditKind = "text" | "phone" | "date" | "nid" | "bank" | "ownerType" | "branch" | "customer" | "position";

export interface DriverEditField {
  /** ชื่อฟิลด์ใน `master_driver` */
  key: string;
  /** ค่าปัจจุบันอ่านจากช่องไหนของ `DriverRecord` */
  from: keyof DriverRecord;
  label: string;
  kind: DriverEditKind;
  /** หัวข้อในกล่องแก้ไข — แต่ละหัวข้ออยู่แท็บไหนดู `DRIVER_EDIT_GROUPS` */
  group: "employment" | "contact" | "idcard" | "license" | "bank";
  /** ข้อมูลส่วนบุคคล — คนพ้นสภาพแล้วไม่แสดงและแก้ไม่ได้ (กติกาเดียวกับ `getDriverProfile()`) */
  personal?: boolean;
  required?: boolean;
  hint?: string;
}

/**
 * ทุกช่องที่แก้ได้บนหน้าประวัติ — **นิยามที่เดียว** ทั้งฟอร์ม (`driver-profile-edit.tsx`) และตัวบันทึก
 * (`updateDriverProfile()`) เดินจากรายการนี้ · ช่องที่แก้แล้วตัวนำเข้า Excel จะไม่ทับอีก (`editedFields`)
 *
 * ไม่มีในนี้โดยตั้งใจ: รหัส พจส. (เป็นกุญแจของทุกระบบ) · สถานะ/รูป/แฟ้มเอกสาร
 * (มีตัวแก้ของตัวเองบนหน้าเดียวกัน)
 */
export const DRIVER_EDIT_FIELDS: DriverEditField[] = [
  { key: "driverName", from: "name", label: "ชื่อ – สกุล", kind: "text", group: "employment", required: true },
  { key: "phone", from: "phone", label: "เบอร์โทรศัพท์", kind: "phone", group: "contact", personal: true },
  {
    key: "phoneAlt",
    from: "phoneAlt",
    label: "เบอร์อื่น ๆ",
    kind: "text",
    group: "contact",
    personal: true,
    hint: "หลายเบอร์คั่นด้วยจุลภาค",
  },
  {
    key: "ownerType",
    from: "ownerType",
    label: "ประเภทพนักงาน",
    kind: "ownerType",
    group: "employment",
    required: true,
  },
  { key: "branch", from: "branch", label: "สาขา", kind: "branch", group: "employment", required: true },
  { key: "customer", from: "customer", label: "ลูกค้า", kind: "customer", group: "employment" },
  { key: "plant", from: "plant", label: "แพล้นท์", kind: "text", group: "employment" },
  { key: "position", from: "position", label: "ตำแหน่ง", kind: "position", group: "employment" },
  {
    key: "vehicleCode",
    from: "vehicleRef",
    label: "เบอร์รถ",
    kind: "text",
    group: "employment",
    hint: "เช่น ME009",
  },
  { key: "startDate", from: "startDateISO", label: "วันเริ่มงาน", kind: "date", group: "employment" },
  {
    key: "birthDate",
    from: "birthDateISO",
    label: "วันเกิด",
    kind: "date",
    group: "employment",
    personal: true,
    hint: "ว่างไว้ = ใช้วันเกิดในใบสมัคร · อายุในตารางคิดจากช่องนี้",
  },

  {
    key: "licenseNo",
    from: "licenseNo",
    label: "เลขที่ใบขับขี่",
    kind: "text",
    group: "license",
    personal: true,
  },
  {
    key: "licenseType",
    from: "licenseType",
    label: "ชนิดใบขับขี่",
    kind: "text",
    group: "license",
    personal: true,
  },
  {
    key: "licenseExpiryDate",
    from: "licenseExpiryISO",
    label: "ใบขับขี่หมดอายุ",
    kind: "date",
    group: "license",
    personal: true,
  },
  {
    key: "nationalId",
    from: "nationalId",
    label: "เลขบัตรประชาชน",
    kind: "nid",
    group: "idcard",
    personal: true,
  },
  {
    key: "idCardExpiryDate",
    from: "idCardExpiryISO",
    label: "บัตรประชาชนหมดอายุ",
    kind: "date",
    group: "idcard",
    personal: true,
  },

  {
    key: "emergencyContactName",
    from: "emergencyContactName",
    label: "ชื่อผู้ติดต่อฉุกเฉิน",
    kind: "text",
    group: "contact",
    personal: true,
  },
  {
    key: "emergencyContactRelation",
    from: "emergencyContactRelation",
    label: "ความสัมพันธ์",
    kind: "text",
    group: "contact",
    personal: true,
    hint: "เช่น ภรรยา · มารดา",
  },
  {
    key: "emergencyContactPhone",
    from: "emergencyContactPhone",
    label: "เบอร์ผู้ติดต่อฉุกเฉิน",
    kind: "phone",
    group: "contact",
    personal: true,
  },

  {
    key: "bankAccountNo",
    from: "bankAccountNo",
    label: `เลขที่บัญชี (${DRIVER_BANK_NAME})`,
    kind: "bank",
    group: "bank",
    personal: true,
  },
  {
    key: "bankBranch",
    from: "bankBranch",
    label: "สาขาธนาคาร",
    kind: "text",
    group: "bank",
    personal: true,
  },
];

/**
 * หัวข้อในกล่องแก้ไข ตามแท็บของหน้าประวัติ (19 ต.ค. 2569) — ปุ่มแก้ไขในแท็บไหน
 * เปิดเฉพาะหัวข้อของแท็บนั้น (`DriverProfileEdit scope`)
 */
export const DRIVER_EDIT_GROUPS: {
  id: DriverEditField["group"];
  title: string;
  tab: Exclude<DriverProfileTab, "work" | "training">;
}[] = [
  { id: "employment", title: "ข้อมูลการจ้าง", tab: "info" },
  { id: "contact", title: "ช่องทางติดต่อ", tab: "info" },
  { id: "idcard", title: "บัตรประชาชน", tab: "docs" },
  { id: "license", title: "ใบขับขี่", tab: "docs" },
  { id: "bank", title: "บัญชีรับเงิน", tab: "docs" },
];

/**
 * ช่องที่ “เพิ่มพนักงาน” คัดลอกจากรหัสเดิมให้เงียบ ๆ ตอนบันทึก (คนย้ายประเภท พจร. ⇄ พจส. = ปิดรหัสเก่า เปิดรหัสใหม่)
 * — ช่องที่อยู่บนฟอร์มเติมให้ตั้งแต่กดตรวจสอบและแก้ได้ · ไม่คัด: ประเภทพนักงาน วันเริ่มงาน เบอร์รถ (ของรอบจ้างใหม่)
 */
export const DRIVER_COPY_FIELDS = DRIVER_EDIT_FIELDS.filter(
  (f) => !["driverName", "ownerType", "branch", "customer", "plant", "position", "vehicleCode", "startDate", "phone"].includes(f.key),
);

/** ผลของปุ่ม “ตรวจสอบ” ในกล่องเพิ่มพนักงาน (`GET /api/drivers/{code}/copy-source`) */
export interface DriverCopySource {
  drivercode: string;
  /** ปฏิบัติงาน · พ้นสภาพ · ย้ายไปรถร่วม · ย้ายไปพจส. */
  statusLabel: string;
  exitDateISO: string;
  ownerTypeLabel: string;
  siteLabel: string;
  /** ช่องบนฟอร์มที่เติมให้ */
  form: { driverName: string; branch: string; phone: string; customer: string; plant: string; position: string };
  /** ช่องที่คัดลอกตอนบันทึก (`DRIVER_COPY_FIELDS` ที่มีค่า) */
  fields: { key: string; label: string; kind: DriverEditKind; value: string }[];
  /** ยังปฏิบัติงาน — คัดลอกไม่ได้จนกว่าจะบันทึกพ้นสภาพ/ย้ายประเภทที่รหัสเดิม */
  active: boolean;
}

/** รหัสสาขาที่เลือกได้ — ตัวแรกของแต่ละสาขาใน `DRIVER_SITES` */
export const DRIVER_BRANCH_OPTIONS = DRIVER_SITES.map((s) => ({ value: s.branches[0], label: s.label }));

const onlyDigits = (v: string) => v.replace(/\D/g, "");

/** หลักสุดท้ายของเลขบัตรเป็นหลักตรวจสอบ (สูตรเดียวกับ `isValidThaiNationalId()` ใน `form.ts`) */
function nationalIdChecks(id: string): boolean {
  if (!/^\d{13}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(id[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

/**
 * ทำค่าที่กรอกให้อยู่ในรูปที่เก็บ — `{ error }` เมื่อใช้ไม่ได้ · ใช้ทั้งฟอร์ม (ขึ้นข้อความใต้ช่องก่อนยิง)
 * และเซิร์ฟเวอร์ (ตัวตัดสินจริง) จึงได้กติกาเดียวกันเสมอ
 */
export function normalizeDriverEdit(
  field: DriverEditField,
  raw: string,
): { value: string } | { error: string } {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return field.required ? { error: `ต้องกรอก${field.label}` } : { value: "" };
  if (text.length > 200) return { error: "ยาวเกิน 200 ตัวอักษร" };

  switch (field.kind) {
    case "phone": {
      const d = onlyDigits(text);
      return d.length === 9 || d.length === 10 ? { value: d } : { error: "เบอร์โทรต้องมี 9–10 หลัก" };
    }
    case "nid": {
      const d = onlyDigits(text);
      if (d.length !== 13) return { error: "เลขบัตรประชาชนต้องมี 13 หลัก" };
      return nationalIdChecks(d)
        ? { value: d }
        : { error: "เลขบัตรไม่ถูกต้อง — หลักสุดท้ายไม่ตรงกับสูตรตรวจสอบ" };
    }
    case "bank": {
      const d = onlyDigits(text);
      return d.length === 10 ? { value: d } : { error: `เลขบัญชี${DRIVER_BANK_NAME}ต้องมี 10 หลัก` };
    }
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(text) ? { value: text } : { error: "วันที่ไม่ถูกต้อง" };
    case "ownerType":
      return OWNER_TYPE_KEYS.includes(text as OwnerTypeKey)
        ? { value: text }
        : { error: "ประเภทพนักงานไม่ถูกต้อง" };
    case "branch":
      return siteOfBranch(text) ? { value: text } : { error: "สาขาไม่ถูกต้อง" };
    default:
      return { value: text };
  }
}

/** เลขบัญชีกสิกรไทยแบบที่สมุดบัญชีพิมพ์ `xxx-x-xxxxx-x` — ไม่ครบ 10 หลักคืนค่าเดิม */
export function formatBankAccount(raw: string): string {
  const d = onlyDigits(raw);
  if (d.length !== 10) return raw;
  return `${d.slice(0, 3)}-${d.slice(3, 4)}-${d.slice(4, 9)}-${d.slice(9)}`;
}

/* ------------------------------------------------------------ อายุงาน */

/** อายุงานน้อยกว่านี้ถือว่ายังอยู่ในช่วงต้น ต้องตามดูใกล้ ๆ (เกณฑ์เดียวกับระบบเดิม) */
export const PROBATION_MONTHS = 4;

export function isProbation(tenureMonths: number | null): boolean {
  return tenureMonths !== null && tenureMonths < PROBATION_MONTHS;
}

/** 90 → `7 ปี 6 เดือน` · น้อยกว่าหนึ่งเดือนจะบอกเป็นวันแทน ไม่ปัดเป็น 0 เดือน */
export function formatTenure(months: number | null, days: number | null = null): string {
  if (months === null) return "—";
  if (months === 0) return days === null ? "ไม่ถึง 1 เดือน" : `${days} วัน`;

  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!years) return `${rest} เดือน`;
  return rest ? `${years} ปี ${rest} เดือน` : `${years} ปี`;
}

/* ------------------------------------------------------------ ใบขับขี่ */

/**
 * เบอร์เดียวสำหรับแสดงผล — ใน `master_driver` มีราว 6% ที่เก็บสองเบอร์ไว้ในช่องเดียว
 * คั่นด้วย `/` หรือ `,` (เช่น `092-634-2803/062-397-5549`)
 *
 * ตารางมีที่ให้บรรทัดเดียว สองเบอร์ต่อกันจึงล้นออกนอกช่องหรือโดนตัดกลางคัน
 * — เอาเบอร์แรกมาตัวเดียว **ค่าเต็มยังอยู่ครบในหน้าประวัติและในช่องค้นหา** ค้นด้วย
 * เบอร์ที่สองจึงยังเจอคนนั้น ของที่หายไปคือพื้นที่บนจอ ไม่ใช่ข้อมูล
 */
export function primaryPhone(phone: string): string {
  return phone.split(/[/,;|]/)[0].trim();
}

/** ใกล้หมดอายุภายในกี่วันถึงจะเตือน — ต่ออายุใช้เวลาราวหนึ่งเดือน จึงเผื่อสองเท่า */
export const LICENSE_WARN_DAYS = 60;

export type LicenseState = "expired" | "soon" | "ok" | "unknown";

export function licenseState(daysLeft: number | null): LicenseState {
  if (daysLeft === null) return "unknown";
  if (daysLeft < 0) return "expired";
  return daysLeft <= LICENSE_WARN_DAYS ? "soon" : "ok";
}

/** ระยะถึงวันหมดอายุ เป็นคำพูด */
export function formatLicenseGap(daysLeft: number | null): string {
  if (daysLeft === null) return "ไม่มีข้อมูลวันหมดอายุ";
  if (daysLeft < 0) return `หมดอายุแล้ว ${formatSpan(-daysLeft)}`;
  if (daysLeft === 0) return "หมดอายุวันนี้";
  return `เหลือ ${formatSpan(daysLeft)}`;
}

function formatSpan(days: number): string {
  if (days < 60) return `${days} วัน`;

  const months = Math.round(days / 30);
  if (months < 18) return `${months} เดือน`;

  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest ? `${years} ปี ${rest} เดือน` : `${years} ปี`;
}

/* --------------------------------------------- เอกสารที่มีวันหมดอายุ */

/**
 * เอกสารสองชนิดที่ “หมดอายุ” แล้วมีผลกับการทำงานจริง — ใบขับขี่กับบัตรประชาชน
 *
 * **ชุดนี้ไม่ใช่ `DRIVER_DOC_TYPES`** ถึงจะมีรหัสซ้ำกันสองตัว · แฟ้มประวัติเก็บ
 * *สำเนา* เอกสารสิบกว่าชนิด (ทะเบียนบ้าน สัญญาจ้าง หน้าสมุดบัญชี…) ซึ่งไม่มี
 * วันหมดอายุให้เตือน · ที่นี่คือ **วันหมดอายุที่อยู่ในทะเบียน** ซึ่งมีแค่สองใบ
 * และกรอกไว้เป็นวันที่ ไม่ใช่ไฟล์แนบ — คนละก้อนข้อมูลกันคนละที่เก็บ
 * (รหัสตั้งให้ตรงกันโดยตั้งใจ ให้คนอ่านโค้ดโยงสองเรื่องนี้เข้าหากันได้)
 *
 * สีเป็น **คู่ชิปที่ผ่านการวัดคอนทราสต์มาแล้ว** ไม่ใช่สีใหม่ · เลี่ยงเขียว (ที่ทั้ง
 * ระบบใช้กับ “ปกติ”) และแดง (ที่ใช้กับ “หมดอายุ”) โดยตั้งใจ — ในปฏิทินหนึ่งช่อง
 * ต้องอ่านสองเรื่องพร้อมกัน คือ *เอกสารอะไร* กับ *ด่วนแค่ไหน* ถ้าใช้จานสีเดียวกัน
 * ทั้งสองเรื่อง ช่องที่เป็นบัตรประชาชนกับช่องที่หมดอายุแล้วจะแยกกันไม่ออก
 */
export type ExpiryDocKind = "driver-license" | "id-card";

export const EXPIRY_DOC_KINDS: {
  kind: ExpiryDocKind;
  /** ป้ายเต็มในตารางและคำอธิบายสี */
  label: string;
  /** ป้ายสั้นในช่องปฏิทิน ซึ่งกว้างไม่ถึงสิบตัวอักษร */
  short: string;
  /**
   * ไอคอนบนหัวคอลัมน์และปุ่มกรอง — **เลือกให้แยกออกจากกันด้วยรูปร่าง ไม่ใช่ด้วยสี**
   *
   * `CarFront` (รถ) กับ `IdCard` (บัตรมีรูปคน) ต่างกันตั้งแต่เงา คนที่แยกสีฟ้า–เหลือง
   * ไม่ออกจึงยังอ่านได้ · ถ้าเลือกไอคอนที่เป็น “บัตร” ทั้งคู่ (เช่น `IdCard` กับ
   * `CreditCard`) สีจะกลับมาเป็นตัวแยกหลักอีก ซึ่งเสียประโยชน์ที่ใส่ไอคอนมาแต่ต้น
   */
  icon: LucideIcon;
  /** คู่พื้น–ตัวหนังสือสำหรับป้ายเล็ก */
  chip: string;
  /** สีตัวหนังสือของคู่เดียวกัน — ใช้ย้อมไอคอน และเป็นพื้นของจุดสี */
  ink: string;
  /** จุดสีในคำอธิบายสี — ใช้สีตัวหนังสือของคู่เดียวกันเป็นพื้น */
  dot: string;
}[] = [
  {
    kind: "driver-license",
    label: "ใบขับขี่",
    short: "ใบขับขี่",
    icon: CarFront,
    chip: "bg-st-new text-st-new-ink",
    ink: "text-st-new-ink",
    dot: "bg-st-new-ink",
  },
  {
    kind: "id-card",
    label: "บัตรประชาชน",
    short: "บัตร ปชช.",
    icon: IdCard,
    chip: "bg-st-wait text-st-wait-ink",
    ink: "text-st-wait-ink",
    dot: "bg-st-wait-ink",
  },
];

export function expiryDocKind(kind: ExpiryDocKind) {
  return EXPIRY_DOC_KINDS.find((k) => k.kind === kind)!;
}

/**
 * เอกสารหนึ่งใบของคนหนึ่งคนที่มีวันหมดอายุ — **แถวเดียวของปฏิทินและของตาราง**
 *
 * แบนราบโดยตั้งใจ (ไม่ใช่ `{ driver, kind }` ที่ซ้อน `DriverRecord` ไว้ข้างใน)
 * เพราะทั้งปฏิทินและตารางอ่านสี่ห้าฟิลด์เท่ากัน แล้วต้องเรียง/กรองด้วยวันที่
 * เป็นหลัก — คนขับคนหนึ่งจึงปรากฏได้สองแถว คนละวัน ซึ่งเป็นสิ่งที่ต้องการ
 */
export interface DocExpiry {
  drivercode: string;
  name: string;
  phone: string;
  siteLabel: string;
  siteKey: DriverSiteKey | null;
  /** ทะเบียนรถที่ประจำ — ว่างเมื่อยังไม่ได้ประจำคันไหน */
  plateNo: string;
  kind: ExpiryDocKind;
  /** `YYYY-MM-DD` (ค.ศ.) — มีค่าเสมอ แถวที่ไม่มีวันที่ไม่ถูกสร้างขึ้นมาตั้งแต่ต้น */
  dateISO: string;
  daysLeft: number | null;
}

/**
 * ทะเบียนทั้งชุด → รายการเอกสารที่มีวันหมดอายุ เรียงตามวันที่จากเก่าไปใหม่
 *
 * **นับแค่คนที่ยังปฏิบัติงานอยู่** — คนที่พ้นสภาพแล้วไม่ต้องต่อใบขับขี่ให้บริษัท
 * และถ้านับรวม ตัวเลข “หมดอายุแล้ว” จะบวมด้วยคนที่ออกไปหลายปีแล้วจนอ่านไม่ได้
 * (กติกาเดียวกับที่หน้าประวัติซ่อนวันหมดอายุของคนที่พ้นสภาพ)
 */
export function collectDocExpiries(drivers: DriverRecord[]): DocExpiry[] {
  const rows: DocExpiry[] = [];

  for (const driver of drivers) {
    if (!driver.active) continue;

    const base = {
      drivercode: driver.drivercode,
      name: driver.name,
      phone: driver.phone,
      siteLabel: driver.siteLabel,
      siteKey: driver.siteKey,
      plateNo: driver.vehicle?.plateNo ?? "",
    };

    if (driver.licenseExpiryISO) {
      rows.push({
        ...base,
        kind: "driver-license",
        dateISO: driver.licenseExpiryISO,
        daysLeft: driver.licenseDaysLeft,
      });
    }

    if (driver.idCardExpiryISO) {
      rows.push({
        ...base,
        kind: "id-card",
        dateISO: driver.idCardExpiryISO,
        daysLeft: driver.idCardDaysLeft,
      });
    }
  }

  return rows.sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.name.localeCompare(b.name));
}

/**
 * คนขับหนึ่งคนพร้อมวันหมดอายุ **ทุกใบที่เขามี** — หนึ่งแถวของตารางในศูนย์เอกสาร
 *
 * ตารางเลิกเป็น “หนึ่งแถวต่อหนึ่งใบ” แล้ว (23 ก.ย. 2026 ตามคำสั่งเจ้าของงาน) —
 * เดิมคนที่มีสองใบหมดอายุเดือนเดียวกันจะขึ้นสองแถว ชื่อ เบอร์ สาขา ทะเบียนรถ
 * ซ้ำกันทั้งคู่ แล้วต้องกวาดตาหาว่าอีกใบของคนนี้อยู่แถวไหน · คราวนี้ **คนละแถว
 * และเอกสารเป็นคอลัมน์** จึงอ่านจบในบรรทัดเดียวว่าคนนี้ต้องต่ออะไรเมื่อไรบ้าง
 * (คอลัมน์ “เอกสาร” ที่เคยอยู่หน้าสุดจึงไม่จำเป็นอีก — หัวคอลัมน์บอกแทนแล้ว)
 */
export interface DriverExpiryRow {
  drivercode: string;
  name: string;
  phone: string;
  siteLabel: string;
  plateNo: string;
  /** คีย์ที่ไม่มี = คนนี้ไม่มีวันหมดอายุของเอกสารชนิดนั้นในทะเบียน */
  docs: Partial<Record<ExpiryDocKind, DocExpiry>>;
}

/**
 * รวมรายการเอกสารเป็นแถวต่อคน — **ต้องส่ง `rows` ทั้งชุด ไม่ใช่ชุดที่กรองแล้ว**
 *
 * ตารางเลือกว่าจะโชว์ *ใคร* จากชุดที่กรองตามเดือน/ชนิดเอกสาร แต่ตอนโชว์ต้องเห็น
 * วันหมดอายุ **ทั้งสองใบ** ของคนนั้น รวมใบที่หมดอายุคนละเดือนกับที่กำลังดูอยู่ —
 * ไม่งั้นคอลัมน์ที่เพิ่งเพิ่มเข้ามาจะว่างเป็นส่วนใหญ่ทั้งที่ข้อมูลมีอยู่
 */
export function groupExpiriesByDriver(rows: DocExpiry[]): Map<string, DriverExpiryRow> {
  const map = new Map<string, DriverExpiryRow>();

  for (const row of rows) {
    let entry = map.get(row.drivercode);
    if (!entry) {
      entry = {
        drivercode: row.drivercode,
        name: row.name,
        phone: row.phone,
        siteLabel: row.siteLabel,
        plateNo: row.plateNo,
        docs: {},
      };
      map.set(row.drivercode, entry);
    }
    entry.docs[row.kind] = row;
  }

  return map;
}

/**
 * เกณฑ์กับคำพูดของ “เหลืออีกกี่วัน” **ใช้ชุดเดียวกับใบขับขี่ทุกเอกสาร**
 *
 * ไม่ได้เขียนตรรกะใหม่ — ตั้งชื่อกลางให้ของเดิม เพราะ `licenseState()` ไม่เคยรู้
 * ว่าตัวเลขที่รับมาเป็นของใบขับขี่จริงหรือเปล่า มันคิดจาก `daysLeft` เฉย ๆ ·
 * ที่เรียกอยู่แล้วทั่วทะเบียนจึงไม่ต้องแก้ตาม และเกณฑ์เตือนไม่มีทางหลุดเป็นสองค่า
 */
export const expiryState = licenseState;
export const formatExpiryGap = formatLicenseGap;
export type ExpiryState = LicenseState;

/* ------------------------------------------------------- วันที่แบบไทย */

export const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

/** ชื่อเดือนเต็ม — ใช้ในหัวปฏิทินของศูนย์เอกสาร ซึ่งมีที่ให้เขียนเต็มคำ */
export const THAI_MONTHS_FULL = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

/**
 * `YYYY-MM-DD` (ค.ศ.) → `12 มี.ค. 2562` (พ.ศ.)
 *
 * **เป็น พ.ศ. ไม่ใช่ ค.ศ.** — ระบบเดิมโชว์ `12/03/2019` ในตาราง ซึ่งอ่านแล้ว
 * สะดุดทุกครั้งเพราะทั้งบริษัทพูดเป็น พ.ศ. · ชื่อเดือนไทยที่ติดอยู่ข้างปีทำให้
 * ไม่มีทางอ่านสลับกับ ค.ศ. ได้ ต่างจากรูปแบบตัวเลขล้วน
 *
 * เขียนเองแทน `Intl.DateTimeFormat("th-TH")` เพราะต้องได้ผลเหมือนกันเป๊ะทั้ง
 * ฝั่งเซิร์ฟเวอร์และเบราว์เซอร์ — ICU คนละเวอร์ชันให้ช่องว่างกับจุดไม่ตรงกันได้
 * แล้ว hydration จะไม่ตรง
 */
/**
 * วันที่รูปและเอกสารของคนที่พ้นสภาพจะถูกลบ — **วันที่พ้นสภาพ + 1 เดือน** (ตามคำสั่ง
 * เจ้าของงาน 1 ต.ค. 2026) · 31 ม.ค. + 1 เดือน = วันสุดท้ายของ ก.พ. ไม่ล้นไป มี.ค.
 * · ค่าเสีย = `""` · ใช้ทั้งตัวลบ (`media-retention.ts`) และป้ายบอกล่วงหน้าบนหน้าประวัติ
 */
export function resignedMediaPurgeDate(resignedISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(resignedISO);
  if (!m) return "";
  const y = Number(m[1]);
  const month = Number(m[2]); // เดือนถัดไปแบบ 0-based = เดือนปัจจุบันแบบ 1-based
  const last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  const day = Math.min(Number(m[3]), last);
  return new Date(Date.UTC(y, month, day)).toISOString().slice(0, 10);
}

export function formatThaiDate(iso: string, style: "short" | "full" = "short"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";

  const [, y, mo, d] = m;
  const names = style === "full" ? THAI_MONTHS_FULL : THAI_MONTHS_SHORT;
  return `${Number(d)} ${names[Number(mo) - 1]} ${Number(y) + 543}`;
}

/** `2026-09-16T06:00:00Z` → `16 ก.ย. 2569 06:00 น.` (เวลาไทย) */
export function formatThaiDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const day = formatThaiDate(`${get("year")}-${get("month")}-${get("day")}`);
  return `${day} ${get("hour")}:${get("minute")} น.`;
}

/**
 * แท็บของหน้าประวัติคนขับ (`?tab=`) — อยู่ที่นี่ไม่ใช่ใน `driver-profile-tabs.tsx`
 * เพราะหน้า server ต้องอ่านค่าจริง ของที่ export จากไฟล์ `"use client"` ฝั่ง server ได้แค่ตัวอ้างอิง
 */
export type DriverProfileTab = "info" | "docs" | "training" | "work";

export const DRIVER_PROFILE_TABS: readonly DriverProfileTab[] = ["info", "docs", "training", "work"];

/* -------------------------------------------- วางแถวจาก Excel ทะเบียน 2026 (`paste-import.ts`) */

/** ผลของแต่ละแถวที่วาง — `insert` เพิ่มคนใหม่ · `update` แก้ช่องที่ต่าง · `same` ตรงกับทะเบียนแล้ว · `skip` ไม่นำเข้า */
export type PasteRowAction = "insert" | "update" | "same" | "skip";

export interface PasteRowResult {
  /** บรรทัดในข้อความที่วาง (นับจาก 1) */
  line: number;
  code: string;
  name: string;
  /** สถานะตามไฟล์ (`ปกติ/วิ่งงาน` · `ออก` …) — ว่าง = ไม่ได้คัดลอกคอลัมน์สถานะมา */
  status: string;
  action: PasteRowAction;
  /** เหตุผลที่ข้าม */
  reason?: string;
  /** ชื่อช่องที่จะเปลี่ยน (ภาษาไทย) */
  changes: string[];
  /** ช่องที่ฝ่ายบุคคลแก้บนเว็บไว้แล้ว — ไม่ทับ */
  kept: string[];
  /** ค่าที่ไฟล์พิมพ์ผิด/ถูกปรับ — ให้คนตรวจอีกที */
  notes: string[];
}

export interface PasteImportReport {
  /** `header` = วางพร้อมแถวหัวตาราง · `position` = เทียบตามตำแหน่งคอลัมน์ของชีต */
  mode: "header" | "position";
  /** ช่องที่อ่านได้จากข้อความที่วาง (ภาษาไทย) */
  columns: string[];
  rows: PasteRowResult[];
  counts: Record<PasteRowAction, number>;
  committed: boolean;
}

/** พจส. หนึ่งคนในช่องเลือกผู้เกี่ยวข้อง — ดู `getDriverPicks()` */
export interface DriverPick {
  code: string;
  name: string;
  photoUrl: string;
  plant: string;
  customer: string;
  position: string;
  /** ยังปฏิบัติงาน (นับ `statusOverride` แล้ว) */
  active: boolean;
  /** วันเริ่มงาน `YYYY-MM-DD` — ห้องเช่าใช้เป็นวันเข้าพักตั้งต้น */
  startDate: string;
}

/**
 * คำขอสรรหา (JR) ที่เคยผูกรหัสนี้ — **รวมใบที่ยกเลิกแล้ว** และอัตราที่คนนี้หลุดออกไป (เปิดรับใหม่ให้คนอื่น)
 * · ใช้หา JR หลัก (`primaryRequisition()`) ให้ Excel ทะเบียน และ `recruitment` ของ `GET /api/drivers` เมื่อไม่มีใบใช้งาน (Bew 2 ธ.ค. 2569)
 * · `linked` = ใบนั้นยังผูกรหัสนี้อยู่ · `false` = คนนี้ถูกย้ายไป `pastOnboarding` แล้ว
 */
export interface DriverRequisitionRef {
  jr: string;
  requisitionId: string;
  /** วันที่แจ้งสรรหา `YYYY-MM-DD` */
  requestedOn: string;
  status: RequisitionStatus;
  linked: boolean;
}

/** JR หลักของคน — ใบล่าสุดที่ยังผูกอยู่และไม่ยกเลิก · ไม่มี = ใบล่าสุดที่เคยใช้ (`refs` เรียงวันแจ้งเก่า → ใหม่) */
export function primaryRequisition(refs: readonly DriverRequisitionRef[]): DriverRequisitionRef | null {
  /* ไม่ใช้ `findLast` — backend (mena-backend-services) คอมไพล์ด้วย lib เก่ากว่า ES2023 */
  for (let i = refs.length - 1; i >= 0; i--) if (refs[i].linked && refs[i].status !== "cancelled") return refs[i];
  return refs.at(-1) ?? null;
}
