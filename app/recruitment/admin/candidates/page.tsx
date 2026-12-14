import type { Metadata } from "next";

import { DataError } from "@/components/ui/data-error";
import { CandidatesScreen } from "@/app/recruitment/_components/admin/recruitment-screens";
import { loadPageData } from "@/lib/page-data/fetch";
import type { PageData } from "@/lib/page-data/loaders";

/**
 * ผู้สมัคร — แยกออกจากหน้าขอสรรหามาเป็นหน้าของตัวเองอีกครั้ง (14 ต.ค. 2026)
 *
 * `?ref=` คือเลขที่ใบสมัครที่คิวงานหรือตารางคำขอส่งมา เพื่อเปิดตรงแถวนั้นเลย ·
 * คำขอสรรหายังต้องโหลดมาด้วย เพราะกล่องทำเอกสารผูก/ปลด RQ ได้จากหน้านี้
 * · โหลดผ่าน `getHub()` ตัวเดียวกับหน้าติดตามพนักงานใหม่ — การ์ดรอสรรหา/รับรถแล้ว (`?view=open|working`)
 *   จึงเป็นแถวชุดเดียวกับแท็บอัตราว่าง/รับรถแล้วของหน้านั้น (3 พ.ย. 2569) · `?view=handover` (การ์ดรอรับรถเดิม)
 *   = มุมมองฝึกงานที่รวมรอรับรถไว้ตารางเดียวกันแล้ว (9 พ.ย. 2569)
 */

export const metadata: Metadata = {
  title: "ผู้สมัคร",
};

export const dynamic = "force-dynamic";

export default async function CandidatesPage({
  searchParams,
}: PageProps<"/recruitment/admin/candidates">) {
  const params = await searchParams;
  const ref = typeof params.ref === "string" ? params.ref : "";
  const view = params.view === "open" || params.view === "working" ? params.view : null;
  /* ข้อมูลทั้งชุด (ใบสมัคร · RQ · แท็บสาขา — เห็นเฉพาะสาขาของตัวเอง เว้นสิทธิ์ “ดูทุกสาขา”) มาจาก backend
     · ดู `loadCandidates` ใน `lib/page-data/loaders.ts` */
  let data: PageData<"candidates"> | null = null;
  let error: string | null = null;
  try {
    data = await loadPageData("candidates", { site: params.site });
  } catch (err) {
    error = err instanceof Error ? err.message : "เชื่อมต่อฐานข้อมูลไม่สำเร็จ";
  }

  return (
    <div className="animate-rise">
      {data ? (
        <CandidatesScreen
          /* กดรายการในกระดิ่ง = `?ref=` ใหม่ → ตั้งต้นหน้าใหม่ให้เปิดใบนั้น */
          key={ref}
          hub={data.hub}
          initialView={view}
          initialTraining={params.view === "handover"}
          contactOptions={data.contactOptions}
          docSlots={data.docSlots}
          blacklist={data.blacklist}
          initialRef={ref}
          initialRc={params.rc === "1"}
          initialSite={data.site}
          sites={data.sites}
        />
      ) : (
        <div className="mx-auto max-w-xl py-6">
          <DataError
            title="โหลดข้อมูลผู้สมัครไม่สำเร็จ"
            envKey="MONGO_URI"
            message={error ?? "เชื่อมต่อฐานข้อมูลไม่สำเร็จ"}
          />
        </div>
      )}
    </div>
  );
}
