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

// payment/token/balance/gmail/whatsapp test-order handler probe
// (main tests dec19): same family — typed test orders must not
// drop to brain / sensitive gate / balance answer / mini open,
// start a production payment/mail/message, and "… test vaddu/
// aapu" declines the TEST only. Run probes existing records:
// paylast+payorder / gateway config (payment, no order made),
// tokBalance records (token/balance, corrupt pool = fail),
// gaccts gmail record (gmail, expired = fail), walink record
// (whatsapp, acct without link = fail). No record / pending =
// honest, never fake pass. Neighbours keep routes. WA+app parity.
// Run: node cfworker/paymailtestroutetest.mjs
// reminder/calendar/drive/referral/plan/premium test-order probe
// (main tests dec19): typed test orders must not drop to brain /
// WA plan answer / reminder-set route, create a reminder/event/
// upload/redeem/plan-change, and "… test vaddu/aapu" declines the
// TEST only. Run probes existing records: rrem presets (reminder,
// corrupt/unusable preset = fail), gaccts google record (calendar/
// drive, expired = fail, unknown = pending), ref:<code>+counts
// (referral, code pointing elsewhere/corrupt count = fail, never
// registers/redeems), plan:<n>+tokplan (plan, corrupt = fail),
// tier:<n> (premium, free = fail, corrupt = fail, never grants).
// No record / pending = honest, never fake pass. Neighbours keep
// routes. WA+app parity.
// Run: node cfworker/remplantestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const seedGoogle = (n, state) => store.set(`gaccts:${n}`, JSON.stringify({ def: "a1", list: [{ id: "a1", email: "mana@example.com", gmail: true, yt: false, state: state || "ok", at: Date.now() }] }));
const seedReminder = n => store.set(`rrem:${n}`, JSON.stringify({ tz: "Asia/Kolkata", lang: "te", presets: { water: { kind: "water", everyMin: 60, startMin: 420, endMin: 1320, nextAt: Date.now() + 3600e3 } } }));
const refCodeFor = n => { let h = 7; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return "DV" + h.toString(36).toUpperCase().padStart(4, "0").slice(-4); };
const seedReferral = n => { store.set(`ref:${refCodeFor(n)}`, n); store.set(`refcount:${n}`, "3"); store.set(`refearned:${n}`, "3000000"); };
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool","tokp","rrem","plan","tier","refcount","refearned"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`remplantest:${n}:`) || k.startsWith(`phonetask:${n}:`) || k.startsWith(`tokplan:${n}:`)) store.delete(k); store.delete(`ref:${refCodeFor(n)}`); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record: honest, nothing created ---
for (const [w, re] of [["reminder test cheyu", /test cheyadaniki reminder record ledu/i], ["calendar test cheyu", /test cheyadaniki calendar record ledu/i], ["drive test cheyu", /test cheyadaniki drive record ledu/i], ["referral test cheyu", /test cheyadaniki referral record ledu/i], ["premium test cheyu", /test cheyadaniki premium record ledu/i]]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing created`, re.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && !store.get(`rrem:${u.num}`) && !store.get(`ref:${refCodeFor(u.num)}`) && !store.get(`tier:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
}
{ const u = freshUser(); const r = await chat(u, "plan test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app no plan record -> plan test pass free`, /plan test pass/i.test(reply) && /free/i.test(reply) && !store.get(`plan:${u.num}`), r.json);
  const r2 = await chat(u, "plan test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "plan test status" -> last result`, /pass/i.test(reply2), r2.json); }
for (const w of ["reminder test vaddu", "calendar test cheyyaku", "drive test aapu", "referral test vaddu", "plan test aapu", "premium test cheyyaku"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work preserved; pending honest ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "drive test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "drive test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "calendar test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "calendar test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "premium test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "premium test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "reminder test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "reminder test aapu" -> test stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
{ const u = freshUser(); seedGoogle(u.num, "unknown");
  const r = await chat(u, "calendar test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`google state unknown "calendar test cheyu" -> pending honest, no pass`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() }));
  const r = await chat(u, "referral test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`setup ask live, no referral "referral test cheyu" -> pending honest`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
// --- C. real records: REAL probe, no production work ---
{ const u = freshUser(); seedReminder(u.num); const before = store.get(`rrem:${u.num}`);
  const r = await chat(u, "reminder test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`rrem preset record -> reminder test pass, record untouched`, /reminder test pass/i.test(reply) && /water/i.test(reply) && store.get(`rrem:${u.num}`) === before, r.json);
  const r2 = await chat(u, "reminder test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "reminder test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); store.set(`rrem:${u.num}`, JSON.stringify({ presets: { water: { kind: "water", nextAt: "soon" } } }));
  const r = await chat(u, "reminder test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`unusable preset record -> reminder test fail, no fake pass`, /reminder test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedGoogle(u.num);
  const r = await chat(u, "calendar test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`google record ok -> calendar test pass named, no event`, /calendar test pass/i.test(reply) && /mana@example\.com/.test(reply) && noMiniStarted(u.num), r.json); }
{ const u = freshUser(); seedGoogle(u.num, "expired");
  const r = await chat(u, "drive test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`google record expired -> drive test fail, no fake pass`, /drive test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedGoogle(u.num);
  const r = await chat(u, "drive test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`google record ok -> drive test pass, no upload/mini`, /drive test pass/i.test(reply) && noMiniStarted(u.num), r.json);
  const r2 = await chat(u, "drive test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "drive test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedReferral(u.num);
  const r = await chat(u, "referral test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`ref record -> referral test pass counts, no redeem`, /referral test pass/i.test(reply) && /3/.test(reply) && store.get(`refcount:${u.num}`) === "3" && !store.get(`refed:${u.num}`), r.json); }
{ const u = freshUser(); store.set(`ref:${refCodeFor(u.num)}`, "919999999999");
  const r = await chat(u, "referral test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`ref code points elsewhere -> referral test fail, no fake pass`, /referral test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`plan:${u.num}`, "creator");
  const r = await chat(u, "plan test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plan record creator -> plan test pass named, plan untouched`, /plan test pass/i.test(reply) && /creator/i.test(reply) && store.get(`plan:${u.num}`) === "creator", r.json); }
{ const u = freshUser(); store.set(`plan:${u.num}`, "gold-xyz");
  const r = await chat(u, "plan test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`corrupt plan record -> plan test fail, no fake pass`, /plan test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`tier:${u.num}`, "premium");
  const r = await chat(u, "premium test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`tier premium record -> premium test pass, tier untouched`, /premium test pass/i.test(reply) && store.get(`tier:${u.num}`) === "premium", r.json); }
{ const u = freshUser(); store.set(`tier:${u.num}`, "free");
  const r = await chat(u, "premium test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`tier free record -> premium test fail, no fake pass/grant`, /premium test fail/i.test(reply) && !/test pass/i.test(reply) && store.get(`tier:${u.num}`) === "free", r.json); }
{ const u = freshUser(); const r = await chat(u, "calendar test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "calendar test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["reminder", "calendar", "drive", "referral", "plan", "premium"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test pass|test cheyadaniki ${kind}`).test(reply) && !store.get(`remplantest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); const r = await chat(u, "water reminder pettu"); const reply = (r.json && r.json.reply) || "";
  ck(`"water reminder pettu" -> reminder set route, not test run`, !/reminder test pass|test cheyadaniki reminder/i.test(reply) && !store.get(`remplantest:${u.num}:reminder`), r.json); }
{ const u = freshUser(); const r = await chat(u, "calendar open cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"calendar open cheyu" -> open route, not test run`, !/calendar test pass|test cheyadaniki calendar/i.test(reply) && !store.get(`remplantest:${u.num}:calendar`), r.json); }
{ const u = freshUser(); const r = await chat(u, "drive open cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"drive open cheyu" -> open route, not test run`, !/drive test pass|test cheyadaniki drive/i.test(reply) && !store.get(`remplantest:${u.num}:drive`), r.json); }
{ const u = freshUser(); const r = await chat(u, "plan enti"); const reply = (r.json && r.json.reply) || "";
  ck(`"plan enti" -> plan answer, not test run`, !/plan test pass/i.test(reply) && !store.get(`remplantest:${u.num}:plan`), r.json); }
{ const u = freshUser(); const r = await chat(u, "premium kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"premium kavali" -> premium route, not test run/grant`, !/premium test pass|test cheyadaniki premium/i.test(reply) && !store.get(`remplantest:${u.num}:premium`) && !store.get(`tier:${u.num}`), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"payment test cheyu" -> still paymail handler`, /test cheyadaniki payment record ledu/i.test(reply) && !store.get(`remplantest:${u.num}:plan`), r.json); }
{ const u = freshUser(); const r = await chat(u, "gmail test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"gmail test cheyu" -> still paymail handler`, /test cheyadaniki gmail record ledu/i.test(reply), r.json); }
// --- E. WA parity (plan/premium must not hit WA plan answer) ---
{ const { txt } = await waCase("reminder test cheyu"); ck(`WA no-reminder test -> honest`, /test cheyadaniki reminder record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("calendar test cheyu", n2 => seedGoogle(n2)); ck(`WA google record -> calendar test pass`, /calendar test pass/i.test(txt), txt); }
{ const { txt } = await waCase("drive test cheyu", n2 => seedGoogle(n2)); ck(`WA google record -> drive test pass`, /drive test pass/i.test(txt), txt); }
{ const { txt } = await waCase("referral test cheyu", n2 => seedReferral(n2)); ck(`WA ref record -> referral test pass`, /referral test pass/i.test(txt), txt); }
{ const { txt } = await waCase("plan test cheyu", n2 => store.set(`plan:${n2}`, "starter")); ck(`WA plan record -> plan test pass, not plan answer`, /plan test pass/i.test(txt), txt); }
{ const { txt } = await waCase("premium test cheyu", n2 => store.set(`tier:${n2}`, "premium")); ck(`WA tier premium -> premium test pass, not plan answer`, /premium test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("drive test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend drive test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("plan test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask plan test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
