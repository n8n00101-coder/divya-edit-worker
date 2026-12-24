// Mini intent routing (Ajju 2026-12-24 go-ahead): "mini lo <app>
// open/search/play cheyu" orders must route to a queued mini
// phonetask (intent screentask, surface mini, main screen
// never-touch) — never lecture, never app build, never one-shot
// main-screen open. Banking/UPI in mini = honest blocked, no task.
// Pause/stop/resume act on the mini task record. Rig only:
// in-memory KV, stubbed network.
// Run: node cfworker/miniintenttest.mjs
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
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};
let seqUser = 0;
function freshUser() {
  seqUser++;
  const num = "91982000" + String(1000 + seqUser);
  const uid = "umi" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `mi${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: "", FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini", WA_TOKEN: "wa-test", PHONE_ID: "1555000111" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(method, p, body, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const chat = (u, text) => call("POST", "/api/chat", { text, lang: "te" }, { authorization: `Bearer ${u.tok}` });
const assist = (u, text) => call("POST", "/api/assist", { text, tz: "Asia/Kolkata" }, { authorization: `Bearer ${u.tok}` });
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const tasksOf = n => [...store.keys()].filter(k => k.startsWith(`phonetask:${n}:`)).map(rec).filter(Boolean);
const noLectureApp = (u, r) => !r.json.visual && r.json.intent !== "app" && r.json.intent !== "wholetask"
  && !store.get(`chatpending:${u.num}:app`) && !rec(`agentcur:${u.num}`);

// --- Chat: explicit mini orders -> screentask surface mini ---
for (const msg of [
  "mini lo Instagram open cheyu",
  "mini lo YouTube open cheyu",
  "mini lo YouTube lo telugu songs search chesi play cheyyi",
  "minilo insta open cheyyi",
  "mini screen lo chrome open cheyu",
  "nee mini lo whatsapp open chesi amma ki hi pampu",
  "mini lo settings open chesi wifi on cheyu",
  "phone control cheyu mini lo youtube play cheyu",
  "mini lone gmail open chesi mail chupinchu",
]) {
  const u = freshUser(); const r = await chat(u, msg);
  const ts = tasksOf(u.num).filter(t => t.kind === "chat");
  check(r.json.intent === "screentask" && r.json.route === "mini" && r.json.surface === "mini"
    && r.json.action && r.json.action.type === "phonetask" && r.json.action.surface === "mini"
    && ts.length === 1 && ts[0].state === "queued" && ts[0].surface === "mini" && ts[0].mainScreen === "never-touch"
    && noLectureApp(u, r),
    `chat mini order -> screentask/mini queued, no lecture/app: ${msg}`, { r: r.json, ts });
}
// Executor honesty: fresh user, no executor -> queued + exact wall, never "done/open chesa"
{ const u = freshUser(); const r = await chat(u, "mini lo YouTube lo telugu songs search chesi play cheyyi");
  check(r.json.executor === "none" && r.json.blocker === "no_mini_executor" && r.json.pending === true
    && /queue/.test(r.json.reply || "") && !/play chesa|open chesa|done/i.test(r.json.reply || ""),
    "fresh user: honest queued/no-executor, no fake play claim", r.json); }
// Executor seen -> entering mini line, still surface mini
{ const u = freshUser(); store.set(`miniexec:${u.num}`, String(Date.now()));
  const r = await chat(u, "mini lo Instagram open cheyu");
  const ts = tasksOf(u.num).filter(t => t.kind === "chat");
  check(r.json.intent === "screentask" && r.json.surface === "mini" && ts.length === 1 && ts[0].surface === "mini"
    && /mini loki velli/.test(r.json.reply || ""), "executor seen: mini task + entering line", { r: r.json, ts }); }

// --- Assist surface: same orders, never one-shot main open/play ---
for (const msg of ["mini lo Instagram open cheyu", "mini lo YouTube lo telugu songs search chesi play cheyyi"]) {
  const u = freshUser(); const r = await assist(u, msg);
  const ts = tasksOf(u.num).filter(t => t.kind === "chat");
  check(r.json.intent === "screentask" && r.json.surface === "mini"
    && r.json.action && r.json.action.type === "phonetask" && ts.length === 1 && ts[0].surface === "mini",
    `assist mini order -> phonetask mini (not one-shot): ${msg}`, { r: r.json, ts });
}

// --- Banking/UPI in mini: blocked honest, NO task, NO open ---
for (const msg of [
  "mini lo PhonePe open cheyu",
  "mini lo bank app open chesi balance chupinchu",
  "mini lo Google Pay open chesi dabbulu pampu",
  "mini lo SBI banking app open cheyu",
]) {
  const u = freshUser(); const r = await chat(u, msg);
  check(r.json.intent === "mini-blocked" && r.json.blocked === true && tasksOf(u.num).length === 0
    && !(r.json.action && r.json.action.type === "phonetask") && noLectureApp(u, r)
    && /bank|UPI/i.test(r.json.reply || ""),
    `banking mini order blocked, no task: ${msg}`, r.json);
}
{ const u = freshUser(); const r = await assist(u, "mini lo PhonePe open cheyu");
  check(r.json.intent === "mini-blocked" && tasksOf(u.num).length === 0
    && !(r.json.action && (r.json.action.op === "open_app" || r.json.action.type === "phonetask")),
    "assist banking mini blocked, no open action", r.json); }
// Direct phone-task create with banking goal: rejected, no record
{ const u = freshUser();
  const r = await call("POST", "/api/phone-task", { goal: "mini lo PhonePe open chesi balance chupinchu" }, { authorization: `Bearer ${u.tok}` });
  check(r.json.ok === false && r.json.blocked === true && tasksOf(u.num).length === 0,
    "direct phone-task banking goal rejected blocked", r.json); }

// --- Pause / stop / resume on the mini task record ---
{ const u = freshUser();
  const r0 = await chat(u, "mini lo YouTube open cheyu");
  const id = r0.json.pending_job;
  const rp = await chat(u, "mini pause cheyu");
  check(rp.json.intent === "mini-pause" && rec(`phonetask:${u.num}:${id}`).state === "paused",
    "mini pause -> task paused", { rp: rp.json, t: rec(`phonetask:${u.num}:${id}`) });
  const step = await call("POST", "/api/phone-task/step", { id, driver: "d1", snapshot: { text: "YouTube", elements: [] } }, { authorization: `Bearer ${u.tok}` });
  check(step.json.ok === true && step.json.task.state === "paused" && step.json.action.action === "wait",
    "paused task step -> wait, no brain action", step.json);
  const rr = await chat(u, "mini resume cheyu");
  check(rr.json.intent === "mini-resume" && rec(`phonetask:${u.num}:${id}`).state === "queued",
    "mini resume -> task queued again", { rr: rr.json, t: rec(`phonetask:${u.num}:${id}`) });
  const rs = await chat(u, "mini task aapu");
  check(rs.json.intent === "mini-stop" && rec(`phonetask:${u.num}:${id}`).state === "stopped",
    "mini task aapu -> task stopped", { rs: rs.json, t: rec(`phonetask:${u.num}:${id}`) });
  const step2 = await call("POST", "/api/phone-task/step", { id, driver: "d1", snapshot: { text: "YouTube", elements: [] } }, { authorization: `Bearer ${u.tok}` });
  check(step2.json.task && step2.json.task.state === "stopped" && step2.json.action && step2.json.action.action === "fail",
    "stopped task step -> fail, never runs", step2.json);
}
{ const u = freshUser(); const r = await chat(u, "mini pause cheyu");
  check(r.json.intent === "mini-pause" && /ledhu|ledu|no/i.test(r.json.reply || "") && tasksOf(u.num).length === 0,
    "pause with no mini task: honest none, creates nothing", r.json); }


// --- Deterministic mini YouTube sequence: search -> wait -> play -> done ---
{ const u = freshUser();
  const r0 = await chat(u, "mini lo YouTube lo telugu songs search chesi play cheyyi");
  const id = r0.json.pending_job;
  const step = (last) => call("POST", "/api/phone-task/step",
    { id, driver: "d1", snapshot: { text: "YouTube", elements: [] }, ...(last ? { last } : {}) },
    { authorization: `Bearer ${u.tok}` });
  const s1 = await step(null);
  check(s1.json.action && s1.json.action.action === "mini_search" && s1.json.action.text === "telugu songs",
    "mini YT step1 -> mini_search telugu songs (no brain, no main)", s1.json);
  const s2 = await step({ op: "mini_search", ok: true, detail: "search open" });
  check(s2.json.action && s2.json.action.action === "wait", "mini YT step2 -> wait for results", s2.json);
  const s3 = await step({ op: "wait", ok: true, detail: "" });
  check(s3.json.action && s3.json.action.action === "mini_play", "mini YT step3 -> mini_play", s3.json);
  const s4 = await step({ op: "mini_play", ok: true, detail: "playing:3" });
  check(s4.json.action && s4.json.action.action === "done" && s4.json.task.state === "done",
    "mini YT playing confirmed -> done", s4.json);
}
{ const u = freshUser();
  const r0 = await chat(u, "mini lo YouTube lo telugu songs search chesi play cheyyi");
  const id = r0.json.pending_job;
  const step = (last) => call("POST", "/api/phone-task/step",
    { id, driver: "d1", snapshot: { text: "", elements: [] }, ...(last ? { last } : {}) },
    { authorization: `Bearer ${u.tok}` });
  await step(null);
  await step({ op: "mini_search", ok: true, detail: "" });
  await step({ op: "wait", ok: true, detail: "" });
  const f1 = await step({ op: "mini_play", ok: false, detail: "notfound" });
  check(f1.json.action && f1.json.action.action === "wait", "mini YT play fail1 -> wait retry", f1.json);
  const f2 = await step({ op: "wait", ok: true, detail: "" });
  check(f2.json.action && f2.json.action.action === "mini_play", "mini YT play retry", f2.json);
  const f3 = await step({ op: "mini_play", ok: false, detail: "notfound" });
  check(f3.json.action && f3.json.action.action === "fail" && f3.json.task.state === "failed",
    "mini YT play fail2 -> honest fail, no fake done", f3.json);
}

// --- Negatives / regression: lecture + app + plain open unchanged ---
{ const u = freshUser(); const r = await chat(u, "photosynthesis explain cheyu simple ga");
  check(r.json.intent !== "screentask" && tasksOf(u.num).length === 0,
    "lecture order stays lecture (no mini task)", r.json); }
{ const u = freshUser(); const r = await chat(u, "mini ante enti explain cheyu");
  check(r.json.intent !== "screentask" && tasksOf(u.num).length === 0,
    "'mini ante enti' question is not a mini task", r.json); }
{ const u = freshUser(); const r = await chat(u, "mini lo youtube open cheyyaku");
  check(r.json.intent !== "screentask" && tasksOf(u.num).length === 0,
    "negated mini order starts nothing", r.json); }
{ const u = freshUser(); const r = await assist(u, "insta open cheyu");
  check(r.json.action && r.json.action.type === "phone" && r.json.action.op === "open_app" && tasksOf(u.num).length === 0,
    "plain 'insta open cheyu' stays one-shot open (no mini word)", r.json); }
{ const u = freshUser(); const r = await chat(u, "naaku oka todo app cheyu");
  check((r.json.intent === "app" || r.json.intent === "wholetask") && tasksOf(u.num).filter(t => t.kind === "chat").length === 0,
    "app order stays app, no mini task", r.json); }

console.log(`\nminiintent: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
