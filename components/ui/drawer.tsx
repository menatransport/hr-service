"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { isDropdownOpen } from "@/components/ui/field";

/**
 * แผงขวาทับจอ (ห้องเช่า · รางวัล พจส.) — ท่าเดียวกับ `AccessDrawer` ของหน้ากำหนดสิทธิ์ (ทับจอทางขวา · Esc/คลิกพื้นหลังปิด)
 * · เนื้อในเลื่อนเอง · ท้ายแผงเป็นแถบปุ่มติดขอบล่าง
 */
export function Drawer({
  eyebrow,
  title,
  sub,
  badge,
  onClose,
  footer,
  className = "",
  children,
}: {
  eyebrow: string;
  title: string;
  sub?: React.ReactNode;
  badge?: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
  /** คลาสเพิ่มบนตัวแผง — แผง portal ไป body จึงไม่รับโทเคนสีของหน้าแม่ */
  className?: string;
  children: React.ReactNode;
}) {
  /** กดลงบนฉากหลังจริงไหม — คลิกที่เริ่มในแผง/ดรอปดาวน์แล้วไปปล่อยข้างนอกต้องไม่ปิดแผง */
  const downOnBackdrop = useRef(false);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      // ดรอปดาวน์/ปฏิทินที่กางอยู่ในแผงกิน Esc ก่อน
      if (e.key === "Escape" && !isDropdownOpen()) onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  /* โฟกัสเข้าแผงตอนเปิด · คืนปุ่มเดิมตอนปิด · Tab วนอยู่ในแผง */
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(opener)) panel.current?.focus({ preventScroll: true });
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  function trapTab(e: React.KeyboardEvent<HTMLElement>) {
    const box = e.currentTarget;
    // event ของดรอปดาวน์ที่ portal ออกไปไหลมาถึงนี่ด้วย — ไม่ใช่ของแผง
    if (e.key !== "Tab" || !box.contains(e.target as Node)) return;
    const items = [...box.querySelectorAll<HTMLElement>("a[href],button,input,select,textarea,[tabindex]")].filter(
      (x) => x.tabIndex >= 0 && !x.matches(":disabled") && x.getClientRects().length,
    );
    const first = items[0];
    const last = items.at(-1);
    const at = document.activeElement;
    if (e.shiftKey ? at === first || at === box : at === last) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  }

  /* portal ไป `body` — หน้าแม่ห่อด้วย `animate-rise` (transform ค้าง) ทำให้ `fixed` ไปยึดคอลัมน์เนื้อหา
     แผงจึงสูงเท่าทั้งหน้า ปุ่มบันทึกตกไปท้ายหน้า และฉากหลังไม่คลุมจอ (ดู `modal-shell.tsx`) */
  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      <div
        onPointerDown={(e) => (downOnBackdrop.current = e.target === e.currentTarget)}
        onClick={(e) => {
          // ปิดเมื่อกดและปล่อยบนฉากหลังเท่านั้น (คลิกที่ไหลมาจากดรอปดาวน์/ลากเลือกข้อความไม่นับ)
          if (downOnBackdrop.current && e.target === e.currentTarget) onClose();
        }}
        aria-hidden
        className="fixed inset-0 z-50 animate-fade-in bg-ink/30"
      />
      <aside
        ref={panel}
        tabIndex={-1}
        onKeyDown={trapTab}
        role="dialog"
        aria-modal
        aria-label={title}
        className={`elev-pop fixed top-0 right-0 bottom-0 z-50 flex w-[min(560px,100vw)] animate-fade-in flex-col bg-base-100 text-ink outline-none ${className}`}
      >
        <header className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-11-5 font-medium text-mut">{eyebrow}</p>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-17 font-semibold text-pretty">{title}</h2>
              {badge}
            </div>
            {sub ? <div className="mt-0.5 text-12 text-mut">{sub}</div> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="grid size-9 flex-none place-items-center rounded-full text-mut transition-colors hover:bg-base-200 hover:text-ink"
          >
            <X size={18} aria-hidden />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>
        ) : null}
      </aside>
    </>,
    document.body,
  );
}

/** หัวข้อของแต่ละส่วนในแผง — คั่นด้วยเส้นบาง ไม่มีการ์ด */
export function DrawerSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-t border-line py-4 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-13-5 font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
