import type { AnyBulkWriteOperation } from "mongodb";

import { hrCol } from "@/lib/db";
import { EXIT_DATALOG_SHEET_ID } from "@/lib/google-sheet";
import { GoogleSheetAccessError, readSheetValues, serialToISO, type SheetCell } from "@/lib/google-sheets-api";
import { getResignMaster } from "@/app/recruitment/_lib/resign-reasons/store";
import { adoptPreExit } from "@/app/recruitment/_lib/exit-interview/store";
import {
  emptyInterview,
  Q1_BANDS,
  type ExitInterview,
  type ReasonChange,
  type SheetSyncResult,
  type YesNoUnsure,
} from "./types";

/**
 * ดึงชีต DataLog ของ HR ส่วนกลาง (Google Sheet “Reason Code_Final”) มาเสริม Exit Interview ในระบบ
 * — เรียกตอนเปิดแท็บพ้นสภาพของทะเบียน (Bew 4 ธ.ค. 2569) · **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 *
 * กติกา “ระบบชนะ ชีตเติมช่องว่าง”:
 * - ยังไม่มีแถวในระบบ → สร้างจากชีต (`updatedBy` = `SHEET_BY`)
 * - แถวที่มาจากชีตล้วน (`updatedBy` = `SHEET_BY` รวมรอบนำเข้า 25 พ.ย.) → อัปเดตตามชีตทุกครั้ง
 * - แถวที่มีคนบันทึกในระบบแล้ว → ไม่ทับ เติมเฉพาะช่องที่ยังว่าง · รหัสสาเหตุในทะเบียนไม่แตะ
 * - รหัสสาเหตุหลักลงทะเบียน (`resignation.*`) ตามชีตเฉพาะคนที่แถวยังเป็นของชีต · ของเดิมเก็บใน `reasonHistory`
 *
 * จับคู่ด้วยรหัสพนักงานกับคน “พ้นสภาพแบบลาออก” ในทะเบียน · คีย์ = วันที่พ้นสภาพ **ของทะเบียน**
 * ไม่แตะชื่อ เบอร์ ลูกค้า วันเริ่ม/วันออก (ทะเบียนเป็นแหล่งจริง) · สคริปต์ต้นแบบ `import_exit_datalog_2026-11-25.mjs`
 */

/** ผู้บันทึกของแถวที่มาจากชีต — ค่าเดียวกับรอบนำเข้า 25 พ.ย. เพื่อให้แถวเหล่านั้นยังนับเป็นของชีต */
export const SHEET_BY = "นำเข้าจาก DataLog Exit Interview (HR ส่วนกลาง)";
const BATCH = "exit-datalog-sheet";
/** เปิดหน้าถี่ ๆ ไม่ต้องอ่านชีตทุกครั้ง */
const MIN_GAP_MS = 3 * 60_000;

/* ---------------------------------------------------------------- ค่าในเซลล์ */

const str = (v: SheetCell | undefined) => (v == null ? "" : String(v).trim());
const money = (v: SheetCell | undefined) => {
  const s = str(v).replace(/,/g, "");
  return s && Number.isFinite(Number(s)) ? Number(s) : null;
};
const EXIT_TYPE: Record<string, string> = { สมัครใจ: "vol", บริษัทให้ออก: "inv", หายไปไม่แจ้ง: "disap" };
const YNU: Record<string, Exclude<YesNoUnsure, "">> = { ใช่: "yes", ไม่: "no", ไม่แน่ใจ: "unsure" };
const zone = (s: string) => {
  const m = /^st\s*zone\s*(\d+)$/i.exec(s);
  return m ? `ST Zone ${Number(m[1])}` : s;
};
const jobMatch = (s: string) => (/^ไม่ตรง/.test(s) ? "mismatch" : /บางส่วน/.test(s) ? "partial" : /^ตรง/.test(s) ? "match" : "") as ExitInterview["wave1"]["q6Match"];

/**
 * คอลัมน์ตามหัวตาราง (ไม่ใช่ตำแหน่ง) — HR แทรกคอลัมน์ได้โดยไม่พัง · Q/QW ใช้เลขข้อ (“Q8.1เพราะอะไร” → `Q8.1`)
 */
function columnsOf(head: SheetCell[]) {
  const idx = new Map<string, number>();
  head.forEach((h, i) => {
    const s = str(h).replace(/\s+/g, " ");
    const q = /^(QW?\d+(?:\.\d+)?)/.exec(s)?.[1];
    const key =
      q ??
      [
        "ST Zone",
        "RC Mass",
        "ช่องทางสรรหา",
        "ประเภทการออก",
        "รหัสสาเหตุหลัก",
        "วันที่สัมภาษณ์ Wave 1",
        "ทำการ Exit interview",
        "วันที่โทร Wave2",
        "รายได้สุทธิ",
        "รายได้เฉลี่ย",
        "รายการหักเฉลี่ย",
      ].find((k) => s.startsWith(k));
    if (key && !idx.has(key)) idx.set(key, i);
  });
  for (const need of ["รหัสสาเหตุหลัก", "Q1", "QW1"])
    if (!idx.has(need)) throw new GoogleSheetAccessError(`ชีต DataLog ไม่มีคอลัมน์ “${need}” — หัวตารางถูกเปลี่ยน?`);
  return (row: SheetCell[], key: string) => {
    const i = idx.get(key);
    return i == null ? undefined : row[i];
  };
}

/** แถวชีต → Exit Interview (ไม่รวมคีย์/ประวัติ) + รหัสหลัก/ประเภทการออก */
function fromRow(row: SheetCell[], v: ReturnType<typeof columnsOf>, codeOk: (c: string) => boolean) {
  const primary = str(v(row, "รหัสสาเหตุหลัก")).toUpperCase();
  const status = str(v(row, "ทำการ Exit interview"));
  const outcome: ExitInterview["outcome"] =
    primary === "N1" || primary === "N2" ? primary : status === "N1/N2" ? "N1" : /^exit interview$/i.test(status) ? "interviewed" : "";
  const q8raw = str(v(row, "Q8"));
  const q8 = /^[1-5]$/.test(q8raw) ? Number(q8raw) : null;
  const q1 = str(v(row, "Q1"));
  const q1Band = (Q1_BANDS as readonly string[]).includes(q1) ? q1 : "";
  const wave2Date = serialToISO(v(row, "วันที่โทร Wave2") ?? null);
  const qw31 = str(v(row, "QW3.1")).toUpperCase();
  const iv = emptyInterview("", "");
  iv.reference = {
    stZone: zone(str(v(row, "ST Zone"))),
    rcOwner: str(v(row, "RC Mass")) === "0" ? "" : str(v(row, "RC Mass")),
    channel: str(v(row, "ช่องทางสรรหา")),
  };
  iv.outcome = outcome;
  iv.wave1 = {
    dateISO: serialToISO(v(row, "วันที่สัมภาษณ์ Wave 1") ?? null),
    q1Band,
    q2: [q1Band ? "" : q1, str(v(row, "Q2"))].filter(Boolean).join(" · "),
    q3: str(v(row, "Q3")),
    q4: YNU[str(v(row, "Q4"))] ?? "",
    q41Topic: str(v(row, "Q4.1")),
    q42: str(v(row, "Q4.2")),
    q5: str(v(row, "Q5")),
    q6Match: jobMatch(str(v(row, "Q6"))),
    q6: str(v(row, "Q6")),
    q7: str(v(row, "Q7")),
    q8Score: q8,
    q81: [q8 == null && q8raw ? q8raw : "", str(v(row, "Q8.1"))].filter(Boolean).join(" · "),
    q9Income: str(v(row, "Q9")),
    q91NewIncome: str(v(row, "Q9.1")),
    q10: str(v(row, "Q10")),
    q11: str(v(row, "Q11")),
    completed: outcome === "interviewed",
  };
  iv.wave2 = {
    dateISO: wave2Date,
    qw1: str(v(row, "QW1")),
    qw2Income: str(v(row, "QW2")),
    qw21: str(v(row, "QW2.1")),
    qw3: str(v(row, "QW3")),
    qw31Code: codeOk(qw31) ? qw31 : "",
    qw4: YNU[str(v(row, "QW4"))] ?? "",
    qw5: str(v(row, "QW5")),
    completed: false,
  };
  iv.wave2.completed = Boolean(wave2Date && (iv.wave2.qw1 || iv.wave2.qw3));
  iv.income = { net: money(v(row, "รายได้สุทธิ")), average: money(v(row, "รายได้เฉลี่ย")), deduction: money(v(row, "รายการหักเฉลี่ย")) };
  return { primary, exitType: EXIT_TYPE[str(v(row, "ประเภทการออก"))] ?? "", iv };
}

const blank = (x: unknown) => x === "" || x == null;

/**
 * เติมช่องที่ว่างของ `cur` จาก `sheet` — คืนเฉพาะ path ที่ต้อง `$set` · ช่องที่มีค่าแล้วไม่แตะ
 * Wave ที่ระบบยังไม่ได้เริ่ม (ไม่มีวันที่ ไม่ได้ติ๊กเสร็จ) รับสถานะ “เสร็จ” จากชีตด้วย
 */
function fillBlanks(cur: ExitInterview, sheet: ExitInterview): Record<string, unknown> {
  const set: Record<string, unknown> = {};
  for (const part of ["reference", "wave1", "wave2", "income"] as const) {
    const a = cur[part] as unknown as Record<string, unknown>;
    const b = sheet[part] as unknown as Record<string, unknown>;
    const fresh = part.startsWith("wave") && !a.dateISO && a.completed !== true;
    for (const [k, val] of Object.entries(b)) {
      if (k === "completed") {
        if (fresh && val === true) set[`${part}.completed`] = true;
      } else if (blank(a[k]) && !blank(val)) set[`${part}.${k}`] = val;
    }
  }
  if (!cur.outcome && sheet.outcome) set.outcome = sheet.outcome;
  return set;
}

/** ค่าที่เทียบได้ของแถวที่ชีตเป็นเจ้าของ — ไม่นับเวลา/ผู้บันทึก · เรียงคีย์ก่อน (ลำดับฟิลด์ใน Mongo ไม่แน่นอน) */
const sorted = (o: object) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const comparable = (iv: Pick<ExitInterview, "reference" | "outcome" | "wave1" | "wave2" | "income">) =>
  JSON.stringify([sorted(iv.reference), iv.outcome, sorted(iv.wave1), sorted(iv.wave2), sorted(iv.income)]);

const isTransfer = (res: { kind?: string; reasonLabel?: string }) =>
  res.kind === "transfer" || res.kind === "pjs" || /^(โยก)?ย้าย(ไป|เป็น)(รถร่วม|\s*พจส\.?)$/.test(String(res.reasonLabel ?? ""));

/* ---------------------------------------------------------------- ซิงก์ */

interface DriverDoc {
  drivercode: string;
  statusOverride?: string;
  resignation?: Record<string, unknown> & { dateISO?: string; date?: unknown; kind?: string; reasonCode?: string; reasonLabel?: string };
}
type InterviewDoc = Omit<ExitInterview, "updatedAt"> & { updatedAt: Date; importBatch?: string };

/**
 * ตัวซิงก์จริง — `values` ส่งมาเอง = ไม่อ่าน Google (ใช้ทดสอบกับไฟล์ xlsx) · `dryRun` = นับอย่างเดียว ไม่เขียน
 */
export async function runSync(opts: { values?: SheetCell[][]; dryRun?: boolean } = {}): Promise<SheetSyncResult> {
  const result: SheetSyncResult = {
    at: new Date().toISOString(),
    rows: 0,
    created: 0,
    updated: 0,
    filled: 0,
    codes: 0,
    skipped: { notFound: 0, notResigned: 0, noCode: 0, unknownCode: [] },
  };
  const values = opts.values ?? (await readSheetValues(EXIT_DATALOG_SHEET_ID, "DataLog!A1:BZ"));
  const headAt = values.findIndex((r) => str(r[0]) === "รหัสพนักงาน");
  if (headAt < 0) throw new GoogleSheetAccessError("ไม่พบหัวตาราง “รหัสพนักงาน” ในชีต DataLog");
  const v = columnsOf(values[headAt]);

  /* รหัสเดียวกันหลายแถว = ใช้แถวล่างสุด (บันทึกทีหลัง) */
  const byCode = new Map<string, SheetCell[]>();
  for (const row of values.slice(headAt + 1)) {
    const code = str(row[0]);
    if (code && code !== "รหัสพนักงาน") byCode.set(code, row);
  }
  result.rows = byCode.size;
  if (!byCode.size) return result;

  const master = await getResignMaster();
  const catLabel = new Map(master.categories.map((c) => [c.id, c.label]));
  const reasons = new Map(master.reasons.map((m) => [m.code, m]));

  const codes = [...byCode.keys()];
  const drivers = await hrCol<DriverDoc>("drivers");
  const interviews = await hrCol<InterviewDoc>("exitInterviews");
  const docs = await drivers
    .find({ drivercode: { $in: codes } }, { projection: { drivercode: 1, statusOverride: 1, resignation: 1 } })
    .toArray();
  const driverOf = new Map(docs.map((d) => [d.drivercode, d]));
  /* สัมภาษณ์ไว้ก่อนพ้นสภาพ → ย้ายเป็นแถวของวันพ้นสภาพก่อน ชีตจะได้เติมแถวเดิม ไม่สร้างแถวซ้ำ */
  await adoptPreExit(
    docs.flatMap((d) => {
      const res = d.resignation;
      if (d.statusOverride !== "resigned" || !res) return [];
      const iso = String(res.dateISO ?? (res.date instanceof Date ? res.date.toISOString() : (res.date ?? ""))).slice(0, 10);
      return [{ drivercode: d.drivercode, exitDateISO: iso }];
    }),
  );
  const existing = new Map(
    (await interviews.find({ drivercode: { $in: codes } }).toArray()).map((d) => [`${d.drivercode}|${d.exitDateISO}`, d]),
  );

  const now = new Date();
  const driverOps: AnyBulkWriteOperation<DriverDoc>[] = [];
  const ivOps: AnyBulkWriteOperation<InterviewDoc>[] = [];

  for (const [code, row] of byCode) {
    const d = driverOf.get(code);
    if (!d) {
      result.skipped.notFound++;
      continue;
    }
    const res = d.resignation;
    if (d.statusOverride !== "resigned" || !res || isTransfer(res)) {
      result.skipped.notResigned++;
      continue;
    }
    const exitDateISO = String(res.dateISO ?? (res.date instanceof Date ? res.date.toISOString() : (res.date ?? ""))).slice(0, 10);
    if (!exitDateISO) {
      result.skipped.notResigned++;
      continue;
    }
    const { primary, exitType, iv } = fromRow(row, v, (c) => reasons.has(c));
    if (!primary) {
      result.skipped.noCode++;
      continue;
    }
    const m = reasons.get(primary);
    if (!m) {
      result.skipped.unknownCode.push(`${code}:${primary}`);
      continue;
    }

    const key = `${code}|${exitDateISO}`;
    const cur = existing.get(key);
    const filter = { drivercode: code, exitDateISO };

    /* ---- แถวที่มีคนบันทึกในระบบแล้ว: เติมช่องว่างอย่างเดียว */
    if (cur && cur.updatedBy !== SHEET_BY) {
      const base = emptyInterview(code, exitDateISO);
      const merged = {
        ...base,
        ...cur,
        reference: { ...base.reference, ...cur.reference },
        wave1: { ...base.wave1, ...cur.wave1 },
        wave2: { ...base.wave2, ...cur.wave2 },
        income: { ...base.income, ...cur.income },
        updatedAt: "",
      };
      const set = fillBlanks(merged, iv);
      if (Object.keys(set).length) {
        ivOps.push({ updateOne: { filter, update: { $set: set } } });
        result.filled++;
      }
      continue;
    }

    /* ---- แถวของชีต: ตามชีตทั้งแถว + รหัสลงทะเบียน */
    const codeChanged = (res.reasonCode ?? "") !== m.code;
    const resignationSet: Record<string, unknown> = {
      "resignation.reasonCode": m.code,
      "resignation.reasonLabel": m.label,
      "resignation.categoryLabel": catLabel.get(m.categoryId) ?? "",
      "resignation.controllable": m.controllable ?? "",
      "resignation.owner": m.owner ?? "",
      "resignation.exitType": exitType || m.exitType || "",
      "resignation.reasonSource": iv.wave2.completed ? "wave2" : "wave1",
    };
    if (Object.entries(resignationSet).some(([k, val]) => (res[k.slice("resignation.".length)] ?? "") !== val)) {
      driverOps.push({ updateOne: { filter: { drivercode: code, statusOverride: "resigned" }, update: { $set: resignationSet } } });
      if (codeChanged) result.codes++;
    }

    const history: ReasonChange[] = [...(cur?.reasonHistory ?? [])];
    if (codeChanged && res.reasonCode)
      history.push({ from: res.reasonCode, to: m.code, source: iv.wave2.completed ? "wave2" : "wave1", at: now.toISOString(), by: SHEET_BY });

    if (cur && comparable(cur) === comparable(iv) && history.length === (cur.reasonHistory ?? []).length) continue;
    const doc = {
      reference: iv.reference,
      outcome: iv.outcome,
      wave1: iv.wave1,
      wave2: iv.wave2,
      income: iv.income,
      reasonHistory: history,
      updatedAt: now,
      updatedBy: SHEET_BY,
    };
    ivOps.push({
      updateOne: {
        filter,
        update: {
          $set: doc,
          $setOnInsert: { contacts: [], safetyFlag: false, importBatch: BATCH },
        },
        upsert: true,
      },
    });
    if (cur) result.updated++;
    else result.created++;
  }

  if (opts.dryRun) return result;
  if (driverOps.length) await drivers.bulkWrite(driverOps, { ordered: false });
  if (ivOps.length) await interviews.bulkWrite(ivOps, { ordered: false });
  return result;
}

let last: { at: number; result: SheetSyncResult } | null = null;
let running: Promise<SheetSyncResult> | null = null;

/**
 * ซิงก์ชีต DataLog — เปิดหน้าซ้ำภายใน 3 นาทีได้ผลรอบก่อน (`cached`) · `force` = อ่านใหม่ทันที
 * อ่านชีตไม่ได้ = คืน `error` (ไม่โยน) ให้หน้าจอทำงานต่อด้วยข้อมูลในระบบ
 */
export async function syncExitDataLog(force = false): Promise<SheetSyncResult> {
  if (running) return running;
  if (!force && last && Date.now() - last.at < MIN_GAP_MS) return { ...last.result, cached: true };
  running = runSync()
    .catch((err): SheetSyncResult => {
      if (!(err instanceof GoogleSheetAccessError)) console.error("[exit-datalog-sync]", err);
      return {
        at: new Date().toISOString(),
        rows: 0,
        created: 0,
        updated: 0,
        filled: 0,
        codes: 0,
        skipped: { notFound: 0, notResigned: 0, noCode: 0, unknownCode: [] },
        error: err instanceof GoogleSheetAccessError ? err.message : "ซิงก์ชีต DataLog ไม่สำเร็จ",
      };
    })
    .then((result) => {
      last = { at: Date.now(), result };
      return result;
    })
    .finally(() => {
      running = null;
    });
  return running;
}
