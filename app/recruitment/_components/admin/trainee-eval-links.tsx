"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Link2, Link2Off, MessageCircle, Settings2 } from "lucide-react";

import { CheckboxGroupField } from "@/components/ui/field";
import { ModalShell } from "@/components/ui/modal-shell";
import { requestJson } from "@/lib/http";
import { runAction, toastError, toastSuccess, alertWarning } from "@/lib/swal";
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
 * รายชื่อ = คนขั้นฝึกงานที่ผูกคำขอสรรหาแล้ว · สถานะวันนี้ (ส่งแล้ว/ยังไม่ส่ง) · ต่อคน: คัดลอก · LINE · ยกเลิก ·
 * เลือกหลายคน → ออกลิงก์ (มีแล้ว = อันเดิม) → “คัดลอกข้อความรวม” ไปวางกลุ่มไลน์ทีเดียว
 */
export function TraineeEvalLinks({
  people,
  data,
  onClose,
  onLinks,
  onRevoked,
  onEditForm,
}: {
  people: TraineePerson[];
  data: EvalBoardData;
  onClose: () => void;
  onLinks: (links: EvalLinkView[]) => void;
  onRevoked: (requisitionId: string) => void;
  onEditForm: () => void;
}) {
  /* คนที่ไม่มีคำขอจริง (`code` ว่าง — `id` เป็นใบสมัคร) ออกลิงก์ไม่ได้ */
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return people.filter((p) => p.code && !seen.has(p.id) && seen.add(p.id));
  }, [people]);
  const [picked, setPicked] = useState<string[]>(() => rows.filter((p) => !data.links.has(p.id)).map((p) => p.id));
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");

  const url = (token: string) => `${window.location.origin}${evalPath(token)}`;
  const today = data.today;

  async function issue() {
    if (!picked.length) return;
    setBusy(true);
    const out = await runAction({
      run: () =>
        requestJson<{ links: EvalLinkView[]; skipped: string[] }>(
          "/api/recruitment/trainee-evals/links",
          { method: "POST", body: { requisitionIds: picked } },
          "ออกลิงก์ไม่สำเร็จ",
        ),
      success: false,
      failureTitle: "ออกลิงก์ไม่สำเร็จ",
    });
    setBusy(false);
    if (out.status !== "done") return;
    onLinks(out.data.links);
    if (out.data.skipped.length) {
      void alertWarning("บางคนไม่ได้อยู่ขั้นฝึกงานแล้ว", `ข้าม: ${out.data.skipped.join(", ")}`);
    } else {
      void toastSuccess(`ลิงก์พร้อม ${out.data.links.length} คน`);
    }
  }

  async function revoke(p: TraineePerson, token: string) {
    const out = await runAction({
      confirm: {
        title: `ยกเลิกลิงก์ของ ${p.name}?`,
        text: "ลิงก์เดิมจะเปิดไม่ได้ทันที · คำตอบที่ส่งมาแล้วยังอยู่ · ออกลิงก์ใหม่ได้ภายหลัง",
        confirmText: "ยกเลิกลิงก์",
        tone: "danger",
      },
      run: () =>
        requestJson(`/api/recruitment/trainee-evals/links/${encodeURIComponent(token)}`, { method: "DELETE" }, "ยกเลิกไม่สำเร็จ"),
      success: "ยกเลิกลิงก์แล้ว",
      failureTitle: "ยกเลิกไม่สำเร็จ",
    });
    if (out.status === "done") onRevoked(p.id);
  }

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
            className="btn-sec flex items-center gap-1.5 px-3.5 py-2 text-13 disabled:opacity-50"
          >
            {copied === "bulk" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
            คัดลอกข้อความรวม ({withLinks.length})
          </button>
          <button
            type="button"
            onClick={issue}
            disabled={busy || !picked.length}
            className="btn-pri flex items-center gap-1.5 px-4 py-2 text-13 disabled:opacity-50"
          >
            <Link2 size={14} aria-hidden />
            ออกลิงก์ ({picked.length})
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
                    {state === "missing" ? "วันนี้ยังไม่ส่ง" : state ? `ส่งแล้ว · ${LEVEL_LABEL[state]}` : "ยังไม่มีลิงก์"}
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
                      <a
                        href={`https://line.me/R/share?text=${encodeURIComponent(message(p, link.token))}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`ส่งลิงก์ของ ${p.name} ทาง LINE`}
                        className="btn-sec flex items-center gap-1 px-2 py-1 text-12 font-medium text-chat-ink"
                      >
                        <MessageCircle size={13} aria-hidden />
                        LINE
                      </a>
                      <button
                        type="button"
                        onClick={() => revoke(p, link.token)}
                        aria-label={`ยกเลิกลิงก์ของ ${p.name}`}
                        title="ยกเลิกลิงก์"
                        className="btn-ghost flex items-center px-1.5 py-1 text-mut hover:text-alert"
                      >
                        <Link2Off size={13} aria-hidden />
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
