// v180 Instagram DM automation battery: rule matching, template
// rendering, queue/approval flow, disconnected-state honesty, and
// the rate-limit stop — against the REAL Worker with a stubbed
// Graph API (named as a stub; no real Instagram traffic).
// Run: node dmtest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const API = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ck = (name, cond, extra = "") => { if (cond) pass++; else { fail++; console.log("FAIL", name, String(extra).slice(0, 220)); } };

const grabBlock = s => { const a = s.indexOf("// ===== v180 Instagram DM automation"); const b = s.indexOf("// ===== v180 Instagram DM automation — end ====="); return a < 0 || b < 0 ? "" : s.slice(a, b); };
ck("dm block present + mirrored", grabBlock(SRC).length > 1000 && grabBlock(SRC) === grabBlock(API));
ck("messaging scopes requested", SRC.includes("instagram_manage_messages") && SRC.includes("pages_messaging"));
ck("send passes broker + audit", SRC.includes('permCheck(env, n, "message_send"') && SRC.includes("dmSend"));

const F = new Function(grabBlock(SRC) + "\nreturn { dmMatch, dmRender, dmRateLimited };")();
ck("keyword match case-insensitive", F.dmMatch({ type: "keyword", keyword: "Link" }, "LINK ivvu please"));
ck("keyword no-match", !F.dmMatch({ type: "keyword", keyword: "price" }, "link ivvu"));
ck("disabled rule never matches", !F.dmMatch({ type: "keyword", keyword: "link", enabled: false }, "link"));
ck("welcome matches any", F.dmMatch({ type: "welcome" }, "hi"));
ck("template renders name", F.dmRender("Hi {name}, link: x", { name: "ajju" }) === "Hi ajju, link: x");
ck("rate limit codes", F.dmRateLimited({ error: { code: 613 } }, 400) && F.dmRateLimited({}, 429) && !F.dmRateLimited({}, 200));

writeFileSync("/tmp/_divya_dm.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_dm.mjs").href)).default;
class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } if (t === "arrayBuffer") return new TextEncoder().encode(typeof v === "string" ? v : "").buffer; return v; }
  async put(k, v) { this.m.set(k, v); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }
  async mget(keys) { const o = {}; for (const k of keys) if (this.m.has(k)) o[k] = this.m.get(k); return o; }
}
let MODE = "disconnected"; // disconnected | ready | ratelimit
let sentBodies = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) {
    if (MODE === "ratelimit") return Response.json({ error: { code: 613, message: "rate" } }, { status: 400 });
    if (u.includes("me/accounts")) return Response.json({ data: [{ id: "page1", name: "P", access_token: "ptok", instagram_business_account: { id: "ig1", username: "todays__ai" } }] });
    if (u.includes("me/permissions")) return Response.json({ data: [{ permission: "instagram_manage_messages", status: "granted" }, { permission: "pages_messaging", status: "granted" }] });
    if (u.includes("/media?")) return Response.json({ data: [{ id: "media1" }] });
    if (u.includes("/comments?")) return Response.json({ data: [{ id: "c1", text: "LINK ivvu", username: "fan1", from: { id: "u1", username: "fan1" } }, { id: "c2", text: "nice video", username: "fan2", from: { id: "u2" } }] });
    if (u.includes("/conversations?")) return Response.json({ data: [] });
    if (u.includes("/messages")) { sentBodies.push(JSON.parse(opts.body || "{}")); return Response.json({ message_id: "m1" }); }
    return Response.json({});
  }
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com")) return Response.json({ choices: [{ message: { content: "Sare." } }] });
  return new Response("stub-404", { status: 404 });
};
const kv = new KVStub();
const U = "919999999999";
const env = { KV: kv, OWNERS: U, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "" };
const ctx = { waitUntil() {} };
await kv.put("sess:" + "d".repeat(48), U);
const api = async (path, body, method = "POST") => {
  const r = await worker.fetch(new Request("https://worker.test/api/" + path, { method, headers: { authorization: "Bearer " + "d".repeat(48), "content-type": "application/json" }, body: method === "POST" ? JSON.stringify(body || {}) : undefined }), env, ctx);
  return { status: r.status, j: await r.json().catch(() => ({})) };
};

// disconnected honesty: no IG token -> state says not connected
{ const r = await api("dm/state", null, "GET");
  ck("disconnected state honest", r.j.ok === true && r.j.connected === false && r.j.messagingReady === false, JSON.stringify(r.j)); }

// rule + toggle, still disconnected: check queues nothing, approve cannot send
await api("dm/rules", { name: "Link rule", type: "keyword", keyword: "link", template: "Hi {name}, link ikkada: https://example.com" });
await api("dm/toggle", { enabled: true });
{ const r = await api("dm/check", {});
  ck("disconnected check adds nothing", r.j.added === 0 && r.j.connected === false, JSON.stringify(r.j).slice(0, 160)); }

// connected + messaging ready: comment match queues one entry (dedupe: c2 no match)
MODE = "ready";
await kv.put(`tok:${U}:instagram`, JSON.stringify({ access_token: "igtok", at: Date.now() }));
await kv.delete(`dmcheck:${U}`);
{ const r = await api("dm/check", {});
  ck("check queues keyword entry", r.j.added === 1 && r.j.queue.length === 1, JSON.stringify(r.j).slice(0, 220));
  ck("entry rendered from template", (r.j.queue[0] || {}).text === "Hi fan1, link ikkada: https://example.com", JSON.stringify(r.j.queue[0]));
  ck("entry awaits approval (no auto-send)", (r.j.queue[0] || {}).state === "awaiting_approval");
  ck("nothing sent before approval", sentBodies.length === 0); }

// approve -> sends via Graph private reply + audited
{ const st = await api("dm/state", null, "GET");
  const id = st.j.queue[0].id;
  const r = await api("dm/approve", { id });
  ck("approve sends", r.j.ok === true && r.j.entry.state === "sent", JSON.stringify(r.j).slice(0, 200));
  ck("send used comment private reply", sentBodies.length === 1 && sentBodies[0].recipient.comment_id === "c1", JSON.stringify(sentBodies[0]));
  const audit = await api("audit?limit=10", null, "GET");
  ck("send audited", (audit.j.entries || []).some(e => e.cls === "message_send" && e.result === "done"), JSON.stringify(audit.j).slice(0, 200)); }

// dedupe: second check does not re-queue the same comment
await kv.delete(`dmcheck:${U}`);
{ const r = await api("dm/check", {});
  ck("comment deduped", r.j.added === 0, JSON.stringify(r.j).slice(0, 160)); }

// rate limit: batch stops, cooldown set, state reports it
MODE = "ratelimit";
await kv.delete(`dmcheck:${U}`); await kv.delete(`dmcool:${U}`);
{ const r = await api("dm/check", {});
  ck("rate limit stops batch", r.j.rateLimited === true && r.j.added === 0, JSON.stringify(r.j).slice(0, 160));
  ck("cooldown recorded", !!(await kv.get(`dmcool:${U}`))); }

console.log(`\ndmtest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
