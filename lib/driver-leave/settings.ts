import "server-only";

import { hrCol } from "@/lib/db";

import { pushSchedule, readRemoteSchedule } from "./api";
import type { LeaveSchedule, LeaveSettings } from "./types";

/**
 * ค่าตั้งของจองวันลา พจส. — เอกสารเดียวใน `hr_service.driver_leave_settings`
 * · ช่วงเปิดรับจองเดิมอยู่ใน Script Properties ของ Apps Script แล้ว sync ไป ncacdb (เก็บในหน่วยความจำ)
 *   ตอนนี้ hr-service เป็นเจ้าของแทน · ยังไม่เคยบันทึก = อ่านค่าที่ ncacdb ถืออยู่ตอนนี้
 */

interface SettingsDoc {
  _id: "main";
  schedule?: LeaveSchedule;
  updatedAt: Date;
  updatedBy: string;
}

const EMPTY_SCHEDULE: LeaveSchedule = { override: false, start: "", end: "", closedFleets: [] };

export async function readSettings(): Promise<LeaveSettings> {
  const col = await hrCol<SettingsDoc>("driverLeaveSettings");
  const doc = await col.findOne({ _id: "main" });
  return {
    schedule: { ...EMPTY_SCHEDULE, ...(doc?.schedule ?? (await readRemoteSchedule())) },
    updatedAt: doc?.updatedAt?.toISOString() ?? null,
    updatedBy: doc?.updatedBy ?? null,
  };
}

/** บันทึกที่นี่ก่อน แล้วส่งให้ ncacdb (แอป พจส. อ่านสถานะเปิด/ปิดจากที่นั่นผ่าน WebSocket) */
export async function saveSchedule(schedule: LeaveSchedule, by: string): Promise<void> {
  const col = await hrCol<SettingsDoc>("driverLeaveSettings");
  await col.updateOne(
    { _id: "main" },
    { $set: { schedule, updatedAt: new Date(), updatedBy: by } },
    { upsert: true },
  );
  await pushSchedule(schedule);
}
