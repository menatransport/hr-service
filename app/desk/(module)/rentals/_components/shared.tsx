"use client";

export { Drawer, DrawerSection } from "@/components/ui/drawer";
import type { BoardRoomState } from "@/lib/rentals/types";

/** `2500` → `2,500` · ทศนิยมเฉพาะเมื่อมี */
export const baht = (n: number | null | undefined) =>
  (n ?? 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });

/** สีป้ายสถานะห้อง — ใช้ `chip-*` ชุดเดียวกับทั้งระบบ */
export const STATE_CHIP: Record<BoardRoomState, string> = {
  occupied: "chip-live",
  partial: "chip-live",
  vacant: "chip-done",
  "moving-out": "chip-sla",
  cancelled: "chip-alert",
};

