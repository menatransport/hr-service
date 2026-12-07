import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { failRecruitment, hrActor, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import { deleteCheckin, rcCheckin } from "@/app/recruitment/_lib/trainee-checkin-store";

/**
 * RC จัดการการลงเวลา — `{id}` = `<requisitionId>:<YYYY-MM-DD>`
 * - `PUT { start: "HH:MM", end?: "HH:MM", note }` ลงแทน (วันที่ลืม) หรือแก้เวลาของแถวที่คนขับลงเอง · `end` ว่าง = ยังไม่เสร็จ (วันนี้)
 * - `DELETE` ลบทั้งแถว + เซลฟี่ ให้ลงใหม่ · คำตอบแบบประเมินไม่ถูกแตะ
 */

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: NextRequest, { params }: Ctx) {
  try {
    const actor = await hrActor();
    if (!actor) return unauthorized();
    return ok(await rcCheckin(decodeURIComponent((await params).id), await readBody(request), actor));
  } catch (err) {
    return failRecruitment(err);
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    if (!(await hrActor())) return unauthorized();
    await deleteCheckin(decodeURIComponent((await params).id));
    return ok({ ok: true });
  } catch (err) {
    return failRecruitment(err);
  }
}
