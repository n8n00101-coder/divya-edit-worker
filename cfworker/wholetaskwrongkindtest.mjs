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

// wholetask/chatpending ask wrong-kind + bare-answer parity (main
// tests dec19): while Julie's ONE whole-task Allow ask waits, another
// kind's order/control/negation/stop must route to its own handler
// and preserve the ask; a negated stage/whole-task answer disarms it
// AND closes the awaitingAllow chatpending record (never left armed
// for a stray "sare", never a zombie pending); bare sare/vaddu
// belongs to the NEWEST ask; grant/decline close the pending record.
// WA + app parity. Full worker, in-memory KV, stubbed network: no
// credentials, no production upload.
// Run: node cfworker/wholetaskwrongkindtest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
const PEND = at => ({ num: 1, job: "j1", mediaId: "", size: 0, targets: ["yt"], copy: { yt_title: "T", yt_description: "D", yt_tags: ["a"], ig_caption: "C", ig_hashtags: ["#x"] }, privacy: "unlisted", containerOnly: false, ytAcct: "a1", ytLabel: "Chan", ytEmail: "e@x.com", at });
const STAGES = ["server", "supabase", "frontend"];
function seedWt(n, at = Date.now()) {
  const id = "wtjob" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind: "wholetask", state: "pending", awaitingAllow: true, request: "shop app", stages: STAGES.map(s => ({ id: s, status: "pending" })), at, upd: at }));
  store.set(`chatpending:${n}:wholetask`, id);
  store.set(`chatsetupask:${n}`, JSON.stringify({ at, kind: "wholetask", scope: "whole-task", stages: STAGES, request: "shop app customers order data save online", planId: id }));
}
const wtAskOf = n => { const a = rec(`chatsetupask:${n}`); return a && a.kind === "wholetask" ? a : null; };
const wtPendOf = n => pendingOf(n, "wholetask");
const pendClosed = n => { const p = wtPendOf(n); return !p || ["cancelled", "declined", "stopped", "done"].includes(p.state) || p.awaitingAllow === false; };
const consentOf = n => rec(`wholetaskconsent:${n}`);
const fsOf = n => pendingOf(n, "fullstack");
const crtOf = n => rec(`crtpend:${n}`);
async function appCase(text, seed) { const u = freshUser(); (seed || seedWt)(u.num); const r = await chat(u, text); return { u, n: u.num, r }; }
function resetWa(n) { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent"]) store.delete(`${k}:${n}`); for (const k of ["wholetask","fullstack","server","supabase","app"]) store.delete(`chatpending:${n}:${k}`); }
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); (seed || seedWt)(n); const ms = await waSend(n, text); return { n, txt: waTexts(ms) }; }

// --- A. app: other-kind orders/controls, ask+pend kept, no grant ---
for (const w of ["continue cheyu", "malli cheyu", "retry cheyu", "plugin install cheyu", "youtube connect cheyu", "telugu voice sample cheyu", "upload cheyu", "aapaku"]) {
  const { n, r } = await appCase(w);
  ck(`app wt other "${w}" -> ask kept, no grant`, !!wtAskOf(n) && !consentOf(n) && !fsOf(n), r.json);
}
{ const { n, r } = await appCase("status enti");
  ck("app wt status -> ask kept, no grant, reply names Allow wait", !!wtAskOf(n) && !consentOf(n) && /allow/i.test(r.json.reply || ""), r.json); }
{ const { n, r } = await appCase("loneliness gurinchi video cheyu");
  ck("app wt video order -> ask kept, no grant", !!wtAskOf(n) && !consentOf(n) && !fsOf(n), r.json); }
for (const w of ["video vaddu", "upload vaddu", "plugin cheyyaku", "voice vaddu", "keys vaddu", "video allow vaddu", "keys allow vaddu", "video allow cheyu", "keys allow cheyu"]) {
  const { n, r } = await appCase(w);
  ck(`app wt negated/labelled other "${w}" -> ask kept, no grant`, !!wtAskOf(n) && !consentOf(n) && !fsOf(n), r.json);
}
// --- B. app: own/stage negated answer disarms + closes pend ---
for (const w of ["vaddu", "allow vaddu", "allow ivvanu", "motham pani vaddu", "pani vaddu", "whole task vaddu", "server vaddu", "supabase cheyyaku", "app vaddu", "frontend vaddu", "app allow vaddu"]) {
  const { n, r } = await appCase(w);
  ck(`app wt decline "${w}" -> disarmed, pend closed, no grant`, !wtAskOf(n) && pendClosed(n) && !consentOf(n) && !fsOf(n), r.json);
}
// --- C. app: stop kinds ---
for (const w of ["aapu", "anni aapu", "motham aapu", "pani aapu", "server aapu", "supabase aapu", "app aapu", "frontend aapu"]) {
  const { n, r } = await appCase(w);
  ck(`app wt stop "${w}" -> disarmed, pend closed, no grant`, !wtAskOf(n) && pendClosed(n) && !consentOf(n), r.json);
}
for (const w of ["video aapu", "upload aapu", "plugin aapu", "voice aapu", "keys aapu", "setup aapu", "account aapu"]) {
  const { n, r } = await appCase(w);
  ck(`app wt stop-other "${w}" -> ask kept, no grant`, !!wtAskOf(n) && !consentOf(n), r.json);
}
// --- D. app: bare answer belongs to NEWEST ask ---
{ const u = freshUser(); seedWt(u.num, Date.now() - 60000); store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "sare");
  ck("app bare sare, uppend newer -> no wt grant, ask kept", !consentOf(u.num) && !!wtAskOf(u.num), r.json); }
{ const u = freshUser(); seedWt(u.num, Date.now() - 60000); store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "vaddu");
  ck("app bare vaddu, uppend newer -> uppend declined, wt kept", !store.get(`uppend:${u.num}`) && !!wtAskOf(u.num) && !consentOf(u.num), r.json); }
{ const u = freshUser(); store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now() - 60000))); seedWt(u.num);
  const r = await chat(u, "vaddu");
  ck("app bare vaddu, wt newer than uppend -> wt disarmed+closed, uppend kept", !wtAskOf(u.num) && pendClosed(u.num) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); seedWt(u.num, Date.now() - 60000); store.set(`crtpend:${u.num}`, JSON.stringify({ brief: "loneliness topic video", at: Date.now() }));
  const r = await chat(u, "sare");
  ck("app bare sare, crt newer -> no wt grant, both kept", !consentOf(u.num) && !!wtAskOf(u.num) && !!crtOf(u.num), r.json); }
{ const u = freshUser(); seedWt(u.num, Date.now() - 60000);
  await chat(u, "oka food app kavali");
  const hadIntake = !!rec(`appintake:${u.num}`);
  const r = await chat(u, "sare");
  ck("app bare sare, intake newer -> no wt grant, wt kept", hadIntake && !consentOf(u.num) && !!wtAskOf(u.num), r.json); }
// --- E. app: grant lifecycle ---
{ const u = freshUser(); seedWt(u.num);
  const r = await chat(u, "allow");
  ck("app allow -> consent+fullstack, ask gone, pend closed", !!consentOf(u.num) && !!fsOf(u.num) && !wtAskOf(u.num) && pendClosed(u.num), r.json);
  const at0 = consentOf(u.num).at;
  const r2 = await chat(u, "sare");
  ck("app duplicate sare -> single grant, no re-ask", consentOf(u.num).at === at0 && !/allow ani cheppu|needs_allow/.test(JSON.stringify(r2.json)), r2.json); }
{ const u = freshUser(); seedWt(u.num, Date.now() - 31 * 60000);
  const r = await chat(u, "sare");
  ck("app stale wt ask sare -> no grant", !consentOf(u.num) && !fsOf(u.num), r.json); }
{ const { n, r } = await appCase("server allow cheyu");
  ck("app stage-labelled allow -> grant (one Allow whole task)", !!consentOf(n) && pendClosed(n), r.json); }
// decline then stray sare grants nothing
{ const u = freshUser(); seedWt(u.num);
  await chat(u, "vaddu"); const r = await chat(u, "sare");
  ck("app decline then stray sare -> no grant", !consentOf(u.num) && !fsOf(u.num), r.json); }
// --- F. WA parity ---
{ const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n);
  const ms = await waSend(n, "naa shop kosam app kavali, customers order cheyali, data save avvali, online undali");
  ck("WA idea order -> wt ask + pend, nothing started", !!wtAskOf(n) && !!wtPendOf(n) && !consentOf(n), waTexts(ms)); }
{ const { n, txt } = await waCase("sare");
  ck("WA bare sare -> grant, ask gone, pend closed", !!consentOf(n) && !wtAskOf(n) && pendClosed(n), txt); }
for (const w of ["vaddu", "motham pani vaddu", "server vaddu", "app vaddu", "aapu", "anni aapu", "app aapu", "server aapu"]) {
  const { n, txt } = await waCase(w);
  ck(`WA wt decline/stop "${w}" -> disarmed, pend closed, no grant`, !wtAskOf(n) && pendClosed(n) && !consentOf(n), txt);
}
for (const w of ["video aapu", "upload aapu", "plugin aapu", "video vaddu", "keys vaddu", "status enti", "plugin install cheyu", "aapaku"]) {
  const { n, txt } = await waCase(w);
  ck(`WA wt other "${w}" -> ask kept, no grant`, !!wtAskOf(n) && !consentOf(n), txt);
}
{ const { n, txt } = await waCase("sare", x => { seedWt(x, Date.now() - 60000); store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now()))); });
  ck("WA bare sare, uppend newer -> no wt grant, ask kept", !consentOf(n) && !!wtAskOf(n), txt); }
{ const { n, txt } = await waCase("vaddu", x => { seedWt(x, Date.now() - 60000); store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now()))); });
  ck("WA bare vaddu, uppend newer -> uppend declined, wt kept", !store.get(`uppend:${n}`) && !!wtAskOf(n) && !consentOf(n), txt); }
{ const { n, txt } = await waCase("sare", x => { seedWt(x, Date.now() - 60000); store.set(`wasetupask:${x}`, JSON.stringify({ at: Date.now(), kind: "keys", scope: "keys", providers: null })); });
  ck("WA bare sare, keys ask newer -> no wt grant, wt kept", !consentOf(n) && !!wtAskOf(n), txt); }
console.log(`\nwholetaskwrongkind: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
