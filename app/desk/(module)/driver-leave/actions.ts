"use server";

import ExcelJS from "exceljs";

import { readSessionUser } from "@/lib/auth/session";
import { hrCol } from "@/lib/db";
import { leaveGroupOfFleet, readLeaveAccess } from "@/lib/driver-leave/access";
import {
  LeaveApiError,
  clearMonth,
  createAdminBooking,
  createMonthlyQuota,
  getCalendar,
  getMonthlyQuota,
  listBookings,
  lookupDriver,
  setBookingStatus,
  updateMonthlyQuota,
} from "@/lib/driver-leave/api";
import { readSettings, saveSchedule } from "@/lib/driver-leave/settings";
import {
  LEAVE_MENU,
  STATUS_LABEL,
  parseNcacTime,
  thaiLeaveDate,
  type DriverLookup,
  type LeaveBooking,
  type LeaveMonth,
  type LeaveSchedule,
  type LeaveStatus,
  type LeaveType,
} from "@/lib/driver-leave/types";
import { formatDateTime } from "@/lib/case-flow";
import { canAccessMenuStrict } from "@/lib/menu-permissions";

/**
 * server actions ของจองวันลา พจส. — ทุกตัวเช็กล็อกอิน + สิทธิ์เมนู `driver-leave` (ล้มแล้วปฏิเสธ)
 * แล้วค่อยเรียก ncacdb · ไม่ผ่าน `/api` จึงไม่ต้อง sync ไป mena-backend-services
 */

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

/**
 * `fleets` = ลูกค้าที่จะอ่าน/แก้ ต้องอยู่ในสาขาที่ผู้ใช้เห็น · `edit` = ต้องมีสิทธิ์ย่อย `driver-leave-manage` ด้วย
 * (Bew 4 ธ.ค. 2569 — ดูได้ตามสาขา แก้ได้เฉพาะทีมจัดส่ง)
 */
async function guard(fleets: string[], edit: boolean): Promise<string> {
  const user = await readSessionUser();
  if (!user) throw new LeaveApiError("กรุณาเข้าสู่ระบบใหม่", 401);
  if (!(await canAccessMenuStrict(LEAVE_MENU))) throw new LeaveApiError("ไม่มีสิทธิ์ดูวันลา พจส.", 403);
  const access = await readLeaveAccess();
  if (edit && !access.canEdit) throw new LeaveApiError("ไม่มีสิทธิ์จัดการวันลา พจส. (เฉพาะทีมจัดส่ง)", 403);
  if (fleets.some((f) => !access.groups.includes(leaveGroupOfFleet(f))))
    throw new LeaveApiError("ไม่มีสิทธิ์ดูวันลาของสาขานี้", 403);
  // เว็บเดิมเก็บอีเมลผู้จองใน `created_by_admin` — session มีแค่ username จึงต่อโดเมนให้
  return user.username.includes("@") ? user.username : `${user.username}@menatransport.co.th`;
}

async function run<T>(
  scope: { fleets?: string[]; edit?: boolean },
  fn: (email: string) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const email = await guard(scope.fleets ?? [], !!scope.edit);
    return { ok: true, data: await fn(email) };
  } catch (err) {
    console.error("[driver-leave]", err);
    return { ok: false, error: err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ" };
  }
}

const validYm = (year: number, month: number) =>
  Number.isInteger(year) && year > 2000 && year < 2200 && Number.isInteger(month) && month >= 1 && month <= 12;

export async function loadMonthAction(fleet: string, year: number, month: number): Promise<ActionResult<LeaveMonth>> {
  return run({ fleets: [fleet] }, async () => {
    if (!fleet || !validYm(year, month)) throw new LeaveApiError("เดือนไม่ถูกต้อง", 400);
    const [quota, cells] = await Promise.all([getMonthlyQuota(fleet, year, month), getCalendar(fleet, year, month)]);
    return { fleet, year, month, quota, cells };
  });
}

export async function loadRequestsAction(fleets: string[], year: number, month: number): Promise<ActionResult<LeaveBooking[]>> {
  return run({ fleets }, async () => {
    if (!validYm(year, month)) throw new LeaveApiError("เดือนไม่ถูกต้อง", 400);
    return listBookings(fleets.filter(Boolean), year, month);
  });
}

export async function setStatusAction(
  ids: number[],
  status: LeaveStatus,
  remark: string,
  fleets: string[],
): Promise<ActionResult<{ done: number; failed: string[] }>> {
  // คำขอมาเป็นเลขที่ล้วน (ncacdb ไม่มีอ่านทีละใบ) — เช็กสาขาจากลูกค้าที่หน้าจอส่งมา
  return run({ fleets, edit: true }, async () => {
    if (!["approve", "reject", "pending", "cancel"].includes(status)) throw new LeaveApiError("สถานะไม่ถูกต้อง", 400);
    const results = await Promise.allSettled(ids.map((id) => setBookingStatus(id, status, remark.trim())));
    const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`#${ids[i]}: ${(r.reason as Error).message}`] : []));
    return { done: ids.length - failed.length, failed };
  });
}

export async function lookupDriverAction(driverId: string): Promise<ActionResult<DriverLookup | null>> {
  return run({ edit: true }, async () => {
    const id = driverId.trim();
    if (!/^\d{3,10}$/.test(id)) return null;
    return lookupDriver(id);
  });
}

export async function bookLeaveAction(input: {
  fleet: string;
  plant: string;
  driverId: string;
  leaveDate: string;
  leaveType: LeaveType;
  remark: string;
}): Promise<ActionResult<number>> {
  return run({ fleets: [input.fleet], edit: true }, async (email) => {
    if (!input.fleet || !input.plant || !/^\d{3,10}$/.test(input.driverId.trim()))
      throw new LeaveApiError("กรอกรหัส พจส. ให้ถูกต้อง", 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.leaveDate)) throw new LeaveApiError("วันลาไม่ถูกต้อง", 400);
    return createAdminBooking({
      ...input,
      driverId: input.driverId.trim(),
      leaveType: input.leaveType === "emergency" ? "emergency" : "default",
      remark: input.remark.trim(),
      createdBy: email,
    });
  });
}

export async function saveQuotaAction(input: {
  fleet: string;
  year: number;
  month: number;
  totalDriver: number;
  percentage: number;
  exists: boolean;
}): Promise<ActionResult> {
  return run({ fleets: [input.fleet], edit: true }, async (email) => {
    if (!input.fleet || !validYm(input.year, input.month)) throw new LeaveApiError("เดือนไม่ถูกต้อง", 400);
    if (!Number.isInteger(input.totalDriver) || input.totalDriver <= 0) throw new LeaveApiError("จำนวน พจส. ต้องมากกว่า 0", 400);
    if (!(input.percentage > 0 && input.percentage <= 0.1)) throw new LeaveApiError("เปอร์เซ็นต์ต้องอยู่ระหว่าง 1–10%", 400);
    const payload = { ...input, percentage: Math.round(input.percentage * 100) / 100 };
    if (input.exists) await updateMonthlyQuota({ ...payload, updatedBy: email });
    else await createMonthlyQuota(payload);
    return null;
  });
}

/**
 * ล้างข้อมูลวันลาทั้งเดือนของลูกค้า → กลับไปหน้าตั้งโควต้า · ต้องพิมพ์ชื่อลูกค้ายืนยันที่หน้าจอ
 * · ncacdb ลบจริง จึงเก็บแถวที่ลบไปไว้ที่ `driver_leave_clears` (กู้คืนได้จากที่นั่นเท่านั้น)
 */
export async function clearMonthAction(
  fleet: string,
  year: number,
  month: number,
): Promise<ActionResult<{ bookings: number; dailyQuota: number; monthlyQuota: number }>> {
  return run({ fleets: [fleet], edit: true }, async (email) => {
    if (!fleet || !validYm(year, month)) throw new LeaveApiError("เดือนไม่ถูกต้อง", 400);
    const res = await clearMonth(fleet, year, month);
    const doc = { fleet, year, month, by: email, at: new Date(), deleted: res.deleted, backup: res.backup };
    try {
      await (await hrCol("driverLeaveClears")).insertOne(doc);
    } catch (err) {
      // ลบที่ ncacdb ไปแล้ว — เก็บสำเนาไม่ได้ก็ทิ้งไว้ใน log ให้กู้ได้
      console.error("[driver-leave] clear backup not saved", err, JSON.stringify(doc));
    }
    return { bookings: res.deleted.bookings, dailyQuota: res.deleted.daily_quota, monthlyQuota: res.deleted.monthly_quota };
  });
}

export async function saveScheduleAction(s: LeaveSchedule): Promise<ActionResult> {
  // เปิด/ปิดได้เฉพาะลูกค้าในสาขาที่เห็น — ลูกค้าที่สถานะเปลี่ยนต้องผ่าน guard
  const before = new Set((await readSettings()).schedule.closedFleets);
  const after = new Set(s.closedFleets ?? []);
  const changed = [...new Set([...before, ...after])].filter((f) => before.has(f) !== after.has(f));
  return run({ fleets: changed, edit: true }, async (email) => {
    const dt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    if ((s.start && !dt.test(s.start)) || (s.end && !dt.test(s.end))) throw new LeaveApiError("วันเวลาไม่ถูกต้อง", 400);
    if (!s.override && s.start && s.end && s.start >= s.end) throw new LeaveApiError("เวลาปิดต้องหลังเวลาเริ่ม", 400);
    const closedFleets = [...new Set((s.closedFleets ?? []).map((f) => String(f).trim()).filter(Boolean))].sort();
    await saveSchedule({ override: !!s.override, start: s.start ?? "", end: s.end ?? "", closedFleets }, email);
    return null;
  });
}

/** Excel ทั้งปีของลูกค้าในสาขา — เหมือนปุ่มส่งออกของเว็บเดิม (`getAllBookingsForExport`) · ส่งกลับเป็น base64 */
export async function exportYearAction(fleets: string[], year: number, siteLabel: string): Promise<ActionResult<{ name: string; base64: string }>> {
  return run({ fleets }, async () => {
    if (!validYm(year, 1)) throw new LeaveApiError("ปีไม่ถูกต้อง", 400);
    const rows = await listBookings(fleets.filter(Boolean), year);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(`วันลา ${year + 543}`);
    ws.columns = [
      { header: "เลขที่", key: "id", width: 9 },
      { header: "วันลา", key: "date", width: 16 },
      { header: "รหัส พจส.", key: "driverId", width: 11 },
      { header: "ชื่อ", key: "name", width: 26 },
      { header: "ลูกค้า", key: "fleet", width: 12 },
      { header: "แพล้นท์", key: "plant", width: 22 },
      { header: "ประเภท", key: "type", width: 11 },
      { header: "สถานะ", key: "status", width: 11 },
      { header: "หมายเหตุ", key: "remark", width: 40 },
      { header: "ส่งเมื่อ", key: "created", width: 18 },
    ];
    ws.getRow(1).font = { bold: true };
    for (const b of rows) {
      ws.addRow({
        id: b.bookingId,
        date: thaiLeaveDate(b.leaveDate),
        driverId: b.driverId,
        name: b.driverName ?? "",
        fleet: b.fleet,
        plant: b.plantName ? `${b.plantName} (${b.plant})` : b.plant,
        type: b.leaveType === "emergency" ? "ฉุกเฉิน" : "ล่วงหน้า",
        status: STATUS_LABEL[b.status] ?? b.status,
        remark: b.remark ?? "",
        created: formatDateTime(parseNcacTime(b.createdAt)?.toISOString() ?? null).replace("—", ""),
      });
    }
    ws.views = [{ state: "frozen", ySplit: 1 }];
    const buf = await wb.xlsx.writeBuffer();
    return { name: `วันลา พจส. ${siteLabel} ${year + 543}.xlsx`, base64: Buffer.from(buf).toString("base64") };
  });
}
