import { fail, ok } from "@/app/api/_lib/respond";
import { exitInterviewDenied } from "@/app/api/drivers/_lib/exit-guard";
import { getResignedDriverList } from "@/app/recruitment/_lib/drivers/registry";
import { getInterviewSummaries, getPreExitSummaries } from "@/app/recruitment/_lib/exit-interview/store";

/**
 * `GET /api/drivers/exit-interviews/summary` — สถานะ Exit Interview ต่อคน (ไม่มีคำตอบ) ของทุกคนที่พ้นสภาพแบบ `resign`
 * สำหรับคอลัมน์/ตัวกรอง/tile ในแท็บ “พ้นสภาพแล้ว” · ต่อท้ายด้วยคนที่ยังทำงานแต่สัมภาษณ์ไว้แล้ว (`exitDateISO: ""`)
 * ให้ปุ่มในแท็บ “ทำงาน” · สิทธิ์ `exit-interview` แบบ fail-closed
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const denied = await exitInterviewDenied();
    if (denied) return denied;
    const exits = (await getResignedDriverList())
      .filter((d) => d.resignation?.kind === "resign" && d.resignation.dateISO)
      .map((d) => ({ drivercode: d.drivercode, exitDateISO: d.resignation!.dateISO }));
    const rows = await getInterviewSummaries(exits);
    const seen = new Set(rows.map((r) => r.drivercode));
    const res = ok([...rows, ...(await getPreExitSummaries()).filter((r) => !seen.has(r.drivercode))]);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    return fail(err);
  }
}
