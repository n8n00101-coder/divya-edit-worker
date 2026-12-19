// Multi-cloud free server rig (Ajju 2026-12-19 20:36: not only
// Cloudflare, Julie herself, no card no payment). REAL worker,
// in-memory KV, stubbed provider APIs. Run: node cfworker/multicloudtest.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0, passes = 0;
const check = (c, label, extra) => { console.log((c ? "PASS " : "FAIL ") + label + (!c && extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 900) : "")); c ? passes++ : fails++; };
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
let fetched = [];
globalThis.fetch = async (url, opts) => {
  const u = String(url); fetched.push(u);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.vercel.com/v2/user")) return Response.json({ user: { username: "testuser" } });
  if (u.includes("api.vercel.com/v13/deployments")) return Response.json({ url: "julie-server-vercel-test.vercel.app" });
  if (u.includes("julie-server-vercel-test.vercel.app/api/health-state")) return Response.json({ ok: true, state: true, provider: "vercel" });
  if (u.includes("api.github.com/user/repos")) return Response.json({ full_name: "testuser/julie-server-github" }, { status: 201 });
  if (u.includes("api.github.com/user")) return Response.json({ login: "testuser" });
  if (u.includes("api.github.com/repos/testuser/julie-server-github/contents/")) return (opts && opts.method === "PUT") ? Response.json({ content: {} }) : new Response("nf", { status: 404 });
  if (u.includes("api.github.com/repos/testuser/julie-server-github/pages")) return Response.json({}, { status: 201 });
  if (u.includes("testuser.github.io/julie-server-github/api/health-state")) return Response.json({ ok: true, state: true, provider: "github-pages" });
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};
let seqUser = 0;
function freshUser() {
  seqUser++;
  const num = "91981000" + String(1000 + seqUser), uid = "umc" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `mc${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`); store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: "", FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(method, p, body, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const chat = (u, text) => call("POST", "/api/chat", { text, lang: "te" }, { authorization: `Bearer ${u.tok}` });
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const tasksOf = n => [...store.keys()].filter(k => k.startsWith(`phonetask:${n}:`)).map(rec).filter(Boolean);

// 1. vere cloud order, no token -> Julie mini task herself, honest pending
{ const u = freshUser();
  const r = await chat(u, "cloudflare kaakunda vere cloud lo free server setup cheyu, no card");
  const ts = tasksOf(u.num);
  check(r.json.intent === "multicloud" && r.json.pending === true && ts.length >= 1 && /no card/i.test(r.json.reply || ""),
    "vere cloud order -> multicloud intent + mini task + no-card reply", r.json);
  check(ts.some(t => /NO card NO payment/.test(t.goal || "") && /secure key card/.test(t.goal || "")),
    "mini goal: account/token herself, card vaste reject, token never in chat", ts.map(t => t.goal));
}
// 2. card provider named -> rejected, alternative picked
{ const u = freshUser();
  const r = await chat(u, "koyeb lo server setup cheyu");
  check(r.json.intent === "multicloud" && /reject/i.test(r.json.reply || "") && r.json.provider !== "koyeb",
    "koyeb (card) rejected, next free cloud picked", r.json);
}
// 3. negated order never starts
{ const u = freshUser();
  const r = await chat(u, "vercel server setup cheyyaku");
  check(r.json.intent !== "multicloud" && tasksOf(u.num).length === 0, "negated multicloud order starts nothing", r.json);
}
// 4. sealed vercel token -> Julie deploys herself, health verify, pool register
{ const u = freshUser();
  const sv = await call("POST", "/api/keys/save", { provider: "vercel", key: "vercel-token-1234567890abcdef", consent: true }, { authorization: `Bearer ${u.tok}` });
  check(sv.json.ok === true, "vercel token sealed via keys/save", sv.json);
  const r = await chat(u, "vercel lo free server setup cheyu");
  const pool = rec(`servers:${u.num}`);
  check(r.json.intent === "multicloud" && /healthy/.test(r.json.reply || "") && pool && pool.servers.some(x => x.provider === "vercel" && /vercel\.app/.test(x.base)),
    "sealed token -> deploy + health + pool register (provider=vercel)", { r: r.json, pool });
}
// 5. github pages adapter via sealed github token
{ const u = freshUser();
  const sv = await call("POST", "/api/keys/save", { provider: "github", key: "github-token-1234567890abcdef", consent: true }, { authorization: `Bearer ${u.tok}` });
  check(sv.json.ok === true, "github token sealed", sv.json);
  const r = await chat(u, "github pages lo server setup cheyu");
  const pool = rec(`servers:${u.num}`);
  check(r.json.intent === "multicloud" && pool && pool.servers.some(x => x.provider === "github"),
    "github pages node deployed + pool register", { r: r.json, pool });
}
// 6. plain cloudflare server order unchanged
{ const u = freshUser();
  const r = await chat(u, "server setup cheyu");
  check(r.json.intent === "server", "plain server order still cloudflare route", r.json);
}
console.log(`\nmulticloud: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
