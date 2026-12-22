"use client";

import { useEffect, useMemo, useState } from "react";
import { History } from "lucide-react";

import { PageHead } from "@/components/desk/page-head";
import { SearchField, Select } from "@/components/ui/field";
import { Directory, affectedPeople, audiences, diffGrants, type Draft } from "@/lib/access/directory";
import { allows, withGrant, type Grants } from "@/lib/access/model";
import type { AccessOverview } from "@/lib/access/overview";
import { LEVEL_LABEL, type Level } from "@/lib/access/pages";
import { requestJson } from "@/lib/http";
import { runAction } from "@/lib/swal";

import { AccessMatrix, LevelBadge, type MatrixRow } from "./access-matrix";
import { AudiencePanel, LogPanel, ReviewPanel } from "./panels";

/**
 * กำหนดสิทธิ์ — ตารางเดียวเห็นทุกฝ่าย/แผนกกับทุกหน้า กดช่องเพื่อตั้งระดับ (Bew 22 ธ.ค. 2569 กลับมาใช้รูปแบบตาราง)
 * แก้ได้หลายช่องแล้วบันทึกครั้งเดียว · กฎเดียวกับเซิร์ฟเวอร์ (`lib/access/model.ts`)
 */

type Panel = { kind: "log" } | { kind: "review" } | { kind: "who"; page: string } | null;

export function PermissionsView({ data, myEmployeeId }: { data: AccessOverview; myEmployeeId: string }) {
  const dir = useMemo(() => new Directory(data.org, data.people), [data.org, data.people]);
  const [saved, setSaved] = useState({ version: data.version, grants: data.grants });
  const [draft, setDraft] = useState<Grants>(data.grants);
  const [query, setQuery] = useState("");
  const [division, setDivision] = useState("");
  const [ownOnly, setOwnOnly] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [saving, setSaving] = useState(false);

  const readOnly = !data.canManage;

  const audience = useMemo(() => audiences(dir, draft), [dir, draft]);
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

  const set = (key: string, page: string, level: Level | null) => setDraft((prev) => withGrant(prev, dir.chain(key), page, level));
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

  /* ชื่อฝ่ายตรง = ทั้งฝ่าย · ชื่อแผนกตรง = ฝ่ายนั้นกับแผนกที่ตรง · พนักงานขึ้นเมื่อตั้งเฉพาะคนไว้หรือค้นเจอ */
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hit = (text: string) => text.toLowerCase().includes(q);
    const has = (key: string) => draft[key] !== undefined;
    const me = dir.people.get(myEmployeeId);
    const out: MatrixRow[] = [];
    if (!division && hit("ทุกคน") && (!ownOnly || has("all"))) out.push({ key: "all", tone: "all", name: "ทุกคน", sub: "ค่าตั้งต้น", count: dir.people.size });
    for (const div of dir.org) {
      if (division && String(div.id) !== division) continue;
      const key = `div:${div.id}`;
      const whole = hit(div.name);
      const departments = div.departments.filter((d) => (whole || hit(d.name)) && (!ownOnly || has(`dept:${d.id}`)));
      if (!departments.length && !(whole && (!ownOnly || has(key)))) continue;
      out.push({
        key,
        tone: "division",
        name: div.name,
        count: div.id ? dir.members(key).length : undefined,
        mine: Boolean(div.id) && dir.divisionOf(me?.departmentId ?? null) === div.id,
        fixed: !div.id,
      });
      for (const d of departments) {
        const dept = `dept:${d.id}`;
        out.push({ key: dept, tone: "department", name: d.name, count: dir.members(dept).length, mine: me?.departmentId === d.id });
      }
    }
    const ids = new Set(Object.keys(draft).flatMap((k) => (k.startsWith("emp:") ? [k.slice(4)] : [])));
    if (q && !ownOnly) for (const id of dir.people.keys()) ids.add(id);
    for (const id of ids) {
      const p = dir.people.get(id);
      const key = `emp:${id}`;
      if (!hit(`${dir.name(key)} ${id}`)) continue;
      if (division && String(dir.divisionOf(p?.departmentId ?? null)) !== division) continue;
      out.push({ key, tone: "person", name: dir.name(key), sub: p ? dir.departmentName(p.departmentId) : "พ้นสภาพแล้ว", mine: id === myEmployeeId });
    }
    return out;
  }, [dir, draft, query, division, ownOnly, myEmployeeId]);
  const ownTotal = Object.values(draft).reduce((n, row) => n + Object.keys(row).length, 0);

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-6">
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

      <fieldset disabled={saving} className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={query} onChange={setQuery} label="ค้นหาฝ่าย แผนก หรือพนักงาน" placeholder="ค้นหาฝ่าย แผนก ชื่อ หรือรหัสพนักงาน" className="min-w-0 flex-[1_1_240px]" />
          <Select
            value={division}
            onChange={setDivision}
            label="กรองตามฝ่าย"
            placeholder="ทุกฝ่าย"
            className="w-full sm:w-64"
            options={[{ value: "", label: "ทุกฝ่าย" }, ...dir.org.map((d) => ({ value: String(d.id), label: d.name }))]}
          />
          <button
            type="button"
            aria-pressed={ownOnly}
            onClick={() => setOwnOnly((v) => !v)}
            className={`inline-flex h-10 flex-none items-center gap-2 rounded-field border px-3 text-13 font-medium transition-colors ${
              ownOnly ? "border-warning bg-warning/12 text-warning" : "border-line bg-base-100 text-ink hover:border-warning/60"
            }`}
          >
            <span aria-hidden className="size-2.5 rounded-full bg-warning" />
            เฉพาะที่ตั้งเอง
            <span className="text-mut tabular-nums">{ownTotal}</span>
          </button>
          <div className="flex flex-wrap items-center gap-3 text-12 text-mut lg:ml-2">
            {([0, 1, 2, 3] as const).map((level) => (
              <span key={level} className="inline-flex items-center gap-1.5">
                <LevelBadge level={level} /> {LEVEL_LABEL[level]}
              </span>
            ))}
          </div>
        </div>

        <AccessMatrix
          rows={rows}
          dir={dir}
          grants={draft}
          saved={saved.grants}
          readOnly={readOnly}
          empty={ownOnly ? "ไม่มีหน่วยงานหรือพนักงานที่ตั้งเอง" : "ไม่พบฝ่าย แผนก หรือพนักงาน"}
          onSet={set}
          onWho={(page) => setPanel({ kind: "who", page })}
        />

          <div aria-live="polite" className="sticky bottom-3 z-30">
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

      {panel?.kind === "log" ? <LogPanel dir={dir} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "review" ? <ReviewPanel dir={dir} changes={changes} onUndo={undo} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "who" ? (
        <AudiencePanel
          dir={dir}
          page={panel.page}
          audience={audience.get(panel.page) ?? []}
          personal={new Set(Object.keys(draft).filter((k) => k.startsWith("emp:") && draft[k][panel.page] !== undefined).map((k) => k.slice(4)))}
          onOpen={(key) => {
            setQuery(key === "all" ? "" : dir.name(key));
            setDivision("");
            setOwnOnly(false);
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />
      ) : null}
    </div>
  );
}
