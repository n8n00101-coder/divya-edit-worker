// v124 PHONE-CONTROL intent battery: chat commands map to phone actions
// (the shell accessibility service performs them; results are reported
// by the app from the real service result).
// Run: node phonetest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_phonetest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_phonetest.mjs").href)).default;

const USER = "919999999999";
const TOK = "c".repeat(48);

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
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  return new Response("stub-404", { status: 404 });
};
function makeWorld() {
  const kv = new KVStub();
  return { kv, env: { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "" } };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function post(text, seed) {
  const w = makeWorld();
  if (seed) await seed(w);
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await w.kv.put("sess:" + TOK, USER);
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + TOK }, body: JSON.stringify({ text, lang: "te" }) });
  const res = await worker.fetch(req, w.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}
let pass = 0, fail = 0;
function check(name, cond, extra = "") { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } }

let r = await post("back cheyu");
check("back -> phone/back", r.action && r.action.type === "phone" && r.action.op === "back", JSON.stringify(r.action));
r = await post("home ki vellu");
check("home -> phone/home", r.action && r.action.op === "home", JSON.stringify(r.action));
r = await post("kindhaki scroll cheyu");
check("scroll down", r.action && r.action.op === "scroll_down", JSON.stringify(r.action));
r = await post("paiki scroll cheyu");
check("scroll up", r.action && r.action.op === "scroll_up", JSON.stringify(r.action));
r = await post("tap Search");
check("tap Search", r.action && r.action.op === "tap_text" && /search/i.test(r.action.text || ""), JSON.stringify(r.action));
r = await post("type hello ajju");
check("type text", r.action && r.action.op === "type" && r.action.text === "hello ajju", JSON.stringify(r.action));
r = await post("screen lo em undi");
check("screen state", r.action && r.action.op === "screen", JSON.stringify(r.action));
r = await post("volume increase cheyu");
check("volume up", r.action && r.action.type === "phone" && r.action.op === "volume_up", JSON.stringify(r.action));
r = await post("volume thagginchu");
check("volume down", r.action && r.action.op === "volume_down", JSON.stringify(r.action));
r = await post("valume penchu");
check("volume up misspelled", r.action && r.action.op === "volume_up", JSON.stringify(r.action));
r = await post("Yutueb open chwsi latest telugu news movies lo ekuva videos unna trlugu move play cheyu");
check("typo youtube intent", r.action && r.action.type === "phone" && r.action.op === "yt_play" && /Telugu movie most viewed/.test(r.action.text || ""), JSON.stringify(r.action));
r = await post("instagram lo ajju.test ki hi pampu");
check("insta dm flow", r.action && r.action.type === "phone" && r.action.op === "insta_dm" && /ajju.test/.test(r.action.text || "") && /hi/.test(r.action.text || ""), JSON.stringify(r.action));
r = await post("instagram lo reel upload cheyu");
check("insta upload honest stop no reel", !r.action || r.action.op !== "insta_upload", JSON.stringify(r.action));
r = await post("instagram lo reel upload cheyu", async w => { await w.kv.put(`hist:${USER}:1`, JSON.stringify({ n: 1, state: "done", topic: "Why rejection hurts like real pain", job: "j1" })); await w.kv.put(`histcount:${USER}`, "1"); });
check("insta upload flow after analysis", r.action && r.action.op === "insta_upload" && /rejection/i.test(r.action.text || ""), JSON.stringify(r).slice(0,500));
r = await post("ph lo instagram app open cheyu");
check("ph lo instagram app -> phone open_app", r.action && r.action.type === "phone" && r.action.op === "open_app" && /instagram/i.test(r.action.text || "") && !/Browser blocked/i.test(r.reply || ""), JSON.stringify(r).slice(0, 300));
r = await post("Browser lo kaadhu, ph lo instagram app open cheyu");
check("browser kaadhu correction -> phone open_app", r.action && r.action.type === "phone" && r.action.op === "open_app" && /instagram/i.test(r.action.text || "") && !/browse/i.test(r.reply || ""), JSON.stringify(r).slice(0, 300));
r = await post("google.com open cheyu");
check("website task -> browser", (r.action && r.action.type === "open") || r.browse_started !== undefined, JSON.stringify(r).slice(0, 300));
r = await post("Youtube lo who taught us anedhi channel lo latest long video play cheyu");
check("channel latest long -> phone yt_play", r.action && r.action.type === "phone" && r.action.op === "yt_play" && /who taught us/.test(r.action.text || "") && !/anedhi/.test(r.action.text || ""), JSON.stringify(r).slice(0, 300));
check("channel latest: no refusal/fake link", !/can.t play/i.test(r.reply || "") && !/latest_long_video_id/.test(r.reply || "") && /play chesthunna/.test(r.reply || ""), (r.reply || "").slice(0, 200));
r = await post("Who taught us Channel seach cheyu 7 subscriber unna channel open chesi andhulo latest long video play cheyu");
check("7-subscriber channel -> phone yt_play subs=7", r.action && r.action.type === "phone" && r.action.op === "yt_play" && /who taught us/.test(r.action.text || "") && /"subs":7/.test(r.action.text || "") && !/Browser blocked/i.test(r.reply || "") && !/google\.com\/search/.test(r.reply || ""), JSON.stringify(r).slice(0, 400));
check("7-subscriber reply grammar", /play chesthunna/.test(r.reply || "") && !/chesthunnanu/.test(r.reply || ""), (r.reply || "").slice(0, 200));
r = await post("Youtube lo who taught us channel open cheyy");
check("channel open -> phone yt_channel", r.action && r.action.type === "phone" && r.action.op === "yt_channel" && /who taught us/.test(r.action.text || ""), JSON.stringify(r).slice(0, 400));
check("channel open: no false limitation/English status", !/pani cheyyadhu/i.test(r.reply || "") && !/Doing it on your phone/i.test(r.reply || "") && !/Browser blocked/i.test(r.reply || ""), (r.reply || "").slice(0, 200));
r = await post("YouTube open cheyu");
check("open youtube -> phone app", r.action && r.action.type === "phone" && r.action.op === "open_app" && /youtube/i.test(r.action.text || ""), JSON.stringify(r.action));
r = await post("Open youtube and play sye move in telugu");
check("open youtube and play sye move -> phone yt_play target", r.action && r.action.type === "phone" && r.action.op === "yt_play" && /sye movie telugu/.test(r.action.text || "") && !/youtube and play/.test(r.action.text || ""), JSON.stringify(r).slice(0, 400));
check("sye movie: no browser fallback", !/Browser blocked/i.test(r.reply || "") && !/google\.com\/search/i.test(r.reply || "") && !/Open google\.com/i.test(r.reply || ""), (r.reply || "").slice(0, 200));
check("sye movie reply grammar", /play chesthunna/.test(r.reply || "") && !/chestunnanu/.test(r.reply || ""), (r.reply || "").slice(0, 200));

console.log(`phonetest: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
