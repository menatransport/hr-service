import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { fail, forbidden, unauthorized } from "@/app/api/_lib/respond";
import { readSessionUser } from "@/lib/auth/session";
import { canAccessMenu } from "@/lib/menu-permissions";
import { findModule } from "@/lib/modules";
import { PAGE_LOADERS, type PageName } from "@/lib/page-data/loaders";

/**
 * `GET /api/page-data/[page]?…` — ข้อมูลทั้งชุดของหน้าหนัก (ผู้สมัคร · ติดตามพนักงานใหม่ · ทะเบียน พจส. ·
 * แดชบอร์ด · ห้องเช่า) ให้หน้าบน Vercel ดึงจาก mena-backend-services แทนการอ่าน DB เอง (14 ธ.ค. 2569)
 * · ดู `lib/page-data/fetch.ts`
 *
 * ต้องล็อกอิน + เมนูของหน้านั้นไม่ถูกซ่อน (ด่านเดียวกับ `MenuGuard` — หน้าเปิดไม่ได้ ข้อมูลก็ไม่ส่ง)
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, ctx: { params: Promise<{ page: string }> }) {
  const { page } = await ctx.params;
  const entry = Object.hasOwn(PAGE_LOADERS, page) ? PAGE_LOADERS[page as PageName] : null;
  if (!entry) return NextResponse.json({ error: `ไม่รู้จักหน้า “${page}”` }, { status: 404 });

  try {
    if (!(await readSessionUser())) return unauthorized("หมดเวลาการเข้าสู่ระบบ — กรุณาเข้าสู่ระบบใหม่อีกครั้ง");
    const menu = findModule(entry.path);
    if (menu && !(await canAccessMenu(menu.child?.id ?? menu.item.id))) {
      return forbidden("ฝ่าย/แผนกของคุณยังไม่ได้รับสิทธิ์เมนูนี้");
    }
    const res = NextResponse.json(await entry.load(request.nextUrl.searchParams));
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    return fail(err);
  }
}
