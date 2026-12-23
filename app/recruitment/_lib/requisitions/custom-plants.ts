import type { RequisitionOptions } from "./options";
import { isMixerBranch } from "./types";

/**
 * แพล้นท์ที่ฝ่ายสรรหาเพิ่มเอง — ใช้ได้ทั้ง server และ client (ตัวอ่าน/เขียนอยู่ `custom-plants-store.ts`)
 * · มีไว้สำหรับแพล้นท์เปิดใหม่ที่ ATMS/ทะเบียน พจส. ยังไม่มีรถหรือคน (เช่น โคกขาม) · Bew 23 ธ.ค. 2569
 */
export interface CustomPlant {
  id: string;
  branch: string;
  customer: string;
  plant: string;
}

const THAI_ORDER = new Intl.Collator("th", { numeric: true });

/**
 * รวมแพล้นท์ที่เพิ่มเองเข้าตัวเลือกของฟอร์ม — เรียกซ้ำได้ (ถอดชุดเก่าออกก่อนเสมอ) หน้าจอจึงใช้ตัวเดียวกันหลังเพิ่ม/แก้/ลบ
 * · ลาดกระบังเข้า `plants` + `recentPlants` · สระบุรี/บางปะกงเข้า `registryPlants`
 * · ชื่อที่ต้นทางมีแล้วไม่ขึ้นซ้ำ
 */
export function withCustomPlants(options: RequisitionOptions, customPlants: CustomPlant[]): RequisitionOptions {
  const plants = options.plants.filter((p) => !p.custom);
  const recentPlants = options.recentPlants.filter((p) => !p.custom);
  const registryPlants = options.registryPlants.filter((p) => !p.custom);

  for (const { branch, customer, plant } of customPlants) {
    if (isMixerBranch(branch)) {
      if (!plants.some((p) => p.value === plant)) plants.push({ value: plant, label: plant, custom: true });
      recentPlants.push({ customer, plant, branch, custom: true });
    } else if (!registryPlants.some((p) => p.customer === customer && p.plant === plant)) {
      registryPlants.push({ customer, plant, position: "", count: 0, custom: true });
    }
  }
  plants.sort((a, b) => THAI_ORDER.compare(a.label, b.label));
  return { ...options, plants, recentPlants, registryPlants, customPlants };
}
