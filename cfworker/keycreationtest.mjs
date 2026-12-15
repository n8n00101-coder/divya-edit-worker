// Test 6/10 (2026-12-15): Julie adds API keys herself — mocked proof.
// Live creation needs the account owner's identity step (OpenRouter PKCE
// authorize, or a provider sign-in/OTP on their own phone), so this
// proves everything around it against a mocked provider: PKCE code
// exchange -> provider-issued key -> AES-GCM seal -> count rises ->
// keys/test decrypts and USES it -> no value/fragment anywhere ->
// honest ok flag while a fresh key propagates -> delete removes the
// whole pool. Dummy keys only, no live calls.
// Run: node keycreationtest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL(process.env.DIVYA_SRC || "./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_keycreation.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_keycreation.mjs").href)).default;

const OR_KEY = "dummy-or-" + "k".repeat(40);
const GROQ1 = "dummy-groq-" + "a".repeat(32);
const GROQ2 = "dummy-groq-" + "b".repeat(32);
const GROQ3 = "dummy-groq-" + "c".repeat(32);
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK: kek, RUNNER_KEY: "test-runner", GH_TOKEN: "x", GH_REPO: "o/r", OWNERS: "919999999999", FRIENDS: "", GROQ_KEY: "", WA_TOKEN: "t", PHONE_ID: "1" };
const ctx = { ps: [], waitUntil(p) { this.ps.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };

let orLive = true;          // false = fresh key still propagating (401)
let orKeyCalls = [];        // Authorization values the provider actually saw
let exchangeBody = null;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url), h = opts.headers || {};
  if (u === "https://openrouter.ai/api/v1/auth/keys") {
    exchangeBody = JSON.parse(opts.body || "{}");
    if (exchangeBody.code === "bad-code") return Response.json({ error: "invalid" }, { status: 400 });
    return Response.json({ key: OR_KEY });
  }
  if (u === "https://openrouter.ai/api/v1/key") {
    orKeyCalls.push(h.Authorization || "");
    return (orLive && h.Authorization === `Bearer ${OR_KEY}`)
      ? Response.json({ data: { label: "Julie" } })
      : Response.json({ error: { message: "User not found" } }, { status: 401 });
  }
  if (u.includes("openrouter.ai/api/v1/chat/completions")) return Response.json({ error: { message: "no" } }, { status: 401 });
  if (u === "https://api.groq.com/openai/v1/models")
    return [GROQ1, GROQ2, GROQ3].some(k => h.Authorization === `Bearer ${k}`)
      ? Response.json({ data: [] }) : new Response("no", { status: 401 });
  return new Response("nf", { status: 404 });
};

async function call(method, p, body, token) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok  ", name); } else { fail++; console.log("FAIL", name, String(extra).slice(0, 200)); } };
function mkUser(bare, email) {
  store.set(`acct:${bare}`, JSON.stringify({ uid: bare, name: "T", email, phone: "", pphone: "", pw: "", pwv: 1, created: Date.now(), google: true }));
  const tok = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
  store.set(`sess:${tok}`, `a:${bare}:1`); store.set(`em:${email}`, bare);
  return { bare, n: "u_" + bare, tok, email };
}
const U = mkUser("a".repeat(24), "k1@example.test");
const V = mkUser("b".repeat(24), "k2@example.test");
const count = async u => (await call("GET", "/api/keys", undefined, u.tok)).json.providers.filter(p => p.set).length;
const verifier = "v".repeat(43);

// 1. creation: PKCE exchange -> seal -> count rises -> use
check("count starts 0", await count(U) === 0);
let r = await call("POST", "/api/keys/openrouter", { code: "c", verifier: "short" }, U.tok);
check("bad verifier rejected, nothing stored", r.status === 400 && await count(U) === 0);
r = await call("POST", "/api/keys/openrouter", { code: "bad-code", verifier }, U.tok);
check("provider refuses code -> honest fail, nothing stored", r.json.ok === false && await count(U) === 0);
r = await call("POST", "/api/keys/openrouter", { code: "owner-authorized-code", verifier }, U.tok);
check("creation exchange ok", r.json.ok === true, r.text);
check("exchange sent S256 + verifier", exchangeBody.code_challenge_method === "S256" && exchangeBody.code_verifier === verifier);
check("count rises to 1", await count(U) === 1);
check("response never carries the key", !r.text.includes(OR_KEY));
const rec = JSON.parse(store.get(`ukey:${U.n}:openrouter`));
check("sealed: ciphertext only, ok after real provider test", !!rec.ct && rec.ok === true && !JSON.stringify(rec).includes(OR_KEY));
check("no key value or fragment in ANY kv record", ![...store.values()].some(v => v.includes(OR_KEY) || v.includes(OR_KEY.slice(0, 9))));
orKeyCalls = [];
r = await call("POST", "/api/keys/test", { provider: "openrouter" }, U.tok);
check("verify/use: decrypted key reaches provider, test passes", r.json.ok === true && orKeyCalls.includes(`Bearer ${OR_KEY}`), r.text);

// 2. fresh-key propagation: kept (2026-11-08 live lesson) but NOT ok:true
orLive = false;
r = await call("POST", "/api/keys/openrouter", { code: "owner-authorized-code", verifier }, V.tok);
const vrec = JSON.parse(store.get(`ukey:${V.n}:openrouter`) || "null");
check("propagating key kept sealed", r.json.ok === true && !!vrec?.ct);
check("propagating key not falsely ok", vrec && vrec.ok === false, JSON.stringify(vrec && { ok: vrec.ok }));
orLive = true;
r = await call("POST", "/api/keys/test", { provider: "openrouter" }, V.tok);
check("re-test after propagation flips ok", r.json.ok === true && JSON.parse(store.get(`ukey:${V.n}:openrouter`)).ok === true);

// 3. manual save gates + pool + delete
r = await call("POST", "/api/keys/save", { provider: "groq", key: GROQ1 }, U.tok);
check("no consent -> denied", r.json.ok === false && !store.has(`ukey:${U.n}:groq`), r.text);
r = await call("POST", "/api/keys/save", { provider: "groq", key: "dummy-wrong-" + "z".repeat(24), consent: true }, U.tok);
check("invalid key rejected, not stored", r.json.ok === false && !store.has(`ukey:${U.n}:groq`));
r = await call("POST", "/api/keys/save", { provider: "nope", key: GROQ1, consent: true }, U.tok);
check("unknown provider rejected", r.status === 400);
await call("POST", "/api/keys/save", { provider: "groq", key: GROQ1, consent: true }, U.tok);
await call("POST", "/api/keys/save", { provider: "groq", key: GROQ2, consent: true }, U.tok);
check("rotation grows pool (s1)", store.has(`ukey:${U.n}:groq:s1`) && await count(U) === 2);
{ const prim = JSON.parse(store.get(`ukey:${U.n}:groq`)); prim.ok = false; store.set(`ukey:${U.n}:groq`, JSON.stringify(prim));
  await call("POST", "/api/keys/save", { provider: "groq", key: GROQ3, consent: true }, U.tok);
  check("rotation never upgrades an unverified key", JSON.parse(store.get(`ukey:${U.n}:groq:s1`)).ok === false && JSON.parse(store.get(`ukey:${U.n}:groq:s2`)).ok === true); }
r = await call("POST", "/api/keys/delete", { provider: "groq" }, U.tok);
check("delete removes primary AND pool slots", r.json.ok === true && ![...store.keys()].some(k => k.startsWith(`ukey:${U.n}:groq`)), [...store.keys()].filter(k => k.includes("groq")).join(","));

// 4. AAD binding: ciphertext copied to another user must not open
store.set(`ukey:${V.n}:groq`, store.get(`ukey:${U.n}:openrouter`));
r = await call("POST", "/api/keys/test", { provider: "groq" }, V.tok);
check("copied ciphertext does not decrypt for another user/provider", r.json.ok === false, r.text);

console.log(`\nkeycreationtest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
