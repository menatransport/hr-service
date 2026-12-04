import { fail, ok } from "@/app/api/_lib/respond";
import { exitInterviewDenied } from "@/app/api/drivers/_lib/exit-guard";
import { syncExitDataLog } from "@/app/recruitment/_lib/exit-interview/sheet-sync";

/**
 * `POST /api/drivers/exit-interviews/sheet-sync` — ดึงชีต DataLog (Google Sheet ของ HR ส่วนกลาง) มาเสริม Exit Interview
 * แท็บพ้นสภาพของทะเบียนเรียกทุกครั้งที่เปิด (ภายใน 3 นาทีได้ผลรอบก่อน) · `?force=1` = อ่านใหม่ทันที
 * สิทธิ์ `exit-interview` แบบ fail-closed · กติกาผสมข้อมูลอยู่ที่ `sheet-sync.ts`
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const denied = await exitInterviewDenied();
    if (denied) return denied;
    const force = new URL(req.url).searchParams.get("force") === "1";
    const res = ok(await syncExitDataLog(force));
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    return fail(err);
  }
}
