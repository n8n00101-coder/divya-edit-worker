// Auth reset routing + code honesty (Ajju 2026-12-05): email identity ->
// email code; phone identity -> WhatsApp to that verified phone only;
// "sent" only on real Meta acceptance; correct fresh code verifies.
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = (start, end) => { const i = SRC.indexOf(start); const j = SRC.indexOf(end, i); if (i < 0 || j < 0) { console.log("authtest: segment not found", start); process.exit(1); } return SRC.slice(i, j); };
const code = grab("function appNum", "function appAllowed")
  + grab("const PW_ITER", "async function acctPrivate");
const parseRec = s => { try { return JSON.parse(s); } catch { return null; } };
const appJson = (req, obj, status = 200) => ({ obj, status });
const appAllowed = () => ({ owner: false });
const openKey = async () => "";
let sayImpl = async () => ({ ok: true, clone() { return { json: async () => ({ messages: [{ id: "wamid.test" }] }) }; } });
const say = (...a) => sayImpl(...a);
const { acctResetPhones, codeCheck, sendPhoneCode, acctPublic } = new Function("parseRec", "appJson", "appAllowed", "openKey", "say", code + "\nreturn { acctResetPhones, codeCheck, sendPhoneCode, acctPublic };")(parseRec, appJson, appAllowed, openKey, say);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } }
let pass = 0, fail = 0; const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
const req = { headers: { get: () => "1.2.3.4" } };
// --- reset phones: own verified + pending only, never linked-set numbers
{ const env = { KV: new KV() }; await env.KV.put("link:u_a2", JSON.stringify(["u_a2", "917993610173"]));
  const r = await acctResetPhones(env, { uid: "a2", phone: "919951950173", pphone: "917777777777" });
  ck("own phones only", r.length === 2 && r[0] === "919951950173" && r[1] === "917777777777" && !r.includes("917993610173")); }
{ const env = { KV: new KV() }; const r = await acctResetPhones(env, { uid: "a5", phone: "", pphone: "" }); ck("no phones", r.length === 0); }
// --- codeCheck: correct verifies, wrong/exhausted/expired honest
{ const env = { KV: new KV() }; await env.KV.put("pwr:u1", JSON.stringify({ phone: "919999999999", code: "123456", tries: 0, exp: Date.now() + 600000 }));
  const c = await codeCheck(env, "pwr:u1", "123456"); ck("correct code verifies", c.ok && c.phone === "919999999999"); }
{ const env = { KV: new KV() }; const exp = Date.now() + 600000; await env.KV.put("pwr:u1", JSON.stringify({ phone: "919999999999", code: "123456", tries: 0, exp }));
  let c = await codeCheck(env, "pwr:u1", "000000"); const rec = JSON.parse(await env.KV.get("pwr:u1"));
  ck("wrong code rejected, expiry preserved", !c.ok && !c.expired && rec.exp === exp && rec.tries === 1);
  for (let i = 0; i < 4; i++) c = await codeCheck(env, "pwr:u1", "000000");
  ck("5th wrong try exhausts", !c.ok && c.exhausted === true && !(await env.KV.get("pwr:u1"))); }
{ const env = { KV: new KV() }; await env.KV.put("pwr:u1", JSON.stringify({ phone: "919999999999", code: "123456", tries: 0, exp: Date.now() - 1000 }));
  const c = await codeCheck(env, "pwr:u1", "123456"); ck("expired code honest", !c.ok && c.expired === true); }
// --- sendPhoneCode honesty
{ const env = { KV: new KV(), WA_LIVE: "1" }; sayImpl = async () => ({ ok: false, status: 400 });
  const r = await sendPhoneCode(env, "u1", "919999999999", "reset", true);
  ck("meta reject: not sent, code+cooldown cleared", !r.ok && !(await env.KV.get("pwr:u1")) && !(await env.KV.get("pcool:919999999999"))); }
{ const env = { KV: new KV(), WA_LIVE: "1" }; sayImpl = async () => ({ ok: true, clone() { return { json: async () => ({}) }; } });
  const r = await sendPhoneCode(env, "u1", "919999999999", "reset", true);
  ck("200 without message id: not sent", !r.ok && !(await env.KV.get("pwr:u1"))); }
{ const env = { KV: new KV(), WA_LIVE: "1" }; sayImpl = async () => ({ ok: true, clone() { return { json: async () => ({ messages: [{ id: "wamid.x" }] }) }; } });
  const r = await sendPhoneCode(env, "u1", "919999999999", "reset", true);
  ck("accepted: sent + code stored", r.ok && r.status === "sent" && !!(await env.KV.get("pwr:u1")));
  const r2 = await sendPhoneCode(env, "u1", "919999999999", "reset", true);
  ck("cooldown: earlier code still valid", r2.ok && r2.status === "cooldown"); }
// --- routing: email identity never silently WhatsApps
{ const env = { KV: new KV(), WA_LIVE: "1" };
  await env.KV.put("acct:u9", JSON.stringify({ uid: "u9", name: "T", email: "t@example.com", phone: "919999999999", pphone: "", pw: "x", pwv: 1 }));
  await env.KV.put("em:t@example.com", "u9"); await env.KV.put("ph:919999999999", "u9");
  let waSent = 0; sayImpl = async () => { waSent++; return { ok: true, clone() { return { json: async () => ({ messages: [{ id: "wamid.x" }] }) }; } }; };
  const r = await acctPublic(req, env, "auth/forgot", { id: "t@example.com", lang: "en" });
  ck("email ident + no mail channel: honest fail, WA offered, nothing sent", !r.obj.ok && r.obj.email_failed === true && r.obj.wa_available === true && waSent === 0 && !(await env.KV.get("pwr:u9")));
  const r2 = await acctPublic(req, env, "auth/forgot", { id: "t@example.com", channel: "wa", lang: "en" });
  ck("explicit WA fallback sends to own verified phone", r2.obj.ok && r2.obj.channel === "wa" && waSent === 1 && !!(await env.KV.get("pwr:u9")));
  const code = JSON.parse(await env.KV.get("pwr:u9")).code;
  const r3 = await acctPublic(req, env, "auth/reset", { id: "t@example.com", channel: "wa", code, password: "newpassword1", lang: "en" });
  ck("fresh WA code resets password", r3.obj.ok === true); }
{ const env = { KV: new KV(), WA_LIVE: "1" };
  await env.KV.put("acct:u8", JSON.stringify({ uid: "u8", name: "T", email: "p@example.com", phone: "918888888888", pphone: "", pw: "x", pwv: 1 }));
  await env.KV.put("em:p@example.com", "u8"); await env.KV.put("ph:918888888888", "u8");
  const r = await acctPublic(req, env, "auth/forgot", { id: "918888888888", lang: "en" });
  ck("phone ident routes WhatsApp", r.obj.ok && r.obj.channel === "wa"); }
{ const env = { KV: new KV() };
  await env.KV.put("acct:u7", JSON.stringify({ uid: "u7", name: "T", email: "e@example.com", phone: "", pphone: "", pw: "x", pwv: 1 }));
  await env.KV.put("em:e@example.com", "u7");
  const r = await acctPublic(req, env, "auth/forgot", { id: "e@example.com", lang: "en" });
  ck("email-only + no channel: honest no_channel, no sent claim", !r.obj.ok && r.obj.no_channel === true && r.obj.sent !== true); }
console.log(`authtest: ${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
