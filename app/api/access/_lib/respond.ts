import { NextResponse } from "next/server";

import { fail, forbidden, unauthorized } from "@/app/api/_lib/respond";
import { AccessError } from "@/lib/access/model";
import { readSessionUser } from "@/lib/auth/session";
import { canAccessMenuStrict } from "@/lib/menu-permissions";

/** `AccessError` → สถานะของมันเอง · อื่น ๆ → `fail()` */
export function failAccess(err: unknown) {
  if (err instanceof AccessError) return NextResponse.json({ error: err.message }, { status: err.status });
  return fail(err);
}

/**
 * เส้น `GET` ของกำหนดสิทธิ์ — ต้องล็อกอินและเห็นเมนู “กำหนดสิทธิ์” (ระดับดูขึ้นไป)
 * **fail-closed** — ข้อมูลมีรายชื่อพนักงานทั้งบริษัท + ประวัติ อ่านสิทธิ์ไม่ได้ = ปฏิเสธ
 * `proxy.ts` ไม่กั้น `GET` จึงเช็กเองที่นี่ · คืน `null` = ผ่าน
 */
export async function readDenied() {
  if (!(await readSessionUser())) return unauthorized("กรุณาเข้าสู่ระบบก่อน");
  if (!(await canAccessMenuStrict("permissions"))) return forbidden("ไม่มีสิทธิ์ดูการตั้งค่าสิทธิ์");
  return null;
}
