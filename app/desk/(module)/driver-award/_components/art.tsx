import { useId } from "react";

import { type KpiMark, type MonthState, type Standing, type TierKey } from "../_lib/award";

/**
 * ภาพของหน้ารางวัล พจส. — เหรียญ · น้องโก · ป้ายระดับ · จุด KPI
 * เหรียญกับน้องโกก๊อปจากแอป MENA GO (`mena-go-lb` `src/components/award/`) ให้ HR เห็นภาพเดียวกับที่ พจส. เห็น
 */

const MEDAL: Record<TierKey, { rim: string; face: string; shine: string; ribbon: [string, string] }> = {
  gold: { rim: "#D97706", face: "#FDE68A", shine: "#FEF3C7", ribbon: ["#DC2626", "#B91C1C"] },
  silver: { rim: "#64748B", face: "#E2E8F0", shine: "#F8FAFC", ribbon: ["#2563EB", "#1D4ED8"] },
  bronze: { rim: "#9A3412", face: "#FDBA74", shine: "#FFEDD5", ribbon: ["#16A34A", "#15803D"] },
  rising: { rim: "#0284C7", face: "#BAE6FD", shine: "#F0F9FF", ribbon: ["#F59E0B", "#D97706"] },
};

/** ป้ายระดับ — พื้นอ่อนตามสีเหรียญ */
export const TIER_CHIP: Record<TierKey, string> = {
  gold: "bg-[#FEF3C7] text-[#78350F] ring-[#FCD34D]",
  silver: "bg-[#F1F5F9] text-[#334155] ring-[#CBD5E1]",
  bronze: "bg-[#FDF0E6] text-[#7A3F14] ring-[#EDB48A]",
  rising: "bg-[#E0F2FE] text-[#075985] ring-[#7DD3FC]",
};

export function Medal({ tier, size = 28, dim = false }: { tier: TierKey; size?: number; dim?: boolean }) {
  const id = useId();
  const c = MEDAL[tier];
  return (
    <svg
      width={size}
      height={size * 1.2}
      viewBox="0 0 40 48"
      aria-hidden
      className={`flex-none ${dim ? "opacity-60 grayscale" : ""}`}
    >
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c.shine} />
          <stop offset=".55" stopColor={c.face} />
          <stop offset="1" stopColor={c.rim} />
        </linearGradient>
      </defs>
      <path d="M9 0h8l6 16h-8z" fill={c.ribbon[0]} />
      <path d="M31 0h-8l-6 16h8z" fill={c.ribbon[1]} />
      <circle cx="20" cy="30" r="16" fill={c.rim} />
      <circle cx="20" cy="30" r="13" fill={`url(#${id}f)`} />
      <path
        d="M20 21.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"
        fill={c.rim}
        opacity=".85"
      />
      <ellipse cx="14.5" cy="24" rx="3" ry="1.6" fill="#fff" opacity=".55" transform="rotate(-35 14.5 24)" />
    </svg>
  );
}

/** น้องโก — มาสคอตรถของแอป พจส. (ชื่อชั่วคราว) */
export function NongGo({ mood = "happy", size = 56 }: { mood?: "happy" | "cheer" | "wink"; size?: number }) {
  const cheer = mood === "cheer";
  return (
    <svg width={size} height={size} viewBox="0 0 120 124" role="img" aria-label="น้องโก" className="flex-none">
      <ellipse cx="60" cy="118" rx="42" ry="5" fill="#000" opacity=".08" />
      <rect x="38" y="6" width="44" height="12" rx="6" fill="#FACC15" />
      <rect x="56" y="2" width="8" height="8" rx="4" fill="#F59E0B" />
      <rect x="14" y="16" width="92" height="86" rx="24" fill="#22C55E" />
      <rect x="14" y="16" width="92" height="22" rx="11" fill="#16A34A" opacity=".35" />
      <rect x="24" y="28" width="72" height="38" rx="14" fill="#F0FDF4" />
      {cheer ? (
        <>
          <path d="M38 50 Q45 40 52 50" fill="none" stroke="#064E3B" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M68 50 Q75 40 82 50" fill="none" stroke="#064E3B" strokeWidth="4.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="45" cy="47" r="7" fill="#064E3B" />
          <circle cx="47.5" cy="44.5" r="2.4" fill="#fff" />
        </>
      )}
      {mood === "happy" ? (
        <>
          <circle cx="75" cy="47" r="7" fill="#064E3B" />
          <circle cx="77.5" cy="44.5" r="2.4" fill="#fff" />
        </>
      ) : null}
      {mood === "wink" ? (
        <path d="M68 48 H82" fill="none" stroke="#064E3B" strokeWidth="4.5" strokeLinecap="round" />
      ) : null}
      <circle cx="33" cy="58" r="5" fill="#FDA4AF" opacity=".8" />
      <circle cx="87" cy="58" r="5" fill="#FDA4AF" opacity=".8" />
      {cheer ? (
        <>
          <path d="M46 74 Q60 92 74 74 Z" fill="#064E3B" />
          <path d="M52 82 Q60 88 68 82" fill="#FB7185" />
        </>
      ) : (
        <path d="M48 76 Q60 86 72 76" fill="none" stroke="#064E3B" strokeWidth="4.5" strokeLinecap="round" />
      )}
      <circle cx="28" cy="86" r="7" fill="#FEF9C3" stroke="#CA8A04" strokeWidth="2" />
      <circle cx="92" cy="86" r="7" fill="#FEF9C3" stroke="#CA8A04" strokeWidth="2" />
      <rect x="10" y="96" width="100" height="10" rx="5" fill="#065F46" />
      <rect x="22" y="104" width="20" height="12" rx="4" fill="#1F2937" />
      <rect x="78" y="104" width="20" height="12" rx="4" fill="#1F2937" />
    </svg>
  );
}

/** ป้ายระดับรางวัล / หมดสิทธิ์ / ไม่ถึงเกณฑ์ — `final: false` = ยังลุ้นอยู่ (“ลุ้น” นำหน้า) */
export function StandingChip({ standing }: { standing: Standing }) {
  if (standing.kind === "out")
    return <span className="chip chip-sla whitespace-nowrap">หมดสิทธิ์ · {standing.reason}</span>;
  if (standing.kind === "none")
    return <span className="chip chip-done whitespace-nowrap">ไม่ถึงเกณฑ์</span>;
  const { tier, final } = standing;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-1 text-12 font-semibold whitespace-nowrap ring-1 ring-inset ${TIER_CHIP[tier.key]}`}
    >
      <Medal tier={tier.key} size={14} />
      {final ? tier.label : `ลุ้น${tier.label}`}
    </span>
  );
}

const DOT: Record<KpiMark | MonthState, string> = {
  pass: "bg-primary text-base-100",
  fail: "border-2 border-sla bg-base-100 text-sla",
  pending: "border border-dashed border-st-wait-ink/60 bg-st-wait text-st-wait-ink",
  none: "border border-dashed border-line-strong bg-base-100 text-mut",
};

export const MARK_TEXT: Record<KpiMark | MonthState, string> = { pass: "✓", fail: "✕", pending: "…", none: "" };
export const MARK_LABEL: Record<KpiMark | MonthState, string> = {
  pass: "ผ่าน",
  fail: "ไม่ผ่าน",
  pending: "รอข้อมูล",
  none: "ไม่มีผล",
};

/** วงกลมผลหนึ่งข้อ/หนึ่งเดือน */
export function MarkDot({ mark, size = "md" }: { mark: KpiMark | MonthState; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={`inline-grid flex-none place-items-center rounded-full font-bold ${DOT[mark]} ${
        size === "sm" ? "size-3.5 text-[0px]" : "size-7 text-12"
      }`}
    >
      {MARK_TEXT[mark]}
    </span>
  );
}
