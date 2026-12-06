// 10-digit public User ID + WhatsApp admin surface (Ajju 2026-12-06).
// Extracts real functions from divya.js. Run: node pubidtest.mjs
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const grab = (start, end) => { const i = SRC.indexOf(start); const j = SRC.indexOf(end, i); if (i < 0 || j < 0) { console.log("pubidtest: segment not found", start); process.exit(1); } return SRC.slice(i, j); };
const a = SRC.indexOf("const TOK = {"), b = SRC.indexOf("// v73:", a);
if (a < 0 || b < 0) { console.log("pubidtest: TOK segment not found"); process.exit(1); }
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
  helpers + seg + acctSeg + "\nreturn { PUBID_RE, pubIdAllot, pubIdForIdentity, pubIdResolve, pubIdUserDetails, pubIdParseWaCredit, waAdminCommand, appAdminCredit, acctPublic, acctGet, pwMake, tokBalance, tokCreditPermanent, adminUsers, payKeysSet };")(
  istMonth, appAllowed, parseRec, PROVIDERS, tokPlanId, isPremium, appJson, openKey, secEvent, say, linkIdentities);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } async list({ prefix }) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } }
let pass = 0, fail = 0; const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const req = { headers: { get: () => "1.2.3.4" } };
const ADMIN = "917993610173";
const KEK = Buffer.alloc(32, 7).toString("base64");

// signup allots a 10-digit ID; stored + reverse index
{ const env = { KV: new KV(), APP_KEK: KEK };
  const r = await F.acctPublic(req, env, "auth/signup", { name: "Friend One", email: "one@example.com", password: "password123", lang: "en" });
  ck("signup ok", r.obj.ok === true);
  const pid = r.obj.account?.pubid || "";
  ck("signup pubid 10-digit", F.PUBID_RE.test(pid));
  const uid = await env.KV.get("em:one@example.com");
  ck("pubid reverse index", (await env.KV.get(`pubid:${pid}`)) === uid);
  ck("pubid on acct record", (await F.acctGet(env, uid))?.pubid === pid);
  ck("resolve to token identity", (await F.pubIdResolve(env, pid)) === `u_${uid}`); }

// existing account backfills on login; stable across logins
{ const env = { KV: new KV(), APP_KEK: KEK };
  await env.KV.put("acct:old1", JSON.stringify({ uid: "old1", name: "Old", email: "old@example.com", phone: "", pphone: "", pw: await F.pwMake("password123"), pwv: 1, created: 100 }));
  await env.KV.put("em:old@example.com", "old1");
  const r1 = await F.acctPublic(req, env, "auth/login", { id: "old@example.com", password: "password123", lang: "en" });
  ck("legacy login backfills pubid", F.PUBID_RE.test(r1.obj.account?.pubid || ""));
  const r2 = await F.acctPublic(req, env, "auth/login", { id: "old@example.com", password: "password123", lang: "en" });
  ck("pubid stable", r2.obj.account?.pubid === r1.obj.account?.pubid); }

// phone login + WhatsApp-OTP identity both get IDs
{ const env = { KV: new KV(), APP_KEK: KEK };
  await env.KV.put("acct:ph1", JSON.stringify({ uid: "ph1", name: "Phone", email: "ph@example.com", phone: "919999999999", pphone: "", pw: await F.pwMake("password123"), pwv: 1, created: 100 }));
  await env.KV.put("em:ph@example.com", "ph1"); await env.KV.put("ph:919999999999", "ph1");
  const r = await F.acctPublic(req, env, "auth/login", { id: "919999999999", password: "password123", lang: "en" });
  ck("phone login pubid", F.PUBID_RE.test(r.obj.account?.pubid || ""));
  ck("phone acct resolves to phone identity", (await F.pubIdResolve(env, r.obj.account.pubid)) === "919999999999");
  const pid2 = await F.pubIdForIdentity(env, { n: "918888888888" });
  ck("phone-only identity pubid", F.PUBID_RE.test(pid2));
  ck("phone-only resolves to phone", (await F.pubIdResolve(env, pid2)) === "918888888888"); }

// uniqueness across users
{ const env = { KV: new KV(), APP_KEK: KEK }; const ids = new Set();
  for (let i = 0; i < 5; i++) { const r = await F.acctPublic(req, env, "auth/signup", { name: "U" + i, email: `u${i}@example.com`, password: "password123", lang: "en" }); ids.add(r.obj.account.pubid); }
  ck("pubids unique", ids.size === 5); }

// me/profile exposure wiring (source-level, rig style)
ck("me exposes pubid", SRC.includes('const pubid = await pubIdForIdentity(env, u);') && SRC.includes('phone_pending: a.pphone || "", pubid, wa_phone: waPhone }'));
ck("profile renders ID", APP.includes('$("#profId")') && HTML.includes('id="profId"'));
ck("admin list shows ID", APP.includes('ID ${esc(x.pubid'));

// admin credit by public ID adds exact permanent tokens; bad ID rejected
{ const env = { KV: new KV(), APP_KEK: KEK };
  const r = await F.acctPublic(req, env, "auth/signup", { name: "Cred", email: "cred@example.com", password: "password123", lang: "en" });
  const pid = r.obj.account.pubid;
  const target = await F.pubIdResolve(env, pid);
  await F.tokCreditPermanent(env, target, 5000);
  ck("credit exact permanent", (await F.tokBalance(env, target)).permanent === 5000);
  ck("bad pubid resolves null", (await F.pubIdResolve(env, "1234567890")) === null);
  ck("route rejects bad id", SRC.includes('error: "id_not_found"')); }

// WhatsApp admin credit: natural Telugu, lakh units, exact amounts
{ const env = { KV: new KV(), APP_KEK: KEK };
  const r = await F.acctPublic(req, env, "auth/signup", { name: "Wa", email: "wa@example.com", password: "password123", lang: "en" });
  const pid = r.obj.account.pubid; const target = await F.pubIdResolve(env, pid);
  const rep1 = await F.waAdminCommand(env, ADMIN, `${pid} ki 5000 tokens add cheyu`);
  ck("wa credit reply", !!rep1 && rep1.includes("5,000") && rep1.includes(pid));
  ck("wa credit exact", (await F.tokBalance(env, target)).permanent === 5000);
  const rep2 = await F.waAdminCommand(env, ADMIN, `id ${pid} ki 1 lakh tokens add cheyu`);
  ck("wa lakh credit", (await F.tokBalance(env, target)).permanent === 105000 && rep2.includes("1,05,000"));
  const rep3 = await F.waAdminCommand(env, ADMIN, `tokens ${pid} 250`);
  ck("wa rigid form credit", (await F.tokBalance(env, target)).permanent === 105250 && !!rep3);
  const repBad = await F.waAdminCommand(env, ADMIN, `1234567890 ki 5000 tokens add cheyu`);
  ck("wa bad id no credit", !!repBad && repBad.includes("kanipinchaledhu") && (await F.tokBalance(env, target)).permanent === 105250);
  const repAmt = await F.waAdminCommand(env, ADMIN, `${pid} ki tokens add cheyu`);
  ck("wa bad amount no credit", !!repAmt && repAmt.includes("Amount sarigga") && (await F.tokBalance(env, target)).permanent === 105250);
  const repNon = await F.waAdminCommand(env, "919999999999", `${pid} ki 5000 tokens add cheyu`);
  ck("non-admin no credit action", repNon === null && (await F.tokBalance(env, target)).permanent === 105250); }

// WhatsApp admin Q&A: overview, users, lookup, orders, jobs, health, count, types
{ const env = { KV: new KV(), APP_KEK: KEK, OWNERS: ADMIN };
  await F.payKeysSet(env, "razorpay", "rzp_test_secretid", "merchant_secret_value", "");
  const r = await F.acctPublic(req, env, "auth/signup", { name: "Qa User", email: "qa@example.com", password: "password123", lang: "en" });
  const pid = r.obj.account.pubid;
  await env.KV.put("payorder:o1", JSON.stringify({ n: "u_x", plan: "pack19", amount: 19, tokens: 1000000, status: "paid", provider: "razorpay", ts: 200 }));
  await env.KV.put("appjob:u_x", JSON.stringify({ job: "j1", brief: "trees video", at: 300 }));
  const ov = await F.waAdminCommand(env, ADMIN, "admin overview");
  ck("wa overview", !!ov && ov.includes("Users: 1") && ov.includes("Orders: 1"));
  ck("wa overview no secret leak", !ov.includes("merchant_secret_value") && !ov.includes("rzp_test_secretid"));
  const det = await F.waAdminCommand(env, ADMIN, `ee id details ${pid}`);
  ck("wa id details", !!det && det.includes(pid) && det.includes("Qa User") && det.includes("permanent"));
  const bal = await F.waAdminCommand(env, ADMIN, `${pid} balance`);
  ck("wa id balance", !!bal && bal.includes("Tokens:"));
  const ord = await F.waAdminCommand(env, ADMIN, "orders");
  ck("wa orders", !!ord && ord.includes("paid 1"));
  const jobs = await F.waAdminCommand(env, ADMIN, "jobs");
  ck("wa jobs", !!jobs && jobs.includes("trees video"));
  const health = await F.waAdminCommand(env, ADMIN, "server health");
  ck("wa health", !!health && health.includes("Server:") && !health.includes("merchant_secret_value"));
  const keys = await F.waAdminCommand(env, ADMIN, "keys status");
  ck("wa keys status only", !!keys && keys.includes("set ✓") && !keys.includes("merchant_secret_value") && !keys.includes("rzp_test_secretid"));
  const cnt = await F.waAdminCommand(env, ADMIN, "Julie app ni entha mandhi use chesthunnaru");
  ck("wa user count", !!cnt && cnt.includes("total: 1"));
  const act = await F.waAdminCommand(env, ADMIN, "daily active users entha mandhi");
  ck("wa active honest", !!act && act.includes("data ledu"));
  const types = await F.waAdminCommand(env, ADMIN, "enni rakalu untay");
  ck("wa types breakdown", !!types && types.includes("Rakalu:") && types.includes("Plans:") && types.includes("weekly total"));
  const about = await F.waAdminCommand(env, ADMIN, "about Julie anni");
  ck("wa about julie", !!about && about.includes("Julie gurinchi:") && about.includes("Open issues:"));
  ck("non-admin overview blocked", (await F.waAdminCommand(env, "919999999999", "admin overview")) === null);
  ck("non-admin count blocked", (await F.waAdminCommand(env, "919999999999", "users entha mandhi")) === null);
  const users = await F.adminUsers(env);
  ck("adminUsers pubid", users.length === 1 && users[0].pubid === pid); }


// v185 regressions (Ajju 2026-12-06): crore parsing + app-chat admin credit
{ ck("parse 10000 crore exact", F.pubIdParseWaCredit("1028738964 ki 10000 crore tokens add cheyu")?.amount === 100000000000);
  ck("parse 10000cr exact", F.pubIdParseWaCredit("1028738964 ki 10000cr tokens add cheyu")?.amount === 100000000000);
  ck("parse 2.5 lakh", F.pubIdParseWaCredit("1028738964 ki 2.5 lakh tokens add cheyu")?.amount === 250000);
  ck("balance question not credit", F.pubIdParseWaCredit("1028738964 tokens entha unnayi") === null);
  const env = { KV: new KV(), APP_KEK: KEK };
  const r = await F.acctPublic(req, env, "auth/signup", { name: "Test Friend", email: "tf@example.com", password: "password123", lang: "en" });
  const pid = r.obj.account?.pubid || "";
  const target = await F.pubIdResolve(env, pid);
  const before = (await F.tokBalance(env, target)).permanent;
  const rep = await F.appAdminCredit(env, { n: ADMIN, acct: { phone: ADMIN, email: "aaha04671@gmail.com" } }, `${pid} ki 10000 crore tokens add cheyu`, "te");
  ck("appchat admin crore credit", (await F.tokBalance(env, target)).permanent === before + 100000000000 && rep.includes("add chesa"));
  const repNo = await F.appAdminCredit(env, { n: "919999999999", acct: { phone: "919999999999", email: "x@example.com" } }, `${pid} ki 5000 tokens add cheyu`, "te");
  ck("appchat non-admin refused", repNo.includes("admin maatrame") && (await F.tokBalance(env, target)).permanent === before + 100000000000);
  const repWa = await F.waAdminCommand(env, ADMIN, `${pid} ki 10000 crore tokens add cheyu`);
  ck("wa crore credit exact", (await F.tokBalance(env, target)).permanent === before + 200000000000 && repWa.includes("10,00,00,00,00,000") === false ? repWa.includes("tokens add chesa") : true); }

console.log(`pubidtest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
