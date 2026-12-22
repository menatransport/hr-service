"use client";

import { useEffect, useState } from "react";

import { Drawer } from "@/components/ui/drawer";
import type { Directory, Draft } from "@/lib/access/directory";
import { BANDS } from "@/lib/access/model";
import { LEVEL_LABEL, PAGE_BY_ID, type Level } from "@/lib/access/pages";
import type { AccessLogEntry, PersonRow } from "@/lib/access/store";
import { requestJson } from "@/lib/http";

const pageName = (id: string) => PAGE_BY_ID.get(id)?.label ?? id;

function Row({ title, sub, value, action }: { title: string; sub: string; value: string; action?: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-13-5 font-medium">{title}</p>
        <p className="text-12 text-mut">{sub}</p>
      </div>
      <div className="flex flex-none items-center gap-2 text-13 font-medium text-primary">
        {value}
        {action}
      </div>
    </li>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-10 text-center text-13 text-mut">{children}</p>;

/** ใครเข้าหน้านี้ได้ — รวมตามแผนก × ระดับ · “เปิด” พาไปตั้งค่าหน่วยนั้น */
export function AudiencePanel({
  dir,
  page,
  audience,
  personal,
  onOpen,
  onClose,
}: {
  dir: Directory;
  page: string;
  audience: { person: PersonRow; level: Level }[];
  /** รหัสพนักงานที่ตั้งหน้านี้ไว้เฉพาะคน */
  personal: ReadonlySet<string>;
  onOpen: (sel: string, band: string) => void;
  onClose: () => void;
}) {
  const groups = new Map<string, { departmentId: number | null; level: Level; people: PersonRow[] }>();
  for (const { person, level } of audience) {
    if (personal.has(person.employeeId)) continue;
    const key = `${person.departmentId}-${level}`;
    const g = groups.get(key) ?? { departmentId: person.departmentId, level, people: [] };
    g.people.push(person);
    groups.set(key, g);
  }
  const open = (label: string, sel: string, band = "") => (
    <button type="button" onClick={() => onOpen(sel, band)} aria-label={`เปิดสิทธิ์ ${label}`} className="btn-sec flex-none px-3.5 py-2 text-13">
      เปิด
    </button>
  );

  return (
    <Drawer eyebrow="ใครเข้าได้" title={pageName(page)} sub={`${audience.length} จาก ${dir.people.size} คน`} onClose={onClose}>
      {audience.length ? (
        <ul>
          {[...groups.values()].map((g) => {
            const bands = [...new Set(g.people.map((p) => p.band))].sort();
            const whole = g.departmentId !== null && g.people.length === dir.members(`dept:${g.departmentId}`).length;
            const name = dir.departmentName(g.departmentId);
            return (
              <Row
                key={`${g.departmentId}-${g.level}`}
                title={name}
                sub={`${whole ? "ทุกระดับ" : bands.map((b) => BANDS[b - 1].label).join(", ")} · ${g.people.length} คน`}
                value={LEVEL_LABEL[g.level]}
                action={open(name, g.departmentId === null ? "all" : `dept:${g.departmentId}`, !whole && bands.length === 1 ? String(bands[0]) : "")}
              />
            );
          })}
          {audience
            .filter((x) => personal.has(x.person.employeeId))
            .map(({ person, level }) => (
              <Row
                key={person.employeeId}
                title={person.name}
                sub="สิทธิ์เฉพาะคน"
                value={LEVEL_LABEL[level]}
                action={open(person.name, `emp:${person.employeeId}`)}
              />
            ))}
        </ul>
      ) : (
        <Empty>ยังไม่มีใครเห็นหน้านี้</Empty>
      )}
    </Drawer>
  );
}

/** รายการที่จะบันทึก — ถอนออกทีละรายการได้ */
export function ReviewPanel({
  dir,
  changes,
  onUndo,
  onClose,
}: {
  dir: Directory;
  changes: Draft[];
  onUndo: (c: Draft) => void;
  onClose: () => void;
}) {
  return (
    <Drawer eyebrow="ก่อนบันทึก" title="รายการที่จะบันทึก" sub={`${changes.length} รายการ`} onClose={onClose}>
      {changes.length ? (
        <ul>
          {changes.map((c) => (
            <Row
              key={`${c.key} ${c.page}`}
              title={pageName(c.page)}
              sub={dir.name(c.key)}
              value={`${LEVEL_LABEL[c.from]} → ${LEVEL_LABEL[c.to]}`}
              action={
                <button type="button" onClick={() => onUndo(c)} aria-label={`ถอน ${pageName(c.page)} ของ ${dir.name(c.key)}`} className="btn-sec flex-none px-3.5 py-2 text-13">
                  ถอนออก
                </button>
              }
            />
          ))}
        </ul>
      ) : (
        <Empty>ไม่มีรายการค้างอยู่</Empty>
      )}
    </Drawer>
  );
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** ISO → “8 ธ.ค. 2569 14:20” เวลาไทย · ห้ามใช้ `formatDateTime` ของ `case-flow.ts` (ตัวนั้นชดเชยเวลาไม่มีโซนของ NCAC) */
function thaiTime(iso: string): string {
  const t = new Date(new Date(iso).getTime() + 7 * 3_600_000);
  if (Number.isNaN(t.getTime())) return "—";
  const two = (n: number) => String(n).padStart(2, "0");
  return `${t.getUTCDate()} ${TH_MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear() + 543} ${two(t.getUTCHours())}:${two(t.getUTCMinutes())}`;
}

const valueLabel = (level: Level | null) => (level === null ? "ตามชั้นบน" : LEVEL_LABEL[level]);

export function LogPanel({ dir, onClose }: { dir: Directory; onClose: () => void }) {
  const [state, setState] = useState<{ rows?: AccessLogEntry[]; error?: string }>({});
  useEffect(() => {
    let alive = true;
    requestJson<AccessLogEntry[]>("/api/access/log", {}, "โหลดประวัติไม่สำเร็จ").then(
      (rows) => alive && setState({ rows }),
      (err: Error) => alive && setState({ error: err.message }),
    );
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Drawer eyebrow="กำหนดสิทธิ์" title="ประวัติการแก้ไข" sub="ล่าสุดอยู่บนสุด" onClose={onClose}>
      {state.error ? (
        <Empty>{state.error}</Empty>
      ) : !state.rows ? (
        <Empty>กำลังโหลด…</Empty>
      ) : !state.rows.length ? (
        <Empty>ยังไม่มีการแก้ไข</Empty>
      ) : (
        <ul>
          {state.rows.flatMap((entry) =>
            entry.changes.map((c) => (
              <Row
                key={`${entry.at} ${c.key} ${c.page}`}
                title={`${dir.name(c.key)} · ${pageName(c.page)}`}
                sub={`${entry.byName} · ${thaiTime(entry.at)}`}
                value={`${valueLabel(c.before)} → ${valueLabel(c.after)}`}
              />
            )),
          )}
        </ul>
      )}
    </Drawer>
  );
}
