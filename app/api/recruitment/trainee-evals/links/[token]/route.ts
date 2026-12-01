import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, unauthorized } from "@/app/api/recruitment/_lib";
import { revokeEvalLink } from "@/app/recruitment/_lib/trainee-eval-store";

/** `DELETE /api/recruitment/trainee-evals/links/{token}` — ยกเลิกลิงก์ (คำตอบที่ส่งมาแล้วยังอยู่) */

export const dynamic = "force-dynamic";

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const by = await editor();
    if (!by) return unauthorized();
    await revokeEvalLink((await params).token, by);
    return ok({ revoked: true });
  } catch (err) {
    return failRecruitment(err);
  }
}
