"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Loader2, TriangleAlert } from "lucide-react";

import { ModalShell } from "@/components/ui/modal-shell";
import { requestJson } from "@/lib/http";
import { ADMIN_ROOT } from "@/app/recruitment/_lib/admin-nav";
import { formatThaiDateTime } from "@/app/recruitment/_lib/drivers/types";
import type { RequisitionVehicle } from "@/app/recruitment/_lib/requisitions/types";
import type { VehicleDetail } from "@/app/recruitment/_lib/requisitions/vehicle-detail";
import type { RepairStatus } from "@/app/recruitment/_lib/requisitions/repair-status";
import { RepairBadge, VehicleStatusCell } from "@/app/recruitment/_components/admin/repair-badge";

/** ป้ายสถานะรถในตาราง กดแล้วเปิดรายละเอียด + timeline ของ Mena-next กับ ATMS */
export function VehicleStatusButton({ vehicle, repair }: { vehicle: RequisitionVehicle; repair: RepairStatus | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`ดูที่มาของสถานะรถ ${vehicle.code || vehicle.plateNo}`}
        className="cursor-pointer rounded-selector text-left transition-opacity hover:opacity-75 [&_*]:cursor-pointer"
      >
        <VehicleStatusCell repair={repair} />
      </button>
      {open ? <VehicleDetailDialog vehicle={vehicle} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/**
 * รายละเอียดรถของขั้นยานยนต์ — โหลดตอนเปิดเท่านั้น (`GET /api/recruitment/vehicles/[code]`)
 * หน้าเส้นทางขึ้นแค่สรุปบรรทัดเดียว ของละเอียดอยู่ที่นี่ · อ่านอย่างเดียว
 */
export function VehicleDetailDialog({ vehicle, onClose }: { vehicle: RequisitionVehicle; onClose: () => void }) {
  const [data, setData] = useState<VehicleDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    requestJson<VehicleDetail>(
      `/api/recruitment/vehicles/${encodeURIComponent(vehicle.code || vehicle.plateNo)}`,
      {},
      "โหลดรายละเอียดรถไม่สำเร็จ",
    )
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "โหลดรายละเอียดรถไม่สำเร็จ");
      });
    return () => {
      alive = false;
    };
  }, [vehicle.code, vehicle.plateNo]);

  return (
    <ModalShell
      title="รายละเอียดรถ"
      subtitle={
        <span className="font-mono text-12 tracking-wider text-primary">
          {[vehicle.code, vehicle.plateNo].filter(Boolean).join(" · ")}
        </span>
      }
      onClose={onClose}
      width="560px"
      tone="plain"
      footer={
        <button type="button" onClick={onClose} className="btn-sec px-4 py-2 text-13">
          ปิด
        </button>
      }
    >
      {error ? (
        <p role="alert" className="flex items-start gap-2 rounded-field bg-alert/10 px-3 py-2 text-12-5 text-alert">
          <TriangleAlert size={14} strokeWidth={1.9} aria-hidden className="mt-0.5 flex-none" />
          {error}
        </p>
      ) : !data ? (
        <p className="flex items-center gap-2 py-6 text-13 text-mut">
          <Loader2 size={15} className="animate-spin" aria-hidden />
          กำลังโหลด…
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {data.status ? <StatusSection status={data.status} repair={data.repair} /> : null}

          {/* ETL ดึงจาก ATMS เป็นรอบ — บอกเวลาของแต่ละชุดให้ชัด ค่าอาจยังไม่ตรงกับ ATMS/WMS ณ ตอนนี้ */}
          <div className="flex items-start gap-2 rounded-field bg-base-200 px-3 py-2 text-12">
            <Clock size={14} strokeWidth={2} aria-hidden className="mt-0.5 flex-none text-mut" />
            <p className="flex flex-col gap-0.5">
              <span className="font-medium">ข้อมูลจาก ATMS ณ เวลาที่ระบบดึงมาล่าสุด</span>
              <span className="text-mut">
                รถ {stamp(data.synced.vehicle)} · พจส. {stamp(data.synced.drivers)} · งานซ่อม {stamp(data.synced.repair)}
              </span>
            </p>
          </div>

          <dl className="flex flex-col gap-2 border-t border-line pt-3.5">
            <Row label="ประเภท">{data.type}</Row>
            <Row label="ยี่ห้อ · รุ่น">{[data.brand, data.model].filter(Boolean).join(" ")}</Row>
            <Row label="ปี">{data.year}</Row>
            <Row label="โปรเจกต์">{data.project}</Row>
            <Row label="สาขา · จุดจอด">{[data.branch, data.plant].filter(Boolean).join(" · ")}</Row>
            <Row label="พจส. ประจำรถ">
              {data.drivers.length ? (
                <span className="flex flex-wrap gap-x-3">
                  {data.drivers.map((d) => (
                    <Link key={d.drivercode} href={`${ADMIN_ROOT}/drivers/${d.drivercode}`} className="hover:text-primary">
                      {d.name || d.drivercode} <span className="font-mono text-12 text-mut">{d.drivercode}</span>
                    </Link>
                  ))}
                </span>
              ) : (
                <span className="text-primary">ว่าง</span>
              )}
            </Row>
          </dl>

          <section className="flex flex-col gap-2 border-t border-line pt-3.5">
            <h3 className="text-12 font-semibold text-mut">งานซ่อม</h3>
            {data.repair ? (
              <>
                <RepairBadge repair={data.repair} />
                <dl className="flex flex-col gap-2">
                  {data.repair.garage ? <Row label="อู่">{data.repair.garage}</Row> : null}
                  {data.repair.problems.length ? (
                    <Row label="อาการ">
                      <ul className="flex flex-col gap-0.5">
                        {data.repair.problems.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </Row>
                  ) : null}
                  {data.repair.mrCode ? (
                    <Row label="ใบแจ้งซ่อม">
                      <span className="font-mono text-12">{data.repair.mrCode}</span>
                    </Row>
                  ) : null}
                </dl>
              </>
            ) : (
              <p className="text-13 text-primary">ไม่มีงานซ่อมค้าง</p>
            )}
          </section>
        </div>
      )}
    </ModalShell>
  );
}

type Status = NonNullable<VehicleDetail["status"]>;

/** ผลสรุป → สถานะล่าสุดของสองระบบ → timeline รวม ใหม่อยู่บน */
function StatusSection({ status, repair }: { status: Status; repair: RepairStatus | null }) {
  const [all, setAll] = useState(false);
  const { mena, atms } = status;
  const lastMena = mena.events[0];
  const lastAtms = atms?.[0];
  const timeline = [
    ...mena.events.map((e) => ({
      source: "mena" as const,
      at: e.at,
      title: e.label,
      /* ฝ่ายซ่อมมักพิมพ์หมายเหตุซ้ำชื่อขั้น */
      detail: [e.note === e.label ? "" : e.note, e.garage, e.by && `โดย ${e.by}`].filter(Boolean).join(" · "),
    })),
    ...(atms ?? []).map((p) => ({ source: "atms" as const, at: p.since, title: atmsText(p), detail: "" })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const shown = all || timeline.length <= TIMELINE_FIRST + 2 ? timeline : timeline.slice(0, TIMELINE_FIRST);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <VehicleStatusCell repair={repair} />
        {status.reason ? <span className="text-12-5 text-mut">{status.reason}</span> : null}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <SourceBox
          source="mena"
          title={lastMena?.label ?? "ไม่มีงานบนบอร์ดซ่อม"}
          at={lastMena ? `อัปเดต ${wallTime(lastMena.at)}` : ""}
          extra={mena.mrCode}
        />
        <SourceBox
          source="atms"
          title={atms === null ? "อ่าน ATMS ไม่ได้" : lastAtms ? atmsText(lastAtms) : "ไม่มีข้อมูล"}
          at={lastAtms ? `ตั้งแต่ ${wallTime(lastAtms.since)}` : ""}
        />
      </div>

      {timeline.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-12 font-semibold text-mut">ความเคลื่อนไหว</h3>
          <ol className="flex flex-col">
            {shown.map((e, i) => (
              <li key={`${e.source}-${e.at}-${i}`} className="flex gap-3">
                <span aria-hidden className="flex w-2.5 flex-none flex-col items-center pt-1.5">
                  <span className={`size-2.5 flex-none rounded-full ${SOURCE[e.source].dot}`} />
                  {i < shown.length - 1 ? <span className="-mb-1.5 w-px flex-1 bg-line" /> : null}
                </span>
                <div className={`flex min-w-0 flex-1 flex-col gap-0.5 ${i < shown.length - 1 ? "pb-3.5" : ""}`}>
                  <p className="flex flex-wrap items-center gap-x-2 text-13">
                    <span className="font-medium">{e.title}</span>
                    <SourceTag source={e.source} />
                    <time dateTime={e.at} className="ml-auto text-12 whitespace-nowrap text-mut">
                      {wallTime(e.at)}
                    </time>
                  </p>
                  {e.detail ? <p className="text-12 text-mut">{e.detail}</p> : null}
                </div>
              </li>
            ))}
          </ol>
          {shown.length < timeline.length ? (
            <button type="button" onClick={() => setAll(true)} className="btn-soft self-start px-3 py-1.5 text-12-5 font-medium">
              ดูทั้งหมด {timeline.length} รายการ
            </button>
          ) : null}
          {atms?.length ? <p className="text-11-5 text-mut">ATMS บันทึกเป็นรายวัน จึงไม่มีเวลา</p> : null}
        </div>
      ) : null}
    </section>
  );
}

/** จำนวนรายการที่ขึ้นก่อนกดดูทั้งหมด — บางคันซ่อมยาวเป็นเดือน (เกินมาไม่ถึง 3 ก็ขึ้นหมดเลย) */
const TIMELINE_FIRST = 6;

const SOURCE = {
  mena: { name: "Mena-next", dot: "bg-primary", tag: "bg-st-live text-st-live-ink" },
  atms: { name: "ATMS", dot: "bg-info", tag: "bg-st-new text-st-new-ink" },
};

function SourceTag({ source }: { source: keyof typeof SOURCE }) {
  return (
    <span className={`rounded-selector px-1.5 py-px text-11 font-medium ${SOURCE[source].tag}`}>{SOURCE[source].name}</span>
  );
}

function SourceBox(props: { source: keyof typeof SOURCE; title: string; at: string; extra?: string }) {
  return (
    <div className="flex flex-col items-start gap-1 rounded-field border border-line px-3 py-2.5">
      <span className="flex w-full items-center justify-between gap-2">
        <SourceTag source={props.source} />
        {props.extra ? <span className="font-mono text-11 text-mut">{props.extra}</span> : null}
      </span>
      <span className="text-13 font-medium">{props.title}</span>
      {props.at ? <span className="text-12 text-mut">{props.at}</span> : null}
    </div>
  );
}

const atmsText = (p: { code: string; label: string }) => [p.code, p.label].filter(Boolean).join(" · ");

/** `2026-12-21T17:01` → `21 ธ.ค. 69 17:01` — ค่าเป็นเวลาไทยอยู่แล้ว จัดรูปแบบเป็น UTC เพื่อไม่ให้เลื่อนอีก */
function wallTime(at: string): string {
  const day = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }).format(
    new Date(`${at.slice(0, 10)}T00:00:00Z`),
  );
  return at.length > 10 ? `${day} ${at.slice(11, 16)}` : day;
}

const stamp = (at: string | null) => (at ? formatThaiDateTime(at) : "อ่านเวลาไม่ได้");

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-2 text-13">
      <dt className="text-12 text-mut">{label}</dt>
      <dd className="min-w-0">{children || <span className="text-mut">—</span>}</dd>
    </div>
  );
}
