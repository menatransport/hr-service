import { ok } from "@/app/api/_lib/respond";
import { failRecruitment } from "@/app/api/recruitment/_lib";
import { listTrainPeople } from "@/app/recruitment/_lib/trainee-checkin-store";

/**
 * `GET /api/recruitment/public/train` — รายชื่อคนที่อยู่ขั้นฝึกงาน (ชื่อ ชื่อเล่น แพล้นท์) ให้คนขับเลือกชื่อตัวเอง
 * · ไม่มีเบอร์/รหัส/วันเกิด · brief `app/recruitment/_docs/2026-12-07-trainee-checkin-eval.md`
 */

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok({ people: await listTrainPeople() });
  } catch (err) {
    return failRecruitment(err);
  }
}
