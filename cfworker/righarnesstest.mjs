// RIG HARNESS (2026-12-16) — the no-test-session fix loop.
// LABEL: RIG ONLY, NOT LIVE. This runs the REAL Worker code
// (cfworker/divya.js) in-process against in-memory KV and fully
// mocked providers (Cloudflare / OpenRouter / Supabase / GitHub
// dispatch / brain). The rig session is seeded directly into the
// in-memory store: NO real account, NO signup, NO password, NO
// Ajju tap, NO network. A green run proves Julie's staged-plan
// machinery end-to-end (server -> keys -> supabase -> frontend/app
// + plugin order) and its honest blockers; it does NOT prove any
// live provider, live server, or phone behaviour.
// Run: node cfworker/righarnesstest.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0, passes = 0;
function check(cond, label, extra) {
  console.log((cond ? "PASS " : "FAIL ") + label + (!cond && extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 400) : ""));
  if (cond) passes++; else fails++;
}
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
// Mock-only values, built at runtime (never real credentials).
const SB_TOKEN = "sbp_" + "A".repeat(36);
const SB_PUB = "sb_publishable_" + "P".repeat(24);
const SB_SECRET = "sb_secret_" + "S".repeat(24);
const SB_REF = "abcdefghijklmnopqrst";
const OR_KEY = "dummy-or-" + "k".repeat(40);
const CF_TOKEN = "dummy-cf-" + "t".repeat(36);
let probeVal = "", dispatches = [], unmocked = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url), h = opts.headers || {};
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "rigacct", name: "Rig" }] });
  if (u.includes("rig-server.example.workers.dev/api/health-state")) return Response.json({ ok: true, state: true });
  if (u.includes("api.github.com")) { dispatches.push(u); return new Response(null, { status: 204 }); }
  if (u === "https://openrouter.ai/api/v1/auth/keys") return Response.json({ key: OR_KEY });
  if (u === "https://openrouter.ai/api/v1/models") return Response.json({ data: [] });
  if (u === "https://openrouter.ai/api/v1/key") return h.Authorization === `Bearer ${OR_KEY}` ? Response.json({ data: { label: "Julie" } }) : Response.json({ error: {} }, { status: 401 });
  if (u.includes(".supabase.co/rest/v1/julie_health")) return h.apikey === SB_PUB ? Response.json(probeVal ? [{ id: "julie", probe: probeVal }] : []) : Response.json({ message: "bad" }, { status: 401 });
  if (u.startsWith("https://api.supabase.com/")) {
    const tok = String(h.Authorization || "").replace(/^Bearer /, "");
    if (tok !== SB_TOKEN) return Response.json({ message: "unauthorized" }, { status: 401 });
    const p = u.slice("https://api.supabase.com".length);
    let body = null; try { body = opts.body ? JSON.parse(opts.body) : null; } catch {}
    if (p === "/v1/organizations") return Response.json([{ slug: "org-one", name: "One" }]);
    if (p === "/v1/projects" && (opts.method || "GET") === "GET") return Response.json([{ ref: SB_REF, name: "todo-db", organization_slug: "org-one", region: "ap-south-1", status: "ACTIVE_HEALTHY", created_at: "2026-12-01T00:00:00Z" }]);
    if (p === `/v1/projects/${SB_REF}/api-keys?reveal=true`) return Response.json([{ type: "secret", name: "default", api_key: SB_SECRET }, { type: "publishable", name: "default", api_key: SB_PUB }]);
    if (/^\/v1\/projects\/[a-z0-9]+\/config\/auth$/.test(p)) return Response.json(opts.method === "PATCH" ? { external_email_enabled: true } : { external_email_enabled: true, site_url: "https://example.com" });
    if (/^\/v1\/projects\/[a-z0-9]+\/database\/query$/.test(p) && opts.method === "POST") {
      const q = String((body && body.query) || "");
      if (q.includes("julie:verify")) { const todo = q.includes("'todos'"); return Response.json([{ tables: todo ? 4 : 3, rls_tables: todo ? 4 : 3, policies: todo ? 5 : 4, private_bucket: true }], { status: 201 }); }
      if (q.includes("julie:probe")) { const m = q.match(/'julie', '([0-9a-f]+)'/); probeVal = m ? m[1] : ""; return Response.json([{ probe: probeVal }], { status: 201 }); }
      return Response.json([], { status: 201 });
    }
    return Response.json({ message: "not found" }, { status: 404 });
  }
  if (u.includes("graph.facebook.com")) return Response.json({ messages: [{ id: "wamid.rig" }] });
  unmocked.push(u);
  return new Response("rig-stub-404", { status: 404 });
};
let seq = 0;
function rigUser() { // rig-only session, seeded in-memory; not a real account
  seq++;
  const num = "91981000" + String(2000 + seq), uid = "urig" + seq;
  const tok = (seq.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0"); // appAuth requires 48-hex session tokens
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Rig", email: `rig${seq}@example.test`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "rig-runner", GH_TOKEN: "ghp_rig", GH_REPO: "owner/repo", OWNERS: "910000000001", FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "rig-gemini" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(method, p, body, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const auth = u => ({ authorization: `Bearer ${u.tok}` });
const chat = (u, text) => call("POST", "/api/chat", { text, lang: "te" }, auth(u));
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const planOf = u => { const id = store.get(`chatpending:${u.num}:fullstack`); return id ? rec(`chatjob:${id}`) : null; };
const agentJobs = u => [...store.keys()].filter(k => k.startsWith("setupjob:")).map(rec).filter(j => j && j.user === u.num && j.provider === "agent");
const stage = (plan, id) => plan && plan.stages.find(x => x.id === id);
const ORDER = "server setup cheyu, API keys setup cheyu, Supabase backend setup cheyu, frontend todo app build cheyu";

console.log("RIG ONLY — mocked providers, in-memory KV, seeded rig session; NOT live, no real account/signup/password.\n");

// --- Phase A: nothing connected -> honest blockers, frontend still runs ---
{
  const u = rigUser();
  const r = await chat(u, ORDER);
  const plan = planOf(u), j = agentJobs(u)[0];
  check(r.json.intent === "fullstack" && plan && JSON.stringify(plan.stages.map(x => x.id)) === '["server","keys","supabase","frontend"]', "A: one staged plan server->keys->supabase->frontend", r.json);
  check(stage(plan, "server").status === "blocked" && stage(plan, "server").blocker === "no_authorized_cloudflare_token", "A: server blocked, exact blocker", plan && plan.stages);
  check(stage(plan, "keys").status === "blocked" && stage(plan, "supabase").status === "blocked" && stage(plan, "supabase").blocker === "no_supabase_token", "A: keys+supabase blocked honestly", plan && plan.stages);
  check(stage(plan, "frontend").status === "running" && j && /Do not fake/.test(j.task) && /server=blocked/.test(j.task), "A: frontend agent job carries stage truth + do-not-fake", j && j.task);
  // Runner (rig) reports the frontend job done through Julie's own
  // runner channel; status ask must reconcile plan -> frontend done,
  // and the plan must end "blocked" (3 stages blocked), not pending forever.
  const rr = await call("POST", "/api/setup/runner/result?job=" + j.job, { provider: "agent", status: "done", answer: "rig app built" }, { "x-runner-key": "rig-runner" });
  check(rr.json && rr.json.ok === true, "A: runner result accepted via runner channel", rr.json);
  const s = await chat(u, "fullstack ayindha?");
  const plan2 = planOf(u);
  check(stage(plan2, "frontend").status === "done" && plan2.state === "blocked" && s.json.pending === false, "A: reconcile frontend done; plan state=blocked, not pending-forever", { plan: plan2, s: s.json });
}

// --- Phase B: equipped through Julie's own endpoints (mocked providers) ---
{
  const u = rigUser();
  let r = await call("POST", "/api/keys/save", { provider: "cloudflare", key: CF_TOKEN, consent: true }, auth(u));
  check(r.json.ok === true && !r.text.includes(CF_TOKEN), "B: Cloudflare token saved sealed via keys/save", r.json);
  r = await call("POST", "/api/servers/register", { base: "https://rig-server.example.workers.dev/api", account_id: "rigacct" }, auth(u));
  check(r.json.ok === true && r.json.servers.length === 1, "B: server registered after health-state check", r.json);
  r = await call("POST", "/api/keys/openrouter", { code: "rig-authorized-code", verifier: "v".repeat(43) }, auth(u));
  check(r.json.ok === true && !r.text.includes(OR_KEY), "B: OpenRouter key created via PKCE exchange, sealed", r.json);
  r = await call("POST", "/api/supabase/connect", { token: SB_TOKEN, consent: true }, auth(u));
  check(r.json.ok === true && !r.text.includes(SB_TOKEN), "B: Supabase token connected sealed", r.json);
  r = await call("POST", "/api/supabase/app-env", { ref: SB_REF, consent: true }, auth(u));
  check(r.json.ok === true && r.json.env.SUPABASE_PUBLISHABLE_KEY === SB_PUB && !r.text.includes(SB_SECRET), "B: Supabase app env wired, publishable only", r.json);
  r = await call("POST", "/api/supabase/setup", { ref: SB_REF, template: "todo", consent: true }, auth(u));
  check(r.json.ok === true && r.json.setup.verified === true, "B: Supabase schema/Auth/RLS verified (mocked)", r.json);

  const cr = await chat(u, ORDER);
  const plan = planOf(u), j = agentJobs(u)[0];
  check(cr.json.intent === "fullstack" && stage(plan, "server").status === "done", "B: server stage done (already set up)", plan && plan.stages);
  check(stage(plan, "keys").status === "done", "B: keys stage done (working key already sealed, no redundant chain)", plan && plan.stages);
  check(stage(plan, "supabase").status === "done", "B: supabase stage done (schema verified)", plan && plan.stages);
  check(stage(plan, "frontend").status === "running" && j && j.task.includes(`SUPABASE_URL=https://${SB_REF}.supabase.co`) && j.task.includes(SB_PUB) && !j.task.includes(SB_SECRET) && !j.task.includes(SB_TOKEN) && !j.task.includes(OR_KEY) && !j.task.includes(CF_TOKEN), "B: frontend job has publishable env, zero secrets", j && j.task);
  const rr = await call("POST", "/api/setup/runner/result?job=" + j.job, { provider: "agent", status: "done", answer: "rig todo app built + html_app_check pass" }, { "x-runner-key": "rig-runner" });
  const s = await chat(u, "fullstack status enti?");
  const plan2 = planOf(u);
  check(rr.json.ok === true && plan2.state === "done" && plan2.stages.every(x => x.status === "done") && s.json.pending === false, "B: full staged plan completes done end-to-end (rig)", { plan: plan2, s: s.json });
}

// --- Phase C: plugin + app orders reach the agent machinery ---
{
  const u = rigUser();
  const r = await chat(u, "oka word counter plugin build cheyu");
  const j = agentJobs(u)[0];
  check(r.json.agent_started === true && j && /plugin/.test(j.task) && /index\.html/.test(j.task), "C: plugin build order starts agent app job", { r: r.json, task: j && j.task });
}
{
  const u = rigUser();
  const r = await chat(u, "build a todo app for me");
  check(r.json.intent === "app" && r.json.agent_started === true && agentJobs(u).length === 1, "C: plain app order still starts agent job", r.json);
}

// --- Phase D: frontend reconcile must not steal another job / hang ---
{
  const u = rigUser();
  const id = "rigplan-d1";
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: u.num, kind: "fullstack", state: "running", request: "frontend app build cheyu", lang: "te", at: Date.now(), upd: Date.now(), stages: [{ id: "frontend", status: "running", job: "rig-missing-job" }] }));
  store.set(`chatpending:${u.num}:fullstack`, id);
  // an unrelated finished agent job is the user's current job
  store.set(`setupjob:rigother1`, JSON.stringify({ job: "rigother1", user: u.num, provider: "agent", task: "other", state: "done", at: Date.now(), upd: Date.now() }));
  store.set(`agentcur:${u.num}`, JSON.stringify({ job: "rigother1" }));
  const s = await chat(u, "fullstack ayindha?");
  const plan = planOf(u);
  check(stage(plan, "frontend").status === "blocked" && stage(plan, "frontend").blocker === "agent_record_missing", "D: missing frontend job record -> blocked, never stolen from other job, never hangs running", { plan, s: s.json });
}

// --- Hygiene: no secret in KV plaintext, no unmocked network ---
{
  const kv = [...store.values()].join("\n");
  check(![SB_TOKEN, SB_SECRET, OR_KEY, CF_TOKEN].some(x => kv.includes(x)), "hygiene: no mock secret in KV plaintext");
  check(unmocked.length === 0, "hygiene: zero unmocked network calls (rig is fully offline)", unmocked.slice(0, 5));
  check(dispatches.length >= 3, "hygiene: agent dispatches went to mocked GitHub only", dispatches);
}
console.log(`\nrigharnesstest (RIG, not live): ${passes} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
