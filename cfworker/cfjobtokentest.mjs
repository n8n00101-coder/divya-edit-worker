// Job-fetch shape battery (2026-12-07, blind token miss): the token
// must survive from the provision dispatch to the driver's fetch.
//
// Proves, against the real Worker code (mock KV + mock fetch, no
// network): (1) serversProvision -> setupStartNext stores the job
// record WITH cfToken, noAccountCreate true, flow "token"; (2) the
// driver's fetch endpoint setup/runner/job returns that record
// INTACT, cfToken included; (3) the same record is refused without
// the runner key (the token travels only over the authenticated
// runner channel). The driver-side drop (run_flow's entry wall) is
// covered by cfwalltokentest.py; this file pins the Worker side.
// Run: node cfjobtokentest.mjs
// Negative control (pre-fix code): DIVYA_SRC=/tmp/divya_orig.js node cfjobtokentest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC_PATH = process.env.DIVYA_SRC || "./divya.js";
const SRC = readFileSync(new URL(SRC_PATH, import.meta.url), "utf8");
writeFileSync("/tmp/_divya_cfjobtoken.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_cfjobtoken.mjs").href)).default;

const TOKEN = "cf-test-" + "k".repeat(32); // dummy token, NOT a real secret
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

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({ workflow_runs: [] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "acct-test", name: "Test Acct" }] });
  return new Response("nf", { status: 404 });
};

async function call(method, p, body, token) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
async function runner(p, body) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method: "POST", headers: { "content-type": "application/json", "x-runner-key": "test-runner" }, body: JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
async function runnerGet(p, key) {
  const headers = { "x-runner-key": key || "test-runner" };
  const r = await worker.fetch(new Request("https://divya.test" + p, { method: "GET", headers }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
async function drain() { await Promise.all(ctx.ps.splice(0)); await new Promise(res => setTimeout(res, 50)); }

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok   ", name); } else { fail++; console.log("FAIL ", name, extra); } };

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
async function sealCloudflare(user) {
  const r = await call("POST", "/api/keys/save", { provider: "cloudflare", key: TOKEN, consent: true }, user.tok);
  return r.json && r.json.ok === true;
}
async function provision(userN) {
  const r = await runner("/api/setup/runner/servers", { user: userN, action: "provision" });
  await drain();
  if (!r.json || !r.json.ok) return { ok: false, job: null, rec: null, resp: r.json, status: r.status };
  const rec = JSON.parse(store.get(`setupjob:${r.json.job}`) || "null");
  return { ok: true, job: r.json.job, rec };
}

// ---- fixture: blind-shaped user, token under the exact chain uid ------
const U = mkUser("a".repeat(24), "blindworld632@gmail.com", "Arjun");
store.set(`em:${U.email}`, U.bare); mkConsent(U);
check("seal token under exact uid", await sealCloudflare(U));

const P = await provision(U.n);
check("provision ok", P.ok, JSON.stringify(P.resp));
check("stored job record carries cfToken", P.rec && P.rec.cfToken === TOKEN, JSON.stringify(P.rec && Object.keys(P.rec || {})));
check("stored job has noAccountCreate true", P.rec && P.rec.noAccountCreate === true, JSON.stringify(P.rec && { noAccountCreate: P.rec.noAccountCreate }));
check("stored job flow is token, provider cloudflare", P.rec && P.rec.flow === "token" && P.rec.provider === "cloudflare", JSON.stringify(P.rec && { flow: P.rec.flow, provider: P.rec.provider }));

// ---- the driver's fetch: setup/runner/job ------------------------------
const fetched = await runnerGet(`/api/setup/runner/job?job=${P.job}`);
check("runner/job returns the job", fetched.json && fetched.json.ok === true && fetched.json.job && fetched.json.job.job === P.job, JSON.stringify(fetched.json && Object.keys(fetched.json || {})));
check("fetched job carries cfToken intact", fetched.json && fetched.json.job && fetched.json.job.cfToken === TOKEN, "cfToken missing from the fetched job");
check("fetched job carries noAccountCreate", fetched.json && fetched.json.job && fetched.json.job.noAccountCreate === true, "noAccountCreate missing from the fetched job");
check("fetched job carries poolAccountIds", fetched.json && fetched.json.job && Array.isArray(fetched.json.job.poolAccountIds), "poolAccountIds missing from the fetched job");

// ---- the token travels ONLY over the authenticated runner channel ------
const noAuth = await runnerGet(`/api/setup/runner/job?job=${P.job}`, "wrong-key");
check("runner/job without the runner key is refused", noAuth.status === 403, `status ${noAuth.status}`);
check("refused response carries no token", !JSON.stringify(noAuth.json || {}).includes(TOKEN) && !noAuth.text.includes(TOKEN), "token leaked in a refused response");

console.log(`\ncfjobtokentest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
