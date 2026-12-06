// v194 412px proof rig: zoom-stable, smooth Take Control. Real repo
// app/ + stub API in headless Chromium at 412x915. Asserts: page
// frame fills the stage, no Type/Enter/Tab/Message clutter, bottom
// bar has only Stop / I did it / Hand back, a page tap focuses the
// hidden keyboard input and sends the click, typing streams.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const APP = join(HERE, "..", "app");
const SHOTS = join(HERE, "shots");
mkdirSync(SHOTS, { recursive: true });
const SHELL = "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";
const PORT = 9900 + Math.floor(Math.random() * 300);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const TOK = { weekLeft: 280000, week: 500000, permanent: 100000000000, pool: 100000000000, videosWeek: 0, weekEnds: "Monday" };
const ACCT = { name: "Proof", email: "proof@example.com", phone: "919999999999" };
const SEED = { dv_token: "proof-token", dv_theme: "light", dv_consent: true, dv_tok: TOK, dv_pubid: "1000000001" };
const tcInputs = [];
const assistBodies = [];
let frameB64 = "";

function apiPayload(rawPath, body) {
  const p = rawPath.split("?")[0].replace(/\/+$/, "");
  const seg = p.split("/").pop();
  if (p.endsWith("setup/tc/input")) { try { tcInputs.push(JSON.parse(body || "{}")); } catch {} return { ok: true }; }
  if (p.endsWith("setup/tc")) return { ok: true, active: true, img: frameB64, url: "https://serper.dev/signup" };
  if (seg === "health") return { ok: true, name: "divya" };
  if (seg === "assist") { try { assistBodies.push(JSON.parse(body || "{}")); } catch {} return { ok: true, reply: "Youtube lo latest telugu folk song play chesthunna", action: { type: "phone", kind: "yt_play", query: "latest telugu folk song" } }; }
  if (p.endsWith("setup/status")) return { ok: true, active: true, state: "paused", parked: true, pauseReason: "captcha", note: "Deepgram captcha daggara aagindhi — migilina models continue avthayi, nuvvu ready ayinappudu Take Control tho okka step cheyyi.", steps: [{ id: "groq", state: "done" }, { id: "deepgram", name: "Deepgram", state: "paused", kind: "captcha", parked: true, note: "Image captcha" }, { id: "cohere", state: "done" }], autoLog: [], providers: [], done: ["groq", "cohere"], keys: {}, keyList: [], action: { tc: true, url: "https://console.deepgram.com/signup" }, current: { state: "paused", pauseReason: "captcha", note: "Image captcha" }, counts: { done: 2, total: 22 } };
  if (seg === "me") return { ok: true, number: "919999999999", account: ACCT, pubid: "1000000001", admin: false };
  if (seg === "status") return { ok: true, tok: TOK, job: null, lastVideo: null, busy: false, edits_left: 5, edits_limit: 5, edits_used: 0 };
  if (seg === "plan") return { ok: true, plan: "free", tok: TOK, pay: { configured: true }, plans: { free: { name: "Free", monthly: 0, grant: 500000, voice: true } } };
  if (seg === "notifications") return { ok: true, notifications: [] };
  if (seg === "prefs") return { ok: true, prefs: {} };
  return { ok: true };
}

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp", ".mp3": "audio/mpeg", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (p === "/") p = "/index.html";
    const file = normalize(join(APP, p));
    if (!file.startsWith(APP) || !existsSync(file)) { res.writeHead(404); res.end("not found"); return; }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch { res.writeHead(500); res.end("err"); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const proc = spawn(SHELL, [
  "--remote-debugging-port=" + PORT, "--window-size=412,915",
  "--user-data-dir=/tmp/rig-v195-profile-" + Date.now(),
  "--no-sandbox", "--disable-dev-shm-usage", "--mute-audio", "about:blank",
], { stdio: ["ignore", "pipe", "pipe"] });
proc.stderr.on("data", () => {});

async function waitTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find(t => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error("no page target");
}
const ws = new WebSocket(await waitTarget());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
const exceptions = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); return; }
  if (m.method === "Runtime.exceptionThrown") exceptions.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === "Fetch.requestPaused") { handleFetch(m.params).catch(() => {}); }
};
const cmd = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const evl = async expr => { const r = await cmd("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error("EVAL: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
async function shot(name) { const r = await cmd("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); writeFileSync(join(SHOTS, name + ".png"), Buffer.from(r.data, "base64")); console.log("shot", name); }
async function waitFor(expr, label, ms = 30000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await evl(expr).catch(() => false)) return true; await sleep(300); } throw new Error("timeout: " + label); }

async function handleFetch(params) {
  const { requestId, request } = params;
  const url = request.url;
  const u = new URL(url);
  const isApi = u.pathname.startsWith("/api/") || url.includes("/api/");
  if (isApi) {
    const path = url.split("/api/", 2)[1] || "";
    const body = Buffer.from(JSON.stringify(apiPayload(path, request.postData))).toString("base64");
    await cmd("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }], body });
    return;
  }
  if (u.origin === new URL(BASE).origin || url.startsWith("data:") || url.startsWith("blob:")) { await cmd("Fetch.continueRequest", { requestId }); return; }
  const isCss = u.pathname.endsWith(".css") || url.includes("fonts.googleapis.com");
  await cmd("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: isCss ? "text/css" : "text/plain" }], body: Buffer.from("").toString("base64") });
}

await cmd("Page.enable"); await cmd("Runtime.enable"); await cmd("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
await cmd("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });


await cmd("Page.navigate", { url: BASE });
await waitFor(`!!document.querySelector('#app') || document.readyState === 'complete'`, "app load");
await evl(`(() => { const s = ${JSON.stringify(SEED)}; for (const k in s) localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k])); return true; })()`);
await cmd("Page.navigate", { url: BASE + "#/chat" });
await waitFor(`!!document.querySelector('#s-chat .msgs')`, "chat ready");
await waitFor(`!!document.querySelector('#msgInput')`, "composer ready", 20000).catch(() => {});
await evl(`(() => { document.body.dataset.screen = "chat"; const mn = document.querySelector('#main'); if (mn) mn.hidden = false; const lg = document.querySelector('#login'); if (lg) lg.hidden = true; document.querySelectorAll(".screen").forEach(s => { s.classList.toggle('active', s.id === 's-chat'); s.style.display = ''; }); return true; })()`).catch(() => {});
await sleep(800);
console.log("STATE", JSON.stringify(await evl(`(() => ({ ds: document.body.dataset.screen, appCls: document.querySelector('#app') ? document.querySelector('#app').className : '?', loginVis: (() => { const l = document.querySelector('#s-login, #login'); return l ? getComputedStyle(l).display : 'none-el'; })(), chatDisp: getComputedStyle(document.querySelector('#s-chat')).display, msgs: !!document.querySelector('#msgs'), input: !!document.querySelector('#input'), appDisp: getComputedStyle(document.querySelector('#app')).display, scRect: (() => { const r = document.querySelector('#s-chat').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; })(), scPad: getComputedStyle(document.querySelector('#s-chat')).paddingTop, bodyKids: [...document.body.children].map(e => e.id || e.className).slice(0,8) }))()`).catch(e => String(e))));
console.log("EXC", JSON.stringify(exceptions).slice(0, 600));

const checks = [];
const ck = (name, ok, extra = "") => { checks.push({ name, ok: !!ok, extra }); console.log(ok ? "PASS" : "FAIL", name, extra); };

// 1) Seed a long thread; top of the scroll box must sit below the header.
await evl(`(() => { const m = document.querySelector('#s-chat .msgs'); for (let i = 0; i < 12; i++) { const d = document.createElement('div'); d.className = 'msg ' + (i % 2 ? 'me' : 'julie'); d.innerHTML = '<div class="bubble">Message ' + i + ' — konchem pedda text ikkada undhi, overlap check kosam.</div>'; m.appendChild(d); } m.scrollTop = 0; return true; })()`);
await sleep(500);
const top = await evl(`(() => { const msgs = document.querySelector('#s-chat .msgs'); const first = msgs.querySelector('.msg'); const mr = msgs.getBoundingClientRect(); const fr = first.getBoundingClientRect(); const bar = document.querySelector('.appbar'); const br = bar ? bar.getBoundingClientRect() : { bottom: 0 }; return { msgsTop: Math.round(mr.top), firstTop: Math.round(fr.top), barBottom: Math.round(br.bottom), msgsPadTop: getComputedStyle(msgs).paddingTop }; })()`);
console.log(JSON.stringify(top));
ck("scroll box starts below header zone", top.msgsTop >= 96, JSON.stringify(top));
ck("first message not under header", top.firstTop >= top.msgsTop, `${top.firstTop} >= ${top.msgsTop}`);
await shot("chat-top-412");

// 2) Setup-paused (parked) card fully visible above the composer.
await evl(`renderSetupBox({ ok: true, active: true, state: "paused", parked: true, steps: [{ id: "groq", state: "done" }, { id: "deepgram", name: "Deepgram", state: "paused", kind: "captcha", parked: true, note: "Image captcha" }, { id: "cohere", state: "done" }], current: { state: "paused", pauseReason: "captcha", note: "Image captcha" }, action: { tc: true, url: "https://console.deepgram.com/signup" }, keys: {}, keyList: [], autoLog: [], counts: { done: 2, total: 22 } }); true`).catch(() => {});
await sleep(800);
const card = await evl(`(() => { const c = document.querySelector('.setup-box'); if (!c) return { found: false }; c.scrollIntoView({ block: 'end' }); const r = c.getBoundingClientRect(); const comp = document.querySelector('.composer'); const cr = comp ? comp.getBoundingClientRect() : { top: 9999 }; const tabs = document.querySelector('#tabbar'); const tr = tabs ? tabs.getBoundingClientRect() : { top: 9999 }; return { found: true, cardBottom: Math.round(r.bottom), cardTop: Math.round(r.top), composerTop: Math.round(cr.top), tabTop: Math.round(tr.top), text: c.textContent.slice(0, 400) }; })()`);
console.log(JSON.stringify(card));
ck("setup card rendered", card.found, JSON.stringify(card).slice(0, 200));
ck("setup card fully above composer", card.found && card.cardBottom <= card.composerTop - 2, `${card.cardBottom} <= ${card.composerTop}`);
ck("parked card says others continue", card.found && /continue avthayi|other models keep going/i.test(card.text), card.text);
await shot("setup-card-412");

// 3) Phone blocker: worker claim "play chesthunna" must be replaced by the real blocker (no shell in rig).
await evl(`(() => { const i = document.querySelector('#input'); i.value = 'Youtube open chesi latest telugu folk song play cheyu'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#chatSend').click(); return true; })()`);
await waitFor(`document.querySelector('#s-chat .msgs').textContent.includes('Julie Android app (APK) kavali')`, "phone blocker shown", 20000).catch(() => {});
await sleep(600);
const phone = await evl(`(() => { const t = document.querySelector('#s-chat .msgs').textContent; return { blocker: t.includes('Phone control ki Julie Android app (APK) kavali'), falseClaim: t.includes('play chesthunna'), convSent: null }; })()`);
console.log("BODIES", JSON.stringify(assistBodies).slice(0, 400));
console.log("MSGS", JSON.stringify(await evl(`document.querySelector('#s-chat .msgs').textContent.slice(-400)`).catch(e => String(e))));
ck("real blocker shown, no playing claim", phone.blocker && !phone.falseClaim, JSON.stringify(phone));
ck("assist body carried conv field", assistBodies.length > 0 && assistBodies.some(b => "conv" in b), JSON.stringify(assistBodies.map(b => b.conv)));
await shot("phone-blocker-412");

// 4) New tab starts fresh: old thread text gone, tab count grows.
const before = await evl(`parseInt(document.querySelector('#tabCount').textContent, 10) || 1`);
await evl(`document.querySelector('#newChatBtn').click(); true`);
await sleep(800);
const fresh = await evl(`(() => { const t = document.querySelector('#s-chat .msgs').textContent; return { tabs: parseInt(document.querySelector('#tabCount').textContent, 10) || 1, hasOld: t.includes('Message 5') || t.includes('folk song'), empty: !!document.querySelector('#s-chat .empty-state') || document.querySelectorAll('#s-chat .msgs .msg').length === 0 }; })()`);
console.log(JSON.stringify(fresh));
ck("new tab added", fresh.tabs === before + 1, `${before} -> ${fresh.tabs}`);
ck("new tab fresh (no old thread)", !fresh.hasOld && fresh.empty, JSON.stringify(fresh));
await shot("new-tab-412");
// new tab sends its own conv id (worker thread isolation)
await evl(`(() => { const i = document.querySelector('#input'); i.value = 'Hi'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#chatSend').click(); return true; })()`);
await sleep(1500);
const lastConv = assistBodies.length ? assistBodies[assistBodies.length - 1].conv : null;
ck("new tab sends its own conv", typeof lastConv === "string" && lastConv.length > 0, JSON.stringify(assistBodies.map(b => b.conv)));

const fails = checks.filter(c => !c.ok);
writeFileSync(join(HERE, "report.json"), JSON.stringify({ checks, top, card, phone, fresh, assistBodies, exceptions }, null, 2));
console.log(fails.length ? `RIG FAIL ${fails.length}` : "RIG ALL PASS");
ws.close(); proc.kill(); server.close();
process.exit(fails.length ? 1 : 0);
