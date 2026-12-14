import { notFound } from "next/navigation";

import { CaseListView } from "@/components/desk/case-list-view";
import { CaseModal } from "@/components/desk/case-modal";
import { loadPageData } from "@/lib/page-data/fetch";

/**
 * เคสมาจาก NCAC API จึงเป็นหน้า dynamic — ไม่มี `generateStaticParams` อีกแล้ว
 * (prerender ไว้ล่วงหน้าจะได้ข้อมูลค้างตั้งแต่ตอน build)
 */
export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/desk/cases/[id]">) {
  const { id } = await props.params;
  const { hrCase } = await loadPageData("case", { id });
  return {
    title: hrCase ? `${hrCase.trackingNo} · ${hrCase.subject}` : "ไม่พบเคส",
  };
}

export default async function DeskCaseDetailPage(
  props: PageProps<"/desk/cases/[id]">,
) {
  const { id } = await props.params;
  /* master data ล้มแล้วเหลือดรอปดาวน์ว่าง ซึ่งดีกว่าเปิดคำร้องไม่ได้เลยทั้งหน้า —
     ข้อมูลคำร้องเป็นของสำคัญกว่า · หน้าจัดการ master ต่างหากที่ต้องเห็น error จริง */
  /* ข้อมูลมาจาก backend (ยิงครั้งเดียวกับ `generateMetadata`) — ดู `loadCase` ใน `lib/page-data/desk.ts` */
  const data = await loadPageData("case", { id });
  if (!data.hrCase) notFound();
  const { hrCase, approvers, complaintTypes, rootCauses } = data;

  return (
    <>
      {/* ตารางเคสยังอยู่ข้างหลัง — modal ลอยขึ้นมาทับ */}
      <CaseListView />
      <CaseModal
        hrCase={hrCase}
        approvers={approvers}
        /* กรองเหลือเฉพาะหน่วยงานที่ถือคำร้องนี้แล้วในตัวโหลด — ไม่ส่งรายการทั้งบริษัทข้ามไปให้ client กรองเอง */
        complaintTypes={complaintTypes}
        rootCauses={rootCauses}
      />
    </>
  );
}
