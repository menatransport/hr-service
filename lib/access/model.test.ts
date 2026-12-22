import { test } from "node:test";
import assert from "node:assert/strict";

import { EMPTY_SCOPES, type MenuScopes } from "../menu-access";
import { compareLegacy, grantsFromLegacy, legacyAllows } from "./legacy";
import { AccessError, allows, applyChanges, bandOf, effectiveLevel, hiddenIds, isStrictId, keyChain, withGrant, type Grants, type Subject } from "./model";

const who = (over: Partial<Subject> = {}): Subject => ({ employeeId: "E1", departmentId: 22, divisionId: 28, band: 2, ...over });

test("ลำดับตัดสิน: คน → แผนก|ช่วง → แผนก → ฝ่าย|ช่วง → ฝ่าย → ทุกคน|ช่วง → ทุกคน", () => {
  const order = ["emp:E1", "dept:22|2", "dept:22", "div:28|2", "div:28", "all|2", "all"];
  assert.deepEqual(keyChain(who()), order);
  let grants: Grants = Object.fromEntries(order.map((k, i) => [k, { parking: (i % 2 ? 1 : 2) as 1 | 2 }]));
  for (const [i, key] of order.entries()) {
    assert.equal(effectiveLevel(grants, keyChain(who()), "parking"), i % 2 ? 1 : 2, key);
    grants = Object.fromEntries(Object.entries(grants).filter(([k]) => k !== key));
  }
  assert.equal(effectiveLevel(grants, keyChain(who()), "parking"), 0);
});

test("ช่วงอื่น / แผนกอื่น / คนอื่นไม่ได้รับผล · ไม่มีสังกัดได้แค่ทุกคน", () => {
  const g: Grants = { "dept:22|2": { cases: 2 }, "emp:E9": { cases: 2 }, all: { cases: 1 } };
  assert.equal(effectiveLevel(g, keyChain(who({ band: 1 })), "cases"), 1);
  assert.equal(effectiveLevel(g, keyChain(who({ departmentId: 23 })), "cases"), 1);
  assert.deepEqual(keyChain(who({ departmentId: null, divisionId: null, band: 1 })), ["emp:E1", "all|1", "all"]);
});

test("ตั้ง 0 ที่ชั้นล่างปิดของชั้นบนได้", () => {
  assert.equal(effectiveLevel({ all: { cases: 2 }, "emp:E1": { cases: 0 } }, keyChain(who()), "cases"), 0);
});

test("สิทธิ์ย่อยใช้ไม่ได้เมื่อไม่เห็นหน้าแม่ · เห็นทุกสาขาไม่ผูกกับหน้าแม่", () => {
  const g: Grants = { all: { "exit-interview": 1, "recruit-all-sites": 1 } };
  const c = keyChain(who());
  assert.equal(allows(g, c, "exit-interview"), false);
  assert.equal(allows({ ...g, "dept:22": { registry: 1 } }, c, "exit-interview"), true);
  assert.equal(allows(g, c, "recruit-all-sites"), true);
});

test("id เดิมและ :edit / :manage เทียบกับระดับ · id ไม่รู้จัก = ผ่าน", () => {
  const g: Grants = { all: { registry: 1, parking: 2, cases: 2, permissions: 1 } };
  const c = keyChain(who());
  assert.equal(allows(g, c, "registry"), true);
  assert.equal(allows(g, c, "registry-profile"), false);
  assert.equal(allows(g, c, "parking-verify"), true);
  assert.equal(allows(g, c, "parking-admin"), false);
  assert.equal(allows(g, c, "cases:edit"), true);
  assert.equal(allows(g, c, "permissions:manage"), false);
  assert.equal(allows(g, c, "something-else"), true);
  const hidden = hiddenIds(g, c);
  assert.ok(hidden.includes("dashboard") && hidden.includes("registry:edit") && hidden.includes("registry-profile"));
  assert.ok(!hidden.includes("cases") && !hidden.includes("cases:edit"));
});

test("fail-closed เฉพาะแก้ไข/จัดการ/ข้อมูลส่วนบุคคล", () => {
  for (const id of ["registry-profile", "cases:edit", "permissions:manage", "exit-interview", "resigned-phone"]) assert.equal(isStrictId(id), true, id);
  for (const id of ["cases", "recruit-all-sites", "registry-all-sites"]) assert.equal(isStrictId(id), false, id);
});

test("withGrant: เท่ากับชั้นบน = ไม่เก็บ · ไม่แก้ของเดิม", () => {
  const g: Grants = { all: { cases: 1 }, "dept:22": { cases: 2 } };
  const chain = ["dept:22", "div:28", "all"];
  assert.deepEqual(withGrant(g, chain, "cases", 1), { all: { cases: 1 } });
  assert.deepEqual(withGrant(g, chain, "cases", null), { all: { cases: 1 } });
  assert.deepEqual(withGrant(g, chain, "trucks", 1)["dept:22"], { cases: 2, trucks: 1 });
  assert.deepEqual(g["dept:22"], { cases: 2 });
});

test("applyChanges ปฏิเสธคีย์/หน้า/ระดับที่ไม่มีจริง", () => {
  const ok = applyChanges({ all: { cases: 1 } }, [{ key: "all", page: "cases", level: null }, { key: "emp:90001", page: "parking", level: 3 }]);
  assert.deepEqual(ok.next, { "emp:90001": { parking: 3 } });
  for (const bad of [
    null,
    [],
    [{ key: "all|5", page: "cases", level: 1 }],
    [{ key: "emp:a.b", page: "cases", level: 1 }],
    [{ key: "__proto__", page: "cases", level: 1 }],
    [{ key: "all", page: "nope", level: 1 }],
    [{ key: "all", page: "survey", level: 2 }],
    [{ key: "all", page: "cases", level: "1" }],
    [{ key: "all", page: "cases" }],
  ]) {
    assert.throws(() => applyChanges({}, bad), AccessError, JSON.stringify(bad));
  }
});

test("bandOf: ไม่มีระดับ = ช่วง 1", () => {
  assert.deepEqual([NaN, 0, 2, 3, 4, 5, 6, 7, 9].map(bandOf), [1, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test("ย้ายจากกฎเดิม: ทุกแผนกได้เท่าเดิม และระดับตรงกับสิทธิ์ย่อยเดิม", () => {
  const scopes: MenuScopes = {
    base: { registry: false, permissions: false },
    divisions: { "28": { registry: true, "registry-profile": false, "exit-interview": true }, "5": { cases: false } },
    departments: { "22": { "registry-profile": true, permissions: true, "parking-admin": true }, "51": { cases: true } },
  };
  const org = new Map<number, number | null>([[22, 28], [23, 28], [51, 5], [52, 5], [9, null]]);
  const grants = grantsFromLegacy(scopes, org);
  for (const [departmentId, divisionId] of [...org, [null, null] as const]) {
    for (const band of [1, 4] as const) assert.deepEqual(compareLegacy(scopes, grants, who({ departmentId, divisionId, band })), []);
  }
  const level = (d: number, p: string) => effectiveLevel(grants, keyChain(who({ departmentId: d, divisionId: org.get(d)! })), p);
  assert.deepEqual([level(22, "registry"), level(23, "registry"), level(9, "registry")], [2, 1, 0]);
  assert.deepEqual([level(22, "permissions"), level(23, "permissions")], [3, 0]);
  assert.deepEqual([level(22, "parking"), level(23, "parking")], [3, 1]);
  assert.deepEqual([level(51, "cases"), level(52, "cases")], [2, 0]);
  assert.deepEqual([level(9, "documents"), level(9, "employee")], [2, 1]);
});

test("ไม่มีกฎเดิมเลย: หน้าปิดเป็นค่าเริ่มต้นยังปิด ที่เหลือใช้ได้", () => {
  const g = grantsFromLegacy(EMPTY_SCOPES, new Map([[1, 1]]));
  assert.deepEqual(Object.keys(g), ["all"]);
  assert.deepEqual([g.all.cases, g.all["recruit-all-sites"]], [2, undefined]);
});

test("ก่อนย้ายข้อมูล: ใครเห็นหน้าก็แก้ได้เหมือนเดิม · หน้าที่มีสิทธิ์ย่อยยังดูตามสิทธิ์ย่อย", () => {
  const scopes: MenuScopes = {
    base: { registry: false },
    divisions: { "5": { cases: false } },
    departments: { "22": { registry: true }, "23": { registry: true, "registry-profile": true } },
  };
  const can = (id: string, departmentId: number, divisionId = 28) => legacyAllows(scopes, id, { departmentId, divisionId });
  assert.deepEqual([can("cases", 22), can("cases:edit", 22), can("cases:edit", 51, 5)], [true, true, false]);
  assert.deepEqual([can("registry", 22), can("registry:edit", 23)], [true, true]);
  assert.equal(can("registry:edit", 22), can("registry-profile", 22));
  assert.equal(can("documents:edit", 51, 5), true);
});

test("withGrant: ช่วงระดับของชั้นบนตั้งไว้ต่างหาก = เก็บค่าของแผนก แม้เท่ากับชั้นบน", () => {
  const g: Grants = { "div:28": { cases: 0 }, "div:28|3": { cases: 2 } };
  const next = withGrant(g, ["dept:22", "div:28", "all"], "cases", 0);
  assert.equal(effectiveLevel(next, keyChain(who({ band: 3 })), "cases"), 0);
  assert.deepEqual(withGrant(next, ["dept:22", "div:28", "all"], "cases", null), g);
  /* ช่วงของชั้นที่ไกลกว่าถูกบังอยู่แล้ว ไม่ต้องเก็บ */
  const far: Grants = { "all|3": { cases: 2 }, "div:28": { cases: 0 } };
  assert.deepEqual(withGrant(far, ["dept:22", "div:28", "all"], "cases", 0), far);
});

test("รางวัล พจส.: ปิดเป็นค่าเริ่มต้น เห็นเฉพาะแผนกที่เปิดให้ และย้ายระบบแล้วสิทธิ์ยังเท่าเดิม", () => {
  const scopes = { ...EMPTY_SCOPES, departments: { "29": { "driver-award": true } } };
  assert.equal(legacyAllows(scopes, "driver-award", { departmentId: 29, divisionId: 17 }), true);
  assert.equal(legacyAllows(scopes, "driver-award", { departmentId: 1, divisionId: 17 }), false);
  const grants = grantsFromLegacy(scopes, new Map([[29, 17], [1, 17]]));
  assert.equal(grants.all["driver-award"], undefined);
  assert.equal(grants["dept:29"]["driver-award"], 1);
  assert.equal(grants["dept:1"]?.["driver-award"], undefined);
});
