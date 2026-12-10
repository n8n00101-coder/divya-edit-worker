// Julie helper API routing battery: POST /api/helper routes one op
// set to phone (action for the app/shell) or cloud (queued helperjob
// for the runner), auth-gated, risky ops behind the permission gate.
// Run: node cfworker/helpertest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_helpertest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_helpertest.mjs").href)).default;

const USER = "919999999999", OTHER = "918888888888";
const TOK = "c".repeat(48), TOK2 = "d".repeat(48);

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
globalThis.fetch = async () => new Response("stub-404", { status: 404 });

const kv = new KVStub();
const env = { KV: kv, OWNERS: USER, FRIENDS: OTHER, GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "", RUNNER_KEY: "rk-test" };
await kv.put("sess:" + TOK, USER);
await kv.put("sess:" + TOK2, OTHER);
const ctx = { waitUntil() {} };

async function call(method, path, { tok = TOK, body, headers = {} } = {}) {
  const req = new Request("https://worker.test" + path, {
    method,
    headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const res = await worker.fetch(req, env, ctx);
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
let pass = 0, fail = 0;
function check(name, cond, extra = "") { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name, extra); } }

// auth gate
let r = await call("POST", "/api/helper", { tok: null, body: { target: "phone", op: "screen" } });
check("unauth helper -> 401", r.status === 401, JSON.stringify(r));

// phone routing: non-risky op returns the phone action, not executed
r = await call("POST", "/api/helper", { body: { target: "phone", op: "screen" } });
check("phone screen -> phone action, executed:false",
  r.status === 200 && r.json.action?.type === "phone" && r.json.action.op === "screen" && r.json.executed === false, JSON.stringify(r.json));
// default target is phone
r = await call("POST", "/api/helper", { body: { op: "home" } });
check("default target phone", r.json.target === "phone" && r.json.action.op === "home", JSON.stringify(r.json));

// risky op gate: no Allow -> 403 needs_allow; explicit allow -> routed
r = await call("POST", "/api/helper", { body: { target: "phone", op: "tap_text", args: { text: "Search" } } });
check("phone tap_text without Allow -> 403 needs_allow",
  r.status === 403 && r.json.error === "needs_allow" && r.json.needsAllow === true, JSON.stringify(r.json));
r = await call("POST", "/api/helper", { body: { target: "phone", op: "tap_text", args: { text: "Search" }, allow: true } });
check("phone tap_text with allow -> action with text",
  r.status === 200 && r.json.action.op === "tap_text" && r.json.action.text === "Search", JSON.stringify(r.json));

// validation: bad target/op, shell on phone, bad coords
r = await call("POST", "/api/helper", { body: { target: "mars", op: "screen" } });
check("bad target -> 400", r.status === 400 && r.json.error === "bad_target", JSON.stringify(r.json));
r = await call("POST", "/api/helper", { body: { target: "cloud", op: "explode" } });
check("bad op -> 400", r.status === 400 && r.json.error === "bad_op", JSON.stringify(r.json));
r = await call("POST", "/api/helper", { body: { target: "phone", op: "shell", args: { command: "whoami" }, allow: true } });
check("shell on phone -> unsupported", r.status === 400 && r.json.error === "unsupported", JSON.stringify(r.json));
r = await call("POST", "/api/helper", { body: { target: "cloud", op: "tap_point", args: { x: -5, y: 1 }, allow: true } });
check("bad coords -> 400", r.status === 400 && r.json.error === "bad_args", JSON.stringify(r.json));

// cloud routing: queued, owner-only readback
r = await call("POST", "/api/helper", { body: { target: "cloud", op: "doctor", args: { evil: "rm -rf /" } } });
check("cloud doctor queued, not executed",
  r.status === 200 && r.json.queued === true && r.json.executed === false && !!r.json.job, JSON.stringify(r.json));
const job1 = r.json.job;
const rec1 = JSON.parse(await kv.get("helperjob:" + job1));
check("queued record: args whitelisted, approved:false for non-risky",
  rec1.state === "queued" && rec1.approved === false && !("evil" in rec1.args), JSON.stringify(rec1));
r = await call("GET", "/api/helper?id=" + job1);
check("owner reads queued job", r.status === 200 && r.json.state === "queued", JSON.stringify(r.json));
r = await call("GET", "/api/helper?id=" + job1, { tok: TOK2 });
check("other user cannot read job -> 404", r.status === 404, JSON.stringify(r.json));

// runner pickup: key required, claim flips state, second poll empty
r = await call("GET", "/api/helper/runner/next", { tok: null });
check("runner next without key -> 403", r.status === 403, JSON.stringify(r));
r = await call("GET", "/api/helper/runner/next", { tok: null, headers: { "x-runner-key": "rk-test" } });
check("runner next claims oldest queued job",
  r.status === 200 && r.json.job?.id === job1 && r.json.job.op === "doctor" && !("n" in r.json.job), JSON.stringify(r.json));
r = await call("GET", "/api/helper/runner/next", { tok: null, headers: { "x-runner-key": "rk-test" } });
check("runner next empty after claim", r.json.job === null, JSON.stringify(r.json));
r = await call("POST", "/api/helper/runner/result", { tok: null, headers: { "x-runner-key": "rk-test" }, body: { id: job1, result: { ok: true, op: "doctor", supported: { shell: true } } } });
check("runner result accepted", r.status === 200 && r.json.ok === true, JSON.stringify(r.json));
r = await call("GET", "/api/helper?id=" + job1);
check("owner reads done result", r.json.state === "done" && r.json.result.ok === true, JSON.stringify(r.json));

// cloud risky: gate applies, approved rides the record, typed text scrubbed
r = await call("POST", "/api/helper", { body: { target: "cloud", op: "type", args: { text: "secret words" } } });
check("cloud type without Allow -> 403", r.status === 403 && r.json.error === "needs_allow", JSON.stringify(r.json));
r = await call("POST", "/api/helper", { body: { target: "cloud", op: "type", args: { text: "secret words" }, allow: true } });
const job2 = r.json.job;
check("cloud type with allow queued", r.status === 200 && !!job2, JSON.stringify(r.json));
r = await call("GET", "/api/helper/runner/next", { tok: null, headers: { "x-runner-key": "rk-test" } });
check("claimed type job carries approved:true + text for runner",
  r.json.job?.id === job2 && r.json.job.approved === true && r.json.job.args.text === "secret words", JSON.stringify(r.json));
await call("POST", "/api/helper/runner/result", { tok: null, headers: { "x-runner-key": "rk-test" }, body: { id: job2, result: { ok: false, error: "unsupported" } } });
const rec2 = JSON.parse(await kv.get("helperjob:" + job2));
check("failed result settles job, typed text scrubbed from KV",
  rec2.state === "failed" && !("text" in (rec2.args || {})), JSON.stringify(rec2));

// cloud shell: allowlisted name queued (runner enforces the allowlist)
r = await call("POST", "/api/helper", { body: { target: "cloud", op: "shell", args: { command: "whoami" }, allow: true } });
check("cloud shell queued with allow", r.status === 200 && r.json.queued === true, JSON.stringify(r.json));

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
