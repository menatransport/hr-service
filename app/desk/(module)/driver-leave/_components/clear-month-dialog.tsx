"use client";

import { useMemo, useState, useTransition } from "react";
import { Loader2, TriangleAlert } from "lucide-react";

import { ModalShell } from "@/components/ui/modal-shell";
import { TextField } from "@/components/ui/field";
import { toastError, toastSuccess } from "@/lib/swal";
import { STATUS_LABEL, THAI_MONTHS, type CalendarCell, type LeaveStatus } from "@/lib/driver-leave/types";

import { clearMonthAction } from "../actions";

const CONFIRM_WORD = "delete";

/**
 * ล้างข้อมูลวันลาทั้งเดือนของลูกค้า (คำขอลา + โควต้ารายวัน + โควต้าเดือน) → กลับไปหน้าตั้งโควต้า
 * · ต้องพิมพ์ “delete” ก่อน · สำเนาเก็บไว้ที่ `driver_leave_clears`
 */
export function ClearMonthDialog({
  fleet,
  year,
  month,
  cells,
  onClose,
  onDone,
}: {
  fleet: string;
  year: number;
  month: number;
  cells: CalendarCell[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, start] = useTransition();

  const summary = useMemo(() => {
    const seen = new Map<number, LeaveStatus>();
    for (const c of cells) for (const b of c.bookings) seen.set(b.bookingId, b.status);
    const byStatus = new Map<LeaveStatus, number>();
    for (const s of seen.values()) byStatus.set(s, (byStatus.get(s) ?? 0) + 1);
    return { bookings: seen.size, byStatus: [...byStatus], days: new Set(cells.map((c) => c.date)).size };
  }, [cells]);

  const monthLabel = `${THAI_MONTHS[month - 1]} ${year + 543}`;
  const label = `${fleet} · ${monthLabel}`;
  const ready = typed.trim().toLowerCase() === CONFIRM_WORD;

  const submit = () =>
    start(async () => {
      const res = await clearMonthAction(fleet, year, month);
      if (!res.ok) {
        void toastError("ลบข้อมูลไม่สำเร็จ", res.error);
        return;
      }
      toastSuccess(`ลบข้อมูล ${label} แล้ว`, `คำขอลา ${res.data.bookings} รายการ · โควต้ารายวัน ${res.data.dailyQuota} วัน`);
      onDone();
    });

  return (
    <ModalShell
      title={`ลบข้อมูลวันลาเดือน${monthLabel}`}
      subtitle={label}
      onClose={onClose}
      width="480px"
      tone="plain"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <button type="button" className="btn-sec px-4 py-2 text-13" onClick={onClose} disabled={busy}>
            ปิด
          </button>
          <button
            type="button"
            className="btn-danger inline-flex items-center gap-1.5 px-4 py-2 text-13"
            disabled={!ready || busy}
            onClick={submit}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            ลบข้อมูล
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <p className="mb-2 text-13 text-mut">
            ข้อมูลที่จะถูกลบ — เฉพาะ {fleet} เดือน{monthLabel} เดือนอื่นและลูกค้าอื่นไม่ถูกลบ
          </p>
          <dl className="divide-y divide-line rounded-xl border border-line text-13">
            <div className="flex items-baseline justify-between gap-3 px-3.5 py-2.5">
              <dt>คำขอลา</dt>
              <dd className="text-right">
                <b className="tabular-nums">{summary.bookings}</b> รายการ
                {summary.byStatus.length ? (
                  <span className="block text-12 text-mut">
                    {summary.byStatus.map(([s, n]) => `${STATUS_LABEL[s] ?? s} ${n}`).join(" · ")}
                  </span>
                ) : null}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 px-3.5 py-2.5">
              <dt>โควต้ารายวัน</dt>
              <dd>
                <b className="tabular-nums">{summary.days}</b> วัน
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 px-3.5 py-2.5">
              <dt>โควต้าเดือน</dt>
              <dd>{monthLabel}</dd>
            </div>
          </dl>
        </div>

        <div role="alert" className="flex gap-2.5 rounded-lg bg-alert-soft px-3.5 py-3 text-12-5 text-alert">
          <TriangleAlert className="mt-0.5 size-4 flex-none" aria-hidden />
          <div>
            <p className="font-semibold">หากลบจะเกิดอะไรขึ้น</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>
                คำขอลาของ {fleet} เดือน{monthLabel} หายทั้งหมด พจส. จะไม่เห็นรายการลาเดือนนี้ในแอปอีก
              </li>
              {summary.byStatus.some(([s]) => s === "approve") ? <li>รวมถึงรายการที่อนุมัติไปแล้ว</li> : null}
              <li>
                โควต้าเดือน{monthLabel}ถูกลบ ปฏิทินเดือนนี้จะกลับไปหน้าตั้งโควต้า ต้องตั้งใหม่ก่อน พจส. จึงจองได้
              </li>
              <li>ลบแล้วย้อนกลับเองไม่ได้ ต้องให้ผู้ดูแลระบบกู้จากสำเนา</li>
            </ul>
          </div>
        </div>

        <TextField
          id="leave-clear-confirm"
          label={`พิมพ์ “${CONFIRM_WORD}” เพื่อยืนยัน`}
          value={typed}
          onChange={setTyped}
          placeholder={CONFIRM_WORD}
        />
      </div>
    </ModalShell>
  );
}
