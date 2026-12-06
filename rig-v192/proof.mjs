// v192 412px proof rig (Ajju screenshots 2026-12-06): real repo app/
// + stub API in headless Chromium. Captures chat (top + add-menu),
// voice, and home (ring + bottom) at a 412x915 phone viewport and
// asserts the fixed geometry: nothing under header/composer/tab bar,
// one voice label, the ring number inside the ring.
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
const PORT = 9600 + Math.floor(Math.random() * 300);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const TOK = { weekLeft: 280000, week: 500000, permanent: 100000000000, pool: 100000000000, videosWeek: 0, weekEnds: "Monday" };
const ACCT = { name: "Proof", email: "proof@example.com", phone: "919999999999" };
const VISUAL = {
  v: 3, board: true, style: "flow", model: "flow", title: "Ocean Family",
  flow: ["Boat", "Ocean", "Family", "Journey"],
  cards: [
    { head: "Boat", line: "pedha padava ocean lo velthundhi", vis: "water" },
    { head: "Family", line: "family padava lo prayanam chesthundhi", vis: "house" },
    { head: "Ocean", line: "ocean neellu padava chuttu untayi", vis: "water" },
    { head: "Wind", line: "gaali padava ni munduku thosthundhi", vis: "air" },
    { head: "Sun", line: "suryudu aakasham lo veluguthunnadu", vis: "sun" },
    { head: "Journey", line: "prayanam ooriki cheruthundhi", vis: "map" },
  ],
  details: [
    { head: "Waves", line: "alalu padava ni kaduputhayi", vis: "water" },
    { head: "Sky", line: "aakasham clear ga undhi", vis: "cloud" },
  ],
};
const MSGS = [];
for (let i = 1; i <= 10; i++) {
  MSGS.push({ r: "user", c: `Proof message ${i}: Julie, ee topic ni clear ga chupinchu, anni steps okkokka ga cheppu.` });
  MSGS.push({ r: "assistant", c: `Sare, proof message ${i} ki answer ready. Steps anni order lo unnaayi, emi miss avvaledhu.` });
}
MSGS.push({ r: "user", c: "Ocean family lecture chupinchu" });
MSGS.push({ r: "assistant", c: "Lecture ready — card tap cheyu.", vis: VISUAL });
const TABS = { activeId: "t1", tabs: [{ id: "t1", msgs: MSGS, ts: Date.now() - 60000 }] };
const SEED = {
  dv_token: "test-token", dv_number: "919999999999", dv_acct: ACCT, dv_lang: "en",
  dv_theme: "light", dv_consent: true, dv_tok: TOK, dv_pubid: "1000000001",
  dv_chatTabs_919999999999: TABS,
};

function apiPayload(rawPath) {
  const p = rawPath.split("?")[0].replace(/\/+$/, "");
  const seg = p.split("/").pop();
  if (seg === "health") return { ok: true, name: "divya" };
  if (p.endsWith("setup/status")) return { ok: true, active: false, needsSetup: false, state: "done", steps: [], autoLog: [], providers: [], done: [], keys: {}, keyList: [] };
  if (p.endsWith("referral/me")) return { ok: true, code: "PROOF1", invites: 0, earned: 0 };
  if (seg === "me") return { ok: true, number: "919999999999", account: ACCT, pubid: "1000000001", admin: false };
  if (seg === "status") return { ok: true, tok: TOK, job: null, lastVideo: null, busy: false, edits_left: 5, edits_limit: 5, edits_used: 0 };
  if (seg === "plan") return { ok: true, plan: "free", tok: TOK, pay: { configured: true }, plans: { free: { name: "Free", monthly: 0, grant: 500000, voice: true } } };
  if (seg === "connect") return { ok: true, waPhone: "919999999999", accounts: [], providers: [
    { id: "google", name: "Google", connected: true, who: "proof@example.com", ready: true },
    { id: "youtube", name: "YouTube", connected: true, who: "proof@example.com", ready: true },
    { id: "instagram", name: "Instagram", connected: false, ready: true, desc: "Post Reels" },
    { id: "telegram", name: "Telegram", connected: false, ready: false, desc: "Julie on Telegram too" },
  ] };
  if (seg === "notifications") return { ok: true, notifications: [] };
  if (seg === "history") return { ok: true, messages: [] };
  if (seg === "videos") return { ok: true, videos: [] };
  if (seg === "model") return { ok: true, model: null };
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
  "--user-data-dir=/tmp/rig-v192-profile-" + Date.now(),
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
    const body = Buffer.from(JSON.stringify(apiPayload(path))).toString("base64");
    await cmd("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" }], body });
    return;
  }
  if (u.origin === new URL(BASE).origin || url.startsWith("data:") || url.startsWith("blob:")) { await cmd("Fetch.continueRequest", { requestId }); return; }
  // External assets (fonts/CDN) stay out of the proof rig.
  const isCss = u.pathname.endsWith(".css") || url.includes("fonts.googleapis.com");
  await cmd("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: isCss ? "text/css" : "text/plain" }], body: Buffer.from("").toString("base64") });
}

await cmd("Page.enable"); await cmd("Runtime.enable"); await cmd("Network.enable"); await cmd("Log.enable");
await cmd("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
await cmd("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 1, mobile: true, screenWidth: 412, screenHeight: 915 });
await cmd("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await cmd("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
await cmd("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const items = ${JSON.stringify(SEED)}; for (const [k, v] of Object.entries(items)) localStorage.setItem(k, JSON.stringify(v)); try { sessionStorage.setItem("julieIntroSeen", "1"); } catch {} class FakeSR { start() {} stop() {} abort() {} } window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR; })();` });
await cmd("Page.navigate", { url: BASE + "#/chat" });
await waitFor(`document.querySelector('#main') && !document.querySelector('#main').hidden && document.querySelectorAll('#msgs .msg').length >= 20`, "chat booted");
await sleep(1200);

const results = {};
const check = (name, ok, detail = "") => { results[name] = { pass: !!ok, detail: String(detail).slice(0, 400) }; console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + String(detail).slice(0, 200) : "")); };

/* ---- chat top: first message fully below the header ---- */
await evl(`(() => { const m = document.querySelector('#msgs'); m.scrollTop = 0; })()`);
await sleep(500);
const chatTop = await evl(`(() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
  const inter = (a, b) => !!(a && b && a.x < b.right - 1 && a.right > b.x + 1 && a.y < b.bottom - 1 && a.bottom > b.y + 1);
  const first = document.querySelector('#msgs .msg');
  const appbar = R(document.querySelector('.appbar')), hero = R(document.querySelector('#chatHero')), msgs = R(document.querySelector('#msgs'));
  return { first: R(first), appbar, hero, msgs, firstVsAppbar: inter(R(first), appbar), firstVsHero: inter(R(first), hero), vw: innerWidth, vh: innerHeight };
})()`);
check("chat viewport is 412px", chatTop.vw === 412, JSON.stringify(chatTop));
check("chat first message below header", !chatTop.firstVsAppbar && !chatTop.firstVsHero && chatTop.first.y >= chatTop.msgs.y, JSON.stringify(chatTop));
await shot("chat-top-412");

/* ---- chat add-menu: menu open, lecture card + Open lecture visible ---- */
await evl(`document.querySelector('#attach').click()`);
await sleep(700);
const chatMenu = await evl(`(() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
  const inter = (a, b) => !!(a && b && a.x < b.right - 1 && a.right > b.x + 1 && a.y < b.bottom - 1 && a.bottom > b.y + 1);
  const card = document.querySelector('.lecture-card'), open = document.querySelector('.lecture-open'), menu = document.querySelector('#addMenu');
  const cr = R(card), orr = R(open), mr = R(menu);
  const at = orr ? document.elementFromPoint(orr.x + orr.w / 2, orr.y + orr.h / 2) : null;
  return { addOpen: document.body.classList.contains('add-open'), menuHidden: menu ? menu.hidden : null, card: cr, open: orr, menu: mr, cardVsMenu: inter(cr, mr), openHit: !!(at && (at === open || open.contains(at) || card.contains(at))), menuText: menu ? menu.textContent.replace(/\\s+/g, ' ').trim() : '' };
})()`);
check("chat add-menu opens with reserved space", chatMenu.addOpen && chatMenu.menuHidden === false, JSON.stringify(chatMenu));
check("lecture card clear of add-menu", !chatMenu.cardVsMenu && chatMenu.openHit, JSON.stringify(chatMenu));
await shot("chat-menu-412");
await evl(`document.querySelector('#attach').click()`);
await sleep(300);

/* ---- voice: no penguin, one label, text row fully visible ---- */
await evl(`location.hash = '#/voice'`);
await waitFor(`document.body.dataset.screen === 'voice'`, "voice screen");
await sleep(900);
await evl(`(() => { const f = document.querySelector('#vTextForm'); f.scrollIntoView({ block: 'center' }); })()`);
await sleep(500);
const voice = await evl(`(() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
  const inter = (a, b) => !!(a && b && a.x < b.right - 1 && a.right > b.x + 1 && a.y < b.bottom - 1 && a.bottom > b.y + 1);
  const hero = document.querySelector('#chatHero'), mascot = document.querySelector('#mascotImg');
  const heroCs = hero ? getComputedStyle(hero) : null;
  const screen = document.querySelector('#s-voice');
  const text = screen ? screen.textContent.replace(/\\s+/g, ' ') : '';
  const form = document.querySelector('#vTextForm'), list = document.querySelector('#s-voice .list.d-list'), tabbar = document.querySelector('#tabbar');
  const fr = R(form), lr = R(list), tr = R(tabbar);
  const vs = document.querySelector('#vState');
  const bubble = R(document.querySelector('#bubbleBtn'));
  return { heroDisplay: heroCs ? heroCs.display : null, mascotVisible: !!(mascot && mascot.offsetParent !== null && heroCs && heroCs.display !== 'none'), bubble,
    tapAndSpeak: (text.match(/Tap and speak/g) || []).length, tapToTalk: (text.match(/Tap to talk/g) || []).length,
    vStateText: vs ? vs.textContent.trim() : null, vStateDisplay: vs ? getComputedStyle(vs).display : null,
    form: fr, formParentIsList: !!(form && form.closest('.list')), formVsList: inter(fr, lr), formVsTabbar: inter(fr, tr), vh: innerHeight };
})()`);
check("voice has no penguin hero", voice.heroDisplay === "none" && !voice.mascotVisible, JSON.stringify(voice));
check("voice bubble clear of header", !!voice.bubble && voice.bubble.y >= 76 && voice.bubble.x > 200, JSON.stringify(voice.bubble));
check("voice single tap label", voice.tapAndSpeak === 1 && voice.tapToTalk === 0 && voice.vStateText === "", JSON.stringify(voice));
check("voice text row fully visible", !voice.formParentIsList && !voice.formVsList && !voice.formVsTabbar && voice.form.y >= 0 && voice.form.bottom <= voice.vh, JSON.stringify(voice));
await shot("voice-412");

/* ---- home top: ring number inside the ring ---- */
await evl(`location.hash = '#/home'`);
await waitFor(`document.body.dataset.screen === 'home'`, "home screen");
await sleep(1000);
await evl(`(() => { const s = document.querySelector('#s-home .scroll'); s.scrollTop = 0; if (typeof showQuota === 'function') showQuota(); })()`);
await sleep(500);
const homeTop = await evl(`(() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
  const num = document.querySelector('#homeQuotaNum'), wrap = document.querySelector('.ring-wrap');
  const nr = R(num), wr = R(wrap);
  return { text: num ? num.textContent : null, fontSize: num ? getComputedStyle(num).fontSize : null, num: nr, wrap: wr,
    inside: !!(nr && wr && nr.x >= wr.x - 1 && nr.right <= wr.right + 1 && nr.y >= wr.y - 1 && nr.bottom <= wr.bottom + 1),
    fits: !!(num && num.scrollWidth <= num.clientWidth + 1) };
})()`);
check("home ring number fits", homeTop.text === "100000.28M" && homeTop.inside && homeTop.fits, JSON.stringify(homeTop));
await shot("home-top-412");

/* ---- home bottom: quick actions + Messages apps clear of the tab bar ---- */
await evl(`(() => { const s = document.querySelector('#s-home .scroll'); s.scrollTop = s.scrollHeight; })()`);
await sleep(600);
const homeBottom = await evl(`(() => {
  const R = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
  const inter = (a, b) => !!(a && b && a.x < b.right - 1 && a.right > b.x + 1 && a.y < b.bottom - 1 && a.bottom > b.y + 1);
  const tabbar = R(document.querySelector('#tabbar'));
  const actions = [...document.querySelectorAll('.dash-grid a')].map(R);
  const rows = [...document.querySelectorAll('.dash-services .dash-row')].map(R);
  const msgRow = rows[1] || rows[0];
  return { tabbar, actions, rows, anyActionVsTabbar: actions.some(a => inter(a, tabbar)), msgVsTabbar: inter(msgRow, tabbar), msgVisible: !!(msgRow && msgRow.bottom <= tabbar.y + 1 && msgRow.bottom > 0) };
})()`);
check("home quick actions clear of tab bar", !homeBottom.anyActionVsTabbar, JSON.stringify(homeBottom));
check("home Messages apps row visible above tab bar", homeBottom.msgVisible && !homeBottom.msgVsTabbar, JSON.stringify(homeBottom));
await shot("home-bottom-412");

check("no page exceptions", exceptions.length === 0, exceptions.slice(0, 3).join(" | "));
writeFileSync(join(HERE, "report.json"), JSON.stringify({ results, chatTop, chatMenu, voice, homeTop, homeBottom, exceptions }, null, 1));
const fails = Object.entries(results).filter(([, v]) => !v.pass).map(([k]) => k);
console.log("RESULT:", fails.length ? "FAILURES: " + fails.join(", ") : "ALL PASS");
proc.kill(); server.close();
process.exit(fails.length ? 1 : 0);
