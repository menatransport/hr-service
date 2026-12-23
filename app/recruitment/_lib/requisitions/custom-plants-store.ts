import { MongoServerError, ObjectId, type WithId } from "mongodb";

import { hrCol } from "@/lib/db";
import type { CustomPlant } from "./custom-plants";
import { RequisitionError } from "./store";
import { BRANCHES } from "./types";

/** แพล้นท์ที่เพิ่มเอง (`recruitment_custom_plants`) — **ฝั่งเซิร์ฟเวอร์เท่านั้น** · กันซ้ำด้วยดัชนี `plant_unique` */

const MAX_NAME = 80;

interface CustomPlantDoc {
  branch: string;
  customer: string;
  plant: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

const toPlant = (d: WithId<CustomPlantDoc>): CustomPlant => ({
  id: d._id.toHexString(),
  branch: d.branch,
  customer: d.customer,
  plant: d.plant,
});

function name(value: unknown, label: string): string {
  const v = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!v) throw new RequisitionError(`กรุณาระบุ${label}`);
  if (v.length > MAX_NAME) throw new RequisitionError(`${label}ยาวเกิน ${MAX_NAME} ตัวอักษร`);
  return v;
}

function clean(input: Record<string, unknown>) {
  const branch = BRANCHES.find((b) => b === input.branch);
  if (!branch) throw new RequisitionError("กรุณาเลือกสาขา");
  return { branch, customer: name(input.customer, "ลูกค้า"), plant: name(input.plant, "ชื่อแพล้นท์") };
}

function idOf(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw new RequisitionError("ไม่พบแพล้นท์นี้ — อาจถูกลบไปแล้ว");
  return new ObjectId(id);
}

/** ชนดัชนี unique = ข้อความให้ผู้ใช้ ไม่ใช่ 500 */
async function unique<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000)
      throw new RequisitionError("มีแพล้นท์นี้ของลูกค้านี้อยู่แล้ว");
    throw err;
  }
}

export async function listCustomPlants(): Promise<CustomPlant[]> {
  const col = await hrCol<CustomPlantDoc>("customPlants");
  return (await col.find().sort({ branch: 1, customer: 1, plant: 1 }).toArray()).map(toPlant);
}

export async function createCustomPlant(input: Record<string, unknown>, by: string): Promise<CustomPlant> {
  const now = new Date().toISOString();
  const doc = { ...clean(input), createdAt: now, createdBy: by, updatedAt: now, updatedBy: by };
  const col = await hrCol<CustomPlantDoc>("customPlants");
  const { insertedId } = await unique(() => col.insertOne(doc));
  return toPlant({ ...doc, _id: insertedId });
}

/** แก้เฉพาะตัวเลือก — คำขอที่บันทึกไปแล้วเก็บชื่อไว้กับตัว ไม่เปลี่ยนตาม */
export async function updateCustomPlant(id: string, input: Record<string, unknown>, by: string): Promise<CustomPlant> {
  const set = { ...clean(input), updatedAt: new Date().toISOString(), updatedBy: by };
  const _id = idOf(id);
  const col = await hrCol<CustomPlantDoc>("customPlants");
  const doc = await unique(() => col.findOneAndUpdate({ _id }, { $set: set }, { returnDocument: "after" }));
  if (!doc) throw new RequisitionError("ไม่พบแพล้นท์นี้ — อาจถูกลบไปแล้ว");
  return toPlant(doc);
}

export async function deleteCustomPlant(id: string): Promise<void> {
  const col = await hrCol<CustomPlantDoc>("customPlants");
  await col.deleteOne({ _id: idOf(id) });
}
