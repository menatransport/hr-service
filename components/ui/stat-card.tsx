import Link from "next/link";

export function StatCard({
  label,
  value,
  tone = "ink",
  hint,
  href,
  onClick,
}: {
  label: string;
  value: number | string;
  tone?: "ink" | "sla" | "primary";
  hint?: string;
  href?: string;
  /** กดแล้วทำอะไรในหน้าเดียวกัน (เช่นสลับแท็บ + กรอง) — ใช้แทน `href` */
  onClick?: () => void;
}) {
  const valueTone =
    tone === "sla" ? "text-sla" : tone === "primary" ? "text-primary" : "text-ink";

  const body = (
    <>
      <span className="text-11-5 tracking-[0.06em] text-mut">{label}</span>
      <span className={`text-2xl leading-none font-semibold ${valueTone}`}>
        {value}
      </span>
      {hint ? <span className="text-11-5 text-mut">{hint}</span> : null}
    </>
  );

  const shell =
    "elev-card flex flex-col gap-1.5 rounded-box border border-line bg-base-100 p-4";

  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${shell} cursor-pointer text-left transition-colors hover:border-primary/40 hover:bg-soft/60`}
      >
        {body}
      </button>
    );

  if (!href) return <div className={shell}>{body}</div>;

  return (
    <Link
      href={href}
      className={`${shell} transition-colors hover:border-primary/40 hover:bg-soft/60`}
    >
      {body}
    </Link>
  );
}
