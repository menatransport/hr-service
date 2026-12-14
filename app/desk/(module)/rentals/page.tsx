import { DataError } from "@/components/ui/data-error";
import { loadPageData } from "@/lib/page-data/fetch";
import type { PageData } from "@/lib/page-data/loaders";
import { guessDesktop } from "@/lib/viewport";

import { RentalsView } from "./_components/rentals-view";

export const metadata = { title: "จัดการห้องเช่า" };

/** ทะเบียน พจส. เปลี่ยนได้ตลอด (พ้นสภาพ · ย้ายแพล้นท์) — อ่านสดทุกครั้ง */
export const dynamic = "force-dynamic";

/**
 * ห้องเช่าของบริษัท (`/desk/rentals?m=YYYY-MM`) — ตารางเดียวต่อเดือน แทนไฟล์คุม Excel + เมนูห้องเช่าของ Mena-Next
 * ข้อมูลคนมาจากทะเบียนประวัติ พจส. เท่านั้น · ดู `lib/rentals/store.ts` และ `.claude/docs/rentals.md`
 */
export default async function RentalsPage(props: PageProps<"/desk/rentals">) {
  const { m } = await props.searchParams;
  const initialDesktop = await guessDesktop();
  /* `?m=` = เดือนที่ดู (ผิดรูปแบบ = เดือนนี้) · ข้อมูลมาจาก backend — ดู `loadRentals` ใน `lib/page-data/loaders.ts` */
  let data: PageData<"rentals">;
  try {
    data = await loadPageData("rentals", { m });
  } catch (err) {
    return (
      <DataError
        title="โหลดข้อมูลห้องเช่าไม่สำเร็จ"
        message={err instanceof Error ? err.message : "เชื่อมต่อฐานข้อมูลไม่สำเร็จ"}
        envKey="MONGO_URI"
      />
    );
  }
  /* JSON จาก backend ก๊อปหอเดียวกันไว้ทุกห้อง — ผูกกลับเป็นตัวเดียวกับ `apartments` ให้ RSC ส่งหอละครั้ง (HTML ~50 KB) */
  const apartments = new Map(data.board.apartments.map((a) => [a.id, a]));
  const board = {
    ...data.board,
    rooms: data.board.rooms.map((r) => ({ ...r, apartment: apartments.get(r.apartment.id) ?? r.apartment })),
  };
  return <RentalsView board={board} monthTotals={data.monthTotals} initialDesktop={initialDesktop} />;
}
