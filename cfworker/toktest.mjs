// v129 token buckets: weekly (resets) + permanent (never expires).
// Extracts the real token functions from divya.js and drives them with a
// stub KV. Run: node toktest.mjs
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const a = SRC.indexOf("const TOK = {");
const b = SRC.indexOf("// v73:", a);
if (a < 0 || b < 0) { console.log("toktest: segment not found"); process.exit(1); }
const seg = SRC.slice(a, b);
const istMonth = () => { const d = new Date(Date.now() + 19800000); return d.toISOString().slice(0, 7); };
const appAllowed = () => ({ ok: false });
const F = new Function("istMonth", "appAllowed", seg + "\nreturn { TOK, videoCost, tokBalance, tokSpend, tokRefund, tokCreditPermanent, istWeek };")(istMonth, appAllowed);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } }
let pass = 0, fail = 0;
const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
// migration: no records -> weekly full, permanent 0
{ const env = { KV: new KV() }; const bal = await F.tokBalance(env, "u1"); ck("migration fresh weekly full", bal.weekLeft === F.TOK.WEEKLY_FREE); ck("migration fresh permanent 0", bal.permanent === 0 && bal.weekly.left === bal.weekLeft); }
// migration: existing pool is the permanent balance at its real value
{ const env = { KV: new KV() }; await env.KV.put("tokp:u2", "12345"); const bal = await F.tokBalance(env, "u2"); ck("migration pool->permanent", bal.permanent === 12345); }
// reset: last week's spend does not reduce this week
{ const env = { KV: new KV() }; await env.KV.put("tokw:u3:2000-01-03", "499000"); const bal = await F.tokBalance(env, "u3"); ck("weekly reset", bal.weekLeft === F.TOK.WEEKLY_FREE); }
// spend order: weekly first, then permanent (split), refund returns buckets
{ const env = { KV: new KV() }; const wk = F.istWeek(); await env.KV.put(`tokw:u4:${wk}`, String(F.TOK.WEEKLY_FREE - 1000)); await env.KV.put("tokp:u4", "5000");
  const r = await F.tokSpend(env, "u4", 3000); ck("spend split ok", r.ok && r.via === "split" && r.split.weekly === 1000 && r.split.pool === 2000);
  let bal = await F.tokBalance(env, "u4"); ck("spend order buckets", bal.weekLeft === 0 && bal.permanent === 3000);
  const ok = await F.tokRefund(env, "u4", r, 3000); bal = await F.tokBalance(env, "u4"); ck("refund bucket", ok && bal.weekLeft === 1000 && bal.permanent === 5000); }
// credit permanent only via explicit credit call
{ const env = { KV: new KV() }; await F.tokCreditPermanent(env, "u5", 777); const bal = await F.tokBalance(env, "u5"); ck("credit permanent", bal.permanent === 777); ck("credit zero no-op", (await F.tokCreditPermanent(env, "u5", 0)) === false); }
// insufficient total refuses without touching buckets
{ const env = { KV: new KV() }; const wk = F.istWeek(); await env.KV.put(`tokw:u6:${wk}`, String(F.TOK.WEEKLY_FREE)); const r = await F.tokSpend(env, "u6", 100); ck("insufficient refuses", !r.ok); const bal = await F.tokBalance(env, "u6"); ck("insufficient untouched", bal.permanent === 0 && bal.weekLeft === 0); }
// dec20 Love long: free tier 10 lakh must cover a 10-min video exactly
ck("free tier 10 lakh", F.TOK.WEEKLY_FREE === 1000000);
ck("10-min video fits free tier", F.videoCost(10) <= F.TOK.WEEKLY_FREE);
{ const env = { KV: new KV() }; const r = await F.tokSpend(env, "u7", F.videoCost(10)); ck("fresh free user can start 10-min", r.ok); }
console.log(`toktest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
