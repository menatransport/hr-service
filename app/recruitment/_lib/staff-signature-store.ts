import { randomUUID } from "node:crypto";
import type { Collection } from "mongodb";

import { hrCol } from "@/lib/db";
import {
  MAX_MY_SIGNATURES,
  MAX_SIGNATURE_LABEL,
  isSignatureImage,
  type MySignatureItem,
} from "./hr-signatures";
import { RecruitmentError } from "./questions";

/**
 * ลายเซ็นประจำตัวของเจ้าหน้าที่ — **ฝั่งเซิร์ฟเวอร์เท่านั้น** (เรียกจาก
 * `app/api/recruitment/my-signature` เท่านั้น) · หนึ่งคนหนึ่งแถว `_id` = รหัสพนักงาน
 * จาก session เสมอ — ไม่มีเส้นไหนอ่าน/เขียนลายเซ็นของคนอื่นได้
 *
 * เก็บได้หลายแบบ (`items`) ตั้งชื่อได้ มีแบบหลัก (`defaultId`) — 15 ธ.ค. 2569
 * แถวเก่าที่มีแต่ `image` อ่านเป็นแบบเดียวชื่อ “ลายเซ็นหลัก” และแปลงเป็นรูปใหม่ตอนเขียนครั้งแรก
 * · `image` ยังเขียนตามแบบหลักเสมอ ย้อนโค้ดกลับได้โดยไม่ต้องแปลงข้อมูล
 *
 * เอกสารที่เซ็นไปแล้วเก็บสำเนารูปของตัวเอง (`DocFill.signatures`) เปลี่ยน/ลบที่นี่
 * จึงไม่กระทบกระดาษที่ออกไปแล้ว
 */

interface StaffSignatureDoc {
  _id: string;
  name: string;
  items?: MySignatureItem[];
  defaultId?: string | null;
  /** รูปแบบหลัก — แถวเก่ามีแค่ช่องนี้ */
  image?: string | null;
  updatedAt: string;
}

export interface StaffSignatures {
  items: MySignatureItem[];
  defaultId: string | null;
  image: string | null;
  updatedAt: string | null;
}

const LEGACY_ID = "main";

function col(): Promise<Collection<StaffSignatureDoc>> {
  return hrCol<StaffSignatureDoc>("staffSignatures");
}

/** แถวในฐาน → รูปที่ส่งออก · แบบหลักขึ้นบนสุด */
function view(doc: StaffSignatureDoc | null): StaffSignatures {
  if (!doc) return { items: [], defaultId: null, image: null, updatedAt: null };
  let items = doc.items ?? [];
  if (!doc.items && doc.image) {
    items = [{ id: LEGACY_ID, label: "ลายเซ็นหลัก", image: doc.image, createdAt: doc.updatedAt }];
  }
  const def = items.find((i) => i.id === doc.defaultId) ?? items[0] ?? null;
  return {
    items: def ? [def, ...items.filter((i) => i !== def)] : [],
    defaultId: def?.id ?? null,
    image: def?.image ?? null,
    updatedAt: items.length ? doc.updatedAt : null,
  };
}

async function write(employeeId: string, name: string, items: MySignatureItem[], defaultId: string | null) {
  const def = items.find((i) => i.id === defaultId) ?? items[0] ?? null;
  const updatedAt = new Date().toISOString();
  const doc: StaffSignatureDoc = {
    _id: employeeId,
    name,
    items,
    defaultId: def?.id ?? null,
    image: def?.image ?? null,
    updatedAt,
  };
  await (await col()).replaceOne({ _id: employeeId }, doc, { upsert: true });
  return view(doc);
}

const cleanLabel = (v: unknown) =>
  typeof v === "string" ? v.trim().slice(0, MAX_SIGNATURE_LABEL) : "";

export async function getStaffSignatures(employeeId: string): Promise<StaffSignatures> {
  return view(await (await col()).findOne({ _id: employeeId }));
}

/** เพิ่มลายเซ็นแบบใหม่ · `default: true` = ตั้งเป็นแบบหลักด้วย (แบบแรกเป็นแบบหลักเอง) */
export async function addStaffSignature(
  employeeId: string,
  name: string,
  input: unknown,
): Promise<StaffSignatures> {
  const body = (input ?? {}) as { image?: unknown; label?: unknown; default?: unknown };
  if (!isSignatureImage(body.image)) {
    throw new RecruitmentError("รูปลายเซ็นไม่ถูกต้องหรือใหญ่เกินไป");
  }
  const now = await getStaffSignatures(employeeId);
  if (now.items.length >= MAX_MY_SIGNATURES) {
    throw new RecruitmentError(`เก็บลายเซ็นได้ไม่เกิน ${MAX_MY_SIGNATURES} แบบ — ลบแบบที่ไม่ใช้ก่อน`);
  }
  const item: MySignatureItem = {
    id: randomUUID().slice(0, 8),
    label: cleanLabel(body.label) || `ลายเซ็น ${now.items.length + 1}`,
    image: body.image,
    createdAt: new Date().toISOString(),
  };
  return write(
    employeeId,
    name,
    [...now.items, item],
    body.default === true ? item.id : now.defaultId,
  );
}

/** เปลี่ยนชื่อ / ตั้งเป็นแบบหลัก */
export async function updateStaffSignature(
  employeeId: string,
  name: string,
  id: string,
  input: unknown,
): Promise<StaffSignatures> {
  const body = (input ?? {}) as { label?: unknown; default?: unknown };
  const now = await getStaffSignatures(employeeId);
  if (!now.items.some((i) => i.id === id)) throw new RecruitmentError("ไม่พบลายเซ็นแบบนี้");
  const label = body.label === undefined ? null : cleanLabel(body.label);
  if (label === "") throw new RecruitmentError("ตั้งชื่อลายเซ็นก่อน");
  return write(
    employeeId,
    name,
    now.items.map((i) => (i.id === id && label ? { ...i, label } : i)),
    body.default === true ? id : now.defaultId,
  );
}

/** ลบแบบเดียว — ลบแบบหลัก แบบถัดไปขึ้นเป็นหลักแทน · ลบหมด = ลบทั้งแถว */
export async function deleteStaffSignature(employeeId: string, name: string, id: string): Promise<StaffSignatures> {
  const now = await getStaffSignatures(employeeId);
  const items = now.items.filter((i) => i.id !== id);
  if (items.length === now.items.length) throw new RecruitmentError("ไม่พบลายเซ็นแบบนี้");
  if (!items.length) {
    await (await col()).deleteOne({ _id: employeeId });
    return view(null);
  }
  return write(employeeId, name, items, now.defaultId === id ? items[0].id : now.defaultId);
}
