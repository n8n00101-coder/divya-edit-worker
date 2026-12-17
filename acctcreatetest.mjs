// v103 account-creation Worker rig: profile-serialization guard +
// AWAITING_USER ask storage / chat routing, in the kaggleworkertest
// style (in-memory KV, stubbed fetch, real fetch handler).
//
// Proves:
//  - an active profile-mode setup chain REFUSES a browse start, and
//    an active browse job REFUSES a profile-mode setup/start — while
//    an explicitly ephemeral chain is exempt (the guard, both ways);
//  - a runner progress post with an awaiting block stores it on the
//    job record and appends the ask to the user's chat history
//    EXACTLY ONCE per ask (heartbeat re-posts don't duplicate it; a
//    re-ask with a new id appends again);
//  - a code-shaped chat reply is delivered to the waiting job as
//    userInput, and Julie's confirmation never echoes the code;
//  - a non-code chat message is NOT consumed by the ask;
//  - setup/status never exposes userInput or the delivered code;
//  - setup/answer validates by kind (bad phone value rejected).
import path from "node:path";
import { pathToFileURL } from "node:url";

const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0;
function check(cond, label) {
  console.log((cond ? "PASS " : "FAIL ") + label);
  if (!cond) fails++;
}

const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list() { return { keys: [...store.keys()].map(name => ({ name })) }; },
};
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "acct-test", name: "Test" }] });
  return new Response("stub-404", { status: 404 });
};

const NUM = "919876543210";
const TOKEN = "a".repeat(48); // appAuth requires exactly 48 hex chars
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = {
  KV, APP_KEK: kek, RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_testtoken",
  GH_REPO: "owner/repo", OWNERS: NUM, FRIENDS: "", GROQ_KEY: "",
};
const ctx = { waitUntil() {}, passThroughOnException() {} };
store.set(`sess:${TOKEN}`, NUM);

const worker = (await import(pathToFileURL(path.join(HERE, "cfworker", "divya.js")).href)).default;

async function call(method, p, body, headers = {}) {
  const req = new Request("https://divya.test" + p, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${TOKEN}`, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const r = await worker.fetch(req, env, ctx);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
async function runner(method, p, body) {
  const req = new Request("https://divya.test" + p, {
    method,
    headers: { "content-type": "application/json", "x-runner-key": "test-runner" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const r = await worker.fetch(req, env, ctx);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const getRec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const histText = () => (getRec(`h:${NUM}`) || []).map(m => m.content || "").join("\n");
const countOcc = (hay, needle) => hay.split(needle).length - 1;

// ---------- (0) the profile-serialization guard, both ways ----------
// Direction 1: an active profile chain blocks a browse start.
store.set(`setupchain:${NUM}`, JSON.stringify({ providers: ["kaggle"], current: "joba1", browser: "profile", at: Date.now(), upd: Date.now() }));
store.set("setupjob:joba1", JSON.stringify({ job: "joba1", user: NUM, provider: "kaggle", state: "running", step: "signup", upd: Date.now() }));
let r = await call("POST", "/api/setup/browse/start", { task: "look something up" });
check(r.json && r.json.ok === false && r.json.busy === true && !store.has(`browsecur:${NUM}`),
  "guard: active profile chain refuses a browse start (no browse job created)");

// Direction 2: an active browse job blocks a profile-mode chain start.
// (The current browse job is tracked by the browsecur:<n> pointer to a
// setupjob: record — browseJobFor's contract.)
store.delete(`setupchain:${NUM}`); store.delete("setupjob:joba1");
store.set(`browsecur:${NUM}`, JSON.stringify({ job: "jobb1", at: Date.now() }));
store.set("setupjob:jobb1", JSON.stringify({ job: "jobb1", user: NUM, provider: "browse", state: "running", step: "browsing", upd: Date.now() }));
r = await call("POST", "/api/setup/start", { email: "user@example.com", providers: ["kaggle"] });
check(r.json && r.json.ok === false && r.json.profileBusy === true && !store.has(`setupchain:${NUM}`),
  "guard: active browse job refuses a profile-mode setup/start");
// …but an explicitly ephemeral chain never touches the profile: exempt.
r = await call("POST", "/api/setup/start", { email: "user@example.com", providers: ["kaggle"], browser: "ephemeral" });
check(!r.json || r.json.profileBusy !== true, "guard: ephemeral chain is exempt from the profile guard");
store.delete(`setupchain:${NUM}`); store.delete(`browsecur:${NUM}`);
for (const k of [...store.keys()]) if (k.startsWith("setupjob:")) store.delete(k);

// ---------- awaiting: stored once, asked once ----------
store.set(`setupchain:${NUM}`, JSON.stringify({ providers: ["kaggle"], current: "jobc1", browser: "profile", at: Date.now(), upd: Date.now() }));
store.set("setupjob:jobc1", JSON.stringify({ job: "jobc1", user: NUM, provider: "kaggle", state: "running", step: "phone-verify", upd: Date.now() }));
const PROMPT1 = "Kaggle phone code vachindhi — chat lo code cheppu.";
const aw1 = { id: "kaggle-otp-1700000000-1", provider: "kaggle", kind: "otp", prompt: PROMPT1, at: Date.now(), expires: Date.now() + 600000, attempts: 1 };
r = await runner("POST", "/api/setup/runner/progress?job=jobc1", { state: "paused", step: "await-otp", reason: "sms", awaiting: aw1 });
let job = getRec("setupjob:jobc1");
check(r.status === 200 && job && job.awaiting && job.awaiting.id === aw1.id,
  "awaiting: progress post stores the structured ask on the job record");
check(countOcc(histText(), PROMPT1) === 1, "awaiting: the ask lands in the user's chat history exactly once");
// heartbeat re-post of the SAME ask: no duplicate chat line.
r = await runner("POST", "/api/setup/runner/progress?job=jobc1", { state: "paused", step: "await-otp", reason: "sms", awaiting: aw1 });
check(countOcc(histText(), PROMPT1) === 1, "awaiting: heartbeat re-post does not duplicate the chat ask");
// re-ask (attempt 2, new id + new prompt): appended again.
const PROMPT2 = "Aa code accept avvaledu — correct code malli cheppu.";
const aw2 = { ...aw1, id: "kaggle-otp-1700000300-2", prompt: PROMPT2, attempts: 2, at: Date.now(), expires: Date.now() + 600000 };
r = await runner("POST", "/api/setup/runner/progress?job=jobc1", { state: "paused", step: "await-otp", reason: "sms", awaiting: aw2 });
check(countOcc(histText(), PROMPT2) === 1 && getRec("setupjob:jobc1").awaiting.id === aw2.id,
  "awaiting: a re-ask replaces the ask and appends a new chat line");

// ---------- chat routing: the reply is the answer ----------
r = await call("POST", "/api/chat", { text: "482916" });
job = getRec("setupjob:jobc1");
check(job && job.userInput && job.userInput.value === "482916" && job.userInput.askId === aw2.id,
  "chat: a code-shaped reply is delivered to the waiting job (askId-matched)");
check(r.json && typeof r.json.reply === "string" && !r.json.reply.includes("482916"),
  "chat: Julie's confirmation never echoes the code");
// a non-code message is NOT an answer: fresh ask, chat about something else.
store.set("setupjob:jobc1", JSON.stringify({ job: "jobc1", user: NUM, provider: "kaggle", state: "paused", step: "await-otp", awaiting: { ...aw2, id: "kaggle-otp-1700000600-1", attempts: 1 }, upd: Date.now() }));
r = await call("POST", "/api/chat", { text: "weather ela undi?" });
job = getRec("setupjob:jobc1");
check(!job.userInput, "chat: a non-code message is not consumed by the OTP ask");
// setup/status must never expose the delivered value.
store.set("setupjob:jobc1", JSON.stringify({ ...(getRec("setupjob:jobc1") || {}), userInput: { value: "482916", askId: "kaggle-otp-1700000600-1", at: Date.now() } }));
r = await call("GET", "/api/setup/status");
check(r.text && !r.text.includes("userInput") && !r.text.includes("482916"),
  "status: setup/status strips userInput (the code never reaches the app payload)");

// ---------- setup/answer endpoint: same delivery, kind-validated ----------
store.set(`setupchain:${NUM}`, JSON.stringify({ providers: ["kaggle"], current: "jobd1", browser: "profile", at: Date.now(), upd: Date.now() }));
store.set("setupjob:jobd1", JSON.stringify({ job: "jobd1", user: NUM, provider: "kaggle", state: "paused", step: "await-field",
  awaiting: { id: "kaggle-field-1700000900-1", provider: "kaggle", kind: "field", field: "phone", prompt: "phone number cheppu", at: Date.now(), expires: Date.now() + 900000, attempts: 1 }, upd: Date.now() }));
r = await call("POST", "/api/setup/answer", { value: "not-a-phone" });
check(r.json && r.json.ok === false && r.json.error === "bad-value" && !getRec("setupjob:jobd1").userInput,
  "answer: an invalid phone value is rejected, nothing delivered");
r = await call("POST", "/api/setup/answer", { value: "+91 98765 43210" });
job = getRec("setupjob:jobd1");
check(r.json && r.json.ok === true && job.userInput && job.userInput.value === "+919876543210",
  "answer: a valid phone value is normalized and delivered to the waiting job");

// ---------- v127: secure passcard + saved-login consume ----------
const SECRET_PW = "CorrectHorse9!";
r = await call("POST", "/api/setup/passcard", { provider: "kaggle", email: "user@example.com", password: SECRET_PW });
check(r.json && r.json.ok === true && !r.text.includes(SECRET_PW) && !!getRec(`ulogin:${NUM}:kaggle`)?.ct,
  "passcard: provider password is sealed, response never echoes it");
r = await call("GET", "/api/setup/passcard");
check(r.json && r.json.ok === true && (r.json.logins || []).some(l => l.provider === "kaggle") && !r.text.includes(SECRET_PW),
  "passcard: GET reports saved-state only, never the value");
r = await call("POST", "/api/setup/passcard", { provider: "kaggle", password: "short" });
check(r.json && r.json.ok === false, "passcard: a too-short password is rejected");
// consume: a chain rides the saved login into the job. Safe-deploy
// gate (5ac69b3): only gemini-OAuth and cloudflare-with-sealed-token
// dispatch a job; automated signup providers fail closed, so the
// consume proof runs on the cloudflare token job.
await call("POST", "/api/keys/save", { provider: "cloudflare", key: "cf-test-" + "k".repeat(32), consent: true });
await call("POST", "/api/setup/passcard", { provider: "cloudflare", email: "user@example.com", password: SECRET_PW });
for (const k of [...store.keys()]) if (k.startsWith("setupjob:") || k.startsWith("setupchain:")) store.delete(k);
r = await call("POST", "/api/setup/start", { email: "other@example.com", providers: ["cloudflare"], browser: "ephemeral" });
job = getRec(`setupchain:${NUM}`) ? getRec("setupjob:" + getRec(`setupchain:${NUM}`).current) : null;
check(job && job.pass === SECRET_PW && job.email === "user@example.com" && job.savedLogin === true,
  "consume: the saved login rides the runner job automatically (no re-ask)");
r = await call("GET", "/api/setup/status");
check(r.text && !r.text.includes(SECRET_PW), "consume: setup/status never exposes the saved password");
// chain pass reuse: a stored chain password survives a fresh start.
r = await call("POST", "/api/setup/passcard", { provider: "chain", password: "ChainPass77!" });
const ctBefore = getRec(`upass:${NUM}`)?.ct;
await call("POST", "/api/setup/passcard/delete", { provider: "cloudflare" }); // else the saved login (correctly) overrides the chain pass on the job
for (const k of [...store.keys()]) if (k.startsWith("setupjob:") || k.startsWith("setupchain:")) store.delete(k);
r = await call("POST", "/api/setup/start", { email: "user@example.com", providers: ["cloudflare"], browser: "ephemeral" }); // gate: cloudflare token job (groq signup fail-closed)
job = getRec(`setupchain:${NUM}`) ? getRec("setupjob:" + getRec(`setupchain:${NUM}`).current) : null;
check(job && job.pass === "ChainPass77!" && getRec(`upass:${NUM}`)?.ct === ctBefore,
  "reuse: setup/start reuses the sealed chain password instead of overwriting it");
// chat never takes a password.
r = await call("POST", "/api/chat", { text: "password: hunter2secret" });
check(r.json && /secure card/i.test(r.json.reply || "") && !histText().includes("hunter2secret"),
  "chat: a password offered in chat is refused and redacted from history");
// a password field ask is refused at delivery.
store.set(`setupchain:${NUM}`, JSON.stringify({ providers: ["kaggle"], current: "jobp1", browser: "profile", at: Date.now(), upd: Date.now() }));
store.set("setupjob:jobp1", JSON.stringify({ job: "jobp1", user: NUM, provider: "kaggle", state: "paused", step: "await-field",
  awaiting: { id: "kaggle-field-pw-1", provider: "kaggle", kind: "field", field: "password", prompt: "password cheppu", at: Date.now(), expires: Date.now() + 900000, attempts: 1 }, upd: Date.now() }));
r = await call("POST", "/api/setup/answer", { value: "whatever123" });
check(r.json && r.json.ok === false && r.json.error === "passcard" && !getRec("setupjob:jobp1").userInput,
  "answer: a password field is never delivered through chat/answer");

// ---------- v127: YouTube probe classification ----------
let ytMode = "apiwall";
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  if (u.includes("youtube/v3/channels")) {
    if (ytMode === "apiwall") return new Response(JSON.stringify({ error: { errors: [{ reason: "accessNotConfigured" }] } }), { status: 403, headers: { "content-type": "application/json" } });
    if (ytMode === "signup") return new Response(JSON.stringify({ error: { errors: [{ reason: "youtubeSignupRequired" }] } }), { status: 404, headers: { "content-type": "application/json" } });
    if (u.includes("managedByMe=true")) return new Response(JSON.stringify({ items: [{ id: "UCbrand1", snippet: { title: "Brand Channel" } }] }), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return new Response("stub-404", { status: 404 });
};
store.set(`tok:${NUM}:youtube`, JSON.stringify({ access_token: "yt-tok", at: Date.now(), expires_in: 3600, who: "(ee account lo YouTube channel kanipinchaledu)", noChannel: true }));
store.set(`gaccts:${NUM}`, JSON.stringify({ list: [{ id: "acct1", email: "user@example.com", yt: true, gmail: false, ytChannel: "", ytChannelId: "", ytNoChannel: true, state: "unknown", at: Date.now(), ytProbeAt: 0 }], def: "acct1" }));
r = await call("GET", "/api/connect");
let acct = (r.json?.accounts || [])[0] || {};
check(acct.ytWall === "apiwall" && acct.ytNoChannel === false,
  "youtube: a disabled-API 403 is named apiwall, never 'no channel'");
ytMode = "signup";
store.set(`gaccts:${NUM}`, JSON.stringify({ list: [{ ...acct, ytProbeAt: 0, ytWall: "apiwall" }], def: "acct1" }));
r = await call("GET", "/api/connect");
acct = (r.json?.accounts || [])[0] || {};
check(acct.ytNoChannel === true && !acct.ytWall,
  "youtube: youtubeSignupRequired is the true no-channel");
ytMode = "brand";
store.set(`gaccts:${NUM}`, JSON.stringify({ list: [{ ...acct, ytProbeAt: 0 }], def: "acct1" }));
r = await call("GET", "/api/connect");
acct = (r.json?.accounts || [])[0] || {};
check(acct.ytChannel === "Brand Channel" && acct.ytNoChannel === false && !acct.ytWall,
  "youtube: a Brand-Account channel is found via managedByMe and heals the flag");

console.log("");
if (fails) { console.log(`acctcreatetest.mjs: ${fails} FAIL`); process.exit(1); }
console.log("acctcreatetest.mjs: ALL PASS");
