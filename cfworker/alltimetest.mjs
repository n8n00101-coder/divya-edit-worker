// All-Time Allow battery (2026-12-07, Ajju: one allow for a whole task —
// "standing authorization" / "blanket approval" scoped to THAT task
// only, so Julie finishes the task without asking again). Proves: grant
// (default kinds = every class except payment; explicit payment kind
// IS covered), read-back, bad taskId 400, auto-grant through the
// permission broker via the current-task resolution (a covered sub-allow
// passes without a prompt, the grant is logged in the task record, and
// the audit entry records basis "alltime"), an uncovered kind still
// asks, a revoked allow stops auto-grants, a different task's allow
// does not apply, idempotent grant, unauthenticated 401, revoke of a
// nonexistent task 404. The auto-grant probe is POST /api/keys/save
// (permCheck "key_setup", no consent): denied -> needsAllow; allowed
// -> the short-key error (the key itself is never tested — no provider
// call is made, so no real key is needed).
// Run: node alltimetest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_alltime.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_alltime.mjs").href)).default;

const USER = "919999999999";
const TOK = "a".repeat(48); // appAuth requires 48 lowercase hex chars

class KVStub {
  constructor() { this.m = new Map(); this.puts = []; }
  async get(k, opts) {
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v, opts) { this.puts.push({ k, v: typeof v === "string" ? v : String(v) }); this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  return new Response("stub-404", { status: 404 });
};
function makeWorld() {
  const kv = new KVStub();
  const env = {
    KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "",
  };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function authWorld(w) { await w.kv.put("sess:" + TOK, USER); w.kv.puts = []; }
async function call(world, path, body, { auth = true, method = "POST" } = {}) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const headers = { "content-type": "application/json" };
  if (auth) headers.authorization = "Bearer " + TOK;
  const req = new Request("https://worker.test" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify({ lang: "en", ...(body || {}) }) });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  const r = await res.json().catch(() => ({}));
  return { status: res.status, r };
}
async function setCurrentTask(w, taskId) {
  await w.kv.put(`agentcur:${USER}`, JSON.stringify({ job: taskId }));
  await w.kv.put(`setupjob:${taskId}`, JSON.stringify({ job: taskId, provider: "agent", state: "running", task: "test task" }));
}
async function clearCurrentTask(w) {
  await w.kv.delete(`agentcur:${USER}`);
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  ok  " + name); }
  else { fail++; console.log(" FAIL  " + name + (extra !== undefined ? " :: " + JSON.stringify(extra).slice(0, 300) : "")); }
}

const w = makeWorld();
await authWorld(w);

// 1. Grant with default kinds: every class except payment.
let g = await call(w, "/api/tasks/allow", { taskId: "task-alpha", task: "test task alpha" });
check("grant default -> 200", g.status === 200 && g.r.ok === true, g);
check("grant default kinds include key_setup + browser + agent + server_setup",
  ["key_setup", "browser", "agent", "server_setup"].every(k => (g.r.kinds || []).includes(k)), g.r.kinds);
check("grant default kinds EXCLUDE payment", !(g.r.kinds || []).includes("payment"), g.r.kinds);
check("grant default is not revoked", g.r.revoked === false, g.r);

// 2. Grant with explicit kinds including payment: payment IS covered.
g = await call(w, "/api/tasks/allow", { taskId: "task-beta", task: "pay task", kinds: ["payment", "key_setup"] });
check("grant explicit payment -> 200 + payment covered", g.status === 200 && g.r.ok === true && (g.r.kinds || []).includes("payment"), g);

// 3. Grant with a bad taskId -> 400.
g = await call(w, "/api/tasks/allow", { taskId: "", task: "x" });
check("grant bad taskId -> 400 bad_task", g.status === 400 && g.r.error === "bad_task", g);
g = await call(w, "/api/tasks/allow", { task: "no id at all" });
check("grant missing taskId -> 400 bad_task", g.status === 400 && g.r.error === "bad_task", g);

// 4. GET state reads the record back.
let st = await call(w, "/api/tasks/allow?taskId=task-alpha", undefined, { method: "GET" });
check("GET state -> 200 + record", st.status === 200 && st.r.ok === true && st.r.alltime && st.r.alltime.taskId === "task-alpha" && st.r.alltime.revoked === false, st);
check("GET state kinds match the grant", !!(st.r.alltime && Array.isArray(st.r.alltime.kinds) && st.r.alltime.kinds.includes("key_setup") && !st.r.alltime.kinds.includes("payment")), st.r.alltime);
st = await call(w, "/api/tasks/allow?taskId=no-such-task", undefined, { method: "GET" });
check("GET missing task -> ok + null", st.status === 200 && st.r.ok === true && st.r.alltime === null, st);

// 5. Auto-grant via the current-task resolution (the core): the agent
// job is the current task, its allow covers key_setup, so keys/save
// passes permCheck WITHOUT consent — the short key then fails on its
// own validation (never reaches a provider test).
await setCurrentTask(w, "task-alpha");
let ks = await call(w, "/api/keys/save", { provider: "openrouter", key: "shortkey" });
check("auto-grant: keys/save passes permCheck (short-key error, not needsAllow)",
  ks.status === 400 && ks.r.needsAllow !== true && /look like a key/.test(String(ks.r.error || "")), ks);
// the grant is logged in the task record (kind + time — no silent grants)
st = await call(w, "/api/tasks/allow?taskId=task-alpha", undefined, { method: "GET" });
check("auto-grant logged in the task record", !!(st.r.alltime && Array.isArray(st.r.alltime.grants) && st.r.alltime.grants.some(x => x.cls === "key_setup" && typeof x.at === "number")), st.r.alltime && st.r.alltime.grants);
// the audit entry records basis "alltime": device/register (permCheck
// "device_local", no consent) passes via the allow, registers a device
// (light — KV only, no provider call), and writes the audit "done" entry.
const dv = await call(w, "/api/device/register", { name: "rig laptop" });
check("auto-grant: device/register passes permCheck (ok)", dv.status === 200 && dv.r.ok === true && dv.r.device && dv.r.device.id, { status: dv.status, ok: dv.r.ok });
const au = await call(w, "/api/audit", undefined, { method: "GET" });
check("audit records basis alltime", Array.isArray(au.r.entries) && au.r.entries.some(e => e.basis === "alltime" && e.cls === "device_local" && e.result === "done"), (au.r.entries || []).slice(0, 5));

// 6. An uncovered kind still asks: a narrow grant (browser only) does
// NOT cover key_setup, so keys/save denies.
await call(w, "/api/tasks/allow", { taskId: "task-gamma", task: "narrow task", kinds: ["browser"] });
await setCurrentTask(w, "task-gamma");
ks = await call(w, "/api/keys/save", { provider: "openrouter", key: "shortkey" });
check("uncovered kind still asks (needsAllow)", ks.status === 400 && ks.r.needsAllow === true, ks);

// 7. A revoked allow stops auto-grants at once.
let rv = await call(w, "/api/tasks/allow/revoke", { taskId: "task-alpha" });
check("revoke -> 200 + revoked", rv.status === 200 && rv.r.ok === true && rv.r.revoked === true, rv);
await setCurrentTask(w, "task-alpha");
ks = await call(w, "/api/keys/save", { provider: "openrouter", key: "shortkey" });
check("revoked allow stops auto-grants (needsAllow)", ks.status === 400 && ks.r.needsAllow === true, ks);
st = await call(w, "/api/tasks/allow?taskId=task-alpha", undefined, { method: "GET" });
check("GET after revoke shows revoked", st.r.alltime && st.r.alltime.revoked === true, st.r.alltime);

// 8. A different task's allow does not apply: the current task has no
// allow at all, so keys/save denies even though task-beta is granted.
await setCurrentTask(w, "task-zeta");
ks = await call(w, "/api/keys/save", { provider: "openrouter", key: "shortkey" });
check("different task's allow does not apply (needsAllow)", ks.status === 400 && ks.r.needsAllow === true, ks);
await clearCurrentTask(w);
ks = await call(w, "/api/keys/save", { provider: "openrouter", key: "shortkey" });
check("no current task at all -> still asks (needsAllow)", ks.status === 400 && ks.r.needsAllow === true, ks);

// 9. Grant is idempotent: granting the same task twice is fine.
g = await call(w, "/api/tasks/allow", { taskId: "task-beta", task: "pay task", kinds: ["payment", "key_setup"] });
check("re-grant idempotent -> 200 + same kinds", g.status === 200 && g.r.ok === true && (g.r.kinds || []).includes("payment"), g);

// 10. Unauthenticated -> 401.
g = await call(w, "/api/tasks/allow", { taskId: "task-unauth" }, { auth: false });
check("unauthenticated grant -> 401", g.status === 401, g);
st = await call(w, "/api/tasks/allow?taskId=task-alpha", undefined, { method: "GET", auth: false });
check("unauthenticated read -> 401", st.status === 401, st);

// 11. Revoke of a nonexistent task -> 404.
rv = await call(w, "/api/tasks/allow/revoke", { taskId: "no-such-task" });
check("revoke nonexistent -> 404", rv.status === 404 && rv.r.error === "not_found", rv);

console.log(`\nalltimetest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
