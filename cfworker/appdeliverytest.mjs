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
let dispatches = [], outbox = [], fetched = [], dispatchFails = false;
globalThis.fetch = async (url, opts) => {
  const u = String(url); fetched.push(u);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "ownacct", name: "Own" }] });
  if (u.includes("api.github.com")) { dispatches.push(u); return dispatchFails ? new Response("dispatch down", { status: 500 }) : new Response(null, { status: 204 }); }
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
  const num = "91980000" + String(1000 + seqUser);
  const uid = "ur" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `user${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const OWNERS = ["910000000001", "910000000002", "910000000003", "910000000004"];
OWNERS.forEach((num, i) => {
  const uid = "uwa" + i;
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "WA", email: `wa${i}@example.com`, phone: num, pwv: 1, created: 1 }));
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
const jobsOf = (n, prov) => [...store.keys()].filter(k => k.startsWith("setupjob:")).map(rec).filter(j => j && j.user === n && (!prov || j.provider === prov));
const pendingOf = (n, kind) => { const id = store.get(`chatpending:${n}:${kind}`); return id ? rec(`chatjob:${id}`) : null; };
// App delivery record (2026-12-21 live bug): plain shop order must
// surface link + Julie test proof in the SAME reply, save a durable
// appdelivery record, serve /p/<id>, and apptest must test THAT app.
const ck = (label, cond, extra) => check(cond, label, extra);
{ const u = freshUser();
  let r = await chat(u, "kirana shop app build cheyu, nuvve decide chesi build cheyu");
  if (r.json && r.json.needs_allow) r = await chat(u, "allow");
  const reply = (r.json && r.json.reply) || "";
  const d = rec(`appdelivery:${u.num}`);
  ck("plain shop order -> link+proof+template label in reply", /App ready/.test(reply) && /\/p\/[a-z0-9]+/.test(reply) && /test proof/.test(reply) && /template/.test(reply), r.json);
  ck("delivery record ready with proof ok", d && d.state === "ready" && d.proof && d.proof.ok && d.appId, d);
  const page = await call("GET", `/p/${d.appId}`);
  ck("delivered page serves 200 html, no order-text title, no tech wording", page.status === 200 && /<title>Mana Grocery<\/title>/.test(page.text) && !/save avuthundhi|wa\.me/.test(page.text), page.status); // kirana = grocery category name (dec21)
  const t = await chat(u, "app test cheyu"); const treply = (t.json && t.json.reply) || "";
  ck("apptest tests delivered plain app -> pass", /test pass/i.test(treply) && treply.includes(d.url), t.json);
  const st = await chat(u, "app test status enti");
  ck("apptest status -> last pass + link", /pass/i.test((st.json||{}).reply||""), st.json);
  const as = await chat(u, "app status enti");
  ck("app status -> ready link surfaces", ((as.json||{}).reply||"").includes(d.url), as.json);
}
{ const u = freshUser();
  const r = await chat(u, "app test cheyu");
  ck("no app -> honest no-app (unchanged)", /test cheyadaniki app ledu/i.test((r.json||{}).reply||""), r.json);
}
{ const u = freshUser();
  let r = await chat(u, "ride booking app build cheyu");
  if (r.json && r.json.needs_allow) r = await chat(u, "allow");
  const reply = (r.json && r.json.reply) || "";
  const d = rec(`appdelivery:${u.num}`);
  ck("ride booking order -> link+proof in reply (not shop-check blocked)", /\/p\/[a-z0-9]+/.test(reply) && /test proof/.test(reply), r.json);
  ck("ride delivery record ready", d && d.state === "ready" && d.proof && d.proof.ok && d.appId, d);
  const page = await call("GET", `/p/${d.appId}`);
  ck("ride page serves Mana Ride, no tech wording", page.status === 200 && /<title>Mana Ride<\/title>/.test(page.text) && !/save avuthundhi|wa\.me/.test(page.text), page.status);
}
// dec21 loop live bug: food/grocery catalog orders never qualified
// for template delivery (building forever, no link/proof), and
// hotel-booking/salon/movie orders got wrong-category app names.
for (const [order, title] of [["food delivery app build cheyu", "Mana Food"], ["grocery app build cheyu", "Mana Grocery"], ["hotel booking app build cheyu", "Mana Stay"], ["salon booking app build cheyu", "Mana Salon"], ["Hotel booking app build chesi test cheyu, nuvve cheyu, nenu em cheyyanu", "Mana Stay"], ["Salon booking app build chesi test cheyu, nuvve cheyu, nenu em cheyyanu", "Mana Salon"], ["Movie ticket booking app build chesi test cheyu, nuvve cheyu", "Mana Tickets"], ["Naaku grocery delivery app build cheyu, anni options tho, nuvve build chesi test kuda cheyu, nenu em cheyyanu", "Mana Grocery"], ["Pharmacy medicine delivery app build chesi test cheyu, nuvve cheyu", "Mana Pharmacy"], ["Doctor appointment clinic booking app build chesi test cheyu, nuvve cheyu", "Mana Clinic"], ["Laundry washing pickup delivery app build chesi test cheyu, nuvve cheyu", "Mana Laundry"], ["Plumbing home service booking app build chesi test cheyu, nuvve cheyu", "Mana Plumbing"], ["Electrician home service booking app build chesi test cheyu, nuvve cheyu", "Mana Electrician"], ["Carpenter home service booking app build chesi test cheyu, nuvve cheyu", "Mana Carpenter"], ["Painter home service booking app build chesi test cheyu, nuvve cheyu", "Mana Painter"], ["Home cleaning service booking app build chesi test cheyu, nuvve cheyu", "Mana Cleaning"], ["Pest control service booking app build chesi test cheyu, nuvve cheyu", "Mana Pest Control"], ["AC repair service booking app build chesi test cheyu, nuvve cheyu", "Mana AC Repair"], ["Tuition coaching classes booking app build chesi test cheyu, nuvve cheyu", "Mana Tuition"], ["Gym fitness membership booking app build chesi test cheyu, nuvve cheyu", "Mana Gym"], ["Bakery cake order app build chesi test cheyu, nuvve cheyu", "Mana Bakery"], ["Tailor boutique dress order app build chesi test cheyu, nuvve cheyu", "Mana Tailor"], ["Florist flower shop order app build chesi test cheyu, nuvve cheyu", "Mana Florist"], ["Pet grooming booking app build chesi test cheyu, nuvve cheyu", "Mana Pet Care"], ["Car rental booking app build chesi test cheyu, nuvve cheyu", "Mana Cars"], ["Optician spectacles shop app build chesi test cheyu, nuvve cheyu", "Mana Optics"], ["Nuvve build cheyu: laundry service app, wash iron dry-clean list price tho, pickup booking, cart, checkout, order tracking anni options undali. Build chesi app test kuda nuvve cheyu, link ivvu.", "Mana Laundry"], ["Nuvve build cheyu: jewellery shop app, gold silver designs list price tho, cart, checkout, order tracking anni options undali. Build chesi app test kuda nuvve cheyu, link ivvu.", "Mana Jewellery"], ["Nuvve build cheyu: hotel booking app, rooms list price tho, check-in check-out dates, booking, payment, my bookings anni options undali. Build chesi app test kuda nuvve cheyu, link ivvu.", "Mana Stay"]]) { // dec21 live exact phrase: wholetask, no link/proof on honestkeys-19
  const u = freshUser();
  let r = await chat(u, order);
  if (r.json && r.json.needs_allow) r = await chat(u, "allow");
  const reply = (r.json && r.json.reply) || "";
  const d = rec(`appdelivery:${u.num}`);
  ck(`${order} -> link+proof in reply`, /\/p\/[a-z0-9]+/.test(reply) && /test proof/.test(reply), r.json);
  ck(`${order} delivery record ready`, d && d.state === "ready" && d.proof && d.proof.ok && d.appId, d);
  const page = d && d.appId ? await call("GET", `/p/${d.appId}`) : { status: 0, text: "" };
  ck(`${order} page title ${title}, no tech wording`, page.status === 200 && page.text.includes(`<title>${title}</title>`) && !/save avuthundhi|wa\.me/.test(page.text), page.status);
}
console.log(`\n${passes}/${passes + fails} passed`);
if (fails) process.exit(1);
