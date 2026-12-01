# แบบประเมินฝึกงานรายวัน (ลิงก์ภายนอก)  ·  สถานะ: สร้างแล้ว · deploy 1 ธ.ค. 69  ·  1 ธ.ค. 2569

ต้นฉบับ: Google Form “รายงานผลการฝึกงานประจำวัน” (`Downloads/📝  รายงานผลการฝึกงานประจำวัน 🚛 (การตอบกลับ).xlsx` — 81 คำตอบ 17–30 พ.ย.) · Design: https://claude.ai/artifact/7qZGnDSStohxSzqExvdd2W

## Intent
- ปัญหา: คนขับพิมพ์ชื่อเอง (ชื่อเดียวกันพิมพ์ต่างกันจนนับได้ 29 แบบ) · RC ติ๊กว่าใครส่งแล้วด้วยมือในชีต “เช็คสถานะ” · คำตอบที่น่าห่วงไม่มีใครเห็น (“ไม่ได้ลงมือขับเลย” 13 ครั้ง)
- ผู้ใช้: คนขับที่อยู่ขั้น **ฝึกงาน** เท่านั้น (กรอก) · RC / ฝ่ายบุคคล ในหน้า candidates แท็บฝึกงาน (ดู + ติดตาม)
- ผลที่วัดได้: RC ส่งลิงก์ได้ในคลิกเดียว · คำตอบผูกกับคนได้ 100% · เห็นว่าวันนี้ใครยังไม่ส่ง/ใครต้องติดต่อ บนตารางสถานะฝึกงานโดยไม่ต้องเปิด Excel
- ไม่รวม: แจ้งเตือนเข้า LINE/Chat อัตโนมัติ · ให้ครูฝึกเห็นคำตอบ · Dashboard สรุปรายเดือน

## Spec
### หน้าจอ (หลัก: น้อยคำ ไม่มี hint ยาว)
```
คนขับ /recruitment/eval/[token]  (มือถือ, ไม่ต้อง login, noindex)
 ┌ สมชาย ใจดี · ฝึกวันที่ 6            [เมื่อวาน | วันนี้]
 │ 7 ข้อ แตะเลือก + ช่องข้อความ (ไม่บังคับ)
 └ [ส่ง]  →  ✓ ส่งแล้ว  [แก้คำตอบ]

RC แท็บฝึกงาน › สถานะฝึกงาน
 แถบเครื่องมือ: … [ลิงก์ประเมิน] [RC Alert] [Excel]
 ลิงก์ประเมิน = dialog: รายชื่อคนฝึกงาน ☐ · สถานะวันนี้ · [คัดลอก] [LINE] รายคน / ข้อความรวม
 แถบ Alert (โผล่เมื่อมีธง): ชิปชื่อ + เหตุผลสั้น → คลิก = ลิ้นชักรายคน
 คอลัมน์ “ประเมิน” ปักหลังทะเบียนรถ: จุด 7 วัน + ชิปวันนี้ · จุดเล็กมุมช่องวัน
 ลิ้นชักรายคน: เหตุผลธง · แนวโน้ม · คำตอบล่าสุด · [ติดตามแล้ว] + บันทึก
```
ข้อคำถาม (7 + 1): เที่ยว · ความรู้สึก · ได้ลงมือขับ · ครูฝึกสอน/ดูแล · เรื่องที่ยังไม่เข้าใจ (หลายข้อ) · ปัญหา (หลายข้อ) · ความมั่นใจ · ข้อความถึงบริษัท (ไม่บังคับ)
ระบบเติมเอง: ชื่อ ตำแหน่ง แพล้นท์ ครูฝึก วันที่ฝึก (นับ `ฝ`) · ก่อน 12:00 เลือก “เมื่อวาน” ไว้ให้

### ชุดคำถามแก้ได้ + เวอร์ชัน
- คำถามไม่ฝังในโค้ด — เก็บใน `trainee_eval_forms` (`_id` = เลขเวอร์ชัน 1, 2, 3…) · `status` draft | published · ใช้งานจริงได้ทีละเวอร์ชัน (published ล่าสุด)
- แก้ได้: ข้อความคำถาม · ตัวเลือก (เพิ่ม/ลบ/เรียง) · เลือกข้อเดียว/หลายข้อ/ข้อความ · บังคับตอบ · เปิด/ปิดข้อ · **ระดับของแต่ละตัวเลือก** (ปกติ / เฝ้าดู / ต้องติดต่อ)
- `key` ของคำถามและ `id` ของตัวเลือกคงที่ตลอด (สุ่มตอนสร้าง, แก้ไม่ได้) → คำตอบข้ามเวอร์ชันยังเทียบกันได้ · ลบ = ปิด ไม่ลบจริง
- กดแก้ = สร้างร่างจากเวอร์ชันล่าสุด → ดูตัวอย่าง → “เผยแพร่ v{n+1}” · ร่างไม่กระทบคนที่กำลังกรอก
- คำตอบเก็บ `formVersion` + snapshot ข้อความคำถาม/ตัวเลือก ณ ตอนตอบ (แบบ `questionSnapshot` ของใบสมัคร) → เปลี่ยนคำถามแล้วคำตอบเก่ายังอ่านถูก
- กติกาที่ต้องรู้ความหมาย ใช้ **tag** บนตัวเลือก ไม่อ้างข้อความ: `none` (ล้างข้ออื่นในหลายข้อ) · `noDrive` (นับไม่ได้ขับติดกัน) · คำถาม `trend` (ลำดับตัวเลือก = ดี→แย่ ใช้จับ “ลดลงจากเมื่อวาน”)
- สิทธิ์แก้: คนที่เข้าหน้าผู้สมัครได้ (เฟสนี้) · ทุกการเผยแพร่บันทึก `publishedBy/At`
- เวอร์ชัน 1 = 7 ข้อ + ข้อความ ตามด้านบน (seed จาก `trainee-eval-default.ts`)

### ระดับธง (`trainee-eval.ts`, คำนวณตอนบันทึก)
- ระดับของวัน = ระดับสูงสุดของตัวเลือกที่ตอบ (ตั้งในชุดคำถาม) + กติกาคงที่ด้านล่าง · ค่าตั้งต้น v1:
- **ต้องติดต่อ**: กังวล/เครียด · แจ้งปัญหา (ยกเว้น “ไม่มี”) · ครูฝึก “ไม่ค่อยดูแล/สอนไม่เข้าใจ” · ไม่ได้ขับ 2 วันติด · เฝ้าดู 2 วันติด
- **เฝ้าดู**: เฉย ๆ · มั่นใจปานกลาง/น้อย หรือลดลง · ไม่ได้ขับ 1 วัน · ไม่มั่นใจ ≥ 3 เรื่อง · มีข้อความถึงบริษัท · ไม่ส่ง 2 วันติดทั้งที่วันนั้นเป็น `ฝ`
- **ยังไม่ส่ง**: วันฝึก (`ฝ`) ที่ไม่มีคำตอบ
- กด “ติดตามแล้ว” = ปิดธงของวันนั้น (เก็บประวัติ)

### API (ผ่าน mena-backend-services — ต้อง sync + push backend)
- `GET  /api/recruitment/public/eval/[token]` → `{ name, position, plant, trainer, trainingDay, answers? (วันที่ขอ) }` · ไม่มี token ที่ใช้ได้ = 404 ข้อความเดียว
- `POST /api/recruitment/public/eval/[token]` body `{ date, answers }` → upsert 1 ต่อวัน · `date` ได้แค่ วันนี้/เมื่อวาน · จำกัด 20 ครั้ง/ชม./token
- `GET  /api/recruitment/trainee-evals?month=YYYY-MM` → คำตอบ + ระดับ + ลิงก์ต่อ dailyKey · สิทธิ์เดียวกับ trainee-board
- `POST /api/recruitment/trainee-evals/links` body `{ keys[] }` → ออกลิงก์ (มีอยู่แล้ว = คืนอันเดิม) · `DELETE …/links/[token]` ยกเลิก
- `PATCH /api/recruitment/trainee-evals/[id]` body `{ ack: { note } }`
- `GET /api/recruitment/trainee-evals/form` → `{ published, draft?, versions[] }` · `PUT …/form/draft` body `{ questions }` · `POST …/form/publish` → v{n+1} · `DELETE …/form/draft`
- `proxy.ts` เปิด `/api/recruitment/public/*` อยู่แล้ว · เพิ่ม `/recruitment/eval/*` เป็นหน้า public แบบเดียวกับ `/recruitment/sign/*`

### ข้อมูล (Mongo ใหม่ทั้งหมด, ไม่แก้ของเดิม)
- `trainee_eval_links` `_id`=token (256 บิต) · `dailyKey` `applicationId` `requisitionId` `createdBy/At` `revokedAt?` · index `dailyKey`
  ใช้ได้ตราบที่คนนั้นยังอยู่ขั้นฝึกงาน (เช็กตอนเปิด ไม่เก็บวันหมดอายุตายตัว)
- `trainee_eval_forms` `_id`=เลขเวอร์ชัน · `status` `questions[]` `publishedAt/By` · มีร่างได้อันเดียว
- `trainee_evals` `_id`=`${dailyKey}:${date}` · `formVersion` `snapshot` `answers` `level` `flags[]` `submittedAt` `editCount` `ack?{by,at,note}` · index `{dailyKey, date}`
- ผูก `rq:<id>` → รหัสจริงตอนผูก พจส. เหมือน `moveRequisitionDaily()`

### ตัดสินแล้ว (Bew 1 ธ.ค. 69: “ใช้ตามคำแนะนำ”)
1. รวมคำถามครูฝึกเป็นข้อเดียว → v1 มี 7 ข้อ + ข้อความ
2. ลิงก์รายคน
3. นำเข้า 81 คำตอบเดิม (เป็น v0 “Google Form” snapshot ของคำถามเดิม)
4. ส่งได้แค่วันนี้/เมื่อวาน
5. ชุดคำถามแก้ได้และมีเวอร์ชัน (Bew ขอเพิ่ม)

## Plan
| # | ไฟล์ | ทำอะไร |
|---|------|--------|
| 1 | `app/recruitment/_lib/trainee-eval.ts` + `trainee-eval-default.ts` | ชนิดคำถาม/ตัวเลือก/tag, คำนวณระดับ, ชุด v1 (client-safe) |
| 2 | `app/recruitment/_lib/trainee-eval-store.ts` | links + evals store, ตรวจขั้นฝึกงาน, upsert, ack, ย้าย `rq:` key |
| 3 | `app/api/recruitment/public/eval/[token]/route.ts` | GET/POST คนขับ + rate limit |
| 4 | `app/api/recruitment/trainee-evals/**` | GET เดือน, links POST/DELETE, PATCH ack |
| 5 | `app/recruitment/eval/[token]/page.tsx` + `_components/eval-portal.tsx` | หน้ามือถือ (PublicShell) |
| 6 | `_components/admin/trainee-eval-links.tsx` | dialog ลิงก์ประเมิน |
| 6b | `_components/admin/trainee-eval-form-editor.tsx` + `_lib/trainee-eval-form-store.ts` | แก้ชุดคำถาม: ร่าง → ดูตัวอย่าง → เผยแพร่ v{n+1} · ประวัติเวอร์ชัน |
| 7 | `_components/admin/trainee-matrix.tsx` + `trainee-eval-drawer.tsx` | คอลัมน์ประเมิน, จุดมุมช่อง, แถบ Alert, ลิ้นชัก |
| 8 | `_lib/drivers/trainee-report.ts` · Excel ใน matrix | RC Alert + Excel เพิ่มผลประเมิน |
| 9 | `proxy.ts` | เปิด `/recruitment/eval/*` |
| 10 | `backups/import_trainee_evals_2026-12.mts` | นำเข้าของเดิม (ถ้าเลือกข้อ 3) + backup |
| 11 | `app/desk/manual` | คู่มือหัวข้อใหม่ |

- ลำดับ deploy: hr-service commit → `node services/hr/scripts/sync.mjs ../hr-service` จาก mena-backend-services (stage เฉพาะไฟล์ข้อ 1–4, 8) → push backend (DO) → push hr-service (Vercel) → นำเข้าข้อมูลเดิม
- Verify: `npx tsc --noEmit` + `npx eslint` ผ่าน · API ทดสอบ local โดยปิด `HR_API_URL` บนฐาน QA (ไม่ใช่ prod) · qa-tester e2e: ออกลิงก์ → เปิดบนมือถือ 390px → ส่ง → ส่งซ้ำ (แก้) → ธงขึ้นในตาราง → ติดตามแล้ว → ลิงก์ตายเมื่อเปลี่ยนเป็นรับรถ/ยกเลิก
- ความเสี่ยง: ลิงก์หลุดไปคนอื่น (เห็นแค่ชื่อ+ตำแหน่ง ไม่มีเบอร์/บัตร, ยกเลิกได้) · backend ไม่ได้ sync = ฟีเจอร์ไม่ทำงานบน prod · rollback: ซ่อนปุ่ม/คอลัมน์ฝั่ง hr-service (collection ใหม่ ไม่กระทบของเดิม)

## Log
- 1 ธ.ค. 69 ร่างจาก canvas · Bew ขอ UI กระชับ ลด hint

- 1 ธ.ค. 69 อนุมัติตามคำแนะนำ + เพิ่มชุดคำถามแบบเวอร์ชัน (canvas artboard 6)

- 1 ธ.ค. 69 สร้างตาม Plan ข้อ 1–11 · ต่างจาก spec: **ลิงก์/คำตอบผูก `requisitionId` ไม่ใช่ dailyKey** (คนยังไม่มีรหัส พจส. ไม่ต้องย้ายคีย์ตอนผูกรหัส) → `_id` คำตอบ = `<requisitionId>:<date>` · body ออกลิงก์ = `{ requisitionIds }` · ลิ้นชักรายคนเป็น modal (`ModalShell`) · คำตอบนำเข้า (`source: import`) ไม่ขึ้นธง
- ทดสอบบน `hr_service_qa`: ตรวจคำตอบ/วันที่/แก้ซ้ำ/เวอร์ชันเก่า/กติกาข้ามวัน/ติดตามแล้ว/ร่าง-เผยแพร่/ยกเลิกลิงก์/RC Alert ผ่าน · นำเข้า dry-run บน prod: ผูกได้ 48 วัน-คน · 12 ชื่อ (25 คำตอบ) เป็นคนที่ยกเลิกแล้วไม่มีคำขอให้ผูก → ข้าม
