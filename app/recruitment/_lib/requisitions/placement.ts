import { customerLabel, positionLabel, type Requisition } from "./types";

/** สังกัดของคนหนึ่งคน — ช่องที่คำขอสรรหากับทะเบียน พจส. ถือร่วมกัน */
export interface Placement {
  customer: string;
  plant: string;
  position: string;
}

export const PLACEMENT_FIELDS = ["customer", "plant", "position"] as const;

type PlacementSource = Pick<Requisition, "customer" | "customerOther" | "plant" | "position" | "positionOther">;

/** สังกัดตามคำขอ เขียนแบบเดียวกับทะเบียน (`Mixer L` ไม่ใช่ `ML`) */
export const placementOf = (r: PlacementSource): Placement => ({
  customer: customerLabel(r as Requisition),
  plant: r.plant,
  position: positionLabel(r as Requisition),
});

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const key = (v: unknown): string => text(v).replace(/\s+/g, "").toLowerCase();

/**
 * ช่องในทะเบียนที่ต้องเปลี่ยนตามคำขอ — เฉพาะช่องที่ทะเบียน**ยังถือค่าเดิมของคำขออยู่** (หรือว่าง)
 * · ค่าที่ฝ่ายบุคคลแก้เอง (`editedFields`) หรือมาจาก Excel จนต่างจากคำขอเดิม = ไม่ทับ
 */
export function placementChanges(
  registry: Partial<Record<keyof Placement, unknown>> & { editedFields?: unknown },
  before: Placement,
  after: Placement,
): Partial<Record<keyof Placement, { from: string; to: string }>> {
  const edited = Array.isArray(registry.editedFields) ? registry.editedFields : [];
  const changes: Partial<Record<keyof Placement, { from: string; to: string }>> = {};
  for (const field of PLACEMENT_FIELDS) {
    const from = text(registry[field]);
    const to = text(after[field]);
    if (!to || to === from || key(before[field]) === key(to)) continue;
    if (edited.includes(field) || (from && key(from) !== key(before[field]))) continue;
    changes[field] = { from, to };
  }
  return changes;
}
