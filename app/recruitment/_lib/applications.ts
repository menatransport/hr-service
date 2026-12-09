import { ObjectId, type Collection, type Document, type WithId } from "mongodb";
import { after } from "next/server";

import { hrCol } from "@/lib/db";
import { nextSeq } from "@/lib/db/counters";
import { DRAFT_PREFIX, mediaKeyOf, mediaUrl } from "@/lib/media";
import { copyMedia, deleteMedia, deleteMediaFolder, keyPart, mediaKeys } from "@/lib/s3";
import { notifyNewApplication } from "./chat-notify";
import { CONSENT_ITEMS, CONSENT_VERSION, hasRequiredConsent } from "./consent";
import {
  KEY_FULL_NAME,
  KEY_PHONE,
  applicantAge,
  composeName,
  digitsOnly,
  displayAnswer,
  emptyAnswer,
  findByRole,
  formatPhone,
  isBlank,
  validateAnswer,
  validateDocumentField,
  visibleQuestions,
  type DocSlot,
} from "./form";
import { listDocSlots } from "./doc-slots";
import { todayInBangkok } from "@/lib/record-case-flow";
import { DEFAULT_RECRUIT_SITE, isRecruitSite, recruitSiteLabel, type RecruitSite } from "./sites";
import { mergeRatingAnswers, summarizeRating } from "./driver-rating";
import { eraseHrDocuments } from "./hr-document-records-store";
import { listActiveQuestions, RecruitmentError } from "./questions";
import {
  DOCUMENT_FIELDS,
  EMPTY_DOCUMENT_DATA,
  EMPTY_DOCUMENT_META,
  EMPTY_INTERVIEW,
  EMPTY_RATING,
  EXIT_REASONS,
  isApplicationStatus,
  isExitReason,
  EXIT_REASON_NOTE_MAX,
  OTHER_EXIT_REASON,
  RESERVE_FROM,
  RESERVE_TEXT_MAX,
  isInterviewResult,
  normalizeStatus,
  QUESTION_SECTIONS,
  statusFromResult,
  STATUS_LABEL,
  type AnswerMap,
  type BlacklistEntry,
  type AnswerValue,
  type Application,
  type ApplicationFile,
  type ApplicationStatus,
  type ApplicationSummary,
  type ConsentRecord,
  type DocumentData,
  type DocumentMeta,
  type ExitReason,
  type InterviewRecord,
  type Question,
  type QuestionKind,
  type SectionId,
  type QuestionSnapshot,
  type RatingRecord,
  type TimelineEntry,
} from "./types";

/**
 * ใบสมัครของผู้สมัครขับรถ — **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 *
 * คอลเลกชัน `recruitment_regist_answer` ตามที่ระบุไว้ใน
 * `app/recruitment/regist/requirment.md`
 *
 * เก็บทุกอย่างไว้ใน **เอกสารเดียวต่อหนึ่งใบสมัคร** — คำตอบ ไฟล์แนบ หลักฐาน
 * ความยินยอม และไทม์ไลน์สถานะ · ไม่มีใครอ่านสี่อย่างนี้แยกจากตัวใบสมัคร
 * และหนึ่งใบมีไทม์ไลน์ไม่กี่แถว จึงไม่ต้อง join และอ่านหน้าเดียวจบด้วยคำสั่งเดียว
 * (ท่าเดียวกับ `lib/record-cases.ts`)
 */

/** ใบสมัครซ้ำจากเบอร์เดิมภายในกี่วันถึงจะถูกปัดกลับ */
const DUPLICATE_WINDOW_DAYS = 30;

/* ------------------------------------------------------------ รูปในฐานข้อมูล */

interface ApplicationDoc {
  ref: string;
  /** เลขแบบเก่า `DRV-69-0001` ก่อนแปลงเป็น `DRV2601-0001` (4 พ.ย. 2569) — ผู้สมัครยังค้นสถานะด้วยเลขนี้ได้ · ไฟล์แนบเดิมอยู่ในโฟลเดอร์ของเลขนี้ */
  legacyRef?: string;
  status: ApplicationStatus;
  fullName: string;
  /** ตัวเลขล้วน 10 หลัก — จัดรูปตอนแสดงผลด้วย `formatPhone()` */
  phone: string;
  /**
   * เจ้าหน้าที่ที่รับผิดชอบโทรกลับ — **ของฝ่ายบุคคล ไม่ใช่คำตอบของผู้สมัคร**
   *
   * ผู้สมัครตอบมาแล้วว่าคุยกับใครไว้ (คำถาม “ติดต่อเจ้าหน้าที่ท่านใด”) แต่นั่นคือ
   * ความจำของผู้สมัคร ไม่ใช่การมอบหมายงาน · ช่องนี้คือคนที่ตอนนี้ถือใบนี้อยู่จริง
   * และเปลี่ยนมือได้เมื่อส่งต่องานกัน
   */
  contactOwner: string;
  /** สาขาที่ฝ่ายบุคคลย้ายใบไป (แท็บหน้าผู้สมัคร) · ไม่มี = ลาดกระบัง — อ่านผ่าน `siteOf()` */
  site?: RecruitSite;
  interview: InterviewRecord;
  exitReason: ExitReason;
  /** ใบเก่ายังไม่มีคีย์นี้ — อ่านผ่าน `exitNoteOf()` เสมอ */
  exitReasonNote?: string;
  /** ใบเก่ายังไม่มีคีย์นี้ — อ่านผ่าน `blacklistOf()` เสมอ */
  blacklist?: boolean;
  /** ลูกค้า/แพล้นท์ที่สำรองไว้ — อ่านผ่าน `reserveOf()` (มีความหมายเฉพาะใบ `reserve`) */
  reserveCustomer?: string;
  reservePlant?: string;
  /** ลูกค้า/แพล้นท์ที่ผูกไว้ก่อนจากคอลัมน์สนใจงานเขต — ใบเก่าไม่มีคีย์ อ่านผ่าน `zoneOf()` */
  zoneCustomer?: string;
  zonePlant?: string;
  answers: AnswerMap;
  questionSnapshot: QuestionSnapshot[];
  /** คะแนน Driver Rating ที่ฝ่ายบุคคลให้เอง — ใบเก่าไม่มีคีย์นี้ อ่านผ่าน `ratingOf()` */
  rating?: RatingRecord;
  files: ApplicationFile[];
  /** ใบเก่าที่ลงฐานก่อนมีช่องนี้ยังไม่มีคีย์ — อ่านผ่าน `documentsOf()` เสมอ */
  documents?: DocumentData;
  documentMeta?: DocumentMeta;
  consent: ConsentRecord;
  timeline: TimelineEntry[];
  /**
   * เวลาที่ผู้สมัครกดยกเลิกเองแล้วข้อมูลถูกลบตามคำขอ — มีค่าเมื่อไหร่แปลว่า
   * **ใบนี้ล็อกถาวร** · เก็บเป็นเวลาไม่ใช่ `true` เพราะต้องตอบให้ได้ว่าลบเมื่อไหร่
   * ถ้าถูกขอให้พิสูจน์ว่าทำตามคำขอจริง (ดู `cancelApplication()`)
   */
  erasedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * ดัชนี (`ref_unique` `phone_recent` `status_recent` `recent` `importKey_sparse`) ประกาศที่
 * `lib/db/registry.mjs` — เดิม cache promise ของ `createIndexes` ไว้โดยไม่มี `.catch` ล้มครั้งเดียว
 * ทั้งโปรเซสพังถาวร ตอนนี้ `ensureIndexesOnce()` ดูแลแทนและลองใหม่เองเมื่อล้ม
 */
function applications(): Promise<Collection<ApplicationDoc>> {
  return hrCol<ApplicationDoc>("applications");
}

/**
 * คำตอบของข้อที่ทำหน้าที่ `role` ในใบนี้ แปลงเป็นข้อความพร้อมแสดง
 * หาไม่เจอ (คำถามถูกลบ / ฟอร์มรุ่นเก่าไม่มีข้อนี้) = `""` ปลายทางขึ้น “—” เอง
 */
function roleAnswer(
  doc: Partial<Pick<ApplicationDoc, "questionSnapshot" | "answers">>,
  role: Parameters<typeof findByRole>[1],
): string {
  const question = findByRole(doc.questionSnapshot ?? [], role);
  if (!question) return "";
  const value = displayAnswer(doc.answers?.[question.key], question.options);
  return value === "—" ? "" : value;
}

/** คำนำหน้าที่ผู้สมัครเลือก — ข้อที่ป้ายมีคำว่า “คำนำหน้า” (แบบเดียวกับ `trainee-report.ts`) */
function titleAnswer(doc: Pick<ApplicationDoc, "questionSnapshot" | "answers">): string {
  const question = doc.questionSnapshot.find((q) => q.label.includes("คำนำหน้า"));
  if (!question) return "";
  const value = displayAnswer(doc.answers[question.key], question.options);
  return value === "—" ? "" : value;
}

/**
 * ประสบการณ์ขับรถโม่ปูน — ข้อที่ป้ายมี “โม่ปูน”/“มิกเซอร์” (ไม่ใช่ข้อ “กี่ปี”) · ชุดตั้งต้นตอบ “เคย”
 * ต่อปีจากข้อ “ขับรถมิกเซอร์มากี่ปี” เป็น “เคย · 3–5 ปี” · คอลัมน์แท็บฝึกงาน (Bew 9 ธ.ค. 2569)
 */
function mixerAnswer(doc: Pick<ApplicationDoc, "questionSnapshot" | "answers">): string {
  const answer = (pick: (label: string) => boolean) => {
    const question = doc.questionSnapshot?.find((q) => pick(q.label));
    const value = question ? displayAnswer(doc.answers?.[question.key], question.options).trim() : "";
    return value === "—" ? "" : value;
  };
  const value = answer((l) => /โม่ปูน|มิกเซอร์/.test(l) && !l.includes("กี่ปี"));
  if (value !== "เคย") return value;
  const years = answer((l) => /โม่ปูน|มิกเซอร์/.test(l) && l.includes("กี่ปี"));
  return years ? `เคย · ${years}` : value;
}

/**
 * ชื่อเล่นที่ผู้สมัครตอบ — ข้อที่ป้ายมีคำว่า “ชื่อเล่น” (กติกาเดียวกับ `FACT_RULES.nickname` ใน
 * `hr-documents.ts`) · ตอบ “-” = ไม่มี · ทุกหน้าที่โชว์ “ชื่อ (ชื่อเล่น)” อ่านจากตัวนี้ (Bew 9 พ.ย. 2569)
 */
export function nicknameAnswer(doc: Partial<Pick<ApplicationDoc, "questionSnapshot" | "answers">>): string {
  const question = doc.questionSnapshot?.find((q) => q.label.includes("ชื่อเล่น"));
  if (!question) return "";
  const value = displayAnswer(doc.answers?.[question.key], question.options).trim();
  return value === "—" || value === "-" ? "" : value;
}

/** ชื่อเต็มของใบนี้ — ต่อ “ชื่อ” กับ “นามสกุล” ที่คลังคำถามจริงแยกเป็นคนละข้อ */
export function fullNameOf(
  doc: Partial<Pick<ApplicationDoc, "fullName" | "questionSnapshot" | "answers">>,
): string {
  return composeName(doc.fullName ?? "", roleAnswer(doc, "last_name"));
}

/**
 * เจ้าหน้าที่ที่ผู้สมัครบอกเองว่าเคยคุยไว้ — ใช้เป็นค่าสำรองของ “ผู้ติดต่อกลับ”
 * ตอนที่ยังไม่มีใครกดรับเรื่อง เพราะคนนั้นคือคนที่รู้เรื่องใบนี้ดีที่สุดในตอนนั้น
 *
 * ตัวเลือก “ยังไม่มีใครติดต่อ” ถูกตัดทิ้ง — เป็นคำตอบว่า *ไม่มี* ไม่ใช่ชื่อคน
 * ถ้าปล่อยผ่านไป คอลัมน์ผู้ติดต่อกลับจะอ่านเหมือนมีคนชื่อนี้รับผิดชอบอยู่จริง
 */
function declaredContact(doc: Pick<ApplicationDoc, "questionSnapshot" | "answers">): string {
  const name = roleAnswer(doc, "hr_contact");
  return name.includes("ยังไม่มี") ? "" : name;
}

/** เติมฟิลด์ที่ใบรุ่นเก่ายังไม่มีให้ครบ — หน้าจอจึงไม่ต้องคอยเช็ค `undefined` เอง */
function interviewOf(doc: Pick<ApplicationDoc, "interview">): InterviewRecord {
  return { ...EMPTY_INTERVIEW, ...(doc.interview ?? {}) };
}

/**
 * ใบนี้ถูกล้างข้อมูลตามคำขอของผู้สมัครไปแล้วหรือยัง — **ตัวตัดสินว่าล็อกหรือไม่ล็อก**
 *
 * ใบที่ผู้สมัครกดถอนความยินยอมไว้ก่อนจะถอดสถานะนั้นออก (17 ก.ย. 2026) ไม่มี
 * `erasedAt` ในฐาน มีแต่ `status: "withdrawn"` — ถ้าดูแค่ช่องใหม่ช่องเดียว ใบพวกนั้น
 * จะกลายเป็นใบที่แก้ได้ทั้งที่เนื้อหาถูกลบไปแล้ว จึงนับค่าเดิมเป็นร่องรอยด้วย
 */
function erasedOf(doc: Pick<ApplicationDoc, "erasedAt" | "status">): boolean {
  return Boolean(doc.erasedAt) || (doc.status as string) === "withdrawn";
}

/** ใบเก่ายังไม่มีช่องนี้ — เติมค่าว่างให้ครบทุกช่องตอนอ่าน ไม่ใช่ตอน migrate */
function documentsOf(doc: Pick<ApplicationDoc, "documents">): DocumentData {
  return { ...EMPTY_DOCUMENT_DATA, ...(doc.documents ?? {}) };
}

function documentMetaOf(doc: Pick<ApplicationDoc, "documentMeta">): DocumentMeta {
  return { ...EMPTY_DOCUMENT_META, ...(doc.documentMeta ?? {}) };
}

function ratingOf(doc: Pick<ApplicationDoc, "rating">): RatingRecord {
  return { ...EMPTY_RATING, ...(doc.rating ?? {}), answers: doc.rating?.answers ?? {} };
}

/** ติด Blacklist เฉพาะใบที่ยกเลิกอยู่เท่านั้น — กันค่าค้างในใบที่ถูกเปิดกลับเข้าสาย */
function blacklistOf(doc: Pick<ApplicationDoc, "blacklist" | "status">): boolean {
  return doc.blacklist === true && normalizeStatus(doc.status) === "cancelled";
}

/** เหตุผลที่พิมพ์เอง — มีความหมายเฉพาะข้อ “อื่นๆ” ค่าที่ค้างในข้ออื่นถูกทิ้งตอนอ่าน */
function exitNoteOf(doc: Pick<ApplicationDoc, "exitReason" | "exitReasonNote">): string {
  return doc.exitReason === OTHER_EXIT_REASON ? (doc.exitReasonNote ?? "") : "";
}

/** ลูกค้า/แพล้นท์ที่สำรองไว้ — ค่าที่ค้างในใบที่ไม่ได้สำรองแล้วถูกทิ้งตอนอ่าน */
function reserveOf(
  doc: Pick<ApplicationDoc, "status" | "reserveCustomer" | "reservePlant">,
): { reserveCustomer: string; reservePlant: string } {
  return normalizeStatus(doc.status) === "reserve"
    ? { reserveCustomer: doc.reserveCustomer ?? "", reservePlant: doc.reservePlant ?? "" }
    : { reserveCustomer: "", reservePlant: "" };
}

/** ลูกค้า/แพล้นท์ที่ผูกไว้ก่อน — ไม่ขึ้นกับสถานะ (ค่าอยู่ติดใบไปจนกว่าฝ่ายบุคคลจะล้าง) */
function zoneOf(doc: Pick<ApplicationDoc, "zoneCustomer" | "zonePlant">): { zoneCustomer: string; zonePlant: string } {
  return { zoneCustomer: doc.zoneCustomer ?? "", zonePlant: doc.zonePlant ?? "" };
}

function siteOf(doc: Pick<ApplicationDoc, "site">): RecruitSite {
  return isRecruitSite(doc.site) ? doc.site : DEFAULT_RECRUIT_SITE;
}

function toApplication(doc: WithId<ApplicationDoc>): Application {
  return {
    id: doc._id.toHexString(),
    ref: doc.ref,
    status: normalizeStatus(doc.status),
    fullName: fullNameOf(doc),
    phone: doc.phone,
    contactOwner: doc.contactOwner ?? "",
    site: siteOf(doc),
    interview: interviewOf(doc),
    exitReason: isExitReason(doc.exitReason) ? doc.exitReason : "",
    exitReasonNote: exitNoteOf(doc),
    blacklist: blacklistOf(doc),
    ...reserveOf(doc),
    ...zoneOf(doc),
    answers: doc.answers ?? {},
    questionSnapshot: doc.questionSnapshot ?? [],
    rating: ratingOf(doc),
    files: doc.files ?? [],
    documents: documentsOf(doc),
    documentMeta: documentMetaOf(doc),
    consent: doc.consent,
    timeline: doc.timeline ?? [],
    erased: erasedOf(doc),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/* ------------------------------------------------------------------- เลขอ้างอิง */

/**
 * เลขใบสมัคร `DRV2610-0001` = ปี ค.ศ. 2 หลัก + เดือน (แบบเดียวกับ RQ) · **เลขรันนับใหม่ทุกปี
 * ไม่ใช่ทุกเดือน** (Bew 25 ต.ค. 2569) เดือนเป็นแค่ป้ายบอกช่วงเวลา · ใบเลขเก่า `DRV-69-0316`
 * แปลงเป็น `DRV2611-0316` แล้ว (4 พ.ย. 2569, เลขท้ายเดิม เดือนตามวันที่สมัคร เลขเก่าอยู่ใน
 * `legacyRef`) และตัวนับ `recruitment:2026` ถูกดันให้ต่อจากเลขเก่าของปีนั้น
 * (`backups/convert_legacy_drv_refs.mjs`)
 */
export function applicationRef(year: number, month: number, seq: number): string {
  return `DRV${String(year % 100).padStart(2, "0")}${String(month).padStart(2, "0")}-${String(seq).padStart(4, "0")}`;
}

export function applicationRefCounter(year: number): string {
  return `recruitment:${year}`;
}

/**
 * เลขอ้างอิงถัดไป — `findOneAndUpdate` + `$inc` เป็น atomic ระดับเอกสาร
 * สองคนกดส่งพร้อมกันจึงไม่มีทางได้เลขเดียวกัน (นับด้วย `countDocuments` ชนแน่นอน)
 * และมีดัชนี unique บน `ref` เป็นตาข่ายชั้นสุดท้ายอีกที
 */
async function nextRef(): Promise<string> {
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  const seq = await nextSeq("recruitmentCounters", applicationRefCounter(year));
  return applicationRef(year, month, seq);
}

/* --------------------------------------------------------------- ตรวจข้อมูลเข้า */

export function snapshotOf(questions: Question[]): QuestionSnapshot[] {
  return questions.map((q) => ({
    key: q.key,
    section: q.section,
    label: q.label,
    kind: q.kind,
    options: q.options,
    sensitive: q.sensitive,
  }));
}

/** ค่าที่ client ส่งมาถูกหล่อให้เข้ารูปตามชนิดคำถามก่อนตรวจเสมอ */
function coerce(
  /* รับแค่สองช่องที่ใช้จริง — เวลาฝ่ายบุคคลแก้คำตอบของใบเก่า สิ่งที่มีให้ใช้คือ
     **สำเนาคำถามในใบ** (`QuestionSnapshot`) ไม่ใช่คำถามเต็มใบจากคลัง */
  question: Pick<Question, "kind" | "options">,
  raw: unknown,
): AnswerValue {
  if (question.kind === "multi") {
    const list = Array.isArray(raw) ? raw : [];
    const allowed = new Set(question.options.map((o) => o.value));
    return list.filter((v): v is string => typeof v === "string" && allowed.has(v));
  }

  const value = typeof raw === "string" ? raw.trim() : "";
  if (question.kind === "single") {
    return question.options.some((o) => o.value === value) ? value : "";
  }
  if (question.kind === "tel" || question.kind === "nid" || question.kind === "number") {
    return digitsOnly(value);
  }
  return value.slice(0, 2000);
}

/**
 * ตรวจคำตอบทั้งใบด้วยคลังคำถาม ณ เวลาที่ส่ง
 *
 * ตรวจซ้ำฝั่งเซิร์ฟเวอร์ทั้งที่หน้าจอตรวจไปแล้ว เพราะคนยิง API ตรงข้ามหน้าจอไปได้
 * และเพราะคลังคำถามอาจถูกแก้ระหว่างที่ผู้สมัครกำลังกรอกค้างอยู่
 */
function buildAnswers(
  questions: Question[],
  raw: Record<string, unknown>,
): AnswerMap {
  const answers: AnswerMap = {};

  // เดินทีละหมวดตามลำดับจริง เพราะเงื่อนไขของข้อหลังอ่านคำตอบของข้อหน้า
  for (const section of QUESTION_SECTIONS) {
    for (const q of visibleQuestions(questions, section.id, answers)) {
      const value = coerce(q, raw[q.key]);
      const message = validateAnswer(q, value);
      if (message) throw new RecruitmentError(`${q.label} — ${message}`);
      answers[q.key] = isBlank(value) ? emptyAnswer(q.kind) : value;
    }
  }

  return answers;
}

/**
 * ไฟล์แนบตอนส่งใบสมัคร — รับเฉพาะช่องที่**เปิดแสดงอยู่ตอนนี้** และบังคับตามค่าที่
 * ตั้งใน Section 4 · ช่องที่ถูกซ่อนระหว่างผู้สมัครกรอกค้างอยู่ถูกทิ้งเงียบ ๆ
 * ไม่ปัดตกทั้งใบ เพราะผู้สมัครไม่ได้ทำอะไรผิด
 */
function buildFiles(raw: unknown, docSlots: DocSlot[]): ApplicationFile[] {
  const list = Array.isArray(raw) ? raw : [];
  const slots = new Map(docSlots.filter((s) => s.visible).map((s) => [s.id, s]));
  const now = new Date().toISOString();
  const files: ApplicationFile[] = [];
  const seen = new Set<string>();

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const { slot, url } = item as { slot?: unknown; url?: unknown };
    if (typeof slot !== "string" || !slots.has(slot) || seen.has(slot)) continue;
    if (typeof url !== "string" || !(isDraftUrl(url) || /^https?:\/\//.test(url))) continue;
    seen.add(slot);
    files.push({ slot, label: slots.get(slot)?.label, url, uploadedAt: now });
  }

  const missing = [...slots.values()].filter((s) => s.required && !seen.has(s.id));
  if (missing.length) {
    throw new RecruitmentError(
      `ยังไม่ได้แนบ${missing.map((s) => s.label).join(" · ")}`,
    );
  }

  return files;
}

/** ลิงก์ไฟล์ร่างที่ผู้สมัครอัประหว่างกรอก (`POST /api/recruitment/public/uploads`) */
function isDraftUrl(url: string): boolean {
  return Boolean(mediaKeyOf(url)?.startsWith(DRAFT_PREFIX));
}

/**
 * ย้ายไฟล์ร่างเข้าโฟลเดอร์ของใบสมัคร `mass-image/applications/{ref}/{slot}/` ตอนกดส่ง
 *
 * **คัดลอกให้ครบทุกไฟล์ก่อนบันทึกใบสมัคร** — ไฟล์ร่างหายเองใน 1 วัน (lifecycle ของ
 * bucket) ถ้าบันทึกใบที่ยังชี้ไฟล์ร่างไว้ เอกสารจะหายไปเงียบ ๆ ในวันรุ่งขึ้น · คัดลอก
 * ไม่ผ่าน (ร่างหมดอายุแล้ว) = ปัดตกทั้งใบพร้อมบอกให้แนบใหม่ ผู้สมัครแก้เองได้
 * ลิงก์ที่ไม่ใช่ไฟล์ร่าง (Spaces สาธารณะสมัยก่อน) ผ่านไปตามเดิม
 */
async function promoteDraftFiles(
  files: ApplicationFile[],
  ref: string,
): Promise<{ files: ApplicationFile[]; drafts: string[] }> {
  const drafts: string[] = [];
  const out: ApplicationFile[] = [];
  for (const file of files) {
    const from = isDraftUrl(file.url) ? mediaKeyOf(file.url) : null;
    if (!from) {
      out.push(file);
      continue;
    }
    const leaf = from.slice(from.lastIndexOf("/") + 1);
    const to = `${mediaKeys.applicationFolder(ref)}${keyPart(file.slot)}/${leaf}`;
    try {
      await copyMedia(from, to);
    } catch {
      throw new RecruitmentError(
        `ไฟล์${file.label ? ` “${file.label}”` : "แนบ"}หมดอายุหรือหาไม่พบ — กรุณาแนบใหม่อีกครั้งแล้วกดส่ง`,
      );
    }
    drafts.push(from);
    out.push({ ...file, url: mediaUrl(to) });
  }
  return { files: out, drafts };
}

/** ลบไฟล์บน S3 ที่ไม่มีใครอ้างถึงแล้ว — ล้มเหลวไม่โยนต่อ (ไฟล์ private เปิดไม่ได้อยู่แล้ว) */
async function dropMedia(urls: string[]): Promise<void> {
  for (const key of urls.map(mediaKeyOf)) {
    if (!key) continue;
    await deleteMedia(key).catch((err: unknown) => {
      console.warn("[applications] ลบไฟล์บน S3 ไม่สำเร็จ —", key, err);
    });
  }
}

function buildConsent(
  raw: unknown,
  meta: { ip: string; userAgent: string },
): ConsentRecord {
  const granted = Array.isArray(raw)
    ? raw.filter((v): v is string => typeof v === "string")
    : [];

  if (!hasRequiredConsent(granted)) {
    throw new RecruitmentError(
      "ยังให้ความยินยอมไม่ครบตามที่จำเป็น — กลับไปที่หน้าความยินยอมแล้วติ๊กให้ครบ",
    );
  }

  return {
    version: CONSENT_VERSION,
    acceptedAt: new Date().toISOString(),
    ip: meta.ip,
    userAgent: meta.userAgent.slice(0, 300),
    items: CONSENT_ITEMS.map((item) => ({
      id: item.id,
      granted: granted.includes(item.id),
    })),
  };
}

/* -------------------------------------------------------------------- เขียน */

export interface SubmitResult {
  ref: string;
  createdAt: string;
}

export async function createApplication(
  body: Record<string, unknown>,
  meta: { ip: string; userAgent: string },
): Promise<SubmitResult> {
  const [questions, docSlots] = await Promise.all([
    listActiveQuestions(),
    listDocSlots(),
  ]);
  if (!questions.length) {
    throw new RecruitmentError(
      "ตอนนี้ยังไม่เปิดรับสมัคร — ลองใหม่อีกครั้งภายหลัง",
    );
  }

  const consent = buildConsent(body.consent, meta);
  const answers = buildAnswers(
    questions,
    (body.answers ?? {}) as Record<string, unknown>,
  );
  const files = buildFiles(body.files, docSlots);
  /* ซ่อนช่องบัตรประชาชนไว้ = ไม่มีรูปบัตรให้อ่านเลขจาก — ไม่รับค่าที่ส่งมา */
  const { documents, documentMeta } = buildApplicantDocuments(
    docSlots.some((s) => s.id === "id_card" && s.visible) ? body : {},
  );

  const fullName = String(answers[KEY_FULL_NAME] ?? "").trim();
  const phone = String(answers[KEY_PHONE] ?? "").trim();
  if (!fullName || !phone) {
    throw new RecruitmentError("ใบสมัครต้องมีชื่อและเบอร์ติดต่อ");
  }

  await guardDuplicate(phone);

  const ref = await nextRef();
  const promoted = await promoteDraftFiles(files, ref);

  const now = new Date().toISOString();
  const doc: ApplicationDoc = {
    ref,
    status: "pending_contact",
    fullName,
    phone,
    contactOwner: "",
    interview: { ...EMPTY_INTERVIEW },
    exitReason: "",
    exitReasonNote: "",
    blacklist: false,
    answers,
    questionSnapshot: snapshotOf(questions),
    files: promoted.files,
    documents,
    documentMeta,
    consent,
    timeline: [
      {
        at: now,
        from: null,
        to: "pending_contact",
        by: "ผู้สมัคร",
        note: "ส่งใบสมัคร",
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  try {
    await (await applications()).insertOne(doc as ApplicationDoc);
  } catch (err) {
    /* บันทึกใบไม่ติด — สำเนาที่เพิ่งคัดลอกเข้าโฟลเดอร์ใบสมัครกลายเป็นกำพร้า ลบทิ้ง
       (ไฟล์ร่างยังอยู่ ผู้สมัครกดส่งซ้ำได้ทันที) */
    await deleteMediaFolder(mediaKeys.applicationFolder(ref)).catch(() => 0);
    throw err;
  }
  /* ไฟล์ร่างไม่ต้องใช้แล้ว — ลบเลยไม่ต้องรอ lifecycle */
  await dropMedia(promoted.drafts.map(mediaUrl));

  /* แจ้ง Google Chat หลังตอบผู้สมัครไปแล้ว — Chat ช้า/ล่มไม่หน่วงหรือทำให้การส่งพัง */
  const requiredSlots = docSlots.filter((s) => s.visible && s.required).map((s) => s.id);
  const attached = new Set(doc.files.map((f) => f.slot));
  after(() =>
    notifyNewApplication({
      ref: doc.ref,
      title: titleAnswer(doc),
      fullName: fullNameOf(doc),
      phone: doc.phone,
      contact: declaredContact(doc),
      portraitKey: mediaKeyOf(doc.files.find((f) => f.slot === "portrait")?.url),
      workZone: roleAnswer(doc, "work_zone"),
      readyToStart: roleAnswer(doc, "ready_date"),
      requiredDocs: { done: requiredSlots.filter((id) => attached.has(id)).length, total: requiredSlots.length },
      fileCount: doc.files.length,
      rating: summarizeRating({ questionSnapshot: doc.questionSnapshot, answers: doc.answers, rating: EMPTY_RATING }),
      createdAt: doc.createdAt,
    }),
  );
  return { ref: doc.ref, createdAt: doc.createdAt };
}

/**
 * เลขบัตร + วันหมดอายุที่ฟอร์มสมัครอ่านจากรูปบัตร (`id-card-ocr.ts`) แล้วผู้สมัครตรวจแล้ว
 *
 * รับจากคนนอกแค่สองช่องของบัตรประชาชน + สามช่องของใบขับขี่ (ชนิด/เลขที่/หมดอายุ — Bew 25 ต.ค. 2569)
 * **ไม่เปิดให้ส่งช่องอื่น** เช่นเลขบัญชี —
 * ช่องพวกนั้นฝ่ายบุคคลเป็นคนกรอกจากรูปเท่านั้น · `verifiedAt` ว่างไว้เสมอ
 * เพราะผู้สมัครรับรองข้อมูลตัวเองไม่ได้ ฝ่ายบุคคลยังต้องกดยืนยันเองที่หน้าเอกสาร
 */
function buildApplicantDocuments(body: Record<string, unknown>): {
  documents: DocumentData;
  documentMeta: DocumentMeta;
} {
  const raw = (body.documents ?? {}) as Record<string, unknown>;
  const picked =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? {
          nationalId: raw.nationalId ?? "",
          idCardExpiry: raw.idCardExpiry ?? "",
          licenseType: raw.licenseType ?? "",
          licenseNo: raw.licenseNo ?? "",
          licenseExpiry: raw.licenseExpiry ?? "",
        }
      : {};
  const { documents } = editDocuments(EMPTY_DOCUMENT_DATA, picked);
  return {
    documents,
    documentMeta: {
      ...EMPTY_DOCUMENT_META,
      source: body.documentSource === "ocr" ? "ocr" : "manual",
    },
  };
}

/**
 * กันส่งซ้ำจากเบอร์เดิม
 *
 * ระบบนี้ไม่มีการยืนยันเบอร์ด้วย OTP เบอร์จึงเป็นหลักฐานตัวตนเดียวที่มี —
 * ปัดใบซ้ำภายใน 30 วันเพื่อไม่ให้ฝ่ายบุคคลต้องไล่โทรหาคนเดิมหลายรอบ
 * ใบที่ไม่ผ่านหรือยกเลิกไปแล้วไม่นับ เพราะสมัครใหม่ได้ตามปกติ
 */
async function guardDuplicate(phone: string): Promise<void> {
  const since = new Date(
    Date.now() - DUPLICATE_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const existing = await (
    await applications()
  ).findOne(
    {
      phone,
      createdAt: { $gte: since },
      /* ชื่อสถานะชุดเก่า (`rejected` / `withdrawn`) ยังอยู่ในเงื่อนไขด้วย เพราะใบ
         ที่ปิดไปก่อนเปลี่ยนชุดสถานะยังถือค่าเดิมในฐาน — ถ้าตัดออกจะกลายเป็นว่า
         คนที่เคยไม่ผ่านเมื่อเดือนก่อนสมัครใหม่ไม่ได้ ทั้งที่ควรได้ */
      status: { $nin: ["cancelled", "interview_failed", "withdrawn", "rejected"] as never[] },
    },
    { projection: { ref: 1 } },
  );

  if (existing) {
    throw new RecruitmentError(
      `เบอร์นี้มีใบสมัครที่กำลังพิจารณาอยู่แล้ว (เลขอ้างอิง ${existing.ref}) — ติดตามสถานะได้ที่หน้า “ติดตามใบสมัคร”`,
    );
  }
}

/** สิ่งที่หน้าจอ “จัดการผู้สมัคร” ส่งมาได้ — ไม่ส่งช่องไหนมา = ไม่แตะช่องนั้น */
export interface ApplicationPatch {
  status?: unknown;
  contactOwner?: unknown;
  exitReason?: unknown;
  /** เหตุผลที่พิมพ์เอง — บังคับเมื่อ `exitReason === "other"` · ข้ออื่นถูกทิ้ง */
  exitReasonNote?: unknown;
  /** ขึ้น Blacklist — ต้องเป็น boolean · มีผลเฉพาะใบที่ยกเลิก */
  blacklist?: unknown;
  interview?: unknown;
  /** บันทึกภายในที่จะขึ้นในไทม์ไลน์ ผู้สมัครมองไม่เห็น */
  note?: unknown;
  /**
   * คำตอบในใบสมัครที่ฝ่ายบุคคลแก้ — ส่งมาเฉพาะข้อที่เปลี่ยน เป็น `key` → ค่าใหม่
   * (ดู `editAnswers()`)
   */
  answers?: unknown;
  /** ไฟล์แนบชุดใหม่ทั้งชุด — `slot` → URL (ดู `editFiles()`) */
  files?: unknown;
  /** ข้อมูลที่อ่านจากเอกสาร — ส่งมาเฉพาะช่องที่เปลี่ยน (ดู `editDocuments()`) */
  documents?: unknown;
  /**
   * Driver Rating ที่ฝ่ายบุคคลเลือก — `id` ข้อ → ข้อความคำตอบจาก master · `null` = ลบ
   * (กลับไปใช้คำตอบจากฟอร์ม) · ส่งมาเฉพาะข้อที่เปลี่ยน (ดู `mergeRatingAnswers()`)
   */
  rating?: unknown;
  /** ย้ายสาขา (แท็บหน้าผู้สมัคร) — `RecruitSite` · ใบที่ผูก RQ แล้วอยู่สาขาของ RQ เสมอ ค่านี้ไม่มีผล */
  site?: unknown;
  /** ลูกค้าที่สำรองไว้ — บังคับเมื่อสถานะเป็น `reserve` · ลาดกระบังบังคับ `reservePlant` ด้วย */
  reserveCustomer?: unknown;
  reservePlant?: unknown;
  /** ผูกลูกค้า/แพล้นท์ไว้ก่อน (คอลัมน์สนใจงานเขต) — `""` = ล้าง · สระบุรี+บางปะกงไม่มีแพล้นท์ */
  zoneCustomer?: unknown;
  zonePlant?: unknown;
}

/**
 * ไฟล์แนบที่ฝ่ายบุคคลอัปเพิ่ม/เปลี่ยนให้แทนผู้สมัคร
 *
 * เกิดขึ้นจริงตอนสัมภาษณ์: ผู้สมัครถ่ายทะเบียนบ้านมาเบลอ หรือยังไม่มีหน้าสมุด
 * บัญชีตอนสมัคร แล้วถือตัวจริงมาให้ถ่ายใหม่ที่ออฟฟิศ
 *
 * ต่างจากตอนส่งใบสมัครตรงที่ **ไม่บังคับว่าต้องครบทุกช่องที่จำเป็น** — ใบนี้ผ่าน
 * ด่านนั้นไปตั้งแต่ตอนส่งแล้ว การบังคับซ้ำแปลว่าลบไฟล์เบลอทิ้งก่อนถ่ายใหม่ไม่ได้
 */
function editFiles(
  current: ApplicationFile[],
  raw: unknown,
  docSlots: DocSlot[],
  ref: string,
): ApplicationFile[] {
  /* รับเฉพาะไฟล์ในโฟลเดอร์ของใบนี้เอง (`POST …/applications/{id}/files`) — กันชี้ไปไฟล์ของใบอื่น */
  const own = mediaKeys.applicationFolder(ref);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new RecruitmentError("ไฟล์แนบที่ส่งมาไม่ถูกต้อง");
  }

  /* ทุกช่องในคลังรวมที่ซ่อน + ช่องที่ถูกลบไปแล้วแต่ใบนี้มีไฟล์ค้าง (ลบไฟล์นั้นทิ้งได้) */
  const labels = new Map(docSlots.map((s) => [s.id, s.label]));
  const slots = new Set([...labels.keys(), ...current.map((f) => f.slot)]);
  const bySlot = new Map(current.map((f) => [f.slot, f]));
  const now = new Date().toISOString();

  for (const [slot, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!slots.has(slot)) continue;

    if (value === null || value === "") {
      bySlot.delete(slot);
      continue;
    }
    const unchanged = bySlot.get(slot)?.url === value;
    if (
      typeof value !== "string" ||
      !(unchanged || mediaKeyOf(value)?.startsWith(own) || /^https?:\/\//.test(value))
    ) {
      throw new RecruitmentError("ลิงก์ไฟล์แนบไม่ถูกต้อง");
    }
    /* URL เดิมไม่ถือว่าอัปใหม่ — เวลาแนบต้องไม่ขยับเพราะการกดบันทึกเฉย ๆ */
    if (bySlot.get(slot)?.url === value) continue;
    bySlot.set(slot, {
      slot,
      label: labels.get(slot) ?? bySlot.get(slot)?.label,
      url: value,
      uploadedAt: now,
    });
  }

  /* เรียงตามลำดับในคลัง ไม่ใช่ตามลำดับที่อัป — รายงานกับหน้าจอจึงเรียงเหมือนกัน
     เสมอไม่ว่าใครถ่ายอะไรก่อน · ช่องที่ถูกลบจากคลังแล้วต่อท้าย */
  const rank = new Map(docSlots.map((s, i) => [s.id, i]));
  return [...bySlot.values()].sort(
    (a, b) => (rank.get(a.slot) ?? 999) - (rank.get(b.slot) ?? 999),
  );
}

/**
 * ข้อมูลที่อ่านจากเอกสาร — ตรวจทีละช่องด้วย `DOCUMENT_FIELDS`
 *
 * **ช่องว่างผ่านเสมอ** ต่างจากคำตอบในใบสมัคร: เอกสารที่ถ่ายเบลอครึ่งใบยังต้อง
 * บันทึกส่วนที่อ่านออกได้ · ค่าที่ไม่ผ่านรูปแบบถูกปฏิเสธพร้อมชื่อช่อง เพราะเลข
 * บัญชีผิดหลักเดียวคือเงินเดือนที่โอนไม่เข้า
 */
function editDocuments(
  current: DocumentData,
  raw: unknown,
): { documents: DocumentData; changed: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new RecruitmentError("ข้อมูลจากเอกสารที่ส่งมาไม่ถูกต้อง");
  }

  const documents = { ...current };
  const changed: string[] = [];
  const incoming = raw as Record<string, unknown>;

  for (const field of DOCUMENT_FIELDS) {
    if (!(field.key in incoming)) continue;

    const value =
      field.kind === "nid" || field.kind === "digits"
        ? digitsOnly(text(incoming[field.key], 60))
        : text(incoming[field.key], 200);

    const message = validateDocumentField(field, value);
    if (message) throw new RecruitmentError(`${field.label} — ${message}`);
    if (value === current[field.key]) continue;

    documents[field.key] = value;
    changed.push(field.label);
  }

  return { documents, changed };
}

/**
 * ฝ่ายบุคคลแก้คำตอบในใบสมัครแทนผู้สมัคร
 *
 * เกิดขึ้นจริงทุกวัน: โทรไปแล้วผู้สมัครบอกว่าพิมพ์เบอร์ผิดหนึ่งหลัก หรือกรอก
 * วันเกิดสลับเดือนกับวัน — เดิมต้องให้กรอกใบใหม่ทั้งใบซึ่งทำให้เลขอ้างอิงเปลี่ยน
 * และไทม์ไลน์ที่โทรตามไว้แล้วขาดตอน
 *
 * **ตรวจด้วยสำเนาคำถามในใบนั้น ไม่ใช่คลังคำถามปัจจุบัน** — ใบเก่าถืออยู่กับชุด
 * คำถามของวันที่กรอก ถ้าเอาคลังปัจจุบันมาตรวจ การเพิ่มคำถามใหม่วันนี้จะทำให้
 * ใบเมื่อสามเดือนก่อนแก้ไม่ได้ทั้งใบ
 *
 * **ข้อที่เคยมีคำตอบอยู่แล้วจะลบให้ว่างไม่ได้** — สำเนาคำถามไม่ได้เก็บว่าข้อไหน
 * บังคับกรอก จึงใช้ค่าที่มีอยู่เป็นตัวตัดสินแทน: สิ่งที่ผู้สมัครกรอกมาแล้วหายไป
 * เฉย ๆ คือข้อมูลหาย ไม่ใช่การแก้ไข · ส่วนข้อที่เดิมว่างอยู่ยังปล่อยว่างต่อได้
 *
 * `key` ที่ไม่มีอยู่ในใบถูกเพิกเฉยเงียบ ๆ ไม่ใช่ error — ใบที่ถูกแก้พร้อมกับที่
 * แอดมินอีกคนถอดคำถามออกจากคลังไม่ควรบันทึกไม่ผ่านทั้งใบเพราะข้อที่ไม่มีใครแตะ
 */
function editAnswers(
  snapshot: QuestionSnapshot[],
  current: AnswerMap,
  raw: unknown,
): { answers: AnswerMap; changed: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new RecruitmentError("คำตอบที่ส่งมาไม่ถูกต้อง");
  }

  const answers: AnswerMap = { ...current };
  const changed: string[] = [];

  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const question = snapshot.find((q) => q.key === key);
    if (!question) continue;

    const next = coerce(question, value);
    const message = validateAnswer(
      { kind: question.kind, required: !isBlank(current[key] ?? "") },
      next,
    );
    if (message) throw new RecruitmentError(`${question.label} — ${message}`);

    const settled = isBlank(next) ? emptyAnswer(question.kind) : next;
    if (JSON.stringify(settled) === JSON.stringify(current[key] ?? "")) continue;

    answers[key] = settled;
    changed.push(question.label);
  }

  return { answers, changed };
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** `YYYY-MM-DD` หรือว่าง — ค่าอื่นถือว่าไม่ได้ส่งมา */
function isoDate(value: unknown): string {
  const raw = text(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : "";
}

/** `HH:MM` แบบ 24 ชั่วโมง หรือว่าง */
function clockTime(value: unknown): string {
  const raw = text(value, 5);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(raw) ? raw : "";
}

function mergeInterview(
  current: InterviewRecord,
  raw: unknown,
): InterviewRecord {
  if (!raw || typeof raw !== "object") return current;
  const patch = raw as Record<string, unknown>;
  const pick = <K extends keyof InterviewRecord>(
    key: K,
    read: (v: unknown) => InterviewRecord[K],
  ): InterviewRecord[K] => (key in patch ? read(patch[key]) : current[key]);

  return {
    plan: pick("plan", (v) => text(v, 500)),
    date: pick("date", isoDate),
    time: pick("time", clockTime),
    result: pick("result", (v) => (isInterviewResult(v) ? v : "")),
    note: pick("note", (v) => text(v, 1000)),
  };
}

/**
 * แก้ใบสมัครหนึ่งใบจากหน้า “จัดการผู้สมัคร” — สถานะ ผู้ติดต่อกลับ และแผนสัมภาษณ์
 * อยู่ในคำขอเดียวกัน เพราะฝ่ายบุคคลกรอกทั้งสามอย่างพร้อมกันหลังวางสาย
 *
 * **สถานะถูกอนุมานจากสิ่งที่กรอก** ไม่ต้องเลือกซ้ำอีกช่อง: ลงวันสัมภาษณ์ให้ใบที่ยัง
 * รอติดต่อ = นัดสัมภาษณ์แล้ว · บันทึกผลสัมภาษณ์ = สถานะเดินตามผลนั้นทันที
 * (ดู `statusFromResult()`) · ระบุสถานะมาตรง ๆ ก็ยังชนะการอนุมานเสมอ
 */
export async function updateApplication(
  id: string,
  patch: ApplicationPatch,
  by: string,
): Promise<Application> {
  if (!ObjectId.isValid(id)) throw new RecruitmentError("ไม่พบใบสมัครนี้");

  const col = await applications();
  const found = await col.findOne({ _id: new ObjectId(id) });
  if (!found) throw new RecruitmentError("ไม่พบใบสมัครนี้");

  const current = normalizeStatus(found.status);
  if (erasedOf(found)) {
    throw new RecruitmentError(
      "ผู้สมัครยกเลิกใบนี้เองและข้อมูลถูกลบตามคำขอแล้ว แก้ไขต่อไม่ได้",
    );
  }

  const interview = mergeInterview(interviewOf(found), patch.interview);
  const wasScheduled = interviewOf(found).date !== "";

  let status: ApplicationStatus = current;
  if (patch.status !== undefined) {
    if (!isApplicationStatus(patch.status)) {
      throw new RecruitmentError("สถานะไม่ถูกต้อง");
    }
    status = patch.status;
  } else {
    status = statusFromResult(interview.result) ?? status;
    if (!interview.result && interview.date && !wasScheduled) {
      status = "interview_scheduled";
    }
    /* ลบวันนัดทิ้ง = ยกเลิกนัด ใบต้องถอยกลับไปรอติดต่อ ไม่ใช่ค้างเป็น
       “นัดสัมภาษณ์” ทั้งที่ไม่มีวันนัดเหลืออยู่ในช่องแล้ว */
    if (!interview.date && wasScheduled && status === "interview_scheduled") {
      status = "pending_contact";
    }
  }

  /* ผลสัมภาษณ์กับสถานะต้องเล่าเรื่องเดียวกันเสมอ — เลือกสถานะเป็นสัมภาษณ์ผ่าน
     ทั้งที่ช่องผลยังว่าง ให้ถือว่าผลคืออันนั้น ไม่ใช่ปล่อยให้ขัดกันคาหน้าจอ */
  if (interview.result !== "" && statusFromResult(interview.result) !== status) {
    interview.result = "";
  }
  if (interview.result === "waiting") interview.result = ""; // ไม่มีขั้นรอผลแล้ว (25 ต.ค. 2569)
  if (!interview.result && status === "interview_passed") interview.result = "passed";
  if (!interview.result && status === "cancelled") interview.result = "failed";

  let exitReason: ExitReason = isExitReason(found.exitReason)
    ? found.exitReason
    : "";
  if (patch.exitReason !== undefined) {
    if (!isExitReason(patch.exitReason)) {
      throw new RecruitmentError("เหตุผลออกไม่ถูกต้อง");
    }
    exitReason = patch.exitReason;
  }

  /* เหตุผลที่ยกเลิกไม่ได้บังคับตั้งแต่ตอนเปลี่ยนสถานะ — ฝ่ายบุคคลกดยกเลิกจาก
     ช่องสถานะก่อน แล้วค่อยเลือกเหตุผลในคอลัมน์ถัดไป (ดู `ReasonCell`) ·
     แต่ใบที่กลับเข้าสายแล้วต้องไม่มีเหตุผลค้างอยู่ ไม่งั้นรายงานสิ้นเดือนจะนับซ้ำ */
  if (status !== "cancelled") exitReason = "";

  /* ข้อ “อื่นๆ” ต้องมีข้อความเสมอ — ไม่งั้นยอดสิ้นเดือนได้กอง “อื่นๆ” ที่ไม่มีใคร
     รู้ว่าข้างในคืออะไร · ข้ออื่นล้างข้อความทิ้ง ไม่เก็บค่าที่จอไม่ได้แสดง */
  const exitReasonNote =
    exitReason === OTHER_EXIT_REASON
      ? patch.exitReasonNote === undefined
        ? exitNoteOf(found)
        : text(patch.exitReasonNote, EXIT_REASON_NOTE_MAX)
      : "";
  if (exitReason === OTHER_EXIT_REASON && !exitReasonNote) {
    throw new RecruitmentError("เลือก “อื่นๆ” แล้วต้องพิมพ์เหตุผลที่ยกเลิกด้วย");
  }

  if (patch.blacklist !== undefined && typeof patch.blacklist !== "boolean") {
    throw new RecruitmentError("ค่า Blacklist ไม่ถูกต้อง");
  }
  const wasBlacklisted = blacklistOf(found);
  /* กติกาเดียวกับเหตุผลที่ยกเลิก — ใบที่กลับเข้าสายต้องไม่มี Blacklist ค้างอยู่ */
  const blacklist =
    status === "cancelled"
      ? ((patch.blacklist as boolean | undefined) ?? wasBlacklisted)
      : false;

  const contactOwner =
    patch.contactOwner === undefined
      ? (found.contactOwner ?? "")
      : text(patch.contactOwner, 80);

  if (patch.site !== undefined && !isRecruitSite(patch.site)) throw new RecruitmentError("สาขาไม่ถูกต้อง");
  const site = patch.site === undefined ? siteOf(found) : (patch.site as RecruitSite);

  /* สำรอง (Bew 18 พ.ย. 2569) — เข้าได้จากรอการติดต่อ/นัดสัมภาษณ์เท่านั้น · ลูกค้าบังคับ · ลาดกระบังบังคับแพล้นท์
     (สระบุรี+บางปะกงไม่มีแพล้นท์) · ไม่ผูก JR — ใบที่ผูกอยู่ถูกปลดใน `syncRequisitionForApplication()`
     · ออกจากสำรอง = ล้างลูกค้า/แพล้นท์ทิ้ง เหมือนเหตุผลที่ยกเลิก */
  if (status === "reserve" && current !== "reserve" && !RESERVE_FROM.includes(current)) {
    throw new RecruitmentError(
      `ย้ายเป็นสำรองได้เฉพาะใบที่${RESERVE_FROM.map((s) => STATUS_LABEL[s]).join("หรือ")}`,
    );
  }
  const reserveCustomer =
    status !== "reserve"
      ? ""
      : patch.reserveCustomer === undefined
        ? reserveOf(found).reserveCustomer
        : text(patch.reserveCustomer, RESERVE_TEXT_MAX);
  const reservePlant =
    status !== "reserve" || site !== "latkrabang"
      ? ""
      : patch.reservePlant === undefined
        ? reserveOf(found).reservePlant
        : text(patch.reservePlant, RESERVE_TEXT_MAX);
  if (status === "reserve" && !reserveCustomer) throw new RecruitmentError("สำรองต้องระบุลูกค้า");
  if (status === "reserve" && site === "latkrabang" && !reservePlant)
    throw new RecruitmentError("สำรองของลาดกระบังต้องระบุแพล้นท์");
  /* ผูกลูกค้า/แพล้นท์ไว้ก่อน (Bew 3 ธ.ค. 2569) — ไม่บังคับ ไม่ผูก JR · แพล้นท์มีเฉพาะลาดกระบัง · ไม่มีลูกค้า = ไม่มีแพล้นท์ */
  const zoneBefore = zoneOf(found);
  const zoneCustomer =
    patch.zoneCustomer === undefined ? zoneBefore.zoneCustomer : text(patch.zoneCustomer, RESERVE_TEXT_MAX);
  const zonePlant =
    !zoneCustomer || site !== "latkrabang"
      ? ""
      : patch.zonePlant === undefined
        ? zoneBefore.zonePlant
        : text(patch.zonePlant, RESERVE_TEXT_MAX);
  const zoneChanged = zoneCustomer !== zoneBefore.zoneCustomer || zonePlant !== zoneBefore.zonePlant;

  const reserveChanged =
    status === "reserve" &&
    (reserveCustomer !== reserveOf(found).reserveCustomer || reservePlant !== reserveOf(found).reservePlant);

  /* คำตอบในใบ — ฝ่ายบุคคลแก้แทนผู้สมัครได้ (ดู `editAnswers()`) · ชื่อกับเบอร์
     ที่แยกเก็บไว้นอก `answers` ต้องถูกคำนวณใหม่ตาม ไม่งั้นตารางกับใบจะไม่ตรงกัน */
  const edit =
    patch.answers === undefined
      ? null
      : editAnswers(
          found.questionSnapshot ?? [],
          found.answers ?? {},
          patch.answers,
        );
  const answers = edit?.answers ?? found.answers ?? {};
  const fullName = String(answers[KEY_FULL_NAME] ?? found.fullName ?? "").trim();
  const phone = String(answers[KEY_PHONE] ?? found.phone ?? "").trim();
  const edited = edit?.changed ?? [];

  const now = new Date().toISOString();

  /* ไฟล์แนบและข้อมูลที่อ่านจากเอกสาร — ฝ่ายบุคคลอัปแทนผู้สมัครได้ตอนสัมภาษณ์ */
  const files =
    patch.files === undefined
      ? (found.files ?? [])
      : editFiles(found.files ?? [], patch.files, await listDocSlots(), found.ref);

  /* เทียบเป็นคู่ช่อง→URL ไม่ใช่เทียบจำนวน — เปลี่ยนรูปทะเบียนบ้านที่เบลอเป็นรูป
     ใหม่ทำให้จำนวนเท่าเดิม แต่เป็นการเปลี่ยนเอกสารที่ต้องมีร่องรอย */
  const fileKey = (list: ApplicationFile[]) =>
    list.map((f) => `${f.slot}:${f.url}`).join("|");
  const filesChanged =
    patch.files !== undefined && fileKey(files) !== fileKey(found.files ?? []);

  const docEdit =
    patch.documents === undefined
      ? null
      : editDocuments(documentsOf(found), patch.documents);

  const documents = docEdit?.documents ?? documentsOf(found);
  const documentMeta: DocumentMeta = docEdit
    ? { verifiedBy: by, verifiedAt: now, source: "manual" }
    : documentMetaOf(found);

  /* Driver Rating — เซิร์ฟเวอร์ตรวจกับ master เอง (คำตอบต้องมีใน master) ·
     คะแนนไม่ได้ส่งมาจากจอ จึงปลอมคะแนนผ่าน API ไม่ได้ */
  let ratingEdit: { answers: Record<string, string>; changed: number } | null = null;
  if (patch.rating !== undefined) {
    try {
      ratingEdit = mergeRatingAnswers(ratingOf(found).answers, patch.rating);
    } catch (err) {
      throw new RecruitmentError(err instanceof Error ? err.message : "บันทึกผลประเมินไม่สำเร็จ");
    }
  }
  const rating: RatingRecord = ratingEdit?.changed
    ? { answers: ratingEdit.answers, by, at: now }
    : ratingOf(found);

  /* แก้อะไรก็ตามต้องเหลือร่องรอยเสมอว่าใครแก้อะไรเมื่อไหร่ — ใบสมัครเป็นเอกสาร
     ที่ใช้ตัดสินใจจ้างคน การแก้ที่ไม่มีใครรู้ว่าเกิดขึ้นคือการแก้ที่ตรวจสอบไม่ได้ */
  const trail = [
    edited.length ? `แก้ไขคำตอบในใบสมัคร · ${edited.join(" · ")}` : "",
    docEdit?.changed.length
      ? `บันทึกข้อมูลจากเอกสาร · ${docEdit.changed.join(" · ")}`
      : "",
    filesChanged ? "ปรับไฟล์เอกสารแนบ" : "",
    site !== siteOf(found) ? `ย้ายสาขา → ${recruitSiteLabel(site)}` : "",
    reserveChanged ? `สำรอง · ${[reserveCustomer, reservePlant].filter(Boolean).join(" · ")}` : "",
    zoneChanged ? (zoneCustomer ? `ผูกงานเขต · ${[zoneCustomer, zonePlant].filter(Boolean).join(" · ")}` : "ล้างงานเขตที่ผูกไว้") : "",
    ratingEdit?.changed ? `ประเมิน Driver Rating · ${ratingEdit.changed} ข้อ` : "",
    /* ขึ้น/ถอด Blacklist คือการตัดสินเรื่องตัวคน ต้องมีร่องรอยว่าใครทำเมื่อไหร่ */
    blacklist !== wasBlacklisted
      ? blacklist
        ? "เพิ่มเป็น Blacklist"
        : "ถอดออกจาก Blacklist"
      : "",
  ].filter(Boolean);

  const note = text(patch.note, 500) || trail.join(" | ").slice(0, 500);

  const timeline = [...(found.timeline ?? [])];

  /* ลงไทม์ไลน์เฉพาะตอนสถานะขยับหรือมีคนเขียนบันทึกไว้ — การแก้เบอร์คนโทรกลับ
     เฉย ๆ ไม่ใช่เหตุการณ์ที่ต้องเก็บเป็นหลักฐาน มีแต่จะทำให้ไทม์ไลน์รก */
  const entry: TimelineEntry | null =
    status !== current || note
      ? { at: now, from: current, to: status, by, note }
      : null;
  if (entry) timeline.push(entry);

  await col.updateOne(
    { _id: found._id },
    {
      $set: {
        status,
        contactOwner,
        interview,
        exitReason,
        exitReasonNote,
        blacklist,
        reserveCustomer,
        reservePlant,
        zoneCustomer,
        zonePlant,
        updatedAt: now,
        ...(site !== siteOf(found) ? { site } : {}),
        ...(edit ? { answers, fullName, phone } : {}),
        ...(filesChanged ? { files } : {}),
        ...(docEdit ? { documents, documentMeta } : {}),
        ...(ratingEdit?.changed ? { rating } : {}),
        ...(entry ? { timeline } : {}),
      },
    },
  );

  /* ไฟล์ที่ถูกเปลี่ยนรูปหรือถอดออก — บันทึกผ่านแล้วถึงลบตัวไฟล์ตามไป */
  if (filesChanged) {
    const kept = new Set(files.map((f) => f.url));
    await dropMedia((found.files ?? []).map((f) => f.url).filter((url) => !kept.has(url)));
  }

  return toApplication({
    ...found,
    status,
    contactOwner,
    interview,
    exitReason,
    exitReasonNote,
    blacklist,
    reserveCustomer,
    reservePlant,
    zoneCustomer,
    zonePlant,
    site,
    answers,
    fullName,
    phone,
    files,
    documents,
    documentMeta,
    rating,
    updatedAt: now,
    timeline,
  });
}

/* -------------------------------------------------------------------- อ่าน */

/**
 * อ่านใบสมัครทีละหลายใบ **พร้อม `questionSnapshot` โดยไม่ส่งสำเนาซ้ำข้ามเน็ต**
 *
 * สำเนาฟอร์มคือ ~31 KB ต่อใบ แต่ใบที่สมัครจากฟอร์มรุ่นเดียวกันถือสำเนา **ก้อนเดียวกันเป๊ะ**
 * (วัด 10 ต.ค. 2026: 264 ใบ = 1 รุ่น) · เดิมดึงมาพร้อมทุกใบ = ก้อนเดิม 264 รอบ ≈ 8 MB
 * ต่อการเปิดตารางหนึ่งครั้ง (~1 วินาที) · ตัวนี้ยิงสองคำสั่งพร้อมกันด้วย `head` ชุดเดียวกัน:
 * ใบสมัคร **ไม่เอาสำเนา** กับ `$group` ด้วยตัวสำเนาเอง → ได้สำเนาทีละรุ่นพร้อมรายการ `_id`
 * แล้วประกบคืนให้ทุกใบ · ผลที่ได้คือสำเนา **เต็มรูปเหมือนเดิมทุกข้อ** ไม่ได้ตัดอะไรทิ้ง
 * (`findByRole()` จับคู่ด้วย label จึงคัดข้อทิ้งตั้งแต่ในฐานไม่ได้ — ดู `ROLE_MATCHERS`)
 *
 * ไม่ใช้ `$facet` รวมเป็นคำสั่งเดียว เพราะผลของ `$facet` เป็นเอกสารเดียวที่ติดเพดาน 16 MB
 * — วันที่ฟอร์มถูกแก้บ่อยจนรุ่นเยอะ หน้าจะพังทั้งหน้า · สองคำสั่งแยกไม่มีเพดานนั้น
 *
 * ⚠️ ใบที่ใช้รุ่นเดียวกันได้สำเนา **อ็อบเจกต์ตัวเดียวกัน** — ขาอ่านเท่านั้น ห้ามแก้ในที่
 */
export async function readApplicationsWithSnapshot<T extends Document>(
  /** `$match` / `$sort` / `$limit` ที่เลือกใบ — ใช้ชุดเดียวกันทั้งสองคำสั่ง */
  head: Document[],
  /** projection ของฟิลด์อื่น **ไม่ต้องใส่ `questionSnapshot`** */
  project: Document,
): Promise<(T & { _id: ObjectId; questionSnapshot: QuestionSnapshot[] })[]> {
  const col = await applications();
  const [docs, versions] = await Promise.all([
    col.aggregate<T & { _id: ObjectId }>([...head, { $project: project }]).toArray(),
    col
      .aggregate<{ _id: QuestionSnapshot[] | null; ids: ObjectId[] }>([
        ...head,
        { $group: { _id: "$questionSnapshot", ids: { $push: "$_id" } } },
      ])
      .toArray(),
  ]);

  const snapshots = new Map<string, QuestionSnapshot[]>();
  for (const version of versions) {
    for (const id of version.ids) snapshots.set(id.toHexString(), version._id ?? []);
  }

  /* ใบที่เข้ามาระหว่างสองคำสั่ง (หรือ `createdAt` เท่ากันตรงขอบ `$limit`) จะไม่อยู่ในชุดรุ่น —
     อ่านสำเนาของใบพวกนั้นตรง ๆ ไม่ใช่ปล่อยเป็นค่าว่าง ไม่งั้นนามสกุล/เขตงานหายเงียบ ๆ */
  const missing = docs.filter((d) => !snapshots.has(d._id.toHexString())).map((d) => d._id);
  if (missing.length) {
    const late = await col
      .find({ _id: { $in: missing } }, { projection: { questionSnapshot: 1 } })
      .toArray();
    for (const doc of late) snapshots.set(doc._id.toHexString(), doc.questionSnapshot ?? []);
  }

  return docs.map((doc) => ({
    ...doc,
    questionSnapshot: snapshots.get(doc._id.toHexString()) ?? [],
  }));
}

/**
 * ฟิลด์ที่ตารางแอดมินใช้จริง — **ที่เหลือไม่ต้องข้ามเน็ตมา**
 *
 * ใบสมัครหนึ่งใบหนักราว 45 KB (10 ต.ค. 2026) ซึ่งเกือบทั้งหมดเป็นของที่ตารางไม่แตะ:
 * `legacyRow` (~12 KB แถวดิบของใบที่นำเข้าจาก Google Form) · `documents` / `documentMeta`
 * (สำเนาเอกสาร) · `consent` · `timeline` (ทุกครั้งที่เปลี่ยนสถานะต่อท้ายไปเรื่อย ๆ)
 * · และ `files` ที่ต้องการแค่จำนวน — projection แบบระบุฟิลด์ที่ต้องการจึงตัดทั้งหมดนี้ให้เอง
 *
 * `questionSnapshot` ไม่อยู่ในนี้ — มาทาง `readApplicationsWithSnapshot()` ทีละรุ่น
 */
const SUMMARY_FIELDS = {
  ref: 1,
  status: 1,
  fullName: 1,
  phone: 1,
  contactOwner: 1,
  site: 1,
  interview: 1,
  exitReason: 1,
  exitReasonNote: 1,
  blacklist: 1,
  reserveCustomer: 1,
  reservePlant: 1,
  zoneCustomer: 1,
  zonePlant: 1,
  erasedAt: 1,
  createdAt: 1,
  updatedAt: 1,
  answers: 1,
  /* สรุป Driver Rating ต้องใช้คะแนนที่ให้เองด้วย — คำตอบมาอยู่แล้ว สำเนาคำถามมาทีละรุ่น */
  rating: 1,
} as const;

/**
 * ทุกใบที่ติด Blacklist — **ไม่จำกัดจำนวน** ต่างจาก `listApplications()` เพราะคนที่
 * ติดไว้เมื่อปีก่อนก็ต้องถูกจับได้ตอนสมัครเข้ามาใหม่วันนี้ ถึงใบเดิมจะหลุดจาก
 * ตารางไปแล้ว · ตารางผู้สมัครเอาไปเทียบชื่อ/เบอร์เอง (`findBlacklistHit()`)
 */
export async function listBlacklist(): Promise<BlacklistEntry[]> {
  const docs = await readApplicationsWithSnapshot<
    Pick<ApplicationDoc, "ref" | "status" | "blacklist" | "fullName" | "phone" | "answers">
  >([{ $match: { blacklist: true } }], {
    ref: 1,
    status: 1,
    blacklist: 1,
    fullName: 1,
    phone: 1,
    answers: 1,
  });

  return docs
    .filter((doc) => blacklistOf(doc))
    .map((doc) => ({ ref: doc.ref, fullName: fullNameOf(doc), phone: doc.phone ?? "" }));
}

/**
 * ใบสมัครใหม่สุดก่อน — ไม่ส่ง `range` = **ทุกใบ** (ตารางแอดมิน) · ส่ง `range` = ทุกใบที่ส่งเข้ามา
 * (`createdAt`) ในช่วง `gte` ≤ t < `lt` (`GET /api/recruitment/applications?year=&month=`)
 *
 * **ไม่จำกัดจำนวนแล้ว** (5 พ.ย. 2569) — เดิมตัดที่ 500 ใบล่าสุด ใบเก่ากว่านั้นหายจากหน้าผู้สมัคร/การนับของ
 * หน้าติดตามเงียบ ๆ (ตอนนั้นมี 426 ใบ) · ใบละ ~0.5 KB ในตาราง ถ้าวันหนึ่งหนักจริงให้แบ่งโหลดตามสถานะ
 * ไม่ใช่ตัดท้ายทิ้ง
 */
export async function listApplications(range?: { gte: string; lt: string }): Promise<ApplicationSummary[]> {
  const docs = await readApplicationsWithSnapshot<
    Omit<
      ApplicationDoc,
      "files" | "documents" | "documentMeta" | "consent" | "timeline" | "questionSnapshot"
    > & { fileCount: number; portrait: { url?: string }[]; licenseType?: string; hasLicenseImage?: boolean; cancelledAt?: string | null }
  >(
    range
      ? [{ $match: { createdAt: { $gte: range.gte, $lt: range.lt } } }, { $sort: { createdAt: -1 } }]
      : [{ $sort: { createdAt: -1 } }],
    // นับไฟล์ในฐานข้อมูล ไม่ต้องส่งรายการไฟล์ทั้งชุดมานับเองที่นี่ · ดึงมาแค่รูปหน้าตรง (รูปโปรไฟล์)
    {
      ...SUMMARY_FIELDS,
      fileCount: { $size: { $ifNull: ["$files", []] } },
      portrait: {
        $filter: { input: { $ifNull: ["$files", []] }, cond: { $eq: ["$$this.slot", "portrait"] } },
      },
      /* คอลัมน์ อายุ · ประเภทใบขับขี่ ในแท็บรอการติดต่อ (Bew 11 พ.ย. 2569) — ไม่ลากทั้งก้อนเอกสาร/ไฟล์มา */
      licenseType: "$documents.licenseType",
      hasLicenseImage: { $in: ["license_front", { $ifNull: ["$files.slot", []] }] },
      /* แท็บยกเลิกเรียงคนที่ออกล่าสุดก่อน (Bew 13 พ.ย. 2569) — เอาแค่เวลาจากไทม์ไลน์ ไม่ลากทั้งไทม์ไลน์มา */
      cancelledAt: {
        $max: {
          $map: {
            input: { $filter: { input: { $ifNull: ["$timeline", []] }, cond: { $eq: ["$$this.to", "cancelled"] } } },
            in: "$$this.at",
          },
        },
      },
    },
  );
  const today = todayInBangkok();

  return docs.map<ApplicationSummary>((doc) => {
    const status = normalizeStatus(doc.status);
    return {
      id: doc._id.toHexString(),
      ref: doc.ref,
      status,
      fullName: fullNameOf(doc),
      nickname: erasedOf(doc) ? "" : nicknameAnswer(doc),
      phone: doc.phone,
      workZone: roleAnswer(doc, "work_zone"),
      readyToStart: roleAnswer(doc, "ready_date"),
      contactOwner: doc.contactOwner || declaredContact(doc),
      site: siteOf(doc),
      interview: interviewOf(doc),
      exitReason: isExitReason(doc.exitReason) ? doc.exitReason : "",
      exitReasonNote: exitNoteOf(doc),
      blacklist: blacklistOf(doc),
      ...reserveOf(doc),
      ...zoneOf(doc),
      rating: summarizeRating({
        questionSnapshot: doc.questionSnapshot,
        answers: doc.answers ?? {},
        rating: ratingOf(doc),
      }),
      fileCount: doc.fileCount,
      photoUrl: erasedOf(doc) ? null : doc.portrait?.[0]?.url || null,
      erased: erasedOf(doc),
      age: erasedOf(doc) ? null : applicantAge(doc, today),
      licenseType: erasedOf(doc) ? "" : doc.licenseType || "",
      hasLicenseImage: !erasedOf(doc) && Boolean(doc.hasLicenseImage),
      mixerExp: erasedOf(doc) ? "" : mixerAnswer(doc),
      cancelledAt: status === "cancelled" ? doc.cancelledAt || doc.updatedAt : "",
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  });
}

/**
 * รายชื่อเจ้าหน้าที่ที่เลือกเป็น “ผู้ติดต่อกลับ” ได้ในตารางผู้สมัคร
 *
 * อ่านจาก**ตัวเลือกของคำถามในฟอร์มสมัคร** (ข้อ “ติดต่อเจ้าหน้าที่ฝ่ายบุคคลท่านใด”)
 * ไม่ได้ฮาร์ดโค้ดไว้ในระบบ — ฝ่ายบุคคลแก้รายชื่อทีมตัวเองจากหน้าคลังคำถามอยู่แล้ว
 * การมีรายชื่อชุดที่สองให้ต้องคอยไล่แก้ตามคือจุดที่สองชุดจะเริ่มไม่ตรงกัน
 *
 * ตัดตัวเลือกที่ไม่ใช่ชื่อคนออก (“ยังไม่มีใครติดต่อ” / “อื่นๆ”) — สองอันนั้นเป็น
 * คำตอบของผู้สมัคร ไม่ใช่คนที่รับผิดชอบใบสมัครได้
 */
export async function listContactOwners(): Promise<string[]> {
  const question = findByRole(await listActiveQuestions(), "hr_contact");
  if (!question) return [];
  return question.options
    .map((o) => o.label.trim())
    .filter((label) => label && !/ยังไม่มี|อื่น/.test(label));
}

export async function getApplication(id: string): Promise<Application | null> {
  if (!ObjectId.isValid(id)) return null;
  const doc = await (await applications()).findOne({ _id: new ObjectId(id) });
  return doc ? toApplication(doc) : null;
}

/* ------------------------------------------------------- ส่งออก Excel */

export interface ApplicationFormExport {
  /** ข้อในฟอร์ม เรียงตามหมวด → ลำดับในฟอร์มรุ่นล่าสุด · `id` = หมวด + ข้อความคำถาม */
  columns: { id: string; label: string; section: SectionId; kind: QuestionKind }[];
  /** คำตอบที่แปลงเป็นข้อความแล้ว (ตัวเลือก → ป้าย · เบอร์จัดรูป · วันที่ `YYYY-MM-DD`) — ข้อที่ไม่ได้ตอบไม่มีคีย์ */
  rows: { id: string; values: Record<string, string> }[];
}

/**
 * คำตอบในฟอร์มสมัครของใบที่ขอ — ชีต “ข้อมูลใบสมัคร” ในไฟล์ Excel หน้าผู้สมัคร
 * (`POST /api/recruitment/applications/export`)
 *
 * คอลัมน์ผูกกับ **หมวด + ข้อความคำถาม ไม่ใช่ `key`** — คีย์ถูกสร้างใหม่ทุกครั้งที่ลบแล้วเพิ่มข้อกลับมา
 * (ดู `ROLE_MATCHERS`) ใบจากฟอร์มต่างรุ่นจึงยังลงคอลัมน์เดียวกัน · เลขบัตรประชาชนออกเต็ม
 * (ไฟล์นี้ใช้ทำสัญญา/ประกันสังคม) ต่างจากรายงานบนจอที่ปิดบางหลัก
 */
export async function exportApplicationForms(ids: readonly string[]): Promise<ApplicationFormExport> {
  const objectIds = [...new Set(ids)].filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  if (!objectIds.length) return { columns: [], rows: [] };

  const docs = await readApplicationsWithSnapshot<{ answers?: AnswerMap; createdAt: string }>(
    [{ $match: { _id: { $in: objectIds } } }, { $sort: { createdAt: -1 } }],
    { answers: 1, createdAt: 1 },
  );

  const sectionOrder = (s: SectionId) => QUESTION_SECTIONS.findIndex((x) => x.id === s);
  const columnId = (q: QuestionSnapshot) => `${q.section}|${q.label.trim()}`;
  const columns = new Map<string, ApplicationFormExport["columns"][number]>();
  /* ใบใหม่สุดก่อน — ลำดับข้อตามฟอร์มรุ่นล่าสุด ข้อที่มีเฉพาะรุ่นเก่าต่อท้ายหมวดของมัน */
  for (const doc of docs) {
    for (const q of doc.questionSnapshot) {
      const id = columnId(q);
      if (!columns.has(id)) columns.set(id, { id, label: q.label.trim(), section: q.section, kind: q.kind });
    }
  }

  const rows = docs.map((doc) => {
    const values: Record<string, string> = {};
    for (const q of doc.questionSnapshot) {
      const raw = doc.answers?.[q.key];
      if (isBlank(raw)) continue;
      values[columnId(q)] =
        q.kind === "tel"
          ? formatPhone(String(raw))
          : q.kind === "nid" || q.kind === "date" || q.kind === "number"
            ? String(raw).trim()
            : displayAnswer(raw, q.options);
    }
    return { id: doc._id.toHexString(), values };
  });

  return {
    columns: [...columns.values()]
      .map((c, i) => ({ c, i }))
      .sort((a, b) => sectionOrder(a.c.section) - sectionOrder(b.c.section) || a.i - b.i)
      .map(({ c }) => c),
    rows,
  };
}

/** แถวของ `GET /api/recruitment/applications` — รูปย่อ + ข้อมูลชุดเดียวกับไฟล์ Excel หน้าผู้สมัคร */
export type ApplicationApiRow = ApplicationSummary & {
  statusLabel: string;
  exitReasonLabel: string;
  /** คำตอบในฟอร์มทั้งใบ เรียงตามหมวด → ลำดับข้อในฟอร์ม (ชุดเดียวกับคอลัมน์คำตอบในไฟล์ Excel) · ข้อที่ไม่ได้ตอบไม่มีแถว */
  form: { section: string; question: string; answer: string }[];
};

/**
 * ใบสมัครพร้อมคำตอบในฟอร์ม — `listApplications(range)` + `exportApplicationForms()`
 * ตัวเดียวกับที่ปุ่มส่งออก Excel หน้าผู้สมัครใช้ API กับไฟล์จึงได้ข้อมูลชุดเดียวกัน
 */
export async function listApplicationsForApi(range?: { gte: string; lt: string }): Promise<ApplicationApiRow[]> {
  const rows = await listApplications(range);
  const form = rows.length ? await exportApplicationForms(rows.map((r) => r.id)) : { columns: [], rows: [] };
  const byId = new Map(form.rows.map((r) => [r.id, r.values]));
  const sectionTitle = (id: SectionId) => QUESTION_SECTIONS.find((x) => x.id === id)?.title ?? id;

  return rows.map((row) => {
    const values = byId.get(row.id) ?? {};
    return {
      ...row,
      statusLabel: STATUS_LABEL[row.status],
      exitReasonLabel: EXIT_REASONS.find((r) => r.value === row.exitReason)?.label ?? "",
      form: form.columns
        .filter((c) => values[c.id])
        .map((c) => ({ section: sectionTitle(c.section), question: c.label, answer: values[c.id] })),
    };
  });
}

/* ------------------------------------------------------- ฝั่งผู้สมัครเปิดดูเอง */

/** รูปที่ผู้สมัครเห็นบนหน้าติดตาม — ไม่มีคำตอบและไม่มีลิงก์ไฟล์ */
export interface PublicStatus {
  ref: string;
  fullName: string;
  status: ApplicationStatus;
  /** ยกเลิกเองและลบข้อมูลไปแล้ว — หน้าติดตามใช้แยกจาก “ฝ่ายบุคคลยกเลิกให้” */
  erased: boolean;
  createdAt: string;
  updatedAt: string;
  /** เฉพาะบันทึกที่ฝ่ายบุคคลตั้งใจให้ผู้สมัครเห็น (`at` + `to` เท่านั้น) */
  steps: { at: string; to: ApplicationStatus }[];
}

/**
 * เปิดดูสถานะด้วยเลขอ้างอิงคู่กับเบอร์ — ต้องถูกทั้งคู่
 *
 * ใช้สองอย่างประกอบกันเพราะเลขอ้างอิงเดาได้ (เรียงกันเป็นลำดับ) การถามเบอร์
 * ที่ผู้สมัครกรอกไว้เองจึงเป็นด่านที่ทำให้เดาเลขไล่ไปทีละใบแล้วเปิดดูชื่อคนอื่นไม่ได้
 */
export async function lookupStatus(
  rawRef: unknown,
  rawPhone: unknown,
): Promise<PublicStatus> {
  const ref = typeof rawRef === "string" ? rawRef.trim().toUpperCase() : "";
  const phone = digitsOnly(typeof rawPhone === "string" ? rawPhone : "");

  if (!ref || phone.length !== 10) {
    throw new RecruitmentError("กรอกเลขอ้างอิงและเบอร์มือถือที่ใช้สมัครให้ครบ");
  }

  const doc = await (await applications()).findOne({ $or: [{ ref }, { legacyRef: ref }], phone });
  if (!doc) {
    throw new RecruitmentError(
      "ไม่พบใบสมัครที่ตรงกับเลขอ้างอิงและเบอร์นี้ — ลองตรวจอีกครั้งว่าพิมพ์ครบถ้วน",
    );
  }

  return {
    ref: doc.ref,
    fullName: fullNameOf(doc),
    status: normalizeStatus(doc.status),
    erased: erasedOf(doc),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    steps: (doc.timeline ?? []).map((t) => ({
      at: t.at,
      to: normalizeStatus(t.to),
    })),
  };
}

/**
 * ผู้สมัครยกเลิกใบสมัครของตัวเองและขอให้ลบข้อมูล (PDPA ม.19 วรรคห้า และ ม.33)
 *
 * **ลบเนื้อหาทิ้งจริง** — คำตอบ ไฟล์แนบ ชื่อ และสำเนาคำถาม ถูกล้างออกหมด
 * เหลือไว้เพียงเลขอ้างอิง เบอร์ที่ใช้ค้น และหลักฐานว่าลบเมื่อไหร่ (`erasedAt`)
 * ซึ่งเป็นสิ่งที่ต้องเก็บไว้พิสูจน์ว่าเราทำตามคำขอจริง
 *
 * ใบลงเอยที่สถานะ **“ยกเลิก” เหมือนที่ฝ่ายบุคคลกดยกเลิกเอง** — ไม่มีสถานะ
 * “ถอนความยินยอม” แยกอีกแล้ว (ดู `APPLICATION_STATUSES`) สิ่งที่แยกสองกรณีนี้
 * ออกจากกันคือเหตุผล `self_cancelled` กับร่องรอย `erasedAt` ที่ล็อกใบไว้
 *
 * **ไฟล์แนบบน S3 ถูกลบทั้งโฟลเดอร์ทันที** (`mass-image/applications/{ref}/` — ตามคำสั่ง
 * เจ้าของงาน 1 ต.ค. 2026) · ลิงก์ Spaces สาธารณะสมัยก่อน (ถ้ามี) ลบจากที่นี่ไม่ได้
 */
export async function cancelApplication(
  rawRef: unknown,
  rawPhone: unknown,
): Promise<PublicStatus> {
  const current = await lookupStatus(rawRef, rawPhone);
  if (current.erased) return current;

  const now = new Date().toISOString();
  const entry: TimelineEntry = {
    at: now,
    from: current.status,
    to: "cancelled",
    by: "ผู้สมัคร",
    note: "ผู้สมัครยกเลิกใบสมัครเองและขอให้ลบข้อมูล",
  };

  const updated = await (
    await applications()
  ).findOneAndUpdate(
    { ref: current.ref },
    {
      $set: {
        status: "cancelled",
        exitReason: "self_cancelled",
        fullName: "— ลบตามคำขอของเจ้าของข้อมูล —",
        answers: {},
        questionSnapshot: [],
        files: [],
        erasedAt: now,
        updatedAt: now,
      },
      $push: { timeline: entry },
    },
    { projection: { _id: 1, legacyRef: 1 } },
  );

  /* เอกสาร HR (สัญญาจ้าง/สัญญาค้ำ/ยินยอมคืนเงินค้ำ) ที่เคยทำไว้กับใบนี้มีเลขบัตร
     ประชาชนและที่อยู่อยู่ด้วย — ต้องลบทิ้งพร้อมกัน ไม่งั้นข้อมูลส่วนบุคคลจะยังค้าง
     อยู่ในอีกคอลเลกชันทั้งที่ใบสมัครบอกว่า “ลบแล้ว” · ล้มเหลวแล้วไม่โยนต่อ (ท่าเดียวกับ
     `syncRequisitionForApplication()`) — การลบใบสมัครหลักต้องสำเร็จเสมอ ต่อให้เอกสาร
     HR มีปัญหา เพราะนั่นเป็นสิ่งที่ผู้สมัครไม่รู้จักและแก้เองไม่ได้ */
  await deleteMediaFolder(mediaKeys.applicationFolder(current.ref)).catch((err: unknown) => {
    console.warn("[applications] ลบไฟล์แนบบน S3 ของใบที่ยกเลิกไม่สำเร็จ —", current.ref, err);
  });
  /* ใบที่แปลงเลขมา — ไฟล์ที่แนบก่อนแปลงยังอยู่ใต้โฟลเดอร์เลขเก่า */
  if (updated?.legacyRef) {
    await deleteMediaFolder(mediaKeys.applicationFolder(updated.legacyRef)).catch((err: unknown) => {
      console.warn("[applications] ลบไฟล์แนบบน S3 (เลขเก่า) ไม่สำเร็จ —", updated.legacyRef, err);
    });
  }

  if (updated?._id) {
    await eraseHrDocuments(updated._id.toHexString()).catch((err: unknown) => {
      console.warn("[applications] ลบเอกสาร HR ที่ผูกกับใบนี้ไม่สำเร็จ —", err);
    });
  }

  /* คืนชื่อที่ปิดทับไปแล้ว ไม่ใช่ชื่อจริงที่อ่านมาก่อนลบ — หน้าจอที่รับค่านี้ไปแสดง
     ต่อทันทีจะได้ไม่โชว์ชื่อที่เพิ่งถูกลบออกจากฐานไปเมื่อครู่ */
  return {
    ...current,
    fullName: "— ลบตามคำขอของเจ้าของข้อมูล —",
    status: "cancelled",
    erased: true,
    updatedAt: now,
  };
}

export { RecruitmentError };
