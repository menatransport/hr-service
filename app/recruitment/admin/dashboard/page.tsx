import type { Metadata } from "next";

import { canAccessMenu } from "@/lib/menu-permissions";
import { DashboardView } from "@/app/recruitment/_components/admin/dashboard/dashboard-view";
import { getManpowerDaily } from "@/app/recruitment/_lib/dashboard/manpower-daily";
import { getTurnoverBoard } from "@/app/recruitment/_lib/dashboard/turnover";
import { trYearOf } from "@/app/recruitment/_lib/dashboard/turnover-report";
import { todayInBangkok } from "@/app/recruitment/_lib/drivers/registry";

/** แดชบอร์ด พนักงานจัดส่ง — หน้ากราฟ (`dashboard-view.tsx`) · ข้อมูลของแต่ละหมวดโหลดที่นี่ */

export const metadata: Metadata = { title: "แดชบอร์ด" };
/* ตัวเลขสดทุกครั้งที่เปิด + บันทึกยอดรายวัน (`getManpowerDaily`) — ห้าม cache */
export const dynamic = "force-dynamic";

/** `?tab=turnover` = เปิดแท็บ TurnOver · `?year=2569` = ปีของรายงาน TurnOver (พ.ศ.) */
export default async function DashboardPage(props: { searchParams: Promise<{ tab?: string; year?: string }> }) {
  const { tab, year } = await props.searchParams;
  const [manpower, canEditTargets, turnover] = await Promise.all([
    getManpowerDaily(),
    canAccessMenu("dashboard-targets"),
    getTurnoverBoard(trYearOf(year, todayInBangkok())),
  ]);
  return <DashboardView manpower={manpower} canEditTargets={canEditTargets} turnover={turnover} initial={tab === "turnover" ? "turnover" : "manpower"} />;
}
