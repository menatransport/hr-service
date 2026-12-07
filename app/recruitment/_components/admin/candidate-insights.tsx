"use client";

import { useMemo } from "react";

import type { SortDir } from "@/components/ui/column-menu";
import { SummaryPanel, SummaryStat, SummaryStats } from "@/components/ui/summary-panel";
import {
  EXIT_REASONS,
  LONG_TRAINEE_EXIT_LABEL,
  LONG_TRAINEE_EXIT_TAG,
  STATUS_LABEL,
  TRIAL_EXIT_LABEL,
  traineeExitOfApplication,
  type ApplicationStatus,
  type ApplicationSummary,
} from "@/app/recruitment/_lib/types";
import { STAGE_DOT, WAIT_HANDOVER_LABEL } from "@/app/recruitment/_lib/requisitions/onboarding";
import type { HubView } from "@/app/recruitment/_components/admin/candidates-view";

/**
 * แถบสรุปเหนือตารางผู้สมัคร — **การ์ดตัวเลขแถวเดียว แล้วหลีกทางให้ตาราง**
 *
 * (23 ก.ย. 2026) ใช้การ์ดกลาง `components/ui/summary-panel.tsx` แบบ `compact`
 * ให้หน้าตาเดียวกับทะเบียน พจส. และหน้าเหตุผลการลาออก
 *
 * (14 ต.ค. 2026 · Bew) ถอดแถบเครื่องมือใต้การ์ดออกทั้งแถบ (ยอดที่แสดง · ปุ่มปฏิทินที่กาง
 * ปฏิทินนัด/กราฟใบเข้าใหม่/เหตุผลที่ยกเลิก · นำเข้าจาก Google Form) และถอดการ์ด
 * “ปฏิบัติงาน” — คนที่พ้นช่วงฝึกงานแล้วไปอยู่ในทะเบียนประวัติ พจส. ขององค์กรเลย
 * ไม่ใช่งานของหน้าผู้สมัคร · ของเดิมดูได้ใน git ก่อนวันนั้น
 *
 * กติกาเดิมยังอยู่ครบ: **ทุกการ์ดที่กดได้ต้องกรองตารางได้จริง** และตัวเลขทุกตัวนับจาก
 * **ชุดที่โหลดมาแล้ว** (ทุกใบ — `listApplications()`) ไม่ได้ถามฐานข้อมูลใหม่
 */

/**
 * การเรียงของตารางผู้สมัคร — `candidates-view` นำเข้าไฟล์นี้อยู่แล้ว วางไว้ทางนี้จึงไม่ต้องอ้างวน
 *
 * `column` เป็น `string` ไม่ใช่ union ของชื่อคอลัมน์ — ตัวแถบสรุปไม่ได้ถือนิยาม
 * คอลัมน์ของตาราง และไม่ควรต้องถือ
 */
export interface TableSort {
  column: string;
  dir: SortDir;
}

/** วันที่ล้วนแบบไทย — **ต้องตรงกับ facet ของคอลัมน์ประทับเวลา** ถึงจะกรองติด */
export const stampDay = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Bangkok",
});

/**
 * ลำดับการ์ด — **ตามทางเดินจริงของใบสมัครหนึ่งใบ** ไม่ใช่ตามตัวอักษรหรือตามจำนวน
 * · ไม่มี “ปฏิบัติงาน” (ดูหัวไฟล์)
 */
const PIPELINE: (ApplicationStatus | HubView)[] = [
  "open",
  "pending_contact",
  "interview_scheduled",
  "interview_passed",
  /* ฝึกงาน + รอรับรถ = การ์ดเดียวแบ่งครึ่ง (`SplitCard` · Bew 9 พ.ย. 2569 · ช่องเดียว 7 ธ.ค. 2569) เมื่อมีข้อมูลหน้าติดตาม */
  "training",
  "working",
  "cancelled",
  /* สำรอง ต่อท้ายยกเลิก (Bew 18 พ.ย. 2569) */
  "reserve",
];

/**
 * การ์ดที่แถวมาจากหน้าติดตามพนักงานใหม่ (3 พ.ย. 2569 · Bew) — รอสรรหา = แท็บอัตราว่าง ·
 * รับรถแล้ว = แท็บรับรถแล้ว · ตัวเลขนับด้วย `hubRows()` ชุดเดียวกับหน้านั้น
 * · `working` ตรงนี้ไม่ใช่สถานะใบสมัคร “ปฏิบัติงาน” (การ์ดนั้นถอดไปแล้ว ดูหัวไฟล์)
 * · การ์ด “รอรับรถ” แยกเดิมถูกรวมเข้าการ์ดฝึกงาน (ครึ่งขวา) แล้ว — แถวอยู่ตารางเดียวกับฝึกงาน (Bew 9 พ.ย. 2569)
 */
const HUB_CARD: Record<HubView, { label: string; unit: string; dot: string }> = {
  open: { label: "รอสรรหา", unit: "อัตรา", dot: STAGE_DOT.open },
  working: { label: "รับรถแล้ว", unit: "คน", dot: STAGE_DOT.working },
};
const isHubView = (v: string): v is HubView => v === "open" || v === "working";

/**
 * ป้ายสถานะของมุมมองฝึกงาน — ฝึกงาน + รอรับรถ อยู่ตารางเดียวกัน (คอลัมน์สถานะแยกให้)
 * · การ์ดแบ่งครึ่งกรองด้วยสองค่านี้พร้อมกัน · ติ๊กเหลือค่าเดียวที่หัวคอลัมน์ได้
 */
export const TRAINING_VIEW_LABELS: string[] = [STATUS_LABEL.training, WAIT_HANDOVER_LABEL];

/** จุดสีหน้าชื่อสถานะ — ชุดเดียวกับไอคอนคนหน้าชื่อในตาราง (`PersonMark`) */
const DOT: Record<ApplicationStatus, string> = {
  pending_contact: "bg-st-new-ink",
  interview_scheduled: "bg-st-wait-ink",
  interview_passed: "bg-st-live-ink",
  training: "bg-st-live-ink",
  working: "bg-st-done-ink",
  cancelled: "bg-alert",
  reserve: "bg-st-sky-ink",
};

/** ช่องที่แถบนี้กรองได้ — ทุกตัวเป็น `ColumnId` ของตารางจริง */
export type InsightFilters = {
  createdAt?: string[];
  interview?: string[];
  status?: string[];
  exitReason?: string[];
  contactOwner?: string[];
  fullName?: string[];
};

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v) => b.includes(v));
}

/**
 * ตัวกรองตั้งต้นของตารางผู้สมัคร — **เปิดมาเจอ “รอการติดต่อ” ก่อนเสมอ**
 * (ตามคำสั่งเจ้าของงาน 29 ก.ย. 2026) ใบที่ต้องโทรกลับคืองานของวันนี้ ส่วนการเห็น
 * ทุกสถานะปนกันตั้งแต่เปิดหน้าทำให้งง · การ์ด “ทั้งหมด” จึงเหลือไว้แค่อ่านยอด กดไม่ได้ และ
 * “ล้างตัวกรอง” ทุกปุ่มถอยกลับมาที่ค่านี้ ไม่ใช่ตารางที่ไม่กรองอะไรเลย
 */
export const DEFAULT_FILTERS: InsightFilters = {
  status: [STATUS_LABEL.pending_contact],
};

/** ตัวกรองตอนนี้ต่างจากค่าตั้งต้นไหม — ตัดสินว่าจะโชว์ปุ่ม “ล้างตัวกรอง” หรือไม่ */
export function isFiltering(filters: InsightFilters): boolean {
  return Object.entries(filters).some(([key, picked]) => {
    const base = DEFAULT_FILTERS[key as keyof InsightFilters] ?? [];
    return !sameSet(picked ?? [], base);
  });
}

export function CandidateInsights({
  rows,
  filters,
  onFilter,
  onClearAll,
  hubCounts = null,
  handoverCount = 0,
  cancelMonth = "",
  cancelMonthLabel = "",
  view = null,
  onView,
}: {
  rows: ApplicationSummary[];
  /** อ่านสถานะ “กำลังกรองอยู่” จากตัวกรองจริงของตาราง ไม่เก็บ state ซ้อน */
  filters: InsightFilters;
  /** รวมเข้ากับตัวกรองเดิม · ส่ง `[]` = ล้างช่องนั้น */
  onFilter: (patch: InsightFilters) => void;
  /** ถอยตัวกรองของ **ทุกคอลัมน์** กลับเป็น `DEFAULT_FILTERS` */
  onClearAll: () => void;
  /** จำนวนของการ์ดรอสรรหา/รับรถแล้ว · `null` = ไม่มีข้อมูลหน้าติดตาม (ไม่โชว์การ์ด) */
  hubCounts?: Record<HubView, number> | null;
  /** ใบสมัคร “ฝึกงาน” ที่ RC ลง `ร` แล้ว (รอรับรถ) — ครึ่งขวาของการ์ดฝึกงาน · นับจากแถวชุดเดียวกับตาราง */
  handoverCount?: number;
  /** `YYYY-MM` — การ์ดยกเลิกนับเฉพาะใบที่ยกเลิกในเดือนนี้ (ตามลูกศรเดือนของมุมมองยกเลิก) · ว่าง = ทุกเดือน */
  cancelMonth?: string;
  cancelMonthLabel?: string;
  /** การ์ดฝั่งติดตามพนักงานใหม่ที่เปิดอยู่ — เปิดอยู่ = การ์ดสถานะไม่ active */
  view?: HubView | null;
  onView?: (view: HubView) => void;
}) {
  const filtering = isFiltering(filters) || Boolean(view);
  const count = useMemo(() => {
    const map = new Map<ApplicationStatus, number>();
    for (const row of rows) map.set(row.status, (map.get(row.status) ?? 0) + 1);
    return map;
  }, [rows]);
  /** ใบยกเลิกตอนฝึกงาน — ฝึก 1-2 วัน / ฝึก > 2 วัน แยกช่องในการ์ดยกเลิก (Bew 7 ธ.ค. 2569) */
  const exitCount = useMemo(() => {
    const out = { all: 0, trial: 0, long: 0 };
    for (const r of rows) {
      if (r.status !== "cancelled" || (cancelMonth && bangkokMonth(r.cancelledAt) !== cancelMonth)) continue;
      out.all += 1;
      const kind = traineeExitOfApplication(r)?.value;
      if (kind) out[kind] += 1;
    }
    return out;
  }, [rows, cancelMonth]);
  const pickedReasons = filters.exitReason ?? [];

  const pickedStatus = filters.status ?? [];

  /* กดการ์ดสถานะ = กรองด้วยสถานะนั้น · **กดซ้ำไม่ล้าง** (ไม่มีมุมมอง “ทั้งหมด” แล้ว
     ดู `DEFAULT_FILTERS`) · ล้างตัวกรองวันที่/ชื่อที่ค้างอยู่ไปด้วย ไม่งั้นตารางว่าง
     เพราะตัวกรองสองชั้นตัดกัน ซึ่งอ่านเหมือนระบบพัง */
  const pickStatus = (labels: string[]) =>
    onFilter({
      status: labels,
      exitReason: [],
      interview: [],
      createdAt: [],
      fullName: [],
    });

  return (
    <SummaryPanel label="สรุปใบสมัครตามสถานะ" className="flex-none">
      <SummaryStats className={hubCounts ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-10" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-8"}>
        {/* ยอดรวมไม่ใช่ตัวกรอง (29 ก.ย. 2026) — ไม่มีมุมมอง “ทั้งหมด” ดู `DEFAULT_FILTERS`
            · **ตอนกรองอยู่ช่องนี้กลายเป็นปุ่ม “ล้างตัวกรอง”** (14 ต.ค. 2026) แทนแถวปุ่มเหนือตาราง
            ไม่ได้กรองอยู่ = ไม่ส่ง `onClick` = กล่องเฉย ๆ */}
        <SummaryStat
          lead
          compact
          label="ทั้งหมด"
          value={rows.length}
          sub={filtering ? "↺ ล้างตัวกรอง" : undefined}
          onClick={filtering ? onClearAll : undefined}
          title={filtering ? "ล้างตัวกรองทั้งหมด กลับไปดูเฉพาะรอการติดต่อ" : undefined}
          className={`col-span-2 ${hubCounts ? "sm:col-span-4" : "sm:col-span-3"} lg:col-span-1 ${filtering ? "hover:brightness-[0.97]" : ""}`}
        />
        {PIPELINE.map((status) =>
          status === "cancelled" ? (
            /* สามช่อง: ผู้สมัครยกเลิก (ทุกเหตุผลที่ไม่ใช่ตอนฝึกงาน) | ฝึก 1-2 วัน | ฝึก > 2 วัน (Bew 7 ธ.ค. 2569) */
            <SplitCard
              key={status}
              label="ยกเลิก แยกผู้สมัคร · ฝึก 1-2 วัน · ฝึก > 2 วัน"
              tone="alert"
              caption={cancelMonthLabel}
              className="col-span-2"
              halves={[
                {
                  label: "ผู้สมัครยกเลิก",
                  value: Math.max(0, exitCount.all - exitCount.trial - exitCount.long),
                  bar: "bg-alert",
                  title: "ดูผู้สมัครที่ยกเลิก (ไม่นับคนที่ออกระหว่างฝึกงาน)",
                },
                { label: "ฝึก 1-2 วัน ออก", value: exitCount.trial, bar: "bg-warning", tint: "bg-warning/10", title: `ดูเฉพาะ${TRIAL_EXIT_LABEL}` },
                {
                  label: "ลาออก",
                  value: exitCount.long,
                  bar: "bg-st-pink-ink",
                  tint: "bg-st-pink/60",
                  title: `ดูเฉพาะ${LONG_TRAINEE_EXIT_LABEL} (ลาออกหลังฝึกงานเกิน 2 วัน)`,
                },
              ]}
              picked={
                view || !sameSet(pickedStatus, [STATUS_LABEL.cancelled])
                  ? null
                  : sameSet(pickedReasons, [TRIAL_EXIT_LABEL])
                    ? 1
                    : sameSet(pickedReasons, [LONG_TRAINEE_EXIT_TAG])
                      ? 2
                      : sameSet(pickedReasons, APPLICANT_CANCEL_GROUPS)
                        ? 0
                        : null
              }
              onPick={(i) => {
                pickStatus([STATUS_LABEL.cancelled]);
                onFilter({ exitReason: i === 1 ? [TRIAL_EXIT_LABEL] : i === 2 ? [LONG_TRAINEE_EXIT_TAG] : APPLICANT_CANCEL_GROUPS });
              }}
            />
          ) : status === "training" && hubCounts ? (
            /* ช่องเดียวแบ่งครึ่งแบบการ์ดยกเลิก (Bew 7 ธ.ค. 2569 — เดิมกว้าง 2 ช่อง) · ซ้าย = ฝึกงาน + รอรับรถ ตารางเดียวกัน
               · ขวา = เฉพาะรอรับรถ */
            <SplitCard
              key={status}
              label="ฝึกงาน แยกรอรับรถ"
              tone="primary"
              halves={[
                {
                  label: STATUS_LABEL.training,
                  value: Math.max(0, (count.get("training") ?? 0) - handoverCount),
                  bar: "bg-st-live-ink",
                  title: "ดูฝึกงานและรอรับรถในตารางเดียวกัน — เปลี่ยนเป็นรอรับรถด้วยรหัส “ร” ในแท็บสถานะฝึกงาน",
                },
                { label: WAIT_HANDOVER_LABEL, value: handoverCount, bar: "bg-st-violet-ink", tint: "bg-st-violet-ink/8", title: `ดูเฉพาะ${WAIT_HANDOVER_LABEL}` },
              ]}
              picked={
                view || pickedStatus.length === 0 || !pickedStatus.every((l) => TRAINING_VIEW_LABELS.includes(l))
                  ? null
                  : sameSet(pickedStatus, [WAIT_HANDOVER_LABEL])
                    ? 1
                    : 0
              }
              onPick={(i) => pickStatus(i === 1 ? [WAIT_HANDOVER_LABEL] : TRAINING_VIEW_LABELS)}
            />
          ) : isHubView(status) ? (
            hubCounts ? (
              <SummaryStat
                key={status}
                compact
                label={HUB_CARD[status].label}
                value={hubCounts[status]}
                unit={HUB_CARD[status].unit}
                dot={HUB_CARD[status].dot}
                tone="primary"
                active={view === status}
                onClick={() => onView?.(status)}
                title={`ดู${HUB_CARD[status].label} — ชุดเดียวกับหน้าติดตามพนักงานใหม่`}
              />
            ) : null
          ) : (
          <SummaryStat
            key={status}
            compact
            label={STATUS_LABEL[status]}
            value={count.get(status) ?? 0}
            unit="คน"
            share={(count.get(status) ?? 0) / (rows.length || 1)}
            dot={DOT[status]}
            tone="primary"
            active={!view && sameSet(pickedStatus, [STATUS_LABEL[status]])}
            onClick={() => pickStatus([STATUS_LABEL[status]])}
            title={`ดูเฉพาะ${STATUS_LABEL[status]}`}
            /* การ์ดที่ 10 — จอแคบกินเต็มแถว ไม่เหลือช่องโหว่ท้ายแถบ */
          />
          ),
        )}
      </SummaryStats>
    </SummaryPanel>
  );
}

const bangkokMonth = (iso: string) => (iso ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 7) : "");

type SplitHalf = { label: string; value: number; bar: string; tint?: string; title: string };

/**
 * ชื่อกองเหตุผล (ตัวกรอง `exitReason`) ของ “ผู้สมัครยกเลิก” = ทุกกองยกเว้นกองฝึกงาน
 * — ต้องตรงกับ `facet` ของคอลัมน์เหตุผลใน `candidates-view.tsx`
 */
const APPLICANT_CANCEL_GROUPS = [...EXIT_REASONS.map((r) => r.label), "ยังไม่ระบุเหตุผล"];

/**
 * การ์ดแบ่งช่อง — ยกเลิก: ผู้สมัคร | ฝึก 1-2 วัน | ฝึก > 2 วัน · ฝึกงาน | รอรับรถ (Bew 7 ธ.ค. 2569)
 * · แต่ละช่องกดกรองได้เอง · แถบล่าง = สัดส่วนแต่ละกลุ่ม · หน้าตาเดียวกับ `SummaryStat` แบบ `compact`
 */
function SplitCard({
  label,
  tone,
  halves,
  picked,
  onPick,
  caption = "",
  className = "",
}: {
  label: string;
  /** ป้ายมุมขวาล่าง เช่นเดือนที่นับ */
  caption?: string;
  tone: "alert" | "primary";
  halves: SplitHalf[];
  picked: number | null;
  onPick: (index: number) => void;
  className?: string;
}) {
  const total = halves.reduce((sum, h) => sum + h.value, 0);
  const ring = tone === "alert" ? "ring-alert/45" : "ring-primary/45";
  const top = tone === "alert" ? "bg-alert" : "bg-primary";
  const cols = halves.length === 3 ? "grid-cols-3" : "grid-cols-2";

  return (
    <div
      role="group"
      aria-label={label}
      className={`relative grid ${cols} overflow-hidden bg-base-100 ${picked !== null ? `ring-2 ring-inset ${ring}` : ""} ${className}`}
    >
      {caption ? (
        <span className="pointer-events-none absolute right-2 bottom-2.5 z-10 rounded-full bg-base-200 px-1.5 py-px text-10-5 font-medium text-mut tabular-nums">
          {caption}
        </span>
      ) : null}
      {halves.map((h, i) => (
        <button
          key={h.label}
          type="button"
          onClick={() => onPick(i)}
          aria-pressed={picked === i}
          title={h.title}
          className={`relative flex min-w-0 cursor-pointer flex-col gap-1.5 px-2.5 py-2.5 text-left transition-colors ${
            picked === i ? (i > 0 && h.tint ? h.tint : tone === "alert" ? "bg-alert/6" : "bg-primary/6") : "hover:bg-base-200/60"
          } ${i > 0 ? "border-l border-dashed border-line-strong" : ""}`}
        >
          <span className="flex items-center gap-1.5 text-11-5 text-mut">
            <span aria-hidden className={`size-2 flex-none rounded-full ${h.bar}`} />
            <span className="min-w-0 truncate">{h.label}</span>
          </span>
          <span className="flex items-baseline gap-1">
            <span key={h.value} className="animate-fade-in font-mono text-18 leading-none font-semibold text-ink tabular-nums">
              {h.value.toLocaleString("th-TH")}
            </span>
            <span className="text-12 text-mut">คน</span>
          </span>
          {picked === i ? <span aria-hidden className={`absolute inset-x-0 top-0 h-0.5 ${i > 0 ? h.bar : top}`} /> : null}
        </button>
      ))}

      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 flex h-[3px] bg-base-200">
        {total
          ? halves.map((h) => (
              <span
                key={h.label}
                className={`h-full transition-[width] duration-700 ease-out ${h.bar}`}
                style={{ width: `${(h.value / total) * 100}%` }}
              />
            ))
          : null}
      </span>
    </div>
  );
}
