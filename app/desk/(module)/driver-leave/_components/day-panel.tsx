"use client";

import { Plus, X, Zap } from "lucide-react";

import { STATUS_LABEL, thaiLeaveDate, type CalendarBooking, type CalendarCell } from "@/lib/driver-leave/types";

import type { Decision } from "./decision-dialog";

export const STATUS_CHIP: Record<string, string> = {
  pending: "bg-warning/15 text-warning",
  approve: "bg-primary/10 text-primary",
  reject: "bg-alert-soft text-error",
  cancel: "bg-base-200 text-mut",
};

/** แผงรายละเอียดใต้ปฏิทิน — วันที่เลือก: สรุปทั้งลูกค้า + การ์ดแพล้นท์ (โควต้า · ใช้ · เหลือ · รายชื่อ · ปุ่มจองให้) */
export function DayPanel({
  date,
  cells,
  limit,
  onBook,
  onDecide,
  onClose,
}: {
  date: string | null;
  cells: CalendarCell[];
  limit: number;
  /** ไม่ส่ง = ดูอย่างเดียว (ไม่มีสิทธิ์ `driver-leave-manage`) */
  onBook?: (date: string, cell: CalendarCell) => void;
  onDecide?: (d: Decision) => void;
  onClose: () => void;
}) {
  if (!date) return null;

  const used = cells.reduce((s, c) => s + c.used, 0);
  const sorted = [...cells].sort((a, b) => b.used - a.used || (a.plantName ?? a.plant).localeCompare(b.plantName ?? b.plant, "th"));

  const decide = (b: CalendarBooking, cell: CalendarCell) => {
    const base = { ids: [b.bookingId], summary: `${b.driverId} ${b.driverName ?? ""} · ${cell.plantName ?? cell.plant} · ${thaiLeaveDate(date)}` };
    if (!onDecide) return;
    if (b.status === "pending") onDecide({ ...base, action: "approve", allowReject: true });
    else if (b.status === "approve") onDecide({ ...base, action: "revoke" });
  };

  return (
    <section className="mt-2 animate-card-in rounded-2xl border border-line bg-base-200/40 p-4" aria-label={`รายละเอียด ${thaiLeaveDate(date)}`}>
      <div className="mb-3 flex items-center gap-3">
        <h2 className="font-display text-16 font-semibold">รายละเอียด {thaiLeaveDate(date)}</h2>
        <span className="text-13 text-mut">
          ลาแล้ว <b className="text-base-content tabular-nums">{used}</b> จาก {limit} คน · ว่าง {Math.max(0, limit - used)}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดรายละเอียด"
          className="ml-auto grid size-8 place-items-center rounded-lg text-mut transition hover:bg-base-200 hover:text-base-content"
        >
          <X className="size-4" />
        </button>
      </div>

      {sorted.length === 0 ? (
        <p className="py-6 text-center text-13 text-mut">วันนี้ยังไม่มีโควต้าแพล้นท์</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
          {sorted.map((c) => {
            const ratio = c.quota ? Math.min(1, c.used / c.quota) : 0;
            const bar = ratio >= 1 ? "bg-error" : ratio >= 0.8 ? "bg-accent" : "bg-primary";
            return (
              <li key={c.plant} className="flex flex-col rounded-xl border border-line bg-base-100 p-3">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 truncate text-13-5 font-semibold" title={c.plant}>
                    {c.plantName ?? c.plant}
                  </span>
                  {onBook ? (
                    <button
                      type="button"
                      onClick={() => onBook(date, c)}
                      aria-label={`จองลาที่ ${c.plantName ?? c.plant}`}
                      title="จองวันลาให้ พจส."
                      className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary text-primary-content transition hover:brightness-110"
                    >
                      <Plus className="size-4" />
                    </button>
                  ) : null}
                </div>

                <div className="mt-1.5 flex gap-3 text-12 text-mut tabular-nums">
                  <span>
                    โควต้า <b className="text-base-content">{c.quota}</b>
                  </span>
                  <span>
                    ใช้ <b className={c.used ? "text-accent" : ""}>{c.used}</b>
                  </span>
                  <span>
                    เหลือ <b className={c.remaining === 0 ? "text-error" : "text-primary"}>{c.remaining}</b>
                  </span>
                </div>
                <span className="mt-2 h-1.5 overflow-hidden rounded-full bg-base-200" aria-hidden>
                  <span className={`block h-full rounded-full transition-[width] duration-500 ${bar}`} style={{ width: `${ratio * 100}%` }} />
                </span>

                {c.bookings.length ? (
                  <div className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2">
                    {c.bookings.map((b) => (
                      <button
                        key={b.bookingId}
                        type="button"
                        onClick={() => decide(b, c)}
                        disabled={!onDecide}
                        className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left text-12-5 enabled:hover:bg-base-200"
                        title={b.remark ?? undefined}
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">{b.driverName ?? b.driverId}</span>
                        {b.leaveType === "emergency" ? (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-alert-soft px-1.5 py-0.5 text-11 text-error">
                            <Zap className="size-3" aria-hidden />
                            ฉุกเฉิน
                          </span>
                        ) : null}
                        <span className={`rounded-md px-1.5 py-0.5 text-11 ${STATUS_CHIP[b.status] ?? ""}`}>{STATUS_LABEL[b.status] ?? b.status}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
