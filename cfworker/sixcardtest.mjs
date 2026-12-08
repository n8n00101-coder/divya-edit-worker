// Six-card 6-server loop battery (Ajju 2026-12-07 21:59 + 22:02 IST):
// one card, six Cloudflare accounts, one submit — then Julie finishes
// all six backup servers herself in a loop (phone-side account + token
// creation where needed, token deploy, verify-before-moving-on, KV
// re-bind + Workers-Builds disable on a 503). A failing server must
// never stop the others. No password/token value may ever appear in a
// response, a stored record, or a log — except the phone brain's
// type_password action text (the documented phone channel), which is
// asserted separately and never lands in stored history.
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

// ---- R2: one submit saves all 6 (passwords supplied) --------------------
{
  const r = await saveSixAccounts(U1, false);
  check("R2a accounts save ok", r.json && r.json.ok === true && Array.isArray(r.json.rows) && r.json.rows.every(x => x.ok === true && x.generated === false), JSON.stringify(r.json));
  check("R2b all 6 logins sealed", CHAIN6.every(c => store.has(`ulogin:${U1.n}:cloudflare:${c.id}`)));
  const bad = await call("POST", "/api/setup/servers/accounts", { accounts: [{ idx: 0, email: "not-an-email", pass: "x".repeat(10) }], consent: true }, U1.tok); note(bad.json);
  check("R2c bad email rejected per-row", bad.json && bad.json.ok === true && bad.json.rows[0] && bad.json.rows[0].ok === false, JSON.stringify(bad.json));
}

// ---- R3: blank password -> Julie generates + seals (never returned) -----
{
  const r = await saveSixAccounts(U1, true);
  check("R3a blank passwords -> generated", r.json && r.json.ok === true && r.json.rows.every(x => x.ok === true && x.generated === true), JSON.stringify(r.json));
  check("R3b generated passwords sealed", CHAIN6.every(c => store.has(`ulogin:${U1.n}:cloudflare:${c.id}`)));
  check("R3c no password field in the response", r.json && !("pass" in (r.json || {})) && !(r.json.rows || []).some(x => "pass" in x || "password" in x), JSON.stringify(r.json));
}

// ---- R4: per-account token save (tested + account-proven) ---------------
{
  const rs = await saveSixTokens(U1);
  check("R4a all 6 tokens saved", rs.every(r => r.json && r.json.ok === true && r.json.sub === CHAIN6[rs.indexOf(r)].sub), JSON.stringify(rs.map(r => r.json)));
  check("R4b tokens sealed per-account", CHAIN6.every(c => store.has(`ukey:${U1.n}:cloudflare:${c.id}`)));
  const wrong = await call("POST", "/api/setup/servers/token", { accountId: "00000000000000000000000000000000", key: DUMMY_TOK(0), consent: true }, U1.tok); note(wrong.json);
  check("R4c unknown account rejected", wrong.json && wrong.json.ok === false, JSON.stringify(wrong.json));
  const wrongAcct = await call("POST", "/api/setup/servers/token", { accountId: CHAIN6[1].id, key: "cf-six-test-token-wrong-acct", consent: true }, U1.tok); note(wrongAcct.json);
  check("R4d token of another account rejected", wrongAcct.json && wrongAcct.json.ok === false, JSON.stringify(wrongAcct.json));
}

// ---- R5: pre-loop single token (restored at loop end) -------------------
// Capture the sealed raw record: the loop must put back this exact
// record (not a staged per-account token) when it finishes.
let PRELOOP_RAW = "";
{
  const r = await call("POST", "/api/keys/save", { provider: "cloudflare", key: PRELOOP_TOK, consent: true }, U1.tok); note(r.json);
  check("R5a pre-loop single token saved", r.json && r.json.ok === true && r.json.who === "PreLoop Acct", JSON.stringify(r.json));
  PRELOOP_RAW = store.get(`ukey:${U1.n}:cloudflare`) || "";
  check("R5b pre-loop raw record captured", PRELOOP_RAW.length > 20);
}

// ---- R6: loop start dispatches account 0 with its OWN token -----------
{
  const r = await call("POST", "/api/setup/servers/loop/start", {}, U1.tok); note(r.json); await drain();
  check("R6a loop start ok", r.json && r.json.ok === true, JSON.stringify(r.json));
  const loop = loopOf(U1);
  check("R6b account 0 deploying with a job", loop && loop.accounts[0].status === "deploying" && typeof loop.accounts[0].jobId === "string" && loop.accounts[0].jobId.length > 4, JSON.stringify(loop && loop.accounts[0]));
  const rec = JSON.parse(store.get(`setupjob:${loop.accounts[0].jobId}`) || "null");
  check("R6c account 0 job carries its own token", rec && rec.cfToken === DUMMY_TOK(0), JSON.stringify(rec && Object.keys(rec || {})));
  check("R6d account 1 token staged for the auto-next", store.has(`ukey:${U1.n}:cloudflare`) && store.has(`ulogin:${U1.n}:cloudflare`), "single slot missing");
  const consent = JSON.parse(store.get(`setupconsent:${U1.n}`) || "null");
  check("R6e consent email staged to account 1", consent && consent.email === sixEmail(1), JSON.stringify(consent && consent.email));
}

// ---- R7: account 0 finishes -> verified, in pool; account 1 dispatches --
{
  const loop = loopOf(U1);
  const f = await finishJob(loop.accounts[0].jobId, "done", `https://divya.${CHAIN6[0].sub}.workers.dev`, CHAIN6[0].id); note(f.json);
  const s = await loopStep(U1);
  const after = loopOf(U1);
  check("R7a account 0 verified + done", after && after.accounts[0].status === "done" && after.accounts[0].verifiedAt > 0, JSON.stringify(after && after.accounts[0]));
  check("R7b account 0 registered in the pool", s.json && s.json.loop && s.json.loop.accounts[0].inPool === true, JSON.stringify(s.json && s.json.loop && s.json.loop.accounts[0]));
  check("R7c account 1 now deploying (auto-next)", after && after.accounts[1].status === "deploying" && typeof after.accounts[1].jobId === "string", JSON.stringify(after && after.accounts[1]));
  check("R7d account 1 job carries its own token", (() => { const rec = JSON.parse(store.get(`setupjob:${after.accounts[1].jobId}`) || "null"); return rec && rec.cfToken === DUMMY_TOK(1); })());
}

// ---- R8: drive 1..5 to done; loop finishes; single token restored ------
{
  for (let i = 1; i < 6; i++) {
    const loop = loopOf(U1);
    check(`R8-pre${i} account ${i} deploying`, loop && loop.accounts[i].status === "deploying" && loop.accounts[i].jobId);
    await finishJob(loop.accounts[i].jobId, "done", `https://divya.${CHAIN6[i].sub}.workers.dev`, CHAIN6[i].id);
    const st2 = await loopStep(U1);
    const after = loopOf(U1);
    check(`R8-${i}a account ${i} done`, after && after.accounts[i].status === "done" && after.accounts[i].verifiedAt > 0, JSON.stringify(after && after.accounts[i]));
    check(`R8-${i}b account ${i} in pool`, st2.json && st2.json.loop && st2.json.loop.accounts[i].inPool === true, JSON.stringify(st2.json && st2.json.loop && st2.json.loop.accounts[i]));
  }
  const final = loopOf(U1);
  check("R8c loop state done", final && final.state === "done", JSON.stringify(final && { state: final.state, statuses: final.accounts.map(a => a.status) }));
  // The keys list carries no `who` (presence only); prove the restore
  // by comparing the sealed single-slot record byte-for-byte with the
  // one captured right after R5 (the pre-loop token), and confirm the
  // list still shows a working cloudflare row.
  const ks = await call("GET", "/api/setup/keys", undefined, U1.tok); note(ks.json);
  const cfRow = (ks.json && ks.json.keys || []).find(k => k.id === "cloudflare");
  check("R8d pre-loop single token restored", cfRow && cfRow.ok === true && store.get(`ukey:${U1.n}:cloudflare`) === PRELOOP_RAW, JSON.stringify(cfRow));
}

// ---- R9: 503 -> Builds-disable + KV rebind -> healthy -> done ----------
// Fresh user so the repair path runs in isolation.
{
  const U2 = mkUser("b".repeat(24), "u2@example.test", "User Two");
  store.set(`em:${U2.email}`, U2.bare); mkConsent(U2);
  await saveSixAccounts(U2, false); await saveSixTokens(U2);
  health503.add(CHAIN6[0].sub); // blind's health-state is 503 until rebound
  let r = await call("POST", "/api/setup/servers/loop/start", {}, U2.tok); note(r.json); await drain();
  check("R9a loop start ok", r.json && r.json.ok === true);
  let loop = loopOf(U2);
  await finishJob(loop.accounts[0].jobId, "done", `https://divya.${CHAIN6[0].sub}.workers.dev`, CHAIN6[0].id);
  await loopStep(U2); // register fails on the 503 -> account 1 dispatched, account 0 verifying
  await loopStep(U2); // verifying -> repairing (Builds delete + KV rebind)
  await loopStep(U2); // re-verify -> healthy -> registered -> done
  loop = loopOf(U2);
  check("R9b 503 repaired via builds-off", loop && loop.accounts[0].repair === "builds-off", JSON.stringify(loop && loop.accounts[0]));
  check("R9c account 0 done after repair", loop && loop.accounts[0].status === "done" && loop.accounts[0].verifiedAt > 0, JSON.stringify(loop && loop.accounts[0]));
  check("R9d KV rebind actually called (PATCH settings)", cfCalls.some(c => c.method === "PATCH" && c.path === "settings"));
  check("R9e Builds delete actually called", cfCalls.some(c => c.method === "DELETE" && c.path === "builds"));
  health503.clear(); fixedSubs.clear(); settingsBindings = [{ type: "durable_object_namespace", name: "STATE", class_name: "JulieState" }, { type: "ai", name: "AI" }];
}

// ---- R10: Builds API 403 -> honest 'builds-dashboard', no fake success --
{
  const U3 = mkUser("c".repeat(24), "u3@example.test", "User Three");
  store.set(`em:${U3.email}`, U3.bare); mkConsent(U3);
  await saveSixAccounts(U3, false); await saveSixTokens(U3);
  buildsDelete403 = true;
  health503.add(CHAIN6[0].sub);
  let r = await call("POST", "/api/setup/servers/loop/start", {}, U3.tok); note(r.json); await drain();
  let loop = loopOf(U3);
  await finishJob(loop.accounts[0].jobId, "done", `https://divya.${CHAIN6[0].sub}.workers.dev`, CHAIN6[0].id);
  await loopStep(U3); await loopStep(U3); await loopStep(U3);
  loop = loopOf(U3);
  check("R10a builds 403 recorded honestly", loop && loop.accounts[0].repair === "builds-dashboard", JSON.stringify(loop && loop.accounts[0]));
  // The server IS healthy and registered (the KV rebind alone fixed
  // it), so "done" is genuine — the Builds caveat is recorded on the
  // row (repair "builds-dashboard": dashboard Disconnect still
  // needed so the next auto-deploy cannot strip the KV again), not
  // hidden. A faked success would show no caveat at all.
  check("R10b done genuinely, Builds caveat kept", loop && loop.accounts[0].status === "done" && loop.accounts[0].repair === "builds-dashboard" && loop.accounts[0].verifiedAt > 0, JSON.stringify(loop && loop.accounts[0]));
  check("R10c loop continued to account 1", loop && loop.accounts[1].status === "deploying", JSON.stringify(loop && loop.accounts[1]));
  buildsDelete403 = false; health503.clear(); fixedSubs.clear();
}

// ---- R11: a failing account never stops the others ---------------------
// Account 0's job fails. The loop repairs it (Builds delete ok, KV
// rebind fails — the script was never deployed, settings 404), and
// re-deploys it at once (the failed job's chain is already final, so
// no chain is live). That second job also fails, so the loop marks
// account 0 failed honestly — and in the SAME step the advance
// dispatches account 1. Accounts 1-5 then finish normally.
{
  const U4 = mkUser("d".repeat(24), "u4@example.test", "User Four");
  store.set(`em:${U4.email}`, U4.bare); mkConsent(U4);
  await saveSixAccounts(U4, false); await saveSixTokens(U4);
  settingsMissingFor = "cf-six-tes"; // U4's tokens -> GET settings 404 (never deployed)
  health503.add(CHAIN6[0].sub);
  let r = await call("POST", "/api/setup/servers/loop/start", {}, U4.tok); note(r.json); await drain();
  let loop = loopOf(U4);
  await finishJob(loop.accounts[0].jobId, "failed");
  await loopStep(U4); // account 0: verifying -> repairing (rebind fails) -> re-deploy job 2
  loop = loopOf(U4);
  check("R11-pre account 0 re-deployed after repair failure", loop && loop.accounts[0].status === "deploying" && loop.accounts[0].jobId && loop.accounts[0].attempts === 2 && loop.accounts[0].repair === "redeploy", JSON.stringify(loop && loop.accounts[0]));
  await finishJob(loop.accounts[0].jobId, "failed");
  await loopStep(U4); // job 2 failed -> verifying -> repairing -> rebind fails -> attempts 2 -> failed; advance dispatches account 1
  loop = loopOf(U4);
  check("R11a account 0 failed honestly", loop && loop.accounts[0].status === "failed" && loop.accounts[0].failReason, JSON.stringify(loop && loop.accounts[0]));
  check("R11b account 1 dispatched in the same step", loop && loop.accounts[1].status === "deploying" && loop.accounts[1].jobId, JSON.stringify(loop && loop.accounts[1]));
  for (let i = 1; i < 6; i++) {
    loop = loopOf(U4);
    check(`R11-mid${i} account ${i} deploying`, loop && loop.accounts[i].status === "deploying" && loop.accounts[i].jobId);
    await finishJob(loop.accounts[i].jobId, "done", `https://divya.${CHAIN6[i].sub}.workers.dev`, CHAIN6[i].id);
    await loopStep(U4);
    const after = loopOf(U4);
    check(`R11-mid${i}b account ${i} done`, after && after.accounts[i].status === "done", JSON.stringify(after && after.accounts[i]));
  }
  loop = loopOf(U4);
  check("R11c accounts 1-5 all done", loop && [1, 2, 3, 4, 5].every(i => loop.accounts[i].status === "done"), JSON.stringify(loop && loop.accounts.map(a => a.status)));
  check("R11d loop state done (all terminal)", loop && loop.state === "done", JSON.stringify(loop && loop.state));
  settingsMissingFor = ""; health503.clear(); fixedSubs.clear();
}

// ---- R12: phone brain (signup -> type, password substitution, token_ready, ask_human) ----
// The brain never sees a password or a token value; stored step history
// holds op names only.
{
  const U5 = mkUser("e".repeat(24), "u5@example.test", "User Five");
  store.set(`em:${U5.email}`, U5.bare); mkConsent(U5);
  await saveSixAccounts(U5, false);
  const gk = await call("POST", "/api/keys/save", { provider: "groq", key: "gsk-six-test-dummy", consent: true }, U5.tok); note(gk.json);
  check("R12-pre groq key saved for the brain", gk.json && gk.json.ok === true, JSON.stringify(gk.json));
  const t = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 0, kind: "cf-prepare" }, U5.tok); note(t.json);
  check("R12a phone task created", t.json && t.json.ok === true && t.json.task && t.json.task.id, JSON.stringify(t.json));
  const taskId = t.json.task && t.json.task.id;
  const signupShot = "Cloudflare Sign Up page. Email field. Password field. Create account button.";
  brainReply = JSON.stringify({ action: "type", text: "six-test-1@example.test", selector: "email field" });
  let s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: signupShot }, U5.tok); note(s.json);
  check("R12b brain returns the type action", s.json && s.json.ok === true && s.json.action && s.json.action.action === "type" && s.json.action.text === "six-test-1@example.test", JSON.stringify(s.json));
  const pass = DUMMY_PASS(0);
  brainReply = JSON.stringify({ action: "type_password", selector: "password field" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Create account page. Password field." }, U5.tok); note(s.json);
  check("R12c type_password substituted server-side", s.json && s.json.ok === true && s.json.action && s.json.action.action === "type_password" && s.json.action.text === pass, JSON.stringify(s.json && s.json.action && { action: s.json.action.action, len: String(s.json.action.text || "").length }));
  const saved = JSON.parse(store.get(`phonetask:${U5.n}:${taskId}`) || "null");
  check("R12d stored history holds op names only (no password)", saved && !JSON.stringify(saved.steps || []).includes(pass), JSON.stringify(saved && saved.steps));
  const tok40 = "A".repeat(40); SECRETS.push(tok40);
  brainReply = JSON.stringify({ action: "token_ready" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Your API Token is ready. Copy it: " + tok40 }, U5.tok); note(s.json);
  check("R12e token_ready action (no value)", s.json && s.json.ok === true && s.json.action && s.json.action.action === "token_ready" && !("text" in s.json.action), JSON.stringify(s.json));
  check("R12f no token value in the step response", s.json && !JSON.stringify(s.json).includes(tok40));
  brainReply = JSON.stringify({ action: "ask_human", prompt: "Human check on screen" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Verify you are human." }, U5.tok); note(s.json);
  check("R12g ask_human action", s.json && s.json.ok === true && s.json.action && s.json.action.action === "ask_human", JSON.stringify(s.json));
  const done = await call("POST", "/api/setup/servers/phone-task/result", { id: taskId, state: "done" }, U5.tok); note(done.json);
  check("R12h task result recorded", done.json && done.json.ok === true && done.json.task && done.json.task.state === "done", JSON.stringify(done.json));
}

// ---- R12b: driver lock (v208 M73) — two drivers, one task ---------------
// Main app + bubble chatWebView both poll; only the driver holding the
// 45s claim may step the task. A busy caller gets busy:true, no brain
// call, no step appended. The lock clears on terminal transitions.
{
  const U6 = mkUser("f".repeat(24), "u6@example.test", "User Six");
  store.set(`em:${U6.email}`, U6.bare); mkConsent(U6);
  await saveSixAccounts(U6, false);
  const gk = await call("POST", "/api/keys/save", { provider: "groq", key: "gsk-six-test-dummy", consent: true }, U6.tok); note(gk.json);
  const t = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 0, kind: "cf-prepare" }, U6.tok); note(t.json);
  const taskId = t.json.task && t.json.task.id;
  const stored = () => JSON.parse(store.get(`phonetask:${U6.n}:${taskId}`) || "null");
  check("R12b-pre phone task created", !!taskId, JSON.stringify(t.json));
  // (a) driver A claims; driver B (fresh claim) gets busy, no brain call, no step appended.
  brainReply = JSON.stringify({ action: "type", text: "driver-a@example.test" });
  let s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Cloudflare Sign Up page.", last: { op: "goto", ok: true, detail: "" }, driver: "main-aaa111" }, U6.tok); note(s.json);
  check("R12b-a driver A claims (gets an action)", s.json && s.json.ok === true && !s.json.busy && s.json.action && s.json.action.action === "type", JSON.stringify(s.json));
  const stepsAfterA = (stored() && stored().steps || []).length;
  check("R12b-a2 A's last appended", stepsAfterA === 1, JSON.stringify(stored() && stored().steps));
  // Change the brain reply: if B reached the brain it would get "scroll".
  brainReply = JSON.stringify({ action: "scroll", dir: "down" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Cloudflare Sign Up page.", last: { op: "type", ok: true, detail: "" }, driver: "bubble-bbb222" }, U6.tok); note(s.json);
  check("R12b-b driver B gets busy:true (no brain call)", s.json && s.json.ok === true && s.json.busy === true && !s.json.action, JSON.stringify(s.json));
  check("R12b-c busy call appends no step", (stored() && stored().steps || []).length === stepsAfterA, JSON.stringify(stored() && stored().steps));
  check("R12b-d busy response carries no driver id", s.json && !JSON.stringify(s.json).includes("main-aaa111") && !JSON.stringify(s.json).includes("bubble-bbb222"));
  // (b) same driver A renews — returns an action, not busy.
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Cloudflare Sign Up page.", last: { op: "type", ok: true, detail: "" }, driver: "main-aaa111" }, U6.tok); note(s.json);
  check("R12b-e same driver renews (scroll action, not busy)", s.json && s.json.ok === true && !s.json.busy && s.json.action && s.json.action.action === "scroll", JSON.stringify(s.json));
  // (c) after 45s the claim expires and driver B can claim.
  const rec = stored(); rec.driverAt = Date.now() - 46000; store.set(`phonetask:${U6.n}:${taskId}`, JSON.stringify(rec));
  brainReply = JSON.stringify({ action: "back" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Cloudflare Sign Up page.", last: { op: "scroll", ok: true, detail: "" }, driver: "bubble-bbb222" }, U6.tok); note(s.json);
  check("R12b-f expired claim lets driver B claim (back action)", s.json && s.json.ok === true && !s.json.busy && s.json.action && s.json.action.action === "back", JSON.stringify(s.json));
  // (e1) terminal via step (done) clears the lock.
  brainReply = JSON.stringify({ action: "done", answer: "token created" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId, snapshot: "Done.", last: { op: "back", ok: true, detail: "" }, driver: "bubble-bbb222" }, U6.tok); note(s.json);
  check("R12b-g done via step", s.json && s.json.ok === true && s.json.action && s.json.action.action === "done", JSON.stringify(s.json));
  check("R12b-g2 lock cleared on done", stored() && stored().driver === "" && stored().driverAt === 0, JSON.stringify({ driver: stored() && stored().driver, driverAt: stored() && stored().driverAt }));
  // (e2) terminal via step (fail) clears the lock.
  const t2 = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 1, kind: "cf-prepare" }, U6.tok); note(t2.json);
  const taskId2 = t2.json.task && t2.json.task.id;
  brainReply = JSON.stringify({ action: "type", text: "x@example.test" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId2, snapshot: "Page.", driver: "main-aaa111" }, U6.tok); note(s.json);
  brainReply = JSON.stringify({ action: "fail", reason: "test fail" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId2, snapshot: "Page.", last: { op: "type", ok: true, detail: "" }, driver: "main-aaa111" }, U6.tok); note(s.json);
  check("R12b-h fail via step", s.json && s.json.ok === true && s.json.action && s.json.action.action === "fail", JSON.stringify(s.json));
  const stored2 = JSON.parse(store.get(`phonetask:${U6.n}:${taskId2}`) || "null");
  check("R12b-h2 lock cleared on fail", stored2 && stored2.driver === "" && stored2.driverAt === 0, JSON.stringify({ driver: stored2 && stored2.driver, driverAt: stored2 && stored2.driverAt }));
  // (e3/e4) terminal via result (done + failed) clears the lock.
  const t3 = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 2, kind: "cf-prepare" }, U6.tok); note(t3.json);
  const taskId3 = t3.json.task && t3.json.task.id;
  brainReply = JSON.stringify({ action: "type", text: "x@example.test" });
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId3, snapshot: "Page.", driver: "main-aaa111" }, U6.tok); note(s.json);
  const r3 = await call("POST", "/api/setup/servers/phone-task/result", { id: taskId3, state: "done" }, U6.tok); note(r3.json);
  const stored3 = JSON.parse(store.get(`phonetask:${U6.n}:${taskId3}`) || "null");
  check("R12b-i lock cleared on result done", r3.json && r3.json.ok === true && stored3 && stored3.driver === "" && stored3.driverAt === 0, JSON.stringify({ driver: stored3 && stored3.driver, driverAt: stored3 && stored3.driverAt }));
  const t4 = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 3, kind: "cf-prepare" }, U6.tok); note(t4.json);
  const taskId4 = t4.json.task && t4.json.task.id;
  s = await call("POST", "/api/setup/servers/phone-task/step", { id: taskId4, snapshot: "Page.", driver: "main-aaa111" }, U6.tok); note(s.json);
  const r4 = await call("POST", "/api/setup/servers/phone-task/result", { id: taskId4, state: "failed", detail: "test" }, U6.tok); note(r4.json);
  const stored4 = JSON.parse(store.get(`phonetask:${U6.n}:${taskId4}`) || "null");
  check("R12b-j lock cleared on result failed", r4.json && r4.json.ok === true && stored4 && stored4.driver === "" && stored4.driverAt === 0, JSON.stringify({ driver: stored4 && stored4.driver, driverAt: stored4 && stored4.driverAt }));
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
