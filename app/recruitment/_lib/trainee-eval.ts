/**
 * แบบประเมินฝึกงานรายวัน (ลิงก์ภายนอก · 1 ธ.ค. 2569) — **ไฟล์กลางของทั้งสองฝั่ง** (client-safe)
 * brief: `app/recruitment/_docs/2026-12-01-trainee-daily-eval.md`
 *
 * แทน Google Form “รายงานผลการฝึกงานประจำวัน” — คนขับที่อยู่ขั้น **ฝึกงาน** ได้ลิงก์ส่วนตัว
 * `/recruitment/eval/{token}` (ไม่ต้องล็อกอิน) ชื่อ/ตำแหน่ง/ครูฝึก/วันที่ฝึกเติมให้เอง ·
 * ส่งได้วันละหนึ่งคำตอบ (ส่งซ้ำ = แก้) เฉพาะ **วันนี้/เมื่อวาน** · RC เห็นผลบนตารางสถานะฝึกงาน
 *
 * - **ชุดคำถามไม่ฝังในโค้ด** — อยู่ใน `trainee_eval_forms` แบบมีเวอร์ชัน (`trainee-eval-form-store.ts`)
 *   ไฟล์นี้มีแค่รูปของมัน + ตัวตรวจ · ชุดตั้งต้น v1 อยู่ที่ `trainee-eval-default.ts`
 * - `key` ของคำถาม / `id` ของตัวเลือก **คงที่ตลอด** (สุ่มตอนสร้าง) คำตอบข้ามเวอร์ชันจึงเทียบกันได้ ·
 *   ลบ = ปิด (`active: false`) ไม่ลบจริง
 * - กติกาที่ต้องรู้ความหมาย ใช้ **tag บนตัวเลือก** ไม่อ้างข้อความ: `none` · `noDrive` · คำถาม `trend`
 * - ระดับของวัน (`ok` / `watch` / `contact`) คิดตอนบันทึก (`evalLevel()`) แล้วเก็บไว้กับคำตอบ
 */

export type EvalLevel = "ok" | "watch" | "contact";
export type EvalKind = "single" | "multi" | "text";
/** `none` = “ไม่มี/เข้าใจแล้ว” ล้างข้ออื่นในคำถามหลายข้อ · `noDrive` = วันนั้นไม่ได้ขับ (นับติดกัน) */
export type EvalTag = "none" | "noDrive";

export const EVAL_LEVELS: EvalLevel[] = ["ok", "watch", "contact"];
export const EVAL_TAGS: EvalTag[] = ["none", "noDrive"];

export const LEVEL_LABEL: Record<EvalLevel, string> = { ok: "ปกติ", watch: "เฝ้าดู", contact: "ต้องติดต่อ" };
export const TAG_LABEL: Record<EvalTag, string> = { none: "ไม่มี (ล้างข้ออื่น)", noDrive: "ไม่ได้ขับ" };
export const KIND_LABEL: Record<EvalKind, string> = { single: "เลือกข้อเดียว", multi: "เลือกได้หลายข้อ", text: "ข้อความ" };

/** สีของระดับ — token ของระบบเท่านั้น (จุด · ชิป) · `missing` = วันฝึกที่ยังไม่ส่ง */
export const LEVEL_DOT: Record<EvalLevel | "missing", string> = {
  ok: "bg-success",
  watch: "bg-sla",
  contact: "bg-alert",
  missing: "border border-dashed border-mut/60 bg-transparent",
};
export const LEVEL_CHIP: Record<EvalLevel | "missing", string> = {
  ok: "bg-success/12 text-success",
  watch: "bg-sla/14 text-sla",
  contact: "bg-alert/12 text-alert",
  missing: "bg-base-200 text-mut",
};

export interface EvalOption {
  /** คงที่ตลอดทุกเวอร์ชัน — คำตอบเก็บค่านี้ ไม่ใช่ข้อความ */
  id: string;
  label: string;
  level: EvalLevel;
  tags?: EvalTag[];
  active: boolean;
}

export interface EvalQuestion {
  key: string;
  label: string;
  kind: EvalKind;
  required: boolean;
  active: boolean;
  /** เลือก/หลายข้อ — ข้อความไม่มีตัวเลือก */
  options: EvalOption[];
  /** ลำดับตัวเลือก = ดี→แย่ · ตอบแย่ลงกว่าคำตอบก่อนหน้า = เฝ้าดู (เลือกข้อเดียวเท่านั้น) */
  trend?: boolean;
  /** หลายข้อ: เลือก (ไม่นับ `none`) ตั้งแต่กี่ข้อขึ้นไป = เฝ้าดู · ว่าง = ไม่ใช้ */
  watchAt?: number;
  /** ข้อความ: พิมพ์มา = ระดับนี้ · ว่าง = ปกติ */
  answeredLevel?: EvalLevel;
}

/** หนึ่งเวอร์ชันของชุดคำถาม — `version` 0 = Google Form เดิม (นำเข้า) */
export interface EvalForm {
  version: number;
  status: "draft" | "published" | "legacy";
  questions: EvalQuestion[];
  publishedAt: string;
  publishedBy: string;
  updatedAt: string;
  updatedBy: string;
}

/** `GET …/trainee-evals/form` */
export interface EvalFormState {
  published: EvalForm;
  draft: EvalForm | null;
  versions: { version: number; status: EvalForm["status"]; publishedAt: string; publishedBy: string; questions: number }[];
}

/** คำตอบ: key คำถาม → id ตัวเลือก (ข้อเดียว) · id[] (หลายข้อ) · ข้อความ */
export type EvalAnswers = Record<string, string | string[]>;

/** สำเนาคำถาม ณ ตอนตอบ — คำตอบเก่ายังอ่านถูกแม้คำถามถูกแก้ทีหลัง (แบบ `questionSnapshot` ของใบสมัคร) */
export interface EvalSnapshotQuestion {
  key: string;
  label: string;
  kind: EvalKind;
  options: { id: string; label: string; level: EvalLevel }[];
}

/** คำตอบหนึ่งวันตามที่หน้าจอแอดมินเห็น (`GET /api/recruitment/trainee-evals`) */
export interface EvalRecord {
  id: string;
  requisitionId: string;
  drivercode: string;
  date: string;
  trainingDay: number | null;
  formVersion: number;
  snapshot: EvalSnapshotQuestion[];
  answers: EvalAnswers;
  level: EvalLevel;
  flags: string[];
  source: "link" | "import";
  /** ส่งครั้งแรก — `updatedAt` = บันทึกล่าสุด (ส่งซ้ำ = แก้) */
  submittedAt: string;
  updatedAt: string;
  editCount: number;
  ack: { by: string; at: string; note: string } | null;
}

export interface EvalLinkView {
  requisitionId: string;
  token: string;
  createdAt: string;
  createdBy: string;
}

export interface EvalMonth {
  month: string;
  /** ตั้งแต่ 7 วันก่อนต้นเดือน ถึงสิ้นเดือน — จุด 7 วันต้นเดือนจึงครบ */
  from: string;
  evals: EvalRecord[];
  links: EvalLinkView[];
  formVersion: number;
}

/** ข้อมูลหน้าคนขับ (`/recruitment/eval/{token}`) */
export interface EvalPortalData {
  token: string;
  name: string;
  position: string;
  plant: string;
  trainer: string;
  today: string;
  yesterday: string;
  /** วันฝึกที่เท่าไรของแต่ละวัน — นับ `ฝ` ก่อนวันนั้น + 1 */
  trainingDay: Record<string, number>;
  form: { version: number; questions: EvalQuestion[] };
  /** คำตอบที่ส่งไว้แล้วของวันนี้/เมื่อวาน — ส่งซ้ำ = แก้ · `submittedAt` = เวลาบันทึกล่าสุด */
  answers: Record<string, { answers: EvalAnswers; submittedAt: string } | undefined>;
}

export const evalPath = (token: string) => `/recruitment/eval/${token}`;

/** จำกัดการส่งต่อ token ต่อชั่วโมง */
export const EVAL_RATE_PER_HOUR = 20;
export const EVAL_TEXT_MAX = 500;
const LABEL_MAX = 200;
const MAX_QUESTIONS = 30;
const MAX_OPTIONS = 20;
const KEY_RE = /^[a-z0-9]{4,16}$/;

/** id สุ่มสำหรับคำถาม/ตัวเลือกใหม่ (หน้าแก้ชุดคำถาม) */
export function newEvalKey(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("") + Date.now().toString(36).slice(-2);
}

/* --------------------------------------------------------------- วันที่ (กรุงเทพฯ) */

export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ก่อนเที่ยง (เวลาไทย) เลือก “เมื่อวาน” ไว้ให้ — คนขับส่วนใหญ่รายงานตอนเช้าของวันถัดไป */
export function defaultEvalDate(today: string, yesterday: string, now = new Date()): string {
  const hour = (now.getUTCHours() + 7) % 24;
  return hour < 12 ? yesterday : today;
}

/* ------------------------------------------------------------------ ตรวจชุดคำถาม */

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const isLevel = (v: unknown): v is EvalLevel => typeof v === "string" && (EVAL_LEVELS as string[]).includes(v);

export class EvalFormError extends Error {}

/**
 * ตรวจชุดคำถามที่หน้าแก้ส่งมา — คืนชุดที่สะอาดแล้ว หรือโยน `EvalFormError`
 *
 * `previous` = ชุดที่เผยแพร่ล่าสุด: **key/id ที่เคยมีต้องอยู่ครบ** (ลบไม่ได้ ปิดได้) · ชนิดคำถามเดิมเปลี่ยนไม่ได้
 * (คำตอบเก่าจะอ่านผิด) · ข้อที่ใช้งานอยู่ต้องมีอย่างน้อยหนึ่งข้อ
 */
export function cleanQuestions(input: unknown, previous: EvalQuestion[]): EvalQuestion[] {
  if (!Array.isArray(input)) throw new EvalFormError("ชุดคำถามไม่ถูกต้อง");
  if (input.length > MAX_QUESTIONS) throw new EvalFormError(`คำถามได้ไม่เกิน ${MAX_QUESTIONS} ข้อ`);

  const prevByKey = new Map(previous.map((q) => [q.key, q]));
  const seenKeys = new Set<string>();
  const out: EvalQuestion[] = [];

  for (const [i, raw] of input.entries()) {
    const q = (raw ?? {}) as Record<string, unknown>;
    const no = i + 1;
    const key = str(q.key);
    if (!KEY_RE.test(key) || seenKeys.has(key)) throw new EvalFormError(`ข้อ ${no}: รหัสคำถามไม่ถูกต้อง`);
    seenKeys.add(key);

    const kind = q.kind === "single" || q.kind === "multi" || q.kind === "text" ? q.kind : null;
    if (!kind) throw new EvalFormError(`ข้อ ${no}: ชนิดคำถามไม่ถูกต้อง`);
    const prev = prevByKey.get(key);
    if (prev && prev.kind !== kind) throw new EvalFormError(`ข้อ ${no}: เปลี่ยนชนิดของคำถามที่เคยใช้แล้วไม่ได้ — เพิ่มข้อใหม่แทน`);

    const label = str(q.label).slice(0, LABEL_MAX);
    if (!label) throw new EvalFormError(`ข้อ ${no}: ยังไม่ได้พิมพ์คำถาม`);

    const question: EvalQuestion = {
      key,
      label,
      kind,
      required: kind === "text" ? q.required === true : q.required !== false,
      active: q.active !== false,
      options: [],
    };

    if (kind === "text") {
      if (isLevel(q.answeredLevel) && q.answeredLevel !== "ok") question.answeredLevel = q.answeredLevel;
    } else {
      const rawOptions = Array.isArray(q.options) ? q.options : [];
      if (rawOptions.length > MAX_OPTIONS) throw new EvalFormError(`ข้อ ${no}: ตัวเลือกได้ไม่เกิน ${MAX_OPTIONS} ข้อ`);
      const seenIds = new Set<string>();
      for (const [j, rawOpt] of rawOptions.entries()) {
        const o = (rawOpt ?? {}) as Record<string, unknown>;
        const id = str(o.id);
        if (!KEY_RE.test(id) || seenIds.has(id)) throw new EvalFormError(`ข้อ ${no} ตัวเลือก ${j + 1}: รหัสไม่ถูกต้อง`);
        seenIds.add(id);
        const optLabel = str(o.label).slice(0, LABEL_MAX);
        if (!optLabel) throw new EvalFormError(`ข้อ ${no} ตัวเลือก ${j + 1}: ยังไม่ได้พิมพ์ข้อความ`);
        const tags = Array.isArray(o.tags) ? EVAL_TAGS.filter((t) => (o.tags as unknown[]).includes(t)) : [];
        question.options.push({
          id,
          label: optLabel,
          level: isLevel(o.level) ? o.level : "ok",
          ...(tags.length ? { tags } : {}),
          active: o.active !== false,
        });
      }
      for (const old of prev?.options ?? []) {
        if (!seenIds.has(old.id)) throw new EvalFormError(`ข้อ ${no}: ลบตัวเลือก “${old.label}” ไม่ได้ — ปิดไว้แทน`);
      }
      if (question.active && question.options.filter((o) => o.active).length < 2) {
        throw new EvalFormError(`ข้อ ${no}: ต้องมีตัวเลือกที่เปิดอยู่อย่างน้อย 2 ข้อ`);
      }
      if (kind === "single" && q.trend === true) question.trend = true;
      const watchAt = Number(q.watchAt);
      if (kind === "multi" && Number.isInteger(watchAt) && watchAt >= 1 && watchAt <= MAX_OPTIONS) question.watchAt = watchAt;
    }
    out.push(question);
  }

  for (const old of previous) {
    if (!seenKeys.has(old.key)) throw new EvalFormError(`ลบคำถาม “${old.label}” ไม่ได้ — ปิดไว้แทน`);
  }
  if (!out.some((q) => q.active)) throw new EvalFormError("ต้องมีคำถามที่เปิดอยู่อย่างน้อย 1 ข้อ");
  return out;
}

/* ------------------------------------------------------------------ ตรวจคำตอบ */

/** คำถามที่คนขับเห็น — ปิดแล้วไม่โชว์ · ตัวเลือกที่ปิดไม่โชว์ */
export function visibleQuestions(questions: EvalQuestion[]): EvalQuestion[] {
  return questions
    .filter((q) => q.active)
    .map((q) => ({ ...q, options: q.options.filter((o) => o.active) }));
}

/** คำตอบที่ยังขาด (คำถามบังคับ) — ใช้ทั้งหน้าคนขับ (ปุ่มส่ง) และเซิร์ฟเวอร์ */
export function missingAnswers(questions: EvalQuestion[], answers: EvalAnswers): EvalQuestion[] {
  return visibleQuestions(questions).filter((q) => {
    if (!q.required) return false;
    const v = answers[q.key];
    return Array.isArray(v) ? v.length === 0 : !str(v);
  });
}

/** ตัดคำตอบให้เหลือเฉพาะที่ชุดคำถามรู้จัก · โยน `EvalFormError` เมื่อขาดข้อบังคับ */
export function cleanAnswers(questions: EvalQuestion[], input: unknown): EvalAnswers {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: EvalAnswers = {};
  for (const q of visibleQuestions(questions)) {
    const v = raw[q.key];
    if (q.kind === "text") {
      const text = str(v).slice(0, EVAL_TEXT_MAX);
      if (text) out[q.key] = text;
    } else if (q.kind === "single") {
      const id = str(v);
      if (q.options.some((o) => o.id === id)) out[q.key] = id;
    } else {
      const ids = Array.isArray(v) ? [...new Set(v.map(str))] : [];
      let picked = q.options.filter((o) => ids.includes(o.id));
      /* เลือก “ไม่มี” คู่กับข้ออื่น = ข้ออื่นชนะ (กดทีหลังบนจอจะล้างให้อยู่แล้ว) */
      if (picked.some((o) => !o.tags?.includes("none"))) picked = picked.filter((o) => !o.tags?.includes("none"));
      if (picked.length) out[q.key] = picked.map((o) => o.id);
    }
  }
  const missing = missingAnswers(questions, out);
  if (missing.length) throw new EvalFormError(`ยังไม่ได้ตอบ: ${missing.map((q) => q.label).join(" · ")}`);
  return out;
}

/** ตัวเลือกที่ตอบของคำถามหนึ่งข้อ (ใช้ได้ทั้งคำถามจริงและสำเนา) */
function pickedOptions<O extends { id: string }>(q: { kind: EvalKind; options: O[] }, v: string | string[] | undefined): O[] {
  if (q.kind === "text" || v === undefined) return [];
  const ids = Array.isArray(v) ? v : [v];
  return q.options.filter((o) => ids.includes(o.id));
}

/** ข้อความคำตอบของคำถามหนึ่งข้อ — ลิ้นชัก/Excel ใช้กับสำเนา ณ ตอนตอบ */
export function answerText(q: EvalSnapshotQuestion, v: string | string[] | undefined): string {
  if (q.kind === "text") return typeof v === "string" ? v : "";
  return pickedOptions(q, v)
    .map((o) => o.label)
    .join(" · ");
}

/**
 * ระดับของคำตอบข้อเดียว — ลิ้นชักใช้ไฮไลต์ข้อที่เป็นปัญหา
 * ระดับสูงสุดของตัวเลือกที่ตอบ · กติกาที่สำเนาไม่ได้เก็บ (ข้อความ · นับหลายข้อ · แย่ลงจากเมื่อวาน)
 * อ่านจาก `flags` ของวันนั้นที่ขึ้นต้นด้วยชื่อคำถาม → อย่างน้อยเฝ้าดู
 */
export function answerLevel(q: EvalSnapshotQuestion, v: string | string[] | undefined, flags: string[]): EvalLevel {
  let level = pickedOptions(q, v).reduce<EvalLevel>((l, o) => maxLevel(l, o.level), "ok");
  if (level === "ok" && flags.some((f) => f.startsWith(`${q.label}: `))) level = "watch";
  return level;
}

export function snapshotOf(questions: EvalQuestion[]): EvalSnapshotQuestion[] {
  return visibleQuestions(questions).map((q) => ({
    key: q.key,
    label: q.label,
    kind: q.kind,
    options: q.options.map((o) => ({ id: o.id, label: o.label, level: o.level })),
  }));
}

/* ------------------------------------------------------------------ ระดับธง */

const RANK: Record<EvalLevel, number> = { ok: 0, watch: 1, contact: 2 };
export const maxLevel = (a: EvalLevel, b: EvalLevel): EvalLevel => (RANK[b] > RANK[a] ? b : a);
export const levelRank = (l: EvalLevel) => RANK[l];

/** สิ่งที่กติกาข้ามวันต้องรู้จากคำตอบก่อนหน้า */
export interface EvalHistory {
  date: string;
  questions: EvalQuestion[];
  answers: EvalAnswers;
  level: EvalLevel;
}

/**
 * ระดับของวัน = ระดับสูงสุดของตัวเลือกที่ตอบ (ตั้งในชุดคำถาม) + กติกาคงที่:
 * - เลือกหลายข้อ ≥ `watchAt` → เฝ้าดู · ข้อความที่มี `answeredLevel` → ระดับนั้น
 * - ไม่ได้ขับ (`noDrive`) 2 วันติด → ต้องติดต่อ · เฝ้าดู 2 วันติด → ต้องติดต่อ
 * - คำถาม `trend` ตอบแย่ลงกว่าครั้งก่อน → เฝ้าดู
 *
 * `prev` = คำตอบของ **วันก่อนหน้า** (ปฏิทิน) เท่านั้น — เว้นวันไม่นับว่าติดกัน
 */
export function evalLevel(
  questions: EvalQuestion[],
  answers: EvalAnswers,
  prev: EvalHistory | null,
): { level: EvalLevel; flags: string[] } {
  let level = "ok" as EvalLevel;
  const flags: { to: EvalLevel; why: string }[] = [];
  const raise = (to: EvalLevel, why: string) => {
    if (to === "ok") return;
    level = maxLevel(level, to);
    flags.push({ to, why });
  };

  let noDrive = false;
  for (const q of questions) {
    const v = answers[q.key];
    if (q.kind === "text") {
      if (q.answeredLevel && typeof v === "string" && v.trim()) raise(q.answeredLevel, `${q.label}: “${v.trim().slice(0, 60)}”`);
      continue;
    }
    const picked = pickedOptions(q, v);
    for (const o of picked) {
      if (o.tags?.includes("noDrive")) noDrive = true;
      raise(o.level, `${q.label}: ${o.label}`);
    }
    const counted = picked.filter((o) => !o.tags?.includes("none")).length;
    if (q.kind === "multi" && q.watchAt && counted >= q.watchAt) raise("watch", `${q.label}: ${counted} เรื่อง`);
  }

  if (prev) {
    const prevNoDrive = prev.questions.some((q) =>
      pickedOptions(q, prev.answers[q.key]).some((o) => o.tags?.includes("noDrive")),
    );
    if (noDrive && prevNoDrive) raise("contact", "ไม่ได้ขับ 2 วันติด");
    if (level === "watch" && prev.level === "watch") raise("contact", "เฝ้าดู 2 วันติด");

    for (const q of questions) {
      if (!q.trend || q.kind !== "single") continue;
      const now = q.options.findIndex((o) => o.id === answers[q.key]);
      const pq = prev.questions.find((x) => x.key === q.key);
      const before = pq ? q.options.findIndex((o) => o.id === prev.answers[q.key]) : -1;
      if (now >= 0 && before >= 0 && now > before) raise("watch", `${q.label}: ลดลงจากเมื่อวาน`);
    }
  }

  /* เหตุผลที่ทำให้ “ต้องติดต่อ” ขึ้นก่อน — RC Alert/แถบ Alert ตัดแสดงแค่ไม่กี่ข้อแรก */
  const ordered = [...flags].sort((a, b) => RANK[b.to] - RANK[a.to]).map((f) => f.why);
  return { level, flags: [...new Set(ordered)] };
}

/* ------------------------------------------------------- สรุปบนตาราง (หน้าจอแอดมิน) */

export type DayMark = EvalLevel | "missing";

/**
 * ธงของคนหนึ่งคน ณ วันที่ดู — คำตอบล่าสุดที่ยังไม่ “ติดตามแล้ว” + ไม่ส่ง 2 วันฝึกติด
 * `trainingDays` = วันที่สถานะเป็น `ฝ` (กรอกเองชนะ ATMS) · ใช้ทั้งแถบ Alert และลิ้นชัก
 */
export function personFlag(
  evals: EvalRecord[],
  trainingDays: Set<string>,
  today: string,
): { level: EvalLevel; reasons: string[]; date: string } | null {
  const yesterday = addDaysISO(today, -1);
  const recent = evals
    /* คำตอบที่นำเข้าจาก Google Form เดิมไม่ขึ้นธง — ผ่านมือ RC ไปแล้วก่อนมีระบบ */
    .filter((e) => (e.date === today || e.date === yesterday) && !e.ack && e.level !== "ok" && e.source !== "import")
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (recent) return { level: recent.level, reasons: recent.flags, date: recent.date };

  const has = new Set(evals.map((e) => e.date));
  const before = addDaysISO(today, -2);
  /* วันนี้ยังส่งได้อีกทั้งวัน — ดูเมื่อวานกับวันก่อนนั้น */
  if (trainingDays.has(yesterday) && trainingDays.has(before) && !has.has(yesterday) && !has.has(before)) {
    return { level: "watch", reasons: ["ไม่ส่งแบบประเมิน 2 วันฝึกติด"], date: yesterday };
  }
  return null;
}

/** จุดของวันหนึ่งวัน — มีคำตอบ = ระดับ (ติดตามแล้ว = ปกติ) · วันฝึกที่ไม่มีคำตอบ = ยังไม่ส่ง · อื่น ๆ = ไม่มีจุด */
export function dayMark(evalOfDay: EvalRecord | undefined, isTrainingDay: boolean, iso: string, today: string): DayMark | null {
  if (evalOfDay) return evalOfDay.ack ? "ok" : evalOfDay.level;
  if (isTrainingDay && iso <= today) return "missing";
  return null;
}
