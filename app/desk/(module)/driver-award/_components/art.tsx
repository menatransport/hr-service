import { Check, Ellipsis, X } from "lucide-react";

import { monthState, type AwardDriver, type KpiMark, type MonthState, type Standing, type TierKey } from "../_lib/award";
import s from "./award.module.css";

/** เครื่องหมายของหน้ารางวัล พจส. — วงกลมทึบ ถูก / กากบาท / จุดไข่ปลา */

export const MARK_LABEL: Record<KpiMark | MonthState, string> = {
  pass: "ผ่าน",
  fail: "ไม่ผ่าน",
  pending: "รอข้อมูล",
  none: "ไม่มีผล",
};

/** คลาสโทนสีของแต่ละความหมาย (`award.module.css`) */
export type Tone = KpiMark | TierKey | "open" | "out" | "none";
export const tone = (t: Tone) => s[`${t}_`];
export const standingTone = (st: Standing): Tone => (st.kind === "tier" ? st.tier.key : st.kind);

/** พื้นวงกลมตัวย่อชื่อ — พาสเทลคงที่ต่อคน (ทับโทเคนที่ `Avatar` ใช้) */
const AVATAR_TINT = ["#dbe5ff", "#dcf1fd", "#def6ea", "#fff0c9", "#ffe5da", "#ffe3ec", "#ece5ff"];
export function avatarTint(code: string): React.CSSProperties {
  const c = AVATAR_TINT[[...code].reduce((n, x) => n + x.charCodeAt(0), 0) % AVATAR_TINT.length];
  return { "--color-ph-thumb": c, "--color-ph-avatar": c } as React.CSSProperties;
}

export function TierDot({ tier }: { tier: TierKey }) {
  return <span aria-hidden className={`${tone(tier)} ${s.solid} size-2.5 flex-none rounded-full`} />;
}

/** แถบสัดส่วน — ตัวเลขอยู่ในปุ่มข้างบนแล้ว โปรแกรมอ่านจอจึงข้ามไป */
export function ShareBar({ parts }: { parts: { tone: Tone; n: number; label: string }[] }) {
  return (
    <div aria-hidden className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-base-200">
      {parts.map((p) =>
        p.n ? <span key={p.tone} title={`${p.label} ${p.n} คน`} className={`${tone(p.tone)} ${s.solid}`} style={{ flex: `${p.n} 0 0` }} /> : null,
      )}
    </div>
  );
}

/** ผลหนึ่งข้อ — ไอคอนวงกลมทึบ รูปทรงต่างกันจึงอ่านออกโดยไม่พึ่งสี */
export function KpiCell({ mark }: { mark: KpiMark }) {
  if (mark === "pass") return <span aria-hidden className={`${s.mark} ${s.markPass}`}><Check size={13} strokeWidth={3.25} /></span>;
  if (mark === "fail") return <span aria-hidden className={`${s.mark} ${s.markFail}`}><X size={13} strokeWidth={3.25} /></span>;
  return <span aria-hidden className={`${s.mark} ${s.markWait}`}><Ellipsis size={14} strokeWidth={3} /></span>;
}

/** ผลหนึ่งเดือน — คะแนน (เช่น 6 จาก 7) อยู่ใน `monthText` ที่ป้ายตอนชี้และแผงรายละเอียด */
export function MonthCell({ d, month }: { d: AwardDriver; month: number }) {
  const st = monthState(d.months[month]);
  return st === "none" ? <span aria-hidden className={`${s.mark} ${s.markNone}`}>–</span> : <KpiCell mark={st} />;
}

const score = (d: AwardDriver, month: number) => d.months[month]?.k.filter((x) => x === "pass").length ?? 0;

/** ทำไมเดือนนี้ไม่มีผล */
export function noResultText(d: AwardDriver, month: number): string {
  return d.resigned && month >= d.resigned.month ? `ลาออกแล้ว (${d.resigned.label})` : d.isNew ? "ยังไม่เริ่มงาน" : "ไม่มีผล";
}

export function monthText(d: AwardDriver, month: number): string {
  const st = monthState(d.months[month]);
  if (st === "none") return noResultText(d, month);
  if (st === "pending") return "รอข้อมูล";
  return `${MARK_LABEL[st]} ได้ ${score(d, month)} จาก 7`;
}

/** ชื่อระดับ / หมดสิทธิ์ / ไม่ถึงเกณฑ์ — ยังมีเดือนรอผล = “ลุ้น” นำหน้า */
export function StandingName({ standing }: { standing: Standing }) {
  return (
    <span className={`${tone(standingTone(standing))} ${s.pill}`}>
      {standing.kind === "tier" ? <TierDot tier={standing.tier.key} /> : null}
      {standing.kind === "out"
        ? "หมดสิทธิ์"
        : standing.kind === "none"
          ? "ไม่ถึงเกณฑ์"
          : `${standing.final ? "" : "ลุ้น"}${standing.tier.label}`}
    </span>
  );
}
