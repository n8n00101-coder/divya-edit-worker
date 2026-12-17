// Security sweep rig (2026-12-05): admin gate, cross-account isolation,
// key-material absence, chat redaction, XSS escaping, rate limits,
// defensive-wall log/alert, email-code cooldown, webhook/CSP wiring.
// Extracts real functions from divya.js + app/app.js. Run: node securitytest.mjs
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
let pass = 0, fail = 0; const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const grab = (start, end) => { const i = SRC.indexOf(start); const j = SRC.indexOf(end, i); if (i < 0 || j < 0) { console.log("segment missing:", start); process.exit(1); } return SRC.slice(i, j); };
class KV { constructor() { this.m = new Map(); this.puts = 0; } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.puts++; this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } async list({ prefix }) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } }
const parseRec = s => { try { return JSON.parse(s); } catch { return null; } };
const appAllowed = (env, n) => ({ ok: true, owner: n === "917993610173" });
let alerts = [];
const waSendText = async (env, to, text) => { alerts.push({ to, text }); return { ok: true }; };
const helpers =
  grab("function appNum", "function appAllowed") +
  grab("const ADMIN_PHONES", "function appSys") +
  grab("const _rl = new Map();", "const _readCache") +
  grab("async function secEvent", "const _readCache") +
  grab("async function appAuth", "// R30:") +
  grab("const CHAT_KEY_RX", "function extractChatModelKey") +
  grab("async function sendEmailCode", "// The ONE place an email provider") +
  grab("async function payOrderStatus", "async function payRefund");
const acctGet = async (env, uid) => uid ? JSON.parse((await env.KV.get(`acct:${uid}`)) || "null") : null;
let mailSent = 0;
const sendMailChannel = async () => { mailSent++; return { ok: true }; };
const cfCfgFor = async () => ({ configured: false }), payCfgFor = async () => ({ configured: false }), tokCreditPermanent = async () => {};
const F = new Function("parseRec", "appAllowed", "waSendText", "acctGet", "sendMailChannel", "cfCfgFor", "payCfgFor", "tokCreditPermanent",
  helpers + "\nreturn { isAdminUser, isAdminLinked, appAuth, rlCheck, redactKeys, redactSecrets, secEvent, sendEmailCode, payOrderStatus };")(
  parseRec, appAllowed, waSendText, acctGet, sendMailChannel, cfCfgFor, payCfgFor, tokCreditPermanent);
const req = tok => ({ headers: { get: h => h === "authorization" ? "Bearer " + tok : null } });

// --- 3. Auth/session: admin only from signed-in identity; cross-account ---
{
  const env = { KV: new KV() };
  await env.KV.put("acct:ua", JSON.stringify({ uid: "ua", name: "A", email: "a@example.com", phone: "919111111111", pwv: 1 }));
  await env.KV.put("acct:ub", JSON.stringify({ uid: "ub", name: "B", email: "b@example.com", phone: "919222222222", pwv: 1 }));
  await env.KV.put("sess:" + "a".repeat(48), "a:ua:1"); await env.KV.put("sess:" + "b".repeat(48), "a:ub:1");
  await env.KV.put("sess:" + "c".repeat(48), "a:ua:0"); // stale pwv (password changed)
  const uA = await F.appAuth(env, req("a".repeat(48))), uB = await F.appAuth(env, req("b".repeat(48)));
  ck("session A resolves A", uA && uA.n === "919111111111" && uA.acct.uid === "ua");
  ck("session B resolves B", uB && uB.n === "919222222222");
  ck("stale pwv session rejected (expiry/revocation)", (await F.appAuth(env, req("c".repeat(48)))) === null);
  ck("garbage token rejected", (await F.appAuth(env, req("xyz"))) === null);
  ck("missing session rejected", (await F.appAuth(env, req("d".repeat(48)))) === null);
  ck("normal user A not admin", (await F.isAdminLinked(env, uA)) === false);
  ck("normal user B not admin", (await F.isAdminLinked(env, uB)) === false);
  ck("client-flag shape cannot mint admin", F.isAdminUser({ n: "u_x", admin: true, acct: { phone: "9999999999", email: "x@y.z" } }) === false);
  ck("admin email identity is admin", F.isAdminUser({ n: "u_y", acct: { phone: "", email: "aaha04671@gmail.com" } }) === true);
  // cross-account: B cannot read A's payment order
  await env.KV.put("payorder:oA", JSON.stringify({ n: "919111111111", status: "paid", amount: 19, tokens: 100 }));
  ck("cross-account order blocked", (await F.payOrderStatus(env, "919222222222", "oA")).ok === false);
  ck("own order readable", (await F.payOrderStatus(env, "919111111111", "oA")).ok === true);
}
// --- 1. Defensive wall: log (account/IP/time) + throttled admin alert ---
{
  const env = { KV: new KV() }; alerts = [];
  await F.secEvent(env, "admin_probe", "919222222222", "1.2.3.4", "admin/users");
  await F.secEvent(env, "admin_probe", "919222222222", "1.2.3.4", "admin/orders");
  const logs = [...env.KV.m.keys()].filter(k => k.startsWith("seclog:"));
  ck("wall logs both events", logs.length === 2);
  const rec = JSON.parse(env.KV.m.get(logs[0]));
  ck("log records account/IP/time/kind", rec.acct === "919222222222" && rec.ip === "1.2.3.4" && rec.at > 0 && rec.kind === "admin_probe");
  ck("admin alerted once (throttled)", alerts.length === 1 && alerts[0].to === "917993610173");
  ck("wall wired at admin 403s", SRC.includes('secEvent(env, "admin_probe"') && SRC.includes('secEvent(env, "admin_probe_paykeys"') && SRC.includes('secEvent(env, "auth_lockout"'));
}
// --- 2. Secrets: redaction of every key shape, all occurrences ---
{
  const k1 = "gsk_" + "A".repeat(24), k2 = "sk-or-v1-" + "B".repeat(24), k3 = "rzp_live_" + "C".repeat(14), k4 = "ghp_" + "D".repeat(24);
  const out = F.redactKeys(`my keys ${k1} and ${k2} pay ${k3} gh ${k4} ok`);
  ck("all pasted keys redacted", ![k1, k2, k3, k4].some(k => out.includes(k)) && out.includes("••••••"));
  const pem = F.redactKeys("-----BEGIN PRIVATE KEY-----\nSECRETBYTES\n-----END PRIVATE KEY-----");
  ck("private key block redacted", !pem.includes("SECRETBYTES"));
  ck("normal text untouched", F.redactKeys("video cheyyi please") === "video cheyyi please");
  ck("password offers redacted", !F.redactSecrets("my password is hunter2secret ok").includes("hunter2secret"));
  ck("history storage boundary redacts", SRC.includes("content: redactSecrets(m.content)"));
  ck("admin APIs return booleans for payments", SRC.includes("payments: { razorpay: (await payCfgFor(env)).configured"));
  ck("pay/keys admin-gated 403", SRC.includes('error: "admin_only" }, 403'));
  ck("no env secret echoed in app API responses (booleans only)", !/appJson\(req, \{[^}]*[^!]env\.(WA_TOKEN|GROQ_KEY|APP_KEK|RUNNER_KEY)/.test(SRC));
}
// --- 4. Input/output: XSS escaping + no internal error leak ---
{
  const escSrc = APP.slice(APP.indexOf("const esc ="), APP.indexOf("const linkify")) + APP.slice(APP.indexOf("const linkify"), APP.indexOf("\n", APP.indexOf("const linkify")));
  const mEscSrc = APP.slice(APP.indexOf("function mEsc"), APP.indexOf("\n}\n", APP.indexOf("function mEsc")) + 3);
  const X = new Function(escSrc + "\n" + mEscSrc + "\nreturn { esc, linkify, mEsc };")();
  const payload = '<img src=x onerror=alert(1)>';
  ck("esc neutralizes tags", !X.esc(payload).includes("<img"));
  ck("linkify escapes then links", X.linkify(payload + " https://example.com").includes("&lt;img") && X.linkify("https://example.com").includes('rel="noopener"'));
  ck("linkify blocks href breakout", !X.linkify('https://e.com" onclick="x').includes('onclick="x"') || X.linkify('https://e.com" onclick="x').includes("&quot;"));
  ck("mEsc blocks attribute breakout", !X.mEsc('x" onload="alert(1)').includes('" onload="'));
  ck("agent pages sandboxed (opaque origin)", SRC.includes('"content-security-policy": "sandbox allow-scripts"'));
  ck("deploy/db errors no longer leak e.message", !SRC.includes("Deploy failed: ${String(e.message") && !SRC.includes("Database failed: ${String(e.message"));
  ck("webhook signature verified when secret set", SRC.includes("env.WA_APP_SECRET") && SRC.includes("x-hub-signature-256"));
}
// --- 5. Abuse limits ---
{
  let okCount = 0; for (let i = 0; i < 35; i++) if (F.rlCheck("ip:9.9.9.9", "auth", 30, 60000).ok) okCount++;
  ck("auth IP limit: 30 pass, then 429", okCount === 30);
  ck("pre-auth limiter wired", SRC.includes('rlCheck("ip:" + (req.headers.get("cf-connecting-ip")'));
  const env = { KV: new KV() }; mailSent = 0;
  const r1 = await F.sendEmailCode(env, "u1", "a@example.com"); const r2 = await F.sendEmailCode(env, "u1", "a@example.com");
  ck("email code sent once, cooldown on repeat", r1.ok === true && r2.cooldown === true && mailSent === 1);
  ck("email code stored hashed-flow record", env.KV.m.has("eotp:u1"));
}
console.log(`securitytest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
