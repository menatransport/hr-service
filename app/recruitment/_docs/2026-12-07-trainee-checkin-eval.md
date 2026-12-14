# ลงเวลาฝึกงาน (เซลฟี่ + GPS) → ประเมินรายวัน · ลิงก์เดียว  ·  สถานะ: เสร็จ · deploy 7 ธ.ค. 69  ·  7 ธ.ค. 2569

ต่อยอดจาก `2026-12-01-trainee-daily-eval.md` (ชุดคำถาม/เวอร์ชัน/ระดับธง/ลิ้นชัก ใช้ของเดิมทั้งหมด)

## Intent
- ปัญหา: ตอนนี้ RC ต้องส่งลิงก์รายคน · ไม่รู้ว่าวันนั้นคนขับมาฝึกจริงไหม/อยู่ที่ไหน · ประเมินได้แค่วันนี้/เมื่อวาน ลืมแล้วหาย
- ผู้ใช้: คนขับขั้น **ฝึกงาน** (มือถือ) · RC/ฝ่ายบุคคล (แท็บฝึกงาน › สถานะฝึกงาน)
- ผลที่ต้องการ:
  - ลิงก์เดียวทั้งบริษัท (ติดกลุ่ม LINE / QR ที่แพล้นท์ได้) → คนขับเลือกชื่อตัวเอง → ระบบดึงข้อมูลให้
  - ทุกวันฝึก: เซลฟี่ + GPS = **เริ่มฝึก** → กด **ฝึกเสร็จ** → ประเมินวันนั้นได้
  - ประเมินย้อนหลังได้ทุกวันที่ลงเวลาไว้ (ในช่วงฝึกครั้งนี้)
  - RC เห็นเวลาเริ่ม/เสร็จ + รูป + จุดบนแผนที่ ในตารางเดิม
- ไม่รวม: ติ๊ก `ฝ` ในตารางอัตโนมัติจากการลงเวลา · เช็กรัศมีแพล้นท์ (ยังไม่มีพิกัดแพล้นท์) · Face match · แจ้งเตือน LINE

## Spec
### หน้าคนขับ `/recruitment/train` (มือถือ, ไม่ต้อง login, noindex)
```
① เลือกชื่อ (ครั้งแรกในเครื่องนี้)          ② ยืนยันวันเกิด
 ┌ 🔍 ค้นหาชื่อ / ชื่อเล่น                 ┌ สมชาย ใจดี (ต้น)
 │ สมชาย ใจดี (ต้น) · SCG ท่าหลวง   ›     │ วันเกิด [วัน▾][เดือน▾][ปี พ.ศ.▾]
 │ ...เฉพาะคนที่อยู่ขั้นฝึกงาน            └ [ยืนยัน]   ไม่ใช่ฉัน
                                         → จำเครื่องนี้ไว้จนฝึกจบ — เปิดครั้งต่อไปเข้าหน้า ③ เลย

③ หน้าหลักวันนี้ (การ์ดเดียว ปุ่มใหญ่ปุ่มเดียวตามสถานะ)
 สมชาย ใจดี · ฝึกวันที่ 6 · ครูฝึก ...
 ┌──────────────────────────────┐
 │ ยังไม่เริ่ม     → [📷 เริ่มฝึก]          (เปิดกล้องหน้า + ขอ GPS)
 │ กำลังฝึก 08:12 → [✓ ฝึกเสร็จ]
 │ เสร็จ 16:40    → [ประเมินวันนี้]  → ✓ ประเมินแล้ว [แก้]
 └──────────────────────────────┘
 ค้างประเมิน (2)   จ. 4 ธ.ค. ›   อ. 5 ธ.ค. ›      ← ย้อนหลัง
 ประวัติ 7 วัน: ● ● ● ○ ● ● ●  (ลงเวลา/ประเมิน)
```
- เริ่มฝึก: ถ่ายเซลฟี่ (กล้องหน้า, `capture="user"`, ย่อ ≤1280px JPEG ในเครื่องก่อนส่ง) + GPS (`lat,lng,accuracy`) — **ต้องได้ทั้งคู่** · ไม่ให้ GPS = ขึ้นวิธีเปิดสั้น ๆ · เวลาใช้ของ server
- ฝึกเสร็จ: แตะเดียว เก็บเวลา + GPS (ไม่ถ่ายรูปซ้ำ) → เข้าแบบประเมินทันที
- ประเมิน = ฟอร์มเดิม (`EvalQuestions`) · วันที่ประเมินได้ = วันที่ **เริ่มฝึก + ฝึกเสร็จ** แล้ว ในช่วงฝึกครั้งนี้ · ลืมกดฝึกเสร็จ → วันถัดไปถือว่าเสร็จอัตโนมัติ (ประเมินย้อนหลังได้)
- คนขับลงเวลาย้อนหลัง **ไม่ได้** (รูป/GPS ต้องเป็นของวันนั้น) — วันที่ลืม ให้ RC ลงเวลาแทน
- ลิงก์รายคนเดิม `/recruitment/eval/[token]` → redirect มาหน้านี้แบบเลือกชื่อไว้แล้ว (ยังต้องยืนยันวันเกิด)

### ฝั่ง RC (แท็บฝึกงาน › สถานะฝึกงาน)
- ปุ่ม **ลิงก์ประเมิน** → dialog เล็ก: ลิงก์เดียว [คัดลอก] + QR (ดาวน์โหลดไปติดแพล้นท์) + วันนี้ลงเวลาแล้ว x/y คน
- ช่องวันในตาราง: จุดมุมช่องเพิ่ม “ลงเวลาแล้ว” · ลงเวลาแต่ไม่มี `ฝ` = ขอบเตือนให้ RC ตรวจ
- ลิ้นชักรายคน: แถวรายวัน = เริ่ม–เสร็จ · รูปเซลฟี่ (คลิกขยาย) · ลิงก์ Google Maps + ความแม่นยำ ± ม. · ผลประเมินเดิม
- **RC ลงเวลาแทน**: ในลิ้นชักรายคน แถววันที่ไม่มีการลงเวลา → [ลงเวลาแทน] ใส่เวลาเริ่ม–เสร็จ + เหตุผล (ไม่มีรูป/GPS, ติดป้าย “RC ลงแทน”) → คนขับประเมินวันนั้นย้อนหลังได้ · RC แก้เวลา/ลบเคลียร์ได้ทุกแถว (รวมที่คนขับลงเอง — ลบ = รูปหายด้วย, คนขับลงใหม่ได้วันนี้) · แบบประเมินไม่ถูกแตะ
- ธงใหม่ (เฝ้าดู): วัน `ฝ` ที่ไม่ได้ลงเวลา · GPS แม่นยำแย่ > 200 ม.
- รูปเกิน 30 วัน: แถวรายวันขึ้น “รูปถูกลบตามรอบ 30 วัน” (เวลา + GPS ยังอยู่)

### API (public ทั้งหมดผ่าน mena-backend-services → ต้อง sync + push backend)
- `GET  /api/recruitment/public/train` → `[{ id, name, nickname, plant }]` เฉพาะขั้นฝึกงาน (ไม่มีเบอร์/รหัส)
- `POST /api/recruitment/public/train/session` `{ id, birthDate }` → `{ session }` (เก็บ localStorage, ส่งกลับใน header `x-train-session`) · เทียบกับ `birthDate` ในใบสมัคร · ผิด 5 ครั้ง/15 นาที/คน = ล็อก · ใบสมัครไม่มีวันเกิด = ขึ้น “ติดต่อ RC” (RC กรอกวันเกิดในใบสมัครก่อน)
- `GET  /api/recruitment/public/train/me` → คน + สถานะวันนี้ + วันค้างประเมิน + ชุดคำถาม · session ตาย/จบฝึก = 401 → กลับหน้าเลือกชื่อ
- `POST …/train/checkin` multipart `{ photo, lat, lng, accuracy }` · `POST …/train/finish` `{ lat, lng, accuracy }`
- `POST …/train/eval` `{ date, answers, formVersion }` → ใช้ `submitEval` เดิม แต่เปลี่ยนเงื่อนไขวันที่ = วันที่ลงเวลาแล้ว
- `GET /api/recruitment/trainee-checkins?month=` (สิทธิ์เดียวกับ trainee-board) · รูป = presigned 10 นาที
- `PUT /api/recruitment/trainee-checkins/[id]` `{ startAt, endAt, note }` RC ลงแทน · `DELETE` ได้เฉพาะ `source: rc`
- `GET /api/cron/media-retention` (มีอยู่แล้ว, 02:00 ทุกวัน) เพิ่มขั้น: ลบรูปลงเวลาที่ `startAt` เกิน 30 วัน → `$unset photoKey` + `photoPurgedAt`
- `proxy.ts` เปิด `/recruitment/train`

### ข้อมูล (Mongo ใหม่ / additive)
- `trainee_checkins` `_id`=`<requisitionId>:<date>` · `source: self|rc` · `startAt` `startGeo?{lat,lng,acc}` `photoKey?` `photoPurgedAt?` `endAt?` `endGeo?` `endAuto?` `rc?{by,at,note}` `meta{ip,ua}` · index `{date}` `{photoKey, startAt}`
- `trainee_train_sessions` `_id`=token สุ่ม 256 บิต · `requisitionId` `createdAt` `lastSeenAt` · ใช้ได้ตราบที่ยังขั้นฝึกงาน · `trainee_eval_links` เดิมเก็บไว้ (redirect)
- รูป S3 private: `recruitment/trainee-checkins/<requisitionId>/<date>/<leaf>.jpg` (`mediaKeys` เพิ่มหนึ่งตัว)
- `trainee_evals` เดิม ไม่เปลี่ยน schema

### ตัดสินแล้ว (Bew 7 ธ.ค. 69)
1. เลือกชื่อ → ยืนยัน **วันเกิด** → จำเครื่อง ครั้งต่อไปไม่ต้องเลือกใหม่ (จนพ้นขั้นฝึกงาน / กด “ไม่ใช่ฉัน”)
2. ฝึกเสร็จ = แตะเดียว + GPS ไม่ถ่ายรูป · ลืมกด → วันถัดไปปิดให้อัตโนมัติ
3. ประเมินย้อนหลังได้ทุกวันที่ลงเวลาในช่วงฝึกครั้งนี้
4. วันที่คนขับไม่ได้ลงเวลา → **RC ลงเวลาแทนได้** แล้วคนขับประเมินวันนั้นได้
5. รูปเซลฟี่ **ลบอัตโนมัติเมื่อครบ 30 วัน** (ต่อท้าย cron `media-retention` เดิม) · เวลา/GPS เก็บต่อ

## Plan
| # | ไฟล์ | ทำอะไร |
|---|------|--------|
| 1 | `_lib/trainee-checkin.ts` (client-safe) | ชนิด, สถานะวัน (not-started/training/done), วันค้างประเมิน, ธงใหม่ |
| 2 | `_lib/trainee-checkin-store.ts` + `lib/s3.ts` (`mediaKeys.traineeCheckin`) | sessions, รายชื่อฝึกงาน, ยืนยันวันเกิด+lock, checkin/finish, auto-finish, RC ลงแทน, list เดือน, ลบรูป 30 วัน |
| 3 | `_lib/trainee-eval-store.ts` | `submitEval` รับ session แทน token · เงื่อนไขวัน = ลงเวลาแล้ว · token เดิม → redirect |
| 4 | `app/api/recruitment/public/train/**` | list / session / me / checkin / finish / eval |
| 5 | `app/api/recruitment/trainee-checkins/[id]` · `trainee-evals/route.ts` · `app/api/cron/media-retention/route.ts` | RC ลงแทน PUT/DELETE · ข้อมูลเดือนเติม `checkins[]` ใน GET trainee-evals เดิม · cron ลบรูป 30 วัน |
| 6 | `app/recruitment/train/page.tsx` + `_components/train-portal.tsx` (+ `selfie-capture.tsx`) | หน้ามือถือ 3 ขั้น, ย่อรูปในเครื่อง, ขอ GPS |
| 7 | `app/recruitment/eval/[token]/page.tsx` | redirect → `/recruitment/train?p=<id>` |
| 8 | `_components/admin/trainee-eval-links.tsx` | dialog ลิงก์เดียว + QR + นับลงเวลาวันนี้ |
| 9 | `trainee-matrix.tsx` · `trainee-eval-drawer.tsx` · `trainee-daily-section.tsx` | จุดลงเวลา, ขอบเตือน, แถวรายวันมีรูป/แผนที่, ปุ่ม RC ลงเวลาแทน, ธงใหม่ |
| 10 | `proxy.ts` · `app/desk/manual` | เปิด public path · คู่มือ |

- ลำดับ deploy: hr-service commit → `node services/hr/scripts/sync.mjs ../hr-service` (stage เฉพาะไฟล์ข้อ 1–5) → push backend (DO) → push hr-service (Vercel)
- Verify: `npx tsc --noEmit` + `npx eslint` · API local ปิด `HR_API_URL` บน `hr_service_qa` · qa-tester มือถือ 390px: เลือกชื่อ → วันเกิดผิด/ถูก → ปิดเปิดใหม่ไม่ต้องเลือกชื่อ → เริ่มฝึก (รูป+GPS จำลอง) → ฝึกเสร็จ → ประเมิน → ย้อนหลัง → RC เห็นรูป/แผนที่ → RC ลงแทน → ประเมินวันนั้น → cron `?dry=1` เห็นรูปเกิน 30 วัน → พ้นขั้นฝึกแล้ว session ตาย
- ความเสี่ยง: GPS ใน in-app browser ของ LINE บางรุ่นถูกบล็อก (มีปุ่ม “เปิดใน Chrome/Safari”) · รูปใหญ่บนเน็ตช้า (ย่อในเครื่อง) · backend ไม่ sync = ใช้ไม่ได้บน prod
- Rollback: redirect `/recruitment/eval/[token]` กลับเป็นหน้าเดิม + ซ่อนปุ่ม (collection ใหม่ ไม่กระทบของเดิม)

## Log
- 7 ธ.ค. 69 ร่างจากคำขอ Bew: ลิงก์เดียว เลือกชื่อเอง · เซลฟี่+GPS เริ่มฝึก · ประเมินหลังฝึกเสร็จ · ย้อนหลังได้
- 7 ธ.ค. 69 Bew ตัดสิน: ยืนยันด้วยวันเกิด + จำเครื่อง · ข้อ 2–3 ตามแนะนำ · RC ลงเวลาแทนได้ · ลบรูปอัตโนมัติ 30 วัน → สถานะ อนุมัติ
- 7 ธ.ค. 69 สร้างตาม Plan ข้อ 1–10 · ต่างจาก spec:
  - ไม่มี `GET /trainee-checkins?month=` แยก — `GET /trainee-evals` คืน `checkins[]` (+ `to`) แทน `links[]` ในคำขอเดียว · รูปใช้ `/api/media/…` (ต้องล็อกอิน, `?w=160` รูปย่อ) ไม่ presign เอง
  - `endAuto` คิดตอนอ่าน (วันที่ผ่านไปแล้ว = เสร็จ) ไม่เขียนลงฐาน
  - ถอด `public/eval/[token]` + `trainee-evals/links/**` + `eval-portal.tsx` · `/recruitment/eval/[token]` เด้งไป `/recruitment/train?p=<rqId>`
  - ลิงก์ที่แจกมี `?openExternalBrowser=1` (LINE เปิด Chrome/Safari เอง) · วันเกิดยอมปีที่ต่างกัน 543 (ใบที่กรอก พ.ศ. ในช่อง ค.ศ.)
  - คนที่ยังไม่เคยลงเวลา/ส่ง ไม่ขึ้นว่าขาดส่ง (เดิมดูจากการมีลิงก์)
- 7 ธ.ค. 69 ผลตรวจ: `tsc` ผ่าน · eslint ไฟล์ที่แตะผ่าน · `check_api_docs` / `check_db_names` ไม่มีรายการใหม่ · API บน `hr_service_qa` (server แยก :3101): วันเกิดผิด/ถูก · ไม่มี session = 401 · ประเมินก่อนลงเวลา/ก่อนฝึกเสร็จ = ปฏิเสธ · ลงเวลาซ้ำ = ปฏิเสธ · ประเมินวันนี้ + วันที่ RC ลงแทน ผ่าน · วันไม่ลงเวลา = ปฏิเสธ · cron `?dry=1` เจอรูปเกิน 30 วัน · ยังไม่ได้ลองฝั่ง RC ในเบราว์เซอร์ (ต้อง Google login)
- 7 ธ.ค. 69 e2e มือถือ 390px (Playwright, server QA :3101): ค้นหาชื่อ → วันเกิดผิด/ถูก → reload จำเครื่อง → เซลฟี่ + GPS → ฝึกเสร็จ → ตอบไม่ครบ/ครบ → แก้คำตอบ (เติมเดิม 7 ข้อ) → ไม่ใช่ฉัน → ลิงก์เก่าเด้ง ผ่านหมด · ไม่ล้นจอ · รูปทดสอบใน S3 + แถว QA ลบแล้ว
- 7 ธ.ค. 69 Bew ขอ (หลัง deploy): GPS บนจอคนขับเหลือแค่ไอคอน ✓ · รูปเต็มกรอบไม่เป็นวงกลม · RC แก้เวลา/ลบเคลียร์การลงเวลาได้ทุกแถว (`PUT` แก้แถวคนขับได้ เก็บรูป/GPS เดิม + `rc` ผู้แก้ · `end` ว่าง = เปิดให้กดฝึกเสร็จใหม่ วันนี้เท่านั้น · `DELETE` ลบทั้งแถว + เซลฟี่)
- 7 ธ.ค. 69 `next build` ผ่าน (สำเนาแยก, เฉพาะโค้ดที่ commit) · ปุ่มคัดลอกลิงก์คัดลอกแค่ URL (Bew แก้)
- 14 ธ.ค. 69 **ยึดผู้สมัคร ไม่ใช่ JR** (Bew — วสันต์ หล่าสะท้าน ถูกย้าย JR2611-003 → JR2611-042 แล้ววันที่ 13 ไม่ขึ้นบนบอร์ด): `trainee_checkins` / `trainee_evals` `_id` = `<applicationId>:<date>` (`requisitionId` ในแถว = JR ตอนนั้น) · session resolve JR ปัจจุบันจากใบสมัครทุกครั้ง (`getTraineeRecordByApplication()`) — ย้าย JR แล้วคนขับไม่หลุด · รายชื่อหน้าเลือกชื่อ id = ใบสมัคร (`?p=<requisitionId>` เดิมยังเลือกให้ได้) · บอร์ด/ลิ้นชัก map ด้วย `applicationId` (`evalKeyOf`) · บอร์ดเลือก JR ของรหัส: ใบที่ยังผูกคน > ไม่ยกเลิก > ยกเลิก (ปลดการผูกไม่ล้าง `drivercode`) · ย้ายข้อมูลเดิม `backups/trainee_by_applicant_2026-12.mts` (dry-run prod: checkins 85 · evals 122 · ชน 0 · หาใบสมัครไม่เจอ 0)
