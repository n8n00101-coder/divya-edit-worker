// Cloudflare-token key-route battery (2026-12-07, blind token miss):
// the provision dispatch must find a token sealed under a linked uid
// or under the uid the chain email resolves to — not the exact chain
// uid only. Also proves the keycheck diagnostic returns presence
// booleans only (no value, no ciphertext) and the negative control
// (no key anywhere -> no cfToken on the job).
// Run: node cfkeyroutetest.mjs
// Negative control (pre-fix code): DIVYA_SRC=/tmp/divya_orig.js node cfkeyroutetest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC_PATH = process.env.DIVYA_SRC || "./divya.js";
const SRC = readFileSync(new URL(SRC_PATH, import.meta.url), "utf8");
writeFileSync("/tmp/_divya_cfkeyroute.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_cfkeyroute.mjs").href)).default;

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

// ---- fixtures: four chain users + the key holders -----------------------
// T1 exact: key under the chain uid itself.
// T2 linked: key under a linked uid (link: records bridge the two).
// T3 email: key under an unlinked second account for the same email
//   (em: moved to the new uid, as a Google login that missed the old
//   account would do) — found via the chain-email fallback.
// T4 none: no key anywhere.
const C1 = mkUser("a".repeat(24), "c1@example.test", "Case One");
store.set(`em:${C1.email}`, C1.bare); mkConsent(C1);
const C2 = mkUser("b".repeat(24), "c2@example.test", "Case Two");
const L2 = mkUser("c".repeat(24), "c2@example.test", "Case Two Linked");
store.set(`em:${C2.email}`, C2.bare); mkConsent(C2);
store.set(`link:${C2.n}`, JSON.stringify([C2.n, L2.n]));
store.set(`link:${L2.n}`, JSON.stringify([C2.n, L2.n]));
const C3 = mkUser("d".repeat(24), "c3@example.test", "Case Three");
const H3 = mkUser("e".repeat(24), "c3@example.test", "Case Three Other");
store.set(`em:${C3.email}`, H3.bare); mkConsent(C3); // em: points at the second account
const C4 = mkUser("f".repeat(24), "c4@example.test", "Case Four");
store.set(`em:${C4.email}`, C4.bare); mkConsent(C4);
const C5 = mkUser("1".repeat(24), "c5@example.test", "Case Five");
const L5 = mkUser("2".repeat(24), "c5@example.test", "Case Five Linked");
store.set(`em:${C5.email}`, C5.bare); mkConsent(C5);
store.set(`link:${C5.n}`, JSON.stringify([C5.n, L5.n]));
store.set(`link:${L5.n}`, JSON.stringify([C5.n, L5.n]));

check("seal T1 (exact uid)", await sealCloudflare(C1));
check("seal T2 (linked uid)", await sealCloudflare(L2));
check("seal T3 (email uid)", await sealCloudflare(H3));
check("seal T5 (linked uid, keycheck only)", await sealCloudflare(L5));

// ---- T5: keycheck diagnostic, before any provision migrates keys ------
// Presence booleans only — the dummy token value and any ciphertext
// must never appear in the response.
let k = await runner("/api/setup/runner/servers", { user: C5.n, action: "keycheck" });
check("T5a keycheck ok", k.json && k.json.ok === true, JSON.stringify(k.json));
check("T5b linked uid holds it, exact does not", k.json && k.json.exactCloudflare === false && (k.json.linked || []).some(x => x.id === L5.n && x.cloudflare === true), JSON.stringify(k.json));
check("T5c no value/ciphertext leaks", k.json && !JSON.stringify(k.json).includes(TOKEN) && !("ct" in (k.json || {})) && !(k.json.linked || []).some(x => "ct" in x), JSON.stringify(k.json));
k = await runner("/api/setup/runner/servers", { user: C3.n, action: "keycheck" });
check("T5d email uid holds it", k.json && k.json.emailUid === H3.n && k.json.emailHasCloudflare === true && k.json.exactCloudflare === false, JSON.stringify(k.json));
k = await runner("/api/setup/runner/servers", { user: C4.n, action: "keycheck" });
check("T5e no key anywhere -> all false", k.json && k.json.exactCloudflare === false && k.json.emailHasCloudflare === false && (k.json.linked || []).every(x => x.cloudflare === false), JSON.stringify(k.json));
k = await runner("/api/setup/runner/servers", { user: C4.n, action: "bogus" });
check("T5f bad action rejected", k.json && k.json.ok === false, JSON.stringify(k.json));

// ---- T1-T4: provision attaches cfToken (or not) ------------------------
const P1 = await provision(C1.n);
check("T1a provision ok", P1.ok, JSON.stringify(P1.resp));
check("T1b exact uid -> cfToken attached", P1.rec && P1.rec.cfToken === TOKEN, JSON.stringify(P1.rec && Object.keys(P1.rec || {})));
const P2 = await provision(C2.n);
check("T2a provision ok", P2.ok, JSON.stringify(P2.resp));
check("T2b linked uid -> cfToken attached", P2.rec && P2.rec.cfToken === TOKEN, JSON.stringify(P2.rec && Object.keys(P2.rec || {})));
check("T2c migrate-on-read sealed under chain uid", store.has(`ukey:${C2.n}:cloudflare`));
const kt = await call("POST", "/api/keys/test", { provider: "cloudflare" }, C2.tok);
check("T2d exact read works after migrate", kt.json && kt.json.ok === true, JSON.stringify(kt.json));
const P3 = await provision(C3.n);
check("T3a provision ok", P3.ok, JSON.stringify(P3.resp));
check("T3b email-resolved uid -> cfToken attached", P3.rec && P3.rec.cfToken === TOKEN, JSON.stringify(P3.rec && Object.keys(P3.rec || {})));
const P4 = await provision(C4.n);
// No key anywhere: honest pending (needsToken), never a fake provision.
check("T4a no key -> pending needsToken", P4.resp && P4.resp.pending === true && P4.resp.needsToken === true, JSON.stringify(P4.resp));
check("T4b no key anywhere -> no cfToken", !P4.rec || !P4.rec.cfToken, JSON.stringify(P4.rec && Object.keys(P4.rec || {})));

console.log(`\ncfkeyroutetest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
