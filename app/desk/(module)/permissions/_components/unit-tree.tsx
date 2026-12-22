"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";

import { SearchField } from "@/components/ui/field";
import type { Directory } from "@/lib/access/directory";
import type { Grants } from "@/lib/access/model";

/** รายการซ้าย — ทุกคน · ฝ่าย → แผนก · พนักงานที่มีสิทธิ์เฉพาะคน (ค้นหา = เจอพนักงานทุกคน) */
export function UnitTree({
  dir,
  grants,
  sel,
  onPick,
}: {
  dir: Directory;
  grants: Grants;
  sel: string;
  onPick: (sel: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const q = query.trim().toLowerCase();
  const hit = (text: string) => text.toLowerCase().includes(q);
  const selDivision = sel.startsWith("dept:")
    ? dir.org.find((d) => d.departments.some((x) => `dept:${x.id}` === sel))?.id
    : undefined;

  const toggle = (id: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const divisions = dir.org.flatMap((div) => {
    const all = !q || hit(div.name);
    const matched = q ? div.departments.filter((d) => all || hit(d.name)) : div.departments;
    if (!all && !matched.length) return [];
    return [{ div, departments: q || open.has(div.id) || selDivision === div.id ? matched : [] }];
  });
  const personal = new Set(Object.keys(grants).filter((k) => k.startsWith("emp:")));
  if (sel.startsWith("emp:")) personal.add(sel);
  const people = q
    ? [...dir.people.values()].filter((p) => hit(p.name) || hit(p.employeeId)).map((p) => `emp:${p.employeeId}`)
    : [...personal];

  const row = (key: string, name: string, side: string | number, sub?: string, inset = false) => (
    <button
      key={key}
      type="button"
      aria-current={sel === key || undefined}
      onClick={() => onPick(key)}
      className={`flex min-h-11 w-full min-w-0 items-center justify-between gap-2.5 rounded-field px-2.5 py-1.5 text-left text-13-5 transition-colors ${
        inset ? "pl-9" : ""
      } ${sel === key ? "bg-soft font-semibold text-primary" : "text-ink hover:bg-base-200"}`}
    >
      <span className="min-w-0">
        {name}
        {sub ? <span className="block text-12 font-normal text-mut">{sub}</span> : null}
      </span>
      <span className="flex-none text-12 font-normal text-mut tabular-nums">{side}</span>
    </button>
  );

  return (
    <aside className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-[calc(var(--shell-header-h)+1rem)] lg:max-h-[calc(100dvh-var(--shell-header-h)-2rem)] lg:self-start">
      <SearchField value={query} onChange={setQuery} label="ค้นหาหน่วยงานหรือพนักงาน" placeholder="ค้นหาแผนก ชื่อ หรือรหัส" />
      <nav aria-label="เลือกหน่วยงานหรือพนักงาน" className="flex max-h-64 flex-col gap-px overflow-y-auto lg:max-h-none">
        {!q || hit("ทุกคน") ? row("all", "ทุกคน", dir.people.size) : null}
        {divisions.map(({ div, departments }) => {
          const expanded = departments.length > 0;
          return (
            <div key={div.id}>
              <div className="flex items-center">
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-label={`แผนกใน${div.name}`}
                  onClick={() => toggle(div.id)}
                  className="grid size-8 flex-none place-items-center rounded-field text-mut hover:bg-base-200 hover:text-ink"
                >
                  <ChevronRight size={15} aria-hidden className={`transition-transform ${expanded ? "rotate-90" : ""}`} />
                </button>
                {div.id ? (
                  row(`div:${div.id}`, div.name, dir.members(`div:${div.id}`).length)
                ) : (
                  <span className="px-2.5 text-13-5 text-mut">{div.name}</span>
                )}
              </div>
              {departments.map((d) => row(`dept:${d.id}`, d.name, dir.members(`dept:${d.id}`).length, undefined, true))}
            </div>
          );
        })}
        {people.length ? (
          <>
            <p className="px-2.5 pt-4 pb-1 text-12 font-semibold text-mut">{q ? "พนักงาน" : "สิทธิ์เฉพาะคน"}</p>
            {people.map((key) => {
              const p = dir.people.get(key.slice(4));
              return row(key, dir.name(key), key.slice(4), p ? dir.departmentName(p.departmentId) : "พ้นสภาพแล้ว");
            })}
          </>
        ) : null}
        {q && !divisions.length && !people.length && !hit("ทุกคน") ? (
          <p className="px-2.5 py-2 text-13 text-mut">ไม่พบหน่วยงานหรือพนักงาน</p>
        ) : null}
      </nav>
    </aside>
  );
}
