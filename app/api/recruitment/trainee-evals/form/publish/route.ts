import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, unauthorized } from "@/app/api/recruitment/_lib";
import { publishDraft } from "@/app/recruitment/_lib/trainee-eval-form-store";

/** `POST /api/recruitment/trainee-evals/form/publish` — เผยแพร่ร่างเป็นเวอร์ชันใหม่ (ลิงก์ทุกอันใช้ทันที) */

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const by = await editor();
    if (!by) return unauthorized();
    return ok(await publishDraft(by));
  } catch (err) {
    return failRecruitment(err);
  }
}
