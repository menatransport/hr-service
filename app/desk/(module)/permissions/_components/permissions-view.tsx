"use client";

import { useEffect, useMemo, useState } from "react";
import { History } from "lucide-react";

import { PageHead } from "@/components/desk/page-head";
import { SearchField, Select } from "@/components/ui/field";
import { Directory, affectedPeople, audiences, diffGrants, type Draft } from "@/lib/access/directory";
import { BANDS, allows, lookup, withGrant, type Grants } from "@/lib/access/model";
import type { AccessOverview } from "@/lib/access/overview";
import { ACCESS_PAGES, type Level } from "@/lib/access/pages";
import { requestJson } from "@/lib/http";
import { runAction } from "@/lib/swal";

import { PageTable } from "./page-table";
import { AudiencePanel, LogPanel, ReviewPanel } from "./panels";
import { UnitTree } from "./unit-tree";

/**
 * กำหนดสิทธิ์ — จบในหน้าเดียว: เลือกหน่วยงาน/พนักงานทางซ้าย ตั้งระดับรายหน้าทางขวา
 * แก้ได้หลายหน่วยแล้วบันทึกครั้งเดียว · กฎเดียวกับเซิร์ฟเวอร์ (`lib/access/model.ts`)
 */

type Filter = "all" | "own" | "none";
type Panel = { kind: "log" } | { kind: "review" } | { kind: "who"; page: string } | null;

const GROUPS = [...new Set(ACCESS_PAGES.map((p) => p.group))];

export function PermissionsView({ data, myEmployeeId }: { data: AccessOverview; myEmployeeId: string }) {
  const dir = useMemo(() => new Directory(data.org, data.people), [data.org, data.people]);
  const [saved, setSaved] = useState({ version: data.version, grants: data.grants });
  const [draft, setDraft] = useState<Grants>(data.grants);
  const [sel, setSel] = useState("all");
  const [band, setBand] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [panel, setPanel] = useState<Panel>(null);
  const [saving, setSaving] = useState(false);

  const readOnly = !data.canManage;
  const isPerson = sel.startsWith("emp:");
  const key = band && !isPerson ? `${sel}|${band}` : sel;
  const own = draft[key] ?? {};

  const audience = useMemo(() => audiences(dir, draft), [dir, draft]);
  const counts = useMemo(() => new Map([...audience].map(([id, list]) => [id, list.length])), [audience]);
  const changes = useMemo(() => diffGrants(dir, saved.grants, draft), [dir, saved.grants, draft]);
  const affected = useMemo(() => affectedPeople(dir, saved.grants, draft), [dir, saved.grants, draft]);
  const locked = dir.people.has(myEmployeeId) && !allows(draft, dir.chain(`emp:${myEmployeeId}`), "permissions:manage");
  const dirty = changes.length > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const pick = (next: string, nextBand = "") => {
    setSel(next);
    setBand(nextBand);
    setPanel(null);
  };
  const set = (values: { page: string; level: Level | null }[]) =>
    setDraft((prev) => values.reduce((g, v) => withGrant(g, dir.chain(key), v.page, v.level), prev));

  /** คัดลอก “ผลที่ได้จริง” ของต้นทาง — ค่าที่ตรงกับชั้นบนของปลายทางไม่ถูกเก็บซ้ำ */
  const copyFrom = (source: string) => {
    const chain = dir.chain(source.startsWith("emp:") || !band ? source : `${source}|${band}`);
    set(ACCESS_PAGES.map((p) => ({ page: p.id, level: lookup(draft, chain, p.id).level })));
  };
  const undo = (c: Draft) =>
    setDraft((prev) => {
      const row = { ...prev[c.key] };
      if (c.saved === null) delete row[c.page];
      else row[c.page] = c.saved;
      const next = { ...prev, [c.key]: row };
      if (!Object.keys(row).length) delete next[c.key];
      return next;
    });

  /* ระหว่างบันทึกแก้ต่อไม่ได้ (`fieldset disabled`) — ผลจากเซิร์ฟเวอร์จะมาแทนทั้งชุด */
  const save = async () => {
    setSaving(true);
    const out = await runAction({
      run: () =>
        requestJson<{ version: number; grants: Grants }>("/api/access", {
          method: "PUT",
          body: { version: saved.version, changes: changes.map(({ key: k, page, level }) => ({ key: k, page, level })) },
        }),
      success: "บันทึกสิทธิ์แล้ว",
      failureTitle: "บันทึกไม่สำเร็จ",
    });
    setSaving(false);
    if (out.status !== "done") return;
    setSaved(out.data);
    setDraft(out.data.grants);
    setPanel(null);
  };

  const q = query.trim().toLowerCase();
  const orphans = ACCESS_PAGES.filter((p) => !counts.get(p.id)).length;
  const visible = ACCESS_PAGES.filter(
    (p) =>
      (!q || p.label.toLowerCase().includes(q)) &&
      (filter === "all" || (filter === "own" ? own[p.id] !== undefined : !counts.get(p.id))),
  );
  const filters: [Filter, string, number][] = [
    ["all", "ทุกหน้า", ACCESS_PAGES.length],
    ["own", "กำหนดเอง", Object.keys(own).length],
    ["none", "ยังไม่มีใครเห็น", orphans],
  ];
  const person = isPerson ? dir.people.get(sel.slice(4)) : undefined;
  const sub = isPerson
    ? person
      ? `${dir.departmentName(person.departmentId)} · ${BANDS[person.band - 1].label} ${BANDS[person.band - 1].short} · ${person.employeeId}`
      : "พ้นสภาพแล้ว"
    : `${dir.members(key).length} คน`;

  return (
    <div className="flex flex-col gap-5 pb-6">
      <PageHead
        title="กำหนดสิทธิ์"
        actions={
          <button type="button" onClick={() => setPanel({ kind: "log" })} className="btn-sec flex items-center gap-2 px-4 py-2 text-13">
            <History size={15} aria-hidden />
            ประวัติการแก้ไข
          </button>
        }
      />
      {!data.active ? (
        <p role="status" className="chip-wait rounded-field border border-(--chip-line) bg-(--chip-bg) px-3.5 py-2.5 text-13 text-(--chip-ink)">
          ระบบยังใช้สิทธิ์ชุดเดิม — หน้านี้แสดงสิทธิ์ปัจจุบัน แก้ไขได้หลังย้ายข้อมูล
        </p>
      ) : null}

      <div className="grid gap-7 lg:grid-cols-[280px_minmax(0,1fr)]">
        <UnitTree dir={dir} grants={draft} sel={sel} onPick={(next) => pick(next)} />

        <section aria-label={`สิทธิ์ของ ${dir.name(sel)}`} className="min-w-0">
          <fieldset disabled={saving} className="contents">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-17 font-semibold">{dir.name(sel)}</h2>
              <p className="text-13 text-mut">{sub}</p>
            </div>
            {!readOnly ? (
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value=""
                  onChange={(v) => v && copyFrom(v)}
                  label="คัดลอกสิทธิ์จากหน่วยงานหรือพนักงานอื่น"
                  placeholder="คัดลอกสิทธิ์จาก"
                  searchable
                  className="w-52"
                  groups={[
                    { label: "ฝ่าย", options: dir.org.filter((d) => d.id).map((d) => ({ value: `div:${d.id}`, label: d.name })) },
                    { label: "แผนก", options: dir.org.flatMap((d) => d.departments.map((x) => ({ value: `dept:${x.id}`, label: x.name }))) },
                    { label: "พนักงาน", options: data.people.map((p) => ({ value: `emp:${p.employeeId}`, label: p.name })) },
                  ].map((g) => ({ ...g, options: g.options.filter((o) => o.value !== sel) }))}
                />
                <button
                  type="button"
                  disabled={!Object.keys(own).length}
                  onClick={() => set(Object.keys(own).map((page) => ({ page, level: null })))}
                  className="btn-sec px-4 py-2 text-13 disabled:opacity-50"
                >
                  คืนค่าทั้งหมด
                </button>
              </div>
            ) : null}
          </div>

          {!isPerson ? (
            <div role="group" aria-label="ระดับพนักงาน" className="mt-4 flex flex-wrap gap-1 rounded-box bg-base-200 p-1">
              {[{ value: "", label: "ทุกระดับ", short: "" }, ...BANDS.map((b) => ({ value: String(b.band), label: b.label, short: b.short }))].map((b) => (
                <button
                  key={b.value}
                  type="button"
                  aria-pressed={band === b.value}
                  onClick={() => setBand(b.value)}
                  className={`min-h-10 flex-[1_1_112px] rounded-field border px-2.5 text-13 transition-colors ${
                    band === b.value ? "border-line-strong bg-base-100 font-semibold text-primary" : "border-transparent text-ink hover:bg-base-100/60"
                  }`}
                >
                  {b.label} {b.short ? <span className="text-12 font-normal text-mut">{b.short}</span> : null}
                </button>
              ))}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <SearchField value={query} onChange={setQuery} label="ค้นหาหน้า" placeholder="ค้นหาหน้า" className="min-w-0 flex-[1_1_200px] sm:max-w-75" />
            <div role="group" aria-label="กรองหน้า" className="flex flex-wrap gap-1">
              {filters.map(([id, label, n]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={`min-h-10 border-b-2 px-3 text-13 ${
                    filter === id ? "border-primary font-semibold text-primary" : "border-transparent text-ink hover:bg-base-200"
                  }`}
                >
                  {label} <span className="tabular-nums">{n}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-6">
            {GROUPS.map((group) => {
              const pages = visible.filter((p) => p.group === group);
              return pages.length ? (
                <PageTable
                  key={group}
                  group={group}
                  pages={pages}
                  dir={dir}
                  grants={draft}
                  unitKey={key}
                  counts={counts}
                  readOnly={readOnly}
                  onSet={set}
                  onReset={(page) => set([{ page, level: null }])}
                  onWho={(page) => setPanel({ kind: "who", page })}
                />
              ) : null;
            })}
            {!visible.length ? <p className="py-10 text-center text-13 text-mut">ไม่มีหน้าที่ตรงกับตัวกรอง</p> : null}
          </div>

          <div aria-live="polite" className="sticky bottom-3 z-10 mt-6">
            {dirty ? (
              <div className="elev-pop flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-box border border-line-strong bg-base-100 py-3 pr-3 pl-4">
                <div className="flex-[1_1_200px]">
                  <p className="text-13-5 font-semibold">แก้ไข {changes.length} รายการ</p>
                  <p className={`text-12 ${locked ? "font-medium text-warning" : "text-mut"}`}>
                    {locked ? "บันทึกไม่ได้ — คุณจะจัดการหน้ากำหนดสิทธิ์ไม่ได้อีก" : `มีผลกับ ${affected} คน`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setDraft(saved.grants)} disabled={saving} className="btn-ghost px-4 py-2 text-13">
                    ยกเลิก
                  </button>
                  <button type="button" onClick={() => setPanel({ kind: "review" })} className="btn-sec px-4 py-2 text-13">
                    ดูรายการ
                  </button>
                  <button type="button" onClick={save} disabled={locked || saving} className="btn-pri px-4 py-2 text-13 font-medium disabled:opacity-50">
                    {saving ? "กำลังบันทึก…" : "บันทึก"}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
          </fieldset>
        </section>
      </div>

      {panel?.kind === "log" ? <LogPanel dir={dir} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "review" ? <ReviewPanel dir={dir} changes={changes} onUndo={undo} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "who" ? (
        <AudiencePanel
          dir={dir}
          page={panel.page}
          audience={audience.get(panel.page) ?? []}
          personal={new Set(Object.keys(draft).filter((k) => k.startsWith("emp:") && draft[k][panel.page] !== undefined).map((k) => k.slice(4)))}
          onOpen={pick}
          onClose={() => setPanel(null)}
        />
      ) : null}
    </div>
  );
}
