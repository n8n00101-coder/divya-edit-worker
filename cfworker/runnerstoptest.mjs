// Runner stop-action battery (2026-12-07, blind zombie chain):
// A setup chain whose current job is null can never be declared
// stalled by the watchdog (setupWatchdog returns null when
// !chain.current), so serversProvision answers alreadyRunning
// forever — the "Setup already nadusthondhi" ghost. The runner
// "stop" action on setup/runner/servers clears it by hand.
// Proves, against a current=null chain carrying failed outcomes:
//  (a) serversProvision (runner provision) returns alreadyRunning
//      BEFORE the stop;
//  (b) the runner stop action clears the chain and records a
//      stopped fin keeping done/failed/failReason;
//  (c) provision AFTER the stop no longer returns alreadyRunning.
// Also: stop is idempotent, needs no chain, stays runner-key gated.
// Run: node runnerstoptest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

const BLIND_UID = "f9aa32d44d5b3cc6b710d8de";
const BLIND_N = "u_" + BLIND_UID;
const KEK = Buffer.alloc(32, 7).toString("base64");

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
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("api.github.com") && u.includes("/runs")) return Response.json({ workflow_runs: [] });
  return new Response("stub-404", { status: 404 });
};

function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: "917993610173", FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: KEK, RUNNER_KEY: "rk-test", GH_TOKEN: "gh-test", GH_REPO: "test/repo", FORWARD_SECRET: "" };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function call(world, action, { user = BLIND_N, key = "rk-test" } = {}) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const h = { "content-type": "application/json" };
  if (key) h["x-runner-key"] = key;
  const req = new Request("https://worker.test/api/setup/runner/servers", { method: "POST", headers: h, body: JSON.stringify({ user, action }) });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  const d = await res.json().catch(() => ({}));
  return { status: res.status, d };
}

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_runnerstoptest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_runnerstoptest.mjs").href)).default;

// The live zombie chain shape (2026-12-07 14:44:10 IST, blind):
// 22 providers, 18 failed (17 "dispatch failed" + gemini
// "no-google-token"), done [], current null, startId smxd202g630o4rw43.
const PROVIDERS22 = ["groq", "openrouter", "gemini", "cloudflare", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai"];
const FAILED18 = PROVIDERS22.slice(0, 18);
const failReason = {};
for (const id of FAILED18) failReason[id] = id === "gemini" ? "no-google-token" : "dispatch failed";
const ZOMBIE = {
  providers: PROVIDERS22, done: [], failed: FAILED18, current: null,
  email: "blindworld632@gmail.com", at: Date.now() - 2 * 3600 * 1000,
  startId: "smxd202g630o4rw43", serverOnly: true, noAccountCreate: true,
  failReason, skipped: null,
};

const w = makeWorld();
await w.kv.put(`acct:${BLIND_UID}`, JSON.stringify({ uid: BLIND_UID, name: "Arjun", email: "blindworld632@gmail.com", phone: "", pwv: 1, pw: "x" }));
await w.kv.put(`em:blindworld632@gmail.com`, BLIND_UID);
await w.kv.put(`setupconsent:${BLIND_N}`, JSON.stringify({ at: Date.now(), scope: "accounts+keys+captchas+server", providers: ["cloudflare"], email: "blindworld632@gmail.com" }));
await w.kv.put(`setupchain:${BLIND_N}`, JSON.stringify(ZOMBIE));

// (a) the ghost: provision must auto-clear the dead chain WITH a
// journaled fin (Dec 19 fix — silent delete lost all outcomes),
// then stay honestly token-pending, never alreadyRunning forever.
const pollBefore = await call(w, "poll");
check("poll before stop sees chainActive", pollBefore.d.chainActive === true && pollBefore.d.chain && pollBefore.d.chain.current === null, JSON.stringify(pollBefore.d).slice(0, 200));
const provBefore = await call(w, "provision");
check("provision clears zombie, not alreadyRunning", provBefore.d.ok === false && provBefore.d.alreadyRunning !== true, JSON.stringify(provBefore.d).slice(0, 200));

// (b) stop after the auto-clear is an idempotent no-op; the fin
// from the clear keeps every outcome.
const stop = await call(w, "stop");
check("stop after auto-clear is ok no-op", stop.d.ok === true && stop.d.stopped === false && stop.d.hadChain === false, JSON.stringify(stop.d));
check("chain deleted after clear", (await w.kv.get(`setupchain:${BLIND_N}`)) === null);
const fin = JSON.parse((await w.kv.get(`setupdone:${BLIND_N}`)) || "null");
check("stalled fin recorded by clear", !!fin && fin.state === "stalled", JSON.stringify(fin).slice(0, 200));
check("fin keeps failed outcomes", !!fin && Array.isArray(fin.failed) && fin.failed.length === 18, `failed=${fin && fin.failed && fin.failed.length}`);
check("fin keeps failReason (gemini no-google-token)", !!fin && fin.failReason && fin.failReason.gemini === "no-google-token", JSON.stringify(fin && fin.failReason).slice(0, 200));
check("fin keeps failReason (dispatch failed)", !!fin && fin.failReason && fin.failReason.groq === "dispatch failed");
check("fin keeps done []", !!fin && Array.isArray(fin.done) && fin.done.length === 0);
const hist = JSON.parse((await w.kv.get(`setuphist:${BLIND_N}`)) || "null");
check("clear journaled to setuphist", !!hist && hist.state === "stalled");
const pollAfter = await call(w, "poll");
check("poll after stop: chainActive false, chain null", pollAfter.d.chainActive === false && pollAfter.d.chain === null, JSON.stringify(pollAfter.d).slice(0, 200));

// (c) provision after the stop is no longer blocked by the stop —
// token-first contract (Dec 7/16): no sealed Cloudflare token in this
// world, so it stays honestly pending, no fake chain/job.
const provAfter = await call(w, "provision");
check("provision after stop token-pending, no fake job", provAfter.d.ok === false && !provAfter.d.job && /token/i.test(String(provAfter.d.error || "")), JSON.stringify(provAfter.d).slice(0, 300));
check("provision after stop is NOT alreadyRunning", provAfter.d.alreadyRunning !== true && !(String(provAfter.d.error || "").includes("already running")), JSON.stringify(provAfter.d).slice(0, 300));
check("no chain created while token pending", (await w.kv.get(`setupchain:${BLIND_N}`)) === null);

// idempotency: stop on the cleared world is a no-op.
const stopAgain = await call(w, "stop");
check("stop after token-pending provision is idempotent no-op", stopAgain.d.ok === true && stopAgain.d.stopped === false && stopAgain.d.hadChain === false, JSON.stringify(stopAgain.d));
const finAfterFresh = JSON.parse((await w.kv.get(`setupdone:${BLIND_N}`)) || "null");
const stopThird = await call(w, "stop");
check("third stop is idempotent (no chain)", stopThird.d.ok === true && stopThird.d.stopped === false && stopThird.d.hadChain === false, JSON.stringify(stopThird.d));
const fin2 = JSON.parse((await w.kv.get(`setupdone:${BLIND_N}`)) || "null");
check("idempotent stop leaves the stopped fin alone", !!fin2 && JSON.stringify(fin2) === JSON.stringify(finAfterFresh));
const stopOther = await call(w, "stop", { user: "u_000000000000000000000001" });
check("stop for a user with no chain is ok/false/false", stopOther.d.ok === true && stopOther.d.stopped === false && stopOther.d.hadChain === false, JSON.stringify(stopOther.d));
const badAction = await call(w, "explode");
check("unknown action still rejected", badAction.status === 400 && badAction.d.error === "bad action", `status=${badAction.status} ${JSON.stringify(badAction.d)}`);
const noKey = await call(w, "stop", { key: "" });
check("stop without runner key is 403", noKey.status === 403, `status=${noKey.status}`);
const badUser = await call(w, "stop", { user: "not-a-user" });
check("stop with bad user is 400", badUser.status === 400 && badUser.d.error === "no user", `status=${badUser.status} ${JSON.stringify(badUser.d)}`);

// (d) direct stop on a live zombie chain still clears by hand.
await w.kv.put(`setupchain:${BLIND_N}`, JSON.stringify(ZOMBIE));
const stopDirect = await call(w, "stop");
check("direct stop returns ok/stopped/hadChain", stopDirect.d.ok === true && stopDirect.d.stopped === true && stopDirect.d.hadChain === true, JSON.stringify(stopDirect.d));
check("chain deleted after direct stop", (await w.kv.get(`setupchain:${BLIND_N}`)) === null);
const finDirect = JSON.parse((await w.kv.get(`setupdone:${BLIND_N}`)) || "null");
check("direct stop fin stopped, outcomes kept", !!finDirect && finDirect.state === "stopped" && finDirect.failed.length === 18 && finDirect.failReason.gemini === "no-google-token", JSON.stringify(finDirect).slice(0, 200));
const histDirect = JSON.parse((await w.kv.get(`setuphist:${BLIND_N}`)) || "null");
check("direct stop journaled to setuphist", !!histDirect && histDirect.state === "stopped");

console.log(`\nrunnerstoptest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
