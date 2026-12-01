import { randomBytes } from "node:crypto";
import type { Collection } from "mongodb";

import { hrCol } from "@/lib/db";
import { todayInBangkok } from "@/lib/record-case-flow";
import type { HrActor } from "./hr-document-records";
import { RecruitmentError } from "./questions";
import { getTraineeRecord } from "./requisitions/onboarding-store";
import { stageOf } from "./requisitions/onboarding";
import { positionLabel } from "./requisitions/types";
import { getFormVersions, getPublishedForm } from "./trainee-eval-form-store";
import {
  EVAL_RATE_PER_HOUR,
  EvalFormError,
  addDaysISO,
  cleanAnswers,
  evalLevel,
  snapshotOf,
  visibleQuestions,
  type EvalAnswers,
  type EvalHistory,
  type EvalLevel,
  type EvalLinkView,
  type EvalMonth,
  type EvalPortalData,
  type EvalRecord,
  type EvalSnapshotQuestion,
} from "./trainee-eval";

/**
 * แบบประเมินฝึกงานรายวัน — **ฝั่งเซิร์ฟเวอร์เท่านั้น** (กติกาอยู่ที่หัว `trainee-eval.ts`)
 *
 * - **ลิงก์ผูกกับคำขอสรรหา (`requisitionId`) ไม่ใช่รหัส พจส.** — คนฝึกงานบางคนยังไม่มีรหัส (`rq:<id>`)
 *   ถ้าผูกกับคีย์รายวันต้องย้ายตามตอน RC ผูกรหัสทีหลัง · `requisitionId` ไม่เปลี่ยนตลอดชีวิตคำขอ จึงไม่ต้องย้ายอะไร
 *   (`drivercode` เก็บสำเนา ณ ตอนส่งไว้ให้ตาราง/Excel เท่านั้น)
 * - `_id` ของลิงก์ = token 256 บิต ไม่ hash (ท่าเดียวกับ `sign-link-store.ts` — RC ต้องคัดลอกซ้ำได้) ·
 *   **ไม่มีวันหมดอายุตายตัว** ใช้ได้ตราบที่คำขอยังอยู่ขั้นฝึกงาน (`stageOf() === "training"`) เช็กทุกครั้งที่เปิด/ส่ง
 * - ลิงก์หลุดไปคนอื่นเห็นแค่ ชื่อ ตำแหน่ง แพล้นท์ ครูฝึก — ไม่มีเบอร์/บัตร/รูป · RC ยกเลิกได้
 */

interface LinkDoc {
  _id: string;
  requisitionId: string;
  createdAt: string;
  createdBy: HrActor;
  revokedAt?: string;
  revokedBy?: string;
  /** นับการส่งต่อชั่วโมง (`hour` = `YYYY-MM-DDTHH` UTC) */
  rate?: { hour: string; n: number };
}

interface EvalDoc {
  _id: string;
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
  submittedAt: string;
  updatedAt: string;
  editCount: number;
  meta?: { ip: string; userAgent: string };
  ack?: { by: string; at: string; note: string } | null;
}

function links(): Promise<Collection<LinkDoc>> {
  return hrCol<LinkDoc>("traineeEvalLinks");
}

function evals(): Promise<Collection<EvalDoc>> {
  return hrCol<EvalDoc>("traineeEvals");
}

const evalId = (requisitionId: string, date: string) => `${requisitionId}:${date}`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DEAD_LINK = "ลิงก์นี้ใช้ไม่ได้แล้ว — ติดต่อเจ้าหน้าที่ฝ่ายบุคคลเพื่อขอลิงก์ใหม่";

function toRecord(doc: EvalDoc): EvalRecord {
  return {
    id: doc._id,
    requisitionId: doc.requisitionId,
    drivercode: doc.drivercode,
    date: doc.date,
    trainingDay: doc.trainingDay,
    formVersion: doc.formVersion,
    snapshot: doc.snapshot,
    answers: doc.answers,
    level: doc.level,
    flags: doc.flags,
    source: doc.source,
    submittedAt: doc.submittedAt,
    updatedAt: doc.updatedAt,
    editCount: doc.editCount,
    ack: doc.ack ?? null,
  };
}

/* ---------------------------------------------------------------- ฝั่งคนขับ */

/** token → ลิงก์ที่ยังไม่ถูกยกเลิก + คนที่ยังอยู่ขั้นฝึกงาน · ไม่ผ่าน = `null` (ไม่บอกว่าเป็นกรณีไหน) */
async function resolve(token: string) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const link = await (await links()).findOne({ _id: token });
  if (!link || link.revokedAt) return null;
  const trainee = await getTraineeRecord(link.requisitionId);
  if (!trainee || stageOf(trainee.record) !== "training") return null;
  return { link, ...trainee };
}

/** ฝึกวันที่เท่าไรของวันนั้น — วัน `ฝ` ก่อนวันนั้น + 1 (วันนั้นเองอาจยังไม่ถูกลง) */
const dayNumber = (dates: string[], iso: string) => dates.filter((d) => d < iso).length + 1;

export async function loadEvalPortal(token: string): Promise<EvalPortalData | null> {
  const found = await resolve(token);
  if (!found) return null;
  const { link, record, trainingDates } = found;

  const today = todayInBangkok();
  const yesterday = addDaysISO(today, -1);
  const [form, saved] = await Promise.all([
    getPublishedForm(),
    (await evals()).find({ _id: { $in: [evalId(link.requisitionId, today), evalId(link.requisitionId, yesterday)] } }).toArray(),
  ]);

  const answers: EvalPortalData["answers"] = {};
  for (const doc of saved) answers[doc.date] = { answers: doc.answers, submittedAt: doc.updatedAt || doc.submittedAt };

  return {
    token,
    name: record.match?.fullName || record.hireName,
    position: positionLabel(record),
    plant: record.plant,
    trainer: record.trainer?.name ?? "",
    today,
    yesterday,
    trainingDay: { [today]: dayNumber(trainingDates, today), [yesterday]: dayNumber(trainingDates, yesterday) },
    form: { version: form.version, questions: visibleQuestions(form.questions) },
    answers,
  };
}

/** นับการส่ง — เกิน `EVAL_RATE_PER_HOUR` ต่อชั่วโมงต่อ token = ปฏิเสธ (สองคำสั่งแบบมีเงื่อนไข ไม่ต้องล็อก) */
async function takeRate(token: string): Promise<boolean> {
  const col = await links();
  const hour = new Date().toISOString().slice(0, 13);
  const inc = await col.updateOne(
    { _id: token, "rate.hour": hour, "rate.n": { $lt: EVAL_RATE_PER_HOUR } },
    { $inc: { "rate.n": 1 } },
  );
  if (inc.matchedCount) return true;
  const reset = await col.updateOne({ _id: token, "rate.hour": { $ne: hour } }, { $set: { rate: { hour, n: 1 } } });
  return reset.matchedCount > 0;
}

/** คำตอบของวันก่อนหน้า (ปฏิทิน) พร้อมชุดคำถามของเวอร์ชันนั้น — สำหรับกติกาข้ามวัน */
async function historyOf(requisitionId: string, date: string): Promise<EvalHistory | null> {
  const prev = await (await evals()).findOne({ _id: evalId(requisitionId, addDaysISO(date, -1)) });
  if (!prev) return null;
  const questions = (await getFormVersions([prev.formVersion])).get(prev.formVersion);
  return questions ? { date: prev.date, questions, answers: prev.answers, level: prev.level } : null;
}

/**
 * แก้คำตอบเมื่อวาน → ระดับของวันนี้ (ที่อาศัยเมื่อวาน) อาจเปลี่ยน — คิดใหม่ให้วันถัดไปหนึ่งวัน · พังไม่ขวางการส่ง
 */
async function recomputeNext(requisitionId: string, date: string): Promise<void> {
  const col = await evals();
  const next = await col.findOne({ _id: evalId(requisitionId, addDaysISO(date, 1)) });
  if (!next) return;
  const questions = (await getFormVersions([next.formVersion])).get(next.formVersion);
  if (!questions) return;
  const { level, flags } = evalLevel(questions, next.answers, await historyOf(requisitionId, next.date));
  await col.updateOne({ _id: next._id }, { $set: { level, flags } });
}

export async function submitEval(
  token: string,
  input: unknown,
  meta: { ip: string; userAgent: string },
): Promise<{ date: string; submittedAt: string; updatedAt: string; edited: boolean }> {
  const found = await resolve(token);
  if (!found) throw new RecruitmentError(DEAD_LINK);
  const { link, record, trainingDates } = found;

  const body = (input ?? {}) as { date?: unknown; answers?: unknown; formVersion?: unknown };
  const today = todayInBangkok();
  const date = typeof body.date === "string" ? body.date : "";
  if (!ISO.test(date) || (date !== today && date !== addDaysISO(today, -1))) {
    throw new RecruitmentError("ส่งได้เฉพาะของวันนี้หรือเมื่อวาน");
  }
  if (!(await takeRate(token))) throw new RecruitmentError("ส่งถี่เกินไป — รอสักครู่แล้วลองใหม่");

  const form = await getPublishedForm();
  /* คนขับเปิดหน้าค้างไว้ระหว่างที่ RC เผยแพร่ชุดใหม่ — ให้โหลดใหม่ ไม่เดาว่าคำตอบเก่าตรงกับข้อไหน */
  if (body.formVersion !== undefined && body.formVersion !== form.version) {
    throw new RecruitmentError("แบบประเมินเพิ่งถูกปรับ — กรุณาโหลดหน้าใหม่แล้วตอบอีกครั้ง");
  }
  let answers: EvalAnswers;
  try {
    answers = cleanAnswers(form.questions, body.answers);
  } catch (err) {
    if (err instanceof EvalFormError) throw new RecruitmentError(err.message);
    throw err;
  }

  const { level, flags } = evalLevel(form.questions, answers, await historyOf(link.requisitionId, date));
  const now = new Date().toISOString();
  const col = await evals();
  const _id = evalId(link.requisitionId, date);
  const res = await col.updateOne(
    { _id },
    {
      $set: {
        requisitionId: link.requisitionId,
        drivercode: record.drivercode,
        date,
        trainingDay: dayNumber(trainingDates, date),
        formVersion: form.version,
        snapshot: snapshotOf(form.questions),
        answers,
        level,
        flags,
        source: "link",
        updatedAt: now,
        meta,
        /* แก้คำตอบ = ธงของวันนั้นเปิดใหม่ — RC ต้องเห็นคำตอบล่าสุด */
        ack: null,
      },
      $setOnInsert: { submittedAt: now },
      $inc: { editCount: 1 },
    },
    { upsert: true },
  );
  await recomputeNext(link.requisitionId, date).catch((err) =>
    console.warn("[trainee-eval] คิดระดับวันถัดไปใหม่ไม่สำเร็จ —", err),
  );
  const saved = await col.findOne({ _id }, { projection: { submittedAt: 1 } });
  return { date, submittedAt: saved?.submittedAt ?? now, updatedAt: now, edited: res.upsertedCount === 0 };
}

/* ------------------------------------------------------------- ฝั่ง RC */

const linkView = (doc: LinkDoc): EvalLinkView => ({
  requisitionId: doc.requisitionId,
  token: doc._id,
  createdAt: doc.createdAt,
  createdBy: doc.createdBy.name,
});

/** คำตอบของเดือน (+ 7 วันก่อนต้นเดือน) และลิงก์ที่ใช้ได้ทั้งหมด — ตารางสถานะฝึกงานโหลดพร้อมตาราง */
export async function listEvalMonth(month: string): Promise<EvalMonth> {
  const m = /^\d{4}-\d{2}$/.test(month) ? month : todayInBangkok().slice(0, 7);
  const from = addDaysISO(`${m}-01`, -7);
  const [y, mo] = m.split("-").map(Number);
  const to = addDaysISO(`${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}-01`, -1);

  const [docs, live, form] = await Promise.all([
    (await evals())
      .find({ date: { $gte: from, $lte: to } }, { projection: { meta: 0 } })
      .sort({ date: 1 })
      .toArray(),
    (await links()).find({ revokedAt: { $exists: false } }, { projection: { rate: 0 } }).toArray(),
    getPublishedForm(),
  ]);
  return { month: m, from, evals: docs.map(toRecord), links: live.map(linkView), formVersion: form.version };
}

/**
 * ออกลิงก์ให้หลายคนพร้อมกัน — มีลิงก์ที่ใช้ได้อยู่แล้ว = คืนอันเดิม (ส่งซ้ำได้ ลิงก์ไม่เปลี่ยน) ·
 * ข้ามคนที่ไม่ได้อยู่ขั้นฝึกงานแล้วบอกชื่อกลับไป
 */
export async function ensureEvalLinks(
  input: unknown,
  actor: HrActor,
): Promise<{ links: EvalLinkView[]; skipped: string[] }> {
  const raw = (input as { requisitionIds?: unknown } | null)?.requisitionIds;
  const ids = Array.isArray(raw) ? [...new Set(raw.filter((v): v is string => typeof v === "string"))] : [];
  if (!ids.length) throw new RecruitmentError("เลือกคนฝึกงานอย่างน้อย 1 คน");
  if (ids.length > 200) throw new RecruitmentError("เลือกได้ครั้งละไม่เกิน 200 คน");

  const col = await links();
  const existing = await col.find({ requisitionId: { $in: ids }, revokedAt: { $exists: false } }).toArray();
  const have = new Map(existing.map((l) => [l.requisitionId, l]));
  const out: EvalLinkView[] = [];
  const skipped: string[] = [];

  for (const id of ids) {
    const found = have.get(id);
    if (found) {
      out.push(linkView(found));
      continue;
    }
    const trainee = await getTraineeRecord(id);
    if (!trainee || stageOf(trainee.record) !== "training") {
      skipped.push(trainee ? trainee.record.match?.fullName || trainee.record.hireName || trainee.record.code : id);
      continue;
    }
    const doc: LinkDoc = {
      _id: randomBytes(32).toString("base64url"),
      requisitionId: id,
      createdAt: new Date().toISOString(),
      createdBy: actor,
    };
    await col.insertOne(doc);
    out.push(linkView(doc));
  }
  return { links: out, skipped };
}

/** ยกเลิกลิงก์ — เก็บแถวไว้ (`revokedAt`) ไม่ลบ · คำตอบที่ส่งมาแล้วยังอยู่ */
export async function revokeEvalLink(token: string, by: string): Promise<void> {
  const res = await (await links()).updateOne(
    { _id: token, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date().toISOString(), revokedBy: by } },
  );
  if (!res.matchedCount) throw new RecruitmentError("ไม่พบลิงก์นี้ หรือถูกยกเลิกไปแล้ว");
}

/** “ติดตามแล้ว” — ปิดธงของวันนั้น (เก็บผู้กด เวลา บันทึก) · `note` ว่างได้ */
export async function ackEval(id: string, input: unknown, by: string): Promise<EvalRecord> {
  const ack = (input as { ack?: { note?: unknown } | null } | null)?.ack;
  const col = await evals();
  const update =
    ack === null
      ? { $set: { ack: null } }
      : {
          $set: {
            ack: {
              by,
              at: new Date().toISOString(),
              note: typeof ack?.note === "string" ? ack.note.trim().slice(0, 500) : "",
            },
          },
        };
  const doc = await col.findOneAndUpdate({ _id: id }, update, { returnDocument: "after", projection: { meta: 0 } });
  if (!doc) throw new RecruitmentError("ไม่พบคำตอบนี้");
  return toRecord(doc);
}

/** ผลประเมินของวันเดียว ต่อคำขอ — RC Alert ใช้ (`trainee-report.ts`) */
export async function evalsOfDay(date: string): Promise<EvalRecord[]> {
  const docs = await (await evals()).find({ date }, { projection: { meta: 0 } }).toArray();
  return docs.map(toRecord);
}
