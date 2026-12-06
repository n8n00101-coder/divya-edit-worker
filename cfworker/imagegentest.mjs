// v121 AI IMAGE GENERATION battery (Ajju 2026-12-02: "Julie ai
// images cheyagluguthundha ledha cheyaki chesela cheyu"): drives
// the REAL Worker /api/chat (app) and /webhook (WhatsApp) handlers
// with a stubbed Workers AI image model. Proves: image orders in
// English + Romanized Telugu return a real image payload; a bare
// "oka image cheyu" asks for the subject; a failed generation is
// one honest line with NO image claimed; video orders and
// questions ABOUT an image are never hijacked into generation.
// Run: node imagegentest.mjs [--verbose]. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const VERBOSE = process.argv.includes("--verbose");
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_imagegen.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_imagegen.mjs").href)).default;

const USER = "919999999999";
const CHAT_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
// a byte-valid-enough JPEG payload (>1000 b64 chars, FF D8 magic)
const JPEG_B64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7), Buffer.from([0xff, 0xd9])]).toString("base64");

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

let outbox = [], brainImpl = async () => "Sare.", aiMode = "ok", aiCalls = [], visionCalls = 0, visionMissingFirst = "";
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) {
    if (u.includes("/media")) return Response.json({ id: "media_test_1" });
    let body = {}; try { body = JSON.parse(opts.body || "{}"); } catch {}
    if (body.type === "text" && body.text && body.text.body) outbox.push({ to: body.to, text: body.text.body });
    if (body.type === "image") outbox.push({ to: body.to, image: true, caption: (body.image && body.image.caption) || "" });
    return Response.json({ messages: [{ id: "wamid.test" }] });
  }
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: CHAT_MODELS.map(id => ({ id, active: true })) });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) {
    let msgs = []; try { msgs = JSON.parse(opts.body || "{}").messages || []; } catch {}
    const content = await brainImpl(msgs);
    return Response.json({ choices: [{ message: { content } }] });
  }
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("openrouter.ai") || u.includes("generativelanguage.googleapis.com")) return Response.json({ error: "stub-down" }, { status: 500 });
  return new Response("stub-404", { status: 404 });
};

let seq = 0;
function makeWorld() {
  const kv = new KVStub();
  const env = {
    KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    GH_TOKEN: "gh-test", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "",
    AI: { async run(model, input) { aiCalls.push({ model, prompt: input && input.prompt }); if (aiMode === "fail") throw new Error("ai down"); if (/vision/.test(model)) { visionCalls++; const els = String((input && input.prompt) || "").split("Elements:")[1] || ""; const keys = els.split(",").map(s => s.trim().replace(/\.$/, "")).filter(Boolean); return { response: keys.map(k => `${k}: ${visionMissingFirst === k && visionCalls === 1 ? "NO" : "YES"}`).join("\n") }; } if (aiMode === "empty") return {}; if (aiMode === "emptyOnce" && aiCalls.filter(c => /flux/.test(c.model)).length === 1) return {}; return { image: JPEG_B64 }; } },
  };
  outbox = []; aiCalls = [];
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
  return outbox.slice(before).filter(o => o.to === USER);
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

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

// I1 — APP: Romanized Telugu image order returns a real image
{
  aiMode = "ok"; const w = makeWorld();
  const res = await appChat(w, "oka sunset image cheyu");
  check("I1 image returned", typeof res.image === "string" && res.image.startsWith("data:image/jpeg;base64,") && res.image.length > 1000, JSON.stringify(res).slice(0, 200));
  check("I1 ready line", /image ready/.test(res.reply || ""), (res.reply || "").slice(0, 120));
  check("I1 flux model + prompt", aiCalls.filter(c => /flux-1-schnell/.test(c.model)).length === 1 && /sunset/.test(aiCalls[0].prompt || ""), JSON.stringify(aiCalls));
}
// I2 — APP: English draw order
{
  aiMode = "ok"; const w = makeWorld();
  const res = await appChat(w, "draw a cat");
  check("I2 draw returns image", typeof res.image === "string" && res.image.length > 1000, JSON.stringify(res).slice(0, 160));
  check("I2 prompt is the subject", aiCalls.length === 1 && /cat/.test(aiCalls[0].prompt || ""), JSON.stringify(aiCalls));
}
// I3 — APP: bare image order asks the subject, generates nothing
{
  aiMode = "ok"; const w = makeWorld();
  const res = await appChat(w, "oka image cheyu");
  check("I3 asks subject", /Subject cheppu/.test(res.reply || "") && !res.image, JSON.stringify(res).slice(0, 160));
  check("I3 no AI call", aiCalls.length === 0, JSON.stringify(aiCalls));
}
// I4 — APP: generation failure is honest, no image claimed
{
  aiMode = "fail"; const w = makeWorld();
  const res = await appChat(w, "oka sunset image cheyu");
  check("I4 honest failure", /cheyalekapoya/.test(res.reply || "") && !res.image && !/ready/.test(res.reply || ""), JSON.stringify(res).slice(0, 200));
}
// I5 — APP: empty model output is also an honest failure
{
  aiMode = "empty"; const w = makeWorld();
  const res = await appChat(w, "mountain photo generate cheyu");
  check("I5 empty output honest", /cheyalekapoya/.test(res.reply || "") && !res.image, JSON.stringify(res).slice(0, 200));
}
// I6 — APP: a video order is never hijacked into image generation
{
  aiMode = "ok"; const w = makeWorld(); brainImpl = async () => "Sare, video start chestha.";
  const res = await appChat(w, "oka video cheyu");
  check("I6 video order no image", !res.image && aiCalls.length === 0, JSON.stringify(res).slice(0, 160) + JSON.stringify(aiCalls));
}
// I7 — APP: a question ABOUT an image generates nothing
{
  aiMode = "ok"; const w = makeWorld(); brainImpl = async () => "Aa image gurinchi cheppalante image pampu.";
  const res = await appChat(w, "ee image lo em undhi");
  check("I7 about-image no generation", !res.image && aiCalls.length === 0, JSON.stringify(res).slice(0, 160) + JSON.stringify(aiCalls));
}
// I8 — WA: image order sends exactly one image message
{
  aiMode = "ok"; const w = makeWorld();
  const r = await send(w, "sunset photo generate cheyu");
  check("I8 one WA image", r.length === 1 && r[0].image === true, JSON.stringify(r).slice(0, 200));
  check("I8 caption honest", /image ready/.test(r[0].caption || ""), JSON.stringify(r).slice(0, 200));
}
// I9 — WA: generation failure is one honest text, no image sent
{
  aiMode = "fail"; const w = makeWorld();
  const r = await send(w, "oka cat image cheyu");
  check("I9 WA honest failure", r.length === 1 && !r[0].image && /cheyalekapoya/.test(r[0].text || ""), JSON.stringify(r).slice(0, 200));
}
// I10 — WA: normal chat still passes through untouched
{
  aiMode = "ok"; const w = makeWorld(); brainImpl = async () => "Naa favourite pista green colour.";
  const r = await send(w, "Julie neeku favourite colour enti?");
  check("I10 WA chat passthrough", r.length === 1 && /pista green/.test(r[0].text || "") && aiCalls.length === 0, JSON.stringify(r).slice(0, 200));
}

// I11 — APP (v190, Ajju screenshot 2026-12-06 12:53 IST): family +
// boat + ocean + 16th century must ALL ride the prompt; a first
// image missing the boat is regenerated, never delivered.
{
  aiMode = "ok"; visionCalls = 0; visionMissingFirst = "boat"; const w = makeWorld();
  const res = await appChat(w, "16 century lo oka family padava lo ocean lo travel chesthunatu ai image create cheyu");
  const flux = aiCalls.filter(c => /flux-1-schnell/.test(c.model));
  check("I11 prompt keeps every element", flux.length >= 1 && /family/.test(flux[0].prompt || "") && /boat/.test(flux[0].prompt || "") && /ocean/.test(flux[0].prompt || "") && /16th century/.test(flux[0].prompt || ""), JSON.stringify(flux.map(c => c.prompt)).slice(0, 300));
  check("I11 missing boat regenerated", flux.length === 2 && /missed boat/.test(flux[1].prompt || "") && typeof res.image === "string" && res.image.length > 1000, JSON.stringify(flux.map(c => c.prompt)).slice(0, 300));
  visionMissingFirst = "";
}

// I12 — APP (v192, Ajju screenshots 2026-12-06 13:15 IST): the
// correction "Ai Image create ani chepa, explain cheyamani
// chepaledhu" after an undelivered image ask produces an IMAGE,
// never a lecture card and never a "[image: ...]" placeholder.
{
  aiMode = "ok"; const w = makeWorld();
  await w.kv.put("h:" + USER, JSON.stringify([
    { role: "user", content: "16 century lo padava lo velthu untaru oka family ai image create cheyu" },
    { role: "assistant", content: "[image: 16th - century padava—pedha ocean lo veltunna oka family]" },
  ]));
  const res = await appChat(w, "Ai Image create ani chepa, explain cheyamani chepaledhu");
  check("I12 correction makes image", typeof res.image === "string" && res.image.length > 1000 && !res.visual, JSON.stringify(res).slice(0, 200));
  check("I12 no placeholder reply", !/\[image:/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}
// I13 — APP (v192): "Image chesava" then "Chupinchu" after an
// undelivered ask deliver the image for the asked subject.
{
  aiMode = "ok"; const w = makeWorld();
  await w.kv.put("h:" + USER, JSON.stringify([
    { role: "user", content: "oka family padava lo ocean lo ai image create cheyu" },
    { role: "assistant", content: "Image ready ga create chesanu, ikkada chupistunna." },
  ]));
  const res = await appChat(w, "Image chesava");
  check("I13 chesava delivers image", typeof res.image === "string" && res.image.length > 1000 && !res.visual, JSON.stringify(res).slice(0, 200));
  const w2 = makeWorld();
  await w2.kv.put("h:" + USER, JSON.stringify([
    { role: "user", content: "oka family padava lo ocean lo ai image create cheyu" },
    { role: "assistant", content: "Image ready ga create chesanu, ikkada chupistunna." },
  ]));
  const res2 = await appChat(w2, "Chupinchu");
  check("I13 chupinchu delivers image", typeof res2.image === "string" && res2.image.length > 1000 && !res2.visual, JSON.stringify(res2).slice(0, 200));
}

// I14 — APP (v193, Ajju screenshot 2026-12-06 13:33 IST): his exact
// order failed, then "Ipude cheyu" — the retry must make the image,
// never the false "no image ability" refusal.
{
  aiMode = "ok"; const w = makeWorld();
  await w.kv.put("h:" + USER, JSON.stringify([
    { role: "user", content: "Ai image create cheyu, 16 century lo pedha ocean lo padava lo oka family velthunatu undali image ai tho create cheyu" },
    { role: "assistant", content: "Ee image ippudu cheyalekapoya — image machine nunchi picture raledhu. Nee tokens venakki ichesa; konchem aagi malli try cheyyi." },
  ]));
  const res = await appChat(w, "Ipude cheyu");
  check("I14 ipude cheyu makes image", typeof res.image === "string" && res.image.length > 1000 && !res.visual, JSON.stringify(res).slice(0, 200));
  check("I14 no false refusal", !/ability ledu|image generator lo paste|code cheyada agent/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}
// I15 — APP (v193): one transient empty machine return retries and
// delivers instead of failing the user.
{
  aiMode = "emptyOnce"; const w = makeWorld();
  const res = await appChat(w, "oka sunset image cheyu");
  check("I15 transient retry delivers", typeof res.image === "string" && res.image.length > 1000 && aiCalls.filter(c => /flux/.test(c.model)).length === 2, JSON.stringify(res).slice(0, 200) + " calls=" + aiCalls.length);
}

console.log(`\nimagegentest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
