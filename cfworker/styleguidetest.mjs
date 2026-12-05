// v173 STYLE-GUIDE battery (Hark guide 2026-12-05): proves the
// lecture-generation half of the guide — the 8-step arc prompt,
// deterministic arc tagging in structureVisual, the section 9
// styleCodeFor matrix, and evidence source text surviving parsing.
// Run: node styleguidetest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const DIVYA = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const APPAPI = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_styleguide.mjs", DIVYA);
const worker = (await import(pathToFileURL("/tmp/_divya_styleguide.mjs").href)).default;

let pass = 0, fail = 0;
const T = (name, cond, extra = "") => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } };

function extractFn(src, name) {
  const start = src.indexOf("function " + name + "(");
  if (start < 0) return "";
  let depth = 0;
  for (let j = src.indexOf("{", start); j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  return "";
}

// Both deploy files carry identical guide functions + arc prompt.
for (const fn of ["arcForCard", "styleCodeFor"]) {
  const a = extractFn(DIVYA, fn), b = extractFn(APPAPI, fn);
  T(fn + " present in both files", a.length > 100 && b.length > 100);
  T(fn + " identical in both files", a === b);
}
for (const [label, src] of [["divya", DIVYA], ["app_api", APPAPI]]) {
  T(label + " prompt keeps output format", /TITLE:/.test(src) && /STYLE: steps\|compare\|timeline\|flow\|parts/.test(src) && /DETAIL:/.test(src));
  T(label + " prompt has 8-step arc", /1 hook/.test(src) && /2 big question/.test(src) && /3 intuition/.test(src) && /4 build step by step/.test(src) && /5 misconception/.test(src) && /6 evidence/.test(src) && /7 recap/.test(src) && /8 open question/.test(src));
  T(label + " prompt evidence source rule", /source named in the line, never invented/.test(src) && /many people think X, actually/.test(src) && /3 key points/.test(src));
}

// styleCodeFor matrix (guide section 9), direct unit checks.
const styleCodeFor = new Function(extractFn(DIVYA, "styleCodeFor") + "; return styleCodeFor;")();
const CASES = [
  ["Girl", "girl wipes tears sadly", "build", "X"],
  ["Mother", "mother holds child hand", "intuition", "A"],
  ["Steps", "first heat then steam rises", "build", "F"],
  ["Marks", "marks become models and meaning", "build", "D"],
  ["Years", "twenty years later tree grows", "build", "G"],
  ["Journey", "child walks road to school", "build", "U"],
  ["Cat Dog", "cat vs dog difference", "build", "T"],
  ["Both", "both share common habits overlap", "build", "H"],
  ["Reasons", "many reasons branches of ideas", "build", "E"],
  ["Levels", "pyramid levels foundation strong", "build", "J"],
  ["Iceberg", "hidden iceberg under water", "build", "K"],
  ["Cycle", "water cycle repeats malli malli", "build", "O"],
  ["Students", "7 of 10 students pass", "build", "P"],
  ["Study", "NASA study says oxygen rises", "evidence", "V"],
  ["System", "system input output pipeline works", "build", "N"],
  ["Fraction", "fraction equation maths simple", "build", "Q"],
  ["Quote", "main message quote remember this line", "build", "R"],
  ["Recap", "remember seed water sunlight", "recap", "B"],
  ["Seed", "picture a seed waiting", "hook", "W"],
  ["Question", "what do you think next", "open", "X"],
];
for (const [h, l, a, want] of CASES) {
  const got = styleCodeFor(h, l, a);
  T("styleCodeFor " + want + " for " + h, got === want, "got " + got);
}
T("styleCodeFor always A-X", CASES.every(([h, l, a]) => /^[A-X]$/.test(styleCodeFor(h, l, a))));

// End-to-end: stubbed brain returns an arc-ordered raw lecture;
// structureVisual must tag arcs in order and keep the evidence source.
const USER = "919999999999";
const CHAT_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null; const t = typeof opts === "string" ? opts : (opts && opts.type) || "text"; if (t === "json") { try { return JSON.parse(v); } catch { return null; } } if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer; return v; }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}
let lastSys = "";
const RAW = "TITLE: Plant Food Making\nSTYLE: flow\nFLOW: Sunlight -> Leaf -> Food -> Oxygen\n1. Seed: picture a small seed waiting\n2. Leaf: why does leaf need sunlight\n3. Kitchen: kitchen water boils laaga example\n4. Root: first roots drink water slowly\n5. Soil: many people think plants eat soil actually\n6. Study: NASA study says plants release oxygen\n7. Plant: remember seed water sunlight grow\n8. Question: what do you think happens next\nDETAIL: Leaf: leaf kitchen laaga food chesthundi\nDETAIL: Water: roots water leaf varaku pampisthayi";
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) return Response.json({ messages: [{ id: "wamid.test" }] });
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: CHAT_MODELS.map(id => ({ id, active: true })) });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) {
    let msgs = []; try { msgs = JSON.parse(opts.body || "{}").messages || []; } catch {}
    lastSys = (msgs.find(m => m.role === "system") || {}).content || "";
    return Response.json({ choices: [{ message: { content: /small child/.test(lastSys) ? RAW : "Sare, artham ayindhi." } }] });
  }
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  if (u.includes("openrouter.ai") || u.includes("generativelanguage.googleapis.com")) return Response.json({ error: "stub-down" }, { status: 500 });
  return new Response("stub-404", { status: 404 });
};
const kv = new KVStub();
const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", GH_TOKEN: "gh-test", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", AI: { async run() { return {}; } } };
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
await kv.put("sess:" + "a".repeat(48), USER);
const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + "a".repeat(48) }, body: JSON.stringify({ text: "photosynthesis explain cheyu simple ga", lang: "te" }) });
const res = await worker.fetch(req, env, ctx); await drain(ctx);
const d = await res.json().catch(() => ({}));

T("brain prompt carries arc", /1 hook/.test(lastSys) && /5 misconception/.test(lastSys) && /6 evidence/.test(lastSys) && /8 open question/.test(lastSys));
T("visual payload present", !!(d.visual && d.visual.cards && d.visual.cards.length === 8), JSON.stringify(d).slice(0, 200));
const arcs = (d.visual ? d.visual.cards.map(c => c.arc) : []);
T("arc phases in order", JSON.stringify(arcs) === JSON.stringify(["hook", "question", "intuition", "build", "misconception", "evidence", "recap", "open"]), JSON.stringify(arcs));
const codes = (d.visual ? d.visual.cards.map(c => c.styleCode) : []);
T("card style codes follow matrix", JSON.stringify(codes) === JSON.stringify(["W", "X", "A", "F", "T", "V", "B", "X"]), JSON.stringify(codes));
T("existing card fields kept", d.visual && d.visual.cards.every(c => typeof c.head === "string" && typeof c.line === "string" && typeof c.vis === "string" && c.vis.length > 2));
T("model classification kept", d.visual && typeof d.visual.model === "string" && d.visual.model.length > 0, JSON.stringify(d.visual || {}).slice(0, 160));
const ev = d.visual ? d.visual.cards.find(c => c.arc === "evidence") : null;
T("evidence keeps source text", !!ev && /NASA/.test(ev.line) && /study/.test(ev.line), ev ? ev.line : "no evidence card");
T("details tagged too", d.visual && (d.visual.details || []).length >= 1 && d.visual.details.every(c => /^[A-X]$/.test(c.styleCode || "") && typeof c.arc === "string"), JSON.stringify(d.visual && d.visual.details));

console.log("\nstyleguidetest: " + pass + " passed, " + fail + " failed");
if (fail) process.exitCode = 1;
