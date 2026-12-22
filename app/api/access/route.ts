import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { loadAccessOverview } from "@/lib/access/overview";
import { saveGrants } from "@/lib/access/store";

import { failAccess, readDenied } from "./_lib/respond";

/**
 * `GET /api/access` — ทุกอย่างที่หน้า `/desk/permissions` ใช้ (`AccessOverview`)
 * `PUT /api/access` — `{ version, changes: [{ key, page, level | null }] }` บันทึกทั้งชุดในครั้งเดียว
 *   → `{ version, grants }` · `version` เก่า = 409 · ต้อง “จัดการ” หน้ากำหนดสิทธิ์ได้ (`saveGrants()` เช็กเอง)
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await readDenied();
  if (denied) return denied;
  try {
    return ok(await loadAccessOverview());
  } catch (err) {
    return failAccess(err);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const { version, grants } = await saveGrants(body ?? {});
    return ok({ version, grants });
  } catch (err) {
    return failAccess(err);
  }
}
