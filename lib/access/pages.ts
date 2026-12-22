/**
 * ทะเบียนหน้าที่กำหนดสิทธิ์ได้ — **หน้าใหม่ใต้ `/desk` · `/recruitment/admin` · `/payroll` ต้องลงที่นี่**
 * (`pages.test.ts` ไล่ `page.tsx` ทุกไฟล์ ไม่ลง = เทสต์ตก) · ไม่ผูกฐานข้อมูล ใช้ได้ทั้ง client และ server
 *
 * `ok` = ระดับที่ระบบเช็กจริงเท่านั้น อย่าเพิ่มระดับที่ยังไม่มีโค้ดเช็ก
 */

export type Level = 0 | 1 | 2 | 3;
export const LEVEL_LABEL: Record<Level, string> = { 0: "ไม่เห็น", 1: "ดู", 2: "แก้ไข", 3: "จัดการ" };

export interface AccessPage {
  /** ตรงกับ `id` ใน `lib/modules.ts` เมื่อหน้านั้นเป็นเมนู */
  id: string;
  label: string;
  group: string;
  ok: Level[];
  /** path ของหน้า (รวมหน้าลึก) · ลงท้าย `$` = ตรงตัวเท่านั้น · สิทธิ์ย่อยไม่มี path */
  paths: string[];
  /** สิทธิ์ย่อยของหน้านี้ — 1 = เปิด */
  parent?: string;
  /** สิทธิ์ย่อยที่ใช้ได้เฉพาะเมื่อเห็นหน้าแม่ */
  needsParent?: boolean;
}

const VIEW: Level[] = [0, 1];
const EDIT: Level[] = [0, 1, 2];
const page = (id: string, label: string, ok: Level[], ...paths: string[]) => ({ id, label, ok, paths });
const sub = (id: string, label: string, parent: string, needsParent = true) => ({ id, label, ok: VIEW, paths: [], parent, needsParent });

const GROUPS: [string, Omit<AccessPage, "group">[]][] = [
  [
    "พนักงานจัดส่ง",
    [
      page("cases", "แจ้งข้อร้องเรียน", EDIT, "/desk/cases"),
      page("driver-leave", "จองวันลา พจส.", [0, 1, 3], "/desk/driver-leave"),
      page("driver-award", "รางวัล พจส.", VIEW, "/desk/driver-award"),
      page("recruitment-home", "หน้ารวมงานสรรหา", VIEW, "/recruitment/admin$"),
      page("onboarding", "ติดตามพนักงานใหม่", EDIT, "/recruitment/admin/onboarding", "/recruitment/admin/trainees", "/recruitment/admin/requisitions"),
      page("candidates", "ผู้สมัคร", EDIT, "/recruitment/admin/candidates"),
      /* ใช้กับหน้าติดตามพนักงานใหม่และทะเบียนด้วย จึงไม่ผูกกับการเห็นหน้าผู้สมัคร */
      sub("recruit-all-sites", "เห็นผู้สมัครทุกสาขา", "candidates", false),
      page("documents", "ศูนย์เอกสาร", EDIT, "/recruitment/admin/documents"),
      page("questions", "คลังคำถาม", EDIT, "/recruitment/admin/questions"),
      page("resign-reasons", "เหตุผลการลาออก", EDIT, "/recruitment/admin/settings/resign-reasons"),
      page("registry", "ทะเบียนประวัติ พจส.", EDIT, "/recruitment/admin/drivers", "/desk/registry"),
      sub("registry-all-sites", "เห็นทะเบียนทุกสาขา", "registry"),
      sub("exit-interview", "Exit Interview พนักงานพ้นสภาพ", "registry"),
      sub("resigned-phone", "เบอร์โทรคนพ้นสภาพ", "registry"),
      page("trucks", "สถานะรถ", EDIT, "/recruitment/admin/trucks"),
      page("dashboard", "แดชบอร์ด", EDIT, "/recruitment/admin/dashboard"),
    ],
  ],
  ["พนักงานองค์กร", [page("employee", "ข้อมูลพนักงาน", EDIT, "/desk/employee")]],
  [
    "HR Master",
    [
      page("parking", "จอดรถบริษัท", [0, 1, 2, 3], "/desk/parking"),
      page("payroll-overview", "ภาพรวมรอบจ่าย", EDIT, "/payroll"),
      page("payroll-intake", "รับข้อมูลค่าจ้าง", EDIT, "/payroll/intake"),
      page("record-cases", "บันทึกเคส", EDIT, "/desk/record-cases"),
      page("survey", "แบบสอบถาม", VIEW, "/desk/survey"),
      page("rentals", "จัดการห้องเช่า", EDIT, "/desk/rentals"),
    ],
  ],
  [
    "ระบบ",
    [
      page("permissions", "กำหนดสิทธิ์", [0, 1, 3], "/desk/permissions"),
      page("activity", "Log คำร้อง", VIEW, "/desk/activity"),
      page("manual", "คู่มือการใช้งาน", VIEW, "/desk/manual"),
      page("api-docs", "Docs API", VIEW, "/recruitment/admin/settings/api-docs"),
    ],
  ],
];

export const ACCESS_PAGES: AccessPage[] = GROUPS.flatMap(([group, pages]) => pages.map((p) => ({ ...p, group })));
export const PAGE_BY_ID: ReadonlyMap<string, AccessPage> = new Map(ACCESS_PAGES.map((p) => [p.id, p]));

export const maxLevel = (p: AccessPage) => p.ok[p.ok.length - 1];

/** path → หน้าเจ้าของ (path ที่ยาวที่สุดชนะ) · `undefined` = ไม่อยู่ในระบบสิทธิ์ */
export function pageOf(pathname: string): AccessPage | undefined {
  let best: { page: AccessPage; len: number } | undefined;
  for (const p of ACCESS_PAGES) {
    for (const raw of p.paths) {
      const exact = raw.endsWith("$");
      const path = exact ? raw.slice(0, -1) : raw;
      const hit = pathname === path || (!exact && pathname.startsWith(`${path}/`));
      if (hit && path.length > (best?.len ?? 0)) best = { page: p, len: path.length };
    }
  }
  return best?.page;
}
