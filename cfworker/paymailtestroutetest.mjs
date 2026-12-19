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
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const seedOrder = (n, status) => { store.set(`payorder:ord_${n}`, JSON.stringify({ n, plan: "starter", amount: 29, tokens: 2000000, status, provider: "razorpay", rzpOrderId: "order_x", ts: Date.now() })); store.set(`paylast:${n}:starter`, JSON.stringify({ orderId: `ord_${n}`, ts: Date.now() })); };
const seedGmail = (n, state) => store.set(`gaccts:${n}`, JSON.stringify({ def: "a1", list: [{ id: "a1", email: "mana@example.com", gmail: true, yt: false, state: state || "ok", at: Date.now() }] }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool","tokp","walink"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`paymailtest:${n}:`) || k.startsWith(`phonetask:${n}:`) || k.startsWith(`paylast:${n}:`) || k.startsWith(`tokw:${n}:`) || k.startsWith(`tokplan:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record / plain balance: honest or real pass ---
for (const [w, re] of [["payment test cheyu", /test cheyadaniki payment record ledu/i], ["gmail test cheyu", /test cheyadaniki gmail record ledu/i]]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing started`, re.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
}
for (const w of ["token test cheyu", "balance test cheyu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const kind = w.split(" ")[0];
  ck(`app "${w}" -> ${kind} test pass with counts`, new RegExp(`${kind} test pass`, "i").test(reply) && /week/i.test(reply), r.json);
  const r2 = await chat(u, `${kind} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "${kind} test status" -> last result`, /pass/i.test(reply2), r2.json);
}
{ const u = freshUser(); const r = await chat(u, "whatsapp test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app acct no walink -> whatsapp test fail, no mini`, /whatsapp test fail/i.test(reply) && !/test pass/i.test(reply) && noMiniStarted(u.num), r.json); }
for (const w of ["payment test vaddu", "token test cheyyaku", "balance test aapu", "gmail test vaddu", "whatsapp test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply), r.json);
}
// --- B. live work preserved; pending honest ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "payment test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "payment test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "gmail test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "gmail test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "whatsapp test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "whatsapp test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "balance test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "balance test aapu" -> test stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
{ const u = freshUser(); seedOrder(u.num, "created");
  const r = await chat(u, "payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`order created "payment test cheyu" -> pending honest, no pass`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() }));
  const r = await chat(u, "gmail test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`setup ask live, no gmail "gmail test cheyu" -> pending honest`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
// --- C. real records: REAL probe, no production work ---
{ const u = freshUser(); seedOrder(u.num, "paid"); const d0 = dispatches.length;
  const r = await chat(u, "payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`paid order record -> payment test pass, no dispatch/order`, /payment test pass/i.test(reply) && /paid/i.test(reply) && dispatches.length === d0, r.json);
  const r2 = await chat(u, "payment test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "payment test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedOrder(u.num, "failed");
  const r = await chat(u, "payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`failed order record -> payment test fail, no fake pass`, /payment test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`tokp:${u.num}`, "500000");
  const r = await chat(u, "token test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`pool record -> token test pass shows pool`, /token test pass/i.test(reply) && /5,00,000|500000/.test(reply), r.json); }
{ const u = freshUser(); store.set(`tokp:${u.num}`, "abc");
  const r = await chat(u, "balance test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`corrupt pool record -> balance test fail, no fake pass`, /balance test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedGmail(u.num);
  const r = await chat(u, "gmail test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`gmail record ok -> gmail test pass named, no mail read`, /gmail test pass/i.test(reply) && /mana@example\.com/.test(reply), r.json);
  const r2 = await chat(u, "gmail test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "gmail test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedGmail(u.num, "expired");
  const r = await chat(u, "gmail test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`gmail record expired -> gmail test fail, no fake pass`, /gmail test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`walink:${u.num}`, u.uid);
  const r = await chat(u, "whatsapp test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`walink record -> whatsapp test pass, no mini/message`, /whatsapp test pass/i.test(reply) && noMiniStarted(u.num), r.json); }
{ const u = freshUser(); const r = await chat(u, "gmail test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "gmail test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["payment", "token", "balance", "gmail", "whatsapp"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test pass|test cheyadaniki ${kind}`).test(reply) && !store.get(`paymailtest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); const r = await chat(u, "payment cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"payment cheyu" -> payment route, not test run`, !/payment test pass|test cheyadaniki payment/i.test(reply) && !store.get(`paymailtest:${u.num}:payment`), r.json); }
{ const u = freshUser(); const r = await chat(u, "tokens enni unnayi"); const reply = (r.json && r.json.reply) || "";
  ck(`"tokens enni unnayi" -> balance answer, not test run`, !/token test pass/i.test(reply) && !store.get(`paymailtest:${u.num}:token`), r.json); }
{ const u = freshUser(); const r = await chat(u, "na balance enti"); const reply = (r.json && r.json.reply) || "";
  ck(`"na balance enti" -> balance answer, not test run`, !/balance test pass/i.test(reply) && !store.get(`paymailtest:${u.num}:balance`), r.json); }
{ const u = freshUser(); const r = await chat(u, "gmail open cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"gmail open cheyu" -> open route, not test run`, !/gmail test pass|test cheyadaniki gmail/i.test(reply) && !store.get(`paymailtest:${u.num}:gmail`), r.json); }
{ const u = freshUser(); const r = await chat(u, "whatsapp open cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"whatsapp open cheyu" -> open route, not test run`, !/whatsapp test pass|test cheyadaniki whatsapp/i.test(reply) && !store.get(`paymailtest:${u.num}:whatsapp`), r.json); }
{ const u = freshUser(); const r = await chat(u, "keys test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"keys test cheyu" -> still svc handler`, /test cheyadaniki keys levu/i.test(reply) && !store.get(`paymailtest:${u.num}:token`), r.json); }
{ const u = freshUser(); const r = await chat(u, "account test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"account test cheyu" -> still acct handler`, /test cheyadaniki account ledu/i.test(reply), r.json); }
// --- E. WA parity (payment must not hit sensitive gate) ---
{ const { txt } = await waCase("payment test cheyu"); ck(`WA no-payment test -> honest, not sensitive gate`, /test cheyadaniki payment record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("token test cheyu"); ck(`WA token test -> pass with counts`, /token test pass/i.test(txt), txt); }
{ const { txt } = await waCase("balance test cheyu"); ck(`WA balance test -> pass with counts`, /balance test pass/i.test(txt), txt); }
{ const { txt } = await waCase("gmail test cheyu", n2 => seedGmail(n2)); ck(`WA gmail record -> gmail test pass`, /gmail test pass/i.test(txt), txt); }
{ const { n, txt } = await waCase("whatsapp test cheyu", n2 => store.set(`walink:${n2}`, store.get(`ph:${n2}`))); ck(`WA walink -> whatsapp test pass`, /whatsapp test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("payment test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend payment test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("gmail test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask gmail test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
