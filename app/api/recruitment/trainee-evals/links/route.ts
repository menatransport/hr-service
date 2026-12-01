import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { failRecruitment, hrActor, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import { ensureEvalLinks } from "@/app/recruitment/_lib/trainee-eval-store";

/**
 * `POST /api/recruitment/trainee-evals/links` `{ requisitionIds }` — ออกลิงก์แบบประเมินรายคน
 * · มีลิงก์ที่ใช้ได้อยู่แล้ว = คืนอันเดิม · คนที่ไม่ได้อยู่ขั้นฝึกงานถูกข้าม (`skipped` = ชื่อ)
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const actor = await hrActor();
    if (!actor) return unauthorized();
    return ok(await ensureEvalLinks(await readBody(request), actor));
  } catch (err) {
    return failRecruitment(err);
  }
}
