import { notFound } from "next/navigation";

import { DataError } from "@/components/ui/data-error";
import { loadPageData, PageDataError } from "@/lib/page-data/fetch";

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
  const { site, fleet, ym } = await searchParams;

  /* สิทธิ์ (ล้มเหลวแล้วปฏิเสธ) + ลูกค้า/โควต้า/ปฏิทิน/คำขอของเดือนที่เปิด มาจาก backend
     — ดู `loadDriverLeave` ใน `lib/page-data/desk.ts` · ไม่มีสิทธิ์ = 404 เหมือนเดิม */
  let data;
  try {
    data = await loadPageData("driver-leave", { site, fleet, ym });
  } catch (err) {
    if (err instanceof PageDataError && err.status === 403) notFound();
    return (
      <DataError
        title="โหลดข้อมูลวันลาไม่สำเร็จ"
        message={err instanceof Error ? err.message : "ติดต่อ NCAC API ไม่ได้"}
        envKey="API_NCAC_URL"
      />
    );
  }
  if (!data.allowed) notFound();

  return <LeaveView {...data.props} />;
}
