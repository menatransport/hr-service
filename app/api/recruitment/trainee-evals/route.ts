import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, unauthorized } from "@/app/api/recruitment/_lib";
import { listCheckins } from "@/app/recruitment/_lib/trainee-checkin-store";
import { listEvalMonth } from "@/app/recruitment/_lib/trainee-eval-store";

/**
 * `GET /api/recruitment/trainee-evals?month=YYYY-MM` — คำตอบแบบประเมินฝึกงานของเดือน (+ 7 วันก่อนต้นเดือน)
 * + การลงเวลาฝึกงานช่วงเดียวกัน (รูปเป็นลิงก์ `/api/media/…` ที่ต้องล็อกอิน) · ตารางสถานะฝึกงานโหลดคู่กับ
 * `trainee-board` · สิทธิ์เดียวกัน (ล็อกอิน)
 */

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (!(await editor())) return unauthorized();
    const month = await listEvalMonth(request.nextUrl.searchParams.get("month") ?? "");
    return ok({ ...month, checkins: await listCheckins(month.from, month.to) });
  } catch (err) {
    return failRecruitment(err);
  }
}
