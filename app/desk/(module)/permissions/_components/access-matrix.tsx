"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import { Check, Eye, EyeOff, Globe, Pencil, Settings2, Undo2 } from "lucide-react";
import { Popover } from "radix-ui";

import { useOverlayCount } from "@/components/ui/field";
import type { Directory } from "@/lib/access/directory";
import { lookup, type Grants } from "@/lib/access/model";
import { ACCESS_PAGES, LEVEL_LABEL, PAGE_BY_ID, type AccessPage, type Level } from "@/lib/access/pages";

/**
 * ตารางกำหนดสิทธิ์ — แถว = ทุกคน · ฝ่าย · แผนก · พนักงานที่ตั้งเฉพาะคน · คอลัมน์ = หน้า จัดตามกลุ่มงาน
 * ช่องแสดงระดับที่ได้จริง (รวมที่รับจากชั้นบน) กดแล้วเลือกระดับได้ทันที
 */

export interface MatrixRow {
  /** คีย์ในกฎ เช่น `dept:9` */
  key: string;
  tone: "all" | "division" | "department" | "person";
  name: string;
  sub?: string;
  count?: number;
  mine?: boolean;
  /** กลุ่ม “ไม่ระบุฝ่าย” ตั้งค่าที่ตัวเองไม่ได้ */
  fixed?: boolean;
}

/** ป้ายย่อหัวคอลัมน์ (ชื่อเต็มอยู่ใน tooltip) — หน้าที่ไม่มีในนี้ใช้ชื่อเต็ม */
const SHORT: Record<string, string> = {
  cases: "ร้องเรียน",
  "driver-leave": "วันลา",
  "recruitment-home": "หน้ารวม",
  onboarding: "พนง.ใหม่",
  "recruit-all-sites": "↳ ทุกสาขา",
  documents: "เอกสาร",
  questions: "คำถาม",
  "resign-reasons": "เหตุผลออก",
  registry: "ทะเบียน",
  "registry-all-sites": "↳ ทุกสาขา",
  "exit-interview": "↳ Exit",
  "resigned-phone": "↳ เบอร์พ้นสภาพ",
  employee: "ข้อมูลพนง.",
  parking: "จอดรถ",
  "payroll-overview": "รอบจ่าย",
  "payroll-intake": "รับข้อมูล",
  rentals: "ห้องเช่า",
  permissions: "สิทธิ์",
  manual: "คู่มือ",
  "api-docs": "API",
};

const LOOK: Record<Level, { icon: typeof Eye; tone: string }> = {
  0: { icon: EyeOff, tone: "bg-alert-soft text-alert" },
  1: { icon: Eye, tone: "bg-primary/14 text-primary" },
  2: { icon: Pencil, tone: "bg-primary text-primary-content" },
  3: { icon: Settings2, tone: "bg-ink text-base-100" },
};

const GROUPS = [...new Set(ACCESS_PAGES.map((p) => p.group))];
const GROUP_START = new Set(GROUPS.map((g) => ACCESS_PAGES.find((p) => p.group === g)!.id));

/** ช่องระดับ · จุดส้ม = หน่วยนี้ตั้งเอง */
export function LevelBadge({ level, own = false }: { level: Level; own?: boolean }) {
  const { icon: Icon, tone } = LOOK[level];
  return (
    <span className={`relative inline-flex size-6 flex-none items-center justify-center rounded-[6px] ${tone}`}>
      <Icon size={13} strokeWidth={2.2} aria-hidden />
      {own ? <span aria-hidden className="absolute -top-1 -right-1 size-2.5 rounded-full bg-warning ring-2 ring-base-100" /> : null}
    </span>
  );
}

export function AccessMatrix({
  rows,
  dir,
  grants,
  saved,
  readOnly,
  empty,
  onSet,
  onWho,
}: {
  rows: MatrixRow[];
  dir: Directory;
  grants: Grants;
  /** ค่าที่บันทึกไว้ — ช่องที่ต่างออกไปมีกรอบ */
  saved: Grants;
  readOnly: boolean;
  empty: string;
  /** `null` = ตามชั้นบน */
  onSet: (key: string, page: string, level: Level | null) => void;
  onWho: (page: string) => void;
}) {
  const [cell, setCell] = useState<{ key: string; page: AccessPage } | null>(null);
  const anchor = useRef<HTMLButtonElement | null>(null);
  useOverlayCount(cell !== null);

  /* 26 หน้า × ทุกแผนก — เปิด/ปิดเมนูต้องไม่วาดทั้งตารางใหม่ */
  const body = useMemo(
    () =>
      rows.map((row, i) => {
        const chain = dir.chain(row.key);
        const own = grants[row.key] ?? {};
        const ownCount = Object.keys(own).length;
        const nested = row.tone === "department";
        const plain = nested || row.tone === "person";
        return (
          <Fragment key={row.key}>
            {row.tone === "person" && rows[i - 1]?.tone !== "person" ? (
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={2 + ACCESS_PAGES.length}
                  className="border-b border-line bg-base-200 px-4 py-2 text-left text-12 font-semibold text-mut"
                >
                  <span className="sticky left-4">พนักงาน (สิทธิ์เฉพาะคน)</span>
                </th>
              </tr>
            ) : null}
            <tr className={`group hover:bg-soft [&>*]:border-b [&>*]:border-line/70 ${plain ? "" : "bg-base-200/35"}`}>
              {/* คอลัมน์ติดซ้ายต้องทึบ ไม่งั้นเห็นช่องที่เลื่อนลอดใต้ */}
              <th
                scope="row"
                className={`sticky left-0 z-10 py-2 pr-2.5 text-left font-normal group-hover:bg-soft after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-line ${
                  plain ? "bg-base-100" : "bg-[color-mix(in_oklab,var(--color-base-200)_35%,var(--color-base-100))]"
                } ${nested ? "pl-9" : "pl-4"}`}
              >
                <div className="flex items-center gap-2 whitespace-nowrap">
                  {row.tone === "all" ? <Globe size={15} aria-hidden className="flex-none text-primary" /> : null}
                  <span className={`max-w-36 flex-none truncate sm:max-w-70 ${plain ? "" : "font-semibold"}`} title={row.name}>
                    {row.name}
                  </span>
                  {row.mine ? <span className="chip chip-on flex-none px-1.5 py-0 text-10-5">คุณ</span> : null}
                  {row.sub ? <span className="hidden flex-none text-11 text-mut sm:inline">{row.sub}</span> : null}
                  {ownCount ? (
                    <span className="flex-none rounded-full bg-warning/14 px-1.5 text-10-5 font-semibold text-warning tabular-nums">
                      ตั้งเอง {ownCount}
                    </span>
                  ) : null}
                </div>
              </th>
              <td className="px-2.5 py-2 text-right text-12 text-mut tabular-nums">{row.count ?? "—"}</td>
              {ACCESS_PAGES.map((page) => {
                /* สิทธิ์ย่อยใช้ไม่ได้จนกว่าจะเห็นหน้าแม่ */
                const off = Boolean(page.needsParent) && !lookup(grants, chain, page.parent!).level;
                const level = off ? 0 : lookup(grants, chain, page.id).level;
                const isOwn = own[page.id] !== undefined;
                const changed = own[page.id] !== saved[row.key]?.[page.id];
                const hint = off ? ` · ต้องเห็น${PAGE_BY_ID.get(page.parent!)?.label}ก่อน` : isOwn ? " · ตั้งเอง" : "";
                return (
                  <td key={page.id} className={`p-0 text-center ${GROUP_START.has(page.id) ? "border-l border-line/70" : ""}`}>
                    <button
                      type="button"
                      data-access-cell=""
                      disabled={readOnly || off || row.fixed}
                      onClick={(e) => {
                        anchor.current = e.currentTarget;
                        setCell((open) => (open?.key === row.key && open.page === page ? null : { key: row.key, page }));
                      }}
                      aria-haspopup="dialog"
                      aria-label={`${row.name} · ${page.label}: ${LEVEL_LABEL[level]}${hint}`}
                      title={`${page.label}: ${LEVEL_LABEL[level]}${hint}`}
                      className={`grid h-10 w-full min-w-10 place-items-center rounded-field enabled:cursor-pointer enabled:hover:bg-primary/12 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
                        off ? "opacity-35" : ""
                      } ${changed ? "shadow-[inset_0_0_0_2px_var(--color-warning)]" : ""}`}
                    >
                      <LevelBadge level={level} own={isOwn} />
                    </button>
                  </td>
                );
              })}
            </tr>
          </Fragment>
        );
      }),
    [rows, dir, grants, saved, readOnly],
  );

  return (
    <>
      {/* เลื่อนในกล่อง — แถบเลื่อนแนวนอนอยู่ในจอเสมอ หัวตารางกับชื่อหน่วยติดขอบ */}
      <div className="relative max-h-[max(20rem,calc(100dvh-20rem))] overflow-auto rounded-box border border-line bg-base-100">
        <table className="w-full border-separate border-spacing-0 text-13">
          <thead>
            <tr>
              <Th rowSpan={2} className="left-0 z-30 min-w-44 pl-4 align-bottom after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-line sm:min-w-56">
                ฝ่าย / แผนก
              </Th>
              <Th rowSpan={2} className="text-right align-bottom">
                คน
              </Th>
              {GROUPS.map((group) => (
                <Th
                  key={group}
                  colSpan={ACCESS_PAGES.filter((p) => p.group === group).length}
                  className="h-8 border-l border-line py-1.5 text-center text-11 text-ink"
                >
                  {group}
                </Th>
              ))}
            </tr>
            <tr>
              {ACCESS_PAGES.map((page) => (
                <Th key={page.id} className={`top-8 p-0 text-center ${GROUP_START.has(page.id) ? "border-l border-line" : ""}`}>
                  <button
                    type="button"
                    onClick={() => onWho(page.id)}
                    title={`${page.label} — ดูว่าใครเข้าได้`}
                    aria-label={`ใครเข้า ${page.label} ได้`}
                    className="h-9 w-full cursor-pointer px-1 hover:text-primary hover:underline"
                  >
                    {SHORT[page.id] ?? page.label}
                  </button>
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body}
            {!rows.length ? (
              <tr>
                <td colSpan={2 + ACCESS_PAGES.length} className="px-4 py-12 text-center text-13 text-mut">
                  {empty}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Popover.Root open={cell !== null} onOpenChange={(open) => !open && setCell(null)}>
        <Popover.Anchor virtualRef={anchor as React.RefObject<HTMLButtonElement>} />
        <Popover.Portal>
          {cell ? (
            <LevelMenu
              name={dir.name(cell.key)}
              page={cell.page}
              own={grants[cell.key]?.[cell.page.id]}
              upper={lookup(grants, dir.chain(cell.key).slice(1), cell.page.id)}
              upperName={(key) => dir.name(key)}
              onClosed={() => anchor.current?.focus()}
              onPick={(level) => {
                onSet(cell.key, cell.page.id, level);
                setCell(null);
              }}
            />
          ) : null}
        </Popover.Portal>
      </Popover.Root>
    </>
  );
}

/** เมนูของช่องที่กด — เฉพาะระดับที่หน้านั้นมีจริง + กลับไปใช้ค่าชั้นบน */
function LevelMenu({
  name,
  page,
  own,
  upper,
  upperName,
  onPick,
  onClosed,
}: {
  name: string;
  page: AccessPage;
  own: Level | undefined;
  upper: { level: Level; from: string | null };
  upperName: (key: string) => string;
  onPick: (level: Level | null) => void;
  onClosed: () => void;
}) {
  const now = own ?? upper.level;
  /** ปิดเพราะกดที่อื่น — ไม่ดึงโฟกัสกลับมาที่ช่อง */
  const leftByPointer = useRef(false);
  return (
    <Popover.Content
      data-hrs-dropdown=""
      aria-label={`${page.label} ของ ${name}`}
      sideOffset={4}
      collisionPadding={12}
      onInteractOutside={(e) => {
        /* กดช่องอื่น = ย้ายเมนูไปช่องนั้น (`onClick` ของช่องจัดการเอง) ไม่ใช่ปิด */
        if ((e.target as HTMLElement).closest?.("[data-access-cell]")) e.preventDefault();
        else leftByPointer.current = true;
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        if (!leftByPointer.current) onClosed();
      }}
      className="elev-pop z-60 w-60 rounded-box border border-line bg-base-100 p-1.5 text-ink max-sm:w-full max-sm:rounded-b-none"
    >
      <p className="px-2 pt-1 text-13 font-semibold">{page.label}</p>
      <p className="truncate px-2 pb-1.5 text-12 text-mut">{name}</p>
      {page.ok.map((level) => (
        <button
          key={level}
          type="button"
          aria-pressed={now === level}
          onClick={() => onPick(level)}
          className={`flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-field px-2 text-left text-13 ${
            now === level ? "bg-soft font-semibold text-primary" : "hover:bg-base-200"
          }`}
        >
          <LevelBadge level={level} />
          <span className="flex-1">{LEVEL_LABEL[level]}</span>
          {now === level ? <Check size={14} strokeWidth={2.4} aria-hidden /> : null}
        </button>
      ))}
      {own !== undefined ? (
        <button
          type="button"
          onClick={() => onPick(null)}
          className="mt-1 flex min-h-10 w-full cursor-pointer items-center gap-2.5 border-t border-line px-2 pt-1 text-left text-13 text-mut hover:text-ink"
        >
          <Undo2 size={15} aria-hidden className="mx-1 flex-none" />
          <span className="min-w-0 truncate">
            ใช้ตาม{upper.from ? upperName(upper.from) : "ค่าตั้งต้น"} ({LEVEL_LABEL[upper.level]})
          </span>
        </button>
      ) : null}
    </Popover.Content>
  );
}

function Th({ className = "", children, ...span }: { className?: string; rowSpan?: number; colSpan?: number; children: React.ReactNode }) {
  return (
    <th
      scope="col"
      {...span}
      className={`sticky top-0 z-20 bg-base-200 px-2.5 py-2.5 text-left text-10-5 font-semibold tracking-[0.04em] whitespace-nowrap text-mut shadow-[inset_0_-1px_0_var(--color-line)] ${className}`}
    >
      {children}
    </th>
  );
}
