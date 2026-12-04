// v125 LEAN battery: reasoning-leak hard gate + token-lean replies +
// 10-model auto-shift verification. Drives the REAL Worker handlers
// with a stubbed brain/fetch, replaying the 2026-12-04 leak case.
// Run: node leantest.mjs [--verbose]. Exit 0 = all expectations met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const VERBOSE = process.argv.includes("--verbose");
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_leantest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_leantest.mjs").href)).default;

const USER = "919999999999";
const CHAT_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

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

let outbox = [], brainImpl = async () => "Sare.", lastBrainMsgs = null, lastGroqBody = null, groqCalls = 0;
let firstBrainMsgs = null, firstGroqBody = null;
let groqMode = "ok"; // ok | shift | down
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) {
    let body = {}; try { body = JSON.parse(opts.body || "{}"); } catch {}
    if (body.type === "text" && body.text && body.text.body) outbox.push({ to: body.to, text: body.text.body });
    return Response.json({ messages: [{ id: "wamid.test" }] });
  }
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: CHAT_MODELS.map(id => ({ id, active: true })) });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) {
    groqCalls++;
    let body = {}; try { body = JSON.parse(opts.body || "{}"); } catch {}
    lastGroqBody = body; lastBrainMsgs = body.messages || [];
    if (!firstGroqBody) { firstGroqBody = body; firstBrainMsgs = body.messages || []; }
    if (groqMode === "down") return Response.json({ error: "rate" }, { status: 429 });
    if (groqMode === "shift" && body.model === "openai/gpt-oss-120b") return Response.json({ error: "rate" }, { status: 429 });
    if (groqMode === "shift") return Response.json({ choices: [{ message: { content: "Model shift ayyindhi, reply vachindhi." } }] });
    const content = await brainImpl(lastBrainMsgs);
    return Response.json({ choices: [{ message: { content } }] });
  }
  if (u.includes("openrouter.ai") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b:free" }, { id: "deepseek/deepseek-chat-v3.1:free" }] });
  if (u.includes("openrouter.ai") && u.includes("/chat/completions")) return Response.json({ choices: [{ message: { content: "OpenRouter nunchi reply vachindhi." } }] });
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ error: "stub-down" }, { status: 500 });
  return new Response("stub-404", { status: 404 });
};

let seq = 0;
function makeWorld(extraEnv = {}) {
  const kv = new KVStub();
  const env = {
    KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    GH_TOKEN: "ght-test", RUNNER_KEY: "rk-test", JWT_SECRET: "jwt-test", WA_APP_SECRET: "",
    APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", ...extraEnv,
  };
  outbox = []; groqCalls = 0; groqMode = "ok"; lastBrainMsgs = null; lastGroqBody = null; firstBrainMsgs = null; firstGroqBody = null;
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function send(world, text) {
  const before = outbox.length;
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from: USER, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  const req = new Request("https://worker.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return outbox.slice(before).filter(o => o.to === USER).map(o => o.text);
}
async function appChat(world, text) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(48) }, body: JSON.stringify({ text, lang: "te" }) });
  await world.kv.put("sess:" + "a".repeat(48), USER);
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}

const LEAK = `*   User says: "Hi"
    *   Context: Previous conversation was about a video being rendered ("Indian political scams"). The user was asking about the quality and progress.
    *   Goal: Respond naturally as "Julie" (close friend, Tenglish, 1-3 lines, max 1 emoji).

    *   The user is saying "Hi" again, perhaps checking if I'm still here or waiting for the video.
    *   I should acknowledge the "Hi" and perhaps give a quick update if applicable, or just a friendly greeting.

    *   "Hi! Em chesthunnav? Video inka process lo undi, koncham wait chey."
    *   "Hi! Inka wait chesthunnav aa video kosam? Inka rendering jaruguthundhi."

    *   "Hi! Inka video kosam wait chesthunnav aa? Inka process lo undi, ready avvagane pampistha! 😊"

    *   Tenglish? Yes.
    *   1-3 lines? Yes.
    *   Max 1 emoji? Yes.
    *   Plain text? Yes.
    *   No Markdown? Yes.

    "Hi! Inka video kosam wait chesthunnav aa? Inka process lo undi, ready avvagane pampistha! 😊"Hi! Inka video kosam wait chesthunnav aa? Inka process lo undi, ready avvagane pampistha! 😊`;
const CLEAN = "Hi! Inka video kosam wait chesthunnav aa? Inka process lo undi, ready avvagane pampistha! 😊";

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

// L1 — APP: the exact 2026-12-04 leak case -> only the clean final line
{
  const w = makeWorld(); brainImpl = async () => LEAK;
  const res = await appChat(w, "Space gurinchi cheppu");
  check("L1 leak stripped to clean line", (res.reply || "") === CLEAN, JSON.stringify((res.reply || "").slice(0, 200)));
  check("L1 no scaffolding words", !/User says|Goal:|Tenglish\?|Context:/.test(res.reply || ""));
}
// L2 — WA: same leak on WhatsApp -> clean
{
  const w = makeWorld(); brainImpl = async () => LEAK;
  const r = await send(w, "Space gurinchi cheppu");
  check("L2 WA leak stripped", r.length === 1 && r[0] === CLEAN, JSON.stringify(r).slice(0, 200));
}
// L3 — numbered analysis (old R44 shape) still stripped
{
  const w = makeWorld(); brainImpl = async () => "1. Analyze the user's request about planets.\n2. Determine the answer.\nThe user wants a short fact.\nJupiter is the largest planet.";
  const res = await appChat(w, "Pedda planet edi?");
  check("L3 numbered analysis stripped", (res.reply || "") === "Jupiter is the largest planet.", JSON.stringify((res.reply || "").slice(0, 160)));
}
// L4 — legit numbered list passes through (no scaffold markers)
{
  const w = makeWorld(); brainImpl = async () => "Planets order:\n1. Mercury\n2. Venus\n3. Earth";
  const res = await appChat(w, "Planets order cheppu");
  check("L4 legit list untouched", /Mercury/.test(res.reply || "") && /Earth/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}
// L5 — think tags stripped
{
  const w = makeWorld(); brainImpl = async () => "<think>internal plan here</think>Earth is round.";
  const res = await appChat(w, "Earth shape enti?");
  check("L5 think stripped", (res.reply || "") === "Earth is round.", JSON.stringify((res.reply || "").slice(0, 120)));
}
// L6 — APP greeting: deterministic, brain never called
{
  const w = makeWorld(); brainImpl = async () => LEAK;
  const res = await appChat(w, "Hi");
  check("L6 greeting deterministic", /Hi!/.test(res.reply || "") && !/User says/.test(res.reply || ""), (res.reply || "").slice(0, 120));
  check("L6 no model call for greeting", groqCalls === 0, "groqCalls=" + groqCalls);
}
// L7 — APP quick math: deterministic, brain never called
{
  const w = makeWorld(); brainImpl = async () => LEAK;
  const res = await appChat(w, "2+2 entha?");
  check("L7 math deterministic", /2 \+ 2 = 4/.test(res.reply || ""), (res.reply || "").slice(0, 120));
  check("L7 no model call for math", groqCalls === 0, "groqCalls=" + groqCalls);
}
// L8 — token-lean payload: 200-turn history -> windowed payload, ledger kept, max_tokens capped
{
  const w = makeWorld(); brainImpl = async () => "Sare, artham ayindhi.";
  const h = [];
  for (let i = 0; i < 100; i++) { h.push({ role: "user", content: `message ${i} gurinchi konchem pedda vishayam cheppu please inka details kavali` }); h.push({ role: "assistant", content: `reply ${i} — vishayam gurinchi chinna answer ichanu, inka emaina kavala` }); }
  await w.kv.put(`h:${USER}`, JSON.stringify(h));
  await w.kv.put(`instr:${USER}`, JSON.stringify([{ t: "voice over telugu lo undali, words english lo chupinchu", spec: { voiceLang: "Telugu" } }]));
  const res = await appChat(w, "Space gurinchi cheppu");
  const histTurns = (firstBrainMsgs || []).filter(m => m.role === "user" || m.role === "assistant").length;
  const payloadChars = JSON.stringify(firstBrainMsgs || []).length;
  const oldChars = JSON.stringify(h).length + 12000; // old: full 200 turns + full appSys (~12k chars)
  check("L8 history windowed <=25 turns", histTurns <= 25, "turns=" + histTurns);
  check("L8 ledger correction preserved", (firstBrainMsgs || []).some(m => /STANDING INSTRUCTIONS/.test(String(m.content || "")) && /voiceLang=Telugu/.test(String(m.content || ""))));
  check("L8 max_tokens capped 240", firstGroqBody && firstGroqBody.max_tokens === 240, JSON.stringify(firstGroqBody && firstGroqBody.max_tokens));
  check("L8 payload leaner than old", payloadChars < oldChars * 0.6, `new=${payloadChars} old~${oldChars}`);
  console.log(`L8 tokens approx: new payload ~${Math.round(payloadChars / 4)} tokens vs old ~${Math.round(oldChars / 4)} tokens`);
  check("L8 reply delivered", /artham ayindhi/.test(res.reply || ""));
}
// L9 — auto-shift within Groq: model 1 limited (429) -> model 2 answers
{
  const w = makeWorld(); groqMode = "shift";
  const res = await appChat(w, "Space gurinchi cheppu");
  check("L9 model shift delivers reply", /Model shift ayyindhi/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}
// L10 — auto-shift across providers: Groq fully limited -> OpenRouter answers
{
  const w = makeWorld({ OPENROUTER_KEY: "ork-test" }); groqMode = "down";
  const res = await appChat(w, "Space gurinchi cheppu");
  check("L10 provider shift delivers reply", /OpenRouter nunchi reply/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}

console.log(`\nleantest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
