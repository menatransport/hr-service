import type { GeoMissReason, GeoPoint } from "@/app/recruitment/_lib/trainee-checkin";

/**
 * กล้อง + GPS ของหน้าลงเวลาฝึกงาน (`train-portal.tsx`) — ฝั่งเบราว์เซอร์เท่านั้น
 */

export class GeoError extends Error {
  constructor(
    message: string,
    readonly reason: GeoMissReason,
  ) {
    super(message);
  }
}

/** ตำแหน่งปัจจุบัน — ไม่ได้ภายใน 20 วินาที / ไม่อนุญาต = `GeoError` พร้อมข้อความที่บอกวิธีแก้ */
export function currentGeo(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new GeoError("เครื่องนี้ไม่รองรับ GPS — เปิดลิงก์ด้วย Chrome หรือ Safari", "unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          acc: Math.round(pos.coords.accuracy),
        }),
      (err) =>
        reject(
          new GeoError(
            err.code === err.PERMISSION_DENIED
              ? "ยังไม่อนุญาตตำแหน่ง — เปิด Location ของโทรศัพท์ และกด “อนุญาต” ให้เบราว์เซอร์"
              : "หาตำแหน่งไม่เจอ — ออกไปที่โล่งหรือเปิด Location แล้วลองใหม่",
            err.code === err.PERMISSION_DENIED ? "denied" : "unavailable",
          ),
        ),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  });
}

/** ย่อรูปให้ด้านยาวไม่เกิน `max` px แล้วแปลงเป็น JPEG — รูปกล้องหน้าหลาย MB เหลือราว 150–300 KB */
export async function shrinkPhoto(file: File, max = 1280): Promise<File> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
  return blob ? new File([blob], "selfie.jpg", { type: "image/jpeg" }) : file;
}
