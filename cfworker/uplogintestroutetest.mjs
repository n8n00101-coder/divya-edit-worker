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
let dispatches = [], outbox = [], fetched = [];
let groqOk = true, sbOk = true;
globalThis.fetch = async (url, opts) => {
  const u = String(url); fetched.push(u);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.groq.com")) return groqOk ? Response.json({ data: [{ id: "m1" }] }) : new Response("bad key", { status: 401 });
  if (u.includes(".workers.dev/api/health-state")) return u.includes("down") ? Response.json({ ok: false, state: false }, { status: 503 }) : Response.json({ ok: true, state: true });
  if (u.includes(".supabase.co/")) return sbOk ? Response.json({ status: "ok" }) : new Response("down", { status: 503 });
  if (u.includes("api.github.com")) { dispatches.push(u); return new Response(null, { status: 204 }); }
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
  const num = "91970000" + String(2000 + seqUser);
  const uid = "us" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "fedcba").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `med${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const OWNERS = ["910000000011", "910000000012", "910000000013", "910000000014"];
OWNERS.forEach((num, i) => {
  const uid = "uswa" + i;
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "WA", email: `medwa${i}@example.com`, phone: num, pwv: 1, created: 1 }));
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

// upload/post/login test-order handler probe (main tests dec19):
// app/server/keys/supabase/video/plugin/voice/youtube/instagram/
// mini/account test got real handlers; same family "upload/post/
// login test cheyu" must not drop to brain, start a production
// upload/post or a login/account-creation flow, and "… test
// vaddu/aapu" must decline the TEST only — never cancel an upload
// confirm, mini pending, setup ask or running video. Run order
// really probes existing records only: last hist yt/ig posted
// record + youtube channel / instagram account record usable,
// own sess/acct (app) or ph->acct (WA) record usable. Nothing
// on record / still pending = honest, never fake pass.
// "upload test feature kavali" is not a test run. WA + app parity.
// Run: node cfworker/uplogintestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedYt = (n, a) => store.set(`gaccts:${n}`, JSON.stringify({ list: [{ id: "a1", email: "yt@example.com", ytChannel: "Mana Channel", ytChannelId: "UC123", ytNoChannel: false, gmail: true, yt: true, state: "ok", at: Date.now(), ...a }], def: "a1" }));
const seedIg = (n, a) => store.set(`tok:${n}:instagram`, JSON.stringify({ access_token: "igtok", igAccounts: [{ id: "ig1", username: "mana.page" }], who: "@mana.page", at: Date.now(), ...a }));
const seedHist = (n, e) => { store.set(`histcount:${n}`, "1"); store.set(`hist:${n}:1`, JSON.stringify({ n: 1, job: "job1", title: "Mana video", kind: "short", at: Date.now(), state: "done", name: "video", has_result: true, yt: null, ig: null, ...e })); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue","apptest","gaccts","histcount"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`accttest:${n}:`) || k.startsWith(`uplogintest:${n}:`) || k.startsWith(`phonetask:${n}:`) || k.startsWith(`tok:${n}:`) || k.startsWith(`hist:${n}:`) || k.startsWith(`medtest:${n}:`) || k.startsWith(`svctest:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record: honest, nothing started, no brain ---
for (const [w, re] of [["upload test cheyu", /test cheyadaniki upload record ledu/i], ["youtube upload test cheyu", /test cheyadaniki upload record ledu/i], ["post test cheyu", /test cheyadaniki post record ledu/i], ["instagram post test cheyu", /test cheyadaniki post record ledu/i]]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing started`, re.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && !store.get(`uppend:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
}
{ // login: app user IS logged in (sess+acct seeded) -> real probe pass, no login flow started
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, "login test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "login test cheyu" -> login test pass, no flow started`, /login test pass/i.test(reply) && !store.get(`otp:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
  const r2 = await chat(u, "login test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "login test status" -> last result`, /pass/i.test(reply2), r2.json); }
for (const w of ["upload test vaddu", "post test cheyyaku", "login test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work: run+decline+stop preserve it ---
{ const u = freshUser(); seedYt(u.num); seedUppend(u.num);
  const r = await chat(u, "upload test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "upload test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "upload test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "upload test cheyu" -> pending honest, confirm kept, no pass`, /pending|ready avvaledu/i.test(reply) && !!store.get(`uppend:${u.num}`) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "post test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "post test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "login test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "login test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1"); seedIg(u.num);
  const r = await chat(u, "post test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "post test aapu" -> decline/stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
// --- C. real records: REAL probe, no upload/post/login flow ---
{ const u = freshUser(); seedYt(u.num); seedHist(u.num, { yt: { videoId: "vid123", url: "https://youtu.be/vid123", at: Date.now() } }); const d0 = dispatches.length;
  const r = await chat(u, "upload test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`yt upload record+channel -> upload test pass named, no dispatch`, /upload test pass/i.test(reply) && /Mana Channel|Mana video/.test(reply) && dispatches.length === d0 && !store.get(`uppend:${u.num}`), r.json);
  const r2 = await chat(u, "upload test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "upload test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedYt(u.num, { state: "expired" }); seedHist(u.num, { yt: { videoId: "vid123", url: "https://youtu.be/vid123", at: Date.now() } });
  const r = await chat(u, "youtube upload test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload record but channel expired -> upload test fail, no fake pass`, /upload test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedYt(u.num);
  const r = await chat(u, "upload test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`channel ready, no upload record -> honest no-record, no pass`, /test cheyadaniki upload record ledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedIg(u.num); seedHist(u.num, { ig: { mediaId: "med123", url: "https://instagram.com/p/med123", at: Date.now() } });
  const r = await chat(u, "instagram post test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`ig post record+account -> post test pass named`, /post test pass/i.test(reply) && /mana\.page|Mana video/.test(reply) && !store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); seedIg(u.num, { igAccounts: [], noChannel: true, who: "(link ledu)" }); seedHist(u.num, { ig: { mediaId: "med123", at: Date.now() } });
  const r = await chat(u, "post test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`post record but ig not linked -> post test fail, no fake pass`, /post test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedIg(u.num);
  const r = await chat(u, "post test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`ig ready, no post record -> honest no-record, no pass`, /test cheyadaniki post record ledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "post test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "post test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const [w, kind] of [["upload test feature kavali", "upload"], ["post test feature kavali", "post"], ["login test feature kavali", "login"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`"${w}" -> not a test run`, !new RegExp(`${kind} test pass|test cheyadaniki ${kind}`).test(reply) && !store.get(`uplogintest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); const r = await chat(u, "youtube lo upload cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"youtube lo upload cheyu" -> upload route, not test run`, !/upload test pass|test cheyadaniki upload/i.test(reply) && !store.get(`uplogintest:${u.num}:upload`), r.json); }
{ const u = freshUser(); const r = await chat(u, "instagram lo post cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"instagram lo post cheyu" -> post route, not test run`, !/post test pass|test cheyadaniki post/i.test(reply) && !store.get(`uplogintest:${u.num}:post`), r.json); }
{ const u = freshUser(); seedYt(u.num); const r = await chat(u, "youtube test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"youtube test cheyu" -> still acct-test handler`, /youtube test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedIg(u.num); const r = await chat(u, "instagram test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"instagram test cheyu" -> still acct-test handler`, /instagram test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "video test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"video test cheyu" -> still med-test handler`, /test cheyadaniki video ledu/i.test(reply), r.json); }
// --- E. WA parity ---
{ const { txt } = await waCase("upload test cheyu"); ck(`WA no-upload test -> honest`, /test cheyadaniki upload record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("post test cheyu", n2 => { seedIg(n2); seedHist(n2, { ig: { mediaId: "med9", at: Date.now() } }); }); ck(`WA ig post record -> post test pass`, /post test pass/i.test(txt), txt); }
{ const { txt } = await waCase("login test cheyu"); ck(`WA linked acct -> login test pass, no otp flow`, /login test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("upload test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("login test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask login test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }
{ // WA login fail: phone points at a uid whose acct record is gone
  const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n);
  const uid = store.get(`ph:${n}`); const saved = store.get(`acct:${uid}`);
  store.delete(`acct:${uid}`);
  const ms = await waSend(n, "login test cheyu"); const txt = waTexts(ms);
  ck(`WA acct record gone -> login test fail, no fake pass`, /login test fail/i.test(txt) && !/test pass/i.test(txt), txt);
  if (saved) store.set(`acct:${uid}`, saved);
}

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
