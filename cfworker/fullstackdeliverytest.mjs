// Explicit chat routing (2026-12-13): clear setup/app/video-link orders
// in app chat + WhatsApp reach the real existing machinery (setup chain,
// server-only provision, six-card loop, agent job) or a durable honest
// pending record (Supabase, tech-video). REAL Worker, in-memory KV,
// stubbed network: no credentials, no account creation, no deploy. A
// video link may reach ONLY YouTube's official oEmbed route here (the
// stub 404s it); the watch page and Instagram are asserted never
// fetched. The full guide pipeline is videoguidetest.mjs.
// Run: node cfworker/chatroutingtest.mjs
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
let seq = 0;
async function waSend(from, text) {
  const before = outbox.length, ps = [];
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  await worker.fetch(new Request("https://divya.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), env, { waitUntil(p) { ps.push(Promise.resolve(p)); }, passThroughOnException() {} });
  for (let i = 0; i < 6; i++) { const q = ps.splice(0); if (!q.length) break; await Promise.all(q); }
  return outbox.slice(before);
}
const waTexts = ms => ms.filter(m => m.type === "text").map(m => m.text.body).join("\n");

// Fullstack delivery (2026-12-19): shop app backend+frontend order ->
// Supabase mini task created (not just promised), own-server backend
// app delivered with link + Julie CRUD proof in chat reply.
const u = freshUser();
let r = await chat(u, "naa shop kosam app kavali, customers order cheyali, data save avvali, online undali, backend frontend anni test chesi ivvu");
console.log("reply:", r.json && r.json.reply);
if (r.json && r.json.needs_allow) r = await chat(u, "allow");
console.log("reply2:", r.json && r.json.reply);
const plan = pendingOf(u.num, "fullstack");
check(!!plan, "fullstack plan exists", plan);
const sb = plan && plan.stages.find(x=>x.id==="supabase");
const fe = plan && plan.stages.find(x=>x.id==="frontend");
check(sb && (sb.phoneTask || sb.status==="done" || (sb.status==="running" && sb.executor==="setup-runner" && sb.job)), "supabase setup-runner job running (or mini task/done)", sb);
const phoneTasks = [...store.keys()].filter(k=>k.startsWith(`phonetask:${u.num}:`));
check(phoneTasks.length>=1 || (sb&&(sb.status==="done"||sb.executor==="setup-runner")), "phone task record or setup-runner executor exists", phoneTasks);
check(fe && fe.status==="done" && fe.delivery && fe.delivery.url.includes("/p/"), "frontend delivered with link", fe);
check(fe && fe.delivery.proof.ok && fe.delivery.proof.add && fe.delivery.proof.delete && fe.delivery.proof.status, "Julie CRUD proof ok", fe && fe.delivery);
check(/App ready/.test(r.json.reply||"") && /test proof/.test(r.json.reply||""), "chat delivery link+proof", r.json.reply);
check(/template/.test(r.json.reply||""), "honest template label", r.json.reply);
// backend API live CRUD through worker fetch
const appId = fe.delivery.appId;
let a = await call("POST", `/appdata/${appId}/records`, {data:{customer:"A",item:"Tea",amount:50}});
check(a.status===201 && a.json.record.id, "appdata add", a);
const rid = a.json.record.id;
let l = await call("GET", `/appdata/${appId}/records`);
check(l.json.records.some(x=>x.id===rid), "appdata list/persist", l.json);
let pa = await call("PATCH", `/appdata/${appId}/records/${rid}`, {status:"done"});
check(pa.json.record.status==="done", "appdata status", pa.json);
let d = await call("DELETE", `/appdata/${appId}/records/${rid}`);
l = await call("GET", `/appdata/${appId}/records`);
check(d.json.ok && !l.json.records.some(x=>x.id===rid), "appdata delete", d.json);
let page = await call("GET", `/p/${appId}`);
check(page.status===200 && page.text.includes("/appdata/") && page.text.includes("DELETE") && page.text.includes("orderList"), "app page backend-connected", page.status);
// App UI quality (Ajju 2026-12-19): proper name, Zomato/Swiggy shape,
// no order text, no technical info visible to app user.
check(/<title>Mana Shop<\/title>/.test(page.text), "proper app name title", page.text.slice(0,200));
for (const el of ["searchInput","productGrid","data-add","cartBar","checkoutForm","bottomNav","₹","appLogo","productView","profileView","orderTracking"]) check(page.text.includes(el), "shop UI element "+el);
const visible = page.text.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ");
check(!/backend|frontend|database|server connected|data save|save avuthayi/i.test(visible), "no technical text in app UI", visible.slice(0,300));
check(!/naa shop kosam app kavali/i.test(visible), "order text not in app UI");
// JS-injected text is visible too ('Backend connected' via textContent
// was the rejected app's exact pattern) — scan script strings as well.
const jsStrings = [...page.text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join("\n");
check(!/backend|frontend|database|save avuthayi|save avuthundhi|online save/i.test(jsStrings), "no technical text in app JS strings", jsStrings.slice(0,300));
// Supabase finishing after delivery: status reply must not keep the
// stale "mini lo nadusthundhi" line (delivery-time snapshot).
{ const p2 = pendingOf(u.num, "fullstack"); p2.stages.find(x=>x.id==="supabase").status = "done"; delete p2.stages.find(x=>x.id==="supabase").blocker; store.set(`chatjob:${p2.id}`, JSON.stringify(p2));
  const rs = await chat(u, "fullstack status entha ayindhi");
  check(!/mini lo nadusthundhi/.test(rs.json.reply||"") && /Supabase backend kuda ready/.test(rs.json.reply||""), "supabase-done delivery line not stale", rs.json.reply); }

// Rapido-shape ride app (Ajju 2026-12-19 08:30): same screens/options/
// flow, colours + box sizes maatrame change, peru/logo manadhi.
{ const u2 = freshUser();
  let r2 = await chat(u2, "Rapido app lantidhi build cheyu, same as it is undali, same screens same options same flow, colours maatrame change, options boxes sizes maatrame change, peru logo maatrame manadhi. Nuvve decide chesi build cheyu, questions adagaku, backend frontend anni nuvve cheyu, data save avvali, online undali, test chesi ivvu");
  if (r2.json && r2.json.needs_allow) r2 = await chat(u2, "allow");
  console.log("ride reply:", r2.json && r2.json.reply);
  const plan2 = pendingOf(u2.num, "fullstack");
  const fe2 = plan2 && plan2.stages.find(x=>x.id==="frontend");
  check(fe2 && fe2.status==="done" && fe2.delivery && fe2.delivery.url.includes("/p/"), "ride frontend delivered with link", fe2);
  check(fe2 && fe2.delivery.proof.ok, "ride Julie CRUD proof ok", fe2 && fe2.delivery);
  check(/App ready/.test(r2.json.reply||"") && /ride types/.test(r2.json.reply||""), "ride chat delivery + checklist", r2.json.reply);
  const page2 = await call("GET", `/p/${fe2.delivery.appId}`);
  check(page2.status===200 && /<title>Mana Ride<\/title>/.test(page2.text), "ride proper app name", page2.text.slice(0,200));
  for (const el of ["mapArea","pickupInput","dropInput","savedPlaces","rideOptions","data-ride","offersBanner","bookRideBtn","driverCard","rideTracking","paymentOptions","rideHistory","profileView","notifications","helpSupport","safetyBox","bottomNav","Bike","Auto","Cab","₹49"]) check(page2.text.includes(el), "ride UI element "+el);
  const vis2 = page2.text.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ");
  check(!/backend|frontend|database|server connected|rapido/i.test(vis2), "ride no technical/brand text in UI", vis2.slice(0,300));
  const a2 = await call("POST", `/appdata/${fe2.delivery.appId}/records`, {data:{ride:"Bike",pickup:"Home",drop:"Market",amount:49}});
  check(a2.status===201, "ride booking add", a2);
  const pa2 = await call("PATCH", `/appdata/${fe2.delivery.appId}/records/${a2.json.record.id}`, {status:"completed"});
  check(pa2.json.record.status==="completed", "ride status", pa2.json);
  const d2 = await call("DELETE", `/appdata/${fe2.delivery.appId}/records/${a2.json.record.id}`);
  check(d2.json.ok, "ride delete", d2.json);
}
console.log(`\n${passes} pass, ${fails} fail`);
process.exit(fails?1:0);
