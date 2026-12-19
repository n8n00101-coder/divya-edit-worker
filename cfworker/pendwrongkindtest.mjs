// Explicit chat routing (2026-12-13): clear setup/app/video-link orders
// in app chat + WhatsApp reach the real existing machinery (setup chain,
// server-only provision, six-card loop, agent job) or a durable honest
// pending record (Supabase, tech-video). REAL Worker, in-memory KV,
// stubbed network: no credentials, no account creation, no deploy. A
// video link may reach ONLY YouTube's official oEmbed route here (the
// stub 404s it); the watch page and Instagram are asserted never
// fetched. The full guide pipeline is videoguidetest.mjs.
// Run: node cfworker/chatroutingtest.mjs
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

// --- API keys SAFE: natural orders route, no automated signup ---

// Whole-task chat Allow (Ajju 2026-12-18): user says only the idea,
// App-build intake (Ajju 2026-12-19 08:20): vague app order ->
// clear questions first, plan, one Allow, build. Nuvve build cheyu
// -> no questions. Reference as-it-is -> landmarks same, places/
// box sizes change, own name/content.
// Intake-answer wrong-kind parity (main tests dec19): while an app
// intake waits (questions or plan-Allow), another kind's order or
// control must never be swallowed as an intake answer — it routes
// to its own handler, the intake is preserved (controls/negations)
// or closed (clear new order / stop-all / decline). Reverse: while
// another ask waits (upload confirm, channel pick, keys email ask,
// whole-task Allow, OTP/field ask), an app order/answer is not
// consumed by that ask; bare confirm/decline belongs to the NEWEST
// ask. Full worker, in-memory KV, stubbed network: no credentials,
// no production upload (post targets have no connected account in
// the stub, so a confirm can only fail safely). Run: node intakewrongkindtest.mjs
const ck=(label,cond,extra)=>check(cond,label,extra);
// crtpend/edpend wrong-kind parity (main tests dec19): while a create
// short/long ask (crtpend) or edit-kind ask (edpend) waits, another
// kind's order/control/negation/labelled answer must route to its own
// handler and preserve the pend; bare confirm/decline belongs to the
// NEWEST ask; a negated own answer ("short vaddu") never starts it.
// Run: node pendwrongkindtest.mjs
const intakeOf = n => rec(`appintake:${n}`);
async function startIntake(u) { await chat(u, "oka food app kavali"); return intakeOf(u.num); }
async function startPlan(u) {
  await chat(u, "oka food app kavali");
  await chat(u, "food app, customers kosam");
  await chat(u, "app peru Fresh Mart, products cart orders");
  await chat(u, "clean design, data save avvali online");
  return intakeOf(u.num);
}
const PEND = at => ({ num: 1, job: "j1", mediaId: "", size: 0, targets: ["yt"], copy: { yt_title: "T", yt_description: "D", yt_tags: ["a"], ig_caption: "C", ig_hashtags: ["#x"] }, privacy: "unlisted", containerOnly: false, ytAcct: "a1", ytLabel: "Chan", ytEmail: "e@x.com", at });
const PICK = at => ({ num: 1, targets: ["yt"], privacy: "unlisted", channels: [{ id: "a1", channel: "Chan", email: "e@x.com" }, { id: "a2", channel: "Chan2", email: "f@x.com" }], at });
const seedCrt = (n, at = Date.now()) => store.set(`crtpend:${n}`, JSON.stringify({ brief: "loneliness topic video", at }));
const seedEd = (n, at = Date.now()) => { store.set(`edpend:${n}`, JSON.stringify({ job: "edjob" + n.slice(-4), text: "edit cheyu", at })); store.set(`upl:edjob${n.slice(-4)}`, "bytes"); };
const crtOf = n => rec(`crtpend:${n}`), edOf = n => rec(`edpend:${n}`);
const started = n => !!store.get(`appjob:${n}`);

// --- A. controls during crtpend: own route, pend kept, no start ---
for (const [w, intent] of [
  ["status enti", "status"], ["continue cheyu", "resume"], ["retry cheyu", "retry"],
  ["malli cheyu", "repeat"], ["server setup aapu", "stop"], ["keys aapu", "stop"],
  ["app aapu", "stop"], ["upload aapu", "stop"], ["aapaku", "stop"],
]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt control "${w}" -> ${intent}, pend kept`, r.json.intent === intent && !!crtOf(u.num) && !started(u.num), r.json);
}
// --- B. stop-all / video stop closes the pend ---
for (const w of ["anni aapu", "video aapu", "aapu"]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt stop "${w}" -> pend closed, no start`, !crtOf(u.num) && !started(u.num), r.json);
}
for (const w of ["anni aapu", "video aapu"]) {
  const u = freshUser(); seedEd(u.num);
  const r = await chat(u, w);
  ck(`ed stop "${w}" -> pend closed`, !edOf(u.num), r.json);
}
// --- C. negated other-kind orders: pend kept, nothing starts ---
for (const w of ["server setup cheyyaku", "keys setup vaddu", "supabase setup kaadhu", "plugin install cheyyaku", "youtube upload cheyyaku", "account create cheyyaku", "voice cheyyaku"]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt negated order "${w}" -> pend kept, no start`, !!crtOf(u.num) && !started(u.num), r.json);
}
// --- D. negated own answer never starts; video decline closes ---
for (const w of ["short vaddu", "long cheyyaku", "short kaadhu"]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt negated answer "${w}" -> no start, pend kept`, !!crtOf(u.num) && !started(u.num), r.json);
}
for (const w of ["video cheyyaku", "video vaddu"]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt decline "${w}" -> pend closed, no start`, !crtOf(u.num) && !started(u.num), r.json);
}
for (const w of ["face vaddu", "short cheyyaku", "long vaddu"]) {
  const u = freshUser(); seedEd(u.num);
  const r = await chat(u, w);
  ck(`ed negated answer "${w}" -> no edit, pend kept`, !!edOf(u.num) && !store.get(`job:edjob${u.num.slice(-4)}`), r.json);
}
// correction: negated kind + other kind -> other kind starts
{ const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, "short kaadhu, long cheyu");
  ck("crt 'short kaadhu, long cheyu' -> long starts", !crtOf(u.num) && (started(u.num) || /Tokens saripovu/.test(r.json.reply || "")), r.json);
}
{ const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, "long kaadhu, short cheyu");
  ck("crt 'long kaadhu, short cheyu' -> short starts", !crtOf(u.num) && started(u.num), r.json);
}
{ const u = freshUser(); seedEd(u.num);
  const r = await chat(u, "face kaadhu, short cheyu");
  const job = rec(`job:edjob${u.num.slice(-4)}`);
  ck("ed 'face kaadhu, short cheyu' -> short edit starts", !edOf(u.num) && job && job.kind === "short", { r: r.json, job });
}
// --- E. own answers still start ---
for (const w of ["short", "long", "short cheyu", "long video cheyu"]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt answer "${w}" -> starts, pend gone`, !crtOf(u.num) && (started(u.num) || /Tokens saripovu/.test(r.json.reply || "")), r.json);
}
for (const w of ["face", "short", "long"]) {
  const u = freshUser(); seedEd(u.num);
  const r = await chat(u, w);
  const job = rec(`job:edjob${u.num.slice(-4)}`);
  ck(`ed answer "${w}" -> edit starts kind=${w}`, !edOf(u.num) && job && job.kind === w, { r: r.json, job });
}
// duration answers resume the pend (not a fresh brain create / swallow)
for (const w of ["10 min", "30 sec"]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt duration "${w}" -> pend resumed`, !crtOf(u.num) && (started(u.num) || /Tokens saripovu/.test(r.json.reply || "")), r.json);
}
// language/voice word alone: no start, pend kept (not swallowed)
{ const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, "telugu voice");
  ck("crt 'telugu voice' -> no start, pend kept", !!crtOf(u.num) && !started(u.num), r.json);
}
// --- F. other-kind orders: own route, pend preserved ---
for (const w of ["plugin install cheyu", "youtube connect cheyu", "supabase kavali", "keys kavali", "telugu voice sample cheyu"]) {
  const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, w);
  ck(`crt other order "${w}" -> own route, pend kept, no video`, !!crtOf(u.num) && !started(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, "oka food app kavali");
  ck("crt app order -> intake starts, pend kept", r.json.intent === "app-intake" && !!crtOf(u.num), r.json);
}
// --- G. labelled answers belong to their ask, pend preserved ---
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000);
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "upload vaddu");
  ck("crt+uppend 'upload vaddu' -> uppend declined, crt kept", !store.get(`uppend:${u.num}`) && !!crtOf(u.num) && !started(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000);
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "upload cheyu");
  ck("crt+uppend 'upload cheyu' -> upload route, crt kept, no video", !!crtOf(u.num) && !started(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000);
  store.set(`uppick:${u.num}`, JSON.stringify(PICK(Date.now())));
  const r = await chat(u, "2");
  ck("crt+pick '2' -> pick consumed, crt kept", !store.get(`uppick:${u.num}`) && !!crtOf(u.num) && !started(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000);
  store.set(`setupchain:${u.num}`, JSON.stringify({ current: "jotp9" }));
  store.set(`setupjob:jotp9`, JSON.stringify({ state: "paused", provider: "groq", pausedAt: Date.now(), awaiting: { id: "a1", kind: "otp", provider: "groq", expires: Date.now() + 600000 } }));
  const r = await chat(u, "123456");
  const job = rec("setupjob:jotp9");
  ck("crt+otp code -> otp lands, crt kept", job && job.userInput && job.userInput.value === "123456" && !!crtOf(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000);
  store.set(`chatsetupask:${u.num}`, JSON.stringify({ at: Date.now(), kind: "keys", scope: "keys", providers: null, needsEmail: true }));
  const r = await chat(u, "ajju.test@example.com");
  ck("crt+keys-ask email -> keys route, crt kept", !!crtOf(u.num) && !started(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000);
  store.set(`chatsetupask:${u.num}`, JSON.stringify({ at: Date.now(), kind: "wholetask", scope: "whole-task", stages: ["server"], request: "server setup motham" }));
  const r = await chat(u, "allow");
  ck("crt+wholetask 'allow' -> wholetask, crt kept", r.json.intent === "wholetask" && !!crtOf(u.num), r.json);
}
// --- H. bare confirm/decline belongs to the NEWEST ask ---
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000); await startPlan(u);
  const r = await chat(u, "sare");
  ck("bare sare, plan newer -> build, crt kept", !!pendingOf(u.num, "fullstack") && !!crtOf(u.num), r.json);
}
{ const u = freshUser(); await startPlan(u); seedCrt(u.num, Date.now() + 60000);
  const r = await chat(u, "sare");
  ck("bare sare, crt newer -> no build, plan kept", !pendingOf(u.num, "fullstack") && !!intakeOf(u.num), r.json);
}
{ const u = freshUser(); await startIntake(u); seedCrt(u.num, Date.now() + 60000);
  const r = await chat(u, "vaddu");
  ck("bare vaddu, crt newer -> crt closed, intake kept", !crtOf(u.num) && !!intakeOf(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000); await startIntake(u);
  const r = await chat(u, "vaddu");
  ck("bare vaddu, intake newer -> intake closed, crt kept", !intakeOf(u.num) && !!crtOf(u.num), r.json);
}
{ const u = freshUser(); seedCrt(u.num, Date.now() - 60000);
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "vaddu");
  ck("bare vaddu, uppend newer -> uppend declined, crt kept", !store.get(`uppend:${u.num}`) && !!crtOf(u.num), r.json);
}
{ const u = freshUser();
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now() - 60000)));
  seedCrt(u.num, Date.now());
  const r = await chat(u, "vaddu");
  ck("bare vaddu, crt newer -> crt closed, uppend kept", !crtOf(u.num) && !!store.get(`uppend:${u.num}`), r.json);
}
// --- I. bare confirm/decline with only the pend waiting ---
{ const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, "sare");
  ck("crt bare sare -> resume or re-ask, never upload-lie", !/upload emi wait/i.test(r.json.reply || "") && (started(u.num) || !!crtOf(u.num)), r.json);
}
{ const u = freshUser(); seedCrt(u.num);
  const r = await chat(u, "vaddu");
  ck("crt bare vaddu -> pend closed, no start", !crtOf(u.num) && !started(u.num), r.json);
}
{ const u = freshUser(); seedEd(u.num);
  const r = await chat(u, "vaddu");
  ck("ed bare vaddu -> pend closed", !edOf(u.num), r.json);
}
{ const u = freshUser(); seedEd(u.num);
  const r = await chat(u, "sare");
  ck("ed bare sare -> re-ask, never upload-lie, pend kept", !/upload emi wait/i.test(r.json.reply || "") && !!edOf(u.num), r.json);
}
// --- J. WA parity ---
{ const num = OWNERS[0]; seedCrt(num);
  const ms = await waSend(num, "vaddu");
  ck("WA crt bare vaddu -> pend closed", !crtOf(num), waTexts(ms));
}
{ const num = OWNERS[1]; seedCrt(num);
  const ms = await waSend(num, "short vaddu");
  ck("WA crt 'short vaddu' -> no start, pend kept", !!crtOf(num) && !started(num), waTexts(ms));
}
{ const num = OWNERS[2]; seedCrt(num);
  const ms = await waSend(num, "status enti");
  ck("WA crt status -> pend kept", !!crtOf(num) && !started(num), waTexts(ms));
}
{ const num = OWNERS[3]; seedCrt(num);
  const ms = await waSend(num, "anni aapu");
  ck("WA crt 'anni aapu' -> pend closed", !crtOf(num), waTexts(ms));
}
console.log(`\npendwrongkind: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
