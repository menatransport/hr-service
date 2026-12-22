import { EditOnly } from "@/components/auth/menu-access-provider";
import { CaseTable } from "@/components/desk/case-table";
import { MasterButton } from "@/components/desk/master-modal";
import { NewCaseButton } from "@/components/desk/new-case-modal";
import { PageHead } from "@/components/desk/page-head";
import { DataError } from "@/components/ui/data-error";
import { dataErrorMessage } from "@/lib/cases";
import { loadPageData } from "@/lib/page-data/fetch";

/**
 * คิวเคสทั้งหมด — ใช้ทั้งที่ `/desk` และเป็นฉากหลังของ `/desk/cases/[id]`
 * เพื่อให้เปิดเคสแล้วรู้สึกเหมือน modal ลอยขึ้นมาบนตาราง ทั้งตอนคลิกจากตาราง
 * และตอนเปิด URL ตรง ๆ
 *
 * ดึงข้อมูลเองผ่าน `getCases()` ซึ่ง `cache()` ไว้ — เรียกซ้ำในหน้าเดียวกัน
 * (ตาราง + modal + กระดิ่งแจ้งเตือน) ยิง NCAC จริงแค่ครั้งเดียว
 */
export async function CaseListView({
  manage,
}: {
  /** เปิดกล่องจัดการ master ชนิดนี้ไว้ตั้งแต่แรก (มาจาก `?manage=` ของหน้าคิว) */
  manage?: "type" | "cause";
} = {}) {
  let cases;
  try {
    ({ cases } = await loadPageData("cases"));
  } catch (err) {
    return (
      <div className="flex flex-col gap-5 animate-rise">
        <PageHead
          title="แจ้งข้อร้องเรียน"
          subtitle="ทุกเรื่องร้องเรียนที่ พจส. แจ้งเข้ามา"
          actions={
            <>
              <EditOnly><MasterButton kind="type" autoOpen={manage === "type"} /></EditOnly>
              <EditOnly><MasterButton kind="cause" autoOpen={manage === "cause"} /></EditOnly>
              <EditOnly><NewCaseButton /></EditOnly>
            </>
          }
        />
        <DataError message={dataErrorMessage(err)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 animate-rise">
      <PageHead
        title="แจ้งข้อร้องเรียน"
        subtitle="คลิกที่แถวเพื่อเปิดรายละเอียดและดำเนินการ"
        actions={
          <>
            <EditOnly><MasterButton kind="type" autoOpen={manage === "type"} /></EditOnly>
            <EditOnly><MasterButton kind="cause" autoOpen={manage === "cause"} /></EditOnly>
            <EditOnly><NewCaseButton /></EditOnly>
          </>
        }
      />
      <CaseTable cases={cases} />
    </div>
  );
}
