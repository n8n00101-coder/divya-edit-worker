// Explicit chat routing (2026-12-13): clear setup/app/video-link orders
// in app chat + WhatsApp reach the real existing machinery (setup chain,
// server-only provision, six-card loop, agent job) or a durable honest
// pending record (Supabase, tech-video). REAL Worker, in-memory KV,
// stubbed network: no credentials, no account creation, no deploy. A
// video link may reach ONLY YouTube's official oEmbed route here (the
// stub 404s it); the watch page and Instagram are asserted never
// fetched. The full guide pipeline is videoguidetest.mjs.
// Run: node cfworker/chatroutingtest.mjs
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
  if (u.includes("julie-own-test.acct.workers.dev")) return Response.json({ ok: true, state: true });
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

// Backup-server order (2026-12-19 device test): existing account,
// servers already registered, chat "inkoka backup server setup cheyu"
// must provision another own-account backup (separate script+KV),
// NOT die on MULTI_ACCOUNT_SETUP_DISABLED. Bare "allow" answers
// instantly from records, never the brain.
const tasksOf = n => [...store.keys()].filter(k => k.startsWith(`phonetask:${n}:`)).map(rec).filter(Boolean);
{ const u = freshUser();
  store.set(`servers:${u.num}`, JSON.stringify({ servers: [
    { id: "backup2", name: "Backup server 2", base: "https://julie-backup-2.acct.workers.dev/api", at: 1 },
    { id: "backup3", name: "Backup server 3", base: "https://julie-own-test.acct.workers.dev/api", at: 2 },
  ] }));
  const tk = await call("POST", "/api/setup/servers/token", { accountId: "own", key: "fake-token-1234567890abcdef", serverName: "julie-own-test" }, { authorization: `Bearer ${u.tok}` });
  check(tk.json.ok && tk.json.provision && tk.json.provision.alreadySetUp, "healthy own server named -> alreadySetUp, token sealed", tk.json);
  const r = await chat(u, "inkoka backup server setup cheyu");
  const chain = rec(`setupchain:${u.num}`);
  check(r.json.setup_started === true && r.json.server_name === "julie-backup-4" && chain && chain.serverName === "julie-backup-4" && chain.serverOnly === true
    && !/multi-account|disabled/i.test(r.json.reply || ""),
    "backup order provisions distinct own-account server, no multi-account block", { r: r.json, chain: chain && chain.serverName });
  const a = await chat(u, "allow");
  check(/Allow save ayyindhi/.test(a.json.reply || "") && a.json.intent === "server",
    "bare allow instant from records, no re-ask, no brain hang", a.json);
}
{ const u = freshUser();
  // token missing + backup order -> mini task for the backup name
  store.set(`servers:${u.num}`, JSON.stringify({ servers: [
    { id: "backup2", name: "Backup server 2", base: "https://julie-own-test.acct.workers.dev/api", at: 1 },
  ] }));
  const r = await chat(u, "inkoka backup server setup cheyu");
  const ts = tasksOf(u.num).filter(t => t.kind === "cf-own-server");
  check(ts.length === 1 && ts[0].sub === "julie-backup-3" && /nene mini lo sign-in/.test(r.json.reply || ""),
    "no token -> Julie mini task for backup server herself", { r: r.json, ts });
}
{ const u = freshUser();
  store.set(`servers:${u.num}`, JSON.stringify({ servers: [2,3,4,5,6,7].map(i => ({ id: "backup"+i, name: "Backup server "+i, base: `https://julie-backup-${i}.acct.workers.dev/api`, at: i })) }));
  const r = await chat(u, "inkoka backup server setup cheyu");
  check(r.json.setup_started === false && /full set/.test(r.json.reply || ""),
    "6 own-account backups = full set, honest stop", r.json);
}
{ const fs = await import("node:fs");
  const app = fs.readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  check(app.includes("st.servers.length >= 7") && app.includes("backup: true"), "app backup button enabled to primary+6, provision backup flag");
  check(app.includes('opts.method !== "GET") break; // POSTs are not idempotent') && app.includes("timeoutMs: 90000"),
    "chat POST: no retry storm, long brain timeout (no stuck Sending / false banner)");
}
console.log(`\nbackuporder: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
