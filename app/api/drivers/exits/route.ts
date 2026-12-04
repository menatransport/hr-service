import type { NextRequest } from "next/server";

import { PeriodError, readPeriod } from "@/app/api/_lib/period";
import { badRequest, fail, ok, unauthorized } from "@/app/api/_lib/respond";
import { readSessionUser } from "@/lib/auth/session";
import { getExitedDriversForApi } from "@/app/recruitment/_lib/drivers/registry";
import { toDriverExitDto } from "@/app/recruitment/_lib/drivers/api";
import { primaryRequisition } from "@/app/recruitment/_lib/drivers/types";
import { getDriversRequisitionHistory } from "@/app/recruitment/_lib/requisitions/onboarding-store";

/**
 * `GET /api/drivers/exits?year=&month=&kind=&reasonCode=` — พจส. ที่พ้นสภาพในทะเบียนประวัติ แบบแถวแบน (`DriverExitDto`)
 * มีคอลัมน์ `reasonCode` แยก (Bew 4 ธ.ค. 2569) · เรียงวันพ้นสภาพใหม่→เก่า
 *
 * - `year` / `month` กรองตาม **วันพ้นสภาพ** (ไม่ใช่วันเริ่มงานแบบ `GET /api/drivers`) — ดู `readPeriod()`
 * - `kind` = `resign` · `transfer` · `pjs` คั่นจุลภาคได้ · ไม่ส่ง = ทุกแบบ
 * - `reasonCode` คั่นจุลภาคได้ ไม่สนตัวพิมพ์ เช่น `P4,N1`
 *
 * ไม่มีข้อมูลส่วนบุคคล · `/api/drivers/resigned` เดิมเป็นรูปภายในของตารางหน้าทะเบียน ไม่ใช่สัญญาสำหรับระบบอื่น
 * · **บังคับล็อกอินเอง** — `proxy.ts` ปล่อย `GET` ผ่าน
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EXIT_KINDS = new Set(["resign", "transfer", "pjs"]);

const list = (raw: string | null) =>
  (raw ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

export async function GET(request: NextRequest) {
  try {
    if (!(await readSessionUser())) {
      return unauthorized("หมดเวลาการเข้าสู่ระบบ — กรุณาเข้าสู่ระบบใหม่อีกครั้ง");
    }

    const params = request.nextUrl.searchParams;
    const period = readPeriod(params);
    const kinds = list(params.get("kind"));
    const badKind = kinds.find((k) => !EXIT_KINDS.has(k));
    if (badKind) return badRequest(`kind ต้องเป็น resign · transfer · pjs (ได้ "${badKind}")`);
    const codes = new Set(list(params.get("reasonCode")).map((c) => c.toUpperCase()));

    const rows = (await getExitedDriversForApi(period)).filter(
      (d) =>
        (!kinds.length || kinds.includes(d.resignation.kind)) &&
        (!codes.size || codes.has(d.resignation.reasonCode.toUpperCase())),
    );
    /* JR ล่าสุด — อ่านไม่ได้ไม่ล้มทั้งเส้น (`jr` เป็น `null`) */
    const history = await getDriversRequisitionHistory(rows.map((d) => d.drivercode)).catch(() => new Map());

    const res = ok(rows.map((d) => toDriverExitDto(d, primaryRequisition(history.get(d.drivercode) ?? []))));
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    if (err instanceof PeriodError) return badRequest(err.message);
    return fail(err);
  }
}
