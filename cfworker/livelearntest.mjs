// Live learning battery (2026-12-07, Ajju 23:53 IST: Julie must keep
// learning while watching Muse work, and learn a screen recording as-is
// and do it on the phone herself). Proves:
// Part 1 — live training feed: an entry written by a simulated divya
// action appears in Julie's brain-load (the agentstep system prompt)
// within the same run; a secret value in an entry is never stored or
// shown; non-admins cannot write or read the feed; bad entries are
// rejected; unknown fields (key/password/token) are never stored.
// Part 2 — learn from a video: sampled frames -> ordered step list
// (deduped, low-confidence dropped), frames never stored, task
// create/step/result drive the deterministic execution, an uncertain
// or failed step fails the task (never a blind retry), cap + rate
// limit, bad frames / bad image / bad steps rejected.
// Run: node livelearntest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_livelearn.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_livelearn.mjs").href)).default;

const USER = "917993610173"; // admin phone (isAdminUser checks ADMIN_PHONES)
const NONADMIN = "919999999998";
const TOK = "b".repeat(48); // appAuth requires 48 lowercase hex chars
const TOK2 = "c".repeat(48);
const RUNNER_KEY = "runner-test-key";
const VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
// a valid base64 "frame" (600 bytes); a slice of it is the sentinel the
// process-and-drop check hunts for in every KV write.
const IMG = Buffer.alloc(600, 7).toString("base64");
const SENTINEL = IMG.slice(100, 140);
const SECRET = "sk-live-" + "x".repeat(40); // 48-char token-like secret
const sleep = ms => new Promise(r => setTimeout(r, ms));
const parseRec = s => { try { return JSON.parse(s); } catch { return null; } };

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
let groqBodies = [];
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com")) {
    try { groqBodies.push(JSON.parse(String((opts && opts.body) || "{}"))); } catch {}
    return Response.json({ choices: [{ message: { content: "{\"action\":\"done\",\"answer\":\"ok\"}" } }] });
  }
  return new Response("stub-404", { status: 404 });
};
let aiMode = "ok", aiResponses = [], aiCalls = [];
function makeWorld(opts = {}) {
  const kv = new KVStub();
  aiCalls = []; aiResponses = [];
  const env = {
    KV: kv, OWNERS: USER, FRIENDS: NONADMIN, GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", RUNNER_KEY,
  };
  if (opts.ai !== false) {
    env.AI = {
      async run(model, input) {
        aiCalls.push({ model, prompt: input && input.prompt });
        if (aiMode === "fail") throw new Error("ai down");
        if (aiMode === "empty") return {};
        if (aiResponses.length) return { response: aiResponses.shift() };
        return { response: "" };
      },
    };
  }
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function authWorld(w, tok = TOK, user = USER) { await w.kv.put("sess:" + tok, user); w.kv.puts = []; }
async function callApi(world, path, { method = "POST", body = null, tok = TOK, runner = false } = {}) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const headers = { "content-type": "application/json" };
  if (tok) headers.authorization = "Bearer " + tok;
  if (runner) headers["x-runner-key"] = RUNNER_KEY;
  const req = new Request("https://worker.test/api/" + path, { method, headers, body: body === null ? null : JSON.stringify(body) });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  const r = await res.json().catch(() => ({}));
  return { status: res.status, r };
}
const stepJson = (action, target, confidence = 0.9, extra = {}) => JSON.stringify({ action, target, confidence, ...extra });

let pass = 0, fail = 0;
function check(name, cond, extra = "") { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } }

// ===== PART 1 — live training feed =====
// L1 — an entry written by a simulated divya action appears in the feed, newest-first
{
  const w = makeWorld();
  await authWorld(w);
  const log = await callApi(w, "training/log", { body: { kind: "mistake", what: "Divya used a raw KV read to judge the chain", wrong: "env.KV has no chain records — the DO holds them", rule: "Never use raw KV reads to judge chain/job/pool/key state; use the runner poll and the app's own lists", guard: "trainFeedBlock + the agentstep brain-load", source: "divya" } });
  check("L1 log 200 ok", log.status === 200 && log.r.ok === true, `status=${log.status} ${JSON.stringify(log.r).slice(0, 200)}`);
  const feed = await callApi(w, "training/feed", { method: "GET" });
  check("L1 feed 200 with the entry", feed.status === 200 && feed.r.ok === true && Array.isArray(feed.r.entries) && feed.r.entries.length === 1, `status=${feed.status} ${JSON.stringify(feed.r).slice(0, 300)}`);
  check("L1 entry fields kept", feed.r.entries[0] && feed.r.entries[0].rule === "Never use raw KV reads to judge chain/job/pool/key state; use the runner poll and the app's own lists" && feed.r.entries[0].kind === "mistake", JSON.stringify(feed.r.entries[0] || {}).slice(0, 200));
  // a second entry lands newest-first
  await callApi(w, "training/log", { body: { kind: "fix", what: "Six-card loop", rule: "One card, 6 rows, one submit — loop in order", source: "divya" } });
  const feed2 = await callApi(w, "training/feed", { method: "GET" });
  check("L1 newest-first", feed2.r.entries.length === 2 && feed2.r.entries[0].kind === "fix" && feed2.r.entries[1].kind === "mistake", JSON.stringify(feed2.r.entries.map(e => e.kind)));
}
// L2 — a secret value in an entry is never stored or shown
{
  const w = makeWorld();
  await authWorld(w);
  const log = await callApi(w, "training/log", { body: { kind: "mistake", what: "A key leaked into a note", rule: "The token was " + SECRET + " and also key=" + SECRET, guard: "redact" } });
  check("L2 log with a secret accepted (redacted, not rejected)", log.status === 200 && log.r.ok === true, `status=${log.status} ${JSON.stringify(log.r).slice(0, 200)}`);
  const feed = await callApi(w, "training/feed", { method: "GET" });
  const txt = JSON.stringify(feed.r.entries || []);
  check("L2 stored entry shows [redacted]", txt.includes("[redacted]"), txt.slice(0, 300));
  check("L2 secret never appears in the feed", !txt.includes(SECRET), "secret found in feed");
  check("L2 secret never appears in any KV write", w.kv.puts.every(p => !String(p.v).includes(SECRET)), "secret found in a KV put value");
  check("L2 secret never appears in the log response", !JSON.stringify(log.r).includes(SECRET), JSON.stringify(log.r).slice(0, 200));
}
// L3 — non-admin cannot write or read the feed
{
  const w = makeWorld();
  await authWorld(w);
  await authWorld(w, TOK2, NONADMIN);
  const log = await callApi(w, "training/log", { tok: TOK2, body: { kind: "fix", what: "x", rule: "y" } });
  check("L3 non-admin log 403 admin_only", log.status === 403 && log.r.error === "admin_only", `status=${log.status} ${JSON.stringify(log.r).slice(0, 160)}`);
  const feed = await callApi(w, "training/feed", { method: "GET", tok: TOK2 });
  check("L3 non-admin feed 403 admin_only", feed.status === 403 && feed.r.error === "admin_only", `status=${feed.status} ${JSON.stringify(feed.r).slice(0, 160)}`);
}
// L4 — unknown fields (key/password/token/secret) are never stored
{
  const w = makeWorld();
  await authWorld(w);
  await callApi(w, "training/log", { body: { kind: "fix", what: "x", rule: "y", key: SECRET, password: "hunter2", token: SECRET, secret: SECRET } });
  const feed = await callApi(w, "training/feed", { method: "GET" });
  const e = (feed.r.entries || [])[0] || {};
  check("L4 no key/password/token/secret field stored", !("key" in e) && !("password" in e) && !("token" in e) && !("secret" in e), JSON.stringify(e).slice(0, 200));
  check("L4 secret never in any KV write", w.kv.puts.every(p => !String(p.v).includes(SECRET)), "secret found in a KV put value");
}
// L5 — the log is lenient by design (never lose a training entry over
// a typo): an unknown kind is coerced to "note", and only an entry
// with NEITHER what nor rule is rejected.
{
  const w = makeWorld();
  await authWorld(w);
  const badKind = await callApi(w, "training/log", { body: { kind: "bogus", what: "x", rule: "y" } });
  check("L5 bad kind coerced to note (200)", badKind.status === 200 && badKind.r.ok === true, `status=${badKind.status} ${JSON.stringify(badKind.r).slice(0, 160)}`);
  const feedK = await callApi(w, "training/feed", { method: "GET" });
  check("L5 coerced entry stored as note", (feedK.r.entries || [])[0] && feedK.r.entries[0].kind === "note", JSON.stringify(feedK.r.entries).slice(0, 200));
  const noWhat = await callApi(w, "training/log", { body: { kind: "fix", rule: "y" } });
  check("L5 missing what (rule present) still logged", noWhat.status === 200 && noWhat.r.ok === true, `status=${noWhat.status} ${JSON.stringify(noWhat.r).slice(0, 160)}`);
  const noRule = await callApi(w, "training/log", { body: { kind: "fix", what: "x" } });
  check("L5 missing rule (what present) still logged", noRule.status === 200 && noRule.r.ok === true, `status=${noRule.status} ${JSON.stringify(noRule.r).slice(0, 160)}`);
  const empty = await callApi(w, "training/log", { body: { kind: "fix" } });
  check("L5 neither what nor rule 400 empty_entry", empty.status === 400 && empty.r.error === "empty_entry", `status=${empty.status} ${JSON.stringify(empty.r).slice(0, 160)}`);
}
// L6 — BRAIN INJECTION: an entry written by divya appears in Julie's
// agentstep system prompt within the same run (the live-learning proof)
{
  const w = makeWorld();
  await authWorld(w);
  const RULE = "LIVE-LEARN-PROBE-RULE: never trust a raw KV read for chain state";
  await callApi(w, "training/log", { body: { kind: "mistake", what: "raw KV read", wrong: "chain lives in the DO", rule: RULE, guard: "brain-load", source: "divya" } });
  // a real agent job record, as the runner would have it
  await w.kv.put("setupjob:job1", JSON.stringify({ provider: "agent", user: USER, task: "test task", state: "running" }));
  groqBodies = [];
  const step = await callApi(w, "setup/runner/agentstep?job=job1", { runner: true, body: { goal: "test task", history: [], tools: [{ name: "read_file", desc: "read a file" }] } });
  check("L6 agentstep 200 ok with a parsed action", step.status === 200 && step.r.ok === true && step.r.action && step.r.action.action === "done", `status=${step.status} ${JSON.stringify(step.r).slice(0, 200)}`);
  const sysPrompt = groqBodies.length ? String((groqBodies[0].messages || [])[0].content || "") : "";
  check("L6 Groq was called with the system prompt", groqBodies.length >= 1 && sysPrompt.length > 0, `groq calls=${groqBodies.length}`);
  check("L6 feed rule is IN the brain-load system prompt", sysPrompt.includes(RULE), sysPrompt.slice(0, 300));
  check("L6 feed header is in the system prompt", sysPrompt.includes("LIVE TRAINING"), sysPrompt.slice(0, 300));
  // and without any entry the prompt has no feed block (no-op, never an error)
  const w2 = makeWorld();
  await authWorld(w2);
  await w2.kv.put("setupjob:job1", JSON.stringify({ provider: "agent", user: USER, task: "test task", state: "running" }));
  groqBodies = [];
  await callApi(w2, "setup/runner/agentstep?job=job1", { runner: true, body: { goal: "test task", history: [], tools: [] } });
  const sys2 = groqBodies.length ? String((groqBodies[0].messages || [])[0].content || "") : "";
  check("L6 empty feed adds nothing to the prompt", !sys2.includes("LIVE TRAINING"), sys2.slice(0, 200));
}

// ===== PART 2 — learn from a video =====
// V1 — 3 frames -> ordered step list, consecutive duplicates deduped
{
  aiMode = "ok";
  const w = makeWorld();
  await authWorld(w);
  aiResponses = [stepJson("tap", "Settings"), stepJson("tap", "Settings"), stepJson("type", "Search", 0.9, { text: "wifi" })];
  const frames = [{ t: 0, image: IMG }, { t: 2000, image: IMG }, { t: 4000, image: IMG }];
  const { status, r } = await callApi(w, "learn/video", { body: { frames, taskId: "vid1" } });
  check("V1 extract 200 ok", status === 200 && r.ok === true, `status=${status} ${JSON.stringify(r).slice(0, 300)}`);
  check("V1 3 frames read", r.frames === 3, JSON.stringify(r).slice(0, 200));
  check("V1 duplicate dropped", r.dropped === 1, JSON.stringify(r).slice(0, 200));
  check("V1 ordered steps (tap then type)", Array.isArray(r.steps) && r.steps.length === 2 && r.steps[0].action === "tap" && r.steps[0].target === "Settings" && r.steps[1].action === "type" && r.steps[1].target === "Search" && r.steps[1].text === "wifi", JSON.stringify(r.steps));
  check("V1 AI called once per frame with the vision model", aiCalls.length === 3 && aiCalls.every(c => c.model === VISION_MODEL), JSON.stringify(aiCalls.map(c => c.model)));
}
// V2 — low-confidence frame dropped, not guessed
{
  aiMode = "ok";
  const w = makeWorld();
  await authWorld(w);
  aiResponses = [stepJson("tap", "Settings", 0.9), stepJson("tap", "Mystery button", 0.3)];
  const { status, r } = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }, { t: 2000, image: IMG }], taskId: "vid2" } });
  check("V2 low-confidence frame dropped", status === 200 && r.ok === true && r.steps.length === 1 && r.steps[0].target === "Settings" && r.dropped === 1, `status=${status} ${JSON.stringify(r).slice(0, 200)}`);
}
// V3 — all frames low-confidence -> an empty step list (honest, not a
// fake list); the app shows "no steps found" for this.
{
  aiMode = "ok";
  const w = makeWorld();
  await authWorld(w);
  aiResponses = [stepJson("tap", "Mystery", 0.3)];
  const { status, r } = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }], taskId: "vid3" } });
  check("V3 no usable steps -> empty list, nothing invented", status === 200 && r.ok === true && Array.isArray(r.steps) && r.steps.length === 0 && r.dropped === 1, `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
}
// V4 — bad frames rejected
{
  const w = makeWorld();
  await authWorld(w);
  const none = await callApi(w, "learn/video", { body: { frames: [], taskId: "vid4" } });
  check("V4 no frames 400 bad_frames", none.status === 400 && none.r.error === "bad_frames", `status=${none.status} ${JSON.stringify(none.r).slice(0, 160)}`);
  const thirteen = await callApi(w, "learn/video", { body: { frames: Array.from({ length: 13 }, (_, i) => ({ t: i * 1000, image: IMG })), taskId: "vid4b" } });
  check("V4 13 frames 400 bad_frames", thirteen.status === 400 && thirteen.r.error === "bad_frames", `status=${thirteen.status} ${JSON.stringify(thirteen.r).slice(0, 160)}`);
  const badImg = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: "!!!not-base64!!!" }], taskId: "vid4c" } });
  check("V4 bad image frame dropped (not a fake step)", badImg.status === 200 && badImg.r.ok === true && Array.isArray(badImg.r.steps) && badImg.r.steps.length === 0 && badImg.r.dropped === 1, `status=${badImg.status} ${JSON.stringify(badImg.r).slice(0, 160)}`);
}
// V5 — process-and-drop: only the learncap counter is written, never a frame
{
  aiMode = "ok";
  const w = makeWorld();
  await authWorld(w);
  aiResponses = [stepJson("tap", "Settings")];
  const { status, r } = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }], taskId: "vid5" } });
  check("V5 extract ok", status === 200 && r.ok === true, `status=${status}`);
  check("V5 exactly one KV write", w.kv.puts.length === 1, JSON.stringify(w.kv.puts.map(p => p.k)));
  check("V5 only learncap key written", w.kv.puts.every(p => p.k.startsWith("learncap:")), JSON.stringify(w.kv.puts.map(p => p.k)));
  check("V5 no put value contains the frame sentinel", w.kv.puts.every(p => !String(p.v).includes(SENTINEL)), "sentinel found in a KV put value");
}
// V6 — cap: 10 calls used -> 429 cap
{
  aiMode = "ok";
  const w = makeWorld();
  await authWorld(w);
  aiResponses = [stepJson("tap", "Settings")];
  await w.kv.put(`learncap:${USER}:capvid`, JSON.stringify({ count: 10, at: Date.now() - 60000 }));
  const { status, r } = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }], taskId: "capvid" } });
  check("V6 cap 429", status === 429 && r.error === "cap", `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
}
// V7 — rate limit: second immediate call with the same taskId is too_fast
{
  aiMode = "ok";
  const w = makeWorld();
  await authWorld(w);
  aiResponses = [stepJson("tap", "Settings"), stepJson("tap", "Settings")];
  const first = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }], taskId: "ratevid" } });
  check("V7 first ok with one real step", first.status === 200 && first.r.ok === true && first.r.steps.length === 1 && first.r.steps[0].target === "Settings", `status=${first.status} ${JSON.stringify(first.r).slice(0, 200)}`);
  const second = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }], taskId: "ratevid" } });
  check("V7 second immediate too_fast 429", second.status === 429 && second.r.error === "too_fast" && typeof second.r.retry_s === "number", `status=${second.status} ${JSON.stringify(second.r).slice(0, 160)}`);
  await sleep(1100);
  const third = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }], taskId: "ratevid" } });
  check("V7 after the gap ok with one real step", third.status === 200 && third.r.ok === true && third.r.steps.length === 1, `status=${third.status} ${JSON.stringify(third.r).slice(0, 200)}`);
}
// V8 — task drive: create -> step 0 (with the next step as verifyTarget)
//      -> ok report advances to step 1 -> done
{
  const w = makeWorld();
  await authWorld(w);
  const steps = [{ action: "tap", target: "Settings" }, { action: "type", target: "Search", text: "wifi" }];
  const created = await callApi(w, "learn/video/task", { body: { steps, source: "video" } });
  check("V8 task create 200 ok", created.status === 200 && created.r.ok === true && created.r.task && created.r.task.id, `status=${created.status} ${JSON.stringify(created.r).slice(0, 200)}`);
  const id = created.r.task.id;
  check("V8 task kind video-learn", created.r.task.kind === "video-learn" && created.r.task.total === 2 && created.r.task.cur === 0, JSON.stringify(created.r.task));
  const s0 = await callApi(w, "learn/video/task/step", { body: { id, last: null } });
  check("V8 step 0 is the tap with verifyTarget=Search", s0.status === 200 && s0.r.ok === true && s0.r.step && s0.r.step.action === "tap" && s0.r.step.target === "Settings" && s0.r.verifyTarget === "Search", `status=${s0.status} ${JSON.stringify(s0.r).slice(0, 300)}`);
  const s1 = await callApi(w, "learn/video/task/step", { body: { id, last: { op: "tap", ok: true, visionOk: true } } });
  check("V8 ok report advances to step 1", s1.status === 200 && s1.r.ok === true && s1.r.step && s1.r.step.action === "type" && s1.r.step.target === "Search" && s1.r.verifyTarget === "", `status=${s1.status} ${JSON.stringify(s1.r).slice(0, 300)}`);
  const s2 = await callApi(w, "learn/video/task/step", { body: { id, last: { op: "type", ok: true, visionOk: true } } });
  check("V8 after the last step the task is done", s2.status === 200 && s2.r.ok === true && s2.r.action && s2.r.action.action === "done", `status=${s2.status} ${JSON.stringify(s2.r).slice(0, 300)}`);
  const got = await callApi(w, "learn/video/task", { method: "GET", body: null });
  check("V8 GET latest returns the done task", got.status === 200 && got.r.ok === true && got.r.task && got.r.task.state === "done", `status=${got.status} ${JSON.stringify(got.r).slice(0, 200)}`);
}
// V9 — a failed step fails the task (never a blind retry)
{
  const w = makeWorld();
  await authWorld(w);
  const created = await callApi(w, "learn/video/task", { body: { steps: [{ action: "tap", target: "Settings" }, { action: "tap", target: "Search" }], source: "video" } });
  const id = created.r.task.id;
  await callApi(w, "learn/video/task/step", { body: { id, last: null } });
  const failed = await callApi(w, "learn/video/task/step", { body: { id, last: { op: "tap", ok: false, visionOk: true, detail: "tap failed" } } });
  check("V9 failed step returns fail", failed.status === 200 && failed.r.ok === true && failed.r.action && failed.r.action.action === "fail", `status=${failed.status} ${JSON.stringify(failed.r).slice(0, 200)}`);
  const task = parseRec(await w.kv.get(`phonetask:${USER}:${id}`));
  check("V9 task state is failed with the reason", task && task.state === "failed" && /tap failed/.test(task.failReason || ""), JSON.stringify(task && task.failReason));
  const again = await callApi(w, "learn/video/task/step", { body: { id, last: null } });
  check("V9 a failed task never serves another step", again.r.action && again.r.action.action === "fail", JSON.stringify(again.r).slice(0, 200));
}
// V10 — an uncertain step (visionOk false) fails the task (never a guess)
{
  const w = makeWorld();
  await authWorld(w);
  const created = await callApi(w, "learn/video/task", { body: { steps: [{ action: "tap", target: "Settings" }], source: "video" } });
  const id = created.r.task.id;
  await callApi(w, "learn/video/task/step", { body: { id, last: null } });
  const unc = await callApi(w, "learn/video/task/step", { body: { id, last: { op: "tap", ok: false, visionOk: false, detail: "target not found on the live screen" } } });
  check("V10 uncertain step returns fail", unc.status === 200 && unc.r.ok === true && unc.r.action && unc.r.action.action === "fail", `status=${unc.status} ${JSON.stringify(unc.r).slice(0, 200)}`);
  const task = parseRec(await w.kv.get(`phonetask:${USER}:${id}`));
  check("V10 task failed with the vision detail", task && task.state === "failed" && /target not found on the live screen/.test(task.failReason || ""), JSON.stringify(task && task.failReason));
}
// V11 — bad steps rejected; result marks done/failed
{
  const w = makeWorld();
  await authWorld(w);
  const empty = await callApi(w, "learn/video/task", { body: { steps: [], source: "video" } });
  check("V11 empty steps 400 bad_steps", empty.status === 400 && empty.r.error === "bad_steps", `status=${empty.status} ${JSON.stringify(empty.r).slice(0, 160)}`);
  const badAction = await callApi(w, "learn/video/task", { body: { steps: [{ action: "explode", target: "x" }], source: "video" } });
  check("V11 bad action 400 bad_steps", badAction.status === 400 && badAction.r.error === "bad_steps", `status=${badAction.status} ${JSON.stringify(badAction.r).slice(0, 160)}`);
  const noText = await callApi(w, "learn/video/task", { body: { steps: [{ action: "type", target: "Search" }], source: "video" } });
  check("V11 type without text 400 bad_steps", noText.status === 400 && noText.r.error === "bad_steps", `status=${noText.status} ${JSON.stringify(noText.r).slice(0, 160)}`);
  const created = await callApi(w, "learn/video/task", { body: { steps: [{ action: "tap", target: "Settings" }], source: "video" } });
  const id = created.r.task.id;
  const res = await callApi(w, "learn/video/task/result", { body: { id, state: "done" } });
  check("V11 result marks done", res.status === 200 && res.r.ok === true && res.r.task && res.r.task.state === "done", `status=${res.status} ${JSON.stringify(res.r).slice(0, 200)}`);
  const badRes = await callApi(w, "learn/video/task/result", { body: { id: "no-such-id", state: "done" } });
  check("V11 result on a missing task 400", badRes.status === 400 && badRes.r.ok === false, `status=${badRes.status} ${JSON.stringify(badRes.r).slice(0, 160)}`);
}
// V12 — AI down during extraction -> honest 503, nothing stored
{
  const w = makeWorld();
  await authWorld(w);
  aiMode = "fail";
  const { status, r } = await callApi(w, "learn/video", { body: { frames: [{ t: 0, image: IMG }], taskId: "vid12" } });
  check("V12 AI down 503 vision_unavailable", status === 503 && r.error === "vision_unavailable", `status=${status} ${JSON.stringify(r).slice(0, 160)}`);
  check("V12 only the cap counter was written (no frame stored)", w.kv.puts.length === 1 && w.kv.puts[0].k.startsWith("learncap:") && !String(w.kv.puts[0].v).includes(SENTINEL), JSON.stringify(w.kv.puts.map(p => p.k)));
}
// V13 — the vision endpoint still works after the refactor (shared helper)
{
  aiMode = "ok"; aiResponses = [];
  const w = makeWorld();
  await authWorld(w);
  // the phone/vision route needs a model response shaped like targets
  aiResponses = [JSON.stringify({ targets: [{ label: "Sign in", x: 500, y: 500, confidence: 0.9 }] })];
  const { status, r } = await callApi(w, "phone/vision", { body: { image: IMG, width: 720, height: 1560, screenW: 1080, screenH: 2340, target: "Sign in", taskId: "t-refactor" } });
  check("V13 phone/vision still 200 after the visionCall refactor", status === 200 && r.ok === true && r.action && r.action.type === "tap" && r.action.x === 540, `status=${status} ${JSON.stringify(r).slice(0, 200)}`);
}

console.log(`livelearntest: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
