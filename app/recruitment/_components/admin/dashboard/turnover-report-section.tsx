"use client";

import { Fragment, createContext, useContext, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { BarChart3, Maximize2, RotateCcw, Table2 } from "lucide-react";

import { DashMultiFilter } from "@/components/dashboard/card";
import { InfoTip } from "@/components/ui/info-tip";
import { ModalShell } from "@/components/ui/modal-shell";
import { RECRUIT_SITES } from "@/app/recruitment/_lib/sites";
import { TO_GROUPS, type ToBoard, type TrFilterDriver } from "@/app/recruitment/_lib/dashboard/turnover-shared";

import {
  TR_MONTHS,
  TR_TENURE_BANDS,
  buildTurnoverReport,
  TR_MIXER_TYPES,
  trDefaultYear,
  trNum,
  trPct,
  trSplit,
  trYearOptions,
  type TrBandRow,
  type TrCategoryBlock,
  type TrCountRow,
  type TrRateRow,
  type TrReport,
  type TrRetentionRow,
  type TrTenureMonthly,
} from "@/app/recruitment/_lib/dashboard/turnover-report";

import {
  BandShareChart,
  CategoryMonthlyChart,
  CategoryShareChart,
  CompactCtx,
  ExitCountChart,
  TenureMonthlyChart,
  TypeTrendChart,
  YearlyChart,
} from "./turnover-report-charts";

/**
 * TurnOver › รายงานสรุปปี — **ตัวเลขตามชีต SUMMARY** ของ `Turnover_Data_Final` (Bew 10 ธ.ค. 2569: ตรงตาม Excel · ภายหลังเพิ่มมุมมองกราฟ)
 *
 * สีตามไฟล์: หัวตาราง Turnover ม่วงเข้ม · New Joiner ม่วงแดง · Existing เขียวหัวเป็ด · สาเหตุ/อายุงาน น้ำเงิน
 * · ช่องตัวเลขภาพรวมพื้นครีม · แถวรวมฟ้าอ่อน (โหมดมืดใช้ค่าคู่ใน `dashboard.css` `--xl-*`)
 * · เลขหัวข้อเรียงใหม่ 1–5 (ในไฟล์ “2 |” และ “3 |” ซ้ำ) · ไม่ทำ: ตารางแยกลูกค้า + รายได้ (Bew 10 ธ.ค. 2569 เอาออกก่อน) และตาราง Zone (ไฟล์ยังว่าง)
 * · ป้าย “ระบบ” / “ไฟล์ HR” ที่หัวช่องบอกที่มาของตัวเลข
 * · **แดชบอร์ดหน้าเดียว (Bew 10 ธ.ค. 2569)** — แถบ KPI แถวเดียว + ช่องกราฟใน grid 4 คอลัมน์ 3 แถว (เลื่อนลงได้นิดเดียว)
 *   กราฟวาดแบบกระชับ (`CompactCtx`) · 5.2/5.3 รวมเป็นช่องเดียวสลับ All | Newbie · ช่องที่เปิดเป็นตารางขยายเต็มแถว
 * · โฟกัส (ปุ่มขยาย / กดชื่อช่อง) → กล่อง `ModalShell` กราฟเต็มรูปแบบ (แผงข้าง คำอธิบาย สูง 300px) สลับ กราฟ | ตาราง ในกล่องได้
 * · ตัวกรอง สาขา → ประเภทรถ → ลูกค้า (ไล่ชั้น ยกมาจากแท็บวิเคราะห์สาเหตุ · Bew 10 ธ.ค. 2569) — กรอง “คน” ทั้งฐานพนักงานและผู้ลาออกพร้อมกัน
 *   แล้วคิด `buildTurnoverReport` ใหม่ฝั่ง client · ลูกค้า = ลูกค้าล่าสุดในทะเบียน (ไม่มีประวัติย้ายลูกค้า)
 *   · ไม่ยกมา: เดือน (รายงานเป็นรายเดือนอยู่แล้ว) · ประเภทการออก/หมวดสาเหตุ (กรองได้แค่ฝั่งคนออก ฐานพนักงานไม่มี — Retention/Turnover เพี้ยน; มีแยกใน 4.x แล้ว)
 *   · กรองแล้ว 1.2 เหลือเฉพาะปีที่ระบบคิด (ตั้งแต่ 2569) — ปีก่อนจากไฟล์ HR เป็นภาพรวมทั้งบริษัท แยกไม่ได้
 * · เลือกปี (หัวรายงาน · `?year=` พ.ศ. ใน URL, ปีเริ่มต้นไม่มี param) — ม.ค. เปิดปีก่อนเป็นค่าเริ่มต้น (`trDefaultYear`)
 * · กราฟ | ตาราง: สลับได้ทีละช่อง (หัวช่อง) หรือทั้งหน้า (แถบหัวรายงาน) — กดทั้งหน้าแล้วทุกช่องกลับไปตามนั้น
 */

type View = "chart" | "table";
/** มุมมองทั้งหน้า · `stamp` เปลี่ยนทุกครั้งที่กดสลับทั้งหน้า — ช่องที่สลับเองไว้ก่อนหน้ากลับมาตามทั้งหน้า */
const ViewCtx = createContext<{ view: View; stamp: number }>({
  view: "chart",
  stamp: 0,
});

type Tone = "turnover" | "newjoin" | "existing" | "blue";
const TONE: Record<Tone, string> = {
  turnover: "var(--xl-turnover)",
  newjoin: "var(--xl-newjoin)",
  existing: "var(--xl-existing)",
  blue: "var(--xl-blue)",
};

const VIEW_OPTS = [
  { value: "chart", label: "กราฟ", icon: BarChart3 },
  { value: "table", label: "ตาราง", icon: Table2 },
] as const;

/** ปุ่มเลือกแบบแบ่งช่อง — `onDark` = วางบนหัวสีเข้ม · `iconOnly` = เหลือแต่ไอคอน (หัวช่องแคบ) */
export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
  onDark,
  iconOnly,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; icon?: typeof BarChart3 }[];
  onChange: (v: T) => void;
  onDark?: boolean;
  iconOnly?: boolean;
}) {
  return (
    <span
      role="radiogroup"
      aria-label={label}
      className={`flex flex-none rounded-lg p-0.5 ring-1 ring-inset ${onDark ? "bg-black/20 ring-white/20" : "bg-(--dash-sunken) ring-(--dash-ring)"}`}
    >
      {options.map(({ value: v, icon: Icon, label: text }) => {
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={iconOnly ? text : undefined}
            title={iconOnly ? text : undefined}
            onClick={() => onChange(v)}
            className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-2 text-11-5 transition-colors ${
              onDark
                ? on
                  ? "bg-white font-semibold text-[#1f2937]"
                  : "text-white/75 hover:text-white"
                : on
                  ? "bg-(--dash-surface) font-semibold text-(--dash-ink) shadow-(--dash-shadow)"
                  : "text-(--dash-mut) hover:text-(--dash-ink)"
            }`}
          >
            {Icon ? <Icon size={13} strokeWidth={1.9} aria-hidden /> : null}
            {iconOnly && Icon ? null : text}
          </button>
        );
      })}
    </span>
  );
}

/** ชื่อประเภทรถตามไฟล์ (กลุ่ม “อื่น ๆ” ไม่อยู่ในรายงาน) */
const GROUP_LABEL: Partial<Record<(typeof TO_GROUPS)[number], string>> = {
  "Trailer ตู้": "Trailer TDM",
  "Feed mill": "Feedmill",
  "Cold Chain": "Coldchain",
};
const REPORT_GROUPS = TO_GROUPS.filter((g) => g !== "อื่น ๆ");

export function TurnoverReportSection({ board }: { board: ToBoard }) {
  const [view, setView] = useState<{ view: View; stamp: number }>({
    view: "chart",
    stamp: 0,
  });
  const [sites, setSites] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [customers, setCustomers] = useState<string[]>([]);
  const { drivers, today, file } = board.reportInput;
  const [year, setYear] = useState(board.report.year);
  const yearOptions = useMemo(() => trYearOptions(today).map((y) => ({ value: String(y), label: String(y + 543) })), [today]);
  const changeYear = (v: string) => {
    const y = Number(v);
    setYear(y);
    const url = new URL(window.location.href);
    if (y === trDefaultYear(today)) url.searchParams.delete("year");
    else url.searchParams.set("year", String(y + 543));
    window.history.replaceState(window.history.state, "", url);
  };

  /** ลาดกระบังอย่างเดียว = งานโม่ — ทุกกราฟ/ตาราง/ตัวกรองประเภทรถเหลือ Mixer L · Mixer S (Bew 22 ธ.ค. 2569) */
  const mixerOnly = sites.length === 1 && sites[0] === "latkrabang";

  /* ไล่ชั้น สาขา → ประเภทรถ → ลูกค้า · ตัวเลือกที่หลุดชั้นบนถูกตัดทิ้ง · hint = คนในฐานวันนี้ · ลาออกปีนี้ */
  const f = useMemo(() => {
    const pick = (sel: readonly string[], v: string) => sel.length === 0 || sel.includes(v);
    const yearStart = `${year}-01-01`;
    const asOf = String(year) === today.slice(0, 4) ? today : `${year}-12-31`;
    const hint = (ds: readonly TrFilterDriver[]) => {
      const now = ds.filter((d) => d.startDateISO && d.startDateISO <= asOf && (!d.exit || d.exit.dateISO > asOf)).length;
      const out = ds.filter((d) => d.exit?.kind === "resign" && d.exit.dateISO >= yearStart && d.exit.dateISO <= asOf).length;
      return `${trNum(now)} คน · ออก ${trNum(out)}`;
    };
    const inReport = drivers.filter((d) => d.group !== "อื่น ๆ");
    const siteRows = inReport.filter((d) => pick(sites, d.site) && (!mixerOnly || TR_MIXER_TYPES.includes(d.group)));
    const groupOpts = REPORT_GROUPS.filter((g) => siteRows.some((d) => d.group === g));
    const g = groups.filter((x) => (groupOpts as readonly string[]).includes(x));
    const groupRows = siteRows.filter((d) => pick(g, d.group));
    const custOpts = [...new Set(groupRows.map((d) => d.customer).filter(Boolean))].sort((a, b) => a.localeCompare(b, "th"));
    const c = customers.filter((x) => custOpts.includes(x));
    return {
      groups: g,
      customers: c,
      rows: groupRows.filter((d) => pick(c, d.customer)),
      siteOptions: RECRUIT_SITES.map((s) => ({ value: s.key, label: s.label, hint: hint(inReport.filter((d) => d.site === s.key)) })),
      groupOptions: groupOpts.map((x) => ({ value: x, label: GROUP_LABEL[x] ?? x, hint: hint(siteRows.filter((d) => d.group === x)) })),
      customerOptions: custOpts.map((x) => ({ value: x, label: x, hint: hint(groupRows.filter((d) => d.customer === x)) })),
    };
  }, [drivers, today, year, sites, groups, customers, mixerOnly]);
  const activeCount = [sites, f.groups, f.customers].filter((x) => x.length).length;
  /** การ์ดประเภทรถเลือกไว้ตามสาขา (Bew 11 ธ.ค. 2569) — ลาดกระบัง = Mixer L/S · สระบุรี+บางปะกง = ที่เหลือ · ไม่เลือก/ทั้งสองสาขา = ทุกฟลีท */
  const fleet = sites.length === 1 ? (mixerOnly ? "mixer" : "other") : undefined;
  /* ไม่กรอง + ปีเดียวกับเซิร์ฟเวอร์ = ใช้รายงานที่มากับหน้า · เปลี่ยนปี = คิดใหม่ (มีปีก่อนจากไฟล์) · กรอง = คิดใหม่ ไม่มีปีจากไฟล์ */
  const report = useMemo(
    () =>
      activeCount
        ? buildTurnoverReport(f.rows, today, { yearly: [] }, board.categories, year, true, mixerOnly)
        : year === board.report.year
          ? board.report
          : buildTurnoverReport(drivers, today, file, board.categories, year),
    [activeCount, mixerOnly, f.rows, drivers, today, file, year, board.categories, board.report],
  );
  const past = year < Number(today.slice(0, 4));
  const clearAll = () => {
    setSites([]);
    setGroups([]);
    setCustomers([]);
  };
  const k = report.kpi;
  const be = report.year + 543;
  const yy = String(be).slice(2);
  const monthHead = TR_MONTHS.map((m) => `${m} ${yy}`);
  const last = report.closed ? TR_MONTHS[report.closed - 1] : null;

  return (
    <ViewCtx.Provider value={view}>
      <CompactCtx.Provider value>
        <div className="flex flex-col gap-3 text-12-5">
          {/* ---------- หัวรายงาน + ภาพรวมทั้งปี (แถวเดียว) */}
          <section aria-label="ภาพรวมทั้งปี" className="overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface) shadow-(--dash-shadow)">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 text-white" style={{ background: TONE.turnover }}>
              <h2
                className="text-14 font-bold tracking-wide"
                title={`ภาพรวมทั้งปี · ข้อมูลจากทะเบียน พจส. · % รายเดือนถึง ${last ? `${last} ${yy}` : "-"} · จำนวนคนนับถึงวันนี้`}
              >
                TURNOVER REPORT
              </h2>
              <InfoTip label="ตัวเลขในรายงานคิดจากอะไร" onDark>
                <Explain
                  what="ข้อมูลจากทะเบียน พจส. ทั้งคนที่ยังอยู่และพ้นสภาพแล้ว"
                  calc="Turnover = ลาออก ÷ พนักงานเฉลี่ย (ต้น + ปลายเดือน) ÷ 2 · Retention = คนที่ยังอยู่ ÷ คนในกลุ่ม"
                  note={`New Joiner = เข้างานในปี ${be} · Existing = มีอยู่ ณ 31 ธ.ค. ${be - 1} · ลาออกไม่นับย้ายไปรถร่วม/พจส. · % คิดเฉพาะเดือนที่ปิดแล้ว จำนวนคนนับถึงวันนี้ · กด ⓘ ที่แต่ละช่องเพื่อดูสูตรของช่องนั้น`}
                />
              </InfoTip>
              <Seg label="ปีของรายงาน" value={String(year)} options={yearOptions} onChange={changeYear} onDark />
              <span className="text-11-5 text-white/70">{past ? `ทั้งปี ${be}` : `% รายเดือนถึง ${last ? `${last} ${yy}` : "-"}`}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                <DashMultiFilter label="สาขา" allLabel="ทุกสาขา" values={sites} options={f.siteOptions} onChange={setSites} />
                <DashMultiFilter label="ประเภทรถ" allLabel="ทุกประเภท" values={f.groups} options={f.groupOptions} onChange={setGroups} />
                <DashMultiFilter label="ลูกค้า" allLabel="ทุกลูกค้า" values={f.customers} options={f.customerOptions} onChange={setCustomers} />
                {activeCount ? (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-12-5 font-medium text-white/85 hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw size={14} aria-hidden />
                    ล้าง ({activeCount})
                  </button>
                ) : null}
              </span>
              <span className="ml-auto flex items-center gap-1.5">
                <span className="text-11-5 text-white/70">ทั้งหน้า</span>
                <Seg label="มุมมองทั้งหน้า" value={view.view} options={VIEW_OPTS} onChange={(v) => setView((x) => ({ view: v, stamp: x.stamp + 1 }))} onDark />
              </span>
            </div>
            <div className="grid gap-px bg-(--dash-grid) xl:grid-cols-[4fr_5fr_5fr]">
              <KpiGroup
                tone="turnover"
                cols="grid-cols-2 sm:grid-cols-4"
                items={[
                  { label: "พนักงานเฉลี่ยทั้งปี", value: trNum(k.avgHeadcount) },
                  { label: "ลาออกสะสม (คน)", value: trNum(k.exits) },
                  { label: "Turnover Rate สะสม", value: trPct(k.rate, 0) },
                  { label: "Turnover Avg. รายเดือน", value: trPct(k.monthlyAvg, 1) },
                ]}
              />
              <KpiGroup
                tone="newjoin"
                cols="grid-cols-3 sm:grid-cols-5"
                items={[
                  { label: "พนักงานเข้าในปี", value: trNum(k.newJoin) },
                  { label: "คงเหลือ", value: trNum(k.newRemain) },
                  { label: "ลาออกสะสม", value: trNum(k.newExits) },
                  { label: "%Turn Over Avg.", value: trPct(k.newTurnover, 0) },
                  { label: "Retention YTD", value: trPct(k.newRetention, 0) },
                ]}
              />
              <KpiGroup
                tone="existing"
                cols="grid-cols-3 sm:grid-cols-5"
                items={[
                  { label: `Existing ${report.year - 1}`, value: trNum(k.existing), accent: true },
                  { label: past ? "คงเหลือสิ้นปี" : "คงเหลือปัจจุบัน", value: trNum(k.existingRemain) },
                  { label: "ลาออกสะสม", value: trNum(k.existingExits) },
                  { label: "Turnover Avg. YTD", value: trPct(k.existingTurnover, 1) },
                  { label: "Retention YTD", value: trPct(k.existingRetention, 0) },
                ]}
              />
            </div>
          </section>

          {/* ---------- ช่องกราฟ: แถว 1 Turnover/Retention · แถว 2 สาเหตุ · แถว 3 สาเหตุ + อายุงาน */}
          {/* key = ตัวกรอง — เปลี่ยนตัวกรองแล้วกราฟเลือก “ตัวที่แย่สุด” ใหม่ (ตัวที่เลือกค้างไว้อาจไม่มีข้อมูลแล้ว) */}
          <div key={[sites, f.groups, f.customers].map((x) => x.join("+")).join("|")} className="grid grid-flow-row-dense gap-3 md:grid-cols-2 xl:grid-cols-4">
            <RateTable
              no="1.1"
              title="Turnover Rate · ประเภทรถ"
              first="ประเภทรถ"
              rows={report.rate}
              months={monthHead}
              chart={
                <TypeTrendChart
                  rows={report.rate}
                  closed={report.closed}
                  metric="turnover"
                  mainTitle="%Turn Over รายเดือน แยกประเภทรถ"
                  fleet={fleet}
                  summary={report.rate.map((r) => r.rate)}
                />
              }
            />
            <YearlyTable report={report} filtered={activeCount > 0} />
            <RetentionTable
              no="2.1"
              tone="newjoin"
              title="New Joiner Retention · ประเภทรถ"
              first="ประเภทรถ"
              rows={report.newJoiner}
              months={monthHead}
              kind="new"
              chart={
                <TypeTrendChart
                  rows={report.newJoiner}
                  closed={report.closed}
                  metric="retention"
                  mainTitle="%New Joiner Retention รายเดือน (ยังอยู่ ÷ เริ่มงานแล้ว)"
                  fleet={fleet}
                  summary={report.newJoiner.map((r) => r.retention)}
                />
              }
            />
            <RetentionTable
              no="3.1"
              tone="existing"
              title={`Existing Retention · ฐาน 31 ธ.ค. ${String(be - 1).slice(2)}`}
              first="ประเภทรถ"
              rows={report.existing}
              months={monthHead}
              kind="existing"
              year={report.year}
              chart={
                <TypeTrendChart
                  rows={report.existing}
                  closed={report.closed}
                  metric="retention"
                  mainTitle={`%Existing Employee Retention รายเดือน (ฐาน ณ 31 ธ.ค. ${String(be - 1).slice(2)})`}
                  fleet={fleet}
                  summary={report.existing.map((r) => r.retention)}
                />
              }
            />

            <CategoryMonthly
              blocks={[report.categories.mixer, report.categories.other]}
              months={monthHead}
              chart={<CategoryMonthlyChart blocks={[report.categories.mixer, report.categories.other]} closed={report.closed} mixerOnly={mixerOnly} />}
            />
            <CategoryByType report={report} />
            <ExitCountTable
              no="4.3"
              title="ออกเอง (Voluntary)"
              label="ออกเอง"
              rows={report.voluntary}
              months={monthHead}
              note="รวมหายไปไม่แจ้ง"
              chart={<ExitCountChart rows={report.voluntary} closed={report.closed} label="ออกเอง" />}
            />
            <ExitCountTable
              no="4.4"
              title="ให้ออก (Involuntary)"
              label="ให้ออก"
              rows={report.involuntary}
              months={monthHead}
              note={report.untyped ? `ยังไม่ระบุประเภทการออก ${trNum(report.untyped)} คน (ไม่อยู่ในตาราง 4.3 / 4.4)` : undefined}
              chart={<ExitCountChart rows={report.involuntary} closed={report.closed} label="ให้ออก" />}
            />
            <BandTable
              no="5.1"
              title="อายุงานตอนลาออก × ประเภทรถ (ทั้งปี)"
              first="ประเภทรถ"
              blocks={[["", report.tenureByType]]}
              chart={<BandShareChart rows={report.tenureByType} />}
            />
            <TenureTile report={report} months={monthHead} mixerOnly={mixerOnly} />
          </div>
        </div>
      </CompactCtx.Provider>
    </ViewCtx.Provider>
  );
}

/* ------------------------------------------------------------------ ภาพรวม */

function KpiGroup({ tone, cols, items }: { tone: Tone; cols: string; items: { label: string; value: string; accent?: boolean }[] }) {
  return (
    <div className={`grid gap-px bg-(--dash-grid) ${cols}`}>
      {items.map((x) => (
        <div key={x.label} className="flex flex-col">
          <p
            className={`flex min-h-8 flex-1 items-center justify-center px-1.5 py-1 text-center text-11-5 leading-tight font-bold ${x.accent ? "text-[#00ffff]" : "text-white"}`}
            style={{ background: TONE[tone] }}
          >
            {x.label}
          </p>
          <p className="bg-(--xl-kpi) px-2 py-1.5 text-center text-20 leading-none font-bold text-(--xl-kpi-ink) tabular-nums">{x.value}</p>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ ชิ้นตาราง */

/** เนื้อหา ⓘ — “คืออะไร” + สูตรเป็นภาษาคน (+ ตัวอย่าง/หมายเหตุ) */
function Explain({ what, calc, eg, note }: { what: ReactNode; calc?: ReactNode; eg?: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p>{what}</p>
      {calc ? (
        <p>
          <span className="font-semibold">คำนวณจาก</span> {calc}
        </p>
      ) : null}
      {eg ? <p className="opacity-80">เช่น {eg}</p> : null}
      {note ? <p className="opacity-80">{note}</p> : null}
    </div>
  );
}

function XlTable({
  no,
  title,
  tone = "turnover",
  source = "system",
  monthsLabel,
  note,
  chart,
  wide,
  extra,
  info,
  children,
}: {
  no: string;
  title: string;
  /** ⓘ ข้างชื่อช่อง — อธิบายสั้น ๆ ว่าตัวเลข/% คิดจากอะไร (`<Explain>`) */
  info?: ReactNode;
  tone?: Tone;
  source?: "system" | "file";
  /** ป้ายเหนือคอลัมน์รายเดือน (เช่น “%Turn Over รายเดือน”) */
  monthsLabel?: string;
  /** แสดงเฉพาะมุมมองตาราง */
  note?: ReactNode;
  /** มุมมองกราฟ — มี = ขึ้นปุ่มสลับ กราฟ | ตาราง */
  chart?: ReactNode;
  /** กว้างสองคอลัมน์ของ grid (ตารางความร้อน) */
  wide?: boolean;
  /** ตัวเลือกเพิ่มที่หัวช่อง */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const page = useContext(ViewCtx);
  const [own, setOwn] = useState<{ view: View; stamp: number } | null>(null);
  /* โฟกัส = เปิดช่องนี้เป็นกล่องใหญ่ · null = ปิด · ค่าเริ่มตามมุมมองของช่องตอนกด สลับในกล่องไม่กระทบช่อง */
  const [focus, setFocus] = useState<View | null>(null);
  const view = chart ? (own && own.stamp === page.stamp ? own.view : page.view) : "table";
  /* ตารางมี 12 เดือน — เปิดเป็นตารางแล้วขยายเต็มแถว */
  const span = view === "table" ? "md:col-span-2 xl:col-span-4" : wide ? "md:col-span-2" : "";
  const table = (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-12-5 tabular-nums">{children}</table>
    </div>
  );
  const sourceBadge = (
    <span className="flex-none rounded-full bg-white/15 px-1.5 py-px text-10-5 font-medium ring-1 ring-white/25 ring-inset">
      {source === "file" ? "ไฟล์ HR" : "ระบบ"}
    </span>
  );
  return (
    <section
      aria-label={`${no} ${title}`}
      className={`${span} flex min-w-0 flex-col overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface) shadow-(--dash-shadow)`}
    >
      <div className="flex items-center gap-2 px-2.5 py-1.5 text-white" style={{ background: TONE[tone] }}>
        <h4 className="min-w-0 truncate text-12-5 font-bold">
          <button
            type="button"
            onClick={() => setFocus(view)}
            title={`${no} | ${title} — กดเพื่อดูแบบขยาย`}
            className="max-w-full cursor-pointer truncate text-left hover:underline hover:underline-offset-2"
          >
            <span className="tabular-nums opacity-80">{no}</span> {title}
          </button>
        </h4>
        {info ? (
          <InfoTip label={`${no} ${title} คิดจากอะไร`} onDark>
            {info}
          </InfoTip>
        ) : null}
        <span className="flex-1" />
        {monthsLabel && view === "table" ? <span className="hidden text-11-5 font-semibold text-white/85 lg:inline">{monthsLabel}</span> : null}
        {extra}
        {sourceBadge}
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
        <div className="flex-1 px-3 pt-2.5 pb-2">{chart}</div>
      ) : (
        <>
          {table}
          {note ? <p className="border-t border-(--dash-grid) px-3 py-1.5 text-11-5 text-(--dash-mut)">{note}</p> : null}
        </>
      )}

      {focus ? (
        <ModalShell title={`${no} | ${title}`} subtitle={monthsLabel} onClose={() => setFocus(null)} width="1440px" tone="plain">
          {/* กล่องถูก portal ไป body — ห่อ `.dash` ใหม่ให้ได้สี/ตัวแปรของแดชบอร์ด · กราฟเต็มรูป (แผงข้าง + คำอธิบาย) */}
          <div className="dash -m-5 flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-white" style={{ background: TONE[tone] }}>
              <span className="text-12-5 font-bold">{focus === "chart" ? "มุมมองกราฟ" : (monthsLabel ?? "ตาราง")}</span>
              <span className="ml-auto flex items-center gap-2">
                {extra}
                {sourceBadge}
                {chart ? <Seg label="มุมมองในกล่อง" value={focus} options={VIEW_OPTS} onChange={setFocus} onDark /> : null}
              </span>
            </div>
            {focus === "chart" && chart ? (
              <CompactCtx.Provider value={false}>
                <div className="rounded-xl border border-(--dash-ring) bg-(--dash-surface) p-4">{chart}</div>
              </CompactCtx.Provider>
            ) : (
              <div className="overflow-hidden rounded-xl border border-(--dash-ring) bg-(--dash-surface)">{table}</div>
            )}
            {note ? <p className="text-12 text-(--dash-mut)">{note}</p> : null}
            {info ? <div className="rounded-lg bg-(--dash-sunken) px-3 py-2 text-12 text-(--dash-ink-2) ring-1 ring-(--dash-ring) ring-inset">{info}</div> : null}
          </div>
        </ModalShell>
      ) : null}
    </section>
  );
}

const cell = "border border-(--dash-grid) px-2 py-1.5";

function H({
  children,
  tone,
  left,
  rowSpan,
  colSpan,
  style,
}: {
  children?: ReactNode;
  tone: Tone;
  left?: boolean;
  rowSpan?: number;
  colSpan?: number;
  style?: CSSProperties;
}) {
  return (
    <th
      rowSpan={rowSpan}
      colSpan={colSpan}
      className={`${cell} border-white/15 text-12 leading-snug font-bold whitespace-pre-line text-white ${left ? "sticky left-0 z-10 min-w-36 text-left" : "text-center"}`}
      style={{ background: TONE[tone], ...style }}
    >
      {children}
    </th>
  );
}

function N({ children, strong }: { children: ReactNode; strong?: boolean }) {
  return <td className={`${cell} text-right whitespace-nowrap ${strong ? "font-bold text-(--dash-ink)" : "text-(--dash-ink-2)"}`}>{children}</td>;
}

function Name({ children, total }: { children: ReactNode; total?: boolean }) {
  return (
    <td
      className={`${cell} sticky left-0 z-[1] whitespace-nowrap ${total ? "bg-(--xl-total) font-bold" : "bg-(--dash-surface) font-medium"} text-(--dash-ink)`}
    >
      {children}
    </td>
  );
}

/** แถว: แถว “รวม” พื้นฟ้าอ่อนตัวหนา · แถวหัวกลุ่ม (ไม่มีตัวเลข) ตัวเอียง */
function Row({ total, children }: { total?: boolean; children: ReactNode }) {
  return <tr className={total ? "bg-(--xl-total) font-bold [&>td]:text-(--dash-ink)" : "transition-colors hover:bg-(--dash-hover)"}>{children}</tr>;
}

function GroupRow({ name, span }: { name: string; span: number }) {
  return (
    <tr>
      <td colSpan={span} className={`${cell} bg-(--dash-sunken) font-bold text-(--dash-ink)`}>
        {name}
      </td>
    </tr>
  );
}

const isTotal = (r: { name: string }) => r.name === "รวม";

/* ------------------------------------------------------------------ 1 Turnover */

function RateTable({
  no,
  title,
  first,
  rows,
  months,
  chart,
}: {
  no: string;
  title: string;
  first: string;
  rows: TrRateRow[];
  months: string[];
  chart?: ReactNode;
}) {
  return (
    <XlTable
      no={no}
      title={title}
      monthsLabel="%Turn Over รายเดือน"
      chart={chart}
      info={
        <Explain
          what="% พนักงานที่ลาออก เทียบกับจำนวนพนักงานที่มี"
          calc="ลาออกในเดือน ÷ พนักงานเฉลี่ย (ต้นเดือน + ปลายเดือน) ÷ 2"
          eg="ต้นเดือน 100 ปลายเดือน 96 ลาออก 6 คน → 6 ÷ 98 = 6.1%"
          note="สะสม = ลาออกทั้งปี ÷ พนักงานเฉลี่ยทั้งปี · Avg. YTD = ค่าเฉลี่ยของ % รายเดือน · ไม่นับย้ายไปรถร่วม/พจส. · คิดเฉพาะเดือนที่ปิดแล้ว"
        />
      }
    >
      <thead>
        <tr>
          <H tone="turnover" left>
            {first}
          </H>
          <H tone="turnover">{"พนักงานเฉลี่ย\nต้นเดือน"}</H>
          <H tone="turnover">{"พนักงานเฉลี่ย\nปลายเดือน"}</H>
          <H tone="turnover">{"ลาออก\nสะสม"}</H>
          <H tone="turnover">{"Turnover Rate\nสะสม (%)"}</H>
          <H tone="turnover">{"Avg. YTD\n(%)"}</H>
          {months.map((m) => (
            <H key={m} tone="turnover">
              {m}
            </H>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <Row key={r.name} total={isTotal(r)}>
            <Name total={isTotal(r)}>{r.name}</Name>
            <N>{trNum(r.start)}</N>
            <N>{trNum(r.end)}</N>
            <N strong>{trNum(r.exits)}</N>
            <N strong>{trPct(r.rate, 0)}</N>
            <N>{trPct(r.avg, 0)}</N>
            {r.months.map((v, i) => (
              <N key={i}>{trPct(v, isTotal(r) ? 1 : 0)}</N>
            ))}
          </Row>
        ))}
      </tbody>
    </XlTable>
  );
}

function YearlyTable({ report, filtered }: { report: TrReport; filtered?: boolean }) {
  return (
    <XlTable
      no="1.2"
      info={
        <Explain
          what="% Turnover รายเดือน เทียบแต่ละปี"
          calc="สูตรเดียวกับ 1.1 (ลาออกในเดือน ÷ พนักงานเฉลี่ยต้น–ปลายเดือน)"
          note="ปีก่อน 2569 ใช้ตัวเลขจากไฟล์ HR · ตั้งแต่ 2569 คิดจากระบบ · ค่าเฉลี่ย = เฉลี่ย % ของเดือนที่ปิดแล้ว"
        />
      }
      title={filtered ? "%Turn Over รายเดือน · เฉพาะที่กรอง" : "%Turn Over เทียบรายปี (ทุกประเภทรถ)"}
      source={report.yearly.some((y) => y.source === "file") ? "file" : "system"}
      tone="blue"
      note={
        filtered
          ? "กรองแล้วเหลือเฉพาะปีที่ระบบคิด (ตั้งแต่ 2569) — ปีก่อนหน้ามาจากไฟล์ HR ซึ่งเป็นภาพรวมทั้งบริษัท แยกสาขา/ประเภทรถ/ลูกค้าไม่ได้"
          : "ตั้งแต่ปี 2569 คิดจากระบบ · ปีก่อนหน้าจากไฟล์ HR (ระบบไม่มีฐานพนักงานย้อนหลัง)"
      }
      chart={<YearlyChart yearly={report.yearly} />}
    >
      <thead>
        <tr>
          <H tone="blue" left>
            ปี
          </H>
          {TR_MONTHS.map((m) => (
            <H key={m} tone="blue">
              {m}
            </H>
          ))}
          <H tone="blue">เฉลี่ย</H>
        </tr>
      </thead>
      <tbody>
        {report.yearly.map((y) => (
          <Row key={y.year}>
            <td className={`${cell} sticky left-0 z-[1] bg-(--xl-total) font-medium whitespace-nowrap text-(--dash-ink)`}>
              ปี {y.year}
              {y.source === "system" ? <span className="ml-1.5 text-11 font-normal text-(--dash-mut)">(ระบบ)</span> : null}
            </td>
            {y.months.map((v, i) => (
              <N key={i}>{trPct(v, 1)}</N>
            ))}
            <N strong>{trPct(y.avg, 1)}</N>
          </Row>
        ))}
      </tbody>
    </XlTable>
  );
}

/* ------------------------------------------------------------------ 2–3 Retention */

function RetentionTable({
  no,
  tone,
  title,
  first,
  rows,
  months,
  kind,
  year,
  chart,
}: {
  no: string;
  tone: Tone;
  title: string;
  first: string;
  rows: TrRetentionRow[];
  months: string[];
  kind: "new" | "existing";
  year?: number;
  chart?: ReactNode;
}) {
  const heads =
    kind === "new"
      ? ["พนักงาน\nเข้าในปี", "พนักงาน\nคงเหลือ", "ลาออก\nสะสม", "%Turn Over\nAvg. (%)", "Retention YTD\n(%)"]
      : [`Existing ${(year ?? 0) - 1}`, "พนักงานคงเหลือ\nปัจจุบัน", "ลาออก\nสะสม", "Turnover Rate\nAvg. YTD (%)", "Retention YTD\n(%)"];
  return (
    <XlTable
      no={no}
      title={title}
      tone={tone}
      monthsLabel={kind === "new" ? "%New Joiner Retention รายเดือน" : "%Existing Employee Retention รายเดือน"}
      info={
        kind === "new" ? (
          <Explain
            what="% คนที่เข้างานในปีนี้ แล้วยังทำงานอยู่"
            calc="คนเข้าใหม่ที่ยังอยู่ ณ สิ้นเดือน ÷ คนเข้าใหม่ที่เริ่มงานแล้วถึงเดือนนั้น"
            eg="เข้าใหม่ถึง มี.ค. 50 คน ยังอยู่ 40 → 80%"
            note="ยิ่งสูงยิ่งดี · %Turn Over Avg. = เฉลี่ย % ลาออกรายเดือนของกลุ่มนี้"
          />
        ) : (
          <Explain
            what={`% พนักงานเดิม (มีอยู่ ณ 31 ธ.ค. ${(year ?? 0) - 1 + 543}) ที่ยังทำงานอยู่`}
            calc={`คนเดิมที่ยังอยู่ ณ สิ้นเดือน ÷ จำนวน ณ 31 ธ.ค. ${(year ?? 0) - 1 + 543}`}
            eg="ฐาน 600 คน สิ้น มี.ค. ยังอยู่ 570 → 95%"
            note="ยิ่งสูงยิ่งดี · ไม่นับคนที่ย้ายไปรถร่วม/พจส."
          />
        )
      }
      chart={chart}
    >
      <thead>
        <tr>
          <H tone={tone} left>
            {first}
          </H>
          {heads.map((h) => (
            <H key={h} tone={tone}>
              {h}
            </H>
          ))}
          {months.map((m) => (
            <H key={m} tone={tone}>
              {m}
            </H>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <Row key={r.name} total={isTotal(r)}>
            <Name total={isTotal(r)}>{r.name}</Name>
            <N>{trNum(r.base)}</N>
            <N>{trNum(r.remain)}</N>
            <N strong>{trNum(r.exits)}</N>
            <N>{trPct(r.turnover, kind === "existing" ? 1 : 0)}</N>
            <N strong>{trPct(r.retention, 0)}</N>
            {r.months.map((v, i) => (
              <N key={i}>{trPct(v, 0)}</N>
            ))}
          </Row>
        ))}
      </tbody>
    </XlTable>
  );
}

/* ------------------------------------------------------------------ 4 สาเหตุ */

function CategoryMonthly({ blocks, months, chart }: { blocks: TrCategoryBlock[]; months: string[]; chart?: ReactNode }) {
  const grand = {
    total: blocks.reduce((s, b) => s + b.total, 0),
    months: months.map((_, i) => blocks.reduce((s, b) => s + b.months[i], 0)),
  };
  const span = 3 + months.length * 2;
  const pair = (n: number, of: number, i: number) => (
    <Fragment key={i}>
      <N>{n ? trNum(n) : "-"}</N>
      <N>{n && of ? trPct(n / of, 0) : "-"}</N>
    </Fragment>
  );
  return (
    <XlTable
      no="4.1"
      info={
        <Explain
          what="จำนวนคนลาออก แยกตามหมวดสาเหตุ (ตามอักษรนำของรหัสสาเหตุ)"
          calc="% = คนออกด้วยหมวดนี้ ÷ คนออกทั้งหมดของกลุ่มในเดือนนั้น"
          eg="Mixer ออก 10 คน เป็นหมวด A 4 คน → 40%"
        />
      }
      title="สาเหตุการลาออกหลัก รายเดือน"
      tone="blue"
      monthsLabel="จำนวน / % ต่อเดือน"
      note="หมวดตามอักษรนำของรหัสสาเหตุ (Reason Code Master) · % = สัดส่วนต่อผู้ลาออกของกลุ่มในเดือนนั้น"
      chart={chart}
    >
      <thead>
        <tr>
          <H tone="blue" left rowSpan={2}>
            หมวดสาเหตุ
          </H>
          <H tone="blue" rowSpan={2}>
            {"ลาออก\nสะสม"}
          </H>
          <H tone="blue" rowSpan={2}>
            % สะสม
          </H>
          {months.map((m) => (
            <H key={m} tone="blue" colSpan={2}>
              {m}
            </H>
          ))}
        </tr>
        <tr>
          {months.map((m) => (
            <Fragment key={m}>
              <H tone="blue">คน</H>
              <H tone="blue">%</H>
            </Fragment>
          ))}
        </tr>
      </thead>
      <tbody>
        {blocks.map((b) => (
          <Fragment key={b.name}>
            <GroupRow name={b.name} span={span} />
            {b.rows.map((r) => (
              <Row key={r.name}>
                <Name>{r.name}</Name>
                <N strong>{trNum(r.total)}</N>
                <N>{b.total ? trPct(r.total / b.total, 0) : "-"}</N>
                {r.months.map((v, i) => pair(v, b.months[i], i))}
              </Row>
            ))}
            <Row total>
              <Name total>รวม</Name>
              <N strong>{trNum(b.total)}</N>
              <N>{b.total ? "100%" : "-"}</N>
              {b.months.map((v, i) => pair(v, v, i))}
            </Row>
          </Fragment>
        ))}
        <Row total>
          <Name total>รวมทั้งหมด</Name>
          <N strong>{trNum(grand.total)}</N>
          <N>{grand.total ? "100%" : "-"}</N>
          {grand.months.map((v, i) => pair(v, v, i))}
        </Row>
      </tbody>
    </XlTable>
  );
}

function CategoryByType({ report }: { report: TrReport }) {
  const labels = report.categories.labels;
  return (
    <XlTable
      no="4.2"
      title="สาเหตุการลาออกหลัก × ประเภทรถ (ทั้งปี)"
      tone="blue"
      monthsLabel="%Turn Over All"
      chart={<CategoryShareChart report={report} />}
      wide
      info={
        <Explain
          what="สัดส่วนสาเหตุการลาออกของแต่ละประเภทรถ ทั้งปี"
          calc="คนออกด้วยหมวดนี้ ÷ คนออกทั้งหมดของประเภทรถนั้น (แต่ละแถวรวมกัน = 100%)"
        />
      }
    >
      <thead>
        <tr>
          <H tone="blue" left>
            ประเภทรถ
          </H>
          <H tone="blue">{"ลาออก\nสะสม"}</H>
          {labels.map((c) => (
            <H key={c.key} tone="blue">{`${c.key}\n${c.label}`}</H>
          ))}
        </tr>
      </thead>
      <tbody>
        {report.categoryByType.map((r) => (
          <Row key={r.name} total={isTotal(r)}>
            <Name total={isTotal(r)}>{r.name}</Name>
            <N strong>{trNum(r.total)}</N>
            {r.pct.map((v, i) => (
              <N key={i}>{v ? trPct(v, 0) : "-"}</N>
            ))}
          </Row>
        ))}
      </tbody>
    </XlTable>
  );
}

function ExitCountTable({
  no,
  title,
  label,
  rows,
  months,
  note,
  chart,
}: {
  no: string;
  title: string;
  label: string;
  rows: TrCountRow[];
  months: string[];
  note?: string;
  chart?: ReactNode;
}) {
  return (
    <XlTable
      no={no}
      title={title}
      tone="blue"
      monthsLabel={`จำนวนพนักงานลาออก : ${label}`}
      note={note}
      chart={chart}
      info={
        <Explain
          what={`จำนวนคนที่${label} แยกตามประเภทรถ รายเดือน (นับถึงวันนี้)`}
          calc={`Turnover Rate สะสม = คน${label}ทั้งปี ÷ พนักงานเฉลี่ยทั้งปีของประเภทรถนั้น`}
        />
      }
    >
      <thead>
        <tr>
          <H tone="blue" left>
            ประเภทรถ
          </H>
          <H tone="blue">{`${label}\nสะสม`}</H>
          <H tone="blue">{"Turnover Rate\nสะสม (%)"}</H>
          {months.map((m) => (
            <H key={m} tone="blue">
              {m}
            </H>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <Row key={r.name} total={isTotal(r)}>
            <Name total={isTotal(r)}>{r.name}</Name>
            <N strong>{trNum(r.total)}</N>
            <N>{trPct(r.rate, 0)}</N>
            {r.months.map((v, i) => (
              <N key={i}>{trNum(v)}</N>
            ))}
          </Row>
        ))}
      </tbody>
    </XlTable>
  );
}

/* ------------------------------------------------------------------ 5 อายุงาน */

function BandTable({ no, title, first, blocks, chart }: { no: string; title: string; first: string; blocks: [string, TrBandRow[]][]; chart?: ReactNode }) {
  const span = 2 + TR_TENURE_BANDS.length;
  return (
    <XlTable
      no={no}
      title={title}
      tone="blue"
      monthsLabel="% ของผู้ลาออกในแถว"
      chart={chart}
      wide
      info={
        <Explain
          what="คนที่ลาออก ทำงานมานานแค่ไหนก่อนออก"
          calc="คนออกในช่วงอายุงานนี้ ÷ คนออกทั้งหมดของประเภทรถนั้น (แต่ละแถวรวม = 100%)"
          note="ช่วง ≤ 90 วันสูง = คนใหม่ออกเร็ว"
        />
      }
    >
      <thead>
        <tr>
          <H tone="blue" left>
            {first}
          </H>
          <H tone="blue">{"ลาออก\nสะสม"}</H>
          {TR_TENURE_BANDS.map((b) => (
            <H key={b} tone="blue">
              {b}
            </H>
          ))}
        </tr>
      </thead>
      <tbody>
        {blocks.map(([name, rows]) => (
          <Fragment key={name}>
            {name ? <GroupRow name={name} span={span} /> : null}
            {rows.map((r) => (
              <Row key={r.name} total={isTotal(r)}>
                <Name total={isTotal(r)}>{r.name}</Name>
                <N strong>{trNum(r.exits)}</N>
                {r.pct.map((v, i) => (
                  <td
                    key={i}
                    className={`${cell} text-right whitespace-nowrap ${!isTotal(r) && v ? "bg-(--xl-hit) text-(--dash-ink)" : "text-(--dash-ink-2)"}`}
                  >
                    {v ? trPct(v, 0) : "-"}
                  </td>
                ))}
              </Row>
            ))}
          </Fragment>
        ))}
      </tbody>
    </XlTable>
  );
}

const WHO = [
  { value: "all", label: "All" },
  { value: "newbie", label: "Newbie" },
] as const;

/** 5.2 All | 5.3 Newbie — ช่องเดียว สลับที่หัวช่อง (ใช้ได้ทั้งกราฟและตาราง) */
function TenureTile({ report, months, mixerOnly }: { report: TrReport; months: string[]; mixerOnly: boolean }) {
  const [who, setWho] = useState<(typeof WHO)[number]["value"]>("all");
  const data = report.tenureMonthly[who];
  return (
    <TenureMonthlyTable
      no={who === "all" ? "5.2" : "5.3"}
      title={`อายุงานผู้ลาออก รายเดือน${who === "newbie" ? " [Newbie]" : ""}`}
      data={data}
      months={months}
      mixerOnly={mixerOnly}
      extra={<Seg label="กลุ่มผู้ลาออก" value={who} options={WHO} onChange={setWho} onDark />}
      chart={<TenureMonthlyChart key={who} data={data} closed={report.closed} mixerOnly={mixerOnly} />}
    />
  );
}

function TenureMonthlyTable({
  no,
  title,
  data,
  months,
  mixerOnly,
  chart,
  extra,
}: {
  no: string;
  title: string;
  data: TrTenureMonthly;
  months: string[];
  mixerOnly: boolean;
  chart?: ReactNode;
  extra?: ReactNode;
}) {
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const [first, second] = trSplit(mixerOnly);
  const totals = {
    mixer: months.map((_, i) => sum(data.rows.map((r) => r.mixer[i]))),
    other: months.map((_, i) => sum(data.rows.map((r) => r.other[i]))),
  };
  const v = (n: number) => (n ? trNum(n) : "-");
  return (
    <XlTable
      no={no}
      title={title}
      tone="blue"
      monthsLabel={`จำนวนคน ต่อเดือน · ${first} / ${second}${mixerOnly ? "" : " (รวม Feedmill · Coldchain)"}`}
      chart={chart}
      extra={extra}
      info={
        <Explain
          what="จำนวนคนลาออกแต่ละเดือน แยกตามอายุงานตอนออก (นับเป็นคน ไม่ใช่ %)"
          note={`All = ผู้ลาออกทั้งหมด · Newbie = เฉพาะคนที่เริ่มงานในปีนี้${mixerOnly ? "" : " · Trailer รวม Feedmill และ Coldchain"}`}
        />
      }
    >
      <thead>
        <tr>
          <H tone="blue" left rowSpan={2}>
            อายุงานตอนลาออก
          </H>
          <H tone="blue" rowSpan={2}>
            {"ลาออก\nสะสม"}
          </H>
          <H tone="blue" rowSpan={2}>
            % สะสม
          </H>
          {[...months, "รวม"].map((m) => (
            <H key={m} tone="blue" colSpan={2}>
              {m}
            </H>
          ))}
        </tr>
        <tr>
          {[...months, "รวม"].map((m) => (
            <Fragment key={m}>
              <H tone="blue">{first}</H>
              <H tone="blue">{second}</H>
            </Fragment>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((r) => (
          <Row key={r.band}>
            <Name>{r.band}</Name>
            <N strong>{trNum(r.total)}</N>
            <N>{data.total ? trPct(r.total / data.total, 0) : "-"}</N>
            {months.map((_, i) => (
              <Fragment key={i}>
                <N>{v(r.mixer[i])}</N>
                <N>{v(r.other[i])}</N>
              </Fragment>
            ))}
            <N strong>{v(sum(r.mixer))}</N>
            <N strong>{v(sum(r.other))}</N>
          </Row>
        ))}
        <Row total>
          <Name total>รวม</Name>
          <N strong>{trNum(data.total)}</N>
          <N>{data.total ? "100%" : "-"}</N>
          {months.map((_, i) => (
            <Fragment key={i}>
              <N>{v(totals.mixer[i])}</N>
              <N>{v(totals.other[i])}</N>
            </Fragment>
          ))}
          <N strong>{v(sum(totals.mixer))}</N>
          <N strong>{v(sum(totals.other))}</N>
        </Row>
        <Row total>
          <Name total>{`รวม (${first} + ${second})`}</Name>
          <N strong>{trNum(data.total)}</N>
          <N> </N>
          {months.map((_, i) => (
            <td key={i} colSpan={2} className={`${cell} text-center`}>
              {v(totals.mixer[i] + totals.other[i])}
            </td>
          ))}
          <td colSpan={2} className={`${cell} text-center`}>
            {v(data.total)}
          </td>
        </Row>
      </tbody>
    </XlTable>
  );
}
