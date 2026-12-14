"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Inbox, Loader2, Settings2, Trash2 } from "lucide-react";

import { HeaderSlot } from "@/components/shell/header-slot";
import { toastError } from "@/lib/swal";
import {
  LEAVE_GROUPS,
  LEAVE_SITES,
  THAI_MONTHS,
  siteLabel,
  scheduleIsOpen,
  type CalendarCell,
  type LeaveBooking,
  type LeaveGroup,
  type LeaveSettings,
  type LeaveSite,
  type MonthlyQuota,
} from "@/lib/driver-leave/types";

import { loadMonthAction, loadRequestsAction } from "../actions";
import { BookDrawer, type BookTarget } from "./book-drawer";
import { ClearMonthDialog } from "./clear-month-dialog";
import { DayPanel } from "./day-panel";
import { DecisionDialog, type Decision } from "./decision-dialog";
import { Donut, TONE_STOPS } from "./donut";
import { QuotaSetup } from "./quota-setup";
import { LeaveStats } from "./leave-stats";
import { RequestsTable, type Filter } from "./requests-table";
import { SettingsDrawer } from "./settings-drawer";

export interface LeaveInitial {
  site: LeaveSite;
  fleet: string | null;
  year: number;
  month: number;
  quota: MonthlyQuota | null;
  cells: CalendarCell[];
  bookings: LeaveBooking[];
}

const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function todayIso(): string {
  const n = new Date(Date.now() + 7 * 3600_000);
  return ymd(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate());
}

export function LeaveView({
  fleetsBySite,
  driverCounts,
  settings: initialSettings,
  access,
  initial,
}: {
  fleetsBySite: Record<LeaveSite, string[]>;
  /** จำนวน พจส. ต่อลูกค้าสระบุรี+บางปะกง (masterdrivers) — ค่าตั้งต้นของฟอร์มโควต้า */
  driverCounts: Record<string, number>;
  settings: LeaveSettings;
  /** สาขาที่เห็น (ตาม site ใน NCAC) · `canEdit` = สิทธิ์ย่อย `driver-leave-manage` (ทีมจัดส่ง) — ไม่มี = ดูอย่างเดียว */
  access: { groups: LeaveGroup[]; canEdit: boolean };
  initial: LeaveInitial;
}) {
  const { canEdit } = access;
  const [settings, setSettings] = useState(initialSettings);
  /** แท็บลูกค้า = เฉพาะที่เปิดรับจอง · ปิดในตั้งค่า = ซ่อน (ลิ้นชักตั้งค่ายังได้รายชื่อเต็มไว้เปิดคืน) */
  const bySite = useMemo(() => {
    const closed = new Set(settings.schedule.closedFleets);
    return Object.fromEntries(Object.entries(fleetsBySite).map(([k, fs]) => [k, fs.filter((f) => !closed.has(f))])) as Record<
      LeaveSite,
      string[]
    >;
  }, [fleetsBySite, settings.schedule.closedFleets]);
  const [site, setSite] = useState(initial.site);
  const [fleet, setFleet] = useState(initial.fleet);
  const [ym, setYm] = useState({ y: initial.year, m: initial.month });
  const [quota, setQuota] = useState(initial.quota);
  const [cells, setCells] = useState(initial.cells);
  const [bookings, setBookings] = useState(initial.bookings);
  const [tab, setTab] = useState<"calendar" | "requests">("calendar");
  /** ตัวกรองตั้งต้นของตารางคำขอ จากการกดการ์ดตัวเลข · `n` เปลี่ยน = ตารางเริ่มใหม่ */
  const [preset, setPreset] = useState<{
    filter: Filter;
    fleets: string[];
    n: number;
  }>({ filter: "pending", fleets: [], n: 0 });
  const [day, setDay] = useState<string | null>(null);
  const [book, setBook] = useState<BookTarget | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [setup, setSetup] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [pending, start] = useTransition();
  const first = useRef(true);
  const today = todayIso();

  const siteFleets = bySite[site];

  /* ---------------------------------------------------------------- โหลดข้อมูล */
  const reload = (next = { site, fleet, ym }) =>
    start(async () => {
      const fleets = bySite[next.site];
      const [month, reqs] = await Promise.all([
        next.fleet ? loadMonthAction(next.fleet, next.ym.y, next.ym.m) : null,
        loadRequestsAction(fleets, next.ym.y, next.ym.m),
      ]);
      if (month && !month.ok) toastError("โหลดปฏิทินไม่สำเร็จ", month.error);
      else {
        setQuota(month?.data.quota ?? null);
        setCells(month?.data.cells ?? []);
      }
      if (!reqs.ok) toastError("โหลดคำขอลาไม่สำเร็จ", reqs.error);
      else setBookings(reqs.data);
    });

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reload();
    const url = new URL(window.location.href);
    url.searchParams.set("site", site);
    if (fleet) url.searchParams.set("fleet", fleet);
    else url.searchParams.delete("fleet");
    url.searchParams.set("ym", `${ym.y}-${String(ym.m).padStart(2, "0")}`);
    window.history.replaceState(null, "", url);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดใหม่เมื่อเปลี่ยนสาขา/ลูกค้า/เดือนเท่านั้น
  }, [site, fleet, ym.y, ym.m]);

  const pickSite = (s: LeaveSite) => {
    setSite(s);
    setFleet(bySite[s][0] ?? null);
    setDay(null);
  };
  const group = LEAVE_SITES.find((s) => s.key === site)?.group ?? "latkrabang";
  const groupSites = LEAVE_SITES.filter((s) => s.group === group);
  /** เปลี่ยนสาขา → ไปแท็บลูกค้าแรกที่มีข้อมูล (ไม่มีเลย = แท็บแรก) */
  const pickGroup = (g: (typeof LEAVE_GROUPS)[number]["key"]) => {
    const inGroup = LEAVE_SITES.filter((s) => s.group === g);
    pickSite((inGroup.find((s) => bySite[s.key].length) ?? inGroup[0]).key);
  };
  const shiftMonth = (d: number) => {
    setDay(null);
    setYm(({ y, m }) => {
      const t = new Date(y, m - 1 + d, 1);
      return { y: t.getFullYear(), m: t.getMonth() + 1 };
    });
  };

  /* ---------------------------------------------------------------- ปฏิทิน */
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarCell[]>();
    for (const c of cells) map.set(c.date, [...(map.get(c.date) ?? []), c]);
    return map;
  }, [cells]);

  const limit = quota?.dailyQuota ?? 0;
  const usedOn = (date: string) => (byDate.get(date) ?? []).reduce((s, c) => s + c.used, 0);
  const daysInMonth = new Date(ym.y, ym.m, 0).getDate();
  const lead = new Date(ym.y, ym.m - 1, 1).getDay();

  const fleetPending = bookings.filter((b) => b.status === "pending");
  /** ปฏิทิน = สถานะของลูกค้าที่เลือก (ปิดรายลูกค้าได้) · คำขอลา = ช่วงเวลารวม */
  const isOpen = scheduleIsOpen(settings.schedule, undefined, tab === "calendar" ? (fleet ?? undefined) : undefined);

  const openBook = (date: string, cell: CalendarCell) =>
    fleet &&
    setBook({
      fleet,
      date,
      plant: cell.plant,
      plantName: cell.plantName ?? cell.plant,
    });

  const afterChange = () => reload();

  return (
    <div className="flex animate-rise flex-col pb-6">
      <HeaderSlot>
        {canEdit ? (
          <button
            type="button"
            onClick={() => setSetup(true)}
            className="glass-btn flex h-10 flex-none items-center gap-2 rounded-xl px-3 text-13 font-semibold"
            title="ช่วงเปิดรับจอง · เปิด/ปิดรายลูกค้า"
          >
            <Settings2 className="size-4" aria-hidden />
            <span className="hidden sm:inline">ตั้งค่า</span>
          </button>
        ) : null}
      </HeaderSlot>

      {/* แถวบน: สาขา · เดือน · มุมมอง */}
      <div className="mt-3 flex flex-wrap items-center gap-3 border-b border-line pb-4">
        <div role="tablist" aria-label="สาขา" className="flex gap-1 rounded-xl bg-base-200 p-1">
          {LEAVE_GROUPS.filter((g) => access.groups.includes(g.key)).map((g) => (
            <button
              key={g.key}
              role="tab"
              type="button"
              aria-selected={group === g.key}
              onClick={() => pickGroup(g.key)}
              className={`h-9 rounded-lg px-4 text-13-5 transition ${
                group === g.key
                  ? "bg-primary font-semibold text-primary-content shadow-sm"
                  : "text-mut hover:bg-base-100/70 hover:text-base-content"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="เดือนก่อน"
            onClick={() => shiftMonth(-1)}
            className="grid size-9 place-items-center rounded-lg text-mut hover:bg-base-200"
          >
            <ChevronLeft className="size-4.5" />
          </button>
          <span className="min-w-32 text-center text-14 font-semibold tabular-nums">
            {THAI_MONTHS[ym.m - 1]} {ym.y + 543}
          </span>
          <button
            type="button"
            aria-label="เดือนถัดไป"
            onClick={() => shiftMonth(1)}
            className="grid size-9 place-items-center rounded-lg text-mut hover:bg-base-200"
          >
            <ChevronRight className="size-4.5" />
          </button>
          {pending ? <Loader2 className="ml-1 size-4 animate-spin text-mut" aria-label="กำลังโหลด" /> : null}
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-12 font-medium ${
            isOpen ? "bg-primary/10 text-primary" : "bg-base-200 text-mut"
          }`}
          title="ช่วงที่ พจส. จองผ่านแอปได้ — ตั้งที่ปุ่มตั้งค่า"
        >
          <span className={`size-1.5 rounded-full ${isOpen ? "bg-primary" : "bg-mut"}`} />
          {isOpen ? "เปิดรับจอง" : "ปิดรับจอง"}
        </span>
      </div>

      {/* กลุ่มลูกค้าในสาขา (สระบุรี+บางปะกง) */}
      {groupSites.length > 1 ? (
        <div role="tablist" aria-label="กลุ่มลูกค้า" className="flex flex-wrap gap-1.5 border-b border-line py-3">
          {groupSites.map((s) => (
            <button
              key={s.key}
              role="tab"
              type="button"
              aria-selected={site === s.key}
              onClick={() => pickSite(s.key)}
              className={`h-8 rounded-lg border px-3.5 text-13 transition ${
                site === s.key
                  ? "border-primary bg-primary/10 font-semibold text-primary"
                  : "border-line bg-base-100 text-mut hover:text-base-content"
              }`}
            >
              {s.label}
              <span className="ml-1.5 text-11-5 tabular-nums opacity-70">{bySite[s.key].length || "–"}</span>
            </button>
          ))}
        </div>
      ) : null}

      {siteFleets.length ? (
        <>
          <LeaveStats
            bookings={tab === "calendar" && fleet ? bookings.filter((b) => b.fleet === fleet) : bookings}
            scope={tab === "calendar" && fleet ? fleet : `ทุกลูกค้า · ${siteLabel(site)}`}
            onPick={(f) => {
              setPreset((p) => ({
                filter: f,
                fleets: tab === "calendar" && fleet ? [fleet] : [],
                n: p.n + 1,
              }));
              setTab("requests");
            }}
          />

          {/* มุมมอง — อยู่ใต้ตัวเลข ติดกับเนื้อหาที่มันสลับ */}
          <div className="flex border-b border-line pb-3">
            <div role="tablist" aria-label="มุมมอง" className="flex gap-1 rounded-xl bg-base-200 p-1">
              <TabBtn on={tab === "calendar"} onClick={() => setTab("calendar")} icon={<CalendarDays className="size-4" />}>
                ปฏิทิน
              </TabBtn>
              <TabBtn
                on={tab === "requests"}
                onClick={() => setTab("requests")}
                icon={<Inbox className="size-4" />}
                badge={fleetPending.length}
              >
                คำขอลา
              </TabBtn>
            </div>
          </div>
        </>
      ) : null}

      {siteFleets.length === 0 ? (
        <div className="py-16 text-center text-13 text-mut">ยังไม่มีข้อมูลวันลาของ {siteLabel(site)}</div>
      ) : tab === "requests" ? (
        <RequestsTable
          key={preset.n}
          initialFilter={preset.filter}
          initialFleets={preset.fleets}
          bookings={bookings}
          fleets={siteFleets}
          site={site}
          year={ym.y}
          busy={pending}
          onDecide={canEdit ? setDecision : undefined}
        />
      ) : (
        <>
          {/* ลูกค้า + สรุปโควต้า */}
          <div className="flex flex-wrap items-center gap-2 border-b border-line py-3">
            {siteFleets.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={f === fleet}
                onClick={() => {
                  setFleet(f);
                  setDay(null);
                }}
                className={`h-8 rounded-full border px-3.5 text-13 transition ${
                  f === fleet
                    ? "border-primary bg-primary font-semibold text-primary-content"
                    : "border-line bg-base-100 hover:border-primary/50"
                }`}
              >
                {f}
              </button>
            ))}
            {quota ? (
              <span className="ml-auto text-12-5 text-mut">
                โควต้า <b className="text-base-content">{quota.dailyQuota}</b> คน/วัน · {quota.totalDriver} พจส. ×{" "}
                {Math.round(quota.percentage * 100)}% · ลาได้ไม่เกิน {quota.maxLeavePerDriver} วัน/คน
              </span>
            ) : null}
            {quota && canEdit ? (
              <button
                type="button"
                onClick={() => setClearing(true)}
                disabled={pending}
                className="btn-danger inline-flex h-8 items-center gap-1.5 px-3 text-12-5"
                title={`ลบคำขอลาและโควต้าของ ${fleet} เดือนนี้ทั้งหมด`}
              >
                <Trash2 className="size-3.5" aria-hidden />
                ลบ
              </button>
            ) : null}
          </div>

          {!quota && fleet && !canEdit ? (
            <div className="py-16 text-center text-13 text-mut">{fleet} ยังไม่ได้ตั้งโควต้าเดือนนี้</div>
          ) : !quota && fleet ? (
            <QuotaSetup fleet={fleet} year={ym.y} month={ym.m} defaultDrivers={driverCounts[fleet]} onDone={afterChange} />
          ) : (
            <div className="flex flex-col">
              <div className="min-w-0 py-4">
                <div className="grid grid-cols-7 gap-1.5">
                  {WEEKDAYS.map((w) => (
                    <div key={w} className="px-1 pb-1 text-12 text-mut">
                      {w}
                    </div>
                  ))}
                  {Array.from({ length: lead }, (_, i) => (
                    <div key={`b${i}`} />
                  ))}
                  {Array.from({ length: daysInMonth }, (_, i) => {
                    const d = i + 1;
                    const date = ymd(ym.y, ym.m, d);
                    const used = usedOn(date);
                    const has = byDate.has(date);
                    const ratio = limit ? used / limit : 0;
                    const sel = day === date;
                    const isToday = date === today;
                    const sunday = (lead + i) % 7 === 0;
                    return (
                      <button
                        key={date}
                        type="button"
                        onClick={() => setDay(sel ? null : date)}
                        aria-pressed={sel}
                        aria-label={`${d} ${THAI_MONTHS[ym.m - 1]} ลา ${used} จาก ${limit} คน`}
                        className={`flex min-h-28 flex-col items-center gap-1.5 rounded-xl border px-2 pt-2 pb-2.5 transition hover:border-primary ${
                          sel ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-line bg-base-100"
                        } ${date < today ? "opacity-70" : ""}`}
                      >
                        <span className="flex w-full items-center justify-between">
                          <span
                            className={`text-13-5 font-semibold ${
                              isToday
                                ? "grid size-6.5 place-items-center rounded-lg bg-primary text-primary-content"
                                : sunday
                                  ? "text-mut"
                                  : ""
                            }`}
                          >
                            {d}
                          </span>
                          <span className="text-11-5 text-mut tabular-nums">{has ? `${used}/${limit}` : ""}</span>
                        </span>
                        {has ? (
                          <Donut ratio={ratio} size={62} stroke={7}>
                            <span
                              className={`font-display text-14 font-semibold tabular-nums ${
                                used === 0 ? "text-mut" : ratio >= 1 ? "text-error" : ratio >= 0.8 ? "text-accent" : ""
                              }`}
                            >
                              {Math.round(Math.min(1, ratio) * 100)}
                              <span className="text-10 font-medium">%</span>
                            </span>
                          </Donut>
                        ) : (
                          <span className="grid flex-1 place-items-center text-12 text-mut">—</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4 flex flex-wrap gap-4 text-12 text-mut">
                  <Legend from={TONE_STOPS.ok[0]} to={TONE_STOPS.ok[1]}>
                    ยังว่าง
                  </Legend>
                  <Legend from={TONE_STOPS.near[0]} to={TONE_STOPS.near[1]}>
                    ใกล้เต็ม 80%+
                  </Legend>
                  <Legend from={TONE_STOPS.full[0]} to={TONE_STOPS.full[1]}>
                    เต็ม
                  </Legend>
                  <span className="ml-auto">{canEdit ? "กดวันเพื่อดูรายชื่อและจองลาให้ พจส." : "กดวันเพื่อดูรายชื่อ"}</span>
                </div>
              </div>

              <DayPanel
                date={day}
                cells={day ? (byDate.get(day) ?? []) : []}
                limit={limit}
                onBook={canEdit ? openBook : undefined}
                onDecide={canEdit ? setDecision : undefined}
                onClose={() => setDay(null)}
              />
            </div>
          )}
        </>
      )}

      {book ? (
        <BookDrawer
          target={book}
          cells={cells}
          limit={limit}
          maxPerDriver={quota?.maxLeavePerDriver ?? null}
          onClose={() => setBook(null)}
          onDone={() => {
            setBook(null);
            afterChange();
          }}
        />
      ) : null}

      {clearing && fleet ? (
        <ClearMonthDialog
          fleet={fleet}
          year={ym.y}
          month={ym.m}
          cells={cells}
          onClose={() => setClearing(false)}
          onDone={() => {
            setClearing(false);
            setDay(null);
            afterChange();
          }}
        />
      ) : null}

      {decision ? (
        <DecisionDialog
          decision={decision}
          fleets={siteFleets}
          onClose={() => setDecision(null)}
          onDone={() => {
            setDecision(null);
            afterChange();
          }}
        />
      ) : null}

      {setup ? (
        <SettingsDrawer
          settings={settings}
          fleetsBySite={fleetsBySite}
          onClose={() => setSetup(false)}
          onSaved={(next) => {
            setSettings(next);
            // ปิดลูกค้าที่กำลังดูอยู่ → ย้ายไปลูกค้าแรกที่ยังเปิด
            if (fleet && next.schedule.closedFleets.includes(fleet)) {
              setFleet(fleetsBySite[site].find((f) => !next.schedule.closedFleets.includes(f)) ?? null);
              setDay(null);
            }
          }}
        />
      ) : null}
    </div>
  );
}

function TabBtn({
  on,
  onClick,
  icon,
  badge,
  children,
}: {
  on: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-13-5 transition ${
        on ? "bg-primary font-semibold text-primary-content shadow-sm" : "text-mut hover:bg-base-100/70 hover:text-base-content"
      }`}
    >
      {icon}
      {children}
      {badge ? (
        <span
          className={`ml-0.5 rounded-full px-1.5 text-11-5 font-semibold tabular-nums ${
            on ? "bg-primary-content text-primary" : "bg-accent text-accent-content"
          }`}
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function Legend({ from, to, children }: { from: string; to: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-full" style={{ background: `linear-gradient(135deg, ${from}, ${to})` }} />
      {children}
    </span>
  );
}
