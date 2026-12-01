import type { Metadata } from "next";
import { Link2Off } from "lucide-react";

import { EvalPortal } from "@/app/recruitment/_components/eval-portal";
import { PublicShell } from "@/app/recruitment/_components/public-shell";
import { loadEvalPortal } from "@/app/recruitment/_lib/trainee-eval-store";
import type { EvalPortalData } from "@/app/recruitment/_lib/trainee-eval";

/**
 * แบบประเมินฝึกงานรายวันของคนขับ — เปิดจากลิงก์ที่ RC ส่งทาง LINE **ไม่ต้องเข้าสู่ระบบ**
 * (`proxy.ts` กันเฉพาะ `/recruitment/admin`) · กติกาของลิงก์อยู่ที่ `trainee-eval.ts`
 *
 * อ่านฝั่งเซิร์ฟเวอร์แล้วส่งลงไปทีเดียว (ท่าเดียวกับ `/recruitment/sign/{token}`) — ลิงก์ไม่ถูกต้อง/ถูกยกเลิก/
 * คนนั้นพ้นขั้นฝึกงานแล้ว ขึ้นข้อความเดียวกันหมด ไม่บอกว่าเป็นกรณีไหน
 */

export const metadata: Metadata = {
  title: "ประเมินการฝึกงาน",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function EvalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let data: EvalPortalData | null = null;
  let failed = false;
  try {
    data = await loadEvalPortal(token);
  } catch (err) {
    console.error("[eval] โหลดแบบประเมินไม่สำเร็จ —", err);
    failed = true;
  }

  if (!data) {
    return (
      <PublicShell>
        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 px-5 py-16 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-base-200 text-mut">
            <Link2Off size={22} strokeWidth={1.8} aria-hidden />
          </span>
          <h1 className="text-18 font-semibold">{failed ? "เปิดแบบประเมินไม่สำเร็จ" : "ลิงก์นี้ใช้ไม่ได้แล้ว"}</h1>
          <p className="text-13-5 text-mut">
            {failed
              ? "ระบบขัดข้องชั่วคราว กรุณาลองเปิดลิงก์อีกครั้งในอีกสักครู่"
              : "จบการฝึกงานแล้ว ถูกยกเลิก หรือลิงก์ไม่ถูกต้อง — ติดต่อเจ้าหน้าที่ฝ่ายบุคคลหากยังต้องส่ง"}
          </p>
        </div>
      </PublicShell>
    );
  }

  return <EvalPortal data={data} />;
}
