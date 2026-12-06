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
let frameB64 = "";

function apiPayload(rawPath, body) {
  const p = rawPath.split("?")[0].replace(/\/+$/, "");
  const seg = p.split("/").pop();
  if (p.endsWith("setup/tc/input")) { try { tcInputs.push(JSON.parse(body || "{}")); } catch {} return { ok: true }; }
  if (p.endsWith("setup/tc")) return { ok: true, active: true, img: frameB64, url: "https://serper.dev/signup" };
  if (seg === "health") return { ok: true, name: "divya" };
  if (p.endsWith("setup/status")) return { ok: true, active: true, state: "paused", pauseReason: "captcha", note: "Image captcha — Take Control tho nuvve okka step cheyyi, tarvatha Continue nokku.", steps: [], autoLog: [], providers: [], done: [], keys: {}, keyList: [], action: { tc: true, url: "https://serper.dev/signup" }, current: { state: "paused", pauseReason: "captcha", note: "Image captcha — Take Control tho nuvve okka step cheyyi, tarvatha Continue nokku." } };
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
  "--user-data-dir=/tmp/rig-v194-profile-" + Date.now(),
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

// 1) Render a phone-size signup frame (what the runner now posts).
const MOCK = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="margin:0;background:#10101c;color:#eee;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;padding:60px 24px">
<h2>Create an account</h2><p style="color:#999;font-size:13px">Create a free account, no credit-card needed.</p>
<div style="width:100%;max-width:320px;margin-top:20px">
<label style="font-size:12px">Name *</label><div style="display:flex;gap:8px"><input placeholder="First" style="flex:1;padding:12px;border-radius:8px;border:1px solid #333;background:#1a1a2a;color:#eee"><input placeholder="Last" style="flex:1;padding:12px;border-radius:8px;border:1px solid #333;background:#1a1a2a;color:#eee"></div>
<label style="font-size:12px;display:block;margin-top:14px">Email *</label><input style="width:100%;padding:12px;border-radius:8px;border:1px solid #333;background:#1a1a2a;color:#eee;box-sizing:border-box">
<label style="font-size:12px;display:block;margin-top:14px">Password *</label><input type="password" style="width:100%;padding:12px;border-radius:8px;border:1px solid #333;background:#1a1a2a;color:#eee;box-sizing:border-box">
<div style="margin-top:16px;background:#fff;color:#111;border-radius:6px;padding:14px;font-size:14px"><input type="checkbox"> Verify you are human</div>
<button style="width:100%;margin-top:16px;padding:14px;border:0;border-radius:8px;background:#7cc4ff;font-weight:700">Create account</button>
</div></body>`;
await cmd("Page.navigate", { url: "data:text/html;charset=utf-8," + encodeURIComponent(MOCK) });
await sleep(800);
const fr = await cmd("Page.captureScreenshot", { format: "jpeg", quality: 80, captureBeyondViewport: false });
frameB64 = fr.data;

// 2) Load the app, seed session, open Take Control.
await cmd("Page.navigate", { url: BASE });
await waitFor(`!!document.querySelector('#app') || document.readyState === 'complete'`, "app load");
await evl(`(() => { const s = ${JSON.stringify(SEED)}; for (const k in s) localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k])); return true; })()`);
await cmd("Page.navigate", { url: BASE + "#/chat" });
await waitFor(`typeof openLive === 'function'`, "openLive ready");
await evl(`window.__lvJob = { state: "paused", pauseReason: "captcha", note: "Image captcha — Take Control tho nuvve okka step cheyyi, tarvatha Continue nokku." }; openLive(true); true`);
await waitFor(`(() => { const im = document.querySelector('[data-lv-img]'); return im && im.naturalWidth > 0; })()`, "frame shown");
await sleep(600);

const checks = [];
const ck = (name, ok, extra = "") => { checks.push({ name, ok: !!ok, extra }); console.log(ok ? "PASS" : "FAIL", name, extra); };

const geo = await evl(`(() => { const v = document.querySelector('#liveView'); const im = v.querySelector('[data-lv-img]'); const st = v.querySelector('.lv-stage'); const r = im.getBoundingClientRect(); const sr = st.getBoundingClientRect();
  return { imgW: Math.round(r.width), imgH: Math.round(r.height), stageW: Math.round(sr.width), stageH: Math.round(sr.height),
    status: v.querySelector('[data-lv-status]').textContent, step: v.querySelector('[data-lv-step]').textContent,
    clutter: !!v.querySelector('[data-lv-type],[data-lv-enter],[data-lv-mini],.keyrow,[data-lv-ext]'),
    bar: [...v.querySelectorAll('.lv-bar .lv-btn')].map(b => b.textContent.trim()),
    headBtns: v.querySelectorAll('.lv-head button').length }; })()`);
console.log(JSON.stringify(geo));
ck("frame fills stage width", geo.imgW >= geo.stageW - 2, `${geo.imgW}/${geo.stageW}`);
ck("frame fills stage height (no black bands)", geo.imgH >= geo.stageH - 2, `${geo.imgH}/${geo.stageH}`);
ck("no clutter controls", !geo.clutter);
ck("header has only close", geo.headBtns === 1);
ck("bottom bar is Stop / I did it / Hand back", geo.bar.length === 3 && /Stop/.test(geo.bar[0]) && /I did it|Nenu chesa/.test(geo.bar[1]) && /Hand back/.test(geo.bar[2]), geo.bar.join(" | "));
ck("status is You control · serper.dev", /You control · serper\.dev/.test(geo.status), geo.status);
await shot("takecontrol-412");

// 3) Tap the page: click sent + hidden keyboard focused; typing streams.
const pt = await evl(`(() => { const im = document.querySelector('[data-lv-img]'); const r = im.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * 0.42) }; })()`);
await cmd("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
await cmd("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
await sleep(500);
const focused = await evl(`document.activeElement && document.activeElement.hasAttribute('data-lv-text')`);
ck("page tap focuses hidden keyboard", focused);
ck("click sent to runner", tcInputs.some(i => i.type === "click"), JSON.stringify(tcInputs));
await cmd("Input.insertText", { text: "Ajju" });
await sleep(500);
ck("typing streams to runner", tcInputs.some(i => i.type === "type" && String(i.text || "").includes("Ajju")), JSON.stringify(tcInputs));
await shot("takecontrol-typing-412");

// 3b) v194: zoom-stable + smooth. Double-tap must NOT zoom; a swipe
// streams scroll inputs; frame swaps keep the img box identical.
const rectOf = `(() => { const r = document.querySelector('[data-lv-img]').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`;
const r0 = await evl(rectOf);
for (let i = 0; i < 2; i++) {
  await cmd("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
  await cmd("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
  await sleep(120);
}
await sleep(600);
const r1 = await evl(rectOf);
const zoomCls = await evl(`document.querySelector('.lv-stage').classList.contains('zoom')`);
ck("double-tap does not zoom", !zoomCls && r0[0] === r1[0] && r0[1] === r1[1], `${r0} -> ${r1} zoom=${zoomCls}`);
const scaleMeta = await evl(`document.querySelector('meta[name=viewport]').content`);
ck("viewport locks scale", /maximum-scale=1/.test(scaleMeta), scaleMeta);
const ta = await evl(`getComputedStyle(document.querySelector('[data-lv-img]')).touchAction`);
ck("frame takes no browser gestures", ta === "none", ta);
// swipe: press, move in steps, release — expect >=2 scroll inputs
const beforeScroll = tcInputs.filter(i => i.type === "scroll").length;
await cmd("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: pt.x, y: pt.y + 200, id: 1 }] });
for (let i = 1; i <= 6; i++) { await cmd("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: pt.x, y: pt.y + 200 - i * 40, id: 1 }] }); await sleep(120); }
await cmd("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await sleep(500);
const scrolls = tcInputs.filter(i => i.type === "scroll").length - beforeScroll;
ck("swipe streams scroll inputs", scrolls >= 2, `scrolls=${scrolls}`);
const r2 = await evl(rectOf);
ck("frame box stable across swaps", r2[0] === r0[0] && r2[1] === r0[1], `${r0} -> ${r2}`);

// 4) Chat screen: no white band behind the header, minimal card.
await evl(`document.querySelector('[data-lv-close]').click(); true`);
await evl(`renderSetupBox({ ok: true, active: true, state: "paused", steps: [{ id: "serper", state: "paused", pauseReason: "captcha", note: "Image captcha" }], current: { state: "paused", pauseReason: "captcha", note: "Image captcha" }, action: { tc: true, url: "https://serper.dev/signup" }, keys: {}, keyList: [], autoLog: [] }); true`).catch(() => {});
await waitFor(`!!document.querySelector('.tc-panel')`, "tc panel renders", 15000).catch(() => {});
await sleep(800);
const chat = await evl(`(() => { const sc = document.querySelector('#s-chat'); const bar = document.querySelector('.appbar'); const hero = document.querySelector('#s-chat .chat-hero'); const msgs = document.querySelector('#s-chat .msgs');
  const panel = document.querySelector('.tc-panel');
  return { screenPadTop: sc ? getComputedStyle(sc).paddingTop : "?", barBg: bar ? getComputedStyle(bar).backgroundColor : "?", heroBg: hero ? getComputedStyle(hero).backgroundColor : "?", msgsPadTop: msgs ? getComputedStyle(msgs).paddingTop : "?",
    panelClutter: panel ? !!panel.querySelector('.keyrow,[data-tc-text],[data-tc-type],[data-tc-enter]') : "no-panel", panelImg: panel ? !!panel.querySelector('[data-tc-img]') : false }; })()`);
console.log(JSON.stringify(chat));
ck("no reserved white strip on chat", chat.screenPadTop === "0px", chat.screenPadTop);
ck("header bar transparent", /rgba\(0, 0, 0, 0\)|transparent/.test(chat.barBg), chat.barBg);
ck("hero transparent", /rgba\(0, 0, 0, 0\)|transparent/.test(chat.heroBg), chat.heroBg);
ck("chat card minimal (frame only)", chat.panelImg === true && chat.panelClutter === false, JSON.stringify(chat));
await evl(`(() => { document.body.dataset.screen = "chat"; document.querySelectorAll(".screen").forEach(s => { s.style.display = s.id === "s-chat" ? "flex" : "none"; }); const lg = document.querySelector("#login, .login"); if (lg) lg.style.display = "none"; return true; })()`);
await sleep(500);
await shot("chat-412");

const fails = checks.filter(c => !c.ok);
writeFileSync(join(HERE, "report.json"), JSON.stringify({ checks, geo, tcInputs, exceptions }, null, 2));
console.log(fails.length ? `RIG FAIL ${fails.length}` : "RIG ALL PASS");
ws.close(); proc.kill(); server.close();
process.exit(fails.length ? 1 : 0);
