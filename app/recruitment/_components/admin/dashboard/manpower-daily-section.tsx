"use client";

import { Fragment, createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { BarChart3, ChevronRight, ChevronsDownUp, ChevronsUpDown, Maximize2, MessageSquareText, RotateCcw, Settings2, Table2, UserRound } from "lucide-react";

import { DashMultiFilter } from "@/components/dashboard/card";
import { ModalShell } from "@/components/ui/modal-shell";
import { XlsxExportButton } from "@/components/ui/xlsx-export-button";
import type { XlsxColumn } from "@/lib/xlsx-table";
import {
  MP_GROUPS,
  MP_SCOPES,
  actualOf,
  fmtNum,
  groupRows,
  pctText,
  recruitOf,
  signed,
  sumCounts,
  thDate,
  trendSeries,
  type MpBoard,
  type MpCounts,
  type MpDayPoint,
  type MpPeriod,
  type MpRow,
  type MpScope,
  type MpTarget,
} from "@/app/recruitment/_lib/dashboard/manpower-daily-shared";

import {
  BigCtx,
  FillByGroupChart,
  GapParetoChart,
  MovementChart,
  PipelineChart,
  SiteCompare,
  TrendChart,
  cumulative,
  customerGaps,
  groupStats,
  pipelineStages,
  siteStats,
  type TrendMetric,
  weekAgo,
} from "./manpower-charts";
import { ManpowerLineDialog } from "./manpower-line-dialog";
import { ManpowerTargetsDialog } from "./manpower-targets-dialog";
import { Seg } from "./turnover-report-section";

/**
 * หมวด Manpower รายวัน — แทนชีต “📊 Manpower” (นิยามตัวเลข: `manpower-daily-shared.ts`)
 *
 * **แดชบอร์ดหน้าเดียว (Bew 10 ธ.ค. 2569)** — โครงเดียวกับ TurnOver แต่โทนเขียวป่า (`--mp-*` ใน `dashboard.css`)
 * · หัวรายงาน (ตัวกรอง สาขา · กลุ่มงาน · ลูกค้า · สถานะคน + ตั้งเป้า · LINE · Excel · กราฟ|ตาราง ทั้งหน้า)
 * · แถบ KPI แถวเดียว 3 กลุ่ม: กำลังคน · ยังขาด/ท่อ · ความเคลื่อนไหว
 * · ช่องใน grid 4 คอลัมน์ — แต่ละช่องตอบหนึ่งคำถาม (กราฟ: `manpower-charts.tsx`) สลับ กราฟ | ตาราง ได้ทีละช่อง
 *   1.1 กลุ่มไหนขาด · 1.2 แนวโน้ม · 1.3 สาขา · 2.1 ลูกค้าไหนขาด (Pareto, กดแท่ง = กรอง) · 2.2 ท่อสรรหา · 3.1 เข้า–ออกเดือนนี้
 *   4.1 ตาราง กลุ่มงาน → ลูกค้า → แพล้นท์ เต็มแถว (เลื่อนในช่อง)
 * · โฟกัส (ปุ่มขยาย / กดชื่อช่อง) → `ModalShell` กราฟสูง (`BigCtx`) สลับ กราฟ | ตาราง ในกล่องได้
 * · ข้อความ LINE / ตั้งเป้า ใช้แค่สาขา (เลือกสาขาเดียว = สาขานั้น) · แนวโน้มตามตัวกรอง สาขา/กลุ่มงาน/ลูกค้า (สถานะคนไม่มีผล)
 */

type Row = MpCounts & { recruit: number };
type View = "chart" | "table";
type Tone = "force" | "gap" | "move" | "head";
const TONE: Record<Tone, string> = {
  force: "var(--mp-force)",
  gap: "var(--mp-gap)",
  move: "var(--mp-move)",
  head: "var(--mp-head)",
};

/** มุมมองทั้งหน้า · `stamp` เปลี่ยนทุกครั้งที่กดทั้งหน้า — ช่องที่สลับเองไว้กลับมาตามทั้งหน้า */
const ViewCtx = createContext<{ view: View; stamp: number }>({ view: "chart", stamp: 0 });
/** true = อยู่ในกล่องโฟกัส (ตารางไม่จำกัดความสูง) */
const InModalCtx = createContext(false);

const VIEW_OPTS = [
  { value: "chart", label: "กราฟ", icon: BarChart3 },
  { value: "table", label: "ตาราง", icon: Table2 },
] as const;
const PERIOD_OPTS = [
  { value: "day", label: "วัน" },
  { value: "week", label: "สัปดาห์" },
  { value: "month", label: "เดือน" },
] as const;
const METRIC_OPTS = [
  { value: "people", label: "คน" },
  { value: "pct", label: "%" },
] as const;

/** สถานะคน — กรองเหลือแพล้นท์ที่มีคนในสถานะที่เลือกอย่างน้อยหนึ่งสถานะ (> 0) */
type StatusKey = "active" | "ojt" | "vacant" | "open" | "waiting";
const STATUS_OPTIONS: { value: StatusKey; label: string }[] = [
  { value: "active", label: "ปฏิบัติงาน (Active)" },
  { value: "ojt", label: "ฝึกงาน (OJT)" },
  { value: "vacant", label: "อัตราว่าง (Vacant HC)" },
  { value: "open", label: "รอสรรหา (Open)" },
  { value: "waiting", label: "รอฝึกงาน (Waiting)" },
];

/**
 * ยอดรายวันตามตัวกรอง — snapshot ของระบบชนะประวัติชีตในวันเดียวกัน
 * · ประวัติชีตเป็นระดับบริษัท → ใช้เฉพาะตอนไม่กรอง สาขา/กลุ่มงาน/ลูกค้า
 */
function trendPoints(board: MpBoard, sites: readonly string[], groups: readonly string[], customers: readonly string[]): MpDayPoint[] {
  const pick = (sel: readonly string[], v: string) => sel.length === 0 || sel.includes(v);
  const filtered = sites.length > 0 || groups.length > 0 || customers.length > 0;
  const byDate = new Map<string, MpDayPoint>();
  if (!filtered) for (const h of board.history) byDate.set(h.date, h);
  for (const s of board.snapshots) {
    const rows = s.rows.filter((r) => pick(sites, r.site) && pick(groups, r.group) && pick(customers, r.customer));
    if (!rows.length) continue;
    byDate.set(s.date, {
      date: s.date,
      active: rows.reduce((n, r) => n + r.active, 0),
      ojt: rows.reduce((n, r) => n + r.ojt, 0),
      vacant: rows.reduce((n, r) => n + r.vacant, 0),
      source: "snapshot",
    });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function ManpowerDailySection({ board: initial, canEditTargets }: { board: MpBoard; canEditTargets: boolean }) {
  const [board, setBoard] = useState(initial);
  const [view, setView] = useState<{ view: View; stamp: number }>({ view: "chart", stamp: 0 });
  const [sites, setSites] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [customers, setCustomers] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [period, setPeriod] = useState<MpPeriod>("day");
  const [metric, setMetric] = useState<TrendMetric>("people");
  /* ข้อความ LINE / ตั้งเป้า ทำงานทีละสาขา: เลือกสาขาเดียว = สาขานั้น · อื่น ๆ = ทั้งหมด */
  const scope: MpScope = sites.length === 1 ? (sites[0] as MpScope) : "all";
  const [dialog, setDialog] = useState<"line" | "targets" | null>(null);

  /* ตัวกรองไล่ชั้น สาขา → กลุ่มงาน → ลูกค้า → สถานะคน · ไม่เลือก = ทั้งหมด · ตัวเลือกของชั้นถัดไปมาจากผลของชั้นก่อน */
  const f = useMemo(() => {
    const pick = (sel: readonly string[], v: string) => sel.length === 0 || sel.includes(v);
    const people = (rs: readonly MpRow[]) => `${fmtNum(recruitOf(sumCounts(rs)))} คน`;
    const siteRows = board.rows.filter((r) => pick(sites, r.site));
    const groupOpts = MP_GROUPS.filter((g) => siteRows.some((r) => r.group === g));
    const g = groups.filter((x) => (groupOpts as readonly string[]).includes(x));
    const groupRowsF = siteRows.filter((r) => pick(g, r.group));
    const custOpts = [...new Set(groupRowsF.map((r) => r.customer))].sort((a, b) => a.localeCompare(b, "th"));
    const c = customers.filter((x) => custOpts.includes(x));
    const custRows = groupRowsF.filter((r) => pick(c, r.customer));
    const st = statuses as StatusKey[];
    const rows = st.length ? custRows.filter((r) => st.some((k) => r[k] > 0)) : custRows;
    const statusTotals = sumCounts(custRows);
    return {
      groups: g,
      customers: c,
      rows,
      siteOptions: MP_SCOPES.filter((o) => o.value !== "all").map((o) => ({ ...o, hint: people(board.rows.filter((r) => r.site === o.value)) })),
      groupOptions: groupOpts.map((x) => ({ value: x, label: x, hint: people(siteRows.filter((r) => r.group === x)) })),
      customerOptions: custOpts.map((x) => ({ value: x, label: x, hint: people(groupRowsF.filter((r) => r.customer === x)) })),
      statusOptions: STATUS_OPTIONS.map((o) => ({ ...o, hint: `${fmtNum(statusTotals[o.value])} คน` })),
    };
  }, [board.rows, sites, groups, customers, statuses]);

  const rows = f.rows;
  const fleets = useMemo(() => groupRows(rows, board.targets), [rows, board.targets]);
  const t = useMemo(() => sumCounts(rows), [rows]);
  const recruit = recruitOf(t);
  const truck = fleets.reduce((n, x) => n + x.targetTruck, 0);
  const narrowed = f.groups.length > 0 || f.customers.length > 0 || statuses.length > 0;
  /* นัดสัมภาษณ์ที่ยังไม่ผูกอัตรา ไม่มีกลุ่มงาน/ลูกค้า → นับเฉพาะตอนกรองแค่สาขา */
  const unassigned = narrowed
    ? 0
    : scope === "all"
      ? board.interviewUnassigned.latkrabang + board.interviewUnassigned["saraburi-bangpakong"]
      : board.interviewUnassigned[scope];
  const interview = t.interview + unassigned;

  const gs = useMemo(() => groupStats(rows), [rows]);
  const ss = useMemo(() => siteStats(rows), [rows]);
  const gaps = useMemo(() => customerGaps(rows), [rows]);
  const trendFiltered = sites.length > 0 || f.groups.length > 0 || f.customers.length > 0;
  const days = useMemo(() => trendPoints(board, sites, f.groups, f.customers), [board, sites, f.groups, f.customers]);
  const series = useMemo(() => trendSeries(days, period), [days, period]);
  /* % เต็มเป้า เทียบจุดล่าสุดที่ห่าง ≥ 7 วัน (รายวันเสมอ ไม่ขึ้นกับงวดที่เลือก) */
  const week = useMemo(() => {
    const d = trendSeries(days, "day");
    const last = d[d.length - 1];
    const base = last ? weekAgo(d, last.key) : undefined;
    return last && base && last.fullPct != null && base.fullPct != null ? { diff: last.fullPct - base.fullPct, since: base.label } : null;
  }, [days]);

  const labelOf = (opts: { value: string; label: string }[], vs: readonly string[]) => vs.map((v) => opts.find((o) => o.value === v)?.label ?? v).join(", ");
  const activeFilters = [
    sites.length ? `สาขา: ${labelOf(f.siteOptions, sites)}` : "",
    f.groups.length ? `กลุ่มงาน: ${f.groups.join(", ")}` : "",
    f.customers.length ? `ลูกค้า: ${f.customers.join(", ")}` : "",
    statuses.length ? `สถานะคน: ${labelOf(STATUS_OPTIONS, statuses)}` : "",
  ].filter(Boolean);
  const clearAll = () => {
    setSites([]);
    setGroups([]);
    setCustomers([]);
    setStatuses([]);
  };
  const pickCustomer = (c: string) => setCustomers((xs) => (xs.includes(c) ? xs.filter((x) => x !== c) : [c]));
  const plantCount = fleets.reduce((n, x) => n + x.customers.reduce((m, c) => m + c.plants.length, 0), 0);
  const customerCount = fleets.reduce((n, x) => n + x.customers.length, 0);
  const net = t.newhire - t.resign;

  const readAt = new Date(board.readAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
  const pctOf = (a: number, b: number) => pctText(a, b);
  const fillPct = recruit ? (actualOf(t) / recruit) * 100 : null;

  return (
    <ViewCtx.Provider value={view}>
      <div className="flex flex-col gap-3 text-12-5">
        {/* ---------- หัวรายงาน + KPI แถวเดียว */}
        <section aria-label="ภาพรวมกำลังคน" className="overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface) shadow-(--dash-shadow)">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 text-white" style={{ background: TONE.head }}>
            <h2 className="text-14 font-bold tracking-wide" title="ทะเบียน พจส. + คำขอสรรหา (สด)">
              MANPOWER REPORT
            </h2>
            <span className="text-11-5 text-white/70 tabular-nums">
              ณ {thDate(board.today)} {readAt} น. · {fmtNum(customerCount)} ลูกค้า · {fmtNum(plantCount)} แพล้นท์
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <DashMultiFilter label="สาขา" allLabel="ทุกสาขา" values={sites} options={f.siteOptions} onChange={setSites} />
              <DashMultiFilter label="กลุ่มงาน" allLabel="ทุกกลุ่มงาน" values={f.groups} options={f.groupOptions} onChange={setGroups} />
              <DashMultiFilter label="ลูกค้า" allLabel="ทุกลูกค้า" values={f.customers} options={f.customerOptions} onChange={setCustomers} />
              <DashMultiFilter label="สถานะคน" allLabel="ทุกสถานะ" values={statuses} options={f.statusOptions} onChange={setStatuses} />
              {activeFilters.length ? (
                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-12-5 font-medium text-white/85 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw size={14} aria-hidden />
                  ล้าง ({activeFilters.length})
                </button>
              ) : null}
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              {canEditTargets ? (
                <button type="button" onClick={() => setDialog("targets")} className={HEAD_BTN}>
                  <Settings2 size={14} aria-hidden />
                  ตั้งค่าเป้า
                </button>
              ) : null}
              <button type="button" onClick={() => setDialog("line")} className={HEAD_BTN}>
                <MessageSquareText size={14} aria-hidden />
                LINE
              </button>
              <ExportButton fleets={fleets} filter={activeFilters.join(" · ")} today={board.today} />
              <span className="ml-1 text-11-5 text-white/70">ทั้งหน้า</span>
              <Seg label="มุมมองทั้งหน้า" value={view.view} options={VIEW_OPTS} onChange={(v) => setView((x) => ({ view: v, stamp: x.stamp + 1 }))} onDark />
            </span>
          </div>
          <div className="grid gap-px bg-(--dash-grid) xl:grid-cols-3">
            <KpiGroup
              tone="force"
              items={[
                { label: "เป้าคน", value: fmtNum(recruit) },
                { label: "มีคนแล้ว", value: fmtNum(actualOf(t)) },
                {
                  label: "% เต็มเป้า",
                  value: fillPct == null ? "–" : `${fillPct.toFixed(1)}%`,
                  accent: true,
                  sub: week == null ? undefined : { text: `${week.diff >= 0 ? "▲" : "▼"} ${Math.abs(week.diff).toFixed(1)} จุด จาก ${week.since}`, bad: week.diff < 0 },
                },
                { label: "ปฏิบัติงาน", value: fmtNum(t.active) },
                { label: "ฝึกงาน (OJT)", value: fmtNum(t.ojt) },
              ]}
            />
            <KpiGroup
              tone="gap"
              items={[
                { label: "อัตราว่าง", value: fmtNum(t.vacant), warn: t.vacant > 0 },
                { label: "รอสรรหา", value: fmtNum(t.open) },
                { label: "รอฝึกงาน", value: fmtNum(t.waiting) },
                { label: "เป้ารถ", value: truck ? fmtNum(truck) : "–" },
                { label: "ปฏิบัติงาน / รถ", value: truck ? pctOf(t.active, truck) : "–" },
              ]}
            />
            <KpiGroup
              tone="move"
              items={[
                { label: "สัมภาษณ์วันนี้", value: fmtNum(interview) },
                { label: "เริ่มฝึกวันนี้", value: fmtNum(t.training) },
                { label: "เข้าใหม่ (เดือน)", value: fmtNum(t.newhire) },
                { label: "ลาออก (เดือน)", value: fmtNum(t.resign) },
                { label: "สุทธิ (เดือน)", value: signed(net), warn: net < 0 },
              ]}
            />
          </div>
        </section>

        {/* ---------- ช่อง: แถว 1 กำลังคน · แถว 2 ยังขาด/ท่อ + ความเคลื่อนไหว · แถว 3 ตารางแพล้นท์ */}
        <div className="grid grid-flow-row-dense gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Tile
            no="1.1"
            title="เต็มเป้า · กลุ่มงาน"
            tone="force"
            chart={<FillByGroupChart groups={gs} />}
            table={
              <SimpleTable
                head={["กลุ่มงาน", "เป้าคน", "ปฏิบัติงาน", "OJT", "ยังขาด", "% เต็มเป้า"]}
                rows={gs.map((g) => [g.name, fmtNum(recruitOf(g.t)), fmtNum(g.t.active), fmtNum(g.t.ojt), fmtNum(g.t.vacant), pctOf(actualOf(g.t), recruitOf(g.t))])}
                total={["รวม", fmtNum(recruit), fmtNum(t.active), fmtNum(t.ojt), fmtNum(t.vacant), pctOf(actualOf(t), recruit)]}
              />
            }
          />
          <Tile
            no="1.2"
            title="แนวโน้มกำลังคน เทียบเป้า"
            tone="force"
            wide
            extra={
              <>
                <Seg label="หน่วย" value={metric} options={METRIC_OPTS} onChange={setMetric} onDark />
                <Seg label="งวด" value={period} options={PERIOD_OPTS} onChange={setPeriod} onDark />
              </>
            }
            note={period === "day" ? "รายวัน = ยอดของวัน" : "สัปดาห์/เดือน = ค่าเฉลี่ยต่อวันที่มีข้อมูล"}
            chart={<TrendChart series={series} metric={metric} period={period} filtered={trendFiltered} />}
            table={
              <SimpleTable
                head={[period === "day" ? "วันที่" : period === "week" ? "สัปดาห์" : "เดือน", "ปฏิบัติงาน", "OJT", "ยังขาด", "เป้าคน", "% เต็มเป้า"]}
                rows={[...series].reverse().map((s) => [s.long, fmtNum(s.active), fmtNum(s.ojt), fmtNum(s.vacant), fmtNum(s.recruit), s.fullPct == null ? "–" : `${s.fullPct.toFixed(1)}%`])}
              />
            }
          />
          <Tile
            no="1.3"
            title="เทียบสาขา"
            tone="force"
            chart={<SiteCompare sites={ss} />}
            table={
              <SimpleTable
                head={["สาขา", "เป้าคน", "มีคน", "ยังขาด", "% เต็มเป้า", "เข้า", "ออก", "สุทธิ"]}
                rows={ss.map((s) => [
                  s.label,
                  fmtNum(recruitOf(s.t)),
                  fmtNum(actualOf(s.t)),
                  fmtNum(s.t.vacant),
                  pctOf(actualOf(s.t), recruitOf(s.t)),
                  fmtNum(s.t.newhire),
                  fmtNum(s.t.resign),
                  signed(s.t.newhire - s.t.resign),
                ])}
              />
            }
          />

          <Tile
            no="2.1"
            title="ลูกค้าที่ขาดคน (Pareto)"
            tone="gap"
            wide
            note="เรียงตามอัตราว่าง (รอสรรหา + รอฝึกงาน) มาก → น้อย · กราฟแสดง 10 ลูกค้าแรก (ขยาย = 20) · ตารางแสดงทั้งหมด"
            chart={<GapParetoChart gaps={gaps} onPick={pickCustomer} />}
            table={(() => {
              const cum = cumulative(gaps.map((g) => g.t.vacant));
              const total = cum[cum.length - 1] ?? 0;
              return (
                <SimpleTable
                  head={["ลูกค้า", "ยังขาด", "รอสรรหา", "รอฝึกงาน", "% สะสม", "% เต็มเป้า"]}
                  rows={gaps.map((g, i) => [g.name, fmtNum(g.t.vacant), fmtNum(g.t.open), fmtNum(g.t.waiting), pctOf(cum[i], total), pctOf(actualOf(g.t), recruitOf(g.t))])}
                />
              );
            })()}
          />
          <Tile
            no="2.2"
            title="ท่อสรรหา"
            tone="gap"
            note="รอสรรหา + รอฝึกงาน = อัตราว่าง · กำลังฝึกงาน + รอรับรถ = OJT · หลุดช่วงฝึก = เริ่มฝึกแล้วออกก่อนรับรถ ในเดือนนี้"
            chart={<PipelineChart t={t} interview={interview} />}
            table={
              <SimpleTable
                head={["ขั้น", "คน", "% ของท่อ"]}
                rows={(() => {
                  const st = pipelineStages(t);
                  const sum = st.reduce((n, s) => n + s.value, 0);
                  return [
                    ...st.map((s) => [`${s.label} (${s.en})`, fmtNum(s.value), pctOf(s.value, sum)]),
                    ["สัมภาษณ์วันนี้", fmtNum(interview), ""],
                    ["เริ่มฝึกวันนี้", fmtNum(t.training), ""],
                    ["หลุดช่วงฝึก (เดือนนี้)", fmtNum(t.resignTraining), ""],
                  ];
                })()}
              />
            }
          />
          <Tile
            no="3.1"
            title="เข้า–ออก เดือนนี้ · กลุ่มงาน"
            tone="move"
            note="ไม่นับรถร่วม (MTM) · หลุดช่วงฝึก ไม่อยู่ในลาออก (ยังไม่เข้าทะเบียน)"
            chart={<MovementChart groups={gs} />}
            table={
              <SimpleTable
                head={["กลุ่มงาน", "เข้าใหม่", "ลาออก", "สุทธิ", "หลุดช่วงฝึก"]}
                rows={gs.map((g) => [g.name, fmtNum(g.t.newhire), fmtNum(g.t.resign), signed(g.t.newhire - g.t.resign), fmtNum(g.t.resignTraining)])}
                total={["รวม", fmtNum(t.newhire), fmtNum(t.resign), signed(net), fmtNum(t.resignTraining)]}
              />
            }
          />

          <Tile
            no="4.1"
            title="Manpower รายกลุ่มงาน · ลูกค้า · แพล้นท์"
            tone="head"
            full
            note="กดแถวเพื่อเปิด/ปิด · เต็มเป้า = (ปฏิบัติงาน + ฝึกงาน) ÷ เป้าคน · อัตราว่าง = รอสรรหา + รอฝึกงาน · เป้ารถ = ตั้งเอง (ข้อมูลประกอบ)"
            table={<PlantTable fleets={fleets} total={t} truck={truck} totalLabel={activeFilters.length ? "รวมตามตัวกรอง" : "รวมทั้งหมด"} />}
          />
        </div>

        {dialog === "line" ? <ManpowerLineDialog board={board} scope={scope} onClose={() => setDialog(null)} /> : null}
        {dialog === "targets" ? (
          <ManpowerTargetsDialog
            rows={board.rows}
            targets={board.targets}
            rcOwners={board.rcOwners}
            initialSite={scope === "all" ? "latkrabang" : scope}
            onClose={() => setDialog(null)}
            onSaved={(targets: MpTarget[]) => setBoard((b) => ({ ...b, targets }))}
          />
        ) : null}
      </div>
    </ViewCtx.Provider>
  );
}

const HEAD_BTN =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-12-5 font-medium text-white ring-1 ring-white/20 ring-inset transition-colors hover:bg-white/20";

/* ------------------------------------------------------------------ KPI */

type Kpi = { label: string; value: string; accent?: boolean; warn?: boolean; sub?: { text: string; bad?: boolean } };

/** กลุ่ม KPI แบบหัวรายงาน TurnOver — ป้ายบนพื้นสีกลุ่ม · ตัวเลขบนพื้นเขียวอ่อน */
function KpiGroup({ tone, items }: { tone: Tone; items: Kpi[] }) {
  return (
    <div className="grid grid-cols-3 gap-px bg-(--dash-grid) sm:grid-cols-5">
      {items.map((x) => (
        <div key={x.label} className="flex flex-col">
          <p
            className={`flex min-h-8 flex-1 items-center justify-center px-1.5 py-1 text-center text-11-5 leading-tight font-bold ${x.accent ? "text-[#a7f3d0]" : "text-white"}`}
            style={{ background: TONE[tone] }}
          >
            {x.label}
          </p>
          <div className="flex flex-col items-center justify-center bg-(--mp-kpi) px-2 py-1.5">
            <p className={`text-20 leading-none font-bold tabular-nums ${x.warn ? "text-(--s2)" : "text-(--mp-kpi-ink)"}`}>{x.value}</p>
            {x.sub ? <p className={`mt-0.5 text-10-5 font-semibold tabular-nums ${x.sub.bad ? "text-(--dash-bad)" : "text-(--mp-c1)"}`}>{x.sub.text}</p> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ ช่อง */

/**
 * ช่องหนึ่งใน grid — หัวสีตามกลุ่ม · สลับ กราฟ | ตาราง (มี `chart` = มีปุ่ม) · ปุ่มขยาย = กล่องโฟกัส
 * · `wide` = กว้างสองคอลัมน์ · `full` = เต็มแถว · ตารางในช่องเลื่อนในตัว (กล่องโฟกัสไม่จำกัด)
 */
function Tile({
  no,
  title,
  tone,
  chart,
  table,
  note,
  extra,
  wide,
  full,
}: {
  no: string;
  title: string;
  tone: Tone;
  chart?: ReactNode;
  table: ReactNode;
  note?: string;
  extra?: ReactNode;
  wide?: boolean;
  full?: boolean;
}) {
  const page = useContext(ViewCtx);
  const [own, setOwn] = useState<{ view: View; stamp: number } | null>(null);
  const [focus, setFocus] = useState<View | null>(null);
  const view: View = chart ? (own && own.stamp === page.stamp ? own.view : page.view) : "table";
  const span = full ? "md:col-span-2 xl:col-span-4" : wide ? "md:col-span-2" : "";
  return (
    <section
      aria-label={`${no} ${title}`}
      className={`${span} flex min-w-0 flex-col overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface) shadow-(--dash-shadow)`}
    >
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-white" style={{ background: TONE[tone] }}>
        <h4 className="min-w-0 flex-1 truncate text-12-5 font-bold">
          <button
            type="button"
            onClick={() => setFocus(view)}
            title={`${no} | ${title} — กดเพื่อดูแบบขยาย`}
            className="max-w-full cursor-pointer truncate text-left hover:underline hover:underline-offset-2"
          >
            <span className="tabular-nums opacity-80">{no}</span> {title}
          </button>
        </h4>
        {view === "chart" ? extra : null}
        {chart ? <Seg label="มุมมอง" value={view} options={VIEW_OPTS} onChange={(v) => setOwn({ view: v, stamp: page.stamp })} onDark iconOnly /> : null}
        <button
          type="button"
          onClick={() => setFocus(view)}
          aria-label={`ขยาย ${no} ${title}`}
          title="ขยายดู"
          className="grid size-7 flex-none cursor-pointer place-items-center rounded-md text-white/80 ring-1 ring-white/20 ring-inset transition-colors hover:bg-white/15 hover:text-white"
        >
          <Maximize2 size={14} strokeWidth={2} aria-hidden />
        </button>
      </div>
      {view === "chart" ? (
        <div className="flex-1 px-3 pt-2.5 pb-2.5">{chart}</div>
      ) : (
        <div className={full ? "" : "max-h-[252px] overflow-auto"}>{table}</div>
      )}

      {focus ? (
        <ModalShell title={`${no} | ${title}`} subtitle={note} onClose={() => setFocus(null)} width="1440px" tone="plain">
          {/* กล่องถูก portal ไป body — ห่อ `.dash` ใหม่ให้ได้สี/ตัวแปรของแดชบอร์ด */}
          <div className="dash -m-5 flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-white" style={{ background: TONE[tone] }}>
              <span className="text-12-5 font-bold">{focus === "chart" ? "มุมมองกราฟ" : "ตาราง"}</span>
              <span className="ml-auto flex items-center gap-2">
                {focus === "chart" ? extra : null}
                {chart ? <Seg label="มุมมองในกล่อง" value={focus} options={VIEW_OPTS} onChange={setFocus} onDark /> : null}
              </span>
            </div>
            <InModalCtx.Provider value>
              {focus === "chart" && chart ? (
                <BigCtx.Provider value>
                  <div className="rounded-xl border border-(--dash-ring) bg-(--dash-surface) p-4">{chart}</div>
                </BigCtx.Provider>
              ) : (
                <div className="max-h-[72vh] overflow-auto rounded-xl border border-(--dash-ring) bg-(--dash-surface)">{table}</div>
              )}
            </InModalCtx.Provider>
          </div>
        </ModalShell>
      ) : null}
    </section>
  );
}

/** ตารางเล็กของช่อง — คอลัมน์แรกชิดซ้าย/ติดซ้าย · ที่เหลือเป็นตัวเลขชิดขวา · `total` = แถวรวมพื้นเขียวอ่อน */
function SimpleTable({ head, rows, total }: { head: string[]; rows: ReactNode[][]; total?: ReactNode[] }) {
  const cell = "border-b border-(--dash-grid) px-2.5 py-1.5 whitespace-nowrap";
  if (!rows.length) return <Empty />;
  return (
    <table className="w-full border-collapse text-12-5 tabular-nums">
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={h} className={`${cell} sticky top-0 z-10 bg-(--dash-sunken) text-11-5 font-semibold text-(--dash-mut) ${i ? "text-right" : "left-0 z-20 text-left"}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} className="transition-colors hover:bg-(--dash-hover)">
            {r.map((c, i) => (
              <td key={i} className={`${cell} ${i ? "text-right text-(--dash-ink-2)" : "sticky left-0 bg-(--dash-surface) font-medium text-(--dash-ink)"}`}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {total ? (
        <tfoot>
          <tr className="font-bold text-(--dash-ink)">
            {total.map((c, i) => (
              <td key={i} className={`${cell} sticky bottom-0 bg-(--mp-total) ${i ? "text-right" : "left-0"}`}>
                {c}
              </td>
            ))}
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}

/* ------------------------------------------------------------------ ตาราง */

type Col = { th: string; en: string; cell: (r: Row, truck: number | null) => ReactNode; tone?: (r: Row) => string };

const DASH = <span className="text-(--dash-axis)">–</span>;
const z = (v: number | null) => (v ? fmtNum(v) : DASH);

/** คอลัมน์ เรียงตามการอ่าน: เป้า → มีคนแล้ว → ยังขาด → ความเคลื่อนไหว · หัวคอลัมน์ = ไทย (English) */
const GROUPS: { label: string; cols: Col[] }[] = [
  {
    label: "เป้าหมาย",
    cols: [
      { th: "เป้ารถ", en: "Target Truck", cell: (_, truck) => z(truck) },
      { th: "เป้าคน", en: "Target Recruit", cell: (r) => z(r.recruit) },
    ],
  },
  {
    label: "มีคนแล้ว",
    cols: [
      { th: "ปฏิบัติงาน", en: "Active", cell: (r) => z(r.active) },
      { th: "ฝึกงาน", en: "OJT", cell: (r) => z(r.ojt) },
      { th: "รวม", en: "Total", cell: (r) => z(actualOf(r)) },
      { th: "เต็มเป้า", en: "%", cell: (r) => (r.recruit ? <FillBadge actual={actualOf(r)} target={r.recruit} /> : DASH) },
    ],
  },
  {
    label: "ยังขาด",
    cols: [
      { th: "อัตราว่าง", en: "Vacant HC", cell: (r) => z(r.vacant), tone: (r) => (r.vacant > 0 ? "font-semibold text-(--dash-warn)" : "") },
      { th: "รอสรรหา", en: "Open", cell: (r) => z(r.open) },
      { th: "รอฝึกงาน", en: "Waiting", cell: (r) => z(r.waiting) },
    ],
  },
  {
    label: "วันนี้",
    cols: [
      { th: "สัมภาษณ์", en: "Interview", cell: (r) => z(r.interview) },
      { th: "เริ่มฝึก", en: "Training", cell: (r) => z(r.training) },
    ],
  },
  {
    label: "เดือนนี้",
    cols: [
      { th: "เข้าใหม่", en: "Newhire", cell: (r) => z(r.newhire) },
      { th: "ลาออก", en: "Resign", cell: (r) => z(r.resign) },
    ],
  },
];
const COLUMNS = GROUPS.flatMap((g) => g.cols.map((c, i) => ({ ...c, first: i === 0 })));
/** เส้นแบ่งกลุ่มคอลัมน์ */
const SEP = "border-l border-(--dash-grid)";
const HEAD = "sticky border-b border-(--dash-grid) bg-(--dash-sunken) font-medium text-(--dash-mut)";
/** พื้นแถวกลุ่มงาน — สีหลักจาง ๆ (ทึบ เพราะคอลัมน์แรกติดซ้าย) */
const FLEET_BG = "bg-[color-mix(in_oklab,var(--mp-c1),var(--dash-surface)_92%)]";

/**
 * % เต็มเป้า เป็นป้ายไล่ระดับสี: ≤ 80% แดง → 90% ส้ม → 100% เขียว (ต่อเนื่อง ไม่ใช่ขั้น)
 * · ตัวเลขกำกับเสมอ ไม่พึ่งสีอย่างเดียว
 */
function FillBadge({ actual, target, suffix = "" }: { actual: number; target: number; suffix?: string }) {
  const t = Math.min(1, Math.max(0, (actual / target - 0.8) / 0.2));
  const color =
    t < 0.5
      ? `color-mix(in oklab, var(--dash-warn) ${Math.round(t * 200)}%, var(--dash-bad))`
      : `color-mix(in oklab, var(--dash-good) ${Math.round((t - 0.5) * 200)}%, var(--dash-warn))`;
  return (
    <span
      className="inline-block min-w-15 rounded-full px-2 py-0.5 text-center text-12 font-semibold whitespace-nowrap"
      style={{ color, background: `color-mix(in oklab, ${color} 12%, transparent)` }}
    >
      {pctText(actual, target)}
      {suffix}
    </span>
  );
}

function PlantTable({ fleets, total, truck, totalLabel }: { fleets: ReturnType<typeof groupRows>; total: MpCounts; truck: number; totalLabel: string }) {
  const [closedGroups, setClosedGroups] = useState<ReadonlySet<string>>(new Set());
  const [openCustomers, setOpenCustomers] = useState<ReadonlySet<string>>(new Set());
  /* คอลัมน์ผู้รับผิดชอบ — ซ่อนไว้ก่อน กดปุ่มเพื่อแสดง */
  const [showOwner, setShowOwner] = useState(false);
  const customerKeys = fleets.flatMap((f) => f.customers.filter((c) => c.plants.length > 1).map((c) => c.key));
  const allOpen = closedGroups.size === 0 && customerKeys.every((k) => openCustomers.has(k));

  const toggle = (set: ReadonlySet<string>, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };

  const inModal = useContext(InModalCtx);
  return (
    <div>
      <div className="flex items-center justify-end gap-2 border-b border-(--dash-grid) bg-(--dash-sunken) px-2.5 py-1.5">
        <span className="mr-auto text-11-5 text-(--dash-mut)">กดแถวเพื่อเปิด/ปิด · เต็มเป้า = (ปฏิบัติงาน + ฝึกงาน) ÷ เป้าคน · อัตราว่าง = รอสรรหา + รอฝึกงาน</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={showOwner}
            onClick={() => setShowOwner((v) => !v)}
            title={showOwner ? "ซ่อนคอลัมน์ผู้รับผิดชอบ" : "แสดงคอลัมน์ผู้รับผิดชอบ"}
            className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-12 font-medium transition-colors ${
              showOwner ? "border-(--mp-c1) bg-[color-mix(in_oklab,var(--mp-c1),transparent_88%)] text-(--mp-c1)" : "border-(--dash-ring) bg-(--dash-surface) text-(--dash-ink-2) hover:bg-(--dash-hover)"
            }`}
          >
            <UserRound size={14} aria-hidden />
            ผู้รับผิดชอบ
          </button>
          <button
            type="button"
            onClick={() => {
              setClosedGroups(new Set());
              setOpenCustomers(allOpen ? new Set() : new Set(customerKeys));
            }}
            title={allOpen ? "ปิดแพล้นท์ทั้งหมด" : "เปิดแพล้นท์ทั้งหมด"}
            className="grid size-7 cursor-pointer place-items-center rounded-lg border border-(--dash-ring) bg-(--dash-surface) text-(--dash-ink-2) hover:bg-(--dash-hover)"
          >
            {allOpen ? <ChevronsDownUp size={15} aria-hidden /> : <ChevronsUpDown size={15} aria-hidden />}
            <span className="sr-only">{allOpen ? "ปิดทั้งหมด" : "เปิดทั้งหมด"}</span>
          </button>
        </div>
      </div>
      <div className={inModal ? "" : "max-h-[460px] overflow-auto"}>
        <table className="w-full border-collapse text-12-5">
          <thead>
            <tr>
              <th rowSpan={2} className={`${HEAD} top-0 left-0 z-20 min-w-56 px-3 py-2 text-left align-bottom`}>
                <Head th="กลุ่มงาน / ลูกค้า / แพล้นท์" en="Fleet / Customer / Plant" />
              </th>
              {showOwner ? (
                <th rowSpan={2} className={`${HEAD} top-0 z-10 px-3 py-2 text-left align-bottom whitespace-nowrap`}>
                  <Head th="ผู้รับผิดชอบ" en="RC Owner" />
                </th>
              ) : null}
              {GROUPS.map((g) => (
                <th key={g.label} colSpan={g.cols.length} className={`${HEAD} ${SEP} top-0 z-10 h-7 px-3 text-center text-11-5 font-semibold tracking-wide text-(--dash-mut)`}>
                  {g.label}
                </th>
              ))}
            </tr>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.en} className={`${HEAD} top-7 z-10 px-3 py-2 text-right whitespace-nowrap ${c.first ? SEP : ""}`}>
                  <Head th={c.th} en={c.en} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fleets.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length + (showOwner ? 2 : 1)}>
                  <Empty />
                </td>
              </tr>
            ) : null}
            {fleets.map((f) => {
              const open = !closedGroups.has(f.group);
              return (
                <Fragment key={f.group}>
                  <tr className={`cursor-pointer border-t border-(--dash-grid) font-semibold ${FLEET_BG}`} onClick={() => setClosedGroups((s) => toggle(s, f.group))}>
                    <NameCell level={0} open={open} label={f.group} hint={`${f.customers.length} ลูกค้า`} />
                    {showOwner ? <td className="px-3" /> : null}
                    <Cells r={{ ...f.t, recruit: recruitOf(f.t) }} truck={f.targetTruck || null} />
                  </tr>
                  {open
                    ? f.customers.map((c) => {
                        const many = c.plants.length > 1;
                        const cOpen = openCustomers.has(c.key);
                        return (
                          <Fragment key={c.key}>
                            <tr
                              className={`border-t border-(--dash-grid) transition-colors hover:bg-(--dash-hover) ${many ? "cursor-pointer" : ""}`}
                              onClick={many ? () => setOpenCustomers((s) => toggle(s, c.key)) : undefined}
                            >
                              <NameCell level={1} open={many ? cOpen : null} label={c.customer} hint={many ? `${c.plants.length} แพล้นท์` : c.plants[0]?.plant !== c.customer ? c.plants[0]?.plant : ""} />
                              {showOwner ? <td className="px-3 whitespace-nowrap text-(--dash-ink-2)">{c.target?.rcOwner || DASH}</td> : null}
                              <Cells r={{ ...c.t, recruit: recruitOf(c.t) }} truck={c.target?.targetTruck ?? null} />
                            </tr>
                            {many && cOpen
                              ? c.plants.map((p) => (
                                  <tr key={p.key} className="border-t border-(--dash-grid)/70 bg-(--dash-sunken) text-(--dash-ink-2)">
                                    <NameCell level={2} open={null} label={p.plant} />
                                    {showOwner ? <td /> : null}
                                    <Cells r={{ ...p, recruit: recruitOf(p) }} truck={null} />
                                  </tr>
                                ))
                              : null}
                          </Fragment>
                        );
                      })
                    : null}
                </Fragment>
              );
            })}
          </tbody>
          {fleets.length ? (
            <tfoot>
              <tr className="font-semibold">
                <td className="sticky bottom-0 left-0 z-20 border-t border-(--dash-axis) bg-(--dash-sunken) px-3 py-2.5 text-(--dash-ink)">{totalLabel}</td>
                {showOwner ? <td className="sticky bottom-0 border-t border-(--dash-axis) bg-(--dash-sunken)" /> : null}
                <Cells r={{ ...total, recruit: recruitOf(total) }} truck={truck || null} sticky />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}

function NameCell({ level, open, label, hint }: { level: 0 | 1 | 2; open: boolean | null; label: string; hint?: string }) {
  const pad = level === 0 ? "pl-2" : level === 1 ? "pl-7" : "pl-14";
  return (
    <td className={`sticky left-0 z-10 py-2 pr-3 ${pad} ${level === 0 ? FLEET_BG : level === 2 ? "bg-(--dash-sunken)" : "bg-(--dash-surface)"}`}>
      <span className="flex items-center gap-1.5">
        {open === null ? (
          <span className="w-4 flex-none" />
        ) : (
          <ChevronRight size={14} aria-hidden className={`flex-none transition-transform ${level === 0 ? "text-(--mp-c1)" : "text-(--dash-mut)"} ${open ? "rotate-90" : ""}`} />
        )}
        <span className={level === 2 ? "" : "text-(--dash-ink)"}>{label}</span>
        {hint ? <span className="text-11-5 font-normal whitespace-nowrap text-(--dash-mut)">{hint}</span> : null}
      </span>
    </td>
  );
}

function Cells({ r, truck, sticky = false }: { r: Row; truck: number | null; sticky?: boolean }) {
  const cell = `px-3 py-2 text-right tabular-nums whitespace-nowrap ${sticky ? "sticky bottom-0 border-t border-(--dash-axis) bg-(--dash-sunken) py-2.5" : ""}`;
  return (
    <>
      {COLUMNS.map((c) => (
        <td key={c.en} className={`${cell} ${c.first ? SEP : ""} ${c.tone?.(r) ?? ""}`}>
          {c.cell(r, truck)}
        </td>
      ))}
    </>
  );
}

/** หัวคอลัมน์สองบรรทัด: ไทย + (English) */
function Head({ th, en }: { th: string; en: string }) {
  return (
    <span className="inline-flex flex-col leading-tight">
      <span className="text-(--dash-ink)">{th}</span>
      <span className="text-11 font-normal text-(--dash-mut)">({en})</span>
    </span>
  );
}

function Empty({ text = "ไม่มีข้อมูลตามตัวกรอง" }: { text?: string }) {
  return <p className="grid h-32 place-items-center text-13 text-(--dash-mut)">{text}</p>;
}

/* ------------------------------------------------------------------ Excel */

interface ExportRow {
  level: string;
  group: string;
  customer: string;
  plant: string;
  rcOwner: string;
  truck: number | null;
  c: MpCounts;
}

function ExportButton({ fleets, filter, today }: { fleets: ReturnType<typeof groupRows>; filter: string; today: string }) {
  const rows: ExportRow[] = fleets.flatMap((f) => [
    { level: "กลุ่มงาน", group: f.group, customer: "", plant: "", rcOwner: "", truck: f.targetTruck || null, c: f.t },
    ...f.customers.flatMap((c) => [
      { level: "ลูกค้า", group: f.group, customer: c.customer, plant: "", rcOwner: c.target?.rcOwner ?? "", truck: c.target?.targetTruck ?? null, c: c.t },
      ...c.plants.map((p) => ({ level: "แพล้นท์", group: f.group, customer: c.customer, plant: p.plant, rcOwner: "", truck: null, c: p })),
    ]),
  ]);
  const n = (header: string, value: (r: ExportRow) => number | null, width = 11): XlsxColumn<ExportRow> => ({ header, width, kind: "int", value });
  const columns: XlsxColumn<ExportRow>[] = [
    { header: "ระดับ (Level)", width: 11, value: (r) => r.level },
    { header: "กลุ่มงาน (Fleet)", width: 14, value: (r) => r.group },
    { header: "ลูกค้า (Customer)", width: 18, value: (r) => r.customer },
    { header: "แพล้นท์ (Plant)", width: 22, value: (r) => r.plant },
    { header: "ผู้รับผิดชอบ (RC Owner)", width: 18, value: (r) => r.rcOwner },
    n("เป้ารถ (Target Truck)", (r) => r.truck, 16),
    n("เป้าคน (Target Recruit)", (r) => recruitOf(r.c), 17),
    n("ปฏิบัติงาน (Active)", (r) => r.c.active, 15),
    n("ฝึกงาน (OJT)", (r) => r.c.ojt, 12),
    n("รวม (Total)", (r) => actualOf(r.c), 12),
    { header: "เต็มเป้า (%)", width: 12, kind: "decimal", value: (r) => (recruitOf(r.c) ? Math.round((actualOf(r.c) / recruitOf(r.c)) * 1000) / 10 : null) },
    n("อัตราว่าง (Vacant HC)", (r) => r.c.vacant, 16),
    n("รอสรรหา (Open)", (r) => r.c.open, 14),
    n("รอฝึกงาน (Waiting)", (r) => r.c.waiting, 15),
    n("สัมภาษณ์วันนี้ (Interview)", (r) => r.c.interview, 19),
    n("เริ่มฝึกวันนี้ (Training)", (r) => r.c.training, 18),
    n("เข้าใหม่เดือนนี้ (Newhire)", (r) => r.c.newhire, 19),
    n("ลาออกเดือนนี้ (Resign)", (r) => r.c.resign, 18),
  ];
  return (
    <XlsxExportButton
      className="h-8 rounded-lg px-2.5 text-12-5"
      name="Manpower-รายวัน"
      count={rows.length}
      build={() => ({
        sheet: "Manpower",
        title: `Manpower พจส. รายวัน · ${thDate(today)}`,
        filter,
        columns,
        rows,
      })}
    />
  );
}
