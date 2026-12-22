import "server-only";

import { canAccessMenuStrict, getMenuScopes, getOrgTree, type OrgDivision } from "../menu-permissions";
import { grantsFromLegacy } from "./legacy";
import { allows, type Grants } from "./model";
import { divisionOfDepartment } from "./org";
import { getMyAccess, listPeople, readGrants, type PersonRow } from "./store";

/** ทุกอย่างที่หน้า `/desk/permissions` ใช้ — ผ่าน `loadPageData("permissions")` · `GET /api/access` คืนก้อนเดียวกัน */
export interface AccessOverview {
  /** `false` = ระบบยังใช้กฎเดิม · `grants` เป็นกฎเดิมที่แปลงให้ดู แก้ไม่ได้ */
  active: boolean;
  canManage: boolean;
  version: number;
  grants: Grants;
  org: OrgDivision[];
  people: PersonRow[];
}

export async function loadAccessOverview(): Promise<AccessOverview> {
  const [doc, me, org, people] = await Promise.all([readGrants(), getMyAccess(), getOrgTree(), listPeople()]);
  return {
    active: doc !== null,
    canManage: doc !== null && me !== null && me !== "legacy" && allows(doc.grants, me.chain, "permissions:manage"),
    version: doc?.version ?? 0,
    grants: doc?.grants ?? grantsFromLegacy(await getMenuScopes(), await divisionOfDepartment()),
    org,
    people,
  };
}

/** `/desk/permissions` — มีรายชื่อพนักงานทั้งบริษัท · อ่านสิทธิ์ไม่ได้ = ไม่ให้เข้า (`null`) */
export async function loadPermissions(): Promise<AccessOverview | null> {
  return (await canAccessMenuStrict("permissions")) ? loadAccessOverview() : null;
}
