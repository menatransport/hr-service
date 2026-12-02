import type { NextRequest } from "next/server";

import { PeriodError, readPeriod } from "@/app/api/_lib/period";
import { badRequest, fail, ok, unauthorized } from "@/app/api/_lib/respond";
import { readSessionUser } from "@/lib/auth/session";
import {
  addDriverManually,
  DriverRegistryError,
  getDriversForApi,
  type ManualDriverInput,
} from "@/app/recruitment/_lib/drivers/registry";
import { toDriverListItemDto } from "@/app/recruitment/_lib/drivers/api";
import { primaryRequisition } from "@/app/recruitment/_lib/drivers/types";
import {
  getDriversOnboarding,
  getDriversRequisitionHistory,
} from "@/app/recruitment/_lib/requisitions/onboarding-store";
import { registryWriteDenied } from "@/app/api/drivers/_lib/guard";

/**
 * `GET /api/drivers?year=&month=` — ทะเบียน พจส. ทั้งหมด (เรียงตามรหัส) · กรองตามวันเริ่มงานได้
 *
 * `?year=2026` ทั้งปี · `?year=2569&month=10` หรือ `?month=2026-10` รายเดือน (ดู `readPeriod()`)
 * แต่ละแถวรูปเดียวกับ `GET /api/drivers/{drivercode}` ไม่มี `documents` · พ้นสภาพแล้วข้อมูลส่วนบุคคลเป็น `null`
 * · `mainStatus` + `recruitment` (วันแจ้งสรรหา/เริ่มฝึก/รับรถ) จากคำขอสรรหาที่ผูกรหัส (`getDriversOnboarding()`)
 * · ไม่มีใบที่ใช้งานอยู่ → `recruitment` = ใบล่าสุดที่เคยใช้ รวมใบยกเลิก (`getDriversRequisitionHistory()`)
 *
 * **บังคับล็อกอินเอง** — `proxy.ts` ปล่อย `GET` ผ่าน และเส้นนี้มีข้อมูลส่วนบุคคลทั้งทะเบียน
 */
export async function GET(request: NextRequest) {
  try {
    if (!(await readSessionUser())) {
      return unauthorized("หมดเวลาการเข้าสู่ระบบ — กรุณาเข้าสู่ระบบใหม่อีกครั้ง");
    }

    const period = readPeriod(request.nextUrl.searchParams);
    const rows = await getDriversForApi(period);
    /* สถานะฝึกงาน + วันแจ้งสรรหา/เริ่มฝึก/รับรถ — อ่านไม่ได้ไม่ล้มทั้งเส้น (`recruitment` เป็น `null`) */
    const codes = rows.map((d) => d.drivercode);
    const [onboarding, history] = await Promise.all([
      getDriversOnboarding(codes).catch(() => new Map()),
      getDriversRequisitionHistory(codes).catch(() => new Map()),
    ]);

    const res = ok(
      rows.map((d) =>
        toDriverListItemDto(
          d,
          onboarding.get(d.drivercode) ?? null,
          primaryRequisition(history.get(d.drivercode) ?? []),
        ),
      ),
    );
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    if (err instanceof PeriodError) return badRequest(err.message);
    return fail(err);
  }
}

/**
 * `POST /api/drivers` — เพิ่ม พจส./พจร. เข้าทะเบียน (ปุ่ม “เพิ่มพนักงาน” บนหน้าทะเบียน)
 *
 * ```
 * { "ownerType": "1", "drivercode": "690800", "driverName": "สมชาย ใจดี", "branch": "2", "startDate": "2026-11-03", "phone": "0812345678", "note": "ย้ายมาจากสาขาบางปะกง" }
 * ```
 *
 * ช่องและกติกาอยู่ที่ `addDriverManually()` · เอกสารอัปโหลดทีหลังบนหน้าประวัติ · ตอบ `{ drivercode, copied }`
 * · `copyFrom` = รหัสเดิมที่คัดลอกข้อมูล/เอกสารมา (ย้ายประเภท) — `copied` = จำนวนไฟล์ที่คัดได้/พลาด, ไม่ส่ง = `null`
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const user = await readSessionUser();
    if (!user) return unauthorized("หมดเวลาการเข้าสู่ระบบ — กรุณาเข้าสู่ระบบใหม่อีกครั้ง");
    const denied = await registryWriteDenied();
    if (denied) return denied;


    const body = (await request.json().catch(() => null)) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) return badRequest("อ่านข้อมูลที่ส่งมาไม่ได้");

    return ok(await addDriverManually(body as ManualDriverInput, user.name || user.employeeId));
  } catch (err) {
    if (err instanceof DriverRegistryError) return badRequest(err.message);
    return fail(err);
  }
}
