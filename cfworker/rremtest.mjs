// Recurring reminder presets battery (2026-12-05): water / lunch /
// bills presets set + stopped by chat, fired by the existing */15 cron
// sweep with a Julie mascot line in the user's language. Drives the
// REAL Worker webhook + app chat + scheduled handlers with a stubbed
// brain/fetch and a mocked clock (IST = Asia/Kolkata).
// Run: node rremtest.mjs [--verbose]. Exit 0 = all expectations met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const VERBOSE = process.argv.includes("--verbose");
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_rremtest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_rremtest.mjs").href)).default;

const USER = "919999999999";
const ist = (y, mo, d, h, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) - 330 * 60000;
let fakeNow = ist(2026, 12, 6, 10, 5);
Date.now = () => fakeNow;

class KVStub {
  constructor() { this.m = new Map(); this.listCalls = 0; }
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
  async list({ prefix = "" } = {}) { this.listCalls++; this.listByPrefix = this.listByPrefix || {}; this.listByPrefix[prefix] = (this.listByPrefix[prefix] || 0) + 1; return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}

let outbox = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) {
    let body = {}; try { body = JSON.parse(opts.body || "{}"); } catch {}
    if (body.type === "text" && body.text && body.text.body) outbox.push({ to: body.to, text: body.text.body });
    return Response.json({ messages: [{ id: "wamid.test" }] });
  }
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  return new Response("stub-404", { status: 404 });
};

let seq = 0;
function makeWorld() {
  const kv = new KVStub();
  const env = {
    KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    GH_TOKEN: "ght-test", RUNNER_KEY: "rk-test", JWT_SECRET: "jwt-test", WA_APP_SECRET: "",
    APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", CALL_URL: "https://call.test",
  };
  outbox = [];
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
function mkCtx() { const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises; return ctx; }
async function send(world, text) {
  const before = outbox.length;
  const ctx = mkCtx();
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from: USER, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  const req = new Request("https://worker.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return outbox.slice(before).filter(o => o.to === USER).map(o => o.text);
}
async function appChat(world, text, lang = "te") {
  const ctx = mkCtx();
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(48) }, body: JSON.stringify({ text, lang }) });
  await world.kv.put("sess:" + "a".repeat(48), USER);
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}
async function sweep(world, atMs) {
  const before = outbox.length;
  const ctx = mkCtx();
  await worker.scheduled({ scheduledTime: atMs }, world.env, ctx);
  await drain(ctx);
  return outbox.slice(before).filter(o => o.to === USER).map(o => o.text);
}
async function rec(world) { const r = await world.kv.get(`rrem:${USER}`); return r ? JSON.parse(r) : null; }

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

// S1 — water set (Romanized Telugu) -> sweep fire -> no duplicate -> stop
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  const r = await send(w, "water reminder pettu");
  check("S1 set reply", r.length === 1 && /Water reminder pettanu/.test(r[0]) && /prathi 60 nimishalaki/.test(r[0]), (r[0] || "").slice(0, 200));
  const rec1 = await rec(w);
  check("S1 stored", !!rec1 && rec1.presets.water.everyMin === 60 && rec1.presets.water.nextAt === ist(2026, 12, 6, 11, 0), JSON.stringify(rec1));
  check("S1 marker on", (await w.kv.get("rrem:any")) === "1");
  const d1 = await sweep(w, ist(2026, 12, 6, 11, 0));
  check("S1 fire once", d1.length === 1 && /neellu taagu/.test(d1[0]) && /🐧/.test(d1[0]), JSON.stringify(d1));
  const rec2 = await rec(w);
  check("S1 advanced", rec2.presets.water.nextAt === ist(2026, 12, 6, 12, 0) && rec2.presets.water.lastSlot === ist(2026, 12, 6, 11, 0), JSON.stringify(rec2.presets.water));
  const d2 = await sweep(w, ist(2026, 12, 6, 11, 0));
  const d3 = await sweep(w, ist(2026, 12, 6, 11, 10));
  check("S1 no duplicate", d2.length === 0 && d3.length === 0, JSON.stringify([d2, d3]));
  const h = JSON.parse((await w.kv.get(`h:${USER}`)) || "[]");
  check("S1 history once", h.filter(m => /neellu taagu/.test(String(m.content || ""))).length === 1, JSON.stringify(h.slice(-3)));
  const r2 = await send(w, "water reminder aapu");
  check("S1 stop reply", /Water reminder aapesanu/.test(r2[0] || ""), (r2[0] || "").slice(0, 160));
  check("S1 record gone", (await rec(w)) === null);
  const d4 = await sweep(w, ist(2026, 12, 6, 12, 0));
  check("S1 no fire after stop", d4.length === 0, JSON.stringify(d4));
  const r3 = await send(w, "water reminder aapu");
  check("S1 stop-again honest", /already off/.test(r3[0] || ""), (r3[0] || "").slice(0, 160));
}

// S2 — lunch daily 1 PM (Romanized Telugu) + next-day rollover
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  const r = await send(w, "lunch ki daily 1 ki remind cheyu");
  check("S2 set reply", /Lunch reminder pettanu/.test(r[0] || "") && /1:00 PM/.test(r[0] || ""), (r[0] || "").slice(0, 200));
  const rec1 = await rec(w);
  check("S2 next today 13:00", rec1.presets.lunch.nextAt === ist(2026, 12, 6, 13, 0), JSON.stringify(rec1.presets.lunch));
  const d1 = await sweep(w, ist(2026, 12, 6, 13, 0));
  check("S2 fire", d1.length === 1 && /lunch time ayyindi/.test(d1[0]), JSON.stringify(d1));
  check("S2 next tomorrow", (await rec(w)).presets.lunch.nextAt === ist(2026, 12, 7, 13, 0));
  fakeNow = ist(2026, 12, 6, 14, 0);
  const w2 = makeWorld();
  await send(w2, "lunch ki daily 1 ki remind cheyu");
  check("S2 set after 1pm -> tomorrow", (await rec(w2)).presets.lunch.nextAt === ist(2026, 12, 7, 13, 0), JSON.stringify(await rec(w2)));
}

// S3 — bills monthly day + month rollover + short-month clamp
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  const r = await send(w, "bills ki month 5th remind cheyu");
  check("S3 set reply", /Bills reminder pettanu/.test(r[0] || ""), (r[0] || "").slice(0, 200));
  check("S3 next Jan 5 09:00", (await rec(w)).presets.bills.nextAt === ist(2027, 1, 5, 9, 0), JSON.stringify(await rec(w)));
  const d1 = await sweep(w, ist(2027, 1, 5, 9, 0));
  check("S3 fire", d1.length === 1 && /bills day/.test(d1[0]), JSON.stringify(d1));
  check("S3 next Feb 5", (await rec(w)).presets.bills.nextAt === ist(2027, 2, 5, 9, 0));
  fakeNow = ist(2027, 1, 30, 10, 0);
  const w2 = makeWorld();
  await send(w2, "bills reminder month 31st pettu");
  check("S3 day31 Jan 31", (await rec(w2)).presets.bills.nextAt === ist(2027, 1, 31, 9, 0), JSON.stringify(await rec(w2)));
  await sweep(w2, ist(2027, 1, 31, 9, 0));
  check("S3 clamp Feb 28", (await rec(w2)).presets.bills.nextAt === ist(2027, 2, 28, 9, 0), JSON.stringify((await rec(w2)).presets.bills));
}

// S4 — English set + English delivery; app-chat path
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  const r = await send(w, "Please remind me to drink water every 30 minutes");
  check("S4 en set reply", /Water reminder is on/.test(r[0] || "") && /every 30 minutes/.test(r[0] || ""), (r[0] || "").slice(0, 200));
  const rec1 = await rec(w);
  check("S4 everyMin 30 next 10:30", rec1.presets.water.everyMin === 30 && rec1.presets.water.nextAt === ist(2026, 12, 6, 10, 30), JSON.stringify(rec1.presets.water));
  const d1 = await sweep(w, ist(2026, 12, 6, 10, 30));
  check("S4 en delivery", d1.length === 1 && /drink a glass of water/.test(d1[0]), JSON.stringify(d1));
  const res = await appChat(w, "set a lunch reminder daily at 1pm", "en");
  check("S4 app set reply", /Lunch reminder is on/.test(res.reply || ""), (res.reply || "").slice(0, 200));
  check("S4 app stored", (await rec(w)).presets.lunch.nextAt === ist(2026, 12, 6, 13, 0), JSON.stringify(await rec(w)));
}

// S5 — one-shot reminder stays one-shot (no preset stored)
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  const r = await send(w, "remind me in 10 minutes to drink water");
  check("S5 one-shot reply", r.length >= 1 && !/Water reminder pettanu|Water reminder is on/.test(r[0] || ""), (r[0] || "").slice(0, 200));
  check("S5 no preset", (await rec(w)) === null);
}

// S6 — waking-hours edges + custom window
{
  fakeNow = ist(2026, 12, 6, 21, 30);
  const w = makeWorld();
  await send(w, "water reminder pettu");
  check("S6 after hours -> tomorrow 07:00", (await rec(w)).presets.water.nextAt === ist(2026, 12, 7, 7, 0), JSON.stringify(await rec(w)));
  fakeNow = ist(2026, 12, 6, 6, 0);
  const w2 = makeWorld();
  await send(w2, "water reminder pettu");
  check("S6 before hours -> today 07:00", (await rec(w2)).presets.water.nextAt === ist(2026, 12, 6, 7, 0));
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w3 = makeWorld();
  await send(w3, "water reminder pettu from 8am to 9pm every 2 hours");
  const p3 = (await rec(w3)).presets.water;
  check("S6 custom window", p3.everyMin === 120 && p3.startMin === 480 && p3.endMin === 1260 && p3.nextAt === ist(2026, 12, 6, 12, 0), JSON.stringify(p3));
}

// S7 — stale slot skipped silently, next slot still fires
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  await send(w, "water reminder pettu");
  const d1 = await sweep(w, ist(2026, 12, 6, 13, 5));
  check("S7 stale no fire", d1.length === 0, JSON.stringify(d1));
  check("S7 advanced to 14:00", (await rec(w)).presets.water.nextAt === ist(2026, 12, 6, 14, 0), JSON.stringify((await rec(w)).presets.water));
  const d2 = await sweep(w, ist(2026, 12, 6, 14, 0));
  check("S7 next slot fires", d2.length === 1 && /neellu taagu/.test(d2[0]), JSON.stringify(d2));
}

// S8 — quota: idle sweep sets marker 0 and stops listing
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  await sweep(w, ist(2026, 12, 6, 10, 15));
  check("S8 marker 0 after idle scan", (await w.kv.get("rrem:any")) === "0");
  const before = (w.kv.listByPrefix || {})["rrem:"] || 0;
  await sweep(w, ist(2026, 12, 6, 10, 30));
  const after = (w.kv.listByPrefix || {})["rrem:"] || 0;
  check("S8 no rrem list when idle", after === before, `before=${before} after=${after}`);
}

// S9 — list + stop all
{
  fakeNow = ist(2026, 12, 6, 10, 5);
  const w = makeWorld();
  await send(w, "water reminder pettu");
  await send(w, "lunch ki daily 1 ki remind cheyu");
  const r = await send(w, "naa reminders chupinchu");
  check("S9 list", /Water:/.test(r[0] || "") && /Lunch:/.test(r[0] || ""), (r[0] || "").slice(0, 240));
  const res = await appChat(w, "stop lunch reminder", "en");
  check("S9 app stop lunch", /Lunch reminder is off/.test(res.reply || ""), (res.reply || "").slice(0, 160));
  const mid = await rec(w);
  check("S9 water survives app stop", !!mid && !!mid.presets.water && !mid.presets.lunch, JSON.stringify(mid));
  const r2 = await send(w, "reminders aapu");
  check("S9 stop all reply", /aapesanu/.test(r2[0] || ""), (r2[0] || "").slice(0, 160));
  check("S9 record gone", (await rec(w)) === null);
}

console.log(`rremtest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
