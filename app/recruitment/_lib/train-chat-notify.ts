/**
 * แจ้ง Google Chat ของฝ่ายสรรหาเมื่อคนฝึกงาน **กดเริ่มฝึก** ที่ `/recruitment/train` — **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 *
 * - Bew 7 ธ.ค. 2569: แจ้งเฉพาะตอนเริ่มฝึก (ฝึกเสร็จ / RC ลงแทน ไม่แจ้ง) · มีเซลฟี่ + ตำแหน่งเปิด Google Maps
 * - ใช้ห้องเดียวกับการ์ดใบสมัครใหม่ (`RECRUIT_CHAT_WEBHOOK`) — ไม่มีค่า = ไม่ส่ง
 * - เซลฟี่อยู่บน S3 private → ลิงก์ presigned 7 วัน (Chat เก็บสำเนารูปเองตอนแสดงการ์ด
 *   จึงยังเห็นรูปแม้ไฟล์ถูกลบตามรอบ 30 วัน)
 * - ส่งไม่ผ่าน**ห้าม**ทำให้การลงเวลาพัง — ผู้เรียกใช้ใน `after()` และฟังก์ชันนี้ไม่ throw
 */

import { presignMedia } from "@/lib/s3";

import { GEO_MISS_LABEL, GPS_POOR_M, bangkokTime, mapsUrl, type GeoMissReason, type GeoPoint } from "./trainee-checkin";

const APP_URL = "https://menahr-service.vercel.app";
const TIMEOUT_MS = 5000;
const PHOTO_LINK_SECONDS = 7 * 24 * 60 * 60;

export interface TrainStartNotice {
  requisitionId: string;
  /** เลขที่ใบสมัคร — ปุ่มเปิดแถวในหน้าผู้สมัคร · `""` = ไม่มี */
  ref: string;
  name: string;
  nickname: string;
  position: string;
  plant: string;
  trainer: string;
  /** ฝึกวันที่เท่าไร */
  trainingDay: number;
  date: string;
  startAt: string;
  /** `null` = ลงโดยไม่มีตำแหน่ง (`geoMiss` บอกเหตุ) */
  geo: GeoPoint | null;
  geoMiss: GeoMissReason | null;
  photoKey: string;
}

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const orDash = (v: string) => esc(v.trim()) || "—";

function field(icon: string, label: string, text: string) {
  return { decoratedText: { startIcon: { knownIcon: icon }, topLabel: label, text } };
}

/** `7 ธ.ค. 69` */
function thaiDate(iso: string): string {
  return new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit" }).format(
    new Date(`${iso}T12:00:00+07:00`),
  );
}

const GREEN = { red: 0.05, green: 0.42, blue: 0.36, alpha: 1 };

/**
 * การ์ด cardsV2 — หัว "เริ่มฝึกงาน · วันที่ N" · เซลฟี่เต็มกรอบ · คนฝึก (ชื่อ/แพล้นท์/ครูฝึก) ·
 * ตำแหน่ง + ความแม่นยำ (แย่กว่า `GPS_POOR_M` = สีส้ม) · ปุ่ม Google Maps / เปิดรายชื่อผู้สมัคร
 */
export function buildTrainStartCard(n: TrainStartNotice, photoUrl: string | null) {
  const who = n.nickname ? `${n.name} (${n.nickname})` : n.name;
  const time = `${bangkokTime(n.startAt)} น.`;
  const geo = n.geo;
  const map = geo ? mapsUrl(geo) : null;
  const accuracy = !geo
    ? ""
    : geo.acc > GPS_POOR_M
      ? `<font color="#C2410C">แม่นยำ ±${geo.acc.toLocaleString("en-US")} ม. · ตำแหน่งอาจคลาดเคลื่อน</font>`
      : `<font color="#0F7B5F">แม่นยำ ±${geo.acc.toLocaleString("en-US")} ม.</font>`;
  const candidates = `${APP_URL}/recruitment/admin/candidates${n.ref ? `?ref=${encodeURIComponent(n.ref)}` : ""}`;

  return {
    text: `เริ่มฝึกงาน วันที่ ${n.trainingDay} · ${who} · ${time}`,
    cardsV2: [
      {
        cardId: `train-start-${n.requisitionId}-${n.date}`,
        card: {
          header: {
            title: `เริ่มฝึกงาน · วันที่ ${n.trainingDay}`,
            /* ไม่มีรูปวงกลมที่หัวการ์ด (Bew 7 ธ.ค. 2569) — เซลฟี่ขึ้นเต็มกรอบในส่วนแรกแล้ว */
            subtitle: `${who} · ${thaiDate(n.date)} ${time}`,
          },
          sections: [
            ...(photoUrl
              ? [{ widgets: [{ image: { imageUrl: photoUrl, altText: `เซลฟี่เริ่มฝึก ${who}`, onClick: { openLink: { url: photoUrl } } } }] }]
              : []),
            {
              header: "คนฝึก",
              widgets: [
                field("PERSON", "ชื่อ-นามสกุล", `<b>${orDash(who)}</b>`),
                field("BUS", "ตำแหน่ง · แพล้นท์", `${orDash(n.position)} · ${orDash(n.plant)}`),
                field("MEMBERSHIP", "ครูฝึก", orDash(n.trainer)),
                field("CLOCK", "เวลาเริ่มฝึก", `<b>${time}</b>`),
              ],
            },
            {
              header: "ตำแหน่งตอนลงเวลา",
              widgets: [
                geo && map
                  ? {
                      decoratedText: {
                        startIcon: { knownIcon: "MAP_PIN" },
                        topLabel: "พิกัด GPS",
                        text: `<a href="${map}">${geo.lat.toFixed(6)}, ${geo.lng.toFixed(6)}</a>`,
                        bottomLabel: accuracy,
                        button: { text: "แผนที่", onClick: { openLink: { url: map } } },
                      },
                    }
                  : {
                      decoratedText: {
                        startIcon: { knownIcon: "MAP_PIN" },
                        topLabel: "พิกัด GPS",
                        text: `<font color="#C2410C"><b>ไม่มีตำแหน่ง</b> · ${GEO_MISS_LABEL[n.geoMiss ?? "unavailable"]}</font>`,
                        bottomLabel: "คนขับลงเวลาโดยไม่มี GPS — RC ตรวจสอบ",
                      },
                    },
              ],
            },
            {
              widgets: [
                {
                  buttonList: {
                    buttons: [
                      ...(map ? [{ text: "เปิด Google Maps", color: GREEN, onClick: { openLink: { url: map } } }] : []),
                      { text: "ดูในระบบ", onClick: { openLink: { url: candidates } } },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    ],
  };
}

/** ส่งการ์ดเข้า Google Chat — เงียบเมื่อไม่ได้ตั้ง env · พังก็แค่ log ไม่ throw */
export async function notifyTrainStart(n: TrainStartNotice): Promise<void> {
  const webhook = process.env.RECRUIT_CHAT_WEBHOOK;
  if (!webhook) return;
  try {
    const photoUrl = await presignMedia(n.photoKey, PHOTO_LINK_SECONDS).catch(() => null);
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify(buildTrainStartCard(n, photoUrl)),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error("[train-chat] ส่งไม่ผ่าน", res.status, await res.text().catch(() => ""));
  } catch (err) {
    console.error("[train-chat] ส่งไม่ผ่าน", err);
  }
}
