// Linger-mode (WhatsApp) bridge + model proxy battery: drives the
// REAL Worker /webhook + /api handlers with stubbed providers.
// Run: node lingertest.mjs. Exit 0 = all expectations met.
// 2026-12-07 reconcile: Linger pieces merged into main from the Dec 3
// backup. Keys now read via main's openKeyPool (PR #228); the Dec 3
// poolKeys helper is gone. L4 adapted: nodRoute was never merged into
// main, so the nod half only checks the linger-side guard (a typed
// "nod on" clears linger mode; nodmode itself is never set here).
// L15 added: the compressed Groq fallback (small call, system trimmed
// to 2000 chars, last 8 messages, max_tokens 800, no tools).
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_lingertest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_lingertest.mjs").href)).default;

const USER = "917993610173"; // Ajju: in FRIENDS, allowed explicitly (nodRoute rule)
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

// Replicate the Worker's sealKey format so poolKeys can open seeded keys.
const te8 = s => new TextEncoder().encode(s);
const b64 = buf => Buffer.from(buf).toString("base64");
async function seal(env, n, prov, plain) {
  const k = await crypto.subtle.importKey("raw", Buffer.from(env.APP_KEK, "base64"), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: te8(`${n}:${prov}`) }, k, te8(plain));
  return b64(iv) + "." + b64(ct);
}

let outbox = [], groqCalls = [], orCalls = [], aiCalls = [], groq429Left = 0, groqDown = false, groq413 = false, aiDown = false, orDown = false, groqSmallOnly = false;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) {
    let body = {}; try { body = JSON.parse(opts.body || "{}"); } catch {}
    if (body.type === "text" && body.text && body.text.body) outbox.push({ to: body.to, text: body.text.body });
    return Response.json({ messages: [{ id: "wamid.test" }] });
  }
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: [{ id: "openai/gpt-oss-120b", active: true }] });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) {
    let b = {}; try { b = JSON.parse(opts.body || "{}"); } catch {}
    groqCalls.push({ auth: (opts.headers || {}).Authorization || "", body: b });
    if (groqDown) return Response.json({ error: "down" }, { status: 429 });
    if (groq413) return Response.json({ error: "too large" }, { status: 413 });
    if (groqSmallOnly && b.max_tokens !== 800) return Response.json({ error: "too large" }, { status: 429 });
    if (groq429Left > 0) { groq429Left--; return Response.json({ error: "rate" }, { status: 429 }); }
    return Response.json({ choices: [{ message: { content: "provider reply" } }] });
  }
  if (u.includes("openrouter.ai") && u.includes("/chat/completions")) {
    let b = {}; try { b = JSON.parse(opts.body || "{}"); } catch {}
    orCalls.push({ auth: (opts.headers || {}).Authorization || "", body: b });
    if (orDown) return Response.json({ error: "down" }, { status: 500 });
    return Response.json({ choices: [{ message: { content: "or reply" } }] });
  }
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ error: "stub-down" }, { status: 500 });
  return new Response("stub-404", { status: 404 });
};

let seq = 0;
function makeWorld() {
  const kv = new KVStub();
  const env = {
    KV: kv, OWNERS: "910000000000", FRIENDS: USER, GROQ_KEY: "gk-env", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    GH_TOKEN: "ght-test", RUNNER_KEY: "rk-test", JWT_SECRET: "jwt-test", WA_APP_SECRET: "",
    APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "",
    LINGER_BRIDGE_KEY: "linger-bridge-test", LINGER_MODEL_TOKEN: "linger-model-test",
    AI: { run: async (model, input) => { aiCalls.push({ model, input }); if (aiDown) throw new Error("wa down"); if ((input.messages || []).some(m => m.role === "tool")) throw new Error("wa rejects tool role"); return { choices: [{ message: { role: "assistant", content: "wa reply" }, finish_reason: "stop" }] }; } },
  };
  outbox = []; groqCalls = []; orCalls = []; aiCalls = []; groq429Left = 0; groqDown = false; groq413 = false; aiDown = false; orDown = false; groqSmallOnly = false;
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 8; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
function mkCtx() { const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises; return ctx; }
async function send(world, text) {
  const before = outbox.length;
  const ctx = mkCtx();
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from: USER, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  await worker.fetch(new Request("https://worker.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), world.env, ctx);
  await drain(ctx);
  return outbox.slice(before).filter(o => o.to === USER).map(o => o.text);
}
async function api(world, path, { method = "POST", headers = {}, body } = {}) {
  const ctx = mkCtx();
  const req = new Request("https://worker.test" + path, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const r = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return r;
}
async function queued(world) {
  const list = await world.kv.list({ prefix: "lingermsg:" });
  return list.keys.map(k => JSON.parse(world.kv.m.get(k.name)));
}

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

{
  const w = makeWorld();
  const r1 = await send(w, "linger on");
  check("L1 linger on line", r1.length === 1 && r1[0] === "Linger mode ON — ippudu nunchi Linger answer chesthundhi. 'linger off' ani pampithe Julie ki vasthundhi.", JSON.stringify(r1));
  check("L1 mode set", (await w.kv.get(`lingermode:${USER}`)) === "1");
  const r2 = await send(w, "hi linger");
  check("L2 silent while ON", r2.length === 0, JSON.stringify(r2));
  const q = await queued(w);
  check("L2 queued pending", q.length === 1 && q[0].state === "pending" && q[0].text === "hi linger" && q[0].user === USER, JSON.stringify(q));
  const r3 = await send(w, "linger off");
  check("L3 linger off line", r3.length === 1 && r3[0] === "Linger mode OFF — ippudu nunchi Julie answer chesthundhi. 'linger on' ani pampithe Linger ki vasthundhi.", JSON.stringify(r3));
  check("L3 mode cleared", (await w.kv.get(`lingermode:${USER}`)) === null);
  const r4 = await send(w, "hi");
  check("L3 julie back", r4.length >= 1, JSON.stringify(r4));
  check("L3 no new queue", (await queued(w)).length === 1);
}

{
  const w = makeWorld();
  await send(w, "linger on");
  await send(w, "nod on");
  check("L4 nod on clears linger", (await w.kv.get(`lingermode:${USER}`)) === null);
  check("L4 nod not in main (no nodmode set)", (await w.kv.get(`nodmode:${USER}`)) === null);
  // linger on clears a seeded nodmode + ccmode — one mode at a time.
  await w.kv.put(`nodmode:${USER}`, "1");
  await w.kv.put(`ccmode:${USER}`, "1");
  await send(w, "linger mode on");
  check("L4 linger on clears nod+cc", (await w.kv.get(`nodmode:${USER}`)) === null && (await w.kv.get(`ccmode:${USER}`)) === null && (await w.kv.get(`lingermode:${USER}`)) === "1");
  await send(w, "cc on");
  check("L4 cc on clears linger", (await w.kv.get(`lingermode:${USER}`)) === null && (await w.kv.get(`ccmode:${USER}`)) === "1");
}

{
  const w = makeWorld();
  await send(w, "linger on");
  await send(w, "first question");
  const bad = await api(w, "/api/setup/runner/lingerpull", { headers: { "x-runner-key": "wrong" }, body: {} });
  check("L5 pull bad key 403", bad.status === 403, String(bad.status));
  const good = await api(w, "/api/setup/runner/lingerpull", { headers: { "x-runner-key": "linger-bridge-test" }, body: {} });
  const gj = await good.json();
  check("L5 pull returns queued", good.status === 200 && gj.ok && gj.messages.length === 1 && gj.messages[0].text === "first question", JSON.stringify(gj));
  const q = await queued(w);
  check("L5 marked picked", q.length === 1 && q[0].state === "picked" && !!q[0].pickedAt, JSON.stringify(q));
  const again = await api(w, "/api/setup/runner/lingerpull", { headers: { "x-runner-key": "linger-bridge-test" }, body: {} });
  const aj = await again.json();
  check("L5 picked not re-served", aj.messages.length === 0, JSON.stringify(aj));
  const id = gj.messages[0].id;
  const before = outbox.length;
  const rep = await api(w, "/api/setup/runner/lingerreply", { headers: { "x-runner-key": "linger-bridge-test" }, body: { id, text: "Linger reply text" } });
  const rj = await rep.json();
  check("L6 reply sent", rep.status === 200 && rj.ok && outbox.slice(before).some(o => o.to === USER && o.text === "Linger reply text"), JSON.stringify(rj));
  const rep2 = await api(w, "/api/setup/runner/lingerreply", { headers: { "x-runner-key": "linger-bridge-test" }, body: { id, text: "Linger reply text" } });
  const rj2 = await rep2.json();
  check("L6 reply idempotent", rj2.ok && rj2.already === true && outbox.slice(before).filter(o => o.text === "Linger reply text").length === 1, JSON.stringify(rj2));
  const q2 = await queued(w);
  check("L6 record done", q2.length === 1 && q2[0].state === "done", JSON.stringify(q2));
}

{
  const w = makeWorld();
  const noauth = await api(w, "/api/lingermodel/v1/chat/completions", { body: { model: "linger-free", messages: [{ role: "user", content: "hi" }] } });
  check("L7 proxy no auth 403", noauth.status === 403, String(noauth.status));
  const badauth = await api(w, "/api/lingermodel/v1/models", { method: "GET", headers: { Authorization: "Bearer wrong" } });
  check("L7 proxy bad auth 403", badauth.status === 403, String(badauth.status));
  const models = await api(w, "/api/lingermodel/v1/models", { method: "GET", headers: { Authorization: "Bearer linger-model-test" } });
  const mj = await models.json();
  check("L8 models list", models.status === 200 && mj.object === "list" && mj.data.length === 1 && mj.data[0].id === "linger-free", JSON.stringify(mj));
}

{
  const w = makeWorld();
  await w.kv.put(`ukey:${USER}:groq`, JSON.stringify({ ct: await seal(w.env, USER, "groq", "gk-pool") }));
  groq429Left = 1;
  const tools = [{ type: "function", function: { name: "noop", parameters: { type: "object", properties: {} } } }];
  const r = await api(w, "/api/lingermodel/v1/chat/completions", {
    headers: { Authorization: "Bearer linger-model-test" },
    body: { model: "linger-free", messages: [{ role: "user", content: "hi" }], tools, tool_choice: "auto", temperature: 0.3, max_tokens: 9999 },
  });
  const j = await r.json();
  check("L9 chat ok after 429", r.status === 200 && j.choices?.[0]?.message?.content === "provider reply", JSON.stringify(j));
  check("L9 429 fell to next key", groqCalls.length === 2, JSON.stringify(groqCalls.map(c => c.auth)));
  check("L9 model replaced", groqCalls.every(c => c.body.model === "openai/gpt-oss-120b"), JSON.stringify(groqCalls.map(c => c.body.model)));
  check("L9 tools preserved", JSON.stringify(groqCalls[1].body.tools) === JSON.stringify(tools) && groqCalls[1].body.tool_choice === "auto" && groqCalls[1].body.temperature === 0.3, JSON.stringify(groqCalls[1].body));
  check("L9 max_tokens capped", groqCalls.every(c => c.body.max_tokens === 4000), JSON.stringify(groqCalls.map(c => c.body.max_tokens)));
}

{
  const w = makeWorld();
  await w.kv.put(`ukey:${USER}:openrouter`, JSON.stringify({ ct: await seal(w.env, USER, "openrouter", "or-pool") }));
  await w.kv.put("or:free", JSON.stringify(["test/free-model:free"]));
  groqDown = true;
  const r = await api(w, "/api/lingermodel/v1/chat/completions", {
    headers: { Authorization: "Bearer linger-model-test" },
    body: { model: "linger-free", messages: [{ role: "user", content: "hi" }] },
  });
  const j = await r.json();
  check("L10 groq down falls to openrouter", r.status === 200 && j.choices?.[0]?.message?.content === "or reply", JSON.stringify(j));
  check("L10 or model from or:free", orCalls.length === 1 && orCalls[0].body.model === "test/free-model:free", JSON.stringify(orCalls));
}

{
  const w = makeWorld();
  await w.kv.put(`ukey:${USER}:openrouter`, JSON.stringify({ ct: await seal(w.env, USER, "openrouter", "or-pool") }));
  groq413 = true;
  const r = await api(w, "/api/lingermodel/v1/chat/completions", {
    headers: { Authorization: "Bearer linger-model-test" },
    body: { model: "linger-free", messages: [{ role: "user", content: "hi" }] },
  });
  const j = await r.json();
  check("L12 groq 413 falls to openrouter", r.status === 200 && j.choices?.[0]?.message?.content === "or reply", JSON.stringify(j));
}

{
  const w = makeWorld();
  const r = await api(w, "/api/lingermodel/v1/chat/completions", {
    headers: { Authorization: "Bearer linger-model-test" },
    body: { model: "linger-free", messages: [{ role: "system", content: "x".repeat(70000) }, { role: "user", content: "hi" }] },
  });
  const j = await r.json();
  check("L13 large payload uses workers AI", r.status === 200 && j.choices?.[0]?.message?.content === "wa reply", JSON.stringify(j).slice(0, 200));
  check("L13 workers AI model first", aiCalls.length === 1 && aiCalls[0].model === "@cf/openai/gpt-oss-120b" && groqCalls.length === 0, JSON.stringify(aiCalls.map(c => c.model)));
}

{
  const w = makeWorld();
  const r = await api(w, "/api/lingermodel/v1/chat/completions", {
    headers: { Authorization: "Bearer linger-model-test" },
    body: { model: "linger-free", messages: [{ role: "system", content: "x".repeat(70000) }, { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "noop", arguments: "{}" } }] }, { role: "tool", tool_call_id: "c1", content: "ok" }, { role: "user", content: "hi" }] },
  });
  const j = await r.json();
  check("L14 tool turn sanitized retry ok", r.status === 200 && j.choices?.[0]?.message?.content === "wa reply", JSON.stringify(j).slice(0, 200));
  check("L14 sanitized messages sent", aiCalls.length >= 2 && !aiCalls[aiCalls.length - 1].input.messages.some(m => m.role === "tool"), JSON.stringify(aiCalls.map(c => c.input.messages.map(m => m.role))));
}

{
  const w = makeWorld();
  groqDown = true; aiDown = true;
  const r = await api(w, "/api/lingermodel/v1/chat/completions", {
    headers: { Authorization: "Bearer linger-model-test" },
    body: { model: "linger-free", messages: [{ role: "user", content: "hi" }] },
  });
  check("L11 all fail 502", r.status === 502, String(r.status));
  const j11 = await r.json().catch(() => ({}));
  check("L11 attempts listed", Array.isArray(j11.error?.attempts) && j11.error.attempts.length >= 1 && j11.error.attempts.every(a => a.provider && typeof a.status === "number"), JSON.stringify(j11));
}

{
  const w = makeWorld();
  await w.kv.put(`ukey:${USER}:groq`, JSON.stringify({ ct: await seal(w.env, USER, "groq", "gk-pool") }));
  await w.kv.put(`ukey:${USER}:openrouter`, JSON.stringify({ ct: await seal(w.env, USER, "openrouter", "or-pool") }));
  groqSmallOnly = true; orDown = true; aiDown = true;
  const msgs = [{ role: "system", content: "s".repeat(5000) }];
  for (let i = 0; i < 12; i++) msgs.push({ role: "user", content: "msg" + i });
  const r = await api(w, "/api/lingermodel/v1/chat/completions", {
    headers: { Authorization: "Bearer linger-model-test" },
    body: { model: "linger-free", messages: msgs },
  });
  const j = await r.json();
  check("L15 compressed groq fallback ok", r.status === 200 && j.choices?.[0]?.message?.content === "provider reply", JSON.stringify(j).slice(0, 200));
  const small = groqCalls.filter(c => c.body.max_tokens === 800);
  check("L15 one small call, system trimmed to 2000, last 8 kept, no tools", small.length === 1 && String(small[0].body.messages[0].content).length === 2000 && small[0].body.messages.length === 9 && !("tools" in small[0].body), JSON.stringify(small.map(c => c.body.messages.length)));
  check("L15 full calls failed first", groqCalls.filter(c => c.body.max_tokens !== 800).length === 2, JSON.stringify(groqCalls.map(c => c.body.max_tokens)));
}

console.log(`\nlingertest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
