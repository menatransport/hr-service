"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { toastError, toastSuccess } from "@/lib/swal";
import { THAI_MONTHS, scheduleIsOpen, type LeaveSchedule, type LeaveSettings, type MonthlyQuota } from "@/lib/driver-leave/types";

import { Drawer, DrawerSection } from "../../rentals/_components/shared";
import { saveScheduleAction } from "../actions";
import { QuotaForm } from "./quota-setup";

/**
 * ตั้งค่า — แทนปุ่มฟันเฟืองของเว็บเดิม: โควต้าเดือน (ลูกค้าที่เปิดอยู่) · ช่วงเปิดรับจอง
 * (ไม่มีตั้งลูกค้า→สาขา: ลูกค้าทุกเจ้าใน ncacdb เป็นของลาดกระบัง · สระบุรี+บางปะกง ไม่มีแพล้นท์)
 */
export function SettingsDrawer({
  settings,
  fleet,
  year,
  month,
  quota,
  noPlant,
  onClose,
  onSaved,
}: {
  settings: LeaveSettings;
  fleet: string | null;
  year: number;
  month: number;
  quota: MonthlyQuota | null;
  noPlant: boolean;
  onClose: () => void;
  onSaved: (next: { settings?: LeaveSettings }) => void;
}) {
  const [sched, setSched] = useState<LeaveSchedule>(settings.schedule);
  const [savingSched, startSched] = useTransition();

  const saveSched = () =>
    startSched(async () => {
      const res = await saveScheduleAction(sched);
      if (!res.ok) {
        void toastError("บันทึกไม่สำเร็จ", res.error);
        return;
      }
      toastSuccess("บันทึกช่วงเปิดรับจองแล้ว", "แอป พจส. เห็นสถานะใหม่ทันที");
      onSaved({ settings: { ...settings, schedule: sched } });
    });

  const open = scheduleIsOpen(sched);
  const dt = (v: string) => (v ? new Date(`${v}:00+07:00`).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "—");

  return (
    <Drawer eyebrow="จองวันลา พจส." title="ตั้งค่า" onClose={onClose}>
      {fleet ? (
        <DrawerSection title={`โควต้า ${fleet} · ${THAI_MONTHS[month - 1]} ${year + 543}`}>
          <QuotaForm key={`${fleet}-${year}-${month}-${quota?.version ?? 0}`} fleet={fleet} year={year} month={month} quota={quota} noPlant={noPlant} onDone={() => onSaved({})} compact />
          {quota ? (
            <p className="text-12 text-mut">
              เวอร์ชัน {quota.version} · โควต้าทั้งเดือน {quota.monthlyQuotaLimit} วัน
            </p>
          ) : null}
        </DrawerSection>
      ) : null}

      <DrawerSection title="ช่วงเปิดรับจอง (แอป พจส.)">
        <div className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-13 font-medium ${open ? "bg-primary/10 text-primary" : "bg-base-200 text-mut"}`}>
          <span className={`size-2 rounded-full ${open ? "bg-primary" : "bg-mut"}`} />
          {sched.override ? "เปิดค้างไว้" : open ? `เปิดอยู่ · ปิด ${dt(sched.end)}` : sched.start ? `ปิดอยู่ · ช่วง ${dt(sched.start)} – ${dt(sched.end)}` : "ปิดอยู่"}
        </div>
        <label className="flex cursor-pointer items-center gap-3">
          <span className="flex-1">
            <span className="block text-13-5 font-medium">เปิดค้างไว้</span>
            <span className="block text-12 text-mut">ไม่สนช่วงเวลาด้านล่าง</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="toggle toggle-primary"
            checked={sched.override}
            onChange={(e) => setSched((s) => ({ ...s, override: e.target.checked }))}
          />
        </label>
        <div className={`grid grid-cols-2 gap-3 transition ${sched.override ? "opacity-40" : ""}`}>
          <label className="flex flex-col gap-1.5">
            <span className="text-12-5 text-mut">เริ่ม</span>
            <input
              type="datetime-local"
              step={1800}
              value={sched.start}
              onChange={(e) => setSched((s) => ({ ...s, start: e.target.value.slice(0, 16) }))}
              className="field-ring h-11 rounded-xl border border-line bg-base-100 px-3 text-13"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-12-5 text-mut">ปิด</span>
            <input
              type="datetime-local"
              step={1800}
              value={sched.end}
              onChange={(e) => setSched((s) => ({ ...s, end: e.target.value.slice(0, 16) }))}
              className="field-ring h-11 rounded-xl border border-line bg-base-100 px-3 text-13"
            />
          </label>
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={saveSched} disabled={savingSched} className="btn-pri inline-flex items-center gap-1.5 px-5 py-2.5 text-13">
            {savingSched ? <Loader2 className="size-4 animate-spin" /> : null}
            บันทึกช่วงเวลา
          </button>
        </div>
      </DrawerSection>

    </Drawer>
  );
}
