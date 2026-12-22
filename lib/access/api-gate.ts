import "server-only";

import { readSessionUser } from "../auth/session";
import { hrCol } from "../db";
import { canAccessMenu } from "../menu-permissions";
import { apiRuleOf, type ApiRule } from "./api-map";

/**
 * ด่านสิทธิ์กลางของ `/api/**` — เรียกจาก `services/hr/gate.ts` ใน mena-backend-services ที่เดียว
 * (หลังด่านล็อกอิน/API key เดิม · ไฟล์นี้จึงถูกระบุเป็นจุดเริ่มเพิ่มใน `services/hr/scripts/sync.mjs`)
 *
 * `ACCESS_API_GATE`: `log` (ค่าเริ่มต้น) = จดว่าใครจะถูกกั้น แต่ปล่อยผ่านและไม่หน่วงคำขอ ·
 * `enforce` = กั้นจริง · `off` = ปิด
 */

interface DenialDoc {
  _id: string;
  rule: string;
  path: string;
  /** `null` = ไม่ล็อกอินและไม่มี API key */
  employeeId: string | null;
  /** ตัวล่าสุด ใช้หาว่าเป็นระบบไหน — เก็บเฉพาะคำขอที่ไม่ล็อกอิน */
  agent: string | null;
  count: number;
  firstAt: string;
  lastAt: string;
}

type Denial = { status: 401 | 403; error: string };
type Input = { method: string; pathname: string; userAgent?: string };

/** คนนอกตั้ง User-Agent เองได้ — จัดเข้ากลุ่มที่รู้จักก่อนใช้เป็นคีย์ จำนวนแถวจึงไม่โตตามค่าที่ส่งมา */
const AGENTS = ["google-apps-script", "postmanruntime", "python", "axios", "node", "curl", "okhttp", "go-http-client", "java", "powershell", "mozilla"];
const agentGroup = (agent: string) => AGENTS.find((name) => agent.toLowerCase().includes(name)) ?? "other";

/** เส้นที่ไม่อยู่ในตาราง — `need` ว่าง = ไม่มีใครผ่าน (ลืมลงตาราง = เห็นในบันทึก ไม่ใช่เปิดโล่ง) */
const NO_RULE: ApiRule = { rule: "ไม่อยู่ในตาราง", need: [] };

async function check(rule: ApiRule): Promise<{ denial: Denial; employeeId: string | null } | null> {
  if (rule.need === "public") return null;
  const user = await readSessionUser();
  if (!user) {
    return { denial: { status: 401, error: "หมดเวลาการเข้าสู่ระบบ — กรุณาเข้าสู่ระบบใหม่อีกครั้ง" }, employeeId: null };
  }
  if (rule.need === "login") return null;
  for (const id of rule.need) if (await canAccessMenu(id)) return null;
  return { denial: { status: 403, error: "คุณไม่มีสิทธิ์ทำรายการนี้ — ติดต่อผู้ดูแลระบบ HR" }, employeeId: user.employeeId };
}

async function record(input: Input, rule: ApiRule, employeeId: string | null) {
  const at = new Date().toISOString();
  const agent = employeeId ? null : (input.userAgent ?? "").slice(0, 120);
  const col = await hrCol<DenialDoc>("accessApiLog");
  await col.updateOne(
    { _id: `${input.method} ${rule.rule}|${employeeId ?? `? ${agentGroup(agent ?? "")}`}` },
    {
      $inc: { count: 1 },
      $set: { path: input.pathname.slice(0, 200), agent, lastAt: at },
      $setOnInsert: { rule: rule.rule, employeeId, firstAt: at },
    },
    { upsert: true },
  );
}

/** `null` = ผ่าน */
export async function apiAccessDenied(input: Input): Promise<Denial | null> {
  const mode = process.env.ACCESS_API_GATE ?? "log";
  const rule = apiRuleOf(input.method, input.pathname) ?? NO_RULE;
  if (mode === "off" || rule.need === "public" || input.pathname.startsWith("/api/media/")) return null;

  const run = async () => {
    const hit = await check(rule);
    if (hit) await record(input, rule, hit.employeeId).catch((err) => console.warn("[access-gate] จดไม่สำเร็จ —", err));
    return hit?.denial ?? null;
  };
  if (mode === "enforce") return run();
  void run().catch((err) => console.warn("[access-gate] ตรวจไม่สำเร็จ —", err));
  return null;
}
