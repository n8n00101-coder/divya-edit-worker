"use strict";
// Host failover — CYCLE (Ajju 2026-12-07): 1 primary + 6 backup
// servers; when all 6 are limit-dead Julie auto-adds 3 extra servers
// herself under the standing one-allow (up to 10 total). Server 1 is
// the primary (two doors to the SAME Worker: the workers.dev host and
// this origin's /api proxy — a network door, not a backup). Backup
// servers (the user's own free Cloudflare copies, set up by Julie with
// the user's one Allow) join the pool from the Setup screen; the pool
// is cached on-device so failover works even when the primary is down.
// On unreachable/500/1101 the pool shifts to the next healthy server,
// cycles through all of them, and returns to the first when its limit
// resets.
const PRIMARY_SERVER = { id: "primary", name: "Julie server 1", bases: ["https://divya.n8n00101.workers.dev/api", "/api"] };
function cachedServers() { try { const v = JSON.parse(localStorage.getItem("dv_pool_servers") || "null"); if (Array.isArray(v) && v.length) return v; } catch {} return [PRIMARY_SERVER]; }
const apiPool = createJulieApiPool({
  servers: cachedServers(),
  storage: { get: k => localStorage.getItem("dv_pool_" + k), set: (k, v) => localStorage.setItem("dv_pool_" + k, v) },
  onStatus: ev => { if (ev.type === "shift") toast(t("serverShifted", ev.name)); if (ev.type === "return-primary") toast(t("serverBack")); if (ev.type === "pool-exhausted") maybeAutoAddServers(); renderServerPool(); },
});
let API = (apiPool.getState().servers[0] || {}).bases?.[0] || PRIMARY_SERVER.bases[0];
function activeServerId() { return apiPool.getState().activeId || "primary"; }
function tokenForServer(id) { if (!id || id === "primary") return S.token; try { return (JSON.parse(localStorage.getItem("dv_toks") || "{}"))[id] || ""; } catch { return ""; } }
function tokenForActive() { return tokenForServer(activeServerId()); }
function clearTokenFor(id) { if (!id || id === "primary") return; try { const m = JSON.parse(localStorage.getItem("dv_toks") || "{}"); delete m[id]; localStorage.setItem("dv_toks", JSON.stringify(m)); } catch {} }
function saveTokenForActive(tok) { const id = activeServerId(); if (id === "primary") return; try { const m = JSON.parse(localStorage.getItem("dv_toks") || "{}"); if (tok) m[id] = tok; else delete m[id]; localStorage.setItem("dv_toks", JSON.stringify(m)); } catch {} }
function hasBackupSession() { try { return Object.values(JSON.parse(localStorage.getItem("dv_toks") || "{}")).some(v => typeof v === "string" && v.length > 0); } catch { return false; } }
const APP_URL = "https://divya-app.n8n00101.workers.dev";
// App version — KEEP IN SYNC with sw.js `const V`. checkUpdate() compares the live
// sw.js file against this so a phone can never stay stuck on a stale cached shell.
const APP_V = "julie-v235";
/* v183 (Ajju screenshot 2026-12-06): the native bubble loads
   #/chat?bubble=1 — chat ONLY (messages + composer). The whole app
   must never appear inside the bubble like a mini app. */
const CHAT_ONLY = /[?&#]bubble=1\b/.test(location.hash) || /(?:^|[?&])bubble=1\b/.test(location.search);
if (CHAT_ONLY) document.body.classList.add("chat-only");
const BASE = new URL(".", location.href.split("#")[0].split("?")[0].replace(/\/setup$/, "/")).href; // works at / and at /divya-edit-worker/app/
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
/* v225: the auth screen owns the screen. A v224 service-worker-only
   bump (APP_V stayed v223) made checkUpdate() show the fixed "New
   version" banner forever; at bottom:158px it sat over the Log in
   button on the dummy phone and ate the tap (button stayed enabled,
   no request, no error, twice), with a voice toast over it too.
   Overlays never render while auth is open (JS guard + CSS), a pending
   update is offered after login, and a new worker never reloads the
   page out from under typed credentials. */
const authOpen = () => { const e = $("#login"); return !!e && !e.hidden; };
const store = { get: (k, d) => { try { const v = localStorage.getItem("dv_" + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem("dv_" + k, JSON.stringify(v)), del: k => localStorage.removeItem("dv_" + k) };
const S = { token: store.get("token", ""), tok: store.get("tok", null), number: store.get("number", ""), acct: store.get("acct", null), pubid: store.get("pubid", ""), waPhone: store.get("waPhone", ""), admin: store.get("admin", false), lang: store.get("lang", "en"), voice: store.get("voice", true), vf: store.get("vf", false), blind: store.get("blind", false), theme: store.get("theme", "light"), wake: store.get("wake", false), consent: store.get("consent", false), voiceId: store.get("voiceId", "house-julie"), lvMini: store.get("lvMini", false) };
if (!store.get("museLightV149", false)) { S.theme = "light"; store.set("theme", "light"); store.set("museLightV149", true); } // v149: Ajju selected Muse Design 4 clean light — existing phones move to it once; Settings can change it after.
 // v106: default OFF — the live browser view carries Muse's elements only; the floating message box is an opt-in Julie extra (Settings), never part of the standard browser view
let adminCheckState = S.admin ? "yes" : "unknown"; // v145: Admin screen explains itself instead of silently bouncing when admin is false/unchecked
const isAndroid = /android/i.test(navigator.userAgent), isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata"; } catch { return "Asia/Kolkata"; } })();

/* ---------- text ---------- */
// v187 (Ajju 2026-12-06): token amounts display in M format — 1M, 2M, 9M, 22.5M.
function fmtTok(n) { n = Math.max(0, Math.round(+n || 0)); const u = [[1e12,"T"],[1e9,"B"],[1e6,"M"]].find(([v]) => n >= v); if (u) return (n / u[0]).toLocaleString("en-US", { maximumFractionDigits: 2, useGrouping: false }) + u[1]; if (n >= 100000) return (n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2, useGrouping: false }) + "M"; return n.toLocaleString("en-IN"); }
const tokN = v => Math.max(0, +v || 0); // v217: token fields may arrive as strings — always add numbers, never concatenate
const T = {
  te: {
    skip: "Content ki vellu", numLabel: "WhatsApp number", codeLabel: "6 ankela code",
    loginSub: "Nee WhatsApp number ivvu. Code WhatsApp ki vasthundi.", loginSub2: "Nee personal AI.", loginWays: "Login vidhanam", tabLogin: "Login", tabSignup: "Sign up", tabWa: "WhatsApp",
    idLabel: "Email leda phone number", idPh: "Email leda phone number", pwLabel: "Password", newPwLabel: "Password (kanisam 8)", nameLabel: "Nee peru", emailLabel: "Email", phoneLabel: "Phone (WhatsApp) — optional", showPw: "Password chupinchu",
    logIn: "Login", forgot: "Password marchipoyava?", createAcct: "Account create cheyyi", suHint: "Kotha accounts Free plan lo start avthayi.",
    forgotT: "Password reset", forgotSub: "Nee email leda verified phone ivvu. Email ki email code, phone ki WhatsApp code vasthundi.", fgWaBtn: "WhatsApp code pampu", sendResetCode: "Reset code pampu", backLogin: "Login ki venakki", setPw: "Kotha password set cheyyi", rsSentTo: n => `${n} ki WhatsApp lo code pampa.`, rsSentEmail: n => `${n} ki email lo code pampa.`, fgNoChannel: "Ee account ki WhatsApp phone link avvaledu, email code kuda ippudu pampaledu. Google tho login ayyi Profile lo password marchu, leda Julie owner ni adugu.",
    verifyPhoneT: "Phone verify", pvSentTo: n => `${n} ki WhatsApp lo 6 ankela code pampa.`, later: "Tarvatha", needId: "Email leda phone ivvu.", needPw: "Password ivvu.", need10: "10 ankela number ivvu.", triesLeft: n => ` (${n} tries migilayi)`,
    netBlockedT: "Julie server ki connect avvaledu.", netBlocked: "Nee network (ISP) Julie server ni block chestundochu. Julie thane DNS saricheyagaladhu — nuvvu emi type cheyyalsina pani ledu.", offline: "Internet ledu. Connection chusi malli try cheyyi.", retry: "Malli try cheyyi", checking: "Check chesthunna…", backOnline: "Malli connect ayyindhi ✓", dnsHelp: "Julie, saricheyyi", msgSending: "Sending…", queueSent: "Queued message send ayyindhi ✓",
    serverLimitT: "Julie server limit ayipoyindhi.", serverLimit: "Free server limit ayipoyindhi. Repu morning 5:30 ki reset avthundhi.", serverErrT: "Julie server lo problem undhi.", serverErr: "Nee network problem kadhu — server nundi answer ravatledhu. Konchem aagi malli try cheyu.", tokLoading: "Tokens load avthunnayi…", tokUnavailable: "Tokens ippudu chupinchalenu — server answer ivvatledhu.", tokUnavailableLimit: "Server limit ayipoyindhi — tokens repu morning 5:30 ki malli kanipisthayi.",
    account: "Account", phoneOk: n => `Phone: ${n} ✓ verified`, phoneNone: "Phone link avvaledu. Link chesthe phone tho login + password reset vasthayi.", phonePend: n => `Phone ${n}: inka verify avvaledu.`, sendCode: "Code pampu", phoneLinked: "Phone link ayyindi ✓", delAcct: "Account delete cheyyi", delWarn: "Nee account, login, app chat history delete avuthayi. Password tho confirm cheyyi.", delConfirm: "Delete confirm", deleted: "Account delete ayyindi.", getCode: "Code pampu", verify: "Login", codeHint: "Code raakapothe WhatsApp lo Julie ki \"login\" ani pampu.", changeNum: "Number marchu", codeSentTo: n => `+${n} ki WhatsApp lo code pampa.`, waitCode: "Code already pampa. WhatsApp chudu.",
     sProfile: "Profile", tHome: "Home", tVoice: "Voice", tChat: "Chat", tSetup: "Setup", tPlan: "Plan", tabsLabel: "Main tabs", openProfile: "Profile open cheyyi",
    editsLeftT: "Tokens", notVerified: "verify kaaledu", quotaSub: (left, l) => `Tokens balance — video ki ~0.1M tokens · Monday ki reset`, unlimited: "Unlimited", unlimitedSub: "Owner/friend — limit ledu",
        tooBig: "Ee file 24 MB kante pedda. 24 MB lopu video attach cheyyi.", attachVideoMsg: "Ee video ni chat lo edit cheyyi", attachChatNote: "Chat lo edit avthundhi", addMenuLabel: "Add cheyyi", addGallery: "Gallery", addVideos: "Videos", addImages: "Images", addFiles: "Files", addPlugins: "Plugins", pluginStyles: "Video styles", pluginVoice: "Voice tools", attachFileMsg: "Ee file ni chusi cheppu", dmTitle: "Instagram DM automation", dmConnectStep: "DM automation ki Instagram messaging permission kavali — Instagram malli connect cheyyi (okkasari). Anthavaraku drafts queue lo untayi.", dmCheck: "Ippudu check cheyyi", dmRules: "Rules", dmAddRule: "Rule add cheyyi", dmRuleName: "Rule peru", dmKeyword: "Keyword (comment lo)", dmTemplate: "DM template ({name} vadachu)", dmAutoSend: "Ee rule ki auto-send allow", dmSave: "Save cheyyi", dmQueue: "Send queue", dmApprove: "Send cheyyi", dmDiscard: "Discard", dmEmpty: "Queue empty", dmDraft: "Draft — connect ayyaka send avuthundi", dmRate: "Instagram limit — konchem sepu aagu", dmTypeKeyword: "Keyword comment", dmTypeWelcome: "Welcome", dmTypeFaq: "FAQ reply", dmOnOff: "DM automation",
    editsLine: (left, l) => "Tokens unte enni videos ina cheyyochu — video ki ~0.1M tokens",
    jobQueued: "Edit queue lo undi", jobRunSub2: "Konchem time paduthundi. Ready ayyaka ikkade download vasthundi.", jobDoneSub2: "Download cheyyi (3 rojulu untundi).", jobFailSub2: "Ee edit nee free count lo lekka ledu. Link/file chusi malli try cheyyi.",
    email: "Email", phone: "Phone", planL: "Plan", planFree: "Free", planPrem: "Premium (owner/friend)", waLogin: "WhatsApp login", f0: "Varam ki 0.5M tokens (free)",
    openMenu: "Menu open cheyyi", closeMenu: "Menu close cheyyi", newChat: "Kotha chat", openTabs: "Chats chudu", menu: "Main menu", heyDivya: "Hey Julie — matladu", quickActions: "Shortcuts",
    sHome: "Home", sChat: "Chat", sVoice: "Voice assistant", sConnect: "Accounts connect", sSetup: "Server & API setup", sPlan: "Subscription", sAdmin: "Admin", sDownload: "App download", sMemory: "Memory", sSettings: "Settings", logout: "Logout",
    gChat: "Chat", gVoice: "Voice", gConnect: "Connect", gSetup: "Server setup", gPlan: "Plan", gDownload: "Download", gSettings: "Settings",
    planDesignSub: "Tokens · weekly first, tarvatha permanent", packsT: "Token packs", plansT: "Plans", buyT: "Buy", weeklyResetT: "Weekly reset Monday", connectDesignSub: "Accounts connect chesthe Julie pani chesthundhi", settingsDesignSub: "App · account · privacy", setupDesignSub: "Models · servers · keys", voiceDesignSub: "Matladu, Julie pani chesthundhi", appT: "App", voiceSettingsT: "Voice settings", recentT: "Recent", modelsT: "Models", serversT: "Servers", modelsReadyT: "Models ready", tapTalkT: "Tap chesi matladu", voiceCmdsSub: "Call · WhatsApp · open · songs · reminders", connectAfterT: "Connect ayina tarvatha", connectAfterDesc: "Julie upload, mail, messages anni chat lone chesthundhi. Passwords eppudu chat lo adagadhu.", readyT: "ready", liveT: "Live", backupServerT: "Backup server", setupChipT: "Setup", chatModelsT: "Chat models", videoModelsT: "Video models", doneT: "Done", screen: n => `${n} screen`,
    heySub: "Tap chesi matladu: call, WhatsApp, open, songs, reminders",
    noJob: "Edit emi ledu", noJobSub: "Chat lo topic cheppu — Julie video create chesthundi.",
    online: "Online", thinking: "Typing…", listening: "Vintunna…", releaseToSend: "Vadilithe pamputha", typeMsg: "Message…", bubblePh: "Julie tho matladu…", holdMic: "Mic ni press chesi pattuko, matladu, vadilai.", holdToTalk: "Press chesi pattukoni matladu, leda message pampu", attachImage: "Image / video pampu",
    emptyTitle: "Julie", emptySub: "Chat cheyyi, matladu, leda pani cheppu.", s1: "YouTube open cheyyi", s2: "Ippudu time entha?", s3: "Nuvvu em cheyagalavu?",
    length: "Length",
    jobRun: "Edit jarugutondi", jobRunSub: "Konchem time paduthundi. Ready ayyaka ikkade pampistha.", jobDone: "Edit ready ✓", jobDoneSub: "Chat lo chudu.", jobFail: "Edit fail ayyindi", jobFailSub: "Malli try cheyyi.", started: "Video start chesa! Ready ayyaka ikkade pampistha.", jobReadyAgo: a => `${a} kindata ready ayyindhi`, jobStartedAgo: a => `${a} kindata start ayyindhi`, jobFailedAgo: a => `${a} kindata fail ayyindhi`,
    tapToTalk: "Tap chesi matladu", vIdle: "Tap chesi matladu", vWake: "\"Hey Julie\" kosam vintunna…", vListen: "Vintunna… cheppu", vThink: "Alochistunna…", vSpeak: "Cheptunna…", vNoSR: "Ee phone browser lo voice recognition ledu. Kinda type chesi pampu — nenu answer istha.", vStop: "Aapu", vErrNet: "Voice ki internet kavali — network check chesi malli try cheyyi.", vErrNoSpeech: "Vinaledu. Orb tap chesi malli cheppu, leda kinda type cheyyi.", vErrMic: "Mic pani cheyyatledu. Browser settings lo mic permission ivvu.", vErrLang: "Ee language lo voice recognition ee phone lo ledu. Kinda type cheyyi.", vErrGeneric: "Voice start avvaledu. Malli tap cheyyi, leda kinda type cheyyi.", vTypePh: "Julie ki type cheyyi…", vSend: "Pampu",
    wakeSub: "App screen meeda open unnantha sepu vintundi", freeTitle: "Free:", freeList: "0.5M free tokens a week, calls, WhatsApp message, apps/sites open, songs, reminders, time, weather, chinna questions.", proTitle: "Pro:", proList: "unlimited shorts, multi-step agent pani, long research, account automation.",
    voiceHonest: "Julie app open ga, screen meeda unnappude vintundi (web app background lo vinadu). Call/WhatsApp silent ga pampadu: dialer leda WhatsApp ni anni fill chesi open chestundi, nuvvu Call/Send nokkali. Voice recognition browser service (Chrome lo Google) dwara jarugutundi.",
    callBtn: n => `Call ${n}`, waBtn: "WhatsApp open cheyyi", openBtn: n => `${n} open cheyyi`, playBtn: "YouTube lo vinu", openedTab: n => `${n} open chesa — kottha tab lo`, openedApp: n => `${n} open chesa`, openYTApp: "YouTube app open chesa ✓", ytNoApp: "YouTube app open avvaledhu — browser lo open chesa. Julie Android app install chesi Accessibility on chesthe app lone play chestha.", appNoApp: n => `${n} app phone lo ledu — browser lo open chesa.`, ytOpening: "YouTube app open chesthunna…", waApp: "WhatsApp app open chesa ✓", waNoApp: "WhatsApp app open avvaledhu — browser lo open chesa.", waOpening: "WhatsApp app open chesthunna…", waSent: "WhatsApp message pampina ✓", waReady: "WhatsApp open chesa — message ready ga undi, send ayyindho chat lo chudu", bubbleBridgeErr: "Julie app update cheyyi — bubble bridge pani cheyatledhu", updBanner: v => `Kotha version ${v} vachindi — Refresh cheyyi.`, updRefresh: "Refresh cheyyi", updCheck: "App update check cheyyi", updLatest: "App latest version lo undi ✓", bubbleT: "Chat bubble (anni apps meedha)", bubbleSub: "Julie bubble vere apps meedha kuda kanipisthundi", bubbleNeedApp: "Bubble ki Julie Android app (APK) kavali — browser lo radhu", bubbleNeedPerm: "Settings lo 'Display over other apps' allow cheyyi", bubbleOn: "Bubble on ayyindi ✓", bubbleOff: "Bubble off chesa", phoneT: "Phone control", phoneSub: "Chat tho phone apps ni control cheyyi", phoneNeedApp: "Phone control ki Julie Android app (APK) kavali", phoneNeedAccess: "Settings → Accessibility lo Julie ni on cheyyi, tarvatha malli cheppu", phoneDone: "Phone lo chesa ✓", phoneFail: "Phone lo cheyyalekapoya — screen meedha adhi kanipinchaledhu", phoneSetBtn: "Accessibility settings open cheyyi", phoneOn: "Phone control ready ✓", openBlocked: "Browser open cheyanivvaledu — kindha link tap cheyyi", openOff: "Auto-open off lo undi — kindha link tap cheyyi", calBtn: "Google Calendar lo add cheyyi", subBtn: "Plans chudu", pickContact: "Contacts nunchi select", typeNumber: "Number type cheyyi",
    noNumber: n => `${n} number naa daggara ledu. "save ${n} 98xxxxxxxx" ani cheppu, leda contacts nunchi select cheyyi.`, askNumber: n => `${n} phone number?`, saved: (n, x) => `${n} number save chesa (+${x}). Ee phone lo matrame untundi.`,
    remFire: t => `Reminder: ${t}`, notifTitle: "Julie reminder",
    connectNote: "Login page browser lo open avuthundi. Connect ayyaka ikkadiki tirigi raa.", connect: "Connect", connectedP: "Connected", soon: "Tvaralo", ytNoChannel: "Connect ayyindhi, kani ee account lo YouTube channel kanipinchaledu", connNoAccount: "Connect ayyindhi, kani account kanipinchaledu", ytNoChannelShort: "Channel kanipinchaledu", connNoAccountShort: "Account kanipinchaledu", acctTitle: "Google accounts", acctAdd: "＋ Account add cheyyi", addAcc: "+ Add acc", acctDefault: "Default", acctMakeDefault: "Default cheyyi", acctRemove: "Remove", acctRemoveQ: "Ee account remove cheyala?", acctCap: "10 accounts ayipoyayi — kothadi add cheyalante mundhu okati remove cheyyi.", acctYtNone: "YouTube channel ledu", acctExpired: "Malli connect cheyyali", ytWallShort: "Channel check avvaledu", ytWall: "Connect ayyindhi, kani channel check avvaledu (YouTube API wall) — account ki channel ledhu ani kaadhu, konchem sepu aagi malli chudu", acctYtWall: "Channel check avvaledu", passTitle: "Secure password card", passSub: "Nee provider account password ikkada save cheyyi — sealed ga untundhi, evariki kanipinchadhu, chat lo eppudu pampaku. Sign-in kavalsinappudu Julie automatic ga vaduthundhi, malli adagadhu.", passProvL: "Provider", passEmailL: "Email (account email, unte)", passL: "Password", passPh: "Password ikkada type cheyyi", passSave: "Sealed ga save cheyyi", passSaved: "Saved ✓ — sealed ga undhi", passNone: "Inka password save avvaledu.", passChain: "Kotha accounts kosam (Julie create chesevi)", passDel: "Saved password remove cheyyi", passMsgOk: "Save ayyindhi ✓ — sealed ga undhi, evariki kanipinchadhu.",
    setupIntro: "Rendu veellu matrame: (1) Automate with Julie — Julie ne anni setup chesthundhi, nee okka permission tho. (2) Manual — nee daggara already oka model key unte, kindha Add Model lo ivvu. Anthe.",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "Nee daggara already oka AI model key unte ikkada ivvu — Julie test chesi save chesthundhi, tarvatha chat ki ade brain avuthundhi. Key ni chat lo pampaku — ikkada secure card lone ivvu.", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "udaa: gpt-5 — lekapothe provider peru: cerebras, groq", modelKeyPh: "API key paste cheyyi", modelOwn: "Nee key nee own server lone sealed ga untundhi — andukani adi misuse avvadhu, evariki kanipinchadhu.", kaggleTitle: "Kaggle GPU — fast voice", kaggleSub: "Voice fast ga avadaniki free GPU. Julie ne Automate tho nee Kaggle account create cheyyagaladhu (OTP/captcha steps maatrame neeku aduguthundhi) — leda nuvve kaggle.com lo account create chesi phone verify chesi, Settings → API → Create New Token nunchi kaggle.json username + key ikkada paste cheyyi.", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "kaggle.json lo unna key paste cheyyi", kaggleNone: "Kaggle inka connect avvaledu.", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "Nee Kaggle account, nee key — sealed ga save avthundhi, evariki kanipinchadhu. Kaggle limit ayithe Julie automatic ga GitHub runners ki switch avthundhi.", modelNone: "Inka nee own model save avvaledu.", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `Nee keys (${n})`, keysNone: "Inka keys emi add avvaledu.", modelHealthT: n => `Chat models: ${n}`, modelHealthNone: "Inka models load avvaledu — kindha Add Model lo oka key okasari paste cheyyi, login avasaram ledu.", modelHealthInvalid: name => `${name} key pani cheyatledu — Add Model lo fresh ${name} key okasari paste cheyyi.`, memSub: "Julie nee gurinchi em gurthu pettukundho ikkada chudachu — tappu unte edit chey, avasaram lekunte forget chey.", memNotes: "Nuvvu gurthu pettukomanna vi", memSummaries: "Paatha conversations summaries", memEmpty: "Inka memory emi ledu. Chat lo 'gurthu pettuko…' ani chepthe ikkada kanipisthundhi.", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Save ayyindi ✓", memForgot: "Marchipoyindi ✓", memFacts: "Nee details", keyWorking: "Working ✓", keyNotWorking: "Pani cheyatledu", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Test chesthunna…", tcTitle: "Take Control — sign-in screen", tcHint: "Ee screen Julie browser dhi. Screen meeda tap chesi, kindha box lo type chesi sign in cheyu — ayyaka paina 'Nenu chesa ✓' nokku.", tcTypeBtn: "Type cheyyi", tcPh: "Ikkada type cheyyi…",
    googleRow: "Continue with Google", googleSub: "Nee email ni setup ki vaadutham", continueGoogle: "Continue", orLoginPw: "leda",
    consent: "Naa keys ni Julie encrypt chesi save chesi, naa requests kosam matrame vaadadaniki permission istunna.", guideBtn: "🔊 Voice tho manual setup",
    needConsent: "Julie thane cheyyanivva? Anni steps thane chesthundhi — code adigithe matrame nuvvu type chesthav.", allow: "Allow", cancel: "Cancel", save: "Save", next: "Next step", done: "Ayyindi", delData: "Naa data delete cheyyi", delDataConfirm: "Nee account, chats, tokens — anni delete avthayi. Ee action ni venakki theeyalem. Confirm cheyala?", delDataDone: "Nee data delete chesam.", templateLabel: "Style template",
    stepNot: "Inka ledu", stepOk: w => `Connected${w ? " · " + w : ""}`, stepFail: "Test fail", oneTap: "One-tap connect", openCreate: "Open & key create", pasteKey: "Key ikkada paste cheyyi", paste: "Paste", testSave: "Test & save", test: "Test", remove: "Remove", oauthSoon: "OAuth login tvaralo; ippudu token paste cheyyi.",
    foundKey: (n, l) => `${n} key dorikindi (…${l}). Save cheyyana?`, keySaved: n => `${n} key save ayyindi, test pass.`, keyBad: n => `Idi ${n} key laaga ledu.`,
    guideStep: (n, d) => `${n} manual step. ${d} Nee daggara key unte ikkada paste cheyyi — leda one-tap setup tho Julie anni chesthundhi.`, guideReturn: "Key copy chesava? Clipboard nunchi chustunna.", guidePaste: "Key ni box lo paste chesi Test & save nokku.", guideDone: "Anni steps ayyayi. Super!", guideNextQ: n => `Next: ${n}. Continue cheyyana?`,
    serverTitle: "Nee sontha server: ", serverText: "Okka Allow ivvu — token card kindhane undhi, token save cheyyagane server setup thane start avthundhi. Progress ikkade live ga kanipisthundhi.", serverShifted: n => `Server 1 limit ayipoyindhi — ${n} ki shift ayya. Julie continue avthundhi.`, serverBack: "Server 1 malli work avthundhi — venakki vachesa.", serverLogin: "Backup server meedha login avvu — nee main session safe gane undi.", serverPoolT: "Nee servers (auto-shift)", serverSetupBtn: "Backup server setup cheyu", serverSetupAsk: "Nee sontha free Cloudflare account lo Julie oka backup server setup chesthundhi. Nuvvu okkasari sign-in cheyali, migilina anni Julie chesthundhi. Allow chesthava?", serverSetupStart: "Backup server setup start chesa — sign-in step vasthe app lone chupistha.", serverNone: "Backup server inka ledu. Server 1 limit ayithe Julie aagipothundhi.", serverActive: "ippudu idhe work avthundhi", serverDown: "down",
    d_openrouter: "Free AI models tho brain (backup).", d_groq: "Fast brain + voice-to-text.", d_gemini: "Images/screenshots chadavadaniki.", d_cloudflare: "Nee sontha server (Worker) kosam.", d_github: "Video machine (Actions) kosam.", d_huggingface: "AI models/voices kosam.",
    planNow: (p, bal) => `Nee plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} — video ki ~0.1M tokens; tokens unte enni videos ina cheyyochu.`,
    freePlan: "Free", f1: "Voice commands: call, WhatsApp, open apps, songs, reminders, time, weather", f2: "Chat & chinna questions", f3: "Blind users kosam voice-first mode", f4: "Nee sontha API keys vaadochu",
    p1: "Unlimited video edits", p2: "Multi-step agent pani, long research", p3: "Account automation (post/upload — nee OK tho)", priceSoon: "Price: tvaralo", comingSoon: "Tvaralo vasthundi", noPayNote: "Ippudu payments levu. Pro ready ayyaka cheptham.", payMethodT: "Payment method", payNone: "Inka payment method add cheyyalehu", payNoneShort: "Ledhu", payNotConnected: "Provider connect avvalehi", payAdd: "Payment method add cheyyi", paySetupNote: "Card details Julie lo eppudu collect cheyyamu. Card provider hosted secure page lone enter cheyyali.", payNotReady: "Payment provider inka connect avvalehi — owner provider account/KYC setup ayyaka hosted secure page open avthundhi. Card details ikkada ivvaku.", payFeeNote: "Razorpay fee thakkuva (2% + GST). Direct UPI 0% kaani manual verify — tarvatha option.", payProcessing: "Payment process avthundhi…", payDone: "Payment ayithe tokens permanent ga add avthayi.", paySuccess: "Payment success — tokens add ayyayi.", payFailed: "Payment fail ayindhi. Tokens em deduct avvaledhu.", payCancelled: "Payment cancel ayindhi. Tokens em deduct avvaledhu.", payReady: "Razorpay connect ayindhi", payTestMode: "Test mode lo undhi — real payment work avvadhu. Live keys pettali.", needField: "Mundu details enter cheyu.", payPhoneNeeded: "Payment ki phone number link cheyyali — profile lo phone verify chesi malli try cheyu.", payKeysT: "Payment keys (secure card)", payKeysSub: "Razorpay / Cashfree keys ikkada enter cheyu. Keys sealed ga save avthayi, evariki kanipinchavu. Chat lo keys eppudu pampaku.", payKeysIdL: "Key ID", payKeysSecL: "Secret key", payKeysWhL: "Webhook secret (optional)", payKeysSave: "Keys save cheyu", payKeysSaved: "Keys save ayyayi ✓ — sealed ga unnayi.", payKeysBad: "Keys sariga ivvu — Key ID + Secret key rendu kavali.", payKeysIncomplete: "Secret key incomplete ga undhi — Razorpay dialog nundi full Secret copy chesi malli save cheyu.", currentPlan: "Current plan", payPickPack: "Painunna pack nokku — Razorpay secure page open avthundhi.", payKeysAdminOnly: "Admin account tho login ayyi keys save cheyu.", payKeysNet: "Server reach avvaledu. Malli try cheyu.", planAdminKeys: "Payment keys pettali (Admin)", adminLockedT: "Admin access", adminChecking: "Admin access check chesthunna…", adminLockedMsg: a => `Ee account ki Admin access ledhu${a ? " (" + a + ")" : ""}. Admin account tho login avvu.`, adminCheckFail: "Admin access check avvaledhu. Internet chusi malli try cheyu.", adminRecheck: "Malli check cheyu",
    installNow: "App install cheyyi", installed: "Julie ee device lo already app laaga install ayyindi ✓", canInstall: "Ee browser lo one-tap install undi.", cantPrompt: "Ee browser auto install chupinchadu — kinda steps follow avvu.", notApk: "Idi browser nunchi app laaga install avuthundi (PWA). Play Store APK kaadu.",
    and1: "Chrome lo ee page open cheyyi.", and2: "Paina \"App install cheyyi\" nokku, leda menu (⋮) → \"Install app\" / \"Add to Home screen\".", and3: "Home screen lo Julie icon vasthundi.",
    ios1: "Safari lo ee page open cheyyi.", ios2: "Share (□↑) nokku → \"Add to Home Screen\".", ios3: "\"Add\" nokku. Home screen nunchi open cheyyi.",
    pc1: "Chrome/Edge address bar lo install icon (⊕ / monitor) nokku.", pc2: "Leda menu → \"Install Julie\" / \"Apps → Install this site as an app\".",
    language: "Language", voiceReplies: "Voice replies", voiceRepliesSub: "Mic lo adigithe Julie gattiga reply chestundi", voiceFirst: "Voice-first mode", voiceFirstSub: "Prathi result gattiga cheptundi, answer tarvatha malli vintundi (blind users kosam)", blindMode: "Blind Mode", blindModeSub: "Anni voice tho — pedha buttons, high contrast, captcha guide, voice signup", theme: "Theme", auto: "Auto", light: "Light", dark: "Dark", connected: "Connected accounts",
    inviteTitle: "Friends ni invite cheyyi", inviteSub: "Okkaru join aithe iddariki 1M tokens (10 shorts leda 1× 10-min video). Pool tokens expire avvavu.", copy: "Copy", redeem: "Redeem", inviteStatus: (i, e) => `${i} invites · ${fmtTok(e || 0)} tokens vachayi`, tokSub: (w, p, v, d) => `Week lo ${fmtTok(w)} tokens migilayi · permanent ${fmtTok(p)} · video ki ~0.1M tokens · reset ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens expire avvavu", voiceSignup: "Voice tho signup cheyyi", voiceIncluded: "Voice assistant included — anni plans lo", tokensL: "Tokens", userIdL: "Nee ID", waConnect: "WhatsApp connect cheyyi", quickActionsT: "Quick actions", tokTotalL: "Motham tokens", setupHeroPaused: n => `Setup paused — ${n} kosam nee okka tap kavali`, setupHeroWaiting: "Setup — verification mail kosam waiting, Julie ye open chesthundhi", setupProgress: (a, b) => `${a}/${b} models ready ayyayi`, setupNow: "Ippudu jaruguthundhi", setupModelsAdded: "Models add ayyayi", setupServersAdded: "Servers add ayyayi", setupKeysAdded: "Keys add ayyayi", setupNext: "Tarvatha", setupDemoT: "How to setup — demo video", setupDemoSub: "Okka Allow tho Julie models + servers setup chesthundhi. Progress ikkade live ga kanipisthundhi.", inviterModelsNote: "Nee own models inka ready avvaledhu — invite chesina user models tho pani chesthunna. Nee keys ready ayyaka automatic ga nee models ke shift avutha.", capDone: "Captcha solve chesa ✓", capNo: "Sare, solve cheyaledu.", capAskShot: "Captcha screenshot pampu, nenu chadivi answer cheptha.", blindHello: "Blind Mode on. Anni voice tho cheptha.",
    netErr: "Network problem. Malli try cheyyi.", micDenied: "Mic permission ivvu (browser settings lo).", noRec: "Ee browser lo voice record avvadu.", loggedIn: n => `${n} tho login`, orDone: "OpenRouter connect ayyindi ✓", orFail: "OpenRouter connect avvaledu.",
    voicePick: "Voice (Julie gonthu)", voiceLoading: "Voices load avthunnayi… (modati sari ~90 MB download)", voiceMaking: "Voice tayyor avthundhi…", lvMiniT: "Floating message box", lvMiniSub: "Live view paina chinna message box — page nunchi bayataki rakunda Julie tho matladachu", lvMiniPh: "Julie ki message…", lvMiniSent: "Julie ki pampina ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices load avvaledhu — internet check chesi malli try cheyyi. Ippudu system voice tho matladthunna.", voiceRetry: "Voices malli load cheyyi", voiceRetryNote: "Kokoro load avvaledhu — ippudu phone system voice matrame play avthundhi, andhuke anni voices okela vinipisthayi.", voicePlayedSystem: l => `Ee voice Kokoro kadhu — phone system voice (${l}) tho play ayyindhi. Kokoro load ayyaka selected voice vintundhi.`, voiceNoVoice: "Voice play avvaledhu — Kokoro load avvaledhu, phone lo voice kuda ledu. Internet check cheyyi.", voiceSample: "Ee voice tho matladutha.", voiceHouseNote: "Idhi Julie sontha voice — sample approve chesina recording ye, as-it-is.", voiceHouseDown: "Julie voice ippudu andubatulo ledhu — cheppakunda vere voice ki marchanu.", voiceDiviFallback: "Divi voice ippudu raaledhu — phone voice tho explanation continue chesthunna, steps sync lone untayi.", voiceVisualOnly: "Voice ippudu ledu — visual steps matrame chupisthunna.", lecCapStyleT: "Caption style select cheyu", lecCapPosT: "Captions ekkada undali?", lecBgmT: "Topic ki saraina background music add cheyu", lecMakeVideo: "Video cheyu", lecCapKaraoke: "Karaoke highlight", lecCapBold: "Bold pop", lecCapMinimal: "Minimal clean", lecCapMarker: "Yellow marker", lecCapType: "Typewriter", lecPosBottom: "Kinda", lecPosTop: "Paina", lecPosCenter: "Madhyalo", lecCapPreview: "Ee style lo captions ila untayi", vChild: "Pillalu", vTeen: "Teenage", vAdult: "30–60", vElder: "60+ peddalu", vFemale: "Female", vMale: "Male", gsAsk: "Setup cheyala? Julie anni setup chesthundhi — accounts, API keys, server — neeku emi cheyalsina pani undadhu.", gsDeclined: "Sare, setup cheyaledu. Chat panichesthundi — setup kavali ante Setup screen lo eppudaina start cheyochu.", gsStopped: "Sare, ikkada aapesthunna. Setup screen lo continue cheyochu.", gsVerifyAsk: "Verification mail vachindhi — link Julie ne open chesthundhi, migilina anni nene chestha.", sPost: "YouTube post", postIntro: "Edit chesina video ni YouTube lo post cheyyi. Title, description, tags ivvu, schedule kuda set cheyochu.", postVideo: "Video (job id leda link)", postJobPh: "Job id leda video link", postTitle: "Title", postDesc: "Description", postTags: "Tags (comma tho)", postTagsPh: "julie, ai, video", postPrivacy: "Privacy", postSchedule: "Schedule (optional)", postThumb: "Thumbnail (optional)", postBtn: "YouTube lo post cheyyi", postDone: "Post ayyindi ✓", postViews: "Views", postLikes: "Likes", postComments: "Comments", postNeedVideo: "Video job id leda link ivvu.", sHistory: "Naa activity", gHistory: "Naa activity", histIntro: "Nee videos mariyu lecture rooms anni ikkade. Video download cheyochu; lecture room ni captions tho video ga kuda download cheyochu.", histEmpty: "Inka emi ledu. Chat lo video attach cheyyi leda lecture adugu.", histWatch: "Chudu / Download", histUpload: "Upload cheyu", histDone: "Ready", histFail: "Fail ayyindi", histEditing: "Edit avthondi", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Lecture open cheyu", lecDownload: "Captions tho video download", lecMaking: "Lecture video thayaravthondi…", lecFail: "Lecture video fail ayyindi — malli try cheyu", lecSteps: n => `${n} steps`,
    setupOneTap: "One-tap setup start cheyyi (okka permission)", setupConsent: "Okka permission tho Julie anni chesthundhi — accounts create cheyyadam, API keys theeskovadam, captchas solve cheyyadam, server setup — anni Julie ne chesthundhi. Neeku emi cheyalsina pani undadhu.", setupHowT: "Setup ela work avthundhi?", setupHowDivyaT: "Julie chesthundhi: ", setupHowDivya: "accounts create cheyyadam, API keys theeskovadam, captchas solve cheyyadam, Cloudflare server setup cheyyadam — anni Julie ne chesthundhi, nee okka permission tho.", setupHowYouT: "Neeku okkasari matrame: ", setupHowAfterT: "Tarvatha: ", setupHowAfter: "setup ayyaka Julie chat lo neeku chepthundhi — appudu nunchi Julie nee accounts tho panichesthundi.", setupHowNote: "Julie anni chesthundhi — nee permission tho. SMS code thappa, neeku emi cheyalsina pani undadhu — verification link Julie ne open chesthundhi.", setupStepNote: "Kindha prathi step ki state untundhi: Connected = key save ayyindhi ✓ · Waiting on you = SMS code, leda email link (Julie ne open chesthundhi) matrame kavali · Not set = inka cheyyaledu · Test fail = key work avvatledhu, malli try cheyyi.", stepWaiting: "Wait chesthundhi — SMS code, leda email link (Julie open chesthundhi)", stepYouDo: "Ee step ni Julie chesthundhi — neeku emi cheyalsina pani ledu.", setupNeedEmail: "Kotha accounts kosam email kavali — Profile lo email set cheyyi.", setupOpen: "Browser lo open cheyyi", liveBtn: "Browser open cheyyi", liveTitle: "Julie browser — live", liveWaiting: "Browser frame kosam wait chesthunna…", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "Setup ayyindhi ✓", setupRunning: "Setup nadusthundhi…", setupPaused: "Pause ayyindhi — nee okka tap kosam aagindhi.", setupFailed: "Setup fail ayyindhi.", setupStalled: "Setup aagipoyindhi", setupStalledSub: "30 nimishalu nunchi progress ledu — setup machine aagipoyindhi emo. Retry chesi malli start cheyyi.", setupStepStalled: "Aagipoyindhi — progress ledu", setupRetry: "Setup malli cheyu", setupAsk: "Setup cheyala? Julie anni setup chesthundhi — accounts, API keys, server — neeku emi cheyalsina pani undadhu.", setupAllow: "Setup cheyu", setupDoneMsg: "Setup run ayipoyindhi — servers status Setup screen lo chudu", setupFeedLine: "Setup status motham Setup screen lone undhi — chat lo okka line matrame.", setupStepDone: "Ayyindhi ✓", setupStepRunning: "Jarugutondhi…", setupStepPaused: "Nee okka tap kosam aagindhi", setupStepFailed: "Fail ayyindhi — migilina steps tho continue chesthunna", setupPauseEmail: "Verification link nee email ki vachindhi — link ni nuvvu tap cheyyaku, Julie ne link open chesi sign in avthundhi.", gmailConsentT: "Gmail permission kavali", gmailConsentLine: "Gmail read permission kavali — okkasari allow cheyu, Julie thane verification mail chadivi setup continue chesthundhi.", gmailAllowBtn: "Gmail allow cheyyi", gmailWaitMail: "Verification mail kosam chusthunna — mail vachaka Julie thane link open chesthundhi.", lvMailNoToken: "Julie ki nee Gmail permission ledhu — anduke verification link thane theesukolekunda undhi. Setup screen lo 'Gmail allow cheyyi' okkasari tap cheyyi — tarvatha link Julie ne open chesthundhi. (Runner wait chesthundhi.)", gmailReadErr: "Gmail chadavaledhu — malli try chesthunna.", setupPauseSms: "Phone ki vachina SMS code ni ikkada ivvu, migilina anni nene chestha.", setupDidIt: "Nenu chesa ✓", setupPauseSignin: "Sign-in kavali — 'Take control' tho Julie browser lo sign in cheyu, tarvatha 'Nenu chesa ✓' nokku.", setupPauseCaptcha: "Image challenge vachindhi — 'Take control' tho okkasari chusi continue cheyu.", setupParkedLine: "Ee okka step nee kosam wait chesthondhi — migilina models continue avthayi.", autoLogT: "Julie thane chesina setup — auto log", openYT: "YouTube open cheyyi", setupYouEmail: "Verification link nee email ki vachindhi — link ni nuvvu tap cheyyaku, Julie ne link open chesi sign in avthundhi.", setupYouSms: "Phone ki vachina SMS code ni okkasari ivvu — migilina anni nene chestha.", capSolving: "Captcha vachindhi — Julie ne solve chesthundhi, nee permission tho.", capNeedTap: "Image challenge aithe okka tap cheppu, nenu solve chestha.", browseT: "🌐 Browser pani", browseRunningT: "🌐 Browse nadusthundhi…", browseDoneT: "🌐 Browse ayipoyindhi ✓", browseFailT: "🌐 Browse complete avvaledu", browsePausedT: "🌐 Browse pause — nee okka step kavali",
  },
  en: {
    skip: "Skip to content", numLabel: "WhatsApp number", codeLabel: "6-digit code",
    loginSub: "Enter your WhatsApp number. The code comes on WhatsApp.", loginSub2: "Your personal AI.", loginWays: "Ways to log in", tabLogin: "Log in", tabSignup: "Sign up", tabWa: "WhatsApp",
    idLabel: "Email or phone number", idPh: "Email or phone number", pwLabel: "Password", newPwLabel: "Password (8+ characters)", nameLabel: "Your name", emailLabel: "Email", phoneLabel: "Phone (WhatsApp) — optional", showPw: "Show password",
    logIn: "Log in", forgot: "Forgot password?", createAcct: "Create account", suHint: "New accounts start on the Free plan.",
    forgotT: "Reset password", forgotSub: "Enter your email or verified phone. Email gets an email code; phone gets a WhatsApp code.", fgWaBtn: "Send WhatsApp code instead", sendResetCode: "Send reset code", backLogin: "Back to log in", setPw: "Set new password", rsSentTo: n => `Code sent on WhatsApp to ${n}.`, rsSentEmail: n => `Code sent by email to ${n}.`, fgNoChannel: "This account has no linked WhatsApp phone and an email code can't be sent right now. Log in with Google and change the password in Profile, or ask the Julie owner for help.",
    verifyPhoneT: "Verify phone", pvSentTo: n => `We sent a 6-digit code on WhatsApp to ${n}.`, later: "Later", needId: "Enter your email or phone.", needPw: "Enter your password.", need10: "Enter a 10-digit number.", triesLeft: n => ` (${n} tries left)`,
    netBlockedT: "Can't reach Julie's server.", netBlocked: "Your network may be blocking Julie's server. Julie can fix the DNS herself — you don't type anything.", offline: "You're offline. Check your connection and try again.", retry: "Try again", checking: "Checking…", backOnline: "Back online ✓", dnsHelp: "Julie, fix it", msgSending: "Sending…", queueSent: "Queued message sent ✓",
    serverLimitT: "Julie's server limit is reached.", serverLimit: "Free server limit used up. Resets at 5:30 AM IST.", serverErrT: "Julie's server has a problem.", serverErr: "This is not your network — the server isn't answering. Wait a little and try again.", tokLoading: "Loading tokens…", tokUnavailable: "Tokens can't be shown right now — the server isn't answering.", tokUnavailableLimit: "Server limit reached — tokens will show again after 5:30 AM IST.",
    account: "Account", phoneOk: n => `Phone: ${n} ✓ verified`, phoneNone: "No phone linked. Link one to log in by phone and reset your password.", phonePend: n => `Phone ${n}: not verified yet.`, sendCode: "Send code", phoneLinked: "Phone linked ✓", delAcct: "Delete account", delWarn: "This deletes your account, login and app chat history. Confirm with your password.", delConfirm: "Confirm delete", deleted: "Account deleted.", getCode: "Send code", verify: "Log in", codeHint: "No code? Send \"login\" to Julie on WhatsApp.", changeNum: "Change number", codeSentTo: n => `Code sent on WhatsApp to +${n}.`, waitCode: "Code already sent. Check WhatsApp.",
     sProfile: "Profile", tHome: "Home", tVoice: "Voice", tChat: "Chat", tSetup: "Setup", tPlan: "Plan", tabsLabel: "Main tabs", openProfile: "Open profile",
    editsLeftT: "Tokens", notVerified: "not verified", quotaSub: (left, l) => `Token balance — a video costs ~0.1M tokens · resets Monday`, unlimited: "Unlimited", unlimitedSub: "Owner/friend — no limit",
        tooBig: "This file is over 24 MB. Attach a video under 24 MB.", attachVideoMsg: "Edit this video in chat", attachChatNote: "Will edit in chat", addMenuLabel: "Add", addGallery: "Gallery", addVideos: "Videos", addImages: "Images", addFiles: "Files", addPlugins: "Plugins", pluginStyles: "Video styles", pluginVoice: "Voice tools", attachFileMsg: "Look at this file and tell me", dmTitle: "Instagram DM automation", dmConnectStep: "DM automation needs the Instagram messaging permission — reconnect Instagram once. Until then, drafts stay queued.", dmCheck: "Check now", dmRules: "Rules", dmAddRule: "Add rule", dmRuleName: "Rule name", dmKeyword: "Keyword (in comment)", dmTemplate: "DM template ({name} works)", dmAutoSend: "Allow auto-send for this rule", dmSave: "Save", dmQueue: "Send queue", dmApprove: "Send", dmDiscard: "Discard", dmEmpty: "Queue is empty", dmDraft: "Draft — sends after connect", dmRate: "Instagram limit — wait a while", dmTypeKeyword: "Keyword comment", dmTypeWelcome: "Welcome", dmTypeFaq: "FAQ reply", dmOnOff: "DM automation",
    editsLine: (left, l) => "With tokens you can make any number of videos — a video costs ~0.1M tokens",
    jobQueued: "Edit is queued", jobRunSub2: "This takes a few minutes. The download appears here when it's ready.", jobDoneSub2: "Download it (kept for 3 days).", jobFailSub2: "This one didn't count toward your free edits. Check the link/file and try again.",
    email: "Email", phone: "Phone", planL: "Plan", planFree: "Free", planPrem: "Premium (owner/friend)", waLogin: "WhatsApp login", f0: "0.5M free tokens a week",
    openMenu: "Open menu", closeMenu: "Close menu", newChat: "New chat", openTabs: "Chats", menu: "Main menu", heyDivya: "Hey Julie — talk", quickActions: "Shortcuts",
    sHome: "Home", sChat: "Chat", sVoice: "Voice assistant", sConnect: "Connect accounts", sSetup: "Server & API setup", sPlan: "Subscription", sAdmin: "Admin", sDownload: "Download app", sMemory: "Memory", sSettings: "Settings", logout: "Log out",
    gChat: "Chat", gVoice: "Voice", gConnect: "Connect", gSetup: "Server setup", gPlan: "Plan", gDownload: "Download", gSettings: "Settings",
    planDesignSub: "Tokens · weekly first, then permanent", packsT: "Token packs", plansT: "Plans", buyT: "Buy", weeklyResetT: "Weekly reset Monday", connectDesignSub: "Connect accounts and Julie does the work", settingsDesignSub: "App · account · privacy", setupDesignSub: "Models · servers · keys", voiceDesignSub: "Speak, Julie does the work", appT: "App", voiceSettingsT: "Voice settings", recentT: "Recent", modelsT: "Models", serversT: "Servers", modelsReadyT: "Models ready", tapTalkT: "Tap and speak", voiceCmdsSub: "Call · WhatsApp · open · songs · reminders", connectAfterT: "After connecting", connectAfterDesc: "Julie uploads, mail and messages — all from chat. Passwords are never asked in chat.", readyT: "ready", liveT: "Live", backupServerT: "Backup server", setupChipT: "Setup", chatModelsT: "Chat models", videoModelsT: "Video models", doneT: "Done", screen: n => `${n} screen`,
    heySub: "Tap and speak: call, WhatsApp, open, songs, reminders",
    noJob: "No edit yet", noJobSub: "Tell me a topic in chat — Julie creates the video.",
    online: "Online", thinking: "Typing…", listening: "Listening…", releaseToSend: "Release to send", typeMsg: "Message…", bubblePh: "Chat with Julie…", holdMic: "Press and hold the mic, speak, then let go.", holdToTalk: "Press and hold to talk, or send message", attachImage: "Send image or video",
    emptyTitle: "Julie", emptySub: "Chat, talk, or give me a task.", s1: "Open YouTube", s2: "What time is it?", s3: "What can you do?",
    length: "Length",
    jobRun: "Editing your video", jobRunSub: "This takes a few minutes. I'll send it here when ready.", jobDone: "Edit ready ✓", jobDoneSub: "Watch it in chat.", jobFail: "Edit failed", jobFailSub: "Try again.", started: "Video started! I'll send it right here when ready.", jobReadyAgo: a => `ready ${a} ago`, jobStartedAgo: a => `started ${a} ago`, jobFailedAgo: a => `failed ${a} ago`,
    tapToTalk: "Tap to talk", vIdle: "Tap to talk", vWake: "Listening for \"Hey Julie\"…", vListen: "Listening… go ahead", vThink: "Thinking…", vSpeak: "Speaking…", vNoSR: "Voice recognition isn't supported in this browser. Type below instead — I'll still answer.", vStop: "Stop", vErrNet: "Voice needs internet — check your network and try again.", vErrNoSpeech: "I didn't hear that. Tap the orb and try again, or type below.", vErrMic: "The microphone isn't working. Allow mic access in browser settings.", vErrLang: "Voice recognition for this language isn't on this phone. Type below instead.", vErrGeneric: "Voice couldn't start. Tap again, or type below.", vTypePh: "Type to Julie…", vSend: "Send",
    wakeSub: "Listens only while the app is open on screen", freeTitle: "Free:", freeList: "0.5M free tokens a week, calls, WhatsApp messages, open apps/sites, songs, reminders, time, weather, short questions.", proTitle: "Pro:", proList: "unlimited shorts, multi-step agent tasks, long research, account automation.",
    voiceHonest: "Julie listens only while the app is open on screen (a web app can't listen in the background). It can't call or send WhatsApp silently: it opens the dialer or WhatsApp with everything filled in, and you tap Call or Send. Speech recognition runs through the browser's service (Google in Chrome).",
    callBtn: n => `Call ${n}`, waBtn: "Open WhatsApp", openBtn: n => `Open ${n}`, playBtn: "Listen on YouTube", openedTab: n => `Opened ${n} in a new tab`, openedApp: n => `Opened ${n}`, openYTApp: "Opened the YouTube app ✓", ytNoApp: "The YouTube app didn't open — opened in the browser instead. Install the Julie Android app and turn on Accessibility so I can play it in the app.", appNoApp: n => `${n} app isn't on this phone — opened in the browser instead.`, ytOpening: "Opening the YouTube app…", waApp: "Opened the WhatsApp app ✓", waNoApp: "The WhatsApp app didn't open — opened in the browser instead.", waOpening: "Opening the WhatsApp app…", waSent: "WhatsApp message sent ✓", waReady: "Opened WhatsApp — the message is ready; check the chat to confirm it sent", bubbleBridgeErr: "Update the Julie app — the bubble bridge is not responding", updBanner: v => `New version ${v} is out — refresh to get it.`, updRefresh: "Refresh", updCheck: "Check for app updates", updLatest: "App is on the latest version ✓", bubbleT: "Chat bubble (over other apps)", bubbleSub: "Julie's bubble stays visible over other apps", bubbleNeedApp: "The bubble needs the Julie Android app (APK) — it can't work in a browser", bubbleNeedPerm: "Allow 'Display over other apps' in Settings", bubbleOn: "Bubble is on ✓", bubbleOff: "Bubble turned off", phoneT: "Phone control", phoneSub: "Control your phone's apps by chat", phoneNeedApp: "Phone control needs the Julie Android app (APK)", phoneNeedAccess: "Turn Julie on in Settings → Accessibility, then ask again", phoneDone: "Done on your phone ✓", phoneFail: "Couldn't do it on the phone — it wasn't visible on screen", phoneSetBtn: "Open Accessibility settings", phoneOn: "Phone control ready ✓", openBlocked: "Browser blocked it — tap the link below", openOff: "Auto-open is off — tap the link below", calBtn: "Add to Google Calendar", subBtn: "See plans", pickContact: "Pick from contacts", typeNumber: "Type number",
    noNumber: n => `I don't have ${n}'s number. Say "save ${n} 98xxxxxxxx", or pick from contacts.`, askNumber: n => `${n}'s phone number?`, saved: (n, x) => `Saved ${n} (+${x}). It stays on this phone only.`,
    remFire: t => `Reminder: ${t}`, notifTitle: "Julie reminder",
    connectNote: "Sign-in opens in your browser. Come back here when done.", connect: "Connect", connectedP: "Connected", soon: "Soon", ytNoChannel: "Connected, but no YouTube channel found on this account", connNoAccount: "Connected, but no account found", ytNoChannelShort: "No channel found", connNoAccountShort: "No account found", acctTitle: "Google accounts", acctAdd: "＋ Add account", addAcc: "+ Add acc", acctDefault: "Default", acctMakeDefault: "Make default", acctRemove: "Remove", acctRemoveQ: "Remove this account?", acctCap: "10 accounts connected — remove one first to add another.", acctYtNone: "No YouTube channel", acctExpired: "Reconnect needed", ytWallShort: "Channel not verified", ytWall: "Connected, but the channel could not be verified (YouTube API wall) — this does not mean the account has no channel; check again later", acctYtWall: "Channel not verified", passTitle: "Secure password card", passSub: "Save your provider-account password here — it stays sealed, is never shown, and must never be sent in chat. When a sign-in needs it, Julie uses it automatically and never asks again.", passProvL: "Provider", passEmailL: "Email (the account email, if any)", passL: "Password", passPh: "Type the password here", passSave: "Save sealed", passSaved: "Saved ✓ — sealed", passNone: "No password saved yet.", passChain: "For new accounts Julie creates", passDel: "Remove saved password", passMsgOk: "Saved ✓ — sealed, never shown to anyone.",
    setupIntro: "Just two ways: (1) Automate with Julie — Julie sets up everything itself, with your one-time permission. (2) Manual — already have a model key? Add it below. That's all.",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "Already have an AI model key? Give it here — Julie tests it, saves it, and uses it as your chat brain. Never send a key in chat — enter it only in this secure card.", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "e.g. gpt-5 — or just a provider: cerebras, groq", modelKeyPh: "Paste the API key", modelOwn: "Your key stays sealed on your own server — that's why it can't be misused or seen by anyone.", kaggleTitle: "Kaggle GPU — fast voice", kaggleSub: "A free GPU so voice finishes fast. Julie can create your Kaggle account for you from Automate (she'll only ask you for OTP/captcha steps) — or create it yourself at kaggle.com, verify your phone, then paste the username + key from Settings → API → Create New Token (kaggle.json) here.", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "Paste the key from kaggle.json", kaggleNone: "Kaggle is not connected yet.", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "Your Kaggle account, your key — saved sealed, never shown to anyone. If Kaggle hits its limit, Julie switches to GitHub runners automatically.", modelNone: "No model of your own saved yet.", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `Your keys (${n})`, keysNone: "No keys added yet.", modelHealthT: n => `Chat models: ${n}`, modelHealthNone: "No models loaded yet — paste one key once in Add Model below, no login needed.", modelHealthInvalid: name => `${name} key is not working — paste a fresh ${name} key once in Add Model.`, memSub: "Everything Julie remembers about you — edit anything that is wrong, forget anything you do not want kept.", memNotes: "Things you asked Julie to remember", memSummaries: "Summaries of earlier conversations", memEmpty: "Nothing remembered yet. Say 'remember…' in chat and it will appear here.", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Saved ✓", memForgot: "Forgotten ✓", memFacts: "Your details", keyWorking: "Working ✓", keyNotWorking: "Not working", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Testing…", tcTitle: "Take Control — sign-in screen", tcHint: "This screen is Julie's browser. Tap the screen and type in the box below to sign in — then tap 'I did it ✓' above.", tcTypeBtn: "Type", tcPh: "Type here…",
    googleRow: "Continue with Google", googleSub: "Uses your email for setup", continueGoogle: "Continue", orLoginPw: "or",
    consent: "I give Julie permission to save my keys encrypted and use them only for my requests.", guideBtn: "🔊 Manual setup by voice",
    needConsent: "Allow Julie to do this herself? She handles every step — you only ever type a code if one is asked.", allow: "Allow", cancel: "Cancel", save: "Save", next: "Next step", done: "Done", delData: "Delete my data", delDataConfirm: "Your account, chats and tokens will all be deleted. This can't be undone. Confirm?", delDataDone: "Your data has been deleted.", templateLabel: "Style template",
    stepNot: "Not set", stepOk: w => `Connected${w ? " · " + w : ""}`, stepFail: "Test failed", oneTap: "One-tap connect", openCreate: "Open & create key", pasteKey: "Paste key here", paste: "Paste", testSave: "Test & save", test: "Test", remove: "Remove", oauthSoon: "OAuth sign-in coming soon; paste a token for now.",
    foundKey: (n, l) => `Found a ${n} key (…${l}). Save it?`, keySaved: n => `${n} key saved and tested.`, keyBad: n => `That doesn't look like a ${n} key.`,
    guideStep: (n, d) => `${n} manual step. ${d} If you already have a key, paste it here — or use one-tap setup and Julie does everything.`, guideReturn: "Did you copy the key? Checking the clipboard.", guidePaste: "Paste the key in the box and tap Test and save.", guideDone: "All steps are done. Great!", guideNextQ: n => `Next: ${n}. Continue?`,
    serverTitle: "Your own server: ", serverText: "Give one Allow — the token card is right below; saving the token auto-starts server setup. Progress shows live here.", serverShifted: n => `Server 1 hit its limit — shifted to ${n}. Julie keeps working.`, serverBack: "Server 1 is back — returned to it.", serverLogin: "Log in on the backup server — your main session is safe.", serverPoolT: "Your servers (auto-shift)", serverSetupBtn: "Set up a backup server", serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?", serverSetupStart: "Backup server setup started — the sign-in step will show here when it comes.", serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.", serverActive: "active now", serverDown: "down",
    d_openrouter: "Brain with free AI models (backup).", d_groq: "Fast brain + speech-to-text.", d_gemini: "Reads images and screenshots.", d_cloudflare: "For your own server (Worker).", d_github: "For the video machine (Actions).", d_huggingface: "For AI models and voices.",
    planNow: (p, bal) => `Your plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} — a video costs ~0.1M tokens; with tokens you can make any number of videos.`,
    freePlan: "Free", f1: "Voice commands: call, WhatsApp, open apps, songs, reminders, time, weather", f2: "Chat & short questions", f3: "Voice-first mode for blind users", f4: "Use your own API keys",
    p1: "Unlimited video edits", p2: "Multi-step agent tasks, long research", p3: "Account automation (post/upload — with your OK)", priceSoon: "Price: soon", comingSoon: "Coming soon", noPayNote: "No payments yet. We'll tell you when Pro is ready.", payMethodT: "Payment method", payNone: "No payment method added yet", payNoneShort: "None", payNotConnected: "Provider not connected", payAdd: "Add payment method", paySetupNote: "Card details are never collected in Julie. A card is entered only on the provider's hosted secure page.", payNotReady: "No payment provider is connected yet — after the owner sets up the provider account/KYC, the hosted secure page will open here. Do not enter card details here.", payFeeNote: "Razorpay fee is low (2% + GST). Direct UPI is 0% but needs manual verification — a later option.", payProcessing: "Payment processing…", payDone: "Tokens are added permanently once payment succeeds.", paySuccess: "Payment successful — tokens added.", payFailed: "Payment failed. No tokens were deducted.", payCancelled: "Payment cancelled. No tokens were deducted.", payReady: "Razorpay connected", payTestMode: "Test mode — real payments will not work. Live keys are needed.", needField: "Enter the details first.", payPhoneNeeded: "This payment needs a linked phone number — verify your phone in Profile, then try again.", payKeysT: "Payment keys (secure card)", payKeysSub: "Enter Razorpay / Cashfree keys here. Keys are saved sealed and never shown. Never send keys in chat.", payKeysIdL: "Key ID", payKeysSecL: "Secret key", payKeysWhL: "Webhook secret (optional)", payKeysSave: "Save keys", payKeysSaved: "Keys saved ✓ — sealed.", payKeysBad: "Enter both Key ID and Secret key.", payKeysIncomplete: "The Secret key is incomplete — copy the full Secret from the Razorpay dialog and save again.", currentPlan: "Current plan", payPickPack: "Tap a pack above — the Razorpay secure page will open.", payKeysAdminOnly: "Log in with the admin account to save keys.", payKeysNet: "Couldn't reach the server. Try again.", planAdminKeys: "Add payment keys (Admin)", adminLockedT: "Admin access", adminChecking: "Checking admin access…", adminLockedMsg: a => `This account does not have admin access${a ? " (" + a + ")" : ""}. Log in with the admin account.`, adminCheckFail: "Admin access could not be checked. Check your connection and try again.", adminRecheck: "Check again",
    installNow: "Install app", installed: "Julie is already installed as an app on this device ✓", canInstall: "One-tap install is available in this browser.", cantPrompt: "This browser doesn't show an install prompt — follow the steps below.", notApk: "This installs from your browser as an app (PWA). It's not a Play Store APK.",
    and1: "Open this page in Chrome.", and2: "Tap \"Install app\" above, or menu (⋮) → \"Install app\" / \"Add to Home screen\".", and3: "The Julie icon appears on your home screen.",
    ios1: "Open this page in Safari.", ios2: "Tap Share (□↑) → \"Add to Home Screen\".", ios3: "Tap \"Add\", then open Julie from your home screen.",
    pc1: "In Chrome/Edge, click the install icon (⊕ / monitor) in the address bar.", pc2: "Or menu → \"Install Julie\" / \"Apps → Install this site as an app\".",
    language: "Language", voiceReplies: "Voice replies", voiceRepliesSub: "When you speak, Julie answers aloud", voiceFirst: "Voice-first mode", voiceFirstSub: "Speaks every result and keeps listening after each answer (for blind users)", blindMode: "Blind Mode", blindModeSub: "Everything by voice — big buttons, high contrast, captcha guide, voice signup", theme: "Theme", auto: "Auto", light: "Light", dark: "Dark", connected: "Connected accounts",
    inviteTitle: "Invite friends", inviteSub: "When a friend joins, both get 1M tokens (10 shorts or 1× 10-minute video). Pool tokens never expire.", copy: "Copy", redeem: "Redeem", inviteStatus: (i, e) => `${i} invites · ${fmtTok(e || 0)} tokens earned`, tokSub: (w, p, v, d) => `${fmtTok(w)} tokens left this week · permanent ${fmtTok(p)} · a video costs ~0.1M tokens · resets ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens never expire", voiceSignup: "Sign up by voice", voiceIncluded: "Voice assistant included in every plan", tokensL: "Tokens", userIdL: "Your ID", waConnect: "Connect WhatsApp", quickActionsT: "Quick actions", tokTotalL: "Total tokens", setupHeroPaused: n => `Setup paused — one tap needed for ${n}`, setupHeroWaiting: "Setup — waiting for the verification mail; Julie will open it herself", setupProgress: (a, b) => `${a} of ${b} models ready`, setupNow: "Happening now", setupModelsAdded: "Models added", setupServersAdded: "Servers added", setupKeysAdded: "Keys added", setupNext: "Next", setupDemoT: "How to setup — demo video", setupDemoSub: "With one Allow, Julie sets up models + servers. Progress shows live here.", inviterModelsNote: "Your own models aren't ready yet — I'm working with your inviter's models for now. Once your keys are set up, I'll switch to yours automatically.", capDone: "Captcha solved ✓", capNo: "OK, not solving.", capAskShot: "Send a screenshot of the captcha and I'll read the answer.", blindHello: "Blind Mode on. I'll say everything aloud.",
    netErr: "Network problem. Try again.", micDenied: "Allow microphone access in browser settings.", noRec: "Voice recording isn't supported in this browser.", loggedIn: n => `Logged in as ${n}`, orDone: "OpenRouter connected ✓", orFail: "OpenRouter didn't connect.",
    voicePick: "Voice (Julie's voice)", voiceLoading: "Loading voices… (first time ~90 MB download)", voiceMaking: "Making the voice…", lvMiniT: "Floating message box", lvMiniSub: "A small message box over the live view — talk to Julie without leaving the page", lvMiniPh: "Message Julie…", lvMiniSent: "Sent to Julie ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices failed to load — check your internet and try again. Using the phone voice for now.", voiceRetry: "Retry loading voices", voiceRetryNote: "Kokoro didn't load — only the phone's system voice can play right now, so every voice sounds the same.", voicePlayedSystem: l => `That was not Kokoro — it played with the phone's system voice (${l}). Once Kokoro loads, you'll hear the selected voice.`, voiceNoVoice: "Voice could not play — Kokoro did not load and the phone has no voice. Check your internet.", voiceSample: "I'll speak in this voice.", voiceHouseNote: "This is Julie's own voice — the sample is the approved recording, as-is.", voiceHouseDown: "Julie's voice is not reachable right now — I won't swap in a different voice without telling you.", voiceDiviFallback: "Divi voice could not play right now — continuing the explanation with the phone voice, steps stay in sync.", voiceVisualOnly: "Voice is not available right now — showing the visual steps only.", lecCapStyleT: "Choose a caption style", lecCapPosT: "Where should captions sit?", lecBgmT: "Add topic-matched background music", lecMakeVideo: "Make video", lecCapKaraoke: "Karaoke highlight", lecCapBold: "Bold pop", lecCapMinimal: "Minimal clean", lecCapMarker: "Yellow marker", lecCapType: "Typewriter", lecPosBottom: "Bottom", lecPosTop: "Top", lecPosCenter: "Center", lecCapPreview: "Captions will look like this", vChild: "Child", vTeen: "Teenage", vAdult: "Age 30–60", vElder: "Aged 60+", vFemale: "Female", vMale: "Male", gsAsk: "Shall I set everything up? Julie does it all — accounts, API keys, server — you don't have to do anything.", gsDeclined: "OK, no setup. Chat still works — you can start setup anytime from the Setup screen.", gsStopped: "OK, stopping here. You can continue from the Setup screen.", gsVerifyAsk: "The verification mail is here — Julie opens the link herself and does the rest.", sPost: "Post to YouTube", postIntro: "Post your edited video to YouTube. Add a title, description and tags — you can also schedule it.", postVideo: "Video (job id or link)", postJobPh: "Job id or video link", postTitle: "Title", postDesc: "Description", postTags: "Tags (comma-separated)", postTagsPh: "julie, ai, video", postPrivacy: "Privacy", postSchedule: "Schedule (optional)", postThumb: "Thumbnail (optional)", postBtn: "Post to YouTube", postDone: "Posted ✓", postViews: "Views", postLikes: "Likes", postComments: "Comments", postNeedVideo: "Give a video job id or link.", sHistory: "My activity", gHistory: "My activity", histIntro: "Your videos and lecture rooms, all in one place. Download any video; lecture rooms download as a video with captions.", histEmpty: "Nothing here yet. Attach a video in chat or ask for a lecture.", histWatch: "Watch / Download", histUpload: "Upload", histDone: "Ready", histFail: "Failed", histEditing: "Editing", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Open lecture", lecDownload: "Download video with captions", lecMaking: "Making lecture video…", lecFail: "Lecture video failed — try again", lecSteps: n => `${n} steps`,
    setupOneTap: "Start one-tap setup (one-time permission)", setupConsent: "With your one-time permission, Julie does everything — creating accounts, getting API keys, solving captchas, setting up the server. You don't have to do anything.", setupHowT: "How does setup work?", setupHowDivyaT: "Julie does: ", setupHowDivya: "creating accounts, getting API keys, solving captchas, and setting up the Cloudflare server — all by Julie, with your one-time permission.", setupHowYouT: "Only once, from you: ", setupHowAfterT: "After that: ", setupHowAfter: "once setup is done, Julie tells you in chat — from then on Julie works with your accounts.", setupHowNote: "Julie does everything — with your permission. Apart from an SMS code, you don't have to do anything — Julie opens the email verification link herself.", setupStepNote: "Each step below shows its state: Connected = key saved ✓ · Waiting on you = an SMS code, or the email link (Julie opens it) · Not set = not done yet · Test failed = the key didn't work, try again.", stepWaiting: "Waiting — SMS code, or the email link (Julie opens it)", stepYouDo: "Julie is doing this step — you don't have to do anything.", setupNeedEmail: "An email is needed for the new accounts — set it in Profile.", setupOpen: "Open in browser", liveBtn: "Open browser", liveTitle: "Julie's browser — live", liveWaiting: "Waiting for the browser frame…", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "Setup done ✓", setupRunning: "Setup running…", setupPaused: "Paused — waiting for your one tap.", setupFailed: "Setup failed.", setupStalled: "Setup stalled", setupStalledSub: "No progress for over 30 minutes — the setup machine seems to have stopped. Retry to start it again.", setupStepStalled: "Stalled — no progress", setupRetry: "Run setup again", setupAsk: "Shall I set everything up? Julie does it all — accounts, API keys, server — you don't have to do anything.", setupAllow: "Set it up", setupDoneMsg: "Setup run finished — check server status on the Setup screen", setupFeedLine: "Full setup status lives on the Setup screen — chat gets one line only.", setupStepDone: "Done ✓", setupStepRunning: "Running…", setupStepPaused: "Paused for your one tap", setupStepFailed: "Failed — continuing with the other steps", setupPauseEmail: "The verification link was sent to your email — don't tap it. Julie will open it and sign in herself.", gmailConsentT: "Gmail permission needed", gmailConsentLine: "Julie needs permission to read your Gmail once — allow it, and Julie will read the verification mail itself and continue the setup.", gmailAllowBtn: "Allow Gmail access", gmailWaitMail: "Waiting for the verification mail — Julie will open the link itself when it arrives.", lvMailNoToken: "Julie doesn't have your Gmail permission yet — so she can't fetch the verification link herself. Tap 'Allow Gmail access' once on the Setup screen — after that, Julie opens links herself. (The runner is waiting.)", gmailReadErr: "Couldn't read Gmail — retrying.", setupPauseSms: "Enter the SMS code sent to your phone — Julie does the rest.", setupDidIt: "I did it ✓", setupPauseSignin: "A sign-in is needed — tap 'Take control', sign in inside Julie's browser, then tap 'I did it ✓'.", setupPauseCaptcha: "An image challenge came up — use 'Take control' to do that one step, then continue.", setupParkedLine: "This one step is waiting for you — the other models keep going.", autoLogT: "What Julie set up on its own — auto log", openYT: "Open YouTube", setupYouEmail: "The verification link was sent to your email — don't tap it. Julie will open it and sign in herself.", setupYouSms: "Enter the SMS code sent to your phone once — Julie does the rest.", capSolving: "A captcha appeared — Julie is solving it with your permission.", capNeedTap: "If it's an image challenge, one tap from you and I'll solve it.", browseT: "🌐 Browser task", browseRunningT: "🌐 Browsing…", browseDoneT: "🌐 Browse done ✓", browseFailT: "🌐 Browse didn't finish", browsePausedT: "🌐 Browse paused — your one step",
  },
  hi: {
    skip: "सामग्री पर जाएँ", numLabel: "WhatsApp नंबर", codeLabel: "6 अंकों का कोड", loginSub: "अपना WhatsApp नंबर डालें। कोड WhatsApp पर आएगा।", loginSub2: "आपकी निजी AI।", loginWays: "लॉग इन करने के तरीके", tabLogin: "लॉग इन", tabSignup: "साइन अप", tabWa: "WhatsApp कोड", idLabel: "ईमेल या फ़ोन नंबर", idPh: "ईमेल या फ़ोन नंबर", pwLabel: "पासवर्ड", newPwLabel: "पासवर्ड (कम से कम 8)", nameLabel: "आपका नाम", emailLabel: "ईमेल", phoneLabel: "फ़ोन (WhatsApp) — वैकल्पिक", showPw: "पासवर्ड दिखाएँ", logIn: "लॉग इन", forgot: "पासवर्ड भूल गए?", createAcct: "अकाउंट बनाएँ", suHint: "नए अकाउंट Free प्लान पर शुरू होते हैं।",
    forgotT: "पासवर्ड रीसेट", forgotSub: "अपना ईमेल या वेरीफ़ाई किया हुआ फ़ोन डालें। ईमेल पर email code, फ़ोन पर WhatsApp code आएगा।", fgWaBtn: "WhatsApp code भेजें", sendResetCode: "रीसेट कोड भेजें", backLogin: "लॉग इन पर वापस", setPw: "नया पासवर्ड सेट करें", rsSentTo: n => `${n} पर WhatsApp में कोड भेजा।`, rsSentEmail: n => `${n} पर email में कोड भेजा।`, fgNoChannel: "इस account का WhatsApp phone link नहीं है और email code अभी नहीं भेज सकते। Google से login करके Profile में password बदलें, या Julie owner से मदद मांगें।",
    verifyPhoneT: "फ़ोन वेरीफ़ाई करें", pvSentTo: n => `${n} पर WhatsApp में 6 अंकों का कोड भेजा।`, later: "बाद में", needId: "ईमेल या फ़ोन डालें।", needPw: "पासवर्ड डालें।", need10: "10 अंकों का नंबर डालें।", triesLeft: n => ` (${n} मौके बचे)`,
    netBlockedT: "Julie के सर्वर से कनेक्ट नहीं हो रहा।", netBlocked: "आपका नेटवर्क Julie के सर्वर को ब्लॉक कर रहा हो सकता है। Julie DNS ख़ुद ठीक कर सकती है — आपको कुछ भी type नहीं करना।", offline: "इंटरनेट नहीं है। कनेक्शन देखकर फिर कोशिश करें।", retry: "फिर कोशिश करें", checking: "जाँच हो रही है…", backOnline: "फिर कनेक्ट हो गया ✓", dnsHelp: "Julie, ठीक करो", msgSending: "भेजा जा रहा है…", queueSent: "कतार वाला मैसेज भेजा गया ✓",
    serverLimitT: "Julie के सर्वर की limit खत्म हो गई।", serverLimit: "Free server की limit खत्म हो गई। सुबह 5:30 बजे reset होगी।", serverErrT: "Julie के सर्वर में समस्या है।", serverErr: "यह आपके नेटवर्क की समस्या नहीं है — server जवाब नहीं दे रहा। थोड़ी देर बाद फिर कोशिश करें।", tokLoading: "Tokens load हो रहे हैं…", tokUnavailable: "Tokens अभी नहीं दिखा सकते — server जवाब नहीं दे रहा।", tokUnavailableLimit: "Server limit खत्म — tokens सुबह 5:30 के बाद फिर दिखेंगे।",
    account: "अकाउंट", phoneOk: n => `फ़ोन: ${n} ✓ वेरीफ़ाई हो गया`, phoneNone: "कोई फ़ोन लिंक नहीं है। लिंक करने पर फ़ोन से लॉग इन + पासवर्ड रीसेट मिलेगा।", phonePend: n => `फ़ोन ${n}: अभी वेरीफ़ाई नहीं हुआ।`, sendCode: "कोड भेजें", phoneLinked: "फ़ोन लिंक हो गया ✓", delAcct: "अकाउंट डिलीट करें", delWarn: "इससे आपका अकाउंट, लॉग इन, ऐप चैट हिस्ट्री डिलीट हो जाएगी। पासवर्ड से कन्फ़र्म करें।", delConfirm: "डिलीट कन्फ़र्म करें", deleted: "अकाउंट डिलीट हो गया।", getCode: "कोड भेजें", verify: "लॉग इन", codeHint: "कोड नहीं आया? WhatsApp पर Julie को \"login\" भेजें।", changeNum: "नंबर बदलें", codeSentTo: n => `+${n} पर WhatsApp में कोड भेजा।`, waitCode: "कोड पहले ही भेजा गया है। WhatsApp देखें।",
     sProfile: "प्रोफ़ाइल", tHome: "होम", tVoice: "वॉइस", tChat: "चैट", tSetup: "सेटअप", tPlan: "प्लान", tabsLabel: "मुख्य टैब", openProfile: "प्रोफ़ाइल खोलें",
    editsLeftT: "टोकन", notVerified: "वेरीफ़ाई नहीं हुआ", quotaSub: (left, l) => `टोकन बैलेंस — एक वीडियो ~0.1M टोकन · सोमवार को रीसेट`, unlimited: "अनलिमिटेड", unlimitedSub: "ओनर/दोस्त — कोई लिमिट नहीं",
                    tooBig: "यह फ़ाइल 24 MB से बड़ी है। 24 MB से छोटी वीडियो अटैच करें।", attachVideoMsg: "Is video ko chat mein edit karo", attachChatNote: "Chat mein edit hoga", addMenuLabel: "जोड़ें", addGallery: "Gallery", addVideos: "Videos", addImages: "Images", addFiles: "Files", addPlugins: "Plugins", pluginStyles: "Video styles", pluginVoice: "Voice tools", attachFileMsg: "Is file ko dekh kar batao", dmTitle: "Instagram DM automation", dmConnectStep: "DM automation ke liye Instagram messaging permission chahiye — Instagram ek baar reconnect karo. Tab tak drafts queue me rahenge.", dmCheck: "Abhi check karo", dmRules: "Rules", dmAddRule: "Rule add karo", dmRuleName: "Rule name", dmKeyword: "Keyword (comment me)", dmTemplate: "DM template ({name} chalega)", dmAutoSend: "Is rule ke liye auto-send allow", dmSave: "Save karo", dmQueue: "Send queue", dmApprove: "Send karo", dmDiscard: "Discard", dmEmpty: "Queue empty hai", dmDraft: "Draft — connect ke baad send hoga", dmRate: "Instagram limit — thoda ruko", dmTypeKeyword: "Keyword comment", dmTypeWelcome: "Welcome", dmTypeFaq: "FAQ reply", dmOnOff: "DM automation",
    editsLine: (left, l) => "टोकन हों तो कितनी भी वीडियो बना सकते हैं — एक वीडियो ~0.1M टोकन",
    jobQueued: "एडिट कतार में है", jobRunSub2: "थोड़ा समय लगेगा। तैयार होने पर डाउनलोड यहीं मिलेगा।", jobDoneSub2: "डाउनलोड करें (3 दिन तक रहेगा)।", jobFailSub2: "यह एडिट आपके फ्री काउंट में नहीं गिना गया। लिंक/फ़ाइल देखकर फिर कोशिश करें।",
    email: "ईमेल", phone: "फ़ोन", planL: "प्लान", planFree: "फ्री", planPrem: "प्रीमियम (ओनर/दोस्त)", waLogin: "WhatsApp लॉग इन", f0: "हफ़्ते में 5 लाख टोकन (फ्री)",
    openMenu: "मेनू खोलें", closeMenu: "मेनू बंद करें", menu: "मुख्य मेनू", heyDivya: "हे Julie — बोलिए", quickActions: "शॉर्टकट", sHome: "होम", sChat: "चैट", sVoice: "वॉइस असिस्टेंट", sConnect: "अकाउंट कनेक्ट", sSetup: "सर्वर और API सेटअप", sPlan: "सब्सक्रिप्शन", sAdmin: "Admin", planAdminKeys: "Payment keys जोड़ें (Admin)", adminLockedT: "Admin access", adminChecking: "Admin access check हो रहा है…", adminLockedMsg: a => `इस account को admin access नहीं है${a ? " (" + a + ")" : ""}. Admin account से login करें.`, adminCheckFail: "Admin access check नहीं हुआ. Connection देखकर फिर try करें.", adminRecheck: "फिर check करें", sDownload: "ऐप डाउनलोड", sMemory: "मेमोरी", sSettings: "सेटिंग्स", logout: "लॉग आउट", gChat: "चैट", gVoice: "वॉइस", gConnect: "कनेक्ट", gSetup: "सर्वर सेटअप", gPlan: "प्लान", gDownload: "डाउनलोड", gSettings: "सेटिंग्स", planDesignSub: "टोकन · पहले weekly, फिर permanent", packsT: "Token packs", plansT: "Plans", buyT: "Buy", weeklyResetT: "Weekly reset Monday", connectDesignSub: "Accounts connect करने पर Julie काम करती है", settingsDesignSub: "App · account · privacy", setupDesignSub: "Models · servers · keys", voiceDesignSub: "बोलिए, Julie काम करती है", appT: "App", voiceSettingsT: "Voice settings", recentT: "Recent", modelsT: "Models", serversT: "Servers", modelsReadyT: "Models ready", tapTalkT: "Tap करके बोलिए", voiceCmdsSub: "Call · WhatsApp · open · songs · reminders", connectAfterT: "Connect होने के बाद", connectAfterDesc: "Julie upload, mail, messages सब chat से करती है। Passwords chat में कभी नहीं मांगे जाते।", readyT: "ready", liveT: "Live", backupServerT: "Backup server", setupChipT: "Setup", chatModelsT: "Chat models", videoModelsT: "Video models", doneT: "Done", screen: n => `${n} स्क्रीन`, newChat: "नई चैट", openTabs: "चैट्स खोलें",
    heySub: "टैप करके बोलें: कॉल, WhatsApp, खोलें, गाने, रिमाइंडर",
    noJob: "कोई एडिट नहीं है", noJobSub: "चैट में टॉपिक बताओ — Julie वीडियो बना देगी।", online: "ऑनलाइन", thinking: "टाइप कर रही है…", listening: "सुन रही हूँ…", releaseToSend: "छोड़ने पर भेजा जाएगा", typeMsg: "मैसेज…", bubblePh: "Julie se baat karo…", holdMic: "माइक दबाकर रखें, बोलें, फिर छोड़ें।", holdToTalk: "दबाकर रखें और बोलें, या मैसेज भेजें", attachImage: "इमेज / वीडियो भेजें", emptyTitle: "Julie", emptySub: "चैट करें, बोलें, या काम बताएँ।", s1: "YouTube खोलें", s2: "अभी समय क्या है?", s3: "तुम क्या-क्या कर सकती हो?",
    length: "लंबाई", jobRun: "एडिट हो रहा है", jobRunSub: "थोड़ा समय लगेगा। तैयार होने पर यहीं भेजूँगी।", jobDone: "एडिट तैयार ✓", jobDoneSub: "Chat में देखें।", jobFail: "एडिट फ़ेल हो गया", jobFailSub: "फिर कोशिश करें।", started: "वीडियो शुरू कर दिया! तैयार होने पर यहीं भेजूँगी।", jobReadyAgo: a => `${a} pehle ready hua`, jobStartedAgo: a => `${a} pehle shuru hua`, jobFailedAgo: a => `${a} pehle fail hua`, tapToTalk: "टैप करके बोलें", vIdle: "टैप करके बोलें", vWake: "\"Hey Julie\" के लिए सुन रही हूँ…", vListen: "सुन रही हूँ… बोलिए", vThink: "सोच रही हूँ…", vSpeak: "बोल रही हूँ…", vNoSR: "इस ब्राउज़र में वॉइस पहचान नहीं है। नीचे टाइप करके भेजें — मैं जवाब दूँगी।", vStop: "रोकें", vErrNet: "वॉइस के लिए इंटरनेट चाहिए — नेटवर्क देखकर फिर कोशिश करें।", vErrNoSpeech: "सुनाई नहीं दिया। ऑर्ब टैप करके फिर बोलें, या नीचे टाइप करें।", vErrMic: "माइक काम नहीं कर रहा। ब्राउज़र सेटिंग्स में माइक अनुमति दें।", vErrLang: "इस भाषा की वॉइस पहचान इस फ़ोन में नहीं है। नीचे टाइप करें।", vErrGeneric: "वॉइस शुरू नहीं हुई। फिर टैप करें, या नीचे टाइप करें।", vTypePh: "Julie को टाइप करें…", vSend: "भेजें", wakeSub: "सिर्फ़ जब ऐप स्क्रीन पर खुला हो, तब सुनती है",
    freeTitle: "फ्री:", freeList: "हफ़्ते में 5 शॉर्ट्स (फ्री), कॉल, WhatsApp मैसेज, ऐप्स/साइट खोलना, गाने, रिमाइंडर, समय, मौसम, छोटे सवाल।", proTitle: "प्रो:", proList: "अनलिमिटेड शॉर्ट्स, मल्टी-स्टेप एजेंट काम, लंबी रिसर्च, अकाउंट ऑटोमेशन।",
    voiceHonest: "Julie सिर्फ़ जब ऐप खुला हो और स्क्रीन पर हो, तब सुनती है (वेब ऐप बैकग्राउंड में नहीं सुनता)। कॉल/WhatsApp चुपचाप नहीं भेज सकती: डायलर या WhatsApp सब कुछ भरकर खोलती है, आप Call/Send दबाते हैं। वॉइस पहचान ब्राउज़र की सर्विस (Chrome में Google) से होती है।",
    callBtn: n => `कॉल करें ${n}`, waBtn: "WhatsApp खोलें", openBtn: n => `${n} खोलें`, playBtn: "YouTube पर सुनें", openedTab: n => `${n} naye tab mein khola`, openedApp: n => `${n} khola`, openYTApp: "YouTube ऐप खुल गया ✓", ytNoApp: "YouTube ऐप नहीं खुला — ब्राउज़र में खोला। Julie Android app install करके Accessibility on करें, फिर app में ही play करूँगी।", ytOpening: "YouTube ऐप खोल रही हूँ…", waApp: "WhatsApp ऐप खुल गया ✓", appNoApp: n => `${n} ऐप इस फ़ोन में नहीं है — ब्राउज़र में खोला।`, waNoApp: "WhatsApp ऐप नहीं खुला — ब्राउज़र में खोला।", waOpening: "WhatsApp ऐप खोल रही हूँ…", waSent: "WhatsApp message भेजा ✓", waReady: "WhatsApp खोला — message तैयार है; भेजा गया या नहीं chat में देखें", bubbleBridgeErr: "Julie app update करें — bubble bridge काम नहीं कर रहा", updBanner: v => `नया वर्शन ${v} आ गया — रिफ्रेश करें।`, updRefresh: "रिफ्रेश करें", updCheck: "ऐप अपडेट चेक करें", updLatest: "ऐप लेटेस्ट वर्शन पर है ✓", bubbleT: "Chat bubble (दूसरे apps के ऊपर)", bubbleSub: "Julie का bubble दूसरे apps के ऊपर भी दिखेगा", bubbleNeedApp: "Bubble के लिए Julie Android app (APK) चाहिए — browser में नहीं होगा", bubbleNeedPerm: "Settings में 'Display over other apps' allow करें", bubbleOn: "Bubble on हो गया ✓", bubbleOff: "Bubble off किया", phoneT: "Phone control", phoneSub: "Chat से phone apps control करें", phoneNeedApp: "Phone control के लिए Julie Android app (APK) चाहिए", phoneNeedAccess: "Settings → Accessibility में Julie on करें, फिर पूछें", phoneDone: "Phone पर किया ✓", phoneFail: "Phone पर नहीं हुआ — screen पर नहीं दिखा", phoneSetBtn: "Accessibility settings खोलें", phoneOn: "Phone control ready ✓", openBlocked: "Browser ne roka — neeche link dabao", openOff: "Auto-open band hai — neeche link dabao", calBtn: "Google Calendar में जोड़ें", subBtn: "प्लान देखें", pickContact: "कॉन्टैक्ट से चुनें", typeNumber: "नंबर टाइप करें", noNumber: n => `${n} का नंबर मेरे पास नहीं है। "${n} सेव करें 98xxxxxxxx" कहें, या कॉन्टैक्ट से चुनें।`, askNumber: n => `${n} का फ़ोन नंबर?`, saved: (n, x) => `${n} का नंबर सेव कर लिया (+${x})। यह सिर्फ़ इसी फ़ोन में रहेगा।`, remFire: t => `रिमाइंडर: ${t}`, notifTitle: "Julie रिमाइंडर",
    connectNote: "लॉग इन पेज ब्राउज़र में खुलेगा। कनेक्ट होने के बाद यहाँ वापस आएँ।", connect: "कनेक्ट", connectedP: "कनेक्टेड", soon: "जल्द आ रहा है", ytNoChannel: "कनेक्टेड, लेकिन इस अकाउंट पर YouTube चैनल नहीं मिला", connNoAccount: "कनेक्टेड, लेकिन कोई अकाउंट नहीं मिला", ytNoChannelShort: "चैनल नहीं मिला", connNoAccountShort: "अकाउंट नहीं मिला", acctTitle: "Google खाते", acctAdd: "＋ खाता जोड़ें", addAcc: "+ Add acc", acctDefault: "डिफ़ॉल्ट", acctMakeDefault: "डिफ़ॉल्ट करें", acctRemove: "हटाएं", acctRemoveQ: "यह खाता हटाएं?", acctCap: "10 खाते हो गए — नया जोड़ने के लिए पहले एक हटाएं।", acctYtNone: "YouTube चैनल नहीं है", acctExpired: "फिर से कनेक्ट करें", ytWallShort: "चैनल verify नहीं हुआ", ytWall: "कनेक्टेड, लेकिन चैनल verify नहीं हो पाया (YouTube API wall) — इसका मतलब यह नहीं कि अकाउंट पर चैनल नहीं है; बाद में फिर देखें", acctYtWall: "चैनल verify नहीं हुआ", passTitle: "Secure password card", passSub: "अपना provider-account password यहाँ save करें — यह sealed रहता है, कभी दिखता नहीं, और chat में कभी न भेजें। Sign-in के समय Julie इसे अपने आप इस्तेमाल करेगी और फिर नहीं पूछेगी।", passProvL: "Provider", passEmailL: "Email (account email, अगर हो)", passL: "Password", passPh: "Password यहाँ लिखें", passSave: "Sealed save करें", passSaved: "Saved ✓ — sealed", passNone: "अभी कोई password save नहीं है।", passChain: "Julie द्वारा बनाए जाने वाले नए accounts के लिए", passDel: "Saved password हटाएं", passMsgOk: "Saved ✓ — sealed, किसी को नहीं दिखेगा।",
    setupIntro: "सिर्फ़ दो तरीके: (1) Automate with Julie — Julie खुद सब setup करती है, आपकी एक बार की परमिशन से। (2) Manual — पहले से model key है तो नीचे Add Model में दें। बस इतना ही।",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "पहले से कोई AI model key है? यहाँ दें — Julie test करके save करेगी और उसे ही आपकी chat brain बनाएगी। Key chat में न भेजें — सिर्फ़ इस secure card में डालें।", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "जैसे: gpt-5 — या सिर्फ़ provider: cerebras, groq", modelKeyPh: "API key paste करें", modelOwn: "आपकी key आपके अपने server पर ही sealed रहती है — इसलिए उसका misuse नहीं हो सकता और वह किसी को दिखती नहीं।", kaggleTitle: "Kaggle GPU — तेज़ voice", kaggleSub: "Voice जल्दी तैयार होने के लिए free GPU. Julie Automate से आपका Kaggle account खुद बना सकती है (सिर्फ़ OTP/captcha steps आपसे पूछेगी) — या kaggle.com पर खुद account बनाकर phone verify करें, फिर Settings → API → Create New Token से kaggle.json का username + key यहाँ paste करें।", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "kaggle.json वाली key paste करें", kaggleNone: "Kaggle अभी connect नहीं हुआ।", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "आपका Kaggle account, आपकी key — sealed save होती है, किसी को दिखती नहीं। Kaggle की limit ख़त्म हो तो Julie अपने आप GitHub runners पर switch कर जाती है।", modelNone: "अभी आपकी अपनी कोई model save नहीं है।", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `आपकी keys (${n})`, keysNone: "अभी कोई key add नहीं हुई।", modelHealthT: n => `Chat models: ${n}`, modelHealthNone: "अभी कोई model load नहीं हुआ — नीचे Add Model में एक key एक बार paste करें, login की ज़रूरत नहीं।", modelHealthInvalid: name => `${name} key काम नहीं कर रही — Add Model में fresh ${name} key एक बार paste करें।`, memSub: "Julie आपके बारे में जो याद रखती है वह यहाँ देखें — ग़लत हो तो edit करें, न चाहिए तो forget करें।", memNotes: "जो आपने याद रखने को कहा", memSummaries: "पिछली बातचीत के सारांश", memEmpty: "अभी कुछ याद नहीं है। Chat में 'remember…' कहें तो यहाँ दिखेगा।", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Save हो गया ✓", memForgot: "भुला दिया ✓", memFacts: "आपकी जानकारी", keyWorking: "Working ✓", keyNotWorking: "काम नहीं कर रही", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Test हो रहा है…", tcTitle: "Take Control — sign-in screen", tcHint: "यह screen Julie के browser की है। Screen पर tap करके और नीचे box में type करके sign in करें — फिर ऊपर 'मैंने कर दिया ✓' दबाएँ।", tcTypeBtn: "Type करें", tcPh: "यहाँ type करें…",
    googleRow: "Continue with Google", googleSub: "आपका ईमेल सेटअप के लिए इस्तेमाल होगा", continueGoogle: "जारी रखें", orLoginPw: "या",
    consent: "मैं Julie को अपनी keys एन्क्रिप्ट करके सेव करने और सिर्फ़ मेरी रिक्वेस्ट के लिए इस्तेमाल करने की परमिशन देता/देती हूँ।",
    guideBtn: "🔊 वॉइस से मैनुअल सेटअप", needConsent: "Julie को ख़ुद करने दें? वह हर step ख़ुद करेगी — code पूछा जाए तभी आप type करेंगे।", allow: "अलाउ करें", cancel: "कैंसिल", save: "सेव करें", next: "अगला स्टेप", done: "हो गया", delData: "मेरा डेटा डिलीट करें", delDataConfirm: "आपका अकाउंट, चैट, टोकन — सब डिलीट हो जाएगा। यह वापस नहीं होगा। कन्फ़र्म करें?", delDataDone: "आपका डेटा डिलीट कर दिया गया।", templateLabel: "स्टाइल टेम्पलेट",
    stepNot: "अभी सेट नहीं है", stepOk: w => `कनेक्टेड${w ? " · " + w : ""}`, stepFail: "टेस्ट फ़ेल", oneTap: "वन-टैप कनेक्ट", openCreate: "खोलें और key बनाएँ", pasteKey: "Key यहाँ पेस्ट करें", paste: "पेस्ट करें", testSave: "टेस्ट और सेव करें", test: "टेस्ट", remove: "हटाएँ", oauthSoon: "OAuth लॉग इन जल्द आ रहा है; अभी टोकन पेस्ट करें।",
    foundKey: (n, l) => `${n} key मिली (…${l})। सेव करें?`, keySaved: n => `${n} key सेव हो गई, टेस्ट पास।`, keyBad: n => `यह ${n} key जैसी नहीं लगती।`,
    guideStep: (n, d) => `${n} मैनुअल step। ${d} अगर आपके पास key है तो यहाँ paste करें — या वन-टैप सेटअप से Julie सब कर देगी।`, guideReturn: "Key कॉपी कर ली? क्लिपबोर्ड देख रही हूँ।", guidePaste: "Key बॉक्स में पेस्ट करें और Test & save दबाएँ।", guideDone: "सारे स्टेप हो गए। बहुत बढ़िया!", guideNextQ: n => `अगला: ${n}। जारी रखूँ?`,
    serverTitle: "आपका अपना सर्वर: ", serverText: "Cloudflare server भी Julie ही setup करती है — आपकी एक बार की परमिशन से। आपको कुछ नहीं करना है।", serverShifted: n => `Server 1 hit its limit — shifted to ${n}. Julie keeps working.`, serverBack: "Server 1 is back — returned to it.", serverLogin: "Log in on the backup server — your main session is safe.", serverPoolT: "Your servers (auto-shift)", serverSetupBtn: "Set up a backup server", serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?", serverSetupStart: "Backup server setup started — the sign-in step will show here when it comes.", serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.", serverActive: "active now", serverDown: "down",
    d_openrouter: "फ्री AI मॉडल के साथ ब्रेन (बैकअप)।", d_groq: "फ़ास्ट ब्रेन + वॉइस-टू-टेक्स्ट।", d_gemini: "इमेज/स्क्रीनशॉट पढ़ने के लिए।", d_cloudflare: "आपके अपने सर्वर (Worker) के लिए।", d_github: "वीडियो मशीन (Actions) के लिए।", d_huggingface: "AI मॉडल/वॉइस के लिए।",
    planNow: (p, bal) => `आपका प्लान: ${p === "premium" ? "प्रीमियम (ओनर/दोस्त एक्सेस)" : "फ्री"}। टोकन: ${fmtTok(bal || 0)} — एक वीडियो ~0.1M टोकन; टोकन हों तो कितनी भी वीडियो बना सकते हैं।`,
    freePlan: "फ्री", f1: "वॉइस कमांड: कॉल, WhatsApp, ऐप खोलना, गाने, रिमाइंडर, समय, मौसम", f2: "चैट और छोटे सवाल", f3: "ब्लाइंड यूज़र्स के लिए वॉइस-फ़र्स्ट मोड", f4: "अपनी API keys इस्तेमाल कर सकते हैं", p1: "अनलिमिटेड वीडियो एडिट", p2: "मल्टी-स्टेप एजेंट काम, लंबी रिसर्च", p3: "अकाउंट ऑटोमेशन (पोस्ट/अपलोड — आपकी OK के साथ)", priceSoon: "कीमत: जल्द आ रही है", comingSoon: "जल्द आ रहा है", noPayNote: "अभी पेमेंट नहीं है। Pro तैयार होने पर बताएँगे।", payMethodT: "पेमेंट मेथड", payNone: "अभी कोई पेमेंट मेथड नहीं जोड़ा गया", payNoneShort: "नहीं है", payNotConnected: "Provider connected नहीं है", payAdd: "पेमेंट मेथड जोड़ें", paySetupNote: "Card details Julie में कभी collect नहीं होते। Card सिर्फ provider के hosted secure page पर डालना होगा।", payNotReady: "Payment provider अभी connected नहीं है — owner के provider account/KYC setup के बाद hosted secure page खुलेगा। Card details यहाँ न डालें।", payFeeNote: "Razorpay fee कम है (2% + GST)। Direct UPI 0% है पर manual verification चाहिए — बाद का option।", payProcessing: "Payment process हो रहा है…", payDone: "Payment सफल होने पर tokens permanently जुड़ जाते हैं।", paySuccess: "Payment सफल — tokens जुड़ गए।", payFailed: "Payment fail हुआ। Tokens नहीं कटे।", payCancelled: "Payment cancel हुआ। Tokens नहीं कटे।", payReady: "Razorpay connected है", payTestMode: "टेस्ट मोड में है — असली पेमेंट काम नहीं करेगा। लाइव keys चाहिए।", needField: "पहले details डालें।", payPhoneNeeded: "इस payment के लिए linked phone number चाहिए — Profile में phone verify करके फिर try करें।", payKeysT: "Payment keys (secure card)", payKeysSub: "Razorpay / Cashfree keys यहाँ डालें। Keys sealed save होती हैं और कभी दिखती नहीं। Chat में keys कभी न भेजें।", payKeysIdL: "Key ID", payKeysSecL: "Secret key", payKeysWhL: "Webhook secret (optional)", payKeysSave: "Keys save करें", payKeysSaved: "Keys save हो गईं ✓ — sealed हैं।", payKeysBad: "Key ID और Secret key दोनों डालें।", payKeysIncomplete: "Secret key अधूरी है — Razorpay dialog से पूरी Secret copy करके फिर save करें।", currentPlan: "मौजूदा plan", payPickPack: "ऊपर वाला pack दबाएँ — Razorpay secure page खुलेगा।", payKeysAdminOnly: "Keys save करने के लिए admin account से login करें।", payKeysNet: "Server तक पहुँच नहीं हुआ। फिर try करें।",
    installNow: "ऐप इंस्टॉल करें", installed: "Julie इस डिवाइस में ऐप की तरह इंस्टॉल हो चुकी है ✓", canInstall: "इस ब्राउज़र में वन-टैप इंस्टॉल है।", cantPrompt: "यह ब्राउज़र ऑटो इंस्टॉल नहीं दिखाता — नीचे दिए स्टेप फॉलो करें।", notApk: "यह ब्राउज़र से ऐप की तरह इंस्टॉल होती है (PWA)। Play Store APK नहीं है।",
    and1: "Chrome में यह पेज खोलें।", and2: "ऊपर \"ऐप इंस्टॉल करें\" दबाएँ, या मेनू (⋮) → \"Install app\" / \"Add to Home screen\"।", and3: "होम स्क्रीन पर Julie आइकन आ जाएगा।",
    ios1: "Safari में यह पेज खोलें।", ios2: "Share (□↑) दबाएँ → \"Add to Home Screen\"।", ios3: "\"Add\" दबाएँ। होम स्क्रीन से खोलें।",
    pc1: "Chrome/Edge एड्रेस बार में इंस्टॉल आइकन (⊕ / मॉनिटर) दबाएँ।", pc2: "या मेनू → \"Install Julie\" / \"Apps → Install this site as an app\"।",
    language: "भाषा", voiceReplies: "वॉइस जवाब", voiceRepliesSub: "माइक में पूछने पर Julie ज़ोर से जवाब देती है", voiceFirst: "वॉइस-फ़र्स्ट मोड", voiceFirstSub: "हर रिज़ल्ट ज़ोर से बोलती है, जवाब के बाद फिर सुनती है (ब्लाइंड यूज़र्स के लिए)", blindMode: "ब्लाइंड मोड", blindModeSub: "सब कुछ वॉइस से — बड़े बटन, हाई कॉन्ट्रास्ट, कैप्चा गाइड, वॉइस साइनअप", theme: "थीम", auto: "ऑटो", light: "लाइट", dark: "डार्क", connected: "कनेक्टेड अकाउंट",
    inviteTitle: "दोस्तों को इन्वाइट करें", inviteSub: "एक दोस्त के जॉइन करने पर दोनों को 1M टोकन मिलते हैं (10 शॉर्ट्स या 1× 10 मिनट का वीडियो)। पूल टोकन कभी एक्सपायर नहीं होते।", copy: "कॉपी करें", redeem: "रिडीम करें", inviteStatus: (i, e) => `${i} इन्वाइट · ${fmtTok(e || 0)} टोकन मिले`, tokSub: (w, p, v, d) => `इस हफ़्ते ${fmtTok(w)} टोकन बचे · permanent ${fmtTok(p)} · एक वीडियो ~0.1M टोकन · रीसेट ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens कभी expire नहीं होते", voiceSignup: "वॉइस से साइन अप करें", voiceIncluded: "वॉइस असिस्टेंट हर प्लान में शामिल है", tokensL: "टोकन", userIdL: "आपकी ID", waConnect: "WhatsApp कनेक्ट करें", quickActionsT: "Quick actions", tokTotalL: "कुल टोकन", setupHeroPaused: n => `सेटअप रुका है — ${n} के लिए आपका एक टैप चाहिए`, setupHeroWaiting: "सेटअप — वेरिफ़िकेशन मेल का इंतज़ार है; Julie ख़ुद खोलेगी", setupProgress: (a, b) => `${b} में से ${a} मॉडल तैयार`, setupNow: "अभी हो रहा है", setupModelsAdded: "मॉडल जुड़े", setupServersAdded: "सर्वर जुड़े", setupKeysAdded: "Keys जुड़ीं", setupNext: "अगला", setupDemoT: "How to setup — demo video", setupDemoSub: "एक Allow से Julie models + servers setup करती है। Progress यहीं live दिखता है।", inviterModelsNote: "आपके अपने मॉडल अभी तैयार नहीं हैं — फ़िलहाल आपके inviter के मॉडल से काम चल रहा है। आपकी keys तैयार होते ही अपने मॉडल पर shift हो जाएगा।", capDone: "कैप्चा सॉल्व हो गया ✓", capNo: "ठीक है, सॉल्व नहीं किया।", capAskShot: "कैप्चा का स्क्रीनशॉट भेजें, मैं पढ़कर जवाब बताऊँगी।", blindHello: "ब्लाइंड मोड ऑन। सब कुछ वॉइस से बताऊँगी।",
    netErr: "नेटवर्क प्रॉब्लम। फिर कोशिश करें।", micDenied: "माइक परमिशन दें (ब्राउज़र सेटिंग्स में)।", noRec: "इस ब्राउज़र में वॉइस रिकॉर्ड नहीं होती।", loggedIn: n => `${n} से लॉग इन`, orDone: "OpenRouter कनेक्ट हो गया ✓", orFail: "OpenRouter कनेक्ट नहीं हुआ।",
    voicePick: "वॉइस (Julie की आवाज़)", voiceLoading: "Voices load ho rahi hain… (pehli baar ~90 MB download)", voiceMaking: "आवाज़ बन रही है…", lvMiniT: "Floating message box", lvMiniSub: "Live view पर छोटा message box — page छोड़े बिना Julie से बात करें", lvMiniPh: "Julie को message…", lvMiniSent: "Julie को भेजा ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices load nahi hui — internet check karke phir try karo. Abhi phone voice se bol rahi hoon.", voiceRetry: "आवाज़ें फिर से लोड करें", voiceRetryNote: "Kokoro लोड नहीं हुआ — अभी सिर्फ़ फ़ोन की सिस्टम वॉइस बजेगी, इसलिए सभी आवाज़ें एक जैसी सुनाई देती हैं।", voicePlayedSystem: l => `Ye Kokoro nahi tha — phone ki system voice (${l}) se baja. Kokoro load hone par selected voice sunai degi.`, voiceNoVoice: "Voice play nahi hui — Kokoro load nahi hua, phone me voice bhi nahi hai. Internet check karo.", voiceSample: "मैं इसी आवाज़ में बोलूँगी।", voiceHouseNote: "यह Julie की अपनी आवाज़ है — sample approved recording ही है, जैसी है वैसी।", voiceHouseDown: "Julie की आवाज़ अभी उपलब्ध नहीं है — बिना बताए दूसरी आवाज़ नहीं लगाऊँगी।", voiceDiviFallback: "Divi voice abhi nahi aayi — phone voice se explanation jaari hai, steps sync me rahenge.", voiceVisualOnly: "Voice abhi nahi hai — sirf visual steps dikha rahi hoon.", lecCapStyleT: "Caption style chunein", lecCapPosT: "Captions kahan hon?", lecBgmT: "Topic ke hisaab se background music jodein", lecMakeVideo: "Video banayein", lecCapKaraoke: "Karaoke highlight", lecCapBold: "Bold pop", lecCapMinimal: "Minimal clean", lecCapMarker: "Yellow marker", lecCapType: "Typewriter", lecPosBottom: "Neeche", lecPosTop: "Upar", lecPosCenter: "Beech me", lecCapPreview: "Captions aise dikhenge", vChild: "बच्चे", vTeen: "टीनएज", vAdult: "30–60", vElder: "60+ बुज़ुर्ग", vFemale: "महिला", vMale: "पुरुष", gsAsk: "क्या मैं सब कुछ setup करूँ? Julie सब करती है — accounts, API keys, server — आपको कुछ नहीं करना है।", gsDeclined: "ठीक है, सेटअप नहीं किया। चैट चलती रहेगी — Setup स्क्रीन से कभी भी शुरू कर सकते हैं।", gsStopped: "ठीक है, यहीं रुक रही हूँ। Setup स्क्रीन से जारी रख सकते हैं।", gsVerifyAsk: "वेरिफ़िकेशन मेल आ गया है — link Julie खुद खोलेगी, बाकी सब Julie कर देगी।", sPost: "YouTube पोस्ट", postIntro: "एडिट किया वीडियो YouTube पर पोस्ट करें। टाइटल, डिस्क्रिप्शन और टैग दें — शेड्यूल भी कर सकते हैं।", postVideo: "वीडियो (job id या लिंक)", postJobPh: "Job id या वीडियो लिंक", postTitle: "टाइटल", postDesc: "डिस्क्रिप्शन", postTags: "टैग (कॉमा से अलग करें)", postTagsPh: "julie, ai, video", postPrivacy: "प्राइवेसी", postSchedule: "शेड्यूल (वैकल्पिक)", postThumb: "थंबनेल (वैकल्पिक)", postBtn: "YouTube पर पोस्ट करें", postDone: "पोस्ट हो गया ✓", postViews: "व्यूज़", postLikes: "लाइक्स", postComments: "कमेंट्स", postNeedVideo: "वीडियो job id या लिंक दें।", sHistory: "Meri activity", gHistory: "Meri activity", histIntro: "Aapke videos aur lecture rooms, sab ek jagah. Koi bhi video download karo; lecture room captions ke saath video ban kar download hoga.", histEmpty: "Abhi kuch nahi hai. Chat me video attach karo ya lecture maango.", histWatch: "Dekho / Download", histUpload: "Upload karo", histDone: "Ready", histFail: "Fail ho gaya", histEditing: "Edit ho raha hai", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Lecture kholo", lecDownload: "Captions ke saath video download", lecMaking: "Lecture video ban raha hai…", lecFail: "Lecture video fail ho gaya — phir try karo", lecSteps: n => `${n} steps`,
    setupOneTap: "वन-टैप सेटअप शुरू करें (एक बार की परमिशन)", setupConsent: "एक बार की परमिशन से Julie सब कुछ करती है — accounts बनाना, API keys लेना, captchas solve करना, server setup — सब Julie करती है। आपको कुछ नहीं करना है।", setupHowT: "सेटअप कैसे काम करता है?", setupHowDivyaT: "Julie करती है: ", setupHowDivya: "accounts बनाना, API keys लेना, captchas solve करना, और Cloudflare server setup करना — सब Julie करती है, आपकी एक बार की परमिशन से।", setupHowYouT: "आपसे सिर्फ़ एक बार: ", setupHowAfterT: "उसके बाद: ", setupHowAfter: "सेटअप होने पर Julie chat में बता देगी — उसके बाद Julie आपके accounts से काम करेगी।", setupHowNote: "Julie सब कुछ करती है — आपकी परमिशन से। SMS code के अलावा, आपको कुछ नहीं करना है — verification link Julie खुद खोलती है।", setupStepNote: "नीचे हर step की state दिखती है: Connected = key save हो गई ✓ · Waiting on you = सिर्फ़ SMS code, या email link (Julie खुद खोलेगी) चाहिए · Not set = अभी नहीं हुआ · Test failed = key काम नहीं कर रही, फिर कोशिश करें।", stepWaiting: "इंतज़ार है — SMS code, या email link (Julie खोलेगी)", stepYouDo: "यह step Julie कर रही है — आपको कुछ नहीं करना है।", setupNeedEmail: "नए अकाउंट के लिए ईमेल चाहिए — प्रोफ़ाइल में ईमेल सेट करो।", setupOpen: "ब्राउज़र में खोलो", liveBtn: "Browser खोलें", liveTitle: "Julie का browser — live", liveWaiting: "Browser frame का इंतज़ार हो रहा है…", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "सेटअप हो गया ✓", setupRunning: "सेटअप चल रहा है…", setupPaused: "रुका हुआ है — आपके एक tap का इंतज़ार है।", setupFailed: "सेटअप फ़ेल हो गया।", setupStalled: "सेटअप रुक गया है", setupStalledSub: "30 मिनट से कोई progress नहीं है — सेटअप मशीन रुक गई लगती है। Retry करके फिर शुरू करें।", setupStepStalled: "रुक गया है — कोई progress नहीं", setupRetry: "सेटअप फिर से चलाएँ", setupAsk: "क्या मैं सब कुछ setup करूँ? Julie सब करती है — accounts, API keys, server — आपको कुछ नहीं करना है।", setupAllow: "सेटअप करो", setupDoneMsg: "सेटअप हो गया ✓ — चैट अब तैयार है", setupFeedLine: "पूरा सेटअप स्टेटस Setup स्क्रीन पर है — चैट में सिर्फ़ एक लाइन।", setupStepDone: "हो गया ✓", setupStepRunning: "चल रहा है…", setupStepPaused: "आपके एक tap के लिए रुका है", setupStepFailed: "फ़ेल हो गया — बाकी steps से जारी है", setupPauseEmail: "Verification link आपके email पर भेजा गया है — उसे tap न करें। Julie खुद link खोलकर sign in करेगी।", gmailConsentT: "Gmail permission chahiye", gmailConsentLine: "Julie ko ek baar Gmail padhne ki permission chahiye — allow karein, Julie khud verification mail padhkar setup jaari rakhegi.", gmailAllowBtn: "Gmail access allow karo", gmailWaitMail: "Verification mail ka intezaar hai — mail aate hi Julie khud link kholegi.", lvMailNoToken: "Julie ke paas abhi aapki Gmail permission nahi hai — isliye woh verification link khud nahi le pa rahi hai. Setup screen par 'Gmail access allow karo' ek baar tap karein — uske baad Julie khud link kholegi. (Runner intezaar kar raha hai.)", gmailReadErr: "Gmail padh nahi paya — phir try kar raha hoon.", setupPauseSms: "फ़ोन पर आए SMS code को डालें — बाकी सब Julie कर देगी।", setupDidIt: "मैंने कर दिया ✓", setupPauseSignin: "साइन-इन चाहिए — 'Take control' से Julie के ब्राउज़र में साइन-इन करें, फिर 'मैंने कर दिया ✓' दबाएँ।", setupPauseCaptcha: "इमेज चैलेंज आया है — 'Take control' से वह एक स्टेप करें, फिर जारी रखें।", setupParkedLine: "Ye ek step aapke liye wait kar raha hai — baaki models continue karenge.", autoLogT: "Julie ने खुद क्या setup किया — auto log", openYT: "YouTube खोलें", setupYouEmail: "Verification link आपके email पर भेजा गया है — उसे tap न करें। Julie खुद link खोलकर sign in करेगी।", setupYouSms: "फ़ोन पर आए SMS code को एक बार डालें — बाकी सब Julie कर देगी।", capSolving: "Captcha आ गया है — Julie आपकी परमिशन से खुद solve कर रही है।", capNeedTap: "अगर image challenge है तो एक tap करें, मैं solve कर दूँगी।", browseT: "🌐 ब्राउज़र काम", browseRunningT: "🌐 ब्राउज़ चल रहा है…", browseDoneT: "🌐 ब्राउज़ हो गया ✓", browseFailT: "🌐 ब्राउज़ पूरा नहीं हुआ", browsePausedT: "🌐 ब्राउज़ रुका है — आपका एक step चाहिए",
  },
  "hi-Latn": {
    skip: "Content par jao", numLabel: "WhatsApp number", codeLabel: "6 digit ka code", loginSub: "Apna WhatsApp number dalo. Code WhatsApp par aayega.", loginSub2: "Aapki personal AI.", loginWays: "Log in karne ke tareeke", tabLogin: "Log in", tabSignup: "Sign up", tabWa: "WhatsApp", idLabel: "Email ya phone number", idPh: "Email ya phone number", pwLabel: "Password", newPwLabel: "Password (kam se kam 8)", nameLabel: "Aapka naam", emailLabel: "Email", phoneLabel: "Phone (WhatsApp) — optional", showPw: "Password dikhao", logIn: "Log in", forgot: "Password bhool gaye?", createAcct: "Account banao", suHint: "Naye accounts Free plan par shuru hote hain.",
    forgotT: "Password reset", forgotSub: "Apna email ya verified phone dalo. Email par email code, phone par WhatsApp code aayega.", fgWaBtn: "WhatsApp code bhejo", sendResetCode: "Reset code bhejo", backLogin: "Log in par wapas", setPw: "Naya password set karo", rsSentTo: n => `${n} par WhatsApp me code bheja.`, rsSentEmail: n => `${n} par email me code bheja.`, fgNoChannel: "Is account ka WhatsApp phone link nahi hai aur email code abhi nahi bhej sakte. Google se login karke Profile me password badlo, ya Julie owner se madad mango.",
    verifyPhoneT: "Phone verify karo", pvSentTo: n => `${n} par WhatsApp me 6 digit ka code bheja.`, later: "Baad me", needId: "Email ya phone dalo.", needPw: "Password dalo.", need10: "10 digit ka number dalo.", triesLeft: n => ` (${n} mauke bache)`,
    netBlockedT: "Julie ke server se connect nahi ho raha.", netBlocked: "Aapka network Julie ke server ko block kar raha ho sakta hai. Julie DNS khud fix kar sakti hai — aapko kuch bhi type nahi karna.", offline: "Internet nahi hai. Connection dekh kar phir try karo.", retry: "Phir try karo", checking: "Check kar rahe hain…", backOnline: "Phir connect ho gaya ✓", dnsHelp: "Julie, fix karo", msgSending: "Bheja ja raha hai…", queueSent: "Queue wala message send ho gaya ✓",
    serverLimitT: "Julie ke server ki limit khatm ho gayi.", serverLimit: "Free server ki limit khatm ho gayi. Subah 5:30 baje reset hogi.", serverErrT: "Julie ke server me problem hai.", serverErr: "Ye aapke network ki problem nahi hai — server jawab nahi de raha. Thodi der baad phir try karo.", tokLoading: "Tokens load ho rahe hain…", tokUnavailable: "Tokens abhi nahi dikha sakte — server jawab nahi de raha.", tokUnavailableLimit: "Server limit khatm — tokens subah 5:30 ke baad phir dikhenge.",
    account: "Account", phoneOk: n => `Phone: ${n} ✓ verify ho gaya`, phoneNone: "Koi phone link nahi hai. Link karne par phone se log in + password reset milega.", phonePend: n => `Phone ${n}: abhi verify nahi hua.`, sendCode: "Code bhejo", phoneLinked: "Phone link ho gaya ✓", delAcct: "Account delete karo", delWarn: "Isse aapka account, log in, app chat history delete ho jayegi. Password se confirm karo.", delConfirm: "Delete confirm karo", deleted: "Account delete ho gaya.", getCode: "Code bhejo", verify: "Log in", codeHint: "Code nahi aaya? WhatsApp par Julie ko \"login\" bhejo.", changeNum: "Number badlo", codeSentTo: n => `+${n} par WhatsApp me code bheja.`, waitCode: "Code pehle hi bheja gaya hai. WhatsApp dekho.",
     sProfile: "Profile", tHome: "Home", tVoice: "Voice", tChat: "Chat", tSetup: "Setup", tPlan: "Plan", tabsLabel: "Main tabs", openProfile: "Profile kholo",
    editsLeftT: "Tokens", notVerified: "verify nahi hua", quotaSub: (left, l) => `Token balance — ek video ~0.1M tokens · Monday ko reset`, unlimited: "Unlimited", unlimitedSub: "Owner/friend — koi limit nahi",
                    tooBig: "Ye file 24 MB se badi hai. 24 MB se chhoti video attach karo.", attachVideoMsg: "Is video ko chat me edit karo", attachChatNote: "Chat me edit hoga", addMenuLabel: "Add karo", addGallery: "Gallery", addVideos: "Videos", addImages: "Images", addFiles: "Files", addPlugins: "Plugins", pluginStyles: "Video styles", pluginVoice: "Voice tools", attachFileMsg: "Is file ko dekh kar batao", dmTitle: "Instagram DM automation", dmConnectStep: "DM automation ke liye Instagram messaging permission chahiye — Instagram ek baar reconnect karo. Tab tak drafts queue me rahenge.", dmCheck: "Abhi check karo", dmRules: "Rules", dmAddRule: "Rule add karo", dmRuleName: "Rule name", dmKeyword: "Keyword (comment me)", dmTemplate: "DM template ({name} chalega)", dmAutoSend: "Is rule ke liye auto-send allow", dmSave: "Save karo", dmQueue: "Send queue", dmApprove: "Send karo", dmDiscard: "Discard", dmEmpty: "Queue empty hai", dmDraft: "Draft — connect ke baad send hoga", dmRate: "Instagram limit — thoda ruko", dmTypeKeyword: "Keyword comment", dmTypeWelcome: "Welcome", dmTypeFaq: "FAQ reply", dmOnOff: "DM automation",
    editsLine: (left, l) => "Tokens hon to kitni bhi videos bana sakte hain — ek video ~0.1M tokens",
    jobQueued: "Edit queue me hai", jobRunSub2: "Thoda time lagega. Ready hone par download yahin milega.", jobDoneSub2: "Download karo (3 din tak rahega).", jobFailSub2: "Ye edit aapke free count me nahi gina gaya. Link/file dekh kar phir try karo.",
    email: "Email", phone: "Phone", planL: "Plan", planFree: "Free", planPrem: "Premium (owner/friend)", waLogin: "WhatsApp log in", f0: "Hafte me 0.5M tokens (free)",
    openMenu: "Menu kholo", closeMenu: "Menu band karo", menu: "Main menu", heyDivya: "Hey Julie — bolo", quickActions: "Shortcuts", sHome: "Home", sChat: "Chat", sVoice: "Voice assistant", sConnect: "Accounts connect", sSetup: "Server & API setup", sPlan: "Subscription", sAdmin: "Admin", planAdminKeys: "Payment keys add karo (Admin)", adminLockedT: "Admin access", adminChecking: "Admin access check ho raha hai…", adminLockedMsg: a => `Is account ko admin access nahi hai${a ? " (" + a + ")" : ""}. Admin account se login karo.`, adminCheckFail: "Admin access check nahi hua. Connection dekhkar phir try karo.", adminRecheck: "Phir check karo", sDownload: "App download", sMemory: "Memory", sSettings: "Settings", logout: "Log out", gChat: "Chat", gVoice: "Voice", gConnect: "Connect", gSetup: "Server setup", gPlan: "Plan", gDownload: "Download", gSettings: "Settings", planDesignSub: "Tokens · weekly first, phir permanent", packsT: "Token packs", plansT: "Plans", buyT: "Buy", weeklyResetT: "Weekly reset Monday", connectDesignSub: "Accounts connect karne par Julie kaam karti hai", settingsDesignSub: "App · account · privacy", setupDesignSub: "Models · servers · keys", voiceDesignSub: "Bolo, Julie kaam karti hai", appT: "App", voiceSettingsT: "Voice settings", recentT: "Recent", modelsT: "Models", serversT: "Servers", modelsReadyT: "Models ready", tapTalkT: "Tap karke bolo", voiceCmdsSub: "Call · WhatsApp · open · songs · reminders", connectAfterT: "Connect hone ke baad", connectAfterDesc: "Julie upload, mail, messages sab chat se karti hai. Passwords chat me kabhi nahi mange jate.", readyT: "ready", liveT: "Live", backupServerT: "Backup server", setupChipT: "Setup", chatModelsT: "Chat models", videoModelsT: "Video models", doneT: "Done", screen: n => `${n} screen`, newChat: "Nayi chat", openTabs: "Chats kholo",
    heySub: "Tap karke bolo: call, WhatsApp, open, gaane, reminders",
    noJob: "Koi edit nahi hai", noJobSub: "Chat me topic batao — Julie video bana degi.", online: "Online", thinking: "Typing…", listening: "Sun rahi hoon…", releaseToSend: "Chhodne par bheja jayega", typeMsg: "Message…", bubblePh: "Julie se baat karo…", holdMic: "Mic dabakar rakho, bolo, phir chhodo.", holdToTalk: "Dabakar rakho aur bolo, ya message bhejo", attachImage: "Image / video bhejo", emptyTitle: "Julie", emptySub: "Chat karo, bolo, ya kaam batao.", s1: "YouTube kholo", s2: "Abhi time kya hai?", s3: "Tum kya-kya kar sakti ho?",
    length: "Length", jobRun: "Edit ho raha hai", jobRunSub: "Thoda time lagega. Ready hone par yahin bhejungi.", jobDone: "Edit ready ✓", jobDoneSub: "Chat me dekho.", jobFail: "Edit fail ho gaya", jobFailSub: "Phir try karo.", started: "Video shuru kar diya! Ready hone par yahin bhejungi.", jobReadyAgo: a => `${a} pehle ready hua`, jobStartedAgo: a => `${a} pehle shuru hua`, jobFailedAgo: a => `${a} pehle fail hua`, tapToTalk: "Tap karke bolo", vIdle: "Tap karke bolo", vWake: "\"Hey Julie\" ke liye sun rahi hoon…", vListen: "Sun rahi hoon… bolo", vThink: "Soch rahi hoon…", vSpeak: "Bol rahi hoon…", vNoSR: "Is browser me voice recognition nahi hai. Neeche type karke bhejo — main jawab dungi.", vStop: "Roko", vErrNet: "Voice ke liye internet chahiye — network check karke phir try karo.", vErrNoSpeech: "Sunai nahi diya. Orb tap karke phir bolo, ya neeche type karo.", vErrMic: "Mic kaam nahi kar raha. Browser settings me mic permission do.", vErrLang: "Is language ki voice recognition is phone me nahi hai. Neeche type karo.", vErrGeneric: "Voice start nahi hui. Phir tap karo, ya neeche type karo.", vTypePh: "Julie ko type karo…", vSend: "Bhejo", wakeSub: "Sirf jab app screen par khula ho, tab sunti hai",
    freeTitle: "Free:", freeList: "Hafte me 0.5M free tokens, calls, WhatsApp message, apps/sites open, gaane, reminders, time, weather, chhote sawaal.", proTitle: "Pro:", proList: "unlimited shorts, multi-step agent kaam, long research, account automation.",
    voiceHonest: "Julie sirf jab app khula ho aur screen par ho, tab sunti hai (web app background me nahi sunta). Call/WhatsApp chupchaap nahi bhej sakti: dialer ya WhatsApp sab kuch bharkar kholti hai, aap Call/Send dabate hain. Voice pehchan browser ki service (Chrome me Google) se hoti hai.",
    callBtn: n => `Call karo ${n}`, waBtn: "WhatsApp kholo", openBtn: n => `${n} kholo`, playBtn: "YouTube par suno", openedTab: n => `${n} naye tab mein khola`, openedApp: n => `${n} khola`, openYTApp: "YouTube app khul gaya ✓", ytNoApp: "YouTube app nahi khula — browser mein khola. Julie Android app install karke Accessibility on karo, phir app mein hi play karungi.", ytOpening: "YouTube app khol rahi hoon…", waApp: "WhatsApp app khul gaya ✓", appNoApp: n => `${n} app is phone mein nahi hai — browser mein khola.`, waNoApp: "WhatsApp app nahi khula — browser mein khola.", waOpening: "WhatsApp app khol rahi hoon…", waSent: "WhatsApp message bheja ✓", waReady: "WhatsApp khola — message ready hai; bheja gaya ya nahi chat me dekho", bubbleBridgeErr: "Julie app update karo — bubble bridge kaam nahi kar raha", updBanner: v => `Naya version ${v} aa gaya — refresh karo.`, updRefresh: "Refresh karo", updCheck: "App update check karo", updLatest: "App latest version par hai ✓", bubbleT: "Chat bubble (dusre apps ke upar)", bubbleSub: "Julie ka bubble dusre apps ke upar bhi dikhega", bubbleNeedApp: "Bubble ke liye Julie Android app (APK) chahiye — browser me nahi hoga", bubbleNeedPerm: "Settings me 'Display over other apps' allow karo", bubbleOn: "Bubble on ho gaya ✓", bubbleOff: "Bubble off kiya", phoneT: "Phone control", phoneSub: "Chat se phone apps control karo", phoneNeedApp: "Phone control ke liye Julie Android app (APK) chahiye", phoneNeedAccess: "Settings → Accessibility me Julie on karo, phir poochho", phoneDone: "Phone par kiya ✓", phoneFail: "Phone par nahi hua — screen par nahi dikha", phoneSetBtn: "Accessibility settings kholo", phoneOn: "Phone control ready ✓", openBlocked: "Browser ne roka — neeche link dabao", openOff: "Auto-open band hai — neeche link dabao", calBtn: "Google Calendar me jodo", subBtn: "Plans dekho", pickContact: "Contacts se chuno", typeNumber: "Number type karo", noNumber: n => `${n} ka number mere paas nahi hai. "${n} save karo 98xxxxxxxx" kaho, ya contacts se chuno.`, askNumber: n => `${n} ka phone number?`, saved: (n, x) => `${n} ka number save kar liya (+${x}). Ye sirf isi phone me rahega.`, remFire: t => `Reminder: ${t}`, notifTitle: "Julie reminder",
    connectNote: "Log in page browser me khulega. Connect hone ke baad yahan wapas aao.", connect: "Connect", connectedP: "Connected", soon: "Jald aa raha hai", ytNoChannel: "Connected, lekin is account par YouTube channel nahi mila", connNoAccount: "Connected, lekin koi account nahi mila", ytNoChannelShort: "Channel nahi mila", connNoAccountShort: "Account nahi mila", acctTitle: "Google accounts", acctAdd: "＋ Account jodo", addAcc: "+ Add acc", acctDefault: "Default", acctMakeDefault: "Default karo", acctRemove: "Hatao", acctRemoveQ: "Ye account hataein?", acctCap: "10 accounts ho gaye — naya jodne ke liye pehle ek hatao.", acctYtNone: "YouTube channel nahi hai", acctExpired: "Phir se connect karo", ytWallShort: "Channel verify nahi hua", ytWall: "Connected, lekin channel verify nahi ho paya (YouTube API wall) — iska matlab ye nahi ki account par channel nahi hai; baad me phir dekho", acctYtWall: "Channel verify nahi hua", passTitle: "Secure password card", passSub: "Apna provider-account password yahan save karo — ye sealed rehta hai, kabhi dikhta nahi, aur chat me kabhi mat bhejo. Sign-in ke time Julie ise apne aap istemal karegi aur phir nahi puchegi.", passProvL: "Provider", passEmailL: "Email (account email, agar ho)", passL: "Password", passPh: "Password yahan likho", passSave: "Sealed save karo", passSaved: "Saved ✓ — sealed", passNone: "Abhi koi password save nahi hai.", passChain: "Julie ke banaye naye accounts ke liye", passDel: "Saved password hatao", passMsgOk: "Saved ✓ — sealed, kisi ko nahi dikhega.",
    setupIntro: "Sirf do tareeke: (1) Automate with Julie — Julie khud sab setup karti hai, aapki ek baar ki permission se. (2) Manual — pehle se model key hai to neeche Add Model me dein. Bas itna hi.",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "Pehle se koi AI model key hai? Yahan dein — Julie test karke save karegi aur use hi aapki chat brain banayegi. Key chat me mat bhejo — sirf is secure card me dalo.", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "jaise: gpt-5 — ya sirf provider: cerebras, groq", modelKeyPh: "API key paste karo", modelOwn: "Aapki key aapke apne server par hi sealed rehti hai — isliye uska misuse nahi ho sakta aur woh kisi ko dikhti nahi.", kaggleTitle: "Kaggle GPU — fast voice", kaggleSub: "Voice fast ready hone ke liye free GPU. Julie Automate se aapka Kaggle account khud bana sakti hai (sirf OTP/captcha steps aapse puchegi) — ya kaggle.com par khud account bana kar phone verify karo, phir Settings → API → Create New Token se kaggle.json ka username + key yahan paste karo.", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "kaggle.json wali key paste karo", kaggleNone: "Kaggle abhi connect nahi hua.", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "Aapka Kaggle account, aapki key — sealed save hoti hai, kisi ko dikhti nahi. Kaggle limit khatam ho to Julie apne aap GitHub runners par switch kar jaati hai.", modelNone: "Abhi aapki apni koi model save nahi hai.", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `Aapki keys (${n})`, keysNone: "Abhi koi key add nahi hui.", modelHealthT: n => `Chat models: ${n}`, modelHealthNone: "Abhi koi model load nahi hua — neeche Add Model me ek key ek baar paste karo, login ki zaroorat nahi.", modelHealthInvalid: name => `${name} key kaam nahi kar rahi — Add Model me fresh ${name} key ek baar paste karo.`, memSub: "Julie tumhare baare mein jo yaad rakhti hai yahan dekho — galat ho to edit karo, na chahiye to forget karo.", memNotes: "Jo tumne yaad rakhne ko kaha", memSummaries: "Purani conversations ke summaries", memEmpty: "Abhi kuch yaad nahi hai. Chat mein 'remember…' kaho to yahan dikhega.", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Save ho gaya ✓", memForgot: "Bhula diya ✓", memFacts: "Tumhari details", keyWorking: "Working ✓", keyNotWorking: "Kaam nahi kar rahi", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Test ho raha hai…", tcTitle: "Take Control — sign-in screen", tcHint: "Ye screen Julie ke browser ki hai. Screen par tap karke aur neeche box me type karke sign in karo — phir upar 'Maine kar diya ✓' dabao.", tcTypeBtn: "Type karo", tcPh: "Yahan type karo…",
    googleRow: "Continue with Google", googleSub: "Aapka email setup ke liye use hoga", continueGoogle: "Continue", orLoginPw: "ya",
    consent: "Main Julie ko apni keys encrypt karke save karne aur sirf meri requests ke liye use karne ki permission deta/deti hoon.",
    guideBtn: "🔊 Voice se manual setup", needConsent: "Julie ko khud karne do? Woh har step khud karegi — code poochha jaye tabhi aap type karoge.", allow: "Allow", cancel: "Cancel", save: "Save", next: "Next step", done: "Ho gaya", delData: "Mera data delete karo", delDataConfirm: "Aapka account, chats, tokens — sab delete ho jayega. Ye wapas nahi hoga. Confirm karo?", delDataDone: "Aapka data delete kar diya gaya.", templateLabel: "Style template",
    stepNot: "Abhi set nahi hai", stepOk: w => `Connected${w ? " · " + w : ""}`, stepFail: "Test fail", oneTap: "One-tap connect", openCreate: "Kholo aur key banao", pasteKey: "Key yahan paste karo", paste: "Paste", testSave: "Test & save", test: "Test", remove: "Remove", oauthSoon: "OAuth log in jald aa raha hai; abhi token paste karo.",
    foundKey: (n, l) => `${n} key mili (…${l}). Save karein?`, keySaved: n => `${n} key save ho gayi, test pass.`, keyBad: n => `Ye ${n} key jaisi nahi lagti.`,
    guideStep: (n, d) => `${n} manual step. ${d} Agar aapke paas key hai to yahan paste karo — ya one-tap setup se Julie sab kar degi.`, guideReturn: "Key copy kar li? Clipboard dekh rahi hoon.", guidePaste: "Key box me paste karo aur Test & save dabao.", guideDone: "Saare steps ho gaye. Bahut badhiya!", guideNextQ: n => `Agla: ${n}. Jaari rakhoon?`,
    serverTitle: "Aapka apna server: ", serverText: "Cloudflare server bhi Julie hi setup karti hai — aapki ek baar ki permission se. Aapko kuch nahi karna hai.", serverShifted: n => `Server 1 hit its limit — shifted to ${n}. Julie keeps working.`, serverBack: "Server 1 is back — returned to it.", serverLogin: "Log in on the backup server — your main session is safe.", serverPoolT: "Your servers (auto-shift)", serverSetupBtn: "Set up a backup server", serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?", serverSetupStart: "Backup server setup started — the sign-in step will show here when it comes.", serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.", serverActive: "active now", serverDown: "down",
    d_openrouter: "Free AI models ke saath brain (backup).", d_groq: "Fast brain + voice-to-text.", d_gemini: "Images/screenshots padhne ke liye.", d_cloudflare: "Aapke apne server (Worker) ke liye.", d_github: "Video machine (Actions) ke liye.", d_huggingface: "AI models/voices ke liye.",
    planNow: (p, bal) => `Aapka plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} — ek video ~0.1M tokens; tokens hon to kitni bhi videos bana sakte hain.`,
    freePlan: "Free", f1: "Voice commands: call, WhatsApp, open apps, gaane, reminders, time, weather", f2: "Chat & chhote sawaal", f3: "Blind users ke liye voice-first mode", f4: "Apni API keys use kar sakte hain", p1: "Unlimited video edits", p2: "Multi-step agent kaam, long research", p3: "Account automation (post/upload — aapki OK ke saath)", priceSoon: "Price: jald aa raha hai", comingSoon: "Jald aa raha hai", noPayNote: "Abhi payments nahi hain. Pro ready hone par batayenge.", payMethodT: "Payment method", payNone: "Abhi koi payment method add nahi hua", payNoneShort: "Nahi hai", payNotConnected: "Provider connect nahi hai", payAdd: "Payment method add karo", paySetupNote: "Card details Julie me kabhi collect nahi hote. Card sirf provider ke hosted secure page par dalna hoga.", payNotReady: "Payment provider abhi connect nahi hai — owner ke provider account/KYC setup ke baad hosted secure page khulega. Card details yahan mat dalo.", payFeeNote: "Razorpay fee kam hai (2% + GST). Direct UPI 0% hai par manual verify chahiye — baad ka option.", payProcessing: "Payment process ho raha hai…", payDone: "Payment hone par tokens permanent add ho jate hain.", paySuccess: "Payment success — tokens add ho gaye.", payFailed: "Payment fail hua. Tokens nahi kate.", payCancelled: "Payment cancel hua. Tokens nahi kate.", payReady: "Razorpay connected hai", payTestMode: "Test mode — real payment work nahi karega. Live keys chahiye.", needField: "Pehle details dalo.", payPhoneNeeded: "Is payment ke liye linked phone number chahiye — Profile me phone verify karke phir try karo.", payKeysT: "Payment keys (secure card)", payKeysSub: "Razorpay / Cashfree keys yahan dalo. Keys sealed save hoti hain aur kabhi dikhti nahi. Chat me keys kabhi mat bhejo.", payKeysIdL: "Key ID", payKeysSecL: "Secret key", payKeysWhL: "Webhook secret (optional)", payKeysSave: "Keys save karo", payKeysSaved: "Keys save ho gayi ✓ — sealed hain.", payKeysBad: "Key ID aur Secret key dono dalo.", payKeysIncomplete: "Secret key adhoori hai — Razorpay dialog se poori Secret copy karke phir save karo.", currentPlan: "Current plan", payPickPack: "Upar wala pack dabao — Razorpay secure page khulega.", payKeysAdminOnly: "Keys save karne ke liye admin account se login karo.", payKeysNet: "Server tak nahi pahuncha. Phir try karo.",
    installNow: "App install karo", installed: "Julie is device me app ki tarah install ho chuki hai ✓", canInstall: "Is browser me one-tap install hai.", cantPrompt: "Ye browser auto install nahi dikhata — neeche diye steps follow karo.", notApk: "Ye browser se app ki tarah install hoti hai (PWA). Play Store APK nahi hai.",
    and1: "Chrome me ye page kholo.", and2: "Upar \"App install karo\" dabao, ya menu (⋮) → \"Install app\" / \"Add to Home screen\"।", and3: "Home screen par Julie icon aa jayega.",
    ios1: "Safari me ye page kholo.", ios2: "Share (□↑) dabao → \"Add to Home Screen\"।", ios3: "\"Add\" dabao. Home screen se kholo.",
    pc1: "Chrome/Edge address bar me install icon (⊕ / monitor) dabao.", pc2: "Ya menu → \"Install Julie\" / \"Apps → Install this site as an app\"।",
    language: "Language", voiceReplies: "Voice replies", voiceRepliesSub: "Mic me poochhne par Julie zor se jawab deti hai", voiceFirst: "Voice-first mode", voiceFirstSub: "Har result zor se bolti hai, jawab ke baad phir sunti hai (blind users ke liye)", blindMode: "Blind Mode", blindModeSub: "Sab kuch voice se — bade buttons, high contrast, captcha guide, voice signup", theme: "Theme", auto: "Auto", light: "Light", dark: "Dark", connected: "Connected accounts",
    inviteTitle: "Doston ko invite karo", inviteSub: "Ek dost ke join karne par dono ko 1M tokens milte hain (10 shorts ya 1× 10 minute ka video). Pool tokens kabhi expire nahi hote.", copy: "Copy", redeem: "Redeem", inviteStatus: (i, e) => `${i} invites · ${fmtTok(e || 0)} tokens mile`, tokSub: (w, p, v, d) => `Is hafte ${fmtTok(w)} tokens bache · permanent ${fmtTok(p)} · ek video ~0.1M tokens · reset ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens kabhi expire nahi hote", voiceSignup: "Voice se sign up karo", voiceIncluded: "Voice assistant har plan me included hai", tokensL: "Tokens", userIdL: "Aapki ID", waConnect: "WhatsApp connect karo", quickActionsT: "Quick actions", tokTotalL: "Total tokens", setupHeroPaused: n => `Setup paused — ${n} ke liye aapka ek tap chahiye`, setupHeroWaiting: "Setup — verification mail ka wait hai; Julie khud kholegi", setupProgress: (a, b) => `${a}/${b} models ready hain`, setupNow: "Abhi ho raha hai", setupModelsAdded: "Models add hue", setupServersAdded: "Servers add hue", setupKeysAdded: "Keys add hui", setupNext: "Next", setupDemoT: "How to setup — demo video", setupDemoSub: "Ek Allow se Julie models + servers setup karti hai. Progress yahin live dikhta hai.", inviterModelsNote: "Aapke own models abhi ready nahi hain — filhaal aapke inviter ke models se kaam chal raha hai. Aapki keys ready hote hi apne models par shift ho jayega.", capDone: "Captcha solve ho gaya ✓", capNo: "Theek hai, solve nahi kiya.", capAskShot: "Captcha ka screenshot bhejo, main padhkar jawab bataungi.", blindHello: "Blind Mode on. Sab kuch voice se bataungi.",
    netErr: "Network problem. Phir try karo.", micDenied: "Mic permission do (browser settings me).", noRec: "Is browser me voice record nahi hoti.", loggedIn: n => `${n} se log in`, orDone: "OpenRouter connect ho gaya ✓", orFail: "OpenRouter connect nahi hua.",
    voicePick: "Voice (Julie ki awaaz)", voiceLoading: "Voices load ho rahi hain… (pehli baar ~90 MB download)", voiceMaking: "आवाज़ बन रही है…", lvMiniT: "Floating message box", lvMiniSub: "Live view पर छोटा message box — page छोड़े बिना Julie से बात करें", lvMiniPh: "Julie को message…", lvMiniSent: "Julie को भेजा ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices load nahi hui — internet check karke phir try karo. Abhi phone voice se bol rahi hoon.", voiceRetry: "Voices phir se load karo", voiceRetryNote: "Kokoro load nahi hua — abhi sirf phone ki system voice bajegi, isliye saari voices ek jaisi sunai deti hain.", voicePlayedSystem: l => `Ye Kokoro nahi tha — phone ki system voice (${l}) se baja. Kokoro load hone par selected voice sunai degi.`, voiceNoVoice: "Voice play nahi hui — Kokoro load nahi hua, phone me voice bhi nahi hai. Internet check karo.", voiceSample: "Main isi awaaz me bolungi.", voiceHouseNote: "Ye Julie ki apni awaaz hai — sample approved recording hi hai, jaisi hai waisi.", voiceHouseDown: "Julie ki awaaz abhi available nahi hai — bina bataye dusri awaaz nahi lagaungi.", voiceDiviFallback: "Divi voice abhi nahi aayi — phone voice se explanation jaari hai, steps sync me rahenge.", voiceVisualOnly: "Voice abhi nahi hai — sirf visual steps dikha rahi hoon.", lecCapStyleT: "Caption style chunein", lecCapPosT: "Captions kahan hon?", lecBgmT: "Topic ke hisaab se background music jodein", lecMakeVideo: "Video banayein", lecCapKaraoke: "Karaoke highlight", lecCapBold: "Bold pop", lecCapMinimal: "Minimal clean", lecCapMarker: "Yellow marker", lecCapType: "Typewriter", lecPosBottom: "Neeche", lecPosTop: "Upar", lecPosCenter: "Beech me", lecCapPreview: "Captions aise dikhenge", vChild: "Bachche", vTeen: "Teenage", vAdult: "30–60", vElder: "60+ buzurg", vFemale: "Mahila", vMale: "Purush", gsAsk: "Kya main sab kuch setup karoon? Julie sab karti hai — accounts, API keys, server — aapko kuch nahi karna hai.", gsDeclined: "Theek hai, setup nahi kiya. Chat chalti rahegi — Setup screen se kabhi bhi shuru kar sakte hain.", gsStopped: "Theek hai, yahin ruk rahi hoon. Setup screen se jaari rakh sakte hain.", gsVerifyAsk: "Verification mail aa gaya hai — link Julie khud kholegi, baaki sab Julie kar degi.", sPost: "YouTube post", postIntro: "Edit kiya video YouTube par post karo. Title, description aur tags do — schedule bhi kar sakte ho.", postVideo: "Video (job id ya link)", postJobPh: "Job id ya video link", postTitle: "Title", postDesc: "Description", postTags: "Tags (comma se alag karo)", postTagsPh: "julie, ai, video", postPrivacy: "Privacy", postSchedule: "Schedule (optional)", postThumb: "Thumbnail (optional)", postBtn: "YouTube par post karo", postDone: "Post ho gaya ✓", postViews: "Views", postLikes: "Likes", postComments: "Comments", postNeedVideo: "Video job id ya link do.", sHistory: "Meri activity", gHistory: "Meri activity", histIntro: "Aapke videos aur lecture rooms, sab ek jagah. Koi bhi video download karo; lecture room captions ke saath video ban kar download hoga.", histEmpty: "Abhi kuch nahi hai. Chat me video attach karo ya lecture maango.", histWatch: "Dekho / Download", histUpload: "Upload karo", histDone: "Ready", histFail: "Fail ho gaya", histEditing: "Edit ho raha hai", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Lecture kholo", lecDownload: "Captions ke saath video download", lecMaking: "Lecture video ban raha hai…", lecFail: "Lecture video fail ho gaya — phir try karo", lecSteps: n => `${n} steps`,
    setupOneTap: "One-tap setup shuru karo (ek baar ki permission)", setupConsent: "Ek baar ki permission se Julie sab kuch karti hai — accounts banana, API keys lena, captchas solve karna, server setup — sab Julie karti hai. Aapko kuch nahi karna hai.", setupHowT: "Setup kaise kaam karta hai?", setupHowDivyaT: "Julie karti hai: ", setupHowDivya: "accounts banana, API keys lena, captchas solve karna, aur Cloudflare server setup karna — sab Julie karti hai, aapki ek baar ki permission se.", setupHowYouT: "Aapse sirf ek baar: ", setupHowAfterT: "Uske baad: ", setupHowAfter: "Setup hone par Julie chat me bata degi — uske baad Julie aapke accounts se kaam karegi.", setupHowNote: "Julie sab kuch karti hai — aapki permission se. SMS code ke alawa, aapko kuch nahi karna hai — verification link Julie khud kholti hai.", setupStepNote: "Neeche har step ki state dikhti hai: Connected = key save ho gayi ✓ · Waiting on you = sirf SMS code, ya email link (Julie khud kholegi) chahiye · Not set = abhi nahi hua · Test failed = key kaam nahi kar rahi, phir try karo.", stepWaiting: "Intezaar hai — SMS code, ya email link (Julie kholegi)", stepYouDo: "Ye step Julie kar rahi hai — aapko kuch nahi karna hai.", setupNeedEmail: "Naye accounts ke liye email chahiye — Profile me email set karo.", setupOpen: "Browser me kholo", liveBtn: "Browser kholo", liveTitle: "Julie ka browser — live", liveWaiting: "Browser frame ka wait ho raha hai…", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "Setup ho gaya ✓", setupRunning: "Setup chal raha hai…", setupPaused: "Ruka hua hai — aapke ek tap ka intezaar hai.", setupFailed: "Setup fail ho gaya.", setupStalled: "Setup ruk gaya hai", setupStalledSub: "30 minute se koi progress nahi hai — setup machine ruk gayi lagti hai. Retry karke phir shuru karo.", setupStepStalled: "Ruk gaya hai — koi progress nahi", setupRetry: "Setup phir se chalao", setupAsk: "Kya main sab kuch setup karoon? Julie sab karti hai — accounts, API keys, server — aapko kuch nahi karna hai.", setupAllow: "Setup karo", setupDoneMsg: "Setup ho gaya ✓ — chat ab ready hai", setupFeedLine: "Poora setup status Setup screen par hai — chat me sirf ek line.", setupStepDone: "Ho gaya ✓", setupStepRunning: "Chal raha hai…", setupStepPaused: "Aapke ek tap ke liye ruka hai", setupStepFailed: "Fail ho gaya — baaki steps se jaari hai", setupPauseEmail: "Verification link aapke email par bheja gaya hai — use tap na karo. Julie khud link kholkar sign in karegi.", gmailConsentT: "Gmail permission chahiye", gmailConsentLine: "Julie ko ek baar Gmail padhne ki permission chahiye — allow karo, Julie khud verification mail padhkar setup continue karegi.", gmailAllowBtn: "Gmail allow karo", gmailWaitMail: "Verification mail ka wait kar raha hoon — mail aate hi Julie khud link open karegi.", lvMailNoToken: "Julie ke paas abhi aapki Gmail permission nahi hai — isliye woh verification link khud nahi le pa rahi hai. Setup screen par 'Gmail allow karo' ek baar tap karo — uske baad Julie khud link kholegi. (Runner wait kar raha hai.)", gmailReadErr: "Gmail padh nahi paya — dobara try kar raha hoon.", setupPauseSms: "Phone par aaye SMS code ko dalo — baaki sab Julie kar degi.", setupDidIt: "Maine kar diya ✓", setupPauseSignin: "Sign-in chahiye — 'Take control' se Julie ke browser me sign-in karo, phir 'Maine kar diya ✓' dabao.", setupPauseCaptcha: "Image challenge aaya hai — 'Take control' se woh ek step karo, phir continue karo.", setupParkedLine: "Ye ek step aapke liye wait kar raha hai — baaki models continue karenge.", autoLogT: "Julie ne khud kya setup kiya — auto log", openYT: "YouTube kholo", setupYouEmail: "Verification link aapke email par bheja gaya hai — use tap na karo. Julie khud link kholkar sign in karegi.", setupYouSms: "Phone par aaye SMS code ko ek baar dalo — baaki sab Julie kar degi.", capSolving: "Captcha aa gaya hai — Julie aapki permission se khud solve kar rahi hai.", capNeedTap: "Agar image challenge hai to ek tap karo, main solve kar dungi.", browseT: "🌐 Browser kaam", browseRunningT: "🌐 Browse chal raha hai…", browseDoneT: "🌐 Browse ho gaya ✓", browseFailT: "🌐 Browse poora nahi hua", browsePausedT: "🌐 Browse ruka hai — aapka ek step chahiye",
  },
};
Object.assign(T.te, { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "Notifications levu.", notifModels: n => `Usage ki inka models kavali — ${n} models varaku add cheyadaniki Allow kavali.`, notifServers: n => `Usage heavy ga undhi — inka ${n} servers add cheyadaniki Allow kavali.`, notifExpires: d => `${d} rojullo expire avuthundi`, notifExpired: "Expire ayyindhi — chat lo “malli allow adugu” ani cheppu, malli adugutha.", notifErr: r => `Notifications load avvaledu — ${r}. Bell malli tap cheyyi.`, notifLogin: "Login avvaledu — malli login cheyyi.", notifDismiss: "Vaddu", oneTimeT: "Okka sari payment · permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} · Servers ${sv}/${sc}` });
/* v201: Cloudflare API token card (backup-server chain, token-first). */
Object.assign(T.te, { cfTokenTitle: "Cloudflare API token — backup servers", cfTokenSub: "Cloudflare dashboard lo create chesina API token ikkada paste cheyyi (My Profile → API Tokens → “Edit Cloudflare Workers” template). Julie test chesi sealed ga save chesthundhi — tarvatha backup servers sign-in lekunda deploy avthayi.", cfTokenNone: "Cloudflare token inka save avvaledu.", cfTokenConnected: "Cloudflare token save ayyindhi ✓ — server setup kindha live ga chudu; setup ayye varaku server ready kaadhu.", cfTokenKeyPh: "Cloudflare API token paste cheyyi", cfTokenOwn: "Nee token nee own server lone sealed ga untundhi — evariki kanipinchadhu.", cfTokenNeed: "Mundhu kindha token card lo Cloudflare token save cheyyi — save cheyyagane server setup thane start avthundhi, malli Allow adaganu.", cfSetupStarted: "Token save ayyindhi ✓ Server setup start ayyindhi — steps ikkade live ga chudu.", cfSetupPending: "Token save ayyindhi ✓ Kaani server setup inka start avvaledu: " });
Object.assign(T.en, { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "No notifications.", notifModels: n => `Your usage needs more models — Allow to add models up to ${n}.`, notifServers: n => `Your usage is heavy — Allow to add ${n} more servers.`, notifExpires: d => `Expires in ${d} day${d === 1 ? "" : "s"}`, notifExpired: "Expired — say “malli allow adugu” in chat and I'll ask again.", notifErr: r => `Could not load notifications — ${r}. Tap the bell again.`, notifLogin: "Not logged in — please log in again.", notifDismiss: "Dismiss", oneTimeT: "One-time · permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} · Servers ${sv}/${sc}` });
Object.assign(T.en, { cfTokenTitle: "Cloudflare API token — backup servers", cfTokenSub: "Paste the API token you created in the Cloudflare dashboard (My Profile → API Tokens → “Edit Cloudflare Workers” template). Julie tests it and saves it sealed — backup servers then deploy with no sign-in.", cfTokenNone: "No Cloudflare token saved yet.", cfTokenConnected: "Cloudflare token saved ✓ — watch server setup live below; the server is not ready until setup finishes.", cfTokenKeyPh: "Paste the Cloudflare API token", cfTokenOwn: "Your token stays sealed on your own server — nobody can see it.", cfTokenNeed: "First save your Cloudflare token in the card below — setup auto-starts on save, and I won't ask Allow again.", cfSetupStarted: "Token saved ✓ Server setup started — watch the steps live here.", cfSetupPending: "Token saved ✓ But server setup has not started yet: " });
Object.assign(T.hi, { cfTokenNeed: "पहले नीचे token card में Cloudflare token save करें — save करते ही server setup खुद start होगा, Allow फिर नहीं पूछूँगी।", cfSetupStarted: "Token save हो गया ✓ Server setup start हो गया — steps यहाँ live देखें।", cfSetupPending: "Token save हो गया ✓ लेकिन server setup अभी start नहीं हुआ: " });
Object.assign(T["hi-Latn"], { cfTokenNeed: "Pehle neeche token card me Cloudflare token save karo — save karte hi server setup khud start hoga, Allow phir nahi poochungi.", cfSetupStarted: "Token save ho gaya ✓ Server setup start ho gaya — steps yahan live dekho.", cfSetupPending: "Token save ho gaya ✓ Lekin server setup abhi start nahi hua: " });
Object.assign(T.hi, { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "कोई notification नहीं है।", notifModels: n => `आपके usage के लिए और models चाहिए — ${n} models तक जोड़ने के लिए Allow चाहिए।`, notifServers: n => `आपका usage heavy है — ${n} और servers जोड़ने के लिए Allow चाहिए।`, notifExpires: d => `${d} दिन में expire होगा`, notifExpired: "Expire हो गया — chat में “malli allow adugu” कहें, फिर पूछूँगी।", notifErr: r => `Notifications load नहीं हुए — ${r}। Bell फिर से दबाएँ।`, notifLogin: "Login नहीं हुआ है — कृपया फिर से login करें।", notifDismiss: "हटाएँ", oneTimeT: "एक बार का payment · permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} · Servers ${sv}/${sc}` });
Object.assign(T.hi, { cfTokenTitle: "Cloudflare API token — backup servers", cfTokenSub: "Cloudflare dashboard में बनाया गया API token यहाँ paste करें (My Profile → API Tokens → “Edit Cloudflare Workers” template)। Julie test करके उसे sealed save करेगी — फिर server setup नीचे live देखें; setup पूरा होने तक server ready नहीं है।", cfTokenNone: "Cloudflare token अभी save नहीं हुआ।", cfTokenConnected: "Cloudflare token connected ✓ — server setup नीचे live देखें; setup पूरा होने तक server ready नहीं है।", cfTokenKeyPh: "Cloudflare API token paste करें", cfTokenOwn: "आपका token आपके अपने server पर ही sealed रहता है — किसी को दिखता नहीं।" });
Object.assign(T["hi-Latn"], { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "Notifications nahi hain.", notifModels: n => `Tumhare usage ke liye aur models chahiye — ${n} models tak add karne ke liye Allow chahiye.`, notifServers: n => `Tumhara usage heavy hai — ${n} aur servers add karne ke liye Allow chahiye.`, notifExpires: d => `${d} din me expire hoga`, notifExpired: "Expire ho gaya — chat me “malli allow adugu” kaho, phir poochhungi.", notifErr: r => `Notifications load nahi hue — ${r}. Bell phir se dabao.`, notifLogin: "Login nahi hua hai — phir se login karo.", notifDismiss: "Hatao", oneTimeT: "Ek baar ka payment · permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} · Servers ${sv}/${sc}` });
Object.assign(T["hi-Latn"], { cfTokenTitle: "Cloudflare API token — backup servers", cfTokenSub: "Cloudflare dashboard me banaya gaya API token yahan paste karo (My Profile → API Tokens → “Edit Cloudflare Workers” template). Julie test karke use sealed save karegi — phir server setup neeche live dekho; setup poora hone tak server ready nahi hai.", cfTokenNone: "Cloudflare token abhi save nahi hua.", cfTokenConnected: "Cloudflare token connected ✓ — server setup neeche live dekho; setup poora hone tak server ready nahi hai.", cfTokenKeyPh: "Cloudflare API token paste karo", cfTokenOwn: "Aapka token aapke apne server par hi sealed rehta hai — kisi ko dikhta nahi." });
Object.assign(T.te, { phoneNoShell: "Phone task ki Julie Android app (APK) + Accessibility kavali.", vlTitle: "Video nunchi nerchuko — Julie chusi as-is ga chesthundhi", vlSub: "Screen recording pick cheyyi. Julie andulo steps chadivi, phone lo thane as-is ga chesthundhi — prathi step nokkadaniki mundhu screen lo check chesthundhi.", vlPickBtn: "Screen recording pick cheyyi", vlLearnBtn: "Steps nerchuko", vlStartBtn: "Julie, ee steps cheyu", vlNoFile: "Mundhu video pick cheyyi.", vlLearning: "Steps nerchukuntundhi…", vlNoSteps: "Ee video lo steps kanipinchaledhu.", vlStepsTitle: "Nerchukunna steps", vlRunning: "Julie steps chesthundhi…", vlDone: "Video steps ayipoyayi ✓", vlFailed: "Step aagipoyindhi — Julie aapi aduguthundhi.", vlNoShell: "Video steps ki Julie Android app (APK) + Accessibility kavali.", vlNoVision: "Screen vision ee phone lo ledu." });
Object.assign(T.en, { phoneNoShell: "The phone task needs the Julie Android app (APK) + Accessibility.", vlTitle: "Learn from a video — Julie watches and does it as-is", vlSub: "Pick a screen recording. Julie reads the steps from it and does them on your phone herself, as-is — each step checked on the screen before she taps.", vlPickBtn: "Pick a screen recording", vlLearnBtn: "Learn the steps", vlStartBtn: "Julie, do these steps", vlNoFile: "Pick a video first.", vlLearning: "Learning the steps…", vlNoSteps: "No steps found in this video.", vlStepsTitle: "Learned steps", vlRunning: "Julie is doing the steps…", vlDone: "Video steps done ✓", vlFailed: "A step stopped — Julie stopped and will ask.", vlNoShell: "Video steps need the Julie Android app (APK) + Accessibility.", vlNoVision: "Screen vision is not on this phone." });
Object.assign(T.hi, { phoneNoShell: "Phone task के लिए Julie Android app (APK) + Accessibility चाहिए।", vlTitle: "वीडियो से सीखो — Julie देखकर वैसा ही करती है", vlSub: "Screen recording चुनें। Julie उससे steps पढ़कर आपके phone पर खुद वैसा ही करती है — हर step tap करने से पहले screen पर check करती है।", vlPickBtn: "Screen recording चुनें", vlLearnBtn: "Steps सीखो", vlStartBtn: "Julie, ye steps karo", vlNoFile: "पहले video चुनें।", vlLearning: "Steps सीख रही है…", vlNoSteps: "इस video में steps नहीं मिले।", vlStepsTitle: "सीखे हुए steps", vlRunning: "Julie steps कर रही है…", vlDone: "Video steps पूरे ✓", vlFailed: "एक step रुक गया — Julie रुककर पूछेगी।", vlNoShell: "Video steps के लिए Julie Android app (APK) + Accessibility चाहिए।", vlNoVision: "इस phone पर screen vision नहीं है।" });
Object.assign(T["hi-Latn"], { phoneNoShell: "Phone task ke liye Julie Android app (APK) + Accessibility chahiye.", vlTitle: "Video se seekho — Julie dekhkar waisa hi karti hai", vlSub: "Screen recording chuno. Julie usse steps padhkar aapke phone par khud waisa hi karti hai — har step tap karne se pehle screen par check karti hai.", vlPickBtn: "Screen recording chuno", vlLearnBtn: "Steps seekho", vlStartBtn: "Julie, ye steps karo", vlNoFile: "Pehle video chuno.", vlLearning: "Steps seekh rahi hai…", vlNoSteps: "Is video me steps nahi mile.", vlStepsTitle: "Seekhe hue steps", vlRunning: "Julie steps kar rahi hai…", vlDone: "Video steps poore ✓", vlFailed: "Ek step ruk gaya — Julie rukkar poochegi.", vlNoShell: "Video steps ke liye Julie Android app (APK) + Accessibility chahiye.", vlNoVision: "Is phone par screen vision nahi hai." });
/* v202: voice Allow — every Allow is also spoken (Ajju 2026-12-07). */
Object.assign(T.te, { voiceAllowHint: "Avunu ani cheppandi, lekapothe Allow button nokkandi." });
Object.assign(T.en, { voiceAllowHint: "Say yes to allow, or tap Allow." });
Object.assign(T.hi, { voiceAllowHint: "Allow karne ke liye haan bolen, ya Allow dabayen." });
Object.assign(T["hi-Latn"], { voiceAllowHint: "Allow karne ke liye haan bolo, ya Allow dabao." });
// v206 (Ajju 2026-12-07): All-Time Allow — one allow for a whole task.
Object.assign(T.te, { alltimeNo: "Vadhu", alltimeGranted: "All-Time Allow ✓ — ee task lo malli adaganu", alltimeRevoked: "All-Time Allow revoke chesa — ippati nunchi malli aduguthundhi", alltimeDeclined: "All-Time Allow vadhu — allows ki okkokati aduguthundhi", alltimeRevoke: "Revoke", alltimeGrantDone: "All-Time Allow ✓ — ee task lo anni allows deenithone continue avthayi" });
Object.assign(T.en, { alltimeNo: "No", alltimeGranted: "All-Time Allow ✓ — I won't ask again in this task", alltimeRevoked: "All-Time Allow revoked — I'll ask again for allows from now on", alltimeDeclined: "No All-Time Allow — I'll ask for each allow", alltimeRevoke: "Revoke", alltimeGrantDone: "All-Time Allow ✓ — every allow in this task continues with it" });
Object.assign(T.hi, { alltimeNo: "नहीं", alltimeGranted: "ऑल-टाइम अलाउ ✓ — इस task में फिर नहीं पूछूँगी", alltimeRevoked: "ऑल-टाइम अलाउ रद्द किया — अब से allows के लिए फिर पूछूँगी", alltimeDeclined: "ऑल-टाइम अलाउ नहीं — हर allow के लिए पूछूँगी", alltimeRevoke: "रद्द करें", alltimeGrantDone: "ऑल-टाइम अलाउ ✓ — इस task के सभी allows इसी से चलते रहेंगे" });
Object.assign(T["hi-Latn"], { alltimeNo: "Nahi", alltimeGranted: "All-Time Allow ✓ — is task me phir nahi poochungi", alltimeRevoked: "All-Time Allow revoke kiya — ab se allows ke liye phir poochungi", alltimeDeclined: "All-Time Allow nahi — har allow ke liye poochungi", alltimeRevoke: "Revoke", alltimeGrantDone: "All-Time Allow ✓ — is task ke sab allows isi se continue honge" });

/* v223: Julie Private DNS self-setup (Ajju 2026-12-13: Julie herself
   must set DNS; the user never types a hostname). */
Object.assign(T.te, { dnsT: "Private DNS", dnsSub: "Server reach avvakapothe Julie thane DNS sarichesthundhi. Nuvvu emi type cheyyavu.", dnsAsk: "Julie nee phone Private DNS ni one.one.one.one ki thane set cheyyana? Nuvvu emi type cheyyavu. Tarvatha eppudaina Auto ki venakki marchukovachu.", dnsRestoreAsk: "Julie Private DNS ni Auto ki venakki marchana?", dnsSetBtn: "Julie, DNS set cheyyi", dnsRestoreBtn: "Auto ki venakki", dnsWorking: "Julie DNS set chesthundhi…", dnsDone: "DNS set ayyindhi ✓ Julie server ni malli check chesthunna.", dnsDoneNoNet: "DNS correct ga set ayyindhi ✓ kani server inka reach avvatledhu. Data / Wi-Fi chusi konchem aagi malli try cheyyi.", dnsAlready: "DNS already correct ga undhi ✓", dnsAlreadyAuto: "DNS already Auto lo undhi ✓", dnsRestored: "DNS Auto ki venakki vachindhi ✓", dnsFailed: "DNS set avvaledu. Julie emi marchaledhu ani phone cheppindhi — malli try cheyyi, leda Julie app update cheyyi.", dnsNeedConfirm: "Julie DNS nimpindhi — phone okka Save tap matrame aduguthundhi. Aa okka tap cheyyi.", dnsNeedApp: "Ee phone lo Julie app pata version undhi, leda browser lo unnavu. DNS thane set cheyyadaniki kotha Julie app update kavali.", dnsStateCorrect: "DNS: correct ✓", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: tappu hostname undhi — internet aagipovachu. Julie saricheyagaladhu.", dnsStateUnknown: "DNS status teliyaledhu." });
Object.assign(T.en, { dnsT: "Private DNS", dnsSub: "If the server can't be reached, Julie fixes the DNS herself. You never type anything.", dnsAsk: "Shall Julie set your phone's Private DNS to one.one.one.one herself? You type nothing. You can switch back to Auto any time.", dnsRestoreAsk: "Shall Julie switch Private DNS back to Auto?", dnsSetBtn: "Julie, set the DNS", dnsRestoreBtn: "Back to Auto", dnsWorking: "Julie is setting the DNS…", dnsDone: "DNS set ✓ Checking Julie's server again.", dnsDoneNoNet: "DNS is set correctly ✓ but the server still can't be reached. Check data / Wi-Fi and try again in a little while.", dnsAlready: "DNS is already correct ✓", dnsAlreadyAuto: "DNS is already on Auto ✓", dnsRestored: "DNS is back on Auto ✓", dnsFailed: "The DNS was not set — the phone says nothing changed. Try again, or update the Julie app.", dnsNeedConfirm: "Julie filled the DNS in — the phone only needs one Save tap from you.", dnsNeedApp: "This is an old Julie app, or you're in a browser. Setting the DNS herself needs the new Julie app update.", dnsStateCorrect: "DNS: correct ✓", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: a wrong hostname is set — it can break the internet. Julie can fix it.", dnsStateUnknown: "DNS status unknown." });
Object.assign(T.hi, { dnsT: "Private DNS", dnsSub: "Server न मिले तो Julie DNS ख़ुद ठीक करती है। आपको कुछ type नहीं करना।", dnsAsk: "Julie आपके phone का Private DNS one.one.one.one पर ख़ुद set करे? आपको कुछ type नहीं करना। बाद में कभी भी Auto पर वापस कर सकते हैं।", dnsRestoreAsk: "Julie Private DNS को Auto पर वापस करे?", dnsSetBtn: "Julie, DNS set करो", dnsRestoreBtn: "Auto पर वापस", dnsWorking: "Julie DNS set कर रही है…", dnsDone: "DNS set हो गया ✓ Server फिर check कर रही हूँ।", dnsDoneNoNet: "DNS सही set है ✓ लेकिन server अभी नहीं मिल रहा। Data / Wi-Fi देखकर थोड़ी देर बाद फिर कोशिश करें।", dnsAlready: "DNS पहले से सही है ✓", dnsAlreadyAuto: "DNS पहले से Auto पर है ✓", dnsRestored: "DNS Auto पर वापस आ गया ✓", dnsFailed: "DNS set नहीं हुआ — phone कहता है कुछ नहीं बदला। फिर कोशिश करें, या Julie app update करें।", dnsNeedConfirm: "Julie ने DNS भर दिया — phone को सिर्फ़ एक Save tap चाहिए।", dnsNeedApp: "यह पुराना Julie app है, या आप browser में हैं। DNS ख़ुद set करने के लिए नया Julie app update चाहिए।", dnsStateCorrect: "DNS: सही ✓", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: ग़लत hostname है — internet रुक सकता है। Julie ठीक कर सकती है।", dnsStateUnknown: "DNS status पता नहीं।" });
Object.assign(T["hi-Latn"], { dnsT: "Private DNS", dnsSub: "Server na mile to Julie DNS khud fix karti hai. Aapko kuch type nahi karna.", dnsAsk: "Julie aapke phone ka Private DNS one.one.one.one par khud set kare? Aapko kuch type nahi karna. Baad me kabhi bhi Auto par wapas kar sakte hain.", dnsRestoreAsk: "Julie Private DNS ko Auto par wapas kare?", dnsSetBtn: "Julie, DNS set karo", dnsRestoreBtn: "Auto par wapas", dnsWorking: "Julie DNS set kar rahi hai…", dnsDone: "DNS set ho gaya ✓ Server phir check kar rahi hoon.", dnsDoneNoNet: "DNS sahi set hai ✓ lekin server abhi nahi mil raha. Data / Wi-Fi dekh kar thodi der baad phir try karo.", dnsAlready: "DNS pehle se sahi hai ✓", dnsAlreadyAuto: "DNS pehle se Auto par hai ✓", dnsRestored: "DNS Auto par wapas aa gaya ✓", dnsFailed: "DNS set nahi hua — phone kehta hai kuch nahi badla. Phir try karo, ya Julie app update karo.", dnsNeedConfirm: "Julie ne DNS bhar diya — phone ko sirf ek Save tap chahiye.", dnsNeedApp: "Ye purana Julie app hai, ya aap browser me hain. DNS khud set karne ke liye naya Julie app update chahiye.", dnsStateCorrect: "DNS: sahi ✓", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: galat hostname hai — internet ruk sakta hai. Julie fix kar sakti hai.", dnsStateUnknown: "DNS status pata nahi." });
const t = (k, ...a) => { const v = (T[S.lang] || T.te)[k]; return typeof v === "function" ? v(...a) : v ?? k; };
// v195 (Ajju screenshots): app-rendered chat lines mirror the CHAT
// language (the user's message), not only the UI language — a
// Romanized Telugu chat never gets an English "Phone control needs
// the Julie Android app (APK)" line appended.
function tChat(k, userText, ...a) { const lg = detectReplyLang(userText || "", S.lang); const pack = lg === "te" ? T.te : lg === "hi" ? (T["hi-Latn"] || T.hi) : T.en; const v = (pack || T.te)[k]; return typeof v === "function" ? v(...a) : v ?? k; }
function applyLang() {
  document.documentElement.lang = S.lang;
  $$("[data-t]").forEach(e => e.textContent = t(e.dataset.t));
  $$("[data-tp]").forEach(e => e.placeholder = t(e.dataset.tp));
  $$("[data-tl]").forEach(e => e.setAttribute("aria-label", t(e.dataset.tl)));
  $$("#setLang button").forEach(b => { b.classList.toggle("on", b.dataset.v === S.lang); b.setAttribute("aria-checked", b.dataset.v === S.lang); });
  if ($("#msgs .empty")) renderEmpty();
  if (S.token) { $("#me").textContent = t("loggedIn", whoAmI()); $("#drawerMe").textContent = whoAmI(); renderAcct(); renderAvatar(); if (cur === "profile") renderProfile(); if (S.quota) showQuota(S.quota.left, S.quota.limit, S.quota.used); }
  if (cur) setTitle(cur);
  setVState(VA.state || "idle");
  renderModel();
  showVoiceName();
  if (voiceListEl() && !voiceListEl().hidden) renderVoiceList();
  updateLiveStatus(); // v53: header status line follows the language too
  netState(netOkState, netKindState); // v156: banner title/text follow the language + real cause
}
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  $$("#setTheme button").forEach(b => { b.classList.toggle("on", b.dataset.v === S.theme); b.setAttribute("aria-checked", b.dataset.v === S.theme); });
  const dark = S.theme === "dark" || (S.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  $$('meta[name="theme-color"]').forEach(m => { m.removeAttribute("media"); m.content = dark ? "#212121" : "#FFFFFF"; });
}
function announce(msg) { const e = $("#sr"); e.textContent = ""; setTimeout(() => e.textContent = msg, 60); }
function toast(msg, say) { const e = $("#toast"); if (!e || authOpen()) { if (say || S.vf) speak(msg); return; } /* v225: no visual toast over login; blind/voice users still hear it, auth errors are inline */ e.textContent = msg; e.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("show"), 3000); if (say || S.vf) speak(msg); }
function sheet(msg, btns, voice) {
  // v202: when a voice option is given, the Allow is ALSO asked by voice
  // (startVoiceAllow speaks + listens); a tap resolves it first so there
  // is never a double grant. Without a voice option the old behaviour
  // stands (Blind Mode speaks the sheet text only).
  const va = voice ? startVoiceAllow({ text: voice.text || msg, onYes: () => { $("#sheet").hidden = true; voice.onYes && voice.onYes(); }, onNo: () => { $("#sheet").hidden = true; voice.onNo && voice.onNo(); }, alive: () => !$("#sheet").hidden }) : null;
  $("#sheetText").textContent = msg; const box = $("#sheetBtns"); box.innerHTML = "";
  (btns || [{ label: "OK", primary: true }]).forEach(b => { const x = document.createElement("button"); x.className = "btn " + (b.primary ? "primary" : "secondary"); x.textContent = b.label; x.onclick = () => { const first = !va || va.done || va.resolve("tap"); $("#sheet").hidden = true; if (first) b.fn && b.fn(); }; box.appendChild(x); });
  $("#sheet").hidden = false; setTimeout(() => box.querySelector(".primary")?.focus(), 50);
  if (!voice && S.vf) speak(msg);
}
/* v87 (P2/U4): any sheet dismisses by tapping the backdrop/outside — never a compulsory button choice. */
$("#sheet")?.addEventListener("click", e => { if (e.target.id === "sheet") { $("#sheet").hidden = true; cancelVoiceAllow(); } });

/* ---------- voice Allow (v202) ----------
   Ajju 2026-12-07 (WhatsApp): every Allow is asked TWO ways — on-screen
   AND voice — so deaf users use the on-screen Allow and blind users the
   voice Allow, without touching the phone. One active voice-allow at a
   time; whichever resolves first (tap or voice) wins, so there is never
   a double grant. The voice ask speaks the ask text (existing speak() /
   on-device TTS, user's language) then listens one-shot for yes/no
   equivalents (en yes/allow/ok, Romanized Telugu avunu/sare/cheyu,
   Hindi haan, plus Telugu/Devanagari script forms); a voice "no"
   declines exactly as the tap decline would. A timeout, a vanished
   prompt, or missing speech recognition just stops listening — the
   on-screen Allow stays and still works.
   PLATFORM LIMIT (honest): SpeechRecognition needs the browser's mic
   permission — the very first voice ask shows the browser's mic
   permission prompt, which needs ONE tap ever; after that, voice
   Allows are hands-free. TTS (speechSynthesis) needs no gesture.
   If SR is missing entirely, the ask is spoken only and the on-screen
   Allow is the fallback. */
const VAllow = { id: 0, current: null, active: false };
let setupBoxGmailAsked = false, setupBoxGmailVa = null; // v202: voice-ask state for the in-chat Gmail button
let alltimeStateCache = {}; // v206: All-Time Allow state per task id — true = granted, false = none/revoked (in-memory only, never persisted)
let alltimeFetching = {}; // v206: task id -> in-flight state fetch (one GET per task id, not per poll)
async function alltimeFetch(taskId) {
  if (!taskId || taskId in alltimeStateCache) return alltimeStateCache[taskId];
  if (alltimeFetching[taskId]) return alltimeFetching[taskId];
  alltimeFetching[taskId] = api("tasks/allow?taskId=" + encodeURIComponent(taskId)).then(r => { const ok = !!(r && r.ok && r.alltime && !r.alltime.revoked); alltimeStateCache[taskId] = ok; return ok; }).catch(() => { alltimeStateCache[taskId] = false; return false; }).finally(() => { delete alltimeFetching[taskId]; });
  return alltimeFetching[taskId];
}
const V_ALLOW_YES = new Set(["yes", "yeah", "yep", "yup", "allow", "allowed", "ok", "okay", "okey", "avunu", "avunandi", "avuna", "sare", "sarey", "cheyu", "cheyyi", "cheyandi", "haan", "han", "haa", "ji", "అవును", "సరే", "చేయి", "हाँ", "हां", "करो"]);
const V_ALLOW_NO = new Set(["no", "nope", "nah", "not", "later", "cancel", "stop", "vadhu", "vaddhu", "vaddu", "kadhu", "kadu", "nahi", "nahin", "na", "వద్దు", "కాదు", "नहीं", "नही"]);
function vAllowWord(heard) {
  const words = String(heard || "").toLowerCase().split(/[^a-z\u0C00-\u0C7F\u0900-\u097F]+/).filter(Boolean);
  for (const w of words) { if (V_ALLOW_YES.has(w)) return "yes"; if (V_ALLOW_NO.has(w)) return "no"; }
  return "";
}
function cancelVoiceAllow() { const c = VAllow.current; if (c) c.cancel(); }
function startVoiceAllow(o) {
  cancelVoiceAllow(); // only one active at a time — a new Allow replaces the old ask
  const id = ++VAllow.id;
  const ctl = { id, done: false, r: null, timer: 0, poll: 0, speaking: false };
  const stop = () => {
    clearTimeout(ctl.timer); clearInterval(ctl.poll);
    if (ctl.r) { const r = ctl.r; ctl.r = null; r.onend = null; r.onresult = null; r.onerror = null; try { r.abort(); } catch {} }
    if (VAllow.current === ctl) VAllow.current = null;
    VAllow.active = false;
    if (ctl.speaking) { try { speechSynthesis?.cancel(); } catch {} } // stop only OUR ask's TTS, never a reply being spoken
    if (typeof VA !== "undefined" && VA && VA.on && !document.hidden) { try { vaListen("wake"); } catch {} } // give the mic back to wake listening
  };
  ctl.cancel = () => { if (ctl.done) return; ctl.done = true; stop(); };
  ctl.resolve = (how) => {
    if (ctl.done) return false;
    if (o.alive && !o.alive()) { ctl.done = true; stop(); return false; } // prompt vanished — a late answer must not grant
    ctl.done = true; stop();
    if (how === "yes" && o.onYes) o.onYes();
    else if (how === "no" && o.onNo) o.onNo();
    return true;
  };
  VAllow.current = ctl; VAllow.active = true;
  ctl.poll = setInterval(() => { if (ctl.done) return clearInterval(ctl.poll); if (o.alive && !o.alive()) ctl.cancel(); }, 500);
  (async () => {
    if (o.speak !== false) {
      ctl.speaking = true;
      try { await Promise.race([speak(o.text), new Promise(r => setTimeout(r, 15000))]); } catch {}
      ctl.speaking = false;
    }
    if (ctl.done) return;
    // Wait for any concurrent TTS (e.g. the reply being spoken) to
    // finish, so the mic never hears Julie's own voice as a "yes".
    const t0 = Date.now();
    while (Date.now() - t0 < 3000) {
      let speaking = false;
      try { speaking = !!(window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)); } catch {}
      if (!speaking) break;
      await new Promise(r => setTimeout(r, 200));
    }
    if (ctl.done) return;
    if (!SR) return; // no recognition on this browser — spoken ask only, on-screen Allow stays
    if (typeof VA !== "undefined" && VA) { try { vaKill(); } catch {} } // one mic: pause the voice assistant while we listen
    const r = new SR(); ctl.r = r;
    r.lang = srLang(); r.continuous = false; r.interimResults = false; r.maxAlternatives = 1;
    ctl.timer = setTimeout(() => ctl.cancel(), 12000);
    r.onresult = e => {
      try { if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) return; } catch {} // TTS echo is not an answer
      const { final } = extractTranscript(e.results, e.resultIndex);
      const w = vAllowWord(final);
      if (w) ctl.resolve(w);
    };
    r.onerror = e => { if (String(e.error || "") === "aborted") return; ctl.cancel(); };
    r.onend = () => { if (!ctl.done) ctl.cancel(); };
    try { r.start(); } catch { ctl.cancel(); }
  })();
  return ctl;
}
/* Voice-ask for a button element: the tap resolves the voice-allow
   first (so a tap can never double-fire with a voice yes), and a voice
   yes calls the button's own handler — the exact same grant as a tap. */
function voiceAllowForButton(btn, text, onNo, alive) {
  if (!btn) return null;
  if (!btn.__vaWrapped) {
    btn.__vaOrig = btn.onclick;
    btn.onclick = (e) => { const va = btn.__va; if (!va || va.done || va.resolve("tap")) { if (btn.__vaOrig) btn.__vaOrig.call(btn, e); } };
    btn.__vaWrapped = true;
  }
  const va = startVoiceAllow({ text, onYes: () => { if (btn.__vaOrig) btn.__vaOrig.call(btn); }, onNo: onNo || (() => {}), alive });
  btn.__va = va;
  return va;
}
/* Voice-ask for a chat action button (type "allow"): wraps its fn so a
   tap resolves the voice-allow first; a voice yes calls the same fn. */
function voiceAllowForButtons(btns, askText, alive, speakIt) {
  const ab = (btns || []).find(b => b && b.voiceAllow && typeof b.fn === "function");
  if (!ab) return null;
  const origFn = ab.fn;
  let va = null;
  ab.fn = async (...args) => { if (!va || va.done || va.resolve("tap")) await origFn(...args); };
  va = startVoiceAllow({ text: askText + " " + t("voiceAllowHint"), speak: speakIt, onYes: () => origFn(), onNo: () => {}, alive });
  return va;
}
$$("[role=radiogroup] button").forEach(b => b.setAttribute("role", "radio"));

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function apiFetch(path, opts, primary) {
  // Host failover: the pool tries the active server's doors, then the
  // next healthy server (unreachable / HTTP 500 / 1101 = shift; a 4xx
  // is an answer and returns as-is). 20s cap per door inside the pool.
  // primary=true (v199: notifications) bypasses the pool entirely and
  // talks only to the primary server's doors — notifications live only
  // in the primary state store, so a pool shift / hard-stop must never
  // swallow them and a backup server must never answer them.
  // v204 (Ajju 2026-12-07: "Can't reach Julie's server" on his phone
  // every time his ISP blocks *.workers.dev, while the server itself
  // is UP): retry a NETWORK failure with backoff — 3 tries over ~10s —
  // before any error reaches the UI, so a transient blip never shows
  // an error. Only kind "network" retries: the request never got an
  // answer (DNS/connect failure), so retrying cannot double-send a
  // completed turn — the same assumption the pool failover already
  // makes across servers. A "server"/"serverLimit" failure means the
  // server ANSWERED (quota-dead) — never retried, the v156 hard stop
  // stands, so retries can never burn free quota. Truly offline
  // (navigator.onLine false) fails at once — the offline queue below
  // takes the message instead of pointlessly retrying.
  // HONEST LIMIT: the pool fallback cannot fix a *.workers.dev domain
  // block — every pool host is *.workers.dev. Retry + the offline
  // queue is the real in-app fix; a custom domain is the bulletproof
  // fix and is a separate money decision (not bought here).
  const NET_RETRY_DELAYS = [2000, 5000];
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = primary ? await apiPool.requestPrimary(path, opts) : await apiPool.request(path, opts);
      API = r.base; netState(true);
      try { r.response.__julie = { serverId: r.server && r.server.id, tokenSent: !!r.tokenSent }; } catch {}
      return r.response;
    } catch (e) {
      lastErr = e;
      if ((e.kind || "network") !== "network" || e.hardStop) break;
      if (navigator.onLine === false) break;
      if (attempt < 2) { await sleep(NET_RETRY_DELAYS[attempt]); continue; }
      break;
    }
  }
  const e = lastErr;
  if (e.kind === "auth") throw e; // no saved session is not a network failure
  netState(false, e.kind || "network");
  const err = new Error("net"); err.attempts = e.attempts || []; err.kind = e.kind || "network"; throw err;
}
/* v156 quota guard: repeated read-only GETs (status/me/prefs) are
   cached 20s and any POST clears the cache — drawer opens and screen
   switches used to re-read the same records and burn state requests. */
const apiCache = new Map();
const CACHEABLE_GET = /^(status|me|prefs)(\?|$)/;
/* v160 (Ajju 2026-12-05: "login cheyadaniki kuda raadha, naa ph lo run
   cheyinchhu"): a 401 ends the saved session ONLY when the server's
   state store is healthy. During a server-limit / unreachable state
   the phone keeps its session, stays in the app with the last known
   state, and the banner names the real cause — never a kick back to
   the login screen. */
async function sessionDead(forceId) {
  try {
    const st = apiPool.getState();
    const srv = st.servers.find(x => x.id === (forceId || activeServerId()));
    if (!srv) return false; // v220: unknown server proves nothing — keep the session
    const pd = await apiPool.probeDetail(srv, true, true); // forced + strict health-state, never a cached/plain-health guess
    if (!pd.ok) { netState(false, pd.kind); return false; }
  } catch { return false; }
  return true;
}
/* v220: identical GETs already in flight share one request — boot,
   routing and polls used to stack duplicate reads (and duplicate
   renders) on a slow phone network. */
const apiInflight = new Map();
async function api(path, opts = {}) {
  if ((opts.method || "GET") !== "GET") return apiOnce(path, opts);
  const k = path + "|" + S.lang + "|" + (opts.primary ? "primary" : "pool");
  if (apiInflight.has(k)) return apiInflight.get(k);
  const q = apiOnce(path, opts).finally(() => { if (apiInflight.get(k) === q) apiInflight.delete(k); });
  apiInflight.set(k, q); return q;
}
async function apiOnce(path, { method = "GET", json, form, primary = false } = {}) {
  const cacheKey = method === "GET" && CACHEABLE_GET.test(path) ? path + "|" + S.lang + "|" + (primary ? "primary" : activeServerId()) : null;
  if (cacheKey) { const hit = apiCache.get(cacheKey); if (hit && Date.now() - hit.at < 20000) return hit.data; }
  if (method !== "GET") apiCache.clear();
  const h = {};
  /* v220 ROOT CAUSE of repeated logout: one token (the active server's,
     often empty or the primary's) rode every failover attempt. A
     backup with no session answered 401 and the app showed login on
     every reopen (active server persisted), or cleared a session the
     answering server never issued. Now the pool resolves the token
     per server and skips session-less servers for protected calls;
     public auth calls send no stale token at all. */
  const isPublic = /^(auth\/|login\/|health)/.test(path);
  let body; if (json) { h["content-type"] = "application/json"; body = JSON.stringify({ lang: S.lang, ...json }); } else if (form) body = form;
  const sep = path.includes("?") ? "&" : "?";
  let r;
  try {
    r = await apiFetch(path + (method === "GET" ? `${sep}lang=${S.lang}` : ""), { method, headers: h, body, requiresAuth: !isPublic, authForServer: id => isPublic ? "" : tokenForServer(id) }, primary);
  } catch (e) { if (e && e.kind === "auth") throw new Error("login"); throw e; } // no saved session anywhere: login screen state, nothing cleared
  const d = await r.json().catch(() => ({ ok: false, error: "bad response" }));
  if (r.status === 401 && !/^(login\/verify|auth\/|account\/(password|delete))/.test(path)) {
    const meta = r.__julie || {};
    const callServer = meta.serverId || (primary ? "primary" : "");
    const invalid = d.session_invalid === true /* v232: a bare error:"login" (missing/malformed token, sick store) is NOT proof the saved session is dead */;
    const healthy = invalid && meta.tokenSent && callServer ? await sessionDead(callServer) : false;
    if (!shouldEndJulieSession({ status: r.status, sessionInvalid: invalid, tokenSent: !!meta.tokenSent, stateHealthy: healthy, issuedAt: callServer === "primary" ? store.get("sessAt", 0) : 0 })) {
      const err = new Error("net"); err.kind = netKindState; throw err; // sick store / fresh KV session / unproven 401 — session stays
    }
    if (callServer !== "primary") {
      /* Only that backup's dead token goes. With a primary session
         saved the user stays in the app and the next call skips the
         session-less backup by itself — never a login kick. */
      clearTokenFor(callServer);
      if (S.token) { const err = new Error("net"); err.kind = "server"; throw err; }
      showLogin(); throw new Error("login");
    }
    logout(true); throw new Error("login");
  }
  const out = { status: r.status, ...d };
  if (cacheKey && out.ok) apiCache.set(cacheKey, { at: Date.now(), data: out });
  return out;
}
/* v156: the banner names the REAL cause. A server-side failure (500 /
   1101 / quota-dead state store) must never blame the user's network —
   Ajju's screenshot showed the ISP message while the free server quota
   was exhausted. kind: "serverLimit" | "server" | "network". */
let netOkState = true, netKindState = "network";
function errTitle(e) { const k = (e && e.kind) || "network"; return k === "serverLimit" ? t("serverLimitT") : k === "server" ? t("serverErrT") : t("netBlockedT"); }
function errText(e) { const k = (e && e.kind) || "network"; return k === "serverLimit" ? t("serverLimit") : k === "server" ? t("serverErr") : t("netErr"); } // v160: one calm line with the reset time during a server limit
function netState(ok, kind) {
  netOkState = ok; if (kind) netKindState = kind;
  $$(".net-banner").forEach(b => {
    b.hidden = ok;
    if (ok) { const ds = b.querySelector(".nb-dns"); if (ds) ds.hidden = true; return; }
    const title = navigator.onLine === false ? t("netBlockedT") : errTitle({ kind: netKindState });
    const text = navigator.onLine === false ? t("offline") : netKindState === "serverLimit" ? t("serverLimit") : netKindState === "server" ? t("serverErr") : t("netBlocked");
    const bt = b.querySelector("b"); if (bt) bt.textContent = title;
    b.querySelector(".nb-text").textContent = text;
    // v204: the Private DNS help is only for a network/DNS block —
    // never for a server-side failure (the user's network is not the
    // cause there) and never while truly offline.
    const db = b.querySelector("[data-dns]");
    if (db) db.hidden = !(netKindState === "network" && navigator.onLine !== false);
    const ds = b.querySelector(".nb-dns");
    if (ds && db && db.hidden) ds.hidden = true;
  });
  if (ok) flushOfflineQueue(); // v204: server reachable again — send queued messages (no-op when the queue is empty)
}
async function netCheck(force) {
  const st = apiPool.getState();
  let kind = "network";
  for (const srv of st.servers) {
    // v204: a manual retry forces a REAL probe — the 60s probe cache
    // used to answer "Try again" from a stale failure without touching
    // the network at all. Pass the real server object (it carries the
    // id the cache is keyed on; the old plain {bases} object shared one
    // "undefined" cache entry across all servers).
    const pd = await apiPool.probeDetail(srv, !!force);
    if (pd.ok) { netState(true); return true; }
    if (pd.kind === "serverLimit") kind = "serverLimit"; else if (pd.kind === "server" && kind !== "serverLimit") kind = "server";
  }
  netState(false, kind); return false;
}
/* DNS-CORE-START (v223, Ajju 2026-12-13: "Julie herself must set DNS")
   The manual "Settings -> type one.one.one.one" banner is GONE. One
   simple Allow (screen + voice, the v202 sheet pattern) and Julie calls
   the shell bridge herself; the user never types a hostname.
   Bridge (DivyaPlugin, shell dns-self-setup-dec13 — exact names):
     dnsStatus() -> {ok,mode,specifier,hostname,state,correct,needsFix,...}
     dnsSet({consent:true, checkHealth:true})
     dnsRestore({consent:true})
   The hostname is FIXED in the shell (one.one.one.one); the web never
   sends one, so no page/chat text can point a phone at another DNS.
   Writes carry consent:true ONLY from the Allow tap/voice-yes below.
   Success is claimed only on a verified readback (state correct /
   auto); an old shell or a plain browser says "app update needed"
   honestly — never fake success, never manual typing steps. */
const DNS_HOSTNAME = "one.one.one.one"; // shown in the ask for transparency; never sent to the bridge
let dnsBusy = false;
function dnsBridge() {
  const p = divyaPlugin();
  return p && typeof p.dnsStatus === "function" && typeof p.dnsSet === "function" && typeof p.dnsRestore === "function" ? p : null;
}
function dnsIntent(text) {
  // Local chat intent: must work when the server is UNREACHABLE (that is
  // exactly when DNS help is needed), so chat never needs the network
  // for this. A question about DNS is not an order — an action word is
  // required, and restore words win over set words.
  const x = " " + String(text || "").toLowerCase().replace(/[^a-z\u0c00-\u0c7f\u0900-\u097f]+/g, " ") + " ";
  if (!/\bdns\b/.test(x)) return "";
  if (/\b(auto|restore|remove|off|venakki|venaki|wapas|hatao|band)\b/.test(x)) return "restore";
  if (/\b(set|fix|repair|on|cheyyi|cheyu|chey|cheyandi|saricheyyi|sarichey|marchu|pettu|karo|kar|lagao|thik|theek|problem|raavatledhu|ravatledhu|avvatledhu)\b/.test(x)) return "set";
  return "";
}
function dnsVerified(r, want) {
  if (!r || r.ok !== true || r.verified === false) return false;
  return want === "restore" ? r.state === "auto" : (r.state === "correct" || r.correct === true);
}
function dnsStateLine(st) {
  if (!st) return t("dnsStateUnknown");
  return st.state === "correct" ? t("dnsStateCorrect") : st.state === "auto" ? t("dnsStateAuto")
    : st.state === "off" ? t("dnsStateOff") : st.state === "wrong_hostname" ? t("dnsStateWrong") : t("dnsStateUnknown");
}
async function dnsStatusSafe() {
  const p = dnsBridge(); if (!p) return null;
  try { return await Promise.race([p.dnsStatus(), sleep(8000).then(() => null)]); } catch { return null; }
}
async function refreshDnsRows() {
  const els = $$(".dns-status"); if (!els.length) return;
  if (!dnsBridge()) { els.forEach(e => { e.textContent = t("dnsNeedApp"); }); return; }
  const st = await dnsStatusSafe();
  els.forEach(e => { e.textContent = dnsStateLine(st); });
}
function dnsSay(msg, say, banner) {
  if (banner) { const ds = banner.querySelector(".nb-dns"); if (ds) { ds.hidden = false; ds.textContent = msg; } }
  if (say) say(msg); else toast(msg, true);
}
async function dnsRun(want, say, banner) {
  // Reached ONLY from the Allow tap / voice-yes in askDns().
  const p = dnsBridge();
  if (!p) { dnsSay(t("dnsNeedApp"), say, banner); return; }
  if (dnsBusy) return; dnsBusy = true;
  dnsSay(t("dnsWorking"), null, banner);
  let r = null;
  try {
    const call = want === "restore" ? p.dnsRestore({ consent: true }) : p.dnsSet({ consent: true, checkHealth: true });
    r = await Promise.race([call, sleep(90000).then(() => null)]); // helper + settings-driver routes are bounded shell-side; never hang the UI
  } catch { r = null; }
  dnsBusy = false;
  refreshDnsRows();
  if (!dnsVerified(r, want)) {
    dnsSay(r && r.needsConfirmation ? t("dnsNeedConfirm") : t("dnsFailed"), say, banner);
    return;
  }
  if (want === "restore") { dnsSay(r.route === "already_auto" ? t("dnsAlreadyAuto") : t("dnsRestored"), say, banner); return; }
  // Verified readback. Only now re-probe the server; a correct DNS with
  // a still-unreachable server is said plainly, not dressed as success.
  const ok = await netCheck(true).catch(() => false);
  dnsSay(ok ? (r.route === "already_correct" ? t("dnsAlready") : t("dnsDone")) : t("dnsDoneNoNet"), say, banner);
  if (ok) toast(t("backOnline"), true);
}
async function askDns(want, say, banner) {
  if (!dnsBridge()) { dnsSay(t("dnsNeedApp"), say, banner); return; } // old shell / browser: honest, no manual steps
  const st = await dnsStatusSafe();
  if (st && want === "set" && st.state === "correct") { dnsSay(t("dnsAlready"), say, banner); netCheck(true).catch(() => {}); return; }
  if (st && want === "restore" && st.state === "auto") { dnsSay(t("dnsAlreadyAuto"), say, banner); return; }
  const ask = want === "restore" ? t("dnsRestoreAsk") : t("dnsAsk");
  const go = () => dnsRun(want, say, banner);
  sheet(ask, [{ label: t("allow"), primary: true, fn: go }, { label: t("later") }],
    { text: ask + " " + t("voiceAllowHint"), onYes: go }); // v202: screen Allow + voice Allow, first answer wins
}
/* DNS-CORE-END */
async function retryBanner(rb) {
  // v204: "Try again" runs a real forced reachability probe (not a
  // reload, not a cached answer) and says so while it checks.
  if (rb.disabled) return;
  rb.disabled = true; rb.textContent = t("checking");
  const ok = await netCheck(true);
  rb.disabled = false; rb.textContent = t("retry");
  if (ok) toast(t("backOnline"));
}
document.addEventListener("click", e => {
  const rb = e.target.closest("[data-retry]");
  if (rb) { retryBanner(rb); return; }
  const db = e.target.closest("[data-dns]");
  if (db) { askDns("set", null, db.closest(".net-banner")); return; }
  if (e.target.closest("[data-dns-set]")) { askDns("set"); return; }
  if (e.target.closest("[data-dns-restore]")) askDns("restore");
});
window.addEventListener("online", () => netCheck());

/* ---------- login ---------- */
const AUTH_FORMS = ["pwForm", "suForm", "numForm", "codeForm", "fgForm", "rsForm", "pvForm"];
let authTab = ["pw", "su", "wa"].includes(store.get("authTab", "pw")) ? store.get("authTab", "pw") : "pw"; // R38: a corrupt stored value used to hide every login form + throw on focus
function showForm(id, focus) {
  AUTH_FORMS.forEach(f => $("#" + f).hidden = f !== id); $("#loginErr").textContent = ""; ["#pwErr","#suErr","#fgErr","#rsErr"].forEach(s=>{const e=$(s); if(e) e.textContent="";});
  const tab = { pwForm: "pw", suForm: "su", numForm: "wa", codeForm: "wa" }[id];
  $("#authTabs").hidden = !tab;
  $$("#authTabs button").forEach(b => { const on = b.dataset.v === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
  if (focus) setTimeout(() => { const ae = document.activeElement; if (ae && ae.id !== focus && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return; $("#" + focus)?.focus(); }, 200); /* v143: never steal focus from a field the user already tapped (signup email typing landed in the name box) */
}
function setTab(v, focus = true) { authTab = v; store.set("authTab", v); showForm({ pw: "pwForm", su: "suForm", wa: "numForm" }[v], focus ? { pw: "pwId", su: "suName", wa: "num" }[v] : null); }
$$("#authTabs button").forEach(b => b.onclick = () => setTab(b.dataset.v));
$("#authTabs").addEventListener("keydown", e => { if (!/Arrow(Left|Right)/.test(e.key)) return; const v = ["pw", "su", "wa"], i = v.indexOf(authTab); setTab(v[(i + (e.key === "ArrowRight" ? 1 : 2)) % 3], false); $("#tab-" + authTab).focus(); });
$$(".eye").forEach(b => b.onclick = () => { const i = b.parentElement.querySelector("input"); const show = i.type === "password"; i.type = show ? "text" : "password"; b.setAttribute("aria-pressed", show); });
function showLogin() { $("#main").hidden = true; $("#login").hidden = false; document.body.classList.add("auth-open"); { const te = $("#toast"); if (te) te.classList.remove("show"); const ub = $("#updBanner"); if (ub) ub.hidden = true; } /* v225: a toast/banner left over from the app never follows the user onto login */ $("#bubble").hidden = true; $("#bubblePanel").hidden = true; setTab(authTab, false); vaStop(); setTimeout(() => { const ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return; $({ pw: "#pwId", su: "#suName", wa: "#num" }[authTab]).focus(); }, 300); netCheck(); }
const whoAmI = () => S.number ? "+" + S.number : (S.acct?.email || "");
const normId = v => { v = v.trim(); return v.includes("@") ? v.toLowerCase() : v.replace(/[^\d+]/g, ""); };
function setSession(d) { if (activeServerId() === "primary") { S.token = d.token; store.set("token", S.token); } else saveTokenForActive(d.token); S.number = d.number || S.number || ""; S.acct = d.account || S.acct || null; S.pubid = d.pubid || d.account?.pubid || S.pubid || ""; store.set("pubid", S.pubid); S.waPhone = d.wa_phone || d.account?.wa_phone || S.waPhone || ""; store.set("waPhone", S.waPhone); if (activeServerId() === "primary") { store.set("sessAt", Date.now()); store.set("sessRefreshAt", Date.now()); } try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch {} S.admin = false; adminCheckState = "unknown"; store.set("number", S.number); store.set("acct", S.acct); store.set("admin", false); applyAdmin(); loadServers(); }
/* v218: auth error INSIDE the visible form (loginErr sat below every
   form, off-screen — CircleCI 4 signup failed with no visible reason,
   only a voice toast). Voice-fail toast never covers an auth error. */
function showAuthErr(msg) {
  $("#loginErr").textContent = msg;
  for (const [f,s] of [["pwForm","#pwErr"],["suForm","#suErr"],["fgForm","#fgErr"],["rsForm","#rsErr"]]) {
    const e=$(s); if (e && !$("#"+f).hidden) { e.textContent=msg; e.scrollIntoView({block:"center"}); }
  }
}
async function authCall(btn, path, json, onOk) {
  if (btn.disabled) return null; // v225: click + submit (or a double tap) is ONE request
  showAuthErr(""); btn.disabled = true;
  try { const d = await api(path, { method: "POST", json }); if (!d.ok) { const msg = (d.error || t("netErr")) + (d.tries_left > 0 && d.tries_left < 5 ? t("triesLeft", d.tries_left) : ""); showAuthErr(msg); if (S.vf) speak(msg); return d; } await onOk(d); return d; }
  catch (e) { showAuthErr(e.message === "net" ? errText(e) : t("netErr")); }
  finally { btn.disabled = false; }
}
/* v225: ONE login path, bound to BOTH the button tap and the form
   submit (Enter key). The tap no longer depends on native form
   submission reaching the handler in a WebView, validation errors
   land inside the visible form (not only #loginErr below it), and
   authCall's in-flight guard makes tap+submit a single request. */
function submitPwLogin() {
  if ($("#pwBtn").disabled) return;
  const id = normId($("#pwId").value), pw = $("#pwPass").value;
  if (!id) { showAuthErr(t("needId")); return $("#pwId").focus(); } if (!pw) { showAuthErr(t("needPw")); return $("#pwPass").focus(); }
  authCall($("#pwBtn"), "auth/login", { id, password: pw }, d => { $("#pwPass").value = ""; setSession(d); enter(); });
}
$("#pwForm").onsubmit = e => { e.preventDefault(); submitPwLogin(); };
$("#pwBtn").onclick = e => { e.preventDefault(); submitPwLogin(); };
$("#suForm").onsubmit = e => {
  e.preventDefault();
  const json = { name: $("#suName").value.trim(), email: $("#suEmail").value.trim(), phone: $("#suPhone").value.replace(/[^\d+]/g, ""), password: $("#suPass").value };
  authCall($("#suBtn"), "auth/signup", json, d => {
    $("#suPass").value = ""; setSession(d);
    if (d.phone_status === "sent" || d.phone_status === "cooldown") { $("#pvSent").textContent = t("pvSentTo", "+" + d.account.phone_pending); showForm("pvForm", "pvCode"); return; }
    enter(); if (d.phone_msg) setTimeout(() => sheet(d.phone_msg), 400);
  }).then(d => { if (d && !d.ok && d.field) $("#su" + d.field[0].toUpperCase() + d.field.slice(1))?.focus(); });
};
$("#forgotBtn").onclick = () => { $("#fgId").value = $("#pwId").value; showForm("fgForm", "fgId"); };
$$("[data-back]").forEach(b => b.onclick = () => setTab("pw"));
$("#fgForm").onsubmit = async e => {
  e.preventDefault(); const id = normId($("#fgId").value); const fe = $("#fgErr");
  if (!id) { if (fe) fe.textContent = t("needId"); $("#loginErr").textContent = t("needId"); return $("#fgId").focus(); }
  const btn = $("#fgBtn"); btn.disabled = true; if (fe) fe.textContent = ""; $("#loginErr").textContent = ""; $("#fgWaBtn").hidden = true;
  const fail = m => { if (fe) { fe.textContent = m; fe.scrollIntoView({ block: "nearest" }); } $("#loginErr").textContent = m; if (S.vf) speak(m); };
  const openReset = d => { S.resetId = id; S.resetMode = d.channel === "email" ? "email" : "wa"; $("#rsSent").textContent = S.resetMode === "email" ? t("rsSentEmail", d.to || "") : t("rsSentTo", d.to || ""); showForm("rsForm", "rsCode"); };
  try {
    const d = await api("auth/forgot", { method: "POST", json: { id } });
    if (d.ok) { openReset(d); return; }
    if (d.email_failed && d.wa_available) { fail(d.error || t("netErr")); $("#fgWaBtn").hidden = false; return; }
    fail(d.no_channel ? t("fgNoChannel") : (d.error || t("netErr")));
  } catch (err) { fail(err.message === "net" ? errTitle(err) : t("netErr")); } finally { btn.disabled = false; }
};
$("#fgWaBtn").onclick = async () => {
  const id = normId($("#fgId").value); const fe = $("#fgErr"); const btn = $("#fgWaBtn"); btn.disabled = true;
  try {
    const d = await api("auth/forgot", { method: "POST", json: { id, channel: "wa" } });
    if (d.ok) { S.resetId = id; S.resetMode = "wa"; $("#rsSent").textContent = t("rsSentTo", d.to || ""); showForm("rsForm", "rsCode"); return; }
    if (fe) fe.textContent = d.error || t("netErr");
  } catch (err) { if (fe) fe.textContent = err.message === "net" ? errTitle(err) : t("netErr"); } finally { btn.disabled = false; }
};
$("#rsForm").onsubmit = e => {
  e.preventDefault();
  authCall($("#rsBtn"), S.resetMode === "email" ? "auth/reset-email" : "auth/reset", { id: S.resetId, channel: S.resetMode, code: $("#rsCode").value, password: $("#rsPass").value }, d => { $("#rsPass").value = ""; $("#rsCode").value = ""; setSession(d); enter(); });
};
$("#pvForm").onsubmit = e => {
  e.preventDefault();
  authCall($("#pvBtn"), "account/phone/verify", { code: $("#pvCode").value }, d => { S.number = d.phone; store.set("number", S.number); toast(t("phoneLinked"), true); enter(); });
};
$("#pvSkip").onclick = () => enter();
["#pvCode", "#rsCode", "#lvCode"].forEach(sel => $(sel).addEventListener("input", e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); }));
$("#numForm").onsubmit = async e => {
  e.preventDefault(); const n = $("#num").value.replace(/\D/g, "");
  if (n.length !== 10) { $("#loginErr").textContent = t("need10"); return; }
  $("#numBtn").disabled = true; $("#loginErr").textContent = "";
  try {
    const d = await api("login/start", { method: "POST", json: { number: n } });
    if (!d.ok) { $("#loginErr").textContent = d.error || t("netErr"); return; }
    S.pendingNum = "91" + n; $("#codeSent").textContent = d.sent === false ? t("waitCode") : t("codeSentTo", "91" + n);
    showForm("codeForm", "code");
  } catch (e) { $("#loginErr").textContent = e.message === "net" ? errText(e) : t("netErr"); } finally { $("#numBtn").disabled = false; }
};
$("#code").oninput = e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); if (e.target.value.length === 6) $("#codeForm").requestSubmit(); };
$("#codeForm").onsubmit = async e => {
  e.preventDefault(); $("#codeBtn").disabled = true; $("#loginErr").textContent = "";
  try {
    const d = await api("login/verify", { method: "POST", json: { number: S.pendingNum, code: $("#code").value } });
    if (!d.ok) { $("#loginErr").textContent = d.error || t("netErr"); $("#code").value = ""; return; }
    S.acct = null; setSession(d); enter();
  } catch (e) { $("#loginErr").textContent = e.message === "net" ? errText(e) : t("netErr"); } finally { $("#codeBtn").disabled = false; }
};
$("#changeNum").onclick = () => setTab("wa");
function logout(silent) {
  /* v229: logout is LOCAL and immediate — server call is fire-and-forget,
     and showLogin runs in finally so no throw (api/cache/drawer) can ever
     strand the user on the app screen after tapping Log out. */
  const tok = S.token;
  try {
    S.token = ""; S.number = ""; S.waPhone = ""; S.acct = null; S.admin = false;
    ["token","number","waPhone","acct","admin","tok","chat","sessAt","sessRefreshAt","pubid"].forEach(k => { try { store.del(k); } catch {} });
    try { localStorage.removeItem("dv_toks"); } catch {}
    try { apiCache.clear(); } catch {}
    try { $("#msgs").innerHTML = ""; } catch {}
    try { closeDrawer(); } catch {}
  } finally { showLogin(); }
  if (!silent && tok) { try { api("logout", { method: "POST", json: {}, primary: true, token: tok }).catch(() => {}); } catch {} }
}
/* v229: delegated capture handler — logout works even if a per-button
   onclick binding was lost/overwritten. */
document.addEventListener("click", e => {
  if (e.target.closest && e.target.closest("#profLogout,#drawerLogout,#logout")) { e.preventDefault(); logout(false); }
}, true);

/* ---------- drawer + routing ---------- */
const ROUTES = ["home", "chat", "voice", "connect", "setup", "plan", "download", "settings", "profile", "history", "memory", "admin"];
let cur = "";
function openDrawer() { $("#drawer").classList.add("open"); $("#drawer").inert = false; $("#drawerBg").hidden = false; document.body.classList.add("drawer-open"); $("#menuBtn").setAttribute("aria-expanded", "true"); $("#menuBtn").setAttribute("aria-label", t("closeMenu")); refreshMe(); setTimeout(() => $("#drawer a[aria-current=page]")?.focus() || $("#drawer a")?.focus(), 60); }
function closeDrawer(focusBack) { $("#drawer").classList.remove("open"); $("#drawer").inert = true; $("#drawerBg").hidden = true; document.body.classList.remove("drawer-open"); $("#menuBtn").setAttribute("aria-expanded", "false"); $("#menuBtn").setAttribute("aria-label", t("openMenu")); if (focusBack) $("#menuBtn").focus(); }
$("#menuBtn").onclick = () => $("#drawer").classList.contains("open") ? closeDrawer(true) : openDrawer();
$("#drawerBg").onclick = () => closeDrawer(true);
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (!$("#sheet").hidden) $("#sheet").hidden = true; else if ($("#drawer").classList.contains("open")) closeDrawer(true); } });
$("#drawer").addEventListener("click", e => { if (e.target.closest("a")) closeDrawer(); });
$("#drawerLogout").onclick = () => logout(false);
function setTitle(name) { const s = $("#s-" + name); $("#screen-title").textContent = t(s.dataset.title); document.title = `${t(s.dataset.title)} · Julie`; }
function route() {
  if ($("#main").hidden) return;
  let name = (location.hash.match(/^#\/(\w+)/) || [])[1]; if (name === "create") name = "chat"; if (!ROUTES.includes(name)) name = "home"; if (CHAT_ONLY) name = "chat"; /* v183: bubble webview is chat-only, whatever hash it carries */ /* v145: #/admin always opens the Admin screen; enterAdmin re-checks /me and either shows the keys card (admin) or a clear locked message — never a silent bounce home */
  const first = !cur; if (name === cur) return; cur = name;
  document.body.dataset.screen = name; /* v158: chat gets full-screen floating chrome (no background behind options) */
  $$("#screens .screen").forEach(s => s.classList.toggle("active", s.id === "s-" + name));
  { syncBubble(); renderTabCount(); } /* v156: bubble button visible on main screens (not chat/login) */
  $$("#drawer a[data-r], #tabbar a[data-r]").forEach(a => a.dataset.r === name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  name === "profile" ? $("#avatarBtn").setAttribute("aria-current", "page") : $("#avatarBtn").removeAttribute("aria-current");
  setTitle(name);
  if (!first) { $("#screen-title").focus({ preventScroll: true }); }
  announce(t("screen", t($("#s-" + name).dataset.title)));
  if (S.vf && !first && VA.state !== "speak") speak(t("screen", t($("#s-" + name).dataset.title)));
  if (name === "connect" || name === "settings") loadConnect();
  if (name === "settings" || name === "setup") refreshDnsRows();
  if (name === "home") loadStatus();
  if (name === "profile") { renderProfile(); loadPlan(); loadConnect(); }
  if (name === "memory") loadMemory();
  if (name === "setup") { loadModel(); loadKeys(); loadModelHealth(); loadKaggle(); loadConnect(); loadSetupState(); loadServers(); }
  if (name === "history") loadVideos();
  if (name === "plan" || name === "home") loadPlan();
  if (S.token) loadNotifications();
  if (name === "admin") enterAdmin();
  if (name === "download") renderDownload();
  if (name === "voice") warmVoices();
  if (name === "chat") { scrollDown(); pollSetup(); /* R48: restore the setup mini-box if a setup is running */ }
}
window.addEventListener("hashchange", route);
const go = name => { location.hash = "#/" + name; };

/* ---------- speech locale: SR + TTS language for the current app language ---------- */
const srLang = () => S.lang === "hi" || S.lang === "hi-Latn" ? "hi-IN" : S.lang === "en" ? "en-IN" : "te-IN";
/* VOICEFIX-BEGIN (v177): live-talk language + error helpers (pure, rig-tested).
   Root cause of "voice not working": Romanized Telugu replies were spoken
   with an English voice (only Telugu SCRIPT was detected), recognition
   errors other than mic-denied were swallowed, and live replies waited on
   the async house-voice job whose Audio.play() Android blocks after the
   tap's activation window. Live talk now speaks on-device immediately. */
const TE_WORDS = new Set("cheyyi cheyu cheppu ivvu undhi undi ledhu ledu naaku neeku nenu nuvvu meeru avthundi avuthundi chestha chesthunna sare avunu kaadhu kadhu enti enduku ela ikkada akkada ippudu tarvatha tarwatha kuda ante kaani kani kosam gurinchi ayyindi ayindi vachindi vastundi pothundi chudu vintunna matladu pampu adugu telusu thelusu ardham baaga chaala chala konchem malli inkenti vellu undha leda avvaledu avvaledhu cheyyandi ivvandi chudandi".split(" "));
const TE_STRONG = new Set("cheyyi cheyu cheppu undhi ledhu naaku avthundi sare avunu avvaledu avvaledhu vintunna".split(" "));
const HI_WORDS = new Set("hai nahi karo kya mujhe tum aap chahiye raha rahi hoga bolo suno dekho kaise kahan kab kyun mera bahut thoda phir abhi theek accha samajh batao karna hota hoti sakte sakta karta karti".split(" "));
function detectReplyLang(text, appLang) {
  const t = String(text || "");
  if (/[\u0C00-\u0C7F]/.test(t)) return "te";
  if (/[\u0900-\u097F]/.test(t)) return "hi";
  const words = t.toLowerCase().match(/[a-z]+/g) || [];
  let te = 0, hi = 0;
  for (const w of words) { if (TE_WORDS.has(w)) te += TE_STRONG.has(w) ? 2 : 1; if (HI_WORDS.has(w)) hi += 1; }
  if (te >= 2 && te >= hi) return "te";
  if (te >= 1 && hi === 0 && words.some(w => TE_STRONG.has(w))) return "te"; // v195: "…play cheyu" is a Telugu order even with English nouns around it
  if (hi >= 2 && hi > te) return "hi";
  if (words.length <= 2) return appLang === "hi" || appLang === "hi-Latn" ? "hi" : appLang === "te" ? "te" : "en";
  return "en";
}
function ttsWantFor(lang) {
  return lang === "te" ? ["te-IN", "hi-IN", "en-IN", "en-US"] : lang === "hi" ? ["hi-IN", "en-IN", "en-US"] : ["en-IN", "en-GB", "en-US", "hi-IN"];
}
function srErrorKey(err) {
  switch (String(err || "")) {
    case "not-allowed": case "service-not-allowed": return "micDenied";
    case "network": return "vErrNet";
    case "no-speech": return "vErrNoSpeech";
    case "audio-capture": return "vErrMic";
    case "language-not-supported": return "vErrLang";
    case "aborted": return null; // our own stop — never an error to show
    default: return "vErrGeneric";
  }
}
function extractTranscript(results, from) {
  let fin = "", interim = "";
  for (let i = from || 0; i < (results ? results.length : 0); i++) {
    const r = results[i], txt = r && r[0] ? String(r[0].transcript || "") : "";
    if (r && r.isFinal) fin += txt; else interim = txt;
  }
  return { final: fin.trim(), interim: interim.trim() };
}
function chunkSpeech(text, max) {
  const limit = max || 180, parts = String(text || "").split(/(?<=[.!?।\n])\s+/).filter(x => x.trim());
  const out = []; let cur = "";
  for (const p of parts) {
    if (p.length > limit) { if (cur) { out.push(cur); cur = ""; } for (let i = 0; i < p.length; i += limit) out.push(p.slice(i, i + limit)); continue; }
    if ((cur + " " + p).trim().length > limit) { out.push(cur); cur = p; } else cur = (cur + " " + p).trim();
  }
  if (cur) out.push(cur);
  return out.length ? out : [String(text || "")];
}
/* On-device spoken reply for live talk: immediate, free, language-matched.
   Falls back down the want-list (te-IN -> hi-IN -> en-IN) so a reply is
   spoken by the closest voice instead of failing when te-IN is missing. */
async function speakSystem(clean, pick) {
  if (!("speechSynthesis" in window)) { speak.last = { engine: "none", label: "" }; announceVoiceFail("voiceNoVoice"); return false; }
  const list = await waitVoices();
  if (!list.length) { speak.last = { engine: "none", label: "" }; announceVoiceFail("voiceNoVoice"); return false; }
  const want = ttsWantFor(detectReplyLang(clean, S.lang));
  let v = pickSystemVoice(list, pick, want);
  if (!v) v = list.find(x => String(x.lang || "").replace("_", "-").split("-")[0] === want[0].split("-")[0]) || list[0];
  speak.last = { engine: "system", label: v.name + " (" + v.lang + ")" };
  if (speechSynthesis.speaking || speechSynthesis.pending) { try { speechSynthesis.cancel(); } catch {} await new Promise(r => setTimeout(r, 120)); }
  for (const chunk of chunkSpeech(clean)) {
    const ok = await new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.voice = v; u.lang = v.lang; u.rate = (pick && pick.rate) || 1; u.pitch = (pick && pick.pitch) || 1;
      let done = false; const fin = o => { if (!done) { done = true; resolve(o); } };
      u.onend = () => fin(true); u.onerror = () => fin(false);
      setTimeout(() => fin(false), Math.min(60000, 4000 + chunk.length * 150));
      try { speechSynthesis.speak(u); } catch { fin(false); }
    });
    if (!ok) return false;
  }
  return true;
}
/* VOICEFIX-END */
/* ---------- voices: 20 free voices (10 female + 10 male) ----------
   Per gender: 2 child, 4 teen, 2 adult (30-60), 2 elder (60+). NO robots
   (removed 2026-11-09, Ajju — replaced with 4 extra teen voices).
   EVERY voice has engine:"kokoro" with a UNIQUE Kokoro-82M voice id —
   never reuse one model for two catalog entries (the old am_adam /
   am_michael duplicates made two pairs sound identical). kokoroPitch is
   the playback-rate pitch character (child higher, elder lower);
   kokoroHi is the Hindi voice for Devanagari text (Kokoro has only 2
   Hindi voices per gender, so Hindi replies vary by voice + rate only). */
const VOICES = [
  { id: "house-julie", engine: "house", name: "Julie", gender: "F", age: "adult", pitch: 1, rate: 1 },
  { id: "f-child-chinni", engine: "kokoro", kokoro: "af_sky", kokoroHi: "hf_beta", name: "Chinni", gender: "F", age: "child", pitch: 1.5, rate: 1.15, kokoroPitch: 1.22 },
  { id: "f-child-bunny", engine: "kokoro", kokoro: "af_aoede", kokoroHi: "hf_alpha", name: "Bunny", gender: "F", age: "child", pitch: 1.45, rate: 1.2, kokoroPitch: 1.18 },
  { id: "f-teen-anu", engine: "kokoro", kokoro: "af_sarah", kokoroHi: "hf_alpha", name: "Anu", gender: "F", age: "teen", pitch: 1.25, rate: 1.05, kokoroPitch: 1.08 },
  { id: "f-teen-meera", engine: "kokoro", kokoro: "af_nicole", kokoroHi: "hf_beta", name: "Meera", gender: "F", age: "teen", pitch: 1.2, rate: 1.05, kokoroPitch: 1.05 },
  { id: "f-teen-isha", engine: "kokoro", kokoro: "af_jessica", kokoroHi: "hf_alpha", name: "Isha", gender: "F", age: "teen", pitch: 1.25, rate: 1.05, kokoroPitch: 1.08 },
  { id: "f-teen-tara", engine: "kokoro", kokoro: "af_alloy", kokoroHi: "hf_beta", name: "Tara", gender: "F", age: "teen", pitch: 1.2, rate: 1.05, kokoroPitch: 1.05 },
  { id: "f-adult-priya", engine: "kokoro", kokoro: "af_heart", kokoroHi: "hf_alpha", name: "Priya", gender: "F", age: "adult", pitch: 1.05, rate: 1, kokoroPitch: 1 },
  { id: "f-adult-lakshmi", engine: "kokoro", kokoro: "af_bella", kokoroHi: "hf_beta", name: "Lakshmi", gender: "F", age: "adult", pitch: 0.95, rate: 1, kokoroPitch: 0.97 },
  { id: "f-elder-ammamma", engine: "kokoro", kokoro: "af_kore", kokoroHi: "hf_alpha", name: "Ammamma", gender: "F", age: "elder", pitch: 0.8, rate: 0.9, kokoroPitch: 0.88 },
  { id: "f-elder-bamma", engine: "kokoro", kokoro: "af_river", kokoroHi: "hf_beta", name: "Bamma", gender: "F", age: "elder", pitch: 0.85, rate: 0.9, kokoroPitch: 0.92 },
  { id: "m-child-chintu", engine: "kokoro", kokoro: "am_puck", kokoroHi: "hm_psi", name: "Chintu", gender: "M", age: "child", pitch: 1.5, rate: 1.15, kokoroPitch: 1.22 },
  { id: "m-child-bunty", engine: "kokoro", kokoro: "am_eric", kokoroHi: "hm_omega", name: "Bunty", gender: "M", age: "child", pitch: 1.45, rate: 1.2, kokoroPitch: 1.18 },
  { id: "m-teen-arjun", engine: "kokoro", kokoro: "am_adam", kokoroHi: "hm_omega", name: "Arjun", gender: "M", age: "teen", pitch: 1.25, rate: 1.05, kokoroPitch: 1.08 },
  { id: "m-teen-rahul", engine: "kokoro", kokoro: "am_michael", kokoroHi: "hm_psi", name: "Rahul", gender: "M", age: "teen", pitch: 1.2, rate: 1.05, kokoroPitch: 1.05 },
  { id: "m-teen-vikram", engine: "kokoro", kokoro: "am_liam", kokoroHi: "hm_omega", name: "Vikram", gender: "M", age: "teen", pitch: 1.25, rate: 1.05, kokoroPitch: 1.08 },
  { id: "m-teen-kabir", engine: "kokoro", kokoro: "am_fenrir", kokoroHi: "hm_psi", name: "Kabir", gender: "M", age: "teen", pitch: 1.2, rate: 1.05, kokoroPitch: 1.05 },
  { id: "m-adult-ravi", engine: "kokoro", kokoro: "am_onyx", kokoroHi: "hm_omega", name: "Ravi", gender: "M", age: "adult", pitch: 0.95, rate: 1, kokoroPitch: 1 },
  { id: "m-adult-kiran", engine: "kokoro", kokoro: "am_santa", kokoroHi: "hm_psi", name: "Kiran", gender: "M", age: "adult", pitch: 0.9, rate: 1, kokoroPitch: 0.97 },
  { id: "m-elder-tatayya", engine: "kokoro", kokoro: "bm_george", kokoroHi: "hm_omega", name: "Tatayya", gender: "M", age: "elder", pitch: 0.75, rate: 0.85, kokoroPitch: 0.88 },
  { id: "m-elder-pedda", engine: "kokoro", kokoro: "bm_lewis", kokoroHi: "hm_psi", name: "Pedda Nanna", gender: "M", age: "elder", pitch: 0.8, rate: 0.9, kokoroPitch: 0.92 },
];
const voiceById = id => VOICES.find(v => v.id === id) || VOICES.find(v => v.id === "house-julie");
/* v172 (Ajju 2026-12-05): a boy's name/person must never get a girl
   voice (and vice versa). The old system fallback treated every
   "Google" voice as female, so on Google-voice phones a male pick
   fell back to the whole language pool and could land on a female
   voice; the lecture fallback ignored gender entirely. One shared
   picker now classifies system voices by explicit gender tokens and
   known voice names only — "Google" alone is unknown, never female.
   Pool order: known same-gender, then unknown; a known opposite-
   gender voice is never used while any same/unknown voice exists. */
const SYS_FEMALE_NAMES = ["heera", "veena", "neerja", "swara", "kalpana", "zira", "samantha", "aria", "jenny", "ava", "shruti", "pallavi", "ananya", "priya", "kavya", "aditi", "sara", "sarah", "emma", "zira"];
const SYS_MALE_NAMES = ["ravi", "prabhat", "madhur", "mohan", "christopher", "eric", "guy", "david", "daniel", "alex", "fred", "rishi", "andrew", "brian", "valluvar", "george", "ryan", "thomas"];
function systemVoiceGender(name) {
  const n = " " + String(name || "").toLowerCase().replace(/[^a-z]+/g, " ").trim() + " ";
  if (/\b(female|woman|girl)\b/.test(n)) return "F";
  if (/\b(male|man|boy)\b/.test(n)) return "M";
  if (n.includes(" google us english ")) return "F"; // Chrome's default US voice is female; bare "Google" stays unknown
  if (SYS_FEMALE_NAMES.some(x => n.includes(" " + x + " "))) return "F";
  if (SYS_MALE_NAMES.some(x => n.includes(" " + x + " "))) return "M";
  return "";
}
function pickSystemVoice(list, pick, want) {
  const gender = pick && pick.gender === "M" ? "M" : "F";
  const norm = v => String(v.lang || "").replace("_", "-");
  const spread = pool => {
    const group = VOICES.filter(v => v.gender === gender);
    const gi = Math.max(0, group.findIndex(v => pick && v.id === pick.id));
    return pool[gi % pool.length];
  };
  for (const l of want) {
    const c = list.filter(x => norm(x) === l);
    if (!c.length) continue;
    const same = c.filter(x => systemVoiceGender(x.name) === gender);
    if (same.length) return spread(same);
    const unknown = c.filter(x => !systemVoiceGender(x.name));
    if (unknown.length) return spread(unknown);
  }
  for (const l of want) {
    const base = l.split("-")[0];
    const c = list.filter(x => norm(x).split("-")[0] === base);
    if (!c.length) continue;
    const same = c.filter(x => systemVoiceGender(x.name) === gender);
    if (same.length) return spread(same);
    const unknown = c.filter(x => !systemVoiceGender(x.name));
    if (unknown.length) return spread(unknown);
  }
  return null;
}
/* v172: lecture speaking settings measured from Ajju's Divi sample
   (59.6 s): speech bursts ~1.0 s, phrase pauses median 0.34 s,
   sentence pauses ~0.52 s, step pauses ~0.65 s, clean pauses
   (interior RMS about -57 dB, peak -1.8 dB — no robotic noise).
   The phone fallback speaks phrase by phrase with these pauses;
   the Divi route gets the same plan as punctuation (head sentence,
   comma phrases, closing sentence). Emphasis = key word/number
   phrases spoken a touch slower with a small pitch lift — never
   extreme pitch, which sounds robotic. */
const LECTURE_VOICE_SETTINGS = { phrasePauseMs: 340, sentencePauseMs: 520, stepPauseMs: 650, rate: 0.97, emphasisRate: 0.94, emphasisPitch: 1.02 };
function lecturerPick(pick) {
  const p = pick || voiceById(S.voiceId);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  return { ...p, rate: clamp((p.rate || 1) * LECTURE_VOICE_SETTINGS.rate, 0.82, 1.05), pitch: clamp(p.pitch || 1, 0.85, 1.15), kokoroPitch: clamp(p.kokoroPitch || 1, 0.9, 1.1) };
}
const ageLabel = a => t({ child: "vChild", teen: "vTeen", adult: "vAdult", elder: "vElder" }[a]);
function showVoiceName() { $$(".voiceName").forEach(e => e.textContent = voiceById(S.voiceId).name); }
/* Picker status line: Kokoro load state, so a silent voice is never a mystery. */
function voiceStatusText() {
  // v49: the DEFAULT (house) voice is the locked GitHub voice-engine voice —
  // it does not depend on the in-browser Kokoro download at all, so a Kokoro
  // failure must never present as "voices failed" for the default voice.
  if (voiceById(S.voiceId).engine === "house") return t("voiceHouseNote");
  const st = typeof kokoroStatus === "function" ? kokoroStatus() : { state: "unknown" };
  if (st.state === "ready") return t("voiceReady");
  if (st.state === "failed") return t("voiceLoadFail");
  if (st.state === "loading") return t("voiceLoading") + (st.progress ? " " + st.progress + "%" : "");
  return t("voiceLoading");
}
function renderVoiceList() {
  const el = $("#voiceList"); if (!el) return;
  // v39 (D7): the voice name stays on ONE line (nowrap + ellipsis) so a
  // label never wraps mid-phrase ("Arjun ·" / "Teenage"); the warning lines
  // get .voice-note so they wrap fully instead of clipping at the edge.
  const group = g => `<h3 class="h3">${g === "F" ? t("vFemale") : t("vMale")}</h3>` + VOICES.filter(v => v.gender === g).map(v => `<div class="row voice-row"><button class="btn voice-btn" data-vid="${v.id}"><span class="voice-label">${v.name} · <span class="muted small">${ageLabel(v.age)}</span>${S.voiceId === v.id ? " ✓" : ""}</span>${v.engine === "house" ? `<span class="voice-house">Default</span>` : ""}</button><button class="btn secondary voice-sample" data-play="${v.id}" aria-label="Sample">▶</button></div>`).join("");
  const kst = typeof kokoroStatus === "function" ? kokoroStatus() : { state: "unknown" };
  el.innerHTML = `<p class="muted small voice-note" id="voiceStatus">${voiceStatusText()}</p>` +
    // v37: when Kokoro failed, say so and offer a retry — the old list just
    // sat there while every sample silently played the one phone voice.
    // v39: append the REAL reason (kokoroStatus().short) so a failure is
    // diagnosable instead of the generic "check your internet".
    (kst.state === "failed" ? `<button class="btn secondary" id="voiceRetry" type="button">${esc(t("voiceRetry"))}</button><p class="muted small voice-note">${esc(t("voiceRetryNote"))}${kst.short ? " " + esc(kst.short) + "." : ""}</p>` : "") +
    group("F") + group("M");
  const retry = $("#voiceRetry");
  if (retry) retry.onclick = () => {
    if (typeof kokoroRetry === "function") kokoroRetry();
    retry.disabled = true; retry.textContent = t("voiceLoading");
    warmVoices(); renderVoiceList();
  };
  refreshVoiceStatus(); // status line only — never rebuild the list while loading (taps were swallowed by the rebuild)
}
/* R38: while Kokoro loads, refresh ONLY the status line text every 3s. The old
   code re-rendered the whole voice list, rebuilding the buttons under the user's
   finger mid-tap. Stops by itself once the model is ready/failed or the list closes. */
function refreshVoiceStatus() {
  const st = $("#voiceStatus"); if (!st || $("#voiceList").hidden) return;
  st.textContent = voiceStatusText();
  if (typeof kokoroStatus === "function" && kokoroStatus().state === "loading") {
    clearTimeout(refreshVoiceStatus._t); refreshVoiceStatus._t = setTimeout(refreshVoiceStatus, 3000);
  }
}

/* ---------- speech out ----------
   Kokoro (real audio playback) is the PRIMARY path for ALL 20 voices.
   The phone's system TTS is only an ANNOUNCED fallback: if Kokoro cannot
   load, the UI says so (toast + picker status) instead of silently falling
   back to a system voice that may itself be silent (empty getVoices() on
   Android / Capacitor WebView) — that silent fallthrough is why voices
   "didn't play at all". */
let voices = []; const loadVoices = () => voices = speechSynthesis?.getVoices() || [];
if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
/* Wait for the system voice list to populate (Android often returns [] on
   first call, and voiceschanged may fire late or never in a WebView). */
function waitVoices(ms = 2000) {
  return new Promise(res => {
    if (!("speechSynthesis" in window)) return res([]);
    if (speechSynthesis.getVoices().length) { loadVoices(); return res(voices); }
    let done = false; const fin = () => { if (!done) { done = true; loadVoices(); res(voices); } };
    const prev = speechSynthesis.onvoiceschanged;
    speechSynthesis.onvoiceschanged = () => { loadVoices(); if (prev) prev(); fin(); };
    setTimeout(fin, ms);
  });
}
/* Toast that never speaks (speak() uses it for its own failures — a speaking
   toast there would recurse forever). */
function toastPlain(msg) { const e = $("#toast"); if (!e || authOpen()) return; /* v225: voice/Kokoro failures never cover login */ e.textContent = msg; e.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("show"), 4000); }
// v155 (Ajju screenshot): a voice failure inside chat is a normal
// in-chat message in the chat's own language — never an English
// popup covering the conversation.
function chatVoiceText(key) {
  const users = $$("#msgs .msg.user");
  const last = users.length ? String(users[users.length - 1].dataset.text || "") : "";
  const te = /\b(cheyu|cheyyi|ivvu|ayindha|naaku|undhi|ledhu|avvaledhu|cheppu)\b/i.test(last);
  return te && I18N.te && I18N.te[key] ? I18N.te[key] : t(key);
}
let _voiceFailToastAt = 0;
function announceVoiceFail(key) {
  if (!$("#login")?.hidden) return; // v218: auth error stays the only message on login/signup
  const now = Date.now(); if (now - _voiceFailToastAt < 30000) return; _voiceFailToastAt = now;
  if (cur === "chat") bubble("bot", chatVoiceText(key)); else toastPlain(t(key));
  const st = $("#voiceStatus"); if (st) st.textContent = t(key);
}
/* v37: what actually played last — { engine: "kokoro" | "system" | "none", label }.
   The voice picker reads speak.last so a sample never pretends to be the
   selected Kokoro voice when the phone system voice played instead. */
/* v49: the house voice's picker sample is the voice engine's OWN approved
   recording (voice/samples/english-approved.mp3 in julie-ai-voice-engine),
   shipped byte-identical as a static app asset — never re-synthesized. */
/* v50 (V1/V3): bundled samples play DIRECTLY. The Audio element is created
   and play() is called synchronously inside the tap handler — no await, no
   engine detour, no Kokoro gate — so Android's user-activation window can
   never reject it (the old async chain could die silently on a real phone
   while headless Chromium, which ignores activation, played it fine). One
   shared element: a new tap stops the previous sample first. */
let sampleAudio = null;
function playAudioFile(url) {
  try {
    if (sampleAudio) { try { sampleAudio.pause(); } catch {} }
    const a = new Audio(url); sampleAudio = a;
    const p = a.play();
    return new Promise(resolve => {
      let started = false;
      a.onplaying = () => { started = true; };
      a.onended = () => resolve(true);
      a.onerror = () => resolve(false);
      if (p && p.catch) p.catch(() => resolve(false));
      setTimeout(() => { if (!started && a.readyState < 2) resolve(false); }, 5000);
    });
  } catch { return Promise.resolve(false); }
}
function playHouseSample() { return playAudioFile("house-sample-en.mp3"); }
/* v50 (V3a): every Kokoro picker voice has a pre-rendered TRUE-voice sample
   bundled with the app (voice-samples/<id>.mp3, rendered once with the same
   Kokoro model + voice + rate + pitch the live engine uses) — the sample
   plays with ZERO model download, on any network. */
function playVoiceSample(id) { return playAudioFile("voice-sample-" + id + ".mp3"); }
function speak(text, ov, opts) {
  return new Promise(async res => {
    const fin = ok => res(!!ok);
    const clean = String(text || "").replace(/https?:\/\/\S+/g, "").replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, "").replace(/[✓•…]/g, " ").trim(); if (!clean) return fin(true);
    const pick = ov || voiceById(S.voiceId);
    // v177: LIVE talk (voice assistant, voice-first chat) speaks on-device
    // at once. The house route below is an async job (poll up to 5 min,
    // then Audio.play() outside the tap's activation window — Android
    // blocks it), so live replies never actually sounded. House/Kokoro
    // stay for previews and async voice-overs (lecture board path).
    if (!(opts && opts.preview)) { const okL = await speakSystem(clean, pick); return fin(okL); }
    // v49: HOUSE voice (the default) — the locked GitHub voice-engine voice
    // (Chatterbox clone, voice/settings.json, zero changes). Live synthesis
    // goes through the Worker engine route ONLY; if that route is down the
    // app says so in one line — it NEVER quietly substitutes Kokoro or the
    // phone system voice for the house voice.
    if (pick.engine === "house") {
      try {
        // v50 (V4): ASYNC route — the Worker charges tokens, dispatches the
        // voice workflow (locked engine on the Actions runner) and returns
        // a job id; we poll voice/status and play voice/audio when it
        // lands. The text reply is already on screen; the voice state line
        // says the voice is being made. Any failure is announced in one
        // line — NEVER a silent swap to Kokoro or the phone voice.
        const r = await api("voice/speak", { method: "POST", json: { text: clean, voice: "house" } });
        if (r && r.ok && r.job) {
          try { setVState("making"); } catch {}
          const deadline = Date.now() + 300000;
          while (Date.now() < deadline) {
            await new Promise(r2 => setTimeout(r2, 4000));
            const st = await api("voice/status?job=" + encodeURIComponent(r.job)).catch(() => null);
            if (st && st.state === "done") {
              const au = await api("voice/audio?job=" + encodeURIComponent(r.job)).catch(() => null);
              if (au && au.audio) {
                const a = new Audio("data:audio/mpeg;base64," + au.audio);
                await new Promise((resolve, reject) => { a.onended = resolve; a.onerror = reject; a.play().catch(reject); });
                speak.last = { engine: "house", label: pick.name }; return fin(true);
              }
              break;
            }
            if (st && st.state === "failed") break;
          }
        }
        throw new Error((r && r.error) || "house_unavailable");
      } catch (e) { speak.last = { engine: "house-down", label: "" }; announceVoiceFail("voiceHouseDown"); return fin(false); }
    }
    // Previews may wait longer for the model (opts.waitMs); replies keep the
    // 25s default so a slow download never stalls a voice reply for minutes.
    const waitMs = (opts && opts.waitMs) || 25000;
    const setLast = (engine, label) => { speak.last = { engine, label: label || "" }; };
    // Primary: Kokoro. Wait for an in-flight model load (shared promise), but
    // never hang forever — waitMs, then fail honestly.
    if (pick.engine === "kokoro" && typeof kokoroPlay === "function") {
      try {
        await Promise.race([kokoroPlay(clean, pick), new Promise((_, rej) => setTimeout(() => rej(new Error("kokoro timeout")), waitMs))]);
        setLast("kokoro", pick.name + " · " + (typeof kokoroVoiceFor === "function" ? kokoroVoiceFor(pick, clean) : (pick.kokoro || "")));
        return fin(true);
      } catch (e) {
        announceVoiceFail("voiceLoadFail");
        // fall through to the system voice — announced, not silent
      }
    } else if (pick.engine === "kokoro") {
      announceVoiceFail("voiceLoadFail"); // voices-kokoro.js itself failed to load
    }
    // Fallback: system TTS — only if a real voice exists. Never speak into the void.
    if (!("speechSynthesis" in window)) { setLast("none"); announceVoiceFail("voiceNoVoice"); return fin(false); }
    const list = await waitVoices();
    const want = ttsWantFor(detectReplyLang(clean, S.lang)); // v177: Romanized Telugu counts as Telugu
    if (!list.length) { setLast("none"); announceVoiceFail("voiceNoVoice"); return fin(false); }
    const u = new SpeechSynthesisUtterance(clean);
    // v172: shared gender-correct picker — a boy name never lands on
    // a known girl voice (the old "google = female" regex did that).
    let v = pickSystemVoice(list, pick, want);
    if (!v) v = list[0]; // v177: closest available voice beats silence
    u.voice = v; u.lang = v.lang; setLast("system", v.name + " (" + v.lang + ")");
    u.rate = pick.rate; u.pitch = pick.pitch;
    let done = false; const done1 = ok => { if (!done) { done = true; fin(ok); } };
    u.onend = () => done1(true); u.onerror = () => done1(false);
    setTimeout(() => done1(false), Math.min(30000, 1500 + clean.length * 90));
    // Android race: cancel() right before speak() can cancel the new utterance
    // too — only cancel when something is actually speaking, and wait for it.
    if (speechSynthesis.speaking || speechSynthesis.pending) { try { speechSynthesis.cancel(); } catch {} await new Promise(r => setTimeout(r, 120)); }
    try { speechSynthesis.speak(u); } catch { done1(false); }
  });
}
speak.last = { engine: "none", label: "" };
/* Warm the Kokoro model in the background (after login) so the first voice
   reply doesn't wait on a ~90 MB download; the picker status line shows the
   real state. Fire-and-forget — failures surface via the status line. */
function warmVoices() {
  if (voiceById(S.voiceId).engine !== "kokoro" && $("#voiceList")?.hidden !== false) return; // v220: ~90 MB model never loads at app start / for the house voice
  if (typeof kokoroWarm === "function") {
    kokoroWarm().then(() => { const st = $("#voiceStatus"); if (st && !$("#voiceList").hidden) renderVoiceList(); }).catch(() => { /* v50 (SELF-FOUND): a failed warm-up must not surface as an unhandled rejection — the picker already shows the honest load state */ })
      .catch(() => { const st = $("#voiceStatus"); if (st && !$("#voiceList").hidden) renderVoiceList(); });
  }
}
/* ---------- voice picker UI (Settings) ---------- */
const voiceListEl = () => $("#voiceList");
$("#voiceRow") && ($("#voiceRow").onclick = () => { const el = voiceListEl(); if (!el) return; el.hidden = !el.hidden; renderVoiceList(); if (!el.hidden) warmVoices(); });
voiceListEl() && voiceListEl().addEventListener("click", async e => {
  const play = e.target.closest("[data-play]");
  // v24: the Sample button must show it is playing, and say so plainly when
  // it cannot play (the test saw a silent tap with no feedback at all).
  if (play) {
    const label = play.textContent; play.textContent = "⏸"; play.disabled = true;
    // v49: the house voice sample is the engine's approved recording itself.
    if (voiceById(play.dataset.play).engine === "house") {
      const okH = await playHouseSample();
      play.textContent = label; play.disabled = false;
      speak.last = { engine: okH ? "house" : "none", label: "" };
      if (!okH) announceVoiceFail("voiceHouseDown");
      return;
    }
    // v50 (V3a): the bundled TRUE-voice sample plays first — instant, no
    // 90 MB download, and it IS the selected voice (never the phone voice
    // wearing its name). Only if the file itself cannot play do we fall
    // through to the live-engine path below.
    const okS = await playVoiceSample(play.dataset.play);
    if (okS) { play.textContent = label; play.disabled = false; speak.last = { engine: "sample", label: voiceById(play.dataset.play).name }; return; }
    // v37: previews wait for the real Kokoro model — the first download is
    // ~90 MB and can take over a minute on mobile data, and the old 25s
    // timeout fell back to the single phone voice mid-download. If the phone
    // voice still plays, the toast names it instead of pretending it is the
    // selected voice.
    const ok = await speak(t("voiceSample"), voiceById(play.dataset.play), { waitMs: 120000, preview: true });
    play.textContent = label; play.disabled = false;
    const last = speak.last || {};
    if (!ok) toast(t(last.engine === "none" ? "voiceNoVoice" : "voiceLoadFail"), true);
    else if (last.engine === "system") toast(t("voicePlayedSystem", last.label || ""), true);
    return;
  }
  const sel = e.target.closest("[data-vid]");
  if (sel) {
    S.voiceId = sel.dataset.vid; store.set("voiceId", S.voiceId); showVoiceName(); renderVoiceList();
    if (voiceById(S.voiceId).engine === "house") { const okH = await playHouseSample(); if (!okH) announceVoiceFail("voiceHouseDown"); return; }
    const okSv = await playVoiceSample(S.voiceId);
    if (okSv) { speak.last = { engine: "sample", label: voiceById(S.voiceId).name }; return; }
    const ok = await speak(t("voiceSample"), undefined, { waitMs: 120000, preview: true });
    const last = speak.last || {};
    if (!ok) toast(t(last.engine === "none" ? "voiceNoVoice" : "voiceLoadFail"), true);
    else if (last.engine === "system") toast(t("voicePlayedSystem", last.label || ""), true);
  }
});
function chime(up = true) {
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; chime.c = chime.c || new C(); const c = chime.c; const n = c.currentTime;
    [[up ? 660 : 880, 0], [up ? 990 : 590, .11]].forEach(([f, d]) => { const o = c.createOscillator(), g = c.createGain(); o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0, n + d); g.gain.linearRampToValueAtTime(.18, n + d + .02); g.gain.exponentialRampToValueAtTime(.001, n + d + .22); o.connect(g).connect(c.destination); o.start(n + d); o.stop(n + d + .25); });
  } catch {}
}

/* ---------- contacts (local only) + actions ---------- */
const contacts = () => store.get("contacts", {});
function findContact(name) { if (!name) return ""; const c = contacts(); const k = name.toLowerCase().trim(); if (c[k]) return c[k]; const hit = Object.keys(c).find(x => x.includes(k) || k.includes(x)); return hit ? c[hit] : ""; }
function saveContact(name, num) { const c = contacts(); c[name.toLowerCase().trim()] = num; store.set("contacts", c); }
function normNum(s) { const d = String(s || "").replace(/\D/g, ""); if (d.length < 7) return ""; return d.length === 10 ? "91" + d : d; }
function localCommand(text) {
  let m = text.match(/^(?:save|సేవ్)\s+(.+?)\s+(?:number\s+|నంబర్\s+)?(\+?[\d\s-]{10,})\s*(?:save\s*(?:cheyyi|chey)?)?$/i) || text.match(/^(.+?)\s+number\s+(\+?[\d\s-]{10,})\s+save\s*(?:cheyyi|chey)?$/i);
  if (m) { const n = normNum(m[2]); if (n) { saveContact(m[1], n); return { reply: t("saved", m[1], n) }; } }
  if (pendingContact && /\d{10}/.test(text.replace(/\D/g, ""))) { const n = normNum(text); const p = pendingContact; pendingContact = null; saveContact(p.name, n); return { reply: t("saved", p.name, n), action: { ...p.action, number: n } }; }
  return null;
}
let pendingContact = null;
/* R28+R33: openUrl returns what ACTUALLY happened — never claim an open that did not happen.
   "opened" = new tab opened (https); "navigated" = left Julie for the dialer (tel:);
   "blocked" = browser blocked the popup, nothing opened; "off" = auto-open disabled.
   Intent URLs are APP-FIRST: the native app opens when installed; the browser
   fallback (S.browser_fallback_url) fires ONLY when the app is missing. openIntent
   detects the outcome instead of guessing it:
   - window.open returns null + page hides within 1.5s => the app took over ("app")
   - window.open returns a window that closes quickly => transient tab, app opened ("app")
   - window.open returns a window that stays open => fallback tab in the browser ("browser")
   - window.open returns null + page stays visible => popup blocked; last resort is a
     same-tab intent navigation — if the app opens, visibility fires ("app"); if the
     fallback opens, this tab is replaced by the browser page and no reply is ever
     shown, so no false claim is possible. */
async function openUrl(url) {
  if (store.get("noauto", false)) return "off";
  if (/^tel:/.test(url)) { location.href = url; return "navigated"; }
  if (/^intent:/.test(url)) {
    // 2026-12-06: with the Android shell present, fire the intent through
    // DivyaPlugin.openUrl (a real startActivity) instead of relying on
    // window.open inside the WebView, which Capacitor does not route to
    // shouldOverrideUrlLoading — that silent path opened the browser.
    // The plugin reports the real target ("app" | "browser"); older shells
    // return only {opened}, which for an intent URL means the app fired.
    const p = divyaPlugin();
    if (p && p.openUrl) {
      try {
        const r = await p.openUrl({ url });
        if (r && r.opened) return r.target === "browser" ? "browser" : "app";
        return "blocked";
      } catch { return "blocked"; }
    }
    return openIntent(url); // browser PWA: Promise<"app"|"browser"|"blocked">
  }
  let w = null;
  try { w = window.open(url, "_blank", "noopener"); } catch {}
  if (w) return "opened";
  return "blocked"; // do NOT navigate away; the reply shows a tap-to-open link instead
}
function openIntent(url) {
  return new Promise(res => {
    let done = false;
    const finish = r => { if (done) return; done = true; document.removeEventListener("visibilitychange", onVis); res(r); };
    const onVis = () => { if (document.hidden) finish("app"); };
    document.addEventListener("visibilitychange", onVis);
    let w = null;
    try { w = window.open(url, "_blank", "noopener"); } catch {}
    if (!w) {
      if (document.hidden) return finish("app");
      setTimeout(() => {
        if (document.hidden) return finish("app");
        location.href = url; // last resort: same-tab intent (popup blockers do not stop it)
        setTimeout(() => finish("blocked"), 1200);
      }, 1500);
      return;
    }
    const t0 = Date.now();
    const iv = setInterval(() => {
      let closed = false;
      try { closed = w.closed; } catch { closed = true; }
      if (closed) { clearInterval(iv); finish("app"); }
      else if (Date.now() - t0 > 1500) { clearInterval(iv); finish("browser"); }
    }, 150);
  });
}
function openSay(host, r) { return r === "opened" ? t("openedTab", host) : r === "navigated" ? t("openedApp", host) : r === "off" ? t("openOff", host) : t("openBlocked", host); }
function ytUrl(q) { const web = "https://www.youtube.com/results?search_query=" + encodeURIComponent(q); return isAndroid ? `intent://www.youtube.com/results?search_query=${encodeURIComponent(q)}#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${encodeURIComponent(web)};end` : web; }
// v124: a resolved watch URL opens the VIDEO in the YouTube app (autoplays
// there); the search-page URL never plays anything.
function ytVideoId(u) { const m = String(u || "").match(/(?:watch\?v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : ""; }
function ytWatchUrl(vid) { const web = "https://www.youtube.com/watch?v=" + vid; return isAndroid ? `intent://www.youtube.com/watch?v=${vid}#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${encodeURIComponent(web)};end` : web; }
// R32: plain "open YouTube" uses the same app intent as play — the YouTube app, not the browser.
function ytAppUrl() { const web = "https://www.youtube.com"; return isAndroid ? `intent://www.youtube.com/#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${encodeURIComponent(web)};end` : web; }
function openYTSay(r) { if (r === "app") return t("openYTApp"); if (r === "browser") return t("ytNoApp"); if (r === "blocked") return t("openBlocked"); if (r === "off") return t("openOff"); return t("ytOpening"); }
// R33: WhatsApp gets the same app-first treatment — native app when installed,
// browser (wa.me) only when the app is missing.
function waIntentUrl(num, text) { const web = `https://wa.me/${num}?text=${encodeURIComponent(text || "")}`; return isAndroid ? `intent://wa.me/${num}?text=${encodeURIComponent(text || "")}#Intent;scheme=https;package=com.whatsapp;S.browser_fallback_url=${encodeURIComponent(web)};end` : web; }
function openWaSay(r) { if (r === "app") return t("waApp"); if (r === "browser") return t("waNoApp"); if (r === "blocked") return t("openBlocked"); if (r === "off") return t("openOff"); return t("waOpening"); }
function calUrl(at, text) { const f = d => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); return "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text, dates: `${f(at)}/${f(at + 15 * 60000)}`, details: "Julie reminder" }); }
/* returns {buttons, auto(), say} ; buttons rendered as links/buttons for screen readers */
/* v183 routing rule: a missing app falls back to its website. */
function appFallbackUrl(name) {
  const n = String(name || "").toLowerCase();
  const SITES = { instagram: "https://www.instagram.com/", youtube: "https://www.youtube.com/", whatsapp: "https://web.whatsapp.com/", telegram: "https://web.telegram.org/", facebook: "https://www.facebook.com/", spotify: "https://open.spotify.com/", gmail: "https://mail.google.com/", twitter: "https://x.com/", maps: "https://maps.google.com/" };
  for (const k of Object.keys(SITES)) if (n.includes(k)) return SITES[k];
  return "https://www.google.com/search?q=" + encodeURIComponent(String(name || "") + " app");
}
function planAction(a) {
  const out = { buttons: [], auto: null, say: "" };
  if (!a) return out;
  if (a.type === "call") {
    const num = a.number || findContact(a.name); const who = a.name || ("+" + num);
    if (num) { out.buttons.push({ label: t("callBtn", who), href: "tel:+" + num }); out.auto = () => openUrl("tel:+" + num); }
    else { pendingContact = { name: a.name, action: a }; out.say = t("noNumber", a.name); addContactButtons(out, a); }
  } else if (a.type === "whatsapp") {
    if (a.sent) { /* v88 (H5): already sent from Julie's own number — the reply text is the confirmation; NO wa.me button, NO auto-open. */ }
    else {
      const num = a.number || findContact(a.name); const url = num ? waIntentUrl(num, a.text) : `https://wa.me/?text=${encodeURIComponent(a.text || "")}`;
      out.buttons.push({ label: t("waBtn"), href: url }); out.auto = async () => { const r = await openUrl(url); out.say = num ? openWaSay(r) : openSay("WhatsApp", r);
        // v178: a wa.me open only TYPES the message — it never sends.
        // With the shell present, ask its accessibility service to tap
        // Send and VERIFY (composer cleared / new bubble); claim sent
        // only on that verified result, otherwise say so honestly.
        const p = divyaPlugin();
        if (num && a.text && p && p.phoneControl) {
          try { await new Promise(res => setTimeout(res, 1500)); await phoneTaskLease("WhatsApp message", ["com.whatsapp"], "user-chat", 100, "main"); const sr = await phoneCtl("send", "", "user-chat", 100); await phoneTaskDone(!!(sr && sr.ok), sr && sr.ok ? t("waSent") : t("waReady"), "user-chat", 100); out.say = sr && sr.ok ? t("waSent") : t("waReady"); }
          catch { out.say = t("waReady"); }
        } else if (num && a.text) out.say = t("waReady");
      };
      if (!num && a.name) addContactButtons(out, a, true);
    }
  } else if (a.type === "open") { const host = new URL(a.url).hostname.replace(/^www\./, ""); const isYT = /^youtube\.com$/.test(host); const href = isYT ? ytAppUrl() : a.url; const isSignin = /accounts\.google\.com/.test(a.url) || /\/signin|\/login/.test(a.url); out.buttons.push({ label: isSignin ? t("setupOpen") : t("openBtn", host), href }); out.auto = async () => { const r = await openUrl(href); out.say = isYT ? openYTSay(r) : openSay(host, r); }; }
  else if (a.type === "play") { const vid = a.videoId || ytVideoId(a.url); const u = vid ? ytWatchUrl(vid) : ytUrl(a.query || ""); out.buttons.push({ label: t("playBtn"), href: u }); out.auto = async () => { const p = divyaPlugin(); if (p && p.phoneControl) { try { await phoneTaskLease("YouTube play", ["com.google.android.youtube"], "user-chat", 100, "main"); const r = await phoneCtl("yt_play", JSON.stringify(vid ? { url: u } : { query: a.query || "" }), "user-chat", 100); await phoneTaskDone(!!(r && r.ok), (r && r.say) || "", "user-chat", 100); out.say = r && r.ok ? ((r.say || "Video play avuthondi ✓") + " — YouTube app lone, .com kaadhu") : ((r && r.say) || t("phoneFail")); if (!(r && r.ok)) out.blockedKey = "phoneFail"; return; } catch { out.blockedKey = "phoneFail"; out.say = t("phoneFail"); return; } } const r = await openUrl(u); out.say = openYTSay(r); }; }
  else if (a.type === "reminder") { addReminder(a.at, a.text); out.buttons.push({ label: t("calBtn"), href: calUrl(a.at, a.text), alt: true }); }
  else if (a.type === "phone") {
    // v124 phone control: only the Android shell can do this (accessibility
    // service). Report ONLY the service's real result.
    out.auto = async () => {
      const p = divyaPlugin();
      if (!p || !p.phoneControl) { out.blockedKey = "phoneNeedApp"; out.say = t("phoneNeedApp"); return; }
      try {
        let r;
        // Ajju 2026-12-08: phone apps open as phone apps in Julie's
        // mini window — never split screen, never .com/browser pages.
        await phoneTaskLease(a.text || "Phone task", [], "user-chat", 100, "main");
        r = await phoneCtl(a.op || "", a.text || "", "user-chat", 100);
        await phoneTaskDone(!!(r && r.ok), (r && r.say) || "", "user-chat", 100);
        if (r && r.ok) out.say = r.say || t("phoneDone");
        else if (r && r.reason === "not_found" && a.op === "open_app") {
          // v183 (Ajju routing rule): installed apps first — only when
          // the app is NOT on the phone does the work go to the browser.
          const url = appFallbackUrl(a.text || "");
          const rr = await openUrl(url);
          out.say = rr === "blocked" ? t("openBlocked") : t("appNoApp", a.text || "");
          out.buttons.push({ label: t("openBtn", new URL(url).hostname.replace(/^www\./, "")), href: url });
        }
        else if (r && r.reason === "accessibility_off") { out.blockedKey = "phoneNeedAccess"; out.say = t("phoneNeedAccess"); }
        else { out.blockedKey = "phoneFail"; out.say = (r && r.say) || t("phoneFail"); }
      } catch { out.blockedKey = "phoneFail"; out.say = t("phoneFail"); }
    };
  }
  else if (a.type === "phonetask") {
    // CHAT PHONE TASK (Ajju 2026-12-08): a multi-step phone task from
    // chat. The Worker already created the task; the bubble driver
    // loop executes it (runPhoneTask via phonePollTick). This auto just
    // (re)starts the poll and triggers an immediate tick so the driver
    // picks it up without waiting for the next 30s tick. The Worker
    // reply ("Phone lo chesthunna…") is the message — nothing is
    // appended here. If there is no shell bridge, the task stays
    // queued and the driver picks it up when the app is present.
    out.auto = async () => {
      // YouTube search runs directly in the native app mini window
      // and is verified on screen — it must not sit in a queue while
      // Julie only says "search chestunna".
      const goal = String(a.goal || "");
      const isYtSearch = /(sea+ch|search|vetuku)/i.test(goal)
        && !/(instagram|insta|whatsapp)/i.test(goal);
      const plug = divyaPlugin();
      if (isYtSearch && plug && plug.phoneControl) {
        const query = goal.replace(/\b(sea+ch|search|youtube|yt|lo|in|for|cheyu|cheyyi)\b/gi, " ")
          .replace(/['’]s\b/g, "s").replace(/\s+/g, " ").trim();
        if (query) {
          try {
            await phoneTaskLease("YouTube search: " + query, ["com.google.android.youtube"], "user-chat", 100, "main", 120000, true);
            const r = await phoneCtl("yt_search", query, "user-chat", 100);
            await phoneTaskDone(!!(r && r.ok), (r && r.say) || "", "user-chat", 100, true);
            out.say = (r && r.say) || t("phoneFail");
            if (!(r && r.ok)) out.blockedKey = "phoneFail";
            return;
          } catch { out.blockedKey = "phoneFail"; out.say = t("phoneFail"); return; }
        }
      }
      phonePollStart(); phonePollTick().catch(() => {});
    };
  }
  else if (a.type === "allow") { out.buttons.push({ label: t("allow"), voiceAllow: true, fn: async () => { const r = await api("notifications/allow", { method: "POST", json: { id: a.id }, primary: true }).catch(() => ({})); toast(r && r.ok ? (r.reply || t("done")) : t("notifExpired"), !!(r && r.ok)); loadNotifications(true); loadSetupState(); } }); }
  else if (a.type === "alltime") {
    // v206: All-Time Allow — one allow for the whole task. Allow (asked
    // two ways: on-screen + voice, via voiceAllow) grants it; No declines
    // for this task and the task asks per allow as today. The button is
    // disabled via the click event's currentTarget — voiceAllowForButtons
    // wraps fn in an arrow, so `this` is lost — after a tap the button
    // disables itself, so the ask is once per task.
    out.buttons.push({ label: t("allow"), voiceAllow: true, fn: async function(ev) { const btn = ev && ev.currentTarget; const r = await api("tasks/allow", { method: "POST", json: { taskId: a.taskId } }).catch(() => ({})); if (r && r.ok) { try { if (btn) { btn.disabled = true; btn.textContent = "✓ " + t("allow"); } } catch {} toast(t("alltimeGrantDone"), true); alltimeStateCache[a.taskId] = true; loadSetupState(); } else toast(t("notifExpired"), false); } });
    out.buttons.push({ label: t("alltimeNo"), alt: true, fn: async function(ev) { const btn = ev && ev.currentTarget; try { if (btn) btn.disabled = true; } catch {} toast(t("alltimeDeclined"), true); } });
  }
  else if (a.type === "subscribe") out.buttons.push({ label: t("subBtn"), href: "#/plan" });
  else if (a.type === "route" && ROUTES.includes(a.to)) { out.buttons.push({ label: t("s" + a.to[0].toUpperCase() + a.to.slice(1)), href: "#/" + a.to }); out.auto = () => go(a.to); }
  return out;
}
function addContactButtons(out, a, alt) {
  if (navigator.contacts?.select) out.buttons.push({ label: t("pickContact"), alt: true, fn: async () => { try { const [c] = await navigator.contacts.select(["name", "tel"], { multiple: false }); const n = normNum(c?.tel?.[0]); if (n) { saveContact(a.name, n); pendingContact = null; runAction({ ...a, number: n }, true); } } catch {} } });
  out.buttons.push({ label: t("typeNumber"), alt: true, fn: () => { const v = prompt(t("askNumber", a.name)); const n = normNum(v); if (n) { saveContact(a.name, n); pendingContact = null; runAction({ ...a, number: n }, true); } } });
}
async function runAction(a, auto) { const p = planAction(a); if (auto && p.auto) await p.auto(); return p; }
function renderButtons(box, btns) {
  btns.forEach(b => {
    const el = document.createElement(b.href ? "a" : "button"); el.className = "act-btn" + (b.alt ? " alt" : ""); el.textContent = b.label;
    if (b.href) { el.href = b.href; if (!b.href.startsWith("#")) { el.target = "_blank"; el.rel = "noopener"; } } else el.onclick = b.fn;
    box.appendChild(el);
  });
}

/* reminders: in-app timers (only while open) + calendar link */
const remTimers = {};
function addReminder(at, text) { const l = store.get("rem", []).filter(r => r.at > Date.now()); if (!l.some(r => r.at === at)) l.push({ at, text }); store.set("rem", l); schedule(); if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {}); }
function schedule() {
  store.get("rem", []).forEach(r => {
    if (remTimers[r.at] || r.at < Date.now() - 60000) return;
    remTimers[r.at] = setTimeout(() => {
      chime(false); navigator.vibrate?.([200, 100, 200]); const msg = t("remFire", r.text); toast(msg, true);
      try { if (Notification.permission === "granted") navigator.serviceWorker?.ready.then(reg => reg.showNotification(t("notifTitle"), { body: r.text, icon: "icon-192.png" })); } catch {}
      store.set("rem", store.get("rem", []).filter(x => x.at !== r.at));
    }, Math.max(0, r.at - Date.now()));
  });
}

/* ---------- chat ---------- */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
function scrollDown() { const m = $("#msgs"); requestAnimationFrame(() => { m.scrollTop = m.scrollHeight; requestAnimationFrame(() => { m.scrollTop = m.scrollHeight; }); }); }
/* v50 (X2): setup status lines enter the chat feed ONCE per state change.
   The signature is persisted, so re-entering chat (which restarts polling)
   never re-posts "Setup is done" again — Ajju saw it 4x in a row. A new run
   changes the signature (run stamp / counts), so its line still posts. */
function feedSetupOnce(sig, text) {
  const key = "setupFeedSig";
  let last = ""; try { last = localStorage.getItem(key) || ""; } catch {}
  if (last === sig) return false;
  try { localStorage.setItem(key, sig); } catch {}
  bubble("bot", text); saveChat();
  return true;
}

/* v135: BOARD visuals (Ajju 2026-12-04: "chat screen ne board laga
   cheskoni, motham real represent cheyali — not only words, not
   only numbers"). Explain/process/compare answers render a board
   in the chat: real drawn SVG objects build up step by step with
   arrows; words shrink to short labels under the drawings. */
function visObject(kind, size) {
  const z = size || 76;
  const O = {
    sun: '<circle cx="50" cy="50" r="31" fill="#FDE68A" opacity=".55"/><circle cx="50" cy="50" r="22" fill="#FACC15"/><circle cx="42" cy="42" r="7" fill="#FEF3C7"/><g stroke="#F59E0B" stroke-width="5" stroke-linecap="round"><line x1="50" y1="6" x2="50" y2="20"/><line x1="50" y1="80" x2="50" y2="94"/><line x1="6" y1="50" x2="20" y2="50"/><line x1="80" y1="50" x2="94" y2="50"/><line x1="18" y1="18" x2="29" y2="29"/><line x1="71" y1="71" x2="82" y2="82"/><line x1="82" y1="18" x2="71" y2="29"/><line x1="29" y1="71" x2="18" y2="82"/></g>',
    leaf: '<path d="M80 16 C40 20 20 44 23 80 C59 78 80 56 80 16Z" fill="#22C55E"/><path d="M80 16 C58 28 40 48 28 74 C54 70 74 50 80 16Z" fill="#4ADE80"/><path d="M28 74 C42 54 58 38 74 24" stroke="#166534" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M42 58 L34 58 M54 46 L45 45 M64 34 L56 33" stroke="#BBF7D0" stroke-width="3" stroke-linecap="round"/>',
    plant: '<path d="M50 92 L50 48" stroke="#2E7D32" stroke-width="6" stroke-linecap="round"/><path d="M50 62 C34 62 26 50 26 38 C40 40 48 48 50 62Z" fill="#3FA34D"/><path d="M50 54 C66 54 74 42 74 30 C60 32 52 40 50 54Z" fill="#57B96A"/><path d="M30 92 L70 92" stroke="#8D6E63" stroke-width="6" stroke-linecap="round"/>',
    water: '<path d="M6 64 C18 52 30 76 42 64 C54 52 66 76 78 64 C84 58 90 60 94 64 L94 90 L6 90Z" fill="#0284C7"/><path d="M6 58 C18 48 30 66 42 58 C54 48 66 66 78 58 C84 53 90 55 94 58 L94 70 C82 62 70 76 58 68 C46 60 34 76 22 68 C16 64 10 64 6 68Z" fill="#38BDF8"/><path d="M50 8 C62 24 68 33 68 44 C68 55 60 62 50 62 C40 62 32 55 32 44 C32 33 38 24 50 8Z" fill="#7DD3FC"/><circle cx="43" cy="42" r="5" fill="#E0F2FE"/>',
    cloud: '<ellipse cx="38" cy="62" rx="22" ry="15" fill="#B9CBD8"/><ellipse cx="62" cy="54" rx="24" ry="19" fill="#CFE0EA"/><ellipse cx="78" cy="64" rx="16" ry="12" fill="#B9CBD8"/><rect x="20" y="60" width="72" height="14" rx="7" fill="#CFE0EA"/>',
    rain: '<ellipse cx="50" cy="34" rx="30" ry="18" fill="#B9CBD8"/><g stroke="#3E9BE0" stroke-width="5" stroke-linecap="round"><line x1="30" y1="60" x2="26" y2="74"/><line x1="50" y1="62" x2="46" y2="76"/><line x1="70" y1="60" x2="66" y2="74"/></g><path d="M14 88 C26 80 38 94 50 88 C62 82 74 94 86 88" stroke="#3E9BE0" stroke-width="5" fill="none" stroke-linecap="round"/>',
    vapour: '<g stroke="#7FB6D9" stroke-width="5" fill="none" stroke-linecap="round"><path d="M32 78 C26 64 38 56 32 42 C28 32 34 26 32 16"/><path d="M54 80 C48 66 60 58 54 44 C50 34 56 28 54 18"/><path d="M74 78 C68 64 80 56 74 42"/></g><path d="M14 90 C26 82 38 96 50 90 C62 84 74 96 86 90" stroke="#3E9BE0" stroke-width="5" fill="none" stroke-linecap="round"/>',
    food: '<path d="M50 34 C58 22 72 20 78 32 C86 48 76 82 62 86 C56 88 52 84 50 84 C48 84 44 88 38 86 C24 82 14 48 22 32 C28 20 42 22 50 34Z" fill="#E0524D"/><path d="M50 32 C50 22 54 14 62 10" stroke="#6D4C41" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M62 12 C72 8 80 12 82 18 C74 24 64 22 62 12Z" fill="#3FA34D"/>',
    air: '<g fill="none" stroke="#6EC1E4" stroke-width="4"><circle cx="34" cy="66" r="13"/><circle cx="58" cy="48" r="17"/><circle cx="74" cy="72" r="9"/><circle cx="44" cy="26" r="8"/></g><g fill="#BFE6F7"><circle cx="30" cy="62" r="4"/><circle cx="53" cy="43" r="5"/></g>',
    cat: '<path d="M27 32 L34 10 L49 24Z" fill="#F59E0B"/><path d="M73 32 L66 10 L51 24Z" fill="#F59E0B"/><path d="M31 27 L36 17 L44 24Z" fill="#FDE68A"/><path d="M69 27 L64 17 L56 24Z" fill="#FDE68A"/><circle cx="50" cy="53" r="29" fill="#FBBF24"/><path d="M38 30 L42 40 M50 27 L50 38 M62 30 L58 40" stroke="#D97706" stroke-width="4" stroke-linecap="round"/><circle cx="40" cy="50" r="4" fill="#1F2937"/><circle cx="60" cy="50" r="4" fill="#1F2937"/><path d="M46 61 L54 61 L50 67Z" fill="#EC4899"/><path d="M50 67 C45 72 40 70 38 67 M50 67 C55 72 60 70 62 67" stroke="#92400E" stroke-width="3" fill="none" stroke-linecap="round"/><g stroke="#92400E" stroke-width="3" stroke-linecap="round"><line x1="10" y1="56" x2="28" y2="59"/><line x1="12" y1="67" x2="29" y2="64"/><line x1="90" y1="56" x2="72" y2="59"/><line x1="88" y1="67" x2="71" y2="64"/></g>',
    dog: '<ellipse cx="23" cy="43" rx="12" ry="24" fill="#92400E"/><ellipse cx="77" cy="43" rx="12" ry="24" fill="#92400E"/><circle cx="50" cy="49" r="28" fill="#D97706"/><ellipse cx="50" cy="65" rx="16" ry="12" fill="#FDE68A"/><circle cx="40" cy="45" r="4" fill="#1F2937"/><circle cx="60" cy="45" r="4" fill="#1F2937"/><ellipse cx="50" cy="61" rx="6" ry="4.5" fill="#1F2937"/><path d="M50 66 L50 70 M50 70 C44 75 40 73 38 70 M50 70 C56 75 60 73 62 70" stroke="#1F2937" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M46 72 C46 80 54 80 54 72Z" fill="#EC4899"/>',
    fire: '<path d="M50 8 C56 26 72 34 72 56 C72 74 62 88 50 88 C38 88 28 74 28 56 C28 44 34 36 40 28 C42 36 46 40 50 42 C48 30 48 18 50 8Z" fill="#F07830"/><path d="M50 44 C56 54 62 58 62 68 C62 78 56 84 50 84 C44 84 38 78 38 68 C38 58 44 52 50 44Z" fill="#F6B73C"/>',
    earth: '<circle cx="50" cy="50" r="38" fill="#3E9BE0"/><path d="M24 38 C32 28 46 30 44 40 C42 48 30 50 26 46Z" fill="#3FA34D"/><path d="M56 62 C64 54 78 58 76 68 C74 78 60 78 56 70Z" fill="#3FA34D"/><path d="M62 26 C68 22 76 26 74 32 C72 38 62 36 62 26Z" fill="#57B96A"/>',
    moon: '<path d="M66 12 C44 20 34 38 38 56 C42 74 56 86 74 88 C58 94 38 88 28 70 C18 50 26 26 46 16 C52 13 60 11 66 12Z" fill="#F2C94C"/>',
    star: '<path d="M50 8 L62 38 L94 40 L68 60 L78 92 L50 72 L22 92 L32 60 L6 40 L38 38Z" fill="#F6B73C"/>',
    heart: '<path d="M50 86 C20 62 12 44 20 30 C27 18 44 18 50 30 C56 18 73 18 80 30 C88 44 80 62 50 86Z" fill="#E0524D"/>',
    brain: '<path d="M34 78 C20 74 14 60 20 50 C12 40 18 24 30 22 C34 12 48 8 56 16 C66 8 80 16 80 28 C90 34 90 50 82 56 C86 68 78 80 66 80 L40 80Z" fill="#F2A7BB"/><path d="M50 18 L50 78 M34 34 C40 30 46 34 44 42 M64 32 C58 28 52 34 56 42" stroke="#D97B93" stroke-width="4" fill="none" stroke-linecap="round"/>',
    book: '<path d="M22 16 L46 22 L46 84 L22 78Z" fill="#4A7FD4"/><path d="M78 16 L54 22 L54 84 L78 78Z" fill="#6FA3E8"/><path d="M50 22 L50 84" stroke="#2F5AA6" stroke-width="4"/>',
    clock: '<circle cx="50" cy="50" r="38" fill="#F4F6F8" stroke="#39424E" stroke-width="5"/><path d="M50 50 L50 28 M50 50 L66 58" stroke="#39424E" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="50" r="4" fill="#39424E"/>',
    flower: '<g fill="#E88CA0"><circle cx="50" cy="26" r="13"/><circle cx="28" cy="44" r="13"/><circle cx="72" cy="44" r="13"/><circle cx="38" cy="66" r="13"/><circle cx="62" cy="66" r="13"/></g><circle cx="50" cy="48" r="11" fill="#F6B73C"/><path d="M50 74 L50 94" stroke="#2E7D32" stroke-width="5" stroke-linecap="round"/>',
    stem: '<path d="M50 94 L50 20" stroke="#2E7D32" stroke-width="8" stroke-linecap="round"/><path d="M50 44 C38 44 32 36 32 28 C42 30 48 36 50 44Z" fill="#3FA34D"/><path d="M50 34 C62 34 68 26 68 18 C58 20 52 26 50 34Z" fill="#57B96A"/>',
    root: '<path d="M50 8 L50 34" stroke="#2E7D32" stroke-width="7" stroke-linecap="round"/><g stroke="#8D6E63" stroke-width="5" fill="none" stroke-linecap="round"><path d="M50 34 C50 52 44 64 34 76"/><path d="M50 34 C50 56 50 70 50 86"/><path d="M50 34 C50 52 56 64 66 76"/><path d="M42 58 C36 62 30 62 24 58 M58 58 C64 62 70 62 76 58"/></g>',
    seed: '<ellipse cx="50" cy="62" rx="16" ry="22" fill="#8D6E63"/><path d="M50 44 C50 34 56 28 64 26" stroke="#3FA34D" stroke-width="5" fill="none" stroke-linecap="round"/>',
    sprout: '<path d="M50 90 L50 56" stroke="#2E7D32" stroke-width="6" stroke-linecap="round"/><path d="M50 58 C36 58 28 48 28 36 C42 38 50 46 50 58Z" fill="#3FA34D"/><path d="M50 52 C64 52 72 42 72 30 C58 32 50 40 50 52Z" fill="#57B96A"/>',
    iceberg: '<path d="M18 58 C34 50 44 62 58 56 C72 50 82 58 92 54 L92 88 L18 88Z" fill="#7DD3FC"/><path d="M34 56 L50 18 L68 56 L62 78 L50 88 L38 78Z" fill="#E0F2FE" stroke="#38BDF8" stroke-width="3"/><path d="M50 18 L58 56 L50 88 L42 56Z" fill="#BAE6FD"/><path d="M34 56 L68 56" stroke="#0284C7" stroke-width="3"/><circle cx="28" cy="72" r="3" fill="#E0F2FE"/><circle cx="76" cy="76" r="4" fill="#E0F2FE"/>',
    fish: '<path d="M14 52 C30 34 52 30 68 44 L88 30 L84 52 L88 74 L68 60 C52 74 30 70 14 52Z" fill="#38BDF8"/><path d="M38 44 C44 52 44 60 38 68" stroke="#0369A1" stroke-width="4" fill="none"/><circle cx="30" cy="48" r="4" fill="#0F172A"/><path d="M54 42 C60 38 66 40 68 44 C62 48 56 48 54 42Z" fill="#FDE68A"/>',
    thought: '<path d="M28 62 C14 58 12 40 24 34 C26 20 44 14 54 22 C66 12 84 22 82 36 C94 42 90 60 78 62 C76 74 60 78 52 70 C42 78 30 72 28 62Z" fill="#E0E7FF" stroke="#818CF8" stroke-width="3"/><circle cx="38" cy="46" r="4" fill="#6366F1"/><circle cx="54" cy="40" r="5" fill="#EC4899"/><circle cx="68" cy="48" r="4" fill="#22C55E"/>',
    emotion: '<circle cx="50" cy="50" r="36" fill="#FDE68A"/><circle cx="38" cy="44" r="4" fill="#92400E"/><circle cx="62" cy="44" r="4" fill="#92400E"/><path d="M34 62 C42 72 58 72 66 62" stroke="#92400E" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="28" cy="58" r="6" fill="#FDA4AF" opacity=".8"/><circle cx="72" cy="58" r="6" fill="#FDA4AF" opacity=".8"/>',
    behavior: '<circle cx="50" cy="20" r="10" fill="#FDBA74"/><path d="M50 32 L46 56 M50 38 L28 50 M50 38 L74 30 M46 56 L32 82 M46 56 L66 78" stroke="#2563EB" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 88 L82 88" stroke="#22C55E" stroke-width="5" stroke-linecap="round"/>',
    cue: '<path d="M50 12 C58 24 62 30 62 40 C62 48 58 54 50 54 C42 54 38 48 38 40 C38 30 42 24 50 12Z" fill="#FACC15"/><path d="M34 70 C44 64 56 64 66 70 M28 82 C42 74 58 74 72 82" stroke="#38BDF8" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M50 54 L50 64" stroke="#92400E" stroke-width="5" stroke-linecap="round"/>',
    reward: '<path d="M50 8 L60 34 L88 36 L66 54 L74 82 L50 66 L26 82 L34 54 L12 36 L40 34Z" fill="#FACC15" stroke="#F59E0B" stroke-width="3"/><circle cx="50" cy="48" r="12" fill="#FDE68A"/><path d="M44 48 L49 53 L58 42" stroke="#B45309" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    gear: '<path d="M50 12 L56 24 L68 18 L72 31 L86 32 L82 45 L94 52 L84 60 L90 72 L77 76 L76 90 L63 84 L54 94 L46 83 L33 88 L31 75 L18 74 L24 62 L12 54 L23 46 L18 33 L31 31 L34 18 L45 25Z" fill="#94A3B8"/><circle cx="50" cy="52" r="17" fill="#E2E8F0"/><circle cx="50" cy="52" r="8" fill="#64748B"/>',
    data: '<rect x="22" y="18" width="56" height="64" rx="10" fill="#DBEAFE"/><path d="M34 34 L66 34 M34 48 L58 48 M34 62 L64 62" stroke="#2563EB" stroke-width="5" stroke-linecap="round"/><circle cx="70" cy="70" r="12" fill="#22C55E"/><path d="M64 70 L69 75 L78 64" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    result: '<rect x="18" y="24" width="64" height="52" rx="12" fill="#DCFCE7"/><path d="M32 52 L45 65 L70 38" stroke="#16A34A" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 86 L70 86" stroke="#86EFAC" stroke-width="5" stroke-linecap="round"/>',
    scale: '<path d="M50 14 L50 74 M24 30 L76 30" stroke="#475569" stroke-width="6" stroke-linecap="round"/><path d="M24 30 L12 52 L36 52Z" fill="#FDE68A"/><path d="M76 30 L64 52 L88 52Z" fill="#BBF7D0"/><path d="M8 52 L40 52 L34 62 L14 62Z" fill="#F59E0B"/><path d="M60 52 L92 52 L86 62 L66 62Z" fill="#22C55E"/><path d="M34 82 L66 82 L58 70 L42 70Z" fill="#334155"/>',
    weight: '<path d="M34 34 C34 22 66 22 66 34 L76 78 C76 86 24 86 24 78Z" fill="#64748B"/><circle cx="50" cy="58" r="13" fill="#E2E8F0"/><path d="M43 58 L57 58" stroke="#475569" stroke-width="4" stroke-linecap="round"/>',
    number: '<rect x="20" y="18" width="60" height="64" rx="14" fill="#EDE9FE"/><path d="M38 34 L62 34 L48 66 L62 66" stroke="#7C3AED" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    check: '<circle cx="50" cy="50" r="36" fill="#22C55E"/><path d="M32 52 L45 65 L70 36" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    question: '<circle cx="50" cy="50" r="36" fill="#FDE68A"/><path d="M38 38 C40 28 58 26 62 36 C65 44 56 48 50 54 L50 62" stroke="#92400E" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="50" cy="74" r="5" fill="#92400E"/>',
    idea: '<path d="M50 12 C66 12 76 24 76 38 C76 50 68 56 62 62 L62 70 L38 70 L38 62 C32 56 24 50 24 38 C24 24 34 12 50 12Z" fill="#FDE68A"/><path d="M40 78 L60 78 M43 88 L57 88" stroke="#64748B" stroke-width="5" stroke-linecap="round"/><path d="M42 42 C46 34 54 34 58 42" stroke="#F59E0B" stroke-width="4" fill="none" stroke-linecap="round"/>',
    spark: '<path d="M50 6 L58 36 L90 28 L64 50 L92 66 L60 64 L66 94 L50 68 L34 94 L40 64 L8 66 L36 50 L10 28 L42 36Z" fill="#FACC15"/><circle cx="50" cy="50" r="10" fill="#FEF3C7"/>',
    magnet: '<path d="M28 18 L28 54 C28 70 40 82 50 82 C60 82 72 70 72 54 L72 18 L54 18 L54 52 C54 58 46 58 46 52 L46 18Z" fill="#EF4444"/><rect x="28" y="18" width="18" height="14" fill="#E2E8F0"/><rect x="54" y="18" width="18" height="14" fill="#E2E8F0"/>',
    battery: '<rect x="16" y="30" width="62" height="40" rx="10" fill="#E2E8F0"/><rect x="80" y="42" width="8" height="16" rx="3" fill="#94A3B8"/><rect x="23" y="37" width="38" height="26" rx="6" fill="#22C55E"/><path d="M50 40 L42 54 L50 54 L45 66 L58 50 L50 50Z" fill="#FDE68A"/>',
    shield: '<path d="M50 10 L78 20 L78 46 C78 68 64 82 50 90 C36 82 22 68 22 46 L22 20Z" fill="#38BDF8"/><path d="M36 50 L47 61 L66 38" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    key: '<circle cx="34" cy="50" r="20" fill="none" stroke="#F59E0B" stroke-width="8"/><path d="M50 50 L86 50 M74 50 L74 64 M86 50 L86 68" stroke="#F59E0B" stroke-width="8" stroke-linecap="round"/>',
    lock: '<rect x="24" y="42" width="52" height="42" rx="10" fill="#64748B"/><path d="M34 42 L34 32 C34 20 66 20 66 32 L66 42" stroke="#475569" stroke-width="7" fill="none"/><circle cx="50" cy="60" r="7" fill="#E2E8F0"/><path d="M50 66 L50 74" stroke="#E2E8F0" stroke-width="5" stroke-linecap="round"/>',
    map: '<path d="M14 24 L38 16 L62 24 L86 16 L86 78 L62 86 L38 78 L14 86Z" fill="#FEF3C7"/><path d="M38 16 L38 78 M62 24 L62 86" stroke="#D97706" stroke-width="3"/><path d="M24 62 C38 44 54 58 66 36" stroke="#EF4444" stroke-width="4" fill="none" stroke-dasharray="6 5"/><circle cx="66" cy="36" r="6" fill="#EF4444"/>',
    bridge: '<path d="M10 70 C34 44 66 44 90 70" stroke="#8D6E63" stroke-width="7" fill="none"/><path d="M10 70 L90 70 M26 58 L26 78 M50 50 L50 78 M74 58 L74 78" stroke="#64748B" stroke-width="5"/><path d="M8 88 C24 80 36 94 50 88 C64 82 76 94 92 88" stroke="#38BDF8" stroke-width="5" fill="none"/>',
    ladder: '<path d="M34 12 L34 88 M66 12 L66 88" stroke="#B45309" stroke-width="7" stroke-linecap="round"/><path d="M34 30 L66 30 M34 48 L66 48 M34 66 L66 66" stroke="#F59E0B" stroke-width="6" stroke-linecap="round"/>',
    pyramid: '<path d="M50 12 L90 84 L10 84Z" fill="#FBBF24"/><path d="M50 12 L90 84 L50 84Z" fill="#F59E0B"/><path d="M28 60 L72 60 M38 42 L62 42" stroke="#92400E" stroke-width="3" opacity=".45"/>',
    cube: '<path d="M50 12 L82 30 L82 68 L50 88 L18 68 L18 30Z" fill="#93C5FD"/><path d="M18 30 L50 48 L82 30 M50 48 L50 88" stroke="#2563EB" stroke-width="4" fill="none"/><path d="M50 12 L82 30 L50 48 L18 30Z" fill="#DBEAFE"/>',
    cylinder: '<ellipse cx="50" cy="24" rx="28" ry="12" fill="#BAE6FD"/><path d="M22 24 L22 72 C22 84 78 84 78 72 L78 24" fill="#38BDF8"/><ellipse cx="50" cy="72" rx="28" ry="12" fill="#0284C7"/>',
    snow: '<g stroke="#38BDF8" stroke-width="5" stroke-linecap="round"><path d="M50 12 L50 88 M18 32 L82 68 M82 32 L18 68"/><path d="M50 12 L40 24 M50 12 L60 24 M50 88 L40 76 M50 88 L60 76"/></g><circle cx="50" cy="50" r="7" fill="#E0F2FE"/>',
    mountain: '<path d="M8 84 L38 34 L56 58 L68 42 L92 84Z" fill="#64748B"/><path d="M38 34 L48 48 L38 54 L30 46Z" fill="#F8FAFC"/><path d="M68 42 L76 52 L68 56 L62 50Z" fill="#F8FAFC"/><circle cx="78" cy="22" r="9" fill="#FACC15"/>',
    bird: '<path d="M22 58 C34 36 58 30 74 42 L88 36 L78 50 C76 68 58 80 40 74 C30 70 22 66 22 58Z" fill="#38BDF8"/><path d="M38 56 C48 48 60 50 66 58 C56 64 44 64 38 56Z" fill="#BAE6FD"/><circle cx="68" cy="44" r="4" fill="#0F172A"/><path d="M42 74 L38 86 M54 74 L54 86" stroke="#F59E0B" stroke-width="4" stroke-linecap="round"/>',
    tree: '<path d="M50 88 L50 56" stroke="#92400E" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="38" r="26" fill="#22C55E"/><circle cx="32" cy="48" r="18" fill="#16A34A"/><circle cx="68" cy="48" r="18" fill="#4ADE80"/><circle cx="42" cy="34" r="4" fill="#EF4444"/><circle cx="62" cy="42" r="4" fill="#EF4444"/>',
    house: '<path d="M18 52 L50 22 L82 52" stroke="#B45309" stroke-width="8" fill="none" stroke-linecap="round"/><rect x="28" y="50" width="44" height="36" rx="6" fill="#FEF3C7"/><rect x="44" y="64" width="14" height="22" rx="4" fill="#92400E"/><rect x="32" y="58" width="10" height="10" fill="#38BDF8"/><rect x="60" y="58" width="10" height="10" fill="#38BDF8"/>',
    car: '<path d="M18 62 L26 40 L66 40 L80 62Z" fill="#38BDF8"/><rect x="12" y="58" width="76" height="20" rx="8" fill="#2563EB"/><circle cx="30" cy="80" r="9" fill="#1E293B"/><circle cx="70" cy="80" r="9" fill="#1E293B"/><rect x="34" y="45" width="12" height="10" fill="#E0F2FE"/><rect x="50" y="45" width="12" height="10" fill="#E0F2FE"/>',
    phone: '<rect x="30" y="12" width="40" height="76" rx="10" fill="#1E293B"/><rect x="36" y="22" width="28" height="48" rx="5" fill="#BAE6FD"/><circle cx="50" cy="79" r="4" fill="#E2E8F0"/>',
    computer: '<rect x="16" y="22" width="68" height="46" rx="8" fill="#1E293B"/><rect x="22" y="28" width="56" height="34" rx="5" fill="#BAE6FD"/><path d="M50 68 L50 78 M32 84 L68 84" stroke="#475569" stroke-width="6" stroke-linecap="round"/>',
    robot: '<rect x="24" y="30" width="52" height="42" rx="12" fill="#CBD5E1"/><circle cx="40" cy="50" r="5" fill="#0284C7"/><circle cx="60" cy="50" r="5" fill="#0284C7"/><path d="M40 64 L60 64" stroke="#475569" stroke-width="4" stroke-linecap="round"/><path d="M50 30 L50 18" stroke="#64748B" stroke-width="5"/><circle cx="50" cy="14" r="6" fill="#FACC15"/><rect x="34" y="76" width="32" height="12" rx="6" fill="#94A3B8"/>',
    eye: '<path d="M6 50 C24 24 76 24 94 50 C76 76 24 76 6 50Z" fill="#FFFFFF"/><circle cx="50" cy="50" r="20" fill="#2563EB"/><circle cx="50" cy="50" r="10" fill="#0F172A"/><circle cx="56" cy="43" r="4" fill="#FFFFFF"/><path d="M20 28 L14 18 M50 22 L50 10 M80 28 L86 18" stroke="#0EA5E9" stroke-width="5" stroke-linecap="round"/>',
    blocks: '<rect x="14" y="56" width="30" height="30" rx="6" fill="#38BDF8"/><rect x="48" y="56" width="30" height="30" rx="6" fill="#F59E0B"/><rect x="31" y="24" width="30" height="30" rx="6" fill="#EC4899"/><circle cx="29" cy="71" r="5" fill="#FFFFFF"/><circle cx="63" cy="71" r="5" fill="#FFFFFF"/><circle cx="46" cy="39" r="5" fill="#FFFFFF"/>',
    speech: '<path d="M16 22 L84 22 L84 62 L52 62 L34 82 L34 62 L16 62Z" fill="#DBEAFE"/><circle cx="34" cy="42" r="5" fill="#2563EB"/><circle cx="50" cy="42" r="5" fill="#EC4899"/><circle cx="66" cy="42" r="5" fill="#22C55E"/>',
    pencil: '<path d="M62 10 L88 36 L40 84 L16 88 L20 64Z" fill="#FACC15"/><path d="M56 18 L80 42" stroke="#F97316" stroke-width="6"/><path d="M20 64 L40 84 L16 88Z" fill="#FDBA74"/><path d="M16 88 L24 76" stroke="#1F2937" stroke-width="5" stroke-linecap="round"/>',
    chart: '<rect x="14" y="16" width="72" height="64" rx="10" fill="#FFFFFF"/><path d="M24 72 L76 72" stroke="#64748B" stroke-width="4" stroke-linecap="round"/><rect x="28" y="52" width="10" height="20" fill="#38BDF8"/><rect x="44" y="40" width="10" height="32" fill="#22C55E"/><rect x="60" y="28" width="10" height="44" fill="#F59E0B"/><path d="M26 46 L46 34 L66 24" stroke="#EF4444" stroke-width="4" fill="none" stroke-linecap="round"/>',
    target: '<circle cx="50" cy="50" r="38" fill="#FFFFFF"/><circle cx="50" cy="50" r="29" fill="#EF4444"/><circle cx="50" cy="50" r="19" fill="#FFFFFF"/><circle cx="50" cy="50" r="9" fill="#F59E0B"/><path d="M50 50 L82 18" stroke="#2563EB" stroke-width="5" stroke-linecap="round"/><path d="M82 18 L70 20 L80 30Z" fill="#38BDF8"/>',
    circle: '<circle cx="50" cy="50" r="34" fill="#6FA3E8"/>',
    box: '<rect x="18" y="18" width="64" height="64" rx="12" fill="#57B96A"/>',
    triangle: '<path d="M50 14 L88 84 L12 84Z" fill="#F07830"/>'
  };
  return `<svg class="b-obj" viewBox="0 0 100 100" width="${z}" height="${z}" aria-hidden="true"><ellipse cx="50" cy="93" rx="30" ry="5" fill="#17324f" opacity=".16"/>${O[kind] || O.spark}</svg>`;
}
function boardArrow(i) { return `<svg class="b-arrow" style="--i:${i}" viewBox="0 0 40 20" aria-hidden="true"><path d="M2 10 L30 10 M22 3 L32 10 L22 17" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`; }
/* v135 Visual Explanation Engine: topic-type visual models drawn
   live with SVG code — iceberg, triangle, loop, neural, balance,
   graph, geometric, tree, pipeline, flowchart, architecture,
   dataflow, swimlane, statemachine, dependency, sankey, network,
   exploded, crosssection, isometric, simulation, storyboard,
   layered, metaphor, abstract, interactive, editorial. */
function mEsc(x) { return String(x || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); } // also used inside aria-label attributes: quotes must not break out
function mLabel(x, y, t, size, anchor) { return `<text x="${x}" y="${y}" font-size="${size || 13}" font-weight="700" text-anchor="${anchor || "middle"}" fill="currentColor">${mEsc(t)}</text>`; }
function mObj(kind, x, y, z) { return `<g transform="translate(${x - z / 2} ${y - z / 2}) scale(${z / 100})">${visObject(kind, 100).replace(/<svg[^>]*>|<\/svg>/g, "")}</g>`; }
let boardSeq = 0;
/* v161 sketchnote lecture board (Ajju 2026-12-05): white board,
   SMALL steps — one idea per step, drawn progressively. Visual
   formats from the Verbal-to-Visual family (flowchart, timeline,
   pyramid, Venn, coordinate system, diagram, drawing, map, scene)
   chosen by topic. Geometry gate runs before anything is shown:
   connectors touch node edges and stop, labels are never crossed,
   no overlaps, balanced spacing; a failing layout is redrawn in
   the simpler flowchart, never shown broken. */
const SK_W = 360, SK_H = 640, SK_TOP = 64;
/* v162 (Ajju 2026-12-05): the screen IS the board. Layouts are
   built in the proven 320x460 space, then stretched onto a tall
   phone-shaped canvas so drawings/labels render BIG and readable
   full-screen — rough-notes style, never a small board.
   v168 (Ajju 2026-12-05): the stretch is now UNIFORM (SX == SY).
   The old 1.42 vertical stretch squeezed every letter tall and
   thin, which read unclear on his phone; uniform scale keeps
   handwriting and strokes true, and the drawings/labels below
   are bigger so each visible step reads without zooming. */
const SK_SX = 1.125, SK_SY = 1.125;
/* v168: both ratios exist — 9:16 reel window and 16:9 YouTube
   long window over the same board. The ratio the user asked for
   (board._skRatio) always wins; otherwise the window follows how
   the phone is rotated (landscape -> 16:9, portrait -> 9:16). */
function skViewH(board) {
  const r = board && board._skRatio;
  if (r === "16:9") return 202.5;
  if (r === "9:16") return 640;
  return (typeof window !== "undefined" && window.innerWidth > window.innerHeight) ? 202.5 : 640;
}
const SK_MODEL_FORMAT = {abstract:"flowchart", abstractinfo:"diagram", architecture:"flowchart", balance:"compare", brainlearn:"diagram", brainparts:"drawing", bridgebuild:"drawing", buildingblocks:"pyramid", citymap:"map", comicstrip:"scene", compare:"compare", criteria:"diagram", crosssection:"flowchart", cycle:"diagram", datacharts:"coordinate", dataflow:"flowchart", dependency:"flowchart", detectiveboard:"diagram", editorial:"flowchart", eduinfo:"diagram", exploded:"flowchart", familytree:"diagram", filmscenes:"scene", flow:"flowchart", flowchart:"flowchart", framework:"diagram", funnel:"pyramid", gardengrowth:"timeline", gearsmachine:"diagram", geometric:"flowchart", graph:"coordinate", houserooms:"diagram", iceberg:"drawing", iconmap:"diagram", interactive:"flowchart", isometric:"flowchart", journeypath:"map", labexperiment:"flowchart", ladder:"pyramid", layered:"flowchart", loop:"diagram", mapping:"diagram", mathreps:"diagram", mechblueprint3d:"diagram", metaphor:"flowchart", mindmap:"diagram", mountainclimb:"map", musicrhythm:"timeline", network:"diagram", neural:"diagram", parts:"drawing", pencilsketch:"drawing", pipeline:"flowchart", poster:"drawing", puzzlefit:"diagram", pyramid:"pyramid", quadrant:"coordinate", recipesteps:"flowchart", riverflow:"flowchart", rocketlaunch:"timeline", sankey:"flowchart", scales:"compare", shieldguard:"drawing", simulation:"flowchart", sketchnote:"drawing", sportsplay:"scene", statemachine:"flowchart", storyboard:"scene", swimlane:"flowchart", timeline:"timeline", timelinepath:"timeline", trafficsignals:"flowchart", treasuremap:"map", tree:"diagram", triangle:"pyramid", venn:"venn", viswheel:"diagram", weatherwatch:"scene"};
function skFormatFor(v) {
  const m = String((v && (v.model || v.style)) || "").toLowerCase();
  if (SK_MODEL_FORMAT[m]) return SK_MODEL_FORMAT[m];
  if (v && v.style === "compare") return "compare";
  if (v && v.style === "parts") return "drawing";
  if (v && v.style === "timeline") return "timeline";
  return "flowchart";
}
function skHead(step) {
  const h = String((step && step.head) || "").trim();
  if (h) return h;
  /* v171: a label must read as a meaning, never a fragment —
     skip joining words and take the first content words. */
  const STOP = new Set(["the", "a", "an", "is", "are", "of", "to", "in", "on", "and", "or", "it", "its", "ni", "ki", "lo", "nundi", "tho", "ga", "kuda", "mariyu", "inka", "tarvatha", "varaku", "dhaggara", "meeda", "kindha", "paiki", "kindhaki", "munduku", "venaka"]);
  const words = String((step && step.line) || "Point").trim().split(/\s+/).filter(Boolean);
  const content = words.filter(w => !STOP.has(w.toLowerCase().replace(/[^a-z]/gi, "")));
  return (content.length ? content : words).slice(0, 2).join(" ");
}
function skLabelLines(text, maxChars) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = []; let cur = "";
  for (const w of words) {
    if (!cur) { cur = w; continue; }
    if ((cur + " " + w).length <= maxChars) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) { lines[1] = lines.slice(1).join(" "); lines.length = 2; }
  return lines.length ? lines : [""];
}
/* v178: label lines break by real drawn glyph width, so a
   two-word label stays on one line whenever its hand letters
   truly fit — shorter notes, denser rough page. */
function skLabelLinesByWidth(text, size, avail) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const wOf = t => skTextUnits(String(t).toUpperCase()) * size;
  if (words.length === 1 || wOf(words.join(" ")) <= avail) return [words.join(" ")];
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(" "), b = words.slice(k).join(" ");
    const m = Math.max(wOf(a), wOf(b));
    if (!best || m < best.m) best = { m, lines: [a, b] };
  }
  return best ? best.lines : [words.join(" ")];
}
function skLabelAvail(n) { return n.side ? Math.max(24, n.w - (n.ds || 26) - 20) : Math.max(24, n.w - 18); }
function skRect(n) { return { x1: n.x - n.w / 2, y1: n.y - n.h / 2, x2: n.x + n.w / 2, y2: n.y + n.h / 2 }; }
function skEdgePoint(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (!dx && !dy) return { x: from.x, y: from.y };
  if (from.shape === "circle") {
    const r = from.w / 2, len = Math.hypot(dx, dy) || 1;
    return { x: from.x + dx / len * r, y: from.y + dy / len * r };
  }
  const t = Math.min(dx ? (from.w / 2) / Math.abs(dx) : Infinity, dy ? (from.h / 2) / Math.abs(dy) : Infinity);
  return { x: from.x + dx * t, y: from.y + dy * t };
}
function skSegHitsRect(p, q, r) {
  const x1 = r.x1 + 1, x2 = r.x2 - 1, y1 = r.y1 + 1, y2 = r.y2 - 1;
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  const clip = (a, b) => { if (Math.abs(a) < 1e-9) return b >= 0; const t = b / a; if (a < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; } return true; };
  return clip(-dx, p.x - x1) && clip(dx, x2 - p.x) && clip(-dy, p.y - y1) && clip(dy, y2 - p.y) && t1 > t0;
}
/* v166 (Ajju 2026-12-05): normal human whiteboard. Every step is
   a simple drawing with its hand-lettered label UNDER the drawing
   — no text inside boxes, no frames. The label gets the full unit
   width; sizes shrink only so the longest word fits with clear
   space around it. */
function skLineWidth(t, size) {
  /* v171: mirrors skText — every label word the same size */
  return skTextUnits(String(t || "").toUpperCase()) * size;
}
function skLabelSize(n, head) {
  const base = n.fs || 12.5;
  const words = String(head || "").split(/\s+/).filter(Boolean);
  const avail = Math.max(30, n.w - 18);
  /* v170: size from the real drawn glyph width of the widest
     word so labels fit with clear space around every word. */
  const widest = Math.max(.5, ...words.map(w => skTextUnits(w)));
  return Math.max(9, Math.min(base, avail / widest));
}
function skMaxChars(n, head) {
  const size = head ? skLabelSize(n, head) : (n.fs || 12.5);
  return Math.max(4, Math.floor(Math.max(30, n.w - 18) / (size * .64) + 1e-4));
}
function skDrawingRect(n) {
  const ds = n.ds || 52;
  /* v178: drawing + label form one centered block (drawing,
     7 gap, label) so a note's rect is only as tall as its real
     content — dense rough pages pack without wasted space. */
  if (n.side) { const cx = n.x - n.w / 2 + 4 + ds / 2; return { x1: cx - ds / 2, y1: n.y - ds / 2, x2: cx + ds / 2, y2: n.y + ds / 2, cx, cy: n.y, ds }; }
  const cy = n.lh != null ? n.y - (n.lh + 6.5) / 2 : n.y - (n.big ? 14 : 26);
  return { x1: n.x - ds / 2, y1: cy - ds / 2, x2: n.x + ds / 2, y2: cy + ds / 2, cx: n.x, cy, ds };
}
function skLabelRect(n, step) {
  const head = skHead(step);
  const size = skLabelSize(n, head);
  const lines = skLabelLinesByWidth(head, size, skLabelAvail(n));
  const h = lines.length * (size + 2.5) + 4;
  if (n.side && n.shape !== "label") {
    const dr = skDrawingRect(n);
    const w = Math.min(n.w - (n.ds || 26) - 14.5, Math.max(...lines.map(l => skLineWidth(l, size))) + 10);
    const x1 = dr.x2 + 6.5;
    return { x1, y1: dr.cy - h / 2, x2: x1 + w, y2: dr.cy + h / 2, lines, size };
  }
  const w = Math.min(n.w - 12, Math.max(...lines.map(l => skLineWidth(l, size))) + 10);
  const top = n.shape === "label" ? n.y - h / 2 : skDrawingRect(n).y2 + 6.5;
  return { x1: n.x - w / 2, y1: top, x2: n.x + w / 2, y2: top + h, lines, size };
}
function skLinkSegments(lk, layout) {
  const nodes = layout.nodes;
  if (lk.poly) {
    const segs = [];
    for (let i = 1; i < lk.poly.length; i++) segs.push([{ x: lk.poly[i - 1][0], y: lk.poly[i - 1][1] }, { x: lk.poly[i][0], y: lk.poly[i][1] }]);
    return segs;
  }
  const from = lk.a === -1 ? layout.center : nodes[lk.a];
  const p = lk.pts ? { x: lk.pts[0], y: lk.pts[1] } : skEdgePoint(from, nodes[lk.b]);
  const q = lk.pts ? { x: lk.pts[2], y: lk.pts[3] } : skEdgePoint(nodes[lk.b], from);
  return [[p, q]];
}
function skGeometryCheck(layout, steps) {
  const issues = [];
  const nodes = layout.nodes;
  const BW = layout.w || 320, BH = layout.h || 460;
  const labelRects = nodes.map((n, i) => skLabelRect(n, steps[i]));
  nodes.forEach((n, i) => {
    const r = skRect(n), lr = labelRects[i], dr = skDrawingRect(n);
    if (r.x1 < 8 || r.x2 > BW - 8 || r.y1 < 8 || r.y2 > BH - 8) issues.push(`node${i}-bounds`);
    /* v178: notes fill beside the woven title but never touch it */
    if (layout.titleRect) { const tr = layout.titleRect; if (r.x1 - 4 < tr.x2 && tr.x1 - 4 < r.x2 && r.y1 - 4 < tr.y2 && tr.y1 - 4 < r.y2) issues.push(`node${i}-title-touch`); }
    if (lr.x1 < r.x1 + 4 || lr.x2 > r.x2 - 4 || lr.y2 > r.y2 - 3) issues.push(`node${i}-label-space`);
    if (n.shape !== "label" && Math.max(lr.x1 - dr.x2, dr.x1 - lr.x2, lr.y1 - dr.y2, dr.y1 - lr.y2) < 6) issues.push(`node${i}-label-touch`);
    /* v178: a label line fits when its real drawn glyph width
       fits the note — char-count alone rejects long words whose
       hand letters are narrower than the model. */
    for (const ln of skLabelLinesByWidth(skHead(steps[i]), skLabelSize(n, skHead(steps[i])), skLabelAvail(n))) if (skLineWidth(ln, skLabelSize(n, skHead(steps[i]))) > skLabelAvail(n) + 2) issues.push(`node${i}-label`);
  });
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = skRect(nodes[i]), b = skRect(nodes[j]), g = 3;
    if (a.x1 - g < b.x2 && b.x1 - g < a.x2 && a.y1 - g < b.y2 && b.y1 - g < a.y2) issues.push(`overlap-${i}-${j}`);
  }
  /* v171 hard rule: elements must never touch — a minimum clear
     gap (6 units) between every drawing and label of different
     steps; touching causes misunderstanding. */
  const els = nodes.map((n, i) => ({ d: skDrawingRect(n), l: labelRects[i] }));
  const gapOf = (a, b) => Math.max(b.x1 - a.x2, a.x1 - b.x2, b.y1 - a.y2, a.y1 - b.y2);
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    if (gapOf(els[i].d, els[j].d) < 6) issues.push(`gap-${i}-${j}`);
    if (gapOf(els[i].d, els[j].l) < 6) issues.push(`gap-${i}-${j}`);
    if (gapOf(els[i].l, els[j].d) < 6) issues.push(`gap-${i}-${j}`);
    if (gapOf(els[i].l, els[j].l) < 6) issues.push(`gap-${i}-${j}`);
  }
  for (const lk of layout.links) {
    const segs = skLinkSegments(lk, layout);
    const total = segs.reduce((s, [p, q]) => s + Math.hypot(q.x - p.x, q.y - p.y), 0);
    if (total < 6) issues.push("link-short");
    for (const [p, q] of segs) {
      nodes.forEach((n, i) => {
        /* v166 hard gate: no line may touch or cross any word's
           bounding area — endpoints included. */
        const lr = labelRects[i];
        const wm = lk.gap ? 2.5 : 6;
        if (skSegHitsRect(p, q, { x1: lr.x1 - wm, y1: lr.y1 - wm, x2: lr.x2 + wm, y2: lr.y2 + wm })) issues.push(`line-on-word-${i}`);
        if (i === lk.a || i === lk.b || i === lk.skip) return;
        if (skSegHitsRect(p, q, skRect(n))) issues.push(`link-crosses-${i}`);
      });
    }
  }
  return issues;
}
/* v162 mistake-prevention gates (Ajju 2026-12-05 deep hunt).
   Every possibility is checked BEFORE a step can show; a failing
   board redraws simpler, never shows broken:
   - text: label words must come from the step's own spoken line
     (no label/drawing mismatch), spelling normalized, label fits
     its box at a readable size;
   - meaning: the step's visual must be a known drawing kind and
     match the line's meaning (boardVisKind), else re-picked;
   - layout: bounds, overlap, crowding gap, node count == step
     count (no missing step), max 12 steps (no crowded board);
   - lines: connectors touch edges, never cross nodes/labels,
     never dangling, chain arrows always forward (step order);
   - timing/readability are enforced by the render contract:
     steps start hidden and appear one by one in spoken order,
     black-on-white only, icons >= 28 units. */
function skCleanSteps(steps) {
  /* v188: instruction-echo fragments never become board steps
     (defense in depth behind the Worker content gate). */
  const ECHO = new Set(["kind", "child", "teacher", "romanized", "script", "source", "steps", "compare", "timeline", "flow", "parts", "lines", "line", "per", "only", "small", "idea", "max", "words", "numbered", "telugu", "latin", "detail", "how", "one", "start", "imagine", "format", "output", "head", "title", "style", "lecture", "arc", "hook", "evidence", "recap", "misconception", "intuition", "example", "visual", "explain"]);
  steps = steps.filter(s => {
    const w = `${s.head || ""} ${s.line || ""}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return w.length && w.filter(x => ECHO.has(x)).length / w.length < .5;
  });
  return steps.map(s => {
    const line = String(s.line || "").trim();
    let head = skHead(s);
    const lw = line.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const hw = head.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!hw.length || !hw.every(w => lw.includes(w))) head = skHead({ line }) || "Point";
    head = head.replace(/\s+/g, " ").trim();
    head = head.charAt(0).toUpperCase() + head.slice(1);
    let vis = String(s.vis || "");
    const want = boardVisKind(head + " " + line);
    if (want && want !== vis) vis = want;
    if (!vis) vis = /\b(he|she|they|person|people|man|woman|student|teacher|lecturer)\b/.test(line.toLowerCase()) ? "person" : "scene";
    return { ...s, head, vis };
  });
}
function skGateCheck(layout, steps) {
  const issues = skGeometryCheck(layout, steps);
  const nodes = layout.nodes;
  if (nodes.length !== steps.length) issues.push("step-count");
  if (steps.length > 40) issues.push("crowded");
  if (layout.mode === "small" && steps.length > 18) issues.push("crowded");
  /* v178 density gate (Ajju 2026-12-05): a rough explainer
     fills the whole screen like rough notes — the finished
     page must not leave large empty areas. Element rects must
     cover at least half the usable board. */
  if (layout.dense && steps.length >= 6) {
    const tA = layout.titleRect ? (layout.titleRect.x2 - layout.titleRect.x1) * (layout.titleRect.y2 - layout.titleRect.y1) : 0;
    const cover = nodes.reduce((a, nd) => a + nd.w * nd.h, 0) / (304 * 542 - tA);
    if (cover < .5) issues.push("sparse-board");
  }
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = skRect(nodes[i]), b = skRect(nodes[j]);
    const gx = Math.max(b.x1 - a.x2, a.x1 - b.x2), gy = Math.max(b.y1 - a.y2, a.y1 - b.y2);
    if (gx < 6 && gy < 6) issues.push(`crowd-${i}-${j}`);
  }
  nodes.forEach((n, i) => {
    if (n.shape !== "label" && !n.big && n.w < (layout.dense ? 40 : 54)) issues.push(`node${i}-narrow`);
    const head = skHead(steps[i]);
    if (!head || head.length < 2) issues.push(`node${i}-head`);
    /* v171 meaning-accuracy gate (Ajju 2026-12-05): the drawing
       must express its step in one look. When the step's words
       name a concrete visual, the chosen drawing must be that
       visual; a generic spark never stands in for a meaning. */
    const want = boardVisKind(`${head} ${steps[i].line || ""}`);
    const fm = skStepForm(steps[i], i, steps.length);
    const chosen = fm.vis;
    if (want && chosen !== want && chosen !== "cycle" && !skStyleMeaningOk(fm, steps[i], i, steps.length) && !(chosen === "chart" && /\d|percent/.test(String(steps[i].line || "")))) issues.push(`meaning-${i}`);
    if (!want && chosen === "spark") issues.push(`meaning-${i}`);
    if (!SK_STYLE_CATALOG[fm.style]) issues.push(`style-${i}`);
    if (fm.style === "P" && (!fm.counts || fm.counts.total < 4 || fm.counts.total > 10 || fm.counts.filled < 0 || fm.counts.filled > fm.counts.total)) issues.push(`pictogram-${i}`);
    if (fm.style === "Q" && !["fraction", "numberline", "balance"].includes(fm.variant)) issues.push(`math-${i}`);
    if (fm.style === "R" && (!fm.keyword || fm.keyword.length < 2 || skTextUnits(fm.keyword) * skKineticSize(fm.keyword, 72) > 76)) issues.push(`kinetic-${i}`);
    if (fm.style === "V" && !fm.evidence) issues.push(`evidence-${i}`);
    if (fm.style === "W" && !(i === 0 || /opening|title|chapter|intro/.test(skArcOf(steps[i])) || steps[i].opening)) issues.push(`title-${i}`);
    if (["A", "X", "L"].includes(fm.style) && !SK_POSE_LIBRARY[fm.pose]) issues.push(`pose-${i}`);
  });
  for (const lk of layout.links) {
    if (lk.b != null && (lk.b < 0 || lk.b >= nodes.length)) issues.push("link-dangling");
    if (lk.a != null && lk.a >= 0 && lk.b != null && lk.b !== lk.a + 1 && lk.arrow) issues.push("link-order");
    /* v188 arrow gate (Ajju): an arrow belongs only between two
       related steps sitting close together — a long arrow across
       the board between distant steps never ships. */
    if (lk.arrow && lk.a != null && lk.a >= 0 && lk.b != null && nodes[lk.a] && nodes[lk.b]) {
      const d = Math.hypot(nodes[lk.b].x - nodes[lk.a].x, nodes[lk.b].y - nodes[lk.a].y);
      if (d > 170) issues.push("arrow-far");
    }
  }
  /* v188: label-vs-label overlap gate — two steps' words may
     never touch or overlap each other. */
  const lrs = nodes.map((n, i) => skLabelRect(n, steps[i]));
  for (let i = 0; i < lrs.length; i++) for (let j = i + 1; j < lrs.length; j++) {
    const a = lrs[i], b = lrs[j];
    if (a.x1 - 2 < b.x2 && b.x1 - 2 < a.x2 && a.y1 - 2 < b.y2 && b.y1 - 2 < a.y2) issues.push(`label-overlap-${i}-${j}`);
  }
  /* v188 title-fit gate: the measured title must fit the board. */
  if (layout.titleW != null && layout.titleW > 330) issues.push("title-fit");
  /* v188 letter-gap gate: neighbouring letters keep the
     reference ink gap — letters never touch. */
  nodes.forEach((n, i) => {
    const head = skHead(steps[i]);
    for (const ln of skLabelLinesByWidth(head, skLabelSize(n, head), skLabelAvail(n))) {
      const lay = skGlyphLayout(String(ln).toUpperCase(), skLabelSize(n, head));
      let prevRight = null;
      [...String(ln).toUpperCase()].forEach((ch, ci) => {
        const ink = skGlyphInk(ch);
        if (!ink) return;
        const left = lay.offsets[ci] + ink[0];
        if (prevRight !== null && left - prevRight < SK_REF_GAP) issues.push(`letter-gap-${i}`);
        prevRight = lay.offsets[ci] + ink[1];
      });
    }
  });
  return issues;
}
function skLayoutFor(format, n, steps, mode, gapBoost, titleRect) {
  const N = (x, y, w, h, extra) => Object.assign({ x, y, w, h, icon: true, shape: "box" }, extra || {});
  const chain = () => Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ a: i, b: i + 1, arrow: true }));
  /* v178 (Ajju 2026-12-05): rough explainer = the whole screen
     explained with NO empty space, like rough notes. The board
     is one filled rough page (graphic-recording style): steps
     land in scattered clusters wherever they fall, sizes vary,
     the title sits woven at the top with notes filling beside
     it, curving connectors join cluster to cluster. No rows,
     no grid, no columns, no proper structure — but connections
     stay correct and every hard gate still holds (letters and
     elements never touch, no line on a word). Placement is a
     seeded packer: each step tries spots flush beside placed
     notes, near the previous step (cluster flow) and in the
     emptiest areas (fill), keeping a clear gap from every
     placed element; sizes scale so the finished page is filled
     — small topics get bigger drawings, deep topics more,
     smaller ones. Connectors are routed on a fine grid around
     every label and note, then shortcut into smooth curves. */
  if (n >= 1) {
    /* v178 (Ajju 2026-12-05): rough explainer = the whole screen
       explained with NO empty space, like rough notes. Steps
       wander in a human zigzag across the page — left, right,
       down, back left — irregular like a lecturer's hand, never
       neat rows or a computer grid. More, smaller steps fill
       the screen; drawings vary in size; some labels sit beside
       their drawing, some under it, as rough notes do. The
       title is woven in at the top with notes filling around
       it. Placement packs each next step near the previous one
       (the zigzag flow) into verified free space, so elements
       never touch and no line ever touches a word. Connectors
       are smooth hand curves routed around every label. */
    const BW = 320, BH = 560, X0 = 8, X1 = 312, Y0 = 10, Y1 = 552;
    const packGap = 6.6, minGap = 6.6 + (gapBoost ? 1.6 : 0);
    let seed = 2166136261;
    const seedText = (steps || []).map(s => `${s.head || ""}${s.line || ""}`).join("|") + "#" + n;
    for (let i = 0; i < seedText.length; i++) { seed ^= seedText.charCodeAt(i); seed = Math.imul(seed, 16777619); }
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) % 10000) / 10000; };
    const dsBase = n >= 36 ? 22 : n >= 24 ? 26 : n >= 18 ? 31 : 40;
    const fsBase = n >= 36 ? 9 : n >= 24 ? 10 : 11;
    const mult = [1.12, .88, 1.0, .82, 1.06, .94, 1.18, .9, .84, 1.02, .96, 1.08];
    const sizeOf = (s, i) => {
      const head = skHead(steps[i]);
      const words = head.split(/\s+/).filter(Boolean);
      const uOf = t => skTextUnits(String(t).toUpperCase());
      const headU = uOf(words.join(" "));
      let splitU = headU;
      if (words.length > 1) { splitU = Infinity; for (let k = 1; k < words.length; k++) splitU = Math.min(splitU, Math.max(uOf(words.slice(0, k).join(" ")), uOf(words.slice(k).join(" ")))); }
      let best = null;
      for (const size of [...new Set([fsBase, 9])]) {
        const lh1 = size + 7, lh2 = 2 * size + 9;
        const cands = [
          { side: false, w: Math.max(40, Math.ceil(headU * size + 19), Math.ceil(s.ds * 1.12)), lh: lh1 },
          { side: true, w: Math.ceil(s.ds + 6.5 + headU * size + 18), lh: lh1 }
        ];
        if (words.length > 1) cands.push(
          { side: false, w: Math.max(40, Math.ceil(splitU * size + 19), Math.ceil(s.ds * 1.12)), lh: lh2 },
          { side: true, w: Math.ceil(s.ds + 6.5 + splitU * size + 18), lh: lh2 });
        for (const c of cands) {
          c.h = c.side ? Math.ceil(Math.max(s.ds, c.lh) + 7) : Math.ceil(s.ds + 6.5 + c.lh + 7);
          c.size = size;
          c.pitch = (c.w + packGap) * (c.h + packGap);
          /* rough variety + packability: alternate label places
             so narrow-tall and wide-short notes interlock */
          const adj = c.pitch * (c.side ? (i % 2 === 1 ? .9 : 1.03) : (i % 2 === 0 ? .88 : 1.02));
          if (!best || adj < best.adj) best = { ...c, adj };
        }
      }
      s.fs = best.size; s.w = best.w; s.h = best.h; s.lh = best.lh; s.side = best.side; s.ds = Math.round(s.ds);
    };
    const sizes = [];
    for (let i = 0; i < n; i++) { const s = { ds: dsBase * mult[i % mult.length] * (.94 + rnd() * .12) }; sizeOf(s, i); sizes.push(s); }
    const titleArea = titleRect ? (titleRect.x2 - titleRect.x1) * (titleRect.y2 - titleRect.y1) : 0;
    const usable = (X1 - X0) * (Y1 - Y0) - titleArea;
    const pitchSum = () => sizes.reduce((a, s) => a + (s.w + packGap) * (s.h + packGap), 0);
    for (let k = 0; k < 60 && pitchSum() > usable * .84; k++) { let bi = -1, bp = 0; sizes.forEach((s, i) => { const p = (s.w + packGap) * (s.h + packGap); if (s.ds > 20 && p > bp) { bp = p; bi = i; } }); if (bi < 0) break; sizes[bi].ds = Math.max(20, sizes[bi].ds * .9); sizeOf(sizes[bi], bi); }
    for (let k = 0; k < 20 && n <= 24 && pitchSum() < usable * (n < 18 ? .8 : .76); k++) sizes.forEach((s, i) => { s.ds = Math.min(96, s.ds * 1.07); sizeOf(s, i); });
    const rectOf = (x, y, s) => ({ x1: x - s.w / 2, y1: y - s.h / 2, x2: x + s.w / 2, y2: y + s.h / 2 });
    const gapTo = (r, q) => Math.max(q.x1 - r.x2, r.x1 - q.x2, q.y1 - r.y2, r.y1 - q.y2);
    /* MaxRects free-space packing in inflated coords (each note
       inflated by packGap, so packed notes keep a clear gap).
       Steps place in spoken order, each near the previous one —
       the human zigzag — with the flow direction flipping at
       the page edges, down and back like a lecturer's hand. */
    const BX = X0 - packGap / 2, BY = Y0 - packGap / 2, BWd = (X1 - X0) + packGap, BHd = (Y1 - Y0) + packGap;
    let free = [{ x: BX, y: BY, w: BWd, h: BHd }];
    const splitFree = p => {
      const out = [];
      for (const f of free) {
        if (p.x >= f.x + f.w || p.x + p.w <= f.x || p.y >= f.y + f.h || p.y + p.h <= f.y) { out.push(f); continue; }
        if (p.x > f.x) out.push({ x: f.x, y: f.y, w: p.x - f.x, h: f.h });
        if (p.x + p.w < f.x + f.w) out.push({ x: p.x + p.w, y: f.y, w: f.x + f.w - (p.x + p.w), h: f.h });
        if (p.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: p.y - f.y });
        if (p.y + p.h < f.y + f.h) out.push({ x: f.x, y: p.y + p.h, w: f.w, h: f.y + f.h - (p.y + p.h) });
      }
      free = out.filter((f, i) => f.w > 2 && f.h > 2 && !out.some((g, j) => j !== i && f.x >= g.x && f.y >= g.y && f.x + f.w <= g.x + g.w && f.y + f.h <= g.y + g.h));
    };
    if (titleRect) splitFree({ x: titleRect.x1 - packGap / 2, y: titleRect.y1 - packGap / 2, w: (titleRect.x2 - titleRect.x1) + packGap, h: (titleRect.y2 - titleRect.y1) + packGap });
    const packWith = (orderList, usePrev, fitHeavy) => {
      let freeL = [{ x: BX, y: BY, w: BWd, h: BHd }];
      const splitL = p => {
        const out = [];
        for (const f of freeL) {
          if (p.x >= f.x + f.w || p.x + p.w <= f.x || p.y >= f.y + f.h || p.y + p.h <= f.y) { out.push(f); continue; }
          if (p.x > f.x) out.push({ x: f.x, y: f.y, w: p.x - f.x, h: f.h });
          if (p.x + p.w < f.x + f.w) out.push({ x: p.x + p.w, y: f.y, w: f.x + f.w - (p.x + p.w), h: f.h });
          if (p.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: p.y - f.y });
          if (p.y + p.h < f.y + f.h) out.push({ x: f.x, y: p.y + p.h, w: f.w, h: f.y + f.h - (p.y + p.h) });
        }
        freeL = out.filter((f, i) => f.w > 2 && f.h > 2 && !out.some((g, j) => j !== i && f.x >= g.x && f.y >= g.y && f.x + f.w <= g.x + g.w && f.y + f.h <= g.y + g.h));
      };
      if (titleRect) splitL({ x: titleRect.x1 - packGap / 2, y: titleRect.y1 - packGap / 2, w: (titleRect.x2 - titleRect.x1) + packGap, h: (titleRect.y2 - titleRect.y1) + packGap });
      const out = new Array(n);
      let fallback = false, dirL = 1;
      for (const i of orderList) {
        const s = { ...sizes[i] };
        let spot = null;
        for (let shrink = 0; shrink < 14 && !spot; shrink++) {
          if (shrink) { s.ds = Math.max(20, Math.round(s.ds * .93)); sizeOf(s, i); }
          const W = s.w + packGap, H = s.h + packGap;
          const prev = usePrev && i > 0 ? out[i - 1] : null;
          let bestScore = Infinity;
          for (const f of freeL) {
            if (f.w < W || f.h < H) continue;
            for (const [px, py] of [[f.x, f.y], [f.x + f.w - W, f.y], [f.x, f.y + f.h - H], [f.x + f.w - W, f.y + f.h - H]]) {
              const cx = px + packGap / 2 + s.w / 2, cy = py + packGap / 2 + s.h / 2;
              const shortLeft = Math.min(f.w - W, f.h - H);
              const waste = (f.w * f.h - W * H) / 1000;
              let score = shortLeft * (usePrev ? (fitHeavy ? 1.6 : .7) : 3) + waste * (usePrev ? .12 : .08) + rnd() * (usePrev ? 6 : 3);
              if (prev) {
                /* v179 (Ajju 2026-12-06): steps are drawn side by
                   side as the explanation goes — the next step
                   lands beside the previous one, so the small
                   arrow can sit in the nearest-side gap. */
                score += Math.hypot(cx - prev.x, cy - prev.y) * (fitHeavy ? 1.1 : 2.4);
                if ((cx - prev.x) * dirL < -24) score += 22;
                if (cy < prev.y - 34) score += 12;
              } else if (usePrev) score += cy * .3;
              if (score < bestScore) { bestScore = score; spot = { px, py, cx, cy }; }
            }
          }
        }
        if (!spot) { fallback = true; const H = s.h + packGap; spot = { px: BX, py: BY + BHd - H, cx: X0 + s.w / 2, cy: Y1 - s.h / 2 }; }
        splitL({ x: spot.px, y: spot.py, w: s.w + packGap, h: s.h + packGap });
        out[i] = { s, x: spot.cx, y: spot.cy };
        if (spot.cx > X1 - 72) dirL = -1; else if (spot.cx < X0 + 72) dirL = 1;
      }
      return { pts: out, fallback };
    };
    /* spoken-order zigzag packing first; size-sorted packing
       only if the zigzag cannot fit every note */
    let packed = packWith(sizes.map((s, i) => i), true, false);
    if (packed.fallback) packed = packWith(sizes.map((s, i) => i), true, true);
    if (packed.fallback) packed = packWith(sizes.map((s, i) => i).sort((a, b) => (sizes[b].w + packGap) * (sizes[b].h + packGap) - (sizes[a].w + packGap) * (sizes[a].h + packGap)), false, false);
    const pts = packed.pts;
    /* snake-flow optimisation: swap/relocate steps (only moves
       that keep every gap) to shorten the spoken-order path —
       consecutive steps end up neighbours in a wandering human
       zigzag across the page, down and back, never a grid. */
    const flowCost = () => { let c = pts[0].y * 6; for (let i = 1; i < n; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); c += d + Math.max(0, d - 85) * 3 + Math.max(0, pts[i - 1].y - pts[i].y) * .6; } return c; };
    const fitsAt = (idx, x, y) => {
      const r = rectOf(x, y, pts[idx].s);
      if (r.x1 < X0 || r.x2 > X1 || r.y1 < Y0 || r.y2 > Y1) return false;
      if (titleRect && gapTo(r, titleRect) < minGap) return false;
      return pts.every((q, j) => j === idx || gapTo(r, rectOf(q.x, q.y, q.s)) >= minGap);
    };
    let cost = flowCost();
    for (let it = 0; it < 15000; it++) {
      const i = 1 + Math.floor(rnd() * (n - 1));
      if (rnd() < .55) {
        const j = 1 + Math.floor(rnd() * (n - 1));
        if (j === i) continue;
        const a = pts[i], b = pts[j];
        const ax = a.x, ay = a.y, bx = b.x, by = b.y;
        a.x = bx; a.y = by; b.x = ax; b.y = ay;
        if (fitsAt(i, a.x, a.y) && fitsAt(j, b.x, b.y)) {
          const nc = flowCost();
          if (nc < cost) cost = nc; else { a.x = ax; a.y = ay; b.x = bx; b.y = by; }
        } else { a.x = ax; a.y = ay; b.x = bx; b.y = by; }
      } else {
        const p = pts[i], prev = pts[i - 1], next = pts[Math.min(n - 1, i + 1)];
        let tx, ty;
        if (rnd() < .55) {
          /* flush beside the previous step (nearest side) */
          const pr = rectOf(prev.x, prev.y, prev.s), side = Math.floor(rnd() * 4);
          tx = side === 0 ? pr.x2 + minGap + p.s.w / 2 : side === 1 ? pr.x1 - minGap - p.s.w / 2 : prev.x + (rnd() - .5) * 30;
          ty = side === 2 ? pr.y2 + minGap + p.s.h / 2 : side === 3 ? pr.y1 - minGap - p.s.h / 2 : prev.y + (rnd() - .5) * 30;
        } else {
          tx = rnd() < .5 ? (prev.x + next.x) / 2 + (rnd() - .5) * 44 : prev.x + (rnd() - .5) * 76;
          ty = rnd() < .5 ? (prev.y + next.y) / 2 + (rnd() - .5) * 44 : prev.y + 14 + rnd() * 34;
        }
        if (fitsAt(i, tx, ty)) {
          const ox = p.x, oy = p.y; p.x = tx; p.y = ty;
          const nc = flowCost();
          if (nc < cost) cost = nc; else { p.x = ox; p.y = oy; }
        }
      }
    }
    /* roughen: feasibility-preserving nudges — notes settle
       unevenly like hand-placed rough notes, never touching. */
    const ptFits = (idx, x, y) => {
      const p = pts[idx], r = rectOf(x, y, p.s);
      if (r.x1 < X0 || r.x2 > X1 || r.y1 < Y0 || r.y2 > Y1) return false;
      if (titleRect && gapTo(r, titleRect) < minGap) return false;
      return pts.every((q, j) => j === idx || gapTo(r, rectOf(q.x, q.y, q.s)) >= minGap);
    };
    const anchor = pts.map(p => ({ x: p.x, y: p.y }));
    for (let it = 0; it < 5200; it++) {
      const idx = Math.floor(rnd() * pts.length), p = pts[idx];
      const tx = p.x + (rnd() - .5) * 30, ty = p.y + (rnd() - .5) * 30;
      if (Math.hypot(tx - anchor[idx].x, ty - anchor[idx].y) <= 26 && ptFits(idx, tx, ty)) { p.x = tx; p.y = ty; }
    }
    /* cell-fill: no large blank patch survives — notes move
       into empty board cells while the zigzag flow stays short */
    for (let pass = 0; pass < 3; pass++) {
      const cols = 10, rows = 18, cw = (X1 - X0) / cols, ch = (Y1 - Y0) / rows;
      const filled = new Set();
      pts.forEach(p => { const r = rectOf(p.x, p.y, p.s); for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) { const cx = X0 + (gx + .5) * cw, cy = Y0 + (gy + .5) * ch; if (cx > r.x1 - 4 && cx < r.x2 + 4 && cy > r.y1 - 4 && cy < r.y2 + 4) filled.add(gy * cols + gx); } });
      let movedAny = false;
      for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
        if (filled.has(gy * cols + gx)) continue;
        const cx = X0 + (gx + .5) * cw, cy = Y0 + (gy + .5) * ch;
        const cands = pts.map((p, i) => [Math.hypot(p.x - cx, p.y - cy), i]).sort((a, b) => a[0] - b[0]).slice(0, 6);
        for (const [, idx] of cands) {
          if (idx === 0) continue;
          const p = pts[idx], ox = p.x, oy = p.y, oc = flowCost();
          const tx = Math.max(X0 + p.s.w / 2, Math.min(X1 - p.s.w / 2, cx + (rnd() - .5) * 8)), ty = Math.max(Y0 + p.s.h / 2, Math.min(Y1 - p.s.h / 2, cy + (rnd() - .5) * 8));
          if (!ptFits(idx, tx, ty)) continue;
          p.x = tx; p.y = ty;
          if (flowCost() > oc + 20) { p.x = ox; p.y = oy; continue; }
          movedAny = true; break;
        }
      }
      if (!movedAny) break;
    }
    const nodes = pts.map((p, i) => N(Math.max(8 + p.s.w / 2, Math.min(312 - p.s.w / 2, Math.round(p.x))), Math.max(10 + p.s.h / 2, Math.min(552 - p.s.h / 2, Math.round(p.y))), p.s.w, p.s.h, { fs: p.s.fs, ds: p.s.ds, lh: p.s.lh, side: p.s.side, ...(i === 0 ? { hero: true } : {}) }));
    /* repair pass: any note still touching another (or out of
       bounds) is relocated to a verified free spot — the page
       is never shown with touching elements. */
    const nodeFits = (idx, x, y) => {
      const nd = nodes[idx], r = rectOf(x, y, nd);
      if (r.x1 < X0 || r.x2 > X1 || r.y1 < Y0 || r.y2 > Y1) return false;
      if (titleRect && gapTo(r, titleRect) < minGap) return false;
      return nodes.every((q, j) => j === idx || gapTo(r, rectOf(q.x, q.y, q)) >= minGap);
    };
    for (let round = 0; round < 90; round++) {
      let bad = -1;
      for (let j = 0; j < nodes.length && bad < 0; j++) if (!nodeFits(j, nodes[j].x, nodes[j].y)) bad = j;
      if (bad < 0) break;
      const nd = nodes[bad];
      let moved = false;
      for (let shrink = 0; shrink < 7 && !moved; shrink++) {
        if (shrink) { nd.ds = Math.max(20, Math.round(nd.ds * .93)); nd.h = nd.side ? Math.ceil(Math.max(nd.ds, nd.lh) + 7) : Math.ceil(nd.ds + 6.5 + nd.lh + 7); }
        let bestScore = Infinity, bestPos = null;
        const tryPos = (x, y) => {
          x = Math.round(x); y = Math.round(y);
          if (!nodeFits(bad, x, y)) return;
          const score = Math.hypot(x - nd.x, y - nd.y) + rnd() * 18;
          if (score < bestScore) { bestScore = score; bestPos = { x, y }; }
        };
        for (const q of nodes) {
          if (q === nd) continue;
          const qr = rectOf(q.x, q.y, q);
          tryPos(qr.x2 + minGap + nd.w / 2, q.y); tryPos(qr.x1 - minGap - nd.w / 2, q.y);
          tryPos(q.x, qr.y2 + minGap + nd.h / 2); tryPos(q.x, qr.y1 - minGap - nd.h / 2);
        }
        for (let c = 0; c < 400; c++) tryPos(X0 + nd.w / 2 + rnd() * (X1 - X0 - nd.w), Y0 + nd.h / 2 + rnd() * (Y1 - Y0 - nd.h));
        if (bestPos) { nd.x = bestPos.x; nd.y = bestPos.y; moved = true; }
      }
      if (!moved) break;
    }
    /* v179 (Ajju 2026-12-06): arrow marks like his references —
       ONE short small hand arrow in the middle of the gap
       between consecutive steps, just enough to read "after
       this step, this step" (MAKE MARKS -> MAKE MODELS style).
       No long connector curves across the board. The arrow
       lives only in clear gap space and touches no word,
       label or drawing; a gap too tight for a clear arrow
       gets no arrow rather than crowding. */
    const labelRects = nodes.map((nd, i) => skLabelRect(nd, steps[i]));
    const nodeRects = nodes.map(nd => skRect(nd));
    const els = nodes.map((nd, i) => [skDrawingRect(nd), labelRects[i]]);
    const segClear = (p, q, a, b) => {
      for (let i = 0; i < nodes.length; i++) {
        const lr = labelRects[i];
        if (skSegHitsRect(p, q, { x1: lr.x1 - 3, y1: lr.y1 - 3, x2: lr.x2 + 3, y2: lr.y2 + 3 })) return false;
        const dr = els[i][0];
        if (skSegHitsRect(p, q, { x1: dr.x1 - 2, y1: dr.y1 - 2, x2: dr.x2 + 2, y2: dr.y2 + 2 })) return false;
        if (i !== a && i !== b && skSegHitsRect(p, q, nodeRects[i])) return false;
      }
      if (titleRect && skSegHitsRect(p, q, { x1: titleRect.x1 - 2, y1: titleRect.y1 - 2, x2: titleRect.x2 + 2, y2: titleRect.y2 + 2 })) return false;
      return true;
    };
    const gapArrow = (a, b) => {
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      /* closest points between the two steps' real elements
         (drawing/label), not the padded note boxes */
      let pa2 = null, pb = null, bestD = Infinity;
      for (const ra of els[a]) for (const rb of els[b]) {
        const pa = { x: clamp((rb.x1 + rb.x2) / 2, ra.x1, ra.x2), y: clamp((rb.y1 + rb.y2) / 2, ra.y1, ra.y2) };
        const pb0 = { x: clamp(pa.x, rb.x1, rb.x2), y: clamp(pa.y, rb.y1, rb.y2) };
        const pa0 = { x: clamp(pb0.x, ra.x1, ra.x2), y: clamp(pb0.y, ra.y1, ra.y2) };
        const d = Math.hypot(pb0.x - pa0.x, pb0.y - pa0.y);
        if (d < bestD) { bestD = d; pa2 = pa0; pb = pb0; }
      }
      const dx = pb.x - pa2.x, dy = pb.y - pa2.y;
      const gap = Math.hypot(dx, dy);
      if (gap < 9) return null;
      const ux = dx / gap, uy = dy / gap;
      const len = Math.max(7, Math.min(13, gap - 7));
      const mx = (pa2.x + pb.x) / 2, my = (pa2.y + pb.y) / 2;
      const ang = Math.atan2(uy, ux), s = Math.min(5.5, len * .45);
      const r1 = v => Math.round(v * 10) / 10;
      /* try the gap midpoint first, then small nudges around it
         — the arrow stays a short mark near the middle of the
         gap, never a long connector. */
      /* Ajju 2026-12-06: steps sit side by side; the arrow goes
         on the nearest facing side, centred exactly in the
         middle of that gap (tiny sideways nudge only when a
         third note sits exactly on the centre spot). */
      const cands = [];
      for (const po of [0, -4, 4, -8, 8]) cands.push([mx - uy * po, my + ux * po]);
      for (const [cx, cy] of cands) {
        const p = { x: cx - ux * len / 2, y: cy - uy * len / 2 }, q = { x: cx + ux * len / 2, y: cy + uy * len / 2 };
        if (!segClear(p, q, a, b)) continue;
        const b1 = { x: q.x - s * Math.cos(ang - .5), y: q.y - s * Math.sin(ang - .5) };
        const b2 = { x: q.x - s * Math.cos(ang + .42), y: q.y - s * Math.sin(ang + .42) };
        if (!segClear(b1, q, a, b) || !segClear(b2, q, a, b)) continue;
        return { a, b, arrow: true, gap: true, poly: [[r1(p.x), r1(p.y)], [r1(q.x), r1(q.y)]] };
      }
      return null;
    };
    const links = [];
    for (let i = 1; i < n; i++) { const lk = gapArrow(i - 1, i); if (lk) links.push(lk); }
    return { nodes, links, under: "", w: BW, h: BH, dense: true, titleRect: titleRect || null };
  }
  switch (format) {
    case "timeline": {
      const xs = n === 1 ? [160] : Array.from({ length: n }, (_, i) => 52 + i * (216 / (n - 1)));
      const LV = [132, 316, 188, 372];
      const nodes = xs.map((x, i) => N(x, LV[i % 4], 72, 30));
      const links = xs.map((x, i) => ({ pts: [x, 252, x, LV[i % 4] + (LV[i % 4] < 252 ? 20 : -20)], b: i, arrow: false }));
      return { nodes, links, under: `<path class="sk-draw" pathLength="100" d="M22 253 Q157 249 292 252" stroke="#000000" stroke-width="1.7" fill="none" stroke-linecap="round"/><path d="M282 244 L296 252 L283 261" stroke="#000000" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` + xs.map((x, xi) => `<path d="${skWobEllipse(x, 252, 4, 3.6, xi * 7 + 3)}" fill="#000000" stroke="#000000" stroke-width="1"/>`).join("") };
    }
    case "pyramid": {
      const gap = n <= 5 ? 52 : 46;
      const nodes = Array.from({ length: n }, (_, i) => { const w = n === 1 ? 180 : 96 + i * (140 / (n - 1)); return N(160, 100 + i * gap, Math.round(w), 28, { icon: w >= 140 }); });
      return { nodes, links: [], under: "" };
    }
    case "venn": {
      const P = n <= 2 ? [[82, 222], [238, 222]] : n === 3 ? [[72, 196], [248, 196], [160, 232]] : [[70, 168], [250, 168], [160, 200], [160, 344], [76, 296], [244, 296], [160, 116], [160, 404]];
      const nodes = P.slice(0, n).map(p => N(p[0], p[1], 74, 28, { icon: false, shape: "label" }));
      const under = `<path class="sk-draw" pathLength="100" d="${skWobEllipse(122, 222, 86, 84, 31)}" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round"/><path class="sk-draw" pathLength="100" d="${skWobEllipse(198, 222, 85, 86, 47)}" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round"/>` + (n > 3 ? `<path class="sk-draw" pathLength="100" d="${skWobEllipse(160, 296, 80, 78, 59)}" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round"/>` : "");
      return { nodes, links: [], under };
    }
    case "coordinate": {
      const nodes = [], links = [];
      for (let i = 0; i < n; i++) {
        const px = n === 1 ? 170 : 92 + i * (188 / (n - 1));
        const py = n === 1 ? 250 : 348 - i * (196 / (n - 1));
        const lab = N(Math.max(64, Math.min(266, px - 30)), py - 32, 88, 34, { icon: false, shape: "label" });
        nodes.push(lab);
        const e = skEdgePoint(lab, { x: px, y: py });
        links.push({ pts: [px, py, px, 392], skip: i, dash: true }, { pts: [px, py, 52, py], skip: i, dash: true }, { pts: [px, py, e.x, e.y], b: i, dot: [px, py] });
      }
      return { nodes, links, under: `<path class="sk-draw" pathLength="100" d="M52 393 Q174 390 296 392 M53 392 Q50 244 52 96" stroke="#000000" stroke-width="1.7" fill="none" stroke-linecap="round"/><path d="M286 384 L298 392 L287 401 M44 106 L52 94 L61 105" stroke="#000000" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` };
    }
    case "diagram": {
      const nodes = Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + i * (2 * Math.PI / Math.max(1, n)); return N(Math.round(160 + 100 * Math.cos(a)), Math.round(258 + 130 * Math.sin(a)), 84, 26); });
      const center = { x: 160, y: 258, w: 62, h: 62, shape: "circle", icon: false };
      return { nodes, links: nodes.map((_, i) => ({ a: -1, b: i, arrow: false })), center, under: "" };
    }
    case "drawing": {
      const P = [[78, 322], [242, 322], [78, 404], [242, 404]];
      const nodes = [N(160, 166, 112, 112, { icon: false, shape: "circle", big: true })].concat(P.slice(0, Math.max(0, n - 1)).map(p => N(p[0], p[1], 100, 30)));
      return { nodes, links: nodes.slice(1).map((_, i) => ({ a: i < 2 ? 0 : i - 1, b: i + 1, arrow: false })), under: "" };
    }
    case "scene": {
      const P = [[84, 322], [236, 322], [84, 392], [236, 392]];
      const nodes = [N(160, 160, 112, 106, { icon: false, shape: "circle", big: true })].concat(P.slice(0, Math.max(0, n - 1)).map(p => N(p[0], p[1], 110, 30)));
      const links = nodes.slice(1).map((_, i) => ({ a: i < 2 ? 0 : i - 1, b: i + 1, arrow: false }));
      return { nodes, links, under: "" };
    }
    case "map": {
      const P = [[54, 398], [130, 336], [78, 272], [170, 224], [250, 170], [272, 104]];
      const m = Math.min(n, P.length);
      const nodes = P.slice(0, m).map(p => N(Math.max(62, Math.min(258, p[0] + (p[0] < 160 ? 66 : -66))), p[1] + 4, 96, 28));
      const links = [];
      for (let i = 1; i < m; i++) links.push({ pts: [P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]], a: i - 1, b: i, arrow: true, path: true });
      P.slice(0, m).forEach((p, i) => links.push({ pts: [p[0], p[1], nodes[i].x + (p[0] < 160 ? -58 : 58), nodes[i].y], b: i, dot: p }));
      return { nodes, links, under: "" };
    }
    case "compare": {
      const half = Math.ceil(n / 2);
      const nodes = Array.from({ length: n }, (_, i) => N(i < half ? 84 : 236, 112 + (i % half) * 56, 112, 32));
      return { nodes, links: [], under: `<path d="M160 88 Q157 258 161 428" stroke="#000000" stroke-width="1.45" stroke-dasharray="6 6" fill="none"/><path d="${skWobEllipse(160, 258, 16, 15, 83)}" fill="#FFFFFF" stroke="#000000" stroke-width="1.6" stroke-linecap="round"/>${skText(160, 262, "vs", 11, 91)}` };
    }
    default: {
      if (n > 8) {
        const rows = Math.ceil(n / 2);
        const nodes = Array.from({ length: n }, (_, i) => N(i < rows ? 84 : 236, 100 + (i % rows) * 54, 112, 30));
        const links = chain().filter(lk => lk.b !== rows);
        const yb = nodes[rows - 1].y, yt = nodes[rows].y;
        links.push({ pts: [154, yb, 160, yb], b: rows }, { pts: [160, yb, 160, yt], b: rows }, { pts: [160, yt, 166, yt], b: rows, arrow: true });
        return { nodes, links, under: "" };
      }
      const h = n <= 5 ? 32 : 28, gap = n <= 5 ? 60 : 42;
      const nodes = Array.from({ length: n }, (_, i) => N(160, 92 + i * gap, 150, h));
      return { nodes, links: chain(), under: "" };
    }
  }
}
function skPruneFarArrows(layout) {
  /* v188: an arrow mark belongs only between related steps
     sitting close together — a far pair gets no arrow rather
     than a long arrow across the board. */
  if (!layout || !layout.links) return layout;
  layout.links = layout.links.filter(lk => {
    if (!lk.arrow || lk.a == null || lk.a < 0 || lk.b == null) return true;
    const A = layout.nodes[lk.a], B = layout.nodes[lk.b];
    if (!A || !B) return true;
    return Math.hypot(B.x - A.x, B.y - A.y) <= 170;
  });
  return layout;
}
function skBuildLayout(v, steps0) {
  const steps = skCleanSteps(steps0);
  const mode = skDepthMode(v, steps0);
  /* v178: the title is woven into the rough page — its rect (in
     layout coords, mirroring skSvg's title size) is an obstacle
     the packer fills around, never a reserved empty band. */
  const titleUp = String((v && v.title) || "Visual lecture").slice(0, 34).toUpperCase();
  const tSize = skTitleFitSize(titleUp);
  const tw = skTitleWidthAt(titleUp, tSize);
  const titleRect = { x1: (180 - tw / 2) / SK_SX - 8, y1: (60 - tSize - 8) / SK_SY - 4, x2: (180 + tw / 2) / SK_SX + 8, y2: (64 - 8) / SK_SY + 4 };
  let format = skFormatFor(v);
  let layout = skPruneFarArrows(skLayoutFor(format, steps.length, steps, mode, 0, titleRect));
  layout.mode = mode; layout.titleW = tw;
  let issues = skGateCheck(layout, steps);
  if (issues.length && format !== "flowchart") { format = "flowchart"; layout = skPruneFarArrows(skLayoutFor(format, steps.length, steps, mode, 0, titleRect)); layout.mode = mode; issues = skGateCheck(layout, steps); }
  /* v171: touching elements cause wrong understanding — on any
     gap failure, re-space wider first, then simplify labels. */
  if (issues.some(i => i.startsWith("gap-") || i.startsWith("crowd-") || i.startsWith("overlap-"))) {
    layout = skPruneFarArrows(skLayoutFor("flowchart", steps.length, steps, mode, 36, titleRect)); layout.mode = mode;
    issues = skGateCheck(layout, steps);
  }
  if (issues.length) {
    const short = steps.map(s => ({ ...s, head: skHead(s).split(/\s+/).slice(0, 2).join(" ") }));
    layout = skPruneFarArrows(skLayoutFor("flowchart", steps.length, short, mode, 36, titleRect)); layout.mode = mode;
    issues = skGateCheck(layout, short);
    return { layout, format: "flowchart", issues, steps: short };
  }
  return { layout, format, issues, steps };
}
/* v163 (Ajju 2026-12-05): human rough explainer, not a computer
   one. Wobbly marker strokes with varying thickness, imperfect
   hand shapes, small doodles (stick figures, arrows, underlines,
   circles around key words), handwritten labels at slight angles,
   smaller denser elements. All v162 mistake gates still run on
   the same node rects before anything shows. */
function skJ(seed, amt) { const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return ((x - Math.floor(x)) - .5) * 2 * (amt || 1.6); }
function skWobLine(x1, y1, x2, y2, seed) {
  const mx = (x1 + x2) / 2 + skJ(seed, 3.4), my = (y1 + y2) / 2 + skJ(seed + 7, 3.4);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}
function skWobEllipse(cx, cy, rx, ry, seed) {
  const p = [];
  for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; p.push([cx + rx * Math.cos(a) + skJ(seed + k * 3, 1.9), cy + ry * Math.sin(a) + skJ(seed + k * 5, 1.9)]); }
  const mid = (a, b) => [((a[0] + b[0]) / 2).toFixed(1), ((a[1] + b[1]) / 2).toFixed(1)];
  let d = `M${mid(p[11], p[0])[0]} ${mid(p[11], p[0])[1]}`;
  for (let k = 0; k < 12; k++) { const m = mid(p[k], p[(k + 1) % 12]); d += ` Q${p[k][0].toFixed(1)} ${p[k][1].toFixed(1)} ${m[0]} ${m[1]}`; }
  /* hand circles rarely close perfectly — slight overshoot */
  return d + ` L${(Number(mid(p[11], p[0])[0]) + skJ(seed + 41, 1.8)).toFixed(1)} ${(Number(mid(p[11], p[0])[1]) + skJ(seed + 43, 1.8)).toFixed(1)}`;
}
/* v167 (Ajju 2026-12-05): hand-drawn strokes. Clean perfect
   geometry reads as computer-made, so every mark is re-drawn as
   a jittered multi-point path: no perfect straight lines, no
   perfect circles, stroke width varies along the mark with
   tapered ends, slight overshoot at joins, circles left a
   little open. Jitter stays small (<=1.6 units) so the v166
   no-line-on-word gate margin still holds on the board. */
function skHandSubpaths(d) {
  const toks = String(d).match(/[MLCQZ]|-?\d*\.?\d+/g) || [];
  const subs = [];
  let cur = null, cmd = "", i = 0, px = 0, py = 0, sx = 0, sy = 0;
  const num = () => Number(toks[i++]);
  const push = (x, y) => { cur.pts.push([x, y]); px = x; py = y; };
  while (i < toks.length) {
    if (/[MLCQZ]/.test(toks[i])) { cmd = toks[i++]; if (cmd === "Z") { if (cur) { cur.closed = true; push(sx, sy); } continue; } }
    if (cmd === "M") { sx = num(); sy = num(); cur = { pts: [[sx, sy]], closed: false }; subs.push(cur); px = sx; py = sy; cmd = "L"; }
    else if (cmd === "L") { const x = num(), y = num(); const dist = Math.hypot(x - px, y - py), steps = Math.max(1, Math.round(dist / 15)); for (let s = 1; s <= steps; s++) push(px + (x - px) * s / steps, py + (y - py) * s / steps); }
    else if (cmd === "C") { const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num(), ox = px, oy = py; for (let s = 1; s <= 8; s++) { const t = s / 8, u = 1 - t; push(u * u * u * ox + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x, u * u * u * oy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y); } }
    else if (cmd === "Q") { const x1 = num(), y1 = num(), x = num(), y = num(), ox = px, oy = py; for (let s = 1; s <= 6; s++) { const t = s / 6, u = 1 - t; push(u * u * ox + 2 * u * t * x1 + t * t * x, u * u * oy + 2 * u * t * y1 + t * t * y); } }
    else break;
  }
  return subs;
}
function skHandJitter(sub, seed, amt) {
  const pts = sub.pts.map((p, pi) => {
    const end = pi === 0 || pi === sub.pts.length - 1;
    const a = end ? amt * .3 : amt * .55;
    /* low-frequency wobble: neighbouring points drift together,
       like a hand moving, not per-point zigzag noise */
    return [p[0] + Math.sin(seed * .37 + pi * .3) * a, p[1] + Math.cos(seed * .53 + pi * .26) * a];
  });
  if (pts.length > 2) {
    const n = pts.length;
    const ext = (a, b, f) => [a[0] + (a[0] - b[0]) * f, a[1] + (a[1] - b[1]) * f];
    if (sub.closed) pts.push(ext(pts[0], pts[1], .12)); /* overshoot past the join */
    else { pts[0] = ext(pts[0], pts[1], .1); pts[n - 1] = ext(pts[n - 1], pts[n - 2], .14); }
  }
  return pts;
}
function skSmoothD(pts) {
  /* v171: reference marker strokes are smooth continuous lines,
     not faceted polylines — Catmull-Rom through the points. */
  if (pts.length < 3) return pts.map((p, pi) => `${pi ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
function skHandD(d, seed, amt) {
  return skHandSubpaths(d).map((sub, si) => skSmoothD(skHandJitter(sub, seed + si * 17, amt || 1.4))).join(" ");
}
function skHandEls(d, seed, w, dash) {
  let out = "";
  skHandSubpaths(d).forEach((sub, si) => {
    const pts = skHandJitter(sub, seed + si * 17, 1.6);
    if (pts.length < 2) return;
    out += `<path class="sk-draw" pathLength="100" d="${skSmoothD(pts)}" fill="none" stroke="#000000" stroke-width="${w.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  });
  return out;
}
function skHandCircle(cx, cy, rx, ry, seed, filled) {
  const pts = [];
  if (filled) {
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; pts.push([cx + rx * (1 + skJ(seed + k * 3, .12)) * Math.cos(a), cy + ry * (1 + skJ(seed + k * 5, .12)) * Math.sin(a)]); }
    return `<path class="sk-draw" pathLength="100" d="${pts.map((p, pi) => `${pi ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ")} Z" fill="#000000" stroke="#000000" stroke-width="1"/>`;
  }
  const start = skJ(seed, 2.4), sweep = 5.5 + Math.abs(skJ(seed + 9, .45));
  for (let k = 0; k <= 16; k++) { const a = start + sweep * k / 16; pts.push([cx + rx * (1 + skJ(seed + k * 3, .07)) * Math.cos(a) + skJ(seed + k * 7, .8), cy + ry * (1 + skJ(seed + k * 5, .07)) * Math.sin(a) + skJ(seed + k * 11, .8)]); }
  return `<path class="sk-draw" pathLength="100" d="${skSmoothD(pts)}" fill="none" stroke="#000000" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function skHandify(inner, seed) {
  let out = String(inner).replace(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"([^>]*)\/>/g, (m, cx, cy, r, attrs) => skHandCircle(Number(cx), Number(cy), Number(r), Number(r), seed + Number(cx), /fill="#000000"/.test(attrs)));
  out = out.replace(/<ellipse cx="([\d.]+)" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)"([^>]*)\/>/g, (m, cx, cy, rx, ry, attrs) => skHandCircle(Number(cx), Number(cy), Number(rx), Number(ry), seed + Number(cx) + 3, /fill="#000000"/.test(attrs)));
  out = out.replace(/<path d="([^"]+)"([^>]*)\/>/g, (m, d, attrs) => { const dm = /stroke-dasharray="([^"]+)"/.exec(attrs); return skHandEls(d, seed + d.length, 2.8, dm ? dm[1] : ""); });
  return out;
}
const SK_DOODLE = {
  sun: '<circle cx="50" cy="50" r="19"/><path d="M50 12 L52 24 M50 76 L48 88 M12 50 L24 52 M76 48 L88 50 M24 24 L32 33 M76 24 L68 33 M24 76 L33 68 M76 76 L67 67"/><circle cx="43" cy="47" r="2.4" fill="#000000"/><circle cx="57" cy="47" r="2.4" fill="#000000"/><path d="M42 58 Q50 64 58 57"/>',
  leaf: '<path d="M78 18 C42 22 22 44 25 78 C58 76 78 54 78 18Z"/><path d="M30 72 C44 52 58 38 72 26"/>',
  plant: '<path d="M50 90 L49 50"/><path d="M50 62 C36 62 28 52 27 40 C41 42 49 50 50 62Z"/><path d="M50 54 C64 54 72 44 73 32 C59 34 51 42 50 54Z"/><path d="M30 90 L70 89"/>',
  sprout: '<path d="M50 90 L50 58"/><path d="M50 60 C38 60 30 52 29 41 C42 42 49 50 50 60Z"/><path d="M50 54 C62 54 70 46 71 35 C58 36 51 44 50 54Z"/>',
  seed: '<ellipse cx="50" cy="64" rx="15" ry="21"/><path d="M50 46 C51 36 57 29 65 27"/>',
  root: '<path d="M50 10 L50 34"/><path d="M50 34 C49 52 43 64 33 77 M50 34 C51 56 50 70 50 86 M50 34 C51 52 57 64 67 76"/>',
  stem: '<path d="M50 92 L49 22"/><path d="M50 46 C39 46 33 38 32 30 C42 31 48 38 50 46Z"/><path d="M50 36 C61 36 67 28 68 20 C58 21 52 28 50 36Z"/>',
  tree: '<path d="M50 90 L50 58"/><path d="M50 14 C66 14 76 28 72 42 C84 50 80 68 64 70 L38 70 C22 68 18 50 29 41 C26 26 36 14 50 14Z"/><circle cx="42" cy="38" r="3"/><circle cx="61" cy="48" r="3"/>',
  flower: '<circle cx="50" cy="26" r="11"/><circle cx="29" cy="44" r="11"/><circle cx="71" cy="44" r="11"/><circle cx="39" cy="64" r="11"/><circle cx="61" cy="64" r="11"/><circle cx="50" cy="47" r="8"/><path d="M50 74 L50 93"/>',
  water: '<path d="M50 8 C61 23 68 32 68 43 C68 54 60 61 50 61 C40 61 32 54 32 43 C32 32 39 23 50 8Z"/><path d="M8 74 C20 65 32 83 44 74 C56 65 68 83 80 74 C86 70 90 71 94 74"/><path d="M8 89 C20 81 32 97 44 89 C56 81 68 97 80 89"/>',
  cloud: '<path d="M26 68 C14 66 12 50 24 45 C26 31 44 25 54 33 C68 27 84 38 82 52 C90 60 82 70 70 69 L30 69Z"/>',
  rain: '<path d="M26 44 C14 42 13 27 25 23 C28 11 44 7 53 14 C66 9 80 18 78 31 C86 38 79 46 68 45 L30 45Z"/><path d="M30 58 L26 72 M50 59 L46 73 M70 58 L66 72"/><path d="M14 88 C26 81 38 93 50 87 C62 81 74 93 86 87"/>',
  vapour: '<path d="M32 78 C27 64 38 56 32 42 C29 32 34 26 32 17 M54 80 C49 66 60 58 54 44 C51 34 56 28 54 19 M73 78 C68 64 79 56 73 42"/><path d="M14 90 C26 82 38 95 50 89 C62 82 74 95 86 89"/>',
  food: '<path d="M50 36 C58 24 73 22 79 34 C87 50 77 82 62 86 C56 88 52 84 50 84 C48 84 44 88 38 86 C23 82 13 50 21 34 C27 22 42 24 50 36Z"/><path d="M50 34 C50 24 54 16 62 12"/><path d="M62 14 C72 9 80 13 82 19 C74 25 64 23 62 14Z"/>',
  air: '<circle cx="34" cy="66" r="13"/><circle cx="58" cy="47" r="17"/><circle cx="75" cy="71" r="9"/><circle cx="44" cy="26" r="8"/>',
  cat: '<path d="M28 34 L35 12 L49 25 M72 34 L65 12 L51 25"/><circle cx="50" cy="54" r="28"/><circle cx="40" cy="50" r="2.6" fill="#000000"/><circle cx="60" cy="50" r="2.6" fill="#000000"/><path d="M46 61 L54 61 L50 67Z"/><path d="M50 67 C45 72 40 70 38 67 M50 67 C55 72 60 70 62 67"/><path d="M11 56 L28 59 M12 67 L29 64 M89 56 L72 59 M88 67 L71 64"/>',
  dog: '<path d="M24 24 C14 34 14 54 24 62 C30 52 30 34 24 24Z"/><path d="M76 24 C86 34 86 54 76 62 C70 52 70 34 76 24Z"/><circle cx="50" cy="50" r="27"/><circle cx="40" cy="46" r="2.6" fill="#000000"/><circle cx="60" cy="46" r="2.6" fill="#000000"/><ellipse cx="50" cy="61" rx="6" ry="4.4"/><path d="M50 66 C45 72 40 70 38 66 M50 66 C55 72 60 70 62 66"/>',
  fire: '<path d="M50 9 C56 26 72 34 72 56 C72 74 62 87 50 87 C38 87 28 74 28 56 C28 44 34 36 40 29 C42 37 46 41 50 43 C48 31 48 19 50 9Z"/><path d="M50 48 C55 56 60 60 60 68 C60 77 55 82 50 82 C45 82 40 77 40 68 C40 59 45 54 50 48Z"/>',
  earth: '<circle cx="50" cy="50" r="37"/><path d="M25 39 C33 29 46 31 44 40 C42 48 31 49 27 45Z"/><path d="M56 62 C64 55 77 58 75 67 C73 77 60 77 57 69Z"/><path d="M62 27 C68 23 75 27 73 32 C71 37 62 35 62 27Z"/>',
  moon: '<path d="M65 13 C44 21 34 38 38 56 C42 73 55 85 73 87 C57 93 38 87 28 69 C18 50 27 27 46 17 C52 14 59 12 65 13Z"/>',
  star: '<path d="M50 9 L61 38 L92 40 L67 59 L77 90 L50 71 L23 90 L33 59 L8 40 L39 38Z"/>',
  heart: '<path d="M50 85 C21 61 13 44 21 31 C28 19 44 19 50 31 C56 19 72 19 79 31 C87 44 79 61 50 85Z"/>',
  brain: '<path d="M35 77 C21 73 15 60 21 50 C13 41 19 25 31 23 C35 13 48 10 56 17 C66 9 79 17 79 28 C89 34 89 50 81 56 C85 67 77 79 66 79 L41 79Z"/><path d="M50 19 L50 77 M35 35 C41 31 46 35 44 42 M64 33 C58 29 53 35 56 42"/>',
  book: '<path d="M22 17 L46 23 L46 83 L22 77Z"/><path d="M78 17 L54 23 L54 83 L78 77Z"/><path d="M50 23 L50 83"/>',
  clock: '<circle cx="50" cy="50" r="37"/><path d="M50 50 L50 29 M50 50 L65 57"/><circle cx="50" cy="50" r="3" fill="#000000"/>',
  fish: '<path d="M14 52 C30 35 52 31 67 44 L87 31 L83 52 L87 73 L67 60 C52 73 30 69 14 52Z"/><circle cx="30" cy="48" r="3" fill="#000000"/><path d="M39 44 C44 52 44 59 39 67"/>',
  thought: '<path d="M28 62 C15 58 13 41 25 35 C27 21 44 15 54 23 C66 13 83 23 81 36 C93 42 89 59 77 61 C75 73 60 77 52 69 C42 77 30 71 28 62Z"/><circle cx="38" cy="46" r="2.6" fill="#000000"/><circle cx="54" cy="40" r="2.6" fill="#000000"/><circle cx="68" cy="48" r="2.6" fill="#000000"/>',
  emotion: '<circle cx="50" cy="50" r="35"/><circle cx="38" cy="44" r="2.8" fill="#000000"/><circle cx="62" cy="44" r="2.8" fill="#000000"/><path d="M35 61 C43 71 57 71 65 61"/>',
  behavior: '<circle cx="50" cy="19" r="10"/><path d="M50 30 L46 55 M50 37 L29 49 M50 37 L73 30 M46 55 L33 81 M46 55 L65 77"/><path d="M23 88 L81 87"/>',
  person: '<circle cx="50" cy="19" r="10"/><path d="M50 30 L50 56 M50 38 L31 48 M50 38 L69 48 M50 56 L36 82 M50 56 L64 82"/>',
  cue: '<path d="M50 13 C58 25 62 31 62 41 C62 49 58 54 50 54 C42 54 38 49 38 41 C38 31 42 25 50 13Z"/><path d="M34 70 C44 64 56 64 66 70 M28 82 C42 74 58 74 72 82"/>',
  reward: '<path d="M50 9 L60 34 L87 36 L66 53 L73 81 L50 66 L27 81 L34 53 L13 36 L40 34Z"/><path d="M42 48 L48 54 L59 41"/>',
  gear: '<circle cx="50" cy="50" r="17"/><circle cx="50" cy="50" r="7"/><path d="M50 12 L50 24 M50 76 L50 88 M12 50 L24 50 M76 50 L88 50 M23 23 L32 32 M68 68 L77 77 M77 23 L68 32 M32 68 L23 77"/>',
  petrol: '<path d="M50 8 L72 44 L72 62 L28 62 L28 44Z"/><path d="M28 62 L40 82 L60 82 L72 62 M40 58 L50 46 L60 58"/>',
  piston: '<path d="M28 14 L72 14 L72 34 L28 34Z M34 34 L34 48 L66 48 L66 34 M50 48 L50 66"/><circle cx="50" cy="76" r="10"/><path d="M50 66 L50 76"/>',
  crank: '<circle cx="50" cy="50" r="12"/><path d="M50 50 L74 30 M74 30 L74 16 M50 50 L30 66 M18 88 L82 88"/>',
  sparkplug: '<path d="M44 8 L56 8 L56 34 L44 34Z M40 34 L60 34 L60 46 L40 46Z M47 46 L47 58 L58 58 M58 58 L50 70 L62 70 L52 84"/>',
  wheel: '<circle cx="50" cy="50" r="36"/><circle cx="50" cy="50" r="7"/><path d="M50 14 L50 43 M50 57 L50 86 M14 50 L43 50 M57 50 L86 50 M25 25 L45 45 M55 55 L75 75 M75 25 L55 45 M45 55 L25 75"/>',
  chain: '<circle cx="24" cy="50" r="11"/><circle cx="50" cy="50" r="11"/><circle cx="76" cy="50" r="11"/><path d="M35 50 L39 50 M61 50 L65 50"/>',
  engine: '<path d="M22 34 L66 34 L66 74 L22 74Z M66 44 L80 44 L80 64 L66 64 M30 34 L30 24 L52 24 L52 34 M34 84 L34 74 M58 84 L58 74"/>',
  data: '<path d="M23 19 L77 18 L78 81 L22 82Z"/><path d="M34 35 L66 34 M34 49 L57 48 M34 63 L63 62"/>',
  result: '<circle cx="50" cy="50" r="35"/><path d="M33 51 L46 64 L69 37"/>',
  check: '<circle cx="50" cy="50" r="35"/><path d="M33 51 L46 64 L69 37"/>',
  scale: '<path d="M50 15 L50 73 M25 31 L75 30"/><path d="M25 31 L13 52 L37 52Z"/><path d="M75 30 L63 52 L87 52Z"/><path d="M35 82 L65 82 L57 71 L43 71Z"/>',
  weight: '<path d="M35 35 C35 23 65 23 65 35 L75 77 C75 85 25 85 25 77Z"/><circle cx="50" cy="58" r="12"/>',
  number: '<path d="M21 19 L79 18 L80 81 L20 82Z"/><path d="M38 35 L62 34 L48 65 L62 65"/>',
  question: '<circle cx="50" cy="50" r="35"/><path d="M39 39 C41 29 58 27 61 36 C64 44 56 48 50 53 L50 61"/><circle cx="50" cy="73" r="3" fill="#000000"/>',
  idea: '<path d="M50 13 C65 13 75 24 75 38 C75 49 68 55 62 61 L62 69 L38 69 L38 61 C32 55 25 49 25 38 C25 24 35 13 50 13Z"/><path d="M41 77 L59 77 M44 86 L56 86"/>',
  spark: '<path d="M50 7 L57 36 L89 29 L64 50 L91 65 L60 63 L65 93 L50 67 L35 93 L40 63 L9 65 L36 50 L11 29 L43 36Z"/>',
  magnet: '<path d="M29 19 L29 53 C29 69 40 81 50 81 C60 81 71 69 71 53 L71 19 L54 19 L54 51 C54 57 46 57 46 51 L46 19Z"/><path d="M29 33 L46 33 M54 33 L71 33"/>',
  battery: '<path d="M17 31 L78 30 L79 69 L16 70Z"/><path d="M80 43 L87 43 L87 57 L80 57"/><path d="M50 39 L42 54 L50 54 L45 65 L58 50 L50 50Z"/>',
  shield: '<path d="M50 11 L77 21 L77 46 C77 67 64 81 50 89 C36 81 23 67 23 46 L23 21Z"/><path d="M37 50 L47 60 L65 39"/>',
  key: '<circle cx="34" cy="50" r="19"/><path d="M50 50 L85 49 M73 49 L73 63 M85 49 L85 67"/>',
  lock: '<path d="M25 43 L75 42 L76 83 L24 84Z"/><path d="M35 42 L35 33 C35 21 65 21 65 33 L65 42"/><circle cx="50" cy="60" r="6"/>',
  map: '<path d="M15 25 L38 17 L62 25 L85 17 L85 77 L62 85 L38 77 L15 85Z"/><path d="M38 17 L38 77 M62 25 L62 85"/><path d="M25 62 C38 45 53 57 65 37" stroke-dasharray="6 5"/><circle cx="65" cy="37" r="5"/>',
  bridge: '<path d="M11 69 C34 45 66 45 89 69"/><path d="M11 70 L89 70 M27 58 L27 77 M50 51 L50 77 M73 58 L73 77"/><path d="M9 87 C25 80 37 93 50 87 C63 81 75 93 91 87"/>',
  ladder: '<path d="M35 13 L34 87 M65 12 L66 88"/><path d="M34 31 L66 30 M34 49 L66 48 M34 67 L66 66"/>',
  pyramid: '<path d="M50 13 L89 83 L11 83Z"/><path d="M29 60 L71 60 M39 42 L61 42"/>',
  cube: '<path d="M50 13 L81 31 L81 67 L50 87 L19 67 L19 31Z"/><path d="M19 31 L50 48 L81 31 M50 48 L50 87"/>',
  cylinder: '<ellipse cx="50" cy="25" rx="27" ry="11"/><path d="M23 25 L23 71 C23 82 77 82 77 71 L77 25"/>',
  snow: '<path d="M50 13 L50 87 M19 33 L81 67 M81 33 L19 67"/><path d="M50 13 L41 24 M50 13 L59 24 M50 87 L41 76 M50 87 L59 76"/>',
  mountain: '<path d="M9 83 L38 35 L55 57 L67 43 L91 83Z"/><path d="M38 35 L47 47 L38 53 L31 46Z"/><circle cx="77" cy="23" r="8"/>',
  bird: '<path d="M23 58 C34 37 57 31 73 42 L87 37 L77 50 C75 67 58 79 41 73 C31 69 23 65 23 58Z"/><circle cx="67" cy="45" r="2.8" fill="#000000"/><path d="M43 73 L39 85 M54 73 L54 85"/>',
  house: '<path d="M19 52 L50 23 L81 52"/><path d="M29 51 L71 50 L71 85 L29 86Z"/><path d="M44 85 L44 65 L57 65 L57 85"/><path d="M34 59 L41 59 L41 66 L34 66Z M60 59 L67 59 L67 66 L60 66Z"/>',
  car: '<path d="M19 62 L27 41 L65 41 L79 62"/><path d="M13 59 L87 58 L87 77 L13 78Z"/><circle cx="31" cy="79" r="8"/><circle cx="69" cy="79" r="8"/>',
  phone: '<path d="M31 13 L69 12 L70 87 L30 88Z"/><path d="M37 23 L63 22 L63 69 L37 70Z"/><circle cx="50" cy="78" r="3"/>',
  computer: '<path d="M17 23 L83 22 L84 67 L16 68Z"/><path d="M23 29 L77 28 L77 61 L23 62Z"/><path d="M50 68 L50 77 M33 83 L67 83"/>',
  robot: '<path d="M25 31 L75 30 L76 71 L24 72Z"/><circle cx="41" cy="50" r="3.4" fill="#000000"/><circle cx="59" cy="50" r="3.4" fill="#000000"/><path d="M41 63 L59 63 M50 30 L50 19"/><circle cx="50" cy="14" r="5"/>',
  eye: '<path d="M7 50 C25 25 75 25 93 50 C75 75 25 75 7 50Z"/><circle cx="50" cy="50" r="18"/><circle cx="50" cy="50" r="8" fill="#000000"/>',
  blocks: '<path d="M15 57 L44 56 L45 85 L14 86Z"/><path d="M49 57 L78 56 L79 85 L48 86Z"/><path d="M32 25 L61 24 L62 53 L31 54Z"/>',
  speech: '<path d="M17 23 L83 22 L84 61 L53 61 L35 81 L35 61 L16 62Z"/><circle cx="35" cy="42" r="3" fill="#000000"/><circle cx="50" cy="42" r="3" fill="#000000"/><circle cx="65" cy="42" r="3" fill="#000000"/>',
  pencil: '<path d="M62 11 L87 36 L41 83 L17 87 L21 63Z"/><path d="M56 19 L79 42"/><path d="M21 63 L41 83"/>',
  chart: '<path d="M15 17 L85 16 L86 79 L14 80Z"/><path d="M25 71 L75 71"/><path d="M29 71 L29 53 M45 71 L45 41 M61 71 L61 29"/><path d="M27 46 L46 34 L65 25"/>',
  target: '<circle cx="50" cy="50" r="36"/><circle cx="50" cy="50" r="24"/><circle cx="50" cy="50" r="11"/><path d="M50 50 L81 19"/><path d="M81 19 L70 21 L79 30Z"/>',
  circle: '<path d="M50 16 C70 15 84 30 84 50 C84 70 69 84 50 84 C31 84 16 69 16 50 C16 31 31 17 50 16Z"/>',
  box: '<path d="M19 19 L81 18 L82 81 L18 82Z"/>',
  triangle: '<path d="M50 15 L87 83 L13 83Z"/>',
  iceberg: '<path d="M19 57 C34 50 44 61 57 55 C71 49 81 57 91 53"/><path d="M35 55 L50 19 L67 55 L61 77 L50 87 L39 77Z"/><path d="M35 55 L67 55"/>',
  /* v169: the full Make Models vocabulary — every visual form
     from the references has a drawing Julie can pick. */
  venn: '<circle cx="38" cy="50" r="24"/><circle cx="62" cy="50" r="24"/>',
  timeline: '<path d="M10 58 L88 58"/><path d="M80 50 L90 58 L80 66"/><path d="M24 58 L24 44 M44 58 L44 44 M64 58 L64 44"/><circle cx="24" cy="38" r="5"/><circle cx="44" cy="38" r="5"/><circle cx="64" cy="38" r="5"/>',
  coordinate: '<path d="M50 12 L50 88 M12 50 L88 50"/><path d="M50 12 L43 22 M50 12 L57 22 M88 50 L78 43 M88 50 L78 57"/><path d="M24 76 C38 70 44 44 58 34 C66 28 72 26 80 25"/>',
  cycle: '<path d="M50 13 C71 13 85 29 85 48"/><path d="M85 48 L72 41 M85 48 L74 59"/><path d="M50 87 C29 87 15 71 15 52"/><path d="M15 52 L28 59 M15 52 L26 41"/>',
  compare: '<path d="M50 14 L50 86"/><path d="M22 30 L40 30 L40 62 L22 62Z"/><path d="M60 42 L78 42 L78 62 L60 62Z"/><path d="M16 74 L84 74"/>',
  journey: '<path d="M14 82 C30 60 38 70 50 50 C62 30 72 36 84 20" stroke-dasharray="6 5"/><circle cx="14" cy="82" r="5"/><path d="M84 20 C78 12 90 10 90 19 C90 27 84 33 84 33 C84 33 78 27 78 19"/>',
  framework: '<path d="M14 24 L42 24 L42 50 L14 50Z"/><path d="M58 24 L86 24 L86 50 L58 50Z"/><path d="M36 62 L64 62 L64 86 L36 86Z"/><path d="M42 37 L58 37 M50 50 L50 62"/>',
  mindmap: '<circle cx="50" cy="50" r="13"/><path d="M50 37 C46 26 38 20 28 18 M60 42 C70 36 78 34 86 36 M58 60 C66 68 72 72 80 74 M42 60 C34 68 28 72 20 74"/><circle cx="24" cy="17" r="6"/><circle cx="88" cy="36" r="6"/><circle cx="84" cy="76" r="6"/><circle cx="16" cy="76" r="6"/>',
  scene: '<circle cx="76" cy="22" r="9"/><path d="M8 84 L36 44 L52 64 L64 50 L92 84Z"/><path d="M20 34 C26 28 34 30 36 36 C44 31 52 36 50 42"/>',
  portrait: '<circle cx="50" cy="38" r="19"/><path d="M43 34 L43 35 M57 34 L57 35"/><path d="M43 46 C47 50 53 50 57 46"/><path d="M24 86 C28 68 72 68 76 86"/>',
  flowchart: '<path d="M36 12 L64 12 L64 32 L36 32Z"/><path d="M50 32 L50 44"/><path d="M50 44 L66 58 L50 72 L34 58Z"/><path d="M50 72 L50 82"/>'
};
function skDoodle(kind, x, y, s) {
  const d = SK_DOODLE[kind] || SK_DOODLE.spark;
  const rot = skJ(x * 3 + y, 4).toFixed(1);
  /* v167: imperfect hand proportions — slight non-uniform scale */
  const sx = (s / 100) * (1 + skJ(x + y * 3, .05)), sy = (s / 100) * (1 + skJ(x * 5 + y, .05));
  return `<g transform="translate(${x} ${y}) rotate(${rot}) translate(${(-s / 2).toFixed(1)} ${(-s / 2).toFixed(1)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})" fill="none" stroke="#000000" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${skHandify(d, Math.round(x * 3 + y * 7 + String(kind).length * 13))}</g>`;
}
/* v170 (Ajju 2026-12-05): board words are DRAWN, not typeset.
   Wobbling a computer font is not hand-lettering — his verdict
   on v169. Every letter and number is now built from marker
   strokes: hand-shaped capitals in the Verbal to Visual style
   (tall, slightly condensed, thick-thin strokes with tapered
   ends), each letter drawn live stroke by stroke. Glyph space:
   cap height 10 units, baseline y=10; entry = [advance, strokes]
   where each stroke is a list of [x,y] points. */
const SK_GLYPH = {
  A: [5.6, [[[.3, 10], [2.8, .3], [5.3, 10]], [[1.5, 6.9], [4.1, 6.7]]]],
  B: [5.2, [[[1, .3], [.9, 10]], [[.9, .5], [3.2, .4], [4.4, 1.5], [4.3, 3.2], [3, 4.4], [.9, 4.5]], [[.9, 4.5], [3.4, 4.5], [4.7, 6], [4.5, 8.3], [3.2, 9.9], [.9, 10]]]],
  C: [5.2, [[[4.7, 2], [3.6, .6], [2, 1], [1, 3.2], [1, 6.6], [2, 9], [3.7, 9.8], [4.8, 8.4]]]],
  D: [5.4, [[[1, .3], [.9, 10]], [[.9, .4], [3, .4], [4.7, 2], [4.9, 5], [4.5, 8], [3, 9.9], [.9, 10]]]],
  E: [4.8, [[[4.4, .4], [1, .4], [.9, 10], [4.5, 10]], [[.9, 5], [3.5, 4.9]]]],
  F: [4.6, [[[4.4, .4], [1, .4], [.9, 10]], [[.9, 4.9], [3.4, 4.9]]]],
  G: [5.4, [[[4.9, 2.1], [3.8, .6], [2, 1.1], [1, 3.4], [1, 6.7], [2.1, 9.1], [3.9, 9.8], [5, 8.7], [5, 6.2], [3.3, 6.1]]]],
  H: [5.6, [[[1, .3], [.9, 10]], [[4.7, .3], [4.6, 10]], [[.9, 5.1], [4.6, 5]]]],
  I: [2.6, [[[1.3, .4], [1.3, 9.9]], [[.5, .4], [2.1, .4]], [[.5, 9.9], [2.1, 9.9]]]],
  J: [4.2, [[[3.8, .4], [3.8, 7.4], [3, 9.5], [1.6, 9.9], [.7, 8.8]]]],
  K: [5.4, [[[1, .3], [.9, 10]], [[4.6, .4], [1.2, 5]], [[2, 4.1], [4.9, 10]]]],
  L: [4.6, [[[1, .3], [.9, 9.6], [1.3, 10], [4.3, 9.9]]]],
  M: [6.8, [[[.5, 10], [.6, .4], [3.4, 5], [6.2, .4], [6.3, 10]]]],
  N: [5.8, [[[.7, 10], [.8, .4], [5, 9.5], [5.1, .4]]]],
  O: [5.6, [[[2.9, .3], [4.4, 1], [5, 3.2], [4.9, 6.4], [4, 8.8], [2.7, 9.9], [1.3, 8.8], [.6, 6.2], [.7, 3.2], [1.6, 1.1], [2.9, .4]]]],
  P: [5.2, [[[1, 10], [.9, .3]], [[.9, .4], [3.4, .3], [4.6, 1.7], [4.4, 3.7], [3.2, 4.9], [.9, 4.9]]]],
  Q: [5.8, [[[2.9, .3], [4.4, 1], [5, 3.2], [4.9, 6.4], [4, 8.8], [2.7, 9.9], [1.3, 8.8], [.6, 6.2], [.7, 3.2], [1.6, 1.1], [2.9, .4]], [[3.3, 7.4], [5.4, 10.4]]]],
  R: [5.4, [[[1, 10], [.9, .3]], [[.9, .4], [3.4, .3], [4.6, 1.7], [4.4, 3.7], [3.2, 4.9], [.9, 4.9]], [[3, 4.9], [5, 10]]]],
  S: [5, [[[4.4, 1.9], [3.3, .5], [1.7, .9], [1.1, 2.7], [2, 4.5], [3.8, 5.7], [4.5, 7.3], [3.8, 9.2], [2.2, 9.9], [.7, 8.7]]]],
  T: [5.2, [[[.3, .5], [4.9, .4]], [[2.6, .4], [2.6, 10]]]],
  U: [5.6, [[[.8, .3], [.8, 6.6], [1.6, 9.1], [2.8, 9.9], [4, 9.1], [4.8, 6.6], [4.8, .3]]]],
  V: [5.6, [[[.3, .3], [2.8, 10], [5.3, .3]]]],
  W: [7.4, [[[.2, .3], [1.7, 10], [3.6, 3.4], [5.5, 10], [7.2, .3]]]],
  X: [5.4, [[[.5, .3], [4.9, 10]], [[4.9, .3], [.5, 10]]]],
  Y: [5.4, [[[.4, .3], [2.7, 4.5], [5, .3]], [[2.7, 4.5], [2.7, 10]]]],
  Z: [5.2, [[[.5, .5], [4.7, .4], [.7, 9.7], [4.9, 9.8]]]],
  "0": [5, [[[2.7, .3], [4.1, 1.1], [4.6, 3.4], [4.4, 6.5], [3.5, 8.9], [2.3, 9.9], [1.1, 8.7], [.6, 6], [.7, 3.2], [1.5, 1.1], [2.7, .4]]]],
  "1": [3.2, [[[1, 2.3], [2.1, .4], [2.1, 10]], [[1, 10], [3, 10]]]],
  "2": [4.9, [[[.8, 2.4], [2, .6], [3.8, .8], [4.4, 2.7], [3.2, 5.3], [.8, 9.8], [4.6, 9.8]]]],
  "3": [4.9, [[[.9, 1.3], [2.9, .4], [4.3, 1.7], [3.9, 3.7], [2.5, 4.8], [4.1, 5.5], [4.5, 7.7], [3.4, 9.7], [1.4, 9.6], [.7, 8.6]]]],
  "4": [5.2, [[[3.4, 10], [3.4, .3], [.6, 7.1], [4.9, 7.1]]]],
  "5": [4.9, [[[4.3, .4], [1.1, .4], [.9, 4.3], [3, 3.9], [4.5, 5.5], [4.3, 8.1], [2.7, 9.8], [.9, 9.3], [.6, 8.2]]]],
  "6": [5, [[[4.1, 1.6], [2.3, .6], [1.1, 2.5], [.7, 6.1], [1.4, 8.9], [2.9, 9.9], [4.4, 8.7], [4.5, 6.3], [3.2, 4.9], [1.4, 5.5], [.8, 7]]]],
  "7": [4.7, [[[.6, .4], [4.5, .4], [2.5, 10]]]],
  "8": [5, [[[2.5, 4.9], [1.2, 3.6], [1.4, 1.4], [2.7, .4], [4, 1.3], [3.9, 3.4], [2.5, 4.9], [1.1, 6.4], [1.3, 8.7], [2.7, 9.9], [4.1, 8.8], [4.2, 6.5], [2.5, 4.9]]]],
  "9": [5, [[[1, 8.4], [2.9, 9.5], [4.2, 7.5], [4.5, 3.8], [3.8, 1.2], [2.3, .4], [.9, 1.4], [.9, 3.7], [2.1, 5.1], [4, 4.5], [4.5, 3.2]]]],
  " ": [3, []],
  ".": [2, [[[1, 9.5], [1.05, 9.9]]]],
  ",": [2.2, [[[1.3, 8.4], [.9, 10.9]]]],
  "'": [1.9, [[[1.1, .4], [.8, 2.4]]]],
  "-": [3.3, [[[.3, 5.2], [3, 5]]]],
  "+": [4.2, [[[2.1, 2.4], [2.1, 7.6]], [[.5, 5], [3.7, 5]]]],
  "/": [3.4, [[[2.9, .4], [.5, 10]]]],
  "(": [2.7, [[[2.2, .4], [1.1, 2.6], [.9, 5.2], [1.1, 7.8], [2.2, 9.8]]]],
  ")": [2.7, [[[.5, .4], [1.6, 2.6], [1.8, 5.2], [1.6, 7.8], [.5, 9.8]]]],
  ":": [2, [[[1, 3.4], [1.05, 3.8]], [[1, 8.2], [1.05, 8.6]]]],
  "!": [2, [[[1, .4], [1, 6.6]], [[1, 9.5], [1.05, 9.9]]]],
  "?": [4.6, [[[.9, 2.2], [2, .6], [3.8, .8], [4.3, 2.7], [3, 4.5], [2.3, 6]], [[2.3, 9.4], [2.35, 9.8]]]],
  "%": [7.6, [[[2, .6], [3.1, 1.2], [3, 2.7], [1.9, 3.3], [1, 2.5], [1.1, 1.2], [2, .7]], [[6.2, .4], [1.4, 9.8]], [[5.6, 6.6], [6.7, 7.2], [6.6, 8.7], [5.5, 9.3], [4.6, 8.5], [4.7, 7.2], [5.6, 6.7]]]],
  "&": [5.8, [[[4.5, 9.8], [2, 6.4], [1.1, 4.6], [1.6, 2.2], [3.1, 1], [4.2, 2], [3.4, 4.2], [1.3, 7], [.7, 8.8], [2, 9.9], [3.8, 8.6], [5.1, 6.4]]]],
};
function skGlyphAdv(ch) { const g = SK_GLYPH[ch]; return g ? g[0] : 6.2; }
/* v174 (Ajju 2026-12-05): letters must never touch. Measured
   on his Verbal to Visual references, the ink-to-ink gap
   between neighbouring letters is about 0.14 of the letter
   height. Every glyph pair keeps at least that gap (stroke
   width and hand drift included); the layout gate re-spaces
   wider until the gap holds. */
const SK_REF_GAP = 1.4; /* glyph units (10 = letter height) */
function skGlyphInk(ch) {
  const g = SK_GLYPH[ch];
  if (!g || !g[1].length) return null;
  let mn = 99, mx = -99;
  g[1].forEach(s => s.forEach(p => { if (p[0] < mn) mn = p[0]; if (p[0] > mx) mx = p[0]; }));
  return [mn, mx];
}
function skGlyphLayout(up, size) {
  const u = (size || 17) / 10;
  const strokeU = Math.max(1.05, (size || 17) * .125) / u;
  let extra = 0, offsets = [], total = 0;
  for (let pass = 0; pass < 4; pass++) {
    offsets = []; let cursor = 0, prevRight = null, ok = true;
    [...up].forEach(ch => {
      const ink = skGlyphInk(ch);
      if (!ink) { offsets.push(cursor); cursor += skGlyphAdv(ch); prevRight = cursor; return; }
      let left = cursor + ink[0];
      if (prevRight !== null && left - prevRight < SK_REF_GAP + strokeU + extra) {
        cursor += (SK_REF_GAP + strokeU + extra) - (left - prevRight);
        left = cursor + ink[0];
      }
      if (prevRight !== null && left - prevRight < SK_REF_GAP + strokeU) ok = false;
      offsets.push(cursor);
      prevRight = cursor + ink[1];
      cursor += skGlyphAdv(ch);
    });
    total = (prevRight === null ? cursor : prevRight + .6);
    if (ok) break;
    extra += .4; /* gate failed: re-space wider and retry */
  }
  return { offsets, total };
}
function skTextUnits(t) { return skGlyphLayout(String(t || "").toUpperCase(), 17).total / 10; }
function skGlyphStroke(pts, cx, y, u, seed, w, delay) {
  /* v171: one smooth marker stroke per letter stroke — the
     reference letters are continuous hand lines, not faceted
     segments. Subdivide, drift smoothly, draw as one curve. */
  const raw = [];
  for (let i = 0; i < pts.length; i++) {
    if (i) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 2.6));
      for (let s = 1; s < n; s++) raw.push([ax + (bx - ax) * s / n, ay + (by - ay) * s / n]);
    }
    raw.push(pts[i]);
  }
  const P = raw.map(([gx, gy], pi) => [cx + (gx + Math.sin(seed * .41 + pi * .85) * .1) * u, y - (10 - gy + Math.cos(seed * .57 + pi * .75) * .1) * u]);
  if (P.length < 2) return "";
  const len = P.reduce((a, p, i) => i ? a + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : a, 0);
  if (len < u * .8) { const [mx, my] = P[Math.floor(P.length / 2)]; return `<circle class="sk-letter-draw" style="animation-delay:${delay}ms" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="${(w * .55).toFixed(2)}" fill="#000000"/>`; }
  return `<path class="sk-letter-draw" style="animation-delay:${delay}ms" pathLength="100" d="${skSmoothD(P)}" fill="none" stroke="#000000" stroke-width="${w.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function skGlyphText(x, y, t, size, seed, anchor, cls) {
  const up = String(t || "").toUpperCase();
  const u = size / 10;
  const lay = skGlyphLayout(up, size);
  const total = lay.total * u;
  const startX = (anchor || "middle") === "middle" ? x - total / 2 : anchor === "end" ? x - total : x;
  const sd = seed || 1;
  let out = "";
  [...up].forEach((ch, ci) => {
    const g = SK_GLYPH[ch];
    const adv = skGlyphAdv(ch) * u;
    const cursor = startX + lay.offsets[ci] * u;
    if (!g) { /* non-Latin fallback: keep the character readable */
      out += `<text x="${(cursor + adv / 2).toFixed(1)}" y="${y}" font-size="${size}" font-weight="600" text-anchor="middle" fill="#000000">${mEsc(ch)}</text>`;
      return;
    }
    const vs = 1 + skJ(sd + ci * 3, .03);
    const rot = skJ(sd + ci * 11, .9) * Math.PI / 180;
    const shift = skJ(sd + ci * 5, .18);
    const w = Math.max(1.05, size * .125) * (1 + skJ(sd + ci * 13, .05));
    const ccx = cursor + adv / 2, ccy = y - 5 * u;
    const rotP = (px, py) => { const dx = px - ccx, dy = py - ccy; return [ccx + dx * Math.cos(rot) - dy * Math.sin(rot), ccy + dx * Math.sin(rot) + dy * Math.cos(rot)]; };
    g[1].forEach((stroke, si) => {
      const pts = stroke.map(([gx, gy]) => rotP(cursor + gx * u, y - (10 - gy) * u * vs + shift * u));
      out += skGlyphStroke(pts.map(p => [(p[0] - cursor) / u, 10 - (y - p[1]) / u]), cursor, y, u, sd + ci * 31 + si * 7, w, ci * 55 + si * 25);
    });
  });
  return `<g class="sk-glyph-text${cls ? " " + cls : ""}" role="img" aria-label="${mEsc(String(t || ""))}">${out}</g>`;
}
function skText(x, y, t, size, seed, anchor) {
  /* v171: reference labels keep every word the same size; the
     hierarchy lives in the title, not inside a label. */
  return skGlyphText(x, y, String(t || "").toUpperCase(), size, seed, anchor);
}
function skTitleUnits(t) {
  const SMALL = new Set(["A", "AN", "THE", "IS", "OF", "TO", "IN", "ON", "AND", "OR", "FOR"]);
  return String(t || "").toUpperCase().split(/\s+/).filter(Boolean).reduce((a, w) => a + skTextUnits(w) * (SMALL.has(w) ? .74 : 1.14) + .55, 0);
}
/* v188 title-fit: measure the title with the REAL glyph layout
   (letter-gap spacing included) at the factored size and shrink
   until the whole title fits the board width — a title clipped
   at either edge can never render. */
function skTitleWidthAt(t, size) {
  const SMALL = new Set(["A", "AN", "THE", "IS", "OF", "TO", "IN", "ON", "AND", "OR", "FOR"]);
  const words = String(t || "").toUpperCase().split(/\s+/).filter(Boolean);
  return words.reduce((a, w) => { const sf = size * (SMALL.has(w) ? .74 : 1.14); return a + skGlyphLayout(w, sf).total * (sf / 10); }, 0) + Math.max(0, words.length - 1) * size * .55;
}
function skTitleFitSize(t) {
  let size = Math.max(18, Math.min(32, Math.floor(330 / Math.max(1, skTitleUnits(t)))));
  while (size > 10 && skTitleWidthAt(t, size) > 330) size -= 1;
  return size;
}
function skTitleText(x, y, t, size, seed) {
  /* v171: reference titles rank words by importance — small
     joining words sit smaller, the topic words carry the title
     (WHAT IS / VISUAL THINKING). Baseline stays shared. */
  const SMALL = new Set(["A", "AN", "THE", "IS", "OF", "TO", "IN", "ON", "AND", "OR", "FOR"]);
  const words = String(t || "").toUpperCase().split(/\s+/).filter(Boolean);
  const widths = words.map(w => skTextUnits(w) * size * (SMALL.has(w) ? .74 : 1.14));
  const total = widths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * size * .55;
  let cursor = x - total / 2, out = "";
  words.forEach((w, wi) => {
    out += skGlyphText(cursor, y, w, size * (SMALL.has(w) ? .74 : 1.14), (seed || 1) + wi * 97, "start", "sk-title");
    cursor += widths[wi] + size * .55;
  });
  return out;
}
/* v166: one simple drawing, label written under it. No frames,
   no badges, no decorative shapes — a normal person explaining
   on a whiteboard. The drawing strokes carry class sk-draw so
   they draw live while the step is spoken. */
/* v169 (Ajju 2026-12-05): Julie analyses each step and picks the
   visual form + animation that fit its meaning — the full Make
   Models vocabulary (flowchart, timeline, Venn, pyramid,
   coordinate system, map, portrait, visual metaphor, scene)
   plus compare, cycle, journey, framework, mind map and
   infographic forms. Every topic gets a visual explanation,
   never text-only; shapes, characters and visuals animate
   while the step is explained. */
/* v169 (Ajju 2026-12-05): live stickman animation — for person
   and behavioural steps the stickman ACTS OUT the behaviour
   being explained (walk, point, think, stop, jump, phone,
   write, eat, wave, gesture), synced to the spoken step: the
   action runs only while its step is the focused/spoken one. */
/* v173 style-guide lecture board: the 24-style catalog (guide
   section 4) mapped onto Julie's white board, original
   drawings only. v176 (Ajju 2026-12-05): every style must look
   different at one glance — the pure black thin-marker rule
   belongs to the board styles (B sketchnote, C whiteboard);
   the other styles keep their guide-defined looks (dark glass
   card, coloured branches, pastel pipeline, gold title frame,
   torn paper, split tints...) via SK_STYLE_LOOK stages. */
const SK_STYLE_CATALOG = {
  A: { code: "A", name: "Glass stick-man card", ideas: ["person action", "feeling", "story", "social psychology", "viewer question"], form: "stickman", doodle: "person", renderer: "stickman-scene" },
  B: { code: "B", name: "Sketchnote / visual-thinking page", ideas: ["summary", "recap", "big picture", "how-to", "many parts"], form: "drawing", doodle: "scene", renderer: "sketchnote" },
  C: { code: "C", name: "Whiteboard hand-drawing animation", ideas: ["lecture", "storytelling", "step-by-step explanation"], form: "whiteboard", doodle: "scene", renderer: "marker-tip" },
  D: { code: "D", name: "Visual vocabulary marks row", ideas: ["stages", "learning path", "cause effect chain"], form: "flowchart", doodle: "flowchart", renderer: "marks-chain" },
  E: { code: "E", name: "Mind map / radial map", ideas: ["many sub-ideas", "brainstorm", "reasons why"], form: "mindmap", doodle: "mindmap", renderer: "mindmap" },
  F: { code: "F", name: "Flowchart / process", ideas: ["process", "decision", "algorithm", "what happens"], form: "flowchart", doodle: "flowchart", renderer: "flowchart" },
  G: { code: "G", name: "Timeline", ideas: ["history", "life stages", "change over time"], form: "timeline", doodle: "timeline", renderer: "timeline" },
  H: { code: "H", name: "Venn / overlap", ideas: ["shared part", "comparison", "sweet spot"], form: "venn", doodle: "venn", renderer: "venn" },
  I: { code: "I", name: "2x2 matrix / coordinate system", ideas: ["trade-off", "classify", "priorities", "graph"], form: "coordinate", doodle: "coordinate", renderer: "coordinate" },
  J: { code: "J", name: "Pyramid / hierarchy / layers", ideas: ["levels", "foundations", "priorities"], form: "pyramid", doodle: "pyramid", renderer: "pyramid" },
  K: { code: "K", name: "Visual metaphor", ideas: ["hidden cause", "abstract idea", "emotional idea", "balance", "connection", "growth"], form: "metaphor", doodle: "iceberg", renderer: "metaphor" },
  L: { code: "L", name: "Comic-strip scene / storyboard panels", ideas: ["story", "dialogue", "before after behaviour"], form: "comic", doodle: "person", renderer: "comic-panels" },
  M: { code: "M", name: "Graphic recording / big wall poster", ideas: ["summary poster", "chapter overview", "recap zoom-out"], form: "poster", doodle: "scene", renderer: "poster-cluster" },
  N: { code: "N", name: "Research architecture diagram", ideas: ["system inside", "technical system", "science study", "modules"], form: "pipeline", doodle: "pipeline", renderer: "pipeline" },
  O: { code: "O", name: "Cycle / wheel infographic", ideas: ["repeating cycle", "habit loop", "water cycle", "parts of a whole"], form: "cycle", doodle: "cycle", renderer: "cycle" },
  P: { code: "P", name: "Pictogram / data build-up", ideas: ["number", "statistic", "most people", "amount comparison"], form: "pictogram", doodle: "pictogram", renderer: "pictogram" },
  Q: { code: "Q", name: "Concrete math / visual models", ideas: ["maths", "ratio", "money quantity", "fraction"], form: "math", doodle: "math", renderer: "concrete-math" },
  R: { code: "R", name: "Kinetic typography + keyword captions", ideas: ["main message", "quote", "hook", "punchline"], form: "kinetic", doodle: "kinetic", renderer: "kinetic-type" },
  S: { code: "S", name: "Paper cut-out / collage", ideas: ["personal story", "memory", "culture", "warm tone"], form: "collage", doodle: "scene", renderer: "torn-note" },
  T: { code: "T", name: "Split screen / before-after", ideas: ["contrast", "double standard", "transformation", "myth fact"], form: "compare", doodle: "compare", renderer: "split" },
  U: { code: "U", name: "Journey / map path", ideas: ["life journey", "steps to a goal", "migration", "progress"], form: "journey", doodle: "journey", renderer: "journey" },
  V: { code: "V", name: "Evidence / study card", ideas: ["proof", "study", "source", "checked claim"], form: "evidence", doodle: "evidence", renderer: "evidence-card" },
  W: { code: "W", name: "Title intro + chapter intro cards", ideas: ["video opening", "chapter opening"], form: "title", doodle: "scene", renderer: "title-frame" },
  X: { code: "X", name: "Character close-up emotion beat", ideas: ["emotional turning point", "feeling close-up", "viewer question"], form: "closeup", doodle: "person", renderer: "character-closeup" }
};
/* v190 (Ajju 2026-12-06): style self-adoption library. Candidates
   are researched from free/open style patterns, rebuilt as
   original Julie templates, proof-tested against the lecture
   gates, and adopted only when every gate passes. The library
   grows without repeats (id + signature dedupe); failing
   candidates are rejected with reasons. The 3D blueprint
   mechanical style is the first adopted style. */
const SK_STYLE_CANDIDATES = [
  { id: "mechblueprint3d", name: "3D blueprint", topicTypes: ["mechanical", "how-it-works", "engine", "machine"], renderer: "mech-blueprint-3d", sourcePatterns: ["blueprint grid", "isometric projection", "exploded view", "dimension callouts"], originalTemplate: true, motionFitting: true, gates: { meaning: true, overlap: true, letters: true, titleFit: true, liveMotion: true }, signature: "bp-grid-iso-cutaway-callouts" },
];
function skStyleCandidateVerdict(c, library) {
  const reasons = [];
  if (!c || !c.id || !c.name || !c.renderer) reasons.push("metadata");
  if (!c || !Array.isArray(c.topicTypes) || !c.topicTypes.length) reasons.push("topic-types");
  if (!c || !Array.isArray(c.sourcePatterns) || !c.sourcePatterns.length) reasons.push("research");
  if (!c || c.originalTemplate !== true) reasons.push("original-template");
  const g = (c && c.gates) || {};
  for (const k of ["meaning", "overlap", "letters", "titleFit"]) if (g[k] !== true) reasons.push(k);
  if (c && c.motionFitting && g.liveMotion !== true) reasons.push("liveMotion");
  const sig = String((c && (c.signature || c.id)) || "");
  if ((library || []).some(s => s.id === (c && c.id) || s.signature === sig)) reasons.push("duplicate");
  return { adopted: reasons.length === 0, reasons };
}
function skAdoptStyles(candidates) {
  const library = [], rejected = [];
  for (const c of candidates || []) { const v = skStyleCandidateVerdict(c, library); if (v.adopted) library.push(c); else rejected.push({ id: (c && c.id) || "", reasons: v.reasons }); }
  return { library, rejected };
}
const SK_ADOPTED_STYLES = skAdoptStyles(SK_STYLE_CANDIDATES).library;
function skAdoptedStyleForTopic(topic) {
  const s = String(topic || "").toLowerCase();
  return SK_ADOPTED_STYLES.find(st => st.topicTypes.some(t => s.includes(t)) || (st.id === "mechblueprint3d" && /bike|engine|motor|pump|machine|vehicle|car|scooter/.test(s))) || null;
}
function skStepText(step) { return `${(step && step.head) || ""} ${(step && step.line) || ""}`.toLowerCase(); }
function skArcOf(step) { return String((step && (step.arc || step.phase)) || "").toLowerCase(); }
function skMetaphorVariant(step) {
  const s = skStepText(step);
  if (/mirror|self.?image|look at (herself|himself|yourself)|reflection/.test(s)) return "mirror";
  if (/chain|trapped|control|break free|free from|locked/.test(s)) return "chain";
  if (/bridge|connect|gap between|two sides/.test(s)) return "bridge";
  if (/seed|tree|grow|growth|root/.test(s)) return "seedtree";
  if (/mountain|struggle|climb|hard path/.test(s)) return "mountain";
  if (/balance|unfair|scale|weigh|equal|unequal/.test(s)) return "scale";
  return "iceberg";
}
function skMathVariant(step) {
  const s = skStepText(step);
  if (/balance|equation|equals|equal to|taraju/.test(s)) return "balance";
  if (/number line|count on|position|greater|smaller|less than|more than/.test(s)) return "numberline";
  return "fraction";
}
function skPictogramCounts(step) {
  const s = skStepText(step);
  const clampTotal = b => Math.max(4, Math.min(10, Math.round(b) || 10));
  let m = /(\d+)\s*(?:of|\/)\s*(\d+)/.exec(s);
  if (m) { const a = Number(m[1]), b = Number(m[2]); if (b > 10) return { total: 10, filled: Math.max(0, Math.min(10, Math.round(a / b * 10))) }; const total = clampTotal(b); return { total, filled: Math.max(0, Math.min(total, a)) }; }
  m = /(\d+(?:\.\d+)?)\s*(?:%|percent)/.exec(s);
  if (m) return { total: 10, filled: Math.max(0, Math.min(10, Math.round(Number(m[1]) / 10))) };
  if (/\bmost\b|majority|many people|most students/.test(s)) return { total: 10, filled: 7 };
  if (/\bhalf\b/.test(s)) return { total: 10, filled: 5 };
  if (/\bfew\b|very few/.test(s)) return { total: 10, filled: 3 };
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  for (const w of Object.keys(words)) if (new RegExp(`\\b${w}\\b`).test(s)) return { total: 10, filled: words[w] };
  m = /\b(\d+)\b/.exec(s);
  if (m) return { total: 10, filled: Math.max(0, Math.min(10, Number(m[1]))) };
  return { total: 10, filled: 5 };
}
function skKeywordForStep(step) {
  if (step && step.keyword) return String(step.keyword).trim().split(/\s+/)[0].replace(/[^A-Za-z0-9%]/g, "") || "POINT";
  const line = String((step && step.line) || "");
  const caps = line.split(/\s+/).find(w => { const clean = w.replace(/[^A-Za-z]/g, ""); return clean.length >= 3 && clean === clean.toUpperCase(); });
  if (caps) return caps.replace(/[^A-Za-z0-9%]/g, "");
  const STOP = new Set(["the", "a", "an", "is", "are", "of", "to", "in", "on", "and", "or", "it", "its", "this", "that", "with", "from"]);
  const words = `${(step && step.head) || ""} ${line}`.split(/[^A-Za-z0-9%]+/).filter(w => w.length > 2 && !STOP.has(w.toLowerCase()));
  words.sort((a, b) => b.length - a.length);
  return words[0] || "POINT";
}
function skEvidenceNumber(step) {
  const s = `${(step && step.head) || ""} ${(step && step.line) || ""}`;
  const m = /(\d+(?:\.\d+)?\s*(?:%|percent))|(\b\d{4}\b)|(\b\d+(?:\.\d+)?\b)/i.exec(s);
  return m ? m[0].replace(/\s+/g, "") : "";
}
function skStyleForStep(step, ctx) {
  const explicit = String((step && (step.styleCode || step.catalogStyle)) || "").toUpperCase();
  if (SK_STYLE_CATALOG[explicit]) return explicit;
  const s = skStepText(step), arc = skArcOf(step);
  const index = ctx && Number.isFinite(ctx.index) ? ctx.index : (step && Number.isFinite(step.index) ? step.index : -1);
  const total = ctx && Number.isFinite(ctx.total) ? ctx.total : (step && Number.isFinite(step.total) ? step.total : 0);
  if ((step && step.opening) || /opening|title|chapter|intro/.test(arc) || index === 0 || /\bwelcome\b|chapter (one|two|three|1|2|3)/.test(s)) return "W";
  if (/recap/.test(arc) || /\brecap\b|summary|main points|remember all|all together|whole picture|zoom out|poster/.test(s)) return /poster|whole picture|zoom out|final board/.test(s) || (total > 1 && index === total - 1) ? "M" : "B";
  if (/evidence/.test(arc)) return /most|percent|%|\d+\s*of\s*\d+/.test(s) && !/study|research|journal|source/.test(s) ? "P" : "V";
  if (/fraction|half|quarter|ratio|equation|equals|add|subtract|multiply|divide|number line|maths?|calculate|balance.*equation/.test(s)) return "Q";
  if (/study|research|journal|source|evidence|proof|proves|authors/.test(s)) return "V";
  if (/\d|percent|%|statistics|survey|most people|many people|few people|count of/.test(s)) return "P";
  if (/hidden|invisible|under the surface|root cause|subconscious|iceberg|unseen|metaphor|mirror|self.?image|chain|trapped|bridge|unfair|balance|scale|seed.*tree|seed grows|growth metaphor|mountain.*struggle|struggle.*climb/.test(s)) return "K";
  if (/system|inside.*works|module|pipeline|input.*output|machine works|organ works|architecture|data flow|research pipeline/.test(s)) return "N";
  if (/cycle|repeat|again and again|round and round|loop/.test(s)) return "O";
  if (/pyramid|levels|layers|foundation|hierarchy|priority|priorities/.test(s)) return "J";
  if (/overlap|common|share|both have|sweet spot|venn/.test(s)) return "H";
  if (/myth|misconception|many people think|actually/.test(s) || /check|misconception/.test(arc)) return "T";
  if (/comic|panels|dialogue|story scene|same house|different lessons/.test(s)) return "L";
  if (/compare|difference|versus|\bvs\b|contrast|double standard|before.*after|then.*now|transformation/.test(s)) return "T";
  if (/graph|axis|quadrant|trade.?off|classify|matrix|increase.*decrease|decrease.*increase/.test(s)) return "I";
  if (/mind ?map|brainstorm|many reasons|sub.?ideas|branches|related ideas|all the reasons/.test(s)) return "E";
  if (/journey|migration|steps to a goal|road to|path to|progress path/.test(s)) return "U";
  if (/timeline|history|years|year|life stages|over time|\bages\b|8 years|20 years/.test(s)) return "G";
  if (/stages|sequence|learning path|cause.*effect|marks.*models|models.*meaning/.test(s)) return "D";
  if (/watch|draw|teacher|whiteboard|lecture|storytelling/.test(s)) return "C";
  if (/comic|panels|dialogue|story scene|same house|different lessons/.test(s)) return "L";
  if (/memory|photo|photograph|culture|childhood|personal story/.test(s)) return "S";
  if (/main message|quote|punchline|key line|never forget|hook line/.test(s)) return "R";
  const person = /\b(girl|boy|woman|man|mother|father|student|teacher|person|people|she|he|her|him|they)\b|feels?|sad|angry|happy|afraid|ashamed|proud|cries|tears|adjusts?/.test(s);
  if (person) return /cries|tears|wipe|head down|chest out|shrug|emotional|turning point|who taught us|what do you think|\?/.test(s) || /question|open/.test(arc) ? "X" : "A";
  if (/process|decision|algorithm|flowchart|what happens|turns into|turns|forms|falls|collects|moves|makes|takes|gives|releases|step by step|first.*then|chesthundhi|theesukuntundhi|theesukuntayi|pampisthayi|vaduluthundhi|peruguthundhi|thayaru|jaruguthundhi/.test(s)) return "F";
  if (/intuition/.test(arc)) return /like|example|kitchen|school|road/.test(s) ? "K" : "B";
  if (/build/.test(arc)) return "C";
  if (/hook/.test(arc)) return /\?|picture this/.test(s) ? "X" : "R";
  return "B";
}
function skStyleMeta(step, ctx) {
  const code = skStyleForStep(step, ctx);
  return { code, variant: code === "K" ? skMetaphorVariant(step) : code === "Q" ? skMathVariant(step) : "", keyword: skKeywordForStep(step), counts: skPictogramCounts(step), evidence: skEvidenceNumber(step) };
}
function skStyleMeaningOk(fm, step, i, total) {
  if (!fm || !SK_STYLE_CATALOG[fm.style]) return false;
  const s = skStepText(step), arc = skArcOf(step);
  if (fm.style === "W") return i === 0 || /opening|title|chapter|intro/.test(arc) || !!(step && step.opening);
  if (fm.style === "P") return /\d|percent|%|most|many|few|statistics|survey/.test(s) || /evidence/.test(arc);
  if (fm.style === "Q") return /fraction|half|quarter|ratio|equation|equals|add|subtract|multiply|divide|number line|maths?|calculate|balance/.test(s);
  if (fm.style === "V") return /study|research|journal|source|evidence|proof|proves|authors|\d/.test(s) || /evidence/.test(arc);
  if (fm.style === "N") return /system|module|pipeline|input|output|machine|organ|architecture|data/.test(s);
  if (fm.style === "K") return /hidden|invisible|cause|metaphor|mirror|chain|bridge|balance|scale|seed|tree|mountain|unfair|control|like/.test(s) || /intuition/.test(arc);
  if (["A", "X", "L"].includes(fm.style)) return /\b(girl|boy|woman|man|mother|father|student|teacher|person|people|she|he|her|him|they)\b|feel|sad|angry|happy|afraid|story|dialogue|\?/.test(s) || /hook|question/.test(arc);
  if (fm.style === "R") return /main message|quote|punchline|key line|never forget|hook|picture this/.test(s) || /hook/.test(arc);
  return skStyleForStep(step, { index: i, total }) === fm.style;
}
/* Guide section 5 stick-man system: one family, two-segment
   limbs, identity marks instead of faces, emotion faces only
   when the line needs feeling. Coordinates live in a 100x100
   drawing box: head diameter 18, body 37, arm segments 14+14,
   leg segments 18+16 (guide proportions scaled to the board). */
const SK_STICK = { headR: 9, body: 37, armUpper: 14, armLower: 14, legUpper: 18, legLower: 16 };
const SK_POSE_LIBRARY = {
  stand: { action: "gesture", face: "none", points: { head: [50, 18], neck: [50, 27], shoulder: [50, 32], hip: [50, 64], elbowL: [37, 45], handL: [31, 59], elbowR: [63, 45], handR: [69, 59], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  "head-down": { action: "phone", face: "sad", points: { head: [46, 24], neck: [49, 33], shoulder: [50, 37], hip: [50, 64], elbowL: [40, 48], handL: [42, 61], elbowR: [60, 48], handR: [58, 61], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  "chest-out": { action: "jump", face: "smile", points: { head: [50, 16], neck: [50, 25], shoulder: [50, 30], hip: [50, 63], elbowL: [31, 42], handL: [43, 58], elbowR: [69, 42], handR: [57, 58], kneeL: [41, 80], footL: [34, 95], kneeR: [59, 80], footR: [66, 95] } },
  shrug: { action: "stop", face: "sad", points: { head: [50, 19], neck: [50, 28], shoulder: [50, 32], hip: [50, 64], elbowL: [33, 39], handL: [27, 29], elbowR: [67, 39], handR: [73, 29], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  point: { action: "point", face: "none", points: { head: [50, 18], neck: [50, 27], shoulder: [50, 32], hip: [50, 64], elbowL: [37, 45], handL: [31, 59], elbowR: [64, 36], handR: [81, 30], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  "wipe-eyes": { action: "gesture", face: "tears", points: { head: [50, 20], neck: [50, 29], shoulder: [50, 34], hip: [50, 64], elbowL: [38, 43], handL: [44, 26], elbowR: [62, 43], handR: [56, 26], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  kneel: { action: "sit", face: "none", points: { head: [50, 24], neck: [50, 33], shoulder: [50, 37], hip: [50, 58], elbowL: [38, 49], handL: [34, 61], elbowR: [62, 49], handR: [66, 61], kneeL: [40, 79], footL: [33, 92], kneeR: [60, 79], footR: [67, 92] } },
  walk: { action: "walk", face: "none", points: { head: [52, 18], neck: [51, 27], shoulder: [51, 32], hip: [50, 63], elbowL: [39, 44], handL: [32, 56], elbowR: [63, 45], handR: [70, 58], kneeL: [39, 78], footL: [28, 94], kneeR: [60, 77], footR: [72, 92] } },
  "arms-crossed": { action: "stop", face: "angry", points: { head: [50, 18], neck: [50, 27], shoulder: [50, 32], hip: [50, 64], elbowL: [35, 48], handL: [59, 53], elbowR: [65, 48], handR: [41, 53], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  hug: { action: "gesture", face: "smile", points: { head: [50, 18], neck: [50, 27], shoulder: [50, 32], hip: [50, 64], elbowL: [34, 45], handL: [45, 54], elbowR: [66, 45], handR: [55, 54], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  "look-at-viewer": { action: "wave", face: "viewer", points: { head: [50, 18], neck: [50, 27], shoulder: [50, 32], hip: [50, 64], elbowL: [36, 44], handL: [29, 52], elbowR: [64, 44], handR: [71, 52], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } },
  think: { action: "think", face: "think", points: { head: [50, 18], neck: [50, 27], shoulder: [50, 32], hip: [50, 64], elbowL: [38, 46], handL: [34, 59], elbowR: [63, 45], handR: [55, 28], kneeL: [43, 80], footL: [37, 95], kneeR: [57, 80], footR: [63, 95] } }
};
function skStickPose(step) {
  const s = skStepText(step);
  if (/wipe|cries|crying|tears/.test(s)) return "wipe-eyes";
  if (/shrug|what can we do|helpless|just how it is/.test(s)) return "shrug";
  if (/chest out|proud|dominant|entitled|confident/.test(s)) return "chest-out";
  if (/arms crossed|refuse|closed|doesn'?t listen|angry/.test(s)) return "arms-crossed";
  if (/hug|comfort|holds her|holds him/.test(s)) return "hug";
  if (/kneel|powerless|small child|8.?year|eight.?year/.test(s)) return "kneel";
  if (/who taught us|what do you think|look at viewer|\?/.test(s)) return "look-at-viewer";
  if (/think|realise|realize|wait.*why|decide|decision/.test(s)) return "think";
  if (/point|notice|look|see|cue|signal/.test(s)) return "point";
  if (/walk|journey|years later|goes|going/.test(s)) return "walk";
  if (/sad|ashamed|afraid|head down|adjust|endure|enduring/.test(s)) return "head-down";
  const act = skStickAction(step);
  return { run: "walk", walk: "walk", jump: "chest-out", phone: "head-down", sit: "kneel", wave: "look-at-viewer", stop: "shrug", point: "point", think: "think" }[act] || "stand";
}
function skNamedIdentity(step) {
  const s = skStepText(step);
  const named = [["king", /\b(king|royal|prince)\b/], ["mother", /\b(mother|mom|amma|mummy)\b/], ["researcher", /\b(researcher|scientist|doctor|professor)\b/], ["girl", /\b(girl|daughter|sister|woman)\b/]];
  let best = "", bestAt = Infinity;
  for (const [id, r] of named) { const m = r.exec(s); if (m && m.index < bestAt) { best = id; bestAt = m.index; } }
  return best;
}
function skStickIdentity(step) {
  return skNamedIdentity(step) || (/\b(she|her)\b/.test(skStepText(step)) ? "girl" : "");
}
function skLectureIdentities(steps) {
  let female = "", male = "";
  return (steps || []).map(step => {
    const s = skStepText(step), id = skNamedIdentity(step);
    if (id === "mother" || id === "girl") female = id;
    if (id === "king" || id === "researcher") male = id;
    if (id) return id;
    if (/\b(she|her)\b/.test(s)) return female || "girl";
    if (/\b(he|him)\b/.test(s)) return male || "";
    return "";
  });
}
function skStickAction(step) {
  const s = `${step.head || ""} ${step.line || ""}`.toLowerCase();
  const A = [
    ["run", /run|running|parugu/],
    ["walk", /walk|goes|going|move|velth|nadusth|routine|repeat|again|malli/],
    ["point", /notice|see|look|cue|signal|chudu|gamaninchu|spot/],
    ["think", /think|decide|decision|alochana|nirnayam|choose/],
    ["stop", /stop|avoid|resist|aapu|vaddu|control/],
    ["jump", /reward|happy|success|win|santosham|gelupu/],
    ["phone", /phone|scroll|mobile|screen/],
    ["write", /write|study|read|homework|chaduvu|raayi/],
    ["eat", /eat|drink|food|tinu|tagu/],
    ["wave", /hello|greet|wave|hi\b/],
    ["sit", /sit|rest|relax|kurcho/],
    ["gesture", /say|talk|explain|cheppu|matladu|ask|adugu/],
  ];
  for (const [a, r] of A) if (r.test(s)) return a;
  return "gesture";
}
function skLocalGroup(dr, inner) {
  return `<g transform="translate(${(dr.cx - dr.ds / 2).toFixed(1)} ${(dr.cy - dr.ds / 2).toFixed(1)}) scale(${(dr.ds / 100).toFixed(3)})" fill="none" stroke="#000000" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
}
function skFrameD(x1, y1, x2, y2, r) {
  return `M${x1 + r} ${y1} L${x2 - r} ${y1} Q${x2} ${y1} ${x2} ${y1 + r} L${x2} ${y2 - r} Q${x2} ${y2} ${x2 - r} ${y2} L${x1 + r} ${y2} Q${x1} ${y2} ${x1} ${y2 - r} L${x1} ${y1 + r} Q${x1} ${y1} ${x1 + r} ${y1} Z`;
}
function skStickFace(face, hx, hy, identity, seed, big) {
  if (face === "none" && identity !== "researcher") return "";
  const u = big ? 2.6 : 1;
  let out = "";
  if (identity === "researcher") {
    out += skHandCircle(hx - 3.4 * u, hy - 1 * u, 3.2 * u, 3.2 * u, seed + 21, false) + skHandCircle(hx + 3.4 * u, hy - 1 * u, 3.2 * u, 3.2 * u, seed + 23, false) + skHandEls(`M${hx - .6 * u} ${hy - 1 * u} L${hx + .6 * u} ${hy - 1 * u}`, seed + 25, 2.2);
  }
  out += skHandCircle(hx - 3 * u, hy - 1 * u, .9 * u, .9 * u, seed + 27, true) + skHandCircle(hx + 3 * u, hy - 1 * u, .9 * u, .9 * u, seed + 29, true);
  if (face === "sad" || face === "tears") out += skHandEls(`M${hx - 3 * u} ${hy + 5 * u} Q${hx} ${hy + 2.6 * u} ${hx + 3 * u} ${hy + 5 * u}`, seed + 31, 2.2);
  else if (face === "angry") out += skHandEls(`M${hx - 4 * u} ${hy - 4 * u} L${hx - 1.5 * u} ${hy - 2.6 * u} M${hx + 4 * u} ${hy - 4 * u} L${hx + 1.5 * u} ${hy - 2.6 * u} M${hx - 2.6 * u} ${hy + 4.6 * u} L${hx + 2.6 * u} ${hy + 4.6 * u} M${hx - 6 * u} ${hy - 11 * u} L${hx - 3 * u} ${hy - 14 * u} L${hx} ${hy - 11 * u} L${hx + 3 * u} ${hy - 14 * u} L${hx + 6 * u} ${hy - 11 * u}`, seed + 33, 2.2);
  else if (face === "afraid") out += skHandEls(`M${hx - 4 * u} ${hy - 4.4 * u} Q${hx - 3 * u} ${hy - 5.4 * u} ${hx - 1.6 * u} ${hy - 4.4 * u} M${hx + 1.6 * u} ${hy - 4.4 * u} Q${hx + 3 * u} ${hy - 5.4 * u} ${hx + 4 * u} ${hy - 4.4 * u}`, seed + 35, 2.2) + skHandCircle(hx, hy + 4.4 * u, 1.5 * u, 1.8 * u, seed + 37, false);
  else if (face !== "none") out += skHandEls(`M${hx - 3 * u} ${hy + 3.4 * u} Q${hx} ${hy + 5.8 * u} ${hx + 3 * u} ${hy + 3.4 * u}`, seed + 39, 2.2);
  if (face === "tears") out += skHandEls(`M${hx - 6.4 * u} ${hy + 2 * u} C${hx - 7.4 * u} ${hy + 4 * u} ${hx - 7 * u} ${hy + 6 * u} ${hx - 6 * u} ${hy + 6.4 * u} C${hx - 5 * u} ${hy + 6 * u} ${hx - 5 * u} ${hy + 4 * u} ${hx - 6.4 * u} ${hy + 2 * u} M${hx + 6.4 * u} ${hy + 2 * u} C${hx + 5.4 * u} ${hy + 4 * u} ${hx + 5.8 * u} ${hy + 6 * u} ${hx + 6.8 * u} ${hy + 6.4 * u} C${hx + 7.8 * u} ${hy + 6 * u} ${hx + 7.8 * u} ${hy + 4 * u} ${hx + 6.4 * u} ${hy + 2 * u}`, seed + 41, 2);
  return out;
}
function skStickIdentityMarks(identity, head, shoulder, hip, seed, big) {
  const hx = head[0], hy = head[1], u = big ? 2.6 : 1;
  let headMarks = "", bodyMarks = "";
  if (identity === "girl") {
    const hairMid = Math.min(hy + 17 * u, 76), hairEnd = Math.min(hy + 25 * u, 84);
    headMarks += skHandEls(`M${hx + 5 * u} ${hy - 7 * u} L${hx + 11 * u} ${hy - 10 * u} L${hx + 11 * u} ${hy - 4 * u} Z M${hx + 5 * u} ${hy - 7 * u} L${hx - 1 * u} ${hy - 10 * u} L${hx - 1 * u} ${hy - 4 * u} Z M${hx - 8 * u} ${hy - 3 * u} C${hx - 11 * u} ${hy + 7 * u} ${hx - 10 * u} ${hairMid} ${hx - 7 * u} ${hairEnd}`, seed + 43, 2.2);
  } else if (identity === "king") {
    headMarks += skHandEls(`M${hx - 7 * u} ${hy - 7 * u} L${hx - 5 * u} ${hy - 13 * u} L${hx - 2 * u} ${hy - 8 * u} L${hx + 1 * u} ${hy - 14 * u} L${hx + 4 * u} ${hy - 8 * u} L${hx + 7 * u} ${hy - 13 * u} L${hx + 8 * u} ${hy - 7 * u} Z`, seed + 45, 2.2);
  } else if (identity === "mother") {
    const top = shoulder[1] + 5 * u, bottom = hip[1] - 5 * u;
    bodyMarks += skHandEls(`M${hx - 6 * u} ${top} L${hx + 6 * u} ${top} L${hx + 8 * u} ${bottom} L${hx - 8 * u} ${bottom} Z M${hx - 7 * u} ${(top + bottom) / 2} L${hx + 7 * u} ${(top + bottom) / 2}`, seed + 47, 2.2);
  }
  return { headMarks, bodyMarks };
}
function skStickman(step, cx, cy, ds, opts) {
  const poseName = (opts && opts.pose) || skStickPose(step);
  const pose = SK_POSE_LIBRARY[poseName] || SK_POSE_LIBRARY.stand;
  const act = pose.action || skStickAction(step);
  const identity = (opts && opts.identity) || (step && step._skIdentity) || skStickIdentity(step);
  const P = pose.points, seed = Math.round(cx * 3 + cy * 7 + ds + poseName.length * 11);
  const seg = (a, b, c, sd) => skHandEls(`M${a[0]} ${a[1]} L${b[0]} ${b[1]} L${c[0]} ${c[1]}`, seed + sd, 2.6);
  const marks = skStickIdentityMarks(identity, P.head, P.shoulder, P.hip, seed, false);
  const head = `<g class="sk-stick-head">${skHandCircle(P.head[0], P.head[1], SK_STICK.headR, SK_STICK.headR, seed + 5, false)}${skStickFace(pose.face, P.head[0], P.head[1], identity, seed, false)}${marks.headMarks}</g>`;
  const bubble = poseName === "think" ? skHandCircle(73, 15, 6, 5.4, seed + 51, false) + skHandCircle(63, 26, 2, 2, seed + 53, true) : "";
  const body = `<g class="sk-stick sk-stick-${act} sk-pose-${poseName}" data-action="${act}" data-pose="${poseName}" data-identity="${identity}">${head}${skHandEls(`M${P.neck[0]} ${P.neck[1]} L${P.hip[0]} ${P.hip[1]}`, seed + 7, 2.6)}${marks.bodyMarks}<g class="sk-limb sk-arm-l">${seg(P.shoulder, P.elbowL, P.handL, 9)}</g><g class="sk-limb sk-arm-r">${seg(P.shoulder, P.elbowR, P.handR, 11)}</g><g class="sk-limb sk-leg-l">${seg(P.hip, P.kneeL, P.footL, 13)}</g><g class="sk-limb sk-leg-r">${seg(P.hip, P.kneeR, P.footR, 15)}</g>${bubble}</g>`;
  return `<g transform="translate(${(cx - ds / 2).toFixed(1)} ${(cy - ds / 2).toFixed(1)}) scale(${(ds / 100).toFixed(3)})" fill="none" stroke="#000000" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
}
function skCloseupSvg(step, dr, fm) {
  const s = skStepText(step), seed = Math.round(dr.cx * 3 + dr.cy * 7 + 77);
  const pose = fm.pose || skStickPose(step);
  const head = pose === "head-down" ? [50, 46] : pose === "chest-out" ? [50, 36] : [50, 40];
  const face = /angry/.test(s) ? "angry" : /afraid|scared/.test(s) ? "afraid" : /cries|tears|wipe|sad/.test(s) ? "tears" : /happy|proud|smile/.test(s) ? "smile" : pose === "head-down" ? "sad" : "viewer";
  const marks = skStickIdentityMarks(fm.identity, head, [50, 68], [50, 88], seed, true);
  let arms = "";
  if (pose === "shrug") arms = skHandEls("M28 78 L16 58 M72 78 L84 58", seed + 61, 2.6);
  else if (pose === "wipe-eyes") arms = skHandEls("M30 80 L40 50 M70 80 L60 50", seed + 63, 2.6);
  else if (pose === "arms-crossed") arms = skHandEls("M28 80 L64 67 M72 80 L36 67", seed + 65, 2.6);
  else if (pose === "point") arms = skHandEls("M72 78 L88 62", seed + 67, 2.6);
  else if (pose === "hug") arms = skHandEls("M28 80 C38 68 62 68 72 80", seed + 69, 2.6);
  const shoulders = pose === "chest-out" ? "M16 90 C24 68 76 68 84 90" : pose === "head-down" ? "M28 90 C34 72 66 72 72 90" : "M22 90 C28 70 72 70 78 90";
  return skLocalGroup(dr, `<g class="sk-stick sk-stick-${(SK_POSE_LIBRARY[pose] || {}).action || "gesture"} sk-pose-${pose}" data-action="${(SK_POSE_LIBRARY[pose] || {}).action || "gesture"}" data-pose="${pose}" data-identity="${fm.identity || ""}"><g class="sk-stick-head">${skHandCircle(head[0], head[1], 24, 24, seed + 5, false)}${skStickFace(face, head[0], head[1], fm.identity, seed, true)}${marks.headMarks}</g>${skHandEls(shoulders, seed + 7, 2.6)}${marks.bodyMarks}${arms}</g>`);
}
function skConcreteSvg(fm, step, dr, scale, dx, dy) {
  const cx = dr.cx + (dx || 0) * dr.ds, cy = dr.cy + (dy || 0) * dr.ds, size = dr.ds * (scale || 1);
  if (["person", "behavior", "emotion", "portrait"].includes(fm.vis)) return skStickman(step, cx, cy, size, { pose: fm.pose, identity: fm.identity });
  return skDoodle(fm.vis, cx, cy, size);
}
function skKineticSize(keyword, ds) { return Math.max(11, Math.min(ds * .42, (ds - 14) / Math.max(1, skTextUnits(keyword)))); }
/* v176: one distinct look per style. bg = stage ground, ink =
   drawing stroke colour, accent = filled marks, frame = stage
   border colour. B and C stay pure black marker on white. */
const SK_STYLE_LOOK = {
  A: { bg: "#26262F", ink: "#FFFFFF", accent: "#F2B60E", frame: "#8A8A96" },
  B: { bg: "#FFFFFF", ink: "#000000", accent: "#000000", frame: "#000000" },
  C: { bg: "#F2F7FA", ink: "#000000", accent: "#3E7CB1", frame: "#B9CDD9" },
  D: { bg: "#FFF7E8", ink: "#274156", accent: "#E8833A", frame: "#E8C9A0" },
  E: { bg: "#FBF7FF", ink: "#3B2E5A", accent: "#8E6CC8", frame: "#D9CBF2" },
  F: { bg: "#EFF6FF", ink: "#1D4E7E", accent: "#2E86DE", frame: "#B9D4F2" },
  G: { bg: "#F6E7C6", ink: "#5A4632", accent: "#B97F1E", frame: "#D9B96A" },
  H: { bg: "#F4FBF7", ink: "#1E5B4A", accent: "#2FA37C", frame: "#BFE6D6" },
  I: { bg: "#FFFFFF", ink: "#22304A", accent: "#CD3E40", frame: "#D5DCE8" },
  J: { bg: "#FFF6F0", ink: "#5A3421", accent: "#E8833A", frame: "#F0D3B8" },
  K: { bg: "#EAF4FB", ink: "#17456B", accent: "#78C8FF", frame: "#BCD9EE" },
  L: { bg: "#FFFFFF", ink: "#141414", accent: "#CD3E40", frame: "#141414" },
  M: { bg: "#FFFDF4", ink: "#333333", accent: "#F2B60E", frame: "#E5D9A8" },
  N: { bg: "#F6F8FB", ink: "#2C3E55", accent: "#5B8DB8", frame: "#C9D6E4" },
  O: { bg: "#F7FBFF", ink: "#1D4E7E", accent: "#2E86DE", frame: "#C4DDF5" },
  P: { bg: "#FFFBEB", ink: "#6B5410", accent: "#F2B60E", frame: "#EBD98F" },
  Q: { bg: "#F2FBF7", ink: "#14532D", accent: "#22A06B", frame: "#BFE6D2" },
  R: { bg: "#FFFFFF", ink: "#14141F", accent: "#F2B60E", frame: "#14141F" },
  S: { bg: "#F3E9D2", ink: "#4A3825", accent: "#C98B4B", frame: "#D8C39A" },
  T: { bg: "#FFFFFF", ink: "#222222", accent: "#CD3E40", frame: "#BBBBBB" },
  U: { bg: "#EFF7EC", ink: "#2F5233", accent: "#D94F30", frame: "#BFD8B8" },
  V: { bg: "#FFF6E0", ink: "#3A2E14", accent: "#B8860B", frame: "#E3C878" },
  W: { bg: "#14141F", ink: "#F2EEE6", accent: "#C3A148", frame: "#C3A148" },
  X: { bg: "#FFF1E8", ink: "#3A2A20", accent: "#78C8FF", frame: "#F2C9A8" }
};
function skRecolor(svg, look) {
  if (!look || (look.ink === "#000000" && look.accent === "#000000")) return svg;
  return String(svg)
    .replace(/class="sk-draw"/g, 'class="sk-draw sk-col"')
    .replace(/class="sk-letter-draw"/g, 'class="sk-letter-draw sk-col"')
    .replace(/class="([^"]*)"([^>]*?)fill="#000000"/g, 'class="$1 sk-colf"$2fill="#000000"');
}
function skStageGroup(dr, inner) {
  return `<g class="sk-stage sk-stagepop" transform="translate(${dr.x1.toFixed(1)} ${dr.y1.toFixed(1)}) scale(${(dr.ds / 100).toFixed(3)})">${inner}</g>`;
}
function skStageRect(x, y, w, h, rx, fill, stroke, sw, op) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" style="fill:${fill};stroke:${stroke};stroke-width:${sw || 1.6}${op ? `;opacity:${op}` : ""}"/>`;
}
function skStageCircle(cx, cy, r, fill, stroke, sw, op) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" style="fill:${fill};stroke:${stroke};stroke-width:${sw || 1.6}${op ? `;opacity:${op}` : ""}"/>`;
}
function skStagePath(d, stroke, sw, fill, dash) {
  return `<path d="${d}" style="fill:${fill || "none"};stroke:${stroke};stroke-width:${sw || 2};stroke-linecap:round;stroke-linejoin:round${dash ? `;stroke-dasharray:${dash}` : ""}"/>`;
}
function skStyleStage(fm, dr, i) {
  const look = SK_STYLE_LOOK[fm.style] || SK_STYLE_LOOK.B;
  const seed = Math.round(dr.cx * 3 + dr.cy * 7 + (i || 0) * 31 + fm.style.charCodeAt(0));
  const bg = skStageRect(1, 1, 98, 98, 6, look.bg, look.frame, 1.4);
  switch (fm.style) {
    case "A": return skStageGroup(dr, bg + skStageRect(6, 6, 88, 88, 8, "none", "#3A3A46", 1) + skStageCircle(12, 12, 3, look.accent, "none") + skStageRect(18, 10.5, 24, 3, 1.5, "#9A9AA5", "none"));
    case "B": return skStageGroup(dr, bg + skHandEls(skFrameD(4, 4, 96, 96, 4), seed, 2.2) + skStageRect(26, 7, 48, 9, 2, "#FFFFFF", "#000000", 1.8) + skStagePath("M12 11 L13.4 14.6 L17 14.8 L14.2 16.9 L15 20.4 L12 18.4 L9 20.4 L9.8 16.9 L7 14.8 L10.6 14.6 Z", "#000000", 1, "#000000") + skStagePath("M88 11 L89.4 14.6 L93 14.8 L90.2 16.9 L91 20.4 L88 18.4 L85 20.4 L85.8 16.9 L83 14.8 L86.6 14.6 Z", "#000000", 1, "#000000"));
    case "C": return skStageGroup(dr, bg + skStagePath("M6 28 L94 28 M6 48 L94 48 M6 68 L94 68 M6 88 L94 88", "#C7DCEA", 1) + `<g transform="rotate(-24 82 82)"><rect x="78" y="58" width="7" height="27" rx="2" style="fill:#2B2B2B;stroke:#2B2B2B"/><path d="M78 85 L81.5 93 L85 85 Z" style="fill:#2B2B2B"/></g>` + `<ellipse cx="87" cy="90" rx="10" ry="6.5" style="fill:#F2C9A8;stroke:#B98A5E;stroke-width:1.4"/>`);
    case "D": return skStageGroup(dr, bg + skStageRect(4, 62, 26, 20, 5, "#FDE8D7", look.frame, 1.6) + skStageRect(37, 62, 26, 20, 5, "#D7EBFD", look.frame, 1.6) + skStageRect(70, 62, 26, 20, 5, "#DDF3E4", look.frame, 1.6) + skStagePath("M30 72 L37 72 M63 72 L70 72 M34 68 L37.5 72 L34 76 M67 68 L70.5 72 L67 76", look.accent, 2.2) + skStageCircle(17, 72, 3, look.accent, "none") + skStageCircle(50, 72, 3, look.accent, "none") + skStageCircle(83, 72, 3, look.accent, "none"));
    case "E": {
      const cols = ["#CD3E40", "#2E86DE", "#2FA37C", "#8E6CC8"], ends = [[16, 18], [84, 18], [16, 82], [84, 82]];
      let out = bg;
      ends.forEach((e, k) => { out += skStagePath(`M50 50 Q${(50 + e[0]) / 2 + (k % 2 ? 6 : -6)} ${(50 + e[1]) / 2} ${e[0]} ${e[1]}`, cols[k], 3) + skStageCircle(e[0], e[1], 5, cols[k], "none"); });
      return skStageGroup(dr, out + skStageCircle(50, 50, 12, "#F2B60E", look.ink, 1.8));
    }
    case "F": return skStageGroup(dr, bg + skStageRect(30, 6, 40, 20, 4, "#DCEBFA", look.ink, 1.8) + skStagePath("M50 34 L66 46 L50 58 L34 46 Z", look.ink, 1.8, "#FFF3D6") + skStageRect(30, 66, 40, 20, 4, "#DDF3E4", look.ink, 1.8) + skStagePath("M50 26 L50 34 M50 58 L50 66 M47 62 L50 66 L53 62", look.accent, 2.2));
    case "G": return skStageGroup(dr, bg + skStageRect(6, 53, 88, 3, 1.5, look.accent, "none") + skStageCircle(16, 54.5, 4, look.ink, "none") + skStageCircle(38, 54.5, 4, look.accent, "none") + skStageCircle(62, 54.5, 4, look.ink, "none") + skStageCircle(84, 54.5, 4, look.accent, "none") + skStageRect(8, 34, 16, 10, 3, "#FFF3D6", look.frame, 1.4) + skStageRect(30, 62, 16, 10, 3, "#FFF3D6", look.frame, 1.4) + skStageRect(54, 34, 16, 10, 3, "#FFF3D6", look.frame, 1.4) + skStageRect(76, 62, 16, 10, 3, "#FFF3D6", look.frame, 1.4));
    case "H": return skStageGroup(dr, bg + skStageCircle(38, 50, 26, "#2FA37C", look.ink, 1.8, .3) + skStageCircle(62, 50, 26, "#F2B60E", look.ink, 1.8, .38));
    case "I": return skStageGroup(dr, bg + skStagePath("M20 8 L20 92 M40 8 L40 92 M60 8 L60 92 M80 8 L80 92 M8 20 L92 20 M8 40 L92 40 M8 60 L92 60 M8 80 L92 80", "#D5DCE8", 1) + skStagePath("M12 88 L12 12 M12 88 L90 88", look.ink, 2) + skStagePath("M16 78 L38 60 L60 42 L84 18", look.accent, 3.2) + skStageCircle(16, 78, 3, look.accent, "none") + skStageCircle(38, 60, 3, look.accent, "none") + skStageCircle(60, 42, 3, look.accent, "none") + skStageCircle(84, 18, 3, look.accent, "none"));
    case "J": {
      const fills = ["#CD3E40", "#E8833A", "#F2B60E", "#2FA37C"], ws = [30, 48, 66, 84];
      let out = bg;
      ws.forEach((w, k) => { const y1 = 14 + k * 18, y2 = y1 + 16; out += skStagePath(`M${50 - w / 2 + 4} ${y1} L${50 + w / 2 - 4} ${y1} L${50 + w / 2} ${y2} L${50 - w / 2} ${y2} Z`, "#FFFFFF", 1.5, fills[k]); });
      return skStageGroup(dr, out);
    }
    case "K": {
      if (fm.variant === "iceberg") return skStageGroup(dr, skStageRect(1, 1, 98, 44, 6, "#DFF2FF", "none") + skStageRect(1, 45, 98, 54, 6, "#2E7FB8", "none") + skStagePath("M32 45 L44 22 L58 30 L68 45 L60 78 L42 84 L34 62 Z", "#9CC8E8", 1.8, "#FFFFFF") + skStagePath("M6 45 L94 45", "#FFFFFF", 1.6));
      if (fm.variant === "seedtree") return skStageGroup(dr, bg + skStageRect(1, 80, 98, 19, 6, "#CDE7C5", "none"));
      if (fm.variant === "mirror") return skStageGroup(dr, skStageRect(1, 1, 98, 98, 6, "#EAF6FF", look.frame, 1.4));
      if (fm.variant === "chain") return skStageGroup(dr, skStageRect(1, 1, 98, 98, 6, "#F1F1F4", look.frame, 1.4));
      if (fm.variant === "scale") return skStageGroup(dr, skStageRect(1, 1, 98, 98, 6, "#FFF7E8", look.frame, 1.4));
      return skStageGroup(dr, bg);
    }
    case "L": {
      let dots = "";
      for (let x = 8; x <= 92; x += 12) for (let y = 8; y <= 92; y += 12) dots += skStageCircle(x, y, 1.5, "#E3E3E3", "none");
      return skStageGroup(dr, bg + dots + skStageRect(4, 16, 92, 68, 3, "#FFFFFF", "none"));
    }
    case "M": return skStageGroup(dr, bg + skStageRect(26, 4, 48, 10, 3, look.accent, "none") + skStageRect(5, 18, 42, 30, 4, "#FDE8D7", "none") + skStageRect(53, 14, 42, 26, 4, "#D7EBFD", "none") + skStageRect(8, 54, 38, 32, 4, "#DDF3E4", "none") + skStageRect(54, 48, 42, 38, 4, "#FDE3E3", "none"));
    case "N": return skStageGroup(dr, bg + skStageRect(6, 38, 24, 24, 4, "#D7EBFD", look.ink, 1.8) + skStageRect(38, 38, 24, 24, 4, "#DDF3E4", look.ink, 1.8) + skStageRect(70, 38, 24, 24, 4, "#FDE8D7", look.ink, 1.8) + skStagePath("M30 50 L38 50 M62 50 L70 50 M35 46 L39 50 L35 54 M67 46 L71 50 L67 54", look.accent, 2.2) + skStageCircle(18, 50, 3, look.ink, "none") + skStageCircle(50, 50, 6, "none", look.ink, 1.8) + skStagePath("M76 50 L80 55 L88 44", "#2FA37C", 2.6));
    case "O": return skStageGroup(dr, bg + skStagePath("M50 20 A30 30 0 0 1 80 50", "#2E86DE", 13) + skStagePath("M80 50 A30 30 0 0 1 50 80", "#2FA37C", 13) + skStagePath("M50 80 A30 30 0 0 1 20 50", "#F2B60E", 13) + skStagePath("M20 50 A30 30 0 0 1 50 20", "#CD3E40", 13) + skStagePath("M74 42 L82 52 L72 54 Z", "#2E86DE", 1, "#2E86DE") + skStageCircle(50, 50, 9, "#FFFFFF", look.ink, 1.8));
    case "P": return skStageGroup(dr, bg + skStageRect(8, 84, 84, 2, 1, look.frame, "none"));
    case "Q": return skStageGroup(dr, bg + skStagePath("M10 90 L90 90 M20 86 L20 90 M35 86 L35 90 M50 86 L50 90 M65 86 L65 90 M80 86 L80 90", look.frame, 1.4));
    case "R": return skStageGroup(dr, bg + skStageRect(8, 36, 84, 26, 4, look.accent, "none", 0, .9));
    case "S": return skStageGroup(dr, skStagePath("M16 18 L34 13 L52 18 L70 13 L86 20 L82 38 L88 55 L82 72 L86 84 L66 79 L48 86 L30 80 L14 85 L18 66 L12 50 L18 34 Z", look.frame, 1.8, look.bg) + `<g transform="rotate(-18 22 14)"><rect x="12" y="9" width="20" height="9" style="fill:#F2D492;opacity:.85"/></g>` + `<g transform="rotate(16 80 14)"><rect x="70" y="9" width="20" height="9" style="fill:#F2D492;opacity:.85"/></g>` + skStageRect(24, 24, 52, 52, 2, "#FFFFFF", look.frame, 1.4));
    case "T": return skStageGroup(dr, skStageRect(1, 1, 49, 98, 6, "#FDE3E3", "none") + skStageRect(50, 1, 49, 98, 6, "#D7EBFD", "none") + skStageRect(49.2, 1, 1.6, 98, 0, look.ink, "none") + skStageCircle(50, 50, 10, "#FFFFFF", look.ink, 1.8) + skGlyphText(50, 54, "VS", 10, seed + 5));
    case "U": return skStageGroup(dr, bg + skStagePath("M12 82 C30 60 24 44 44 40 C64 36 58 22 80 16", look.ink, 2.6, "none", "5 4") + skStageCircle(12, 82, 3.4, look.accent, "none") + skStageCircle(44, 40, 3.4, look.accent, "none") + skStageCircle(80, 16, 3.4, look.accent, "none") + skStagePath("M80 16 L80 4", look.ink, 2) + skStagePath("M80 4 L90 7 L80 10 Z", look.accent, 1, look.accent));
    case "V": return skStageGroup(dr, skStageRect(8, 8, 84, 84, 5, look.bg, look.frame, 1.8) + skStagePath("M74 8 L92 26 L74 26 Z", look.frame, 1.4, "#F2DFA8") + skStageRect(18, 20, 34, 3, 1.5, look.accent, "none"));
    case "W": return skStageGroup(dr, bg + skStageRect(9, 9, 82, 82, 3, "none", look.frame, 1.2) + skStageRect(1, 1, 8, 8, 0, look.accent, "none") + skStageRect(91, 1, 8, 8, 0, look.accent, "none") + skStageRect(1, 91, 8, 8, 0, look.accent, "none") + skStageRect(91, 91, 8, 8, 0, look.accent, "none"));
    case "X": return skStageGroup(dr, skStageCircle(50, 50, 47, "#FFE3D3", look.frame, 1.4));
    default: return skStageGroup(dr, bg);
  }
}
function skStyleSvg(fm, step, dr, i) {
  const seed = Math.round(dr.cx * 3 + dr.cy * 7 + (i || 0) * 31 + fm.style.charCodeAt(0));
  switch (fm.style) {
    case "A": return skStickman(step, dr.cx, dr.cy + 2, dr.ds * .72, { pose: fm.pose, identity: fm.identity });
    case "C": return skConcreteSvg(fm, step, dr, .92) + `<g class="sk-marker-tip" style="--sk-tip-x:${(dr.ds - 20).toFixed(1)}px;--sk-tip-y:${(dr.ds * .42).toFixed(1)}px"><path class="sk-draw" pathLength="100" d="M${(dr.x1 + 7).toFixed(1)} ${(dr.y1 + 9).toFixed(1)} L${(dr.x1 + 14).toFixed(1)} ${(dr.y1 + 3).toFixed(1)}" fill="none" stroke="#000000" stroke-width="2.4" stroke-linecap="round"/><circle cx="${(dr.x1 + 7).toFixed(1)}" cy="${(dr.y1 + 9).toFixed(1)}" r="2.6" fill="#000000"/></g>`;
    case "D": return skConcreteSvg(fm, step, dr, .5, 0, -.16);
    case "E": return fm.vis === "mindmap" ? skDoodle("spark", dr.cx, dr.cy, dr.ds * .3) : skConcreteSvg(fm, step, dr, .3);
    case "F": return skConcreteSvg(fm, step, dr, .32, 0, -.26);
    case "G": return fm.vis !== "timeline" ? skConcreteSvg(fm, step, dr, .3, .22, -.22) : "";
    case "H": return skDoodle("venn", dr.cx, dr.cy, dr.ds * .96) + (fm.vis !== "venn" ? skConcreteSvg(fm, step, dr, .3) : "");
    case "I": return "";
    case "J": return "";
    case "K": {
      if (fm.variant === "scale") return skLocalGroup(dr, skHandEls("M24 34 L76 26 M50 30 L50 72 M24 34 L14 54 L34 54 Z M76 26 L66 46 L86 46 Z M36 82 L64 82 L56 72 L44 72 Z", seed, 2.5));
      if (fm.variant === "chain") return skLocalGroup(dr, skHandCircle(21, 50, 10, 7, seed + 3, false) + skHandCircle(35, 50, 10, 7, seed + 5, false) + skHandCircle(65, 50, 10, 7, seed + 7, false) + skHandCircle(79, 50, 10, 7, seed + 9, false) + skHandEls("M47 37 L53 45 L47 53 L53 61", seed + 11, 2.5));
      if (fm.variant === "mirror") return skLocalGroup(dr, skHandCircle(50, 42, 24, 30, seed + 3, false) + skHandEls("M50 72 L50 84 M36 86 L64 86", seed + 5, 2.5) + skStickFace(/sad|tears/.test(skStepText(step)) ? "sad" : "viewer", 50, 42, fm.identity, seed, false));
      if (fm.variant === "seedtree") return skDoodle("seed", dr.cx - dr.ds * .22, dr.cy + dr.ds * .08, dr.ds * .42) + skLocalGroup(dr, skHandEls("M38 58 C46 49 54 49 62 58 M58 52 L63 58 L56 60", seed, 2.4)) + skDoodle("tree", dr.cx + dr.ds * .2, dr.cy - dr.ds * .02, dr.ds * .52);
      if (fm.variant === "iceberg") return "";
      return skDoodle(fm.variant === "bridge" ? "bridge" : "mountain", dr.cx, dr.cy, dr.ds * .96);
    }
    case "L": {
      const count = /before|after|then|dialogue|story/.test(skStepText(step)) ? 3 : 2;
      const panels = count === 3 ? [[7, 28], [36, 28], [65, 28]] : [[10, 38], [52, 38]];
      const poses = ["stand", fm.pose || "point", /sad|adjust/.test(skStepText(step)) ? "head-down" : "chest-out"];
      let out = skLocalGroup(dr, panels.map((p, pi) => skHandEls(skFrameD(p[0], 20, p[0] + p[1], 80, 4), seed + pi * 7, 2.4)).join(""));
      panels.forEach((p, pi) => { out += skStickman(step, dr.x1 + dr.ds * (p[0] + p[1] / 2) / 100, dr.y1 + dr.ds * .5, dr.ds * (count === 3 ? .34 : .42), { pose: poses[pi], identity: fm.identity }); });
      if (/\b(say|asks|talk|question)\b/.test(skStepText(step))) out += skDoodle("speech", dr.x1 + dr.ds * (panels[1][0] + panels[1][1] - 4) / 100, dr.y1 + dr.ds * .3, dr.ds * .18);
      return out;
    }
    case "M": return skLocalGroup(dr, skHandEls(skFrameD(14, 11, 86, 29, 4) + " " + skFrameD(56, 39, 85, 63, 4) + " M20 78 L44 78 M24 78 L24 68 M34 78 L34 62 M44 78 L44 70 M44 50 L56 50 M70 63 L52 72", seed, 2.4) + skHandCircle(30, 50, 13, 13, seed + 3, false)) + skConcreteSvg(fm, step, dr, .32, -.2, 0);
    case "N": return "";
    case "O": return skConcreteSvg(fm, step, dr, .26);
    case "P": {
      const c = fm.counts || { total: 10, filled: 5 }; let out = "";
      const spacing = c.total === 1 ? 80 : 80 / (c.total - 1), hw = Math.min(4, spacing * .34), hr = Math.min(3.1, spacing * .3);
      for (let k = 0; k < c.total; k++) { const x = c.total === 1 ? 50 : 10 + k * spacing; const filled = k < c.filled; out += `<g class="sk-count" style="animation-delay:${(k * .15).toFixed(2)}s">` + skHandCircle(x, 46, hr, hr, seed + k * 7, filled) + skHandEls(`M${x.toFixed(1)} 52 L${x.toFixed(1)} 66 M${x.toFixed(1)} 57 L${(x - hw).toFixed(1)} 63 M${x.toFixed(1)} 57 L${(x + hw).toFixed(1)} 63 M${x.toFixed(1)} 66 L${(x - hw).toFixed(1)} 80 M${x.toFixed(1)} 66 L${(x + hw).toFixed(1)} 80`, seed + k * 11, filled ? 2.6 : 2.1) + `</g>`; }
      return skLocalGroup(dr, out);
    }
    case "Q": {
      if (fm.variant === "balance") return skDoodle("scale", dr.cx, dr.cy, dr.ds * .96);
      if (fm.variant === "numberline") { const num = Number((/(\d+(?:\.\d+)?)/.exec(skStepText(step)) || [0, 5])[1]); const x = 14 + Math.max(0, Math.min(10, num)) * 7.2; return skLocalGroup(dr, skHandEls("M12 58 L88 58 M82 52 L90 58 L82 64 M20 52 L20 64 M36 52 L36 64 M52 52 L52 64 M68 52 L68 64 M84 52 L84 64", seed, 2.5) + skHandCircle(x, 58, 3.4, 3.4, seed + 3, true)); }
      const s = skStepText(step); let num = 1, den = 2; const m = /(\d+)\s*\/\s*(\d+)/.exec(s); if (m) { num = Number(m[1]); den = Number(m[2]); } else if (/three quarters/.test(s)) { num = 3; den = 4; } else if (/quarter/.test(s)) { num = 1; den = 4; } else if (/third/.test(s)) { num = 1; den = 3; }
      den = Math.max(2, Math.min(8, den)); num = Math.max(0, Math.min(den, num)); let out = "";
      for (let k = 0; k < den; k++) { const x1 = 12 + k * (76 / den), x2 = 12 + (k + 1) * (76 / den); const d = skHandD(`M${x1.toFixed(1)} 38 L${x2.toFixed(1)} 38 L${x2.toFixed(1)} 62 L${x1.toFixed(1)} 62 Z`, seed + k * 7, 1); out += `<path class="${k < num ? "sk-draw sk-fillbar" : "sk-draw"}" style="animation-delay:${(k * .18).toFixed(2)}s" pathLength="100" d="${d}" fill="${k < num ? "#000000" : "none"}" stroke="#000000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`; }
      return skLocalGroup(dr, out);
    }
    case "R": { const kw = fm.keyword || "POINT"; const size = skKineticSize(kw, dr.ds); const w = skTextUnits(kw) * size; return skGlyphText(dr.cx, dr.cy + size * .36, kw, size, seed) + `<path class="sk-draw" pathLength="100" d="${skHandD(`M${(dr.cx - w / 2).toFixed(1)} ${(dr.cy + size * .58).toFixed(1)} L${(dr.cx + w / 2).toFixed(1)} ${(dr.cy + size * .58).toFixed(1)}`, seed + 3, 1.1)}" fill="none" stroke="#000000" stroke-width="2.2" stroke-linecap="round"/>`; }
    case "S": return skLocalGroup(dr, skHandEls("M16 18 L34 13 L52 18 L70 13 L86 20 L82 38 L88 55 L82 72 L86 84 L66 79 L48 86 L30 80 L14 85 L18 66 L12 50 L18 34 Z M24 16 L34 24 M76 16 L66 24", seed, 2.4)) + skConcreteSvg(fm, step, dr, .52);
    case "T": return skDoodle("compare", dr.cx, dr.cy, dr.ds * .96);
    case "U": return /\b(girl|boy|woman|man|person|she|he)\b/.test(skStepText(step)) ? skStickman(step, dr.cx - dr.ds * .28, dr.cy + dr.ds * .27, dr.ds * .3, { pose: "walk", identity: fm.identity }) : "";
    case "V": { const txt = fm.evidence || fm.keyword || "STUDY"; const size = Math.max(11, Math.min(dr.ds * .34, (dr.ds * .58) / Math.max(1, skTextUnits(txt)))); return skGlyphText(dr.cx, dr.cy + 2, txt, size, seed + 5); } /* v188: no SOURCE overlay text — it sat on the step label and made both unreadable */
    case "W": return skConcreteSvg(fm, step, dr, .58);
    case "X": return skCloseupSvg(step, dr, fm);
    default: return skConcreteSvg(fm, step, dr, .96);
  }
}
function skStepForm(step, i, total) {
  const s = `${step.head || ""} ${step.line || ""}`.toLowerCase();
  const meta = skStyleMeta(step, { index: i, total });
  const style = meta.code, cat = SK_STYLE_CATALOG[style];
  const F = [
    ["compare", "compare", "sway", /compare|difference|versus|\bvs\b|both sides|rendu|theda/],
    ["venn", "venn", "pulse", /overlap|common|share|both have|renditiki/],
    ["cycle", "cycle", "spin", /cycle|repeat|again and again|round and round|malli malli|tiruguthundhi/],
    ["timeline", "timeline", "flow", /timeline|history|year|first.*then|before.*after|kaalam|samvatsaram/],
    ["pyramid", "pyramid", "grow", /pyramid|levels|layers|top to bottom|steps up/],
    ["coordinate", "coordinate", "grow", /graph|increase|decrease|axis|peruguthundhi|thagguthundhi/],
    ["journey", "journey", "flow", /journey|route|path|travel|prayanam|velladam/],
    ["map", "map", "flow", /map|place|location|area|pradesam/],
    ["framework", "framework", "pulse", /framework|what.*how.*why|parts of|system/],
    ["mindmap", "mindmap", "pulse", /mind ?map|ideas|brainstorm|alochana/],
    ["flowchart", "flowchart", "flow", /decision|if .* then|choose|flowchart/],
    ["infographic", "chart", "grow", /\d+\s*%|percent|count|number|statistics|enni/],
    ["portrait", "portrait", "bounce", /person|people|manishi|lecturer|teacher/],
    ["scene", "scene", "sway", /scene|village|mountain scene|place scene/],
  ];
  const legacy = F.find(f => f[3].test(s));
  const vis0 = boardVisKind(s) || step.vis || "person";
  const A = { sun: "rise", vapour: "rise", rain: "fall", snow: "fall", water: "flow", river: "flow", gear: "spin", cycle: "spin", plant: "grow", sprout: "grow", tree: "grow", seed: "grow", person: "bounce", behavior: "bounce", emotion: "bounce", heart: "pulse", idea: "pulse", thought: "pulse", star: "pulse", spark: "pulse", bird: "wave", fish: "wave", fire: "pulse", clock: "spin", chart: "grow", battery: "pulse" };
  let form = cat.form, vis = vis0, anim = (legacy && legacy[2]) || A[vis0] || "sway";
  if (["A", "X", "L"].includes(style)) { vis = "person"; anim = "stick"; }
  else if (style === "J") { vis = "pyramid"; anim = "grow"; }
  else if (style === "K") { vis = meta.variant; anim = meta.variant === "seedtree" ? "grow" : "morph"; }
  else if (style === "N") { vis = "pipeline"; anim = "flow"; }
  else if (style === "P") { vis = "pictogram"; anim = "grow"; }
  else if (style === "Q") { vis = "math"; anim = "grow"; }
  else if (style === "R") { vis = "kinetic"; anim = "pulse"; }
  else if (style === "T") { vis = "compare"; anim = "sway"; }
  else if (style === "V") { vis = "evidence"; anim = "pulse"; }
  else if (["E", "G", "H", "I", "O", "U"].includes(style)) { if (vis0 === "person" || vis0 === "scene") vis = cat.doodle; }
  else if (style === "F" || style === "D") anim = "flow";
  return { form, vis, anim, action: skStickAction(step), style, styleName: cat.name, variant: meta.variant, keyword: meta.keyword, counts: meta.counts, evidence: meta.evidence, pose: skStickPose(step), identity: (step && step._skIdentity) || skStickIdentity(step) };
}
function skNodeSvg(n, step, i, total) {
  const lr = skLabelRect(n, step);
  const lines = lr.lines, size = lr.size;
  const label = lines.map((ln, li) => skText((lr.x1 + lr.x2) / 2, lr.y1 + size + 2 + li * (size + 2.5), ln, size, i * 7 + li)).join("");
  if (n.shape === "label") return label;
  const dr = skDrawingRect(n);
  const fm = skStepForm(step, i, total);
  const vis = fm.vis;
  const look = SK_STYLE_LOOK[fm.style] || SK_STYLE_LOOK.B;
  /* v178 dense rough page: drawings sit directly on the white
     board in pure black marker — no stage cards or frames,
     like a lecturer's rough notes. Form styles keep their
     form drawing, drawn plain. */
  let inner;
  if (n.lh != null) {
    if (["P", "Q", "R", "A", "X", "L", "V"].includes(fm.style)) inner = skStyleSvg(fm, step, dr, i);
    else if (fm.style === "K") inner = fm.variant === "iceberg" ? skDoodle("iceberg", dr.cx, dr.cy, dr.ds * .96) : skStyleSvg(fm, step, dr, i);
    else if (fm.style === "H") inner = skDoodle("venn", dr.cx, dr.cy, dr.ds * .96);
    else if (fm.style === "T") inner = skDoodle("compare", dr.cx, dr.cy, dr.ds * .96);
    else if (fm.style === "U") inner = skDoodle("journey", dr.cx, dr.cy, dr.ds * .96) + skStyleSvg(fm, step, dr, i);
    else inner = skConcreteSvg({ ...fm, vis: fm.vis === "pipeline" ? "flowchart" : fm.vis }, step, dr, .96);
  } else inner = skStyleStage(fm, dr, i) + skRecolor(skStyleSvg(fm, step, dr, i), look);
  const draw = `<g class="sk-anim sk-anim-${fm.anim}" data-form="${fm.form}" data-style="${fm.style}" style="--sk-ink:${n.lh != null ? "#000000" : look.ink};--sk-accent:${n.lh != null ? "#000000" : look.accent}">${inner}</g>`;
  /* speech bubble beside the drawing where a person speaks/asks */
  const talk = ["person", "behavior", "emotion", "speech", "thought", "portrait"].includes(vis) || /\b(say|says|ask|asks|talk|question|cheppu|adugu)\b/i.test(String(step.line || ""));
  const bubble = n.lh == null && talk && vis !== "speech" && !["L", "M", "N", "P", "Q", "R", "V", "W"].includes(fm.style) ? skDoodle("speech", dr.cx + dr.ds / 2 + 13, dr.cy - 16, 19) : "";
  return draw + bubble + label;
}
function skLinkSvg(lk, layout) {
  const segs = skLinkSegments(lk, layout);
  const dot = lk.dot ? `<path d="${skWobEllipse(lk.dot[0], lk.dot[1], 4, 3.6, (lk.b || 0) * 7 + 2)}" fill="#000000" stroke="#000000" stroke-width="1.1"/>` : "";
  const pts = lk.poly ? lk.poly : [[segs[0][0].x, segs[0][0].y], [segs[0][1].x, segs[0][1].y]];
  /* v178: smooth hand curve — the routed points already carry
     the curve; drawn as one flowing marker stroke with a
     gentle bow, never jittered zigzag. */
  const baseW = lk.dash ? 1.1 : 1.3;
  const line = `<path class="sk-draw" pathLength="100" d="${skSmoothD(pts.map(q => [Number(q[0]), Number(q[1])]))}" fill="none" stroke="#000000" stroke-width="${baseW}" stroke-linecap="round" stroke-linejoin="round"${lk.dash ? ` stroke-dasharray="5 5"` : ""}/>`;
  let head = "";
  if (lk.arrow && pts.length > 1) {
    const q = { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
    const prev = { x: pts[pts.length - 2][0], y: pts[pts.length - 2][1] };
    const a = Math.atan2(q.y - prev.y, q.x - prev.x);
    const segLen = Math.hypot(q.x - prev.x, q.y - prev.y);
    const cap = lk.gap ? Math.min(6, segLen * .45) : Infinity;
    const s1 = Math.min(8.5 + skJ((lk.b || 0) * 7, 1.2), cap), s2 = Math.min(7 + skJ((lk.b || 0) * 11, 1.2), cap);
    head = `<path class="sk-draw" pathLength="100" d="${skSmoothD([[(q.x - s1 * Math.cos(a - .5)), (q.y - s1 * Math.sin(a - .5))], [q.x, q.y], [(q.x - s2 * Math.cos(a + .42)), (q.y - s2 * Math.sin(a + .42))]])}" stroke="#000000" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return dot + line + head;
}

/* v189 (Ajju 2026-12-06): mechanical cutaway representation —
   a bike engine explained the way a bike is actually explained:
   petrol/air in, piston in the cylinder, spark plug flash,
   crankshaft turning, chain driving the rear wheel. The part
   being explained is highlighted in sync with its step/voice. */
const MECH_ORDER = ["petrol", "piston", "spark", "crank", "chain", "wheel"];
const MECH_RX = { petrol: /petrol|fuel|tank|intake/, piston: /piston/, spark: /spark/, crank: /crank/, chain: /\bchain\b/, wheel: /wheel|tyre|tire/ };
const MECH_FALLBACK = {
  petrol: ["Petrol", "petrol tank nundi engine ki velthundhi"],
  piston: ["Piston", "piston paiki kindhaki kaduluthundhi"],
  spark: ["Spark plug", "spark plug petrol ni fire chesthundhi"],
  crank: ["Crank", "crank shaft tiruguthundhi"],
  chain: ["Chain", "chain venaka wheel ni tiruguthundhi"],
  wheel: ["Wheel", "wheel tirigithe bike munduku velthundhi"],
};
function mechSteps(v) {
  const cards = (v && v.cards || []).filter(c => c && (c.line || c.head));
  const used = new Set();
  return MECH_ORDER.map(part => {
    const hit = cards.find(c => !used.has(c) && (c.part === part || MECH_RX[part].test(`${c.head || ""} ${c.line || ""}`.toLowerCase())));
    if (hit) used.add(hit);
    const fb = MECH_FALLBACK[part];
    return { head: fb[0], line: hit ? hit.line : fb[1], vis: part === "spark" ? "sparkplug" : part, part };
  });
}
function mechGateCheck(labels) {
  const issues = [];
  const drawings = [
    { x1: 70, y1: 268, x2: 142, y2: 308, t: "tank" }, { x1: 164, y1: 228, x2: 214, y2: 336, t: "cylinder" },
    { x1: 166, y1: 186, x2: 206, y2: 240, t: "spark" }, { x1: 143, y1: 314, x2: 240, y2: 404, t: "engine" },
    { x1: 162, y1: 344, x2: 206, y2: 388, t: "crank" }, { x1: 202, y1: 348, x2: 252, y2: 410, t: "chain" },
    { x1: 208, y1: 344, x2: 316, y2: 452, t: "wheel" }, { x1: 20, y1: 368, x2: 96, y2: 442, t: "frontwheel" },
  ];
  const rects = labels.map(l => { const w = skGlyphLayout(l.t, l.size).total * (l.size / 10); const x1 = l.anchor === "end" ? l.x - w : l.anchor === "start" ? l.x : l.x - w / 2; return { x1, x2: x1 + w, y1: l.y - l.size, y2: l.y + 3, t: l.t }; });
  const clear = (a, b) => a.x2 + 4 <= b.x1 || b.x2 + 4 <= a.x1 || a.y2 + 4 <= b.y1 || b.y2 + 4 <= a.y1;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) if (!clear(rects[i], rects[j])) issues.push(`mech-label-overlap-${rects[i].t}-${rects[j].t}`);
    for (const d of drawings) if (!clear(rects[i], d)) issues.push(`mech-label-on-drawing-${rects[i].t}-${d.t}`);
  }
  return issues;
}
/* Hard gate (Ajju 2026-12-07): a mechanical / how-it-works topic must
   use the 3D blueprint parts representation — never a human face,
   never generic whiteboard fragments. The Worker marks such visuals
   rep "mech", but if it ever misses, the room itself routes the
   topic to the blueprint here, so a mechanical lecture can never
   render a person/face. Abstract "machine" topics (machine
   learning, algorithms, software) are NOT mechanical. */
function mechTopicOfApp(v) {
  if (!v) return false;
  const t = String(v.title || "").toLowerCase();
  const s = t + " " + (v.cards || []).concat(v.details || []).map(c => `${c.head || ""} ${c.line || ""}`).join(" ").toLowerCase();
  if (/machine learning|deep learning|neural network|algorithm|software/i.test(t)) return false;
  const machine = /\b(bike|motorcycle|engine|motor|pump|machine|vehicle|car|scooter)\b/.test(t);
  const howWork = /ela|how|run|work|pani|tirug|kadul|engine|parts|lopala/.test(t) || /\b(piston|crank|spark plug|engine)\b/.test(s);
  return machine && howWork;
}
function mechSvg(v, opts) {
  const all = !!(opts && opts.all);
  const steps = mechSteps(v);
  const title = String(v.title || "Bike engine").slice(0, 34);
  const titleUp = title.toUpperCase();
  const tSize = skTitleFitSize(titleUp);
  /* v190: 3D blueprint style — deep-blue blueprint field, fine
     grid, white/cyan technical lines, isometric cutaway parts
     with depth shading, exploded layers and dimension callouts. */
  const ink = "#EAF6FF", acc = "#7DE3FF", focus = "#FFD166";
  const part = (i, inner) => `<g class="sk-step mech-part${all ? " shown" : ""}" data-step="${i}" data-part="${steps[i].part}">${inner}</g>`;
  const labels = [
    { t: "PETROL TANK", x: 70, y: 214, size: 12, anchor: "middle" },
    { t: "SPARK PLUG", x: 185, y: 176, size: 12.5, anchor: "middle" },
    { t: "CYLINDER", x: 150, y: 258, size: 12.5, anchor: "end" },
    { t: "PISTON", x: 228, y: 274, size: 12.5, anchor: "start" },
    { t: "CRANK", x: 132, y: 350, size: 11.5, anchor: "end" },
    { t: "CHAIN", x: 258, y: 318, size: 12.5, anchor: "start" },
    { t: "ENGINE", x: 204, y: 432, size: 12.5, anchor: "end" },
    { t: "WHEEL", x: 262, y: 470, size: 12.5, anchor: "middle" },
  ];
  const issues = mechGateCheck(labels);
  if (skTitleWidthAt(titleUp, tSize) > 330) issues.push("mech-title-fit");
  const labelSvg = labels.map((l, i) => skGlyphText(l.x, l.y, l.t, l.size, 700 + i * 13, l.anchor, "mech-label bp-label")).join("");
  const callouts = `<g class="bp-callouts" fill="none" stroke="${acc}" stroke-width="1.3">
    <path d="M70 220 L44 220 L44 284 L68 288"/><path d="M185 184 L185 194"/><path d="M154 254 L164 254"/>
    <path d="M214 270 L226 270"/><path d="M136 352 L160 364"/><path d="M238 354 L254 330"/>
    <path d="M184 406 L184 416"/><path d="M262 452 L262 456"/>
    <path d="M158 238 L158 334 M152 238 L164 238 M152 334 L164 334"/>
    <path d="M58 500 L262 500 M58 494 L58 506 M262 494 L262 506"/>
  </g><g fill="${acc}"><circle cx="68" cy="288" r="2"/><circle cx="185" cy="194" r="2"/><circle cx="164" cy="254" r="2"/><circle cx="214" cy="270" r="2"/><circle cx="160" cy="364" r="2"/><circle cx="238" cy="354" r="2"/><circle cx="184" cy="406" r="2"/><circle cx="262" cy="452" r="2"/></g>`;
  const body = `
  <g class="bp-frame" fill="none" stroke="${acc}" stroke-width="1.4"><path d="M10 452 L310 452"/><path d="M58 405 L92 312 L118 296 L196 292 L232 284 L262 398 M118 296 L184 366 L262 398" stroke="${ink}" stroke-width="2"/><path d="M66 399 L100 306 L126 290 L204 286 L240 278 L270 392" opacity=".45"/><ellipse cx="58" cy="405" rx="34" ry="37" stroke="${ink}" stroke-width="2.2"/><ellipse cx="66" cy="399" rx="34" ry="37" opacity=".45"/><circle cx="58" cy="405" r="5" fill="${ink}"/><path d="M84 306 L102 292" stroke="${ink}" stroke-width="2.2"/><path d="M206 288 L238 282" stroke="${ink}" stroke-width="2.6"/></g>
  <g class="bp-engine"><polygon points="145,330 160,316 238,316 223,330" fill="rgba(224,242,254,.22)" stroke="${ink}" stroke-width="2"/><polygon points="223,330 238,316 238,388 223,402" fill="rgba(56,189,248,.28)" stroke="${ink}" stroke-width="2"/><rect x="145" y="330" width="78" height="72" fill="rgba(21,101,192,.35)" stroke="${ink}" stroke-width="2.2"/><path d="M145 330 L160 344 M223 330 L208 344" stroke="${ink}" stroke-width="1.4"/></g>
  ${part(0, `<g class="bp-tank"><polygon points="82,286 98,274 142,274 126,286" fill="rgba(224,242,254,.22)" stroke="${ink}" stroke-width="2"/><path class="mech-hl" d="M76 288 C90 276 124 276 134 288 C124 300 86 300 76 288Z" fill="rgba(125,211,252,.18)" stroke="${ink}" stroke-width="2.2"/><path class="mech-hl" d="M118 300 C132 304 146 306 158 308" fill="none" stroke="${ink}" stroke-width="2"/><path class="mech-flow" d="M136 303 L154 308 M144 301 L155 309" stroke="${acc}" stroke-width="2" fill="none" stroke-linecap="round"/></g>`)}
  ${part(1, `<g class="bp-cylinder"><polygon points="166,246 176,236 214,236 204,246" fill="rgba(224,242,254,.22)" stroke="${ink}" stroke-width="2"/><rect class="mech-hl" x="166" y="246" width="38" height="88" fill="rgba(21,101,192,.30)" stroke="${ink}" stroke-width="2.2"/><path d="M204 246 L214 236 L214 324 L204 334" fill="rgba(56,189,248,.25)" stroke="${ink}" stroke-width="1.8"/><path d="M166 260 L204 260 M166 318 L204 318" stroke="${ink}" stroke-width="1.3"/><g class="mech-piston"><ellipse class="mech-hl" cx="185" cy="272" rx="17" ry="5" fill="rgba(224,242,254,.30)" stroke="${ink}" stroke-width="2"/><rect class="mech-hl" x="168" y="272" width="34" height="15" fill="rgba(125,211,252,.22)" stroke="${ink}" stroke-width="2.2"/><path d="M168 278 L202 278" stroke="${ink}" stroke-width="1.2"/></g><path class="mech-rod" d="M185 290 L185 362" stroke="${ink}" stroke-width="2.2"/></g>`)}
  ${part(2, `<g class="bp-spark"><path d="M176 206 L185 198 L194 206" fill="none" stroke="${acc}" stroke-width="1.3" stroke-dasharray="3 3"/><path class="mech-hl" d="M178 196 L192 196 L192 212 L178 212Z M174 212 L196 212 L196 224 L174 224Z" fill="rgba(224,242,254,.24)" stroke="${ink}" stroke-width="2.2"/><path d="M166 230 L176 222 L214 222 L204 230Z" fill="rgba(224,242,254,.20)" stroke="${ink}" stroke-width="1.8"/><path d="M176 232 L176 244 M194 232 L194 244" stroke="${acc}" stroke-width="1.2" stroke-dasharray="3 3"/><path class="mech-spark" d="M185 238 L178 252 L189 250 L182 264" fill="none" stroke="${focus}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>`)}
  ${part(3, `<g class="mech-crank"><ellipse cx="190" cy="360" rx="20" ry="18" fill="none" stroke="${acc}" stroke-width="1.6" opacity=".55"/><circle class="mech-hl" cx="184" cy="366" r="20" fill="rgba(125,211,252,.20)" stroke="${ink}" stroke-width="2.2"/><path d="M184 366 L199 353 M184 366 L169 379 M184 366 L199 379 M184 366 L169 353" stroke="${ink}" stroke-width="1.8"/></g><circle cx="184" cy="366" r="4" fill="${ink}"/>`)}
  ${part(4, `<circle cx="204" cy="366" r="9" fill="none" stroke="${ink}" stroke-width="1.8"/><circle cx="252" cy="398" r="12" fill="none" stroke="${ink}" stroke-width="1.8"/><path class="mech-chain" d="M210 358 L244 388 M210 374 L244 408" stroke="${ink}" stroke-width="2.4" stroke-dasharray="5 4" fill="none"/>`)}
  ${part(5, `<g class="mech-wheel"><ellipse cx="270" cy="392" rx="52" ry="50" fill="none" stroke="${acc}" stroke-width="1.6" opacity=".5"/><ellipse class="mech-hl" cx="262" cy="398" rx="52" ry="50" fill="none" stroke="${ink}" stroke-width="2.6"/><path d="M262 398 L262 350 M262 398 L304 422 M262 398 L220 422 M262 398 L262 446 M262 398 L304 374 M262 398 L220 374" stroke="${ink}" stroke-width="1.7"/></g><circle cx="262" cy="398" r="13" fill="rgba(224,242,254,.24)" stroke="${ink}" stroke-width="2"/><circle cx="262" cy="398" r="4" fill="${ink}"/>`)}
  ${callouts}
  ${labelSvg}`;
  const nodes = [
    { x: 104, y: 288, w: 110, h: 54 }, { x: 185, y: 286, w: 86, h: 110 }, { x: 185, y: 216, w: 76, h: 64 },
    { x: 184, y: 366, w: 70, h: 70 }, { x: 228, y: 378, w: 96, h: 64 }, { x: 262, y: 398, w: 124, h: 124 },
  ];
  const out = `<rect x="0" y="0" width="${SK_W}" height="640" fill="#0B3D91" stroke="none"/>`
    + `<defs><pattern id="bp-grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#7FB2E5" stroke-width="0.7" opacity="0.35"/></pattern><pattern id="bp-grid-lg" width="90" height="90" patternUnits="userSpaceOnUse"><path d="M90 0H0V90" fill="none" stroke="#BFE3FF" stroke-width="1" opacity="0.28"/></pattern></defs>`
    + `<rect x="0" y="0" width="${SK_W}" height="640" fill="url(#bp-grid)"/><rect x="0" y="0" width="${SK_W}" height="640" fill="url(#bp-grid-lg)"/><rect x="8" y="8" width="344" height="624" fill="none" stroke="#BFE3FF" stroke-width="1.4" opacity="0.65"/>`
    + `<g class="mech-bp-title">${skTitleText(180, 60, titleUp, tSize, 500)}</g>`
    + `<g class="mech-bp" transform="translate(0 8) scale(${SK_SX} ${SK_SY})">${body}</g>`
    + `<g class="m-focusring mech-bp-focus" transform="translate(180 120)"><g class="m-ringpulse"><ellipse class="m-ring2" rx="124" ry="42"/><ellipse class="m-ring" rx="124" ry="42"/><path class="m-pointer" d="M16 14 L30 4 L27 18 L38 18 L22 30Z" fill="${focus}" stroke="${focus}" stroke-width="2" stroke-linejoin="round"/></g></g>`;
  return { svg: out, layout: { nodes, links: [], h: 568 }, format: "mechblueprint3d", issues, boardH: 640 };
}
function skSvg(v, opts) {
  if (v && (v.rep === "mech" || mechTopicOfApp(v))) return mechSvg(v, opts);
  const all = !!(opts && opts.all);
  const steps0 = boardSteps(v);
  const built = skBuildLayout(v, steps0);
  const { layout } = built;
  const steps = built.steps;
  const title = String(v.title || "Visual lecture").slice(0, 34);
  /* v166: big hand-lettered title at the top, plain — no marks,
     no underline, nothing near the words. */
  const titleUp = title.toUpperCase();
  /* v170: title letters drawn as marker strokes (SK_GLYPH) —
     size from the real drawn width so it never runs off. */
  const tSize = skTitleFitSize(titleUp);
  const boardH = Math.round(8 + (layout.h || 460) * SK_SY);
  let out = `<rect x="0" y="0" width="${SK_W}" height="${boardH}" fill="#FFFFFF" stroke="none"/>`
    + skTitleText(180, 60, titleUp, tSize, 500)
    + `<g transform="translate(0 8) scale(${SK_SX} ${SK_SY})">`;
  /* v167: layout under-drawings (axes, venn circles) get the
     same hand-drawn jitter as every other mark. */
  const handUnder = String(layout.under || "").replace(/d="([^"]+)"/g, (m, d) => `d="${skHandD(d, d.length * 3 + 11, 1.3)}"`);
  const identities = skLectureIdentities(steps);
  steps.forEach((step, i) => {
    step._skIdentity = identities[i];
    const links = layout.links.filter(lk => (lk.b != null ? lk.b : lk.a + 1) === i);
    let group = `<g class="sk-step${all ? " shown" : ""}" data-step="${i}">`
      + (i === 0 ? handUnder : "")
      + (layout.center && i === 0 ? `<path class="sk-draw sk-box" pathLength="100" d="${skHandD(skWobEllipse(layout.center.x, layout.center.y, 30, 29, 44), 97, 1.3)}" fill="#FFFFFF" stroke="#000000" stroke-width="1.7" stroke-linecap="round"/>` + skDoodle(step.vis || "spark", layout.center.x, layout.center.y, 28) : "")
      + links.map(lk => skLinkSvg(lk, layout)).join("")
      + skNodeSvg(layout.nodes[i], step, i, steps.length)
      + `</g>`;
    /* v161 live drawing: strokes inside the current step draw one
       by one (link first, then the box) while its line is spoken;
       later steps stay hidden until reached. */
    let di = 0;
    group = group.replace(/class="sk-draw/g, () => `style="animation-delay:${di++ * 240}ms" class="sk-draw`);
    out += group;
  });
  out += `</g><g class="m-focusring" transform="translate(180 120)"><g class="m-ringpulse"><ellipse class="m-ring2" rx="124" ry="42"/><ellipse class="m-ring" rx="124" ry="42"/><path class="m-pointer" d="M16 14 L30 4 L27 18 L38 18 L22 30Z" fill="#000000" stroke="#000000" stroke-width="2" stroke-linejoin="round"/></g></g>`;
  return { svg: out, layout, format: built.format, issues: built.issues, boardH };
}

function skDepthMode(v, steps0) {
  /* v171 (Ajju 2026-12-05): small topic -> wider gaps, simple,
     fewer steps/visuals. Deep ask (understandable even to an
     LKG student) -> more steps/parts/visuals/effects, tighter
     spacing. Elements never touch in any mode (gap gate). */
  const text = `${(v && v.title) || ""} ${(steps0 || []).map(s => `${s.head || ""} ${s.line || ""}`).join(" ")}`;
  if ((v && (v.deep || v.depth === "deep")) || /deep|lkg|child|pillalu|simple ga|easy ga|artham ayyela/i.test(text)) return "deep";
  const words = (steps0 || []).reduce((a, s) => a + String(s.line || "").split(/\s+/).filter(Boolean).length, 0);
  return words <= 50 ? "small" : "normal";
}
function boardSteps(v) {
  if (v && (v.rep === "mech" || mechTopicOfApp(v))) return mechSteps(v);
  const cards = (v && v.cards || []).filter(c => c && (c.line || c.head));
  const details = (v && v.details || []).filter(c => c && (c.line || c.head));
  const all = cards.concat(details.map(d => ({ ...d, detail: true })));
  return skExpandSteps(all, skDepthMode(v, all));
}
/* v164 (Ajju 2026-12-05): every explanation uses AT LEAST 30
   small visual steps. Lines split at commas/conjunctions first,
   then the longest step keeps splitting in half until 30 tiny
   steps exist (cap 36 so the dense board stays clear). Each
   sub-step's visual is picked from its own words; the label
   gate still forces label words to come from the spoken line. */
function skExpandSteps(steps, mode) {
  /* Ajju 2026-12-07: a lecture is one small step at a time, >=30 tiny
     steps — a normal lecture must expand to at least 30 steps so the
     room animates live step by step while speaking, never stills. */
  const MIN = mode === "deep" ? 36 : mode === "small" ? 10 : 30, MAX = mode === "deep" ? 40 : mode === "small" ? 16 : 32;
  const wordsOf = s => String(s.line || "").trim().split(/\s+/).filter(Boolean);
  let out = steps.filter(s => wordsOf(s).length).map(s => ({ ...s }));
  const splitAt = (s, minSide) => {
    const words = wordsOf(s);
    if (words.length < minSide * 2) return null;
    let cut = Math.floor(words.length / 2);
    let best = -1;
    for (let i = minSide; i <= words.length - minSide; i++) {
      if (/,$/.test(words[i - 1]) || /^(and|mariyu|inka|then|tarvatha)$/i.test(words[i])) { best = i; if (i >= cut) break; }
    }
    if (best > 0) cut = best;
    /* v171: never split off a meaningless fragment — each side
       must keep at least one content word, so no step is ever
       just "the" or "is" with a drawing that cannot express it.
       Try cuts nearest the middle until both sides mean. */
    const STOPW = new Set(["the", "a", "an", "is", "are", "of", "to", "in", "on", "and", "or", "it", "its"]);
    // v192: a split side must still SAY something — at least three
    // words with a verb or two content words. Single-word fragments
    // ("TELL", "SHIP") are never steps.
    const hasContent = t => { const ws = t.split(/\s+/).filter(Boolean); if (ws.length < 3) return false; const content = ws.filter(w => !STOPW.has(w.toLowerCase().replace(/[^a-z]/gi, ""))).length; return content >= 2; };
    const cuts = [];
    for (let i = minSide; i <= words.length - minSide; i++) cuts.push(i);
    cuts.sort((x, y) => Math.abs(x - cut) - Math.abs(y - cut));
    let a = "", b = "";
    for (const c of cuts) {
      a = words.slice(0, c).join(" ").replace(/,$/, "");
      b = words.slice(c).join(" ").replace(/^(and|mariyu|inka|then|tarvatha)\s+/i, "");
      if (a && b && hasContent(a) && hasContent(b)) { cut = c; break; }
      a = ""; b = "";
    }
    if (!a || !b) return null;
    return [{ ...s, line: a }, { ...s, line: b, head: "", vis: boardVisKind(b) || s.vis, sub: true }];
  };
  for (const minSide of [3]) {
    while (out.length < MIN && out.length < MAX) {
      let bi = -1, bw = 0;
      out.forEach((s, i) => { const w = wordsOf(s).length; if (w >= minSide * 2 && w > bw) { bw = w; bi = i; } });
      if (bi < 0) break;
      const pair = splitAt(out[bi], minSide);
      if (!pair) break;
      out.splice(bi, 1, pair[0], pair[1]);
    }
    if (out.length >= MIN) break;
  }
  return out.slice(0, MAX);
}
/* v172 (Ajju 2026-12-05): lecturer narration plan from the Divi
   sample — short spoken phrases (~1 s bursts), a breath pause
   between phrases, a longer pause after the head and between
   steps, emphasis on the key word/number phrase, and NO pause
   inside a number or a name. The phone fallback speaks the plan
   phrase by phrase; the Divi route receives the same plan as
   punctuation (head as its own sentence, phrases comma-joined). */
function boardNarrationPhrases(line, head) {
  let s = String(line || "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  if (!s) return [];
  s = s.replace(/(\d),(\d)/g, "$1\u0001$2"); // never pause inside a number
  let parts = s.split(/\s*[,;:]\s*|\s+-\s+/).map(x => x.trim()).filter(Boolean);
  const splitLong = arr => {
    const out = [];
    for (const p of arr) {
      const words = p.split(/\s+/);
      if (words.length <= 7) { out.push(p); continue; }
      let cut = -1;
      for (let k = 2; k < words.length - 1; k++) {
        if (/^(mariyu|inka|tarvatha|and|then|because|kaani|but|so)$/i.test(words[k])) { cut = k; break; }
      }
      if (cut < 0) { out.push(p); continue; }
      out.push(words.slice(0, cut).join(" "));
      out.push(...splitLong([words.slice(cut).join(" ").replace(/^(mariyu|and)\s+/i, "")]));
    }
    return out;
  };
  parts = splitLong(parts).map(p => p.replace(/\u0001/g, ","));
  const headWords = String(head || "").toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
  return parts.map(p => ({ text: p, emphasis: /\d/.test(p) || headWords.some(w => p.toLowerCase().includes(w)) }));
}
function boardNarrationPlan(step, i = 0, total = 0) {
  const head = String(step.head || "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  const line = String(step.line || "").trim();
  const te = /undhi|chesthundhi|avthundhi|chudu|telusukovali|gurthu|artham|kotha|daily|main points/i.test(line + " " + head) || (typeof S !== "undefined" && String(S.lang || "").startsWith("te"));
  const plan = [];
  const add = (text, pauseAfterMs, emphasis) => { if (text) plan.push({ text, pauseAfterMs, emphasis: !!emphasis }); };
  if (step.detail) add(te ? "Inka okka point" : "One more point", LECTURE_VOICE_SETTINGS.phrasePauseMs, false);
  else if (i === 0) add(te ? "Chudu" : "Look here", LECTURE_VOICE_SETTINGS.phrasePauseMs, false);
  else if (total && i === total - 1) add(te ? "Anthe" : "So remember this", LECTURE_VOICE_SETTINGS.phrasePauseMs, false);
  else add(te ? "Ippudu ikkada chudu" : "Now watch this part", LECTURE_VOICE_SETTINGS.phrasePauseMs, false);
  if (head) add(head, LECTURE_VOICE_SETTINGS.sentencePauseMs, true);
  const phrases = boardNarrationPhrases(line, head);
  phrases.forEach((p, k) => add(p.text, k === phrases.length - 1 ? LECTURE_VOICE_SETTINGS.stepPauseMs : LECTURE_VOICE_SETTINGS.phrasePauseMs, p.emphasis));
  if (total && i === total - 1 && te) add("Gurthu pettuko", LECTURE_VOICE_SETTINGS.stepPauseMs, true);
  return plan;
}
function boardNarrationText(step, i = 0, total = 0) {
  const plan = boardNarrationPlan(step, i, total);
  if (!plan.length) return "";
  const head = String(step.head || "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  const out = [];
  plan.forEach((p, k) => {
    const isHead = head && p.text === head;
    const last = k === plan.length - 1;
    out.push(p.text + (isHead || last || p.pauseAfterMs >= LECTURE_VOICE_SETTINGS.sentencePauseMs ? "." : ","));
  });
  return out.join(" ").replace(/,\s*([A-Z])/g, ", $1");
}
function boardFocusPos(board, i) {
  const lay = board && board._skLayout;
  const n = lay && lay.nodes[Math.max(0, Math.min(lay.nodes.length - 1, i | 0))];
  return n ? [Math.round(n.x * SK_SX), Math.round(8 + n.y * SK_SY), Math.round((n.w / 2 + 10) * SK_SX), Math.round((n.h / 2 + 10) * SK_SY)] : [180, 120, 124, 42];
}
function setBoardFocus(board, v, i) {
  const steps = boardSteps(v);
  if (!steps.length) return;
  const idx = Math.max(0, Math.min(steps.length - 1, i | 0));
  const st = boardState(board); st.index = idx;
  board.dataset.focusIndex = String(idx);
  board.dataset.focusHead = steps[idx].head || "";
  board.classList.add("has-focus");
  board.querySelectorAll("[data-step]").forEach(el => {
    const s = +el.dataset.step || 0;
    el.classList.toggle("focus", s === idx);
    el.classList.toggle("shown", s <= idx);
  });
  const head = String(steps[idx].head || "").toLowerCase();
  board.querySelectorAll("[data-chip]").forEach(el => el.classList.toggle("focus", String(el.dataset.chip || "").toLowerCase() === head));
  board.querySelectorAll(".m-step").forEach(el => el.classList.toggle("on", (+el.dataset.i || 0) === idx));
  const ring = board.querySelector(".m-focusring");
  if (ring) {
    const p = boardFocusPos(board, idx);
    const from = st.focusPos || p;
    st.focusPos = p;
    ring.querySelectorAll("ellipse").forEach(e => { e.setAttribute("rx", p[2]); e.setAttribute("ry", p[3]); });
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || (from[0] === p[0] && from[1] === p[1])) ring.setAttribute("transform", `translate(${p[0]} ${p[1]})`);
    else {
      const t0 = performance.now();
      const move = now => {
        if (st.focusPos !== p) return;
        const k = Math.min(1, (now - t0) / 480);
        const e = 1 - Math.pow(1 - k, 3);
        const x = from[0] + (p[0] - from[0]) * e + Math.sin(k * Math.PI) * 4;
        const y = from[1] + (p[1] - from[1]) * e - Math.sin(k * Math.PI) * 3;
        ring.setAttribute("transform", `translate(${x} ${y})`);
        if (k < 1) requestAnimationFrame(move);
      };
      requestAnimationFrame(move);
    }
  }
  /* v166: pan the board view to the current step's area so only
     a few large drawings show at a time.
     v168: the window height follows the ratio (user-asked ratio,
     else phone rotation) and the current step sits centered in
     it, big enough to read without zooming. */
  const svg = board.querySelector(".b-svg");
  const boardH = board._skBoardH || SK_H;
  const vh = skViewH(board);
  if (svg && boardH > vh) {
    const p = boardFocusPos(board, idx);
    /* v188: anchor the current step in the lower third so the
       steps already drawn stay in view above it — the screen
       fills as the lecture grows instead of showing one step
       alone in white. */
    const target = Math.max(0, Math.min(boardH - vh, p[1] - vh * .62));
    const fromY = st.panY || 0;
    st.panY = target;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || fromY === target) svg.setAttribute("viewBox", `0 ${target} ${SK_W} ${vh}`);
    else {
      const t0 = performance.now();
      const pan = nowMs => {
        if (st.panY !== target) return;
        const k = Math.min(1, (nowMs - t0) / 520);
        const e = 1 - Math.pow(1 - k, 3);
        svg.setAttribute("viewBox", `0 ${Math.round(fromY + (target - fromY) * e)} ${SK_W} ${vh}`);
        if (k < 1) requestAnimationFrame(pan);
      };
      requestAnimationFrame(pan);
    }
  } else if (svg) {
    svg.setAttribute("viewBox", `0 0 ${SK_W} ${vh}`);
  }
  const now = board.querySelector(".b-now");
  if (now) now.textContent = `${idx + 1}/${steps.length} · ${steps[idx].head ? steps[idx].head + " — " : ""}${steps[idx].line || ""}`;
}
let activeBoard = null;
/* v168: when the phone rotates, the board window auto-adjusts
   (16:9 landscape / 9:16 portrait) unless the user asked for a
   fixed ratio — skViewH already honors board._skRatio first. */
if (typeof window !== "undefined" && window.addEventListener) {
  let skRotT = null;
  window.addEventListener("resize", () => {
    if (!activeBoard || !activeBoard._v) return;
    clearTimeout(skRotT);
    skRotT = setTimeout(() => { if (activeBoard && activeBoard._v) setBoardFocus(activeBoard, activeBoard._v, boardState(activeBoard).index || 0); }, 160);
  });
}
function boardState(board) {
  if (!board._bv) board._bv = { playing: false, paused: false, token: 0, index: 0, manual: false, finished: false, tour: null, timer: null, audio: null, ctx: null, src: null, mode: "", houseCache: {}, focusPos: null };
  return board._bv;
}
function boardSetVoiceUI(board) {
  const st = boardState(board);
  const b = board.querySelector(".b-voicebtn");
  if (b) b.textContent = st.playing ? (st.paused ? "Resume" : "Pause") : (st.finished ? "Replay voice" : "Play voice");
  const s = board.querySelector(".b-vstatus");
  const teV = String((typeof S !== "undefined" && S.lang) || "").startsWith("te");
  if (s) s.textContent = st.playing ? (st.paused ? (teV ? "Voice pause ayindhi" : "Voice paused") : (teV ? "Voice play avthundhi" : "Voice playing")) : (st.finished ? (teV ? "Voice ayipoyindhi" : "Voice finished") : (teV ? "Voice ready ga undhi" : "Voice ready"));
}
function boardStopTour(board) { const st = boardState(board); if (st.tour) { clearInterval(st.tour); st.tour = null; } }
function boardStopVoice(board, reset) {
  const st = boardState(board);
  st.token++; st.playing = false; st.paused = false;
  if (st.timer) { clearInterval(st.timer); st.timer = null; }
  if (st.audio) { try { st.audio.pause(); if (reset) st.audio.currentTime = 0; } catch {} st.audio = null; }
  if (st.src) { try { st.src.stop(); } catch {} st.src = null; }
  if (st.ctx) { try { st.ctx.resume(); } catch {} }
  if (st.mode === "system" && "speechSynthesis" in window) { try { speechSynthesis.cancel(); } catch {} }
  st.mode = "";
  if (reset) { st.finished = false; st.manual = false; st.index = 0; }
  boardSetVoiceUI(board);
}
function boardPauseVoice(board) {
  const st = boardState(board); if (!st.playing || st.paused) return;
  st.paused = true;
  if (st.audio) { try { st.audio.pause(); } catch {} }
  if (st.ctx) { try { st.ctx.suspend(); } catch {} }
  if (st.mode === "system" && "speechSynthesis" in window) { try { speechSynthesis.pause(); } catch {} }
  boardSetVoiceUI(board);
}
function boardResumeVoice(board) {
  const st = boardState(board); if (!st.playing || !st.paused) return;
  st.paused = false;
  if (st.audio) { try { st.audio.play().catch(() => {}); } catch {} }
  if (st.ctx) { try { st.ctx.resume(); } catch {} }
  if (st.mode === "system" && "speechSynthesis" in window) { try { speechSynthesis.resume(); } catch {} }
  boardSetVoiceUI(board);
}
async function boardWaitPaused(board, token) {
  const st = boardState(board);
  while (st.token === token && st.playing && st.paused) await new Promise(r => setTimeout(r, 160));
  return st.token === token && st.playing;
}
async function boardSpeakSystem(board, text, token, pick) {
  const st = boardState(board); st.mode = "system";
  if (!("speechSynthesis" in window)) { announceVoiceFail("voiceNoVoice"); return false; }
  const list = await waitVoices();
  if (!list.length) { announceVoiceFail("voiceNoVoice"); return false; }
  if (!(await boardWaitPaused(board, token))) return false;
  return await new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text);
    const isTe = /[\u0C00-\u0C7F]/.test(text), isHi = /[\u0900-\u097F]/.test(text);
    const want = isTe ? ["te-IN"] : isHi ? ["hi-IN"] : (S.lang === "hi" || S.lang === "hi-Latn") ? ["hi-IN", "en-IN"] : ["en-IN", "hi-IN", "en-GB", "en-US"];
    const v = pickSystemVoice(list, pick, want); // v172: gender-correct, never first-voice
    if (!v) { announceVoiceFail("voiceNoVoice"); resolve(false); return; }
    u.voice = v; u.lang = v.lang;
    u.rate = pick.rate || 1; u.pitch = pick.pitch || 1;
    let done = false; const fin = ok => { if (!done) { done = true; resolve(!!ok && st.token === token); } };
    u.onend = () => fin(true); u.onerror = () => fin(false);
    try { speechSynthesis.speak(u); } catch { fin(false); }
  });
}
async function boardSpeakKokoro(board, text, token, pick) {
  const st = boardState(board); st.mode = "kokoro";
  const audio = await Promise.race([kokoroSpeak(text, pick), new Promise((_, rej) => setTimeout(() => rej(new Error("kokoro timeout")), 25000))]);
  if (st.token !== token || !st.playing) return false;
  if (!(await boardWaitPaused(board, token))) return false;
  if (!audio || !audio.toBlob) throw new Error("kokoro no blob");
  const blob = audio.toBlob();
  const pitch = pick.kokoroPitch || 1;
  const ctx = (typeof kokoroAudioCtx === "function") ? kokoroAudioCtx() : null;
  if (ctx) {
    try {
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      if (st.token !== token || !st.playing) return false;
      if (!(await boardWaitPaused(board, token))) return false;
      return await new Promise(resolve => {
        const src = ctx.createBufferSource();
        src.buffer = buf; src.playbackRate.value = pitch;
        st.ctx = ctx; st.src = src;
        src.onended = () => { st.src = null; resolve(st.token === token); };
        src.connect(ctx.destination);
        try { src.start(); } catch { resolve(false); }
      });
    } catch {}
  }
  const url = URL.createObjectURL(blob);
  return await new Promise(resolve => {
    const a = new Audio(url); st.audio = a;
    a.onended = () => { URL.revokeObjectURL(url); st.audio = null; resolve(st.token === token); };
    a.onerror = () => { URL.revokeObjectURL(url); st.audio = null; resolve(false); };
    a.play().catch(() => { URL.revokeObjectURL(url); st.audio = null; resolve(false); });
  });
}
async function boardSpeakStep(board, step, token, pick, index = 0, total = 0) {
  const st = boardState(board);
  const plan = boardNarrationPlan(step, index, total);
  if (!plan.length) return true;
  const base = lecturerPick(pick);
  for (let k = 0; k < plan.length; k++) {
    if (st.token !== token || !st.playing) return false;
    if (!(await boardWaitPaused(board, token))) return false;
    const p = plan[k];
    const pick2 = p.emphasis
      ? { ...base, rate: Math.max(.82, base.rate * (LECTURE_VOICE_SETTINGS.emphasisRate / LECTURE_VOICE_SETTINGS.rate)), pitch: Math.min(1.15, base.pitch * LECTURE_VOICE_SETTINGS.emphasisPitch), kokoroPitch: Math.min(1.1, base.kokoroPitch * 1.01) }
      : base;
    let ok = false;
    if (pick.engine === "kokoro" && typeof kokoroSpeak === "function") {
      try { ok = await boardSpeakKokoro(board, p.text, token, pick2); }
      catch { announceVoiceFail("voiceLoadFail"); ok = await boardSpeakSystem(board, p.text, token, pick2); }
    } else {
      ok = await boardSpeakSystem(board, p.text, token, pick2);
    }
    if (!ok) return false;
    if (k < plan.length - 1 && p.pauseAfterMs > 0) {
      await new Promise(r => setTimeout(r, p.pauseAfterMs));
      if (!(await boardWaitPaused(board, token))) return false;
    }
  }
  return true;
}
function boardHouseChunks(steps, start) {
  const chunks = []; let cur = [], len = 0;
  for (let i = start; i < steps.length; i++) {
    const tx = boardNarrationText(steps[i], i, steps.length);
    if (cur.length && len + tx.length + 2 > 560) { chunks.push(cur); cur = []; len = 0; }
    cur.push({ i, tx }); len += tx.length + 2;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}
async function boardHouseAudio(board, chunk, token) {
  const st = boardState(board);
  const key = chunk[0].i + ":" + chunk.map(c => c.tx).join(" ").length;
  if (st.houseCache[key]) return st.houseCache[key];
  const status = board.querySelector(".b-vstatus"); if (status) status.textContent = "Voice thayaru avthundhi…";
  const text = chunk.map(c => c.tx).join(" ");
  const r = await api("voice/speak", { method: "POST", json: { text, voice: "house", style: "lecture", settings: LECTURE_VOICE_SETTINGS } }).catch(() => null);
  if (!r || !r.ok || !r.job) throw new Error("house");
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    if (st.token !== token || !st.playing) return "";
    await new Promise(r2 => setTimeout(r2, 4000));
    const s = await api("voice/status?job=" + encodeURIComponent(r.job)).catch(() => null);
    if (s && s.state === "done") {
      const au = await api("voice/audio?job=" + encodeURIComponent(r.job)).catch(() => null);
      if (au && au.audio) { const url = "data:audio/mpeg;base64," + au.audio; st.houseCache[key] = url; return url; }
      break;
    }
    if (s && s.state === "failed") break;
  }
  throw new Error("house");
}
async function boardPlayHouseChunk(board, v, chunk, url, token) {
  const st = boardState(board);
  const weights = chunk.map(c => Math.max(8, c.tx.length + 8));
  const total = weights.reduce((a, b) => a + b, 0);
  const bounds = []; let acc = 0;
  weights.forEach(w => { acc += w / total; bounds.push(acc); });
  return await new Promise(resolve => {
    const a = new Audio(url); st.audio = a;
    let done = false;
    const fin = ok => { if (done) return; done = true; if (st.timer) { clearInterval(st.timer); st.timer = null; } if (st.audio === a) st.audio = null; resolve(!!ok && st.token === token); };
    const tick = () => {
      if (st.token !== token || !st.playing) { fin(false); return; }
      const d = a.duration && isFinite(a.duration) ? a.duration : 0;
      if (!d) return;
      const ratio = Math.min(.999, Math.max(0, a.currentTime / d));
      let k = bounds.findIndex(b => ratio < b); if (k < 0) k = chunk.length - 1;
      const gi = chunk[k].i;
      if (st.index !== gi) { st.index = gi; setBoardFocus(board, v, gi); }
    };
    a.onended = () => fin(true); a.onerror = () => fin(false);
    st.timer = setInterval(tick, 160);
    a.play().catch(() => fin(false));
  });
}
async function boardPlayHouse(board, v, token) {
  const st = boardState(board); st.mode = "house";
  const steps = boardSteps(v);
  const start = st.manual ? st.index : 0;
  const chunks = boardHouseChunks(steps, start);
  for (const chunk of chunks) {
    if (st.token !== token || !st.playing) return false;
    st.index = chunk[0].i; setBoardFocus(board, v, chunk[0].i);
    let url = "";
    try { url = await boardHouseAudio(board, chunk, token); }
    catch {
      /* v169 (Ajju 2026-12-05): lecture voice runs on the Divi
         tool voice; if that route fails, say so plainly in the
         user's language and continue the explanation with the
         phone voice in step sync — never a dead "not reachable"
         state with no voice at all. */
      speak.last = { engine: "house-down", label: "" };
      announceVoiceFail("voiceDiviFallback");
      const status = board.querySelector(".b-vstatus"); if (status) status.textContent = t("voiceDiviFallback");
      st.manual = true; st.index = chunk[0].i;
      const okF = await boardPlaySteps(board, v, token, { ...lecturerPick(voiceById(S.voiceId)), engine: "system" });
      if (!okF && st.token === token && st.playing) announceVoiceFail("voiceVisualOnly");
      return okF;
    }
    if (!url || st.token !== token || !st.playing) return false;
    if (!(await boardWaitPaused(board, token))) return false;
    const ok = await boardPlayHouseChunk(board, v, chunk, url, token);
    if (!ok) return false;
  }
  return true;
}
const SK_ANTICIPATION_MS = 200;
function boardPulseStep(board, i) {
  const el = board && board.querySelector(`[data-step="${i}"]`);
  if (!el) return;
  el.classList.add("beat");
  setTimeout(() => { try { el.classList.remove("beat"); } catch {} }, 520);
}
function boardStartStepBeats(board, token, i) {
  const st = boardState(board);
  const timer = setInterval(() => {
    if (st.token !== token || !st.playing) { clearInterval(timer); return; }
    boardPulseStep(board, i);
  }, 3600);
  return timer;
}
async function boardPlaySteps(board, v, token, pick) {
  const st = boardState(board);
  const steps = boardSteps(v);
  const start = st.manual ? st.index : 0;
  for (let i = start; i < steps.length; i++) {
    if (st.token !== token || !st.playing) return false;
    st.index = i; setBoardFocus(board, v, i); boardPulseStep(board, i);
    await new Promise(r => setTimeout(r, SK_ANTICIPATION_MS));
    if (st.token !== token || !st.playing) return false;
    const beatTimer = boardStartStepBeats(board, token, i);
    let ok = false;
    try { ok = await boardSpeakStep(board, steps[i], token, pick, i, steps.length); }
    finally { clearInterval(beatTimer); }
    if (st.token !== token || !st.playing) return false;
    if (!ok) return false;
    if (i < steps.length - 1) await new Promise(r => setTimeout(r, Math.max(0, LECTURE_VOICE_SETTINGS.stepPauseMs - SK_ANTICIPATION_MS)));
  }
  return true;
}
async function boardPlayVoice(board) {
  const v = board._v; if (!v) return;
  const st = boardState(board);
  if (st.playing) { st.paused ? boardResumeVoice(board) : boardPauseVoice(board); return; }
  if (activeBoard && activeBoard !== board) { boardStopTour(activeBoard); boardStopVoice(activeBoard, true); }
  activeBoard = board; boardStopTour(board);
  st.playing = true; st.paused = false; st.finished = false;
  const token = ++st.token;
  boardSetVoiceUI(board);
  const pick = voiceById(S.voiceId);
  let ok = false;
  try { ok = pick.engine === "house" ? await boardPlayHouse(board, v, token) : await boardPlaySteps(board, v, token, pick); } catch { ok = false; }
  if (st.token === token) {
    st.playing = false; st.paused = false; st.finished = !!ok; st.manual = false;
    boardSetVoiceUI(board);
    if (!ok && board.isConnected) boardStartTour(board);
  }
}
function boardStartTour(board) {
  const v = board._v; if (!v) return;
  const st = boardState(board); if (st.playing) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  boardStopTour(board);
  const steps = boardSteps(v); if (steps.length < 2) return;
  st.tour = setInterval(() => {
    if (st.playing) { boardStopTour(board); return; }
    const next = (st.index || 0) + 1;
    if (next >= steps.length) { boardStopTour(board); return; }
    st.manual = false; setBoardFocus(board, v, next);
  }, 2400);
}
function boardLiveStart(board) {
  if (!board || !board._v) return;
  if (activeBoard && activeBoard !== board) { boardStopTour(activeBoard); boardStopVoice(activeBoard, true); }
  activeBoard = board;
  const st = boardState(board); st.index = 0; st.manual = false; st.finished = false;
  setBoardFocus(board, board._v, 0);
  setTimeout(() => { if (board.isConnected) boardPlayVoice(board); }, 350);
}
function boardDoubt(board) {
  const v = board._v || {};
  const st = boardState(board);
  const steps = boardSteps(v);
  const step = steps[st.index || 0] || {};
  const head = step.head || "ee part";
  const title = v.title || "ee topic";
  boardStopTour(board); if (st.playing) boardStopVoice(board, false);
  const askInput = board.querySelector(".b-askinput");
  if (askInput) {
    askInput.value = `Doubt: ${title} lo ${head} gurinchi artham kaaledhu, explain cheyu`;
    askInput.focus();
    try { askInput.setSelectionRange(askInput.value.length, askInput.value.length); } catch {}
    return;
  }
  closeLectureRoom();
  const input = $("#input");
  if (input) {
    input.value = `Doubt: ${title} lo ${head} gurinchi artham kaaledhu, explain cheyu`;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
    try { input.setSelectionRange(input.value.length, input.value.length); } catch {}
  }
}
function boardVisKind(text) {
  const s = String(text || "").toLowerCase();
  const M = [["petrol", /petrol|fuel|diesel/], ["piston", /piston/], ["crank", /crank/], ["sparkplug", /spark ?plug|spark/], ["chain", /\bchain\b/], ["wheel", /wheel|tyre|tire/], ["engine", /engine|motor/], ["cycle", /cycle|repeat|again|tirigi|malli malli/], ["sun", /sun|surya|sunlight|velugu|light falls/], ["leaf", /leaf|aaku|green part|greenness/], ["sprout", /grow|grows|growing|peruguthundhi|molaka/], ["earth", /surface|earth surface/], ["earth", /soil|ground|mannu/], ["circle", /\bholes?\b/], ["sun", /morning|every day|daily/], ["water", /water|neeru|river|sea/], ["cloud", /cloud|megha/], ["rain", /rain|varsham/], ["food", /food|aaharam|apple|fruit/], ["air", /oxygen|air|gaali|wind/], ["cat", /\bcat\b|pilli/], ["dog", /\bdog\b|kukka/], ["fire", /fire|flame|burn/], ["earth", /earth|bhoomi|world/], ["moon", /moon|chandrudu/], ["star", /\bstar\b|nakshatram/], ["heart", /heart|love/], ["brain", /brain|medadu|mind/], ["book", /book|pustakam|read|study/], ["clock", /clock|time|samayam/], ["flower", /flower|puvvu/], ["stem", /stem|kandam/], ["root", /root|verlu/], ["seed", /seed|vithanam/], ["sprout", /sprout|molaka/], ["fish", /fish|chepa/], ["tree", /tree|chettu/], ["house", /house|home|illu|kitchen/], ["car", /\bcar\b|vehicle/], ["phone", /phone|mobile/], ["computer", /computer|app|software/], ["robot", /robot/], ["eye", /eye|chudu/], ["chart", /chart|graph/], ["target", /target|goal/], ["gear", /gear|machine/], ["battery", /battery|energy|power/], ["shield", /shield|safe|protect/], ["key", /\bkey\b/], ["lock", /lock/], ["map", /map|route|path/], ["bridge", /bridge/], ["ladder", /ladder/], ["pyramid", /pyramid/], ["mountain", /mountain|konda/], ["bird", /bird|pakshi/], ["snow", /snow|ice/], ["idea", /idea/], ["question", /question|doubt/], ["check", /check|correct/], ["number", /number|count/], ["scale", /scale|balance|taraju/], ["magnet", /magnet/], ["plant", /plant|mokka/], ["vapour", /vapour|vapor|steam/], ["iceberg", /iceberg/], ["thought", /thought|alochana/], ["emotion", /emotion|feeling/], ["behavior", /behavior|behaviour/], ["cue", /cue|signal/], ["reward", /reward|prize/], ["data", /data|input/], ["result", /result|output|answer/], ["weight", /weight|heavy/], ["blocks", /blocks/], ["speech", /speech|words/], ["pencil", /pencil/]];
  /* v188: the kind named earliest in the step (its head word)
     wins — "engine lo petrol" is an engine step, not petrol. */
  let best = "", bestAt = Infinity;
  for (const [k, r] of M) { const m = s.match(r); if (m && m.index < bestAt) { bestAt = m.index; best = k; } }
  return best;
}
function boardLiveModel(text, current) {
  const s = String(text || "").toLowerCase();
  const R = [["pencilsketch", /pencil|rough|sketch|hand.?drawn/], ["mindmap", /mind ?map|brainstorm|ideas map/], ["timelinepath", /timeline|history|kaalam/], ["cycle", /cycle/], ["pyramid", /pyramid|levels/], ["venn", /venn|overlap|common/], ["quadrant", /quadrant|four boxes|matrix/], ["funnel", /funnel|shortlist/], ["ladder", /ladder|level up/], ["journeypath", /journey|route|prayanam/], ["comicstrip", /comic|panels/], ["recipesteps", /recipe|cooking/], ["gardengrowth", /garden|growth/], ["buildingblocks", /building blocks|foundation/], ["gearsmachine", /gears|engine/], ["riverflow", /river|stream/], ["mountainclimb", /mountain climb|climb/], ["rocketlaunch", /rocket|launch/], ["detectiveboard", /detective|clues|evidence|mystery/], ["labexperiment", /lab|experiment|test tube/], ["citymap", /city|streets/], ["familytree", /family tree|ancestors/], ["scales", /pros cons|weigh|advantages/], ["trafficsignals", /traffic|signal/], ["treasuremap", /treasure/], ["houserooms", /house rooms|rooms/], ["bridgebuild", /bridge/], ["puzzlefit", /puzzle|pieces/], ["shieldguard", /shield|safety|protect/], ["weatherwatch", /weather|climate/], ["sportsplay", /sports|team play|match/], ["musicrhythm", /music|rhythm|beat/], ["filmscenes", /film|movie|cinema|scenes/], ["framework", /framework|what.*how.*why/], ["mathreps", /representations|math.*ways/], ["viswheel", /visual communication|elements/], ["brainparts", /brain parts|lobes|frontal|temporal/], ["brainlearn", /visual learning|learning benefits/], ["eduinfo", /education infographic|study skills/], ["criteria", /criteria|evaluation|rubric/], ["mapping", /mapping/], ["iconmap", /icon map|icons/], ["abstractinfo", /abstract information|information design/], ["datacharts", /data chart|charts|survey/], ["poster", /poster/], ["iceberg", /iceberg|subconscious|hidden mind/], ["loop", /habit|loop|repeat/], ["triangle", /triangle|three parts/], ["neural", /neural|neurons/], ["balance", /balance|equation|taraju/], ["graph", /graph|increase|decrease/], ["geometric", /geometric|geometry|angles|shapes/], ["tree", /probability|tree diagram|chances/], ["pipeline", /pipeline|input.*output/], ["flowchart", /flowchart|flow chart|decision/], ["architecture", /architecture|system design/], ["dataflow", /data flow|dataflow/], ["swimlane", /swimlane|who does what|roles/], ["statemachine", /state machine|states/], ["dependency", /dependency|depends/], ["sankey", /sankey|flow amounts/], ["network", /network|connected/], ["exploded", /exploded|parts separate/], ["crosssection", /cross.?section|inside|layers cut/], ["isometric", /isometric|3d|cube/], ["simulation", /simulation|simulate|demo/], ["storyboard", /storyboard|story scenes/], ["layered", /layered|layers/], ["interactive", /interactive|tap/], ["editorial", /infographic|statistics/], ["metaphor", /metaphor|laaga/], ["sketchnote", /sketchnote|summary board/], ["compare", /compare|difference|vs/], ["parts", /parts|bhagalu|diagram/], ["timeline", /timeline ga|history ga/], ["flow", /flow ga|process ga/]];
  for (const [m, r] of R) if (r.test(s)) return m;
  if (/(style marchu|change style|vere style|inkoka style|style change)/.test(s)) {
    const cycle = ["pencilsketch", "mindmap", "framework", "timelinepath", "iceberg", "comicstrip", "pipeline"];
    const i = cycle.indexOf(current || "");
    return cycle[(i + 1) % cycle.length];
  }
  return "";
}
async function boardLiveAsk(board, raw) {
  const ask = String(raw || "").trim();
  if (!ask || !board || !board._v) return;
  const v = board._v;
  const st = boardState(board);
  boardStopTour(board); if (st.playing) boardStopVoice(board, false);
  /* v177 (Ajju 2026-12-05): user asks to animate -> animate live
     in the room, any wording. "anni animate" plays every step. */
  if (/animate|animation|kadilin|kadulu|live ga|move cheyu|chalinchu/i.test(ask)) {
    const i = st.index || 0;
    const el = board.querySelector(`[data-step="${i}"]`);
    if (el) { el.classList.remove("focus", "shown", "beat"); void el.getBoundingClientRect(); }
    setBoardFocus(board, v, i);
    boardPulseStep(board, i);
    const sv = board.querySelector(".b-vstatus"); if (sv) sv.textContent = "Live ga animate chesthunna";
    if (/anni|all|motham|full/i.test(ask)) setTimeout(() => { if (board.isConnected) boardPlayVoice(board); }, 300);
    return;
  }
  const steps0 = boardSteps(v);
  const cur = steps0[st.index || 0] || {};
  const nv = JSON.parse(JSON.stringify(v));
  const model = boardLiveModel(ask, nv.model || nv.style || "");
  const kind = boardVisKind(ask);
  const moreDraw = /(inka|ekkuva|more|add|example|draw|geey|geyu|chupinchu)/i.test(ask);
  const simpler = /(simple|easy|artham kaaledhu|doubt|explain|malli cheppu|vivarinchu)/i.test(ask);
  let focus = st.index || 0, changed = false;
  if (model && model !== (nv.model || nv.style || "")) {
    nv.model = model;
    nv.style = ["compare", "parts", "timeline", "flow"].includes(model) ? model : (nv.style || "steps");
    changed = true;
  }
  if (kind || moreDraw) {
    const head = kind ? kind[0].toUpperCase() + kind.slice(1) : (cur.head || "Example");
    const line = kind ? `${head} ni chudu, topic ki connect avthundhi` : `${cur.head || "Ee point"} ki inka okka example chudu`;
    nv.details = [...(nv.details || []), { head, line, vis: kind || cur.vis || "spark", liveExtra: true }].slice(-6);
    nv.liveExtras = [...(nv.liveExtras || []), { head, vis: kind || cur.vis || "spark" }].slice(-4);
    focus = boardSteps(nv).length - 1; changed = true;
  }
  if (!changed && simpler) {
    const head = cur.head || "Ee part";
    const line = `${head} ante ${cur.line || "simple ga chudu"}`.split(" ").slice(0, 12).join(" ");
    nv.details = [...(nv.details || []), { head, line, vis: cur.vis || "spark", liveExtra: true }].slice(-6);
    nv.liveExtras = [...(nv.liveExtras || []), { head, vis: cur.vis || "spark" }].slice(-4);
    focus = boardSteps(nv).length - 1; changed = true;
  }
  if (!changed) {
    try {
      const d = await api("chat", { method: "POST", json: { text: `${v.title || ""} ${ask} explain cheyu visual ga`, lang: S.lang, conv: convId() } });
      if (d && d.visual) { const keep = nv.liveExtras; Object.assign(nv, d.visual); if (keep) nv.liveExtras = keep; focus = 0; changed = true; }
    } catch {}
  }
  if (!changed) {
    const s = board.querySelector(".b-vstatus"); if (s) s.textContent = "Artham kaaledhu, malli cheppu";
    return;
  }
  const nb = buildBoard(nv);
  nb.dataset.liveChanged = model || kind || "ask";
  board.replaceWith(nb);
  const nst = boardState(nb); nst.manual = true; nst.finished = false;
  setBoardFocus(nb, nv, focus);
  const s = nb.querySelector(".b-vstatus"); if (s) s.textContent = "Marchesa, live ga chudu";
  setTimeout(() => { if (nb.isConnected) boardPlayVoice(nb); }, 350);
}
function boardInitInteractions(board, v) {
  board._v = v;
  boardState(board);
  setBoardFocus(board, v, 0);
  board.querySelectorAll("[data-step]").forEach(el => el.addEventListener("click", () => {
    const st = boardState(board);
    boardStopTour(board); if (st.playing) boardStopVoice(board, false);
    st.manual = true; st.finished = false;
    setBoardFocus(board, v, +el.dataset.step || 0);
    boardSetVoiceUI(board);
  }));
  const voiceBtn = board.querySelector(".b-voicebtn");
  if (voiceBtn) voiceBtn.addEventListener("click", () => boardPlayVoice(board));
  const doubtBtn = board.querySelector(".b-doubtbtn");
  if (doubtBtn) doubtBtn.addEventListener("click", () => boardDoubt(board));
  const askInput = board.querySelector(".b-askinput");
  const askBtn = board.querySelector(".b-askbtn");
  const submitAsk = () => { if (askInput && askInput.value.trim()) { const q = askInput.value; askInput.value = ""; boardLiveAsk(board, q); } };
  if (askBtn) askBtn.addEventListener("click", submitAsk);
  if (askInput) askInput.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); submitAsk(); } });
  boardSetVoiceUI(board);
}
function closeLectureRoom() {
  const room = document.querySelector(".lecture-room");
  if (!room) return;
  const board = room.querySelector(".board");
  if (board) { boardStopTour(board); boardStopVoice(board, true); }
  const card = room._card;
  room.remove();
  document.body.classList.remove("lecture-open");
  if (card && card.focus) card.focus();
}
function openLectureRoom(v, cardEl) {
  closeLectureRoom();
  const room = document.createElement("div"); room.className = "lecture-room";
  room.setAttribute("role", "dialog"); room.setAttribute("aria-modal", "true");
  room.setAttribute("aria-label", (v.title || "Visual lecture") + " lecture room");
  const head = document.createElement("div"); head.className = "lecture-head";
  const back = document.createElement("button"); back.type = "button"; back.className = "lecture-back"; back.textContent = "Back";
  const title = document.createElement("div"); title.className = "lecture-room-title"; title.textContent = v.title || "Visual lecture";
  const exit = document.createElement("button"); exit.type = "button"; exit.className = "lecture-exit"; exit.textContent = "Exit";
  back.addEventListener("click", closeLectureRoom);
  exit.addEventListener("click", closeLectureRoom);
  head.appendChild(back); head.appendChild(title); head.appendChild(exit);
  const board = buildBoard(v);
  room.appendChild(head); room.appendChild(board);
  room._card = cardEl || null;
  room.addEventListener("keydown", e => { if (e.key === "Escape") closeLectureRoom(); });
  document.body.appendChild(room);
  document.body.classList.add("lecture-open");
  boardLiveStart(board);
  back.focus();
}
function boardChrome(board, title) {
  const head = document.createElement("div"); head.className = "b-head";
  const mascot = document.createElement("div"); mascot.className = "b-mascot"; mascot.setAttribute("aria-hidden", "true");
  mascot.innerHTML = '<svg viewBox="0 0 80 80"><circle cx="34" cy="22" r="13" fill="#FDBA74"/><path d="M24 20 C26 8 44 8 46 20 C40 14 30 14 24 20Z" fill="#7C2D12"/><circle cx="30" cy="22" r="2" fill="#1F2937"/><circle cx="39" cy="22" r="2" fill="#1F2937"/><path d="M29 29 C32 32 37 32 40 29" stroke="#7C2D12" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M34 36 L30 58 M34 42 L58 34 M30 58 L22 74 M30 58 L42 72" stroke="#2563EB" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M58 34 L68 30" stroke="#FDBA74" stroke-width="5" stroke-linecap="round"/><path d="M66 18 l2 5 5 1 -4 3 1 5 -4 -3 -4 3 1 -5 -4 -3 5 -1Z" fill="#FACC15"/></svg>';
  const ti = document.createElement("div"); ti.className = "b-title"; ti.textContent = title || "";
  head.appendChild(mascot); head.appendChild(ti);
  board.appendChild(head);
  const controls = document.createElement("div"); controls.className = "b-controls";
  const voice = document.createElement("button"); voice.type = "button"; voice.className = "b-voicebtn"; voice.textContent = "Play voice";
  const doubt = document.createElement("button"); doubt.type = "button"; doubt.className = "b-doubtbtn"; doubt.textContent = "Doubt";
  const status = document.createElement("span"); status.className = "b-vstatus"; status.textContent = "Voice ready";
  controls.appendChild(voice); controls.appendChild(doubt); controls.appendChild(status);
  board.appendChild(controls);
  const now = document.createElement("div"); now.className = "b-now"; now.setAttribute("aria-live", "polite");
  board.appendChild(now);
  /* v141: user-driven lecture — ask Julie mid-lecture (style
     change, more drawing, a specific drawing/example) and the
     board updates live instead of staying fixed. */
  const ask = document.createElement("div"); ask.className = "b-ask";
  const askInput = document.createElement("input"); askInput.type = "text"; askInput.className = "b-askinput";
  askInput.placeholder = "Julie ni adugu: style marchu, example draw cheyu…";
  askInput.setAttribute("aria-label", "Lecture lo Julie ni adugu");
  const askBtn = document.createElement("button"); askBtn.type = "button"; askBtn.className = "b-askbtn"; askBtn.textContent = "Cheyu";
  ask.appendChild(askInput); ask.appendChild(askBtn);
  board.appendChild(ask);
}
function boardDetails(board, v) {
  const details = (v.details || []).filter(d => d && d.line);
  if (!details.length) return;
  const offset = (v.cards || []).length;
  const box = document.createElement("div"); box.className = "b-details";
  const h = document.createElement("div"); h.className = "b-detail-title"; h.textContent = "Inka telusuko"; box.appendChild(h);
  const grid = document.createElement("div"); grid.className = "b-detail-grid";
  details.forEach((d, i) => {
    const r = document.createElement("div"); r.className = "b-detail"; r.style.setProperty("--i", i); r.dataset.step = offset + i;
    const num = document.createElement("span"); num.className = "b-num"; num.textContent = offset + i + 1; r.appendChild(num);
    r.insertAdjacentHTML("beforeend", visObject(d.vis || "spark", 42));
    const t = document.createElement("span"); t.textContent = (d.head ? d.head + " — " : "") + d.line; r.appendChild(t);
    grid.appendChild(r);
  });
  box.appendChild(grid); board.appendChild(box);
}
function buildBoard(v) {
  const board = document.createElement("div"); board.className = "board";
  board._v = v;
  boardChrome(board, v.title || "");
  const built = skSvg(v, {});
  board._skLayout = built.layout;
  board._skBoardH = built.boardH || SK_H;
  /* v168: a ratio the user asked for (16:9 long / 9:16 reel)
     always wins; without one the window follows phone rotation. */
  board._skRatio = (v && (v.ratio === "16:9" || v.ratio === "9:16")) ? v.ratio : "";
  board.dataset.skFormat = built.format;
  board.dataset.skIssues = built.issues.join(",");
  const sc = document.createElement("div"); sc.className = "b-scene";
  sc.innerHTML = `<svg class="b-svg" viewBox="0 0 360 ${skViewH(board)}" role="img" aria-label="${mEsc(v.title || "visual")}">${built.svg}</svg>`;
  board.appendChild(sc);
  boardInitInteractions(board, v);
  return board;
}
function lecturePreview(v) {
  const prev = document.createElement("div"); prev.className = "lecture-preview";
  if (v.model && !["compare", "parts", "timeline", "flow"].includes(v.model)) {
    const uid = "c" + (++boardSeq);
    prev.innerHTML = `<svg class="lecture-svg" viewBox="0 0 360 640" aria-hidden="true">${skSvg(v, { all: true }).svg}</svg>`;
    return prev;
  }
  const row = document.createElement("div"); row.className = "lecture-preview-row";
  (v.cards || []).slice(0, 4).forEach((c, i) => {
    if (i) row.insertAdjacentHTML("beforeend", boardArrow(i));
    const item = document.createElement("span"); item.className = "lecture-preview-item";
    item.innerHTML = visObject(c.vis || "spark", 54);
    const lab = document.createElement("span"); lab.textContent = c.head || ""; item.appendChild(lab);
    row.appendChild(item);
  });
  prev.appendChild(row);
  return prev;
}
function renderVisual(v) {
  const wrap = document.createElement("div"); wrap.className = "vis"; wrap.dataset.style = v.model || v.style || "steps";
  const steps = boardSteps(v);
  const card = document.createElement("button"); card.type = "button"; card.className = "lecture-card";
  card.setAttribute("aria-label", `${v.title || "Visual lecture"} lecture open cheyu, ${steps.length} steps`);
  card.appendChild(lecturePreview(v));
  const body = document.createElement("span"); body.className = "lecture-card-body";
  const title = document.createElement("span"); title.className = "lecture-card-title"; title.textContent = v.title || "Visual lecture";
  const sub = document.createElement("span"); sub.className = "lecture-card-sub"; sub.textContent = `Visual lecture · ${steps.length} steps · voice + drawing`;
  const open = document.createElement("span"); open.className = "lecture-open"; open.textContent = "Open lecture";
  body.appendChild(title); body.appendChild(sub); body.appendChild(open);
  card.appendChild(body);
  card.addEventListener("click", () => openLectureRoom(v, card));
  wrap.appendChild(card);
  return wrap;
}
function bubble(role, text, extra = {}) {
  // v50 (X2): a setup STATUS DUMP must never land in the chat feed — a bot
  // text naming 3+ providers with status marks is a step list, not a reply.
  // The full list lives on the Setup screen; chat gets the one-line note.
  if (role === "bot" && typeof text === "string" && text.length > 120) {
    const hits = Object.values(PNAMES).filter(n => text.includes(n)).length;
    if (hits >= 3 && /(⏸|Not set|Done ✓|Paused —|paused —)/.test(text)) text = t("setupFeedLine");
  }
  $("#msgs .empty")?.remove();
  const d = document.createElement("div"); d.className = "msg " + (role === "user" ? "me" : role === "sys" ? "sys" : "bot"); d.dataset.text = text || "";
  // v50 (Y4): the text lives in its own block and action chips go on their
  // OWN line below it — a result line and its button are never jammed
  // together ("Opened the YouTube app ✓Open youtube.com"). If the text
  // already ends with the single button's label, the duplicate is dropped.
  if (extra.buttons?.length === 1 && typeof text === "string") { const lb = String(extra.buttons[0].label || "").trim(); if (lb && text.trimEnd().endsWith(lb)) text = text.trimEnd().slice(0, text.trimEnd().length - lb.length).trimEnd(); }
  if (extra.vid) {
    // v53: a video sent in chat must LOOK sent — the actual video in the
    // bubble (preview + name + duration), like images already do. Live
    // sends carry an object URL; after a reload the bytes come back from
    // the on-device copy (vidGet, keyed by the staged job).
    const v = document.createElement("video"); v.controls = true; v.preload = "metadata"; v.playsInline = true; v.className = "msg-vid";
    if (extra.vid.url) v.src = extra.vid.url;
    if (extra.vid.job) { d.dataset.vidjob = extra.vid.job; if (!extra.vid.url) vidGet(extra.vid.job).then(b => { if (b && !v.src) v.src = URL.createObjectURL(b); }); }
    if (extra.vid.name) d.dataset.vidname = extra.vid.name;
    if (extra.vid.dur) d.dataset.viddur = extra.vid.dur;
    d.appendChild(v);
    const cap = document.createElement("div"); cap.className = "vid-cap"; cap.textContent = "🎬 " + (extra.vid.name || "video") + (extra.vid.dur ? " · " + extra.vid.dur : "");
    d.appendChild(cap);
    v.addEventListener("loadedmetadata", () => { if (!d.dataset.viddur && v.duration && isFinite(v.duration)) { const ds = fmtDur(v.duration); d.dataset.viddur = ds; cap.textContent = "🎬 " + (extra.vid.name || "video") + " · " + ds; saveChat(); } });
    if (text) { const p = document.createElement("div"); p.className = "vid-text"; p.textContent = text; d.appendChild(p); }
  }
  else if (extra.visual) { d.dataset.visual = JSON.stringify(extra.visual); d.appendChild(renderVisual(extra.visual)); }
  else if (extra.img) { const i = new Image(); i.src = extra.img; i.alt = "image"; d.appendChild(i); if (text) { const p = document.createElement("div"); p.textContent = text; d.appendChild(p); } }
  else { const sp = document.createElement("span"); sp.className = "msg-text"; sp.innerHTML = (extra.heard ? `<span class="heard" aria-hidden="true">🎙️</span>` : "") + linkify(text); d.appendChild(sp); }
  if (extra.buttons?.length) { const box = document.createElement("div"); box.className = "act"; renderButtons(box, extra.buttons); d.appendChild(box); }
  $("#msgs").appendChild(d); scrollDown(); return d;
}
function typing(on) {
  setLive("chat", on === true ? t("thinking") : "");
  $("#msgs .typing")?.remove();
  if (on === true) { const d = document.createElement("div"); d.className = "msg bot typing"; d.setAttribute("aria-label", t("thinking")); d.innerHTML = "<i></i><i></i><i></i>"; $("#msgs").appendChild(d); scrollDown(); }
}
/* v67 (Ajju): basic message gestures that were missing — swipe right on a
   message to reply to it (Julie gets the quoted context too), long-press
   for a Copy / Reply menu. */
let replyTo = null;
function replyBarEl() { let b = $("#replyBar"); if (!b) { b = document.createElement("div"); b.id = "replyBar"; b.hidden = true; b.innerHTML = "<span></span><button type='button' aria-label='Cancel reply'>✕</button>"; b.querySelector("button").onclick = () => { replyTo = null; b.hidden = true; }; document.querySelector(".composer-wrap")?.prepend(b); } return b; }
function setReply(msgEl) { const text = (msgEl.dataset.text || msgEl.textContent || "").trim(); if (!text) return; replyTo = { who: msgEl.classList.contains("me") ? "user" : "bot", text }; const b = replyBarEl(); b.querySelector("span").textContent = (replyTo.who === "user" ? "You: " : "Julie: ") + text.slice(0, 90); b.hidden = false; $("#input")?.focus(); }
function hideReplyBar() { const b = $("#replyBar"); if (b) b.hidden = true; }
let editingEl = null;
function msgMenu(msgEl, x, y) { document.querySelector(".ctxmenu")?.remove(); const m = document.createElement("div"); m.className = "ctxmenu"; const mk = (label, fn) => { const btn = document.createElement("button"); btn.textContent = label; btn.onclick = () => { m.remove(); fn(); }; m.appendChild(btn); return btn; }; mk("Reply", () => setReply(msgEl)); mk("Copy", async () => { const tx = (msgEl.dataset.text || msgEl.textContent || "").trim(); try { await navigator.clipboard.writeText(tx); toast("Copied ✓"); } catch { toast(tx.slice(0, 60)); } });
  // v50 (M2): Edit + Delete for OWN messages. Edit loads the text back into
  // the composer; sending re-posts it as the instruction and marks the
  // original "edited". Delete asks once, inside the menu itself.
  if (msgEl.classList.contains("me")) {
    mk("Edit", () => { editingEl = msgEl; const inp = $("#input"); inp.value = (msgEl.dataset.text || msgEl.textContent || "").trim(); autoGrow(); updateBtn(); inp.focus(); });
    mk("Delete", () => {
      document.querySelector(".ctxmenu")?.remove();
      const c = document.createElement("div"); c.className = "ctxmenu";
      const q = document.createElement("span"); q.className = "ctxmenu-q"; q.textContent = "Delete this message?"; c.appendChild(q);
      const mk2 = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.onclick = () => { c.remove(); fn(); }; c.appendChild(b); };
      mk2("Delete", () => { msgEl.remove(); saveChat(); });
      mk2("Cancel", () => {});
      document.body.appendChild(c); const r2 = c.getBoundingClientRect(); c.style.left = Math.max(8, Math.min(x, innerWidth - r2.width - 8)) + "px"; c.style.top = Math.max(8, y - r2.height - 10) + "px";
      setTimeout(() => addEventListener("pointerdown", function h(e) { if (!c.contains(e.target)) { c.remove(); removeEventListener("pointerdown", h); } }), 10);
    });
  }
  document.body.appendChild(m); const r = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + "px"; m.style.top = Math.max(8, y - r.height - 10) + "px"; setTimeout(() => addEventListener("pointerdown", function h(e) { if (!m.contains(e.target)) { m.remove(); removeEventListener("pointerdown", h); } }), 10); }
(() => { const box = $("#msgs"); if (!box) return; let st = null;
  box.addEventListener("pointerdown", e => { const el = e.target.closest(".msg"); if (!el || el.classList.contains("typing")) return; st = { el, x: e.clientX, y: e.clientY, dx: 0, dy: 0, lp: setTimeout(() => { if (st && Math.hypot(st.dx, st.dy) < 14) { const elx = st.el; msgMenu(elx, st.x, st.y); st = null; } }, 450) }; });
  // v50 (M2): right-click / desktop long-press alternative — the menu must
  // exist for mouse users too, not only touch long-press.
  box.addEventListener("contextmenu", e => { const el = e.target.closest(".msg"); if (!el || el.classList.contains("typing")) return; e.preventDefault(); msgMenu(el, e.clientX, e.clientY); });
  box.addEventListener("pointermove", e => { if (!st) return; st.dx = e.clientX - st.x; st.dy = e.clientY - st.y; if (Math.abs(st.dy) > 12) clearTimeout(st.lp); if (st.dx > 0 && Math.abs(st.dy) < 40) st.el.style.transform = `translateX(${Math.min(st.dx, 70)}px)`; });
  const end = () => { if (!st) return; clearTimeout(st.lp); const dx = st.dx || 0, dy = st.dy || 0; st.el.style.transform = ""; if (dx > 60 && Math.abs(dy) < 40) setReply(st.el); st = null; };
  box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
})();
function renderEmpty() {
  const m = $("#msgs"); m.innerHTML = "";
  const e = document.createElement("div"); e.className = "empty";
  e.innerHTML = `<h2>${esc(t("emptyTitle"))}</h2><div class="muted">${esc(t("emptySub"))}</div><div class="chips">${["s1", "s2", "s3"].map(k => `<button class="chip">${esc(t(k))}</button>`).join("")}</div>`;
  e.querySelectorAll(".chip").forEach(c => c.onclick = () => send(c.textContent));
  m.appendChild(e);
}
/* v87 chat tabs: chats persist PER ACCOUNT in localStorage as
   {activeId, tabs:[{id, msgs, ts}]} under dv_chatTabs_<acct>. Migration: the old
   single-chat key (dv_chat) becomes tab 1 untouched, nothing lost.
   NOTE (server memory): server-side history is keyed per USER, not per tab, so
   tabs are a VIEW-only layer — switching/creating a tab never changes what is
   sent to the API, and only the initial tab is ever seeded from server history. */
let chatTabsState = null;
const chatAcctKey = () => (S.number || S.acct?.email || S.acct?.name || "anon").toString().replace(/[^\w@.+-]/g, "_");
const tabsStoreKey = () => "chatTabs_" + chatAcctKey();
const snapshotMsgs = () => $$("#msgs .msg:not(.typing):not(.sys)").slice(-40).map(e => {
  const o = { r: e.classList.contains("me") ? "user" : "assistant", c: e.querySelector("img") ? "[image]" : (e.firstChild?.nodeType === 3 || !e.querySelector(".act") ? e.textContent : [...e.childNodes].filter(n => !(n.classList && n.classList.contains("act"))).map(n => n.textContent).join("")) };
  // v53: a sent-video bubble persists as a video record (job + name +
  // duration); drawTab/loadHistory re-render the <video> from the
  // on-device bytes. Text = the user's own words only (dataset.text).
  if (e.dataset.vidjob) { o.c = e.dataset.text || ""; o.v = { job: e.dataset.vidjob, name: e.dataset.vidname || "video", dur: e.dataset.viddur || "" }; }
  if (e.dataset.visual) { try { o.vis = JSON.parse(e.dataset.visual); } catch {} }
  // v204: a queued ("Sending…") bubble persists its queue id, and its
  // text comes from dataset.text — the on-screen "Sending…" tag must
  // never be baked into the saved message text.
  if (e.dataset.qid) { o.c = e.dataset.text || ""; o.q = e.dataset.qid; }
  return o;
});
function ensureTabs() { if (chatTabsState) return chatTabsState; const saved = store.get(tabsStoreKey(), null); if (saved && Array.isArray(saved.tabs) && saved.tabs.length) chatTabsState = saved; else { const legacy = store.get("chat", null); const first = { id: "t" + Date.now(), msgs: Array.isArray(legacy) ? legacy : [], ts: Date.now(), created: Date.now() }; chatTabsState = { activeId: first.id, tabs: [first] }; }
  // v195 (Ajju: new tab continued the old chat): each tab is its own
  // server conversation. The oldest tab keeps the legacy per-user
  // thread (conv null, seeded from server history as before); every
  // other tab carries conv = its id, so the Worker scopes the
  // active thread to that tab and a new tab starts fresh.
  if (!chatTabsState.tabs.some(x => "conv" in x)) { const oldest = [...chatTabsState.tabs].sort((a, b) => (a.ts || 0) - (b.ts || 0))[0]; chatTabsState.tabs.forEach(x => { x.conv = x === oldest ? null : x.id; }); }
  if (chatTabsState && Array.isArray(chatTabsState.tabs)) chatTabsState.tabs.forEach(t => { if (t && !t.created) t.created = t.ts || Date.now(); }); persistTabs(); return chatTabsState; }
const convId = () => { const tb = activeTab(); return tb && tb.conv ? tb.conv : null; };
const lastUserText = () => { const tb = activeTab(); const ms = (tb && tb.msgs) || []; for (let i = ms.length - 1; i >= 0; i--) if (ms[i].r === "user") return String(ms[i].c || ""); return ""; };
function persistTabs() { if (chatTabsState) store.set(tabsStoreKey(), chatTabsState); renderTabCount(); }
function activeTab() { const st = ensureTabs(); return st.tabs.find(x => x.id === st.activeId) || st.tabs[0]; }
function renderTabCount() { const st = chatTabsState || store.get(tabsStoreKey(), null); const el = $("#tabCount"); if (el) el.textContent = String(st && st.tabs ? st.tabs.length : 1); }
function saveChat() { const tab = activeTab(); if (!tab) return; tab.msgs = snapshotMsgs(); tab.ts = Date.now(); store.set("chat", tab.msgs); persistTabs(); }
function drawTab(tab) { $("#msgs").innerHTML = ""; if (!tab || !tab.msgs || !tab.msgs.length) return renderEmpty(); tab.msgs.forEach(x => { const el = bubble(x.r, x.c, x.vis ? { visual: x.vis } : x.v ? { vid: x.v } : {}); if (x.q) { el.dataset.qid = x.q; offqBubbleState(el, "sending"); } }); }
function createChatTab() { saveChat(); const st = ensureTabs(); const curTab = activeTab(); st.tabs = st.tabs.filter(x => x === curTab || (x.msgs && x.msgs.length)); if (curTab && !(curTab.msgs && curTab.msgs.length)) { st.activeId = curTab.id; persistTabs(); renderTabCount(); closeTabSwitcher(); if (cur !== "chat") go("chat"); setTimeout(() => $("#input")?.focus(), 60); return; } const tab = { id: "t" + Date.now(), msgs: [], ts: Date.now(), conv: "t" + Date.now(), created: Date.now() }; tab.conv = tab.id; st.tabs.unshift(tab); st.activeId = tab.id; persistTabs(); setupBoxEl = null; renderEmpty(); renderTabCount(); closeTabSwitcher(); if (cur !== "chat") go("chat"); setTimeout(() => $("#input")?.focus(), 60); } // v51 (F4): untouched empty tabs are discarded, never piled up; "new chat" on an empty tab reuses it
function switchChatTab(id) { const st = ensureTabs(); if (id === st.activeId) { closeTabSwitcher(); return; } saveChat(); st.activeId = id; persistTabs(); setupBoxEl = null; drawTab(activeTab()); closeTabSwitcher(); if (cur !== "chat") go("chat"); flushOfflineQueue(); }
function closeChatTab(id) { const st = ensureTabs(); const i = st.tabs.findIndex(x => x.id === id); if (i < 0) return; const was = st.activeId === id; st.tabs.splice(i, 1); if (!st.tabs.length) { const tab = { id: "t" + Date.now(), msgs: [], ts: Date.now() }; tab.conv = tab.id; st.tabs.push(tab); st.activeId = tab.id; } else if (was) st.activeId = st.tabs[Math.min(i, st.tabs.length - 1)].id; persistTabs(); if (was) { setupBoxEl = null; drawTab(activeTab()); } renderTabList(); }
const tabTitle = tab => { const f = (tab.msgs || []).find(m => m.r === "user" && m.c); return f ? String(f.c).slice(0, 60) : "New chat"; }; // v51 (F2): titles ONLY from the user's own first message — never assistant/system text (the busy wall became a tab title)
function renderTabList() { const el = $("#tabList"); if (!el) return; const st = ensureTabs(); el.innerHTML = ""; [...st.tabs].sort((a, b) => (b.ts || 0) - (a.ts || 0)).forEach(tab => { const row = document.createElement("div"); row.className = "tab-item" + (tab.id === st.activeId ? " on" : ""); const main = document.createElement("button"); main.className = "tt"; main.style.cssText = "background:none;border:0;text-align:left;padding:0"; const when = tab.ts ? new Date(tab.ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""; main.innerHTML = `<b>${esc(tabTitle(tab))}</b><span>${esc(when)}</span>`; main.onclick = () => switchChatTab(tab.id); const x = document.createElement("button"); x.className = "tab-close"; x.textContent = "✕"; x.setAttribute("aria-label", "Close chat"); x.onclick = e => { e.stopPropagation(); closeChatTab(tab.id); }; row.append(main, x); el.appendChild(row); }); }
function openTabSwitcher() { renderTabList(); const e = $("#tabSwitcher"); if (e) e.hidden = false; }
function closeTabSwitcher() { const e = $("#tabSwitcher"); if (e) e.hidden = true; }
$("#newChatBtn") && ($("#newChatBtn").onclick = () => createChatTab());
$("#tabCountBtn") && ($("#tabCountBtn").onclick = () => openTabSwitcher());
$("#tabSwitcherClose") && ($("#tabSwitcherClose").onclick = () => closeTabSwitcher());
$("#tabNewBtn") && ($("#tabNewBtn").onclick = () => createChatTab());
$("#tabSwitcher")?.addEventListener("click", e => { if (e.target.id === "tabSwitcher") closeTabSwitcher(); });
async function loadHistory() {
  const st = ensureTabs(); const tab = activeTab();
  const draw = list => { if (!list.length) return renderEmpty(); $("#msgs").innerHTML = ""; list.forEach(x => { const el = bubble(x.r, x.c, x.vis ? { visual: x.vis } : x.v ? { vid: x.v } : {}); if (x.q) { el.dataset.qid = x.q; offqBubbleState(el, "sending"); } }); };
  if (tab && tab.msgs && tab.msgs.length) { draw(tab.msgs); renderTabCount(); return; }
  /* Only the initial (migrated) tab is seeded from server history — the server
     history is per-user, so seeding every tab would duplicate it everywhere. */
  if (st.tabs.length === 1) {
    try {
      const d = await api("history");
      // v204: the history fetch can take ~7s to fail (apiFetch retries a
      // dead network) — by then the user may already have sent a message,
      // or the boot queue-restore may have rendered a "Sending…" bubble.
      // A late empty state must never wipe a live chat: if any message
      // bubble is already on screen, leave #msgs alone. (The server
      // history stays on the server and appears on a later reload.)
      if (document.querySelector("#msgs .msg")) return;
      if (d.ok) { const list = d.messages.filter(m => m.content).map(m => ({ r: m.role, c: m.content.replace(/^\[screenshot\] /, "🖼️ ").replace(/^\[app\] /, "") })); if (list.length) { draw(list); saveChat(); return; } }
    } catch {}
  }
  if (document.querySelector("#msgs .msg")) return; // v204: same guard for the late empty state
  renderEmpty();
}
let coords = store.get("coords", null);
function getCoords() { return new Promise(res => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition(p => { coords = { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() }; store.set("coords", coords); res(coords); }, () => res(null), { timeout: 8000, maximumAge: 3600000 }); }); }
/* v204: v183 added ...tabFields to assist() but never defined it — every
   chat send threw ReferenceError before ANY network call, and send()'s
   catch showed it as "Network problem. Try again." (Ajju's 2026-12-07
   20:51 screenshot: the server was UP, the app never even asked it).
   The Worker reads body.tabId/body.tabTs (v183 cross-tab job
   ownership: a video job belongs to the chat tab that started it). The
   tab id is the active chat tab's id, the tab timestamp its creation
   time — computed per call, since the active tab changes. */
function tabFieldsObj() {
  const tb = activeTab();
  return { tabId: tb ? tb.id : "", tabTs: tb ? (tb.created || tb.ts || 0) : 0 };
}
async function assist(text, edited) {
  const local = localCommand(text); if (local) return { ok: true, local: true, ...local };
  const c = coords && Date.now() - coords.at < 86400000 ? coords : null;
  let d = await api("assist", { method: "POST", json: { text, tz, voiceId: S.voiceId, conv: convId(), ...(edited ? { edited: true } : {}), ...(c ? { lat: c.lat, lon: c.lon } : {}), ...tabFieldsObj() } });
  if (d.need === "location") { const g = await getCoords(); if (g) d = await api("assist", { method: "POST", json: { text, tz, voiceId: S.voiceId, conv: convId(), ...(edited ? { edited: true } : {}), lat: g.lat, lon: g.lon, ...tabFieldsObj() } }); }
  return d;
}
/* R40: chat-first video — a video attached in chat rides with the message as
   [[EDITVIDEO: <staged job>]] (server strips it). The user only ever sees
   their own words. R47: template picking removed — Julie chooses the
   aesthetic itself. */
/* v53: the staged video's bytes are ALSO kept on-device (IndexedDB, keyed
   by the staged job) so the sent bubble can show the actual video — the
   server offers no fetch-back for staged uploads (result serves res: only)
   and deletes them after 24h. Last 5 staged videos are kept. */
const fmtDur = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
function vidDb() { return new Promise((res, rej) => { const r = indexedDB.open("julie-vids", 1); r.onupgradeneeded = () => r.result.createObjectStore("vids"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function vidPut(job, blob) { try { const db = await vidDb(); await new Promise((res, rej) => { const tx = db.transaction("vids", "readwrite"); tx.objectStore("vids").put(blob, job); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); const keep = store.get("vidJobs", []); if (!keep.includes(job)) keep.push(job); while (keep.length > 5) { const old = keep.shift(); if (old !== job) vidDel(old); } store.set("vidJobs", keep); } catch {} }
async function vidGet(job) { try { const db = await vidDb(); return await new Promise(res => { const rq = db.transaction("vids").objectStore("vids").get(job); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => res(null); }); } catch { return null; } }
async function vidDel(job) { try { const db = await vidDb(); db.transaction("vids", "readwrite").objectStore("vids").delete(job); } catch {} }
function probeDur(pv) { try { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => { if (v.duration && isFinite(v.duration)) { pv.dur = fmtDur(v.duration); showChip(); } }; v.src = pv.url; } catch {} }
let pendingVideo = null;
let pendingFile = null;
let pendingPlugin = null;
function showChip() {
  const c = $("#attachChip"); if (!c) return;
  const parts = [];
  if (pendingVideo) parts.push("\uD83D\uDCCE " + pendingVideo.name + (pendingVideo.dur ? " · " + pendingVideo.dur : "") + " · " + t("attachChatNote"));
  if (pendingFile) parts.push("\uD83D\uDCCE " + pendingFile.name);
  if (pendingPlugin) parts.push("\uD83E\uDDE9 " + pendingPlugin.label);
  if (!parts.length) { c.hidden = true; return; }
  $("#attachChipTxt").textContent = parts.join(" \u00b7 "); c.hidden = false;
}
$("#attachChipX").onclick = () => { if (pendingVideo && pendingVideo.url) URL.revokeObjectURL(pendingVideo.url); pendingVideo = null; pendingFile = null; pendingPlugin = null; showChip(); updateBtn(); };
let busy = false;
/* v50 (M3) + v51 (Q1): the composer NEVER eats a message. While a turn is
   in flight, a sent message appears instantly as a PLAIN user bubble and
   waits in sendQueue; when the turn ends, everything queued is sent as
   ONE batched turn (Muse-style combined analysis) — never dropped,
   never answered out of context, and no "busy" rejection ever reaches
   the user. Muse parity (Ajju, v51): NO queue label anywhere — no
   "Queued" tag, no dimming, no queue UI; the batching is invisible. */
const sendQueue = [];
const sendQueueEls = []; // v204: the instant bubbles queueMessage made, aligned with sendQueue — drainQueue reuses them instead of bubbling the batch a second time
let queueTimer = null;
let lastSentText = "", lastSentAt = 0;
function isDupSend(text) { const now = Date.now(); if (text && text === lastSentText && now - lastSentAt < 4000) return true; lastSentText = text; lastSentAt = now; return false; }
/* v183 (Ajju screenshot 2026-12-06): the sent text stayed in the
   composer. Clear it the moment a send starts — ending any IME
   composition first (Android keyboards can resurrect composing
   text after a plain value="") — and restore it only when the
   send truly fails and the composer is still empty. */
let composerComposing = false;
function clearComposer(sentText) {
  const inp = $("#input"); if (!inp) return;
  if (sentText && inp.value.trim() !== sentText.trim()) return;
  if (composerComposing) { try { inp.blur(); } catch {} composerComposing = false; }
  inp.value = "";
  try { inp.setSelectionRange(0, 0); } catch {}
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  autoGrow(); updateBtn();
  if (document.activeElement !== inp) { try { inp.focus({ preventScroll: true }); } catch {} }
}
function restoreComposer(sentText) {
  const inp = $("#input"); if (!inp || !sentText || inp.value.trim()) return;
  inp.value = sentText; autoGrow(); updateBtn();
}
function queueMessage(text) {
  if (isDupSend(text)) return; // v155: a double-tap never sends twice
  const rt = replyTo; replyTo = null; hideReplyBar();
  const bEl = bubble("user", text);
  if (rt) { const q = document.createElement("span"); q.className = "quote-in"; q.textContent = (rt.who === "user" ? "You: " : "Julie: ") + rt.text.slice(0, 140); bEl.prepend(q); }
  sendQueue.push(text);
  sendQueueEls.push(bEl);
  clearComposer(text); saveChat();
  if (!queueTimer) queueTimer = setInterval(() => { if (!busy && sendQueue.length) drainQueue(); if (!sendQueue.length && queueTimer) { clearInterval(queueTimer); queueTimer = null; } }, 1000);
}
async function drainQueue() {
  if (busy || !sendQueue.length) return;
  const batch = sendQueue.splice(0).filter((x, i, a) => x !== a[i - 1]).join("\n");
  const els = sendQueueEls.splice(0);
  await send(batch, { batched: true, els });
}
/* ---------- v204 offline queue (Ajju 2026-12-07: "Can't reach Julie's
   server" + "Network problem. Try again." on his phone while the server
   is UP — his ISP blocks *.workers.dev) ----------
   A chat send that fails with a NETWORK error (after the apiFetch
   retries above) is QUEUED, never lost and never answered with a dead
   error: the user's bubble stays on screen with a "Sending…" tag, the
   message is persisted in localStorage (dv_offlineQueue) so it survives
   a reload, and it auto-sends when the server is reachable again
   (any successful api call, a manual "Try again" probe, coming back
   online, returning to the tab, or app start). Only plain new text
   sends queue — an edit (the bubble already shows the new text) and
   sends with a staged video/file/plugin (the attachment state cannot
   be re-sent from the queue) keep the old restore-composer behaviour.
   Server-side failures (server/serverLimit) NEVER queue: the server
   answered, so the turn genuinely failed (e.g. quota-dead until the
   morning reset) and queueing it would send a stale message hours
   later. Flushes run only on fresh evidence of reachability — never
   on a timer — so a dead server is never hammered; after a failed
   flush attempt the queue cools down 20s. */
const OFFQ_KEY = "offlineQueue";
let offqFlushing = false, offqCoolUntil = 0;
function offqLoad() { const v = store.get(OFFQ_KEY, []); return Array.isArray(v) ? v : []; }
function offqSave(q) { store.set(OFFQ_KEY, q); }
function offqBubbleState(el, state) {
  if (!el) return;
  if (state === "sending") {
    el.classList.add("queued");
    let tag = el.querySelector(".send-state");
    if (!tag) { tag = document.createElement("span"); tag.className = "send-state"; el.appendChild(tag); }
    tag.textContent = t("msgSending");
  } else {
    el.classList.remove("queued");
    el.querySelector(".send-state")?.remove();
    delete el.dataset.qid; // sent — never re-render as queued after a reload
  }
}
function markOffqBubble(id, state) {
  let el = null;
  try { el = document.querySelector('[data-qid="' + CSS.escape(String(id)) + '"]'); } catch {}
  offqBubbleState(el, state);
  saveChat();
}
function enqueueOffline(text, serverText, bEl) {
  const item = { id: "q" + Date.now() + Math.floor(Math.random() * 1000), text, serverText, at: Date.now(), conv: convId() };
  const q = offqLoad(); q.push(item); offqSave(q);
  offqCoolUntil = Date.now() + 20000; // the failure just happened — do not re-flush at once
  if (bEl) { bEl.dataset.qid = item.id; offqBubbleState(bEl, "sending"); }
  saveChat();
  return item;
}
/* Render an assist reply (bot bubble, actions, voice, video/browse
   start). Shared by send() and the offline-queue flush. `restore`
   puts a failed turn's text back in the composer — only send() does
   that; a flushed queue item already has its bubble on screen. */
async function showAssistReply(d, text, restore) {
  let reply = String(d.reply || "");
  reply = reply.replace(/\[\[TEMPLATES\]\]/g, "").trim();
  if (!d.ok && !reply) { typing(false); if (restore) restoreComposer(text); bubble("bot", d.error || t("netErr")); return; }
  const p = await runAction(d.action, true); typing(false);
  const shown = p.blockedKey ? tChat(p.blockedKey, text) : reply + (p.say ? "\n" + p.say : "");
  let bel = null;
  voiceAllowForButtons(p.buttons, shown, () => bel && document.body.contains(bel), !(S.vf && !d.visual));
  bel = bubble("bot", shown, { buttons: p.buttons, ...(d.image ? { img: d.image } : {}), ...(d.visual ? { visual: d.visual } : {}) });
  if (S.vf && d.visual) speak((d.visual.title || "Visual lecture") + " lecture ready. Card tap cheyu.");
  else if (S.vf) speak(shown);
  if (d.video_started) { toast(t("started")); if (d.video_num != null && d.video_job) pollChatVideo(d.video_num, d.video_job); }
  if (d.browse_started || d.agent_started) pollSetup(); // 2026-12-13: agent jobs never started the poll — "started", then silence
}
async function flushOfflineQueue() {
  if (offqFlushing) return;
  if (!offqLoad().length) return;
  if (Date.now() < offqCoolUntil) return;
  if (navigator.onLine === false) return;
  offqFlushing = true;
  let sentAny = false;
  try {
    for (;;) {
      const items = offqLoad();
      if (!items.length) break;
      if (busy) break; // a chat turn is in flight — the next netState(true) / send() end retries the flush
      const tabs = ensureTabs().tabs || [];
      const tabConvs = new Set(tabs.map(x => (x.conv ?? null)));
      // An item belongs to the tab it was sent from. If that tab still
      // exists and is not active, leave the item for when its tab is
      // active; if its tab is gone entirely, it is orphaned — send it
      // in the current tab rather than leaving it stuck forever.
      const idx = items.findIndex(it => it.conv === convId() || !tabConvs.has(it.conv ?? null));
      if (idx < 0) break; // every queued item lives in another open tab
      const item = items[idx];
      busy = true; typing(true);
      let d;
      try { d = await assist(item.serverText, false); }
      catch (e) {
        busy = false; typing(false);
        if (e.message === "net" && e.kind === "network") { offqCoolUntil = Date.now() + 20000; break; } // still unreachable — stay queued
        // The server answered (server/serverLimit) or the session died:
        // the turn genuinely failed — drop the item, never send a stale
        // message hours later.
        offqSave(items.filter(x => x !== item));
        markOffqBubble(item.id, "sent");
        if (e.message !== "login") { restoreComposer(item.text); bubble("sys", e.message === "net" ? errText(e) : t("netErr")); }
        continue;
      }
      offqSave(items.filter(x => x !== item));
      markOffqBubble(item.id, "sent");
      try { await showAssistReply(d, item.text, false); } catch { typing(false); }
      busy = false; saveChat();
      sentAny = true;
    }
  } finally { offqFlushing = false; }
  if (sentAny) toast(t("queueSent"));
}
function restoreOfflineQueue() {
  // After a reload, re-render any queued bubble the tab snapshot lost
  // (it keeps the last 40) so the user still sees "Sending…", then
  // flush what is reachable.
  const q = offqLoad();
  for (const item of q) {
    const tabs = ensureTabs().tabs || [];
    const tabConvs = new Set(tabs.map(x => (x.conv ?? null)));
    if (item.conv !== convId() && tabConvs.has(item.conv ?? null)) continue; // lives in another tab — its bubble is there
    let el = null;
    try { el = document.querySelector('[data-qid="' + CSS.escape(String(item.id)) + '"]'); } catch {}
    if (!el) { el = bubble("user", item.text); el.dataset.qid = item.id; offqBubbleState(el, "sending"); }
  }
  saveChat();
  flushOfflineQueue();
}
async function send(text, opts) {
  text = (text || "").trim();
  if (!text && !pendingVideo && !pendingFile && !pendingPlugin) return;
  if (!text && pendingVideo) text = t("attachVideoMsg");
  if (!text && pendingFile) text = t("attachFileMsg");
  clearComposer(text); // v183: composer empties immediately on send
  /* v223: DNS orders are handled ON the phone, never sent to the server
     — when DNS is wrong the server cannot be reached at all, so a
     server round-trip could never fix it. Same Allow sheet as the
     banner; the result lands in this chat. */
  const dnsWant = (!pendingVideo && !pendingFile && !pendingPlugin && !(opts && opts.batched)) ? dnsIntent(text) : "";
  if (dnsWant) { bubble("user", text); saveChat(); await askDns(dnsWant, m => { bubble("bot", m); saveChat(); }); return; }
  if (busy && !(opts && opts.batched)) { queueMessage(text); return; }
  if (!(opts && opts.batched) && isDupSend(text)) return; // v155: duplicate-send guard
  busy = true; const rt = replyTo; replyTo = null; hideReplyBar(); const pv = pendingVideo; const editEl = editingEl; let bEl; if (opts && opts.batched) { bEl = (opts.els && opts.els[opts.els.length - 1]) || null; } /* v204: a batched turn's texts already show as the instant bubbles queueMessage made — bubbling the joined batch again showed every message twice (one plain bubble + one batch bubble). The last instant bubble carries the turn's state (offline-queue tag, if any). */ else if (editEl && !pv) { bEl = editEl; bEl.dataset.text = text; const sp = bEl.querySelector(".msg-text"); if (sp) sp.innerHTML = linkify(text); } else bEl = bubble("user", text, pv ? { vid: pv } : {}); // v153: an edit REPLACES the original message, never adds a second copy if (rt && bEl) { const q = document.createElement("span"); q.className = "quote-in"; q.textContent = (rt.who === "user" ? "You: " : "Julie: ") + rt.text.slice(0, 140); bEl.prepend(q); } clearComposer(text); typing(true);
  // v153: the replaced bubble carries the edited mark once.
  if (editEl) { if (!editEl.querySelector(".edited-tag")) { const tg = document.createElement("span"); tg.className = "edited-tag"; tg.textContent = " · edited"; editEl.appendChild(tg); } editingEl = null; }
  let serverText = text;
  if (rt) serverText += `\n(Replying to ${rt.who === "user" ? "my own" : "Julie's"} earlier message: "${rt.text.slice(0, 200)}")`;
  if (pendingVideo) serverText += `\n[[EDITVIDEO: ${pendingVideo.job}]]`;
  if (pendingFile) serverText += `\n[[FILE: ${pendingFile.id}]]`;
  if (pendingPlugin) serverText += `\n[[PLUGIN: ${pendingPlugin.id}]]`;
  const hadAttach = !!(pv || pendingFile || pendingPlugin); // v204: attachments cannot ride the offline queue — capture before clearing
  pendingVideo = null; pendingFile = null; pendingPlugin = null; showChip();
  try {
    const d = await assist(serverText, !!editEl);
    await showAssistReply(d, text, true);
  } catch (e) {
    typing(false);
    if (e.message === "login") { restoreComposer(text); }
    else if (e.message === "net" && e.kind === "network" && !editEl && !hadAttach) { enqueueOffline(text, serverText, bEl); } // v204: network failure after retries — QUEUE, never a dead "Network problem"
    else { restoreComposer(text); bubble("sys", e.message === "net" ? errText(e) : t("netErr")); checkSetupPrompt(true); /* R48 item 5: chat failed + setup still needed -> offer setup again, not a dead-end */ }
  }
  busy = false; saveChat();
  flushOfflineQueue(); // v204: a queued message sends as soon as the server answers again
  if (sendQueue.length) drainQueue(); // v50 (M3): batched follow-up turn
}
/* R42: in-chat video delivery, Hark-style — when a video starts, poll History
   until it is done, then drop the finished video right into this chat. */
let chatPoll = null, chatPollGen = 0;
function videoBubble(num, url) {
  const el = $("#msgs"); if (!el) return;
  $("#msgs .empty")?.remove();
  const d = document.createElement("div"); d.className = "msg bot";
  d.innerHTML = `<b>${esc(t("jobDone"))} — video ${num}</b><video controls preload="metadata" playsinline src="${url}" style="width:100%;border-radius:12px;margin-top:6px"></video><br><a href="${url}" download="divya-video-${num}.mp4">${esc(t("histWatch"))}</a>`;
  el.appendChild(d); scrollDown(); saveChat();
}
function videoBubbleFail(num) { document.getElementById("prog-" + num)?.remove(); bubble("bot", `${t("jobFail")} — video ${num}`); saveChat(); }
/* v67 (Ajju): LIVE progress in chat — a bar + % + the real stage line the
   runner reports, updated by the poller while the video is being made. */
function showProgress(num, v) {
  let d = document.getElementById("prog-" + num);
  if (!d) { $("#msgs .empty")?.remove(); d = document.createElement("div"); d.className = "msg bot prog"; d.id = "prog-" + num; $("#msgs").appendChild(d); }
  const pct = Math.max(3, Math.min(99, v.pct || 5));
  d.innerHTML = `<div class="small muted">${esc(v.note || "Video tayaru avuthondi…")}</div><div class="progbar"><i style="width:${pct}%"></i></div><div class="small"><b>${pct}%</b> — video ${num}</div>`;
  scrollDown();
}
async function pollChatVideo(num, job) {
  if (chatPoll) clearTimeout(chatPoll);
  // 2026-12-14 (dummy stage 5: video order, no output in 1500s): a new
  // poll supersedes the old one (orphan pollers stacked status calls),
  // a render throw must not kill scheduling, and 5 server failures
  // must not end polling for good — the job may still finish. Backoff
  // caps at 5 min (quota-gentle: ~1 call/5min), and the cap is time
  // (35 min), not 90 tries (~15 min at 10s — inside the user window).
  const gen = ++chatPollGen, startedAt = Date.now();
  let fails = 0, tickBusy = false, stopped = false;
  const stop = () => { stopped = true; if (gen === chatPollGen && chatPoll) { clearTimeout(chatPoll); chatPoll = null; } };
  const tick = async () => {
    if (stopped || gen !== chatPollGen || tickBusy) return; tickBusy = true;
    try { await tickBody(); } catch { fails++; } finally { tickBusy = false; }
    if (!stopped && gen === chatPollGen) chatPoll = setTimeout(tick, Math.min(10000 * Math.pow(2, fails), 300000));
  };
  const tickBody = async () => {
    if (Date.now() - startedAt > 35 * 60000) { stop(); return; }
    let v = null;
    try { const d = await api("videos"); v = (d.videos || []).find(x => x.job === job || x.n === num); fails = 0; }
    catch (e) { fails++; return; }
    if (!v) return;
    if (v.state === "failed") { stop(); videoBubbleFail(num); return; }
    if (v.state === "running" || v.state === "queued") { showProgress(num, v); return; }
    if (v.state === "done" && v.has_result) {
      stop(); document.getElementById("prog-" + num)?.remove();
      try {
        const r = await apiFetch("result?job=" + job, { headers: { authorization: "Bearer " + S.token } }, true) /* v220: primary token, primary doors only */;
        if (!r.ok) { videoBubbleFail(num); return; }
        videoBubble(num, URL.createObjectURL(await r.blob()));
      } catch { videoBubbleFail(num); }
    }
  };
  tick();
}
/* R48: one-tap setup + Muse-style background browser mini-box in chat. */
/* v39 Phase 2: visible auto-provisioning log — what Julie did on its own
   (when / which provider / why / result). Fed by setup/status autoLog. */
let lastAutoLog = [];
function renderAutoLog() {
  const ul = $("#autoLog"); if (!ul) return;
  const card = $("#autoLogCard"); if (card) card.hidden = !lastAutoLog.length;
  ul.innerHTML = lastAutoLog.map(e => {
    const when = e.at ? new Date(e.at).toLocaleString() : "";
    const who = e.provider ? (PNAMES[e.provider] || e.provider) + ": " : "";
    return `<li class="muted small">${esc(when)} — ${esc(who + (e.action || ""))}${e.why ? " — " + esc(e.why) : ""} (${esc(e.result || "")})</li>`;
  }).join("");
}
let setupPoll = null, setupPollGen = 0, setupBoxEl = null, lastPauseSig = "", lastSetupStatus = null;
/* v39: the one-tap button works ONLY with the permission box ticked
   (the live test proved it started without consent). The button stays
   disabled until ticked; tapping it unticked (or via any other entry
   point) opens the allow sheet instead of starting the setup. */
function syncOneTapBtn() { const b = $("#oneTapBtn"); if (b) b.disabled = !S.consent; }
async function startOneTapSetup(allowGiven) {
  // One Allow total: the setup notice's "Set it up" tap IS the Allow —
  // it records consent directly instead of opening a second sheet.
  if (allowGiven) { S.consent = true; store.set("consent", true); const cb = $("#consent"); if (cb) cb.checked = true; }
  if (!S.consent) { if (!needConsent(() => startOneTapSetup(true))) return; return; }
  const btn = $("#oneTapBtn"); if (btn) btn.disabled = true;
  try {
    let email = (S.account && S.account.email) || "";
    if (!email) { try { const me = await api("me"); email = (me.account && me.account.email) || ""; } catch {} }
    // No local abort on a failed email fetch: the Worker falls back to
    // the account email itself and errors plainly only if none exists.
    // v104: one startId per tap — if this POST's response is lost and
    // the app retries, the Worker returns THIS chain (idempotent)
    // instead of erroring or starting a duplicate.
    const startId = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const d = await api("setup/start", { method: "POST", json: { email, providers: ["groq", "openrouter", "gemini", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai", "elevenlabs", "stability", "jina", "kaggle", "pexels"], startId } });
    // R48 note: Cloudflare (the user's own server) stays out of this
    // list — it is set up from its own step. The mini-box still renders
    // a Cloudflare step when setup/status reports one.
    // v70: Pexels runs LAST — Julie creates the user's own stock-footage
    // key (an enhancement key: its failure never blocks the brain keys,
    // and the Worker skips the step entirely when a key is already saved).
    // v81: the chain is wide now (R59) — more free chat/search/media
    // keys, each created + verified by Julie herself; any one failing
    // never blocks the rest.
    if (!d.ok) { toast(d.error || t("netErr"), true); return; }
    location.hash = "#/chat";
    if (activeTab()) store.set("setupTab", activeTab().id);
    bubble("bot", t("setupRunning"));
    pollSetup();
  } finally { syncOneTapBtn(); }
}
/* R48 mini-box: renders the steps[] array from setup/status, one row per step
   (Groq / OpenRouter / Gemini / Cloudflare server) with its state — done ✓,
   running…, paused for the user's one tap, or failed (moves on with the
   rest). Falls back to the pre-v38 shape {current:{site,step,note,url,state},
   providers, done}. A paused step shows the one plain line (the email link
   Julie opens, or the SMS code) plus a "Nenu chesa ✓" button that resumes via setup/continue. */
let setupPause = null; // {id} of the step paused for the user's one tap (email/SMS only)
function setupProgressHtml(p, compact = false) {
  if (!p || typeof p !== "object") return "";
  const models = p.models || {}, servers = p.servers || {}, keys = p.keys || {};
  const added = Array.isArray(models.added) ? models.added : [];
  const modelItems = Array.isArray(models.items) ? models.items : [];
  const serverItems = Array.isArray(servers.items) ? servers.items : [];
  const failures = Array.isArray(p.failures) ? p.failures : [];
  const line = `<div class="muted small">${esc(t("setupModelsAdded"))}: ${Number(models.count) || 0}/${Number(models.target) || 0} · ${esc(t("setupServersAdded"))}: ${Number(servers.count) || 0}/${Number(servers.max) || 0} · ${esc(t("setupKeysAdded"))}: ${Number(keys.count) || 0}</div>`;
  if (compact) return `<div><b>${esc(t("setupNow"))}:</b> ${esc(p.currentStep || "")}</div>${line}`;
  const modelList = modelItems.filter(m => m && m.state !== "pending").map(m => `<div class="muted small">${esc(m.name || m.id || "")} — ${esc(m.state || "")}${m.reason ? ` · ${esc(m.reason)}` : ""}</div>`).join("");
  const serverList = serverItems.map(s2 => `<div class="muted small">${esc(s2.name || "")} — ${esc(s2.state || "")}</div>`).join("");
  const failList = failures.map(f => `<div class="muted small">⚠ ${esc(f.name || f.id || "")} — ${esc(f.reason || "")}</div>`).join("");
  return `<div class="setup-progress"><div><b>${esc(t("setupNow"))}:</b> ${esc(p.currentStep || "")}</div>${line}${added.length ? `<div class="muted small">${esc(added.join(", "))}</div>` : ""}${modelList}${serverList}${failList}${p.nextAction ? `<div class="muted small"><b>${esc(t("setupNext"))}:</b> ${esc(p.nextAction)}</div>` : ""}</div>`;
}
function setupStepLabel(st) {
  const name = st.name || st.id || st.site || "";
  const state = String(st.state || "").toLowerCase();
  const queued = state === "queued" || state === "pending" || state === "waiting";
  const mark = state === "done" ? "✓ " : state === "paused" ? "⏸ " : state === "failed" ? "✗ " : state === "stalled" ? "⚠ " : queued ? "· " : "… ";
  const word = state === "done" ? t("setupStepDone") : state === "paused" ? t("setupStepPaused") : state === "failed" ? t("setupStepFailed") : state === "stalled" ? t("setupStepStalled") : queued ? t("stepNot") : t("setupStepRunning");
  return `<div class="muted small">${esc(mark + name + ": " + word)}${st.note ? " — " + esc(st.note) : ""}</div>`;
}
/* v101 (R51 browser parity): the browse job's card — same in-chat box,
   same live view, same buttons (Watch live / Take control / I did it /
   Stop) as a setup job, fed by setup/status's `browse` field. The
   Worker's setup/tc, setup/tc/input, setup/pause, setup/continue and
   setup/stop endpoints all fall back to the browse job, so every
   control below acts on the browse run when no setup chain is live. */
/* 2026-12-13 study-timer: an agent job needs its card while active AND
   when terminal-but-unreported. Browse had this; agent only rendered
   while active, and the idle poll branch removed the box on finish —
   the user waited 25 min and saw neither failure nor app. */
function agentNeedsCard(a) { return !!(a && (a.active || (!a.reported && ["done", "failed", "stopped", "unverified"].includes(String(a.state || "").toLowerCase())))); }
function renderBrowseBox(d, br) {
  if (!setupBoxEl || !document.body.contains(setupBoxEl)) {
    $("#msgs .empty")?.remove();
    setupBoxEl = document.createElement("div");
    setupBoxEl.className = "msg bot setup-box";
    $("#msgs").appendChild(setupBoxEl);
  }
  const state = String(br.state || "").toLowerCase();
  const done = state === "done", failed = state === "failed" || state === "stopped", paused = state === "paused";
  const title = done ? t("browseDoneT") : failed ? t("browseFailT") : paused ? t("browsePausedT") : t("browseRunningT");
  setLive("setup", done || failed ? "" : title);
  window.__lvUrl = br.url || "";
  window.__lvJob = { state: br.state || "", note: br.note || br.step || "", pauseReason: br.pauseReason || "", pausedAt: 0, mailTries: 0, mailFetchAt: 0 };
  window.__lvGmail = "";
  let html = `<b>${esc(title)}</b>`;
  if (br.task) html += `<div class="muted small">${esc(br.task)}</div>`;
  // v106 (UI element parity — Muse's browser card): the card carries
  // ONLY the live thumbnail, the current step and the one "Open
  // browser" tap target — in every state, paused included. Stop / Take
  // control / I did it live in the live view's bottom bar, exactly
  // like Muse; the card no longer grows a second control set (the old
  // in-card Take Control panel + three extra pills) to confuse. A
  // paused card opens the browser straight into control mode, so the
  // user's one step is still exactly one tap from the card.
  if (br.active) {
    html += `<div class="browser-card"><img data-tc-img alt=""><div class="bc-meta"><span class="bc-dot"></span><span class="bc-step">${esc(br.note || br.step || title)}</span></div></div>`;
  }
  if (br.url && br.active) html += `<div class="muted small">${esc(br.url)}</div>`;
  if (done && br.answer) html += `<div>${esc(br.answer)}</div>`;
  if (failed && br.note) html += `<div class="muted small">${esc(br.note)}</div>`;
  if (br.active) {
    html += `<div class="act"><button class="pill" data-a="live">${esc(t("liveBtn"))}</button></div>`;
  }
  setupBoxEl.innerHTML = html;
  const liveBtn = setupBoxEl.querySelector('[data-a="live"]');
  if (liveBtn) liveBtn.onclick = () => openLive(paused);
  if (setupBoxEl.querySelector("[data-tc-img]")) { tcStart(); const ci = setupBoxEl.querySelector(".browser-card img"); if (ci) ci.onclick = () => openLive(paused); }
  else tcStop();
  scrollDown();
}
function renderSetupBox(d) {
  lastSetupStatus = d;
  const tt = (k, ...a) => tChat(k, lastUserText(), ...a); // v195: setup lines mirror the chat language
  // v155 (Ajju screenshot): a merely-running setup collapses to one
  // line in chat — the full card with the black browser box sat in
  // the middle of an unrelated video conversation. The full card
  // shows only when a step is paused for the user's one tap.
  const steps0 = Array.isArray(d.steps) ? d.steps : [];
  const paused0 = steps0.some(s => String(s.state || "").toLowerCase() === "paused") || (d.current && String(d.current.state || "").toLowerCase() === "paused");
  // v195: the setup card belongs to the tab that started it — a new
  // tab never inherits another tab's running task card. EXCEPT a
  // paused run: it needs the user's one tap (Take Control / "Nenu
  // chesa ✓") wherever they are, and a runner-started run has no
  // owner tab at all — so the paused card renders in the current tab
  // regardless of the stored owner.
  const ownerTab = store.get("setupTab", null);
  // v228 ROOT: setupTab persisted across logout/new user/tab; agent
  // card was removed forever though job finished (timer dummy 1504s
  // no output). Agent outcome belongs to account, never tab: bypass.
  if (!paused0 && !agentNeedsCard(d.agent) && ownerTab && activeTab() && activeTab().id !== ownerTab) { if (setupBoxEl && document.body.contains(setupBoxEl)) setupBoxEl.remove(); setupBoxEl = null; return; }
  if (agentNeedsCard(d.agent) && activeTab()) store.set("setupTab", activeTab().id);
  else if (!ownerTab && activeTab()) store.set("setupTab", activeTab().id);
  const browseActive0 = d.browse && d.browse.active;
  // v206: an active agent job owns the task card when no setup/browse job
  // is active — the chat ask (Allow/No) is the one-time grant, and this
  // compact card shows the live All-Time Allow state with a Revoke
  // button. (The setup card wins when a setup job is also running; the
  // chat buttons + "allow cancel cheyu" still cover that agent job.)
  const agentJob = agentNeedsCard(d.agent) ? d.agent : null;
  const setupRunning0 = !!(d.current && (d.current.state === "running" || d.current.state === "paused")); // finished setup steps must not bury an agent outcome
  const agentTerminal0 = !!(agentJob && !agentJob.active); // v231: a finished app outcome wins over a merely-running setup (paused setup still needs its tap)
  if (agentJob && (agentTerminal0 ? !paused0 : !setupRunning0) && !browseActive0) {
    if (!setupBoxEl || !document.body.contains(setupBoxEl)) { $("#msgs .empty")?.remove(); setupBoxEl = document.createElement("div"); setupBoxEl.className = "msg bot setup-box"; $("#msgs").appendChild(setupBoxEl); }
    const st = alltimeStateCache[agentJob.job];
    const enA = S.lang === "en", aState = String(agentJob.state || "").toLowerCase();
    let html;
    if (!agentJob.active) {
      const title = aState === "done" ? (enA ? "App ready" : "App ready ayyindhi") : (enA ? "App build didn't finish" : "App build complete avvaledu");
      html = `<b>${esc(title)}</b>` + (agentJob.task ? `<div class="muted small">${esc(agentJob.task)}</div>` : "")
        + (aState === "done" && agentJob.answer ? `<div>${esc(String(agentJob.answer).slice(0, 700))}</div>` : "")
        + (agentJob.output && agentJob.output.source === "built-in-template-fallback" ? `<div class="muted small">Built-in template fallback</div>` : "")
        + (aState !== "done" ? `<div class="muted small">${esc(agentJob.note || (enA ? "It failed at the agent machine. Nothing was faked — ask again to retry." : "Agent machine daggara fail ayyindhi. Fake cheyyaledhu — malli adigithe retry chestha."))}</div>` : "")
        + (aState === "done" && agentJob.output ? `<div class="act"><button class="pill" data-a="agent-open">${esc(enA ? "Open app" : "App open cheyu")}</button></div>` : "");
      setLive("setup", "");
    } else {
      html = `<b>${esc(agentJob.task || "")}</b><div class="muted small">${esc((agentJob.step || agentJob.state || "") + (agentJob.note ? " — " + agentJob.note : ""))}</div>`;
      if (st === true) html += `<div>${esc(t("alltimeGranted"))}</div><div class="act"><button class="pill" data-a="alltime-revoke">${esc(t("alltimeRevoke"))}</button></div>`;
      else if (st === undefined) alltimeFetch(agentJob.job).then(() => { if (lastSetupStatus === d) renderSetupBox(d); });
    }
    setupBoxEl.innerHTML = html;
    const ob = setupBoxEl.querySelector('[data-a="agent-open"]');
    if (ob) ob.onclick = async () => { const r = await api("agent/output?job=" + encodeURIComponent(agentJob.job), { primary: true }).catch(() => null); if (r && r.ok && r.html) { const u2 = URL.createObjectURL(new Blob([r.html], { type: "text/html" })); window.open(u2, "_blank"); } else toast(enA ? "App file could not be loaded." : "App file load avvaledu.", false); };
    const rb = setupBoxEl.querySelector('[data-a="alltime-revoke"]');
    if (rb) rb.onclick = async () => { const r = await api("tasks/allow/revoke", { method: "POST", json: { taskId: agentJob.job } }).catch(() => ({})); if (r && r.ok) { alltimeStateCache[agentJob.job] = false; toast(t("alltimeRevoked"), true); loadSetupState(); } else toast(t("notifExpired"), false); };
    scrollDown();
    return;
  }
  if (!paused0 && !browseActive0 && d.state !== "done" && d.state !== "failed") {
    if (!setupBoxEl || !document.body.contains(setupBoxEl)) { $("#msgs .empty")?.remove(); setupBoxEl = document.createElement("div"); setupBoxEl.className = "msg bot setup-box"; $("#msgs").appendChild(setupBoxEl); }
    setupBoxEl.innerHTML = `<span class="muted small">${esc(tt("setupRunning"))} ${esc(tChat("setupFeedLine", lastUserText()))}</span>`;
    scrollDown();
    return;
  }
  const steps = Array.isArray(d.steps) ? d.steps : null;
  const cur = d.current;
  // v101: a browse job owns the box while no setup job is active.
  const brd = d.browse || null;
  const setupActive = !!(cur && (cur.state === "running" || cur.state === "paused"));
  if (brd && !setupActive && (brd.active || !brd.reported)) { renderBrowseBox(d, brd); return; }
  if (!steps && !cur) return;
  if (!setupBoxEl || !document.body.contains(setupBoxEl)) {
    $("#msgs .empty")?.remove();
    setupBoxEl = document.createElement("div");
    setupBoxEl.className = "msg bot setup-box";
    $("#msgs").appendChild(setupBoxEl);
  }
  const state = String(d.state || (cur && cur.state) || (d.active ? "running" : "")).toLowerCase();
  const done = state === "done";
  const failed = state === "failed" || state === "stopped";
  const stalled = state === "stalled" || d.stalled === true;
  const pausedStep = steps ? steps.find(s => String(s.state || "").toLowerCase() === "paused") : (cur && cur.state === "paused" ? cur : null);
  const title = done ? tt("setupDone") : failed ? tt("setupFailed") : stalled ? tt("setupStalled") : pausedStep ? tt("setupPaused") : tt("setupRunning");
  setLive("setup", done || failed || stalled || pausedStep ? "" : title); // v88 (N2): the paused hero line is set below, once the exact one action is known
  // v40: Worker-side Gmail read (R19 gmail.readonly) — setup/status carries
  // d.gmail = {state: "ok"|"no-token"|"needs-scope"|"no-mail-yet"|"error",
  // provider}. The Worker reads the verification mail itself and feeds the
  // link to the runner server-side; the app NEVER renders a verification link.
  const gmail = d.gmail || null;
  const gstate = gmail ? String(gmail.state || "").toLowerCase() : "";
  const gmailNeeds = gstate === "needs-scope" || gstate === "no-token";
  const gmailWaiting = gstate === "no-mail-yet";
  const gmailError = gstate === "error";
  // Email-kind pause = any pause that is not SMS / sign-in / captcha; that
  // is the one whose old "tap the link" line the v40 Worker path replaces.
  const pauseKind = pausedStep ? String(pausedStep.kind || pausedStep.pause || "").toLowerCase() : "";
  const pauseIsEmail = !!pausedStep && !["sms", "phone", "code", "signin", "captcha"].includes(pauseKind);
  // "Waiting on you" lives ONLY on the paused step (email link / SMS code).
  const newPause = pausedStep ? { id: pausedStep.id || pausedStep.provider || "" } : null;
  if (JSON.stringify(newPause) !== JSON.stringify(setupPause)) { setupPause = newPause; }
  // v88 (N2): the chat box title IS the one-line summary — when paused it
  // names the provider and the one tap needed; when Julie is only waiting
  // for the mail (she opens the link herself) it says that and asks for
  // nothing. The hero line under the penguin carries the same one line.
  const boxTitle = pausedStep ? (pauseIsEmail ? tt("setupHeroWaiting") : tt("setupHeroPaused", pausedStep.name || pausedStep.id || "")) : title;
  // v153: a paused setup shows ONLY as its in-chat card — never a permanent hero banner across screens.
  let html = `<b>${esc(boxTitle)}</b>`;
  if (steps) {
    // v88 (N2): ONE-LINE progress summary in chat — the full provider
    // list renders only on the Setup screen (see loadSetupState).
    const doneCount = steps.filter(s => String(s.state || "").toLowerCase() === "done").length;
    if (!done && !failed) html += `<div class="muted small">${esc(tt("setupProgress", doneCount, steps.length))}</div>`;
    html += setupProgressHtml(d.progress);
    if (pausedStep) {
      // v39: every pause kind gets its own plain line — signin (open the
      // provider page and sign in) and captcha included, not just email/SMS.
      // v40: on the email path the Worker reads the mail itself, so the old
      // "tap the link" line must NOT show — waiting / error replace it, and
      // needs-scope gets the re-consent card below instead of any line.
      // gmail "ok" counts as waiting too: the Worker owns the mail, the
      // user must never tap the link themselves.
      const kind = pauseKind;
      let line = null;
      if (pauseIsEmail && (gmailWaiting || gstate === "ok")) line = tt("gmailWaitMail");
      else if (pauseIsEmail && gmailError) line = tt("gmailReadErr");
      else if (!(pauseIsEmail && gmailNeeds)) line = kind === "sms" || kind === "phone" || kind === "code" ? tt("setupPauseSms")
        : kind === "signin" ? tt("setupPauseSignin")
        : kind === "captcha" ? tt("setupPauseCaptcha")
        : tt("setupPauseEmail");
      if (line) html += `<div>${esc(line)}</div>`;
      if (pausedStep.parked) html += `<div class="muted small">${esc(tt("setupParkedLine"))}</div>`; // v195: one parked step never stalls the rest
    }
    if (stalled && d.finished && d.finished.note) html += `<div class="muted small">${esc(d.finished.note)}</div>`;
  } else {
    html += `<div class="muted small">${esc(cur.site || "")} · ${esc(cur.step || "")}</div>` +
      (cur.note ? `<div>${esc(cur.note)}</div>` : "") +
      `<div class="muted small">${esc((d.providers || []).join(" → "))}${d.done && d.done.length ? " · ✓ " + d.done.join(", ") : ""}</div>`;
  }
  // v40: Gmail re-consent card — shown only when the Worker reports it
  // cannot read mail yet (needs-scope / no-token). One button, same
  // connect/link google flow as the Connect page; the Worker requests the
  // gmail.readonly scope, Google shows consent once, and pollSetup() picks
  // up the new state so the setup resumes on its own. Never shown when
  // gmail.state is "ok" — and renderSetupBox only runs for an active setup,
  // so a user who never started setup is never nagged.
  if (gmailNeeds) {
    html += `<div class="card note" data-gmail-consent><b>${esc(t("gmailConsentT"))}</b><div>${esc(t("gmailConsentLine"))}</div><div class="act"><button class="pill" data-a="gmail">${esc(t("gmailAllowBtn"))}</button></div></div>`;
  }
  // v48 (Take Control): the paused step is a live browser handoff — the
  // provider refused Julie's automated sign-in, so the user signs in
  // THEMSELVES in Julie's browser, streamed into this panel (tap = click,
  // type box + Enter). The "Nenu chesa ✓" button below ends it
  // (setup/continue); the runner then finishes the step alone and the
  // session lands in the user's sealed browser profile for every
  // later run.
  // v152 (Muse process, as-is): the secure password card is NOT a
  // standing Settings section. It appears in this chat card only
  // when a sign-in pause actually needs a saved login, and only
  // until one is sealed for that provider; then Julie resumes alone.
  const secureProv = String((pausedStep && (pausedStep.provider || pausedStep.id)) || (cur && cur.provider) || "chain").toLowerCase();
  const needsSecureCard = !!pausedStep && pauseKind === "signin";
  if (needsSecureCard && passState === null) loadPasscard().then(() => { if (lastSetupStatus === d) renderSetupBox(d); });
  if (needsSecureCard && passState && !passSavedFor(secureProv)) html += securePassCardHtml(secureProv);
  const tcOn = !!(d.action && d.action.tc);
  if (tcOn) {
    // v193: the chat card stays minimal like Muse's — frame + one
    // hint line only. Typing happens on the Take Control screen.
    html += `<div class="tc-panel"><b>${esc(tt("tcTitle"))}</b><div class="muted small">${esc(tt("tcHint"))}</div>` +
      `<img class="tc-img" data-tc-img alt=""></div>`;
  }
  // v39: the sign-in page to open comes from the server's action (or the
  // current job's URL) — a paused-signin step without an open button is
  // exactly the bug the live test caught.
  const actionUrl = (d.action && d.action.url) || (cur && cur.url) || "";
  window.__lvUrl = actionUrl;
  window.__lvJob = { state: (cur && cur.state) || state, note: (cur && cur.note) || title, pauseReason: (cur && cur.pauseReason) || "", pausedAt: (cur && cur.pausedAt) || 0, mailTries: (cur && cur.mailTries) || 0, mailFetchAt: (cur && cur.mailFetchAt) || 0 }; // v88 (H3): live-view header/step source — the JOB state (paused/running), not the setup-level state. v96: + the mail-feed fields the live wait line ticks on
  window.__lvGmail = (d.gmail && d.gmail.state) || ""; // v96: can Julie read Gmail at all? (no-token / needs-scope / no-mail-yet / ok) — the live view says so honestly
  // v88 (H4): Muse-style browser card in chat while the runner works —
  // latest frame thumbnail + current step; tap opens the live view.
  // (When Take Control is on, the tc panel above already shows it.)
  const jobActive = !!(cur && (cur.state === "running" || cur.state === "paused"));
  if (jobActive && !tcOn) {
    html += `<div class="browser-card"><img data-tc-img alt=""><div class="bc-meta"><span class="bc-dot"></span><span class="bc-step">${esc((cur && cur.note) || title)}</span></div></div>`;
  }
  html += `<div class="act">` +
    `<button class="pill" data-a="live">${esc(tt("liveBtn"))}</button>` +
    (pausedStep ? `<button class="pill" data-a="done">${esc(tt("setupDidIt"))}</button>` : "") +
    (cur && cur.state === "paused" && !pausedStep ? `<button class="pill" data-a="continue">${esc(tt("setupContinue"))}</button>` : "") +
    ((failed || stalled) ? `<button class="pill" data-a="retry">${esc(tt("setupRetry"))}</button>` : "") +
    `<button class="pill" data-a="take">${esc(tt("setupTake"))}</button>` +
    `<button class="pill" data-a="stop">${esc(tt("setupStop"))}</button></div>`;
  setupBoxEl.innerHTML = html;
  // v88 (N2): exactly ONE primary action — the single button the user
  // must tap is highlighted (accent), the rest stay secondary. When
  // Julie is only waiting for the mail she opens herself, no button is
  // highlighted because nothing is asked of the user.
  const pbSel = gmailNeeds ? '[data-a="gmail"]' : tcOn ? null
    : pausedStep ? (pauseKind === "sms" || pauseKind === "phone" || pauseKind === "code" ? '[data-a="done"]'
      : pauseKind === "signin" ? '[data-a="take"]' // v88 (G3): sign-in must land in Julie's browser (Take Control) — a personal-browser sign-in gives the runner no session
      : pauseKind === "captcha" ? '[data-a="take"]'
      : pauseIsEmail ? ((gmailWaiting || gstate === "ok") ? null : gmailError ? '[data-a="take"]' : '[data-a="done"]')
      : '[data-a="done"]')
    : (cur && cur.state === "paused" ? '[data-a="continue"]' : (failed || stalled) ? '[data-a="retry"]' : null);
  const pb = pbSel ? setupBoxEl.querySelector(pbSel) : null;
  if (pb) pb.classList.add("primary-act");
  bindSecurePassCard(setupBoxEl);
  if (stalled) {
    const note = document.createElement("div");
    note.textContent = t("setupStalledSub");
    setupBoxEl.insertBefore(note, setupBoxEl.querySelector(".act"));
  }
  const retryBtn = setupBoxEl.querySelector('[data-a="retry"]');
  if (retryBtn) retryBtn.onclick = () => startOneTapSetup();
  const liveBtn = setupBoxEl.querySelector('[data-a="live"]');
  if (liveBtn) liveBtn.onclick = () => openLive(false);
  const didIt = setupBoxEl.querySelector('[data-a="done"]');
  if (didIt) didIt.onclick = async () => { await api("setup/continue", { method: "POST", json: {} }); pollSetup(); };
  // v40: the re-consent button re-uses the Connect Google flow.
  // v202: voice Allow — ask once per appearance (the box re-renders on
  // poll; the button is re-created but the ask is not). A voice "yes"
  // taps the current Gmail button, exactly as the tap would.
  const gmailBtn = setupBoxEl.querySelector('[data-a="gmail"]');
  if (gmailBtn) {
    gmailBtn.onclick = () => { if (!setupBoxGmailVa || setupBoxGmailVa.done || setupBoxGmailVa.resolve("tap")) connectLink("google"); };
    if (!setupBoxGmailAsked) {
      setupBoxGmailAsked = true;
      setupBoxGmailVa = startVoiceAllow({ text: t("gmailConsentLine") + " " + t("voiceAllowHint"), onYes: () => { const b = setupBoxEl.querySelector('[data-a="gmail"]'); if (b) b.click(); }, onNo: () => {}, alive: () => !!setupBoxEl.querySelector('[data-a="gmail"]') });
    }
  } else { setupBoxGmailAsked = false; setupBoxGmailVa = null; }
  const retry = setupBoxEl.querySelector('[data-a="retry"]');
  if (retry) retry.onclick = () => startOneTapSetup();
  const take = setupBoxEl.querySelector('[data-a="take"]');
  if (take) take.onclick = async () => { if (pausedStep && pausedStep.parked) { await api("setup/continue", { method: "POST", json: {} }); pollSetup(); return; } const kind = (pausedStep && (pausedStep.kind || pausedStep.pause)) || "signin"; await api("setup/pause", { method: "POST", json: { reason: String(kind).toLowerCase() } }); openLive(true); pollSetup(); };
  const stop = setupBoxEl.querySelector('[data-a="stop"]');
  if (stop) stop.onclick = async () => { await api("setup/stop", { method: "POST", json: {} }); pollSetup(); };
  const cont = setupBoxEl.querySelector('[data-a="continue"]');
  if (cont) cont.onclick = async () => { await api("setup/continue", { method: "POST", json: {} }); pollSetup(); };
  if (tcOn) { tcBind(setupBoxEl); const ti = setupBoxEl.querySelector("[data-tc-text]"); if (ti && tcTextKeep) { ti.value = tcTextKeep; ti.__tcPrev = tcTextKeep; } tcStart(); } else if (setupBoxEl.querySelector("[data-tc-img]")) { tcStart(); const ci = setupBoxEl.querySelector(".browser-card img"); if (ci) ci.onclick = () => openLive(false); } else tcStop();
  // v87 (P2/U2/U4): a pause is NEVER a screen-covering sheet. The setup box
  // above IS the in-chat pause bubble — one reused element with its action
  // buttons (Watch live / Open in browser / I did it \u2713 / Take control /
  // Stop task) rendered INSIDE it — so polling can never stack or re-post it.
  // lastPauseSig dedupes by pause identity+state; a new pause only announces.
  const pauseSig = pausedStep ? String(pausedStep.id || pausedStep.provider || "") + ":" + String(pausedStep.kind || pausedStep.pause || "") + ":" + String(pausedStep.state || "") : "";
  if (pausedStep && pauseSig && pauseSig !== lastPauseSig) { lastPauseSig = pauseSig; announce(title); }
  if (!pausedStep) lastPauseSig = "";
  scrollDown();
}
/* v48 (Take Control): live view of the paused runner browser. Frames
   arrive via GET setup/tc (polled ~1.5s while the panel is shown); taps
   on the image and the type box go back as POST setup/tc/input. The
   frame polls self-stop when the panel leaves the DOM (run finished,
   box re-rendered without TC, chat closed). */
let tcPoll = null, tcTextKeep = "";
/* v105 (Take Control smoothness): map a tap on a frame <img> to page
   coordinates CORRECTLY under object-fit:contain letterboxing. The old
   math divided by the element box, but in the full-screen live view the
   element is the whole stage while the 1280x800 picture is centred
   inside it with black bars — every tap landed shifted toward the
   centre (top/bottom-edge buttons were unhittable). Pure function of
   (natural size, element rect, tap point) so the rig can unit-test the
   exact shipped math: returns null for taps on the bars. */
function tcMapPoint(nw, nh, rect, cx, cy) {
  if (!nw || !nh || !rect || !rect.width || !rect.height) return null;
  const scale = Math.min(rect.width / nw, rect.height / nh);
  if (!scale || !isFinite(scale)) return null;
  const cw = nw * scale, ch = nh * scale;
  const ox = rect.left + (rect.width - cw) / 2, oy = rect.top + (rect.height - ch) / 2;
  if (cx < ox || cx > ox + cw || cy < oy || cy > oy + ch) return null;
  return { x: Math.round((cx - ox) / scale), y: Math.round((cy - oy) / scale) };
}
function tcImgPoint(img, e) {
  if (!img || !img.naturalWidth) return null;
  return tcMapPoint(img.naturalWidth, img.naturalHeight, img.getBoundingClientRect(), e.clientX, e.clientY);
}
/* v194 (smooth Take Control): typing coalesces into one POST per
   90ms burst instead of one POST per keystroke (each POST queued
   behind the last made typing feel laggy); clicks/keys/scrolls go
   immediately, and a pending text burst flushes before them so
   order is preserved. */
let tcTypeBuf = "", tcTypeTimer = null;
function tcFlushType() { if (tcTypeTimer) { clearTimeout(tcTypeTimer); tcTypeTimer = null; } if (tcTypeBuf) { const t = tcTypeBuf; tcTypeBuf = ""; api("setup/tc/input", { method: "POST", json: { type: "type", text: t } }).catch(() => {}); } }
function tcSend(json) {
  if (json && json.type === "type" && json.text) { tcTypeBuf += json.text; if (!tcTypeTimer) tcTypeTimer = setTimeout(tcFlushType, 90); return; }
  tcFlushType();
  api("setup/tc/input", { method: "POST", json }).catch(() => {});
}
/* v194: decode-then-swap frame updates — the new frame is decoded
   off-screen first and only then shown, so the stage never flickers
   or reflows mid-paint; a stale frame that finishes decoding after a
   newer one arrived is dropped. */
let tcFrameSeq = 0;
function tcSetFrame(img, b64) {
  if (!img || !b64) return;
  const seq = ++tcFrameSeq;
  const pre = new Image();
  pre.onload = () => { if (seq !== tcFrameSeq) return; const done = () => { if (seq === tcFrameSeq) img.src = pre.src; }; if (pre.decode) pre.decode().then(done).catch(done); else done(); };
  pre.src = "data:image/jpeg;base64," + b64;
}
/* v105: STREAMED typing — the phone keyboard now types INTO the page,
   keystroke by keystroke (real keyboard events runner-side, so OTP
   auto-advance and iframe fields behave exactly like Muse). The box
   diffs its value on every input event: appended text goes as a type
   input, deletions as Backspace keys, Enter submits + clears. The old
   batch flow (type it all, tap Type) remains as the button's fallback
   for an unwired box. */
function tcWireTypeBox(inp) {
  if (!inp || inp.__tcWired) return;
  inp.__tcWired = true;
  if (inp.__tcPrev === undefined) inp.__tcPrev = inp.value || "";
  inp.addEventListener("input", () => {
    const v = inp.value, prev = inp.__tcPrev || "";
    if (v === prev) return;
    if (v.startsWith(prev)) { const add = v.slice(prev.length); if (add) tcSend({ type: "type", text: add }); }
    else if (prev.startsWith(v)) { const n = prev.length - v.length; for (let i = 0; i < n; i++) tcSend({ type: "key", key: "Backspace" }); }
    else if (v) { tcSend({ type: "type", text: v.slice(-1) }); }
    inp.__tcPrev = v; tcTextKeep = v;
  });
  inp.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); tcSend({ type: "key", key: "Enter" }); inp.value = ""; inp.__tcPrev = ""; tcTextKeep = ""; }
  });
}
// v193: the on-screen key buttons (backspace/Tab/scroll) are gone —
// the phone keyboard and page taps cover them, Muse-style.
function tcStart() {
  if (tcPoll) return;
  tcPoll = 1; // running flag; becomes the timeout id after the first fetch
  const fetchFrame = async () => {
    if (!tcPoll) return;
    const img = setupBoxEl && setupBoxEl.querySelector("[data-tc-img]");
    if (!img) { tcStop(); return; }
    try {
      const d = await api("setup/tc");
      const im2 = setupBoxEl && setupBoxEl.querySelector("[data-tc-img]");
      if (d && d.ok && d.active && d.img && im2) tcSetFrame(im2, d.img);
    } catch {}
    if (tcPoll) tcPoll = setTimeout(fetchFrame, 800); // v105: 1500 -> 800ms while the control panel is up
  };
  fetchFrame();
}
function tcStop() { if (tcPoll) { clearTimeout(tcPoll); clearInterval(tcPoll); tcPoll = null; } }
function tcBind(box) {
  // v193: the chat card frame only opens the Take Control screen —
  // clicks and typing happen there, full size.
  const img = box.querySelector("[data-tc-img]");
  if (img) img.onclick = () => openLive(true);
}
/* v68 (Ajju): the Muse-style in-app live browser. "Open in browser"
   opens THIS view INSIDE Julie — the agent's screen streaming live
   (frames the runner posts at every step, cursor visible), with Stop
   task + Take control at the bottom, exactly like Muse's browser.
   The provider page can still be opened externally from the header
   when a human tap is physically required there. */
let livePoll = null, liveCtl = false;
/* v96: the live-view step line. During an email-verification pause it
   shows a LIVE wait — what Julie is doing, how many Gmail checks she
   has run, when the last one ran, how long she has waited —
   recomputed on every 1.5s poll, so the line itself ticks (the Groq
   screenshot showed one frozen line for the whole wait). And when
   Julie cannot read Gmail at all (no token / missing scope), it says
   so honestly, with the one fix, instead of pretending to wait. */
function lvStepLine() {
  const j = window.__lvJob || {};
  const note = j.note || "";
  if (j.state !== "paused" || String(j.pauseReason || "email") !== "email") return note;
  const gs = window.__lvGmail || "";
  if (gs === "no-token" || gs === "needs-scope") return t("lvMailNoToken");
  if (gs === "api-not-enabled" || gs === "error") return t("gmailReadErr");
  let line = t("gmailWaitMail");
  const bits = [];
  if (j.mailTries) bits.push("check " + j.mailTries);
  if (j.mailFetchAt) { try { bits.push("last " + new Date(j.mailFetchAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false })); } catch {} }
  if (j.pausedAt) { const s = Math.max(0, Math.floor((Date.now() - j.pausedAt) / 1000)); bits.push(Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")); }
  if (bits.length) line += " · " + bits.join(" · ");
  return line;
}
function openLive(control) {
  let v = $("#liveView");
  if (!v) {
    v = document.createElement("div"); v.id = "liveView"; v.className = "liveview"; v.hidden = true;
    // v106 (UI element parity): the header IS the Muse status line
    // ("Working · <host>") — no separate product title before it, and
    // no Zoom button (an extra Muse doesn't have; the double-tap
    // gesture stays). The full page URL gets its own line under the
    // step line, like Muse's header block.
    // v193 (Ajju): Muse-simple — header, ONE instruction line, the
    // page filling the screen, and Stop / I did it / Hand back only.
    // No Type box, Enter, Tab, scroll buttons or Message bar: tapping
    // a page field focuses the hidden keyboard input below, so the
    // phone keyboard types straight into the page.
    v.innerHTML = `<div class="lv-head"><b data-lv-status></b><button class="lv-x" data-lv-close aria-label="Close">✕</button></div>` +
      `<div class="lv-sub" data-lv-step></div>` +
      `<div class="lv-stage"><img data-lv-img alt=""><div class="muted small" data-lv-wait>${esc(t("liveWaiting"))}</div></div>` +
      `<input class="lv-kbd" data-lv-text type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-hidden="true" tabindex="-1">` +
      `<div class="lv-bar"><button class="lv-btn danger" data-lv-stop>${esc(t("setupStop"))}</button><button class="lv-btn primary" data-lv-done>${esc(t("setupDidIt"))}</button><button class="lv-btn" data-lv-take>${esc(t("setupTake"))}</button></div>`;
    document.body.appendChild(v); bindLive(v);
  }
  v.hidden = false; liveCtl = !!control; syncLiveCtl(v); applyLvMini(); /* v54: the mini box always reflects the current pref at open time */ { const st = v.querySelector("[data-lv-status]"); if (st) st.textContent = "Opening\u2026"; }
  // v88 (H3): Muse-style header — status line "Working · <host>" /
  // "Completed · <host>" / "Paused · <host>" (+ "You control" while the
  // user drives) and the runner's current step under it.
  const fetchF = async () => { try { const d = await api("setup/tc"); const im = v.querySelector("[data-lv-img]"); const wt = v.querySelector("[data-lv-wait]"); if (d && d.ok && d.active && d.img && im) { tcSetFrame(im, d.img); if (wt) wt.hidden = true; } if (d && d.url) window.__lvUrl = d.url; const st = v.querySelector("[data-lv-status]"); if (st) { const host = String(window.__lvUrl || "").replace(/^https?:\/\//, "").split("/")[0]; const j = window.__lvJob || {}; const word = liveCtl ? "You control" : j.state === "done" ? "Completed" : j.state === "paused" ? "Paused" : (j.state === "failed" || j.state === "stopped") ? "Failed" : "Working"; st.textContent = host ? `${word} · ${host}` : word; } const sp = v.querySelector("[data-lv-step]"); if (sp) sp.textContent = lvStepLine(); const ue = v.querySelector("[data-lv-url]"); if (ue) ue.textContent = window.__lvUrl || ""; } catch {} };
  // v105: self-scheduling poll — 700ms while the user controls (frames
  // now arrive ~3fps runner-side), 1200ms while just watching. Was a
  // flat 1500ms setInterval.
  if (livePoll) { clearTimeout(livePoll); clearInterval(livePoll); livePoll = null; }
  const loop = async () => { await fetchF(); if (!v.hidden) livePoll = setTimeout(loop, liveCtl ? 500 : 1200); };
  loop();
}
function closeLive() { const v = $("#liveView"); if (v) v.hidden = true; if (livePoll) { clearTimeout(livePoll); clearInterval(livePoll); livePoll = null; } }
function syncLiveCtl(v) { const tk = v.querySelector("[data-lv-take]"); if (tk) { tk.classList.toggle("on", liveCtl); tk.textContent = liveCtl ? t("handBack") : t("setupTake"); } if (!liveCtl) { const kbd = v.querySelector("[data-lv-text]"); if (kbd && document.activeElement === kbd) kbd.blur(); } }
function bindLive(v) {
  const setLvStatus = txt => { const el = v.querySelector("[data-lv-status]"); if (el) el.textContent = txt; };
  v.querySelectorAll(".lv-btn, .lv-x").forEach(b => b.addEventListener("pointerdown", () => { b.classList.add("pressed"); setTimeout(() => b.classList.remove("pressed"), 300); }));
  v.querySelector("[data-lv-close]").onclick = () => { setLvStatus("Closing\u2026"); closeLive(); };
  v.querySelector("[data-lv-stop]").onclick = async () => { setLvStatus("Stopping\u2026"); await api("setup/stop", { method: "POST", json: {} }).catch(() => {}); closeLive(); pollSetup(); };
  v.querySelector("[data-lv-done]").onclick = async () => { setLvStatus("Continuing\u2026"); await api("setup/continue", { method: "POST", json: {} }).catch(() => {}); closeLive(); pollSetup(); };
  v.querySelector("[data-lv-take]").onclick = async () => { if (!liveCtl) { setLvStatus("Taking control\u2026"); await api("setup/pause", { method: "POST", json: { reason: "signin" } }).catch(() => {}); liveCtl = true; syncLiveCtl(v); pollSetup(); } else { /* v105: ONE-TAP hand-back — releasing control now actually resumes the job (setup/continue). Before, this only flipped a client flag and the job stayed paused until a separate "I did it" tap. */ setLvStatus("Handing back\u2026"); liveCtl = false; syncLiveCtl(v); await api("setup/continue", { method: "POST", json: {} }).catch(() => {}); pollSetup(); } };
  const img = v.querySelector("[data-lv-img]");
  /* v194 (smooth + no zoom): ONE pointer path for taps and swipes.
     A tap fires on pointerup the moment the finger lifts (no click
     delay, no double-tap zoom — touch-action:none on the frame and
     no dblclick handler anywhere). A swipe scrolls CONTINUOUSLY:
     movement accumulates and flushes at most every 70ms, so the
     page follows the finger instead of jumping once at touchend.
     A swipe never also fires a tap. */
  let lvPtr = null, lvScrollAcc = 0, lvScrollTimer = null;
  const lvFlushScroll = () => { lvScrollTimer = null; if (!lvScrollAcc) return; const dy = Math.max(-1600, Math.min(1600, Math.round(lvScrollAcc * 3))); lvScrollAcc = 0; tcSend({ type: "scroll", dy }); };
  img.addEventListener("pointerdown", e => { if (!liveCtl) return; lvPtr = { x: e.clientX, y: e.clientY, lastY: e.clientY, at: Date.now(), moved: false }; try { img.setPointerCapture(e.pointerId); } catch {} });
  img.addEventListener("pointermove", e => { if (!liveCtl || !lvPtr) return; const dy = lvPtr.lastY - e.clientY; lvPtr.lastY = e.clientY; if (Math.abs(e.clientY - lvPtr.y) > 10 || Math.abs(e.clientX - lvPtr.x) > 10) lvPtr.moved = true; if (lvPtr.moved && dy) { lvScrollAcc += dy; if (!lvScrollTimer) lvScrollTimer = setTimeout(lvFlushScroll, 70); } });
  img.addEventListener("pointerup", e => { if (!liveCtl || !lvPtr) return; const p0 = lvPtr; lvPtr = null; if (p0.moved) { lvFlushScroll(); return; } if (Date.now() - p0.at > 600) return; const p = tcImgPoint(img, e); if (!p) return; tcSend({ type: "click", x: p.x, y: p.y }); const kbd = v.querySelector("[data-lv-text]"); if (kbd) kbd.focus({ preventScroll: true }); });
  img.addEventListener("pointercancel", () => { lvPtr = null; });
  img.addEventListener("wheel", e => { if (!liveCtl) return; e.preventDefault(); tcSend({ type: "scroll", dy: Math.max(-1200, Math.min(1200, Math.round(e.deltaY * 2))) }); }, { passive: false });
  // v193: typing goes through the hidden keyboard input — tapping a
  // page field focuses it (above), the phone keyboard opens, and
  // tcWireTypeBox streams every keystroke into the page.
  const inp = v.querySelector("[data-lv-text]");
  if (inp) tcWireTypeBox(inp);
}
function applyLvMini() { const m = document.querySelector("[data-lv-mini]"); if (m) m.hidden = !S.lvMini; const cb = $("#setLvMini"); if (cb) cb.checked = !!S.lvMini; }
async function pollSetup() {
  if (setupPoll) clearTimeout(setupPoll);
  // 2026-12-14 (dummy stages 3-4: app order, no output in 1500s,
  // template fallback never reached): the 12-min server fallback only
  // fires when setup/status is polled, so this poll must not die
  // early. Fixes: a new poll supersedes the old (orphan pollers
  // stacked status calls -> state-store burn -> timeouts), a render
  // throw no longer kills scheduling, and 5 server failures back off
  // to the 5-min cap instead of stopping for good (quota-gentle:
  // ~1 call/5min, still inside the 25-min user window).
  const gen = ++setupPollGen;
  let fails = 0, tickBusy = false, stopped = false;
  const startedAt = Date.now();
  const stopSetupPoll = () => { stopped = true; if (gen === setupPollGen && setupPoll) { clearTimeout(setupPoll); setupPoll = null; } };
  const tick = async () => {
    if (stopped || gen !== setupPollGen || tickBusy) return; tickBusy = true;
    try { await tickBody(); } catch { fails++; } finally { tickBusy = false; }
    if (!stopped && gen === setupPollGen) setupPoll = setTimeout(tick, Math.min(10000 * Math.pow(2, fails), 300000));
  };
  const tickBody = async () => {
    // v39: the poll itself must never die silently. 30 min with no
    // terminal state means the run is stalled — show that + Retry in the
    // box (and in chat) instead of leaving "Setup running…" on screen.
    // v95 (DO-burn): 10s, not 5s — each status poll costs the Worker ~7
    // Durable Object requests even after the v95 batching; halving the
    // poll rate halves that burn, and setup progress does not need
    // 5-second freshness. Cap stays 30 min (180 tries at 10s).
    if (Date.now() - startedAt > 30 * 60000) { stopSetupPoll(); setupShowStalled(); return; } // 30 min
    let d = null;
    try { const a = await api("agent/status", { primary: true }); if (a && a.ok && agentNeedsCard(a.agent)) { fails = 0; renderSetupBox({ agent: a.agent }); if (!a.agent.active) { stopSetupPoll(); setLive("setup", ""); } return; } } catch {}
    try { d = await api("setup/status", { primary: true }); } catch (e) { fails++; return; } // v227 primary-only: job lives on primary, pool answer buried it
    if (!d || !d.ok) return;
    fails = 0;
    if (Array.isArray(d.autoLog)) { lastAutoLog = d.autoLog; renderAutoLog(); }
    // v235: live steps/failures on the Setup screen too (poll used to
    // update only the chat box — Setup screen froze until reopened).
    if (cur === "setup") {
      const slEl = $("#setupStepsList"); if (slEl) slEl.innerHTML = (Array.isArray(d.steps) ? d.steps : []).map(setupStepLabel).join("");
      const prEl = $("#setupProgressBox"); if (prEl) prEl.innerHTML = setupProgressHtml(d.progress);
      const card = $("#setupStateCard"); if (card && (d.active || d.state === "running")) card.hidden = false;
    }
    // v40: keep the Setup-screen Gmail card live while polling (it hides
    // itself once gmail.state turns "ok" or the run finishes).
    if (cur === "setup") renderGmailConsentCard(d);
    // v38 shape carries d.state ("done"/"running"/"paused"/"failed"); pre-v38
    // shape carries d.finished. Either way, a finished run ends polling.
    // v39: "stalled" is terminal too.
    const state = String(d.state || (d.finished && d.finished.state) || "").toLowerCase();
    if (!d.active && !agentNeedsCard(d.agent) && (state === "done" || state === "failed" || state === "stalled" || d.finished)) {
      stopSetupPoll(); setLive("setup", "");
      if (state === "done") {
        // R48: done means the mini-box closes and chat is ready — one plain line.
        if (setupBoxEl && document.body.contains(setupBoxEl)) { setupBoxEl.remove(); setupBoxEl = null; }
        setupPause = null;
        const fdone = d.finished || {};
        feedSetupOnce("done|" + (fdone.at || fdone.finishedAt || "") + "|" + (fdone.done || []).length, t("setupDoneMsg"));
        return;
      }
      // v24: the setup ended — show the final state (done/failed) as a chat
      // message so it survives redraws, instead of the box just vanishing.
      if (d.finished && setupBoxEl && document.body.contains(setupBoxEl)) {
        const f = d.finished;
        const doneKeys = (f.done || []).filter(id => d.keys && d.keys[id]);
        const stalled = state === "stalled" || f.state === "stalled";
        const title = stalled ? t("setupStalled") : t("setupFailed");
        // v50 (X2): the feed + final box show COUNTS, never a provider-name
        // list — the full per-provider state lives on the Setup screen only.
        const line = f.state === "done"
          ? `${t("setupDone")} — ${doneKeys.length} ✓`
          : `${title} — ${doneKeys.length} ✓${f.note ? " · " + f.note : ""}`;
        setupBoxEl.innerHTML = `<b>${esc(title)}</b><div>${esc(line)}</div><div class="act"><button class="pill" data-a="retry">${esc(t("setupRetry"))}</button></div>`;
        setupBoxEl.querySelector('[data-a="retry"]').onclick = () => startOneTapSetup();
        feedSetupOnce(state + "|" + (f.at || f.finishedAt || "") + "|" + (f.done || []).length, line);
        setupBoxEl = null;
      }
      return;
    }
    // v106 (parity sweep): "not-started" is an IDLE state, not a run —
    // the Worker returns it for every user who has not begun setup
    // (no chain, no finished record). It used to fall through to
    // renderSetupBox, whose title maps every unknown state to
    // "Setup running…": a phantom running box (with browser pills) and
    // a "Setup running…" logo pill in a chat where nothing is running.
    // Idle means: no box, no pill, stop polling. An active or
    // not-yet-reported browse still renders its card below.
    if (state === "not-started" && !d.active && !d.current && !(d.browse && (d.browse.active || !d.browse.reported)) && !agentNeedsCard(d.agent)) {
      stopSetupPoll(); setLive("setup", "");
      if (setupBoxEl && document.body.contains(setupBoxEl)) { setupBoxEl.remove(); setupBoxEl = null; }
      return;
    }
    // v39 (D4): a stalled run is terminal until the user retries — stop
    // polling and show the stalled box (with Retry) instead of "running"
    // forever. Paused runs keep polling: they wait on the user's one tap.
    // 2026-12-14: a stalled SETUP chain must not kill polling for a
    // live/unreported agent (or browse) job riding the same status —
    // that orphaned app orders whose fallback needs a later poll.
    if ((state === "stalled" || d.stalled) && !agentNeedsCard(d.agent) && !(d.browse && d.browse.active)) {
      stopSetupPoll();
      renderSetupBox(d);
      return;
    }
    // v101: a terminal browse the user hasn't been told about yet gets
    // its final card rendered once, then polling stops (chat also
    // reports it on the next message via the Worker's record).
    if (d.browse && !d.browse.active && !d.browse.reported && ["done", "failed", "stopped"].includes(String(d.browse.state || "").toLowerCase()) && !agentNeedsCard(d.agent) && !(d.current && (d.current.state === "running" || d.current.state === "paused"))) {
      renderSetupBox(d);
      stopSetupPoll(); setLive("setup", "");
      return;
    }
    if (d.agent && !d.agent.active && agentNeedsCard(d.agent) && !(d.current && (d.current.state === "running" || d.current.state === "paused"))) { renderSetupBox(d); stopSetupPoll(); setLive("setup", ""); return; }
    if (d.active || d.steps || d.current || (d.browse && (d.browse.active || !d.browse.reported)) || agentNeedsCard(d.agent)) renderSetupBox(d);
  };
  tick(); // v156: self-scheduling with backoff (was a flat 10s interval)
}
/* v39: app-side backstop when polling itself times out with no terminal
   state from the server — render the box as stalled with Retry, and say
   so in chat. (The server watchdog normally fires first, at 10 min.) */
function setupShowStalled() {
  setLive("setup", "");
  if (setupBoxEl && document.body.contains(setupBoxEl)) {
    setupBoxEl.innerHTML = `<b>${esc(t("setupStalled"))}</b><div>${esc(t("setupStalled"))}</div><div class="act"><button class="pill" data-a="retry">${esc(t("setupRetry"))}</button></div>`;
    setupBoxEl.querySelector('[data-a="retry"]').onclick = () => startOneTapSetup();
    setupBoxEl = null;
  }
  feedSetupOnce("stalled|" + Date.now().toString().slice(0, 7), t("setupStalled"));
}
$("#oneTapBtn").onclick = () => startOneTapSetup();
$("#serverSetupBtn")?.addEventListener("click", () => startServerSetup());
syncOneTapBtn(); // v39: disabled until the permission box is ticked
const input = $("#input");
function autoGrow() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 140) + "px"; }
function updateBtn() { $("#chatSend").disabled = !input.value.trim() && !pendingVideo && !pendingFile && !pendingPlugin; }
$("#chatSend").onclick = () => send(input.value);
input.addEventListener("input", () => { autoGrow(); updateBtn(); });
input.addEventListener("compositionstart", () => { composerComposing = true; });
input.addEventListener("compositionend", () => { composerComposing = false; });
input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); send(input.value); } });
$("#composer").onsubmit = e => { e.preventDefault(); send(input.value); };

/* v179 composer add menu (Ajju 2026-12-05): the composer [+] opens
   Gallery / Videos / Images / Files / Plugins. The top-bar [+] still
   opens a new chat tab — this menu belongs to the composer only. */
const PICK_ACCEPT = { gallery: "image/*,video/*", videos: "video/*", images: "image/*", files: "" };
let pickKind = "gallery";
function closeAddMenus() { const m = $("#addMenu"), pm = $("#pluginMenu"); if (m) m.hidden = true; if (pm) pm.hidden = true; const a = $("#attach"); if (a) a.setAttribute("aria-expanded", "false"); document.body.classList.remove("add-open"); }
$("#attach").onclick = () => { const m = $("#addMenu"); if (!m) { $("#file").click(); return; } const open = m.hidden; closeAddMenus(); m.hidden = !open; $("#attach").setAttribute("aria-expanded", open ? "true" : "false"); if (open) { document.body.classList.add("add-open"); const msgs = $("#msgs"); if (msgs) msgs.scrollTop = msgs.scrollHeight; } };
$$("#addMenu [data-add]").forEach(b => b.onclick = () => {
  const k = b.dataset.add;
  if (k === "plugins") { $("#addMenu").hidden = true; openPluginMenu(); return; }
  pickKind = k; closeAddMenus();
  const fi = $("#file"); fi.accept = PICK_ACCEPT[k] || ""; fi.click();
});
document.addEventListener("click", e => { if (!e.target.closest(".composer-wrap")) closeAddMenus(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeAddMenus(); });
let pluginCache = null;
async function openPluginMenu() {
  const pm = $("#pluginMenu"), list = $("#pluginList"); if (!pm || !list) return;
  pm.hidden = false;
  if (!pluginCache) {
    try { const d = await api("plugins"); if (d && d.ok && Array.isArray(d.plugins)) pluginCache = d.plugins; } catch {}
    if (!pluginCache) pluginCache = [
      ...Object.entries(SK_STYLE_CATALOG).map(([code, c]) => ({ id: "style:" + code, label: c.name || code, group: "styles" })),
      { id: "tool:transcribe", label: "Transcribe", group: "voice" },
      { id: "tool:dub_video", label: "Dub video", group: "voice" },
      { id: "tool:narrate_longform", label: "Narrate", group: "voice" },
      { id: "tool:voice_clone_speak", label: "Voice clone", group: "voice" },
      { id: "tool:voice_presets", label: "Voice presets", group: "voice" },
      { id: "tool:voice_gallery", label: "Voice gallery", group: "voice" },
    ];
  }
  const grp = g => pluginCache.filter(p => p.group === g);
  const row = p => `<button type="button" class="add-item" data-plugin="${esc(p.id)}"><span>${esc(p.label)}</span></button>`;
  list.innerHTML = `<div class="plugin-head">${esc(t("pluginStyles"))}</div>` + grp("styles").map(row).join("") + `<div class="plugin-head">${esc(t("pluginVoice"))}</div>` + grp("voice").map(row).join("");
  list.querySelectorAll("[data-plugin]").forEach(b => b.onclick = () => {
    const p = pluginCache.find(x => x.id === b.dataset.plugin); if (!p) return;
    pendingPlugin = { id: p.id, label: p.label };
    closeAddMenus(); showChip(); updateBtn();
    if (!input.value.trim()) { input.value = p.label + ": "; autoGrow(); updateBtn(); }
    input.focus();
  });
}

/* image + video attach (R40: a video stages in chat, then rides with the message) */
$("#file").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f || busy) return;
  const isImg = f.type && f.type.startsWith("image/");
  const isVid = f.type && f.type.startsWith("video/");
  if (!isImg && !isVid) {
    // Files: stage the file itself; it rides with the message as
    // [[FILE: id]] — never misrouted through the image path.
    if (f.size > 16 * 1048576) { toast(t("tooBig"), true); return; }
    busy = true; typing(true);
    try {
      const fd = new FormData(); fd.append("file", f, f.name);
      const d = await xhrUpload("file/stage", fd, () => {});
      if (d.ok && d.staged) { pendingFile = { id: d.staged, name: d.name || f.name }; showChip(); updateBtn(); }
      else toast(d.error || t("netErr"), true);
    } catch (x) { if (x.message !== "login") toast(t("netErr"), true); }
    typing(false); busy = false; return;
  }
  if (f.type && f.type.startsWith("video/")) {
    if (f.size > 24 * 1048576) { toast(t("tooBig"), true); return; }
    busy = true; typing(true);
    try {
      const fd = new FormData(); fd.append("stage", "1"); fd.append("video", f, f.name);
      const d = await xhrUpload("edit", fd, () => {});
      if (d.ok && d.staged) { pendingVideo = { job: d.staged, name: f.name, url: URL.createObjectURL(f) }; vidPut(d.staged, f); probeDur(pendingVideo); showChip(); updateBtn(); }
      else toast(d.error || t("netErr"), true);
    } catch (x) { if (x.message !== "login") toast(t("netErr"), true); }
    typing(false); busy = false; return;
  }
  const small = await shrink(f); const url = URL.createObjectURL(small);
  const q = input.value.trim(); input.value = ""; autoGrow(); updateBtn();
  busy = true; bubble("user", q, { img: url }); typing(true);
  const fd = new FormData(); fd.append("image", small, "image.jpg"); fd.append("lang", S.lang); if (q) fd.append("q", q);
  try { const d = await api("image", { method: "POST", form: fd }); typing(false); bubble("bot", d.reply || d.error || t("netErr")); if (S.vf) speak(d.reply || ""); }
  catch (er) { typing(false); if (er.message !== "login") bubble("sys", t("netErr")); }
  busy = false; saveChat();
};
function shrink(file) {
  return new Promise(res => {
    const img = new Image(); img.onload = () => {
      const m = 1600, k = Math.min(1, m / Math.max(img.width, img.height)); const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => res(b || file), "image/jpeg", 0.85);
    }; img.onerror = () => res(file); img.src = URL.createObjectURL(file);
  });
}

/* ---------- push-to-talk recorder (chat mic + orb fallback) ---------- */
let rec, chunks = [], recStart = 0, recTimer, stream, recTarget = "chat";
function pickMime() { for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (window.MediaRecorder && MediaRecorder.isTypeSupported?.(m)) return m; return ""; }
async function startRec(btn, target) {
  if (busy) return; recTarget = target;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast(t("noRec"), true);
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return toast(t("micDenied"), true); }
  if (!btn.pressed) { stream.getTracks().forEach(x => x.stop()); return; }
  speechSynthesis?.cancel(); vaPause();
  const mime = pickMime(); rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = onRecStop; rec.start(); recStart = Date.now();
  btn.classList.add("recording"); if (target === "chat") $("#recBar").hidden = false; else setVState("listen");
  navigator.vibrate?.(15);
  recTimer = setInterval(() => { const s = Math.floor((Date.now() - recStart) / 1000); $("#recTime").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; if (s >= 120) stopRec(btn); }, 250);
}
function stopRec(btn) { clearInterval(recTimer); btn.classList.remove("recording"); $("#recBar").hidden = true; $("#recTime").textContent = "0:00"; if (rec && rec.state !== "inactive") rec.stop(); }
let lastRecStopAt = 0;
async function onRecStop() {
  lastRecStopAt = Date.now();
  stream?.getTracks().forEach(x => x.stop());
  const dur = Date.now() - recStart;
  if (dur < 600) { toast(t("holdMic"), true); if (recTarget !== "chat") setVState(vaIdleState()); return; }
  const type = rec.mimeType || "audio/webm"; const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
  const blob = new Blob(chunks, { type });
  const fd = new FormData(); fd.append("audio", blob, "voice." + ext); fd.append("lang", S.lang); fd.append("assist", "1"); fd.append("tz", tz); fd.append("voiceId", S.voiceId);
  if (coords) { fd.append("lat", coords.lat); fd.append("lon", coords.lon); }
  busy = true;
  if (recTarget === "chat") {
    const me = bubble("user", "🎙️ …"); typing(true);
    try {
      const d = await api("voice", { method: "POST", form: fd });
      if (d.heard) { me.innerHTML = `<span class="heard" aria-hidden="true">🎙️</span>` + linkify(d.heard); const p = await runAction(d.action, true); typing(false); const hShown = (d.reply || d.error || "") + (p.say ? "\n" + p.say : ""); let hBel = null; voiceAllowForButtons(p.buttons, hShown, () => hBel && document.body.contains(hBel), !(S.voice || S.vf)); hBel = bubble("bot", hShown, { buttons: p.buttons, ...(d.image ? { img: d.image } : {}) }); if (S.voice || S.vf) speak((d.reply || "") + " " + (p.say || "")); if (d.video_started) toast(t("started")); }
      else { typing(false); me.remove(); bubble("sys", d.error || t("netErr")); }
    } catch (e) { typing(false); me.remove(); if (e.message !== "login") bubble("sys", t("netErr")); }
    busy = false; saveChat();
  } else {
    setVState("think");
    try { const d = await api("voice", { method: "POST", form: fd }); busy = false; if (d.heard) await vaShow(d.heard, d); else { $("#vReply").textContent = d.error || t("netErr"); speak(d.error || t("netErr")); setVState(vaIdleState()); } }
    catch (e) { busy = false; $("#vReply").textContent = t("netErr"); setVState(vaIdleState()); } // v177: was a silent dead-end
  }
}
function holdable(btn, target, isSendable) {
  btn.addEventListener("pointerdown", e => { if (isSendable && btn.classList.contains("send")) return; if (target === "voice" && SR) return; e.preventDefault(); btn.pressed = true; btn.setPointerCapture?.(e.pointerId); startRec(btn, target); });
  const up = () => { if (!btn.pressed) return; btn.pressed = false; if (rec && rec.state === "recording") stopRec(btn); };
  btn.addEventListener("pointerup", up); btn.addEventListener("pointercancel", up);
  btn.addEventListener("contextmenu", e => e.preventDefault());
}
const micBtn = $("#micSend");
holdable(micBtn, "chat", false); // R32: mic stays mic — sending is #chatSend's job now
// keyboard / screen-reader double-tap on the chat mic: start voice assistant listening instead of hold
micBtn.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && micBtn.classList.contains("mic")) { e.preventDefault(); go("voice"); setTimeout(() => vaOnce(), 300); } });

/* ---------- "Hey Julie" voice assistant ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
/* v53: primary wake name is Julie; Divya variants kept as legacy aliases so
   long-time users saying "hey divya" still wake her. */
const WAKE = /\b(?:hey|hi|hay|he|ok|okay|ఓకే|హే|హాయ్)[\s,]*(?:julie|juliee|joolie|juli|జూలీ|divya|diviya|divyaa|dhivya|divia|దివ్య|దివ్యా)\b|(?:హే|హాయ్)\s*(?:జూలీ|దివ్యా?)/i;
const VA = { on: false, state: "idle", r: null, cmdTimer: 0, once: false, followUp: false, interim: "", errShown: false, errStreak: 0, cmdSeq: 0, userStopped: false };
function setVState(s) {
  VA.state = s; const o = $("#orb"); if (o) o.dataset.state = s;
  const txt = { idle: SR ? "" : t("vNoSR"), wake: t("vWake"), listen: t("vListen"), think: t("vThink"), speak: t("vSpeak"), making: t("voiceMaking") }[s] || ""; // v192: idle shows no second "Tap to talk" — the hero already says it
  $("#vState").textContent = txt; const wd = $("#wakeDot"); if (wd) wd.hidden = !(VA.on && s === "wake");
  const sb = $("#vStopBtn"); if (sb) sb.hidden = !(s === "listen" || s === "think" || s === "speak" || s === "making"); // v177: stop control while live
}
const vaIdleState = () => VA.on ? "wake" : "idle";
function vaKill() { if (VA.r) { VA.r.onend = null; VA.r.onresult = null; VA.r.onerror = null; try { VA.r.abort(); } catch {} VA.r = null; } clearTimeout(VA.cmdTimer); }
/* v177: every voice failure is shown in plain words on the voice screen —
   the old code swallowed all recognition errors except mic-denied, so a
   tap that failed looked like a dead app. Fatal = mic permission: wake
   listening stops too. */
function vaFail(key, fatal) {
  VA.errShown = true; vaKill();
  $("#vReply").textContent = t(key);
  if (fatal) { VA.on = false; store.set("wake", false); const wt = $("#wakeToggle"); if (wt) wt.checked = false; setVState("idle"); }
  else if (VA.on) vaListen("wake"); // error stays on screen; wake listening really resumes
  else setVState("idle");
}
function vaListen(mode) {
  if (VAllow.active) return; // v202: a voice-allow owns the mic while it listens — never run two recognizers
  if (!SR || document.hidden || $("#main").hidden) return;
  vaKill(); const r = new SR(); VA.r = r; VA.interim = ""; VA.errShown = false;
  // v177: tap-to-talk is single-shot (continuous=true ends instantly on
  // many Android Chromes and looped silently); wake mode stays continuous.
  r.lang = srLang(); r.continuous = mode === "wake"; r.interimResults = true; r.maxAlternatives = 1;
  setVState(mode);
  if (mode === "listen") VA.cmdTimer = setTimeout(() => { if (VA.state === "listen") { vaKill(); VA.followUp = false; if (VA.interim.length > 1) return vaCommand(VA.interim); $("#vReply").textContent = t("vErrNoSpeech"); if (VA.on) vaListen("wake"); else setVState("idle"); } }, VA.followUp ? 7000 : 9000);
  r.onresult = e => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i], txt = res[0].transcript.trim();
      if (VA.state === "wake") {
        const m = txt.match(WAKE);
        if (m) { const after = txt.slice(m.index + m[0].length).replace(/^[\s,.!]+/, ""); chime(); if (res.isFinal && after.length > 1) return vaCommand(after); setVState("listen"); clearTimeout(VA.cmdTimer); VA.cmdTimer = setTimeout(() => { if (VA.state === "listen") setVState("wake"); }, 8000); $("#vHeard").textContent = after; }
      } else if (VA.state === "listen") {
        const clean = txt.replace(WAKE, "").replace(/^[\s,.!]+/, "");
        VA.interim = clean; VA.errStreak = 0;
        $("#vHeard").textContent = clean;
        if (res.isFinal && clean.length > 1) return vaCommand(clean);
      }
    }
  };
  r.onerror = e => {
    const key = srErrorKey(e.error); if (!key) return; // aborted = our own stop
    if (mode === "listen") return vaFail(key, key === "micDenied");
    VA.errStreak++; // wake mode: retry quietly twice, then say why and stop
    if (key === "micDenied" || VA.errStreak >= 3) vaFail(key, true);
  };
  r.onend = () => {
    if (VA.r !== r) return; VA.r = null; if (document.hidden) return;
    if (VA.state === "wake" && VA.on) { if (VA.errStreak < 3) setTimeout(() => VA.on && VA.state === "wake" && !VA.r && vaListen("wake"), 300); return; }
    if (VA.state === "listen") { // single-shot ended: submit interim, else say so plainly
      if (VA.interim.length > 1) return vaCommand(VA.interim);
      if (!VA.errShown) vaFail("vErrNoSpeech");
    }
  };
  try { r.start(); } catch { vaFail("vErrGeneric", mode === "wake"); }
}
async function vaCommand(text) {
  vaKill(); VA.followUp = false; VA.userStopped = false; const seq = ++VA.cmdSeq;
  setVState("think"); $("#vHeard").textContent = "“" + text + "”"; $("#vReply").textContent = ""; $("#vActions").innerHTML = "";
  if (cur !== "voice") go("voice");
  try { const d = await assist(text); if (seq !== VA.cmdSeq) return; await vaShow(text, d); } // Stop during think cancels the pending reply
  catch (e) { if (seq !== VA.cmdSeq) return; $("#vReply").textContent = t("netErr"); await speak(t("netErr")); vaAfter(); }
}
async function vaShow(heard, d) {
  if (VA.userStopped) { VA.userStopped = false; return; } // stopped while thinking — do not speak over the stop
  $("#vHeard").textContent = "“" + heard + "”";
  { const wrap = $("#voiceRecentWrap"), rl = $("#voiceRecentList"); if (wrap && rl && heard) { wrap.hidden = false; const row = document.createElement("div"); row.className = "row"; row.innerHTML = `<div class="prov"><div class="pi" aria-hidden="true">▶</div><div class="pt"><b></b><span class="muted small"></span></div></div><span class="pill ok"></span>`; row.querySelector("b").textContent = "“" + heard + "”"; row.querySelector(".muted").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); row.querySelector(".pill").textContent = t("doneT"); rl.prepend(row); while (rl.children.length > 3) rl.lastChild.remove(); } }
  const p = await runAction(d.action, true); const reply = (d.reply || d.error || t("netErr")) + (p.say ? " " + p.say : "");
  $("#vReply").textContent = reply; $("#vActions").innerHTML = ""; renderButtons($("#vActions"), p.buttons);
  if (d.video_started) toast(t("started"));
  setVState("speak"); await speak(reply); vaAfter();
}
function vaAfter() { if (VA.userStopped) { VA.userStopped = false; return; } if (document.hidden) { setVState(vaIdleState()); return; } if (S.vf && SR) { VA.followUp = true; chime(); vaListen("listen"); } else if (VA.on) vaListen("wake"); else setVState("idle"); }
function vaOnce() {
  if (!SR) { $("#vReply").textContent = t("vNoSR"); toastPlain(t("vNoSR")); const ti = $("#vTextInput"); if (ti) ti.focus(); return; } // v177: clear fallback + text input, never a silent tap
  VA.userStopped = false; speechSynthesis?.cancel(); chime(); $("#vReply").textContent = ""; $("#vHeard").textContent = ""; $("#vActions").innerHTML = ""; vaListen("listen");
}
function vaStopTalk() { // v177: stop control — ends listening and speaking at once
  VA.cmdSeq++; VA.userStopped = true; vaKill(); VA.followUp = false; VA.interim = "";
  try { speechSynthesis?.cancel(); } catch {}
  if (sampleAudio) { try { sampleAudio.pause(); } catch {} }
  setVState(vaIdleState()); if (VA.on) vaListen("wake");
}
function vaStart() { if (!SR) { $("#vReply").textContent = t("vNoSR"); toastPlain(t("vNoSR")); setVState("idle"); return; } VA.errStreak = 0; VA.on = true; store.set("wake", true); $("#wakeToggle").checked = true; if (VA.state !== "listen" && VA.state !== "think" && VA.state !== "speak") vaListen("wake"); }
function vaStop() { VA.on = false; store.set("wake", false); $("#wakeToggle").checked = false; vaKill(); setVState("idle"); }
function vaPause() { vaKill(); }
$("#wakeToggle").onchange = e => e.target.checked ? vaStart() : vaStop();
$("#orbBtn").addEventListener("click", () => {
  if (Date.now() - lastRecStopAt < 800) return; // the click after a hold-record release is not a new tap
  if (VA.state === "listen" || VA.state === "speak" || VA.state === "think" || VA.state === "making") return vaStopTalk();
  vaOnce(); // v177: no-SR tap now explains itself (was: silent return)
});
$("#vStopBtn") && ($("#vStopBtn").onclick = () => vaStopTalk());
$("#vTextForm") && ($("#vTextForm").onsubmit = e => { e.preventDefault(); const ti = $("#vTextInput"); const text = (ti.value || "").trim(); if (!text) return; ti.value = ""; vaCommand(text); });
holdable($("#orbBtn"), "voice", false);
$("#avatarBtn").onclick = () => go("profile");
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { vaKill(); if (VA.state !== "idle") setVState(vaIdleState()); }
  else if (S.token && !$("#main").hidden) { if (VA.on) vaListen("wake"); if (cur === "connect" || cur === "setup") loadConnect(); }
});

/* ---------- templates: visual cards (R25) — same palette as video-kit/render.py ---------- */
/* R47: template cards removed — Julie chooses the aesthetic itself, the user
   never picks a template. (TEMPLATES_UI / renderTplCards deleted.) */

/* ---------- video history (R22) ---------- */
async function watchJob(job) {
  try {
    const r = await apiFetch("result?job=" + job, { headers: { authorization: "Bearer " + S.token } }, true) /* v220: primary token, primary doors only */;
    if (!r.ok) { toast(t("netErr"), true); return; }
    const url = URL.createObjectURL(await r.blob()); const a = document.createElement("a"); a.href = url; a.download = `julie-edit-${job}.mp4`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { toast(t("netErr"), true); }
}
/* v158 My activity: lecture rooms sit beside videos; Download makes a
   captioned MP4 on demand (server render), progress shown honestly. */
let actLectures = [], actPollT = null;
const lecAutoDl = new Set();
async function makeLectureVideo(L, opts) {
  if (!L || !L.visual) return;
  lecAutoDl.add(L.id);
  try {
    /* v168: video ratio = the ratio the user asked for, else how
       the phone is rotated right now (landscape 16:9, portrait 9:16). */
    const ratio = (L.visual && (L.visual.ratio === "16:9" || L.visual.ratio === "9:16")) ? L.visual.ratio : (window.innerWidth > window.innerHeight ? "16:9" : "9:16");
    /* v169 (Ajju 2026-12-05): the lecture VIDEO is made on
       request with the caption style + position the user picked
       (and topic-matched BGM when asked) — the room itself
       stays caption-free, live explanation only. */
    const o = opts || {};
    const r = await api("lecture/render", { method: "POST", json: { lec: L.id, lecture: L.visual, ratio, captionStyle: o.captionStyle || "karaoke", captionPos: o.captionPos || "bottom", bgm: !!o.bgm, voiceId: S.voiceId } });
    if (r && r.ok) { loadVideos(); return; }
    lecAutoDl.delete(L.id);
    announce((r && r.error) || t("lecFail"));
  } catch { lecAutoDl.delete(L.id); announce(t("lecFail")); }
}
async function loadVideos() {
  const el = $("#histList"); if (!el) return;
  try {
    const d = await api("videos");
    if (!d.ok) return;
    const list = (d.videos || []).filter(v => v.kind !== "lecture"); /* v158: lecture renders live under their lecture card, not as video N */
    const lecs = d.lectures || [];
    actLectures = lecs;
    $("#histEmpty").hidden = (list.length + lecs.length) > 0;
    const vidHtml = list.map(v => {
      const st = v.state === "done" ? t("histDone") : v.state === "failed" ? t("histFail") : t("histEditing");
      const posted = [v.yt ? "YouTube ✓" : "", v.ig ? "Instagram ✓" : ""].filter(Boolean).join(" · ");
      const date = v.at ? new Date(v.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
      const meta = [esc(v.kind || ""), esc(v.length || ""), date, st].filter(x => x).join(" · ");
      return `<div class="card hist-item"><div class="hist-num">video ${v.n}</div><b>${esc(v.title || v.topic || "")}</b>
        <div class="muted small">${meta}${posted ? " · " + posted : ""}</div>
        <div class="row">${v.has_result ? `<button class="btn secondary" data-watch="${v.job}">${t("histWatch")}</button>` : ""}<button class="btn" data-up="${v.n}">${t("histUpload")}</button></div>
        ${v.yt ? `<div class="muted small"><a href="${v.yt.url}" target="_blank" rel="noopener">${v.yt.url}</a></div>` : ""}${v.ig ? `<div class="muted small"><a href="${v.ig.url}" target="_blank" rel="noopener">${v.ig.url}</a></div>` : ""}</div>`;
    }).join("");
    const lecHtml = lecs.map((L, i) => {
      const r = L.render || null;
      const making = r && (r.state === "editing" || r.state === "running" || r.state === "queued");
      const meta = [esc(L.model || ""), t("lecSteps", L.steps || 0)].filter(x => x).join(" · ");
      let dl;
      if (r && r.has_result) dl = `<button class="btn secondary" data-lec-dl="${esc(r.job)}">${t("lecDownload")}</button>`;
      else if (making) dl = `<button class="btn secondary" data-lec-make="${i}" disabled>${t("lecMaking")}${r.pct ? " " + r.pct + "%" : ""}</button>`;
      else if (r && r.state === "failed") dl = `<button class="btn secondary" data-lec-make="${i}">${t("lecFail")}</button>`;
      else dl = `<button class="btn secondary" data-lec-make="${i}">${t("lecDownload")}</button>`;
      /* v169: caption-style picker — shown when the user asks
         for the lecture as a video; pick a trending style and
         where captions sit, preview, adjust, then make it. */
      const capStyles = [["karaoke", t("lecCapKaraoke")], ["boldpop", t("lecCapBold")], ["minimal", t("lecCapMinimal")], ["marker", t("lecCapMarker")], ["typewriter", t("lecCapType")]];
      const capPos = [["bottom", t("lecPosBottom")], ["top", t("lecPosTop")], ["center", t("lecPosCenter")]];
      const picker = `<div class="lec-picker" data-lec-picker="${i}" hidden>
        <div class="muted small">${t("lecCapStyleT")}</div>
        <div class="row lec-chips">${capStyles.map(([v2, n2], k) => `<button class="btn secondary lec-chip${k === 0 ? " on" : ""}" data-cap-style="${v2}">${n2}</button>`).join("")}</div>
        <div class="muted small">${t("lecCapPosT")}</div>
        <div class="row lec-chips">${capPos.map(([v2, n2], k) => `<button class="btn secondary lec-chip${k === 0 ? " on" : ""}" data-cap-pos="${v2}">${n2}</button>`).join("")}</div>
        <div class="lec-cap-preview cap-karaoke pos-bottom">${t("lecCapPreview")}</div>
        <label class="lec-bgm"><input type="checkbox" data-lec-bgm> ${t("lecBgmT")}</label>
        <div class="row"><button class="btn" data-lec-makevideo="${i}">${t("lecMakeVideo")}</button></div>
      </div>`;
      return `<div class="card hist-item"><div class="hist-num">lecture</div><b>${esc(L.title || "")}</b>
        <div class="muted small">${meta}</div>
        <div class="row"><button class="btn" data-lec-open="${i}">${t("lecOpen")}</button>${dl}</div>${picker}</div>`;
    }).join("");
    el.innerHTML = (list.length ? `<h3 class="surf-h">${t("actSecVideos")}</h3>` + vidHtml : "") + (lecs.length ? `<h3 class="surf-h">${t("actSecLectures")}</h3>` + lecHtml : "");
    el.querySelectorAll("[data-watch]").forEach(b => b.onclick = () => watchJob(b.dataset.watch));
    el.querySelectorAll("[data-up]").forEach(b => b.onclick = () => { go("chat"); setTimeout(() => send(`upload video ${b.dataset.up} to YouTube and Instagram`), 300); });
    el.querySelectorAll("[data-lec-open]").forEach(b => b.onclick = () => { const L = actLectures[+b.dataset.lecOpen]; if (L && L.visual) openLectureRoom(L.visual, null); });
    el.querySelectorAll("[data-lec-dl]").forEach(b => b.onclick = () => watchJob(b.dataset.lecDl));
    el.querySelectorAll("[data-lec-make]").forEach(b => b.onclick = () => {
      /* v169: asking for the video first opens the caption
         picker — style + position + BGM are the user's pick. */
      const p = el.querySelector(`[data-lec-picker="${b.dataset.lecMake}"]`);
      if (p) { p.hidden = !p.hidden; return; }
      makeLectureVideo(actLectures[+b.dataset.lecMake]);
    });
    el.querySelectorAll(".lec-picker").forEach(p => {
      const prev = p.querySelector(".lec-cap-preview");
      const syncPrev = () => {
        const st2 = (p.querySelector("[data-cap-style].on") || {}).dataset?.capStyle || "karaoke";
        const ps2 = (p.querySelector("[data-cap-pos].on") || {}).dataset?.capPos || "bottom";
        if (prev) prev.className = `lec-cap-preview cap-${st2} pos-${ps2}`;
      };
      p.querySelectorAll("[data-cap-style]").forEach(c => c.onclick = () => { p.querySelectorAll("[data-cap-style]").forEach(x => x.classList.remove("on")); c.classList.add("on"); syncPrev(); });
      p.querySelectorAll("[data-cap-pos]").forEach(c => c.onclick = () => { p.querySelectorAll("[data-cap-pos]").forEach(x => x.classList.remove("on")); c.classList.add("on"); syncPrev(); });
    });
    el.querySelectorAll("[data-lec-makevideo]").forEach(b => b.onclick = () => {
      const p = el.querySelector(`[data-lec-picker="${b.dataset.lecMakevideo}"]`);
      const opts = {
        captionStyle: (p && p.querySelector("[data-cap-style].on") || {}).dataset?.capStyle || "karaoke",
        captionPos: (p && p.querySelector("[data-cap-pos].on") || {}).dataset?.capPos || "bottom",
        bgm: !!(p && p.querySelector("[data-lec-bgm]") && p.querySelector("[data-lec-bgm]").checked),
      };
      makeLectureVideo(actLectures[+b.dataset.lecMakevideo], opts);
    });
    /* v158: while a lecture video is being made, refresh honestly every 8s;
       when one the user just asked for lands, download it once. */
    clearTimeout(actPollT);
    const stillMaking = lecs.some(L => L.render && ["editing", "running", "queued"].includes(L.render.state));
    lecs.forEach(L => { if (L.render && L.render.has_result && lecAutoDl.delete(L.id)) watchJob(L.render.job); });
    if (stillMaking && cur === "history") actPollT = setTimeout(loadVideos, 8000);
  } catch {}
}

function xhrUpload(path, form, onProg) {
  return new Promise((res, rej) => {
    /* v220: API may point at a backup after a shift; S.token is the
       PRIMARY session, so uploads go to a primary door only. */
    const base = PRIMARY_SERVER.bases.includes(API) ? API : PRIMARY_SERVER.bases[0];
    const x = new XMLHttpRequest(); x.open("POST", base + "/" + path); x.setRequestHeader("authorization", "Bearer " + S.token);
    x.upload.onprogress = e => e.lengthComputable && onProg(Math.round(e.loaded / e.total * 100));
    x.onload = async () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} if (x.status === 401) { const invalid = d.session_invalid === true /* v232: a bare error:"login" (missing/malformed token, sick store) is NOT proof the saved session is dead */; if (shouldEndJulieSession({ status: 401, sessionInvalid: invalid, tokenSent: !!S.token, stateHealthy: invalid ? await sessionDead("primary") : false, issuedAt: store.get("sessAt", 0) })) { logout(true); return rej(new Error("login")); } const err = new Error("net"); err.kind = netKindState; return rej(err); } res({ status: x.status, ...d }); };
    x.onerror = () => { netState(false); rej(new Error("net")); }; x.send(form);
  });
}
/* v53 (Julie rebrand): header LIVE STATUS LINE — mirrors REAL app states
   only, never a fake status. Sources by priority: an active setup run
   (pollSetup / renderSetupBox / loadSetupState), an active edit job
   (setJob queued/run), a chat request in flight (typing). Everything
   finished or idle = the calm default line. The mascot gets its glow
   ring + faster bob while any source is active (.working). */
const liveSrc = { setup: "", job: "", chat: "" };
function updateLiveStatus() {
  /* v187 (Ajju 2026-12-06): no "Online" text on the chat top. The
     penguin floats top-middle on the chat screen only, with the
     live-progress line directly under it while work is active. */
  const prog = liveSrc.setup || liveSrc.job || liveSrc.chat || "";
  const active = !!prog;
  const pe = $("#liveProgress"); if (pe) { pe.textContent = prog; pe.classList.toggle("working", active); }
  const m = $("#mascotImg"); if (m) m.classList.toggle("working", active);
}
function setLive(src, text) { liveSrc[src] = text || ""; updateLiveStatus(); }
/* v54→v55: the header mascot is an animated WebP (mascot-live.webp) — a
   seamless loop with a gentle bob, typing bursts and a blink, baked in.
   It animates by itself; the .working glow/bob CSS still applies on top.
   (The v54 JS frame-swapper was retired — it fought the WebP loop.) */
let lastJob = null;
function setJob(kind, when, job) {
  lastJob = job || null;
  const title = kind ? t(kind === "queued" ? "jobQueued" : kind === "run" ? "jobRun" : kind === "done" ? "jobDone" : "jobFail") : t("noJob");
  let sub = kind ? t(job ? (kind === "done" ? "jobDoneSub2" : kind === "fail" ? "jobFailSub2" : "jobRunSub2") : (kind === "done" ? "jobDoneSub" : kind === "fail" ? "jobFailSub" : "jobRunSub")) : t("noJobSub");
  if (job && job.note && kind !== "done") sub = job.note + " · " + sub;
  if (when) sub += " · " + when;
  const cls = "pulse" + (kind === "done" ? " done" : kind === "fail" ? " fail" : kind ? "" : " idle");
  const jc = $("#jobCard"); if (jc) { jc.hidden = !kind; const jd = $("#jobDot"); if (jd) jd.className = cls; const jt = $("#jobTitle"); if (jt) jt.textContent = title; const js = $("#jobSub"); if (js) js.textContent = sub; }
  $("#homeJobDot").className = cls; $("#homeJobTitle").textContent = title; $("#homeJobSub").textContent = sub;
  const lb = $("#liveBar"); if (lb) { const live = kind === "queued" || kind === "run"; lb.hidden = !live; const lf = $("#liveBarFill"); if (lf) { const pct = job && typeof job.pct === "number" ? Math.max(3, Math.min(99, job.pct)) : null; lf.style.width = pct === null ? "40%" : pct + "%"; lf.classList.toggle("indet", pct === null); } }
  setLive("job", kind === "queued" || kind === "run" ? title : "");
  const db = $("#dlBtn"); if (db) db.hidden = !(job && job.has_result);
}
function showQuota(left, limit, used) {
  // v50 (T5): NO count counters — Home/Profile show the TOKEN BALANCE and
  // the cost rule. (left/limit/used are legacy args, kept for callers.)
  S.quota = { left, limit, used };
  const perm = S.tok ? tokN(S.tok.permanent ?? S.tok.pool ?? 0) : 0;
  const tot = S.tok ? tokN(S.tok.weekLeft) + perm : null;
  const hqn = $("#homeQuotaNum"); hqn.textContent = S.tok ? (S.tok.unlimited ? "∞" : fmtTok(tot)) : (limit === null || limit === undefined ? "∞" : left);
  hqn.style.fontSize = hqn.textContent.length <= 6 ? "21px" : hqn.textContent.length <= 8 ? "17px" : hqn.textContent.length <= 10 ? "14px" : "12px"; // v192: the ring number always fits inside the ring
  $("#homeQuotaSub").textContent = S.tok ? t("tokSub", S.tok.weekLeft, S.tok.permanent ?? S.tok.pool ?? 0, S.tok.videosWeek, S.tok.weekEnds) : (limit === null || limit === undefined ? t("unlimitedSub") : t("quotaSub", left, limit));
  // v181 ring colours (Ajju 2026-12-06): permanent = solid blue,
  // weekly = pale sky blue. Weekly still depletes first (tokSpend order).
  const C = 326.73, rw = $("#tokRingWeek"), rp = $("#tokRingPerm");
  if (rw && rp) {
    const wt = S.tok ? (S.tok.week || S.tok.weekly?.total || 500000) : 0;
    const cap = wt + perm;
    const wArc = S.tok ? (S.tok.unlimited ? C : (cap > 0 ? Math.max(0, Math.min(C, ((S.tok.weekLeft || 0) / cap) * C)) : 0)) : 0;
    const pArc = S.tok && !S.tok.unlimited && cap > 0 ? Math.max(0, Math.min(C - wArc, (perm / cap) * C)) : 0;
    rw.style.strokeDasharray = `${wArc} ${C - wArc}`; rw.style.strokeDashoffset = "0"; rw.style.opacity = wArc > 0.5 ? "1" : "0";
    rp.style.strokeDasharray = `${pArc} ${C - pArc}`; rp.style.strokeDashoffset = `${-wArc}`; rp.style.opacity = pArc > 0.5 ? "1" : "0";
  }
  const prw = $("#planRingWeek"), prp = $("#planRingPerm");
  if (prw && prp && rw && rp) { prw.style.strokeDasharray = rw.style.strokeDasharray; prw.style.strokeDashoffset = "0"; prw.style.opacity = rw.style.opacity; prp.style.strokeDasharray = rp.style.strokeDasharray; prp.style.strokeDashoffset = rp.style.strokeDashoffset; prp.style.opacity = rp.style.opacity; }
  const pt = $("#planTokTotal"); if (pt) pt.textContent = S.tok ? (S.tok.unlimited ? "∞" : fmtTok(tot) + " " + t("tokensL")) : "–";
  const ps2 = $("#planTokSplit"); if (ps2) ps2.textContent = S.tok ? `${t("wkTokT")} ${fmtTok(S.tok.weekLeft || 0)} · ${t("permTokT")} ${fmtTok(perm)}` : "";
  const wc = $("#tokWeekCount"); if (wc) wc.textContent = S.tok ? `${fmtTok(S.tok.weekLeft || 0)} / ${fmtTok(S.tok.week || S.tok.weekly?.total || 500000)}` : "–";
  const pc = $("#tokPermCount"); if (pc) pc.textContent = S.tok ? fmtTok(perm) : "–";
  const eq = $("#editQuota"); if (eq) eq.textContent = t("editsLine", left, limit ?? null);
  $("#profEdits").textContent = S.tok ? (S.tok.unlimited ? t("unlimited") : fmtTok(tot)) : (limit === null || limit === undefined ? t("unlimited") : `${left}/${limit}`);
}
let statusTimer, statusFails = 0;
function tokUnavailable() {
  // v156: never a bare "—" with an empty bar — say why tokens can't show.
  if (S.tok) return; // last known balance stays on screen
  const num = $("#homeQuotaNum"), sub = $("#homeQuotaSub");
  if (num) num.textContent = "—";
  if (sub) sub.textContent = netKindState === "serverLimit" ? t("tokUnavailableLimit") : t("tokUnavailable");
  ["#tokRingWeek", "#tokRingPerm", "#planRingWeek", "#planRingPerm"].forEach(s => { const e = $(s); if (e) e.style.strokeDasharray = "0 326.73"; });
  ["#tokWeekCount", "#tokPermCount"].forEach(s => { const e = $(s); if (e) e.textContent = "–"; });
}
async function loadStatus() {
  clearTimeout(statusTimer);
  if (document.hidden) { statusTimer = setTimeout(loadStatus, 30000); return; } // v220: no quota/battery burn behind other apps
  if (!S.tok) { const sub = $("#homeQuotaSub"); if (sub && !sub.textContent) sub.textContent = t("tokLoading"); }
  try {
    const d = await api("status"); if (!d.ok) { tokUnavailable(); return; }
    statusFails = 0;
    if (d.tok) { S.tok = d.tok; store.set("tok", d.tok); showQuota(); }
  api("prefs").then(pr => { if (pr && pr.ok && pr.prefs && typeof pr.prefs.lvMini === "boolean" && pr.prefs.lvMini !== S.lvMini) { S.lvMini = pr.prefs.lvMini; store.set("lvMini", S.lvMini); applyLvMini(); } }).catch(() => {});
    const ago = ts => { const m = Math.max(0, Math.round((Date.now() - new Date(ts)) / 60000)); return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`; };
    // v39 (D2+D8): the Home card claims "Edit ready" ONLY from this user's
    // own records — the last app edit (appedit) or the latest History entry
    // (lastVideo). The old repo-wide GitHub-runs fallback said "Edit ready"
    // for ANY recent successful edit.yml run, even another user's, while
    // this user's History was empty. Runs are no longer used for the claim.
    // Every age is labelled (ready/started/failed X ago), never a bare "25 h".
    const j = d.job, lv = d.lastVideo; let active = false;
    if (j) {
      const k = j.state === "done" ? "done" : j.state === "failed" ? "fail" : j.state === "queued" ? "queued" : "run";
      active = k === "queued" || k === "run";
      const when = k === "done" ? t("jobReadyAgo", ago(j.upd || j.at)) : k === "fail" ? t("jobFailedAgo", ago(j.upd || j.at)) : t("jobStartedAgo", ago(j.at));
      setJob(k, when, j);
    } else if (d.busy) {
      active = true;
      setJob("run", lv ? t("jobStartedAgo", ago(lv.at)) : "");
    } else if (lv) {
      if (lv.state === "done") setJob("done", t("jobReadyAgo", ago(lv.doneAt || lv.at)));
      else if (lv.state === "failed") setJob("fail", t("jobFailedAgo", ago(lv.failedAt || lv.at)));
      else { active = true; setJob("run", t("jobStartedAgo", ago(lv.at))); }
    } else setJob(null);
    if (cur === "home" && active) statusTimer = setTimeout(loadStatus, 10000);
  } catch (e) {
    // v156: back off on server failures and HARD-STOP after 5 — polling a
    // quota-dead server every 10s is what burns the free quota.
    tokUnavailable();
    statusFails++;
    const serverSide = e && (e.kind === "server" || e.kind === "serverLimit");
    if (cur === "home" && !(serverSide && statusFails >= 5)) statusTimer = setTimeout(loadStatus, Math.min(10000 * Math.pow(2, statusFails), 300000));
  }
}
/* ---------- profile ---------- */
function initials() { const n = S.acct?.name || ""; return n ? n.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase() : ""; }
function renderAvatar() { const i = initials(); ["#avatarTop", "#avatarBig", "#setAv"].forEach(sel => { const el = $(sel); if (!el) return; if (i) el.textContent = i; else if (sel !== "#setAv" && !el.querySelector("svg")) el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>'; else if (sel === "#setAv") el.textContent = "J"; }); const sn = $("#setName"); if (sn) sn.textContent = S.acct?.name || "Julie"; const sw2 = $("#setWho"); if (sw2) sw2.textContent = S.acct?.email || (S.number ? "+" + S.number : ""); $("#avatarBtn").setAttribute("aria-label", t("openProfile") + (S.acct?.name ? ": " + S.acct.name : "")); }
function renderProfile() {
  renderAvatar(); const a = S.acct;
  $("#profName").textContent = a?.name || (S.number ? "+" + S.number : "Julie");
  $("#profSub").textContent = a ? (a.email || "") : t("waLogin");
  $("#profEmail").textContent = a?.email || "—";
  $("#profPhone").textContent = S.number ? "+" + S.number + " ✓" : a?.phone_pending ? "+" + a.phone_pending + " (" + t("notVerified") + ")" : "—";
  const pidEl = $("#profId"); if (pidEl) pidEl.textContent = a?.pubid || S.pubid || "—";
  const pidCopy = $("#profIdCopy"); if (pidCopy) pidCopy.onclick = () => { const v = a?.pubid || S.pubid; if (v && navigator.clipboard) navigator.clipboard.writeText(v).then(() => toast(t("copy") + " ✓", true)).catch(() => {}); };
  const waPhone = a?.wa_phone || S.waPhone || S.number || ""; const waEl = $("#profWa"); if (waEl) waEl.textContent = waPhone ? "+" + waPhone + " ✓" : "—"; const waBtn = $("#profWaConnect"); if (waBtn) { waBtn.hidden = !!waPhone; waBtn.onclick = () => connectWhatsApp(); }
  $("#profPlan").textContent = S.plan === "premium" ? t("planPrem") : S.plan ? t("planFree") : "…";
  const ptEl = $("#profTok"); if (ptEl) ptEl.textContent = S.tok ? S.tok.unlimited ? "∞" : fmtTok(tokN(S.tok.weekLeft) + tokN(S.tok.pool)) : "–"; // v88 (N5): total token balance on the profile too
  if (S.quota) showQuota(S.quota.left, S.quota.limit, S.quota.used);
  if (!S.plan && !renderProfile._planAsked) { renderProfile._planAsked = true; loadPlan().then(() => { if (cur === "profile") renderProfile(); }).catch(() => {}); } // v217: Plan never stuck on "…"
  renderAcct();
}
$("#profLogout").onclick = () => logout(false);

/* ---------- connect ---------- */
const PDESC = { te: { youtube: "Videos upload cheyadaniki", google: "Gmail, Drive", instagram: "Reels post cheyadaniki", facebook: "Page lo post cheyadaniki", telegram: "Telegram lo kuda Julie" }, en: { youtube: "Upload videos", google: "Gmail, Drive", instagram: "Post Reels", facebook: "Post to your Page", telegram: "Julie on Telegram too" } };
let connData = [];
async function connectLink(prov, account) {
  // v61: NO pre-opened blank tab (it threw the user into a stray browser
  // tab, and stranded them there when the call failed). Ask the server
  // first — through the two-door resilient api() — then go in THIS tab;
  // the OAuth callback redirects back into the app (?connected=...).
  // v97: `account` ("new" = add another Google account, or an account id
  // = reconnect it) rides along; the Worker hands back the OAuth start
  // on the APP origin (the host that loads on the user's network).
  const r = await api("connect/link", { method: "POST", json: { provider: prov, ...(account ? { account } : {}) } }).catch(() => ({}));
  if (r.ok && r.url) location.href = r.url;
  else toast(r.error || t("netErr"));
}
async function connectWhatsApp() {
  const r = await api("connect/whatsapp/code", { method: "POST", json: {} }).catch(() => ({}));
  if (!r.ok) { toast(r.error || t("netErr")); return; }
  if (r.waNumber) { await openUrl(waIntentUrl(r.waNumber, r.text)); toast(t("waReady"), true); }
  else { if (navigator.clipboard) navigator.clipboard.writeText(r.text).catch(() => {}); toast("WhatsApp code: " + r.code, true); }
}
function renderAccts(d) {
  // v97 (MULTI-ACCOUNT): one row per connected Google account — email,
  // Gmail/YouTube state, default badge or Make-default, Remove — plus
  // the always-visible Add-account button (the old UI hid every add
  // path once one account was connected: Ajju 2026-11-16).
  // v98: #acctList is the .acct-block INSIDE the provider card (under
  // the Google row), not a separate card — see loadConnect.
  const el = $("#acctList"); if (!el) return;
  const list = d.accounts || [], cap = d.acctCap || 10;
  const rows = list.map(a => {
    const badges = [a.gmail ? "Gmail ✓" : "", a.yt ? (a.ytChannel ? a.ytChannel : (a.ytWall ? t("acctYtWall") : (a.ytNoChannel ? t("acctYtNone") : "YouTube ✓"))) : ""].filter(Boolean).join(" · ");
    const state = a.state === "expired" ? (badges ? " · " : "") + t("acctExpired") : "";
    return `<div class="row acct-row"><div class="prov"><div class="pi" aria-hidden="true">${esc((a.email || "G").charAt(0).toUpperCase())}</div><div class="pt"><b>${esc(a.email || a.ytChannel || "Google")}</b><span class="muted small">${esc(badges + state)}${a.def ? "" : ` <button class="mini-link" data-acct-def="${a.id}">${t("acctMakeDefault")}</button>`} <button class="mini-link" data-acct-del="${a.id}">${t("acctRemove")}</button></span></div></div>${a.def ? `<span class="pill ok">${t("acctDefault")}</span>` : ""}</div>`;
  }).join("");
  const atCap = list.length >= cap;
  // v129: no add button below the accounts — the Google row's right-side
  // "+ Add acc" button (loadConnect) is the add path.
  el.innerHTML = `<p class="acct-h">${t("acctTitle")} (${list.length}/${cap})</p>` + rows + (atCap ? `<p class="muted small acct-cap">${t("acctCap")}</p>` : "");
  $$("#acctList [data-acct-def]").forEach(b => b.onclick = async () => { const r = await api("connect/default", { method: "POST", json: { account: b.dataset.acctDef } }).catch(() => ({})); if (r.ok) loadConnect(); else toast(r.error || t("netErr")); });
  $$("#acctList [data-acct-del]").forEach(b => b.onclick = async () => { if (!confirm(t("acctRemoveQ"))) return; const r = await api("connect/remove", { method: "POST", json: { account: b.dataset.acctDel } }).catch(() => ({})); if (r.ok) loadConnect(); else toast(r.error || t("netErr")); });
  const add = $("#acctAdd"); if (add) add.onclick = () => connectLink("google", "new");
}
async function renderIgConnect(connected) {
  // DEC13: Instagram picker + guided missing-link fix, inside the
  // provider card under the Instagram row. The server rechecks the
  // EXISTING grant (no new login); several linked accounts show a
  // real picker and posting refuses until one is picked; a missing
  // Page link shows the exact steps plus Recheck, never a dead end.
  const el = $("#igAcctList"); if (!el || !connected) return;
  const te = S.lang === "te";
  const L = te ? { title: "Instagram account", pick: "Julie edi post cheyyalo select cheyyi — select chese varaku emi post avvadu.", use: "Idi vadu", using: "Vaduthundhi", recheck: "Recheck", nolink: "Facebook Page ki link aina Instagram professional account kanipinchaledu.", wall: "Instagram account ni ippudu verify cheyyalekapoya (Meta API wall). Page link ledhu ani kaadhu — konchem sepu aagi Recheck nokku.", page: "Page" }
    : { title: "Instagram account", pick: "Pick the account Julie should post to — nothing is posted until you pick.", use: "Use this", using: "In use", recheck: "Recheck", nolink: "No Instagram professional account linked to a Facebook Page was found.", wall: "The Instagram account could not be verified just now (Meta API wall). This does not mean the Page link is missing — tap Recheck in a little while.", page: "Page" };
  let d; try { d = await api("connect/instagram"); } catch { return; }
  if (!el.isConnected || !d || !d.connected) return;
  if (d.kind === "ok" && (d.accounts || []).length) {
    const only = d.accounts.length === 1;
    el.innerHTML = `<p class="acct-h">${esc(L.title)}</p>` + (d.needsPicker ? `<p class="muted small ig-note">${esc(L.pick)}</p>` : "") + d.accounts.map(a => {
      const on = only || d.selected === a.id;
      return `<div class="row acct-row"><div class="prov"><div class="pi" aria-hidden="true">I</div><div class="pt"><b>@${esc(a.username || a.id)}</b><span class="muted small">${esc(a.pageName ? L.page + ": " + a.pageName : "")}</span></div></div>${on ? `<span class="pill ok">✓ ${esc(L.using)}</span>` : `<button class="pill go" data-ig-pick="${esc(a.id)}">${esc(L.use)}</button>`}</div>`;
    }).join("");
    $$("#igAcctList [data-ig-pick]").forEach(b => b.onclick = async () => { b.disabled = true; const r = await api("connect/instagram/select", { method: "POST", json: { account: b.dataset.igPick } }).catch(() => ({})); if (r.ok) renderIgConnect(true); else { b.disabled = false; toast(r.error || t("netErr")); } });
    return;
  }
  if (d.kind === "nolink" || d.kind === "apiwall") {
    el.innerHTML = `<p class="acct-h">${esc(L.title)}</p><p class="muted small ig-note">${esc(d.kind === "nolink" ? L.nolink : L.wall)}</p>` + ((d.guide || []).length ? `<ol class="muted small ig-guide">${d.guide.map(g => `<li>${esc(g)}</li>`).join("")}</ol>` : "") + `<button class="pill go ig-recheck" data-ig-recheck="1">${esc(L.recheck)}</button>`;
    const b = $("#igAcctList [data-ig-recheck]"); if (b) b.onclick = () => { b.disabled = true; renderIgConnect(true); };
  }
}
let loadConnectP = null;
function loadConnect() { if (!loadConnectP) loadConnectP = loadConnectOnce().finally(() => { loadConnectP = null; }); return loadConnectP; }
async function loadConnectOnce() {
  try {
    const d = await api("connect"); if (!d.ok) throw new Error(d.error || "connect_load_failed"); connData = d.providers || [];
    $("#connCount").textContent = $("#profConn").textContent = `${d.providers.filter(p => p.connected).length}/${d.providers.length}`;
    const gIdx = d.providers.findIndex(p => p.id === "google");
    const rowArr = d.providers.map(p => {
      // v39 (D3): a provider can hold a token ("connected") yet have no usable
      // account behind it (YouTube: no channel; Instagram: no Page-linked
      // account). That is NOT a green ✓ — amber warning pill + honest line.
      const noAcct = p.connected && p.noAccount;
      const noAcctShort = p.id === "youtube" ? (p.ytWall ? t("ytWallShort") : t("ytNoChannelShort")) : t("connNoAccountShort");
      const noAcctLong = p.id === "youtube" ? (p.ytWall ? t("ytWall") : t("ytNoChannel")) : t("connNoAccount");
      // v97 geometry: the row subtitle stays SHORT (the long no-account
      // sentence moves to the full-width #ytNote under the list) and the
      // YouTube who loses its `channel "..."` wrapper — both were what
      // stacked the row to 112-205px in the rig.
      const sub = noAcct ? noAcctShort : (p.connected ? (p.id === "youtube" ? String(p.who || "").replace(/^channel "/, "").replace(/"$/, "") || t("connectedP") : (p.who || t("connectedP"))) : (PDESC[S.lang]?.[p.id] || p.desc));
      if (p.id === "youtube") { const yn = $("#ytNote"); if (yn) { yn.hidden = !noAcct; yn.textContent = noAcct ? noAcctLong : ""; } }
      // v129: every app row carries its action button on the RIGHT side:
      // "Connect" before the first account, "+ Add acc" after it.
      const pill = p.ready ? `<button class="pill go" data-p="${p.id}" aria-label="${esc((p.connected ? t("addAcc") : t("connect")) + " " + p.name)}">${p.connected ? t("addAcc") : t("connect")}</button>`
        : `<span class="pill wait">${t("soon")}</span>`;
      // v97: the YouTube "Open" action lives INSIDE .pt as a mini-link
      // under the subtitle — as a second trailing pill it crushed .pt
      // to a 1-character column and the row ballooned (108px @412px,
      // 1039px in the no-channel state, rig-measured 2026-11-16).
      const ytOpen = p.id === "youtube" && p.connected && !noAcct ? ` <button class="mini-link" data-yt="1">${esc(t("openYT"))}</button>` : "";
      return `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">${esc(p.name[0])}</div><div class="pt"><b>${esc(p.name)}</b><span class="muted small">${esc(sub)}${ytOpen}</span></div></div>${pill}</div>` + (p.id === "instagram" ? `<div id="igAcctList" class="acct-block"></div>` : "");
    });
    // v98 (CONNECT-REDESIGN, Ajju 2026-11-16): the Google accounts block
    // lives INSIDE the provider card, directly under the Google row —
    // the separate "Google accounts" card below the list is gone ("anni
    // paina unna box lone adjust chey"). renderAccts fills #acctList.
    rowArr.splice(gIdx >= 0 ? gIdx + 1 : rowArr.length, 0, `<div id="acctList" class="acct-block"></div>`);
    $("#provList").innerHTML = rowArr.join("");
    renderAccts(d);
    renderIgConnect(!!(d.providers.find(p => p.id === "instagram") || {}).connected);
    const ma = $("#msgApps"); if (ma) { const tg = d.providers.find(p => p.id === "telegram"); S.waPhone = d.waPhone || S.waPhone || ""; const waNum = S.waPhone || S.number; const waOn = !!waNum; ma.innerHTML = `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">W</div><div class="pt"><b>WhatsApp</b><span class="muted small">${waOn ? esc("+" + waNum) : esc(t("kaggleNone").replace("Kaggle", "WhatsApp"))}</span></div></div>${waOn ? `<span class="pill ok">✓ ${t("connectedP")}</span>` : `<button class="pill go" data-wa-connect="1">${t("connect")}</button>`}</div>` + (tg ? `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">T</div><div class="pt"><b>Telegram</b><span class="muted small">${esc(tg.connected ? (tg.who || t("connectedP")) : (PDESC[S.lang]?.telegram || tg.desc || ""))}</span></div></div>${tg.ready ? `<button class="pill go" data-p="telegram">${tg.connected ? t("addAcc") : t("connect")}</button>` : `<span class="pill wait">${t("soon")}</span>`}</div>` : ""); $$("#msgApps [data-p]").forEach(b => b.onclick = () => connectLink(b.dataset.p)); $$("#msgApps [data-wa-connect]").forEach(b => b.onclick = () => connectWhatsApp()); }
    $$("#provList [data-p]").forEach(b => b.onclick = () => { const p = d.providers.find(x => x.id === b.dataset.p); if (p && p.id === "google" && p.connected) { if ((d.accounts || []).length >= (d.acctCap || 10)) { toast(t("acctCap")); return; } connectLink("google", "new"); } else connectLink(b.dataset.p); });
    // v39: the Connect page's YouTube row opens YouTube (app on Android,
    // browser otherwise) — previously it had no way to open YouTube at all.
    $$("#provList [data-yt]").forEach(b => b.onclick = () => { openUrl(ytAppUrl()); });
    renderDm();
    const g = d.providers.find(p => p.id === "google");
    if (g) { const more = (d.accounts || []).length > 1 ? ` +${d.accounts.length - 1}` : ""; $("#gWho").textContent = g.connected ? (g.noAccount ? t("connNoAccount") : (g.who || t("connectedP"))) + more : t("googleSub"); $("#gBtn").hidden = !g.ready; }
  } catch {
    const fail = `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">!</div><div class="pt"><b>${esc(t("netErr"))}</b><span class="muted small">${esc(t("retry"))}</span></div></div><button class="pill go" data-retry-connect="1">${esc(t("retry"))}</button></div>`;
    const pl = $("#provList"); if (pl) pl.innerHTML = fail;
    const ma = $("#msgApps"); if (ma) ma.innerHTML = fail;
    $$("[data-retry-connect]").forEach(b => b.onclick = () => loadConnect());
  }
}
// v97: the Setup-screen Google button NEVER hides once ready — when an
// account is already connected it ADDS another one (multi-account).
$("#gBtn").onclick = () => { const g = connData.find(p => p.id === "google"); connectLink("google", g && g.connected ? "new" : undefined); };
$("#loginGoogleBtn") && ($("#loginGoogleBtn").onclick = async () => { const r = await api("auth/google", { method: "POST", json: {} }).catch(() => ({})); if (r.ok && r.url) location.href = r.url; else toast(r.error || t("netErr")); });

/* ---------- server & API setup ---------- */
/* v48 (R54): Setup is TWO paths only — "Automate with Julie" (above)
   and "Manual — Add Model" (below). The old per-provider key cards (six
   hardcoded providers, each with its own page link, key format and
   buttons) and the voice guide are GONE. PNAMES is only a display-name
   map for the automate run's own step labels / auto-log lines. */
const PNAMES = { groq: "Groq", openrouter: "OpenRouter", gemini: "Gemini", cloudflare: "Cloudflare", pexels: "Pexels", cohere: "Cohere", together: "Together AI", sambanova: "SambaNova", fireworks: "Fireworks AI", cerebras: "Cerebras", nvidia: "NVIDIA NIM", mistral: "Mistral AI", ai21: "AI21", voyage: "Voyage AI", tavily: "Tavily", serper: "Serper", exa: "Exa", deepgram: "Deepgram", assemblyai: "AssemblyAI", elevenlabs: "ElevenLabs", stability: "Stability AI", jina: "Jina AI", kaggle: "Kaggle (GPU)" };
let modelState = null;
async function loadModel() {
  try { const d = await api("model"); modelState = d && d.ok ? d.model : null; } catch { modelState = null; }
  renderModel();
}
function renderModel() {
  const st = $("#modelState"); if (!st) return;
  const btns = $("#modelBtns");
  if (modelState && modelState.model) {
    st.textContent = t("modelConnected", modelState.model) + (modelState.ok ? "" : " — " + t("stepFail"));
    if (btns) btns.hidden = false;
  } else {
    st.textContent = t("modelNone");
    if (btns) btns.hidden = true;
  }
  renderAutoLog();
}
async function saveModel() {
  const nameEl = $("#modelName"), keyEl = $("#modelKey"), msg = $("#modelMsg");
  const name = nameEl ? nameEl.value.trim() : "", key = keyEl ? keyEl.value.trim() : "";
  if (!key) { if (msg) msg.textContent = t("needField"); keyEl && keyEl.focus(); return; }
  if (!needConsent(() => saveModel())) return;
  if (msg) msg.textContent = t("modelTesting");
  const d = await api("model/save", { method: "POST", json: { name, key, consent: true } }).catch(() => ({}));
  if (d.ok) {
    if (keyEl) keyEl.value = "";
    if (msg) msg.textContent = t("modelConnected", d.model);
    toast(t("modelConnected", d.model), true);
    loadModel(); loadKeys(); loadModelHealth();
  } else if (msg) msg.textContent = d.error || t("netErr");
}
$("#modelSaveBtn") && ($("#modelSaveBtn").onclick = () => saveModel());
$("#modelTestBtn") && ($("#modelTestBtn").onclick = async () => { const d = await api("model/test", { method: "POST", json: {} }).catch(() => ({})); toast(d.ok ? t("modelConnected", d.model) : (d.error || t("netErr")), true); loadModel(); loadKeys(); loadModelHealth(); });
$("#modelDelBtn") && ($("#modelDelBtn").onclick = async () => { await api("model/delete", { method: "POST", json: {} }).catch(() => {}); const m = $("#modelMsg"); if (m) m.textContent = ""; loadModel(); loadKeys(); loadModelHealth(); });
/* v84: Kaggle GPU connect — status + save/test/remove against the
   Worker's keys/kaggle routes. The API key is write-only here: it is
   never read back, and the status line shows only the username. */
let kaggleState = null;
async function loadKaggle() {
  try { const d = await api("keys/kaggle"); kaggleState = d && d.ok ? d : null; } catch { kaggleState = null; }
  renderKaggle();
}
function renderKaggle() {
  const st = $("#kaggleState"); if (!st) return;
  const btns = $("#kaggleBtns");
  if (kaggleState && kaggleState.set) {
    st.textContent = t("kaggleConnected", kaggleState.who || "Kaggle");
    if (btns) btns.hidden = false;
  } else {
    st.textContent = t("kaggleNone");
    if (btns) btns.hidden = true;
  }
}
async function saveKaggle() {
  const userEl = $("#kaggleUser"), keyEl = $("#kaggleKey"), msg = $("#kaggleMsg");
  const username = userEl ? userEl.value.trim() : "", key = keyEl ? keyEl.value.trim() : "";
  if (!username) { if (msg) msg.textContent = t("needField"); userEl && userEl.focus(); return; }
  if (!key) { if (msg) msg.textContent = t("needField"); keyEl && keyEl.focus(); return; }
  if (!needConsent(() => saveKaggle())) return;
  if (msg) msg.textContent = t("modelTesting");
  const d = await api("keys/kaggle", { method: "POST", json: { username, key, consent: true } }).catch(() => ({}));
  if (d.ok) {
    if (keyEl) keyEl.value = "";
    if (msg) msg.textContent = t("kaggleConnected", d.who || username);
    toast(t("kaggleConnected", d.who || username), true);
    loadKaggle(); loadKeys();
  } else if (msg) msg.textContent = d.error || t("netErr");
}
$("#kaggleBtn") && ($("#kaggleBtn").onclick = () => saveKaggle());
// v152: secure password entry follows Muse's process as-is — no
// standing card in Setup/Settings. The card is rendered inside the
// chat setup box only for a sign-in pause that needs it; the value
// is sealed server-side, cleared here on save, and never shown back.
const PASS_PROVIDERS = ["kaggle", "groq", "openrouter", "gemini", "cloudflare", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai", "elevenlabs", "stability", "jina", "pexels"];
let passState = null, passStateLoading = null, securePassKeep = { provider: "", email: "", pw: "" };
function passSavedFor(provider) {
  const p = String(provider || "chain").toLowerCase();
  if (!passState) return false;
  if (p === "chain") return !!passState.chainSaved;
  return (passState.logins || []).some(l => String(l.provider || "").toLowerCase() === p);
}
async function loadPasscard(force) {
  if (passState && !force) return passState;
  if (passStateLoading) return passStateLoading;
  passStateLoading = (async () => {
    try { const d = await api("setup/passcard"); passState = d && d.ok ? d : { ok: true, chainSaved: false, logins: [] }; }
    catch { passState = { ok: true, chainSaved: false, logins: [] }; }
    passStateLoading = null;
    return passState;
  })();
  return passStateLoading;
}
function securePassCardHtml(provider) {
  const p = securePassKeep.provider || (PASS_PROVIDERS.includes(provider) ? provider : "chain");
  const opts = [`<option value="chain"${p === "chain" ? " selected" : ""}>${esc(t("passChain"))}</option>`]
    .concat(PASS_PROVIDERS.map(id => `<option value="${id}"${id === p ? " selected" : ""}>${esc(id.charAt(0).toUpperCase() + id.slice(1))}</option>`)).join("");
  return `<div class="card note secure-pass-card" data-secure-pass><b>${esc(t("passTitle"))}</b><div class="muted small">${esc(t("passSub"))}</div>` +
    `<label class="fld"><span>${esc(t("passProvL"))}</span><select class="keyfield" data-pass-prov>${opts}</select></label>` +
    `<label class="fld"><span>${esc(t("passEmailL"))}</span><input class="keyfield" data-pass-email type="email" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(securePassKeep.email)}"></label>` +
    `<label class="fld"><span>${esc(t("passL"))}</span><input class="keyfield" data-pass-pw type="password" autocomplete="off" spellcheck="false" placeholder="${esc(t("passPh"))}" value="${esc(securePassKeep.pw)}"></label>` +
    `<div class="act"><button class="pill primary-act" data-pass-save>${esc(t("passSave"))}</button></div><p class="muted small" data-pass-msg aria-live="polite"></p></div>`;
}
function bindSecurePassCard(root) {
  const card = root && root.querySelector("[data-secure-pass]"); if (!card) return;
  const sel0 = card.querySelector("[data-pass-prov]"), pw0 = card.querySelector("[data-pass-pw]"), em0 = card.querySelector("[data-pass-email]");
  if (sel0) sel0.onchange = () => { securePassKeep.provider = sel0.value; };
  if (em0) em0.oninput = () => { securePassKeep.email = em0.value; };
  if (pw0) pw0.oninput = () => { securePassKeep.pw = pw0.value; };
  const btn = card.querySelector("[data-pass-save]"); if (!btn) return;
  btn.onclick = async () => {
    const sel = card.querySelector("[data-pass-prov]"), pwEl = card.querySelector("[data-pass-pw]"), emEl = card.querySelector("[data-pass-email]"), msg = card.querySelector("[data-pass-msg]");
    const pw = pwEl ? pwEl.value : "";
    if (!pw) { pwEl && pwEl.focus(); return; }
    const d = await api("setup/passcard", { method: "POST", json: { provider: sel ? sel.value : "chain", email: emEl ? emEl.value.trim() : "", password: pw } }).catch(() => ({}));
    if (pwEl) pwEl.value = ""; securePassKeep.pw = "";
    if (d.ok) {
      if (msg) msg.textContent = t("passMsgOk");
      toast(t("passMsgOk"), true);
      await loadPasscard(true);
      await api("setup/continue", { method: "POST", json: {} }).catch(() => {});
      pollSetup();
    } else if (msg) msg.textContent = d.error || t("netErr");
  };
}

$("#kaggleTestBtn") && ($("#kaggleTestBtn").onclick = async () => { const d = await api("keys/test", { method: "POST", json: { provider: "kaggle" } }).catch(() => ({})); toast(d.ok ? t("kaggleConnected", d.who || "Kaggle") : (d.error || t("netErr")), true); loadKaggle(); loadKeys(); loadModelHealth(); });
$("#kaggleDelBtn") && ($("#kaggleDelBtn").onclick = async () => { await api("keys/delete", { method: "POST", json: { provider: "kaggle" } }).catch(() => {}); const m = $("#kaggleMsg"); if (m) m.textContent = ""; loadKaggle(); loadKeys(); loadModelHealth(); });
/* v201: Cloudflare API token — the backup-server chain's token-first
   path. The Worker keys/save route already tests + seals a cloudflare
   token (openKey("cloudflare") is what the server-provision flow reads
   for its zero-human-steps deploy); the app had no field for it, so a
   user who created a token in the dashboard had nowhere to save it.
   Same shape as the Kaggle card. The token is write-only here: it is
   never read back, and the status line shows only Connected / not
   saved yet. State comes from the keys list (renderKeys refreshes it). */
function cfTokenRow() { const rows = (keysState && keysState.keys) || []; return rows.find(r => r.id === "cloudflare") || null; }
function renderCfToken() {
  const st = $("#cfTokenState"); if (!st) return;
  const btns = $("#cfTokenBtns");
  const row = cfTokenRow();
  /* v232: a connected token is never asked for again — hide the
     input/paste/save controls while it works; Test/Remove stay.
     The field returns only if the key is missing or not working. */
  const connected = !!(row && row.ok);
  const keyEl = $("#cfTokenKey");
  if (keyEl) { const fld = keyEl.closest(".fld") || keyEl; fld.hidden = connected; if (connected) keyEl.value = ""; }
  for (const sel of ["#cfTokenPasteBtn", "#cfTokenBtn"]) { const b = $(sel); if (b) b.hidden = connected; }
  if (row && row.ok) {
    st.textContent = t("cfTokenConnected");
    if (btns) btns.hidden = false;
  } else if (row) {
    st.textContent = t("keyNotWorking");
    if (btns) btns.hidden = false;
  } else {
    st.textContent = t("cfTokenNone");
    if (btns) btns.hidden = true;
  }
}
async function saveCfToken() {
  const keyEl = $("#cfTokenKey"), msg = $("#cfTokenMsg");
  const key = keyEl ? keyEl.value.trim() : "";
  if (!key) { if (msg) msg.textContent = t("needField"); keyEl && keyEl.focus(); return; }
  if (!needConsent(() => saveCfToken())) return;
  if (msg) msg.textContent = t("modelTesting");
  const d = await api("keys/save", { method: "POST", json: { provider: "cloudflare", key, consent: true, autoStartServer: true } }).catch(() => ({}));
  if (d.ok) {
    if (keyEl) keyEl.value = "";
    const ss = d.serverSetup || null;
    if (ss && (ss.started || ss.alreadyRunning)) {
      if (msg) msg.textContent = t("cfSetupStarted");
      toast(t("cfSetupStarted"), true);
      loadSetupState(); pollSetup();
    } else if (ss) {
      // Honest pending: token saved, server NOT ready — show why.
      if (msg) msg.textContent = t("cfSetupPending") + (ss.error || t("netErr"));
      toast(t("cfSetupPending") + (ss.error || ""), true);
      loadSetupState();
    } else {
      if (msg) msg.textContent = t("cfTokenConnected");
      toast(t("cfTokenConnected"), true);
    }
    loadKeys(); loadModelHealth(); loadServers();
  } else if (msg) msg.textContent = d.error || t("netErr");
}
/* v203: Paste from clipboard into the token field. The button tap is the
   user gesture readText() needs. A denied/empty read shows the card's
   existing error text; the token is never rendered as text (the field
   stays type=password, the value is never put in any message). */
async function pasteCfToken() {
  const keyEl = $("#cfTokenKey"), msg = $("#cfTokenMsg");
  if (!keyEl) return;
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") { if (msg) msg.textContent = t("netErr"); return; }
    const tx = (await navigator.clipboard.readText() || "").trim();
    if (!tx) { if (msg) msg.textContent = t("needField"); return; }
    keyEl.value = tx;
    if (msg) msg.textContent = "";
    keyEl.focus();
  } catch { if (msg) msg.textContent = t("netErr"); }
}
$("#cfTokenPasteBtn") && ($("#cfTokenPasteBtn").onclick = () => pasteCfToken());
$("#cfTokenBtn") && ($("#cfTokenBtn").onclick = () => saveCfToken());
$("#cfTokenTestBtn") && ($("#cfTokenTestBtn").onclick = async () => { const d = await api("keys/test", { method: "POST", json: { provider: "cloudflare" } }).catch(() => ({})); toast(d.ok ? t("cfTokenConnected") : (d.error || t("netErr")), true); loadKeys(); loadModelHealth(); });
$("#cfTokenDelBtn") && ($("#cfTokenDelBtn").onclick = async () => { await api("keys/delete", { method: "POST", json: { provider: "cloudflare" } }).catch(() => {}); const m = $("#cfTokenMsg"); if (m) m.textContent = ""; loadKeys(); loadModelHealth(); });
/* v220: multi-account server setup removed from the app. Backup
   setup is one existing Cloudflare account through the authorized
   API-token card above (cfTokenCard) only — no multi-account card,
   no account-password inputs, no save/start handlers, and no
   server-setup auto-start or polling. What remains here is only
   the generic chat phone-task driver. */
let phonePollTimer = 0, phoneRunning = false;
const phoneTaskUserClosed = new Set();
function phonePollStart() { if (phonePollTimer) return; phonePollTimer = setInterval(() => { phonePollTick().catch(() => {}); }, 15000); phonePollTick().catch(() => {}); }
function phonePollStop() { if (phonePollTimer) { clearInterval(phonePollTimer); phonePollTimer = 0; } }
async function phonePollTick() {
  if (phoneRunning || !divyaPlugin() || !divyaPlugin().phoneControl) return;
  const ct = await api("phone-task").catch(() => null);
  if (ct && ct.ok && ct.task && ct.task.state !== "done" && ct.task.state !== "failed") runPhoneTask(ct.task.id, "phone-task").catch(() => {});
}
function phoneChromeIntent(url) {
  try {
    const u = new URL(url);
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  } catch { return url; }
}
function phoneRedactSnapshot(text) { return String(text || "").replace(/[A-Za-z0-9_\-]{32,}/g, "[redacted]"); }

let currentPhoneOwner = "legacy";
let currentPhonePriority = 60;
let currentPhoneSurface = "main";
async function phoneCtl(op, text, owner, priority) {
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return { ok: false, reason: "no-shell", say: t("phoneNoShell") };
  return p.phoneControl({
    op, text: text || "",
    owner: owner || currentPhoneOwner || "legacy",
    priority: priority == null ? currentPhonePriority : priority
  });
}
const MINI_SITES = {
  instagram: { label: "Instagram", pkg: "com.instagram.android", url: "https://www.instagram.com/" },
  insta: { label: "Instagram", pkg: "com.instagram.android", url: "https://www.instagram.com/" },
  youtube: { label: "YouTube", pkg: "com.google.android.youtube", url: "https://m.youtube.com/" },
  facebook: { label: "Facebook", pkg: "com.facebook.katana", url: "https://m.facebook.com/" },
  telegram: { label: "Telegram", pkg: "org.telegram.messenger", url: "https://web.telegram.org/" },
  spotify: { label: "Spotify", pkg: "com.spotify.music", url: "https://open.spotify.com/" },
  gmail: { label: "Gmail", pkg: "com.google.android.gm", url: "https://mail.google.com/" },
  maps: { label: "Maps", pkg: "com.google.android.apps.maps", url: "https://maps.google.com/" },
  chrome: { label: "Chrome", pkg: "com.android.chrome", url: "https://www.google.com/" },
  crome: { label: "Chrome", pkg: "com.android.chrome", url: "https://www.google.com/" }
};
function miniSiteForName(name) {
  const key = String(name || "").toLowerCase().trim();
  return MINI_SITES[key] || null;
}
function miniSurfaceForGoal(goal, targets) {
  // User app tasks are native phone apps — never .com setup pages.
  return "main";
}
async function phoneScreenInfo(owner, priority, surface) {
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return { text: "", package: "", app: "", reason: "no-shell" };
  try {
    const r = await phoneCtl(surface === "mini" ? "mini_screen" : "screen", "{}", owner || "legacy", priority == null ? 60 : priority);
    return {
      text: String((r && (r.text || r.say)) || ""),
      package: String((r && r.package) || ""),
      app: String((r && r.app) || ""),
      reason: String((r && r.reason) || "")
    };
  } catch { return { text: "", package: "", app: "", reason: "exec-threw" }; }
}
async function phoneScreenText(owner, priority, surface) { return (await phoneScreenInfo(owner, priority, surface)).text; }
const PHONE_TARGET_PACKAGES = {
  instagram: "com.instagram.android", insta: "com.instagram.android",
  youtube: "com.google.android.youtube", whatsapp: "com.whatsapp",
  facebook: "com.facebook.katana", telegram: "org.telegram.messenger",
  spotify: "com.spotify.music", gmail: "com.google.android.gm",
  maps: "com.google.android.apps.maps", chrome: "com.android.chrome",
  crome: "com.android.chrome"
};
function phoneTargetsForGoal(goal) {
  const g = String(goal || "").toLowerCase();
  const out = [];
  for (const name of Object.keys(PHONE_TARGET_PACKAGES)) {
    if (new RegExp("\\b" + name.replace(" ", "\\s+") + "\\b").test(g)) {
      const pkg = PHONE_TARGET_PACKAGES[name];
      if (!out.includes(pkg)) out.push(pkg);
    }
  }
  return out;
}
function phoneForegroundAllowed(targets, pkg) {
  if (!targets || !targets.length) return true;
  const p = String(pkg || "");
  if (!p) return false;
  if (["android", "com.android.systemui", "com.android.permissioncontroller",
    "com.google.android.permissioncontroller", "com.android.packageinstaller",
    "com.google.android.packageinstaller", "com.android.intentresolver",
    "com.google.android.intentresolver"].includes(p)) return true;
  return targets.includes(p);
}
async function phoneTaskLease(goal, targets, owner, priority, surface, ttlMs, keepOpen) {
  try {
    return await phoneCtl("task_lease", JSON.stringify({
      goal: String(goal || "").slice(0, 160), targets: targets || [],
      owner: owner || currentPhoneOwner, priority: priority == null ? currentPhonePriority : priority,
      surface: surface || currentPhoneSurface, ttlMs: ttlMs || 45000, keepOpen: !!keepOpen
    }), owner, priority);
  } catch { return null; }
}
async function phoneTaskDone(ok, say, owner, priority, keepOpen) {
  try {
    return await phoneCtl("task_done", JSON.stringify({
      ok: !!ok, say: String(say || ""), owner: owner || currentPhoneOwner,
      priority: priority == null ? currentPhonePriority : priority, keepOpen: !!keepOpen
    }), owner, priority);
  } catch { return null; }
}
async function execPhoneAction(action, ctx) {
  // Executes ONE brain action. Web-capable work runs in Julie's own
  // mini browser surface, so Ajju's main screen stays his. Native-only
  // work uses Accessibility on the main display with the foreground
  // guard. Password actions are not executed here.
  const owner = (ctx && ctx.owner) || currentPhoneOwner;
  const priority = ctx && ctx.priority != null ? ctx.priority : currentPhonePriority;
  const surface = (ctx && ctx.surface) || currentPhoneSurface;
  const goal = (ctx && ctx.goal) || "";
  const targets = (ctx && ctx.targets) || [];
  const screen = async () => phoneScreenInfo(owner, priority, surface);
  const withScreen = async (base) => {
    if (base && base.screenText != null) return base;
    const info = await screen();
    return { ...base, screenText: info.text, screenPackage: info.package, screenApp: info.app, screenReason: info.reason };
  };
  const fromResult = (r, fallbackDetail) => ({
    ok: !!(r && r.ok),
    detail: String((r && (r.say || r.reason)) || fallbackDetail || ""),
    reason: String((r && r.reason) || ""),
    screenText: r && r.text != null ? String(r.text || "") : null,
    screenPackage: String((r && r.package) || ""),
    screenApp: String((r && r.app) || ""),
    url: String((r && r.url) || "")
  });
  try {
    if (surface === "mini") {
      if (action.action === "goto") {
        const r = await phoneCtl("mini_open", JSON.stringify({
          url: action.url, goal: goal || "Julie mini screen", targets,
          package: targets[0] || "com.android.chrome", app: "Chrome"
        }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "open_app") {
        const site = miniSiteForName(action.text);
        if (!site) return { ok: false, detail: "mini site ledu", reason: "mini_site_missing", screenText: "" };
        const r = await phoneCtl("mini_open", JSON.stringify({
          url: site.url, goal: goal || (site.label + " mini screen lo"),
          targets: [site.pkg], package: site.pkg, app: site.label
        }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "tap_text") {
        const r = await phoneCtl("mini_tap", JSON.stringify({ text: String(action.text || "") }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "type") {
        const r = await phoneCtl("mini_type", JSON.stringify({
          text: String(action.text || ""), password: false
        }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "scroll") {
        const r = await phoneCtl("mini_scroll", JSON.stringify({ dir: action.dir === "up" ? "up" : "down" }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "back") {
        const r = await phoneCtl("mini_back", "{}", owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "wait") {
        await new Promise(res => setTimeout(res, Math.max(0, Math.min(10000, Math.floor(+action.ms || 0)))));
        return withScreen({ ok: true, detail: "" });
      }
      if (action.action === "screen") return withScreen({ ok: true, detail: "" });
      if (action.action === "ask_human") {
        const said = await new Promise(res => { startVoiceAllow({ text: String(action.prompt || ""), onYes: () => res(true), onNo: () => res(false), alive: () => phoneRunning }); });
        return withScreen({ ok: said, detail: said ? "user said yes" : "user said no" });
      }
      return { ok: false, detail: "unknown-action", screenText: "" };
    }

    if (action.action === "goto") {
      const r = await openUrl(phoneChromeIntent(action.url));
      await new Promise(res => setTimeout(res, 2500));
      return withScreen({ ok: r !== "blocked", detail: String(r || ""), url: action.url });
    }
    const p = divyaPlugin();
    if (!p || !p.phoneControl) return { ok: false, detail: "no-shell", screenText: "" };
    if (action.action === "open_app") { const r = await phoneCtl("open_app", String(action.text || ""), owner, priority); await new Promise(res => setTimeout(res, 1500)); return withScreen(fromResult(r)); }
    if (action.action === "tap_text") { const r = await phoneCtl("tap_text", String(action.text || ""), owner, priority); await new Promise(res => setTimeout(res, 800)); return withScreen(fromResult(r)); }
    if (action.action === "type") { const r = await phoneCtl("type", String(action.text || ""), owner, priority); return withScreen(fromResult(r)); }
    if (action.action === "scroll") { const r = await phoneCtl(action.dir === "up" ? "scroll_up" : "scroll_down", "", owner, priority); return withScreen(fromResult(r)); }
    if (action.action === "back") { const r = await phoneCtl("back", "", owner, priority); return withScreen(fromResult(r)); }
    if (action.action === "wait") { await new Promise(res => setTimeout(res, Math.max(0, Math.min(10000, Math.floor(+action.ms || 0))))); return withScreen({ ok: true, detail: "" }); }
    if (action.action === "screen") return withScreen({ ok: true, detail: "" });
    if (action.action === "ask_human") {
      const said = await new Promise(res => { startVoiceAllow({ text: String(action.prompt || ""), onYes: () => res(true), onNo: () => res(false), alive: () => phoneRunning }); });
      return withScreen({ ok: said, detail: said ? "user said yes" : "user said no" });
    }
    return { ok: false, detail: "unknown-action", screenText: "" };
  } catch { return { ok: false, detail: "exec-threw", screenText: "" }; }
}
let phoneDriverIdCache = "";
function phoneDriverId() {
  if (phoneDriverIdCache) return phoneDriverIdCache;
  const ctx = (typeof window !== "undefined" && window.__juliePhoneBridge) ? "bubble" : "main";
  try { phoneDriverIdCache = ctx + "-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
  catch { phoneDriverIdCache = ctx + "-driver"; }
  return phoneDriverIdCache;
}
function phoneDetectChooser(text) {
  // Android app-chooser dialog ("Open with" / "Choose an app" /
  // "Complete action using" + "Just once" / "Always"). Returns the
  // chooser state so the brain sees it explicitly (not as a generic
  // screen) and its chooser rule fires. Returns null when no chooser.
  const t = String(text || "");
  if (!/(open with|choose an app|complete action using|just once)/i.test(t)) return null;
  const lines = t.split(/\n/).map(s => s.trim()).filter(s => s.length > 1 && s.length < 60);
  const opts = lines.filter(s => !/^(open with|choose an app|complete action using|just once|always)$/i.test(s)).slice(0, 6);
  return { isChooser: true, options: opts };
}
async function runPhoneTask(taskId, base) {
  // The chat phone-task step loop. The route is fixed here, so no
  // caller can point this driver at server-setup tasks.
  const B = "phone-task";
  if (phoneTaskUserClosed.has(taskId)) return;
  if (!divyaPlugin() || !divyaPlugin().phoneControl) {
    await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: t("phoneNoShell") } }).catch(() => {});
    return;
  }
  phoneRunning = true;
  const taskInfo = await api(B + "?id=" + encodeURIComponent(taskId)).catch(() => null);
  const goal = String((taskInfo && taskInfo.task && taskInfo.task.goal) || "Phone task");
  const targets = phoneTargetsForGoal(goal);
  const owner = "chat:" + taskId;
  const priority = 80;
  const surface = miniSurfaceForGoal(goal, targets);
  const ctx = { owner, priority, surface, goal, targets };
  currentPhoneOwner = owner;
  currentPhonePriority = priority;
  currentPhoneSurface = surface;
  const lease = await phoneTaskLease(goal, targets, owner, priority, surface, 120000);
  if (lease && lease.reason === "preempted_by_user_task") { phoneRunning = false; return; }
  let snapshot = { url: "", title: "", text: "", elements: [], chooser: null, foregroundPackage: surface === "mini" ? (targets[0] || "mini.browser") : "", foregroundApp: surface === "mini" ? "Julie mini screen" : "", surface };
  let last = null;
  try {
    for (let i = 0; i < 60; i++) {
      const leaseNow = await phoneTaskLease(goal, targets, owner, priority, surface, 120000);
      if (leaseNow && leaseNow.reason === "preempted_by_user_task") break;
      // If Ajju switched to his own app, do not call the brain with
      // that app's text and do not act there. Keep the mini task
      // alive locally and resume when the target app returns.
      if (surface !== "mini" && snapshot.foregroundPackage && !phoneForegroundAllowed(targets, snapshot.foregroundPackage)) {
        let resumed = false;
        for (let w = 0; w < 10; w++) {
          await new Promise(res => setTimeout(res, 3000));
          if (w < 5) await phoneTaskLease(goal, targets, owner, priority, surface, 120000);
          const info = await phoneScreenInfo(owner, priority, surface);
          if (info.reason === "preempted_by_user_task") break;
          if (info.package && phoneForegroundAllowed(targets, info.package)) {
            snapshot = { ...snapshot, text: phoneRedactSnapshot(info.text || ""), chooser: phoneDetectChooser(info.text || ""), foregroundPackage: info.package, foregroundApp: info.app || "" };
            resumed = true;
            break;
          }
        }
        if (!resumed) break;
      }
      let d = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        d = await api(B + "/step", { method: "POST", json: { id: taskId, snapshot, last, driver: phoneDriverId() } }).catch(() => null);
        if (d && d.ok) break;
        if (attempt < 4) await new Promise(res => setTimeout(res, 3000));
      }
      if (!d || !d.ok) { await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: (d && d.error) || "brain step failed" } }).catch(() => {}); break; }
      if (d && d.busy) break; // another driver holds the lock — yield; the next poll retries
      const action = d.action || {};
      if (action.action === "done") { await phoneTaskDone(true, action.answer || "Task ayipoyindhi ✓", owner, priority); await api(B + "/result", { method: "POST", json: { id: taskId, state: "done" } }).catch(() => {}); if (action.answer) toast(String(action.answer).slice(0, 200), true); break; }
      if (action.action === "fail") { await phoneTaskDone(false, action.reason || "Task avvaledhu", owner, priority); await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: action.reason || "failed" } }).catch(() => {}); toast(t("phoneFail") + ": " + String(action.reason || "").slice(0, 120), false); break; }
      const res = await execPhoneAction(action, ctx);
      snapshot = { url: res.url || snapshot.url, title: "", text: phoneRedactSnapshot(res.screenText || ""), elements: [], chooser: phoneDetectChooser(res.screenText || ""), foregroundPackage: res.screenPackage || snapshot.foregroundPackage || "", foregroundApp: res.screenApp || snapshot.foregroundApp || "", surface };
      last = { op: action.action, ok: res.ok, detail: res.detail || "" };
      if (res.reason === "preempted_by_user_task") break;
      if (res.reason === "mini_closed_by_user" || res.reason === "mini_closed") {
        phoneTaskUserClosed.add(taskId);
        await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: "user closed Julie mini screen" } }).catch(() => {});
        break;
      }
      if (!res.ok && action.action !== "ask_human") {
        // One failed op is feedback for the brain (it sees it as the
        // last result next step); the loop continues so the brain can
        // retry differently or fail honestly.
      }
    }
  } finally { phoneRunning = false; }
}
/* v206: learn from a video — Julie watches a screen recording and
   does it as-is on the phone herself. The video is NEVER uploaded:
   the app samples up to 12 frames locally (video element + canvas)
   and only the frames go to POST /api/learn/video, which drops them
   after reading. The Worker returns the ordered step list; the user
   taps once to start, then the driver below executes each step:
   vision BEFORE (ground the target — an uncertain target stops the
   task, never a blind tap), shell action, vision AFTER (the next
   step's target must be visible, or the screen must have changed
   for the last step). A failed step or a failed verification stops
   the task and the Worker records why. Display size for the vision
   call is window.screen x devicePixelRatio (a v1 approximation —
   the shell re-validates the target on the real display before any
   gesture, so a small error is caught, never blindly executed). */
let vlSteps = [], vlTaskId = "", vlRunning = false;
function vlDisplaySize(imgW, imgH) {
  // Phone display pixels for the vision endpoint's scaling. The
  // capture image is scaled (max width 720), so the image dims are
  // NOT the display dims. window.screen (CSS px) x devicePixelRatio
  // is the display size on the phone; fall back to the image dims
  // (desktop browser — no shell there anyway).
  try {
    const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const sw = Math.round((window.screen.width || 0) * dpr), sh = Math.round((window.screen.height || 0) * dpr);
    if (sw > 0 && sh > 0) return { w: sw, h: sh };
  } catch {}
  return { w: imgW || 0, h: imgH || 0 };
}
async function vlSampleFrames(file) {
  // Sample up to 12 frames from the video, locally. Returns
  // [{t (ms), image (base64 jpeg)}] or [] on failure. The video
  // element decodes it; the canvas draws each frame at max 720px.
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error("load")); });
    const dur = (v.duration && isFinite(v.duration)) ? v.duration : 0;
    if (!dur || !v.videoWidth) return [];
    const n = 12, frames = [];
    const cw = Math.min(720, v.videoWidth), ch = Math.round(v.videoHeight * (cw / v.videoWidth));
    const c = document.createElement("canvas"); c.width = cw; c.height = ch;
    const ctx = c.getContext("2d");
    for (let i = 0; i < n; i++) {
      const t = dur * (i + 0.5) / n;
      v.currentTime = t;
      await new Promise(res => { v.onseeked = res; setTimeout(res, 400); });
      try { ctx.drawImage(v, 0, 0, cw, ch); } catch { continue; }
      const du = c.toDataURL("image/jpeg", 0.7);
      const b64 = du.indexOf(",") >= 0 ? du.slice(du.indexOf(",") + 1) : "";
      if (b64) frames.push({ t: Math.round(t * 1000), image: b64 });
    }
    return frames;
  } catch { return []; }
  finally { try { URL.revokeObjectURL(url); } catch {} }
}
function vlRenderSteps() {
  const box = $("#vlSteps"), list = $("#vlStepsList"); if (!box || !list) return;
  if (!vlSteps.length) { box.hidden = true; return; }
  box.hidden = false; list.innerHTML = "";
  vlSteps.forEach((s, i) => {
    const row = document.createElement("div"); row.className = "row";
    const left = document.createElement("div");
    const b = document.createElement("b"); b.textContent = (i + 1) + ". " + s.action + " — " + (s.target || s.app || "");
    const sub = document.createElement("div"); sub.className = "muted small";
    sub.textContent = (s.text ? "type: " + s.text + " · " : "") + (s.app ? s.app : "");
    left.append(b, sub); row.append(left); list.appendChild(row);
  });
}
async function vlLearn() {
  const msg = $("#vlMsg"), file = ($("#vlFile") || {}).files ? $("#vlFile").files[0] : null;
  if (!file) { if (msg) msg.textContent = t("vlNoFile"); return; }
  if (msg) msg.textContent = t("vlLearning");
  const frames = await vlSampleFrames(file);
  if (!frames.length) { if (msg) msg.textContent = t("vlNoSteps"); return; }
  const d = await api("learn/video", { method: "POST", json: { frames, taskId: "learn-" + Date.now() } }).catch(() => ({}));
  if (!d || !d.ok || !Array.isArray(d.steps) || !d.steps.length) { if (msg) msg.textContent = (d && d.error) || t("vlNoSteps"); vlSteps = []; vlRenderSteps(); return; }
  vlSteps = d.steps;
  if (msg) msg.textContent = "";
  vlRenderSteps();
}
async function vlCapture() {
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return null;
  try { const r = await p.phoneControl({ op: "vision_capture", text: "" }); if (!r || !r.ok || !r.image) return null; return { image: String(r.image), w: Math.floor(+r.width || 0), h: Math.floor(+r.height || 0) }; } catch { return null; }
}
async function vlVision(cap, target, text, taskId) {
  // Ground one target with the Worker vision endpoint. Returns the
  // action ({type, x, y, ...}) or null when uncertain / unavailable.
  const ds = vlDisplaySize(cap.w, cap.h);
  const d = await api("phone/vision", { method: "POST", json: { image: cap.image, width: cap.w, height: cap.h, screenW: ds.w, screenH: ds.h, target, text: text || "", taskId: taskId || "video-learn" } }).catch(() => null);
  if (!d || !d.ok || d.uncertain || !d.action) return null;
  return d.action;
}
async function vlExecStep(step, verifyTarget, taskId) {
  // Execute ONE learned step: vision BEFORE, shell action, vision
  // AFTER. Returns {ok, visionOk, detail}. A null vision (uncertain)
  // stops the task — never a blind tap.
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return { ok: false, visionOk: true, detail: "no-shell" };
  const before = await phoneScreenText();
  try {
    if (step.action === "open") {
      const r = await p.phoneControl({ op: "open_app", text: String(step.app || step.target || "") });
      if (!(r && r.ok)) return { ok: false, visionOk: true, detail: String((r && (r.say || r.reason)) || "open failed") };
    } else if (step.action === "tap" || step.action === "type") {
      const cap = await vlCapture();
      if (!cap) return { ok: false, visionOk: false, detail: "no-capture" };
      const action = await vlVision(cap, step.target, step.action === "type" ? step.text : "", taskId);
      if (!action) return { ok: false, visionOk: false, detail: "target not found on the live screen" };
      const act = await p.phoneControl({ op: "vision_act", text: JSON.stringify(action) });
      if (!act || !act.ok) return { ok: false, visionOk: !(act && act.uncertain), detail: String((act && (act.say || act.reason)) || "vision_act failed") };
    } else if (step.action === "scroll" || step.action === "back" || step.action === "wait") {
      const res = await execPhoneAction({ action: step.action, dir: "down", ms: 1000, text: "" });
      if (!res.ok) return { ok: false, visionOk: true, detail: res.detail || "exec failed" };
    } else return { ok: false, visionOk: true, detail: "unknown-action" };
    // --- verify AFTER: the next step's target must be visible, or
    // (last step) the screen text must have changed. ---
    await new Promise(res => setTimeout(res, 900));
    if (verifyTarget) {
      const cap2 = await vlCapture();
      if (!cap2) return { ok: false, visionOk: false, detail: "no-capture-after" };
      const v2 = await vlVision(cap2, verifyTarget, "", taskId);
      if (!v2) return { ok: false, visionOk: false, detail: "next step not visible after this step" };
    } else {
      const after = await phoneScreenText();
      if (after === before) return { ok: false, visionOk: false, detail: "screen did not change after this step" };
    }
    return { ok: true, visionOk: true, detail: "" };
  } catch { return { ok: false, visionOk: true, detail: "exec-threw" }; }
}
async function runVideoLearnTask(taskId) {
  if (!divyaPlugin() || !divyaPlugin().phoneControl) {
    await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "failed", detail: t("vlNoShell") } }).catch(() => {});
    const m = $("#vlMsg"); if (m) m.textContent = t("vlNoShell");
    return;
  }
  vlRunning = true;
  const prog = $("#vlProg"), progText = $("#vlProgText"), progList = $("#vlProgList"), msg = $("#vlMsg");
  if (prog) prog.hidden = false;
  let last = null;
  try {
    for (let i = 0; i < 20; i++) {
      const d = await api("learn/video/task/step", { method: "POST", json: { id: taskId, last } }).catch(() => ({}));
      if (!d || !d.ok) { await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "failed", detail: (d && d.error) || "brain step failed" } }).catch(() => {}); break; }
      const task = d.task || {};
      if (progText) progText.textContent = t("vlRunning") + " " + (task.cur || 0) + "/" + (task.total || 0);
      if (progList) { progList.innerHTML = ""; (task.steps || []).forEach((s, j) => { const row = document.createElement("div"); row.className = "row"; const b = document.createElement("b"); b.textContent = (j + 1) + ". " + s.action + " — " + s.target + (s.ok ? " ✓" : ""); row.append(b); progList.appendChild(row); }); }
      const action = d.action || {};
      if (action.action === "done") { await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "done" } }).catch(() => {}); if (msg) msg.textContent = t("vlDone"); break; }
      if (action.action === "fail") { await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "failed", detail: action.reason || "failed" } }).catch(() => {}); if (msg) msg.textContent = t("vlFailed") + " — " + (action.reason || ""); break; }
      const step = d.step || {};
      const res = await vlExecStep(step, d.verifyTarget || "", taskId);
      last = { op: step.action || "step", ok: res.ok, visionOk: res.visionOk, detail: res.detail || "" };
      if (!res.ok) { if (msg) msg.textContent = t("vlFailed") + " — " + (res.detail || ""); continue; }
    }
  } finally { vlRunning = false; }
}
async function vlStart() {
  if (!vlSteps.length) return;
  const msg = $("#vlMsg");
  const d = await api("learn/video/task", { method: "POST", json: { steps: vlSteps, source: "video" } }).catch(() => ({}));
  if (!d || !d.ok || !d.task) { if (msg) msg.textContent = (d && d.error) || t("netErr"); return; }
  vlTaskId = d.task.id;
  runVideoLearnTask(vlTaskId).catch(() => {});
}
$("#vlPickBtn") && ($("#vlPickBtn").onclick = () => { const f = $("#vlFile"); if (f) f.click(); });
$("#vlLearnBtn") && ($("#vlLearnBtn").onclick = () => vlLearn());
$("#vlStartBtn") && ($("#vlStartBtn").onclick = () => vlStart());
/* v51 (R55): Setup bottom — "Your keys (N)": every saved key with its
   working status and how it connected (Manual / Julie added). Display
   only; the Worker never sends a key value. */
let keysState = null;
async function loadKeys() {
  try { const d = await api("setup/keys"); keysState = d && d.ok ? d : null; } catch { keysState = null; }
  renderKeys();
}
function renderKeys() {
  const title = $("#keysTitle"), list = $("#keysList"), none = $("#keysNone");
  if (!title || !list) return;
  const rows = (keysState && keysState.keys) || [];
  title.textContent = t("keysTitle", keysState ? keysState.count : 0);
  list.innerHTML = "";
  rows.forEach(r => {
    const row = document.createElement("div"); row.className = "row";
    const left = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = r.name + (r.version && r.version !== r.name ? " — " + r.version : "");
    const sub = document.createElement("div"); sub.className = "muted small";
    sub.textContent = r.ok ? t("keyWorking") : t("keyNotWorking");
    left.append(b, sub);
    const pill = document.createElement("span"); pill.className = "pill";
    pill.textContent = r.source === "manual" ? t("keySrcManual") : t("keySrcDivya");
    row.append(left, pill);
    list.appendChild(row);
  });
  if (none) none.hidden = rows.length > 0;
  const working = rows.filter(r => r.ok).length, total = rows.length || working;
  const rc = $("#setupReadyCount"); if (rc) rc.textContent = total ? `${working} / ${total}` : "–";
  const rb = $("#setupReadyBar"); if (rb) rb.style.width = (total ? Math.round((working / total) * 100) : 0) + "%";
  const cc = $("#setupChatChip"); if (cc) { cc.textContent = total ? `${working} ${t("readyT")}` : "–"; cc.className = "pill " + (working ? "ok" : "wait"); }
  const vc = $("#setupVideoChip"); if (vc) { const kon = !!(kaggleState && kaggleState.set); vc.textContent = kon ? "Kaggle ✓" : t("setupChipT"); vc.className = "pill " + (kon ? "ok" : "wait"); }
  const voc = $("#setupVoiceChip"); if (voc) { voc.textContent = voiceById(S.voiceId).name; voc.className = "pill ok"; }
  renderCfToken();
}
/* MODELS FIX (Ajju 2026-12-07): the real stored-model count, from the
   Worker — never a cached guess. setup/model-health is called on Setup
   open and after any key/model change (never polled: it live-probes up
   to 11 providers). It shows "Chat models: N", names any invalid key
   plainly (provider + paste route, never a login), and says plainly
   when no models are loaded at all. Key values are never shown. */
let modelHealthState = null;
async function loadModelHealth() {
  try { const d = await api("setup/model-health"); modelHealthState = d && d.ok ? d : null; } catch { modelHealthState = null; }
  renderModelHealth();
}
function renderModelHealth() {
  const el = $("#modelHealth"); if (!el) return;
  const d = modelHealthState;
  if (!d) { el.textContent = ""; return; }
  const parts = [t("modelHealthT", d.models || 0)];
  if ((d.models || 0) === 0 && (d.keys || 0) === 0 && !(d.invalid && d.invalid.length)) parts.push(t("modelHealthNone"));
  (d.invalid || []).forEach(iv => parts.push(t("modelHealthInvalid", iv.name)));
  el.textContent = parts.join(" ");
}
$("#consent").onchange = e => { S.consent = e.target.checked; store.set("consent", S.consent); syncOneTapBtn(); };
function needConsent(then) {
  if (S.consent) return true;
  const allowFn = () => { S.consent = true; store.set("consent", true); $("#consent").checked = true; then && then(); };
  sheet(t("needConsent"), [{ label: t("allow"), primary: true, fn: allowFn }, { label: t("cancel") }], { text: t("needConsent") + " " + t("voiceAllowHint"), onYes: allowFn });
  return false;
}
/* v48 (R54): the per-provider paste/save helpers, the OpenRouter OAuth
   detour and the voice guide were removed with the provider cards —
   manual setup is now only the Add Model form above (and chat). */

/* ---------- R48 login-time setup prompt ----------
   After login, ask the Worker whether setup is actually needed:
   GET setup/status -> {needsSetup, state, steps[]} (v38 Worker shape).
   Only then show the one-allow prompt — never on every login, never once
   setup is done. Allow -> setup/start + the chat mini-box with live
   per-step progress. Decline -> limited mode (chat still works with the
   shared brain if available); the Setup screen (bottom of the drawer) can
   start it later. The prompt comes back only when chat itself fails while
   setup is still needed (send() calls checkSetupPrompt(true)) — never a
   dead-end, never a nag. */
let setupPromptShown = false;
async function checkSetupPrompt(force) {
  if (setupPromptShown || !S.token) return false;
  let d = null;
  try { d = await api("setup/status"); } catch { return false; }
  if (!d || !d.ok) return false;
  if (Array.isArray(d.autoLog)) { lastAutoLog = d.autoLog; renderAutoLog(); }
  // v106: never ask "shall I set everything up?" while a setup (or a
  // browse) is ALREADY running — needsSetup stays true until the first
  // key lands, so a first-ever run in progress re-triggered the prompt
  // over its own progress box (parity sweep screenshot).
  if (d.active) return false;
  // v38 shape: needsSetup + steps[]. Pre-v38 shape has no needsSetup — derive
  // it from {active, finished, keys} (see setupNeedsFrom).
  const needs = d.needsSetup ?? setupNeedsFrom(d);
  if (!needs) return false;
  if (!force && store.get("setupDeclined", false)) return false;
  setupPromptShown = true;
  renderSetupNotice();
  return true;
}
/* v65 (D1, Ajju POPUP RULE): the setup prompt is a normal IN-CHAT message
   (same .setup-box pattern as setup progress) — never a global sheet.
   It lives inside #msgs, so it can never cover the composer or the tab
   bar, never appears on the Setup screen (no duplicate of its own start
   button), and never hides account rows on Connect. */
let setupNoticeEl = null;
function renderSetupNotice() {
  const host = $("#msgs"); if (!host) return;
  if (setupNoticeEl && document.body.contains(setupNoticeEl)) return;
  $("#msgs .empty")?.remove();
  const d = document.createElement("div");
  d.className = "msg bot setup-box setup-notice";
  const p = document.createElement("div"); p.textContent = t("setupAsk"); d.appendChild(p);
  const row = document.createElement("div"); row.className = "act";
  let va = null; // v202: voice Allow — the same grant/decline by voice, no tap needed
  const doGo = () => { store.del("setupDeclined"); d.remove(); setupNoticeEl = null; startOneTapSetup(true); };
  const doLater = () => { store.set("setupDeclined", true); setupPromptShown = false; d.remove(); setupNoticeEl = null; toast(t("gsDeclined")); };
  const go = document.createElement("button"); go.className = "pill go"; go.textContent = t("setupAllow");
  go.onclick = () => { if (!va || va.done || va.resolve("tap")) doGo(); };
  const later = document.createElement("button"); later.className = "pill"; later.textContent = t("later");
  later.onclick = () => { if (!va || va.done || va.resolve("tap")) doLater(); };
  row.append(go, later); d.appendChild(row);
  host.appendChild(d); setupNoticeEl = d;
  host.scrollTop = host.scrollHeight;
  va = startVoiceAllow({ text: t("setupAsk") + " " + t("voiceAllowHint"), onYes: doGo, onNo: doLater, alive: () => setupNoticeEl === d && document.body.contains(d) });
}
/* Pre-v38 setup/status shape {active, finished, keys}: setup is needed when
   no setup run is active, no finished "done" is recorded, and no provider
   key is saved yet. */
function setupNeedsFrom(d) {
  if (d.active) return false;
  if (d.finished && d.finished.state === "done") return false;
  const keys = d.keys || {};
  return !["groq", "openrouter", "gemini"].every(id => keys[id]);
}

/* v39 (D4): Setup page state banner — the page used to show only the 6 key
   rows (all "Not set") with no word on the setup run itself, so a run that
   died hours ago still looked "running" in chat. The banner shows the real
   setup/status state; stalled/failed get a Retry that restarts one-tap setup. */
/* Host failover: the user's server pool. The primary serves the list;
   the app caches it on-device so shifting works while the primary is
   down. A backup server is the user's OWN free Cloudflare copy —
   Julie provisions it after one Allow (sign-in stays the user's). */
async function loadServers() {
  if (!S.token || activeServerId() !== "primary") { renderServerPool(); return; }
  let backupCount = null;
  try {
    const d = await api("servers");
    if (d && d.ok && Array.isArray(d.servers)) {
      backupCount = d.servers.length;
      if (d.servers.length) {
        const list = [PRIMARY_SERVER, ...d.servers.map(x => ({ id: x.id, name: x.name, bases: [x.base] }))];
        if (apiPool.setServers(list)) localStorage.setItem("dv_pool_servers", JSON.stringify(list));
      }
    }
  } catch {}
  renderServerPool();
  maybeAskBackup(backupCount);
}
/* Right after install / first sign-in, ask one Allow for one backup
   on the user's existing account (authorized token only; the Worker
   stays pending without one). Asked once per install. */
let backupAsked = false;
function maybeAskBackup(backupCount) {
  if (backupAsked || backupCount === null || backupCount >= 1 || S.consent) return;
  try { if (localStorage.getItem("dv_backup_ask")) return; } catch {}
  backupAsked = true;
  try { localStorage.setItem("dv_backup_ask", "1"); } catch {}
  const go = async () => {
    saveAllowLocal();
    try {
      const d = await api("servers/provision", { method: "POST", json: { consent: true } });
      if (d && d.ok) { toast(t("serverSetupStart"), true); loadSetupState(); pollSetup(); }
      else if (d && d.needsToken) { location.hash = "#/setup"; setTimeout(() => focusCfTokenCard(d.error || t("cfTokenNeed")), 300); }
      else toast((d && d.error) || t("netErr"), true);
    } catch { toast(t("netErr"), true); }
  };
  sheet(t("serverSetupAsk"), [{ label: t("allow") || "Allow", primary: true, fn: go }, { label: t("later") }], { text: t("serverSetupAsk") + " " + t("voiceAllowHint"), onYes: go });
}
/* v220: multi-server auto-add removed. One authorized server only;
   pool exhaustion never provisions more accounts or servers. */
async function maybeAutoAddServers() { return; }
function renderServerPool() {
  const list = $("#serverPoolList"); if (!list) return;
  const st = apiPool.getState();
  list.innerHTML = st.servers.map(x => `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">▦</div><div class="pt"><b>${esc(x.name)}</b><span class="muted small">${x.active ? t("serverActive") : x.down ? t("serverDown") : ""}</span></div></div>${x.active ? `<span class="pill ok">${esc(t("liveT"))}</span>` : ""}</div>`).join("");
  const none = $("#serverPoolNone"); if (none) none.hidden = st.servers.length > 1;
  const btn = $("#serverSetupBtn"); if (btn) btn.disabled = st.servers.length >= 2;
}
function focusCfTokenCard(msgText) {
  const card = $("#cfTokenCard"); if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  const msg = $("#cfTokenMsg"); if (msg && msgText) msg.textContent = msgText;
  const keyEl = $("#cfTokenKey"); if (keyEl && !keyEl.closest(".fld")?.hidden) setTimeout(() => keyEl.focus(), 350);
}
function saveAllowLocal() { S.consent = true; store.set("consent", true); const cb = $("#consent"); if (cb) cb.checked = true; syncOneTapBtn(); }
async function startServerSetup() {
  // v235 direct token card: no token yet -> straight to the card
  // (right under Servers), no Allow sheet, no hunting. Saving the
  // token auto-starts setup under that one Allow.
  const row = cfTokenRow();
  if (keysState && !(row && row.ok)) { focusCfTokenCard(t("cfTokenNeed")); return; }
  // One Allow covers the whole first setup (server included): when
  // consent is already on file, provision directly — no second sheet.
  if (S.consent) {
    try {
      const d = await api("servers/provision", { method: "POST", json: {} });
      if (d && d.ok) { toast(t("serverSetupStart"), true); loadSetupState(); pollSetup(); return; }
      if (d && d.needsToken) { focusCfTokenCard(d.error || t("cfTokenNeed")); return; }
      if (d && /Allow/.test(String(d.error || ""))) { /* fall through to the sheet */ }
      else { toast((d && d.error) || t("netErr"), true); return; }
    } catch { toast(t("netErr"), true); return; }
  }
  const go = async () => {
    saveAllowLocal(); // one Allow saved + reused, even if pending
    try {
      const d = await api("servers/provision", { method: "POST", json: { consent: true } });
      if (d && d.ok) { toast(t("serverSetupStart"), true); loadSetupState(); pollSetup(); }
      else if (d && d.needsToken) { toast(d.error || t("cfTokenNeed"), true); focusCfTokenCard(d.error || t("cfTokenNeed")); }
      else toast((d && d.error) || t("netErr"), true);
    } catch { toast(t("netErr"), true); }
  };
  sheet(t("serverSetupAsk"), [{ label: t("allow") || "Allow", primary: true, fn: go }, { label: t("later") }], { text: t("serverSetupAsk") + " " + t("voiceAllowHint"), onYes: go });
}
let notifCacheAt = 0;
const notifVoiceAsked = new Set(); // v202: voice-ask each pending notification once per page load
function notifText(nt) { return nt.kind === "models" ? t("notifModels", nt.nextTarget || 0) : t("notifServers", nt.extra || 3); }
function notifShowError(reason) {
  const badge = $("#notifBadge"); if (badge) badge.hidden = true;
  const el = $("#notifList"); if (!el) return;
  el.innerHTML = `<p class="muted small">${esc(t("notifErr", reason))}</p>`;
}
async function loadNotifications(force) {
  // v199: notifications are primary-only (they live in the primary
  // state store) — the fetch bypasses the pool so a shift / hard-stop
  // can never swallow them. A failed fetch or a bad session is SHOWN
  // in the panel with the real cause, never a silent empty list —
  // Ajju 2026-12-07: the bell showed "Notifications levu" though the
  // notification existed server-side, and nothing said why.
  if (!S.token) { notifShowError(t("notifLogin")); return; }
  if (!force && Date.now() - notifCacheAt < 60000) return;
  let d = null, failReason = "";
  try { d = await api("notifications", { primary: true }); }
  catch (e) {
    failReason = (e && e.message === "login") ? t("notifLogin") : ((e && e.kind) || "network");
    if (e && Array.isArray(e.attempts) && e.attempts.length) failReason += " · " + e.attempts.map(a => (a.server || "") + ":" + (a.reason || "")).join(", ");
    notifShowError(failReason); return;
  }
  if (!d || !d.ok) { notifShowError((d && (d.error || ("HTTP " + d.status))) || "network"); return; }
  notifCacheAt = Date.now();
  const list = Array.isArray(d.notifications) ? d.notifications : [];
  const pending = list.filter(x => x.status === "pending");
  const badge = $("#notifBadge"); if (badge) { badge.textContent = String(pending.length); badge.hidden = !pending.length; }
  const el = $("#notifList"); if (!el) return;
  const show = list.filter(x => x.status === "pending" || x.status === "expired").slice(0, 10);
  el.innerHTML = show.length ? show.map(nt => { const days = Math.max(0, Math.ceil(((+nt.expiresAt || 0) - Date.now()) / 86400000)); const exp = nt.status === "expired"; return `<div class="notif-row"><div class="grow"><div class="d-desc">${esc(notifText(nt))}</div><div class="muted small">${esc(exp ? t("notifExpired") : t("notifExpires", days))}</div></div>${exp ? "" : `<button class="d-btn" data-notif-allow="${esc(nt.id)}">${esc(t("allow"))}</button><button class="d-btn ghost" data-notif-dismiss="${esc(nt.id)}">${esc(t("notifDismiss"))}</button>`}</div>`; }).join("") : `<p class="muted small">${esc(t("notifEmpty"))}</p>`;
  el.querySelectorAll("[data-notif-allow]").forEach(b => b.onclick = async () => { b.disabled = true; const r = await api("notifications/allow", { method: "POST", json: { id: b.dataset.notifAllow }, primary: true }).catch(() => ({})); toast(r && r.ok ? (r.reply || t("done")) : t("notifExpired"), !!(r && r.ok)); loadNotifications(true); loadSetupState(); });
  el.querySelectorAll("[data-notif-dismiss]").forEach(b => b.onclick = async () => { await api("notifications/dismiss", { method: "POST", json: { id: b.dataset.notifDismiss }, primary: true }).catch(() => {}); loadNotifications(true); });
  // v202: voice Allow — the first pending notification is also asked by
  // voice (once per notification per page load); a voice "yes" grants it,
  // a voice "no" dismisses it, exactly as the taps would.
  const firstPending = pending[0];
  if (firstPending && !notifVoiceAsked.has(firstPending.id)) {
    notifVoiceAsked.add(firstPending.id);
    const btn = [...el.querySelectorAll("[data-notif-allow]")].find(b => b.dataset.notifAllow === firstPending.id);
    const dis = [...el.querySelectorAll("[data-notif-dismiss]")].find(b => b.dataset.notifDismiss === firstPending.id);
    if (btn) voiceAllowForButton(btn, notifText(firstPending) + " " + t("voiceAllowHint"), () => { if (dis) dis.click(); }, () => document.body.contains(btn) && !btn.disabled);
  }
}
$("#notifBtn").onclick = () => { const panel = $("#notifPanel"); const open = panel.hidden; panel.hidden = !open; $("#notifBtn").setAttribute("aria-expanded", String(open)); if (open) loadNotifications(true); };
$("#notifClose").onclick = () => { $("#notifPanel").hidden = true; $("#notifBtn").setAttribute("aria-expanded", "false"); };
async function loadSetupState() {
  const card = $("#setupStateCard"); if (!card) return;
  let d = null;
  try { d = await api("setup/status"); } catch {}
  if (!d || !d.ok) { renderGmailConsentCard(null); card.hidden = true; const inote0 = $("#inviterNote"); if (inote0) inote0.hidden = true; return; }
  renderGmailConsentCard(d);
  const bl = $("#setupBatchLine"); if (bl) bl.textContent = d.batch ? t("batchLine", d.batch.models.count, d.batch.models.target, d.batch.servers.backups, d.batch.servers.cap) : "";
  // v88 (N2): the FULL provider step list renders here, on the Setup
  // screen only — chat shows a one-line summary instead.
  const slEl = $("#setupStepsList"); if (slEl) slEl.innerHTML = (Array.isArray(d.steps) ? d.steps : []).map(setupStepLabel).join("");
  const prEl = $("#setupProgressBox"); if (prEl) prEl.innerHTML = setupProgressHtml(d.progress);
  // v88 (F11): honest inviter-models status, from the same keyTier
  // resolution the chat brain uses (setup/status keyTier).
  const inote = $("#inviterNote"); if (inote) { const on = d.keyTier === "inviter"; inote.hidden = !on; if (on) $("#inviterNoteTxt").textContent = t("inviterModelsNote"); }
  const state = String(d.state || "").toLowerCase();
  const title = $("#setupStateTitle"), sub = $("#setupStateSub"), retry = $("#setupRetryBtn");
  const show = (t, s, canRetry, active) => { title.textContent = t; sub.textContent = s || ""; sub.hidden = !s; retry.hidden = !canRetry; card.hidden = false; }; // v87: status lives in this card's body only, not in any header
  if (state === "done") return show(t("setupDone"), "");
  if (state === "failed" || state === "stopped") return show(t("setupFailed"), "", true);
  if (state === "stalled" || d.stalled) return show(t("setupStalled"), t("setupStalledSub"), true);
  if (state.startsWith("paused")) {
    const step = (d.steps || []).find(s => s.state === "paused");
    // v40: on the email path the Worker reads the mail itself — the banner
    // shows the waiting / retry line, never the old "tap the link" note.
    const g = d.gmail ? String(d.gmail.state || "").toLowerCase() : "";
    const kind = step ? String(step.kind || step.pause || "").toLowerCase() : "";
    const emailKind = step && !["sms", "phone", "code", "signin", "captcha"].includes(kind);
    const sub = emailKind && (g === "no-mail-yet" || g === "ok") ? t("gmailWaitMail") : emailKind && (g === "error" || g === "no-link") ? t("gmailReadErr") : (step ? step.note || "" : "");
    // v50 (X4): an email pause is Julie working (she opens the link from
    // the mail herself) — never the "waiting for your one tap" wording.
    return show(emailKind ? t("setupHeroWaiting") : t("setupPaused"), sub, false, true);
  }
  if (state === "running" || d.active) {
    const step = (d.steps || []).find(s => s.state === "running");
    return show(t("setupRunning"), step ? step.note || "" : "", false, true);
  }
  card.hidden = true; // not-started: the one-tap button below is the CTA
}
/* v40: Gmail re-consent card on the Setup screen. Shown ONLY when the
   Worker says it cannot read mail (needs-scope / no-token) AND a setup is
   in progress (active / running / paused / stalled / failed, or needsSetup).
   Hidden when gmail is ok, when setup is done, and when no setup ever ran
   — a user who never started setup is never nagged. The button re-uses the
   Connect Google flow (connect/link google); after consent, pollSetup()
   picks up the new state and the setup resumes on its own. */
let gmailCardVoiceAsked = false; // v202: voice-ask the Gmail card once per showing
function renderGmailConsentCard(d) {
  const card = $("#gmailConsentCard"); if (!card) return;
  const g = d && d.gmail ? String(d.gmail.state || "").toLowerCase() : "";
  const needs = g === "needs-scope" || g === "no-token";
  const state = d ? String(d.state || "").toLowerCase() : "";
  const inSetup = !!(d && (d.active || d.needsSetup || d.steps || d.current || state === "running" || state.startsWith("paused") || state === "stalled" || state === "failed" || state === "stopped"));
  const showCard = needs && inSetup && state !== "done";
  card.hidden = !showCard;
  if (showCard) {
    $("#gmailConsentTitle").textContent = t("gmailConsentT");
    $("#gmailConsentSub").textContent = t("gmailConsentLine");
    $("#gmailConsentBtn").textContent = t("gmailAllowBtn");
  }
  // v202: voice Allow — a voice "yes" taps the Gmail Allow button (starts
  // the Google OAuth flow, exactly as the tap would); ask once per showing.
  if (showCard && !gmailCardVoiceAsked) {
    gmailCardVoiceAsked = true;
    voiceAllowForButton($("#gmailConsentBtn"), t("gmailConsentLine") + " " + t("voiceAllowHint"), null, () => !card.hidden && !!document.querySelector("#gmailConsentBtn"));
  } else if (!showCard) gmailCardVoiceAsked = false;
}
$("#setupRetryBtn") && ($("#setupRetryBtn").onclick = () => startOneTapSetup());
$("#gmailConsentBtn") && ($("#gmailConsentBtn").onclick = () => connectLink("google"));
/* ---------- plan ---------- */

/* ---------- MEMORY screen (v116, Nod Phase 1): visible memory ----------
   Reads /api/memory (umem facts + notes, hmem summaries) and lets the
   user edit or forget every item — the same stores the brain reads, so
   a fix here changes what Julie remembers everywhere. */
async function loadMemory() {
  const fEl = $("#memFacts"), nEl = $("#memNotes"), sEl = $("#memSummaries");
  if (!fEl || !nEl || !sEl) return;
  const st = $("#memStatus"); if (st) st.textContent = "";
  let d; try { d = await api("memory"); } catch { return; }
  if (!d || !d.ok) return;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const row = (kind, idx, field, title, text, source) => `
    <div class="mem-row" data-kind="${kind}" data-idx="${idx === null || idx === undefined ? "" : idx}" data-field="${esc(field || "")}">
      <div class="mem-main">${title ? `<b>${esc(title)}</b>` : ""}<div class="mem-text">${esc(text)}</div><div class="muted small mem-src">${esc(source || "")}</div></div>
      <div class="mem-actions">
        <button type="button" class="btn secondary mem-edit">${t("memEdit")}</button>
        <button type="button" class="btn ghost mem-forget">${t("memForget")}</button>
      </div>
      <div class="mem-editor" hidden>
        <textarea class="mem-ta" rows="3" maxlength="700" aria-label="${t("memEdit")}">${esc(text)}</textarea>
        <div class="mem-actions">
          <button type="button" class="btn primary mem-save">${t("memSave")}</button>
          <button type="button" class="btn ghost mem-cancel">${t("memCancel")}</button>
        </div>
      </div>
    </div>`;
  fEl.innerHTML = (d.facts || []).map(f => row("fact", null, f.field, f.label, f.value, f.source)).join("");
  nEl.innerHTML = (d.notes || []).map(n => row("note", n.idx, "", "", n.text, n.source)).join("");
  sEl.innerHTML = (d.summaries || []).map(n => row("summary", n.idx, "", "", n.text, n.source)).join("");
  const empty = !(d.facts || []).length && !(d.notes || []).length && !(d.summaries || []).length;
  const emEl = $("#memEmpty"); if (emEl) emEl.hidden = !empty;
  $$("#s-memory .mem-h").forEach(h => { h.hidden = false; });
  const nh = $("#memNotesH"), sh = $("#memSummH"), fh = $("#memFactsH");
  if (fh) fh.hidden = !(d.facts || []).length;
  if (nh) nh.hidden = !(d.notes || []).length;
  if (sh) sh.hidden = !(d.summaries || []).length;
  fEl.hidden = !(d.facts || []).length;
  nEl.hidden = !(d.notes || []).length;
  sEl.hidden = !(d.summaries || []).length;
  $$("#s-memory .mem-row").forEach(el => {
    const kind = el.dataset.kind, idx = el.dataset.idx === "" ? undefined : Number(el.dataset.idx), field = el.dataset.field || undefined;
    const ed = el.querySelector(".mem-editor"), ta = el.querySelector(".mem-ta");
    el.querySelector(".mem-edit").onclick = () => { ed.hidden = false; ta.focus(); };
    el.querySelector(".mem-cancel").onclick = () => { ed.hidden = true; };
    el.querySelector(".mem-save").onclick = async () => {
      const text = ta.value.trim(); if (!text) return;
      const r = await api("memory/edit", { method: "POST", json: { kind, idx, field, text } }).catch(() => ({}));
      if (r.ok) { if (st) st.textContent = t("memSaved"); loadMemory(); }
    };
    el.querySelector(".mem-forget").onclick = async () => {
      const r = await api("memory/forget", { method: "POST", json: { kind, idx, field } }).catch(() => ({}));
      if (r.ok) { if (st) st.textContent = t("memForgot"); loadMemory(); }
    };
  });
}

async function loadPlan() { if (!payBusy) { const ps = $("#payStatus"); if (ps) ps.textContent = ""; } try { const d = await api("plan"); if (d.ok) { S.plan = d.plan; S.tok = d.tok || null; if (d.tok) store.set("tok", d.tok); const wkEl = $("#tokWeekly"); if (wkEl) wkEl.textContent = d.tok ? fmtTok(d.tok.weekLeft || 0) : "–"; const pmEl = $("#tokPerm"); if (pmEl) pmEl.textContent = d.tok ? fmtTok(d.tok.permanent ?? d.tok.pool ?? 0) : "–"; const wb = $("#tokWeeklyBar"); if (wb) { const wt = d.tok ? (d.tok.week || d.tok.weekly?.total || 500000) : 0; wb.style.width = (wt > 0 ? Math.max(2, Math.min(100, Math.round(((d.tok.weekLeft || 0) / wt) * 100))) : 0) + "%"; } const pb = $("#tokPermBar"); if (pb) { const pm = d.tok ? (d.tok.permanent ?? d.tok.pool ?? 0) : 0; const dn = pm + (d.tok ? (d.tok.weekLeft || 0) : 0); pb.style.width = (dn > 0 ? Math.max(pm > 0 ? 2 : 0, Math.min(100, Math.round((pm / dn) * 100))) : 0) + "%"; } const wsEl = $("#tokWeeklySub"); if (wsEl) wsEl.textContent = t("weeklyResetT"); $("#planNow").textContent = t("planNow", d.plan, d.tok ? (d.tok.weekLeft || 0) + (d.tok.pool || 0) : 0); showQuota(); renderPlans(d); renderPay(d); if (!payBusy) { const ls = await api("pay/status?order=last").catch(() => ({})); const ps = $("#payStatus"); if (ps && ls.ok && ls.status === "failed" && ls.ts && Date.now() - ls.ts < 7 * 86400000) ps.textContent = t("payFailed") + " " + payReasonLine(ls.reason); } loadReferral(); if (cur === "profile") renderProfile(); } } catch {} }
async function loadReferral() { try { const d = await api("referral/me"); if (d.ok) { $("#refCode").textContent = d.code; $("#refStatus").textContent = t("inviteStatus", d.invites, d.earned); } } catch {} }
/* v37: voice assistant is INCLUDED in every plan (Ajju) — the separate
   Rs.49/mo add-on line is gone. Each plan card shows the included line from
   the plan's own voice flag (Worker sets voice:true on every plan); a plan
   that explicitly excludes voice shows no line rather than an add-on. */
function renderPlans(d) { const el = $("#planList"); if (!el || !d.plans) return; const entries = Object.entries(d.plans); const payOn = !!(d.pay && d.pay.configured); el.innerHTML = entries.map(([id, p]) => { const price = +p.price || 0; const free = id === "free" || !(price > 0); const grantTxt = free ? t("f0") : `${fmtTok(p.tokens)} ${t("permTokT")} · ${t("oneTimeT")}`; const priceTxt = price > 0 ? `₹${price}` : "Free"; const act = free ? "" : payOn ? `<button class="d-btn plan-buy" data-plan="${esc(id)}">${esc(t("buyT"))}</button>` : `<span class="muted small">${esc(t("payNotConnected"))}</span>`; return `<div class="plan-row"><div class="grow"><div class="d-name">${esc(p.name)}</div><div class="d-desc">${esc(grantTxt)}</div></div><b class="plan-price">${esc(priceTxt)}</b>${act}</div>`; }).join("") + (entries.some(([, p]) => p.voice !== false) ? `<p class="muted small plan-voice-note">✓ ${esc(t("voiceIncluded"))}</p>` : ""); el.querySelectorAll(".plan-buy").forEach(b => b.onclick = () => payBuy(b.dataset.plan)); }

/* ---------- download / install ---------- */
let deferred = null; const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; renderDownload(); });
window.addEventListener("appinstalled", () => { deferred = null; renderDownload(); });
function renderDownload() {
  const st = $("#dlStatus"), b = $("#installBtn");
  if (standalone()) { st.textContent = t("installed"); b.hidden = true; return; }
  b.hidden = false; st.textContent = deferred ? t("canInstall") : t("cantPrompt");
}
$("#installBtn").onclick = async () => {
  if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; renderDownload(); }
  else sheet(isIOS ? `${t("ios1")}\n${t("ios2")}\n${t("ios3")}` : isAndroid ? `${t("and1")}\n${t("and2")}` : `${t("pc1")}\n${t("pc2")}`);
};

/* ---------- account (email/phone + password users) ---------- */
function renderAcct() {
  const a = S.acct, card = $("#acctCard"); card.hidden = !a; if (!a) return;
  $("#acctInfo").textContent = `${a.name} · ${a.email}`;
  $("#phoneInfo").textContent = a.phone ? t("phoneOk", "+" + a.phone) : a.phone_pending ? t("phonePend", "+" + a.phone_pending) : t("phoneNone");
  $("#lpForm").hidden = !!a.phone; if (a.phone) $("#lvForm").hidden = true;
  if (!$("#lpPhone").value && a.phone_pending) $("#lpPhone").value = a.phone_pending.replace(/^91(?=\d{10}$)/, "");
}
async function acctCall(btn, path, json, onOk) {
  $("#acctErr").textContent = ""; btn.disabled = true;
  try { const d = await api(path, { method: "POST", json }); if (!d.ok) { $("#acctErr").textContent = d.error || t("netErr"); if (S.vf) speak($("#acctErr").textContent); return; } await onOk(d); }
  catch (e) { if (e.message !== "login") $("#acctErr").textContent = e.message === "net" ? errTitle(e) : t("netErr"); }
  finally { btn.disabled = false; }
}
$("#lpForm").onsubmit = e => { e.preventDefault(); acctCall($("#lpBtn"), "account/phone", { phone: $("#lpPhone").value.replace(/[^\d+]/g, "") }, d => { if (d.status === "linked") return; $("#phoneInfo").textContent = t("pvSentTo", d.to); $("#lvForm").hidden = false; $("#lvCode").focus(); }); };
$("#lvForm").onsubmit = e => { e.preventDefault(); acctCall($("#lvBtn"), "account/phone/verify", { code: $("#lvCode").value }, d => { S.number = d.phone; S.acct = { ...S.acct, phone: d.phone, phone_pending: "" }; store.set("number", S.number); store.set("acct", S.acct); $("#lvCode").value = ""; applyLang(); toast(t("phoneLinked"), true); }); };
$("#delOpen").onclick = () => { $("#delForm").hidden = !$("#delForm").hidden; if (!$("#delForm").hidden) $("#delPass").focus(); };
$("#delForm").onsubmit = e => { e.preventDefault(); acctCall($("#delBtn"), "account/delete", { password: $("#delPass").value }, () => { $("#delPass").value = ""; $("#delForm").hidden = true; toast(t("deleted"), true); logout(true); }); };
async function refreshMe() {
  if (!S.admin) adminCheckState = "checking";
  try {
    const d = await api("me");
    if (d.ok) { S.number = d.number || ""; S.acct = d.account || null; S.pubid = d.pubid || d.account?.pubid || ""; store.set("pubid", S.pubid); S.waPhone = d.wa_phone || d.account?.wa_phone || ""; store.set("waPhone", S.waPhone); S.admin = !!d.admin; adminCheckState = S.admin ? "yes" : "no"; store.set("number", S.number); store.set("acct", S.acct); store.set("admin", S.admin); applyLang(); applyAdmin(); return S.admin; }
    adminCheckState = "error";
  } catch { if (adminCheckState !== "yes") adminCheckState = "error"; }
  applyAdmin(); return S.admin;
}
function applyAdmin() {
  const el = $("#drawerAdmin"); if (el) el.hidden = !S.admin;
  const pk = $("#planAdminKeys"); if (pk) pk.hidden = !S.admin;
  const locked = $("#adminLocked"), content = $("#adminContent"), msg = $("#adminLockedMsg");
  if (locked) locked.hidden = !!S.admin;
  if (content) content.hidden = !S.admin;
  if (msg && !S.admin) msg.textContent = adminCheckState === "checking" || adminCheckState === "unknown" ? t("adminChecking") : adminCheckState === "error" ? t("adminCheckFail") : t("adminLockedMsg", (S.acct && S.acct.email) || S.number || "");
}
async function enterAdmin() {
  applyAdmin();
  if (S.admin) { loadAdmin(); return; }
  adminCheckState = "checking"; applyAdmin();
  await refreshMe();
  if (cur !== "admin") return;
  applyAdmin();
  if (S.admin) loadAdmin();
}
$("#adminRecheck") && ($("#adminRecheck").onclick = () => enterAdmin());
/* v142: admin dashboard — admin identities only (server enforces
   admin_only on every admin/* call; this surface never renders for
   normal users). No key material is ever shown. */
async function loadAdmin() { if (!S.admin) return; const st = $("#adminStatus"); const say = m => { if (st) st.textContent = m; }; say("Loading…"); try { const [ov, us, od, jb] = await Promise.all([api("admin/overview").catch(() => null), api("admin/users").catch(() => null), api("admin/orders").catch(() => null), api("admin/jobs").catch(() => null)]); if (!ov || !ov.ok) { say("Admin data load avvaledhu."); return; } const row = (a, b) => `<div class="row"><span>${esc(a)}</span><span class="muted r">${esc(b)}</span></div>`; $("#adminStats").innerHTML = row("Users", ov.users.total) + row("Premium users", ov.users.premium) + row("Revenue (paid)", "₹" + ov.revenue.total) + row("Paid orders", ov.revenue.paidOrders + " / " + ov.revenue.orders) + row("Jobs running", ov.jobs.running + " / " + ov.jobs.total); $("#adminPayState").textContent = `Razorpay: ${ov.payments.razorpay ? "connected ✓" : "not connected"} · Cashfree backup: ${ov.payments.cashfree ? "connected ✓" : "not connected"}`; $("#adminServer").innerHTML = row("Server", ov.server.ok ? "ok ✓" : "down") + row("Time", ov.server.time); $("#adminConnects").innerHTML = (ov.connects || []).map(c => row(c.name, c.connected ? "connected ✓" : "not connected")).join("") || row("Connects", "—"); const users = us && us.ok ? (us.users || []) : null; $("#adminUsers").innerHTML = users === null ? `<p class="muted small">Users load avvaledhu. Malli try cheyu.</p>` : users.length ? users.map(x => `<div class="row"><span>${esc(x.name || x.email || x.phone || x.n)}<br><span class="muted small">${esc(x.email || "")} ${esc(x.phone || "")} · ID ${esc(x.pubid || "—")} · ${esc(x.plan)} · tokens ${fmtTok(x.tokens.permanent)} perm / ${fmtTok(x.tokens.weekLeft)} week</span></span><span class="r"><input type="number" min="1" placeholder="tokens" aria-label="Credit tokens" style="width:90px"><button class="btn" data-credit="${esc(x.n)}">Credit</button></span></div>`).join("") : `<p class="muted small">Users leru.</p>`; $$("#adminUsers [data-credit]").forEach(b => b.onclick = async () => { const inp = b.parentElement.querySelector("input"); const amt = Math.floor(+inp.value || 0); if (!amt) { say("Tokens enter cheyu."); inp.focus(); return; } b.disabled = true; const r = await api("admin/tokens/credit", { method: "POST", json: { user: b.dataset.credit, amount: amt } }).catch(() => ({})); say(r.ok ? `Credited ${fmtTok(amt)} tokens ✓` : "Credit fail ayindhi."); if (r.ok) loadAdmin(); else b.disabled = false; }); const orders = od && od.ok ? (od.orders || []) : null; $("#adminOrders").innerHTML = orders === null ? `<p class="muted small">Orders load avvaledhu. Malli try cheyu.</p>` : orders.length ? orders.slice(0, 30).map(o => row(`₹${o.amount} · ${o.plan} · ${o.provider}`, `${o.status}${o.reason ? " — " + o.reason : ""} · ${o.user}`)).join("") : `<p class="muted small">Orders levu.</p>`; const jobs = jb && jb.ok ? (jb.jobs || []) : null; $("#adminJobs").innerHTML = jobs === null ? `<p class="muted small">Jobs load avvaledhu. Malli try cheyu.</p>` : jobs.length ? jobs.slice(0, 30).map(j => row(j.brief || j.job, `${j.state} · ${j.user}`)).join("") : `<p class="muted small">Jobs levu.</p>`; const sp = await api("admin/selfprops").catch(() => null); const spEl = $("#adminSelfProps"); if (spEl) { const props = sp && sp.ok ? (sp.proposals || []) : null; spEl.innerHTML = props === null ? `<p class="muted small">Self-improvement load avvaledhu.</p>` : props.length ? props.slice(-20).reverse().map(pr => `<div class="row"><span>${esc(pr.summary)}<br><span class="muted small">${esc(pr.kind)} · ${esc(pr.status)}</span></span>${pr.status === "pending-admin" ? `<span class="r"><button class="btn" data-selfprop-approve="${esc(pr.id)}">Approve</button><button class="btn secondary" data-selfprop-reject="${esc(pr.id)}">Reject</button></span>` : ""}</div>`).join("") : `<p class="muted small">Proposals levu.</p>`; spEl.querySelectorAll("[data-selfprop-approve]").forEach(b => b.onclick = async () => { b.disabled = true; const r = await api("admin/selfprop/decide", { method: "POST", json: { id: b.dataset.selfpropApprove, approve: true } }).catch(() => ({})); say(r.ok ? "Approved ✓ — fix queue lo pettanu." : "Approve fail ayindhi."); if (r.ok) loadAdmin(); else b.disabled = false; }); spEl.querySelectorAll("[data-selfprop-reject]").forEach(b => b.onclick = async () => { b.disabled = true; const r = await api("admin/selfprop/decide", { method: "POST", json: { id: b.dataset.selfpropReject, approve: false } }).catch(() => ({})); say(r.ok ? "Rejected." : "Reject fail ayindhi."); if (r.ok) loadAdmin(); else b.disabled = false; }); } say((us && us.ok && od && od.ok && jb && jb.ok) ? "" : "Konni admin sections load avvaledhu — malli try cheyu."); } catch { say("Admin data load avvaledhu."); } }

/* ---------- settings ---------- */
$$("#setLang button").forEach(b => b.onclick = () => { S.lang = b.dataset.v; store.set("lang", S.lang); applyLang(); loadConnect(); if (VA.r) vaListen(VA.state); });
$$("#setTheme button").forEach(b => b.onclick = () => { S.theme = b.dataset.v; store.set("theme", S.theme); applyTheme(); });
$("#setVoice").onchange = e => { S.voice = e.target.checked; store.set("voice", S.voice); const vt = $("#voiceRepliesToggle"); if (vt) vt.checked = S.voice; };
$("#voiceRepliesToggle") && ($("#voiceRepliesToggle").onchange = e => { S.voice = e.target.checked; store.set("voice", S.voice); $("#setVoice").checked = S.voice; });
$("#setVF").onchange = e => { S.vf = e.target.checked; store.set("vf", S.vf); if (S.vf) { S.voice = true; store.set("voice", true); $("#setVoice").checked = true; speak(t("voiceFirst") + " on"); } };
$("#setLvMini").onchange = e => { S.lvMini = e.target.checked; store.set("lvMini", S.lvMini); applyLvMini(); api("prefs", { method: "POST", json: { lvMini: S.lvMini } }).catch(() => {}); };
$("#setBlind").onchange = e => { S.blind = e.target.checked; store.set("blind", S.blind); applyBlind(); };
function applyBlind() { document.body.classList.toggle("blind", !!S.blind); if (S.blind) { S.vf = true; S.voice = true; store.set("vf", true); store.set("voice", true); $("#setVoice").checked = true; $("#setVF").checked = true; speak(t("blindHello")); } }
$("#refCopy").onclick = async () => { const c = $("#refCode").textContent; if (!c) { toast(t("netErr")); return; } try { await navigator.clipboard.writeText(`https://divya-app.n8n00101.workers.dev/?ref=${c}`); toast(t("copy") + " ✓"); } catch { toast(c); } };
$("#refRedeemBtn").onclick = async () => { const code = $("#refInput").value.trim().toUpperCase(); if (!code) { $("#refStatus").textContent = t("netErr"); return; } const d = await api("referral/redeem", { method: "POST", json: { code } }).catch(() => ({})); $("#refStatus").textContent = d.ok ? `✓ +${fmtTok(d.reward || 0)} tokens` : (d.error || t("netErr")); if (d.ok) loadPlan(); };
/* v131: payments — Razorpay hosted checkout (config-gated). Card
   details are NEVER collected in Julie; entry happens only on
   Razorpay's hosted secure page. No keys = honest not-connected. */
const PAY_PACKS = [["pack19", 19, 1000000], ["pack38", 38, 2000000], ["pack95", 95, 5000000], ["pack190", 190, 10000000]];
function renderPay(d) { const el = $("#payPacks"); if (!el) return; const on = !!(d && d.pay && d.pay.configured); S.payOn = on; S.payMode = (d && d.pay && d.pay.mode) || ""; /* v182: test-mode keys can never take a real UPI payment — say so plainly instead of letting the ₹19 attempt fail again */ const stEl = $("#payStateTxt"); if (stEl) { stEl.textContent = on ? (S.payMode === "test" ? t("payTestMode") : t("connectedP")) : t("payNotConnected"); stEl.className = "pill " + (on ? "ok" : "wait"); } const noneEl = $("#payNoneTxt"); if (noneEl) noneEl.textContent = on ? (S.payMode === "test" ? t("payTestMode") : "UPI · Cards · Netbanking") : t("payNone"); const addBtn = $("#payAddBtn"); if (addBtn) addBtn.hidden = on; /* v154: when Razorpay is connected the pack buttons ARE the payment action — a separate "Add payment method" button that only scrolls read as a dead button (Ajju screenshot) */ el.innerHTML = on ? PAY_PACKS.map(([id, amt, tok]) => `<div class="pay-pack-box"><div class="pp-price">₹${amt}</div><div class="pp-tok">${fmtTok(tok)} tokens</div><button class="d-btn solid pay-pack" data-pack="${id}">${esc(t("buyT"))}</button></div>`).join("") : ""; el.querySelectorAll(".pay-pack").forEach(b => b.onclick = () => payBuy(b.dataset.pack)); }
let rzpSdkP = null;
function rzpSdk() { if (window.Razorpay) return Promise.resolve(); if (!rzpSdkP) rzpSdkP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); return rzpSdkP; }
let cfSdkP = null;
function cfSdk() { if (window.Cashfree) return Promise.resolve(); if (!cfSdkP) cfSdkP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://sdk.cashfree.com/js/v3/cashfree.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); return cfSdkP; }
let payBusy = false;
// v192: Razorpay's recorded failure reason, in the user's language.
// Bank/UPI-side failures say so plainly; money is never deducted.
function payReasonLine(reason) {
  const r = String(reason || "").toLowerCase(); const te = S.lang !== "en";
  if (/timed out|timeout|could not complete it in time|drop/.test(r)) return te ? "UPI app lo time ki approve avvaledhu — bank side nundi fail ayindhi. Money cut avvaledhu." : "The UPI approval didn't finish in time — it failed at the bank side. No money was deducted.";
  if (/declined|bank|insufficient|limit/.test(r)) return te ? "Bank payment ni accept cheyyaledhu. Money cut avvaledhu." : "The bank didn't accept the payment. No money was deducted.";
  if (/cancel|user/.test(r)) return te ? "Payment complete avvakunda aagipoyindhi. Money cut avvaledhu." : "The payment stopped before completing. No money was deducted.";
  return te ? "Bank/UPI side nundi payment process avvaledhu. Money cut avvaledhu." : "The payment couldn't be processed at the bank/UPI side. No money was deducted.";
}
async function payBuy(item) { if (payBusy) return; payBusy = true; const st = $("#payStatus"); const say = m => { if (st) st.textContent = m; if (S.vf) speak(m); }; const btns = $$("#payPacks .pay-pack, #planList .plan-buy"); btns.forEach(b => b.disabled = true); try { /* v182: test-mode keys can never take a real UPI payment — stop the doomed attempt here with the reason, instead of another timed-out ₹19 */ if (S.payMode === "test") { say(t("payTestMode")); return; } say(t("payProcessing")); const d = await api("pay/order", { method: "POST", json: { item } }).catch(() => ({})); if (!d.ok || (!d.razorpayOrderId && !d.paymentSessionId)) { say(d.error === "pay_not_connected" ? t("payNotReady") : d.error === "pay_phone_needed" ? t("payPhoneNeeded") : t("netErr")); return; } /* v154: track the checkout outcome — a Razorpay payment.failed or a dismissed modal must clear to a truthful failed/cancelled state at once; the old code polled a still-"created" order for 60s, leaving "Payment processing…" stuck with buttons disabled (Ajju screenshot) */ let outcome = "closed", failErr = ""; if (d.provider === "cashfree") { await cfSdk(); const cf = window.Cashfree({ mode: d.cfMode === "sandbox" ? "sandbox" : "production" }); const r = await cf.checkout({ paymentSessionId: d.paymentSessionId, redirectTarget: "_modal" }).catch(() => null); outcome = r && r.paymentDetails ? "paid" : "closed"; } else { await rzpSdk(); await new Promise(res => { const rzp = new window.Razorpay({ key: d.keyId, amount: d.amountPaise, currency: "INR", order_id: d.razorpayOrderId, name: "Julie", config: { display: { blocks: { upi: { name: "Pay via UPI", instruments: [{ method: "upi" }] } }, sequence: ["block.upi", "card", "netbanking", "wallet"], preferences: { show_default_blocks: true } } }, handler: () => { outcome = "paid"; res(); }, modal: { ondismiss: () => res() } }); rzp.on("payment.failed", (resp) => { /* v182: the exact Razorpay error was thrown away here — capture it, or the next failure is another generic screen */ const e = resp && resp.error; failErr = e ? String(((e.code || "") + (e.description ? " — " + e.description : ""))).slice(0, 200) : ""; outcome = "failed"; res(); }); rzp.open(); }); } const tries = outcome === "paid" ? 20 : outcome === "failed" ? 6 : 3; for (let i = 0; i < tries; i++) { const s = await api("pay/status?order=" + encodeURIComponent(d.orderId)).catch(() => ({})); if (s.ok && s.status === "paid") { say(t("paySuccess")); loadPlan(); return; } if (s.ok && (s.status === "failed" || s.status === "expired")) { say(t("payFailed") + ((s.reason || failErr) ? " " + (s.reason ? payReasonLine(s.reason) : failErr) : "")); return; } if (outcome === "paid") say(t("payProcessing")); if (i < tries - 1) await new Promise(r => setTimeout(r, 2000)); } if (outcome === "paid") { say(t("payDone")); loadPlan(); return; } say(outcome === "failed" ? t("payFailed") + (failErr ? " " + failErr : "") : t("payCancelled")); } catch { say(t("netErr")); } finally { payBusy = false; btns.forEach(b => b.disabled = false); } }
$("#payAddBtn").onclick = () => { const st = $("#payStatus"); if (S.payOn) { $("#payPacks")?.scrollIntoView({ block: "nearest" }); if (st) st.textContent = t("payPickPack"); return; } if (st) st.textContent = t("payNotReady"); if (S.vf) speak(t("payNotReady")); };
/* v134: payment-keys secure card — masked fields, sealed server-side,
   never echoed; fields cleared on save. */
$("#payKeysSave") && ($("#payKeysSave").onclick = async () => {
  const st = $("#payKeysStatus"), btn = $("#payKeysSave"), prov = $("#payKeysProv").value, id = $("#payKeysId").value.trim(), sec = $("#payKeysSec").value.trim(), wh = $("#payKeysWh").value.trim();
  if (!id || !sec) { if (st) st.textContent = t("payKeysBad"); return; }
  btn.disabled = true; if (st) st.textContent = "…";
  const r = await api("pay/keys", { method: "POST", json: { provider: prov, id, secret: sec, webhookSecret: wh } }).catch(() => null);
  btn.disabled = false;
  if (r && r.ok) { $("#payKeysId").value = ""; $("#payKeysSec").value = ""; $("#payKeysWh").value = ""; if (st) st.textContent = t("payKeysSaved"); loadPlan(); loadAdmin(); return; }
  if (st) st.textContent = !r ? t("payKeysNet") : r.error === "admin_only" ? t("payKeysAdminOnly") : r.detail === "razorpay_pair_incomplete" ? t("payKeysIncomplete") : r.detail === "wrong_provider_id" ? t("payKeysBad") : t("payKeysBad");
});
$("#logout").onclick = () => logout(false);
$("#delDataBtn") && ($("#delDataBtn").onclick = () => sheet(t("delDataConfirm"), [{ label: t("cancel") }, { label: t("delData"), primary: true, fn: async () => { const d = await api("account/delete-data", { method: "POST", json: {} }).catch(() => ({})); if (d.ok) { toast(t("delDataDone")); logout(false); } else toast(d.error || t("netErr")); } }]));
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applyTheme);

/* ---------- floating mini-chat bubble (Phase 1: inside Julie) ---------- */
/* R27: small draggable button (default bottom-right, ABOVE the chat composer), tap opens a
   bottom sheet that never covers the main chat input bar (sheet docks above it, composer
   z-index:70 always wins taps). X closes back to the small button. Position persists. */
function bubbleLog(who, text, buttons) {
  const el = $("#bubbleLog"); if (!el) return;
  const d = document.createElement("div"); d.className = who; d.textContent = (who === "me" ? "Nuvvu: " : "Julie: ") + text; el.appendChild(d);
  if (buttons && buttons.length) {
    const row = document.createElement("div"); row.className = "act";
    buttons.forEach(b => {
      const a = document.createElement(b.href ? "a" : "button"); a.className = "act-btn" + (b.alt ? " alt" : ""); a.textContent = b.label;
      if (b.href) { a.href = b.href; a.target = "_blank"; a.rel = "noopener"; } else if (b.fn) a.onclick = b.fn;
      row.appendChild(a);
    });
    el.appendChild(row);
  }
  el.scrollTop = el.scrollHeight;
}
function bubbleOpen() { const b = $("#bubble"), p = $("#bubblePanel"); if (!b || !p) return; b.hidden = false; p.hidden = false; $("#bubbleText").focus(); }
function bubbleClose() { const p = $("#bubblePanel"); if (p) p.hidden = true; syncBubble(); } // v156: closing the panel keeps the bubble button visible
function syncBubble() { const b = $("#bubble"); if (!b) return; const show = !$("#main").hidden && cur !== "chat"; b.hidden = !show; if (!show) { const p = $("#bubblePanel"); if (p) p.hidden = true; } }
async function bubbleSend() {
  const inp = $("#bubbleText"); const text = inp.value.trim(); if (!text) return; inp.value = ""; bubbleLog("me", text);
  try {
    // R28: same structured path as the main chat (assist) — never the free-form brain,
    // which invented "Youtube opened." with no action behind it.
    const d = await assist(text);
    const reply = d.reply || d.error || "";
    const p = await runAction(d.action, true);
    bubbleLog("divya", reply + (p.say ? "\n" + p.say : ""), p.buttons);
    if (S.vf || S.blind) speak(reply + (p.say ? " " + p.say : ""));
  } catch { bubbleLog("divya", t("netErr")); }
}
$("#bubbleSend").onclick = bubbleSend;
$("#bubbleText").addEventListener("keydown", e => { if (e.key === "Enter") bubbleSend(); });
$("#bubbleClose").onclick = bubbleClose;
/* Draggable bubble: pointer drag on the round button (closed) or the sheet header (open).
   Tap (moved < 7px) still opens/closes; a real drag moves the bubble and saves the spot. */
(function () {
  const box = $("#bubble"), btn = $("#bubbleBtn"), head = document.querySelector(".bubble-head");
  if (!box || !btn) return;
  // R31: clamp on restore/drag/resize/rotation — the button must stay FULLY
  // visible and ABOVE the tabbar/composer (140px zone at the bottom).
  // v24: the old maxY (innerHeight-40) let the button slide under the tabbar,
  // where it was invisible and untappable until a reload.
  function clampPos(x, y) {
    const w = box.offsetWidth || 56, h = box.offsetHeight || 56;
    const minX = 8, maxX = Math.max(minX, innerWidth - w - 8);
    const minY = 76, maxY = Math.max(minY, innerHeight - h - 140); // v192: never over the header row
    return { x: Math.max(minX, Math.min(x, maxX)), y: Math.max(minY, Math.min(y, maxY)) };
  }
  function applyPos(x, y) { const p = clampPos(x, y); box.style.left = p.x + "px"; box.style.top = p.y + "px"; box.style.right = "auto"; box.style.bottom = "auto"; return p; }
  const saved = store.get("bubblePos", null);
  // v192: a pre-fix saved spot above the header row (the hidden-box
  // re-clamp stored {8,8}) is bogus — drop it and keep the default
  // bottom-right spot instead of parking the penguin on the header.
  if (saved && isFinite(saved.x) && isFinite(saved.y) && saved.y >= 76) applyPos(saved.x, saved.y);
  else if (saved) store.del("bubblePos");
  const reClamp = () => { if (box.hidden) return; const r = box.getBoundingClientRect(); if (!r.width || !r.height) return; const p = clampPos(r.left, r.top); if (Math.round(r.left) !== p.x || Math.round(r.top) !== p.y) { applyPos(p.x, p.y); store.set("bubblePos", { x: p.x, y: p.y }); } }; // v192: never clamp (or save) a hidden box's 0,0 rect
  addEventListener("resize", reClamp);
  addEventListener("orientationchange", () => setTimeout(reClamp, 300));
  /* v183 (Ajju 2026-12-06): the bubble panel is user-resizable and
     always stays fully on-screen — size and position clamp to the
     viewport on every resize/drag, and the chosen size persists. */
  const panel = $("#bubblePanel"), grip = $("#bubbleResize");
  function clampSize(w, h) {
    return { w: Math.max(260, Math.min(w, innerWidth - 16)), h: Math.max(280, Math.min(h, innerHeight - 156)) };
  }
  function applySize(w, h) { if (!panel) return; const s = clampSize(w, h); panel.style.width = s.w + "px"; panel.style.height = s.h + "px"; return s; }
  const savedSize = store.get("bubbleSize", null);
  if (savedSize && isFinite(savedSize.w) && isFinite(savedSize.h)) applySize(savedSize.w, savedSize.h);
  if (grip && panel) {
    let rz = null;
    grip.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); const r = panel.getBoundingClientRect(); rz = { x0: e.clientX, y0: e.clientY, w: r.width, h: r.height, pid: e.pointerId }; try { grip.setPointerCapture(e.pointerId); } catch {} });
    grip.addEventListener("pointermove", e => { if (!rz || e.pointerId !== rz.pid) return; applySize(rz.w + (e.clientX - rz.x0), rz.h + (e.clientY - rz.y0)); reClamp(); });
    const rzEnd = e => { if (!rz || e.pointerId !== rz.pid) return; rz = null; const r = panel.getBoundingClientRect(); store.set("bubbleSize", { w: Math.round(r.width), h: Math.round(r.height) }); reClamp(); };
    grip.addEventListener("pointerup", rzEnd); grip.addEventListener("pointercancel", rzEnd);
  }
  addEventListener("resize", () => { if (panel && !panel.hidden) { const r = panel.getBoundingClientRect(); applySize(r.width, r.height); reClamp(); } });
  // v65: also re-clamp shortly after load — a position saved on a wide
  // screen (or by an older build) must never leave the button clipped
  // off-screen on a narrow phone.
  setTimeout(reClamp, 400); setTimeout(reClamp, 1500);
  let drag = null, suppressClickUntil = 0;
  function onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    const r = box.getBoundingClientRect();
    drag = { x0: e.clientX, y0: e.clientY, left: r.left, top: r.top, moved: false, pid: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) > 7) { drag.moved = true; box.classList.add("dragging"); }
    if (!drag.moved) return;
    const w = box.offsetWidth, h = box.offsetHeight;
    // R27: the open sheet must never cover the chat composer — clamp its bottom edge
    // to stay 140px above the viewport bottom (tabbar + composer). v24: the closed
    // button gets the same 140px floor — the old 8px floor let it slide under the
    // tabbar, invisible and untappable until a reload.
    const minBottom = 140;
    let left = drag.left + dx, top = drag.top + dy;
    left = Math.max(8, Math.min(left, innerWidth - w - 8));
    top = Math.max(76, Math.min(top, innerHeight - h - minBottom));
    box.style.left = left + "px"; box.style.top = top + "px"; box.style.right = "auto"; box.style.bottom = "auto";
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const wasDrag = drag.moved; drag = null; box.classList.remove("dragging");
    if (wasDrag) { const r = box.getBoundingClientRect(); store.set("bubblePos", { x: Math.round(r.left), y: Math.round(r.top) }); suppressClickUntil = Date.now() + 300; }
  }
  [btn, head].forEach(el => { if (!el) return; el.addEventListener("pointerdown", onDown); el.addEventListener("pointermove", onMove); el.addEventListener("pointerup", onUp); el.addEventListener("pointercancel", onUp); });
  btn.addEventListener("click", () => { if (Date.now() < suppressClickUntil) return; bubbleOpen(); });
})();

/* ---------- Blind Mode: captcha guide (R48) ----------
   Captchas are part of the one allow: Julie solves them itself (audio
   challenge on-device). This guide appears ONLY when Julie cannot solve one
   alone (an image challenge) — it reads the challenge aloud, and acts only
   after the user's one tap / "cheyu". Never a third-party solving service. */
const captchaGuide = {
  pending: null,
  start(question, answer, onConfirm) {
    this.pending = { answer, onConfirm };
    const msg = `${t("capSolving")}${question ? " " + question : ""}${answer ? " Answer: " + answer + "." : ""} ${t("capNeedTap")}`;
    speak(msg); toast(msg);
    bubbleOpen();
    bubbleLog("divya", `${question} Answer: ${answer}. ${t("capNeedTap")}`);
    const log = $("#bubbleLog");
    const row = document.createElement("div"); row.className = "cap-row";
    row.innerHTML = `<button class="btn primary" id="capYes">✓ Cheyu</button><button class="btn" id="capNo">Kadhu</button>`;
    log.appendChild(row); log.scrollTop = log.scrollHeight;
    $("#capYes").onclick = () => this.confirm();
    $("#capNo").onclick = () => this.decline();
    this.listenYesNo();
  },
  listenYesNo() {
    const SRc = (typeof SR !== "undefined" && SR) || window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SRc) return;
    try {
      const r = new SRc(); r.lang = srLang(); r.interimResults = false; r.maxAlternatives = 1;
      r.onresult = e => { const heard = (e.results[0][0].transcript || "").toLowerCase(); if (/cheyu|avunu|yes|do it|sare/.test(heard)) this.confirm(); else if (/kadhu|no|vadhu|aagu/.test(heard)) this.decline(); };
      r.onerror = () => {}; r.onend = () => {};
      r.start(); setTimeout(() => { try { r.stop(); } catch {} }, 12000);
    } catch {}
  },
  confirm() { const p = this.pending; this.pending = null; if (p?.onConfirm) p.onConfirm(); speak(t("capDone")); toast(t("capDone"), true); },
  decline() { this.pending = null; speak(t("capNo")); toast(t("capNo")); },
};
// One-shot voice question -> answer (used by blind signup + captcha guide).
function askVoice(question) {
  return new Promise(res => {
    speak(question);
    const SRc = (typeof SR !== "undefined" && SR) || window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SRc) return res(null);
    try {
      const r = new SRc(); r.lang = srLang(); r.interimResults = false;
      let done = false;
      r.onresult = e => { if (!done) { done = true; res((e.results[0][0].transcript || "").trim() || null); } };
      r.onerror = () => { if (!done) { done = true; res(null); } };
      r.onend = () => { if (!done) { done = true; res(null); } };
      r.start(); setTimeout(() => { try { r.stop(); } catch {} }, 15000);
    } catch { res(null); }
  });
}
/* ---------- Blind Mode: voice signup (alone, no help) ---------- */
async function blindSignup() {
  const steps = [
    { id: "suName", q: "Nee peru enti?", back: v => `Peru ${v}. Correct aa? "Avunu" ani cheppu.` },
    { id: "suEmail", q: "Email enti?", back: v => `Email ${v}. Correct aa? "Avunu" ani cheppu.` },
    { id: "suPhone", q: "WhatsApp number enti? 10 digits cheppu.", back: v => `Number ${v}. Correct aa? "Avunu" ani cheppu.` },
  ];
  for (const s of steps) {
    const v = await askVoice(s.q);
    if (!v) { speak("Vinaledu. Type cheyyi leda malli cheppu."); continue; }
    const ok = await askVoice(s.back(v));
    if (!/avunu|yes|correct|sare/.test((ok || "").toLowerCase())) { speak("Sare, malli cheppu."); continue; }
    const el = $("#" + s.id); if (el) el.value = s.id === "suPhone" ? v.replace(/\D/g, "").slice(-10) : v;
  }
  speak("Password ni voice lo cheppaku — pakkana unna vallaki vinipisthundhi. Password type cheyyi, tarvatha Create nokku. Nenu guide chestha.");
}
$("#suVoiceBtn").onclick = () => blindSignup();

/* ---------- boot ---------- */
async function refreshSession() {
  if (!S.token || Date.now() - (+store.get("sessRefreshAt", 0) || 0) < 86400000) return;
  try { const d = await api("session/refresh", { method: "POST", json: {}, primary: true }); if (d && d.ok) store.set("sessRefreshAt", Date.now()); } catch {} // offline/5xx: session untouched, retried next open
}
function enter() {
  $("#login").hidden = true; $("#main").hidden = false; document.body.classList.remove("auth-open"); setTimeout(() => { if (updPendingV && updPendingV !== APP_V) showUpdBanner(updPendingV); }, 0); /* v225: an update found on the login screen is offered now, never over the form (timeout: upd* are declared below boot) */ $("#me").textContent = t("loggedIn", whoAmI()); $("#drawerMe").textContent = whoAmI(); renderAcct(); applyAdmin(); if (S.tok) showQuota(); refreshMe();
  loadHistory(); restoreOfflineQueue(); schedule(); cur = ""; /* v220: Connect/Model load on their own screens (route), Kokoro on voice intent — boot no longer fires them + DM + a ~90 MB model */
  setTimeout(refreshSession, 4000); // sliding 30-day session, at most daily, never blocking boot
  route(); setTimeout(() => $("#screen-title").focus({ preventScroll: true }), 50);
  if (S.wake && SR) vaStart();
  setTimeout(() => checkSetupPrompt(), 3000); // R48: login-time setup prompt — only when setup/status says it is needed
}
// OpenRouter PKCE callback lands on /setup?code=...
if (location.pathname.endsWith("/setup") || new URLSearchParams(location.search).has("orcb")) { const c = new URLSearchParams(location.search).get("code"); if (c) store.set("orcode", c); history.replaceState(null, "", BASE + "#/setup"); }
// Google login callback lands on /?gtoken=... — store the session and enter.
const gt = new URLSearchParams(location.search).get("gtoken");
if (gt) { S.token = gt; S.admin = false; adminCheckState = "unknown"; store.set("token", gt); store.set("sessAt", Date.now()); store.set("sessRefreshAt", Date.now()); store.set("admin", false); history.replaceState(null, "", BASE + "#/home"); }
// v61: a provider connect (Gmail/YouTube/…) callback lands on
// /?connected=<prov> — the flow returns INTO the app; confirm in chat,
// refresh the connect list, and resume setup polling so a waiting setup
// continues on its own.
const connBack = new URLSearchParams(location.search).get("connected");
if (connBack) {
  history.replaceState(null, "", BASE + "#/chat");
  setTimeout(() => { toast("✓ " + connBack + " connect ayyindi"); loadConnect().catch(() => {}); if (S.token) pollSetup(); }, 600);
}
applyTheme(); applyLang(); $("#setVoice").checked = S.voice; { const vt = $("#voiceRepliesToggle"); if (vt) vt.checked = S.voice; } $("#setVF").checked = S.vf; $("#setBlind").checked = S.blind; applyBlind(); applyLvMini(); /* v54: sync the Floating-message-box switch + box from S at boot like every other toggle — it was omitted, so the switch showed the hardcoded HTML state while the feature was off */ $("#wakeToggle").checked = S.wake && !!SR; $("#wakeToggle").disabled = !SR; updateBtn(); setJob(null); setVState("idle");
if (S.token || hasBackupSession()) enter(); else showLogin(); // v232: a backup-only login is still a login — the pool skips the session-less primary for protected calls. v220: boot API calls already prove reachability; a parallel all-server probe was pure delay/quota
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update().catch(() => {})).catch(() => {});
/* ---------- app updates: a stale cached shell bit twice (black screen; missing
   templates/voices). The live sw.js file is the source of truth — when it reports
   a newer version than this build, prompt for a refresh; a new service worker
   taking control reloads once automatically (only if a worker was already
   controlling the page, and never mid-send or mid-job). ---------- */
let updShown = false, updPendingV = "";
function updDismissedV() { try { return localStorage.getItem("updDismissedV") || ""; } catch { return ""; } }
function showUpdBanner(v) { if (v === updDismissedV()) return; const same = updShown && updPendingV === v; updPendingV = v; const b = $("#updBanner"); if (!b) return; if (authOpen()) { updShown = false; b.hidden = true; return; } /* v225: deferred to enter(), never over login */ if (same) return; updShown = true; $("#updText").textContent = t("updBanner", v); b.hidden = false; }
function hideUpdBanner() { updShown = false; updPendingV = ""; const b = $("#updBanner"); if (b) b.hidden = true; } // v225: a cleared update never resurrects on enter()
let updCheckedAt = 0;
async function checkUpdate(manual) {
  if (!manual && Date.now() - updCheckedAt < 15 * 60 * 1000) return; // v220: visibility flips no longer refetch sw.js each time
  updCheckedAt = Date.now();
  try {
    const r = await fetch("sw.js", { cache: "no-store" });
    const m = (await r.text()).match(/const V = "([^"]+)"/);
    if (!m) { if (manual) toast(t("netErr"), true); return; }
    if (manual) { try { localStorage.removeItem("updDismissedV"); } catch {} }
    if (m[1] === APP_V) { hideUpdBanner(); try { localStorage.removeItem("updDismissedV"); } catch {} if (manual) toast(t("updLatest")); return; }
    navigator.serviceWorker?.getRegistration().then(r => r?.update().catch(() => {})); // v145: always pull the new worker; banner dismissal must never block the update itself
    if (m[1] !== updDismissedV()) showUpdBanner(m[1]);
  } catch { if (manual) toast(t("netErr"), true); }
}
$("#updRefreshBtn") && ($("#updRefreshBtn").onclick = async () => {
  hideUpdBanner();
  try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch {}
  location.reload();
});
$("#updRow") && ($("#updRow").onclick = () => checkUpdate(true));
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return; // first install — no reload needed
    const key = "updReloaded:" + (updPendingV || APP_V);
    if (sessionStorage.getItem(key) === "1") return;
    if (busy || authOpen() || $("#jobCard")?.hidden === false) { updCheckedAt = 0; checkUpdate(false); return; } // mid-work / on login: no reload (typed credentials stay), banner deferred with the real new version
    sessionStorage.setItem(key, "1");
    location.reload(); // new worker took control — reload once into the new version
  });
}
checkUpdate(false);
setInterval(() => checkUpdate(false), 15 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkUpdate(false); });


/* v180 Instagram DM automation UI: rules + send queue over the
   official Graph messaging route. Until messaging is connected the
   box shows the one reconnect step and queued drafts honestly. */
async function renderDm() {
  const box = $("#dmBox"); if (!box) return;
  let d = null;
  try { d = await api("dm/state"); } catch {}
  if (!d || !d.ok) { box.innerHTML = ""; return; }
  const ruleRow = r => `<div class="row"><div class="prov"><div class="pt"><b>${esc(r.name)}</b><span class="muted small">${esc(r.type)}${r.keyword ? " · " + esc(r.keyword) : ""}${r.autoSend ? " · auto" : ""}</span><span class="muted small">${esc(r.template)}</span></div></div><button class="pill" data-dmdel="${esc(r.id)}">${esc(t("dmDiscard"))}</button></div>`;
  const qRow = e => `<div class="row"><div class="prov"><div class="pt"><b>@${esc(e.fromUsername || "")}</b><span class="muted small">${esc(e.state)}${e.state === "draft" ? " · " + esc(t("dmDraft")) : ""}</span><span class="muted small">${esc(e.text)}</span></div></div>${e.state !== "sent" ? `<button class="pill go" data-dmapprove="${esc(e.id)}">${esc(t("dmApprove"))}</button><button class="pill" data-dmdiscard="${esc(e.id)}">${esc(t("dmDiscard"))}</button>` : `<span class="pill ok">✓</span>`}</div>`;
  box.innerHTML =
    (d.messagingReady ? "" : `<div class="row"><span class="muted small">${esc(t("dmConnectStep"))}</span><button class="pill go" data-dmconnect="1">${esc(t("connect"))}</button></div>`) +
    (d.rateLimited ? `<div class="row"><span class="muted small">${esc(t("dmRate"))}</span></div>` : "") +
    `<div class="row"><label for="dmToggle"><span>${esc(t("dmOnOff"))}</span></label><input type="checkbox" id="dmToggle" class="switch" ${d.enabled ? "checked" : ""}></div>` +
    `<div class="row"><button class="pill go" data-dmcheck="1">${esc(t("dmCheck"))}</button></div>` +
    `<h4 class="surf-h">${esc(t("dmRules"))}</h4>` + (d.rules || []).map(ruleRow).join("") +
    `<div class="row"><div class="pt"><input id="dmName" type="text" placeholder="${esc(t("dmRuleName"))}"><select id="dmType"><option value="keyword">${esc(t("dmTypeKeyword"))}</option><option value="welcome">${esc(t("dmTypeWelcome"))}</option><option value="faq">${esc(t("dmTypeFaq"))}</option></select><input id="dmKeyword" type="text" placeholder="${esc(t("dmKeyword"))}"><textarea id="dmTemplate" rows="2" placeholder="${esc(t("dmTemplate"))}"></textarea><label class="muted small"><input type="checkbox" id="dmAuto"> ${esc(t("dmAutoSend"))}</label></div><button class="pill go" data-dmsave="1">${esc(t("dmSave"))}</button></div>` +
    `<h4 class="surf-h">${esc(t("dmQueue"))}</h4>` + ((d.queue || []).length ? d.queue.map(qRow).join("") : `<div class="row"><span class="muted small">${esc(t("dmEmpty"))}</span></div>`);
  const tg = $("#dmToggle"); if (tg) tg.onchange = async () => { await api("dm/toggle", { method: "POST", json: { enabled: tg.checked } }).catch(() => {}); renderDm(); };
  $$("#dmBox [data-dmconnect]").forEach(b => b.onclick = () => connectLink("instagram"));
  $$("#dmBox [data-dmcheck]").forEach(b => b.onclick = async () => { await api("dm/check", { method: "POST", json: {} }).catch(() => {}); renderDm(); });
  $$("#dmBox [data-dmsave]").forEach(b => b.onclick = async () => { const r = await api("dm/rules", { method: "POST", json: { name: $("#dmName").value, type: $("#dmType").value, keyword: $("#dmKeyword").value, template: $("#dmTemplate").value, autoSend: $("#dmAuto").checked } }).catch(() => null); if (r && !r.ok) toast(r.error || t("netErr"), true); renderDm(); });
  $$("#dmBox [data-dmdel]").forEach(b => b.onclick = async () => { await api("dm/rules/delete", { method: "POST", json: { id: b.dataset.dmdel } }).catch(() => {}); renderDm(); });
  $$("#dmBox [data-dmapprove]").forEach(b => b.onclick = async () => { const r = await api("dm/approve", { method: "POST", json: { id: b.dataset.dmapprove } }).catch(() => null); if (r && !r.ok) toast(r.error === "connect" ? t("dmDraft") : (r.error || t("netErr")), true); renderDm(); });
  $$("#dmBox [data-dmdiscard]").forEach(b => b.onclick = async () => { await api("dm/discard", { method: "POST", json: { id: b.dataset.dmdiscard } }).catch(() => {}); renderDm(); });
}
/* v124: native chat bubble (over other apps) — shell bridge. The web app
   alone CANNOT draw over other apps; only the Android shell (DivyaPlugin)
   can, after the one-time "Display over other apps" grant. Until this
   bridge existed nothing ever enabled the bubble, so it never showed. */
function divyaPlugin() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.DivyaPlugin) || null; } catch { return null; } }
async function refreshBubbleRow() {
  const sw = $("#setBubble"), sub = $("#bubbleSub"); if (!sw || !sub) return;
  const p = divyaPlugin();
  if (!p) { sw.checked = false; sw.disabled = true; sub.textContent = t("bubbleNeedApp"); return; }
  sw.disabled = false;
  try {
    const st = await p.getBubbleState();
    sw.checked = !!(st && st.bubbleEnabled && st.overlayGranted);
    sub.textContent = st && st.overlayGranted ? (st.bubbleEnabled ? t("bubbleOn") : t("bubbleSub")) : t("bubbleNeedPerm");
  } catch { sub.textContent = t("bubbleBridgeErr"); }
}
async function bubbleToggle() {
  const sw = $("#setBubble"); const p = divyaPlugin(); if (!sw) return;
  // v178: a missing/old bridge must say so, never leave the switch
  // silently refusing to turn on (Ajju: toggle on avvatledhu).
  if (!p || !p.getBubbleState || !p.requestOverlayPermission || !p.setBubbleEnabled) { sw.checked = false; toast(t("bubbleBridgeErr")); refreshBubbleRow(); return; }
  try {
    if (sw.checked) {
      const st = await p.getBubbleState();
      if (!st || !st.overlayGranted) {
        try { localStorage.setItem("bubblePending", "1"); } catch {}
        await p.requestOverlayPermission();
        sw.checked = false; toast(t("bubbleNeedPerm")); refreshBubbleRow(); return;
      }
      const r = await p.setBubbleEnabled({ enabled: true });
      sw.checked = !!(r && r.enabled);
      toast(sw.checked ? t("bubbleOn") : t("bubbleNeedPerm"));
    } else {
      await p.setBubbleEnabled({ enabled: false });
      toast(t("bubbleOff"));
    }
  } catch { sw.checked = false; }
  refreshBubbleRow();
}
$("#setBubble") && ($("#setBubble").onchange = bubbleToggle);
async function refreshPhoneRow() {
  const sub = $("#phoneSub"); if (!sub) return;
  const p = divyaPlugin();
  if (!p || !p.getPhoneControlState) { sub.textContent = t("phoneNeedApp"); return; }
  try { const st = await p.getPhoneControlState(); sub.textContent = st && st.accessibilityOn ? t("phoneOn") : t("phoneNeedAccess"); }
  catch { sub.textContent = t("phoneSub"); }
}
$("#phoneRow") && ($("#phoneRow").onclick = async () => {
  const p = divyaPlugin();
  if (!p || !p.openAccessibilitySettings) { toast(t("phoneNeedApp")); return; }
  try { await p.openAccessibilitySettings(); } catch {}
});
refreshPhoneRow();
async function bubbleResumeCheck() {
  // Back from the system overlay-permission screen: finish enabling.
  try {
    if (localStorage.getItem("bubblePending") !== "1") { refreshBubbleRow(); return; }
    const p = divyaPlugin(); if (!p) return;
    const st = await p.getBubbleState();
    if (st && st.overlayGranted) { localStorage.removeItem("bubblePending"); await p.setBubbleEnabled({ enabled: true }); toast(t("bubbleOn")); }
  } catch {}
  refreshBubbleRow(); refreshPhoneRow();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) bubbleResumeCheck(); });
window.addEventListener("focus", bubbleResumeCheck);
window.addEventListener("pageshow", bubbleResumeCheck);
refreshBubbleRow();

/* v51 (F5): keyboard open -> the bottom tab bar hides (composer only) and
   the chat re-scrolls to the newest message, so composer + tab bar +
   keyboard never stack over messages. Detection: the visual viewport
   shrinking well below the largest height seen this session (works with
   interactive-widget=resizes-content and on real Android keyboards). */
let __vvMax = 0;
function kbWatch() {
  const vv = window.visualViewport; if (!vv) return;
  __vvMax = Math.max(__vvMax, vv.height);
  const open = __vvMax - vv.height > 120;
  if (open !== document.body.classList.contains("kb-open")) { document.body.classList.toggle("kb-open", open); if (open && cur === "chat") setTimeout(scrollDown, 60); }
}
if (window.visualViewport) { visualViewport.addEventListener("resize", kbWatch); kbWatch(); }

/* v130: intro — short, skippable, never blocks app use */
(function introInit() {
  const el = document.getElementById("intro"); if (!el) return;
  const done = () => { el.classList.add("done"); setTimeout(() => el.remove(), 400); };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.remove(); return; }
  try { if (localStorage.getItem("julieIntroSeen")) { el.remove(); return; } localStorage.setItem("julieIntroSeen", "1"); } catch {} // v220: once ever, not a 2.8s overlay on every reopen
  el.addEventListener("click", done);
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " " || e.key === "Escape") done(); });
  setTimeout(done, 2800);
})();

/* Background-resilient chat phone-task driver start: start in ANY
   bridged WebView at boot, watching briefly for the bridge and
   retrying on visibilitychange/focus. phonePollStart() is
   idempotent (one timer) and polls chat phone tasks only. */
let phoneBgWatch = 0, phoneBgStarted = false;
function phoneBgTryStart() {
  if (phoneBgStarted) return;
  const p = divyaPlugin();
  if (p && p.phoneControl) { phoneBgStarted = true; if (phoneBgWatch) { clearInterval(phoneBgWatch); phoneBgWatch = 0; } phonePollStart(); }
}
function phoneBgWatchStart() {
  if (phoneBgWatch || phoneBgStarted) return;
  phoneBgTryStart();
  if (phoneBgStarted) return;
  let n = 0;
  phoneBgWatch = setInterval(() => { phoneBgTryStart(); if (phoneBgStarted || ++n >= 30) { clearInterval(phoneBgWatch); phoneBgWatch = 0; } }, 2000);
}
phoneBgWatchStart();
document.addEventListener("visibilitychange", () => { if (!document.hidden) phoneBgTryStart(); });
window.addEventListener("focus", phoneBgTryStart);
