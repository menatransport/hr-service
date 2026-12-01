"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Settings2 } from "lucide-react";

import { CheckboxGroupField } from "@/components/ui/field";
import { ModalShell } from "@/components/ui/modal-shell";
import { requestJson } from "@/lib/http";
import { toastError } from "@/lib/swal";
import type { TraineePerson } from "@/app/recruitment/_components/admin/trainee-daily-section";
import {
  LEVEL_CHIP,
  LEVEL_LABEL,
  evalPath,
  type EvalLinkView,
} from "@/app/recruitment/_lib/trainee-eval";
import type { EvalBoardData } from "./trainee-eval-board";

/**
 * กล่อง “ลิงก์ประเมิน” — RC ส่งลิงก์แบบประเมินฝึกงานรายคนในคลิกเดียว (แทนชีต “เช็คสถานะ” ที่ติ๊กมือ)
 *
 * รายชื่อ = คนขั้นฝึกงานที่ผูกคำขอสรรหาแล้ว · สถานะวันนี้ (ส่งแล้ว/ยังไม่ส่ง) · ต่อคน: คัดลอก ·
 * เลือกหลายคน → “คัดลอกข้อความรวม” ไปวางกลุ่มไลน์ทีเดียว
 *
 * (Bew 1 ธ.ค. 2569) ไม่มีปุ่มออก/ยกเลิกลิงก์ — เปิดกล่องแล้ว **ออกลิงก์ให้คนที่ยังไม่มีเอง**
 * และลิงก์ปิดเองเมื่อพ้นขั้นฝึกงาน (เช็กทุกครั้งที่เปิด/ส่ง) · ปลายทาง DELETE ยังอยู่ไว้ให้ dev ใช้
 */
export function TraineeEvalLinks({
  people,
  data,
  onClose,
  onLinks,
  onEditForm,
}: {
  people: TraineePerson[];
  data: EvalBoardData;
  onClose: () => void;
  onLinks: (links: EvalLinkView[]) => void;
  onEditForm: () => void;
}) {
  /* คนที่ไม่มีคำขอจริง (`code` ว่าง — `id` เป็นใบสมัคร) ออกลิงก์ไม่ได้ */
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return people.filter((p) => p.code && !seen.has(p.id) && seen.add(p.id));
  }, [people]);
  const [picked, setPicked] = useState<string[]>(() => rows.map((p) => p.id));
  const [issuing, setIssuing] = useState(() => rows.some((p) => !data.links.has(p.id)));
  const [copied, setCopied] = useState("");
  const started = useRef(false);

  const url = (token: string) => `${window.location.origin}${evalPath(token)}`;
  const today = data.today;

  /* ออกลิงก์ให้คนที่ยังไม่มีครั้งเดียวตอนเปิด (มีแล้ว = เซิร์ฟเวอร์คืนอันเดิม) · คนที่พ้นขั้นฝึกงานถูกข้ามเงียบ ๆ */
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const missing = rows.filter((p) => !data.links.has(p.id)).map((p) => p.id);
    if (!missing.length) return;
    requestJson<{ links: EvalLinkView[]; skipped: string[] }>(
      "/api/recruitment/trainee-evals/links",
      { method: "POST", body: { requisitionIds: missing } },
      "ออกลิงก์ไม่สำเร็จ",
    )
      .then((out) => onLinks(out.links))
      .catch((e: unknown) => toastError(e instanceof Error ? e.message : "ออกลิงก์ไม่สำเร็จ"))
      .finally(() => setIssuing(false));
  }, [rows, data.links, onLinks]);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(""), 1600);
    } catch {
      toastError("คัดลอกไม่สำเร็จ");
    }
  }

  const message = (p: TraineePerson, token: string) => `${p.name}\nแบบประเมินการฝึกงานประจำวัน\n${url(token)}`;
  const withLinks = rows.filter((p) => picked.includes(p.id) && data.links.has(p.id));
  const bulk = withLinks.map((p) => message(p, data.links.get(p.id)!.token)).join("\n\n");

  return (
    <ModalShell
      title="ลิงก์ประเมินการฝึกงาน"
      subtitle={
        <span className="flex flex-wrap items-center gap-x-2 text-12 text-mut">
          ลิงก์รายคน ใช้ได้จนจบการฝึก
          <button type="button" onClick={onEditForm} className="btn-ghost flex items-center gap-1 px-1.5 py-0.5 text-12">
            <Settings2 size={12} aria-hidden />
            ชุดคำถาม v{data.formVersion}
          </button>
        </span>
      }
      onClose={onClose}
      width="900px"
      tone="plain"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-sec mr-auto px-4 py-2 text-13">
            ปิด
          </button>
          <button
            type="button"
            onClick={() => copy(bulk, "bulk")}
            disabled={!withLinks.length}
            className="btn-pri flex items-center gap-1.5 px-4 py-2 text-13 disabled:opacity-50"
          >
            {copied === "bulk" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
            คัดลอกข้อความรวม ({withLinks.length})
          </button>
        </>
      }
    >
      {rows.length === 0 ? (
        <p className="py-10 text-center text-13 text-mut">ไม่มีคนฝึกงานที่ผูกคำขอสรรหา</p>
      ) : (
        <div className="flex flex-col">
          <div className="flex items-center justify-between border-b border-line pb-2 text-12 text-mut">
            <button
              type="button"
              onClick={() => setPicked(picked.length === rows.length ? [] : rows.map((p) => p.id))}
              className="btn-ghost px-2 py-1 text-12"
            >
              {picked.length === rows.length ? "ไม่เลือกเลย" : "เลือกทั้งหมด"}
            </button>
            <span>{rows.length} คน</span>
          </div>
          <ul className="divide-y divide-line/70">
            {rows.map((p) => {
              const link = data.links.get(p.id);
              const record = data.byReq.get(p.id)?.get(today);
              const state = record ? (record.ack ? "ok" : record.level) : link ? "missing" : null;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                  <CheckboxGroupField
                    id={`eval-pick-${p.id}`}
                    label={p.name}
                    srLabel
                    optional
                    value={picked.includes(p.id) ? ["on"] : []}
                    onToggle={() =>
                      setPicked((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))
                    }
                    options={[{ value: "on", label: p.name }]}
                    className="min-w-0 flex-1"
                  />
                  <span
                    className={`rounded-full px-2 text-11-5 leading-5 font-medium whitespace-nowrap ${
                      state ? LEVEL_CHIP[state] : "bg-base-200 text-mut"
                    }`}
                  >
                    {state === "missing" ? "วันนี้ยังไม่ส่ง" : state ? `ส่งแล้ว · ${LEVEL_LABEL[state]}` : issuing ? "กำลังออกลิงก์…" : "ออกลิงก์ไม่ได้"}
                  </span>
                  {link ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => copy(url(link.token), p.id)}
                        aria-label={`คัดลอกลิงก์ของ ${p.name}`}
                        className="btn-sec flex items-center gap-1 px-2 py-1 text-12"
                      >
                        {copied === p.id ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
                        คัดลอก
                      </button>
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </ModalShell>
  );
}
