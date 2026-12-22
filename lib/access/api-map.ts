/**
 * API เส้นไหนใช้สิทธิ์ของหน้าไหน — **route ใหม่ใต้ `app/api` ต้องลงที่นี่** (`api-map.test.ts` ไล่ทุกไฟล์ ไม่ลง = เทสต์ตก)
 * ด่านกลาง `api-gate.ts` อ่านตารางนี้ · ด่านที่ละเอียดกว่าในแต่ละ route ยังอยู่ตามเดิม
 *
 * บรรทัดบนชนะ · `*` = หนึ่งช่วงของ path · `**` ท้ายสุด = ที่เหลือทั้งหมด (รวมไม่มี)
 * API ที่หลายหน้าใช้ร่วมกัน = มีสิทธิ์หน้าใดหน้าหนึ่งก็พอ
 */

/** รายชื่อสิทธิ์ (มีข้อใดข้อหนึ่ง) · `login` = แค่ล็อกอิน (route ตรวจต่อเอง) · `public` = คนนอกใช้ */
export type ApiNeed = string[] | "login" | "public";

const RECRUIT = ["candidates", "onboarding", "registry"];
const RECRUIT_EDIT = ["candidates:edit", "onboarding:edit", "registry:edit"];
const TRAINEE = ["onboarding", "candidates"];
const TRAINEE_EDIT = ["onboarding:edit", "candidates:edit"];

const RULES: [methods: string, path: string, need: ApiNeed][] = [
  ["*", "auth/**", "public"],
  ["*", "cron/**", "public"], // ตรวจ CRON_SECRET เอง
  ["*", "recruitment/public/**", "public"],
  ["GET", "media/**", "login"], // ไฟล์ร่างของผู้สมัครเปิดได้โดยไม่ล็อกอิน — ด่านกลางไม่ครอบเส้นนี้
  ["GET", "page-data/*", "login"], // ตรวจตามหน้าที่ขอเอง

  ["GET", "access/**", ["permissions"]],
  ["PUT", "access", ["permissions:manage"]],
  ["GET", "menu-permissions/**", ["permissions"]],
  ["PUT", "menu-permissions", ["permissions:manage"]],
  ["*", "api-keys/**", ["api-docs"]],

  ["GET", "cases/**", ["cases"]],
  ["*", "cases/**", ["cases:edit"]],
  ["GET", "complaint-master/**", ["cases"]],
  ["*", "complaint-master/**", ["cases:edit"]],
  ["POST", "uploads", ["cases:edit", "parking"]],
  ["PUT", "employees/*/photo", "login"], // ของตัวเอง หรือ `employee:edit`

  /* ระบบอื่นดึงผ่าน API key */
  ["GET", "drivers", "login"],
  ["GET", "drivers/exits", "login"],
  ["GET", "recruitment/pipeline", "login"],

  ["GET", "drivers/picker", ["record-cases", "rentals", "registry"]],
  ["*", "drivers/exit-interviews/**", ["exit-interview"]],
  ["*", "drivers/*/exit-interview", ["exit-interview"]],
  ["POST", "drivers/export", ["registry"]], // อ่านอย่างเดียว ใช้ POST เพราะส่งรายชื่อยาว
  ["PUT", "drivers/*/daily", RECRUIT_EDIT],
  ["GET", "drivers/**", ["registry", "onboarding", "candidates"]],
  ["*", "drivers/**", ["registry:edit"]],

  ["GET", "recruitment/activity", "login"],
  ["*", "recruitment/my-signature/**", "login"], // ลายเซ็นของตัวเอง
  ["POST", "recruitment/applications/export", ["candidates"]],
  ["GET", "recruitment/applications", ["candidates"]],
  ["GET", "recruitment/applications/**", RECRUIT],
  ["*", "recruitment/applications/**", RECRUIT_EDIT],
  ["GET", "recruitment/criminal-record", RECRUIT],
  ["GET", "recruitment/doc-slots", ["documents", "questions", ...RECRUIT]],
  ["*", "recruitment/doc-slots/**", ["documents:edit", "questions:edit"]],
  ["POST", "recruitment/import", ["candidates:edit"]],
  ["PUT", "recruitment/manpower-targets", ["dashboard:edit"]],
  ["GET", "recruitment/questions", ["questions", "candidates"]],
  ["*", "recruitment/questions/**", ["questions:edit"]],
  ["GET", "recruitment/requisitions/**", [...RECRUIT, "trucks"]],
  /* กล่องข้อมูลพนักงานใหม่เปิดจากหน้าสถานะรถได้ด้วย */
  ["*", "recruitment/requisitions/**", [...RECRUIT_EDIT, "trucks:edit"]],
  ["GET", "recruitment/vehicles/*", [...RECRUIT, "trucks"]],
  ["GET", "recruitment/resign-reasons", ["resign-reasons", ...RECRUIT]],
  ["*", "recruitment/resign-reasons/**", ["resign-reasons:edit"]],
  ["GET", "recruitment/trainee-board", TRAINEE],
  ["GET", "recruitment/trainee-report", TRAINEE],
  ["GET", "recruitment/trainee-evals/**", TRAINEE],
  ["*", "recruitment/trainee-evals/**", TRAINEE_EDIT],
  ["*", "recruitment/trainee-checkins/**", TRAINEE_EDIT],

  ["GET", "payroll/notify", ["payroll-intake", "payroll-overview"]],
  ["*", "payroll/notify/**", ["payroll-intake:edit", "payroll-overview:edit"]],
  ["GET", "payroll/summary", ["payroll-overview"]],
  ["GET", "payroll/**", ["payroll-intake", "payroll-overview"]],
  ["*", "payroll/**", ["payroll-intake:edit"]],

  ["GET", "record-cases/**", ["record-cases"]],
  ["*", "record-cases/**", ["record-cases:edit"]],
  ["GET", "record-categories", ["record-cases"]],
  ["*", "record-categories/**", ["record-cases:edit"]],
  ["GET", "rentals/**", ["rentals"]],
  ["*", "rentals/**", ["rentals:edit"]],
  ["GET", "survey/export", ["survey"]],
];

function matches(pattern: string[], parts: string[]): boolean {
  const rest = pattern.at(-1) === "**";
  const fixed = rest ? pattern.slice(0, -1) : pattern;
  if (rest ? parts.length < fixed.length : parts.length !== fixed.length) return false;
  return fixed.every((p, i) => p === "*" || p === parts[i]);
}

export interface ApiRule {
  /** เช่น `GET cases/**` */
  rule: string;
  need: ApiNeed;
}

const COMPILED = RULES.map(([method, path, need]) => ({ method, parts: path.split("/"), rule: `${method} ${path}`, need }));

export const API_RULES: ApiRule[] = COMPILED.map(({ rule, need }) => ({ rule, need }));

/** เซิร์ฟเวอร์ถอดรหัส `%xx` ก่อนหา route — ต้องเทียบแบบเดียวกัน ไม่งั้น `/api/%63ases` หลุดด่าน */
function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** `pathname` เต็ม เช่น `/api/cases/C-001` · `undefined` = ไม่อยู่ในตาราง */
export function apiRuleOf(method: string, pathname: string): ApiRule | undefined {
  const parts = pathname.replace(/^\/api\//, "").split("/").filter(Boolean).map(decode);
  const verb = method === "HEAD" ? "GET" : method;
  return COMPILED.find((r) => (r.method === "*" || r.method === verb) && matches(r.parts, parts));
}
