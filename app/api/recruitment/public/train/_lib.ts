import { NextResponse, type NextRequest } from "next/server";

import { failRecruitment } from "@/app/api/recruitment/_lib";
import { SessionGone } from "@/app/recruitment/_lib/trainee-checkin-store";
import { SESSION_HEADER } from "@/app/recruitment/_lib/trainee-checkin";

/**
 * ของกลางของ `/api/recruitment/public/train/**` — หน้าลงเวลาฝึกงาน (`/recruitment/train`) ไม่ต้องล็อกอิน
 * ด่านคือ session token ใน header `x-train-session` (ได้มาหลังยืนยันวันเกิด) · หมดอายุ/พ้นขั้นฝึกงาน = 401
 */

export const sessionOf = (request: NextRequest) => request.headers.get(SESSION_HEADER);

export function failTrain(err: unknown) {
  if (err instanceof SessionGone) {
    return NextResponse.json({ error: "ต้องเลือกชื่ออีกครั้ง" }, { status: 401 });
  }
  return failRecruitment(err);
}
