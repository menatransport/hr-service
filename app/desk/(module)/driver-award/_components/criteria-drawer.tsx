"use client";

import { useState } from "react";

import { Drawer, DrawerSection } from "@/components/ui/drawer";
import { SegmentedControl } from "@/components/ui/summary-panel";

import { KPIS, SITES, TIERS, baht, qualifications, type AwardSite } from "../_lib/award";
import { TierDot } from "./art";
import s from "./award.module.css";

/** แผงเกณฑ์ — อ่านอย่างเดียว · ตัวเลขเดียวกับหน้าเงื่อนไขรางวัลในแอป MENA GO · สลับสาขาในนี้ไม่กระทบตาราง */
export function CriteriaDrawer({ initialSite, year, onClose }: { initialSite: AwardSite; year: number; onClose: () => void }) {
  const [site, setSite] = useState(initialSite);
  return (
    <Drawer
      className={`${s.aw} ${s.panel}`}
      eyebrow="รางวัล พจส."
      title={`เกณฑ์รางวัล พจส. ${year}`}
      sub="เดือนที่ได้ครบ 7/7 นับเป็น 1 เดือน · รอบประเมิน 1 ม.ค. – 31 ต.ค. (10 เดือน)"
      onClose={onClose}
    >
      <DrawerSection title="ระดับรางวัล">
        <ul className="divide-y divide-line">
          {TIERS.map((t) => (
            <li key={t.key} className="flex items-center gap-2.5 py-2.5 text-13-5">
              <TierDot tier={t.key} />
              <span className="flex-1 leading-normal">
                <b className="block font-semibold">{t.label}</b>
                <span className="text-12 text-mut">ผ่าน {t.months} เดือน{t.newOnly ? " · เฉพาะ พจส.ใหม่" : ""}</span>
              </span>
              <span className="text-right leading-normal tabular-nums">
                <b className="block font-semibold">{baht(t.amount)} บาท</b>
                <span className="text-12 text-mut">โบนัส {t.bonus}</span>
              </span>
            </li>
          ))}
        </ul>
      </DrawerSection>
      <DrawerSection title="KPI รายเดือน 7 ข้อ">
        <SegmentedControl
          label="สาขา"
          value={site}
          onChange={setSite}
          className="self-start"
          options={SITES.map((x) => ({ value: x.id, label: x.label }))}
        />
        <ol className="divide-y divide-line">
          {KPIS.map((k) => (
            <li key={k.no} className="flex gap-3 py-2.5 leading-normal">
              <span className="w-4 flex-none text-13-5 font-semibold text-primary tabular-nums">{k.no}</span>
              <div className="min-w-0 flex-1">
                <span className="block text-13-5 font-semibold">{k.title}</span>
                <ul className="my-1 flex list-disc flex-col gap-0.5 pl-4 text-13 marker:text-mut">
                  {k.subs.map((x) => <li key={x}>{x}</li>)}
                </ul>
                <span className="block text-12 text-mut">
                  ข้อมูลจาก {k.source[site]}{k.source.auto ? " (อัตโนมัติ)" : ""} · ส่งภายในวันที่ {k.dueDay} เดือนถัดไป
                </span>
              </div>
            </li>
          ))}
        </ol>
      </DrawerSection>
      <DrawerSection title="คุณสมบัติทั้งปี">
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-13 leading-relaxed marker:text-mut">
          {qualifications(year).map((q) => <li key={q}>{q}</li>)}
        </ol>
      </DrawerSection>
    </Drawer>
  );
}
