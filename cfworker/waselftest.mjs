// WhatsApp user self-control connect (Ajju 2026-12-06).
// Extracts real functions from divya.js. Run: node waselftest.mjs
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const grab = (start, end) => { const i = SRC.indexOf(start); const j = SRC.indexOf(end, i); if (i < 0 || j < 0) { console.log("waselftest: segment not found", start); process.exit(1); } return SRC.slice(i, j); };
const a = SRC.indexOf("const TOK = {"), b = SRC.indexOf("// v73:", a);
if (a < 0 || b < 0) { console.log("waselftest: TOK segment not found"); process.exit(1); }
const seg = SRC.slice(a, b);
const helpers = "const b64 = x => Buffer.from(x).toString(\"base64\");\n" + grab("const te8 =", "async function openKey") + grab("function appNum", "function appAllowed") + grab("const ADMIN_PHONES", "function appSys");
const acctSeg = grab("const PW_ITER", "async function acctPrivate");
const istMonth = () => { const d = new Date(Date.now() + 19800000); return d.toISOString().slice(0, 7); };
const appAllowed = () => ({ ok: false, owner: false });
const parseRec = s => { try { return JSON.parse(s); } catch { return null; } };
const PROVIDERS = { youtube: { title: "YouTube connect" }, google: { title: "Google connect" } };
const tokPlanId = async () => "free";
const isPremium = async () => false;
const appJson = (req, obj, status = 200) => ({ obj, status });
const openKey = async () => "";
const secEvent = async () => {};
const say = async () => ({ ok: true, clone() { return { json: async () => ({ messages: [{ id: "wamid.test" }] }) }; } });
const linkIdentities = async () => {};
const F = new Function("istMonth", "appAllowed", "parseRec", "PROVIDERS", "tokPlanId", "isPremium", "appJson", "openKey", "secEvent", "say", "linkIdentities",
  helpers + grab("function isCreateOrder", "function isHowQuestion") + grab("function isKeysCountQuestion", "async function keysCountReply") + grab("const WA_PROVIDER_RX", "async function waSkipCurrent") + grab("function waRunRestKind", "async function waRunRestStart") + "const SETUP_PROVIDERS = {};\n" + grab("const SETUP_PROVIDER_ALIASES", "async function providerSetupStateReply") + grab("const WA_SETUP_PROVIDERS", "\n") + "\n" + grab("function isNegatedStop", "function isStopIntent") + grab("function explicitChatIntent", "async function chatPendingJob") + seg + acctSeg + "\nreturn { PUBID_RE, acctPublic, acctGet, tokBalance, tokCreditPermanent, waAdminCommand, waConnectCodeCreate, waConnectCommand, waSelfCommand, waLinkedIdentity, waLinkedPhoneForUser };")(
  istMonth, appAllowed, parseRec, PROVIDERS, tokPlanId, isPremium, appJson, openKey, secEvent, say, linkIdentities);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } async list({ prefix }) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } }
let pass = 0, fail = 0; const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const req = { headers: { get: () => "1.2.3.4" } };
const ADMIN = "917993610173";
const USER_PHONE = "919999999999";
const OTHER_PHONE = "917777777777";
const KEK = Buffer.alloc(32, 7).toString("base64");
async function signupUser(env, name, email) {
  const r = await F.acctPublic(req, env, "auth/signup", { name, email, password: "password123", lang: "en" });
  const uid = await env.KV.get(`em:${email}`);
  return { uid, pubid: r.obj.account.pubid, acct: await F.acctGet(env, uid) };
}

// connect code links phone to the correct public ID
{ const env = { KV: new KV(), APP_KEK: KEK, WA_NUMBER: "918888888888" };
  const u = await signupUser(env, "Self One", "self@example.com");
  const c = await F.waConnectCodeCreate(env, { acct: u.acct });
  ck("code created", c.ok && /^JULIE-[A-Z0-9]{8}$/.test(c.code));
  ck("wa.me prefill link", c.waLink.startsWith("https://wa.me/918888888888?text=") && decodeURIComponent(c.waLink).includes(c.code));
  const rep = await F.waConnectCommand(env, USER_PHONE, c.text);
  ck("connect confirms pubid", !!rep && rep.includes("connect ayyindi") && rep.includes(u.pubid));
  ck("walink phone->uid", (await env.KV.get(`walink:${USER_PHONE}`)) === u.uid);
  ck("walinkfor uid->phone", (await env.KV.get(`walinkfor:${u.uid}`)) === USER_PHONE);
  ck("code consumed", (await env.KV.get(`wacode:${c.code}`)) === null);
  const linked = await F.waLinkedIdentity(env, USER_PHONE);
  ck("linked identity pubid", linked && linked.pubid === u.pubid && linked.n === `u_${u.uid}`);
  ck("me wa phone helper", (await F.waLinkedPhoneForUser(env, { acct: u.acct })) === USER_PHONE); }

// expired and wrong codes are rejected without linking
{ const env = { KV: new KV(), APP_KEK: KEK, WA_NUMBER: "918888888888" };
  const u = await signupUser(env, "Self Two", "self2@example.com");
  const c = await F.waConnectCodeCreate(env, { acct: u.acct });
  const rec = JSON.parse(await env.KV.get(`wacode:${c.code}`)); rec.exp = Date.now() - 1000;
  await env.KV.put(`wacode:${c.code}`, JSON.stringify(rec));
  const repExp = await F.waConnectCommand(env, USER_PHONE, c.text);
  ck("expired code rejected", !!repExp && repExp.includes("expire") && (await env.KV.get(`walink:${USER_PHONE}`)) === null);
  const repWrong = await F.waConnectCommand(env, USER_PHONE, "Julie connect code: JULIE-XXXXXX99");
  ck("wrong code rejected", !!repWrong && repWrong.includes("sarigga ledu") && (await env.KV.get(`walink:${USER_PHONE}`)) === null); }

// linked user sees only own balance/jobs; other ID and sensitive actions blocked
{ const env = { KV: new KV(), APP_KEK: KEK, WA_NUMBER: "918888888888" };
  const u = await signupUser(env, "Self Three", "self3@example.com");
  const other = await signupUser(env, "Other User", "other@example.com");
  const c = await F.waConnectCodeCreate(env, { acct: u.acct });
  await F.waConnectCommand(env, USER_PHONE, c.text);
  await F.tokCreditPermanent(env, `u_${u.uid}`, 5000);
  await F.tokCreditPermanent(env, `u_${other.uid}`, 9000);
  await env.KV.put(`appjob:u_${u.uid}`, JSON.stringify({ job: "j1", brief: "own video", at: 2 }));
  await env.KV.put("job:j1", JSON.stringify({ state: "running" }));
  await env.KV.put(`appjob:u_${other.uid}`, JSON.stringify({ job: "j2", brief: "other secret video", at: 3 }));
  await env.KV.put("job:j2", JSON.stringify({ state: "done" }));
  const bal = await F.waSelfCommand(env, USER_PHONE, "na balance");
  ck("own balance only", !!bal && bal.includes("5,000") && !bal.includes("9,000"));
  const jobs = await F.waSelfCommand(env, USER_PHONE, "na jobs");
  ck("own jobs only", !!jobs && jobs.includes("own video") && !jobs.includes("other secret video"));
  const idRep = await F.waSelfCommand(env, USER_PHONE, "na id");
  ck("own id", !!idRep && idRep.includes(u.pubid));
  const plan = await F.waSelfCommand(env, USER_PHONE, "na plan");
  ck("own plan", !!plan && plan.includes("free"));
  const otherRep = await F.waSelfCommand(env, USER_PHONE, `${other.pubid} balance`);
  ck("other user blocked", !!otherRep && otherRep.includes("Vere user") && !otherRep.includes("9,000"));
  const creditTry = await F.waSelfCommand(env, USER_PHONE, `${u.pubid} ki 5000 tokens add cheyu`);
  ck("self cannot credit", !!creditTry && (await F.tokBalance(env, `u_${u.uid}`)).permanent === 5000);
  const sens = await F.waSelfCommand(env, USER_PHONE, "password marchu");
  ck("sensitive stays in app", !!sens && sens.includes("app lone")); }

// unlinked user blocked; admin commands remain admin-only
{ const env = { KV: new KV(), APP_KEK: KEK, WA_NUMBER: "918888888888" };
  const u = await signupUser(env, "Self Four", "self4@example.com");
  const rep = await F.waSelfCommand(env, OTHER_PHONE, "na balance");
  ck("unlinked gets connect instruction", !!rep && rep.includes("Connect WhatsApp") && !rep.includes(u.pubid));
  ck("unlinked admin overview blocked", (await F.waAdminCommand(env, OTHER_PHONE, "admin overview")) === null);
  ck("self does not answer admin overview", (await F.waSelfCommand(env, OTHER_PHONE, "admin overview")) === null);
  const adminRep = await F.waAdminCommand(env, ADMIN, "admin overview");
  ck("admin still works", !!adminRep && adminRep.includes("Admin overview")); }

// app + handle wiring (source-level, rig style)
ck("profile WhatsApp row", HTML.includes('id="profWaConnect"') && APP.includes("connectWhatsApp"));
ck("app posts connect code", APP.includes('api("connect/whatsapp/code"') && APP.includes("waIntentUrl(r.waNumber, r.text)"));
ck("me exposes wa_phone", SRC.includes("wa_phone: waPhone"));
ck("handle allows self-control gate", SRC.includes("App users outside the owner/friend list reach ONLY the account") && SRC.includes("waConnectCommand(env, user, body)"));

console.log(`waselftest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
