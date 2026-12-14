import { canAccessMenu } from "@/lib/menu-permissions";
import { getStaysOfDriver } from "@/lib/rentals/store";
import { listDocSlots } from "@/app/recruitment/_lib/doc-slots";
import { getDriverDocSource, getRegistryDocSource } from "@/app/recruitment/_lib/drivers/application-registry";
import { getDriverHrLink } from "@/app/recruitment/_lib/drivers/driver-hr";
import { getDocExpiries, getDriverProfile } from "@/app/recruitment/_lib/drivers/registry";
import { getTruckBoard } from "@/app/recruitment/_lib/drivers/truck-status";
import { withoutDocsTab } from "@/app/recruitment/_lib/drivers/types";
import { listQuestions } from "@/app/recruitment/_lib/questions";
import { getResignMaster } from "@/app/recruitment/_lib/resign-reasons/store";

/**
 * ตัวโหลดของหน้าศูนย์สรรหาที่เหลือ (14 ธ.ค. 2569) — รูปแบบเดียวกับ `loaders.ts` · ค่าที่คืนต้องผ่าน JSON ได้ครบ
 */

/** ศูนย์เอกสาร — `/recruitment/admin/documents` */
export async function loadDocuments() {
  return { rows: await getDocExpiries() };
}

/**
 * ประวัติคนขับ — `/recruitment/admin/drivers/[code]` (`?code=`) · ไม่พบ = `driver: null` (หน้า `notFound()`)
 *
 * สิทธิ์ย่อย “↳ ประวัติ” ไม่มี = อ่านอย่างเดียว และไม่เห็นข้อมูลแท็บเอกสาร (ตัดทิ้งที่นี่ ไม่ส่งลง browser)
 * · ฝั่งสรรหา (`getDriverHrLink`) กลืน error เอง · เอกสาร/ห้องพักอ่านไม่ได้ก็ยังขึ้นหน้า
 */
export async function loadDriverProfile(q: URLSearchParams) {
  const drivercode = q.get("code") ?? "";
  const [canEdit, hr, driver] = await Promise.all([
    canAccessMenu("registry-profile"),
    getDriverHrLink(drivercode),
    getDriverProfile(drivercode),
  ]);
  if (!driver) return { driver: null };
  /* ไม่มีใบสมัคร = กล่องเดียวกันแต่อ่าน/เขียนที่ทะเบียนตรง (`getRegistryDocSource` · Bew 11 พ.ย. 2569) */
  const [docSource, stays] = await Promise.all([
    !canEdit
      ? null
      : (hr.application && !hr.application.erased
          ? getDriverDocSource(hr.application.id, driver.drivercode)
          : getRegistryDocSource(driver)
        ).catch((err) => {
          console.warn("[driver-profile] อ่านข้อมูลเอกสารไม่สำเร็จ —", err);
          return null;
        }),
    getStaysOfDriver(driver.drivercode).catch(() => null),
  ]);
  return { driver: canEdit ? driver : withoutDocsTab(driver), canEdit, hr, docSource, stays };
}

/** คลังคำถาม — `/recruitment/admin/questions` */
export async function loadQuestions() {
  const [questions, docSlots] = await Promise.all([listQuestions(), listDocSlots()]);
  return { questions, docSlots };
}

/** รหัสเหตุผลการลาออก — `/recruitment/admin/settings/resign-reasons` */
export async function loadResignReasons() {
  return { master: await getResignMaster() };
}

/** สถานะรถ — `/recruitment/admin/trucks` */
export async function loadTrucks() {
  return { board: await getTruckBoard() };
}
