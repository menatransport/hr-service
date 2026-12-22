import { ok } from "@/app/api/_lib/respond";
import { listAccessLog } from "@/lib/access/store";

import { failAccess, readDenied } from "../_lib/respond";

/** `GET /api/access/log` — ประวัติการเปลี่ยนสิทธิ์ 200 รายการล่าสุด ใหม่สุดก่อน */
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await readDenied();
  if (denied) return denied;
  try {
    return ok(await listAccessLog());
  } catch (err) {
    return failAccess(err);
  }
}
