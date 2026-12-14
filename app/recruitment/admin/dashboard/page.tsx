import type { Metadata } from "next";

import { DashboardView } from "@/app/recruitment/_components/admin/dashboard/dashboard-view";
import { loadPageData } from "@/lib/page-data/fetch";

/** แดชบอร์ด พนักงานจัดส่ง — หน้ากราฟ (`dashboard-view.tsx`) · ข้อมูลของแต่ละหมวดโหลดที่นี่ */

export const metadata: Metadata = { title: "แดชบอร์ด" };
/* ตัวเลขสดทุกครั้งที่เปิด + บันทึกยอดรายวัน (`getManpowerDaily`) — ห้าม cache */
export const dynamic = "force-dynamic";

/** `?tab=turnover` = เปิดแท็บ TurnOver · `?year=2569` = ปีของรายงาน TurnOver (พ.ศ.) */
export default async function DashboardPage(props: { searchParams: Promise<{ tab?: string; year?: string }> }) {
  const { tab, year } = await props.searchParams;
  /* ข้อมูลทั้งชุดมาจาก backend — ดู `loadDashboard` ใน `lib/page-data/loaders.ts` */
  const { manpower, canEditTargets, turnover } = await loadPageData("dashboard", { year });
  return <DashboardView manpower={manpower} canEditTargets={canEditTargets} turnover={turnover} initial={tab === "turnover" ? "turnover" : "manpower"} />;
}
