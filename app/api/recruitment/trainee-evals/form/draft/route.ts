import type { NextRequest } from "next/server";

import { ok } from "@/app/api/_lib/respond";
import { editor, failRecruitment, readBody, unauthorized } from "@/app/api/recruitment/_lib";
import { discardDraft, saveDraft } from "@/app/recruitment/_lib/trainee-eval-form-store";

/**
 * ร่างชุดคำถาม — คนที่กำลังกรอกไม่เห็นจนกว่าจะเผยแพร่
 * - `PUT { questions }` บันทึกร่าง (ยังไม่มี = สร้างที่เลขถัดไป) · key/id เดิมห้ามหาย ชนิดคำถามเดิมห้ามเปลี่ยน
 * - `DELETE` ทิ้งร่าง
 */

export const dynamic = "force-dynamic";

export async function PUT(request: NextRequest) {
  try {
    const by = await editor();
    if (!by) return unauthorized();
    return ok(await saveDraft(await readBody(request), by));
  } catch (err) {
    return failRecruitment(err);
  }
}

export async function DELETE() {
  try {
    if (!(await editor())) return unauthorized();
    return ok(await discardDraft());
  } catch (err) {
    return failRecruitment(err);
  }
}
