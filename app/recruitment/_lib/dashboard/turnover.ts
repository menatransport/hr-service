import { getAllDriverListRows, todayInBangkok } from "@/app/recruitment/_lib/drivers/registry";
import { getResignMaster } from "@/app/recruitment/_lib/resign-reasons/store";
import type { DriverListRecord } from "@/app/recruitment/_lib/drivers/types";
import type { RecruitSite } from "@/app/recruitment/_lib/sites";

import { groupOfPosition } from "./manpower-daily-shared";
import { buildTurnoverReport } from "./turnover-report";
import { TURNOVER_FILE_DATA } from "./turnover-report-data";
import type { ToBoard, ToGroup, TrFilterDriver } from "./turnover-shared";

/**
 * ข้อมูลแท็บ TurnOver — **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 *
 * อ่านทะเบียนทั้งหมดครั้งเดียว (ปัจจุบัน + พ้นสภาพ = ฐานพนักงานรายเดือน) → รายงานสรุปปี (`turnover-report.ts`)
 * · ส่งรายคนแบบย่อ (`reportInput`) ไปให้หน้ากรองแล้วคิดใหม่ · ไม่อ่าน Exit Interview แล้ว (แท็บวิเคราะห์สาเหตุเอาออก 10 ธ.ค. 2569)
 */

/** กลุ่มงานของชีต — ตำแหน่งก่อน · Trailer แยกตู้/ปูนผง (SCCC) · Spare/ไม่รู้ตำแหน่ง ใช้ลูกค้า `… MS` / Mixer L */
function groupOf(d: DriverListRecord): ToGroup {
  const g = groupOfPosition(d.position);
  if (g === "Trailer") return /ปูน/.test(d.position) || /^sccc/i.test(d.customer.trim()) ? "Trailer ปูนผง" : "Trailer ตู้";
  if (g === "Mixer L" || g === "Mixer S" || g === "Cold Chain" || g === "Feed mill") return g;
  if (/\sMS$/i.test(d.customer)) return "Mixer S";
  return /spare|senior|mixer/i.test(`${d.position} ${d.customer}`) || !d.position ? "Mixer L" : "อื่น ๆ";
}

/** สาขาสองชุดเดียวกับแท็บ Manpower — ไม่รู้สาขา: งานโม่ = ลาดกระบัง · อื่น ๆ = สระบุรี+บางปะกง */
function siteOf(d: DriverListRecord, group: ToGroup): RecruitSite {
  if (d.siteKey === "latkrabang") return "latkrabang";
  if (d.siteKey === "saraburi" || d.siteKey === "bangpakong") return "saraburi-bangpakong";
  return group === "Mixer L" || group === "Mixer S" ? "latkrabang" : "saraburi-bangpakong";
}

/** `year` = ปี ค.ศ. ที่เปิด (จาก `?year=` ผ่าน `trYearOf`) · ไม่ส่ง = ปีของวันนี้ */
export async function getTurnoverBoard(year?: number): Promise<ToBoard> {
  const [all, master] = await Promise.all([getAllDriverListRows(), getResignMaster()]);
  const byCode = new Map(master.reasons.map((r) => [r.code, r]));
  const today = todayInBangkok();
  const categories = master.categories.map((c) => ({ prefix: c.prefix, label: c.label }));

  /* รายงานสรุปปี: ทุกคน (ฐานพนักงานรายเดือน) · ส่งไปหน้าด้วยเพื่อกรองฝั่ง client */
  const drivers: TrFilterDriver[] = all.map((d) => {
    const r = d.active ? null : d.resignation;
    const group = groupOf(d);
    return {
      group,
      startDateISO: d.startDateISO,
      exit: r
        ? {
            dateISO: r.dateISO,
            kind: r.kind,
            exitType: r.exitType || byCode.get(r.reasonCode)?.exitType || "",
            category: /^[A-Z]+/.exec(r.reasonCode)?.[0] ?? "",
          }
        : null,
      site: siteOf(d, group),
      customer: d.customer.trim(),
    };
  });
  const report = buildTurnoverReport(drivers, today, TURNOVER_FILE_DATA, categories, year);

  return {
    report,
    reportInput: { drivers, today, file: TURNOVER_FILE_DATA },
    categories,
    readAt: new Date().toISOString(),
  };
}
