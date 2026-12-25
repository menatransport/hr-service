import assert from "node:assert/strict";
import { test } from "node:test";

import { placementChanges, placementOf } from "../app/recruitment/_lib/requisitions/placement";

/* ย้าย JR / แก้แพล้นท์ในคำขอ → ทะเบียน พจส. ตามไปด้วย (690779 นพพล ย้าย JR2612-032 → JR2609-001, 25 ธ.ค. 2569) */

const asia = { customer: "Asia", plant: "ตลิ่งชัน", position: "Mixer L" };
const cpac = { customer: "Cpac", plant: "บางซ่อน", position: "Mixer L" };

test("ทะเบียนยังเป็นค่าของ JR เดิม → เปลี่ยนตาม JR ใหม่ เฉพาะช่องที่ต่าง", () => {
  assert.deepEqual(placementChanges({ ...asia, editedFields: ["licenseNo"] }, asia, cpac), {
    customer: { from: "Asia", to: "Cpac" },
    plant: { from: "ตลิ่งชัน", to: "บางซ่อน" },
  });
});

test("ช่องที่ฝ่ายบุคคลแก้เองไม่ถูกทับ", () => {
  assert.deepEqual(placementChanges({ ...asia, editedFields: ["plant"] }, asia, cpac), {
    customer: { from: "Asia", to: "Cpac" },
  });
});

test("ทะเบียนต่างจาก JR เดิมอยู่แล้ว (มาจาก Excel) ไม่ถูกทับ", () => {
  assert.deepEqual(placementChanges({ customer: "Kpac", plant: "ชุมแพ", position: "Mixer L" }, asia, cpac), {});
});

test("คำขอไม่เปลี่ยน หรือค่าใหม่ว่าง = ไม่แตะทะเบียน", () => {
  assert.deepEqual(placementChanges(asia, asia, asia), {});
  assert.deepEqual(placementChanges(asia, asia, { customer: "", plant: "", position: "" }), {});
});

test("ทะเบียนว่าง → เติมจากคำขอ", () => {
  assert.deepEqual(placementChanges({ ...asia, plant: "" }, asia, { ...asia, plant: "บางซ่อน" }), {
    plant: { from: "", to: "บางซ่อน" },
  });
});

test("ชื่อตำแหน่ง/ลูกค้า “อื่นๆ” เขียนแบบทะเบียน", () => {
  assert.deepEqual(
    placementOf({ customer: "other", customerOther: "Umo", plant: "A", position: "ML", positionOther: "" }),
    { customer: "Umo", plant: "A", position: "Mixer L" },
  );
});
