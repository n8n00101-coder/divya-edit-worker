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

// youtube/instagram/mini/account test-order handler probe
// (main tests dec19): app/server/keys/supabase/video/plugin/voice
// test got real handlers; same family "youtube/instagram/mini/
// account test cheyu" must not drop to brain, start upload/post/
// account-creation/mini control, and "… test vaddu/aapu" must
// decline the TEST only — never cancel an upload confirm, mini
// (screen-task) pending, phonetask, setup ask or running video.
// Run order really probes existing records only: gaccts YouTube
// channel record, tok instagram igAccounts record, latest mini
// phonetask/screen-task record, connected-account records.
// Nothing on record / still pending = honest, never fake pass,
// never a production upload/post. WA + app parity.
// Run: node cfworker/ytigminiaccttestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedYt = (n, a) => store.set(`gaccts:${n}`, JSON.stringify({ list: [{ id: "a1", email: "yt@example.com", ytChannel: "Mana Channel", ytChannelId: "UC123", ytNoChannel: false, gmail: true, yt: true, state: "ok", at: Date.now(), ...a }], def: "a1" }));
const seedIg = (n, a) => store.set(`tok:${n}:instagram`, JSON.stringify({ access_token: "igtok", igAccounts: [{ id: "ig1", username: "mana.page" }], who: "@mana.page", at: Date.now(), ...a }));
const seedMiniTask = (n, state) => store.set(`phonetask:${n}:pt1`, JSON.stringify({ id: "pt1", kind: "chat", state, createdAt: Date.now(), updatedAt: Date.now() }));
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ kind: "youtube", at: Date.now(), title: "Mana video" }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue","apptest","gaccts"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`accttest:${n}:`) || k.startsWith(`phonetask:${n}:`) || k.startsWith(`tok:${n}:`) || k.startsWith(`medtest:${n}:`) || k.startsWith(`svctest:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record: honest, nothing started, no brain ---
for (const [w, re] of [["youtube test cheyu", /test cheyadaniki youtube account ledu/i], ["yt check cheyu", /test cheyadaniki youtube account ledu/i], ["instagram test cheyu", /test cheyadaniki instagram account ledu/i], ["insta test cheyu", /test cheyadaniki instagram account ledu/i], ["mini test cheyu", /test cheyadaniki mini record ledu/i], ["account test cheyu", /test cheyadaniki account ledu/i]]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing started`, re.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && !store.get(`uppend:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
}
for (const w of ["youtube test vaddu", "instagram test cheyyaku", "mini test aapu", "account test vaddu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work: run+decline+stop preserve it ---
{ const u = freshUser(); seedYt(u.num); seedUppend(u.num);
  const r = await chat(u, "youtube test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "youtube test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task"); seedMiniTask(u.num, "running");
  const r = await chat(u, "mini test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend+task "mini test vaddu" -> decline only, both kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id) && !!store.get(`phonetask:${u.num}:pt1`), r.json); }
{ const u = freshUser(); seedMiniTask(u.num, "running");
  const r = await chat(u, "mini test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini task running "mini test cheyu" -> pending honest, task kept, no pass`, /pending|ready avvaledu/i.test(reply) && !!store.get(`phonetask:${u.num}:pt1`) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "account test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "account test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1"); seedIg(u.num);
  const r = await chat(u, "instagram test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "instagram test vaddu" -> decline only, busy kept`, /test cheyyaledhu/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
// --- C. real records: REAL probe, no upload/post ---
{ const u = freshUser(); seedYt(u.num); const d0 = dispatches.length;
  const r = await chat(u, "youtube test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`yt channel record -> youtube test pass named, no dispatch`, /youtube test pass/i.test(reply) && /Mana Channel/.test(reply) && dispatches.length === d0, r.json);
  const r2 = await chat(u, "youtube test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "youtube test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedYt(u.num, { state: "expired" });
  const r = await chat(u, "youtube test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`yt expired -> youtube test fail, no fake pass`, /youtube test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedYt(u.num, { ytChannel: "", ytChannelId: "", ytNoChannel: true });
  const r = await chat(u, "youtube account test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`yt no channel -> youtube test fail (not account kind)`, /youtube test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedIg(u.num);
  const r = await chat(u, "instagram test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`ig record -> instagram test pass named`, /instagram test pass/i.test(reply) && /mana\.page/.test(reply), r.json); }
{ const u = freshUser(); seedIg(u.num, { igAccounts: [], noChannel: true, who: "(link ledu)" });
  const r = await chat(u, "instagram test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`ig no linked account -> instagram test fail, no fake pass`, /instagram test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedMiniTask(u.num, "done");
  const r = await chat(u, "mini test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini task done -> mini test pass`, /mini test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedMiniTask(u.num, "failed");
  const r = await chat(u, "mini test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini task failed -> mini test fail, no fake pass`, /mini test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedYt(u.num); seedIg(u.num);
  const r = await chat(u, "account test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`yt+ig records -> account test pass with count`, /account test pass/i.test(reply) && /2/.test(reply), r.json); }
{ const u = freshUser(); seedYt(u.num, { state: "expired" });
  const r = await chat(u, "account test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`only expired account -> account test fail, no fake pass`, /account test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "mini test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "mini test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
{ const u = freshUser(); const r = await chat(u, "youtube test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"youtube test feature kavali" -> not a test run`, !/test cheyadaniki youtube|youtube test pass/i.test(reply) && !store.get(`accttest:${u.num}:youtube`), r.json); }
{ const u = freshUser(); const r = await chat(u, "mini test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"mini test feature kavali" -> not a test run`, !/mini test pass|test cheyadaniki mini/i.test(reply) && !store.get(`accttest:${u.num}:mini`), r.json); }
{ const u = freshUser(); const r = await chat(u, "youtube lo upload cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"youtube lo upload cheyu" -> upload route, not test run`, !/youtube test pass|test cheyadaniki youtube/i.test(reply) && !store.get(`accttest:${u.num}:youtube`), r.json); }
{ const u = freshUser(); const r = await chat(u, "instagram lo post cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"instagram lo post cheyu" -> post route, not test run`, !/instagram test pass|test cheyadaniki instagram/i.test(reply) && !store.get(`accttest:${u.num}:instagram`), r.json); }
{ const u = freshUser(); const r = await chat(u, "video test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"video test cheyu" -> still med-test handler`, /test cheyadaniki video ledu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "app test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"app test cheyu" -> still app-test handler`, /test cheyadaniki app ledu/i.test(reply), r.json); }
// --- E. WA parity ---
{ const { txt } = await waCase("youtube test cheyu"); ck(`WA no-yt test -> honest`, /test cheyadaniki youtube account ledu/i.test(txt), txt); }
{ const { txt } = await waCase("instagram test cheyu", n2 => seedIg(n2)); ck(`WA ig record -> instagram test pass`, /instagram test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("mini test aapu", n2 => seedPend(n2, "screen-task"));
  ck(`WA mini pend test aapu -> test stop only, pend kept`, /test aapesa/i.test(txt) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("account test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask account test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
