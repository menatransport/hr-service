/**
 * TurnOver — ชนิดข้อมูลร่วมของแท็บ TurnOver **ใช้ได้ทั้ง server และ client**
 *
 * เหลือมุมมองเดียว: รายงานสรุปปี (`turnover-report.ts` · ชีต SUMMARY ของ `Turnover_Data_Final`)
 * · แท็บ “วิเคราะห์สาเหตุ” (แทนชีต Dashboard ของ `Reason Code_Final`) เอาออกแล้ว — Bew 10 ธ.ค. 2569
 *   ตัวกรอง สาขา / ประเภทรถ / ลูกค้า ของแท็บนั้นย้ายไปอยู่ในรายงานสรุปปี
 */

import type { RecruitSite } from "@/app/recruitment/_lib/sites";

import type { TrDriver, TrFileData, TrReport } from "./turnover-report";

/** กลุ่มงานของชีต (Mixer L · Mixer S · Trailer TDM · Trailer ปูนผง · Feedmill · Coldchain) ในชื่อเดียวกับแท็บ Manpower */
export const TO_GROUPS = ["Mixer L", "Mixer S", "Trailer ตู้", "Trailer ปูนผง", "Feed mill", "Cold Chain", "อื่น ๆ"] as const;
export type ToGroup = (typeof TO_GROUPS)[number];

/** หนึ่งคนในทะเบียน (ปัจจุบัน + พ้นสภาพ) สำหรับรายงานสรุปปี + ฟิลด์ที่ใช้กรอง · `customer` = ลูกค้าล่าสุดในทะเบียน */
export interface TrFilterDriver extends TrDriver {
  site: RecruitSite;
  customer: string;
}

export interface ToBoard {
  /** รายงานสรุปปี (โครงชีต SUMMARY) — ทุกคน ไม่กรอง */
  report: TrReport;
  /** วัตถุดิบของรายงานสรุปปี — หน้าคิดใหม่ฝั่ง client ตอนกรอง สาขา / ประเภทรถ / ลูกค้า (ไม่มีชื่อ/รหัสพนักงาน) */
  reportInput: { drivers: TrFilterDriver[]; today: string; file: TrFileData };
  /** หมวดสาเหตุจาก Reason Code Master (อักษรนำของรหัส) */
  categories: { prefix: string; label: string }[];
  readAt: string;
}
