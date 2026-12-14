"use client";

import { useState } from "react";
import { Popover as RPopover } from "radix-ui";
import { DayPicker } from "react-day-picker";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";

import {
  Select,
  THAI_MONTHS_FULL,
  THAI_WEEKDAYS,
  dateToIso,
  dayPickerClassNames,
  isoToDate,
  useOverlayCount,
} from "@/components/ui/field";
import { THAI_MONTHS_SHORT } from "@/lib/driver-leave/types";

/**
 * วัน + เวลา แบบ shadcn (ปุ่ม → popover ปฏิทิน + ชั่วโมง/นาที) แทน `<input type="datetime-local">`
 * · ค่า `YYYY-MM-DDTHH:mm` เวลาไทย เหมือนที่ ncacdb เก็บ · `""` = ยังไม่ตั้ง
 * · นาทีทีละ 30 เหมือน `step={1800}` เดิม
 */

const pad2 = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: pad2(h), label: pad2(h) }));
const MINUTES = ["00", "30"].map((m) => ({ value: m, label: m }));

/** `2026-12-09T08:00` → `9 ธ.ค. 2569 · 08:00 น.` */
export function thaiDateTime(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return "—";
  return `${Number(m[3])} ${THAI_MONTHS_SHORT[Number(m[2]) - 1]} ${Number(m[1]) + 543} · ${m[4]}:${m[5]} น.`;
}

export function DateTimeField({
  label,
  value,
  onChange,
  disabled,
  defaultTime = "08:00",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  /** เวลาตั้งต้นเมื่อเลือกวันครั้งแรก */
  defaultTime?: string;
}) {
  const [open, setOpen] = useState(false);
  useOverlayCount(open);

  const date = value.slice(0, 10);
  const time = value.slice(11, 16) || defaultTime;
  const [hh, mm] = time.split(":");
  const selected = isoToDate(date);
  const [month, setMonth] = useState<Date>(() => selected ?? new Date());

  const toggle = (next: boolean) => {
    if (next) setMonth(selected ?? new Date());
    setOpen(next);
  };
  const setTime = (h: string, m: string) => date && onChange(`${date}T${h}:${m}`);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-12-5 font-medium text-mut">{label}</span>
      <RPopover.Root open={open} onOpenChange={toggle}>
        <RPopover.Trigger
          type="button"
          disabled={disabled}
          className={`field-ring flex h-11 items-center gap-2 rounded-xl border border-line bg-base-100 px-3 text-left text-13 transition-colors hover:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50 ${
            value ? "" : "text-mut"
          }`}
        >
          <CalendarDays className="size-4 flex-none text-mut" aria-hidden />
          <span className="flex-1 truncate tabular-nums">{value ? thaiDateTime(value) : "เลือกวันเวลา"}</span>
          {value && !disabled ? (
            <span
              role="button"
              tabIndex={-1}
              aria-label={`ล้าง${label}`}
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              className="grid size-6 flex-none place-items-center rounded-md text-mut hover:bg-base-200 hover:text-base-content"
            >
              <X className="size-3.5" aria-hidden />
            </span>
          ) : null}
        </RPopover.Trigger>

        <RPopover.Portal>
          <RPopover.Content
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            className="z-60 rounded-box border border-line bg-base-100 p-2.5 shadow-[0_18px_40px_-16px_rgba(21,32,29,0.4)]"
          >
            <div className="mb-2 flex items-center justify-between gap-1">
              <button
                type="button"
                aria-label="เดือนก่อนหน้า"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                className={dayPickerClassNames.button_previous}
              >
                <ChevronLeft size={16} strokeWidth={1.9} aria-hidden />
              </button>
              <span className="text-13 font-semibold">
                {THAI_MONTHS_FULL[month.getMonth()]} {month.getFullYear() + 543}
              </span>
              <button
                type="button"
                aria-label="เดือนถัดไป"
                onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                className={dayPickerClassNames.button_next}
              >
                <ChevronRight size={16} strokeWidth={1.9} aria-hidden />
              </button>
            </div>

            <DayPicker
              mode="single"
              selected={selected}
              month={month}
              onMonthChange={setMonth}
              hideNavigation
              onSelect={(picked) => picked && onChange(`${dateToIso(picked)}T${hh}:${mm}`)}
              showOutsideDays
              classNames={{ ...dayPickerClassNames, month_caption: "hidden" }}
              formatters={{ formatWeekdayName: (day) => THAI_WEEKDAYS[day.getDay()] }}
              labels={{
                labelDayButton: (day) => `${day.getDate()} ${THAI_MONTHS_FULL[day.getMonth()]} ${day.getFullYear() + 543}`,
              }}
            />

            <div className="mt-2 flex items-center gap-2 border-t border-line pt-2.5">
              <span className="text-12-5 text-mut">เวลา</span>
              <div className={`flex items-center gap-1 ${date ? "" : "pointer-events-none opacity-40"}`}>
                <Select label="ชั่วโมง" searchable={false} value={hh} onChange={(h) => setTime(h, mm)} options={HOURS} contentClassName="max-h-60" />
                <span className="text-mut">:</span>
                <Select label="นาที" searchable={false} value={mm} onChange={(m) => setTime(hh, m)} options={MINUTES} />
                <span className="text-12-5 text-mut">น.</span>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="btn-pri ml-auto px-3 py-1.5 text-12-5">
                ตกลง
              </button>
            </div>
          </RPopover.Content>
        </RPopover.Portal>
      </RPopover.Root>
    </div>
  );
}
