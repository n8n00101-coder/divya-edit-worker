// Brief pollution (2026-12-20): a probe greeting in chat history
// must not enter the film brief. Brief = actual order text +
// staged file info only; pinned topic = actual order topic (AI
// updates reel / code run), never the greeting. REAL Worker,
// in-memory KV, stubbed network. Run: node cfworker/briefpollutiontest.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0, passes = 0;
function check(cond, label, extra) {
  console.log((cond ? "PASS " : "FAIL ") + label + (!cond && extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 400) : ""));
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
let brainReply = "Sare.";
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: brainReply }] } }] });
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};
let seqUser = 0;
function freshUser() {
  seqUser++;
  const num = "91980000" + String(2000 + seqUser);
  const uid = "ub" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `brief${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  // Probe greeting already in chat history before the order —
  // exactly the cache-server test shape that polluted the brief.
  store.set(`h:${num}`, JSON.stringify([
    { role: "user", content: "Hi Julie, ok na? Okka chinna reply ivvu." },
    { role: "assistant", content: "Hi! Nenu bagunnanu, ok. Em kavali?" },
  ]));
  return { num, uid, tok };
}
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: "910000000001", FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini", WA_TOKEN: "wa-test", PHONE_ID: "1555000111" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function chat(u, text) {
  const r = await worker.fetch(new Request("https://divya.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${u.tok}` }, body: JSON.stringify({ text, lang: "te" }) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text2 = await r.text(); let json = null; try { json = JSON.parse(text2); } catch {}
  return { status: r.status, json, text: text2 };
}
const lastJob = () => {
  const keys = [...store.keys()].filter(k => k.startsWith("job:"));
  return keys.length ? JSON.parse(store.get(keys[keys.length - 1])) : null;
};
const ORDER = "Ee zip lo naa code undhi: render.py, vo_gen.py, script.md, engines folder, fonts. Ee code ni as-it-is run chesi, Alia voice tho (vo_gen.py lo undhi), same video output ivvu. 1080x1920 AI updates reel, English female voiceover. Nuvve setup chesi run chesi render chesi video file ivvu, nenu emi cheyyanu. Allow ok.\n[[FILE: abc12345]]";

// 1) Brain CREATE brief from the order. Stored brief must carry
// no chat history, keep staged file info, topic pinned AI updates.
{
  brainReply = "Sare, start chesa. [[CREATE: AI updates reel, short 9:16, English female voice, Alia voice, run the staged code as-it-is]]";
  const u = freshUser();
  const r = await chat(u, ORDER);
  const job = lastJob();
  check(r.json && r.json.video_started === true, "order starts video", r.json);
  check(job && !/chinna reply|Chat context/i.test(job.brief), "brief has no probe greeting / chat context", job && job.brief);
  check(job && /AI updates reel/.test(job.brief) && /upl:abc12345/.test(job.brief), "brief keeps order text + staged file info", job && job.brief);
  check(job && /^topic: AI updates$/im.test(job.brief), "pinned topic is AI updates, not greeting/code junk", job && job.brief);
}

// 2) Brain brief is AUTO: topic substitution must read the ORDER,
// never history (whose last user message is the probe greeting).
{
  brainReply = "Sare, start chesa. [[CREATE: AUTO short reel 9:16 English female voice]]";
  const u = freshUser();
  const r = await chat(u, ORDER);
  const job = lastJob();
  check(r.json && r.json.video_started === true, "AUTO order starts video", r.json);
  check(job && /topic: AI updates/i.test(job.brief) && !/chinna reply|Chat context|topic: Hi/i.test(job.brief), "AUTO brief topic from order, greeting never pinned", job && job.brief);
}

// 3) Brain brief pins a greeting topic: replaced by order topic.
{
  brainReply = "Sare, start chesa. [[CREATE: topic: Hi Julie, ok na\nshort reel 9:16 English female voice]]";
  const u = freshUser();
  const r = await chat(u, ORDER);
  const job = lastJob();
  check(r.json && r.json.video_started === true, "greeting-topic order starts video", r.json);
  check(job && /topic: AI updates/i.test(job.brief) && !/topic: Hi/i.test(job.brief), "greeting topic line replaced by AI updates", job && job.brief);
}

console.log(`\n${passes} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
