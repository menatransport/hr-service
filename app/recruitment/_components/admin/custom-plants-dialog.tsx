"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { SelectField, TextField } from "@/components/ui/field";
import { ModalShell } from "@/components/ui/modal-shell";
import { requestJson } from "@/lib/http";
import { runAction } from "@/lib/swal";
import type { CustomPlant } from "@/app/recruitment/_lib/requisitions/custom-plants";
import type { RequisitionOptions } from "@/app/recruitment/_lib/requisitions/options";
import { CUSTOMERS, isMixerBranch } from "@/app/recruitment/_lib/requisitions/types";

const API = "/api/recruitment/requisitions/plants";

/**
 * จัดการแพล้นท์ที่เพิ่มเอง — เปิดซ้อนบนฟอร์มขอสรรหา (Bew 23 ธ.ค. 2569)
 * · แก้/ลบได้เฉพาะชื่อที่เพิ่มเอง ชื่อจาก ATMS/ทะเบียน พจส. ต้องแก้ที่ต้นทาง
 */
export function CustomPlantsDialog({
  options,
  branches,
  initialBranch,
  initialCustomer,
  onChange,
  onRenamed,
  onClose,
}: {
  options: RequisitionOptions;
  branches: readonly string[];
  initialBranch: string;
  initialCustomer: string;
  onChange: (next: CustomPlant[]) => void;
  /** แก้ชื่อ (`to` ว่าง = ลบ) — ฟอร์มแม่ที่เลือกชื่อเดิมไว้ต้องตาม */
  onRenamed: (from: string, to: string) => void;
  onClose: () => void;
}) {
  const rows = options.customPlants ?? [];
  const shown = rows.filter((r) => branches.includes(r.branch));

  const [editing, setEditing] = useState<CustomPlant | null>(null);
  const [branch, setBranch] = useState(initialBranch || branches[0]);
  const [customer, setCustomer] = useState(initialCustomer);
  const [plant, setPlant] = useState("");
  const [busy, setBusy] = useState(false);

  const known = isMixerBranch(branch) ? [...CUSTOMERS] : (options.branchCustomers[branch] ?? []);
  /* ลูกค้าเดิมของแถวที่แก้อาจไม่อยู่ในรายการแล้ว — ต้องยังเห็นในช่อง */
  const customers = customer && !known.includes(customer) ? [customer, ...known] : known;

  function reset() {
    setEditing(null);
    setPlant("");
  }

  function startEdit(row: CustomPlant) {
    setEditing(row);
    setBranch(row.branch);
    setCustomer(row.customer);
    setPlant(row.plant);
  }

  async function save() {
    setBusy(true);
    const out = await runAction({
      run: () =>
        requestJson<CustomPlant>(
          editing ? `${API}/${editing.id}` : API,
          { method: editing ? "PATCH" : "POST", body: { branch, customer, plant } },
          "บันทึกแพล้นท์ไม่สำเร็จ",
        ),
      success: (p) => `${editing ? "แก้ไข" : "เพิ่ม"}แพล้นท์ ${p.plant} แล้ว`,
      failureTitle: "บันทึกแพล้นท์ไม่สำเร็จ",
    });
    setBusy(false);
    if (out.status !== "done") return;
    onChange(editing ? rows.map((r) => (r.id === editing.id ? out.data : r)) : [...rows, out.data]);
    if (editing && editing.plant !== out.data.plant) onRenamed(editing.plant, out.data.plant);
    reset();
  }

  async function remove(row: CustomPlant) {
    const out = await runAction({
      confirm: {
        title: `ลบแพล้นท์ ${row.plant}?`,
        text: "ชื่อนี้จะหายจากตัวเลือก คำขอที่บันทึกไปแล้วยังแสดงชื่อเดิม",
        confirmText: "ลบ",
        tone: "danger",
      },
      run: () => requestJson(`${API}/${row.id}`, { method: "DELETE" }, "ลบแพล้นท์ไม่สำเร็จ"),
      success: `ลบแพล้นท์ ${row.plant} แล้ว`,
      failureTitle: "ลบแพล้นท์ไม่สำเร็จ",
    });
    if (out.status !== "done") return;
    onChange(rows.filter((r) => r.id !== row.id));
    onRenamed(row.plant, "");
    if (editing?.id === row.id) reset();
  }

  return (
    <ModalShell
      title="จัดการแพล้นท์"
      subtitle="เพิ่มแพล้นท์ที่ยังไม่มีในระบบ · ชื่อที่มาจาก ATMS และทะเบียน พจส. ต้องแก้ที่ต้นทาง"
      onClose={onClose}
      width="560px"
      tone="plain"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="cp-branch"
          label="สาขา"
          value={branch}
          onChange={(b) => {
            setBranch(b);
            setCustomer("");
          }}
          options={branches.map((b) => ({ value: b, label: b }))}
        />
        <SelectField
          id="cp-customer"
          label="ลูกค้า"
          placeholder="เลือก…"
          value={customer}
          onChange={setCustomer}
          options={customers.map((c) => ({ value: c, label: c }))}
          searchable
          searchPlaceholder="ค้นชื่อลูกค้า…"
        />
        <div className="sm:col-span-2">
          <TextField id="cp-plant" label="ชื่อแพล้นท์" placeholder="เช่น โคกขาม" value={plant} onChange={setPlant} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        {editing ? (
          <button type="button" onClick={reset} disabled={busy} className="btn-sec px-3 py-2 text-13">
            ยกเลิกแก้ไข
          </button>
        ) : null}
        <button
          type="button"
          onClick={save}
          disabled={busy || !branch || !customer || !plant.trim()}
          className="btn-pri flex items-center gap-1.5 px-3.5 py-2 text-13 font-medium disabled:cursor-not-allowed disabled:opacity-50"
        >
          {editing ? null : <Plus size={15} strokeWidth={2} aria-hidden />}
          {busy ? "กำลังบันทึก…" : editing ? "บันทึกการแก้ไข" : "เพิ่มแพล้นท์"}
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <h3 className="text-13 font-semibold">แพล้นท์ที่เพิ่มเอง ({shown.length})</h3>
        {shown.length ? (
          <ul className="divide-y divide-line rounded-field border border-line">
            {shown.map((r) => (
              <li key={r.id} className={`flex items-center gap-2 px-3 py-2 ${editing?.id === r.id ? "bg-soft" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-13 font-medium">{r.plant}</p>
                  <p className="truncate text-11-5 text-mut">
                    {r.customer} · {r.branch}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`แก้ไข ${r.plant}`}
                  title="แก้ไข"
                  disabled={busy}
                  onClick={() => startEdit(r)}
                  className="flex size-9 items-center justify-center rounded-selector text-mut transition-colors hover:bg-base-200 hover:text-ink"
                >
                  <Pencil size={15} strokeWidth={1.8} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`ลบ ${r.plant}`}
                  title="ลบ"
                  disabled={busy}
                  onClick={() => remove(r)}
                  className="flex size-9 items-center justify-center rounded-selector text-mut transition-colors hover:bg-alert/10 hover:text-alert"
                >
                  <Trash2 size={15} strokeWidth={1.8} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-12-5 text-mut">ยังไม่มีแพล้นท์ที่เพิ่มเอง</p>
        )}
      </div>
    </ModalShell>
  );
}
