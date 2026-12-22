"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { BookOpenCheck, CalendarRange, Factory, ListFilter, Building2, Trophy, X } from "lucide-react";

import { SearchField, Select } from "@/components/ui/field";
import {
  SegmentedControl,
  SummaryPanel,
  SummaryStrip,
  SummaryTabs,
  SummaryToolbar,
} from "@/components/ui/summary-panel";
import { XlsxExportButton } from "@/components/ui/xlsx-export-button";
import type { XlsxExport } from "@/lib/xlsx-table";

import {
  AWARD_YEARS,
  KPIS,
  MONTHS,
  SITES,
  monthState,
  awardData,
  summarize,
  type AwardRosterDriver,
  type AwardDriver,
  type AwardSite,
} from "../_lib/award";
import { MARK_LABEL } from "./art";
import { CriteriaTab } from "./criteria-tab";
import { DriverDrawer } from "./driver-drawer";
import { MonthTab } from "./month-tab";
import { YearTab } from "./year-tab";

/**
 * หน้ารางวัล พจส. — แท็บ ผลรายเดือน | สรุปทั้งปี | เกณฑ์ KPI · แยกสาขา ลาดกระบัง | สระบุรี + บางปะกง
 * (เหมือนแท็บสาขาของหน้าผู้สมัคร) · คลิกคน = แผงขวา “สิ่งที่ พจส. คนนี้เห็นในแอป”
 */

type Tab = "month" | "year" | "criteria";

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

const ALL = "all";

/** ตำแหน่งที่กรองได้ของลาดกระบัง — ป้ายตรงกับ `position` ในทะเบียน */
const MIXERS = [
  { value: "Mixer L", dot: "bg-primary" },
  { value: "Mixer S", dot: "bg-pjs" },
];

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

/** roster = พจส. ที่ปฏิบัติงาน + รับรถแล้ว · เลือกปีได้ทั้งแท็บผลรายเดือนและสรุปทั้งปี (ใหม่สุดก่อน) */
export function AwardView({ roster }: { roster: AwardRosterDriver[] }) {
  const latest = MONTHS.length - 1;
  const [year, setYear] = useState(AWARD_YEARS[0]);
  const data = useMemo(() => awardData(roster, year), [roster, year]);
  const [tab, setTab] = useState<Tab>("month");
  const [site, setSite] = useState<AwardSite>("lkb");
  const [branch, setBranch] = useState("");
  const [month, setMonth] = useState(latest);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [customer, setCustomer] = useState("");
  const [plant, setPlant] = useState("");
  const [position, setPosition] = useState<string>(ALL);
  const q = norm(useDeferredValue(query));

  const siteInfo = SITES.find((s) => s.id === site)!;
  /* ฐานของตัวกรอง (สาขา + สาขาย่อย) — ตัวเลขในดรอปดาวน์นับจากก้อนนี้ */
  const base = useMemo(
    () => data.drivers.filter((d) => d.site === site && (!branch || d.branch === branch)),
    [data.drivers, site, branch],
  );
  const byPosition = useMemo(
    () => (site === "lkb" && position !== ALL ? base.filter((d) => d.position === position) : base),
    [base, site, position],
  );
  const customerOptions = useMemo(() => countOptions(byPosition, (d) => d.fleet, "ทุกลูกค้า"), [byPosition]);
  const plantOptions = useMemo(
    () => countOptions(customer ? byPosition.filter((d) => d.fleet === customer) : byPosition, (d) => d.plant, "ทุกแพล้นท์"),
    [byPosition, customer],
  );
  const drivers = useMemo(
    () =>
      byPosition.filter(
        (d) =>
          (!customer || d.fleet === customer) &&
          (!plant || d.plant === plant) &&
          (!q || norm(`${d.name} ${d.code} ${d.plate} ${d.fleet} ${d.plant}`).includes(q)),
      ),
    [byPosition, customer, plant, q],
  );
  const filtered = Number(Boolean(customer)) + Number(Boolean(plant)) + Number(site === "lkb" && position !== ALL);
  const clearFilters = () => {
    setCustomer("");
    setPlant("");
    setPosition(ALL);
  };
  const openDriver = open ? data.drivers.find((d) => d.code === open) : undefined;
  const published = data.publishedThrough[site];

  return (
    <div className="flex animate-rise flex-col gap-4 pt-2 pb-6">
      <SummaryPanel label="รางวัล พจส.">
        <SummaryStrip className="border-t-0">
          <SummaryTabs
            label="มุมมอง"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "month", label: "ผลรายเดือน", icon: CalendarRange },
              { id: "year", label: "สรุปทั้งปี", icon: Trophy },
              { id: "criteria", label: "เกณฑ์ KPI", icon: BookOpenCheck },
            ]}
          />
        </SummaryStrip>

        {tab === "criteria" ? (
          <CriteriaTab site={site} onSite={setSite} />
        ) : (
          <>
            <SummaryToolbar className="border-t border-line">
              <SegmentedControl
                label="สาขา"
                value={site}
                onChange={(v) => {
                  setSite(v);
                  setBranch("");
                  clearFilters();
                  setOpen(null);
                }}
                options={SITES.map((s) => ({
                  value: s.id,
                  label: `${s.label} · ${s.sub}`,
                  count: data.drivers.filter((d) => d.site === s.id).length,
                }))}
              />
              <div className="flex flex-wrap items-center gap-2 lg:ml-auto lg:flex-nowrap">
                <div className="w-full sm:w-32">
                  <Select
                    label="ปี"
                    value={String(year)}
                    onChange={(v) => {
                      setYear(Number(v));
                      setMonth(latest);
                      setOpen(null);
                    }}
                    options={AWARD_YEARS.map((y) => ({ value: String(y), label: `ปี ${y}` }))}
                  />
                </div>
                {siteInfo.branches.length > 1 ? (
                  <div className="w-full sm:w-40">
                    <Select
                      label="สาขาย่อย"
                      value={branch || "all"}
                      onChange={(v) => {
                        setBranch(v === "all" ? "" : v);
                        clearFilters();
                      }}
                      options={[
                        { value: "all", label: "ทุกสาขาย่อย" },
                        ...siteInfo.branches.map((b) => ({ value: b, label: b })),
                      ]}
                    />
                  </div>
                ) : null}
                {tab === "month" ? (
                  <div className="w-full sm:w-48">
                    <Select
                      label="เดือน"
                      value={String(month)}
                      onChange={(v) => setMonth(Number(v))}
                      options={MONTHS.map((m, i) => ({
                        value: String(i),
                        label: `${m.full} ${data.year}${i > published ? " · ร่าง" : ""}`,
                      }))}
                    />
                  </div>
                ) : null}
                <SearchField
                  label="ค้นหา พจส."
                  value={query}
                  onChange={setQuery}
                  placeholder="ชื่อ รหัส ทะเบียนรถ"
                  tone="filled"
                  className="w-full sm:w-64"
                />
                {tab === "month" ? (
                  <XlsxExportButton
                    name={`รางวัล พจส. ${MONTHS[month].short} ${data.year} ${siteInfo.label}`}
                    count={drivers.length}
                    build={() => monthExport(drivers, month, siteInfo.label)}
                  />
                ) : (
                  <XlsxExportButton
                    name={`รางวัล พจส. สรุปทั้งปี ${data.year} ${siteInfo.label}`}
                    count={drivers.length}
                    build={() => yearExport(drivers, siteInfo.label)}
                  />
                )}
              </div>
            </SummaryToolbar>

            {/* ตัวกรองกลุ่มงาน — ตำแหน่ง (ลาดกระบังเท่านั้น) · ลูกค้า · แพล้นท์ (แคบลงตามลูกค้า) */}
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-soft/60 px-(--sheet-px) py-2.5">
              <span className="inline-flex items-center gap-1.5 pr-1 text-12 font-semibold text-mut">
                <ListFilter size={14} strokeWidth={2} aria-hidden />
                กรอง
              </span>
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
                    { value: ALL, label: "ทุกตำแหน่ง", count: base.length },
                    ...MIXERS.map((m) => ({
                      value: m.value,
                      label: m.value,
                      dot: m.dot,
                      count: base.filter((d) => d.position === m.value).length,
                    })),
                  ]}
                />
              ) : null}
              <div className="w-full sm:w-56">
                <Select
                  label="ลูกค้า"
                  icon={<Building2 size={14} strokeWidth={2} aria-hidden />}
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
              <div className="w-full sm:w-56">
                <Select
                  label="แพล้นท์"
                  icon={<Factory size={14} strokeWidth={2} aria-hidden />}
                  value={plant || ALL}
                  onChange={(v) => setPlant(v === ALL ? "" : v)}
                  options={plantOptions}
                  searchable
                  searchPlaceholder="ค้นหาแพล้นท์…"
                />
              </div>
              <span className="text-12 text-mut sm:ml-auto">
                แสดง <b className="font-semibold text-ink tabular-nums">{drivers.length.toLocaleString("th-TH")}</b> จาก{" "}
                <span className="tabular-nums">{base.length.toLocaleString("th-TH")}</span> คน
              </span>
              {filtered ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-base-100 px-2.5 py-1 text-12 font-medium text-mut transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <X size={12} strokeWidth={2.2} aria-hidden />
                  ล้างตัวกรอง ({filtered})
                </button>
              ) : null}
            </div>

            {tab === "month" ? (
              <MonthTab
                key={`${year}-${site}-${month}`}
                drivers={drivers}
                month={month}
                onOpen={setOpen}
                openCode={open}
              />
            ) : (
              <YearTab key={`${year}-${site}`} drivers={drivers} onOpen={setOpen} openCode={open} />
            )}
          </>
        )}
      </SummaryPanel>

      {openDriver ? (
        <DriverDrawer
          key={openDriver.code}
          driver={openDriver}
          initialMonth={tab === "month" ? month : latest}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Excel */

function monthExport(drivers: AwardDriver[], m: number, site: string): XlsxExport<AwardDriver> {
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

function yearExport(drivers: AwardDriver[], site: string): XlsxExport<AwardDriver> {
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
      { header: "ระดับรางวัล", width: 22, value: (d) => standingText(d) },
      {
        header: "เงินรางวัล (บาท)",
        width: 14,
        kind: "int",
        value: (d) => {
          const s = summarize(d).standing;
          return s.kind === "tier" && s.final ? s.tier.amount : null;
        },
      },
      {
        header: "สิทธิ์โบนัส",
        width: 10,
        kind: "decimal",
        value: (d) => {
          const s = summarize(d).standing;
          return s.kind === "tier" && s.final ? s.tier.bonus : null;
        },
      },
    ],
  };
}

function standingText(d: AwardDriver): string {
  const s = summarize(d).standing;
  if (s.kind === "out") return `หมดสิทธิ์ · ${s.reason}`;
  if (s.kind === "none") return "ไม่ถึงเกณฑ์";
  return s.final ? s.tier.label : `ลุ้น${s.tier.label} (รอผล)`;
}
