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
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};

function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "" };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function post(world, path, text) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await world.kv.put("sess:" + TOK, USER);
  const req = new Request("https://worker.test" + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + TOK }, body: JSON.stringify({ text, lang: "te" }) });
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

console.log(`chatscreentest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
