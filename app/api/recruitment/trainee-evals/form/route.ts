import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, unauthorized } from "@/app/api/recruitment/_lib";
import { getFormState } from "@/app/recruitment/_lib/trainee-eval-form-store";

/** `GET /api/recruitment/trainee-evals/form` — ชุดคำถามที่ใช้อยู่ + ร่าง (ถ้ามี) + ประวัติเวอร์ชัน */

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!(await editor())) return unauthorized();
    return ok(await getFormState());
  } catch (err) {
    return failRecruitment(err);
  }
}
