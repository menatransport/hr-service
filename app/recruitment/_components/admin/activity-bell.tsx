"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Bell, CheckCheck, ClipboardCheck, LogIn, LogOut, RefreshCw, UserPlus, X } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import { requestJson } from "@/lib/http";
import { pageZoom } from "@/lib/page-zoom";
import { todayInBangkok } from "@/lib/record-case-flow";
import { StatusPill } from "@/app/recruitment/_components/status-pill";
import { ADMIN_ROOT } from "@/app/recruitment/_lib/admin-nav";
import type { ActivityCat, ActivityItem, ActivityKind } from "@/app/recruitment/_lib/activity-feed";
import { LEVEL_LABEL, type EvalLevel } from "@/app/recruitment/_lib/trainee-eval";
import { bangkokTime } from "@/app/recruitment/_lib/trainee-checkin";

/**
 * กระดิ่งแจ้งเตือนบนแถบบนของหน้าผู้สมัคร (Bew 7 ธ.ค. 2569) — ผู้สมัครใหม่ · อัปเดตสถานะ · ติดตามฝึกงาน
 *
 * ดึง `GET /api/recruitment/activity` (เมื่อวาน + วันนี้) ทุก `POLL_MS` ตอนแท็บเปิดอยู่ · รอบแรกไม่เด้ง ·
 * รายการที่ไม่เคยเห็นในรอบก่อน = การ์ดเด้งมุมขวาล่าง · “อ่านแล้ว” = เวลาของรายการล่าสุดตอนปิดกล่อง
 * จำในเครื่องนี้ (localStorage) · กดรายการ = เปิดแถวของใบนั้นในหน้าผู้สมัคร (`?ref=`)
 */

const SHOW_ON = `${ADMIN_ROOT}/candidates`;
const API = "/api/recruitment/activity";
const POLL_MS = 30_000;
const TOAST_MS = 9_000;
const TOAST_MAX = 4;
const SEEN_KEY = "recruit-activity-seen";

const TABS: { key: ActivityCat | "all"; label: string }[] = [
  { key: "all", label: "ทั้งหมด" },
  { key: "new", label: "ผู้สมัครใหม่" },
  { key: "status", label: "อัปเดตสถานะ" },
  { key: "train", label: "ติดตามฝึกงาน" },
];

const KIND: Record<ActivityKind, { label: string; icon: typeof LogIn; badge: string; ring: string }> = {
  new: {
    label: "ส่งใบสมัครใหม่",
    icon: UserPlus,
    badge: "bg-info text-white",
    ring: "ring-info/20",
  },
  status: {
    label: "อัปเดตสถานะ",
    icon: RefreshCw,
    badge: "bg-sla text-white",
    ring: "ring-sla/20",
  },
  start: {
    label: "เข้างานฝึก",
    icon: LogIn,
    badge: "bg-primary text-white",
    ring: "ring-primary/20",
  },
  finish: {
    label: "ลงเวลาออก",
    icon: LogOut,
    badge: "bg-ink text-white",
    ring: "ring-ink/15",
  },
  eval: {
    label: "ส่งประเมิน",
    icon: ClipboardCheck,
    badge: "bg-success text-white",
    ring: "ring-success/20",
  },
};

const LEVEL_CHIP: Record<EvalLevel, string> = {
  ok: "bg-success/12 text-success",
  watch: "bg-sla/14 text-sla",
  contact: "bg-alert/12 text-alert",
};

const bangkokDate = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date(iso));

function readSeen(): string {
  try {
    return localStorage.getItem(SEEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeSeen(at: string) {
  try {
    localStorage.setItem(SEEN_KEY, at);
  } catch {
    /* โหมดส่วนตัว — ป้ายนับใหม่ทุกครั้งที่เปิดหน้า */
  }
}

export function ActivityBell() {
  const pathname = usePathname();
  if (pathname !== SHOW_ON && !pathname.startsWith(`${SHOW_ON}/`)) return null;
  return <ActivityBellInner />;
}

function ActivityBellInner() {
  const router = useRouter();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [toasts, setToasts] = useState<ActivityItem[]>([]);
  const [tab, setTab] = useState<ActivityCat | "all">("all");
  /* กล่องลอยไป portal ที่ body — แถบบนตัดของที่ล้น · ตำแหน่งหารด้วย pageZoom */
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null);
  /* ฝั่งเซิร์ฟเวอร์ได้ "" — ไม่ชนตอน hydrate เพราะ `items` ยังเป็น null (โหลดฝั่ง client) */
  const [seen, setSeen] = useState(readSeen);
  const known = useRef<Set<string> | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  /* ดึงซ้ำทุก `POLL_MS` เฉพาะตอนแท็บเปิดอยู่ + ทันทีที่กลับมาที่แท็บ */
  useEffect(() => {
    let alive = true;
    const tick = () => {
      if (document.hidden) return;
      requestJson<{ items: ActivityItem[] }>(API, {}, "โหลดการแจ้งเตือนไม่สำเร็จ")
        .then((res) => {
          if (!alive) return;
          setItems(res.items);
          if (!known.current) {
            known.current = new Set(res.items.map((a) => a.id));
            return;
          }
          const fresh = res.items.filter((a) => !known.current!.has(a.id));
          for (const a of fresh) known.current.add(a.id);
          if (fresh.length) setToasts((prev) => [...fresh, ...prev].slice(0, TOAST_MAX));
        })
        .catch(() => undefined);
    };
    tick();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const list = useMemo(() => items ?? [], [items]);
  const unreadOf = useCallback(
    (cat: ActivityCat | "all") => list.filter((a) => a.at > seen && (cat === "all" || a.cat === cat)).length,
    [list, seen],
  );
  const unread = unreadOf("all");
  const shown = tab === "all" ? list : list.filter((a) => a.cat === tab);

  const close = useCallback(() => {
    setOpen(null);
    if (list.length) {
      writeSeen(list[0].at);
      setSeen(list[0].at);
    }
  }, [list]);

  /* ปิดเมื่อคลิกข้างนอก / Esc / ย่อขยายหน้าต่าง */
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btnRef.current?.contains(t) && !panelRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [open, close]);

  function toggle() {
    if (open) return close();
    const rect = btnRef.current!.getBoundingClientRect();
    const z = pageZoom();
    setOpen({
      top: rect.bottom / z + 8,
      right: Math.max(8, (window.innerWidth - rect.right) / z),
    });
  }

  function pick(a: ActivityItem) {
    if (open) close();
    setToasts((prev) => prev.filter((t) => t.id !== a.id));
    router.push(`${SHOW_ON}?ref=${encodeURIComponent(a.ref)}`);
  }

  /* แบ่งกลุ่มวันนี้ / เมื่อวาน */
  const today = todayInBangkok();
  const groups = [
    { label: "วันนี้", rows: shown.filter((a) => bangkokDate(a.at) === today) },
    { label: "เมื่อวาน", rows: shown.filter((a) => bangkokDate(a.at) !== today) },
  ].filter((g) => g.rows.length);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={Boolean(open)}
        title={unread ? `การแจ้งเตือนใหม่ ${unread} รายการ` : "การแจ้งเตือน"}
        className="glass-btn relative flex size-10 flex-none cursor-pointer items-center justify-center rounded-xl"
      >
        <Bell size={17} strokeWidth={1.9} aria-hidden className={`origin-top ${unread ? "animate-bell-ring" : ""}`} />
        {unread ? (
          <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-alert px-1 text-10-5 leading-none font-semibold text-white ring-2 ring-primary">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
        <span className="sr-only">การแจ้งเตือน{unread ? ` · ใหม่ ${unread}` : ""}</span>
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              role="dialog"
              aria-label="การแจ้งเตือน"
              style={{ top: open.top, right: open.right }}
              className="fixed z-[60] flex w-[29rem] max-w-[calc(100vw-1rem)] animate-pop-in flex-col overflow-hidden rounded-box border border-line bg-base-100 text-ink shadow-[0_24px_60px_-24px] shadow-ink/50"
            >
              <header className="flex items-center gap-2 px-4 pt-3.5 pb-2.5">
                <p className="flex-1 text-15 font-semibold">การแจ้งเตือน</p>
                <span className="text-11-5 text-mut">เมื่อวาน – วันนี้</span>
                {unread ? (
                  <button
                    type="button"
                    onClick={close}
                    className="flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-12 font-medium text-primary transition-colors hover:bg-primary/8"
                  >
                    <CheckCheck size={14} aria-hidden />
                    อ่านทั้งหมด
                  </button>
                ) : null}
              </header>

              <div role="tablist" className="flex gap-0.5 border-b border-line px-2.5 pb-2.5">
                {TABS.map((t) => {
                  const n = unreadOf(t.key);
                  const active = tab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(t.key)}
                      className={`flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-12 font-medium whitespace-nowrap transition-colors ${
                        active ? "bg-primary text-white" : "text-mut hover:bg-base-200 hover:text-ink"
                      }`}
                    >
                      {t.label}
                      {n ? (
                        <span
                          className={`grid h-4 min-w-4 place-items-center rounded-full px-1 text-10 leading-none font-semibold tabular-nums ${
                            active ? "bg-white/25 text-white" : "bg-alert text-white"
                          }`}
                        >
                          {n}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="max-h-[min(36rem,70vh)] overflow-y-auto">
                {!items ? (
                  <p className="px-4 py-10 text-center text-13 text-mut">กำลังโหลด…</p>
                ) : groups.length ? (
                  groups.map((g) => (
                    <section key={g.label}>
                      <h3 className="sticky top-0 z-10 bg-base-100/95 px-4 pt-2.5 pb-1 text-11-5 font-semibold tracking-wide text-mut backdrop-blur">
                        {g.label}
                      </h3>
                      <ol>
                        {g.rows.map((a) => (
                          <li key={a.id}>
                            <Row activity={a} unread={a.at > seen} onClick={() => pick(a)} />
                          </li>
                        ))}
                      </ol>
                    </section>
                  ))
                ) : (
                  <p className="flex flex-col items-center gap-2 px-4 py-10 text-center text-13 text-mut">
                    <Bell size={22} strokeWidth={1.6} aria-hidden className="text-mut/60" />
                    ยังไม่มีรายการ
                  </p>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}

      {toasts.length && typeof document !== "undefined"
        ? createPortal(
            <div
              aria-live="polite"
              className="pointer-events-none fixed right-5 bottom-5 z-[70] flex w-[22rem] flex-col gap-2.5"
            >
              {toasts.map((a) => (
                <Toast
                  key={a.id}
                  activity={a}
                  onOpen={() => pick(a)}
                  onClose={() => setToasts((prev) => prev.filter((t) => t.id !== a.id))}
                />
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** บรรทัดรองของรายการ — บอกว่าเกิดอะไร */
function Detail({ activity: a }: { activity: ActivityItem }) {
  if (a.kind === "status" && a.from && a.to) {
    return (
      <span className="flex min-w-0 items-center gap-1">
        <StatusPill status={a.from} className="!text-10-5 opacity-70" />
        <ArrowRight size={11} aria-hidden className="flex-none text-mut" />
        <StatusPill status={a.to} className="!text-10-5" />
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-1.5 truncate">
      {KIND[a.kind].label}
      {a.rc ? " · RC ลงแทน" : ""}
      {a.level ? (
        <span className={`rounded-full px-1.5 text-10-5 leading-4 font-medium ${LEVEL_CHIP[a.level]}`}>
          {LEVEL_LABEL[a.level]}
        </span>
      ) : null}
    </span>
  );
}

function Row({ activity: a, unread, onClick }: { activity: ActivityItem; unread: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-primary/6 ${
        unread ? "bg-primary/4" : ""
      }`}
    >
      {unread ? (
        <span
          aria-label="ใหม่"
          className="absolute top-1/2 left-1.5 size-1.5 -translate-y-1/2 rounded-full bg-primary"
        />
      ) : null}
      <Face activity={a} size="md" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-13 font-medium text-ink">
          {a.name || a.ref}
          {a.nickname ? <span className="font-normal text-mut"> ({a.nickname})</span> : null}
        </span>
        <span className="text-12 text-mut">
          <Detail activity={a} />
        </span>
        {a.by && a.kind === "status" ? <span className="truncate text-11 text-mut/80">โดย {a.by}</span> : null}
      </span>
      <span className="flex-none self-start pt-0.5 text-11-5 text-mut tabular-nums">{bangkokTime(a.at)}</span>
    </button>
  );
}

function Toast({ activity: a, onOpen, onClose }: { activity: ActivityItem; onOpen: () => void; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  /* แม่ re-render ทุกรอบดึงข้อมูล — เก็บ onClose ใน ref ไม่งั้นนับเวลาใหม่ทุกครั้ง */
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => close.current(), TOAST_MS);
    return () => clearTimeout(t);
  }, [paused]);

  const k = KIND[a.kind];
  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto relative flex animate-card-in items-center overflow-hidden rounded-box border border-line bg-base-100/95 py-3 pr-9 pl-3 text-ink shadow-[0_16px_40px_-18px] shadow-ink/45 ring-4 backdrop-blur ${k.ring}`}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
      >
        <Face activity={a} size="lg" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-11-5 font-medium text-mut tabular-nums">
            {k.label} · {bangkokTime(a.at)}
          </span>
          <span className="truncate text-14 font-semibold">
            {a.name || a.ref}
            {a.nickname ? <span className="font-normal text-mut"> ({a.nickname})</span> : null}
          </span>
          <span className="text-12 text-mut">{a.kind === "new" ? a.ref : <Detail activity={a} />}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="ปิด"
        className="absolute top-2 right-2 grid size-6 cursor-pointer place-items-center rounded-full text-mut transition-colors hover:bg-base-200 hover:text-ink"
      >
        <X size={14} aria-hidden />
      </button>
      {paused ? null : (
        <span
          aria-hidden
          className="absolute bottom-0 left-0 h-0.5 w-full origin-left bg-primary/40"
          style={{ animation: `toast-bar ${TOAST_MS}ms linear forwards` }}
        />
      )}
    </div>
  );
}

/** รูปหน้า (เซลฟี่วันนั้น ถ้าเป็นกิจกรรมฝึกงาน) + ป้ายไอคอนชนิดที่มุม */
function Face({ activity: a, size }: { activity: ActivityItem; size: "md" | "lg" }) {
  const k = KIND[a.kind];
  const Icon = k.icon;
  return (
    <span className="relative flex-none">
      <Avatar name={a.name || a.ref} src={a.photoUrl} size={size} />
      <span
        className={`absolute -right-1 -bottom-1 grid place-items-center rounded-full ring-2 ring-base-100 ${k.badge} ${
          size === "lg" ? "size-5.5" : "size-4.5"
        }`}
      >
        <Icon size={size === "lg" ? 12 : 10} strokeWidth={2.4} aria-hidden />
      </span>
    </span>
  );
}
