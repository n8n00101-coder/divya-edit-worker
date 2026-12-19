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

// Whole-task chat Allow (Ajju 2026-12-18): user says only the idea,
// App-build intake (Ajju 2026-12-19 08:20): vague app order ->
// clear questions first, plan, one Allow, build. Nuvve build cheyu
// -> no questions. Reference as-it-is -> landmarks same, places/
// box sizes change, own name/content.
{ const u = freshUser();
  const r = await chat(u, "naa shop kosam app kavali");
  check(r.json.intent === "app-intake" && /ey type app/.test(r.json.reply) && /Evarikosam/.test(r.json.reply)
    && rec(`appintake:${u.num}`) && !pendingOf(u.num, "fullstack") && !rec(`wholetaskconsent:${u.num}`),
    "vague app order -> questions first, build start avvaledu", r.json);
  const r2 = await chat(u, "shop app, customers kosam");
  check(r2.json.intent === "app-intake" && /App peru/.test(r2.json.reply) && /features/.test(r2.json.reply), "answer -> peru/features questions", r2.json);
  const r3 = await chat(u, "app peru Fresh Mart, products cart orders payment undali");
  check(r3.json.intent === "app-intake" && /Design ela/.test(r3.json.reply) && /Data save/.test(r3.json.reply), "answer -> design/data questions", r3.json);
  const r4 = await chat(u, "Zomato laga design, options places change chesi box sizes different ga pettu, data save avvali online undali");
  check(r4.json.intent === "app-intake" && r4.json.app_plan && /Fresh Mart/.test(r4.json.reply) && /plan/.test(r4.json.reply)
    && /major options\/landmarks same/.test(r4.json.reply) && /Professional checklist/.test(r4.json.reply) && /offers/.test(r4.json.reply) && /notifications/.test(r4.json.reply) && /help/.test(r4.json.reply) && /allow/.test(r4.json.reply) && !pendingOf(u.num, "fullstack"),
    "answers -> proper plan + one Allow ask, inka build start avvaledu", r4.json);
  const r5 = await chat(u, "allow");
  const fs = pendingOf(u.num, "fullstack");
  check(r5.json.intent === "wholetask" && fs && /Fresh Mart/.test(fs.request) && !rec(`appintake:${u.num}`),
    "plan Allow -> build start, answers request lo unnayi", { r5: r5.json, fs });
}
{ const u = freshUser();
  const r = await chat(u, "naa shop kosam app kavali, nuvve decide chesi build cheyu, questions adagaku");
  check(r.json.intent === "wholetask" && !rec(`appintake:${u.num}`) && pendingOf(u.num, "fullstack"),
    "nuvve build cheyu -> questions lekunda Julie decide chesi build", r.json);
}
{ const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, "nuvve build cheyu");
  check(r.json.intent === "wholetask" && pendingOf(u.num, "fullstack") && !rec(`appintake:${u.num}`),
    "intake madhyalo nuvve build cheyu -> questions aapi build", r.json);
}
{ const u = freshUser();
  await chat(u, "oka booking app kavali");
  const r = await chat(u, "vaddu");
  check(/aapesa/.test(r.json.reply) && !rec(`appintake:${u.num}`) && !pendingOf(u.num, "fullstack"),
    "intake cancel -> em start avvaledu", r.json);
}
{ const u = freshUser();
  const r = await chat(u, "naa shop kosam app kavali, customers order cheyali, data save avvali, online undali");
  check(r.json.intent === "wholetask" && r.json.needs_allow && !rec(`appintake:${u.num}`),
    "already-clear order -> malli questions levu, whole-task Allow", r.json);
}
{ const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, "nuvve build cheyyaku");
  check(/aapesa/.test(r.json.reply) && !rec(`appintake:${u.num}`) && !pendingOf(u.num, "fullstack") && !rec(`wholetaskconsent:${u.num}`),
    "intake lo nuvve build cheyyaku -> build start avvaledu, consent ledhu", r.json);
}
for (const w of ["aapeyyi", "cancel cheyu", "vaddu le"]) {
  const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, w);
  check(/aapesa/.test(r.json.reply) && !rec(`appintake:${u.num}`) && !pendingOf(u.num, "fullstack"),
    `intake cancel "${w}" -> em start avvaledu`, r.json);
}
{ const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, "server setup cheyu");
  check(r.json.intent !== "app-intake" && !rec(`appintake:${u.num}`),
    "intake madhyalo server setup cheyu -> answer ga swallow avvaledu, server route", r.json);
}
{ const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, "app peru Fresh Mart, cart payment orders kavali");
  check(r.json.intent === "app-intake" && !!rec(`appintake:${u.num}`),
    "feature answer intake lone untundhi, switch avvaledu", r.json);
}
{ const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, "data supabase lo save avvali");
  check(r.json.intent === "app-intake" && !!rec(`appintake:${u.num}`),
    "supabase data answer intake lone, setup switch avvaledu", r.json);
}

for (const w of ["youtube lo video upload cheyu", "oka love video cheyu"]) {
  const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, w);
  check(r.json.intent !== "app-intake" && !rec(`appintake:${u.num}`),
    `intake madhyalo "${w}" -> answer ga swallow avvaledu, video route`, r.json);
}
{ const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, "app lo video upload feature kavali");
  check(r.json.intent === "app-intake" && !!rec(`appintake:${u.num}`),
    "video feature answer intake lone untundhi, switch avvaledu", r.json);
}

for (const w of ["naa kosam oka account create cheyu", "oka image create cheyu", "whatsapp lo message pampu"]) {
  const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, w);
  check(r.json.intent !== "app-intake" && !rec(`appintake:${u.num}`),
    `intake madhyalo "${w}" -> answer ga swallow avvaledu, kottha task route`, r.json);
}
for (const w of ["app lo account create feature kavali", "app lo image upload feature kavali", "app nunchi whatsapp message feature kavali"]) {
  const u = freshUser();
  await chat(u, "oka food app kavali");
  const r = await chat(u, w);
  check(r.json.intent === "app-intake" && !!rec(`appintake:${u.num}`),
    `feature answer "${w}" intake lone untundhi, switch avvaledu`, r.json);
}
console.log(`\nappintake: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
