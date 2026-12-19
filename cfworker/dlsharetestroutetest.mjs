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

// upload/post/login test-order handler probe (main tests dec19):
// download/share/backup/otp/verify test-order handler probe
// (main tests dec19): same family as upload/post/login test —
// typed test orders must not drop to brain, start a production
// download/share/backup/otp-send, and "… test vaddu/aapu" must
// decline the TEST only — never cancel an upload confirm, mini
// pending, setup ask or running video. Run order really probes
// existing records only: last hist result record (download),
// last hist yt/ig shared record (share), servers:<n> backup
// records + health-state (backup), own acct verified-phone/WA
// link record (otp, nothing sent), own acct phone + ph back-link
// / pv pending record (verify). Nothing on record / still
// pending = honest, unusable record = fail, never fake pass.
// "download test feature kavali" is not a test run. Neighbours
// (download/share/backup cheyu, otp pampu, verify cheyu, upload/
// login/server test) keep their routes. WA + app parity.
// Run: node cfworker/dlsharetestroutetest.mjs
const ck = (label, cond, extra) => check(cond, label, extra);
function seedPend(n, kind) {
  const id = kind + "pend" + n.slice(-4);
  store.set(`chatjob:${id}`, JSON.stringify({ id, user: n, kind, state: "pending", request: kind + " pani cheyu", at: Date.now(), upd: Date.now() }));
  store.set(`chatpending:${n}:${kind}`, id); return id;
}
const pendKept = (n, kind, id) => { const p = pendingOf(n, kind); return !!p && p.id === id && ["pending", "running"].includes(p.state || "pending"); };
const seedHist = (n, e) => { store.set(`histcount:${n}`, "1"); store.set(`hist:${n}:1`, JSON.stringify({ n: 1, job: "job1", title: "Mana video", kind: "short", at: Date.now(), state: "done", name: "video", has_result: true, yt: null, ig: null, ...e })); };
const seedUppend = n => store.set(`uppend:${n}`, JSON.stringify({ num: 1, job: "job1", targets: ["youtube"], at: Date.now() }));
const seedServers = (n, bases) => store.set(`servers:${n}`, JSON.stringify({ servers: bases.map((base, i) => ({ id: "backup" + (i + 2), name: "Backup server " + (i + 2), base, at: Date.now() })) }));
const noMiniStarted = n => ![...store.keys()].some(k => k.startsWith(`phonetask:${n}:`));
const resetWa = n => { for (const k of ["wasetupask","waretrypend","wasetupmail","setupchain","setupdone","setuphist","setupconsent","setupstop","crtpend","edpend","uppend","uppick","appintake","chatsetupask","busy","appjob","h","wholetaskconsent","keysqueue","apptest","gaccts","histcount","servers","otp","otpcool"]) store.delete(`${k}:${n}`); for (const k of ["fullstack","wholetask","server","supabase","app","screen-task","desktop-task","video-link-setup","six-servers"]) store.delete(`chatpending:${n}:${k}`); for (const k of [...store.keys()]) if (k.startsWith(`accttest:${n}:`) || k.startsWith(`uplogintest:${n}:`) || k.startsWith(`dlsharetest:${n}:`) || k.startsWith(`phonetask:${n}:`) || k.startsWith(`tok:${n}:`) || k.startsWith(`hist:${n}:`) || k.startsWith(`medtest:${n}:`) || k.startsWith(`svctest:${n}:`) || k.startsWith(`pv:`)) store.delete(k); };
let waIdx = 0;
async function waCase(text, seed) { const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n); const s = seed ? await seed(n) : null; const ms = await waSend(n, text); return { n, s, txt: waTexts(ms) }; }

// --- A. nothing on record: honest, nothing started, no brain ---
for (const [w, re] of [["download test cheyu", /test cheyadaniki download record ledu/i], ["share test cheyu", /test cheyadaniki share record ledu/i], ["backup test cheyu", /test cheyadaniki backup record ledu/i]]) {
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> honest, nothing started`, re.test(reply) && reply.trim() !== "Sare." && !store.get(`busy:${u.num}`) && !store.get(`uppend:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
}
for (const w of ["otp test cheyu", "verify test cheyu"]) {
  // app user acct has verified phone + ph link seeded -> real probe pass, nothing sent
  const u = freshUser(); const d0 = dispatches.length; const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  const kind = w.split(" ")[0];
  ck(`app "${w}" -> ${kind} test pass, no otp sent/flow`, new RegExp(`${kind} test pass`, "i").test(reply) && !store.get(`otp:${u.num}`) && noMiniStarted(u.num) && dispatches.length === d0, r.json);
  const r2 = await chat(u, `${kind} test status enti`); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "${kind} test status" -> last result`, /pass/i.test(reply2), r2.json);
}
for (const w of ["download test vaddu", "share test cheyyaku", "backup test aapu", "otp test vaddu", "verify test aapu"]) {
  const u = freshUser(); const r = await chat(u, w); const reply = (r.json && r.json.reply) || "";
  ck(`app empty "${w}" -> decline/stop ack only`, /test cheyyaledhu|test aapesa/i.test(reply) && !store.get(`otp:${u.num}`), r.json);
}
// --- B. live work: run+decline+stop preserve it; pending honest ---
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "download test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "download test aapu" -> test stop only, upload kept`, /test aapesa/i.test(reply) && !!store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); seedUppend(u.num);
  const r = await chat(u, "share test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`upload pend "share test cheyu" -> pending honest, confirm kept, no pass`, /pending|ready avvaledu/i.test(reply) && !!store.get(`uppend:${u.num}`) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const id = seedPend(u.num, "screen-task");
  const r = await chat(u, "share test vaddu"); const reply = (r.json && r.json.reply) || "";
  ck(`mini pend "share test vaddu" -> decline only, pend kept`, /test cheyyaledhu/i.test(reply) && pendKept(u.num, "screen-task", id), r.json); }
{ const u = freshUser(); store.set(`chatsetupask:${u.num}`, JSON.stringify({ kind: "wholetask", stages: ["server", "keys"], request: "motham setup cheyu", at: Date.now() }));
  const id = seedPend(u.num, "wholetask");
  const r = await chat(u, "backup test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`wholetask ask "backup test aapu" -> test stop only, ask+pend kept`, /test aapesa/i.test(reply) && !!store.get(`chatsetupask:${u.num}`) && pendKept(u.num, "wholetask", id), r.json); }
{ const u = freshUser(); store.set(`busy:${u.num}`, "1");
  const r = await chat(u, "otp test aapu"); const reply = (r.json && r.json.reply) || "";
  ck(`video busy "otp test aapu" -> test stop only, busy kept, no otp sent`, /test aapesa/i.test(reply) && !!store.get(`busy:${u.num}`) && !store.get(`otp:${u.num}`), r.json); }
{ const u = freshUser(); seedHist(u.num, { state: "editing", has_result: false });
  const r = await chat(u, "download test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`video editing "download test cheyu" -> pending honest, no pass`, /pending|ready avvaledu/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); store.set(`otp:${u.num}`, JSON.stringify({ code: "123456", tries: 0, exp: Date.now() + 600000 }));
  const r = await chat(u, "otp test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`otp already sent "otp test cheyu" -> pending honest, code never shown, no resend`, /pending|ready avvaledu/i.test(reply) && !reply.includes("123456") && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const a = rec(`acct:${u.uid}`); a.phone = ""; a.pphone = u.num; store.set(`acct:${u.uid}`, JSON.stringify(a));
  store.set(`pv:${u.uid}`, JSON.stringify({ code: "654321", phone: u.num, tries: 0, exp: Date.now() + 600000 }));
  const r = await chat(u, "verify test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`phone verify pending "verify test cheyu" -> pending honest, code never shown`, /pending|ready avvaledu/i.test(reply) && !reply.includes("654321") && !/test pass/i.test(reply), r.json); }
// --- C. real records: REAL probe, no production work ---
{ const u = freshUser(); seedHist(u.num); const d0 = dispatches.length;
  const r = await chat(u, "download test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`hist result record -> download test pass named, no dispatch`, /download test pass/i.test(reply) && /Mana video/.test(reply) && dispatches.length === d0, r.json);
  const r2 = await chat(u, "download test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "download test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedHist(u.num, { has_result: false });
  const r = await chat(u, "download test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`done but no result record -> download test fail, no fake pass`, /download test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedHist(u.num, { yt: { videoId: "vid123", url: "https://youtu.be/vid123", at: Date.now() } });
  const r = await chat(u, "share test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`hist yt shared record -> share test pass named`, /share test pass/i.test(reply) && /Mana video|youtube/i.test(reply) && !store.get(`uppend:${u.num}`), r.json); }
{ const u = freshUser(); seedHist(u.num, { ig: { mediaId: "med123", url: "https://instagram.com/p/med123", at: Date.now() } });
  const r = await chat(u, "share test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`hist ig shared record -> share test pass named`, /share test pass/i.test(reply) && /Mana video|instagram/i.test(reply), r.json); }
{ const u = freshUser(); seedHist(u.num, { yt: { at: Date.now() } });
  const r = await chat(u, "share test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`shared marker but no id/url -> share test fail, no fake pass`, /share test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); seedServers(u.num, ["https://mana-backup.workers.dev/api", "https://mana-backup2.workers.dev/api"]);
  const r = await chat(u, "backup test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`backup records healthy -> backup test pass 2/2`, /backup test pass/i.test(reply) && /2\/2/.test(reply), r.json);
  const r2 = await chat(u, "backup test status enti"); const reply2 = (r2.json && r2.json.reply) || "";
  ck(`after pass "backup test status" -> last result`, /pass/i.test(reply2), r2.json); }
{ const u = freshUser(); seedServers(u.num, ["https://mana-backup.workers.dev/api", "https://down-backup.workers.dev/api"]);
  const r = await chat(u, "backup test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`one backup down -> backup test fail 1/2, no fake pass`, /backup test fail/i.test(reply) && /1\/2/.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const a = rec(`acct:${u.uid}`); a.phone = ""; store.set(`acct:${u.uid}`, JSON.stringify(a)); store.delete(`ph:${u.num}`);
  const r = await chat(u, "otp test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`acct but no verified phone -> otp test fail, nothing sent`, /otp test fail/i.test(reply) && !/test pass/i.test(reply) && !store.get(`otp:${u.num}`), r.json); }
{ const u = freshUser(); store.delete(`ph:${u.num}`);
  const r = await chat(u, "verify test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`phone on acct but ph link gone -> verify test fail, no fake pass`, /verify test fail/i.test(reply) && !/test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "share test status enti"); const reply = (r.json && r.json.reply) || "";
  ck(`never ran "share test status" -> honest not-run`, /run cheyyaledhu/i.test(reply), r.json); }
// --- D. neighbours keep their routes ---
for (const kind of ["download", "share", "backup", "otp", "verify"]) {
  const u = freshUser(); const r = await chat(u, `${kind} test feature kavali`); const reply = (r.json && r.json.reply) || "";
  ck(`"${kind} test feature kavali" -> not a test run`, !new RegExp(`${kind} test pass|test cheyadaniki ${kind}`).test(reply) && !store.get(`dlsharetest:${u.num}:${kind}`), r.json);
}
{ const u = freshUser(); seedHist(u.num); const r = await chat(u, "video download cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"video download cheyu" -> download route, not test run`, !/download test pass|test cheyadaniki download/i.test(reply) && !store.get(`dlsharetest:${u.num}:download`), r.json); }
{ const u = freshUser(); const r = await chat(u, "share cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"share cheyu" -> share route, not test run`, !/share test pass|test cheyadaniki share/i.test(reply) && !store.get(`dlsharetest:${u.num}:share`), r.json); }
{ const u = freshUser(); const r = await chat(u, "backup cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"backup cheyu" -> backup route, not test run`, !/backup test pass|test cheyadaniki backup/i.test(reply) && !store.get(`dlsharetest:${u.num}:backup`), r.json); }
{ const u = freshUser(); const r = await chat(u, "otp pampu"); const reply = (r.json && r.json.reply) || "";
  ck(`"otp pampu" -> otp route, not test run`, !/otp test pass|test cheyadaniki otp/i.test(reply) && !store.get(`dlsharetest:${u.num}:otp`), r.json); }
{ const u = freshUser(); const r = await chat(u, "verify cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"verify cheyu" -> verify route, not test run`, !/verify test pass|test cheyadaniki verify/i.test(reply) && !store.get(`dlsharetest:${u.num}:verify`), r.json); }
{ const u = freshUser(); const r = await chat(u, "upload test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"upload test cheyu" -> still uplogin handler`, /test cheyadaniki upload record ledu/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "login test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"login test cheyu" -> still uplogin handler`, /login test pass/i.test(reply), r.json); }
{ const u = freshUser(); const r = await chat(u, "server test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"server test cheyu" -> still svc handler`, /test cheyadaniki server ledu/i.test(reply), r.json); }
{ const u = freshUser(); seedServers(u.num, ["https://mana-backup.workers.dev/api"]); const r = await chat(u, "backup server test cheyu"); const reply = (r.json && r.json.reply) || "";
  ck(`"backup server test cheyu" -> svc server handler, not backup test`, /server test pass/i.test(reply) && !store.get(`dlsharetest:${u.num}:backup`), r.json); }
// --- E. WA parity ---
{ const { txt } = await waCase("download test cheyu"); ck(`WA no-download test -> honest`, /test cheyadaniki download record ledu/i.test(txt), txt); }
{ const { txt } = await waCase("share test cheyu", n2 => seedHist(n2, { ig: { mediaId: "med9", at: Date.now() } })); ck(`WA ig shared record -> share test pass`, /share test pass/i.test(txt), txt); }
{ const { txt } = await waCase("backup test cheyu", n2 => seedServers(n2, ["https://mana-backup.workers.dev/api"])); ck(`WA backup record healthy -> backup test pass`, /backup test pass/i.test(txt), txt); }
{ const { n, txt } = await waCase("otp test cheyu"); ck(`WA linked acct -> otp test pass, no otp sent`, /otp test pass/i.test(txt) && !store.get(`otp:${n}`), txt); }
{ const { txt } = await waCase("verify test cheyu"); ck(`WA linked acct -> verify test pass`, /verify test pass/i.test(txt), txt); }
{ const { n, s, txt } = await waCase("backup test aapu", n2 => { seedUppend(n2); return seedPend(n2, "screen-task"); });
  ck(`WA upload pend+mini pend backup test aapu -> test stop only, both kept`, /test aapesa/i.test(txt) && !!store.get(`uppend:${n}`) && pendKept(n, "screen-task", s), txt); }
{ const { n, txt } = await waCase("otp test vaddu", n2 => store.set(`chatsetupask:${n2}`, JSON.stringify({ kind: "keys", providers: ["groq"], at: Date.now() })));
  ck(`WA keys ask otp test vaddu -> decline only, ask kept, no otp sent`, /test cheyyaledhu/i.test(txt) && !!store.get(`chatsetupask:${n}`) && !store.get(`otp:${n}`), txt); }
{ // WA verify fail: phone points at a uid whose acct record is gone
  const n = OWNERS[waIdx++ % OWNERS.length]; resetWa(n);
  const uid = store.get(`ph:${n}`); const saved = store.get(`acct:${uid}`);
  store.delete(`acct:${uid}`);
  const ms = await waSend(n, "verify test cheyu"); const txt = waTexts(ms);
  ck(`WA acct record gone -> verify test fail, no fake pass`, /verify test fail/i.test(txt) && !/test pass/i.test(txt), txt);
  if (saved) store.set(`acct:${uid}`, saved);
}

console.log(`\n${passes}/${passes + fails} passed`);
process.exit(fails ? 1 : 0);
