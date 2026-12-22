import { test } from "node:test";
import assert from "node:assert/strict";

import { Directory, affectedPeople, audiences, diffGrants } from "./directory";
import type { Grants } from "./model";

const dept = (id: number, divisionId: number | null) => ({ id, name: `แผนก${id}`, nameEn: "", divisionId, headcount: null });
const dir = new Directory(
  [
    { id: 28, name: "ฝ่าย28", nameEn: "", code: "", departments: [dept(22, 28), dept(23, 28)] },
    { id: 0, name: "ไม่ระบุฝ่าย", nameEn: "", code: "", departments: [dept(9, 14)] },
  ],
  [
    { employeeId: "A", name: "ก", position: "", departmentId: 22, band: 1 },
    { employeeId: "B", name: "ข", position: "", departmentId: 22, band: 3 },
    { employeeId: "C", name: "ค", position: "", departmentId: 23, band: 1 },
    { employeeId: "D", name: "ง", position: "", departmentId: null, band: 1 },
  ],
);

test("ลำดับคีย์ตรงกับที่เซิร์ฟเวอร์ใช้ รวมแผนกที่ฝ่ายไม่มีแถว", () => {
  assert.deepEqual(dir.chain("dept:22|2"), ["dept:22|2", "dept:22", "div:28|2", "div:28", "all|2", "all"]);
  assert.deepEqual(dir.chain("dept:9"), ["dept:9", "div:14", "all"]);
  assert.deepEqual(dir.chain("emp:B"), ["emp:B", "dept:22|3", "dept:22", "div:28|3", "div:28", "all|3", "all"]);
  assert.deepEqual(dir.chain("emp:gone"), ["emp:gone", "all"]);
});

test("จำนวนคนในหน่วย", () => {
  assert.deepEqual(["all", "div:28", "dept:22", "dept:22|3", "emp:C"].map((k) => dir.members(k).length), [4, 3, 2, 1, 1]);
});

test("ข้อยกเว้นใต้หน่วย: ช่วงระดับ แผนก คน — ไม่นับหน่วยอื่น", () => {
  const g: Grants = { "div:28": { cases: 1 }, "div:28|3": { cases: 2 }, "dept:22": { cases: 0 }, "emp:C": { cases: 2 }, "emp:D": { cases: 2 }, "dept:9": { cases: 2 } };
  assert.deepEqual(dir.exceptions(g, "div:28", "cases").map((e) => e.key), ["div:28|3", "dept:22", "emp:C"]);
  assert.deepEqual(dir.exceptions(g, "dept:22", "cases"), []);
  /* แผนกที่ยังไม่ตั้งเอง: ช่วงระดับของฝ่ายมีผลกับคนในแผนก ต้องบอก */
  assert.deepEqual(dir.exceptions(g, "dept:23", "cases").map((e) => e.key), ["emp:C", "div:28|3"]);
});

test("ใครเข้าได้ · รายการแก้ · จำนวนคนที่เปลี่ยนจริง", () => {
  const saved: Grants = { "div:28": { cases: 1 } };
  const draft: Grants = { "div:28": { cases: 1 }, "dept:22": { cases: 2 }, "dept:9": { trucks: 1 } };
  assert.deepEqual(audiences(dir, draft).get("cases")!.map((x) => [x.person.employeeId, x.level]), [["A", 2], ["B", 2], ["C", 1]]);
  assert.deepEqual(diffGrants(dir, saved, draft), [
    { key: "dept:22", page: "cases", level: 2, saved: null, from: 1, to: 2 },
    { key: "dept:9", page: "trucks", level: 1, saved: null, from: 0, to: 1 },
  ]);
  assert.equal(affectedPeople(dir, saved, draft), 2);
});
