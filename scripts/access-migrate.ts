import { RESIGNED_PHONE_EXPORT_EMAILS } from "@/lib/auth/resigned-phone-export";
import { compareLegacy, grantsFromLegacy } from "@/lib/access/legacy";
import { bandOf, type Grants } from "@/lib/access/model";
import type { AccessLogEntry, GrantsDoc } from "@/lib/access/store";
import { hrCol } from "@/lib/db";
import type { MenuScopes, Visibility } from "@/lib/menu-access";
import { positionLevel } from "@/lib/ncac/adapt";
import { listDepartments, listUsers } from "@/lib/ncac/client";

/**
 * ย้ายสิทธิ์เมนูเดิม (`menu_permissions`) เข้ากำหนดสิทธิ์รายหน้า (`access_grants`)
 *
 *   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/access-migrate.ts           # อ่านอย่างเดียว
 *   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/access-migrate.ts --apply   # เขียนจริง
 *
 * เทียบสิทธิ์รายคนของพนักงาน Active ทุกคนก่อนเสมอ — ต่างแม้แต่หน้าเดียว = ไม่เขียน
 * ของเดิมไม่ถูกแตะ · ย้อนกลับ = ลบเอกสาร `_id: "current"` ใน `access_grants`
 */

async function main() {
  const apply = process.argv.includes("--apply");
  const [docs, departments, users] = await Promise.all([
    hrCol<{ kind: string; refId: number | null; menus?: Visibility }>("menuPermissions").then((c) => c.find({}).toArray()),
    listDepartments(),
    listUsers(),
  ]);
  const scopes: MenuScopes = { base: {}, divisions: {}, departments: {} };
  for (const d of docs) {
    if (d.kind === "base") scopes.base = d.menus ?? {};
    else if (d.refId != null) (d.kind === "division" ? scopes.divisions : scopes.departments)[String(d.refId)] = d.menus ?? {};
  }
  const divisionOf = new Map(departments.map((d) => [d.department_id, d.division_id ?? null]));
  const grants: Grants = grantsFromLegacy(scopes, divisionOf);
  const active = users.filter((u) => (u.employee_status ?? "").trim().toLowerCase() !== "inactive");

  /* เทียบก่อนเติมสิทธิ์เฉพาะคน — สองอีเมลนี้ได้เบอร์จากรายชื่อในโค้ดอยู่แล้ว ไม่ได้อยู่ในกฎเดิม */
  let [lost, gained] = [0, 0];
  for (const u of active) {
    const departmentId = u.department_id ?? null;
    const diff = compareLegacy(scopes, grants, {
      employeeId: String(u.employee_id),
      departmentId,
      divisionId: departmentId === null ? null : (divisionOf.get(departmentId) ?? null),
      band: bandOf(positionLevel(u.position_level ?? null)),
    });
    for (const d of diff) {
      if (d.after < d.before) lost++;
      else gained++;
      console.log(`  ต่าง: แผนก ${departmentId} · ${d.page} ${d.before} → ${d.after}`);
    }
  }

  const names = new Set(RESIGNED_PHONE_EXPORT_EMAILS.flatMap((e) => [e, e.split("@")[0]]));
  const phone = active.filter((u) => names.has((u.username ?? "").trim().toLowerCase()));
  for (const u of phone) grants[`emp:${u.employee_id}`] = { "resigned-phone": 1 };

  const values = Object.values(grants).reduce((n, row) => n + Object.keys(row).length, 0);
  console.log(`พนักงาน ${active.length} คน · เสียสิทธิ์ ${lost} · ได้เพิ่ม ${gained}`);
  console.log(`หน่วยที่ตั้งค่า ${Object.keys(grants).length} · ค่า ${values} · เบอร์คนพ้นสภาพเฉพาะคน ${phone.length}/${RESIGNED_PHONE_EXPORT_EMAILS.length}`);
  if (lost || gained || phone.length !== RESIGNED_PHONE_EXPORT_EMAILS.length) {
    console.error("สิทธิ์ไม่เท่าเดิม — ไม่เขียนอะไร");
    return 1;
  }
  if (!apply) {
    console.log("ดูอย่างเดียว ยังไม่ได้เขียน — เติม --apply เพื่อเขียนจริง");
    return 0;
  }

  const at = new Date().toISOString();
  /* `insertOne` ล้มเองถ้ามีเอกสารอยู่แล้ว — รันซ้ำจึงไม่ทับสิ่งที่แก้จากหน้าจอ */
  await (await hrCol<GrantsDoc>("accessGrants")).insertOne({ _id: "current", version: 1, grants, updatedAt: at, updatedBy: "migration" });
  await (await hrCol<AccessLogEntry>("accessLog")).insertOne({
    at,
    by: "migration",
    byName: "ย้ายจากสิทธิ์เดิม",
    changes: Object.entries(grants).flatMap(([key, row]) =>
      Object.entries(row).map(([page, after]) => ({ key, page, before: null, after })),
    ),
  });
  console.log("เขียนแล้ว");
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
