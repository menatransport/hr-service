import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { editor, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import { failRequisition } from "@/app/api/recruitment/requisitions/_lib";
import { deleteCustomPlant, updateCustomPlant } from "@/app/recruitment/_lib/requisitions/custom-plants-store";

/**
 * `PATCH  /api/recruitment/requisitions/plants/[id]` — แก้แพล้นท์ที่เพิ่มเอง `{ branch, customer, plant }`
 * `DELETE /api/recruitment/requisitions/plants/[id]` — ลบออกจากตัวเลือก
 * · คำขอที่บันทึกไปแล้วเก็บชื่อไว้กับตัว ไม่เปลี่ยนตาม
 */
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const who = await editor();
    if (!who) return unauthorized();
    return ok(await updateCustomPlant((await params).id, await readBody(request), who));
  } catch (err) {
    return failRequisition(err);
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  try {
    if (!(await editor())) return unauthorized();
    await deleteCustomPlant((await params).id);
    return ok({ deleted: true });
  } catch (err) {
    return failRequisition(err);
  }
}
