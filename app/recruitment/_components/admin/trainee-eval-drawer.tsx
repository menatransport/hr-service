"use client";

import { useState } from "react";
import { Check, Copy, RotateCcw } from "lucide-react";

import { TextareaField } from "@/components/ui/field";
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
  answerText,
  dayMark,
  evalPath,
  personFlag,
  type EvalRecord,
} from "@/app/recruitment/_lib/trainee-eval";
import { evalReqOf, type EvalBoardData } from "./trainee-eval-board";

/**
 * ลิ้นชักรายคนของแบบประเมินฝึกงาน — เหตุผลธง · แนวโน้ม 14 วัน · คำตอบของวันที่เลือก · [ติดตามแล้ว] + บันทึก
 *
 * คำตอบอ่านจาก **สำเนาคำถาม ณ ตอนตอบ** (`snapshot`) ไม่ใช่ชุดปัจจุบัน — แก้ชุดคำถามทีหลังคำตอบเก่ายังอ่านถูก
 */
export function TraineeEvalDrawer({
  data,
  driver,
  trainingDays,
  onClose,
  onSaved,
}: {
  data: EvalBoardData;
  driver: TraineeBoardDriver;
  trainingDays: Set<string>;
  onClose: () => void;
  onSaved: (record: EvalRecord) => void;
}) {
  const req = evalReqOf(driver);
  const days = data.byReq.get(req) ?? new Map<string, EvalRecord>();
  const list = [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
  const [picked, setPicked] = useState(list[0]?.date ?? "");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const record = days.get(picked);
  const flag = personFlag(list, trainingDays, data.today);
  const link = data.links.get(req);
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

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${evalPath(link.token)}`);
      setCopied(true);
      void toastSuccess("คัดลอกลิงก์แล้ว");
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toastError("คัดลอกไม่สำเร็จ");
    }
  }

  return (
    <ModalShell
      title={driver.name || driver.drivercode}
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
          {link ? (
            <button type="button" onClick={copyLink} className="btn-sec mr-auto flex items-center gap-1.5 px-3 py-2 text-13">
              {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
              คัดลอกลิงก์
            </button>
          ) : (
            <span className="mr-auto text-12 text-mut">ยังไม่มีลิงก์ — ออกได้ที่ปุ่ม “ลิงก์ประเมิน”</span>
          )}
          <button type="button" onClick={onClose} className="btn-sec px-4 py-2 text-13">
            ปิด
          </button>
        </>
      }
    >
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
        <h3 className="text-12-5 font-medium text-mut">14 วันล่าสุด</h3>
        <div className="flex gap-1">
          {fortnight.map((iso) => {
            const mark = dayMark(days.get(iso), trainingDays.has(iso) && Boolean(link), iso, data.today);
            const has = days.has(iso);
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
              </button>
            );
          })}
        </div>
      </section>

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
              return (
                <div key={q.key} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-3 py-2 text-13">
                  <dt className="text-mut">{q.label}</dt>
                  <dd className="text-ink">{text || "–"}</dd>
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
              <button
                type="button"
                onClick={() => ack(false)}
                disabled={saving}
                className="btn-ghost flex flex-none items-center gap-1 px-2 py-1 text-12"
              >
                <RotateCcw size={12} aria-hidden />
                เปิดธงกลับ
              </button>
            </div>
          ) : (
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
          )}
        </section>
      ) : (
        <p className="py-6 text-center text-13 text-mut">ยังไม่มีคำตอบ</p>
      )}
    </ModalShell>
  );
}
