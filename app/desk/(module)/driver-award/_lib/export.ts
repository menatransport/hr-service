import type { XlsxExport } from "@/lib/xlsx-table";

import { MARK_LABEL } from "../_components/art";
import { KPIS, MONTHS, monthState, securedSummary, summarize, type Standing, type AwardDriver } from "./award";

/** คอลัมน์ Excel ของหน้ารางวัล พจส. — ผลรายเดือน · สรุปทั้งปี */

export function monthExport(drivers: AwardDriver[], m: number, site: string): XlsxExport<AwardDriver> {
  return {
    title: `รางวัล พจส. · ผล ${MONTHS[m].full} · ${site}`,
    sheet: `ผล ${MONTHS[m].short}`,
    rows: drivers,
    columns: [
      { header: "รหัส", width: 10, kind: "code", value: (d) => d.code },
      { header: "ชื่อ-สกุล", width: 24, value: (d) => d.name },
      { header: "สาขา", width: 12, value: (d) => d.branch },
      { header: "ลูกค้า", width: 14, value: (d) => d.fleet },
      { header: "แพล้นท์", width: 14, value: (d) => d.plant },
      { header: "ตำแหน่ง", width: 10, value: (d) => d.position },
      { header: "ทะเบียนรถ", width: 14, value: (d) => d.plate },
      ...KPIS.map((k, i) => ({
        header: `${k.no}. ${k.short}`,
        width: 10,
        kind: "status" as const,
        value: (d: AwardDriver) => {
          const x = d.months[m]?.k[i];
          return x ? MARK_LABEL[x] : "–";
        },
        tone: (d: AwardDriver) => {
          const x = d.months[m]?.k[i];
          return x === "fail" ? "alert" : x === "pending" ? "warn" : null;
        },
      })),
      { header: "ผลเดือนนี้", width: 12, value: (d) => MARK_LABEL[monthState(d.months[m])] },
      {
        header: "เหตุผลที่ไม่ผ่าน",
        width: 36,
        value: (d) =>
          Object.entries(d.months[m]?.notes ?? {})
            .map(([i, t]) => `ข้อ ${Number(i) + 1}: ${t}`)
            .join(" · "),
      },
      { header: "เดือนที่ผ่านสะสม", width: 14, kind: "int", value: (d) => summarize(d, m).passed },
    ],
  };
}

export function yearExport(drivers: AwardDriver[], site: string, secured = false): XlsxExport<AwardDriver> {
  /* secured = ระดับที่ได้แล้วจากเดือนที่ผ่านจริง ตรงกับที่ตารางแสดง */
  const standing = (d: AwardDriver) => ((secured && securedSummary(d)) || summarize(d)).standing;
  return {
    title: `รางวัล พจส. · สรุปทั้งปี · ${site}`,
    sheet: "สรุปทั้งปี",
    rows: drivers,
    columns: [
      { header: "รหัส", width: 10, kind: "code", value: (d) => d.code },
      { header: "ชื่อ-สกุล", width: 24, value: (d) => d.name },
      { header: "สาขา", width: 12, value: (d) => d.branch },
      { header: "ลูกค้า", width: 14, value: (d) => d.fleet },
      { header: "แพล้นท์", width: 14, value: (d) => d.plant },
      { header: "ตำแหน่ง", width: 10, value: (d) => d.position },
      { header: "พจส.ใหม่", width: 9, value: (d) => (d.isNew ? "ใช่" : "") },
      ...MONTHS.map((mo, i) => ({
        header: mo.short,
        width: 7,
        kind: "status" as const,
        value: (d: AwardDriver) => MARK_LABEL[monthState(d.months[i])],
      })),
      { header: "เดือนที่ผ่าน", width: 11, kind: "int", value: (d) => summarize(d).passed },
      { header: "ลา (วัน)", width: 9, kind: "int", value: (d) => d.yearly.leaveDays },
      { header: "อุบัติเหตุฝ่ายผิด", width: 13, kind: "int", value: (d) => d.yearly.faultAccidents },
      { header: "หนังสือเตือน", width: 11, kind: "int", value: (d) => d.yearly.warnings },
      { header: "ระดับรางวัล", width: 22, value: (d) => standingText(standing(d)) },
      {
        header: "เงินรางวัล (บาท)",
        width: 14,
        kind: "int",
        value: (d) => {
          const s = standing(d);
          return s.kind === "tier" && s.final ? s.tier.amount : null;
        },
      },
      {
        header: "สิทธิ์โบนัส",
        width: 10,
        kind: "decimal",
        value: (d) => {
          const s = standing(d);
          return s.kind === "tier" && s.final ? s.tier.bonus : null;
        },
      },
    ],
  };
}

function standingText(s: Standing): string {
  if (s.kind === "out") return `หมดสิทธิ์ · ${s.reason}`;
  if (s.kind === "none") return "ไม่ถึงเกณฑ์";
  return s.final ? s.tier.label : `ลุ้น${s.tier.label} (รอผล)`;
}
