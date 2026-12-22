"use client";

import type { Directory } from "@/lib/access/directory";
import { lookup, type Grants } from "@/lib/access/model";
import { LEVEL_LABEL, type AccessPage, type Level } from "@/lib/access/pages";

const LEVELS: Level[] = [0, 1, 2, 3];

/** ตารางของกลุ่มงานเดียว — แถว = หน้า · คอลัมน์ = ระดับ (กดหัวคอลัมน์ = ตั้งทั้งกลุ่ม) */
export function PageTable({
  group,
  pages,
  dir,
  grants,
  unitKey,
  counts,
  readOnly,
  onSet,
  onReset,
  onWho,
}: {
  group: string;
  pages: AccessPage[];
  dir: Directory;
  grants: Grants;
  /** คีย์ที่กำลังแก้ เช่น `dept:9|2` */
  unitKey: string;
  /** จำนวนคนที่เข้าได้ต่อหน้า */
  counts: ReadonlyMap<string, number>;
  readOnly: boolean;
  onSet: (values: { page: string; level: Level }[]) => void;
  onReset: (page: string) => void;
  onWho: (page: string) => void;
}) {
  const chain = dir.chain(unitKey);
  /** ระดับสูงสุดที่หน้านั้นมี แต่ไม่เกินที่กด — สิทธิ์ย่อยไม่ถูกตั้งตามกลุ่ม */
  const setGroup = (level: Level) =>
    onSet(pages.filter((p) => !p.parent).map((p) => ({ page: p.id, level: p.ok.filter((l) => l <= level).at(-1)! })));

  return (
    <table className="w-full table-fixed border-separate border-spacing-0">
      <thead>
        <tr className="[&>th]:border-b [&>th]:border-line-strong">
          <th scope="col" className="w-[42%] pr-2 text-left text-15 font-semibold text-primary">
            {group}
          </th>
          {LEVELS.map((level) => (
            <th key={level} scope="col" className="w-[11.5%] p-0 text-12 font-semibold sm:text-13">
              {readOnly ? (
                <span className="grid min-h-11 place-items-center">{LEVEL_LABEL[level]}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setGroup(level)}
                  title={`ตั้ง${group}ทั้งกลุ่มเป็น “${LEVEL_LABEL[level]}”`}
                  aria-label={`ตั้ง${group}ทั้งกลุ่มเป็น ${LEVEL_LABEL[level]}`}
                  className="min-h-11 w-full rounded-t-field hover:bg-base-200"
                >
                  {LEVEL_LABEL[level]}
                </button>
              )}
            </th>
          ))}
          <th scope="col" className="w-[12%] p-0 text-right text-12 font-semibold sm:text-13">
            คนเข้าได้
          </th>
        </tr>
      </thead>
      <tbody>
        {pages.map((page) => {
          const { level, from } = lookup(grants, chain, page.id);
          const own = from === unitKey;
          const off = Boolean(page.needsParent) && !lookup(grants, chain, page.parent!).level;
          const count = counts.get(page.id) ?? 0;
          const exceptions = dir.exceptions(grants, unitKey, page.id);
          return (
            <tr key={page.id} className="hover:bg-base-200/60 [&>*]:border-b [&>*]:border-line">
              <th scope="row" className={`py-2 pr-2 text-left font-medium ${page.parent ? "pl-5" : ""}`}>
                <span className="block text-13-5">{page.label}</span>
                <span className={`block text-12 font-normal ${own ? "text-primary" : count ? "text-mut" : "text-warning"}`}>
                  {own ? "กำหนดเอง" : from ? `ตาม ${dir.name(from)}` : count ? "ยังไม่เปิดให้" : "ยังไม่มีใครเห็น"}
                  {own && !readOnly ? (
                    <button
                      type="button"
                      onClick={() => onReset(page.id)}
                      aria-label={`คืนค่า ${page.label}`}
                      className="ml-1 px-1.5 py-0.5 underline underline-offset-2 hover:text-ink"
                    >
                      คืนค่า
                    </button>
                  ) : null}
                </span>
                {exceptions.length ? (
                  <span className="block text-12 font-normal text-mut">
                    ยกเว้น{" "}
                    {exceptions
                      .slice(0, 2)
                      .map((e) => `${e.key.startsWith(`${unitKey}|`) ? dir.name(e.key).split(" · ").at(-1) : dir.name(e.key)}: ${LEVEL_LABEL[e.level]}`)
                      .join(", ")}
                    {exceptions.length > 2 ? ` และอีก ${exceptions.length - 2}` : ""}
                  </span>
                ) : null}
              </th>
              {LEVELS.map((l) => (
                <td key={l} className="p-0 text-center">
                  {page.ok.includes(l) ? (
                    <label className={`grid min-h-12 place-items-center ${readOnly || off ? "" : "cursor-pointer"}`}>
                      <input
                        type="radio"
                        name={`access-${page.id}`}
                        checked={(off ? 0 : level) === l}
                        disabled={off || readOnly}
                        onChange={() => onSet([{ page: page.id, level: l }])}
                        /* กดซ้ำระดับที่ได้จากชั้นบน = ตรึงไว้ ใช้เมื่อชั้นบนแยกตามช่วงระดับ (`withGrant`) */
                        onClick={() => !own && level === l && onSet([{ page: page.id, level: l }])}
                        aria-label={`${page.label} ${LEVEL_LABEL[l]}`}
                        className={`size-5 cursor-[inherit] appearance-none rounded-full border-[1.5px] border-mut/70 bg-base-100 checked:border-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary enabled:hover:border-primary ${
                          own ? "checked:border-primary checked:ring-3 checked:ring-soft" : ""
                        } ${off ? "opacity-40" : ""}`}
                      />
                    </label>
                  ) : null}
                </td>
              ))}
              <td className="p-0 text-right">
                <button
                  type="button"
                  onClick={() => onWho(page.id)}
                  aria-label={`ใครเข้า ${page.label} ได้ — ${count} คน`}
                  className={`min-h-11 min-w-11 rounded-field px-1 text-13-5 tabular-nums underline decoration-line-strong underline-offset-4 hover:bg-base-200 ${
                    count ? "text-ink" : "text-warning"
                  }`}
                >
                  {count}
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
