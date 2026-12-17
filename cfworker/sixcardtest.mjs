// Six-card battery — CURRENT contract (2026-12-17): the multi-account
// / 6-server loop was INTENTIONALLY disabled 2026-12-13 (free-limit
// account cycling banned; SAFE DEPLOY in divya.js). This battery now
// asserts the fail-closed behavior: every mutating six-card endpoint
// (accounts save, per-account token, loop start/step, phone task)
// refuses with disabled:true + the honest single-server token route,
// seals NO password/token for the disabled route, creates no loop and
// dispatches nothing — while the read-only registry and the legitimate
// single authorized-token save (keys/save) keep working. No password/
// token value may ever appear in a response or a stored record.
// Run: node sixcardtest.mjs
// Negative control (pre-fix code): DIVYA_SRC=/tmp/divya_orig.js node sixcardtest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC_PATH = process.env.DIVYA_SRC || "./divya.js";
const SRC = readFileSync(new URL(SRC_PATH, import.meta.url), "utf8");
writeFileSync("/tmp/_divya_sixcard.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_sixcard.mjs").href)).default;

const CHAIN6 = [
  { idx: 0, sub: "blindworld632", id: "d010d3a0615c97d5fb5866c99947a102", kv: "7ab31f69976043a7bfe9442037f95116" },
  { idx: 1, sub: "jjay57634", id: "ebac1c0a35cd533938a760201e1e4e7d", kv: "28cebd3aa81a49918ccd3524d9234e15" },
  { idx: 2, sub: "aoz709215", id: "f5d78d38b6ffea4db76fb2653e164fa6", kv: "49506b6b12b543738b03729c1133fc1f" },
  { idx: 3, sub: "cc5132929", id: "2117e0f708d741854b872e10ef9d91f1", kv: "9a629a7f9c7c4c6c80fa8b44f07c7e45" },
  { idx: 4, sub: "ccane9846", id: "c3214d5a7d126712fcfd0fbb1cdab6c1", kv: "7d2632e340d34e2689210aa1e69eebf8" },
  { idx: 5, sub: "nytbot6", id: "1e95de20462efa9c79e85a387295f66b", kv: "cdb9a898eb7a4923997a2fbb9f8fed29" },
];
// Dummy secrets — obvious test values, never real. Collected for the
// no-leak sweep at the end (every response must be free of all of them,
// except the single type_password action text, asserted separately).
const SECRETS = [];
const DUMMY_PASS = i => { const p = `SixTest-Pass-${i}-dummy`; SECRETS.push(p); return p; };
const DUMMY_TOK = i => { const t = `cf-six-test-token-${i}-dummy-value`; SECRETS.push(t); return t; };
const PRELOOP_TOK = "cf-preloop-token-dummy-value"; SECRETS.push(PRELOOP_TOK);

const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK: kek, RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "o/r", OWNERS: "919999999999", FRIENDS: "", GROQ_KEY: "", WA_TOKEN: "t", PHONE_ID: "1" };
const ctx = { ps: [], waitUntil(p) { this.ps.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };

// ---- mock Cloudflare / GitHub / health state (test-controlled) --------
const health503 = new Set(); // subs whose /api/health-state is 503
const fixedSubs = new Set(); // subs whose KV was rebound (health flips 200)
let settingsBindings = [{ type: "durable_object_namespace", name: "STATE", class_name: "JulieState" }, { type: "ai", name: "AI" }];
let buildsDelete403 = false; // when true, DELETE build config -> 403 (template token)
let settingsMissingFor = ""; // token fragment whose GET settings -> 404 (never-deployed script)
let brainReply = ""; // canned groq chat-completion content for the phone brain
const cfCalls = []; // every Cloudflare API call (method + path), for assertions

function bearerOf(opts) { const h = (opts && opts.headers) || {}; return String(h.Authorization || h.authorization || "").replace(/^Bearer\s+/i, ""); }
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({ workflow_runs: [] });
  if (u.includes("api.groq.com/openai/v1/models")) return Response.json({ data: [{ id: "llama-3.3-70b-versatile", active: true }] });
  if (u.includes("api.groq.com/openai/v1/chat/completions")) return Response.json({ choices: [{ message: { content: brainReply } }] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts") && !u.includes("/workers/") && !u.includes("/storage/") && !u.includes("/builds/")) {
    const tok = bearerOf(opts);
    if (tok.includes("preloop")) return Response.json({ success: true, result: [{ id: CHAIN6[0].id, name: "PreLoop Acct" }] });
    if (tok.includes("wrong")) return Response.json({ success: true, result: [{ id: "00000000000000000000000000000000", name: "Other Acct" }] });
    return Response.json({ success: true, result: CHAIN6.map((c, i) => ({ id: c.id, name: "Test Acct " + (i + 1) })) });
  }
  if (u.includes("/workers/scripts/divya/settings")) {
    const tok = bearerOf(opts);
    cfCalls.push({ method: opts.method || "GET", path: "settings", tok: tok.slice(0, 12) });
    if ((opts.method || "GET") === "PATCH") {
      try {
        const fd = opts.body; const part = fd && typeof fd.get === "function" ? fd.get("settings") : null;
        const txt = part ? await part.text() : "";
        const j = JSON.parse(txt || "{}");
        if (Array.isArray(j.bindings)) { settingsBindings = j.bindings; const m = u.match(/accounts\/([0-9a-f]+)\//); if (m) { const row = CHAIN6.find(c => c.id === m[1]); if (row) fixedSubs.add(row.sub); } }
      } catch {}
      return Response.json({ success: true, result: { bindings: settingsBindings } });
    }
    if (tok.includes(settingsMissingFor) && settingsMissingFor) return Response.json({ success: false, errors: [{ message: "not found" }] }, { status: 404 });
    return Response.json({ success: true, result: { bindings: settingsBindings, compatibility_date: "2024-11-01" } });
  }
  if (u.includes("/workers/scripts") && (opts.method || "GET") === "GET" && !u.includes("/settings") && !u.includes("/subdomain") && !u.includes("/schedules")) {
    return Response.json({ success: true, result: [{ id: "divya", tag: "tag-test" }] });
  }
  if (u.includes("/builds/workers/tag-test")) {
    cfCalls.push({ method: opts.method || "GET", path: "builds" });
    if ((opts.method || "GET") === "DELETE") {
      if (buildsDelete403) return Response.json({ success: false, errors: [{ message: "Invalid token" }] }, { status: 403 });
      return Response.json({ success: true, result: {} });
    }
    return Response.json({ success: false, errors: [{ message: "not found" }] }, { status: 404 });
  }
  if (u.includes(".workers.dev/api/health-state")) {
    const sub = (u.match(/divya\.([a-z0-9]+)\.workers\.dev/) || [])[1] || "";
    const bad = health503.has(sub) && !fixedSubs.has(sub);
    return bad ? Response.json({ ok: false, state: false }, { status: 503 }) : Response.json({ ok: true, state: true });
  }
  if (u.includes(".workers.dev/api/health")) return new Response(null, { status: 200 });
  return new Response("nf", { status: 404 });
};

async function call(method, p, body, token) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
async function runner(p, body, job) {
  const path = p + (job ? `?job=${job}` : "");
  const r = await worker.fetch(new Request("https://divya.test" + path, { method: "POST", headers: { "content-type": "application/json", "x-runner-key": "test-runner" }, body: JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
async function drain() { await Promise.all(ctx.ps.splice(0)); await new Promise(res => setTimeout(res, 50)); }

let pass = 0, fail = 0;
const responses = []; // every app/runner response JSON, for the no-leak sweep
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok   ", name); } else { fail++; console.log("FAIL ", name, extra); } };
const note = j => { if (j) responses.push(j); };

const tok48 = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
function mkUser(bare, email, name) {
  store.set(`acct:${bare}`, JSON.stringify({ uid: bare, name, email, phone: "", pphone: "", pw: "", pwv: 1, created: Date.now(), google: true }));
  const tok = tok48();
  store.set(`sess:${tok}`, `a:${bare}:1`);
  return { bare, n: "u_" + bare, tok, email };
}
function mkConsent(user) {
  store.set(`setupconsent:${user.n}`, JSON.stringify({ at: Date.now(), scope: "accounts+keys+captchas+server", providers: ["cloudflare"], email: user.email }));
}
const sixEmail = i => `six-test-${i + 1}@example.test`;
async function saveSixAccounts(user, blankPass) {
  const accounts = CHAIN6.map((c, i) => ({ idx: i, email: sixEmail(i), pass: blankPass ? "" : DUMMY_PASS(i) }));
  const r = await call("POST", "/api/setup/servers/accounts", { accounts, consent: true }, user.tok);
  note(r.json); return r;
}
async function saveSixTokens(user) {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const r = await call("POST", "/api/setup/servers/token", { accountId: CHAIN6[i].id, key: DUMMY_TOK(i), consent: true }, user.tok);
    note(r.json); out.push(r);
  }
  return out;
}
async function loopStep(user) {
  // The step lock is 45s; the rig clears it between steps so a
  // sequence of steps can run back-to-back (production callers poll
  // every 30-60s, so the lock never bites there).
  store.delete(`sixloop:step:${user.n}`);
  const r = await call("POST", "/api/setup/servers/loop/step", {}, user.tok);
  note(r.json); await drain(); return r;
}
async function loopGet(user) {
  const r = await call("GET", "/api/setup/servers/loop", undefined, user.tok);
  note(r.json); return r;
}
// Simulate the runner finishing one cloudflare job: terminal progress
// first (the real order), then the result post, then drain the
// waitUntil advances (chain finalize + onboardAdvance auto-next).
async function finishJob(job, status, serverUrl, accountId) {
  await runner("/api/setup/runner/progress", { state: status === "done" ? "done" : "failed", step: status === "done" ? "done" : "failed", note: status === "done" ? "" : "simulated failure" }, job);
  const r = await runner("/api/setup/runner/result", { provider: "cloudflare", status, ...(serverUrl ? { server_url: serverUrl } : {}), ...(accountId ? { account_id: accountId } : {}) }, job);
  await drain(); return r;
}
function loopOf(user) { return JSON.parse(store.get(`sixloop:${user.n}`) || "null"); }

// ---- R1: registry -------------------------------------------------------
const U1 = mkUser("a".repeat(24), "u1@example.test", "User One");
store.set(`em:${U1.email}`, U1.bare); mkConsent(U1);
{
  const r = await call("GET", "/api/setup/servers/chain", undefined, U1.tok); note(r.json);
  check("R1a chain ok + 6 rows", r.json && r.json.ok === true && Array.isArray(r.json.rows) && r.json.rows.length === 6, JSON.stringify(r.json));
  check("R1b rows match the known registry", r.json && Array.isArray(r.json.rows) && r.json.rows.every((row, i) => row.idx === i && row.sub === CHAIN6[i].sub && row.id === CHAIN6[i].id && row.workerUrl === `https://divya.${CHAIN6[i].sub}.workers.dev`), JSON.stringify((r.json && r.json.rows || []).map(x => x.sub)));
  check("R1c no loop yet", r.json && r.json.loop === null);
}

// Negative control (pre-fix code): the six-card endpoints do not
// exist, so the chain returns no rows and the rest of the battery
// cannot run. Abort here with a clear message and exit 1 — the
// expected outcome on pre-fix code (proves the tests exercise the
// new code, not the old). On the fixed build this never triggers.
{
  const probe = await call("GET", "/api/setup/servers/chain", undefined, U1.tok);
  if (!probe.json || !Array.isArray(probe.json.rows)) {
    console.log("\nNEGATIVE CONTROL: six-card endpoints absent on this build (chain returned no rows) — remaining checks cannot run. Expected on pre-fix code.");
    console.log(`\nsixcardtest: ${pass} passed, ${fail} failed (aborted: endpoints absent)`);
    process.exit(1);
  }
}

// ---- R2: accounts save refused (disabled), nothing sealed --------------
const isDisabled = r => r.status === 403 && r.json && r.json.ok === false && r.json.disabled === true && /okka server|One server/i.test(r.json.error || "");
{
  const r = await saveSixAccounts(U1, false);
  check("R2a accounts save refused disabled:true + single-server route", isDisabled(r), JSON.stringify(r.json));
  check("R2b no logins sealed for the disabled route", CHAIN6.every(c => !store.has(`ulogin:${U1.n}:cloudflare:${c.id}`)));
  const bad = await call("POST", "/api/setup/servers/accounts", { accounts: [{ idx: 0, email: "not-an-email", pass: "x".repeat(10) }], consent: true }, U1.tok); note(bad.json);
  check("R2c bad-email submit also refused disabled (no per-row save)", isDisabled(bad), JSON.stringify(bad.json));
}

// ---- R3: blank passwords refused too (no generation, no sealing) -------
{
  const r = await saveSixAccounts(U1, true);
  check("R3a blank passwords refused disabled (no account creation)", isDisabled(r), JSON.stringify(r.json));
  check("R3b no generated passwords sealed", CHAIN6.every(c => !store.has(`ulogin:${U1.n}:cloudflare:${c.id}`)));
  check("R3c no password field in the response", r.json && !("pass" in (r.json || {})) && !(r.json.rows || []).some(x => "pass" in x || "password" in x), JSON.stringify(r.json));
}

// ---- R4: per-account token save refused, nothing sealed -----------------
{
  const rs = await saveSixTokens(U1);
  check("R4a all 6 per-account tokens refused disabled", rs.every(r => isDisabled(r)), JSON.stringify(rs.map(r => r.json)));
  check("R4b no per-account tokens sealed", CHAIN6.every(c => !store.has(`ukey:${U1.n}:cloudflare:${c.id}`)));
  const wrong = await call("POST", "/api/setup/servers/token", { accountId: "00000000000000000000000000000000", key: DUMMY_TOK(0), consent: true }, U1.tok); note(wrong.json);
  check("R4c unknown account rejected", wrong.json && wrong.json.ok === false, JSON.stringify(wrong.json));
  const wrongAcct = await call("POST", "/api/setup/servers/token", { accountId: CHAIN6[1].id, key: "cf-six-test-token-wrong-acct", consent: true }, U1.tok); note(wrongAcct.json);
  check("R4d token of another account rejected", wrongAcct.json && wrongAcct.json.ok === false, JSON.stringify(wrongAcct.json));
}

// ---- R5: the legitimate single authorized-token route still works ------
let PRELOOP_RAW = "";
{
  const r = await call("POST", "/api/keys/save", { provider: "cloudflare", key: PRELOOP_TOK, consent: true }, U1.tok); note(r.json);
  check("R5a single authorized token saved (token-first route)", r.json && r.json.ok === true && r.json.who === "PreLoop Acct", JSON.stringify(r.json));
  PRELOOP_RAW = store.get(`ukey:${U1.n}:cloudflare`) || "";
  check("R5b single token sealed record captured", PRELOOP_RAW.length > 20);
}

// ---- R6: loop start/step refused; no loop, no dispatch, token untouched -
{
  const r = await call("POST", "/api/setup/servers/loop/start", {}, U1.tok); note(r.json); await drain();
  check("R6a loop start refused disabled", isDisabled(r), JSON.stringify(r.json));
  check("R6b no loop record created", loopOf(U1) === null && !store.has(`sixloop:${U1.n}`));
  const st = await loopStep(U1);
  check("R6c loop step refused disabled (endpoint gate), still no loop", isDisabled(st) && loopOf(U1) === null, JSON.stringify(st.json));
  const g = await loopGet(U1);
  check("R6d loop GET still readable (loop null)", g.json && g.json.ok === true && g.json.loop === null, JSON.stringify(g.json));
  check("R6e single token untouched by refused loop", store.get(`ukey:${U1.n}:cloudflare`) === PRELOOP_RAW);
  check("R6f no setup job dispatched", ![...store.keys()].some(k => k.startsWith("setupjob:")));
}

// ---- R7: phone-task (account creation) endpoints refused ----------------
{
  const t = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 0, kind: "cf-prepare" }, U1.tok); note(t.json);
  check("R7a phone-task create refused disabled", isDisabled(t), JSON.stringify(t.json));
  const s = await call("POST", "/api/setup/servers/phone-task/step", { id: "x", snapshot: "Cloudflare Sign Up page." }, U1.tok); note(s.json);
  check("R7b phone-task step refused disabled", isDisabled(s), JSON.stringify(s.json));
  const d = await call("POST", "/api/setup/servers/phone-task/result", { id: "x", state: "done" }, U1.tok); note(d.json);
  check("R7c phone-task result refused disabled", isDisabled(d), JSON.stringify(d.json));
  check("R7d no phone task stored", ![...store.keys()].some(k => k.startsWith("phonetask:")));
}

// ---- R8: registry still readable after refusals; fresh user same gate ---
{
  const r = await call("GET", "/api/setup/servers/chain", undefined, U1.tok); note(r.json);
  check("R8a chain GET ok + 6 rows after refusals", r.json && r.json.ok === true && Array.isArray(r.json.rows) && r.json.rows.length === 6 && r.json.loop === null, JSON.stringify(r.json && { ok: r.json.ok, rows: (r.json.rows || []).length, loop: r.json.loop }));
  const U2 = mkUser("b".repeat(24), "u2@example.test", "User Two");
  store.set(`em:${U2.email}`, U2.bare); mkConsent(U2);
  const r2 = await saveSixAccounts(U2, false);
  check("R8b fresh user accounts save refused too", isDisabled(r2), JSON.stringify(r2.json));
  check("R8c fresh user nothing sealed", CHAIN6.every(c => !store.has(`ulogin:${U2.n}:cloudflare:${c.id}`) && !store.has(`ukey:${U2.n}:cloudflare:${c.id}`)));
}

// ---- R13: no-secret sweep (every response) ------------------------------
{
  // The R12c type_password reply is the ONE sanctioned exception: the
  // password travels in that action text to the app only. Exclude
  // that single field before sweeping.
  const sweep = responses.map(j => { if (j && j.action && j.action.action === "type_password") { const c = JSON.parse(JSON.stringify(j)); delete c.action.text; return c; } return j; });
  const blob = JSON.stringify(sweep);
  const leaks = SECRETS.filter(s => s && s.length >= 8 && blob.includes(s));
  check("R13 no password/token value in any response", leaks.length === 0, leaks.length ? ("leaked: " + leaks.map(s => s.slice(0, 12)).join(",")) : "");
  // Stored records: no plaintext secret anywhere — EXCEPT the
  // setupjob:<id> records, which hold the job's cfToken by design:
  // that is the sanctioned runner handoff (read only by the runner
  // over the x-runner-key channel via setup/runner/job), never by an
  // app response. Everything else (sealed ukey/ulogin ciphertext,
  // loop state, phone-task history) must be secret-free.
  const kvSecrets = [...store.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("setupjob:") && SECRETS.some(s => s && s.length >= 8 && v.includes(s)));
  check("R13b no plaintext secret in stored records", kvSecrets.length === 0, kvSecrets.length ? kvSecrets.length + " records: " + kvSecrets.map(([k]) => k).join(",") : "");
}

console.log(`\nsixcardtest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
