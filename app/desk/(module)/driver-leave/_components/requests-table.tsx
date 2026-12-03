"use client";

import { useMemo, useState, useTransition } from "react";
import { Check, CheckCheck, Download, Loader2, X, Zap } from "lucide-react";

import { ColumnMenu, type ColumnFilterOption, type SortDir } from "@/components/ui/column-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchField } from "@/components/ui/field";
import { TablePager, usePaged } from "@/components/ui/table-pager";
import { toastError } from "@/lib/swal";
import {
  siteLabel,
  STATUS_LABEL,
  THAI_DOW_SHORT,
  THAI_MONTHS_SHORT,
  parseNcacTime,
  thaiLeaveDate,
  type LeaveBooking,
  type LeaveSite,
  type LeaveStatus,
} from "@/lib/driver-leave/types";

import { exportYearAction } from "../actions";
import { STATUS_CHIP } from "./day-panel";
import type { Decision } from "./decision-dialog";

export type Filter = "pending" | "approve" | "reject" | "all";
type SortKey = "date" | "driver" | "created";

const TABS: [Filter, string][] = [
  ["pending", "รออนุมัติ"],
  ["approve", "อนุมัติแล้ว"],
  ["reject", "ไม่อนุมัติ"],
  ["all", "ทั้งหมด"],
];

const TYPE_LABEL: Record<string, string> = { default: "ปกติ", emergency: "ฉุกเฉิน" };
const typeOf = (b: LeaveBooking) => (b.leaveType === "emergency" ? "emergency" : "default");
const plantOf = (b: LeaveBooking) => b.plantName ?? b.plant;

/** ตัวเลือกกรองพร้อมจำนวนแถว เรียง ก → ฮ */
function optionsOf(rows: LeaveBooking[], key: (b: LeaveBooking) => string, label: (v: string) => string = (v) => v): ColumnFilterOption[] {
  const counts = new Map<string, number>();
  for (const b of rows) counts.set(key(b), (counts.get(key(b)) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, label: label(value), count }))
    .sort((a, b) => a.label.localeCompare(b.label, "th"));
}

/** สีประจำวันแบบไทย (อา → ส) — แถบบางบนหัวป้ายวันลา ช่วยกวาดตาหาวันเดียวกันในตาราง */
const DAY_COLOR = ["#e11d48", "#eab308", "#ec4899", "#16a34a", "#f97316", "#0ea5e9", "#8b5cf6"];

function todayIso(): string {
  const n = new Date(Date.now() + 7 * 3600_000);
  return n.toISOString().slice(0, 10);
}

/** ป้ายวันลาแบบปฏิทินฉีก: หัวสีประจำวัน · วัน · เลขวันใหญ่ · ข้าง ๆ เป็นเดือน/ปี + ระยะจากวันนี้ */
function LeaveDateBadge({ iso, today }: { iso: string; today: string }) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return <span>{iso}</span>;
  const dow = new Date(y, m - 1, d).getDay();
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const isToday = diff === 0;
  const rel = isToday ? "วันนี้" : diff === 1 ? "พรุ่งนี้" : diff > 0 ? `อีก ${diff} วัน` : `ผ่านมา ${-diff} วัน`;
  return (
    <span className={`inline-flex items-center gap-2.5 ${diff < 0 ? "opacity-60" : ""}`} title={thaiLeaveDate(iso)}>
      <span
        className={`flex w-10 flex-none flex-col overflow-hidden rounded-lg border text-center shadow-xs ${
          isToday ? "border-primary bg-primary text-primary-content" : "border-line bg-base-100"
        }`}
      >
        <span className="h-1" style={{ background: DAY_COLOR[dow] }} />
        <span className={`pt-0.5 text-10 leading-tight ${isToday ? "text-primary-content/80" : "text-mut"}`}>{THAI_DOW_SHORT[dow].replace(".", "")}</span>
        <span className="pb-1 font-display text-15 leading-none font-semibold tabular-nums">{d}</span>
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-12-5 font-medium">
          {THAI_MONTHS_SHORT[m - 1]} {String((y + 543) % 100).padStart(2, "0")}
        </span>
        <span className={`text-11 ${isToday ? "font-semibold text-primary" : diff > 0 && diff <= 3 ? "text-[#b45309]" : "text-mut"}`}>{rel}</span>
      </span>
    </span>
  );
}

/**
 * แท็บคำขอลา — datatable ของทุกลูกค้าในสาขา เดือนนี้ (ออกแบบใหม่ 3 ธ.ค. 2569 · Bew)
 *
 * - หัวคอลัมน์ = `ColumnMenu` (เรียง + กรอง) แบบเดียวกับทะเบียน พจส. · หัวปักหมุด คอลัมน์จัดการปักขวา
 * - ติ๊กเลือกแถวรออนุมัติ → อนุมัติ/ไม่อนุมัติทีเดียว · ไม่ติ๊ก = ปุ่มอนุมัติทั้งหมดที่แสดงอยู่ (เหมือนเดิม)
 * - “ลาเดือนนี้” นับจากคำขอ pending + approve ของคนนั้นในเดือนที่เปิดอยู่ (กติกาเดียวกับ ncacdb)
 * - เรียงปกติ: รออนุมัติขึ้นก่อน แล้วตามวันลา (เหมือนเว็บเดิม)
 */
export function RequestsTable({
  bookings,
  fleets,
  site,
  year,
  busy,
  onDecide,
  initialFilter = "pending",
  initialFleets = [],
}: {
  bookings: LeaveBooking[];
  fleets: string[];
  site: LeaveSite;
  year: number;
  busy: boolean;
  onDecide: (d: Decision) => void;
  /** มาจากการกดการ์ดตัวเลข — `LeaveView` เปลี่ยน `key` ให้ตารางเริ่มใหม่ด้วยค่านี้ */
  initialFilter?: Filter;
  initialFleets?: string[];
}) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [fleetSel, setFleetSel] = useState<string[]>(initialFleets);
  const [plantSel, setPlantSel] = useState<string[]>([]);
  const [typeSel, setTypeSel] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [exporting, startExport] = useTransition();
  const today = todayIso();

  const leaveDays = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of bookings) if (b.status === "pending" || b.status === "approve") m.set(b.driverId, (m.get(b.driverId) ?? 0) + 1);
    return m;
  }, [bookings]);

  /** ผ่านตัวกรองคอลัมน์ + คำค้นแล้ว (ยังไม่แยกสถานะ) — ใช้นับตัวเลขบนแท็บ */
  const base = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return bookings.filter(
      (b) =>
        (!fleetSel.length || fleetSel.includes(b.fleet)) &&
        (!plantSel.length || plantSel.includes(plantOf(b))) &&
        (!typeSel.length || typeSel.includes(typeOf(b))) &&
        (!needle ||
          b.driverId.includes(needle) ||
          (b.driverName ?? "").toLowerCase().includes(needle) ||
          plantOf(b).toLowerCase().includes(needle) ||
          (b.remark ?? "").toLowerCase().includes(needle)),
    );
  }, [bookings, fleetSel, plantSel, typeSel, q]);

  const count = (f: Filter) => (f === "all" ? base.length : base.filter((b) => b.status === f).length);

  const rows = useMemo(() => {
    const list = base.filter((b) => filter === "all" || b.status === filter);
    const sign = sort?.dir === "desc" ? -1 : 1;
    return list.sort((a, b) => {
      if (sort?.key === "driver") return sign * (a.driverName ?? a.driverId).localeCompare(b.driverName ?? b.driverId, "th");
      if (sort?.key === "created") return sign * (parseNcacTime(a.createdAt)?.getTime() ?? 0) - sign * (parseNcacTime(b.createdAt)?.getTime() ?? 0);
      if (sort?.key === "date") return sign * a.leaveDate.localeCompare(b.leaveDate) || a.driverId.localeCompare(b.driverId);
      return (
        Number(b.status === "pending") - Number(a.status === "pending") ||
        a.leaveDate.localeCompare(b.leaveDate) ||
        a.driverId.localeCompare(b.driverId)
      );
    });
  }, [base, filter, sort]);

  const [paged, scrollRef] = usePaged(rows, [filter, fleetSel, plantSel, typeSel, q, sort?.key, sort?.dir].join("|"));

  const pendingIds = rows.filter((b) => b.status === "pending").map((b) => b.bookingId);
  // แถวที่ติ๊กไว้แต่ถูกตัดสินแล้ว/หลุดตัวกรอง ไม่นับ
  const selected = pendingIds.filter((id) => picked.has(id));
  const pagePending = paged.pageRows.filter((b) => b.status === "pending").map((b) => b.bookingId);
  const pageAllPicked = pagePending.length > 0 && pagePending.every((id) => picked.has(id));

  const togglePick = (id: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const togglePage = () =>
    setPicked((s) => {
      const n = new Set(s);
      for (const id of pagePending) {
        if (pageAllPicked) n.delete(id);
        else n.add(id);
      }
      return n;
    });

  const summary = (b: LeaveBooking) => `${b.driverId} ${b.driverName ?? ""} · ${b.fleet} ${plantOf(b)} · ${thaiLeaveDate(b.leaveDate)}`;
  // ไม่ล้างการติ๊กตรงนี้ — กดยกเลิกในกล่องยืนยันแล้วยังต้องเลือกค้างไว้ · ตัดสินแล้วหลุดจาก `selected` เอง
  const decideMany = (action: "approve" | "reject") =>
    onDecide({ ids: selected, action, summary: `คำขอที่เลือก ${selected.length} รายการ` });

  const sortOf = (key: SortKey, asc: string, desc: string) => ({
    dir: sort?.key === key ? sort.dir : null,
    ascLabel: asc,
    descLabel: desc,
    onSort: (dir: SortDir | null) => setSort(dir ? { key, dir } : null),
  });

  const filtered = fleetSel.length + plantSel.length + typeSel.length > 0 || q !== "";
  const clearAll = () => {
    setFleetSel([]);
    setPlantSel([]);
    setTypeSel([]);
    setQ("");
  };

  const exportExcel = () =>
    startExport(async () => {
      const label = siteLabel(site);
      const only = fleetSel.length === 1 ? fleetSel[0] : "";
      const res = await exportYearAction(fleetSel.length ? fleetSel : fleets, year, only || label);
      if (!res.ok) {
        void toastError("ส่งออกไม่สำเร็จ", res.error);
        return;
      }
      const bytes = Uint8Array.from(atob(res.data.base64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: res.data.name });
      a.click();
      URL.revokeObjectURL(url);
    });

  const th = "sticky top-0 z-10 border-b border-line-strong bg-base-200 px-3 py-0 text-left whitespace-nowrap";

  return (
    <div className="flex flex-col">
      {/* แท็บสถานะ + เครื่องมือ */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line">
        <div role="tablist" aria-label="สถานะ" className="flex gap-6">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={filter === k}
              onClick={() => setFilter(k)}
              className={`-mb-px inline-flex h-12 items-center gap-1.5 border-b-2 text-13-5 transition ${
                filter === k ? "border-primary font-semibold text-primary" : "border-transparent text-mut hover:text-base-content"
              }`}
            >
              {label}
              <span className={`rounded-full px-1.5 text-11-5 tabular-nums ${filter === k ? "bg-primary/10" : "bg-base-200"}`}>{count(k)}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 py-2">
          <SearchField value={q} onChange={setQ} label="ค้นหาคำขอลา" placeholder="ชื่อ · รหัส · แพล้นท์ · หมายเหตุ" className="w-64" />
          <button type="button" onClick={exportExcel} disabled={exporting} className="btn-sec inline-flex h-10 items-center gap-1.5 px-3.5 text-13" title={`ส่งออกทั้งปี ${year + 543}`}>
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" aria-hidden />}
            Excel
          </button>
          {selected.length === 0 && pendingIds.length > 1 ? (
            <button
              type="button"
              onClick={() => onDecide({ ids: pendingIds, action: "approve", summary: `คำขอรออนุมัติที่แสดงอยู่ ${pendingIds.length} รายการ`, allowReject: true })}
              className="btn-pri inline-flex h-10 items-center gap-1.5 px-3.5 text-13"
            >
              <CheckCheck className="size-4" aria-hidden />
              อนุมัติทั้งหมด ({pendingIds.length})
            </button>
          ) : null}
        </div>
      </div>

      {/* แถบเมื่อมีการติ๊กเลือก */}
      {selected.length ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-primary/5 px-(--sheet-px) py-2" role="status">
          <span className="text-13 font-medium">
            เลือกไว้ <b className="tabular-nums text-primary">{selected.length}</b> รายการ
          </span>
          <button type="button" onClick={() => setPicked(new Set())} className="text-12 text-mut underline-offset-2 hover:underline">
            ล้าง
          </button>
          <span className="ml-auto inline-flex gap-1.5">
            <button
              type="button"
              onClick={() => decideMany("reject")}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#f2c4c4] bg-base-100 px-3 text-12-5 text-[#9f1239] hover:bg-[#fde8e8]"
            >
              <X className="size-3.5" aria-hidden />
              ไม่อนุมัติ
            </button>
            <button type="button" onClick={() => decideMany("approve")} className="btn-pri inline-flex h-9 items-center gap-1 px-3.5 text-12-5">
              <Check className="size-3.5" aria-hidden />
              อนุมัติที่เลือก
            </button>
          </span>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title={busy ? "กำลังโหลด…" : filter === "pending" && !filtered ? "ไม่มีคำขอรออนุมัติ" : "ไม่มีรายการ"}
          onClear={filtered ? clearAll : undefined}
        />
      ) : (
        <>
          <div ref={scrollRef} className="sheet-bleed max-h-[calc(100dvh-280px)] min-h-80 overflow-auto">
            <table className="w-full min-w-[1040px] border-separate border-spacing-0 text-13-5">
              <thead>
                <tr>
                  <th className={`${th} w-10 pl-(--sheet-px)`}>
                    <input
                      type="checkbox"
                      aria-label="เลือกคำขอรออนุมัติทั้งหน้า"
                      disabled={!pagePending.length}
                      checked={pageAllPicked}
                      onChange={togglePage}
                      className="size-4 accent-primary align-middle disabled:opacity-30"
                    />
                  </th>
                  <th className={`${th} w-36`} aria-sort={sort?.key === "date" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                    <ColumnMenu label="วันลา" sort={sortOf("date", "เก่า → ใหม่", "ใหม่ → เก่า")} />
                  </th>
                  <th className={th} aria-sort={sort?.key === "driver" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                    <ColumnMenu label="พจส." sort={sortOf("driver", "ก → ฮ", "ฮ → ก")} />
                  </th>
                  <th className={`${th} w-32`}>
                    <ColumnMenu label="ลูกค้า" filter={{ options: optionsOf(bookings, (b) => b.fleet), selected: fleetSel, onChange: setFleetSel }} />
                  </th>
                  <th className={`${th} w-44`}>
                    <ColumnMenu label="แพล้นท์" filter={{ options: optionsOf(bookings, plantOf), selected: plantSel, onChange: setPlantSel }} />
                  </th>
                  <th className={`${th} w-24`}>
                    <ColumnMenu
                      label="ประเภท"
                      filter={{ options: optionsOf(bookings, typeOf, (v) => TYPE_LABEL[v] ?? v), selected: typeSel, onChange: setTypeSel }}
                    />
                  </th>
                  <th className={`${th} py-2.5 font-mono text-10-5 font-semibold tracking-[0.07em] text-mut uppercase`}>หมายเหตุ</th>
                  <th className={`${th} w-32`} aria-sort={sort?.key === "created" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                    <ColumnMenu label="ส่งเมื่อ" sort={sortOf("created", "เก่า → ใหม่", "ใหม่ → เก่า")} />
                  </th>
                  <th
                    className={`${th} right-0 z-20 w-52 pr-(--sheet-px) py-2.5 text-right font-mono text-10-5 font-semibold tracking-[0.07em] text-mut uppercase before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-line`}
                  >
                    สถานะ · จัดการ
                  </th>
                </tr>
              </thead>
              <tbody>
                {paged.pageRows.map((b) => {
                  const isPending = b.status === "pending";
                  const on = picked.has(b.bookingId);
                  const days = leaveDays.get(b.driverId) ?? 0;
                  const td = `border-b border-line px-3 py-2.5 align-middle ${on ? "bg-primary/5" : "bg-base-100 group-hover:bg-base-200/60"}`;
                  return (
                    <tr key={b.bookingId} className="group">
                      <td className={`${td} pl-(--sheet-px)`}>
                        {isPending ? (
                          <input
                            type="checkbox"
                            aria-label={`เลือก ${b.driverName ?? b.driverId}`}
                            checked={on}
                            onChange={() => togglePick(b.bookingId)}
                            className="size-4 accent-primary align-middle"
                          />
                        ) : null}
                      </td>
                      <td className={`${td} whitespace-nowrap`}>
                        <LeaveDateBadge iso={b.leaveDate} today={today} />
                      </td>
                      <td className={td}>
                        <div className="font-medium">{b.driverName ?? "—"}</div>
                        <div className="flex items-center gap-2 text-12 text-mut">
                          <span className="font-mono">{b.driverId}</span>
                          <span title="จำนวนวันที่ลา (รออนุมัติ + อนุมัติ) ในเดือนนี้">· ลาเดือนนี้ {days} วัน</span>
                        </div>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{b.fleet}</td>
                      <td className={`${td} text-mut`}>{plantOf(b)}</td>
                      <td className={`${td} whitespace-nowrap`}>
                        {b.leaveType === "emergency" ? (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-[#fde8e8] px-1.5 py-0.5 text-11-5 text-[#9f1239]">
                            <Zap className="size-3" aria-hidden />
                            ฉุกเฉิน
                          </span>
                        ) : (
                          <span className="text-12-5 text-mut">ปกติ</span>
                        )}
                      </td>
                      <td className={`${td} max-w-72 text-mut`}>
                        <span className="line-clamp-2 whitespace-pre-line" title={b.remark ?? undefined}>
                          {b.remark || "—"}
                        </span>
                      </td>
                      <td className={`${td} whitespace-nowrap text-12-5 text-mut tabular-nums`}>
                        {parseNcacTime(b.createdAt)?.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) ?? "—"}
                      </td>
                      <td
                        className={`${td} sticky right-0 pr-(--sheet-px) text-right whitespace-nowrap before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-line`}
                      >
                        {isPending ? (
                          <span className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => onDecide({ ids: [b.bookingId], action: "reject", summary: summary(b) })}
                              className="h-8 rounded-lg border border-[#f2c4c4] px-3 text-12-5 text-[#9f1239] hover:bg-[#fde8e8]"
                            >
                              ไม่อนุมัติ
                            </button>
                            <button
                              type="button"
                              onClick={() => onDecide({ ids: [b.bookingId], action: "approve", summary: summary(b) })}
                              className="btn-pri h-8 px-3.5 text-12-5"
                            >
                              อนุมัติ
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-2">
                            <span className={`rounded-md px-2.5 py-1 text-12 ${STATUS_CHIP[b.status] ?? ""}`}>{STATUS_LABEL[b.status as LeaveStatus] ?? b.status}</span>
                            {b.status === "approve" ? (
                              <button
                                type="button"
                                onClick={() => onDecide({ ids: [b.bookingId], action: "revoke", summary: summary(b) })}
                                className="text-12 text-mut underline-offset-2 hover:text-alert hover:underline"
                              >
                                ยกเลิก
                              </button>
                            ) : null}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePager paged={paged} unit="คำขอ" />
        </>
      )}
    </div>
  );
}
