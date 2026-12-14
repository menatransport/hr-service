/**
 * จองวันลา พจส. (`/desk/driver-leave`) — แทนเว็บ Apps Script “Admin Driver-leave” (3 ธ.ค. 2569)
 *
 * ข้อมูลจริงอยู่ที่ ncacdb (`API_NCAC_URL` → `/leave-booking/*`) ตัวเดียวกับที่ พจส. จองผ่านแอป MENA GO
 * · กติกาโควต้าอยู่ฝั่ง ncacdb ทั้งหมด (`routes/leave_booking/booking.py`):
 *   - โควต้าต่อแพล้นท์ต่อวัน = 1 (`leave_daily_quota`) · โควต้ารวมของลูกค้าต่อวัน = floor(พจส. × %) อย่างน้อย 1
 *   - พจส. ลาได้ไม่เกิน (จำนวนวันของเดือน − 27) วัน/เดือน · นับเฉพาะ pending + approve
 *   - ฝ่ายยานยนต์จองให้ = ข้ามโควต้าและอนุมัติทันที (`created_by_admin`) เหมือนเว็บเดิม
 *
 * ที่เก็บเองใน hr-service: ช่วงเปิดรับจอง (`driver_leave_settings`)
 * · ลูกค้าทุกเจ้าใน ncacdb (มีแพล้นท์) เป็นของลาดกระบัง · สระบุรี+บางปะกง ไม่มีแพล้นท์ จึงไม่มีโควต้าแพล้นท์
 *   → ncacdb เก็บเป็นแพล้นท์ `ALL` แถวเดียวต่อวัน (quota = โควต้ารวมของลูกค้า) · fleet ของ พจส. มาจากชื่อลูกค้าใน masterdrivers
 */

export const LEAVE_MENU = "driver-leave";
/** สิทธิ์ย่อย “จัดการ” — อนุมัติ · จองให้ · โควต้า · ตั้งค่า (ไม่มี = ดูอย่างเดียว) */
export const LEAVE_MANAGE = "driver-leave-manage";

/** แท็บบนสุด — สาขา (สระบุรี+บางปะกง รวมเป็นแท็บเดียว เหมือนหน้าผู้สมัคร) */
export const LEAVE_GROUPS = [
  { key: "latkrabang", label: "ลาดกระบัง" },
  { key: "sbp", label: "สระบุรี+บางปะกง" },
] as const;

export type LeaveGroup = (typeof LEAVE_GROUPS)[number]["key"];

/**
 * ที่อยู่ของลูกค้า (fleet) ในหน้านี้ — ลาดกระบังมีชั้นเดียว · สระบุรี+บางปะกง แยกแท็บย่อยตามกลุ่มลูกค้า
 * (ชื่อ `site` เดิมคงไว้ เพราะค่าตั้งและ URL `?site=` ใช้คีย์นี้)
 */
export const LEAVE_SITES = [
  { key: "latkrabang", label: "ลาดกระบัง", group: "latkrabang" },
  { key: "scco", label: "SCCO", group: "sbp", fleet: "SCCO" },
  { key: "feedmill", label: "Feedmill", group: "sbp", fleet: "Feedmill" },
  { key: "coldchain", label: "ColdChain", group: "sbp", fleet: "ColdChain" },
  { key: "tdm", label: "TDM", group: "sbp", fleet: "TDM" },
] as const satisfies readonly { key: string; label: string; group: LeaveGroup; fleet?: string }[];

/** แพล้นท์ของลูกค้าที่ไม่แยกแพล้นท์ (สระบุรี+บางปะกง) — ตรงกับ ncacdb `NO_PLANT` */
export const NO_PLANT = "ALL";
/** ลูกค้าที่ไม่แยกแพล้นท์ แสดงชื่อลูกค้าแทน (เช่น TDM, Feedmill) */
export const plantLabel = (plant: string, name: string | null, fleet: string) => (plant === NO_PLANT ? fleet : name);

export type LeaveSite = (typeof LEAVE_SITES)[number]["key"];

/** `SCCO` → `สระบุรี+บางปะกง · SCCO` · ลาดกระบัง → `ลาดกระบัง` */
export function siteLabel(site: LeaveSite): string {
  const s = LEAVE_SITES.find((x) => x.key === site);
  if (!s) return site;
  if (s.group === s.key) return s.label;
  return `${LEAVE_GROUPS.find((g) => g.key === s.group)?.label ?? ""} · ${s.label}`;
}

export function isLeaveSite(v: unknown): v is LeaveSite {
  return LEAVE_SITES.some((s) => s.key === v);
}

export type LeaveStatus = "pending" | "approve" | "reject" | "cancel";
export type LeaveType = "default" | "emergency";

export const STATUS_LABEL: Record<LeaveStatus, string> = {
  pending: "รออนุมัติ",
  approve: "อนุมัติ",
  reject: "ไม่อนุมัติ",
  cancel: "ยกเลิก",
};

export interface LeaveBooking {
  bookingId: number;
  driverId: string;
  driverName: string | null;
  fleet: string;
  plant: string;
  plantName: string | null;
  /** `YYYY-MM-DD` */
  leaveDate: string;
  leaveType: string | null;
  status: LeaveStatus;
  remark: string | null;
  createdAt: string | null;
}

export interface CalendarBooking {
  bookingId: number;
  driverId: string;
  driverName: string | null;
  status: LeaveStatus;
  leaveType: string | null;
  remark: string | null;
}

/** หนึ่งแพล้นท์ในหนึ่งวัน */
export interface CalendarCell {
  date: string;
  plant: string;
  plantName: string | null;
  quota: number;
  used: number;
  remaining: number;
  isFull: boolean;
  bookings: CalendarBooking[];
}

export interface MonthlyQuota {
  quotaId: number;
  fleet: string;
  year: number;
  month: number;
  totalDriver: number;
  /** 0.03 = 3% */
  percentage: number;
  dailyQuota: number;
  monthlyQuotaLimit: number;
  maxLeavePerDriver: number;
  isActive: boolean;
  version: number;
  updatedAt: string | null;
  createdAt: string | null;
}

export interface LeaveSchedule {
  /** เปิดค้างไว้ ไม่สนช่วงเวลา */
  override: boolean;
  /** `YYYY-MM-DDTHH:mm` เวลาไทย · ว่าง = ไม่ได้ตั้ง */
  start: string;
  end: string;
  /** ลูกค้าที่ปิดรับจอง — ปิดแม้อยู่ในช่วงเวลาหรือเปิดค้างไว้ (ncacdb `closed_fleets`) */
  closedFleets: string[];
}

export interface LeaveSettings {
  schedule: LeaveSchedule;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface DriverLookup {
  driverId: string;
  name: string;
  fleet: string | null;
  plant: string | null;
  plantName: string | null;
}

/** ข้อมูลหนึ่งเดือนของลูกค้าหนึ่งเจ้า — ปฏิทิน + คำขอ + โควต้า */
export interface LeaveMonth {
  fleet: string;
  year: number;
  month: number;
  quota: MonthlyQuota | null;
  cells: CalendarCell[];
}

/** ลูกค้าทุกเจ้าใน ncacdb (มีแพล้นท์) เป็นของลาดกระบัง · สระบุรี+บางปะกง ไม่มีแพล้นท์ (Bew 3 ธ.ค. 2569) */
export const DEFAULT_SITE: LeaveSite = "latkrabang";

/** เท่ากับ `get_driver_monthly_limit` ของ ncacdb — ต้องทำงานอย่างน้อย 27 วัน/เดือน */
export function driverMonthlyLimit(year: number, month: number): number {
  return Math.max(0, new Date(year, month, 0).getDate() - 27);
}

/** สถานะเปิดรับจองตอนนี้ — เหมือน `compute_status` ของ ncacdb (เวลาไม่มีโซน = เวลาไทย) */
export function scheduleIsOpen(s: LeaveSchedule, now = new Date(), fleet?: string): boolean {
  if (fleet && s.closedFleets.includes(fleet)) return false;
  if (s.override) return true;
  if (!s.start || !s.end) return false;
  const start = Date.parse(`${s.start}:00+07:00`);
  const end = Date.parse(`${s.end}:00+07:00`);
  return Number.isFinite(start) && Number.isFinite(end) && now.getTime() >= start && now.getTime() <= end;
}

export const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
export const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];
export const THAI_DOW_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

/** `2026-12-09` → `พ. 9 ธ.ค. 69` */
export function thaiLeaveDate(iso: string, withDow = true): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  const dow = new Date(y, m - 1, d).getDay();
  return `${withDow ? `${THAI_DOW_SHORT[dow]} ` : ""}${d} ${THAI_MONTHS_SHORT[m - 1]} ${String((y + 543) % 100).padStart(2, "0")}`;
}

/** ระดับสีของโดนัท — ว่าง / ใกล้เต็ม 80%+ / เต็ม */
export function fillTone(ratio: number): "ok" | "near" | "full" {
  return ratio >= 1 ? "full" : ratio >= 0.8 ? "near" : "ok";
}

/** `created_at` ของ ncacdb เป็นเวลา UTC ที่ไม่มีโซน (เว็บเดิมบวก 7 ชม. เอง) */
export function parseNcacTime(s: string | null): Date | null {
  if (!s) return null;
  const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}
