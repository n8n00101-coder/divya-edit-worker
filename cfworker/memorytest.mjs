// Memory battery: tiered memory + chunked long-message reader.
//  M1 long correction -> every checklist item recorded on the job.
//  M2 long general message -> brain misses items, gate repairs them.
//  M3 recall beyond 200 turns -> early correction still shapes a job.
//  M4 quota/retrieval -> one batched memory read, relevant parts only.
// Run: node memorytest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_memorytest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_memorytest.mjs").href)).default;

const USER = "919999999999";
const TOK = "a".repeat(48);

class KVStub {
  constructor() { this.m = new Map(); this.gets = []; this.mgets = 0; this.puts = 0; }
  async get(k, opts) {
    this.gets.push(k);
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v) { this.puts++; this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { this.mgets++; const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
  resetCounts() { this.gets = []; this.mgets = 0; this.puts = 0; }
  memoryReads() {
    const memGets = this.gets.filter(k => /^(h|hmem|umem|instr|ulearn):/.test(k) || k === "ulearnsrc:at").length;
    return { memGets, mgets: this.mgets, total: memGets + this.mgets };
  }
}

let lastBrainMsgs = null;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) {
    let msgs = []; try { msgs = JSON.parse(opts.body || "{}").messages || []; } catch {}
    lastBrainMsgs = msgs;
    const all = msgs.map(m => String(m.content || "")).join("\n");
    if (all.includes("Missing checklist items")) {
      const block = all.split("Missing checklist items:")[1] || "";
      const items = block.split("\n").filter(l => /^\d+\./.test(l.trim())).map(l => l.replace(/^\d+\.\s*/, ""));
      return Response.json({ choices: [{ message: { content: "Covered points: " + items.join(". ") + ". Photosynthesis: plants use sunlight to make food. 2+2 is 4. Short answer, no topic asked." } }] });
    }
    if (all.includes("code word is mango")) return Response.json({ choices: [{ message: { content: "Code word mango gurthu pettukunna." } }] });
    if (all.includes("Indian political scams documentary video cheyu")) return Response.json({ choices: [{ message: { content: "Sare, start chesa.\n[[CREATE: Indian political scams documentary, long video 1]]" } }] });
    if (all.includes("photosynthesis")) return Response.json({ choices: [{ message: { content: "Photosynthesis ante plants sunlight tho food tayaru chesthayi." } }] });
    return Response.json({ choices: [{ message: { content: "Sare, ardham ayyindhi." } }] });
  }
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("graph.facebook.com")) return Response.json({ messages: [{ id: "wamid.t" }] });
  return new Response("stub-404", { status: 404 });
};

function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", GH_TOKEN: "ghtest123", GH_REPO: "n8n00101-coder/divya-edit-worker" };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function post(w, text, lang = "te") {
  await w.kv.put("sess:" + TOK, USER);
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + TOK }, body: JSON.stringify({ text, lang }) });
  const res = await worker.fetch(req, w.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}
const rec = async (w, k) => JSON.parse((await w.kv.get(k)) || "null");
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok   ", name); } else { fail++; console.log("FAIL ", name, String(extra).slice(0, 300)); } };
const filler = "Ee message lo unna prathi chinna point kuda miss avvakunda chudali, okkati kuda vadhalakudadhu. ".repeat(8);

// M1 — long correction on a running job
{
  const w = makeWorld();
  const at = Date.now() - 5 * 60000;
  await w.kv.put(`busy:${USER}`, "1");
  await w.kv.put(`histcount:${USER}`, "1");
  await w.kv.put(`hist:${USER}:1`, JSON.stringify({ n: 1, state: "editing", topic: "Indian political scams documentary", job: "jobrun1", at, note: "voice rendering", has_result: false, notes: "English voice-over, male voice" }));
  await w.kv.put(`appjob:${USER}`, JSON.stringify({ at, brief: "Indian political scams documentary, long video 1", job: "jobrun1", num: 1 }));
  await w.kv.put("job:jobrun1", JSON.stringify({ mode: "create", to: USER }));
  const msg = [
    "1. voice-over Telugu lo Divi tool tho cheyu",
    "2. screen words English lo mathrame chupistham",
    "3. female voice use cheyu",
    "4. captions yellow lo undali",
    "5. captions bottom lo undali",
    "6. background music calm ga undali",
    "7. sound effects on cheyu",
    "8. topic marchaku same topic keep cheyu",
    "9. reply Romanized Telugu lo ivvu",
    "10. percent invent cheyaku real status mathrame cheppu",
    filler,
  ].join("\n");
  const r = await post(w, msg);
  const aj = await rec(w, `appjob:${USER}`);
  const led = await rec(w, `instr:${USER}`) || [];
  const amend = await rec(w, "amend:jobrun1") || [];
  check("M1 checklist shown, none pending", /Checklist:/.test(r.reply || "") && !/⏳/.test(r.reply || ""), r.reply);
  check("M1 spec voice/tool/text", aj && aj.spec && aj.spec.voiceLang === "Telugu" && aj.spec.voiceTool === "Divi" && aj.spec.textLang === "English", JSON.stringify(aj && aj.spec));
  check("M1 spec gender/captions", aj && aj.spec && aj.spec.voiceGender === "female" && aj.spec.captionColor === "yellow" && aj.spec.captionPosition === "bottom", JSON.stringify(aj && aj.spec));
  check("M1 spec music/sfx/topic/reply", aj && aj.spec && aj.spec.music === "calm" && aj.spec.sfx === "on" && aj.spec.topicLocked === "yes" && aj.spec.replyLang === "Telugu", JSON.stringify(aj && aj.spec));
  check("M1 ledger verbatim items", led.some(e => /captions yellow/.test(e.t || "")) && led.some(e => /percent invent/.test(e.t || "")), JSON.stringify(led).slice(0, 300));
  check("M1 amendment carries checklist", amend.some(a => /captions yellow/.test(a.text || "") && /percent invent/.test(a.text || "")), JSON.stringify(amend).slice(0, 300));
  check("M1 reply covers key terms", /yellow/.test(r.reply || "") && /bottom/.test(r.reply || "") && /percent/.test(r.reply || ""), r.reply);
}

// M2 — long general message: gate repairs brain misses
{
  const w = makeWorld();
  const msg = [
    "1. remember this: my code word is mango",
    "2. reply in English",
    "3. explain photosynthesis in one line",
    "4. tell me what 2+2 is",
    "5. keep the answer short",
    "6. do not ask for a topic",
    filler,
  ].join("\n");
  const r = await post(w, msg, "en");
  const um = await rec(w, `umem:${USER}`) || {};
  check("M2 checklist all covered", /Checklist:/.test(r.reply || "") && !/⏳/.test(r.reply || ""), r.reply);
  check("M2 reply covers mango/photosynthesis/4", /mango/i.test(r.reply || "") && /photosynthesis/i.test(r.reply || "") && /2\+2 is 4/.test(r.reply || ""), r.reply);
  check("M2 durable fact saved", (um.notes || []).some(n => /mango/.test(n)) && um.replyLang === "English", JSON.stringify(um));
}

// M3 — recall beyond 200 turns
{
  const w = makeWorld();
  const h = [{ role: "user", content: "voice-over Telugu lo cheyu, screen words English lo chupistham, captions yellow bottom lo undali" }, { role: "assistant", content: "Note chesa." }];
  for (let i = 0; i < 260; i++) h.push({ role: i % 2 ? "assistant" : "user", content: "filler turn " + i });
  await w.kv.put(`h:${USER}`, JSON.stringify(h));
  const r = await post(w, "Indian political scams documentary video cheyu long");
  const aj = await rec(w, `appjob:${USER}`);
  const hAfter = await rec(w, `h:${USER}`) || [];
  const hm = await rec(w, `hmem:${USER}`) || [];
  const led = await rec(w, `instr:${USER}`) || [];
  check("M3 job started", !!(aj && aj.job), JSON.stringify(aj));
  check("M3 early correction honored", aj && aj.spec && aj.spec.voiceLang === "Telugu" && aj.spec.textLang === "English" && aj.spec.captionColor === "yellow" && aj.spec.captionPosition === "bottom", JSON.stringify(aj && aj.spec));
  check("M3 history trimmed to 200", hAfter.length <= 200, String(hAfter.length));
  check("M3 summary segment stored", hm.length >= 1, JSON.stringify(hm).slice(0, 200));
  check("M3 ledger kept early correction", led.some(e => /captions yellow/.test(e.t || "")), JSON.stringify(led).slice(0, 300));
}

// M4 — quota + retrieval relevance
{
  const w = makeWorld();
  await w.kv.put(`hmem:${USER}`, JSON.stringify(["Captions yellow bottom preference was settled earlier.", "Banana recipe with cinnamon and oats for breakfast."]));
  await w.kv.put(`instr:${USER}`, JSON.stringify([{ t: "captions yellow bottom lo undali", spec: { captionColor: "yellow", captionPosition: "bottom" }, at: 1 }, { t: "banana recipe lo cinnamon pettu", spec: {}, at: 2 }]));
  await w.kv.put(`umem:${USER}`, JSON.stringify({ notes: ["captions yellow bottom note", "banana breakfast note"] }));
  w.kv.resetCounts();
  const r = await post(w, "captions yellow bottom gurinchi cheppu");
  const reads = w.kv.memoryReads();
  const brainText = (lastBrainMsgs || []).map(m => String(m.content || "")).join("\n");
  console.log("M4 memory reads:", JSON.stringify(reads));
  check("M4 one batched memory read", reads.mgets === 1, JSON.stringify(reads));
  check("M4 memory reads lean (<=3 requests)", reads.total <= 3, JSON.stringify(reads));
  check("M4 relevant memory retrieved", /Captions yellow bottom/.test(brainText) && /captionColor=yellow/.test(brainText), brainText.slice(0, 400));
  check("M4 irrelevant memory excluded", !/Banana recipe/.test(brainText) && !/banana breakfast/.test(brainText), brainText.slice(0, 400));
  check("M4 reply returned", !!(r.reply || "").length, JSON.stringify(r).slice(0, 200));
}

console.log(`\nmemorytest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
