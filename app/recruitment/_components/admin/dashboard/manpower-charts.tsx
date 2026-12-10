"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Lightbulb } from "lucide-react";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { ChartFrame } from "@/components/dashboard/chart";
import { MP_GROUPS, actualOf, fmtNum, recruitOf, signed, sumCounts, type MpCounts, type MpRow, type MpTrendPoint } from "@/app/recruitment/_lib/dashboard/manpower-daily-shared";
import { RECRUIT_SITES } from "@/app/recruitment/_lib/sites";

/**
 * มุมมองกราฟของ Manpower หน้าเดียว (`manpower-daily-section.tsx`) — หนึ่งช่อง = หนึ่งคำถามของผู้บริหาร
 *
 * **สีตามความหมาย** — เขียวเข้ม = ปฏิบัติงาน/เข้าใหม่ · เขียวอ่อน = ฝึกงาน (OJT) · ส้ม = ยังขาด/ลาออก (จุดที่ต้องจัดการ) · เทา = เป้า/บริบท
 * ทุกกราฟขึ้นต้นด้วยบรรทัดสรุป (`Insight`) อ่านตัวเลขสำคัญได้โดยไม่ต้องชี้
 *
 * · 1.1 เต็มเป้า × กลุ่มงาน → แท่ง 100% ปฏิบัติงาน | ฝึกงาน | ว่าง (กลุ่มเล็กไม่จมเพราะเทียบเป็นสัดส่วน)
 * · 1.2 แนวโน้ม → พื้นที่ “มีคนแล้ว” เทียบเส้นประ “เป้าคน” หรือเส้น % เต็มเป้า (สลับที่หัวช่อง)
 * · 1.3 เทียบสาขา → แถบสัดส่วน + ตัวเลขหลักต่อสาขา
 * · 2.1 ลูกค้าที่ขาดคน → Pareto: แท่งรอสรรหา/รอฝึกงาน + เส้น % สะสม · กดแท่ง = กรองลูกค้านั้น
 * · 2.2 ท่อสรรหา → แถบตามขั้น รอสรรหา → รอฝึกงาน → กำลังฝึก → รอรับรถ (ขั้นที่ค้างมากสุดเป็นส้ม)
 * · 3.1 เข้า–ออก เดือนนี้ → แท่งคู่ เข้าใหม่ / ลาออก ต่อกลุ่มงาน + ป้ายสุทธิ
 *
 * `BigCtx` = วาดในกล่องโฟกัส (กราฟสูง 320px) · ปกติ = ช่องเล็ก 170px
 */

export const BigCtx = createContext(false);
const useBig = () => useContext(BigCtx);
const useChartH = () => (useBig() ? 320 : 170);

export const ACTIVE = "var(--mp-c1)";
export const OJT = "var(--mp-c2)";
export const GAP = "var(--s2)";
const GAP_SOFT = "color-mix(in oklab, var(--s2) 45%, var(--dash-surface))";
const TARGET = "var(--dash-ink-2)";
const AXIS = { tickLine: false, axisLine: false } as const;

/** แท่งหางล่องหน (เล็กมาก) ท้ายกองแท่ง — ป้ายผลรวมขึ้นเสมอแม้ชิ้นสุดท้ายเป็นศูนย์ */
const END = 1e-6;
const pct = (a: number, b: number, d = 1) => (b ? `${((a / b) * 100).toFixed(d)}%` : "–");

/* ================================================================== ชิ้นร่วม */

export function B({ children, tone }: { children: ReactNode; tone?: "good" | "gap" }) {
  return <b className={`font-semibold ${tone === "gap" ? "text-(--s2)" : tone === "good" ? "text-(--mp-c1)" : "text-(--dash-ink)"}`}>{children}</b>;
}

export function Insight({ children }: { children: ReactNode }) {
  const big = useBig();
  return (
    <p
      className={`flex items-start rounded-lg bg-(--dash-sunken) ring-1 ring-(--dash-ring) ring-inset text-(--dash-ink-2) ${
        big ? "mb-4 gap-2.5 px-3.5 py-2.5 text-13 leading-relaxed" : "mb-2 gap-1.5 px-2.5 py-1.5 text-11-5 leading-snug"
      }`}
    >
      <Lightbulb size={big ? 16 : 13} className="mt-px flex-none text-(--s2)" aria-hidden />
      <span className={big ? "" : "line-clamp-2"}>{children}</span>
    </p>
  );
}

export function Key({ items }: { items: { label: string; color: string; line?: boolean; dash?: boolean }[] }) {
  return (
    <ul className="mb-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-11-5 text-(--dash-ink-2)">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          {it.dash ? (
            <span aria-hidden className="w-4 border-t-2 border-dashed" style={{ borderColor: it.color }} />
          ) : (
            <span aria-hidden className={it.line ? "h-[3px] w-4 rounded-full" : "size-2.5 rounded-[3px]"} style={{ background: it.color }} />
          )}
          {it.label}
        </li>
      ))}
    </ul>
  );
}

function Empty({ children = "ไม่มีข้อมูลตามตัวกรอง" }: { children?: ReactNode }) {
  return <p className="grid h-32 place-items-center rounded-lg border border-dashed border-(--dash-axis) text-12-5 text-(--dash-mut)">{children}</p>;
}

function Tip({ title, rows, foot }: { title: string; rows: { label: string; value: string; color?: string }[]; foot?: ReactNode }) {
  return (
    <div className="min-w-44 rounded-[10px] border border-(--dash-ring) bg-(--dash-raise) px-3 py-2.5 text-12 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.25)]">
      <p className="mb-1.5 font-semibold text-(--dash-ink)">{title}</p>
      <ul className="flex flex-col gap-1">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2 text-(--dash-ink-2)">
            <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: r.color ?? "transparent" }} />
            <span className="flex-1">{r.label}</span>
            <span className="font-semibold text-(--dash-ink) tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
      {foot ? <div className="mt-1.5 border-t border-(--dash-grid) pt-1.5 text-(--dash-mut)">{foot}</div> : null}
    </div>
  );
}

type TipProps = { active?: boolean; label?: unknown; payload?: readonly { payload?: Record<string, unknown> }[] };
const rowOf = <T,>(p: TipProps) => (p.payload?.[0]?.payload ?? {}) as T;

/* ================================================================== 1.1 เต็มเป้า × กลุ่มงาน */

export interface GroupStat {
  name: string;
  t: MpCounts;
}

export function groupStats(rows: readonly MpRow[]): GroupStat[] {
  return MP_GROUPS.map((g) => ({ name: g, t: sumCounts(rows.filter((r) => r.group === g)) })).filter((g) => recruitOf(g.t) > 0);
}

export function FillByGroupChart({ groups }: { groups: GroupStat[] }) {
  const h = useChartH();
  if (!groups.length) return <Empty />;
  const data = groups.map((g) => {
    const r = recruitOf(g.t);
    return {
      name: g.name,
      active: g.t.active / r,
      ojt: g.t.ojt / r,
      vacant: g.t.vacant / r,
      end: END,
      label: `${pct(actualOf(g.t), r)}${g.t.vacant ? ` · ขาด ${fmtNum(g.t.vacant)}` : ""}`,
      g,
    };
  });
  const sorted = [...groups].sort((a, b) => actualOf(a.t) / recruitOf(a.t) - actualOf(b.t) / recruitOf(b.t));
  const lo = sorted[0];
  const hi = sorted[sorted.length - 1];
  return (
    <div>
      <Insight>
        ต่ำสุด <B tone="gap">{lo.name}</B> เต็มเป้า <B tone="gap">{pct(actualOf(lo.t), recruitOf(lo.t))}</B> (ขาด {fmtNum(lo.t.vacant)} คน)
        {sorted.length > 1 ? (
          <>
            {" "}
            · สูงสุด <B tone="good">{hi.name}</B> {pct(actualOf(hi.t), recruitOf(hi.t))}
          </>
        ) : null}
      </Insight>
      <Key
        items={[
          { label: "ปฏิบัติงาน", color: ACTIVE },
          { label: "ฝึกงาน (OJT)", color: OJT },
          { label: "ยังขาด", color: GAP },
        ]}
      />
      <ChartFrame height={Math.max(h, groups.length * 30)}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 104, bottom: 0, left: 0 }} barCategoryGap="22%">
          <XAxis type="number" domain={[0, 1]} hide />
          <YAxis type="category" dataKey="name" {...AXIS} width={72} interval={0} />
          <ReferenceLine x={0.9} stroke="var(--dash-axis)" strokeDasharray="3 3" />
          <Tooltip
            cursor={{ fill: "var(--dash-hover)" }}
            content={(p: TipProps) => {
              if (!p.active) return null;
              const { g } = rowOf<{ g: GroupStat }>(p);
              const r = recruitOf(g.t);
              return (
                <Tip
                  title={`${g.name} · เป้า ${fmtNum(r)} คน`}
                  rows={[
                    { label: "ปฏิบัติงาน", value: fmtNum(g.t.active), color: ACTIVE },
                    { label: "ฝึกงาน (OJT)", value: fmtNum(g.t.ojt), color: OJT },
                    { label: "ยังขาด", value: fmtNum(g.t.vacant), color: GAP },
                  ]}
                  foot={`เต็มเป้า ${pct(actualOf(g.t), r)} · เส้นประ = 90%`}
                />
              );
            }}
          />
          <Bar dataKey="active" stackId="a" fill={ACTIVE} isAnimationActive={false} />
          <Bar dataKey="ojt" stackId="a" fill={OJT} isAnimationActive={false} />
          <Bar dataKey="vacant" stackId="a" fill={GAP} isAnimationActive={false} />
          <Bar dataKey="end" stackId="a" fill="transparent" isAnimationActive={false}>
            <LabelList dataKey="label" position="right" offset={8} className="fill-(--dash-ink) text-11-5 font-semibold" />
          </Bar>
        </BarChart>
      </ChartFrame>
    </div>
  );
}

/* ================================================================== 1.2 แนวโน้ม */

export type TrendMetric = "people" | "pct";

/** จุดล่าสุดที่วันที่ ≤ `iso` − 7 วัน (`key` ของงวดรายวัน = วันที่ ISO) */
export function weekAgo<T extends { key: string }>(points: readonly T[], iso: string): T | undefined {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7);
  const cut = d.toISOString().slice(0, 10);
  return [...points].reverse().find((p) => p.key <= cut);
}

export function TrendChart({ series, metric, period, filtered }: { series: MpTrendPoint[]; metric: TrendMetric; period: "day" | "week" | "month"; filtered: boolean }) {
  const h = useChartH();
  if (series.length < 2) return <Empty>ยังมีข้อมูลไม่พอวาดแนวโน้ม (ระบบบันทึกยอดทุกวันที่เปิดหน้านี้)</Empty>;
  const data = series.map((s) => ({ ...s, actual: Math.round((s.active + s.ojt) * 10) / 10 }));
  const last = data[data.length - 1];
  /* รายวัน = จุดล่าสุดที่ห่าง ≥ 7 วัน (ระบบบันทึกเฉพาะวันที่เปิดหน้า วันจึงไม่ต่อเนื่อง) · สัปดาห์/เดือน = งวดก่อน */
  const base = (period === "day" ? weekAgo(data, last.key) : data[data.length - 2]) ?? data[0];
  const dPct = last.fullPct != null && base.fullPct != null ? last.fullPct - base.fullPct : null;
  const dPeople = last.actual - base.actual;
  const pctVals = data.map((d) => d.fullPct).filter((v): v is number => v != null);
  const lowPct = Math.max(0, Math.floor(Math.min(...pctVals) - 2));

  return (
    <div>
      <Insight>
        ล่าสุด ({last.label}) เต็มเป้า <B tone={last.fullPct != null && last.fullPct < 90 ? "gap" : "good"}>{last.fullPct == null ? "–" : `${last.fullPct.toFixed(1)}%`}</B> · มีคน{" "}
        {fmtNum(last.actual)} / เป้า {fmtNum(last.recruit)} คน
        {dPct != null ? (
          <>
            {" "}
            — เทียบ {base.label}{" "}
            <B tone={dPct < 0 ? "gap" : "good"}>
              {dPct >= 0 ? "+" : "−"}
              {Math.abs(dPct).toFixed(1)} จุด
            </B>{" "}
            (คน {signed(Math.round(dPeople))})
          </>
        ) : null}
        {filtered ? " · กรองแล้วใช้ยอดที่ระบบบันทึกเท่านั้น" : ""}
      </Insight>
      <Key
        items={
          metric === "people"
            ? [
                { label: "มีคนแล้ว (ปฏิบัติงาน + ฝึกงาน)", color: ACTIVE },
                { label: "เป้าคน", color: TARGET, dash: true },
              ]
            : [
                { label: "% เต็มเป้า", color: ACTIVE, line: true },
                { label: "90%", color: GAP, dash: true },
              ]
        }
      />
      <ChartFrame height={h}>
        <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -4 }}>
          <defs>
            <linearGradient id="mp-actual" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--mp-c1)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--mp-c1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" {...AXIS} minTickGap={24} />
          {metric === "people" ? (
            <YAxis {...AXIS} width={44} domain={[(min: number) => Math.max(0, Math.floor((min - 15) / 10) * 10), (max: number) => Math.ceil((max + 5) / 10) * 10]} tickFormatter={fmtNum} />
          ) : (
            <YAxis {...AXIS} width={44} domain={[lowPct, 100]} tickFormatter={(v: number) => `${v}%`} />
          )}
          <Tooltip
            cursor={{ stroke: "var(--dash-axis)", strokeDasharray: "3 3" }}
            content={(p: TipProps) => {
              if (!p.active) return null;
              const r = rowOf<(typeof data)[number]>(p);
              return (
                <Tip
                  title={r.long}
                  rows={[
                    { label: "ปฏิบัติงาน", value: fmtNum(r.active), color: ACTIVE },
                    { label: "ฝึกงาน (OJT)", value: fmtNum(r.ojt), color: OJT },
                    { label: "ยังขาด", value: fmtNum(r.vacant), color: GAP },
                    { label: "เป้าคน", value: fmtNum(r.recruit), color: TARGET },
                  ]}
                  foot={`เต็มเป้า ${r.fullPct == null ? "–" : `${r.fullPct.toFixed(1)}%`}`}
                />
              );
            }}
          />
          {metric === "people" ? (
            <>
              <Area dataKey="actual" type="monotone" stroke={ACTIVE} strokeWidth={2} fill="url(#mp-actual)" isAnimationActive={false} />
              <Line dataKey="recruit" type="monotone" stroke={TARGET} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </>
          ) : (
            <>
              <ReferenceLine y={90} stroke={GAP} strokeDasharray="4 4" />
              <Line dataKey="fullPct" type="monotone" stroke={ACTIVE} strokeWidth={2.25} dot={series.length <= 20 ? { r: 2.5, strokeWidth: 0, fill: ACTIVE } : false} isAnimationActive={false} />
            </>
          )}
        </ComposedChart>
      </ChartFrame>
    </div>
  );
}

/* ================================================================== 1.3 เทียบสาขา */

export interface SiteStat {
  key: string;
  label: string;
  t: MpCounts;
}

export function siteStats(rows: readonly MpRow[]): SiteStat[] {
  return RECRUIT_SITES.map((s) => ({ key: s.key, label: s.label, t: sumCounts(rows.filter((r) => r.site === s.key)) })).filter((s) => recruitOf(s.t) > 0);
}

export function SiteCompare({ sites }: { sites: SiteStat[] }) {
  const big = useBig();
  if (!sites.length) return <Empty />;
  const worst = [...sites].sort((a, b) => actualOf(a.t) / recruitOf(a.t) - actualOf(b.t) / recruitOf(b.t))[0];
  return (
    <div>
      <Insight>
        {sites.length > 1 ? (
          <>
            ขาดสัดส่วนมากสุด <B tone="gap">{worst.label}</B> เต็มเป้า {pct(actualOf(worst.t), recruitOf(worst.t))} · ว่าง {fmtNum(worst.t.vacant)} จาก{" "}
            {fmtNum(sites.reduce((n, s) => n + s.t.vacant, 0))} คน
          </>
        ) : (
          <>
            {worst.label} เต็มเป้า <B>{pct(actualOf(worst.t), recruitOf(worst.t))}</B> · ว่าง {fmtNum(worst.t.vacant)} คน
          </>
        )}
      </Insight>
      <ul className={`flex flex-col ${big ? "gap-5" : "gap-3"}`}>
        {sites.map((s) => {
          const r = recruitOf(s.t);
          const net = s.t.newhire - s.t.resign;
          return (
            <li key={s.key} className="rounded-lg border border-(--dash-grid) px-2.5 py-2">
              <p className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-12-5 font-semibold text-(--dash-ink)">{s.label}</span>
                <span className="text-16 leading-none font-bold text-(--dash-ink) tabular-nums">{pct(actualOf(s.t), r)}</span>
              </p>
              <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-(--dash-sunken)" aria-hidden>
                <span style={{ width: `${(s.t.active / r) * 100}%`, background: ACTIVE }} />
                <span style={{ width: `${(s.t.ojt / r) * 100}%`, background: OJT }} />
                <span style={{ width: `${(s.t.vacant / r) * 100}%`, background: GAP }} />
              </div>
              <dl className="mt-1.5 grid grid-cols-3 gap-1 text-11-5 tabular-nums">
                <div>
                  <dt className="text-(--dash-mut)">มีคน / เป้า</dt>
                  <dd className="font-semibold text-(--dash-ink)">
                    {fmtNum(actualOf(s.t))} / {fmtNum(r)}
                  </dd>
                </div>
                <div>
                  <dt className="text-(--dash-mut)">ยังขาด</dt>
                  <dd className={`font-semibold ${s.t.vacant ? "text-(--s2)" : "text-(--dash-ink)"}`}>{fmtNum(s.t.vacant)}</dd>
                </div>
                <div>
                  <dt className="text-(--dash-mut)">สุทธิเดือนนี้</dt>
                  <dd className={`font-semibold ${net < 0 ? "text-(--dash-bad)" : net > 0 ? "text-(--mp-c1)" : "text-(--dash-ink)"}`}>{signed(net)}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ================================================================== 2.1 ลูกค้าที่ขาดคน (Pareto) */

/** ผลรวมสะสม */
export const cumulative = (xs: readonly number[]) => xs.reduce<number[]>((out, x) => [...out, (out[out.length - 1] ?? 0) + x], []);

export interface CustomerGap {
  name: string;
  t: MpCounts;
}

export function customerGaps(rows: readonly MpRow[]): CustomerGap[] {
  const m = new Map<string, MpRow[]>();
  for (const r of rows) m.set(r.customer, [...(m.get(r.customer) ?? []), r]);
  return [...m.entries()]
    .map(([name, rs]) => ({ name, t: sumCounts(rs) }))
    .filter((c) => c.t.vacant > 0)
    .sort((a, b) => b.t.vacant - a.t.vacant || a.name.localeCompare(b.name, "th"));
}

export function GapParetoChart({ gaps, onPick }: { gaps: CustomerGap[]; onPick?: (customer: string) => void }) {
  const h = useChartH();
  /* ช่องเล็ก 10 ลูกค้าแรก · กล่องโฟกัส 20 */
  const top = useBig() ? 20 : 10;
  if (!gaps.length) return <Empty>ไม่มีอัตราว่าง — เต็มเป้าทุกลูกค้า</Empty>;
  const total = gaps.reduce((n, g) => n + g.t.vacant, 0);
  const cum = cumulative(gaps.map((g) => g.t.vacant));
  const data = gaps.slice(0, top).map((g, i) => ({ name: g.name, open: g.t.open, waiting: g.t.waiting, vacant: g.t.vacant, cum: (cum[i] / total) * 100, end: END, g }));
  /* กี่ลูกค้าแรกครอบคลุม ≥ 80% ของอัตราว่าง */
  let n80 = 0;
  for (let i = 0, acc = 0; i < gaps.length; i++) {
    acc += gaps[i].t.vacant;
    if (acc / total >= 0.8) {
      n80 = i + 1;
      break;
    }
  }
  const head = gaps[0];
  return (
    <div>
      <Insight>
        อัตราว่างรวม <B tone="gap">{fmtNum(total)} คน</B> ใน {fmtNum(gaps.length)} ลูกค้า · <B>{fmtNum(n80)} ลูกค้าแรก</B> = 80% ของที่ขาด · มากสุด <B tone="gap">{head.name}</B>{" "}
        {fmtNum(head.t.vacant)} คน (รอสรรหา {fmtNum(head.t.open)} · รอฝึก {fmtNum(head.t.waiting)})
        {onPick ? " · กดแท่งเพื่อกรองลูกค้า" : ""}
      </Insight>
      <Key
        items={[
          { label: "รอสรรหา (Open)", color: GAP },
          { label: "รอฝึกงาน (Waiting)", color: GAP_SOFT },
          { label: "% สะสม", color: TARGET, line: true },
        ]}
      />
      <ChartFrame height={h}>
        <ComposedChart data={data} margin={{ top: 14, right: 4, bottom: 0, left: -12 }} barCategoryGap="24%">
          <CartesianGrid vertical={false} />
          <XAxis dataKey="name" {...AXIS} interval={0} tick={{ fontSize: 11 }} tickFormatter={(v: string) => (v.length > 11 ? `${v.slice(0, 10)}…` : v)} />
          <YAxis yAxisId="n" {...AXIS} width={36} allowDecimals={false} />
          <YAxis yAxisId="p" orientation="right" {...AXIS} width={38} domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} />
          <Tooltip
            cursor={{ fill: "var(--dash-hover)" }}
            content={(p: TipProps) => {
              if (!p.active) return null;
              const r = rowOf<(typeof data)[number]>(p);
              return (
                <Tip
                  title={r.name}
                  rows={[
                    { label: "รอสรรหา", value: fmtNum(r.open), color: GAP },
                    { label: "รอฝึกงาน", value: fmtNum(r.waiting), color: GAP_SOFT },
                    { label: "เต็มเป้า", value: pct(actualOf(r.g.t), recruitOf(r.g.t)) },
                  ]}
                  foot={`สะสม ${r.cum.toFixed(0)}% ของอัตราว่างทั้งหมด`}
                />
              );
            }}
          />
          <Bar yAxisId="n" dataKey="open" stackId="v" fill={GAP} isAnimationActive={false} cursor={onPick ? "pointer" : undefined} onClick={(d: { name?: string }) => d.name && onPick?.(d.name)} />
          <Bar
            yAxisId="n"
            dataKey="waiting"
            stackId="v"
            fill={GAP_SOFT}
            isAnimationActive={false}
            cursor={onPick ? "pointer" : undefined}
            onClick={(d: { name?: string }) => d.name && onPick?.(d.name)}
          />
          <Bar yAxisId="n" dataKey="end" stackId="v" fill="transparent" isAnimationActive={false}>
            <LabelList dataKey="vacant" position="top" offset={4} className="fill-(--dash-ink) text-11 font-semibold" />
          </Bar>
          <Line yAxisId="p" dataKey="cum" type="monotone" stroke={TARGET} strokeWidth={1.5} dot={{ r: 2.5, strokeWidth: 0, fill: TARGET }} isAnimationActive={false} />
          <ReferenceLine yAxisId="p" y={80} stroke="var(--dash-axis)" strokeDasharray="3 3" />
        </ComposedChart>
      </ChartFrame>
    </div>
  );
}

/* ================================================================== 2.2 ท่อสรรหา */

export function pipelineStages(t: MpCounts) {
  return [
    { key: "open", label: "รอสรรหา", en: "Open", value: t.open, part: "ยังขาด" },
    { key: "waiting", label: "รอฝึกงาน", en: "Waiting", value: t.waiting, part: "ยังขาด" },
    { key: "inTraining", label: "กำลังฝึกงาน", en: "Training", value: t.inTraining, part: "OJT" },
    { key: "waitTruck", label: "รอรับรถ", en: "Wait truck", value: t.waitTruck, part: "OJT" },
  ] as const;
}

export function PipelineChart({ t, interview }: { t: MpCounts; interview: number }) {
  const big = useBig();
  const stages = pipelineStages(t);
  const total = stages.reduce((n, s) => n + s.value, 0);
  const max = Math.max(1, ...stages.map((s) => s.value));
  const neck = [...stages].sort((a, b) => b.value - a.value)[0];
  return (
    <div>
      <Insight>
        ในท่อ <B>{fmtNum(total)} คน</B> · ค้างมากสุดที่ <B tone="gap">{neck.label}</B> {fmtNum(neck.value)} คน ({pct(neck.value, total, 0)})
        {t.resignTraining ? (
          <>
            {" "}
            · หลุดช่วงฝึกเดือนนี้ <B tone="gap">{fmtNum(t.resignTraining)}</B>
          </>
        ) : null}
      </Insight>
      <ol className={`flex flex-col ${big ? "gap-3" : "gap-1.5"}`}>
        {stages.map((s, i) => (
          <li key={s.key} className="grid grid-cols-[5.5rem_minmax(0,1fr)_2.5rem] items-center gap-2">
            <span className="truncate text-11-5 text-(--dash-ink-2)">
              <span className="mr-1 text-(--dash-mut) tabular-nums">{i + 1}</span>
              {s.label}
            </span>
            <span className={`relative rounded-md bg-(--dash-sunken) ${big ? "h-7" : "h-5"}`}>
              <span
                className="absolute inset-y-0 left-0 rounded-md"
                style={{ width: `${Math.max(s.value ? 3 : 0, (s.value / max) * 100)}%`, background: s.key === neck.key && s.value ? GAP : s.part === "OJT" ? OJT : GAP_SOFT }}
              />
            </span>
            <span className="text-right text-12-5 font-semibold text-(--dash-ink) tabular-nums">{fmtNum(s.value)}</span>
          </li>
        ))}
      </ol>
      <dl className="mt-2.5 grid grid-cols-3 divide-x divide-(--dash-grid) border-t border-(--dash-grid) pt-2 text-center tabular-nums">
        {[
          { label: "สัมภาษณ์วันนี้", value: interview },
          { label: "เริ่มฝึกวันนี้", value: t.training },
          { label: "หลุดช่วงฝึก (ด.)", value: t.resignTraining, bad: true },
        ].map((x) => (
          <div key={x.label} className="min-w-0 px-1">
            <dt className="truncate text-10-5 text-(--dash-mut)">{x.label}</dt>
            <dd className={`text-14 font-bold ${x.bad && x.value ? "text-(--s2)" : "text-(--dash-ink)"}`}>{fmtNum(x.value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ================================================================== 3.1 เข้า–ออก เดือนนี้ */

export function MovementChart({ groups }: { groups: GroupStat[] }) {
  const h = useChartH();
  const list = groups.filter((g) => g.t.newhire || g.t.resign);
  if (!list.length) return <Empty>เดือนนี้ยังไม่มีคนเข้า/ออก</Empty>;
  const data = list.map((g) => ({
    name: g.name,
    newhire: g.t.newhire,
    resign: g.t.resign,
    net: g.t.newhire - g.t.resign,
    netLabel: `${fmtNum(g.t.resign)}  (สุทธิ ${signed(g.t.newhire - g.t.resign)})`,
  }));
  const t = sumCounts(list.map((g) => g.t));
  const net = t.newhire - t.resign;
  const worst = [...list].sort((a, b) => a.t.newhire - a.t.resign - (b.t.newhire - b.t.resign))[0];
  const lim = Math.max(1, ...data.map((d) => Math.max(d.newhire, d.resign)));
  return (
    <div>
      <Insight>
        เข้า <B tone="good">{fmtNum(t.newhire)}</B> · ออก <B tone="gap">{fmtNum(t.resign)}</B> · สุทธิ <B tone={net < 0 ? "gap" : "good"}>{signed(net)}</B>
        {worst.t.newhire - worst.t.resign < 0 ? (
          <>
            {" "}
            · ติดลบมากสุด <B tone="gap">{worst.name}</B> {signed(worst.t.newhire - worst.t.resign)}
          </>
        ) : null}
      </Insight>
      <Key
        items={[
          { label: "เข้าใหม่", color: ACTIVE },
          { label: "ลาออก", color: GAP },
        ]}
      />
      <ChartFrame height={Math.max(h, list.length * 38)}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 100, bottom: 0, left: 0 }} barCategoryGap="20%" barGap={2}>
          <XAxis type="number" domain={[0, lim]} hide />
          <YAxis type="category" dataKey="name" {...AXIS} width={72} interval={0} />
          <Tooltip
            cursor={{ fill: "var(--dash-hover)" }}
            content={(p: TipProps) => {
              if (!p.active) return null;
              const r = rowOf<(typeof data)[number]>(p);
              return (
                <Tip
                  title={`${r.name} · เดือนนี้`}
                  rows={[
                    { label: "เข้าใหม่", value: fmtNum(r.newhire), color: ACTIVE },
                    { label: "ลาออก", value: fmtNum(r.resign), color: GAP },
                  ]}
                  foot={`สุทธิ ${signed(r.net)}`}
                />
              );
            }}
          />
          <Bar dataKey="newhire" fill={ACTIVE} radius={[0, 3, 3, 0]} isAnimationActive={false}>
            <LabelList dataKey="newhire" position="right" offset={4} className="fill-(--dash-ink-2) text-11" />
          </Bar>
          <Bar dataKey="resign" fill={GAP} radius={[0, 3, 3, 0]} isAnimationActive={false}>
            <LabelList dataKey="netLabel" position="right" offset={4} className="fill-(--dash-ink) text-11 font-semibold" />
          </Bar>
        </BarChart>
      </ChartFrame>
    </div>
  );
}
