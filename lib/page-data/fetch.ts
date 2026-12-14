import { headers } from "next/headers";

import { PAGE_LOADERS, type PageData, type PageName } from "@/lib/page-data/loaders";

/** รอ backend ได้ไม่เกินนี้ — หน้าหนักสุด (ผู้สมัคร) ใช้ราว 0.3–0.5 วิ */
const TIMEOUT_MS = 25_000;

/**
 * ข้อมูลของหน้าหนัก — ตั้ง `HR_API_URL` = ดึงจาก `GET ${HR_API_URL}/api/v1/hr/page-data/<page>` (mena-backend-services)
 * ไม่ตั้ง = เรียก `loaders.ts` ตรงในเครื่องนี้เหมือนเดิม (14 ธ.ค. 2569)
 *
 * **ทำไม:** หน้าเหล่านี้เคย query Mongo + ประมวลผลใน server component บน Vercel ทุกครั้งที่เปิด
 * กิน Fluid Active CPU ของแพ็กเกจ · ให้ backend ทำงานหนัก หน้าที่นี่เหลือแค่รอ (รอไม่คิด CPU) แล้ว render
 *
 * - ส่งคุกกี้ของผู้ใช้ไปทั้งชุด — backend อ่าน session/คุกกี้แท็บสาขาจากตัวนี้ (proxy เซ็น session ใหม่ทับใน
 *   request ไว้แล้ว จึงได้ค่าล่าสุด)
 * - backend ตอบ 404 (ยัง deploy route นี้ไม่ถึง) → ทำในเครื่องนี้แทน ไม่ต้อง deploy สองฝั่งพร้อมกันเป๊ะ
 * - ตอบไม่สำเร็จอย่างอื่น → throw `Error` ข้อความจาก backend ให้หน้าแสดง `DataError` ตามเดิม
 */
export async function loadPageData<P extends PageName>(
  page: P,
  query: Record<string, string | string[] | undefined>,
): Promise<PageData<P>> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (typeof v === "string") q.set(k, v);
  const local = () => PAGE_LOADERS[page].load(q) as Promise<PageData<P>>;

  const base = process.env.HR_API_URL?.trim().replace(/\/+$/, "");
  if (!base) return local();

  const h = await headers();
  const res = await fetch(`${base}/api/v1/hr/page-data/${page}${q.size ? `?${q}` : ""}`, {
    headers: { cookie: h.get("cookie") ?? "", accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return local();
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new Error(typeof body?.error === "string" ? body.error : `โหลดข้อมูลจาก backend ไม่สำเร็จ (HTTP ${res.status})`);
  }
  return (await res.json()) as PageData<P>;
}
