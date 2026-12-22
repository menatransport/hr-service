import { getActivity } from "@/lib/activity";
import { readSessionUser } from "@/lib/auth/session";
import { getCase, getCases, getEligibleApprovers } from "@/lib/cases";
import { activeComplaintTypesFor, getComplaintTypes, getRootCauses } from "@/lib/complaint-master";
import { readLeaveAccess } from "@/lib/driver-leave/access";
import { getCalendar, getMonthlyQuota, listBookings, listFleets, sbpDriverCounts } from "@/lib/driver-leave/api";
import { readSettings } from "@/lib/driver-leave/settings";
import { DEFAULT_SITE, LEAVE_MENU, LEAVE_SITES, isLeaveSite, type LeaveSite } from "@/lib/driver-leave/types";
import { getEmployee, getEmployees, getTeammates } from "@/lib/employees";
import { getHiddenMenuIds, canAccessMenuStrict } from "@/lib/menu-permissions";
import { listSurveyResponses } from "@/lib/newyear-survey";
import { listVehicles } from "@/lib/parking/store";
import { PARKING_ADMIN, siteFromText } from "@/lib/parking/types";
import { listRecordCases } from "@/lib/record-cases";
import { listRecordCategories } from "@/lib/record-categories";
import { DEFAULT_SURVEY_ID } from "@/lib/survey-forms";
import { getAwardRoster } from "@/app/desk/(module)/driver-award/_lib/roster";

/**
 * ตัวโหลดของหน้าเดสก์ + กรอบหน้า (14 ธ.ค. 2569) — รูปแบบเดียวกับ `loaders.ts` · ค่าที่คืนต้องผ่าน JSON ได้ครบ
 */

/** เมนูที่ผู้ใช้คนนี้มองไม่เห็น — `AppShell` · Home · คู่มือ (ดู `lib/page-data/shell.ts`) */
export async function loadShell() {
  return { hidden: await getHiddenMenuIds() };
}

/** ตารางคำร้อง — `CaseListView` (`/desk/cases` และฉากหลังของ `/desk/cases/[id]`) */
export async function loadCases() {
  return { cases: await getCases() };
}

/**
 * คำร้องหนึ่งเรื่อง — `/desk/cases/[id]` (`?id=`) · ไม่พบ = `hrCase: null`
 * · master data ล้มแล้วเหลือดรอปดาวน์ว่าง ดีกว่าเปิดคำร้องไม่ได้เลยทั้งหน้า
 * · ประเภทกรองเหลือเฉพาะหน่วยงานที่ถือคำร้องนี้ ไม่ส่งรายการทั้งบริษัทไปให้ client กรองเอง
 */
export async function loadCase(q: URLSearchParams) {
  const [hrCase, approvers, complaintTypes, rootCauses] = await Promise.all([
    getCase(q.get("id") ?? ""),
    getEligibleApprovers().catch(() => []),
    getComplaintTypes().catch(() => []),
    getRootCauses().catch(() => []),
  ]);
  if (!hrCase) return { hrCase: null };
  return { hrCase, approvers, complaintTypes: activeComplaintTypesFor(complaintTypes, hrCase.departmentId), rootCauses };
}

/** Log คำร้อง — `/desk/activity` */
export async function loadActivity() {
  return { entries: await getActivity() };
}

/** สมุดรายชื่อพนักงาน — `/desk/employee` */
export async function loadEmployees() {
  return { employees: await getEmployees() };
}

/** พนักงานหนึ่งคน — `/desk/employee/[id]` (`?id=`) · ไม่พบ = `employee: null` */
export async function loadEmployee(q: URLSearchParams) {
  const employee = await getEmployee(q.get("id") ?? "");
  if (!employee) return { employee: null };
  return { employee, teammates: await getTeammates(employee) };
}

/** บันทึกเคส — `/desk/record-cases` */
export async function loadRecordCases() {
  const [records, categories] = await Promise.all([listRecordCases(), listRecordCategories()]);
  return { records, categories };
}

/** ผลแบบสอบถาม — `/desk/survey` */
export async function loadSurvey() {
  return { responses: await listSurveyResponses(DEFAULT_SURVEY_ID) };
}

/** บริการจอดรถบริษัท — `/desk/parking` · ผู้ดูแลเห็นทุกคัน คนทั่วไปเห็นของตัวเอง */
export async function loadParking() {
  const [user, admin] = await Promise.all([readSessionUser(), canAccessMenuStrict(PARKING_ADMIN)]);
  const vehicles = await listVehicles({ employeeId: user?.employeeId ?? "", admin });
  return {
    vehicles,
    admin,
    me: {
      employeeId: user?.employeeId ?? "",
      name: user?.name ?? "",
      department: user?.department ?? "",
      site: siteFromText(user?.site),
    },
  };
}

/**
 * จองวันลา พจส. — `/desk/driver-leave` (`?site=` `?fleet=` `?ym=`) · ไม่มีสิทธิ์ = `allowed: false` (หน้า `notFound()`)
 *
 * site ที่ไม่มีกองไหนเปิด = ข้ามไป site แรกที่มี · กองที่ปิดไว้ไม่ขึ้นในตัวเลือก
 */
export async function loadDriverLeave(q: URLSearchParams) {
  if (!(await canAccessMenuStrict(LEAVE_MENU))) return { allowed: false as const };
  const ym = q.get("ym") ?? "";
  const [yy, mm] = /^\d{4}-\d{2}$/.test(ym) ? ym.split("-").map(Number) : thisMonth();

  const [fleets, settings, driverCounts, access] = await Promise.all([
    listFleets(),
    readSettings(),
    sbpDriverCounts(),
    readLeaveAccess(),
  ]);
  // ลาดกระบัง = ลูกค้าทุกเจ้าใน plant_master · สระบุรี+บางปะกง = แท็บละ 1 ลูกค้า (ไม่แยกแพล้นท์)
  const fleetsBySite = Object.fromEntries(
    LEAVE_SITES.map((s) => [
      s.key,
      // สาขาที่ผู้ใช้ไม่เห็น (ตาม site ใน NCAC) = ไม่มีลูกค้า → ไม่มีแท็บ
      !access.groups.includes(s.group) ? [] : s.key === DEFAULT_SITE ? fleets : "fleet" in s ? [s.fleet] : [],
    ]),
  ) as Record<LeaveSite, string[]>;
  // ลูกค้าที่ปิดรับจองในตั้งค่า = ไม่มีแท็บ (LeaveView กรองแบบเดียวกัน)
  const closed = new Set(settings.schedule.closedFleets);
  const openBySite = Object.fromEntries(
    LEAVE_SITES.map((s) => [s.key, fleetsBySite[s.key].filter((f) => !closed.has(f))]),
  ) as Record<LeaveSite, string[]>;
  const visibleSites = LEAVE_SITES.filter((s) => access.groups.includes(s.group));
  const wantedSite = q.get("site");
  const site: LeaveSite =
    isLeaveSite(wantedSite) && visibleSites.some((s) => s.key === wantedSite)
      ? wantedSite
      : (visibleSites.find((s) => openBySite[s.key].length) ?? visibleSites[0]).key;
  const siteFleets = openBySite[site];
  const wantedFleet = q.get("fleet");
  const fleet = wantedFleet && siteFleets.includes(wantedFleet) ? wantedFleet : (siteFleets[0] ?? null);

  const [quota, cells, bookings] = await Promise.all([
    fleet ? getMonthlyQuota(fleet, yy, mm) : null,
    fleet ? getCalendar(fleet, yy, mm) : [],
    listBookings(siteFleets, yy, mm),
  ]);
  return {
    allowed: true as const,
    props: { fleetsBySite, driverCounts, settings, access, initial: { site, fleet, year: yy, month: mm, quota, cells, bookings } },
  };
}

/** เดือนปัจจุบันตามเวลาไทย */
function thisMonth(): [number, number] {
  const now = new Date(Date.now() + 7 * 3600_000);
  return [now.getUTCFullYear(), now.getUTCMonth() + 1];
}

/** รางวัล พจส. — `/desk/driver-award` · รายชื่อจริงจากทะเบียน (ปฏิบัติงาน + รับรถแล้ว) · ผล KPI ยังสุ่มฝั่ง client
 *  · สิทธิ์ล้มเหลวแล้วปฏิเสธ */
export async function loadDriverAward() {
  if (!(await canAccessMenuStrict("driver-award"))) return { allowed: false as const };
  return { allowed: true as const, roster: await getAwardRoster() };
}
