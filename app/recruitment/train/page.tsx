import type { Metadata } from "next";

import { TrainPortal } from "@/app/recruitment/_components/train-portal";

/**
 * ลงเวลาฝึกงาน + ประเมินรายวัน — **ลิงก์เดียวทั้งบริษัท ไม่ต้องเข้าสู่ระบบ** (`proxy.ts` กันเฉพาะ `/recruitment/admin`)
 * · `?p=<requisitionId>` = เลือกชื่อไว้ให้ (ลิงก์รายคนเดิมเด้งมา) · brief `app/recruitment/_docs/2026-12-07-trainee-checkin-eval.md`
 */

export const metadata: Metadata = {
  title: "ลงเวลาฝึกงาน",
  robots: { index: false, follow: false },
};

export default async function TrainPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  return <TrainPortal preselect={typeof p === "string" ? p : ""} />;
}
