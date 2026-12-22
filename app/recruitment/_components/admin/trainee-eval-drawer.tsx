"use client";

import { useState } from "react";
import { Check, Clock, MapPin, MapPinOff, Phone, RotateCcw, Trash2 } from "lucide-react";

import { EditOnly } from "@/components/auth/menu-access-provider";
import { TextField, TextareaField } from "@/components/ui/field";
import { ModalShell } from "@/components/ui/modal-shell";
import { requestJson } from "@/lib/http";
import { runAction, toastError, toastSuccess } from "@/lib/swal";
import { formatThaiDate } from "@/app/recruitment/_lib/drivers/types";
import { thaiShortDateTime } from "@/app/recruitment/_lib/hr-documents";
import type { TraineeBoardDriver } from "@/app/recruitment/_lib/drivers/trainee-board";
import {
  LEVEL_CHIP,
  LEVEL_DOT,
  LEVEL_LABEL,
  addDaysISO,
  answerLevel,
  answerText,
  type EvalLevel,
  type EvalRecord,
} from "@/app/recruitment/_lib/trainee-eval";
import { GEO_MISS_LABEL, bangkokTime, mapsUrl, type CheckinRecord, type GeoMissReason, type GeoPoint } from "@/app/recruitment/_lib/trainee-checkin";
import { evalKeyOf, flagOf, markOf, type EvalBoardData } from "./trainee-eval-board";

/** ไฮไลต์คำตอบที่เป็นปัญหา (Bew 1 ธ.ค. 2569) — พื้นแถวจาง + ตัวหนังสือสีระดับ + ชิป */
const ROW_TINT: Record<EvalLevel, string> = { ok: "", watch: "bg-sla/8", contact: "bg-alert/8" };
const ANSWER_TEXT: Record<EvalLevel, string> = { ok: "text-ink", watch: "text-sla", contact: "text-alert" };

/**
 * ลิ้นชักรายคนของแบบประเมินฝึกงาน — เหตุผลธง · แนวโน้ม 14 วัน · การลงเวลาของวันที่เลือก (เซลฟี่ · แผนที่ ·
 * RC ลงเวลาแทน) · คำตอบของวันนั้น · [ติดตามแล้ว] + บันทึก
 *
 * คำตอบอ่านจาก **สำเนาคำถาม ณ ตอนตอบ** (`snapshot`) ไม่ใช่ชุดปัจจุบัน — แก้ชุดคำถามทีหลังคำตอบเก่ายังอ่านถูก
 */
export function TraineeEvalDrawer({
  data,
  driver,
  trainingDays,
  onClose,
  onSaved,
  onCheckin,
}: {
  data: EvalBoardData;
  driver: TraineeBoardDriver;
  trainingDays: Set<string>;
  onClose: () => void;
  onSaved: (record: EvalRecord) => void;
  onCheckin: (id: string, record: CheckinRecord | null) => void;
}) {
  const req = evalKeyOf(driver);
  const days = data.byPerson.get(req) ?? new Map<string, EvalRecord>();
  const list = [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
  const checks = data.checkins.get(req);
  const [picked, setPicked] = useState(
    () => (days.has(data.today) || checks?.has(data.today) ? data.today : list[0]?.date) ?? data.today,
  );
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [phoneCopied, setPhoneCopied] = useState(false);

  const record = days.get(picked);
  const flag = flagOf(data, req, trainingDays);
  const fortnight = Array.from({ length: 14 }, (_, i) => addDaysISO(data.today, i - 13));

  async function ack(on: boolean) {
    if (!record) return;
    setSaving(true);
    const out = await runAction({
      run: () =>
        requestJson<EvalRecord>(
          `/api/recruitment/trainee-evals/${encodeURIComponent(record.id)}`,
          { method: "PATCH", body: { ack: on ? { note } : null } },
          "บันทึกไม่สำเร็จ",
        ),
      success: on ? "บันทึกว่าติดตามแล้ว" : "เปิดธงกลับแล้ว",
      failureTitle: "บันทึกไม่สำเร็จ",
    });
    setSaving(false);
    if (out.status === "done") {
      onSaved(out.data);
      setNote("");
    }
  }

  const phone = driver.phone?.trim() ?? "";
  const place = [driver.customer, driver.plant].filter(Boolean).join(" · ");

  /* เบอร์ = คัดลอกอย่างเดียว (แบบเดียวกับตารางผู้สมัคร) — บนเดสก์ท็อป `tel:` ไม่ได้โทรอะไร */
  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(phone.replace(/[^\d+]/g, ""));
      setPhoneCopied(true);
      void toastSuccess("คัดลอกเบอร์แล้ว");
      setTimeout(() => setPhoneCopied(false), 1600);
    } catch {
      toastError("คัดลอกไม่สำเร็จ");
    }
  }

  return (
    <ModalShell
      title={`${driver.name || driver.drivercode}${driver.nickname ? ` (${driver.nickname})` : ""}`}
      subtitle={
        <span className="text-12 text-mut">
          แบบประเมินฝึกงาน{driver.drivercode ? ` · ${driver.drivercode}` : ""}
          {driver.requisitionCode ? ` · ${driver.requisitionCode}` : ""}
        </span>
      }
      onClose={onClose}
      width="760px"
      tone="plain"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-sec ml-auto px-4 py-2 text-13">
            ปิด
          </button>
        </>
      }
    >
      <section aria-label="ข้อมูลติดต่อ" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-field border border-line px-4 py-3">
        <dl className="flex flex-col gap-0.5 text-13">
          <dt className="text-12 text-mut">ลูกค้า · แพล้นท์</dt>
          <dd className="font-medium text-ink">{place || "–"}</dd>
        </dl>
        {phone ? (
          <button
            type="button"
            onClick={copyPhone}
            title="คัดลอกเบอร์"
            aria-label={`คัดลอกเบอร์ ${phone}`}
            className="flex items-center gap-2.5 rounded-field px-2 py-1 text-ink transition-colors hover:bg-base-200"
          >
            {phoneCopied ? (
              <Check size={20} className="text-success" aria-hidden />
            ) : (
              <Phone size={20} className="text-primary" aria-hidden />
            )}
            <span className="select-all text-2xl leading-none font-semibold tracking-wide tabular-nums">{phone}</span>
          </button>
        ) : (
          <span className="text-13 text-mut">ไม่มีเบอร์โทร</span>
        )}
      </section>

      {flag ? (
        <section className={`rounded-field px-3 py-2.5 text-13 ${LEVEL_CHIP[flag.level]}`}>
          <p className="font-semibold">
            {LEVEL_LABEL[flag.level]} · {formatThaiDate(flag.date)}
          </p>
          <ul className="mt-1 list-disc pl-5 text-12-5">
            {flag.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="แนวโน้ม 14 วัน" className="flex flex-col gap-1.5">
        <h3 className="text-12-5 font-medium text-mut">14 วันล่าสุด · ขีดใต้วัน = ลงเวลาแล้ว</h3>
        <div className="flex gap-1">
          {fortnight.map((iso) => {
            const mark = markOf(data, driver, iso, trainingDays.has(iso));
            const has = iso <= data.today;
            const checked = checks?.has(iso);
            return (
              <button
                key={iso}
                type="button"
                disabled={!has}
                onClick={() => setPicked(iso)}
                aria-pressed={picked === iso}
                title={`${formatThaiDate(iso)} · ${mark === "missing" ? "ยังไม่ส่ง" : mark ? LEVEL_LABEL[mark] : "ไม่มี"}`}
                className={`flex flex-1 flex-col items-center gap-1 rounded-selector py-1 text-10-5 tabular-nums transition-colors ${
                  picked === iso ? "bg-soft text-ink" : "text-mut"
                } ${has ? "cursor-pointer hover:bg-base-200" : "cursor-default"}`}
              >
                <span aria-hidden className={`size-2.5 rounded-full ${mark ? LEVEL_DOT[mark] : "bg-base-300"}`} />
                {Number(iso.slice(8))}
                <span aria-hidden className={`h-0.5 w-3 rounded-full ${checked ? "bg-primary" : "bg-transparent"}`} />
              </button>
            );
          })}
        </div>
      </section>

      <CheckinPanel
        key={picked}
        id={`${req}:${picked}`}
        date={picked}
        today={data.today}
        record={checks?.get(picked) ?? null}
        onChange={onCheckin}
      />

      {record ? (
        <section aria-label="คำตอบ" className="flex flex-col gap-2">
          <header className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-13-5 font-semibold">
              {formatThaiDate(record.date)}
              {record.trainingDay ? <span className="font-normal text-mut"> · ฝึกวันที่ {record.trainingDay}</span> : null}
            </h3>
            <span className={`rounded-full px-2 text-11-5 leading-5 font-medium ${LEVEL_CHIP[record.level]}`}>
              {LEVEL_LABEL[record.level]}
            </span>
          </header>
          <dl className="divide-y divide-line/70 rounded-field border border-line">
            {record.snapshot.map((q) => {
              const text = answerText(q, record.answers[q.key]);
              if (!text && q.kind === "text") return null;
              const level = answerLevel(q, record.answers[q.key], record.flags);
              return (
                <div
                  key={q.key}
                  className={`grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-3 py-2 text-13 ${ROW_TINT[level]}`}
                >
                  <dt className="text-mut">{q.label}</dt>
                  <dd className={level === "ok" ? "text-ink" : "flex items-start justify-between gap-2"}>
                    {level === "ok" ? (
                      text || "–"
                    ) : (
                      <>
                        <span className={`font-medium ${ANSWER_TEXT[level]}`}>{text || "–"}</span>
                        <span className={`flex-none rounded-full px-2 text-11 leading-5 font-medium ${LEVEL_CHIP[level]}`}>
                          {LEVEL_LABEL[level]}
                        </span>
                      </>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="text-11-5 text-mut">
            ส่ง {thaiShortDateTime(record.submittedAt)}
            {record.editCount > 1
              ? ` · แก้ ${record.editCount - 1} ครั้ง ล่าสุด ${thaiShortDateTime(record.updatedAt)}`
              : ""}
            {record.source === "import" ? " · นำเข้าจาก Google Form" : ` · ชุดคำถาม v${record.formVersion}`}
          </p>

          {record.level === "ok" ? null : record.ack ? (
            <div className="flex items-start justify-between gap-3 rounded-field bg-base-200 px-3 py-2 text-12-5">
              <p>
                <span className="font-semibold text-ink">ติดตามแล้ว</span> · {record.ack.by} · {thaiShortDateTime(record.ack.at)}
                {record.ack.note ? <span className="mt-0.5 block text-mut">{record.ack.note}</span> : null}
              </p>
              <EditOnly>
                <button
                  type="button"
                  onClick={() => ack(false)}
                  disabled={saving}
                  className="btn-ghost flex flex-none items-center gap-1 px-2 py-1 text-12"
                >
                  <RotateCcw size={12} aria-hidden />
                  เปิดธงกลับ
                </button>
              </EditOnly>
            </div>
          ) : (
            <EditOnly>
            <div className="flex flex-col gap-2">
              <TextareaField id="eval-ack-note" label="บันทึกการติดตาม" optional value={note} onChange={setNote} rows={2} />
              <button
                type="button"
                onClick={() => ack(true)}
                disabled={saving}
                className="btn-pri flex items-center justify-center gap-1.5 self-end px-4 py-2 text-13 disabled:opacity-60"
              >
                <Check size={14} aria-hidden />
                ติดตามแล้ว
              </button>
            </div>
            </EditOnly>
          )}
        </section>
      ) : (
        <p className="py-4 text-center text-13 text-mut">{formatThaiDate(picked)} · ยังไม่มีคำตอบ</p>
      )}
    </ModalShell>
  );
}

/* ------------------------------------------------------------ การลงเวลา */

function GeoLink({ label, geo, miss }: { label: string; geo: GeoPoint | null; miss: GeoMissReason | null }) {
  if (!geo && miss) {
    return (
      <span className="flex items-center gap-1 text-12-5 font-medium text-sla">
        <MapPinOff size={13} aria-hidden />
        {label} · ไม่มีตำแหน่ง ({GEO_MISS_LABEL[miss]})
      </span>
    );
  }
  if (!geo) return null;
  return (
    <a
      href={mapsUrl(geo)}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-1 text-12-5 text-primary underline-offset-2 hover:underline"
    >
      <MapPin size={13} aria-hidden />
      {label} ± {geo.acc} ม.
    </a>
  );
}

/**
 * การลงเวลาของวันที่เลือก — เซลฟี่ (คลิกเปิดรูปเต็ม) · เวลาเริ่ม–เสร็จ · ลิงก์แผนที่ ·
 * วันที่ไม่มีการลงเวลา = ปุ่ม “ลงเวลาแทน” (RC · ต้องมีเหตุผล) · ทุกแถว RC แก้เวลา/ลบเคลียร์ให้ลงใหม่ได้
 * (Bew 7 ธ.ค. 2569 — เรื่องเวลาเท่านั้น คำตอบแบบประเมินไม่ถูกแตะ)
 */
function CheckinPanel({
  id,
  date,
  today,
  record,
  onChange,
}: {
  id: string;
  date: string;
  today: string;
  record: CheckinRecord | null;
  onChange: (id: string, record: CheckinRecord | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(record ? bangkokTime(record.startAt) : "08:00");
  const [end, setEnd] = useState(record ? bangkokTime(record.endAt) : "17:00");
  const [note, setNote] = useState(record?.rc?.note ?? "");
  const [saving, setSaving] = useState(false);
  const url = `/api/recruitment/trainee-checkins/${encodeURIComponent(id)}`;

  async function save() {
    setSaving(true);
    const out = await runAction({
      run: () => requestJson<CheckinRecord>(url, { method: "PUT", body: { start, end, note } }, "บันทึกไม่สำเร็จ"),
      success: record ? "แก้เวลาแล้ว" : "ลงเวลาแทนแล้ว",
      failureTitle: "บันทึกไม่สำเร็จ",
    });
    setSaving(false);
    if (out.status === "done") {
      onChange(id, out.data);
      setEditing(false);
    }
  }

  async function remove() {
    const out = await runAction({
      confirm: {
        title: `ลบการลงเวลา ${formatThaiDate(date)}?`,
        text: record?.photoUrl ? "ลบเวลา ตำแหน่ง และเซลฟี่ — คนขับลงเวลาใหม่ได้ (เฉพาะวันนี้) หรือ RC ลงแทน" : "ลบเวลา — ลงใหม่ได้",
        confirmText: "ลบ",
        tone: "danger",
      },
      run: () => requestJson(url, { method: "DELETE" }, "ลบไม่สำเร็จ"),
      success: "ลบแล้ว",
      failureTitle: "ลบไม่สำเร็จ",
    });
    if (out.status === "done") onChange(id, null);
  }

  if (date > today) return null;

  if (editing) {
    return (
      <section aria-label="ลงเวลาแทน" className="flex flex-col gap-2 rounded-field border border-line p-3">
        <h3 className="text-13 font-semibold">
          {record ? "แก้เวลา" : "ลงเวลาแทน"} · {formatThaiDate(date)}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {([["เริ่ม", start, setStart], ["เสร็จ", end, setEnd]] as const).map(([label, value, set]) => (
            <label key={label} className="flex flex-col gap-1 text-12-5 text-mut">
              {label}
              <input
                type="time"
                value={value}
                onChange={(e) => set(e.target.value)}
                className="h-9 rounded-field border border-line bg-base-100 px-2 text-13 text-ink outline-none focus:border-primary"
              />
            </label>
          ))}
        </div>
        {date === today ? <p className="text-11-5 text-mut">ลบเวลาเสร็จให้ว่าง = ให้คนขับกด “ฝึกเสร็จ” ใหม่</p> : null}
        <TextField id="rc-note" label="เหตุผล" value={note} onChange={setNote} placeholder="เช่น โทรศัพท์เสีย ครูฝึกยืนยัน" />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setEditing(false)} className="btn-sec px-3 py-1.5 text-13">
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || !note.trim() || !start || (!end && date !== today)}
            className="btn-pri px-4 py-1.5 text-13 disabled:opacity-50"
          >
            บันทึก
          </button>
        </div>
      </section>
    );
  }

  if (!record) {
    return (
      <section className="flex items-center justify-between gap-3 rounded-field border border-dashed border-line px-3 py-2.5 text-13">
        <span className="text-mut">{formatThaiDate(date)} · ไม่ได้ลงเวลา</span>
        <EditOnly>
          <button type="button" onClick={() => setEditing(true)} className="btn-sec flex items-center gap-1.5 px-3 py-1.5 text-12-5">
            <Clock size={13} aria-hidden />
            ลงเวลาแทน
          </button>
        </EditOnly>
      </section>
    );
  }

  const endText = record.endAt ? bangkokTime(record.endAt) : record.endAuto ? "ไม่ได้กดเสร็จ" : "กำลังฝึก";
  return (
    <section aria-label="การลงเวลา" className="flex items-center gap-4 rounded-field border border-line p-3">
      {record.photoUrl ? (
        <a href={record.photoUrl} target="_blank" rel="noreferrer" title="เปิดรูปเต็ม" className="flex-none">
          {/* eslint-disable-next-line @next/next/no-img-element -- /api/media เด้งไปลิงก์ presigned */}
          <img src={`${record.photoUrl}?w=160`} alt="เซลฟี่ตอนเริ่มฝึก" className="size-16 rounded-full object-cover ring-1 ring-line" />
        </a>
      ) : (
        <span className="flex size-16 flex-none items-center justify-center rounded-full bg-base-200 px-1 text-center text-10-5 leading-tight text-mut">
          {record.source === "rc" ? "RC ลงแทน" : record.photoPurgedAt ? "ลบรูปแล้ว (30 วัน)" : "ไม่มีรูป"}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-14 font-semibold text-ink tabular-nums">
          {bangkokTime(record.startAt)} – {endText}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <GeoLink label="เริ่ม" geo={record.startGeo} miss={record.startGeoMiss} />
          <GeoLink label="เสร็จ" geo={record.endGeo} miss={record.endGeoMiss} />
        </div>
        {record.rc ? (
          <p className="text-12 text-mut">
            {record.source === "rc" ? "RC ลงแทน" : "RC แก้เวลา"} · {record.rc.by} · {record.rc.note}
          </p>
        ) : null}
      </div>
      <EditOnly>
        <span className="flex flex-none gap-1 self-start">
          <button type="button" onClick={() => setEditing(true)} className="btn-ghost px-2 py-1 text-12">
            แก้เวลา
          </button>
          <button
            type="button"
            onClick={remove}
            title="ลบเคลียร์ ให้ลงใหม่"
            aria-label="ลบการลงเวลา"
            className="btn-ghost px-2 py-1 text-12 text-alert"
          >
            <Trash2 size={13} aria-hidden />
          </button>
        </span>
      </EditOnly>
    </section>
  );
}
