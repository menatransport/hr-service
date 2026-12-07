import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { clientMeta, readBody } from "@/app/api/recruitment/_lib";
import { submitTrainEval } from "@/app/recruitment/_lib/trainee-checkin-store";
import { failTrain, sessionOf } from "../_lib";

/**
 * `POST { date, answers, formVersion }` — ประเมินวันที่ลงเวลาแล้วและฝึกเสร็จแล้ว (ย้อนหลังได้ในช่วงฝึกนี้) ·
 * ส่งซ้ำ = แก้ · กติกาคำตอบ/ระดับธงเดิม (`saveEval()`)
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    return ok(await submitTrainEval(sessionOf(request), await readBody(request), clientMeta(request)));
  } catch (err) {
    return failTrain(err);
  }
}
