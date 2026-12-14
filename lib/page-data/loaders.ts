import { cookies } from "next/headers";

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

/** `page` ใน `/api/page-data/[page]` → ตัวโหลด + path ของหน้า (สิทธิ์เมนูเช็คจาก path เดียวกับ `MenuGuard`) */
export const PAGE_LOADERS = {
  candidates: { path: "/recruitment/admin/candidates", load: loadCandidates },
  onboarding: { path: "/recruitment/admin/onboarding", load: loadOnboarding },
  drivers: { path: "/recruitment/admin/drivers", load: loadDrivers },
  dashboard: { path: "/recruitment/admin/dashboard", load: loadDashboard },
  rentals: { path: "/desk/rentals", load: loadRentals },
} as const;

export type PageName = keyof typeof PAGE_LOADERS;
export type PageData<P extends PageName> = Awaited<ReturnType<(typeof PAGE_LOADERS)[P]["load"]>>;
