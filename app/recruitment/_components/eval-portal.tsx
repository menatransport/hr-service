"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, PenLine } from "lucide-react";

import { EvalQuestions } from "@/app/recruitment/_components/eval-form";
import { LightTheme } from "@/app/recruitment/_components/light-theme";
import { requestJson } from "@/lib/http";
import { runAction } from "@/lib/swal";
import { formatThaiDate } from "@/app/recruitment/_lib/drivers/types";
import { thaiShortDateTime } from "@/app/recruitment/_lib/hr-documents";
import {
  defaultEvalDate,
  missingAnswers,
  type EvalAnswers,
  type EvalPortalData,
} from "@/app/recruitment/_lib/trainee-eval";

/**
 * หน้าแบบประเมินฝึกงานรายวันของคนขับ (`/recruitment/eval/{token}`) — มือถือ ไม่ต้องล็อกอิน
 *
 * Bew 1 ธ.ค. 2569: กระชับ น้อยคำ ไม่มี hint ยาว — ชื่อ + ฝึกวันที่ + [เมื่อวาน | วันนี้] แล้วเข้าคำถามเลย
 * · ก่อนเที่ยงเลือก “เมื่อวาน” ไว้ให้ · วันที่ส่งแล้วขึ้น “✓ ส่งแล้ว” พร้อมปุ่มแก้คำตอบ (ส่งซ้ำ = แก้)
 */
export function EvalPortal({ data }: { data: EvalPortalData }) {
  const [date, setDate] = useState(() => defaultEvalDate(data.today, data.yesterday));
  const [saved, setSaved] = useState(data.answers);
  /* คำตอบที่กำลังกรอกแยกต่อวัน — สลับวันไปมาไม่หาย · ตั้งต้นจากที่ส่งไว้แล้ว */
  const [drafts, setDrafts] = useState<Record<string, EvalAnswers>>(() => ({
    [data.today]: data.answers[data.today]?.answers ?? {},
    [data.yesterday]: data.answers[data.yesterday]?.answers ?? {},
  }));
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);

  const answers = drafts[date] ?? {};
  const done = saved[date];
  const showForm = !done || editing[date];

  function change(key: string, value: string | string[]) {
    setDrafts((prev) => ({ ...prev, [date]: { ...prev[date], [key]: value } }));
    if (missing.has(key)) setMissing((prev) => new Set([...prev].filter((k) => k !== key)));
  }

  async function submit() {
    const gaps = missingAnswers(data.form.questions, answers);
    if (gaps.length) {
      setMissing(new Set(gaps.map((q) => q.key)));
      document.getElementById(`eval-${gaps[0].key}`)?.closest("li")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSending(true);
    const out = await runAction({
      run: () =>
        requestJson<{ date: string; updatedAt: string }>(
          `/api/recruitment/public/eval/${data.token}`,
          { method: "POST", body: { date, answers, formVersion: data.form.version } },
          "ส่งไม่สำเร็จ",
        ),
      failureTitle: "ส่งไม่สำเร็จ",
    });
    setSending(false);
    if (out.status !== "done") return;
    setSaved((prev) => ({ ...prev, [date]: { answers, submittedAt: out.data.updatedAt } }));
    setEditing((prev) => ({ ...prev, [date]: false }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="recruit-canvas min-h-dvh">
      <LightTheme />
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-6 pb-28">
        <header className="flex flex-col gap-1">
          <h1 className="text-20 font-semibold text-ink">{data.name}</h1>
          <p className="text-13 text-mut">
            ฝึกวันที่ <span className="font-semibold text-ink tabular-nums">{data.trainingDay[date]}</span>
            {[data.position, data.plant].filter(Boolean).map((v) => ` · ${v}`)}
          </p>
          {data.trainer ? <p className="text-12-5 text-mut">ครูฝึก {data.trainer}</p> : null}
        </header>

        <div role="group" aria-label="รายงานของวัน" className="grid grid-cols-2 gap-1 rounded-field bg-base-200 p-1">
          {[data.yesterday, data.today].map((iso) => {
            const on = iso === date;
            return (
              <button
                key={iso}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setDate(iso);
                  setMissing(new Set());
                }}
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-selector px-3 py-2.5 text-13 transition-colors ${
                  on ? "bg-base-100 font-semibold text-ink shadow-sm" : "text-mut hover:text-ink"
                }`}
              >
                {iso === data.today ? "วันนี้" : "เมื่อวาน"}
                <span className="text-12 font-normal text-mut">{formatThaiDate(iso).replace(/ \d{4}$/, "")}</span>
                {saved[iso] ? <CheckCircle2 size={14} aria-label="ส่งแล้ว" className="text-success" /> : null}
              </button>
            );
          })}
        </div>

        {showForm ? (
          <>
            <EvalQuestions questions={data.form.questions} answers={answers} onChange={change} missing={missing} />
            {missing.size ? (
              <p role="alert" className="text-13 text-alert">
                ยังไม่ได้ตอบ {missing.size} ข้อ
              </p>
            ) : null}
            <div className="fixed inset-x-0 bottom-0 border-t border-line bg-base-100/95 px-4 py-3 backdrop-blur">
              <div className="mx-auto flex max-w-md gap-2">
                {done ? (
                  <button
                    type="button"
                    onClick={() => setEditing((prev) => ({ ...prev, [date]: false }))}
                    className="btn-sec px-4 py-3 text-sm"
                  >
                    ยกเลิก
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={submit}
                  disabled={sending}
                  className="btn-pri flex flex-1 items-center justify-center gap-2 py-3 text-sm font-semibold disabled:opacity-60"
                >
                  {sending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
                  {done ? "บันทึกการแก้ไข" : "ส่ง"}
                </button>
              </div>
            </div>
          </>
        ) : (
          <section className="flex flex-col items-center gap-3 rounded-box border border-line bg-base-100 px-5 py-10 text-center">
            <CheckCircle2 size={40} strokeWidth={1.6} className="text-success" aria-hidden />
            <h2 className="text-16 font-semibold">ส่งแล้ว</h2>
            <p className="text-13 text-mut">
              {date === data.today ? "วันนี้" : "เมื่อวาน"} · {thaiShortDateTime(done.submittedAt)}
            </p>
            <button
              type="button"
              onClick={() => {
                setDrafts((prev) => ({ ...prev, [date]: done.answers }));
                setEditing((prev) => ({ ...prev, [date]: true }));
              }}
              className="btn-sec mt-1 flex items-center gap-1.5 px-4 py-2 text-13"
            >
              <PenLine size={14} aria-hidden />
              แก้คำตอบ
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
