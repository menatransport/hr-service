import Link from "next/link";

import { Avatar } from "@/components/ui/avatar";
import { PhotoPreview } from "@/components/ui/photo-preview";

import type { AwardDriver } from "../_lib/award";

/** หน้าประวัติของคนนี้ในทะเบียน พจส. */
export const profileHref = (code: string) => `/recruitment/admin/drivers/${encodeURIComponent(code)}`;

/**
 * ช่องชื่อในตาราง — รูปประจำตัว (ชี้ = รูปขยาย) + ชื่อลิงก์ไปทะเบียนประวัติ + บรรทัดรอง
 * · แถวทั้งแถวกดแล้วเปิดแผงขวา ลิงก์จึง `stopPropagation()`
 */
export function DriverCell({ d, on, children }: { d: AwardDriver; on: boolean; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2.5">
      <PhotoPreview src={d.photoUrl} name={d.name}>
        <Avatar name={d.name} src={d.photoUrl || null} size="sm" />
      </PhotoPreview>
      <span className="min-w-0">
        <Link
          href={profileHref(d.code)}
          onClick={(e) => e.stopPropagation()}
          title="เปิดทะเบียนประวัติ"
          className={`block font-semibold hover:text-primary hover:underline ${on ? "text-primary" : ""}`}
        >
          {d.name}
        </Link>
        <span className="block text-11-5 whitespace-nowrap text-mut">{children}</span>
      </span>
    </span>
  );
}
