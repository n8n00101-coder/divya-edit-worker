// v179 composer add menu: plugin registry, marker parsing, file
// staging, and marker routing through the REAL Worker.
// Unit leg extracts the registry block from divya.js; integration
// leg drives /api/plugins, /api/file/stage and a [[PLUGIN:]] chat
// turn (brain stub records the directive it was given).
// Run: node addmenutest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const API = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ck = (name, cond, extra = "") => { if (cond) pass++; else { fail++; console.log("FAIL", name, String(extra).slice(0, 200)); } };

const grabBlock = s => { const a = s.indexOf("// ===== v179 composer add menu"); const b = s.indexOf("// ===== v179 composer add menu — end ====="); return a < 0 || b < 0 ? "" : s.slice(a, b); };
ck("registry block present in divya.js", grabBlock(SRC).length > 1000);
ck("registry block mirrored in app_api.js", grabBlock(SRC) === grabBlock(API));
ck("wiring: chatFirst routes markers", SRC.includes("(PLUGIN|FILE):"));
ck("wiring: brain gets plugin directive", SRC.includes("pluginDirective(addMk.plugin)"));
ck("wiring: brief carries plugin + file", SRC.includes("Attached file staged as upl:"));

const F = new Function(grabBlock(SRC) + "\nreturn { pluginRegistry, parseAddMarkers, pluginDirective };")();
const reg = F.pluginRegistry();
ck("registry has 24 styles + 6 voice tools", reg.length === 30 && reg.filter(p => p.group === "styles").length === 24 && reg.filter(p => p.group === "voice").length === 6, JSON.stringify(reg.length));
ck("style parse", F.parseAddMarkers("video cheyu [[PLUGIN: style:B]]").plugin?.id === "style:B");
ck("tool parse", F.parseAddMarkers("[[PLUGIN: tool:transcribe]] ee audio").plugin?.kind === "tool");
ck("unknown plugin rejected", F.parseAddMarkers("[[PLUGIN: tool:rm_rf]]").plugin === null);
ck("bad style rejected", F.parseAddMarkers("[[PLUGIN: style:Z]]").plugin === null);
ck("file parse", F.parseAddMarkers("chudu [[FILE: abc12345]]").fileId === "abc12345");
ck("directive names the style", F.pluginDirective(F.parseAddMarkers("[[PLUGIN: style:E]]").plugin).includes("Mind map"));

// ---- integration leg: real Worker ----
writeFileSync("/tmp/_divya_addmenu.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_addmenu.mjs").href)).default;
class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } if (t === "arrayBuffer") return new TextEncoder().encode(typeof v === "string" ? v : "").buffer; return v; }
  async put(k, v) { this.m.set(k, v); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }
  async mget(keys) { const o = {}; for (const k of keys) if (this.m.has(k)) o[k] = this.m.get(k); return o; }
}
let brainSaw = "";
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com")) { brainSaw = String(opts.body || ""); return Response.json({ choices: [{ message: { content: "Sare, chusthunna." } }] }); }
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};
const kv = new KVStub();
const env = { KV: kv, OWNERS: "919999999999", FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "" };
const ctx = { waitUntil() {} };
await kv.put("sess:" + "c".repeat(48), "919999999999");
const H = { authorization: "Bearer " + "c".repeat(48) };

{ const r = await worker.fetch(new Request("https://worker.test/api/plugins", { headers: H }), env, ctx);
  const j = await r.json().catch(() => ({}));
  ck("GET /api/plugins lists registry", j.ok === true && j.plugins.length === 30, JSON.stringify(j).slice(0, 160)); }

let stagedId = "";
{ const fd = new FormData(); fd.append("file", new Blob(["hello julie file"], { type: "text/plain" }), "note.txt");
  const r = await worker.fetch(new Request("https://worker.test/api/file/stage", { method: "POST", headers: H, body: fd }), env, ctx);
  const j = await r.json().catch(() => ({}));
  stagedId = j.staged || "";
  ck("file/stage stores + returns id", j.ok === true && !!stagedId, JSON.stringify(j));
  const meta = JSON.parse(kv.m.get("filemeta:" + stagedId) || "null");
  ck("filemeta carries text excerpt", !!meta && meta.excerpt.includes("hello julie file"), JSON.stringify(meta)); }

{ const fd = new FormData(); fd.append("file", new Blob([new Uint8Array(17 * 1048576)], { type: "application/pdf" }), "big.pdf");
  const r = await worker.fetch(new Request("https://worker.test/api/file/stage", { method: "POST", headers: H, body: fd }), env, ctx);
  ck("file/stage rejects >16MB", r.status === 413, String(r.status)); }

{ const r = await worker.fetch(new Request("https://worker.test/api/assist", { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify({ text: `Ee file chudu [[FILE: ${stagedId}]] [[PLUGIN: style:E]]`, lang: "te" }) }), env, ctx);
  const j = await r.json().catch(() => ({}));
  ck("marker turn answered", j.ok === true && !!(j.reply || ""), JSON.stringify(j).slice(0, 160));
  ck("brain saw plugin directive", brainSaw.includes("PLUGIN SELECTED BY USER") && brainSaw.includes("Mind map"), brainSaw.slice(0, 200));
  ck("brain saw file excerpt", brainSaw.includes("hello julie file"), brainSaw.slice(0, 200));
  ck("markers stripped from reply", !/\[\[(PLUGIN|FILE):/.test(j.reply || ""), j.reply); }

console.log(`\naddmenutest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
