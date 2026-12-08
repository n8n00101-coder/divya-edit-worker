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
async function post(text) {
  const w = makeWorld();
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
check("tap Search", r.action && r.action.op === "tap_text" && r.action.text === "Search", JSON.stringify(r.action));
r = await post("type hello ajju");
check("type text", r.action && r.action.op === "type" && r.action.text === "hello ajju", JSON.stringify(r.action));
r = await post("screen lo em undi");
check("screen state", r.action && r.action.op === "screen", JSON.stringify(r.action));
r = await post("YouTube open cheyu");
check("open youtube launches installed app", r.action && r.action.type === "phone" && r.action.op === "open_app" && r.action.text === "YouTube", JSON.stringify(r.action));

console.log(`phonetest: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
