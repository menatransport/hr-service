import { getDriverList } from "@/app/recruitment/_lib/drivers/registry";
import { stageOf, val } from "@/app/recruitment/_lib/requisitions/onboarding";
import { getDriversOnboarding } from "@/app/recruitment/_lib/requisitions/onboarding-store";

import type { AwardRosterDriver, AwardSite } from "./award";

const SITE_OF: Record<string, AwardSite> = { latkrabang: "lkb", saraburi: "sbp", bangpakong: "sbp" };

/** พจส. + พจส.สแปร์ (ไม่มีประเภท = นับด้วย) — พจร./สนง ไม่อยู่ในโครงการ */
const OWNER_KEYS = new Set(["1", "4", null]);

/**
 * รายชื่อผู้มีสิทธิ์ลุ้นรางวัล = ทะเบียน พจส. ที่ **ปฏิบัติงานอยู่ + รับรถแล้ว** (Bew 21 ธ.ค. 2569)
 *
 * กติกาเดียวกับ `mainStatus` = `working` ของ API ทะเบียน (`mainStatusOf()` ใน `drivers/api.ts`):
 * มีคำขอสรรหา → ขั้นต้องไม่ใช่ฝึกงาน/รอฝึก · ไม่มี (นำเข้า Excel) → สถานะ ATMS ล่าสุดไม่ใช่ `ฝ`
 * · `startISO` = วันรับรถ (KA บันทึก) ก่อน แล้วค่อยวันเริ่มงาน — เดือนก่อนหน้านั้นไม่นับ
 * · คำขอสรรหาอ่านไม่ได้ → ใช้สถานะ ATMS อย่างเดียว ไม่ล้มทั้งหน้า
 */
export async function getAwardRoster(): Promise<AwardRosterDriver[]> {
  const { drivers } = await getDriverList();
  const rows = drivers.filter((d) => d.siteKey && SITE_OF[d.siteKey] && OWNER_KEYS.has(d.ownerTypeKey));
  const onboarding = await getDriversOnboarding(rows.map((d) => d.drivercode)).catch(() => new Map());

  const out: AwardRosterDriver[] = [];
  for (const d of rows) {
    const ob = onboarding.get(d.drivercode) ?? null;
    if (ob) {
      const stage = stageOf(ob);
      if (stage === "training" || stage === "recruiting") continue;
    } else if (d.work?.latestStatus === "ฝ") continue;

    out.push({
      code: d.drivercode,
      name: d.nickname ? `${d.name} (${d.nickname})` : d.name,
      photoUrl: d.photoUrl,
      site: SITE_OF[d.siteKey!],
      branch: d.siteLabel || d.branch,
      fleet: d.customer || d.vehicle?.fleet || "",
      plant: d.plant || d.vehicle?.plant || "",
      position: d.position,
      plate: (d.siteKey === "latkrabang" ? d.vehicle?.code : d.vehicle?.plateNo) || d.vehicleRef,
      startISO: (ob && val(ob.onboarding, "handover", "handoverOn")) || d.startDateISO,
    });
  }
  return out.sort((a, b) => a.code.localeCompare(b.code));
}
