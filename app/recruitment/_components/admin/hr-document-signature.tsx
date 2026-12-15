"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  ChevronDown,
  Eraser,
  ImageUp,
  PenLine,
  Plus,
  Settings2,
  Star,
  Trash2,
  UserPen,
  UserRound,
  X,
} from "lucide-react";

import { ModalShell } from "@/components/ui/modal-shell";
import {
  SignatureLoader,
  SignatureLoaderOverlay,
} from "@/app/recruitment/_components/signature-loader";
import { SegmentedControl } from "@/components/ui/summary-panel";
import {
  SignedAtModal,
  SignedAtPicker,
  resolveSignedAt,
} from "@/app/recruitment/_components/admin/signed-at-picker";
import { requestJson } from "@/lib/http";
import { alertError, confirm, runAction } from "@/lib/swal";
import { thaiShortDateTime } from "@/app/recruitment/_lib/hr-documents";
import {
  DOC_SIGN_SLOTS,
  MAX_MY_SIGNATURES,
  MAX_SIGNATURE_CHARS,
  MAX_SIGNATURE_LABEL,
  signKey,
  type DocSignature,
  type DocSignatures,
  type MySignature,
  type SignKey,
  type SignSlot,
} from "@/app/recruitment/_lib/hr-signatures";
import type { HrDocId } from "@/app/recruitment/_lib/hr-documents";

/**
 * ลายเซ็นในกล่องทำเอกสาร (8 พ.ย. 2569) — กติกาอยู่ที่หัวไฟล์ `hr-signatures.ts`
 *
 * - `useMySignature()` ลายเซ็นของเจ้าหน้าที่ตาม session (โหลดครั้งเดียวตอนเปิดกล่อง)
 * - `SignaturePanel` แผงซ้าย: ทุกช่องลงนามของฉบับที่เลือก (ตั้งลายเซ็นของฉันผ่านช่องเจ้าหน้าที่)
 * - `MySignaturesModal` ลายเซ็นของฉันหลายแบบ — เพิ่ม · ตั้งชื่อ · ตั้งแบบหลัก · ลบ (15 ธ.ค. 2569)
 * - `SignaturePadModal` เขียนเซ็นบนจอ หรืออัปโหลดรูปลายเซ็น (ตัดพื้นขาวให้เอง)
 * - วันเวลาที่ลงนามเลือกย้อนหลังได้ (ค่าตั้งต้น = ตอนนี้) ในตัวเขียน และแก้ทีหลังได้ที่ “เซ็นเมื่อ …”
 *   ของแต่ละแถว — `signed-at-picker.tsx` (Bew 12 พ.ย. 2569)
 */

const MY_SIGNATURE = "/api/recruitment/my-signature";

/** หมึกลายเซ็นที่เขียนบนจอ — น้ำเงินเข้มแบบปากกาลูกลื่น แยกจากตัวพิมพ์บนกระดาษได้ทันที */
const INK = "#16307a";

/** ขนาดรูปหลังย่อ — พอดีช่องลงนามบนกระดาษ A4 (~15em × 13mm) โดยไม่เปลืองที่เก็บ */
const OUT_MAX_W = 640;
const OUT_MAX_H = 220;

/* ---------------------------------------------------------- ลายเซ็นของฉัน (session) */

type MyState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; me: MySignature };

export function useMySignature(enabled: boolean) {
  const [state, setState] = useState<MyState>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const me = await requestJson<MySignature>(
        MY_SIGNATURE,
        {},
        "โหลดลายเซ็นของฉันไม่สำเร็จ",
      );
      setState({ status: "ready", me });
    } catch (err) {
      setState({
        status: "error",
        message:
          err instanceof Error ? err.message : "โหลดลายเซ็นของฉันไม่สำเร็จ",
      });
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- โหลดครั้งแรกตอนเปิดกล่อง
    void load();
  }, [enabled, load]);

  async function call(url: string, init: Parameters<typeof requestJson>[1], failure: string) {
    const me = await requestJson<MySignature>(url, init, failure);
    setState({ status: "ready", me });
    return me;
  }

  /** เพิ่มลายเซ็นแบบใหม่ — โยน error ต่อ */
  const add = (image: string, label: string) =>
    call(MY_SIGNATURE, { method: "POST", body: { image, label } }, "บันทึกลายเซ็นของฉันไม่สำเร็จ");

  /** เปลี่ยนชื่อ / ตั้งเป็นแบบหลัก — โยน error ต่อ */
  const update = (id: string, patch: { label?: string; default?: true }) =>
    call(
      `${MY_SIGNATURE}/${encodeURIComponent(id)}`,
      { method: "PATCH", body: patch },
      "แก้ลายเซ็นของฉันไม่สำเร็จ",
    );

  /** ลบแบบเดียว — โยน error ต่อ */
  const remove = (id: string) =>
    call(
      `${MY_SIGNATURE}/${encodeURIComponent(id)}`,
      { method: "DELETE" },
      "ลบลายเซ็นของฉันไม่สำเร็จ",
    );

  return { state, reload: load, add, update, remove };
}

type MySignatureStore = ReturnType<typeof useMySignature>;

/* ------------------------------------------------------------------ แผงซ้าย */

/** ตัวเขียนลายเซ็นเปิดค้างอยู่ให้ — ช่องลงนาม หรือเพิ่มแบบใหม่จากกล่องลายเซ็นของฉัน */
type PadTarget = { kind: "slot"; slot: SignSlot } | { kind: "mine" };

export function SignaturePanel({
  doc,
  signatures,
  applicantName,
  staffNames,
  mine,
  onSign,
  onNameChange,
}: {
  doc: HrDocId;
  signatures: DocSignatures | undefined;
  /** ชื่อผู้สมัครที่ลงในวงเล็บใต้ช่องผู้สมัคร */
  applicantName: string;
  /** ชื่อที่พิมพ์ไว้ของช่องเจ้าหน้าที่ (นายจ้าง/พยาน) — โชว์ตอนช่องยังไม่เซ็น */
  staffNames: Partial<Record<SignSlot["role"], string>>;
  mine: MySignatureStore;
  onSign: (key: SignKey, signature: DocSignature | null) => void;
  /**
   * ช่องเจ้าหน้าที่ที่ไม่มีรายชื่อในแผงซ้าย (ผู้สัมภาษณ์) ให้พิมพ์ชื่อในแถวนี้เอง —
   * ส่งมาเฉพาะ role ที่แก้ได้ · ชื่อนี้ใช้บนกระดาษเสมอถึงคนกดเซ็นจะเป็นบัญชีอื่น (Bew 10 พ.ย. 2569)
   */
  onNameChange?: Partial<Record<SignSlot["role"], (name: string) => void>>;
}) {
  const slots = DOC_SIGN_SLOTS[doc];
  const [pad, setPad] = useState<PadTarget | null>(null);
  /** แถวที่เปิดกล่องแก้วันเวลาที่ลงนามอยู่ */
  const [dating, setDating] = useState<SignSlot | null>(null);
  /** แถวที่เปิดช่องพิมพ์ชื่ออยู่ */
  const [naming, setNaming] = useState<SignSlot["role"] | null>(null);
  const [savingMine, setSavingMine] = useState(false);
  /** ช่องที่เปิดรายการให้เลือกแบบลายเซ็นอยู่ (มีมากกว่าหนึ่งแบบ) */
  const [picking, setPicking] = useState<SignSlot["role"] | null>(null);
  const [managing, setManaging] = useState(false);
  const me = mine.state.status === "ready" ? mine.state.me : null;
  const myItems = me?.items ?? [];

  if (!slots.length) return null;

  /**
   * ชื่อใต้ลายเซ็นช่องเจ้าหน้าที่ = ชื่อในรายชื่อผู้ลงนามของเอกสาร (นายจ้าง/พยาน) เสมอ
   * ถึงคนกดเซ็นจะเป็นบัญชีอื่น (Bew 9 พ.ย. 2569) · ผู้สัมภาษณ์ใช้ช่อง `interviewer`
   * ของรายงาน (10 พ.ย. 2569) · ช่องที่เว้นว่างถึงถอยไปชื่อบัญชีที่ล็อกอิน
   */
  const signerName = (slot: SignSlot) =>
    staffNames[slot.role]?.trim() || me?.name || "";

  const staffSignature = (
    slot: SignSlot,
    image: string,
    signedAt = new Date().toISOString(),
  ): DocSignature => ({
    image,
    name: signerName(slot),
    by: "staff",
    employeeId: me?.employeeId ?? "",
    signedAt,
  });

  /**
   * ช่องเจ้าหน้าที่: ไม่มีลายเซ็นของฉัน = เปิดตัวเขียนพร้อมจำไว้ · มีแบบเดียว = ลงทันที ·
   * หลายแบบ = เปิดรายการให้เลือกก่อน (`image` ที่ส่งมา = แบบที่เลือกแล้ว)
   */
  async function signAsMe(slot: SignSlot, image?: string) {
    if (!me) return;
    if (!image && myItems.length > 1) {
      setPicking((v) => (v === slot.role ? null : slot.role));
      return;
    }
    setPicking(null);
    const twin = slots.find(
      (s) =>
        s.role !== slot.role &&
        signatures?.[signKey(doc, s.role)]?.employeeId === me.employeeId,
    );
    if (
      twin &&
      !(await confirm({
        title: "เซ็นซ้ำอีกช่อง?",
        text: `คุณเซ็นช่อง “${slotLabel(twin)}” ของฉบับนี้ไปแล้ว — ช่องลงนามคนละช่องปกติเป็นคนละคน`,
        confirmText: "เซ็นต่อ",
        tone: "warn",
      }))
    )
      return;
    const pick = image ?? me.image;
    if (pick) onSign(signKey(doc, slot.role), staffSignature(slot, pick));
    else setPad({ kind: "slot", slot });
  }

  async function finishPad(image: string, remember: boolean, signedAt: string, label: string) {
    const target = pad;
    if (!target) return;

    if (remember || target.kind === "mine") {
      const out = await runAction({
        confirm: false,
        success: false,
        failureTitle: "บันทึกลายเซ็นของฉันไม่สำเร็จ",
        run: async () => {
          setSavingMine(true);
          try {
            return await mine.add(image, label);
          } finally {
            setSavingMine(false);
          }
        },
      });
      if (out.status !== "done") return;
    }
    if (target.kind === "mine") {
      setPad(null);
      return;
    }

    onSign(
      signKey(doc, target.slot.role),
      target.slot.staff
        ? staffSignature(target.slot, image, signedAt)
        : {
            image,
            name: applicantName,
            by: "applicant",
            employeeId: "",
            signedAt,
          },
    );
    setPad(null);
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-2">
        <p className="flex flex-col text-12-5 font-medium">
          ลายเซ็น
          <span className="text-11 font-normal text-mut">
            กดบันทึกเพื่อเก็บลายเซ็นในเอกสาร
          </span>
        </p>
        {me ? (
          <button
            type="button"
            onClick={() => setManaging(true)}
            title="เพิ่ม ตั้งชื่อ ตั้งแบบหลัก หรือลบลายเซ็นของฉัน"
            className="flex flex-none items-center gap-1 rounded-selector px-1.5 py-1 text-11-5 text-mut transition-colors hover:bg-base-200 hover:text-primary"
          >
            <Settings2 size={12} strokeWidth={2} aria-hidden />
            ลายเซ็นของฉัน ({myItems.length})
          </button>
        ) : null}
      </div>

      {/* ไม่มีการ์ด “ลายเซ็นของฉัน” แยก (Bew — เดี๋ยวงง) · จัดการหลายแบบผ่านลิงก์เล็กบนหัวแผง
          (15 ธ.ค. 2569) · โหลดไม่สำเร็จเท่านั้นถึงขึ้นแถบให้ลองใหม่ */}
      {mine.state.status === "loading" ? (
        <SignatureLoader size="sm" label="กำลังโหลดลายเซ็นของฉัน…" />
      ) : mine.state.status === "error" ? (
        <div className="flex items-center justify-between gap-2 rounded-field border border-alert/30 bg-alert-soft px-3 py-2 text-12 text-alert">
          <span>{mine.state.message}</span>
          <button
            type="button"
            onClick={() => void mine.reload()}
            className="flex-none underline"
          >
            ลองใหม่
          </button>
        </div>
      ) : null}

      <ul className="flex flex-col gap-2">
        {slots.map((slot) => {
          const key = signKey(doc, slot.role);
          const sig = signatures?.[key];
          const name = slot.staff
            ? staffNames[slot.role]?.trim() || sig?.name || ""
            : applicantName;
          const setName = slot.staff ? onNameChange?.[slot.role] : undefined;
          return (
            /* ข้อมูลบน · ปุ่มล่างเต็มแถว — แผงกว้าง 360px ปุ่มสองปุ่มวางข้างข้อความแล้วชื่อถูกบีบ */
            <li
              key={key}
              className="flex flex-col gap-2 rounded-field border border-line p-2"
            >
              <div className="flex items-center gap-2.5">
                <SignaturePreview image={sig?.image} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-12-5 font-medium">
                    {slotLabel(slot)}
                    {slot.label !== "ผู้สมัคร" ? (
                      <span className="ml-1.5 text-10-5 font-normal text-mut">
                        {slot.staff ? "เจ้าหน้าที่" : "ผู้สมัคร"}
                      </span>
                    ) : null}
                  </span>
                  <span className="truncate text-11-5 text-mut">
                    {name ? `(${name})` : "ยังไม่ระบุชื่อ"}
                  </span>
                  {sig ? (
                    <button
                      type="button"
                      onClick={() => setDating(slot)}
                      title="แก้วันเวลาที่ลงนาม"
                      className="group flex w-fit items-center gap-1 text-10-5 text-mut tabular-nums transition-colors hover:text-primary"
                    >
                      เซ็นเมื่อ {thaiShortDateTime(sig.signedAt)}
                      <CalendarClock
                        size={11}
                        strokeWidth={2}
                        aria-hidden
                        className="opacity-60 group-hover:opacity-100"
                      />
                    </button>
                  ) : null}
                </div>
                {setName ? (
                  <button
                    type="button"
                    onClick={() => setNaming((v) => (v === slot.role ? null : slot.role))}
                    title="พิมพ์ชื่อที่จะขึ้นใต้ช่องลงนาม — ใช้ชื่อนี้ถึงคนกดเซ็นจะเป็นบัญชีอื่น"
                    className={`flex items-center gap-1 rounded-selector px-1.5 py-1 text-11-5 transition-colors hover:bg-base-200 hover:text-primary ${
                      naming === slot.role ? "text-primary" : "text-mut"
                    }`}
                  >
                    <UserPen size={12} strokeWidth={2} aria-hidden />
                    ชื่อ{slot.label}
                  </button>
                ) : null}
                {sig ? (
                  <button
                    type="button"
                    onClick={() => onSign(key, null)}
                    className="flex items-center gap-1 rounded-selector px-1.5 py-1 text-11-5 text-mut transition-colors hover:bg-base-200 hover:text-alert"
                  >
                    <X size={12} strokeWidth={2} aria-hidden />
                    ล้าง
                  </button>
                ) : null}
              </div>
              {setName && naming === slot.role ? (
                <input
                  autoFocus
                  type="text"
                  value={staffNames[slot.role] ?? ""}
                  placeholder={`ชื่อ${slot.label} เช่น ${me?.name || "นาย สมชาย ใจดี"}`}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") setNaming(null);
                  }}
                  onBlur={() => setNaming(null)}
                  className="field-ring w-full rounded-field border border-line bg-base-100 px-2.5 py-1.5 text-12-5"
                />
              ) : null}
              {sig ? null : (
                <div className="grid grid-cols-2 gap-1.5">
                  {slot.staff ? (
                    <button
                      type="button"
                      disabled={!me}
                      onClick={() => void signAsMe(slot)}
                      title={
                        me ? `เซ็นในชื่อ ${signerName(slot)}` : "รอโหลดลายเซ็นของฉัน"
                      }
                      className={`btn-soft flex items-center justify-center gap-1 px-2 py-1.5 text-11-5 disabled:opacity-60 ${me?.image ? "" : "col-span-2"}`}
                    >
                      <UserRound size={12} strokeWidth={2} aria-hidden />
                      {me?.image ? "ใช้ลายเซ็นของฉัน" : "ตั้งลายเซ็นแล้วเซ็น"}
                      {myItems.length > 1 ? (
                        <ChevronDown
                          size={12}
                          strokeWidth={2}
                          aria-hidden
                          className={`transition-transform ${picking === slot.role ? "rotate-180" : ""}`}
                        />
                      ) : null}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPad({ kind: "slot", slot })}
                      className="btn-soft col-span-2 flex items-center justify-center gap-1 px-2 py-1.5 text-11-5"
                    >
                      <PenLine size={12} strokeWidth={2} aria-hidden />
                      ให้ผู้สมัครเซ็น
                    </button>
                  )}
                  {/* ช่องเจ้าหน้าที่ที่ยังไม่เซ็น เขียน/อัปโหลดใหม่ได้ — ติ๊กในตัวเขียนถ้าจะแทนลายเซ็นของฉัน */}
                  {slot.staff && me?.image ? (
                    <button
                      type="button"
                      onClick={() => setPad({ kind: "slot", slot })}
                      className="btn-sec flex items-center justify-center gap-1 px-2 py-1.5 text-11-5 transition-colors hover:border-primary/40 hover:text-primary"
                    >
                      <PenLine size={12} strokeWidth={2} aria-hidden />
                      เซ็นใหม่ / อัปโหลด
                    </button>
                  ) : null}
                </div>
              )}
              {!sig && slot.staff && picking === slot.role ? (
                <ul aria-label="เลือกแบบลายเซ็น" className="flex flex-col gap-1">
                  {myItems.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => void signAsMe(slot, item.image)}
                        className="flex w-full items-center gap-2.5 rounded-selector border border-line p-1 text-left transition-colors hover:border-primary/40 hover:bg-base-200"
                      >
                        <SignaturePreview image={item.image} />
                        <span className="min-w-0 flex-1 truncate text-12">{item.label}</span>
                        {item.id === me?.defaultId ? (
                          <span className="flex-none pr-1 text-10-5 text-mut">หลัก</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>

      {/* กล่องจัดการอยู่ก่อนตัวเขียน — ตัวเขียนที่เปิดจากกล่องนี้ต้องซ้อนอยู่บน */}
      {managing && me ? (
        <MySignaturesModal
          mine={mine}
          me={me}
          onAdd={() => setPad({ kind: "mine" })}
          onClose={() => setManaging(false)}
        />
      ) : null}
      {pad?.kind === "mine" ? (
        <SignaturePadModal
          title="เพิ่มลายเซ็นของฉัน"
          subtitle="ตั้งชื่อให้จำง่าย เช่น ลายเซ็นเต็ม · ลายเซ็นย่อ — ตอนเซ็นเลือกแบบได้"
          remember="always"
          labelDefault={myItems.length ? `ลายเซ็น ${myItems.length + 1}` : "ลายเซ็นหลัก"}
          onDone={(image, remember, signedAt, label) =>
            void finishPad(image, remember, signedAt, label)
          }
          onClose={() => setPad(null)}
        />
      ) : pad ? (
        <SignaturePadModal
          title={
            pad.slot.staff
              ? `ลายเซ็น${slotLabel(pad.slot)} · ${signerName(pad.slot)}`
              : `ลายเซ็นผู้สมัคร · ${applicantName}`
          }
          subtitle={
            pad.slot.staff
              ? `${
                  staffNames[pad.slot.role]?.trim()
                    ? "ชื่อใต้ลายเซ็นใช้ตามรายชื่อผู้ลงนาม"
                    : "ชื่อใต้ลายเซ็นอ่านจากบัญชีที่ล็อกอิน"
                } · ${
                  me?.image
                    ? "ติ๊กด้านล่างถ้าจะเก็บเป็นลายเซ็นแบบใหม่"
                    : "ลายเซ็นนี้จะจำไว้ให้ ครั้งหน้ากดเซ็นได้ทันที"
                }`
              : "ให้ผู้สมัครเซ็นบนจอ หรืออัปโหลดรูปลายเซ็น — ชื่อใต้ลายเซ็นดึงจากชื่อผู้สมัคร"
          }
          /* ช่องเจ้าหน้าที่ที่ยังไม่มีลายเซ็นของฉัน: ติ๊กจำไว้ให้ตั้งต้น */
          remember={
            !pad.slot.staff || myItems.length >= MAX_MY_SIGNATURES
              ? "hidden"
              : me?.image
                ? "off"
                : "on"
          }
          labelDefault={myItems.length ? `ลายเซ็น ${myItems.length + 1}` : "ลายเซ็นหลัก"}
          pickSignedAt
          onDone={(image, remember, signedAt, label) =>
            void finishPad(image, remember, signedAt, label)
          }
          onClose={() => setPad(null)}
        />
      ) : null}
      {dating && signatures?.[signKey(doc, dating.role)] ? (
        <SignedAtModal
          title={`วันเวลาที่ลงนาม · ${slotLabel(dating)}`}
          subtitle={`${signatures[signKey(doc, dating.role)]!.name || "ไม่ระบุชื่อ"} — วันที่นี้ขึ้นใต้ลายเซ็นบนเอกสาร`}
          value={signatures[signKey(doc, dating.role)]!.signedAt}
          onSave={(signedAt) => {
            const key = signKey(doc, dating.role);
            onSign(key, { ...signatures[key]!, signedAt });
            setDating(null);
          }}
          onClose={() => setDating(null)}
        />
      ) : null}
      {savingMine ? <SignatureLoaderOverlay label="กำลังบันทึกลายเซ็นของฉัน…" /> : null}
    </div>
  );
}

/** ป้ายในแผงซ้าย — พยานสองช่องบนกระดาษใช้ป้ายเดียวกัน แต่ในแผงต้องแยกให้ออก */
const slotLabel = (slot: SignSlot) =>
  slot.role === "witness1"
    ? "พยาน 1"
    : slot.role === "witness2"
      ? "พยาน 2"
      : slot.label;

function SignaturePreview({
  image,
  empty = "ยังไม่เซ็น",
}: {
  image?: string;
  empty?: string;
}) {
  return (
    <span className="flex h-11 w-24 flex-none items-center justify-center overflow-hidden rounded-selector border border-dashed border-line bg-white">
      {image ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={image}
          alt="ลายเซ็น"
          className="max-h-full max-w-full object-contain p-0.5"
        />
      ) : (
        <span className="text-10-5 text-mut">{empty}</span>
      )}
    </span>
  );
}

/* ------------------------------------------------------- ลายเซ็นของฉันหลายแบบ */

function MySignaturesModal({
  mine,
  me,
  onAdd,
  onClose,
}: {
  mine: MySignatureStore;
  me: MySignature;
  onAdd: () => void;
  onClose: () => void;
}) {
  /** ชื่อที่กำลังพิมพ์ของแต่ละแบบ — บันทึกตอนออกจากช่อง */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function act(failureTitle: string, run: () => Promise<unknown>) {
    setBusy(true);
    try {
      await runAction({ confirm: false, success: false, failureTitle, run });
    } finally {
      setBusy(false);
    }
  }

  function rename(id: string, current: string) {
    const next = drafts[id]?.trim();
    setDrafts((d) => {
      const rest = { ...d };
      delete rest[id];
      return rest;
    });
    if (!next || next === current) return;
    void act("แก้ชื่อลายเซ็นไม่สำเร็จ", () => mine.update(id, { label: next }));
  }

  async function remove(id: string, label: string) {
    const yes = await confirm({
      title: `ลบ “${label}”?`,
      text: "เอกสารที่เซ็นด้วยแบบนี้ไปแล้วไม่เปลี่ยน",
      confirmText: "ลบ",
      tone: "warn",
    });
    if (yes) await act("ลบลายเซ็นไม่สำเร็จ", () => mine.remove(id));
  }

  const full = me.items.length >= MAX_MY_SIGNATURES;

  return (
    <ModalShell
      title="ลายเซ็นของฉัน"
      subtitle={`เก็บได้ ${MAX_MY_SIGNATURES} แบบ · แบบหลักขึ้นก่อนตอนกด “ใช้ลายเซ็นของฉัน” — เปลี่ยน/ลบที่นี่ไม่กระทบเอกสารที่เซ็นไปแล้ว`}
      onClose={onClose}
      width="520px"
      tone="plain"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-11-5 text-mut">
            {full
              ? "เต็มแล้ว — ลบแบบที่ไม่ใช้ก่อนเพิ่มใหม่"
              : `${me.items.length}/${MAX_MY_SIGNATURES} แบบ`}
          </span>
          <button
            type="button"
            onClick={onAdd}
            disabled={full || busy}
            className="btn-pri flex items-center gap-1.5 px-3.5 py-2 text-13 font-medium disabled:bg-none disabled:opacity-60"
          >
            <Plus size={14} strokeWidth={2} aria-hidden />
            เพิ่มลายเซ็น
          </button>
        </div>
      }
    >
      {me.items.length ? (
        <ul className="flex flex-col gap-2">
          {me.items.map((item) => {
            const main = item.id === me.defaultId;
            return (
              <li
                key={item.id}
                className="flex items-center gap-2.5 rounded-field border border-line p-2"
              >
                <SignaturePreview image={item.image} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <input
                    type="text"
                    value={drafts[item.id] ?? item.label}
                    maxLength={MAX_SIGNATURE_LABEL}
                    disabled={busy}
                    aria-label="ชื่อลายเซ็น"
                    title="กดเพื่อแก้ชื่อ"
                    onChange={(e) => setDrafts((d) => ({ ...d, [item.id]: e.target.value }))}
                    onBlur={() => rename(item.id, item.label)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    className="field-ring w-full rounded-field border border-transparent bg-transparent px-1.5 py-1 text-12-5 font-medium hover:border-line focus:border-line"
                  />
                  <span className="px-1.5 text-10-5 text-mut tabular-nums">
                    เพิ่มเมื่อ {thaiShortDateTime(item.createdAt)}
                  </span>
                </div>
                {main ? (
                  <span className="flex flex-none items-center gap-1 px-1.5 text-11-5 text-primary">
                    <Star size={12} strokeWidth={2} aria-hidden className="fill-current" />
                    หลัก
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void act("ตั้งแบบหลักไม่สำเร็จ", () =>
                        mine.update(item.id, { default: true }),
                      )
                    }
                    className="flex flex-none items-center gap-1 rounded-selector px-1.5 py-1 text-11-5 text-mut transition-colors hover:bg-base-200 hover:text-primary"
                  >
                    <Star size={12} strokeWidth={2} aria-hidden />
                    ตั้งเป็นหลัก
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(item.id, item.label)}
                  title="ลบลายเซ็นแบบนี้"
                  aria-label={`ลบ ${item.label}`}
                  className="flex flex-none items-center rounded-selector p-1.5 text-mut transition-colors hover:bg-base-200 hover:text-alert"
                >
                  <Trash2 size={13} strokeWidth={2} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-field border border-dashed border-line px-3 py-6 text-center text-12-5 text-mut">
          ยังไม่มีลายเซ็น — กด “เพิ่มลายเซ็น” เพื่อเขียนบนจอหรืออัปโหลดรูป
        </p>
      )}
      {busy ? <SignatureLoaderOverlay label="กำลังบันทึก…" /> : null}
    </ModalShell>
  );
}

/* ------------------------------------------------------------ ตัวเขียน/อัปโหลด */

export function SignaturePadModal({
  title,
  subtitle,
  remember: rememberMode,
  labelDefault = "",
  pickSignedAt = false,
  onDone,
  onClose,
}: {
  title: string;
  subtitle: string;
  /**
   * ช่องติ๊ก “บันทึกเป็นลายเซ็นของฉัน” + ช่องตั้งชื่อ — `hidden` = ไม่มี (ผู้สมัคร / เต็มเพดาน) ·
   * `always` = บันทึกเสมอ ไม่มีช่องติ๊ก (เพิ่มแบบใหม่จากกล่องลายเซ็นของฉัน)
   */
  remember: "on" | "off" | "hidden" | "always";
  /** ชื่อแบบตั้งต้นในช่องตั้งชื่อ */
  labelDefault?: string;
  /**
   * ให้เลือกวันเวลาที่ลงนาม (ค่าตั้งต้น = ตอนนี้) · ลิงก์ให้ผู้สมัครเซ็นเองไม่มี —
   * ฝั่งนั้นเซิร์ฟเวอร์ลงเวลาที่รับลายเซ็นจริง
   */
  pickSignedAt?: boolean;
  /** `signedAt` = วันเวลาที่เลือก (ISO) หรือเวลาที่กดยืนยันถ้าไม่ได้เลือก · `label` = ชื่อแบบที่จะบันทึก */
  onDone: (image: string, remember: boolean, signedAt: string, label: string) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"draw" | "upload">("draw");
  const [drawn, setDrawn] = useState(false);
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [remember, setRemember] = useState(rememberMode === "on" || rememberMode === "always");
  const [label, setLabel] = useState(labelDefault);
  /** `null` = ตอนนี้ (อ่านนาฬิกาตอนกดยืนยัน) */
  const [signedAt, setSignedAt] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);

  /* ตั้งความละเอียดตามจอจริง — ไม่งั้นเส้นบนจอ retina แตกเป็นขั้นบันได */
  useEffect(() => {
    if (mode !== "draw") return;
    const el = canvas.current;
    if (!el) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(el.clientWidth * dpr);
    el.height = Math.round(el.clientHeight * dpr);
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    setDrawn(false);
  }, [mode]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = point(e);
    last.current = p;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    /* แตะจุดเดียวก็ต้องติด (จุดบนตัว i / ขีดสั้น) */
    ctx.beginPath();
    ctx.arc(p.x, p.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    setDrawn(true);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    const from = last.current;
    const mid = { x: (from.x + p.x) / 2, y: (from.y + p.y) / 2 };
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(from.x, from.y, mid.x, mid.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  }

  const up = () => {
    last.current = null;
  };

  function clear() {
    const el = canvas.current;
    el?.getContext("2d")?.clearRect(0, 0, el.width, el.height);
    setDrawn(false);
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alertError("ไฟล์ไม่ใช่รูปภาพ", "เลือกรูปลายเซ็นเป็น JPG หรือ PNG");
      return;
    }
    setReading(true);
    try {
      setUploaded(await imageToSignature(file));
    } catch (err) {
      alertError(
        "อ่านรูปลายเซ็นไม่สำเร็จ",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setReading(false);
    }
  }

  function done() {
    const image =
      mode === "draw"
        ? canvas.current
          ? trimToSignature(canvas.current)
          : null
        : uploaded;
    if (!image) {
      alertError(
        "ยังไม่มีลายเซ็น",
        mode === "draw" ? "เซ็นในกรอบก่อน" : "เลือกรูปลายเซ็นก่อน",
      );
      return;
    }
    if (image.length > MAX_SIGNATURE_CHARS) {
      alertError("รูปลายเซ็นใหญ่เกินไป", "ลองใช้รูปที่ครอปมาเฉพาะลายเซ็น");
      return;
    }
    const saving = rememberMode !== "hidden" && remember;
    if (saving && !label.trim()) {
      alertError("ยังไม่ได้ตั้งชื่อลายเซ็น", "ตั้งชื่อให้จำง่าย เช่น ลายเซ็นเต็ม");
      return;
    }
    onDone(image, saving, resolveSignedAt(signedAt), label.trim());
  }

  const ready = mode === "draw" ? drawn : Boolean(uploaded);

  return (
    <ModalShell
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      width="600px"
      tone="plain"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          {rememberMode !== "hidden" ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {rememberMode === "always" ? (
                <span className="text-12-5">ชื่อลายเซ็น</span>
              ) : (
                <label className="flex cursor-pointer items-center gap-2 text-12-5">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm checkbox-primary"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                  บันทึกเป็นลายเซ็นของฉัน ชื่อ
                </label>
              )}
              <input
                type="text"
                value={label}
                maxLength={MAX_SIGNATURE_LABEL}
                disabled={!remember}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="เช่น ลายเซ็นเต็ม"
                aria-label="ชื่อลายเซ็น"
                className="field-ring w-36 rounded-field border border-line bg-base-100 px-2 py-1 text-12-5 disabled:opacity-50"
              />
            </div>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-sec px-3.5 py-2.5 text-13 transition-colors hover:border-primary/40"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={done}
              disabled={!ready}
              className="btn-pri px-4 py-2.5 text-13 font-medium disabled:bg-none disabled:opacity-60"
            >
              ใช้ลายเซ็นนี้
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <SegmentedControl
          label="วิธีลงลายเซ็น"
          value={mode}
          onChange={setMode}
          options={[
            { value: "draw", label: "เขียนเซ็นบนจอ" },
            { value: "upload", label: "อัปโหลดรูปลายเซ็น" },
          ]}
        />

        {pickSignedAt ? <SignedAtPicker value={signedAt} onChange={setSignedAt} /> : null}

        {mode === "draw" ? (
          <div className="flex flex-col gap-1.5">
            <div className="relative h-52 overflow-hidden rounded-field border border-line bg-white">
              {/* เส้นฐานให้เซ็นตรงระดับ — ไม่ติดไปกับรูป (วาดนอกแคนวาส) */}
              <span
                aria-hidden
                className="pointer-events-none absolute right-6 bottom-12 left-6 border-b border-dashed border-line-strong"
              />
              {!drawn ? (
                <span className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-12-5 text-mut">
                  ใช้นิ้ว ปากกา หรือเมาส์ เซ็นในกรอบนี้
                </span>
              ) : null}
              <canvas
                ref={canvas}
                aria-label="กรอบเขียนลายเซ็น"
                className="relative size-full cursor-crosshair touch-none"
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                onPointerLeave={up}
              />
            </div>
            <button
              type="button"
              onClick={clear}
              disabled={!drawn}
              className="flex w-fit items-center gap-1.5 self-end rounded-selector px-2 py-1 text-12 text-mut transition-colors hover:bg-base-200 hover:text-ink disabled:opacity-50"
            >
              <Eraser size={13} strokeWidth={2} aria-hidden />
              ล้างแล้วเซ็นใหม่
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="flex h-52 cursor-pointer flex-col items-center justify-center gap-2 rounded-field border border-dashed border-line bg-white p-4 text-center transition-colors hover:border-primary/50">
              {reading ? (
                <SignatureLoader label="กำลังอ่านรูปลายเซ็น…" />
              ) : uploaded ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={uploaded}
                  alt="ลายเซ็นที่อัปโหลด"
                  className="max-h-36 max-w-full object-contain"
                />
              ) : (
                <>
                  <ImageUp
                    size={22}
                    strokeWidth={1.8}
                    aria-hidden
                    className="text-mut"
                  />
                  <span className="text-12-5">เลือกรูปลายเซ็น (JPG / PNG)</span>
                  <span className="text-11-5 text-mut">
                    เซ็นบนกระดาษขาวแล้วถ่ายรูป — ระบบตัดพื้นขาวและขอบว่างออกให้
                  </span>
                </>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="sr-only"
                onChange={(e) => {
                  void pickFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {uploaded ? (
              <span className="text-11-5 text-mut">กดกรอบเพื่อเปลี่ยนรูป</span>
            ) : null}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

/* ---------------------------------------------------------------- จัดการรูป */

/**
 * ตัดขอบว่างรอบลายเซ็น แล้วย่อให้พอดีช่องเซ็น → PNG พื้นโปร่ง · ว่างทั้งแผ่น = `null`
 */
function trimToSignature(src: HTMLCanvasElement): string | null {
  const ctx = src.getContext("2d");
  if (!ctx) return null;
  const { width, height } = src;
  const data = ctx.getImageData(0, 0, width, height).data;

  let top = height;
  let left = width;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;

  const pad = Math.round(Math.max(width, height) * 0.01) + 2;
  left = Math.max(0, left - pad);
  top = Math.max(0, top - pad);
  right = Math.min(width - 1, right + pad);
  bottom = Math.min(height - 1, bottom + pad);

  const w = right - left + 1;
  const h = bottom - top + 1;
  const scale = Math.min(1, OUT_MAX_W / w, OUT_MAX_H / h);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w * scale));
  out.height = Math.max(1, Math.round(h * scale));
  const octx = out.getContext("2d");
  if (!octx) return null;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(src, left, top, w, h, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/** ขอบสว่างที่ถือว่าเป็น “พื้นกระดาษ” — สว่างกว่านี้โปร่งหมด · มืดกว่า `INK_LUMA` ทึบเต็ม */
const PAPER_LUMA = 200;
const INK_LUMA = 120;

/**
 * รูปลายเซ็นจากไฟล์ — ย่อ · ตัดพื้นขาว/เทาอ่อนให้โปร่ง (ไล่ระดับขอบเส้นไม่ให้แตก) · ตัดขอบว่าง
 * รูป PNG ที่โปร่งอยู่แล้วก็ผ่านได้ (คูณกับความโปร่งเดิม)
 */
async function imageToSignature(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("เปิดรูปไม่ได้"));
      el.src = url;
    });
    const scale = Math.min(
      1,
      1400 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("เบราว์เซอร์นี้วาดรูปไม่ได้");
    ctx.drawImage(img, 0, 0, c.width, c.height);

    const pixels = ctx.getImageData(0, 0, c.width, c.height);
    const d = pixels.data;
    for (let i = 0; i < d.length; i += 4) {
      const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const keep =
        luma >= PAPER_LUMA
          ? 0
          : luma <= INK_LUMA
            ? 1
            : (PAPER_LUMA - luma) / (PAPER_LUMA - INK_LUMA);
      d[i + 3] = Math.round(d[i + 3] * keep);
    }
    ctx.putImageData(pixels, 0, 0);

    const out = trimToSignature(c);
    if (!out) throw new Error("ไม่พบลายเซ็นในรูป — ลองรูปที่เส้นเข้มกว่านี้");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
