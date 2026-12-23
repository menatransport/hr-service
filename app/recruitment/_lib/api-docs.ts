/**
 * เอกสาร API ของ **Mass Recruitment** — แหล่งข้อมูลเดียวของหน้า `/recruitment/admin/settings/api-docs`
 *
 * ขอบเขต = การยืนยันตัวตน + เส้นที่หน้าใต้ `/recruitment` เรียกใช้จริง (`API_DOCS_SCOPE`)
 * เส้นของ `/desk` (คำร้อง NCAC · บันทึกเคส · แบบสอบถาม · พนักงาน) ไม่อยู่ในเอกสารนี้โดยตั้งใจ
 * ใช้ได้ทั้ง server และ client (ข้อมูลล้วน ไม่แตะฐานข้อมูล)
 *
 * ⚠️ **เพิ่ม/แก้/ลบ route ใต้ `app/api/**` เมื่อไหร่ ต้องแก้ไฟล์นี้ในคอมมิตเดียวกัน**
 * แล้วเพิ่มบรรทัดใน `API_CHANGELOG` + ขยับ `API_DOCS_UPDATED` · ตรวจว่าครบด้วย
 * `node check_api_docs.mjs` (เทียบไฟล์ route จริงกับรายการในนี้ ขาด/เกินจะแจ้ง)
 *
 * รูปแบบ path ใช้ `{param}` แทน `[param]` ของ Next — ให้ตรงกับที่ใช้เรียกจริง
 */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * - `public`  เปิดสาธารณะ ไม่ต้องล็อกอิน
 * - `login`   ต้องมี session (คุกกี้ `hrs.session`) — ไม่มีได้ 401
 * - `open-get` เส้นอ่านที่ `proxy.ts` ไม่ได้ตรวจ session (หน้าที่เรียกอยู่หลังด่านล็อกอินแล้ว)
 */
export type ApiAccess = "public" | "login" | "open-get";

export interface ApiParam {
  name: string;
  in: "path" | "query" | "body" | "form";
  type: string;
  required?: boolean;
  desc: string;
}

export interface ApiEndpoint {
  method: HttpMethod;
  path: string;
  summary: string;
  description?: string;
  access: ApiAccess;
  params?: ApiParam[];
  /** รูปผลลัพธ์เมื่อสำเร็จ (200) — เขียนแบบย่อ */
  response?: string;
  /** สถานะผิดพลาดที่เฉพาะกับเส้นนี้ (นอกจาก 401/500 ที่มีทุกเส้น) */
  errors?: { status: number; when: string }[];
}

export interface ApiGroup {
  id: string;
  title: string;
  description: string;
  endpoints: ApiEndpoint[];
}

/** พาธที่อยู่ในขอบเขตเอกสาร — `check_api_docs.mjs` อ่านรายการนี้ไปเทียบกับ route จริง */
export const API_DOCS_SCOPE = ["/api/auth/", "/api/api-keys", "/api/recruitment/", "/api/drivers", "/api/uploads"];

export const API_DOCS_VERSION = "6.1.0";
export const API_DOCS_UPDATED = "2026-12-23";

/** ใหม่สุดอยู่บน · เวอร์ชัน: ต่อท้ายเส้นใหม่/ฟิลด์ใหม่ = minor · เปลี่ยนรูปแบบที่ของเดิมพัง = major */
export const API_CHANGELOG: { date: string; version: string; changes: string[] }[] = [
  {
    date: "2026-12-23",
    version: "6.1.0",
    changes: [
      "เพิ่มแพล้นท์เองได้ — `POST /api/recruitment/requisitions/plants` · `PATCH/DELETE /api/recruitment/requisitions/plants/{id}` · `GET /api/recruitment/requisitions/options` เพิ่ม `customPlants[]` (รวมใน `plants` แล้ว)",
    ],
  },
  {
    date: "2026-12-15",
    version: "6.0.0",
    changes: [
      "**ลายเซ็นของฉันหลายแบบ** — `GET /api/recruitment/my-signature` เพิ่ม `items[]` (`{ id, label, image, createdAt }` แบบหลักบนสุด) + `defaultId` (`image` = รูปแบบหลัก) · `POST` เพิ่มแบบใหม่ (`{ image, label?, default? }` ไม่เกิน 5 แบบ) · `PATCH/DELETE /api/recruitment/my-signature/{id}` เปลี่ยนชื่อ/ตั้งหลัก/ลบรายแบบ · ถอด `PUT` และ `DELETE` แบบทั้งก้อน",
    ],
  },
  {
    date: "2026-12-14",
    version: "5.0.0",
    changes: [
      "**ลงเวลา/ประเมินฝึกงานยึดผู้สมัคร ไม่ใช่ JR** — `id` ของ `trainee-checkins/{id}` / `trainee-evals/{id}` เปลี่ยนเป็น `<applicationId>:<YYYY-MM-DD>` (ของเดิม `<requisitionId>:…` ย้ายแล้ว) · แถวเพิ่ม `applicationId` (`requisitionId` = JR ตอนนั้น) · `GET /api/recruitment/public/train` `id` = ใบสมัคร + เพิ่ม `requisitionId` · session ไม่หลุดเมื่อ RC ย้าย JR",
    ],
  },
  {
    date: "2026-12-07",
    version: "4.16.0",
    changes: [
      "**ลงเวลาฝึกงาน + ประเมิน ลิงก์เดียว** `/recruitment/train`: `GET /api/recruitment/public/train` (รายชื่อ) · `POST/DELETE …/train/session` (ยืนยันวันเกิด) · `GET …/train/me` · `POST …/train/checkin` (เซลฟี่ + GPS) · `POST …/train/finish` · `POST …/train/eval` — ทุกเส้นยกเว้นรายชื่อ/ยืนยัน ต้องมี header `x-train-session`",
      "RC ลงเวลาแทน/แก้เวลา/ลบเคลียร์ทุกแถว: `PUT/DELETE /api/recruitment/trainee-checkins/{id}` · `GET /api/recruitment/trainee-evals` เพิ่ม `to` + `checkins[]` แทน `links[]`",
      "ถอด `GET/POST /api/recruitment/public/eval/{token}` · `POST /api/recruitment/trainee-evals/links` · `DELETE …/links/{token}` — ลิงก์รายคนเดิมเด้งไปหน้าใหม่",
    ],
  },
  {
    date: "2026-12-04",
    version: "4.15.0",
    changes: [
      "เพิ่ม `GET /api/drivers/exits` — พจส. ที่พ้นสภาพในทะเบียนประวัติ **แบบแถวแบน** มีคอลัมน์ `reasonCode` แยก (+ ป้าย · หมวด · รหัสรอง · ประเภทการออก · ควบคุมได้?) · กรองปี/เดือนตาม **วันพ้นสภาพ** · `kind` · `reasonCode` · วันที่เริ่มงาน `startDate` คู่กับวันพ้นสภาพ `exitDate` · อายุงานนับถึงวันพ้นสภาพ · ไม่มีข้อมูลส่วนบุคคล",
    ],
  },
  {
    date: "2026-12-02",
    version: "4.14.0",
    changes: [
      "`GET /api/drivers` · `GET /api/drivers/{drivercode}` — `recruitment` เพิ่ม `status` · `statusLabel` และ**ไม่มีใบที่ใช้งานอยู่ = ใบล่าสุดที่เคยผูกรหัสนี้ รวมใบยกเลิก/หลุดจากอัตรา** (เดิมเป็น `null`) ได้ `jr` + `requestedOn` วันที่แจ้งสรรหา · วันฝึก/รับรถของใบยกเลิกเป็น `null` · `mainStatus` ยังคิดจากใบที่ใช้งานอยู่เท่านั้น",
      "`POST /api/drivers/export` แต่ละแถวเพิ่ม `requisition` (`jr` · `requisitionId` · `requestedOn` · `status` · `linked`) | `null` — Excel ทะเบียนมีคอลัมน์ เลข JR · วันที่แจ้งสรรหา · สถานะ JR",
    ],
  },
  {
    date: "2026-12-01",
    version: "4.13.0",
    changes: [
      "เพิ่ม **แบบประเมินฝึกงานรายวัน** (ลิงก์รายคน `/recruitment/eval/{token}`): `GET/POST /api/recruitment/public/eval/{token}` (ไม่ต้องล็อกอิน · 20 ครั้ง/ชม./token) · `GET /api/recruitment/trainee-evals?month=` · `POST /api/recruitment/trainee-evals/links` · `DELETE …/links/{token}` · `PATCH /api/recruitment/trainee-evals/{id}` (ติดตามแล้ว)",
      "ชุดคำถามแก้ได้แบบมีเวอร์ชัน: `GET /api/recruitment/trainee-evals/form` · `PUT/DELETE …/form/draft` · `POST …/form/publish`",
      "`GET /api/recruitment/trainee-report` — `summary` เพิ่ม `evalFlags` และข้อความเพิ่มส่วน “ผลแบบประเมินฝึกงาน”",
    ],
  },
  {
    date: "2026-11-25",
    version: "4.12.0",
    changes: [
      "เพิ่ม **Exit Interview** (สิทธิ์ย่อย `exit-interview` · ปฏิเสธเมื่ออ่านสิทธิ์ไม่ได้): `GET/PUT /api/drivers/{drivercode}/exit-interview` · `GET /api/drivers/exit-interviews/summary` · `POST /api/drivers/exit-interviews/export`",
      "`resignation` เพิ่ม `controllable` · `owner` · `secondaryCodes` · `reasonSource` · Reason Code Master เพิ่ม `controllable` · `owner` · `evidence` · `evidenceType`",
    ],
  },
  {
    date: "2026-11-12",
    version: "4.11.0",
    changes: [
      "`GET /api/drivers` · `GET /api/drivers/{drivercode}` เพิ่ม **สถานะหลัก** `mainStatus` (`working` ปฏิบัติงาน · `training` ฝึกงาน · `resigned` พ้นสภาพ · `transferred` ย้ายไปรถร่วม · `to_pjs` ย้ายไปพจส.) + `mainStatusLabel` — `status` เดิม (active/resigned) ยังส่งอยู่",
      "เพิ่ม `recruitment` — `jr` · `requisitionId` · `requestedOn` (วันที่แจ้งสรรหา) · `trainingStartOn` (วันที่เริ่มฝึกงาน) · `handoverMarkedOn` (RC ลง `ร`) · `handoverOn` (วันที่รับรถแล้ว) จากคำขอสรรหาที่ผูกรหัส · ไม่ได้มาจากคำขอสรรหา = `null`",
      "เติมช่องที่มีในไฟล์ Excel หน้าทะเบียนแต่ API ยังไม่มี — `birthDate` · `age` · `employment.tenureDays` · `vehicle` มีเลขรถ/ทะเบียนที่กรอกในทะเบียนเมื่อไม่พบรถใน ATMS และลูกค้า/แพล้นท์ของคนที่ไม่มีรถ (เดิม `vehicle: null` ทั้งก้อน)",
    ],
  },
  {
    date: "2026-11-09",
    version: "4.10.0",
    changes: [
      "เพิ่ม `GET /api/recruitment/criminal-record` — ผลตรวจประวัติอาชญากรรมรายคนจากชีต “สรุปรายชื่อตรวจประวัติ” (Google Apps Script) · ใช้ในคอลัมน์ผลประวัติอาชญากรรมของหน้าผู้สมัคร (รอฝึกงาน → รับรถแล้ว) และหน้าประวัติ พจส.",
    ],
  },
  {
    date: "2026-11-09",
    version: "4.9.0",
    changes: [
      "`GET /api/recruitment/applications` — `ApplicationSummary` มีฟิลด์ `nickname` (ชื่อเล่นจากข้อ “ชื่อเล่น” ในฟอร์ม · ว่าง = ไม่ได้ตอบ)",
    ],
  },
  {
    date: "2026-11-09",
    version: "4.8.0",
    changes: [
      "`PUT /api/drivers/{drivercode}/daily` รับรหัส `ร` (พจส.รอรับรถ) — RC ลงเองเมื่อคนฝึกงานพร้อมรับรถ",
      "`GET /api/recruitment/pipeline` — **รอรับรถ = RC ลง `ร` ในตารางสถานะฝึกงาน** แทน 3 เงื่อนไขเดิม (ฝึกครบ 10 วัน + ปฐมนิเทศ + ST ผ่าน) · `handoverReady` เหลือเป็นความคืบหน้าอย่างเดียว · เพิ่ม `handoverMarkedOn` (วันแรกของรอบ `ร` ล่าสุด)",
    ],
  },
  {
    date: "2026-11-09",
    version: "4.7.0",
    changes: [
      "`PUT /api/drivers/{drivercode}/status` รับ `status: \"to_pjs\"` (ย้ายไปพจส. · วันที่ + หมายเหตุ) — เก็บเป็นพ้นสภาพ · `resignation.kind` เพิ่ม `pjs`",
    ],
  },
  {
    date: "2026-11-08",
    version: "4.6.0",
    changes: [
      "เพิ่ม `GET/PUT/DELETE /api/recruitment/my-signature` — ลายเซ็นประจำตัวเจ้าหน้าที่ตาม session",
      "เพิ่ม `GET/POST/DELETE /api/recruitment/applications/{id}/sign-link` + `POST /api/recruitment/public/sign/{token}` — ลิงก์ให้ผู้สมัครเซ็นเอกสารเองโดยไม่ต้องล็อกอิน (`/recruitment/sign/{token}`)",
      "`PUT …/hr-documents` รับ `signaturePatch` (`{ [key]: signature | null }`) — ลายเซ็นบันทึกเป็น patch ทับของในฐาน ไม่ลบลายเซ็นที่ผู้สมัครเพิ่งเซ็นผ่านลิงก์",
      "`DocFill` เพิ่ม `signatures` (คีย์ `<ฉบับ>:<ช่อง>` เช่น `contract:employer` → `{ image, name, by, employeeId, signedAt }`) — `PUT …/hr-documents` และ `POST …/hr-documents/prints` เก็บลายเซ็นไปด้วย",
    ],
  },
  {
    date: "2026-11-06",
    version: "4.5.1",
    changes: [
      "`GET /api/drivers/{drivercode}/documents/{fileId}` ตอบ 403 เมื่อฝ่าย/แผนกไม่มีสิทธิ์ย่อย “↳ ประวัติ” — หน้าประวัติรายคนเปิดดูได้ทุกคนแล้ว แต่เอกสารเห็นเฉพาะผู้มีสิทธิ์",
    ],
  },
  {
    date: "2026-11-04",
    version: "4.5.0",
    changes: [
      "`GET /api/recruitment/pipeline` เพิ่มสถานะรถในแต่ละแถว — `vehicleStatus` (`ready` | `notReady` | `null`) · `vehicleStatusLabel` (พร้อมใช้งาน / ยังไม่พร้อมใช้งาน) · `vehicleStatusReason` (ขั้นซ่อม) · `vehicleStatusDue` (กำหนดเสร็จ `YYYY-MM-DD` ถ้ามี)",
    ],
  },
  {
    date: "2026-11-04",
    version: "4.4.0",
    changes: [
      "`PATCH /api/recruitment/requisitions/{id}` รับ `details` — แก้คำขอ + ครูฝึก/รถ ทั้งก้อนในครั้งเดียว (ช่องเดียวกับตอนขออัตรา รวมวันที่แจ้ง · เลขที่คำขอคงเดิม) · ใบที่ยกเลิกแล้วแก้ไม่ได้",
      "เพิ่ม `GET /api/recruitment/requisitions/options` — ตัวเลือกฟอร์มขออัตรา (พจส. · รถ · แพล้นท์ · ผู้สมัคร) โหลดเมื่อกดเพิ่มอัตรา",
      "เพิ่ม `GET /api/recruitment/pipeline` —รอสรรหา · รอฝึกงาน · ฝึกงาน · รอรับรถ (รอรับรถ = ฝึกครบ 10 วันเฉพาะวันฝึกงาน + ปฐมนิเทศ + ST ผ่าน)",
      "`PUT /api/drivers/{drivercode}/status` รับ `status: \"transferred\"` (ย้ายไปรถร่วม · วันที่ + หมายเหตุ) — เก็บเป็นพ้นสภาพ · `resignation.kind` = `resign` | `transfer`",
    ],
  },
  {
    date: "2026-11-03",
    version: "4.3.0",
    changes: [
      "เรียกเส้นที่ต้องล็อกอินด้วย header `x-api-key` แทนคุกกี้ได้ — สร้าง key ที่กล่อง “API key ของฉัน” บนหน้านี้ · key ผูกกับคนสร้าง ได้ข้อมูลและสิทธิ์ชุดเดียวกับคนนั้น การแก้ไขลงชื่อคนนั้น",
      "key อ่านอย่างเดียว (ค่าเริ่มต้น) ยิง POST/PUT/PATCH/DELETE ได้ `403` · key ผิด/ยกเลิก/หมดอายุ (90 วัน) ได้ `401` · เจ้าของเป็น Inactive ใน NCAC = key ถูกยกเลิกเอง",
    ],
  },
  {
    date: "2026-11-03",
    version: "4.2.0",
    changes: [
      "เพิ่ม `GET /api/drivers?year=&month=` — ทะเบียน พจส. ทั้งหมด ข้อมูลชุดเดียวกับไฟล์ Excel หน้าทะเบียน (รวมตำแหน่ง · บัญชีรับเงิน · ที่มาในทะเบียน) · กรองตามวันเริ่มงานรายปี/รายเดือนได้",
      "`GET /api/recruitment/applications` — รับ `year` / `month` (กรองตามวันที่ส่งใบ ได้ทุกใบในช่วง ไม่จำกัด 500) · แต่ละแถวเพิ่ม `statusLabel` · `exitReasonLabel` · `form` (คำตอบในฟอร์มทั้งใบ ชุดเดียวกับไฟล์ Excel หน้าผู้สมัคร)",
      "`year` รับทั้ง ค.ศ. และ พ.ศ. · `month` เป็น `1`–`12` คู่กับ `year` หรือ `YYYY-MM` · นับช่วงตามเวลาไทย",
    ],
  },
  {
    date: "2026-10-19",
    version: "4.1.0",
    changes: [
      "ทะเบียน พจส. อ่านจากทะเบียนของฝ่ายบุคคล (นำเข้า Excel ทะเบียน 2026 + รับเข้าจากหน้าติดตามพนักงานใหม่) แทน `Boom_ETL.main_driver` · `status` ตามทะเบียนนั้น",
      "`GET /api/drivers/{drivercode}` — เพิ่ม `license.number` · `license.type` · `idCard.number` (เลขบัตร 13 หลัก ตัวเลขล้วน) · `contact.phoneAlt` · `contact.emergency` · พ้นสภาพแล้วเป็น `null` ทั้งกลุ่มตามเดิม (เลขบัญชีธนาคารไม่ออกทาง API)",
      "เพิ่ม `PATCH /api/drivers/{drivercode}` — แก้ประวัติ ส่งเฉพาะช่องที่เปลี่ยน · ตอบรูปเดียวกับ `GET`",
    ],
  },
  {
    date: "2026-10-01",
    version: "4.0.0",
    changes: [
      "ไฟล์ของ Mass Recruitment ย้ายขึ้น **S3 แบบ private** ใต้ `mass-image/` (เลิกเก็บไฟล์ใน MongoDB) · ลิงก์ที่คืน/เก็บเป็น `/api/media/{key}` ซึ่งตรวจสิทธิ์แล้วเด้ง 302 ไปลิงก์ presigned อายุ 10 นาที",
      "เพิ่ม `POST /api/recruitment/public/uploads` (ผู้สมัครอัปไฟล์ร่าง ต้องส่ง `draftId` + `slot`) และ `POST /api/recruitment/applications/{id}/files` (ฝ่ายบุคคลอัปแทนผู้สมัคร)",
      "`POST /api/uploads` **ต้องล็อกอินแล้ว** (เหลือไว้แนบรูปคำร้องฝั่ง desk) — ฟอร์มสมัครงานย้ายไป `public/uploads`",
      "`PATCH /api/recruitment/applications/{id}` — `files` รับเฉพาะลิงก์ในโฟลเดอร์ของใบนั้น · ไฟล์ที่ถูกแทน/ถอดถูกลบจาก S3",
      "`GET /api/drivers/{drivercode}/documents/{fileId}` ตอบ 302 ไปลิงก์ presigned แทนการส่งไฟล์ · `DriverDocument` มีฟิลด์ `key`",
      "เพิ่มเอกสารของ `/api/recruitment/doc-slots` (มีอยู่แล้วแต่ตกหล่นจากหน้านี้)",
    ],
  },
  {
    date: "2026-10-01",
    version: "3.0.0",
    changes: [
      "`POST /api/drivers/{drivercode}/documents` — **รับเฉพาะรูปภาพ** JPG · PNG · WebP (เลิกรับ PDF / Word → 400) · ไฟล์ที่แนบไว้ก่อนหน้ายังเปิด/ลบได้ตามเดิม",
    ],
  },
  {
    date: "2026-09-29",
    version: "2.5.0",
    changes: [
      "เพิ่ม `POST /api/recruitment/import` — นำเข้าใบสมัครจากไฟล์ Excel ของ Google Form (ตรวจไฟล์ `commit=false` / นำเข้าจริง `commit=true`) คืน `ImportReport`",
      "สถานะใบสมัครเพิ่ม `working` (ปฏิบัติงาน) ต่อจาก `training` · `PATCH /api/recruitment/requisitions/{id}` ผูกใบ `working` แล้วคำขอเป็น `filled` เหมือน `training`",
    ],
  },
  {
    date: "2026-09-29",
    version: "2.4.0",
    changes: [
      "`POST …/hr-documents/prints` — **เขียนทับ ฉบับละแถว** (upsert ตาม `applicationId` + `docId`) ไม่เก็บต่อท้ายทุกครั้งแล้ว · `GET …/hr-documents` คืน `prints` เป็นการพิมพ์ล่าสุดของแต่ละฉบับ (มากสุด 3 แถว)",
    ],
  },
  {
    date: "2026-09-29",
    version: "2.3.0",
    changes: [
      "เพิ่มกลุ่ม “ทำเอกสาร” — บันทึกค่าที่กรอกในสัญญาจ้าง/สัญญาค้ำ/ยินยอมคืนเงินค้ำลงฐาน ต่อใบสมัครหนึ่งเอกสาร กันบันทึกทับกันด้วย `revision` (409) พร้อมเก็บประวัติทุกครั้งที่สั่งพิมพ์แยกต่างหาก",
    ],
  },
  {
    date: "2026-09-29",
    version: "2.2.0",
    changes: [
      "`PATCH /api/recruitment/applications/{id}` — รับ `rating` (Driver Rating: `questionId` → คำตอบใน master · `null` = ลบ) · `Application` มีฟิลด์ `rating: { answers, by, at }`",
      "`GET /api/recruitment/applications` — `ApplicationSummary` มีฟิลด์ `rating: { average, level, scored, count, total }` (คิดจากคำตอบในฟอร์ม + คะแนนที่ให้เอง)",
    ],
  },
  {
    date: "2026-09-29",
    version: "2.1.0",
    changes: [
      "`PATCH /api/recruitment/requisitions/{id}` + `applicationId` — ผูกใบสมัครได้ทุกสถานะยกเว้น `cancelled` (เดิมเฉพาะ `interview_passed` / `training`) · คำขอเป็น `matched` ทันที (`training` = `filled`)",
    ],
  },
  {
    date: "2026-09-29",
    version: "2.0.0",
    changes: [
      "`PATCH /api/recruitment/applications/{id}` — รับ `blacklist` (boolean) · `Application` / `ApplicationSummary` มีฟิลด์ `blacklist` เพิ่ม",
      "`PATCH /api/recruitment/applications/{id}` — `exitReason` รับ `\"other\"` คู่กับ `exitReasonNote` (บังคับ ≤ 200 ตัวอักษร) · ฟิลด์ `exitReasonNote` เพิ่มในผลลัพธ์",
      "`POST /api/recruitment/requisitions` — ถอด `replaceReason` ออก (ส่งมาก็ไม่อ่าน) · `hireType = \"replace\"` บังคับแค่ `replaceDrivercode` · ใบใหม่ได้ `replace.reason` / `replace.reasonLabel` เป็นค่าว่าง",
    ],
  },
  {
    date: "2026-09-23",
    version: "1.1.0",
    changes: [
      "เพิ่ม `GET /api/drivers/{drivercode}` — ประวัติ พจส. หนึ่งคนในรูปมาตรฐาน (ค่าว่างเป็น `null`, จัดกลุ่มตามเรื่อง) · พ้นสภาพแล้วไม่ส่งข้อมูลส่วนบุคคล (`personalHidden`)",
      "เพิ่ม `GET /api/drivers/{drivercode}/work?from=&to=` — สถานะรายวัน (`days`) และวันทำงานรายเดือน (`months`) แยกจากเส้นประวัติ",
    ],
  },
  {
    date: "2026-09-23",
    version: "1.0.0",
    changes: [
      "เผยแพร่เอกสาร API ฉบับแรก — การยืนยันตัวตนและทุกเส้นที่ Mass Recruitment ใช้",
      "เพิ่มกลุ่ม Reason Code Master — `/api/recruitment/resign-reasons` และเส้นหมวด `…/categories`",
      "`PUT /api/drivers/{drivercode}/status` — `reasonCode` เป็นรหัส master (เช่น `P4`) และรับ `exitType` เพิ่ม",
      "`POST /api/recruitment/requisitions` — `replaceReason` เป็นรหัส master · `replaceReasonNote` ไม่บังคับ",
    ],
  },
];

const P = (name: string, desc: string, type = "string"): ApiParam => ({
  name,
  in: "path",
  type,
  required: true,
  desc,
});

export const API_GROUPS: ApiGroup[] = [
  /* ------------------------------------------------------------------ auth */
  {
    id: "auth",
    title: "การยืนยันตัวตน",
    description:
      "ล็อกอินด้วย Google (โดเมน menatransport.co.th) แล้วส่งต่อให้ NCAC ออกสิทธิ์ ระบบเก็บ session เป็นคุกกี้ `hrs.session` ที่ลงลายเซ็น HMAC-SHA256 อายุ 3 เดือน · **ระบบอื่นเรียกด้วย header `x-api-key`** แทนได้ (สร้างที่กล่อง “API key ของฉัน” บนหน้านี้) — key ผูกกับคนสร้าง ได้ข้อมูล/สิทธิ์ของคนนั้น · เส้นจัดการ key ต้องล็อกอินด้วยคุกกี้เท่านั้น",
    endpoints: [
      {
        method: "GET",
        path: "/api/auth/google",
        summary: "เริ่มล็อกอินด้วย Google",
        description: "สุ่มค่า `state` เก็บในคุกกี้เพื่อกัน CSRF แล้ว redirect (302) ไปหน้ายินยอมของ Google",
        access: "public",
        params: [{ name: "next", in: "query", type: "string", desc: "พาธภายในที่จะกลับไปหลังล็อกอิน" }],
        response: "302 → accounts.google.com",
      },
      {
        method: "GET",
        path: "/api/auth/callback/google",
        summary: "รับผลล็อกอินจาก Google",
        description:
          "ตรวจ `state` → แลก `code` เป็น `id_token` → ส่งให้ NCAC ตรวจ → ออกคุกกี้ session → เข้า `/home` · ล้มเหลวทุกกรณีจะกลับหน้าล็อกอินพร้อมเหตุผล · **ห้ามย้ายพาธนี้** เพราะผูกกับ redirect URI ที่ลงทะเบียนไว้",
        access: "public",
        params: [
          { name: "code", in: "query", type: "string", required: true, desc: "รหัสจาก Google" },
          { name: "state", in: "query", type: "string", required: true, desc: "ต้องตรงกับคุกกี้ที่ออกไว้" },
        ],
        response: "302 → /home?welcome=1",
      },
      {
        method: "POST",
        path: "/api/auth/logout",
        summary: "ออกจากระบบ",
        description: "ลบคุกกี้ session · ใช้ POST เพื่อไม่ให้ prefetch ของลิงก์ทำให้หลุดจากระบบเอง",
        access: "public",
        response: "{ ok: true }",
      },
      {
        method: "GET",
        path: "/api/api-keys",
        summary: "API key ของฉัน",
        description: "รวมที่ยกเลิก/หมดอายุแล้วไม่เกิน 90 วัน · ไม่มีตัว key (เก็บแค่ hash)",
        access: "login",
        response: "[{ id, label, scope: \"read\"|\"write\", hint, createdAt, expiresAt, lastUsedAt, revokedAt, active }]",
      },
      {
        method: "POST",
        path: "/api/api-keys",
        summary: "สร้าง API key",
        description: "**key เต็มออกครั้งเดียวในคำตอบนี้** · อายุ 90 วัน · ใช้งานพร้อมกันได้ไม่เกิน 5 อันต่อคน · ต้องล็อกอินด้วยคุกกี้ (key สร้าง key ไม่ได้)",
        access: "login",
        params: [
          { name: "label", in: "body", type: "string", required: true, desc: "ชื่อ key ≤ 60 ตัวอักษร" },
          { name: "scope", in: "body", type: '"read" | "write"', desc: "ค่าเริ่มต้น `read` = GET อย่างเดียว" },
        ],
        response: "{ key: \"hrs_…\", info: ApiKeyInfo }",
        errors: [{ status: 400, when: "ไม่มีชื่อ หรือมี key ที่ใช้งานอยู่ครบ 5 อันแล้ว" }],
      },
      {
        method: "DELETE",
        path: "/api/api-keys/{id}",
        summary: "ยกเลิก API key",
        description: "ยกเลิกได้เฉพาะ key ของตัวเอง · มีผลภายใน 1 นาที",
        access: "login",
        params: [P("id", "รหัส key")],
        response: "{ revoked: true }",
        errors: [{ status: 404, when: "ไม่พบ key หรือถูกยกเลิกไปแล้ว" }],
      },
    ],
  },

  /* ---------------------------------------------------------------- drivers */
  {
    id: "drivers",
    title: "ทะเบียนประวัติ พจส.",
    description:
      "เขียนลง `hr_service.master_driver` / `trainee_daily` เท่านั้น — **ไม่แตะ `Boom_ETL`** ซึ่งเป็นกระจกเงาของ ETL",
    endpoints: [
      {
        method: "GET",
        path: "/api/drivers",
        summary: "ทะเบียน พจส. ทั้งหมด (กรองปี/เดือนได้)",
        description:
          "ข้อมูลชุดเดียวกับไฟล์ Excel ที่ส่งออกจากหน้าทะเบียน (+ สถานะหลัก และวันแจ้งสรรหา/เริ่มฝึก/รับรถจากคำขอสรรหา) · เรียงตามรหัส · ไม่ส่งช่วง = ทุกคนในทะเบียน · ส่ง `year` / `month` = เฉพาะคนที่ **วันเริ่มงาน** อยู่ในช่วงนั้น · แต่ละแถวรูปเดียวกับ `GET /api/drivers/{drivercode}` ไม่มี `documents` · พ้นสภาพแล้ว `contact` `license` `idCard` `bank` เป็น `null`",
        access: "login",
        params: [
          { name: "year", in: "query", type: "number", desc: "ปี ค.ศ. หรือ พ.ศ. เช่น `2026` / `2569`" },
          { name: "month", in: "query", type: "1–12 | YYYY-MM", desc: "เดือน — เลขเดือนต้องคู่กับ `year` · หรือ `2026-10` ตัวเดียวจบ" },
        ],
        response:
          "DriverListItem[] — { drivercode, name, photoUrl, status, mainStatus, mainStatusLabel, birthDate, age, personalHidden, employment, recruitment, contact, license, idCard, vehicle, resignation, work, position, bank: { accountNo, branch }, lastEdit: { at, by }, registry: { source, at } }",
        errors: [{ status: 400, when: "`year` / `month` ผิดรูปแบบ หรือส่งเลขเดือนโดยไม่มี `year`" }],
      },
      {
        method: "GET",
        path: "/api/drivers/exits",
        summary: "พจส. ที่พ้นสภาพ (แถวแบน · มีคอลัมน์ reasonCode)",
        description:
          "หนึ่งคนหนึ่งแถว ไม่มีก้อนซ้อน — วางเป็นตาราง/Excel/BI ได้ทันที · เรียงวันพ้นสภาพใหม่→เก่า · `year` / `month` กรองตาม **วันพ้นสภาพ** (ต่างจาก `GET /api/drivers` ที่กรองวันเริ่มงาน) · `reasonCode` = รหัสหลักจาก Reason Code Master (ย้ายไปรถร่วม = `TRF` · ย้ายไปพจส. = `PJS`) ป้าย/หมวดเป็นค่า ณ เวลาที่บันทึก · `tenureMonths` / `tenureDays` = อายุงาน **ถึงวันพ้นสภาพ** · `jr` = ใบล่าสุดที่เคยผูกรหัส (รวมใบยกเลิก) · ไม่มีเบอร์โทร/เลขบัตร/ใบขับขี่/บัญชี · คนที่ “ฝึก 1-2 วันออก” ไม่อยู่ในทะเบียนจึงไม่อยู่ในเส้นนี้",
        access: "login",
        params: [
          { name: "year", in: "query", type: "number", desc: "ปี ค.ศ. หรือ พ.ศ. ของวันพ้นสภาพ เช่น `2026` / `2569`" },
          { name: "month", in: "query", type: "1–12 | YYYY-MM", desc: "เดือนของวันพ้นสภาพ — เลขเดือนต้องคู่กับ `year` · หรือ `2026-10` ตัวเดียวจบ" },
          { name: "kind", in: "query", type: "resign | transfer | pjs", desc: "แบบการพ้นสภาพ คั่นจุลภาคได้ · ไม่ส่ง = ทุกแบบ" },
          { name: "reasonCode", in: "query", type: "string", desc: "รหัสเหตุผลหลัก คั่นจุลภาคได้ ไม่สนตัวพิมพ์ เช่น `P4,N1`" },
        ],
        response:
          "DriverExit[] — { drivercode, name, exitKind: \"resign\"|\"transfer\"|\"pjs\", exitKindLabel, startDate, exitDate, reasonCode, reasonLabel, reasonCategory, secondaryReasonCodes: string[], exitType: \"vol\"|\"inv\"|\"disap\"|null, exitTypeLabel, controllable: \"yes\"|\"partial\"|\"no\"|\"na\"|null, controllableLabel, reasonOwner, reasonSource: \"status\"|\"wave1\"|\"wave2\", note, ownerType, ownerTypeLabel, position, branch, site, siteLabel, tenureMonths, tenureDays, vehicleCode, plateNo, customer, plant, jr, recordedAt, recordedBy }",
        errors: [{ status: 400, when: "`year` / `month` ผิดรูปแบบ หรือ `kind` ไม่ใช่ resign · transfer · pjs" }],
      },
      {
        method: "POST",
        path: "/api/drivers",
        summary: "เพิ่ม พจส./พจร. เข้าทะเบียน",
        description: "ปุ่ม “เพิ่มพนักงาน” บนหน้าทะเบียน · เอกสารอัปโหลดทีหลังบนหน้าประวัติ",
        access: "login",
        params: [
          { name: "ownerType", in: "body", type: "\"1\" | \"2\"", required: true, desc: "1 = พจส. · 2 = พจร." },
          { name: "drivercode", in: "body", type: "string", required: true, desc: "รหัสพนักงาน" },
          { name: "note", in: "body", type: "string", desc: "หมายเหตุ (ถ้ามี) ไม่เกิน 500 ตัวอักษร — เก็บที่ registry.note" },
          { name: "driverName · branch · startDate · phone · vehicleCode · customer · plant", in: "body", type: "string", desc: "ข้อมูลทะเบียน · วันที่เป็น YYYY-MM-DD" },
        ],
        response: "{ drivercode }",
        errors: [{ status: 400, when: "ข้อมูลไม่ครบ/ไม่ถูกต้อง หรือรหัสนี้อยู่ในทะเบียนแล้ว" }],
      },
      {
        method: "GET",
        path: "/api/drivers/{drivercode}",
        summary: "ประวัติ พจส. หนึ่งคน",
        description:
          "ข้อมูลชุดเดียวกับหน้าทะเบียนรายคน ในรูปมาตรฐาน: ค่าที่ไม่มีเป็น `null` · วันที่ `YYYY-MM-DD` · จัดกลุ่มตามเรื่อง · สถานะรายวัน/รายเดือนแยกไปที่ `…/work` · ถ้าพ้นสภาพแล้ว `contact`, `license`, `idCard` เป็น `null` และ `personalHidden: true` · **สถานะหลัก `mainStatus`**: พ้นสภาพตาม `resignation.kind` (`resign` → `resigned` · `transfer` → `transferred` · `pjs` → `to_pjs`) · ยังอยู่ + คำขอสรรหายังไม่รับรถ (ขั้นฝึกงาน/รอรับรถ) = `training` · ไม่ได้มาจากคำขอสรรหาแต่ ATMS ล่าสุด `ฝ` = `training` · นอกนั้น `working` · `recruitment` = คำขอสรรหาที่ผูกรหัสนี้ (ไม่นับใบยกเลิก · แก้ล่าสุดชนะ)",
        access: "login",
        params: [P("drivercode", "รหัส พจส.")],
        response:
          "{ drivercode, name, photoUrl, status: \"active\"|\"resigned\", mainStatus: \"working\"|\"training\"|\"resigned\"|\"transferred\"|\"to_pjs\", mainStatusLabel, birthDate, age, personalHidden, employment: { ownerType, branch, site, startDate, tenureMonths, tenureDays }, recruitment: { jr, requisitionId, requestedOn, status, statusLabel, trainingStartOn, handoverMarkedOn, handoverOn } | null, contact: { phone, phoneAlt, emergency: { name, relation, phone } }, license: { number, type, expiryDate, daysLeft }, idCard: { number, expiryDate, daysLeft }, vehicle: { code, plateNo, type, brand, model, customer, plant }, resignation: { kind: \"resign\"|\"transfer\"|\"pjs\", date, reasonCode, reasonLabel, category, exitType, note, recordedAt, recordedBy }, work: { latestStatus, latestStatusLabel, latestDate }, documents: [{ fileId, docType, docTypeLabel, name, contentType, size, uploadedAt, url }] }",
        errors: [{ status: 404, when: "ไม่พบรหัส พจส. ในทะเบียน" }],
      },
      {
        method: "PATCH",
        path: "/api/drivers/{drivercode}",
        summary: "แก้ประวัติ พจส.",
        description:
          "ส่งเฉพาะช่องที่เปลี่ยน (ค่าว่าง = ล้างช่องนั้น ยกเว้นช่องบังคับ) · ลงประวัติการแก้พร้อมผู้แก้ · ช่องที่แก้แล้วการนำเข้า Excel รอบถัดไปจะไม่ทับ · คนพ้นสภาพแล้วแก้ช่องข้อมูลส่วนบุคคลไม่ได้",
        access: "login",
        params: [
          P("drivercode", "รหัส พจส."),
          { name: "driverName · ownerType (1–4) · branch · customer · plant · position · vehicleCode · startDate", in: "body", type: "string", desc: "ข้อมูลทะเบียน · วันที่เป็น YYYY-MM-DD" },
          { name: "phone · phoneAlt", in: "body", type: "string", desc: "เบอร์ 9–10 หลัก · เบอร์อื่นคั่นด้วยจุลภาค" },
          { name: "licenseNo · licenseType · licenseExpiryDate · nationalId", in: "body", type: "string", desc: "เลขบัตร 13 หลักต้องผ่านหลักตรวจสอบ" },
          { name: "emergencyContactName · emergencyContactRelation · emergencyContactPhone", in: "body", type: "string", desc: "ผู้ติดต่อฉุกเฉิน" },
          { name: "bankAccountNo · bankBranch", in: "body", type: "string", desc: "บัญชีกสิกรไทย 10 หลัก · สาขา" },
        ],
        response: "รูปเดียวกับ GET /api/drivers/{drivercode}",
        errors: [
          { status: 400, when: "ช่องที่แก้ไม่ได้ ค่าไม่ถูกต้อง หรือแก้ข้อมูลส่วนบุคคลของคนที่พ้นสภาพ" },
          { status: 404, when: "ไม่พบรหัส พจส. ในทะเบียน" },
        ],
      },
      {
        method: "GET",
        path: "/api/drivers/{drivercode}/work",
        summary: "สถานะการทำงานรายวันและรายเดือน",
        description:
          "รวม ATMS (หลัก) กับที่ฝ่ายบุคคลกรอกเอง (ใช้เมื่อ ATMS ไม่มีวันนั้น) — ทุกแถวบอก `source` · ไม่ส่งช่วง = ตั้งแต่วันที่ 1 ของเดือนเดียวกันปีก่อนถึงวันนี้ · ยาวสุด 3 ปี · `workDays` นับเฉพาะรหัสขึ้นต้นด้วย A",
        access: "login",
        params: [
          P("drivercode", "รหัส พจส."),
          { name: "from", in: "query", type: "YYYY-MM-DD", desc: "วันเริ่ม" },
          { name: "to", in: "query", type: "YYYY-MM-DD", desc: "วันสิ้นสุด (ไม่ส่ง = วันนี้)" },
        ],
        response:
          "{ drivercode, range: { from, to }, latest: { status, label, date }, days: [{ date, status, label, source: \"atms\"|\"hr\", note }], months: [{ month: \"YYYY-MM\", workDays }] }",
        errors: [
          { status: 400, when: "from/to ผิดรูปแบบ, from อยู่หลัง to หรือช่วงเกิน 3 ปี" },
          { status: 404, when: "ไม่พบรหัส พจส. ในทะเบียน" },
        ],
      },
      {
        method: "PUT",
        path: "/api/drivers/{drivercode}/status",
        summary: "บันทึกสถานะการจ้าง / การพ้นสภาพ",
        description:
          "`resigned` ต้องมีวันที่และรหัสเหตุผลจาก Reason Code Master ที่เปิดใช้อยู่ · `transferred` = ย้ายไปรถร่วม · `to_pjs` = ย้ายไปพจส. (สองแบบนี้ใช้วันที่ + หมายเหตุ · นับเป็นพ้นสภาพ) · `active` = ล้างข้อมูลพ้นสภาพ (ใช้เมื่อบันทึกผิด)",
        access: "login",
        params: [
          P("drivercode", "รหัส พจส."),
          { name: "status", in: "body", type: '"active" | "resigned" | "transferred" | "to_pjs"', required: true, desc: "สถานะการจ้าง" },
          { name: "resignDate", in: "body", type: "YYYY-MM-DD", desc: "วันที่พ้นสภาพ / วันที่ย้าย (บังคับเมื่อ resigned · transferred · to_pjs · ห้ามเป็นวันในอนาคต)" },
          { name: "reasonCode", in: "body", type: "string", desc: "รหัสเหตุผล เช่น `P4` (บังคับเมื่อ resigned)" },
          { name: "exitType", in: "body", type: '"vol" | "inv" | "disap"', desc: "ไม่ส่ง = ใช้ค่าตั้งต้นของรหัส" },
          { name: "note", in: "body", type: "string ≤ 500", desc: "หมายเหตุ" },
        ],
        response: "{ active, statusOverride, resignation }",
        errors: [
          { status: 400, when: "ข้อมูลไม่ครบ รหัสเหตุผลไม่มี/ปิดใช้ หรือวันที่ในอนาคต" },
          { status: 404, when: "ไม่พบรหัส พจส." },
        ],
      },
      {
        method: "GET",
        path: "/api/drivers/{drivercode}/exit-interview",
        summary: "Exit Interview ของคนพ้นสภาพ — ข้อมูลอ้างอิง + คำตอบ + สถานะ",
        description: "เฉพาะสิทธิ์ย่อย `exit-interview` (ค่าเริ่มต้นไม่เห็น · อ่านสิทธิ์ไม่ได้ = 403) · ใช้ได้กับ `resignation.kind = resign` เท่านั้น",
        access: "login",
        params: [P("drivercode", "รหัส พจส.")],
        response: "{ driver: { drivercode, name, exitDateISO, tenureDays, tenureBand, reasonCode, … }, interview: { reference, contacts, outcome, wave1, wave2, income, safetyFlag, reasonHistory }, stage, saved }",
        errors: [
          { status: 400, when: "ยังไม่พ้นสภาพ หรือเป็นย้ายไปรถร่วม/พจส." },
          { status: 403, when: "ไม่มีสิทธิ์ exit-interview" },
          { status: 404, when: "ไม่พบรหัส พจส." },
        ],
      },
      {
        method: "PUT",
        path: "/api/drivers/{drivercode}/exit-interview",
        summary: "บันทึก Exit Interview ทั้งชุด + ซิงก์รหัสสาเหตุลงทะเบียน",
        description: "ทับของเดิมทั้งชุด · `outcome` N1/N2 = รหัสหลักเป็น N1/N2 · รหัสหลักเปลี่ยน → เขียนทับ `resignation.reasonCode` (ของเก่าลง `reasonHistory`) · รหัสรอง ≤ 2 ไม่ซ้ำรหัสหลัก",
        access: "login",
        params: [
          P("drivercode", "รหัส พจส."),
          { name: "reference", in: "body", type: "{ stZone, rcOwner, channel }", desc: "ข้อมูลที่ทะเบียนไม่มี" },
          { name: "contacts", in: "body", type: "[{ slot: 1|2|3, dateISO, result: \"answered\"|\"no_answer\", note }]", desc: "การโทร ≤ 3 ครั้ง" },
          { name: "outcome", in: "body", type: '"" | "interviewed" | "N1" | "N2"', desc: "N1 ต้องไม่รับครบ 3 ครั้ง" },
          { name: "wave1", in: "body", type: "object", desc: "Q1–Q11 + `dateISO` + `completed`" },
          { name: "wave2", in: "body", type: "object", desc: "QW1–QW5 + `qw31Code` + `dateISO` + `completed` (ต้องเสร็จ Wave 1 ก่อน)" },
          { name: "income", in: "body", type: "{ net, average, deduction }", desc: "รายได้ย้อนหลัง 3 เดือน (บาท)" },
          { name: "safetyFlag", in: "body", type: "boolean", desc: "ต้องแจ้ง HR Chief" },
          { name: "codes", in: "body", type: "{ primary, secondary: string[] }", desc: "รหัสสาเหตุหลัก/รอง" },
        ],
        response: "เหมือน GET",
        errors: [
          { status: 400, when: "ค่าไม่ถูกต้อง วันที่ในอนาคต รหัสไม่มี/ซ้ำ หรือ N1 โทรไม่ครบ 3 ครั้ง" },
          { status: 403, when: "ไม่มีสิทธิ์ exit-interview" },
          { status: 404, when: "ไม่พบรหัส พจส." },
        ],
      },
      {
        method: "GET",
        path: "/api/drivers/exit-interviews/summary",
        summary: "สถานะ Exit Interview ต่อคน (ไม่มีคำตอบ)",
        description: "ทุกคนที่พ้นสภาพแบบ `resign` · สิทธิ์ `exit-interview`",
        access: "login",
        response: "[{ drivercode, exitDateISO, stage: \"pending\"|\"wave1\"|\"wave2_due\"|\"wave2_late\"|\"done\"|\"no_data\", wave2DueISO, safetyFlag }]",
        errors: [{ status: 403, when: "ไม่มีสิทธิ์ exit-interview" }],
      },
      {
        method: "POST",
        path: "/api/drivers/exit-interviews/export",
        summary: "แถว DataLog สำหรับไฟล์ Excel Exit Interview",
        description: "สิทธิ์ `exit-interview` · เบอร์โทรตามกติกาเดียวกับ `/api/drivers/resigned`",
        access: "login",
        params: [{ name: "codes", in: "body", type: "string[] ≤ 5000", required: true, desc: "รหัสตามลำดับในตาราง" }],
        response: "[{ drivercode, name, phone, …, reasonCode, controllable, owner, stage, interview }]",
        errors: [
          { status: 400, when: "ไม่มีรายชื่อ หรือเกิน 5000" },
          { status: 403, when: "ไม่มีสิทธิ์ exit-interview" },
        ],
      },
      {
        method: "PUT",
        path: "/api/drivers/{drivercode}/daily",
        summary: "บันทึกสถานะรายวัน (ฝึกงาน)",
        access: "login",
        params: [
          P("drivercode", "รหัส พจส."),
          { name: "dateISO", in: "body", type: "YYYY-MM-DD", required: true, desc: "วันที่" },
          { name: "code", in: "body", type: "string", required: true, desc: "ตัวย่อสถานะ · `ร` = รอรับรถ (เปลี่ยนคนฝึกงานเป็นรอรับรถ · `ฝ` ทีหลัง = กลับไปฝึก) · ค่าว่าง = ลบบันทึกวันนั้น" },
          { name: "note", in: "body", type: "string", desc: "หมายเหตุ" },
        ],
        response: "{ dateISO, entry }",
      },
      {
        method: "PUT",
        path: "/api/drivers/{drivercode}/id-card-expiry",
        summary: "บันทึกวันหมดอายุบัตรประชาชน",
        access: "login",
        params: [
          P("drivercode", "รหัส พจส."),
          { name: "dateISO", in: "body", type: "YYYY-MM-DD | \"\"", required: true, desc: "ค่าว่าง = ลบ" },
        ],
        response: "{ idCardExpiryISO, idCardDaysLeft }",
      },
      {
        method: "PUT",
        path: "/api/drivers/{drivercode}/photo",
        summary: "ตั้งรูปประจำตัว พจส.",
        description: "รูปประจำตัว = รูปถ่ายหน้าตรงในใบสมัคร · คนที่มีใบสมัคร (ผูกผ่านคำขอสรรหา หรือเลขบัตรตรงกัน) = แทนรูปหน้าตรงในใบนั้น (`mass-image/applications/{ref}/portrait/`) หน้าผู้สมัครเห็นรูปเดียวกัน · ไม่มีใบสมัคร = อัปขึ้น S3 (private) ที่ `mass-image/drivers/{drivercode}/avatar/` บันทึกลิงก์ `/api/media/…` แล้วอ่านกลับมาตรวจ · รูปเดิมถูกลบ · พ้นสภาพครบ 1 เดือนรูปถูกลบอัตโนมัติ",
        access: "login",
        params: [P("drivercode", "รหัส พจส."), { name: "file", in: "form", type: "File (JPG/PNG)", required: true, desc: "รูปที่ครอปแล้ว" }],
        response: "{ photoUrl }",
        errors: [
          { status: 400, when: "ไม่มีไฟล์ ไม่ใช่ JPG/PNG หรือใหญ่เกินกำหนด" },
          { status: 502, when: "อัปรูปสำเร็จแต่บันทึกลงทะเบียนไม่ติด (คืน `url` มาด้วย)" },
        ],
      },
      {
        method: "POST",
        path: "/api/drivers/{drivercode}/documents",
        summary: "แนบเอกสารเข้าแฟ้มประวัติ",
        description: "เก็บบน S3 แบบ private ที่ `mass-image/drivers/{drivercode}/documents/{docType}/` · รับเฉพาะรูปภาพ ไม่เกิน 10 MB · พ้นสภาพครบ 1 เดือนถูกลบอัตโนมัติ",
        access: "login",
        params: [
          P("drivercode", "รหัส พจส."),
          { name: "file", in: "form", type: "File", required: true, desc: "รูปเอกสาร JPG · PNG · WebP (≤10 MB)" },
          { name: "docType", in: "form", type: "string", required: true, desc: "รหัสใน `DRIVER_DOC_TYPES`" },
          { name: "note", in: "form", type: "string", desc: "หมายเหตุ" },
        ],
        response: "{ documents: DriverDocument[] } (ทั้งแฟ้ม)",
      },
      {
        method: "GET",
        path: "/api/drivers/{drivercode}/documents/{fileId}",
        summary: "เปิดเอกสาร",
        description:
          "ต้องมีสิทธิ์ย่อย “↳ ประวัติ” (`registry-profile`) · ตรวจซ้ำว่าไฟล์อยู่ในแฟ้มของรหัสนั้นจริง แล้วเด้งไปลิงก์ presigned ของ S3 (อายุ 10 นาที)",
        access: "login",
        params: [P("drivercode", "รหัส พจส."), P("fileId", "รหัสไฟล์")],
        response: "302 → ลิงก์ presigned (Cache-Control: private, max-age=300)",
        errors: [
          { status: 403, when: "ฝ่าย/แผนกไม่มีสิทธิ์ย่อย “↳ ประวัติ”" },
          { status: 404, when: "ไฟล์ไม่อยู่ในแฟ้มของรหัสนี้" },
        ],
      },
      {
        method: "DELETE",
        path: "/api/drivers/{drivercode}/documents/{fileId}",
        summary: "ลบเอกสารออกจากแฟ้ม",
        access: "login",
        params: [P("drivercode", "รหัส พจส."), P("fileId", "รหัสไฟล์")],
        response: "{ documents: DriverDocument[] }",
      },
    ],
  },

  /* ---------------------------------------------------------- trainee eval */
  {
    id: "trainee-evals",
    title: "แบบประเมินฝึกงานรายวัน",
    description:
      "แทน Google Form “รายงานผลการฝึกงานประจำวัน” — **ลิงก์เดียว** `/recruitment/train`: เลือกชื่อ → ยืนยันวันเกิด → ลงเวลา (เซลฟี่ + GPS) → ฝึกเสร็จ → ประเมิน (ย้อนหลังได้) · ผูกกับ**ผู้สมัคร** (`applicationId` — ย้าย JR แล้วประวัติตามคนไป) · ส่งวันละหนึ่งใบ (ส่งซ้ำ = แก้) · ระดับ `ok` / `watch` / `contact` คิดตอนบันทึก · ชุดคำถามมีเวอร์ชัน คำตอบเก็บ `formVersion` + `snapshot`",
    endpoints: [
      {
        method: "GET",
        path: "/api/recruitment/public/train",
        summary: "รายชื่อคนฝึกงานให้เลือกชื่อ",
        description: "ไม่ต้องล็อกอิน · เฉพาะคนขั้นฝึกงานที่มีใบสมัครผูก · ไม่มีเบอร์/รหัส/วันเกิด · cache 60 วินาที",
        access: "public",
        response: "{ people: [{ id, requisitionId, name, nickname, plant }] }  — id = applicationId",
      },
      {
        method: "POST",
        path: "/api/recruitment/public/train/session",
        summary: "ยืนยันวันเกิด → session ของเครื่องนี้",
        description: "เทียบวันเกิดในใบสมัคร · ผิด 5 ครั้ง/15 นาที/คน = ล็อก · session ใช้ได้จนพ้นขั้นฝึกงาน",
        access: "public",
        params: [
          { name: "id", in: "body", type: "string", required: true, desc: "id จากรายชื่อ (applicationId · requisitionId เดิมก็รับ)" },
          { name: "birthDate", in: "body", type: "YYYY-MM-DD", required: true, desc: "ค.ศ." },
        ],
        response: "{ session }",
        errors: [{ status: 400, when: "วันเกิดไม่ตรง · ล็อก · ใบสมัครไม่มีวันเกิด" }],
      },
      {
        method: "DELETE",
        path: "/api/recruitment/public/train/session",
        summary: "ไม่ใช่ฉัน — ลบ session",
        access: "public",
        response: "{ ok: true }",
      },
      {
        method: "GET",
        path: "/api/recruitment/public/train/me",
        summary: "หน้าหลักของคนขับ",
        description: "header `x-train-session` · session ตาย/พ้นขั้นฝึกงาน = 401",
        access: "public",
        response:
          "{ requisitionId, name, nickname, position, plant, trainer, today, trainingDay, days: [{ date, trainingDay, state, source, startAt, endAt, evaluated, answers, evaluatedAt }], form: { version, questions } }",
        errors: [{ status: 401, when: "ต้องเลือกชื่อใหม่" }],
      },
      {
        method: "POST",
        path: "/api/recruitment/public/train/checkin",
        summary: "เริ่มฝึก — เซลฟี่ + GPS",
        description: "multipart · วันละครั้ง · รูป ≤ 5 MB (S3 private, ลบเองเมื่อครบ 30 วัน) · เวลาใช้ของ server",
        access: "public",
        params: [
          { name: "photo", in: "body", type: "File (jpg/png/webp)", required: true, desc: "เซลฟี่" },
          { name: "lat", in: "body", type: "number", required: true, desc: "" },
          { name: "lng", in: "body", type: "number", required: true, desc: "" },
          { name: "acc", in: "body", type: "number", required: true, desc: "ความแม่นยำ (ม.)" },
        ],
        response: "{ startAt }",
        errors: [{ status: 401, when: "ต้องเลือกชื่อใหม่" }],
      },
      {
        method: "POST",
        path: "/api/recruitment/public/train/finish",
        summary: "ฝึกเสร็จวันนี้",
        access: "public",
        params: [{ name: "lat · lng · acc", in: "body", type: "number", required: true, desc: "GPS ตอนกด" }],
        response: "{ endAt }",
      },
      {
        method: "POST",
        path: "/api/recruitment/public/train/eval",
        summary: "ประเมินวันหนึ่ง",
        description: "เฉพาะวันที่ลงเวลาแล้วและฝึกเสร็จแล้ว (ย้อนหลังได้ในช่วงฝึกนี้) · ส่งซ้ำ = แก้ · 20 ครั้ง/ชม./session",
        access: "public",
        params: [
          { name: "date", in: "body", type: "YYYY-MM-DD", required: true, desc: "" },
          { name: "answers", in: "body", type: "{ [key]: optionId | optionId[] | string }", required: true, desc: "" },
          { name: "formVersion", in: "body", type: "number", desc: "ไม่ตรงกับปัจจุบัน = 400 ให้โหลดใหม่" },
        ],
        response: "{ date, submittedAt, updatedAt, edited }",
      },
      {
        method: "PUT",
        path: "/api/recruitment/trainee-checkins/{id}",
        summary: "RC ลงเวลาแทน / แก้เวลา",
        description: "วันที่คนขับลืม = แถวใหม่ไม่มีรูป/GPS · แถวที่คนขับลงเอง = แก้เวลา (รูป/GPS เดิมอยู่) · `end` ว่าง = ยังไม่เสร็จ (วันนี้เท่านั้น)",
        access: "login",
        params: [
          P("id", "`<applicationId>:<YYYY-MM-DD>` (encode `:`)"),
          { name: "start", in: "body", type: "HH:MM", required: true, desc: "เวลาไทย" },
          { name: "end", in: "body", type: "HH:MM | \"\"", desc: "ว่าง = ยังไม่เสร็จ (วันนี้)" },
          { name: "note", in: "body", type: "string", required: true, desc: "เหตุผล" },
        ],
        response: "{ id, applicationId, requisitionId, date, source, startAt, endAt, endAuto, startGeo, endGeo, photoUrl, photoPurgedAt, rc }",
      },
      {
        method: "DELETE",
        path: "/api/recruitment/trainee-checkins/{id}",
        summary: "ลบการลงเวลา (รวมเซลฟี่) ให้ลงใหม่",
        access: "login",
        params: [P("id", "`<applicationId>:<YYYY-MM-DD>`")],
        response: "{ ok: true }",
      },
      {
        method: "GET",
        path: "/api/recruitment/trainee-evals",
        summary: "คำตอบ + การลงเวลาของเดือน",
        description: "ตั้งแต่ 7 วันก่อนต้นเดือนถึงสิ้นเดือน · ตารางสถานะฝึกงานโหลดคู่กับ `trainee-board`",
        access: "login",
        params: [{ name: "month", in: "query", type: "YYYY-MM", desc: "ไม่ส่ง = เดือนปัจจุบัน" }],
        response:
          "{ month, from, formVersion, evals: [{ id, applicationId, requisitionId, drivercode, date, trainingDay, formVersion, snapshot, answers, level, flags, source, submittedAt, editCount, ack }], checkins: [{ id, applicationId, requisitionId, date, source, startAt, endAt, endAuto, startGeo, endGeo, photoUrl, photoPurgedAt, rc }] }",
      },
      {
        method: "PATCH",
        path: "/api/recruitment/trainee-evals/{id}",
        summary: "ติดตามแล้ว / เปิดธงกลับ",
        access: "login",
        params: [
          P("id", "`<applicationId>:<YYYY-MM-DD>` (encode `:`)"),
          { name: "ack", in: "body", type: "{ note } | null", required: true, desc: "`null` = เปิดธงกลับ" },
        ],
        response: "คำตอบหนึ่งใบ (รูปเดียวกับใน GET)",
      },
      {
        method: "GET",
        path: "/api/recruitment/trainee-evals/form",
        summary: "ชุดคำถาม: ที่ใช้อยู่ + ร่าง + ประวัติเวอร์ชัน",
        description: "ยังไม่มีชุดไหน = เติม v1 ตั้งต้นให้",
        access: "login",
        response: "{ published: EvalForm, draft: EvalForm | null, versions: [{ version, status, publishedAt, publishedBy, questions }] }",
      },
      {
        method: "PUT",
        path: "/api/recruitment/trainee-evals/form/draft",
        summary: "บันทึกร่างชุดคำถาม",
        description: "key/id ที่เคยเผยแพร่ต้องอยู่ครบ (ปิดได้ ลบไม่ได้) · ชนิดคำถามเดิมเปลี่ยนไม่ได้",
        access: "login",
        params: [{ name: "questions", in: "body", type: "EvalQuestion[] ≤ 30", required: true, desc: "ทั้งชุด" }],
        response: "เหมือน GET form",
        errors: [{ status: 400, when: "ชุดคำถามไม่ผ่านการตรวจ" }],
      },
      {
        method: "DELETE",
        path: "/api/recruitment/trainee-evals/form/draft",
        summary: "ทิ้งร่าง",
        access: "login",
        response: "เหมือน GET form",
      },
      {
        method: "POST",
        path: "/api/recruitment/trainee-evals/form/publish",
        summary: "เผยแพร่ร่างเป็นเวอร์ชันใหม่",
        description: "ลิงก์ทุกอันใช้ทันที · คำตอบเก่ายังผูกกับเวอร์ชันของมัน",
        access: "login",
        response: "เหมือน GET form",
        errors: [{ status: 400, when: "ไม่มีร่าง" }],
      },
    ],
  },

  /* ---------------------------------------------------------- resign master */
  {
    id: "resign-reasons",
    title: "Reason Code Master (เหตุผลการลาออก)",
    description:
      "หมวดและรหัสสาเหตุการลาออกตามทะเบียนของทีม OPS ใช้ร่วมกันโดยทะเบียน พจส. และใบขอสรรหา · `code` และ `prefix` แก้ไม่ได้หลังสร้าง",
    endpoints: [
      {
        method: "GET",
        path: "/api/recruitment/resign-reasons",
        summary: "อ่าน master ทั้งชุด",
        description: "รวมรหัสที่ปิดใช้ — ฝั่งผู้เรียกกรองเองตาม `active`",
        access: "open-get",
        response: "{ categories: ResignCategory[], reasons: ResignReason[] }",
      },
      {
        method: "POST",
        path: "/api/recruitment/resign-reasons",
        summary: "เพิ่มรหัส",
        access: "login",
        params: [
          { name: "categoryId", in: "body", type: "string", required: true, desc: "หมวดใหญ่" },
          { name: "code", in: "body", type: "string", desc: "เช่น `P8` · ไม่ส่ง = เลขถัดไปของหมวด" },
          { name: "label", in: "body", type: "string ≤ 120", required: true, desc: "หมวดย่อย (เหตุผล)" },
          { name: "description", in: "body", type: "string ≤ 300", desc: "ขยายความ" },
          { name: "exitType", in: "body", type: '"vol" | "inv" | "disap"', desc: "ไม่ส่ง = ค่าตั้งต้นของหมวด" },
        ],
        response: "ResignReason",
        errors: [{ status: 400, when: "รหัสซ้ำ หรืออักษรนำไม่ตรงหมวด" }],
      },
      {
        method: "PATCH",
        path: "/api/recruitment/resign-reasons/{id}",
        summary: "แก้ไขรหัส / เปิด-ปิดใช้",
        access: "login",
        params: [
          P("id", "รหัสเอกสาร"),
          { name: "label / description / exitType", in: "body", type: "—", desc: "ส่งเฉพาะช่องที่ต้องการแก้" },
          { name: "active", in: "body", type: "boolean", desc: "`false` = ซ่อนจากตัวเลือก" },
          { name: "categoryId", in: "body", type: "string", desc: "ย้ายหมวดได้เฉพาะหมวดที่อักษรนำตรงกัน" },
        ],
        response: "ResignReason",
      },
      {
        method: "DELETE",
        path: "/api/recruitment/resign-reasons/{id}",
        summary: "ลบรหัส",
        description: "ระเบียนเดิมที่เลือกรหัสนี้ยังอ่านได้ เพราะเก็บสำเนาป้ายไว้",
        access: "login",
        params: [P("id", "รหัสเอกสาร")],
        response: "{ deleted: true }",
      },
      {
        method: "POST",
        path: "/api/recruitment/resign-reasons/categories",
        summary: "เพิ่มหมวดใหญ่",
        access: "login",
        params: [
          { name: "prefix", in: "body", type: "A–Z 1–3 ตัว", required: true, desc: "อักษรนำรหัส" },
          { name: "label", in: "body", type: "string", required: true, desc: "ชื่อหมวด" },
          { name: "exitType", in: "body", type: '"vol" | "inv" | "disap"', required: true, desc: "ประเภทการออกตั้งต้น" },
        ],
        response: "ResignCategory",
      },
      {
        method: "PATCH",
        path: "/api/recruitment/resign-reasons/categories/{id}",
        summary: "แก้ไขหมวด",
        access: "login",
        params: [P("id", "รหัสหมวด"), { name: "label / exitType", in: "body", type: "—", desc: "ส่งเฉพาะช่องที่แก้" }],
        response: "ResignCategory",
      },
      {
        method: "DELETE",
        path: "/api/recruitment/resign-reasons/categories/{id}",
        summary: "ลบหมวด",
        access: "login",
        params: [P("id", "รหัสหมวด")],
        response: "{ deleted: true }",
        errors: [{ status: 400, when: "หมวดยังมีรหัสอยู่" }],
      },
    ],
  },

  /* ------------------------------------------------------------ recruitment */
  {
    id: "recruitment",
    title: "สรรหา — ใบขอสรรหา ผู้สมัคร และคลังคำถาม",
    description: "ข้อมูลใน `hr_service` (`recruitment_requests`, `recruitment_regist_answer`, `recruitment_regist_question`)",
    endpoints: [
      {
        method: "GET",
        path: "/api/recruitment/requisitions",
        summary: "รายการใบขอสรรหา",
        access: "login",
        response: "Requisition[] (สูงสุด 500 ใบล่าสุด)",
      },
      {
        method: "POST",
        path: "/api/recruitment/requisitions",
        summary: "แจ้งขอสรรหา",
        description: "`headcount > 1` สร้างใบแยกหนึ่งใบต่อหนึ่งอัตรา",
        access: "login",
        params: [
          { name: "requestedOn", in: "body", type: "YYYY-MM-DD", required: true, desc: "วันที่แจ้ง" },
          { name: "position / positionOther", in: "body", type: "string", required: true, desc: "ตำแหน่ง" },
          { name: "customer / customerOther / plant", in: "body", type: "string", required: true, desc: "ลูกค้า / แพล้นท์" },
          { name: "headcount", in: "body", type: "number", required: true, desc: "จำนวนอัตรา" },
          { name: "hireType", in: "body", type: '"replace" | "new_rate"', required: true, desc: "ทดแทน / อัตราใหม่ · ทดแทนไม่ระบุ replaceDrivercode ได้" },
          { name: "replaceDrivercode", in: "body", type: "string", desc: "พจส. ที่จะแทน (บังคับเมื่อ replace)" },
          { name: "replaceReasonNote", in: "body", type: "string", desc: "รายละเอียดเพิ่มเติม" },
          { name: "slots", in: "body", type: "{ vehicleCode, trainerDrivercode }[]", desc: "รถ / ครูฝึกรายอัตรา — ช่องที่ i ลงใบที่ i (ไม่ส่ง = ใช้สองช่องข้างล่างทุกใบ)" },
          { name: "vehicleCode / trainerDrivercode / note", in: "body", type: "string", desc: "รถ / ครูฝึก / หมายเหตุ" },
        ],
        response: "Requisition[]",
      },
      {
        method: "PATCH",
        path: "/api/recruitment/requisitions/{id}",
        summary: "แก้ไขใบขอสรรหา",
        description: "ไม่มี DELETE โดยเจตนา — ใบที่ไม่ใช้แล้วให้ยกเลิกพร้อมเหตุผล",
        access: "login",
        params: [
          P("id", "รหัสใบ"),
          { name: "trainerDrivercode / vehicleCode / applicationId", in: "body", type: "string | null", desc: "`null` = ถอดออก" },
          { name: "status", in: "body", type: '"cancelled" | "open"', desc: "ยกเลิก / เปิดรับอีกครั้ง" },
          { name: "cancelReason", in: "body", type: "string", desc: "บังคับเมื่อยกเลิก" },
          { name: "drivercode / note", in: "body", type: "string", desc: "รหัส พจส. ที่ได้ / หมายเหตุ" },
          { name: "details", in: "body", type: "RequisitionDetails", desc: "แก้คำขอ + ครูฝึก/รถ ทั้งก้อน (ช่องเดียวกับตอนขออัตรา รวมวันที่แจ้ง) · ใบที่ยกเลิกแล้วแก้ไม่ได้" },
        ],
        response: "Requisition",
        errors: [
          {
            status: 400,
            when: "ผูก `applicationId` ที่ใบสมัครถูกยกเลิกแล้ว · ใบสมัครผูกกับคำขออื่นอยู่แล้ว · คำขอถูกยกเลิก",
          },
        ],
      },
      {
        method: "GET",
        path: "/api/recruitment/criminal-record",
        summary: "ผลตรวจประวัติอาชญากรรมของคนหนึ่งคน",
        description:
          "อ่านจากชีต “สรุปรายชื่อตรวจประวัติ” ผ่าน Google Apps Script (ค้นตรงตัวด้วยฝ่าย + ชื่อ) · ลองฝ่ายของสาขาก่อน (ลาดกระบัง = `จัดส่ง ศลบ` · สระบุรี = `จัดส่ง สสบ`) ไม่เจอค่อยไล่ฝ่ายที่เหลือ (`TDM`) · ชื่อถูกตัดคำนำหน้า/ช่องว่างซ้ำก่อนค้น · แคชฝั่งเซิร์ฟเวอร์ 30 นาที (เจอ) / 5 นาที (ไม่เจอ) · `found: false` = ไม่มีชื่อนี้ในชีต",
        access: "login",
        params: [
          { name: "name", in: "query", type: "string", required: true, desc: "ชื่อ–นามสกุล" },
          { name: "site", in: "query", type: "string", desc: "ชื่อสาขา (ลาดกระบัง / สระบุรี / บางปะกง) — ใช้เลือกฝ่ายที่ลองก่อน" },
        ],
        response: "{ found: boolean, name: string, records: { department, result, detail }[] } — `result` = ผลตรวจ (คอลัมน์ F) · `detail` = รายละเอียดคดี (คอลัมน์ G)",
        errors: [
          { status: 400, when: "ไม่ส่ง `name`" },
          { status: 502, when: "ชีตตรวจประวัติไม่ตอบ / ตอบไม่ใช่ JSON (ถูกเรียกถี่เกินไป)" },
        ],
      },
      {
        method: "GET",
        path: "/api/recruitment/pipeline",
        summary: "คนตามช่วงก่อนรับรถ — รอสรรหา · รอฝึกงาน · ฝึกงาน · รอรับรถ",
        description:
          "ชุดเดียวกับหน้าติดตามพนักงานใหม่/หน้าผู้สมัคร · **รอรับรถ = RC ลงสถานะ `ร` (รับรถ) ในตารางสถานะฝึกงาน** (บันทึกที่กรอกเอง ไม่ดู ATMS · ลง `ฝ` ทีหลัง = กลับไปฝึกงาน) · `handoverReady` = ความคืบหน้า (ฝึกครบ 10 วัน · ปฐมนิเทศ · ST ผ่าน) โชว์อย่างเดียว ไม่ได้ตัดสินช่วง · `handoverMarkedOn` = วันแรกของรอบ `ร` ล่าสุด (ว่าง = ยังไม่ลง) · รอสรรหา = อัตราว่าง `name` / `drivercode` ว่าง · `counts` นับทุกช่วงเสมอไม่ขึ้นกับ `status` · `total` = ผลรวม 4 ช่วง · เรียงตามช่วง → เลขที่ JR · **สถานะรถ** จากบอร์ดซ่อม: อยู่บนบอร์ด = `notReady` (ยังไม่พร้อมใช้งาน) + เหตุผล (ขั้นซ่อมล่าสุด) + กำหนดเสร็จถ้ามี · ไม่อยู่ = `ready` · ยังไม่มีรถ = `null` และข้อความว่าง",
        access: "login",
        params: [
          { name: "status", in: "query", type: '"open" | "waitTraining" | "training" | "waitHandover" (คั่นด้วย ,)', desc: "ไม่ส่ง = ทั้ง 4 ช่วง" },
        ],
        response:
          "{ asOf, counts: { open, waitTraining, training, waitHandover, total }, rows: [{ status, statusLabel, requisitionId, jr, requestedOn, branch, position, customer, plant, vehicle: { code, plateNo } | null, vehicleStatus: \"ready\" | \"notReady\" | null, vehicleStatusLabel, vehicleStatusReason, vehicleStatusDue, trainer: { drivercode, name } | null, drivercode, name, applicationRef, trainingStartOn, trainedDays, orientationOn, stResult, handoverReady: { days, orientation, st }, handoverMarkedOn }] }",
        errors: [{ status: 400, when: "`status` ไม่อยู่ใน 4 ค่านี้" }],
      },
      {
        method: "GET",
        path: "/api/recruitment/requisitions/options",
        summary: "ตัวเลือกของฟอร์มขออัตรา — พจส. · รถ · แพล้นท์ · ผู้สมัคร",
        description:
          "หน้าผู้สมัครโหลดตอนกดเพิ่มอัตราบนการ์ดรอสรรหาเท่านั้น (อ่าน ATMS หนัก) · แหล่งไหนอ่านไม่ได้จะส่งรายการว่างของแหล่งนั้น + ชื่อแหล่งใน `failed` แทนการล้มทั้งคำขอ",
        access: "login",
        params: [],
        response:
          "{ drivers: [{ value, label, vehicle?, branch? }], vehicles: [{ value, label, plate?, brand?, type?, plant?, branch?, customer?, position? }], plants: [{ value, label }], candidates: [{ value, label }], repairs: { [vehicleCode]: RepairStatus }, failed: string[], branchCustomers: { [branch]: string[] }, customPlants: CustomPlant[] }",
      },
      {
        method: "POST",
        path: "/api/recruitment/requisitions/plants",
        summary: "เพิ่มแพล้นท์เอง",
        description: "สำหรับแพล้นท์ที่ ATMS/ทะเบียน พจส. ยังไม่มี · ขึ้นในตัวเลือกของสาขาและลูกค้านั้นทันที",
        access: "login",
        params: [
          { name: "branch / customer / plant", in: "body", type: "string", required: true, desc: "สาขา · ลูกค้า · ชื่อแพล้นท์ (ไม่เกิน 80 ตัวอักษร)" },
        ],
        response: "CustomPlant { id, branch, customer, plant }",
        errors: [{ status: 400, when: "กรอกไม่ครบ · มีแพล้นท์นี้ของลูกค้านี้อยู่แล้ว" }],
      },
      {
        method: "PATCH",
        path: "/api/recruitment/requisitions/plants/{id}",
        summary: "แก้แพล้นท์ที่เพิ่มเอง",
        description: "แก้เฉพาะตัวเลือก คำขอที่บันทึกไปแล้วยังเป็นชื่อเดิม",
        access: "login",
        params: [
          { name: "id", in: "path", type: "string", required: true, desc: "รหัสแพล้นท์" },
          { name: "branch / customer / plant", in: "body", type: "string", required: true, desc: "ส่งครบทั้งสามช่อง" },
        ],
        response: "CustomPlant",
        errors: [{ status: 400, when: "กรอกไม่ครบ · ชื่อซ้ำ · ไม่พบแพล้นท์" }],
      },
      {
        method: "DELETE",
        path: "/api/recruitment/requisitions/plants/{id}",
        summary: "ลบแพล้นท์ที่เพิ่มเอง",
        description: "หายจากตัวเลือก คำขอที่บันทึกไปแล้วยังแสดงชื่อเดิม",
        access: "login",
        params: [{ name: "id", in: "path", type: "string", required: true, desc: "รหัสแพล้นท์" }],
        response: "{ deleted: true }",
      },
      {
        method: "GET",
        path: "/api/recruitment/applications",
        summary: "ผู้สมัครทั้งหมด พร้อมคำตอบในฟอร์ม (กรองปี/เดือนได้)",
        description:
          "ข้อมูลชุดเดียวกับไฟล์ Excel ที่ส่งออกจากหน้าผู้สมัคร · ใหม่สุดก่อน · ไม่ส่งช่วง = ทุกใบ · ส่ง `year` / `month` = ทุกใบที่ส่งเข้ามาในช่วงนั้น (ตามเวลาไทย) · `form` เรียงตามหมวด → ลำดับข้อในฟอร์ม ข้อที่ไม่ได้ตอบไม่มีแถว",
        access: "login",
        params: [
          { name: "year", in: "query", type: "number", desc: "ปี ค.ศ. หรือ พ.ศ. เช่น `2026` / `2569`" },
          { name: "month", in: "query", type: "1–12 | YYYY-MM", desc: "เดือน — เลขเดือนต้องคู่กับ `year` · หรือ `2026-10` ตัวเดียวจบ" },
        ],
        response:
          "(ApplicationSummary & { statusLabel, exitReasonLabel, form: [{ section, question, answer }] })[]",
        errors: [{ status: 400, when: "`year` / `month` ผิดรูปแบบ หรือส่งเลขเดือนโดยไม่มี `year`" }],
      },
      {
        method: "POST",
        path: "/api/recruitment/import",
        summary: "นำเข้าใบสมัครจาก Google Form",
        description:
          "อัปไฟล์ .xlsx ที่ export จากชีต “การตอบแบบฟอร์ม 1” · เทียบกับทะเบียน พจส. ด้วยชื่อ-นามสกุลหรือเบอร์ — ฝึกงาน = `training` · ทำงานอยู่ = `working` · พ้นสภาพ = ข้าม · ไม่พบ = `pending_contact` เฉพาะใบที่ส่งภายใน `recentDays` วัน · แถวที่นำเข้าแล้ว (`importKey`) ถูกข้ามเสมอ อัปไฟล์ทั้งชีตซ้ำได้ · ทุกใบของรอบเดียวกันมี `importBatch` เดียวกันไว้ลบย้อนหลัง",
        access: "login",
        params: [
          { name: "file", in: "form", type: "File (.xlsx ≤ 10 MB)", required: true, desc: "ไฟล์ Excel จาก Google Sheets" },
          { name: "recentDays", in: "form", type: "number (1–60)", desc: "ใบที่ไม่พบในทะเบียนนับเป็นใบใหม่ย้อนหลังกี่วัน · ค่าเริ่มต้น 5" },
          { name: "commit", in: "form", type: '"true" | "false"', desc: "`true` = เขียนลงฐาน · อย่างอื่น = ตรวจไฟล์อย่างเดียว" },
        ],
        response:
          "ImportReport { committed, batch, sheet, recentDays, totalRows, counts: { training, working, pending_contact }, skipped: { already_imported, resigned, not_found_old, duplicate, invalid }, rows: ImportRow[], answers: ImportAnswerStat[], warnings: string[] }",
        errors: [{ status: 400, when: "ไม่มีไฟล์ ไม่ใช่ .xlsx ใหญ่เกิน หรือไม่พบชีตที่มีคอลัมน์ “ประทับเวลา”" }],
      },
      {
        method: "GET",
        path: "/api/recruitment/applications/{id}",
        summary: "ใบสมัครเต็มพร้อมคำตอบ",
        access: "login",
        params: [P("id", "รหัสใบสมัคร")],
        response: "Application | null",
      },
      {
        method: "POST",
        path: "/api/recruitment/applications/{id}/files",
        summary: "อัปรูปเอกสารแทนผู้สมัคร",
        description:
          "เก็บที่ `mass-image/applications/{ref}/{slot}/` (S3 private) · อัปอย่างเดียว — ส่ง `url` ต่อใน `PATCH …/{id}` ช่อง `files` เพื่อผูกเข้าใบ (ไฟล์เดิมของช่องถูกลบตอนบันทึก)",
        access: "login",
        params: [
          P("id", "รหัสใบสมัคร"),
          { name: "file", in: "form", type: "File (JPG/PNG/WebP)", required: true, desc: "รูปเอกสาร ≤10 MB" },
          { name: "slot", in: "form", type: "string", required: true, desc: "รหัสช่องเอกสาร" },
        ],
        response: "{ url } — `/api/media/mass-image/applications/{ref}/…`",
        errors: [
          { status: 400, when: "ไม่ใช่รูป / ใหญ่เกิน / ช่องไม่ถูกต้อง / ใบถูกลบข้อมูลแล้ว" },
          { status: 404, when: "ไม่พบใบสมัคร" },
        ],
      },
      {
        method: "PATCH",
        path: "/api/recruitment/applications/{id}",
        summary: "จัดการผู้สมัคร",
        description:
          "สถานะ ผู้ติดต่อกลับ แผน/ผลสัมภาษณ์ เหตุผลออก Blacklist และบันทึกภายใน ในคำขอเดียว · `exitReason: \"other\"` ต้องส่ง `exitReasonNote` มาด้วย · `blacklist` (boolean) มีผลเฉพาะใบที่ `cancelled` — สถานะอื่นถูกล้างเป็น `false` · ขึ้น/ถอดลงไทม์ไลน์ · `rating` = คะแนน Driver Rating ที่ฝ่ายบุคคลเลือก (เซิร์ฟเวอร์คิดคะแนนจาก master `driver-rating.json` เอง ไม่รับตัวเลข) ลงไทม์ไลน์ว่าประเมินกี่ข้อ · ยกเลิกใบที่ผูก JR: ส่ง `requisitionCancelReason` (ค่าจาก `CANCEL_REASONS`) = ยกเลิก JR ด้วย · ไม่ส่ง = คืน JR กลับไปสรรหา",
        access: "login",
        params: [
          P("id", "รหัสใบสมัคร"),
          {
            name: "rating",
            in: "body",
            type: "Record<questionId, string | null>",
            desc: "ส่งเฉพาะข้อที่เปลี่ยน · ค่า = ข้อความคำตอบใน master · `null` = ลบคะแนนที่ให้เอง (กลับไปใช้คำตอบจากฟอร์ม)",
          },
        ],
        response: "Application",
        errors: [
          { status: 400, when: "`rating` อ้างข้อที่ไม่มีใน master หรือคำตอบไม่อยู่ในตัวเลือกของข้อนั้น" },
        ],
      },
      {
        method: "GET",
        path: "/api/recruitment/applications/{id}/hr-documents",
        summary: "อ่านค่าที่กรอกในหน้าทำเอกสาร",
        description:
          "ค่าล่าสุดของเอกสาร HR (สัญญาจ้าง/สัญญาค้ำ/ยินยอมคืนเงินค้ำ ใช้ช่องกรอกร่วมกัน) ที่เคยบันทึกไว้ (`null` = ยังไม่เคยบันทึก) พร้อมประวัติการสั่งพิมพ์ใหม่สุดก่อน สูงสุด 50 รายการ (ไม่มี `fill` ต่อรายการ — ขอทีละใบผ่านเส้นถัดไป)",
        access: "login",
        params: [P("id", "รหัสใบสมัคร")],
        response:
          "{ record: { id, applicationId, ref, fill, revision, createdAt, createdBy, updatedAt, updatedBy } | null, prints: { id, docId, revision, printedAt, printedBy }[] } — prints = การพิมพ์ล่าสุดฉบับละแถว ใหม่สุดก่อน",
        errors: [{ status: 404, when: "ไม่พบใบสมัครที่ระบุ" }],
      },
      {
        method: "PUT",
        path: "/api/recruitment/applications/{id}/hr-documents",
        summary: "บันทึกค่าที่กรอกในหน้าทำเอกสาร",
        description:
          "กันบันทึกทับกันด้วย `revision` (optimistic concurrency) — ส่งค่าที่จอถืออยู่มาเสมอ (`0` = ยังไม่เคยบันทึก บันทึกครั้งแรกได้ `revision: 1`) ไม่ตรงกับที่ฐานถืออยู่ = 409 ให้โหลดค่าล่าสุดก่อนแก้ต่อ",
        access: "login",
        params: [
          P("id", "รหัสใบสมัคร"),
          { name: "fill", in: "body", type: "DocFill", required: true, desc: "ค่าทุกช่องในกล่องกรอก — ช่องแปลกปลอมถูกทิ้ง ค่าที่ผิดรูปแบบกลายเป็นค่าว่าง" },
          { name: "revision", in: "body", type: "number", required: true, desc: "revision ที่จอถืออยู่ก่อนบันทึก" },
        ],
        response: "HrDocumentRecord",
        errors: [
          { status: 404, when: "ไม่พบใบสมัครที่ระบุ" },
          { status: 400, when: "ใบสมัครถูกลบตามคำขอของเจ้าของข้อมูลแล้ว — ทำเอกสารไม่ได้" },
          { status: 409, when: "มีคนบันทึกเอกสารนี้ไปก่อนแล้ว (revision ไม่ตรง)" },
        ],
      },
      {
        method: "POST",
        path: "/api/recruitment/applications/{id}/hr-documents/prints",
        summary: "บันทึกการพิมพ์ล่าสุดของฉบับนั้น",
        description:
          "ฉบับละแถว **เขียนทับครั้งก่อน** (เวลา ผู้พิมพ์ และสำเนาค่าบนกระดาษเป็นของครั้งล่าสุดเสมอ) ไม่แก้เอกสารหลัก",
        access: "login",
        params: [
          P("id", "รหัสใบสมัคร"),
          { name: "docId", in: "body", type: '"contract" | "deposit" | "refund"', required: true, desc: "ฉบับที่สั่งพิมพ์" },
          { name: "fill", in: "body", type: "DocFill", required: true, desc: "ค่าที่อยู่บนกระดาษตอนสั่งพิมพ์" },
        ],
        response: "{ id, docId, revision, printedAt, printedBy }",
        errors: [
          { status: 404, when: "ไม่พบใบสมัครที่ระบุ" },
          { status: 400, when: "ใบสมัครถูกลบตามคำขอของเจ้าของข้อมูลแล้ว หรือ `docId` ไม่ถูกต้อง" },
        ],
      },
      {
        method: "GET",
        path: "/api/recruitment/applications/{id}/hr-documents/prints/{printId}",
        summary: "การพิมพ์ล่าสุดของฉบับหนึ่งแบบเต็ม",
        description: "รวม `fill` ที่เป็นสำเนา ณ ตอนพิมพ์ครั้งล่าสุด — ต้องเป็นใบพิมพ์ของใบสมัคร `{id}` นี้จริง",
        access: "login",
        params: [P("id", "รหัสใบสมัคร"), P("printId", "รหัสใบพิมพ์")],
        response: "{ id, docId, revision, fill, printedAt, printedBy }",
        errors: [{ status: 404, when: "ไม่พบใบพิมพ์ที่ระบุ หรือไม่ใช่ของใบสมัครนี้" }],
      },
      {
        method: "GET",
        path: "/api/recruitment/applications/{id}/sign-link",
        summary: "ลิงก์ให้ผู้สมัครเซ็นเอง — สถานะ",
        description: "ลิงก์ที่ใช้ได้อยู่ (ถ้ามี) + ฉบับที่ช่องผู้สมัครในฐานเซ็นแล้ว · `hasRecord` = บันทึกเอกสารแล้วหรือยัง (ยังไม่บันทึกสร้างลิงก์ไม่ได้)",
        access: "login",
        params: [P("id", "รหัสใบสมัคร")],
        response:
          "{ link: { token, docs, createdAt, createdBy, expiresAt } | null, signed: { [docId]: signedAt }, hasRecord }",
      },
      {
        method: "POST",
        path: "/api/recruitment/applications/{id}/sign-link",
        summary: "สร้างลิงก์ให้ผู้สมัครเซ็น",
        description:
          "ลิงก์ = `/recruitment/sign/{token}` (ไม่ต้องล็อกอิน) อายุ 7 วัน · ใบหนึ่งมีลิงก์เดียว สร้างใหม่ = ลิงก์เก่าใช้ไม่ได้ทันที · ต้องบันทึกเอกสารก่อน",
        access: "login",
        params: [
          P("id", "รหัสใบสมัคร"),
          { name: "docs", in: "body", type: '("profile" | "contract" | "deposit" | "refund")[]', required: true, desc: "ฉบับที่ให้ผู้สมัครเซ็น อย่างน้อย 1" },
        ],
        response: "เหมือน GET",
        errors: [{ status: 400, when: "ไม่ได้เลือกฉบับ · ยังไม่บันทึกเอกสาร · ข้อมูลผู้สมัครถูกลบแล้ว" }],
      },
      {
        method: "DELETE",
        path: "/api/recruitment/applications/{id}/sign-link",
        summary: "ยกเลิกลิงก์ให้ผู้สมัครเซ็น",
        description: "ลายเซ็นที่ผู้สมัครเซ็นไปแล้วยังอยู่",
        access: "login",
        params: [P("id", "รหัสใบสมัคร")],
        response: "เหมือน GET (link: null)",
      },
      {
        method: "GET",
        path: "/api/recruitment/my-signature",
        summary: "ลายเซ็นของฉัน (ตาม session)",
        description:
          "ชื่อ/ตำแหน่งจาก session + ลายเซ็นทุกแบบที่บันทึกไว้ (แบบหลักบนสุด) — ใช้ลงช่องเจ้าหน้าที่ (ผู้สัมภาษณ์ · นายจ้าง · พยาน) ในกล่องทำเอกสาร · `items: []` = ยังไม่เคยตั้ง",
        access: "login",
        response:
          "{ employeeId, name, position, items: { id, label, image, createdAt }[], defaultId: string | null, image: string | null, updatedAt: string | null }",
      },
      {
        method: "POST",
        path: "/api/recruitment/my-signature",
        summary: "เพิ่มลายเซ็นของฉันแบบใหม่",
        description: "เจ้าของมาจาก session เสมอ · เก็บได้ไม่เกิน 5 แบบ · แบบแรกเป็นแบบหลักเอง",
        access: "login",
        params: [
          { name: "image", in: "body", type: "string", required: true, desc: "data URL ภาพ (`data:image/png;base64,…`) ไม่เกิน 300,000 ตัวอักษร" },
          { name: "label", in: "body", type: "string", desc: "ชื่อแบบ ไม่เกิน 40 ตัวอักษร (ว่าง = “ลายเซ็น N”)" },
          { name: "default", in: "body", type: "boolean", desc: "`true` = ตั้งเป็นแบบหลักด้วย" },
        ],
        response: "เหมือน GET",
        errors: [{ status: 400, when: "รูปลายเซ็นไม่ใช่ data URL ภาพ / ใหญ่เกินไป / ครบ 5 แบบแล้ว" }],
      },
      {
        method: "PATCH",
        path: "/api/recruitment/my-signature/{id}",
        summary: "เปลี่ยนชื่อ / ตั้งเป็นแบบหลัก",
        access: "login",
        params: [
          P("id", "รหัสแบบลายเซ็น"),
          { name: "label", in: "body", type: "string", desc: "ชื่อใหม่ ไม่เกิน 40 ตัวอักษร" },
          { name: "default", in: "body", type: "boolean", desc: "`true` = ตั้งเป็นแบบหลัก" },
        ],
        response: "เหมือน GET",
        errors: [{ status: 400, when: "ไม่พบแบบนี้ หรือชื่อว่าง" }],
      },
      {
        method: "DELETE",
        path: "/api/recruitment/my-signature/{id}",
        summary: "ลบลายเซ็นของฉันแบบเดียว",
        description: "ลบแบบหลัก แบบถัดไปขึ้นเป็นหลัก · เอกสารที่เซ็นไปแล้วเก็บสำเนารูปของตัวเอง ไม่เปลี่ยนตาม",
        access: "login",
        params: [P("id", "รหัสแบบลายเซ็น")],
        response: "เหมือน GET",
        errors: [{ status: 400, when: "ไม่พบแบบนี้" }],
      },
      {
        method: "GET",
        path: "/api/recruitment/questions",
        summary: "คลังคำถามทั้งหมด",
        access: "open-get",
        response: "Question[]",
      },
      {
        method: "POST",
        path: "/api/recruitment/questions",
        summary: "เพิ่มคำถาม",
        access: "login",
        response: "Question",
      },
      {
        method: "PATCH",
        path: "/api/recruitment/questions/{id}",
        summary: "แก้ไขคำถาม",
        description: "`key` แก้ไม่ได้หลังสร้าง (ถูกทิ้งถ้าส่งมา)",
        access: "login",
        params: [P("id", "รหัสคำถาม")],
        response: "Question",
      },
      {
        method: "DELETE",
        path: "/api/recruitment/questions/{id}",
        summary: "ลบคำถาม",
        access: "login",
        params: [P("id", "รหัสคำถาม")],
        response: "{ deleted: true }",
        errors: [{ status: 400, when: "เป็นคำถามหลัก หรือมีคำถามอื่นอ้างเงื่อนไขอยู่" }],
      },
      {
        method: "POST",
        path: "/api/recruitment/questions/reorder",
        summary: "จัดลำดับคำถาม",
        access: "login",
        params: [{ name: "ids", in: "body", type: "string[]", required: true, desc: "ลำดับใหม่ทั้งหมวด" }],
        response: "Question[]",
      },
      {
        method: "GET",
        path: "/api/recruitment/doc-slots",
        summary: "คลังช่องเอกสารแนบ (Section 4)",
        description: "ทุกช่องรวมที่ซ่อน เรียงตามลำดับในฟอร์ม",
        access: "login",
        response: "DocSlot[]",
      },
      {
        method: "POST",
        path: "/api/recruitment/doc-slots",
        summary: "เพิ่มช่องเอกสาร",
        description: "ต่อท้ายเสมอ",
        access: "login",
        params: [
          { name: "label", in: "body", type: "string", required: true, desc: "ชื่อเอกสาร (≤80)" },
          { name: "hint", in: "body", type: "string", desc: "คำอธิบาย (≤200)" },
          { name: "visible", in: "body", type: "boolean", desc: "แสดงในฟอร์มผู้สมัคร (ค่าตั้งต้น true)" },
          { name: "required", in: "body", type: "boolean", desc: "บังคับแนบ — ซ่อนอยู่ = ไม่บังคับเสมอ" },
        ],
        response: "DocSlot[] (ทั้งชุด)",
      },
      {
        method: "PATCH",
        path: "/api/recruitment/doc-slots/{id}",
        summary: "แก้ช่องเอกสาร",
        access: "login",
        params: [
          P("id", "รหัสช่อง"),
          { name: "label", in: "body", type: "string", required: true, desc: "ชื่อเอกสาร (≤80)" },
          { name: "hint", in: "body", type: "string", desc: "คำอธิบาย (≤200)" },
          { name: "visible", in: "body", type: "boolean", desc: "แสดงในฟอร์มผู้สมัคร (ค่าตั้งต้น true)" },
          { name: "required", in: "body", type: "boolean", desc: "บังคับแนบ — ซ่อนอยู่ = ไม่บังคับเสมอ" },
        ],
        response: "DocSlot[] (ทั้งชุด)",
      },
      {
        method: "DELETE",
        path: "/api/recruitment/doc-slots/{id}",
        summary: "ลบช่องเอกสาร",
        description: "ช่องหลักของระบบลบไม่ได้",
        access: "login",
        params: [P("id", "รหัสช่อง")],
        response: "DocSlot[] (ทั้งชุด)",
        errors: [{ status: 400, when: "ไม่พบช่อง / เป็นช่องหลักของระบบ" }],
      },
      {
        method: "POST",
        path: "/api/recruitment/doc-slots/reorder",
        summary: "จัดลำดับช่องเอกสาร",
        access: "login",
        params: [{ name: "ids", in: "body", type: "string[]", required: true, desc: "ลำดับใหม่ทั้งชุด" }],
        response: "DocSlot[]",
      },
    ],
  },

  /* ----------------------------------------------------------------- public */
  {
    id: "public",
    title: "สาธารณะ — ผู้สมัครงาน",
    description: "เส้นที่คนนอกใช้ได้โดยไม่ต้องล็อกอิน (ฟอร์มสมัครงาน) ด่านตรวจทั้งหมดอยู่ในชั้นข้อมูล",
    endpoints: [
      {
        method: "GET",
        path: "/api/recruitment/public/questions",
        summary: "ชุดคำถามที่เปิดใช้",
        access: "public",
        response: "Question[] (เฉพาะ active)",
      },
      {
        method: "POST",
        path: "/api/recruitment/public/applications",
        summary: "ส่งใบสมัคร",
        description: "ต้องยินยอมครบ · ตรวจคำตอบกับคลังคำถามปัจจุบัน · เบอร์เดิมส่งซ้ำใน 30 วันจะถูกปฏิเสธ",
        access: "public",
        response: "{ ref, createdAt }",
        errors: [{ status: 400, when: "คำตอบไม่ผ่าน / ความยินยอมไม่ครบ / ส่งซ้ำ" }],
      },
      {
        method: "POST",
        path: "/api/recruitment/public/sign/{token}",
        summary: "ผู้สมัครลงลายมือชื่อผ่านลิงก์",
        description:
          "ไม่ต้องล็อกอิน — ด่านคือ token สุ่มที่ยังไม่หมดอายุ · เขียนได้แค่ช่องผู้สมัครของฉบับที่อยู่ในลิงก์ ครั้งเดียวต่อฉบับ (ฝ่ายบุคคลล้างให้เซ็นใหม่ได้) · ชื่อใต้ลายเซ็นมาจากเอกสาร",
        access: "public",
        params: [
          P("token", "token ในลิงก์"),
          { name: "docId", in: "body", type: '"profile" | "contract" | "deposit" | "refund"', required: true, desc: "ฉบับที่ลงนาม" },
          { name: "image", in: "body", type: "string", required: true, desc: "data URL ภาพลายเซ็น ไม่เกิน 300,000 ตัวอักษร" },
        ],
        response: "{ image, name, by: \"applicant\", employeeId: \"\", signedAt }",
        errors: [{ status: 400, when: "ลิงก์หมดอายุ/ถูกยกเลิก · ฉบับไม่อยู่ในลิงก์ · ลงนามไปแล้ว · รูปไม่ถูกต้อง" }],
      },
      {
        method: "POST",
        path: "/api/recruitment/public/status",
        summary: "ตรวจสถานะใบสมัครของตนเอง",
        description: "ใช้ POST เพื่อไม่ให้เบอร์โทรไปอยู่ใน query string",
        access: "public",
        params: [
          { name: "ref", in: "body", type: "string", required: true, desc: "เลขอ้างอิง" },
          { name: "phone", in: "body", type: "string", required: true, desc: "เบอร์ที่ใช้สมัคร" },
        ],
        response: "PublicStatus",
      },
      {
        method: "DELETE",
        path: "/api/recruitment/public/status",
        summary: "ยกเลิกใบสมัครและลบข้อมูลของตนเอง",
        access: "public",
        params: [
          { name: "ref", in: "body", type: "string", required: true, desc: "เลขอ้างอิง" },
          { name: "phone", in: "body", type: "string", required: true, desc: "เบอร์ที่ใช้สมัคร" },
        ],
        response: "PublicStatus",
      },
      {
        method: "POST",
        path: "/api/recruitment/public/uploads",
        summary: "ผู้สมัครอัปรูปเอกสาร (ไฟล์ร่าง)",
        description:
          "เก็บที่ `mass-image/applications/_drafts/{draftId}/{slot}/` (S3 private) · ย้ายเข้าโฟลเดอร์ใบสมัครตอนกดส่ง · ไม่กดส่ง = ลบเองใน 1 วัน · ลิงก์ร่างเปิดดูได้โดยไม่ล็อกอิน",
        access: "public",
        params: [
          { name: "file", in: "form", type: "File (JPG/PNG/WebP)", required: true, desc: "รูปเอกสาร ≤10 MB" },
          { name: "draftId", in: "form", type: "UUID", required: true, desc: "รหัสร่างที่ฟอร์มสุ่มไว้ตอนเริ่มกรอก" },
          { name: "slot", in: "form", type: "string", required: true, desc: "รหัสช่องเอกสารที่เปิดแสดงอยู่" },
        ],
        response: "{ url } — `/api/media/mass-image/applications/_drafts/…`",
        errors: [{ status: 400, when: "ไม่ใช่รูป / ใหญ่เกิน / draftId หรือ slot ไม่ถูกต้อง" }],
      },
      {
        method: "POST",
        path: "/api/uploads",
        summary: "อัปโหลดรูปแนบคำร้อง (desk)",
        description: "JPG/PNG เท่านั้น ได้ URL สาธารณะบน Spaces (presign API ของ mena-go) · **ต้องล็อกอิน** ตั้งแต่ 1 ต.ค. 2026 — ผู้สมัครใช้ `public/uploads` แทน",
        access: "login",
        params: [{ name: "file", in: "form", type: "File (JPG/PNG)", required: true, desc: "รูปภาพ" }],
        response: "{ url }",
      },
    ],
  },

];
