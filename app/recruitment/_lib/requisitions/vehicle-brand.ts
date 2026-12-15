/**
 * ยี่ห้อรถสำหรับโชว์/กรองในตาราง (Bew 15 ธ.ค. 2569) — client-safe
 *
 * `Boom_ETL.vehicles.brand` พิมพ์มือ สะกดหลายแบบ (HINO · Hino · HIHO · ็HINO,
 * UD Trucks · UD-TRUCKS · Nissan UD …) และมีช่องว่าง / “-” / “รอข้อมูล” —
 * ตัวกรองแบบติ๊กเลือกจะแตกเป็นหลายตัวเลือกของยี่ห้อเดียว จึงรวมให้เป็นชื่อเดียวก่อน
 * · ยี่ห้อตัวถังภาษาไทย (ชาญนคร · วุฒิธรรม …) คงไว้ตามที่พิมพ์ ตัดช่องว่างเกินเท่านั้น
 */

export const NO_BRAND = "ไม่ระบุยี่ห้อ";

/** รูปที่สะกดผิด/คนละแบบ → ชื่อมาตรฐาน · คีย์ = ตัวพิมพ์ใหญ่ ไม่มีช่องว่าง/ขีด */
const ALIAS: Record<string, string> = {
  HINO: "HINO",
  HIHO: "HINO",
  ISUZU: "ISUZU",
  IZUZU: "ISUZU",
  UDTRUCKS: "UD TRUCKS",
  NISSANUD: "UD TRUCKS",
  UD: "UD TRUCKS",
  NISSAN: "NISSAN",
  TOYOTA: "TOYOTA",
  โตโยต้า: "TOYOTA",
  SCANIA: "SCANIA",
  สแกนเนียร์: "SCANIA",
  MITSUBISHI: "MITSUBISHI",
  FUSO: "FUSO",
  MERCEDESBENZ: "BENZ",
  BENZ: "BENZ",
};

const EMPTY = new Set(["", "-", "--", "รอข้อมูล", "ไม่ระบุ", "N/A", "NA"]);

/** ยี่ห้อที่รวมสะกดแล้ว · ไม่มีรถ/ว่าง = `NO_BRAND` */
export function vehicleBrand(raw: string | null | undefined): string {
  /* ตัดสระ/วรรณยุกต์ไทยที่หลุดมาหน้าคำ (เช่น “็HINO”) และช่องว่างซ้ำ */
  const text = (raw ?? "").replace(/^[ัิ-ฺ็-๎]+/, "").replace(/\s+/g, " ").trim();
  if (EMPTY.has(text.toUpperCase())) return NO_BRAND;
  const key = text.toUpperCase().replace(/[\s\-_.]/g, "");
  return ALIAS[key] ?? (/^[\x20-\x7E]+$/.test(text) ? text.toUpperCase() : text);
}
