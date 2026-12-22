"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Lock, Mail, X } from "lucide-react";

import { useCanEdit } from "@/components/auth/menu-access-provider";
import { useDeskIdentity } from "@/components/auth/identity-provider";
import { ApprovalPanel } from "@/components/desk/approval-panel";
import { NotifyModal } from "@/components/desk/notify-modal";
import { AttachmentGallery } from "@/components/ui/attachment-gallery";
import { Avatar } from "@/components/ui/avatar";
import { CaseStepper } from "@/components/ui/case-stepper";
import {
  NumberField,
  SelectField,
  TextareaField,
  isDropdownOpen,
  type SelectGroupOption,
  type SelectOption,
} from "@/components/ui/field";
import {
  buildTimeline,
  canEditSection,
  departmentLabel,
  formatDateTime,
  isPendingFor,
  needsRootCauseDetail,
  statusMeta,
} from "@/lib/case-flow";
import { reasonGroup } from "@/lib/data";
import { requestJson } from "@/lib/http";
import { escapeHtml, runAction, type ConfirmOptions } from "@/lib/swal";
import type { Approver, HrCase, MasterItem, ReasonGroupCode } from "@/lib/types";

/* ---------------------------------------------------------------- draft */

/**
 * ไม่มีช่อง “ปัญหาที่พบ” (`problem` ของ NCAC) โดยตั้งใจ — เจ้าของงานยืนยันว่าคำตอบ
 * ของหัวข้อนั้นถูกเก็บอยู่ใน “ประเภทเรื่อง” แล้ว จึงไม่ต้องให้ PIC กรอกซ้ำ
 */
interface Draft {
  /** id ของประเภทเรื่องใน `complaint_master` — `""` = ยังไม่เลือก (ค่าของ `Select`) */
  complaintTypeId: string;
  rootCause: string;
  /** รายละเอียดของสาเหตุ “อื่นๆ” — ว่างเสมอเมื่อสาเหตุหลักไม่ใช่ “อื่นๆ” */
  complaintDetails: string;
  solution: string;
  result: string;
  damageCost: number | null;
  approverL1: string;
  approverL2: string;
}

/**
 * “ประเภทเรื่อง” ผูกกับหน่วยงานผู้รับผิดชอบ — พอเคสถูกย้ายหน่วยงานจากในตาราง
 * ค่าที่เลือกไว้เดิมมักไม่มีอยู่ในรายการของหน่วยงานใหม่
 *
 * ถ้าปล่อยไว้ dropdown จะหาป้ายของค่านั้นไม่เจอ กลายเป็นช่องว่างเปล่าทั้งที่ NCAC
 * ยังเก็บค่าเดิมอยู่ — หน้าจอโกหก จึงตัดทิ้งตั้งแต่ตอนสร้าง draft แล้วให้ PIC เลือกใหม่
 * (ค่าใน NCAC จะถูกล้างจริงตอนกดบันทึกครั้งถัดไป)
 *
 * เทียบกับ **รายการที่เลือกได้จริงตอนนี้** ไม่ใช่กับ `hrCase.departmentId` เฉย ๆ —
 * ประเภทที่ถูกปิดใช้งานไปแล้วก็ต้องให้เลือกใหม่เหมือนกัน
 */
const typeFitsDepartment = (c: HrCase, options: MasterItem[]) =>
  c.complaintTypeId === null ||
  options.some((t) => t.id === String(c.complaintTypeId));

const draftOf = (c: HrCase, options: MasterItem[]): Draft => ({
  complaintTypeId: typeFitsDepartment(c, options)
    ? (c.complaintTypeId?.toString() ?? "")
    : "",
  rootCause: c.rootCause ?? "",
  // สาเหตุหลักไม่ใช่ “อื่นๆ” แล้ว = รายละเอียดที่ค้างอยู่ใน NCAC ไม่มีความหมายอีก
  // (ค่าจะถูกล้างจริงตอนกดบันทึกครั้งถัดไป เพราะ `nullable("")` = `null`)
  complaintDetails: needsRootCauseDetail(c.rootCause)
    ? (c.complaintDetails ?? "")
    : "",
  solution: c.solution ?? "",
  result: c.result ?? "",
  damageCost: c.damageCost,
  approverL1: c.reviews.find((r) => r.level === 1)?.reviewerId ?? "",
  approverL2: c.reviews.find((r) => r.level === 2)?.reviewerId ?? "",
});

const DRAFT_KEYS: (keyof Draft)[] = [
  "complaintTypeId",
  "rootCause",
  "complaintDetails",
  "solution",
  "result",
  "damageCost",
  "approverL1",
  "approverL2",
];

/** ป้ายของแต่ละช่อง — ใช้บอกในกล่องยืนยันว่ากำลังจะบันทึกอะไรบ้าง */
const FIELD_LABEL: Record<keyof Draft, string> = {
  complaintTypeId: "ประเภทเรื่อง",
  rootCause: "สาเหตุหลัก",
  complaintDetails: "รายละเอียดสาเหตุอื่นๆ",
  solution: "แนวทางแก้ไข",
  result: "ผลการดำเนินการ",
  damageCost: "ความเสียหาย",
  approverL1: "ผู้อนุมัติระดับ 1",
  approverL2: "ผู้อนุมัติระดับ 2",
};

/** ช่องที่ส่งเป็น `null` ได้เมื่อผู้ใช้ล้างค่า — ฝั่ง API รับ null แปลว่า “ลบค่า” */
const nullable = (v: string) => (v.trim() ? v.trim() : null);

/**
 * สาเหตุจาก `master_complainte` → ดรอปดาวน์ที่จัดกลุ่มไว้แล้ว
 *
 * **ค่าใน `Select` คือ “ข้อความสาเหตุ” ไม่ใช่ id** เพราะ `root_cause` ของ NCAC
 * เป็นคอลัมน์ข้อความมาแต่ไหนแต่ไร — ค่าที่คำร้องเก่าเก็บไว้จึงยังหาป้ายเจอตามเดิม
 *
 * กลุ่มที่ไม่มีสาเหตุเหลือเลย (ปิดใช้งานหมด) จะไม่ถูกสร้างหัวข้อว่าง ๆ ทิ้งไว้
 *
 * `saved` = สาเหตุที่คำร้องนี้เก็บไว้แล้ว — ถ้าถูกปิดใช้งานหรือเปลี่ยนชื่อไปแล้ว
 * มันจะไม่อยู่ในรายการอีก แล้ว `Select` จะขึ้น placeholder เหมือนยังไม่เคยเลือก
 * ทั้งที่ค่ายังอยู่จริง (หน้าจอโกหก) — จึงใส่กลับเข้าไปเป็นกลุ่มของตัวเอง
 */
function toRootCauseGroups(causes: MasterItem[], saved: string): SelectGroupOption[] {
  const byGroup = new Map<string, MasterItem[]>();
  for (const c of causes) {
    const list = byGroup.get(c.group);
    if (list) list.push(c);
    else byGroup.set(c.group, [c]);
  }

  const groups = [...byGroup].map(([code, items]) => {
    const g = reasonGroup(code as ReasonGroupCode);
    return {
      label: `${g.label} (${g.code})`,
      options: items.map((i) => ({ value: i.name, label: i.name })),
    };
  });

  if (saved && !causes.some((c) => c.name === saved)) {
    groups.unshift({
      label: "สาเหตุเดิมของคำร้องนี้",
      options: [{ value: saved, label: saved }],
    });
  }
  return groups;
}

/* ---------------------------------------------------------------- modal */

export function CaseModal({
  hrCase,
  approvers,
  complaintTypes,
  rootCauses,
}: {
  hrCase: HrCase;
  /** ผู้มีสิทธิ์อนุมัติจาก NCAC `/users` (ระดับ ≥ 4) — server ดึงมาให้แล้ว */
  approvers: Approver[];
  /**
   * ประเภทเรื่องที่เลือกได้ **ของหน่วยงานที่ถือคำร้องนี้เท่านั้น** — server กรอง
   * มาให้แล้ว (`activeComplaintTypesFor`) เคสที่ยังไม่มอบหมายจะได้ `[]`
   */
  complaintTypes: MasterItem[];
  /**
   * สาเหตุหลักที่ยังเปิดใช้งาน — มาจาก `master_complainte` แก้ได้จากปุ่ม “สาเหตุ”
   * บนหน้าคิวคำร้อง (เดิมเป็นรายการตายตัวใน `lib/data.ts`)
   */
  rootCauses: MasterItem[];
}) {
  const router = useRouter();
  const me = useDeskIdentity();
  const dialog = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  const [saved, setSaved] = useState<Draft>(() => draftOf(hrCase, complaintTypes));
  const [draft, setDraft] = useState<Draft>(() => draftOf(hrCase, complaintTypes));
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<"approve" | "reject" | null>(
    null,
  );
  const [remark, setRemark] = useState("");
  /** กล่องส่งอีเมลแจ้งหน่วยงาน — ลอยทับโมดัลนี้อีกชั้น */
  const [notifyOpen, setNotifyOpen] = useState(false);

  const close = useCallback(() => router.push("/desk/cases"), [router]);

  /**
   * กล่องส่งอีเมลลอยทับอยู่ไหม — ตัวฟัง Esc ข้างล่างต้องรู้ แต่ **ห้ามเป็น dependency
   * ของ effect นั้น**: effect เดียวกันยิง `dialog.current.focus()` ด้วย ถ้า mount ใหม่
   * ตอนกล่องอีเมลเปิด โฟกัสจะถูกดึงกลับมาที่กล่องเคสทันทีที่กล่องอีเมลเพิ่งขึ้น
   */
  const notifyOpenRef = useRef(false);
  useEffect(() => {
    notifyOpenRef.current = notifyOpen;
  }, [notifyOpen]);

  // Esc ปิด · ล็อกไม่ให้หน้าหลังเลื่อน · โฟกัสเข้ามาในกล่อง
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // dropdown เปิดอยู่ → Esc ครั้งนี้เป็นของ dropdown เท่านั้น (Radix ไม่ได้
      // หยุด event ให้ ถ้าไม่กันตรงนี้ modal จะปิดตามไปด้วยในการกดครั้งเดียว)
      if (isDropdownOpen()) return;
      /* กล่องส่งอีเมลก็เหมือนกัน — ตัวฟังของทั้งสองกล่องอยู่บน `document` และทำงาน
         ทั้งคู่ในการกดครั้งเดียว ปล่อยไว้ Esc ในกล่องอีเมลจะเด้งออกจากหน้าเคสไปเลย */
      if (notifyOpenRef.current) return;
      close();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // preventScroll กันเบราว์เซอร์เลื่อนเนื้อใน modal ลงตอนโฟกัส
    dialog.current?.focus({ preventScroll: true });
    if (body.current) body.current.scrollTop = 0;
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [close]);

  /**
   * เมื่อเซิร์ฟเวอร์ส่งเคสเวอร์ชันใหม่มา (หลัง `router.refresh()`)
   * ให้ฟอร์มยึดค่าจากเซิร์ฟเวอร์เป็นหลัก — กันไม่ให้หน้าจอค้างค่าที่บันทึกไปแล้ว
   *
   * ปรับ state ระหว่าง render ไม่ใช่ใน effect — React จะ render ใหม่ทันทีก่อนวาดจอ
   * จึงไม่มีเฟรมที่โชว์ค่าเก่า (ดู “adjusting state when a prop changes”)
   */
  const version = `${hrCase.trackingNo}|${hrCase.updatedAt}`;
  const [syncedTo, setSyncedTo] = useState(version);
  if (syncedTo !== version) {
    const fresh = draftOf(hrCase, complaintTypes);
    setSyncedTo(version);
    setSaved(fresh);
    setDraft(fresh);
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  /**
   * เปลี่ยนสาเหตุหลักออกจาก “อื่นๆ” ต้องล้างรายละเอียดไปพร้อมกันในการเปลี่ยนครั้งเดียว
   *
   * ถ้าปล่อยค้างไว้ ข้อความที่อธิบายสาเหตุเก่าจะยังถูกส่งไปเก็บใน `complaint_details`
   * โดยไม่มีอะไรบนจอบอกว่ามันยังอยู่ — แพตเทิร์นเดียวกับ “ประเภทเรื่อง” ที่ถูกล้าง
   * เมื่อเคสย้ายหน่วยงาน
   */
  const setRootCause = (value: string) =>
    setDraft((d) => ({
      ...d,
      rootCause: value,
      complaintDetails: needsRootCauseDetail(value) ? d.complaintDetails : "",
    }));

  const changed = useMemo(
    () => DRAFT_KEYS.filter((k) => draft[k] !== saved[k]),
    [draft, saved],
  );
  const dirty = changed.length > 0;

  /**
   * เลือก “อื่นๆ” ค้างไว้โดยไม่เขียนรายละเอียด = บันทึกไม่ได้ทั้งฟอร์ม
   *
   * กันทั้งใบไม่ใช่เฉพาะช่องนั้น เพราะปุ่มบันทึกมีปุ่มเดียวและส่งทุกช่องไปพร้อมกัน —
   * ปล่อยให้บันทึกช่องอื่นผ่านไปก่อนจะได้เคสที่ root cause เป็น “อื่นๆ” ลอย ๆ
   * (ฝั่ง route ตรวจซ้ำอีกชั้น — ดู `PATCH /api/cases/[trackingNo]`)
   */
  const detailMissing =
    needsRootCauseDetail(draft.rootCause) && !draft.complaintDetails.trim();

  const canEdit = useCanEdit();
  const canApprove = canEdit && isPendingFor(hrCase, me.employeeId);
  const canClose = canEdit && hrCase.status === "ready_to_close";

  /**
   * เคสที่ยังไม่มีหน่วยงานผู้รับผิดชอบทำให้ทั้งบล็อก 2 ถูกล็อก (กฎอยู่ใน
   * `canEditSection`) — แยกตัวแปรไว้เพราะข้อความที่ต้องบอกผู้ใช้คนละเรื่องกับ
   * การล็อกเพราะสถานะ
   */
  const unassigned = !hrCase.departmentId;
  const locked = !canEdit || !canEditSection(
    "actionPlan",
    hrCase.status,
    me.departmentId,
    hrCase.departmentId,
    me.employeeId
  );

  const typeOptions: SelectOption[] = complaintTypes.map((t) => ({
    value: t.id,
    label: t.name,
  }));

  const savedCause = hrCase.rootCause ?? "";
  const rootCauseGroups = useMemo(
    () => toRootCauseGroups(rootCauses, savedCause),
    [rootCauses, savedCause],
  );

  /** ค่าเดิมที่ไม่อยู่ในรายการแล้ว — ต้องบอกว่าทำไมมันโผล่มาเป็นกลุ่มแยก */
  const staleCause = Boolean(savedCause) && !rootCauses.some((c) => c.name === savedCause);

  /** ค่าที่ `draftOf` ตัดทิ้งไปเพราะหน่วยงานเปลี่ยน — ต้องบอกให้ PIC รู้ว่าทำไมช่องว่าง */
  const staleType =
    hrCase.complaintTypeId !== null && !typeFitsDepartment(hrCase, complaintTypes);

  /** ชื่อ + ระดับตำแหน่งภาษาอังกฤษเท่านั้น (`สมชาย ใจดี · Manager`) — ชื่อตำแหน่งเต็ม
      ยาวและซ้ำกันจนไล่ด้วยตาไม่ไหว ระดับบอกอำนาจอนุมัติได้ตรงกว่า */
  const approverOptions: SelectOption[] = approvers.map((a) => ({
    value: a.employeeId,
    label: `${a.name} · ${a.levelLabel}`,
  }));

  /**
   * ตัวกลางของทุกคำสั่งที่ยิงจริง — ถาม → ยิง → บอกผล → รีเฟรช ที่เดียว
   *
   * ตัวถาม/ตัวบอกผลทั้งหมดอยู่ใน `lib/swal.ts` แล้ว ที่นี่เหลือแค่ `busy`
   * ซึ่งฟุตเตอร์ยังต้องใช้ล็อกฟอร์มระหว่างรอ
   *
   * `busy` ถูกยกขึ้นเฉพาะ **ช่วงที่ยิงจริง** ไม่ใช่ตั้งแต่ตอนเปิดกล่องถาม —
   * ไม่งั้นฟุตเตอร์จะขึ้น “กำลังบันทึก…” ทั้งที่ผู้ใช้ยังไม่ได้กดยืนยันเลย
   */
  async function run(
    request: () => Promise<unknown>,
    opts: { confirm: ConfirmOptions; pending: string; success: string },
    after?: () => void,
  ) {
    const out = await runAction({
      ...opts,
      run: async () => {
        setBusy(true);
        try {
          return await request();
        } finally {
          setBusy(false);
        }
      },
    });
    if (out.status !== "done") return;
    after?.();
    router.refresh();
  }

  const endpoint = `/api/cases/${encodeURIComponent(hrCase.trackingNo)}`;

  function save() {
    const payload: Record<string, unknown> = {};
    /* ประเภทเรื่องส่งเป็น **id ตัวเลข** ไปลง `problem` ของ NCAC — ไม่ใช่ชื่อ
       (`""` = ผู้ใช้กดล้าง → `null` = ล้างประเภททิ้ง) */
    if (changed.includes("complaintTypeId")) {
      payload.complaintTypeId = draft.complaintTypeId
        ? Number(draft.complaintTypeId)
        : null;
    }
    if (changed.includes("rootCause")) payload.rootCause = nullable(draft.rootCause);
    if (changed.includes("complaintDetails"))
      payload.complaintDetails = nullable(draft.complaintDetails);
    if (changed.includes("solution")) payload.solution = nullable(draft.solution);
    if (changed.includes("result")) payload.result = nullable(draft.result);
    if (changed.includes("damageCost")) payload.damageCost = draft.damageCost;
    if (changed.includes("approverL1")) payload.approverL1 = draft.approverL1;
    if (changed.includes("approverL2")) payload.approverL2 = draft.approverL2;

    const count = changed.length;
    void run(
      () => requestJson(endpoint, { method: "PATCH", body: payload }, "บันทึกไม่สำเร็จ"),
      {
        // ลิสต์ช่องที่กำลังจะเปลี่ยนจริง ๆ — ถามว่า “แน่ใจไหม” เฉย ๆ ไม่ช่วยให้ใครตัดสินใจได้
        confirm: {
          title: `บันทึก ${count} รายการที่แก้ไข?`,
          html: `<span class="hrs-swal-list">${changed
            .map((k) => FIELD_LABEL[k])
            .join(" · ")}</span>`,
          confirmText: "บันทึก",
        },
        pending: "กำลังบันทึก…",
        success: `บันทึกแล้ว ${count} รายการ`,
      },
      () => setSaved(draft),
    );
  }

  function confirmAction() {
    if (!pendingAction || !remark.trim()) return;
    const action = pendingAction;
    const approve = action === "approve";
    const reason = remark.trim();

    void run(
      () =>
        requestJson(
          `${endpoint}/review`,
          // ไม่ต้องส่งว่าเราเป็นใคร — route อ่านจากคุกกี้ session เอง
          // (ค่าที่ client บอกว่าตัวเองเป็นใคร ใช้ลงลายเซ็นใน log ไม่ได้)
          { method: "POST", body: { action, remark: reason } },
          approve ? "อนุมัติไม่สำเร็จ" : "ปฏิเสธไม่สำเร็จ",
        ),
      {
        /* ทวนหมายเหตุที่พิมพ์ไว้ให้เห็นอีกครั้ง — ตัดสินไปแล้วเปลี่ยนตัวผู้อนุมัติไม่ได้อีก */
        confirm: {
          title: approve ? `อนุมัติแผนแก้ไขของ ${hrCase.trackingNo}?` : `ปฏิเสธแผนแก้ไขของ ${hrCase.trackingNo}?`,
          html: `${approve
              ? "เคสจะเปลี่ยนเป็น “รอปิดเคส” และแก้ไขแผนไม่ได้อีก"
              : "เคสจะถูกส่งกลับให้ผู้รับผิดชอบแก้ไขแผน"
            }<span class="hrs-swal-quote">${escapeHtml(reason)}</span>`,
          confirmText: approve ? "ยืนยันอนุมัติ" : "ยืนยันปฏิเสธ",
          tone: approve ? "primary" : "danger",
        },
        pending: approve ? "กำลังส่งการอนุมัติ…" : "กำลังส่งการปฏิเสธ…",
        success: approve
          ? "อนุมัติเรียบร้อย — เคสเปลี่ยนเป็น “รอปิดเคส”"
          : "ปฏิเสธเรียบร้อย — ส่งกลับให้ผู้รับผิดชอบแก้ไขแผน",
      },
      () => {
        setPendingAction(null);
        setRemark("");
      },
    );
  }

  function closeCase() {
    void run(
      () =>
        requestJson(
          `${endpoint}/close`,
          { method: "POST", body: {} },
          "ปิดเคสไม่สำเร็จ",
        ),
      {
        confirm: {
          title: `ปิดเคส ${hrCase.trackingNo}?`,
          text: "ปิดแล้วเคสจะออกจากคิวงานและแก้ไขข้อมูลไม่ได้อีก",
          confirmText: "ปิดเคส",
          tone: "warn",
        },
        pending: "กำลังปิดเคส…",
        success: "ปิดเคสเรียบร้อย",
      },
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <button
        type="button"
        aria-label="ปิดหน้ารายละเอียดเคส"
        onClick={close}
        className="absolute inset-0 cursor-default bg-ink/45 backdrop-blur-[2px]"
      />

      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="case-modal-title"
        tabIndex={-1}
        className="relative flex max-h-[94dvh] w-full max-w-[1080px] flex-col overflow-hidden rounded-[18px] border border-line bg-canvas shadow-[0_32px_80px_-24px_rgba(21,32,29,0.45)] outline-none animate-rise"
      >
        {/* หัว */}
        <header className="flex flex-none items-center gap-4 border-b border-line bg-base-100 px-5 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <h2
              id="case-modal-title"
              className="text-lg leading-snug font-semibold text-pretty"
            >
              เรื่อง :   {hrCase.subject}
              &nbsp;({hrCase.trackingNo})
            </h2>
          </div>

          <button
            type="button"
            onClick={close}
            aria-label="ปิด"
            className="flex size-9 flex-none items-center justify-center rounded-selector text-mut transition-colors hover:bg-base-200 hover:text-ink"
          >
            <X size={19} strokeWidth={1.9} aria-hidden />
          </button>
        </header>

        {/* กลาง */}
        <div
          ref={body}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5"
        >
          {/* ผล “สำเร็จ/ล้มเหลว” ไม่ได้อยู่ในนี้แล้ว — ไปอยู่ที่กล่องของ `lib/swal.ts`
              ซึ่งลอยเหนือโมดัล จึงเห็นได้โดยไม่ต้องเลื่อนกลับขึ้นมาบนสุด */}

          {/* ถึงไหนแล้ว + ต้องทำอะไร รวมอยู่ในแถบเดียว */}
          <CaseStepper steps={buildTimeline(hrCase)} compact />

          <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
            {/* บล็อก 1 · เรื่องที่ พจส. แจ้งมา */}
            <Card title="รายละเอียดเคสจาก พจส.">
              <div className="flex items-center gap-3 rounded-field bg-base-200 px-3 py-2.5">
                <Avatar name={hrCase.driverName} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-13-5 font-medium">
                    {hrCase.driverName}
                  </p>
                  <p className="truncate text-11-5 text-mut">
                    {/* สังกัดว่างเมื่อ พจส. ไม่มีใน `/users` — แสดงแค่รหัสก็พอ */}
                    {[hrCase.driverId, hrCase.driverMeta].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>

              {/*
               * ไม่มี “กลุ่มเรื่อง” โดยตั้งใจ — NCAC ไม่ได้ส่งฟิลด์นี้มา ระบบเดาจาก
               * `root_cause` ซึ่งก็คือช่อง “สาเหตุหลัก” ในบล็อก 2 (ดรอปดาวน์จัดกลุ่ม
               * ด้วย `reasonGroups` อยู่แล้ว) จึงเป็นข้อมูลซ้ำ
               */}
              <dl className="flex flex-col gap-1 text-12-5">
                <Row label="แจ้งเมื่อ">{formatDateTime(hrCase.createdAt)}</Row>
                <Row label="ผู้รับผิดชอบ">
                  {departmentLabel(hrCase.departmentId)}
                </Row>
              </dl>

              {/*
               * เรื่องที่ พจส. เล่ามาเป็น “คำพูด” ไม่ใช่ฟิลด์ข้อมูล — จัดเป็นฟองแชท
               * หางชี้ขึ้นไปที่บล็อกข้อมูลผู้แจ้งด้านบน จึงไม่ต้องมีอวาตาร์ซ้ำ
               * ฟองไม่มีขอบโดยตั้งใจ ขอบจะตัดผ่านฐานหางเป็นรอยต่อ
               */}
              {hrCase.detail ? (
                <blockquote className="group/say relative rounded-[14px] bg-soft px-4 py-3.5 transition-colors duration-200 hover:bg-primary/15">
                  <span
                    aria-hidden
                    className="absolute -top-1.25 left-6 size-2.5 rotate-45 rounded-xs bg-soft transition-colors duration-200 group-hover/say:bg-primary/15"
                  />
                  <p className="relative text-16 leading-[1.7] text-pretty">
                    {/*
                     * อัญประกาศคู่เขียนเป็น entity ไม่ใช่ตัวอักษรดิบ — เคยหายไป
                     * ตอนไฟล์ถูกบันทึกข้ามเอนโค้ดจนเหลือ span ว่าง
                     */}
                    <span aria-hidden className="font-serif text-primary/45">
                      &ldquo;
                    </span>
                    {hrCase.detail}
                    <span aria-hidden className="font-serif text-primary/45">
                      &rdquo;
                    </span>
                  </p>
                </blockquote>
              ) : (
                <p className="rounded-field border border-dashed border-line px-3 py-2.5 text-center text-12-5 text-mut">
                  — ไม่มีรายละเอียดเพิ่มเติม —
                </p>
              )}

              {hrCase.attachments.length ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-11-5 text-mut">
                    ไฟล์แนบ ({hrCase.attachments.length})
                  </span>
                  <AttachmentGallery urls={hrCase.attachments} />
                </div>
              ) : null}

              {hrCase.notes.length ? (
                <div className="flex flex-col gap-2 border-t border-line pt-3">
                  {hrCase.notes.map((note, i) => (
                    <div key={i} className="flex flex-col gap-0.5">
                      <span className="text-11-5 text-mut">
                        {note.author} · {formatDateTime(note.at)}
                      </span>
                      <p className="text-12-5 text-pretty">{note.body}</p>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>

            {/* บล็อก 2 · กรอกข้อมูล */}
            <Card
              title="กรอกข้อมูลแผนดำเนินการ"
              badge={
                locked ? (
                  <span className="flex items-center gap-1.5 rounded-full bg-base-200 px-2 py-[2px] text-11 text-mut">
                    <Lock size={11} strokeWidth={2} aria-hidden />
                    {unassigned ? "รอมอบหมายหน่วยงาน" : ""}
                  </span>
                ) : null
              }
            >
              {unassigned ? (
                <p className="flex items-start gap-2 rounded-field border border-line bg-base-200 px-3 py-2.5 text-12 leading-[1.7] text-mut text-pretty">
                  <Lock
                    size={14}
                    strokeWidth={1.8}
                    aria-hidden
                    className="mt-0.5 flex-none"
                  />
                  <span>
                    ยังไม่ได้มอบหมายหน่วยงาน — ฟอร์มนี้ล็อกอยู่ทั้งหมด
                    มอบหมายผู้รับผิดชอบจากตารางเคสก่อนจึงจะกรอกได้
                  </span>
                </p>
              ) : (
                <div className="flex items-center gap-2 rounded-field px-3 py-2.5 text-15">
                  <span className="text-mut">ผู้รับผิดชอบเคสนี้</span>
                  <span className="font-semibold text-primary underline decoration-primary underline-offset-2">
                    {departmentLabel(hrCase.departmentId)}
                  </span>
                </div>
              )}

              <div className="grid gap-3.5 md:grid-cols-2">
                <SelectField
                  id="complaintTypeId"
                  label="ประเภทเรื่อง"
                  value={draft.complaintTypeId}
                  onChange={(v) => set("complaintTypeId", v)}
                  placeholder={
                    unassigned
                      ? "รอมอบหมายหน่วยงาน"
                      : typeOptions.length
                        ? "เลือก…"
                        : "หน่วยงานนี้ยังไม่มีประเภทเรื่อง"
                  }
                  hint={
                    staleType
                      ? `ประเภทเดิม “${hrCase.complaintType ?? "—"}” ไม่มีในรายการของหน่วยงานนี้แล้ว — เลือกใหม่แล้วกดบันทึก`
                      : !unassigned && !typeOptions.length
                        ? "เพิ่มประเภทเรื่องให้หน่วยงานนี้ได้ที่ปุ่ม “ประเภทเรื่อง” บนหน้าคิวคำร้อง"
                        : undefined
                  }
                  readOnly={locked || busy}
                  options={typeOptions}
                  clearable
                />
                <SelectField
                  id="rootCause"
                  label="สาเหตุหลัก"
                  value={draft.rootCause}
                  onChange={setRootCause}
                  placeholder="เลือก…"
                  hint={
                    staleCause
                      ? `สาเหตุ “${savedCause}” ถูกปิดใช้งานหรือเปลี่ยนชื่อไปแล้ว — ค่าเดิมยังอยู่ เลือกใหม่ได้ถ้าต้องการ`
                      : undefined
                  }
                  readOnly={locked || busy}
                  groups={rootCauseGroups}
                  clearable
                />
              </div>

              {/*
               * ช่องนี้โผล่เฉพาะตอนเลือก “อื่นๆ” — ไม่ได้ทำเป็นช่องจาง ๆ ที่กรอกไม่ได้
               * ค้างไว้ตลอด เพราะฟอร์มนี้ยาวอยู่แล้ว ช่องที่ไม่เกี่ยวข้องคือสิ่งรบกวน
               *
               * ปลายทางคือ `complaint_details` ของ NCAC (ดู `needsRootCauseDetail`)
               */}
              {needsRootCauseDetail(draft.rootCause) ? (
                <TextareaField
                  id="complaintDetails"
                  label="รายละเอียดของสาเหตุ “อื่นๆ”"
                  value={draft.complaintDetails}
                  onChange={(v) => set("complaintDetails", v)}
                  placeholder="สาเหตุจริงคืออะไร เกิดจากอะไร"
                  hint=""
                  readOnly={locked || busy}
                  rows={2}
                />
              ) : null}

              <TextareaField
                id="solution"
                label="แผนแก้ไข"
                value={draft.solution}
                onChange={(v) => set("solution", v)}
                placeholder="จะทำอะไร ใครทำ เสร็จเมื่อไหร่"
                readOnly={locked || busy}
                rows={3}
              />

              <div className="grid gap-3.5 md:grid-cols-[minmax(0,1fr)_170px]">
                <TextareaField
                  id="result"
                  label="ผลการดำเนินงาน"
                  value={draft.result}
                  onChange={(v) => set("result", v)}
                  placeholder="ทำอะไรไปแล้ว ผลเป็นอย่างไร"
                  readOnly={locked || busy}
                  optional
                  rows={1}
                />
                <NumberField
                  id="damageCost"
                  label="ความเสียหาย (บาท)"
                  value={draft.damageCost}
                  onChange={(v) => set("damageCost", v)}
                  placeholder="0"
                  readOnly={locked || busy}
                  optional
                />
              </div>

              <ApprovalPanel
                hrCase={hrCase}
                options={approverOptions}
                draft={{ 1: draft.approverL1, 2: draft.approverL2 }}
                saved={{ 1: saved.approverL1, 2: saved.approverL2 }}
                onChange={(level, v) =>
                  set(level === 1 ? "approverL1" : "approverL2", v)
                }
                readOnly={locked || busy}
              />
            </Card>
          </div>
        </div>

        {/* ท้าย — ปุ่มบันทึกและปุ่มตัดสินใจอยู่ที่นี่ที่เดียว */}
        <footer className="flex flex-none flex-col gap-3 border-t border-line bg-base-100 px-5 py-3.5">
          {pendingAction ? (
            <TextareaField
              id="remark"
              label={
                pendingAction === "approve"
                  ? "หมายเหตุการอนุมัติ"
                  : "เหตุผลที่ปฏิเสธ"
              }
              value={remark}
              onChange={setRemark}
              placeholder="ระบุเหตุผลสั้น ๆ…"
              readOnly={busy}
              rows={2}
            />
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
              {/**
               * “แจ้งทางอีเมล” เป็นงานข้าง ๆ ไม่ใช่ปลายทางของฟอร์ม — จึงอยู่ **ฝั่งซ้าย
               * คู่กับข้อความสถานะ** ไม่ใช่ในกลุ่มปุ่มขวาที่มี “บันทึก/อนุมัติ/ปิดเคส”
               * ปุ่มรองที่ไปยืนติดปุ่มหลักจะแย่งสายตาและถูกกดพลาดแทนกันได้
               *
               * ทรงเป็นเส้นขอบบาง (`text-mut`) ไม่ใช่ปุ่มทึบ — น้ำหนักทางสายตาต้องต่ำ
               * กว่าปุ่มบันทึกเสมอ แต่ขนาดตัวอักษร/ระยะขอบเท่าปุ่มอื่นในฟุตเตอร์
               * จะได้ไม่ดูเป็นของแปลกปลอมที่หลุดมาจากที่อื่น
               *
               * แสดง **ทุกเคส ตลอดเวลา** · ยังไม่มอบหมาย = กดไม่ได้แต่ยังเห็นพร้อม
               * เหตุผล (ปุ่มที่หายไปเฉย ๆ ทำให้คนหาไม่เจอและไม่รู้ว่าต้องทำอะไรก่อน) ·
               * ซ่อนเฉพาะตอนกำลังกรอกเหตุผลอนุมัติ/ปฏิเสธ ซึ่งเป็นโหมดตัดสินใจอย่างเดียว
               */}
              {pendingAction || !canEdit ? null : (
                <button
                  type="button"
                  onClick={() => setNotifyOpen(true)}
                  disabled={unassigned || busy}
                  title={
                    unassigned
                      ? "มอบหมายหน่วยงานผู้รับผิดชอบก่อน จึงจะรู้ว่าต้องส่งอีเมลถึงใคร"
                      : `แจ้ง ${departmentLabel(hrCase.departmentId)} ทางอีเมล`
                  }
                  className="btn-sec flex flex-none items-center gap-1.5 px-3.5 py-2 text-13 text-mut transition-colors hover:border-primary/40 hover:text-primary disabled:pointer-events-none disabled:opacity-40"
                >
                  <Mail size={15} strokeWidth={1.9} aria-hidden />
                  แจ้งทางอีเมล
                </button>
              )}

              <p className="min-w-0 text-12-5 text-mut">
              {busy ? (
                "กำลังบันทึก…"
              ) : detailMissing ? (
                /* บอกเหตุผลที่ปุ่มกดไม่ได้ตรงนี้ — ปุ่มจางเฉย ๆ ไม่ได้บอกอะไรใคร */
                <span className="text-sla">
                  ต้องระบุรายละเอียดของสาเหตุ “อื่นๆ” ก่อนจึงจะบันทึกได้
                </span>
              ) : dirty ? (
                <span className="text-sla">
                  ยังไม่ได้บันทึก {changed.length} รายการ
                </span>
              ) : hrCase.status === "closed" ? (
                `ปิดโดย ${hrCase.closedBy ?? "—"} · ${formatDateTime(hrCase.closedAt)}`
              ) : (
                `สถานะ “${statusMeta[hrCase.status].label}”`
              )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {pendingAction ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPendingAction(null);
                      setRemark("");
                    }}
                    className="btn-sec px-3.5 py-2 text-13 text-mut hover:text-ink disabled:opacity-40"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={confirmAction}
                    disabled={busy || !remark.trim()}
                    className={`flex items-center gap-1.5 rounded-field px-4 py-2 text-13 font-medium transition-opacity disabled:opacity-40 ${pendingAction === "approve"
                        ? "bg-primary text-primary-content"
                        : "bg-alert text-ink-content"
                      }`}
                  >
                    <Check size={15} strokeWidth={2.2} aria-hidden />
                    ยืนยัน{pendingAction === "approve" ? "อนุมัติ" : "ปฏิเสธ"}
                  </button>
                </>
              ) : (
                <>
                  {dirty ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setDraft(saved)}
                      className="btn-sec px-3.5 py-2 text-13 text-mut hover:text-ink disabled:opacity-40"
                    >
                      ล้างที่แก้
                    </button>
                  ) : null}

                  {canApprove ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingAction("reject")}
                        className="rounded-field border border-alert/40 px-3.5 py-2 text-13 font-medium text-alert hover:bg-alert/5 disabled:opacity-40"
                      >
                        ปฏิเสธ
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingAction("approve")}
                        className="rounded-field border border-primary/45 px-3.5 py-2 text-13 font-medium text-primary hover:bg-soft disabled:opacity-40"
                      >
                        อนุมัติแผนแก้ไข
                      </button>
                    </>
                  ) : null}

                  {canClose ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={closeCase}
                      className="rounded-field border border-primary/45 px-3.5 py-2 text-13 font-medium text-primary hover:bg-soft disabled:opacity-40"
                    >
                      ปิดเคส
                    </button>
                  ) : null}

                  {/* ปุ่มบันทึกเดียวของทั้งหน้า */}
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={save}
                      disabled={!dirty || busy || detailMissing}
                      className="rounded-field bg-primary px-5 py-2 text-13 font-medium text-primary-content transition-opacity disabled:opacity-40"
                    >
                      บันทึก
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </footer>
      </div>

      {notifyOpen ? (
        <NotifyModal
          trackingNo={hrCase.trackingNo}
          onClose={() => setNotifyOpen(false)}
        />
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- ส่วนประกอบเล็ก */

function Card({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex h-fit flex-col gap-3.5 rounded-box border border-line bg-base-100 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-13-5 font-semibold">{title}</h3>
        {badge}
      </div>
      {children}
    </section>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="w-[74px] flex-none text-mut">{label}</dt>
      <dd className="min-w-0 flex-1 text-pretty">{children}</dd>
    </div>
  );
}
