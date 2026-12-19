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

// history/settings/language/profile test-order probe (main tests
// dec19): typed test orders must not drop to brain / WA history
// list / language-change route, delete history or change settings/
// language/profile, and "… test vaddu/aapu" declines the TEST only.
// Run probes existing records: h:<n> chat entries + hmem:<n>
// (history, corrupt/unusable entry = fail, never deleted), umem:<n>
// durable prefs + nextpref:<n> (settings, corrupt/invalid field =
// fail, never changed), umem lang/replyLang (language, unknown
// value = fail, never changed), ph/walink -> acct:<uid> (profile,
// missing/corrupt acct or phone mismatch = fail, never edited).
// No record / pending = honest, never fake pass. Neighbours keep
// routes. WA+app parity.
// Run: node cfworker/histproftestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const seedHistory = n => store.set(`h:${n}`, JSON.stringify([{ role: "user", content: "mundhu message" }, { role: "assistant", content: "mundhu reply" }]));
const seedSettings = n => store.set(`umem:${n}`, JSON.stringify({ name: "Test", voice: "female", lang: "Telugu", replyLang: "Telugu", notes: ["gurthu note"] }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","hmem","umem","nextpref","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool","tokp","rrem","plan","tier","refcount","refearned"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`histproftest:${n}:`) || k.startsWith(`phonetask:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record: honest, nothing created/changed ---
for (const [w, re] of [["history test cheyu", /test cheyadaniki history record ledu/i], ["settings test cheyu", /test cheyadaniki settings record ledu/i], ["language test cheyu", /test cheyadaniki language record ledu/i]]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing created`, re.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && !store.get(`umem:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
}
{ const u = freshUser(); const before = store.get(`acct:${u.uid}`);
  const r = await chat(u, "profile test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app acct record -> profile test pass named, acct untouched`, /profile test pass/i.test(reply) && /Test/.test(reply) && store.get(`acct:${u.uid}`) === before, r.json);
  const r2 = await chat(u, "profile test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "profile test status" -> last result`, /pass/i.test(reply2), r2.json); }
for (const w of ["history test vaddu", "settings test cheyyaku", "language test aapu", "profile test vaddu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work preserved; pending honest ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "history test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "history test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "settings test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "settings test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "language test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "language test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "profile test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "profile test aapu" -> test stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() }));
  const r = await chat(u, "settings test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`setup ask live, no settings "settings test cheyu" -> pending honest`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
// --- C. real records: REAL probe, nothing changed/deleted ---
{ const u = freshUser(); seedHistory(u.num);
  const r = await chat(u, "history test cheyu"); const reply = (r.json && r.json.reply) || "";
  const hAfter = rec(`h:${u.num}`) || [];
  ck(`h record -> history test pass count, entries kept`, /history test pass/i.test(reply) && /2/.test(reply) && hAfter[0] && hAfter[0].content === "mundhu message" && hAfter[1] && hAfter[1].content === "mundhu reply", r.json);
  const r2 = await chat(u, "history test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "history test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); store.set(`h:${u.num}`, "not-json{{{");
  const r = await chat(u, "history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`corrupt h record -> history test fail, no fake pass`, /history test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`h:${u.num}`, JSON.stringify([{ role: "user" }, { content: "role ledu" }]));
  const r = await chat(u, "history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`unusable h entries -> history test fail, no fake pass`, /history test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedSettings(u.num); const before = store.get(`umem:${u.num}`);
  const r = await chat(u, "settings test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`umem record -> settings test pass, record untouched`, /settings test pass/i.test(reply) && store.get(`umem:${u.num}`) === before, r.json);
  const r2 = await chat(u, "settings test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "settings test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); store.set(`umem:${u.num}`, JSON.stringify({ voice: "robot-xyz", lang: "Telugu" }));
  const r = await chat(u, "settings test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`invalid settings field -> settings test fail, no fake pass`, /settings test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`umem:${u.num}`, "corrupt{{{");
  const r = await chat(u, "settings test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`corrupt umem record -> settings test fail, no fake pass`, /settings test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedSettings(u.num); const before = store.get(`umem:${u.num}`);
  const r = await chat(u, "language test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`umem lang record -> language test pass named, untouched`, /language test pass/i.test(reply) && /Telugu/.test(reply) && store.get(`umem:${u.num}`) === before, r.json); }
{ const u = freshUser(); store.set(`umem:${u.num}`, JSON.stringify({ lang: "Klingon-xyz" }));
  const r = await chat(u, "language test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`unknown language record -> language test fail, no fake pass`, /language test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`umem:${u.num}`, JSON.stringify({ voice: "female" }));
  const r = await chat(u, "language test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`settings but no language record -> language honest no-record`, /test cheyadaniki language record ledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`acct:${u.uid}`, JSON.stringify({ uid: u.uid, name: "", email: "", phone: u.num, pwv: 1, created: 1 }));
  const r = await chat(u, "profile test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`acct no name/email -> profile test fail, no fake pass`, /profile test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "language test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "language test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["history", "settings", "language", "profile"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test pass|test cheyadaniki ${kind}`).test(reply) && !store.get(`histproftest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); seedHistory(u.num); const r = await chat(u, "history chupinchu"); const reply = (r.json && r.json.reply) || "";
  ck(`"history chupinchu" -> show route, not test run`, !/history test pass|test cheyadaniki history/i.test(reply) && !store.get(`histproftest:${u.num}:history`), r.json); }
{ const u = freshUser(); const r = await chat(u, "language telugu ki marchu"); const reply = (r.json && r.json.reply) || "";
  ck(`"language telugu ki marchu" -> change route, not test run`, !/language test pass|test cheyadaniki language/i.test(reply) && !store.get(`histproftest:${u.num}:language`), r.json); }
{ const u = freshUser(); const r = await chat(u, "profile chupinchu"); const reply = (r.json && r.json.reply) || "";
  ck(`"profile chupinchu" -> show route, not test run`, !/profile test pass|test cheyadaniki profile/i.test(reply) && !store.get(`histproftest:${u.num}:profile`), r.json); }
{ const u = freshUser(); const r = await chat(u, "settings open cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"settings open cheyu" -> open route, not test run`, !/settings test pass|test cheyadaniki settings/i.test(reply) && !store.get(`histproftest:${u.num}:settings`), r.json); }
{ const u = freshUser(); const r = await chat(u, "reminder test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"reminder test cheyu" -> still remplan handler`, /test cheyadaniki reminder record ledu/i.test(reply) && !store.get(`histproftest:${u.num}:history`), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"payment test cheyu" -> still paymail handler`, /test cheyadaniki payment record ledu/i.test(reply), r.json); }
// --- E. WA parity ---
{ const { txt } = await waCase("history test cheyu"); ck(`WA no-history test -> honest`, /test cheyadaniki history record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("history test cheyu", n2 => seedHistory(n2)); ck(`WA h record -> history test pass`, /history test pass/i.test(txt), txt); }
{ const { txt } = await waCase("settings test cheyu", n2 => seedSettings(n2)); ck(`WA umem record -> settings test pass`, /settings test pass/i.test(txt), txt); }
{ const { txt } = await waCase("language test cheyu", n2 => seedSettings(n2)); ck(`WA umem lang -> language test pass`, /language test pass/i.test(txt), txt); }
{ const { txt } = await waCase("profile test cheyu"); ck(`WA acct record -> profile test pass`, /profile test pass/i.test(txt), txt); }
{ const { txt } = await waCase("profile test cheyu", n2 => { const uid = store.get(`walink:${n2}`); const a = rec(`acct:${uid}`); a.phone = "919999999999"; store.set(`acct:${uid}`, JSON.stringify(a)); });
  ck(`WA acct phone mismatch -> profile test fail, no fake pass`, /profile test fail/i.test(txt) && !/test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("history test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend history test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("language test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask language test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
