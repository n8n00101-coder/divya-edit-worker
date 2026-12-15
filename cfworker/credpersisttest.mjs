// Credential persistence (2026-12-15): dummy credentials only, mocked
// fetch, no network. Covers u_<uid>/verified-phone identity, exact
// stale vs working key, transient test preserve, password saved
// during a pause reaching the job on continue, arbitrary chain email
// refused, internal/state redaction, and the app UI/session rules.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL(process.env.DIVYA_SRC || "./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_credpersist.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_credpersist.mjs").href)).default;
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
const kekBytes = crypto.getRandomValues(new Uint8Array(32));
const env = { KV, APP_KEK: Buffer.from(kekBytes).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "o/r", OWNERS: "919999999999", FRIENDS: "", WA_TOKEN: "t", PHONE_ID: "1" };
const ctx = { ps: [], waitUntil(p) { this.ps.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
let groqStatus = 503, groqAuth = "";
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.groq.com")) { groqAuth = (opts.headers || {}).Authorization || ""; return new Response("{}", { status: groqStatus }); }
  if (u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("/actions/workflows/")) return Response.json({ workflow_runs: [] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "acct-test", name: "Test" }] });
  return new Response("nf", { status: 404 });
};
async function call(method, p, body, token, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  await Promise.all(ctx.ps.splice(0));
  return { status: r.status, json: j, text: t };
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) { pass++; console.log("ok  ", n); } else { fail++; console.log("FAIL", n, x); } };
const b64 = b => Buffer.from(b).toString("base64");
async function seal(id, prov, plain) {
  const k = await crypto.subtle.importKey("raw", kekBytes, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(`${id}:${prov}`) }, k, new TextEncoder().encode(plain));
  return b64(iv) + "." + b64(new Uint8Array(ct));
}
const tok48 = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
function mkUser(uid, email, phone = "") {
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Dummy", email, phone, pphone: "", pw: "", pwv: 1, created: Date.now() }));
  store.set(`em:${email}`, uid); if (phone) store.set(`ph:${phone}`, uid);
  const tok = tok48(); store.set(`sess:${tok}`, `a:${uid}:1`);
  return { uid, n: phone || "u_" + uid, tok, email, phone };
}
const CF = "cf-dummy-" + "k".repeat(24), GROQ_GOOD = "gsk_dummy_good_" + "g".repeat(20), GROQ_STALE = "gsk_dummy_stale_" + "s".repeat(20);
const A = mkUser("a".repeat(24), "a@example.test", "919000000001");
// Keys sealed BEFORE phone verification (u_<uid>), session now phone.
store.set(`ukey:u_${A.uid}:cloudflare`, JSON.stringify({ ct: await seal("u_" + A.uid, "cloudflare", CF), at: 2000, ok: true, who: "Test", tested: 2000, source: "manual" }));
store.set(`ukey:u_${A.uid}:groq`, JSON.stringify({ ct: await seal("u_" + A.uid, "groq", GROQ_GOOD), at: 2000, ok: true, tested: 2000, source: "manual" }));
store.set(`ukey:${A.phone}:groq`, JSON.stringify({ ct: await seal(A.phone, "groq", GROQ_STALE), at: 1000, ok: false, tested: 1000, source: "divya" }));
store.set(`ulogin:u_${A.uid}:cohere`, JSON.stringify({ ct: await seal("u_" + A.uid, "login:cohere", JSON.stringify({ email: A.email, pass: "dummy-cohere-pass" })), at: 2000 }));

let r = await call("GET", "/api/keys", undefined, A.tok);
check("phone session sees u_id cloudflare ok", r.json?.providers?.find(x => x.id === "cloudflare")?.ok === true, JSON.stringify(r.json).slice(0, 300));
check("exact stale does not shadow working groq", r.json?.providers?.find(x => x.id === "groq")?.ok === true);
r = await call("GET", "/api/setup/status", undefined, A.tok);
check("setup/status identity keys + not needsSetup", r.json?.keys?.cloudflare === true && r.json?.keys?.groq === true && r.json?.needsSetup === false, JSON.stringify({ k: r.json?.keys, n: r.json?.needsSetup }));
r = await call("POST", "/api/keys/test", { provider: "groq" }, A.tok);
check("transient 503 reported transient", r.json?.transient === true && r.json?.storedOk === true, JSON.stringify(r.json));
check("transient preserves stored ok", JSON.parse(store.get(`ukey:u_${A.uid}:groq`)).ok === true);
check("test used working key, not stale", groqAuth === "Bearer " + GROQ_GOOD);
r = await call("GET", "/api/setup/passcard", undefined, A.tok);
check("saved login list identity-aware, no value", r.json?.logins?.some(x => x.provider === "cohere") && !JSON.stringify(r.json).includes("dummy-cohere-pass"), JSON.stringify(r.json));

// Password saved during pause -> injected on continue.
store.set(`setupchain:${A.phone}`, JSON.stringify({ providers: ["groq"], done: [], failed: [], current: "jobpause1", email: A.email, pass: "dummy-old-pass", at: Date.now() }));
store.set("setupjob:jobpause1", JSON.stringify({ job: "jobpause1", user: A.phone, provider: "groq", email: A.email, pass: "dummy-old-pass", state: "paused", pauseReason: "signin", at: Date.now(), upd: Date.now() }));
r = await call("POST", "/api/setup/passcard", { provider: "groq", email: A.email, password: "dummy-new-pass-123" }, A.tok);
check("passcard save during pause", r.json?.ok === true, JSON.stringify(r.json));
r = await call("POST", "/api/setup/continue", {}, A.tok);
const job = JSON.parse(store.get("setupjob:jobpause1"));
check("continue injects saved password + resumes", r.json?.ok === true && job.pass === "dummy-new-pass-123" && job.state === "running" && job.savedLogin === true);

// Arbitrary chain email must not reach A's token.
const B = mkUser("b".repeat(24), "b@example.test");
r = await call("POST", "/api/setup/start", { email: A.email, providers: ["cloudflare"] }, B.tok);
check("arbitrary email: no job carries victim token", ![...store.entries()].some(([k, v]) => k.startsWith("setupjob:") && v.includes(CF)), JSON.stringify(r.json).slice(0, 300));

// Internal redaction.
store.set(`uprofile:${A.phone}`, JSON.stringify({ ct: "dummy-profile-ct", at: 1 }));
for (const k of [`ulogin:u_${A.uid}:cohere`, `uprofile:${A.phone}`, "setupjob:jobpause1", `setupchain:${A.phone}`]) {
  r = await call("POST", "/internal/state", { op: "get", key: k }, null, { "x-runner-key": "test-runner" });
  check("redacted " + k.split(":")[0], r.json?.redacted === true && !r.text.includes("dummy-new-pass") && !r.text.includes("dummy-profile-ct") && !("v" in (r.json || {})), r.text.slice(0, 200));
}
r = await call("POST", "/internal/state", { op: "put", key: "setupjob:x", value: {} }, null, { "x-runner-key": "test-runner" });
check("internal put refused for setupjob", r.status === 400);

// Delete removes every identity.
r = await call("POST", "/api/keys/delete", { provider: "cloudflare" }, A.tok);
check("delete removes u_id key from phone session", r.json?.ok === true && !store.has(`ukey:u_${A.uid}:cloudflare`));

// App UI/session static rules.
const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
check("CF input hidden when connected", /fld\.hidden = connected/.test(app) && /#cfTokenPasteBtn/.test(app) && /b\.hidden = connected/.test(app));
check("bare error login not session-invalid", !app.includes('d.session_invalid === true || d.error === "login"'));
check("backup-only boot enters", app.includes("if (S.token || hasBackupSession()) enter();"));
console.log(`\ncredpersisttest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
