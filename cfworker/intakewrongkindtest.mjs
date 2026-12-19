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

// --- A. controls during intake questions: own route, intake kept ---
for (const [w, intent] of [
  ["status enti", "status"], ["em ayindhi", "status"], ["ayindha", "status"],
  ["continue cheyu", "resume"], ["resume cheyu", "resume"],
  ["retry cheyu", "retry"], ["failed vi malli try cheyu", "retry"],
  ["malli cheyu", "repeat"], ["repeat cheyu", "repeat"],
]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`Q control "${w}" -> ${intent}, intake kept step0`, r.json.intent === intent && ik && ik.step === 0 && !(ik.answers || []).length, r.json);
}
// kind-named stops during questions: stop route, intake kept
for (const w of ["server setup aapu", "video aapu", "keys aapu", "upload aapu", "supabase aapu"]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`Q kind stop "${w}" -> stop, intake kept`, r.json.intent === "stop" && ik && ik.step === 0, r.json);
}
// stop-all / app stop / decline during questions: intake closed, nothing starts
for (const w of ["anni aapu", "app build aapu", "app aapu", "allow vaddu", "sare kaadhu", "build vaddu"]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  ck(`Q stop-all/decline "${w}" -> intake closed, no build`, !intakeOf(u.num) && !pendingOf(u.num, "fullstack"), r.json);
}
// negated stop: ack, intake kept, not an answer
for (const w of ["aapaku", "aapu vaddu"]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`Q negated stop "${w}" -> ack, intake kept`, r.json.intent === "stop" && ik && ik.step === 0 && !(ik.answers || []).length, r.json);
}
// allow during questions: no plan yet, never advances/builds
for (const w of ["allow", "allow cheyu", "sare", "server setup allow cheyu", "keys allow cheyu", "supabase allow cheyu", "video allow cheyu"]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`Q allow "${w}" -> no advance, no build, intake kept`, ik && ik.step === 0 && !(ik.answers || []).length && !pendingOf(u.num, "fullstack"), r.json);
}
// negated other-kind orders: ack/refusal, intake kept, nothing starts
for (const w of ["server setup cheyyaku", "keys setup vaddu", "supabase setup cheyyaku", "youtube upload cheyyaku", "instagram post vaddu", "video cheyyaku", "account create cheyyaku", "plugin install cheyyaku", "server kaadhu", "voice cheyyaku"]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`Q negated order "${w}" -> not answer, intake kept`, ik && ik.step === 0 && !(ik.answers || []).length && r.json.intent !== "app-intake", r.json);
}
// clear other-kind orders switch (intake closed, own route)
for (const w of ["plugin install cheyu", "transcribe plugin use cheyu", "youtube connect cheyu", "instagram connect cheyu", "keys kavali", "supabase kavali", "telugu voice sample cheyu", "oka voice kavali"]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  ck(`Q other order "${w}" -> switch, not answer`, !intakeOf(u.num) && r.json.intent !== "app-intake", r.json);
}
// feature answers stay answers (incl. negated features)
for (const w of ["app lo plugin feature kavali", "app lo youtube connect feature kavali", "app lo voice feature kavali", "payment vaddu, cart orders kavali", "login cheyyaku, products cart kavali", "data save cheyyaku, local ga undali", "status feature kavali app lo"]) {
  const u = freshUser(); await startIntake(u);
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`Q feature answer "${w}" stays intake`, r.json.intent === "app-intake" && ik && ik.step === 1, r.json);
}
// --- B. controls during plan-Allow: plan kept, not appended as change ---
for (const [w, intent] of [["status enti", "status"], ["continue cheyu", "resume"], ["retry cheyu", "retry"], ["malli cheyu", "repeat"], ["server setup aapu", "stop"], ["server setup cheyyaku", null], ["aapaku", "stop"]]) {
  const u = freshUser(); const before = await startPlan(u);
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`plan control "${w}" -> own route, plan kept`, ik && ik.step >= 3 && (ik.answers || []).length === (before.answers || []).length && (intent === null || r.json.intent === intent) && !pendingOf(u.num, "fullstack"), r.json);
}
for (const w of ["plugin install cheyu", "youtube connect cheyu"]) {
  const u = freshUser(); await startPlan(u);
  const r = await chat(u, w);
  ck(`plan other order "${w}" -> switch, no build`, !intakeOf(u.num) && !pendingOf(u.num, "fullstack"), r.json);
}
// plan change still works, plan allow still builds
{ const u = freshUser(); await startPlan(u);
  const r = await chat(u, "colours blue pettu");
  ck("plan change stays plan", r.json.intent === "app-intake" && r.json.app_plan && intakeOf(u.num), r.json);
  const r2 = await chat(u, "allow");
  ck("plan allow builds", r2.json.intent === "wholetask" && pendingOf(u.num, "fullstack"), r2.json);
}
// --- C. reverse: other ask waiting, app order/answer not consumed ---
// upload pend + intake: labelled confirm/decline = upload's, intake kept
for (const w of ["youtube lo upload cheyu", "upload cheyu", "upload vaddu", "youtube upload vaddu"]) {
  const u = freshUser(); await startIntake(u);
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, w);
  const ik = intakeOf(u.num);
  ck(`pend+intake "${w}" -> upload route, intake kept`, ik && ik.step === 0 && !(ik.answers || []).length && r.json.intent !== "app-intake" && (/vaddu/.test(w) ? !store.get(`uppend:${u.num}`) : true), { r: r.json, pend: !!store.get(`uppend:${u.num}`) });
}
// bare sare: newest ask owns it (pend newer -> upload; plan newer -> build)
{ const u = freshUser(); await startPlan(u);
  const ik = intakeOf(u.num); ik.at = Date.now() - 60000; store.set(`appintake:${u.num}`, JSON.stringify(ik));
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "sare");
  ck("bare sare, pend newer -> upload, plan kept, no build", !!intakeOf(u.num) && !pendingOf(u.num, "fullstack") && /YouTube|upload/i.test(r.json.reply), r.json);
}
{ const u = freshUser();
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now() - 60000)));
  await startPlan(u);
  const r = await chat(u, "sare");
  ck("bare sare, plan newer -> build, pend kept", pendingOf(u.num, "fullstack") && !!store.get(`uppend:${u.num}`), r.json);
}
// bare vaddu: newest ask owns it
{ const u = freshUser(); await startIntake(u);
  const ik = intakeOf(u.num); ik.at = Date.now() - 60000; store.set(`appintake:${u.num}`, JSON.stringify(ik));
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "vaddu");
  ck("bare vaddu, pend newer -> pend declined, intake kept", !!intakeOf(u.num) && !store.get(`uppend:${u.num}`), r.json);
}
// channel pick + intake: pick number belongs to newest ask
{ const u = freshUser(); await startIntake(u);
  const ik = intakeOf(u.num); ik.at = Date.now() - 60000; store.set(`appintake:${u.num}`, JSON.stringify(ik));
  store.set(`uppick:${u.num}`, JSON.stringify(PICK(Date.now())));
  const r = await chat(u, "2");
  ck("pick number, pick newer -> pick consumed, intake kept", !!intakeOf(u.num) && intakeOf(u.num).step === 0 && !store.get(`uppick:${u.num}`), r.json);
}
{ const u = freshUser();
  store.set(`uppick:${u.num}`, JSON.stringify(PICK(Date.now() - 60000)));
  await startIntake(u);
  const r = await chat(u, "shop app, customers kosam");
  ck("intake answer, intake newer -> answer lands, pick kept", r.json.intent === "app-intake" && intakeOf(u.num).step === 1 && !!store.get(`uppick:${u.num}`), r.json);
}
// app order while pend/pick waits: intake starts, pend/pick kept
for (const key of ["uppend", "uppick"]) {
  const u = freshUser();
  store.set(`${key}:${u.num}`, JSON.stringify(key === "uppend" ? PEND(Date.now()) : PICK(Date.now())));
  const r = await chat(u, "oka food app kavali");
  ck(`app order while ${key} waits -> intake, ${key} kept`, r.json.intent === "app-intake" && !!store.get(`${key}:${u.num}`), r.json);
}
// keys email ask + intake: email is the keys answer, intake kept
{ const u = freshUser(); await startIntake(u);
  store.set(`chatsetupask:${u.num}`, JSON.stringify({ at: Date.now(), kind: "keys", scope: "keys", providers: null, needsEmail: true }));
  const r = await chat(u, "ajju.test@example.com");
  const ik = intakeOf(u.num);
  ck("email while intake+keys-ask -> keys route, intake kept", ik && ik.step === 0 && !(ik.answers || []).length && r.json.intent !== "app-intake", r.json);
}
// app order while keys email ask waits: intake starts, ask kept
{ const u = freshUser();
  store.set(`chatsetupask:${u.num}`, JSON.stringify({ at: Date.now(), kind: "keys", scope: "keys", providers: null, needsEmail: true }));
  const r = await chat(u, "oka food app kavali");
  ck("app order while keys-ask waits -> intake, ask kept", r.json.intent === "app-intake" && !!store.get(`chatsetupask:${u.num}`), r.json);
}
// whole-task ask newer than plan: bare allow grants whole-task, plan kept
{ const u = freshUser(); await startPlan(u);
  const ik = intakeOf(u.num); ik.at = Date.now() - 60000; store.set(`appintake:${u.num}`, JSON.stringify(ik));
  store.set(`chatsetupask:${u.num}`, JSON.stringify({ at: Date.now(), kind: "wholetask", scope: "whole-task", stages: ["server"], request: "server setup motham" }));
  const r = await chat(u, "allow");
  ck("allow, wholetask ask newer -> wholetask, plan kept", r.json.intent === "wholetask" && !!intakeOf(u.num), r.json);
}
// OTP ask + intake: code is OTP's, intake kept; app order during OTP starts intake
{ const u = freshUser(); await startIntake(u);
  store.set(`setupchain:${u.num}`, JSON.stringify({ current: "jotp" }));
  store.set(`setupjob:jotp`, JSON.stringify({ state: "paused", provider: "groq", pausedAt: Date.now(), awaiting: { id: "a1", kind: "otp", provider: "groq", expires: Date.now() + 600000 } }));
  const r = await chat(u, "123456");
  const job = rec("setupjob:jotp");
  ck("otp code while intake+otp-ask -> otp lands, intake kept", job && job.userInput && job.userInput.value === "123456" && intakeOf(u.num).step === 0, r.json);
}
{ const u = freshUser();
  store.set(`setupchain:${u.num}`, JSON.stringify({ current: "jotp2" }));
  store.set(`setupjob:jotp2`, JSON.stringify({ state: "paused", provider: "groq", pausedAt: Date.now(), awaiting: { id: "a1", kind: "otp", provider: "groq", expires: Date.now() + 600000 } }));
  const r = await chat(u, "oka food app kavali");
  ck("app order while otp waits -> intake, otp ask kept", r.json.intent === "app-intake" && rec("setupjob:jotp2").awaiting, r.json);
}
// field ask (name) newer than intake: intake-looking answer is not eaten as name when intake newer
{ const u = freshUser();
  store.set(`setupchain:${u.num}`, JSON.stringify({ current: "jname" }));
  store.set(`setupjob:jname`, JSON.stringify({ state: "paused", provider: "groq", pausedAt: Date.now() - 60000, awaiting: { id: "a1", kind: "field", field: "name", provider: "groq", expires: Date.now() + 600000 } }));
  await startIntake(u);
  const r = await chat(u, "shop app, customers kosam");
  const job = rec("setupjob:jname");
  ck("intake answer vs older name ask -> intake answer, name ask kept", r.json.intent === "app-intake" && intakeOf(u.num).step === 1 && !job.userInput, r.json);
}
// --- D. WA parity ---
const waIntake = async num => { await waSend(num, "oka food app kavali"); return rec(`appintake:${num}`); };
{ const num = OWNERS[0]; await waIntake(num);
  const ms = await waSend(num, "vaddu");
  ck("WA bare vaddu cancels intake", !rec(`appintake:${num}`), waTexts(ms));
}
{ const num = OWNERS[1]; await waIntake(num);
  const ms = await waSend(num, "status enti");
  const ik = rec(`appintake:${num}`);
  ck("WA status during intake -> status, intake kept", ik && ik.step === 0 && !(ik.answers || []).length && !/ey type app/.test(waTexts(ms)), waTexts(ms));
}
{ const num = OWNERS[2]; await waIntake(num);
  const ms = await waSend(num, "continue cheyu");
  const ik = rec(`appintake:${num}`);
  ck("WA resume during intake -> resume, intake kept", ik && ik.step === 0 && !(ik.answers || []).length, waTexts(ms));
}
{ const num = OWNERS[3]; await waIntake(num);
  const ms = await waSend(num, "server setup cheyyaku");
  const ik = rec(`appintake:${num}`);
  ck("WA negated server order during intake -> not answer, kept", ik && ik.step === 0 && !(ik.answers || []).length, waTexts(ms));
}
console.log(`\nintakewrongkind: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
