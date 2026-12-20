// Chat phone-task battery (Ajju 2026-12-08 13:29 IST):
// "insta open chesi random ga oka id search chesi chupinchu" — a chat
// message that is a MULTI-STEP phone task (open an app, then do
// something in it, then show the result). It used to parse as a single
// one-shot "open" action, so the follow-up steps never happened and
// the task stalled after the app opened (main app backgrounds, its
// WebView freezes, no driver continues it). Now it becomes a chat
// phone task, driven step-by-step by the Worker brain (chatPhoneBrain)
// and executed by the app through the SAME bubble driver loop as the
// six-card phone tasks (runPhoneTask, 45s driver lock).
//
// Also covers the APP CHOOSER RULE (Ajju 2026-12-08 13:29 IST):
// his phone has two Instagrams ("1 insta" and "dual insta"). When a
// chooser appears, Julie must pick the MAIN app herself — NEVER ask
// the user. The rule lives in both brains (sixPhoneBrain for six-card
// tasks, chatPhoneBrain for chat tasks); the test asserts the rule
// text is in the prompt the brain actually receives, and that the
// driver surfaces the chooser state in the snapshot.
//
// Run: node chatphonetasktest.mjs
// Negative control (pre-fix code): DIVYA_SRC=/tmp/divya_orig.js node chatphonetasktest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const SRC_PATH = process.env.DIVYA_SRC || "./divya.js";
const SRC = readFileSync(new URL(SRC_PATH, import.meta.url), "utf8");
writeFileSync("/tmp/_divya_chatphone.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_chatphone.mjs").href)).default;

const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK: kek, RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "o/r", OWNERS: "919999999999", FRIENDS: "", GROQ_KEY: "", WA_TOKEN: "t", PHONE_ID: "1" };
const ctx = { ps: [], waitUntil(p) { this.ps.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };

let brainReply = ""; // canned groq chat-completion content for the phone brain
let brainPrompts = []; // every prompt sent to the groq chat-completions endpoint
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.groq.com/openai/v1/chat/completions")) {
    try { const b = JSON.parse(String(opts.body || "{}")); brainPrompts.push((b.messages || []).map(m => String(m.content || "")).join("\n---\n")); } catch {}
    return Response.json({ choices: [{ message: { content: brainReply } }] });
  }
  if (u.includes("api.groq.com/openai/v1/models")) return Response.json({ data: [{ id: "llama-3.3-70b-versatile", active: true }] });
  return new Response("nf", { status: 404 });
};

async function call(method, p, body, token) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, json: j, text: t };
}
async function drain() { await Promise.all(ctx.ps.splice(0)); await new Promise(res => setTimeout(res, 50)); }

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok   ", name); } else { fail++; console.log("FAIL ", name, extra); } };

const tok48 = () => Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
function mkUser(bare, email, name) {
  store.set(`acct:${bare}`, JSON.stringify({ uid: bare, name, email, phone: "", pphone: "", pw: "", pwv: 1, created: Date.now(), google: true }));
  const tok = tok48();
  store.set(`sess:${tok}`, `a:${bare}:1`);
  return { bare, n: "u_" + bare, tok, email };
}

const U = mkUser("b".repeat(24), "chatphone@example.test", "Chat Phone User");
store.set(`em:${U.email}`, U.bare);

// The phone brain needs a Groq key (chatWithFallback uses the user's
// own Groq pool first; an empty GROQ_KEY makes groq() return the
// "Sorry ra" line and the brain is unavailable). Same pattern as
// sixcardtest R12-pre: a dummy key, verified against the mocked
// Groq models endpoint.
{
  const gk = await call("POST", "/api/keys/save", { provider: "groq", key: "gsk-chatphone-test-dummy", consent: true }, U.tok);
  check("C0 groq key saved for the brain", gk.json && gk.json.ok === true, JSON.stringify(gk.json));
}

const GOAL = "insta open chesi random ga oka id search chesi chupinchu";
const CHOOSER_SNAP = { url: "", title: "", text: "Open with\nInstagram\nInstagram\nJust once\nAlways", elements: [], chooser: { isChooser: true, options: ["Instagram", "Instagram"] } };

// ---- C1: create a chat phone task ---------------------------------------
let taskId = "";
{
  const r = await call("POST", "/api/phone-task", { goal: GOAL }, U.tok);
  check("C1a create ok + kind chat", r.json && r.json.ok === true && r.json.task && r.json.task.kind === "chat" && r.json.task.state === "queued", JSON.stringify(r.json));
  check("C1b goal stored verbatim", r.json && r.json.task && r.json.task.goal === GOAL, JSON.stringify(r.json && r.json.task));
  taskId = r.json && r.json.task ? r.json.task.id : "";
  check("C1c task id issued", !!taskId, taskId);
  const bad = await call("POST", "/api/phone-task", { goal: "   " }, U.tok);
  check("C1d empty goal rejected", bad.json && bad.json.ok === false && bad.json.error === "bad_goal", JSON.stringify(bad.json));
}

// ---- C2: step — brain opens the app (open_app) --------------------------
{
  brainReply = JSON.stringify({ action: "open_app", text: "Instagram" });
  brainPrompts = [];
  const s = await call("POST", "/api/phone-task/step", { id: taskId, snapshot: { url: "", title: "", text: "", elements: [], chooser: null }, driver: "bubble-drv1" }, U.tok);
  check("C2a step returns open_app", s.json && s.json.ok === true && s.json.action && s.json.action.action === "open_app" && s.json.action.text === "Instagram", JSON.stringify(s.json));
  check("C2b chat brain prompt names the goal", brainPrompts.length > 0 && brainPrompts[brainPrompts.length - 1].includes(GOAL), (brainPrompts[brainPrompts.length - 1] || "").slice(0, 200));
}

// ---- C3: chooser rule — the brain prompt carries it ---------------------
{
  // The driver reads the chooser screen and the brain must pick the
  // MAIN app itself. The LLM is mocked here, so the assertion is on
  // the PROMPT the brain receives: the chooser rule must be in it,
  // and the chooser options must be surfaced in the user message.
  brainReply = JSON.stringify({ action: "tap_text", text: "Instagram" });
  brainPrompts = [];
  const s = await call("POST", "/api/phone-task/step", { id: taskId, snapshot: CHOOSER_SNAP, last: { op: "open_app", ok: true, detail: "Instagram open chesa" }, driver: "bubble-drv1" }, U.tok);
  const prompt = brainPrompts[brainPrompts.length - 1] || "";
  check("C3a chat brain prompt has the chooser rule", prompt.includes("APP CHOOSER RULE") && prompt.includes("tap the MAIN app") && prompt.includes("NEVER ask the user"), prompt.slice(0, 300));
  check("C3b chooser rule prefers non-dual", prompt.includes("dual") && prompt.includes("tap the OTHER one"), prompt.slice(0, 300));
  check("C3c chooser rule taps Always", prompt.includes("tap \"Always\""), prompt.slice(0, 300));
  check("C3d chooser state surfaced in the prompt", prompt.includes("APP CHOOSER ON SCREEN"), prompt.slice(0, 500));
  check("C3e step returns the brain tap", s.json && s.json.ok === true && s.json.action && s.json.action.action === "tap_text", JSON.stringify(s.json));
  check("C3f chat brain knows native split pane, never .com", prompt.includes("SURFACE RULE") && prompt.includes("split/mini pane") && prompt.includes("never open .com"), prompt.slice(0, 500));
}

// ---- C4: driver lock — a second driver gets busy ------------------------
{
  brainReply = JSON.stringify({ action: "type", text: "randomid" });
  const s = await call("POST", "/api/phone-task/step", { id: taskId, snapshot: { url: "", title: "", text: "Instagram search", elements: [], chooser: null }, last: { op: "tap_text", ok: true, detail: "" }, driver: "main-drv2" }, U.tok);
  check("C4a second driver gets busy:true", s.json && s.json.ok === true && s.json.busy === true, JSON.stringify(s.json));
  // The lock holder continues.
  const s2 = await call("POST", "/api/phone-task/step", { id: taskId, snapshot: { url: "", title: "", text: "Instagram search", elements: [], chooser: null }, last: { op: "tap_text", ok: true, detail: "" }, driver: "bubble-drv1" }, U.tok);
  check("C4b lock holder continues", s2.json && s2.json.ok === true && s2.json.action && s2.json.action.action === "type", JSON.stringify(s2.json));
}

// ---- C5: done + result ---------------------------------------------------
{
  brainReply = JSON.stringify({ action: "done", answer: "Instagram lo @randomid kanipinchindhi" });
  const s = await call("POST", "/api/phone-task/step", { id: taskId, snapshot: { url: "", title: "", text: "@randomid profile", elements: [], chooser: null }, last: { op: "type", ok: true, detail: "" }, driver: "bubble-drv1" }, U.tok);
  check("C5a done marks the task done", s.json && s.json.ok === true && s.json.action && s.json.action.action === "done" && s.json.task && s.json.task.state === "done", JSON.stringify(s.json));
  const g = await call("GET", "/api/phone-task?id=" + taskId, undefined, U.tok);
  check("C5b get returns the done task", g.json && g.json.ok === true && g.json.task && g.json.task.state === "done", JSON.stringify(g.json));
}

// ---- C6: one active task at a time (supersede) ---------------------------
{
  const r1 = await call("POST", "/api/phone-task", { goal: "youtube open chesi music play cheyu" }, U.tok);
  check("C6a second task created", r1.json && r1.json.ok === true && r1.json.task && r1.json.task.state === "queued", JSON.stringify(r1.json));
  const r2 = await call("POST", "/api/phone-task", { goal: "whatsapp open chesi amma ki hi pampu" }, U.tok);
  check("C6b third task created", r2.json && r2.json.ok === true && r2.json.task && r2.json.task.state === "queued", JSON.stringify(r2.json));
  const old = await call("GET", "/api/phone-task?id=" + (r1.json && r1.json.task && r1.json.task.id), undefined, U.tok);
  check("C6c older task superseded (failed)", old.json && old.json.task && old.json.task.state === "failed" && /superseded/.test(old.json.task.failReason || ""), JSON.stringify(old.json));
  const act = await call("GET", "/api/phone-task", undefined, U.tok);
  check("C6d GET active returns the newest task", act.json && act.json.ok === true && act.json.task && act.json.task.id === (r2.json && r2.json.task && r2.json.task.id), JSON.stringify(act.json));
}

// ---- C7: six-card brain also carries the chooser rule --------------------
// (Uses the six-card phone-task step with a chooser snapshot; the
// brain is mocked, so the assertion is on the prompt it receives.)
{
  // A six-card task needs a saved login; reuse the six-card test's
  // registry shape minimally: create the loop accounts first.
  const accounts = [0, 1, 2, 3, 4, 5].map(i => ({ idx: i, email: `six-test-${i + 1}@example.test`, pass: `SixTest-Pass-${i}-dummy` }));
  const sa = await call("POST", "/api/setup/servers/accounts", { accounts, consent: true }, U.tok);
  // Multi-account / 6-server setup is intentionally disabled (free-limit
  // safety): both doors must refuse honestly, never create accounts.
  check("C7a six accounts refused (disabled)", sa.json && sa.json.disabled === true, JSON.stringify(sa.json));
  const ct = await call("POST", "/api/setup/servers/phone-task", { accountIdx: 0 }, U.tok);
  const sixId = ct.json && ct.json.task ? ct.json.task.id : "";
  check("C7b six-card phone task refused (disabled)", !sixId && ct.json && ct.json.disabled === true, JSON.stringify(ct.json));
  if (sixId) {
    brainReply = JSON.stringify({ action: "tap_text", text: "Chrome" });
    brainPrompts = [];
    const s = await call("POST", "/api/setup/servers/phone-task/step", { id: sixId, snapshot: { url: "https://dash.cloudflare.com/sign-up", title: "", text: "Open with\nChrome\nFirefox\nJust once\nAlways", elements: [], chooser: { isChooser: true, options: ["Chrome", "Firefox"] } }, driver: "bubble-drv1" }, U.tok);
    const prompt = brainPrompts[brainPrompts.length - 1] || "";
    check("C7c six-card brain prompt has the chooser rule", prompt.includes("APP CHOOSER RULE") && prompt.includes("tap the MAIN app") && prompt.includes("NEVER ask the user"), prompt.slice(0, 300));
    check("C7d six-card step returns the brain tap", s.json && s.json.ok === true && s.json.action && s.json.action.action === "tap_text", JSON.stringify(s.json));
    check("C7e six-card brain knows mini surface is Julie's", prompt.includes("SURFACE RULE") && prompt.includes("mini browser"), prompt.slice(0, 500));
  }
}

// ---- C8: multi-step detector — assist turns the message into a task -----
{
  brainReply = "";
  const r = await call("POST", "/api/assist", { text: GOAL, tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C8a assist returns a phonetask action", r.json && r.json.action && r.json.action.type === "phonetask" && !!r.json.action.id, JSON.stringify(r.json));
  check("C8b assist reply says it is working on the phone", r.json && /Phone lo chesthunna/.test(r.json.reply || ""), JSON.stringify(r.json && r.json.reply));
  check("C8c the created task holds the goal", r.json && r.json.action && (() => { const t = JSON.parse(store.get(`phonetask:${U.n}:${r.json.action.id}`) || "null"); return t && t.kind === "chat" && t.goal === GOAL; })(), JSON.stringify(r.json && r.json.action));
  // A plain one-shot open must NOT become a phone task.
  const r2 = await call("POST", "/api/assist", { text: "insta open cheyu", tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C8d plain open stays a one-shot open (no phonetask)", !(r2.json && r2.json.action && r2.json.action.type === "phonetask"), JSON.stringify(r2.json && r2.json.action));
  check("C8e plain insta open launches installed app directly", r2.json && r2.json.action && r2.json.action.type === "phone" && r2.json.action.op === "open_app" && r2.json.action.text === "Instagram", JSON.stringify(r2.json && r2.json.action));
  const r3 = await call("POST", "/api/assist", { text: "Open crome", tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C8f crome typo opens Chrome app directly", r3.json && r3.json.action && r3.json.action.type === "phone" && r3.json.action.op === "open_app" && r3.json.action.text === "Chrome" && /Chrome open/.test(r3.json.reply || ""), JSON.stringify(r3.json));
}

// ---- C9: Ajju's exact YouTube wording parses to a clean play query ----
{
  const r = await call("POST", "/api/assist", { text: "Youtube lo latest telugu folk song play cheyu", tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C9a play action issued", r.json && r.json.action && r.json.action.type === "play", JSON.stringify(r.json));
  check("C9b query is clean", r.json && r.json.action && r.json.action.query === "latest telugu folk", JSON.stringify(r.json && r.json.action));
  check("C9c reply names Julie mini screen", r.json && /mini screen/.test(r.json.reply || ""), JSON.stringify(r.json && r.json.reply));
}

// ---- C10: dec20 loop BD — negated mini order + "phone lo" hijack ----
{
  const neg = await call("POST", "/api/assist", { text: "insta open cheyyaku, search kuda cheyyaku", tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C10a negated multi-step creates NO phonetask", !(neg.json && neg.json.action && neg.json.action.type === "phonetask"), JSON.stringify(neg.json && neg.json.action));
  const ph = await call("POST", "/api/assist", { text: "phone lo whatsapp open chesi amma ki hi pampaku", tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C10b 'phone lo ... pampaku' is NOT a dialer call", !(ph.json && ph.json.action && ph.json.action.type === "call"), JSON.stringify(ph.json));
  const pos = await call("POST", "/api/assist", { text: "whatsapp open chesi amma ki hi pampu", tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C10c Telugu pampu second step IS a phonetask", pos.json && pos.json.action && pos.json.action.type === "phonetask", JSON.stringify(pos.json && pos.json.action));
  const callPos = await call("POST", "/api/assist", { text: "phone amma", tz: "Asia/Kolkata" }, U.tok);
  await drain();
  check("C10d plain 'phone amma' still a call", callPos.json && callPos.json.action && callPos.json.action.type === "call", JSON.stringify(callPos.json));
}

console.log(`\nchatphonetasktest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
