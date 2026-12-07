// v183 TAB-SCOPE battery: a video job belongs to the chat tab that
// started it. Ajju 2026-12-07: yesterday (Dec 6) he asked in one tab
// for a 16th-century ocean boat video; it showed loading, never
// delivered, server limit hit. Today a NEW tab with just "hi" replied
// "Your video job is on record — 16th century ocean cruise ship..."
// A new tab must start fresh — "hi" gets a plain greeting, nothing
// about old jobs. The Dec 6 case had already been reported once and
// claimed fixed; this battery proves it against the real Worker path.
// Run: node tabscopetest.mjs [--verbose]. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const VERBOSE = process.argv.includes("--verbose");
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_tabscopetest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_tabscopetest.mjs").href)).default;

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
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};

function makeWorld(user) {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: user, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "" };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function post(w, user, idx, path, body) {
  const tok = "a".repeat(47) + String(idx);
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await w.kv.put("sess:" + tok, user);
  const req = new Request("https://worker.test" + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + tok }, body: JSON.stringify({ lang: "te", ...body }) });
  const res = await worker.fetch(req, w.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}

const JOB16_AT = Date.now() - 26 * 3600 * 1000; // Dec 6, ~26h ago
const TOPIC16 = "16th century ocean cruise ship";

// Dec 6 live state, as Ajju's screenshot proves it: the appjob pointer
// survived, but NO History entry and NO job record ever landed (server
// limit hit mid-start). Busy flag long expired.
async function seedOrphan16(w, user) {
  await w.kv.put(`appjob:${user}`, JSON.stringify({ at: JOB16_AT, brief: TOPIC16 + ", long video", job: "job16c", num: 1 }));
}
// A fresh running job created in tab t-a (pointer + appjob.tab recorded).
async function seedRunning(w, user) {
  const at = Date.now() - 5 * 60000;
  await w.kv.put(`busy:${user}`, "1");
  await w.kv.put(`histcount:${user}`, "1");
  await w.kv.put(`hist:${user}:1`, JSON.stringify({ n: 1, state: "editing", topic: "Indian political scams documentary", job: "jobrun1", at, note: "voice rendering", has_result: false, pct: 40, notes: "Indian political scams documentary, English voice-over, male voice" }));
  await w.kv.put(`appjob:${user}`, JSON.stringify({ at, brief: "Indian political scams documentary, English voice-over, male voice, long video 1", job: "jobrun1", num: 1, tab: "t-a" }));
  await w.kv.put(`tabjob:${user}:t-a`, JSON.stringify({ job: "jobrun1", num: 1, at }));
  await w.kv.put("job:jobrun1", JSON.stringify({ mode: "create", to: user }));
  return at;
}
// A job that already failed on record (for the "finish cheyu" cases).
async function seedFailed(w, user) {
  await w.kv.put(`histcount:${user}`, "1");
  await w.kv.put(`hist:${user}:1`, JSON.stringify({ n: 1, state: "failed", topic: TOPIC16, job: "job16c", at: JOB16_AT, failedAt: JOB16_AT + 3600000, has_result: false, note: "Video machine start ayyi madhyalo aagipoyindhi — response raledhu. Malli order cheyyi." }));
  await w.kv.put(`appjob:${user}`, JSON.stringify({ at: JOB16_AT, brief: TOPIC16 + ", long video", job: "job16c", num: 1 }));
}

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}
const userFor = (i) => "91999999990" + i;
const PLAIN_GREET = /Hi! (Nenu ikkade unnanu|I'm here)/;
const LEAK = /16th century|on record|record lo|tayaru avuthondi|being made/;

// T1 — Dec 6 exact case, NEW tab: "hi" must be a plain greeting.
{
  const user = userFor(1), w = makeWorld(user); await seedOrphan16(w, user);
  const r = await post(w, user, 1, "/api/assist", { text: "hi", tabId: "t-new", tabTs: Date.now() });
  check("T1 new-tab hi is plain greeting", PLAIN_GREET.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T1 new-tab hi leaks nothing", !LEAK.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// T2 — Dec 6 exact case, ORIGINAL tab: "hi" must say it failed, honestly.
{
  const user = userFor(2), w = makeWorld(user); await seedOrphan16(w, user);
  const r = await post(w, user, 2, "/api/assist", { text: "hi", tabId: "t-old", tabTs: JOB16_AT - 60000 });
  check("T2 old-tab hi says it failed", /finish avvaledhu|didn't finish/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T2 old-tab hi names the topic", /16th century/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T2 old-tab hi offers restart", /finish cheyu/i.test(r.reply || ""), (r.reply || "").slice(0, 200));
  const aj = await w.kv.get(`appjob:${user}`);
  check("T2 orphan pointer cleared", aj == null, String(aj || "").slice(0, 120));
}
// T3 — fresh running job, OTHER tab says hi: plain greeting.
{
  const user = userFor(3), w = makeWorld(user); await seedRunning(w, user);
  const r = await post(w, user, 3, "/api/assist", { text: "hi", tabId: "t-b", tabTs: Date.now() });
  check("T3 other-tab hi is plain greeting", PLAIN_GREET.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T3 other-tab hi leaks nothing", !/scams|tayaru avuthondi|being made|on record/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// T4 — fresh running job, OWNING tab says hi: status line, as before.
{
  const user = userFor(4), w = makeWorld(user); await seedRunning(w, user);
  const r = await post(w, user, 4, "/api/assist", { text: "hi", tabId: "t-a", tabTs: Date.now() - 10 * 60000 });
  check("T4 owner-tab hi still shows status", /tayaru avuthondi|being made/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T4 owner-tab hi names the topic", /scams/i.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// T5 — status question from the OTHER tab: scoped no-video line.
{
  const user = userFor(5), w = makeWorld(user); await seedRunning(w, user);
  const r = await post(w, user, 5, "/api/assist", { text: "video ayindha?", tabId: "t-b", tabTs: Date.now() });
  check("T5 other-tab status is scoped", /No video is running in this chat|ee chat lo em video run avvatledhu/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T5 other-tab status leaks nothing", !/scams|tayaru avuthondi|being made|on record/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// T6 — status question from the OWNING tab: status line, as before.
{
  const user = userFor(6), w = makeWorld(user); await seedRunning(w, user);
  const r = await post(w, user, 6, "/api/assist", { text: "video ayindha?", tabId: "t-a", tabTs: Date.now() - 10 * 60000 });
  check("T6 owner-tab status kept", /tayaru avuthondi|being made/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// T7 — no tab id (WhatsApp/voice, one conversation): legacy behavior kept.
{
  const user = userFor(7), w = makeWorld(user); await seedRunning(w, user);
  const r = await post(w, user, 7, "/api/assist", { text: "hi" });
  check("T7 no-tab hi still shows status", /tayaru avuthondi|being made/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// T8 — "finish cheyu" from the OTHER tab must NOT restart the old job.
{
  const user = userFor(8), w = makeWorld(user); await seedFailed(w, user);
  const r = await post(w, user, 8, "/api/assist", { text: "finish cheyu", tabId: "t-b", tabTs: Date.now() });
  check("T8 other-tab finish does not restart", !/malli start chesa|restarted|I remember your topic|Nee topic gurthu/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T8 other-tab finish starts nothing", !r.video_started, JSON.stringify(r).slice(0, 200));
  const aj = JSON.parse((await w.kv.get(`appjob:${user}`)) || "null");
  check("T8 old job pointer untouched", aj && aj.job === "job16c", JSON.stringify(aj || "").slice(0, 120));
}
// T9 — "finish cheyu" from the OWNING tab still restarts, as before.
{
  const user = userFor(9), w = makeWorld(user); await seedFailed(w, user);
  const r = await post(w, user, 9, "/api/assist", { text: "finish cheyu", tabId: "t-a", tabTs: JOB16_AT - 60000 });
  check("T9 owner-tab finish restarts", /malli start chesa|restarted/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("T9 owner-tab finish started", !!r.video_started, JSON.stringify(r).slice(0, 200));
}
// T10 — orphan job, OWNING tab: "hi" says it failed, then "finish cheyu"
// in the SAME tab must still restart the same topic — the greeting's
// restart offer must work even after the orphan pointer is cleared.
{
  const user = userFor(10), w = makeWorld(user); await seedOrphan16(w, user);
  // NOTE: post() builds a 48-char session token from a 1-digit idx —
  // idx 10 would make 49 chars and fail login. Two posts, idx 1 then 2.
  const r1 = await post(w, user, 1, "/api/assist", { text: "hi", tabId: "t-old", tabTs: JOB16_AT - 60000 });
  check("T10 orphan hi says it failed", /finish avvaledhu|didn't finish/.test(r1.reply || ""), (r1.reply || "").slice(0, 200));
  const r2 = await post(w, user, 2, "/api/assist", { text: "finish cheyu", tabId: "t-old", tabTs: JOB16_AT - 60000 });
  check("T10 orphan finish restarts same topic", /16th century/.test(r2.reply || ""), (r2.reply || "").slice(0, 200));
  check("T10 orphan finish started", !!r2.video_started, JSON.stringify(r2).slice(0, 200));
}

console.log(`tabscopetest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
