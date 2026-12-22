import "server-only";

import { listDepartments } from "../ncac/client";

/**
 * แผนก → ฝ่าย จาก NCAC — อ่านซ้ำทุกหน้าที่มีเมนู จึงพักไว้ 5 นาที (โครงสร้างองค์กรเปลี่ยนไม่บ่อย)
 * ใช้ร่วมกันระหว่างสิทธิ์เดิม (`lib/menu-permissions.ts`) และ v2 (`lib/access/store.ts`)
 */
const DEPT_TTL_MS = 5 * 60_000;
let deptCache: { at: number; map: Map<number, number | null> } | undefined;

export async function divisionOfDepartment(): Promise<Map<number, number | null>> {
  if (deptCache && Date.now() - deptCache.at < DEPT_TTL_MS) return deptCache.map;
  try {
    const rows = await listDepartments();
    const map = new Map(rows.map((d) => [d.department_id, d.division_id ?? null]));
    deptCache = { at: Date.now(), map };
    return map;
  } catch (err) {
    // NCAC ล่มชั่วคราว — ใช้ของเก่าไปก่อนดีกว่าตัดสิทธิ์ตามฝ่ายทิ้งทั้งระบบ
    if (deptCache) return deptCache.map;
    throw err;
  }
}
