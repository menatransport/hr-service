import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, unauthorized } from "@/app/api/recruitment/_lib";
import { listEvalMonth } from "@/app/recruitment/_lib/trainee-eval-store";

/**
 * `GET /api/recruitment/trainee-evals?month=YYYY-MM` — คำตอบแบบประเมินฝึกงานของเดือน (+ 7 วันก่อนต้นเดือน)
 * + ลิงก์ที่ใช้ได้ทั้งหมด · ตารางสถานะฝึกงานโหลดคู่กับ `trainee-board` · สิทธิ์เดียวกัน (ล็อกอิน)
 */

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (!(await editor())) return unauthorized();
    return ok(await listEvalMonth(request.nextUrl.searchParams.get("month") ?? ""));
  } catch (err) {
    return failRecruitment(err);
  }
}
