// Server code-update route (audit slice A, 2026-12-19): a healthy
// registered backup refused re-provision (alreadySetUp), so its code
// could never be updated — backup-4/own-test stayed on Dec-18 code
// (no keys queue). servers/update + provision{update:true} + chat
// "server update cheyu" redeploy the SAME script name/KV via the
// sealed token; unregistered names and no-consent fail closed.
// REAL Worker, in-memory KV, stubbed network. Run:
//   node cfworker/serverupdatetest.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0, passes = 0;
function check(cond, label, extra) {
  console.log((cond ? "PASS " : "FAIL ") + label + (!cond && extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 300) : ""));
  if (cond) passes++; else fails++;
}
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
let dispatches = [], outbox = [], fetched = [], dispatchFails = false;
globalThis.fetch = async (url, opts) => {
  const u = String(url); fetched.push(u);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "ownacct", name: "Own" }] });
  if (u.includes("api.github.com")) { dispatches.push(u); return dispatchFails ? new Response("dispatch down", { status: 500 }) : new Response(null, { status: 204 }); }
  if (u.includes("graph.facebook.com")) {
    let body = {}; try { body = JSON.parse((opts && opts.body) || "{}"); } catch {}
    outbox.push(body);
    return Response.json({ messages: [{ id: "wamid.test" }] });
  }
  if (u.includes(".acct.workers.dev")) return Response.json({ ok: true, state: true, version: "old" });
  return new Response("stub-404", { status: 404 });
};
let seqUser = 0;
function freshUser() {
  seqUser++;
  const num = "91980000" + String(1000 + seqUser);
  const uid = "ur" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `user${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const OWNERS = ["910000000001", "910000000002", "910000000003", "910000000004"];
OWNERS.forEach((num, i) => {
  const uid = "uwa" + i;
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "WA", email: `wa${i}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`ph:${num}`, uid); store.set(`walink:${num}`, uid);
});
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: OWNERS.join(","), FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini", WA_TOKEN: "wa-test", PHONE_ID: "1555000111" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(method, p, body, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const chat = (u, text) => call("POST", "/api/chat", { text, lang: "te" }, { authorization: `Bearer ${u.tok}` });
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const jobsOf = (n, prov) => [...store.keys()].filter(k => k.startsWith("setupjob:")).map(rec).filter(j => j && j.user === n && (!prov || j.provider === prov));
const pendingOf = (n, kind) => { const id = store.get(`chatpending:${n}:${kind}`); return id ? rec(`chatjob:${id}`) : null; };
let seq = 0;

const seedPool = (u) => store.set(`servers:${u.num}`, JSON.stringify({ servers: [
  { id: "backup2", name: "Backup server 2", base: "https://julie-own-test.acct.workers.dev/api", at: 1 },
  { id: "backup4", name: "Backup server 4", base: "https://julie-backup-4.acct.workers.dev/api", at: 2 },
] }));
const sealToken = async (u) => call("POST", "/api/setup/servers/token",
  { accountId: "own", key: "fake-token-1234567890abcdef", serverName: "julie-own-test" },
  { authorization: `Bearer ${u.tok}` });

// version endpoint (audit-C marker my update verification reads)
{ const r = await call("GET", "/api/version");
  check(r.status === 200 && r.json.ok && !!r.json.version, "GET /api/version reports build", r.json); }

// healthy + plain provision still refuses (no silent overwrite)
{ const u = freshUser(); seedPool(u); await sealToken(u);
  const r = await call("POST", "/api/servers/provision", { consent: true, serverName: "julie-backup-4" }, { authorization: `Bearer ${u.tok}` });
  check(r.json.alreadySetUp === true && !rec(`setupchain:${u.num}`), "healthy backup + provision (no update) -> alreadySetUp, nothing started", r.json); }

// servers/update on healthy registered backup starts same-name redeploy
{ const u = freshUser(); seedPool(u); await sealToken(u);
  const before = dispatches.length;
  const r = await call("POST", "/api/servers/update", { consent: true, serverName: "julie-backup-4" }, { authorization: `Bearer ${u.tok}` });
  const chain = rec(`setupchain:${u.num}`);
  check(r.json.ok === true && r.json.update === true && r.json.serverName === "julie-backup-4"
    && chain && chain.serverName === "julie-backup-4" && chain.update === true && chain.serverOnly === true
    && dispatches.length > before,
    "servers/update healthy backup -> same-name redeploy chain + runner dispatch", { r: r.json, chain: chain && { serverName: chain.serverName, update: chain.update } }); }

// update of unregistered name fails closed, no chain
{ const u = freshUser(); seedPool(u); await sealToken(u);
  const r = await call("POST", "/api/servers/update", { consent: true, serverName: "julie-backup-9" }, { authorization: `Bearer ${u.tok}` });
  check(r.json.ok === false && /registered/.test(r.json.error || "") && !rec(`setupchain:${u.num}`),
    "update unregistered server -> honest refusal, nothing started", r.json); }

// update without consent/standing allow fails closed
{ const u = freshUser(); seedPool(u);
  const r = await call("POST", "/api/servers/update", { consent: false, serverName: "julie-backup-4" }, { authorization: `Bearer ${u.tok}` });
  check(r.json.ok === false && r.json.needsAllow === true && !rec(`setupchain:${u.num}`),
    "update without Allow -> needsAllow, nothing started", r.json); }

// chat order named server
{ const u = freshUser(); seedPool(u); await sealToken(u);
  const r = await chat(u, "julie-backup-4 server update cheyu");
  const chain = rec(`setupchain:${u.num}`);
  check(r.json.setup_started === true && r.json.update === true && r.json.server_name === "julie-backup-4"
    && chain && chain.serverName === "julie-backup-4" && chain.update === true,
    "chat 'julie-backup-4 server update cheyu' -> update chain", { r: r.json }); }

// chat order unnamed -> first registered backup
{ const u = freshUser(); seedPool(u); await sealToken(u);
  const r = await chat(u, "backup server update cheyu");
  check(r.json.setup_started === true && r.json.update === true && r.json.server_name === "julie-own-test",
    "chat 'backup server update cheyu' -> first registered backup", { r: r.json }); }

// chat new-backup order is NOT hijacked into update
{ const u = freshUser(); seedPool(u); await sealToken(u);
  const r = await chat(u, "inkoka backup server setup cheyu");
  const chain = rec(`setupchain:${u.num}`);
  check(r.json.setup_started === true && !r.json.update && chain && chain.serverName !== "julie-own-test" && chain.serverName !== "julie-backup-4",
    "chat new backup order still provisions a distinct server", { r: r.json, chain: chain && chain.serverName }); }

console.log(`\nserverupdate: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
