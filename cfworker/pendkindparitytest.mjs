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

// chatpending fullstack/server/supabase/app wrong-kind parity (main
// tests dec19): while a pending work record of one kind waits, a
// wrong-kind order/negation/stop must preserve it untouched; an
// own-kind decline/stop (and bare/anni stop) must CLOSE it cleanly
// (no zombie pending that repeat/status keep calling running); a
// stage stop inside a fullstack plan closes only that stage; bare
// sare/vaddu belongs to the newest ask and alone never cancels or
// duplicates pending work; status/repeat/resume report the pending
// kind honestly. WA + app parity. Full worker, in-memory KV,
// stubbed network: no credentials, no production upload.
// Run: node cfworker/pendkindparitytest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
const PEND = at => ({ num: 1, job: "j1", mediaId: "", size: 0, targets: ["yt"], copy: { yt_title: "T", yt_description: "D", yt_tags: ["a"], ig_caption: "C", ig_hashtags: ["#x"] }, privacy: "unlisted", containerOnly: false, ytAcct: "a1", ytLabel: "Chan", ytEmail: "e@x.com", at });
const KINDS = ["fullstack", "server", "supabase", "app"];
const LABEL = { fullstack: "fullstack", server: "server", supabase: "supabase", app: "app" };
const CROSS = { fullstack: "video", server: "supabase", supabase: "server", app: "server" };
function seedPend(n, kind, at = Date.now()) {
  const id = "pend" + kind + n.slice(-4);
  const base = { id, user: n, kind, state: "pending", request: kind + " order shop", lang: "te", at, upd: at };
  if (kind === "fullstack") base.stages = ["server", "keys", "supabase", "frontend"].map(s => ({ id: s, status: "pending" }));
  if (kind === "supabase") base.blocker = "no_supabase_token";
  if (kind === "server") base.blocker = "no_saved_account_details";
  store.set(`chatjob:${id}`, JSON.stringify(base));
  store.set(`chatpending:${n}:${kind}`, id);
  return id;
}
const kept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running", "blocked"].includes(p.state || "pending"); };
const closed = (n, kind) => { const p = pendingOf(n, kind); return !p || ["cancelled", "declined", "stopped", "done"].includes(p.state); };
async function appCase(kind, text, seed) { const u = freshUser(); const id = seedPend(u.num, kind); if (seed) seed(u.num); const r = await chat(u, text); return { u, n: u.num, id, r, reply: (r.json && r.json.reply) || "" }; }
function resetWa(n) { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue"]) store.delete(`${k}:${n}`); for (const k of [...KINDS, "wholetask"]) store.delete(`chatpending:${n}:${k}`); }
let waIdx = 0;
async function waCase(kind, text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const id = seedPend(n, kind); if (seed) seed(n); const ms = await waSend(n, text); return { n, id, txt: waTexts(ms) }; }

for (const kind of KINDS) {
  const L = LABEL[kind], X = CROSS[kind];
  // --- A. app: wrong-kind negation/stop/order preserves pend ---
  const others = ["video vaddu", "upload aapu", "voice vaddu", "aapaku", "video allow cheyu", "youtube connect cheyu", `${X} aapu`, `${X} vaddu`];
  if (kind !== "app" && kind !== "fullstack") others.push("plugin aapu");
  if (kind !== "fullstack") others.push("keys vaddu", "keys aapu");
  if (kind === "server" || kind === "supabase") others.push("plugin install cheyu", "loneliness gurinchi video cheyu");
  for (const w of others) {
    const { n, id, r } = await appCase(kind, w);
    ck(`app ${kind} other "${w}" -> pend kept`, kept(n, kind, id), r.json);
  }
  // --- B. app: own stop / bare / anni closes cleanly ---
  for (const w of [`${L} aapu`, "aapu", "anni aapu", "motham aapu"]) {
    const { n, r, reply } = await appCase(kind, w);
    ck(`app ${kind} stop "${w}" -> pend closed, honest reply`, closed(n, kind) && !/em run avvatledhu|run avvatledhu — vere/.test(reply), r.json);
  }
  // --- C. app: own decline closes cleanly ---
  for (const w of [`${L} vaddu`, `${L} cheyyaku`]) {
    const { n, r } = await appCase(kind, w);
    ck(`app ${kind} decline "${w}" -> pend closed`, closed(n, kind), r.json);
  }
  // --- D. app: bare answers alone / newest ask ---
  for (const w of ["sare", "vaddu"]) {
    const { n, id, r } = await appCase(kind, w);
    ck(`app ${kind} bare "${w}" alone -> pend kept same id`, kept(n, kind, id), r.json);
  }
  { const { n, id, r } = await appCase(kind, "vaddu", x => store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now() + 1000))));
    ck(`app ${kind} bare vaddu, uppend newer -> uppend declined, pend kept`, !store.get(`uppend:${n}`) && kept(n, kind, id), r.json); }
  { const { n, id, r } = await appCase(kind, "sare", x => store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now() + 1000))));
    ck(`app ${kind} bare sare, uppend newer -> pend kept same id`, kept(n, kind, id), r.json); }
  // --- E. app: status / repeat / resume honest, no duplicate ---
  { const { n, id, r, reply } = await appCase(kind, "status enti");
    ck(`app ${kind} generic status -> names pending kind, kept`, kept(n, kind, id) && new RegExp(kind + "|pending", "i").test(reply) && !/em job run avvatledhu/.test(reply), r.json); }
  { const { n, id, r, reply } = await appCase(kind, `${L} status enti`);
    ck(`app ${kind} kind status -> pending/stage named, kept`, kept(n, kind, id) && /pending|stage/i.test(reply), r.json); }
  { const { n, id, r, reply } = await appCase(kind, "malli cheyu");
    ck(`app ${kind} repeat -> already-running names kind, same id`, kept(n, kind, id) && /already|nadusthundhi/i.test(reply) && reply.toLowerCase().includes(kind), r.json); }
  { const { n, id, r, reply } = await appCase(kind, "continue cheyu");
    ck(`app ${kind} resume -> pend kept, reply names pending kind`, kept(n, kind, id) && new RegExp(kind + "|pending", "i").test(reply), r.json); }
  // --- F. app: no zombie after own stop ---
  { const u = freshUser(); seedPend(u.num, kind);
    await chat(u, `${L} aapu`);
    const r = await chat(u, "malli cheyu");
    ck(`app ${kind} stop then repeat -> not already-running ${kind}`, closed(u.num, kind) && !new RegExp("already[^.]*" + kind, "i").test((r.json && r.json.reply) || ""), r.json);
    const r2 = await chat(u, `${L} status enti`);
    ck(`app ${kind} stop then kind status -> not pending`, !/pending lo undhi|plan stages/i.test((r2.json && r2.json.reply) || ""), r2.json); }
  // --- G. WA parity subset ---
  { const { n, txt } = await waCase(kind, `${L} aapu`);
    ck(`WA ${kind} own stop -> pend closed`, closed(n, kind), txt); }
  { const { n, id, txt } = await waCase(kind, "video aapu");
    ck(`WA ${kind} other video aapu -> pend kept`, kept(n, kind, id), txt); }
  { const { n, txt } = await waCase(kind, `${L} vaddu`);
    ck(`WA ${kind} own decline -> pend closed`, closed(n, kind), txt); }
  { const { n, id, txt } = await waCase(kind, "vaddu");
    ck(`WA ${kind} bare vaddu alone -> pend kept`, kept(n, kind, id), txt); }
  { const { n, txt } = await waCase(kind, "anni aapu");
    ck(`WA ${kind} anni aapu -> pend closed`, closed(n, kind), txt); }
  { const { n, id, txt } = await waCase(kind, "malli cheyu");
    ck(`WA ${kind} repeat -> already-running names kind, kept`, kept(n, kind, id) && /already|nadusthundhi/i.test(txt) && txt.toLowerCase().includes(kind), txt); }
  { const { n, id, txt } = await waCase(kind, "status enti");
    ck(`WA ${kind} generic status -> names pending kind, kept`, kept(n, kind, id) && new RegExp(kind + "|pending", "i").test(txt) && !/em job run avvatledhu/.test(txt), txt); }
  { const { n, id, txt } = await waCase(kind, "vaddu", x => store.set(`uppend:${x}`, JSON.stringify(PEND(Date.now() + 1000))));
    ck(`WA ${kind} bare vaddu, uppend newer -> uppend declined, pend kept`, !store.get(`uppend:${n}`) && kept(n, kind, id), txt); }
}
// --- H. multi-pend scoping ---
{ const u = freshUser(); const a = seedPend(u.num, "server"); const b = seedPend(u.num, "app");
  const r = await chat(u, "server aapu");
  ck("app server+app, server aapu -> server closed, app kept", closed(u.num, "server") && kept(u.num, "app", b), r.json); }
{ const u = freshUser(); const a = seedPend(u.num, "app"); const b = seedPend(u.num, "supabase");
  const r = await chat(u, "supabase vaddu");
  ck("app app+supabase, supabase vaddu -> supabase closed, app kept", closed(u.num, "supabase") && kept(u.num, "app", a), r.json); }
{ const u = freshUser(); for (const k of KINDS) seedPend(u.num, k);
  const r = await chat(u, "anni aapu");
  ck("app all four, anni aapu -> all closed", KINDS.every(k => closed(u.num, k)), r.json); }
{ const u = freshUser(); const a = seedPend(u.num, "server"); const b = seedPend(u.num, "supabase");
  const r = await chat(u, "keys aapu");
  ck("app server+supabase, keys aapu -> both kept (wrong kind)", kept(u.num, "server", a) && kept(u.num, "supabase", b), r.json); }
// --- I. fullstack stage stop/decline closes only that stage ---
for (const [w, stage] of [["server aapu", "server"], ["supabase vaddu", "supabase"], ["frontend aapu", "frontend"], ["keys vaddu", "keys"]]) {
  const u = freshUser(); const id = seedPend(u.num, "fullstack");
  const r = await chat(u, w);
  const plan = pendingOf(u.num, "fullstack");
  const st = plan && (plan.stages || []).find(x => x.id === stage);
  const othersOk = plan && plan.stages.filter(x => x.id !== stage).every(x => x.status === "pending");
  ck(`app fullstack "${w}" -> plan kept, ${stage} stage closed, others pending`, !!plan && plan.id === id && !!st && !["pending", "running"].includes(st.status) && othersOk, r.json);
}
console.log(`\npendkindparity: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
