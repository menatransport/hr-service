"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { Lightbulb } from "lucide-react";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";

import { DashToggle } from "@/components/dashboard/card";
import { ChartFrame } from "@/components/dashboard/chart";
import {
  TR_MONTHS,
  TR_TENURE_BANDS,
  trNum,
  trPct,
  trSplit,
  type TrBandRow,
  type TrCategoryBlock,
  type TrCountRow,
  type TrReport,
  type TrTenureMonthly,
} from "@/app/recruitment/_lib/dashboard/turnover-report";

/**
 * มุมมองกราฟของรายงานสรุปปี (`turnover-report-section.tsx`) — หนึ่งตาราง = หนึ่งกราฟ ตัวเลขชุดเดียวกัน
 *
 * **สองสีเท่านั้น (Bew 10 ธ.ค. 2569)** — ฟ้า = ข้อมูลหลัก/ภาพรวม · ส้ม = สิ่งที่เลือกดู/จุดที่ต้องระวัง · เทา = บริบท
 * แทนที่จะลงสีทุกหมวด (10 สีอ่านไม่ออก) ใช้แบบ “เลือกแล้วเด่น”: กดการ์ด/แถวทางขวา → ส่วนนั้นเป็นสีส้มในกราฟ
 * ทุกกราฟขึ้นต้นด้วยบรรทัดสรุป (`Insight`) ตัวเลขสำคัญอ่านได้โดยไม่ต้องชี้
 *
 * · 1.1 · 2.1 · 3.1 → การ์ดประเภทรถ (ค่าสะสม + เส้นเล็ก) + เส้นรวม (ฟ้า) เทียบประเภทที่เลือก (ส้ม) ประเภทอื่นเทาจาง
 *   Shift+คลิกเลือกหลายประเภท = แต่ละเส้นคนละสี (`PICK_COLORS`) · ตัวเลขบนเส้นเฉพาะเส้นที่น่าเป็นห่วงสุด (Bew 11 ธ.ค. 2569)
 * · 1.2 → เส้นต่อปี ปีนี้ส้ม ปีก่อนฟ้าไล่อ่อนตามความเก่า
 * · 4.1 · 4.3 · 4.4 → แท่งรวมต่อเดือน (ฟ้าอ่อน) + ส่วนของหมวดที่เลือก (ส้ม) + รายการจัดอันดับให้กดเลือก
 * · 4.2 · 5.1 → ตารางความร้อน (ช่องเข้ม = สัดส่วนสูง) — 5.1 ช่วง ≤ 90 วันเป็นส้ม
 * · 5.2 · 5.3 → แท่งซ้อนสามชั้น ไม่เกิน 30 วัน (ส้มเข้ม) / 31-90 วัน (ส้ม) / อยู่นานกว่า (ฟ้า) + การกระจายตามช่วงอายุงาน
 *
 * **โหมดกระชับ (`CompactCtx`, Bew 10 ธ.ค. 2569: แดชบอร์ดหน้าเดียว)** — ช่องใน grid: กราฟเตี้ย 150px · สรุป 2 บรรทัด
 * · การ์ดประเภทรถเป็นช่องเล็กแถวเดียว · ไม่มีชื่อกราฟ (หัวช่องบอกแล้ว) · ไม่มีแผงข้าง (ตัวเลือกย้ายเป็น dropdown) · ไม่มีหมายเหตุใต้กราฟ
 */

type Num = number | null;

/** true = วาดเป็นช่องเล็กในแดชบอร์ดหน้าเดียว */
export const CompactCtx = createContext(false);
const useCompact = () => useContext(CompactCtx);
const useChartH = () => (useCompact() ? 150 : 300);

const AXIS = { tickLine: false, axisLine: false } as const;
const TOTAL = "รวม";
const BLUE = "var(--s1)";
const ORANGE = "var(--s2)";
const GHOST = "var(--dash-axis)";
const shade = (c: string, p: number) => `color-mix(in oklab, ${c} ${p}%, var(--dash-surface))`;
const BLUE_SOFT = shade(BLUE, 30);
/** สีเส้นตอนเลือกหลายประเภท (Shift+คลิก) — ไม่ใช้ฟ้า (ฟ้า = ทุกฟลีท) */
const PICK_COLORS = [ORANGE, "var(--s3)", "var(--s5)", "var(--s4)", "#7c5cd6", "#0e9fb3", "#8a6d3b"];
/** 5 ช่วงแรกของ `TR_TENURE_BANDS` = ไม่เกิน 90 วัน */
const EARLY_BANDS = 5;
/** 4 ช่วงแรก = ไม่เกิน 30 วัน */
const FIRST_MONTH_BANDS = 4;
const ORANGE_DEEP = `color-mix(in oklab, ${ORANGE} 68%, black)`;

const pct0 = (v: number) => trPct(v, 0);
const pct1 = (v: number) => trPct(v, 1);
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const num = (v: unknown) => (typeof v === "number" ? v : null);
const avgOf = (xs: readonly Num[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? sum(v) / v.length : null;
};
const labelPct0 = (v: unknown) => (typeof v === "number" ? pct0(v) : "");
const labelPct1 = (v: unknown) => (typeof v === "number" ? pct1(v) : "");

/* ================================================================== ชิ้นร่วม */

function B({ children, tone }: { children: ReactNode; tone?: "blue" | "orange" }) {
  return <b className={`font-semibold ${tone === "orange" ? "text-(--s2)" : tone === "blue" ? "text-(--s1)" : "text-(--dash-ink)"}`}>{children}</b>;
}

/** บรรทัดสรุปบนหัวกราฟ */
function Insight({ children }: { children: ReactNode }) {
  if (useCompact())
    return (
      <p className="mb-2 flex items-start gap-1.5 rounded-lg bg-(--dash-sunken) px-2.5 py-1.5 text-11-5 leading-snug text-(--dash-ink-2) ring-1 ring-(--dash-ring) ring-inset">
        <Lightbulb size={13} className="mt-px flex-none text-(--s2)" aria-hidden />
        <span className="line-clamp-2">{children}</span>
      </p>
    );
  return (
    <p className="mb-4 flex items-start gap-2.5 rounded-xl bg-(--dash-sunken) px-3.5 py-2.5 text-13 leading-relaxed text-(--dash-ink-2) ring-1 ring-(--dash-ring) ring-inset">
      <Lightbulb size={16} className="mt-0.5 flex-none text-(--s2)" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** หมายเหตุใต้กราฟ — โหมดกระชับไม่แสดง */
function Foot({ children }: { children: ReactNode }) {
  return useCompact() ? null : <p className="mt-2 text-11-5 text-(--dash-mut)">{children}</p>;
}

/** คำอธิบายสี — แท่ง = สี่เหลี่ยม · เส้น = ขีด */
function Key({ items }: { items: { label: string; color: string; line?: boolean; thin?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-12 text-(--dash-ink-2)">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={it.line ? `w-4 rounded-full ${it.thin ? "h-0.5" : "h-[3px]"}` : "size-2.5 rounded-[3px]"}
            style={{ background: it.color }}
          />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/** โครงกราฟ: สรุป → `lead` (เช่น การ์ดให้เลือก) → (ชื่อ + ตัวเลือก + คำอธิบายสี | กราฟ) + แผงข้าง */
function Panel({
  insight,
  lead,
  title,
  toolbar,
  legend,
  main,
  sideTitle,
  side,
}: {
  insight?: ReactNode;
  lead?: ReactNode;
  title: string;
  toolbar?: ReactNode;
  legend?: ReactNode;
  main: ReactNode;
  sideTitle?: string;
  side?: ReactNode;
}) {
  if (useCompact())
    return (
      <div>
        {insight ? <Insight>{insight}</Insight> : null}
        {lead}
        <figure className="min-w-0">
          {toolbar || legend ? (
            <figcaption className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              {legend ?? <span />}
              {toolbar}
            </figcaption>
          ) : null}
          {main}
        </figure>
      </div>
    );
  return (
    <div>
      {insight ? <Insight>{insight}</Insight> : null}
      {lead}
      <div className={`grid gap-x-6 gap-y-5 ${side ? "lg:grid-cols-[minmax(0,2.3fr)_minmax(15rem,1fr)]" : ""}`}>
        <figure className="min-w-0">
          <figcaption className="mb-3 flex flex-col gap-2">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-13 font-semibold text-(--dash-ink)">{title}</span>
              {toolbar}
            </span>
            {legend}
          </figcaption>
          {main}
        </figure>
        {side ? (
          <figure className="min-w-0 lg:border-l lg:border-(--dash-grid) lg:pl-6">
            <figcaption className="mb-3 text-13 font-semibold text-(--dash-ink)">{sideTitle}</figcaption>
            {side}
          </figure>
        ) : null}
      </div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-(--dash-axis) px-4 py-12 text-center text-13 text-(--dash-mut)">{children}</p>;
}

/** กล่องลอยตอนชี้ */
function Tip({ title, rows, foot }: { title: string; rows: { label: string; value: string; color: string }[]; foot?: ReactNode }) {
  return (
    <div className="min-w-44 rounded-[10px] border border-(--dash-ring) bg-(--dash-raise) px-3 py-2.5 text-12 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.25)]">
      <p className="mb-1.5 font-semibold text-(--dash-ink)">{title}</p>
      <ul className="flex flex-col gap-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2 text-(--dash-ink-2)">
            <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: r.color }} />
            <span className="flex-1">{r.label}</span>
            <span className="font-semibold text-(--dash-ink) tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
      {foot ? <div className="mt-1.5 border-t border-(--dash-grid) pt-1.5 text-(--dash-mut)">{foot}</div> : null}
    </div>
  );
}

type TipProps = {
  active?: boolean;
  label?: unknown;
  payload?: readonly { payload?: Record<string, unknown> }[];
};
const rowOf = (p: TipProps) => p.payload?.[0]?.payload ?? {};

/** เส้นเล็กในการ์ด */
function Spark({ values, color }: { values: Num[]; color: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return <span className="h-5" />;
  const w = 72;
  const h = 20;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const n = Math.max(1, values.length - 1);
  const xy = pts.map(([i, v]) => `${((i / n) * w).toFixed(1)},${(h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="flex-none overflow-visible">
      <polyline points={xy} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** การ์ดให้เลือก — ตัวที่เลือกขอบ/ตัวเลขเป็นสีของเส้นนั้น (การ์ด “ทุกฟลีท” เป็นฟ้า) · Shift+คลิก = เลือกหลายประเภท (`value` ว่าง = รวม) */
function PickCards({
  items,
  value,
  onPick,
  colorOf,
}: {
  items: { name: string; value: string; spark?: Num[] }[];
  value: string[];
  onPick: (name: string, multi: boolean) => void;
  /** สีของเส้นที่เลือก (ตามลำดับที่เลือก) */
  colorOf: (name: string) => string;
}) {
  const compact = useCompact();
  const isOn = (name: string) => (name === TOTAL ? value.length === 0 : value.includes(name));
  const tip = (name: string) => (name === TOTAL ? "ทุกฟลีท" : `${name} · Shift+คลิก เพื่อเลือกหลายประเภท`);
  return (
    <div
      role="group"
      aria-label="เลือกประเภทรถ"
      className={compact ? "mb-2 grid gap-1 select-none" : "mb-4 grid grid-cols-2 gap-2 select-none sm:grid-cols-4 xl:grid-cols-7"}
      style={compact ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map((it) => {
        const on = isOn(it.name);
        const total = it.name === TOTAL;
        const c = total ? BLUE : colorOf(it.name);
        return (
          <button
            key={it.name}
            type="button"
            aria-pressed={on}
            title={tip(it.name)}
            onClick={(e) => onPick(it.name, e.shiftKey || e.ctrlKey || e.metaKey)}
            style={on ? { borderColor: c, background: `color-mix(in oklab, ${c}, var(--dash-surface) 93%)` } : undefined}
            className={`flex min-w-0 cursor-pointer flex-col border text-left transition-colors ${
              compact ? "rounded-md px-1.5 py-1" : "gap-1.5 rounded-xl px-3 py-2.5"
            } ${on ? "" : "border-(--dash-ring) hover:border-(--dash-axis) hover:bg-(--dash-hover)"}`}
          >
            <span
              className={`truncate ${compact ? "text-10-5" : "text-12"} ${
                total ? "font-semibold text-(--dash-ink)" : compact ? "text-(--dash-mut)" : "text-(--dash-ink-2)"
              }`}
            >
              {total ? "ทุกฟลีท" : it.name}
            </span>
            {compact ? (
              <span className="text-13 leading-tight font-semibold tabular-nums" style={{ color: on ? c : "var(--dash-ink)" }}>
                {it.value}
              </span>
            ) : (
              <span className="flex items-end justify-between gap-2">
                <span className="text-20 leading-none font-semibold tabular-nums" style={{ color: on ? c : "var(--dash-ink)" }}>
                  {it.value}
                </span>
                {it.spark ? <Spark values={it.spark} color={total || on ? c : GHOST} /> : null}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** รายการจัดอันดับ + แถบ — กดได้เมื่อส่ง `onPick` */
function RankList({
  rows,
  selected,
  onPick,
}: {
  rows: {
    name: string;
    value: number;
    label: string;
    color?: string;
    meta?: string;
    badge?: string;
  }[];
  selected?: string;
  onPick?: (name: string) => void;
}) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-0.5">
      {rows.map((r) => {
        const on = r.name === selected;
        const body = (
          <>
            <span className="flex items-baseline gap-2">
              <span className={`min-w-0 flex-1 truncate text-12-5 ${on ? "font-semibold text-(--dash-ink)" : "text-(--dash-ink-2)"}`} title={r.name}>
                {r.name}
              </span>
              {r.badge ? <span className="rounded-full bg-(--s2) px-1.5 py-px text-10-5 font-semibold text-white">{r.badge}</span> : null}
              <span className={`text-12-5 whitespace-nowrap tabular-nums ${on ? "font-semibold text-(--s2)" : "text-(--dash-ink)"}`}>{r.label}</span>
            </span>
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-(--dash-grid)">
              <span
                className="block h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${(r.value / max) * 100}%`,
                  background: r.color ?? (on ? ORANGE : BLUE_SOFT),
                }}
              />
            </span>
            {r.meta ? <span className="mt-0.5 block text-11-5 text-(--dash-mut)">{r.meta}</span> : null}
          </>
        );
        return (
          <li key={r.name}>
            {onPick ? (
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(r.name)}
                className={`w-full cursor-pointer rounded-lg px-2.5 py-2 text-left transition-colors ${
                  on ? "bg-[color-mix(in_oklab,var(--s2),var(--dash-surface)_92%)] ring-1 ring-(--s2) ring-inset" : "hover:bg-(--dash-hover)"
                }`}
              >
                {body}
              </button>
            ) : (
              <div className="px-2.5 py-1.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** ป้ายยอดรวมบนหัวแท่งซ้อน (ผูกกับชั้นบน) */
function TopLabel(p: { x?: unknown; y?: unknown; width?: unknown; value?: unknown }) {
  const v = num(p.value);
  if (!v) return null;
  return (
    <text x={Number(p.x) + Number(p.width) / 2} y={Number(p.y) - 6} textAnchor="middle" className="fill-(--dash-ink-2) text-11-5 font-medium tabular-nums">
      {trNum(v)}
    </text>
  );
}

/** ป้ายในแท่ง — แสดงเมื่อแท่งสูงพอ */
function InLabel(p: { x?: unknown; y?: unknown; width?: unknown; height?: unknown; value?: unknown }) {
  const v = num(p.value);
  if (!v || Number(p.height) < 16) return null;
  return (
    <text
      x={Number(p.x) + Number(p.width) / 2}
      y={Number(p.y) + Number(p.height) / 2 + 4}
      textAnchor="middle"
      className="fill-white text-11 font-semibold tabular-nums"
    >
      {trNum(v)}
    </text>
  );
}

/* ================================================================== 1.1 · 2.1 · 3.1 */

/** % รายเดือนแยกประเภทรถ — เปิดมาเลือกประเภทที่แย่สุดไว้ให้ก่อน */
export function TypeTrendChart({
  rows,
  closed,
  metric,
  mainTitle,
  summary,
  fleet,
}: {
  rows: { name: string; months: Num[] }[];
  closed: number;
  metric: "turnover" | "retention";
  mainTitle: string;
  /** ค่าสะสมต่อแถว (ลำดับเดียวกับ `rows`) */
  summary: Num[];
  /** เลือกไว้ตอนเปิด — `mixer` = Mixer L/S (ลาดกระบัง) · `other` = ประเภทที่เหลือ (สระบุรี+บางปะกง) · ไม่ส่ง = ทุกฟลีท */
  fleet?: "mixer" | "other";
}) {
  const gid = useId().replace(/:/g, "");
  const h = useChartH();
  const ti = Math.max(
    0,
    rows.findIndex((r) => r.name === TOTAL),
  );
  const types = rows.map((r, i) => ({ ...r, sum: summary[i], i })).filter((r) => r.name !== TOTAL);
  const ranked = types.filter((r) => r.sum != null).sort((a, b) => (metric === "turnover" ? b.sum! - a.sum! : a.sum! - b.sum!));
  /** ประเภทที่เลือก (ว่าง = ดูรวม) — คลิก = เลือกตัวเดียว · Shift/Ctrl+คลิก = เพิ่ม/เอาออก */
  const [picks, setPicks] = useState<string[]>(() =>
    fleet ? types.filter((t) => t.sum != null && t.name.startsWith("Mixer") === (fleet === "mixer")).map((t) => t.name) : [],
  );
  const onPick = (name: string, multi: boolean) => {
    if (name === TOTAL) return setPicks([]);
    if (!multi) return setPicks([name]);
    setPicks((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  };
  const total = rows[ti];
  const sels = picks.map((n) => types.find((t) => t.name === n)).filter((t): t is (typeof types)[number] => t != null);
  const focus = sels.length > 0;
  const single = sels.length === 1 ? sels[0] : null;
  /** เลือกตัวเดียว = ส้ม · หลายตัว (Shift) = แต่ละเส้นคนละสี ตามลำดับที่เลือก */
  const selColor = (j: number) => PICK_COLORS[j % PICK_COLORS.length];
  const colorOf = (name: string) => {
    const j = picks.indexOf(name);
    return j < 0 ? ORANGE : selColor(j);
  };
  /** เส้นที่น่าเป็นห่วงสุดในที่เลือก (Turnover สูงสุด / Retention ต่ำสุด) — ขึ้นตัวเลขบนเส้นเฉพาะเส้นนี้ */
  const worry = sels
    .filter((x) => x.sum != null)
    .reduce<(typeof sels)[number] | null>((w, x) => (!w || (metric === "turnover" ? x.sum! > w.sum! : x.sum! < w.sum!) ? x : w), null);

  if (!closed) return <Empty>ยังไม่มีเดือนที่ปิดในปีนี้ — % รายเดือนเริ่มแสดงเมื่อปิดเดือนมกราคม</Empty>;

  const data = TR_MONTHS.slice(0, closed).map((m, mi) => ({
    name: m,
    total: total.months[mi],
    ...Object.fromEntries(types.map((t) => [`k${t.i}`, t.months[mi]])),
  }));
  const vals = data.flatMap((d) => [d.total, ...types.map((t) => d[`k${t.i}` as keyof typeof d] as Num)]).filter((v): v is number => v != null);
  const lo = vals.length ? Math.min(...vals) : 0;
  const domain: [number, number] | [number, "auto"] = metric === "retention" ? [Math.max(0, Math.floor(lo * 10) / 10), 1] : [0, "auto"];
  const peak = data.reduce<{ name: string; v: number } | null>(
    (b, d) => (d.total != null && (!b || (metric === "turnover" ? d.total > b.v : d.total < b.v)) ? { name: d.name, v: d.total } : b),
    null,
  );
  const totalSum = summary[ti];
  const monthly = avgOf(total.months);
  const worst = ranked[0];

  return (
    <Panel
      insight={
        metric === "turnover" ? (
          <>
            ทั้งบริษัท Turnover สะสม <B tone="blue">{totalSum == null ? "-" : pct0(totalSum)}</B> เฉลี่ย <B tone="blue">{monthly == null ? "-" : pct1(monthly)}</B>{" "}
            ต่อเดือน · เดือนที่สูงสุด <B>{peak ? `${peak.name} ${pct1(peak.v)}` : "-"}</B>
            {worst ? (
              <>
                {" "}
                · ประเภทรถที่ออกมากสุด <B tone="orange">{`${worst.name} ${pct0(worst.sum!)}`}</B>
              </>
            ) : null}
          </>
        ) : (
          <>
            Retention YTD รวม <B tone="blue">{totalSum == null ? "-" : pct0(totalSum)}</B> · เดือนที่ต่ำสุด <B>{peak ? `${peak.name} ${pct0(peak.v)}` : "-"}</B>
            {worst ? (
              <>
                {" "}
                · ประเภทรถที่รักษาคนได้น้อยสุด <B tone="orange">{`${worst.name} ${pct0(worst.sum!)}`}</B>
              </>
            ) : null}
          </>
        )
      }
      title={mainTitle}
      legend={
        <Key
          items={[
            { label: "ทุกฟลีท", color: BLUE, line: true },
            ...sels.map((s, j) => ({ label: s.name, color: selColor(j), line: true })),
            ...(sels.length < types.length ? [{ label: "ประเภทอื่น", color: GHOST, line: true, thin: true }] : []),
          ]}
        />
      }
      lead={
        <PickCards
          items={[total, ...types].map((r) => {
            const v = summary[rows.findIndex((x) => x.name === r.name)];
            return {
              name: r.name,
              value: v == null ? "-" : pct0(v),
              spark: r.months.slice(0, closed),
            };
          })}
          value={picks}
          onPick={onPick}
          colorOf={colorOf}
        />
      }
      main={
        <>
          <ChartFrame height={h}>
            <ComposedChart data={data} margin={{ top: 22, right: 16, bottom: 0, left: -6 }}>
              <defs>
                <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={BLUE} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={BLUE} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" {...AXIS} interval={0} padding={{ left: 14, right: 14 }} />
              <YAxis {...AXIS} domain={domain} tickFormatter={pct0} width={48} />
              <Tooltip
                cursor={{ stroke: "var(--dash-axis)", strokeDasharray: "3 3" }}
                content={(p: TipProps) => {
                  if (!p.active) return null;
                  const r = rowOf(p);
                  const t = num(r.total);
                  const s = single ? num(r[`k${single.i}`]) : null;
                  return (
                    <Tip
                      title={String(p.label ?? "")}
                      rows={[
                        ...sels.map((x, j) => {
                          const v = num(r[`k${x.i}`]);
                          return { label: x.name, value: v == null ? "-" : pct1(v), color: selColor(j) };
                        }),
                        {
                          label: "ทุกฟลีท",
                          value: t == null ? "-" : pct1(t),
                          color: BLUE,
                        },
                      ]}
                      foot={s != null && t != null ? `${s >= t ? "สูงกว่า" : "ต่ำกว่า"}ภาพรวม ${trNum(Math.abs(s - t) * 100, 1)} จุด` : undefined}
                    />
                  );
                }}
              />
              {types
                .filter((t) => !picks.includes(t.name))
                .map((t) => (
                  <Line
                    key={t.i}
                    dataKey={`k${t.i}`}
                    stroke={GHOST}
                    strokeWidth={1}
                    strokeOpacity={0.7}
                    dot={false}
                    activeDot={false}
                    isAnimationActive={false}
                  />
                ))}
              <Area
                dataKey="total"
                type="linear"
                stroke={BLUE}
                strokeWidth={2.5}
                fill={`url(#${gid})`}
                dot={{ r: 3, strokeWidth: 0, fill: BLUE }}
                activeDot={{ r: 5 }}
                isAnimationActive={false}
              >
                {focus ? null : <LabelList dataKey="total" position="top" offset={8} formatter={labelPct1} className="fill-(--s1) text-11 font-semibold" />}
              </Area>
              {sels.map((x, j) => (
                <Line
                  key={x.i}
                  dataKey={`k${x.i}`}
                  type="linear"
                  stroke={selColor(j)}
                  strokeWidth={x === worry ? 3 : 2.25}
                  dot={{ r: x === worry ? 3.5 : 2.5, strokeWidth: 0, fill: selColor(j) }}
                  activeDot={{ r: 5.5 }}
                  isAnimationActive={false}
                >
                  {x === worry ? (
                    <LabelList dataKey={`k${x.i}`} position="top" offset={8} formatter={labelPct0} className="text-11 font-semibold" fill={selColor(j)} />
                  ) : null}
                </Line>
              ))}
            </ComposedChart>
          </ChartFrame>
          <Foot>
            กดการ์ดด้านบนเพื่อเทียบประเภทรถกับภาพรวม (Shift+คลิก = เลือกหลายประเภท) · ตัวเลขบนการ์ด = {metric === "turnover" ? "Turnover Rate สะสม" : "Retention YTD"}
          </Foot>
        </>
      }
    />
  );
}

/* ================================================================== 1.2 */

/** เทียบรายปี — ปีนี้ส้ม ปีก่อนฟ้า (เก่า = จาง) */
export function YearlyChart({ yearly }: { yearly: TrReport["yearly"] }) {
  const h = useChartH();
  const n = yearly.length;
  const colorOf = (i: number) => (yearly[i].source === "system" ? ORANGE : shade(BLUE, n > 2 ? 30 + Math.round((70 * i) / (n - 2)) : 100));
  const data = TR_MONTHS.map((m, mi) => ({
    name: m,
    ...Object.fromEntries(yearly.map((y, i) => [`k${i}`, y.months[mi]])),
  }));
  const cur = yearly[n - 1];
  const prev = yearly[n - 2];
  const diff = cur?.avg != null && prev?.avg != null ? cur.avg - prev.avg : null;

  return (
    <Panel
      insight={
        cur ? (
          <>
            ปี {cur.year} เฉลี่ย <B tone="orange">{cur.avg == null ? "-" : pct1(cur.avg)}</B> ต่อเดือน
            {diff != null ? (
              <>
                {" "}
                — <B tone={diff > 0 ? "orange" : "blue"}>{`${diff > 0 ? "สูงกว่า" : "ต่ำกว่า"} ${trNum(Math.abs(diff) * 100, 1)} จุด`}</B> เมื่อเทียบกับปี {prev.year} (
                {pct1(prev.avg!)})
              </>
            ) : null}
          </>
        ) : null
      }
      title="%Turn Over รายเดือน แต่ละปี"
      legend={
        <Key
          items={yearly.map((y, i) => ({
            label: `ปี ${y.year}${y.source === "system" ? " (ระบบ)" : ""}`,
            color: colorOf(i),
            line: true,
          }))}
        />
      }
      main={
        <ChartFrame height={h}>
          <LineChart data={data} margin={{ top: 22, right: 16, bottom: 0, left: -6 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="name" {...AXIS} interval={0} padding={{ left: 14, right: 14 }} />
            <YAxis {...AXIS} tickFormatter={pct0} width={48} />
            <Tooltip
              cursor={{ stroke: "var(--dash-axis)", strokeDasharray: "3 3" }}
              content={(p: TipProps) => {
                if (!p.active) return null;
                const r = rowOf(p);
                return (
                  <Tip
                    title={String(p.label ?? "")}
                    rows={yearly
                      .map((y, i) => {
                        const v = num(r[`k${i}`]);
                        return {
                          label: `ปี ${y.year}`,
                          value: v == null ? "-" : pct1(v),
                          color: colorOf(i),
                        };
                      })
                      .reverse()}
                  />
                );
              }}
            />
            {yearly.map((y, i) => {
              const me = y.source === "system";
              return (
                <Line
                  key={i}
                  dataKey={`k${i}`}
                  type="linear"
                  stroke={colorOf(i)}
                  strokeWidth={me ? 3 : 1.75}
                  dot={{ r: me ? 3.5 : 2, strokeWidth: 0, fill: colorOf(i) }}
                  activeDot={{ r: 5 }}
                  isAnimationActive={false}
                >
                  {me ? <LabelList dataKey={`k${i}`} position="top" offset={8} formatter={labelPct1} className="fill-(--s2) text-11 font-semibold" /> : null}
                </Line>
              );
            })}
          </LineChart>
        </ChartFrame>
      }
      sideTitle="ค่าเฉลี่ยต่อเดือน แต่ละปี"
      side={
        <RankList
          rows={[...yearly].reverse().map((y) => ({
            name: `ปี ${y.year}`,
            value: y.avg ?? 0,
            label: y.avg == null ? "-" : pct1(y.avg),
            color: y.source === "system" ? ORANGE : BLUE_SOFT,
            meta: y.source === "system" ? "คิดจากระบบ ถึงเดือนที่ปิดแล้ว" : undefined,
          }))}
        />
      }
    />
  );
}

/* ================================================================== 4.1 · 4.3 · 4.4 */

interface FocusItem {
  name: string;
  total: number;
  months: number[];
  meta?: string;
}

/** แท่งรวมต่อเดือน + ส่วนของรายการที่เลือก (ส้ม) · `scopeLabel` ใช้ในบรรทัดสรุป */
function FocusBars({
  items,
  closed,
  title,
  sideTitle,
  toolbar,
  scopeLabel,
}: {
  items: FocusItem[];
  closed: number;
  title: string;
  sideTitle: string;
  toolbar?: ReactNode;
  scopeLabel: string;
}) {
  const h = useChartH();
  const compact = useCompact();
  const ranked = items.filter((x) => x.total).sort((a, b) => b.total - a.total);
  const [pick, setPick] = useState(ranked[0]?.name ?? "");
  const sel = ranked.find((x) => x.name === pick) ?? ranked[0];
  const months = TR_MONTHS.slice(0, closed + 1);
  const totals = months.map((_, i) => sum(items.map((x) => x.months[i])));
  const all = sum(totals);

  if (!all || !sel) return <Panel title={title} toolbar={toolbar} main={<Empty>ยังไม่มีผู้ลาออกในกลุ่มนี้</Empty>} />;

  const data = months.map((m, i) => ({
    name: m,
    sel: sel.months[i],
    rest: totals[i] - sel.months[i],
    total: totals[i],
  }));
  const top = data.reduce((b, d) => (d.sel > b.sel ? d : b), data[0]);
  /* โหมดกระชับ: แผงข้างหายไป — เลือกรายการจาก dropdown แทน */
  const picker = compact ? (
    <select
      aria-label={sideTitle}
      value={sel.name}
      onChange={(e) => setPick(e.target.value)}
      className="h-7 max-w-48 cursor-pointer truncate rounded-md border border-(--dash-ring) bg-(--dash-surface) px-1.5 text-12 text-(--dash-ink) focus-visible:outline-2 focus-visible:outline-(--dash-accent)"
    >
      {ranked.map((x) => (
        <option key={x.name} value={x.name}>
          {`${x.name} · ${trNum(x.total)} (${pct0(x.total / all)})`}
        </option>
      ))}
    </select>
  ) : null;

  return (
    <Panel
      insight={
        <>
          <B tone="orange">{sel.name}</B> {trNum(sel.total)} คน = <B tone="orange">{pct0(sel.total / all)}</B> ของผู้ลาออก{scopeLabel} ({trNum(all)} คน) ·
          มากสุดเดือน <B>{`${top.name} (${trNum(top.sel)} คน)`}</B>
        </>
      }
      title={title}
      toolbar={
        picker ? (
          <span className="flex flex-wrap items-center gap-1.5">
            {toolbar}
            {picker}
          </span>
        ) : (
          toolbar
        )
      }
      legend={
        /* โหมดกระชับ: dropdown บอกแล้วว่าส้มคืออะไร */
        compact ? undefined : (
          <Key
            items={[
              { label: sel.name, color: ORANGE },
              { label: "อื่น ๆ", color: BLUE_SOFT },
            ]}
          />
        )
      }
      main={
        <>
          <ChartFrame height={h}>
            <BarChart data={data} margin={{ top: 22, right: 4, bottom: 0, left: -18 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" {...AXIS} interval={0} />
              <YAxis {...AXIS} allowDecimals={false} />
              <Tooltip
                cursor={{ fill: "var(--dash-hover)" }}
                content={(p: TipProps) => {
                  if (!p.active) return null;
                  const r = rowOf(p);
                  const s = Number(r.sel);
                  const t = Number(r.total);
                  return (
                    <Tip
                      title={String(p.label ?? "")}
                      rows={[
                        {
                          label: sel.name,
                          value: `${trNum(s)} คน`,
                          color: ORANGE,
                        },
                        {
                          label: "อื่น ๆ",
                          value: `${trNum(t - s)} คน`,
                          color: BLUE_SOFT,
                        },
                      ]}
                      foot={`รวม ${trNum(t)} คน${t ? ` · ${sel.name} ${pct0(s / t)}` : ""}`}
                    />
                  );
                }}
              />
              <Bar dataKey="sel" stackId="m" fill={ORANGE} maxBarSize={40} isAnimationActive={false}>
                <LabelList dataKey="sel" content={InLabel} />
              </Bar>
              <Bar dataKey="rest" stackId="m" fill={BLUE_SOFT} maxBarSize={40} radius={[5, 5, 0, 0]} isAnimationActive={false}>
                <LabelList dataKey="total" content={TopLabel} />
              </Bar>
            </BarChart>
          </ChartFrame>
          <Foot>ตัวเลขบนแท่ง = รวมทั้งเดือน · ตัวเลขในแท่งส้ม = {sel.name} · กดรายการทางขวาเพื่อเปลี่ยน</Foot>
        </>
      }
      sideTitle={sideTitle}
      side={
        <RankList
          rows={ranked.map((x) => ({
            name: x.name,
            value: x.total,
            label: `${trNum(x.total)} · ${pct0(x.total / all)}`,
            meta: x.meta,
          }))}
          selected={sel.name}
          onPick={setPick}
        />
      }
    />
  );
}

/** กลุ่มรถของ 4.1 · 5.2 · 5.3 — ลาดกระบัง (`mixerOnly`) = Mixer L / Mixer S */
type Fleet = "all" | "mixer" | "other";
const fleetOptions = ([first, second]: [string, string]): { value: Fleet; label: string }[] => [
  { value: "all", label: "ทั้งหมด" },
  { value: "mixer", label: first },
  { value: "other", label: second },
];

export function CategoryMonthlyChart({ blocks, closed, mixerOnly }: { blocks: [TrCategoryBlock, TrCategoryBlock]; closed: number; mixerOnly: boolean }) {
  const [scope, setScope] = useState<Fleet>("all");
  const options = fleetOptions(mixerOnly ? trSplit(true) : ["Mixer", "Trailer / อื่น"]);
  const [mixer, other] = blocks;
  const rows =
    scope === "mixer"
      ? mixer.rows
      : scope === "other"
        ? other.rows
        : mixer.rows.map((r, i) => ({
            name: r.name,
            total: r.total + other.rows[i].total,
            months: r.months.map((v, m) => v + other.rows[i].months[m]),
          }));
  return (
    <FocusBars
      key={scope}
      items={rows}
      closed={closed}
      title="ผู้ลาออกรายเดือน — หมวดสาเหตุที่เลือกเทียบกับทั้งหมด"
      sideTitle="หมวดสาเหตุ สะสมทั้งปี"
      scopeLabel={scope === "all" ? "ทั้งหมด" : `กลุ่ม ${options.find((o) => o.value === scope)!.label}`}
      toolbar={<DashToggle label="กลุ่มรถ" value={scope} options={options} onChange={setScope} />}
    />
  );
}

export function ExitCountChart({ rows, closed, label }: { rows: TrCountRow[]; closed: number; label: string }) {
  return (
    <FocusBars
      items={rows
        .filter((r) => r.name !== TOTAL)
        .map((r) => ({
          name: r.name,
          total: r.total,
          months: r.months,
          meta: `Turnover Rate สะสม ${trPct(r.rate, 1)}`,
        }))}
      closed={closed}
      title={`${label} รายเดือน — ประเภทรถที่เลือกเทียบกับทั้งหมด`}
      sideTitle={`ประเภทรถ (${label} สะสม)`}
      scopeLabel={`แบบ${label}`}
    />
  );
}

/* ================================================================== 4.2 · 5.1 ตารางความร้อน */

function Matrix({
  rows,
  cols,
  groups,
  tail,
}: {
  rows: { name: string; total: number; values: Num[] }[];
  cols: { top: string; sub?: string; hue: string }[];
  groups?: { label: string; span: number; hue: string }[];
  tail?: { label: string; values: string[] };
}) {
  const compact = useCompact();
  const max = Math.max(0.0001, ...rows.filter((r) => r.name !== TOTAL).flatMap((r) => r.values.map((v) => v ?? 0)));
  return (
    <div className="overflow-x-auto">
      <table
        className={`w-full table-fixed border-separate tabular-nums ${compact ? "min-w-[36rem] border-spacing-[2px] text-11-5" : "min-w-[46rem] border-spacing-[3px] text-12"}`}
      >
        <colgroup>
          <col className="w-28" />
          <col className="w-12" />
        </colgroup>
        <thead>
          {groups ? (
            <tr>
              <th colSpan={2} />
              {groups.map((g) => (
                <th key={g.label} colSpan={g.span} className="pb-1">
                  <span className="block rounded-md py-1 text-11-5 font-semibold text-white" style={{ background: g.hue }}>
                    {g.label}
                  </span>
                </th>
              ))}
              {tail ? <th /> : null}
            </tr>
          ) : null}
          <tr>
            <th className="pb-1 text-left text-11-5 font-medium text-(--dash-mut)">ประเภทรถ</th>
            <th className="pr-2 pb-1 text-right text-11-5 font-medium text-(--dash-mut)">คน</th>
            {cols.map((c) => (
              <th key={c.top + (c.sub ?? "")} className="px-0.5 pb-1 text-center align-bottom font-normal">
                <span className="block text-12 font-semibold text-(--dash-ink)">{c.top}</span>
                {c.sub ? (
                  <span className="block truncate text-10-5 leading-tight text-(--dash-mut)" title={c.sub}>
                    {c.sub}
                  </span>
                ) : null}
              </th>
            ))}
            {tail ? <th className="pb-1 pl-2 text-right align-bottom text-11-5 font-semibold text-(--s2)">{tail.label}</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => {
            const isTotal = r.name === TOTAL;
            const pad = isTotal ? "pt-2" : "";
            return (
              <tr key={r.name}>
                <th
                  scope="row"
                  className={`pr-2 text-left whitespace-nowrap ${pad} ${isTotal ? "font-semibold text-(--dash-ink)" : "font-normal text-(--dash-ink-2)"}`}
                >
                  {isTotal ? "ทุกฟลีท" : r.name}
                </th>
                <td className={`pr-2 text-right ${pad} ${isTotal ? "font-semibold text-(--dash-ink)" : "text-(--dash-mut)"}`}>{trNum(r.total)}</td>
                {r.values.map((v, ci) => {
                  const t = v ? Math.min(1, v / max) : 0;
                  return (
                    <td key={ci} className={pad}>
                      <span
                        title={`${isTotal ? "ทุกฟลีท" : r.name} · ${cols[ci].top}${cols[ci].sub ? ` ${cols[ci].sub}` : ""}: ${v ? pct1(v) : "-"}`}
                        className={`grid ${compact ? "h-6" : "h-8"} place-items-center rounded-md ${isTotal ? "font-bold ring-1 ring-(--dash-axis) ring-inset" : "font-medium"}`}
                        style={{
                          background: v ? `color-mix(in oklab, ${cols[ci].hue} ${Math.round(12 + t * 88)}%, var(--dash-surface))` : "var(--dash-sunken)",
                          color: v ? (t > 0.5 ? "#fff" : "var(--dash-ink)") : "var(--dash-mut)",
                        }}
                      >
                        {v ? pct0(v) : "–"}
                      </span>
                    </td>
                  );
                })}
                {tail ? <td className={`pl-2 text-right font-semibold text-(--s2) ${pad}`}>{tail.values[ri]}</td> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MatrixScale({ hues }: { hues: { label: string; hue: string }[] }) {
  if (useCompact()) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-11-5 text-(--dash-mut)">
      {hues.map((h) => (
        <span key={h.label} className="flex items-center gap-2">
          {h.label}
          <span className="flex h-2.5 w-24 overflow-hidden rounded-full">
            {[15, 35, 55, 75, 100].map((p) => (
              <span
                key={p}
                className="flex-1"
                style={{
                  background: `color-mix(in oklab, ${h.hue} ${p}%, var(--dash-surface))`,
                }}
              />
            ))}
          </span>
        </span>
      ))}
      <span>สีเข้ม = สัดส่วนสูง · % ต่อผู้ลาออกในแถว</span>
    </div>
  );
}

export function CategoryShareChart({ report }: { report: TrReport }) {
  const labels = report.categories.labels;
  const rows = report.categoryByType.map((r) => {
    const known = r.pct.reduce<number>((s, v) => s + (v ?? 0), 0);
    return {
      name: r.name,
      total: r.total,
      values: [...r.pct, r.total ? Math.max(0, 1 - known) : null],
    };
  });
  const all = rows.find((r) => r.name === TOTAL);
  const order = all ? labels.map((l, i) => ({ l, v: all.values[i] ?? 0 })).sort((a, b) => b.v - a.v) : [];
  return (
    <Panel
      insight={
        order.length && order[0].v ? (
          <>
            สาเหตุอันดับ 1 ของทั้งบริษัท <B tone="orange">{`${order[0].l.key} · ${order[0].l.label} ${pct0(order[0].v)}`}</B>
            {order[1]?.v ? (
              <>
                {" "}
                · อันดับ 2 <B>{`${order[1].l.key} · ${order[1].l.label} ${pct0(order[1].v)}`}</B>
              </>
            ) : null}{" "}
            · ดูว่าแถวไหนมีช่องเข้มกว่าแถวรวม = ปัญหาเฉพาะประเภทรถนั้น
          </>
        ) : null
      }
      title="สัดส่วนหมวดสาเหตุ แยกประเภทรถ"
      main={
        <>
          <Matrix
            rows={rows}
            cols={[...labels.map((l) => ({ top: l.key, sub: l.label, hue: BLUE })), { top: "–", sub: "ยังไม่ระบุรหัส", hue: "var(--dash-mut)" }]}
          />
          <MatrixScale hues={[{ label: "น้อย → มาก", hue: BLUE }]} />
        </>
      }
    />
  );
}

export function BandShareChart({ rows }: { rows: TrBandRow[] }) {
  const all = rows.find((r) => r.name === TOTAL);
  const peak = all ? all.pct.reduce<number>((best, v, i) => ((v ?? 0) > (all.pct[best] ?? 0) ? i : best), 0) : -1;
  const earlyOf = (r: TrBandRow) => r.pct.slice(0, EARLY_BANDS).reduce<number>((s, v) => s + (v ?? 0), 0);
  /* ประเภทที่คนออกน้อยกว่า 10 คน % แกว่งเกินไป ไม่ยกมาเป็นข้อสรุป */
  const worst = rows.filter((r) => r.name !== TOTAL && r.exits >= 10).sort((a, b) => earlyOf(b) - earlyOf(a))[0];
  return (
    <Panel
      insight={
        all?.exits ? (
          <>
            ออกภายใน 90 วันแรก <B tone="orange">{pct0(earlyOf(all))}</B> ของผู้ลาออกทั้งหมด · ช่วงที่ออกมากสุด{" "}
            <B>{`${TR_TENURE_BANDS[peak]} (${pct0(all.pct[peak] ?? 0)})`}</B>
            {worst ? (
              <>
                {" "}
                · ประเภทรถที่ออกเร็วสุด <B tone="orange">{`${worst.name} ${pct0(earlyOf(worst))}`}</B>
              </>
            ) : null}
          </>
        ) : null
      }
      title="อายุงานตอนลาออก แยกประเภทรถ"
      main={
        <>
          <Matrix
            rows={rows.map((r) => ({
              name: r.name,
              total: r.exits,
              values: r.pct,
            }))}
            cols={TR_TENURE_BANDS.map((b, i) => ({
              top: b,
              hue: i < EARLY_BANDS ? ORANGE : BLUE,
            }))}
            groups={[
              { label: "ออกเร็ว · ไม่เกิน 90 วัน", span: EARLY_BANDS, hue: ORANGE },
              {
                label: "อยู่ 3 เดือนขึ้นไป",
                span: TR_TENURE_BANDS.length - EARLY_BANDS,
                hue: BLUE,
              },
            ]}
            tail={{
              label: "ออก ≤ 90 วัน",
              values: rows.map((r) => (r.exits ? pct0(earlyOf(r)) : "-")),
            }}
          />
          <MatrixScale
            hues={[
              { label: "ออกเร็ว", hue: ORANGE },
              { label: "อยู่นาน", hue: BLUE },
            ]}
          />
        </>
      }
    />
  );
}

/* ================================================================== 5.2 · 5.3 */

/** ชั้นของแท่ง ล่าง → บน (ช่วง `TR_TENURE_BANDS` ตั้งแต่ from ถึงก่อน to) */
const TENURE_STACK = [
  { key: "d30", label: "ไม่เกิน 30 วัน", color: ORANGE_DEEP, from: 0, to: FIRST_MONTH_BANDS },
  { key: "d90", label: "31-90 วัน", color: ORANGE, from: FIRST_MONTH_BANDS, to: EARLY_BANDS },
  { key: "late", label: "3 เดือนขึ้นไป", color: BLUE, from: EARLY_BANDS, to: TR_TENURE_BANDS.length },
] as const;

/** ไม่เกิน 30 วัน (ส้มเข้ม) / 31-90 วัน (ส้ม) / อยู่นานกว่า (ฟ้า) ต่อเดือน + การกระจายตามช่วงอายุงาน */
export function TenureMonthlyChart({ data, closed, mixerOnly }: { data: TrTenureMonthly; closed: number; mixerOnly: boolean }) {
  const [fleet, setFleet] = useState<Fleet>("all");
  const h = useChartH();
  const pick = (r: TrTenureMonthly["rows"][number], m: number) => (fleet === "mixer" ? r.mixer[m] : fleet === "other" ? r.other[m] : r.mixer[m] + r.other[m]);
  const chart = TR_MONTHS.slice(0, closed + 1).map((name, m) => {
    const [d30, d90, late] = TENURE_STACK.map((s) => sum(data.rows.slice(s.from, s.to).map((r) => pick(r, m))));
    return { name, d30, d90, late, total: d30 + d90 + late };
  });
  const totals = data.rows.map((r) => sum(TR_MONTHS.map((_, m) => pick(r, m))));
  const all = sum(totals);
  const first = sum(totals.slice(0, FIRST_MONTH_BANDS));
  const early = sum(totals.slice(0, EARLY_BANDS));
  const peak = totals.indexOf(Math.max(...totals));
  const toolbar = <DashToggle label="กลุ่มรถ" value={fleet} options={fleetOptions(trSplit(mixerOnly))} onChange={setFleet} />;

  if (!all) return <Panel title="ผู้ลาออกรายเดือน แยกอายุงานตอนออก" toolbar={toolbar} main={<Empty>ยังไม่มีผู้ลาออกในกลุ่มนี้</Empty>} />;

  return (
    <Panel
      insight={
        <>
          ออกภายใน 30 วัน <B tone="orange">{`${trNum(first)} คน (${pct0(first / all)})`}</B> · ภายใน 90 วัน{" "}
          <B tone="orange">{`${trNum(early)} คน (${pct0(early / all)})`}</B> จาก {trNum(all)} คน · มากสุด{" "}
          <B>{`${TR_TENURE_BANDS[peak]} (${trNum(totals[peak])} คน)`}</B>
        </>
      }
      title="ผู้ลาออกรายเดือน แยกอายุงานตอนออก"
      toolbar={toolbar}
      legend={<Key items={TENURE_STACK.map(({ label, color }) => ({ label, color }))} />}
      main={
        <ChartFrame height={h}>
          <BarChart data={chart} margin={{ top: 22, right: 4, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="name" {...AXIS} interval={0} />
            <YAxis {...AXIS} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: "var(--dash-hover)" }}
              content={(p: TipProps) => {
                if (!p.active) return null;
                const r = rowOf(p);
                const d30 = Number(r.d30);
                const d90 = d30 + Number(r.d90);
                const t = Number(r.total);
                return (
                  <Tip
                    title={String(p.label ?? "")}
                    rows={TENURE_STACK.map((x) => ({ label: x.label, value: `${trNum(Number(r[x.key]))} คน`, color: x.color }))}
                    foot={`รวม ${trNum(t)} คน${t ? ` · ≤ 30 วัน ${pct0(d30 / t)} · ≤ 90 วัน ${pct0(d90 / t)}` : ""}`}
                  />
                );
              }}
            />
            <Bar dataKey="d30" stackId="t" fill={ORANGE_DEEP} maxBarSize={40} isAnimationActive={false}>
              <LabelList dataKey="d30" content={InLabel} />
            </Bar>
            <Bar dataKey="d90" stackId="t" fill={ORANGE} maxBarSize={40} isAnimationActive={false}>
              <LabelList dataKey="d90" content={InLabel} />
            </Bar>
            <Bar dataKey="late" stackId="t" fill={BLUE} maxBarSize={40} radius={[5, 5, 0, 0]} isAnimationActive={false}>
              <LabelList dataKey="late" content={InLabel} />
              <LabelList dataKey="total" content={TopLabel} />
            </Bar>
          </BarChart>
        </ChartFrame>
      }
      sideTitle="รวมทั้งปี ตามช่วงอายุงาน"
      side={
        <RankList
          rows={TR_TENURE_BANDS.map((b, i) => ({
            name: b,
            value: totals[i],
            label: totals[i] ? `${trNum(totals[i])} · ${pct0(totals[i] / all)}` : "-",
            color: i < FIRST_MONTH_BANDS ? ORANGE_DEEP : i < EARLY_BANDS ? ORANGE : BLUE,
            badge: i === peak ? "สูงสุด" : undefined,
          }))}
        />
      }
    />
  );
}
