import { useId } from "react";

import { fillTone } from "@/lib/driver-leave/types";

/** สีไล่ของโดนัทตามระดับ — ว่าง (teal) / ใกล้เต็ม 80%+ (ส้ม) / เต็ม (แดง) · token ธีม (ใส่ผ่าน `style` — แอตทริบิวต์ SVG ไม่รับ `var()`) */
export const TONE_STOPS = {
  ok: ["color-mix(in oklab, var(--color-primary) 60%, var(--color-base-100))", "var(--color-primary)"],
  near: ["color-mix(in oklab, var(--color-accent) 55%, var(--color-base-100))", "var(--color-accent)"],
  full: ["color-mix(in oklab, var(--color-error) 55%, var(--color-base-100))", "var(--color-error)"],
} as const;

/**
 * วงโดนัทความเต็มของโควต้า — `ratio` 0..1 · `preview` = ส่วนจาง ๆ ต่อท้าย (หลังจองคนนี้จะเป็นเท่าไร)
 * · `invert` = วาดบนพื้นสี (วงขาว)
 */
export function Donut({
  ratio,
  size,
  stroke,
  preview,
  invert = false,
  children,
}: {
  ratio: number;
  size: number;
  stroke: number;
  preview?: number;
  invert?: boolean;
  children?: React.ReactNode;
}) {
  const gid = useId();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, ratio));
  const [c1, c2] = TONE_STOPS[fillTone(ratio)];
  const dash = (v: number) =>
    `${v <= 0 ? 0 : Math.max(stroke * 0.3, c * Math.min(1, v))} ${c}`;

  return (
    <span
      className="relative inline-block flex-none"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
        className="block -rotate-90"
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: c1 }} />
            <stop offset="1" style={{ stopColor: c2 }} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className={invert ? "stroke-white/25" : "stroke-base-200"}
        />
        {preview !== undefined && preview > p ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            style={{ stroke: c1 }}
            strokeOpacity={0.35}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={dash(preview)}
          />
        ) : null}
        {p > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            style={{ stroke: invert ? "var(--color-primary-content)" : `url(#${gid})` }}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={dash(p)}
            className="transition-[stroke-dasharray] duration-500"
          />
        ) : null}
      </svg>
      {children ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          {children}
        </span>
      ) : null}
    </span>
  );
}
