import { getMyAccess } from "../access/store";
import { canExportResignedPhone } from "./resigned-phone-export";
import { canAccessMenuStrict } from "../menu-permissions";

/** สิทธิ์ย่อยที่ `/desk/permissions` — เปิดเบอร์คนพ้นสภาพให้ฝ่าย/แผนก/รายคน (Bew 25 พ.ย. 2569 · ฝ่าย HOD) */
export const RESIGNED_PHONE_MENU = "resigned-phone";

/**
 * ได้เบอร์โทรคนพ้นสภาพไหม — สิทธิ์ย่อย `resigned-phone` แบบ fail-closed (`canAccessMenuStrict`)
 * · ยังไม่ได้ย้ายเข้าสิทธิ์รายหน้า = ใช้รายชื่ออีเมลใน `canExportResignedPhone()` ด้วย
 *   (ย้ายแล้วสองคนนั้นเป็นสิทธิ์เฉพาะคน จึงถอนได้จากหน้ากำหนดสิทธิ์)
 */
export async function canSeeResignedPhone(user: { username?: string | null } | null | undefined): Promise<boolean> {
  if (!user) return false;
  if (await canAccessMenuStrict(RESIGNED_PHONE_MENU)) return true;
  return canExportResignedPhone(user) && (await getMyAccess().catch(() => null)) === "legacy";
}
