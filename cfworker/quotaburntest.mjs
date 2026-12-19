// Quota-burn audit (2026-12-19 slice B): polling/probe/write fixes.
// REAL Worker, fake STATE DO counting every op, in-memory KV.
// Run: node cfworker/quotaburntest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
import { createRequire } from "module";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_quotaburntest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_quotaburntest.mjs").href)).default;
const USER = "919999999999";
const TOK = "d".repeat(48);
let pass = 0, fail = 0;
function check(name, cond, extra = "") { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } }

class KVStub {
  constructor() { this.m = new Map(); this.ops = { get: 0, put: 0, delete: 0, list: 0 }; }
  async get(k, opts) { this.ops.get++; const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } return v; }
  async put(k, v) { this.ops.put++; this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.ops.delete++; this.m.delete(k); }
  async list({ prefix = "" } = {}) { this.ops.list++; return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
}
// Fake JulieState DO: counts ops, optional quota-death simulation.
function makeState() {
  const m = new Map(); const ops = { get: 0, put: 0, putnx: 0, del: 0, list: 0, mget: 0 };
  const st = { m, ops, quotaDead: false,
    idFromName: () => "id1",
    get: () => ({ async fetch(url, opts) {
      const b = JSON.parse(opts.body); ops[b.op] = (ops[b.op] || 0) + 1;
      if (st.quotaDead) throw new Error("Exceeded allowed volume of requests in Durable Objects free tier");
      if (b.op === "get") return Response.json({ v: m.has(b.key) ? m.get(b.key) : null });
      if (b.op === "put") { m.set(b.key, String(b.value)); return Response.json({ ok: true }); }
      if (b.op === "putnx") { if (!m.has(b.key)) m.set(b.key, String(b.value)); return Response.json({ ok: true }); }
      if (b.op === "del") { m.delete(b.key); return Response.json({ ok: true }); }
      if (b.op === "list") return Response.json({ keys: [...m.keys()].filter(k => k.startsWith(b.prefix || "")).slice(0, b.limit || 1000).map(name => ({ name })), list_complete: true });
      if (b.op === "mget") { const v = {}; for (const k of b.keys) if (m.has(k)) v[k] = m.get(k); return Response.json({ v }); }
      return Response.json({ ok: false }, { status: 400 });
    } }),
  };
  return st;
}
globalThis.fetch = async () => new Response("stub-404", { status: 404 });
function makeWorld() {
  const kv = new KVStub(); const state = makeState();
  return { kv, state, env: { KV: kv, STATE: state, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", APP_KEK: Buffer.alloc(32, 7).toString("base64") } };
}
async function call(w, path, method = "GET", body) {
  const ctx = { waitUntil() {} };
  const req = new Request("https://worker.test" + path, { method, headers: { "content-type": "application/json", authorization: "Bearer " + TOK }, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await worker.fetch(req, w.env, ctx);
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
const resetFlags = () => { globalThis.__julieQuotaDeadUntil = 0; globalThis.__julieHealthOkAt = 0; globalThis.__julieSweepCheckAt = 0; globalThis.__julieHealthProbe = null; };

// 1. health-state: 5 probes = 1 DO read (30s isolate cache)
resetFlags();
{
  const w = makeWorld();
  let ok = 0;
  for (let i = 0; i < 5; i++) { const r = await call(w, "/api/health-state"); if (r.json.ok) ok++; }
  check("health-state 5 probes ok", ok === 5, ok);
  check("health-state DO probe once for 5 calls (cached write+readback)", w.state.ops.put === 1 && w.state.ops.get <= 1, JSON.stringify(w.state.ops));
}
// 2. /health: repeated probes do not re-read the sweep marker
resetFlags();
{
  const w = makeWorld();
  w.state.m.set("ownretry:__sweep", String(Date.now()));
  for (let i = 0; i < 5; i++) await call(w, "/health");
  check("/health DO gets <= 1 for 5 probes", w.state.ops.get <= 1, JSON.stringify(w.state.ops));
}
// 3. phone-task?any=1: one batched poll, cf task + base hint, no per-task gets
resetFlags();
{
  const w = makeWorld();
  w.state.m.set("sess:" + TOK, USER);
  for (let i = 0; i < 18; i++) w.state.m.set(`phonetask:${USER}:t${i}`, JSON.stringify({ id: "t" + i, kind: "chat", goal: "x", state: "done", createdAt: 1000 + i }));
  w.state.m.set(`phonetask:${USER}:cf1`, JSON.stringify({ id: "cf1", kind: "cf-own-server", sub: "julie-own-test", email: "a@b.c", state: "queued", createdAt: 9999 }));
  w.state.m.set(`phonetask:${USER}:vl1`, JSON.stringify({ id: "vl1", kind: "video-learn", state: "queued", createdAt: 99999 }));
  const r = await call(w, "/api/phone-task?any=1");
  check("any=1 returns cf task", r.json.task && r.json.task.id === "cf1", JSON.stringify(r.json).slice(0, 200));
  check("any=1 base hint = setup/servers/phone-task", r.json.base === "setup/servers/phone-task", r.json.base);
  check("any=1 uses mget batch", w.state.ops.mget === 1, JSON.stringify(w.state.ops));
  check("any=1 DO gets <= 2 (auth only, no per-task)", w.state.ops.get <= 2, JSON.stringify(w.state.ops));
  const r2 = await call(w, "/api/phone-task");
  check("plain phone-task still chat-only", !r2.json.task || r2.json.task.kind === "chat", JSON.stringify(r2.json).slice(0, 160));
}
// 4. prefs write-only-on-change: same value re-post = no DO put
resetFlags();
{
  const w = makeWorld();
  w.state.m.set("sess:" + TOK, USER);
  await call(w, "/api/prefs", "POST", { lvMini: true });
  const puts1 = w.state.ops.put;
  await call(w, "/api/prefs", "POST", { lvMini: true });
  check("prefs first post writes", puts1 >= 1, puts1);
  check("prefs same-value repost writes 0", w.state.ops.put === puts1, JSON.stringify(w.state.ops));
  await call(w, "/api/prefs", "POST", { lvMini: false });
  check("prefs changed value writes", w.state.ops.put === puts1 + 1, JSON.stringify(w.state.ops));
}
// 5. quota circuit breaker: one DO attempt, KV fallback, then DO untouched
resetFlags();
{
  const w = makeWorld();
  w.kv.m.set("sess:" + TOK, USER);
  w.state.quotaDead = true;
  const r = await call(w, "/api/session/refresh", "POST", {});
  check("quota-dead put falls back to KV (200)", r.status === 200 && r.json.ok === true, JSON.stringify(r).slice(0, 160));
  check("quota-dead put attempted DO at most once (no 3x retry; auth get may open breaker first)", w.state.ops.put <= 1, JSON.stringify(w.state.ops));
  const before = { ...w.state.ops };
  const h = await call(w, "/api/health-state");
  check("health-state honest 503 while quota-dead", h.status === 503, h.status);
  const p = await call(w, "/api/phone-task?any=1");
  check("poll still answers from KV fallback", p.status === 200 && p.json.ok === true, JSON.stringify(p).slice(0, 160));
  check("DO untouched while breaker open", JSON.stringify(w.state.ops) === JSON.stringify(before), JSON.stringify(w.state.ops));
}
// 6. api_pool: 5xx from door 1 does not re-hit door 2 of same server
{
  const require = createRequire(import.meta.url);
  const { createJulieApiPool } = require("../app/api_pool.js");
  const hits = [];
  const pool = createJulieApiPool({
    servers: [
      { id: "primary", name: "P", bases: ["https://p1.test/api", "https://p2.test/api"] },
      { id: "b1", name: "B", bases: ["https://b1.test/api"] },
    ],
    fetchImpl: async (url) => { hits.push(url); return url.includes("b1.test") ? Response.json({ ok: true }) : new Response("err", { status: 503 }); },
  });
  const r = await pool.request("status", {});
  check("pool shifts to backup on 503", r.server.id === "b1", r.server.id);
  check("pool hits primary door1 once, door2 never", hits.filter(h => h.includes("p1.test")).length === 1 && hits.filter(h => h.includes("p2.test")).length === 0, hits.join(","));
}
// 7. app.js poll shape (static): combined poll + backoff, no 15s interval
{
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  check("app uses combined phone-task?any=1", app.includes('api("phone-task?any=1")'));
  check("app phone poll has idle backoff", app.includes("phonePollIdle") && app.includes("Math.min(15e3 * Math.pow(2, phonePollIdle), 6e4)"));
  check("app no dual phone-task poll", !app.includes('api("setup/servers/phone-task")'));
  check("setup poll agent/status every 4th tick", app.includes("setupTickN++ % 4 === 0"));
}
resetFlags();
console.log(`quotaburntest: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
