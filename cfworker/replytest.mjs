// v117 (Nod Phase 1.5) REPLY-SYSTEM battery: drives the REAL Worker
// /webhook (WhatsApp) and /api/chat (app) handlers with a stubbed
// brain, replaying the reply-failure classes Phase 1.5 targets:
//  - unasked style/options MENU DUMP from the brain (2026-11-16 class)
//  - FABRICATED progress in the APP path (WA got the net in v109;
//    the app never did — 2026-11-17 fabrication class)
//  - REPLY_SYSTEM block present in BOTH surfaces' system prompts
//  - asked-for styles pass through; normal short replies untouched;
//    exactly ONE reply per message.
// Run: node replytest.mjs [--verbose]. Exit 0 = all expectations met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

const VERBOSE = process.argv.includes("--verbose");
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_replytest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_replytest.mjs").href)).default;

const USER = "919999999999";
const CHAT_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) {
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}

let outbox = [], dispatches = [], brainImpl = async () => "Sare.", lastBrainMsgs = null;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) {
    let body = {}; try { body = JSON.parse(opts.body || "{}"); } catch {}
    if (body.type === "text" && body.text && body.text.body) outbox.push({ to: body.to, text: body.text.body });
    return Response.json({ messages: [{ id: "wamid.test" }] });
  }
  if (u.includes("api.groq.com") && u.includes("/models")) return Response.json({ data: CHAT_MODELS.map(id => ({ id, active: true })) });
  if (u.includes("api.groq.com") && u.includes("/chat/completions")) {
    let msgs = []; try { msgs = JSON.parse(opts.body || "{}").messages || []; } catch {}
    lastBrainMsgs = msgs;
    const content = await brainImpl(msgs);
    return Response.json({ choices: [{ message: { content } }] });
  }
  if (u.includes("api.github.com") && u.includes("/dispatches")) { dispatches.push({ url: u }); return new Response(null, { status: 204 }); }
  if (u.includes("openrouter.ai") || u.includes("generativelanguage.googleapis.com")) return Response.json({ error: "stub-down" }, { status: 500 });
  return new Response("stub-404", { status: 404 });
};

let seq = 0;
function makeWorld() {
  const kv = new KVStub();
  const env = {
    KV: kv, OWNERS: USER, FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111",
    GH_TOKEN: "ght-test", RUNNER_KEY: "rk-test", JWT_SECRET: "jwt-test", WA_APP_SECRET: "",
    APP_KEK: Buffer.alloc(32, 7).toString("base64"), FORWARD_SECRET: "",
  };
  outbox = []; dispatches = [];
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function send(world, text) {
  const before = outbox.length;
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const body = { entry: [{ changes: [{ field: "messages", value: { messages: [{ from: USER, id: "m" + (++seq), type: "text", text: { body: text } }] } }] }] };
  const req = new Request("https://worker.test/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return outbox.slice(before).filter(o => o.to === USER).map(o => o.text);
}
async function appChat(world, text, extra = {}) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const asUser = extra.__user || USER; const tok = asUser === USER ? "a".repeat(48) : "b".repeat(48);
  const req = new Request("https://worker.test/api/chat", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + tok }, body: JSON.stringify({ text, lang: "te", ...extra }) });
  await world.kv.put("sess:" + tok, asUser);
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  return res.json().catch(() => ({}));
}

const MENU = "Choose a style for your video:\n1. Bold — big outline text\n2. Neon — glowing colours\n3. Minimal — clean and simple\n4. Cinematic — film look\n5. Vintage — retro feel\n6. Glitch — RGB glitch effect\nYe style kavali? Pick one.";
const FAB = "Your work is 30% complete — script outline finished, voice-over recording queued, visuals sourcing now.";
let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

// R1 — WA: unasked menu dump collapses; REPLY_SYSTEM in WA prompt; one reply; no dispatch
{
  const w = makeWorld(); brainImpl = async () => MENU;
  const r = await send(w, "Space gurinchi cheppu");
  check("R1 one reply", r.length === 1, JSON.stringify(r));
  check("R1 menu collapsed", r.length === 1 && /Style nene choose chestha/.test(r[0]) && !/Neon/.test(r[0]), (r[0] || "").slice(0, 160));
  check("R1 REPLY_SYSTEM in WA sys", !!lastBrainMsgs && lastBrainMsgs.some(m => /REPLY SYSTEM/.test(String(m.content || ""))));
  check("R1 no dispatch", dispatches.length === 0);
}
// R2 — WA: normal short brain reply passes through untouched
{
  const w = makeWorld(); brainImpl = async () => "Naa favourite pista green colour.";
  const r = await send(w, "Julie neeku favourite colour enti?");
  check("R2 passthrough", r.length === 1 && /pista green/.test(r[0] || ""), (r[0] || "").slice(0, 160));
}
// R3 — WA: fabricated progress never reaches the user (v109 net replay)
{
  const w = makeWorld(); brainImpl = async () => FAB;
  const r = await send(w, "Aa pani em ayindhi?");
  const j = r.join("\n");
  check("R3 no fabrication", r.length >= 1 && !/%|script outline|visuals sourcing/i.test(j), j.slice(0, 160));
}
// R4 — APP: unasked menu dump collapses; REPLY_SYSTEM in app prompt
{
  const w = makeWorld(); brainImpl = async () => MENU;
  const res = await appChat(w, "Space gurinchi cheppu");
  check("R4 app menu collapsed", /Style nene choose chestha/.test(res.reply || "") && !/Neon/.test(res.reply || ""), (res.reply || "").slice(0, 160));
  check("R4 REPLY_SYSTEM in app sys", !!lastBrainMsgs && lastBrainMsgs.some(m => /REPLY SYSTEM/.test(String(m.content || ""))));
}
// R5 — APP: fabricated progress is replaced (Phase 1.5 parity — pre-fix this leaked verbatim)
{
  const w = makeWorld(); brainImpl = async () => FAB;
  const res = await appChat(w, "Ninna cheppina pani gurinchi cheppu");
  check("R5 app fabrication replaced", !/%|script outline|visuals sourcing/i.test(res.reply || "") && /confirm cheyalenu/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}
// R6 — APP: user ASKS for styles -> menu passes through
{
  const w = makeWorld(); brainImpl = async () => MENU;
  const res = await appChat(w, "Styles em unnay? List cheppu");
  check("R6 asked menu passes", /Neon/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}
// R7 — APP: normal short reply untouched by both guards
{
  const w = makeWorld(); brainImpl = async () => "Space lo 8 planets unnayi, Jupiter anniyikanna peddadhi.";
  const res = await appChat(w, "Space gurinchi okka line cheppu");
  check("R7 app passthrough", /Jupiter/.test(res.reply || ""), (res.reply || "").slice(0, 160));
}
// R8 — APP (2026-11-19 screenshot, defect 2): a NAMED-provider setup
// order with NO Cerebras state anywhere gets the true state in one
// line — never the canned R48 paragraph, never a done-claim.
{
  const w = makeWorld(); brainImpl = async () => "Sorry, I can't help.";
  const res = await appChat(w, "Cerebras acc create chesi , api key automatic ga conncet chesko");
  check("R8 cerebras not-started line", /Cerebras/.test(res.reply || "") && /start avvaledhu/.test(res.reply || ""), (res.reply || "").slice(0, 200));
  check("R8 no canned paragraph", !/my job, not yours/.test(res.reply || ""), (res.reply || "").slice(0, 200));
  check("R8 no done claim", !/Setup is done|setup done/i.test(res.reply || ""), (res.reply || "").slice(0, 200));
}
// R9 — APP (defect 2): with a verified Cerebras key on record, the same
// order answers from the read-back: connected, one line.
{
  const w = makeWorld(); brainImpl = async () => "Sorry, I can't help.";
  await w.kv.put(`ukey:${USER}:cerebras`, JSON.stringify({ ok: true, at: 1, source: "divya" }));
  const res = await appChat(w, "Cerebras acc create chesi , api key automatic ga conncet chesko");
  check("R9 cerebras connected line", /Cerebras/.test(res.reply || "") && /connect ayyi undhi/.test(res.reply || ""), (res.reply || "").slice(0, 200));
}
// R10 — APP (defect 2): with the chain paused ON Cerebras, the answer
// states the pause (from the job record), not a generic pitch.
{
  const w = makeWorld(); brainImpl = async () => "Sorry, I can't help.";
  await w.kv.put(`setupchain:${USER}`, JSON.stringify({ providers: ["cerebras"], current: "jobx1", done: [], failed: [] }));
  await w.kv.put("setupjob:jobx1", JSON.stringify({ provider: "cerebras", state: "paused", pauseReason: "sms" }));
  const res = await appChat(w, "Cerebras setup em ayindhi?");
  check("R10 cerebras paused line", /Cerebras/.test(res.reply || "") && /pause lo undhi/.test(res.reply || ""), (res.reply || "").slice(0, 200));
}
// R11 — APP (2026-11-19 screenshot, defect 3a): "Cloude tho connect ayi
// unnava" is answered from the truth sheet (NOT connected to Claude) —
// the model's canned refusal never surfaces.
{
  const w = makeWorld(); brainImpl = async () => "Sorry, I can't help.";
  const res = await appChat(w, "Cloude tho connect ayi unnava");
  check("R11 truth sheet answers", /Claude tho connect avvaledhu/.test(res.reply || "") && /Julie/.test(res.reply || ""), (res.reply || "").slice(0, 240));
  check("R11 no refusal", !/can(?:'|’)t help/i.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R12 — APP (defect 3b): an ordinary question whose model answer is the
// canned refusal gets the honest brain-down line instead (refusal net).
{
  const w = makeWorld(); brainImpl = async () => "Sorry, I can't help.";
  const res = await appChat(w, "Space gurinchi cheppu");
  check("R12 refusal netted", !/can(?:'|’)t help/i.test(res.reply || "") && /andubatulo ledhu/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}

// R13 — APP (2026-12-05 screenshot): "Enni keys unnay ipduu" reads
// the live key records once, in Romanized Telugu — never the brain's
// duplicated English "I don't have the current count".
{
  const w = makeWorld(); brainImpl = async () => "Sorry, I don't have the current count of keys.Sorry, I don't have the current count of keys.";
  await w.kv.put(`ukey:${USER}:groq`, JSON.stringify({ ok: true, at: 1, source: "divya" }));
  await w.kv.put(`ukey:${USER}:gemini`, JSON.stringify({ ok: true, at: 1, source: "divya" }));
  const res = await appChat(w, "Enni keys unnay ipduu");
  check("R13 keys count from records", /2 working API keys unnay/.test(res.reply || "") && !/Sorry|don't have/.test(res.reply || ""), (res.reply || "").slice(0, 200));
}
// R14 — APP: a brain reply with the same sentence twice collapses to
// one sentence (one message -> one reply).
{
  const w = makeWorld(); brainImpl = async () => "Space lo 8 planets unnayi. Space lo 8 planets unnayi.";
  const res = await appChat(w, "Space gurinchi okka line cheppu");
  check("R14 duplicate sentence collapsed", (res.reply || "") === "Space lo 8 planets unnayi.", (res.reply || "").slice(0, 200));
}

// R15 — APP (v153 screenshot): name-only message gets one plain line, no emoji.
{
  const w = makeWorld(); brainImpl = async () => "Unnane Ajju \u{1F60A} Cheppu, em kavali?";
  const res = await appChat(w, "Ajju");
  check("R15 name-only plain", (res.reply || "") === "Unna ajju. Em kavali?", (res.reply || "").slice(0, 160));
}
// R16 — APP (v153 screenshot): secret-keys ask gets one plain correct line.
{
  const w = makeWorld(); brainImpl = async () => "Secret keys nenu cheppanu — cheppu, chese.";
  const res = await appChat(w, "Julie app ante nee secret keys chepu");
  check("R16 secret ask plain", /Secret keys nenu cheppanu ajju/.test(res.reply || "") && !/chese\b/.test(res.reply || ""), (res.reply || "").slice(0, 200));
}
// R17 — APP (v153 screenshot): an edited message replaces its history turn.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  await appChat(w, "Verey visual styels lo chulinchu ani chepa");
  await appChat(w, "Verey visual styels lo chupinchu ani chepa", { edited: true });
  const h = JSON.parse((await w.kv.get("h:" + USER)) || "[]");
  const users = h.filter(m => m.role === "user").map(m => m.content);
  check("R17 edit replaces turn", users.length === 1 && /chupinchu/.test(users[0]) && !/chulinchu/.test(users.join(" ")), JSON.stringify(users).slice(0, 200));
}

// R18 — APP (v155 screenshot): after a FAILED video, bare "Cheyu"
// restarts THAT video — never the upload-waiting line.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  await w.kv.put(`hist:${USER}:3`, JSON.stringify({ n: 3, state: "failed", topic: "Oka pedha ocean lo pedha cruise ship velthunatu ai videos 10 sec ai chesi ivvu", job: "j3" }));
  await w.kv.put(`histcount:${USER}`, "3");
  const res = await appChat(w, "Cheyu");
  check("R18 cheyu after failure restarts video", !/upload emi wait/.test(res.reply || "") && /malli start|start avvaledu|tokens/i.test(res.reply || ""), (res.reply || "").slice(0, 240));
  check("R18 topic echo clean", !/\bO\.\s/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R19 — APP (v155 screenshot): "1st video cheyu" on a failed video
// never produces upload copy for a video that does not exist.
{
  const w = makeWorld(); brainImpl = async () => "YouTube + Instagram copy. Title: X. Hashtags: #AI. Upload cheyala?";
  await w.kv.put(`hist:${USER}:1`, JSON.stringify({ n: 1, state: "failed", topic: "Oka pedha ocean cruise ship", job: "j1" }));
  await w.kv.put(`histcount:${USER}`, "1");
  const res = await appChat(w, "1st video cheyu");
  check("R19 no upload copy for failed video", !/Hashtags:|Upload cheyala/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R20 — APP (v155 screenshot): "Ah video ivvu naaku" answers in one
// language (Telugu), never the mixed English opener.
{
  const w = makeWorld(); brainImpl = async () => "The 1st video never finished — its job failed.";
  await w.kv.put(`hist:${USER}:1`, JSON.stringify({ n: 1, state: "failed", topic: "Oka pedha ocean cruise ship", job: "j1" }));
  await w.kv.put(`histcount:${USER}`, "1");
  const res = await appChat(w, "Ah video ivvu naaku");
  check("R20 one language reply", !/never finished/.test(res.reply || "") && /finish avvaledhu|malli start|ready ayyindhi/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}


// R21 — APP (v181, Ajju screenshot 2026-12-06): the failed job is NOT
// the latest hist entry (a duplicate start sits above it) — bare
// "Cheyu" must still restart the failed video, never upload copy.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  await w.kv.put(`hist:${USER}:3`, JSON.stringify({ n: 3, state: "running", topic: "Oka pedha ocean cruise ship", job: "j3" }));
  await w.kv.put(`hist:${USER}:2`, JSON.stringify({ n: 2, state: "failed", topic: "Oka pedha ocean cruise ship", job: "j2" }));
  await w.kv.put(`histcount:${USER}`, "3");
  const res = await appChat(w, "Cheyu");
  check("R21 cheyu restarts when failed is not latest", !/upload emi wait/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R22 — APP (v181, Ajju screenshot 2026-12-06): a Romanized Telugu
// create ask full of English nouns still replies in Romanized
// Telugu, never the English "Starting now" line.
{
  const w = makeWorld(); brainImpl = async () => "Sare, start chesa.";
  const res = await appChat(w, "Oka pedha ocean lo pedha cruise ship velthunatu ai videos 10 sec ai video chesi ivvu");
  check("R22 romanized telugu reply", !/Starting now|I'll make everything/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}

// R23 — APP (v183/v185, Ajju screenshots 2026-12-06): "Hiii" has no
// language signal of its own — in a Romanized Telugu conversation it
// gets a Telugu greeting, never a stale job-status line, even when
// the app language setting is English and a job is on record.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  await w.kv.put(`h:${USER}`, JSON.stringify([{ role: "user", content: "Oka pedha ocean lo cruise ship video chesi ivvu" }, { role: "assistant", content: "Sare, start chesa." }]));
  await w.kv.put(`appjob:${USER}`, JSON.stringify({ at: Date.now(), brief: "Oka pedha ocean cruise ship", job: "j9", num: 1 }));
  const res = await appChat(w, "Hiii", { lang: "en" });
  check("R23 greeting follows conversation language", /Hi! Nenu ikkade unnanu/.test(res.reply || "") && !/record lo undhi|tayaru avuthondi|Your video job is on record|hasn't updated/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R24 — APP (v183): a brain reply carrying the English job-status
// line is replaced by the deterministic Telugu status reply.
{
  const w = makeWorld(); brainImpl = async () => "Your video job is on record — cruise ship. Its state hasn't updated in my records yet; I'll send it here when it's ready.";
  await w.kv.put(`appjob:${USER}`, JSON.stringify({ at: Date.now(), brief: "Oka pedha ocean cruise ship", job: "j9", num: 1 }));
  const res = await appChat(w, "Cruise ship video sangathi enti", { lang: "en" });
  check("R24 english status line replaced", !/Your video job is on record|hasn't updated|state:/.test(res.reply || "") && /record lo undhi|finish avvaledhu/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R25 — APP (v183): "Fast ga ivvu video" answers in Romanized
// Telugu, never the English on-record line.
{
  const w = makeWorld(); brainImpl = async () => "Your video job is on record — cruise ship. I'll send it here when it's ready.";
  await w.kv.put(`appjob:${USER}`, JSON.stringify({ at: Date.now(), brief: "Oka pedha ocean cruise ship", job: "j9", num: 1 }));
  const res = await appChat(w, "Fast ga ivvu video", { lang: "en" });
  check("R25 fast ga ivvu telugu status", !/Your video job is on record|I'll send it here/.test(res.reply || "") && /record lo undhi|tayaru avuthondi|malli start|start chesa/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}

// R26 — APP (v185, Ajju screenshot 2026-12-06 11:09 IST): the typo
// greeting "Hllo" gets a greeting reply — never the stale YouTube
// channel status line from the previous task (context bleed).
{
  const w = makeWorld(); brainImpl = async () => "YouTube lo Who Taught Us channel open chesthunna, latest long video play chestunnanu.";
  await w.kv.put(`h:${USER}`, JSON.stringify([{ role: "user", content: "Youtube lo who taught us channel open cheyy" }, { role: "assistant", content: "Channel open chesthunna." }]));
  await w.kv.put(`appjob:${USER}`, JSON.stringify({ at: Date.now(), brief: "Who Taught Us channel", job: "j9", num: 1 }));
  const res = await appChat(w, "Hllo", { lang: "en" });
  check("R26 Hllo greeting not stale status", /Hi!|Unna ajju/.test(res.reply || "") && !/Who Taught Us|latest long video|chestunnanu/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R27 — APP (v185): the output guard rewrites "chestunnanu" on brain
// replies too, not only deterministic lines.
{
  const w = makeWorld(); brainImpl = async () => "Sare, video play chestunnanu.";
  const res = await appChat(w, "Space gurinchi cheppu");
  check("R27 chestunnanu rewritten", /play chesthunna/.test(res.reply || "") && !/chestunnanu/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}

// R28 — APP (v187, Ajju screenshot 2026-12-06 11:42 IST): a stale
// finished browse job must never answer a new message. "Hi nvu
// admin va" from an admin-linked account gets the admin-identity
// answer, and the browse record stays unreported.
{
  const w = makeWorld(); brainImpl = async () => "Browse ayipoyindhi";
  await w.kv.put(`link:${USER}`, JSON.stringify(["917993610173"]));
  await w.kv.put(`browsecur:${USER}`, JSON.stringify({ job: "b187", at: Date.now() }));
  await w.kv.put("setupjob:b187", JSON.stringify({ job: "b187", provider: "browse", state: "done", reported: false, task: "Browser lo kaadhu, open in youtube app", answer: "I am running inside a web browser and cannot open the mobile YouTube app directly." }));
  const res = await appChat(w, "Hi nvu admin va");
  const rec = JSON.parse((await w.kv.get("setupjob:b187")) || "{}");
  check("R28 admin identity beats stale browse", /Avunu ajju, ee account admin/.test(res.reply || "") && !/Browse ayipoyindhi|cannot open|running inside a web browser/.test(res.reply || ""), (res.reply || "").slice(0, 240));
  check("R28 stale browse stays unreported", rec.reported === false, JSON.stringify(rec).slice(0, 160));
}
// R29 — APP (v187): the same admin question from a non-admin account
// gets a plain no, never the stale browse result.
{
  const w = makeWorld(); brainImpl = async () => "Browse ayipoyindhi";
  await w.kv.put(`browsecur:${USER}`, JSON.stringify({ job: "b187", at: Date.now() }));
  await w.kv.put("setupjob:b187", JSON.stringify({ job: "b187", provider: "browse", state: "done", reported: false, task: "Browser lo kaadhu, open in youtube app", answer: "I am running inside a web browser and cannot open the mobile YouTube app directly." }));
  const res = await appChat(w, "Hi nvu admin va");
  check("R29 non-admin plain no", /Kaadhu, ee account admin kaadhu/.test(res.reply || "") && !/Browse ayipoyindhi|cannot open|running inside a web browser/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R30 — APP (v187): a real browse status ask reports the finished
// browse once, with the false mobile-app limitation stripped.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  await w.kv.put(`browsecur:${USER}`, JSON.stringify({ job: "b187", at: Date.now() }));
  await w.kv.put("setupjob:b187", JSON.stringify({ job: "b187", provider: "browse", state: "done", reported: false, task: "Browser lo kaadhu, open in youtube app", answer: "I am running inside a web browser and cannot open the mobile YouTube app directly." }));
  const res = await appChat(w, "Browse ayindha");
  const rec = JSON.parse((await w.kv.get("setupjob:b187")) || "{}");
  check("R30 status ask reports browse sanitized", /Browse ayipoyindhi/.test(res.reply || "") && /Result clear ga raaledhu/.test(res.reply || "") && !/cannot open|running inside a web browser/.test(res.reply || ""), (res.reply || "").slice(0, 240));
  check("R30 browse marked reported once", rec.reported === true, JSON.stringify(rec).slice(0, 160));
}

// R31 — APP (v190, Ajju screenshot 2026-12-06 12:47 IST): "Ndhuku
// fail ayindhi" answers the REAL recorded failure reason (the
// runner's topic-lock gate note on the History record), never the
// bare "job aagipoyindhi" line.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  await w.kv.put(`histcount:${USER}`, "5");
  await w.kv.put(`hist:${USER}:5`, JSON.stringify({ n: 5, job: "j5", title: "16 century padava", topic: "16 century lo oka padava tho chaala mandhi ocean lo veltthunatu ai", state: "failed", failedAt: Date.now(), at: Date.now(), note: "Video create fail ayyindi: TASTE DIRECTOR GATE: delivery blocked — review rework: TOPIC LOCK: scenes on-topic 0/7" }));
  const res = await appChat(w, "Ndhuku fail ayindhi");
  check("R31 why-fail answers recorded reason", /quality check aapesindhi/.test(res.reply || "") && !/job aagipoyindhi\. "Finish cheyu"/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R32 — APP (v190): "Emaindhi ayindha" on the same failed record
// also carries the recorded reason.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  await w.kv.put(`histcount:${USER}`, "5");
  await w.kv.put(`hist:${USER}:5`, JSON.stringify({ n: 5, job: "j5", title: "16 century padava", topic: "16 century lo oka padava tho chaala mandhi ocean lo veltthunatu ai", state: "failed", failedAt: Date.now(), at: Date.now(), note: "Video create fail ayyindi: TASTE DIRECTOR GATE: delivery blocked — review rework: TOPIC LOCK: scenes on-topic 0/7" }));
  const res = await appChat(w, "Emaindhi ayindha");
  check("R32 status ask carries reason", /finish avvaledhu/.test(res.reply || "") && /quality check aapesindhi/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R33 — APP (v190): an explicit AI-video order with no Kaggle key
// gets one clear in-chat step and the order parks — no generic
// failure, no documentary substitute.
{
  const w = makeWorld(); brainImpl = async () => "Sare, video start chesa.";
  const U2 = "918888888888"; w.env.OWNERS = USER + "," + U2;
  const res = await appChat(w, "16 century lo oka padava tho chaala mandhi ocean lo veltthunatu ai video create chesi chupinchu", { __user: U2 });
  const pend = JSON.parse((await w.kv.get(`vgpend:${U2}`)) || "null");
  check("R33 ai video parks with one kaggle step", /Kaggle connect cheyyi/.test(res.reply || "") && !!pend && /padava/.test(pend.prompt || ""), (res.reply || "").slice(0, 240));
}
// R34 — APP (v190): once the Kaggle key lands, the parked AI-video
// order auto-starts on the next chat turn.
{
  const w = makeWorld(); brainImpl = async () => "Sare.";
  const U2 = "918888888888"; w.env.OWNERS = USER + "," + U2;
  await w.kv.put(`vgpend:${U2}`, JSON.stringify({ prompt: "16 century padava ocean", at: Date.now() }));
  await w.kv.put(`ukey:${U2}:kaggle`, JSON.stringify({ ok: true }));
  await w.kv.put(`histcount:${U2}`, "5");
  const res = await appChat(w, "Video ayindha", { __user: U2 });
  const e6 = JSON.parse((await w.kv.get(`hist:${U2}:6`)) || "null");
  check("R34 parked ai video auto-starts", /AI video ippudu start chesa/.test(res.reply || "") && e6 && e6.src === "videogen", (res.reply || "").slice(0, 240) + " " + JSON.stringify(e6).slice(0, 120));
}

// R35 — APP (v195, Ajju 2026-12-06): a NEW chat tab is a fresh
// conversation — the old tab's thread never auto-continues in it.
{
  const w = makeWorld(); w.env.OWNERS = USER + ",919888888888"; brainImpl = async () => "Sare, gurthu pettukunna.";
  await appChat(w, "Naa secret word zebra123 gurthu pettuko", { conv: "tAAA", __user: "919888888888" });
  const hA = JSON.parse((await w.kv.get("h:919888888888:tAAA")) || "[]");
  check("R35 tab A history scoped", hA.some(m => /zebra123/.test(String(m.content || ""))), JSON.stringify(hA).slice(0, 160));
  brainImpl = async () => "Hi! Nenu ikkade unnanu.";
  const res = await appChat(w, "Hi", { conv: "tBBB", __user: "919888888888" });
  const brainText = (lastBrainMsgs || []).map(m => String(m.content || "")).join("\n");
  check("R35 new tab fresh thread", !/zebra123/.test(brainText) && !/zebra123/.test(res.reply || ""), brainText.slice(0, 200));
  const hB = JSON.parse((await w.kv.get("h:919888888888:tBBB")) || "[]");
  check("R35 tab B own history only", hB.length > 0 && !hB.some(m => /zebra123/.test(String(m.content || ""))), JSON.stringify(hB).slice(0, 160));
}
// R36 — APP (v195, Ajju screenshots): phone-control how-to questions
// get the exact steps — never vague Allow lines, never WhatsApp
// Permissions, "Abha" is an exclamation, "tlsukovali" is understood.
{
  const w = makeWorld(); w.env.OWNERS = USER + ",919777777777"; brainImpl = async () => 'Settings open chesi, "Apps" → "WhatsApp" → "Permissions" ki vellandi. "Microphone", "Storage", "Contacts" anni "Allow" lo set cheyyi.';
  for (const q of ["Ante em cheyali nenu neeku control ivvali ante", "Guide cheyu ah setting ela tlsukovali", "Abha ah setting ni ela tlsukovali", "Naaku thelidhu clear ga guide cheyu"]) {
    const res = await appChat(w, q, { conv: "tGuide", __user: "919777777777" });
    check("R36 guide exact steps: " + q.slice(0, 24), /Display over other apps/.test(res.reply || "") && /Julie phone control/.test(res.reply || "") && !/WhatsApp|Microphone|Abha section/.test(res.reply || ""), (res.reply || "").slice(0, 240));
  }
}
// R37 — APP (v195): the image false-refusal text never reaches the user.
{
  const w = makeWorld(); brainImpl = async () => "Naa dhaggara image create cheyada ability ledu — nenu code cheyada agent matrame. Nee kosam detailed prompt rastha, adhe image generator lo paste chesi create chesukunnaa.";
  const res = await appChat(w, "Ipude cheyu", { conv: "tImg" });
  check("R37 no image false refusal", !/ability ledu|paste chesi|code cheyada agent/.test(res.reply || ""), (res.reply || "").slice(0, 240));
}
// R38 — APP (v195): one captcha pause parks its provider and the
// chain continues with the other providers instead of stalling.
{
  const w = makeWorld();
  const chain = { providers: ["deepgram", "groq"], done: [], failed: [], current: "jobP1", email: "a@b.c", at: Date.now() };
  await w.kv.put(`setupchain:${USER}`, JSON.stringify(chain));
  await w.kv.put("setupjob:jobP1", JSON.stringify({ job: "jobP1", user: USER, provider: "deepgram", state: "paused", pauseReason: "captcha", pausedAt: Date.now() - 60000, upd: Date.now() - 60000, at: Date.now() - 120000 }));
  const promises = []; const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  await w.kv.put("sess:" + "a".repeat(48), USER);
  const req = new Request("https://worker.test/api/setup/status", { method: "GET", headers: { authorization: "Bearer " + "a".repeat(48) } });
  const res = await worker.fetch(req, w.env, ctx); await drain(ctx);
  const d = await res.json().catch(() => ({}));
  const chain2 = JSON.parse((await w.kv.get(`setupchain:${USER}`)) || "null");
  check("R38 captcha provider parked", !!(chain2 && chain2.skipped && chain2.skipped.deepgram && chain2.skipped.deepgram.parked), JSON.stringify(chain2).slice(0, 200));
  check("R38 chain advanced past park", !!(chain2 && chain2.current && chain2.current !== "jobP1") || (d.steps || []).some(x => x.id === "groq" && x.state === "running"), JSON.stringify(chain2).slice(0, 200));
  check("R38 parked not failed", !(chain2 && (chain2.failed || []).includes("deepgram")), JSON.stringify(chain2).slice(0, 200));
}

console.log(`\nreplytest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
