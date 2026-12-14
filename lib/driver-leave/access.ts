import "server-only";

import { readSessionUser } from "@/lib/auth/session";
import { canAccessMenuStrict } from "@/lib/menu-permissions";

import { LEAVE_GROUPS, LEAVE_MANAGE, LEAVE_SITES, type LeaveGroup } from "./types";

/**
 * ใครเห็น/แก้สาขาไหน (Bew 4 ธ.ค. 2569)
 * · เห็น: site ใน NCAC ลาดกระบัง → ลาดกระบัง · สระบุรี/บางปะกง → สระบุรี+บางปะกง · site อื่น → ทุกสาขา
 * · แก้ (อนุมัติ · จองให้ · โควต้า · ตั้งค่า): สิทธิ์ย่อย `driver-leave-manage` — เปิดให้ทีมจัดส่งที่ `/desk/permissions`
 *   (ฝ่ายจัดส่งลาดกระบัง · ฝ่ายศูนย์ปฏิบัติการ สระบุรี · ฝ่ายศูนย์ปฏิบัติการ บางปะกง) และแก้ได้เฉพาะสาขาที่เห็น
 */
export function leaveGroupsForSite(site: string | null | undefined): LeaveGroup[] {
  const v = (site ?? "").toLowerCase().replace(/\s+/g, "");
  if (/saraburi|bangpakong|สระบุรี|บางปะกง|บางประกง/.test(v)) return ["sbp"];
  if (/latkrabang|ladkrabang|ลาดกระบัง/.test(v)) return ["latkrabang"];
  return LEAVE_GROUPS.map((g) => g.key);
}

export interface LeaveAccess {
  groups: LeaveGroup[];
  canEdit: boolean;
}

export async function readLeaveAccess(): Promise<LeaveAccess> {
  const [user, canEdit] = await Promise.all([readSessionUser(), canAccessMenuStrict(LEAVE_MANAGE)]);
  return { groups: leaveGroupsForSite(user?.site), canEdit };
}

/** ลูกค้านี้อยู่สาขาไหน — สระบุรี+บางปะกงมีชื่อลูกค้าตายตัว · นอกนั้น = ลาดกระบัง */
export function leaveGroupOfFleet(fleet: string): LeaveGroup {
  return LEAVE_SITES.find((s) => "fleet" in s && s.fleet === fleet)?.group ?? "latkrabang";
}
