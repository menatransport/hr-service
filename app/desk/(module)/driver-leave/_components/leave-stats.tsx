"use client";

import { StatCard } from "@/components/ui/stat-card";
import type { LeaveBooking } from "@/lib/driver-leave/types";

import type { Filter } from "./requests-table";

/**
 * แถบตัวเลขเหนือปฏิทิน/คำขอลา (3 ธ.ค. 2569 · Bew) — คิดจาก `bookings` ที่ส่งมา ไม่ยิง API เพิ่ม
 * ปฏิทิน = เฉพาะลูกค้าที่เลือก · คำขอลา = ทุกลูกค้าของสาขา (ตัดสินใจที่ `LeaveView`)
 * · กดการ์ด → ไปแท็บคำขอลา กรองสถานะนั้น (+ ลูกค้าเดียวกัน ถ้ากดจากปฏิทิน)
 */
export function LeaveStats({ bookings, scope, onPick }: { bookings: LeaveBooking[]; scope: string; onPick: (f: Filter) => void }) {
  const n = (s: LeaveBooking["status"]) => bookings.filter((b) => b.status === s).length;
  return (
    <div className="grid grid-cols-2 gap-3 py-4 lg:grid-cols-4">
      <StatCard label="Total คำขอ" value={bookings.length} hint={scope} onClick={() => onPick("all")} />
      <StatCard label="Pending" value={n("pending")} tone="sla" hint="รออนุมัติ" onClick={() => onPick("pending")} />
      <StatCard label="Approved" value={n("approve")} tone="primary" hint="อนุมัติแล้ว" onClick={() => onPick("approve")} />
      <StatCard label="Rejected" value={n("reject")} hint="ไม่อนุมัติ" onClick={() => onPick("reject")} />
    </div>
  );
}
