import { redirect } from "next/navigation";

import { evalLinkTarget } from "@/app/recruitment/_lib/trainee-eval-store";

/**
 * ลิงก์แบบประเมินรายคนเดิม (1–7 ธ.ค. 2569) — เด้งไปหน้าลิงก์เดียว `/recruitment/train` โดยเลือกชื่อไว้ให้
 * (ยังต้องยืนยันวันเกิด) · ลิงก์ผิด/ถูกยกเลิก = หน้าเลือกชื่อเปล่า
 */

export const dynamic = "force-dynamic";

export default async function EvalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const requisitionId = await evalLinkTarget(token).catch(() => null);
  redirect(requisitionId ? `/recruitment/train?p=${requisitionId}` : "/recruitment/train");
}
