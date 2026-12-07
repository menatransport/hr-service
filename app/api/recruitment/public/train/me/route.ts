import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { loadTrainPortal } from "@/app/recruitment/_lib/trainee-checkin-store";
import { failTrain, sessionOf } from "../_lib";

/** `GET` — ข้อมูลหน้าหลักของคนขับ: ชื่อ ฝึกวันที่ ครูฝึก · วันที่ลงเวลาแล้ว + ประเมินแล้วหรือยัง · ชุดคำถาม */

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    return ok(await loadTrainPortal(sessionOf(request)));
  } catch (err) {
    return failTrain(err);
  }
}
