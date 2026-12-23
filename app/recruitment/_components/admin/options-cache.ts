import { requestJson } from "@/lib/http";
import type { RequisitionOptions } from "@/app/recruitment/_lib/requisitions/options";

/** ตัวเลือกฟอร์มขอสรรหาที่กล่องสำรอง + ช่องสนใจงานเขตใช้ร่วมกัน — โหลดครั้งแรกที่เปิดแล้วจำไว้ */
let cached: Promise<RequisitionOptions> | null = null;

export function loadOptions(): Promise<RequisitionOptions> {
  cached ??= requestJson<RequisitionOptions>("/api/recruitment/requisitions/options", {}, "โหลดรายชื่อลูกค้าไม่สำเร็จ").catch(
    (err) => {
      cached = null;
      throw err;
    },
  );
  return cached;
}

/** เพิ่ม/แก้แพล้นท์แล้ว — รอบหน้าโหลดใหม่ */
export function resetOptions() {
  cached = null;
}
