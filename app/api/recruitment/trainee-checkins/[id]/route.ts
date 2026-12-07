import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { failRecruitment, hrActor, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import { deleteRcCheckin, rcCheckin } from "@/app/recruitment/_lib/trainee-checkin-store";

/**
 * RC ลงเวลาแทนคนขับ (วันที่ลืม) — `{id}` = `<requisitionId>:<YYYY-MM-DD>`
 * - `PUT { start: "HH:MM", end: "HH:MM", note }` → แถวลงเวลา (`source: "rc"`, ไม่มีรูป/GPS)
 * - `DELETE` ลบได้เฉพาะแถวที่ RC ลงเอง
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
    await deleteRcCheckin(decodeURIComponent((await params).id));
    return ok({ ok: true });
  } catch (err) {
    return failRecruitment(err);
  }
}
