import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { editor, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import { failRequisition } from "@/app/api/recruitment/requisitions/_lib";
import { createCustomPlant } from "@/app/recruitment/_lib/requisitions/custom-plants-store";

/** `POST /api/recruitment/requisitions/plants` — เพิ่มแพล้นท์เอง `{ branch, customer, plant }` (อ่านมากับ `/options`) */
export async function POST(request: NextRequest) {
  try {
    const who = await editor();
    if (!who) return unauthorized();
    return ok(await createCustomPlant(await readBody(request), who));
  } catch (err) {
    return failRequisition(err);
  }
}
