/**
 * TurnOver › รายงานสรุปปี — โครงตามชีต SUMMARY ของ `Turnover_Data_Final` (HR ส่วนกลาง, 10 ธ.ค. 2569)
 * **ใช้ได้ทั้ง server และ client** (ไม่แตะฐานข้อมูล — ฝั่งอ่านอยู่ `turnover.ts`)
 *
 * ตัวเลขคิดจากทะเบียน พจส. ทั้งหมด (ปัจจุบัน + พ้นสภาพ) · ส่วนที่ระบบไม่มีข้อมูลใช้ค่าจากไฟล์ (`turnover-report-data.ts`):
 * Turnover รายเดือนของปีก่อน ๆ (ไม่มีฐานพนักงานย้อนหลัง) · ตารางแยกลูกค้าและรายได้ของไฟล์ยังไม่ทำ (Bew 10 ธ.ค. 2569)
 *
 * นิยาม (เทียบกับตัวเลขในไฟล์แล้ว — Existing สิ้นปี 2568 ตรงกัน 626 คน):
 * · อยู่ในฐาน ณ วัน D = เริ่มงาน ≤ D และยังไม่พ้นสภาพ (ทุกแบบ) ภายในวัน D
 * · ต้นเดือน = ฐาน ณ สิ้นเดือนก่อน · ปลายเดือน = ฐาน ณ สิ้นเดือน · ลาออก = พ้นสภาพแบบ `resign` (ไม่นับย้ายไปรถร่วม/พจส.)
 * · Turnover รายเดือน = ลาออกในเดือน ÷ เฉลี่ย(ต้น, ปลาย) · สะสม = ลาออกทั้งปี ÷ เฉลี่ย(เฉลี่ยต้นเดือน, เฉลี่ยปลายเดือน)
 * · New Joiner = เริ่มงานในปี · Existing = อยู่ในฐาน ณ 31 ธ.ค. ปีก่อน · คนที่ย้ายไปรถร่วม/พจส. ไม่อยู่ในสองกลุ่มนี้
 * · Retention รายเดือน = คนในกลุ่ม (ที่เริ่มแล้ว) ที่ยังอยู่ ณ สิ้นเดือน ÷ คนในกลุ่มที่เริ่มแล้ว
 * · ตัวเลขรายเดือน (%) คิดเฉพาะเดือนที่ปิดแล้ว · จำนวนคนรายเดือนนับถึงวันนี้
 * · **เลือกปีได้** (10 ธ.ค. 2569 เตรียมข้ามปี) — ปีก่อนหน้า = ปิดครบ 12 เดือน นับถึง 31 ธ.ค. ปีนั้น (`asOf`)
 *   ปีที่ระบบคิดได้เริ่ม `TR_FIRST_SYSTEM_YEAR` (2569) · 1.2 = ปีก่อน 2569 จากไฟล์ + ตั้งแต่ 2569 จากระบบ
 */

import type { ExitType } from "@/app/recruitment/_lib/resign-reasons/types";
import type { DriverExitKind } from "@/app/recruitment/_lib/drivers/types";

import type { ToGroup } from "./turnover-shared";

type Num = number | null;

/* ------------------------------------------------------------------ input */

export interface TrDriver {
  group: ToGroup;
  startDateISO: string;
  exit: { dateISO: string; kind: DriverExitKind; exitType: ExitType | ""; category: string } | null;
}

/* ------------------------------------------------------------------ output */

export interface TrRateRow {
  name: string;
  start: Num;
  end: Num;
  exits: number;
  rate: Num;
  avg: Num;
  months: Num[];
}

export interface TrRetentionRow {
  name: string;
  base: number;
  remain: number;
  exits: number;
  turnover: Num;
  retention: Num;
  months: Num[];
}

export interface TrCountRow {
  name: string;
  total: number;
  rate: Num;
  months: number[];
}

export interface TrBandRow {
  name: string;
  exits: number;
  /** สัดส่วนต่อช่วงอายุงาน ตาม `TR_TENURE_BANDS` */
  pct: Num[];
}

export interface TrCategoryBlock {
  name: string;
  rows: { name: string; total: number; months: number[] }[];
  total: number;
  months: number[];
}

/** ส่วนที่ใช้ค่าจากไฟล์ HR */
export interface TrFileData {
  yearly: { year: string; months: Num[]; avg: Num }[];
}

export interface TrReport {
  /** ปี ค.ศ. */
  year: number;
  /** จำนวนเดือนที่ปิดแล้ว (ตัวเลข % มีถึงเดือนนี้) */
  closed: number;
  kpi: {
    avgHeadcount: Num;
    exits: number;
    rate: Num;
    monthlyAvg: Num;
    newJoin: number;
    newRemain: number;
    newExits: number;
    newTurnover: Num;
    newRetention: Num;
    existing: number;
    existingRemain: number;
    existingExits: number;
    existingTurnover: Num;
    existingRetention: Num;
  };
  /** แถวละประเภทรถ (ลำดับ `TYPE_ORDER`) + แถวรวมท้าย */
  rate: TrRateRow[];
  newJoiner: TrRetentionRow[];
  existing: TrRetentionRow[];
  /** Turnover รายเดือนทุกประเภทรถ — ปีก่อน ๆ จากไฟล์ + ปีนี้จากระบบ */
  yearly: { year: string; months: Num[]; avg: Num; source: "file" | "system" }[];
  categories: { mixer: TrCategoryBlock; other: TrCategoryBlock; labels: { key: string; label: string }[] };
  categoryByType: { name: string; total: number; pct: Num[] }[];
  voluntary: TrCountRow[];
  involuntary: TrCountRow[];
  /** ลาออกที่ยังไม่ระบุประเภท (ไม่อยู่ในสองตารางบน) */
  untyped: number;
  /** ประเภทรถ 6 กลุ่มตามลำดับไฟล์ + รวม */
  tenureByType: TrBandRow[];
  /** อายุงานตอนออก × เดือน × (Mixer, อื่น) — ทั้งหมด / เฉพาะคนที่เริ่มงานในปี */
  tenureMonthly: { all: TrTenureMonthly; newbie: TrTenureMonthly };
}

export interface TrTenureMonthly {
  rows: { band: string; total: number; mixer: number[]; other: number[] }[];
  total: number;
}

/* ------------------------------------------------------------------ ปี */

/** ปีแรก (ค.ศ.) ที่รายงานคิดจากทะเบียนในระบบ — ปีก่อนหน้ามีแค่ % รายเดือนจากไฟล์ HR */
export const TR_FIRST_SYSTEM_YEAR = 2026;

/** ปีที่เลือกได้ (ค.ศ.) — 2569 ถึงปีนี้ ใหม่สุดก่อน */
export function trYearOptions(todayISO: string): number[] {
  const cur = Number(todayISO.slice(0, 4));
  const out: number[] = [];
  for (let y = cur; y >= TR_FIRST_SYSTEM_YEAR; y--) out.push(y);
  return out;
}

/** ปีเริ่มต้น — เดือน ม.ค. ยังไม่มีเดือนที่ปิด (รายงานว่าง) จึงเปิดปีก่อนแทน */
export function trDefaultYear(todayISO: string): number {
  const cur = Number(todayISO.slice(0, 4));
  return todayISO.slice(5, 7) === "01" && cur - 1 >= TR_FIRST_SYSTEM_YEAR ? cur - 1 : cur;
}

/** `?year=` (พ.ศ. หรือ ค.ศ.) → ปี ค.ศ. ที่เลือกได้ · ค่าแปลก/ไม่มี = `trDefaultYear` */
export function trYearOf(param: unknown, todayISO: string): number {
  const n = Number(param);
  const ce = n > 2400 ? n - 543 : n;
  return trYearOptions(todayISO).includes(ce) ? ce : trDefaultYear(todayISO);
}

/* ------------------------------------------------------------------ ป้าย */

export const TR_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."] as const;
export const TR_TENURE_BANDS = ["1 - 3 วัน", "4 - 10 วัน", "11 - 15 วัน", "16 - 30 วัน", "31 - 90 วัน", "3 - 6 เดือน", "6 เดือน - 1 ปี", "1 - 3 ปี", "มากกว่า 3 ปี"] as const;
const BAND_MAX = [3, 10, 15, 30, 90, 180, 365, 1095, Infinity];

/** ชื่อประเภทรถตามไฟล์ */
const TYPE_LABEL: Record<ToGroup, string> = {
  "Mixer L": "Mixer L",
  "Mixer S": "Mixer S",
  "Trailer ตู้": "Trailer TDM",
  "Trailer ปูนผง": "Trailer ปูนผง",
  "Feed mill": "Feedmill",
  "Cold Chain": "Coldchain",
  "อื่น ๆ": "อื่น ๆ",
};
/** ลำดับกลุ่มทุกตาราง (Bew 10 ธ.ค. 2569 ตามไฟล์) — Mixer L · Mixer S · Trailer TDM · Trailer ปูนผง · Feedmill · Coldchain */
const TYPE_ORDER = ["Mixer L", "Mixer S", "Trailer TDM", "Trailer ปูนผง", "Feedmill", "Coldchain"];
/** สาขาลาดกระบัง = งานโม่อย่างเดียว (Bew 22 ธ.ค. 2569) */
export const TR_MIXER_TYPES = ["Mixer L", "Mixer S"];
/** ชื่อสองกลุ่ม `mixer` / `other` ของ 4.1 · 5.2 · 5.3 — `mixerOnly` = แยก Mixer L / Mixer S แทน Mixer / Trailer */
export const trSplit = (mixerOnly: boolean): [string, string] => (mixerOnly ? ["Mixer L", "Mixer S"] : ["Mixer", "Trailer"]);
const isMixer = (d: TrDriver) => d.group === "Mixer L" || d.group === "Mixer S";

const typeOf = (d: TrDriver) => TYPE_LABEL[d.group];

function bandIndex(days: number): number {
  return BAND_MAX.findIndex((m) => days <= m);
}

/* ------------------------------------------------------------------ วันที่ */

const pad = (n: number) => String(n).padStart(2, "0");
/** วันสุดท้ายของเดือน `m` (0–11) · `m = -1` = 31 ธ.ค. ปีก่อน */
function monthEnd(year: number, m: number): string {
  const d = new Date(Date.UTC(year, m + 1, 0));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const activeAt = (d: TrDriver, day: string) => Boolean(d.startDateISO) && d.startDateISO <= day && (!d.exit || d.exit.dateISO > day);
const isResign = (d: TrDriver) => d.exit?.kind === "resign";
const resignedIn = (d: TrDriver, from: string, to: string) => isResign(d) && d.exit!.dateISO >= from && d.exit!.dateISO <= to;

const mean = (xs: Num[]): Num => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};
const div = (a: number, b: number): Num => (b > 0 ? a / b : null);
/** หารด้วยฐานพนักงาน — ฐานเฉลี่ยไม่ถึง 1 คน (เช่น DHL ที่ไม่มีคนประจำ) % ไม่มีความหมาย */
const perHead = (a: number, hc: number): Num => (hc >= 1 ? a / hc : null);

/* ------------------------------------------------------------------ คิด */

/**
 * `categories` = หมวดสาเหตุจาก Reason Code Master (อักษรนำของรหัส)
 * · `year` = ปี ค.ศ. ที่ดู (ค่าตั้งต้น = ปีของ `todayISO`) · ปีก่อนหน้า = ปิดครบ 12 เดือน นับถึง 31 ธ.ค.
 * · `mixerOnly` = สาขาลาดกระบัง: ทุกตารางมีแค่ Mixer L · Mixer S และคู่ `mixer`/`other` = Mixer L/Mixer S (`drivers` ต้องเหลือแต่งานโม่)
 * · `history` = เติมปีก่อน ๆ ของระบบลง `yearly` (ภายในเรียกตัวเองด้วย `false`)
 */
export function buildTurnoverReport(
  drivers: readonly TrDriver[],
  todayISO: string,
  file: TrFileData,
  categories: readonly { prefix: string; label: string }[],
  year = Number(todayISO.slice(0, 4)),
  history = true,
  mixerOnly = false,
): TrReport {
  const typeOrder = mixerOnly ? TR_MIXER_TYPES : TYPE_ORDER;
  const inFirst = mixerOnly ? (d: TrDriver) => d.group === "Mixer L" : isMixer;
  const CATEGORY_LABELS = new Map(categories.map((c) => [c.prefix, c.label]));
  const past = year < Number(todayISO.slice(0, 4));
  /** วันที่นับถึง — ปีนี้ = วันนี้ · ปีก่อน = 31 ธ.ค. ปีนั้น */
  const asOf = past ? `${year}-12-31` : todayISO;
  const yearStart = `${year}-01-01`;
  const prevEnd = monthEnd(year, -1);
  const curMonth = Number(asOf.slice(5, 7)) - 1;
  const closed = past ? 12 : curMonth; // เดือน 0..closed-1 ปิดแล้ว
  const ends = TR_MONTHS.map((_, m) => monthEnd(year, m));
  const starts = TR_MONTHS.map((_, m) => `${year}-${pad(m + 1)}-01`);
  /** ช่วงที่นับจำนวนคน: ถึงวันนี้ */
  const countTo = (m: number) => (m === curMonth ? asOf : ends[m]);
  const countable = (m: number) => m <= curMonth;

  const rateRow = (name: string, ds: readonly TrDriver[]): TrRateRow => {
    const st: number[] = [];
    const en: number[] = [];
    const months: Num[] = TR_MONTHS.map((_, m) => {
      if (m >= closed) return null;
      const s = ds.filter((d) => activeAt(d, m === 0 ? prevEnd : ends[m - 1])).length;
      const e = ds.filter((d) => activeAt(d, ends[m])).length;
      st.push(s);
      en.push(e);
      return perHead(ds.filter((d) => resignedIn(d, starts[m], ends[m])).length, (s + e) / 2);
    });
    const start = mean(st);
    const end = mean(en);
    /* ฐานเฉลี่ยทั้งปีไม่ถึง 1 คน (เช่น DHL) — % รายเดือนไม่มีความหมาย */
    if (start != null && end != null && (start + end) / 2 < 1) months.fill(null);
    const exits = ds.filter((d) => resignedIn(d, yearStart, ends[Math.max(0, closed - 1)])).length;
    return {
      name,
      start,
      end,
      exits: closed ? exits : 0,
      rate: start != null && end != null ? perHead(exits, (start + end) / 2) : null,
      avg: mean(months),
      months,
    };
  };

  /** กลุ่ม New Joiner / Existing — `ds` = คนในกลุ่มทั้งหมด */
  const retentionRow = (name: string, ds: readonly TrDriver[], existing: boolean): TrRetentionRow => {
    const inCohort = ds.filter((d) => d.exit?.kind !== "transfer" && d.exit?.kind !== "pjs");
    const turnovers: Num[] = [];
    const months: Num[] = TR_MONTHS.map((_, m) => {
      if (m >= closed) return null;
      const started = existing ? inCohort : inCohort.filter((d) => d.startDateISO <= ends[m]);
      const s = inCohort.filter((d) => activeAt(d, m === 0 ? prevEnd : ends[m - 1])).length;
      const e = started.filter((d) => activeAt(d, ends[m])).length;
      turnovers.push(perHead(inCohort.filter((d) => resignedIn(d, starts[m], ends[m])).length, (s + e) / 2));
      return div(e, started.length);
    });
    const remain = inCohort.filter((d) => !d.exit || d.exit.dateISO > asOf).length;
    const exits = inCohort.filter((d) => isResign(d) && d.exit!.dateISO <= asOf).length;
    return { name, base: inCohort.length, remain, exits, turnover: mean(turnovers), retention: div(remain, inCohort.length), months };
  };

  /** แถวละประเภทรถตาม `TYPE_ORDER` + แถวรวม (กลุ่ม “อื่น ๆ” ไม่อยู่ในรายงาน) */
  function grouped<T>(ds: readonly TrDriver[], make: (name: string, ds: TrDriver[]) => T) {
    const scoped = ds.filter((d) => d.group !== "อื่น ๆ");
    return [...typeOrder.map((k) => make(k, scoped.filter((d) => typeOf(d) === k))), make("รวม", scoped)];
  }

  const newJoiners = drivers.filter((d) => d.startDateISO >= yearStart && d.startDateISO <= asOf);
  const existing = drivers.filter((d) => activeAt(d, prevEnd));
  const rate = grouped(drivers, rateRow);
  const newJoiner = grouped(newJoiners, (n, ds) => retentionRow(n, ds, false));
  const existingRows = grouped(existing, (n, ds) => retentionRow(n, ds, true));
  const total = <T extends { name: string }>(rows: T[]) => rows[rows.length - 1];
  const rt = total(rate);
  const nj = total(newJoiner);
  const ex = total(existingRows);

  /* ---------- ลาออกในปี (นับถึงวันนี้) */
  const leavers = drivers.filter((d) => resignedIn(d, yearStart, asOf));

  const countRow = (name: string, ds: TrDriver[], all: TrDriver[]): TrCountRow => {
    const months = TR_MONTHS.map((_, m) => (countable(m) ? ds.filter((d) => d.exit!.dateISO >= starts[m] && d.exit!.dateISO <= countTo(m)).length : 0));
    const base = rateRow(name, all);
    const avgHc = base.start != null && base.end != null ? (base.start + base.end) / 2 : 0;
    return { name, total: ds.length, rate: perHead(ds.length, avgHc), months };
  };
  const byType = (pick: (d: TrDriver) => boolean) =>
    grouped(leavers.filter(pick), (n, ds) =>
      countRow(n, ds, n === "รวม" ? drivers.filter((d) => d.group !== "อื่น ๆ") : drivers.filter((d) => typeOf(d) === n)),
    );
  const voluntary = byType((d) => d.exit!.exitType === "vol" || d.exit!.exitType === "disap");
  const involuntary = byType((d) => d.exit!.exitType === "inv");
  const untyped = leavers.filter((d) => !d.exit!.exitType && d.group !== "อื่น ๆ").length;

  /* ---------- หมวดสาเหตุ */
  const catKeys = [...new Set(leavers.map((d) => d.exit!.category || ""))];
  const category = (block: string, ds: TrDriver[], labels: Map<string, string>): TrCategoryBlock => {
    const monthsOf = (xs: TrDriver[]) => TR_MONTHS.map((_, m) => (countable(m) ? xs.filter((d) => d.exit!.dateISO >= starts[m] && d.exit!.dateISO <= countTo(m)).length : 0));
    const keys = [...labels.keys(), ...(catKeys.includes("") ? [""] : [])];
    const rows = keys.map((k) => {
      const xs = ds.filter((d) => (d.exit!.category || "") === k);
      return { name: k ? `${k} · ${labels.get(k) ?? ""}` : "ยังไม่ระบุรหัส", total: xs.length, months: monthsOf(xs) };
    });
    return { name: block, rows, total: ds.length, months: monthsOf(ds) };
  };

  /* ---------- อายุงาน */
  const tenureOf = (d: TrDriver) => {
    const ms = Date.parse(`${d.exit!.dateISO}T00:00:00Z`) - Date.parse(`${d.startDateISO}T00:00:00Z`);
    return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : null;
  };
  const bandRow = (name: string, ds: TrDriver[]): TrBandRow => {
    const known = ds.map(tenureOf).filter((t): t is number => t != null);
    const counts = TR_TENURE_BANDS.map(() => 0);
    for (const t of known) counts[bandIndex(t)]++;
    return { name, exits: ds.length, pct: counts.map((c) => div(c, known.length)) };
  };
  const tenureMonthly = (ds: TrDriver[]): TrTenureMonthly => {
    const rows = TR_TENURE_BANDS.map((band) => ({ band, total: 0, mixer: TR_MONTHS.map(() => 0), other: TR_MONTHS.map(() => 0) }));
    let n = 0;
    for (const d of ds) {
      const t = tenureOf(d);
      if (t == null) continue;
      const r = rows[bandIndex(t)];
      const m = Number(d.exit!.dateISO.slice(5, 7)) - 1;
      (inFirst(d) ? r.mixer : r.other)[m]++;
      r.total++;
      n++;
    }
    return { rows, total: n };
  };

  /* ไฟล์ = เฉพาะปีก่อนที่ระบบคิดได้ · ตั้งแต่ 2569 คิดจากระบบทุกปีจนถึงปีที่ดู */
  const systemYear = (y: number) => {
    const r = y === year ? rt : buildTurnoverReport(drivers, todayISO, { yearly: [] }, categories, y, false).rate.at(-1)!;
    return { year: String(y + 543), months: r.months, avg: r.avg, source: "system" as const };
  };
  const yearly = [
    ...file.yearly
      .filter((y) => Number(y.year) - 543 < Math.min(year, TR_FIRST_SYSTEM_YEAR))
      .map((y) => ({ ...y, source: "file" as const })),
    ...(history ? Array.from({ length: Math.max(0, year - TR_FIRST_SYSTEM_YEAR) }, (_, i) => systemYear(TR_FIRST_SYSTEM_YEAR + i)) : []),
    systemYear(year),
  ];

  return {
    year,
    closed,
    kpi: {
      avgHeadcount: rt.start != null && rt.end != null ? (rt.start + rt.end) / 2 : null,
      exits: rt.exits,
      rate: rt.rate,
      monthlyAvg: rt.avg,
      newJoin: nj.base,
      newRemain: nj.remain,
      newExits: nj.exits,
      newTurnover: nj.turnover,
      newRetention: nj.retention,
      existing: ex.base,
      existingRemain: ex.remain,
      existingExits: ex.exits,
      existingTurnover: ex.turnover,
      existingRetention: ex.retention,
    },
    rate,
    newJoiner,
    existing: existingRows,
    yearly,
    categories: {
      mixer: category(mixerOnly ? "Mixer L" : "Mixer L - Mixer S", leavers.filter(inFirst), CATEGORY_LABELS),
      other: category(mixerOnly ? "Mixer S" : "Trailer TDM - Trailer ปูนผง - Feedmill - Coldchain", leavers.filter((d) => !inFirst(d) && d.group !== "อื่น ๆ"), CATEGORY_LABELS),
      labels: [...CATEGORY_LABELS.entries()].map(([key, label]) => ({ key, label })),
    },
    categoryByType: grouped(leavers, (name, ds) => ({
      name,
      total: ds.length,
      pct: [...CATEGORY_LABELS.keys()].map((k) => div(ds.filter((d) => d.exit!.category === k).length, ds.length)),
    })),
    voluntary,
    involuntary,
    untyped,
    tenureByType: grouped(leavers, bandRow),
    tenureMonthly: {
      all: tenureMonthly(leavers),
      newbie: tenureMonthly(leavers.filter((d) => d.startDateISO >= yearStart)),
    },
  };
}

/* ------------------------------------------------------------------ รูปแบบตัวเลข */

/** แบบเดียวกับไฟล์: `0%` · ค่าน้อยกว่า 10% แสดงทศนิยม 1 ตำแหน่ง */
export function trPct(v: Num | undefined, digits?: number): string {
  if (v == null || !Number.isFinite(v)) return "-";
  const p = v * 100;
  const d = digits ?? (p !== 0 && Math.abs(p) < 10 ? 1 : 0);
  return `${p.toLocaleString("th-TH", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
}

export const trNum = (v: Num | undefined, digits = 0) =>
  v == null ? "-" : v.toLocaleString("th-TH", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
