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


// Support/report/bug/rate test-order probe (main tests dec19):
// typed test orders must not drop to brain, send anything, file a
// report/bug, rate anything, or cancel other work on decline/stop.
// Run probes: built-in contact mailto route (support — nothing
// sent), report:<n>/bug:<n> records (text entries), rate:<n>
// record (1-5 entries); corrupt/unusable = fail, no record =
// honest, nothing sent/filed/rated. WA+app parity.
// Run: node cfworker/supporttestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","hmem","umem","nextpref","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool","tokp","rrem","plan","tier","refcount","refearned","prefs","feedback","report","bug","rate"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`supporttest:${n}:`) || k.startsWith(`phonetask:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. empty / built-in: honest, nothing created/sent ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "support test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "support test cheyu" -> built-in pass, nothing sent`, /support test pass/i.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0 && outbox.length === o0, r.json); }
for (const w of ["report", "bug", "rate"]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, `${w} test cheyu`); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w} test cheyu" -> honest no-record, nothing filed/rated`, new RegExp(`test cheyadaniki ${w} record ledu`, "i").test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0 && !store.get(`${w}:${u.num}`), r.json);
}
for (const w of ["support test vaddu", "report test cheyyaku", "bug test aapu", "rate test vaddu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work preserved; pending honest ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "support test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "support test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "report test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "report test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "bug test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "bug test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "rate test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "rate test aapu" -> test stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() }));
  const r = await chat(u, "report test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`setup ask live, no report "report test cheyu" -> pending honest`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
// --- C. real records: REAL probe, nothing changed/sent ---
for (const w of ["report", "bug"]) {
  const u = freshUser(); store.set(`${w}:${u.num}`, JSON.stringify([{ text: "slow undhi", at: 1 }, { text: "crash ayyindhi", at: 2 }]));
  const before = store.get(`${w}:${u.num}`);
  const r = await chat(u, `${w} test cheyu`); const reply = (r.json && r.json.reply) || "";
  ck(`${w} record -> ${w} test pass count, untouched`, new RegExp(`${w} test pass`, "i").test(reply) && /2 entries/.test(reply) && store.get(`${w}:${u.num}`) === before, r.json);
  const r2 = await chat(u, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "${w} test status" -> last result`, /pass/i.test(reply2), r2.json);
}
{ const u = freshUser(); store.set(`rate:${u.num}`, JSON.stringify([{ stars: 5, at: 1 }, { stars: 4, at: 2 }]));
  const before = store.get(`rate:${u.num}`);
  const r = await chat(u, "rate test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`rate record -> rate test pass count, untouched`, /rate test pass/i.test(reply) && /2 entries/.test(reply) && store.get(`rate:${u.num}`) === before, r.json);
  const r2 = await chat(u, "rate test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "rate test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); store.set(`report:${u.num}`, "corrupt{{{");
  const r = await chat(u, "report test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`corrupt report -> report test fail, no fake pass`, /report test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`bug:${u.num}`, JSON.stringify([{ text: "ok" }, { text: "" }]));
  const r = await chat(u, "bug test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`unusable bug entry -> bug test fail, no fake pass`, /bug test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`rate:${u.num}`, JSON.stringify([{ stars: 5 }, { stars: 9 }]));
  const r = await chat(u, "rate test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`out-of-range rate entry -> rate test fail, no fake pass`, /rate test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "support test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`built-in support route -> support test pass`, /support test pass/i.test(reply), r.json);
  const r2 = await chat(u, "support test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "support test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); const r = await chat(u, "bug test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "bug test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["support", "report", "bug", "rate"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test pass|test cheyadaniki ${kind}`).test(reply) && !store.get(`supporttest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); const r = await chat(u, "bug report cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"bug report cheyu" -> not test run`, !/bug test pass|report test pass/i.test(reply) && !store.get(`supporttest:${u.num}:bug`), r.json); }
{ const u = freshUser(); const r = await chat(u, "rate cheyu 5 stars"); const reply = (r.json && r.json.reply) || "";
  ck(`"rate cheyu 5 stars" -> not test run`, !/rate test pass/i.test(reply) && !store.get(`supporttest:${u.num}:rate`), r.json); }
{ const u = freshUser(); const r = await chat(u, "feedback test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"feedback test cheyu" -> still legal handler`, /test cheyadaniki feedback record ledu/i.test(reply) && !store.get(`supporttest:${u.num}:support`), r.json); }
{ const u = freshUser(); const r = await chat(u, "help test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"help test cheyu" -> still srchhelp handler`, /help test pass/i.test(reply), r.json); }
// --- E. WA parity ---
{ const { txt } = await waCase("support test cheyu"); ck(`WA support test -> built-in pass`, /support test pass/i.test(txt), txt); }
{ const { txt } = await waCase("report test cheyu"); ck(`WA no report record -> honest`, /test cheyadaniki report record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("bug test cheyu", n2 => store.set(`bug:${n2}`, JSON.stringify([{ text: "crash" }]))); ck(`WA bug record -> bug test pass`, /bug test pass/i.test(txt), txt); }
{ const { txt } = await waCase("rate test cheyu", n2 => store.set(`rate:${n2}`, JSON.stringify([{ stars: 5 }]))); ck(`WA rate record -> rate test pass`, /rate test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("support test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend support test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("rate test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask rate test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
