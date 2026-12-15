import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { failRecruitment, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import type { MySignature } from "@/app/recruitment/_lib/hr-signatures";
import {
  addStaffSignature,
  getStaffSignatures,
} from "@/app/recruitment/_lib/staff-signature-store";
import { me } from "./_me";

/**
 * ลายเซ็นของฉัน — ช่องเซ็นฝั่งเจ้าหน้าที่ในกล่องทำเอกสาร (8 พ.ย. 2569)
 * เก็บได้หลายแบบ ตั้งชื่อได้ มีแบบหลัก (15 ธ.ค. 2569)
 *
 * - `GET` ชื่อ/ตำแหน่งจาก session + ทุกแบบที่บันทึกไว้ (`items: []` = ยังไม่มี)
 * - `POST { image, label?, default? }` เพิ่มแบบใหม่ (data URL ภาพ ไม่เกิน `MAX_SIGNATURE_CHARS`)
 * - เปลี่ยนชื่อ/ตั้งหลัก/ลบรายแบบ → `my-signature/[id]`
 *
 * เจ้าของลายเซ็นมาจาก session เสมอ ไม่รับรหัสพนักงานจาก body
 */

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await me();
    if (!user) return unauthorized();
    return ok<MySignature>({ ...user, ...(await getStaffSignatures(user.employeeId)) });
  } catch (err) {
    return failRecruitment(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await me();
    if (!user) return unauthorized();
    const saved = await addStaffSignature(user.employeeId, user.name, await readBody(request));
    return ok<MySignature>({ ...user, ...saved });
  } catch (err) {
    return failRecruitment(err);
  }
}
