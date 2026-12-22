import { DataError } from "@/components/ui/data-error";
import { EmptyState } from "@/components/ui/empty-state";
import { getDeskIdentity } from "@/lib/auth/session";
import type { AccessOverview } from "@/lib/access/overview";
import { loadPageData } from "@/lib/page-data/fetch";

import { PermissionsView } from "./_components/permissions-view";

export const metadata = { title: "กำหนดสิทธิ์" };

/** กฎกับโครงสร้างองค์กรอ่านสดทุกครั้ง — แก้แล้วกดรีเฟรชต้องเห็นของใหม่ */
export const dynamic = "force-dynamic";

/**
 * กำหนดสิทธิ์ (`/desk/permissions`) — ระดับรายหน้า ต่อทุกคน / ฝ่าย / แผนก / ช่วงระดับตำแหน่ง / พนักงาน
 * สเปก `docs/features/2026-12-22-permissions-one-page.md`
 */
export default async function PermissionsPage() {
  const identity = await getDeskIdentity();
  let data: AccessOverview | null;
  try {
    data = await loadPageData("permissions");
  } catch (err) {
    const message = err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ";
    return <DataError title="โหลดการตั้งค่าสิทธิ์ไม่สำเร็จ" message={message} envKey="API_NCAC_URL / MONGO_URI" />;
  }

  if (!data) return <EmptyState title="ไม่มีสิทธิ์เข้าหน้านี้" className="py-24" />;
  return <PermissionsView data={data} myEmployeeId={identity.employeeId} />;
}
