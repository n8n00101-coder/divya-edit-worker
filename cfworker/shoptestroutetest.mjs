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

// Search/filter/sort/banner test-order probe (main tests
// dec19): "search test cheyu" already owned by srchhelp
// (history record probe). filter/sort/banner typed orders
// must not drop to brain or cancel other work on
// decline/stop. Run probes the built-in shop app template in
// memory only: filter = chips + renderChips + PRODUCTS.filter
// cat/query logic, sort = sortSelect + sortBy price/name
// logic + change listener (dec19 22:04 loop lo template ki
// add chesa; lekapothe honest FAIL), banner =
// offersBanner + offers line (nothing created/changed/
// placed/paid/sent). WA+app parity.
// Run: node cfworker/shoptestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const noShopSideEffects = () => ![...store.keys()].some(k => k.startsWith("appdata:") || k.startsWith("payorder:"));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","hmem","umem","nextpref","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool","tokp","rrem","plan","tier","refcount","refearned","prefs","feedback","report","bug","rate","dmcfg","onboard"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`shoptest:${n}:`) || k.startsWith(`srchhelptest:${n}:`) || k.startsWith(`phonetask:${n}:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. run: template probe, nothing created/changed ---
for (const w of ["filter", "banner"]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, `${w} test cheyu`); const reply = (r.json && r.json.reply) || "";
  ck(`app "${w} test cheyu" -> built-in pass, nothing created/changed/sent`, new RegExp(`${w} test pass`, "i").test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
{ const u = freshUser(); const r = await chat(u, "banner check cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "banner check cheyu" -> built-in pass`, /banner test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "sort test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:sort`);
  ck(`app "sort test cheyu" -> built-in pass (sortSelect+sortBy), nothing created`, /sort test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "search test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "search test cheyu" -> srchhelp honest (brain kaadhu, shop kaadhu)`, reply.trim() !== "Sare." && /search/i.test(reply) && !store.get(`shoptest:${u.num}:search`), r.json); }
for (const w of ["filter test vaddu", "sort test cheyyaku", "banner test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply) && noShopSideEffects(), r.json);
}
// --- B. live work preserved ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "filter test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "filter test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "sort test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "sort test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "banner test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "banner test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "filter test aapeyi"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "filter test aapeyi" -> test stop only, busy kept`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`), r.json); }
// --- C. status record ---
for (const w of ["filter", "banner"]) {
  const u = freshUser(); const r = await chat(u, `${w} test cheyu`); const reply = (r.json && r.json.reply) || "";
  ck(`built-in ${w} -> ${w} test pass`, new RegExp(`${w} test pass`, "i").test(reply), r.json);
  const r2 = await chat(u, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "${w} test status" -> last result`, /pass/i.test(reply2), r2.json);
}
{ const u = freshUser(); await chat(u, "sort test cheyu");
  const r = await chat(u, "sort test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "sort test status" -> last pass`, /sort test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "banner test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "banner test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["filter", "sort", "banner"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply) && !store.get(`shoptest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); const r = await chat(u, "promo test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"promo test cheyu" -> still promo handler`, /promo test pass/i.test(reply) && !store.get(`shoptest:${u.num}:filter`), r.json); }
{ const u = freshUser(); const r = await chat(u, "menu test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"menu test cheyu" -> still menu handler`, /menu test pass/i.test(reply) && !store.get(`shoptest:${u.num}:banner`), r.json); }
{ const u = freshUser(); const r = await chat(u, "cart test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"cart test cheyu" -> still commerce handler`, /cart test pass/i.test(reply) && !store.get(`shoptest:${u.num}:sort`), r.json); }
// --- E. WA parity ---
for (const w of ["filter", "banner"]) {
  const { txt } = await waCase(`${w} test cheyu`); ck(`WA ${w} test -> built-in pass`, new RegExp(`${w} test pass`, "i").test(txt) && noShopSideEffects(), txt);
}
{ const { txt } = await waCase("sort test cheyu"); ck(`WA sort test -> built-in pass`, /sort test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("search test cheyu"); ck(`WA search test -> srchhelp honest`, /search/i.test(txt) && txt.trim() !== "Sare.", txt); }
{ const { n, s, txt } = await waCase("filter test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend filter test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("banner test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask banner test vaddu -> decline only, ask kept`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`), txt); }

// --- F. wishlist/favourite (dec19 22:19 loop) ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "wishlist test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:wishlist`);
  ck(`app "wishlist test cheyu" -> built-in pass (heart toggle+wishlist view), nothing created`, /wishlist test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json); }
{ const u = freshUser(); const r = await chat(u, "favourite test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "favourite test cheyu" -> wishlist pass`, /wishlist test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["wishlist test vaddu", "wishlist test cheyyaku", "favourite test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /test cheyyaledhu|test aapesa/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "wishlist test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "wishlist test aapu" -> test stop only, both kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "wishlist test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "wishlist test vaddu" -> decline only, ask+pend kept`, /test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "wishlist test cheyu");
  const r = await chat(u, "wishlist test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "wishlist test status" -> last pass`, /wishlist test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "wishlist test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"wishlist test feature kavali" -> not a test run`, !/wishlist test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:wishlist`), r.json); }
{ const { txt } = await waCase("wishlist test cheyu"); ck(`WA wishlist test -> built-in pass`, /wishlist test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("wishlist test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend wishlist test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- G. rating/review (dec19 22:34 loop) ---
for (const w of ["rating", "review"]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, `${w} test cheyu`); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${w}`);
  ck(`app "${w} test cheyu" -> built-in pass (stars+reviews), nothing created`, new RegExp(`${w} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
{ const u = freshUser(); const r = await chat(u, "rating check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "rating check cheyyi" -> rating pass`, /rating test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["rating test vaddu", "review test cheyyaku", "rating test aapu", "review test aapeyi"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /test cheyyaledhu|test aapesa/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "rating test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "rating test aapu" -> test stop only, both kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "review test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "review test vaddu" -> decline only, ask+pend kept`, /test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const w of ["rating", "review"]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${w} test: pass`, "i").test(reply), r.json);
}
{ const u = freshUser(); const r = await chat(u, "rating test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"rating test feature kavali" -> not a test run`, !/rating test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:rating`), r.json); }
{ const u = freshUser(); const r = await chat(u, "review test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"review test feature kavali" -> not a test run`, !/review test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:review`), r.json); }
{ const u = freshUser(); const r = await chat(u, "rate test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"rate test cheyu" -> still support handler (rating kaadhu)`, /rate/i.test(reply) && !store.get(`shoptest:${u.num}:rating`), r.json); }
{ const { txt } = await waCase("rating test cheyu"); ck(`WA rating test -> built-in pass`, /rating test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("review test cheyu"); ck(`WA review test -> built-in pass`, /review test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("review test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend review test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- H. recently-viewed / recent (dec19 22:49 loop) ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "recently viewed test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:recently-viewed`);
  ck(`app "recently viewed test cheyu" -> built-in pass (recent section+saved list), nothing created`, /recently-viewed test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json); }
{ const u = freshUser(); const r = await chat(u, "recent test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "recent test cheyu" -> recently-viewed pass`, /recently-viewed test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "recently viewed check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "recently viewed check cheyyi" -> recently-viewed pass`, /recently-viewed test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["recently viewed test vaddu", "recent test cheyyaku", "recently viewed test aapu", "recent test aapeyi"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /test cheyyaledhu|test aapesa/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "recently viewed test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "recently viewed test aapu" -> test stop only, both kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "recent test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "recent test vaddu" -> decline only, ask+pend kept`, /test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "recently viewed test cheyu");
  const r = await chat(u, "recently viewed test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "recently viewed test status" -> last pass`, /recently-viewed test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "recent test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "recent test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "recently viewed test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"recently viewed test feature kavali" -> not a test run`, !/recently-viewed test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:recently-viewed`), r.json); }
{ const u = freshUser(); const r = await chat(u, "recent video test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"recent video test cheyu" -> not shop recently-viewed (neighbour kept)`, !/recently-viewed test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:recently-viewed`), r.json); }
{ const u = freshUser(); const r = await chat(u, "history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"history test cheyu" -> still histprof handler (shop kaadhu)`, /history/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:recently-viewed`), r.json); }
{ const u = freshUser(); const r = await chat(u, "recent orders test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"recent orders test cheyu" -> not shop recently-viewed (neighbour kept)`, !/recently-viewed test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:recently-viewed`), r.json); }
{ const { txt } = await waCase("recently viewed test cheyu"); ck(`WA recently viewed test -> built-in pass`, /recently-viewed test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("recent test cheyu"); ck(`WA recent test -> built-in pass`, /recently-viewed test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("recently viewed test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend recently viewed test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

{ const u = freshUser(); const r = await chat(u, "recently viewed history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"recently viewed history test cheyu" -> shop recently-viewed pass`, /recently-viewed test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "recent history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"recent history test cheyu" -> still histprof (shop kaadhu)`, /history/i.test(reply) && !store.get(`shoptest:${u.num}:recently-viewed`), r.json); }


// --- I. quantity / qty / plus-minus (dec19 23:04 loop) ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "quantity test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:quantity`);
  ck(`app "quantity test cheyu" -> built-in pass (plus/minus stepper+cart qty), nothing created`, /quantity test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json); }
{ const u = freshUser(); const r = await chat(u, "qty test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "qty test cheyu" -> quantity pass`, /quantity test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "plus minus check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "plus minus check cheyyi" -> quantity pass`, /quantity test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["quantity test vaddu", "qty test cheyyaku", "quantity test aapu", "plus minus test aapeyi"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /test cheyyaledhu|test aapesa/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "quantity test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "quantity test aapu" -> test stop only, both kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "qty test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "qty test vaddu" -> decline only, ask+pend kept`, /test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "quantity test cheyu");
  const r = await chat(u, "quantity test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "quantity test status" -> last pass`, /quantity test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "qty test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "qty test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "quantity test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"quantity test feature kavali" -> not a test run`, !/quantity test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:quantity`), r.json); }
{ const u = freshUser(); const r = await chat(u, "cart test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"cart test cheyu" -> still commerce handler (quantity kaadhu)`, /cart test pass/i.test(reply) && !store.get(`shoptest:${u.num}:quantity`), r.json); }
{ const { txt } = await waCase("quantity test cheyu"); ck(`WA quantity test -> built-in pass`, /quantity test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("quantity test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend quantity test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- J. address / profile-edit (dec19 23:19 loop) ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "address test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:address`);
  ck(`app "address test cheyu" -> built-in pass (saved address+profile edit), nothing created`, /address test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json); }
{ const u = freshUser(); const r = await chat(u, "profile edit check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "profile edit check cheyyi" -> address pass`, /address test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "saved address test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "saved address test cheyu" -> address pass`, /address test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "edit profile test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "edit profile test cheyu" -> address pass`, /address test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["address test vaddu", "profile edit test cheyyaku", "address test aapu", "profile edit test aapeyi"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /test cheyyaledhu|test aapesa/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "address test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "address test aapu" -> test stop only, both kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "profile edit test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "profile edit test vaddu" -> decline only, ask+pend kept`, /test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "address test cheyu");
  const r = await chat(u, "address test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "address test status" -> last pass`, /address test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "profile edit test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "profile edit test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "address test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"address test feature kavali" -> not a test run`, !/address test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:address`), r.json); }
{ const u = freshUser(); const r = await chat(u, "cart test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"cart test cheyu" -> still commerce handler (address kaadhu)`, /cart test pass/i.test(reply) && !store.get(`shoptest:${u.num}:address`), r.json); }
{ const u = freshUser(); const r = await chat(u, "checkout test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"checkout test cheyu" -> still commerce handler (address kaadhu)`, /checkout test pass/i.test(reply) && !store.get(`shoptest:${u.num}:address`), r.json); }
{ const u = freshUser(); const r = await chat(u, "quantity test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"quantity test cheyu" -> still quantity (address kaadhu)`, /quantity test pass/i.test(reply) && !store.get(`shoptest:${u.num}:address`), r.json); }
{ const u = freshUser(); const r = await chat(u, "profile test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"profile test cheyu" -> still histprof (shop address kaadhu)`, /profile/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:address`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery address test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery address test cheyu" -> address pass (commerce delivery kaadhu)`, /address test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const { txt } = await waCase("address test cheyu"); ck(`WA address test -> built-in pass`, /address test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("profile edit check cheyyi"); ck(`WA profile edit check -> address pass`, /address test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("address test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend address test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- K. coupon-apply-in-cart (dec19 23:34 loop) ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "coupon apply test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:coupon-apply`);
  ck(`app "coupon apply test cheyu" -> built-in pass (coupon input+apply+discount+remove), nothing created`, /coupon-apply test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json); }
{ const u = freshUser(); const r = await chat(u, "apply coupon check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "apply coupon check cheyyi" -> coupon-apply pass`, /coupon-apply test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon cart test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "coupon cart test cheyu" -> coupon-apply pass`, /coupon-apply test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "cart coupon test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "cart coupon test cheyu" -> coupon-apply pass`, /coupon-apply test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["coupon apply test vaddu", "apply coupon test cheyyaku", "coupon apply test aapu", "coupon cart test aapeyi"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /coupon-apply test (cheyyaledhu|aapesa)/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "coupon apply test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "coupon apply test aapu" -> test stop only, both kept`, /coupon-apply test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "coupon apply test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "coupon apply test vaddu" -> decline only, ask+pend kept`, /coupon-apply test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "coupon apply test cheyu");
  const r = await chat(u, "coupon apply test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "coupon apply test status" -> last pass`, /coupon-apply test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon apply test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "coupon apply test status" -> honest not-run`, /coupon-apply test run cheyyaledhu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon apply test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"coupon apply test feature kavali" -> not a test run`, !/coupon-apply test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"coupon test cheyu" -> still onboard coupon handler (shop coupon-apply kaadhu)`, /coupon test pass/i.test(reply) && !/coupon-apply/i.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const u = freshUser(); const r = await chat(u, "cart test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"cart test cheyu" -> still commerce handler (coupon-apply kaadhu)`, /cart test pass/i.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const u = freshUser(); const r = await chat(u, "checkout test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"checkout test cheyu" -> still commerce handler (coupon-apply kaadhu)`, /checkout test pass/i.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const u = freshUser(); const r = await chat(u, "promo test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"promo test cheyu" -> still promo handler (coupon-apply kaadhu)`, /promo test pass/i.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const u = freshUser(); const r = await chat(u, "discount test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"discount test cheyu" -> still promo discount (coupon-apply kaadhu)`, /discount test pass/i.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const u = freshUser(); const r = await chat(u, "offer test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"offer test cheyu" -> still onboard offer (coupon-apply kaadhu)`, /offer test pass/i.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const u = freshUser(); const r = await chat(u, "quantity test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"quantity test cheyu" -> still quantity (coupon-apply kaadhu)`, /quantity test pass/i.test(reply) && !store.get(`shoptest:${u.num}:coupon-apply`), r.json); }
{ const { txt } = await waCase("coupon apply test cheyu"); ck(`WA coupon apply test -> built-in pass`, /coupon-apply test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("apply coupon check cheyyi"); ck(`WA apply coupon check -> coupon-apply pass`, /coupon-apply test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("coupon apply test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend coupon apply test aapu -> test stop only, both kept`, /coupon-apply test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- L. delivery-slot in checkout (dec19 23:49 loop) ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "delivery slot test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:delivery-slot`);
  ck(`app "delivery slot test cheyu" -> built-in pass (slot picker+selected slot in order), nothing created`, /delivery-slot test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json); }
{ const u = freshUser(); const r = await chat(u, "slot test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "slot test cheyu" -> delivery-slot pass`, /delivery-slot test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery time slot check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "delivery time slot check cheyyi" -> delivery-slot pass`, /delivery-slot test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "checkout slot test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "checkout slot test cheyu" -> delivery-slot pass`, /delivery-slot test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["delivery slot test vaddu", "slot test cheyyaku", "delivery slot test aapu", "slot test aapeyi"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /delivery-slot test (cheyyaledhu|aapesa)/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "delivery slot test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "delivery slot test aapu" -> test stop only, both kept`, /delivery-slot test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "delivery slot test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "delivery slot test vaddu" -> decline only, ask+pend kept`, /delivery-slot test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "delivery slot test cheyu");
  const r = await chat(u, "delivery slot test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "delivery slot test status" -> last pass`, /delivery-slot test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery slot test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "delivery slot test status" -> honest not-run`, /delivery-slot test run cheyyaledhu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery slot test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery slot test feature kavali" -> not a test run`, !/delivery-slot test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:delivery-slot`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery test cheyu" -> still commerce delivery (delivery-slot kaadhu)`, /delivery test pass/i.test(reply) && !/delivery-slot/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-slot`), r.json); }
{ const u = freshUser(); const r = await chat(u, "checkout test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"checkout test cheyu" -> still commerce checkout (delivery-slot kaadhu)`, /checkout test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-slot`), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon apply test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"coupon apply test cheyu" -> still coupon-apply (delivery-slot kaadhu)`, /coupon-apply test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-slot`), r.json); }
{ const u = freshUser(); const r = await chat(u, "address test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"address test cheyu" -> still address (delivery-slot kaadhu)`, /address test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-slot`), r.json); }
{ const { txt } = await waCase("delivery slot test cheyu"); ck(`WA delivery slot test -> built-in pass`, /delivery-slot test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("slot check cheyyi"); ck(`WA slot check -> delivery-slot pass`, /delivery-slot test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("delivery slot test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend delivery slot test aapu -> test stop only, both kept`, /delivery-slot test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- M. payment-method in checkout (dec20 00:04 loop) ---
{ const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, "payment method test cheyu"); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:payment-method`);
  ck(`app "payment method test cheyu" -> built-in pass (payment picker+selected payment in order), nothing paid`, /payment-method test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json); }
{ const u = freshUser(); const r = await chat(u, "checkout payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`app "checkout payment test cheyu" -> payment-method pass`, /payment-method test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment option check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "payment option check cheyyi" -> payment-method pass`, /payment-method test pass/i.test(reply) && noShopSideEffects(), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment method check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`app "payment method check cheyyi" -> payment-method pass`, /payment-method test pass/i.test(reply) && noShopSideEffects(), r.json); }
for (const w of ["payment method test vaddu", "payment method test cheyyaku", "payment method test aapu", "checkout payment test aapeyi"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /payment-method test (cheyyaledhu|aapesa)/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "payment method test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "payment method test aapu" -> test stop only, both kept`, /payment-method test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "payment method test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "payment method test vaddu" -> decline only, ask+pend kept`, /payment-method test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "payment method test cheyu");
  const r = await chat(u, "payment method test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "payment method test status" -> last pass`, /payment-method test: pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment method test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "payment method test status" -> honest not-run`, /payment-method test run cheyyaledhu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment method test feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"payment method test feature kavali" -> not a test run`, !/payment-method test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:payment-method`), r.json); }
{ const u = freshUser(); const r = await chat(u, "payment test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"payment test cheyu" -> still paymail payment (payment-method kaadhu)`, /payment record/i.test(reply) && !/payment-method/i.test(reply) && !store.get(`shoptest:${u.num}:payment-method`), r.json); }
{ const u = freshUser(); const r = await chat(u, "checkout test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"checkout test cheyu" -> still commerce checkout (payment-method kaadhu)`, /checkout test pass/i.test(reply) && !store.get(`shoptest:${u.num}:payment-method`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery slot test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery slot test cheyu" -> still delivery-slot (payment-method kaadhu)`, /delivery-slot test pass/i.test(reply) && !store.get(`shoptest:${u.num}:payment-method`), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon apply test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"coupon apply test cheyu" -> still coupon-apply (payment-method kaadhu)`, /coupon-apply test pass/i.test(reply) && !store.get(`shoptest:${u.num}:payment-method`), r.json); }
{ const { txt } = await waCase("payment method test cheyu"); ck(`WA payment method test -> built-in pass`, /payment-method test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("checkout payment check cheyyi"); ck(`WA checkout payment check -> payment-method pass`, /payment-method test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("payment method test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend payment method test aapu -> test stop only, both kept`, /payment-method test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- N. order-status + cancel-order (dec20 loop) ---
for (const [w, kind] of [["order status test cheyu", "order-status"], ["order tracking check cheyyi", "order-status"], ["order status change test cheyu", "order-status"], ["cancel order test cheyu", "cancel-order"], ["order cancel test cheyu", "cancel-order"], ["cancel order check cheyyi", "cancel-order"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["order status test vaddu", "order-status"], ["order status test aapu", "order-status"], ["cancel order test vaddu", "cancel-order"], ["cancel order test aapu", "cancel-order"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "cancel order test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "cancel order test aapu" -> test stop only, both kept`, /cancel-order test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "order status test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "order status test vaddu" -> decline only, ask+pend kept`, /order-status test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["order status", "order-status"], ["cancel order", "cancel-order"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (order-status/cancel-order kaadhu)`, /order test pass/i.test(reply) && !/order-status|cancel-order/i.test(reply) && !store.get(`shoptest:${u.num}:order-status`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery test cheyu" -> still commerce delivery`, /delivery test pass/i.test(reply) && !store.get(`shoptest:${u.num}:cancel-order`), r.json); }
{ const { txt } = await waCase("order status test cheyu"); ck(`WA order status test -> built-in pass`, /order-status test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("cancel order test cheyu"); ck(`WA cancel order test -> built-in pass`, /cancel-order test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("cancel order test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend cancel order test aapu -> test stop only, both kept`, /cancel-order test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- O. reorder + order-detail (dec20 loop) ---
for (const [w, kind] of [["reorder test cheyu", "reorder"], ["re-order check cheyyi", "reorder"], ["order again test cheyu", "reorder"], ["order detail test cheyu", "order-detail"], ["order details check cheyyi", "order-detail"], ["detail order test cheyu", "order-detail"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["reorder test vaddu", "reorder"], ["reorder test aapu", "reorder"], ["order detail test vaddu", "order-detail"], ["order detail test aapu", "order-detail"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "reorder test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "reorder test aapu" -> test stop only, both kept`, /reorder test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "order detail test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "order detail test vaddu" -> decline only, ask+pend kept`, /order-detail test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["reorder", "reorder"], ["order detail", "order-detail"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (reorder/order-detail kaadhu)`, /order test pass/i.test(reply) && !/reorder|order-detail/i.test(reply) && !store.get(`shoptest:${u.num}:reorder`), r.json); }
{ const u = freshUser(); const r = await chat(u, "order status test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order status test cheyu" -> still order-status (order-detail kaadhu)`, /order-status test pass/i.test(reply) && !store.get(`shoptest:${u.num}:order-detail`), r.json); }
{ const u = freshUser(); const r = await chat(u, "cancel order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"cancel order test cheyu" -> still cancel-order (reorder kaadhu)`, /cancel-order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:reorder`), r.json); }
{ const { txt } = await waCase("reorder test cheyu"); ck(`WA reorder test -> built-in pass`, /reorder test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("order detail test cheyu"); ck(`WA order detail test -> built-in pass`, /order-detail test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("order detail test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend order detail test aapu -> test stop only, both kept`, /order-detail test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- P. order-history + invoice (dec20 loop) ---
for (const [w, kind] of [["order history test cheyu", "order-history"], ["orders history check cheyyi", "order-history"], ["past orders test cheyu", "order-history"], ["invoice test cheyu", "invoice"], ["bill check cheyyi", "invoice"], ["order invoice test cheyu", "invoice"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["order history test vaddu", "order-history"], ["order history test aapu", "order-history"], ["invoice test vaddu", "invoice"], ["invoice test aapu", "invoice"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "invoice test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "invoice test aapu" -> test stop only, both kept`, /invoice test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "order history test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "order history test vaddu" -> decline only, ask+pend kept`, /order-history test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["order history", "order-history"], ["invoice", "invoice"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"history test cheyu" -> still histprof history (order-history kaadhu)`, /history test|history record/i.test(reply) && !/order-history/i.test(reply) && !store.get(`shoptest:${u.num}:order-history`), r.json); }
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (order-history/invoice kaadhu)`, /order test pass/i.test(reply) && !/order-history|invoice/i.test(reply) && !store.get(`shoptest:${u.num}:invoice`), r.json); }
{ const u = freshUser(); const r = await chat(u, "order detail test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order detail test cheyu" -> still order-detail (invoice kaadhu)`, /order-detail test pass/i.test(reply) && !store.get(`shoptest:${u.num}:invoice`), r.json); }
{ const { txt } = await waCase("order history test cheyu"); ck(`WA order history test -> built-in pass`, /order-history test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("invoice test cheyu"); ck(`WA invoice test -> built-in pass`, /invoice test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("invoice test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend invoice test aapu -> test stop only, both kept`, /invoice test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- Q. return/refund + stock (dec20 loop) ---
for (const [w, kind] of [["return test cheyu", "return-refund"], ["refund test cheyu", "return-refund"], ["order return check cheyyi", "return-refund"], ["stock test cheyu", "stock"], ["availability test cheyu", "stock"], ["out of stock test cheyu", "stock"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["return test vaddu", "return-refund"], ["return/refund test aapu", "return-refund"], ["stock test vaddu", "stock"], ["stock test aapu", "stock"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "refund test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "refund test aapu" -> test stop only, both kept`, /return-refund test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "availability test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "availability test vaddu" -> decline only, ask+pend kept`, /stock test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["return", "return-refund"], ["stock", "stock"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (return-refund/stock kaadhu)`, /order test pass/i.test(reply) && !/return-refund|stock test/i.test(reply) && !store.get(`shoptest:${u.num}:stock`), r.json); }
{ const u = freshUser(); const r = await chat(u, "invoice test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"invoice test cheyu" -> still invoice (return-refund kaadhu)`, /invoice test pass/i.test(reply) && !store.get(`shoptest:${u.num}:return-refund`), r.json); }
{ const u = freshUser(); const r = await chat(u, "return feature kavali"); const reply = (r.json && r.json.reply) || "";
  ck(`"return feature kavali" -> not a test run`, !/return-refund test (pass|fail)/i.test(reply) && !store.get(`shoptest:${u.num}:return-refund`), r.json); }
{ const { txt } = await waCase("return test cheyu"); ck(`WA return test -> built-in pass`, /return-refund test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("stock test cheyu"); ck(`WA stock test -> built-in pass`, /stock test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("refund test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend refund test aapu -> test stop only, both kept`, /return-refund test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- R. delivery-tracking (dec20 loop) ---
for (const w of ["delivery tracking test cheyu", "track order test cheyu", "delivery track check cheyyi", "tracking test cheyu", "track delivery test cheyu", "delivery tracking check cheyyi", "tracking check cheyyi"]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:delivery-tracking`);
  ck(`app "${w}" -> delivery-tracking built-in pass, nothing changed`, /delivery-tracking test pass/i.test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const w of ["delivery tracking test vaddu", "tracking test aapu", "track order test vaddu", "delivery track test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, /delivery-tracking test (cheyyaledhu|aapesa)/i.test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "tracking test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "tracking test aapu" -> test stop only, both kept`, /delivery-tracking test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "delivery tracking test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "delivery tracking test vaddu" -> decline only, ask+pend kept`, /delivery-tracking test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); await chat(u, "delivery tracking test cheyu");
  const r = await chat(u, "delivery tracking test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "delivery tracking test status" -> last pass`, /delivery-tracking test: pass/i.test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, "tracking test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "tracking test status" -> honest not-run`, /delivery-tracking test run cheyyaledhu/i.test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, "delivery tracking test feature kavali"); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"delivery tracking test feature kavali" -> not a test run`, !/delivery-tracking test (pass|fail)/i.test(reply3) && !store.get(`shoptest:${u3.num}:delivery-tracking`), r3.json); }
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (delivery-tracking kaadhu)`, /order test pass/i.test(reply) && !/delivery-tracking/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-tracking`), r.json); }
{ const u = freshUser(); const r = await chat(u, "order tracking check cheyyi"); const reply = (r.json && r.json.reply) || "";
  ck(`"order tracking check" -> still order-status (delivery-tracking kaadhu)`, /order-status test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-tracking`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery test cheyu" -> still commerce delivery (delivery-tracking kaadhu)`, /delivery test pass/i.test(reply) && !/delivery-tracking/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-tracking`), r.json); }
{ const u = freshUser(); const r = await chat(u, "cancel order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"cancel order test cheyu" -> still cancel-order (delivery-tracking kaadhu)`, /cancel-order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-tracking`), r.json); }
{ const { txt } = await waCase("delivery tracking test cheyu"); ck(`WA delivery tracking test -> built-in pass`, /delivery-tracking test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("track order test cheyu"); ck(`WA track order test -> built-in pass`, /delivery-tracking test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("tracking test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend tracking test aapu -> test stop only, both kept`, /delivery-tracking test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- S. search-suggestion + store-hours (dec20 loop) ---
for (const [w, kind] of [["search suggestion test cheyu", "search-suggestion"], ["search suggestions check cheyyi", "search-suggestion"], ["suggestion test cheyu", "search-suggestion"], ["autocomplete test cheyu", "search-suggestion"], ["search autocomplete check cheyyi", "search-suggestion"], ["store hours test cheyu", "store-hours"], ["shop hours check cheyyi", "store-hours"], ["opening hours test cheyu", "store-hours"], ["store timing test cheyu", "store-hours"], ["shop timing check cheyyi", "store-hours"], ["hours test cheyu", "store-hours"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["search suggestion test vaddu", "search-suggestion"], ["autocomplete test aapu", "search-suggestion"], ["store hours test vaddu", "store-hours"], ["shop hours test aapu", "store-hours"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "autocomplete test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "autocomplete test aapu" -> test stop only, both kept`, /search-suggestion test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "store hours test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "store hours test vaddu" -> decline only, ask+pend kept`, /store-hours test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["search suggestion", "search-suggestion"], ["store hours", "store-hours"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "search test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"search test cheyu" -> still srchhelp search (search-suggestion kaadhu)`, !/search-suggestion/i.test(reply) && !store.get(`shoptest:${u.num}:search-suggestion`), r.json); }
{ const u = freshUser(); const r = await chat(u, "help test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"help test cheyu" -> still srchhelp help (store-hours kaadhu)`, /help test pass/i.test(reply) && !store.get(`shoptest:${u.num}:store-hours`), r.json); }
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (suggestion/hours kaadhu)`, /order test pass/i.test(reply) && !/search-suggestion|store-hours/i.test(reply) && !store.get(`shoptest:${u.num}:store-hours`), r.json); }
{ const u = freshUser(); const r = await chat(u, "filter test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"filter test cheyu" -> still shop filter (search-suggestion kaadhu)`, /filter test pass/i.test(reply) && !store.get(`shoptest:${u.num}:search-suggestion`), r.json); }
{ const { txt } = await waCase("search suggestion test cheyu"); ck(`WA search suggestion test -> built-in pass`, /search-suggestion test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("store hours test cheyu"); ck(`WA store hours test -> built-in pass`, /store-hours test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("autocomplete test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend autocomplete test aapu -> test stop only, both kept`, /search-suggestion test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- T. store-location + delivery-area (dec20 loop) ---
for (const [w, kind] of [["store location test cheyu", "store-location"], ["shop location check cheyyi", "store-location"], ["store address test cheyu", "store-location"], ["shop address check cheyyi", "store-location"], ["location test cheyu", "store-location"], ["delivery area test cheyu", "delivery-area"], ["service area check cheyyi", "delivery-area"], ["delivery areas test cheyu", "delivery-area"], ["serviceable area test cheyu", "delivery-area"], ["pincode check test cheyu", "delivery-area"], ["area test cheyu", "delivery-area"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["store location test vaddu", "store-location"], ["shop location test aapu", "store-location"], ["delivery area test vaddu", "delivery-area"], ["service area test aapu", "delivery-area"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "delivery area test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "delivery area test aapu" -> test stop only, both kept`, /delivery-area test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "store location test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "store location test vaddu" -> decline only, ask+pend kept`, /store-location test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["store location", "store-location"], ["delivery area", "delivery-area"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "address test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"address test cheyu" -> still shop address (store-location kaadhu)`, /address test pass/i.test(reply) && !store.get(`shoptest:${u.num}:store-location`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery test cheyu" -> still commerce delivery (delivery-area kaadhu)`, /delivery test pass/i.test(reply) && !/delivery-area/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-area`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery tracking test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery tracking test cheyu" -> still delivery-tracking (delivery-area kaadhu)`, /delivery-tracking test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-area`), r.json); }
{ const u = freshUser(); const r = await chat(u, "store hours test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"store hours test cheyu" -> still store-hours (store-location kaadhu)`, /store-hours test pass/i.test(reply) && !store.get(`shoptest:${u.num}:store-location`), r.json); }
{ const { txt } = await waCase("store location test cheyu"); ck(`WA store location test -> built-in pass`, /store-location test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("delivery area test cheyu"); ck(`WA delivery area test -> built-in pass`, /delivery-area test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("service area test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend service area test aapu -> test stop only, both kept`, /delivery-area test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- U. contact/call-store + share-store (dec20 loop) ---
for (const [w, kind] of [["store contact test cheyu", "contact"], ["shop contact check cheyyi", "contact"], ["call store test cheyu", "contact"], ["call shop check cheyyi", "contact"], ["contact store test cheyu", "contact"], ["share store test cheyu", "share-store"], ["share shop check cheyyi", "share-store"], ["store share test cheyu", "share-store"], ["shop share check cheyyi", "share-store"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["store contact test vaddu", "contact"], ["call store test aapu", "contact"], ["share store test vaddu", "share-store"], ["shop share test aapu", "share-store"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "share store test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "share store test aapu" -> test stop only, both kept`, /share-store test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "store contact test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "store contact test vaddu" -> decline only, ask+pend kept`, /contact test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["store contact", "contact"], ["share store", "share-store"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "contact test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"contact test cheyu" -> still legal contact (shop contact kaadhu)`, reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:contact`), r.json); }
{ const u = freshUser(); const r = await chat(u, "share test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"share test cheyu" -> still dlshare share (share-store kaadhu)`, reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:share-store`), r.json); }
{ const u = freshUser(); const r = await chat(u, "store location test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"store location test cheyu" -> still store-location (contact kaadhu)`, /store-location test pass/i.test(reply) && !store.get(`shoptest:${u.num}:contact`), r.json); }
{ const { txt } = await waCase("store contact test cheyu"); ck(`WA store contact test -> built-in pass`, /contact test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("share store test cheyu"); ck(`WA share store test -> built-in pass`, /share-store test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("call store test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend call store test aapu -> test stop only, both kept`, /contact test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- V. compare products + loyalty points (dec20 loop) ---
for (const [w, kind] of [["compare test cheyu", "compare"], ["compare products check cheyyi", "compare"], ["product compare test cheyu", "compare"], ["compare items check cheyyi", "compare"], ["loyalty test cheyu", "loyalty"], ["loyalty points check cheyyi", "loyalty"], ["points test cheyu", "loyalty"], ["points check cheyyi", "loyalty"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["compare test vaddu", "compare"], ["compare products test aapu", "compare"], ["loyalty test vaddu", "loyalty"], ["points test aapu", "loyalty"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "points test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "points test aapu" -> test stop only, both kept`, /loyalty test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "compare test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "compare test vaddu" -> decline only, ask+pend kept`, /compare test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["compare", "compare"], ["loyalty", "loyalty"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "reward test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"reward test cheyu" -> still promo reward (loyalty kaadhu)`, !store.get(`shoptest:${u.num}:loyalty`), r.json); }
{ const u = freshUser(); const r = await chat(u, "product test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"product test cheyu" -> still menu product (compare kaadhu)`, /product test pass/i.test(reply) && !store.get(`shoptest:${u.num}:compare`), r.json); }
{ const u = freshUser(); const r = await chat(u, "price test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"price test cheyu" -> still menu price (compare/loyalty kaadhu)`, /price test pass/i.test(reply) && !store.get(`shoptest:${u.num}:compare`) && !store.get(`shoptest:${u.num}:loyalty`), r.json); }
{ const { txt } = await waCase("compare products test cheyu"); ck(`WA compare products test -> built-in pass`, /compare test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("loyalty points test cheyu"); ck(`WA loyalty points test -> built-in pass`, /loyalty test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("compare test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend compare test aapu -> test stop only, both kept`, /compare test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- W. gift-card + membership (dec20 loop) ---
for (const [w, kind] of [["gift card test cheyu", "gift-card"], ["giftcard check cheyyi", "gift-card"], ["gift cards test cheyu", "gift-card"], ["gift card balance check cheyyi", "gift-card"], ["membership test cheyu", "membership"], ["membership plan test cheyu", "membership"], ["premium membership check cheyyi", "membership"], ["member plan test cheyu", "membership"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["gift card test vaddu", "gift-card"], ["giftcard test aapeyi", "gift-card"], ["membership test aapu", "membership"], ["membership plan test vaddu", "membership"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "gift card test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "gift card test aapu" -> test stop only, both kept`, /gift-card test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "membership test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "membership test vaddu" -> decline only, ask+pend kept`, /membership test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["gift card", "gift-card"], ["membership", "membership"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "card test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"card test cheyu" -> not shop gift-card (plain card neighbour kept)`, !/gift-card test (pass|fail)/.test(reply) && !store.get(`shoptest:${u.num}:gift-card`), r.json); }
{ const u = freshUser(); const r = await chat(u, "plan test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"plan test cheyu" -> still remplan plan (membership kaadhu)`, /plan/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:membership`), r.json); }
{ const u = freshUser(); const r = await chat(u, "premium test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"premium test cheyu" -> still remplan premium (membership kaadhu)`, /premium/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:membership`), r.json); }
{ const u = freshUser(); const r = await chat(u, "loyalty test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"loyalty test cheyu" -> still loyalty (membership/gift-card kaadhu)`, /loyalty test pass/i.test(reply) && !store.get(`shoptest:${u.num}:membership`) && !store.get(`shoptest:${u.num}:gift-card`), r.json); }
{ const u = freshUser(); const r = await chat(u, "coupon test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"coupon test cheyu" -> still onboard coupon (gift-card kaadhu)`, /coupon test pass/i.test(reply) && !store.get(`shoptest:${u.num}:gift-card`), r.json); }
{ const { txt } = await waCase("gift card test cheyu"); ck(`WA gift card test -> built-in pass`, /gift-card test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("membership plan test cheyu"); ck(`WA membership plan test -> built-in pass`, /membership test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("membership test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend membership test aapu -> test stop only, both kept`, /membership test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- X. flash-sale/deals + wallet (dec20 loop) ---
for (const [w, kind] of [["flash sale test cheyu", "flash-sale"], ["flash-sale check cheyyi", "flash-sale"], ["deals test cheyu", "flash-sale"], ["deal test cheyu", "flash-sale"], ["sale test cheyu", "flash-sale"], ["flash sale discount test cheyu", "flash-sale"], ["flash sale offer test cheyu", "flash-sale"], ["wallet test cheyu", "wallet"], ["wallet balance check cheyyi", "wallet"], ["wallet check cheyyi", "wallet"], ["add money wallet test cheyu", "wallet"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["flash sale test vaddu", "flash-sale"], ["deals test aapeyi", "flash-sale"], ["wallet test aapu", "wallet"], ["wallet test vaddu", "wallet"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "flash sale test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "flash sale test aapu" -> test stop only, both kept`, /flash-sale test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "wallet test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "wallet test vaddu" -> decline only, ask+pend kept`, /wallet test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["flash sale", "flash-sale"], ["wallet", "wallet"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "balance test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"balance test cheyu" -> still paymail balance (wallet kaadhu)`, /balance test pass/i.test(reply) && !store.get(`shoptest:${u.num}:wallet`), r.json); }
{ const u = freshUser(); const r = await chat(u, "discount test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"discount test cheyu" -> still promo discount (flash-sale kaadhu)`, /discount/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:flash-sale`), r.json); }
{ const u = freshUser(); const r = await chat(u, "offer test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"offer test cheyu" -> still onboard offer (flash-sale kaadhu)`, /offer/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:flash-sale`), r.json); }
{ const u = freshUser(); const r = await chat(u, "gift card test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"gift card test cheyu" -> still gift-card (wallet kaadhu)`, /gift-card test pass/i.test(reply) && !store.get(`shoptest:${u.num}:wallet`), r.json); }
{ const { txt } = await waCase("flash sale test cheyu"); ck(`WA flash sale test -> built-in pass`, /flash-sale test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("wallet test cheyu"); ck(`WA wallet test -> built-in pass`, /wallet test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("wallet test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend wallet test aapu -> test stop only, both kept`, /wallet test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- Y. notify-me/price-drop + subscription/subscribe&save (dec20 loop) ---
for (const [w, kind] of [["notify me test cheyu", "notify"], ["notify-me check cheyyi", "notify"], ["price drop alert test cheyu", "notify"], ["price-drop test cheyu", "notify"], ["back in stock notify test cheyu", "notify"], ["notify notification test cheyu", "notify"], ["subscription test cheyu", "subscription"], ["subscribe and save test cheyu", "subscription"], ["subscribe & save check cheyyi", "subscription"], ["auto reorder test cheyu", "subscription"], ["subscription plan test cheyu", "subscription"], ["premium subscription test cheyu", "subscription"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["notify me test vaddu", "notify"], ["price drop test aapeyi", "notify"], ["subscription test aapu", "subscription"], ["subscribe and save test vaddu", "subscription"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "notify me test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "notify me test aapu" -> test stop only, both kept`, /notify test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "subscription test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "subscription test vaddu" -> decline only, ask+pend kept`, /subscription test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["notify me", "notify"], ["subscription", "subscription"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "notification test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"notification test cheyu" -> still memnotif notification (notify kaadhu)`, /notification/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:notify`), r.json); }
{ const u = freshUser(); const r = await chat(u, "plan test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"plan test cheyu" -> still remplan plan (subscription kaadhu)`, /plan/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:subscription`), r.json); }
{ const u = freshUser(); const r = await chat(u, "premium test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"premium test cheyu" -> still remplan premium (subscription kaadhu)`, /premium/i.test(reply) && reply.trim() !== "Sare." && !store.get(`shoptest:${u.num}:subscription`), r.json); }
{ const u = freshUser(); const r = await chat(u, "price test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"price test cheyu" -> still menu price (notify kaadhu)`, /price test pass/i.test(reply) && !store.get(`shoptest:${u.num}:notify`), r.json); }
{ const u = freshUser(); const r = await chat(u, "stock test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"stock test cheyu" -> still shop stock (notify kaadhu)`, /stock test pass/i.test(reply) && !store.get(`shoptest:${u.num}:notify`), r.json); }
{ const u = freshUser(); const r = await chat(u, "reorder test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"reorder test cheyu" -> still shop reorder (subscription kaadhu)`, /reorder test pass/i.test(reply) && !store.get(`shoptest:${u.num}:subscription`), r.json); }
{ const { txt } = await waCase("notify me test cheyu"); ck(`WA notify me test -> built-in pass`, /notify test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("subscription test cheyu"); ck(`WA subscription test -> built-in pass`, /subscription test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("subscription test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend subscription test aapu -> test stop only, both kept`, /subscription test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- Z. express-delivery/same-day + gift-wrap/greeting (dec20 loop) ---
for (const [w, kind] of [["express delivery test cheyu", "express-delivery"], ["express-delivery check cheyyi", "express-delivery"], ["same day delivery test cheyu", "express-delivery"], ["same-day test cheyu", "express-delivery"], ["fast delivery test cheyu", "express-delivery"], ["express test cheyu", "express-delivery"], ["express delivery slot test cheyu", "express-delivery"], ["gift wrap test cheyu", "gift-wrap"], ["gift-wrap check cheyyi", "gift-wrap"], ["wrap test cheyu", "gift-wrap"], ["gift test cheyu", "gift-wrap"], ["greeting message test cheyu", "gift-wrap"], ["gift message test cheyu", "gift-message"], ["greeting card test cheyu", "gift-wrap"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["express delivery test vaddu", "express-delivery"], ["same day delivery test aapeyi", "express-delivery"], ["gift wrap test aapu", "gift-wrap"], ["greeting message test vaddu", "gift-wrap"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "express delivery test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "express delivery test aapu" -> test stop only, both kept`, /express-delivery test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "gift wrap test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "gift wrap test vaddu" -> decline only, ask+pend kept`, /gift-wrap test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["express delivery", "express-delivery"], ["gift wrap", "gift-wrap"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery test cheyu" -> still commerce delivery (express kaadhu)`, /delivery test pass/i.test(reply) && !store.get(`shoptest:${u.num}:express-delivery`), r.json); }
{ const u = freshUser(); const r = await chat(u, "gift card test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"gift card test cheyu" -> still gift-card (gift-wrap kaadhu)`, /gift-card test pass/i.test(reply) && !store.get(`shoptest:${u.num}:gift-wrap`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery slot test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery slot test cheyu" -> still delivery-slot (express kaadhu)`, /delivery-slot test pass/i.test(reply) && !store.get(`shoptest:${u.num}:express-delivery`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery area test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"delivery area test cheyu" -> still delivery-area (express kaadhu)`, /delivery-area test pass/i.test(reply) && !store.get(`shoptest:${u.num}:express-delivery`), r.json); }
{ const { txt } = await waCase("express delivery test cheyu"); ck(`WA express delivery test -> built-in pass`, /express-delivery test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("gift wrap test cheyu"); ck(`WA gift wrap test -> built-in pass`, /gift-wrap test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("gift wrap test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend gift wrap test aapu -> test stop only, both kept`, /gift-wrap test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- AA. pre-order/advance + bulk/wholesale order (dec20 loop) ---
for (const [w, kind] of [["pre-order test cheyu", "pre-order"], ["preorder check cheyyi", "pre-order"], ["pre order test cheyu", "pre-order"], ["advance order test cheyu", "pre-order"], ["advance booking test cheyu", "pre-order"], ["bulk order test cheyu", "bulk-order"], ["bulk-order check cheyyi", "bulk-order"], ["bulk test cheyu", "bulk-order"], ["wholesale order test cheyu", "bulk-order"], ["wholesale test cheyu", "bulk-order"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["pre-order test vaddu", "pre-order"], ["advance order test aapeyi", "pre-order"], ["bulk order test aapu", "bulk-order"], ["wholesale test vaddu", "bulk-order"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "pre-order test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "pre-order test aapu" -> test stop only, both kept`, /pre-order test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "bulk order test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "bulk order test vaddu" -> decline only, ask+pend kept`, /bulk-order test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["pre-order", "pre-order"], ["bulk order", "bulk-order"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (pre/bulk kaadhu)`, /order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:pre-order`) && !store.get(`shoptest:${u.num}:bulk-order`), r.json); }
{ const u = freshUser(); const r = await chat(u, "order status test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order status test cheyu" -> still order-status (pre/bulk kaadhu)`, /order-status test pass/i.test(reply) && !store.get(`shoptest:${u.num}:pre-order`), r.json); }
{ const u = freshUser(); const r = await chat(u, "quantity test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"quantity test cheyu" -> still quantity (bulk kaadhu)`, /quantity test pass/i.test(reply) && !store.get(`shoptest:${u.num}:bulk-order`), r.json); }
{ const { txt } = await waCase("pre-order test cheyu"); ck(`WA pre-order test -> built-in pass`, /pre-order test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("bulk order test cheyu"); ck(`WA bulk order test -> built-in pass`, /bulk-order test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("bulk order test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend bulk order test aapu -> test stop only, both kept`, /bulk-order test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- AB. size-guide/size chart + try-at-home/home trial (dec20 loop) ---
for (const [w, kind] of [["size-guide test cheyu", "size-guide"], ["size guide check cheyyi", "size-guide"], ["size chart test cheyu", "size-guide"], ["size-chart check cheyyi", "size-guide"], ["try-at-home test cheyu", "try-at-home"], ["try at home check cheyyi", "try-at-home"], ["home trial test cheyu", "try-at-home"], ["try home test cheyu", "try-at-home"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["size guide test vaddu", "size-guide"], ["size chart test aapeyi", "size-guide"], ["try at home test aapu", "try-at-home"], ["home trial test vaddu", "try-at-home"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "size guide test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "size guide test aapu" -> test stop only, both kept`, /size-guide test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "home trial test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "home trial test vaddu" -> decline only, ask+pend kept`, /try-at-home test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["size guide", "size-guide"], ["try at home", "try-at-home"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (size/try kaadhu)`, /order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:size-guide`) && !store.get(`shoptest:${u.num}:try-at-home`), r.json); }
{ const u = freshUser(); const r = await chat(u, "size test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "size test cheyu" -> size-guide kaadhu`, !/size-guide test pass/i.test(reply) && !store.get(`shoptest:${u.num}:size-guide`), r.json); }
{ const u = freshUser(); const r = await chat(u, "trial test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "trial test cheyu" -> try-at-home kaadhu`, !/try-at-home test pass/i.test(reply) && !store.get(`shoptest:${u.num}:try-at-home`), r.json); }
{ const { txt } = await waCase("size chart test cheyu"); ck(`WA size chart test -> built-in pass`, /size-guide test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("home trial test cheyu"); ck(`WA home trial test -> built-in pass`, /try-at-home test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("try at home test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend try at home test aapu -> test stop only, both kept`, /try-at-home test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AC. warranty + installation (dec20 loop) ---
for (const [w, kind] of [["warranty test cheyu", "warranty"], ["warranty check cheyyi", "warranty"], ["extended warranty test cheyu", "warranty"], ["warranty card test cheyu", "warranty"], ["installation test cheyu", "installation"], ["installation check cheyyi", "installation"], ["home installation test cheyu", "installation"], ["installation service test cheyu", "installation"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["warranty test vaddu", "warranty"], ["warranty test aapeyi", "warranty"], ["installation test aapu", "installation"], ["installation test vaddu", "installation"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "warranty test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "warranty test aapu" -> test stop only, both kept`, /warranty test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "installation test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "installation test vaddu" -> decline only, ask+pend kept`, /installation test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["warranty", "warranty"], ["installation", "installation"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (warranty/installation kaadhu)`, /order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:warranty`) && !store.get(`shoptest:${u.num}:installation`), r.json); }
{ const u = freshUser(); const r = await chat(u, "guarantee test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "guarantee test cheyu" -> warranty kaadhu`, !/warranty test pass/i.test(reply) && !store.get(`shoptest:${u.num}:warranty`), r.json); }
{ const u = freshUser(); const r = await chat(u, "install test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "install test cheyu" -> installation kaadhu`, !/installation test pass/i.test(reply) && !store.get(`shoptest:${u.num}:installation`), r.json); }
{ const { txt } = await waCase("warranty test cheyu"); ck(`WA warranty test -> built-in pass`, /warranty test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("installation test cheyu"); ck(`WA installation test -> built-in pass`, /installation test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("installation test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend installation test aapu -> test stop only, both kept`, /installation test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AD. exchange + EMI/installment (dec20 loop) ---
for (const [w, kind] of [["exchange test cheyu", "exchange"], ["exchange check cheyyi", "exchange"], ["old item exchange test cheyu", "exchange"], ["exchange offer test cheyu", "exchange"], ["emi payment test cheyu", "emi"], ["emi option test cheyu", "emi"], ["installment test cheyu", "emi"], ["monthly installment test cheyu", "emi"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["exchange test vaddu", "exchange"], ["exchange test aapeyi", "exchange"], ["emi payment test aapu", "emi"], ["installment test vaddu", "emi"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "exchange test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "exchange test aapu" -> test stop only, both kept`, /exchange test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "installment test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "installment test vaddu" -> decline only, ask+pend kept`, /emi test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["exchange", "exchange"], ["emi payment", "emi"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"order test cheyu" -> still commerce order (exchange/emi kaadhu)`, /order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:exchange`) && !store.get(`shoptest:${u.num}:emi`), r.json); }
{ const u = freshUser(); const r = await chat(u, "emi test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "emi test cheyu" (Telugu emi=what) -> emi kaadhu`, !/emi test pass/i.test(reply) && !store.get(`shoptest:${u.num}:emi`), r.json); }
{ const u = freshUser(); const r = await chat(u, "old test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "old test cheyu" -> exchange kaadhu`, !/exchange test pass/i.test(reply) && !store.get(`shoptest:${u.num}:exchange`), r.json); }
{ const { txt } = await waCase("exchange test cheyu"); ck(`WA exchange test -> built-in pass`, /exchange test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("installment test cheyu"); ck(`WA installment test -> built-in pass`, /emi test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("exchange test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend exchange test aapu -> test stop only, both kept`, /exchange test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AE. cash-on-delivery (COD) + price-match (dec20 loop) ---
for (const [w, kind] of [["cod test cheyu", "cod"], ["cash on delivery test cheyu", "cod"], ["cod payment test cheyu", "cod"], ["cod option test cheyu", "cod"], ["price match test cheyu", "price-match"], ["price-match check cheyyi", "price-match"], ["competitor price test cheyu", "price-match"], ["price match offer test cheyu", "price-match"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["cod test vaddu", "cod"], ["cash on delivery test aapeyi", "cod"], ["price match test aapu", "price-match"], ["competitor price test vaddu", "price-match"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "cod test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "cod test aapu" -> test stop only, both kept`, /cod test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "price match test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "price match test vaddu" -> decline only, ask+pend kept`, /price-match test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["cod", "cod"], ["price match", "price-match"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "cash test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "cash test cheyu" -> cod kaadhu`, !/cod test pass/i.test(reply) && !store.get(`shoptest:${u.num}:cod`), r.json); }
{ const u = freshUser(); const r = await chat(u, "price test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "price test cheyu" -> still menu price (price-match kaadhu)`, /price test pass/i.test(reply) && !store.get(`shoptest:${u.num}:price-match`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "delivery test cheyu" -> still commerce delivery (cod kaadhu)`, /delivery test pass/i.test(reply) && !store.get(`shoptest:${u.num}:cod`), r.json); }
{ const u = freshUser(); const r = await chat(u, "match test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "match test cheyu" -> price-match kaadhu`, !/price-match test pass/i.test(reply) && !store.get(`shoptest:${u.num}:price-match`), r.json); }
{ const { txt } = await waCase("cash on delivery test cheyu"); ck(`WA cash on delivery test -> built-in pass`, /cod test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("price match test cheyu"); ck(`WA price match test -> built-in pass`, /price-match test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("price match test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend price match test aapu -> test stop only, both kept`, /price-match test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AF. store-pickup + reserve-in-store (dec20 loop) ---
for (const [w, kind] of [["store pickup test cheyu", "store-pickup"], ["pickup in store test cheyu", "store-pickup"], ["store pickup option test cheyu", "store-pickup"], ["pickup from store check cheyyi", "store-pickup"], ["reserve in store test cheyu", "reserve-in-store"], ["reserve-in-store check cheyyi", "reserve-in-store"], ["hold in store test cheyu", "reserve-in-store"], ["reserve item in store test cheyu", "reserve-in-store"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["store pickup test vaddu", "store-pickup"], ["pickup in store test aapeyi", "store-pickup"], ["reserve in store test aapu", "reserve-in-store"], ["hold in store test vaddu", "reserve-in-store"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "store pickup test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "store pickup test aapu" -> test stop only, both kept`, /store-pickup test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "reserve in store test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "reserve in store test vaddu" -> decline only, ask+pend kept`, /reserve-in-store test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["store pickup", "store-pickup"], ["reserve in store", "reserve-in-store"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "pickup test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "pickup test cheyu" -> store-pickup kaadhu`, !/store-pickup test pass/i.test(reply) && !store.get(`shoptest:${u.num}:store-pickup`), r.json); }
{ const u = freshUser(); const r = await chat(u, "reserve test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "reserve test cheyu" -> reserve-in-store kaadhu`, !/reserve-in-store test pass/i.test(reply) && !store.get(`shoptest:${u.num}:reserve-in-store`), r.json); }
{ const u = freshUser(); const r = await chat(u, "store test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "store test cheyu" -> store-pickup/reserve kaadhu`, !/(store-pickup|reserve-in-store) test pass/i.test(reply) && !store.get(`shoptest:${u.num}:store-pickup`) && !store.get(`shoptest:${u.num}:reserve-in-store`), r.json); }
{ const u = freshUser(); const r = await chat(u, "hold test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "hold test cheyu" -> reserve-in-store kaadhu`, !/reserve-in-store test pass/i.test(reply) && !store.get(`shoptest:${u.num}:reserve-in-store`), r.json); }
{ const { txt } = await waCase("store pickup test cheyu"); ck(`WA store pickup test -> built-in pass`, /store-pickup test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("reserve in store test cheyu"); ck(`WA reserve in store test -> built-in pass`, /reserve-in-store test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("reserve in store test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend reserve in store test aapu -> test stop only, both kept`, /reserve-in-store test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }



// --- AG. open-box delivery + buy-now-pay-later (dec20 loop) ---
for (const [w, kind] of [["open box delivery test cheyu", "open-box"], ["open-box check cheyyi", "open-box"], ["open box delivery option test cheyu", "open-box"], ["open the box delivery test cheyu", "open-box"], ["buy now pay later test cheyu", "pay-later"], ["pay later option test cheyu", "pay-later"], ["buy now pay later check cheyyi", "pay-later"], ["pay-later test cheyu", "pay-later"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["open box delivery test vaddu", "open-box"], ["open box test aapeyi", "open-box"], ["buy now pay later test aapu", "pay-later"], ["pay later test vaddu", "pay-later"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "open box delivery test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "open box delivery test aapu" -> test stop only, both kept`, /open-box test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "buy now pay later test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "buy now pay later test vaddu" -> decline only, ask+pend kept`, /pay-later test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["open box delivery", "open-box"], ["buy now pay later", "pay-later"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "open test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "open test cheyu" -> open-box kaadhu`, !/open-box test pass/i.test(reply) && !store.get(`shoptest:${u.num}:open-box`), r.json); }
{ const u = freshUser(); const r = await chat(u, "box test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "box test cheyu" -> open-box kaadhu`, !/open-box test pass/i.test(reply) && !store.get(`shoptest:${u.num}:open-box`), r.json); }
{ const u = freshUser(); const r = await chat(u, "pay test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "pay test cheyu" -> pay-later kaadhu`, !/pay-later test pass/i.test(reply) && !store.get(`shoptest:${u.num}:pay-later`), r.json); }
{ const u = freshUser(); const r = await chat(u, "later test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "later test cheyu" -> pay-later kaadhu`, !/pay-later test pass/i.test(reply) && !store.get(`shoptest:${u.num}:pay-later`), r.json); }
{ const { txt } = await waCase("open box delivery test cheyu"); ck(`WA open box delivery test -> built-in pass`, /open-box test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("buy now pay later test cheyu"); ck(`WA buy now pay later test -> built-in pass`, /pay-later test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("buy now pay later test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend buy now pay later test aapu -> test stop only, both kept`, /pay-later test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }



// --- AH. delivery instructions + gift message (dec20 loop) ---
for (const [w, kind] of [["delivery instructions test cheyu", "delivery-instructions"], ["delivery-instructions check cheyyi", "delivery-instructions"], ["leave at door test cheyu", "delivery-instructions"], ["ring the bell test cheyu", "delivery-instructions"], ["gift message test cheyu", "gift-message"], ["gift-message check cheyyi", "gift-message"], ["gift note test cheyu", "gift-message"], ["gift message option test cheyu", "gift-message"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["delivery instructions test vaddu", "delivery-instructions"], ["leave at door test aapeyi", "delivery-instructions"], ["gift message test aapu", "gift-message"], ["gift note test vaddu", "gift-message"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "delivery instructions test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "delivery instructions test aapu" -> test stop only, both kept`, /delivery-instructions test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "gift message test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "gift message test vaddu" -> decline only, ask+pend kept`, /gift-message test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["delivery instructions", "delivery-instructions"], ["gift message", "gift-message"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "delivery test cheyu" -> delivery-instructions kaadhu`, !/delivery-instructions test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-instructions`), r.json); }
{ const u = freshUser(); const r = await chat(u, "door test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "door test cheyu" -> delivery-instructions kaadhu`, !/delivery-instructions test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-instructions`), r.json); }
{ const u = freshUser(); const r = await chat(u, "gift test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "gift test cheyu" -> gift-message kaadhu`, !/gift-message test pass/i.test(reply) && !store.get(`shoptest:${u.num}:gift-message`), r.json); }
{ const u = freshUser(); const r = await chat(u, "message test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "message test cheyu" -> gift-message kaadhu`, !/gift-message test pass/i.test(reply) && !store.get(`shoptest:${u.num}:gift-message`), r.json); }
{ const { txt } = await waCase("delivery instructions test cheyu"); ck(`WA delivery instructions test -> built-in pass`, /delivery-instructions test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("gift message test cheyu"); ck(`WA gift message test -> built-in pass`, /gift-message test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("gift message test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend gift message test aapu -> test stop only, both kept`, /gift-message test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }



// --- AI. scheduled delivery date + delivery tip (dec20 loop) ---
for (const [w, kind] of [["scheduled delivery date test cheyu", "scheduled-delivery-date"], ["scheduled-delivery-date check cheyyi", "scheduled-delivery-date"], ["delivery date schedule test cheyu", "scheduled-delivery-date"], ["schedule delivery test cheyu", "scheduled-delivery-date"], ["delivery tip test cheyu", "delivery-tip"], ["delivery-tip check cheyyi", "delivery-tip"], ["tip for delivery test cheyu", "delivery-tip"], ["rider tip test cheyu", "delivery-tip"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["scheduled delivery date test vaddu", "scheduled-delivery-date"], ["schedule delivery test aapeyi", "scheduled-delivery-date"], ["delivery tip test aapu", "delivery-tip"], ["rider tip test vaddu", "delivery-tip"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "scheduled delivery date test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "scheduled delivery date test aapu" -> test stop only, both kept`, /scheduled-delivery-date test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "delivery tip test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "delivery tip test vaddu" -> decline only, ask+pend kept`, /delivery-tip test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["scheduled delivery date", "scheduled-delivery-date"], ["delivery tip", "delivery-tip"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "date test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "date test cheyu" -> scheduled-delivery-date kaadhu`, !/scheduled-delivery-date test pass/i.test(reply) && !store.get(`shoptest:${u.num}:scheduled-delivery-date`), r.json); }
{ const u = freshUser(); const r = await chat(u, "schedule test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "schedule test cheyu" -> scheduled-delivery-date kaadhu`, !/scheduled-delivery-date test pass/i.test(reply) && !store.get(`shoptest:${u.num}:scheduled-delivery-date`), r.json); }
{ const u = freshUser(); const r = await chat(u, "tip test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "tip test cheyu" -> delivery-tip kaadhu`, !/delivery-tip test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-tip`), r.json); }
{ const u = freshUser(); const r = await chat(u, "rider test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "rider test cheyu" -> delivery-tip kaadhu`, !/delivery-tip test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-tip`), r.json); }
{ const { txt } = await waCase("scheduled delivery date test cheyu"); ck(`WA scheduled delivery date test -> built-in pass`, /scheduled-delivery-date test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("delivery tip test cheyu"); ck(`WA delivery tip test -> built-in pass`, /delivery-tip test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("delivery tip test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend delivery tip test aapu -> test stop only, both kept`, /delivery-tip test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AJ. default address + ask seller (dec20 loop) ---
for (const [w, kind] of [["default address test cheyu", "default-address"], ["default-address check cheyyi", "default-address"], ["multiple addresses test cheyu", "default-address"], ["set default address test cheyu", "default-address"], ["ask seller test cheyu", "ask-seller"], ["ask-seller check cheyyi", "ask-seller"], ["product question test cheyu", "ask-seller"], ["question for seller test cheyu", "ask-seller"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["default address test vaddu", "default-address"], ["multiple addresses test aapeyi", "default-address"], ["ask seller test aapu", "ask-seller"], ["product question test vaddu", "ask-seller"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "default address test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "default address test aapu" -> test stop only, both kept`, /default-address test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "ask seller test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "ask seller test vaddu" -> decline only, ask+pend kept`, /ask-seller test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["default address", "default-address"], ["ask seller", "ask-seller"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "default test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "default test cheyu" -> default-address kaadhu`, !/default-address test pass/i.test(reply) && !store.get(`shoptest:${u.num}:default-address`), r.json); }
{ const u = freshUser(); const r = await chat(u, "seller test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "seller test cheyu" -> ask-seller kaadhu`, !/ask-seller test pass/i.test(reply) && !store.get(`shoptest:${u.num}:ask-seller`), r.json); }
{ const u = freshUser(); const r = await chat(u, "question test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "question test cheyu" -> ask-seller kaadhu`, !/ask-seller test pass/i.test(reply) && !store.get(`shoptest:${u.num}:ask-seller`), r.json); }
{ const { txt } = await waCase("default address test cheyu"); ck(`WA default address test -> built-in pass`, /default-address test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("ask seller test cheyu"); ck(`WA ask seller test -> built-in pass`, /ask-seller test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("ask seller test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend ask seller test aapu -> test stop only, both kept`, /ask-seller test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AK. bundle offer + save for later (dec20 loop) ---
for (const [w, kind] of [["bundle offer test cheyu", "bundle-offer"], ["bundle-offer check cheyyi", "bundle-offer"], ["combo offer test cheyu", "bundle-offer"], ["bundle deal test cheyu", "bundle-offer"], ["save for later test cheyu", "save-for-later"], ["save-for-later check cheyyi", "save-for-later"], ["save item for later test cheyu", "save-for-later"], ["save later test cheyu", "save-for-later"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["bundle offer test vaddu", "bundle-offer"], ["combo offer test aapeyi", "bundle-offer"], ["save for later test aapu", "save-for-later"], ["save-for-later test vaddu", "save-for-later"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "bundle offer test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "bundle offer test aapu" -> test stop only, both kept`, /bundle-offer test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "save for later test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "save for later test vaddu" -> decline only, ask+pend kept`, /save-for-later test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["bundle offer", "bundle-offer"], ["save for later", "save-for-later"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "bundle test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "bundle test cheyu" -> bundle-offer kaadhu`, !/bundle-offer test pass/i.test(reply) && !store.get(`shoptest:${u.num}:bundle-offer`), r.json); }
{ const u = freshUser(); const r = await chat(u, "offer test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "offer test cheyu" -> bundle-offer kaadhu`, !/bundle-offer test pass/i.test(reply) && !store.get(`shoptest:${u.num}:bundle-offer`), r.json); }
{ const u = freshUser(); const r = await chat(u, "later test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "later test cheyu" -> save-for-later kaadhu`, !/save-for-later test pass/i.test(reply) && !store.get(`shoptest:${u.num}:save-for-later`), r.json); }
{ const { txt } = await waCase("bundle offer test cheyu"); ck(`WA bundle offer test -> built-in pass`, /bundle-offer test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("save for later test cheyu"); ck(`WA save for later test -> built-in pass`, /save-for-later test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("save for later test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend save for later test aapu -> test stop only, both kept`, /save-for-later test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }



// --- AL. store credit + cashback (dec20 loop) ---
for (const [w, kind] of [["store credit test cheyu", "store-credit"], ["store-credit check cheyyi", "store-credit"], ["shop credit test cheyu", "store-credit"], ["store credit option test cheyu", "store-credit"], ["cashback test cheyu", "cashback"], ["cash-back check cheyyi", "cashback"], ["cash back test cheyu", "cashback"], ["cashback option test cheyu", "cashback"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["store credit test vaddu", "store-credit"], ["shop credit test aapeyi", "store-credit"], ["cashback test aapu", "cashback"], ["cash-back test vaddu", "cashback"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "store credit test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "store credit test aapu" -> test stop only, both kept`, /store-credit test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "cashback test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "cashback test vaddu" -> decline only, ask+pend kept`, /cashback test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["store credit", "store-credit"], ["cashback", "cashback"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "credit test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "credit test cheyu" -> store-credit kaadhu`, !/store-credit test pass/i.test(reply) && !store.get(`shoptest:${u.num}:store-credit`), r.json); }
{ const u = freshUser(); const r = await chat(u, "store test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "store test cheyu" -> store-credit kaadhu`, !/store-credit test pass/i.test(reply) && !store.get(`shoptest:${u.num}:store-credit`), r.json); }
{ const u = freshUser(); const r = await chat(u, "cash test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "cash test cheyu" -> cashback kaadhu`, !/cashback test pass/i.test(reply) && !store.get(`shoptest:${u.num}:cashback`), r.json); }
{ const { txt } = await waCase("store credit test cheyu"); ck(`WA store credit test -> built-in pass`, /store-credit test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("cashback test cheyu"); ck(`WA cashback test -> built-in pass`, /cashback test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("cashback test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend cashback test aapu -> test stop only, both kept`, /cashback test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AM. price history + similar products (dec20 loop) ---
for (const [w, kind] of [["price history test cheyu", "price-history"], ["price-history check cheyyi", "price-history"], ["price trend test cheyu", "price-history"], ["price history option test cheyu", "price-history"], ["similar products test cheyu", "similar-products"], ["similar-products check cheyyi", "similar-products"], ["related products test cheyu", "similar-products"], ["you may also like test cheyu", "similar-products"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["price history test vaddu", "price-history"], ["price trend test aapeyi", "price-history"], ["similar products test aapu", "similar-products"], ["related products test vaddu", "similar-products"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "price history test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "price history test aapu" -> test stop only, both kept`, /price-history test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "similar products test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "similar products test vaddu" -> decline only, ask+pend kept`, /similar-products test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["price history", "price-history"], ["similar products", "similar-products"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "price test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "price test cheyu" -> price-history kaadhu`, !/price-history test pass/i.test(reply) && !store.get(`shoptest:${u.num}:price-history`), r.json); }
{ const u = freshUser(); const r = await chat(u, "history test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "history test cheyu" -> price-history kaadhu`, !/price-history test pass/i.test(reply) && !store.get(`shoptest:${u.num}:price-history`), r.json); }
{ const u = freshUser(); const r = await chat(u, "similar test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "similar test cheyu" -> similar-products kaadhu`, !/similar-products test pass/i.test(reply) && !store.get(`shoptest:${u.num}:similar-products`), r.json); }
{ const u = freshUser(); const r = await chat(u, "products test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "products test cheyu" -> similar-products kaadhu`, !/similar-products test pass/i.test(reply) && !store.get(`shoptest:${u.num}:similar-products`), r.json); }
{ const { txt } = await waCase("price history test cheyu"); ck(`WA price history test -> built-in pass`, /price-history test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("similar products test cheyu"); ck(`WA similar products test -> built-in pass`, /similar-products test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("similar products test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend similar products test aapu -> test stop only, both kept`, /similar-products test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AN. quick view + barcode scan (dec20 loop) ---
for (const [w, kind] of [["quick view test cheyu", "quick-view"], ["quick-view check cheyyi", "quick-view"], ["quickview test cheyu", "quick-view"], ["quick view option test cheyu", "quick-view"], ["barcode scan test cheyu", "barcode-scan"], ["barcode-scan check cheyyi", "barcode-scan"], ["bar code scan test cheyu", "barcode-scan"], ["scan barcode test cheyu", "barcode-scan"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["quick view test vaddu", "quick-view"], ["quickview test aapeyi", "quick-view"], ["barcode scan test aapu", "barcode-scan"], ["scan barcode test vaddu", "barcode-scan"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "quick view test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "quick view test aapu" -> test stop only, both kept`, /quick-view test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "barcode scan test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "barcode scan test vaddu" -> decline only, ask+pend kept`, /barcode-scan test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["quick view", "quick-view"], ["barcode scan", "barcode-scan"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "quick test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "quick test cheyu" -> quick-view kaadhu`, !/quick-view test pass/i.test(reply) && !store.get(`shoptest:${u.num}:quick-view`), r.json); }
{ const u = freshUser(); const r = await chat(u, "view test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "view test cheyu" -> quick-view kaadhu`, !/quick-view test pass/i.test(reply) && !store.get(`shoptest:${u.num}:quick-view`), r.json); }
{ const u = freshUser(); const r = await chat(u, "barcode test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "barcode test cheyu" -> barcode-scan kaadhu`, !/barcode-scan test pass/i.test(reply) && !store.get(`shoptest:${u.num}:barcode-scan`), r.json); }
{ const u = freshUser(); const r = await chat(u, "scan test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "scan test cheyu" -> barcode-scan kaadhu`, !/barcode-scan test pass/i.test(reply) && !store.get(`shoptest:${u.num}:barcode-scan`), r.json); }
{ const { txt } = await waCase("quick view test cheyu"); ck(`WA quick view test -> built-in pass`, /quick-view test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("barcode scan test cheyu"); ck(`WA barcode scan test -> built-in pass`, /barcode-scan test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("barcode scan test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend barcode scan test aapu -> test stop only, both kept`, /barcode-scan test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AO. voice search + image search (dec20 loop) ---
for (const [w, kind] of [["voice search test cheyu", "voice-search"], ["voice-search check cheyyi", "voice-search"], ["search by voice test cheyu", "voice-search"], ["voice search option test cheyu", "voice-search"], ["image search test cheyu", "image-search"], ["image-search check cheyyi", "image-search"], ["search by image test cheyu", "image-search"], ["photo search test cheyu", "image-search"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["voice search test vaddu", "voice-search"], ["search by voice test aapeyi", "voice-search"], ["image search test aapu", "image-search"], ["photo search test vaddu", "image-search"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "voice search test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "voice search test aapu" -> test stop only, both kept`, /voice-search test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "image search test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "image search test vaddu" -> decline only, ask+pend kept`, /image-search test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["voice search", "voice-search"], ["image search", "image-search"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "voice test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "voice test cheyu" -> voice-search kaadhu`, !/voice-search test pass/i.test(reply) && !store.get(`shoptest:${u.num}:voice-search`), r.json); }
{ const u = freshUser(); const r = await chat(u, "search test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "search test cheyu" -> voice/image-search kaadhu`, !/(voice|image)-search test pass/i.test(reply) && !store.get(`shoptest:${u.num}:voice-search`) && !store.get(`shoptest:${u.num}:image-search`), r.json); }
{ const u = freshUser(); const r = await chat(u, "image test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "image test cheyu" -> image-search kaadhu`, !/image-search test pass/i.test(reply) && !store.get(`shoptest:${u.num}:image-search`), r.json); }
{ const u = freshUser(); const r = await chat(u, "photo test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "photo test cheyu" -> image-search kaadhu`, !/image-search test pass/i.test(reply) && !store.get(`shoptest:${u.num}:image-search`), r.json); }
{ const { txt } = await waCase("voice search test cheyu"); ck(`WA voice search test -> built-in pass`, /voice-search test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("image search test cheyu"); ck(`WA image search test -> built-in pass`, /image-search test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("image search test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend image search test aapu -> test stop only, both kept`, /image-search test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }



// --- AP. minimum order + delivery fee (dec20 loop) ---
for (const [w, kind] of [["minimum order test cheyu", "minimum-order"], ["minimum-order check cheyyi", "minimum-order"], ["min order value test cheyu", "minimum-order"], ["minimum order option test cheyu", "minimum-order"], ["delivery fee test cheyu", "delivery-fee"], ["delivery-fee check cheyyi", "delivery-fee"], ["delivery charge test cheyu", "delivery-fee"], ["delivery fees test cheyu", "delivery-fee"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["minimum order test vaddu", "minimum-order"], ["min order value test aapeyi", "minimum-order"], ["delivery fee test aapu", "delivery-fee"], ["delivery charge test vaddu", "delivery-fee"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "minimum order test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "minimum order test aapu" -> test stop only, both kept`, /minimum-order test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "delivery fee test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "delivery fee test vaddu" -> decline only, ask+pend kept`, /delivery-fee test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["minimum order", "minimum-order"], ["delivery fee", "delivery-fee"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "minimum test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "minimum test cheyu" -> minimum-order kaadhu`, !/minimum-order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:minimum-order`), r.json); }
{ const u = freshUser(); const r = await chat(u, "order test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "order test cheyu" -> minimum-order kaadhu`, !/minimum-order test pass/i.test(reply) && !store.get(`shoptest:${u.num}:minimum-order`), r.json); }
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "delivery test cheyu" -> delivery-fee kaadhu`, !/delivery-fee test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-fee`), r.json); }
{ const u = freshUser(); const r = await chat(u, "fee test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "fee test cheyu" -> delivery-fee kaadhu`, !/delivery-fee test pass/i.test(reply) && !store.get(`shoptest:${u.num}:delivery-fee`), r.json); }
{ const { txt } = await waCase("minimum order test cheyu"); ck(`WA minimum order test -> built-in pass`, /minimum-order test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("delivery fee test cheyu"); ck(`WA delivery fee test -> built-in pass`, /delivery-fee test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("delivery fee test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend delivery fee test aapu -> test stop only, both kept`, /delivery-fee test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AQ. contactless delivery + curbside pickup (dec20 loop) ---
for (const [w, kind] of [["contactless delivery test cheyu", "contactless-delivery"], ["contactless-delivery check cheyyi", "contactless-delivery"], ["no-contact delivery test cheyu", "contactless-delivery"], ["contactless delivery option test cheyu", "contactless-delivery"], ["curbside pickup test cheyu", "curbside-pickup"], ["curbside-pickup check cheyyi", "curbside-pickup"], ["curb side pickup test cheyu", "curbside-pickup"], ["curbside pickup option test cheyu", "curbside-pickup"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["contactless delivery test vaddu", "contactless-delivery"], ["no-contact delivery test aapeyi", "contactless-delivery"], ["curbside pickup test aapu", "curbside-pickup"], ["curb side pickup test vaddu", "curbside-pickup"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "contactless delivery test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "contactless delivery test aapu" -> test stop only, both kept`, /contactless-delivery test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "curbside pickup test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "curbside pickup test vaddu" -> decline only, ask+pend kept`, /curbside-pickup test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["contactless delivery", "contactless-delivery"], ["curbside pickup", "curbside-pickup"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "delivery test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "delivery test cheyu" -> contactless-delivery kaadhu`, !/contactless-delivery test pass/i.test(reply) && !store.get(`shoptest:${u.num}:contactless-delivery`), r.json); }
{ const u = freshUser(); const r = await chat(u, "contact test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "contact test cheyu" -> contactless-delivery kaadhu`, !/contactless-delivery test pass/i.test(reply) && !store.get(`shoptest:${u.num}:contactless-delivery`), r.json); }
{ const u = freshUser(); const r = await chat(u, "pickup test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "pickup test cheyu" -> curbside-pickup kaadhu`, !/curbside-pickup test pass/i.test(reply) && !store.get(`shoptest:${u.num}:curbside-pickup`), r.json); }
{ const u = freshUser(); const r = await chat(u, "curb test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "curb test cheyu" -> curbside-pickup kaadhu`, !/curbside-pickup test pass/i.test(reply) && !store.get(`shoptest:${u.num}:curbside-pickup`), r.json); }
{ const { txt } = await waCase("contactless delivery test cheyu"); ck(`WA contactless delivery test -> built-in pass`, /contactless-delivery test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("curbside pickup test cheyu"); ck(`WA curbside pickup test -> built-in pass`, /curbside-pickup test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("curbside pickup test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend curbside pickup test aapu -> test stop only, both kept`, /curbside-pickup test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AR. dark mode + language switch (dec20 loop) ---
for (const [w, kind] of [["dark mode test cheyu", "dark-mode"], ["dark-mode check cheyyi", "dark-mode"], ["night mode test cheyu", "dark-mode"], ["dark mode option test cheyu", "dark-mode"], ["language switch test cheyu", "language-switch"], ["language-switch check cheyyi", "language-switch"], ["switch language test cheyu", "language-switch"], ["language switch option test cheyu", "language-switch"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["dark mode test vaddu", "dark-mode"], ["night mode test aapeyi", "dark-mode"], ["language switch test aapu", "language-switch"], ["switch language test vaddu", "language-switch"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "dark mode test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "dark mode test aapu" -> test stop only, both kept`, /dark-mode test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "language switch test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "language switch test vaddu" -> decline only, ask+pend kept`, /language-switch test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["dark mode", "dark-mode"], ["language switch", "language-switch"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "dark test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "dark test cheyu" -> dark-mode kaadhu`, !/dark-mode test pass/i.test(reply) && !store.get(`shoptest:${u.num}:dark-mode`), r.json); }
{ const u = freshUser(); const r = await chat(u, "mode test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "mode test cheyu" -> dark-mode kaadhu`, !/dark-mode test pass/i.test(reply) && !store.get(`shoptest:${u.num}:dark-mode`), r.json); }
{ const u = freshUser(); const r = await chat(u, "language test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "language test cheyu" -> language-switch kaadhu`, !/language-switch test pass/i.test(reply) && !store.get(`shoptest:${u.num}:language-switch`), r.json); }
{ const u = freshUser(); const r = await chat(u, "switch test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "switch test cheyu" -> language-switch kaadhu`, !/language-switch test pass/i.test(reply) && !store.get(`shoptest:${u.num}:language-switch`), r.json); }
{ const { txt } = await waCase("dark mode test cheyu"); ck(`WA dark mode test -> built-in pass`, /dark-mode test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("language switch test cheyu"); ck(`WA language switch test -> built-in pass`, /language-switch test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("language switch test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend language switch test aapu -> test stop only, both kept`, /language-switch test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }



// --- AS. currency switch + font size (dec20 loop) ---
for (const [w, kind] of [["currency switch test cheyu", "currency-switch"], ["currency-switch check cheyyi", "currency-switch"], ["change currency test cheyu", "currency-switch"], ["currency switch option test cheyu", "currency-switch"], ["font size test cheyu", "font-size"], ["font-size check cheyyi", "font-size"], ["text size test cheyu", "font-size"], ["font size option test cheyu", "font-size"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["currency switch test vaddu", "currency-switch"], ["change currency test aapeyi", "currency-switch"], ["font size test aapu", "font-size"], ["text size test vaddu", "font-size"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "currency switch test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "currency switch test aapu" -> test stop only, both kept`, /currency-switch test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "font size test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "font size test vaddu" -> decline only, ask+pend kept`, /font-size test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["currency switch", "currency-switch"], ["font size", "font-size"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "currency test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "currency test cheyu" -> currency-switch kaadhu`, !/currency-switch test pass/i.test(reply) && !store.get(`shoptest:${u.num}:currency-switch`), r.json); }
{ const u = freshUser(); const r = await chat(u, "font test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "font test cheyu" -> font-size kaadhu`, !/font-size test pass/i.test(reply) && !store.get(`shoptest:${u.num}:font-size`), r.json); }
{ const u = freshUser(); const r = await chat(u, "text test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "text test cheyu" -> font-size kaadhu`, !/font-size test pass/i.test(reply) && !store.get(`shoptest:${u.num}:font-size`), r.json); }
{ const u = freshUser(); const r = await chat(u, "size test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "size test cheyu" -> font-size kaadhu`, !/font-size test pass/i.test(reply) && !store.get(`shoptest:${u.num}:font-size`), r.json); }
{ const { txt } = await waCase("currency switch test cheyu"); ck(`WA currency switch test -> built-in pass`, /currency-switch test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("font size test cheyu"); ck(`WA font size test -> built-in pass`, /font-size test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("font size test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend font size test aapu -> test stop only, both kept`, /font-size test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- AT. high contrast + reduce motion (dec20 loop) ---
for (const [w, kind] of [["high contrast test cheyu", "high-contrast"], ["high-contrast check cheyyi", "high-contrast"], ["contrast mode test cheyu", "high-contrast"], ["high contrast option test cheyu", "high-contrast"], ["reduce motion test cheyu", "reduce-motion"], ["reduce-motion check cheyyi", "reduce-motion"], ["less motion test cheyu", "reduce-motion"], ["reduce motion option test cheyu", "reduce-motion"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["high contrast test vaddu", "high-contrast"], ["contrast mode test aapeyi", "high-contrast"], ["reduce motion test aapu", "reduce-motion"], ["less motion test vaddu", "reduce-motion"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "high contrast test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "high contrast test aapu" -> test stop only, both kept`, /high-contrast test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "reduce motion test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "reduce motion test vaddu" -> decline only, ask+pend kept`, /reduce-motion test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["high contrast", "high-contrast"], ["reduce motion", "reduce-motion"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "contrast test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "contrast test cheyu" -> high-contrast kaadhu`, !/high-contrast test pass/i.test(reply) && !store.get(`shoptest:${u.num}:high-contrast`), r.json); }
{ const u = freshUser(); const r = await chat(u, "high test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "high test cheyu" -> high-contrast kaadhu`, !/high-contrast test pass/i.test(reply) && !store.get(`shoptest:${u.num}:high-contrast`), r.json); }
{ const u = freshUser(); const r = await chat(u, "motion test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "motion test cheyu" -> reduce-motion kaadhu`, !/reduce-motion test pass/i.test(reply) && !store.get(`shoptest:${u.num}:reduce-motion`), r.json); }
{ const u = freshUser(); const r = await chat(u, "reduce test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "reduce test cheyu" -> reduce-motion kaadhu`, !/reduce-motion test pass/i.test(reply) && !store.get(`shoptest:${u.num}:reduce-motion`), r.json); }
{ const { txt } = await waCase("high contrast test cheyu"); ck(`WA high contrast test -> built-in pass`, /high-contrast test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("reduce motion test cheyu"); ck(`WA reduce motion test -> built-in pass`, /reduce-motion test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("reduce motion test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend reduce motion test aapu -> test stop only, both kept`, /reduce-motion test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- AU. larger tap targets + one-hand mode (dec20 loop) ---
for (const [w, kind] of [["larger tap targets test cheyu", "larger-tap-targets"], ["larger-tap-targets check cheyyi", "larger-tap-targets"], ["tap target size test cheyu", "larger-tap-targets"], ["larger tap targets option test cheyu", "larger-tap-targets"], ["one-hand mode test cheyu", "one-hand-mode"], ["one-hand-mode check cheyyi", "one-hand-mode"], ["one hand mode test cheyu", "one-hand-mode"], ["one-hand mode option test cheyu", "one-hand-mode"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["larger tap targets test vaddu", "larger-tap-targets"], ["tap target size test aapeyi", "larger-tap-targets"], ["one-hand mode test aapu", "one-hand-mode"], ["one hand mode test vaddu", "one-hand-mode"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "larger tap targets test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "larger tap targets test aapu" -> test stop only, both kept`, /larger-tap-targets test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "one-hand mode test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "one-hand mode test vaddu" -> decline only, ask+pend kept`, /one-hand-mode test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["larger tap targets", "larger-tap-targets"], ["one-hand mode", "one-hand-mode"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "tap test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "tap test cheyu" -> larger-tap-targets kaadhu`, !/larger-tap-targets test pass/i.test(reply) && !store.get(`shoptest:${u.num}:larger-tap-targets`), r.json); }
{ const u = freshUser(); const r = await chat(u, "larger test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "larger test cheyu" -> larger-tap-targets kaadhu`, !/larger-tap-targets test pass/i.test(reply) && !store.get(`shoptest:${u.num}:larger-tap-targets`), r.json); }
{ const u = freshUser(); const r = await chat(u, "hand test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "hand test cheyu" -> one-hand-mode kaadhu`, !/one-hand-mode test pass/i.test(reply) && !store.get(`shoptest:${u.num}:one-hand-mode`), r.json); }
{ const u = freshUser(); const r = await chat(u, "mode test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "mode test cheyu" -> one-hand-mode kaadhu`, !/one-hand-mode test pass/i.test(reply) && !store.get(`shoptest:${u.num}:one-hand-mode`), r.json); }
{ const { txt } = await waCase("larger tap targets test cheyu"); ck(`WA larger tap targets test -> built-in pass`, /larger-tap-targets test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("one-hand mode test cheyu"); ck(`WA one-hand mode test -> built-in pass`, /one-hand-mode test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("one-hand mode test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend one-hand mode test aapu -> test stop only, both kept`, /one-hand-mode test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }


// --- AV. keyboard navigation + focus indicator (dec20 loop) ---
for (const [w, kind] of [["keyboard navigation test cheyu", "keyboard-navigation"], ["keyboard-navigation check cheyyi", "keyboard-navigation"], ["keyboard nav test cheyu", "keyboard-navigation"], ["keyboard navigation option test cheyu", "keyboard-navigation"], ["focus indicator test cheyu", "focus-indicator"], ["focus-indicator check cheyyi", "focus-indicator"], ["visible focus test cheyu", "focus-indicator"], ["focus indicator option test cheyu", "focus-indicator"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["keyboard navigation test vaddu", "keyboard-navigation"], ["keyboard nav test aapeyi", "keyboard-navigation"], ["focus indicator test aapu", "focus-indicator"], ["visible focus test vaddu", "focus-indicator"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "keyboard navigation test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "keyboard navigation test aapu" -> test stop only, both kept`, /keyboard-navigation test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "focus indicator test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "focus indicator test vaddu" -> decline only, ask+pend kept`, /focus-indicator test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["keyboard navigation", "keyboard-navigation"], ["focus indicator", "focus-indicator"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "keyboard test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "keyboard test cheyu" -> keyboard-navigation kaadhu`, !/keyboard-navigation test pass/i.test(reply) && !store.get(`shoptest:${u.num}:keyboard-navigation`), r.json); }
{ const u = freshUser(); const r = await chat(u, "navigation test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "navigation test cheyu" -> keyboard-navigation kaadhu`, !/keyboard-navigation test pass/i.test(reply) && !store.get(`shoptest:${u.num}:keyboard-navigation`), r.json); }
{ const u = freshUser(); const r = await chat(u, "focus test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "focus test cheyu" -> focus-indicator kaadhu`, !/focus-indicator test pass/i.test(reply) && !store.get(`shoptest:${u.num}:focus-indicator`), r.json); }
{ const u = freshUser(); const r = await chat(u, "indicator test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "indicator test cheyu" -> focus-indicator kaadhu`, !/focus-indicator test pass/i.test(reply) && !store.get(`shoptest:${u.num}:focus-indicator`), r.json); }
{ const { txt } = await waCase("keyboard navigation test cheyu"); ck(`WA keyboard navigation test -> built-in pass`, /keyboard-navigation test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("focus indicator test cheyu"); ck(`WA focus indicator test -> built-in pass`, /focus-indicator test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("focus indicator test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend focus indicator test aapu -> test stop only, both kept`, /focus-indicator test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

// --- AW. alt text + color blind mode (dec20 loop) ---
for (const [w, kind] of [["alt text test cheyu", "alt-text"], ["alt-text check cheyyi", "alt-text"], ["image descriptions test cheyu", "alt-text"], ["alt text option test cheyu", "alt-text"], ["color blind mode test cheyu", "color-blind-mode"], ["color-blind-mode check cheyyi", "color-blind-mode"], ["colorblind friendly test cheyu", "color-blind-mode"], ["color blind mode option test cheyu", "color-blind-mode"]]) {
  const u = freshUser(); const d0 = dispatches.length; const o0 = outbox.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const recd = rec(`shoptest:${u.num}:${kind}`);
  ck(`app "${w}" -> ${kind} built-in pass, nothing changed/paid/sent`, new RegExp(`${kind} test pass`, "i").test(reply) && reply.trim() !== "Sare." && recd && recd.state === "pass" && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects() && dispatches.length === d0 && outbox.length === o0, r.json);
}
for (const [w, kind] of [["alt text test vaddu", "alt-text"], ["image descriptions test aapeyi", "alt-text"], ["color blind mode test aapu", "color-blind-mode"], ["colorblind friendly test vaddu", "color-blind-mode"]]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only, no task`, new RegExp(`${kind} test (cheyyaledhu|aapesa)`, "i").test(reply) && !store.get(`busy:${u.num}`) && noMiniStarted(u.num) && noShopSideEffects(), r.json);
}
{ const u = freshUser(); seedUppend(u.num); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "alt text test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload+mini pend "alt text test aapu" -> test stop only, both kept`, /alt-text test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "color blind mode test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "color blind mode test vaddu" -> decline only, ask+pend kept`, /color-blind-mode test cheyyaledhu/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
for (const [w, kind] of [["alt text", "alt-text"], ["color blind mode", "color-blind-mode"]]) {
  const u = freshUser(); await chat(u, `${w} test cheyu`);
  const r = await chat(u, `${w} test status enti`); const reply = (r.json && r.json.reply) || "";
  ck(`after pass "${w} test status" -> last pass`, new RegExp(`${kind} test: pass`, "i").test(reply), r.json);
  const u2 = freshUser(); const r2 = await chat(u2, `${w} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`never ran "${w} test status" -> honest not-run`, new RegExp(`${kind} test run cheyyaledhu`, "i").test(reply2), r2.json);
  const u3 = freshUser(); const r3 = await chat(u3, `${w} test feature kavali`); const reply3 = (r3.json && r3.json.reply) || "";
  ck(`"${w} test feature kavali" -> not a test run`, !new RegExp(`${kind} test (pass|fail)`).test(reply3) && !store.get(`shoptest:${u3.num}:${kind}`), r3.json);
}
{ const u = freshUser(); const r = await chat(u, "alt test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "alt test cheyu" -> alt-text kaadhu`, !/alt-text test pass/i.test(reply) && !store.get(`shoptest:${u.num}:alt-text`), r.json); }
{ const u = freshUser(); const r = await chat(u, "image test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "image test cheyu" -> alt-text kaadhu`, !/alt-text test pass/i.test(reply) && !store.get(`shoptest:${u.num}:alt-text`), r.json); }
{ const u = freshUser(); const r = await chat(u, "color test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "color test cheyu" -> color-blind-mode kaadhu`, !/color-blind-mode test pass/i.test(reply) && !store.get(`shoptest:${u.num}:color-blind-mode`), r.json); }
{ const u = freshUser(); const r = await chat(u, "blind test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`plain "blind test cheyu" -> color-blind-mode kaadhu`, !/color-blind-mode test pass/i.test(reply) && !store.get(`shoptest:${u.num}:color-blind-mode`), r.json); }
{ const { txt } = await waCase("alt text test cheyu"); ck(`WA alt text test -> built-in pass`, /alt-text test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { txt } = await waCase("color blind mode test cheyu"); ck(`WA color blind mode test -> built-in pass`, /color-blind-mode test pass/i.test(txt) && noShopSideEffects(), txt); }
{ const { n, s, txt } = await waCase("color blind mode test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload+mini pend color blind mode test aapu -> test stop only, both kept`, /color-blind-mode test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
