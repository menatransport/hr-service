import { cache } from "react";
import { headers } from "next/headers";

import { PAGE_LOADERS, type PageData, type PageName } from "@/lib/page-data/loaders";

/** รอ backend ได้ไม่เกินนี้ — หน้าหนักสุด (ผู้สมัคร) ใช้ราว 0.3–0.5 วิ */
const TIMEOUT_MS = 25_000;

/** backend ตอบไม่สำเร็จ — `status` ให้หน้าที่เคย `notFound()` ตอนไม่มีสิทธิ์ (403) ทำแบบเดิมได้ */
export class PageDataError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PageDataError";
  }
}

/**
 * ข้อมูลของหน้า — ตั้ง `HR_API_URL` = ดึงจาก `GET ${HR_API_URL}/api/v1/hr/page-data/<page>` (mena-backend-services)
 * ไม่ตั้ง = เรียกตัวโหลดใน `loaders.ts` ตรงในเครื่องนี้เหมือนเดิม (14 ธ.ค. 2569)
 *
 * **ทำไม:** หน้าเหล่านี้เคย query Mongo + ประมวลผลใน server component บน Vercel ทุกครั้งที่เปิด
 * กิน Fluid Active CPU ของแพ็กเกจ · ให้ backend ทำงานหนัก หน้าที่นี่เหลือแค่รอ (รอไม่คิด CPU) แล้ว render
 *
 * - ส่งคุกกี้ของผู้ใช้ไปทั้งชุด — backend อ่าน session/คุกกี้แท็บสาขาจากตัวนี้ (proxy เซ็น session ใหม่ทับใน
 *   request ไว้แล้ว จึงได้ค่าล่าสุด)
 * - ยิงครั้งเดียวต่อคำขอต่อ (หน้า, query) — `generateMetadata` กับหน้า หรือกรอบหน้ากับหน้าคู่มือ ใช้ผลเดียวกัน
 * - backend ตอบ 404 (ยัง deploy route/หน้านี้ไม่ถึง) → ทำในเครื่องนี้แทน ไม่ต้อง deploy สองฝั่งพร้อมกันเป๊ะ
 * - ตอบไม่สำเร็จอย่างอื่น → throw `PageDataError` ข้อความจาก backend ให้หน้าแสดง `DataError` ตามเดิม
 */
export async function loadPageData<P extends PageName>(
  page: P,
  query: Record<string, string | string[] | undefined> = {},
): Promise<PageData<P>> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (typeof v === "string") q.set(k, v);
  q.sort();
  return (await fetchPageData(page, q.toString())) as PageData<P>;
}

const fetchPageData = cache(async (page: PageName, qs: string): Promise<unknown> => {
  const local = () => PAGE_LOADERS[page].load(new URLSearchParams(qs));

  const base = process.env.HR_API_URL?.trim().replace(/\/+$/, "");
  if (!base) return local();

  const h = await headers();
  const res = await fetch(`${base}/api/v1/hr/page-data/${page}${qs ? `?${qs}` : ""}`, {
    headers: { cookie: h.get("cookie") ?? "", accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return local();
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new PageDataError(
      typeof body?.error === "string" ? body.error : `โหลดข้อมูลจาก backend ไม่สำเร็จ (HTTP ${res.status})`,
      res.status,
    );
  }
  return res.json();
});
