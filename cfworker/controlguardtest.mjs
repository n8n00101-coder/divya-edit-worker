// Control guard: dead buttons/options must fail the suite.
// Static wiring + runtime-handler presence checks for the app shell,
// dynamic templates, API routes, SW version sync, and safe deploys.
import { readFileSync } from "fs";
const HTML = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const JS = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../app/app.css", import.meta.url), "utf8");
const SW = readFileSync(new URL("../app/sw.js", import.meta.url), "utf8");
const WORKER = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const DEPLOY_SH = readFileSync(new URL("./deploy.sh", import.meta.url), "utf8");
const DEPLOY_PY = readFileSync(new URL("../../custom-connectors/custom.cloudflare/bin/deploy_worker.py", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ck = (name, cond, extra = "") => { if (cond) pass++; else { fail++; console.log("FAIL", name, extra); } };
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const idRef = id => new RegExp(`\\$\\("#${escRe(id)}"\\)|getElementById\\("${escRe(id)}"\\)|querySelector\\("#${escRe(id)}"\\)`).test(JS);

// HTML buttons: id handler, delegated data handler, eye toggle,
// segmented data-v handler, or submit inside a wired form.
const forms = [...HTML.matchAll(/<form\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)].map(m => ({ id: m[1], start: m.index, end: m.index + m[0].length }));
const deadHtml = [];
for (const m of HTML.matchAll(/<button\b([^>]*)>/g)) {
  const attrs = m[1], idx = m.index;
  const id = (attrs.match(/\bid="([^"]+)"/) || [])[1] || "";
  const type = (attrs.match(/\btype="([^"]+)"/) || [])[1] || "submit";
  const cls = (attrs.match(/\bclass="([^"]+)"/) || [])[1] || "";
  const form = forms.find(f => idx > f.start && idx < f.end);
  const wired = (id && idRef(id)) ||
    (/\bdata-retry\b/.test(attrs) && JS.includes("[data-retry]")) ||
    (/\bdata-back\b/.test(attrs) && JS.includes("[data-back]")) ||
    (/\bdata-add=/.test(attrs) && JS.includes("#addMenu [data-add]")) ||
    (/\beye\b/.test(cls) && JS.includes('$$(".eye")')) ||
    (/\bdata-v=/.test(attrs) && JS.includes("dataset.v") && JS.includes("#authTabs button") && JS.includes("#setLang button") && JS.includes("#setTheme button")) ||
    (form && type === "submit" && JS.includes(`$("#${form.id}").onsubmit`));
  if (!wired) deadHtml.push(id || attrs.trim().slice(0, 80));
}
ck("html buttons all wired", deadHtml.length === 0, deadHtml.join(", "));

// Dynamic button templates: every rendered button needs a handler path.
const deadDyn = [];
for (const m of JS.matchAll(/<button\b([^>]*)>/g)) {
  const attrs = m[1];
  const id = (attrs.match(/\bid="([^"]+)"/) || [])[1] || "";
  const cls = (attrs.match(/\bclass="([^"]+)"/) || [])[1] || "";
  const datas = [...attrs.matchAll(/\bdata-([a-zA-Z0-9_${}-]+)/g)].map(x => x[1]);
  let wired = false;
  if (id && idRef(id)) wired = true;
  if (cls.includes("chip") && JS.includes('querySelectorAll(".chip")')) wired = true;
  if (attrs.includes("Cancel reply") && JS.includes('b.querySelector("button").onclick')) wired = true;
  for (const c of ["mem-edit", "mem-forget", "mem-save", "mem-cancel"]) if (cls.includes(c) && JS.includes(`querySelector(".${c}")`)) wired = true;
  if (cls.includes("plan-buy") && JS.includes("payBuy(b.dataset.plan)")) wired = true;
  if (cls.includes("pay-pack") && JS.includes("payBuy(b.dataset.pack)")) wired = true;
  if (cls.includes("add-item") && JS.includes("#addMenu [data-add]")) wired = true;
  for (const d of datas) {
    if (d.includes("${scope}")) { if (JS.includes("tcWireKeys(box, \"tc\")") && JS.includes("tcWireKeys(v, \"lv\")")) wired = true; continue; }
    const sel = `[data-${d}]`;
    const camel = d.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (JS.includes(sel) || JS.includes(`dataset.${camel}`) || JS.includes(`[data-${d}=`)) wired = true;
  }
  if (!wired) deadDyn.push(attrs.trim().slice(0, 100));
}
ck("dynamic buttons all wired", deadDyn.length === 0, deadDyn.join(" | "));
ck("reply bar cancel wired", JS.includes('b.querySelector("button").onclick'));
ck("lecture controls wired", JS.includes("back.addEventListener") && JS.includes("exit.addEventListener") && JS.includes("doubtBtn") && JS.includes("voiceBtn"));
ck("paid plans have buy buttons", JS.includes('class="d-btn plan-buy"') && JS.includes("payBuy(b.dataset.plan)"));
ck("connect failure retry wired", JS.includes("data-retry-connect") && JS.includes("loadConnect()"));
ck("admin credit feedback wired", JS.includes("Tokens enter cheyu") && JS.includes("data-credit"));

// API routes used by the app must exist in the Worker.
const routes = [...new Set([...JS.matchAll(/api\("([^"?]+)/g)].map(m => m[1]))];
const missingRoutes = routes.filter(r => !WORKER.includes(r));
ck("app api routes exist in worker", missingRoutes.length === 0, missingRoutes.join(", "));

// Version + deploy safety: APP_V must equal SW V; raw deploy.sh must
// delegate to the binding-safe helper; helper must send STATE + AI.
ck("app/sw version sync", (JS.match(/const APP_V = "([^"]+)"/)?.[1] || "") === (SW.match(/const V = "([^"]+)"/)?.[1] || "missing"));
ck("sw update path present", JS.includes('updateViaCache: "none"') && JS.includes("controllerchange") && SW.includes("skipWaiting"));
ck("deploy.sh uses safe helper", DEPLOY_SH.includes("deploy_worker.py") && DEPLOY_SH.includes("deploy-divya") && !DEPLOY_SH.includes('"keep_bindings"'));
ck("deploy helper sends STATE+AI", DEPLOY_PY.includes('"name": "STATE"') && DEPLOY_PY.includes('"type": "durable_object_namespace"') && DEPLOY_PY.includes('"name": "AI"'));
ck("muse light default", HTML.includes('data-theme="light"') && JS.includes("museLightV149") && CSS.includes("MUSE-EXACT PATTERN"));
ck("no standing secure card in settings", !HTML.includes('id="passCard"') && JS.includes("data-secure-pass") && JS.includes("needsSecureCard"));
ck("one browser open action", !JS.includes('data-a="open"') && JS.includes('data-a="live"'));
ck("floating chrome safe padding", CSS.includes("v152 Muse process as-is") && CSS.includes(".screen .pad{padding-top:calc(58px + var(--sat))"));
ck("chat clears composer+tabbar", CSS.includes("#s-chat .msgs{padding-bottom:calc(178px"));
ck("paused setup has no hero banner", !JS.includes('if (pausedStep) setLive("setup", boxTitle)'));
ck("edit replaces bubble in place", JS.includes("bEl.dataset.text = text") && JS.includes("edited: true"));
ck("visual card reply + style rotation", WORKER.includes("Lecture ready — card tap cheyu") && WORKER.includes("shownModels") && WORKER.includes("nextModel"));
/* v154 guards (Ajju screenshots): drawer hides floating chrome,
   Plan payment state never contradicts itself, failed payments clear */
{
  ck("drawer-open body class toggled", JS.includes('classList.add("drawer-open")') && JS.includes('classList.remove("drawer-open")'));
  ck("drawer-open hides composer+tabbar", /body\.drawer-open \.composer-wrap,body\.drawer-open \.tabbar\{display:none\}/.test(CSS));
  ck("chrome zones reserved", /#screens\{margin-top:calc\(52px/.test(CSS) && /#screens\{[^}]*margin-bottom:calc\(62px/.test(CSS));
  ck("payNoneTxt wired", HTML.includes('id="payNoneTxt"') && JS.includes('$("#payNoneTxt")'));
  ck("no stale KYC setup note", !JS.includes("must first set up a payment provider") && !JS.includes("KYC setup cheyyali") && !JS.includes("KYC setup karna hoga") && !JS.includes("KYC setup करना होगा"));
  ck("payBuy tracks failed outcome", JS.includes('outcome = "failed"') && JS.includes('t("payCancelled")'));
  ck("payAddBtn hidden when configured", JS.includes("addBtn.hidden = on"));
  ck("connData guarded", JS.includes("connData = d.providers || []"));
  ck("empty-field save feedback", JS.includes('t("needField")'));
}
/* v155 guards (Ajju screenshots): duplicate-send guard, voice
   failure as in-chat message, compact running-setup line, chat
   bottom padding clears composer fully */
{
  ck("duplicate-send guard", JS.includes("isDupSend") && JS.includes("duplicate-send guard"));
  ck("voice fail in-chat not popup", JS.includes('bubble("bot", chatVoiceText(key))') && JS.includes("chatVoiceText"));
  ck("running setup compact line", JS.includes("paused0") && JS.includes('t("setupFeedLine")'));
  ck("chat bottom padding 150", CSS.includes("#s-chat .msgs{padding-bottom:calc(150px"));
  ck("failed-video cheyu guard", WORKER.includes("failedVideoCtx") && WORKER.includes("no upload copy") === false && WORKER.includes("Upload cheyala|Hashtags:"));
  ck("topic word-boundary cut", WORKER.includes("word boundary"));
  ck("pay failure reason read", WORKER.includes("/payments") && WORKER.includes("failReason"));
}
/* v156 guards (Ajju screenshot): truthful server-limit banner (never
   blame the user's network for a server error), tokens unavailable
   state, visible chat bubble, quota hard-stop + poller backoff */
{
  const POOL = readFileSync(new URL("../app/api_pool.js", import.meta.url), "utf8");
  ck("server-limit banner text", JS.includes('t("serverLimit")') && JS.includes("serverLimitT") && JS.includes("5:30"));
  ck("banner title follows kind", JS.includes("errTitle({ kind: netKindState })") && JS.includes('netState(false, e.kind'));
  ck("tokens unavailable state", JS.includes("tokUnavailable") && JS.includes('t("tokUnavailableLimit")') && JS.includes('t("tokLoading")'));
  ck("bubble button exists + sync", HTML.includes('id="bubbleBtn"') && JS.includes("syncBubble()") && JS.includes('cur !== "chat"'));
  ck("bubble close keeps button", JS.includes("closing the panel keeps the bubble button visible"));
  ck("pool hard stop on server failure", POOL.includes("HARD STOP") && POOL.includes("hardStop = true") && POOL.includes("probeDetail"));
  ck("poller backoff + hard stop", JS.includes("hard stop after 5 server-side") && JS.includes("statusFails >= 5"));
  ck("GET read cache", JS.includes("CACHEABLE_GET") && JS.includes("apiCache.clear()"));
}
/* v157 guards (Ajju picked v2 Design 2 + ring idea): dashboard Home,
   two-segment token ring, weekly depletes before permanent */
{
  ck("dashboard token ring", HTML.includes('id="tokRingWeek"') && HTML.includes('id="tokRingPerm"') && HTML.includes('id="tokWeekCount"') && HTML.includes('id="tokPermCount"'));
  ck("ring weekly-first order", JS.includes("Weekly still depletes first") && JS.includes("rp.style.strokeDashoffset = `${-wArc}`"));
  ck("ring colours v181 perm blue week sky", CSS.includes(".ring-perm{stroke:#2563eb") && CSS.includes(".ring-week{stroke:#a8c8f5"));
  ck("dashboard quick actions + services", HTML.includes("dash-grid") && HTML.includes("Connects apps") && HTML.includes("Messages apps"));
}
/* v158 guards (Ajju 2026-12-05): full-screen chat with background-free
   floating options, My activity with lecture downloads */
{
  ck("route sets body screen", JS.includes('document.body.dataset.screen = name'));
  ck("chat full-screen no margins", CSS.includes('body[data-screen="chat"] #screens{margin-top:0;margin-bottom:0}'));
  ck("chat header options design circles", CSS.includes('body[data-screen="chat"] .appbar .icon-btn') && CSS.includes('background:rgba(255,255,255,.92)!important'));
  ck("chat tabbar design pill", CSS.includes('body[data-screen="chat"] .tabbar{position:fixed!important') && CSS.includes('body[data-screen="chat"] .tabbar a[aria-current=page]{background:#16181d!important'));
  ck("my activity labels", JS.includes('sHistory: "My activity"') && JS.includes('sHistory: "Naa activity"') && !JS.includes('sHistory: "My videos"') && !JS.includes('sHistory: "Naa videos"'));
  ck("lecture activity wiring", JS.includes('data-lec-make') && JS.includes('data-lec-open') && JS.includes('api("lecture/render"') && JS.includes('openLectureRoom(L.visual'));
  ck("worker lecture render endpoint", WORKER.includes('p === "lecture/render"') && WORKER.includes('appLectureRender') && WORKER.includes('_vp.lectures'));
  const RUNNER = readFileSync(new URL("../runner.py", import.meta.url), "utf8");
  ck("runner lecture mode", RUNNER.includes('j.get("mode") == "lecture"') && RUNNER.includes('async def lecture_job') && RUNNER.includes('captions tho download'));
}
/* v160 guards (Ajju 2026-12-05: login itself impossible during the
   server limit — Julie must run on the user's phone): saved session
   survives server-limit/unreachable states, last-known tokens on the
   phone, calm reset line on login, offline shell survives a 5xx. */
{
  ck("401 keeps session during server limit", JS.includes("async function sessionDead()") && JS.includes("if (!(await sessionDead()))") && JS.includes("session stays on the phone"));
  ck("upload 401 same session rule", JS.includes("if (await sessionDead()) { logout(true)"));
  ck("last-known tokens on phone", JS.includes('tok: store.get("tok", null)') && JS.includes('store.set("tok", d.tok)') && JS.includes('store.del("tok")'));
  ck("login calm reset line", JS.includes("function errText(e)") && JS.includes('e.message === "net" ? errText(e)'));
  ck("boot enters app with saved session", JS.includes("if (S.token) { enter(); netCheck(); } else showLogin();"));
  ck("offline shell survives 5xx page", SW.includes("page && r.status >= 500") && SW.includes("one missing asset never kills the offline shell"));
}
/* v183 guards (Ajju screenshots 2026-12-06): bubble chat-only,
   penguin top-middle with online + live progress (no white block,
   no Chat title), composer clears on send, volume phone actions */
{
  ck("bubble chat-only mode", JS.includes("CHAT_ONLY") && CSS.includes("body.chat-only .appbar") && CSS.includes("body.chat-only #s-chat .chat-hero{display:none!important}"));
  ck("penguin hero no chat title", HTML.includes('id="liveProgress"') && !HTML.includes('<h1 class="d-title" data-t="sChat">') && CSS.includes("#s-chat .chat-hero .mascot{display:block!important"));
  ck("chat spacing reserves penguin+composer", CSS.includes("padding-top:calc(88px + var(--sat))") && CSS.includes("padding-bottom:calc(154px + var(--sab))"));
  ck("composer clears on send", JS.includes("function clearComposer") && JS.includes("clearComposer(text); // v183") && JS.includes("compositionstart"));
  ck("composer restores only on true failure", JS.includes("function restoreComposer") && JS.includes("restoreComposer(text); bubble(\"bot\""));
  ck("volume phone actions", WORKER.includes('op: "volume_up"') && WORKER.includes('op: "volume_down"'));
  ck("bubble panel resize grip", HTML.includes('id="bubbleResize"') && JS.includes("bubbleSize") && CSS.includes(".bubble-resize"));
}
/* v187 guards (Ajju 2026-12-06 11:42-11:46 IST): selected Chat
   design as-is, M-format token amounts, no Online text, penguin +
   live progress on the chat screen only */
{
  ck("token amounts M format", JS.includes("(n / 1e6)") && JS.includes('useGrouping: false') && JS.includes('+ "M"') && !/lakh|crore/.test(JS));
  ck("no Online text on chat top", !HTML.includes('id="liveStatus"') && !JS.includes('el.textContent = t("online")') && CSS.includes("#s-chat .chat-live .brand-status{display:none!important}"));
  ck("penguin chat screen only", CSS.includes('body:not([data-screen="chat"]) #s-chat .chat-hero{display:none!important}') && HTML.includes('id="liveProgress"'));
  ck("chat design message + send sizes", CSS.includes("#s-chat .msg{font-size:13.5px") && CSS.includes("aspect-ratio:1") && CSS.includes('body[data-screen="chat"] .composer #chatSend{background:#16181d!important'));
  ck("worker stale-job gate + admin identity", WORKER.includes("isJobStatusAsk(cleanText || text)") && WORKER.includes("adminIdentityReply(env, u, cleanText || text, lang)") && WORKER.includes("stripFalseMobileAppLimit"));
}
/* v191 guards (Ajju 2026-12-06 12:54 IST): Take Control manual
   clicks must register — the app-set tc flag survives runner
   heartbeats, and the runner/job drain delivers the full queue */
{
  ck("tc flag survives runner heartbeats", WORKER.includes('rec.tc = !!body.tc || (rec.tc === true && (rec.pauseReason === "signin" || rec.pauseReason === "captcha"))'));
  ck("runner/job delivers full tc queue", WORKER.includes("tcInputs = q.slice(0, 120)") && !WORKER.includes("tcInputs = q.slice(0, 30)"));
  ck("live view tap sends click", JS.includes('tcSend({ type: "click", x: p.x, y: p.y })') && JS.includes('img.addEventListener("pointerup"'));
  ck("hand-back resumes job", JS.includes('await api("setup/continue", { method: "POST", json: {} })'));
}
/* v192 guards (Ajju screenshots 2026-12-06 12:58-13:15 IST):
   image-create asks never become lectures, fragment boards never
   ship, nothing sits under header/composer/tab bar, one voice
   label, ring number fits, payment failure reason surfaces */
{
  ck("image followup routing", WORKER.includes("imageFollowupIntent(cleanText, h)") && WORKER.includes("imageFollowupIntent(text, hh0)") && WORKER.includes("imageSubjectFromHistory"));
  ck("no image placeholder stands in", WORKER.includes('replace(/\\[image:[^\\]]*\\]/gi, "")') && WORKER.includes("Aa image inka ready kaaledhu"));
  ck("fragment board gate", WORKER.includes("lectureFragmentCard") && WORKER.includes("fragCards.length / cards.length >= .5") && JS.includes("minSide of [3]"));
  // v193: no reserved strip (it painted the white band) — the
  // scroll box fills the screen, messages pass under the floating
  // header, and the 140px list inset keeps the first message clear.
  ck("chat scroll starts below header", CSS.includes("#s-chat{padding-top:0!important}") && CSS.includes("#s-chat .msgs{padding-top:calc(140px + var(--sat))!important") && CSS.includes("body.add-open #s-chat .msgs{padding-bottom:calc(420px"));
  ck("home scroll clears tab bar", CSS.includes(".scroll{padding-bottom:calc(124px + var(--sab))}") && CSS.includes(".dash-grid a{flex:1;min-height:84px}"));
  ck("voice single label + form outside list", JS.includes('idle: SR ? "" : t("vNoSR")') && HTML.indexOf('id="vTextForm"') > HTML.indexOf('id="vStopBtn"') && CSS.includes(".v-state:empty{display:none}"));
  ck("ring number fits", JS.includes("hqn.style.fontSize") && CSS.includes(".ring-center b{max-width:96px"));
  ck("bubble never over header", JS.includes("const minY = 76") && JS.includes("top = Math.max(76") && JS.includes("if (box.hidden) return") && JS.includes("saved.y >= 76"));
  ck("payment failure reason surfaces", WORKER.includes("reason: rec.failReason") && JS.includes("payReasonLine(s.reason)") && JS.includes("outcome === \"failed\" ? 6") && JS.includes("pay/status?order=last") && WORKER.includes('orderId === "last"'));
}
/* v194 guards (Ajju 2026-12-06 13:47 IST): no unwanted zoom, smooth
   Take Control, captcha-blocked signup resubmits after the pause */
{
  const SETUP = readFileSync(new URL("../setup.py", import.meta.url), "utf8");
  ck("no zoom anywhere", !JS.includes('addEventListener("dblclick"') && !CSS.includes(".lv-stage.zoom") && HTML.includes("maximum-scale=1") && CSS.includes("html{touch-action:manipulation}") && CSS.includes(".lv-stage img{touch-action:none"));
  ck("inputs never auto-zoom", CSS.includes(".step .keyrow input,.tc-panel .keyrow input,.lv-mini input,.bubble-input input{font-size:16px}"));
  ck("smooth frame swap + typing", JS.includes("function tcSetFrame") && JS.includes("pre.decode()") && JS.includes("tcTypeBuf") && JS.includes("lvFlushScroll"));
  ck("turnstile detected + tc pause", SETUP.includes("challenges.cloudflare.com") && SETUP.includes('progress("paused", "captcha", CAPTCHA_PAUSE_MSG, page.url, tc=True)'));
  ck("captcha resubmit", SETUP.includes("def _resubmit_after_captcha") && (SETUP.match(/_resubmit_after_captcha\(page\)/g) || []).length >= 2);
}
/* v195 guards (Ajju screenshots 2026-12-06): tab isolation, no
   covered text/cards, truthful phone blockers, setup card tab */
{
  ck("tab conv sent to worker", JS.includes("conv: convId()") && JS.includes("x.conv = x === oldest ? null : x.id"));
  ck("chat box clipped below header", CSS.includes("#s-chat{padding-top:calc(96px + var(--sat))!important}") && CSS.includes("padding-bottom:calc(172px + var(--sab))!important"));
  ck("phone blocker in chat language", JS.includes("function tChat(") && JS.includes("p.blockedKey ? tChat(p.blockedKey, text)"));
  ck("setup card owns its tab", JS.includes('store.get("setupTab", null)') && JS.includes('store.set("setupTab", activeTab().id)'));
  ck("setup lines mirror chat language", JS.includes("const tt = (k, ...a) => tChat(k, lastUserText(), ...a)"));
}
console.log(`controlguardtest: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
