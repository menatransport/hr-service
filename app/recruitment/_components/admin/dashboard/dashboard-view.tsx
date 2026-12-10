"use client";

import { useState } from "react";

import "@/components/dashboard/dashboard.css";
import { DashTabs } from "@/components/dashboard/card";
import type { MpBoard } from "@/app/recruitment/_lib/dashboard/manpower-daily-shared";
import type { ToBoard } from "@/app/recruitment/_lib/dashboard/turnover-shared";

import { ManpowerDailySection } from "./manpower-daily-section";
import { TurnoverReportSection } from "./turnover-report-section";

/**
 * แดชบอร์ด พนักงานจัดส่ง — หน้ากราฟ **โทนของตัวเอง ไม่ใช้ธีมระบบ** (`.dash` ใน `dashboard.css`)
 *
 * โครง: แท็บหมวด → เนื้อหมวด (ไม่มีหัวหน้า — เอาออก 10 ธ.ค. 2569)
 * · แท็บที่เปิดจดลง `?tab=` ด้วย `replaceState` (Manpower = ไม่มี param) ส่งลิงก์ต่อหรือรีโหลดแล้วยังอยู่แท็บเดิม
 * · **เพิ่มหมวดใหม่** = เพิ่มรายการใน `DASH_SECTIONS` + คอมโพเนนต์หมวดในโฟลเดอร์นี้
 *   (ใช้ `DashCard`/`StatTile`/`ChartFrame` จาก `components/dashboard/`) · ข้อมูลของหมวดเพิ่มที่ `page.tsx`
 * · Manpower = รายงาน Manpower พจส. รายวัน/สัปดาห์/เดือน แทนชีต “[HR] Manpower Daily Report” (15 พ.ย. 2569)
 * · TurnOver = รายงานสรุปปี แทนชีต SUMMARY ของ `Turnover_Data_Final` (10 ธ.ค. 2569 · แท็บวิเคราะห์สาเหตุเอาออกแล้ว)
 */

const DASH_SECTIONS = [
  { id: "manpower", label: "Manpower" },
  { id: "turnover", label: "TurnOver" },
] as const;
export type SectionId = (typeof DASH_SECTIONS)[number]["id"];

export function DashboardView({
  manpower,
  canEditTargets,
  turnover,
  initial = "manpower",
}: {
  manpower: MpBoard;
  canEditTargets: boolean;
  turnover: ToBoard;
  initial?: SectionId;
}) {
  const [section, setSection] = useState<SectionId>(initial);

  function change(next: SectionId) {
    setSection(next);
    const url = new URL(window.location.href);
    if (next === "manpower") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <div className="dash -m-(--sheet-px) min-h-full rounded-[inherit] px-4 py-5 sm:px-6 lg:px-8 lg:py-7 animate-rise">
      <div className="mb-5">
        <DashTabs tabs={[...DASH_SECTIONS]} value={section} onChange={change} />
      </div>

      {section === "manpower" ? <ManpowerDailySection board={manpower} canEditTargets={canEditTargets} /> : null}
      {section === "turnover" ? <TurnoverReportSection board={turnover} /> : null}
    </div>
  );
}
