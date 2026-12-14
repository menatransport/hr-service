"use client";

import { useState, useTransition } from "react";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarRange,
  Factory,
  Loader2,
  Minus,
  Percent,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";

import { toastError, toastSuccess } from "@/lib/swal";
import { THAI_MONTHS, driverMonthlyLimit, type MonthlyQuota } from "@/lib/driver-leave/types";

import { saveQuotaAction } from "../actions";

/** โควต้ารวมต่อวัน — สูตรเดียวกับ ncacdb `calculate_daily_quota` */
export const dailyQuotaOf = (drivers: number, pct: number) => Math.max(1, Math.floor((drivers * pct) / 100));

/**
 * ฟอร์มโควต้าเดือน — สร้างใหม่ (ยังไม่มีของเดือนนี้) หรือแก้ (มีแล้ว → ncacdb เก็บเป็นเวอร์ชันใหม่)
 * · ใช้ทั้งในหน้าปฏิทินตอนยังไม่มีโควต้า และในลิ้นชักตั้งค่า (`compact` = ขนาดเล็ก ไม่มีกรอบการ์ด)
 */
export function QuotaForm({
  fleet,
  year,
  month,
  quota,
  onDone,
  compact = false,
  defaultDrivers,
  noPlant = defaultDrivers !== undefined,
}: {
  fleet: string;
  year: number;
  month: number;
  quota: MonthlyQuota | null;
  onDone: () => void;
  compact?: boolean;
  defaultDrivers?: number;
  /** สระบุรี/บางปะกง — ไม่แยกแพล้นท์ ใช้แค่โควต้ารวมต่อวัน */
  noPlant?: boolean;
}) {
  const [drivers, setDrivers] = useState(quota ? String(quota.totalDriver) : defaultDrivers ? String(defaultDrivers) : "");
  const [pct, setPct] = useState(quota ? Math.round(quota.percentage * 100) : 3);
  const [busy, start] = useTransition();
  const n = Number(drivers);
  const valid = Number.isInteger(n) && n > 0;
  const daily = valid ? dailyQuotaOf(n, pct) : 0;
  const changed = !quota || n !== quota.totalDriver || pct !== Math.round(quota.percentage * 100);
  const big = !compact;

  const save = () =>
    start(async () => {
      const res = await saveQuotaAction({ fleet, year, month, totalDriver: n, percentage: pct / 100, exists: !!quota });
      if (!res.ok) {
        void toastError("บันทึกโควต้าไม่สำเร็จ", res.error);
        return;
      }
      toastSuccess(quota ? "แก้โควต้าแล้ว" : "สร้างโควต้าเดือนแล้ว", `${fleet} · ${THAI_MONTHS[month - 1]} ${year + 543}`);
      onDone();
    });

  const stepBtn =
    "grid aspect-square h-full place-items-center rounded-xl bg-base-100 text-mut shadow-sm transition hover:text-primary active:scale-90 disabled:opacity-40";

  return (
    <div
      className={`flex flex-col ${
        big ? "gap-5 rounded-3xl border border-line bg-base-100 p-5 shadow-[0_24px_48px_-32px_rgb(15_118_110/0.45)] sm:p-7" : "gap-4"
      }`}
    >
      {big ? (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-4">
          <span className="font-display text-18 font-semibold">{fleet}</span>
          <span className="text-13 text-mut">
            {THAI_MONTHS[month - 1]} {year + 543}
          </span>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="inline-flex items-center gap-1.5 text-12-5 font-medium text-mut">
            <Users className="size-3.5 text-primary" /> จำนวน พจส. ทั้งหมด
          </span>
          <span
            className={`field-ring flex items-center gap-2 rounded-2xl border border-line bg-base-100 px-4 transition-colors focus-within:border-primary ${big ? "h-14" : "h-11"}`}
          >
            <input
              inputMode="numeric"
              value={drivers}
              onChange={(e) => setDrivers(e.target.value.replace(/\D/g, ""))}
              placeholder="เช่น 120"
              className={`w-full min-w-0 bg-transparent font-display font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-mut/60 ${big ? "text-22" : "text-15"}`}
            />
            <span className="shrink-0 text-13 text-mut">คน</span>
          </span>
        </label>

        <div className="flex flex-col gap-2">
          <span className="inline-flex items-center gap-1.5 text-12-5 font-medium text-mut">
            <Percent className="size-3.5 text-primary" /> % ลาต่อวัน
          </span>
          <span className={`inline-flex items-center gap-1 rounded-2xl border border-line bg-base-200/60 p-1 ${big ? "h-14" : "h-11"}`}>
            <button type="button" aria-label="ลด %" disabled={pct <= 1} onClick={() => setPct((p) => Math.max(1, p - 1))} className={stepBtn}>
              <Minus className="size-4" />
            </button>
            <span className="flex flex-1 flex-col items-center leading-none">
              <span key={pct} className={`animate-pop-in font-display font-semibold tabular-nums ${big ? "text-22" : "text-15"}`}>
                {pct}%
              </span>
              {pct === 3 ? <span className="mt-1 text-11 text-mut">ค่าเริ่มต้น</span> : null}
            </span>
            <button type="button" aria-label="เพิ่ม %" disabled={pct >= 10} onClick={() => setPct((p) => Math.min(10, p + 1))} className={stepBtn}>
              <Plus className="size-4" />
            </button>
          </span>
          {/* แถบ 1–10% กดเลือกตรง ๆ ได้ */}
          <span className="flex gap-1" role="group" aria-label="เลือก % ลาต่อวัน">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
              <button
                key={v}
                type="button"
                aria-label={`${v}%`}
                title={`${v}%`}
                onClick={() => setPct(v)}
                className={`h-1.5 flex-1 rounded-full transition-all duration-300 hover:scale-y-150 ${v <= pct ? "bg-primary" : "bg-line"}`}
              />
            ))}
          </span>
        </div>
      </div>

      <div className={`grid grid-cols-2 gap-2 ${big ? "sm:grid-cols-3 sm:gap-3" : ""}`}>
        <div className={`relative col-span-2 flex items-center justify-between gap-4 overflow-hidden rounded-2xl bg-gradient-to-br from-primary to-primary/80 px-5 py-4 text-primary-content ${big ? "sm:col-span-1 sm:flex-col sm:items-start sm:justify-start sm:gap-1" : ""}`}>
          <CalendarCheck2 className="absolute -right-3 -bottom-3 size-20 opacity-15" aria-hidden />
          <span className="text-12-5 opacity-85">โควต้า/วัน</span>
          <span className="flex items-baseline gap-1">
            <b key={daily} className="animate-pop-in font-display text-32 leading-none tabular-nums">
              {daily || "—"}
            </b>
            <span className="text-13 opacity-85">คน</span>
          </span>
        </div>
        <Stat icon={CalendarRange} label="ลาสูงสุด" value={driverMonthlyLimit(year, month)} unit="วัน/คน" />
        {noPlant ? null : <Stat icon={Factory} label="แพล้นท์ละ" value={1} unit="คน/วัน" />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-12-5 text-mut tabular-nums">
          {valid ? `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} คน × ${pct}% = ${daily} คน/วัน` : "กรอกจำนวน พจส. เพื่อคำนวณโควต้า"}
        </span>
        <button
          type="button"
          disabled={!valid || !changed || busy}
          onClick={save}
          className={`btn-pri group ml-auto inline-flex shrink-0 items-center gap-2 font-semibold ${big ? "px-6 py-3 text-14" : "px-5 py-2.5 text-13"}`}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Sparkles className="size-4 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-12" />
          )}
          {quota ? "บันทึกโควต้า" : "สร้างโควต้าเดือนนี้"}
          {quota || busy ? null : <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />}
        </button>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, unit }: { icon: typeof Users; label: string; value: number; unit: string }) {
  return (
    <div className="group flex flex-col items-start gap-1 rounded-2xl border border-line bg-base-200/40 px-4 py-3 transition hover:border-primary/40 hover:bg-primary/5 sm:py-4">
      <span className="mb-1 grid size-8 place-items-center rounded-xl bg-primary/10 text-primary transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
        <Icon className="size-4" />
      </span>
      <span className="text-12-5 text-mut">{label}</span>
      <span className="flex items-baseline gap-1">
        <b className="font-display text-20 leading-none tabular-nums">{value}</b>
        <span className="text-12 text-mut">{unit}</span>
      </span>
    </div>
  );
}

/** หน้าปฏิทินของลูกค้าที่ยังไม่มีโควต้าเดือนนี้ — แทน “emty-form” ของเว็บเดิม */
export function QuotaSetup({
  fleet,
  year,
  month,
  defaultDrivers,
  onDone,
}: {
  fleet: string;
  year: number;
  month: number;
  /** มีค่า = ลูกค้าสระบุรี+บางปะกง (ไม่แยกแพล้นท์) · จำนวน พจส. จาก masterdrivers */
  defaultDrivers?: number;
  onDone: () => void;
}) {
  const noPlant = defaultDrivers !== undefined;
  return (
    <div className="mx-auto flex w-full max-w-2xl animate-card-in flex-col items-center gap-6 py-10 sm:py-14">
      <div className="flex flex-col items-center gap-2 text-center">
        <h2 className="font-display text-26 font-semibold">ยังไม่มีโควต้าเดือนนี้</h2>
        <p className="max-w-md text-14 text-mut">
          {noPlant
            ? `สร้างโควต้าก่อน พจส. จึงจะจองวันลาได้ — ลูกค้านี้ไม่แยกแพล้นท์ ใช้โควต้ารวมต่อวันอย่างเดียว · มี พจส. ${defaultDrivers} คน`
            : "สร้างโควต้าก่อน พจส. จึงจะจองวันลาได้ — ระบบสร้างโควต้าแพล้นท์ละ 1 คนต่อวันให้ทุกแพล้นท์ของลูกค้า"}
        </p>
      </div>

      <div className="w-full animate-lift-in [animation-delay:120ms]">
        <QuotaForm fleet={fleet} year={year} month={month} quota={null} defaultDrivers={defaultDrivers} onDone={onDone} />
      </div>
    </div>
  );
}
