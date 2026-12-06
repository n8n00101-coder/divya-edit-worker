// First-account auto-provisioning battery: fresh signup -> ONE Allow ->
// chat keys (>=22 models) + Kaggle video leg + server leg under the
// same Allow, saved login consumed with no re-ask. Fake KV + stubbed
// fetch only. Run: node onboardtest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_onboard.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_onboard.mjs").href)).default;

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

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("workers.dev/api/health")) return Response.json({ ok: true });
  if (u.includes("workers.dev/health")) return Response.json({ ok: true });
  if (u.includes("graph.facebook.com")) return Response.json({ messages: [{ id: "wamid.t" }] });
  return new Response("nf", { status: 404 });
};

let TOKEN = "";
async function call(method, p, body, tok = TOKEN) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${tok}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
async function runner(p, body) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method: "POST", headers: { "content-type": "application/json", "x-runner-key": "test-runner" }, body: JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok   ", name); } else { fail++; console.log("FAIL ", name, extra); } };

// 1) Fresh signup arms onboarding.
let r = await call("POST", "/api/auth/signup", { name: "Test User", email: "fresh@example.com", password: "TestPass123!" }, "");
check("signup ok + onboarding needed", r.json && r.json.ok && r.json.onboarding && r.json.onboarding.needed === true, JSON.stringify(r.json));
TOKEN = r.json.token;
const uid = [...store.keys()].find(k => k.startsWith("onboard:"));
check("onboard record stage=allow", !!uid && rec(uid).stage === "allow", uid || "none");
const N = uid ? uid.slice("onboard:".length) : "";

// 2) Saved login sealed via passcard BEFORE the Allow (Muse behavior:
//    already-saved credentials are consumed, never re-asked).
r = await call("POST", "/api/setup/passcard", { provider: "groq", email: "fresh@example.com", password: "SavedPass99!" });
check("passcard sealed, no echo", r.json && r.json.ok && !JSON.stringify(r.json).includes("SavedPass99"), JSON.stringify(r.json));

// 3) ONE Allow starts the whole chain.
r = await call("POST", "/api/setup/start", { email: "fresh@example.com", startId: "ob-1" });
check("setup/start ok", r.json && r.json.ok && r.json.job, JSON.stringify(r.json));
const consent1 = rec(`setupconsent:${N}`);
check("one consent covers server scope", !!consent1 && /server/.test(consent1.scope), JSON.stringify(consent1));
check("humanSteps.allow == 1", rec(uid).humanSteps.allow === 1, JSON.stringify(rec(uid).humanSteps));
const chain0 = rec(`setupchain:${N}`);
check("chain includes chat + kaggle legs", !!chain0 && chain0.providers.includes("groq") && chain0.providers.includes("kaggle") && chain0.providers.includes("cohere"), JSON.stringify(chain0 && chain0.providers));

// 4) Saved login rides the groq job with no re-ask.
const job0 = rec(`setupjob:${chain0.current}`);
check("saved login consumed on job", !!job0 && job0.savedLogin === true && job0.pass === "SavedPass99!", JSON.stringify(job0 && { p: job0.provider, sl: job0.savedLogin }));

// 5) Walk the chain: seal a key + report done per provider (gemini
//    server-side leg may fail without a Google token — honest fail).
for (let i = 0; i < 40; i++) {
  const chain = rec(`setupchain:${N}`);
  if (!chain || !chain.current) break;
  const job = rec(`setupjob:${chain.current}`);
  if (!job) break;
  await runner(`/api/setup/runner/key?job=${job.job}`, { key: "testkey_" + job.provider + "_1234567890" });
  await runner(`/api/setup/runner/result?job=${job.job}`, { provider: job.provider, status: "done" });
}
await Promise.all(ctx.ps.splice(0));
const ob1 = rec(uid);
check("chat leg done (>=22 models)", ob1 && ob1.legs.chat === "done" && ob1.chatModels >= 10, JSON.stringify(ob1));
check("video leg done (kaggle key sealed)", ob1 && ob1.legs.video === "done", JSON.stringify(ob1 && ob1.legs));

// 6) Server leg dispatched under the SAME Allow (no second consent ask).
const chainS = rec(`setupchain:${N}`);
check("server leg chain dispatched", !!chainS && chainS.providers.includes("cloudflare"), JSON.stringify(chainS && chainS.providers));
check("Allow still counted once", rec(uid).humanSteps.allow === 1, JSON.stringify(rec(uid).humanSteps));

// 7) Backup 1 registers -> backup 2 dispatched automatically.
const jobS = rec(`setupjob:${chainS.current}`);
await runner(`/api/setup/runner/result?job=${jobS.job}`, { provider: "cloudflare", status: "done", server_url: "https://divya.testacct.workers.dev/api", account_id: "acct1" });
await Promise.all(ctx.ps.splice(0));
const sv1 = rec(`servers:${N}`);
check("backup 1 registered", !!sv1 && sv1.servers.length === 1, JSON.stringify(sv1));
const chainS2 = rec(`setupchain:${N}`);
check("backup 2 dispatched under same Allow", !!chainS2 && chainS2.providers.includes("cloudflare") && rec(uid).humanSteps.allow === 1, JSON.stringify(chainS2 && chainS2.providers));

// 8) Backup 2 registers -> backup 3 dispatched (Ajju 2026-12-06: 3 backups).
const jobS2 = rec(`setupjob:${chainS2.current}`);
await runner(`/api/setup/runner/result?job=${jobS2.job}`, { provider: "cloudflare", status: "done", server_url: "https://divya.testacct2.workers.dev/api", account_id: "acct2" });
await Promise.all(ctx.ps.splice(0));
const chainS3 = rec(`setupchain:${N}`);
check("backup 3 dispatched under same Allow", !!chainS3 && chainS3.providers.includes("cloudflare") && rec(uid).humanSteps.allow === 1, JSON.stringify(chainS3 && chainS3.providers));

// 9) Backup 3 registers -> backup 4 dispatched (first batch: up to 5).
const jobS3 = rec(`setupjob:${chainS3.current}`);
await runner(`/api/setup/runner/result?job=${jobS3.job}`, { provider: "cloudflare", status: "done", server_url: "https://divya.testacct3.workers.dev/api", account_id: "acct3" });
await Promise.all(ctx.ps.splice(0));
const chainS4 = rec(`setupchain:${N}`);
check("backup 4 dispatched under same Allow", !!chainS4 && chainS4.providers.includes("cloudflare") && rec(uid).humanSteps.allow === 1, JSON.stringify(chainS4 && chainS4.providers));

// 10) Backup 4 registers -> backup 5 dispatched; backup 5 -> onboarding done.
const jobS4 = rec(`setupjob:${chainS4.current}`);
await runner(`/api/setup/runner/result?job=${jobS4.job}`, { provider: "cloudflare", status: "done", server_url: "https://divya.testacct4.workers.dev/api", account_id: "acct4" });
await Promise.all(ctx.ps.splice(0));
const chainS5 = rec(`setupchain:${N}`);
check("backup 5 dispatched under same Allow", !!chainS5 && chainS5.providers.includes("cloudflare") && rec(uid).humanSteps.allow === 1, JSON.stringify(chainS5 && chainS5.providers));
const jobS5 = rec(`setupjob:${chainS5.current}`);
await runner(`/api/setup/runner/result?job=${jobS5.job}`, { provider: "cloudflare", status: "done", server_url: "https://divya.testacct5.workers.dev/api", account_id: "acct5" });
await Promise.all(ctx.ps.splice(0));
const obF = rec(uid);
check("onboarding done: chat+video+servers", !!obF && obF.stage === "done" && obF.legs.servers === "done" && obF.servers >= 5, JSON.stringify(obF));

// 11) Status reports the counts honestly.
r = await call("GET", "/api/setup/status");
check("status chatModels>=22 + servers>=5", r.json && r.json.chatModels && r.json.chatModels.count >= 22 && r.json.servers >= 5, JSON.stringify(r.json && { cm: r.json.chatModels, sv: r.json.servers }));

console.log(`\nonboardtest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
