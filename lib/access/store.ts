import "server-only";

import { cache } from "react";

import { readSessionUser } from "../auth/session";
import { hrCol } from "../db";
import { positionLevel } from "../ncac/adapt";
import { listUsers } from "../ncac/client";
import {
  AccessError,
  allows,
  applyChanges,
  bandOf,
  keyChain,
  type Band,
  type GrantChange,
  type Grants,
  type Subject,
} from "./model";
import { divisionOfDepartment } from "./org";
import type { Level } from "./pages";

/**
 * กำหนดสิทธิ์รายหน้า — ชั้นข้อมูล (ฝั่งเซิร์ฟเวอร์เท่านั้น) · กฎอยู่ใน `model.ts`
 *
 * `access_grants` มี **เอกสารเดียว** `_id: "current"` — บันทึกหลายหน่วยพร้อมกันจึงสำเร็จหรือล้มทั้งชุด
 * และ `version` กันสองคนบันทึกทับกัน · **ยังไม่มีเอกสารนี้ = ระบบใช้กฎเดิม** `menu_permissions`
 * จึง deploy ก่อนย้ายข้อมูลได้ และย้อนกลับได้ด้วยการลบเอกสารนี้
 */

export const GRANTS_ID = "current";

export interface GrantsDoc {
  _id: string;
  version: number;
  grants: Grants;
  updatedAt: string;
  updatedBy: string;
}

export interface AccessLogEntry {
  at: string;
  by: string;
  byName: string;
  changes: { key: string; page: string; before: Level | null; after: Level | null }[];
}

/* ---------------------------------------------------------------------- อ่าน */

/** อ่านสด · `null` = ยังไม่ได้ย้ายเข้าระบบนี้ */
export async function readGrants(): Promise<GrantsDoc | null> {
  return (await hrCol<GrantsDoc>("accessGrants")).findOne({ _id: GRANTS_ID });
}

/** อ่านครั้งเดียวต่อคำขอ */
const getGrants = cache(readGrants);

export async function subjectOf(user: {
  employeeId: string;
  departmentId: number | null;
  positionLevel: string | null;
}): Promise<Subject> {
  const divisionId = user.departmentId === null ? null : ((await divisionOfDepartment()).get(user.departmentId) ?? null);
  return {
    employeeId: user.employeeId,
    departmentId: user.departmentId,
    divisionId,
    band: bandOf(positionLevel(user.positionLevel)),
  };
}

/**
 * สิทธิ์ของผู้ใช้ที่ล็อกอินอยู่ (cache ต่อคำขอ) — `null` = ไม่ล็อกอิน · `"legacy"` = ยังใช้กฎเดิม
 * **โยน error เมื่ออ่านไม่ได้** ให้ผู้เรียกเลือกเองว่าจะเปิดหรือปิด (ดู `lib/menu-permissions.ts`)
 */
export const getMyAccess = cache(async (): Promise<{ grants: Grants; chain: string[] } | "legacy" | null> => {
  const user = await readSessionUser();
  if (!user) return null;
  const doc = await getGrants();
  if (!doc) return "legacy";
  return { grants: doc.grants, chain: keyChain(await subjectOf(user)) };
});

export interface PersonRow {
  employeeId: string;
  name: string;
  position: string;
  departmentId: number | null;
  band: Band;
}

/** พนักงานที่ยังไม่ลาออก — ลาออก = `Inactive` ชัด ๆ เท่านั้น (สถานะว่าง/แปลกยังนับว่าทำงานอยู่) */
export async function listPeople(): Promise<PersonRow[]> {
  return (await listUsers())
    .filter((u) => (u.employee_status ?? "").trim().toLowerCase() !== "inactive")
    .map((u) => ({
      employeeId: String(u.employee_id),
      name: `${u.firstname ?? ""} ${u.lastname ?? ""}`.trim() || String(u.employee_id),
      position: u.position ?? "",
      departmentId: u.department_id ?? null,
      band: bandOf(positionLevel(u.position_level ?? null)),
    }));
}

export async function listAccessLog(limit = 200): Promise<AccessLogEntry[]> {
  const col = await hrCol<AccessLogEntry>("accessLog");
  return (await col
    .find({}, { projection: { _id: 0 } })
    .sort({ at: -1 })
    .limit(limit)
    .toArray()) as AccessLogEntry[];
}

/* ---------------------------------------------------------------------- บันทึก */

/** หน่วย/คนที่กำลังจะตั้งค่าต้องมีจริงใน NCAC — คืนค่า (`null`) ทำได้เสมอ ใช้เก็บกวาดของเก่า */
async function assertTargetsExist(changes: GrantChange[]) {
  const keys = [...new Set(changes.filter((c) => c.level !== null).map((c) => c.key.split("|")[0]))];
  const ids = (kind: string) => keys.filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1));
  const [depts, divs, emps] = [ids("dept"), ids("div"), ids("emp")];
  if (depts.length || divs.length) {
    const map = await divisionOfDepartment();
    const known = new Set([...map.values()].map(String));
    if (depts.some((id) => !map.has(Number(id)))) throw new AccessError("ไม่พบแผนกนี้ใน NCAC");
    if (divs.some((id) => !known.has(id))) throw new AccessError("ไม่พบฝ่ายนี้ใน NCAC");
  }
  if (emps.length) {
    const people = new Set((await listPeople()).map((p) => p.employeeId));
    if (emps.some((id) => !people.has(id))) throw new AccessError("ไม่พบพนักงานรหัสนี้ หรือพ้นสภาพแล้ว");
  }
}

/**
 * บันทึกทั้งชุดในครั้งเดียว — ผู้บันทึกต้อง “จัดการ” หน้ากำหนดสิทธิ์ได้ทั้งก่อนและหลังบันทึก
 * (จึงเหลือคนที่กลับมาแก้ได้อย่างน้อยหนึ่งคนเสมอ) · `version` ไม่ตรง = มีคนบันทึกไปก่อน → 409
 */
export async function saveGrants(input: { version?: unknown; changes?: unknown }): Promise<GrantsDoc> {
  const user = await readSessionUser();
  if (!user) throw new AccessError("กรุณาเข้าสู่ระบบก่อน", 401);
  const doc = await readGrants();
  if (!doc) throw new AccessError("ยังไม่ได้ย้ายสิทธิ์เข้าระบบใหม่", 409);
  const chain = keyChain(await subjectOf(user));
  if (!allows(doc.grants, chain, "permissions:manage")) throw new AccessError("คุณไม่มีสิทธิ์แก้การตั้งค่านี้", 403);
  if (input.version !== doc.version) throw new AccessError("มีคนบันทึกสิทธิ์ไปก่อนแล้ว — โหลดหน้าใหม่แล้วแก้อีกครั้ง", 409);

  const { next, changes } = applyChanges(doc.grants, input.changes);
  await assertTargetsExist(changes);
  if (!allows(next, chain, "permissions:manage")) {
    throw new AccessError("บันทึกไม่ได้ — คุณจะเสียสิทธิ์จัดการหน้ากำหนดสิทธิ์ แล้วกลับมาแก้ไม่ได้");
  }

  const saved: GrantsDoc = {
    _id: GRANTS_ID,
    version: doc.version + 1,
    grants: next,
    updatedAt: new Date().toISOString(),
    updatedBy: user.employeeId,
  };
  const res = await (await hrCol<GrantsDoc>("accessGrants")).replaceOne({ _id: GRANTS_ID, version: doc.version }, saved);
  if (!res.matchedCount) throw new AccessError("มีคนบันทึกสิทธิ์ไปก่อนแล้ว — โหลดหน้าใหม่แล้วแก้อีกครั้ง", 409);

  /* ช่องเดียวกันส่งมาซ้ำ = นับครั้งเดียว · ค่าไม่เปลี่ยน = ไม่ลงประวัติ */
  const cells = [...new Map(changes.map((c) => [`${c.key} ${c.page}`, c])).values()];
  const logged = cells
    .map(({ key, page }) => ({ key, page, before: doc.grants[key]?.[page] ?? null, after: next[key]?.[page] ?? null }))
    .filter((c) => c.before !== c.after);
  if (logged.length) {
    await (await hrCol<AccessLogEntry>("accessLog"))
      .insertOne({ at: saved.updatedAt, by: user.employeeId, byName: user.name, changes: logged })
      .catch((err) => console.warn("[access] เขียนประวัติไม่สำเร็จ —", err));
  }
  return saved;
}
