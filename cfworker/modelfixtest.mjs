// MODELS FIX battery (Ajju 2026-12-07 16:00 IST): Julie must start
// from keys already stored for the user — never ask for a fresh login
// when a sealed key exists, and never claim models that are not there.
// Proves, against the Worker under test:
//  (1) keys/save now accepts the 8 CHAT_POOL providers (paste -> test
//      -> load) — previously "unknown provider";
//  (2) setup/model-health reports the real stored-model count (live
//      probes, not the ok-flag cache) and the key count;
//  (3) a stored VALID key is skipped by the setup chain (no browser
//      job, no sign-in ask) and recorded as storedSkipped;
//  (4) a stored INVALID key is NAMED (invalid list + storedInvalid +
//      auto-log), not silently dropped, and the chain still runs so a
//      fresh key can be created;
//  (5) a user with NO stored keys gets models 0 + the full missing
//      list (the paste route), never a login ask;
//  (6) no key value or ciphertext ever appears in a response.
// Run: node modelfixtest.mjs
// Negative control (pre-fix code): DIVYA_SRC=/tmp/divya_orig.js node modelfixtest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC_PATH = process.env.DIVYA_SRC || "./divya.js";
const SRC = readFileSync(new URL(SRC_PATH, import.meta.url), "utf8");
writeFileSync("/tmp/_divya_modelfix.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_modelfix.mjs").href)).default;

const GROQ_KEY = "gsk-test-" + "g".repeat(32); // dummy, NOT a real secret
const CEREBRAS_KEY = "csk-test-" + "c".repeat(32); // dummy, NOT a real secret
const COHERE_KEY = "co-test-" + "h".repeat(32); // dummy, NOT a real secret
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

// Stateful probe mock: cerebras flips to 401 after sealing (expired key).
let cerebrasDead = false;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({ workflow_runs: [] });
  if (u.includes("api.groq.com/openai/v1/models")) return Response.json({ data: [{ id: "llama-3.3-70b-versatile" }] });
  if (u.includes("api.cerebras.ai/v1/models")) return cerebrasDead ? new Response("bad key", { status: 401 }) : Response.json({ data: [{ id: "llama-3.3-70b" }] });
  if (u.includes("api.cohere.com/v1/models") || u.includes("api.cohere.ai/compatibility/v1/models")) return Response.json({ models: [{ name: "command-r" }] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "acct-test", name: "Test Acct" }] });
  return new Response("nf", { status: 404 });
};

async function call(method, p, body, token) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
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
  store.set(`setupconsent:${user.n}`, JSON.stringify({ at: Date.now(), scope: "accounts+keys+captchas+server", providers: ["groq", "cerebras", "cohere"], email: user.email }));
}
async function sealKey(user, provider, key) {
  const r = await call("POST", "/api/keys/save", { provider, key, consent: true }, user.tok);
  return r.json && r.json.ok === true;
}
async function modelHealth(user) {
  return call("GET", "/api/setup/model-health", undefined, user.tok);
}
function chainRec(n) { try { return JSON.parse(store.get(`setupchain:${n}`) || "null"); } catch { return null; } }
function jobsFor(n, prov) {
  const out = [];
  for (const [k, v] of store) {
    if (!k.startsWith("setupjob:")) continue;
    try { const r = JSON.parse(v); if (r.user === n && r.provider === prov) out.push(r); } catch {}
  }
  return out;
}

// ---- fixtures -------------------------------------------------------------
const U1 = mkUser("a".repeat(24), "m1@example.test", "Models One"); // groq + cerebras, cerebras later dies
store.set(`em:${U1.email}`, U1.bare); mkConsent(U1);
const U2 = mkUser("b".repeat(24), "m2@example.test", "Models Two"); // cohere only, stays valid
store.set(`em:${U2.email}`, U2.bare); mkConsent(U2);
const U3 = mkUser("c".repeat(24), "m3@example.test", "Models Three"); // no keys at all
store.set(`em:${U3.email}`, U3.bare); mkConsent(U3);

// ---- (1) keys/save accepts the CHAT_POOL providers ------------------------
check("seal groq (KEYPROV)", await sealKey(U1, "groq", GROQ_KEY));
check("seal cerebras (CHAT_POOL, was unknown provider)", await sealKey(U1, "cerebras", CEREBRAS_KEY));
check("seal cohere (CHAT_POOL)", await sealKey(U2, "cohere", COHERE_KEY));

// ---- (2) model-health counts honestly while all keys are valid ----------
let mh = await modelHealth(U1);
check("U1 health ok", mh.json && mh.json.ok === true, JSON.stringify(mh.json));
check("U1 models = 9 (groq 7 + cerebras 2)", mh.json && mh.json.models === 9, JSON.stringify(mh.json));
check("U1 modelProviders has groq + cerebras", mh.json && Array.isArray(mh.json.modelProviders) && mh.json.modelProviders.includes("groq") && mh.json.modelProviders.includes("cerebras"), JSON.stringify(mh.json));
check("U1 keys = 2", mh.json && mh.json.keys === 2, JSON.stringify(mh.json));
check("U1 invalid empty while keys valid", mh.json && Array.isArray(mh.json.invalid) && mh.json.invalid.length === 0, JSON.stringify(mh.json));
check("U1 no key value leaks", mh.json && !JSON.stringify(mh.json).includes(GROQ_KEY) && !JSON.stringify(mh.json).includes(CEREBRAS_KEY), "");
mh = await modelHealth(U2);
check("U2 models = 2 (cohere)", mh.json && mh.json.models === 2, JSON.stringify(mh.json));

// ---- (5) no keys at all -> 0 models + the full missing list --------------
mh = await modelHealth(U3);
check("U3 models = 0", mh.json && mh.json.models === 0, JSON.stringify(mh.json));
check("U3 keys = 0", mh.json && mh.json.keys === 0, JSON.stringify(mh.json));
check("U3 invalid empty (nothing to name)", mh.json && Array.isArray(mh.json.invalid) && mh.json.invalid.length === 0, JSON.stringify(mh.json));
check("U3 missing lists all 11 model providers", mh.json && Array.isArray(mh.json.missing) && mh.json.missing.length === 11 && mh.json.missing.includes("groq") && mh.json.missing.includes("ai21"), JSON.stringify(mh.json));

// ---- (4) a stored key that dies is NAMED, not silently dropped -----------
cerebrasDead = true; // the sealed cerebras key now fails its live probe
mh = await modelHealth(U1);
check("U1 models drops to 7 after cerebras dies", mh.json && mh.json.models === 7, JSON.stringify(mh.json));
check("U1 invalid names cerebras", mh.json && Array.isArray(mh.json.invalid) && mh.json.invalid.some(x => x.id === "cerebras"), JSON.stringify(mh.json));
check("U1 invalid cerebras status is invalid", mh.json && Array.isArray(mh.json.invalid) && ((mh.json.invalid.find(x => x.id === "cerebras") || {}).status === "invalid"), JSON.stringify(mh.json));
check("U1 groq still counts", mh.json && Array.isArray(mh.json.modelProviders) && mh.json.modelProviders.includes("groq") && !mh.json.modelProviders.includes("cerebras"), JSON.stringify(mh.json));

// ---- (3) the setup chain SKIPS a valid stored key ------------------------
// U2 has a valid cohere key. Start a short chain [cohere, groq]: cohere
// must be marked done from the stored key (no job, no sign-in ask).
// groq has no stored key: SAFE DEPLOY gate (2026-12-13) records it
// failed official-account-required, never an automated signup job,
// so the chain finalizes into setupdone.
const st = await call("POST", "/api/setup/start", { email: U2.email, providers: ["cohere", "groq"], consent: true }, U2.tok);
await drain();
check("U2 setup/start ok", st.json && st.json.ok === true, JSON.stringify(st.json));
const ch = chainRec(U2.n) || JSON.parse(store.get(`setupdone:${U2.n}`) || "null");
check("U2 chain done includes cohere (stored key)", ch && Array.isArray(ch.done) && ch.done.includes("cohere"), JSON.stringify(ch));
check("U2 chain storedSkipped names cohere", ch && ch.storedSkipped && ch.storedSkipped.cohere === "stored key", JSON.stringify(ch));
check("U2 no browser job was created for cohere", jobsFor(U2.n, "cohere").length === 0, JSON.stringify(jobsFor(U2.n, "cohere").map(j => j.provider)));
check("U2 groq no stored key -> failed official, no signup job", ch && Array.isArray(ch.failed) && ch.failed.includes("groq") && jobsFor(U2.n, "groq").length === 0, JSON.stringify(ch));

// ---- (4b) the chain NAMES an invalid stored key, then still runs ---------
// U1's cerebras key is dead. Start [cerebras]: the chain must record
// storedInvalid + an auto-log entry, then fail official-account-
// required (SAFE DEPLOY: no automated fresh-key signup job).
const st1 = await call("POST", "/api/setup/start", { email: U1.email, providers: ["cerebras"], consent: true }, U1.tok);
await drain();
check("U1 setup/start ok", st1.json && st1.json.ok === true, JSON.stringify(st1.json));
const ch1 = chainRec(U1.n) || JSON.parse(store.get(`setupdone:${U1.n}`) || "null");
check("U1 chain storedInvalid names cerebras", ch1 && ch1.storedInvalid && typeof ch1.storedInvalid.cerebras === "string" && ch1.storedInvalid.cerebras.length > 0, JSON.stringify(ch1));
check("U1 cerebras failed official, no signup job", ch1 && Array.isArray(ch1.failed) && ch1.failed.includes("cerebras") && jobsFor(U1.n, "cerebras").length === 0, JSON.stringify(ch1));
const autoLog = JSON.parse(store.get(`setupauto:${U1.n}`) || "[]");
check("U1 auto-log names the invalid cerebras key", autoLog.some(e => e.provider === "cerebras" && e.action === "stored-key-invalid"), JSON.stringify(autoLog));

console.log(`\nmodelfixtest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
