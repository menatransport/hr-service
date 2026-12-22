import { canSeeMenu, type MenuScopes } from "../menu-access";

import { effectiveLevel, gateIds, isAlias, keyChain, needOf, type Grants, type Subject } from "./model";
import { ACCESS_PAGES, PAGE_BY_ID, maxLevel, type AccessPage, type Level } from "./pages";

/** แปลงกฎเดิม (`menu_permissions` เห็น/ไม่เห็น) → สิทธิ์รายหน้า โดยทุกคนได้สิทธิ์เท่าเดิม */

/** สิทธิ์ย่อยเดิมที่กลายเป็นระดับ — หน้าที่ไม่อยู่ในนี้ใครเห็นก็แก้ได้อยู่แล้ว จึงได้ระดับสูงสุด */
const STEPS: Record<string, [id: string, level: Level][]> = {
  registry: [["registry-profile", 2]],
  dashboard: [["dashboard-targets", 2]],
  "driver-leave": [["driver-leave-manage", 3]],
  parking: [
    ["parking-verify", 2],
    ["parking-admin", 3],
  ],
  /* แก้ไข = เปลี่ยนรูปคนอื่น — จงใจไม่ยกให้ใคร (Bew 22 ธ.ค. 2569) */
  employee: [],
};

/** หน้าที่ไม่เคยอยู่ในกฎเดิม — ทุกคนที่ล็อกอินเปิดได้ */
export const NEW_PAGES = ["recruitment-home", "documents", "questions", "resign-reasons", "activity", "manual"];

type Org = { departmentId: number | null; divisionId: number | null };

/** ระดับที่กฎเดิมให้จริงวันนี้ */
export function legacyLevel(scopes: MenuScopes, page: AccessPage, org: Org): Level {
  if (NEW_PAGES.includes(page.id)) return maxLevel(page);
  if (!canSeeMenu(scopes, page.id, org)) return 0;
  const steps = STEPS[page.id];
  if (!steps) return maxLevel(page);
  return steps.reduce<Level>((level, [id, l]) => (l > level && canSeeMenu(scopes, id, org) ? l : level), 1);
}

export function grantsFromLegacy(scopes: MenuScopes, divisionOf: ReadonlyMap<number, number | null>): Grants {
  const grants: Grants = {};
  const put = (key: string, org: Org, parent: string[]) => {
    const row: Record<string, Level> = {};
    for (const page of ACCESS_PAGES) {
      const level = legacyLevel(scopes, page, org);
      const up = parent.map((k) => grants[k]?.[page.id]).find((v) => v !== undefined) ?? 0;
      if (level !== up) row[page.id] = level;
    }
    if (Object.keys(row).length) grants[key] = row;
  };
  put("all", { departmentId: null, divisionId: null }, []);
  for (const id of new Set([...divisionOf.values()].filter((d) => d !== null))) {
    put(`div:${id}`, { departmentId: null, divisionId: id }, ["all"]);
  }
  for (const [id, divisionId] of divisionOf) {
    put(`dept:${id}`, { departmentId: id, divisionId }, [...(divisionId === null ? [] : [`div:${divisionId}`]), "all"]);
  }
  return grants;
}

/** เทียบสิทธิ์ใหม่กับกฎเดิมของคนหนึ่งคน — คืนเฉพาะหน้าที่ต่าง */
export function compareLegacy(scopes: MenuScopes, grants: Grants, who: Subject) {
  const chain = keyChain(who);
  return ACCESS_PAGES.flatMap((page) => {
    const parentHidden = page.needsParent && !canSeeMenu(scopes, page.parent!, who);
    const before = parentHidden ? 0 : legacyLevel(scopes, page, who);
    const after = effectiveLevel(grants, chain, page.id);
    return before === after ? [] : [{ page: page.id, before, after }];
  });
}

/** ใช้ระหว่างที่ยังไม่ได้ย้าย: id เดิมตัดสินแบบเดิมทุกอย่าง · `cases:edit` = เห็นหน้าก็แก้ได้ เหมือนวันนี้ */
export function legacyAllows(scopes: MenuScopes, id: string, org: Org): boolean {
  const need = needOf(id);
  if (NEW_PAGES.includes(need.page) || (!PAGE_BY_ID.has(need.page) && !isAlias(id))) return true;
  if (isAlias(id)) return canSeeMenu(scopes, id, org);
  const step = STEPS[need.page]?.find(([, level]) => level === need.level);
  return canSeeMenu(scopes, step ? step[0] : need.page, org);
}

export function legacyHiddenIds(scopes: MenuScopes, org: Org): string[] {
  return gateIds().filter((id) => !legacyAllows(scopes, id, org));
}
