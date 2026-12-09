/**
 * ย่อคำตอบ “คุณเคยมี ประสบการณ์ขับรถโม่ปูน มาก่อนหรือไม่” ให้พอใส่ในช่องตาราง (แท็บฝึกงาน · Bew 9 ธ.ค. 2569)
 *
 * รับ**ข้อความเต็มของคำตอบ** (`ApplicationSummary.mixerExp`) ไม่ใช่ค่า `o1`…`o5` — ฟอร์มที่นำเข้ามี
 * คำตอบแบบเก่าเป็นข้อความ (“เคยขับ (มากกว่า 1 ปี)”) และชุดคำถามตั้งต้นเป็น เคย/ไม่เคย + ปี
 * จึงจับด้วยถ้อยคำทีเดียวครบทุกชุด · จับไม่ได้ = ข้อความเดิม
 */

export type MixerTone = "ok" | "live" | "sky" | "done";

export interface MixerExperience {
  /** ป้ายสั้นบนชิป */
  label: string;
  tone: MixerTone;
  /** บรรทัดเล็กใต้ชิป — ว่าง = ไม่มี */
  note: string;
  /** `warn` = อุบัติเหตุ 1–2 ครั้ง · `alert` = 3 ครั้งขึ้นไป */
  noteTone: "mut" | "warn" | "alert";
}

export function mixerExperience(text: string): MixerExperience | null {
  const t = text.trim();
  if (!t) return null;
  const plain = (label: string, tone: MixerTone, note = ""): MixerExperience => ({ label, tone, note, noteTone: "mut" });

  if (/ไม่ใช่รถโม่/.test(t)) return plain("บรรทุกอื่น", "sky", "ไม่เคยขับโม่");
  if (/ไม่มีประสบการณ์ขับรถบรรทุก/.test(t)) return plain("มือใหม่", "done", "ไม่เคยขับบรรทุก");
  if (/มากกว่า\s*3\s*ปี/.test(t)) return plain("โม่ 3 ปี+", "ok", /ไม่เคยเกิดอุบัติเหตุ/.test(t) ? "ไม่เคยเกิดเหตุ" : "");
  if (/1\s*[–-]\s*3\s*ปี/.test(t) && /อุบัติเหตุ/.test(t)) {
    const many = /มากก?ว่า\s*3\s*ครั้ง/.test(t);
    return { label: "โม่ 1–3 ปี", tone: "live", note: many ? "เหตุ 3+ ครั้ง" : "เหตุ 1–2 ครั้ง", noteTone: many ? "alert" : "warn" };
  }
  /* คำตอบแบบเก่าจาก Google Form */
  if (/มากกว่า\s*1\s*ปี/.test(t)) return plain("โม่ 1 ปี+", "live");
  if (/น้อยกว่า\s*1\s*ปี/.test(t)) return plain("โม่ < 1 ปี", "live");
  /* ชุดคำถามตั้งต้น — “ไม่เคย” / “เคย · 3–5 ปี” (`mixer_exp` + `mixer_years`) */
  if (/^ไม่เคย/.test(t)) return plain("ไม่เคยขับโม่", "sky");
  const years = /^เคย\s*·\s*(.+)$/.exec(t);
  if (years) return plain(`โม่ ${years[1]}`, "live");
  if (t === "เคย") return plain("เคยขับโม่", "live");
  return plain(t, "done");
}
