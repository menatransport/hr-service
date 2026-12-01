import { NextResponse, type NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { clientMeta, failRecruitment, readBody } from "@/app/api/recruitment/_lib";
import { loadEvalPortal, submitEval } from "@/app/recruitment/_lib/trainee-eval-store";

/**
 * แบบประเมินฝึกงานรายวันของคนขับ (หน้า `/recruitment/eval/{token}`) — กติกาที่ `trainee-eval.ts`
 *
 * เปิดสาธารณะ — ด่านคือ token สุ่ม 256 บิต ที่ยังไม่ถูกยกเลิก และคนนั้นยังอยู่ขั้นฝึกงาน
 * - `GET` ชื่อ ตำแหน่ง แพล้นท์ ครูฝึก วันที่ฝึก + ชุดคำถาม + คำตอบที่ส่งไว้ของวันนี้/เมื่อวาน · ใช้ไม่ได้ = 404 ข้อความเดียว
 * - `POST { date, answers, formVersion }` บันทึกวันละหนึ่งใบ (ส่งซ้ำ = แก้) · `date` ได้แค่วันนี้/เมื่อวาน · 20 ครั้ง/ชม./token
 */

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

export async function GET(_request: NextRequest, { params }: Ctx) {
  try {
    const data = await loadEvalPortal((await params).token);
    if (!data) return NextResponse.json({ error: "ลิงก์นี้ใช้ไม่ได้แล้ว" }, { status: 404 });
    return ok(data);
  } catch (err) {
    return failRecruitment(err);
  }
}

export async function POST(request: NextRequest, { params }: Ctx) {
  try {
    return ok(await submitEval((await params).token, await readBody(request), clientMeta(request)));
  } catch (err) {
    return failRecruitment(err);
  }
}
