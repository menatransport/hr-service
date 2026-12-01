import type { Collection } from "mongodb";

import { hrCol } from "@/lib/db";
import { RecruitmentError } from "./questions";
import { DEFAULT_EVAL_QUESTIONS } from "./trainee-eval-default";
import {
  EvalFormError,
  cleanQuestions,
  type EvalForm,
  type EvalFormState,
  type EvalQuestion,
} from "./trainee-eval";

/**
 * ชุดคำถามแบบประเมินฝึกงาน **แบบมีเวอร์ชัน** — ฝั่งเซิร์ฟเวอร์เท่านั้น (กติกาที่หัว `trainee-eval.ts`)
 *
 * `_id` = เลขเวอร์ชัน (1, 2, 3 …) · `status`: `published` (ใช้จริง = เลขสูงสุด) · `draft` (มีได้อันเดียว
 * เลข = ล่าสุด + 1) · `legacy` (v0 = Google Form เดิม จากสคริปต์นำเข้า ไม่เคยใช้กับลิงก์)
 *
 * กดแก้ = สร้างร่างจากเวอร์ชันล่าสุด → บันทึกร่างกี่รอบก็ได้ (คนที่กำลังกรอกไม่เห็น) → เผยแพร่ = ร่างกลายเป็น
 * `published` เลขนั้น · ทุกการเผยแพร่เก็บ `publishedBy/At` · ของที่เผยแพร่แล้วไม่ถูกแก้ทับอีกเลย
 */

interface FormDoc extends Omit<EvalForm, "version"> {
  _id: number;
}

function forms(): Promise<Collection<FormDoc>> {
  return hrCol<FormDoc>("traineeEvalForms");
}

const toForm = ({ _id, ...rest }: FormDoc): EvalForm => ({ version: _id, ...rest });

/**
 * ชุดที่ใช้จริง — ยังไม่มีเลย = เติม v1 จาก `DEFAULT_EVAL_QUESTIONS` (`$setOnInsert` ยิงพร้อมกันก็ได้ใบเดียว)
 */
export async function getPublishedForm(): Promise<EvalForm> {
  const col = await forms();
  const found = await col.findOne({ status: "published" }, { sort: { _id: -1 } });
  if (found) return toForm(found);

  const now = new Date().toISOString();
  await col.updateOne(
    { _id: 1 },
    {
      $setOnInsert: {
        status: "published",
        questions: DEFAULT_EVAL_QUESTIONS,
        publishedAt: now,
        publishedBy: "ระบบ (ชุดตั้งต้น)",
        updatedAt: now,
        updatedBy: "ระบบ (ชุดตั้งต้น)",
      },
    },
    { upsert: true },
  );
  const seeded = await col.findOne({ status: "published" }, { sort: { _id: -1 } });
  if (!seeded) throw new RecruitmentError("ตั้งชุดคำถามตั้งต้นไม่สำเร็จ");
  return toForm(seeded);
}

/** ชุดของเวอร์ชันที่ระบุ — คำตอบเก่าคิดระดับข้ามวันกับชุดของมันเอง */
export async function getFormVersions(versions: number[]): Promise<Map<number, EvalQuestion[]>> {
  const ids = [...new Set(versions)].filter(Number.isInteger);
  if (!ids.length) return new Map();
  const docs = await (await forms()).find({ _id: { $in: ids } }).toArray();
  return new Map(docs.map((d) => [d._id, d.questions]));
}

export async function getFormState(): Promise<EvalFormState> {
  const published = await getPublishedForm();
  const docs = await (await forms())
    .find({}, { projection: { status: 1, publishedAt: 1, publishedBy: 1, questions: 1 }, sort: { _id: -1 } })
    .toArray();
  const draftDoc = await (await forms()).findOne({ status: "draft" });
  return {
    published,
    draft: draftDoc ? toForm(draftDoc) : null,
    versions: docs
      .filter((d) => d.status !== "draft")
      .map((d) => ({
        version: d._id,
        status: d.status,
        publishedAt: d.publishedAt,
        publishedBy: d.publishedBy,
        questions: d.questions.filter((q) => q.active).length,
      })),
  };
}

/** บันทึกร่าง — ยังไม่มีร่าง = สร้างที่เลข (ล่าสุด + 1) · ตรวจเทียบชุดที่เผยแพร่ล่าสุด (key เดิมห้ามหาย) */
export async function saveDraft(input: unknown, by: string): Promise<EvalFormState> {
  const published = await getPublishedForm();
  let questions: EvalQuestion[];
  try {
    questions = cleanQuestions((input as { questions?: unknown } | null)?.questions, published.questions);
  } catch (err) {
    if (err instanceof EvalFormError) throw new RecruitmentError(err.message);
    throw err;
  }

  const col = await forms();
  const now = new Date().toISOString();
  const draft = await col.findOne({ status: "draft" });
  if (draft) {
    await col.updateOne({ _id: draft._id, status: "draft" }, { $set: { questions, updatedAt: now, updatedBy: by } });
  } else {
    const latest = await col.findOne({}, { sort: { _id: -1 }, projection: { _id: 1 } });
    await col.insertOne({
      _id: Math.max(published.version, latest?._id ?? 0) + 1,
      status: "draft",
      questions,
      publishedAt: "",
      publishedBy: "",
      updatedAt: now,
      updatedBy: by,
    });
  }
  return getFormState();
}

/** เผยแพร่ร่าง → เวอร์ชันใหม่ที่ลิงก์ทุกอันใช้ทันที (คำตอบเก่ายังผูกกับเวอร์ชันของมัน) */
export async function publishDraft(by: string): Promise<EvalFormState> {
  const col = await forms();
  const draft = await col.findOne({ status: "draft" });
  if (!draft) throw new RecruitmentError("ไม่มีร่างให้เผยแพร่");
  const published = await getPublishedForm();
  /* ตรวจซ้ำตอนเผยแพร่ — เผื่อมีคนเผยแพร่เวอร์ชันอื่นแทรกระหว่างที่ร่างนี้ค้างอยู่ */
  try {
    cleanQuestions(draft.questions, published.questions);
  } catch (err) {
    if (err instanceof EvalFormError) throw new RecruitmentError(err.message);
    throw err;
  }
  const now = new Date().toISOString();
  const res = await col.updateOne(
    { _id: draft._id, status: "draft" },
    { $set: { status: "published", publishedAt: now, publishedBy: by, updatedAt: now, updatedBy: by } },
  );
  if (!res.matchedCount) throw new RecruitmentError("ร่างนี้ถูกเผยแพร่หรือทิ้งไปแล้ว — โหลดใหม่อีกครั้ง");
  return getFormState();
}

export async function discardDraft(): Promise<EvalFormState> {
  await (await forms()).deleteMany({ status: "draft" });
  return getFormState();
}
