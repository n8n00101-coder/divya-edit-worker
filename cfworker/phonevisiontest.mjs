// Phone screen vision battery (2026-12-07, Ajju: Julie must see the
// phone screen like a human eye before acting): POST /api/phone/vision
// reads a phone screenshot with Workers AI vision and returns the next
// action in phone display pixels. Proves: contract shape + display
// scaling, per-task cap, rate limit, process-and-drop (the image is
// never stored), uncertain rules (low confidence / tie / no targets /
// garbage / missing dims / type without text), honest vision_unavailable
// (AI throws / no env.AI), auth + bad-image errors, and that type text
// comes from the request only — never from the model/prompt.
// Run: node phonevisiontest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_phonevision.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_phonevision.mjs").href)).default;

const USER = "919999999999";
const TOK = "a".repeat(48); // appAuth requires 48 lowercase hex chars
const VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
// a valid base64 "screenshot" (600 bytes); a slice of it is the sentinel
// the process-and-drop check hunts for in every KV write.
const IMG = Buffer.alloc(600, 7).toString("base64");
const SENTINEL = IMG.slice(100, 140);
const sleep = ms => new Promise(r => setTimeout(r, ms));

class KVStub {
  constructor() { this.m = new Map(); this.puts = []; }
  async get(k, opts) {
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v, opts) { this.puts.push({ k, v: typeof v === "string" ? v : String(v) }); this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  return new Response("stub-404", { status: 404 });
};
let aiMode = "ok", aiResponse = "", aiCalls = [];
function makeWorld(opts = {}) {
  const kv = new KVStub();
  aiCalls = [];
  const env = {
    KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "",
  };
  if (opts.ai !== false) {
    env.AI = {
      async run(model, input) {
        aiCalls.push({ model, prompt: input && input.prompt });
        if (aiMode === "fail") throw new Error("ai down");
        if (aiMode === "empty") return {};
        return { response: aiResponse };
      },
    };
  }
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function authWorld(w) { await w.kv.put("sess:" + TOK, USER); w.kv.puts = []; }
async function callVision(world, body, { auth = true } = {}) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const headers = { "content-type": "application/json" };
  if (auth) headers.authorization = "Bearer " + TOK;
  const req = new Request("https://worker.test/api/phone/vision", { method: "POST", headers, body: JSON.stringify(body) });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  const r = await res.json().catch(() => ({}));
  return { status: res.status, r };
}
const base = (over = {}) => ({ image: IMG, width: 720, height: 1560, screenW: 1080, screenH: 2340, target: "Sign in", taskId: "t-default", ...over });
const oneTarget = (conf = 0.9, x = 500, y = 500, label = "Sign in") => JSON.stringify({ targets: [{ label, x, y, confidence: conf }] });

let pass = 0, fail = 0;
function check(name, cond, extra = "") { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } }

// V1 — contract shape + display-pixel scaling (720x1560 image, 1080x2340 screen -> x1.5)
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  const { status, r } = await callVision(w, base({ taskId: "scale" }));
  check("V1 status 200 + ok", status === 200 && r.ok === true, `status=${status} ${JSON.stringify(r).slice(0, 200)}`);
  check("V1 uncertain false", r.uncertain === false, JSON.stringify(r).slice(0, 160));
  check("V1 space display", r.space === "display", r.space);
  check("V1 action scaled x1.5", r.action && r.action.x === 540 && r.action.y === 1170, JSON.stringify(r.action));
  check("V1 action tap", r.action && r.action.type === "tap", JSON.stringify(r.action));
  check("V1 nextAction identical to action", JSON.stringify(r.nextAction) === JSON.stringify(r.action), JSON.stringify(r.nextAction));
  check("V1 model", r.model === VISION_MODEL, r.model);
  check("V1 AI called with vision model", aiCalls.length === 1 && aiCalls[0].model === VISION_MODEL, JSON.stringify(aiCalls));
}
// V2 — cap: 10 ok, 11th is cap (seeded at 9 so the boundary is deterministic)
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  await w.kv.put(`viscap:${USER}:cap-task`, JSON.stringify({ count: 9, at: Date.now() - 60000 }));
  const tenth = await callVision(w, base({ taskId: "cap-task" }));
  check("V2 10th call ok", tenth.status === 200 && tenth.r.ok === true, `status=${tenth.status} ${JSON.stringify(tenth.r).slice(0, 160)}`);
  const cap = JSON.parse(await w.kv.get(`viscap:${USER}:cap-task`));
  check("V2 counter is 10 after 10th", cap && cap.count === 10, JSON.stringify(cap));
  const eleventh = await callVision(w, base({ taskId: "cap-task" }));
  check("V2 11th call cap 429", eleventh.status === 429 && eleventh.r.error === "cap", `status=${eleventh.status} ${JSON.stringify(eleventh.r).slice(0, 160)}`);
}
// V3 — rate limit: second immediate call is too_fast + retry_s
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  const first = await callVision(w, base({ taskId: "rate" }));
  check("V3 first ok", first.status === 200 && first.r.ok === true, `status=${first.status}`);
  const second = await callVision(w, base({ taskId: "rate" }));
  check("V3 second immediate too_fast 429", second.status === 429 && second.r.error === "too_fast" && typeof second.r.retry_s === "number" && second.r.retry_s >= 1, `status=${second.status} ${JSON.stringify(second.r).slice(0, 160)}`);
  // V4 — after the gap the call passes and the counter increments
  await sleep(1100);
  const third = await callVision(w, base({ taskId: "rate" }));
  check("V4 after gap ok", third.status === 200 && third.r.ok === true, `status=${third.status}`);
  const cap = JSON.parse(await w.kv.get(`viscap:${USER}:rate`));
  check("V4 counter is 2 (only allowed calls count)", cap && cap.count === 2, JSON.stringify(cap));
}
// V5 — process-and-drop: only the viscap counter is written, never the image
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  const { status, r } = await callVision(w, base({ taskId: "drop" }));
  check("V5 call ok", status === 200 && r.ok === true, `status=${status}`);
  check("V5 exactly one KV write", w.kv.puts.length === 1, JSON.stringify(w.kv.puts.map(p => p.k)));
  check("V5 only viscap key written", w.kv.puts.every(p => p.k.startsWith("viscap:")), JSON.stringify(w.kv.puts.map(p => p.k)));
  check("V5 no put value contains the image sentinel", w.kv.puts.every(p => !String(p.v).includes(SENTINEL)), "sentinel found in a KV put value");
}
// V6 — low confidence -> uncertain, ask
{
  aiMode = "ok"; aiResponse = oneTarget(0.3);
  const w = makeWorld();
  await authWorld(w);
  const { r } = await callVision(w, base({ taskId: "lowconf" }));
  check("V6 low confidence uncertain", r.uncertain === true && r.action && r.action.type === "ask" && r.reason === "low_confidence", JSON.stringify(r).slice(0, 200));
}
// V7 — tie (top two within 0.05) -> uncertain, ask
{
  aiMode = "ok"; aiResponse = JSON.stringify({ targets: [{ label: "A", x: 400, y: 400, confidence: 0.85 }, { label: "B", x: 600, y: 600, confidence: 0.82 }] });
  const w = makeWorld();
  await authWorld(w);
  const { r } = await callVision(w, base({ taskId: "tie" }));
  check("V7 tie uncertain", r.uncertain === true && r.action && r.action.type === "ask" && r.reason === "tie", JSON.stringify(r).slice(0, 200));
}
// V8 — model returns no targets -> uncertain, ask
{
  aiMode = "ok"; aiResponse = JSON.stringify({ targets: [] });
  const w = makeWorld();
  await authWorld(w);
  const { r } = await callVision(w, base({ taskId: "notargets" }));
  check("V8 no targets uncertain", r.uncertain === true && r.action && r.action.type === "ask" && r.reason === "no_targets", JSON.stringify(r).slice(0, 200));
}
// V9 — AI throws -> vision_unavailable (503), no fake targets
{
  aiMode = "fail";
  const w = makeWorld();
  await authWorld(w);
  const { status, r } = await callVision(w, base({ taskId: "aifail" }));
  check("V9 AI throw vision_unavailable 503", status === 503 && r.ok === false && r.error === "vision_unavailable", `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
  check("V9 no fake targets", !r.targets || r.targets.length === 0, JSON.stringify(r).slice(0, 160));
}
// V10 — garbage non-JSON model output -> uncertain, no crash
{
  aiMode = "ok"; aiResponse = "not json at all, just prose about a screen";
  const w = makeWorld();
  await authWorld(w);
  const { status, r } = await callVision(w, base({ taskId: "garbage" }));
  check("V10 garbage uncertain, no crash", status === 200 && r.ok === true && r.uncertain === true && r.action && r.action.type === "ask", `status=${status} ${JSON.stringify(r).slice(0, 200)}`);
}
// V11 — unauthenticated -> 401 login
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  const { status, r } = await callVision(w, base({ taskId: "noauth" }), { auth: false });
  check("V11 unauthenticated 401 login", status === 401 && r.error === "login", `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
}
// V12 — bad image (invalid base64 chars) -> 400 bad_image
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  const { status, r } = await callVision(w, base({ taskId: "badimg", image: "!!!not-base64!!!" }));
  check("V12 bad image 400 bad_image", status === 400 && r.error === "bad_image", `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
}
// V13 — missing image -> 400 bad_image
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  const b = base({ taskId: "noimg" }); delete b.image;
  const { status, r } = await callVision(w, b);
  check("V13 missing image 400 bad_image", status === 400 && r.error === "bad_image", `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
}
// V14 — type with request text -> action.text equals it; prompt never carries it
{
  aiMode = "ok"; aiResponse = oneTarget(0.9, 500, 500, "Email");
  const w = makeWorld();
  await authWorld(w);
  const { status, r } = await callVision(w, base({ taskId: "type", target: "Email field", text: "waalswalls@gmail.com" }));
  check("V14 type action text equals request", status === 200 && r.action && r.action.type === "type" && r.action.text === "waalswalls@gmail.com" && r.action.x === 540 && r.action.y === 1170, `status=${status} ${JSON.stringify(r.action)}`);
  check("V14 prompt never carries the type text", aiCalls.length === 1 && !String(aiCalls[0].prompt || "").includes("waalswalls@gmail.com"), String(aiCalls[0] && aiCalls[0].prompt || "").slice(0, 200));
}
// V15 — type wanted but no text -> uncertain, ask, no AI call
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  const { r } = await callVision(w, base({ taskId: "notext", target: "Email field", op: "type" }));
  check("V15 type without text uncertain", r.uncertain === true && r.action && r.action.type === "ask" && r.reason === "no_text", JSON.stringify(r).slice(0, 200));
  check("V15 no AI call without text", aiCalls.length === 0, JSON.stringify(aiCalls));
}
// V16 — missing dims -> uncertain, ask, no AI call
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld();
  await authWorld(w);
  const b = base({ taskId: "nodims" }); delete b.width; delete b.height; delete b.screenW; delete b.screenH;
  const { r } = await callVision(w, b);
  check("V16 missing dims uncertain", r.uncertain === true && r.action && r.action.type === "ask" && r.reason === "missing_dims", JSON.stringify(r).slice(0, 200));
  check("V16 no AI call without dims", aiCalls.length === 0, JSON.stringify(aiCalls));
}
// V17 — no env.AI -> vision_unavailable (503), nothing written
{
  aiMode = "ok"; aiResponse = oneTarget(0.9);
  const w = makeWorld({ ai: false });
  await authWorld(w);
  const { status, r } = await callVision(w, base({ taskId: "noai" }));
  check("V17 no env.AI vision_unavailable 503", status === 503 && r.ok === false && r.error === "vision_unavailable", `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
  check("V17 nothing written when unavailable", w.kv.puts.length === 0, JSON.stringify(w.kv.puts.map(p => p.k)));
}

console.log(`phonevisiontest: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
