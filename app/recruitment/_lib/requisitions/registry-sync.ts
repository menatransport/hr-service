import { ObjectId } from "mongodb";

import { hrCol } from "@/lib/db";
import { getApplication } from "@/app/recruitment/_lib/applications";
import { readApplicantFacts } from "@/app/recruitment/_lib/hr-documents";
import { findIssuedDriver } from "@/app/recruitment/_lib/drivers/master";
import { moveDocumentsToRegistry } from "@/app/recruitment/_lib/drivers/application-registry";
import { isHiredStatus } from "@/app/recruitment/_lib/types";
import {
  enrollDriver,
  excludeFromRegistry,
  moveRequisitionDaily,
  resignFromOnboarding,
  toIsoDate,
  todayInBangkok,
  updateDriverPlacement,
} from "@/app/recruitment/_lib/drivers/registry";
import { outcomeGroup, outcomeLabel, val, type Onboarding } from "./onboarding";
import { placementOf } from "./placement";
import { customerLabel, positionLabel, type Requisition } from "./types";

/**
 * สะพานจากหน้าติดตามพนักงานใหม่ → ทะเบียนประวัติ พจส. (19 ต.ค. 2569)
 *
 * ทะเบียนไม่ได้อ่านจาก `Boom_ETL.main_driver` แล้ว (ดู `drivers/master.ts`) คนใหม่จึงต้องเข้าทะเบียน
 * ผ่านระบบนี้เอง: **ผูกรหัส พจส. ให้คำขอเมื่อไหร่ = รับเข้าทะเบียน** (สถานะปฏิบัติงาน · ฝึกงานนับรวม
 * ตามทะเบียน Excel · ยกเว้น “รอฝึกงาน/รอรับรถ” ที่รอวันรับรถก่อน) · ผลสิ้นสุด (ลาออก/ปลด/ยกเลิกฝึกงาน …)
 * พร้อมวันที่ = บันทึกพ้นสภาพให้ (เฉพาะคนที่อยู่ในทะเบียนแล้ว — ออกก่อนเข้าทะเบียนก็ไม่ต้องเข้า)
 *
 * เรียกหลังบันทึกคำขอสำเร็จแล้วเท่านั้น และ **ล้มแล้วไม่ทำให้การบันทึกคำขอล้ม** — ผู้เรียกครอบ try เอง
 */

/**
 * รหัสที่ยังไม่มีในทะเบียน/ATMS แต่ผูกได้ — รหัสตัวเลขที่ HR ออกจากชีตรหัส พจส. แล้ว
 * แต่ ATMS ยังไม่ซิงก์เข้า `main_driver` (Bew 3 พ.ย. 2569) → รับเข้าทะเบียนด้วยข้อมูลจากคำขอ/ใบสมัคร
 */
const isPendingDriverCode = (code: string): boolean => /^\d{4,8}$/.test(code.trim());

/** รหัส พจส. ที่ผูกให้คำขอได้ — มีในทะเบียน/ATMS แล้ว หรือเป็นรหัสที่รอ ATMS (`isPendingDriverCode`) */
export async function isIssuedDriverCode(code: string): Promise<boolean> {
  return isPendingDriverCode(code) || Boolean(await findIssuedDriver(code));
}

export async function syncRegistryFromRequisition(
  r: Requisition & { onboarding?: Onboarding },
  by: string,
): Promise<void> {
  const drivercode = r.drivercode.trim();
  if (!drivercode) return;

  /* บันทึกรายวันที่ RC กรอกไว้ก่อนมีรหัส (`rq:<id>`) → ย้ายไปรหัสจริง · ล้มไม่ขวางการเข้าทะเบียน */
  await moveRequisitionDaily(r.id, drivercode).catch((err) =>
    console.warn("[registry-sync] ย้ายบันทึกรายวันไปรหัส พจส. ไม่สำเร็จ —", err),
  );

  const outcome = val(r.onboarding, "rc", "outcome") || r.outcome;
  const group = outcomeGroup(outcome);
  if (group === "withdrawn" || group === "lost") {
    const exitOn = val(r.onboarding, "rc", "exitOn");
    /* ฝึกงาน 1-2 วัน = ไม่เก็บในทะเบียนประวัติ (Bew 21 พ.ย. 2569) — ซ่อนจากทะเบียน ไม่ลบแถว */
    if (exitOn && outcome === "trial_exit")
      await excludeFromRegistry(
        drivercode,
        { dateISO: exitOn, note: `ฝึก 1-2 วันออก · ${r.code}` },
        by,
      );
    else if (exitOn)
      await resignFromOnboarding(
        drivercode,
        { dateISO: exitOn, label: outcomeLabel(outcome), note: `ผลสิ้นสุดจากหน้าติดตามพนักงานใหม่ · ${r.code}` },
        by,
      );
    return;
  }

  /* รอฝึกงาน/รอรับรถ ยังไม่เข้าทะเบียนจนกว่าจะบันทึกวันรับรถ — กติกาเดียวกับตัวนำเข้า Excel (Bew 19 ต.ค. 2569)
     · ผูกใบสมัครไว้ = ดูสถานะใบสมัครแทนผลจากไฟล์: เป็น “ฝึกงาน” เมื่อไหร่ = เข้าทะเบียนทันที (Bew 3 พ.ย. 2569) */
  const application = r.match?.applicationId ? await getApplication(r.match.applicationId) : null;
  const handedOver = Boolean(val(r.onboarding, "handover", "handoverOn"));
  if (!handedOver) {
    if (application ? !isHiredStatus(application.status) : outcome === "waiting_training" || outcome === "waiting_handover")
      return;
  }

  /* รหัสที่ ATMS ยังไม่ซิงก์ — รับเข้าทะเบียนด้วยข้อมูลจากคำขอ/ใบสมัครอย่างเดียว */
  const issued =
    (await findIssuedDriver(drivercode)) ??
    (isPendingDriverCode(drivercode)
      ? {
          drivercode,
          driverName: "",
          phone: "",
          ownerType: "",
          branch: "",
          vehicleCode: "",
          startDate: "",
          licenseExpiryDate: "",
          inRegistry: false,
        }
      : null);
  if (!issued) return;
  if (issued.inRegistry) {
    await followMovedRequisition(r, by);
    if (application) await moveDocuments(application.id, by);
    return;
  }

  /* เลขบัตร/ใบขับขี่/บัญชี/ผู้ติดต่อฉุกเฉินไม่มีใน ATMS — เอาจากใบสมัครที่ผูกไว้
     (ช่องเอกสารที่ฝ่ายบุคคลกรอก/ตรวจจากรูป + คำตอบในใบสมัคร) */
  const doc = application?.documents;
  const facts = application ? readApplicantFacts(application) : null;
  const digits = (v: string | undefined) => (v ?? "").replace(/[^0-9]/g, "");

  await enrollDriver(
    {
      drivercode,
      driverName: r.match?.fullName || r.hireName || issued.driverName,
      phone: issued.phone || digits(application?.phone),
      ownerType: issued.ownerType || "1",
      /* หน้าติดตามพนักงานใหม่เป็นของลาดกระบัง (`DRIVER_SITES`) — ATMS ระบุสาขามาก็ใช้ของ ATMS */
      branch: issued.branch || "2",
      vehicleCode: r.vehicle?.code || issued.vehicleCode,
      startDate:
        toIsoDate(val(r.onboarding, "rc", "trainingStartOn")) ||
        toIsoDate(r.filledOn) ||
        toIsoDate(issued.startDate) ||
        todayInBangkok(),
      licenseExpiryDate: toIsoDate(issued.licenseExpiryDate) || toIsoDate(doc?.licenseExpiry),
      licenseNo: doc?.licenseNo.trim() ?? "",
      licenseType: doc?.licenseType.trim() ?? "",
      nationalId: digits(doc?.nationalId),
      idCardExpiryDate: toIsoDate(doc?.idCardExpiry),
      emergencyContactName: facts?.emergencyName.trim() ?? "",
      emergencyContactRelation: facts?.emergencyRelation.trim() ?? "",
      emergencyContactPhone: digits(facts?.emergencyPhone),
      bankAccountNo: digits(doc?.bankAccountNo),
      customer: customerLabel(r),
      plant: r.plant,
      position: positionLabel(r),
      requisitionId: r.id,
      requisitionCode: r.code,
    },
    by,
  );
  if (application) await moveDocuments(application.id, by);
}

/**
 * คนที่อยู่ในทะเบียนแล้วถูกย้ายมา JR ใบนี้ → ลูกค้า/แพล้นท์/ตำแหน่งในทะเบียนตามมาด้วย (25 ธ.ค. 2569)
 *
 * `registry.requisitionId` = ใบที่ทะเบียนตามอยู่ · ใบนั้นยังผูกคนกับรหัสนี้อยู่ = ไม่ใช่การย้าย
 * (ปลดการผูกไม่ล้างรหัสของใบเดิม — คนใหม่ที่มารับใบนั้นต้องไม่ดึงทะเบียนของคนเก่ากลับไป)
 */
async function followMovedRequisition(r: Requisition, by: string): Promise<void> {
  if (!r.match) return;
  const drivercode = r.drivercode.trim();
  const driver = await (await hrCol<{ drivercode: string; registry?: { requisitionId?: unknown } }>("drivers")).findOne(
    { drivercode },
    { projection: { "registry.requisitionId": 1 } },
  );
  const previousId = driver?.registry?.requisitionId;
  if (typeof previousId !== "string" || previousId === r.id || !ObjectId.isValid(previousId)) return;

  const previous = await (await hrCol<Requisition>("requisitions")).findOne(
    { _id: new ObjectId(previousId) },
    { projection: { customer: 1, customerOther: 1, plant: 1, position: 1, positionOther: 1, drivercode: 1, match: 1, status: 1 } },
  );
  if (!previous) return;
  if (previous.match && previous.status !== "cancelled" && previous.drivercode === drivercode) return;

  await updateDriverPlacement(drivercode, placementOf(previous), placementOf(r), { id: r.id, code: r.code }, by);
}

/**
 * ได้รหัส พจส. แล้ว = บัตร/ใบขับขี่/บัญชีย้ายไปอยู่ทะเบียนที่เดียว (`drivers/document-sync.ts`)
 * · ย้ายไม่สำเร็จไม่ล้มการรับเข้าทะเบียน — ใบสมัครยังถือค่าไว้ และย้ายเองตอนบันทึกครั้งถัดไป
 */
async function moveDocuments(applicationId: string, by: string) {
  await moveDocumentsToRegistry(applicationId, by).catch((err) =>
    console.warn("[registry-sync] ย้ายข้อมูลเอกสารไปทะเบียนไม่สำเร็จ —", err),
  );
}
