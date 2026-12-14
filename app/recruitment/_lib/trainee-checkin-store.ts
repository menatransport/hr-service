import { randomBytes } from "node:crypto";
import { ObjectId, type Collection } from "mongodb";
import { after } from "next/server";

import { hrCol } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { deleteMedia, mediaKeys, putMedia } from "@/lib/s3";
import { todayInBangkok } from "@/lib/record-case-flow";
import { nicknameAnswer, readApplicationsWithSnapshot } from "./applications";
import { markTrainingFromCheckin, unmarkTrainingFromCheckin } from "./drivers/registry";
import { applicantBirthDate } from "./form";
import type { HrActor } from "./hr-document-records";
import { RecruitmentError } from "./questions";
import { getTraineeRecord, getTraineeRecordByApplication, getTrainingRecords } from "./requisitions/onboarding-store";
import { stageOf, trainingStart } from "./requisitions/onboarding";
import type { OnboardingRecord } from "./requisitions/onboarding";
import { positionLabel } from "./requisitions/types";
import { notifyTrainStart } from "./train-chat-notify";
import { getPublishedForm } from "./trainee-eval-form-store";
import { evalsOfPerson, saveEval } from "./trainee-eval-store";
import { EVAL_RATE_PER_HOUR, visibleQuestions } from "./trainee-eval";
import {
  PHOTO_MAX_BYTES,
  PHOTO_RETENTION_DAYS,
  dayState,
  parseGeoStamp,
  type CheckinRecord,
  type CheckinSource,
  type GeoMissReason,
  type GeoPoint,
  type TrainDay,
  type TrainPerson,
  type TrainPortalData,
} from "./trainee-checkin";

/**
 * ลงเวลาฝึกงาน + session ของหน้า `/recruitment/train` — **ฝั่งเซิร์ฟเวอร์เท่านั้น** (กติกาที่หัว `trainee-checkin.ts`)
 *
 * - **ยึดผู้สมัคร ไม่ใช่ JR** (Bew 14 ธ.ค. 2569) — session / แถวลงเวลา / คำตอบ ผูก `applicationId` · JR ปัจจุบันหาใหม่ทุกครั้ง
 *   (`getTraineeRecordByApplication()`) → RC ย้าย JR กลางทาง คนขับไม่หลุดและประวัติตามคนไป · `requisitionId` ในแถว = JR ตอนนั้น
 * - session `_id` = token 256 บิต · ใช้ได้ตราบที่ใบสมัครนั้นยังขั้นฝึกงาน
 * - ยืนยันวันเกิดผิด `FAIL_LIMIT` ครั้งใน `FAIL_WINDOW_MS` = ล็อกคนนั้น (แถว `fail:<applicationId>` ในคอลเลกชันเดียวกัน)
 */

interface SessionDoc {
  _id: string;
  requisitionId: string;
  applicationId: string;
  createdAt: string;
  lastSeenAt: string;
  meta?: { ip: string; userAgent: string };
  /** นับการเขียนต่อชั่วโมง (`hour` = `YYYY-MM-DDTHH` UTC) */
  rate?: { hour: string; n: number };
}

interface FailDoc {
  _id: string;
  applicationId: string;
  n: number;
  since: string;
}

interface CheckinDoc {
  _id: string;
  requisitionId: string;
  applicationId: string;
  date: string;
  source: CheckinSource;
  startAt: string;
  startGeo?: GeoPoint;
  startGeoMiss?: GeoMissReason;
  photoKey?: string;
  photoPurgedAt?: string;
  endAt?: string;
  endGeo?: GeoPoint;
  endGeoMiss?: GeoMissReason;
  rc?: { by: string; at: string; note: string };
  meta?: { ip: string; userAgent: string };
}

const FAIL_LIMIT = 5;
const FAIL_WINDOW_MS = 15 * 60_000;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function sessions(): Promise<Collection<SessionDoc | FailDoc>> {
  return hrCol<SessionDoc | FailDoc>("traineeTrainSessions");
}

function checkins(): Promise<Collection<CheckinDoc>> {
  return hrCol<CheckinDoc>("traineeCheckins");
}

const checkinId = (applicationId: string, date: string) => `${applicationId}:${date}`;

/** ลง `ฝ` ในตารางฝึกงานให้ตามการลงเวลา (กติกาที่ `markTrainingFromCheckin()`) — พังก็ไม่ล้มการลงเวลา */
async function markTraining(requisitionId: string, date: string): Promise<void> {
  await markTrainingFromCheckin(requisitionId, date).catch((err) => console.warn("[trainee-checkin] ลง ฝ ไม่สำเร็จ —", err));
}
const nameOf = (r: OnboardingRecord) => r.match?.fullName || r.hireName;

function toRecord(doc: CheckinDoc, today: string): CheckinRecord {
  return {
    id: doc._id,
    applicationId: doc.applicationId,
    requisitionId: doc.requisitionId,
    date: doc.date,
    source: doc.source,
    startAt: doc.startAt,
    endAt: doc.endAt ?? null,
    endAuto: !doc.endAt && doc.date < today,
    startGeo: doc.startGeo ?? null,
    endGeo: doc.endGeo ?? null,
    startGeoMiss: doc.startGeoMiss ?? null,
    endGeoMiss: doc.endGeoMiss ?? null,
    photoUrl: doc.photoKey ? mediaUrl(doc.photoKey) : null,
    photoPurgedAt: doc.photoPurgedAt ?? null,
    rc: doc.rc ?? null,
  };
}

/* ---------------------------------------------------------------- รายชื่อ */

type AppLite = { birth: string; nickname: string };

/** วันเกิด + ชื่อเล่นของใบสมัคร — วันเกิดที่ตอบในฟอร์ม, ไม่มีค่อยใช้ที่อ่านจากบัตร */
async function readApps(ids: string[]): Promise<Map<string, AppLite>> {
  const valid = ids.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  if (!valid.length) return new Map();
  const docs = await readApplicationsWithSnapshot<{ answers?: Record<string, unknown>; documents?: { birthDate?: string } }>(
    [{ $match: { _id: { $in: valid } } }],
    { answers: 1, "documents.birthDate": 1 },
  );
  return new Map(
    docs.map((d) => {
      const doc = d as Parameters<typeof applicantBirthDate>[0] & typeof d;
      const fromDoc = d.documents?.birthDate ?? "";
      return [
        d._id.toHexString(),
        { birth: applicantBirthDate(doc) || (ISO.test(fromDoc) ? fromDoc : ""), nickname: nicknameAnswer(doc) },
      ];
    }),
  );
}

let listCache: { at: number; rows: TrainPerson[] } | null = null;

/** คนที่อยู่ขั้นฝึกงานตอนนี้ — หน้าเลือกชื่อ · จำไว้ 60 วินาที (ทุกคนเปิดพร้อมกันตอนเช้า) */
export async function listTrainPeople(): Promise<TrainPerson[]> {
  if (listCache && Date.now() - listCache.at < 60_000) return listCache.rows;
  const records = await getTrainingRecords();
  const apps = await readApps(records.map((r) => r.match!.applicationId));
  const rows = records
    .map((r) => ({
      id: r.match!.applicationId,
      requisitionId: r.id,
      name: nameOf(r),
      nickname: apps.get(r.match!.applicationId)?.nickname ?? "",
      plant: r.plant,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));
  listCache = { at: Date.now(), rows };
  return rows;
}

/* ---------------------------------------------------------------- session */

/** ผู้สมัครนี้ยังฝึกงานอยู่ (ตาม JR ปัจจุบันของเขา) */
async function trainee(applicationId: string) {
  const found = await getTraineeRecordByApplication(applicationId);
  if (!found || stageOf(found.record) !== "training" || found.record.match?.applicationId !== applicationId) return null;
  return found;
}

/** id จากหน้าเลือกชื่อ = `applicationId` · รับ `requisitionId` ด้วย (หน้าที่เปิดค้างไว้ก่อนเปลี่ยน key) */
async function traineeOfPick(id: string) {
  const byApp = await trainee(id);
  if (byApp) return byApp;
  const applicationId = (await getTraineeRecord(id))?.record.match?.applicationId;
  return applicationId ? trainee(applicationId) : null;
}

/** วันเกิดตรงกัน — ใบสมัครบางใบกรอกปีเป็น พ.ศ. ในช่อง ค.ศ. จึงยอมปีที่ต่างกัน 543 พอดี */
function sameBirth(stored: string, given: string): boolean {
  if (stored === given) return true;
  if (stored.slice(4) !== given.slice(4)) return false;
  return Math.abs(Number(stored.slice(0, 4)) - Number(given.slice(0, 4))) === 543;
}

export async function startSession(
  input: unknown,
  meta: { ip: string; userAgent: string },
): Promise<{ session: string }> {
  const body = (input ?? {}) as { id?: unknown; birthDate?: unknown };
  const id = typeof body.id === "string" ? body.id : "";
  const birthDate = typeof body.birthDate === "string" ? body.birthDate : "";
  const found = await traineeOfPick(id);
  if (!found) throw new RecruitmentError("ไม่พบชื่อนี้ในรายชื่อฝึกงาน — โหลดหน้าใหม่แล้วเลือกอีกครั้ง");
  if (!ISO.test(birthDate)) throw new RecruitmentError("เลือกวันเกิดให้ครบ");

  const applicationId = found.record.match!.applicationId;
  const col = await sessions();
  const failId = `fail:${applicationId}`;
  const fail = (await col.findOne({ _id: failId })) as FailDoc | null;
  const fresh = fail && Date.now() - Date.parse(fail.since) < FAIL_WINDOW_MS;
  if (fresh && fail.n >= FAIL_LIMIT) throw new RecruitmentError("ลองผิดหลายครั้งเกินไป — รอ 15 นาทีแล้วลองใหม่ หรือติดต่อ RC");

  const app = (await readApps([applicationId])).get(applicationId);
  if (!app?.birth) throw new RecruitmentError("ยังไม่มีวันเกิดในใบสมัคร — ติดต่อเจ้าหน้าที่ RC");

  if (!sameBirth(app.birth, birthDate)) {
    await col.updateOne(
      { _id: failId },
      fresh ? { $inc: { n: 1 } } : { $set: { applicationId, n: 1, since: new Date().toISOString() } },
      { upsert: true },
    );
    throw new RecruitmentError("วันเกิดไม่ตรงกับใบสมัคร");
  }

  await col.deleteOne({ _id: failId });
  const now = new Date().toISOString();
  const doc: SessionDoc = {
    _id: randomBytes(32).toString("base64url"),
    requisitionId: found.record.id,
    applicationId,
    createdAt: now,
    lastSeenAt: now,
    meta,
  };
  await col.insertOne(doc);
  return { session: doc._id };
}

/** “ไม่ใช่ฉัน” — ลบ session ของเครื่องนี้ */
export async function endSession(token: string): Promise<void> {
  if (validToken(token)) await (await sessions()).deleteOne({ _id: token, createdAt: { $exists: true } });
}

const validToken = (token: string | null): token is string =>
  typeof token === "string" && /^[A-Za-z0-9_-]{40,60}$/.test(token);

/** session → คนที่ยังฝึกงาน · ไม่ผ่าน = `null` (หน้าคนขับกลับไปเลือกชื่อ) */
async function resolve(token: string | null) {
  if (!validToken(token)) return null;
  const col = await sessions();
  const session = (await col.findOne({ _id: token })) as SessionDoc | null;
  if (!session?.applicationId) return null;
  const found = await trainee(session.applicationId);
  if (!found) return null;
  void col.updateOne({ _id: token }, { $set: { lastSeenAt: new Date().toISOString() } }).catch(() => undefined);
  return { session, ...found };
}

export class SessionGone extends Error {}

async function mustResolve(token: string | null) {
  const found = await resolve(token);
  if (!found) throw new SessionGone();
  return found;
}

/** นับการเขียนต่อชั่วโมงต่อ session — เกิน = ปฏิเสธ */
async function takeRate(token: string): Promise<void> {
  const col = (await sessions()) as unknown as Collection<SessionDoc>;
  const hour = new Date().toISOString().slice(0, 13);
  const inc = await col.updateOne(
    { _id: token, "rate.hour": hour, "rate.n": { $lt: EVAL_RATE_PER_HOUR } },
    { $inc: { "rate.n": 1 } },
  );
  if (inc.matchedCount) return;
  const reset = await col.updateOne({ _id: token, "rate.hour": { $ne: hour } }, { $set: { rate: { hour, n: 1 } } });
  if (!reset.matchedCount) throw new RecruitmentError("ส่งถี่เกินไป — รอสักครู่แล้วลองใหม่");
}

/* ---------------------------------------------------------------- หน้าคนขับ */

const dayNumber = (dates: string[], iso: string) => dates.filter((d) => d < iso).length + 1;

/** แถวลงเวลาของผู้สมัครนี้ในช่วงฝึกครั้งนี้ (ทุก JR ที่เคยอยู่) */
async function ownCheckins(applicationId: string, record: OnboardingRecord) {
  const start = trainingStart(record);
  return (await checkins())
    .find({ applicationId, ...(start ? { date: { $gte: start } } : {}) })
    .sort({ date: -1 })
    .toArray();
}

export async function loadTrainPortal(token: string | null): Promise<TrainPortalData> {
  const { session, record, trainingDates } = await mustResolve(token);
  const today = todayInBangkok();
  const [rows, form, evals, apps] = await Promise.all([
    ownCheckins(session.applicationId, record),
    getPublishedForm(),
    evalsOfPerson(session.applicationId),
    readApps([session.applicationId]),
  ]);
  const byDate = new Map(evals.map((e) => [e.date, e]));

  const days: TrainDay[] = rows.map((c) => {
    const e = byDate.get(c.date);
    return {
      date: c.date,
      trainingDay: dayNumber(trainingDates, c.date),
      state: dayState({ endAt: c.endAt ?? null, date: c.date }, today),
      source: c.source,
      startAt: c.startAt,
      endAt: c.endAt ?? null,
      evaluated: Boolean(e),
      answers: e?.answers ?? null,
      evaluatedAt: e ? e.updatedAt || e.submittedAt : null,
    };
  });

  return {
    requisitionId: record.id,
    name: nameOf(record),
    nickname: apps.get(session.applicationId)?.nickname ?? "",
    position: positionLabel(record),
    plant: record.plant,
    trainer: record.trainer?.name ?? "",
    today,
    trainingDay: dayNumber(trainingDates, today),
    days,
    form: { version: form.version, questions: visibleQuestions(form.questions) },
  };
}

export async function checkIn(
  token: string | null,
  form: FormData | null,
  meta: { ip: string; userAgent: string },
): Promise<{ startAt: string }> {
  const { session, record, trainingDates } = await mustResolve(token);
  const photo = form?.get("photo");
  const stamp = parseGeoStamp({ lat: form?.get("lat"), lng: form?.get("lng"), acc: form?.get("acc"), miss: form?.get("miss") });
  if (!(photo instanceof File) || !photo.size) throw new RecruitmentError("ถ่ายรูปก่อนเริ่มฝึก");
  if (!PHOTO_TYPES.includes(photo.type)) throw new RecruitmentError("รูปต้องเป็น JPG / PNG / WebP");
  if (photo.size > PHOTO_MAX_BYTES) throw new RecruitmentError("รูปใหญ่เกินไป — ถ่ายใหม่อีกครั้ง");
  if (!stamp) throw new RecruitmentError("ยังไม่ได้ตำแหน่ง GPS — เปิดตำแหน่งแล้วลองใหม่");
  await takeRate(session._id);

  const date = todayInBangkok();
  const col = await checkins();
  const _id = checkinId(session.applicationId, date);
  if (await col.findOne({ _id }, { projection: { _id: 1 } })) throw new RecruitmentError("วันนี้ลงเวลาเริ่มฝึกไปแล้ว");

  const photoKey = mediaKeys.traineeCheckin(session.applicationId, date, photo.type);
  await putMedia(photoKey, photo);
  const startAt = new Date().toISOString();
  try {
    await col.insertOne({
      _id,
      requisitionId: record.id,
      applicationId: session.applicationId,
      date,
      source: "self",
      startAt,
      ...("geo" in stamp ? { startGeo: stamp.geo } : { startGeoMiss: stamp.miss }),
      photoKey,
      meta,
    });
  } catch (err) {
    /* กดซ้ำสองเครื่องพร้อมกัน — ทิ้งรูปที่เพิ่งอัป ไม่ให้ค้างใน bucket */
    await deleteMedia(photoKey).catch(() => undefined);
    if ((err as { code?: number }).code === 11000) throw new RecruitmentError("วันนี้ลงเวลาเริ่มฝึกไปแล้ว");
    throw err;
  }
  await markTraining(record.id, date);

  /* แจ้ง Google Chat หลังตอบคนขับไปแล้ว — Chat ช้า/ล่มไม่หน่วงการลงเวลา */
  after(async () => {
    const app = (await readApps([session.applicationId]).catch(() => null))?.get(session.applicationId);
    await notifyTrainStart({
      requisitionId: record.id,
      ref: record.match?.ref ?? "",
      name: nameOf(record),
      nickname: app?.nickname ?? "",
      position: positionLabel(record),
      plant: record.plant,
      trainer: record.trainer?.name ?? "",
      trainingDay: dayNumber(trainingDates, date),
      date,
      startAt,
      geo: "geo" in stamp ? stamp.geo : null,
      geoMiss: "miss" in stamp ? stamp.miss : null,
      photoKey,
    });
  });
  return { startAt };
}

export async function finishDay(token: string | null, input: unknown): Promise<{ endAt: string }> {
  const { session } = await mustResolve(token);
  const stamp = parseGeoStamp(input);
  if (!stamp) throw new RecruitmentError("ยังไม่ได้ตำแหน่ง GPS — เปิดตำแหน่งแล้วลองใหม่");
  await takeRate(session._id);
  const endAt = new Date().toISOString();
  const res = await (await checkins()).updateOne(
    { _id: checkinId(session.applicationId, todayInBangkok()), endAt: { $exists: false } },
    { $set: { endAt, ...("geo" in stamp ? { endGeo: stamp.geo } : { endGeoMiss: stamp.miss }) } },
  );
  if (!res.matchedCount) throw new RecruitmentError("ยังไม่ได้เริ่มฝึกวันนี้ หรือกดฝึกเสร็จไปแล้ว");
  return { endAt };
}

/** ประเมินวันหนึ่ง — ต้องเป็นวันที่ลงเวลาแล้วและเสร็จแล้ว (ย้อนหลังได้ทุกวันในช่วงฝึกนี้) */
export async function submitTrainEval(
  token: string | null,
  input: unknown,
  meta: { ip: string; userAgent: string },
) {
  const { session, record, trainingDates } = await mustResolve(token);
  const date = typeof (input as { date?: unknown } | null)?.date === "string" ? (input as { date: string }).date : "";
  const row = ISO.test(date)
    ? await (await checkins()).findOne({ _id: checkinId(session.applicationId, date) })
    : null;
  const start = trainingStart(record);
  if (!row || (start && date < start)) throw new RecruitmentError("วันนั้นยังไม่ได้ลงเวลาฝึก");
  if (dayState({ endAt: row.endAt ?? null, date }, todayInBangkok()) !== "done") {
    throw new RecruitmentError("กด “ฝึกเสร็จ” ก่อน แล้วค่อยประเมิน");
  }
  await takeRate(session._id);
  return saveEval(session.applicationId, record, trainingDates, input, meta);
}

/* ---------------------------------------------------------------- ฝั่ง RC */

/** แถวลงเวลาช่วงวันที่ — ตารางสถานะฝึกงานโหลดพร้อมผลประเมิน (`listEvalMonth()`) */
export async function listCheckins(from: string, to: string): Promise<CheckinRecord[]> {
  const today = todayInBangkok();
  const docs = await (await checkins())
    .find({ date: { $gte: from, $lte: to } }, { projection: { meta: 0 } })
    .toArray();
  return docs.map((d) => toRecord(d, today));
}

/**
 * RC ลงเวลาแทน / แก้เวลา — วันที่คนขับลืม (แถวใหม่ `source: "rc"` ไม่มีรูป/GPS) หรือแก้เวลาของแถวที่คนขับลงเอง
 * (รูป/GPS เดิมอยู่ครบ ประทับ `rc` ว่าใครแก้) · `end` ว่าง = ยังไม่เสร็จ (เปิดให้คนขับกด “ฝึกเสร็จ” ใหม่ — เฉพาะวันนี้)
 * · ต้องมีเหตุผลเสมอ (Bew 7 ธ.ค. 2569)
 */
export async function rcCheckin(id: string, input: unknown, actor: HrActor): Promise<CheckinRecord> {
  const [applicationId, date] = id.split(":");
  const body = (input ?? {}) as { start?: unknown; end?: unknown; note?: unknown };
  const start = typeof body.start === "string" ? body.start : "";
  const end = typeof body.end === "string" ? body.end : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";
  const today = todayInBangkok();
  if (!ISO.test(date ?? "") || date > today) throw new RecruitmentError("วันที่ไม่ถูกต้อง");
  if (!HHMM.test(start) || (end && (!HHMM.test(end) || end <= start))) throw new RecruitmentError("ใส่เวลาเริ่ม–เสร็จให้ถูกต้อง");
  if (!end && date !== today) throw new RecruitmentError("วันที่ผ่านไปแล้วต้องมีเวลาเสร็จ");
  if (!note) throw new RecruitmentError("ใส่เหตุผล");

  const found = await getTraineeRecordByApplication(applicationId);
  if (!found?.record.match) throw new RecruitmentError("ผู้สมัครนี้ไม่ได้ผูก JR อยู่ — ลงเวลาไม่ได้");
  const col = await checkins();
  const existing = await col.findOne({ _id: id });

  const at = (hhmm: string) => new Date(`${date}T${hhmm}:00+07:00`).toISOString();
  const rc = { by: actor.name, at: new Date().toISOString(), note };
  const doc = await col.findOneAndUpdate(
    { _id: id },
    {
      $set: {
        requisitionId: existing?.requisitionId ?? found.record.id,
        applicationId,
        date,
        source: existing?.source ?? ("rc" as const),
        startAt: at(start),
        ...(end ? { endAt: at(end) } : {}),
        rc,
      },
      ...(end ? {} : { $unset: { endAt: "", endGeo: "", endGeoMiss: "" } }),
    },
    { upsert: true, returnDocument: "after", projection: { meta: 0 } },
  );
  await markTraining(existing?.requisitionId ?? found.record.id, date);
  return toRecord(doc!, today);
}

/**
 * ลบการลงเวลาทั้งแถว (รวมเซลฟี่บน S3) — ให้คนขับลงใหม่ได้ (วันนี้) หรือ RC ลงแทนใหม่ ·
 * คำตอบแบบประเมินของวันนั้นไม่ถูกแตะ · `ฝ` ที่ระบบลงให้ถูกถอนด้วย (ที่ RC แก้แล้วไม่แตะ)
 */
export async function deleteCheckin(id: string): Promise<void> {
  const col = await checkins();
  const doc = await col.findOne({ _id: id }, { projection: { photoKey: 1, requisitionId: 1, date: 1 } });
  if (!doc) throw new RecruitmentError("ไม่พบการลงเวลานี้");
  if (doc.photoKey) await deleteMedia(doc.photoKey);
  await col.deleteOne({ _id: id });
  await unmarkTrainingFromCheckin(doc.requisitionId, doc.date).catch((err) =>
    console.warn("[trainee-checkin] ถอน ฝ ไม่สำเร็จ —", err),
  );
}

/* ---------------------------------------------------------------- ลบรูปตามรอบ */

export interface CheckinPurgeReport {
  dryRun: boolean;
  purged: { id: string; startAt: string }[];
  failed: { id: string; error: string }[];
}

/**
 * ลบเซลฟี่ที่ลงเวลาไว้ครบ `PHOTO_RETENTION_DAYS` วัน — เรียกจาก cron `media-retention` วันละครั้ง
 * ลบ S3 ก่อนแล้วค่อยล้าง `photoKey` (ล้มกลางทาง = รอบหน้าลองใหม่ได้) · เวลา + GPS เก็บต่อ
 */
export async function purgeCheckinPhotos({ dryRun = false }: { dryRun?: boolean } = {}): Promise<CheckinPurgeReport> {
  const cutoff = new Date(Date.now() - PHOTO_RETENTION_DAYS * 86_400_000).toISOString();
  const col = await checkins();
  const due = await col
    .find({ photoKey: { $exists: true }, startAt: { $lt: cutoff } }, { projection: { photoKey: 1, startAt: 1 } })
    .limit(500)
    .toArray();
  const report: CheckinPurgeReport = { dryRun, purged: [], failed: [] };
  for (const doc of due) {
    try {
      if (!dryRun) {
        await deleteMedia(doc.photoKey!);
        await col.updateOne({ _id: doc._id }, { $unset: { photoKey: "" }, $set: { photoPurgedAt: new Date().toISOString() } });
      }
      report.purged.push({ id: doc._id, startAt: doc.startAt });
    } catch (err) {
      report.failed.push({ id: doc._id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return report;
}

