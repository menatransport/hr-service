/**
 * รถที่หยุดวิ่งอยู่ตอนนี้ตาม ATMS — **ฝั่งเซิร์ฟเวอร์เท่านั้น · อ่านอย่างเดียว**
 *
 * วิธีเดียวกับหน้า “รถค้างซ่อม” ของ dashboard-op3 (`/inspection/bymaintenance`) และ mena-wms
 * (`lib/atms-board.ts`): `GET fleet/current?status_id=2&status_id=4&status_id=5` = รถซ่อม (B/BA) ·
 * รถจอดอุบัติเหตุ (อ) · PM — สถานะสดของ ATMS ไม่ผ่าน ETL
 *
 * ใช้ host `fastapinextjs` แทน `MAIN_API_URL` เพราะ `main-api-mena/fleet/current` ตอบ 503
 * (“ไม่สามารถอ่าน fleet_events ได้” — ตรวจ 15 ต.ค. 2026) · เส้นนี้ไม่ต้องใช้ token
 */

const DEFAULT_FLEET_API_URL = "https://fastapinextjs-548129382487.asia-southeast3.run.app";
const STOPPED_STATUS_IDS = [2, 4, 5];
/** ทุกสถานะ — `truck-events` บังคับให้ส่ง `status_id` เสมอ */
const ALL_STATUS_IDS = [1, 2, 3, 4, 5];
const TIMEOUT_MS = 10_000;

export interface FleetStop {
  /** ทะเบียนตาม ATMS เช่น `สบ.71-4451` */
  plate: string;
  /** สถานะหลัก เช่น “รถซ่อม” “รถจอดอุบัติเหตุ” */
  label: string;
  /** วันที่ค้างสถานะนี้ (ATMS คิดให้) · `null` = ไม่มีข้อมูล */
  days: number | null;
  /** วันที่เริ่มสถานะนี้ `YYYY-MM-DD` (เวลาไทย) · ว่าง = ไม่มีข้อมูล */
  since: string;
}

interface FleetTruck {
  truck_id?: number | null;
  truckplate?: string | null;
  trucknum?: string | null;
  duration_days?: number | null;
  status_since?: string | null;
}
interface FleetCurrent {
  data?: {
    status_name?: string;
    branches?: { customers?: { vehicle_types?: { owner_types?: { trucks?: FleetTruck[] }[] }[] }[] }[];
  }[];
}

function baseUrl(): string {
  return (process.env.ATMS_FLEET_API_URL || DEFAULT_FLEET_API_URL).replace(/\/+$/, "");
}

/** หลายหน้า/หลาย API อ่านพร้อมกัน — จำผลไว้สั้น ๆ ไม่ยิง ATMS ซ้ำทุกคำขอ (ผลที่อ่านไม่ได้ไม่จำ) */
const CACHE_MS = 60_000;
let cached: { at: number; value: Promise<Map<string, FleetStop> | null> } | null = null;

/**
 * ทะเบียน **และ** เลขรถ → สถานะหยุดวิ่ง (คันที่วิ่งอยู่ไม่อยู่ในผลลัพธ์)
 * อ่านไม่ได้ → `null` ให้หน้าเลือกทางสำรองเอง ไม่ล้มทั้งหน้า
 */
export function getFleetStops(): Promise<Map<string, FleetStop> | null> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const value = readFleetStops();
  cached = { at: Date.now(), value };
  void value.then((v) => {
    if (!v && cached?.value === value) cached = null;
  });
  return value;
}

async function readFleetStops(): Promise<Map<string, FleetStop> | null> {
  const qs = STOPPED_STATUS_IDS.map((id) => `status_id=${id}`).join("&");
  try {
    const res = await fetch(`${baseUrl()}/fleet/current?${qs}&minimal=true`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as FleetCurrent;

    const out = new Map<string, FleetStop>();
    for (const status of body.data ?? [])
      for (const b of status.branches ?? [])
        for (const c of b.customers ?? [])
          for (const vt of c.vehicle_types ?? [])
            for (const o of vt.owner_types ?? [])
              for (const t of o.trucks ?? []) {
                const stop = {
                  plate: t.truckplate?.trim() ?? "",
                  label: status.status_name?.trim() || "รถซ่อม",
                  days: t.duration_days ?? null,
                  since: (t.status_since ?? "").slice(0, 10),
                };
                for (const key of [t.truckplate, t.trucknum]) if (key?.trim()) out.set(key.trim(), stop);
              }
    return out;
  } catch {
    return null;
  }
}

/** สถานะ ATMS หนึ่งช่วง — ATMS เก็บละเอียดแค่ระดับวัน ไม่มีเวลา */
export interface AtmsPeriod {
  /** สถานะย่อย เช่น `BA` `BAQ` `A` */
  code: string;
  label: string;
  /** วันที่เริ่ม `YYYY-MM-DD` (เวลาไทย) */
  since: string;
}

interface AtmsSpan {
  status_name?: string | null;
  sub_status_name?: string | null;
  sub_status_nickname?: string | null;
  start_time?: string | null;
}
type AtmsStatus = AtmsSpan & { sub_segments?: AtmsSpan[] };

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`ATMS ${res.status}`);
  return (await res.json()) as T;
}

/**
 * สถานะ ATMS ของรถคันเดียว ใหม่ → เก่า (รอบปัจจุบัน + รอบก่อนหน้า เท่าที่ ATMS ให้)
 * ใช้ตอนกดดูรายละเอียดเท่านั้น · อ่านไม่ได้/ไม่พบรถ → `null`
 */
export async function getAtmsPeriods(plate: string, code: string): Promise<AtmsPeriod[] | null> {
  try {
    const found = await getJson<FleetCurrent>(
      `/fleet/current?trucknum_search=${encodeURIComponent(code || plate)}&minimal=true`,
    );
    const truck = (found.data ?? [])
      .flatMap((s) => s.branches ?? [])
      .flatMap((b) => b.customers ?? [])
      .flatMap((c) => c.vehicle_types ?? [])
      .flatMap((v) => v.owner_types ?? [])
      .flatMap((o) => o.trucks ?? [])
      .find((t) => (plate ? t.truckplate?.trim() === plate : t.trucknum?.trim() === code));
    if (!truck?.truck_id) return null;

    const ids = ALL_STATUS_IDS.map((id) => `status_id=${id}`).join("&");
    const events = await getJson<{ data?: { current?: AtmsStatus | null; previous?: AtmsStatus | null }[] }>(
      `/fleet/truck-events?truck_id=${truck.truck_id}&minimal=false&${ids}`,
    );
    const row = events.data?.[0];
    /* รอบก่อนหน้าเอาแค่สถานะสุดท้ายก่อนเปลี่ยน — พอให้เห็นว่าเปลี่ยนมาจากอะไร */
    return row ? [...periodsOf(row.current), ...periodsOf(row.previous).slice(0, 1)] : [];
  } catch {
    return null;
  }
}

/** ช่วงย่อยของรอบหนึ่ง ใหม่ → เก่า · ATMS แตกสถานะเดิมเป็นรายวันได้ จึงยุบวันที่ติดกันและสถานะเดียวกันเป็นช่วงเดียว */
function periodsOf(status: AtmsStatus | null | undefined): AtmsPeriod[] {
  if (!status) return [];
  const spans = status.sub_segments?.length ? status.sub_segments.map((x) => ({ ...status, ...x })) : [status];
  return spans
    .map((s) => ({
      code: s.sub_status_name?.trim() ?? "",
      label: s.sub_status_nickname?.trim() || s.status_name?.trim() || "ไม่ทราบสถานะ",
      since: (s.start_time ?? "").slice(0, 10),
    }))
    .filter((p) => p.since)
    .sort((a, b) => a.since.localeCompare(b.since))
    .filter((p, i, all) => p.code !== all[i - 1]?.code || p.label !== all[i - 1]?.label)
    .reverse();
}
