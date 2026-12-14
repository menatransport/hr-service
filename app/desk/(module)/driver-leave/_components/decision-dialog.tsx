"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { ModalShell } from "@/components/ui/modal-shell";
import { TextareaField, TextField } from "@/components/ui/field";
import { toastError, toastSuccess } from "@/lib/swal";

import { setStatusAction } from "../actions";

/**
 * อนุมัติ / ไม่อนุมัติ / ยกเลิกอนุมัติ — เหมือนเว็บเดิม: มีหมายเหตุ Admin (ไปต่อท้าย remark ที่ ncacdb เป็น `[ADMIN] …`)
 * · ยกเลิกอนุมัติต้องพิมพ์ “ยืนยัน” · ยกเลิกอนุมัติ = เปลี่ยนเป็น “ไม่อนุมัติ” (ncacdb ไม่มีสถานะแยก)
 */
export interface Decision {
  ids: number[];
  action: "approve" | "reject" | "revoke";
  summary: string;
  /** คำขอรออนุมัติที่เปิดจากปฏิทิน — ให้เลือกได้ทั้งอนุมัติและไม่อนุมัติ */
  allowReject?: boolean;
}

const TITLE = {
  approve: "อนุมัติคำขอลา",
  reject: "ไม่อนุมัติคำขอลา",
  revoke: "ยกเลิกการอนุมัติ",
};

export function DecisionDialog({
  decision,
  fleets,
  onClose,
  onDone,
}: {
  decision: Decision;
  /** ลูกค้าของสาขาที่เปิดอยู่ — ให้ server เช็กว่าแก้สาขานี้ได้ */
  fleets: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [remark, setRemark] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, start] = useTransition();
  const { ids, action } = decision;

  const submit = (status: "approve" | "reject") =>
    start(async () => {
      const res = await setStatusAction(ids, status, remark, fleets);
      if (!res.ok) {
        void toastError("บันทึกไม่สำเร็จ", res.error);
        return;
      }
      if (res.data.failed.length) toastError(`สำเร็จ ${res.data.done} · ไม่สำเร็จ ${res.data.failed.length}`, res.data.failed.join("\n"));
      else toastSuccess(status === "approve" ? `อนุมัติแล้ว ${res.data.done} รายการ` : `บันทึกไม่อนุมัติแล้ว ${res.data.done} รายการ`);
      onDone();
    });

  const revokeReady = typed.trim() === "ยืนยัน";

  return (
    <ModalShell
      title={ids.length > 1 ? `${TITLE[action]} ${ids.length} รายการ` : TITLE[action]}
      subtitle={decision.summary}
      onClose={onClose}
      width="480px"
      tone="plain"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <button type="button" className="btn-sec px-4 py-2 text-13" onClick={onClose} disabled={busy}>
            ปิด
          </button>
          {action === "revoke" ? (
            <button
              type="button"
              className="btn-danger inline-flex items-center gap-1.5 px-4 py-2 text-13"
              disabled={!revokeReady || busy}
              onClick={() => submit("reject")}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              ยกเลิกอนุมัติ
            </button>
          ) : (
            <>
              {action === "reject" || decision.allowReject ? (
                <button
                  type="button"
                  className="btn-danger inline-flex items-center gap-1.5 px-4 py-2 text-13"
                  disabled={busy}
                  onClick={() => submit("reject")}
                >
                  ไม่อนุมัติ
                </button>
              ) : null}
              {action === "approve" ? (
                <button
                  type="button"
                  className="btn-pri inline-flex items-center gap-1.5 px-4 py-2 text-13"
                  disabled={busy}
                  onClick={() => submit("approve")}
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                  อนุมัติ
                </button>
              ) : null}
            </>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <TextareaField id="leave-admin-remark" label="หมายเหตุ Admin" optional value={remark} onChange={setRemark} rows={3} placeholder="ระบุหมายเหตุ (ถ้ามี)" />
        {action === "revoke" ? (
          <TextField id="leave-revoke-confirm" label="พิมพ์ “ยืนยัน” เพื่อยกเลิกการอนุมัติ" value={typed} onChange={setTyped} placeholder="ยืนยัน" />
        ) : null}
      </div>
    </ModalShell>
  );
}
