import "server-only";

import type {
  CalendarCell,
  DriverLookup,
  LeaveBooking,
  LeaveSchedule,
  LeaveStatus,
  LeaveType,
  MonthlyQuota,
} from "./types";
import { plantLabel } from "./types";

/**
 * ตัวเรียก `/leave-booking/*` ของ ncacdb — เส้นเดียวกับที่เว็บ Apps Script เดิมเรียก (`Code.js`)
 * · ncacdb เส้นนี้ไม่มีด่านสิทธิ์เอง จึงเรียกได้จากฝั่งเซิร์ฟเวอร์เท่านั้น ด่านจริงคือ server action
 */

const TIMEOUT_MS = 30_000; // Render ตื่นช้า

export class LeaveApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "LeaveApiError";
  }
}

function baseUrl(): string {
  const raw = process.env.API_NCAC_URL;
  if (!raw) throw new LeaveApiError("ยังไม่ได้ตั้งค่า API_NCAC_URL", 500);
  return raw.replace(/\/+$/, "");
}

/** ข้อความ error ของ ncacdb เป็นอังกฤษสั้น ๆ — แปลอันที่ผู้ใช้เจอบ่อย */
const MESSAGES: [RegExp, string][] = [
  [/already booked/i, "พจส. คนนี้จองวันนี้ไว้แล้ว"],
  [/monthly limit reached \((\d+)/i, "พจส. คนนี้ลาครบโควต้าเดือนนี้แล้ว ($1 วัน)"],
  [/blackout/i, "วันนี้ปิดรับลา (blackout)"],
  [/^no quota$/i, "ยังไม่มีโควต้าของแพล้นท์ในวันนี้ — สร้างโควต้าเดือนก่อน"],
  [/monthly quota not found/i, "ยังไม่ได้สร้างโควต้าเดือนนี้ หรือปิดใช้งานอยู่"],
  [/plant quota full/i, "โควต้าแพล้นท์ของวันนี้เต็มแล้ว"],
  [/fleet daily quota full/i, "โควต้ารวมของลูกค้าในวันนี้เต็มแล้ว"],
  [/No plants found/i, "ลูกค้านี้ยังไม่มีแพล้นท์ใน plant_master"],
  [/Quota not found/i, "ยังไม่ได้สร้างโควต้าเดือนนี้"],
  [/Driver not found/i, "ไม่พบรหัส พจส. นี้"],
];

function translate(msg: string): string {
  for (const [re, th] of MESSAGES) {
    const m = msg.match(re);
    if (m) return th.replace("$1", m[1] ?? "");
  }
  return msg;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new LeaveApiError(`ติดต่อ NCAC API ไม่ได้ (${err instanceof Error ? err.message : String(err)})`, 502);
  }
  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  if (!res.ok) {
    const detail =
      payload && typeof payload === "object" && "detail" in payload
        ? String((payload as { detail: unknown }).detail)
        : typeof payload === "string" && payload
          ? payload
          : `NCAC API ตอบ ${res.status}`;
    throw new LeaveApiError(translate(detail), res.status);
  }
  return payload as T;
}

const q = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();

/* ------------------------------------------------------------------ อ่าน */

interface RawPlant {
  plant_code: string;
  fleet: string;
  plant_name: string | null;
}

export async function listFleets(): Promise<string[]> {
  const res = await call<{ data: RawPlant[] }>("/leave-booking/plants/");
  return [...new Set(res.data.map((p) => p.fleet).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
}

/**
 * จำนวน พจส. ของลูกค้าสระบุรี+บางปะกง (นับจาก masterdrivers) — ค่าตั้งต้นของฟอร์มโควต้า
 * · ncacdb ที่ยังไม่มีเส้นนี้ (404) → `{}` ให้กรอกเองเหมือนเดิม
 */
export async function sbpDriverCounts(): Promise<Record<string, number>> {
  try {
    const res = await call<{ data: { fleet: string; total_driver: number }[] }>("/leave-booking/sbp/fleets");
    return Object.fromEntries(res.data.map((f) => [f.fleet, f.total_driver]));
  } catch (err) {
    if (err instanceof LeaveApiError && err.status === 404) return {};
    throw err;
  }
}

interface RawBooking {
  booking_id: number;
  driver_id: string;
  driver_name: string | null;
  fleet: string;
  plant: string;
  plant_name: string | null;
  leave_date: string;
  leave_type: string | null;
  status: LeaveStatus;
  remark: string | null;
  created_at: string | null;
}

/** คำขอลาของหลายลูกค้า · `month` ไม่ส่ง = ทั้งปี (ใช้ส่งออก Excel) */
export async function listBookings(fleets: string[], year: number, month?: number): Promise<LeaveBooking[]> {
  if (!fleets.length) return [];
  const res = await call<{ data: RawBooking[] }>(
    `/leave-booking/booking/admin?${q({ year, month, fleet: fleets.join(",") })}`,
  );
  return res.data.map((b) => ({
    bookingId: b.booking_id,
    driverId: String(b.driver_id),
    driverName: b.driver_name,
    fleet: b.fleet,
    plant: b.plant,
    plantName: plantLabel(b.plant, b.plant_name, b.fleet),
    leaveDate: String(b.leave_date).slice(0, 10),
    leaveType: b.leave_type,
    status: b.status,
    remark: b.remark,
    createdAt: b.created_at,
  }));
}

interface RawCell {
  date: string;
  plant: string;
  plant_name: string | null;
  quota: number;
  used: number;
  remaining: number;
  is_full: boolean;
  bookings: {
    booking_id: number;
    driver_id: string;
    driver_name: string | null;
    status: LeaveStatus;
    leave_type: string | null;
    remark: string | null;
  }[];
}

export async function getCalendar(fleet: string, year: number, month: number): Promise<CalendarCell[]> {
  const res = await call<{ data: RawCell[] }>(`/leave-booking/calendar?${q({ year, month, fleet })}`);
  return res.data.map((c) => ({
    date: String(c.date).slice(0, 10),
    plant: c.plant,
    plantName: plantLabel(c.plant, c.plant_name, fleet),
    quota: c.quota,
    used: c.used,
    remaining: c.remaining,
    isFull: c.is_full,
    bookings: c.bookings.map((b) => ({
      bookingId: b.booking_id,
      driverId: String(b.driver_id),
      driverName: b.driver_name,
      status: b.status,
      leaveType: b.leave_type,
      remark: b.remark,
    })),
  }));
}

interface RawQuota {
  quota_id: number;
  fleet: string;
  year: number;
  month: number;
  total_driver: number;
  percentage: number;
  daily_quota: number;
  monthly_quota_limit: number;
  max_leave_per_driver: number | null;
  is_active: boolean;
  version: number;
  updated_at: string | null;
  created_at: string | null;
}

/** โควต้าเดือนของลูกค้า · ยังไม่สร้าง = `null` */
export async function getMonthlyQuota(fleet: string, year: number, month: number): Promise<MonthlyQuota | null> {
  try {
    const res = await call<{ data: RawQuota }>(`/leave-booking/monthly-quota/detail?${q({ fleet, year, month })}`);
    const d = res.data;
    return {
      quotaId: d.quota_id,
      fleet: d.fleet,
      year: d.year,
      month: d.month,
      totalDriver: d.total_driver,
      percentage: Number(d.percentage),
      dailyQuota: d.daily_quota,
      monthlyQuotaLimit: d.monthly_quota_limit,
      maxLeavePerDriver: d.max_leave_per_driver ?? Math.max(0, new Date(year, month, 0).getDate() - 27),
      isActive: d.is_active,
      version: d.version,
      updatedAt: d.updated_at,
      createdAt: d.created_at,
    };
  } catch (err) {
    if (err instanceof LeaveApiError && err.status === 404) return null;
    throw err;
  }
}

interface RawDriver {
  driver_id: string | number;
  first_name: string | null;
  last_name: string | null;
  fleet: string | null;
  plant_code: string | null;
  plant_name: string | null;
}

export async function lookupDriver(driverId: string): Promise<DriverLookup | null> {
  try {
    const d = await call<RawDriver>(`/masterdrivers/${encodeURIComponent(driverId)}`);
    return {
      driverId: String(d.driver_id),
      name: [d.first_name, d.last_name].filter(Boolean).join(" ").trim() || String(d.driver_id),
      fleet: d.fleet,
      plant: d.plant_code,
      plantName: d.plant_name,
    };
  } catch (err) {
    if (err instanceof LeaveApiError && (err.status === 404 || err.status === 422)) return null;
    throw err;
  }
}

/* ------------------------------------------------------------------ เขียน */

export async function setBookingStatus(bookingId: number, status: LeaveStatus, adminRemark?: string): Promise<void> {
  await call(`/leave-booking/booking/${bookingId}/status`, {
    method: "PUT",
    body: JSON.stringify({ status, admin_remark: adminRemark || undefined }),
  });
}

/**
 * ฝ่ายยานยนต์จองให้ พจส. — เหมือน `bookingWithapprove` ของเว็บเดิม:
 * ลาล่วงหน้า → `/booking/driver` พร้อม `created_by_admin` (ncacdb ข้ามโควต้า + อนุมัติทันที)
 * · ลาฉุกเฉิน → `/booking/admin` (ข้ามโควต้า + อนุมัติ)
 */
export async function createAdminBooking(input: {
  fleet: string;
  plant: string;
  driverId: string;
  leaveDate: string;
  leaveType: LeaveType;
  remark: string;
  createdBy: string;
}): Promise<number> {
  const body = {
    fleet: input.fleet,
    plant: input.plant,
    driver_id: input.driverId,
    leave_date: input.leaveDate,
    leave_type: input.leaveType,
    remark: input.remark || null,
    created_by_admin: input.createdBy,
  };
  const path = input.leaveType === "emergency" ? "/leave-booking/booking/admin" : "/leave-booking/booking/driver";
  const res = await call<{ data: { booking_id: number; status: LeaveStatus } }>(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (res.data.status !== "approve") await setBookingStatus(res.data.booking_id, "approve");
  return res.data.booking_id;
}

export async function createMonthlyQuota(input: {
  fleet: string;
  year: number;
  month: number;
  totalDriver: number;
  percentage: number;
}): Promise<void> {
  await call("/leave-booking/monthly-quota/", {
    method: "POST",
    body: JSON.stringify({
      fleet: input.fleet,
      year: input.year,
      month: input.month,
      total_driver: input.totalDriver,
      percentage: input.percentage,
    }),
  });
}

export async function updateMonthlyQuota(input: {
  fleet: string;
  year: number;
  month: number;
  totalDriver: number;
  percentage: number;
  updatedBy: string;
}): Promise<void> {
  await call("/leave-booking/monthly-quota/", {
    method: "PUT",
    body: JSON.stringify({
      fleet: input.fleet,
      year: input.year,
      month: input.month,
      total_driver: input.totalDriver,
      percentage: input.percentage,
      updated_by: input.updatedBy,
    }),
  });
}

export interface ClearedMonth {
  deleted: { bookings: number; daily_quota: number; monthly_quota: number };
  /** แถวที่ ncacdb ลบไป (คอลัมน์ตามตาราง) — เก็บเป็นสำเนาไว้กู้คืน */
  backup: Record<"bookings" | "daily_quota" | "monthly_quota", Record<string, unknown>[]>;
}

/** ล้างทั้งเดือนของลูกค้า: คำขอลา + โควต้ารายวัน + โควต้าเดือนทุกเวอร์ชัน (ทรานแซกชันเดียว) */
export async function clearMonth(fleet: string, year: number, month: number): Promise<ClearedMonth> {
  return call<ClearedMonth>(`/leave-booking/monthly-quota/?${q({ fleet, year, month })}`, { method: "DELETE" });
}

/** ncacdb เก็บช่วงเปิดรับจองไว้ในหน่วยความจำ (หายเมื่อรีสตาร์ต) — hr-service เป็นเจ้าของค่า แล้วส่งไปทุกครั้งที่บันทึก */
export async function pushSchedule(s: LeaveSchedule): Promise<void> {
  await call("/leave-booking/system-schedule", {
    method: "POST",
    body: JSON.stringify({ override: s.override, start: s.start, end: s.end, closed_fleets: s.closedFleets }),
  });
}

export async function readRemoteSchedule(): Promise<LeaveSchedule | null> {
  try {
    const s = await call<Partial<Omit<LeaveSchedule, "closedFleets">> & { closed_fleets?: string[] }>("/leave-booking/system-schedule");
    return { override: !!s.override, start: s.start ?? "", end: s.end ?? "", closedFleets: s.closed_fleets ?? [] };
  } catch {
    return null;
  }
}
