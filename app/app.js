"use strict";
// Host failover (Ajju 2026-12-03): an ordered pool of up to 4 Julie
// servers. Server 1 is the primary (two doors to the SAME Worker: the
// workers.dev host and this origin's /api proxy — a network door, not a
// backup). Backup servers (the user's own free Cloudflare copies, set
// up by Julie with the user's one Allow) join the pool from the Setup
// screen; the pool is cached on-device so failover works even when the
// primary is down. On unreachable/500/1101 the pool auto-shifts to the
// next healthy server and returns to the primary when it recovers.
const PRIMARY_SERVER = { id: "primary", name: "Julie server 1", bases: ["https://divya.n8n00101.workers.dev/api", "/api"] };
function cachedServers() { try { const v = JSON.parse(localStorage.getItem("dv_pool_servers") || "null"); if (Array.isArray(v) && v.length) return v; } catch {} return [PRIMARY_SERVER]; }
const apiPool = createJulieApiPool({
  servers: cachedServers(),
  storage: { get: k => localStorage.getItem("dv_pool_" + k), set: (k, v) => localStorage.setItem("dv_pool_" + k, v) },
  onStatus: ev => { if (ev.type === "shift") toast(t("serverShifted", ev.name)); if (ev.type === "return-primary") toast(t("serverBack")); renderServerPool(); },
});
let API = (apiPool.getState().servers[0] || {}).bases?.[0] || PRIMARY_SERVER.bases[0];
function activeServerId() { return apiPool.getState().activeId || "primary"; }
function tokenForActive() { const id = activeServerId(); if (id === "primary") return S.token; try { return (JSON.parse(localStorage.getItem("dv_toks") || "{}"))[id] || ""; } catch { return ""; } }
function saveTokenForActive(tok) { const id = activeServerId(); if (id === "primary") return; try { const m = JSON.parse(localStorage.getItem("dv_toks") || "{}"); if (tok) m[id] = tok; else delete m[id]; localStorage.setItem("dv_toks", JSON.stringify(m)); } catch {} }
const APP_URL = "https://divya-app.n8n00101.workers.dev";
// App version — KEEP IN SYNC with sw.js `const V`. checkUpdate() compares the live
// sw.js file against this so a phone can never stay stuck on a stale cached shell.
const APP_V = "julie-v160";
const BASE = new URL(".", location.href.split("#")[0].split("?")[0].replace(/\/setup$/, "/")).href; // works at / and at /divya-edit-worker/app/
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = { get: (k, d) => { try { const v = localStorage.getItem("dv_" + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem("dv_" + k, JSON.stringify(v)), del: k => localStorage.removeItem("dv_" + k) };
const S = { token: store.get("token", ""), tok: store.get("tok", null), number: store.get("number", ""), acct: store.get("acct", null), admin: store.get("admin", false), lang: store.get("lang", "en"), voice: store.get("voice", true), vf: store.get("vf", false), blind: store.get("blind", false), theme: store.get("theme", "light"), wake: store.get("wake", false), consent: store.get("consent", false), voiceId: store.get("voiceId", "house-julie"), lvMini: store.get("lvMini", false) };
if (!store.get("museLightV149", false)) { S.theme = "light"; store.set("theme", "light"); store.set("museLightV149", true); } // v149: Ajju selected Muse Design 4 clean light — existing phones move to it once; Settings can change it after.
 // v106: default OFF — the live browser view carries Muse's elements only; the floating message box is an opt-in Julie extra (Settings), never part of the standard browser view
let adminCheckState = S.admin ? "yes" : "unknown"; // v145: Admin screen explains itself instead of silently bouncing when admin is false/unchecked
const isAndroid = /android/i.test(navigator.userAgent), isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata"; } catch { return "Asia/Kolkata"; } })();

/* ---------- text ---------- */
// Indian units for token display: 1 lakh = 100,000; 1 crore = 10,000,000.
function fmtTok(n) { n = Math.round(+n || 0); if (n >= 1e7) return (n / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 1 }) + " crore"; if (n >= 1e5) return (n / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 1 }) + " lakh"; return n.toLocaleString("en-IN"); }
const T = {
  te: {
    skip: "Content ki vellu", numLabel: "WhatsApp number", codeLabel: "6 ankela code",
    loginSub: "Nee WhatsApp number ivvu. Code WhatsApp ki vasthundi.", loginSub2: "Nee personal AI.", loginWays: "Login vidhanam", tabLogin: "Login", tabSignup: "Sign up", tabWa: "WhatsApp",
    idLabel: "Email leda phone number", idPh: "Email leda phone number", pwLabel: "Password", newPwLabel: "Password (kanisam 8)", nameLabel: "Nee peru", emailLabel: "Email", phoneLabel: "Phone (WhatsApp) — optional", showPw: "Password chupinchu",
    logIn: "Login", forgot: "Password marchipoyava?", createAcct: "Account create cheyyi", suHint: "Kotha accounts Free plan lo start avthayi.",
    forgotT: "Password reset", forgotSub: "Nee email leda verified phone ivvu. Email ki email code, phone ki WhatsApp code vasthundi.", fgWaBtn: "WhatsApp code pampu", sendResetCode: "Reset code pampu", backLogin: "Login ki venakki", setPw: "Kotha password set cheyyi", rsSentTo: n => `${n} ki WhatsApp lo code pampa.`, rsSentEmail: n => `${n} ki email lo code pampa.`, fgNoChannel: "Ee account ki WhatsApp phone link avvaledu, email code kuda ippudu pampaledu. Google tho login ayyi Profile lo password marchu, leda Julie owner ni adugu.",
    verifyPhoneT: "Phone verify", pvSentTo: n => `${n} ki WhatsApp lo 6 ankela code pampa.`, later: "Tarvatha", needId: "Email leda phone ivvu.", needPw: "Password ivvu.", need10: "10 ankela number ivvu.", triesLeft: n => ` (${n} tries migilayi)`,
    netBlockedT: "Julie server ki connect avvaledu.", netBlocked: "Nee network (ISP) *.workers.dev ni block chestundochu. Mobile data ↔ Wi-Fi marchi chudu, leda Private DNS (1.1.1.1 / dns.google) on cheyyi.", offline: "Internet ledu. Connection chusi malli try cheyyi.", retry: "Malli try cheyyi",
    serverLimitT: "Julie server limit ayipoyindhi.", serverLimit: "Free server limit ayipoyindhi. Repu morning 5:30 ki reset avthundhi.", serverErrT: "Julie server lo problem undhi.", serverErr: "Nee network problem kadhu — server nundi answer ravatledhu. Konchem aagi malli try cheyu.", tokLoading: "Tokens load avthunnayi…", tokUnavailable: "Tokens ippudu chupinchalenu — server answer ivvatledhu.", tokUnavailableLimit: "Server limit ayipoyindhi — tokens repu morning 5:30 ki malli kanipisthayi.",
    account: "Account", phoneOk: n => `Phone: ${n} ✓ verified`, phoneNone: "Phone link avvaledu. Link chesthe phone tho login + password reset vasthayi.", phonePend: n => `Phone ${n}: inka verify avvaledu.`, sendCode: "Code pampu", phoneLinked: "Phone link ayyindi ✓", delAcct: "Account delete cheyyi", delWarn: "Nee account, login, app chat history delete avuthayi. Password tho confirm cheyyi.", delConfirm: "Delete confirm", deleted: "Account delete ayyindi.", getCode: "Code pampu", verify: "Login", codeHint: "Code raakapothe WhatsApp lo Julie ki \"login\" ani pampu.", changeNum: "Number marchu", codeSentTo: n => `+${n} ki WhatsApp lo code pampa.`, waitCode: "Code already pampa. WhatsApp chudu.",
     sProfile: "Profile", tHome: "Home", tVoice: "Voice", tChat: "Chat", tSetup: "Setup", tPlan: "Plan", tabsLabel: "Main tabs", openProfile: "Profile open cheyyi",
    editsLeftT: "Tokens", notVerified: "verify kaaledu", quotaSub: (left, l) => `Tokens balance — video ki ~1,00,000 tokens · Monday ki reset`, unlimited: "Unlimited", unlimitedSub: "Owner/friend — limit ledu",
        tooBig: "Ee file 24 MB kante pedda. 24 MB lopu video attach cheyyi.", attachVideoMsg: "Ee video ni chat lo edit cheyyi", attachChatNote: "Chat lo edit avthundhi",
    editsLine: (left, l) => "Tokens unte enni videos ina cheyyochu — video ki ~1,00,000 tokens",
    jobQueued: "Edit queue lo undi", jobRunSub2: "Konchem time paduthundi. Ready ayyaka ikkade download vasthundi.", jobDoneSub2: "Download cheyyi (3 rojulu untundi).", jobFailSub2: "Ee edit nee free count lo lekka ledu. Link/file chusi malli try cheyyi.",
    email: "Email", phone: "Phone", planL: "Plan", planFree: "Free", planPrem: "Premium (owner/friend)", waLogin: "WhatsApp login", f0: "Varam ki 5 lakh tokens (free)",
    openMenu: "Menu open cheyyi", closeMenu: "Menu close cheyyi", menu: "Main menu", heyDivya: "Hey Julie — matladu", quickActions: "Shortcuts",
    sHome: "Home", sChat: "Chat", sVoice: "Voice assistant", sConnect: "Accounts connect", sSetup: "Server & API setup", sPlan: "Subscription", sAdmin: "Admin", sDownload: "App download", sMemory: "Memory", sSettings: "Settings", logout: "Logout",
    gChat: "Chat", gVoice: "Voice", gConnect: "Connect", gSetup: "Server setup", gPlan: "Plan", gDownload: "Download", gSettings: "Settings",
    screen: n => `${n} screen`,
    heySub: "Tap chesi matladu: call, WhatsApp, open, songs, reminders",
    noJob: "Edit emi ledu", noJobSub: "Chat lo topic cheppu — Julie video create chesthundi.",
    online: "Online", thinking: "Typing…", listening: "Vintunna…", releaseToSend: "Vadilithe pamputha", typeMsg: "Message…", bubblePh: "Julie tho matladu…", holdMic: "Mic ni press chesi pattuko, matladu, vadilai.", holdToTalk: "Press chesi pattukoni matladu, leda message pampu", attachImage: "Image / video pampu",
    emptyTitle: "Julie", emptySub: "Chat cheyyi, matladu, leda pani cheppu.", s1: "YouTube open cheyyi", s2: "Ippudu time entha?", s3: "Nuvvu em cheyagalavu?",
    length: "Length",
    jobRun: "Edit jarugutondi", jobRunSub: "Konchem time paduthundi. Ready ayyaka ikkade pampistha.", jobDone: "Edit ready ✓", jobDoneSub: "Chat lo chudu.", jobFail: "Edit fail ayyindi", jobFailSub: "Malli try cheyyi.", started: "Video start chesa! Ready ayyaka ikkade pampistha.", jobReadyAgo: a => `${a} kindata ready ayyindhi`, jobStartedAgo: a => `${a} kindata start ayyindhi`, jobFailedAgo: a => `${a} kindata fail ayyindhi`,
    tapToTalk: "Tap chesi matladu", vIdle: "Tap chesi matladu", vWake: "\"Hey Julie\" kosam vintunna…", vListen: "Vintunna… cheppu", vThink: "Alochistunna…", vSpeak: "Cheptunna…", vNoSR: "Ee browser lo always-listening ledu. Orb ni press chesi pattukoni matladu.",
    wakeSub: "App screen meeda open unnantha sepu vintundi", freeTitle: "Free:", freeList: "5 lakh free tokens a week, calls, WhatsApp message, apps/sites open, songs, reminders, time, weather, chinna questions.", proTitle: "Pro:", proList: "unlimited shorts, multi-step agent pani, long research, account automation.",
    voiceHonest: "Julie app open ga, screen meeda unnappude vintundi (web app background lo vinadu). Call/WhatsApp silent ga pampadu: dialer leda WhatsApp ni anni fill chesi open chestundi, nuvvu Call/Send nokkali. Voice recognition browser service (Chrome lo Google) dwara jarugutundi.",
    callBtn: n => `Call ${n}`, waBtn: "WhatsApp open cheyyi", openBtn: n => `${n} open cheyyi`, playBtn: "YouTube lo vinu", openedTab: n => `${n} open chesa — kottha tab lo`, openedApp: n => `${n} open chesa`, openYTApp: "YouTube app open chesa ✓", ytNoApp: "YouTube app phone lo ledu — browser lo open chesa.", ytOpening: "YouTube app open chesthunna…", waApp: "WhatsApp app open chesa ✓", waNoApp: "WhatsApp app phone lo ledu — browser lo open chesa.", waOpening: "WhatsApp app open chesthunna…", updBanner: v => `Kotha version ${v} vachindi — Refresh cheyyi.`, updRefresh: "Refresh cheyyi", updCheck: "App update check cheyyi", updLatest: "App latest version lo undi ✓", bubbleT: "Chat bubble (anni apps meedha)", bubbleSub: "Julie bubble vere apps meedha kuda kanipisthundi", bubbleNeedApp: "Bubble ki Julie Android app (APK) kavali — browser lo radhu", bubbleNeedPerm: "Settings lo 'Display over other apps' allow cheyyi", bubbleOn: "Bubble on ayyindi ✓", bubbleOff: "Bubble off chesa", phoneT: "Phone control", phoneSub: "Chat tho phone apps ni control cheyyi", phoneNeedApp: "Phone control ki Julie Android app (APK) kavali", phoneNeedAccess: "Settings → Accessibility lo Julie ni on cheyyi, tarvatha malli cheppu", phoneDone: "Phone lo chesa ✓", phoneFail: "Phone lo cheyyalekapoya — screen meedha adhi kanipinchaledhu", phoneSetBtn: "Accessibility settings open cheyyi", phoneOn: "Phone control ready ✓", openBlocked: "Browser open cheyanivvaledu — kindha link tap cheyyi", openOff: "Auto-open off lo undi — kindha link tap cheyyi", calBtn: "Google Calendar lo add cheyyi", subBtn: "Plans chudu", pickContact: "Contacts nunchi select", typeNumber: "Number type cheyyi",
    noNumber: n => `${n} number naa daggara ledu. "save ${n} 98xxxxxxxx" ani cheppu, leda contacts nunchi select cheyyi.`, askNumber: n => `${n} phone number?`, saved: (n, x) => `${n} number save chesa (+${x}). Ee phone lo matrame untundi.`,
    remFire: t => `Reminder: ${t}`, notifTitle: "Julie reminder",
    connectNote: "Login page browser lo open avuthundi. Connect ayyaka ikkadiki tirigi raa.", connect: "Connect", connectedP: "Connected", soon: "Tvaralo", ytNoChannel: "Connect ayyindhi, kani ee account lo YouTube channel kanipinchaledu", connNoAccount: "Connect ayyindhi, kani account kanipinchaledu", ytNoChannelShort: "Channel kanipinchaledu", connNoAccountShort: "Account kanipinchaledu", acctTitle: "Google accounts", acctAdd: "＋ Account add cheyyi", addAcc: "+ Add acc", acctDefault: "Default", acctMakeDefault: "Default cheyyi", acctRemove: "Remove", acctRemoveQ: "Ee account remove cheyala?", acctCap: "10 accounts ayipoyayi — kothadi add cheyalante mundhu okati remove cheyyi.", acctYtNone: "YouTube channel ledu", acctExpired: "Malli connect cheyyali", ytWallShort: "Channel check avvaledu", ytWall: "Connect ayyindhi, kani channel check avvaledu (YouTube API wall) — account ki channel ledhu ani kaadhu, konchem sepu aagi malli chudu", acctYtWall: "Channel check avvaledu", passTitle: "Secure password card", passSub: "Nee provider account password ikkada save cheyyi — sealed ga untundhi, evariki kanipinchadhu, chat lo eppudu pampaku. Sign-in kavalsinappudu Julie automatic ga vaduthundhi, malli adagadhu.", passProvL: "Provider", passEmailL: "Email (account email, unte)", passL: "Password", passPh: "Password ikkada type cheyyi", passSave: "Sealed ga save cheyyi", passSaved: "Saved ✓ — sealed ga undhi", passNone: "Inka password save avvaledu.", passChain: "Kotha accounts kosam (Julie create chesevi)", passDel: "Saved password remove cheyyi", passMsgOk: "Save ayyindhi ✓ — sealed ga undhi, evariki kanipinchadhu.",
    setupIntro: "Rendu veellu matrame: (1) Automate with Julie — Julie ne anni setup chesthundhi, nee okka permission tho. (2) Manual — nee daggara already oka model key unte, kindha Add Model lo ivvu. Anthe.",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "Nee daggara already oka AI model key unte ikkada ivvu — Julie test chesi save chesthundhi, tarvatha chat ki ade brain avuthundhi. Key ni chat lo pampaku — ikkada secure card lone ivvu.", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "udaa: gpt-5 — lekapothe provider peru: cerebras, groq", modelKeyPh: "API key paste cheyyi", modelOwn: "Nee key nee own server lone sealed ga untundhi — andukani adi misuse avvadhu, evariki kanipinchadhu.", kaggleTitle: "Kaggle GPU — fast voice", kaggleSub: "Voice fast ga avadaniki free GPU. Julie ne Automate tho nee Kaggle account create cheyyagaladhu (OTP/captcha steps maatrame neeku aduguthundhi) — leda nuvve kaggle.com lo account create chesi phone verify chesi, Settings → API → Create New Token nunchi kaggle.json username + key ikkada paste cheyyi.", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "kaggle.json lo unna key paste cheyyi", kaggleNone: "Kaggle inka connect avvaledu.", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "Nee Kaggle account, nee key — sealed ga save avthundhi, evariki kanipinchadhu. Kaggle limit ayithe Julie automatic ga GitHub runners ki switch avthundhi.", modelNone: "Inka nee own model save avvaledu.", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `Nee keys (${n})`, keysNone: "Inka keys emi add avvaledu.", memSub: "Julie nee gurinchi em gurthu pettukundho ikkada chudachu — tappu unte edit chey, avasaram lekunte forget chey.", memNotes: "Nuvvu gurthu pettukomanna vi", memSummaries: "Paatha conversations summaries", memEmpty: "Inka memory emi ledu. Chat lo 'gurthu pettuko…' ani chepthe ikkada kanipisthundhi.", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Save ayyindi ✓", memForgot: "Marchipoyindi ✓", memFacts: "Nee details", keyWorking: "Working ✓", keyNotWorking: "Pani cheyatledu", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Test chesthunna…", tcTitle: "Take Control — sign-in screen", tcHint: "Ee screen Julie browser dhi. Screen meeda tap chesi, kindha box lo type chesi sign in cheyu — ayyaka paina 'Nenu chesa ✓' nokku.", tcTypeBtn: "Type cheyyi", tcPh: "Ikkada type cheyyi…",
    googleRow: "Continue with Google", googleSub: "Nee email ni setup ki vaadutham", continueGoogle: "Continue", orLoginPw: "leda",
    consent: "Naa keys ni Julie encrypt chesi save chesi, naa requests kosam matrame vaadadaniki permission istunna.", guideBtn: "🔊 Voice tho manual setup",
    needConsent: "Julie thane cheyyanivva? Anni steps thane chesthundhi — code adigithe matrame nuvvu type chesthav.", allow: "Allow", cancel: "Cancel", save: "Save", next: "Next step", done: "Ayyindi", delData: "Naa data delete cheyyi", delDataConfirm: "Nee account, chats, tokens — anni delete avthayi. Ee action ni venakki theeyalem. Confirm cheyala?", delDataDone: "Nee data delete chesam.", templateLabel: "Style template",
    stepNot: "Inka ledu", stepOk: w => `Connected${w ? " · " + w : ""}`, stepFail: "Test fail", oneTap: "One-tap connect", openCreate: "Open & key create", pasteKey: "Key ikkada paste cheyyi", paste: "Paste", testSave: "Test & save", test: "Test", remove: "Remove", oauthSoon: "OAuth login tvaralo; ippudu token paste cheyyi.",
    foundKey: (n, l) => `${n} key dorikindi (…${l}). Save cheyyana?`, keySaved: n => `${n} key save ayyindi, test pass.`, keyBad: n => `Idi ${n} key laaga ledu.`,
    guideStep: (n, d) => `${n} manual step. ${d} Nee daggara key unte ikkada paste cheyyi — leda one-tap setup tho Julie anni chesthundhi.`, guideReturn: "Key copy chesava? Clipboard nunchi chustunna.", guidePaste: "Key ni box lo paste chesi Test & save nokku.", guideDone: "Anni steps ayyayi. Super!", guideNextQ: n => `Next: ${n}. Continue cheyyana?`,
    serverTitle: "Nee sontha server: ", serverText: "Cloudflare server kuda Julie ne setup chesthundhi — nee okka permission tho. Neeku emi cheyalsina pani undadhu.", serverShifted: n => `Server 1 limit ayipoyindhi — ${n} ki shift ayya. Julie continue avthundhi.`, serverBack: "Server 1 malli work avthundhi — venakki vachesa.", serverLogin: "Backup server meedha login avvu — nee main session safe gane undi.", serverPoolT: "Nee servers (auto-shift)", serverSetupBtn: "Backup server setup cheyu", serverSetupAsk: "Nee sontha free Cloudflare account lo Julie oka backup server setup chesthundhi. Nuvvu okkasari sign-in cheyali, migilina anni Julie chesthundhi. Allow chesthava?", serverSetupStart: "Backup server setup start chesa — sign-in step vasthe app lone chupistha.", serverNone: "Backup server inka ledu. Server 1 limit ayithe Julie aagipothundhi.", serverActive: "ippudu idhe work avthundhi", serverDown: "down",
    d_openrouter: "Free AI models tho brain (backup).", d_groq: "Fast brain + voice-to-text.", d_gemini: "Images/screenshots chadavadaniki.", d_cloudflare: "Nee sontha server (Worker) kosam.", d_github: "Video machine (Actions) kosam.", d_huggingface: "AI models/voices kosam.",
    planNow: (p, bal) => `Nee plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} — video ki ~1,00,000 tokens; tokens unte enni videos ina cheyyochu.`,
    freePlan: "Free", f1: "Voice commands: call, WhatsApp, open apps, songs, reminders, time, weather", f2: "Chat & chinna questions", f3: "Blind users kosam voice-first mode", f4: "Nee sontha API keys vaadochu",
    p1: "Unlimited video edits", p2: "Multi-step agent pani, long research", p3: "Account automation (post/upload — nee OK tho)", priceSoon: "Price: tvaralo", comingSoon: "Tvaralo vasthundi", noPayNote: "Ippudu payments levu. Pro ready ayyaka cheptham.", payMethodT: "Payment method", payNone: "Inka payment method add cheyyalehu", payNoneShort: "Ledhu", payNotConnected: "Provider connect avvalehi", payAdd: "Payment method add cheyyi", paySetupNote: "Card details Julie lo eppudu collect cheyyamu. Card provider hosted secure page lone enter cheyyali.", payNotReady: "Payment provider inka connect avvalehi — owner provider account/KYC setup ayyaka hosted secure page open avthundhi. Card details ikkada ivvaku.", payFeeNote: "Razorpay fee thakkuva (2% + GST). Direct UPI 0% kaani manual verify — tarvatha option.", payProcessing: "Payment process avthundhi…", payDone: "Payment ayithe tokens permanent ga add avthayi.", paySuccess: "Payment success — tokens add ayyayi.", payFailed: "Payment fail ayindhi. Tokens em deduct avvaledhu.", payCancelled: "Payment cancel ayindhi. Tokens em deduct avvaledhu.", payReady: "Razorpay connect ayindhi", needField: "Mundu details enter cheyu.", payPhoneNeeded: "Payment ki phone number link cheyyali — profile lo phone verify chesi malli try cheyu.", payKeysT: "Payment keys (secure card)", payKeysSub: "Razorpay / Cashfree keys ikkada enter cheyu. Keys sealed ga save avthayi, evariki kanipinchavu. Chat lo keys eppudu pampaku.", payKeysIdL: "Key ID", payKeysSecL: "Secret key", payKeysWhL: "Webhook secret (optional)", payKeysSave: "Keys save cheyu", payKeysSaved: "Keys save ayyayi ✓ — sealed ga unnayi.", payKeysBad: "Keys sariga ivvu — Key ID + Secret key rendu kavali.", payKeysIncomplete: "Secret key incomplete ga undhi — Razorpay dialog nundi full Secret copy chesi malli save cheyu.", currentPlan: "Current plan", payPickPack: "Painunna pack nokku — Razorpay secure page open avthundhi.", payKeysAdminOnly: "Admin account tho login ayyi keys save cheyu.", payKeysNet: "Server reach avvaledu. Malli try cheyu.", planAdminKeys: "Payment keys pettali (Admin)", adminLockedT: "Admin access", adminChecking: "Admin access check chesthunna…", adminLockedMsg: a => `Ee account ki Admin access ledhu${a ? " (" + a + ")" : ""}. Admin account tho login avvu.`, adminCheckFail: "Admin access check avvaledhu. Internet chusi malli try cheyu.", adminRecheck: "Malli check cheyu",
    installNow: "App install cheyyi", installed: "Julie ee device lo already app laaga install ayyindi ✓", canInstall: "Ee browser lo one-tap install undi.", cantPrompt: "Ee browser auto install chupinchadu — kinda steps follow avvu.", notApk: "Idi browser nunchi app laaga install avuthundi (PWA). Play Store APK kaadu.",
    and1: "Chrome lo ee page open cheyyi.", and2: "Paina \"App install cheyyi\" nokku, leda menu (⋮) → \"Install app\" / \"Add to Home screen\".", and3: "Home screen lo Julie icon vasthundi.",
    ios1: "Safari lo ee page open cheyyi.", ios2: "Share (□↑) nokku → \"Add to Home Screen\".", ios3: "\"Add\" nokku. Home screen nunchi open cheyyi.",
    pc1: "Chrome/Edge address bar lo install icon (⊕ / monitor) nokku.", pc2: "Leda menu → \"Install Julie\" / \"Apps → Install this site as an app\".",
    language: "Language", voiceReplies: "Voice replies", voiceRepliesSub: "Mic lo adigithe Julie gattiga reply chestundi", voiceFirst: "Voice-first mode", voiceFirstSub: "Prathi result gattiga cheptundi, answer tarvatha malli vintundi (blind users kosam)", blindMode: "Blind Mode", blindModeSub: "Anni voice tho — pedha buttons, high contrast, captcha guide, voice signup", theme: "Theme", auto: "Auto", light: "Light", dark: "Dark", connected: "Connected accounts",
    inviteTitle: "Friends ni invite cheyyi", inviteSub: "Okkaru join aithe iddariki 10 lakh tokens (10 shorts leda 1× 10-min video). Pool tokens expire avvavu.", copy: "Copy", redeem: "Redeem", inviteStatus: (i, e) => `${i} invites · ${e} tokens vachayi`, tokSub: (w, p, v, d) => `Week lo ${fmtTok(w)} tokens migilayi · permanent ${fmtTok(p)} · video ki ~1,00,000 tokens · reset ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens expire avvavu", voiceSignup: "Voice tho signup cheyyi", voiceIncluded: "Voice assistant included — anni plans lo", tokensL: "Tokens", quickActionsT: "Quick actions", tokTotalL: "Motham tokens", setupHeroPaused: n => `Setup paused — ${n} kosam nee okka tap kavali`, setupHeroWaiting: "Setup — verification mail kosam waiting, Julie ye open chesthundhi", setupProgress: (a, b) => `${a}/${b} models ready ayyayi`, inviterModelsNote: "Nee own models inka ready avvaledhu — invite chesina user models tho pani chesthunna. Nee keys ready ayyaka automatic ga nee models ke shift avutha.", capDone: "Captcha solve chesa ✓", capNo: "Sare, solve cheyaledu.", capAskShot: "Captcha screenshot pampu, nenu chadivi answer cheptha.", blindHello: "Blind Mode on. Anni voice tho cheptha.",
    netErr: "Network problem. Malli try cheyyi.", micDenied: "Mic permission ivvu (browser settings lo).", noRec: "Ee browser lo voice record avvadu.", loggedIn: n => `${n} tho login`, orDone: "OpenRouter connect ayyindi ✓", orFail: "OpenRouter connect avvaledu.",
    voicePick: "Voice (Julie gonthu)", voiceLoading: "Voices load avthunnayi… (modati sari ~90 MB download)", voiceMaking: "Voice tayyor avthundhi…", lvMiniT: "Floating message box", lvMiniSub: "Live view paina chinna message box — page nunchi bayataki rakunda Julie tho matladachu", lvMiniPh: "Julie ki message…", lvMiniSent: "Julie ki pampina ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices load avvaledhu — internet check chesi malli try cheyyi. Ippudu system voice tho matladthunna.", voiceRetry: "Voices malli load cheyyi", voiceRetryNote: "Kokoro load avvaledhu — ippudu phone system voice matrame play avthundhi, andhuke anni voices okela vinipisthayi.", voicePlayedSystem: l => `Ee voice Kokoro kadhu — phone system voice (${l}) tho play ayyindhi. Kokoro load ayyaka selected voice vintundhi.`, voiceNoVoice: "Voice play avvaledhu — Kokoro load avvaledhu, phone lo voice kuda ledu. Internet check cheyyi.", voiceSample: "Ee voice tho matladutha.", voiceHouseNote: "Idhi Julie sontha voice — sample approve chesina recording ye, as-it-is.", voiceHouseDown: "Julie voice ippudu andubatulo ledhu — cheppakunda vere voice ki marchanu.", vChild: "Pillalu", vTeen: "Teenage", vAdult: "30–60", vElder: "60+ peddalu", vFemale: "Female", vMale: "Male", gsAsk: "Setup cheyala? Julie anni setup chesthundhi — accounts, API keys, server — neeku emi cheyalsina pani undadhu.", gsDeclined: "Sare, setup cheyaledu. Chat panichesthundi — setup kavali ante Setup screen lo eppudaina start cheyochu.", gsStopped: "Sare, ikkada aapesthunna. Setup screen lo continue cheyochu.", gsVerifyAsk: "Verification mail vachindhi — link Julie ne open chesthundhi, migilina anni nene chestha.", sPost: "YouTube post", postIntro: "Edit chesina video ni YouTube lo post cheyyi. Title, description, tags ivvu, schedule kuda set cheyochu.", postVideo: "Video (job id leda link)", postJobPh: "Job id leda video link", postTitle: "Title", postDesc: "Description", postTags: "Tags (comma tho)", postTagsPh: "julie, ai, video", postPrivacy: "Privacy", postSchedule: "Schedule (optional)", postThumb: "Thumbnail (optional)", postBtn: "YouTube lo post cheyyi", postDone: "Post ayyindi ✓", postViews: "Views", postLikes: "Likes", postComments: "Comments", postNeedVideo: "Video job id leda link ivvu.", sHistory: "Naa activity", gHistory: "Naa activity", histIntro: "Nee videos mariyu lecture rooms anni ikkade. Video download cheyochu; lecture room ni captions tho video ga kuda download cheyochu.", histEmpty: "Inka emi ledu. Chat lo video attach cheyyi leda lecture adugu.", histWatch: "Chudu / Download", histUpload: "Upload cheyu", histDone: "Ready", histFail: "Fail ayyindi", histEditing: "Edit avthondi", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Lecture open cheyu", lecDownload: "Captions tho video download", lecMaking: "Lecture video thayaravthondi…", lecFail: "Lecture video fail ayyindi — malli try cheyu", lecSteps: n => `${n} steps`,
    setupOneTap: "One-tap setup start cheyyi (okka permission)", setupConsent: "Okka permission tho Julie anni chesthundhi — accounts create cheyyadam, API keys theeskovadam, captchas solve cheyyadam, server setup — anni Julie ne chesthundhi. Neeku emi cheyalsina pani undadhu.", setupHowT: "Setup ela work avthundhi?", setupHowDivyaT: "Julie chesthundhi: ", setupHowDivya: "accounts create cheyyadam, API keys theeskovadam, captchas solve cheyyadam, Cloudflare server setup cheyyadam — anni Julie ne chesthundhi, nee okka permission tho.", setupHowYouT: "Neeku okkasari matrame: ", setupHowAfterT: "Tarvatha: ", setupHowAfter: "setup ayyaka Julie chat lo neeku chepthundhi — appudu nunchi Julie nee accounts tho panichesthundi.", setupHowNote: "Julie anni chesthundhi — nee permission tho. SMS code thappa, neeku emi cheyalsina pani undadhu — verification link Julie ne open chesthundhi.", setupStepNote: "Kindha prathi step ki state untundhi: Connected = key save ayyindhi ✓ · Waiting on you = SMS code, leda email link (Julie ne open chesthundhi) matrame kavali · Not set = inka cheyyaledu · Test fail = key work avvatledhu, malli try cheyyi.", stepWaiting: "Wait chesthundhi — SMS code, leda email link (Julie open chesthundhi)", stepYouDo: "Ee step ni Julie chesthundhi — neeku emi cheyalsina pani ledu.", setupNeedEmail: "Kotha accounts kosam email kavali — Profile lo email set cheyyi.", setupOpen: "Browser lo open cheyyi", liveBtn: "Browser open cheyyi", liveTitle: "Julie browser — live", liveWaiting: "Browser frame kosam wait chesthunna…", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "Setup ayyindhi ✓", setupRunning: "Setup nadusthundhi…", setupPaused: "Pause ayyindhi — nee okka tap kosam aagindhi.", setupFailed: "Setup fail ayyindhi.", setupStalled: "Setup aagipoyindhi", setupStalledSub: "30 nimishalu nunchi progress ledu — setup machine aagipoyindhi emo. Retry chesi malli start cheyyi.", setupStepStalled: "Aagipoyindhi — progress ledu", setupRetry: "Setup malli cheyu", setupAsk: "Setup cheyala? Julie anni setup chesthundhi — accounts, API keys, server — neeku emi cheyalsina pani undadhu.", setupAllow: "Setup cheyu", setupDoneMsg: "Setup aipoyindhi ✓ — chat ippudu ready", setupFeedLine: "Setup status motham Setup screen lone undhi — chat lo okka line matrame.", setupStepDone: "Ayyindhi ✓", setupStepRunning: "Jarugutondhi…", setupStepPaused: "Nee okka tap kosam aagindhi", setupStepFailed: "Fail ayyindhi — migilina steps tho continue chesthunna", setupPauseEmail: "Verification link nee email ki vachindhi — link ni nuvvu tap cheyyaku, Julie ne link open chesi sign in avthundhi.", gmailConsentT: "Gmail permission kavali", gmailConsentLine: "Gmail read permission kavali — okkasari allow cheyu, Julie thane verification mail chadivi setup continue chesthundhi.", gmailAllowBtn: "Gmail allow cheyyi", gmailWaitMail: "Verification mail kosam chusthunna — mail vachaka Julie thane link open chesthundhi.", lvMailNoToken: "Julie ki nee Gmail permission ledhu — anduke verification link thane theesukolekunda undhi. Setup screen lo 'Gmail allow cheyyi' okkasari tap cheyyi — tarvatha link Julie ne open chesthundhi. (Runner wait chesthundhi.)", gmailReadErr: "Gmail chadavaledhu — malli try chesthunna.", setupPauseSms: "Phone ki vachina SMS code ni ikkada ivvu, migilina anni nene chestha.", setupDidIt: "Nenu chesa ✓", setupPauseSignin: "Sign-in kavali — 'Take control' tho Julie browser lo sign in cheyu, tarvatha 'Nenu chesa ✓' nokku.", setupPauseCaptcha: "Image challenge vachindhi — 'Take control' tho okkasari chusi continue cheyu.", autoLogT: "Julie thane chesina setup — auto log", openYT: "YouTube open cheyyi", setupYouEmail: "Verification link nee email ki vachindhi — link ni nuvvu tap cheyyaku, Julie ne link open chesi sign in avthundhi.", setupYouSms: "Phone ki vachina SMS code ni okkasari ivvu — migilina anni nene chestha.", capSolving: "Captcha vachindhi — Julie ne solve chesthundhi, nee permission tho.", capNeedTap: "Image challenge aithe okka tap cheppu, nenu solve chestha.", browseT: "🌐 Browser pani", browseRunningT: "🌐 Browse nadusthundhi…", browseDoneT: "🌐 Browse ayipoyindhi ✓", browseFailT: "🌐 Browse complete avvaledu", browsePausedT: "🌐 Browse pause — nee okka step kavali",
  },
  en: {
    skip: "Skip to content", numLabel: "WhatsApp number", codeLabel: "6-digit code",
    loginSub: "Enter your WhatsApp number. The code comes on WhatsApp.", loginSub2: "Your personal AI.", loginWays: "Ways to log in", tabLogin: "Log in", tabSignup: "Sign up", tabWa: "WhatsApp",
    idLabel: "Email or phone number", idPh: "Email or phone number", pwLabel: "Password", newPwLabel: "Password (8+ characters)", nameLabel: "Your name", emailLabel: "Email", phoneLabel: "Phone (WhatsApp) — optional", showPw: "Show password",
    logIn: "Log in", forgot: "Forgot password?", createAcct: "Create account", suHint: "New accounts start on the Free plan.",
    forgotT: "Reset password", forgotSub: "Enter your email or verified phone. Email gets an email code; phone gets a WhatsApp code.", fgWaBtn: "Send WhatsApp code instead", sendResetCode: "Send reset code", backLogin: "Back to log in", setPw: "Set new password", rsSentTo: n => `Code sent on WhatsApp to ${n}.`, rsSentEmail: n => `Code sent by email to ${n}.`, fgNoChannel: "This account has no linked WhatsApp phone and an email code can't be sent right now. Log in with Google and change the password in Profile, or ask the Julie owner for help.",
    verifyPhoneT: "Verify phone", pvSentTo: n => `We sent a 6-digit code on WhatsApp to ${n}.`, later: "Later", needId: "Enter your email or phone.", needPw: "Enter your password.", need10: "Enter a 10-digit number.", triesLeft: n => ` (${n} tries left)`,
    netBlockedT: "Can't reach Julie's server.", netBlocked: "Your network (ISP) may be blocking *.workers.dev. Switch between mobile data and Wi-Fi, or turn on Private DNS (1.1.1.1 / dns.google).", offline: "You're offline. Check your connection and try again.", retry: "Try again",
    serverLimitT: "Julie's server limit is reached.", serverLimit: "Free server limit used up. Resets at 5:30 AM IST.", serverErrT: "Julie's server has a problem.", serverErr: "This is not your network — the server isn't answering. Wait a little and try again.", tokLoading: "Loading tokens…", tokUnavailable: "Tokens can't be shown right now — the server isn't answering.", tokUnavailableLimit: "Server limit reached — tokens will show again after 5:30 AM IST.",
    account: "Account", phoneOk: n => `Phone: ${n} ✓ verified`, phoneNone: "No phone linked. Link one to log in by phone and reset your password.", phonePend: n => `Phone ${n}: not verified yet.`, sendCode: "Send code", phoneLinked: "Phone linked ✓", delAcct: "Delete account", delWarn: "This deletes your account, login and app chat history. Confirm with your password.", delConfirm: "Confirm delete", deleted: "Account deleted.", getCode: "Send code", verify: "Log in", codeHint: "No code? Send \"login\" to Julie on WhatsApp.", changeNum: "Change number", codeSentTo: n => `Code sent on WhatsApp to +${n}.`, waitCode: "Code already sent. Check WhatsApp.",
     sProfile: "Profile", tHome: "Home", tVoice: "Voice", tChat: "Chat", tSetup: "Setup", tPlan: "Plan", tabsLabel: "Main tabs", openProfile: "Open profile",
    editsLeftT: "Tokens", notVerified: "not verified", quotaSub: (left, l) => `Token balance — a video costs ~100,000 tokens · resets Monday`, unlimited: "Unlimited", unlimitedSub: "Owner/friend — no limit",
        tooBig: "This file is over 24 MB. Attach a video under 24 MB.", attachVideoMsg: "Edit this video in chat", attachChatNote: "Will edit in chat",
    editsLine: (left, l) => "With tokens you can make any number of videos — a video costs ~100,000 tokens",
    jobQueued: "Edit is queued", jobRunSub2: "This takes a few minutes. The download appears here when it's ready.", jobDoneSub2: "Download it (kept for 3 days).", jobFailSub2: "This one didn't count toward your free edits. Check the link/file and try again.",
    email: "Email", phone: "Phone", planL: "Plan", planFree: "Free", planPrem: "Premium (owner/friend)", waLogin: "WhatsApp login", f0: "5 lakh free tokens a week",
    openMenu: "Open menu", closeMenu: "Close menu", menu: "Main menu", heyDivya: "Hey Julie — talk", quickActions: "Shortcuts",
    sHome: "Home", sChat: "Chat", sVoice: "Voice assistant", sConnect: "Connect accounts", sSetup: "Server & API setup", sPlan: "Subscription", sAdmin: "Admin", sDownload: "Download app", sMemory: "Memory", sSettings: "Settings", logout: "Log out",
    gChat: "Chat", gVoice: "Voice", gConnect: "Connect", gSetup: "Server setup", gPlan: "Plan", gDownload: "Download", gSettings: "Settings",
    screen: n => `${n} screen`,
    heySub: "Tap and speak: call, WhatsApp, open, songs, reminders",
    noJob: "No edit yet", noJobSub: "Tell me a topic in chat — Julie creates the video.",
    online: "Online", thinking: "Typing…", listening: "Listening…", releaseToSend: "Release to send", typeMsg: "Message…", bubblePh: "Chat with Julie…", holdMic: "Press and hold the mic, speak, then let go.", holdToTalk: "Press and hold to talk, or send message", attachImage: "Send image or video",
    emptyTitle: "Julie", emptySub: "Chat, talk, or give me a task.", s1: "Open YouTube", s2: "What time is it?", s3: "What can you do?",
    length: "Length",
    jobRun: "Editing your video", jobRunSub: "This takes a few minutes. I'll send it here when ready.", jobDone: "Edit ready ✓", jobDoneSub: "Watch it in chat.", jobFail: "Edit failed", jobFailSub: "Try again.", started: "Video started! I'll send it right here when ready.", jobReadyAgo: a => `ready ${a} ago`, jobStartedAgo: a => `started ${a} ago`, jobFailedAgo: a => `failed ${a} ago`,
    tapToTalk: "Tap to talk", vIdle: "Tap to talk", vWake: "Listening for \"Hey Julie\"…", vListen: "Listening… go ahead", vThink: "Thinking…", vSpeak: "Speaking…", vNoSR: "Always-listening isn't supported in this browser. Press and hold the orb to talk.",
    wakeSub: "Listens only while the app is open on screen", freeTitle: "Free:", freeList: "5 lakh free tokens a week, calls, WhatsApp messages, open apps/sites, songs, reminders, time, weather, short questions.", proTitle: "Pro:", proList: "unlimited shorts, multi-step agent tasks, long research, account automation.",
    voiceHonest: "Julie listens only while the app is open on screen (a web app can't listen in the background). It can't call or send WhatsApp silently: it opens the dialer or WhatsApp with everything filled in, and you tap Call or Send. Speech recognition runs through the browser's service (Google in Chrome).",
    callBtn: n => `Call ${n}`, waBtn: "Open WhatsApp", openBtn: n => `Open ${n}`, playBtn: "Listen on YouTube", openedTab: n => `Opened ${n} in a new tab`, openedApp: n => `Opened ${n}`, openYTApp: "Opened the YouTube app ✓", ytNoApp: "YouTube app isn't on this phone — opened in the browser instead.", ytOpening: "Opening the YouTube app…", waApp: "Opened the WhatsApp app ✓", waNoApp: "WhatsApp app isn't on this phone — opened in the browser instead.", waOpening: "Opening the WhatsApp app…", updBanner: v => `New version ${v} is out — refresh to get it.`, updRefresh: "Refresh", updCheck: "Check for app updates", updLatest: "App is on the latest version ✓", bubbleT: "Chat bubble (over other apps)", bubbleSub: "Julie's bubble stays visible over other apps", bubbleNeedApp: "The bubble needs the Julie Android app (APK) — it can't work in a browser", bubbleNeedPerm: "Allow 'Display over other apps' in Settings", bubbleOn: "Bubble is on ✓", bubbleOff: "Bubble turned off", phoneT: "Phone control", phoneSub: "Control your phone's apps by chat", phoneNeedApp: "Phone control needs the Julie Android app (APK)", phoneNeedAccess: "Turn Julie on in Settings → Accessibility, then ask again", phoneDone: "Done on your phone ✓", phoneFail: "Couldn't do it on the phone — it wasn't visible on screen", phoneSetBtn: "Open Accessibility settings", phoneOn: "Phone control ready ✓", openBlocked: "Browser blocked it — tap the link below", openOff: "Auto-open is off — tap the link below", calBtn: "Add to Google Calendar", subBtn: "See plans", pickContact: "Pick from contacts", typeNumber: "Type number",
    noNumber: n => `I don't have ${n}'s number. Say "save ${n} 98xxxxxxxx", or pick from contacts.`, askNumber: n => `${n}'s phone number?`, saved: (n, x) => `Saved ${n} (+${x}). It stays on this phone only.`,
    remFire: t => `Reminder: ${t}`, notifTitle: "Julie reminder",
    connectNote: "Sign-in opens in your browser. Come back here when done.", connect: "Connect", connectedP: "Connected", soon: "Soon", ytNoChannel: "Connected, but no YouTube channel found on this account", connNoAccount: "Connected, but no account found", ytNoChannelShort: "No channel found", connNoAccountShort: "No account found", acctTitle: "Google accounts", acctAdd: "＋ Add account", addAcc: "+ Add acc", acctDefault: "Default", acctMakeDefault: "Make default", acctRemove: "Remove", acctRemoveQ: "Remove this account?", acctCap: "10 accounts connected — remove one first to add another.", acctYtNone: "No YouTube channel", acctExpired: "Reconnect needed", ytWallShort: "Channel not verified", ytWall: "Connected, but the channel could not be verified (YouTube API wall) — this does not mean the account has no channel; check again later", acctYtWall: "Channel not verified", passTitle: "Secure password card", passSub: "Save your provider-account password here — it stays sealed, is never shown, and must never be sent in chat. When a sign-in needs it, Julie uses it automatically and never asks again.", passProvL: "Provider", passEmailL: "Email (the account email, if any)", passL: "Password", passPh: "Type the password here", passSave: "Save sealed", passSaved: "Saved ✓ — sealed", passNone: "No password saved yet.", passChain: "For new accounts Julie creates", passDel: "Remove saved password", passMsgOk: "Saved ✓ — sealed, never shown to anyone.",
    setupIntro: "Just two ways: (1) Automate with Julie — Julie sets up everything itself, with your one-time permission. (2) Manual — already have a model key? Add it below. That's all.",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "Already have an AI model key? Give it here — Julie tests it, saves it, and uses it as your chat brain. Never send a key in chat — enter it only in this secure card.", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "e.g. gpt-5 — or just a provider: cerebras, groq", modelKeyPh: "Paste the API key", modelOwn: "Your key stays sealed on your own server — that's why it can't be misused or seen by anyone.", kaggleTitle: "Kaggle GPU — fast voice", kaggleSub: "A free GPU so voice finishes fast. Julie can create your Kaggle account for you from Automate (she'll only ask you for OTP/captcha steps) — or create it yourself at kaggle.com, verify your phone, then paste the username + key from Settings → API → Create New Token (kaggle.json) here.", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "Paste the key from kaggle.json", kaggleNone: "Kaggle is not connected yet.", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "Your Kaggle account, your key — saved sealed, never shown to anyone. If Kaggle hits its limit, Julie switches to GitHub runners automatically.", modelNone: "No model of your own saved yet.", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `Your keys (${n})`, keysNone: "No keys added yet.", memSub: "Everything Julie remembers about you — edit anything that is wrong, forget anything you do not want kept.", memNotes: "Things you asked Julie to remember", memSummaries: "Summaries of earlier conversations", memEmpty: "Nothing remembered yet. Say 'remember…' in chat and it will appear here.", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Saved ✓", memForgot: "Forgotten ✓", memFacts: "Your details", keyWorking: "Working ✓", keyNotWorking: "Not working", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Testing…", tcTitle: "Take Control — sign-in screen", tcHint: "This screen is Julie's browser. Tap the screen and type in the box below to sign in — then tap 'I did it ✓' above.", tcTypeBtn: "Type", tcPh: "Type here…",
    googleRow: "Continue with Google", googleSub: "Uses your email for setup", continueGoogle: "Continue", orLoginPw: "or",
    consent: "I give Julie permission to save my keys encrypted and use them only for my requests.", guideBtn: "🔊 Manual setup by voice",
    needConsent: "Allow Julie to do this herself? She handles every step — you only ever type a code if one is asked.", allow: "Allow", cancel: "Cancel", save: "Save", next: "Next step", done: "Done", delData: "Delete my data", delDataConfirm: "Your account, chats and tokens will all be deleted. This can't be undone. Confirm?", delDataDone: "Your data has been deleted.", templateLabel: "Style template",
    stepNot: "Not set", stepOk: w => `Connected${w ? " · " + w : ""}`, stepFail: "Test failed", oneTap: "One-tap connect", openCreate: "Open & create key", pasteKey: "Paste key here", paste: "Paste", testSave: "Test & save", test: "Test", remove: "Remove", oauthSoon: "OAuth sign-in coming soon; paste a token for now.",
    foundKey: (n, l) => `Found a ${n} key (…${l}). Save it?`, keySaved: n => `${n} key saved and tested.`, keyBad: n => `That doesn't look like a ${n} key.`,
    guideStep: (n, d) => `${n} manual step. ${d} If you already have a key, paste it here — or use one-tap setup and Julie does everything.`, guideReturn: "Did you copy the key? Checking the clipboard.", guidePaste: "Paste the key in the box and tap Test and save.", guideDone: "All steps are done. Great!", guideNextQ: n => `Next: ${n}. Continue?`,
    serverTitle: "Your own server: ", serverText: "Julie sets up the Cloudflare server too — with your one-time permission. You don't have to do anything.", serverShifted: n => `Server 1 hit its limit — shifted to ${n}. Julie keeps working.`, serverBack: "Server 1 is back — returned to it.", serverLogin: "Log in on the backup server — your main session is safe.", serverPoolT: "Your servers (auto-shift)", serverSetupBtn: "Set up a backup server", serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?", serverSetupStart: "Backup server setup started — the sign-in step will show here when it comes.", serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.", serverActive: "active now", serverDown: "down",
    d_openrouter: "Brain with free AI models (backup).", d_groq: "Fast brain + speech-to-text.", d_gemini: "Reads images and screenshots.", d_cloudflare: "For your own server (Worker).", d_github: "For the video machine (Actions).", d_huggingface: "For AI models and voices.",
    planNow: (p, bal) => `Your plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} — a video costs ~100,000 tokens; with tokens you can make any number of videos.`,
    freePlan: "Free", f1: "Voice commands: call, WhatsApp, open apps, songs, reminders, time, weather", f2: "Chat & short questions", f3: "Voice-first mode for blind users", f4: "Use your own API keys",
    p1: "Unlimited video edits", p2: "Multi-step agent tasks, long research", p3: "Account automation (post/upload — with your OK)", priceSoon: "Price: soon", comingSoon: "Coming soon", noPayNote: "No payments yet. We'll tell you when Pro is ready.", payMethodT: "Payment method", payNone: "No payment method added yet", payNoneShort: "None", payNotConnected: "Provider not connected", payAdd: "Add payment method", paySetupNote: "Card details are never collected in Julie. A card is entered only on the provider's hosted secure page.", payNotReady: "No payment provider is connected yet — after the owner sets up the provider account/KYC, the hosted secure page will open here. Do not enter card details here.", payFeeNote: "Razorpay fee is low (2% + GST). Direct UPI is 0% but needs manual verification — a later option.", payProcessing: "Payment processing…", payDone: "Tokens are added permanently once payment succeeds.", paySuccess: "Payment successful — tokens added.", payFailed: "Payment failed. No tokens were deducted.", payCancelled: "Payment cancelled. No tokens were deducted.", payReady: "Razorpay connected", needField: "Enter the details first.", payPhoneNeeded: "This payment needs a linked phone number — verify your phone in Profile, then try again.", payKeysT: "Payment keys (secure card)", payKeysSub: "Enter Razorpay / Cashfree keys here. Keys are saved sealed and never shown. Never send keys in chat.", payKeysIdL: "Key ID", payKeysSecL: "Secret key", payKeysWhL: "Webhook secret (optional)", payKeysSave: "Save keys", payKeysSaved: "Keys saved ✓ — sealed.", payKeysBad: "Enter both Key ID and Secret key.", payKeysIncomplete: "The Secret key is incomplete — copy the full Secret from the Razorpay dialog and save again.", currentPlan: "Current plan", payPickPack: "Tap a pack above — the Razorpay secure page will open.", payKeysAdminOnly: "Log in with the admin account to save keys.", payKeysNet: "Couldn't reach the server. Try again.", planAdminKeys: "Add payment keys (Admin)", adminLockedT: "Admin access", adminChecking: "Checking admin access…", adminLockedMsg: a => `This account does not have admin access${a ? " (" + a + ")" : ""}. Log in with the admin account.`, adminCheckFail: "Admin access could not be checked. Check your connection and try again.", adminRecheck: "Check again",
    installNow: "Install app", installed: "Julie is already installed as an app on this device ✓", canInstall: "One-tap install is available in this browser.", cantPrompt: "This browser doesn't show an install prompt — follow the steps below.", notApk: "This installs from your browser as an app (PWA). It's not a Play Store APK.",
    and1: "Open this page in Chrome.", and2: "Tap \"Install app\" above, or menu (⋮) → \"Install app\" / \"Add to Home screen\".", and3: "The Julie icon appears on your home screen.",
    ios1: "Open this page in Safari.", ios2: "Tap Share (□↑) → \"Add to Home Screen\".", ios3: "Tap \"Add\", then open Julie from your home screen.",
    pc1: "In Chrome/Edge, click the install icon (⊕ / monitor) in the address bar.", pc2: "Or menu → \"Install Julie\" / \"Apps → Install this site as an app\".",
    language: "Language", voiceReplies: "Voice replies", voiceRepliesSub: "When you speak, Julie answers aloud", voiceFirst: "Voice-first mode", voiceFirstSub: "Speaks every result and keeps listening after each answer (for blind users)", blindMode: "Blind Mode", blindModeSub: "Everything by voice — big buttons, high contrast, captcha guide, voice signup", theme: "Theme", auto: "Auto", light: "Light", dark: "Dark", connected: "Connected accounts",
    inviteTitle: "Invite friends", inviteSub: "When a friend joins, both get 1,000,000 tokens (10 shorts or 1× 10-minute video). Pool tokens never expire.", copy: "Copy", redeem: "Redeem", inviteStatus: (i, e) => `${i} invites · ${e} tokens earned`, tokSub: (w, p, v, d) => `${fmtTok(w)} tokens left this week · permanent ${fmtTok(p)} · a video costs ~100,000 tokens · resets ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens never expire", voiceSignup: "Sign up by voice", voiceIncluded: "Voice assistant included in every plan", tokensL: "Tokens", quickActionsT: "Quick actions", tokTotalL: "Total tokens", setupHeroPaused: n => `Setup paused — one tap needed for ${n}`, setupHeroWaiting: "Setup — waiting for the verification mail; Julie will open it herself", setupProgress: (a, b) => `${a} of ${b} models ready`, inviterModelsNote: "Your own models aren't ready yet — I'm working with your inviter's models for now. Once your keys are set up, I'll switch to yours automatically.", capDone: "Captcha solved ✓", capNo: "OK, not solving.", capAskShot: "Send a screenshot of the captcha and I'll read the answer.", blindHello: "Blind Mode on. I'll say everything aloud.",
    netErr: "Network problem. Try again.", micDenied: "Allow microphone access in browser settings.", noRec: "Voice recording isn't supported in this browser.", loggedIn: n => `Logged in as ${n}`, orDone: "OpenRouter connected ✓", orFail: "OpenRouter didn't connect.",
    voicePick: "Voice (Julie's voice)", voiceLoading: "Loading voices… (first time ~90 MB download)", voiceMaking: "Making the voice…", lvMiniT: "Floating message box", lvMiniSub: "A small message box over the live view — talk to Julie without leaving the page", lvMiniPh: "Message Julie…", lvMiniSent: "Sent to Julie ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices failed to load — check your internet and try again. Using the phone voice for now.", voiceRetry: "Retry loading voices", voiceRetryNote: "Kokoro didn't load — only the phone's system voice can play right now, so every voice sounds the same.", voicePlayedSystem: l => `That was not Kokoro — it played with the phone's system voice (${l}). Once Kokoro loads, you'll hear the selected voice.`, voiceNoVoice: "Voice could not play — Kokoro did not load and the phone has no voice. Check your internet.", voiceSample: "I'll speak in this voice.", voiceHouseNote: "This is Julie's own voice — the sample is the approved recording, as-is.", voiceHouseDown: "Julie's voice is not reachable right now — I won't swap in a different voice without telling you.", vChild: "Child", vTeen: "Teenage", vAdult: "Age 30–60", vElder: "Aged 60+", vFemale: "Female", vMale: "Male", gsAsk: "Shall I set everything up? Julie does it all — accounts, API keys, server — you don't have to do anything.", gsDeclined: "OK, no setup. Chat still works — you can start setup anytime from the Setup screen.", gsStopped: "OK, stopping here. You can continue from the Setup screen.", gsVerifyAsk: "The verification mail is here — Julie opens the link herself and does the rest.", sPost: "Post to YouTube", postIntro: "Post your edited video to YouTube. Add a title, description and tags — you can also schedule it.", postVideo: "Video (job id or link)", postJobPh: "Job id or video link", postTitle: "Title", postDesc: "Description", postTags: "Tags (comma-separated)", postTagsPh: "julie, ai, video", postPrivacy: "Privacy", postSchedule: "Schedule (optional)", postThumb: "Thumbnail (optional)", postBtn: "Post to YouTube", postDone: "Posted ✓", postViews: "Views", postLikes: "Likes", postComments: "Comments", postNeedVideo: "Give a video job id or link.", sHistory: "My activity", gHistory: "My activity", histIntro: "Your videos and lecture rooms, all in one place. Download any video; lecture rooms download as a video with captions.", histEmpty: "Nothing here yet. Attach a video in chat or ask for a lecture.", histWatch: "Watch / Download", histUpload: "Upload", histDone: "Ready", histFail: "Failed", histEditing: "Editing", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Open lecture", lecDownload: "Download video with captions", lecMaking: "Making lecture video…", lecFail: "Lecture video failed — try again", lecSteps: n => `${n} steps`,
    setupOneTap: "Start one-tap setup (one-time permission)", setupConsent: "With your one-time permission, Julie does everything — creating accounts, getting API keys, solving captchas, setting up the server. You don't have to do anything.", setupHowT: "How does setup work?", setupHowDivyaT: "Julie does: ", setupHowDivya: "creating accounts, getting API keys, solving captchas, and setting up the Cloudflare server — all by Julie, with your one-time permission.", setupHowYouT: "Only once, from you: ", setupHowAfterT: "After that: ", setupHowAfter: "once setup is done, Julie tells you in chat — from then on Julie works with your accounts.", setupHowNote: "Julie does everything — with your permission. Apart from an SMS code, you don't have to do anything — Julie opens the email verification link herself.", setupStepNote: "Each step below shows its state: Connected = key saved ✓ · Waiting on you = an SMS code, or the email link (Julie opens it) · Not set = not done yet · Test failed = the key didn't work, try again.", stepWaiting: "Waiting — SMS code, or the email link (Julie opens it)", stepYouDo: "Julie is doing this step — you don't have to do anything.", setupNeedEmail: "An email is needed for the new accounts — set it in Profile.", setupOpen: "Open in browser", liveBtn: "Open browser", liveTitle: "Julie's browser — live", liveWaiting: "Waiting for the browser frame…", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "Setup done ✓", setupRunning: "Setup running…", setupPaused: "Paused — waiting for your one tap.", setupFailed: "Setup failed.", setupStalled: "Setup stalled", setupStalledSub: "No progress for over 30 minutes — the setup machine seems to have stopped. Retry to start it again.", setupStepStalled: "Stalled — no progress", setupRetry: "Run setup again", setupAsk: "Shall I set everything up? Julie does it all — accounts, API keys, server — you don't have to do anything.", setupAllow: "Set it up", setupDoneMsg: "Setup is done ✓ — chat is ready now", setupFeedLine: "Full setup status lives on the Setup screen — chat gets one line only.", setupStepDone: "Done ✓", setupStepRunning: "Running…", setupStepPaused: "Paused for your one tap", setupStepFailed: "Failed — continuing with the other steps", setupPauseEmail: "The verification link was sent to your email — don't tap it. Julie will open it and sign in herself.", gmailConsentT: "Gmail permission needed", gmailConsentLine: "Julie needs permission to read your Gmail once — allow it, and Julie will read the verification mail itself and continue the setup.", gmailAllowBtn: "Allow Gmail access", gmailWaitMail: "Waiting for the verification mail — Julie will open the link itself when it arrives.", lvMailNoToken: "Julie doesn't have your Gmail permission yet — so she can't fetch the verification link herself. Tap 'Allow Gmail access' once on the Setup screen — after that, Julie opens links herself. (The runner is waiting.)", gmailReadErr: "Couldn't read Gmail — retrying.", setupPauseSms: "Enter the SMS code sent to your phone — Julie does the rest.", setupDidIt: "I did it ✓", setupPauseSignin: "A sign-in is needed — tap 'Take control', sign in inside Julie's browser, then tap 'I did it ✓'.", setupPauseCaptcha: "An image challenge came up — use 'Take control' to do that one step, then continue.", autoLogT: "What Julie set up on its own — auto log", openYT: "Open YouTube", setupYouEmail: "The verification link was sent to your email — don't tap it. Julie will open it and sign in herself.", setupYouSms: "Enter the SMS code sent to your phone once — Julie does the rest.", capSolving: "A captcha appeared — Julie is solving it with your permission.", capNeedTap: "If it's an image challenge, one tap from you and I'll solve it.", browseT: "🌐 Browser task", browseRunningT: "🌐 Browsing…", browseDoneT: "🌐 Browse done ✓", browseFailT: "🌐 Browse didn't finish", browsePausedT: "🌐 Browse paused — your one step",
  },
  hi: {
    skip: "सामग्री पर जाएँ", numLabel: "WhatsApp नंबर", codeLabel: "6 अंकों का कोड", loginSub: "अपना WhatsApp नंबर डालें। कोड WhatsApp पर आएगा।", loginSub2: "आपकी निजी AI।", loginWays: "लॉग इन करने के तरीके", tabLogin: "लॉग इन", tabSignup: "साइन अप", tabWa: "WhatsApp कोड", idLabel: "ईमेल या फ़ोन नंबर", idPh: "ईमेल या फ़ोन नंबर", pwLabel: "पासवर्ड", newPwLabel: "पासवर्ड (कम से कम 8)", nameLabel: "आपका नाम", emailLabel: "ईमेल", phoneLabel: "फ़ोन (WhatsApp) — वैकल्पिक", showPw: "पासवर्ड दिखाएँ", logIn: "लॉग इन", forgot: "पासवर्ड भूल गए?", createAcct: "अकाउंट बनाएँ", suHint: "नए अकाउंट Free प्लान पर शुरू होते हैं।",
    forgotT: "पासवर्ड रीसेट", forgotSub: "अपना ईमेल या वेरीफ़ाई किया हुआ फ़ोन डालें। ईमेल पर email code, फ़ोन पर WhatsApp code आएगा।", fgWaBtn: "WhatsApp code भेजें", sendResetCode: "रीसेट कोड भेजें", backLogin: "लॉग इन पर वापस", setPw: "नया पासवर्ड सेट करें", rsSentTo: n => `${n} पर WhatsApp में कोड भेजा।`, rsSentEmail: n => `${n} पर email में कोड भेजा।`, fgNoChannel: "इस account का WhatsApp phone link नहीं है और email code अभी नहीं भेज सकते। Google से login करके Profile में password बदलें, या Julie owner से मदद मांगें।",
    verifyPhoneT: "फ़ोन वेरीफ़ाई करें", pvSentTo: n => `${n} पर WhatsApp में 6 अंकों का कोड भेजा।`, later: "बाद में", needId: "ईमेल या फ़ोन डालें।", needPw: "पासवर्ड डालें।", need10: "10 अंकों का नंबर डालें।", triesLeft: n => ` (${n} मौके बचे)`,
    netBlockedT: "Julie के सर्वर से कनेक्ट नहीं हो रहा।", netBlocked: "आपका नेटवर्क (ISP) *.workers.dev को ब्लॉक कर रहा हो सकता है। मोबाइल डेटा ↔ Wi-Fi बदलकर देखें, या Private DNS (1.1.1.1 / dns.google) चालू करें।", offline: "इंटरनेट नहीं है। कनेक्शन देखकर फिर कोशिश करें।", retry: "फिर कोशिश करें",
    serverLimitT: "Julie के सर्वर की limit खत्म हो गई।", serverLimit: "Free server की limit खत्म हो गई। सुबह 5:30 बजे reset होगी।", serverErrT: "Julie के सर्वर में समस्या है।", serverErr: "यह आपके नेटवर्क की समस्या नहीं है — server जवाब नहीं दे रहा। थोड़ी देर बाद फिर कोशिश करें।", tokLoading: "Tokens load हो रहे हैं…", tokUnavailable: "Tokens अभी नहीं दिखा सकते — server जवाब नहीं दे रहा।", tokUnavailableLimit: "Server limit खत्म — tokens सुबह 5:30 के बाद फिर दिखेंगे।",
    account: "अकाउंट", phoneOk: n => `फ़ोन: ${n} ✓ वेरीफ़ाई हो गया`, phoneNone: "कोई फ़ोन लिंक नहीं है। लिंक करने पर फ़ोन से लॉग इन + पासवर्ड रीसेट मिलेगा।", phonePend: n => `फ़ोन ${n}: अभी वेरीफ़ाई नहीं हुआ।`, sendCode: "कोड भेजें", phoneLinked: "फ़ोन लिंक हो गया ✓", delAcct: "अकाउंट डिलीट करें", delWarn: "इससे आपका अकाउंट, लॉग इन, ऐप चैट हिस्ट्री डिलीट हो जाएगी। पासवर्ड से कन्फ़र्म करें।", delConfirm: "डिलीट कन्फ़र्म करें", deleted: "अकाउंट डिलीट हो गया।", getCode: "कोड भेजें", verify: "लॉग इन", codeHint: "कोड नहीं आया? WhatsApp पर Julie को \"login\" भेजें।", changeNum: "नंबर बदलें", codeSentTo: n => `+${n} पर WhatsApp में कोड भेजा।`, waitCode: "कोड पहले ही भेजा गया है। WhatsApp देखें।",
     sProfile: "प्रोफ़ाइल", tHome: "होम", tVoice: "वॉइस", tChat: "चैट", tSetup: "सेटअप", tPlan: "प्लान", tabsLabel: "मुख्य टैब", openProfile: "प्रोफ़ाइल खोलें",
    editsLeftT: "टोकन", notVerified: "वेरीफ़ाई नहीं हुआ", quotaSub: (left, l) => `टोकन बैलेंस — एक वीडियो ~1,00,000 टोकन · सोमवार को रीसेट`, unlimited: "अनलिमिटेड", unlimitedSub: "ओनर/दोस्त — कोई लिमिट नहीं",
                    tooBig: "यह फ़ाइल 24 MB से बड़ी है। 24 MB से छोटी वीडियो अटैच करें।", attachVideoMsg: "Is video ko chat mein edit karo", attachChatNote: "Chat mein edit hoga",
    editsLine: (left, l) => "टोकन हों तो कितनी भी वीडियो बना सकते हैं — एक वीडियो ~1,00,000 टोकन",
    jobQueued: "एडिट कतार में है", jobRunSub2: "थोड़ा समय लगेगा। तैयार होने पर डाउनलोड यहीं मिलेगा।", jobDoneSub2: "डाउनलोड करें (3 दिन तक रहेगा)।", jobFailSub2: "यह एडिट आपके फ्री काउंट में नहीं गिना गया। लिंक/फ़ाइल देखकर फिर कोशिश करें।",
    email: "ईमेल", phone: "फ़ोन", planL: "प्लान", planFree: "फ्री", planPrem: "प्रीमियम (ओनर/दोस्त)", waLogin: "WhatsApp लॉग इन", f0: "हफ़्ते में 5 लाख टोकन (फ्री)",
    openMenu: "मेनू खोलें", closeMenu: "मेनू बंद करें", menu: "मुख्य मेनू", heyDivya: "हे Julie — बोलिए", quickActions: "शॉर्टकट", sHome: "होम", sChat: "चैट", sVoice: "वॉइस असिस्टेंट", sConnect: "अकाउंट कनेक्ट", sSetup: "सर्वर और API सेटअप", sPlan: "सब्सक्रिप्शन", sAdmin: "Admin", planAdminKeys: "Payment keys जोड़ें (Admin)", adminLockedT: "Admin access", adminChecking: "Admin access check हो रहा है…", adminLockedMsg: a => `इस account को admin access नहीं है${a ? " (" + a + ")" : ""}. Admin account से login करें.`, adminCheckFail: "Admin access check नहीं हुआ. Connection देखकर फिर try करें.", adminRecheck: "फिर check करें", sDownload: "ऐप डाउनलोड", sMemory: "मेमोरी", sSettings: "सेटिंग्स", logout: "लॉग आउट", gChat: "चैट", gVoice: "वॉइस", gConnect: "कनेक्ट", gSetup: "सर्वर सेटअप", gPlan: "प्लान", gDownload: "डाउनलोड", gSettings: "सेटिंग्स",
    screen: n => `${n} स्क्रीन`,
    heySub: "टैप करके बोलें: कॉल, WhatsApp, खोलें, गाने, रिमाइंडर",
    noJob: "कोई एडिट नहीं है", noJobSub: "चैट में टॉपिक बताओ — Julie वीडियो बना देगी।", online: "ऑनलाइन", thinking: "टाइप कर रही है…", listening: "सुन रही हूँ…", releaseToSend: "छोड़ने पर भेजा जाएगा", typeMsg: "मैसेज…", bubblePh: "Julie se baat karo…", holdMic: "माइक दबाकर रखें, बोलें, फिर छोड़ें।", holdToTalk: "दबाकर रखें और बोलें, या मैसेज भेजें", attachImage: "इमेज / वीडियो भेजें", emptyTitle: "Julie", emptySub: "चैट करें, बोलें, या काम बताएँ।", s1: "YouTube खोलें", s2: "अभी समय क्या है?", s3: "तुम क्या-क्या कर सकती हो?",
    length: "लंबाई", jobRun: "एडिट हो रहा है", jobRunSub: "थोड़ा समय लगेगा। तैयार होने पर यहीं भेजूँगी।", jobDone: "एडिट तैयार ✓", jobDoneSub: "Chat में देखें।", jobFail: "एडिट फ़ेल हो गया", jobFailSub: "फिर कोशिश करें।", started: "वीडियो शुरू कर दिया! तैयार होने पर यहीं भेजूँगी।", jobReadyAgo: a => `${a} pehle ready hua`, jobStartedAgo: a => `${a} pehle shuru hua`, jobFailedAgo: a => `${a} pehle fail hua`, tapToTalk: "टैप करके बोलें", vIdle: "टैप करके बोलें", vWake: "\"Hey Julie\" के लिए सुन रही हूँ…", vListen: "सुन रही हूँ… बोलिए", vThink: "सोच रही हूँ…", vSpeak: "बोल रही हूँ…", vNoSR: "इस ब्राउज़र में हमेशा-सुनना नहीं है। बोलने के लिए ऑर्ब को दबाकर रखें।", wakeSub: "सिर्फ़ जब ऐप स्क्रीन पर खुला हो, तब सुनती है",
    freeTitle: "फ्री:", freeList: "हफ़्ते में 5 शॉर्ट्स (फ्री), कॉल, WhatsApp मैसेज, ऐप्स/साइट खोलना, गाने, रिमाइंडर, समय, मौसम, छोटे सवाल।", proTitle: "प्रो:", proList: "अनलिमिटेड शॉर्ट्स, मल्टी-स्टेप एजेंट काम, लंबी रिसर्च, अकाउंट ऑटोमेशन।",
    voiceHonest: "Julie सिर्फ़ जब ऐप खुला हो और स्क्रीन पर हो, तब सुनती है (वेब ऐप बैकग्राउंड में नहीं सुनता)। कॉल/WhatsApp चुपचाप नहीं भेज सकती: डायलर या WhatsApp सब कुछ भरकर खोलती है, आप Call/Send दबाते हैं। वॉइस पहचान ब्राउज़र की सर्विस (Chrome में Google) से होती है।",
    callBtn: n => `कॉल करें ${n}`, waBtn: "WhatsApp खोलें", openBtn: n => `${n} खोलें`, playBtn: "YouTube पर सुनें", openedTab: n => `${n} naye tab mein khola`, openedApp: n => `${n} khola`, openYTApp: "YouTube ऐप खुल गया ✓", ytNoApp: "YouTube ऐप फ़ोन में नहीं है — ब्राउज़र में खोला।", ytOpening: "YouTube ऐप खोल रही हूँ…", waApp: "WhatsApp ऐप खुल गया ✓", waNoApp: "WhatsApp ऐप फ़ोन में नहीं है — ब्राउज़र में खोला।", waOpening: "WhatsApp ऐप खोल रही हूँ…", updBanner: v => `नया वर्शन ${v} आ गया — रिफ्रेश करें।`, updRefresh: "रिफ्रेश करें", updCheck: "ऐप अपडेट चेक करें", updLatest: "ऐप लेटेस्ट वर्शन पर है ✓", bubbleT: "Chat bubble (दूसरे apps के ऊपर)", bubbleSub: "Julie का bubble दूसरे apps के ऊपर भी दिखेगा", bubbleNeedApp: "Bubble के लिए Julie Android app (APK) चाहिए — browser में नहीं होगा", bubbleNeedPerm: "Settings में 'Display over other apps' allow करें", bubbleOn: "Bubble on हो गया ✓", bubbleOff: "Bubble off किया", phoneT: "Phone control", phoneSub: "Chat से phone apps control करें", phoneNeedApp: "Phone control के लिए Julie Android app (APK) चाहिए", phoneNeedAccess: "Settings → Accessibility में Julie on करें, फिर पूछें", phoneDone: "Phone पर किया ✓", phoneFail: "Phone पर नहीं हुआ — screen पर नहीं दिखा", phoneSetBtn: "Accessibility settings खोलें", phoneOn: "Phone control ready ✓", openBlocked: "Browser ne roka — neeche link dabao", openOff: "Auto-open band hai — neeche link dabao", calBtn: "Google Calendar में जोड़ें", subBtn: "प्लान देखें", pickContact: "कॉन्टैक्ट से चुनें", typeNumber: "नंबर टाइप करें", noNumber: n => `${n} का नंबर मेरे पास नहीं है। "${n} सेव करें 98xxxxxxxx" कहें, या कॉन्टैक्ट से चुनें।`, askNumber: n => `${n} का फ़ोन नंबर?`, saved: (n, x) => `${n} का नंबर सेव कर लिया (+${x})। यह सिर्फ़ इसी फ़ोन में रहेगा।`, remFire: t => `रिमाइंडर: ${t}`, notifTitle: "Julie रिमाइंडर",
    connectNote: "लॉग इन पेज ब्राउज़र में खुलेगा। कनेक्ट होने के बाद यहाँ वापस आएँ।", connect: "कनेक्ट", connectedP: "कनेक्टेड", soon: "जल्द आ रहा है", ytNoChannel: "कनेक्टेड, लेकिन इस अकाउंट पर YouTube चैनल नहीं मिला", connNoAccount: "कनेक्टेड, लेकिन कोई अकाउंट नहीं मिला", ytNoChannelShort: "चैनल नहीं मिला", connNoAccountShort: "अकाउंट नहीं मिला", acctTitle: "Google खाते", acctAdd: "＋ खाता जोड़ें", addAcc: "+ Add acc", acctDefault: "डिफ़ॉल्ट", acctMakeDefault: "डिफ़ॉल्ट करें", acctRemove: "हटाएं", acctRemoveQ: "यह खाता हटाएं?", acctCap: "10 खाते हो गए — नया जोड़ने के लिए पहले एक हटाएं।", acctYtNone: "YouTube चैनल नहीं है", acctExpired: "फिर से कनेक्ट करें", ytWallShort: "चैनल verify नहीं हुआ", ytWall: "कनेक्टेड, लेकिन चैनल verify नहीं हो पाया (YouTube API wall) — इसका मतलब यह नहीं कि अकाउंट पर चैनल नहीं है; बाद में फिर देखें", acctYtWall: "चैनल verify नहीं हुआ", passTitle: "Secure password card", passSub: "अपना provider-account password यहाँ save करें — यह sealed रहता है, कभी दिखता नहीं, और chat में कभी न भेजें। Sign-in के समय Julie इसे अपने आप इस्तेमाल करेगी और फिर नहीं पूछेगी।", passProvL: "Provider", passEmailL: "Email (account email, अगर हो)", passL: "Password", passPh: "Password यहाँ लिखें", passSave: "Sealed save करें", passSaved: "Saved ✓ — sealed", passNone: "अभी कोई password save नहीं है।", passChain: "Julie द्वारा बनाए जाने वाले नए accounts के लिए", passDel: "Saved password हटाएं", passMsgOk: "Saved ✓ — sealed, किसी को नहीं दिखेगा।",
    setupIntro: "सिर्फ़ दो तरीके: (1) Automate with Julie — Julie खुद सब setup करती है, आपकी एक बार की परमिशन से। (2) Manual — पहले से model key है तो नीचे Add Model में दें। बस इतना ही।",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "पहले से कोई AI model key है? यहाँ दें — Julie test करके save करेगी और उसे ही आपकी chat brain बनाएगी। Key chat में न भेजें — सिर्फ़ इस secure card में डालें।", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "जैसे: gpt-5 — या सिर्फ़ provider: cerebras, groq", modelKeyPh: "API key paste करें", modelOwn: "आपकी key आपके अपने server पर ही sealed रहती है — इसलिए उसका misuse नहीं हो सकता और वह किसी को दिखती नहीं।", kaggleTitle: "Kaggle GPU — तेज़ voice", kaggleSub: "Voice जल्दी तैयार होने के लिए free GPU. Julie Automate से आपका Kaggle account खुद बना सकती है (सिर्फ़ OTP/captcha steps आपसे पूछेगी) — या kaggle.com पर खुद account बनाकर phone verify करें, फिर Settings → API → Create New Token से kaggle.json का username + key यहाँ paste करें।", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "kaggle.json वाली key paste करें", kaggleNone: "Kaggle अभी connect नहीं हुआ।", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "आपका Kaggle account, आपकी key — sealed save होती है, किसी को दिखती नहीं। Kaggle की limit ख़त्म हो तो Julie अपने आप GitHub runners पर switch कर जाती है।", modelNone: "अभी आपकी अपनी कोई model save नहीं है।", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `आपकी keys (${n})`, keysNone: "अभी कोई key add नहीं हुई।", memSub: "Julie आपके बारे में जो याद रखती है वह यहाँ देखें — ग़लत हो तो edit करें, न चाहिए तो forget करें।", memNotes: "जो आपने याद रखने को कहा", memSummaries: "पिछली बातचीत के सारांश", memEmpty: "अभी कुछ याद नहीं है। Chat में 'remember…' कहें तो यहाँ दिखेगा।", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Save हो गया ✓", memForgot: "भुला दिया ✓", memFacts: "आपकी जानकारी", keyWorking: "Working ✓", keyNotWorking: "काम नहीं कर रही", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Test हो रहा है…", tcTitle: "Take Control — sign-in screen", tcHint: "यह screen Julie के browser की है। Screen पर tap करके और नीचे box में type करके sign in करें — फिर ऊपर 'मैंने कर दिया ✓' दबाएँ।", tcTypeBtn: "Type करें", tcPh: "यहाँ type करें…",
    googleRow: "Continue with Google", googleSub: "आपका ईमेल सेटअप के लिए इस्तेमाल होगा", continueGoogle: "जारी रखें", orLoginPw: "या",
    consent: "मैं Julie को अपनी keys एन्क्रिप्ट करके सेव करने और सिर्फ़ मेरी रिक्वेस्ट के लिए इस्तेमाल करने की परमिशन देता/देती हूँ।",
    guideBtn: "🔊 वॉइस से मैनुअल सेटअप", needConsent: "Julie को ख़ुद करने दें? वह हर step ख़ुद करेगी — code पूछा जाए तभी आप type करेंगे।", allow: "अलाउ करें", cancel: "कैंसिल", save: "सेव करें", next: "अगला स्टेप", done: "हो गया", delData: "मेरा डेटा डिलीट करें", delDataConfirm: "आपका अकाउंट, चैट, टोकन — सब डिलीट हो जाएगा। यह वापस नहीं होगा। कन्फ़र्म करें?", delDataDone: "आपका डेटा डिलीट कर दिया गया।", templateLabel: "स्टाइल टेम्पलेट",
    stepNot: "अभी सेट नहीं है", stepOk: w => `कनेक्टेड${w ? " · " + w : ""}`, stepFail: "टेस्ट फ़ेल", oneTap: "वन-टैप कनेक्ट", openCreate: "खोलें और key बनाएँ", pasteKey: "Key यहाँ पेस्ट करें", paste: "पेस्ट करें", testSave: "टेस्ट और सेव करें", test: "टेस्ट", remove: "हटाएँ", oauthSoon: "OAuth लॉग इन जल्द आ रहा है; अभी टोकन पेस्ट करें।",
    foundKey: (n, l) => `${n} key मिली (…${l})। सेव करें?`, keySaved: n => `${n} key सेव हो गई, टेस्ट पास।`, keyBad: n => `यह ${n} key जैसी नहीं लगती।`,
    guideStep: (n, d) => `${n} मैनुअल step। ${d} अगर आपके पास key है तो यहाँ paste करें — या वन-टैप सेटअप से Julie सब कर देगी।`, guideReturn: "Key कॉपी कर ली? क्लिपबोर्ड देख रही हूँ।", guidePaste: "Key बॉक्स में पेस्ट करें और Test & save दबाएँ।", guideDone: "सारे स्टेप हो गए। बहुत बढ़िया!", guideNextQ: n => `अगला: ${n}। जारी रखूँ?`,
    serverTitle: "आपका अपना सर्वर: ", serverText: "Cloudflare server भी Julie ही setup करती है — आपकी एक बार की परमिशन से। आपको कुछ नहीं करना है।", serverShifted: n => `Server 1 hit its limit — shifted to ${n}. Julie keeps working.`, serverBack: "Server 1 is back — returned to it.", serverLogin: "Log in on the backup server — your main session is safe.", serverPoolT: "Your servers (auto-shift)", serverSetupBtn: "Set up a backup server", serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?", serverSetupStart: "Backup server setup started — the sign-in step will show here when it comes.", serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.", serverActive: "active now", serverDown: "down",
    d_openrouter: "फ्री AI मॉडल के साथ ब्रेन (बैकअप)।", d_groq: "फ़ास्ट ब्रेन + वॉइस-टू-टेक्स्ट।", d_gemini: "इमेज/स्क्रीनशॉट पढ़ने के लिए।", d_cloudflare: "आपके अपने सर्वर (Worker) के लिए।", d_github: "वीडियो मशीन (Actions) के लिए।", d_huggingface: "AI मॉडल/वॉइस के लिए।",
    planNow: (p, bal) => `आपका प्लान: ${p === "premium" ? "प्रीमियम (ओनर/दोस्त एक्सेस)" : "फ्री"}। टोकन: ${fmtTok(bal || 0)} — एक वीडियो ~1,00,000 टोकन; टोकन हों तो कितनी भी वीडियो बना सकते हैं।`,
    freePlan: "फ्री", f1: "वॉइस कमांड: कॉल, WhatsApp, ऐप खोलना, गाने, रिमाइंडर, समय, मौसम", f2: "चैट और छोटे सवाल", f3: "ब्लाइंड यूज़र्स के लिए वॉइस-फ़र्स्ट मोड", f4: "अपनी API keys इस्तेमाल कर सकते हैं", p1: "अनलिमिटेड वीडियो एडिट", p2: "मल्टी-स्टेप एजेंट काम, लंबी रिसर्च", p3: "अकाउंट ऑटोमेशन (पोस्ट/अपलोड — आपकी OK के साथ)", priceSoon: "कीमत: जल्द आ रही है", comingSoon: "जल्द आ रहा है", noPayNote: "अभी पेमेंट नहीं है। Pro तैयार होने पर बताएँगे।", payMethodT: "पेमेंट मेथड", payNone: "अभी कोई पेमेंट मेथड नहीं जोड़ा गया", payNoneShort: "नहीं है", payNotConnected: "Provider connected नहीं है", payAdd: "पेमेंट मेथड जोड़ें", paySetupNote: "Card details Julie में कभी collect नहीं होते। Card सिर्फ provider के hosted secure page पर डालना होगा।", payNotReady: "Payment provider अभी connected नहीं है — owner के provider account/KYC setup के बाद hosted secure page खुलेगा। Card details यहाँ न डालें।", payFeeNote: "Razorpay fee कम है (2% + GST)। Direct UPI 0% है पर manual verification चाहिए — बाद का option।", payProcessing: "Payment process हो रहा है…", payDone: "Payment सफल होने पर tokens permanently जुड़ जाते हैं।", paySuccess: "Payment सफल — tokens जुड़ गए।", payFailed: "Payment fail हुआ। Tokens नहीं कटे।", payCancelled: "Payment cancel हुआ। Tokens नहीं कटे।", payReady: "Razorpay connected है", needField: "पहले details डालें।",
    installNow: "ऐप इंस्टॉल करें", installed: "Julie इस डिवाइस में ऐप की तरह इंस्टॉल हो चुकी है ✓", canInstall: "इस ब्राउज़र में वन-टैप इंस्टॉल है।", cantPrompt: "यह ब्राउज़र ऑटो इंस्टॉल नहीं दिखाता — नीचे दिए स्टेप फॉलो करें।", notApk: "यह ब्राउज़र से ऐप की तरह इंस्टॉल होती है (PWA)। Play Store APK नहीं है।",
    and1: "Chrome में यह पेज खोलें।", and2: "ऊपर \"ऐप इंस्टॉल करें\" दबाएँ, या मेनू (⋮) → \"Install app\" / \"Add to Home screen\"।", and3: "होम स्क्रीन पर Julie आइकन आ जाएगा।",
    ios1: "Safari में यह पेज खोलें।", ios2: "Share (□↑) दबाएँ → \"Add to Home Screen\"।", ios3: "\"Add\" दबाएँ। होम स्क्रीन से खोलें।",
    pc1: "Chrome/Edge एड्रेस बार में इंस्टॉल आइकन (⊕ / मॉनिटर) दबाएँ।", pc2: "या मेनू → \"Install Julie\" / \"Apps → Install this site as an app\"।",
    language: "भाषा", voiceReplies: "वॉइस जवाब", voiceRepliesSub: "माइक में पूछने पर Julie ज़ोर से जवाब देती है", voiceFirst: "वॉइस-फ़र्स्ट मोड", voiceFirstSub: "हर रिज़ल्ट ज़ोर से बोलती है, जवाब के बाद फिर सुनती है (ब्लाइंड यूज़र्स के लिए)", blindMode: "ब्लाइंड मोड", blindModeSub: "सब कुछ वॉइस से — बड़े बटन, हाई कॉन्ट्रास्ट, कैप्चा गाइड, वॉइस साइनअप", theme: "थीम", auto: "ऑटो", light: "लाइट", dark: "डार्क", connected: "कनेक्टेड अकाउंट",
    inviteTitle: "दोस्तों को इन्वाइट करें", inviteSub: "एक दोस्त के जॉइन करने पर दोनों को 10 लाख टोकन मिलते हैं (10 शॉर्ट्स या 1× 10 मिनट का वीडियो)। पूल टोकन कभी एक्सपायर नहीं होते।", copy: "कॉपी करें", redeem: "रिडीम करें", inviteStatus: (i, e) => `${i} इन्वाइट · ${e} टोकन मिले`, tokSub: (w, p, v, d) => `इस हफ़्ते ${fmtTok(w)} टोकन बचे · permanent ${fmtTok(p)} · एक वीडियो ~1,00,000 टोकन · रीसेट ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens कभी expire नहीं होते", voiceSignup: "वॉइस से साइन अप करें", voiceIncluded: "वॉइस असिस्टेंट हर प्लान में शामिल है", tokensL: "टोकन", quickActionsT: "Quick actions", tokTotalL: "कुल टोकन", setupHeroPaused: n => `सेटअप रुका है — ${n} के लिए आपका एक टैप चाहिए`, setupHeroWaiting: "सेटअप — वेरिफ़िकेशन मेल का इंतज़ार है; Julie ख़ुद खोलेगी", setupProgress: (a, b) => `${b} में से ${a} मॉडल तैयार`, inviterModelsNote: "आपके अपने मॉडल अभी तैयार नहीं हैं — फ़िलहाल आपके inviter के मॉडल से काम चल रहा है। आपकी keys तैयार होते ही अपने मॉडल पर shift हो जाएगा।", capDone: "कैप्चा सॉल्व हो गया ✓", capNo: "ठीक है, सॉल्व नहीं किया।", capAskShot: "कैप्चा का स्क्रीनशॉट भेजें, मैं पढ़कर जवाब बताऊँगी।", blindHello: "ब्लाइंड मोड ऑन। सब कुछ वॉइस से बताऊँगी।",
    netErr: "नेटवर्क प्रॉब्लम। फिर कोशिश करें।", micDenied: "माइक परमिशन दें (ब्राउज़र सेटिंग्स में)।", noRec: "इस ब्राउज़र में वॉइस रिकॉर्ड नहीं होती।", loggedIn: n => `${n} से लॉग इन`, orDone: "OpenRouter कनेक्ट हो गया ✓", orFail: "OpenRouter कनेक्ट नहीं हुआ।",
    voicePick: "वॉइस (Julie की आवाज़)", voiceLoading: "Voices load ho rahi hain… (pehli baar ~90 MB download)", voiceMaking: "आवाज़ बन रही है…", lvMiniT: "Floating message box", lvMiniSub: "Live view पर छोटा message box — page छोड़े बिना Julie से बात करें", lvMiniPh: "Julie को message…", lvMiniSent: "Julie को भेजा ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices load nahi hui — internet check karke phir try karo. Abhi phone voice se bol rahi hoon.", voiceRetry: "आवाज़ें फिर से लोड करें", voiceRetryNote: "Kokoro लोड नहीं हुआ — अभी सिर्फ़ फ़ोन की सिस्टम वॉइस बजेगी, इसलिए सभी आवाज़ें एक जैसी सुनाई देती हैं।", voicePlayedSystem: l => `Ye Kokoro nahi tha — phone ki system voice (${l}) se baja. Kokoro load hone par selected voice sunai degi.`, voiceNoVoice: "Voice play nahi hui — Kokoro load nahi hua, phone me voice bhi nahi hai. Internet check karo.", voiceSample: "मैं इसी आवाज़ में बोलूँगी।", voiceHouseNote: "यह Julie की अपनी आवाज़ है — sample approved recording ही है, जैसी है वैसी।", voiceHouseDown: "Julie की आवाज़ अभी उपलब्ध नहीं है — बिना बताए दूसरी आवाज़ नहीं लगाऊँगी।", vChild: "बच्चे", vTeen: "टीनएज", vAdult: "30–60", vElder: "60+ बुज़ुर्ग", vFemale: "महिला", vMale: "पुरुष", gsAsk: "क्या मैं सब कुछ setup करूँ? Julie सब करती है — accounts, API keys, server — आपको कुछ नहीं करना है।", gsDeclined: "ठीक है, सेटअप नहीं किया। चैट चलती रहेगी — Setup स्क्रीन से कभी भी शुरू कर सकते हैं।", gsStopped: "ठीक है, यहीं रुक रही हूँ। Setup स्क्रीन से जारी रख सकते हैं।", gsVerifyAsk: "वेरिफ़िकेशन मेल आ गया है — link Julie खुद खोलेगी, बाकी सब Julie कर देगी।", sPost: "YouTube पोस्ट", postIntro: "एडिट किया वीडियो YouTube पर पोस्ट करें। टाइटल, डिस्क्रिप्शन और टैग दें — शेड्यूल भी कर सकते हैं।", postVideo: "वीडियो (job id या लिंक)", postJobPh: "Job id या वीडियो लिंक", postTitle: "टाइटल", postDesc: "डिस्क्रिप्शन", postTags: "टैग (कॉमा से अलग करें)", postTagsPh: "julie, ai, video", postPrivacy: "प्राइवेसी", postSchedule: "शेड्यूल (वैकल्पिक)", postThumb: "थंबनेल (वैकल्पिक)", postBtn: "YouTube पर पोस्ट करें", postDone: "पोस्ट हो गया ✓", postViews: "व्यूज़", postLikes: "लाइक्स", postComments: "कमेंट्स", postNeedVideo: "वीडियो job id या लिंक दें।", sHistory: "Meri activity", gHistory: "Meri activity", histIntro: "Aapke videos aur lecture rooms, sab ek jagah. Koi bhi video download karo; lecture room captions ke saath video ban kar download hoga.", histEmpty: "Abhi kuch nahi hai. Chat me video attach karo ya lecture maango.", histWatch: "Dekho / Download", histUpload: "Upload karo", histDone: "Ready", histFail: "Fail ho gaya", histEditing: "Edit ho raha hai", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Lecture kholo", lecDownload: "Captions ke saath video download", lecMaking: "Lecture video ban raha hai…", lecFail: "Lecture video fail ho gaya — phir try karo", lecSteps: n => `${n} steps`,
    setupOneTap: "वन-टैप सेटअप शुरू करें (एक बार की परमिशन)", setupConsent: "एक बार की परमिशन से Julie सब कुछ करती है — accounts बनाना, API keys लेना, captchas solve करना, server setup — सब Julie करती है। आपको कुछ नहीं करना है।", setupHowT: "सेटअप कैसे काम करता है?", setupHowDivyaT: "Julie करती है: ", setupHowDivya: "accounts बनाना, API keys लेना, captchas solve करना, और Cloudflare server setup करना — सब Julie करती है, आपकी एक बार की परमिशन से।", setupHowYouT: "आपसे सिर्फ़ एक बार: ", setupHowAfterT: "उसके बाद: ", setupHowAfter: "सेटअप होने पर Julie chat में बता देगी — उसके बाद Julie आपके accounts से काम करेगी।", setupHowNote: "Julie सब कुछ करती है — आपकी परमिशन से। SMS code के अलावा, आपको कुछ नहीं करना है — verification link Julie खुद खोलती है।", setupStepNote: "नीचे हर step की state दिखती है: Connected = key save हो गई ✓ · Waiting on you = सिर्फ़ SMS code, या email link (Julie खुद खोलेगी) चाहिए · Not set = अभी नहीं हुआ · Test failed = key काम नहीं कर रही, फिर कोशिश करें।", stepWaiting: "इंतज़ार है — SMS code, या email link (Julie खोलेगी)", stepYouDo: "यह step Julie कर रही है — आपको कुछ नहीं करना है।", setupNeedEmail: "नए अकाउंट के लिए ईमेल चाहिए — प्रोफ़ाइल में ईमेल सेट करो।", setupOpen: "ब्राउज़र में खोलो", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "सेटअप हो गया ✓", setupRunning: "सेटअप चल रहा है…", setupPaused: "रुका हुआ है — आपके एक tap का इंतज़ार है।", setupFailed: "सेटअप फ़ेल हो गया।", setupStalled: "सेटअप रुक गया है", setupStalledSub: "30 मिनट से कोई progress नहीं है — सेटअप मशीन रुक गई लगती है। Retry करके फिर शुरू करें।", setupStepStalled: "रुक गया है — कोई progress नहीं", setupRetry: "सेटअप फिर से चलाएँ", setupAsk: "क्या मैं सब कुछ setup करूँ? Julie सब करती है — accounts, API keys, server — आपको कुछ नहीं करना है।", setupAllow: "सेटअप करो", setupDoneMsg: "सेटअप हो गया ✓ — चैट अब तैयार है", setupFeedLine: "पूरा सेटअप स्टेटस Setup स्क्रीन पर है — चैट में सिर्फ़ एक लाइन।", setupStepDone: "हो गया ✓", setupStepRunning: "चल रहा है…", setupStepPaused: "आपके एक tap के लिए रुका है", setupStepFailed: "फ़ेल हो गया — बाकी steps से जारी है", setupPauseEmail: "Verification link आपके email पर भेजा गया है — उसे tap न करें। Julie खुद link खोलकर sign in करेगी।", gmailConsentT: "Gmail permission chahiye", gmailConsentLine: "Julie ko ek baar Gmail padhne ki permission chahiye — allow karein, Julie khud verification mail padhkar setup jaari rakhegi.", gmailAllowBtn: "Gmail access allow karo", gmailWaitMail: "Verification mail ka intezaar hai — mail aate hi Julie khud link kholegi.", lvMailNoToken: "Julie ke paas abhi aapki Gmail permission nahi hai — isliye woh verification link khud nahi le pa rahi hai. Setup screen par 'Gmail access allow karo' ek baar tap karein — uske baad Julie khud link kholegi. (Runner intezaar kar raha hai.)", gmailReadErr: "Gmail padh nahi paya — phir try kar raha hoon.", setupPauseSms: "फ़ोन पर आए SMS code को डालें — बाकी सब Julie कर देगी।", setupDidIt: "मैंने कर दिया ✓", setupPauseSignin: "साइन-इन चाहिए — 'Take control' से Julie के ब्राउज़र में साइन-इन करें, फिर 'मैंने कर दिया ✓' दबाएँ।", setupPauseCaptcha: "इमेज चैलेंज आया है — 'Take control' से वह एक स्टेप करें, फिर जारी रखें।", autoLogT: "Julie ने खुद क्या setup किया — auto log", openYT: "YouTube खोलें", setupYouEmail: "Verification link आपके email पर भेजा गया है — उसे tap न करें। Julie खुद link खोलकर sign in करेगी।", setupYouSms: "फ़ोन पर आए SMS code को एक बार डालें — बाकी सब Julie कर देगी।", capSolving: "Captcha आ गया है — Julie आपकी परमिशन से खुद solve कर रही है।", capNeedTap: "अगर image challenge है तो एक tap करें, मैं solve कर दूँगी।", browseT: "🌐 ब्राउज़र काम", browseRunningT: "🌐 ब्राउज़ चल रहा है…", browseDoneT: "🌐 ब्राउज़ हो गया ✓", browseFailT: "🌐 ब्राउज़ पूरा नहीं हुआ", browsePausedT: "🌐 ब्राउज़ रुका है — आपका एक step चाहिए",
  },
  "hi-Latn": {
    skip: "Content par jao", numLabel: "WhatsApp number", codeLabel: "6 digit ka code", loginSub: "Apna WhatsApp number dalo. Code WhatsApp par aayega.", loginSub2: "Aapki personal AI.", loginWays: "Log in karne ke tareeke", tabLogin: "Log in", tabSignup: "Sign up", tabWa: "WhatsApp", idLabel: "Email ya phone number", idPh: "Email ya phone number", pwLabel: "Password", newPwLabel: "Password (kam se kam 8)", nameLabel: "Aapka naam", emailLabel: "Email", phoneLabel: "Phone (WhatsApp) — optional", showPw: "Password dikhao", logIn: "Log in", forgot: "Password bhool gaye?", createAcct: "Account banao", suHint: "Naye accounts Free plan par shuru hote hain.",
    forgotT: "Password reset", forgotSub: "Apna email ya verified phone dalo. Email par email code, phone par WhatsApp code aayega.", fgWaBtn: "WhatsApp code bhejo", sendResetCode: "Reset code bhejo", backLogin: "Log in par wapas", setPw: "Naya password set karo", rsSentTo: n => `${n} par WhatsApp me code bheja.`, rsSentEmail: n => `${n} par email me code bheja.`, fgNoChannel: "Is account ka WhatsApp phone link nahi hai aur email code abhi nahi bhej sakte. Google se login karke Profile me password badlo, ya Julie owner se madad mango.",
    verifyPhoneT: "Phone verify karo", pvSentTo: n => `${n} par WhatsApp me 6 digit ka code bheja.`, later: "Baad me", needId: "Email ya phone dalo.", needPw: "Password dalo.", need10: "10 digit ka number dalo.", triesLeft: n => ` (${n} mauke bache)`,
    netBlockedT: "Julie ke server se connect nahi ho raha.", netBlocked: "Aapka network (ISP) *.workers.dev ko block kar raha ho sakta hai. Mobile data ↔ Wi-Fi badal kar dekho, ya Private DNS (1.1.1.1 / dns.google) on karo.", offline: "Internet nahi hai. Connection dekh kar phir try karo.", retry: "Phir try karo",
    serverLimitT: "Julie ke server ki limit khatm ho gayi.", serverLimit: "Free server ki limit khatm ho gayi. Subah 5:30 baje reset hogi.", serverErrT: "Julie ke server me problem hai.", serverErr: "Ye aapke network ki problem nahi hai — server jawab nahi de raha. Thodi der baad phir try karo.", tokLoading: "Tokens load ho rahe hain…", tokUnavailable: "Tokens abhi nahi dikha sakte — server jawab nahi de raha.", tokUnavailableLimit: "Server limit khatm — tokens subah 5:30 ke baad phir dikhenge.",
    account: "Account", phoneOk: n => `Phone: ${n} ✓ verify ho gaya`, phoneNone: "Koi phone link nahi hai. Link karne par phone se log in + password reset milega.", phonePend: n => `Phone ${n}: abhi verify nahi hua.`, sendCode: "Code bhejo", phoneLinked: "Phone link ho gaya ✓", delAcct: "Account delete karo", delWarn: "Isse aapka account, log in, app chat history delete ho jayegi. Password se confirm karo.", delConfirm: "Delete confirm karo", deleted: "Account delete ho gaya.", getCode: "Code bhejo", verify: "Log in", codeHint: "Code nahi aaya? WhatsApp par Julie ko \"login\" bhejo.", changeNum: "Number badlo", codeSentTo: n => `+${n} par WhatsApp me code bheja.`, waitCode: "Code pehle hi bheja gaya hai. WhatsApp dekho.",
     sProfile: "Profile", tHome: "Home", tVoice: "Voice", tChat: "Chat", tSetup: "Setup", tPlan: "Plan", tabsLabel: "Main tabs", openProfile: "Profile kholo",
    editsLeftT: "Tokens", notVerified: "verify nahi hua", quotaSub: (left, l) => `Token balance — ek video ~1,00,000 tokens · Monday ko reset`, unlimited: "Unlimited", unlimitedSub: "Owner/friend — koi limit nahi",
                    tooBig: "Ye file 24 MB se badi hai. 24 MB se chhoti video attach karo.", attachVideoMsg: "Is video ko chat me edit karo", attachChatNote: "Chat me edit hoga",
    editsLine: (left, l) => "Tokens hon to kitni bhi videos bana sakte hain — ek video ~1,00,000 tokens",
    jobQueued: "Edit queue me hai", jobRunSub2: "Thoda time lagega. Ready hone par download yahin milega.", jobDoneSub2: "Download karo (3 din tak rahega).", jobFailSub2: "Ye edit aapke free count me nahi gina gaya. Link/file dekh kar phir try karo.",
    email: "Email", phone: "Phone", planL: "Plan", planFree: "Free", planPrem: "Premium (owner/friend)", waLogin: "WhatsApp log in", f0: "Hafte me 5 lakh tokens (free)",
    openMenu: "Menu kholo", closeMenu: "Menu band karo", menu: "Main menu", heyDivya: "Hey Julie — bolo", quickActions: "Shortcuts", sHome: "Home", sChat: "Chat", sVoice: "Voice assistant", sConnect: "Accounts connect", sSetup: "Server & API setup", sPlan: "Subscription", sAdmin: "Admin", planAdminKeys: "Payment keys add karo (Admin)", adminLockedT: "Admin access", adminChecking: "Admin access check ho raha hai…", adminLockedMsg: a => `Is account ko admin access nahi hai${a ? " (" + a + ")" : ""}. Admin account se login karo.`, adminCheckFail: "Admin access check nahi hua. Connection dekhkar phir try karo.", adminRecheck: "Phir check karo", sDownload: "App download", sMemory: "Memory", sSettings: "Settings", logout: "Log out", gChat: "Chat", gVoice: "Voice", gConnect: "Connect", gSetup: "Server setup", gPlan: "Plan", gDownload: "Download", gSettings: "Settings",
    screen: n => `${n} screen`,
    heySub: "Tap karke bolo: call, WhatsApp, open, gaane, reminders",
    noJob: "Koi edit nahi hai", noJobSub: "Chat me topic batao — Julie video bana degi.", online: "Online", thinking: "Typing…", listening: "Sun rahi hoon…", releaseToSend: "Chhodne par bheja jayega", typeMsg: "Message…", bubblePh: "Julie se baat karo…", holdMic: "Mic dabakar rakho, bolo, phir chhodo.", holdToTalk: "Dabakar rakho aur bolo, ya message bhejo", attachImage: "Image / video bhejo", emptyTitle: "Julie", emptySub: "Chat karo, bolo, ya kaam batao.", s1: "YouTube kholo", s2: "Abhi time kya hai?", s3: "Tum kya-kya kar sakti ho?",
    length: "Length", jobRun: "Edit ho raha hai", jobRunSub: "Thoda time lagega. Ready hone par yahin bhejungi.", jobDone: "Edit ready ✓", jobDoneSub: "Chat me dekho.", jobFail: "Edit fail ho gaya", jobFailSub: "Phir try karo.", started: "Video shuru kar diya! Ready hone par yahin bhejungi.", jobReadyAgo: a => `${a} pehle ready hua`, jobStartedAgo: a => `${a} pehle shuru hua`, jobFailedAgo: a => `${a} pehle fail hua`, tapToTalk: "Tap karke bolo", vIdle: "Tap karke bolo", vWake: "\"Hey Julie\" ke liye sun rahi hoon…", vListen: "Sun rahi hoon… bolo", vThink: "Soch rahi hoon…", vSpeak: "Bol rahi hoon…", vNoSR: "Is browser me always-listening nahi hai. Bolne ke liye orb ko dabakar rakho.", wakeSub: "Sirf jab app screen par khula ho, tab sunti hai",
    freeTitle: "Free:", freeList: "Hafte me 5 lakh free tokens, calls, WhatsApp message, apps/sites open, gaane, reminders, time, weather, chhote sawaal.", proTitle: "Pro:", proList: "unlimited shorts, multi-step agent kaam, long research, account automation.",
    voiceHonest: "Julie sirf jab app khula ho aur screen par ho, tab sunti hai (web app background me nahi sunta). Call/WhatsApp chupchaap nahi bhej sakti: dialer ya WhatsApp sab kuch bharkar kholti hai, aap Call/Send dabate hain. Voice pehchan browser ki service (Chrome me Google) se hoti hai.",
    callBtn: n => `Call karo ${n}`, waBtn: "WhatsApp kholo", openBtn: n => `${n} kholo`, playBtn: "YouTube par suno", openedTab: n => `${n} naye tab mein khola`, openedApp: n => `${n} khola`, openYTApp: "YouTube app khul gaya ✓", ytNoApp: "YouTube app phone mein nahi hai — browser mein khola.", ytOpening: "YouTube app khol rahi hoon…", waApp: "WhatsApp app khul gaya ✓", waNoApp: "WhatsApp app phone mein nahi hai — browser mein khola.", waOpening: "WhatsApp app khol rahi hoon…", updBanner: v => `Naya version ${v} aa gaya — refresh karo.`, updRefresh: "Refresh karo", updCheck: "App update check karo", updLatest: "App latest version par hai ✓", bubbleT: "Chat bubble (dusre apps ke upar)", bubbleSub: "Julie ka bubble dusre apps ke upar bhi dikhega", bubbleNeedApp: "Bubble ke liye Julie Android app (APK) chahiye — browser me nahi hoga", bubbleNeedPerm: "Settings me 'Display over other apps' allow karo", bubbleOn: "Bubble on ho gaya ✓", bubbleOff: "Bubble off kiya", phoneT: "Phone control", phoneSub: "Chat se phone apps control karo", phoneNeedApp: "Phone control ke liye Julie Android app (APK) chahiye", phoneNeedAccess: "Settings → Accessibility me Julie on karo, phir poochho", phoneDone: "Phone par kiya ✓", phoneFail: "Phone par nahi hua — screen par nahi dikha", phoneSetBtn: "Accessibility settings kholo", phoneOn: "Phone control ready ✓", openBlocked: "Browser ne roka — neeche link dabao", openOff: "Auto-open band hai — neeche link dabao", calBtn: "Google Calendar me jodo", subBtn: "Plans dekho", pickContact: "Contacts se chuno", typeNumber: "Number type karo", noNumber: n => `${n} ka number mere paas nahi hai. "${n} save karo 98xxxxxxxx" kaho, ya contacts se chuno.`, askNumber: n => `${n} ka phone number?`, saved: (n, x) => `${n} ka number save kar liya (+${x}). Ye sirf isi phone me rahega.`, remFire: t => `Reminder: ${t}`, notifTitle: "Julie reminder",
    connectNote: "Log in page browser me khulega. Connect hone ke baad yahan wapas aao.", connect: "Connect", connectedP: "Connected", soon: "Jald aa raha hai", ytNoChannel: "Connected, lekin is account par YouTube channel nahi mila", connNoAccount: "Connected, lekin koi account nahi mila", ytNoChannelShort: "Channel nahi mila", connNoAccountShort: "Account nahi mila", acctTitle: "Google accounts", acctAdd: "＋ Account jodo", addAcc: "+ Add acc", acctDefault: "Default", acctMakeDefault: "Default karo", acctRemove: "Hatao", acctRemoveQ: "Ye account hataein?", acctCap: "10 accounts ho gaye — naya jodne ke liye pehle ek hatao.", acctYtNone: "YouTube channel nahi hai", acctExpired: "Phir se connect karo", ytWallShort: "Channel verify nahi hua", ytWall: "Connected, lekin channel verify nahi ho paya (YouTube API wall) — iska matlab ye nahi ki account par channel nahi hai; baad me phir dekho", acctYtWall: "Channel verify nahi hua", passTitle: "Secure password card", passSub: "Apna provider-account password yahan save karo — ye sealed rehta hai, kabhi dikhta nahi, aur chat me kabhi mat bhejo. Sign-in ke time Julie ise apne aap istemal karegi aur phir nahi puchegi.", passProvL: "Provider", passEmailL: "Email (account email, agar ho)", passL: "Password", passPh: "Password yahan likho", passSave: "Sealed save karo", passSaved: "Saved ✓ — sealed", passNone: "Abhi koi password save nahi hai.", passChain: "Julie ke banaye naye accounts ke liye", passDel: "Saved password hatao", passMsgOk: "Saved ✓ — sealed, kisi ko nahi dikhega.",
    setupIntro: "Sirf do tareeke: (1) Automate with Julie — Julie khud sab setup karti hai, aapki ek baar ki permission se. (2) Manual — pehle se model key hai to neeche Add Model me dein. Bas itna hi.",
    autoTitle: "Automate with Julie", modelTitle: "Manual — Add Model", modelSub: "Pehle se koi AI model key hai? Yahan dein — Julie test karke save karegi aur use hi aapki chat brain banayegi. Key chat me mat bhejo — sirf is secure card me dalo.", modelNameL: "Model name", modelKeyL: "API key", modelNamePh: "jaise: gpt-5 — ya sirf provider: cerebras, groq", modelKeyPh: "API key paste karo", modelOwn: "Aapki key aapke apne server par hi sealed rehti hai — isliye uska misuse nahi ho sakta aur woh kisi ko dikhti nahi.", kaggleTitle: "Kaggle GPU — fast voice", kaggleSub: "Voice fast ready hone ke liye free GPU. Julie Automate se aapka Kaggle account khud bana sakti hai (sirf OTP/captcha steps aapse puchegi) — ya kaggle.com par khud account bana kar phone verify karo, phir Settings → API → Create New Token se kaggle.json ka username + key yahan paste karo.", kaggleUserL: "Kaggle username", kaggleKeyL: "API key", kaggleUserPh: "Kaggle username", kaggleKeyPh: "kaggle.json wali key paste karo", kaggleNone: "Kaggle abhi connect nahi hua.", kaggleConnected: m => `Kaggle connected ✓ — ${m}`, kaggleOwn: "Aapka Kaggle account, aapki key — sealed save hoti hai, kisi ko dikhti nahi. Kaggle limit khatam ho to Julie apne aap GitHub runners par switch kar jaati hai.", modelNone: "Abhi aapki apni koi model save nahi hai.", modelConnected: m => `Connected ✓ — ${m}`, keysTitle: n => `Aapki keys (${n})`, keysNone: "Abhi koi key add nahi hui.", memSub: "Julie tumhare baare mein jo yaad rakhti hai yahan dekho — galat ho to edit karo, na chahiye to forget karo.", memNotes: "Jo tumne yaad rakhne ko kaha", memSummaries: "Purani conversations ke summaries", memEmpty: "Abhi kuch yaad nahi hai. Chat mein 'remember…' kaho to yahan dikhega.", memEdit: "Edit", memForget: "Forget", memSave: "Save", memCancel: "Cancel", memSaved: "Save ho gaya ✓", memForgot: "Bhula diya ✓", memFacts: "Tumhari details", keyWorking: "Working ✓", keyNotWorking: "Kaam nahi kar rahi", keySrcManual: "Manual", keySrcDivya: "Julie added", modelTesting: "Test ho raha hai…", tcTitle: "Take Control — sign-in screen", tcHint: "Ye screen Julie ke browser ki hai. Screen par tap karke aur neeche box me type karke sign in karo — phir upar 'Maine kar diya ✓' dabao.", tcTypeBtn: "Type karo", tcPh: "Yahan type karo…",
    googleRow: "Continue with Google", googleSub: "Aapka email setup ke liye use hoga", continueGoogle: "Continue", orLoginPw: "ya",
    consent: "Main Julie ko apni keys encrypt karke save karne aur sirf meri requests ke liye use karne ki permission deta/deti hoon.",
    guideBtn: "🔊 Voice se manual setup", needConsent: "Julie ko khud karne do? Woh har step khud karegi — code poochha jaye tabhi aap type karoge.", allow: "Allow", cancel: "Cancel", save: "Save", next: "Next step", done: "Ho gaya", delData: "Mera data delete karo", delDataConfirm: "Aapka account, chats, tokens — sab delete ho jayega. Ye wapas nahi hoga. Confirm karo?", delDataDone: "Aapka data delete kar diya gaya.", templateLabel: "Style template",
    stepNot: "Abhi set nahi hai", stepOk: w => `Connected${w ? " · " + w : ""}`, stepFail: "Test fail", oneTap: "One-tap connect", openCreate: "Kholo aur key banao", pasteKey: "Key yahan paste karo", paste: "Paste", testSave: "Test & save", test: "Test", remove: "Remove", oauthSoon: "OAuth log in jald aa raha hai; abhi token paste karo.",
    foundKey: (n, l) => `${n} key mili (…${l}). Save karein?`, keySaved: n => `${n} key save ho gayi, test pass.`, keyBad: n => `Ye ${n} key jaisi nahi lagti.`,
    guideStep: (n, d) => `${n} manual step. ${d} Agar aapke paas key hai to yahan paste karo — ya one-tap setup se Julie sab kar degi.`, guideReturn: "Key copy kar li? Clipboard dekh rahi hoon.", guidePaste: "Key box me paste karo aur Test & save dabao.", guideDone: "Saare steps ho gaye. Bahut badhiya!", guideNextQ: n => `Agla: ${n}. Jaari rakhoon?`,
    serverTitle: "Aapka apna server: ", serverText: "Cloudflare server bhi Julie hi setup karti hai — aapki ek baar ki permission se. Aapko kuch nahi karna hai.", serverShifted: n => `Server 1 hit its limit — shifted to ${n}. Julie keeps working.`, serverBack: "Server 1 is back — returned to it.", serverLogin: "Log in on the backup server — your main session is safe.", serverPoolT: "Your servers (auto-shift)", serverSetupBtn: "Set up a backup server", serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?", serverSetupStart: "Backup server setup started — the sign-in step will show here when it comes.", serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.", serverActive: "active now", serverDown: "down",
    d_openrouter: "Free AI models ke saath brain (backup).", d_groq: "Fast brain + voice-to-text.", d_gemini: "Images/screenshots padhne ke liye.", d_cloudflare: "Aapke apne server (Worker) ke liye.", d_github: "Video machine (Actions) ke liye.", d_huggingface: "AI models/voices ke liye.",
    planNow: (p, bal) => `Aapka plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} — ek video ~1,00,000 tokens; tokens hon to kitni bhi videos bana sakte hain.`,
    freePlan: "Free", f1: "Voice commands: call, WhatsApp, open apps, gaane, reminders, time, weather", f2: "Chat & chhote sawaal", f3: "Blind users ke liye voice-first mode", f4: "Apni API keys use kar sakte hain", p1: "Unlimited video edits", p2: "Multi-step agent kaam, long research", p3: "Account automation (post/upload — aapki OK ke saath)", priceSoon: "Price: jald aa raha hai", comingSoon: "Jald aa raha hai", noPayNote: "Abhi payments nahi hain. Pro ready hone par batayenge.", payMethodT: "Payment method", payNone: "Abhi koi payment method add nahi hua", payNoneShort: "Nahi hai", payNotConnected: "Provider connect nahi hai", payAdd: "Payment method add karo", paySetupNote: "Card details Julie me kabhi collect nahi hote. Card sirf provider ke hosted secure page par dalna hoga.", payNotReady: "Payment provider abhi connect nahi hai — owner ke provider account/KYC setup ke baad hosted secure page khulega. Card details yahan mat dalo.", payFeeNote: "Razorpay fee kam hai (2% + GST). Direct UPI 0% hai par manual verify chahiye — baad ka option.", payProcessing: "Payment process ho raha hai…", payDone: "Payment hone par tokens permanent add ho jate hain.", paySuccess: "Payment success — tokens add ho gaye.", payFailed: "Payment fail hua. Tokens nahi kate.", payCancelled: "Payment cancel hua. Tokens nahi kate.", payReady: "Razorpay connected hai", needField: "Pehle details dalo.",
    installNow: "App install karo", installed: "Julie is device me app ki tarah install ho chuki hai ✓", canInstall: "Is browser me one-tap install hai.", cantPrompt: "Ye browser auto install nahi dikhata — neeche diye steps follow karo.", notApk: "Ye browser se app ki tarah install hoti hai (PWA). Play Store APK nahi hai.",
    and1: "Chrome me ye page kholo.", and2: "Upar \"App install karo\" dabao, ya menu (⋮) → \"Install app\" / \"Add to Home screen\"।", and3: "Home screen par Julie icon aa jayega.",
    ios1: "Safari me ye page kholo.", ios2: "Share (□↑) dabao → \"Add to Home Screen\"।", ios3: "\"Add\" dabao. Home screen se kholo.",
    pc1: "Chrome/Edge address bar me install icon (⊕ / monitor) dabao.", pc2: "Ya menu → \"Install Julie\" / \"Apps → Install this site as an app\"।",
    language: "Language", voiceReplies: "Voice replies", voiceRepliesSub: "Mic me poochhne par Julie zor se jawab deti hai", voiceFirst: "Voice-first mode", voiceFirstSub: "Har result zor se bolti hai, jawab ke baad phir sunti hai (blind users ke liye)", blindMode: "Blind Mode", blindModeSub: "Sab kuch voice se — bade buttons, high contrast, captcha guide, voice signup", theme: "Theme", auto: "Auto", light: "Light", dark: "Dark", connected: "Connected accounts",
    inviteTitle: "Doston ko invite karo", inviteSub: "Ek dost ke join karne par dono ko 10 lakh tokens milte hain (10 shorts ya 1× 10 minute ka video). Pool tokens kabhi expire nahi hote.", copy: "Copy", redeem: "Redeem", inviteStatus: (i, e) => `${i} invites · ${e} tokens mile`, tokSub: (w, p, v, d) => `Is hafte ${fmtTok(w)} tokens bache · permanent ${fmtTok(p)} · ek video ~1,00,000 tokens · reset ${d}`, wkTokT: "Weekly tokens", permTokT: "Permanent tokens", permNever: "Permanent tokens kabhi expire nahi hote", voiceSignup: "Voice se sign up karo", voiceIncluded: "Voice assistant har plan me included hai", tokensL: "Tokens", quickActionsT: "Quick actions", tokTotalL: "Total tokens", setupHeroPaused: n => `Setup paused — ${n} ke liye aapka ek tap chahiye`, setupHeroWaiting: "Setup — verification mail ka wait hai; Julie khud kholegi", setupProgress: (a, b) => `${a}/${b} models ready hain`, inviterModelsNote: "Aapke own models abhi ready nahi hain — filhaal aapke inviter ke models se kaam chal raha hai. Aapki keys ready hote hi apne models par shift ho jayega.", capDone: "Captcha solve ho gaya ✓", capNo: "Theek hai, solve nahi kiya.", capAskShot: "Captcha ka screenshot bhejo, main padhkar jawab bataungi.", blindHello: "Blind Mode on. Sab kuch voice se bataungi.",
    netErr: "Network problem. Phir try karo.", micDenied: "Mic permission do (browser settings me).", noRec: "Is browser me voice record nahi hoti.", loggedIn: n => `${n} se log in`, orDone: "OpenRouter connect ho gaya ✓", orFail: "OpenRouter connect nahi hua.",
    voicePick: "Voice (Julie ki awaaz)", voiceLoading: "Voices load ho rahi hain… (pehli baar ~90 MB download)", voiceMaking: "आवाज़ बन रही है…", lvMiniT: "Floating message box", lvMiniSub: "Live view पर छोटा message box — page छोड़े बिना Julie से बात करें", lvMiniPh: "Julie को message…", lvMiniSent: "Julie को भेजा ✓", voiceReady: "Voices ready ✓ (Kokoro)", voiceLoadFail: "Voices load nahi hui — internet check karke phir try karo. Abhi phone voice se bol rahi hoon.", voiceRetry: "Voices phir se load karo", voiceRetryNote: "Kokoro load nahi hua — abhi sirf phone ki system voice bajegi, isliye saari voices ek jaisi sunai deti hain.", voicePlayedSystem: l => `Ye Kokoro nahi tha — phone ki system voice (${l}) se baja. Kokoro load hone par selected voice sunai degi.`, voiceNoVoice: "Voice play nahi hui — Kokoro load nahi hua, phone me voice bhi nahi hai. Internet check karo.", voiceSample: "Main isi awaaz me bolungi.", voiceHouseNote: "Ye Julie ki apni awaaz hai — sample approved recording hi hai, jaisi hai waisi.", voiceHouseDown: "Julie ki awaaz abhi available nahi hai — bina bataye dusri awaaz nahi lagaungi.", vChild: "Bachche", vTeen: "Teenage", vAdult: "30–60", vElder: "60+ buzurg", vFemale: "Mahila", vMale: "Purush", gsAsk: "Kya main sab kuch setup karoon? Julie sab karti hai — accounts, API keys, server — aapko kuch nahi karna hai.", gsDeclined: "Theek hai, setup nahi kiya. Chat chalti rahegi — Setup screen se kabhi bhi shuru kar sakte hain.", gsStopped: "Theek hai, yahin ruk rahi hoon. Setup screen se jaari rakh sakte hain.", gsVerifyAsk: "Verification mail aa gaya hai — link Julie khud kholegi, baaki sab Julie kar degi.", sPost: "YouTube post", postIntro: "Edit kiya video YouTube par post karo. Title, description aur tags do — schedule bhi kar sakte ho.", postVideo: "Video (job id ya link)", postJobPh: "Job id ya video link", postTitle: "Title", postDesc: "Description", postTags: "Tags (comma se alag karo)", postTagsPh: "julie, ai, video", postPrivacy: "Privacy", postSchedule: "Schedule (optional)", postThumb: "Thumbnail (optional)", postBtn: "YouTube par post karo", postDone: "Post ho gaya ✓", postViews: "Views", postLikes: "Likes", postComments: "Comments", postNeedVideo: "Video job id ya link do.", sHistory: "Meri activity", gHistory: "Meri activity", histIntro: "Aapke videos aur lecture rooms, sab ek jagah. Koi bhi video download karo; lecture room captions ke saath video ban kar download hoga.", histEmpty: "Abhi kuch nahi hai. Chat me video attach karo ya lecture maango.", histWatch: "Dekho / Download", histUpload: "Upload karo", histDone: "Ready", histFail: "Fail ho gaya", histEditing: "Edit ho raha hai", actSecVideos: "Videos", actSecLectures: "Lecture rooms", lecOpen: "Lecture kholo", lecDownload: "Captions ke saath video download", lecMaking: "Lecture video ban raha hai…", lecFail: "Lecture video fail ho gaya — phir try karo", lecSteps: n => `${n} steps`,
    setupOneTap: "One-tap setup shuru karo (ek baar ki permission)", setupConsent: "Ek baar ki permission se Julie sab kuch karti hai — accounts banana, API keys lena, captchas solve karna, server setup — sab Julie karti hai. Aapko kuch nahi karna hai.", setupHowT: "Setup kaise kaam karta hai?", setupHowDivyaT: "Julie karti hai: ", setupHowDivya: "accounts banana, API keys lena, captchas solve karna, aur Cloudflare server setup karna — sab Julie karti hai, aapki ek baar ki permission se.", setupHowYouT: "Aapse sirf ek baar: ", setupHowAfterT: "Uske baad: ", setupHowAfter: "Setup hone par Julie chat me bata degi — uske baad Julie aapke accounts se kaam karegi.", setupHowNote: "Julie sab kuch karti hai — aapki permission se. SMS code ke alawa, aapko kuch nahi karna hai — verification link Julie khud kholti hai.", setupStepNote: "Neeche har step ki state dikhti hai: Connected = key save ho gayi ✓ · Waiting on you = sirf SMS code, ya email link (Julie khud kholegi) chahiye · Not set = abhi nahi hua · Test failed = key kaam nahi kar rahi, phir try karo.", stepWaiting: "Intezaar hai — SMS code, ya email link (Julie kholegi)", stepYouDo: "Ye step Julie kar rahi hai — aapko kuch nahi karna hai.", setupNeedEmail: "Naye accounts ke liye email chahiye — Profile me email set karo.", setupOpen: "Browser me kholo", setupStop: "Stop task", setupTake: "Take control", handBack: "Hand back", setupContinue: "Continue", setupDone: "Setup ho gaya ✓", setupRunning: "Setup chal raha hai…", setupPaused: "Ruka hua hai — aapke ek tap ka intezaar hai.", setupFailed: "Setup fail ho gaya.", setupStalled: "Setup ruk gaya hai", setupStalledSub: "30 minute se koi progress nahi hai — setup machine ruk gayi lagti hai. Retry karke phir shuru karo.", setupStepStalled: "Ruk gaya hai — koi progress nahi", setupRetry: "Setup phir se chalao", setupAsk: "Kya main sab kuch setup karoon? Julie sab karti hai — accounts, API keys, server — aapko kuch nahi karna hai.", setupAllow: "Setup karo", setupDoneMsg: "Setup ho gaya ✓ — chat ab ready hai", setupFeedLine: "Poora setup status Setup screen par hai — chat me sirf ek line.", setupStepDone: "Ho gaya ✓", setupStepRunning: "Chal raha hai…", setupStepPaused: "Aapke ek tap ke liye ruka hai", setupStepFailed: "Fail ho gaya — baaki steps se jaari hai", setupPauseEmail: "Verification link aapke email par bheja gaya hai — use tap na karo. Julie khud link kholkar sign in karegi.", gmailConsentT: "Gmail permission chahiye", gmailConsentLine: "Julie ko ek baar Gmail padhne ki permission chahiye — allow karo, Julie khud verification mail padhkar setup continue karegi.", gmailAllowBtn: "Gmail allow karo", gmailWaitMail: "Verification mail ka wait kar raha hoon — mail aate hi Julie khud link open karegi.", lvMailNoToken: "Julie ke paas abhi aapki Gmail permission nahi hai — isliye woh verification link khud nahi le pa rahi hai. Setup screen par 'Gmail allow karo' ek baar tap karo — uske baad Julie khud link kholegi. (Runner wait kar raha hai.)", gmailReadErr: "Gmail padh nahi paya — dobara try kar raha hoon.", setupPauseSms: "Phone par aaye SMS code ko dalo — baaki sab Julie kar degi.", setupDidIt: "Maine kar diya ✓", setupPauseSignin: "Sign-in chahiye — 'Take control' se Julie ke browser me sign-in karo, phir 'Maine kar diya ✓' dabao.", setupPauseCaptcha: "Image challenge aaya hai — 'Take control' se woh ek step karo, phir continue karo.", autoLogT: "Julie ne khud kya setup kiya — auto log", openYT: "YouTube kholo", setupYouEmail: "Verification link aapke email par bheja gaya hai — use tap na karo. Julie khud link kholkar sign in karegi.", setupYouSms: "Phone par aaye SMS code ko ek baar dalo — baaki sab Julie kar degi.", capSolving: "Captcha aa gaya hai — Julie aapki permission se khud solve kar rahi hai.", capNeedTap: "Agar image challenge hai to ek tap karo, main solve kar dungi.", browseT: "🌐 Browser kaam", browseRunningT: "🌐 Browse chal raha hai…", browseDoneT: "🌐 Browse ho gaya ✓", browseFailT: "🌐 Browse poora nahi hua", browsePausedT: "🌐 Browse ruka hai — aapka ek step chahiye",
  },
};
const t = (k, ...a) => { const v = (T[S.lang] || T.te)[k]; return typeof v === "function" ? v(...a) : v ?? k; };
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
function toast(msg, say) { const e = $("#toast"); e.textContent = msg; e.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("show"), 3000); if (say || S.vf) speak(msg); }
function sheet(msg, btns) {
  $("#sheetText").textContent = msg; const box = $("#sheetBtns"); box.innerHTML = "";
  (btns || [{ label: "OK", primary: true }]).forEach(b => { const x = document.createElement("button"); x.className = "btn " + (b.primary ? "primary" : "secondary"); x.textContent = b.label; x.onclick = () => { $("#sheet").hidden = true; b.fn && b.fn(); }; box.appendChild(x); });
  $("#sheet").hidden = false; setTimeout(() => box.querySelector(".primary")?.focus(), 50);
  if (S.vf) speak(msg);
}
/* v87 (P2/U4): any sheet dismisses by tapping the backdrop/outside — never a compulsory button choice. */
$("#sheet")?.addEventListener("click", e => { if (e.target.id === "sheet") $("#sheet").hidden = true; });
$$("[role=radiogroup] button").forEach(b => b.setAttribute("role", "radio"));

async function apiFetch(path, opts) {
  // Host failover: the pool tries the active server's doors, then the
  // next healthy server (unreachable / HTTP 500 / 1101 = shift; a 4xx
  // is an answer and returns as-is). 20s cap per door inside the pool.
  try {
    const r = await apiPool.request(path, opts);
    API = r.base; netState(true); return r.response;
  } catch (e) { netState(false, e.kind || "network"); const err = new Error("net"); err.attempts = e.attempts || []; err.kind = e.kind || "network"; throw err; }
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
async function sessionDead() {
  try {
    const st = apiPool.getState();
    const srv = st.servers.find(x => x.id === activeServerId()) || st.servers[0];
    if (!srv) return true;
    const pd = await apiPool.probeDetail(srv);
    if (!pd.ok) { netState(false, pd.kind); return false; }
  } catch { return false; }
  return true;
}
async function api(path, { method = "GET", json, form } = {}) {
  const cacheKey = method === "GET" && CACHEABLE_GET.test(path) ? path + "|" + S.lang + "|" + activeServerId() : null;
  if (cacheKey) { const hit = apiCache.get(cacheKey); if (hit && Date.now() - hit.at < 20000) return hit.data; }
  if (method !== "GET") apiCache.clear();
  const h = {}; const tok = tokenForActive(); if (tok) h.authorization = "Bearer " + tok;
  let body; if (json) { h["content-type"] = "application/json"; body = JSON.stringify({ lang: S.lang, ...json }); } else if (form) body = form;
  const sep = path.includes("?") ? "&" : "?";
  const r = await apiFetch(path + (method === "GET" ? `${sep}lang=${S.lang}` : ""), { method, headers: h, body });
  const d = await r.json().catch(() => ({ ok: false, error: "bad response" }));
  if (r.status === 401 && !/^(login\/verify|auth\/|account\/(password|delete))/.test(path)) {
    if (!(await sessionDead())) { const err = new Error("net"); err.kind = netKindState; throw err; } // v160: server limit/unreachable — session stays on the phone
    // A backup server has its own state: its 401 means "log in on THIS
    // server", never "your primary session died". Keep the primary
    // session; ask for a backup login instead of logging out.
    if (activeServerId() !== "primary") { saveTokenForActive(""); toast(t("serverLogin"), true); showLogin(); throw new Error("login"); }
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
    if (ok) return;
    const title = navigator.onLine === false ? t("netBlockedT") : errTitle({ kind: netKindState });
    const text = navigator.onLine === false ? t("offline") : netKindState === "serverLimit" ? t("serverLimit") : netKindState === "server" ? t("serverErr") : t("netBlocked");
    const bt = b.querySelector("b"); if (bt) bt.textContent = title;
    b.querySelector(".nb-text").textContent = text;
  });
}
async function netCheck() {
  const st = apiPool.getState();
  let kind = "network";
  for (const srv of st.servers) {
    const pd = await apiPool.probeDetail({ bases: srv.bases });
    if (pd.ok) { netState(true); return true; }
    if (pd.kind === "serverLimit") kind = "serverLimit"; else if (pd.kind === "server" && kind !== "serverLimit") kind = "server";
  }
  netState(false, kind); return false;
}
document.addEventListener("click", e => { if (e.target.closest("[data-retry]")) netCheck().then(ok => ok && toast("✓")); });
window.addEventListener("online", () => netCheck());

/* ---------- login ---------- */
const AUTH_FORMS = ["pwForm", "suForm", "numForm", "codeForm", "fgForm", "rsForm", "pvForm"];
let authTab = ["pw", "su", "wa"].includes(store.get("authTab", "pw")) ? store.get("authTab", "pw") : "pw"; // R38: a corrupt stored value used to hide every login form + throw on focus
function showForm(id, focus) {
  AUTH_FORMS.forEach(f => $("#" + f).hidden = f !== id); $("#loginErr").textContent = "";
  const tab = { pwForm: "pw", suForm: "su", numForm: "wa", codeForm: "wa" }[id];
  $("#authTabs").hidden = !tab;
  $$("#authTabs button").forEach(b => { const on = b.dataset.v === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
  if (focus) setTimeout(() => { const ae = document.activeElement; if (ae && ae.id !== focus && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return; $("#" + focus)?.focus(); }, 200); /* v143: never steal focus from a field the user already tapped (signup email typing landed in the name box) */
}
function setTab(v, focus = true) { authTab = v; store.set("authTab", v); showForm({ pw: "pwForm", su: "suForm", wa: "numForm" }[v], focus ? { pw: "pwId", su: "suName", wa: "num" }[v] : null); }
$$("#authTabs button").forEach(b => b.onclick = () => setTab(b.dataset.v));
$("#authTabs").addEventListener("keydown", e => { if (!/Arrow(Left|Right)/.test(e.key)) return; const v = ["pw", "su", "wa"], i = v.indexOf(authTab); setTab(v[(i + (e.key === "ArrowRight" ? 1 : 2)) % 3], false); $("#tab-" + authTab).focus(); });
$$(".eye").forEach(b => b.onclick = () => { const i = b.parentElement.querySelector("input"); const show = i.type === "password"; i.type = show ? "text" : "password"; b.setAttribute("aria-pressed", show); });
function showLogin() { $("#main").hidden = true; $("#login").hidden = false; $("#bubble").hidden = true; $("#bubblePanel").hidden = true; setTab(authTab, false); vaStop(); setTimeout(() => { const ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return; $({ pw: "#pwId", su: "#suName", wa: "#num" }[authTab]).focus(); }, 300); netCheck(); }
const whoAmI = () => S.number ? "+" + S.number : (S.acct?.email || "");
const normId = v => { v = v.trim(); return v.includes("@") ? v.toLowerCase() : v.replace(/[^\d+]/g, ""); };
function setSession(d) { if (activeServerId() === "primary") { S.token = d.token; store.set("token", S.token); } else saveTokenForActive(d.token); S.number = d.number || S.number || ""; S.acct = d.account || S.acct || null; S.admin = false; adminCheckState = "unknown"; store.set("number", S.number); store.set("acct", S.acct); store.set("admin", false); applyAdmin(); loadServers(); }
async function authCall(btn, path, json, onOk) {
  $("#loginErr").textContent = ""; btn.disabled = true;
  try { const d = await api(path, { method: "POST", json }); if (!d.ok) { const msg = (d.error || t("netErr")) + (d.tries_left > 0 && d.tries_left < 5 ? t("triesLeft", d.tries_left) : ""); $("#loginErr").textContent = msg; const fe = $("#fgErr"), re = $("#rsErr"); if (fe && !$("#fgForm").hidden) { fe.textContent = msg; fe.scrollIntoView({ block: "nearest" }); } if (re && !$("#rsForm").hidden) { re.textContent = msg; re.scrollIntoView({ block: "nearest" }); } if (S.vf) speak(msg); return d; } await onOk(d); return d; }
  catch (e) { $("#loginErr").textContent = e.message === "net" ? errText(e) : t("netErr"); }
  finally { btn.disabled = false; }
}
$("#pwForm").onsubmit = e => {
  e.preventDefault(); const id = normId($("#pwId").value), pw = $("#pwPass").value;
  if (!id) { $("#loginErr").textContent = t("needId"); return $("#pwId").focus(); } if (!pw) { $("#loginErr").textContent = t("needPw"); return $("#pwPass").focus(); }
  authCall($("#pwBtn"), "auth/login", { id, password: pw }, d => { $("#pwPass").value = ""; setSession(d); enter(); });
};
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
  if (!silent && S.token) api("logout", { method: "POST", json: {} }).catch(() => {});
  S.token = ""; S.number = ""; S.acct = null; S.admin = false; store.del("token"); store.del("number"); store.del("acct"); store.del("admin"); store.del("tok"); store.del("chat"); $("#msgs").innerHTML = ""; closeDrawer(); showLogin();
}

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
  let name = (location.hash.match(/^#\/(\w+)/) || [])[1]; if (name === "create") name = "chat"; if (!ROUTES.includes(name)) name = "home"; /* v145: #/admin always opens the Admin screen; enterAdmin re-checks /me and either shows the keys card (admin) or a clear locked message — never a silent bounce home */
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
  if (name === "home") loadStatus();
  if (name === "profile") { renderProfile(); loadPlan(); loadConnect(); }
  if (name === "memory") loadMemory();
  if (name === "setup") { loadModel(); loadKeys(); loadKaggle(); loadConnect(); loadSetupState(); loadServers(); }
  if (name === "history") loadVideos();
  if (name === "plan" || name === "home") loadPlan();
  if (name === "admin") enterAdmin();
  if (name === "download") renderDownload();
  if (name === "chat") { scrollDown(); pollSetup(); /* R48: restore the setup mini-box if a setup is running */ }
}
window.addEventListener("hashchange", route);
const go = name => { location.hash = "#/" + name; };

/* ---------- speech locale: SR + TTS language for the current app language ---------- */
const srLang = () => S.lang === "hi" || S.lang === "hi-Latn" ? "hi-IN" : S.lang === "en" ? "en-IN" : "te-IN";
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
function toastPlain(msg) { const e = $("#toast"); e.textContent = msg; e.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("show"), 4000); }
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
          try { setVState(t("voiceMaking")); } catch {}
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
    const isTe = /[\u0C00-\u0C7F]/.test(clean), isHi = /[\u0900-\u097F]/.test(clean);
    const want = isTe ? ["te-IN"] : isHi ? ["hi-IN"] : (S.lang === "hi" || S.lang === "hi-Latn") ? ["hi-IN", "en-IN"] : ["en-IN", "hi-IN", "en-GB", "en-US"];
    if (!list.length) { setLast("none"); announceVoiceFail("voiceNoVoice"); return fin(false); }
    const u = new SpeechSynthesisUtterance(clean);
    const fem = /female|heera|veena|neerja|swara|kalpana|zira|samantha|google/i;
    // v37: the old fallback picked the FIRST voice of the gender for all 10
    // catalog voices of that gender — every female sample sounded identical,
    // and on phones with a single en-IN voice, literally one voice for all 20.
    // Spread catalog voices across the real system voices (same gender first)
    // so fallback samples still differ, and keep each voice's own pitch/rate.
    let v = null;
    for (const l of want) {
      const c = list.filter(x => x.lang.replace("_", "-") === l);
      if (!c.length) continue;
      const same = c.filter(x => pick.gender === "F" ? fem.test(x.name) : !fem.test(x.name));
      const pool = same.length ? same : c;
      v = pool[Math.max(0, VOICES.findIndex(x => x.id === pick.id)) % pool.length];
      break;
    }
    if (v) { u.voice = v; u.lang = v.lang; setLast("system", v.name + " (" + v.lang + ")"); } else { u.lang = isTe ? "te-IN" : isHi ? "hi-IN" : srLang(); setLast("system", "system"); }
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
  if (typeof kokoroWarm === "function") {
    kokoroWarm().then(() => { const st = $("#voiceStatus"); if (st && !$("#voiceList").hidden) renderVoiceList(); }).catch(() => { /* v50 (SELF-FOUND): a failed warm-up must not surface as an unhandled rejection — the picker already shows the honest load state */ })
      .catch(() => { const st = $("#voiceStatus"); if (st && !$("#voiceList").hidden) renderVoiceList(); });
  }
}
/* ---------- voice picker UI (Settings) ---------- */
const voiceListEl = () => $("#voiceList");
$("#voiceRow") && ($("#voiceRow").onclick = () => { const el = voiceListEl(); if (!el) return; renderVoiceList(); el.hidden = !el.hidden; });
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
    const ok = await speak(t("voiceSample"), voiceById(play.dataset.play), { waitMs: 120000 });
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
    const ok = await speak(t("voiceSample"), undefined, { waitMs: 120000 });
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
function openUrl(url) {
  if (store.get("noauto", false)) return "off";
  if (/^tel:/.test(url)) { location.href = url; return "navigated"; }
  if (/^intent:/.test(url)) return openIntent(url); // async Promise<"app"|"browser"|"blocked">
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
      out.buttons.push({ label: t("waBtn"), href: url }); out.auto = async () => { const r = await openUrl(url); out.say = num ? openWaSay(r) : openSay("WhatsApp", r); };
      if (!num && a.name) addContactButtons(out, a, true);
    }
  } else if (a.type === "open") { const host = new URL(a.url).hostname.replace(/^www\./, ""); const isYT = /^youtube\.com$/.test(host); const href = isYT ? ytAppUrl() : a.url; const isSignin = /accounts\.google\.com/.test(a.url) || /\/signin|\/login/.test(a.url); out.buttons.push({ label: isSignin ? t("setupOpen") : t("openBtn", host), href }); out.auto = async () => { const r = await openUrl(href); out.say = isYT ? openYTSay(r) : openSay(host, r); }; }
  else if (a.type === "play") { const vid = a.videoId || ytVideoId(a.url); const u = vid ? ytWatchUrl(vid) : ytUrl(a.query || ""); out.buttons.push({ label: t("playBtn"), href: u }); out.auto = async () => { const r = await openUrl(u); out.say = openYTSay(r); }; }
  else if (a.type === "reminder") { addReminder(a.at, a.text); out.buttons.push({ label: t("calBtn"), href: calUrl(a.at, a.text), alt: true }); }
  else if (a.type === "phone") {
    // v124 phone control: only the Android shell can do this (accessibility
    // service). Report ONLY the service's real result.
    out.auto = async () => {
      const p = divyaPlugin();
      if (!p || !p.phoneControl) { out.say = t("phoneNeedApp"); return; }
      try {
        const r = await p.phoneControl({ op: a.op || "", text: a.text || "" });
        if (r && r.ok) out.say = r.say || t("phoneDone");
        else if (r && r.reason === "accessibility_off") out.say = t("phoneNeedAccess");
        else out.say = (r && r.say) || t("phoneFail");
      } catch { out.say = t("phoneFail"); }
    };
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
function mEsc(x) { return String(x || "").replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
function mLabel(x, y, t, size, anchor) { return `<text x="${x}" y="${y}" font-size="${size || 13}" font-weight="700" text-anchor="${anchor || "middle"}" fill="currentColor">${mEsc(t)}</text>`; }
function mObj(kind, x, y, z) { return `<g transform="translate(${x - z / 2} ${y - z / 2}) scale(${z / 100})">${visObject(kind, 100).replace(/<svg[^>]*>|<\/svg>/g, "")}</g>`; }
let boardSeq = 0;
function mDefs(u) {
  return `<defs><linearGradient id="sky-${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E0F2FE"/><stop offset=".55" stop-color="#FEF3C7"/><stop offset="1" stop-color="#DCFCE7"/></linearGradient><linearGradient id="water-${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38BDF8"/><stop offset="1" stop-color="#0369A1"/></linearGradient><linearGradient id="ice-${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#BAE6FD"/><stop offset="1" stop-color="#38BDF8"/></linearGradient><linearGradient id="gold-${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDE68A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient><linearGradient id="green-${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#86EFAC"/><stop offset="1" stop-color="#16A34A"/></linearGradient><linearGradient id="blue-${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#93C5FD"/><stop offset="1" stop-color="#2563EB"/></linearGradient><linearGradient id="pink-${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FBCFE8"/><stop offset="1" stop-color="#EC4899"/></linearGradient><linearGradient id="purple-${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#DDD6FE"/><stop offset="1" stop-color="#7C3AED"/></linearGradient><radialGradient id="glow-${u}"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".85"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient><pattern id="paper-${u}" width="26" height="26" patternUnits="userSpaceOnUse"><rect width="26" height="26" fill="#FFFFFF" stroke="none"/></pattern><pattern id="hatch-${u}" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><path d="M0 4 L9 4" stroke="#64748B" stroke-width="1.6" opacity=".45"/></pattern><filter id="soft-${u}" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#17324f" flood-opacity=".22"/></filter></defs>`;
}
function mBackdrop(u) {
  return `<rect x="0" y="0" width="320" height="560" fill="#FFFFFF" stroke="none"/>`;
}
/* v140 deep board: extra black-pencil drawings spread over the
   whole tall board — title sketch on top, example strip below —
   so the full screen is used, like a teacher filling a whiteboard. */
function mDeepExtras(v) {
  const cards = v.cards || [];
  const extras = v.liveExtras || [];
  const stripCards = extras.length ? [...cards.slice(0, 3), ...extras.map(e => ({ head: e.head, vis: e.vis }))].slice(0, 6) : cards.slice(0, 6);
  const title = mEsc(String(v.title || "").slice(0, 28));
  const n = Math.max(1, stripCards.length);
  const strip = Array.from({ length: n }, (_, i) => {
    const x = n === 1 ? 160 : 36 + i * (248 / (n - 1));
    return mObj((stripCards[i] && stripCards[i].vis) || "spark", x, 492, 44) + mLabel(x, 530, (stripCards[i] && stripCards[i].head) || "", 10);
  }).join("");
  return `<g stroke="#111111" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + `<text x="160" y="46" font-size="21" font-weight="800" text-anchor="middle" fill="#111111" stroke="none">${title}</text>`
    + `<path class="m-draw" d="M52 58 C120 52 200 62 268 56" stroke-width="3"/>`
    + `<path class="m-draw" d="M18 84 C26 76 34 84 42 76 M278 84 C286 76 294 84 302 76" stroke-width="2.5"/>`
    + `<path class="m-draw" d="M24 452 C110 444 210 458 296 450" stroke-width="2.5"/>`
    + `<text x="160" y="470" font-size="12" font-weight="700" text-anchor="middle" fill="#111111" stroke="none">Example chudu</text>`
    + strip
    + `<path class="m-draw" d="M14 130 C20 240 12 340 18 430 M306 130 C300 240 308 340 302 430" stroke-width="2" opacity=".55"/>`
    + `</g>`;
}
/* v141 user-driven live draws: objects the user asked for during
   the lecture are drawn live on the board (black pencil only). */
function mUserDraws(v) {
  const extras = v.liveExtras || [];
  if (!extras.length) return "";
  const e = extras[extras.length - 1];
  return `<g class="m-userdraw" stroke="#111111" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + `<circle class="m-draw" cx="160" cy="408" r="46" stroke-width="2.5" stroke-dasharray="7 5"/>`
    + mObj(e.vis || "spark", 160, 408, 64)
    + `<path class="m-draw" d="M160 362 C158 348 162 340 160 330" stroke-width="2.5"/>`
    + mLabel(238, 412, e.head || "", 12)
    + `</g>`;
}
function mPill(x, y, t, w) {
  const ww = w || Math.max(54, Math.min(150, String(t || "").length * 8 + 22));
  return `<rect x="${x - ww / 2}" y="${y - 15}" width="${ww}" height="24" rx="12" fill="#FFFFFF" stroke="none" opacity=".92"/>${mLabel(x, y + 2, t, 12)}`;
}
function mScene(model, cards, uid) {
  const u = uid || "u";
  const G = n => `url(#${n}-${u})`;
  const H = i => (cards[i] && cards[i].head) || "";
  const V = i => (cards[i] && cards[i].vis) || "spark";
  const A = 'class="m-flowdash" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"';
  const C = ["#38BDF8", "#F59E0B", "#22C55E", "#EC4899", "#7C3AED", "#F97316"];
  const node = (i, x, y, z = 44, dy = 34) => mObj(V(i), x, y, z) + mPill(x, y + dy, H(i) || "Point", 82);
  const nodes = (pts, z = 44, dy = 34) => pts.map((p, i) => node(i, p[0], p[1], z, dy)).join("");
  const arrow = (d, c = "#334155", w = 4) => `<path class="m-draw" d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const plabel = (x, y, t, w = 92) => `<path d="M${x - w / 2} ${y + 8} C${x - w / 4} ${y + 5} ${x + w / 4} ${y + 11} ${x + w / 2} ${y + 8}" stroke="#475569" stroke-width="2" fill="none" opacity=".65"/>${mLabel(x, y, t, 12)}`;
  const hatch = (x, y, w, n = 5) => Array.from({ length: n }, (_, i) => `<path d="M${x} ${y + i * 7} L${x + w} ${y + 10 + i * 7}" stroke="#64748B" stroke-width="2" opacity=".42"/>`).join("");
  const paper = inner => `<rect x="0" y="0" width="320" height="240" fill="url(#paper-${u})" stroke="none"/><g class="m-pencil" stroke="#334155" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;

  switch (model) {
    case "iceberg": return `<circle cx="272" cy="34" r="22" fill="${G("gold")}"/><g opacity=".96"><ellipse cx="52" cy="38" rx="26" ry="12" fill="#FFFFFF" stroke="none"/><ellipse cx="76" cy="32" rx="20" ry="14" fill="#FFFFFF" stroke="none"/><ellipse cx="238" cy="64" rx="24" ry="10" fill="#FFFFFF" stroke="none"/></g><rect x="0" y="92" width="320" height="148" fill="${G("water")}"/><path d="M0 96 C34 84 62 104 96 94 C130 84 158 104 192 94 C226 84 254 104 288 94 C302 90 312 94 320 96 L320 112 C286 102 258 120 224 110 C190 100 162 120 128 110 C94 100 66 120 32 110 C18 106 8 108 0 112Z" fill="#7DD3FC" opacity=".85"/><g class="m-bob" filter="url(#soft-${u})"><path d="M118 96 L160 28 L204 96 L194 154 L160 204 L126 154Z" fill="${G("ice")}" stroke="#0284C7" stroke-width="3"/><path d="M160 28 L182 96 L160 204 L142 96Z" fill="#E0F2FE" opacity=".82"/><path d="M126 154 L194 154 M142 96 L160 28 L182 96" stroke="#0284C7" stroke-width="2.5" fill="none" opacity=".65"/><path d="M118 96 L204 96" stroke="#0369A1" stroke-width="3"/></g><g fill="#E0F2FE"><circle cx="58" cy="142" r="5"/><circle cx="76" cy="168" r="4"/><circle cx="252" cy="150" r="5"/><circle cx="238" cy="178" r="3"/></g>${mObj("fish", 66, 190, 46)}${mObj("fish", 258, 196, 38)}${mPill(160, 22, H(0) || "Visible", 86)}${mPill(160, 224, H(1) || "Hidden", 86)}`;
    case "triangle": return `<path d="M160 18 L282 218 L38 218Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M160 18 L201 84 L119 84Z" fill="#F6B73C"/><path d="M119 84 L201 84 L242 151 L78 151Z" fill="#57B96A"/><path d="M78 151 L242 151 L282 218 L38 218Z" fill="#6FA3E8"/>${mLabel(160, 74, H(0), 13)}${mLabel(160, 126, H(1), 13)}${mLabel(160, 192, H(2), 13)}`;
    case "loop": return `<g class="m-spin"><circle cx="160" cy="118" r="78" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="10 8" opacity=".55"/></g>${[0,1,2,3].map(i => { const a = -Math.PI/2 + i*Math.PI/2, x = 160 + 78*Math.cos(a), y = 118 + 78*Math.sin(a); return mObj(V(i), x, y, 52) + mLabel(x, y + 42, H(i), 12); }).join("")}<path d="M226 54 L242 46 L240 64" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case "neural": { const L = [[70,60],[70,120],[70,180],[160,90],[160,150],[250,120]]; const E = [[0,3],[0,4],[1,3],[1,4],[2,3],[2,4],[3,5],[4,5]]; return E.map(e => `<line x1="${L[e[0]][0]}" y1="${L[e[0]][1]}" x2="${L[e[1]][0]}" y2="${L[e[1]][1]}" stroke="currentColor" stroke-width="2" opacity=".5"/>`).join("") + L.map((p,i) => `<circle class="m-pulse" style="animation-delay:${i*.25}s" cx="${p[0]}" cy="${p[1]}" r="15" fill="#F2A7BB" stroke="#D97B93" stroke-width="3"/>`).join("") + mLabel(70, 222, H(0), 12) + mLabel(250, 222, H(1), 12); }
    case "balance": return `<ellipse cx="160" cy="206" rx="118" ry="14" fill="#17324f" opacity=".16"/><g class="m-beam" filter="url(#soft-${u})"><line x1="54" y1="66" x2="266" y2="66" stroke="#334155" stroke-width="7" stroke-linecap="round"/><circle cx="160" cy="66" r="10" fill="${G("gold")}"/><path d="M54 66 L30 112 L78 112Z" fill="none" stroke="#334155" stroke-width="3"/><path d="M266 66 L242 112 L290 112Z" fill="none" stroke="#334155" stroke-width="3"/><path d="M20 112 L88 112 L78 132 L30 132Z" fill="${G("gold")}"/><path d="M232 112 L300 112 L290 132 L242 132Z" fill="${G("green")}"/></g><path d="M160 62 L136 164 L184 164Z" fill="#334155"/><path d="M160 62 L160 164" stroke="#64748B" stroke-width="4"/><rect x="112" y="164" width="96" height="14" rx="7" fill="#1E293B"/>${mObj(V(0) === "spark" ? "weight" : V(0), 54, 96, 44)}${mObj(V(1) === "spark" ? "number" : V(1), 266, 96, 44)}<circle cx="160" cy="116" r="19" fill="#FFFFFF" opacity=".94"/><path d="M148 110 L172 110 M148 122 L172 122" stroke="#16A34A" stroke-width="5" stroke-linecap="round"/>${mPill(54, 164, H(0) || "Left", 76)}${mPill(266, 164, H(1) || "Right", 76)}${mPill(160, 214, H(2) || "Equal", 86)}`;
    case "graph": return `<line x1="44" y1="20" x2="44" y2="200" stroke="currentColor" stroke-width="3"/><line x1="44" y1="200" x2="300" y2="200" stroke="currentColor" stroke-width="3"/><path class="m-draw" d="M52 180 L120 140 L180 150 L248 70 L292 44" stroke="#E0524D" stroke-width="5" fill="none" stroke-linecap="round"/><g fill="#6FA3E8"><rect class="m-grow" x="70" y="150" width="26" height="50"/><rect class="m-grow" style="animation-delay:.3s" x="130" y="120" width="26" height="80"/><rect class="m-grow" style="animation-delay:.6s" x="190" y="86" width="26" height="114"/><rect class="m-grow" style="animation-delay:.9s" x="250" y="52" width="26" height="148"/></g>${mLabel(170, 228, H(0), 13)}`;
    case "geometric": return `<path class="m-draw" d="M60 190 L160 40 L260 190Z" stroke="#6FA3E8" stroke-width="5" fill="#6FA3E8" fill-opacity=".18"/><path d="M160 40 A60 60 0 0 1 196 92" stroke="#E0524D" stroke-width="4" fill="none"/><circle cx="160" cy="150" r="34" fill="none" stroke="#57B96A" stroke-width="4"/>${mLabel(160, 108, H(0), 13)}${mLabel(160, 222, H(1), 13)}`;
    case "tree": return `<line x1="160" y1="30" x2="160" y2="70" stroke="currentColor" stroke-width="3"/><path class="m-draw" d="M160 70 L84 120 M160 70 L236 120 M84 120 L52 172 M84 120 L118 172 M236 120 L204 172 M236 120 L270 172" stroke="currentColor" stroke-width="3" fill="none"/>${[[160,30],[84,120],[236,120],[52,176],[118,176],[204,176],[270,176]].map((p,i) => `<circle class="m-pulse" style="animation-delay:${i*.2}s" cx="${p[0]}" cy="${p[1]}" r="13" fill="#57B96A"/>`).join("")}${mLabel(160, 224, H(0), 13)}`;
    case "pipeline": return `<ellipse cx="160" cy="194" rx="132" ry="14" fill="#17324f" opacity=".16"/><path d="M30 116 L290 116" stroke="#FFFFFF" stroke-width="14" stroke-linecap="round" opacity=".65"/><g filter="url(#soft-${u})"><rect x="12" y="78" width="82" height="76" rx="18" fill="${G("blue")}"/><rect x="119" y="68" width="82" height="96" rx="20" fill="${G("gold")}"/><rect x="226" y="78" width="82" height="76" rx="18" fill="${G("green")}"/></g><path d="M94 116 L119 116 M201 116 L226 116" stroke="#334155" stroke-width="5" stroke-linecap="round"/><path d="M108 108 L120 116 L108 124 M216 108 L228 116 L216 124" stroke="#334155" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle r="7" fill="#EF4444"><animateMotion dur="2.2s" repeatCount="indefinite" path="M28 116 L292 116"/></circle><circle r="5" fill="#FFFFFF"><animateMotion dur="2.2s" begin=".7s" repeatCount="indefinite" path="M28 116 L292 116"/></circle>${mObj(V(0) === "spark" ? "data" : V(0), 53, 116, 52)}${mObj("gear", 160, 116, 58)}${mObj(V(2) === "spark" ? "result" : V(2), 267, 116, 52)}${mPill(53, 178, H(0) || "Input", 78)}${mPill(160, 188, H(1) || "Process", 92)}${mPill(267, 178, H(2) || "Output", 86)}`;
    case "flowchart": return `<rect x="110" y="14" width="100" height="40" rx="20" fill="#6FA3E8"/><path d="M160 54 L160 76" ${A}/><path d="M160 76 L212 108 L160 140 L108 108Z" fill="#F6B73C"/><path d="M108 108 L52 108 L52 150 M212 108 L268 108 L268 150" ${A}/><rect x="12" y="150" width="80" height="40" rx="10" fill="#57B96A"/><rect x="228" y="150" width="80" height="40" rx="10" fill="#E0524D"/>${mLabel(160, 39, H(0) || "Start", 12)}${mLabel(160, 112, "?", 16)}${mLabel(52, 174, H(1) || "Yes", 12)}${mLabel(268, 174, H(2) || "No", 12)}`;
    case "architecture": return [0,1,2].map(i => `<rect class="m-grow" style="animation-delay:${i*.3}s" x="${40+i*14}" y="${170-i*54}" width="${240-i*28}" height="44" rx="10" fill="${["#6FA3E8","#57B96A","#F6B73C"][i]}"/>` + mLabel(160, 198-i*54, H(i), 13)).join("");
    case "dataflow": return `<circle cx="64" cy="116" r="34" fill="#6FA3E8"/><circle cx="256" cy="116" r="34" fill="#57B96A"/><rect x="126" y="88" width="68" height="56" rx="10" fill="#F6B73C"/><path d="M98 116 L126 116 M194 116 L222 116" stroke="currentColor" stroke-width="4"/><circle r="6" fill="#E0524D"><animateMotion dur="2s" repeatCount="indefinite" path="M64 116 L256 116"/></circle>${mLabel(64, 170, H(0), 12)}${mLabel(160, 170, H(1), 12)}${mLabel(256, 170, H(2), 12)}`;
    case "swimlane": return [0,1,2].map(i => `<rect x="10" y="${26+i*66}" width="300" height="52" rx="10" fill="${["#6FA3E8","#57B96A","#F6B73C"][i]}" opacity=".3"/>` + mLabel(52, 58+i*66, H(i), 12, "middle") + `<circle r="8" fill="#E0524D"><animateMotion dur="${2+i*.7}s" repeatCount="indefinite" path="M96 ${52+i*66} L296 ${52+i*66}"/></circle>`).join("");
    case "statemachine": return `<circle class="m-pulse" cx="70" cy="116" r="34" fill="#6FA3E8"/><circle class="m-pulse" style="animation-delay:.8s" cx="250" cy="116" r="34" fill="#57B96A"/><path d="M104 100 C150 66 180 66 216 100" ${A}/><path d="M216 132 C180 166 150 166 104 132" ${A}/>${mLabel(70, 121, H(0) || "State 1", 12)}${mLabel(250, 121, H(1) || "State 2", 12)}`;
    case "dependency": return `<circle cx="160" cy="44" r="24" fill="#F6B73C"/>${[60,160,260].map((x,i) => `<line x1="160" y1="68" x2="${x}" y2="150" stroke="currentColor" stroke-width="3"/><circle class="m-pulse" style="animation-delay:${i*.3}s" cx="${x}" cy="172" r="22" fill="#6FA3E8"/>` + mLabel(x, 216, H(i), 11)).join("")}${mLabel(160, 49, H(0), 11)}`;
    case "sankey": return `<rect x="20" y="70" width="26" height="100" fill="#6FA3E8"/><path class="m-flowdash" d="M46 84 C140 70 200 60 274 52 L274 78 C200 88 140 100 46 108Z" fill="#57B96A" opacity=".75"/><path class="m-flowdash" d="M46 118 C140 122 200 132 274 138 L274 158 C200 150 140 142 46 140Z" fill="#F6B73C" opacity=".8"/><rect x="274" y="44" width="26" height="42" fill="#57B96A"/><rect x="274" y="132" width="26" height="34" fill="#F6B73C"/>${mLabel(33, 196, H(0), 11)}${mLabel(287, 196, H(1), 11)}`;
    case "network": { const P = [[160,116],[60,50],[260,50],[60,186],[260,186],[160,30]]; return P.slice(1).map(p => `<line x1="160" y1="116" x2="${p[0]}" y2="${p[1]}" stroke="currentColor" stroke-width="2" opacity=".55"/>`).join("") + P.map((p,i) => `<circle class="m-pulse" style="animation-delay:${i*.2}s" cx="${p[0]}" cy="${p[1]}" r="${i?15:21}" fill="${i?"#6FA3E8":"#F6B73C"}"/>`).join("") + mLabel(160, 228, H(0), 13); }
    case "exploded": return [0,1,2].map(i => `<g class="m-sep" style="animation-delay:${i*.25}s"><rect x="${50+i*10}" y="${150-i*52}" width="${220-i*20}" height="34" rx="8" fill="${["#6FA3E8","#57B96A","#F6B73C"][i]}"/></g>` + mLabel(160, 172-i*52, H(i), 12)).join("");
    case "crosssection": return `<path d="M30 210 A130 130 0 0 1 290 210Z" fill="#8D6E63"/><path d="M58 210 A102 102 0 0 1 262 210Z" fill="#E07830"/><path d="M88 210 A72 72 0 0 1 232 210Z" fill="#F6B73C"/><circle cx="160" cy="196" r="22" fill="#E0524D"/>${mLabel(160, 92, H(0), 12)}${mLabel(160, 140, H(1), 12)}${mLabel(160, 200, H(2), 11)}`;
    case "isometric": { const cube = (x,y,c) => `<path d="M${x} ${y} L${x+34} ${y-18} L${x+68} ${y} L${x+34} ${y+18}Z" fill="${c}"/><path d="M${x} ${y} L${x+34} ${y+18} L${x+34} ${y+54} L${x} ${y+36}Z" fill="${c}" opacity=".72"/><path d="M${x+68} ${y} L${x+34} ${y+18} L${x+34} ${y+54} L${x+68} ${y+36}Z" fill="${c}" opacity=".5"/>`; return cube(60,120,"#6FA3E8") + cube(150,120,"#57B96A") + cube(105,62,"#F6B73C") + mLabel(160, 222, H(0), 13); }
    case "simulation": return `<line x1="20" y1="196" x2="300" y2="196" stroke="currentColor" stroke-width="4"/><path d="M30 190 C90 90 150 190 210 90 C240 40 280 90 296 190" stroke="currentColor" stroke-width="2" stroke-dasharray="6 6" fill="none" opacity=".5"/><circle r="15" fill="#E0524D"><animateMotion dur="2.6s" repeatCount="indefinite" path="M30 182 C90 82 150 182 210 82 C240 32 280 82 296 182"/></circle>${mLabel(160, 228, H(0), 13)}`;
    case "storyboard": return [0,1,2].map(i => `<rect x="${12+i*104}" y="52" width="96" height="110" rx="10" fill="none" stroke="currentColor" stroke-width="3"/>` + mObj(V(i), 60+i*104, 102, 62) + mLabel(60+i*104, 184, H(i), 11)).join("") + `<path d="M108 107 L116 107 M212 107 L220 107" stroke="currentColor" stroke-width="4"/>`;
    case "layered": return [0,1,2].map(i => `<rect class="m-grow" style="animation-delay:${i*.3}s" x="${46+i*18}" y="${150-i*46}" width="228" height="52" rx="10" fill="${["#6FA3E8","#57B96A","#F6B73C"][i]}" opacity=".82"/>` + mLabel(160, 182-i*46, H(i), 12)).join("");
    case "metaphor": return `<g class="m-spin"><circle cx="160" cy="116" r="76" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="6 8" opacity=".5"/>${[0,1,2].map(i => { const a = i*2.1, x = 160+76*Math.cos(a), y = 116+76*Math.sin(a); return mObj(V(i+1), x, y, 40); }).join("")}</g>${mObj(V(0), 160, 116, 88)}${mLabel(160, 224, H(0), 13)}`;
    case "abstract": return `<circle class="m-pulse" cx="100" cy="90" r="42" fill="#6FA3E8"/><path d="M190 150 L250 50 L292 150Z" fill="#F07830"/><rect class="m-grow" x="60" y="160" width="200" height="26" rx="13" fill="#57B96A"/>${mLabel(160, 222, H(0), 13)}`;
    case "editorial": return [0,1,2].map(i => mObj(V(i), 52, 56+i*56, 44) + `<rect class="m-grow" style="animation-delay:${i*.3}s" x="86" y="${42+i*56}" width="${180-i*42}" height="26" rx="13" fill="${["#E0524D","#F6B73C","#57B96A"][i]}"/>` + mLabel(86, 92+i*56, H(i), 11, "start")).join("");
    case "interactive": return cards.slice(0,4).map((c,i) => `<g class="m-step${i===0?" on":""}" data-i="${i}">${mObj(c.vis, 48+i*76, 100, 56)}${mLabel(48+i*76, 152, c.head, 11)}</g>`).join("") + `<path d="M84 100 L96 100 M160 100 L172 100 M236 100 L248 100" stroke="currentColor" stroke-width="4"/>${mLabel(160, 200, "Tap cheyu", 13)}`;
    case "framework": return [0,1,2].map(i => `<g filter="url(#soft-${u})"><rect x="${8+i*104}" y="48" width="96" height="150" rx="16" fill="${G(["blue","gold","pink"][i])}"/></g>` + mPill(56+i*104, 72, H(i) || ["What?","How?","Why?"][i], 82) + mObj(V(i), 56+i*104, 126, 58)).join("") + `<path d="M104 122 L112 122 M208 122 L216 122" stroke="#334155" stroke-width="5" stroke-linecap="round"/><path d="M106 114 L114 122 L106 130 M210 114 L218 122 L210 130" stroke="#334155" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${mPill(160, 222, H(3) || "Remember", 110)}`;
    case "mathreps": { const P = [[160,36],[252,92],[216,190],[104,190],[68,92]]; const L = ["Visual","Physical","Symbolic","Contextual","Verbal"]; const I = ["eye","blocks","number","house","speech"]; return P.map((p,i) => `<line x1="160" y1="120" x2="${p[0]}" y2="${p[1]}" stroke="#7C3AED" stroke-width="3" opacity=".55"/>`).join("") + `<path d="M160 36 L252 92 L216 190 L104 190 L68 92Z" fill="none" stroke="#7C3AED" stroke-width="3" stroke-dasharray="7 6" opacity=".6"/><circle cx="160" cy="120" r="36" fill="${G("purple")}"/>${mLabel(160, 126, H(5) || "Math", 14)}` + P.map((p,i) => mObj(V(i) === "spark" ? I[i] : V(i), p[0], p[1], 46) + mPill(p[0], p[1] + 36, H(i) || L[i], 86)).join(""); }
    case "viswheel": { const P = [[160,24],[262,62],[262,128],[262,196],[160,216],[58,196],[58,128],[58,62]]; const L = ["Visuals","Typography","Color","Composition","Symbols","Charts","Layout","Context"]; return P.map(p => `<line x1="160" y1="120" x2="${p[0]}" y2="${p[1]}" stroke="#0D9488" stroke-width="3"/>`).join("") + `<circle cx="160" cy="120" r="38" fill="#CCFBF1" stroke="#0D9488" stroke-width="4"/>${mLabel(160, 114, "Visual", 13)}${mLabel(160, 132, "Talk", 13)}` + P.map((p,i) => `<rect x="${p[0]-42}" y="${p[1]-14}" width="84" height="28" rx="8" fill="#0D9488"/>` + `<text x="${p[0]}" y="${p[1]+5}" font-size="11" font-weight="800" text-anchor="middle" fill="#FFFFFF">${mEsc(H(i) || L[i])}</text>`).join(""); }
    case "poster": return `<rect x="24" y="16" width="272" height="208" rx="18" fill="#0F2A4A"/><g stroke="#FACC15" stroke-width="4" stroke-linecap="round"><path d="M160 132 L62 58"/><path d="M160 132 L112 44"/><path d="M160 132 L208 44"/><path d="M160 132 L258 58"/></g>${mObj("phone", 58, 52, 42)}${mObj("speech", 112, 40, 42)}${mObj("chart", 208, 40, 42)}${mObj("eye", 262, 52, 42)}<circle cx="160" cy="142" r="34" fill="#FDBA74"/><path d="M128 132 C132 106 188 106 192 132 C178 118 142 118 128 132Z" fill="#7C2D12"/><circle cx="148" cy="142" r="4" fill="#1F2937"/><circle cx="172" cy="142" r="4" fill="#1F2937"/><path d="M148 158 C154 164 166 164 172 158" stroke="#7C2D12" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="58" y="186" width="204" height="28" rx="8" fill="#FACC15"/>${mLabel(160, 205, H(0) || "SEE · THINK · LEARN", 14)}`;
    case "brainparts": return `<path d="M96 216 L96 128 C96 62 142 24 196 24 C246 24 276 62 272 108 L286 132 L272 140 C276 164 262 184 238 190 L238 216Z" fill="none" stroke="#475569" stroke-width="5" stroke-linejoin="round"/><ellipse cx="160" cy="92" rx="42" ry="34" fill="#F87171"/><ellipse cx="216" cy="82" rx="36" ry="30" fill="#60A5FA"/><ellipse cx="190" cy="128" rx="44" ry="28" fill="#34D399"/><ellipse cx="242" cy="122" rx="26" ry="24" fill="#FACC15"/><ellipse cx="226" cy="164" rx="24" ry="16" fill="#C4B5FD"/><g stroke="#64748B" stroke-width="3"><path d="M128 78 L64 54"/><path d="M224 66 L262 40"/><path d="M246 116 L292 104"/><path d="M226 164 L282 176"/><path d="M150 126 L66 150"/></g>${mPill(52, 48, H(0) || "Frontal", 86)}${mPill(268, 34, H(1) || "Parietal", 86)}${mPill(270, 104, H(2) || "Occipital", 92)}${mPill(268, 184, H(3) || "Cerebellum", 96)}${mPill(54, 158, H(4) || "Temporal", 92)}`;
    case "brainlearn": { const P = [[58,54],[262,54],[48,126],[272,126],[76,198],[244,198]]; const L = ["Understand","Focus","Remember","Think","Share","Create"]; return P.map((p,i) => `<path d="M160 118 C${(160+p[0])/2} ${p[1]}, ${p[0]} ${p[1]}, ${p[0]} ${p[1]}" stroke="${["#38BDF8","#F59E0B","#22C55E","#EC4899","#7C3AED","#F97316"][i]}" stroke-width="6" fill="none" stroke-linecap="round" opacity=".75"/>`).join("") + mObj("brain", 160, 118, 112) + P.map((p,i) => mPill(p[0], p[1], H(i) || L[i], 92)).join(""); }
    case "eduinfo": return `<rect x="18" y="14" width="284" height="212" rx="14" fill="#FFFFFF"/><g stroke="#BFDBFE" stroke-width="2"><path d="M18 52 L302 52 M18 88 L302 88 M18 124 L302 124 M18 160 L302 160 M18 196 L302 196"/></g><path d="M116 196 L116 126 C116 76 146 42 184 42 C220 42 244 72 240 108 L252 124 L240 130 C244 152 232 168 214 172 L214 196Z" fill="none" stroke="#475569" stroke-width="4"/>${mObj("brain", 178, 104, 78)}<g stroke="#2563EB" stroke-width="3"><path d="M140 70 L66 44"/><path d="M214 66 L262 40"/><path d="M228 116 L282 112"/><path d="M140 140 L66 164"/><path d="M178 150 L178 196"/></g>${mPill(56, 40, H(0) || "Learn", 76)}${mPill(270, 36, H(1) || "Idea", 76)}${mPill(282, 112, H(2) || "Create", 80)}${mPill(56, 172, H(3) || "Search", 80)}${mPill(178, 212, H(4) || "Plan", 76)}${mObj("pencil", 44, 206, 42)}${mObj("book", 282, 196, 42)}`;
    case "criteria": return `<rect x="10" y="98" width="72" height="44" rx="12" fill="${G("purple")}"/>${mLabel(46, 126, H(0) || "Check", 13)}` + [0,1,2].map(i => `<path d="M82 120 C116 ${52+i*68}, 124 ${52+i*68}, 148 ${52+i*68}" stroke="#7C3AED" stroke-width="3" fill="none"/><rect x="148" y="${30+i*68}" width="92" height="44" rx="10" fill="${G(["blue","gold","green"][i])}"/>` + mLabel(194, 57+i*68, H(i+1) || ["Clear","Correct","Useful"][i], 12) + `<path d="M240 ${52+i*68} L262 ${52+i*68}" stroke="#334155" stroke-width="3"/>` + mObj("check", 282, 52+i*68, 36)).join("");
    case "mapping": return [0,1,2,3].map(i => `<circle cx="70" cy="${48+i*48}" r="13" fill="#22C55E"/><circle cx="250" cy="${48+i*48}" r="13" fill="#38BDF8"/>`).join("") + [[0,0],[0,1],[1,1],[1,2],[2,0],[2,3],[3,2],[3,3]].map(e => `<line x1="83" y1="${48+e[0]*48}" x2="237" y2="${48+e[1]*48}" stroke="#64748B" stroke-width="2" opacity=".65"/>`).join("") + mObj("gear", 160, 120, 52) + mPill(70, 222, H(0) || "Words", 84) + mPill(250, 222, H(1) || "Images", 84) + mPill(160, 24, H(2) || "Map", 76);
    case "mindmap": { const P = [[58,52],[262,52],[48,132],[272,132],[84,202],[236,202]].slice(0, Math.max(1, Math.min(6, cards.length - 1))); return P.map((p,i) => `<path d="M160 120 C${(160+p[0])/2} ${p[1]}, ${p[0]} ${p[1]}, ${p[0]} ${p[1]}" stroke="${["#38BDF8","#F59E0B","#22C55E","#EC4899","#7C3AED","#F97316"][i]}" stroke-width="5" fill="none" stroke-linecap="round"/>`).join("") + `<ellipse cx="160" cy="120" rx="58" ry="34" fill="${G("purple")}"/>${mLabel(160, 126, H(0) || "Idea", 14)}` + P.map((p,i) => mObj(V(i+1), p[0], p[1], 40) + mPill(p[0], p[1] + 32, H(i+1) || "Point", 82)).join(""); }
    case "iconmap": { const P = [[160,38],[238,76],[238,164],[160,202],[82,164],[82,76]]; return `<circle cx="160" cy="120" r="86" fill="none" stroke="#38BDF8" stroke-width="3" stroke-dasharray="7 6"/>` + mObj("brain", 160, 120, 82) + P.map((p,i) => mObj(V(i), p[0], p[1], 44) + mPill(p[0], p[1] + 34, H(i) || "Icon", 78)).join(""); }
    case "sketchnote": return `<path d="M54 18 L266 18 L278 44 L42 44Z" fill="#FDE68A"/><path d="M54 18 L42 44 L58 40 M266 18 L278 44 L262 40" stroke="#F59E0B" stroke-width="3" fill="none"/>${mLabel(160, 38, H(0) || "Summary", 15)}${mObj("behavior", 160, 128, 86)}${mObj("thought", 232, 82, 52)}${mObj("gear", 58, 92, 46)}${mObj("target", 262, 154, 46)}${mObj("book", 62, 178, 48)}<path d="M88 104 C116 96 128 108 140 118 M190 118 C214 124 228 136 240 146 M92 164 C116 154 132 148 144 140" stroke="#EF4444" stroke-width="3" fill="none" stroke-dasharray="5 4"/>${mPill(160, 214, H(1) || "Remember", 104)}`;
    case "abstractinfo": return `<circle cx="110" cy="104" r="72" fill="${G("blue")}" opacity=".55"/><circle cx="206" cy="96" r="62" fill="${G("pink")}" opacity=".5"/><circle cx="160" cy="158" r="58" fill="${G("gold")}" opacity=".5"/><g stroke="#334155" stroke-width="2" opacity=".55"><path d="M58 58 L160 120 L262 58 M58 190 L160 120 L262 190 M160 34 L160 120"/></g>` + [[58,58],[262,58],[58,190],[262,190],[160,34]].map((p,i) => `<circle cx="${p[0]}" cy="${p[1]}" r="10" fill="#FFFFFF" stroke="#334155" stroke-width="3"/>` + mPill(p[0], p[1] + 26, H(i) || "Info", 76)).join("") + mObj("spark", 160, 120, 58);
    case "datacharts": return `<rect x="14" y="18" width="292" height="204" rx="16" fill="#FFFFFF"/><rect x="28" y="34" width="128" height="86" rx="10" fill="#EFF6FF"/><g fill="#38BDF8"><rect class="m-grow" x="44" y="84" width="18" height="28"/><rect class="m-grow" style="animation-delay:.25s" x="72" y="64" width="18" height="48" fill="#22C55E"/><rect class="m-grow" style="animation-delay:.5s" x="100" y="48" width="18" height="64" fill="#F59E0B"/></g><path d="M34 112 L150 112" stroke="#64748B" stroke-width="3"/><circle cx="226" cy="76" r="34" fill="#FDE68A"/><path d="M226 76 L226 42 A34 34 0 0 1 256 92Z" fill="#38BDF8"/><path d="M226 76 L256 92 A34 34 0 0 1 204 104Z" fill="#EC4899"/><rect x="28" y="136" width="264" height="62" rx="10" fill="#ECFDF5"/><path class="m-draw" d="M40 184 L96 160 L150 170 L210 142 L282 150" stroke="#16A34A" stroke-width="5" fill="none" stroke-linecap="round"/>${mPill(92, 132, H(0) || "Bars", 76)}${mPill(226, 132, H(1) || "Parts", 76)}${mPill(160, 214, H(2) || "Trend", 84)}`;

    case "pencilsketch": return paper(`${plabel(160, 38, H(0) || "Chudu", 150)}<circle class="m-draw" cx="160" cy="126" r="58" fill="#FFFFFF" opacity=".55"/><circle cx="160" cy="126" r="58" stroke-dasharray="7 6" opacity=".55"/>${hatch(112, 158, 96, 5)}${mObj(V(1), 160, 126, 82)}<path class="m-draw" d="M104 96 C76 82 62 70 52 58 M216 96 C244 82 258 70 268 58 M104 158 C78 172 64 184 54 196 M216 158 C242 172 256 184 266 196" stroke="#475569"/>${mObj(V(2), 52, 58, 42)}${plabel(52, 92, H(2) || "Point", 76)}${mObj(V(3), 268, 58, 42)}${plabel(268, 92, H(3) || "Point", 76)}${mObj(V(4), 54, 196, 42)}${plabel(54, 226, H(4) || "Point", 76)}${mObj(V(5), 266, 196, 42)}${plabel(266, 226, H(5) || "Point", 76)}${plabel(160, 218, H(1) || "Gurthu pettuko", 150)}<path d="M34 214 C54 206 72 214 92 206" stroke="#64748B" opacity=".5"/><path d="M226 34 l3 8 8 1 -6 5 2 8 -7-5 -7 5 2-8 -6-5 8-1Z" fill="#FDE68A" stroke="#B45309"/>`);
    case "timelinepath": return `${arrow("M24 150 C78 104 116 168 160 140 C204 112 238 150 296 92", "#2563EB", 5)}${nodes([[42,150],[104,104],[160,140],[216,92],[278,128]], 42, 34)}${mObj("clock", 160, 54, 54)}${mPill(160, 214, H(5) || "Time", 92)}`;
    case "cycle": return `<circle class="m-spin" cx="160" cy="118" r="80" fill="none" stroke="#0EA5E9" stroke-width="4" stroke-dasharray="12 8" opacity=".65"/>${arrow("M228 58 C246 70 252 86 250 102", "#EF4444", 5)}${nodes([[160,42],[238,118],[160,196],[82,118]], 50, 36)}${mObj(V(4), 160, 118, 58)}`;
    case "pyramid": return [0,1,2,3].map(i => `<path d="M${160-34-i*28} ${196-i*42} L${160+34+i*28} ${196-i*42} L${160+18+i*20} ${154-i*42} L${160-18-i*20} ${154-i*42}Z" fill="${C[i]}" opacity=".88"/>` + mLabel(160, 184-i*42, H(3-i) || ["Base","Next","Strong","Top"][i], 12)).join("") + `${mObj("star", 160, 34, 42)}`;
    case "venn": return `<circle cx="118" cy="112" r="66" fill="#38BDF8" opacity=".55"/><circle cx="202" cy="112" r="66" fill="#F59E0B" opacity=".55"/><circle cx="160" cy="158" r="62" fill="#22C55E" opacity=".45"/>${mObj(V(0), 104, 104, 46)}${mObj(V(1), 216, 104, 46)}${mObj(V(2), 160, 160, 46)}${mPill(160, 120, H(3) || "Common", 92)}${mPill(160, 222, H(4) || "Same point", 104)}`;
    case "quadrant": return `<rect x="36" y="28" width="248" height="176" rx="16" fill="#FFFFFF" opacity=".72"/><path d="M160 28 L160 204 M36 116 L284 116" stroke="#334155" stroke-width="4"/>${nodes([[84,72],[236,72],[84,168],[236,168]], 46, 34)}${mObj("target", 160, 116, 42)}`;
    case "funnel": return `<path d="M54 34 L266 34 L190 118 L190 190 L130 190 L130 118Z" fill="#BAE6FD" stroke="#0284C7" stroke-width="4"/><path d="M74 66 L246 66 M102 96 L218 96" stroke="#0284C7" stroke-width="3" opacity=".55"/>${nodes([[160,48],[160,96],[160,140],[160,190]], 38, 28)}<circle r="6" fill="#EF4444"><animateMotion dur="2.2s" repeatCount="indefinite" path="M160 38 L160 196"/></circle>`;
    case "ladder": return `<path d="M118 214 L142 30 M202 214 L178 30" stroke="#B45309" stroke-width="8" stroke-linecap="round"/><path d="M130 176 L190 176 M136 136 L184 136 M142 96 L178 96 M148 56 L172 56" stroke="#F59E0B" stroke-width="7" stroke-linecap="round"/>${mObj("behavior", 160, 104, 62)}${nodes([[160,196],[160,156],[160,116],[160,76],[160,40]], 34, 24)}`;
    case "journeypath": return `${arrow("M28 198 C76 150 104 188 150 142 C196 96 224 128 292 54", "#16A34A", 6)}${nodes([[42,190],[104,140],[160,160],[216,96],[278,58]], 42, 34)}${mObj("map", 160, 54, 52)}`;
    case "comicstrip": return [0,1,2].map(i => `<rect x="${12+i*104}" y="52" width="96" height="118" rx="12" fill="#FFFFFF" stroke="#334155" stroke-width="4"/>` + mObj(V(i), 60+i*104, 104, 58) + `<path d="M${38+i*104} 142 L${82+i*104} 142 L${74+i*104} 156 L${64+i*104} 146 L${46+i*104} 146Z" fill="#DBEAFE"/>` + mLabel(60+i*104, 190, H(i) || "Scene", 11)).join("") + `${mPill(160, 222, H(3) || "Story", 92)}`;
    case "recipesteps": return `<path d="M36 150 L284 150" stroke="#92400E" stroke-width="6" stroke-linecap="round"/>${nodes([[56,82],[128,82],[200,82]], 48, 34)}${arrow("M78 118 C120 142 180 142 244 128", "#EF4444", 4)}<ellipse cx="160" cy="170" rx="72" ry="24" fill="#FDE68A" stroke="#B45309" stroke-width="4"/>${mObj(V(3), 160, 158, 52)}${mPill(160, 214, H(3) || "Ready", 92)}`;
    case "gardengrowth": return `<path d="M14 202 C70 188 116 210 160 198 C204 186 250 208 306 194 L306 240 L14 240Z" fill="#92400E" opacity=".78"/>${mObj("sun", 272, 42, 54)}${mObj("rain", 52, 58, 50)}${nodes([[52,184],[118,160],[184,128],[252,96]], 50, 34)}${arrow("M70 176 C112 150 176 128 238 104", "#16A34A", 4)}`;
    case "buildingblocks": return `${nodes([[160,190],[104,150],[216,150],[160,104],[160,58]], 52, 30)}<path d="M58 214 L262 214" stroke="#334155" stroke-width="5" stroke-linecap="round"/>${mObj("blocks", 160, 128, 70)}`;
    case "gearsmachine": return `<g class="m-spin">${mObj("gear", 86, 118, 82)}</g><g class="m-spin" style="animation-direction:reverse">${mObj("gear", 160, 92, 70)}</g><g class="m-spin">${mObj("gear", 234, 118, 82)}</g>${arrow("M112 160 C150 184 190 184 226 160", "#334155", 4)}${mPill(86, 184, H(0) || "Part", 82)}${mPill(160, 158, H(1) || "Work", 82)}${mPill(234, 184, H(2) || "Result", 82)}${mObj("star", 160, 210, 38)}`;
    case "riverflow": return `<path d="M20 54 C86 74 104 112 160 128 C216 144 238 176 300 204 L300 240 L20 240Z" fill="#38BDF8" opacity=".72"/><path class="m-flowdash" d="M28 70 C92 90 116 120 164 136 C212 152 240 178 292 202" stroke="#FFFFFF" stroke-width="5" fill="none" stroke-linecap="round"/>${nodes([[42,58],[104,104],[160,128],[216,160],[278,196]], 40, 30)}${mObj("fish", 238, 118, 46)}`;
    case "mountainclimb": return `<path d="M12 216 L118 54 L176 132 L224 76 L308 216Z" fill="#64748B"/><path d="M118 54 L142 88 L118 98 L98 84Z" fill="#F8FAFC"/><path d="M224 76 L242 100 L224 106 L210 94Z" fill="#F8FAFC"/>${arrow("M48 196 C86 166 104 178 140 132 C176 88 216 104 268 52", "#FACC15", 5)}${nodes([[48,196],[104,156],[160,124],[216,88],[268,52]], 36, 26)}`;
    case "rocketlaunch": return `<path d="M160 22 C184 52 188 96 176 138 L144 138 C132 96 136 52 160 22Z" fill="#E2E8F0" stroke="#64748B" stroke-width="4"/><circle cx="160" cy="76" r="16" fill="#38BDF8"/><path d="M144 118 L112 160 L144 150 M176 118 L208 160 L176 150" fill="#EF4444"/><path d="M146 150 C154 176 166 176 174 150 C182 184 138 184 146 150Z" fill="#F59E0B"/>${nodes([[160,196],[160,150],[160,104],[160,58]], 34, 24)}${mObj("star", 248, 58, 42)}${mObj("moon", 62, 52, 42)}`;
    case "detectiveboard": return `<rect x="14" y="24" width="292" height="192" rx="14" fill="#FEF3C7" stroke="#92400E" stroke-width="4"/>${nodes([[64,72],[160,58],[256,72],[104,150],[216,150]], 42, 30)}<path d="M64 72 L160 58 L256 72 L216 150 L104 150 L64 72 M160 58 L160 150" stroke="#EF4444" stroke-width="3" fill="none" stroke-dasharray="6 5"/>${mObj("eye", 160, 204, 42)}`;
    case "labexperiment": return `<path d="M70 92 L70 160 C70 184 118 184 118 160 L118 92" fill="#BAE6FD" stroke="#0284C7" stroke-width="4"/><path d="M188 62 L188 150 C188 172 236 172 236 150 L236 62" fill="#FBCFE8" stroke="#DB2777" stroke-width="4"/><g fill="#FFFFFF"><circle class="m-pulse" cx="88" cy="140" r="7"/><circle class="m-pulse" style="animation-delay:.4s" cx="102" cy="122" r="5"/><circle class="m-pulse" style="animation-delay:.8s" cx="212" cy="132" r="6"/></g>${nodes([[64,150],[140,104],[216,150]], 42, 34)}${mObj("chart", 160, 204, 46)}`;
    case "citymap": return `<rect x="18" y="24" width="284" height="192" rx="14" fill="#ECFDF5"/><path d="M18 92 L302 92 M18 160 L302 160 M104 24 L104 216 M216 24 L216 216" stroke="#94A3B8" stroke-width="10" opacity=".55"/>${arrow("M42 196 C92 150 132 170 176 112 C210 68 248 76 282 42", "#EF4444", 5)}${nodes([[56,64],[160,64],[264,64],[56,164],[160,164],[264,164]], 38, 28)}`;
    case "familytree": return `<path d="M160 48 L104 104 M160 48 L216 104 M104 104 L64 176 M104 104 L160 176 M216 104 L160 176 M216 104 L256 176" stroke="#92400E" stroke-width="5" fill="none" stroke-linecap="round"/>${nodes([[160,48],[104,104],[216,104],[64,176],[160,176],[256,176]], 42, 30)}${mObj("tree", 160, 126, 58)}`;
    case "scales": return `<path d="M160 34 L160 176 M70 64 L250 64" stroke="#475569" stroke-width="7" stroke-linecap="round"/><path d="M70 64 L42 112 L98 112Z" fill="none" stroke="#475569" stroke-width="3"/><path d="M250 64 L222 112 L278 112Z" fill="none" stroke="#475569" stroke-width="3"/><path d="M34 112 L106 112 L96 134 L44 134Z" fill="${G("green")}"/><path d="M214 112 L286 112 L276 134 L224 134Z" fill="${G("pink")}"/>${mObj("check", 70, 104, 42)}${mObj("question", 250, 104, 42)}${mPill(70, 164, H(0) || "Good", 82)}${mPill(250, 164, H(1) || "Think", 82)}${mPill(160, 210, H(2) || "Choose", 92)}`;
    case "trafficsignals": return `<rect x="126" y="22" width="68" height="150" rx="18" fill="#1F2937"/><circle class="m-pulse" cx="160" cy="54" r="17" fill="#EF4444"/><circle cx="160" cy="96" r="17" fill="#FACC15"/><circle cx="160" cy="138" r="17" fill="#22C55E"/><path d="M18 202 L302 202" stroke="#334155" stroke-width="6" stroke-linecap="round"/>${mObj("car", 70, 184, 54)}${mPill(70, 84, H(0) || "Stop", 76)}${mPill(160, 196, H(1) || "Wait", 76)}${mPill(250, 84, H(2) || "Go", 76)}`;
    case "treasuremap": return `<rect x="16" y="24" width="288" height="192" rx="18" fill="#FEF3C7" stroke="#B45309" stroke-width="4"/><path class="m-draw" d="M42 190 C86 140 124 176 164 128 C204 80 238 104 274 58" stroke="#B45309" stroke-width="4" fill="none" stroke-dasharray="8 7"/><path d="M262 46 L286 70 M286 46 L262 70" stroke="#EF4444" stroke-width="6" stroke-linecap="round"/>${nodes([[48,190],[104,140],[160,150],[216,96],[272,64]], 38, 28)}${mObj("map", 160, 52, 46)}`;
    case "houserooms": return `<path d="M54 96 L160 28 L266 96" stroke="#B45309" stroke-width="9" fill="none" stroke-linecap="round"/><rect x="70" y="92" width="180" height="124" rx="10" fill="#FFF7ED" stroke="#92400E" stroke-width="4"/><path d="M160 92 L160 216 M70 154 L250 154" stroke="#92400E" stroke-width="4"/>${nodes([[114,122],[206,122],[114,186],[206,186]], 40, 28)}${mObj("house", 160, 62, 44)}`;
    case "bridgebuild": return `<path d="M8 196 C54 178 92 206 138 194 C184 182 224 206 312 188 L312 240 L8 240Z" fill="#38BDF8" opacity=".75"/><path d="M24 150 C96 96 224 96 296 150" stroke="#92400E" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M24 150 L296 150 M84 124 L84 188 M160 108 L160 188 M236 124 L236 188" stroke="#64748B" stroke-width="5"/>${nodes([[48,150],[118,104],[190,104],[262,150]], 38, 28)}${mObj("bridge", 160, 70, 52)}`;
    case "puzzlefit": return [[84,84],[160,84],[236,84],[84,168],[160,168],[236,168]].map((p,i) => `<rect x="${p[0]-34}" y="${p[1]-30}" width="68" height="60" rx="14" fill="${C[i]}" opacity="${i===4?".95":".78"}"/><circle cx="${p[0]}" cy="${p[1]-30}" r="10" fill="${C[i]}"/>` + mObj(V(i), p[0], p[1], 38) + mPill(p[0], p[1]+42, H(i) || "Piece", 76)).join("") + `${mObj("spark", 160, 168, 34)}`;
    case "shieldguard": return `${mObj("shield", 160, 120, 118)}${nodes([[56,64],[264,64],[56,190],[264,190]], 42, 30)}<path d="M82 82 L122 104 M238 82 L198 104 M82 172 L122 140 M238 172 L198 140" stroke="#EF4444" stroke-width="4" stroke-linecap="round"/><path d="M116 98 L128 110 M204 98 L192 110" stroke="#EF4444" stroke-width="4"/>${mPill(160, 214, H(4) || "Safe", 92)}`;
    case "weatherwatch": return `${mObj("sun", 64, 70, 58)}${mObj("cloud", 160, 62, 62)}${mObj("rain", 256, 70, 58)}${arrow("M42 150 C92 126 128 158 176 132 C216 110 248 132 292 116", "#38BDF8", 5)}${nodes([[64,150],[160,160],[256,150]], 40, 30)}${mPill(160, 214, H(3) || "Weather", 96)}`;
    case "sportsplay": return `<rect x="18" y="34" width="284" height="172" rx="18" fill="#22C55E" opacity=".55"/><path d="M160 34 L160 206 M18 120 L302 120" stroke="#FFFFFF" stroke-width="4" opacity=".8"/><circle cx="160" cy="120" r="34" fill="none" stroke="#FFFFFF" stroke-width="4"/>${arrow("M52 160 C104 112 150 150 196 104 C222 78 244 84 268 62", "#FACC15", 5)}${nodes([[52,160],[118,104],[184,140],[252,84]], 40, 30)}<circle r="9" fill="#FFFFFF" stroke="#334155" stroke-width="3"><animateMotion dur="2.4s" repeatCount="indefinite" path="M52 160 C104 112 150 150 196 104 C222 78 244 84 268 62"/></circle>`;
    case "musicrhythm": return `<g stroke="#64748B" stroke-width="3"><path d="M22 78 L298 78 M22 98 L298 98 M22 118 L298 118 M22 138 L298 138 M22 158 L298 158"/></g>${nodes([[52,120],[118,96],[184,128],[252,88]], 42, 32)}<path d="M52 120 L52 78 M118 96 L118 58 M184 128 L184 84 M252 88 L252 50" stroke="#334155" stroke-width="4"/><path d="M52 78 C70 66 96 66 118 58 M184 84 C204 70 230 64 252 50" stroke="#EC4899" stroke-width="5" fill="none"/>${mPill(160, 202, H(4) || "Beat", 84)}`;
    case "filmscenes": return `<rect x="12" y="46" width="296" height="132" rx="14" fill="#1F2937"/><g fill="#F8FAFC"><rect x="24" y="58" width="18" height="12"/><rect x="24" y="154" width="18" height="12"/><rect x="278" y="58" width="18" height="12"/><rect x="278" y="154" width="18" height="12"/></g>${[0,1,2].map(i => `<rect x="${52+i*76}" y="64" width="64" height="96" rx="8" fill="#FFFFFF"/>` + mObj(V(i), 84+i*76, 104, 48) + mLabel(84+i*76, 148, H(i) || "Scene", 10)).join("")}${mPill(160, 206, H(3) || "Film", 84)}`;
    default: return "";
  }
}
/* v136 lecture room: chat shows a compact lecture card; tapping it
   opens the full-screen lecture room where the sketchnote board
   draws live, the voice-over narrates each step, and the exact
   part being explained stays highlighted in sync. */
function boardSteps(v) {
  const cards = (v && v.cards || []).filter(c => c && (c.line || c.head));
  const details = (v && v.details || []).filter(c => c && (c.line || c.head));
  return cards.concat(details.map(d => ({ ...d, detail: true })));
}
function boardNarrationText(step, i = 0, total = 0) {
  const head = String(step.head || "").trim();
  const line = String(step.line || "").trim();
  const te = /undhi|chesthundhi|avthundhi|chudu|telusukovali|gurthu|artham|kotha|daily|main points/i.test(line + " " + head) || (typeof S !== "undefined" && String(S.lang || "").startsWith("te"));
  const core = head ? `${head}... ${line}` : line;
  if (step.detail) return te ? `Inka okka point... ${core}.` : `One more point... ${core}.`;
  if (i === 0) return te ? `Chudu... ${core}.` : `Look here... ${core}.`;
  if (total && i === total - 1) return te ? `Anthe... ${core}. Gurthu pettuko.` : `So remember this... ${core}.`;
  return te ? `Ippudu ikkada chudu... ${core}.` : `Now watch this part... ${core}.`;
}
function boardFocusPos(model, i) {
  const P = {
    iceberg: [[160, 58, 62, 46], [160, 150, 62, 54], [160, 192, 46, 32], [104, 126, 42, 32], [216, 126, 42, 32]],
    balance: [[54, 98, 46, 38], [266, 98, 46, 38], [160, 116, 34, 32], [54, 98, 46, 38], [266, 98, 46, 38]],
    pipeline: [[53, 116, 50, 46], [160, 116, 50, 54], [267, 116, 50, 46], [160, 116, 124, 22], [267, 116, 50, 46]],
    loop: [[160, 40, 38, 34], [238, 118, 38, 34], [160, 196, 38, 34], [82, 118, 38, 34]],
    triangle: [[160, 58, 52, 36], [160, 120, 66, 38], [160, 190, 82, 38]],
    neural: [[70, 120, 42, 86], [250, 120, 42, 42]],
    graph: [[170, 120, 120, 90]],
    tree: [[160, 40, 34, 30], [84, 120, 34, 30], [236, 120, 34, 30]],
    flowchart: [[160, 34, 58, 28], [52, 170, 48, 30], [268, 170, 48, 30]],
    dataflow: [[64, 116, 44, 44], [160, 116, 46, 40], [256, 116, 44, 44]],
    network: [[160, 116, 36, 36], [60, 50, 28, 28], [260, 50, 28, 28], [60, 186, 28, 28], [260, 186, 28, 28]],
    storyboard: [[60, 102, 54, 62], [164, 102, 54, 62], [268, 102, 54, 62]],
    interactive: [[48, 100, 38, 38], [124, 100, 38, 38], [200, 100, 38, 38], [276, 100, 38, 38]],
    framework: [[56, 122, 52, 78], [160, 122, 52, 78], [264, 122, 52, 78], [160, 222, 58, 20]],
    mathreps: [[160, 36, 46, 34], [252, 92, 46, 34], [216, 190, 46, 34], [104, 190, 46, 34], [68, 92, 46, 34], [160, 120, 44, 44]],
    viswheel: [[160, 24, 48, 22], [262, 62, 48, 22], [262, 128, 48, 22], [262, 196, 48, 22], [160, 216, 48, 22], [58, 196, 48, 22], [58, 128, 48, 22], [58, 62, 48, 22]],
    poster: [[160, 120, 130, 104], [58, 52, 34, 34], [208, 40, 34, 34], [160, 200, 110, 24]],
    brainparts: [[52, 48, 48, 24], [268, 34, 48, 24], [282, 104, 52, 24], [282, 184, 52, 24], [54, 158, 48, 24], [186, 112, 74, 62]],
    brainlearn: [[58, 54, 50, 24], [262, 54, 50, 24], [48, 126, 50, 24], [272, 126, 50, 24], [76, 198, 50, 24], [244, 198, 50, 24], [160, 118, 62, 62]],
    eduinfo: [[56, 40, 44, 24], [270, 36, 44, 24], [282, 112, 44, 24], [56, 172, 44, 24], [178, 212, 44, 24], [178, 104, 58, 58]],
    criteria: [[46, 120, 42, 28], [194, 52, 52, 28], [194, 120, 52, 28], [194, 188, 52, 28], [282, 120, 30, 30]],
    mapping: [[70, 120, 34, 86], [250, 120, 34, 86], [160, 120, 40, 40], [160, 24, 44, 22]],
    mindmap: [[160, 120, 62, 40], [58, 52, 44, 34], [262, 52, 44, 34], [48, 132, 44, 34], [272, 132, 44, 34], [84, 202, 44, 34], [236, 202, 44, 34]],
    iconmap: [[160, 38, 42, 34], [238, 76, 42, 34], [238, 164, 42, 34], [160, 202, 42, 34], [82, 164, 42, 34], [82, 76, 42, 34], [160, 120, 50, 50]],
    sketchnote: [[160, 32, 112, 24], [160, 128, 52, 52], [58, 92, 34, 34], [262, 154, 34, 34], [62, 178, 34, 34], [160, 214, 58, 22]],
    abstractinfo: [[58, 58, 42, 30], [262, 58, 42, 30], [58, 190, 42, 30], [262, 190, 42, 30], [160, 34, 42, 30], [160, 120, 44, 44]],
    datacharts: [[92, 76, 68, 48], [226, 76, 42, 42], [160, 168, 132, 36], [160, 214, 48, 22]],
    pencilsketch: [[160, 38, 76, 24], [160, 126, 62, 62], [52, 58, 42, 34], [268, 58, 42, 34], [54, 196, 42, 34], [266, 196, 42, 34], [266, 196, 42, 34], [54, 196, 42, 34]],
    timelinepath: [[42, 150, 42, 34], [104, 104, 42, 34], [160, 140, 42, 34], [216, 92, 42, 34], [278, 128, 42, 34], [160, 214, 48, 22]],
    cycle: [[160, 42, 42, 34], [238, 118, 42, 34], [160, 196, 42, 34], [82, 118, 42, 34], [160, 118, 44, 44]],
    pyramid: [[160, 52, 42, 30], [160, 104, 56, 32], [160, 156, 70, 32], [160, 204, 84, 30]],
    venn: [[104, 104, 48, 42], [216, 104, 48, 42], [160, 160, 48, 42], [160, 120, 42, 34], [160, 222, 52, 22]],
    quadrant: [[84, 72, 48, 38], [236, 72, 48, 38], [84, 168, 48, 38], [236, 168, 48, 38], [160, 120, 36, 36]],
    funnel: [[160, 48, 52, 28], [160, 96, 44, 28], [160, 140, 36, 28], [160, 190, 36, 28]],
    ladder: [[160, 196, 42, 28], [160, 156, 42, 28], [160, 116, 42, 28], [160, 76, 42, 28], [160, 40, 42, 28]],
    journeypath: [[42, 190, 42, 34], [104, 140, 42, 34], [160, 160, 42, 34], [216, 96, 42, 34], [278, 58, 42, 34]],
    comicstrip: [[56, 104, 48, 58], [160, 104, 48, 58], [264, 104, 48, 58], [160, 222, 48, 22]],
    recipesteps: [[56, 82, 44, 38], [128, 82, 44, 38], [200, 82, 44, 38], [160, 170, 58, 34], [160, 214, 48, 22]],
    gardengrowth: [[52, 184, 44, 38], [118, 160, 44, 38], [184, 128, 44, 38], [252, 96, 44, 38], [160, 214, 48, 22]],
    buildingblocks: [[160, 190, 48, 34], [104, 150, 44, 34], [216, 150, 44, 34], [160, 104, 44, 34], [160, 58, 44, 34]],
    gearsmachine: [[86, 118, 46, 46], [160, 92, 42, 42], [234, 118, 46, 46], [160, 210, 34, 30]],
    riverflow: [[42, 58, 40, 32], [104, 104, 40, 32], [160, 128, 40, 32], [216, 160, 40, 32], [278, 196, 40, 32]],
    mountainclimb: [[48, 196, 38, 30], [104, 156, 38, 30], [160, 124, 38, 30], [216, 88, 38, 30], [268, 52, 38, 30]],
    rocketlaunch: [[160, 196, 38, 28], [160, 150, 38, 28], [160, 104, 38, 28], [160, 58, 38, 28], [248, 58, 34, 30]],
    detectiveboard: [[64, 72, 42, 34], [160, 58, 42, 34], [256, 72, 42, 34], [104, 150, 42, 34], [216, 150, 42, 34], [160, 204, 38, 30]],
    labexperiment: [[64, 150, 42, 38], [140, 104, 42, 38], [216, 150, 42, 38], [160, 204, 40, 32]],
    citymap: [[56, 64, 42, 34], [160, 64, 42, 34], [264, 64, 42, 34], [56, 164, 42, 34], [160, 164, 42, 34], [264, 164, 42, 34]],
    familytree: [[160, 48, 42, 34], [104, 104, 42, 34], [216, 104, 42, 34], [64, 176, 42, 34], [160, 176, 42, 34], [256, 176, 42, 34]],
    scales: [[70, 104, 44, 38], [250, 104, 44, 38], [160, 150, 44, 38], [160, 210, 48, 22]],
    trafficsignals: [[70, 84, 42, 34], [160, 96, 36, 58], [250, 84, 42, 34], [160, 196, 42, 28]],
    treasuremap: [[48, 190, 40, 32], [104, 140, 40, 32], [160, 150, 40, 32], [216, 96, 40, 32], [272, 64, 40, 32]],
    houserooms: [[114, 122, 44, 34], [206, 122, 44, 34], [114, 186, 44, 34], [206, 186, 44, 34], [160, 62, 38, 30]],
    bridgebuild: [[48, 150, 40, 32], [118, 104, 40, 32], [190, 104, 40, 32], [262, 150, 40, 32], [160, 70, 42, 34]],
    puzzlefit: [[84, 84, 42, 36], [160, 84, 42, 36], [236, 84, 42, 36], [84, 168, 42, 36], [160, 168, 42, 36], [236, 168, 42, 36]],
    shieldguard: [[160, 120, 58, 58], [56, 64, 42, 34], [264, 64, 42, 34], [56, 190, 42, 34], [264, 190, 42, 34]],
    weatherwatch: [[64, 70, 44, 38], [160, 62, 44, 38], [256, 70, 44, 38], [160, 160, 44, 34], [160, 214, 48, 22]],
    sportsplay: [[52, 160, 42, 34], [118, 104, 42, 34], [184, 140, 42, 34], [252, 84, 42, 34], [160, 204, 48, 22]],
    musicrhythm: [[52, 120, 42, 36], [118, 96, 42, 36], [184, 128, 42, 36], [252, 88, 42, 36], [160, 202, 44, 24]],
    filmscenes: [[84, 104, 40, 52], [160, 104, 40, 52], [236, 104, 40, 52], [160, 206, 44, 22]]
  };
  const a = P[model] || [];
  const p = a[i] || a[a.length - 1] || [52 + (i % 3) * 108, 70 + Math.floor(i / 3) * 92, 48, 40];
  /* v140 tall board: scene group sits at translate(0 110) scale(1 1.35) */
  return [p[0], Math.round(110 + p[1] * 1.35), p[2], Math.round(p[3] * 1.35)];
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
    const p = steps[idx].liveExtra ? [160, 408, 54, 42] : boardFocusPos(v.model || v.style || "", idx);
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
  const now = board.querySelector(".b-now");
  if (now) now.textContent = `${idx + 1}/${steps.length} · ${steps[idx].head ? steps[idx].head + " — " : ""}${steps[idx].line || ""}`;
}
let activeBoard = null;
function boardState(board) {
  if (!board._bv) board._bv = { playing: false, paused: false, token: 0, index: 0, manual: false, finished: false, tour: null, timer: null, audio: null, ctx: null, src: null, mode: "", houseCache: {}, focusPos: null };
  return board._bv;
}
function boardSetVoiceUI(board) {
  const st = boardState(board);
  const b = board.querySelector(".b-voicebtn");
  if (b) b.textContent = st.playing ? (st.paused ? "Resume" : "Pause") : (st.finished ? "Replay voice" : "Play voice");
  const s = board.querySelector(".b-vstatus");
  if (s) s.textContent = st.playing ? (st.paused ? "Voice pause ayindhi" : "Voice play avthundhi") : (st.finished ? "Voice ayipoyindhi" : "Voice ready");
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
    let v = null;
    for (const l of want) { v = list.find(x => x.lang.replace("_", "-") === l); if (v) break; }
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = isTe ? "te-IN" : isHi ? "hi-IN" : srLang();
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
  const text = boardNarrationText(step, index, total);
  const pick2 = { ...pick, rate: Math.max(.82, Math.min(1.08, (pick.rate || 1) * (index === 0 ? .96 : 1))), pitch: (pick.pitch || 1) * (index % 2 ? 1.02 : .99), kokoroPitch: (pick.kokoroPitch || 1) * (index % 2 ? 1.01 : .99) };
  if (pick.engine === "kokoro" && typeof kokoroSpeak === "function") {
    try { return await boardSpeakKokoro(board, text, token, pick2); }
    catch { announceVoiceFail("voiceLoadFail"); }
  }
  return boardSpeakSystem(board, text, token, pick2);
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
  const r = await api("voice/speak", { method: "POST", json: { text, voice: "house" } }).catch(() => null);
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
    catch { speak.last = { engine: "house-down", label: "" }; announceVoiceFail("voiceHouseDown"); return false; }
    if (!url || st.token !== token || !st.playing) return false;
    if (!(await boardWaitPaused(board, token))) return false;
    const ok = await boardPlayHouseChunk(board, v, chunk, url, token);
    if (!ok) return false;
  }
  return true;
}
async function boardPlaySteps(board, v, token, pick) {
  const st = boardState(board);
  const steps = boardSteps(v);
  const start = st.manual ? st.index : 0;
  for (let i = start; i < steps.length; i++) {
    if (st.token !== token || !st.playing) return false;
    st.index = i; setBoardFocus(board, v, i);
    const ok = await boardSpeakStep(board, steps[i], token, pick, i, steps.length);
    if (st.token !== token || !st.playing) return false;
    if (!ok) return false;
    await new Promise(r => setTimeout(r, i === 0 ? 260 : i === steps.length - 1 ? 320 : 190));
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
  const M = [["sun", /sun|surya|sunlight|velugu/], ["leaf", /leaf|aaku/], ["water", /water|neeru|river|sea/], ["cloud", /cloud|megha/], ["rain", /rain|varsham/], ["food", /food|aaharam|apple|fruit/], ["air", /oxygen|air|gaali|wind/], ["cat", /\bcat\b|pilli/], ["dog", /\bdog\b|kukka/], ["fire", /fire|flame|burn/], ["earth", /earth|bhoomi|world/], ["moon", /moon|chandrudu/], ["star", /star|nakshatram/], ["heart", /heart|love/], ["brain", /brain|medadu|mind/], ["book", /book|pustakam|read|study/], ["clock", /clock|time|samayam/], ["flower", /flower|puvvu/], ["stem", /stem|kandam/], ["root", /root|verlu/], ["seed", /seed|vithanam/], ["sprout", /sprout|molaka/], ["fish", /fish|chepa/], ["tree", /tree|chettu/], ["house", /house|home|illu/], ["car", /car|vehicle/], ["phone", /phone|mobile/], ["computer", /computer|app|software/], ["robot", /robot/], ["eye", /eye|chudu/], ["chart", /chart|graph/], ["target", /target|goal/], ["gear", /gear|machine/], ["battery", /battery|energy|power/], ["shield", /shield|safe|protect/], ["key", /\bkey\b/], ["lock", /lock/], ["map", /map|route|path/], ["bridge", /bridge/], ["ladder", /ladder/], ["pyramid", /pyramid/], ["mountain", /mountain|konda/], ["bird", /bird|pakshi/], ["snow", /snow|ice/], ["idea", /idea/], ["question", /question|doubt/], ["check", /check|correct/], ["number", /number|count/], ["scale", /scale|balance|taraju/], ["magnet", /magnet/], ["plant", /plant|mokka/], ["vapour", /vapour|vapor|steam/], ["iceberg", /iceberg/], ["thought", /thought|alochana/], ["emotion", /emotion|feeling/], ["behavior", /behavior|behaviour/], ["cue", /cue|signal/], ["reward", /reward|prize/], ["data", /data|input/], ["result", /result|output|answer/], ["weight", /weight|heavy/], ["blocks", /blocks/], ["speech", /speech|words/], ["pencil", /pencil/]];
  for (const [k, r] of M) if (r.test(s)) return k;
  return "";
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
      const d = await api("chat", { method: "POST", json: { text: `${v.title || ""} ${ask} explain cheyu visual ga`, lang: S.lang } });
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
function buildModelBoard(v) {
  const board = document.createElement("div"); board.className = "board";
  board._v = v;
  boardChrome(board, v.title || "");
  const uid = "b" + (++boardSeq);
  const sc = document.createElement("div"); sc.className = "b-scene";
  sc.innerHTML = `<svg class="b-svg" viewBox="0 0 320 560" role="img" aria-label="${mEsc(v.title || "visual")}">${mDefs(uid)}${mBackdrop(uid)}${mDeepExtras(v)}<g transform="translate(0 110) scale(1 1.35)">${mScene(v.model, v.cards || [], uid)}</g>${mUserDraws(v)}<g class="m-focusring" transform="translate(160 194)"><g class="m-ringpulse"><ellipse class="m-ring2" rx="58" ry="44"/><ellipse class="m-ring" rx="58" ry="44"/><path class="m-pointer" d="M16 14 L30 4 L27 18 L38 18 L22 30Z" fill="#111111" stroke="#111111" stroke-width="2" stroke-linejoin="round"/></g></g></svg>`;
  board.appendChild(sc);
  const labs = document.createElement("div"); labs.className = "b-partlabels";
  (v.cards || []).forEach((c, i) => {
    const r = document.createElement("div"); r.className = "b-part"; r.style.setProperty("--i", i); r.dataset.step = i;
    const num = document.createElement("span"); num.className = "b-num"; num.textContent = i + 1; r.appendChild(num);
    r.insertAdjacentHTML("beforeend", visObject(c.vis || "spark", 34));
    const t = document.createElement("span"); t.textContent = (c.head ? c.head + " — " : "") + c.line; r.appendChild(t);
    labs.appendChild(r);
  });
  board.appendChild(labs);
  boardDetails(board, v);
  boardInitInteractions(board, v);
  return board;
}
function buildBoard(v) {
  if (v.model && !["compare", "parts", "timeline", "flow"].includes(v.model)) return buildModelBoard(v);
  const board = document.createElement("div"); board.className = "board";
  board._v = v;
  boardChrome(board, v.title || "");
  const cards = v.cards || [];
  const cell = (c, i, big) => {
    const d = document.createElement("div"); d.className = "b-cell"; d.style.setProperty("--i", i); d.dataset.step = i;
    const num = document.createElement("span"); num.className = "b-num"; num.textContent = i + 1; d.appendChild(num);
    d.insertAdjacentHTML("beforeend", visObject(c.vis || "spark", big ? 104 : 76));
    if (c.head) { const h = document.createElement("div"); h.className = "b-label"; h.textContent = c.head; d.appendChild(h); }
    if (c.line) { const l = document.createElement("div"); l.className = "b-line"; l.textContent = c.line; d.appendChild(l); }
    return d;
  };
  if (v.style === "compare" && cards.length >= 2) {
    const grid = document.createElement("div"); grid.className = "b-compare";
    const half = Math.ceil(cards.length / 2);
    [cards.slice(0, half), cards.slice(half)].forEach((col, ci) => {
      const cEl = document.createElement("div"); cEl.className = "b-col"; cEl.style.setProperty("--i", ci);
      const hero = document.createElement("div"); hero.className = "b-hero"; hero.dataset.step = ci * half; hero.innerHTML = visObject(col[0].vis || "spark", 96);
      const hl = document.createElement("div"); hl.className = "b-label b-hero-label"; hl.textContent = col[0].head || ""; hero.appendChild(hl); cEl.appendChild(hero);
      col.forEach((c, idx) => {
        const r = document.createElement("div"); r.className = "b-trait"; r.dataset.step = ci * half + idx;
        const num = document.createElement("span"); num.className = "b-num"; num.textContent = ci * half + idx + 1; r.appendChild(num);
        r.insertAdjacentHTML("beforeend", visObject(c.vis || "spark", 30));
        const t = document.createElement("span"); t.textContent = c.line; r.appendChild(t); cEl.appendChild(r);
      });
      grid.appendChild(cEl);
    });
    board.appendChild(grid);
  } else if (v.style === "parts" && cards.length >= 2) {
    const stage = document.createElement("div"); stage.className = "b-parts";
    const center = document.createElement("div"); center.className = "b-center"; center.innerHTML = visObject(/plant|mokka|tree|chettu/i.test(v.title || "") ? "plant" : (cards[0].vis || "plant"), 150); stage.appendChild(center);
    const labs = document.createElement("div"); labs.className = "b-partlabels";
    cards.forEach((c, i) => {
      const r = document.createElement("div"); r.className = "b-part"; r.style.setProperty("--i", i); r.dataset.step = i;
      const num = document.createElement("span"); num.className = "b-num"; num.textContent = i + 1; r.appendChild(num);
      r.insertAdjacentHTML("beforeend", visObject(c.vis || "spark", 34));
      const t = document.createElement("span"); t.textContent = (c.head ? c.head + " — " : "") + c.line; r.appendChild(t);
      labs.appendChild(r);
    });
    stage.appendChild(labs); board.appendChild(stage);
  } else if (v.style === "timeline") {
    const tl = document.createElement("div"); tl.className = "b-timeline";
    cards.forEach((c, i) => { if (i) tl.insertAdjacentHTML("beforeend", boardArrow(i)); tl.appendChild(cell(c, i)); });
    board.appendChild(tl);
  } else {
    if ((v.flow || []).length >= 2) {
      const ribbon = document.createElement("div"); ribbon.className = "b-ribbon";
      v.flow.forEach((f, i) => { if (i) ribbon.insertAdjacentHTML("beforeend", boardArrow(i)); const chip = document.createElement("span"); chip.className = "b-chip"; chip.dataset.chip = f; chip.textContent = f; ribbon.appendChild(chip); });
      board.appendChild(ribbon);
    }
    const flow = document.createElement("div"); flow.className = "b-flow";
    cards.forEach((c, i) => { if (i) flow.insertAdjacentHTML("beforeend", boardArrow(i)); flow.appendChild(cell(c, i)); });
    board.appendChild(flow);
  }
  boardDetails(board, v);
  boardInitInteractions(board, v);
  return board;
}
function lecturePreview(v) {
  const prev = document.createElement("div"); prev.className = "lecture-preview";
  if (v.model && !["compare", "parts", "timeline", "flow"].includes(v.model)) {
    const uid = "c" + (++boardSeq);
    prev.innerHTML = `<svg class="lecture-svg" viewBox="0 0 320 240" aria-hidden="true">${mDefs(uid)}${mBackdrop(uid)}${mScene(v.model, v.cards || [], uid)}</svg>`;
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
  return o;
});
function ensureTabs() { if (chatTabsState) return chatTabsState; const saved = store.get(tabsStoreKey(), null); if (saved && Array.isArray(saved.tabs) && saved.tabs.length) chatTabsState = saved; else { const legacy = store.get("chat", null); const first = { id: "t" + Date.now(), msgs: Array.isArray(legacy) ? legacy : [], ts: Date.now() }; chatTabsState = { activeId: first.id, tabs: [first] }; } persistTabs(); return chatTabsState; }
function persistTabs() { if (chatTabsState) store.set(tabsStoreKey(), chatTabsState); renderTabCount(); }
function activeTab() { const st = ensureTabs(); return st.tabs.find(x => x.id === st.activeId) || st.tabs[0]; }
function renderTabCount() { const st = chatTabsState || store.get(tabsStoreKey(), null); const el = $("#tabCount"); if (el) el.textContent = String(st && st.tabs ? st.tabs.length : 1); }
function saveChat() { const tab = activeTab(); if (!tab) return; tab.msgs = snapshotMsgs(); tab.ts = Date.now(); store.set("chat", tab.msgs); persistTabs(); }
function drawTab(tab) { $("#msgs").innerHTML = ""; if (!tab || !tab.msgs || !tab.msgs.length) return renderEmpty(); tab.msgs.forEach(x => bubble(x.r, x.c, x.vis ? { visual: x.vis } : x.v ? { vid: x.v } : {})); }
function createChatTab() { saveChat(); const st = ensureTabs(); const curTab = activeTab(); st.tabs = st.tabs.filter(x => x === curTab || (x.msgs && x.msgs.length)); if (curTab && !(curTab.msgs && curTab.msgs.length)) { st.activeId = curTab.id; persistTabs(); renderTabCount(); closeTabSwitcher(); if (cur !== "chat") go("chat"); setTimeout(() => $("#input")?.focus(), 60); return; } const tab = { id: "t" + Date.now(), msgs: [], ts: Date.now() }; st.tabs.unshift(tab); st.activeId = tab.id; persistTabs(); setupBoxEl = null; renderEmpty(); renderTabCount(); closeTabSwitcher(); if (cur !== "chat") go("chat"); setTimeout(() => $("#input")?.focus(), 60); } // v51 (F4): untouched empty tabs are discarded, never piled up; "new chat" on an empty tab reuses it
function switchChatTab(id) { const st = ensureTabs(); if (id === st.activeId) { closeTabSwitcher(); return; } saveChat(); st.activeId = id; persistTabs(); setupBoxEl = null; drawTab(activeTab()); closeTabSwitcher(); if (cur !== "chat") go("chat"); }
function closeChatTab(id) { const st = ensureTabs(); const i = st.tabs.findIndex(x => x.id === id); if (i < 0) return; const was = st.activeId === id; st.tabs.splice(i, 1); if (!st.tabs.length) { const tab = { id: "t" + Date.now(), msgs: [], ts: Date.now() }; st.tabs.push(tab); st.activeId = tab.id; } else if (was) st.activeId = st.tabs[Math.min(i, st.tabs.length - 1)].id; persistTabs(); if (was) { setupBoxEl = null; drawTab(activeTab()); } renderTabList(); }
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
  const draw = list => { if (!list.length) return renderEmpty(); $("#msgs").innerHTML = ""; list.forEach(x => bubble(x.r, x.c, x.vis ? { visual: x.vis } : x.v ? { vid: x.v } : {})); };
  if (tab && tab.msgs && tab.msgs.length) { draw(tab.msgs); renderTabCount(); return; }
  /* Only the initial (migrated) tab is seeded from server history — the server
     history is per-user, so seeding every tab would duplicate it everywhere. */
  if (st.tabs.length === 1) {
    try {
      const d = await api("history");
      if (d.ok) { const list = d.messages.filter(m => m.content).map(m => ({ r: m.role, c: m.content.replace(/^\[screenshot\] /, "🖼️ ").replace(/^\[app\] /, "") })); if (list.length) { draw(list); saveChat(); return; } }
    } catch {}
  }
  renderEmpty();
}
let coords = store.get("coords", null);
function getCoords() { return new Promise(res => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition(p => { coords = { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() }; store.set("coords", coords); res(coords); }, () => res(null), { timeout: 8000, maximumAge: 3600000 }); }); }
async function assist(text, edited) {
  const local = localCommand(text); if (local) return { ok: true, local: true, ...local };
  const c = coords && Date.now() - coords.at < 86400000 ? coords : null;
  let d = await api("assist", { method: "POST", json: { text, tz, voiceId: S.voiceId, ...(edited ? { edited: true } : {}), ...(c ? { lat: c.lat, lon: c.lon } : {}) } });
  if (d.need === "location") { const g = await getCoords(); if (g) d = await api("assist", { method: "POST", json: { text, tz, voiceId: S.voiceId, ...(edited ? { edited: true } : {}), lat: g.lat, lon: g.lon } }); }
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
function showChip() {
  const c = $("#attachChip"); if (!c) return;
  const parts = [];
  if (pendingVideo) parts.push("\uD83D\uDCCE " + pendingVideo.name + (pendingVideo.dur ? " · " + pendingVideo.dur : "") + " · " + t("attachChatNote"));
  if (!parts.length) { c.hidden = true; return; }
  $("#attachChipTxt").textContent = parts.join(" \u00b7 "); c.hidden = false;
}
$("#attachChipX").onclick = () => { if (pendingVideo && pendingVideo.url) URL.revokeObjectURL(pendingVideo.url); pendingVideo = null; showChip(); updateBtn(); };
let busy = false;
/* v50 (M3) + v51 (Q1): the composer NEVER eats a message. While a turn is
   in flight, a sent message appears instantly as a PLAIN user bubble and
   waits in sendQueue; when the turn ends, everything queued is sent as
   ONE batched turn (Muse-style combined analysis) — never dropped,
   never answered out of context, and no "busy" rejection ever reaches
   the user. Muse parity (Ajju, v51): NO queue label anywhere — no
   "Queued" tag, no dimming, no queue UI; the batching is invisible. */
const sendQueue = [];
let queueTimer = null;
let lastSentText = "", lastSentAt = 0;
function isDupSend(text) { const now = Date.now(); if (text && text === lastSentText && now - lastSentAt < 4000) return true; lastSentText = text; lastSentAt = now; return false; }
function queueMessage(text) {
  if (isDupSend(text)) return; // v155: a double-tap never sends twice
  const rt = replyTo; replyTo = null; hideReplyBar();
  const bEl = bubble("user", text);
  if (rt) { const q = document.createElement("span"); q.className = "quote-in"; q.textContent = (rt.who === "user" ? "You: " : "Julie: ") + rt.text.slice(0, 140); bEl.prepend(q); }
  sendQueue.push(text);
  $("#input").value = ""; autoGrow(); updateBtn(); saveChat();
  if (!queueTimer) queueTimer = setInterval(() => { if (!busy && sendQueue.length) drainQueue(); if (!sendQueue.length && queueTimer) { clearInterval(queueTimer); queueTimer = null; } }, 1000);
}
async function drainQueue() {
  if (busy || !sendQueue.length) return;
  const batch = sendQueue.splice(0).filter((x, i, a) => x !== a[i - 1]).join("\n");
  await send(batch, { batched: true });
}
async function send(text, opts) {
  text = (text || "").trim();
  if (!text && !pendingVideo) return;
  if (!text && pendingVideo) text = t("attachVideoMsg");
  if (busy && !(opts && opts.batched)) { queueMessage(text); return; }
  if (!(opts && opts.batched) && isDupSend(text)) return; // v155: duplicate-send guard
  busy = true; const rt = replyTo; replyTo = null; hideReplyBar(); const pv = pendingVideo; const editEl = editingEl; let bEl; if (editEl && !pv) { bEl = editEl; bEl.dataset.text = text; const sp = bEl.querySelector(".msg-text"); if (sp) sp.innerHTML = linkify(text); } else bEl = bubble("user", text, pv ? { vid: pv } : {}); // v153: an edit REPLACES the original message, never adds a second copy if (rt) { const q = document.createElement("span"); q.className = "quote-in"; q.textContent = (rt.who === "user" ? "You: " : "Julie: ") + rt.text.slice(0, 140); bEl.prepend(q); } $("#input").value = ""; autoGrow(); updateBtn(); typing(true);
  // v153: the replaced bubble carries the edited mark once.
  if (editEl) { if (!editEl.querySelector(".edited-tag")) { const tg = document.createElement("span"); tg.className = "edited-tag"; tg.textContent = " · edited"; editEl.appendChild(tg); } editingEl = null; }
  let serverText = text;
  if (rt) serverText += `\n(Replying to ${rt.who === "user" ? "my own" : "Julie's"} earlier message: "${rt.text.slice(0, 200)}")`;
  if (pendingVideo) serverText += `\n[[EDITVIDEO: ${pendingVideo.job}]]`;
  pendingVideo = null; showChip();
  try {
    const d = await assist(serverText, !!editEl);
    let reply = String(d.reply || "");
    reply = reply.replace(/\[\[TEMPLATES\]\]/g, "").trim();
    if (!d.ok && !reply) { typing(false); bubble("bot", d.error || t("netErr")); }
    else { const p = await runAction(d.action, true); typing(false); bubble("bot", reply + (p.say ? "\n" + p.say : ""), { buttons: p.buttons, ...(d.image ? { img: d.image } : {}), ...(d.visual ? { visual: d.visual } : {}) }); if (S.vf && d.visual) speak((d.visual.title || "Visual lecture") + " lecture ready. Card tap cheyu."); else if (S.vf) speak(reply + (p.say ? " " + p.say : "")); if (d.video_started) { toast(t("started")); if (d.video_num != null && d.video_job) pollChatVideo(d.video_num, d.video_job); } if (d.browse_started) pollSetup(); }
  } catch (e) { typing(false); if (e.message !== "login") { bubble("sys", e.message === "net" ? errText(e) : t("netErr")); checkSetupPrompt(true); /* R48 item 5: chat failed + setup still needed -> offer setup again, not a dead-end */ } }
  busy = false; saveChat();
  if (sendQueue.length) drainQueue(); // v50 (M3): batched follow-up turn
}
/* R42: in-chat video delivery, Hark-style — when a video starts, poll History
   until it is done, then drop the finished video right into this chat. */
let chatPoll = null;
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
  let tries = 0, fails = 0, tickBusy = false, stopped = false;
  const stop = () => { stopped = true; if (chatPoll) clearTimeout(chatPoll); chatPoll = null; };
  const tick = async () => {
    if (stopped || tickBusy) return; tickBusy = true;
    try { await tickBody(); } finally { tickBusy = false; }
    // v156: exponential backoff on failures; hard stop after 5 server-side
    // failures instead of polling a quota-dead server every 10s forever.
    if (!stopped) chatPoll = setTimeout(tick, Math.min(10000 * Math.pow(2, fails), 300000));
  };
  const tickBody = async () => {
    if (++tries > 90) { stop(); return; }
    let v = null;
    try { const d = await api("videos"); v = (d.videos || []).find(x => x.job === job || x.n === num); fails = 0; }
    catch (e) { fails++; if ((e.kind === "server" || e.kind === "serverLimit") && fails >= 5) stop(); return; }
    if (!v) return;
    if (v.state === "failed") { stop(); videoBubbleFail(num); return; }
    if (v.state === "running" || v.state === "queued") { showProgress(num, v); return; }
    if (v.state === "done" && v.has_result) {
      stop(); document.getElementById("prog-" + num)?.remove();
      try {
        const r = await apiFetch("result?job=" + job, { headers: { authorization: "Bearer " + S.token } });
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
let setupPoll = null, setupBoxEl = null, lastPauseSig = "", lastSetupStatus = null;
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
  // v155 (Ajju screenshot): a merely-running setup collapses to one
  // line in chat — the full card with the black browser box sat in
  // the middle of an unrelated video conversation. The full card
  // shows only when a step is paused for the user's one tap.
  const steps0 = Array.isArray(d.steps) ? d.steps : [];
  const paused0 = steps0.some(s => String(s.state || "").toLowerCase() === "paused") || (d.current && String(d.current.state || "").toLowerCase() === "paused");
  const browseActive0 = d.browse && d.browse.active;
  if (!paused0 && !browseActive0 && d.state !== "done" && d.state !== "failed") {
    if (!setupBoxEl || !document.body.contains(setupBoxEl)) { $("#msgs .empty")?.remove(); setupBoxEl = document.createElement("div"); setupBoxEl.className = "msg bot setup-box"; $("#msgs").appendChild(setupBoxEl); }
    setupBoxEl.innerHTML = `<span class="muted small">${esc(t("setupRunning"))} ${esc(t("setupFeedLine"))}</span>`;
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
  const title = done ? t("setupDone") : failed ? t("setupFailed") : stalled ? t("setupStalled") : pausedStep ? t("setupPaused") : t("setupRunning");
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
  const boxTitle = pausedStep ? (pauseIsEmail ? t("setupHeroWaiting") : t("setupHeroPaused", pausedStep.name || pausedStep.id || "")) : title;
  // v153: a paused setup shows ONLY as its in-chat card — never a permanent hero banner across screens.
  let html = `<b>${esc(boxTitle)}</b>`;
  if (steps) {
    // v88 (N2): ONE-LINE progress summary in chat — the full provider
    // list renders only on the Setup screen (see loadSetupState).
    const doneCount = steps.filter(s => String(s.state || "").toLowerCase() === "done").length;
    if (!done && !failed) html += `<div class="muted small">${esc(t("setupProgress", doneCount, steps.length))}</div>`;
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
      if (pauseIsEmail && (gmailWaiting || gstate === "ok")) line = t("gmailWaitMail");
      else if (pauseIsEmail && gmailError) line = t("gmailReadErr");
      else if (!(pauseIsEmail && gmailNeeds)) line = kind === "sms" || kind === "phone" || kind === "code" ? t("setupPauseSms")
        : kind === "signin" ? t("setupPauseSignin")
        : kind === "captcha" ? t("setupPauseCaptcha")
        : t("setupPauseEmail");
      if (line) html += `<div>${esc(line)}</div>`;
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
    html += `<div class="tc-panel"><b>${esc(t("tcTitle"))}</b><div class="muted small">${esc(t("tcHint"))}</div>` +
      `<img class="tc-img" data-tc-img alt="">` +
      `<div class="keyrow"><input class="keyfield" data-tc-text type="text" autocomplete="off" spellcheck="false" placeholder="${esc(t("tcPh"))}"><button class="act-btn" data-tc-type>${esc(t("tcTypeBtn"))}</button><button class="act-btn alt" data-tc-enter>Enter</button>${TC_KEY_BTNS("tc")}</div></div>`;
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
    `<button class="pill" data-a="live">${esc(t("liveBtn"))}</button>` +
    (pausedStep ? `<button class="pill" data-a="done">${esc(t("setupDidIt"))}</button>` : "") +
    (cur && cur.state === "paused" && !pausedStep ? `<button class="pill" data-a="continue">${esc(t("setupContinue"))}</button>` : "") +
    ((failed || stalled) ? `<button class="pill" data-a="retry">${esc(t("setupRetry"))}</button>` : "") +
    `<button class="pill" data-a="take">${esc(t("setupTake"))}</button>` +
    `<button class="pill" data-a="stop">${esc(t("setupStop"))}</button></div>`;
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
  const gmailBtn = setupBoxEl.querySelector('[data-a="gmail"]');
  if (gmailBtn) gmailBtn.onclick = () => connectLink("google");
  const retry = setupBoxEl.querySelector('[data-a="retry"]');
  if (retry) retry.onclick = () => startOneTapSetup();
  const take = setupBoxEl.querySelector('[data-a="take"]');
  if (take) take.onclick = async () => { const kind = (pausedStep && (pausedStep.kind || pausedStep.pause)) || "signin"; await api("setup/pause", { method: "POST", json: { reason: String(kind).toLowerCase() } }); openLive(true); pollSetup(); };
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
function tcSend(json) { api("setup/tc/input", { method: "POST", json }).catch(() => {}); }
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
function tcWireKeys(box, scope) {
  const q = s => box.querySelector(`[data-${scope}-${s}]`);
  const back = q("back"); if (back) back.onclick = () => tcSend({ type: "key", key: "Backspace" });
  const tab = q("tab"); if (tab) tab.onclick = () => tcSend({ type: "key", key: "Tab" });
  const sup = q("sup"); if (sup) sup.onclick = () => tcSend({ type: "scroll", dy: -600 });
  const sdn = q("sdn"); if (sdn) sdn.onclick = () => tcSend({ type: "scroll", dy: 600 });
}
const TC_KEY_BTNS = scope => `<button class="act-btn alt" data-${scope}-back aria-label="Backspace">⌫</button><button class="act-btn alt" data-${scope}-tab>Tab</button><button class="act-btn alt" data-${scope}-sup aria-label="Scroll up">↑</button><button class="act-btn alt" data-${scope}-sdn aria-label="Scroll down">↓</button>`;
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
      if (d && d.ok && d.active && d.img && im2) im2.src = "data:image/jpeg;base64," + d.img;
    } catch {}
    if (tcPoll) tcPoll = setTimeout(fetchFrame, 800); // v105: 1500 -> 800ms while the control panel is up
  };
  fetchFrame();
}
function tcStop() { if (tcPoll) { clearTimeout(tcPoll); clearInterval(tcPoll); tcPoll = null; } }
function tcBind(box) {
  const img = box.querySelector("[data-tc-img]");
  if (img) img.onclick = e => {
    const p = tcImgPoint(img, e);
    if (!p) return;
    tcSend({ type: "click", x: p.x, y: p.y });
  };
  const inp = box.querySelector("[data-tc-text]");
  if (inp) tcWireTypeBox(inp);
  const typeBtn = box.querySelector("[data-tc-type]");
  if (typeBtn) typeBtn.onclick = () => {
    const v = inp ? inp.value : "";
    if (!v) return;
    if (inp && inp.__tcWired) { tcSend({ type: "key", key: "Enter" }); }
    else tcSend({ type: "type", text: v });
    if (inp) { inp.value = ""; inp.__tcPrev = ""; tcTextKeep = ""; }
  };
  const enterBtn = box.querySelector("[data-tc-enter]");
  if (enterBtn) enterBtn.onclick = () => { tcSend({ type: "key", key: "Enter" }); };
  tcWireKeys(box, "tc");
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
    v.innerHTML = `<div class="lv-head"><b data-lv-status></b><button class="lv-x" data-lv-ext aria-label="Open page externally">↗</button><button class="lv-x" data-lv-close aria-label="Close">✕</button></div>` +
      `<div class="lv-sub" data-lv-step></div>` +
      `<div class="lv-sub muted small" data-lv-url></div>` +
      `<div class="lv-stage"><img data-lv-img alt=""><div class="muted small" data-lv-wait>${esc(t("liveWaiting"))}</div></div>` +
      `<div class="keyrow" data-lv-keys hidden><input class="keyfield" data-lv-text type="text" autocomplete="off" spellcheck="false" placeholder="${esc(t("tcPh"))}"><button class="act-btn" data-lv-type>${esc(t("tcTypeBtn"))}</button><button class="act-btn alt" data-lv-enter>Enter</button>${TC_KEY_BTNS("lv")}</div>` +
      `<div class="lv-mini" data-lv-mini ${S.lvMini ? "" : "hidden"}><input data-lv-mini-text type="text" autocomplete="off" placeholder="${esc(t("lvMiniPh"))}"><button class="lv-mini-send" data-lv-mini-send aria-label="Send">➤</button></div><div class="lv-mini-status" data-lv-mini-status></div>` +
      `<div class="lv-bar"><button class="lv-btn danger" data-lv-stop>${esc(t("setupStop"))}</button><button class="lv-btn primary" data-lv-done>${esc(t("setupDidIt"))}</button><button class="lv-btn" data-lv-take>${esc(t("setupTake"))}</button></div>`;
    document.body.appendChild(v); bindLive(v);
  }
  v.hidden = false; liveCtl = !!control; syncLiveCtl(v); applyLvMini(); /* v54: the mini box always reflects the current pref at open time */ { const st = v.querySelector("[data-lv-status]"); if (st) st.textContent = "Opening\u2026"; }
  // v88 (H3): Muse-style header — status line "Working · <host>" /
  // "Completed · <host>" / "Paused · <host>" (+ "You control" while the
  // user drives) and the runner's current step under it.
  const fetchF = async () => { try { const d = await api("setup/tc"); const im = v.querySelector("[data-lv-img]"); const wt = v.querySelector("[data-lv-wait]"); if (d && d.ok && d.active && d.img && im) { im.src = "data:image/jpeg;base64," + d.img; if (wt) wt.hidden = true; } if (d && d.url) window.__lvUrl = d.url; const st = v.querySelector("[data-lv-status]"); if (st) { const host = String(window.__lvUrl || "").replace(/^https?:\/\//, "").split("/")[0]; const j = window.__lvJob || {}; const word = liveCtl ? "You control" : j.state === "done" ? "Completed" : j.state === "paused" ? "Paused" : (j.state === "failed" || j.state === "stopped") ? "Failed" : "Working"; st.textContent = host ? `${word} · ${host}` : word; } const sp = v.querySelector("[data-lv-step]"); if (sp) sp.textContent = lvStepLine(); const ue = v.querySelector("[data-lv-url]"); if (ue) ue.textContent = window.__lvUrl || ""; } catch {} };
  // v105: self-scheduling poll — 700ms while the user controls (frames
  // now arrive ~3fps runner-side), 1200ms while just watching. Was a
  // flat 1500ms setInterval.
  if (livePoll) { clearTimeout(livePoll); clearInterval(livePoll); livePoll = null; }
  const loop = async () => { await fetchF(); if (!v.hidden) livePoll = setTimeout(loop, liveCtl ? 700 : 1200); };
  loop();
}
function closeLive() { const v = $("#liveView"); if (v) v.hidden = true; if (livePoll) { clearTimeout(livePoll); clearInterval(livePoll); livePoll = null; } }
function syncLiveCtl(v) { const keys = v.querySelector("[data-lv-keys]"); if (keys) keys.hidden = !liveCtl; const tk = v.querySelector("[data-lv-take]"); if (tk) { tk.classList.toggle("on", liveCtl); tk.textContent = liveCtl ? t("handBack") : t("setupTake"); } }
function bindLive(v) {
  const setLvStatus = txt => { const el = v.querySelector("[data-lv-status]"); if (el) el.textContent = txt; };
  v.querySelectorAll(".lv-btn, .lv-x").forEach(b => b.addEventListener("pointerdown", () => { b.classList.add("pressed"); setTimeout(() => b.classList.remove("pressed"), 300); }));
  v.querySelector("[data-lv-close]").onclick = () => { setLvStatus("Closing\u2026"); closeLive(); };
  v.querySelector("[data-lv-ext]").onclick = () => { setLvStatus("Opening\u2026"); if (window.__lvUrl) window.open(window.__lvUrl, "_blank"); };
  v.querySelector("[data-lv-stop]").onclick = async () => { setLvStatus("Stopping\u2026"); await api("setup/stop", { method: "POST", json: {} }).catch(() => {}); closeLive(); pollSetup(); };
  v.querySelector("[data-lv-done]").onclick = async () => { setLvStatus("Continuing\u2026"); await api("setup/continue", { method: "POST", json: {} }).catch(() => {}); closeLive(); pollSetup(); };
  v.querySelector("[data-lv-take]").onclick = async () => { if (!liveCtl) { setLvStatus("Taking control\u2026"); await api("setup/pause", { method: "POST", json: { reason: "signin" } }).catch(() => {}); liveCtl = true; syncLiveCtl(v); pollSetup(); } else { /* v105: ONE-TAP hand-back — releasing control now actually resumes the job (setup/continue). Before, this only flipped a client flag and the job stayed paused until a separate "I did it" tap. */ setLvStatus("Handing back\u2026"); liveCtl = false; syncLiveCtl(v); await api("setup/continue", { method: "POST", json: {} }).catch(() => {}); pollSetup(); } };
  const img = v.querySelector("[data-lv-img]");
  let lvSwipeAt = 0, lvTouchY = null;
  img.onclick = e => { if (!liveCtl) return; if (Date.now() - lvSwipeAt < 450) return; const p = tcImgPoint(img, e); if (!p) return; tcSend({ type: "click", x: p.x, y: p.y }); };
  // v105: scroll the page from the live view — wheel (desktop) and a
  // vertical swipe (phone). A swipe suppresses the tap it would
  // otherwise also fire.
  img.addEventListener("wheel", e => { if (!liveCtl) return; e.preventDefault(); tcSend({ type: "scroll", dy: Math.max(-1200, Math.min(1200, Math.round(e.deltaY * 2))) }); }, { passive: false });
  img.addEventListener("touchstart", e => { lvTouchY = e.touches && e.touches[0] ? e.touches[0].clientY : null; }, { passive: true });
  img.addEventListener("touchend", e => { if (!liveCtl || lvTouchY === null) return; const y2 = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientY : null; if (y2 === null) return; const d = lvTouchY - y2; lvTouchY = null; if (Math.abs(d) > 48) { lvSwipeAt = Date.now(); tcSend({ type: "scroll", dy: Math.max(-1600, Math.min(1600, Math.round(d * 3))) }); } }, { passive: true });
  // v96: zoom the desktop frame to read small page text — a
  // double-tap toggles the stage into a pannable 200%-width view;
  // toggle again to fit the whole page. (v106: the 🔍 header button
  // was removed for Muse element parity — the gesture stays, it is
  // not a UI element.)
  const stage = v.querySelector(".lv-stage");
  img.addEventListener("dblclick", () => { if (!liveCtl && stage) stage.classList.toggle("zoom"); });
  const inp = v.querySelector("[data-lv-text]");
  if (inp) tcWireTypeBox(inp);
  v.querySelector("[data-lv-type]").onclick = () => { const val = inp ? inp.value : ""; if (!val) return; if (inp && inp.__tcWired) tcSend({ type: "key", key: "Enter" }); else tcSend({ type: "type", text: val }); if (inp) { inp.value = ""; inp.__tcPrev = ""; } };
  v.querySelector("[data-lv-enter]").onclick = () => { tcSend({ type: "key", key: "Enter" }); };
  tcWireKeys(v, "lv");
  // v50 (Y3): floating mini message box — sending posts into the current
  // chat (queued like any message if Julie is mid-turn); her answer lands
  // in chat, and a small status line confirms here in the live view.
  const miniInp = v.querySelector("[data-lv-mini-text]");
  const miniSend = () => { const txt = (miniInp?.value || "").trim(); if (!txt) return; miniInp.value = ""; send(txt); const st = v.querySelector("[data-lv-mini-status]"); if (st) { st.textContent = t("lvMiniSent"); setTimeout(() => { if (st.textContent === t("lvMiniSent")) st.textContent = ""; }, 3000); } };
  v.querySelector("[data-lv-mini-send]").onclick = miniSend;
  miniInp?.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); miniSend(); } });
}
function applyLvMini() { const m = document.querySelector("[data-lv-mini]"); if (m) m.hidden = !S.lvMini; const cb = $("#setLvMini"); if (cb) cb.checked = !!S.lvMini; }
async function pollSetup() {
  if (setupPoll) clearTimeout(setupPoll);
  let tries = 0, fails = 0, tickBusy = false, stopped = false;
  const startedAt = Date.now();
  const stopSetupPoll = () => { stopped = true; if (setupPoll) clearTimeout(setupPoll); setupPoll = null; };
  const tick = async () => {
    if (stopped || tickBusy) return; tickBusy = true;
    try { await tickBody(); } finally { tickBusy = false; }
    // v156: backoff on failures, hard stop after 5 server-side failures —
    // polling a quota-dead server every 10s burns the free quota.
    if (!stopped) setupPoll = setTimeout(tick, Math.min(10000 * Math.pow(2, fails), 300000));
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
    try { d = await api("setup/status"); } catch (e) { fails++; if ((e.kind === "server" || e.kind === "serverLimit") && fails >= 5) stopSetupPoll(); return; }
    if (!d || !d.ok) return;
    fails = 0;
    if (Array.isArray(d.autoLog)) { lastAutoLog = d.autoLog; renderAutoLog(); }
    // v40: keep the Setup-screen Gmail card live while polling (it hides
    // itself once gmail.state turns "ok" or the run finishes).
    if (cur === "setup") renderGmailConsentCard(d);
    // v38 shape carries d.state ("done"/"running"/"paused"/"failed"); pre-v38
    // shape carries d.finished. Either way, a finished run ends polling.
    // v39: "stalled" is terminal too.
    const state = String(d.state || (d.finished && d.finished.state) || "").toLowerCase();
    if (!d.active && (state === "done" || state === "failed" || state === "stalled" || d.finished)) {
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
    if (state === "not-started" && !d.active && !d.current && !(d.browse && (d.browse.active || !d.browse.reported))) {
      stopSetupPoll(); setLive("setup", "");
      if (setupBoxEl && document.body.contains(setupBoxEl)) { setupBoxEl.remove(); setupBoxEl = null; }
      return;
    }
    // v39 (D4): a stalled run is terminal until the user retries — stop
    // polling and show the stalled box (with Retry) instead of "running"
    // forever. Paused runs keep polling: they wait on the user's one tap.
    if (state === "stalled" || d.stalled) {
      stopSetupPoll();
      renderSetupBox(d);
      return;
    }
    // v101: a terminal browse the user hasn't been told about yet gets
    // its final card rendered once, then polling stops (chat also
    // reports it on the next message via the Worker's record).
    if (d.browse && !d.browse.active && !d.browse.reported && ["done", "failed", "stopped"].includes(String(d.browse.state || "").toLowerCase()) && !(d.current && (d.current.state === "running" || d.current.state === "paused"))) {
      renderSetupBox(d);
      stopSetupPoll(); setLive("setup", "");
      return;
    }
    if (d.active || d.steps || d.current || (d.browse && (d.browse.active || !d.browse.reported))) renderSetupBox(d);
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
function updateBtn() { $("#chatSend").disabled = !input.value.trim() && !pendingVideo; }
$("#chatSend").onclick = () => send(input.value);
input.addEventListener("input", () => { autoGrow(); updateBtn(); });
input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); send(input.value); } });
$("#composer").onsubmit = e => { e.preventDefault(); send(input.value); };

/* image + video attach (R40: a video stages in chat, then rides with the message) */
$("#attach").onclick = () => $("#file").click();
$("#file").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f || busy) return;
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
async function onRecStop() {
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
      if (d.heard) { me.innerHTML = `<span class="heard" aria-hidden="true">🎙️</span>` + linkify(d.heard); const p = await runAction(d.action, true); typing(false); bubble("bot", (d.reply || d.error || "") + (p.say ? "\n" + p.say : ""), { buttons: p.buttons, ...(d.image ? { img: d.image } : {}) }); if (S.voice || S.vf) speak((d.reply || "") + " " + (p.say || "")); if (d.video_started) toast(t("started")); }
      else { typing(false); me.remove(); bubble("sys", d.error || t("netErr")); }
    } catch (e) { typing(false); me.remove(); if (e.message !== "login") bubble("sys", t("netErr")); }
    busy = false; saveChat();
  } else {
    setVState("think");
    try { const d = await api("voice", { method: "POST", form: fd }); busy = false; if (d.heard) await vaShow(d.heard, d); else { $("#vReply").textContent = d.error || t("netErr"); speak(d.error || t("netErr")); setVState(vaIdleState()); } }
    catch (e) { busy = false; setVState(vaIdleState()); }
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
const VA = { on: false, state: "idle", r: null, cmdTimer: 0, once: false, followUp: false };
function setVState(s) {
  VA.state = s; const o = $("#orb"); if (o) o.dataset.state = s;
  const txt = { idle: SR ? t("vIdle") : t("vNoSR"), wake: t("vWake"), listen: t("vListen"), think: t("vThink"), speak: t("vSpeak") }[s] || "";
  $("#vState").textContent = txt; const wd = $("#wakeDot"); if (wd) wd.hidden = !(VA.on && s === "wake");
}
const vaIdleState = () => VA.on ? "wake" : "idle";
function vaKill() { if (VA.r) { VA.r.onend = null; VA.r.onresult = null; VA.r.onerror = null; try { VA.r.abort(); } catch {} VA.r = null; } clearTimeout(VA.cmdTimer); }
function vaListen(mode) {
  if (!SR || document.hidden || $("#main").hidden) return;
  vaKill(); const r = new SR(); VA.r = r;
  r.lang = srLang(); r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
  setVState(mode);
  if (mode === "listen") VA.cmdTimer = setTimeout(() => { if (VA.state === "listen") { vaKill(); VA.followUp = false; if (VA.on) vaListen("wake"); else setVState("idle"); } }, VA.followUp ? 7000 : 9000);
  r.onresult = e => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i], txt = res[0].transcript.trim();
      if (VA.state === "wake") {
        const m = txt.match(WAKE);
        if (m) { const after = txt.slice(m.index + m[0].length).replace(/^[\s,.!]+/, ""); chime(); if (res.isFinal && after.length > 1) return vaCommand(after); setVState("listen"); clearTimeout(VA.cmdTimer); VA.cmdTimer = setTimeout(() => { if (VA.state === "listen") setVState("wake"); }, 8000); $("#vHeard").textContent = after; }
      } else if (VA.state === "listen") {
        const clean = txt.replace(WAKE, "").replace(/^[\s,.!]+/, "");
        $("#vHeard").textContent = clean;
        if (res.isFinal && clean.length > 1) return vaCommand(clean);
      }
    }
  };
  r.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { VA.on = false; store.set("wake", false); $("#wakeToggle").checked = false; setVState("idle"); toast(t("micDenied"), true); } };
  r.onend = () => { if (VA.r !== r) return; VA.r = null; if (document.hidden) return; if (VA.state === "wake" && VA.on) setTimeout(() => VA.on && VA.state === "wake" && !VA.r && vaListen("wake"), 300); else if (VA.state === "listen") setTimeout(() => VA.state === "listen" && !VA.r && vaListen("listen"), 200); };
  try { r.start(); } catch {}
}
async function vaCommand(text) {
  vaKill(); VA.followUp = false; setVState("think"); $("#vHeard").textContent = "“" + text + "”"; $("#vReply").textContent = ""; $("#vActions").innerHTML = "";
  if (cur !== "voice") go("voice");
  try { const d = await assist(text); await vaShow(text, d); }
  catch (e) { $("#vReply").textContent = t("netErr"); await speak(t("netErr")); vaAfter(); }
}
async function vaShow(heard, d) {
  $("#vHeard").textContent = "“" + heard + "”";
  const p = await runAction(d.action, true); const reply = (d.reply || d.error || t("netErr")) + (p.say ? " " + p.say : "");
  $("#vReply").textContent = reply; $("#vActions").innerHTML = ""; renderButtons($("#vActions"), p.buttons);
  if (d.video_started) toast(t("started"));
  setVState("speak"); await speak(reply); vaAfter();
}
function vaAfter() { if (document.hidden) { setVState(vaIdleState()); return; } if (S.vf && SR) { VA.followUp = true; chime(); vaListen("listen"); } else if (VA.on) vaListen("wake"); else setVState("idle"); }
function vaOnce() { if (!SR) { toast(t("vNoSR"), true); return; } speechSynthesis?.cancel(); chime(); $("#vReply").textContent = ""; $("#vHeard").textContent = ""; $("#vActions").innerHTML = ""; vaListen("listen"); }
function vaStart() { if (!SR) { setVState("idle"); return; } VA.on = true; store.set("wake", true); $("#wakeToggle").checked = true; if (VA.state !== "listen" && VA.state !== "think" && VA.state !== "speak") vaListen("wake"); }
function vaStop() { VA.on = false; store.set("wake", false); $("#wakeToggle").checked = false; vaKill(); setVState("idle"); }
function vaPause() { vaKill(); }
$("#wakeToggle").onchange = e => e.target.checked ? vaStart() : vaStop();
$("#orbBtn").addEventListener("click", () => { if (!SR) return; if (VA.state === "listen") { vaKill(); setVState(vaIdleState()); if (VA.on) vaListen("wake"); } else vaOnce(); });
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
    const r = await apiFetch("result?job=" + job, { headers: { authorization: "Bearer " + S.token } });
    if (!r.ok) { toast(t("netErr"), true); return; }
    const url = URL.createObjectURL(await r.blob()); const a = document.createElement("a"); a.href = url; a.download = `julie-edit-${job}.mp4`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { toast(t("netErr"), true); }
}
/* v158 My activity: lecture rooms sit beside videos; Download makes a
   captioned MP4 on demand (server render), progress shown honestly. */
let actLectures = [], actPollT = null;
const lecAutoDl = new Set();
async function makeLectureVideo(L) {
  if (!L || !L.visual) return;
  lecAutoDl.add(L.id);
  try {
    const r = await api("lecture/render", { method: "POST", json: { lec: L.id, lecture: L.visual } });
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
      return `<div class="card hist-item"><div class="hist-num">lecture</div><b>${esc(L.title || "")}</b>
        <div class="muted small">${meta}</div>
        <div class="row"><button class="btn" data-lec-open="${i}">${t("lecOpen")}</button>${dl}</div></div>`;
    }).join("");
    el.innerHTML = (list.length ? `<h3 class="surf-h">${t("actSecVideos")}</h3>` + vidHtml : "") + (lecs.length ? `<h3 class="surf-h">${t("actSecLectures")}</h3>` + lecHtml : "");
    el.querySelectorAll("[data-watch]").forEach(b => b.onclick = () => watchJob(b.dataset.watch));
    el.querySelectorAll("[data-up]").forEach(b => b.onclick = () => { go("chat"); setTimeout(() => send(`upload video ${b.dataset.up} to YouTube and Instagram`), 300); });
    el.querySelectorAll("[data-lec-open]").forEach(b => b.onclick = () => { const L = actLectures[+b.dataset.lecOpen]; if (L && L.visual) openLectureRoom(L.visual, null); });
    el.querySelectorAll("[data-lec-dl]").forEach(b => b.onclick = () => watchJob(b.dataset.lecDl));
    el.querySelectorAll("[data-lec-make]").forEach(b => b.onclick = () => makeLectureVideo(actLectures[+b.dataset.lecMake]));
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
    const x = new XMLHttpRequest(); x.open("POST", API + "/" + path); x.setRequestHeader("authorization", "Bearer " + S.token);
    x.upload.onprogress = e => e.lengthComputable && onProg(Math.round(e.loaded / e.total * 100));
    x.onload = async () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} if (x.status === 401) { if (await sessionDead()) { logout(true); return rej(new Error("login")); } const err = new Error("net"); err.kind = netKindState; return rej(err); } res({ status: x.status, ...d }); };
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
  const el = $("#liveStatus"); if (!el) return;
  const txt = liveSrc.setup || liveSrc.job || liveSrc.chat || t("online");
  const active = !!(liveSrc.setup || liveSrc.job || liveSrc.chat);
  el.textContent = txt;
  el.classList.toggle("working", active);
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
  const perm = S.tok ? (S.tok.permanent ?? S.tok.pool ?? 0) + (S.tok.planLeft || 0) : 0;
  const tot = S.tok ? (S.tok.weekLeft || 0) + perm : null;
  $("#homeQuotaNum").textContent = S.tok ? (S.tok.unlimited ? "∞" : fmtTok(tot)) : (limit === null || limit === undefined ? "∞" : left);
  $("#homeQuotaSub").textContent = S.tok ? t("tokSub", S.tok.weekLeft, S.tok.permanent ?? S.tok.pool ?? 0, S.tok.videosWeek, S.tok.weekEnds) : (limit === null || limit === undefined ? t("unlimitedSub") : t("quotaSub", left, limit));
  // v157 ring: weekly (clear colour) depletes first; permanent (blur colour)
  // depletes only after weekly reaches zero — same order as tokSpend.
  const C = 326.73, rw = $("#tokRingWeek"), rp = $("#tokRingPerm");
  if (rw && rp) {
    const wt = S.tok ? (S.tok.week || S.tok.weekly?.total || 500000) : 0;
    const cap = wt + perm;
    const wArc = S.tok ? (S.tok.unlimited ? C : (cap > 0 ? Math.max(0, Math.min(C, ((S.tok.weekLeft || 0) / cap) * C)) : 0)) : 0;
    const pArc = S.tok && !S.tok.unlimited && cap > 0 ? Math.max(0, Math.min(C - wArc, (perm / cap) * C)) : 0;
    rw.style.strokeDasharray = `${wArc} ${C - wArc}`; rw.style.strokeDashoffset = "0"; rw.style.opacity = wArc > 0.5 ? "1" : "0";
    rp.style.strokeDasharray = `${pArc} ${C - pArc}`; rp.style.strokeDashoffset = `${-wArc}`; rp.style.opacity = pArc > 0.5 ? ".65" : "0";
  }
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
  ["#tokRingWeek", "#tokRingPerm"].forEach(s => { const e = $(s); if (e) e.style.strokeDasharray = "0 326.73"; });
  ["#tokWeekCount", "#tokPermCount"].forEach(s => { const e = $(s); if (e) e.textContent = "–"; });
}
async function loadStatus() {
  clearTimeout(statusTimer);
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
function renderAvatar() { const i = initials(); ["#avatarTop", "#avatarBig"].forEach(sel => { const el = $(sel); if (i) el.textContent = i; else if (!el.querySelector("svg")) el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>'; }); $("#avatarBtn").setAttribute("aria-label", t("openProfile") + (S.acct?.name ? ": " + S.acct.name : "")); }
function renderProfile() {
  renderAvatar(); const a = S.acct;
  $("#profName").textContent = a?.name || (S.number ? "+" + S.number : "Julie");
  $("#profSub").textContent = a ? (a.email || "") : t("waLogin");
  $("#profEmail").textContent = a?.email || "—";
  $("#profPhone").textContent = S.number ? "+" + S.number + " ✓" : a?.phone_pending ? "+" + a.phone_pending + " (" + t("notVerified") + ")" : "—";
  $("#profPlan").textContent = S.plan === "premium" ? t("planPrem") : S.plan ? t("planFree") : "…";
  const ptEl = $("#profTok"); if (ptEl) ptEl.textContent = S.tok ? fmtTok((S.tok.weekLeft || 0) + (S.tok.pool || 0) + (S.tok.planLeft || 0)) : "–"; // v88 (N5): total token balance on the profile too
  if (S.quota) showQuota(S.quota.left, S.quota.limit, S.quota.used);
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
async function loadConnect() {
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
      return `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">${esc(p.name[0])}</div><div class="pt"><b>${esc(p.name)}</b><span class="muted small">${esc(sub)}${ytOpen}</span></div></div>${pill}</div>`;
    });
    // v98 (CONNECT-REDESIGN, Ajju 2026-11-16): the Google accounts block
    // lives INSIDE the provider card, directly under the Google row —
    // the separate "Google accounts" card below the list is gone ("anni
    // paina unna box lone adjust chey"). renderAccts fills #acctList.
    rowArr.splice(gIdx >= 0 ? gIdx + 1 : rowArr.length, 0, `<div id="acctList" class="acct-block"></div>`);
    $("#provList").innerHTML = rowArr.join("");
    renderAccts(d);
    const ma = $("#msgApps"); if (ma) { const tg = d.providers.find(p => p.id === "telegram"); const waOn = !!S.number; ma.innerHTML = `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">W</div><div class="pt"><b>WhatsApp</b><span class="muted small">${waOn ? esc("+" + S.number) : esc(t("kaggleNone").replace("Kaggle", "WhatsApp"))}</span></div></div>${waOn ? `<span class="pill ok">✓ ${t("connectedP")}</span>` : `<button class="pill go" data-wa-connect="1">${t("connect")}</button>`}</div>` + (tg ? `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">T</div><div class="pt"><b>Telegram</b><span class="muted small">${esc(tg.connected ? (tg.who || t("connectedP")) : (PDESC[S.lang]?.telegram || tg.desc || ""))}</span></div></div>${tg.ready ? `<button class="pill go" data-p="telegram">${tg.connected ? t("addAcc") : t("connect")}</button>` : `<span class="pill wait">${t("soon")}</span>`}</div>` : ""); $$("#msgApps [data-p]").forEach(b => b.onclick = () => connectLink(b.dataset.p)); $$("#msgApps [data-wa-connect]").forEach(b => b.onclick = () => { go("profile"); setTimeout(() => $("#phoneRow")?.scrollIntoView({ block: "center" }), 120); }); }
    $$("#provList [data-p]").forEach(b => b.onclick = () => { const p = d.providers.find(x => x.id === b.dataset.p); if (p && p.id === "google" && p.connected) { if ((d.accounts || []).length >= (d.acctCap || 10)) { toast(t("acctCap")); return; } connectLink("google", "new"); } else connectLink(b.dataset.p); });
    // v39: the Connect page's YouTube row opens YouTube (app on Android,
    // browser otherwise) — previously it had no way to open YouTube at all.
    $$("#provList [data-yt]").forEach(b => b.onclick = () => { openUrl(ytAppUrl()); });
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
    loadModel(); loadKeys();
  } else if (msg) msg.textContent = d.error || t("netErr");
}
$("#modelSaveBtn") && ($("#modelSaveBtn").onclick = () => saveModel());
$("#modelTestBtn") && ($("#modelTestBtn").onclick = async () => { const d = await api("model/test", { method: "POST", json: {} }).catch(() => ({})); toast(d.ok ? t("modelConnected", d.model) : (d.error || t("netErr")), true); loadModel(); loadKeys(); });
$("#modelDelBtn") && ($("#modelDelBtn").onclick = async () => { await api("model/delete", { method: "POST", json: {} }).catch(() => {}); const m = $("#modelMsg"); if (m) m.textContent = ""; loadModel(); loadKeys(); });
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

$("#kaggleTestBtn") && ($("#kaggleTestBtn").onclick = async () => { const d = await api("keys/test", { method: "POST", json: { provider: "kaggle" } }).catch(() => ({})); toast(d.ok ? t("kaggleConnected", d.who || "Kaggle") : (d.error || t("netErr")), true); loadKaggle(); loadKeys(); });
$("#kaggleDelBtn") && ($("#kaggleDelBtn").onclick = async () => { await api("keys/delete", { method: "POST", json: { provider: "kaggle" } }).catch(() => {}); const m = $("#kaggleMsg"); if (m) m.textContent = ""; loadKaggle(); loadKeys(); });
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
}
$("#consent").onchange = e => { S.consent = e.target.checked; store.set("consent", S.consent); syncOneTapBtn(); };
function needConsent(then) { if (S.consent) return true; sheet(t("needConsent"), [{ label: t("allow"), primary: true, fn: () => { S.consent = true; store.set("consent", true); $("#consent").checked = true; then && then(); } }, { label: t("cancel") }]); return false; }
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
  const go = document.createElement("button"); go.className = "pill go"; go.textContent = t("setupAllow");
  go.onclick = () => { store.del("setupDeclined"); d.remove(); setupNoticeEl = null; startOneTapSetup(true); };
  const later = document.createElement("button"); later.className = "pill"; later.textContent = t("later");
  later.onclick = () => { store.set("setupDeclined", true); setupPromptShown = false; d.remove(); setupNoticeEl = null; toast(t("gsDeclined")); };
  row.append(go, later); d.appendChild(row);
  host.appendChild(d); setupNoticeEl = d;
  host.scrollTop = host.scrollHeight;
  if (S.vf) speak(t("setupAsk"));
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
  try {
    const d = await api("servers");
    if (d && d.ok && Array.isArray(d.servers) && d.servers.length) {
      const list = [PRIMARY_SERVER, ...d.servers.map(x => ({ id: x.id, name: x.name, bases: [x.base] }))];
      if (apiPool.setServers(list)) localStorage.setItem("dv_pool_servers", JSON.stringify(list));
    }
  } catch {}
  renderServerPool();
}
function renderServerPool() {
  const list = $("#serverPoolList"); if (!list) return;
  const st = apiPool.getState();
  list.innerHTML = st.servers.map(x => `<div class="row"><div><b>${esc(x.name)}</b><div class="muted small">${x.active ? t("serverActive") : x.down ? t("serverDown") : ""}</div></div></div>`).join("");
  const none = $("#serverPoolNone"); if (none) none.hidden = st.servers.length > 1;
  const btn = $("#serverSetupBtn"); if (btn) btn.disabled = st.servers.length >= 4;
}
async function startServerSetup() {
  // One Allow covers the whole first setup (server included): when
  // consent is already on file, provision directly — no second sheet.
  if (S.consent) {
    try {
      const d = await api("servers/provision", { method: "POST", json: {} });
      if (d && d.ok) { toast(t("serverSetupStart"), true); loadSetupState(); pollSetup(); return; }
      if (d && /Allow/.test(String(d.error || ""))) { /* fall through to the sheet */ }
      else { toast((d && d.error) || t("netErr"), true); return; }
    } catch { toast(t("netErr"), true); return; }
  }
  const go = async () => {
    try {
      const d = await api("servers/provision", { method: "POST", json: { consent: true } });
      if (d && d.ok) { toast(t("serverSetupStart"), true); loadSetupState(); pollSetup(); }
      else toast((d && d.error) || t("netErr"), true);
    } catch { toast(t("netErr"), true); }
  };
  sheet(t("serverSetupAsk"), [{ label: t("allow") || "Allow", primary: true, fn: go }, { label: t("later") }]);
}
async function loadSetupState() {
  const card = $("#setupStateCard"); if (!card) return;
  let d = null;
  try { d = await api("setup/status"); } catch {}
  if (!d || !d.ok) { renderGmailConsentCard(null); card.hidden = true; const inote0 = $("#inviterNote"); if (inote0) inote0.hidden = true; return; }
  renderGmailConsentCard(d);
  // v88 (N2): the FULL provider step list renders here, on the Setup
  // screen only — chat shows a one-line summary instead.
  const slEl = $("#setupStepsList"); if (slEl) slEl.innerHTML = (Array.isArray(d.steps) ? d.steps : []).map(setupStepLabel).join("");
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

async function loadPlan() { try { const d = await api("plan"); if (d.ok) { S.plan = d.plan; S.tok = d.tok || null; if (d.tok) store.set("tok", d.tok); const wkEl = $("#tokWeekly"); if (wkEl) wkEl.textContent = d.tok ? fmtTok(d.tok.weekLeft || 0) : "–"; const pmEl = $("#tokPerm"); if (pmEl) pmEl.textContent = d.tok ? fmtTok(d.tok.permanent ?? d.tok.pool ?? 0) : "–"; const wb = $("#tokWeeklyBar"); if (wb) { const wt = d.tok ? (d.tok.week || d.tok.weekly?.total || 500000) : 0; wb.style.width = (wt > 0 ? Math.max(2, Math.min(100, Math.round(((d.tok.weekLeft || 0) / wt) * 100))) : 0) + "%"; } const pb = $("#tokPermBar"); if (pb) { const pm = d.tok ? (d.tok.permanent ?? d.tok.pool ?? 0) : 0; const dn = pm + (d.tok ? (d.tok.weekLeft || 0) : 0); pb.style.width = (dn > 0 ? Math.max(pm > 0 ? 2 : 0, Math.min(100, Math.round((pm / dn) * 100))) : 0) + "%"; } const wsEl = $("#tokWeeklySub"); if (wsEl) wsEl.textContent = d.tok ? t("tokSub", d.tok.weekLeft || 0, d.tok.permanent ?? d.tok.pool ?? 0, d.tok.videosWeek || 0, d.tok.weekEnds || "") : ""; $("#planNow").textContent = t("planNow", d.plan, d.tok ? (d.tok.weekLeft || 0) + (d.tok.pool || 0) + (d.tok.planLeft || 0) : 0); showQuota(); renderPlans(d); renderPay(d); loadReferral(); if (cur === "profile") renderProfile(); } } catch {} }
async function loadReferral() { try { const d = await api("referral/me"); if (d.ok) { $("#refCode").textContent = d.code; $("#refStatus").textContent = t("inviteStatus", d.invites, d.earned); } } catch {} }
/* v37: voice assistant is INCLUDED in every plan (Ajju) — the separate
   Rs.49/mo add-on line is gone. Each plan card shows the included line from
   the plan's own voice flag (Worker sets voice:true on every plan); a plan
   that explicitly excludes voice shows no line rather than an add-on. */
function renderPlans(d) { const el = $("#planList"); if (!el || !d.plans) return; const entries = Object.entries(d.plans); const payOn = !!(d.pay && d.pay.configured); el.innerHTML = entries.map(([id, p]) => { const free = id === "free" || !(+p.monthly > 0); const grantTxt = free && !(+p.grant > 0) ? t("f0") : `${fmtTok(p.grant)} tokens / ${free ? "week" : "month"}`; /* v106: the free grant resets WEEKLY (the token card says "left this week · resets Sunday") — the plan card calling it "/ month" contradicted the rest of the app */ const priceTxt = +p.monthly > 0 ? `₹${p.monthly}/mo` : "Free"; const cur = id === d.plan; /* v148: paid plan cards carry a real Buy button wired to payBuy (cards were inert divs — tapping ₹29 Starter did nothing). Current plan shows the pill; unconfigured payments show the honest not-connected note instead of a dead button. */ const act = cur ? `<span class="pill ok">✓ ${esc(t("currentPlan"))}</span>` : free ? "" : payOn ? `<button class="btn plan-buy" data-plan="${esc(id)}">₹${+p.monthly} · ${esc(p.name)}</button>` : `<span class="muted small">${esc(t("payNotConnected"))}</span>`; return `<div class="plan-card${cur ? " current" : ""}"><div class="pc-top"><span class="pc-name">${esc(p.name)}</span><span class="pc-price">${esc(priceTxt)}</span></div><div class="pc-grant">${esc(grantTxt)}</div>${act}</div>`; }).join("") + (entries.some(([, p]) => p.voice !== false) ? `<p class="muted small plan-voice-note">✓ ${esc(t("voiceIncluded"))}</p>` : ""); el.querySelectorAll(".plan-buy").forEach(b => b.onclick = () => payBuy(b.dataset.plan)); }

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
    if (d.ok) { S.number = d.number || ""; S.acct = d.account || null; S.admin = !!d.admin; adminCheckState = S.admin ? "yes" : "no"; store.set("number", S.number); store.set("acct", S.acct); store.set("admin", S.admin); applyLang(); applyAdmin(); return S.admin; }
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
async function loadAdmin() { if (!S.admin) return; const st = $("#adminStatus"); const say = m => { if (st) st.textContent = m; }; say("Loading…"); try { const [ov, us, od, jb] = await Promise.all([api("admin/overview").catch(() => null), api("admin/users").catch(() => null), api("admin/orders").catch(() => null), api("admin/jobs").catch(() => null)]); if (!ov || !ov.ok) { say("Admin data load avvaledhu."); return; } const row = (a, b) => `<div class="row"><span>${esc(a)}</span><span class="muted r">${esc(b)}</span></div>`; $("#adminStats").innerHTML = row("Users", ov.users.total) + row("Premium users", ov.users.premium) + row("Revenue (paid)", "₹" + ov.revenue.total) + row("Paid orders", ov.revenue.paidOrders + " / " + ov.revenue.orders) + row("Jobs running", ov.jobs.running + " / " + ov.jobs.total); $("#adminPayState").textContent = `Razorpay: ${ov.payments.razorpay ? "connected ✓" : "not connected"} · Cashfree backup: ${ov.payments.cashfree ? "connected ✓" : "not connected"}`; $("#adminServer").innerHTML = row("Server", ov.server.ok ? "ok ✓" : "down") + row("Time", ov.server.time); $("#adminConnects").innerHTML = (ov.connects || []).map(c => row(c.name, c.connected ? "connected ✓" : "not connected")).join("") || row("Connects", "—"); const users = us && us.ok ? (us.users || []) : null; $("#adminUsers").innerHTML = users === null ? `<p class="muted small">Users load avvaledhu. Malli try cheyu.</p>` : users.length ? users.map(x => `<div class="row"><span>${esc(x.name || x.email || x.phone || x.n)}<br><span class="muted small">${esc(x.email || "")} ${esc(x.phone || "")} · ${esc(x.plan)} · tokens ${fmtTok(x.tokens.permanent)} perm / ${fmtTok(x.tokens.weekLeft)} week</span></span><span class="r"><input type="number" min="1" placeholder="tokens" aria-label="Credit tokens" style="width:90px"><button class="btn" data-credit="${esc(x.n)}">Credit</button></span></div>`).join("") : `<p class="muted small">Users leru.</p>`; $$("#adminUsers [data-credit]").forEach(b => b.onclick = async () => { const inp = b.parentElement.querySelector("input"); const amt = Math.floor(+inp.value || 0); if (!amt) { say("Tokens enter cheyu."); inp.focus(); return; } b.disabled = true; const r = await api("admin/tokens/credit", { method: "POST", json: { user: b.dataset.credit, amount: amt } }).catch(() => ({})); say(r.ok ? `Credited ${fmtTok(amt)} tokens ✓` : "Credit fail ayindhi."); if (r.ok) loadAdmin(); else b.disabled = false; }); const orders = od && od.ok ? (od.orders || []) : null; $("#adminOrders").innerHTML = orders === null ? `<p class="muted small">Orders load avvaledhu. Malli try cheyu.</p>` : orders.length ? orders.slice(0, 30).map(o => row(`₹${o.amount} · ${o.plan} · ${o.provider}`, `${o.status} · ${o.user}`)).join("") : `<p class="muted small">Orders levu.</p>`; const jobs = jb && jb.ok ? (jb.jobs || []) : null; $("#adminJobs").innerHTML = jobs === null ? `<p class="muted small">Jobs load avvaledhu. Malli try cheyu.</p>` : jobs.length ? jobs.slice(0, 30).map(j => row(j.brief || j.job, `${j.state} · ${j.user}`)).join("") : `<p class="muted small">Jobs levu.</p>`; say((us && us.ok && od && od.ok && jb && jb.ok) ? "" : "Konni admin sections load avvaledhu — malli try cheyu."); } catch { say("Admin data load avvaledhu."); } }

/* ---------- settings ---------- */
$$("#setLang button").forEach(b => b.onclick = () => { S.lang = b.dataset.v; store.set("lang", S.lang); applyLang(); loadConnect(); if (VA.r) vaListen(VA.state); });
$$("#setTheme button").forEach(b => b.onclick = () => { S.theme = b.dataset.v; store.set("theme", S.theme); applyTheme(); });
$("#setVoice").onchange = e => { S.voice = e.target.checked; store.set("voice", S.voice); };
$("#setVF").onchange = e => { S.vf = e.target.checked; store.set("vf", S.vf); if (S.vf) { S.voice = true; store.set("voice", true); $("#setVoice").checked = true; speak(t("voiceFirst") + " on"); } };
$("#setLvMini").onchange = e => { S.lvMini = e.target.checked; store.set("lvMini", S.lvMini); applyLvMini(); api("prefs", { method: "POST", json: { lvMini: S.lvMini } }).catch(() => {}); };
$("#setBlind").onchange = e => { S.blind = e.target.checked; store.set("blind", S.blind); applyBlind(); };
function applyBlind() { document.body.classList.toggle("blind", !!S.blind); if (S.blind) { S.vf = true; S.voice = true; store.set("vf", true); store.set("voice", true); $("#setVoice").checked = true; $("#setVF").checked = true; speak(t("blindHello")); } }
$("#refCopy").onclick = async () => { const c = $("#refCode").textContent; if (!c) { toast(t("netErr")); return; } try { await navigator.clipboard.writeText(`https://divya-app.n8n00101.workers.dev/?ref=${c}`); toast(t("copy") + " ✓"); } catch { toast(c); } };
$("#refRedeemBtn").onclick = async () => { const code = $("#refInput").value.trim().toUpperCase(); if (!code) { $("#refStatus").textContent = t("netErr"); return; } const d = await api("referral/redeem", { method: "POST", json: { code } }).catch(() => ({})); $("#refStatus").textContent = d.ok ? `✓ +${(d.reward || 0).toLocaleString("en-IN")} tokens` : (d.error || t("netErr")); if (d.ok) loadPlan(); };
/* v131: payments — Razorpay hosted checkout (config-gated). Card
   details are NEVER collected in Julie; entry happens only on
   Razorpay's hosted secure page. No keys = honest not-connected. */
const PAY_PACKS = [["pack19", 19, 1000000], ["pack38", 38, 2000000], ["pack95", 95, 5000000], ["pack190", 190, 10000000]];
function renderPay(d) { const el = $("#payPacks"); if (!el) return; const on = !!(d && d.pay && d.pay.configured); S.payOn = on; const stEl = $("#payStateTxt"); if (stEl) stEl.textContent = on ? "Razorpay ✓" : t("payNotConnected"); const noneEl = $("#payNoneTxt"); if (noneEl) noneEl.textContent = on ? t("payReady") : t("payNone"); const addBtn = $("#payAddBtn"); if (addBtn) addBtn.hidden = on; /* v154: when Razorpay is connected the pack buttons ARE the payment action — a separate "Add payment method" button that only scrolls read as a dead button (Ajju screenshot) */ el.innerHTML = on ? PAY_PACKS.map(([id, amt, tok]) => `<button class="btn pay-pack" data-pack="${id}">₹${amt} · ${fmtTok(tok)} tokens</button>`).join("") : ""; el.querySelectorAll(".pay-pack").forEach(b => b.onclick = () => payBuy(b.dataset.pack)); }
let rzpSdkP = null;
function rzpSdk() { if (window.Razorpay) return Promise.resolve(); if (!rzpSdkP) rzpSdkP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); return rzpSdkP; }
let cfSdkP = null;
function cfSdk() { if (window.Cashfree) return Promise.resolve(); if (!cfSdkP) cfSdkP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://sdk.cashfree.com/js/v3/cashfree.js"; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); return cfSdkP; }
let payBusy = false;
async function payBuy(item) { if (payBusy) return; payBusy = true; const st = $("#payStatus"); const say = m => { if (st) st.textContent = m; if (S.vf) speak(m); }; const btns = $$("#payPacks .pay-pack, #planList .plan-buy"); btns.forEach(b => b.disabled = true); try { say(t("payProcessing")); const d = await api("pay/order", { method: "POST", json: { item } }).catch(() => ({})); if (!d.ok || (!d.razorpayOrderId && !d.paymentSessionId)) { say(d.error === "pay_not_connected" ? t("payNotReady") : d.error === "pay_phone_needed" ? t("payPhoneNeeded") : t("netErr")); return; } /* v154: track the checkout outcome — a Razorpay payment.failed or a dismissed modal must clear to a truthful failed/cancelled state at once; the old code polled a still-"created" order for 60s, leaving "Payment processing…" stuck with buttons disabled (Ajju screenshot) */ let outcome = "closed"; if (d.provider === "cashfree") { await cfSdk(); const cf = window.Cashfree({ mode: d.cfMode === "sandbox" ? "sandbox" : "production" }); const r = await cf.checkout({ paymentSessionId: d.paymentSessionId, redirectTarget: "_modal" }).catch(() => null); outcome = r && r.paymentDetails ? "paid" : "closed"; } else { await rzpSdk(); await new Promise(res => { const rzp = new window.Razorpay({ key: d.keyId, amount: d.amountPaise, currency: "INR", order_id: d.razorpayOrderId, name: "Julie", config: { display: { blocks: { upi: { name: "Pay via UPI", instruments: [{ method: "upi" }] } }, sequence: ["block.upi", "card", "netbanking", "wallet"], preferences: { show_default_blocks: true } } }, handler: () => { outcome = "paid"; res(); }, modal: { ondismiss: () => res() } }); rzp.on("payment.failed", () => { outcome = "failed"; res(); }); rzp.open(); }); } const tries = outcome === "paid" ? 20 : outcome === "failed" ? 1 : 3; for (let i = 0; i < tries; i++) { const s = await api("pay/status?order=" + encodeURIComponent(d.orderId)).catch(() => ({})); if (s.ok && s.status === "paid") { say(t("paySuccess")); loadPlan(); return; } if (s.ok && (s.status === "failed" || s.status === "expired")) { say(t("payFailed") + (s.reason ? " " + s.reason : "")); return; } if (outcome === "paid") say(t("payProcessing")); if (i < tries - 1) await new Promise(r => setTimeout(r, 2000)); } if (outcome === "paid") { say(t("payDone")); loadPlan(); return; } say(outcome === "failed" ? t("payFailed") : t("payCancelled")); } catch { say(t("netErr")); } finally { payBusy = false; btns.forEach(b => b.disabled = false); } }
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
    const minY = 8, maxY = Math.max(minY, innerHeight - h - 140);
    return { x: Math.max(minX, Math.min(x, maxX)), y: Math.max(minY, Math.min(y, maxY)) };
  }
  function applyPos(x, y) { const p = clampPos(x, y); box.style.left = p.x + "px"; box.style.top = p.y + "px"; box.style.right = "auto"; box.style.bottom = "auto"; return p; }
  const saved = store.get("bubblePos", null);
  if (saved && isFinite(saved.x) && isFinite(saved.y)) applyPos(saved.x, saved.y);
  const reClamp = () => { const r = box.getBoundingClientRect(); const p = clampPos(r.left, r.top); if (Math.round(r.left) !== p.x || Math.round(r.top) !== p.y) { applyPos(p.x, p.y); store.set("bubblePos", { x: p.x, y: p.y }); } };
  addEventListener("resize", reClamp);
  addEventListener("orientationchange", () => setTimeout(reClamp, 300));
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
    top = Math.max(8, Math.min(top, innerHeight - h - minBottom));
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
function enter() {
  $("#login").hidden = true; $("#main").hidden = false; $("#me").textContent = t("loggedIn", whoAmI()); $("#drawerMe").textContent = whoAmI(); renderAcct(); applyAdmin(); if (S.tok) showQuota(); refreshMe();
  loadHistory(); loadConnect(); loadModel(); warmVoices(); schedule(); cur = "";
  route(); setTimeout(() => $("#screen-title").focus({ preventScroll: true }), 50);
  if (S.wake && SR) vaStart();
  setTimeout(() => checkSetupPrompt(), 3000); // R48: login-time setup prompt — only when setup/status says it is needed
}
// OpenRouter PKCE callback lands on /setup?code=...
if (location.pathname.endsWith("/setup") || new URLSearchParams(location.search).has("orcb")) { const c = new URLSearchParams(location.search).get("code"); if (c) store.set("orcode", c); history.replaceState(null, "", BASE + "#/setup"); }
// Google login callback lands on /?gtoken=... — store the session and enter.
const gt = new URLSearchParams(location.search).get("gtoken");
if (gt) { S.token = gt; S.admin = false; adminCheckState = "unknown"; store.set("token", gt); store.set("admin", false); history.replaceState(null, "", BASE + "#/home"); }
// v61: a provider connect (Gmail/YouTube/…) callback lands on
// /?connected=<prov> — the flow returns INTO the app; confirm in chat,
// refresh the connect list, and resume setup polling so a waiting setup
// continues on its own.
const connBack = new URLSearchParams(location.search).get("connected");
if (connBack) {
  history.replaceState(null, "", BASE + "#/chat");
  setTimeout(() => { toast("✓ " + connBack + " connect ayyindi"); loadConnect().catch(() => {}); if (S.token) pollSetup(); }, 600);
}
applyTheme(); applyLang(); $("#setVoice").checked = S.voice; $("#setVF").checked = S.vf; $("#setBlind").checked = S.blind; applyBlind(); applyLvMini(); /* v54: sync the Floating-message-box switch + box from S at boot like every other toggle — it was omitted, so the switch showed the hardcoded HTML state while the feature was off */ $("#wakeToggle").checked = S.wake && !!SR; $("#wakeToggle").disabled = !SR; updateBtn(); setJob(null); setVState("idle");
if (S.token) { enter(); netCheck(); } else showLogin();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update().catch(() => {})).catch(() => {});
/* ---------- app updates: a stale cached shell bit twice (black screen; missing
   templates/voices). The live sw.js file is the source of truth — when it reports
   a newer version than this build, prompt for a refresh; a new service worker
   taking control reloads once automatically (only if a worker was already
   controlling the page, and never mid-send or mid-job). ---------- */
let updShown = false, updPendingV = "";
function updDismissedV() { try { return localStorage.getItem("updDismissedV") || ""; } catch { return ""; } }
function showUpdBanner(v) { if (v === updDismissedV()) return; if (updShown && updPendingV === v) return; updShown = true; updPendingV = v; const b = $("#updBanner"); if (!b) return; $("#updText").textContent = t("updBanner", v); b.hidden = false; }
function hideUpdBanner() { updShown = false; const b = $("#updBanner"); if (b) b.hidden = true; }
async function checkUpdate(manual) {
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
    if (busy || $("#jobCard")?.hidden === false) { checkUpdate(false); return; } // mid-work: banner only, with the real new version
    sessionStorage.setItem(key, "1");
    location.reload(); // new worker took control — reload once into the new version
  });
}
checkUpdate(false);
setInterval(() => checkUpdate(false), 15 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkUpdate(false); });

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
  } catch { sub.textContent = t("bubbleSub"); }
}
async function bubbleToggle() {
  const sw = $("#setBubble"); const p = divyaPlugin(); if (!sw || !p) return;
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
document.addEventListener("visibilitychange", async () => {
  if (document.hidden) return;
  // Back from the system overlay-permission screen: finish enabling.
  try {
    if (localStorage.getItem("bubblePending") !== "1") { refreshBubbleRow(); return; }
    const p = divyaPlugin(); if (!p) return;
    const st = await p.getBubbleState();
    if (st && st.overlayGranted) { localStorage.removeItem("bubblePending"); await p.setBubbleEnabled({ enabled: true }); toast(t("bubbleOn")); }
  } catch {}
  refreshBubbleRow(); refreshPhoneRow();
});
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
  try { if (sessionStorage.getItem("julieIntroSeen")) { el.remove(); return; } sessionStorage.setItem("julieIntroSeen", "1"); } catch {}
  el.addEventListener("click", done);
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " " || e.key === "Escape") done(); });
  setTimeout(done, 2800);
})();
