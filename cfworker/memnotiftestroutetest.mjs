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

// Memory/notes/notification/theme test-order probe (main tests
// dec19): typed test orders must not drop to brain / agent task,
// cancel other work, forget memory, edit notes, create/allow/
// dismiss a notification or change theme. Run probes existing
// records: umem facts/notes + hmem summaries (memory), umem
// notes (notes), notif:<n>:* bell items (notification),
// prefs theme (theme; app-local absence = honest, never fake
// pass). Corrupt/unusable = fail. Neighbours keep routes.
// WA+app parity. Run: node cfworker/memnotiftestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const seedMem = n => store.set(`umem:${n}`, JSON.stringify({ name: "Test", lang: "Telugu", notes: ["gurthu note", "rendava note"] }));
const seedNotif = n => store.set(`notif:${n}:abc123`, JSON.stringify({ id: "abc123", kind: "servers", status: "pending", createdAt: Date.now(), expiresAt: Date.now() + 86400000, extra: 3 }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","hmem","umem","nextpref","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool","tokp","rrem","plan","tier","refcount","refearned","prefs"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`memnotiftest:${n}:`) || k.startsWith(`phonetask:${n}:`) || k.startsWith(`notif:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record: honest, nothing created/changed ---
for (const [w, re] of [["memory test cheyu", /test cheyadaniki memory record ledu/i], ["notes test cheyu", /test cheyadaniki notes record ledu/i], ["notification test cheyu", /test cheyadaniki notification record ledu/i], ["theme test cheyu", /test cheyadaniki theme record ledu/i]]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing created`, re.test(reply) && reply.trim() !== "Sare." && !/Agent task/.test(reply) && !store.get(`busy:${u.num}`) && !store.get(`umem:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
}
for (const w of ["memory test vaddu", "notes test cheyyaku", "notification test aapu", "theme test vaddu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work preserved; pending honest ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "memory test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "memory test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "notes test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "notes test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "notification test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "notification test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "theme test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "theme test aapu" -> test stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() }));
  const r = await chat(u, "memory test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`setup ask live, no memory "memory test cheyu" -> pending honest`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
// --- C. real records: REAL probe, nothing changed/sent ---
{ const u = freshUser(); seedMem(u.num); const before = store.get(`umem:${u.num}`);
  const r = await chat(u, "memory test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`umem record -> memory test pass count, untouched`, /memory test pass/i.test(reply) && /4 entries/.test(reply) && store.get(`umem:${u.num}`) === before, r.json);
  const r2 = await chat(u, "memory test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "memory test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); store.set(`umem:${u.num}`, "corrupt{{{");
  const r = await chat(u, "memory test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`corrupt umem -> memory test fail, no fake pass`, /memory test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedMem(u.num); store.set(`hmem:${u.num}`, JSON.stringify(["patha summary", 42]));
  const r = await chat(u, "memory test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`unusable hmem entry -> memory test fail, no fake pass`, /memory test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedMem(u.num); const before = store.get(`umem:${u.num}`);
  const r = await chat(u, "notes test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`notes record -> notes test pass count, untouched`, /notes test pass/i.test(reply) && /2 notes/.test(reply) && store.get(`umem:${u.num}`) === before, r.json);
  const r2 = await chat(u, "notes test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "notes test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); store.set(`umem:${u.num}`, JSON.stringify({ notes: ["ok note", ""] }));
  const r = await chat(u, "notes test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`empty note entry -> notes test fail, no fake pass`, /notes test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`umem:${u.num}`, JSON.stringify({ name: "Test" }));
  const r = await chat(u, "notes test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`memory but no notes -> notes honest no-record`, /test cheyadaniki notes record ledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedNotif(u.num); const before = store.get(`notif:${u.num}:abc123`);
  const r = await chat(u, "notification test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`notif record -> notification test pass, item untouched, none created`, /notification test pass/i.test(reply) && store.get(`notif:${u.num}:abc123`) === before && [...store.keys()].filter(k => k.startsWith(`notif:${u.num}:`)).length === 1, r.json); }
{ const u = freshUser(); store.set(`notif:${u.num}:abc123`, JSON.stringify({ id: "vere-id", kind: "servers", status: "pending", createdAt: Date.now(), expiresAt: Date.now() + 86400000 }));
  const r = await chat(u, "notification test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`notif id mismatch -> notification test fail, no fake pass`, /notification test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`prefs:${u.num}`, JSON.stringify({ theme: "dark" })); const before = store.get(`prefs:${u.num}`);
  const r = await chat(u, "theme test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`prefs theme record -> theme test pass named, untouched`, /theme test pass/i.test(reply) && /dark/.test(reply) && store.get(`prefs:${u.num}`) === before, r.json); }
{ const u = freshUser(); store.set(`prefs:${u.num}`, JSON.stringify({ theme: "neon-xyz" }));
  const r = await chat(u, "theme test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`unknown theme record -> theme test fail, no fake pass`, /theme test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "theme test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "theme test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["memory", "notes", "notification", "theme"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test pass|test cheyadaniki ${kind}`).test(reply) && !store.get(`memnotiftest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); seedMem(u.num); const r = await chat(u, "memory chupinchu"); const reply = (r.json && r.json.reply) || "";
  ck(`"memory chupinchu" -> show route, not test run`, !/memory test pass|test cheyadaniki memory/i.test(reply) && !store.get(`memnotiftest:${u.num}:memory`), r.json); }
{ const u = freshUser(); const r = await chat(u, "theme dark ki marchu"); const reply = (r.json && r.json.reply) || "";
  ck(`"theme dark ki marchu" -> change route, not test run`, !/theme test pass|test cheyadaniki theme/i.test(reply) && !store.get(`memnotiftest:${u.num}:theme`), r.json); }
{ const u = freshUser(); const r = await chat(u, "notification pampu"); const reply = (r.json && r.json.reply) || "";
  ck(`"notification pampu" -> send route, not test run`, !/notification test pass|test cheyadaniki notification/i.test(reply) && !store.get(`memnotiftest:${u.num}:notification`), r.json); }
{ const u = freshUser(); const r = await chat(u, "history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"history test cheyu" -> still histprof handler`, /test cheyadaniki history record ledu/i.test(reply) && !store.get(`memnotiftest:${u.num}:memory`), r.json); }
{ const u = freshUser(); const r = await chat(u, "reminder test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"reminder test cheyu" -> still remplan handler`, /test cheyadaniki reminder record ledu/i.test(reply), r.json); }
// --- E. WA parity ---
{ const { txt } = await waCase("memory test cheyu"); ck(`WA no-memory test -> honest`, /test cheyadaniki memory record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("memory test cheyu", n2 => seedMem(n2)); ck(`WA umem record -> memory test pass`, /memory test pass/i.test(txt), txt); }
{ const { txt } = await waCase("notes test cheyu", n2 => seedMem(n2)); ck(`WA notes record -> notes test pass`, /notes test pass/i.test(txt), txt); }
{ const { txt } = await waCase("notification test cheyu", n2 => seedNotif(n2)); ck(`WA notif record -> notification test pass`, /notification test pass/i.test(txt), txt); }
{ const { txt } = await waCase("theme test cheyu"); ck(`WA no theme record -> honest app-local`, /test cheyadaniki theme record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("theme test cheyu", n2 => store.set(`prefs:${n2}`, JSON.stringify({ theme: "light" }))); ck(`WA prefs theme -> theme test pass`, /theme test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("memory test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend memory test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("notes test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask notes test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
