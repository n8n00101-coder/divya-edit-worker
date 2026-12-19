// Host-failover battery (Ajju 2026-12-03): auto-shift across 4 servers
// with test proof, plus the Worker provisioning/registration path.
//  A) App pool (app/api_pool.js): primary 500 -> server 2 unreachable ->
//     server 3 1101 -> server 4 serves the chat reply; stepwise shifts
//     1->2->3->4; return to primary when healthy; 401 is an answer,
//     never a shift; all-down is an honest throw with attempts.
//  B) Worker (divya.js): health-state probe; servers list/register
//     (healthy accepted, unhealthy + bad address refused); provision
//     needs consent and starts a serverOnly/noAccountCreate chain whose
//     job carries the seed; a mocked provisioning result registers the
//     backup; bootstrap/seed carries account+session+key to a fresh
//     backup world where /api/me + /api/chat then work; videos-list
//     cache + runner heartbeat throttle cut repeat reads/writes.
// Run: node failovertest.mjs [--verbose]. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
import { createRequire } from "module";

const VERBOSE = process.argv.includes("--verbose");
let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

/* ---------- A) app pool ---------- */
const require = createRequire(import.meta.url);
const { createJulieApiPool } = require("../app/api_pool.js");

function fakeResp(status, body, isJson = true) {
  const txt = isJson ? JSON.stringify(body) : String(body);
  return {
    status, ok: status >= 200 && status < 300,
    clone() { return fakeResp(status, body, isJson); },
    async text() { return txt; },
    async json() { return JSON.parse(txt); },
  };
}
const SERVERS = [
  { id: "primary", name: "Julie server 1", bases: ["https://s1.test/api"] },
  { id: "backup2", name: "Backup server 2", bases: ["https://s2.test/api"] },
  { id: "backup3", name: "Backup server 3", bases: ["https://s3.test/api"] },
  { id: "backup4", name: "Backup server 4", bases: ["https://s4.test/api"] },
];
function poolWorld(behavior) {
  let clock = 1000000;
  const events = [];
  const pool = createJulieApiPool({
    servers: SERVERS,
    now: () => clock,
    probeMs: 60000, cooldownBaseMs: 1000, cooldownCapMs: 5000,
    onStatus: e => events.push(e),
    fetchImpl: async (url) => {
      const host = new URL(url).host;
      const b = behavior[host];
      if (!b) throw new Error("no route " + host);
      return b(url);
    },
  });
  return { pool, events, tick: ms => { clock += ms; } };
}
const down500 = () => fakeResp(500, "Internal Server Error", false);
const down1101 = () => fakeResp(503, "error code: 1101 worker threw exception", false);
const unreachable = () => { throw new Error("ECONNREFUSED"); };
const chatOk = name => url => url.includes("health") ? fakeResp(200, { ok: true, state: true }) : fakeResp(200, { ok: true, reply: "reply from " + name });

{ // A1: 1(500) -> 2(unreachable) -> 3(1101) -> 4 serves the chat reply
  const w = poolWorld({ "s1.test": down500, "s2.test": unreachable, "s3.test": down1101, "s4.test": chatOk("server 4") });
  const r = await w.pool.request("chat", { method: "POST" });
  const d = await r.response.json();
  check("A1 chat reply succeeds on server 4", d.reply === "reply from server 4", JSON.stringify(d));
  check("A1 shifted flag set", r.shifted === true && r.server.id === "backup4");
  check("A1 attempts order 1,2,3", r.attempts.map(a => a.server).join(",") === "primary,backup2,backup3", JSON.stringify(r.attempts));
  check("A1 active is server 4", w.pool.getState().activeId === "backup4" && w.pool.getState().usingBackup === true);
}
{ // A2: stepwise 1->2, then 2 dies ->3, then 3 dies ->4
  const beh = { "s1.test": down500, "s2.test": chatOk("server 2"), "s3.test": chatOk("server 3"), "s4.test": chatOk("server 4") };
  const w = poolWorld(beh);
  let r = await w.pool.request("chat", { method: "POST" });
  check("A2 shift 1->2", r.server.id === "backup2" && (await r.response.json()).reply === "reply from server 2");
  beh["s2.test"] = unreachable; w.tick(2000);
  r = await w.pool.request("chat", { method: "POST" });
  check("A2 shift 2->3", r.server.id === "backup3" && (await r.response.json()).reply === "reply from server 3");
  beh["s3.test"] = down500; w.tick(2000);
  r = await w.pool.request("chat", { method: "POST" });
  check("A2 shift 3->4", r.server.id === "backup4" && (await r.response.json()).reply === "reply from server 4");
}
{ // A3: return to primary when healthy again
  const beh = { "s1.test": down500, "s2.test": chatOk("server 2"), "s3.test": chatOk("server 3"), "s4.test": chatOk("server 4") };
  const w = poolWorld(beh);
  await w.pool.request("chat", { method: "POST" });
  check("A3 on backup first", w.pool.getState().activeId === "backup2");
  beh["s1.test"] = chatOk("server 1");
  w.tick(61000); // past probe interval
  const r = await w.pool.request("chat", { method: "POST" });
  check("A3 returns to primary", r.server.id === "primary" && (await r.response.json()).reply === "reply from server 1");
  check("A3 return-primary event fired", w.events.some(e => e.type === "return-primary"));
}
{ // A4: 401 is an answer (backup needs its own login), never a shift
  const w = poolWorld({ "s1.test": () => fakeResp(401, { ok: false, error: "login" }), "s2.test": chatOk("server 2"), "s3.test": chatOk("s3"), "s4.test": chatOk("s4") });
  const r = await w.pool.request("me", {});
  check("A4 401 returned, no shift", r.response.status === 401 && r.server.id === "primary" && r.attempts.length === 0);
}
{ // A5: all down -> honest throw with every attempt
  const w = poolWorld({ "s1.test": down500, "s2.test": unreachable, "s3.test": down1101, "s4.test": down500 });
  let err = null;
  try { await w.pool.request("chat", { method: "POST" }); } catch (e) { err = e; }
  check("A5 all-down throws net", !!err && err.message === "net");
  check("A5 attempts cover 4 servers", !!err && err.attempts.length === 4, JSON.stringify(err && err.attempts));
  check("A5 all-down event fired", w.events.some(e => e.type === "all-down"));
}
{ // A6: pool cap 4 + dedupe
  const w = poolWorld({});
  const okSet = w.pool.setServers([...SERVERS, { id: "x5", name: "X5", bases: ["https://s5.test/api"] }, { id: "dup", name: "Dup", bases: ["https://s1.test/api"] }]);
  check("A6 pool capped at 5", okSet && w.pool.getState().servers.length === 5);
}
{ // A7 (v156): quota-dead server -> kind serverLimit + HARD STOP (no refetch in cooldown)
  let fetches = 0;
  const quotaDead = url => { fetches++; return url.includes("health-state") ? fakeResp(503, { ok: false, state: false }) : fakeResp(500, { ok: false, error: "server error" }); };
  const w = poolWorld({ "s1.test": quotaDead, "s2.test": quotaDead, "s3.test": quotaDead, "s4.test": quotaDead });
  let err = null;
  try { await w.pool.request("chat", { method: "POST" }); } catch (e) { err = e; }
  check("A7 quota error kind is serverLimit", !!err && err.kind === "serverLimit", JSON.stringify(err && err.kind));
  const afterFirst = fetches;
  let err2 = null;
  try { await w.pool.request("chat", { method: "POST" }); } catch (e) { err2 = e; }
  check("A7 hard stop: zero fetches during cooldown", !!err2 && err2.hardStop === true && fetches === afterFirst, `fetches ${afterFirst}->${fetches}`);
  const pd = await w.pool.probeDetail(SERVERS[0]);
  check("A7 probeDetail names serverLimit", pd.ok === false && pd.kind === "serverLimit", JSON.stringify(pd));
  const afterProbe = fetches;
  await w.pool.probeDetail(SERVERS[0]);
  check("A7 probe result cached (no extra fetch)", fetches === afterProbe, `fetches ${afterProbe}->${fetches}`);
}
{ // A8 (v156): unreachable everywhere -> kind network, no hard stop (may recover)
  let fetches = 0;
  const down = () => { fetches++; throw new Error("ECONNREFUSED"); };
  const w = poolWorld({ "s1.test": down, "s2.test": down, "s3.test": down, "s4.test": down });
  let err = null;
  try { await w.pool.request("chat", { method: "POST" }); } catch (e) { err = e; }
  check("A8 unreachable kind is network", !!err && err.kind === "network", JSON.stringify(err && err.kind));
  const afterFirst = fetches;
  try { await w.pool.request("chat", { method: "POST" }); } catch {}
  check("A8 network failure still retries (no hard stop)", fetches > afterFirst, `fetches ${afterFirst}->${fetches}`);
}

/* ---------- B) worker ---------- */
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_failovertest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_failovertest.mjs").href)).default;

const USER = "919999999999";
const TOK = "a".repeat(48);
const KEK = Buffer.alloc(32, 7).toString("base64");

class KVStub {
  constructor() { this.m = new Map(); this.gets = 0; this.puts = 0; this.getKeys = []; }
  async get(k, opts) {
    this.gets++; this.getKeys.push(k);
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v) { this.puts++; this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}

let backupHealthy = true;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("statedead.test")) return u.includes("health-state") ? Response.json({ ok: false, state: false }, { status: 503 }) : Response.json({ ok: true }); // live 2026-12-15 shape
  if (u.includes(".test") && u.includes("health")) return backupHealthy ? Response.json({ ok: true, state: true }) : new Response("down", { status: 503 });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "ownacct", name: "Own" }] });
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("api.github.com") && u.includes("/runs")) return Response.json({ workflow_runs: [] });
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) return Response.json({ choices: [{ message: { content: "Sare, backup nunchi reply." } }] });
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

const w = makeWorld();
await w.kv.put("sess:" + TOK, USER);
await w.kv.put(`acct:${"u1"}`, JSON.stringify({ uid: "u1", name: "Test", email: "t@test.dev", phone: USER, pwv: 1, pw: "x" }));
await w.kv.put("sess:" + TOK, `a:u1:1`);
await w.kv.put(`em:t@test.dev`, "u1");

{ // B1 health-state
  const r = await call(w, "/api/health-state", { token: "" });
  check("B1 health-state ok", r.d.ok === true && r.d.state === true, JSON.stringify(r.d));
}
{ // B2 servers list + register healthy/unhealthy/bad
  let r = await call(w, "/api/servers");
  check("B2 empty pool", r.d.ok === true && r.d.servers.length === 0);
  backupHealthy = true;
  r = await call(w, "/api/servers/register", { method: "POST", body: { base: "https://backup.test/api", account_id: "acc1" } });
  check("B2 healthy backup registered", r.d.ok === true && r.d.servers.length === 1 && r.d.servers[0].base === "https://backup.test/api", JSON.stringify(r.d));
  backupHealthy = false;
  r = await call(w, "/api/servers/register", { method: "POST", body: { base: "https://backup2.test/api" } });
  check("B2 unhealthy backup refused honestly", r.d.ok === false && /respond avvatledu/.test(r.d.error || ""), JSON.stringify(r.d));
  r = await call(w, "/api/servers/register", { method: "POST", body: { base: "not-a-url" } });
  check("B2 bad address refused", r.d.ok === false, JSON.stringify(r.d));
  backupHealthy = true;
  r = await call(w, "/api/servers/register", { method: "POST", body: { base: "https://statedead.test/api" } });
  check("B2 state-dead (health-state 503, health 200) refused", r.d.ok === false, JSON.stringify(r.d));
}
{ // B3 single-authorized provision: empty pool + sealed mocked token only
  await w.kv.delete(`servers:${USER}`); // cap is 1 since safe deploy; B2 pool would (correctly) block
  let r0 = await call(w, "/api/servers/provision", { method: "POST", body: { consent: true } });
  check("B3 no token = pending mini task, no dispatch chain", r0.d.ok === false && r0.d.pending === true && !!r0.d.phoneTask && !(await w.kv.get(`setupchain:${USER}`)), JSON.stringify(r0.d));
  const sv = await call(w, "/api/keys/save", { method: "POST", body: { provider: "cloudflare", key: "authorized-cf-token-123456", consent: true } });
  check("B3 mocked authorized token sealed", sv.d.ok === true, JSON.stringify(sv.d));
  // v235: the first consent:true call above SAVED the one Allow, so a
  // no-consent call now legitimately passes on standing consent.
  // Clear the saved Allow to test the truly-no-consent refusal.
  for (const k of [`setupconsent:${USER}`, `permgrant:${USER}`, `setupalways:${USER}`]) await w.kv.delete(k);
  let r = await call(w, "/api/servers/provision", { method: "POST", body: {} });
  check("B3 provision without consent refused", r.d.ok === false && /Allow/.test(r.d.error || ""), JSON.stringify(r.d));
  r = await call(w, "/api/servers/provision", { method: "POST", body: { consent: true } });
  check("B3 provision starts", r.d.ok === true && !!r.d.job, JSON.stringify(r.d));
  const chain = JSON.parse((await w.kv.get(`setupchain:${USER}`)) || "null");
  check("B3 chain serverOnly+noAccountCreate", !!chain && chain.serverOnly === true && chain.noAccountCreate === true && chain.providers.join() === "cloudflare");
  const job = JSON.parse((await w.kv.get(`setupjob:${r.d.job}`)) || "null");
  check("B3 job carries flags", !!job && job.serverOnly === true && job.noAccountCreate === true);
  check("B3 job carries seed (runner-only)", !!job && !!job.seed && job.seed.user === USER && !!job.seed.acct && job.seed.sessTok === TOK);
  const st = await call(w, "/api/setup/status");
  check("B3 seed never reaches the app", !JSON.stringify(st.d).includes("sessTok") && !JSON.stringify(st.d).includes("appKek"), "");
  // B4 mocked provisioning result registers the backup
  const rr = await call(w, `/api/setup/runner/result?job=${r.d.job}`, { method: "POST", token: "", headers: { "x-runner-key": "rk-test" }, body: { provider: "cloudflare", status: "done", account_id: "acc9", server_url: "https://backup9.test/api" } });
  check("B4 result accepted", rr.d.ok === true, JSON.stringify(rr.d));
  const pool = JSON.parse((await w.kv.get(`servers:${USER}`)) || "{}");
  check("B4 backup in pool after provisioning", (pool.servers || []).some(x => x.base === "https://backup9.test/api" && x.accountId === "acc9"), JSON.stringify(pool));
}
{ // B5 bootstrap/seed into a FRESH backup world; same login + chat work
  const bw = makeWorld();
  const seed = { user: USER, acct: { uid: "u1", name: "Test", email: "t@test.dev", phone: USER, pwv: 1, pw: "x" }, sessTok: TOK, sessVal: "a:u1:1", keys: { groq: "gk-user" }, umem: JSON.stringify({ notes: [] }), h: JSON.stringify([{ role: "user", content: "hi" }]), hmem: "[]", instr: "[]", runnerKey: "rk-test", appKek: KEK };
  let r = await call(bw, "/api/bootstrap/seed", { method: "POST", token: "", headers: { "x-runner-key": "wrong" }, body: { seed } });
  check("B5 seed refused without runner key", r.status === 403, JSON.stringify(r.d));
  r = await call(bw, "/api/bootstrap/seed", { method: "POST", token: "", headers: { "x-runner-key": "rk-test" }, body: { seed } });
  check("B5 seed lands", r.d.ok === true && r.d.seeded.includes("account") && r.d.seeded.includes("session") && r.d.seeded.includes("key:groq"), JSON.stringify(r.d));
  const me = await call(bw, "/api/me");
  check("B5 same login works on backup", me.d.ok === true && me.d.account && me.d.account.email === "t@test.dev", JSON.stringify(me.d));
  const chat = await call(bw, "/api/chat", { method: "POST", body: { text: "hi", lang: "te" } });
  check("B5 chat reply works on backup", chat.d.ok === true && typeof chat.d.reply === "string" && chat.d.reply.length > 0, JSON.stringify(chat.d).slice(0, 200));
}
{ // B6 videos cache: second list call inside 10s does not re-walk history
  await w.kv.put(`histcount:${USER}`, "1");
  await w.kv.put(`hist:${USER}:1`, JSON.stringify({ n: 1, state: "done", has_result: true, topic: "x", kind: "long", lang: "te", job: "j1" }));
  await w.kv.put(`histjob:j1`, `${USER}:1`);
  const r1 = await call(w, "/api/videos");
  check("B6 videos list ok", r1.d.ok === true && r1.d.videos.length >= 1, JSON.stringify(r1.d).slice(0, 160));
  const before = w.kv.getKeys.filter(k => k.startsWith("histcount:")).length;
  const r2 = await call(w, "/api/videos");
  const after = w.kv.getKeys.filter(k => k.startsWith("histcount:")).length;
  check("B6 second list served from cache", r2.d.ok === true && after === before, `histcount gets ${before} -> ${after}`);
}
{ // B7 heartbeat throttle: identical running posts write once
  const job = "hbjob1";
  await w.kv.put(`jobown:${job}`, USER);
  await w.kv.put(`appedit:${USER}`, JSON.stringify({ job, state: "running", note: "render", pct: 40, upd: Date.now() }));
  await w.kv.put(`histjob:${job}`, `${USER}:1`);
  const putsBefore = w.kv.puts;
  const r = await call(w, `/api/runner/state?job=${job}`, { method: "POST", token: "", headers: { "x-runner-key": "rk-test" }, body: { state: "running", note: "render", pct: 40 } });
  check("B7 identical heartbeat throttled", r.d.ok === true && r.d.throttled === true, JSON.stringify(r.d));
  check("B7 throttled heartbeat wrote nothing", w.kv.puts === putsBefore, `puts ${putsBefore} -> ${w.kv.puts}`);
  const r2 = await call(w, `/api/runner/state?job=${job}`, { method: "POST", token: "", headers: { "x-runner-key": "rk-test" }, body: { state: "running", note: "render", pct: 55 } });
  check("B7 changed heartbeat writes", r2.d.ok === true && !r2.d.throttled && w.kv.puts > putsBefore, JSON.stringify(r2.d));
}

{ // A9 (2026-12-19): seeded-session fallback — backup has no own
  // token stored in the app, primary 500s, pool must still try the
  // backup with the primary session token (seeded at provision).
  const seen = {};
  const w = poolWorld({
    "s1.test": down500,
    "s2.test": (url, o) => { seen.s2 = o && o.headers && o.headers.authorization; return chatOk("server 2")(url); },
    "s3.test": chatOk("server 3"), "s4.test": chatOk("server 4"),
  });
  // poolWorld fetchImpl drops opts; wrap: recreate with opts capture
  const pool2 = createJulieApiPool({ servers: SERVERS, onStatus: () => {}, fetchImpl: async (url, o) => {
    const host = new URL(url).host;
    if (host === "s1.test") return down500();
    seen[host] = o && o.headers && o.headers.authorization;
    return chatOk(host)(url);
  }});
  const r = await pool2.request("chat", { method: "POST", requiresAuth: true, authForServer: id => id === "primary" ? "tok-seeded" : "", authFallback: "tok-seeded" });
  check("A9 shift to backup with seeded session token", r.server.id === "backup2" && r.shifted === true, r.server.id);
  check("A9 backup received the seeded token", seen["s2.test"] === "Bearer tok-seeded", String(seen["s2.test"]));
}
{ // A10: fallback 401 on backup2 (never seeded) continues to backup3,
  // never returns the 401 as a logout, never cools the healthy server.
  const pool3 = createJulieApiPool({ servers: SERVERS, onStatus: () => {}, fetchImpl: async (url) => {
    const host = new URL(url).host;
    if (host === "s1.test") return down500();
    if (host === "s2.test") return url.includes("health") ? fakeResp(200, { ok: true, state: true }) : fakeResp(401, { ok: false, session_invalid: true });
    return chatOk(host)(url);
  }});
  const r = await pool3.request("chat", { method: "POST", requiresAuth: true, authForServer: id => id === "primary" ? "tok-x" : "", authFallback: "tok-x" });
  check("A10 fallback 401 continues to next server", r.server.id === "backup3", r.server.id);
  check("A10 attempt recorded as auth", r.attempts.some(a => a.server === "backup2" && a.kind === "auth"), JSON.stringify(r.attempts));
  check("A10 healthy backup2 not cooled down", pool3.getState().servers.find(s => s.id === "backup2").down === false);
}

console.log(`\nfailovertest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
