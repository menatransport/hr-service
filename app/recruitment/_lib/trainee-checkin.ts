import type { EvalAnswers, EvalQuestion } from "./trainee-eval";

/**
 * ลงเวลาฝึกงาน (เซลฟี่ + GPS) → ประเมินรายวัน · ลิงก์เดียว `/recruitment/train` — **ใช้ได้ทั้ง client/server**
 * brief: `app/recruitment/_docs/2026-12-07-trainee-checkin-eval.md`
 *
 * - คนขับเลือกชื่อ → ยืนยันวันเกิด → เครื่องนั้นจำไว้ (session ใน localStorage) จนพ้นขั้นฝึกงาน
 * - วันละหนึ่งแถวต่อ **ผู้สมัคร** `<applicationId>:<date>` (ไม่ใช่ JR — RC ย้าย JR กลางทางแล้วประวัติตามคนไป,
 *   Bew 14 ธ.ค. 2569 · `requisitionId` ในแถว = JR ตอนลงเวลา) · เริ่มฝึก = เซลฟี่ + GPS (ต้องได้ทั้งคู่) · ฝึกเสร็จ = แตะเดียว + GPS
 * - ลืมกดฝึกเสร็จ → พ้นวันนั้นถือว่าเสร็จเอง (`endAuto` คิดตอนอ่าน ไม่เขียนลงฐาน)
 * - ประเมินได้เฉพาะวันที่ **เสร็จแล้ว** · ย้อนหลังได้ทุกวันที่ลงเวลาในช่วงฝึกครั้งนี้ · คนขับลงเวลาย้อนหลังไม่ได้ —
 *   วันที่ลืม RC ลงแทน (`source: "rc"` ไม่มีรูป/GPS)
 * - เริ่มฝึก (เอง/RC ลงแทน) = ลง `ฝ` ในตารางฝึกงานให้ ถ้าวันนั้นยังว่างและไม่อยู่ในรอบ `ร` · ลบการลงเวลา = ถอน `ฝ` นั้น
 *   (`markTrainingFromCheckin()` ใน `drivers/registry.ts` · Bew 8 ธ.ค. 2569)
 * - เซลฟี่ลบเองเมื่อครบ `PHOTO_RETENTION_DAYS` (cron `media-retention`) · เวลา + GPS เก็บต่อ
 */

export interface GeoPoint {
  lat: number;
  lng: number;
  /** ความแม่นยำ (เมตร) ตามที่เครื่องรายงาน */
  acc: number;
}

/**
 * ลงเวลาโดยไม่มีตำแหน่ง (Bew 11 ธ.ค. 2569 — กดไม่อนุญาต GPS แล้วเบราว์เซอร์ไม่ถามซ้ำ ไม่ให้ติดอยู่หน้าเดิม)
 * · `denied` = ไม่อนุญาต · `unavailable` = หาไม่เจอ/หมดเวลา · `unsupported` = เบราว์เซอร์ไม่มี GPS → RC เห็นธง
 */
export type GeoMissReason = "denied" | "unavailable" | "unsupported";
export const GEO_MISS_REASONS: readonly GeoMissReason[] = ["denied", "unavailable", "unsupported"];
export const GEO_MISS_LABEL: Record<GeoMissReason, string> = {
  denied: "ไม่อนุญาต GPS",
  unavailable: "หาตำแหน่งไม่เจอ",
  unsupported: "เครื่องไม่รองรับ GPS",
};
/** ตำแหน่งที่ส่งตอนลงเวลา — ได้พิกัด หรือบอกว่าทำไมไม่ได้ */
export type GeoStamp = GeoPoint | { miss: GeoMissReason };

export type CheckinSource = "self" | "rc";
export type DayState = "none" | "training" | "done";

export const PHOTO_RETENTION_DAYS = 30;
/** GPS แม่นยำแย่กว่านี้ = ธงเฝ้าดู */
export const GPS_POOR_M = 200;
export const SESSION_HEADER = "x-train-session";
export const SESSION_STORAGE_KEY = "train-session";
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** แถวลงเวลาที่ฝั่ง RC เห็น */
export interface CheckinRecord {
  id: string;
  applicationId: string;
  /** JR ตอนลงเวลา — ข้อมูลประกอบ ไม่ใช่ key */
  requisitionId: string;
  date: string;
  source: CheckinSource;
  startAt: string;
  endAt: string | null;
  /** ไม่ได้กดฝึกเสร็จ แต่พ้นวันไปแล้ว */
  endAuto: boolean;
  startGeo: GeoPoint | null;
  endGeo: GeoPoint | null;
  /** คนขับลงเวลาเองแต่ไม่มีตำแหน่ง = ธง */
  startGeoMiss: GeoMissReason | null;
  endGeoMiss: GeoMissReason | null;
  /** `/api/media/…` (ต้องล็อกอิน) · `null` = RC ลงแทน หรือรูปถูกลบตามรอบแล้ว */
  photoUrl: string | null;
  photoPurgedAt: string | null;
  rc: { by: string; at: string; note: string } | null;
}

/** รายชื่อหน้าเลือกชื่อ — ไม่มีเบอร์/รหัส/วันเกิด */
export interface TrainPerson {
  /** `applicationId` */
  id: string;
  /** JR ปัจจุบัน — ลิงก์รายคนเดิม `?p=<requisitionId>` เลือกชื่อให้ได้ */
  requisitionId: string;
  name: string;
  nickname: string;
  plant: string;
}

export interface TrainDay {
  date: string;
  trainingDay: number;
  state: DayState;
  source: CheckinSource;
  startAt: string;
  endAt: string | null;
  evaluated: boolean;
  answers: EvalAnswers | null;
  evaluatedAt: string | null;
}

/** ข้อมูลหน้าหลักของคนขับ (`GET /api/recruitment/public/train/me`) */
export interface TrainPortalData {
  requisitionId: string;
  name: string;
  nickname: string;
  position: string;
  plant: string;
  trainer: string;
  today: string;
  /** ฝึกวันที่เท่าไรของวันนี้ */
  trainingDay: number;
  /** วันที่ลงเวลาแล้วทั้งหมดของช่วงฝึกนี้ ใหม่ → เก่า (วันนี้อยู่บนสุดถ้ามี) */
  days: TrainDay[];
  form: { version: number; questions: EvalQuestion[] };
}

/** สถานะของวัน — วันที่ผ่านไปแล้วถือว่าเสร็จเสมอ */
export function dayState(row: { endAt: string | null; date: string } | null | undefined, today: string): DayState {
  if (!row) return "none";
  return row.endAt || row.date < today ? "done" : "training";
}

export const mapsUrl = (g: GeoPoint) => `https://www.google.com/maps?q=${g.lat},${g.lng}`;

/** ลิงก์ที่ RC แจก — LINE เปิดในเบราว์เซอร์หลักเอง (GPS/กล้องใน LINE บางรุ่นใช้ไม่ได้) */
export const trainLink = (origin: string) => `${origin}/recruitment/train?openExternalBrowser=1`;

/** `HH:MM` เวลาไทยของ ISO */
export function bangkokTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t + 7 * 3_600_000).toISOString().slice(11, 16);
}

/** พิกัด หรือ `{ miss }` ที่ถูกต้อง — อย่างอื่น = `null` */
export function parseGeoStamp(v: unknown): { geo: GeoPoint } | { miss: GeoMissReason } | null {
  const geo = parseGeo(v);
  if (geo) return { geo };
  const miss = ((v ?? {}) as { miss?: unknown }).miss;
  return GEO_MISS_REASONS.includes(miss as GeoMissReason) ? { miss: miss as GeoMissReason } : null;
}

/** ตรวจพิกัดจากเครื่อง — ผิดรูป = `null` */
export function parseGeo(v: unknown): GeoPoint | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const lat = Number(o.lat);
  const lng = Number(o.lng);
  const acc = Number(o.acc ?? o.accuracy);
  if (![lat, lng, acc].every(Number.isFinite)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || acc < 0) return null;
  return { lat, lng, acc: Math.round(acc) };
}
