import { unstable_rethrow } from "next/navigation";

import { loadPageData } from "@/lib/page-data/fetch";

/**
 * เมนูที่ผู้ใช้ที่ล็อกอินอยู่มองไม่เห็น สำหรับกรอบหน้า (`AppShell` · Home · คู่มือ) — ดึงจาก backend (`page-data/shell`)
 * แทนการอ่าน `menu_permissions` บน Vercel ทุกครั้งที่เปลี่ยนหน้า (14 ธ.ค. 2569)
 *
 * ยิงครั้งเดียวต่อคำขอ (`loadPageData` cache ไว้) · อ่านไม่ได้ = แสดงทุกเมนูไปก่อน เหมือน `getHiddenMenuIds()`
 * (ด่านจริงอยู่ที่ API/ตัวโหลดข้อมูลของแต่ละหน้า ไม่ใช่แถบเมนู)
 */
export async function getShellHiddenMenus(): Promise<string[]> {
  try {
    return (await loadPageData("shell")).hidden;
  } catch (err) {
    unstable_rethrow(err);
    console.warn("[menu-permissions] อ่านสิทธิ์เมนูไม่สำเร็จ — แสดงทุกเมนูไปก่อน", err);
    return [];
  }
}
