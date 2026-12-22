import { notFound } from "next/navigation";

import { DataError } from "@/components/ui/data-error";
import { loadPageData, PageDataError } from "@/lib/page-data/fetch";
import type { PageData } from "@/lib/page-data/loaders";

import { AwardView } from "./_components/award-view";

export const metadata = { title: "รางวัล พจส." };

/** ทะเบียน พจส. เปลี่ยนได้ตลอด (รับรถ · พ้นสภาพ) — อ่านสดทุกครั้ง */
export const dynamic = "force-dynamic";

/**
 * รางวัล พจส. (`/desk/driver-award`) — หลังบ้านของ “เส้นทางสู่ฝัน” ในแอป MENA GO
 * ผลรายเดือน (KPI 7 ข้อ) · สรุปทั้งปี (ระดับเหรียญ + เงินรางวัล) · เกณฑ์ KPI
 *
 * **รายชื่อจริง** จากทะเบียนประวัติ = ปฏิบัติงานอยู่ + รับรถแล้ว (`getAwardRoster()` · Bew 21 ธ.ค. 2569)
 * · **ผล KPI ยังเป็นตัวอย่าง** — ยังไม่ต่อ ATMS / MENA NEXT / API ของแต่ละฝ่าย เมนูจึงเป็น `defaultOff` เปิดเฉพาะแผนก Process Excellence
 * · แบบหน้าจอ: Claude Design “รางวัล พจส. — Driver Award Journey” (BackofficeMonth / BackofficeYear)
 */
export default async function DriverAwardPage() {
  let data: PageData<"driver-award">;
  try {
    data = await loadPageData("driver-award");
  } catch (err) {
    if (err instanceof PageDataError && err.status === 403) notFound();
    return (
      <DataError
        title="โหลดรายชื่อ พจส. ไม่สำเร็จ"
        message={err instanceof Error ? err.message : "เชื่อมต่อฐานข้อมูลไม่สำเร็จ"}
        envKey="MONGO_URI"
      />
    );
  }
  if (!data.allowed) notFound();

  return <AwardView roster={data.roster} />;
}
