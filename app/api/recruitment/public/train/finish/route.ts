import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { readBody } from "@/app/api/recruitment/_lib";
import { finishDay } from "@/app/recruitment/_lib/trainee-checkin-store";
import { failTrain, sessionOf } from "../_lib";

/** `POST { lat, lng, acc }` — ฝึกเสร็จวันนี้ (แตะเดียว ไม่ถ่ายรูป) → ประเมินวันนี้ได้ */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    return ok(await finishDay(sessionOf(request), await readBody(request)));
  } catch (err) {
    return failTrain(err);
  }
}
