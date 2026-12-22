"use client";

import { useMemo, useState } from "react";
import { CheckCheck, Eye } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import {
  SegmentedControl,
  SummaryBody,
  SummaryFooter,
  SummaryStat,
  SummaryStats,
} from "@/components/ui/summary-panel";
import { TablePager, usePaged } from "@/components/ui/table-pager";

import {
  LEAVE_LIMIT,
  MONTHS,
  TIERS,
  baht,
  monthState,
  summarize,
  type AwardDriver,
  type TierKey,
} from "../_lib/award";
import { MARK_LABEL, MarkDot, Medal, StandingChip } from "./art";
import { DriverCell } from "./driver-cell";

/**
 * แท็บ “สรุปทั้งปี” — จำนวนคน + เงินรางวัลต่อระดับ และผลรายคน 10 เดือน
 * · ระดับยัง “ลุ้น” อยู่ตราบที่มีเดือนรอข้อมูล · ยืนยันผลประจำปีได้เมื่อทุกเดือนเผยแพร่ครบ
 */

type Filter = "all" | TierKey | "out" | "none" | "open";

/** หน้าละ 50 คน (Bew 21 ธ.ค. 2569) */
const PAGE_SIZE = 50;

const th =
  "sticky top-0 z-10 border-b border-line-strong bg-base-200 px-2.5 py-2.5 text-left text-11-5 font-semibold whitespace-nowrap text-mut";

export function YearTab({
  drivers,
  onOpen,
  openCode,
}: {
  drivers: AwardDriver[];
  onOpen: (code: string) => void;
  openCode: string | null;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = useMemo(
    () => drivers.map((d) => ({ d, sum: summarize(d) })),
    [drivers],
  );

  const byTier = useMemo(() => {
    const c: Record<Filter, number> = {
      all: rows.length,
      gold: 0,
      silver: 0,
      bronze: 0,
      rising: 0,
      out: 0,
      none: 0,
      open: 0,
    };
    for (const { sum } of rows) {
      const s = sum.standing;
      if (s.kind === "tier") c[s.tier.key]++;
      else c[s.kind]++;
      if (s.kind !== "out" && sum.open > 0) c.open++;
    }
    return c;
  }, [rows]);

  const shown = rows.filter(({ sum: { standing: s, open } }) => {
    if (filter === "all") return true;
    if (filter === "open") return s.kind !== "out" && open > 0;
    if (filter === "out" || filter === "none") return s.kind === filter;
    return s.kind === "tier" && s.tier.key === filter;
  });
  const [paged, scrollRef] = usePaged(
    shown,
    `${filter}|${shown.length}|${shown[0]?.d.code}`,
    PAGE_SIZE,
  );
  const total = TIERS.reduce((n, t) => n + byTier[t.key] * t.amount, 0);
  const winners = TIERS.reduce((n, t) => n + byTier[t.key], 0);

  return (
    <>
      <SummaryStats className="grid-cols-2 sm:grid-cols-3 xl:grid-cols-5">
        <SummaryStat
          lead
          label="ได้รางวัล / ลุ้นรางวัล"
          value={winners}
          unit="คน"
          sub={`เงินรางวัลรวม ${baht(total)} บาท`}
          active={filter === "all"}
          onClick={() => setFilter("all")}
          className="col-span-2 sm:col-span-3 xl:col-span-1"
        />
        {TIERS.map((t) => (
          <SummaryStat
            key={t.key}
            label={`${t.label} · ${t.months} เดือน`}
            value={byTier[t.key]}
            unit="คน"
            sub={`${baht(byTier[t.key] * t.amount)} บาท · ${baht(t.amount)}/คน`}
            active={filter === t.key}
            onClick={() => setFilter(filter === t.key ? "all" : t.key)}
          />
        ))}
      </SummaryStats>

      <div className="flex flex-wrap items-center gap-3 border-t border-line px-(--sheet-px) py-2.5">
        <SegmentedControl
          label="กรองผล"
          value={
            filter === "out" || filter === "none" || filter === "open"
              ? filter
              : "all"
          }
          onChange={(v) => setFilter(v)}
          options={[
            { value: "all" as Filter, label: "ทุกคน", count: byTier.all },
            {
              value: "open" as Filter,
              label: "รอผลเดือนสุดท้าย",
              dot: "bg-st-wait-ink",
              count: byTier.open,
            },
            {
              value: "out" as Filter,
              label: "หมดสิทธิ์",
              dot: "bg-sla",
              count: byTier.out,
            },
            {
              value: "none" as Filter,
              label: "ไม่ถึงเกณฑ์",
              dot: "bg-mut",
              count: byTier.none,
            },
          ]}
        />
        <button
          type="button"
          disabled
          title={
            byTier.open
              ? `ยังรอผลเดือนสุดท้าย ${byTier.open} คน`
              : "ข้อมูลตัวอย่าง — ยังยืนยันไม่ได้"
          }
          className="btn-pri ml-auto inline-flex items-center gap-1.5 px-3.5 py-2 text-13 disabled:opacity-50"
        >
          <CheckCheck size={15} aria-hidden />
          ยืนยันผลประจำปี
        </button>
      </div>

      <SummaryBody>
        {shown.length === 0 ? (
          <EmptyState
            title="ไม่พบ พจส."
            hint="ลองเปลี่ยนตัวกรองหรือคำค้นหา"
            onClear={() => setFilter("all")}
          />
        ) : (
          <>
            {/* `relative` — หน้าซูม 80% ทำให้ Chrome นับแถวที่ล้นกล่องนี้เป็นความสูงของหน้า (เลื่อนลงไปเจอพื้นว่าง) */}
            <div ref={scrollRef} className="relative max-h-[70vh] overflow-auto">
              <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-13">
                <thead>
                  <tr>
                    <th className={`${th} pl-(--sheet-px)`}>พจส.</th>
                    <th className={th}>ม.ค. → ต.ค.</th>
                    <th className={`${th} text-center`}>ผ่าน</th>
                    <th className={`${th} text-center`}>ลา (วัน)</th>
                    <th className={`${th} text-center`}>อุบัติเหตุ</th>
                    <th className={`${th} text-center`}>หนังสือเตือน</th>
                    <th className={th}>ระดับรางวัล</th>
                    <th className={`${th} text-right`}>เงินรางวัล</th>
                    <th className={`${th} text-center`}>โบนัส</th>
                    <th className={`${th} pr-(--sheet-px) text-center`}>ดู</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.pageRows.map(({ d, sum }) => {
                    const on = openCode === d.code;
                    const s = sum.standing;
                    const paid = s.kind === "tier" && s.final ? s.tier : null;
                    const td = `border-b border-line px-2.5 py-2 align-middle ${
                      on
                        ? "bg-primary/5"
                        : s.kind === "out"
                          ? "bg-st-wait/25"
                          : "bg-base-100 group-hover:bg-base-200/60"
                    }`;
                    const bad = (x: boolean) =>
                      x ? "font-semibold text-sla" : "";
                    return (
                      <tr
                        key={d.code}
                        className="group cursor-pointer"
                        onClick={() => onOpen(d.code)}
                      >
                        <th
                          scope="row"
                          className={`${td} pl-(--sheet-px) text-left font-normal`}
                        >
                          <DriverCell d={d} on={on}>
                            {d.code} · {d.fleet} · {d.plant}
                            {d.isNew ? " · พจส.ใหม่" : ""}
                            {d.transfer ? " · ย้ายสาขา" : ""}
                          </DriverCell>
                        </th>
                        <td className={td}>
                          <span
                            role="img"
                            aria-label={`ผ่าน ${sum.passed} จาก ${MONTHS.length} เดือน`}
                            className="flex gap-1"
                          >
                            {d.months.map((m, i) => (
                              <span
                                key={i}
                                title={`${MONTHS[i].short} · ${MARK_LABEL[monthState(m)]}`}
                              >
                                <MarkDot mark={monthState(m)} size="sm" />
                              </span>
                            ))}
                          </span>
                        </td>
                        <td
                          className={`${td} text-center font-semibold tabular-nums`}
                        >
                          {sum.passed}
                        </td>
                        <td
                          className={`${td} text-center tabular-nums ${bad(d.yearly.leaveDays > LEAVE_LIMIT)}`}
                        >
                          {d.yearly.leaveDays}
                        </td>
                        <td
                          className={`${td} text-center tabular-nums ${bad(d.yearly.faultAccidents > 0)}`}
                        >
                          {d.yearly.faultAccidents}
                        </td>
                        <td
                          className={`${td} text-center tabular-nums ${bad(d.yearly.warnings > 0)}`}
                        >
                          {d.yearly.warnings}
                        </td>
                        <td className={td}>
                          <StandingChip standing={s} />
                        </td>
                        <td
                          className={`${td} text-right font-semibold tabular-nums`}
                        >
                          {paid ? baht(paid.amount) : "–"}
                        </td>
                        <td className={`${td} text-center tabular-nums`}>
                          {paid ? paid.bonus : "–"}
                        </td>
                        <td className={`${td} pr-(--sheet-px) text-center`}>
                          <button
                            type="button"
                            aria-label={`ดูรายละเอียด ${d.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpen(d.code);
                            }}
                            className="grid size-8 place-items-center rounded-full border border-line text-mut transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            <Eye size={16} aria-hidden />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePager
              paged={paged}
              unit="คน"
              className="border-t border-line"
            />
          </>
        )}
      </SummaryBody>
      <SummaryFooter className="flex flex-wrap items-center gap-x-4 gap-y-1 text-11-5 text-mut">
        <span className="flex items-center gap-1.5">
          <Medal tier="gold" size={12} /> ระดับคำนวณจากจำนวนเดือนที่ได้ 7/7
          และต้องผ่านคุณสมบัติทั้งปีทุกข้อ
        </span>
        <span>
          ลา ≤ {LEAVE_LIMIT} วัน · ไม่มีอุบัติเหตุฝ่ายผิด · ไม่มีหนังสือเตือน · ลาออก = หมดสิทธิ์
          · ย้ายสาขา = นับต่อ
        </span>
      </SummaryFooter>
    </>
  );
}
