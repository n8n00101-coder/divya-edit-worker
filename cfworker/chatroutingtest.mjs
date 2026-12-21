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
async function waSend(from, text) {
  const before = outbox.length, ps = [];
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  await worker.fetch(new Request("https://divya.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), env, { waitUntil(p) { ps.push(Promise.resolve(p)); }, passThroughOnException() {} });
  for (let i = 0; i < 6; i++) { const q = ps.splice(0); if (!q.length) break; await Promise.all(q); }
  return outbox.slice(before);
}
const waTexts = ms => ms.filter(m => m.type === "text").map(m => m.text.body).join("\n");

// --- API keys SAFE: natural orders route, no automated signup ---
for (const msg of ["API keys add cheyu", "setup cheyyi", "naaku kotha AI model keys kavali", "keys setup cheyu", "setup cheyu"]) {
  const u = freshUser(); const d0=dispatches.length; const r = await chat(u, msg);
  const fin=rec(`setupdone:${u.num}`);
  check(r.json && r.json.intent === "keys" && !rec(`setupchain:${u.num}`) && fin && Object.values(fin.failReason||{}).some(x=>/official-account-required/.test(x)) && dispatches.length===d0 && /OTP connected email nunchi nene|Yes\/OTP maatrame tap/.test(r.json.reply) && !/create cheyyanu/.test(r.json.reply) && r.json.action && r.json.action.type === "phonetask" && [...store.keys()].some(k => k.startsWith(`phonetask:${u.num}:`)), `keys order safe-pending + REAL mini task created, Julie drives account in mini, OTP/Yes Julie herself: ${msg}`, {r:r.json,fin});
}
// 2026-12-19 keys queue: anni providers order = durable queue, one
// mini task at a time, advance on fail, done-without-seal = failed.
{ const u = freshUser(); const r = await chat(u, "Naaku API keys thechukoni pettuko, anni providers, nuvve cheyu");
  const q = rec(`keysqueue:${u.num}`);
  check(r.json.intent === "keys" && q && q.providers.length >= 20 && q.current === "groq" && /Start chesa/.test(r.json.reply) && !/emi start cheyyaledhu/.test(r.json.reply), "anni providers: queue start, honest reply", { r: r.json, q });
  const t1 = q.currentTask;
  await call("POST", "/api/phone-task/result", { id: t1, state: "failed", detail: "test fail" }, { authorization: `Bearer ${u.tok}` });
  const q2 = rec(`keysqueue:${u.num}`);
  check(q2.current === "openrouter" && q2.failed.groq, "queue advances groq fail -> openrouter", q2);
  await call("POST", "/api/phone-task/result", { id: q2.currentTask, state: "done", detail: "done" }, { authorization: `Bearer ${u.tok}` });
  const q3 = rec(`keysqueue:${u.num}`);
  check(q3.current === "gemini" && /seal avvaledu/.test(q3.failed.openrouter || "") && !q3.done.includes("openrouter"), "done without sealed key = failed named, advance", q3); }
{ const u = freshUser(); const r = await chat(u, "Groq api key create chesi connect chesko");
  const fin=rec(`setupdone:${u.num}`); const consent=rec(`setupconsent:${u.num}`);
  const chainB=rec(`setupchain:${u.num}`); const jobB=chainB && chainB.current ? rec(`setupjob:${chainB.current}`) : null;
  check(r.json.intent === "keys" && consent && JSON.stringify(consent.providers) === '["groq"]' && r.json.executor === "setup-runner" && r.json.setup_started === true && jobB && jobB.provider === "groq" && !(fin && /official-account-required/.test((fin.failReason||{}).groq||"")), "named groq one-provider = scoped consent + setup-runner dispatch (route-B)", { r: r.json, consent, fin, chainB, jobB }); }
{ const u = freshUser(); const r = await chat(u, "Jina api key create chesi connect chesko, vere provider vaddu");
  const fin=rec(`setupdone:${u.num}`); const consent=rec(`setupconsent:${u.num}`);
  const chainB=rec(`setupchain:${u.num}`); const jobB=chainB && chainB.current ? rec(`setupjob:${chainB.current}`) : null;
  check(r.json.intent === "keys" && consent && JSON.stringify(consent.providers) === '["jina"]' && r.json.executor === "setup-runner" && r.json.keysQueue && r.json.keysQueue.current === "jina" && r.json.setup_started === true && jobB && jobB.provider === "jina" && !(fin && /official-account-required/.test((fin.failReason||{}).jina||"")), "named jina one-provider = scoped consent + setup-runner dispatch (route-F)", { r: r.json, consent, fin, chainB, jobB }); }
{ const u = freshUser(); const r = await chat(u, "groq allow cheyu");
  const fin=rec(`setupdone:${u.num}`); const chainB=rec(`setupchain:${u.num}`);
  const jobB=chainB && chainB.current ? rec(`setupjob:${chainB.current}`) : null;
  check(r.json.intent === "keys" && r.json.executor === "setup-runner" && jobB && jobB.provider === "groq" && chainB.termsConsent === true && !(fin && /official-account-required/.test((fin.failReason||{}).groq||"")), "route-A: groq allow-affirmation = terms consent + setup-runner (no wholetask pre-record)", { r: r.json, fin, chainB, jobB }); }
{ const u = freshUser(); const r = await chat(u, "API keys ela setup cheyu?");
  check(!rec(`setupchain:${u.num}`), "how-question starts nothing", r.json);
  const r2 = await chat(u, "sare");
  check(r2.json.intent === "keys" && rec(`setupdone:${u.num}`), "app 'sare' grants fresh ask, safe check only", r2.json); }
{ const u = freshUser(); store.set(`onboard:${u.num}`, JSON.stringify({ stage: "keys", email: "ob@example.com" }));
  const r = await chat(u, "sare");
  check(!rec(`setupchain:${u.num}`) && !jobsOf(u.num).length, "bare 'sare' + unfinished onboarding is NOT consent", r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ at: Date.now() - 31 * 60000, kind: "keys", scope: "keys", providers: ["groq"] }));
  const r = await chat(u, "sare");
  check(!rec(`setupchain:${u.num}`) && !store.get(`chatsetupask:${u.num}`), "stale pending ask grants nothing and is cleared", r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ at: Date.now() - 60000, kind: "keys", scope: "keys", providers: ["groq"] }));
  const r = await chat(u, "sare"); const consent = rec(`setupconsent:${u.num}`);
  check(r.json.intent === "keys" && consent && JSON.stringify(consent.providers) === '["groq"]' && consent.scope === "keys" && consent.scoped && consent.via === "fresh-pending-ask", "fresh ask grants only its named provider, keys scope", { r: r.json, consent }); }
{ const u = freshUser(); const r = await chat(u, "API keys add cheyu"); const consent = rec(`setupconsent:${u.num}`);
  check(consent && consent.scope === "keys" && consent.via === "explicit-chat-order" && !consent.providers.includes("cloudflare"), "explicit generic keys = keys-only consent (no server step)", { consent }); }
// Mocked authorized key: official test stub -> sealed -> verify -> used by setup check
{ const u=freshUser(); const fake="authorized-test-key-123456";
  const sv=await call("POST","/api/keys/save",{provider:"groq",key:fake,consent:true},{authorization:`Bearer ${u.tok}`});
  const ts=await call("POST","/api/keys/test",{provider:"groq"},{authorization:`Bearer ${u.tok}`});
  const r=await chat(u,"Groq api key setup cheyu"); const fin=rec(`setupdone:${u.num}`);
  check(sv.json.ok && ts.json.ok && store.get(`ukey:${u.num}:groq`) && !store.get(`ukey:${u.num}:groq`).includes(fake) && fin && fin.keys && fin.keys.groq && !(r.json.reply||"").includes(fake), "MOCKED authorized key save/verify/use, sealed+not echoed", {sv:sv.json,ts:ts.json,fin}); }

// --- One server SAFE: pending without token; API-only chain with mocked authorized token ---
for (const msg of ["server setup cheyu", "Cloudflare server setup cheyu"]) {
  const u = freshUser(); const d0=dispatches.length; const r = await chat(u, msg);
  const p = pendingOf(u.num, "server");
  check(r.json.intent === "server" && r.json.pending && !r.json.needs_token && p && p.blocker === "julie_creating_token_from_saved_login" && /OTP connected email/.test(r.json.reply || "") && !/token create cheyyi|password pampu/.test(r.json.reply || "") && r.json.pending_job === p.id && !rec(`setupchain:${u.num}`) && dispatches.length===d0, `server A-to-Z mini task without token, durable pending, no dispatch: ${msg}`, { r: r.json, p });
}
{ const u=freshUser(); const fake="authorized-cf-token-123456";
  const sv=await call("POST","/api/keys/save",{provider:"cloudflare",key:fake,consent:true},{authorization:`Bearer ${u.tok}`});
  const r=await chat(u,"server setup cheyu"); const c=rec(`setupchain:${u.num}`); const j=jobsOf(u.num,"cloudflare")[0]; const consent=rec(`setupconsent:${u.num}`);
  check(sv.json.ok && r.json.setup_started && c && c.serverOnly && c.noAccountCreate && JSON.stringify(c.providers)==='["cloudflare"]' && j && !!j.cfToken && consent.single===true && !(r.json.reply||"").includes(fake), "MOCKED authorized token -> one server-only API job", {sv:sv.json,r:r.json,consent}); }

{ const u=freshUser(); const fake="authorized-cf-token-654321";
  await call("POST","/api/keys/save",{provider:"cloudflare",key:fake,consent:true},{authorization:`Bearer ${u.tok}`});
  dispatchFails = true; const r=await chat(u,"server setup cheyu"); dispatchFails = false;
  const p=pendingOf(u.num,"server");
  check(r.json.intent==="server" && !r.json.setup_started && r.json.pending && p && p.blocker==="dispatch_failed" && !/nadusthundhi|is running/.test(r.json.reply||"") && !(r.json.reply||"").includes(fake), "dispatch failure NEVER claimed started; durable pending", {r:r.json,p}); }

// --- Six servers SAFE: disabled always ---
for (const msg of ["6 servers setup cheyu", "naa servers anni setup cheyu", "six servers setup cheyu"]) {
  const u = freshUser(); const r = await chat(u, msg); const p = pendingOf(u.num, "six-servers");
  check(r.json.intent === "six-servers" && r.json.pending && r.json.disabled && p && p.disabled && !rec(`sixloop:${u.num}`), `six disabled pending: ${msg}`, r.json);
}
{ const u = freshUser();
  const accounts = [0,1,2,3,4,5].map(i => ({ idx: i, email: `six${i}@example.com` }));
  const a = await call("POST", "/api/setup/servers/accounts", { consent: true, accounts }, { authorization: `Bearer ${u.tok}` });
  const st = await call("POST", "/api/setup/servers/loop/start", { consent: true }, { authorization: `Bearer ${u.tok}` });
  const step = await call("POST", "/api/setup/servers/loop/step", {}, { authorization: `Bearer ${u.tok}` });
  const pt = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 0 }, { authorization: `Bearer ${u.tok}` });
  check(a.status===403 && a.json.disabled && st.status===403 && step.status===403 && pt.status===403 && !rec(`sixloop:${u.num}`), "six endpoints all disabled 403", {a:a.json,st:st.json}); }
{ const u = freshUser();
  const r = await call("POST", "/api/servers/provision", { scopedConsent: { source: "explicit-chat-order", kind: "server", scope: "server", single: true, at: Date.now() } }, { authorization: `Bearer ${u.tok}` });
  check(!(r.json && r.json.ok) && !rec(`setupchain:${u.num}`), "request JSON cannot forge internal scoped consent", r.json); }

// --- Supabase: durable pending, never faked ---
for (const msg of ["Supabase setup cheyu", "Supabase database setup cheyu"]) {
  const u = freshUser(); const r = await chat(u, msg);
  check(r.json.intent === "supabase" && r.json.pending && pendingOf(u.num, "supabase") && r.json.setup_started && r.json.executor === "setup-runner" && /setup browser/.test(r.json.reply), `supabase runner started: ${msg}`, r.json);
}
{ const u = freshUser(); const r = await chat(u, "create a todo app with Supabase database");
  const j = jobsOf(u.num, "agent")[0]; const plan = pendingOf(u.num, "fullstack");
  check(r.json.intent === "fullstack" && r.json.agent_started && plan && JSON.stringify(plan.stages.map(x => x.id)) === '["supabase","frontend"]' && plan.stages[0].status === "running" && plan.stages[0].executor === "setup-runner" && plan.stages[0].job && plan.stages[1].status === "running" && j && /Supabase/.test(j.task) && /running/.test(r.json.reply), "todo+Supabase: staged plan supabase(setup-runner running, honest) -> frontend agent, not faked", { r: r.json, plan, task: j && j.task }); }

// --- Fullstack combined order (v233): ONE staged plan, no stage dropped ---
{ const u = freshUser(); const d0 = dispatches.length;
  const r = await chat(u, "server setup cheyu, API keys setup cheyu, Supabase backend setup cheyu, frontend app build cheyu");
  const plan = pendingOf(u.num, "fullstack"); const j = jobsOf(u.num, "agent")[0];
  check(r.json.intent === "fullstack" && plan && JSON.stringify(plan.stages.map(x => x.id)) === '["server","keys","supabase","frontend"]'
    && plan.stages[0].status === "blocked" && plan.stages[0].blocker === "julie_creating_token_from_saved_login"
    && plan.stages[1].status === "running" && rec(`keysqueue:${u.num}`) && rec(`keysqueue:${u.num}`).providers.length >= 20
    && plan.stages[2].status === "running" && plan.stages[2].executor === "setup-runner"
    && plan.stages[3].status === "running" && r.json.agent_started && j && /fullstack plan/.test(j.task) && /Do not fake/.test(j.task)
    && plan.state === "running" && /server/.test(r.json.reply) && /Supabase/.test(r.json.reply),
    "combined server+keys+Supabase+app: staged plan in order, honest blocked stages, frontend runs", { r: r.json, plan }); }
{ const u = freshUser(); const r = await chat(u, "fullstack app build cheyu");
  const plan = pendingOf(u.num, "fullstack");
  check(r.json.intent === "fullstack" && plan && plan.stages.length === 4, "bare 'fullstack' word stages all four", { r: r.json, plan }); }
// Continuing stages: a plan whose server stage was running, chain now
// gone with no server provisioned -> status ask reconciles it blocked
// (never done) and CONTINUES keys -> supabase -> frontend.
{ const u = freshUser();
  const id = "fsplan-test-1";
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: u.num, kind: "fullstack", state: "running", request: "server + keys + Supabase + todo app build cheyu", lang: "te", at: Date.now(), upd: Date.now(), stages: [{ id: "server", status: "running" }, { id: "keys", status: "pending" }, { id: "supabase", status: "pending" }, { id: "frontend", status: "pending" }] }));
  store.set(`chatpending:${u.num}:fullstack`, id);
  const r = await chat(u, "fullstack ayindha?");
  const plan = pendingOf(u.num, "fullstack");
  check(r.json.intent === "fullstack" && plan.stages[0].status === "blocked" && plan.stages[0].blocker === "server_not_provisioned"
    && plan.stages[1].status === "running" && plan.stages[2].status === "running" && plan.stages[2].executor === "setup-runner" && plan.stages[3].status === "running"
    && jobsOf(u.num, "agent").length === 1, "fullstack status ask reconciles + continues remaining stages", { r: r.json, plan }); }

// Agent data-app delivery (2026-12-19 live habit-tracker failure):
// agent obeyed the /appdata backend instruction, htmlAppCheck's
// blanket fetch ban rejected it into template fallback, the stage
// read done with delivery=null, and "App status enti? Ayindha?"
// fell through to a lecture card. All three must now hold.
{ const u = freshUser();
  const html = `<!DOCTYPE html><html><head><title>HabitFlow</title></head><body><h1>HabitFlow</h1><form id="habit-form"><input id="habit-name"><button>Add</button></form><ul id="habit-list"></ul><div id="streak-display"></div><script>
const API='/appdata/fsplan9/records';let habits=[];
async function load(){const r=await fetch(API);const j=await r.json();habits=j.records||[];render();}
async function addHabit(name){await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({data:{name}})});load();}
async function tick(id){await fetch(API+'/'+id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({status:'done'})});load();}
async function del(id){await fetch(API+'/'+id,{method:'DELETE'});load();}
function render(){document.getElementById('habit-list').innerHTML=habits.map(h=>'<li>'+h.data.name+'</li>').join('');}
document.getElementById('habit-form').addEventListener('submit',e=>{e.preventDefault();addHabit(document.getElementById('habit-name').value);});
load();
</script></body></html>`;
  const job = "agentjobhabit1";
  store.set(`setupjob:${job}`, JSON.stringify({ job, user: u.num, provider: "agent", state: "done", at: Date.now(), upd: Date.now(), task: "habit tracker app build cheyu data save avvali online undali\nBuild this app itself as ONE self-contained index.html and test it", steps: [] }));
  store.set(`agentcur:${u.num}`, JSON.stringify({ job }));
  store.set(`agentws:${job}`, JSON.stringify({ files: { "index.html": html }, at: Date.now() }));
  const st = await call("GET", "/api/agent/status", undefined, { authorization: `Bearer ${u.tok}` });
  check(st.json.agent && st.json.agent.output && st.json.agent.output.source === "agent" && st.json.agent.output.title === "HabitFlow", "agent /appdata data app passes check, no template fallback", st.json.agent);
  const id = "fsplan9";
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: u.num, kind: "fullstack", state: "running", request: "habit tracker app build cheyu data save avvali online undali", lang: "te", at: Date.now(), upd: Date.now(), stages: [{ id: "frontend", status: "running", job }] }));
  store.set(`chatpending:${u.num}:fullstack`, id);
  const r = await chat(u, "App status enti? Ayindha?");
  const plan = pendingOf(u.num, "fullstack");
  check(r.json.intent === "fullstack" && r.json.delivery && /\/p\/fsplan9$/.test(r.json.delivery.url) && r.json.delivery.source === "agent" && (r.json.reply || "").includes(r.json.delivery.url) && store.get("page:fsplan9") === html && plan.stages[0].status === "done", "natural status ask returns plan + agent app link delivery", { r: r.json, plan });
  const r2 = await chat(u, "App status enti? Ayindha?");
  check(r2.json.delivery && /\/p\/fsplan9$/.test(r2.json.delivery.url), "done plan status ask keeps delivery link (backfill/idempotent)", r2.json); }
{ const u = freshUser();
  const html = `<!DOCTYPE html><html><head><title>HabitFlow</title></head><body><h1>HabitFlow</h1><script>fetch('https://evil.example.com/x');</script></body></html>`;
  const job = "agentjobevil1";
  store.set(`setupjob:${job}`, JSON.stringify({ job, user: u.num, provider: "agent", state: "done", at: Date.now(), upd: Date.now(), task: "habit tracker app build cheyu\nBuild this app itself as ONE self-contained index.html and test it", steps: [] }));
  store.set(`agentcur:${u.num}`, JSON.stringify({ job }));
  store.set(`agentws:${job}`, JSON.stringify({ files: { "index.html": html }, at: Date.now() }));
  const st = await call("GET", "/api/agent/status", undefined, { authorization: `Bearer ${u.tok}` });
  check(st.json.agent && st.json.agent.output && st.json.agent.output.source === "built-in-template-fallback", "external fetch still rejected into labelled fallback", st.json.agent); }

// --- Apps: real agent job, requirements in the task ---
for (const msg of ["build a todo app for me", "naaku oka todo app cheyu", "oka app cheyu database tho", "make an app with login and database", "create an app and deploy it", "create a todo app"]) {
  const u = freshUser(); const r = await chat(u, msg); const j = jobsOf(u.num, "agent")[0];
  check((r.json.intent === "app" || r.json.intent === "wholetask") && r.json.agent_started && j && j.task.startsWith(msg), `app agent job: ${msg}`, { r: r.json, task: j && j.task });
  if (/database|login|deploy/.test(msg)) check(/pending|aagindhi|stopped|chesthunna|doing it/.test(r.json.reply) && /not fake|fake cheyyakudadhu|Do not fake/.test(j.task) && !/wire cheyyi|token connect|email pampu/.test(r.json.reply), `backend honest pending, no technical ask: ${msg}`, r.json.reply);
}

// --- Video-link setup: official metadata only, never run, not creation/browse ---
const YT = "https://www.youtube.com/watch?v=abc123XYZ09";
const IG = "https://www.instagram.com/reel/Abc123xYz/";
for (const msg of [`${YT} setup this`, `${YT} do this`, `${YT} setup cheyu`, `ee video lo unna tool setup cheyu ${YT}`, `${IG} ee reel lo unna tool setup cheyu`]) {
  const u = freshUser(); const r = await chat(u, msg); const p = pendingOf(u.num, "video-link-setup");
  check(r.json.intent === "video-link-setup" && r.json.pending && p && p.fetched === false && p.executed === false && p.setupDone === false && (p.url === YT || p.url === IG) && !jobsOf(u.num).length && !rec(`setupchain:${u.num}`), `video-link pending: ${msg.slice(0, 60)}`, r.json);
}
check(fetched.filter(u => /youtube|instagram/.test(u)).every(u => u.startsWith("https://www.youtube.com/oembed?")), "only official oEmbed was fetched; no watch page, no Instagram", fetched.filter(u => /youtube|instagram/.test(u)));

// --- Negatives ---
{ const u = freshUser(); const r = await chat(u, YT);
  check(r.json.browse_started === true && !pendingOf(u.num, "video-link-setup"), "bare link stays browse", r.json); }
{ const u = freshUser(); const r = await chat(u, "hi, ela unnav");
  check(!jobsOf(u.num).length && !rec(`setupchain:${u.num}`) && !store.get(`chatpending:${u.num}:app`), "normal chat starts nothing", r.json); }
{ const u = freshUser(); const r = await chat(u, "oka video cheyu loneliness gurinchi");
  check(r.json.intent !== "video-link-setup" && r.json.intent !== "app" && !pendingOf(u.num, "video-link-setup") && !jobsOf(u.num, "agent").length, "video creation without link is not stolen", r.json); }
{ const u = freshUser(); const r = await chat(u, "naa api key enti");
  check(!rec(`setupchain:${u.num}`) && /sealed/.test(r.json.reply || ""), "key-value ask: no leak, no start", r.json); }
{ const u = freshUser(); const fake = "gsk_" + "A".repeat(28); const r = await chat(u, `API keys add cheyu ${fake}`);
  check(!rec(`setupchain:${u.num}`) && !(r.json.reply || "").includes(fake) && !(store.get(`h:${u.num}`) || "").includes(fake), "secret-looking value blocked + redacted", r.json); }
{ const u = freshUser(); const r = await chat(u, "enni api keys unnayi");
  check(!rec(`setupchain:${u.num}`), "keys-count question starts nothing", r.json); }

// --- Negated orders start NOTHING; corrections route only the positive
// kind (2026-12-19 rig: "server setup cheyyaku" recorded consent and a
// phone task, "app build cheyyaku" started the agent, "server kaadhu,
// supabase setup cheyu" staged both). ---
for (const msg of ["server setup cheyyaku", "API keys setup cheyyaku", "app build cheyyaku", "supabase setup vaddu", "plugin build cheyyaku"]) {
  const u = freshUser(); const r = await chat(u, msg);
  check(!r.json.intent && !rec(`setupconsent:${u.num}`) && !rec(`wholetaskconsent:${u.num}`) && !rec(`chatsetupask:${u.num}`)
    && ![...store.keys()].some(k => k.startsWith(`chatpending:${u.num}:`) || k.startsWith(`phonetask:${u.num}:`))
    && !rec(`setupchain:${u.num}`) && !rec(`agentcur:${u.num}`),
    `negated order starts nothing, arms nothing: ${msg}`, r.json);
}
{ const u = freshUser(); const r = await chat(u, "server kaadhu, supabase setup cheyu");
  check(r.json.intent === "supabase" && pendingOf(u.num, "supabase") && !pendingOf(u.num, "fullstack") && !pendingOf(u.num, "server"),
    "correction server kaadhu -> supabase only, no fullstack/server stage", r.json); }
{ const u = freshUser(); const r = await chat(u, "keys setup cheyyaku, server setup cheyu");
  check(r.json.intent === "server" && pendingOf(u.num, "server") && !pendingOf(u.num, "fullstack"),
    "correction keys cheyyaku -> server only", r.json); }
{ const u = freshUser(); const r = await chat(u, "server setup vaddu, API keys setup cheyu");
  check(r.json.intent === "keys" && !pendingOf(u.num, "server") && !pendingOf(u.num, "fullstack"),
    "correction server vaddu -> keys only", r.json); }
{ const u = freshUser(); const r = await chat(u, "server setup cheyu, keys vaddu");
  check(r.json.intent === "server" && pendingOf(u.num, "server") && !pendingOf(u.num, "fullstack"),
    "trailing keys vaddu dropped, server only", r.json); }
{ const u = freshUser(); const r = await chat(u, "keys vaddu server setup cheyu");
  check(r.json.intent === "server" && !pendingOf(u.num, "fullstack"),
    "no-comma correction keys vaddu -> server only", r.json); }

// --- WhatsApp ---
{ const ms = await waSend(OWNERS[0], "API keys add cheyu");
  check(/Allow|sare/.test(waTexts(ms)) && rec(`wasetupask:${OWNERS[0]}`) && !/Julie app lone/.test(waTexts(ms)), "WA clear keys order = Allow card, not blanket block", waTexts(ms));
  await waSend(OWNERS[0], "sare");
  check(!rec(`setupchain:${OWNERS[0]}`) && !!rec(`setupdone:${OWNERS[0]}`), "WA sare after keys order = safe check, no signup chain"); }
{ const ms = await waSend(OWNERS[1], `${YT} setup cheyu`);
  check(pendingOf(OWNERS[1], "video-link-setup") && /pending/i.test(waTexts(ms)), "WA video-link pending", waTexts(ms)); }
{ const ms = await waSend(OWNERS[2], "naaku oka todo app cheyu");
  check(jobsOf(OWNERS[2], "agent").length === 1, "WA app order starts agent", waTexts(ms)); }
{ const fake = "gsk_" + "B".repeat(28); const ms = await waSend(OWNERS[3], `API keys add cheyu ${fake}`);
  check(!rec(`setupchain:${OWNERS[3]}`) && !waTexts(ms).includes(fake), "WA secret-looking value blocked", waTexts(ms)); }
{ const ms = await waSend(OWNERS[3], "enni api keys unnay");
  check(/API keys/.test(waTexts(ms)) && !/Julie app lone/.test(waTexts(ms)) && !rec(`setupchain:${OWNERS[3]}`), "WA keys-count answered, no value, no start", waTexts(ms)); }
{ store.set(`wasetupask:${OWNERS[1]}`, JSON.stringify({ at: Date.now() - 31 * 60000, kind: "keys", scope: "keys", providers: ["groq"] }));
  await waSend(OWNERS[1], "sare");
  check(!rec(`setupchain:${OWNERS[1]}`), "WA bare 'sare' against stale ask starts nothing"); }
{ const consent = rec(`setupconsent:${OWNERS[0]}`);
  check(consent && consent.scope === "keys" && consent.scoped, "WA fresh Allow records keys-only consent", consent); }
check(fetched.filter(u => /youtube|instagram/.test(u)).every(u => u.startsWith("https://www.youtube.com/oembed?")), "still only official oEmbed after WA", fetched.filter(u => /youtube|instagram/.test(u)));

// dec21 supabase-runner: dispatch down -> exact reason + alternate
// route surfaced (mini task), never silent stall / fake start.
{ const u = freshUser(); dispatchFails = true;
  const r = await chat(u, "Supabase setup cheyu"); dispatchFails = false;
  check(r.json.intent === "supabase" && r.json.setup_started === false && r.json.executor === "mini-fallback" && r.json.phoneTask && /exact reason/.test(r.json.reply) && /Alternate route/.test(r.json.reply), "supabase dispatch down: exact reason + mini alternate, no fake start", r.json); }

console.log(`\n${passes} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
