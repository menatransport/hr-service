import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { clientMeta, failRecruitment, readBody } from "@/app/api/recruitment/_lib";
import { endSession, startSession } from "@/app/recruitment/_lib/trainee-checkin-store";
import { sessionOf } from "../_lib";

/**
 * `POST { id, birthDate: "YYYY-MM-DD" }` → `{ session }` — ยืนยันวันเกิดกับใบสมัคร แล้วเครื่องนี้จำไว้ ·
 * ผิด 5 ครั้ง/15 นาที/คน = ล็อก · `DELETE` (header `x-train-session`) = “ไม่ใช่ฉัน”
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    return ok(await startSession(await readBody(request), clientMeta(request)));
  } catch (err) {
    return failRecruitment(err);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await endSession(sessionOf(request) ?? "");
    return ok({ ok: true });
  } catch (err) {
    return failRecruitment(err);
  }
}
