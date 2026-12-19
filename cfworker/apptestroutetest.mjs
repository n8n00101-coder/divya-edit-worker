import path from "node:path";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0, passes = 0;
function check(cond, label, extra) {
  console.log((cond ? "PASS " : "FAIL ") + label + (!cond && extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 300) : ""));
  if (cond) passes++; else fails++;
}
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
let dispatches = [], outbox = [], fetched = [], dispatchFails = false;
globalThis.fetch = async (url, opts) => {
  const u = String(url); fetched.push(u);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "ownacct", name: "Own" }] });
  if (u.includes("api.github.com")) { dispatches.push(u); return dispatchFails ? new Response("dispatch down", { status: 500 }) : new Response(null, { status: 204 }); }
  if (u.includes("graph.facebook.com")) {
    let body = {}; try { body = JSON.parse((opts && opts.body) || "{}"); } catch {}
    outbox.push(body);
    return Response.json({ messages: [{ id: "wamid.test" }] });
  }
  return new Response("stub-404", { status: 404 });
};
let seqUser = 0;
function freshUser() {
  seqUser++;
  const num = "91980000" + String(1000 + seqUser);
  const uid = "ur" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `user${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const OWNERS = ["910000000001", "910000000002", "910000000003", "910000000004"];
OWNERS.forEach((num, i) => {
  const uid = "uwa" + i;
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "WA", email: `wa${i}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`ph:${num}`, uid); store.set(`walink:${num}`, uid);
});
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: OWNERS.join(","), FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini", WA_TOKEN: "wa-test", PHONE_ID: "1555000111" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(method, p, body, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const chat = (u, text) => call("POST", "/api/chat", { text, lang: "te" }, { authorization: `Bearer ${u.tok}` });
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const jobsOf = (n, prov) => [...store.keys()].filter(k => k.startsWith("setupjob:")).map(rec).filter(j => j && j.user === n && (!prov || j.provider === prov));
const pendingOf = (n, kind) => { const id = store.get(`chatpending:${n}:${kind}`); return id ? rec(`chatjob:${id}`) : null; };
let seq = 0;
async function waSend(from, text) {
  const before = outbox.length, ps = [];
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  await worker.fetch(new Request("https://divya.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), env, { waitUntil(p) { ps.push(Promise.resolve(p)); }, passThroughOnException() {} });
  for (let i = 0; i < 6; i++) { const q = ps.splice(0); if (!q.length) break; await Promise.all(q); }
  return outbox.slice(before);
}
const waTexts = ms => ms.filter(m => m.type === "text").map(m => m.text.body).join("\n");

// app-test real handler routing (main tests dec19): "app test cheyu"
// had NO handler — setupOrderKind dropped the test clause and the
// order fell to the brain (fake claim risk); "app test vaddu" while
// an app build waits must decline the TEST only, never close the
// build pending. A run order tests the real delivered app: stored
// page HTML + htmlAppCheck + backend CRUD probe; no app / app still
// building = honest line, never a build start, never fake pass.
// WA + app parity. Run: node cfworker/apptestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedAppPend(n) {
  const id = "apppend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind: "app", state: "pending", request: "shop app build cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:app`, id); return id;
}
const appKept = (n, id) => { const p = pendingOf(n, "app"); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
function seedDelivered(n, html) {
  const id = "plan" + n.slice(-4), appId = "app" + n.slice(-4);
  const plan = { id, user: n, kind: "fullstack", state: "done", request: "habit tracker app build cheyu", lang: "te", at: Date.now(), upd: Date.now(),
    stages: [{ id: "frontend", status: "done", delivery: { url: `https://divya.n8n00101.workers.dev/p/${appId}`, appId, source: "built-in-template", backend: "own-server" } }] };
  store.set(`chatjob:${id}`, JSON.stringify(plan));
  store.set(`chatpending:${n}:fullstack`, id);
  if (html !== null) store.set(`page:${appId}`, html);
  return { id, appId };
}
const GOOD_HTML = `<!DOCTYPE html><html><head><title>Mana Shop</title></head><body><h1>Mana Shop</h1><input placeholder="Search"><button>Cart</button><script>var API='/appdata/x/records';fetch(API).then(r=>r.json());</script></body></html>`;
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue","apptest"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. app, no app on record: honest, no build, no brain ---
for (const w of ["app test cheyu", "app ni test cheyu", "test cheyu app ni", "app check cheyu", "malli app test cheyu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app no-app "${w}" -> honest no-app, no build pend`, /test cheyadaniki app ledu|app inka ledu|no app/i.test(reply) && !pendingOf(u.num, "app") && reply.trim() !== "Sare.", r.json);
}
for (const w of ["app test vaddu", "app test cheyyaku", "app test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app no-app "${w}" -> decline ack, nothing started`, /test cheyyaledhu|test aapesa/i.test(reply) && !pendingOf(u.num, "app"), r.json);
}
// --- B. app build pending: test order/decline/stop preserve build ---
for (const w of ["app test cheyu", "app check cheyyi"]) {
  const u = freshUser(); const id = seedAppPend(u.num); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app pend "${w}" -> building honest, pend kept`, /build|ready avvaledu|pending/i.test(reply) && appKept(u.num, id) && !/test pass/i.test(reply), r.json);
}
for (const w of ["app test vaddu", "app test cheyyaku", "app test aapu", "app test stop cheyu"]) {
  const u = freshUser(); const id = seedAppPend(u.num); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app pend "${w}" -> test decline only, build kept`, /test cheyyaledhu|test aapesa/i.test(reply) && appKept(u.num, id), r.json);
}
// wrong-kind neighbours still own their routes / preserve pend
{ const u = freshUser(); const id = seedAppPend(u.num); const r = await chat(u, "server test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app pend "server test cheyu" -> not app-test, pend kept`, appKept(u.num, id) && !/app test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "app test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"app test feature kavali" -> not a test run`, !/test cheyadaniki app ledu|test pass/i.test(reply), r.json); }
// --- C. delivered app: REAL test (page + check + backend probe) ---
{ const u = freshUser(); const s = seedDelivered(u.num, GOOD_HTML); const r = await chat(u, "app test cheyu"); const reply = (r.json && r.json.reply) || "";
  const leftovers = [...store.keys()].filter(k => k.startsWith(`appdata:${s.appId}:`));
  ck(`delivered good app -> test pass with proof, probe cleaned`, /test pass/i.test(reply) && /backend/i.test(reply) && leftovers.length === 0, r.json);
  const r2 = await chat(u, "app test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "app test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedDelivered(u.num, "<html><body>broken</body></html>"); const r = await chat(u, "app test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`delivered broken app -> test fail named, no fake pass`, /test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedDelivered(u.num, null); const r = await chat(u, "app test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`delivery record but page missing -> test fail`, /test fail/i.test(reply), r.json); }
{ const u = freshUser(); const s = seedDelivered(u.num, GOOD_HTML); const r = await chat(u, "app test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`delivered "app test vaddu" -> decline, plan kept`, /test cheyyaledhu/i.test(reply) && !!pendingOf(u.num, "fullstack"), r.json); }
// --- D. WA parity ---
{ const { n, txt } = await waCase("app test cheyu"); ck(`WA no-app test -> honest`, /test cheyadaniki app ledu|app inka ledu/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("app test vaddu", seedAppPend); ck(`WA pend test vaddu -> decline only, build kept`, /test cheyyaledhu/i.test(txt) && appKept(n, s), txt); }
{ const { n, s, txt } = await waCase("app test cheyu", n2 => seedDelivered(n2, GOOD_HTML)); ck(`WA delivered -> test pass`, /test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("app test aapu", seedAppPend); ck(`WA pend test aapu -> test stop only, build kept`, /test aapesa|test cheyyaledhu/i.test(txt) && appKept(n, s), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
