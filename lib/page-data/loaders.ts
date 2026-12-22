import { cookies } from "next/headers";

import { loadPermissions } from "@/lib/access/overview";
import { readSessionUser } from "@/lib/auth/session";
import { canAccessMenu } from "@/lib/menu-permissions";
import { getMonthTotals, getRentalBoard } from "@/lib/rentals/store";
import { isMonth } from "@/lib/rentals/types";
import { getManpowerDaily } from "@/app/recruitment/_lib/dashboard/manpower-daily";
import { getTurnoverBoard } from "@/app/recruitment/_lib/dashboard/turnover";
import { trYearOf } from "@/app/recruitment/_lib/dashboard/turnover-report";
import { listBlacklist, listContactOwners } from "@/app/recruitment/_lib/applications";
import { listDocSlots } from "@/app/recruitment/_lib/doc-slots";
import { getDriverList, todayInBangkok } from "@/app/recruitment/_lib/drivers/registry";
import { DRIVER_SITE_COOKIE } from "@/app/recruitment/_lib/drivers/types";
import { cancelRights, withCancelRights } from "@/app/recruitment/_lib/requisitions/cancel-rights";
import { getHub } from "@/app/recruitment/_lib/requisitions/onboarding-store";
import { onboardingViewer, pickRecruitSite, visibleRecruitSites } from "@/app/recruitment/_lib/sites";
import {
  loadActivity,
  loadCase,
  loadCases,
  loadDriverAward,
  loadDriverLeave,
  loadEmployee,
  loadEmployees,
  loadParking,
  loadRecordCases,
  loadShell,
  loadSurvey,
} from "@/lib/page-data/desk";
import { loadApply, loadEvalLink, loadSign } from "@/lib/page-data/public";
import {
  loadDocuments,
  loadDriverProfile,
  loadQuestions,
  loadResignReasons,
  loadTrucks,
} from "@/lib/page-data/recruitment";

/**
 * ข้อมูลทั้งหมดของหน้าหนัก ๆ ที่เคยอ่าน DB ตรงจาก server component บน Vercel (14 ธ.ค. 2569)
 *
 * ใช้สองทาง: `GET /api/page-data/[page]` (รันบน mena-backend-services) และเรียกตรงจากหน้าเมื่อไม่ได้ตั้ง
 * `HR_API_URL` — ดู `lib/page-data/fetch.ts` · ค่าที่คืนต้องผ่าน JSON ได้ครบ (ไม่มี `Date`/`Map`)
 * · `q` = query ของหน้า (`?site=` `?year=` …) ตัวเดียวกับที่หน้าส่งต่อมา
 */

/** ผู้สมัคร — `/recruitment/admin/candidates` */
export async function loadCandidates(q: URLSearchParams) {
  const [user, allSites] = await Promise.all([readSessionUser(), canAccessMenu("recruit-all-sites")]);
  const [hub, contactOptions, docSlots, blacklist, rights] = await Promise.all([
    getHub(),
    listContactOwners(),
    listDocSlots(),
    listBlacklist(),
    cancelRights(user),
  ]);
  return {
    hub: { ...hub, records: withCancelRights(hub.records, rights) },
    contactOptions,
    docSlots,
    blacklist,
    sites: visibleRecruitSites(user, allSites),
    site: pickRecruitSite(user, allSites, q.get("site")),
  };
}

/** ติดตามพนักงานใหม่ — `/recruitment/admin/onboarding` · ส่งเฉพาะใบสมัครที่ผูกกับแถว (ไม่ใช่ทั้งหมดของ hub) */
export async function loadOnboarding(q: URLSearchParams) {
  const [user, allSites] = await Promise.all([readSessionUser(), canAccessMenu("recruit-all-sites")]);
  const viewer = onboardingViewer(user);
  const [hub, rights] = await Promise.all([getHub(), cancelRights(user)]);
  const linked = new Set(hub.records.map((r) => r.match?.applicationId).filter(Boolean));
  return {
    records: withCancelRights(hub.records, rights),
    repairs: hub.repairs,
    applications: hub.applications.filter((a) => linked.has(a.id)),
    sites: visibleRecruitSites(viewer, allSites),
    site: pickRecruitSite(viewer, allSites, q.get("site")),
  };
}

/**
 * ทะเบียนประวัติ พจส. — `/recruitment/admin/drivers` · แท็บสาขา `?site=` → คุกกี้ → สาขาของตัวเอง
 * · แท็บ `other` (สาขานอกสามสาขาหลัก) ส่งต่อตรง ๆ ให้ view ตัดสินเอง
 */
export async function loadDrivers(q: URLSearchParams) {
  const [user, jar, registryAll, recruitAll] = await Promise.all([
    readSessionUser(),
    cookies(),
    canAccessMenu("registry-all-sites"),
    canAccessMenu("recruit-all-sites"),
  ]);
  const allSites = registryAll || recruitAll;
  const sites = visibleRecruitSites(user, allSites);
  const savedSite = jar.get(DRIVER_SITE_COOKIE)?.value;
  const wanted = q.get("site");
  const initialSite =
    (wanted ?? savedSite) === "other" && sites.length > 1 ? "other" : pickRecruitSite(user, allSites, wanted, savedSite);
  return { registry: await getDriverList(), sites, initialSite };
}

/** แดชบอร์ด — `/recruitment/admin/dashboard` · ตัวเลขสดทุกครั้ง + บันทึกยอดรายวัน (`getManpowerDaily`) */
export async function loadDashboard(q: URLSearchParams) {
  const [manpower, canEditTargets, turnover] = await Promise.all([
    getManpowerDaily(),
    canAccessMenu("dashboard-targets"),
    getTurnoverBoard(trYearOf(q.get("year") ?? undefined, todayInBangkok())),
  ]);
  return { manpower, canEditTargets, turnover };
}

/** ห้องเช่า — `/desk/rentals` · `?m=` = เดือนที่ดู + ยอดรวมทุกเดือนของปีนั้นถึงเดือนนี้ */
export async function loadRentals(q: URLSearchParams) {
  const m = q.get("m");
  const month = isMonth(m) ? m : todayInBangkok().slice(0, 7);
  const year = month.slice(0, 4);
  const months = Array.from({ length: Number(month.slice(5)) }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const [board, monthTotals] = await Promise.all([getRentalBoard(month), getMonthTotals(months)]);
  return { board, monthTotals };
}

/**
 * `page` ใน `/api/page-data/[page]` → ตัวโหลด + ด่านของหน้านั้น
 * - `menu` = ต้องล็อกอิน + เมนูของ `path` ไม่ถูกซ่อน (ด่านเดียวกับ `MenuGuard` — หน้าเปิดไม่ได้ ข้อมูลก็ไม่ส่ง)
 * - `login` = ต้องล็อกอินอย่างเดียว (กรอบหน้า — ไม่ผูกกับเมนูไหน)
 * - `public` = หน้าที่คนนอกเปิดได้อยู่แล้ว (ฟอร์มสมัคร · ลิงก์ลงนาม/ประเมิน) — ด่านอยู่ที่ token ในตัวโหลดเอง
 */
export const PAGE_LOADERS = {
  candidates: { access: "menu", path: "/recruitment/admin/candidates", load: loadCandidates },
  onboarding: { access: "menu", path: "/recruitment/admin/onboarding", load: loadOnboarding },
  drivers: { access: "menu", path: "/recruitment/admin/drivers", load: loadDrivers },
  dashboard: { access: "menu", path: "/recruitment/admin/dashboard", load: loadDashboard },
  rentals: { access: "menu", path: "/desk/rentals", load: loadRentals },
  documents: { access: "menu", path: "/recruitment/admin/documents", load: loadDocuments },
  "driver-profile": { access: "menu", path: "/recruitment/admin/drivers", load: loadDriverProfile },
  questions: { access: "menu", path: "/recruitment/admin/questions", load: loadQuestions },
  "resign-reasons": { access: "menu", path: "/recruitment/admin/settings/resign-reasons", load: loadResignReasons },
  trucks: { access: "menu", path: "/recruitment/admin/trucks", load: loadTrucks },
  cases: { access: "menu", path: "/desk/cases", load: loadCases },
  case: { access: "menu", path: "/desk/cases", load: loadCase },
  activity: { access: "menu", path: "/desk/activity", load: loadActivity },
  "driver-award": { access: "menu", path: "/desk/driver-award", load: loadDriverAward },
  employees: { access: "menu", path: "/desk/employee", load: loadEmployees },
  employee: { access: "menu", path: "/desk/employee", load: loadEmployee },
  "record-cases": { access: "menu", path: "/desk/record-cases", load: loadRecordCases },
  survey: { access: "menu", path: "/desk/survey", load: loadSurvey },
  parking: { access: "menu", path: "/desk/parking", load: loadParking },
  "driver-leave": { access: "menu", path: "/desk/driver-leave", load: loadDriverLeave },
  permissions: { access: "menu", path: "/desk/permissions", load: loadPermissions },
  shell: { access: "login", path: null, load: loadShell },
  apply: { access: "public", path: null, load: loadApply },
  sign: { access: "public", path: null, load: loadSign },
  "eval-link": { access: "public", path: null, load: loadEvalLink },
} as const satisfies Record<
  string,
  { access: "menu" | "login" | "public"; path: string | null; load: (q: URLSearchParams) => Promise<unknown> }
>;

export type PageName = keyof typeof PAGE_LOADERS;
export type PageData<P extends PageName> = Awaited<ReturnType<(typeof PAGE_LOADERS)[P]["load"]>>;
