// v117 CHAT-SCREEN battery: replays Ajju's exact 2026-11-26 messages
// against the REAL Worker app paths (/api/assist + /api/chat):
//  - "Nenu sene chesina video lo em undhi check chesi chepi" must NOT
//    get the canned attach-a-video editHint.
//  - "Previous chat lo chudu already oka video send chesa" must NOT
//    be misread as a status question ("ready" inside "already").
//  - With a previous video on record (staged upload / History), the
//    reply resolves THAT video from its real record (metadata only).
//  - A genuine edit order still gets the edit hint; a genuine status
//    question still gets the status answer.
// Run: node chatscreentest.mjs [--verbose]. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const VERBOSE = process.argv.includes("--verbose");
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_chatscreentest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_chatscreentest.mjs").href)).default;

const USER = "919999999999";
const TOK = "a".repeat(48);

class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) {
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) { const b = String(opts.body || ""); if (b.includes("Indian political scams documentary video cheyu")) return Response.json({ choices: [{ message: { content: "Sare, start chesa.\n[[CREATE: Indian political scams documentary, long video 1]]" } }] }); return Response.json({ choices: [{ message: { content: "Sare." } }] }); }
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};

function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "" };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function post(world, path, text, lang = "te") {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await world.kv.put("sess:" + TOK, USER);
  const req = new Request("https://worker.test" + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + TOK }, body: JSON.stringify({ text, lang }) });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}
async function seedStaged(w) {
  await w.kv.put(`edpend:${USER}`, JSON.stringify({ job: "job123", text: "edit cheyu", at: Date.now() }));
  await w.kv.put("upl:job123", "VIDEOBYTES");
}
async function seedHistDone(w) {
  await w.kv.put(`histcount:${USER}`, "1");
  await w.kv.put(`hist:${USER}:1`, JSON.stringify({ n: 1, state: "done", has_result: true, topic: "loneliness", kind: "long", lang: "te", job: "jobhist1" }));
}

const MSG1 = "Nenu sene chesina video lo em undhi check chesi chepi";
const MSG2 = "Previous chat lo chudu already oka video send chesa";
const EDIT_HINT = /Video ikkade attach cheyyi/;
const STATUS_DONE = /Nee last video ready ayyindhi/;

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

// C1 — staged upload + MSG1 via /api/assist: resolves staged video, no editHint
{
  const w = makeWorld(); await seedStaged(w);
  const r = await post(w, "/api/assist", MSG1);
  check("C1 staged resolved", /Dorikindhi/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("C1 no editHint", !EDIT_HINT.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("C1 honest no-frames", /frames chudanu/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// C2 — staged upload + MSG2 via /api/assist: not a status answer, no re-send ask
{
  const w = makeWorld(); await seedStaged(w);
  const r = await post(w, "/api/assist", MSG2);
  check("C2 staged resolved", /Dorikindhi/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("C2 not status canned", !STATUS_DONE.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("C2 no editHint", !EDIT_HINT.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// C3 — History done + MSG1 via /api/chat (appTalk): resolves from record + topic
{
  const w = makeWorld(); await seedHistDone(w);
  const r = await post(w, "/api/chat", MSG1);
  check("C3 hist resolved", /previous video dorikindhi/i.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("C3 topic from record", /loneliness/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("C3 no editHint", !EDIT_HINT.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// C4 — no video on record + MSG2: falls through, invents nothing
{
  const w = makeWorld();
  const r = await post(w, "/api/assist", MSG2);
  check("C4 no invented video", !/Dorikindhi/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("C4 not status canned", !STATUS_DONE.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// C5 — genuine edit order still routes to the edit hint
{
  const w = makeWorld();
  const r = await post(w, "/api/assist", "Short videps okati edits chesi ivvu");
  check("C5 edit hint kept", EDIT_HINT.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// C6 — genuine status question still gets the status answer
{
  const w = makeWorld(); await seedHistDone(w);
  const r = await post(w, "/api/chat", "video ready ayindha?");
  check("C6 status kept", STATUS_DONE.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// C7 — "already" in a plain sentence is not a status question
{
  const w = makeWorld(); await seedHistDone(w);
  const r = await post(w, "/api/chat", "nenu already cheppanu kada");
  check("C7 already not status", !STATUS_DONE.test(r.reply || ""), (r.reply || "").slice(0, 200));
}

// C8 — two-tab continuation: tab A asks MSG1, a fresh tab B (same
// account state) asks MSG2 — both resolve the same staged video from
// server state, neither asks for a re-send.
{
  const w = makeWorld(); await seedStaged(w);
  const r1 = await post(w, "/api/assist", MSG1);
  const r2 = await post(w, "/api/assist", MSG2);
  check("C8 tab A resolves", /Dorikindhi/.test(r1.reply || ""), (r1.reply || "").slice(0, 200));
  check("C8 tab B resolves", /Dorikindhi/.test(r2.reply || ""), (r2.reply || "").slice(0, 200));
  check("C8 neither re-asks attach", !EDIT_HINT.test((r1.reply || "") + (r2.reply || "")), "");
}


// ===== v122/v119: Ajju's 2026-12-02 screenshot replay + full-history =====
async function seedRunning(w, { pct = 40 } = {}) {
  const at = Date.now() - 5 * 60000;
  await w.kv.put(`busy:${USER}`, "1");
  await w.kv.put(`histcount:${USER}`, "1");
  const hist = { n: 1, state: "editing", topic: "Indian political scams documentary", job: "jobrun1", at, note: "voice rendering", has_result: false, notes: "Indian political scams documentary, English voice-over, male voice" };
  if (pct != null) hist.pct = pct;
  await w.kv.put(`hist:${USER}:1`, JSON.stringify(hist));
  await w.kv.put(`appjob:${USER}`, JSON.stringify({ at, brief: "Indian political scams documentary, English voice-over, male voice, long video 1", job: "jobrun1", num: 1 }));
  await w.kv.put("job:jobrun1", JSON.stringify({ mode: "create", to: USER }));
  return at;
}
const appjobOf = async (w) => JSON.parse((await w.kv.get(`appjob:${USER}`)) || "null");

// S1 — "Entha ayindhi" (app lang=en): Telugu status from the record
{
  const w = makeWorld(); await seedRunning(w);
  const r = await post(w, "/api/chat", "Entha ayindhi", "en");
  check("S1 Telugu status", /tayaru avuthondi/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("S1 stage from record", /voice render avuthondi|voice rendering/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("S1 elapsed from record", /5 min/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("S1 not English canned", !/Your video is still/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// S2 — percent only from the record
{
  const w = makeWorld(); await seedRunning(w);
  const r = await post(w, "/api/chat", "Entha percent complete chesav", "en");
  check("S2 recorded percent", /40%/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// S3 — Divi correction via /api/assist: no editHint, honest note, spec recorded
{
  const w = makeWorld(); await seedRunning(w);
  const r = await post(w, "/api/assist", "Divi tool tho Telugu voice over cheyu ee video ki");
  check("S3 no editHint", !EDIT_HINT.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("S3 honest note", /Note chesa/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("S3 no false done", !/Done —/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  const amend = JSON.parse((await w.kv.get("amend:jobrun1")) || "[]");
  check("S3 amendment recorded", amend.some(a => /Divi/.test(a.text || "")), JSON.stringify(amend).slice(0, 200));
  const aj = await appjobOf(w);
  check("S3 spec Telugu+Divi", aj && aj.spec && aj.spec.voiceLang === "Telugu" && aj.spec.voiceTool === "Divi", JSON.stringify(aj && aj.spec));
  const led = JSON.parse((await w.kv.get(`instr:${USER}`)) || "[]");
  check("S3 ledgered verbatim", led.some(e => /Divi tool tho Telugu voice over cheyu/.test(e.t || "")), JSON.stringify(led).slice(0, 200));
}
// S4+S5 — correction chain: English words, Telugu voice; status reads corrected spec
{
  const w = makeWorld(); await seedRunning(w);
  await post(w, "/api/assist", "Divi tool tho Telugu voice over cheyu ee video ki");
  const r4 = await post(w, "/api/chat", "video lo words anni English lo ne chupistham, only voice over mathrame Telugu lo cheyu");
  check("S4 no editHint", !EDIT_HINT.test(r4.reply || ""), (r4.reply || "").slice(0, 200));
  check("S4 honest note", /Note chesa/.test(r4.reply || ""), (r4.reply || "").slice(0, 200));
  const aj = await appjobOf(w);
  check("S4 textLang English", aj && aj.spec && aj.spec.textLang === "English", JSON.stringify(aj && aj.spec));
  check("S4 voiceLang stays Telugu", aj && aj.spec && aj.spec.voiceLang === "Telugu", JSON.stringify(aj && aj.spec));
  const r5 = await post(w, "/api/chat", "Entha ayindhi", "en");
  check("S5 corrected spec shown", /voice-over Telugu \(Divi tool\)/.test(r5.reply || "") && /screen words English/.test(r5.reply || ""), (r5.reply || "").slice(0, 240));
  check("S5 stale spec gone", !/voice-over English/.test(r5.reply || ""), (r5.reply || "").slice(0, 240));
}
// S6 — no percent in record: honest, never invented
{
  const w = makeWorld(); await seedRunning(w, { pct: null });
  const r = await post(w, "/api/chat", "Entha percent complete chesav", "en");
  check("S6 honest no-percent", /percent inka ledu/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("S6 no invented percent", !/\d+%/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// S7 — LONG HISTORY: an early correction, 60 turns ago, still shapes a new job
{
  const w = makeWorld();
  const h = [{ role: "user", content: "voice over Telugu lo ne cheyu, words English lo chupistham" }, { role: "assistant", content: "Sare." }];
  for (let i = 0; i < 29; i++) { h.push({ role: "user", content: `topic ${i} gurinchi cheppu` }); h.push({ role: "assistant", content: `Sare, topic ${i} note chesa.` }); }
  await w.kv.put(`h:${USER}`, JSON.stringify(h));
  const r = await post(w, "/api/chat", "Indian political scams documentary video cheyu long video 1");
  const aj = await appjobOf(w);
  check("S7 job started", !!(aj && aj.job), JSON.stringify(aj).slice(0, 200));
  check("S7 early correction honored", aj && aj.spec && aj.spec.voiceLang === "Telugu" && aj.spec.textLang === "English", JSON.stringify(aj && aj.spec));
  check("S7 start names topic", /Indian political scams/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  const hAfter = JSON.parse((await w.kv.get(`h:${USER}`)) || "[]");
  check("S7 history retained >30", hAfter.length >= 60, String(hAfter.length));
}
// S8 — ledger replay: a history correction the live path missed reaches the job
{
  const w = makeWorld(); const at = await seedRunning(w);
  await w.kv.put(`instr:${USER}`, JSON.stringify([{ t: "Divi tool tho Telugu voice over cheyu", spec: { voiceLang: "Telugu", voiceTool: "Divi" }, at: at + 60000 }]));
  const r = await post(w, "/api/chat", "Entha ayindhi", "en");
  check("S8 replayed correction in status", /voice-over Telugu \(Divi tool\)/.test(r.reply || ""), (r.reply || "").slice(0, 240));
  const aj = await appjobOf(w);
  check("S8 replay recorded on job", aj && aj.spec && aj.spec.voiceTool === "Divi", JSON.stringify(aj && aj.spec));
}
// S9 — static: processing rules + retention (worker side)
{
  check("S9 processing rules present", /FULL HISTORY FIRST/.test(SRC) && /LATEST correction wins/.test(SRC) && /RECORD-GROUNDED CLAIMS/.test(SRC) && /NO CANNED REPLIES IN CONTEXT/.test(SRC), "");
  check("S9 200-turn window", /h\.length > 200/.test(SRC), "");
  check("S9 normTe present", /function normTe/.test(SRC) && /telguu/.test(SRC), "");
  check("S9 ledger present", /instrLedger/.test(SRC) && /recordInstructions/.test(SRC), "");
}

// S10 — v123: busy flag expired + non-allow-list state word ("working")
// must still answer from the job record in Telugu (Ajju 15:03 screenshot)
async function seedState(w, state, { busy = false } = {}) {
  const at = Date.now() - 35 * 60000;
  if (busy) await w.kv.put(`busy:${USER}`, "1");
  await w.kv.put(`histcount:${USER}`, "1");
  await w.kv.put(`hist:${USER}:1`, JSON.stringify({ n: 1, state, topic: "Indian political scams documentary", job: "jobrun1", at, note: "voice rendering", has_result: false, notes: "Indian political scams documentary" }));
  await w.kv.put(`appjob:${USER}`, JSON.stringify({ at, brief: "Indian political scams documentary, long video 1", job: "jobrun1", num: 1 }));
  await w.kv.put("job:jobrun1", JSON.stringify({ mode: "create", to: USER }));
  return at;
}
{
  const w = makeWorld(); await seedState(w, "working");
  const r = await post(w, "/api/chat", "Edit cheyadam ayindha ledha", "en");
  check("S10 working-state job-aware", /tayaru avuthondi|record lo undhi/.test(r.reply || ""), (r.reply || "").slice(0, 240));
  check("S10 no false no-video line", !/No video is running|em video run avvatledhu/.test(r.reply || ""), (r.reply || "").slice(0, 240));
  check("S10 Telugu not English", !/Tell me a topic/.test(r.reply || ""), (r.reply || "").slice(0, 240));
}
// S11 — v123: dead job (state error) → honest stopped line, no topic ask
{
  const w = makeWorld(); await seedState(w, "error");
  const r = await post(w, "/api/chat", "Edit cheyadam ayindha ledha", "en");
  check("S11 honest stopped", /aagipoyindhi/.test(r.reply || ""), (r.reply || "").slice(0, 240));
  check("S11 names topic", /Indian political scams/.test(r.reply || ""), (r.reply || "").slice(0, 240));
  check("S11 no topic ask", !/Tell me a topic|Topic cheppu/.test(r.reply || ""), (r.reply || "").slice(0, 240));
}
// S12 — v123: "already icha… finish cheyu first" restarts the SAME topic
{
  const w = makeWorld(); await seedState(w, "failed");
  const r = await post(w, "/api/chat", "Already icha kadha malli ndhuku topic ichina topix ni finish cheyu first", "en");
  check("S12 remembers topic", /gurthu undhi/.test(r.reply || "") && /Indian political scams/.test(r.reply || ""), (r.reply || "").slice(0, 240));
  check("S12 restarted same topic", /malli start chesa/.test(r.reply || ""), (r.reply || "").slice(0, 240));
  const aj = await appjobOf(w);
  check("S12 new job recorded", !!(aj && aj.job && aj.job !== "jobrun1"), JSON.stringify(aj).slice(0, 200));
  check("S12 no topic ask", !/Tell me a topic|Topic cheppu/.test(r.reply || ""), (r.reply || "").slice(0, 240));
}
// S14 — v126 spelling variants: "telguu" + "cheyyi" correction understood
{
  const w = makeWorld(); await seedRunning(w);
  const r = await post(w, "/api/chat", "voice over telguu lo cheyyi, words english lo chupinchadam");
  check("S14 variant correction noted", /Note chesa/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  const aj = await appjobOf(w);
  check("S14 spec Telugu voice", aj && aj.spec && aj.spec.voiceLang === "Telugu", JSON.stringify(aj && aj.spec));
  check("S14 spec English words", aj && aj.spec && aj.spec.textLang === "English", JSON.stringify(aj && aj.spec));
  check("S14 no false done", !/Done —/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// S15 — v126 variant status: "ayyindha" + mottham understood, Telugu reply
{
  const w = makeWorld(); await seedRunning(w);
  const r = await post(w, "/api/chat", "video mottham ayyindha", "en");
  check("S15 variant status Telugu", /tayaru avuthondi/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("S15 no topic re-ask", !/Topic cheppu|Tell me a topic/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// S16 — correction with NO running job: noted as standing instruction, no topic ask
{
  const w = makeWorld();
  const r = await post(w, "/api/chat", "voice over Telugu lo cheyu");
  check("S16 standing note", /Note chesa/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  const led = JSON.parse((await w.kv.get(`instr:${USER}`)) || "[]");
  check("S16 ledgered", led.some(e => /Telugu/.test(e.t || "")), JSON.stringify(led).slice(0, 200));
}

console.log(`chatscreentest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
