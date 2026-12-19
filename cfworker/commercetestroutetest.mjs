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

// Cart/checkout/order/delivery test-order probe (main tests
// dec19): typed test orders must not drop to brain, place an
// order, take a payment, start a delivery, or cancel other work
// on decline/stop. Run probes the built-in shop app template in
// memory only: cart = cartView/cartList/cartTotal/cartBar +
// cartSum, checkout = checkoutForm + paymentOptions +
// placeOrderBtn, order = ordersView/orderList + orderTracking
// steps, delivery = FREE delivery line + Cash on delivery +
// delivered tracking step (nothing created/placed/paid/sent).
// Missing template content = fail. WA+app parity.
// Run: node cfworker/commercetestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const noCommerceSideEffects = () => ![...store.keys()].some(k => k.startsWith("appdata:") || k.startsWith("payorder:"));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","hmem","umem","nextpref","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool","tokp","rrem","plan","tier","refcount","refearned","prefs","feedback","report","bug","rate","dmcfg","onboard"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`commercetest:${n}:`) || k.startsWith(`phonetask:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. run: built-in template probe pass, nothing placed/paid ---
for (const w of ["cart", "checkout", "order", "delivery"]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, `${w} test cheyu`); const reply = (r.json && r.json.reply) || "";
  ck(`app "${w} test cheyu" -> built-in pass, nothing placed/paid/sent`, new RegExp(`${w} test pass`, "i").test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noCommerceSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const w of ["cart test vaddu", "checkout test cheyyaku", "order test aapu", "delivery test vaddu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply) && noCommerceSideEffects(), r.json);
}
// --- B. live work preserved ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "checkout test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "checkout test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "delivery test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "delivery test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "cart test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "cart test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "order test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "order test aapu" -> test stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
// --- C. status record ---
for (const w of ["cart", "order"]) {
  const u = freshUser(); const r = await chat(u, `${w} test cheyu`); const reply = (r.json && r.json.reply) || "";
  ck(`built-in ${w} -> ${w} test pass`, new RegExp(`${w} test pass`, "i").test(reply), r.json);
  const r2 = await chat(u, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "${w} test status" -> last result`, /pass/i.test(reply2), r2.json);
}
{ const u = freshUser(); const r = await chat(u, "delivery test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "delivery test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["cart", "checkout", "order", "delivery"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test pass`).test(reply) && !store.get(`commercetest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); const r = await chat(u, "promo test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"promo test cheyu" -> still promo handler`, /promo test pass/i.test(reply) && !store.get(`commercetest:${u.num}:cart`), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"coupon test cheyu" -> still onboard handler`, /coupon test pass/i.test(reply) && !store.get(`commercetest:${u.num}:order`), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"payment test cheyu" -> still paymail handler`, !/checkout test pass/i.test(reply) && !store.get(`commercetest:${u.num}:checkout`), r.json); }
// --- E. WA parity ---
for (const w of ["cart", "checkout", "order", "delivery"]) {
  const { txt } = await waCase(`${w} test cheyu`); ck(`WA ${w} test -> built-in pass`, new RegExp(`${w} test pass`, "i").test(txt) && noCommerceSideEffects(), txt);
}
{ const { n, s, txt } = await waCase("checkout test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend checkout test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("cart test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask cart test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
