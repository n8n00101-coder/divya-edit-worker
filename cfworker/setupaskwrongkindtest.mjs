// Explicit chat routing (2026-12-13): clear setup/app/video-link orders
// in app chat + WhatsApp reach the real existing machinery (setup chain,
// server-only provision, six-card loop, agent job) or a durable honest
// pending record (Supabase, tech-video). REAL Worker, in-memory KV,
// stubbed network: no credentials, no account creation, no deploy. A
// video link may reach ONLY YouTube's official oEmbed route here (the
// stub 404s it); the watch page and Instagram are asserted never
// fetched. The full guide pipeline is videoguidetest.mjs.
// Run: node cfworker/setupaskwrongkindtest.mjs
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

// wasetupask / waretrypend / setupchain wrong-kind + bare-answer parity
// (main tests dec19): while a setup Allow ask, a retry pend, or a live
// setup chain waits/runs, another kind's order/control/negation must
// route to its own handler and preserve (or correctly close) the setup
// state; bare confirm/decline belongs to the NEWEST ask; a negated
// setup answer ("setup vaddu/cheyyaku") disarms the ask / stops the
// chain, never leaves it armed for a stray "sare". WA + app parity.
// Full worker, in-memory KV, stubbed network: no credentials, no
// production upload. Run: node setupaskwrongkindtest.mjs
const ck=(label,cond,extra)=>check(cond,label,extra);
const PEND = at => ({ num: 1, job: "j1", mediaId: "", size: 0, targets: ["yt"], copy: { yt_title: "T", yt_description: "D", yt_tags: ["a"], ig_caption: "C", ig_hashtags: ["#x"] }, privacy: "unlisted", containerOnly: false, ytAcct: "a1", ytLabel: "Chan", ytEmail: "e@x.com", at });
const seedAsk = (n, at = Date.now()) => store.set(`wasetupask:${n}`, JSON.stringify({ at, kind: "keys", scope: "keys", providers: null }));
const seedRetry = (n, at = Date.now()) => { store.set(`waretrypend:${n}`, JSON.stringify({ ids: ["groq"], at })); store.set(`wasetupask:${n}`, JSON.stringify({ at, retry: true })); };
const seedChain = (n, at = Date.now()) => { store.set(`setupchain:${n}`, JSON.stringify({ providers: ["groq", "gemini"], done: [], failed: [], current: "sj" + n.slice(-4), email: "e@x.com", at, via: "wa" })); store.set(`setupjob:sj${n.slice(-4)}`, JSON.stringify({ state: "running", provider: "groq", user: n, at: Date.now(), upd: Date.now(), startedAt: Date.now() })); };
const seedCrt = (n, at = Date.now()) => store.set(`crtpend:${n}`, JSON.stringify({ brief: "loneliness topic video", at }));
const askOf = n => rec(`wasetupask:${n}`), retryOf = n => rec(`waretrypend:${n}`), chainOf = n => rec(`setupchain:${n}`), crtOf = n => rec(`crtpend:${n}`);
const granted = n => !!chainOf(n) || !!store.get(`wasetupmail:${n}`) || !!store.get(`setupconsent:${n}`) || !!store.get(`setupdone:${n}`);
function resetWa(n) { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","setupalways","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent"]) store.delete(`${k}:${n}`); store.delete(`setupjob:sj${n.slice(-4)}`); }
let waIdx = 0;
async function waCase(seed, text) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); if (seed) seed(n); const ms = await waSend(n, text); return { n, txt: waTexts(ms) }; }

// --- A. WA ask armed: other-kind orders/controls, ask kept, no grant ---
for (const w of ["status enti", "continue cheyu", "malli cheyu", "retry cheyu", "plugin install cheyu", "youtube connect cheyu", "supabase kavali", "telugu voice sample cheyu", "upload cheyu"]) {
  const { n, txt } = await waCase(seedAsk, w);
  ck(`WA ask other "${w}" -> ask kept, no grant`, !!askOf(n) && !granted(n), txt);
}
{ const { n, txt } = await waCase(seedAsk, "oka food app kavali");
  ck("WA ask app order -> intake, ask kept, no grant", !!rec(`appintake:${n}`) && !!askOf(n) && !granted(n), txt); }
for (const w of ["video cheyyaku", "app vaddu", "upload vaddu", "plugin cheyyaku", "voice vaddu", "server vaddu", "retry vaddu", "app allow vaddu", "video allow vaddu"]) {
  const { n, txt } = await waCase(seedAsk, w);
  ck(`WA ask negated other "${w}" -> ask kept, no grant`, !!askOf(n) && !granted(n), txt);
}
// --- B. WA ask armed: own negated answer disarms, nothing starts ---
for (const w of ["setup vaddu", "setup cheyyaku", "keys vaddu", "keys cheyyaku", "allow vaddu", "sare vaddu", "allow ivvanu"]) {
  const { n, txt } = await waCase(seedAsk, w);
  ck(`WA ask decline "${w}" -> disarmed, no grant`, !askOf(n) && !granted(n), txt);
}
// --- C. WA ask armed: stop kinds ---
for (const w of ["setup aapu", "keys aapu", "anni aapu", "aapu"]) {
  const { n, txt } = await waCase(seedAsk, w);
  ck(`WA ask stop "${w}" -> disarmed, no grant`, !askOf(n) && !granted(n), txt);
}
for (const w of ["video aapu", "app aapu", "upload aapu", "aapaku"]) {
  const { n, txt } = await waCase(seedAsk, w);
  ck(`WA ask stop-other "${w}" -> ask kept, no grant`, !!askOf(n) && !granted(n), txt);
}
// --- D. WA bare confirm/decline belongs to the NEWEST ask ---
{ const { n, txt } = await waCase(x => { seedAsk(x, Date.now() - 60000); seedCrt(x); }, "sare");
  ck("WA bare sare, crt newer -> no grant, crt+ask kept", !granted(n) && !!crtOf(n) && !!askOf(n), txt); }
{ const { n, txt } = await waCase(x => { seedAsk(x, Date.now() - 60000); seedCrt(x); }, "vaddu");
  ck("WA bare vaddu, crt newer -> crt closed, ask kept", !crtOf(n) && !!askOf(n) && !granted(n), txt); }
{ const { n, txt } = await waCase(x => { seedCrt(x, Date.now() - 60000); seedAsk(x); }, "sare");
  ck("WA bare sare, ask newer -> grant, crt kept", granted(n) && !!crtOf(n), txt); }
{ const { n, txt } = await waCase(x => { seedCrt(x, Date.now() - 60000); seedAsk(x); }, "vaddu");
  ck("WA bare vaddu, ask newer -> ask disarmed, crt kept", !askOf(n) && !!crtOf(n) && !granted(n), txt); }
{ const { n, txt } = await waCase(x => { seedAsk(x, Date.now() - 60000); store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now()))); }, "sare");
  ck("WA bare sare, uppend newer -> no setup grant, ask kept", !granted(n) && !!askOf(n), txt); }
{ const { n, txt } = await waCase(x => { seedAsk(x, Date.now() - 60000); store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now()))); }, "vaddu");
  ck("WA bare vaddu, uppend newer -> uppend declined, ask kept", !store.get(`uppend:${n}`) && !!askOf(n) && !granted(n), txt); }
{ const { n, txt } = await waCase(x => { store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now() - 60000))); seedAsk(x); }, "vaddu");
  ck("WA bare vaddu, ask newer than uppend -> ask disarmed, uppend kept", !askOf(n) && !!store.get(`uppend:${n}`), txt); }
{ const { n, txt } = await waCase(x => { seedRetry(x, Date.now() - 60000); seedCrt(x); }, "sare");
  ck("WA bare sare, crt newer than retry -> no retry start, both kept", !chainOf(n) && !!crtOf(n) && !!retryOf(n), txt); }
{ const { n, txt } = await waCase(x => { seedCrt(x, Date.now() - 60000); seedRetry(x); }, "sare");
  const cons = rec(`setupconsent:${n}`);
  ck("WA bare sare, retry newer -> retry starts, crt kept", (!!chainOf(n) || !!(cons && (cons.providers || []).includes("groq"))) && !!crtOf(n), txt); }
// --- E. WA retry pend: own decline disarms, other kinds preserve ---
for (const w of ["retry vaddu", "retry cheyyaku", "setup vaddu", "vaddu", "setup aapu", "anni aapu"]) {
  const { n, txt } = await waCase(seedRetry, w);
  ck(`WA retry decline/stop "${w}" -> both disarmed, no start`, !retryOf(n) && !askOf(n) && !chainOf(n), txt);
}
for (const w of ["status enti", "video aapu", "plugin install cheyu", "app vaddu"]) {
  const { n, txt } = await waCase(seedRetry, w);
  ck(`WA retry other "${w}" -> retry kept, no start`, !!retryOf(n) && !chainOf(n), txt);
}
// --- F. WA chain live: wrong-kind preserves, own decline/stop stops ---
for (const w of ["sare", "vaddu", "video aapu", "app aapu", "status enti", "plugin install cheyu", "aapaku"]) {
  const { n, txt } = await waCase(seedChain, w);
  ck(`WA chain other "${w}" -> chain kept`, !!chainOf(n), txt);
}
{ const { n, txt } = await waCase(seedChain, "oka food app kavali");
  ck("WA chain app order -> intake, chain kept", !!rec(`appintake:${n}`) && !!chainOf(n), txt); }
for (const w of ["setup vaddu", "setup cheyyaku", "keys vaddu", "keys cheyyaku", "setup aapu", "anni aapu", "aapu"]) {
  const { n, txt } = await waCase(seedChain, w);
  ck(`WA chain decline/stop "${w}" -> chain stopped`, !chainOf(n), txt);
}
// duplicate confirm: sare, sare -> one chain, second is status/ack
{ const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); seedAsk(n);
  await waSend(n, "sare"); const c1 = rec(`setupconsent:${n}`);
  const ms = await waSend(n, "sare"); const c2 = rec(`setupconsent:${n}`);
  ck("WA duplicate sare -> single grant, no restart", !!c1 && !!c2 && c1.at === c2.at, waTexts(ms)); }
// stale ask: sare after expiry grants nothing
{ const { n, txt } = await waCase(x => seedAsk(x, Date.now() - 31 * 60000), "sare");
  ck("WA stale ask sare -> no grant", !granted(n), txt); }
// labelled affirmation: wrong kind no grant, own kind grants
for (const w of ["app allow cheyu", "video allow cheyu", "supabase allow cheyu", "server allow cheyu"]) {
  const { n, txt } = await waCase(seedAsk, w);
  ck(`WA ask labelled allow other "${w}" -> no grant, ask kept`, !granted(n) && !!askOf(n), txt);
}
for (const w of ["keys allow cheyu", "setup allow cheyu"]) {
  const { n, txt } = await waCase(seedAsk, w);
  ck(`WA ask labelled allow own "${w}" -> grant`, granted(n), txt);
}
// --- I. WA mail pend (email ask after grant) ---
const seedMail = n => store.set(`wasetupmail:${n}`, JSON.stringify({ at: Date.now(), kind: "keys", scope: "keys", providers: null }));
{ const { n, txt } = await waCase(seedMail, "sare");
  ck("WA mail bare sare -> no chain, mail ask kept", !chainOf(n) && !!store.get(`wasetupmail:${n}`), txt); }
for (const w of ["vaddu", "setup vaddu", "setup aapu", "anni aapu"]) {
  const { n, txt } = await waCase(seedMail, w);
  ck(`WA mail decline/stop "${w}" -> mail ask disarmed, no chain`, !store.get(`wasetupmail:${n}`) && !chainOf(n), txt);
}
{ const { n, txt } = await waCase(seedMail, "plugin install cheyu");
  ck("WA mail other order -> mail ask kept, no chain", !!store.get(`wasetupmail:${n}`) && !chainOf(n), txt); }
{ const { n, txt } = await waCase(seedMail, "ajju.test@example.com");
  ck("WA mail email answer -> setup starts", granted(n), txt); }
// --- H. app chat chatsetupask parity ---
const seedChatAsk = (n, at = Date.now()) => store.set(`chatsetupask:${n}`, JSON.stringify({ at, kind: "keys", scope: "keys", providers: null }));
for (const w of ["setup vaddu", "setup cheyyaku", "keys vaddu", "keys cheyyaku", "setup aapu", "anni aapu", "aapu", "allow vaddu"]) {
  const u = freshUser(); seedChatAsk(u.num);
  const r = await chat(u, w);
  ck(`app ask decline/stop "${w}" -> disarmed, no chain`, !store.get(`chatsetupask:${u.num}`) && !chainOf(u.num), r.json);
}
for (const w of ["video aapu", "app aapu", "app allow vaddu", "server vaddu", "status enti", "plugin install cheyu", "aapaku"]) {
  const u = freshUser(); seedChatAsk(u.num);
  const r = await chat(u, w);
  ck(`app ask other "${w}" -> ask kept, no chain`, !!store.get(`chatsetupask:${u.num}`) && !chainOf(u.num), r.json);
}
{ const u = freshUser(); seedChatAsk(u.num, Date.now() - 60000);
  store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now())));
  const r = await chat(u, "sare");
  ck("app bare sare, uppend newer -> no keys grant, ask kept", !chainOf(u.num) && !!store.get(`chatsetupask:${u.num}`), r.json); }
{ const u = freshUser(); store.set(`uppend:${u.num}`, JSON.stringify(PEND(Date.now() - 60000))); seedChatAsk(u.num);
  const r = await chat(u, "vaddu");
  ck("app bare vaddu, ask newer than uppend -> ask disarmed, uppend kept", !store.get(`chatsetupask:${u.num}`) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); seedChatAsk(u.num, Date.now() - 60000); seedCrt(u.num);
  const r = await chat(u, "sare");
  ck("app bare sare, crt newer -> no grant, both kept", !chainOf(u.num) && !!store.get(`chatsetupask:${u.num}`) && !!crtOf(u.num), r.json); }
{ const u = freshUser(); seedChain(u.num);
  const r = await chat(u, "setup vaddu");
  ck("app chain 'setup vaddu' -> chain stopped", !chainOf(u.num), r.json); }
{ const u = freshUser(); seedChain(u.num); const at0 = chainOf(u.num).at;
  const r = await chat(u, "sare");
  ck("app chain bare sare -> status, chain kept same", !!chainOf(u.num) && chainOf(u.num).at === at0, r.json); }
{ const u = freshUser(); seedChatAsk(u.num, Date.now() - 31 * 60000);
  const r = await chat(u, "sare");
  ck("app stale ask sare -> no grant", !chainOf(u.num), r.json); }
console.log(`\nsetupaskwrongkind: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
