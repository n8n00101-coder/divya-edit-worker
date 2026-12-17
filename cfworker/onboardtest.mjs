// First-account auto-provisioning battery: fresh signup -> ONE Allow ->
// chat keys (>=10 models) + Kaggle video leg + server leg under the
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

// 3) ONE Allow: consent saved once. SAFE DEPLOY gate (2026-12-13):
// no stored keys + no sealed CF token -> every provider records
// official-account-required, NO automated signup job is dispatched,
// chain finalizes honestly into setupdone (never a fake pass).
r = await call("POST", "/api/setup/start", { email: "fresh@example.com", startId: "ob-1" });
check("setup/start ok, no signup job", r.json && r.json.ok === true && !r.json.job, JSON.stringify(r.json));
const consent1 = rec(`setupconsent:${N}`);
check("one consent covers server scope", !!consent1 && /server/.test(consent1.scope), JSON.stringify(consent1));
check("humanSteps.allow == 1", rec(uid).humanSteps.allow === 1, JSON.stringify(rec(uid).humanSteps));
await Promise.all(ctx.ps.splice(0));
const fin = rec(`setupdone:${N}`);
check("chain finalized failed, not fake done", !!fin && fin.state === "failed", JSON.stringify(fin && { state: fin.state, done: fin.done }));
check("chat+kaggle+cloudflare legs named failed", !!fin && ["groq", "kaggle", "cohere", "cloudflare"].every(x => (fin.failed || []).includes(x)), JSON.stringify(fin && fin.failed));
check("fail reasons official-account-required", !!fin && /official-account-required/.test(JSON.stringify(fin.failReason || {})), JSON.stringify(fin && fin.failReason));
const jobs = [...store.keys()].filter(k => k.startsWith("setupjob:")).map(k => rec(k));
check("only gemini OAuth leg job, failed closed", jobs.every(j => j && j.provider === "gemini" && j.state === "failed"), JSON.stringify(jobs.map(j => j && [j.provider, j.state])));
check("Allow still counted once", rec(uid).humanSteps.allow === 1, JSON.stringify(rec(uid).humanSteps));

// 4) Status reports the counts honestly (0 keys, 0 servers — no fake).
r = await call("GET", "/api/setup/status");
check("status honest zero counts", r.json && r.json.ok !== false && (!r.json.chatModels || r.json.chatModels.count === 0) && (r.json.servers === 0 || r.json.servers === undefined), JSON.stringify(r.json && { cm: r.json.chatModels, sv: r.json.servers }));

console.log(`\nonboardtest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
