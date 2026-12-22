import type { OrgDivision } from "../menu-permissions";
import { BANDS, bandOverrides, effectiveLevel, keyChain, lookup, type Band, type GrantChange, type Grants, type Subject } from "./model";
import { ACCESS_PAGES, type AccessPage, type Level } from "./pages";
import type { PersonRow } from "./store";

/**
 * คำนวณของหน้า `/desk/permissions` จากก้อน `AccessOverview` — ใช้กฎชุดเดียวกับเซิร์ฟเวอร์ (`model.ts`)
 * `sel` = หน่วยที่เลือก (`all` · `div:5` · `dept:9` · `emp:90001`) · คีย์ในกฎ = `sel` + `|ช่วงระดับ`
 */
export class Directory {
  readonly people: Map<string, PersonRow>;
  private readonly depts = new Map<number, { name: string; divisionId: number | null }>();
  private readonly divs = new Map<number, string>();

  constructor(
    readonly org: OrgDivision[],
    people: PersonRow[],
  ) {
    this.people = new Map(people.map((p) => [p.employeeId, p]));
    for (const div of org) {
      if (div.id) this.divs.set(div.id, div.name);
      for (const d of div.departments) this.depts.set(d.id, { name: d.name, divisionId: d.divisionId });
    }
  }

  divisionOf = (departmentId: number | null) => (departmentId === null ? null : (this.depts.get(departmentId)?.divisionId ?? null));

  departmentName = (id: number | null) => (id === null ? "ไม่ระบุแผนก" : (this.depts.get(id)?.name ?? `แผนก ${id}`));

  /** ชื่อหน่วยหรือคีย์ เช่น “แผนกสรรหา · ผู้จัดการ” */
  name(key: string): string {
    const [unit, band] = key.split("|");
    const [kind, id] = unit.split(":");
    const base =
      kind === "all"
        ? "ทุกคน"
        : kind === "div"
          ? (this.divs.get(Number(id)) ?? `ฝ่าย ${id}`)
          : kind === "dept"
            ? this.departmentName(Number(id))
            : (this.people.get(id)?.name ?? `รหัส ${id}`);
    return band ? `${base} · ${BANDS[Number(band) - 1].label}` : base;
  }

  personSubject = (p: PersonRow): Subject => ({
    employeeId: p.employeeId,
    departmentId: p.departmentId,
    divisionId: this.divisionOf(p.departmentId),
    band: p.band,
  });

  /** ลำดับคีย์ที่มีผลกับหน่วยที่เลือก — ตัวแรกคือคีย์ที่กำลังแก้ */
  chain(key: string): string[] {
    const [unit, b] = key.split("|");
    const [kind, id] = unit.split(":");
    const band = b ? (Number(b) as Band) : null;
    if (kind === "emp") {
      const p = this.people.get(id);
      return keyChain(p ? this.personSubject(p) : { employeeId: id, departmentId: null, divisionId: null, band: null });
    }
    const departmentId = kind === "dept" ? Number(id) : null;
    const divisionId = kind === "div" ? Number(id) : this.divisionOf(departmentId);
    return keyChain({ employeeId: null, departmentId, divisionId, band });
  }

  /** คนในหน่วยที่เลือก */
  members(key: string): PersonRow[] {
    const [unit, b] = key.split("|");
    const [kind, id] = unit.split(":");
    return [...this.people.values()].filter(
      (p) =>
        (!b || p.band === Number(b)) &&
        (kind === "all" ||
          (kind === "emp" && p.employeeId === id) ||
          (kind === "dept" && p.departmentId === Number(id)) ||
          (kind === "div" && this.divisionOf(p.departmentId) === Number(id))),
    );
  }

  /** ที่ได้ระดับต่างจากหน่วยนี้: หน่วย/ช่วงระดับ/คนข้างใต้ที่ตั้งเอง + ช่วงระดับของชั้นบนที่ยังมีผลกับคนในหน่วย */
  exceptions(grants: Grants, key: string, pageId: string): { key: string; level: Level }[] {
    const own = this.chain(key);
    const under = Object.entries(grants).flatMap(([other, row]) => {
      const level = row[pageId];
      if (level === undefined || other === key) return [];
      const at = this.chain(other).indexOf(key);
      /* อยู่ใต้หน่วยนี้ = คีย์นี้อยู่ในลำดับของเขา */
      return at > 0 && !own.includes(other) ? [{ key: other, level }] : [];
    });
    if (/^emp:|\|/.test(key)) return under;
    return [...under, ...bandOverrides(grants, own, pageId).filter((e) => !e.key.startsWith(`${key}|`))];
  }
}

/** ระดับที่ได้จริงของทุกคนต่อหน้า — คำนวณครั้งเดียวใช้ทั้งตารางและแผง “ใครเข้าได้” */
export function audiences(dir: Directory, grants: Grants): Map<string, { person: PersonRow; level: Level }[]> {
  const people = [...dir.people.values()].map((person) => ({ person, chain: keyChain(dir.personSubject(person)) }));
  return new Map(
    ACCESS_PAGES.map((page) => [
      page.id,
      people
        .map(({ person, chain }) => ({ person, level: effectiveLevel(grants, chain, page.id) }))
        .filter((x) => x.level > 0),
    ]),
  );
}

export interface Draft extends GrantChange {
  page: string;
  from: Level;
  to: Level;
  /** ค่าที่บันทึกไว้ — `null` = ตามชั้นบน */
  saved: Level | null;
}

/** รายการที่ต่างจากของที่บันทึกไว้ — ส่งเป็น `changes` ของ `PUT /api/access` ได้เลย */
export function diffGrants(dir: Directory, saved: Grants, draft: Grants): Draft[] {
  return [...new Set([...Object.keys(saved), ...Object.keys(draft)])].flatMap((key) => {
    const chain = dir.chain(key);
    return ACCESS_PAGES.flatMap((page: AccessPage) => {
      const [was, now] = [saved[key]?.[page.id] ?? null, draft[key]?.[page.id] ?? null];
      if (was === now) return [];
      return [
        { key, page: page.id, level: now, saved: was, from: lookup(saved, chain, page.id).level, to: lookup(draft, chain, page.id).level },
      ];
    });
  });
}

/** จำนวนคนที่สิทธิ์เปลี่ยนจริงอย่างน้อยหนึ่งหน้า */
export function affectedPeople(dir: Directory, saved: Grants, draft: Grants): number {
  return [...dir.people.values()].filter((p) => {
    const chain = keyChain(dir.personSubject(p));
    return ACCESS_PAGES.some((page) => effectiveLevel(saved, chain, page.id) !== effectiveLevel(draft, chain, page.id));
  }).length;
}
