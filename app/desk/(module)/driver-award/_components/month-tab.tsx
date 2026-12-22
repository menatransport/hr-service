"use client";

import { useMemo, useState } from "react";
import { Eye } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import {
  SummaryBody,
  SummaryStat,
  SummaryStats,
} from "@/components/ui/summary-panel";
import { TablePager, usePaged } from "@/components/ui/table-pager";

import {
  KPIS,
  MONTHS,
  monthState,
  summarize,
  type AwardDriver,
  type MonthState,
} from "../_lib/award";
import { MARK_LABEL, MarkDot, StandingChip } from "./art";
import { DriverCell } from "./driver-cell";

/**
 * แท็บ “ผลรายเดือน” — ตัวเลขสรุป + ตารางผล 7 ข้อรายคนของเดือนนั้น
 */

type Filter = "all" | Exclude<MonthState, "none">;

/** หน้าละ 50 คน (Bew 21 ธ.ค. 2569) */
const PAGE_SIZE = 50;

const th =
  "sticky top-0 z-10 border-b border-line-strong bg-base-200 px-2 py-2 text-left text-11-5 font-semibold whitespace-nowrap text-mut";

export function MonthTab({
  drivers,
  month,
  onOpen,
  openCode,
}: {
  /** หลังกรองสาขาย่อย/ค้นหา */
  drivers: AwardDriver[];
  month: number;
  onOpen: (code: string) => void;
  openCode: string | null;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const mo = MONTHS[month];

  const active = useMemo(
    () => drivers.filter((d) => d.months[month]),
    [drivers, month],
  );
  const counts = useMemo(() => {
    const c = { pass: 0, fail: 0, pending: 0 };
    for (const d of active) {
      const s = monthState(d.months[month]);
      if (s !== "none") c[s]++;
    }
    return c;
  }, [active, month]);
  const rows =
    filter === "all"
      ? active
      : active.filter((d) => monthState(d.months[month]) === filter);
  const [paged, scrollRef] = usePaged(
    rows,
    `${filter}|${rows.length}|${rows[0]?.code}`,
    PAGE_SIZE,
  );

  return (
    <>
      <SummaryStats className="grid-cols-2 sm:grid-cols-4">
        <SummaryStat
          lead
          label={`พจส. ที่มีผล ${mo.short}`}
          value={active.length}
          unit="คน"
          active={filter === "all"}
          onClick={() => setFilter("all")}
        />
        <SummaryStat
          label="ผ่าน 7/7"
          value={counts.pass}
          unit="คน"
          dot="bg-primary"
          tone="primary"
          share={active.length ? counts.pass / active.length : 0}
          active={filter === "pass"}
          onClick={() => setFilter(filter === "pass" ? "all" : "pass")}
        />
        <SummaryStat
          label="ไม่ผ่าน"
          value={counts.fail}
          unit="คน"
          dot="bg-sla"
          tone="sla"
          share={active.length ? counts.fail / active.length : 0}
          active={filter === "fail"}
          onClick={() => setFilter(filter === "fail" ? "all" : "fail")}
        />
        <SummaryStat
          label="รอข้อมูล"
          value={counts.pending}
          unit="คน"
          dot="bg-st-wait-ink"
          tone="ink"
          share={active.length ? counts.pending / active.length : 0}
          active={filter === "pending"}
          onClick={() => setFilter(filter === "pending" ? "all" : "pending")}
        />
      </SummaryStats>

      <SummaryBody className="border-t-0">
        {rows.length === 0 ? (
          <EmptyState
            title="ไม่พบ พจส."
            hint="ลองเปลี่ยนตัวกรองหรือคำค้นหา"
            onClear={filter !== "all" ? () => setFilter("all") : undefined}
          />
        ) : (
          <>
            {/* `relative` — หน้าซูม 80% ทำให้ Chrome นับแถวที่ล้นกล่องนี้เป็นความสูงของหน้า (เลื่อนลงไปเจอพื้นว่าง) */}
            <div ref={scrollRef} className="relative max-h-[70vh] overflow-auto">
              <table className="w-full min-w-[960px] border-separate border-spacing-0 text-13">
                <thead>
                  <tr>
                    <th className={`${th} pl-(--sheet-px)`}>พจส.</th>
                    {KPIS.map((k) => (
                      <th
                        key={k.no}
                        className={`${th} text-center`}
                        title={k.title}
                      >
                        <span className="block text-12 text-ink">{k.no}</span>
                        {k.short}
                      </th>
                    ))}
                    <th className={`${th} text-center`}>เดือนนี้</th>
                    <th className={`${th} text-center`}>ผ่านสะสม</th>
                    <th className={th}>ลุ้นได้สูงสุด</th>
                    <th className={`${th} pr-(--sheet-px) text-center`}>ดู</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.pageRows.map((d) => {
                    const m = d.months[month]!;
                    const s = monthState(m);
                    const sum = summarize(d, month);
                    const on = openCode === d.code;
                    const td = `border-b border-line px-2 py-2 align-middle ${on ? "bg-primary/5" : "bg-base-100 group-hover:bg-base-200/60"}`;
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
                            {d.branch !== "ลาดกระบัง" ? ` · ${d.branch}` : ""}
                            {d.isNew ? " · พจส.ใหม่" : ""}
                          </DriverCell>
                        </th>
                        {m.k.map((x, i) => (
                          <td
                            key={i}
                            className={`${td} text-center`}
                            title={
                              m.notes?.[i] ??
                              `${KPIS[i].title} · ${MARK_LABEL[x]}`
                            }
                          >
                            <span className="sr-only">
                              ข้อ {i + 1} {MARK_LABEL[x]}
                            </span>
                            <MarkDot mark={x} />
                          </td>
                        ))}
                        <td
                          className={`${td} text-center font-semibold tabular-nums ${s === "pass" ? "text-primary" : s === "fail" ? "text-sla" : "text-st-wait-ink"}`}
                        >
                          {s === "pending"
                            ? "รอ"
                            : `${m.k.filter((x) => x === "pass").length}/7`}
                        </td>
                        <td className={`${td} text-center tabular-nums`}>
                          {sum.passed}/{month + 1}
                        </td>
                        <td className={td}>
                          <StandingChip standing={sum.standing} />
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
    </>
  );
}
