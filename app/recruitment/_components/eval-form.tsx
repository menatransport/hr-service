"use client";

import { CheckboxGroupField, RadioGroupField, TextareaField } from "@/components/ui/field";
import { EVAL_TEXT_MAX, type EvalAnswers, type EvalQuestion } from "@/app/recruitment/_lib/trainee-eval";

/**
 * คำถามของแบบประเมินฝึกงาน — **ตัวเดียวใช้ทั้งหน้าคนขับและตัวอย่างในหน้าแก้ชุดคำถาม**
 * (ท่าเดียวกับ `QuestionField` ของใบสมัคร: ตัวอย่างถูก = ของจริงถูก)
 *
 * แต่ละข้อเป็นการ์ดของตัวเอง · ข้อที่ยังขาดตอนกดส่ง (`missing`) ขอบเป็นสีแจ้งเตือน
 */
export function EvalQuestions({
  questions,
  answers,
  onChange,
  missing,
  idPrefix = "eval",
}: {
  /** ผ่าน `visibleQuestions()` มาแล้ว — ข้อ/ตัวเลือกที่ปิดไม่ถูกส่งมา */
  questions: EvalQuestion[];
  answers: EvalAnswers;
  onChange: (key: string, value: string | string[]) => void;
  missing?: Set<string>;
  idPrefix?: string;
}) {
  return (
    <ol className="flex flex-col gap-3">
      {questions.map((q, i) => {
        const id = `${idPrefix}-${q.key}`;
        const value = answers[q.key];
        const label = `${i + 1}. ${q.label}`;
        const common = { id, label, optional: !q.required, size: "lg" as const };
        const options = q.options.map((o) => ({ value: o.id, label: o.label }));
        const list = Array.isArray(value) ? value : [];

        return (
          <li
            key={q.key}
            className={`rounded-box border bg-base-100 p-4 transition-colors ${
              missing?.has(q.key) ? "border-alert/60" : "border-line"
            }`}
          >
            {q.kind === "single" ? (
              <RadioGroupField
                {...common}
                value={typeof value === "string" ? value : ""}
                onChange={(v) => onChange(q.key, v)}
                options={options}
              />
            ) : q.kind === "multi" ? (
              <CheckboxGroupField
                {...common}
                value={list}
                options={options}
                onToggle={(v) => {
                  /* ตัวเลือก “ไม่มี” (tag `none`) ล้างข้ออื่น · เลือกข้ออื่น = ถอด “ไม่มี” ออก */
                  const none = new Set(q.options.filter((o) => o.tags?.includes("none")).map((o) => o.id));
                  if (list.includes(v)) onChange(q.key, list.filter((x) => x !== v));
                  else if (none.has(v)) onChange(q.key, [v]);
                  else onChange(q.key, [...list.filter((x) => !none.has(x)), v]);
                }}
              />
            ) : (
              <TextareaField
                {...common}
                value={typeof value === "string" ? value : ""}
                onChange={(v) => onChange(q.key, v.slice(0, EVAL_TEXT_MAX))}
                rows={3}
                resize={false}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
