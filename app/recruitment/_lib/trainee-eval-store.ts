import type { Collection } from "mongodb";

import { hrCol } from "@/lib/db";
import { todayInBangkok } from "@/lib/record-case-flow";
import type { HrActor } from "./hr-document-records";
import { RecruitmentError } from "./questions";
import type { OnboardingRecord } from "./requisitions/onboarding";
import { getFormVersions, getPublishedForm } from "./trainee-eval-form-store";
import {
  EvalFormError,
  addDaysISO,
  cleanAnswers,
  evalLevel,
  snapshotOf,
  type EvalAnswers,
  type EvalHistory,
  type EvalLevel,
  type EvalMonth,
  type EvalRecord,
  type EvalSnapshotQuestion,
} from "./trainee-eval";

/**
 * แบบประเมินฝึกงานรายวัน — **ฝั่งเซิร์ฟเวอร์เท่านั้น** (กติกาอยู่ที่หัว `trainee-eval.ts`)
 *
 * - **คำตอบผูกกับผู้สมัคร (`applicationId`) ไม่ใช่ JR หรือรหัส พจส.** (Bew 14 ธ.ค. 2569) — `_id` = `<applicationId>:<date>` ·
 *   RC ย้าย JR กลางทางแล้วประวัติตามคนไป · คนฝึกงานบางคนยังไม่มีรหัส จึงไม่ใช้รหัส ·
 *   `requisitionId` / `drivercode` = สำเนา ณ ตอนส่ง ไว้ให้ตาราง/Excel/RC Alert เท่านั้น
 * - ตั้งแต่ 7 ธ.ค. 2569 คนขับส่งผ่านหน้าลิงก์เดียว `/recruitment/train` (ลงเวลาก่อนแล้วค่อยประเมิน —
 *   `trainee-checkin-store.ts`) · ลิงก์รายคนเดิม (`trainee_eval_links`) ใช้แค่เด้งไปหน้าใหม่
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
  applicationId: string;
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

const evalId = (applicationId: string, date: string) => `${applicationId}:${date}`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function toRecord(doc: EvalDoc): EvalRecord {
  return {
    id: doc._id,
    applicationId: doc.applicationId ?? "",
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

/**
 * ลิงก์รายคนเดิม → คำขอของคนนั้น (หน้าเก่า `/recruitment/eval/{token}` เด้งไป `/recruitment/train?p=…`) ·
 * ลิงก์ผิด/ถูกยกเลิก = `null` · ตั้งแต่ 7 ธ.ค. 2569 ไม่ออกลิงก์รายคนใหม่แล้ว (ลิงก์เดียว — `trainee-checkin-store.ts`)
 */
export async function evalLinkTarget(token: string): Promise<string | null> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const link = await (await links()).findOne({ _id: token });
  return link && !link.revokedAt ? link.requisitionId : null;
}

/** ฝึกวันที่เท่าไรของวันนั้น — วัน `ฝ` ก่อนวันนั้น + 1 (วันนั้นเองอาจยังไม่ถูกลง) */
const dayNumber = (dates: string[], iso: string) => dates.filter((d) => d < iso).length + 1;

/** คำตอบของวันก่อนหน้า (ปฏิทิน) พร้อมชุดคำถามของเวอร์ชันนั้น — สำหรับกติกาข้ามวัน */
async function historyOf(applicationId: string, date: string): Promise<EvalHistory | null> {
  const prev = await (await evals()).findOne({ _id: evalId(applicationId, addDaysISO(date, -1)) });
  if (!prev) return null;
  const questions = (await getFormVersions([prev.formVersion])).get(prev.formVersion);
  return questions ? { date: prev.date, questions, answers: prev.answers, level: prev.level } : null;
}

/**
 * แก้คำตอบเมื่อวาน → ระดับของวันนี้ (ที่อาศัยเมื่อวาน) อาจเปลี่ยน — คิดใหม่ให้วันถัดไปหนึ่งวัน · พังไม่ขวางการส่ง
 */
async function recomputeNext(applicationId: string, date: string): Promise<void> {
  const col = await evals();
  const next = await col.findOne({ _id: evalId(applicationId, addDaysISO(date, 1)) });
  if (!next) return;
  const questions = (await getFormVersions([next.formVersion])).get(next.formVersion);
  if (!questions) return;
  const { level, flags } = evalLevel(questions, next.answers, await historyOf(applicationId, next.date));
  await col.updateOne({ _id: next._id }, { $set: { level, flags } });
}

/**
 * บันทึกคำตอบหนึ่งวัน (ส่งซ้ำ = แก้) — ผู้เรียกตรวจตัวตนและสิทธิ์ของวันนั้นมาแล้ว (`submitTrainEval()`)
 */
export async function saveEval(
  applicationId: string,
  record: OnboardingRecord,
  trainingDates: string[],
  input: unknown,
  meta: { ip: string; userAgent: string },
): Promise<{ date: string; submittedAt: string; updatedAt: string; edited: boolean }> {
  const body = (input ?? {}) as { date?: unknown; answers?: unknown; formVersion?: unknown };
  const date = typeof body.date === "string" ? body.date : "";
  if (!ISO.test(date) || date > todayInBangkok()) throw new RecruitmentError("วันที่ไม่ถูกต้อง");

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

  const { level, flags } = evalLevel(form.questions, answers, await historyOf(applicationId, date));
  const now = new Date().toISOString();
  const col = await evals();
  const _id = evalId(applicationId, date);
  const res = await col.updateOne(
    { _id },
    {
      $set: {
        applicationId,
        requisitionId: record.id,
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
  await recomputeNext(applicationId, date).catch((err) =>
    console.warn("[trainee-eval] คิดระดับวันถัดไปใหม่ไม่สำเร็จ —", err),
  );
  const saved = await col.findOne({ _id }, { projection: { submittedAt: 1 } });
  return { date, submittedAt: saved?.submittedAt ?? now, updatedAt: now, edited: res.upsertedCount === 0 };
}

/* ------------------------------------------------------------- ฝั่ง RC */

/** คำตอบของเดือน (+ 7 วันก่อนต้นเดือน) และลิงก์ที่ใช้ได้ทั้งหมด — ตารางสถานะฝึกงานโหลดพร้อมตาราง */
export async function listEvalMonth(month: string): Promise<EvalMonth> {
  const m = /^\d{4}-\d{2}$/.test(month) ? month : todayInBangkok().slice(0, 7);
  const from = addDaysISO(`${m}-01`, -7);
  const [y, mo] = m.split("-").map(Number);
  const to = addDaysISO(`${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}-01`, -1);

  const [docs, form] = await Promise.all([
    (await evals())
      .find({ date: { $gte: from, $lte: to } }, { projection: { meta: 0 } })
      .sort({ date: 1 })
      .toArray(),
    getPublishedForm(),
  ]);
  return { month: m, from, to, evals: docs.map(toRecord), checkins: [], formVersion: form.version };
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

/** คำตอบทั้งหมดของผู้สมัครหนึ่งคน (ทุก JR) — หน้าลงเวลาของคนขับใช้ติ๊กว่าวันไหนประเมินแล้ว */
export async function evalsOfPerson(applicationId: string): Promise<EvalRecord[]> {
  const docs = await (await evals()).find({ applicationId }, { projection: { meta: 0 } }).toArray();
  return docs.map(toRecord);
}
