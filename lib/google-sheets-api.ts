import { createSign } from "node:crypto";

/**
 * อ่าน Google Sheet ที่ **ไม่ได้เปิดแชร์สาธารณะ** ผ่าน service account — **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 * (ชีตสาธารณะใช้ `fetchGoogleSheetXlsx()` ใน `lib/google-sheet.ts` ได้เลย)
 *
 * key = `GOOGLE_SERVICE_ACCOUNT_JSON` (JSON ทั้งก้อนของ service account) · บน backend คือ
 * `HR_GOOGLE_SERVICE_ACCOUNT_JSON` ซึ่ง `services/hr/index.ts` ยืมของ WMS มาให้ถ้าไม่ได้ตั้ง
 * เจ้าของชีตต้องแชร์ชีตให้อีเมล service account เป็น “ผู้มีสิทธิ์อ่าน” ก่อน
 *
 * เซ็น JWT เองด้วย node:crypto แบบเดียวกับ mena-wms `lib/google-sheets.ts` — ไม่ต้องลง googleapis
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_URL = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

type ServiceAccount = { client_email: string; private_key: string };

export class GoogleSheetAccessError extends Error {}

function serviceAccount(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new GoogleSheetAccessError("ยังไม่ได้ตั้ง service account ของ Google (GOOGLE_SERVICE_ACCOUNT_JSON)");
  const j = JSON.parse(raw) as Partial<ServiceAccount>;
  if (!j.client_email || !j.private_key) throw new GoogleSheetAccessError("service account ของ Google ไม่ครบ (client_email/private_key)");
  return { client_email: j.client_email, private_key: j.private_key };
}

/** อีเมลที่เจ้าของชีตต้องแชร์ให้ — ไม่มี key = `""` */
export function serviceAccountEmail(): string {
  try {
    return serviceAccount().client_email;
  } catch {
    return "";
  }
}

const b64url = (s: string) => Buffer.from(s).toString("base64url");

/* token อายุ 1 ชม. — ต่อก่อนหมด 5 นาที */
let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 300 > now) return cached.token;
  const sa = serviceAccount();
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${claims}`);
  const jwt = `${head}.${claims}.${signer.sign(sa.private_key, "base64url")}`;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new GoogleSheetAccessError(`ขอ token Google ไม่ได้ (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cached = { token: data.access_token, exp: now + (Number(data.expires_in) || 3600) };
  return cached.token;
}

export type SheetCell = string | number | boolean | null;

/**
 * ค่าดิบของช่วงเซลล์ (`"DataLog!A3:AU"`) — ตัวเลข/วันที่เป็นตัวเลข (วันที่ = serial แบบ Excel ดู `serialToISO`)
 * แถวท้ายที่ว่างถูกตัดออก และแต่ละแถวยาวไม่เท่ากัน
 */
export async function readSheetValues(sheetId: string, range: string): Promise<SheetCell[][]> {
  const token = await accessToken();
  const qs = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" });
  const res = await fetch(`${SHEETS_URL}/${sheetId}/values/${encodeURIComponent(range)}?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 403 || res.status === 404)
    throw new GoogleSheetAccessError(`service account ยังไม่มีสิทธิ์อ่านชีต — แชร์ชีตให้ ${serviceAccountEmail() || "service account"} (ผู้มีสิทธิ์อ่าน)`);
  if (!res.ok) throw new GoogleSheetAccessError(`อ่าน Google Sheet ไม่ได้ (${res.status})`);
  return ((await res.json()) as { values?: SheetCell[][] }).values ?? [];
}

/** serial วันที่ของชีต (นับจาก 30 ธ.ค. 1899) → `YYYY-MM-DD` */
export function serialToISO(v: SheetCell): string {
  if (typeof v === "number" && v > 20000 && v < 80000)
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "";
}
