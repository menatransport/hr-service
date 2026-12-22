"use client";

import { SegmentedControl } from "@/components/ui/summary-panel";

import { KPIS, QUALIFICATIONS, SITES, TIERS, baht, type AwardSite } from "../_lib/award";
import { Medal } from "./art";

/** แท็บ “เกณฑ์ KPI” — อ่านอย่างเดียว · ตัวเลขเดียวกับหน้าเงื่อนไขรางวัลในแอป MENA GO */
export function CriteriaTab({ site, onSite }: { site: AwardSite; onSite: (s: AwardSite) => void }) {
  return (
    <div className="grid gap-6 border-t border-line px-(--sheet-px) py-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-15 font-semibold">KPI รายเดือน 7 ข้อ · ข้อละ 1 คะแนน</h2>
          <SegmentedControl
            label="สาขา"
            value={site}
            onChange={onSite}
            options={SITES.map((s) => ({ value: s.id, label: s.label }))}
          />
        </div>
        <ol className="flex flex-col divide-y divide-line rounded-box border border-line">
          {KPIS.map((k) => (
            <li key={k.no} className="flex items-start gap-3 px-3.5 py-2.5">
              <span className="grid size-7 flex-none place-items-center rounded-full bg-primary/10 text-12 font-bold text-primary">
                {k.no}
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-snug">
                <span className="text-13-5 font-medium">{k.title}</span>
                <span className="text-12 text-mut">{k.detail}</span>
              </span>
              <span className="flex flex-none flex-col items-end text-right leading-snug">
                <span className={`text-12 font-medium ${k.source.auto ? "text-primary" : ""}`}>
                  {k.source[site]}
                  {k.source.auto ? " · อัตโนมัติ" : ""}
                </span>
                <span className="text-11-5 text-mut">ส่งภายในวันที่ {k.dueDay} เดือนถัดไป</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="text-12 text-mut">เดือนที่ได้ครบ 7/7 นับเป็น 1 เดือน · รอบประเมิน 1 ม.ค. – 31 ต.ค. (10 เดือน)</p>
      </section>

      <div className="flex min-w-0 flex-col gap-6">
        <section className="flex flex-col gap-3">
          <h2 className="text-15 font-semibold">ระดับรางวัล</h2>
          <ul className="grid grid-cols-2 gap-2">
            {TIERS.map((t) => (
              <li key={t.key} className="flex items-center gap-3 rounded-box border border-line px-3 py-2.5">
                <Medal tier={t.key} size={30} />
                <span className="flex min-w-0 flex-col leading-snug">
                  <span className="text-13-5 font-semibold">{t.label}</span>
                  <span className="text-12 text-mut">
                    ผ่าน {t.months} เดือน{t.newOnly ? " · พจส.ใหม่" : ""}
                  </span>
                  <span className="text-12 font-medium tabular-nums">
                    {baht(t.amount)} บาท · โบนัส {t.bonus}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-15 font-semibold">คุณสมบัติทั้งปี</h2>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-13 marker:text-mut">
            {QUALIFICATIONS.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
