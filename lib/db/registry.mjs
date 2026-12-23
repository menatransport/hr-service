// @ts-check
/**
 * ทะเบียนชื่อ MongoDB ของทั้งระบบ — **ชื่อ database / collection / GridFS bucket / ดัชนี อยู่ที่นี่ที่เดียว**
 *
 * เป็น `.mjs` + JSDoc ไม่ใช่ `.ts` เพราะต้อง import ได้ทั้งจากโค้ดแอป (TS, `allowJs`) และจาก
 * สคริปต์ `node *.mjs` ที่รากโปรเจกต์ซึ่งไม่ผ่าน bundler — ชื่อเดียวกันจะได้ไม่แตกเป็นสองชุด
 *
 * - แอปเข้าถึงผ่าน `lib/db/index.ts` เท่านั้น (`hrCol` / `etlCol` / `hrBucket`) — ห้ามพิมพ์ชื่อคอลเลกชันเอง
 *   (`node check_db_names.mjs` จับให้)
 * - **ชื่อคอลเลกชัน ชื่อดัชนี และคีย์ดัชนี ต้องตรงกับของจริงบนฐานเป๊ะ** — `createIndexes` ด้วยคีย์ที่มีอยู่แล้ว
 *   แต่ชื่อต่างกันจะ error บน production · เปลี่ยนชื่อ = งาน migration แยก ไม่ใช่แก้ที่นี่เฉย ๆ
 *   (`master_complainte` สะกดผิดมาตั้งแต่แรก — คงไว้จนกว่าจะมีรอบ rename จริง)
 * - เช็กของจริงเทียบกับที่ประกาศไว้: `node ensure_db.mjs` (อ่านอย่างเดียว)
 */

/**
 * `hr` คือค่าตั้งต้น — ของจริงอ่านจาก `MONGO_DB` ก่อนเสมอ (`process.env.MONGO_DB || DB.hr`)
 * `etl` = กระจกเงาของ ETL ภายนอก **อ่านอย่างเดียวเด็ดขาด** ETL sync ทับเองเป็นรอบ ของที่เขียนเพิ่มจะหาย
 */
export const DB = /** @type {const} */ ({
  hr: "hr_service",
  etl: "Boom_ETL",
  /** ฐานของระบบ ATMS (ETL อีกชุด) — **อ่านอย่างเดียวเด็ดขาด** เหมือน `etl` */
  atms: "atms",
});

/**
 * คอลเลกชันใน `hr_service` — key คือชื่อที่โค้ดใช้ · `name` คือชื่อจริงบนฐาน
 * `external: true` = ระบบอื่นเป็นเจ้าของ เราอ่านอย่างเดียว ไม่สร้าง/ไม่แตะดัชนีหรือ validator ของมัน
 */
export const HR = /** @type {const} */ ({
  /** master data ของคำร้อง (ประเภทเรื่อง + สาเหตุ) — สะกดผิดมาแต่แรก ห้ามแก้ชื่อที่นี่ */
  complaintMaster: { name: "master_complainte" },
  /** คำตอบแบบสอบถามปีใหม่ — ncacdb (FastAPI) เป็นคนเขียน เราอ่านอย่างเดียว */
  newyearSurvey: { name: "newyear-survey", external: true },
  recordCases: { name: "record_cases" },
  recordCounters: { name: "record_counters" },
  recordCategories: { name: "record_categories" },
  applications: { name: "recruitment_regist_answer" },
  questions: { name: "recruitment_regist_question" },
  docSlots: { name: "recruitment_doc_slot" },
  recruitmentCounters: { name: "recruitment_counters" },
  requisitions: { name: "recruitment_requests" },
  /** แพล้นท์ที่ฝ่ายสรรหาเพิ่มเอง (ATMS/ทะเบียนยังไม่มี) — ดู `requisitions/custom-plants-store.ts` */
  customPlants: { name: "recruitment_custom_plants" },
  hrDocuments: { name: "recruitment_hr_documents" },
  hrDocumentPrints: { name: "recruitment_hr_document_prints" },
  /** ลายเซ็นประจำตัวของเจ้าหน้าที่ — `_id` = รหัสพนักงานจาก session · ดู `staff-signature-store.ts` */
  staffSignatures: { name: "recruitment_staff_signatures" },
  /** ลิงก์ให้ผู้สมัครเซ็นเอง — `_id` = token ในลิงก์ · ดู `sign-link-store.ts` */
  signLinks: { name: "recruitment_sign_links" },
  resignCategories: { name: "master_resign_category" },
  resignReasons: { name: "master_resign_reason" },
  /** ทะเบียนประวัติ พจส. — แถวที่มี `registry` (นำเข้า Excel + คนใหม่จาก onboarding) · ดู `drivers/master.ts` */
  drivers: { name: "master_driver" },
  /** Exit Interview — หนึ่งแถวต่อการพ้นสภาพหนึ่งครั้ง (`drivercode` + `exitDateISO`) · ดู `exit-interview/store.ts` */
  exitInterviews: { name: "driver_exit_interview" },
  traineeDaily: { name: "trainee_daily" },
  /** แบบประเมินฝึกงานรายวัน (1 ธ.ค. 2569) — ลิงก์รายคน `_id` = token · ดู `trainee-eval-store.ts` */
  traineeEvalLinks: { name: "trainee_eval_links" },
  /** ชุดคำถามแบบมีเวอร์ชัน — `_id` = เลขเวอร์ชัน · ดู `trainee-eval-form-store.ts` */
  traineeEvalForms: { name: "trainee_eval_forms" },
  /** คำตอบวันละหนึ่งใบต่อคน — `_id` = `<requisitionId>:<YYYY-MM-DD>` */
  traineeEvals: { name: "trainee_evals" },
  /** ลงเวลาฝึกงาน (เซลฟี่ + GPS) วันละหนึ่งแถวต่อคน — `_id` = `<requisitionId>:<YYYY-MM-DD>` · ดู `trainee-checkin-store.ts` */
  traineeCheckins: { name: "trainee_checkins" },
  /** เครื่องที่คนขับยืนยันวันเกิดแล้ว (หน้า `/recruitment/train`) — `_id` = token */
  traineeTrainSessions: { name: "trainee_train_sessions" },
  /** เป้า Manpower ที่ตั้งเอง (RC Owner · Target Truck) — `_id` = `กลุ่มงาน|ลูกค้า` · ดู `dashboard/manpower-daily.ts` */
  manpowerTargets: { name: "recruitment_manpower_targets" },
  /** ยอด Manpower รายวันสำหรับกราฟแนวโน้ม — `_id` = `YYYY-MM-DD` · หน้าแดชบอร์ดบันทึกทับทุกครั้งที่เปิด */
  manpowerDaily: { name: "recruitment_manpower_daily" },
  /** สิทธิ์มองเห็นเมนู — หนึ่งแถวต่อชั้น (`base` / `division:<id>` / `department:<id>`) · ดู `lib/menu-permissions.ts` */
  menuPermissions: { name: "menu_permissions" },
  /** ประวัติการเปลี่ยนสิทธิ์เมนู — เขียนต่อท้ายอย่างเดียว */
  menuPermissionLog: { name: "menu_permission_log" },
  /** กำหนดสิทธิ์รายหน้า — เอกสารเดียว `_id: "current"` · ไม่มี = ใช้ `menu_permissions` · ดู `lib/access/store.ts` */
  accessGrants: { name: "access_grants" },
  /** คำขอที่ด่าน API จะกั้น (โหมดบันทึกอย่างเดียว) — นับรวมต่อเส้น × คน · ดู `lib/access/api-gate.ts` */
  accessApiLog: { name: "access_api_log" },
  /** ประวัติการเปลี่ยนสิทธิ์รายหน้า — เขียนต่อท้ายอย่างเดียว */
  accessLog: { name: "access_log" },
  /** ห้องเช่าของบริษัท (`/desk/rentals`) — ที่พัก (เจ้าของ · บัญชีรับเงิน) · ดู `lib/rentals/store.ts` */
  rentalApartments: { name: "rental_apartments" },
  /** ห้องในที่พัก — ยกเลิกสัญญาแล้วไม่ลบ (`status: "cancelled"` + `cancelledOn`) เดือนเก่ายังเห็นห้องนี้ */
  rentalRooms: { name: "rental_rooms" },
  /** การเข้าพัก — หนึ่งแถวต่อคนต่อห้อง (`checkIn`–`checkOut`) · คนอ้างทะเบียน พจส. ด้วย `drivercode` */
  rentalStays: { name: "rental_stays" },
  /** ค่าไฟ/น้ำ/ส่วนกลางรายเดือนต่อห้อง — `_id` = `<YYYY-MM>:<roomId>` */
  rentalBills: { name: "rental_bills" },
  /** API key ส่วนตัว (`x-api-key`) — เก็บแค่ SHA-256 ของ key · ยกเลิกแล้วไม่ลบ (`revokedAt`) · ดู `lib/auth/api-keys.ts` */
  apiKeys: { name: "api_keys" },
  /**
   * ทะเบียนรถจอดบริษัท (`/desk/parking`) — หนึ่งแถวต่อคำขอ/บัตร · ยกเลิกแล้วไม่ลบ (`status: "cancelled"`)
   * · `activePlate` = ทะเบียน+จังหวัด เฉพาะคันที่ยังไม่ยกเลิก (ดัชนี unique กันลงซ้ำ) · ดู `lib/parking/store.ts`
   */
  parkingVehicles: { name: "parking_vehicles" },
  /** เลขรันรหัสบัตร — `_id` = `<ประเภท>-<ศูนย์>` เช่น `E-LKB` */
  parkingCounters: { name: "parking_counters" },
  /** ประวัติการสแกน QR บัตรจอด — เขียนต่อท้ายอย่างเดียว (ใคร · เมื่อไร · บัตรไหน · ผลที่เห็น · อุปกรณ์) */
  parkingScans: { name: "parking_scans" },
  /**
   * ค่าตั้งของจองวันลา พจส. (`/desk/driver-leave`) — เอกสารเดียว `_id: "main"` · ช่วงเปิดรับจอง
   * · ตัวคำขอลา/โควต้าอยู่ที่ ncacdb ไม่ได้อยู่ที่นี่ · ดู `lib/driver-leave/settings.ts`
   */
  driverLeaveSettings: { name: "driver_leave_settings" },
  /**
   * สำเนาก่อน “ล้างข้อมูลเดือน” ของจองวันลา พจส. — หนึ่งเอกสารต่อครั้ง (ลูกค้า · เดือน · ใคร · แถวที่ ncacdb ลบไป)
   * · ncacdb ลบจริง กู้คืนได้จากที่นี่เท่านั้น · ดู `clearMonthAction`
   */
  driverLeaveClears: { name: "driver_leave_clears" },
});

/** GridFS bucket ใน `hr_service` — driver สร้าง `<name>.files` / `<name>.chunks` + ดัชนีของมันเอง */
export const BUCKETS = /** @type {const} */ ({
  recordAttachments: "record_attachments",
});

/**
 * คอลเลกชันใน `Boom_ETL` (อ่านอย่างเดียว) — `mainDriver` อ่านผ่าน `app/recruitment/_lib/drivers/master.ts` เท่านั้น
 * และใช้แค่ตรวจรหัสที่ ATMS ออกให้คนใหม่ **ไม่ใช่ตัวทะเบียนแล้ว** (19 ต.ค. 2569)
 */
export const ETL = /** @type {const} */ ({
  vehicles: "vehicles",
  workStatus: "employee_work_status",
  mainDriver: "main_driver",
  /** บอร์ดซ่อม (ทะเบียน → ใบแจ้งซ่อม) + ใบแจ้งซ่อม — อ่านใน `requisitions/repair-status.ts` เท่านั้น */
  repairBoard: "repair_board",
  maintenanceRequest: "maintenance_request",
});

/**
 * คอลเลกชันในฐาน `atms` (อ่านอย่างเดียว)
 *
 * `vehicleDaily` = รถ × คนขับ × รหัสสถานะ วันละแถวต่อคัน (`วันที่` dd/MM/yyyy · `t_date` = วันที่ 1 ของเดือน ·
 * `etl_run_at` = รอบที่ ETL เขียน วันละรอบ ~10:20) — ใช้ `vehicle_daily_asia` เพราะ `vehicle_daily`
 * (ไม่มี `_asia`) มีแค่วันเดียว 12 ส.ค. 2569 ไม่อัปเดตแล้ว (ตรวจ 6 พ.ย. 2569) · mena-backend-services ก็อ่านตัวนี้
 */
export const ATMS = /** @type {const} */ ({
  vehicleDaily: "vehicle_daily_asia",
  /** รถโม่ลาดกระบังรายวันพร้อมแพล้นท์ (`แพลนท์_ชื่อ`) ย้อนหลัง — ใช้เติมแพล้นท์ที่วันนี้ไม่มีรถประจำ · ดู `requisitions/options.ts` */
  vehicleDailyTx: "vehicle_daily_transaction",
});

/**
 * ดัชนีที่ประกาศไว้ — **คัดลอกคีย์ + ชื่อ + ออปชันมาจากของจริงบนฐาน (ตรวจ 10 ต.ค. 2026)**
 * ไม่มี `_id_` เพราะ Mongo สร้างให้เองทุกคอลเลกชัน · คอลเลกชันที่ไม่มีในนี้ = ไม่มีดัชนีของเราเลย
 *
 * `ensureIndexesOnce()` (ตอนรัน) กับ `node ensure_db.mjs --apply` สร้างจากรายการนี้อย่างเดียว
 * และไม่เคยลบดัชนีที่ไม่ได้ประกาศ — จะเลิกใช้ดัชนีตัวไหนต้องลบเองแยกต่างหาก
 *
 * @type {{ readonly [K in keyof typeof HR]?: readonly import("mongodb").IndexDescription[] }}
 */
export const INDEXES = {
  complaintMaster: [
    /* ชื่ออัตโนมัติของ `createIndex()` แบบไม่ตั้งชื่อ — ของจริงบนฐานชื่อนี้ ห้ามเปลี่ยน */
    { key: { kind: 1, group: 1, order: 1 }, name: "kind_1_group_1_order_1" },
  ],
  recordCases: [
    { key: { createdAt: -1 }, name: "createdAt_desc" },
    { key: { status: 1, createdAt: -1 }, name: "status_createdAt" },
    { key: { code: 1 }, name: "code_unique", unique: true },
  ],
  applications: [
    { key: { ref: 1 }, name: "ref_unique", unique: true },
    { key: { phone: 1, createdAt: -1 }, name: "phone_recent" },
    { key: { status: 1, createdAt: -1 }, name: "status_recent" },
    /* ตารางแอดมินเรียงใหม่→เก่าโดยไม่มีเงื่อนไขอื่น (`listApplications()`) — สองตัวบนช่วยไม่ได้
       เพราะขึ้นต้นด้วยฟิลด์ที่ query นั้นไม่ได้ระบุ */
    { key: { createdAt: -1 }, name: "recent" },
    /* กันนำเข้าซ้ำจาก Google Form (`form-import.ts`) — sparse เพราะใบที่สมัครผ่านเว็บไม่มีฟิลด์นี้ */
    { key: { importKey: 1 }, name: "importKey_sparse", sparse: true },
  ],
  questions: [
    { key: { key: 1 }, name: "key_unique", unique: true },
    { key: { section: 1, order: 1 }, name: "section_order" },
  ],
  docSlots: [{ key: { slot: 1 }, name: "slot_unique", unique: true }],
  requisitions: [
    { key: { code: 1 }, name: "code_unique", unique: true },
    { key: { status: 1, requestedOn: -1 }, name: "status_requested" },
    {
      key: { drivercode: 1 },
      name: "drivercode",
      partialFilterExpression: { drivercode: { $type: "string", $gt: "" } },
    },
    /* ความถูกต้องจริง — ใบสมัครใบเดียวห้ามผูกสองอัตรา (`linkApplication()` ตรวจซ้ำอีกชั้น) */
    {
      key: { "match.applicationId": 1 },
      name: "match_unique",
      unique: true,
      partialFilterExpression: { "match.applicationId": { $type: "string" } },
    },
  ],
  customPlants: [{ key: { branch: 1, customer: 1, plant: 1 }, name: "plant_unique", unique: true }],
  /* unique ตัวนี้ **คือ** กลไกกันบันทึกครั้งแรกชนกัน (`saveHrDocument()` → 409) */
  hrDocuments: [{ key: { applicationId: 1 }, name: "application_unique", unique: true }],
  signLinks: [{ key: { applicationId: 1 }, name: "applicationId" }],
  hrDocumentPrints: [
    /* ไม่ unique โดยตั้งใจ — ฐานยังมีแถวซ้ำจากตอนเก็บต่อท้าย (ก่อน 29 ก.ย. 2026) */
    { key: { applicationId: 1, docId: 1 }, name: "application_doc" },
    /* มีอยู่บนฐานแต่เดิมไม่ได้ประกาศในโค้ด — ครอบ `find({applicationId}).sort({printedAt: -1})` */
    { key: { applicationId: 1, printedAt: -1 }, name: "application_printed" },
  ],
  resignCategories: [{ key: { prefix: 1 }, name: "prefix_unique", unique: true }],
  resignReasons: [{ key: { code: 1 }, name: "code_unique", unique: true }],
  /* ชื่ออัตโนมัติจากตอนที่ sync เดิมสร้างไว้ · unique กันแถวซ้ำตอน upsert ฟิลด์ของฝ่ายบุคคล */
  drivers: [{ key: { drivercode: 1 }, name: "drivercode_1", unique: true }],
  exitInterviews: [{ key: { drivercode: 1, exitDateISO: 1 }, name: "driver_exit_unique", unique: true }],
  /* `_id` = `<drivercode>_<YYYY-MM-DD>` กันซ้ำให้แล้ว ตัวนี้มีไว้ให้อ่านแบบ `$in` รหัสได้เร็ว */
  traineeDaily: [{ key: { drivercode: 1, dateISO: 1 }, name: "driver_date" }],
  /* หนึ่งคนหนึ่งลิงก์ที่ยังใช้ได้ — `ensureEvalLinks()` หาจาก `requisitionId` */
  traineeEvalLinks: [{ key: { requisitionId: 1 }, name: "requisitionId" }],
  /* ตารางสถานะฝึกงานอ่านทั้งเดือน (`listEvalMonth()`) · หน้าคนขับอ่านของคนเดียว (`evalsOfPerson()` ตามใบสมัคร —
     `_id` = `<applicationId>:<date>` กันซ้ำให้แล้ว ดัชนีนี้จึงไม่ unique) */
  traineeEvals: [
    { key: { date: 1 }, name: "date" },
    { key: { requisitionId: 1, date: 1 }, name: "requisition_date" },
    { key: { applicationId: 1, date: 1 }, name: "application_date" },
  ],
  /* ตารางสถานะฝึกงานอ่านทั้งเดือน · cron ลบรูปหาแถวที่ยังมีรูปและเก่ากว่า 30 วัน · หน้าคนขับอ่านตามใบสมัคร */
  traineeCheckins: [
    { key: { date: 1 }, name: "date" },
    { key: { photoKey: 1, startAt: 1 }, name: "photo_start" },
    { key: { applicationId: 1, date: 1 }, name: "application_date" },
  ],
  traineeTrainSessions: [{ key: { requisitionId: 1 }, name: "requisitionId" }],
  /* แท็บประวัติอ่านใหม่สุดก่อนเสมอ (`listMenuPermissionLog()`) */
  menuPermissionLog: [{ key: { at: -1 }, name: "at_desc" }],
  accessLog: [{ key: { at: -1 }, name: "at_desc" }],
  rentalRooms: [{ key: { apartmentId: 1, roomNo: 1 }, name: "apartment_room" }],
  /* หน้าประวัติ พจส. อ่านการเข้าพักของคนเดียว (`getStaysOfDriver()`) */
  rentalStays: [
    { key: { roomId: 1, checkIn: 1 }, name: "room_checkin" },
    { key: { drivercode: 1, checkIn: -1 }, name: "driver_checkin" },
  ],
  rentalBills: [{ key: { month: 1 }, name: "month" }],
  apiKeys: [
    { key: { hash: 1 }, name: "hash_unique", unique: true },
    { key: { employeeId: 1 }, name: "employeeId" },
  ],
  parkingVehicles: [
    { key: { ownerId: 1 }, name: "ownerId" },
    { key: { requestedBy: 1 }, name: "requestedBy" },
    { key: { status: 1, createdAt: -1 }, name: "status_createdAt" },
    { key: { activePlate: 1 }, name: "activePlate_unique", unique: true, sparse: true },
    { key: { code: 1 }, name: "code_unique", unique: true, sparse: true },
  ],
  driverLeaveClears: [{ key: { fleet: 1, year: 1, month: 1, at: -1 }, name: "fleet_month_at" }],
  parkingScans: [
    { key: { vehicleId: 1, at: -1 }, name: "vehicle_at" },
    { key: { code: 1, at: -1 }, name: "code_at" },
    { key: { by: 1, at: -1 }, name: "by_at" },
  ],
};

/**
 * รุ่นโครงเอกสารต่อคอลเลกชัน — **จองไว้ก่อน ยังไม่มีใครอ่าน** (ทุกตัว = 1)
 * ไว้ใช้กับ schema-versioning pattern ตอนเริ่มทำ migration แบบค่อยเป็นค่อยไป
 *
 * @type {{ readonly [K in keyof typeof HR]: number }}
 */
export const SCHEMA_VERSION = {
  complaintMaster: 1,
  newyearSurvey: 1,
  recordCases: 1,
  recordCounters: 1,
  recordCategories: 1,
  applications: 1,
  questions: 1,
  docSlots: 1,
  recruitmentCounters: 1,
  requisitions: 1,
  customPlants: 1,
  hrDocuments: 1,
  hrDocumentPrints: 1,
  staffSignatures: 1,
  signLinks: 1,
  resignCategories: 1,
  resignReasons: 1,
  drivers: 1,
  exitInterviews: 1,
  traineeDaily: 1,
  traineeEvalLinks: 1,
  traineeEvalForms: 1,
  traineeEvals: 1,
  traineeCheckins: 1,
  traineeTrainSessions: 1,
  manpowerTargets: 1,
  manpowerDaily: 1,
  menuPermissions: 1,
  menuPermissionLog: 1,
  accessGrants: 1,
  accessApiLog: 1,
  accessLog: 1,
  rentalApartments: 1,
  rentalRooms: 1,
  rentalStays: 1,
  rentalBills: 1,
  apiKeys: 1,
  parkingVehicles: 1,
  parkingCounters: 1,
  parkingScans: 1,
  driverLeaveSettings: 1,
  driverLeaveClears: 1,
};
