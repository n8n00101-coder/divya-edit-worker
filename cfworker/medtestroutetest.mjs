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

// video/plugin/voice test-order handler probe (main tests dec19):
// app + server/keys/supabase test got real handlers; same family
// "video test cheyu" / "plugin test cheyu" / "voice test cheyu"
// must not drop to brain / start work, and "video/plugin/voice test
// vaddu/aapu" must decline the TEST only — never cancel a running
// video job, plugin/app build pending, voice candidate, keys ask
// or whole-task ask. Run order really probes: last video job
// record, built-in plugin registry, saved reference voice record.
// Nothing on record / still pending = honest, never fake pass.
// WA + app parity. Run: node cfworker/medtestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " build cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
function seedHist(n, e) {
  store.set(`histcount:${n}`, "1");
  store.set(`hist:${n}:1`, JSON.stringify({ n: 1, job: "job1", title: "Mana video", kind: "short", at: Date.now(), name: "video", yt: null, ig: null, ...e }));
}
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue","apptest","histcount","refvoicemeta","refvoice","refcandmeta","refcand"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`medtest:${n}:`) || k.startsWith(`hist:${n}:`) || k.startsWith(`svctest:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record: honest, nothing started, no brain ---
for (const [w, re] of [["video test cheyu", /test cheyadaniki video ledu/i], ["video ni test cheyu", /test cheyadaniki video ledu/i], ["voice test cheyu", /test cheyadaniki voice sample ledu/i], ["voice check cheyu", /test cheyadaniki voice sample ledu/i]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing started`, re.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && !store.get(`chatsetupask:${u.num}`), r.json);
}
for (const w of ["video test vaddu", "plugin test cheyyaku", "voice test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work: run+decline+stop preserve it ---
{ const u = freshUser(); seedHist(u.num, { state: "editing", has_result: false }); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "video test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`video editing "video test cheyu" -> pending honest, job kept, no pass`, /pending|ready avvaledu/i.test(reply) && !!store.get(`busy:${u.num}`) && rec(`hist:${u.num}:1`).state === "editing" && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedHist(u.num, { state: "editing", has_result: false }); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "video test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video editing "video test aapu" -> test stop only, job kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`) && rec(`hist:${u.num}:1`).state === "editing", r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "app");
  const r = await chat(u, "plugin test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`app/plugin build pend "plugin test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "app", id), r.json); }
{ const u = freshUser(); store.set(`refcandmeta:${u.num}`, JSON.stringify({ at: Date.now(), wpm: 120, lang: "te" })); store.set(`refcand:${u.num}`, "bytes");
  store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() }));
  const r = await chat(u, "voice test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`voice cand + keys ask "voice test vaddu" -> decline only, both kept`, /test cheyyaledhu/i.test(reply) && !!store.get(`refcandmeta:${u.num}`) && !!store.get(`chatsetupask:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "wholetask");
  store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const r = await chat(u, "voice test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "voice test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`refcandmeta:${u.num}`, JSON.stringify({ at: Date.now(), wpm: 120, lang: "te" })); store.set(`refcand:${u.num}`, "bytes");
  const r = await chat(u, "voice test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`voice cand pending "voice test cheyu" -> pending honest, cand kept, no pass`, /pending|ready avvaledu/i.test(reply) && !!store.get(`refcandmeta:${u.num}`) && !/test pass/i.test(reply), r.json); }
// --- C. real records: REAL probe ---
{ const u = freshUser(); seedHist(u.num, { state: "done", has_result: true, doneAt: Date.now() });
  const r = await chat(u, "video test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`video done+result -> video test pass`, /video test pass/i.test(reply), r.json);
  const r2 = await chat(u, "video test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "video test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedHist(u.num, { state: "failed", has_result: false });
  const r = await chat(u, "video test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`video failed -> video test fail, no fake pass`, /video test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedHist(u.num, { state: "done", has_result: false });
  const r = await chat(u, "video test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`video done no result -> video test fail`, /video test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "plugin test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plugin registry -> plugin test pass with count`, /plugin test pass/i.test(reply) && /\d+/.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "transcribe plugin test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`named transcribe plugin -> plugin test pass named`, /plugin test pass/i.test(reply) && /transcribe/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`refvoicemeta:${u.num}`, JSON.stringify({ at: Date.now(), wpm: 130, lang: "te" })); store.set(`refvoice:${u.num}`, "audiobytes");
  const r = await chat(u, "voice test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`saved voice -> voice test pass`, /voice test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`refvoicemeta:${u.num}`, JSON.stringify({ at: Date.now(), wpm: 130, lang: "te" }));
  const r = await chat(u, "voice test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`voice meta no audio -> voice test fail, no fake pass`, /voice test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "voice test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "voice test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
{ const u = freshUser(); const r = await chat(u, "video test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"video test feature kavali" -> not a test run`, !/test cheyadaniki video ledu|video test pass/i.test(reply) && !store.get(`medtest:${u.num}:video`), r.json); }
{ const u = freshUser(); const r = await chat(u, "plugin test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"plugin test feature kavali" -> not a test run`, !/plugin test pass/i.test(reply) && !store.get(`medtest:${u.num}:plugin`), r.json); }
{ const u = freshUser(); const r = await chat(u, "video chesi test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"video chesi test cheyu" -> build order, not test run`, !/test cheyadaniki video ledu|video test pass/i.test(reply) && !store.get(`medtest:${u.num}:video`), r.json); }
{ const u = freshUser(); const r = await chat(u, "app test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"app test cheyu" -> still app-test handler`, /test cheyadaniki app ledu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "server test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"server test cheyu" -> still svc-test handler`, /test cheyadaniki server ledu/i.test(reply), r.json); }
// --- E. WA parity ---
{ const { txt } = await waCase("video test cheyu"); ck(`WA no-video test -> honest`, /test cheyadaniki video ledu/i.test(txt), txt); }
{ const { n, txt } = await waCase("video test aapu", n2 => { seedHist(n2, { state: "editing", has_result: false }); store.set(`busy:${n2}`, "1"); });
  ck(`WA video editing test aapu -> test stop only, job kept`, /test aapesa/i.test(txt) && !!store.get(`busy:${n}`) && rec(`hist:${n}:1`).state === "editing", txt); }
{ const { txt } = await waCase("plugin test cheyu"); ck(`WA plugin test -> registry pass`, /plugin test pass/i.test(txt), txt); }
{ const { txt } = await waCase("voice test cheyu", n2 => { store.set(`refvoicemeta:${n2}`, JSON.stringify({ at: Date.now(), wpm: 130, lang: "te" })); store.set(`refvoice:${n2}`, "audiobytes"); });
  ck(`WA saved voice -> voice test pass`, /voice test pass/i.test(txt), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
