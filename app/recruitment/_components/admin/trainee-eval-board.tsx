"use client";

import { AlertTriangle, MapPinOff } from "lucide-react";

import type { TraineeBoardDriver } from "@/app/recruitment/_lib/drivers/trainee-board";
import { isoOf, type TraineeRow } from "@/app/recruitment/_lib/drivers/trainees";
import {
  LEVEL_DOT,
  LEVEL_LABEL,
  addDaysISO,
  dayMark,
  personFlag,
  type DayMark,
  type EvalLevel,
  type EvalMonth,
  type EvalRecord,
} from "@/app/recruitment/_lib/trainee-eval";
import { GPS_POOR_M, bangkokTime, dayState, type CheckinRecord } from "@/app/recruitment/_lib/trainee-checkin";

/**
 * ชิ้นของแบบประเมินฝึกงานที่ฝังในตารางสถานะฝึกงาน (`trainee-matrix.tsx`) — แยกไฟล์ไว้ให้ตาราง
 * ไม่ต้องรู้กติกาของแบบประเมิน: คอลัมน์ “ประเมิน” (จุด 7 วัน + ชิปวันนี้) · แถบ Alert · จุดมุมช่องวัน
 *
 * การลงเวลา/คำตอบผูกกับผู้สมัคร (`applicationId`) ไม่ใช่ JR หรือรหัส พจส. (Bew 14 ธ.ค. 2569) — ดูหัว `trainee-eval-store.ts`
 * · 7 ธ.ค. 2569: “ใครต้องส่ง” ดูจากการลงเวลา (`trainee-checkin.ts`) แทนลิงก์รายคน — คนที่ยังไม่เคยลงเวลา/ส่ง
 *   ไม่ขึ้นว่าขาดส่ง
 */

export interface EvalBoardData {
  today: string;
  /** applicationId → วันที่ → คำตอบ */
  byPerson: Map<string, Map<string, EvalRecord>>;
  /** applicationId → วันที่ → การลงเวลา */
  checkins: Map<string, Map<string, CheckinRecord>>;
  formVersion: number;
}

export function toEvalBoard(month: EvalMonth, today: string): EvalBoardData {
  const byPerson = new Map<string, Map<string, EvalRecord>>();
  for (const e of month.evals) {
    if (!e.applicationId) continue;
    const days = byPerson.get(e.applicationId) ?? new Map<string, EvalRecord>();
    days.set(e.date, e);
    byPerson.set(e.applicationId, days);
  }
  const checkins = new Map<string, Map<string, CheckinRecord>>();
  for (const c of month.checkins ?? []) {
    if (!c.applicationId) continue;
    const days = checkins.get(c.applicationId) ?? new Map<string, CheckinRecord>();
    days.set(c.date, c);
    checkins.set(c.applicationId, days);
  }
  return { today, byPerson, checkins, formVersion: month.formVersion };
}

/** ใส่/แทน/ลบการลงเวลาหนึ่งแถว (RC ลงแทน) */
export function withCheckin(data: EvalBoardData, id: string, record: CheckinRecord | null): EvalBoardData {
  const [req, date] = id.split(":");
  const checkins = new Map(data.checkins);
  const days = new Map(checkins.get(req) ?? []);
  if (record) days.set(date, record);
  else days.delete(date);
  checkins.set(req, days);
  return { ...data, checkins };
}

/** คนนี้อยู่ในระบบลงเวลาแล้ว (เคยลงเวลาหรือส่งประเมิน) — ยังไม่เคย = ไม่ขึ้นว่าขาด */
const activeIn = (data: EvalBoardData, req: string) =>
  Boolean(data.checkins.get(req)?.size || data.byPerson.get(req)?.size);

/**
 * ธงของคน = ธงจากคำตอบ (`personFlag()`) ก่อน · ไม่มีค่อยดูการลงเวลา: วันฝึกเมื่อวานไม่ได้ลงเวลา ·
 * GPS วันนี้/เมื่อวานคลาดเคลื่อนเกิน `GPS_POOR_M`
 */
export function flagOf(
  data: EvalBoardData,
  req: string,
  trainingDays: Set<string>,
): { level: EvalLevel; reasons: string[]; date: string } | null {
  const days = data.byPerson.get(req);
  const flag = personFlag([...(days?.values() ?? [])], trainingDays, data.today);
  if (flag || !activeIn(data, req)) return flag;
  const checks = data.checkins.get(req);
  const yesterday = addDaysISO(data.today, -1);
  if (trainingDays.has(yesterday) && !checks?.has(yesterday)) {
    return { level: "watch", reasons: ["เมื่อวานไม่ได้ลงเวลาฝึก"], date: yesterday };
  }
  for (const iso of [data.today, yesterday]) {
    const c = checks?.get(iso);
    if (c?.startGeo && c.startGeo.acc > GPS_POOR_M) {
      return { level: "watch", reasons: [`GPS คลาดเคลื่อน ± ${c.startGeo.acc} ม.`], date: iso };
    }
  }
  return null;
}

/** ข้อความสั้นของการลงเวลาวันหนึ่ง — ช่องในตาราง (`trainee-cell.tsx`) · ว่าง = ไม่ได้ลง */
export function checkinLabel(data: EvalBoardData, driver: TraineeBoardDriver, iso: string): string {
  const c = data.checkins.get(evalKeyOf(driver))?.get(iso);
  if (!c) return "";
  const end = c.endAt ? bangkokTime(c.endAt) : dayState(c, data.today) === "done" ? "ไม่ได้กดเสร็จ" : "กำลังฝึก";
  return `${bangkokTime(c.startAt)}–${end}${c.source === "rc" ? " (RC ลงแทน)" : ""}`;
}

/** ใส่/แทนคำตอบหนึ่งใบ (หลังกด “ติดตามแล้ว”) — คืนก้อนใหม่ให้ React เห็นว่าเปลี่ยน */
export function withEval(data: EvalBoardData, record: EvalRecord): EvalBoardData {
  const byPerson = new Map(data.byPerson);
  const days = new Map(byPerson.get(record.applicationId) ?? []);
  days.set(record.date, record);
  byPerson.set(record.applicationId, days);
  return { ...data, byPerson };
}

/** key การลงเวลา/ประเมินของแถว = ใบสมัคร · ว่าง = แถวที่ไม่มีใบสมัคร (ลงเวลา/มีคำตอบไม่ได้) */
export const evalKeyOf = (d: Pick<TraineeBoardDriver, "applicationId">) => d.applicationId;

/** วันที่สถานะเป็น `ฝ` ของแถว (กรอกเองชนะ ATMS) ในเดือนที่เปิด */
export function trainingDaysOf(row: TraineeRow, year: number, month: number): Set<string> {
  const out = new Set<string>();
  for (const [day, cell] of row.byDay) if ((cell.manual || cell.atms) === "ฝ") out.add(isoOf(year, month, day));
  return out;
}

export function markOf(
  data: EvalBoardData,
  driver: TraineeBoardDriver,
  iso: string,
  isTrainingDay: boolean,
): DayMark | null {
  const req = evalKeyOf(driver);
  if (!req) return null;
  /* “ยังไม่ส่ง” = วันที่ฝึกเสร็จแล้วแต่ไม่มีคำตอบ หรือวันฝึกของคนที่ใช้ระบบลงเวลาแล้ว */
  const record = data.byPerson.get(req)?.get(iso);
  const c = data.checkins.get(req)?.get(iso);
  const expected = (c ? dayState(c, data.today) === "done" : false) || (isTrainingDay && activeIn(data, req));
  return dayMark(record, expected, iso, data.today);
}

/** คอลัมน์ “ประเมิน” — จุด 7 วันล่าสุด (ถึง `refDate`) + ชิปของวันนี้ · กด = ลิ้นชักรายคน */
export function EvalColumnCell({
  data,
  driver,
  trainingDays,
  refDate,
  onOpen,
}: {
  data: EvalBoardData;
  driver: TraineeBoardDriver;
  trainingDays: Set<string>;
  refDate: string;
  onOpen: (driver: TraineeBoardDriver) => void;
}) {
  const req = evalKeyOf(driver);
  if (!req) return <span className="text-12-5 text-mut/50">–</span>;

  if (!activeIn(data, req)) {
    return <span className="text-11-5 whitespace-nowrap text-mut/70">ยังไม่ลงเวลา</span>;
  }

  const week = Array.from({ length: 7 }, (_, i) => addDaysISO(refDate, i - 6));
  const flag = flagOf(data, req, trainingDays);
  const stamp = checkinLabel(data, driver, refDate);

  return (
    <button
      type="button"
      onClick={() => onOpen(driver)}
      title={
        (flag ? `${LEVEL_LABEL[flag.level]} — ${flag.reasons.join(" · ")}` : "ดูผลประเมิน") +
        (stamp ? `\nลงเวลา: ${stamp}` : "")
      }
      className="-mx-1 flex cursor-pointer flex-col items-start gap-1 rounded-selector px-1 py-1 text-left transition-colors hover:bg-primary/8 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
    >
      <span className="flex items-center gap-0.75" aria-hidden>
        {week.map((iso) => {
          const mark = markOf(data, driver, iso, trainingDays.has(iso));
          return <span key={iso} className={`size-1.75 rounded-full ${mark ? LEVEL_DOT[mark] : "bg-base-300"}`} />;
        })}
      </span>
      <StampChip record={data.checkins.get(req)?.get(refDate)} today={data.today} />
    </button>
  );
}

/**
 * ชิปเวลาลงฝึกของวันอ้างอิง (Bew 7 ธ.ค. 2569 — คอลัมน์นี้ไม่ได้ใช้แค่ประเมินแล้ว ชิปจึงบอกเวลาแทน “ยังไม่ส่ง”)
 * · กำลังฝึก = จุดเต้น + เวลาเริ่ม · เสร็จ = เริ่ม–เสร็จ · ไม่ได้กดเสร็จ = เริ่ม–? · RC ลงแทน = ขอบประ
 * · ไม่มีตำแหน่ง = หมุดขีดฆ่า
 */
function StampChip({ record, today }: { record: CheckinRecord | undefined; today: string }) {
  if (!record) return <span className="px-0.5 text-10-5 leading-4 whitespace-nowrap text-mut/70">ยังไม่ลงเวลา</span>;

  const state = dayState(record, today);
  const start = bangkokTime(record.startAt);
  /* ลงเวลาโดยไม่มี GPS (Bew 11 ธ.ค. 2569) = หมุดขีดฆ่าสีส้มท้ายชิป */
  const noGeo = Boolean(record.startGeoMiss || record.endGeoMiss);
  const tone =
    state === "training"
      ? "bg-primary/10 text-primary"
      : record.endAt
        ? "bg-success/12 text-success"
        : "bg-sla/14 text-sla";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-1.5 text-10-5 leading-4 font-medium whitespace-nowrap tabular-nums ${tone} ${
        record.source === "rc" ? "outline outline-1 -outline-offset-1 outline-dashed outline-current/40" : ""
      }`}
    >
      {state === "training" ? (
        <span aria-hidden className="relative flex size-1.5">
          <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-60" />
          <span className="relative size-1.5 rounded-full bg-current" />
        </span>
      ) : null}
      {state === "training" ? start : `${start}–${record.endAt ? bangkokTime(record.endAt) : "?"}`}
      {noGeo ? <MapPinOff size={10} strokeWidth={2.4} className="text-sla" aria-label="ไม่มีตำแหน่ง" /> : null}
    </span>
  );
}

/** แถบ Alert — ขึ้นเมื่อมีธงที่ยังไม่ติดตาม · ชิปชื่อ + เหตุผลสั้น · กด = ลิ้นชัก */
export function EvalAlertStrip({
  data,
  rows,
  year,
  month,
  onOpen,
}: {
  data: EvalBoardData;
  rows: TraineeRow[];
  year: number;
  month: number;
  onOpen: (driver: TraineeBoardDriver) => void;
}) {
  const flagged = rows.flatMap((row) => {
    const req = evalKeyOf(row.driver);
    if (!req || row.driver.exitedOn) return [];
    if (!activeIn(data, req)) return [];
    const flag = flagOf(data, req, trainingDaysOf(row, year, month));
    return flag ? [{ driver: row.driver, flag }] : [];
  });
  if (!flagged.length) return null;
  flagged.sort((a, b) => (a.flag.level === b.flag.level ? 0 : a.flag.level === "contact" ? -1 : 1));

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-alert-soft/60 px-(--sheet-px) py-2">
      <span className="mr-1 flex items-center gap-1.5 text-12-5 font-semibold text-alert">
        <AlertTriangle size={14} strokeWidth={2} aria-hidden />
        ผลประเมิน {flagged.length} คน
      </span>
      {flagged.map(({ driver, flag }) => (
        <button
          key={driver.requisitionId}
          type="button"
          onClick={() => onOpen(driver)}
          title={flag.reasons.join(" · ")}
          className="flex max-w-72 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-base-100 py-0.5 pr-2.5 pl-1.5 text-12 transition-colors hover:border-primary/40"
        >
          <span aria-hidden className={`size-2 flex-none rounded-full ${LEVEL_DOT[flag.level]}`} />
          <span className="font-medium whitespace-nowrap">{driver.name || driver.drivercode}</span>
          <span className="truncate text-mut">{flag.reasons[0]}</span>
        </button>
      ))}
    </div>
  );
}
