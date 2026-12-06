// P1 permission broker + audit (OpenMausBot pattern, v177).
// Unit leg extracts the REAL broker block from divya.js and runs it
// against a stub KV (named as a mock); integration leg drives the
// REAL Worker fetch handler (audit route, browse start, post gate,
// server-provision deny, payment-key audit). Run: node permbrokertest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const API = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ck = (name, cond, extra = "") => { if (cond) pass++; else { fail++; console.log("FAIL", name, String(extra).slice(0, 200)); } };

// ---- broker block mirrored byte-identical in app_api.js ----
const grabBlock = s => { const a = s.indexOf("// ===== P1 permission broker"); const b = s.indexOf("// ===== P1 permission broker — end ====="); return a < 0 || b < 0 ? "" : s.slice(a, b); };
ck("broker block present in divya.js", grabBlock(SRC).length > 1000);
ck("broker block mirrored in app_api.js", grabBlock(SRC) === grabBlock(API) && grabBlock(API).length > 1000);
ck("wiring: post wrapper gates", SRC.includes("doPostYoutubeInner") && SRC.includes('permCheck(env, n, "upload_post"'));
ck("wiring: browse gate", SRC.includes('permCheck(env, n, "browser"'));
ck("wiring: setup gate", SRC.includes("permCls = chain.serverOnly"));
ck("wiring: payment gate", SRC.includes('permCheck(env, u.n, "payment"'));
ck("wiring: audit route", SRC.includes('p === "audit" && req.method === "GET"'));

// ---- unit leg: extracted broker ----
const parseRec = s => { try { return JSON.parse(s); } catch { return null; } };
const F = new Function("parseRec", grabBlock(SRC) + "\nreturn { permCheck, permAudit, permAuditList, permRedactTarget, permRecordGrant };")(parseRec);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } async list({ prefix = "", limit = 1000 } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; } }
const U = "919999999999";

// deny: no basis -> one Allow ask naming the exact action
{ const env = { KV: new KV() };
  const r = await F.permCheck(env, U, "browser", { target: "https://example.com/x", action: "open example.com and submit the form", lang: "en" });
  ck("deny without basis", !r.allowed && r.needsAllow && r.basis === "none");
  ck("ask names exact action", r.ask.prompt.includes("open example.com and submit the form"));
  ck("ask target redacted to origin+path", r.ask.target === "https://example.com/x"); }
// micro-step + one-time allow
{ const env = { KV: new KV() };
  ck("micro-step allows browser", (await F.permCheck(env, U, "browser", { microStep: true })).basis === "micro-step");
  ck("one-time allows upload", (await F.permCheck(env, U, "upload_post", { oneTime: true })).basis === "one-time"); }
// standing: setup consent scope covers key+server, not browser
{ const env = { KV: new KV() };
  await env.KV.put(`setupconsent:${U}`, JSON.stringify({ at: Date.now(), scope: "accounts+keys+captchas+server", providers: ["groq"], email: "t@example.com" }));
  ck("standing consent allows key_setup", (await F.permCheck(env, U, "key_setup", {})).basis === "standing");
  ck("standing consent allows server_setup", (await F.permCheck(env, U, "server_setup", {})).allowed);
  ck("setup consent does not cover browser", !(await F.permCheck(env, U, "browser", {})).allowed); }
// standing: Always-allow grant + live chain; Stop outranks both
{ const env = { KV: new KV() };
  await env.KV.put(`setupalways:${U}`, JSON.stringify({ at: Date.now(), scope: "accounts+keys+captchas+server" }));
  ck("always grant allows key_setup", (await F.permCheck(env, U, "key_setup", {})).allowed);
  await env.KV.put(`setupstop:${U}`, JSON.stringify({ at: Date.now() }));
  await env.KV.put(`setupchain:${U}`, JSON.stringify({ providers: ["groq"], done: [], failed: [] }));
  ck("stop outranks grant+chain", !(await F.permCheck(env, U, "key_setup", {})).allowed); }
{ const env = { KV: new KV() };
  await env.KV.put(`setupchain:${U}`, JSON.stringify({ providers: ["groq"], done: [], failed: [] }));
  ck("live chain is standing for its run", (await F.permCheck(env, U, "key_setup", {})).basis === "standing"); }
// permgrant: recorded standing grant for a broker class
{ const env = { KV: new KV() };
  await F.permRecordGrant(env, U, ["browser", "bogus"]);
  ck("permgrant allows browser", (await F.permCheck(env, U, "browser", {})).basis === "standing");
  ck("permgrant ignores unknown class", !(await F.permCheck(env, U, "bogus", {})).allowed); }
ck("unknown class denied", !(await F.permCheck({ KV: new KV() }, U, "shell", {})).allowed);

// audit write/read: shape, order, limit, append-only keys
{ const env = { KV: new KV() };
  await F.permAudit(env, U, { cls: "browser", target: "https://example.com/a", basis: "micro-step", result: "started" });
  await F.permAudit(env, U, { cls: "upload_post", target: "YouTube: My Video", basis: "micro-step", result: "done" });
  await F.permAudit(env, U, { cls: "payment", target: "razorpay merchant keys", basis: "micro-step", result: "done" });
  const keys = [...env.KV.m.keys()].filter(k => k.startsWith(`audit:${U}:`));
  ck("audit entries are per-entry keys", keys.length === 3);
  const list = await F.permAuditList(env, U, 50);
  ck("audit list newest first", list.length === 3 && list[0].cls === "payment" && list[2].cls === "browser");
  ck("audit entry shape", list.every(e => e.time > 0 && e.cls && "target" in e && ["standing", "one-time", "micro-step", "none"].includes(e.basis) && e.result));
  ck("audit limit honoured", (await F.permAuditList(env, U, 2)).length === 2);
  ck("audit is per-user", (await F.permAuditList(env, "910000000000", 50)).length === 0); }
// redaction: no secret material survives into a stored entry
{ const env = { KV: new KV() };
  const dirty = "mail t@example.com key rzp_live_SECRETKEY123456 token ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 otp 482910 phone +91 99999 99973 url https://x.test/cb?token=TOPSECRETVALUE";
  const e = await F.permAudit(env, U, { cls: "key_setup", target: dirty, basis: "one-time", result: "done" });
  const stored = [...env.KV.m.values()].join("\n");
  ck("redaction: email masked", !stored.includes("t@example.com") && stored.includes("***@example.com"));
  ck("redaction: rzp key gone", !stored.includes("SECRETKEY123456"));
  ck("redaction: long token gone", !stored.includes("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"));
  ck("redaction: otp gone", !stored.includes("482910"));
  ck("redaction: phone masked to last2", !stored.includes("99999") && stored.includes("***73"));
  ck("redaction: url query stripped", !stored.includes("TOPSECRETVALUE"));
  ck("redaction: entry target capped", e.target.length <= 120); }

// ---- integration leg: real Worker ----
writeFileSync("/tmp/_divya_perm.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_perm.mjs").href)).default;
class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer; return v; }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }
  async mget(keys) { const o = {}; for (const k of keys) if (this.m.has(k)) o[k] = this.m.get(k); return o; }
}
globalThis.fetch = async url => { const u = String(url); if (u.includes("api.github.com")) return new Response(null, { status: 204 }); return new Response("stub-404", { status: 404 }); };
const kv = new KVStub();
const env = { KV: kv, OWNERS: U, GH_TOKEN: "gh-test", GH_REPO: "test/repo", APP_KEK: Buffer.alloc(32, 7).toString("base64") };
const ctx = { waitUntil() {} };
const api = async (path, body, method = "POST", as = U) => {
  await kv.put("sess:" + "a".repeat(48), as);
  const req = new Request("https://worker.test/api/" + path, { method, headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(48) }, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
  const res = await worker.fetch(req, env, ctx);
  return { status: res.status, json: await res.json().catch(() => ({})) };
};
const auditOf = async as => (await api("audit?limit=20", null, "GET", as)).json.entries || [];

// browse start (explicit app tap) -> started + audited micro-step
{ const r = await api("setup/browse/start", { task: "open example.com", url: "https://example.com" });
  ck("browse start ok", r.json.ok === true && !!r.json.job, JSON.stringify(r.json));
  const entries = await auditOf(U);
  ck("browse audited started/micro-step", entries.some(e => e.cls === "browser" && e.result === "started" && e.basis === "micro-step"), JSON.stringify(entries)); }
// post/youtube with confirm -> broker passes, inner fails honestly (not connected), audited failed; OTP-shaped title digits redacted
{ const r = await api("post/youtube", { confirm: true, title: "Video 482910 test", job: "" });
  ck("post without connect fails honestly", r.json.ok === false, JSON.stringify(r.json));
  const entries = await auditOf(U);
  const e = entries.find(x => x.cls === "upload_post");
  ck("post audited failed/micro-step", !!e && e.result === "failed" && e.basis === "micro-step", JSON.stringify(entries));
  ck("post audit target redacts digits", !!e && !e.target.includes("482910")); }
// post/youtube without confirm -> existing confirm gate still first (no broker bypass)
{ const r = await api("post/youtube", { title: "x" });
  ck("post without confirm still needs_confirm", r.json.needs_confirm === true); }
// servers/provision without any Allow -> broker deny + audited denied
{ const r = await api("servers/provision", {});
  ck("provision without allow denied", r.json.ok === false && r.json.needsAllow === true, JSON.stringify(r.json));
  const entries = await auditOf(U);
  ck("provision deny audited", entries.some(e => e.cls === "server_setup" && e.result === "denied" && e.basis === "none")); }
// payment key save (admin) -> audited done, secret never in audit store
{ const ADMIN = "917993610173";
  const r = await api("pay/keys", { provider: "razorpay", id: "rzp_test_permtest1", secret: "123456789012345678901234" }, "POST", ADMIN);
  ck("pay keys saved (admin)", r.json.ok === true, JSON.stringify(r.json));
  const entries = await auditOf(ADMIN);
  ck("payment audited done", entries.some(e => e.cls === "payment" && e.result === "done" && e.target === "razorpay merchant keys"), JSON.stringify(entries));
  const auditRaw = [...kv.m.entries()].filter(([k]) => k.startsWith("audit:")).map(([, v]) => v).join("\n");
  ck("payment secret never in audit", !auditRaw.includes("123456789012345678901234") && !auditRaw.includes("rzp_test_permtest1")); }
// audit route: newest first + limit
{ const r = await api("audit?limit=1", null, "GET", U);
  ck("audit route limit=1", r.json.ok === true && r.json.entries.length === 1); }

console.log(`\npermbrokertest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
