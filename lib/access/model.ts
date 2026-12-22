import { ACCESS_PAGES, LEVEL_LABEL, PAGE_BY_ID, type Level } from "./pages";

/**
 * กฎกำหนดสิทธิ์รายหน้า — ไม่ผูกฐานข้อมูล ใช้ได้ทั้ง client และ server (ตัวอ่าน/เขียนอยู่ที่ `store.ts`)
 * สเปก: `docs/features/2026-12-22-permissions-one-page.md`
 *
 * เก็บเฉพาะค่าที่ตั้งเอง ต่อหน่วย: `all` · `div:<id>` · `dept:<id>` (เติม `|<ช่วงระดับ>` ได้) · `emp:<รหัส>`
 * ลำดับตัดสินรายหน้า: คน → แผนก|ช่วง → แผนก → ฝ่าย|ช่วง → ฝ่าย → ทุกคน|ช่วง → ทุกคน → ไม่เห็น
 */

export type Band = 1 | 2 | 3 | 4;
/** คีย์หน่วย → หน้า → ระดับ · ไม่มีค่า = ตามชั้นบน */
export type Grants = Record<string, Record<string, Level>>;

export const BANDS: { band: Band; label: string; short: string }[] = [
  { band: 1, label: "ปฏิบัติการ", short: "L1–2" },
  { band: 2, label: "หัวหน้างาน", short: "L3–4" },
  { band: 3, label: "ผู้จัดการ", short: "L5–6" },
  { band: 4, label: "ผู้บริหาร", short: "L7–9" },
];

/** ระดับตำแหน่ง 1–9 (`positionLevel()`) → ช่วง · ไม่มีระดับ / อ่านไม่ได้ = ช่วง 1 (Bew 8 ธ.ค. 2569) */
export function bandOf(level: number): Band {
  if (!Number.isFinite(level) || level <= 2) return 1;
  if (level <= 4) return 2;
  if (level <= 6) return 3;
  return 4;
}

export interface Subject {
  employeeId: string | null;
  departmentId: number | null;
  divisionId: number | null;
  /** `null` = ดูทั้งหน่วยโดยไม่เจาะช่วงระดับ (ใช้บนหน้าตั้งค่า) */
  band: Band | null;
}

export class AccessError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/* ---------------------------------------------------------------------- ตัดสิน */

/** คีย์ที่มีผลกับคน/หน่วยนี้ เจาะจงที่สุดก่อน */
export function keyChain(who: Subject): string[] {
  const units: string[] = [];
  if (who.departmentId !== null) units.push(`dept:${who.departmentId}`);
  if (who.divisionId !== null) units.push(`div:${who.divisionId}`);
  units.push("all");
  return [
    ...(who.employeeId ? [`emp:${who.employeeId}`] : []),
    ...units.flatMap((u) => (who.band ? [`${u}|${who.band}`, u] : [u])),
  ];
}

/** ค่าแรกที่เจอตามลำดับ + มาจากคีย์ไหน (ยังไม่ดูหน้าแม่) */
export function lookup(grants: Grants, chain: string[], pageId: string): { level: Level; from: string | null } {
  for (const key of chain) {
    const level = grants[key]?.[pageId];
    if (level !== undefined) return { level, from: key };
  }
  return { level: 0, from: null };
}

/** ระดับที่ใช้ได้จริง — สิทธิ์ย่อยที่ผูกกับหน้าแม่ใช้ไม่ได้เมื่อไม่เห็นหน้าแม่ */
export function effectiveLevel(grants: Grants, chain: string[], pageId: string): Level {
  const page = PAGE_BY_ID.get(pageId);
  if (page?.needsParent && !lookup(grants, chain, page.parent!).level) return 0;
  return lookup(grants, chain, pageId).level;
}

/** คีย์ช่วงระดับ (`div:5|3`) ที่ชนะค่าของทั้งหน่วยใน `units` — คนช่วงนั้นได้ระดับต่างจากที่ `lookup()` บอก */
export function bandOverrides(grants: Grants, units: string[], pageId: string): { key: string; level: Level }[] {
  return BANDS.flatMap(({ band }) => {
    const { level, from } = lookup(grants, units.flatMap((u) => [`${u}|${band}`, u]), pageId);
    return from?.endsWith(`|${band}`) ? [{ key: from, level }] : [];
  });
}

/** แก้ค่าหนึ่งช่องแบบไม่แตะของเดิม · `null` หรือเท่ากับชั้นบน = ไม่เก็บ (เว้นแต่ชั้นบนแยกตามช่วงระดับไว้) */
export function withGrant(grants: Grants, chain: string[], pageId: string, level: Level | null): Grants {
  const [key, ...up] = chain;
  const row = { ...grants[key] };
  const split = !/^emp:|\|/.test(key) && bandOverrides(grants, up, pageId).length > 0;
  if (level === null || (!split && level === lookup(grants, up, pageId).level)) delete row[pageId];
  else row[pageId] = level;
  const next = { ...grants, [key]: row };
  if (!Object.keys(row).length) delete next[key];
  return next;
}

/* ------------------------------------------------------------- id ที่โค้ดใช้เช็ก */

/** id สิทธิ์ย่อยเดิมที่กลายเป็นระดับของหน้า */
const ALIAS: Record<string, { page: string; level: Level }> = {
  "registry-profile": { page: "registry", level: 2 },
  "dashboard-targets": { page: "dashboard", level: 2 },
  "driver-leave-manage": { page: "driver-leave", level: 3 },
  "parking-verify": { page: "parking", level: 2 },
  "parking-admin": { page: "parking", level: 3 },
};

/** ข้อมูลส่วนบุคคล — อ่านสิทธิ์ไม่ได้ต้องปฏิเสธ แม้เป็นแค่ระดับดู */
const SENSITIVE = new Set(["exit-interview", "resigned-phone"]);

/** `cases` = ดู · `cases:edit` = แก้ไข · `permissions:manage` = จัดการ · id เดิมใช้ต่อได้ */
export function needOf(id: string): { page: string; level: Level } {
  if (isAlias(id)) return ALIAS[id];
  const [page, verb] = id.split(":");
  return { page, level: verb === "edit" ? 2 : verb === "manage" ? 3 : 1 };
}

/** ต้องอ่านสิทธิ์แบบ fail-closed ไหม — ระดับแก้ไขขึ้นไป หรือข้อมูลส่วนบุคคล */
export function isStrictId(id: string): boolean {
  const need = needOf(id);
  return need.level >= 2 || SENSITIVE.has(need.page);
}

/** id ที่ไม่รู้จัก = ผ่าน (ของที่ไม่อยู่ในระบบสิทธิ์ไม่ถูกกั้น) */
export function allows(grants: Grants, chain: string[], id: string): boolean {
  const need = needOf(id);
  return !PAGE_BY_ID.has(need.page) || effectiveLevel(grants, chain, need.page) >= need.level;
}

export const isAlias = (id: string) => Object.hasOwn(ALIAS, id);

/** ทุก id ที่เช็กได้ — หน้า · `<หน้า>:edit` · `<หน้า>:manage` · id เดิม */
export function gateIds(): string[] {
  return [
    ...ACCESS_PAGES.flatMap((p) => [
      p.id,
      ...(p.ok.includes(2) ? [`${p.id}:edit`] : []),
      ...(p.ok.includes(3) ? [`${p.id}:manage`] : []),
    ]),
    ...Object.keys(ALIAS),
  ];
}

/** ทุก id ที่คนนี้ไม่ผ่าน — ส่งลงไปให้ Home / แถบข้าง / `MenuGuard` / `useCanSee` */
export function hiddenIds(grants: Grants, chain: string[]): string[] {
  return gateIds().filter((id) => !allows(grants, chain, id));
}

/* ---------------------------------------------------------------------- บันทึก */

export interface GrantChange {
  key: string;
  page: string;
  /** `null` = คืนค่า (ตามชั้นบน) */
  level: Level | null;
}

const KEY_RE = /^(?:all(?:\|[1-4])?|(?:div|dept):[1-9]\d*(?:\|[1-4])?|emp:[\w-]{1,40})$/;

/** ตรวจรายการแก้จาก client แล้วรวมเข้ากับของเดิม — หน่วย/คนมีจริงไหมตรวจที่ `store.ts` */
export function applyChanges(grants: Grants, input: unknown): { next: Grants; changes: GrantChange[] } {
  if (!Array.isArray(input) || !input.length) throw new AccessError("ไม่มีรายการที่จะบันทึก");
  if (input.length > 2000) throw new AccessError("รายการมากเกินไป — แบ่งบันทึก");
  const next: Grants = structuredClone(grants);
  const changes = input.map((raw): GrantChange => {
    const { key, page: pageId, level } = (raw ?? {}) as Record<string, unknown>;
    if (typeof key !== "string" || !KEY_RE.test(key)) throw new AccessError("หน่วยงานหรือพนักงานไม่ถูกต้อง");
    const page = typeof pageId === "string" ? PAGE_BY_ID.get(pageId) : undefined;
    if (!page) throw new AccessError(`ไม่รู้จักหน้า “${String(pageId)}”`);
    if (level !== null && !page.ok.includes(level as Level)) {
      throw new AccessError(`“${page.label}” ไม่มีระดับ ${LEVEL_LABEL[level as Level] ?? String(level)}`);
    }
    const row = (next[key] ??= {});
    if (level === null) delete row[page.id];
    else row[page.id] = level as Level;
    return { key, page: page.id, level: level as Level | null };
  });
  for (const key of Object.keys(next)) if (!Object.keys(next[key]).length) delete next[key];
  return { next, changes };
}
