"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { toastError, toastSuccess } from "@/lib/swal";
import { LEAVE_GROUPS, LEAVE_SITES, scheduleIsOpen, type LeaveSchedule, type LeaveSettings, type LeaveSite } from "@/lib/driver-leave/types";

import { Drawer, DrawerSection } from "../../rentals/_components/shared";
import { saveScheduleAction } from "../actions";
import { DateTimeField, thaiDateTime } from "./datetime-field";

/**
 * ตั้งค่า — ช่วงเปิดรับจอง (แอป พจส.) + เปิด/ปิดรายลูกค้า แยกตามสาขา
 * · โควต้าเดือนตั้งที่หน้าปฏิทินของลูกค้านั้น (ตัดออกจากที่นี่ 3 ธ.ค. 2569 · Bew)
 * · ลูกค้าที่ปิด = แอป พจส. ของลูกค้านั้นล็อกแม้อยู่ในช่วงเวลาหรือเปิดค้างไว้ (ncacdb `closed_fleets`)
 */
export function SettingsDrawer({
  settings,
  fleetsBySite,
  onClose,
  onSaved,
}: {
  settings: LeaveSettings;
  fleetsBySite: Record<LeaveSite, string[]>;
  onClose: () => void;
  onSaved: (next: LeaveSettings) => void;
}) {
  const [sched, setSched] = useState<LeaveSchedule>(settings.schedule);
  const [saving, start] = useTransition();

  const closed = new Set(sched.closedFleets);
  const toggleFleet = (fleet: string, open: boolean) =>
    setSched((s) => ({
      ...s,
      closedFleets: open ? s.closedFleets.filter((f) => f !== fleet) : [...s.closedFleets, fleet].sort(),
    }));

  // สาขาที่ผู้ใช้ไม่เห็นมาเป็นรายการว่าง (page.tsx) → ไม่ต้องโชว์
  const groups = LEAVE_GROUPS.map((g) => ({
    ...g,
    fleets: LEAVE_SITES.filter((s) => s.group === g.key).flatMap((s) => fleetsBySite[s.key]),
  })).filter((g) => g.fleets.length);

  const save = () =>
    start(async () => {
      const res = await saveScheduleAction(sched);
      if (!res.ok) {
        void toastError("บันทึกไม่สำเร็จ", res.error);
        return;
      }
      toastSuccess("บันทึกการเปิดรับจองแล้ว", "แอป พจส. เห็นสถานะใหม่ทันที");
      onSaved({ ...settings, schedule: sched });
    });

  const open = scheduleIsOpen(sched);

  return (
    <Drawer eyebrow="จองวันลา พจส." title="ตั้งค่า" onClose={onClose}>
      <DrawerSection title="ช่วงเปิดรับจอง (แอป พจส.)">
        <div className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-13 font-medium ${open ? "bg-primary/10 text-primary" : "bg-base-200 text-mut"}`}>
          <span className={`size-2 rounded-full ${open ? "bg-primary" : "bg-mut"}`} />
          {sched.override
            ? "เปิดค้างไว้"
            : open
              ? `เปิดอยู่ · ปิด ${thaiDateTime(sched.end)}`
              : sched.start
                ? `ปิดอยู่ · ช่วง ${thaiDateTime(sched.start)} – ${thaiDateTime(sched.end)}`
                : "ปิดอยู่"}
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
          <DateTimeField label="เริ่ม" value={sched.start} onChange={(v) => setSched((s) => ({ ...s, start: v }))} disabled={sched.override} />
          <DateTimeField
            label="ปิด"
            value={sched.end}
            onChange={(v) => setSched((s) => ({ ...s, end: v }))}
            disabled={sched.override}
            defaultTime="17:00"
          />
        </div>
      </DrawerSection>

      {groups.map((g) => (
        <DrawerSection key={g.key} title={`เปิดรับจองรายลูกค้า · ${g.label}`}>
          {g.fleets.length ? (
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
              {g.fleets.map((f) => {
                const on = !closed.has(f);
                return (
                  <li key={f}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                      <span className="flex-1 text-13-5 font-medium">{f}</span>
                      <span className={`text-12 ${on ? "text-primary" : "text-mut"}`}>{on ? "เปิด" : "ปิด"}</span>
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label={`เปิดรับจอง ${f}`}
                        className="toggle toggle-primary toggle-sm"
                        checked={on}
                        onChange={(e) => toggleFleet(f, e.target.checked)}
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-12-5 text-mut">ยังไม่มีลูกค้า</p>
          )}
        </DrawerSection>
      ))}

      <p className="px-1 text-12 text-mut">ลูกค้าที่ปิด = แอป พจส. ของลูกค้านั้นจองไม่ได้ แม้อยู่ในช่วงเวลาหรือเปิดค้างไว้</p>

      <div className="flex justify-end">
        <button type="button" onClick={save} disabled={saving} className="btn-pri inline-flex items-center gap-1.5 px-5 py-2.5 text-13">
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          บันทึก
        </button>
      </div>
    </Drawer>
  );
}
