// Groq mini route-C wiring (dec20): exact Groq steps in keys goal,
// goto allowlist + key_ready seal callback in chat phone brain/step,
// keys/save test-then-seal, queue counts done only when sealed+verified.
// Run: node groqminitest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_groqmini.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_groqmini.mjs").href)).default;
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK: kek, RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "o/r", OWNERS: "919999999999", FRIENDS: "", GROQ_KEY: "gsk_" + "d".repeat(40), WA_TOKEN: "t", PHONE_ID: "1" };
const ctx = { ps: [], waitUntil(p) { this.ps.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
let brainReply = "";
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.groq.com/openai/v1/chat/completions")) return Response.json({ choices: [{ message: { content: brainReply } }] });
  if (u.includes("api.groq.com/openai/v1/models")) return Response.json({ data: [{ id: "llama-3.3-70b-versatile", active: true }] });
  return new Response("nf", { status: 404 });
};
async function call(method, p, body, token) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
let pass = 0, fail = 0;
const ck = (n, c, x = "") => { if (c) { pass++; console.log("ok  ", n); } else { fail++; console.log("FAIL", n, x); } };

const su = await call("POST", "/api/auth/signup", { name: "Groq Mini Test", email: "groqmini@example.test", password: "Test-pass-12345", lang: "te" });
const tok = su.json && su.json.token;
ck("signup 200", su.status === 200 && !!tok, su.text.slice(0, 200));
const order = await call("POST", "/api/chat", { text: "Groq okkate target. Nuvve Groq account create chesi, API key create chesi, seal chesi, verify chesi naa keys lo add cheyu. Vere provider vaddu.", lang: "te" }, tok);
ck("order intent keys queue total 1 groq", order.json && order.json.intent === "keys" && order.json.keysQueue && order.json.keysQueue.total === 1 && order.json.keysQueue.current === "groq", JSON.stringify(order.json).slice(0, 300));
const pt = await call("GET", "/api/phone-task", undefined, tok);
const task = pt.json && pt.json.task;
ck("mini task queued keysProvider groq", !!task && task.keysProvider === "groq" && task.state === "queued", JSON.stringify(task).slice(0, 200));
ck("goal exact groq steps <=500", !!task && task.goal.length <= 500 && task.goal.includes("console.groq.com/keys") && task.goal.includes("Continue with Google") && task.goal.includes("Create API Key") && task.goal.includes("key_ready"), task && task.goal);
const snap = { text: "Create an account or login Continue with Google Continue with email", foregroundPackage: "mini.browser" };
brainReply = JSON.stringify({ action: "goto", url: "https://console.groq.com/keys" });
let st = await call("POST", "/api/phone-task/step", { id: task.id, snapshot: snap, driver: "rig1" }, tok);
ck("goto groq keys allowed", st.json && st.json.action && st.json.action.action === "goto" && st.json.action.url === "https://console.groq.com/keys", JSON.stringify(st.json).slice(0, 200));
brainReply = JSON.stringify({ action: "goto", url: "https://evil.example.test/keys" });
st = await call("POST", "/api/phone-task/step", { id: task.id, snapshot: snap, driver: "rig1" }, tok);
ck("goto evil blocked", st.json && st.json.action && st.json.action.action === "fail", JSON.stringify(st.json).slice(0, 200));
brainReply = JSON.stringify({ action: "key_ready" });
st = await call("POST", "/api/phone-task/step", { id: task.id, snapshot: { text: "API key created gsk_[redacted]", foregroundPackage: "mini.browser" }, driver: "rig1" }, tok);
ck("key_ready carries provider only", st.json && st.json.action && st.json.action.action === "key_ready" && st.json.action.provider === "groq" && !JSON.stringify(st.json.action).includes("gsk_"), JSON.stringify(st.json).slice(0, 200));
// app-side seal callback equivalent: keys/save tests then seals (dummy key, mocked models)
const dummy = "gsk_" + "x".repeat(48);
const save = await call("POST", "/api/keys/save", { provider: "groq", key: dummy, consent: true }, tok);
ck("keys/save seal ok, value not echoed", save.json && save.json.ok === true && !save.text.includes(dummy), save.text.slice(0, 200));
brainReply = JSON.stringify({ action: "done", answer: "Groq key sealed" });
st = await call("POST", "/api/phone-task/step", { id: task.id, snapshot: snap, driver: "rig1" }, tok);
ck("done step", st.json && st.json.action && st.json.action.action === "done", JSON.stringify(st.json).slice(0, 200));
await Promise.all(ctx.ps.splice(0));
const status = await call("GET", "/api/setup/status", undefined, tok);
ck("own keys 0->1 sealed+verified", status.json && status.json.ownKeyCount === 1, JSON.stringify(status.json).slice(0, 300));
ck("queue done groq", status.json && status.json.keysQueue && (status.json.keysQueue.done || []).includes("groq"), JSON.stringify(status.json && status.json.keysQueue));
console.log(`\ngroqminitest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
