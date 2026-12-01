import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import { ackEval } from "@/app/recruitment/_lib/trainee-eval-store";

/**
 * `PATCH /api/recruitment/trainee-evals/{id}` `{ ack: { note } | null }` — “ติดตามแล้ว” ปิดธงของวันนั้น
 * (`null` = เปิดธงกลับ) · `id` = `<requisitionId>:<YYYY-MM-DD>`
 */

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const by = await editor();
    if (!by) return unauthorized();
    return ok(await ackEval(decodeURIComponent((await params).id), await readBody(request), by));
  } catch (err) {
    return failRecruitment(err);
  }
}
