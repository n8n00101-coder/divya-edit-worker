// Audit-C battery (2026-12-19): false health / false pass / stuck tasks.
// Run: node auditctest.mjs [--verbose]. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
import { createRequire } from "module";
const VERBOSE = process.argv.includes("--verbose");
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; if (VERBOSE) console.log("ok    " + name); } else { fail++; console.log("WRONG " + name + " " + extra); } };

/* ---- A) app pool probe: health-state answer is definitive ---- */
const require = createRequire(import.meta.url);
const { createJulieApiPool } = require("../app/api_pool.js");
const fakeResp = (status, body) => ({ status, ok: status >= 200 && status < 300, clone() { return fakeResp(status, body); }, async text() { return JSON.stringify(body); }, async json() { return body; } });
function poolWith(handler) {
  return createJulieApiPool({ servers: [{ id: "primary", name: "s1", bases: ["https://s1.test/api"] }], fetchImpl: async url => handler(url) });
}
{
  const pool = poolWith(url => url.includes("health-state") ? fakeResp(500, { ok: false }) : fakeResp(200, { ok: true }));
  const r = await pool.probeDetail({ id: "primary", bases: ["https://s1.test/api"] }, true);
  check("A1 health-state 500 + /health 200 = NOT healthy (no false pass)", r.ok === false, JSON.stringify(r));
}
{
  const pool = poolWith(url => url.includes("health-state") ? fakeResp(404, { ok: false }) : fakeResp(200, { ok: true }));
  const r = await pool.probeDetail({ id: "primary", bases: ["https://s1.test/api"] }, true);
  check("A2 legacy health-state 404 + /health 200 = healthy fallback", r.ok === true, JSON.stringify(r));
}
{
  const pool = poolWith(url => fakeResp(200, { ok: true, state: true, version: "v-test" }));
  const r = await pool.probeDetail({ id: "primary", bases: ["https://s1.test/api"] }, true);
  check("A3 healthy probe carries version", r.ok === true && r.version === "v-test", JSON.stringify(r));
}

/* ---- B) worker ---- */
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_auditctest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_auditctest.mjs").href)).default;
const USER = "919999999999", TOK = "a".repeat(48), KEK = Buffer.alloc(32, 7).toString("base64");
class KVStub {
  constructor() { this.m = new Map(); this.failPut = false; }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } return v; }
  async put(k, v) { if (this.failPut) throw new Error("KV put 429 quota"); this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "", limit = 1000 } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).slice(0, limit).map(name => ({ name })), list_complete: true }; }
  async mget(keys) { const o = {}; for (const k of keys) if (this.m.has(k)) o[k] = this.m.get(k); return o; }
}
function stateStub(kv) { // DO facade target backed by same map (rig only)
  return { idFromName: () => "id", get: () => ({ fetch: async (url, opts) => {
    const b = JSON.parse(opts.body);
    if (b.op === "get") return Response.json({ v: kv.m.has(b.key) ? kv.m.get(b.key) : null });
    if (b.op === "put" || b.op === "putnx") { if (kv.failPut) throw new Error("DO quota exceeded allowed volume"); kv.m.set(b.key, b.value); return Response.json({ ok: true }); }
    if (b.op === "del") { kv.m.delete(b.key); return Response.json({ ok: true }); }
    if (b.op === "list") return Response.json({ keys: [...kv.m.keys()].filter(k => k.startsWith(b.prefix || "")).slice(0, b.limit || 1000).map(name => ({ name })), list_complete: true });
    if (b.op === "mget") { const v = {}; for (const k of b.keys) if (kv.m.has(k)) v[k] = kv.m.get(k); return Response.json({ v }); }
    return new Response("bad op", { status: 400 });
  } }) };
}
function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, STATE: stateStub(kv), AI: {}, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk", WA_TOKEN: "wa", PHONE_ID: "1", APP_KEK: KEK, RUNNER_KEY: "rk-test", GH_TOKEN: "gh", GH_REPO: "t/r" };
  return { kv, env };
}
async function call(world, path, { method = "GET", body, token = TOK, headers = {} } = {}) {
  const ps = []; const ctx = { waitUntil(p) { ps.push(Promise.resolve(p).catch(() => {})); } };
  const h = { ...headers }; if (token) h.authorization = "Bearer " + token; if (body !== undefined) h["content-type"] = "application/json";
  const res = await worker.fetch(new Request("https://worker.test" + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined }), world.env, ctx);
  await Promise.all(ps);
  return { status: res.status, d: await res.json().catch(() => ({})) };
}
globalThis.fetch = async () => new Response("stub-404", { status: 404 });

{ // B1 version + health honest
  const w = makeWorld();
  delete globalThis.__julieHealthProbe; delete globalThis.__julieQuotaDeadUntil;
  let r = await call(w, "/api/version", { token: "" });
  check("B1 /api/version answers build", r.d.ok === true && !!r.d.version, JSON.stringify(r.d));
  r = await call(w, "/version", { token: "" });
  check("B1 /version answers build", r.d.ok === true && !!r.d.version, JSON.stringify(r.d));
  r = await call(w, "/api/health-state", { token: "" });
  check("B1 health-state ok + version + bindings", r.status === 200 && r.d.ok === true && r.d.state === true && !!r.d.version && r.d.bindings.kv && r.d.bindings.state, JSON.stringify(r.d));
  check("B1 probe really wrote state", w.kv.m.has("health:probe"));
  // write-dead store: fresh probe must 503, not green-lie on GET
  const w2 = makeWorld(); w2.kv.failPut = true;
  delete globalThis.__julieHealthProbe; delete globalThis.__julieQuotaDeadUntil; delete globalThis.__julieStateDegradedUntil;
  r = await call(w2, "/api/health-state", { token: "" });
  check("B1 write-dead health-state 503", r.status === 503 && r.d.ok === false, JSON.stringify(r.d));
  r = await call(w2, "/health", { token: "" });
  check("B1 write-dead /health 503 (not unconditional ok)", r.status === 503 && r.d.ok === false, JSON.stringify(r.d));
  r = await call(w2, "/api/health", { token: "" });
  check("B1 write-dead /api/health 503", r.status === 503 && r.d.ok === false, JSON.stringify(r.d));
  delete globalThis.__julieHealthProbe; delete globalThis.__julieQuotaDeadUntil;
}
{ // B2 bootstrap seed false-pass + carry
  const w = makeWorld();
  let r = await call(w, "/api/bootstrap/seed", { method: "POST", token: "", headers: { "x-runner-key": "rk-test" }, body: { seed: { user: USER } } });
  check("B2 empty seed NOT ok", r.status === 500 && r.d.ok === false, JSON.stringify(r.d));
  const seed = { user: USER, acct: { uid: "u1", name: "T", email: "t@test.dev", phone: USER, pwv: 1, pw: "x" }, sessTok: TOK, sessVal: "a:u1:1", keys: {}, servers: JSON.stringify({ servers: [{ id: "backup2", base: "https://b.test/api" }] }), plan: "free", tokpool: "12345", consent: JSON.stringify({ at: 1, scope: "server" }) };
  r = await call(w, "/api/bootstrap/seed", { method: "POST", token: "", headers: { "x-runner-key": "rk-test" }, body: { seed } });
  check("B2 full seed ok + carry fields", r.d.ok === true && r.d.seeded.includes("account") && r.d.seeded.includes("servers") && r.d.seeded.includes("plan") && r.d.seeded.includes("tokpool"), JSON.stringify(r.d));
  check("B2 session really on backup", w.kv.m.get("sess:" + TOK) === "a:u1:1");
}
{ // B3 stuck sweep: phone task + keys queue + chatpending
  const w = makeWorld();
  const old = Date.now() - 7 * 3600e3;
  await w.kv.put(`phonetask:${USER}:ptstuck1`, JSON.stringify({ id: "ptstuck1", kind: "chat", goal: "keys", keysProvider: "groq", state: "queued", step: "", steps: [], createdAt: old, updatedAt: old }));
  await w.kv.put(`keysqueue:${USER}`, JSON.stringify({ providers: ["groq"], done: [], failed: {}, current: "groq", currentTask: "ptstuck1", at: old, upd: old }));
  await w.kv.put(`chatjob:jobstale1`, JSON.stringify({ id: "jobstale1", user: USER, kind: "server", state: "pending", at: Date.now() - 8 * 86400e3, upd: Date.now() - 8 * 86400e3 }));
  await w.kv.put(`chatpending:${USER}:server`, "jobstale1");
  await w.kv.put(`phonetask:${USER}:ptfresh1`, JSON.stringify({ id: "ptfresh1", kind: "chat", goal: "x", state: "running", step: "tap_text", steps: [], createdAt: Date.now(), updatedAt: Date.now() }));
  const ps = []; const ctx = { waitUntil(p) { ps.push(Promise.resolve(p).catch(() => {})); } };
  await worker.scheduled({}, w.env, ctx);
  await Promise.all(ps);
  const t = JSON.parse(w.kv.m.get(`phonetask:${USER}:ptstuck1`));
  check("B3 stuck phone task expired failed", t.state === "failed" && /stuck timeout/.test(t.failReason), JSON.stringify(t));
  const q = JSON.parse(w.kv.m.get(`keysqueue:${USER}`));
  check("B3 keys queue advanced past dead task", !!q.finishedAt && q.current === null && !!q.failed.groq, JSON.stringify(q));
  const cj = JSON.parse(w.kv.m.get("chatjob:jobstale1"));
  check("B3 stale chatpending marked stale + pointer cleared", cj.state === "stale" && !w.kv.m.has(`chatpending:${USER}:server`), JSON.stringify(cj));
  const tf = JSON.parse(w.kv.m.get(`phonetask:${USER}:ptfresh1`));
  check("B3 fresh task untouched", tf.state === "running");
}
{ // B4 setup-complete wording: keys alone != complete (source guard)
  check("B4 no 'Setup complete' on key-count alone", !SRC.includes("Setup complete ayyindhi ✓ — nee ${kl.count} keys"));
  check("B4 JULIE_BUILD present", /const JULIE_BUILD = "/.test(SRC));
}
console.log(`auditctest: ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
