// Device-local route + visible setup progress battery (Ajju 2026-12-06).
// Fake KV + stubbed fetch only. Run: node devicesetuptest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_devicesetup.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_devicesetup.mjs").href)).default;

const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK: kek, RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "o/r", OWNERS: "", FRIENDS: "", GROQ_KEY: "", WA_TOKEN: "t", PHONE_ID: "1" };
const ctx = { ps: [], waitUntil(p) { this.ps.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };

let dispatches = 0;
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("/dispatches")) { dispatches++; return new Response(null, { status: 204 }); }
  if (u.includes("backup1.test/api/health-state")) return Response.json({ ok: true, state: true });
  if (u.includes("backup2.test/api/health-state")) return Response.json({ ok: false, state: false }, { status: 503 });
  if (u.includes("backup2.test/api/health")) return Response.json({ ok: false }, { status: 503 });
  if (u.includes("graph.facebook.com")) return Response.json({ messages: [{ id: "wamid.t" }] });
  return new Response("nf", { status: 404 });
};

let TOKEN = "";
async function call(method, p, body, tok = TOKEN, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${tok}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok   ", name); } else { fail++; console.log("FAIL ", name, extra); } };

let r = await call("POST", "/api/auth/signup", { name: "Device User", email: "device@example.com", password: "TestPass123!" }, "");
check("signup ok", r.json && r.json.ok, JSON.stringify(r.json));
TOKEN = r.json.token;
const uid = [...store.keys()].find(k => k.startsWith("onboard:"));
const N = uid ? uid.slice("onboard:".length) : "";

// Device pairing requires explicit Allow.
r = await call("POST", "/api/device/register", { name: "Test laptop" });
check("device register without Allow denied", r.json && r.json.ok === false && r.json.needsAllow === true, JSON.stringify(r.json));
r = await call("POST", "/api/device/register", { name: "Test laptop", consent: true });
check("device register with Allow returns one-time token", r.json && r.json.ok && typeof r.json.token === "string" && r.json.token.length >= 32, JSON.stringify(r.json && { ok: r.json.ok }));
const DTOK = r.json.token;
check("device record stores hash, not token", !!rec(`device:${N}`) && rec(`device:${N}`).hash && !JSON.stringify(rec(`device:${N}`)).includes(DTOK));

r = await call("GET", "/api/device/status");
check("device status fresh+permitted", r.json && r.json.device && r.json.device.permitted && r.json.device.fresh, JSON.stringify(r.json));

// Fresh permitted device gets the agent job; cloud dispatch is skipped.
const beforeDispatch = dispatches;
r = await call("POST", "/api/agent", { task: "make a small checklist file for setup proof" });
check("agent job routes to device", r.json && r.json.ok && r.json.route === "device", JSON.stringify(r.json));
check("device route skips cloud dispatch", dispatches === beforeDispatch, String(dispatches));
const job = r.json.job;
check("job record route=device", rec(`setupjob:${job}`) && rec(`setupjob:${job}`).route === "device");

// Device runner auth + scoped job claim.
r = await call("POST", "/api/device/runner/jobs", {}, "", { "x-device-token": "wrong" });
check("wrong device token rejected", r.status === 403, String(r.status));
r = await call("POST", "/api/device/runner/heartbeat", {}, "", { "x-device-token": DTOK });
check("heartbeat ok", r.json && r.json.ok && r.json.fresh, JSON.stringify(r.json));
r = await call("POST", "/api/device/runner/jobs", {}, "", { "x-device-token": DTOK });
check("device claims own job", r.json && r.json.job && r.json.job.job === job && /checklist/.test(r.json.job.task), JSON.stringify(r.json));
r = await call("POST", "/api/device/runner/agentsteps", { job, step: { n: 1, tool: "file_write", arg: "x", ok: true, result: "wrote" } }, "", { "x-device-token": DTOK });
check("device records step", r.json && r.json.ok && r.json.steps === 1, JSON.stringify(r.json));

r = await call("POST", "/api/device/runner/agentws", { job, files: { "notes.txt": "checkpoint text" } }, "", { "x-device-token": DTOK });
check("device workspace checkpoint saved", r.json && r.json.ok && r.json.files === 1, JSON.stringify(r.json));
r = await call("GET", `/api/device/runner/agentws?job=${job}`, undefined, "", { "x-device-token": DTOK });
check("device workspace checkpoint readable", r.json && r.json.files && r.json.files["notes.txt"] === "checkpoint text", JSON.stringify(r.json));
r = await call("POST", "/api/device/runner/agentdirector", { job, data: { plan: { vision: "make checklist", steps: [{ title: "write", acceptance: "file exists" }] }, checks: [{ step: 1, verdict: "pass", evidence: "wrote" }] } }, "", { "x-device-token": DTOK });
check("device director checkpoint saved", r.json && r.json.ok && rec(`setupjob:${job}`).director.plan.vision === "make checklist", JSON.stringify(r.json));

// Stale device + stale job shifts to cloud from recorded steps.
const drec = rec(`device:${N}`); drec.heartbeatAt = Date.now() - 10 * 60 * 1000; store.set(`device:${N}`, JSON.stringify(drec));
const jrec = rec(`setupjob:${job}`); jrec.upd = Date.now() - 10 * 60 * 1000; store.set(`setupjob:${job}`, JSON.stringify(jrec));
r = await call("GET", "/api/setup/status");
check("stale device job shifts to cloud", r.json && r.json.agent && r.json.agent.route === "cloud" && dispatches === beforeDispatch + 1, JSON.stringify(r.json && r.json.agent));

// Visible progress: counts come from stored records only.
store.set(`ukey:${N}:groq`, JSON.stringify({ ok: true, ct: "sealed-test", at: Date.now() }));
store.set(`ukey:${N}:cohere`, JSON.stringify({ ok: true, ct: "sealed-test", at: Date.now() }));
store.set(`servers:${N}`, JSON.stringify({ servers: [
  { id: "backup2", name: "Backup server 2", base: "https://backup1.test/api", at: Date.now() },
  { id: "backup3", name: "Backup server 3", base: "https://backup2.test/api", at: Date.now() },
] }));
store.set(`setupchain:${N}`, JSON.stringify({ providers: ["groq", "openrouter", "cohere"], done: ["groq"], failed: ["openrouter"], failReason: { openrouter: "sign-in page layout changed" }, current: "jobprogress1", at: Date.now() }));
store.set("setupjob:jobprogress1", JSON.stringify({ job: "jobprogress1", user: N, provider: "cohere", state: "running", step: "key", note: "Cohere key create chesthunna", at: Date.now(), upd: Date.now() }));
store.delete(`srvhealth:${N}`);
r = await call("GET", "/api/setup/status");
const p = r.json && r.json.progress;
check("progress present", !!p, JSON.stringify(r.json && Object.keys(r.json)));
check("progress working + current step", !!p && p.working === true && /Cohere/.test(p.currentStep || ""), JSON.stringify(p && p.currentStep));
check("progress model count from records", !!p && p.models.count === 9 && p.models.added.includes("Groq") && p.models.added.includes("Cohere"), JSON.stringify(p && p.models));
check("progress failed model has reason", !!p && p.models.items.some(m => m.id === "openrouter" && m.state === "failed" && /layout/.test(m.reason || "")), JSON.stringify(p && p.models.items));
check("progress servers health from probes", !!p && p.servers.count === 2 && p.servers.max === 4 && p.servers.items[0].state === "healthy" && p.servers.items[1].state === "down", JSON.stringify(p && p.servers));
check("progress key count only, no values", !!p && p.keys.count === 2 && !JSON.stringify(p).includes("sealed-test"), JSON.stringify(p && p.keys));
check("progress failures + next action", !!p && p.failures.some(f => f.id === "openrouter") && typeof p.nextAction === "string" && p.nextAction.length > 0, JSON.stringify(p && { f: p.failures, n: p.nextAction }));

console.log(`\ndevicesetuptest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
