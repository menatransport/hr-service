/**
 * รางวัล พจส. — เกณฑ์ + ตรรกะคำนวณ + ข้อมูลตัวอย่าง
 *
 * ที่มาเกณฑ์: driver-kpi.xlsx (ชีต ลาดกระบัง · สระบุรี + บางประกง) — KPI รายเดือน 7 ข้อ × 1 คะแนน
 * รอบ 1 ม.ค. – 31 ต.ค. ของทุกปี (10 เดือน) เริ่มปีแรก 2569 · เดือนที่ได้ 7/7 นับเป็น 1 เดือน · ระดับตามจำนวนเดือน
 *
 * **ตอนนี้เป็น mock ทั้งหมด** (Bew 21 ธ.ค. 2569 — ข้อ 1 ← ATMS, ข้อ 4 ← MENA NEXT, ข้อ 2,3,5,6,7 ← API
 * ของแต่ละฝ่าย จะต่อทีหลัง) · รูปของ `AwardData` คือรูปที่ loader จริงควรส่งมา แอป MENA GO
 * (`mena-go-lb` `src/data/driverAwardMock.js`) อ่านผลชุดเดียวกันของคนคนนั้น
 *
 * กติกากลางปี (Bew 21 ธ.ค. 2569): **ลาออก = หมดสิทธิ์** · **ย้ายสาขา = นับเดือนที่ผ่านแล้วต่อ**
 */

export type AwardSite = "lkb" | "sbp";
export type KpiMark = "pass" | "fail" | "pending";
export type TierKey = "gold" | "silver" | "bronze" | "rising";

/** ปีแรกของโครงการ (พ.ศ. · Bew 23 ธ.ค. 2569) */
const FIRST_YEAR = 2569;

/** ปีปัจจุบัน (พ.ศ. เวลาไทย) — ก่อนถึงปีแรกของโครงการใช้ปีแรก */
export function currentAwardYear(now = new Date()): number {
  const ce = new Date(now.getTime() + 7 * 3600_000).getUTCFullYear();
  return Math.max(FIRST_YEAR, ce + 543);
}

/** ปีที่เลือกดูได้ ใหม่สุดก่อน — 2569 ถึงปีปัจจุบัน เพิ่มเองเมื่อขึ้นปีใหม่ */
export const awardYears = (current = currentAwardYear()) =>
  Array.from({ length: current - FIRST_YEAR + 1 }, (_, i) => current - i);

export const SITES: { id: AwardSite; label: string; sub: string; branches: string[] }[] = [
  { id: "lkb", label: "ลาดกระบัง", sub: "Mixer", branches: ["ลาดกระบัง"] },
  { id: "sbp", label: "สระบุรี + บางปะกง", sub: "Trailer · Feedmill · Coldchain", branches: ["สระบุรี", "บางปะกง"] },
];

export const MONTHS = [
  { short: "ม.ค.", full: "มกราคม" },
  { short: "ก.พ.", full: "กุมภาพันธ์" },
  { short: "มี.ค.", full: "มีนาคม" },
  { short: "เม.ย.", full: "เมษายน" },
  { short: "พ.ค.", full: "พฤษภาคม" },
  { short: "มิ.ย.", full: "มิถุนายน" },
  { short: "ก.ค.", full: "กรกฎาคม" },
  { short: "ส.ค.", full: "สิงหาคม" },
  { short: "ก.ย.", full: "กันยายน" },
  { short: "ต.ค.", full: "ตุลาคม" },
] as const;

/** ส่งผลเดือน m ภายในวันที่นี้ของเดือนถัดไป */
export interface AwardKpi {
  no: number;
  short: string;
  title: string;
  /** เกณฑ์ข้อย่อย ต้องผ่านครบทุกข้อ (kpi-items-2570.xlsx) — แสดงอย่างเดียว ยังไม่มีผลแยกข้อย่อย */
  subs: string[];
  /** ที่มาของข้อมูล · `auto` = ระบบดึงเอง */
  source: { lkb: string; sbp: string; auto?: boolean };
  dueDay: number;
}

export const KPIS: AwardKpi[] = [
  { no: 1, short: "ทำงาน", title: "มีความสม่ำเสมอในการปฏิบัติงาน", subs: [
    "ปฏิบัติงานไม่น้อยกว่า 27 วันต่อเดือน (ก.พ. 25 วัน)",
    "ลาทุกประเภทรวมไม่เกิน 23 วันต่อปี (นับทั้งปี ไม่ตัดคะแนนรายเดือน)",
  ], source: { lkb: "ATMS", sbp: "ATMS", auto: true }, dueDay: 25 },
  { no: 2, short: "วินัย", title: "มีวินัย มีความรับผิดชอบ ในการทำงาน", subs: [
    "ปฏิบัติตามคำสั่งโดยชอบของผู้บังคับบัญชา",
    "ให้ความร่วมมือในการโอนย้ายงาน",
    "เข้าปฏิบัติงานตรงตามเวลาที่กำหนด",
    "รถพร้อม คนพร้อม (เหตุขัดข้องไม่เกิน 1 ครั้งต่อเดือน)",
    "ไม่ละทิ้งงาน (ลากิจฉุกเฉินไม่เกิน 1 ครั้งต่อเดือน)",
  ], source: { lkb: "หน.ฝ่ายจัดส่ง ลาดกระบัง", sbp: "หน.ฝ่ายจัดส่ง สบ./บป." }, dueDay: 15 },
  { no: 3, short: "น้ำมัน", title: "มีส่วนช่วยในการบริหารต้นทุนเชื้อเพลิง", subs: [
    "ใช้เชื้อเพลิงตามจริง ไม่เกินอัตราที่บริษัทกำหนด",
  ], source: { lkb: "แผนกเชื้อเพลิง 1", sbp: "แผนกข้อมูลฯ เชื้อเพลิง" }, dueDay: 15 },
  { no: 4, short: "ตรวจรถ", title: "ตรวจสภาพรถก่อนใช้งานเสมอ", subs: [
    "ตรวจสภาพรถไม่น้อยกว่า 27 วันต่อเดือน",
  ], source: { lkb: "MENA NEXT", sbp: "MENA NEXT", auto: true }, dueDay: 25 },
  { no: 5, short: "สะอาด", title: "ดูแลรักษาความสะอาด และความพร้อมของรถ", subs: [
    "รอบที่ 1 (วันที่ 1–10) ผ่านการตรวจรถสะอาด",
    "รอบที่ 2 (วันที่ 11–สิ้นเดือน) ผ่านการตรวจรถสะอาด",
  ], source: { lkb: "ฝ่ายยานยนต์ ลาดกระบัง", sbp: "ฝ่ายยานยนต์ สระบุรี" }, dueDay: 15 },
  { no: 6, short: "บริการ", title: "คุณภาพการให้บริการ", subs: [
    "ไม่มีข้อร้องเรียนจากลูกค้า หรือหน่วยงานที่เกี่ยวข้องตลอดเดือน",
  ], source: { lkb: "HR พัฒนาบุคลากรฯ", sbp: "HR พัฒนาบุคลากรฯ" }, dueDay: 15 },
  { no: 7, short: "ปลอดภัย", title: "ความปลอดภัยในการทำงาน", subs: [
    "ขับขี่ด้วยความระมัดระวัง ไม่ใช้ความเร็วเกินกำหนด",
    "ไม่มีอุบัติเหตุที่เป็นฝ่ายผิด",
    "ไม่มีความเสียหายจากความผิดพลาดในการทำงาน",
    "ไม่มีเอกสารรับสภาพหนี้ (NC)",
  ], source: { lkb: "Safety", sbp: "Safety" }, dueDay: 15 },
];

export interface AwardTier {
  key: TierKey;
  label: string;
  months: number;
  amount: number;
  bonus: number;
  newOnly?: boolean;
}

export const TIERS: AwardTier[] = [
  { key: "gold", label: "เหรียญทอง", months: 10, amount: 12000, bonus: 1.5 },
  { key: "silver", label: "เหรียญเงิน", months: 9, amount: 6000, bonus: 1 },
  { key: "bronze", label: "เหรียญทองแดง", months: 8, amount: 4000, bonus: 1 },
  { key: "rising", label: "ดาวรุ่งพุ่งแรง", months: 7, amount: 2000, bonus: 1, newOnly: true },
];

export const LEAVE_LIMIT = 23;

/** คุณสมบัติทั้งปี — ข้อที่ระบบเช็กได้จากตัวเลขมี `check` */
export const qualifications = (year: number) => [
  "ผ่าน KPI รายเดือนครบ 7 ข้อ ตามจำนวนเดือนของระดับรางวัล",
  "ขับขี่ปลอดภัยทั้งปี ไม่มีอุบัติเหตุที่เป็นฝ่ายผิด",
  `ลางานทุกประเภทรวมไม่เกิน ${LEAVE_LIMIT} วัน`,
  `ไม่ได้รับหนังสือเตือนใด ๆ ตั้งแต่ 1 ม.ค. ${year}`,
  "ใช้น้ำมันไม่เกินเรตตลอดปี",
  "ซื่อสัตย์ ไม่มีพฤติกรรมทุจริต",
  "เป็นพนักงานประจำของบริษัท",
  `ดาวรุ่งพุ่งแรง: เฉพาะ พจส. ที่เริ่มงานตั้งแต่ 1 ม.ค. ${year}`,
  "รักษาคุณสมบัติจนถึงวันรับรางวัล (ลาออกก่อน = หมดสิทธิ์ · ย้ายสาขา = นับต่อ)",
];

/* ------------------------------------------------------------------ ข้อมูล */

export interface AwardMonth {
  /** 7 ช่องตาม `KPIS` */
  k: KpiMark[];
  /** เหตุผลของข้อที่ไม่ผ่าน (index ของ KPI → ข้อความ) */
  notes?: Record<number, string>;
}

export interface AwardDriver {
  code: string;
  name: string;
  /** รูปประจำตัวจากทะเบียนประวัติ — ว่าง = ไม่มีรูป */
  photoUrl: string;
  site: AwardSite;
  branch: string;
  /** ลูกค้า */
  fleet: string;
  /** แพล้นท์ */
  plant: string;
  /** ตำแหน่งตามทะเบียน (`Mixer L` · `Mixer S` · …) — ว่างได้ */
  position: string;
  plate: string;
  /** เริ่มงานในรอบนี้ = พจส.ใหม่ (มีสิทธิ์ดาวรุ่ง) */
  isNew: boolean;
  startLabel?: string;
  /** null = ยังไม่เริ่มงาน / ลาออกไปแล้ว */
  months: (AwardMonth | null)[];
  resigned?: { month: number; label: string };
  transfer?: string;
  yearly: { leaveDays: number; faultAccidents: number; warnings: number };
}

export interface AwardData {
  year: number;
  /** index เดือนล่าสุดที่เผยแพร่ไปแอปแล้ว (ต่อสาขา) */
  publishedThrough: Record<AwardSite, number>;
  drivers: AwardDriver[];
}

/* ------------------------------------------------------------------ คำนวณ */

export type MonthState = "pass" | "fail" | "pending" | "none";

export function monthState(m: AwardMonth | null): MonthState {
  if (!m) return "none";
  if (m.k.includes("fail")) return "fail";
  if (m.k.includes("pending")) return "pending";
  return "pass";
}

export type Standing =
  | { kind: "tier"; tier: AwardTier; final: boolean }
  | { kind: "out"; reason: string }
  | { kind: "none"; final: boolean };

export interface DriverSummary {
  passed: number;
  /** เดือนที่ยังลุ้นได้ (รอข้อมูล / ยังไม่ถึง ภายในเดือนที่เลือก) */
  open: number;
  standing: Standing;
  /** อีกกี่เดือนถึงระดับที่ลุ้นได้สูงสุด */
  needMore: number;
  disqualifiers: string[];
}

/** ยังลุ้นอยู่ = ยังมีเดือนรอผล และผลนั้นยังพาไปถึงระดับรางวัลได้ */
export const inContention = ({ standing: st }: DriverSummary) => st.kind === "tier" && !st.final;

/**
 * ระดับที่ได้แล้วจากเดือนที่ผ่านจริง ไม่รวมเดือนที่รอผล — ลุ้นทองแต่ผ่าน 9 เดือน = เหรียญเงิน (Bew 23 ธ.ค. 2569)
 * · null = ยังไม่มีสิทธิ์ระดับไหน
 */
export function securedSummary(d: AwardDriver): DriverSummary | null {
  const sum = summarize(d);
  if (sum.standing.kind !== "tier") return null;
  const tier = TIERS.find((t) => (!t.newOnly || d.isNew) && sum.passed >= t.months);
  return tier ? { ...sum, standing: { kind: "tier", tier, final: true }, needMore: 0 } : null;
}

/** เหตุหมดสิทธิ์ทั้งปีจากตัวเลข — ข้อที่ต้องคนตัดสิน (ทุจริต ฯลฯ) HR ใส่เองตอนต่อของจริง */
export function disqualifiers(d: AwardDriver): string[] {
  const out: string[] = [];
  if (d.resigned) out.push(`ลาออก ${d.resigned.label}`);
  if (d.yearly.faultAccidents > 0) out.push("อุบัติเหตุฝ่ายผิด");
  if (d.yearly.warnings > 0) out.push("ได้หนังสือเตือน");
  if (d.yearly.leaveDays > LEAVE_LIMIT) out.push(`ลาเกิน ${LEAVE_LIMIT} วัน`);
  return out;
}

/**
 * สรุปของคนหนึ่ง ณ สิ้นเดือน `upTo` (0–9) — เดือนหลัง `upTo` ยังลุ้นได้ (ถ้ายังทำงานอยู่)
 * · เดือนที่ “รอข้อมูล” นับเป็นยังลุ้นได้ · จบรอบ (`final`) เมื่อไม่เหลือเดือนลุ้น
 */
export function summarize(d: AwardDriver, upTo = MONTHS.length - 1): DriverSummary {
  let passed = 0;
  let open = 0;
  d.months.forEach((m, i) => {
    if (i > upTo) {
      if (!d.resigned || i < d.resigned.month) open++;
      return;
    }
    const s = monthState(m);
    if (s === "pass") passed++;
    else if (s === "pending") open++;
  });
  const dq = disqualifiers(d);
  const tiers = TIERS.filter((t) => !t.newOnly || d.isNew);
  const best = tiers.find((t) => passed + open >= t.months);
  const final = open === 0;
  const standing: Standing = dq.length
    ? { kind: "out", reason: dq[0] }
    : best
      ? { kind: "tier", tier: best, final }
      : { kind: "none", final };
  return { passed, open, standing, needMore: best ? Math.max(0, best.months - passed) : 0, disqualifiers: dq };
}

export const baht = (n: number) => n.toLocaleString("th-TH");

/* ------------------------------------------------------------------ รายชื่อจริง + ผล KPI ตัวอย่าง */

/** คนหนึ่งคนจากทะเบียนประวัติ (`./roster.ts` `getAwardRoster()`) — ปฏิบัติงานอยู่ + รับรถแล้ว */
export interface AwardRosterDriver {
  code: string;
  name: string;
  photoUrl: string;
  site: AwardSite;
  branch: string;
  fleet: string;
  plant: string;
  position: string;
  plate: string;
  /** วันรับรถ (ไม่มีใช้วันเริ่มงาน) `YYYY-MM-DD` ค.ศ. · ว่าง = ไม่รู้ นับทั้งรอบ */
  startISO: string;
}

/** สุ่มแบบกำหนดผลได้ — ข้อมูลเหมือนเดิมทุกครั้งที่เปิด (server/client ตรงกัน) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

const FAIL_NOTE: Record<number, string[]> = {
  0: ["มาทำงาน 25 วัน", "มาทำงาน 24 วัน", "มาทำงาน 26 วัน"],
  1: ["มาสาย 3 ครั้ง", "ไม่ใส่ชุดฟอร์มตามระเบียบ"],
  2: ["เกินเรท 4%", "เกินเรท 7%"],
  3: ["ตรวจรถขาด 2 วัน", "ตรวจรถขาด 3 วัน"],
  4: ["รถไม่สะอาดตอนสุ่มตรวจ"],
  5: ["ลูกค้าร้องเรียนพฤติกรรม", "ลงสินค้าล่าช้า ลูกค้าแจ้ง"],
  6: ["ใช้ความเร็วเกินกำหนด", "เบรกกะทันหันซ้ำ (GPS)"],
};

/**
 * คนจริง + ผล KPI **ตัวอย่าง** (สุ่มตามรหัส ได้ผลเดิมทุกครั้ง) จนกว่าจะต่อ ATMS / MENA NEXT / API ของแต่ละฝ่าย
 * · เดือนก่อนรับรถ = ยังไม่เริ่ม (`null`) · รับรถหลัง ต.ค. ของปีนั้น = ไม่อยู่ในรอบ
 * · รับรถตั้งแต่ 1 ม.ค. ของปี = พจส.ใหม่ (มีสิทธิ์ดาวรุ่ง)
 */
function rosterDriver(p: AwardRosterDriver, year: number, latest: number, closed: boolean): AwardDriver | null {
  const ce = year - 543;
  const yy = String(year % 100);
  const [sy, sm, sd] = p.startISO.split("-").map(Number);
  const start = !sy || sy < ce ? 0 : sy > ce ? MONTHS.length : sm - 1;
  if (start >= MONTHS.length) return null;
  const isNew = sy === ce;

  const r = rng(hash(p.code) ^ year);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  // คุณภาพของคน — ส่วนใหญ่ดี บางคนพลาดบ่อย
  const q = r();
  const failP = q < 0.45 ? 0.004 : q < 0.8 ? 0.02 : 0.055;

  const months: (AwardMonth | null)[] = MONTHS.map((_, m) => {
    if (m < start || m > latest) return null;
    const notes: Record<number, string> = {};
    const k = KPIS.map((_, ki) => {
      if (!closed && m === latest && ((ki === 3 && r() < 0.1) || (ki === 6 && r() < 0.04))) return "pending" as const;
      if (r() < failP) {
        notes[ki] = pick(FAIL_NOTE[ki]);
        return "fail" as const;
      }
      return "pass" as const;
    });
    return Object.keys(notes).length ? { k, notes } : { k };
  });

  const acc = r() < 0.03 ? 1 : 0;
  const warn = r() < 0.03 ? 1 : 0;
  const leave = r() < 0.05 ? 24 + Math.floor(r() * 6) : Math.floor(r() * 21);

  return {
    code: p.code,
    name: p.name,
    photoUrl: p.photoUrl,
    site: p.site,
    branch: p.branch,
    fleet: p.fleet || "-",
    plant: p.plant || "-",
    position: p.position,
    plate: p.plate || "-",
    isNew,
    startLabel: isNew ? `รับรถ ${sd} ${MONTHS[start].short} ${yy}` : undefined,
    months,
    yearly: { leaveDays: leave, faultAccidents: acc, warnings: warn },
  };
}

/** ข้อมูลปีหนึ่งจากรายชื่อจริง — ปีปัจจุบัน: ผล ม.ค.–ก.ย. เผยแพร่แล้ว · ต.ค. ยังรอข้อ 4 กับข้อ 7 บางคน
 *  ปีก่อน ๆ ปิดแล้ว เผยแพร่ครบทุกเดือน ไม่มีข้อที่รอผล */
export function awardData(roster: AwardRosterDriver[], year: number): AwardData {
  const latest = MONTHS.length - 1;
  const closed = year < currentAwardYear();
  const drivers = roster
    .map((p) => rosterDriver(p, year, latest, closed))
    .filter((d): d is AwardDriver => Boolean(d));
  const published = closed ? latest : latest - 1;
  return { year, publishedThrough: { lkb: published, sbp: published }, drivers };
}
