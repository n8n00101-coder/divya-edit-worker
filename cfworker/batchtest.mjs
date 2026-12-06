// v182 batches + Allow notifications + permanent plan tokens.
// Extracts the real batch/token code from divya.js with stub deps.
// Run: node batchtest.mjs
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
class KV {
  constructor() { this.m = new Map(); }
  async get(k) { return this.m.has(k) ? this.m.get(k) : null; }
  async put(k, v) { this.m.set(k, String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix }) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }
}
// ---- batch block ----
const ba = SRC.indexOf("const MODEL_FIRST_BATCH");
const bb = SRC.indexOf("async function autoLogRead", ba);
ck("batch segment found", ba > 0 && bb > ba);
const seg = SRC.slice(ba, bb);
const parseRec = v => { try { return JSON.parse(v || "null"); } catch { return null; } };
const B = new Function("parseRec", "chatModelCount", "serversList", "maybeAutoCheck", "serversProvision", "usageAnalysis", "keyHealthCheck", "AUTO_PROVIDERS", "tokBalance", "TOK",
  seg + "\nreturn { MODEL_FIRST_BATCH, MODEL_BATCH_STEP, SERVER_FIRST_CAP, ALLOW_NOTIF_TTL_MS, modelNeedAnalysis, serverNeedAnalysis, allowNotifExpired, allowNotifCreate, notifsGet, notifsPut, modelTargetGet, allowChatHandle };")(
  parseRec,
  async () => ({ count: 22 }),
  async () => ({ servers: [1, 2, 3, 4, 5], max: 5 }),
  async () => ({ action: "provisioning" }),
  async () => ({ ok: true }),
  async () => ({ usagePct: 80, limited: [], invalid: [], videosWeek: 6 }),
  async () => ({}),
  [],
  async () => ({ week: 500000, weekSpent: 400000, weekLeft: 100000, videosWeek: 6 }),
  { WEEKLY_FREE: 500000 });
ck("first batch 22", B.MODEL_FIRST_BATCH === 22 && B.MODEL_BATCH_STEP === 10 && B.SERVER_FIRST_CAP === 5);
ck("notif ttl 3 days", B.ALLOW_NOTIF_TTL_MS === 3 * 86400000);
ck("model under batch provisions", B.modelNeedAnalysis({ count: 21, target: 22, usagePct: 90 }).provision === true);
ck("model at 22 light usage enough", B.modelNeedAnalysis({ count: 22, target: 22, usagePct: 50, limited: 0, invalid: 0, videosWeek: 1 }).needed === false);
const mn = B.modelNeedAnalysis({ count: 22, target: 22, usagePct: 70 });
ck("model at 22 heavy needs +10", mn.needed === true && mn.nextTarget === 32);
ck("model at 32 limited needs 42", B.modelNeedAnalysis({ count: 32, target: 32, limited: 2 }).nextTarget === 42);
ck("server under cap provisions", B.serverNeedAnalysis({ backups: 4, cap: 5, usagePct: 90 }).provision === true);
ck("server at cap light enough", B.serverNeedAnalysis({ backups: 5, cap: 5, usagePct: 50, videosWeek: 1 }).needed === false);
ck("server extra 3", B.serverNeedAnalysis({ backups: 5, cap: 5, usagePct: 70 }).extra === 3);
ck("server extra 4", B.serverNeedAnalysis({ backups: 5, cap: 5, usagePct: 85 }).extra === 4);
ck("server extra 5", B.serverNeedAnalysis({ backups: 5, cap: 5, usagePct: 95 }).extra === 5);
ck("server extra 5 videos", B.serverNeedAnalysis({ backups: 5, cap: 5, usagePct: 10, videosWeek: 10 }).extra === 5);
ck("expiry past", B.allowNotifExpired({ status: "pending", expiresAt: Date.now() - 1 }) === true);
ck("expiry future", B.allowNotifExpired({ status: "pending", expiresAt: Date.now() + 1000 }) === false);
ck("expiry allowed not pending", B.allowNotifExpired({ status: "allowed", expiresAt: Date.now() + 1000 }) === true);
// re-arm after expiry + grant in chat
{
  const env = { KV: new KV() }; const u = { n: "u1", acct: { email: "a@b.c" } };
  await env.KV.put("notifs:u1", JSON.stringify([{ id: "old1", kind: "models", status: "expired", createdAt: 1, expiresAt: 2, count: 22, target: 22, nextTarget: 32 }]));
  const r = await B.allowChatHandle(env, u, "malli allow adugu, nenu allow chestha", "te");
  ck("rearm replies with allow action", !!r && r.action && r.action.type === "allow" && /malli aduguthunna/.test(r.reply));
  const list = await B.notifsGet(env, "u1");
  const pend = list.filter(x => x.status === "pending");
  ck("rearm creates one fresh pending", pend.length === 1 && pend[0].expiresAt > Date.now() + 2.9 * 86400000);
  const g = await B.allowChatHandle(env, u, "allow chestha", "te");
  ck("chat grant applies", !!g && /Allow vachindhi/.test(g.reply));
  ck("chat grant target 32", (await B.modelTargetGet(env, "u1")).target === 32);
}
// dismissed re-arm
{
  const env = { KV: new KV() }; const u = { n: "u2", acct: { email: "a@b.c" } };
  await env.KV.put("notifs:u2", JSON.stringify([{ id: "old2", kind: "servers", status: "dismissed", createdAt: 1, expiresAt: Date.now() + 1000, backups: 5, cap: 5, extra: 4 }]));
  const r = await B.allowChatHandle(env, u, "malli allow adugu", "en");
  ck("dismissed rearm presents allow", !!r && r.action && r.action.kind === "servers");
}
// bare Cheyu never becomes a batch Allow
{
  const env = { KV: new KV() }; const u = { n: "u3", acct: { email: "a@b.c" } };
  await env.KV.put("notifs:u3", JSON.stringify([{ id: "p1", kind: "models", status: "pending", createdAt: 1, expiresAt: Date.now() + 86400000, nextTarget: 32 }]));
  ck("bare Cheyu not batch allow", (await B.allowChatHandle(env, u, "Cheyu", "te")) === null);
}
// ---- permanent plan tokens ----
const ta = SRC.indexOf("const TOK = {");
const tb = SRC.indexOf("// v73:", ta);
ck("token segment found", ta > 0 && tb > ta);
const F = new Function("istMonth", "appAllowed", SRC.slice(ta, tb) + "\nreturn { TOK, PLANS, tokBalance, tokSpend, tokRefund, tokCreditPermanent, istWeek };")(() => "2026-12", () => ({ ok: false }));
ck("plans one-time permanent shape", F.PLANS.starter.price === 29 && F.PLANS.starter.tokens === 2000000 && F.PLANS.starter.permanent === true && !("monthly" in F.PLANS.starter) && !("grant" in F.PLANS.starter));
{
  const env = { KV: new KV() };
  await F.tokCreditPermanent(env, "u5", F.PLANS.starter.tokens); // plan purchase credit path
  let bal = await F.tokBalance(env, "u5");
  ck("plan purchase credits permanent", bal.permanent === 2000000);
  const r = await F.tokSpend(env, "u5", 100000); // weekly covers first
  bal = await F.tokBalance(env, "u5");
  ck("permanent untouched while weekly covers", bal.permanent === 2000000 && bal.weekLeft === F.TOK.WEEKLY_FREE - 100000);
  await env.KV.put(`tokw:u5:${F.istWeek()}`, String(F.TOK.WEEKLY_FREE));
  const r2 = await F.tokSpend(env, "u5", 50000);
  bal = await F.tokBalance(env, "u5");
  ck("permanent decreases only when used", bal.permanent === 1950000);
  await F.tokRefund(env, "u5", r2, 50000);
  bal = await F.tokBalance(env, "u5");
  ck("refund restores permanent", bal.permanent === 2000000);
}
{ // legacy plan bucket migrates to permanent, never expires
  const env = { KV: new KV() };
  await env.KV.put("tokp:u6", "1000"); await env.KV.put("tokplan:u6:2026-11", "5000");
  const bal = await F.tokBalance(env, "u6");
  ck("legacy plan migrates permanent", bal.permanent === 6000 && (await env.KV.get("tokplan:u6:2026-11")) === null);
  const bal2 = await F.tokBalance(env, "u6");
  ck("migration stable", bal2.permanent === 6000);
}
// ---- no month/period wording in plan surfaces ----
ck("worker no monthly plan field", !/monthly:|voice_monthly|period: "week"/.test(SRC));
ck("app no /month plan text", !/tokens \/|\/ month|p\.monthly|p\.grant/.test(APP));
ck("app plan permanent text", /oneTimeT/.test(APP) && /permTokT/.test(APP));
// ---- v193: Allow -> models actually add ----
// The cron path must advance an over-budget pause instead of
// returning "already-running" forever, and a fresh Allow (force)
// retries recently-failed providers past the 24h cooldown.
ck("v193 pause advance on auto path", /setupPauseSkip\(env, n, chain\)\.catch/.test(SRC) && /chainNow/.test(SRC));
ck("v193 force retries failed providers", /filter\(id => force \|\| !failedRecently\(id\)\)/.test(SRC));
ck("v193 ai-video plural + ai-tho detection", /ai\\s\*videos\?/.test(SRC) && /aiVideoOrder/.test(SRC));
ck("v193 ai-video complaint honest state", /ai videos kuda cheytledhu/.test(SRC));
// ---- v195: captcha park, tab isolation, phone guide ----
ck("v195 captcha park not stall", /parked: true, job: chain\.current/.test(SRC) && /v195 unpark/.test(SRC) && /parkedIds\.length/.test(SRC));
ck("v195 tab-scoped history", /histKey = \(user, conv\)/.test(SRC) && /conv: convId\(\)/.test(APP));
ck("v195 phone guide exact steps", /phoneControlGuideReply/.test(SRC) && /Display over other apps/.test(SRC));
ck("v195 phone blocker replaces claim", /blockedKey/.test(APP) && /tChat\(p\.blockedKey, text\)/.test(APP));
console.log(`batchtest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
