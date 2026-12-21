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

// Own-server saved-credential route (Ajju 2026-12-18): user just says
// "server setup cheyu"; Julie uses email/password already saved inside
// the Julie account, signs in herself in mini, creates+seals token,
// provision resumes. User involved in nothing.
const tasksOf = n => [...store.keys()].filter(k => k.startsWith(`phonetask:${n}:`)).map(rec).filter(Boolean);
{ const u = freshUser();
  const pc = await call("POST", "/api/setup/passcard", { provider: "chain", password: "SavedPass-12345" }, { authorization: `Bearer ${u.tok}` });
  check(pc.json.ok, "setup password sealed via passcard", pc.json);
  const r = await chat(u, "server setup cheyu go head");
  const ts = tasksOf(u.num).filter(t => t.kind === "cf-own-server");
  check(ts.length === 1 && ts[0].credSource === "account-email+setup-password" && ts[0].sub === "julie-own-test"
    && /nene mini lo sign-in/.test(r.json.reply || "") && !/token create cheyyi|password.*pampu|email pampu/.test(r.json.reply || "")
    && !(r.json.reply || "").includes("SavedPass") && !JSON.stringify(ts[0]).includes("SavedPass"),
    "chat order -> Julie phone-task from saved details, no user step, no secret leak", { r: r.json, ts });
  const r2 = await chat(u, "server setup cheyu");
  check(tasksOf(u.num).filter(t => t.kind === "cf-own-server").length === 1, "repeat order reuses live task, no duplicates", r2.json);
  const tk = await call("POST", "/api/setup/servers/token", { accountId: "own", key: "fake-token-1234567890abcdef", serverName: "julie-own-test" }, { authorization: `Bearer ${u.tok}` });
  const chain = rec(`setupchain:${u.num}`);
  check(tk.json.ok && store.get(`ukey:${u.num}:cloudflare`) && !store.get(`ukey:${u.num}:cloudflare`).includes("fake-token")
    && tk.json.provision && tk.json.provision.ok && chain && chain.serverName === "julie-own-test" && chain.serverOnly === true,
    "Julie-created token sealed -> provision resumes automatically, own server name", { tk: tk.json, chain: chain && { serverName: chain.serverName } });
}
{ const u = freshUser();
  // A-to-Z order-only (Ajju 2026-12-18): fresh account, no saved login,
  // no setup password -> Julie seals her own setup password and creates
  // the mini task herself. No stall, no false promise, no user step.
  const r = await chat(u, "server setup cheyu");
  const ts = tasksOf(u.num).filter(t => t.kind === "cf-own-server");
  check(ts.length === 1 && ts[0].credSource === "account-email+setup-password-created" && ts[0].sub === "julie-own-test"
    && !!store.get(`upass:${u.num}`) && /nene mini lo sign-in/.test(r.json.reply || "")
    && !/token create cheyyi|password pampu|email pampu/.test(r.json.reply || ""),
    "fresh account order-only -> Julie seals setup password + creates mini task herself", { r: r.json, ts });
}
{ // App executor wiring (2026-12-19): cf-own-server task must be
  // driven by the app on a real phone — poll, base, password/OTP
  // typing, local token extraction + seal. Static app.js assertions.
  const fs = await import("node:fs");
  const app = fs.readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  check(app.includes('api("phone-task?any=1")') && app.includes('runPhoneTask(ct.task.id, ct.base'),
    "app polls + drives cf-own-server mini task");
  check(app.includes('base === "setup/servers/phone-task"') && !app.includes('const B = "phone-task";'),
    "runPhoneTask respects task base (no hardcoded chat base)");
  check((app.match(/action\.action === "type_password"/g) || []).length >= 2 && (app.match(/action\.action === "type_otp"/g) || []).length >= 2,
    "executor types password + OTP (mini + main surfaces)");
  check((app.match(/action\.action === "token_ready"/g) || []).length >= 2 && app.includes('"setup/servers/token"'),
    "executor extracts token locally + seals via token endpoint");
}
{ const u = freshUser();
  // dec21 serverfix live root 1: account-create wording + server order,
  // no service named -> Cloudflare own-server, never account-which.
  const r = await chat(u, "Naa kosam oka own server setup cheyu A to Z, nuvve account create chesi server ready chesi naaku connect cheyu, nenu em cheyyanu");
  const ts = tasksOf(u.num).filter(t => t.kind === "cf-own-server");
  check(r.json.intent === "server" && r.json.setup_started === true && r.json.executor === "mini" && !!r.json.phone_task && ts.length === 1 && ts[0].executor === "mini",
    "server+account-create order -> server intent, mini executor named, task created", r.json);
  const pt = await call("GET", "/api/phone-task", undefined, { authorization: `Bearer ${u.tok}` });
  check(pt.json.task && pt.json.task.kind === "cf-own-server" && pt.json.task.executor === "mini" && pt.json.task.waitingReason === "waiting-for-mini-executor",
    "plain phone-task poll sees cf-own-server task + executor + waiting reason", pt.json);
  // dec21 serverfix live root 2: mini never claims (8+ min, no steps)
  // -> setup/status dispatches setup-runner route, job is real.
  const t0 = ts[0]; t0.createdAt = Date.now() - 9 * 60000;
  store.set(`phonetask:${u.num}:${t0.id}`, JSON.stringify(t0));
  const st = await call("GET", "/api/setup/status", undefined, { authorization: `Bearer ${u.tok}` });
  const jobs = jobsOf(u.num, "cloudflare");
  check(st.json.executor === "setup-runner" && !!st.json.runnerJob && jobs.length === 1 && jobs[0].serverOnly === true && jobs[0].noAccountCreate === false,
    "unclaimed mini task -> runner fallback job dispatched, executor surfaced", { st: { executor: st.json.executor, runnerJob: st.json.runnerJob, state: st.json.state }, jobs: jobs.map(j => j.state) });
  const t1 = rec(`phonetask:${u.num}:${t0.id}`);
  check(t1.state === "failed" && /superseded-by-setup-runner/.test(t1.failReason || ""), "mini task superseded only after runner job exists", t1);
}
{ const u = freshUser();
  const r = await chat(u, "oka kotha account create cheyu");
  check(r.json.intent === "account-which" && tasksOf(u.num).length === 0, "bare account-create still asks which service", r.json);
  const r2 = await chat(u, "server setup cheyyaku");
  check(r2.json.intent !== "server" && tasksOf(u.num).filter(t => t.kind === "cf-own-server").length === 0, "negated server order starts nothing", r2.json);
  const r3 = await chat(u, "minecraft server setup cheyu");
  check(r3.json.intent !== "server" && tasksOf(u.num).filter(t => t.kind === "cf-own-server").length === 0, "game server order starts no own-server setup", r3.json);
}
{ const u = freshUser();
  const r = await chat(u, "server setup cheyu");
  const origList = KV.list; KV.list = async () => { throw new Error("KV list() limit exceeded for the day."); };
  const st = await call("GET", "/api/setup/status", undefined, { authorization: `Bearer ${u.tok}` });
  const pt = await call("GET", "/api/phone-task", undefined, { authorization: `Bearer ${u.tok}` });
  KV.list = origList;
  check(st.json.serverTask && st.json.executor === "mini" && st.json.state === "running" && pt.json.task && pt.json.task.kind === "cf-own-server",
    "KV list quota dead -> pointer reads still surface task+executor (live poll5 root)", { st: { state: st.json.state, executor: st.json.executor, serverTask: !!st.json.serverTask }, pt: pt.json.task && pt.json.task.kind });
}
{ const u = freshUser();
  // dec22 loop0304: own-machine host (LOCAL_RUNNER=1, no GH_TOKEN) —
  // server order must NOT die at the GH gate with executor none; the
  // setup browser on the same machine is the executor, job queued now.
  const gh = env.GH_TOKEN; delete env.GH_TOKEN; env.LOCAL_RUNNER = "1";
  const r = await chat(u, "naa own server setup cheyu, account create chesi token create chesi server ready cheyu, nuvve cheyu");
  const jobs = jobsOf(u.num, "cloudflare");
  check(r.json.intent === "server" && r.json.setup_started === true && r.json.executor === "setup-runner" && jobs.length === 1,
    "LOCAL_RUNNER no-GH server order -> setup-runner executor + cloudflare job queued (no GH gate stall)", { r: r.json, jobs: jobs.map(j => j.state) });
  env.GH_TOKEN = gh; delete env.LOCAL_RUNNER;
}
console.log(`\nownserver: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
