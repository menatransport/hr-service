import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { API_RULES, apiRuleOf } from "./api-map";
import { gateIds } from "./model";

const ROOT = path.join(process.cwd(), "app", "api");
const routes = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
  .filter((f) => path.basename(f) === "route.ts")
  .flatMap((f) => {
    const src = readFileSync(path.join(ROOT, f), "utf8");
    const url = `/api/${path.dirname(f).split(path.sep).join("/").replace(/\[[^\]]+\]/g, "x1")}`;
    return [...src.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => ({ method: m[1], url }));
  });

test("ทุก route ทุก method มีสิทธิ์กำกับ", () => {
  assert.ok(routes.length > 100);
  assert.deepEqual(routes.filter((r) => !apiRuleOf(r.method, r.url)), []);
});

test("ทุกกฎมี route ใช้จริง — กฎค้างหรือถูกกฎบนบังต้องลบ", () => {
  const used = new Set(routes.map((r) => apiRuleOf(r.method, r.url)!.rule));
  assert.deepEqual(API_RULES.map((r) => r.rule).filter((r) => !used.has(r)), []);
});

test("สิทธิ์ในตารางเป็น id ที่ระบบรู้จัก", () => {
  const known = new Set(gateIds());
  assert.deepEqual(API_RULES.flatMap((r) => (typeof r.need === "string" ? [] : r.need)).filter((id) => !known.has(id)), []);
});

test("คำสั่งเขียนต้องใช้ระดับแก้ไขขึ้นไป — ยกเว้นที่ตั้งใจ", () => {
  const ok = new Set(["* api-keys/**", "POST uploads", "* drivers/exit-interviews/**", "* drivers/*/exit-interview", "POST drivers/export", "POST recruitment/applications/export"]);
  const loose = routes
    .filter((r) => r.method !== "GET")
    .map((r) => apiRuleOf(r.method, r.url)!)
    .filter((r) => typeof r.need !== "string" && !ok.has(r.rule) && !r.need.every((id) => /:(edit|manage)$/.test(id)));
  assert.deepEqual(loose, []);
});

test("กฎเฉพาะเส้นชนะกฎรวม", () => {
  assert.equal(apiRuleOf("GET", "/api/drivers/exits")?.need, "login");
  assert.deepEqual(apiRuleOf("PATCH", "/api/drivers/D1")?.need, ["registry:edit"]);
  assert.deepEqual(apiRuleOf("GET", "/api/drivers/D1/exit-interview")?.need, ["exit-interview"]);
  assert.equal(apiRuleOf("POST", "/api/recruitment/public/train/me")?.need, "public");
  assert.equal(apiRuleOf("GET", "/api/nope"), undefined);
  assert.equal(apiRuleOf("GET", "/api/%63ases")?.rule, apiRuleOf("GET", "/api/cases")?.rule);
  assert.equal(apiRuleOf("HEAD", "/api/cases")?.rule, apiRuleOf("GET", "/api/cases")?.rule);
  assert.equal(apiRuleOf("GET", "/api/cases/a%2Fb")?.rule, apiRuleOf("GET", "/api/cases/a")?.rule);
  assert.equal(apiRuleOf("GET", "/api/%E0%A4%A"), undefined);
});
