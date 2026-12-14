import { notFound } from "next/navigation";

import { DriverProfile } from "@/app/recruitment/_components/admin/driver-profile";
import { DRIVER_PROFILE_TABS, type DriverProfileTab } from "@/app/recruitment/_lib/drivers/types";
import { DataError } from "@/components/ui/data-error";
import { loadPageData } from "@/lib/page-data/fetch";

/**
 * ประวัติคนขับรายคน — `code` คือ `drivercode` ตรง ๆ
 * (`/recruitment/admin/drivers/D-10248`)
 *
 * ทะเบียนมาจากฐานข้อมูลที่ ETL sync เป็นรอบ จึงไม่มี `generateStaticParams`
 * และต้อง dynamic เหมือนหน้ารายชื่อ — ตัวเลข “ใบขับขี่เหลือกี่วัน” คิดจากวันนี้
 */
export const dynamic = "force-dynamic";

export async function generateMetadata(
  props: PageProps<"/recruitment/admin/drivers/[code]">,
) {
  const { code } = await props.params;
  try {
    const { driver } = await loadPageData("driver-profile", { code: decodeURIComponent(code) });
    return { title: driver?.name || "ไม่พบคนขับรายนี้" };
  } catch {
    return { title: "ประวัติคนขับ" };
  }
}

export default async function DriverProfilePage(
  props: PageProps<"/recruitment/admin/drivers/[code]">,
) {
  const { code } = await props.params;
  /* สิทธิ์ย่อย “↳ ประวัติ” ไม่มี = อ่านอย่างเดียว ไม่เห็นข้อมูลแท็บเอกสาร (ตัดทิ้งในตัวโหลดแล้ว ไม่ส่งลง browser)
     · ข้อมูลทั้งชุด (ประวัติ · ฝั่งสรรหา · เอกสาร · ห้องพัก) มาจาก backend — ดู `loadDriverProfile` ใน `lib/page-data/recruitment.ts`
     · ยิงครั้งเดียวกับ `generateMetadata` (cache ต่อคำขอ) */
  let data;
  try {
    data = await loadPageData("driver-profile", { code: decodeURIComponent(code) });
  } catch (err) {
    return (
      <div className="mx-auto max-w-xl animate-rise py-6">
        <DataError
          title="โหลดประวัติคนขับไม่สำเร็จ"
          envKey="MONGO_URI"
          message={err instanceof Error ? err.message : "เชื่อมต่อฐานข้อมูลไม่สำเร็จ"}
        />
      </div>
    );
  }
  if (!data.driver) notFound();

  const { tab } = await props.searchParams;
  const initial = DRIVER_PROFILE_TABS.find((t) => t === tab) as DriverProfileTab | undefined;

  return (
    <DriverProfile
      driver={data.driver}
      tab={initial}
      canEdit={data.canEdit}
      hr={data.hr}
      docSource={data.docSource}
      stays={data.stays}
    />
  );
}
