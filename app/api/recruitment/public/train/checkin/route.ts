import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { clientMeta } from "@/app/api/recruitment/_lib";
import { checkIn } from "@/app/recruitment/_lib/trainee-checkin-store";
import { failTrain, sessionOf } from "../_lib";

/**
 * `POST` multipart `{ photo, lat, lng, acc }` — เริ่มฝึกวันนี้: เซลฟี่ (S3 private) + GPS · วันละครั้ง · เวลาใช้ของ server
 */

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData().catch(() => null);
    return ok(await checkIn(sessionOf(request), form, clientMeta(request)));
  } catch (err) {
    return failTrain(err);
  }
}
