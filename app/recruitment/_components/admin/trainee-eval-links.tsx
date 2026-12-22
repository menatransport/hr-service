"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Download, Settings2 } from "lucide-react";

import { EditOnly } from "@/components/auth/menu-access-provider";
import { ModalShell } from "@/components/ui/modal-shell";
import { toastError } from "@/lib/swal";
import type { TraineePerson } from "@/app/recruitment/_components/admin/trainee-daily-section";
import { LEVEL_CHIP, LEVEL_LABEL } from "@/app/recruitment/_lib/trainee-eval";
import { bangkokTime, dayState, trainLink } from "@/app/recruitment/_lib/trainee-checkin";
import type { EvalBoardData } from "./trainee-eval-board";

/**
 * กล่อง “ลิงก์ประเมิน” — **ลิงก์เดียวทั้งบริษัท** (7 ธ.ค. 2569 แทนลิงก์รายคน) · คัดลอกไปวางกลุ่มไลน์ / QR ติดแพล้นท์
 * คนขับเลือกชื่อตัวเอง → ยืนยันวันเกิด → ลงเวลา (เซลฟี่ + GPS) → ประเมิน · brief `2026-12-07-trainee-checkin-eval.md`
 *
 * ด้านล่าง = สถานะวันนี้ของคนฝึกงานที่ผูกคำขอสรรหา: ยังไม่ลงเวลา / กำลังฝึก / ฝึกเสร็จ + ผลประเมิน
 */
export function TraineeEvalLinks({
  people,
  data,
  onClose,
  onEditForm,
}: {
  people: TraineePerson[];
  data: EvalBoardData;
  onClose: () => void;
  onEditForm: () => void;
}) {
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return people.filter((p) => p.code && !seen.has(p.id) && seen.add(p.id));
  }, [people]);
  /* กล่องเปิดหลังคลิกเท่านั้น (ไม่เคย render ฝั่ง server) — อ่าน `window` ตอนสร้าง state ได้ */
  const [url] = useState(() => trainLink(window.location.origin));
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const today = data.today;

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 640 }).then(setQr, () => setQr(""));
  }, [url]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toastError("คัดลอกไม่สำเร็จ");
    }
  }

  const checked = rows.filter((p) => data.checkins.get(p.applicationId)?.has(today)).length;

  return (
    <ModalShell
      title="ลิงก์ลงเวลา + ประเมินการฝึกงาน"
      subtitle={
        <span className="flex flex-wrap items-center gap-x-2 text-12 text-mut">
          ลิงก์เดียวสำหรับทุกคน — คนขับเลือกชื่อตัวเอง
          <EditOnly>
            <button type="button" onClick={onEditForm} className="btn-ghost flex items-center gap-1 px-1.5 py-0.5 text-12">
              <Settings2 size={12} aria-hidden />
              ชุดคำถาม v{data.formVersion}
            </button>
          </EditOnly>
        </span>
      }
      onClose={onClose}
      width="760px"
      tone="plain"
      footer={
        <button type="button" onClick={onClose} className="btn-sec ml-auto px-4 py-2 text-13">
          ปิด
        </button>
      }
    >
      <section className="flex flex-wrap items-center gap-5 rounded-field border border-line p-4">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: URL ที่สร้างในเครื่อง
          <img src={qr} alt="QR ลิงก์ลงเวลาฝึกงาน" className="size-32 flex-none rounded-selector border border-line" />
        ) : (
          <span className="size-32 flex-none rounded-selector bg-base-200" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <code className="truncate rounded-selector bg-base-200 px-2.5 py-1.5 text-12-5 text-ink">{url}</code>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className="btn-pri flex items-center gap-1.5 px-4 py-2 text-13">
              {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
              คัดลอกลิงก์
            </button>
            {qr ? (
              <a href={qr} download="qr-ลงเวลาฝึกงาน.png" className="btn-sec flex items-center gap-1.5 px-4 py-2 text-13">
                <Download size={14} aria-hidden />
                ดาวน์โหลด QR
              </a>
            ) : null}
          </div>
          <p className="text-12 text-mut">เปิดจาก LINE แล้วเด้งไป Chrome/Safari เอง (กล้อง + GPS ใช้ได้)</p>
        </div>
      </section>

      <section className="flex flex-col">
        <div className="flex items-center justify-between border-b border-line pb-2 text-12 text-mut">
          <span className="font-medium text-ink">วันนี้</span>
          <span>
            ลงเวลาแล้ว <span className="font-semibold text-ink tabular-nums">{checked}</span>/{rows.length} คน
          </span>
        </div>
        {rows.length === 0 ? (
          <p className="py-10 text-center text-13 text-mut">ไม่มีคนฝึกงานที่ผูกคำขอสรรหา</p>
        ) : (
          <ul className="divide-y divide-line/70">
            {rows.map((p) => {
              const c = data.checkins.get(p.applicationId)?.get(today);
              const record = data.byPerson.get(p.applicationId)?.get(today);
              const level = record ? (record.ack ? "ok" : record.level) : null;
              const state = dayState(c ? { endAt: c.endAt, date: c.date } : null, today);
              return (
                <li key={p.id} className="flex items-center gap-3 py-2 text-13">
                  <span className="min-w-0 flex-1 truncate text-ink">{p.name}</span>
                  <span className="text-12-5 text-mut tabular-nums">
                    {state === "none"
                      ? "ยังไม่ลงเวลา"
                      : state === "training"
                        ? `กำลังฝึก · ${bangkokTime(c!.startAt)}`
                        : `${bangkokTime(c!.startAt)}–${bangkokTime(c!.endAt)}`}
                  </span>
                  <span
                    className={`w-28 rounded-full px-2 text-center text-11-5 leading-5 font-medium whitespace-nowrap ${
                      level ? LEVEL_CHIP[level] : state === "done" ? LEVEL_CHIP.missing : "bg-base-200 text-mut"
                    }`}
                  >
                    {level ? LEVEL_LABEL[level] : state === "done" ? "ยังไม่ประเมิน" : "–"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </ModalShell>
  );
}
