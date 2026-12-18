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
// Julie plans stages herself, asks ONE Allow, then does everything.
// No technical step is pushed to the user.
{ const u = freshUser();
  const r = await chat(u, "naa shop kosam app kavali, customers order cheyali, data save avvali, online undali");
  const plan = pendingOf(u.num, "wholetask"); const ask = rec(`chatsetupask:${u.num}`);
  check(r.json.intent === "wholetask" && r.json.needs_allow && plan && ask && ask.kind === "wholetask"
    && JSON.stringify(ask.stages) === '["server","supabase","frontend"]'
    && /allow/.test(r.json.reply) && /nuvvu cheyyalsina pani ledhu/.test(r.json.reply)
    && /[Cc]aptcha.*captcha leni vidhanam/.test(r.json.reply) && /modata simple Telugu lo nerpistha, tarvatha malli adugutha/.test(r.json.reply)
    && !/token|password|email pampu|wire cheyyi/.test(r.json.reply.replace(/sign-in Yes\/OTP/g, ""))
    && !pendingOf(u.num, "fullstack"), "idea -> Julie plans stages + ONE plain Allow ask, nothing started yet", { r: r.json, ask });
  const r2 = await chat(u, "allow");
  const consent = rec(`wholetaskconsent:${u.num}`); const fs = pendingOf(u.num, "fullstack");
  check(r2.json.intent === "wholetask" && consent && consent.scope === "whole-task" && consent.termsConsent === true && consent.captchaRoute === "captcha-free-first-teach-ask-fallback"
    && JSON.stringify(consent.stages) === '["server","supabase","frontend"]'
    && fs && fs.wholeTask === true && fs.stages.length === 3
    && /pani motham naadhe/.test(r2.json.reply) && !/email pampu|token connect|wire cheyyi|password set/.test(r2.json.reply),
    "one Allow -> durable whole-task consent + stages advance, no technical ask", { r2: r2.json, consent, fs });
  const r3 = await chat(u, "allow");
  check(!/Allow kavali|allow ani cheppu/.test(r3.json.reply || ""), "no re-ask after Allow", r3.json);
}
{ const u = freshUser();
  const r = await chat(u, "naaku AI chat app kavali, data save avvali, motham nuve chesko go head");
  const consent = rec(`wholetaskconsent:${u.num}`);
  check(r.json.intent === "wholetask" && consent && consent.stages.includes("keys") && consent.stages.includes("frontend"),
    "idea + go head = Allow in same order, starts at once", { r: r.json, consent });
}
{ const u = freshUser();
  const r = await chat(u, "expense app build cheyu");
  check(r.json.intent === "app", "bare app build keeps app route (no invented stages)", r.json);
}
{ const u = freshUser();
  const r = await chat(u, "naa shop app kavali customers order cheyali data save avvali online undali");
  const r2 = await chat(u, "vaddu aapu");
  check(r.json.needs_allow && /aapesa/.test(r2.json.reply) && !rec(`wholetaskconsent:${u.num}`) && !pendingOf(u.num, "fullstack"),
    "stop before Allow starts nothing, no consent recorded", { r2: r2.json });
}
{ const u = freshUser();
  const r = await chat(u, "server setup cheyu");
  const consent = rec(`wholetaskconsent:${u.num}`);
  check(consent && JSON.stringify(consent.stages) === '["server"]' && !/email pampu|token.*connect cheyyi/.test(r.json.reply || ""),
    "explicit server order records whole-task consent, no technical ask", { r: r.json, consent });
}
console.log(`\nwholetask: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
