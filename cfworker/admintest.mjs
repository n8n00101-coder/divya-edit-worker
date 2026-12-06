// v142 admin dashboard + merchant keys (admin identities only).
// Extracts real functions from divya.js; KV/crypto helpers are real
// AES-GCM with a test KEK. Run: node admintest.mjs
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const SW = readFileSync(new URL("../app/sw.js", import.meta.url), "utf8");
const a = SRC.indexOf("const TOK = {"), b = SRC.indexOf("// v73:", a);
if (a < 0 || b < 0 || !SRC.includes("adminOverview")) { console.log("admintest: segment not found"); process.exit(1); }
const seg = SRC.slice(a, b);
const grab = (start, end) => { const i = SRC.indexOf(start); const j = SRC.indexOf(end, i); return SRC.slice(i, j); };
const helpers = "const b64 = x => Buffer.from(x).toString(\"base64\");\n" + grab("const te8 =", "async function openKey") + grab("function appNum", "function appAllowed") + grab("const ADMIN_PHONES", "function appSys") + grab("const acctGet =", "const normEmail");
const istMonth = () => { const d = new Date(Date.now() + 19800000); return d.toISOString().slice(0, 7); };
const appAllowed = () => ({ ok: false, owner: false });
const parseRec = s => { try { return JSON.parse(s); } catch { return null; } };
const PROVIDERS = { youtube: { title: "YouTube connect" } };
const tokPlanId = async () => "free";
const isPremium = async () => false;
const F = new Function("istMonth", "appAllowed", "parseRec", "PROVIDERS", "tokPlanId", "isPremium", helpers + seg + "\nreturn { isAdminUser, isAdminLinked, payKeysSet, payCfgFor, cfCfgFor, adminUsers, adminOrders, adminOverview, tokBalance };")(istMonth, appAllowed, parseRec, PROVIDERS, tokPlanId, isPremium);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } async list({ prefix }) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; } }
let pass = 0, fail = 0; const ck = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL", name); } };
const KEK = Buffer.alloc(32, 7).toString("base64");
// identity gate: strictly Ajju's phone + admin email, from linked account identity
ck("admin phone", F.isAdminUser({ n: "u_x", acct: { phone: "7993610173", email: "x@y.z" } }) === true);
ck("admin phone intl", F.isAdminUser({ n: "917993610173", acct: null }) === true);
ck("admin email", F.isAdminUser({ n: "u_y", acct: { phone: "", email: "aaha04671@gmail.com" } }) === true);
ck("normal user not admin", F.isAdminUser({ n: "919999999999", acct: { phone: "9999999999", email: "user@example.com" } }) === false);
ck("no acct not admin", F.isAdminUser({ n: "u_z", acct: null }) === false);
// merchant keys: stored at merchant level, resolve for every buyer
{ const env = { KV: new KV(), APP_KEK: KEK, OWNERS: "917993610173" };
  await F.payKeysSet(env, "razorpay", "rzp_test_merchant", "merchant_secret", "whsec_m");
  ck("merchant record stored", env.KV.m.has("paykeys:merchant:razorpay"));
  const cfg = await F.payCfgFor(env, "919999999999");
  ck("merchant keys resolve for buyer", cfg.configured === true && cfg.id === "rzp_test_merchant");
  const envCfg = { ...env, RAZORPAY_KEY_ID: "rzp_env", RAZORPAY_KEY_SECRET: "env_secret" };
  const cfgAdmin = await F.payCfgFor(envCfg); ck("admin sealed keys win over env", cfgAdmin.id === "rzp_test_merchant" && cfgAdmin.source === "admin");
  const envOnly = { KV: new KV(), APP_KEK: KEK, OWNERS: "917993610173", RAZORPAY_KEY_ID: "rzp_env", RAZORPAY_KEY_SECRET: "env_secret" };
  const cfgEnv = await F.payCfgFor(envOnly); ck("env fallback when no sealed keys", cfgEnv.id === "rzp_env" && cfgEnv.source === "env"); }
// legacy per-buyer keys never resolve; legacy owner keys migrate
{ const env = { KV: new KV(), APP_KEK: KEK, OWNERS: "917993610173" };
  const seal = async (n, prov, o) => { const k = await crypto.subtle.importKey("raw", Buffer.alloc(32, 7), "AES-GCM", false, ["encrypt"]); const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(`${n}:pay_${prov}`) }, k, new TextEncoder().encode(JSON.stringify(o))); const b64 = x => Buffer.from(x).toString("base64"); await env.KV.put(`paykeys:${n}:${prov}`, JSON.stringify({ ct: b64(iv) + "." + b64(new Uint8Array(ct)) })); };
  await seal("919999999999", "razorpay", { id: "rzp_buyer", sec: "buyer_secret", wh: "" });
  ck("per-buyer key ignored", (await F.payCfgFor(env)).configured === false);
  await seal("917993610173", "razorpay", { id: "rzp_owner_legacy", sec: "owner_secret", wh: "" });
  ck("legacy owner key migrates", (await F.payCfgFor(env)).id === "rzp_owner_legacy"); }
// admin data: users/orders/overview from real records, no key material leaked
{ const env = { KV: new KV(), APP_KEK: KEK, OWNERS: "917993610173" };
  await env.KV.put("acct:u1", JSON.stringify({ uid: "u1", name: "User One", email: "one@example.com", phone: "919999999999", created: 100 }));
  await env.KV.put("payorder:o1", JSON.stringify({ n: "919999999999", plan: "pack19", amount: 19, tokens: 1000000, status: "paid", provider: "razorpay", ts: 200 }));
  await env.KV.put("appjob:919999999999", JSON.stringify({ job: "j1", brief: "trees video", at: 300 }));
  await F.payKeysSet(env, "razorpay", "rzp_test_merchant", "merchant_secret", "");
  const users = await F.adminUsers(env); ck("admin users listed", users.length === 1 && users[0].email === "one@example.com");
  const orders = await F.adminOrders(env); ck("admin orders listed", orders.length === 1 && orders[0].status === "paid");
  const ov = await F.adminOverview(env, { n: "917993610173" });
  ck("overview revenue", ov.revenue.total === 19 && ov.revenue.paidOrders === 1 && ov.users.total === 1);
  ck("overview no key leak", !JSON.stringify(ov).includes("merchant_secret") && !JSON.stringify(ov).includes("rzp_test_merchant")); }
// linked identity set: Ajju's signed-in account resolves admin via link: set
{ const env = { KV: new KV(), APP_KEK: KEK };
  await env.KV.put("link:u_mark", JSON.stringify(["u_mark", "917993610173"]));
  ck("linked phone admin", await F.isAdminLinked(env, { n: "u_mark", acct: { uid: "mark", email: "markk34200@gmail.com", phone: "" } }) === true);
  await env.KV.put("link:919951950173", JSON.stringify(["919951950173", "u_x"]));
  await env.KV.put("acct:x", JSON.stringify({ uid: "x", email: "aaha04671@gmail.com", phone: "" }));
  ck("linked acct email admin", await F.isAdminLinked(env, { n: "919951950173", acct: null }) === true);
  await env.KV.put("link:u_norm", JSON.stringify(["u_norm", "919999999999"]));
  ck("linked normal not admin", await F.isAdminLinked(env, { n: "u_norm", acct: { uid: "norm", email: "user@example.com", phone: "" } }) === false);
  await env.KV.put("em:aaha04671@gmail.com", "uid9");
  ck("admin email record admin", await F.isAdminLinked(env, { n: "u_uid9", acct: null }) === true); }
// v144: markk34200 real identity with NO link: records — owner-set backfill restores admin
{ const env = { KV: new KV(), APP_KEK: KEK };
  await env.KV.put("em:markk34200@gmail.com", "1ae98fe781f28d88292377bc");
  ck("markk no-link admin", await F.isAdminLinked(env, { n: "u_1ae98fe781f28d88292377bc", acct: { uid: "1ae98fe781f28d88292377bc", email: "markk34200@gmail.com", phone: "" } }) === true);
  const back = JSON.parse((await env.KV.get("link:u_1ae98fe781f28d88292377bc")) || "null");
  ck("markk owner seed needs no backfill write", back === null);
  ck("markk backfill normal still false", await F.isAdminLinked(env, { n: "u_norm2", acct: { uid: "norm2", email: "other@example.com", phone: "" } }) === false); }
// v145: linked non-seed identity still backfills the owner set
{ const env = { KV: new KV(), APP_KEK: KEK };
  await env.KV.put("link:u_linkedseed", JSON.stringify(["917993610173"]));
  ck("linked seed admin", await F.isAdminLinked(env, { n: "u_linkedseed", acct: { uid: "linkedseed", email: "linked@example.com", phone: "" } }) === true);
  const back = JSON.parse((await env.KV.get("link:917993610173")) || "null");
  ck("linked seed backfills owner set", Array.isArray(back) && back.includes("u_1ae98fe781f28d88292377bc")); }
// v145: owner seed (markk uid) resolves admin even if link/email reads throw
{ const env = { KV: new KV(), APP_KEK: KEK };
  const baseGet = env.KV.get.bind(env.KV);
  env.KV.get = async k => { if (k.startsWith("link:") || k.startsWith("em:")) throw new Error("kv hiccup"); return baseGet(k); };
  ck("markk owner seed survives KV throws", await F.isAdminLinked(env, { n: "u_1ae98fe781f28d88292377bc", acct: { uid: "1ae98fe781f28d88292377bc", email: "markk34200@gmail.com", phone: "" } }) === true); }
// source gates: server admin_only + UI surface separation
ck("pay/keys admin gate", SRC.includes('p === "pay/keys"') && SRC.includes('if (!(await isAdminLinked(env, u))) { await secEvent(env, "admin_probe_paykeys"') && SRC.includes('error: "admin_only" }, 403)')); // 2026-12-05: gate now logs the probe (secEvent) before the same 403
ck("admin routes gate", SRC.includes('p.startsWith("admin/")'));
ck("plan screen has no key fields", !HTML.slice(HTML.indexOf('id="s-plan"'), HTML.indexOf('id="s-admin"')).includes("payKeysId"));
ck("keys only in admin screen", HTML.slice(HTML.indexOf('id="s-admin"')).includes("payKeysId"));
ck("admin route rechecks instead of bouncing", APP.includes('if (name === "admin") enterAdmin()') && APP.includes("async function enterAdmin()"));
ck("admin locked message exists", HTML.includes('id="adminLocked"') && HTML.includes('id="adminLockedMsg"') && APP.includes("adminLockedMsg"));
ck("admin content hidden until admin", HTML.includes('id="adminContent" hidden') && APP.includes('content.hidden = !S.admin'));
ck("plan admin keys shortcut admin-only", HTML.includes('id="planAdminKeys"') && APP.includes('pk.hidden = !S.admin'));
ck("drawer admin hidden default", HTML.includes('id="drawerAdmin" hidden'));
ck("sw force update", APP.includes('updateViaCache: "none"') && (APP.match(/const APP_V = "([^"]+)"/)?.[1] || "") === (SW.match(/const V = "([^"]+)"/)?.[1] || "missing"));
console.log(`admintest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
