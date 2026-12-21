// dec22 githubacct rig: generic account creation setup-runner route.
// "GitHub account create cheyu" on a LOCAL_RUNNER host must dispatch a
// setup-runner job (provider github, flow github) — NOT queue a mini
// phone task a fresh/web user cannot claim (live wall Dec22 executor
// null). Negated / unnamed-service orders start nothing.
// Run: node githubaccttest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_githubaccttest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_githubaccttest.mjs").href)).default;
const USER = "919999999999", TOK = "a".repeat(48);
class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) { const v = this.m.has(k) ? this.m.get(k) : null; if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer; return v; }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};
function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", LOCAL_RUNNER: "1" };
  return { kv, env };
}
async function post(world, text) {
  const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } };
  await world.kv.put("sess:" + TOK, USER);
  await world.kv.put(`setupconsent:${USER}`, JSON.stringify({ at: Date.now(), scope: "keys", email: "test+julie@example.com" }));
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + TOK }, body: JSON.stringify({ text, lang: "te" }) });
  const res = await worker.fetch(req, world.env, ctx);
  for (let i = 0; i < 6; i++) { const ps = promises.splice(0); if (!ps.length) break; await Promise.all(ps); }
  return res.json().catch(() => ({}));
}
let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) { pass++; console.log("ok   " + n); } else { fail++; console.log("WRONG " + n + " " + x); } };
// G1 account-only order -> setup-runner dispatch, no mini task
{
  const w = makeWorld();
  const r = await post(w, "GitHub account create cheyu");
  check("G1 intent screentask", r.intent === "screentask", Object.keys(r).join(","));
  check("G1 executor setup-runner", r.executor === "setup-runner", JSON.stringify(r).slice(0, 300));
  check("G1 setup_started", r.setup_started === true);
  const chain = JSON.parse(w.kv.m.get(`setupchain:${USER}`) || "null");
  check("G1 chain github only", !!chain && JSON.stringify(chain.providers) === '["github"]' && !!chain.current, JSON.stringify(chain).slice(0, 200));
  const job = chain && JSON.parse(w.kv.m.get(`setupjob:${chain.current}`) || "null");
  check("G1 job flow github queued", !!job && job.provider === "github" && job.flow === "github" && job.state === "queued", JSON.stringify(job).slice(0, 200));
  check("G1 job email designated", !!job && job.email === "test+julie@example.com");
  check("G1 no phone task", ![...w.kv.m.keys()].some(k => k.includes("phonetask") || k.startsWith("sixphone")));
}
// G2 negated order starts nothing
{
  const w = makeWorld();
  const r = await post(w, "GitHub account create cheyyaku");
  check("G2 negated no chain", !w.kv.m.has(`setupchain:${USER}`), JSON.stringify(r).slice(0, 200));
}
// G3 unnamed service asks which, no chain
{
  const w = makeWorld();
  const r = await post(w, "oka kotha account create cheyu");
  check("G3 account-which", r.intent === "account-which", JSON.stringify(r).slice(0, 200));
  check("G3 no chain", !w.kv.m.has(`setupchain:${USER}`));
}
console.log(`githubaccttest ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
