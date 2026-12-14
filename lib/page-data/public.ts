import { listDocSlots } from "@/app/recruitment/_lib/doc-slots";
import { listActiveQuestions } from "@/app/recruitment/_lib/questions";
import { loadSignPortal } from "@/app/recruitment/_lib/sign-link-store";
import { evalLinkTarget } from "@/app/recruitment/_lib/trainee-eval-store";

/**
 * ตัวโหลดของหน้าสาธารณะ (ไม่ต้องล็อกอิน) — 14 ธ.ค. 2569 · คืนเฉพาะสิ่งที่หน้านั้นแสดงให้คนเปิดลิงก์เห็นอยู่แล้ว
 * (ฟอร์มสมัคร = คำถามที่เปิดใช้ · ลงนาม/ประเมิน = ของ token นั้น) · ค่าที่คืนต้องผ่าน JSON ได้ครบ
 */

/** ฟอร์มสมัคร — `/recruitment/apply` */
export async function loadApply() {
  const [questions, docSlots] = await Promise.all([listActiveQuestions(), listDocSlots()]);
  return { questions, docSlots };
}

/** หน้าลงนามเอกสาร — `/recruitment/sign/[token]` (`?token=`) · ลิงก์ใช้ไม่ได้ = `data: null` */
export async function loadSign(q: URLSearchParams) {
  return { data: await loadSignPortal(q.get("token") ?? "") };
}

/** ลิงก์ประเมินฝึกงาน — `/recruitment/eval/[token]` (`?token=`) → ใบสมัครที่ลิงก์ชี้ (ไม่พบ = `null`) */
export async function loadEvalLink(q: URLSearchParams) {
  return { target: await evalLinkTarget(q.get("token") ?? "") };
}
