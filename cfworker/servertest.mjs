// Server-setup battery (2026-12-07, backup servers first):
// the NEW runner-auth endpoint setup/runner/servers and its consent
// gate — provision without a stored grant returns needsAllow and
// starts NOTHING, even when the body smuggles consent:true; with a
// real stored grant it starts a serverOnly/noAccountCreate chain.
// Run: node servertest.mjs. Exit 0 = all met.
// (Companion: servertest.py at the repo root runs this + the
// server_setup tool actions against a stub Worker.)
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

const USER = "919999999999";
const TOK = "a".repeat(48);
const KEK = Buffer.alloc(32, 7).toString("base64");

class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) {
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}

let backupHealthy = true;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes(".test") && u.includes("health")) return backupHealthy ? Response.json({ ok: true, state: true }) : new Response("down", { status: 503 });
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("api.github.com") && u.includes("/runs")) return Response.json({ workflow_runs: [] });
  return new Response("stub-404", { status: 404 });
};

function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: KEK, RUNNER_KEY: "rk-test", GH_TOKEN: "gh-test", GH_REPO: "test/repo", FORWARD_SECRET: "" };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function call(world, path, { method = "GET", body, token = TOK, headers = {} } = {}) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const h = { ...headers };
  if (token) h.authorization = "Bearer " + token;
  if (body !== undefined) h["content-type"] = "application/json";
  const req = new Request("https://worker.test" + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  const d = await res.json().catch(() => ({}));
  return { status: res.status, d };
}

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_servertest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_servertest.mjs").href)).default;

const w = makeWorld();
await w.kv.put("sess:" + TOK, `a:u1:1`);
await w.kv.put(`acct:u1`, JSON.stringify({ uid: "u1", name: "Test", email: "t@test.dev", phone: USER, pwv: 1, pw: "x" }));
await w.kv.put(`ph:${USER}`, "u1");
await w.kv.put(`em:t@test.dev`, "u1");
const RK = { "x-runner-key": "rk-test" };

{ // S1 auth: wrong runner key is refused
  const r = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: { "x-runner-key": "wrong" }, body: { user: USER, action: "status" } });
  check("S1 wrong runner key refused", r.status === 403, JSON.stringify(r.d));
  const r2 = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: {}, body: { user: USER, action: "status" } });
  check("S1 missing runner key refused", r2.status === 403, JSON.stringify(r2.d));
}
{ // S2 status with no grant: empty pool, no consent, no chain
  const r = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "status" } });
  check("S2 status empty pool", r.d.ok === true && r.d.count === 0 && r.d.max === 9 && r.d.poolFull === false, JSON.stringify(r.d));
  check("S2 status no consent no chain", r.d.hasConsent === false && r.d.chainActive === false, JSON.stringify(r.d));
}
{ // S3 provision with NO stored grant: needsAllow, starts nothing
  const r = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "provision" } });
  check("S3 provision without grant is needsAllow", r.d.ok === false && r.d.needsAllow === true && /Allow/.test(r.d.exactTap || ""), JSON.stringify(r.d));
  check("S3 provision without grant starts no chain", (await w.kv.get(`setupchain:${USER}`)) === null);
  check("S3 provision without grant starts no job", (await w.kv.list({ prefix: "setupjob:" })).keys.length === 0);
}
{ // S4 the critical gate: a smuggled consent:true in the body is ignored
  const r = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "provision", consent: true } });
  check("S4 smuggled consent:true still needsAllow", r.d.ok === false && r.d.needsAllow === true, JSON.stringify(r.d));
  check("S4 smuggled consent starts no chain", (await w.kv.get(`setupchain:${USER}`)) === null);
}
{ // S5 with a REAL stored grant (setupconsent scope server): provision starts
  await w.kv.put(`setupconsent:${USER}`, JSON.stringify({ at: Date.now(), scope: "accounts+keys+captchas+server", providers: ["cloudflare"], email: "t@test.dev" }));
  const s = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "status" } });
  check("S5 status shows stored consent", s.d.hasConsent === true, JSON.stringify(s.d));
  const r = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "provision" } });
  check("S5 provision with grant starts", r.d.ok === true && !!r.d.job, JSON.stringify(r.d));
  const chain = JSON.parse((await w.kv.get(`setupchain:${USER}`)) || "null");
  check("S5 chain serverOnly+noAccountCreate", !!chain && chain.serverOnly === true && chain.noAccountCreate === true && chain.providers.join() === "cloudflare");
  const p = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "poll" } });
  check("S5 poll shows running chain + job", p.d.ok === true && p.d.chainActive === true && !!p.d.job && !!p.d.job.state, JSON.stringify(p.d));
  check("S5 poll leaks no secrets", !JSON.stringify(p.d).includes("sessTok") && !JSON.stringify(p.d).includes("appKek") && !/\"seed\"/.test(JSON.stringify(p.d)) && !/\"pass\"/.test(JSON.stringify(p.d)), "");
}
{ // S6 verify: healthy backup shows healthy, down one shows down
  backupHealthy = true;
  const r = await call(w, "/api/servers/register", { method: "POST", body: { base: "https://backup.test/api", account_id: "acc1" } });
  check("S6 healthy backup registers", r.d.ok === true && r.d.servers.length === 1, JSON.stringify(r.d));
  let v = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "verify" } });
  check("S6 verify healthy", v.d.ok === true && v.d.allHealthy === true && v.d.servers[0].healthy === true, JSON.stringify(v.d));
  backupHealthy = false;
  v = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "verify" } });
  check("S6 verify down is honest", v.d.ok === true && v.d.allHealthy === false && v.d.servers[0].healthy === false, JSON.stringify(v.d));
  backupHealthy = true;
}
{ // S7 bad user / bad action are 400s, never a provision
  const r = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: "not-a-user", action: "status" } });
  check("S7 bad user refused", r.status === 400, JSON.stringify(r.d));
  const r2 = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "explode" } });
  check("S7 bad action refused", r2.status === 400, JSON.stringify(r2.d));
}
{ // S8 pool full: 9 backups registered -> provision refuses pool-full
  for (const i of [2, 3, 4, 5, 6, 7, 8, 9]) {
    const r = await call(w, "/api/servers/register", { method: "POST", body: { base: `https://backup${i}.test/api`, account_id: `acc${i}` } });
    check(`S8 backup ${i} registers`, r.d.ok === true, JSON.stringify(r.d));
  }
  const s = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "status" } });
  check("S8 pool full shown", s.d.count === 9 && s.d.poolFull === true, JSON.stringify(s.d));
  const r = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "provision" } });
  check("S8 provision on full pool refused", r.d.ok === false && !r.d.needsAllow && /Pool full/.test(r.d.error || ""), JSON.stringify(r.d));
}
{ // S9 cycle auto-add gate: at 6, normal provision is pool-full but auto-add starts; at 9, auto-add is pool-full too
  const six = [1, 2, 3, 4, 5, 6].map(i => ({ base: `https://backup${i}.test/api`, account_id: `acc${i}` }));
  await w.kv.put(`servers:${USER}`, JSON.stringify({ servers: six }));
  const r1 = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "provision" } });
  check("S9 normal provision at 6 is pool-full", r1.d.ok === false && !r1.d.needsAllow && /Pool full/.test(r1.d.error || ""), JSON.stringify(r1.d));
  await w.kv.delete(`setupchain:${USER}`); // clear the stale S5 chain so the auto-add start is not refused as already-running
  const r2 = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "provision", autoAdd: true } });
  check("S9 auto-add provision at 6 starts a job", r2.d.ok === true && !!r2.d.job, JSON.stringify(r2.d));
  check("S9 auto-add sets 3 remaining", (await w.kv.get(`autoadd:${USER}`)) === "3", String(await w.kv.get(`autoadd:${USER}`)));
  const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({ base: `https://backup${i}.test/api`, account_id: `acc${i}` }));
  await w.kv.put(`servers:${USER}`, JSON.stringify({ servers: nine }));
  const r3 = await call(w, "/api/setup/runner/servers", { method: "POST", token: "", headers: RK, body: { user: USER, action: "provision", autoAdd: true } });
  check("S9 auto-add provision at 9 is pool-full", r3.d.ok === false && /Pool full/.test(r3.d.error || ""), JSON.stringify(r3.d));
}

{ // S10 GHOST-SETUP (2026-12-07): a stranded never-dispatched chain
  // (current null, 10 min old, no outcomes) is cleared and provision
  // restarts instead of answering "already running" until the 7-day TTL.
  await w.kv.delete(`setupchain:${USER}`); // S9 leaves its auto-add chain behind
  await w.kv.delete(`setupdone:${USER}`);
  await w.kv.put(`servers:${USER}`, JSON.stringify({ servers: [] }));
  await w.kv.put(`setupchain:${USER}`, JSON.stringify({ providers: ["cloudflare"], done: [], failed: [], current: null, email: "t@test.dev", pass: "x", at: Date.now() - 10 * 60 * 1000, browser: "profile", startId: null, serverOnly: true }));
  const r = await call(w, "/api/servers/provision", { method: "POST", body: { consent: true, startId: "s10-tap" } });
  check("S10 stranded never-dispatched chain clears, provision restarts", r.d.ok === true && !!r.d.job, JSON.stringify(r.d));
  const fin = JSON.parse((await w.kv.get(`setupdone:${USER}`)) || "null");
  check("S10 stranded chain recorded as stalled", fin && fin.state === "stalled", JSON.stringify(fin));
  const chain2 = JSON.parse((await w.kv.get(`setupchain:${USER}`)) || "null");
  check("S10 new chain carries the tap startId", chain2 && chain2.startId === "s10-tap", JSON.stringify(chain2 && chain2.startId));
  await w.kv.delete(`setupchain:${USER}`);
  await w.kv.delete(`setupdone:${USER}`);
}
{ // S11 GHOST-SETUP: same-tap retry inside the grace returns idempotent
  // ok and starts NO second job (the dropped-response shape).
  const before = (await w.kv.list({ prefix: "setupjob:" })).keys.length;
  await w.kv.put(`setupchain:${USER}`, JSON.stringify({ providers: ["cloudflare"], done: [], failed: [], current: null, email: "t@test.dev", pass: "x", at: Date.now(), browser: "profile", startId: "tap-11", serverOnly: true }));
  const r = await call(w, "/api/servers/provision", { method: "POST", body: { consent: true, startId: "tap-11" } });
  check("S11 same-tap retry is idempotent ok", r.d.ok === true && r.d.idempotent === true, JSON.stringify(r.d));
  const after = (await w.kv.list({ prefix: "setupjob:" })).keys.length;
  check("S11 retry starts no second job", after === before, `${before} -> ${after}`);
  await w.kv.delete(`setupchain:${USER}`);
}
{ // S12 GHOST-SETUP: a genuinely live run (current job running, fresh)
  // still refuses as already-running — the fix must not open the door
  // to duplicate setups.
  const job = "job-live-1";
  await w.kv.put(`setupjob:${job}`, JSON.stringify({ job, user: USER, provider: "cloudflare", state: "running", step: "starting", at: Date.now(), upd: Date.now() }));
  await w.kv.put(`setupchain:${USER}`, JSON.stringify({ providers: ["cloudflare"], done: [], failed: [], current: job, email: "t@test.dev", pass: "x", at: Date.now() - 5 * 60 * 1000, browser: "profile", startId: "tap-12a", serverOnly: true }));
  const r = await call(w, "/api/servers/provision", { method: "POST", body: { consent: true, startId: "tap-12b" } });
  check("S12 live run still refused alreadyRunning", r.d.ok === false && r.d.alreadyRunning === true, JSON.stringify(r.d));
  await w.kv.delete(`setupchain:${USER}`);
  await w.kv.delete(`setupjob:${job}`);
}
{ // S13 GHOST-SETUP: a stale live job (no update 30 min) still stalls
  // via the existing watchdog and lets provision restart (regression).
  const job = "job-stale-1";
  await w.kv.put(`setupjob:${job}`, JSON.stringify({ job, user: USER, provider: "cloudflare", state: "running", step: "starting", at: Date.now() - 30 * 60 * 1000, upd: Date.now() - 30 * 60 * 1000 }));
  await w.kv.put(`setupchain:${USER}`, JSON.stringify({ providers: ["cloudflare"], done: [], failed: [], current: job, email: "t@test.dev", pass: "x", at: Date.now() - 30 * 60 * 1000, browser: "profile", startId: null, serverOnly: true }));
  const r = await call(w, "/api/servers/provision", { method: "POST", body: { consent: true, startId: "tap-13" } });
  check("S13 stale job stalls and provision restarts", r.d.ok === true && !!r.d.job, JSON.stringify(r.d));
  await w.kv.delete(`setupchain:${USER}`);
  await w.kv.delete(`setupjob:${job}`);
}

console.log(`\nservertest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
