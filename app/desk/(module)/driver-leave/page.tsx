import { notFound } from "next/navigation";

import { DataError } from "@/components/ui/data-error";
import { getCalendar, getMonthlyQuota, listBookings, listFleets, sbpDriverCounts } from "@/lib/driver-leave/api";
import { readLeaveAccess } from "@/lib/driver-leave/access";
import { readSettings } from "@/lib/driver-leave/settings";
import { DEFAULT_SITE, LEAVE_MENU, LEAVE_SITES, isLeaveSite, type LeaveSite } from "@/lib/driver-leave/types";
import { canAccessMenuStrict } from "@/lib/menu-permissions";

import { LeaveView } from "./_components/leave-view";

export const metadata = { title: "จองวันลา พจส." };

/** คำขอลาเข้ามาจากแอป พจส. ตลอด — อ่านสดทุกครั้ง */
export const dynamic = "force-dynamic";

/**
 * จองวันลา พจส. (`/desk/driver-leave`) — แทนเว็บ Apps Script “Admin Driver-leave” (3 ธ.ค. 2569)
 *
 * ข้อมูลคำขอ/โควต้าอยู่ที่ ncacdb (`lib/driver-leave/api.ts`) · เขียนผ่าน server actions (`./actions.ts`)
 * · เมนู `driver-leave` เป็น `defaultOff` — เห็นเฉพาะฝ่าย/แผนกที่เปิดให้ที่ `/desk/permissions` (ฝ่ายยานยนต์)
 * กันแบบล้มเหลวแล้วปฏิเสธ · แบบหน้าจอ: Claude Design “จองวันลา พจส.”
 */
export default async function DriverLeavePage({
  searchParams,
}: {
  searchParams: Promise<{ site?: string; fleet?: string; ym?: string }>;
}) {
  if (!(await canAccessMenuStrict(LEAVE_MENU))) notFound();

  const sp = await searchParams;
  const [yy, mm] = /^\d{4}-\d{2}$/.test(sp.ym ?? "") ? sp.ym!.split("-").map(Number) : thisMonth();

  let props: React.ComponentProps<typeof LeaveView>;
  try {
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
    const site: LeaveSite =
      isLeaveSite(sp.site) && visibleSites.some((s) => s.key === sp.site)
        ? sp.site
        : (visibleSites.find((s) => openBySite[s.key].length) ?? visibleSites[0]).key;
    const siteFleets = openBySite[site];
    const fleet = sp.fleet && siteFleets.includes(sp.fleet) ? sp.fleet : (siteFleets[0] ?? null);

    const [quota, cells, bookings] = await Promise.all([
      fleet ? getMonthlyQuota(fleet, yy, mm) : null,
      fleet ? getCalendar(fleet, yy, mm) : [],
      listBookings(siteFleets, yy, mm),
    ]);

    props = { fleetsBySite, driverCounts, settings, access, initial: { site, fleet, year: yy, month: mm, quota, cells, bookings } };
  } catch (err) {
    return (
      <DataError
        title="โหลดข้อมูลวันลาไม่สำเร็จ"
        message={err instanceof Error ? err.message : "ติดต่อ NCAC API ไม่ได้"}
        envKey="API_NCAC_URL"
      />
    );
  }
  return <LeaveView {...props} />;
}

/** เดือนปัจจุบันตามเวลาไทย */
function thisMonth(): [number, number] {
  const now = new Date(Date.now() + 7 * 3600_000);
  return [now.getUTCFullYear(), now.getUTCMonth() + 1];
}
