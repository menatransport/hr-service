import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { failRecruitment, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import type { MySignature } from "@/app/recruitment/_lib/hr-signatures";
import {
  deleteStaffSignature,
  updateStaffSignature,
} from "@/app/recruitment/_lib/staff-signature-store";
import { me } from "../_me";

/**
 * ลายเซ็นของฉันรายแบบ (15 ธ.ค. 2569)
 *
 * - `PATCH { label?, default? }` เปลี่ยนชื่อ / ตั้งเป็นแบบหลัก
 * - `DELETE` ลบแบบนี้ — ลบแบบหลัก แบบถัดไปขึ้นเป็นหลัก · เอกสารที่เซ็นไปแล้วไม่เปลี่ยน
 */

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const user = await me();
    if (!user) return unauthorized();
    const saved = await updateStaffSignature(
      user.employeeId,
      user.name,
      (await params).id,
      await readBody(request),
    );
    return ok<MySignature>({ ...user, ...saved });
  } catch (err) {
    return failRecruitment(err);
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    const user = await me();
    if (!user) return unauthorized();
    const saved = await deleteStaffSignature(user.employeeId, user.name, (await params).id);
    return ok<MySignature>({ ...user, ...saved });
  } catch (err) {
    return failRecruitment(err);
  }
}
