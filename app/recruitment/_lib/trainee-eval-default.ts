import type { EvalQuestion } from "./trainee-eval";

/**
 * ชุดคำถาม **v1** — เติมลง `trainee_eval_forms` ครั้งแรกที่ยังไม่มีชุดไหนเผยแพร่ (`trainee-eval-form-store.ts`)
 * หลังจากนั้นแก้ที่หน้าจอ (ร่าง → เผยแพร่ v{n+1}) ไม่ใช่ที่ไฟล์นี้
 *
 * มาจาก Google Form เดิม (81 คำตอบ 17–30 พ.ย. 2569) ตัดให้สั้น: คำถามครูฝึกสองข้อรวมเป็นข้อเดียว
 * (Bew 1 ธ.ค. 2569) · ชื่อ/ตำแหน่ง/วันที่ฝึกระบบเติมเอง ไม่ถามแล้ว · 7 ข้อ + ข้อความ (ไม่บังคับ)
 * · key/id อ่านง่ายเพราะเป็นชุดแรก — ข้อที่เพิ่มทีหลังได้ id สุ่ม (`newEvalKey()`)
 */
export const DEFAULT_EVAL_QUESTIONS: EvalQuestion[] = [
  {
    key: "trips",
    label: "ฝึกงานกี่เที่ยว",
    kind: "single",
    required: true,
    active: true,
    options: [
      { id: "trip0", label: "ไม่ได้ออกเที่ยว", level: "ok", active: true },
      { id: "trip1", label: "1 เที่ยว", level: "ok", active: true },
      { id: "trip2", label: "2 เที่ยว", level: "ok", active: true },
      { id: "trip3", label: "3 เที่ยว", level: "ok", active: true },
      { id: "trip4", label: "4 เที่ยวขึ้นไป", level: "ok", active: true },
    ],
  },
  {
    key: "feel",
    label: "รู้สึกอย่างไรกับการฝึกงาน",
    kind: "single",
    required: true,
    active: true,
    trend: true,
    options: [
      { id: "feel1", label: "ดีมาก สนุกกับการเรียนรู้", level: "ok", active: true },
      { id: "feel2", label: "ดี เข้าใจและเรียนรู้ได้", level: "ok", active: true },
      { id: "feel3", label: "เฉย ๆ ยังมีบางเรื่องไม่เข้าใจ", level: "watch", active: true },
      { id: "feel4", label: "กังวล เครียด หรือกดดัน", level: "contact", active: true },
    ],
  },
  {
    key: "drove",
    label: "ได้ลงมือขับเองไหม",
    kind: "single",
    required: true,
    active: true,
    options: [
      { id: "drove1", label: "ได้ขับเอง ทั้งรถหนักและรถเบา", level: "ok", active: true },
      { id: "drove2", label: "ได้ขับบ้าง", level: "ok", active: true },
      { id: "drove3", label: "ขับเฉพาะรถเบา", level: "watch", active: true },
      { id: "drove4", label: "ไม่ได้ขับ นั่งดูอย่างเดียว", level: "watch", tags: ["noDrive"], active: true },
      { id: "drove5", label: "ไม่มีงานให้ฝึก", level: "watch", tags: ["noDrive"], active: true },
    ],
  },
  {
    key: "trainer",
    label: "ครูฝึกสอนและดูแลเป็นอย่างไร",
    kind: "single",
    required: true,
    active: true,
    options: [
      { id: "coach1", label: "ดูแลดี สอนเข้าใจ", level: "ok", active: true },
      { id: "coach2", label: "ดูแลดี แต่มีเวลาสอนน้อย", level: "watch", active: true },
      { id: "coach3", label: "สอนไม่ค่อยเข้าใจ", level: "contact", active: true },
      { id: "coach4", label: "ไม่ค่อยดูแล", level: "contact", active: true },
    ],
  },
  {
    key: "gaps",
    label: "เรื่องที่ยังไม่เข้าใจ",
    kind: "multi",
    required: true,
    active: true,
    watchAt: 3,
    options: [
      { id: "gap0", label: "เข้าใจทุกเรื่องแล้ว", level: "ok", tags: ["none"], active: true },
      { id: "gap1", label: "ตรวจรถก่อนออกงาน", level: "ok", active: true },
      { id: "gap2", label: "ขับและควบคุมรถ", level: "ok", active: true },
      { id: "gap3", label: "โหลด / ส่งมอบสินค้า", level: "ok", active: true },
      { id: "gap4", label: "ระบบหรืออุปกรณ์ประจำรถ", level: "ok", active: true },
      { id: "gap5", label: "ความปลอดภัย", level: "ok", active: true },
      { id: "gap6", label: "แก้ปัญหาเฉพาะหน้า", level: "ok", active: true },
    ],
  },
  {
    key: "issues",
    label: "มีปัญหาหรือเรื่องไม่สบายใจไหม",
    kind: "multi",
    required: true,
    active: true,
    options: [
      { id: "issue0", label: "ไม่มี", level: "ok", tags: ["none"], active: true },
      { id: "issue1", label: "รถหรืออุปกรณ์", level: "contact", active: true },
      { id: "issue2", label: "การสอนงาน", level: "contact", active: true },
      { id: "issue3", label: "การสื่อสารหรือการดูแล", level: "contact", active: true },
      { id: "issue4", label: "เรื่องส่วนตัว / สุขภาพ", level: "contact", active: true },
    ],
  },
  {
    key: "confid",
    label: "มั่นใจที่จะทำงานจริงแค่ไหน",
    kind: "single",
    required: true,
    active: true,
    trend: true,
    options: [
      { id: "conf1", label: "มั่นใจมาก", level: "ok", active: true },
      { id: "conf2", label: "ค่อนข้างมั่นใจ", level: "ok", active: true },
      { id: "conf3", label: "ปานกลาง", level: "watch", active: true },
      { id: "conf4", label: "ยังไม่มั่นใจ", level: "watch", active: true },
    ],
  },
  {
    key: "message",
    label: "อยากบอกอะไรบริษัท",
    kind: "text",
    required: false,
    active: true,
    options: [],
    answeredLevel: "watch",
  },
];
