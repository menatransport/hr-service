"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Loader2, Plus, Trash2 } from "lucide-react";

import { CheckboxGroupField, NativeSelectField, NumberField, TextField } from "@/components/ui/field";
import { DataError } from "@/components/ui/data-error";
import { ModalShell } from "@/components/ui/modal-shell";
import { requestJson } from "@/lib/http";
import { runAction } from "@/lib/swal";
import { thaiShortDateTime } from "@/app/recruitment/_lib/hr-documents";
import { EvalQuestions } from "@/app/recruitment/_components/eval-form";
import {
  EVAL_LEVELS,
  EVAL_TAGS,
  KIND_LABEL,
  LEVEL_DOT,
  LEVEL_LABEL,
  TAG_LABEL,
  newEvalKey,
  visibleQuestions,
  type EvalAnswers,
  type EvalFormState,
  type EvalKind,
  type EvalLevel,
  type EvalOption,
  type EvalQuestion,
  type EvalTag,
} from "@/app/recruitment/_lib/trainee-eval";

/**
 * แก้ชุดคำถามแบบประเมินฝึกงาน — **ร่าง → ดูตัวอย่าง → เผยแพร่ v{n+1}** (canvas artboard 6 · Bew 1 ธ.ค. 2569)
 *
 * - แก้ได้: ข้อความ · ตัวเลือก (เพิ่ม/เรียง/ปิด) · บังคับตอบ · เปิด/ปิดข้อ · ระดับของแต่ละตัวเลือก · tag
 * - ข้อ/ตัวเลือกที่เคยเผยแพร่ **ลบไม่ได้ (ปิดแทน) และเปลี่ยนชนิดไม่ได้** — คำตอบเก่ายังอ้าง key/id เดิม
 *   (เซิร์ฟเวอร์ตรวจซ้ำใน `cleanQuestions()`) · ข้อที่เพิ่งเพิ่มในร่างลบได้
 * - ร่างไม่กระทบคนที่กำลังกรอก · ตัวอย่างใช้ `EvalQuestions` ตัวเดียวกับหน้าคนขับ
 */
export function TraineeEvalFormEditor({
  onClose,
  onPublished,
}: {
  onClose: () => void;
  onPublished: (version: number) => void;
}) {
  const [state, setState] = useState<EvalFormState | null>(null);
  const [error, setError] = useState("");
  const [questions, setQuestions] = useState<EvalQuestion[]>([]);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<EvalAnswers>({});
  const [busy, setBusy] = useState(false);

  function load(next: EvalFormState) {
    setState(next);
    setQuestions(structuredClone(next.draft?.questions ?? next.published.questions));
    setDirty(false);
  }

  useEffect(() => {
    let alive = true;
    requestJson<EvalFormState>("/api/recruitment/trainee-evals/form", {}, "โหลดชุดคำถามไม่สำเร็จ")
      .then((s) => alive && load(s))
      .catch((err) => alive && setError(err instanceof Error ? err.message : "โหลดชุดคำถามไม่สำเร็จ"));
    return () => {
      alive = false;
    };
  }, []);

  const publishedKeys = new Set(state?.published.questions.map((q) => q.key) ?? []);
  const publishedOptions = new Set(state?.published.questions.flatMap((q) => q.options.map((o) => `${q.key}:${o.id}`)) ?? []);

  function edit(i: number, patch: Partial<EvalQuestion>) {
    setQuestions((prev) => prev.map((q, j) => (j === i ? { ...q, ...patch } : q)));
    setDirty(true);
  }
  function editOption(i: number, j: number, patch: Partial<EvalOption>) {
    edit(i, { options: questions[i].options.map((o, k) => (k === j ? { ...o, ...patch } : o)) });
  }
  function move<T>(list: T[], from: number, to: number): T[] {
    if (to < 0 || to >= list.length) return list;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
  }

  async function save(publish: boolean) {
    setBusy(true);
    const saved = dirty || !state?.draft
      ? await runAction({
          run: () =>
            requestJson<EvalFormState>(
              "/api/recruitment/trainee-evals/form/draft",
              { method: "PUT", body: { questions } },
              "บันทึกร่างไม่สำเร็จ",
            ),
          success: publish ? false : "บันทึกร่างแล้ว",
          failureTitle: "บันทึกร่างไม่สำเร็จ",
        })
      : ({ status: "done", data: state } as const);
    if (saved.status !== "done") return setBusy(false);
    load(saved.data);
    if (!publish) return setBusy(false);

    const version = saved.data.draft?.version ?? 0;
    const out = await runAction({
      confirm: {
        title: `เผยแพร่ชุดคำถาม v${version}?`,
        text: "ลิงก์ทุกอันใช้ชุดนี้ทันที · คำตอบเก่ายังอ่านตามชุดเดิมของมัน",
        confirmText: "เผยแพร่",
      },
      run: () =>
        requestJson<EvalFormState>("/api/recruitment/trainee-evals/form/publish", { method: "POST" }, "เผยแพร่ไม่สำเร็จ"),
      success: `เผยแพร่ v${version} แล้ว`,
      failureTitle: "เผยแพร่ไม่สำเร็จ",
    });
    setBusy(false);
    if (out.status === "done") {
      load(out.data);
      onPublished(out.data.published.version);
    }
  }

  async function discard() {
    const out = await runAction({
      confirm: { title: "ทิ้งร่าง?", text: "กลับไปใช้ชุดที่เผยแพร่ล่าสุด", confirmText: "ทิ้งร่าง", tone: "warn" },
      run: () => requestJson<EvalFormState>("/api/recruitment/trainee-evals/form/draft", { method: "DELETE" }, "ทิ้งร่างไม่สำเร็จ"),
      success: "ทิ้งร่างแล้ว",
    });
    if (out.status === "done") load(out.data);
  }

  const nextVersion = state?.draft?.version ?? (state ? Math.max(...state.versions.map((v) => v.version), 0) + 1 : 0);

  return (
    <ModalShell
      title="ชุดคำถามแบบประเมินฝึกงาน"
      subtitle={
        state ? (
          <span className="text-12 text-mut">
            ใช้อยู่ v{state.published.version} · {state.published.publishedBy} · {thaiShortDateTime(state.published.publishedAt)}
            {state.draft || dirty ? ` · กำลังแก้ร่าง v${nextVersion}` : ""}
          </span>
        ) : undefined
      }
      onClose={onClose}
      width="1240px"
      tone="plain"
      footer={
        <>
          {state?.draft ? (
            <button type="button" onClick={discard} disabled={busy} className="btn-ghost mr-auto px-3 py-2 text-13">
              ทิ้งร่าง
            </button>
          ) : (
            <span className="mr-auto" />
          )}
          <button type="button" onClick={onClose} className="btn-sec px-4 py-2 text-13">
            ปิด
          </button>
          <button
            type="button"
            onClick={() => save(false)}
            disabled={busy || !state || !dirty}
            className="btn-sec px-4 py-2 text-13 disabled:opacity-50"
          >
            บันทึกร่าง
          </button>
          <button
            type="button"
            onClick={() => save(true)}
            disabled={busy || !state || (!dirty && !state.draft)}
            className="btn-pri flex items-center gap-1.5 px-4 py-2 text-13 disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
            เผยแพร่ v{nextVersion}
          </button>
        </>
      }
    >
      {error ? (
        <DataError title="โหลดชุดคำถามไม่สำเร็จ" envKey="MONGO_URI" message={error} />
      ) : !state ? (
        <p className="flex items-center gap-2 py-8 text-13 text-mut">
          <Loader2 size={16} className="animate-spin" aria-hidden />
          กำลังโหลด…
        </p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <ol className="flex flex-col gap-3">
            {questions.map((q, i) => {
              const locked = publishedKeys.has(q.key);
              return (
                <li
                  key={q.key}
                  className={`flex flex-col gap-3 rounded-box border p-3.5 ${q.active ? "border-line bg-base-100" : "border-dashed border-line bg-base-200/60"}`}
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-8 w-5 flex-none text-right text-12-5 font-semibold text-mut tabular-nums">{i + 1}</span>
                    <TextField
                      id={`q-${q.key}-label`}
                      label="คำถาม"
                      value={q.label}
                      onChange={(v) => edit(i, { label: v })}
                      className="min-w-0 flex-1"
                    />
                    <div className="w-40 flex-none">
                      <NativeSelectField
                        id={`q-${q.key}-kind`}
                        label="ชนิด"
                        value={q.kind}
                        readOnly={locked}
                        onChange={(v) => edit(i, { kind: v as EvalKind, options: v === "text" ? [] : q.options })}
                        options={(Object.keys(KIND_LABEL) as EvalKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-7 text-12-5">
                    <CheckboxGroupField
                      id={`q-${q.key}-flags`}
                      label="ตัวเลือกของข้อ"
                      srLabel
                      optional
                      value={[q.required ? "required" : "", q.trend ? "trend" : ""].filter(Boolean)}
                      onToggle={(v) => edit(i, v === "required" ? { required: !q.required } : { trend: !q.trend })}
                      options={[
                        { value: "required", label: "บังคับตอบ" },
                        ...(q.kind === "single" ? [{ value: "trend", label: "จับ “ลดลงจากเมื่อวาน”" }] : []),
                      ]}
                    />
                    {q.kind === "multi" ? (
                      <div className="w-44">
                        <NumberField
                          id={`q-${q.key}-watch`}
                          label="เลือก ≥ กี่ข้อ = เฝ้าดู"
                          optional
                          value={q.watchAt ?? null}
                          onChange={(v) => edit(i, { watchAt: v ?? undefined })}
                        />
                      </div>
                    ) : null}
                    {q.kind === "text" ? (
                      <div className="w-48">
                        <NativeSelectField
                          id={`q-${q.key}-answered`}
                          label="พิมพ์มา = ระดับ"
                          value={q.answeredLevel ?? "ok"}
                          onChange={(v) => edit(i, { answeredLevel: v as EvalLevel })}
                          options={EVAL_LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
                        />
                      </div>
                    ) : null}
                    <span className="ml-auto flex items-center gap-1">
                      <IconBtn label="เลื่อนขึ้น" onClick={() => (setQuestions(move(questions, i, i - 1)), setDirty(true))}>
                        <ArrowUp size={14} />
                      </IconBtn>
                      <IconBtn label="เลื่อนลง" onClick={() => (setQuestions(move(questions, i, i + 1)), setDirty(true))}>
                        <ArrowDown size={14} />
                      </IconBtn>
                      {locked ? (
                        <IconBtn label={q.active ? "ปิดข้อนี้" : "เปิดข้อนี้"} onClick={() => edit(i, { active: !q.active })}>
                          {q.active ? <EyeOff size={14} /> : <Eye size={14} />}
                        </IconBtn>
                      ) : (
                        <IconBtn label="ลบข้อนี้" onClick={() => (setQuestions(questions.filter((_, j) => j !== i)), setDirty(true))}>
                          <Trash2 size={14} />
                        </IconBtn>
                      )}
                    </span>
                  </div>

                  {q.kind === "text" ? null : (
                    <ul className="flex flex-col gap-1.5 pl-7">
                      {q.options.map((o, j) => {
                        const oLocked = publishedOptions.has(`${q.key}:${o.id}`);
                        return (
                          <li key={o.id} className={`flex flex-wrap items-center gap-2 ${o.active ? "" : "opacity-55"}`}>
                            <TextField
                              id={`o-${q.key}-${o.id}`}
                              label={`ตัวเลือก ${j + 1}`}
                              srLabel
                              value={o.label}
                              onChange={(v) => editOption(i, j, { label: v })}
                              className="min-w-40 flex-1"
                            />
                            <div className="w-32">
                              <NativeSelectField
                                id={`o-${q.key}-${o.id}-level`}
                                label="ระดับ"
                                srLabel
                                value={o.level}
                                onChange={(v) => editOption(i, j, { level: v as EvalLevel })}
                                options={EVAL_LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
                              />
                            </div>
                            <span className={`size-2 flex-none rounded-full ${LEVEL_DOT[o.level]}`} aria-hidden />
                            <CheckboxGroupField
                              id={`o-${q.key}-${o.id}-tags`}
                              label="tag"
                              srLabel
                              optional
                              value={o.tags ?? []}
                              onToggle={(t) => {
                                const tags = o.tags?.includes(t as EvalTag)
                                  ? o.tags.filter((x) => x !== t)
                                  : [...(o.tags ?? []), t as EvalTag];
                                editOption(i, j, { tags: tags.length ? tags : undefined });
                              }}
                              options={EVAL_TAGS.filter((t) => q.kind === "multi" || t !== "none").map((t) => ({
                                value: t,
                                label: TAG_LABEL[t],
                              }))}
                            />
                            <span className="flex items-center gap-0.5">
                              <IconBtn label="เลื่อนขึ้น" onClick={() => edit(i, { options: move(q.options, j, j - 1) })}>
                                <ArrowUp size={13} />
                              </IconBtn>
                              <IconBtn label="เลื่อนลง" onClick={() => edit(i, { options: move(q.options, j, j + 1) })}>
                                <ArrowDown size={13} />
                              </IconBtn>
                              {oLocked ? (
                                <IconBtn
                                  label={o.active ? "ปิดตัวเลือกนี้" : "เปิดตัวเลือกนี้"}
                                  onClick={() => editOption(i, j, { active: !o.active })}
                                >
                                  {o.active ? <EyeOff size={13} /> : <Eye size={13} />}
                                </IconBtn>
                              ) : (
                                <IconBtn label="ลบตัวเลือกนี้" onClick={() => edit(i, { options: q.options.filter((_, k) => k !== j) })}>
                                  <Trash2 size={13} />
                                </IconBtn>
                              )}
                            </span>
                          </li>
                        );
                      })}
                      <li>
                        <button
                          type="button"
                          onClick={() =>
                            edit(i, { options: [...q.options, { id: newEvalKey(), label: "", level: "ok", active: true }] })
                          }
                          className="btn-ghost flex items-center gap-1 px-2 py-1 text-12"
                        >
                          <Plus size={13} aria-hidden />
                          เพิ่มตัวเลือก
                        </button>
                      </li>
                    </ul>
                  )}
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => {
                  setQuestions([
                    ...questions,
                    {
                      key: newEvalKey(),
                      label: "",
                      kind: "single",
                      required: true,
                      active: true,
                      options: [
                        { id: newEvalKey(), label: "", level: "ok", active: true },
                        { id: newEvalKey(), label: "", level: "ok", active: true },
                      ],
                    },
                  ]);
                  setDirty(true);
                }}
                className="btn-sec flex items-center gap-1.5 px-3 py-2 text-13"
              >
                <Plus size={14} aria-hidden />
                เพิ่มคำถาม
              </button>
            </li>
          </ol>

          <aside className="flex flex-col gap-3 lg:sticky lg:top-0 lg:self-start">
            <h3 className="text-12-5 font-semibold text-mut">ตัวอย่างบนมือถือ</h3>
            <div className="max-h-[60vh] overflow-y-auto rounded-box border border-line bg-canvas p-3">
              <EvalQuestions
                idPrefix="preview"
                questions={visibleQuestions(questions)}
                answers={preview}
                onChange={(k, v) => setPreview((p) => ({ ...p, [k]: v }))}
              />
            </div>
            <section className="flex flex-col gap-1 text-12">
              <h3 className="font-semibold text-mut">ประวัติเวอร์ชัน</h3>
              <ul className="flex flex-col gap-0.5">
                {state.versions.map((v) => (
                  <li key={v.version} className="flex justify-between gap-2 text-mut">
                    <span className={v.version === state.published.version ? "font-semibold text-ink" : ""}>
                      v{v.version}
                      {v.status === "legacy" ? " · Google Form เดิม" : ""}
                    </span>
                    <span className="truncate">
                      {v.publishedBy} · {thaiShortDateTime(v.publishedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </ModalShell>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-7 cursor-pointer items-center justify-center rounded-selector text-mut transition-colors hover:bg-base-200 hover:text-ink"
    >
      {children}
    </button>
  );
}
