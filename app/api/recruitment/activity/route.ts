import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, unauthorized } from "@/app/api/recruitment/_lib";
import { listActivity } from "@/app/recruitment/_lib/activity-feed";

/**
 * `GET /api/recruitment/activity` — กิจกรรมเมื่อวาน + วันนี้ ของหน้าผู้สมัคร (ใบใหม่ · เปลี่ยนสถานะ · ฝึกงาน)
 * ใหม่ → เก่า · กระดิ่งบนแถบบนดึงซ้ำทุก 30 วินาที (`activity-bell.tsx`) · ดู `activity-feed.ts`
 */

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!(await editor())) return unauthorized();
    const res = ok({ items: await listActivity() });
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    return failRecruitment(err);
  }
}
