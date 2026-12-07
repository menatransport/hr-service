import { ObjectId } from "mongodb";

import { hrCol } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { todayInBangkok } from "@/lib/record-case-flow";
import { fullNameOf, nicknameAnswer, readApplicationsWithSnapshot } from "./applications";
import { addDaysISO, type EvalLevel } from "./trainee-eval";
import { normalizeStatus, type ApplicationStatus, type TimelineEntry } from "./types";

/**
 * ฟีดกิจกรรมของหน้าผู้สมัคร (กระดิ่งบนแถบบน — Bew 7 ธ.ค. 2569) · **ฝั่งเซิร์ฟเวอร์เท่านั้น**
 *
 * สามหมวด ช่วง “เมื่อวาน + วันนี้” (เวลาไทย):
 * - `new` ใบสมัครใหม่ (`createdAt`)
 * - `status` เปลี่ยนสถานะ (ไทม์ไลน์ที่ `from` ≠ `to` — ไม่นับตอนส่งใบ / แค่เขียนบันทึก)
 * - `train` เข้างานฝึก · ลงเวลาออก · ส่งประเมิน (`traineeCheckins` + `traineeEvals` จากลิงก์)
 *
 * อ่านแค่ฟิลด์ที่ใช้ · ใบที่ลบข้อมูลแล้ว (PDPA) ไม่ขึ้น · เพดาน `LIMIT` รายการล่าสุด
 */

export type ActivityCat = "new" | "status" | "train";
export type ActivityKind = "new" | "status" | "start" | "finish" | "eval";

export interface ActivityItem {
  id: string;
  cat: ActivityCat;
  kind: ActivityKind;
  at: string;
  /** เลขที่ใบสมัคร — กดแล้วเปิดแถวนั้น (`?ref=`) */
  ref: string;
  name: string;
  nickname: string;
  photoUrl: string | null;
  from: ApplicationStatus | null;
  to: ApplicationStatus | null;
  by: string;
  level: EvalLevel | null;
  rc: boolean;
}

const LIMIT = 150;

type NameDoc = Parameters<typeof fullNameOf>[0];

interface AppLite {
  ref: string;
  status?: string;
  erasedAt?: string;
  createdAt: string;
  timeline?: TimelineEntry[];
  portrait?: { url?: string }[];
}

interface CheckinLite {
  _id: string;
  requisitionId: string;
  applicationId: string;
  date: string;
  source: "self" | "rc";
  startAt: string;
  endAt?: string;
  photoKey?: string;
}

interface EvalLite {
  _id: string;
  requisitionId: string;
  date: string;
  level: EvalLevel;
  submittedAt: string;
}

/** `YYYY-MM-DD` เวลาไทย → ISO UTC ของเที่ยงคืนวันนั้น */
const bangkokMidnight = (iso: string) => new Date(`${iso}T00:00:00+07:00`).toISOString();

export async function listActivity(): Promise<ActivityItem[]> {
  const today = todayInBangkok();
  const yesterday = addDaysISO(today, -1);
  const since = bangkokMidnight(yesterday);

  const [checkinDocs, evalDocs] = await Promise.all([
    (await hrCol<CheckinLite>("traineeCheckins"))
      .find({ date: { $gte: yesterday } }, { projection: { meta: 0, startGeo: 0, endGeo: 0, rc: 0 } })
      .toArray(),
    (await hrCol<EvalLite>("traineeEvals"))
      .find(
        { source: "link", submittedAt: { $gte: since } },
        { projection: { requisitionId: 1, date: 1, level: 1, submittedAt: 1 } },
      )
      .toArray(),
  ]);

  /* ใบประเมินผูกคำขอ ไม่ได้ผูกใบสมัคร — หาใบสมัครจากการลงเวลาของวันเดียวกัน (ประเมินได้หลังลงเวลาเท่านั้น) */
  const checkinOf = new Map(checkinDocs.map((c) => [`${c.requisitionId}:${c.date}`, c]));
  const trainAppIds = checkinDocs.map((c) => c.applicationId).filter((id) => ObjectId.isValid(id));

  const apps = await readApplicationsWithSnapshot<AppLite & NameDoc>(
    [
      {
        $match: {
          $or: [
            { createdAt: { $gte: since } },
            { "timeline.at": { $gte: since } },
            { _id: { $in: trainAppIds.map((id) => new ObjectId(id)) } },
          ],
        },
      },
    ],
    {
      ref: 1,
      status: 1,
      fullName: 1,
      answers: 1,
      erasedAt: 1,
      createdAt: 1,
      timeline: { $filter: { input: { $ifNull: ["$timeline", []] }, cond: { $gte: ["$$this.at", since] } } },
      portrait: {
        $filter: { input: { $ifNull: ["$files", []] }, cond: { $eq: ["$$this.slot", "portrait"] } },
      },
    },
  );

  const out: ActivityItem[] = [];
  const byId = new Map<string, { ref: string; name: string; nickname: string; photoUrl: string | null }>();

  for (const doc of apps) {
    if (doc.erasedAt || doc.status === "withdrawn") continue;
    const person = {
      ref: doc.ref,
      name: fullNameOf(doc),
      nickname: nicknameAnswer(doc),
      photoUrl: doc.portrait?.[0]?.url || null,
    };
    byId.set(doc._id.toHexString(), person);
    const base = { ...person, from: null, to: null, by: "", level: null, rc: false };

    if (doc.createdAt >= since) {
      out.push({ ...base, id: `new:${doc._id}`, cat: "new", kind: "new", at: doc.createdAt, to: "pending_contact" });
    }
    for (const t of doc.timeline ?? []) {
      if (!t.from) continue;
      const from = normalizeStatus(t.from);
      const to = normalizeStatus(t.to);
      if (from === to) continue;
      out.push({ ...base, id: `status:${doc._id}:${t.at}`, cat: "status", kind: "status", at: t.at, from, to, by: t.by });
    }
  }

  for (const c of checkinDocs) {
    const person = byId.get(c.applicationId);
    if (!person) continue;
    const photoUrl = c.photoKey ? mediaUrl(c.photoKey) : person.photoUrl;
    const base = { ...person, photoUrl, from: null, to: null, by: "", level: null, rc: c.source === "rc", cat: "train" as const };
    out.push({ ...base, id: `start:${c._id}`, kind: "start", at: c.startAt });
    if (c.endAt) out.push({ ...base, id: `finish:${c._id}`, kind: "finish", at: c.endAt });
  }

  for (const e of evalDocs) {
    const c = checkinOf.get(`${e.requisitionId}:${e.date}`);
    const person = c ? byId.get(c.applicationId) : undefined;
    if (!c || !person) continue;
    out.push({
      ...person,
      photoUrl: c.photoKey ? mediaUrl(c.photoKey) : person.photoUrl,
      id: `eval:${e._id}`,
      cat: "train",
      kind: "eval",
      at: e.submittedAt,
      from: null,
      to: null,
      by: "",
      level: e.level,
      rc: false,
    });
  }

  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, LIMIT);
}
