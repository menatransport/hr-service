import { redirect } from "next/navigation";

import { loadPageData } from "@/lib/page-data/fetch";

/**
 * ลิงก์แบบประเมินรายคนเดิม (1–7 ธ.ค. 2569) — เด้งไปหน้าลิงก์เดียว `/recruitment/train` โดยเลือกชื่อไว้ให้
 * (ยังต้องยืนยันวันเกิด) · ลิงก์ผิด/ถูกยกเลิก = หน้าเลือกชื่อเปล่า
 */

export const dynamic = "force-dynamic";

export default async function EvalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const requisitionId = await loadPageData("eval-link", { token }).then((d) => d.target, () => null);
  redirect(requisitionId ? `/recruitment/train?p=${requisitionId}` : "/recruitment/train");
}
