"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { BookOpenCheck, Building2, ChevronDown, Factory, ListFilter, Medal, X } from "lucide-react";

import { SearchField, Select } from "@/components/ui/field";
import { SegmentedControl } from "@/components/ui/summary-panel";
import { TablePager, usePaged } from "@/components/ui/table-pager";
import { XlsxExportButton } from "@/components/ui/xlsx-export-button";

import {
  KPIS,
  MONTHS,
  SITES,
  TIERS,
  awardData,
  awardYears,
  baht,
  currentAwardYear,
  inContention,
  monthState,
  securedSummary,
  summarize,
  type AwardDriver,
  type AwardRosterDriver,
  type AwardSite,
  type MonthState,
  type TierKey,
} from "../_lib/award";
import { monthExport, yearExport } from "../_lib/export";
import { KpiCell, MARK_LABEL, ShareBar, TierDot, tone, type Tone } from "./art";
import { AwardCards, AwardTable, type AwardRow } from "./award-table";
import s from "./award.module.css";
import { CriteriaDrawer } from "./criteria-drawer";
import { DriverDrawer } from "./driver-drawer";

/**
 * หน้ารางวัล พจส. — หน้าเดียวจบ ไม่มีแท็บ (Bew 23 ธ.ค. 2569)
 * ตัวเลขสรุป (กดเพื่อกรอง) → ตัวกรอง → ตารางเดียว: 10 เดือน | รายข้อของเดือนที่เลือก | ทั้งปี
 * · เปิดมาเป็นเดือนล่าสุดเสมอ · ตัวเลขสรุปนับจากตัวกรองกลุ่มงาน ไม่ขยับตามตัวกรองผล
 */

type MonthFilter = Exclude<MonthState, "none">;
/** ดูใคร: ทุกคน · เฉพาะคนที่ยังลุ้น (ระดับที่ลุ้น) · เฉพาะคนที่มีสิทธิ์แล้ว (ระดับที่ได้จากเดือนที่ผ่านจริง) */
type Scope = "all" | "open" | "secured";
type YearFilter = TierKey | "open" | "out" | "none";

const ALL = "all";
/** หน้าละ 50 คน (Bew 21 ธ.ค. 2569) */
const PAGE_SIZE = 50;
const LATEST = MONTHS.length - 1;

const YEAR_LABEL: Record<"open" | "out" | "none", string> = {
  open: "รอผลเดือนสุดท้าย",
  out: "หมดสิทธิ์",
  none: "ไม่ถึงเกณฑ์",
};
const SCOPE_LABEL: Record<Scope, string> = {
  all: "ดูทั้งหมด",
  open: "เฉพาะลุ้นรางวัล",
  secured: "เฉพาะผู้มีสิทธิ์ได้รางวัล",
};
const MONEY_NOTE: Record<Scope, string> = { all: "นับที่ยังลุ้นด้วย", open: "ถ้าได้ตามที่ลุ้น", secured: "ตามสิทธิ์ที่ได้แล้ว" };
const yearLabel = (f: YearFilter) => TIERS.find((t) => t.key === f)?.label ?? YEAR_LABEL[f as "open" | "out" | "none"];

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, "");
const num = (n: number) => n.toLocaleString("th-TH");

function matchYear({ sum: { standing: st, open } }: AwardRow, f: YearFilter): boolean {
  if (f === "open") return st.kind !== "out" && open > 0;
  if (f === "out" || f === "none") return st.kind === f;
  return st.kind === "tier" && st.tier.key === f;
}

/** ตัวเลือกดรอปดาวน์ + จำนวนคน เรียงคนมากก่อน · ค่าว่าง (`-`) ไปท้ายสุด */
function countOptions(rows: AwardDriver[], key: (d: AwardDriver) => string, allLabel: string) {
  const n = new Map<string, number>();
  for (const d of rows) n.set(key(d), (n.get(key(d)) ?? 0) + 1);
  const list = [...n].sort((a, b) => Number(a[0] === "-") - Number(b[0] === "-") || b[1] - a[1] || a[0].localeCompare(b[0], "th"));
  return [
    { value: ALL, label: `${allLabel} (${rows.length})` },
    ...list.map(([v, c]) => ({ value: v, label: `${v === "-" ? "ไม่ระบุ" : v} (${c})` })),
  ];
}

/** roster = พจส. ที่ปฏิบัติงาน + รับรถแล้ว */
export function AwardView({ roster }: { roster: AwardRosterDriver[] }) {
  const [year, setYear] = useState(() => currentAwardYear());
  const [site, setSite] = useState<AwardSite>("lkb");
  const [focus, setFocus] = useState(LATEST);
  const [query, setQuery] = useState("");
  const [branch, setBranch] = useState("");
  const [position, setPosition] = useState(ALL);
  const [customer, setCustomer] = useState("");
  const [plant, setPlant] = useState("");
  const [monthFilter, setMonthFilter] = useState<MonthFilter | null>(null);
  const [yearFilter, setYearFilter] = useState<YearFilter | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [open, setOpen] = useState<{ code: string; month: number } | null>(null);
  const [criteria, setCriteria] = useState(false);
  /** มือถือ: กาง/พับ — จอใหญ่เห็นตลอด */
  const [showFilters, setShowFilters] = useState(false);
  const [showYear, setShowYear] = useState(false);
  const listTop = useRef<HTMLDivElement>(null);
  const q = norm(useDeferredValue(query));

  const data = useMemo(() => awardData(roster, year), [roster, year]);
  const siteInfo = SITES.find((x) => x.id === site)!;
  const published = data.publishedThrough[site];
  const draft = focus > published;
  const mo = MONTHS[focus];

  const base = useMemo(
    () => data.drivers.filter((d) => d.site === site && (!branch || d.branch === branch)),
    [data.drivers, site, branch],
  );
  const byPosition = useMemo(() => (position === ALL ? base : base.filter((d) => d.position === position)), [base, position]);
  const customerOptions = useMemo(() => countOptions(byPosition, (d) => d.fleet, "ทุกลูกค้า"), [byPosition]);
  const plantOptions = useMemo(
    () => countOptions(customer ? byPosition.filter((d) => d.fleet === customer) : byPosition, (d) => d.plant, "ทุกแพล้นท์"),
    [byPosition, customer],
  );

  /* กลุ่มที่ดูอยู่ (ก่อนกรองผล) — ฐานของตัวเลขสรุปและตัวเลขบนหัวตาราง */
  const everyone = useMemo<AwardRow[]>(
    () =>
      byPosition
        .filter(
          (d) =>
            (!customer || d.fleet === customer) &&
            (!plant || d.plant === plant) &&
            (!q || norm(`${d.name} ${d.code} ${d.plate} ${d.fleet} ${d.plant}`).includes(q)),
        )
        .map((d) => ({ d, sum: summarize(d) })),
    [byPosition, customer, plant, q],
  );

  const byScope = useMemo<Record<Scope, AwardRow[]>>(
    () => ({
      all: everyone,
      open: everyone.filter((r) => inContention(r.sum)),
      secured: everyone.flatMap(({ d }) => {
        const sum = securedSummary(d);
        return sum ? [{ d, sum }] : [];
      }),
    }),
    [everyone],
  );
  const group = byScope[scope];

  const passByMonth = useMemo(
    () => MONTHS.map((_, i) => group.filter(({ d }) => monthState(d.months[i]) === "pass").length),
    [group],
  );
  const monthCounts = useMemo(() => {
    const c = { pass: 0, fail: 0, pending: 0, none: 0 };
    for (const { d } of group) c[monthState(d.months[focus])]++;
    return c;
  }, [group, focus]);
  const failByKpi = useMemo(
    () => KPIS.map((_, i) => group.filter(({ d }) => d.months[focus]?.k[i] === "fail").length),
    [group, focus],
  );
  const yearCount = useMemo(() => {
    const keys: YearFilter[] = [...TIERS.map((t) => t.key), "open", "out", "none"];
    return Object.fromEntries(keys.map((k) => [k, group.filter((r) => matchYear(r, k)).length])) as Record<YearFilter, number>;
  }, [group]);
  const money = TIERS.reduce((n, t) => n + yearCount[t.key] * t.amount, 0);

  const shown = useMemo(
    () =>
      group.filter(
        (r) => (!monthFilter || monthState(r.d.months[focus]) === monthFilter) && (!yearFilter || matchYear(r, yearFilter)),
      ),
    [group, monthFilter, yearFilter, focus],
  );
  const drivers = useMemo(() => shown.map((r) => r.d), [shown]);

  const viewKey = [year, site, branch, position, customer, plant, q, yearFilter, scope, monthFilter, monthFilter && focus].join("|");
  const [paged, scrollRef] = usePaged(shown, viewKey, PAGE_SIZE);
  // เปลี่ยนตัวกรอง = ชุดแถวใหม่ → กลับแถวแรก
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [viewKey, scrollRef]);
  const pager = {
    ...paged,
    go: (n: number) => {
      paged.go(n);
      // มือถือไม่มีกล่องเลื่อนของตาราง — พากลับหัวรายการเอง
      if (window.matchMedia("(max-width: 767px)").matches) listTop.current?.scrollIntoView({ block: "start" });
    },
  };

  const groupFilters = [branch, position !== ALL, customer, plant, scope !== "all"].filter(Boolean).length;
  const filtered = groupFilters + Number(Boolean(monthFilter)) + Number(Boolean(yearFilter));

  function clearFilters() {
    setBranch("");
    setPosition(ALL);
    setCustomer("");
    setPlant("");
    setScope("all");
    setMonthFilter(null);
    setYearFilter(null);
  }
  const toggleMonth = (f: MonthFilter) => setMonthFilter(monthFilter === f ? null : f);
  const toggleYear = (f: YearFilter) => setYearFilter(yearFilter === f ? null : f);

  const openDriver = open ? data.drivers.find((d) => d.code === open.code) : undefined;

  const empty = (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
      <p className="text-14 font-semibold">
        {!data.drivers.length
          ? "ยังไม่มีรายชื่อ พจส. ในปีนี้"
          : monthFilter && group.length && !monthCounts[monthFilter]
            ? `เดือน${mo.full} ไม่มีคนที่${monthFilter === "pending" ? "รอข้อมูล" : MARK_LABEL[monthFilter]}`
            : "ไม่พบ พจส. ตามคำค้นหรือตัวกรองนี้"}
      </p>
      {filtered || query ? (
        <button
          type="button"
          onClick={() => {
            clearFilters();
            setQuery("");
          }}
          className={`${s.press} rounded-lg border border-line-strong px-4 py-2 text-13 font-medium`}
        >
          ล้างตัวกรอง
        </button>
      ) : null}
    </div>
  );

  return (
    <div data-theme="hrs" className={`${s.aw} flex flex-col pb-6`} style={{ background: "transparent" }}>
      <div className="sheet-bleed border-b border-line bg-base-100">
        {/* หัวหน้า */}
        <header className={`${s.head} flex flex-wrap items-center gap-x-4 gap-y-2.5 px-(--sheet-px) py-3`}>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-20 leading-normal font-semibold">รางวัล พจส.</h1>
            <span title="ผล KPI เป็นข้อมูลตัวอย่าง ยังไม่ได้เชื่อมระบบจริง" className={`${s.tag} px-2 py-0.5 text-12 font-medium`}>
              ผล KPI เป็นข้อมูลตัวอย่าง
            </span>
          </div>
          <SegmentedControl
            label="สาขา"
            value={site}
            onChange={(v) => {
              setSite(v);
              clearFilters();
              setOpen(null);
            }}
            options={SITES.map((x) => ({
              value: x.id,
              label: x.label,
              count: data.drivers.filter((d) => d.site === x.id).length,
            }))}
          />
          <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
            <div className="w-32">
              <Select
                label="ปี"
                value={String(year)}
                onChange={(v) => {
                  setYear(Number(v));
                  setFocus(LATEST);
                  setOpen(null);
                }}
                options={awardYears().map((y) => ({ value: String(y), label: `ปี ${y}` }))}
              />
            </div>
            {/* จอใหญ่เลือกเดือนที่หัวตาราง */}
            <div className="min-w-36 flex-1 md:hidden">
              <Select
                label="เดือน"
                value={String(focus)}
                onChange={(v) => setFocus(Number(v))}
                options={MONTHS.map((m, i) => ({ value: String(i), label: `${m.full}${i > published ? " · ร่าง" : ""}` }))}
              />
            </div>
            <button
              type="button"
              onClick={() => setCriteria(true)}
              className={`${s.press} inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-base-100 px-3 text-13 font-medium`}
            >
              <BookOpenCheck size={15} aria-hidden />
              เกณฑ์ KPI
            </button>
            <XlsxExportButton
              label={`Excel เดือน ${mo.short}`}
              name={`รางวัล พจส. ${mo.short} ${year} ${siteInfo.label}`}
              count={drivers.length}
              build={() => monthExport(drivers, focus, siteInfo.label)}
            />
            <XlsxExportButton
              label="Excel ทั้งปี"
              name={`รางวัล พจส. สรุปทั้งปี ${year} ${siteInfo.label}`}
              count={drivers.length}
              build={() => yearExport(drivers, siteInfo.label, scope === "secured")}
            />
          </div>
        </header>

        {/* ตัวเลขสรุป — กดเพื่อกรอง */}
        <div className={`${s.summary} flex flex-col border-t border-line xl:flex-row`}>
          <section aria-label={`ผลเดือน${mo.full}`} className="px-(--sheet-px) py-3 xl:border-r xl:border-line-strong">
            <h2 className="flex items-center gap-2 text-12 font-semibold text-mut">
              ผลเดือน{mo.full}
              {draft ? <span className={`${s.tag} px-1.5`}>ร่าง</span> : null}
            </h2>
            <div className="mt-1 grid grid-cols-3 gap-1.5 sm:flex">
              {(["pass", "fail", "pending"] as const).map((f) => (
                <Figure
                  key={f}
                  label={f === "pass" ? "ผ่าน 7/7" : MARK_LABEL[f]}
                  value={monthCounts[f]}
                  tone={f}
                  on={monthFilter === f}
                  onClick={() => toggleMonth(f)}
                />
              ))}
            </div>
            <ShareBar parts={(["pass", "fail", "pending"] as const).map((f) => ({ tone: f, n: monthCounts[f], label: MARK_LABEL[f] }))} />
          </section>

          <section aria-label={`ผลทั้งปี ${year}`} className="min-w-0 flex-1 border-t border-line px-(--sheet-px) py-3 xl:border-t-0">
            <h2 className="text-12 font-semibold text-mut">
              <button
                type="button"
                aria-expanded={showYear}
                onClick={() => setShowYear(!showYear)}
                className="flex min-h-11 w-full items-center gap-1.5 text-14 md:hidden"
              >
                ผลทั้งปี {year}
                <ChevronDown size={16} aria-hidden className={showYear ? "rotate-180" : ""} />
              </button>
              <span className="hidden md:inline">ทั้งปี {year}</span>
            </h2>
            <div className={`${showYear ? "flex" : "hidden"} mt-1 flex-wrap items-center gap-x-6 gap-y-3 md:flex`}>
              <div className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap">
                {TIERS.map((t) => (
                  <Figure
                    key={t.key}
                    label={t.label}
                    tone={t.key}
                    dot
                    value={yearCount[t.key]}
                    title={`ผ่าน ${t.months} เดือน · ${baht(t.amount)} บาท/คน · รวม ${baht(yearCount[t.key] * t.amount)} บาท`}
                    on={yearFilter === t.key}
                    onClick={() => toggleYear(t.key)}
                  />
                ))}
                {(["open", "out", "none"] as const).map((f) => (
                  <Figure
                    key={f}
                    label={YEAR_LABEL[f]}
                    value={yearCount[f]}
                    tone={f}
                    on={yearFilter === f}
                    onClick={() => toggleYear(f)}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 md:ml-auto">
                <p className="leading-normal">
                  <span className="block text-12 text-mut">เงินรางวัลรวม ({MONEY_NOTE[scope]})</span>
                  <span className="font-display text-18 font-semibold tabular-nums">{baht(money)} บาท</span>
                </p>
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    disabled
                    aria-describedby="aw-confirm-why"
                    className="cursor-not-allowed rounded-lg border border-line-strong bg-base-200 px-3.5 py-1.5 text-13 font-medium text-mut"
                  >
                    ยืนยันผลประจำปี
                  </button>
                  <span id="aw-confirm-why" className="text-12 text-mut">
                    {yearCount.open ? `ยังรอผลเดือนสุดท้าย ${num(yearCount.open)} คน` : "ข้อมูลตัวอย่าง ยังยืนยันไม่ได้"}
                  </span>
                </div>
              </div>
            </div>
            {/* “รอผล” ซ้อนอยู่ในระดับรางวัลแล้ว จึงไม่อยู่ในแถบ */}
            <ShareBar
              parts={[
                ...TIERS.map((x) => ({ tone: x.key, n: yearCount[x.key], label: x.label })),
                ...(["out", "none"] as const).map((f) => ({ tone: f, n: yearCount[f], label: YEAR_LABEL[f] })),
              ]}
            />
          </section>
        </div>

        {/* ตัวกรอง */}
        <div className={`flex flex-wrap items-center gap-2 px-(--sheet-px) py-3 ${s.bar}`}>
          <SearchField
            label="ค้นหา พจส."
            value={query}
            onChange={setQuery}
            placeholder="ค้นหา ชื่อ รหัส ทะเบียนรถ"
            className="min-w-0 flex-1 md:w-64 md:flex-none"
          />
          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters(!showFilters)}
            className={`${s.press} inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-base-100 px-3 text-14 text-ink md:hidden`}
          >
            <ListFilter size={15} aria-hidden />
            ตัวกรอง{groupFilters ? ` (${groupFilters})` : ""}
          </button>
          <div className={`${showFilters ? "flex" : "hidden"} w-full flex-wrap items-center gap-2 md:contents`}>
            {site === "lkb" ? (
              <SegmentedControl
                label="ตำแหน่ง"
                value={position}
                onChange={(v) => {
                  setPosition(v);
                  setCustomer("");
                  setPlant("");
                }}
                options={[
                  { value: ALL, label: "ทุกตำแหน่ง" },
                  ...["Mixer L", "Mixer S"].map((m) => ({
                    value: m,
                    label: m,
                    count: base.filter((d) => d.position === m).length,
                  })),
                ]}
              />
            ) : (
              <div className="w-full sm:w-40">
                <Select
                  label="สาขาย่อย"
                  value={branch || ALL}
                  onChange={(v) => {
                    setBranch(v === ALL ? "" : v);
                    setCustomer("");
                    setPlant("");
                  }}
                  options={[{ value: ALL, label: "ทุกสาขาย่อย" }, ...siteInfo.branches.map((b) => ({ value: b, label: b }))]}
                />
              </div>
            )}
            <div className="w-full sm:w-52">
              <Select
                label="ลูกค้า"
                icon={<Building2 size={14} aria-hidden />}
                value={customer || ALL}
                onChange={(v) => {
                  setCustomer(v === ALL ? "" : v);
                  setPlant("");
                }}
                options={customerOptions}
                searchable
                searchPlaceholder="ค้นหาลูกค้า…"
              />
            </div>
            <div className="w-full sm:w-52">
              <Select
                label="แพล้นท์"
                icon={<Factory size={14} aria-hidden />}
                value={plant || ALL}
                onChange={(v) => setPlant(v === ALL ? "" : v)}
                options={plantOptions}
                searchable
                searchPlaceholder="ค้นหาแพล้นท์…"
              />
            </div>
            <div className="w-full sm:w-68">
              <Select
                label="สิทธิ์รางวัล"
                icon={<Medal size={14} aria-hidden />}
                value={scope}
                onChange={(v) => {
                  setScope(v as Scope);
                  // สองกลุ่มนี้มีแต่คนที่ลุ้นหรือได้รางวัล
                  if (v !== "all" && (yearFilter === "out" || yearFilter === "none")) setYearFilter(null);
                }}
                options={(["all", "open", "secured"] as const).map((v) => ({
                  value: v,
                  label: `${SCOPE_LABEL[v]} (${byScope[v].length})`,
                }))}
              />
            </div>
          </div>
          {monthFilter ? (
            <FilterChip label={`${mo.short} ${MARK_LABEL[monthFilter]}`} onRemove={() => setMonthFilter(null)} />
          ) : null}
          {yearFilter ? <FilterChip label={yearLabel(yearFilter)} onRemove={() => setYearFilter(null)} /> : null}
          <div className="flex w-full items-center gap-3 md:ml-auto md:w-auto">
            <p aria-live="polite" className={`${s.barText} text-13 whitespace-nowrap tabular-nums`}>
              แสดง <b className={`${s.barStrong} font-semibold`}>{num(shown.length)}</b> จาก {num(base.length)} คน
            </p>
            {filtered ? (
              <button type="button" onClick={clearFilters} className={`${s.barLink} cursor-pointer text-13 font-medium whitespace-nowrap underline underline-offset-2`}>
                ล้างตัวกรอง ({filtered})
              </button>
            ) : null}
          </div>
        </div>

        <div ref={listTop} className="scroll-mt-20 border-t border-line">
          <AwardTable
            rows={paged.pageRows}
            focus={focus}
            latest={LATEST}
            published={published}
            passByMonth={passByMonth}
            failByKpi={failByKpi}
            caption={`ผลรางวัล พจส. ${siteInfo.label} ปี ${year} เดือนที่เลือก ${mo.full}`}
            open={open?.code ?? null}
            onFocus={setFocus}
            onOpen={(code, month = focus) => setOpen({ code, month })}
            onCriteria={() => setCriteria(true)}
            scrollRef={scrollRef}
            empty={empty}
          />
          {shown.length ? (
            <AwardCards rows={paged.pageRows} focus={focus} onOpen={(code) => setOpen({ code, month: focus })} />
          ) : (
            <div className="md:hidden">{empty}</div>
          )}
        </div>
        <TablePager paged={pager} unit="คน" />
        <p className="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-(--sheet-px) py-2 text-12 text-mut md:flex">
          {(["pass", "fail", "pending"] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5"><KpiCell mark={k} /> {MARK_LABEL[k]}</span>
          ))}
          <span>– ไม่มีผล</span>
          <span>ชี้ที่ไอคอนเดือนเพื่อดูคะแนน · ตัวเลขใต้ชื่อเดือน = คนที่ผ่านครบ · ใต้ชื่อข้อ = คนที่ไม่ผ่าน</span>
        </p>
      </div>

      {openDriver && open ? (
        <DriverDrawer
          key={openDriver.code}
          driver={openDriver}
          initialMonth={open.month}
          published={published}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {criteria ? <CriteriaDrawer initialSite={site} year={year} onClose={() => setCriteria(false)} /> : null}
    </div>
  );
}

function Figure({
  label,
  value,
  tone: t,
  dot,
  title,
  on,
  onClick,
}: {
  label: string;
  value: number;
  tone: Tone;
  dot?: boolean;
  title?: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" aria-pressed={on} title={title} onClick={onClick} className={`${tone(t)} ${s.press} ${s.figure} cursor-pointer px-3 pt-1.5 pb-2.5`}>
      <span className="flex items-center gap-1.5 text-12 whitespace-nowrap">
        {dot ? <TierDot tier={t as TierKey} /> : null}
        {label}
      </span>
      <span className="font-display text-22 leading-tight font-semibold tabular-nums">{num(value)}</span>
    </button>
  );
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`เอาตัวกรอง ${label} ออก`}
      className={`${s.chip} ${s.press} inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/40 bg-base-100 px-2.5 text-12 font-medium text-primary`}
    >
      {label}
      <X size={13} aria-hidden />
    </button>
  );
}
