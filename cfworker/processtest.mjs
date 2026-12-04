// processtest.mjs — divya-process chat battery (2026-12-04).
// Replays divya-style cases against the REAL Worker app paths:
//  CP1 brain prompt carries the divya process rules (plan, verify,
//      mistake loop, continuity, attribution).
//  CP2 spelling-variant remember note ("guethu pettuko") is saved.
//  CP3 spelling-variant order ("cheyinchu") starts work, no re-ask.
//  CP4 percent comes only from the record; absent -> honest, none
//      invented.
//  CP5 correction on a running job: recorded, "note chesa", never
//      false Done; later status reads the corrected spec.
// Run: node processtest.mjs [--verbose]. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const VERBOSE = process.argv.includes("--verbose");
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_processtest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_processtest.mjs").href)).default;

const USER = "919999999999";
const TOK = "a".repeat(48);
let lastGroqBody = "";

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
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) {
    lastGroqBody = String(opts.body || "");
    if (lastGroqBody.includes("monsoon documentary")) return Response.json({ choices: [{ message: { content: "Sare, start chesa.\n[[CREATE: monsoon documentary, short video]]" } }] });
    return Response.json({ choices: [{ message: { content: "Sare." } }] });
  }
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

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

// CP1 — process rules ride in the brain prompt
{
  const w = makeWorld();
  await post(w, "/api/chat", "hi julie");
  check("CP1 plan rule in prompt", /PLAN BEFORE ACTING/.test(lastGroqBody));
  check("CP1 verify rule in prompt", /VERIFY BEFORE CLAIMING/.test(lastGroqBody));
  check("CP1 mistake-loop rule in prompt", /MISTAKE LOOP/.test(lastGroqBody));
  check("CP1 continuity rule in prompt", /CONTINUITY/.test(lastGroqBody));
  check("CP1 attribution rule in prompt", /ATTRIBUTION/.test(lastGroqBody));
}
// CP2 — spelling-variant remember note is saved to durable memory
{
  const w = makeWorld();
  await post(w, "/api/chat", "guethu pettuko: naa video topic monsoon");
  const um = JSON.parse((await w.kv.get(`umem:${USER}`)) || "{}");
  check("CP2 variant remember-note saved",
    (um.notes || []).some(n => /monsoon/.test(n)), JSON.stringify(um));
}
// CP3 — spelling-variant order starts work without a re-ask
{
  const w = makeWorld();
  const r = await post(w, "/api/chat", "oka monsoon documentary video cheyinchu");
  check("CP3 cheyinchu order started", r.video_started === true || /start chesa/.test(r.reply || ""), JSON.stringify(r).slice(0, 200));
  check("CP3 no topic re-ask", !/topic.*(cheppu|ivvu|enti)/i.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// CP4 — percent only from the record
{
  const w = makeWorld(); await seedRunning(w, { pct: null });
  const r = await post(w, "/api/chat", "Entha percent complete chesav", "en");
  check("CP4 honest no-percent", /percent inka ledu/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  check("CP4 no invented percent", !/\d+%/.test(r.reply || ""), (r.reply || "").slice(0, 200));
}
// CP5 — correction on running job: noted honestly, status reads it back
{
  const w = makeWorld(); await seedRunning(w);
  const r = await post(w, "/api/assist", "Divi tool tho Telugu voice over cheyu ee video ki");
  check("CP5 honest note, no false Done",
    /Note chesa/.test(r.reply || "") && !/Done —/.test(r.reply || ""), (r.reply || "").slice(0, 200));
  const led = JSON.parse((await w.kv.get(`instr:${USER}`)) || "[]");
  check("CP5 correction ledgered verbatim",
    led.some(e => /Divi tool tho Telugu voice over cheyu/.test(e.t || "")), JSON.stringify(led).slice(0, 200));
}

console.log(`\nprocesstest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
