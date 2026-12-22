import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";

import { leafMenus } from "../menu-access";
import { ACCESS_PAGES, PAGE_BY_ID, pageOf } from "./pages";

/** `app/desk/(module)/cases/[id]/page.tsx` → `/desk/cases/x` */
function routes(dir: string): string[] {
  return readdirSync(path.join(process.cwd(), "app", dir), { recursive: true, encoding: "utf8" })
    .map((f) => f.split(path.sep))
    .filter((f) => f.at(-1) === "page.tsx" && !f.some((s) => s.startsWith("_")))
    .map((f) => `/${[dir, ...f.slice(0, -1)].join("/")}`.replace(/\/\([^)]+\)/g, "").replace(/\[+[^\]]+\]+/g, "x"));
}

test("ทุกหน้าหลังล็อกอินอยู่ในทะเบียนสิทธิ์", () => {
  const all = ["desk", "recruitment/admin", "payroll"].flatMap(routes);
  assert.ok(all.length > 25);
  /* หน้านี้ redirect อย่างเดียว */
  assert.deepEqual(all.filter((r) => !pageOf(r)), ["/recruitment/admin/settings"]);
});

test("เมนูทุกตัวใน modules.ts ชี้ไปหน้าเดียวกันในทะเบียน", () => {
  for (const m of leafMenus().filter((x) => !x.action)) assert.equal(pageOf(m.item.href)?.id, m.id, m.id);
});

test("id ไม่ซ้ำ · หน้าแม่มีจริง · ระดับเรียงและเริ่มที่ 0", () => {
  assert.equal(PAGE_BY_ID.size, ACCESS_PAGES.length);
  for (const p of ACCESS_PAGES) {
    assert.equal(p.ok[0], 0);
    assert.deepEqual([...p.ok].sort(), p.ok);
    if (p.parent) assert.ok(PAGE_BY_ID.has(p.parent));
  }
});

test("path เจาะจงกว่าชนะ และหน้ารวมไม่กินหน้าลูก", () => {
  assert.equal(pageOf("/recruitment/admin")?.id, "recruitment-home");
  assert.equal(pageOf("/recruitment/admin/unknown"), undefined);
  assert.equal(pageOf("/payroll/summary")?.id, "payroll-overview");
  assert.equal(pageOf("/payroll/intake")?.id, "payroll-intake");
  assert.equal(pageOf("/desk/cases-other"), undefined);
});
