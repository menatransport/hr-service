"use client";

import type { KeyboardEvent, RefObject } from "react";
import Link from "next/link";
import { SquareArrowOutUpRight } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import { PhotoPreview } from "@/components/ui/photo-preview";

import { KPIS, LEAVE_LIMIT, MONTHS, baht, monthState, type AwardDriver, type DriverSummary } from "../_lib/award";
import { KpiCell, MARK_LABEL, MonthCell, StandingName, avatarTint, monthText, noResultText, standingTone, tone } from "./art";
import s from "./award.module.css";

export type AwardRow = { d: AwardDriver; sum: DriverSummary };

export const profileHref = (code: string) => `/recruitment/admin/drivers/${encodeURIComponent(code)}`;

/** บรรทัดรองใต้ชื่อ */
export const driverSub = (d: AwardDriver) =>
  [d.code, d.fleet, d.plant, d.site === "sbp" && d.branch, d.isNew && "พจส.ใหม่", d.transfer && "ย้ายสาขา"].filter(Boolean).join(" · ");

/** บรรทัดรองใต้ระดับรางวัล */
export function standingSub({ standing: st, needMore }: DriverSummary): string {
  if (st.kind === "out") return st.reason;
  if (st.kind === "none") return "";
  if (st.final) return `${baht(st.tier.amount)} บาท · โบนัส ${st.tier.bonus}`;
  return needMore ? `ผ่านอีก ${needMore} เดือน` : "รอผลเดือนสุดท้าย";
}

/**
 * ตารางเดียวของหน้า — 10 เดือน | รายข้อของเดือนที่เลือก | ทั้งปี
 * · กดหัวเดือน = เปลี่ยนเดือนที่กางรายข้อ · กดแถว/ช่อง = แผงขวา
 * · ปุ่มในช่องเดือนไม่รับ Tab (คีย์บอร์ดเลือกเดือนในแผงขวา) ไม่งั้นหน้าละ 500 จุดหยุด
 */
export function AwardTable({
  rows,
  focus,
  latest,
  published,
  passByMonth,
  failByKpi,
  caption,
  open,
  onFocus,
  onOpen,
  onCriteria,
  scrollRef,
  empty,
}: {
  /** แถวของหน้านี้ */
  rows: AwardRow[];
  focus: number;
  latest: number;
  published: number;
  passByMonth: number[];
  failByKpi: number[];
  caption: string;
  open: string | null;
  onFocus: (m: number) => void;
  onOpen: (code: string, month?: number) => void;
  onCriteria: () => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  empty: React.ReactNode;
}) {
  const band = (i: number) => (i === focus ? `${s.boxL} ${s.boxR}` : "");
  const edge = (i: number) => (i > published ? s.draft : "");
  const kpiEdge = (i: number) => (i === 0 ? s.boxL : i === KPIS.length - 1 ? s.boxR : s.boxMid);

  function moveMonth(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
    if (next < 0 || next >= MONTHS.length) return;
    e.preventDefault();
    e.currentTarget.closest("tr")?.querySelector<HTMLButtonElement>(`[data-month="${next}"]`)?.focus();
  }

  return (
    /* `relative` — หน้าซูม 80% ทำให้ Chrome นับแถวที่ล้นกล่องนี้เป็นความสูงของหน้า (เลื่อนลงไปเจอพื้นว่าง) */
    <div ref={scrollRef} className="relative hidden max-h-[max(420px,calc(100dvh-350px))] overflow-auto md:block">
      <table className={`${s.table} text-13`}>
        <caption className="sr-only">{caption}</caption>
        {/* เป็น % ให้ทุกคอลัมน์ขยายตามจอ — จอกว้างชื่อกับผลจะได้ไม่ห่างกัน */}
        <colgroup>
          <col />
          {MONTHS.map((m) => <col key={m.short} style={{ width: "3.3%" }} />)}
          {KPIS.map((k) => <col key={k.no} style={{ width: k.no === 7 ? "4%" : "3.4%" }} />)}
          {["3.8%", "3%", "4.2%", "3.2%", "11.5%"].map((width, i) => <col key={i} style={{ width }} />)}
        </colgroup>
        <thead className="text-12">
          <tr>
            <th rowSpan={2} scope="col" className={`${s.name} text-left`}>พจส.</th>
            <th colSpan={MONTHS.length} scope="colgroup" className={s.monthHead}>
              ผลรายเดือน <span className="font-normal">· กดชื่อเดือนเพื่อดูรายข้อ</span>
            </th>
            <th colSpan={KPIS.length} scope="colgroup" className={`${s.bandHead} ${s.boxT} ${s.boxL} ${s.boxR}`}>
              <span className="inline-flex items-center gap-2">
                {MONTHS[focus].full} รายข้อ
                {focus > published ? <span className={`${s.tag} px-1.5`}>ร่าง</span> : null}
                {focus !== latest ? (
                  <button type="button" onClick={() => onFocus(latest)} className="cursor-pointer font-medium underline underline-offset-2">
                    กลับไปเดือนล่าสุด
                  </button>
                ) : null}
              </span>
            </th>
            <th colSpan={5} scope="colgroup" className={`${s.group} ${s.yearHead}`}>ทั้งปี</th>
          </tr>
          <tr>
            {MONTHS.map((m, i) => (
              <th key={m.short} scope="col" className={`${i === focus ? `${s.bandHead} ${s.boxT}` : s.monthHead} ${edge(i)} ${band(i)}`}>
                <button
                  type="button"
                  data-month={i}
                  aria-pressed={i === focus}
                  aria-label={`ดูรายข้อเดือน${m.full} ผ่าน ${passByMonth[i]} คน${i > published ? " ผลร่าง" : ""}`}
                  title={`ผ่านครบ 7 ข้อ ${passByMonth[i]} คน`}
                  onClick={() => onFocus(i)}
                  onKeyDown={(e) => moveMonth(e, i)}
                  className={`${s.press} flex h-[52px] w-full cursor-pointer flex-col items-center justify-center`}
                >
                  <span>{m.short}</span>
                  <span className="font-normal tabular-nums">{passByMonth[i]}</span>
                </button>
              </th>
            ))}
            {KPIS.map((k, i) => (
              <th key={k.no} scope="col" className={`${s.bandHead} ${kpiEdge(i)}`}>
                <button
                  type="button"
                  onClick={onCriteria}
                  title={`${k.no}. ${k.title} · ไม่ผ่าน ${failByKpi[i]} คน`}
                  aria-label={`ข้อ ${k.no} ${k.title} ไม่ผ่าน ${failByKpi[i]} คน ดูเกณฑ์`}
                  className={`${s.press} flex h-[52px] w-full cursor-pointer flex-col items-center justify-center whitespace-nowrap`}
                >
                  {k.short}
                  <span className={`tabular-nums ${failByKpi[i] ? "" : "font-normal"}`}>
                    {failByKpi[i] ? `✕ ${failByKpi[i]}` : 0}
                  </span>
                </button>
              </th>
            ))}
            <th scope="col" className={`${s.group} ${s.yearHead}`}>ผ่าน</th>
            <th scope="col" className={s.yearHead} title={`ลารวมทั้งปี (วัน) ไม่เกิน ${LEAVE_LIMIT} วัน`}>ลา</th>
            <th scope="col" className={s.yearHead} title="อุบัติเหตุที่เป็นฝ่ายผิด (ครั้ง)">อุบัติเหตุ</th>
            <th scope="col" className={s.yearHead} title="หนังสือเตือน (ฉบับ)">เตือน</th>
            <th scope="col" className={`${s.yearHead} text-left`}><span className="pl-3">ระดับรางวัล</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={MONTHS.length + KPIS.length + 6}>{empty}</td></tr>
          ) : null}
          {rows.map(({ d, sum }) => {
            const cur = d.months[focus];
            return (
              <tr key={d.code} className={`${s.row} ${open === d.code ? s.rowOn : ""}`} onClick={() => onOpen(d.code)}>
                <th scope="row" className={`${s.name} text-left font-normal`}>
                  <span className="flex items-center gap-2.5" style={avatarTint(d.code)}>
                    <PhotoPreview src={d.photoUrl} name={d.name}>
                      <Avatar name={d.name} src={d.photoUrl || null} size="sm" />
                    </PhotoPreview>
                    <span className="min-w-0 flex-1 leading-normal">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); onOpen(d.code); }}
                        title={d.name}
                        className="block max-w-full cursor-pointer truncate text-14 font-semibold hover:text-primary"
                      >
                        {d.name}
                      </button>
                      <span title={driverSub(d)} className="block truncate text-12 text-mut">{driverSub(d)}</span>
                    </span>
                    <Link
                      href={profileHref(d.code)}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`เปิดทะเบียนประวัติ ${d.name}`}
                      title="เปิดทะเบียนประวัติ"
                      className={`${s.press} grid size-8 flex-none place-items-center rounded-lg text-mut hover:text-primary`}
                    >
                      <SquareArrowOutUpRight size={14} aria-hidden />
                    </Link>
                  </span>
                </th>
                {MONTHS.map((m, i) => (
                  <td key={m.short} className={`${s.flush} ${edge(i)} ${band(i)} text-center`}>
                    {d.months[i] ? (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => { e.stopPropagation(); onOpen(d.code, i); }}
                        title={`${m.full} · ${monthText(d, i)}`}
                        aria-label={`${m.full} ${monthText(d, i)}${i > published ? " ผลร่าง" : ""}`}
                        className="grid h-[55px] w-full cursor-pointer place-items-center"
                      >
                        <MonthCell d={d} month={i} />
                      </button>
                    ) : (
                      <span title={noResultText(d, i)}>
                        <span className="sr-only">{m.full} {noResultText(d, i)}</span>
                        <MonthCell d={d} month={i} />
                      </span>
                    )}
                  </td>
                ))}
                {cur ? (
                  cur.k.map((x, i) => (
                    <td
                      key={KPIS[i].no}
                      title={cur.notes?.[i] ?? `${KPIS[i].title} · ${MARK_LABEL[x]}`}
                      className={`${kpiEdge(i)} text-center`}
                    >
                      <span className="sr-only">{KPIS[i].short} {MARK_LABEL[x]} {cur.notes?.[i]}</span>
                      <span key={focus} className={s.swap}><KpiCell mark={x} /></span>
                    </td>
                  ))
                ) : (
                  <td colSpan={KPIS.length} className={`${s.boxL} ${s.boxR} text-center text-mut`}>{noResultText(d, focus)}</td>
                )}
                <td className={`${s.group} text-center font-semibold tabular-nums`}>
                  {sum.passed}/{MONTHS.length}
                  <span aria-hidden className={`${tone(standingTone(sum.standing))} mx-auto mt-1 block h-1 w-9 overflow-hidden rounded-full bg-base-300`}>
                    <span className={`${s.solid} block h-full rounded-full`} style={{ width: `${(sum.passed / MONTHS.length) * 100}%` }} />
                  </span>
                </td>
                <Fact n={d.yearly.leaveDays} bad={d.yearly.leaveDays > LEAVE_LIMIT} />
                <Fact n={d.yearly.faultAccidents} bad={d.yearly.faultAccidents > 0} />
                <Fact n={d.yearly.warnings} bad={d.yearly.warnings > 0} />
                <td>
                  <span className="flex flex-col items-start gap-0.5 pl-2 leading-normal">
                    <StandingName standing={sum.standing} />
                    <span className="max-w-full truncate pl-2.5 text-12 text-mut tabular-nums">{standingSub(sum)}</span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Fact({ n, bad }: { n: number; bad: boolean }) {
  return (
    <td className="text-center tabular-nums">
      <span className={bad ? `${tone("fail")} ${s.pill}` : n ? "" : "text-mut"}>{n}</span>
    </td>
  );
}

/* ------------------------------------------------------------------ มือถือ */

/** จอเล็กกว่า 768 — การ์ดเรียงลง ทั้งใบเป็นปุ่มเปิดแผง */
export function AwardCards({ rows, focus, onOpen }: { rows: AwardRow[]; focus: number; onOpen: (code: string) => void }) {
  return (
    <ul className="divide-y divide-line md:hidden">
      {rows.map(({ d, sum }) => {
        const m = d.months[focus];
        const issues = m?.k.flatMap((x, i) =>
          x === "pass" ? [] : [`${KPIS[i].short} · ${x === "fail" ? (m.notes?.[i] ?? "ไม่ผ่าน") : "รอข้อมูล"}`],
        );
        const st = monthState(m);
        return (
          <li key={d.code}>
            <button type="button" onClick={() => onOpen(d.code)} className={`${s.press} flex w-full flex-col gap-2.5 px-4 py-3.5 text-left`}>
              <span className="flex items-center gap-2.5" style={avatarTint(d.code)}>
                <Avatar name={d.name} src={d.photoUrl || null} size="sm" />
                <span className="min-w-0 flex-1 leading-normal">
                  <span className="block truncate text-15 font-semibold">{d.name}</span>
                  <span className="block truncate text-12 text-mut">{driverSub(d)}</span>
                </span>
              </span>
              <span className="flex">
                {MONTHS.map((mo, i) => (
                  <span key={mo.short} className={`flex min-w-0 flex-1 flex-col items-center rounded-lg pb-1 text-12 ${i === focus ? s.boxed : ""}`}>
                    <span className={i === focus ? "font-semibold text-primary" : "text-mut"}>{mo.short}</span>
                    <span className="sr-only">{monthText(d, i)}</span>
                    <span className="max-w-full overflow-hidden"><MonthCell d={d} month={i} /></span>
                  </span>
                ))}
              </span>
              <span key={focus} className={`${s.swap} text-13 leading-relaxed ${st === "fail" ? s.fail : st === "pending" ? s.wait : "text-mut"}`}>
                <b className="font-semibold">{MONTHS[focus].short}</b>{" "}
                {!issues ? noResultText(d, focus) : issues.length ? issues.join(", ") : "ผ่านครบ 7 ข้อ"}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 text-13">
                <StandingName standing={sum.standing} />
                <span className="text-mut">ผ่าน {sum.passed}/{MONTHS.length} เดือน{standingSub(sum) ? ` · ${standingSub(sum)}` : ""}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
