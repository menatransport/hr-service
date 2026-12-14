import type { Metadata } from "next";

import { DataError } from "@/components/ui/data-error";
import { OnboardingView } from "@/app/recruitment/_components/admin/onboarding-view";
import { TABS, type Tab } from "@/app/recruitment/_lib/requisitions/onboarding";
import { loadPageData } from "@/lib/page-data/fetch";
import type { PageData } from "@/lib/page-data/loaders";

/**
 * ติดตามพนักงานใหม่ — หน้าเดียวของ ขออัตรา → ฝึกงาน → รับรถ (`?tab=` = ขั้นที่เปิด)
 * · คำขอ/ATMS/บอร์ดซ่อม ยิงพร้อมกัน · อ่านไม่ได้ = `DataError`
 * · ตัวเลือกของฟอร์มขออัตรา (ทะเบียน พจส./รถ/ผู้สมัคร ~360 KB) โหลดตอนกด “ขออัตรา” ครั้งแรก ไม่ลากมาทุกครั้งที่เปิดหน้า
 */
export const metadata: Metadata = { title: "ติดตามพนักงานใหม่" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: PageProps<"/recruitment/admin/onboarding">) {
  const { tab, open, site: wanted } = await searchParams;
  const stage = (TABS as readonly string[]).includes(String(tab)) ? (tab as Tab) : "training";
  /* แท็บสาขา: ลาดกระบังเห็นลาดกระบัง · สระบุรี/ระยอง/บางปะกงเห็นสระบุรี+บางปะกง · สิทธิ์ “ดูทุกสาขา” / site อื่นเห็นทั้งหมด
     · ข้อมูลทั้งชุดมาจาก backend — ดู `loadOnboarding` ใน `lib/page-data/loaders.ts` */
  let data: PageData<"onboarding"> | null = null;
  let error: string | null = null;
  try {
    data = await loadPageData("onboarding", { site: wanted });
  } catch (err) {
    error = err instanceof Error ? err.message : "เชื่อมต่อฐานข้อมูลไม่สำเร็จ";
  }

  return (
    <div className="animate-rise">
      {data ? (
        <OnboardingView
          records={data.records}
          repairs={data.repairs}
          applications={data.applications}
          initialStage={stage}
          initialOpen={typeof open === "string" ? open : ""}
          sites={data.sites}
          initialSite={data.site}
        />
      ) : (
        <div className="mx-auto max-w-xl py-6">
          <DataError title="โหลดข้อมูลพนักงานใหม่ไม่สำเร็จ" envKey="MONGO_URI" message={error ?? "เชื่อมต่อฐานข้อมูลไม่สำเร็จ"} />
        </div>
      )}
    </div>
  );
}
