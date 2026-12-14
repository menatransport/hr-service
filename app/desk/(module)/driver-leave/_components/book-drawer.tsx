"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowRight, CalendarDays, Check, Loader2, Search, TriangleAlert, Zap } from "lucide-react";

import { TextareaField } from "@/components/ui/field";
import { toastError, toastSuccess } from "@/lib/swal";
import {
  NO_PLANT,
  THAI_DOW_SHORT,
  driverMonthlyLimit,
  thaiLeaveDate,
  type CalendarCell,
  type DriverLookup,
  type LeaveType,
} from "@/lib/driver-leave/types";

import { Drawer } from "../../rentals/_components/shared";
import { bookLeaveAction, lookupDriverAction } from "../actions";
import { Donut, TONE_STOPS } from "./donut";

export interface BookTarget {
  fleet: string;
  date: string;
  plant: string;
  plantName: string;
}

/**
 * จองวันลาให้ พจส. (ฝ่ายยานยนต์) — แบบ “จองวันลา” ใน Claude Design
 * · ฝ่ายยานยนต์จองให้ = ncacdb ข้ามโควต้าและอนุมัติทันทีทั้งสองประเภท (เหมือนเว็บเดิม)
 *   จึงเตือนเมื่อเต็มแต่ไม่บล็อก · ลาซ้ำวันเดิม ncacdb ยังกันเสมอ
 */
export function BookDrawer({
  target,
  cells,
  limit,
  maxPerDriver,
  onClose,
  onDone,
}: {
  target: BookTarget;
  cells: CalendarCell[];
  limit: number;
  maxPerDriver: number | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [date, setDate] = useState(target.date);
  const [plant, setPlant] = useState(target.plant);
  const [type, setType] = useState<LeaveType>("default");
  const [driverId, setDriverId] = useState("");
  /* ผลค้นล่าสุด — ใช้ได้เฉพาะเมื่อรหัสในช่องยังตรงกับที่ค้น (`undefined` = ยังไม่ได้ค้น) */
  const [lookup, setLookup] = useState<{ id: string; result: DriverLookup | null } | null>(null);
  const [remark, setRemark] = useState("");
  const [looking, startLookup] = useTransition();
  const [saving, startSave] = useTransition();

  const [y, m] = date.split("-").map(Number);
  const emergency = type === "emergency";

  /* ---------- สัปดาห์ของวันที่เลือก (จ.–อา.) เฉพาะวันในเดือนนี้ */
  const week = useMemo(() => {
    const d0 = new Date(`${target.date}T00:00:00`);
    const monday = new Date(d0);
    monday.setDate(d0.getDate() - ((d0.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const day = cells.filter((c) => c.date === iso);
      const used = day.reduce((s, c) => s + c.used, 0);
      return { iso, n: d.getDate(), dow: THAI_DOW_SHORT[d.getDay()], inMonth: day.length > 0, ratio: limit ? used / limit : 0 };
    });
  }, [cells, limit, target.date]);

  const plants = useMemo(
    () =>
      cells
        .filter((c) => c.date === date)
        .sort(
          (a, b) =>
            /* แพล้นท์ที่กดมาจากปฏิทินขึ้นก่อน ไม่งั้นจมอยู่ในรายการยาว */
            Number(b.plant === target.plant) - Number(a.plant === target.plant) ||
            (a.plantName ?? a.plant).localeCompare(b.plantName ?? b.plant, "th"),
        ),
    [cells, date, target.plant],
  );
  const cell = plants.find((c) => c.plant === plant) ?? null;
  const dayUsed = plants.reduce((s, c) => s + c.used, 0);
  const plantFull = !!cell && cell.remaining <= 0;
  const fleetFull = limit > 0 && dayUsed >= limit;

  /* ---------- ค้นรหัส พจส. (หน่วงนิดหน่อยระหว่างพิมพ์) · เจอแล้วและแพล้นท์ประจำมีในวันนั้น → เลือกแพล้นท์ให้ */
  const typedId = driverId.trim();
  const driver = lookup && lookup.id === typedId ? lookup.result : undefined;
  useEffect(() => {
    if (!/^\d{3,10}$/.test(typedId)) return;
    const t = setTimeout(
      () =>
        startLookup(async () => {
          const res = await lookupDriverAction(typedId);
          const found = res.ok ? res.data : null;
          setLookup({ id: typedId, result: found });
          if (found?.plant && found.fleet === target.fleet && plants.some((p) => p.plant === found.plant)) setPlant(found.plant);
        }),
      350,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ค้นใหม่เมื่อรหัสเปลี่ยนเท่านั้น
  }, [typedId]);

  const monthCount = driver
    ? cells.filter((c) => c.date.startsWith(date.slice(0, 7))).flatMap((c) => c.bookings).filter((b) => b.driverId === driver.driverId).length
    : 0;
  const monthLimit = maxPerDriver ?? driverMonthlyLimit(y, m);
  const alreadyThatDay = driver ? plants.some((c) => c.bookings.some((b) => b.driverId === driver.driverId)) : false;
  const wrongFleet = !!driver && !!driver.fleet && driver.fleet !== target.fleet;

  const canSave = !!driver && !!cell && !alreadyThatDay && !saving;

  const save = () =>
    startSave(async () => {
      if (!driver || !cell) return;
      const res = await bookLeaveAction({ fleet: target.fleet, plant: cell.plant, driverId: driver.driverId, leaveDate: date, leaveType: type, remark });
      if (!res.ok) {
        void toastError("จองวันลาไม่สำเร็จ", res.error);
        return;
      }
      toastSuccess("จองวันลาแล้ว", `${driver.name} · ${thaiLeaveDate(date)}`);
      onDone();
    });

  const after = cell ? Math.min(cell.quota, cell.used + (emergency ? 0 : 1)) : 0;
  const ctaTone = emergency ? TONE_STOPS.near : TONE_STOPS.ok;

  return (
    <Drawer
      eyebrow={`จองวันลา · ${target.fleet}`}
      title={thaiLeaveDate(date)}
      sub={cell ? (cell.plantName ?? cell.plant) : "เลือกแพล้นท์"}
      onClose={onClose}
      footer={
        <div className="flex w-full items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-12-5 leading-snug text-mut">
            {driver ? (
              <>
                {driver.name}
                <br />
                <b className="text-base-content">{thaiLeaveDate(date)}</b> · {cell?.plantName ?? cell?.plant ?? "—"}
              </>
            ) : (
              "กรอกรหัส พจส. ก่อน"
            )}
          </span>
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            className="inline-flex h-12 flex-none items-center gap-2 rounded-2xl px-5 text-14 font-semibold text-primary-content shadow-lg transition enabled:hover:brightness-110 disabled:bg-none disabled:bg-base-300 disabled:text-mut disabled:shadow-none"
            style={canSave ? { backgroundImage: `linear-gradient(135deg, ${ctaTone[0]}, ${ctaTone[1]})` } : undefined}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {emergency ? "บันทึกลาฉุกเฉิน" : "ยืนยันจองวันลา"}
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {/* โดนัทแพล้นท์ */}
        <div className="flex items-center gap-5 rounded-2xl bg-gradient-to-br from-primary/5 to-primary/10 px-5 py-4">
          <Donut ratio={cell ? cell.used / cell.quota : 0} preview={cell ? after / cell.quota : undefined} size={104} stroke={11}>
            <span className="font-display text-26 font-semibold tabular-nums">{cell ? Math.max(0, cell.remaining) : "—"}</span>
            <span className="mt-1 text-11 text-mut">ที่ว่าง</span>
          </Donut>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-display text-19 font-semibold">{thaiLeaveDate(date)}</span>
            <span className="truncate text-13 text-base-content/80">
              {target.fleet} · {cell?.plantName ?? cell?.plant ?? "—"}
            </span>
            <span className="text-12 text-mut">
              แพล้นท์ลาแล้ว {cell?.used ?? 0}/{cell?.quota ?? 0} · ทั้งลูกค้า {dayUsed}/{limit}
            </span>
          </div>
        </div>

        {/* แถบสัปดาห์ */}
        <div>
          <div className="mb-2 flex items-center justify-between text-12-5 text-mut">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4" aria-hidden />
              วันลา
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {week.map((w) => {
              const on = w.iso === date;
              return (
                <button
                  key={w.iso}
                  type="button"
                  disabled={!w.inMonth}
                  aria-pressed={on}
                  onClick={() => setDate(w.iso)}
                  className={`flex flex-col items-center gap-1 rounded-2xl border py-2 transition disabled:opacity-30 ${
                    on ? "border-primary bg-gradient-to-br from-primary/75 to-primary text-primary-content shadow-md shadow-primary/30" : "border-line bg-base-100 enabled:hover:border-primary"
                  }`}
                >
                  <span className="text-11 opacity-80">{w.dow}</span>
                  <Donut ratio={w.ratio} size={36} stroke={4} invert={on}>
                    <span className="text-12 font-semibold">{w.n}</span>
                  </Donut>
                </button>
              );
            })}
          </div>
        </div>

        {/* แพล้นท์ */}
        <div>
          <div className="mb-2 text-12-5 text-mut">แพล้นท์ ({plants.length})</div>
          <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
            {plants.map((p) => {
              const on = p.plant === plant;
              const r = p.quota ? p.used / p.quota : 0;
              const [c1, c2] = TONE_STOPS[r >= 1 ? "full" : r >= 0.8 ? "near" : "ok"];
              return (
                <button
                  key={p.plant}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPlant(p.plant)}
                  className={`rounded-xl border px-3 pt-2.5 pb-2 text-left transition ${
                    on ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-line bg-base-100 hover:border-primary/60"
                  }`}
                >
                  <span className="block truncate text-13 font-semibold" title={p.plant}>
                    {p.plantName ?? p.plant}
                  </span>
                  <span className="mt-1.5 mb-1 block h-1.5 overflow-hidden rounded-full bg-base-200">
                    <span className="block h-full rounded-full" style={{ width: `${Math.min(1, r) * 100}%`, backgroundImage: `linear-gradient(90deg, ${c1}, ${c2})` }} />
                  </span>
                  <span className={`text-11-5 ${p.remaining <= 0 ? "text-error" : "text-mut"}`}>
                    {p.remaining <= 0 ? "เต็มแล้ว" : `ว่าง ${p.remaining} ที่`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ประเภทการลา */}
        <div>
          <div role="radiogroup" aria-label="ประเภทการลา" className="grid grid-cols-2 gap-1.5 rounded-2xl bg-base-200 p-1.5">
            {(
              [
                ["default", "ลาล่วงหน้า", <CalendarDays key="i" className="size-4" />],
                ["emergency", "ลาฉุกเฉิน", <Zap key="i" className="size-4" />],
              ] as const
            ).map(([k, label, icon]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={type === k}
                onClick={() => setType(k)}
                className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl text-13-5 transition ${
                  type === k ? `bg-base-100 font-semibold shadow-sm ${k === "emergency" ? "text-accent" : "text-primary"}` : "text-mut"
                }`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
          {(plantFull || fleetFull) && !emergency ? (
            <p className="mt-2 inline-flex items-center gap-1.5 text-12 text-accent">
              <TriangleAlert className="size-3.5" aria-hidden />
              โควต้าวันนี้เต็มแล้ว — ฝ่ายยานยนต์จองเกินโควต้าได้
            </p>
          ) : emergency ? (
            <p className="mt-2 text-12 text-accent">ลาฉุกเฉินไม่ตรวจโควต้า — บันทึกได้แม้วันนั้นเต็มแล้ว</p>
          ) : null}
        </div>

        {/* พจส. */}
        <div>
          <label htmlFor="leave-driver" className="mb-2 block text-12-5 text-mut">
            รหัส พจส.
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mut" aria-hidden />
            <input
              id="leave-driver"
              inputMode="numeric"
              autoComplete="off"
              value={driverId}
              onChange={(e) => setDriverId(e.target.value.replace(/\D/g, ""))}
              placeholder="เช่น 133515"
              className="field-ring h-12 w-full rounded-xl border border-line bg-base-100 pr-10 pl-10 text-15 tabular-nums"
            />
            {looking ? <Loader2 className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-mut" /> : null}
          </div>
          {driver ? (
            <div className="mt-2.5 flex items-center gap-3 rounded-2xl border border-line px-3.5 py-3">
              <span className="grid size-10 flex-none place-items-center rounded-full bg-gradient-to-br from-primary/60 to-primary font-semibold text-primary-content">
                {driver.name.charAt(0)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-14 font-semibold">
                  {driver.name} <span className="text-12 font-normal text-mut">· {driver.driverId}</span>
                </span>
                <span className="block truncate text-12 text-mut">
                  {driver.fleet ?? "—"} · {driver.plantName ?? driver.plant ?? "—"}
                </span>
              </span>
              <span className="flex-none text-right">
                <span className="block text-11 text-mut">ลาเดือนนี้</span>
                <span className="mt-1 flex justify-end gap-0.5" aria-label={`ลาแล้ว ${monthCount} จาก ${monthLimit} วัน`}>
                  {Array.from({ length: Math.max(monthLimit, 1) }, (_, i) => (
                    <span key={i} className={`h-1.5 w-3.5 rounded-full ${i < monthCount ? "bg-primary" : "bg-base-300"}`} />
                  ))}
                </span>
              </span>
            </div>
          ) : driver === null ? (
            <p className="mt-2 text-12 text-alert">ไม่พบรหัส พจส. นี้ในระบบ</p>
          ) : null}
          {alreadyThatDay ? <p className="mt-2 text-12 text-alert">พจส. คนนี้มีรายการลาวันนี้แล้ว</p> : null}
          {wrongFleet ? (
            <p className="mt-2 text-12 text-accent">พจส. คนนี้อยู่ลูกค้า {driver?.fleet} — ตรวจสอบก่อนจอง</p>
          ) : driver && driver.plant && plant !== NO_PLANT && driver.plant !== plant ? (
            <p className="mt-2 text-12 text-mut">แพล้นท์ประจำของ พจส. ไม่ตรงกับที่เลือก</p>
          ) : null}
          {driver && monthCount >= monthLimit ? (
            <p className="mt-2 inline-flex items-center gap-1 text-12 text-accent">
              <TriangleAlert className="size-3.5" aria-hidden />
              ลาครบ {monthLimit} วันของเดือนนี้แล้ว
            </p>
          ) : null}
        </div>

        <TextareaField id="leave-remark" label="หมายเหตุ" optional rows={2} value={remark} onChange={setRemark} placeholder="ระบุหมายเหตุ (ถ้ามี)" />

        {driver && cell && !alreadyThatDay ? (
          <p className="inline-flex items-center gap-1.5 text-12 text-mut">
            <Check className="size-3.5 text-primary" aria-hidden />
            ฝ่ายยานยนต์จองให้ = อนุมัติทันที
          </p>
        ) : null}
      </div>
    </Drawer>
  );
}
