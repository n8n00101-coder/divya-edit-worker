// v124 YT-PLAY battery: "play X" must resolve to a real watch URL (the
// video itself), never only a search page that plays nothing.
//  - API route: shared YouTube token search returns a videoId.
//  - HTML route: no token -> public results page first videoId.
//  - Fallback: neither works -> honest search link, no "playing" claim.
// Run: node ytplaytest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_ytplaytest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_ytplaytest.mjs").href)).default;

const USER = "919999999999";
const TOK = "b".repeat(48);
let MODE = "api"; // api | html | none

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
  if (u.includes("api.groq.com")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  if (u.includes("googleapis.com/youtube/v3/search")) {
    if (MODE === "api") return Response.json({ items: [{ id: { videoId: "dQw4w9WgXcQ" } }] });
    return Response.json({ items: [] });
  }
  if (u.includes("youtubei/v1/search")) {
    if (MODE === "innertube") return Response.json({ contents: [{ videoRenderer: { videoId: "innertube01" } }] });
    return Response.json({});
  }
  if (u.includes("youtube.com/results")) {
    if (MODE === "html") return new Response('<html>{"videoId":"abcDEF12345"}</html>', { status: 200 });
    return new Response("<html>no results</html>", { status: 200 });
  }
  return new Response("stub-404", { status: 404 });
};

function makeWorld(withToken) {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "" };
  return { kv, env, withToken };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function post(world, text) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await world.kv.put("sess:" + TOK, USER);
  if (world.withToken) await world.kv.put("tok:" + USER + ":youtube", JSON.stringify({ access_token: "yt-test-token", at: Date.now(), expires_in: 3600 }));
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + TOK }, body: JSON.stringify({ text, lang: "te" }) });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}

let pass = 0, fail = 0;
function check(name, cond, extra = "") { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } }

// 1. API route resolves a watch URL.
MODE = "api";
let r = await post(makeWorld(true), "play telugu song");
check("api: action is play", r.action && r.action.type === "play", JSON.stringify(r.action));
check("api: watch url", r.action && r.action.url === "https://www.youtube.com/watch?v=dQw4w9WgXcQ", JSON.stringify(r.action));
check("api: videoId carried", r.action && r.action.videoId === "dQw4w9WgXcQ");
check("api: reply says opening in mini screen (phone outcome reported by app)", /mini screen lo open chestunna/i.test(r.reply || ""), r.reply);

// 2. HTML route (no token) resolves a watch URL.
MODE = "html";
r = await post(makeWorld(false), "play telugu song");
check("html: watch url", r.action && r.action.url === "https://www.youtube.com/watch?v=abcDEF12345", JSON.stringify(r.action));

// 2b. Innertube route (no token): videoRenderer id resolves a watch URL.
MODE = "innertube";
r = await post(makeWorld(false), "play telugu song");
check("innertube: watch url", r.action && r.action.url === "https://www.youtube.com/watch?v=innertube01", JSON.stringify(r.action));

// 3. Fallback: honest search link, no playing claim.
MODE = "none";
r = await post(makeWorld(false), "play telugu song");
check("fallback: search url", r.action && /results\?search_query=/.test(r.action.url || ""), JSON.stringify(r.action));
check("fallback: no false playing claim", !/play chestunna/i.test(r.reply || ""), r.reply);

console.log(`ytplaytest: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
