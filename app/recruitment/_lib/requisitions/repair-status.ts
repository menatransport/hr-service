import { etlCol } from "@/lib/db";
import { getFleetStops, type FleetStop } from "@/app/recruitment/_lib/drivers/fleet-current";

/**
 * สถานะซ่อมปัจจุบันของรถ — **ฝั่งเซิร์ฟเวอร์เท่านั้น · อ่านอย่างเดียว ไม่บันทึกลงคำขอ**
 *
 * ทางเดียวกับบอร์ดซ่อมของ mena-next-lb (`/inspection/bymaintenance`):
 * `Boom_ETL.repair_board` (ทะเบียน → ใบแจ้งซ่อมที่ค้างบนบอร์ด) →
 * `Boom_ETL.maintenance_request.timeline_job` → ขั้นล่าสุดของงานที่ยังไม่ปิด
 *
 * **ไม่อยู่บนบอร์ด / งานปิดแล้ว / ขั้น 15 “รถซ่อมเสร็จสิ้น” = ปกติ** ไม่ต้องขึ้นอะไร
 * (เจ้าของงานกำหนด 14 ต.ค. 2026)
 *
 * **ATMS ตัดสินว่าซ่อมไหม** (`getRepairBoard` / `getRepairDetail`) — ใช้กติกาเดียวกับหน้า
 * `/recruitment/admin/trucks` และ dashboard-op3 “รถค้างซ่อม”: ATMS `fleet/current` B/อ/PM สด
 * = ยังไม่พร้อม · บอร์ดซ่อมบอกแค่ขั้นงาน/กำหนดเสร็จ (บอร์ดมีใบที่ไม่ปิดทั้งที่รถออกแล้ว เช่น ME059
 * LBMR26100408 ขั้น “รถซ่อม” หมายเหตุ “เสร็จสิ้น” แต่ ATMS = รถว่าง · ตรวจ 5 พ.ย. 2569)
 * อ่าน ATMS ไม่ได้ → ใช้บอร์ดซ่อมอย่างเดียวแบบเดิม
 *
 * **ยกเว้นบอร์ดขึ้น “รถซ่อมเสร็จสิ้น” แล้ว = ปกติ** แม้ ATMS ยังไม่เปลี่ยน B/BA กลับ (6438 · 22 ธ.ค. 2569)
 * เว้นแต่ ATMS เริ่มหยุดวิ่งรอบใหม่หลังวันเสร็จ = ซ่อมซ้ำ (`isStillStopped`)
 */

/** ป้ายขั้นงานซ่อม — ลอกจาก `maintenance-status-steps.ts` ของ mena-next-lb ห้ามตั้งคำเอง */
const STEP_LABEL: Record<number, string> = {
  1: "รอประเมินการซ่อม",
  2: "รอราคา",
  3: "รออนุมัติ",
  4: "รออะไหล่",
  5: "รอคนขับ",
  6: "รอเข้าช่อง",
  7: "รถซ่อม",
  8: "ซ่อมเสร็จภายในอู่",
  9: "รอทำความสะอาด",
  10: "ยาง",
  11: "รอตรวจสภาพ",
  12: "แย็กโม่",
  13: "รถรอขาย",
  14: "รถที่ชะลอการซ่อม",
  15: "รถซ่อมเสร็จสิ้น",
  16: "อื่นๆ",
};
const DONE_STEP = 15;

export interface RepairStatus {
  /** ป้ายขั้นล่าสุด เช่น “รออะไหล่” · งานที่ยังไม่มีขั้นใดเลยขึ้น “แจ้งซ่อม” */
  label: string;
  /** กำหนดเสร็จ `YYYY-MM-DD` (เวลาไทย) · ว่าง = ยังไม่มีใครประเมิน */
  due: string;
  /** เลขใบแจ้งซ่อม เช่น `LBMR26100106` — ไว้ขึ้นใน tooltip ให้ไปตามต่อได้ */
  mrCode: string;
  /** หมายเหตุที่ฝ่ายซ่อมกรอกตอนเปลี่ยนขั้นล่าสุด — ช่องเดียวกับ “หมายเหตุ” ในสถานะปัจจุบันของ dashboard-op3 · ว่าง = ไม่ได้กรอก */
  note: string;
  /** ผู้บันทึกขั้นล่าสุด (username ATMS) */
  noteBy: string;
  /** เวลาบันทึกขั้นล่าสุด (ISO) */
  noteAt: string;
}

interface TimelineEvent {
  to_step_id?: number | null;
  action_by?: string | null;
  note?: string | null;
  created_at?: string | null;
}
interface TimelineJob {
  opened_at?: string | null;
  closed_at?: string | null;
  expected_done_at?: string | null;
  segments?: { vendor_name?: string | null; events?: TimelineEvent[] }[];
}

/** วันที่ตามปฏิทินไทย — ISO ที่เก็บเป็น UTC แปลงตรง ๆ จะเพี้ยนไปหนึ่งวันช่วงหลัง 17:00 */
function bangkokYmd(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return "";
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** ขั้นล่าสุดดูจากเวลาของเหตุการณ์ ไม่ใช่ลำดับในอาร์เรย์ — บางใบมีเหตุการณ์ที่บันทึกย้อนหลัง */
function lastEvent(job: TimelineJob): TimelineEvent | undefined {
  let last: TimelineEvent | undefined;
  for (const seg of job.segments ?? [])
    for (const ev of seg.events ?? [])
      if (!last || (ev.created_at ?? "") >= (last.created_at ?? "")) last = ev;
  return last;
}

/**
 * วันที่งานซ่อมเสร็จ `YYYY-MM-DD` · ว่าง = ยังไม่เสร็จ
 * เวลาใน timeline เป็นเวลาไทยที่ลงท้าย `Z` — ตัดวันที่ตรง ๆ ห้ามบวก 7 ชม.
 */
function doneOn(job: TimelineJob | undefined): string {
  if (!job) return "";
  const last = lastEvent(job);
  const at = last?.to_step_id === DONE_STEP ? (last.created_at ?? job.closed_at) : job.closed_at;
  /* ใน Mongo เป็น `Date` จริง ๆ ไม่ใช่สตริง */
  return (latestIso(null, at) ?? "").slice(0, 10);
}

/** ATMS หยุดวิ่งอยู่จริงไหม เมื่อบอร์ดบอกว่าซ่อมเสร็จวัน `done` — เริ่มหยุดหลังวันเสร็จ = เข้าซ่อมรอบใหม่ */
export const isStillStopped = (stop: FleetStop, done: string | undefined): boolean => !done || stop.since > done;

function statusOf(
  job: TimelineJob | undefined,
  estimateFinishAt: string | null | undefined,
  mrCode: string,
): RepairStatus | null {
  if (!job || job.closed_at) return null;

  const last = lastEvent(job);
  const step = last?.to_step_id ?? null;
  if (step === DONE_STEP) return null;

  return {
    label: step === null ? "แจ้งซ่อม" : (STEP_LABEL[step] ?? "อยู่ระหว่างซ่อม"),
    due: bangkokYmd(job.expected_done_at) || bangkokYmd(estimateFinishAt),
    mrCode,
    note: (last?.note ?? "").trim(),
    noteBy: (last?.action_by ?? "").trim(),
    noteAt: last?.created_at ?? "",
  };
}

/** ค่ามากสุดของ `ingested_at` — เก็บได้ทั้ง `Date` และสตริง ISO */
function latestIso(prev: string | null, raw: unknown): string | null {
  const v = raw instanceof Date ? raw.toISOString() : typeof raw === "string" ? raw : "";
  return v && (!prev || v > prev) ? v : prev;
}

const boardMrIds = (board: { mr_id?: number }[]) =>
  board.map((b) => b.mr_id).filter((id): id is number => id != null);

/**
 * ทะเบียน → สถานะซ่อม **เฉพาะคันที่ไม่ปกติ** (คันปกติไม่อยู่ในผลลัพธ์) + เวลาข้อมูลของบอร์ด
 * บอร์ดมีราว 450 คัน — อ่านทั้งบอร์ดครั้งเดียวต่อการเปิดหน้า ถูกกว่าถามทีละคัน
 * อ่านไม่ได้ → `{}` ทั้งก้อน (ทุกคันขึ้นเป็นปกติ) ไม่ล้มทั้งหน้า
 *
 * **`syncedAt`** = `ingested_at` ล่าสุดของใบแจ้งซ่อมที่ค้างบนบอร์ด (ETL ดึงใบแจ้งซ่อมหลายรอบต่อวัน)
 * — `repair_board` เองไม่มีเวลา · ไม่ใช้ค่าล่าสุดของทั้งคอลเลกชันเพราะไม่มีดัชนี (sort ทั้งก้อน ~20 วิ)
 */
export async function readRepairBoard(): Promise<{
  statuses: Record<string, RepairStatus>;
  /** ทะเบียน → วันที่ซ่อมเสร็จ (`YYYY-MM-DD`) ของคันที่ใบล่าสุดบนบอร์ดเสร็จแล้ว */
  done: Record<string, string>;
  syncedAt: string | null;
}> {
  try {
    const board = await (
      await etlCol<{ plate?: string; mr_id?: number; mr_code?: string }>("repairBoard")
    )
      .find({}, { projection: { plate: 1, mr_id: 1, mr_code: 1 } })
      .toArray();
    if (!board.length) return { statuses: {}, done: {}, syncedAt: null };

    const mrs = await (
      await etlCol<{
        _id: number;
        code?: string;
        estimate_finish_at?: string | null;
        ingested_at?: unknown;
        timeline_job?: { jobs?: TimelineJob[] };
      }>("maintenanceRequest")
    )
      .find(
        { _id: { $in: boardMrIds(board) } },
        { projection: { code: 1, estimate_finish_at: 1, ingested_at: 1, timeline_job: 1 } },
      )
      .toArray();
    const byId = new Map(mrs.map((m) => [m._id, m]));

    const out: Record<string, RepairStatus> = {};
    const done: Record<string, string> = {};
    let syncedAt: string | null = null;
    for (const m of mrs) syncedAt = latestIso(syncedAt, m.ingested_at);
    for (const b of board) {
      const plate = (b.plate ?? "").trim();
      const mr = b.mr_id != null ? byId.get(b.mr_id) : undefined;
      if (!plate || !mr) continue;
      const job = mr.timeline_job?.jobs?.at(-1);
      const finished = doneOn(job);
      if (finished) done[plate] = finished;
      const status = statusOf(
        job,
        mr.estimate_finish_at,
        mr.code ?? b.mr_code ?? "",
      );
      if (status) out[plate] = status;
    }
    return { statuses: out, done, syncedAt };
  } catch {
    return { statuses: {}, done: {}, syncedAt: null };
  }
}

/** คันที่ ATMS หยุดวิ่งแต่ไม่มีใบบนบอร์ด — ขึ้นสถานะ ATMS แทนขั้นงาน */
const fromStop = (stop: FleetStop): RepairStatus => ({
  label: stop.label,
  due: "",
  mrCode: "",
  note: "",
  noteBy: "",
  noteAt: "",
});

/**
 * ทะเบียน → สถานะซ่อม เฉพาะคันที่ **ATMS บอกว่าหยุดวิ่ง** (ขั้นงาน/กำหนดเสร็จจากบอร์ดถ้ามี)
 * · `syncedAt` = ตอนอ่าน ATMS · อ่าน ATMS ไม่ได้ = บอร์ดซ่อมทั้งก้อน (`readRepairBoard`)
 */
export async function getRepairBoard(): Promise<{ statuses: Record<string, RepairStatus>; syncedAt: string | null }> {
  const [board, stops] = await Promise.all([readRepairBoard(), getFleetStops()]);
  if (!stops) return board;
  const statuses: Record<string, RepairStatus> = {};
  for (const stop of stops.values())
    if (stop.plate && isStillStopped(stop, board.done[stop.plate]))
      statuses[stop.plate] = board.statuses[stop.plate] ?? fromStop(stop);
  return { statuses, syncedAt: new Date().toISOString() };
}

export async function getRepairStatuses(): Promise<Record<string, RepairStatus>> {
  return (await getRepairBoard()).statuses;
}

/** เวลาข้อมูลสถานะซ่อม (นิยามเดียวกับ `getRepairBoard().syncedAt`) — ไม่อ่าน timeline */
export async function getRepairBoardSyncedAt(): Promise<string | null> {
  if (await getFleetStops()) return new Date().toISOString();
  try {
    const board = await (await etlCol<{ mr_id?: number }>("repairBoard"))
      .find({}, { projection: { mr_id: 1 } })
      .toArray();
    if (!board.length) return null;
    const mrs = await (await etlCol<{ _id: number; ingested_at?: unknown }>("maintenanceRequest"))
      .find({ _id: { $in: boardMrIds(board) } }, { projection: { ingested_at: 1 } })
      .toArray();
    let syncedAt: string | null = null;
    for (const m of mrs) syncedAt = latestIso(syncedAt, m.ingested_at);
    return syncedAt;
  } catch {
    return null;
  }
}

/** ความเคลื่อนไหวหนึ่งรายการบนบอร์ดซ่อม Mena-next */
export interface RepairEvent {
  /** เวลาไทย `YYYY-MM-DDTHH:mm` — ไม่มี timezone ต่อท้าย แสดงตรง ๆ ห้ามแปลงอีก */
  at: string;
  label: string;
  note: string;
  by: string;
  garage: string;
}

/** timeline ของใบซ่อมล่าสุด ใหม่ → เก่า ปิดท้ายด้วยตอนแจ้งซ่อม */
function repairEvents(job: TimelineJob | undefined): RepairEvent[] {
  if (!job) return [];
  const wall = (v: unknown) => (latestIso(null, v) ?? "").slice(0, 16);
  const events = (job.segments ?? []).flatMap((seg) =>
    (seg.events ?? []).map((ev) => ({
      at: wall(ev.created_at),
      label: STEP_LABEL[ev.to_step_id ?? 0] ?? "อัปเดตงานซ่อม",
      note: (ev.note ?? "").trim(),
      by: (ev.action_by ?? "").trim(),
      garage: (seg.vendor_name ?? "").trim(),
    })),
  );
  return [...events, { at: wall(job.opened_at), label: "แจ้งซ่อม", note: "", by: "", garage: "" }]
    .filter((e) => e.at)
    .sort((a, b) => b.at.localeCompare(a.at));
}

export interface RepairDetail extends RepairStatus {
  /** อู่/ช่างที่รับงาน เช่น “ซ่อมร้านนอก” */
  garage: string;
  /** อาการที่แจ้ง — แยกทีละบรรทัดจาก `tasks[].problem` */
  problems: string[];
}

/**
 * สถานะซ่อมของรถ**คันเดียว** แบบละเอียด (อาการ + อู่) — ใช้ใน dialog รายละเอียดรถ
 * `repair: null` = รถปกติ (ไม่อยู่บนบอร์ด / งานปิดแล้ว) · อ่านไม่ได้ก็ `null` เหมือน `getRepairStatuses()`
 * · `reason` = ทำไมถึงตัดสินแบบนั้น เมื่อสองระบบไม่ตรงกัน · `events` มีแม้งานเสร็จแล้ว
 */
export async function getRepairDetail(plate: string): Promise<{
  repair: RepairDetail | null;
  reason: string;
  mrCode: string;
  events: RepairEvent[];
}> {
  const key = plate.trim();
  if (!key) return { repair: null, reason: "", mrCode: "", events: [] };
  const [{ detail, done, mrCode, events }, stops] = await Promise.all([readRepairDetail(key), getFleetStops()]);
  if (!stops) return { repair: detail, reason: "อ่าน ATMS ไม่ได้ ใช้ข้อมูล Mena-next อย่างเดียว", mrCode, events };
  const stop = stops.get(key);
  if (!stop)
    return { repair: null, reason: detail ? "ATMS ไม่ได้หยุดวิ่งแล้ว แต่งานใน Mena-next ยังไม่ปิด" : "", mrCode, events };
  if (!isStillStopped(stop, done))
    return { repair: null, reason: "Mena-next ซ่อมเสร็จแล้ว ATMS ยังไม่เปลี่ยนสถานะ", mrCode, events };
  return {
    repair: detail ?? { ...fromStop(stop), garage: "", problems: [] },
    reason: detail ? "" : done ? "ATMS เข้าซ่อมรอบใหม่ หลังงานเดิมใน Mena-next เสร็จ" : "ATMS แจ้งหยุดวิ่ง แต่ไม่มีงานบนบอร์ด Mena-next",
    mrCode,
    events,
  };
}

async function readRepairDetail(
  key: string,
): Promise<{ detail: RepairDetail | null; done: string; mrCode: string; events: RepairEvent[] }> {
  const none = { detail: null, done: "", mrCode: "", events: [] };
  try {
    const board = await (await etlCol<{ plate?: string; mr_id?: number; mr_code?: string }>("repairBoard")).findOne(
      { plate: key },
      { projection: { mr_id: 1, mr_code: 1 } },
    );
    if (board?.mr_id == null) return none;

    const mr = await (
      await etlCol<{
        _id: number;
        code?: string;
        estimate_finish_at?: string | null;
        mechanic_name?: string | null;
        tasks?: { problem?: string | null }[];
        timeline_job?: { jobs?: TimelineJob[] };
      }>("maintenanceRequest")
    ).findOne(
      { _id: board.mr_id },
      { projection: { code: 1, estimate_finish_at: 1, mechanic_name: 1, "tasks.problem": 1, timeline_job: 1 } },
    );
    if (!mr) return none;

    const job = mr.timeline_job?.jobs?.at(-1);
    const done = doneOn(job);
    const mrCode = mr.code ?? board.mr_code ?? "";
    const events = repairEvents(job);
    const status = statusOf(job, mr.estimate_finish_at, mrCode);
    if (!status) return { detail: null, done, mrCode, events };
    const detail: RepairDetail = {
      ...status,
      garage: (mr.mechanic_name ?? "").trim(),
      /* ช่างพิมพ์เป็นรายการ “- อาการ” หลายบรรทัดในช่องเดียว */
      problems: (mr.tasks ?? [])
        .flatMap((t) => (t.problem ?? "").split(/\r?\n/))
        .map((line) => line.replace(/^\s*[-•*]\s*/, "").trim())
        .filter(Boolean),
    };
    return { detail, done, mrCode, events };
  } catch {
    return none;
  }
}
