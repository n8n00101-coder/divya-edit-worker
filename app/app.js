"use strict";
var _a, _b, _c, _d, _e, _f;
const PRIMARY_SERVER = { id: "primary", name: "Julie server 1", bases: ["https://divya.n8n00101.workers.dev/api", "/api"] };
function cachedServers() {
  try {
    const v = JSON.parse(localStorage.getItem("dv_pool_servers") || "null");
    if (Array.isArray(v) && v.length) return v;
  } catch {
  }
  return [PRIMARY_SERVER];
}
const apiPool = createJulieApiPool({
  servers: cachedServers(),
  storage: { get: (k) => localStorage.getItem("dv_pool_" + k), set: (k, v) => localStorage.setItem("dv_pool_" + k, v) },
  onStatus: (ev) => {
    if (ev.type === "shift") toast(t("serverShifted", ev.name));
    if (ev.type === "return-primary") toast(t("serverBack"));
    if (ev.type === "pool-exhausted") maybeAutoAddServers();
    renderServerPool();
  }
});
let API = ((_a = (apiPool.getState().servers[0] || {}).bases) == null ? void 0 : _a[0]) || PRIMARY_SERVER.bases[0];
function activeServerId() {
  return apiPool.getState().activeId || "primary";
}
function tokenForServer(id) {
  if (!id || id === "primary") return S.token;
  try {
    return JSON.parse(localStorage.getItem("dv_toks") || "{}")[id] || "";
  } catch {
    return "";
  }
}
function tokenForActive() {
  return tokenForServer(activeServerId());
}
function clearTokenFor(id) {
  if (!id || id === "primary") return;
  try {
    const m = JSON.parse(localStorage.getItem("dv_toks") || "{}");
    delete m[id];
    localStorage.setItem("dv_toks", JSON.stringify(m));
  } catch {
  }
}
function saveTokenForActive(tok) {
  const id = activeServerId();
  if (id === "primary") return;
  try {
    const m = JSON.parse(localStorage.getItem("dv_toks") || "{}");
    if (tok) m[id] = tok;
    else delete m[id];
    localStorage.setItem("dv_toks", JSON.stringify(m));
  } catch {
  }
}
function hasBackupSession() {
  try {
    return Object.values(JSON.parse(localStorage.getItem("dv_toks") || "{}")).some((v) => typeof v === "string" && v.length > 0);
  } catch {
    return false;
  }
}
const APP_URL = "https://divya-app.n8n00101.workers.dev";
const APP_V = "julie-v237";
const CHAT_ONLY = /[?&#]bubble=1\b/.test(location.hash) || /(?:^|[?&])bubble=1\b/.test(location.search);
if (CHAT_ONLY) document.body.classList.add("chat-only");
const BASE = new URL(".", location.href.split("#")[0].split("?")[0].replace(/\/setup$/, "/")).href;
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const authOpen = () => {
  const e = $("#login");
  return !!e && !e.hidden;
};
const store = { get: (k, d) => {
  try {
    const v = localStorage.getItem("dv_" + k);
    return v === null ? d : JSON.parse(v);
  } catch {
    return d;
  }
}, set: (k, v) => localStorage.setItem("dv_" + k, JSON.stringify(v)), del: (k) => localStorage.removeItem("dv_" + k) };
const S = { token: store.get("token", ""), tok: store.get("tok", null), number: store.get("number", ""), acct: store.get("acct", null), pubid: store.get("pubid", ""), waPhone: store.get("waPhone", ""), admin: store.get("admin", false), lang: store.get("lang", "en"), voice: store.get("voice", true), vf: store.get("vf", false), blind: store.get("blind", false), theme: store.get("theme", "light"), wake: store.get("wake", false), consent: store.get("consent", false), voiceId: store.get("voiceId", "house-julie"), lvMini: store.get("lvMini", false) };
if (!store.get("museLightV149", false)) {
  S.theme = "light";
  store.set("theme", "light");
  store.set("museLightV149", true);
}
let adminCheckState = S.admin ? "yes" : "unknown";
const isAndroid = /android/i.test(navigator.userAgent), isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
const tz = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
})();
function fmtTok(n) {
  n = Math.max(0, Math.round(+n || 0));
  const u = [[1e12, "T"], [1e9, "B"], [1e6, "M"]].find(([v]) => n >= v);
  if (u) return (n / u[0]).toLocaleString("en-US", { maximumFractionDigits: 2, useGrouping: false }) + u[1];
  if (n >= 1e5) return (n / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2, useGrouping: false }) + "M";
  return n.toLocaleString("en-IN");
}
const tokN = (v) => Math.max(0, +v || 0);
const T = {
  te: {
    skip: "Content ki vellu",
    numLabel: "WhatsApp number",
    codeLabel: "6 ankela code",
    loginSub: "Nee WhatsApp number ivvu. Code WhatsApp ki vasthundi.",
    loginSub2: "Nee personal AI.",
    loginWays: "Login vidhanam",
    tabLogin: "Login",
    tabSignup: "Sign up",
    tabWa: "WhatsApp",
    idLabel: "Email leda phone number",
    idPh: "Email leda phone number",
    pwLabel: "Password",
    newPwLabel: "Password (kanisam 8)",
    nameLabel: "Nee peru",
    emailLabel: "Email",
    phoneLabel: "Phone (WhatsApp) \u2014 optional",
    showPw: "Password chupinchu",
    logIn: "Login",
    forgot: "Password marchipoyava?",
    createAcct: "Account create cheyyi",
    suHint: "Kotha accounts Free plan lo start avthayi.",
    forgotT: "Password reset",
    forgotSub: "Nee email leda verified phone ivvu. Email ki email code, phone ki WhatsApp code vasthundi.",
    fgWaBtn: "WhatsApp code pampu",
    sendResetCode: "Reset code pampu",
    backLogin: "Login ki venakki",
    setPw: "Kotha password set cheyyi",
    rsSentTo: (n) => `${n} ki WhatsApp lo code pampa.`,
    rsSentEmail: (n) => `${n} ki email lo code pampa.`,
    fgNoChannel: "Ee account ki WhatsApp phone link avvaledu, email code kuda ippudu pampaledu. Google tho login ayyi Profile lo password marchu, leda Julie owner ni adugu.",
    verifyPhoneT: "Phone verify",
    pvSentTo: (n) => `${n} ki WhatsApp lo 6 ankela code pampa.`,
    later: "Tarvatha",
    needId: "Email leda phone ivvu.",
    needPw: "Password ivvu.",
    need10: "10 ankela number ivvu.",
    triesLeft: (n) => ` (${n} tries migilayi)`,
    netBlockedT: "Julie server ki connect avvaledu.",
    netBlocked: "Nee network (ISP) Julie server ni block chestundochu. Julie thane DNS saricheyagaladhu \u2014 nuvvu emi type cheyyalsina pani ledu.",
    offline: "Internet ledu. Connection chusi malli try cheyyi.",
    retry: "Malli try cheyyi",
    checking: "Check chesthunna\u2026",
    backOnline: "Malli connect ayyindhi \u2713",
    dnsHelp: "Julie, saricheyyi",
    msgSending: "Sending\u2026",
    queueSent: "Queued message send ayyindhi \u2713",
    serverLimitT: "Konchem wait cheyu.",
    serverLimit: "Ready chesthunna — konchem sepu aagu, pani continue avuthundhi.",
    serverErrT: "Julie server lo problem undhi.",
    serverErr: "Nee network problem kadhu \u2014 server nundi answer ravatledhu. Konchem aagi malli try cheyu.",
    tokLoading: "Tokens load avthunnayi\u2026",
    tokUnavailable: "Tokens ippudu chupinchalenu \u2014 server answer ivvatledhu.",
    tokUnavailableLimit: "Tokens ippudu chupinchalenu — konchem sepu aagi malli chudu.",
    account: "Account",
    phoneOk: (n) => `Phone: ${n} \u2713 verified`,
    phoneNone: "Phone link avvaledu. Link chesthe phone tho login + password reset vasthayi.",
    phonePend: (n) => `Phone ${n}: inka verify avvaledu.`,
    sendCode: "Code pampu",
    phoneLinked: "Phone link ayyindi \u2713",
    delAcct: "Account delete cheyyi",
    delWarn: "Nee account, login, app chat history delete avuthayi. Password tho confirm cheyyi.",
    delConfirm: "Delete confirm",
    deleted: "Account delete ayyindi.",
    getCode: "Code pampu",
    verify: "Login",
    codeHint: 'Code raakapothe WhatsApp lo Julie ki "login" ani pampu.',
    changeNum: "Number marchu",
    codeSentTo: (n) => `+${n} ki WhatsApp lo code pampa.`,
    waitCode: "Code already pampa. WhatsApp chudu.",
    sProfile: "Profile",
    tHome: "Home",
    tVoice: "Voice",
    tChat: "Chat",
    tSetup: "Setup",
    tPlan: "Plan",
    tabsLabel: "Main tabs",
    openProfile: "Profile open cheyyi",
    editsLeftT: "Tokens",
    notVerified: "verify kaaledu",
    quotaSub: (left, l) => `Tokens balance \u2014 video ki ~0.1M tokens \xB7 Monday ki reset`,
    unlimited: "Unlimited",
    unlimitedSub: "Owner/friend \u2014 limit ledu",
    tooBig: "Ee file 24 MB kante pedda. 24 MB lopu video attach cheyyi.",
    attachVideoMsg: "Ee video ni chat lo edit cheyyi",
    attachChatNote: "Chat lo edit avthundhi",
    addMenuLabel: "Add cheyyi",
    addGallery: "Gallery",
    addVideos: "Videos",
    addImages: "Images",
    addFiles: "Files",
    addPlugins: "Plugins",
    pluginStyles: "Video styles",
    pluginVoice: "Voice tools",
    attachFileMsg: "Ee file ni chusi cheppu",
    dmTitle: "Instagram DM automation",
    dmConnectStep: "DM automation ki Instagram messaging permission kavali \u2014 Instagram malli connect cheyyi (okkasari). Anthavaraku drafts queue lo untayi.",
    dmCheck: "Ippudu check cheyyi",
    dmRules: "Rules",
    dmAddRule: "Rule add cheyyi",
    dmRuleName: "Rule peru",
    dmKeyword: "Keyword (comment lo)",
    dmTemplate: "DM template ({name} vadachu)",
    dmAutoSend: "Ee rule ki auto-send allow",
    dmSave: "Save cheyyi",
    dmQueue: "Send queue",
    dmApprove: "Send cheyyi",
    dmDiscard: "Discard",
    dmEmpty: "Queue empty",
    dmDraft: "Draft \u2014 connect ayyaka send avuthundi",
    dmRate: "Instagram limit \u2014 konchem sepu aagu",
    dmTypeKeyword: "Keyword comment",
    dmTypeWelcome: "Welcome",
    dmTypeFaq: "FAQ reply",
    dmOnOff: "DM automation",
    editsLine: (left, l) => "Tokens unte enni videos ina cheyyochu \u2014 video ki ~0.1M tokens",
    jobQueued: "Edit queue lo undi",
    jobRunSub2: "Konchem time paduthundi. Ready ayyaka ikkade download vasthundi.",
    jobDoneSub2: "Download cheyyi (3 rojulu untundi).",
    jobFailSub2: "Ee edit nee free count lo lekka ledu. Link/file chusi malli try cheyyi.",
    email: "Email",
    phone: "Phone",
    planL: "Plan",
    planFree: "Free",
    planPrem: "Premium (owner/friend)",
    waLogin: "WhatsApp login",
    f0: "Varam ki 0.5M tokens (free)",
    openMenu: "Menu open cheyyi",
    closeMenu: "Menu close cheyyi",
    newChat: "Kotha chat",
    openTabs: "Chats chudu",
    menu: "Main menu",
    heyDivya: "Hey Julie \u2014 matladu",
    quickActions: "Shortcuts",
    sHome: "Home",
    sChat: "Chat",
    sVoice: "Voice assistant",
    sConnect: "Accounts connect",
    sSetup: "Server & API setup",
    sPlan: "Subscription",
    sAdmin: "Admin",
    sDownload: "App download",
    sMemory: "Memory",
    sSettings: "Settings",
    logout: "Logout",
    gChat: "Chat",
    gVoice: "Voice",
    gConnect: "Connect",
    gSetup: "Server setup",
    gPlan: "Plan",
    gDownload: "Download",
    gSettings: "Settings",
    planDesignSub: "Tokens \xB7 weekly first, tarvatha permanent",
    packsT: "Token packs",
    plansT: "Plans",
    buyT: "Buy",
    weeklyResetT: "Weekly reset Monday",
    connectDesignSub: "Accounts connect chesthe Julie pani chesthundhi",
    settingsDesignSub: "App \xB7 account \xB7 privacy",
    setupDesignSub: "Models \xB7 servers \xB7 keys",
    voiceDesignSub: "Matladu, Julie pani chesthundhi",
    appT: "App",
    voiceSettingsT: "Voice settings",
    recentT: "Recent",
    modelsT: "Models",
    serversT: "Servers",
    modelsReadyT: "Models ready",
    tapTalkT: "Tap chesi matladu",
    voiceCmdsSub: "Call \xB7 WhatsApp \xB7 open \xB7 songs \xB7 reminders",
    connectAfterT: "Connect ayina tarvatha",
    connectAfterDesc: "Julie upload, mail, messages anni chat lone chesthundhi. Passwords eppudu chat lo adagadhu.",
    readyT: "ready",
    liveT: "Live",
    backupServerT: "Backup server",
    setupChipT: "Setup",
    chatModelsT: "Chat models",
    videoModelsT: "Video models",
    doneT: "Done",
    screen: (n) => `${n} screen`,
    heySub: "Tap chesi matladu: call, WhatsApp, open, songs, reminders",
    noJob: "Edit emi ledu",
    noJobSub: "Chat lo topic cheppu \u2014 Julie video create chesthundi.",
    online: "Online",
    thinking: "Typing\u2026",
    listening: "Vintunna\u2026",
    releaseToSend: "Vadilithe pamputha",
    typeMsg: "Message\u2026",
    bubblePh: "Julie tho matladu\u2026",
    holdMic: "Mic ni press chesi pattuko, matladu, vadilai.",
    holdToTalk: "Press chesi pattukoni matladu, leda message pampu",
    attachImage: "Image / video pampu",
    emptyTitle: "Julie",
    emptySub: "Chat cheyyi, matladu, leda pani cheppu.",
    s1: "YouTube open cheyyi",
    s2: "Ippudu time entha?",
    s3: "Nuvvu em cheyagalavu?",
    length: "Length",
    jobRun: "Edit jarugutondi",
    jobRunSub: "Konchem time paduthundi. Ready ayyaka ikkade pampistha.",
    jobDone: "Edit ready \u2713",
    jobDoneSub: "Chat lo chudu.",
    jobFail: "Edit fail ayyindi",
    jobFailSub: "Malli try cheyyi.",
    started: "Video start chesa! Ready ayyaka ikkade pampistha.",
    jobReadyAgo: (a) => `${a} kindata ready ayyindhi`,
    jobStartedAgo: (a) => `${a} kindata start ayyindhi`,
    jobFailedAgo: (a) => `${a} kindata fail ayyindhi`,
    tapToTalk: "Tap chesi matladu",
    vIdle: "Tap chesi matladu",
    vWake: '"Hey Julie" kosam vintunna\u2026',
    vListen: "Vintunna\u2026 cheppu",
    vThink: "Alochistunna\u2026",
    vSpeak: "Cheptunna\u2026",
    vNoSR: "Ee phone browser lo voice recognition ledu. Kinda type chesi pampu \u2014 nenu answer istha.",
    vStop: "Aapu",
    vErrNet: "Voice ki internet kavali \u2014 network check chesi malli try cheyyi.",
    vErrNoSpeech: "Vinaledu. Orb tap chesi malli cheppu, leda kinda type cheyyi.",
    vErrMic: "Mic pani cheyyatledu. Browser settings lo mic permission ivvu.",
    vErrLang: "Ee language lo voice recognition ee phone lo ledu. Kinda type cheyyi.",
    vErrGeneric: "Voice start avvaledu. Malli tap cheyyi, leda kinda type cheyyi.",
    vTypePh: "Julie ki type cheyyi\u2026",
    vSend: "Pampu",
    wakeSub: "App screen meeda open unnantha sepu vintundi",
    freeTitle: "Free:",
    freeList: "0.5M free tokens a week, calls, WhatsApp message, apps/sites open, songs, reminders, time, weather, chinna questions.",
    proTitle: "Pro:",
    proList: "unlimited shorts, multi-step agent pani, long research, account automation.",
    voiceHonest: "Julie app open ga, screen meeda unnappude vintundi (web app background lo vinadu). Call/WhatsApp silent ga pampadu: dialer leda WhatsApp ni anni fill chesi open chestundi, nuvvu Call/Send nokkali. Voice recognition browser service (Chrome lo Google) dwara jarugutundi.",
    callBtn: (n) => `Call ${n}`,
    waBtn: "WhatsApp open cheyyi",
    openBtn: (n) => `${n} open cheyyi`,
    playBtn: "YouTube lo vinu",
    openedTab: (n) => `${n} open chesa \u2014 kottha tab lo`,
    openedApp: (n) => `${n} open chesa`,
    openYTApp: "YouTube app open chesa \u2713",
    ytNoApp: "YouTube app open avvaledhu \u2014 browser lo open chesa. Julie Android app install chesi Accessibility on chesthe app lone play chestha.",
    appNoApp: (n) => `${n} app phone lo ledu \u2014 browser lo open chesa.`,
    ytOpening: "YouTube app open chesthunna\u2026",
    waApp: "WhatsApp app open chesa \u2713",
    waNoApp: "WhatsApp app open avvaledhu \u2014 browser lo open chesa.",
    waOpening: "WhatsApp app open chesthunna\u2026",
    waSent: "WhatsApp message pampina \u2713",
    waReady: "WhatsApp open chesa \u2014 message ready ga undi, send ayyindho chat lo chudu",
    bubbleBridgeErr: "Julie app update cheyyi \u2014 bubble bridge pani cheyatledhu",
    updBanner: (v) => `Kotha version ${v} vachindi \u2014 Refresh cheyyi.`,
    updRefresh: "Refresh cheyyi",
    updCheck: "App update check cheyyi",
    updLatest: "App latest version lo undi \u2713",
    bubbleT: "Chat bubble (anni apps meedha)",
    bubbleSub: "Julie bubble vere apps meedha kuda kanipisthundi",
    bubbleNeedApp: "Bubble ki Julie Android app (APK) kavali \u2014 browser lo radhu",
    bubbleNeedPerm: "Settings lo 'Display over other apps' allow cheyyi",
    bubbleOn: "Bubble on ayyindi \u2713",
    bubbleOff: "Bubble off chesa",
    phoneT: "Phone control",
    phoneSub: "Chat tho phone apps ni control cheyyi",
    phoneNeedApp: "Phone control ki Julie Android app (APK) kavali",
    phoneNeedAccess: "Settings \u2192 Accessibility lo Julie ni on cheyyi, tarvatha malli cheppu",
    phoneDone: "Phone lo chesa \u2713",
    phoneFail: "Phone lo cheyyalekapoya \u2014 screen meedha adhi kanipinchaledhu",
    phoneSetBtn: "Accessibility settings open cheyyi",
    phoneOn: "Phone control ready \u2713",
    openBlocked: "Browser open cheyanivvaledu \u2014 kindha link tap cheyyi",
    openOff: "Auto-open off lo undi \u2014 kindha link tap cheyyi",
    calBtn: "Google Calendar lo add cheyyi",
    subBtn: "Plans chudu",
    pickContact: "Contacts nunchi select",
    typeNumber: "Number type cheyyi",
    noNumber: (n) => `${n} number naa daggara ledu. "save ${n} 98xxxxxxxx" ani cheppu, leda contacts nunchi select cheyyi.`,
    askNumber: (n) => `${n} phone number?`,
    saved: (n, x) => `${n} number save chesa (+${x}). Ee phone lo matrame untundi.`,
    remFire: (t2) => `Reminder: ${t2}`,
    notifTitle: "Julie reminder",
    connectNote: "Login page browser lo open avuthundi. Connect ayyaka ikkadiki tirigi raa.",
    connect: "Connect",
    connectedP: "Connected",
    soon: "Tvaralo",
    ytNoChannel: "Connect ayyindhi, kani ee account lo YouTube channel kanipinchaledu",
    connNoAccount: "Connect ayyindhi, kani account kanipinchaledu",
    ytNoChannelShort: "Channel kanipinchaledu",
    connNoAccountShort: "Account kanipinchaledu",
    acctTitle: "Google accounts",
    acctAdd: "\uFF0B Account add cheyyi",
    addAcc: "+ Add acc",
    acctDefault: "Default",
    acctMakeDefault: "Default cheyyi",
    acctRemove: "Remove",
    acctRemoveQ: "Ee account remove cheyala?",
    acctCap: "10 accounts ayipoyayi \u2014 kothadi add cheyalante mundhu okati remove cheyyi.",
    acctYtNone: "YouTube channel ledu",
    acctExpired: "Malli connect cheyyali",
    ytWallShort: "Channel check avvaledu",
    ytWall: "Connect ayyindhi, kani channel check avvaledu (YouTube API wall) \u2014 account ki channel ledhu ani kaadhu, konchem sepu aagi malli chudu",
    acctYtWall: "Channel check avvaledu",
    passTitle: "Secure password card",
    passSub: "Nee provider account password ikkada save cheyyi \u2014 sealed ga untundhi, evariki kanipinchadhu, chat lo eppudu pampaku. Sign-in kavalsinappudu Julie automatic ga vaduthundhi, malli adagadhu.",
    passProvL: "Provider",
    passEmailL: "Email (account email, unte)",
    passL: "Password",
    passPh: "Password ikkada type cheyyi",
    passSave: "Sealed ga save cheyyi",
    passSaved: "Saved \u2713 \u2014 sealed ga undhi",
    passNone: "Inka password save avvaledu.",
    passChain: "Kotha accounts kosam (Julie create chesevi)",
    passDel: "Saved password remove cheyyi",
    passMsgOk: "Save ayyindhi \u2713 \u2014 sealed ga undhi, evariki kanipinchadhu.",
    setupIntro: "Rendu veellu matrame: (1) Automate with Julie \u2014 Julie ne anni setup chesthundhi, nee okka permission tho. (2) Manual \u2014 nee daggara already oka model key unte, kindha Add Model lo ivvu. Anthe.",
    autoTitle: "Automate with Julie",
    modelTitle: "Manual \u2014 Add Model",
    modelSub: "Nee daggara already oka AI model key unte ikkada ivvu \u2014 Julie test chesi save chesthundhi, tarvatha chat ki ade brain avuthundhi. Key ni chat lo pampaku \u2014 ikkada secure card lone ivvu.",
    modelNameL: "Model name",
    modelKeyL: "API key",
    modelNamePh: "udaa: gpt-5 \u2014 lekapothe provider peru: cerebras, groq",
    modelKeyPh: "API key paste cheyyi",
    modelOwn: "Nee key nee own server lone sealed ga untundhi \u2014 andukani adi misuse avvadhu, evariki kanipinchadhu.",
    kaggleTitle: "Kaggle GPU \u2014 fast voice",
    kaggleSub: "Voice fast ga avadaniki free GPU. Julie ne Automate tho nee Kaggle account create cheyyagaladhu (OTP/captcha steps maatrame neeku aduguthundhi) \u2014 leda nuvve kaggle.com lo account create chesi phone verify chesi, Settings \u2192 API \u2192 Create New Token nunchi kaggle.json username + key ikkada paste cheyyi.",
    kaggleUserL: "Kaggle username",
    kaggleKeyL: "API key",
    kaggleUserPh: "Kaggle username",
    kaggleKeyPh: "kaggle.json lo unna key paste cheyyi",
    kaggleNone: "Kaggle inka connect avvaledu.",
    kaggleConnected: (m) => `Kaggle connected \u2713 \u2014 ${m}`,
    kaggleOwn: "Nee Kaggle account, nee key \u2014 sealed ga save avthundhi, evariki kanipinchadhu. Kaggle limit ayithe Julie automatic ga GitHub runners ki switch avthundhi.",
    modelNone: "Inka nee own model save avvaledu.",
    modelConnected: (m) => `Connected \u2713 \u2014 ${m}`,
    keysTitle: (n) => `Nee keys (${n})`,
    keysNone: "Inka keys emi add avvaledu.",
    modelHealthT: (n) => `Chat models: ${n}`,
    modelHealthNone: "Inka models load avvaledu \u2014 kindha Add Model lo oka key okasari paste cheyyi, login avasaram ledu.",
    modelHealthInvalid: (name) => `${name} key pani cheyatledu \u2014 Add Model lo fresh ${name} key okasari paste cheyyi.`,
    memSub: "Julie nee gurinchi em gurthu pettukundho ikkada chudachu \u2014 tappu unte edit chey, avasaram lekunte forget chey.",
    memNotes: "Nuvvu gurthu pettukomanna vi",
    memSummaries: "Paatha conversations summaries",
    memEmpty: "Inka memory emi ledu. Chat lo 'gurthu pettuko\u2026' ani chepthe ikkada kanipisthundhi.",
    memEdit: "Edit",
    memForget: "Forget",
    memSave: "Save",
    memCancel: "Cancel",
    memSaved: "Save ayyindi \u2713",
    memForgot: "Marchipoyindi \u2713",
    memFacts: "Nee details",
    keyWorking: "Working \u2713",
    keyNotWorking: "Pani cheyatledu",
    keySrcManual: "Manual",
    keySrcDivya: "Julie added",
    modelTesting: "Test chesthunna\u2026",
    tcTitle: "Take Control \u2014 sign-in screen",
    tcHint: "Ee screen Julie browser dhi. Screen meeda tap chesi, kindha box lo type chesi sign in cheyu \u2014 ayyaka paina 'Nenu chesa \u2713' nokku.",
    tcTypeBtn: "Type cheyyi",
    tcPh: "Ikkada type cheyyi\u2026",
    googleRow: "Continue with Google",
    googleSub: "Nee email ni setup ki vaadutham",
    continueGoogle: "Continue",
    orLoginPw: "leda",
    consent: "Naa keys ni Julie encrypt chesi save chesi, naa requests kosam matrame vaadadaniki permission istunna.",
    guideBtn: "\u{1F50A} Voice tho manual setup",
    needConsent: "Julie thane cheyyanivva? Anni steps thane chesthundhi \u2014 code adigithe matrame nuvvu type chesthav.",
    allow: "Allow",
    cancel: "Cancel",
    save: "Save",
    next: "Next step",
    done: "Ayyindi",
    delData: "Naa data delete cheyyi",
    delDataConfirm: "Nee account, chats, tokens \u2014 anni delete avthayi. Ee action ni venakki theeyalem. Confirm cheyala?",
    delDataDone: "Nee data delete chesam.",
    templateLabel: "Style template",
    stepNot: "Inka ledu",
    stepOk: (w) => `Connected${w ? " \xB7 " + w : ""}`,
    stepFail: "Test fail",
    oneTap: "One-tap connect",
    openCreate: "Open & key create",
    pasteKey: "Key ikkada paste cheyyi",
    paste: "Paste",
    testSave: "Test & save",
    test: "Test",
    remove: "Remove",
    oauthSoon: "OAuth login tvaralo; ippudu token paste cheyyi.",
    foundKey: (n, l) => `${n} key dorikindi (\u2026${l}). Save cheyyana?`,
    keySaved: (n) => `${n} key save ayyindi, test pass.`,
    keyBad: (n) => `Idi ${n} key laaga ledu.`,
    guideStep: (n, d) => `${n} manual step. ${d} Nee daggara key unte ikkada paste cheyyi \u2014 leda one-tap setup tho Julie anni chesthundhi.`,
    guideReturn: "Key copy chesava? Clipboard nunchi chustunna.",
    guidePaste: "Key ni box lo paste chesi Test & save nokku.",
    guideDone: "Anni steps ayyayi. Super!",
    guideNextQ: (n) => `Next: ${n}. Continue cheyyana?`,
    serverTitle: "Nee sontha server: ",
    serverText: "Okka Allow ivvu \u2014 token card kindhane undhi, token save cheyyagane server setup thane start avthundhi. Progress ikkade live ga kanipisthundhi.",
    serverShifted: (n) => `Ready chesa \u2014 Julie continue avthundhi.`,
    serverBack: "Server 1 malli work avthundhi \u2014 venakki vachesa.",
    serverLogin: "Backup server meedha login avvu \u2014 nee main session safe gane undi.",
    serverPoolT: "Nee servers (auto-shift)",
    serverSetupBtn: "Backup server setup cheyu",
    serverSetupAsk: "Nee sontha free Cloudflare account lo Julie oka backup server setup chesthundhi. Nuvvu okkasari sign-in cheyali, migilina anni Julie chesthundhi. Allow chesthava?",
    serverSetupStart: "Backup server setup start chesa \u2014 sign-in step vasthe app lone chupistha.",
    serverNone: "Julie thana backup thane ready chesukuntundhi.",
    serverActive: "ippudu idhe work avthundhi",
    serverDown: "down",
    d_openrouter: "Free AI models tho brain (backup).",
    d_groq: "Fast brain + voice-to-text.",
    d_gemini: "Images/screenshots chadavadaniki.",
    d_cloudflare: "Nee sontha server (Worker) kosam.",
    d_github: "Video machine (Actions) kosam.",
    d_huggingface: "AI models/voices kosam.",
    planNow: (p, bal) => `Nee plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} \u2014 video ki ~0.1M tokens; tokens unte enni videos ina cheyyochu.`,
    freePlan: "Free",
    f1: "Voice commands: call, WhatsApp, open apps, songs, reminders, time, weather",
    f2: "Chat & chinna questions",
    f3: "Blind users kosam voice-first mode",
    f4: "Nee sontha API keys vaadochu",
    p1: "Unlimited video edits",
    p2: "Multi-step agent pani, long research",
    p3: "Account automation (post/upload \u2014 nee OK tho)",
    priceSoon: "Price: tvaralo",
    comingSoon: "Tvaralo vasthundi",
    noPayNote: "Ippudu payments levu. Pro ready ayyaka cheptham.",
    payMethodT: "Payment method",
    payNone: "Inka payment method add cheyyalehu",
    payNoneShort: "Ledhu",
    payNotConnected: "Payment inka connect avvaledu",
    payAdd: "Payment method add cheyyi",
    paySetupNote: "Card details Julie lo eppudu collect cheyyamu. Card provider hosted secure page lone enter cheyyali.",
    payNotReady: "Payment provider inka connect avvalehi \u2014 owner provider account/KYC setup ayyaka hosted secure page open avthundhi. Card details ikkada ivvaku.",
    payFeeNote: "Razorpay fee thakkuva (2% + GST). Direct UPI 0% kaani manual verify \u2014 tarvatha option.",
    payProcessing: "Payment process avthundhi\u2026",
    payDone: "Payment ayithe tokens permanent ga add avthayi.",
    paySuccess: "Payment success \u2014 tokens add ayyayi.",
    payFailed: "Payment fail ayindhi. Tokens em deduct avvaledhu.",
    payCancelled: "Payment cancel ayindhi. Tokens em deduct avvaledhu.",
    payReady: "Razorpay connect ayindhi",
    payTestMode: "Test mode lo undhi \u2014 real payment work avvadhu. Live keys pettali.",
    needField: "Mundu details enter cheyu.",
    payPhoneNeeded: "Payment ki phone number link cheyyali \u2014 profile lo phone verify chesi malli try cheyu.",
    payKeysT: "Payment keys (secure card)",
    payKeysSub: "Razorpay / Cashfree keys ikkada enter cheyu. Keys sealed ga save avthayi, evariki kanipinchavu. Chat lo keys eppudu pampaku.",
    payKeysIdL: "Key ID",
    payKeysSecL: "Secret key",
    payKeysWhL: "Webhook secret (optional)",
    payKeysSave: "Keys save cheyu",
    payKeysSaved: "Keys save ayyayi \u2713 \u2014 sealed ga unnayi.",
    payKeysBad: "Keys sariga ivvu \u2014 Key ID + Secret key rendu kavali.",
    payKeysIncomplete: "Secret key incomplete ga undhi \u2014 Razorpay dialog nundi full Secret copy chesi malli save cheyu.",
    currentPlan: "Current plan",
    payPickPack: "Painunna pack nokku \u2014 Razorpay secure page open avthundhi.",
    payKeysAdminOnly: "Admin account tho login ayyi keys save cheyu.",
    payKeysNet: "Server reach avvaledu. Malli try cheyu.",
    planAdminKeys: "Payment keys pettali (Admin)",
    adminLockedT: "Admin access",
    adminChecking: "Admin access check chesthunna\u2026",
    adminLockedMsg: (a) => `Ee account ki Admin access ledhu${a ? " (" + a + ")" : ""}. Admin account tho login avvu.`,
    adminCheckFail: "Admin access check avvaledhu. Internet chusi malli try cheyu.",
    adminRecheck: "Malli check cheyu",
    installNow: "App install cheyyi",
    installed: "Julie ee device lo already app laaga install ayyindi \u2713",
    canInstall: "Ee browser lo one-tap install undi.",
    cantPrompt: "Ee browser auto install chupinchadu \u2014 kinda steps follow avvu.",
    notApk: "Idi browser nunchi app laaga install avuthundi (PWA). Play Store APK kaadu.",
    and1: "Chrome lo ee page open cheyyi.",
    and2: 'Paina "App install cheyyi" nokku, leda menu (\u22EE) \u2192 "Install app" / "Add to Home screen".',
    and3: "Home screen lo Julie icon vasthundi.",
    ios1: "Safari lo ee page open cheyyi.",
    ios2: 'Share (\u25A1\u2191) nokku \u2192 "Add to Home Screen".',
    ios3: '"Add" nokku. Home screen nunchi open cheyyi.',
    pc1: "Chrome/Edge address bar lo install icon (\u2295 / monitor) nokku.",
    pc2: 'Leda menu \u2192 "Install Julie" / "Apps \u2192 Install this site as an app".',
    language: "Language",
    voiceReplies: "Voice replies",
    voiceRepliesSub: "Mic lo adigithe Julie gattiga reply chestundi",
    voiceFirst: "Voice-first mode",
    voiceFirstSub: "Prathi result gattiga cheptundi, answer tarvatha malli vintundi (blind users kosam)",
    blindMode: "Blind Mode",
    blindModeSub: "Anni voice tho \u2014 pedha buttons, high contrast, captcha guide, voice signup",
    theme: "Theme",
    auto: "Auto",
    light: "Light",
    dark: "Dark",
    connected: "Connected accounts",
    inviteTitle: "Friends ni invite cheyyi",
    inviteSub: "Okkaru join aithe iddariki 1M tokens (10 shorts leda 1\xD7 10-min video). Pool tokens expire avvavu.",
    copy: "Copy",
    redeem: "Redeem",
    inviteStatus: (i, e) => `${i} invites \xB7 ${fmtTok(e || 0)} tokens vachayi`,
    tokSub: (w, p, v, d) => `Week lo ${fmtTok(w)} tokens migilayi \xB7 permanent ${fmtTok(p)} \xB7 video ki ~0.1M tokens \xB7 reset ${d}`,
    wkTokT: "Weekly tokens",
    permTokT: "Permanent tokens",
    permNever: "Permanent tokens expire avvavu",
    voiceSignup: "Voice tho signup cheyyi",
    voiceIncluded: "Voice assistant included \u2014 anni plans lo",
    tokensL: "Tokens",
    userIdL: "Nee ID",
    waConnect: "WhatsApp connect cheyyi",
    quickActionsT: "Quick actions",
    tokTotalL: "Motham tokens",
    setupHeroPaused: (n) => `Setup paused \u2014 ${n} kosam nee okka tap kavali`,
    setupHeroWaiting: "Setup \u2014 verification mail kosam waiting, Julie ye open chesthundhi",
    setupProgress: (a, b) => `${a}/${b} models ready ayyayi`,
    setupNow: "Ippudu jaruguthundhi",
    setupModelsAdded: "Models add ayyayi",
    setupServersAdded: "Servers add ayyayi",
    setupKeysAdded: "Keys add ayyayi",
    setupNext: "Tarvatha",
    setupDemoT: "How to setup \u2014 demo video",
    setupDemoSub: "Okka Allow tho Julie models + servers setup chesthundhi. Progress ikkade live ga kanipisthundhi.",
    inviterModelsNote: "Nee own models inka ready avvaledhu \u2014 invite chesina user models tho pani chesthunna. Nee keys ready ayyaka automatic ga nee models ke shift avutha.",
    capDone: "Captcha solve chesa \u2713",
    capNo: "Sare, solve cheyaledu.",
    capAskShot: "Captcha screenshot pampu, nenu chadivi answer cheptha.",
    blindHello: "Blind Mode on. Anni voice tho cheptha.",
    netErr: "Network problem. Malli try cheyyi.",
    micDenied: "Mic permission ivvu (browser settings lo).",
    noRec: "Ee browser lo voice record avvadu.",
    loggedIn: (n) => `${n} tho login`,
    orDone: "OpenRouter connect ayyindi \u2713",
    orFail: "OpenRouter connect avvaledu.",
    voicePick: "Voice (Julie gonthu)",
    voiceLoading: "Voices load avthunnayi\u2026 (modati sari ~90 MB download)",
    voiceMaking: "Voice tayyor avthundhi\u2026",
    lvMiniT: "Floating message box",
    lvMiniSub: "Live view paina chinna message box \u2014 page nunchi bayataki rakunda Julie tho matladachu",
    lvMiniPh: "Julie ki message\u2026",
    lvMiniSent: "Julie ki pampina \u2713",
    voiceReady: "Voices ready \u2713 (Kokoro)",
    voiceLoadFail: "Voices load avvaledhu \u2014 internet check chesi malli try cheyyi. Ippudu system voice tho matladthunna.",
    voiceRetry: "Voices malli load cheyyi",
    voiceRetryNote: "Kokoro load avvaledhu \u2014 ippudu phone system voice matrame play avthundhi, andhuke anni voices okela vinipisthayi.",
    voicePlayedSystem: (l) => `Ee voice Kokoro kadhu \u2014 phone system voice (${l}) tho play ayyindhi. Kokoro load ayyaka selected voice vintundhi.`,
    voiceNoVoice: "Voice play avvaledhu \u2014 Kokoro load avvaledhu, phone lo voice kuda ledu. Internet check cheyyi.",
    voiceSample: "Ee voice tho matladutha.",
    voiceHouseNote: "Idhi Julie sontha voice \u2014 sample approve chesina recording ye, as-it-is.",
    voiceHouseDown: "Julie voice ippudu andubatulo ledhu \u2014 cheppakunda vere voice ki marchanu.",
    voiceDiviFallback: "Divi voice ippudu raaledhu \u2014 phone voice tho explanation continue chesthunna, steps sync lone untayi.",
    voiceVisualOnly: "Voice ippudu ledu \u2014 visual steps matrame chupisthunna.",
    lecCapStyleT: "Caption style select cheyu",
    lecCapPosT: "Captions ekkada undali?",
    lecBgmT: "Topic ki saraina background music add cheyu",
    lecMakeVideo: "Video cheyu",
    lecCapKaraoke: "Karaoke highlight",
    lecCapBold: "Bold pop",
    lecCapMinimal: "Minimal clean",
    lecCapMarker: "Yellow marker",
    lecCapType: "Typewriter",
    lecPosBottom: "Kinda",
    lecPosTop: "Paina",
    lecPosCenter: "Madhyalo",
    lecCapPreview: "Ee style lo captions ila untayi",
    vChild: "Pillalu",
    vTeen: "Teenage",
    vAdult: "30\u201360",
    vElder: "60+ peddalu",
    vFemale: "Female",
    vMale: "Male",
    gsAsk: "Setup cheyala? Julie anni setup chesthundhi \u2014 accounts, API keys, server \u2014 neeku emi cheyalsina pani undadhu.",
    gsDeclined: "Sare, setup cheyaledu. Chat panichesthundi \u2014 setup kavali ante Setup screen lo eppudaina start cheyochu.",
    gsStopped: "Sare, ikkada aapesthunna. Setup screen lo continue cheyochu.",
    gsVerifyAsk: "Verification mail vachindhi \u2014 link Julie ne open chesthundhi, migilina anni nene chestha.",
    sPost: "YouTube post",
    postIntro: "Edit chesina video ni YouTube lo post cheyyi. Title, description, tags ivvu, schedule kuda set cheyochu.",
    postVideo: "Video (job id leda link)",
    postJobPh: "Job id leda video link",
    postTitle: "Title",
    postDesc: "Description",
    postTags: "Tags (comma tho)",
    postTagsPh: "julie, ai, video",
    postPrivacy: "Privacy",
    postSchedule: "Schedule (optional)",
    postThumb: "Thumbnail (optional)",
    postBtn: "YouTube lo post cheyyi",
    postDone: "Post ayyindi \u2713",
    postViews: "Views",
    postLikes: "Likes",
    postComments: "Comments",
    postNeedVideo: "Video job id leda link ivvu.",
    sHistory: "Naa activity",
    gHistory: "Naa activity",
    histIntro: "Nee videos mariyu lecture rooms anni ikkade. Video download cheyochu; lecture room ni captions tho video ga kuda download cheyochu.",
    histEmpty: "Inka emi ledu. Chat lo video attach cheyyi leda lecture adugu.",
    histWatch: "Chudu / Download",
    histUpload: "Upload cheyu",
    histDone: "Ready",
    histFail: "Fail ayyindi",
    histEditing: "Edit avthondi",
    actSecVideos: "Videos",
    actSecLectures: "Lecture rooms",
    lecOpen: "Lecture open cheyu",
    lecDownload: "Captions tho video download",
    lecMaking: "Lecture video thayaravthondi\u2026",
    lecFail: "Lecture video fail ayyindi \u2014 malli try cheyu",
    lecSteps: (n) => `${n} steps`,
    setupOneTap: "One-tap setup start cheyyi (okka permission)",
    setupConsent: "Okka permission tho Julie anni chesthundhi \u2014 accounts create cheyyadam, API keys theeskovadam, captchas solve cheyyadam, server setup \u2014 anni Julie ne chesthundhi. Neeku emi cheyalsina pani undadhu.",
    setupHowT: "Setup ela work avthundhi?",
    setupHowDivyaT: "Julie chesthundhi: ",
    setupHowDivya: "accounts create cheyyadam, API keys theeskovadam, captchas solve cheyyadam, Cloudflare server setup cheyyadam \u2014 anni Julie ne chesthundhi, nee okka permission tho.",
    setupHowYouT: "Neeku okkasari matrame: ",
    setupHowAfterT: "Tarvatha: ",
    setupHowAfter: "setup ayyaka Julie chat lo neeku chepthundhi \u2014 appudu nunchi Julie nee accounts tho panichesthundi.",
    setupHowNote: "Julie anni chesthundhi \u2014 nee permission tho. SMS code thappa, neeku emi cheyalsina pani undadhu \u2014 verification link Julie ne open chesthundhi.",
    setupStepNote: "Kindha prathi step ki state untundhi: Connected = key save ayyindhi \u2713 \xB7 Waiting on you = SMS code, leda email link (Julie ne open chesthundhi) matrame kavali \xB7 Not set = inka cheyyaledu \xB7 Test fail = key work avvatledhu, malli try cheyyi.",
    stepWaiting: "Wait chesthundhi \u2014 SMS code, leda email link (Julie open chesthundhi)",
    stepYouDo: "Ee step ni Julie chesthundhi \u2014 neeku emi cheyalsina pani ledu.",
    setupNeedEmail: "Kotha accounts kosam email kavali \u2014 Profile lo email set cheyyi.",
    setupOpen: "Browser lo open cheyyi",
    liveBtn: "Browser open cheyyi",
    liveTitle: "Julie browser \u2014 live",
    liveWaiting: "Browser frame kosam wait chesthunna\u2026",
    setupStop: "Stop task",
    setupTake: "Take control",
    handBack: "Hand back",
    setupContinue: "Continue",
    setupDone: "Setup ayyindhi \u2713",
    setupRunning: "Setup nadusthundhi\u2026",
    setupPaused: "Pause ayyindhi \u2014 nee okka tap kosam aagindhi.",
    setupFailed: "Setup fail ayyindhi.",
    setupStalled: "Setup aagipoyindhi",
    setupStalledSub: "30 nimishalu nunchi progress ledu \u2014 setup machine aagipoyindhi emo. Retry chesi malli start cheyyi.",
    setupStepStalled: "Aagipoyindhi \u2014 progress ledu",
    setupRetry: "Setup malli cheyu",
    setupAsk: "Setup cheyala? Julie anni setup chesthundhi \u2014 accounts, API keys, server \u2014 neeku emi cheyalsina pani undadhu.",
    setupAllow: "Setup cheyu",
    setupDoneMsg: "Setup run ayipoyindhi \u2014 servers status Setup screen lo chudu",
    setupFeedLine: "Setup status motham Setup screen lone undhi \u2014 chat lo okka line matrame.",
    setupStepDone: "Ayyindhi \u2713",
    setupStepRunning: "Jarugutondhi\u2026",
    setupStepPaused: "Nee okka tap kosam aagindhi",
    setupStepFailed: "Fail ayyindhi \u2014 migilina steps tho continue chesthunna",
    setupPauseEmail: "Verification link nee email ki vachindhi \u2014 link ni nuvvu tap cheyyaku, Julie ne link open chesi sign in avthundhi.",
    gmailConsentT: "Gmail permission kavali",
    gmailConsentLine: "Gmail read permission kavali \u2014 okkasari allow cheyu, Julie thane verification mail chadivi setup continue chesthundhi.",
    gmailAllowBtn: "Gmail allow cheyyi",
    gmailWaitMail: "Verification mail kosam chusthunna \u2014 mail vachaka Julie thane link open chesthundhi.",
    lvMailNoToken: "Julie ki nee Gmail permission ledhu \u2014 anduke verification link thane theesukolekunda undhi. Setup screen lo 'Gmail allow cheyyi' okkasari tap cheyyi \u2014 tarvatha link Julie ne open chesthundhi. (Runner wait chesthundhi.)",
    gmailReadErr: "Gmail chadavaledhu \u2014 malli try chesthunna.",
    setupPauseSms: "Phone ki vachina SMS code ni ikkada ivvu, migilina anni nene chestha.",
    setupDidIt: "Nenu chesa \u2713",
    setupPauseSignin: "Sign-in kavali \u2014 'Take control' tho Julie browser lo sign in cheyu, tarvatha 'Nenu chesa \u2713' nokku.",
    setupPauseCaptcha: "Image challenge vachindhi \u2014 'Take control' tho okkasari chusi continue cheyu.",
    setupParkedLine: "Ee okka step nee kosam wait chesthondhi \u2014 migilina models continue avthayi.",
    autoLogT: "Julie thane chesina setup \u2014 auto log",
    openYT: "YouTube open cheyyi",
    setupYouEmail: "Verification link nee email ki vachindhi \u2014 link ni nuvvu tap cheyyaku, Julie ne link open chesi sign in avthundhi.",
    setupYouSms: "Phone ki vachina SMS code ni okkasari ivvu \u2014 migilina anni nene chestha.",
    capSolving: "Captcha vachindhi \u2014 Julie ne solve chesthundhi, nee permission tho.",
    capNeedTap: "Image challenge aithe okka tap cheppu, nenu solve chestha.",
    browseT: "\u{1F310} Browser pani",
    browseRunningT: "\u{1F310} Browse nadusthundhi\u2026",
    browseDoneT: "\u{1F310} Browse ayipoyindhi \u2713",
    browseFailT: "\u{1F310} Browse complete avvaledu",
    browsePausedT: "\u{1F310} Browse pause \u2014 nee okka step kavali"
  },
  en: {
    skip: "Skip to content",
    numLabel: "WhatsApp number",
    codeLabel: "6-digit code",
    loginSub: "Enter your WhatsApp number. The code comes on WhatsApp.",
    loginSub2: "Your personal AI.",
    loginWays: "Ways to log in",
    tabLogin: "Log in",
    tabSignup: "Sign up",
    tabWa: "WhatsApp",
    idLabel: "Email or phone number",
    idPh: "Email or phone number",
    pwLabel: "Password",
    newPwLabel: "Password (8+ characters)",
    nameLabel: "Your name",
    emailLabel: "Email",
    phoneLabel: "Phone (WhatsApp) \u2014 optional",
    showPw: "Show password",
    logIn: "Log in",
    forgot: "Forgot password?",
    createAcct: "Create account",
    suHint: "New accounts start on the Free plan.",
    forgotT: "Reset password",
    forgotSub: "Enter your email or verified phone. Email gets an email code; phone gets a WhatsApp code.",
    fgWaBtn: "Send WhatsApp code instead",
    sendResetCode: "Send reset code",
    backLogin: "Back to log in",
    setPw: "Set new password",
    rsSentTo: (n) => `Code sent on WhatsApp to ${n}.`,
    rsSentEmail: (n) => `Code sent by email to ${n}.`,
    fgNoChannel: "This account has no linked WhatsApp phone and an email code can't be sent right now. Log in with Google and change the password in Profile, or ask the Julie owner for help.",
    verifyPhoneT: "Verify phone",
    pvSentTo: (n) => `We sent a 6-digit code on WhatsApp to ${n}.`,
    later: "Later",
    needId: "Enter your email or phone.",
    needPw: "Enter your password.",
    need10: "Enter a 10-digit number.",
    triesLeft: (n) => ` (${n} tries left)`,
    netBlockedT: "Can't reach Julie's server.",
    netBlocked: "Your network may be blocking Julie's server. Julie can fix the DNS herself \u2014 you don't type anything.",
    offline: "You're offline. Check your connection and try again.",
    retry: "Try again",
    checking: "Checking\u2026",
    backOnline: "Back online \u2713",
    dnsHelp: "Julie, fix it",
    msgSending: "Sending\u2026",
    queueSent: "Queued message sent \u2713",
    serverLimitT: "One moment.",
    serverLimit: "Getting ready — please wait a little, work continues.",
    serverErrT: "Julie's server has a problem.",
    serverErr: "This is not your network \u2014 the server isn't answering. Wait a little and try again.",
    tokLoading: "Loading tokens\u2026",
    tokUnavailable: "Tokens can't be shown right now \u2014 the server isn't answering.",
    tokUnavailableLimit: "Tokens can't be shown right now — check again in a little while.",
    account: "Account",
    phoneOk: (n) => `Phone: ${n} \u2713 verified`,
    phoneNone: "No phone linked. Link one to log in by phone and reset your password.",
    phonePend: (n) => `Phone ${n}: not verified yet.`,
    sendCode: "Send code",
    phoneLinked: "Phone linked \u2713",
    delAcct: "Delete account",
    delWarn: "This deletes your account, login and app chat history. Confirm with your password.",
    delConfirm: "Confirm delete",
    deleted: "Account deleted.",
    getCode: "Send code",
    verify: "Log in",
    codeHint: 'No code? Send "login" to Julie on WhatsApp.',
    changeNum: "Change number",
    codeSentTo: (n) => `Code sent on WhatsApp to +${n}.`,
    waitCode: "Code already sent. Check WhatsApp.",
    sProfile: "Profile",
    tHome: "Home",
    tVoice: "Voice",
    tChat: "Chat",
    tSetup: "Setup",
    tPlan: "Plan",
    tabsLabel: "Main tabs",
    openProfile: "Open profile",
    editsLeftT: "Tokens",
    notVerified: "not verified",
    quotaSub: (left, l) => `Token balance \u2014 a video costs ~0.1M tokens \xB7 resets Monday`,
    unlimited: "Unlimited",
    unlimitedSub: "Owner/friend \u2014 no limit",
    tooBig: "This file is over 24 MB. Attach a video under 24 MB.",
    attachVideoMsg: "Edit this video in chat",
    attachChatNote: "Will edit in chat",
    addMenuLabel: "Add",
    addGallery: "Gallery",
    addVideos: "Videos",
    addImages: "Images",
    addFiles: "Files",
    addPlugins: "Plugins",
    pluginStyles: "Video styles",
    pluginVoice: "Voice tools",
    attachFileMsg: "Look at this file and tell me",
    dmTitle: "Instagram DM automation",
    dmConnectStep: "DM automation needs the Instagram messaging permission \u2014 reconnect Instagram once. Until then, drafts stay queued.",
    dmCheck: "Check now",
    dmRules: "Rules",
    dmAddRule: "Add rule",
    dmRuleName: "Rule name",
    dmKeyword: "Keyword (in comment)",
    dmTemplate: "DM template ({name} works)",
    dmAutoSend: "Allow auto-send for this rule",
    dmSave: "Save",
    dmQueue: "Send queue",
    dmApprove: "Send",
    dmDiscard: "Discard",
    dmEmpty: "Queue is empty",
    dmDraft: "Draft \u2014 sends after connect",
    dmRate: "Instagram limit \u2014 wait a while",
    dmTypeKeyword: "Keyword comment",
    dmTypeWelcome: "Welcome",
    dmTypeFaq: "FAQ reply",
    dmOnOff: "DM automation",
    editsLine: (left, l) => "With tokens you can make any number of videos \u2014 a video costs ~0.1M tokens",
    jobQueued: "Edit is queued",
    jobRunSub2: "This takes a few minutes. The download appears here when it's ready.",
    jobDoneSub2: "Download it (kept for 3 days).",
    jobFailSub2: "This one didn't count toward your free edits. Check the link/file and try again.",
    email: "Email",
    phone: "Phone",
    planL: "Plan",
    planFree: "Free",
    planPrem: "Premium (owner/friend)",
    waLogin: "WhatsApp login",
    f0: "0.5M free tokens a week",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    newChat: "New chat",
    openTabs: "Chats",
    menu: "Main menu",
    heyDivya: "Hey Julie \u2014 talk",
    quickActions: "Shortcuts",
    sHome: "Home",
    sChat: "Chat",
    sVoice: "Voice assistant",
    sConnect: "Connect accounts",
    sSetup: "Server & API setup",
    sPlan: "Subscription",
    sAdmin: "Admin",
    sDownload: "Download app",
    sMemory: "Memory",
    sSettings: "Settings",
    logout: "Log out",
    gChat: "Chat",
    gVoice: "Voice",
    gConnect: "Connect",
    gSetup: "Server setup",
    gPlan: "Plan",
    gDownload: "Download",
    gSettings: "Settings",
    planDesignSub: "Tokens \xB7 weekly first, then permanent",
    packsT: "Token packs",
    plansT: "Plans",
    buyT: "Buy",
    weeklyResetT: "Weekly reset Monday",
    connectDesignSub: "Connect accounts and Julie does the work",
    settingsDesignSub: "App \xB7 account \xB7 privacy",
    setupDesignSub: "Models \xB7 servers \xB7 keys",
    voiceDesignSub: "Speak, Julie does the work",
    appT: "App",
    voiceSettingsT: "Voice settings",
    recentT: "Recent",
    modelsT: "Models",
    serversT: "Servers",
    modelsReadyT: "Models ready",
    tapTalkT: "Tap and speak",
    voiceCmdsSub: "Call \xB7 WhatsApp \xB7 open \xB7 songs \xB7 reminders",
    connectAfterT: "After connecting",
    connectAfterDesc: "Julie uploads, mail and messages \u2014 all from chat. Passwords are never asked in chat.",
    readyT: "ready",
    liveT: "Live",
    backupServerT: "Backup server",
    setupChipT: "Setup",
    chatModelsT: "Chat models",
    videoModelsT: "Video models",
    doneT: "Done",
    screen: (n) => `${n} screen`,
    heySub: "Tap and speak: call, WhatsApp, open, songs, reminders",
    noJob: "No edit yet",
    noJobSub: "Tell me a topic in chat \u2014 Julie creates the video.",
    online: "Online",
    thinking: "Typing\u2026",
    listening: "Listening\u2026",
    releaseToSend: "Release to send",
    typeMsg: "Message\u2026",
    bubblePh: "Chat with Julie\u2026",
    holdMic: "Press and hold the mic, speak, then let go.",
    holdToTalk: "Press and hold to talk, or send message",
    attachImage: "Send image or video",
    emptyTitle: "Julie",
    emptySub: "Chat, talk, or give me a task.",
    s1: "Open YouTube",
    s2: "What time is it?",
    s3: "What can you do?",
    length: "Length",
    jobRun: "Editing your video",
    jobRunSub: "This takes a few minutes. I'll send it here when ready.",
    jobDone: "Edit ready \u2713",
    jobDoneSub: "Watch it in chat.",
    jobFail: "Edit failed",
    jobFailSub: "Try again.",
    started: "Video started! I'll send it right here when ready.",
    jobReadyAgo: (a) => `ready ${a} ago`,
    jobStartedAgo: (a) => `started ${a} ago`,
    jobFailedAgo: (a) => `failed ${a} ago`,
    tapToTalk: "Tap to talk",
    vIdle: "Tap to talk",
    vWake: 'Listening for "Hey Julie"\u2026',
    vListen: "Listening\u2026 go ahead",
    vThink: "Thinking\u2026",
    vSpeak: "Speaking\u2026",
    vNoSR: "Voice recognition isn't supported in this browser. Type below instead \u2014 I'll still answer.",
    vStop: "Stop",
    vErrNet: "Voice needs internet \u2014 check your network and try again.",
    vErrNoSpeech: "I didn't hear that. Tap the orb and try again, or type below.",
    vErrMic: "The microphone isn't working. Allow mic access in browser settings.",
    vErrLang: "Voice recognition for this language isn't on this phone. Type below instead.",
    vErrGeneric: "Voice couldn't start. Tap again, or type below.",
    vTypePh: "Type to Julie\u2026",
    vSend: "Send",
    wakeSub: "Listens only while the app is open on screen",
    freeTitle: "Free:",
    freeList: "0.5M free tokens a week, calls, WhatsApp messages, open apps/sites, songs, reminders, time, weather, short questions.",
    proTitle: "Pro:",
    proList: "unlimited shorts, multi-step agent tasks, long research, account automation.",
    voiceHonest: "Julie listens only while the app is open on screen (a web app can't listen in the background). It can't call or send WhatsApp silently: it opens the dialer or WhatsApp with everything filled in, and you tap Call or Send. Speech recognition runs through the browser's service (Google in Chrome).",
    callBtn: (n) => `Call ${n}`,
    waBtn: "Open WhatsApp",
    openBtn: (n) => `Open ${n}`,
    playBtn: "Listen on YouTube",
    openedTab: (n) => `Opened ${n} in a new tab`,
    openedApp: (n) => `Opened ${n}`,
    openYTApp: "Opened the YouTube app \u2713",
    ytNoApp: "The YouTube app didn't open \u2014 opened in the browser instead. Install the Julie Android app and turn on Accessibility so I can play it in the app.",
    appNoApp: (n) => `${n} app isn't on this phone \u2014 opened in the browser instead.`,
    ytOpening: "Opening the YouTube app\u2026",
    waApp: "Opened the WhatsApp app \u2713",
    waNoApp: "The WhatsApp app didn't open \u2014 opened in the browser instead.",
    waOpening: "Opening the WhatsApp app\u2026",
    waSent: "WhatsApp message sent \u2713",
    waReady: "Opened WhatsApp \u2014 the message is ready; check the chat to confirm it sent",
    bubbleBridgeErr: "Update the Julie app \u2014 the bubble bridge is not responding",
    updBanner: (v) => `New version ${v} is out \u2014 refresh to get it.`,
    updRefresh: "Refresh",
    updCheck: "Check for app updates",
    updLatest: "App is on the latest version \u2713",
    bubbleT: "Chat bubble (over other apps)",
    bubbleSub: "Julie's bubble stays visible over other apps",
    bubbleNeedApp: "The bubble needs the Julie Android app (APK) \u2014 it can't work in a browser",
    bubbleNeedPerm: "Allow 'Display over other apps' in Settings",
    bubbleOn: "Bubble is on \u2713",
    bubbleOff: "Bubble turned off",
    phoneT: "Phone control",
    phoneSub: "Control your phone's apps by chat",
    phoneNeedApp: "Phone control needs the Julie Android app (APK)",
    phoneNeedAccess: "Turn Julie on in Settings \u2192 Accessibility, then ask again",
    phoneDone: "Done on your phone \u2713",
    phoneFail: "Couldn't do it on the phone \u2014 it wasn't visible on screen",
    phoneSetBtn: "Open Accessibility settings",
    phoneOn: "Phone control ready \u2713",
    openBlocked: "Browser blocked it \u2014 tap the link below",
    openOff: "Auto-open is off \u2014 tap the link below",
    calBtn: "Add to Google Calendar",
    subBtn: "See plans",
    pickContact: "Pick from contacts",
    typeNumber: "Type number",
    noNumber: (n) => `I don't have ${n}'s number. Say "save ${n} 98xxxxxxxx", or pick from contacts.`,
    askNumber: (n) => `${n}'s phone number?`,
    saved: (n, x) => `Saved ${n} (+${x}). It stays on this phone only.`,
    remFire: (t2) => `Reminder: ${t2}`,
    notifTitle: "Julie reminder",
    connectNote: "Sign-in opens in your browser. Come back here when done.",
    connect: "Connect",
    connectedP: "Connected",
    soon: "Soon",
    ytNoChannel: "Connected, but no YouTube channel found on this account",
    connNoAccount: "Connected, but no account found",
    ytNoChannelShort: "No channel found",
    connNoAccountShort: "No account found",
    acctTitle: "Google accounts",
    acctAdd: "\uFF0B Add account",
    addAcc: "+ Add acc",
    acctDefault: "Default",
    acctMakeDefault: "Make default",
    acctRemove: "Remove",
    acctRemoveQ: "Remove this account?",
    acctCap: "10 accounts connected \u2014 remove one first to add another.",
    acctYtNone: "No YouTube channel",
    acctExpired: "Reconnect needed",
    ytWallShort: "Channel not verified",
    ytWall: "Connected, but the channel could not be verified (YouTube API wall) \u2014 this does not mean the account has no channel; check again later",
    acctYtWall: "Channel not verified",
    passTitle: "Secure password card",
    passSub: "Save your provider-account password here \u2014 it stays sealed, is never shown, and must never be sent in chat. When a sign-in needs it, Julie uses it automatically and never asks again.",
    passProvL: "Provider",
    passEmailL: "Email (the account email, if any)",
    passL: "Password",
    passPh: "Type the password here",
    passSave: "Save sealed",
    passSaved: "Saved \u2713 \u2014 sealed",
    passNone: "No password saved yet.",
    passChain: "For new accounts Julie creates",
    passDel: "Remove saved password",
    passMsgOk: "Saved \u2713 \u2014 sealed, never shown to anyone.",
    setupIntro: "Just two ways: (1) Automate with Julie \u2014 Julie sets up everything itself, with your one-time permission. (2) Manual \u2014 already have a model key? Add it below. That's all.",
    autoTitle: "Automate with Julie",
    modelTitle: "Manual \u2014 Add Model",
    modelSub: "Already have an AI model key? Give it here \u2014 Julie tests it, saves it, and uses it as your chat brain. Never send a key in chat \u2014 enter it only in this secure card.",
    modelNameL: "Model name",
    modelKeyL: "API key",
    modelNamePh: "e.g. gpt-5 \u2014 or just a provider: cerebras, groq",
    modelKeyPh: "Paste the API key",
    modelOwn: "Your key stays sealed on your own server \u2014 that's why it can't be misused or seen by anyone.",
    kaggleTitle: "Kaggle GPU \u2014 fast voice",
    kaggleSub: "A free GPU so voice finishes fast. Julie can create your Kaggle account for you from Automate (she'll only ask you for OTP/captcha steps) \u2014 or create it yourself at kaggle.com, verify your phone, then paste the username + key from Settings \u2192 API \u2192 Create New Token (kaggle.json) here.",
    kaggleUserL: "Kaggle username",
    kaggleKeyL: "API key",
    kaggleUserPh: "Kaggle username",
    kaggleKeyPh: "Paste the key from kaggle.json",
    kaggleNone: "Kaggle is not connected yet.",
    kaggleConnected: (m) => `Kaggle connected \u2713 \u2014 ${m}`,
    kaggleOwn: "Your Kaggle account, your key \u2014 saved sealed, never shown to anyone. If Kaggle hits its limit, Julie switches to GitHub runners automatically.",
    modelNone: "No model of your own saved yet.",
    modelConnected: (m) => `Connected \u2713 \u2014 ${m}`,
    keysTitle: (n) => `Your keys (${n})`,
    keysNone: "No keys added yet.",
    modelHealthT: (n) => `Chat models: ${n}`,
    modelHealthNone: "No models loaded yet \u2014 paste one key once in Add Model below, no login needed.",
    modelHealthInvalid: (name) => `${name} key is not working \u2014 paste a fresh ${name} key once in Add Model.`,
    memSub: "Everything Julie remembers about you \u2014 edit anything that is wrong, forget anything you do not want kept.",
    memNotes: "Things you asked Julie to remember",
    memSummaries: "Summaries of earlier conversations",
    memEmpty: "Nothing remembered yet. Say 'remember\u2026' in chat and it will appear here.",
    memEdit: "Edit",
    memForget: "Forget",
    memSave: "Save",
    memCancel: "Cancel",
    memSaved: "Saved \u2713",
    memForgot: "Forgotten \u2713",
    memFacts: "Your details",
    keyWorking: "Working \u2713",
    keyNotWorking: "Not working",
    keySrcManual: "Manual",
    keySrcDivya: "Julie added",
    modelTesting: "Testing\u2026",
    tcTitle: "Take Control \u2014 sign-in screen",
    tcHint: "This screen is Julie's browser. Tap the screen and type in the box below to sign in \u2014 then tap 'I did it \u2713' above.",
    tcTypeBtn: "Type",
    tcPh: "Type here\u2026",
    googleRow: "Continue with Google",
    googleSub: "Uses your email for setup",
    continueGoogle: "Continue",
    orLoginPw: "or",
    consent: "I give Julie permission to save my keys encrypted and use them only for my requests.",
    guideBtn: "\u{1F50A} Manual setup by voice",
    needConsent: "Allow Julie to do this herself? She handles every step \u2014 you only ever type a code if one is asked.",
    allow: "Allow",
    cancel: "Cancel",
    save: "Save",
    next: "Next step",
    done: "Done",
    delData: "Delete my data",
    delDataConfirm: "Your account, chats and tokens will all be deleted. This can't be undone. Confirm?",
    delDataDone: "Your data has been deleted.",
    templateLabel: "Style template",
    stepNot: "Not set",
    stepOk: (w) => `Connected${w ? " \xB7 " + w : ""}`,
    stepFail: "Test failed",
    oneTap: "One-tap connect",
    openCreate: "Open & create key",
    pasteKey: "Paste key here",
    paste: "Paste",
    testSave: "Test & save",
    test: "Test",
    remove: "Remove",
    oauthSoon: "OAuth sign-in coming soon; paste a token for now.",
    foundKey: (n, l) => `Found a ${n} key (\u2026${l}). Save it?`,
    keySaved: (n) => `${n} key saved and tested.`,
    keyBad: (n) => `That doesn't look like a ${n} key.`,
    guideStep: (n, d) => `${n} manual step. ${d} If you already have a key, paste it here \u2014 or use one-tap setup and Julie does everything.`,
    guideReturn: "Did you copy the key? Checking the clipboard.",
    guidePaste: "Paste the key in the box and tap Test and save.",
    guideDone: "All steps are done. Great!",
    guideNextQ: (n) => `Next: ${n}. Continue?`,
    serverTitle: "Your own server: ",
    serverText: "Give one Allow \u2014 the token card is right below; saving the token auto-starts server setup. Progress shows live here.",
    serverShifted: (n) => `Ready \u2014 Julie keeps working.`,
    serverBack: "Server 1 is back \u2014 returned to it.",
    serverLogin: "Log in on the backup server \u2014 your main session is safe.",
    serverPoolT: "Your servers (auto-shift)",
    serverSetupBtn: "Set up a backup server",
    serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?",
    serverSetupStart: "Backup server setup started \u2014 the sign-in step will show here when it comes.",
    serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.",
    serverActive: "active now",
    serverDown: "down",
    d_openrouter: "Brain with free AI models (backup).",
    d_groq: "Fast brain + speech-to-text.",
    d_gemini: "Reads images and screenshots.",
    d_cloudflare: "For your own server (Worker).",
    d_github: "For the video machine (Actions).",
    d_huggingface: "For AI models and voices.",
    planNow: (p, bal) => `Your plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} \u2014 a video costs ~0.1M tokens; with tokens you can make any number of videos.`,
    freePlan: "Free",
    f1: "Voice commands: call, WhatsApp, open apps, songs, reminders, time, weather",
    f2: "Chat & short questions",
    f3: "Voice-first mode for blind users",
    f4: "Use your own API keys",
    p1: "Unlimited video edits",
    p2: "Multi-step agent tasks, long research",
    p3: "Account automation (post/upload \u2014 with your OK)",
    priceSoon: "Price: soon",
    comingSoon: "Coming soon",
    noPayNote: "No payments yet. We'll tell you when Pro is ready.",
    payMethodT: "Payment method",
    payNone: "No payment method added yet",
    payNoneShort: "None",
    payNotConnected: "Payment not connected yet",
    payAdd: "Add payment method",
    paySetupNote: "Card details are never collected in Julie. A card is entered only on the provider's hosted secure page.",
    payNotReady: "No payment provider is connected yet \u2014 after the owner sets up the provider account/KYC, the hosted secure page will open here. Do not enter card details here.",
    payFeeNote: "Razorpay fee is low (2% + GST). Direct UPI is 0% but needs manual verification \u2014 a later option.",
    payProcessing: "Payment processing\u2026",
    payDone: "Tokens are added permanently once payment succeeds.",
    paySuccess: "Payment successful \u2014 tokens added.",
    payFailed: "Payment failed. No tokens were deducted.",
    payCancelled: "Payment cancelled. No tokens were deducted.",
    payReady: "Razorpay connected",
    payTestMode: "Test mode \u2014 real payments will not work. Live keys are needed.",
    needField: "Enter the details first.",
    payPhoneNeeded: "This payment needs a linked phone number \u2014 verify your phone in Profile, then try again.",
    payKeysT: "Payment keys (secure card)",
    payKeysSub: "Enter Razorpay / Cashfree keys here. Keys are saved sealed and never shown. Never send keys in chat.",
    payKeysIdL: "Key ID",
    payKeysSecL: "Secret key",
    payKeysWhL: "Webhook secret (optional)",
    payKeysSave: "Save keys",
    payKeysSaved: "Keys saved \u2713 \u2014 sealed.",
    payKeysBad: "Enter both Key ID and Secret key.",
    payKeysIncomplete: "The Secret key is incomplete \u2014 copy the full Secret from the Razorpay dialog and save again.",
    currentPlan: "Current plan",
    payPickPack: "Tap a pack above \u2014 the Razorpay secure page will open.",
    payKeysAdminOnly: "Log in with the admin account to save keys.",
    payKeysNet: "Couldn't reach the server. Try again.",
    planAdminKeys: "Add payment keys (Admin)",
    adminLockedT: "Admin access",
    adminChecking: "Checking admin access\u2026",
    adminLockedMsg: (a) => `This account does not have admin access${a ? " (" + a + ")" : ""}. Log in with the admin account.`,
    adminCheckFail: "Admin access could not be checked. Check your connection and try again.",
    adminRecheck: "Check again",
    installNow: "Install app",
    installed: "Julie is already installed as an app on this device \u2713",
    canInstall: "One-tap install is available in this browser.",
    cantPrompt: "This browser doesn't show an install prompt \u2014 follow the steps below.",
    notApk: "This installs from your browser as an app (PWA). It's not a Play Store APK.",
    and1: "Open this page in Chrome.",
    and2: 'Tap "Install app" above, or menu (\u22EE) \u2192 "Install app" / "Add to Home screen".',
    and3: "The Julie icon appears on your home screen.",
    ios1: "Open this page in Safari.",
    ios2: 'Tap Share (\u25A1\u2191) \u2192 "Add to Home Screen".',
    ios3: 'Tap "Add", then open Julie from your home screen.',
    pc1: "In Chrome/Edge, click the install icon (\u2295 / monitor) in the address bar.",
    pc2: 'Or menu \u2192 "Install Julie" / "Apps \u2192 Install this site as an app".',
    language: "Language",
    voiceReplies: "Voice replies",
    voiceRepliesSub: "When you speak, Julie answers aloud",
    voiceFirst: "Voice-first mode",
    voiceFirstSub: "Speaks every result and keeps listening after each answer (for blind users)",
    blindMode: "Blind Mode",
    blindModeSub: "Everything by voice \u2014 big buttons, high contrast, captcha guide, voice signup",
    theme: "Theme",
    auto: "Auto",
    light: "Light",
    dark: "Dark",
    connected: "Connected accounts",
    inviteTitle: "Invite friends",
    inviteSub: "When a friend joins, both get 1M tokens (10 shorts or 1\xD7 10-minute video). Pool tokens never expire.",
    copy: "Copy",
    redeem: "Redeem",
    inviteStatus: (i, e) => `${i} invites \xB7 ${fmtTok(e || 0)} tokens earned`,
    tokSub: (w, p, v, d) => `${fmtTok(w)} tokens left this week \xB7 permanent ${fmtTok(p)} \xB7 a video costs ~0.1M tokens \xB7 resets ${d}`,
    wkTokT: "Weekly tokens",
    permTokT: "Permanent tokens",
    permNever: "Permanent tokens never expire",
    voiceSignup: "Sign up by voice",
    voiceIncluded: "Voice assistant included in every plan",
    tokensL: "Tokens",
    userIdL: "Your ID",
    waConnect: "Connect WhatsApp",
    quickActionsT: "Quick actions",
    tokTotalL: "Total tokens",
    setupHeroPaused: (n) => `Setup paused \u2014 one tap needed for ${n}`,
    setupHeroWaiting: "Setup \u2014 waiting for the verification mail; Julie will open it herself",
    setupProgress: (a, b) => `${a} of ${b} models ready`,
    setupNow: "Happening now",
    setupModelsAdded: "Models added",
    setupServersAdded: "Servers added",
    setupKeysAdded: "Keys added",
    setupNext: "Next",
    setupDemoT: "How to setup \u2014 demo video",
    setupDemoSub: "With one Allow, Julie sets up models + servers. Progress shows live here.",
    inviterModelsNote: "Your own models aren't ready yet \u2014 I'm working with your inviter's models for now. Once your keys are set up, I'll switch to yours automatically.",
    capDone: "Captcha solved \u2713",
    capNo: "OK, not solving.",
    capAskShot: "Send a screenshot of the captcha and I'll read the answer.",
    blindHello: "Blind Mode on. I'll say everything aloud.",
    netErr: "Network problem. Try again.",
    micDenied: "Allow microphone access in browser settings.",
    noRec: "Voice recording isn't supported in this browser.",
    loggedIn: (n) => `Logged in as ${n}`,
    orDone: "OpenRouter connected \u2713",
    orFail: "OpenRouter didn't connect.",
    voicePick: "Voice (Julie's voice)",
    voiceLoading: "Loading voices\u2026 (first time ~90 MB download)",
    voiceMaking: "Making the voice\u2026",
    lvMiniT: "Floating message box",
    lvMiniSub: "A small message box over the live view \u2014 talk to Julie without leaving the page",
    lvMiniPh: "Message Julie\u2026",
    lvMiniSent: "Sent to Julie \u2713",
    voiceReady: "Voices ready \u2713 (Kokoro)",
    voiceLoadFail: "Voices failed to load \u2014 check your internet and try again. Using the phone voice for now.",
    voiceRetry: "Retry loading voices",
    voiceRetryNote: "Kokoro didn't load \u2014 only the phone's system voice can play right now, so every voice sounds the same.",
    voicePlayedSystem: (l) => `That was not Kokoro \u2014 it played with the phone's system voice (${l}). Once Kokoro loads, you'll hear the selected voice.`,
    voiceNoVoice: "Voice could not play \u2014 Kokoro did not load and the phone has no voice. Check your internet.",
    voiceSample: "I'll speak in this voice.",
    voiceHouseNote: "This is Julie's own voice \u2014 the sample is the approved recording, as-is.",
    voiceHouseDown: "Julie's voice is not reachable right now \u2014 I won't swap in a different voice without telling you.",
    voiceDiviFallback: "Divi voice could not play right now \u2014 continuing the explanation with the phone voice, steps stay in sync.",
    voiceVisualOnly: "Voice is not available right now \u2014 showing the visual steps only.",
    lecCapStyleT: "Choose a caption style",
    lecCapPosT: "Where should captions sit?",
    lecBgmT: "Add topic-matched background music",
    lecMakeVideo: "Make video",
    lecCapKaraoke: "Karaoke highlight",
    lecCapBold: "Bold pop",
    lecCapMinimal: "Minimal clean",
    lecCapMarker: "Yellow marker",
    lecCapType: "Typewriter",
    lecPosBottom: "Bottom",
    lecPosTop: "Top",
    lecPosCenter: "Center",
    lecCapPreview: "Captions will look like this",
    vChild: "Child",
    vTeen: "Teenage",
    vAdult: "Age 30\u201360",
    vElder: "Aged 60+",
    vFemale: "Female",
    vMale: "Male",
    gsAsk: "Shall I set everything up? Julie does it all \u2014 accounts, API keys, server \u2014 you don't have to do anything.",
    gsDeclined: "OK, no setup. Chat still works \u2014 you can start setup anytime from the Setup screen.",
    gsStopped: "OK, stopping here. You can continue from the Setup screen.",
    gsVerifyAsk: "The verification mail is here \u2014 Julie opens the link herself and does the rest.",
    sPost: "Post to YouTube",
    postIntro: "Post your edited video to YouTube. Add a title, description and tags \u2014 you can also schedule it.",
    postVideo: "Video (job id or link)",
    postJobPh: "Job id or video link",
    postTitle: "Title",
    postDesc: "Description",
    postTags: "Tags (comma-separated)",
    postTagsPh: "julie, ai, video",
    postPrivacy: "Privacy",
    postSchedule: "Schedule (optional)",
    postThumb: "Thumbnail (optional)",
    postBtn: "Post to YouTube",
    postDone: "Posted \u2713",
    postViews: "Views",
    postLikes: "Likes",
    postComments: "Comments",
    postNeedVideo: "Give a video job id or link.",
    sHistory: "My activity",
    gHistory: "My activity",
    histIntro: "Your videos and lecture rooms, all in one place. Download any video; lecture rooms download as a video with captions.",
    histEmpty: "Nothing here yet. Attach a video in chat or ask for a lecture.",
    histWatch: "Watch / Download",
    histUpload: "Upload",
    histDone: "Ready",
    histFail: "Failed",
    histEditing: "Editing",
    actSecVideos: "Videos",
    actSecLectures: "Lecture rooms",
    lecOpen: "Open lecture",
    lecDownload: "Download video with captions",
    lecMaking: "Making lecture video\u2026",
    lecFail: "Lecture video failed \u2014 try again",
    lecSteps: (n) => `${n} steps`,
    setupOneTap: "Start one-tap setup (one-time permission)",
    setupConsent: "With your one-time permission, Julie does everything \u2014 creating accounts, getting API keys, solving captchas, setting up the server. You don't have to do anything.",
    setupHowT: "How does setup work?",
    setupHowDivyaT: "Julie does: ",
    setupHowDivya: "creating accounts, getting API keys, solving captchas, and setting up the Cloudflare server \u2014 all by Julie, with your one-time permission.",
    setupHowYouT: "Only once, from you: ",
    setupHowAfterT: "After that: ",
    setupHowAfter: "once setup is done, Julie tells you in chat \u2014 from then on Julie works with your accounts.",
    setupHowNote: "Julie does everything \u2014 with your permission. Apart from an SMS code, you don't have to do anything \u2014 Julie opens the email verification link herself.",
    setupStepNote: "Each step below shows its state: Connected = key saved \u2713 \xB7 Waiting on you = an SMS code, or the email link (Julie opens it) \xB7 Not set = not done yet \xB7 Test failed = the key didn't work, try again.",
    stepWaiting: "Waiting \u2014 SMS code, or the email link (Julie opens it)",
    stepYouDo: "Julie is doing this step \u2014 you don't have to do anything.",
    setupNeedEmail: "An email is needed for the new accounts \u2014 set it in Profile.",
    setupOpen: "Open in browser",
    liveBtn: "Open browser",
    liveTitle: "Julie's browser \u2014 live",
    liveWaiting: "Waiting for the browser frame\u2026",
    setupStop: "Stop task",
    setupTake: "Take control",
    handBack: "Hand back",
    setupContinue: "Continue",
    setupDone: "Setup done \u2713",
    setupRunning: "Setup running\u2026",
    setupPaused: "Paused \u2014 waiting for your one tap.",
    setupFailed: "Setup failed.",
    setupStalled: "Setup stalled",
    setupStalledSub: "No progress for over 30 minutes \u2014 the setup machine seems to have stopped. Retry to start it again.",
    setupStepStalled: "Stalled \u2014 no progress",
    setupRetry: "Run setup again",
    setupAsk: "Shall I set everything up? Julie does it all \u2014 accounts, API keys, server \u2014 you don't have to do anything.",
    setupAllow: "Set it up",
    setupDoneMsg: "Setup run finished \u2014 check server status on the Setup screen",
    setupFeedLine: "Full setup status lives on the Setup screen \u2014 chat gets one line only.",
    setupStepDone: "Done \u2713",
    setupStepRunning: "Running\u2026",
    setupStepPaused: "Paused for your one tap",
    setupStepFailed: "Failed \u2014 continuing with the other steps",
    setupPauseEmail: "The verification link was sent to your email \u2014 don't tap it. Julie will open it and sign in herself.",
    gmailConsentT: "Gmail permission needed",
    gmailConsentLine: "Julie needs permission to read your Gmail once \u2014 allow it, and Julie will read the verification mail itself and continue the setup.",
    gmailAllowBtn: "Allow Gmail access",
    gmailWaitMail: "Waiting for the verification mail \u2014 Julie will open the link itself when it arrives.",
    lvMailNoToken: "Julie doesn't have your Gmail permission yet \u2014 so she can't fetch the verification link herself. Tap 'Allow Gmail access' once on the Setup screen \u2014 after that, Julie opens links herself. (The runner is waiting.)",
    gmailReadErr: "Couldn't read Gmail \u2014 retrying.",
    setupPauseSms: "Enter the SMS code sent to your phone \u2014 Julie does the rest.",
    setupDidIt: "I did it \u2713",
    setupPauseSignin: "A sign-in is needed \u2014 tap 'Take control', sign in inside Julie's browser, then tap 'I did it \u2713'.",
    setupPauseCaptcha: "An image challenge came up \u2014 use 'Take control' to do that one step, then continue.",
    setupParkedLine: "This one step is waiting for you \u2014 the other models keep going.",
    autoLogT: "What Julie set up on its own \u2014 auto log",
    openYT: "Open YouTube",
    setupYouEmail: "The verification link was sent to your email \u2014 don't tap it. Julie will open it and sign in herself.",
    setupYouSms: "Enter the SMS code sent to your phone once \u2014 Julie does the rest.",
    capSolving: "A captcha appeared \u2014 Julie is solving it with your permission.",
    capNeedTap: "If it's an image challenge, one tap from you and I'll solve it.",
    browseT: "\u{1F310} Browser task",
    browseRunningT: "\u{1F310} Browsing\u2026",
    browseDoneT: "\u{1F310} Browse done \u2713",
    browseFailT: "\u{1F310} Browse didn't finish",
    browsePausedT: "\u{1F310} Browse paused \u2014 your one step"
  },
  hi: {
    skip: "\u0938\u093E\u092E\u0917\u094D\u0930\u0940 \u092A\u0930 \u091C\u093E\u090F\u0901",
    numLabel: "WhatsApp \u0928\u0902\u092C\u0930",
    codeLabel: "6 \u0905\u0902\u0915\u094B\u0902 \u0915\u093E \u0915\u094B\u0921",
    loginSub: "\u0905\u092A\u0928\u093E WhatsApp \u0928\u0902\u092C\u0930 \u0921\u093E\u0932\u0947\u0902\u0964 \u0915\u094B\u0921 WhatsApp \u092A\u0930 \u0906\u090F\u0917\u093E\u0964",
    loginSub2: "\u0906\u092A\u0915\u0940 \u0928\u093F\u091C\u0940 AI\u0964",
    loginWays: "\u0932\u0949\u0917 \u0907\u0928 \u0915\u0930\u0928\u0947 \u0915\u0947 \u0924\u0930\u0940\u0915\u0947",
    tabLogin: "\u0932\u0949\u0917 \u0907\u0928",
    tabSignup: "\u0938\u093E\u0907\u0928 \u0905\u092A",
    tabWa: "WhatsApp \u0915\u094B\u0921",
    idLabel: "\u0908\u092E\u0947\u0932 \u092F\u093E \u092B\u093C\u094B\u0928 \u0928\u0902\u092C\u0930",
    idPh: "\u0908\u092E\u0947\u0932 \u092F\u093E \u092B\u093C\u094B\u0928 \u0928\u0902\u092C\u0930",
    pwLabel: "\u092A\u093E\u0938\u0935\u0930\u094D\u0921",
    newPwLabel: "\u092A\u093E\u0938\u0935\u0930\u094D\u0921 (\u0915\u092E \u0938\u0947 \u0915\u092E 8)",
    nameLabel: "\u0906\u092A\u0915\u093E \u0928\u093E\u092E",
    emailLabel: "\u0908\u092E\u0947\u0932",
    phoneLabel: "\u092B\u093C\u094B\u0928 (WhatsApp) \u2014 \u0935\u0948\u0915\u0932\u094D\u092A\u093F\u0915",
    showPw: "\u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u0926\u093F\u0916\u093E\u090F\u0901",
    logIn: "\u0932\u0949\u0917 \u0907\u0928",
    forgot: "\u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u092D\u0942\u0932 \u0917\u090F?",
    createAcct: "\u0905\u0915\u093E\u0909\u0902\u091F \u092C\u0928\u093E\u090F\u0901",
    suHint: "\u0928\u090F \u0905\u0915\u093E\u0909\u0902\u091F Free \u092A\u094D\u0932\u093E\u0928 \u092A\u0930 \u0936\u0941\u0930\u0942 \u0939\u094B\u0924\u0947 \u0939\u0948\u0902\u0964",
    forgotT: "\u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u0930\u0940\u0938\u0947\u091F",
    forgotSub: "\u0905\u092A\u0928\u093E \u0908\u092E\u0947\u0932 \u092F\u093E \u0935\u0947\u0930\u0940\u092B\u093C\u093E\u0908 \u0915\u093F\u092F\u093E \u0939\u0941\u0906 \u092B\u093C\u094B\u0928 \u0921\u093E\u0932\u0947\u0902\u0964 \u0908\u092E\u0947\u0932 \u092A\u0930 email code, \u092B\u093C\u094B\u0928 \u092A\u0930 WhatsApp code \u0906\u090F\u0917\u093E\u0964",
    fgWaBtn: "WhatsApp code \u092D\u0947\u091C\u0947\u0902",
    sendResetCode: "\u0930\u0940\u0938\u0947\u091F \u0915\u094B\u0921 \u092D\u0947\u091C\u0947\u0902",
    backLogin: "\u0932\u0949\u0917 \u0907\u0928 \u092A\u0930 \u0935\u093E\u092A\u0938",
    setPw: "\u0928\u092F\u093E \u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u0938\u0947\u091F \u0915\u0930\u0947\u0902",
    rsSentTo: (n) => `${n} \u092A\u0930 WhatsApp \u092E\u0947\u0902 \u0915\u094B\u0921 \u092D\u0947\u091C\u093E\u0964`,
    rsSentEmail: (n) => `${n} \u092A\u0930 email \u092E\u0947\u0902 \u0915\u094B\u0921 \u092D\u0947\u091C\u093E\u0964`,
    fgNoChannel: "\u0907\u0938 account \u0915\u093E WhatsApp phone link \u0928\u0939\u0940\u0902 \u0939\u0948 \u0914\u0930 email code \u0905\u092D\u0940 \u0928\u0939\u0940\u0902 \u092D\u0947\u091C \u0938\u0915\u0924\u0947\u0964 Google \u0938\u0947 login \u0915\u0930\u0915\u0947 Profile \u092E\u0947\u0902 password \u092C\u0926\u0932\u0947\u0902, \u092F\u093E Julie owner \u0938\u0947 \u092E\u0926\u0926 \u092E\u093E\u0902\u0917\u0947\u0902\u0964",
    verifyPhoneT: "\u092B\u093C\u094B\u0928 \u0935\u0947\u0930\u0940\u092B\u093C\u093E\u0908 \u0915\u0930\u0947\u0902",
    pvSentTo: (n) => `${n} \u092A\u0930 WhatsApp \u092E\u0947\u0902 6 \u0905\u0902\u0915\u094B\u0902 \u0915\u093E \u0915\u094B\u0921 \u092D\u0947\u091C\u093E\u0964`,
    later: "\u092C\u093E\u0926 \u092E\u0947\u0902",
    needId: "\u0908\u092E\u0947\u0932 \u092F\u093E \u092B\u093C\u094B\u0928 \u0921\u093E\u0932\u0947\u0902\u0964",
    needPw: "\u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u0921\u093E\u0932\u0947\u0902\u0964",
    need10: "10 \u0905\u0902\u0915\u094B\u0902 \u0915\u093E \u0928\u0902\u092C\u0930 \u0921\u093E\u0932\u0947\u0902\u0964",
    triesLeft: (n) => ` (${n} \u092E\u094C\u0915\u0947 \u092C\u091A\u0947)`,
    netBlockedT: "Julie \u0915\u0947 \u0938\u0930\u094D\u0935\u0930 \u0938\u0947 \u0915\u0928\u0947\u0915\u094D\u091F \u0928\u0939\u0940\u0902 \u0939\u094B \u0930\u0939\u093E\u0964",
    netBlocked: "\u0906\u092A\u0915\u093E \u0928\u0947\u091F\u0935\u0930\u094D\u0915 Julie \u0915\u0947 \u0938\u0930\u094D\u0935\u0930 \u0915\u094B \u092C\u094D\u0932\u0949\u0915 \u0915\u0930 \u0930\u0939\u093E \u0939\u094B \u0938\u0915\u0924\u093E \u0939\u0948\u0964 Julie DNS \u0916\u093C\u0941\u0926 \u0920\u0940\u0915 \u0915\u0930 \u0938\u0915\u0924\u0940 \u0939\u0948 \u2014 \u0906\u092A\u0915\u094B \u0915\u0941\u091B \u092D\u0940 type \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E\u0964",
    offline: "\u0907\u0902\u091F\u0930\u0928\u0947\u091F \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 \u0915\u0928\u0947\u0915\u094D\u0936\u0928 \u0926\u0947\u0916\u0915\u0930 \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964",
    retry: "\u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902",
    checking: "\u091C\u093E\u0901\u091A \u0939\u094B \u0930\u0939\u0940 \u0939\u0948\u2026",
    backOnline: "\u092B\u093F\u0930 \u0915\u0928\u0947\u0915\u094D\u091F \u0939\u094B \u0917\u092F\u093E \u2713",
    dnsHelp: "Julie, \u0920\u0940\u0915 \u0915\u0930\u094B",
    msgSending: "\u092D\u0947\u091C\u093E \u091C\u093E \u0930\u0939\u093E \u0939\u0948\u2026",
    queueSent: "\u0915\u0924\u093E\u0930 \u0935\u093E\u0932\u093E \u092E\u0948\u0938\u0947\u091C \u092D\u0947\u091C\u093E \u0917\u092F\u093E \u2713",
    serverLimitT: "Julie \u0915\u0947 \u0938\u0930\u094D\u0935\u0930 \u0915\u0940 limit \u0916\u0924\u094D\u092E \u0939\u094B \u0917\u0908\u0964",
    serverLimit: "Free server \u0915\u0940 limit \u0916\u0924\u094D\u092E \u0939\u094B \u0917\u0908\u0964 \u0938\u0941\u092C\u0939 5:30 \u092C\u091C\u0947 reset \u0939\u094B\u0917\u0940\u0964",
    serverErrT: "Julie \u0915\u0947 \u0938\u0930\u094D\u0935\u0930 \u092E\u0947\u0902 \u0938\u092E\u0938\u094D\u092F\u093E \u0939\u0948\u0964",
    serverErr: "\u092F\u0939 \u0906\u092A\u0915\u0947 \u0928\u0947\u091F\u0935\u0930\u094D\u0915 \u0915\u0940 \u0938\u092E\u0938\u094D\u092F\u093E \u0928\u0939\u0940\u0902 \u0939\u0948 \u2014 server \u091C\u0935\u093E\u092C \u0928\u0939\u0940\u0902 \u0926\u0947 \u0930\u0939\u093E\u0964 \u0925\u094B\u0921\u093C\u0940 \u0926\u0947\u0930 \u092C\u093E\u0926 \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964",
    tokLoading: "Tokens load \u0939\u094B \u0930\u0939\u0947 \u0939\u0948\u0902\u2026",
    tokUnavailable: "Tokens \u0905\u092D\u0940 \u0928\u0939\u0940\u0902 \u0926\u093F\u0916\u093E \u0938\u0915\u0924\u0947 \u2014 server \u091C\u0935\u093E\u092C \u0928\u0939\u0940\u0902 \u0926\u0947 \u0930\u0939\u093E\u0964",
    tokUnavailableLimit: "Server limit \u0916\u0924\u094D\u092E \u2014 tokens \u0938\u0941\u092C\u0939 5:30 \u0915\u0947 \u092C\u093E\u0926 \u092B\u093F\u0930 \u0926\u093F\u0916\u0947\u0902\u0917\u0947\u0964",
    account: "\u0905\u0915\u093E\u0909\u0902\u091F",
    phoneOk: (n) => `\u092B\u093C\u094B\u0928: ${n} \u2713 \u0935\u0947\u0930\u0940\u092B\u093C\u093E\u0908 \u0939\u094B \u0917\u092F\u093E`,
    phoneNone: "\u0915\u094B\u0908 \u092B\u093C\u094B\u0928 \u0932\u093F\u0902\u0915 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 \u0932\u093F\u0902\u0915 \u0915\u0930\u0928\u0947 \u092A\u0930 \u092B\u093C\u094B\u0928 \u0938\u0947 \u0932\u0949\u0917 \u0907\u0928 + \u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u0930\u0940\u0938\u0947\u091F \u092E\u093F\u0932\u0947\u0917\u093E\u0964",
    phonePend: (n) => `\u092B\u093C\u094B\u0928 ${n}: \u0905\u092D\u0940 \u0935\u0947\u0930\u0940\u092B\u093C\u093E\u0908 \u0928\u0939\u0940\u0902 \u0939\u0941\u0906\u0964`,
    sendCode: "\u0915\u094B\u0921 \u092D\u0947\u091C\u0947\u0902",
    phoneLinked: "\u092B\u093C\u094B\u0928 \u0932\u093F\u0902\u0915 \u0939\u094B \u0917\u092F\u093E \u2713",
    delAcct: "\u0905\u0915\u093E\u0909\u0902\u091F \u0921\u093F\u0932\u0940\u091F \u0915\u0930\u0947\u0902",
    delWarn: "\u0907\u0938\u0938\u0947 \u0906\u092A\u0915\u093E \u0905\u0915\u093E\u0909\u0902\u091F, \u0932\u0949\u0917 \u0907\u0928, \u0910\u092A \u091A\u0948\u091F \u0939\u093F\u0938\u094D\u091F\u094D\u0930\u0940 \u0921\u093F\u0932\u0940\u091F \u0939\u094B \u091C\u093E\u090F\u0917\u0940\u0964 \u092A\u093E\u0938\u0935\u0930\u094D\u0921 \u0938\u0947 \u0915\u0928\u094D\u092B\u093C\u0930\u094D\u092E \u0915\u0930\u0947\u0902\u0964",
    delConfirm: "\u0921\u093F\u0932\u0940\u091F \u0915\u0928\u094D\u092B\u093C\u0930\u094D\u092E \u0915\u0930\u0947\u0902",
    deleted: "\u0905\u0915\u093E\u0909\u0902\u091F \u0921\u093F\u0932\u0940\u091F \u0939\u094B \u0917\u092F\u093E\u0964",
    getCode: "\u0915\u094B\u0921 \u092D\u0947\u091C\u0947\u0902",
    verify: "\u0932\u0949\u0917 \u0907\u0928",
    codeHint: '\u0915\u094B\u0921 \u0928\u0939\u0940\u0902 \u0906\u092F\u093E? WhatsApp \u092A\u0930 Julie \u0915\u094B "login" \u092D\u0947\u091C\u0947\u0902\u0964',
    changeNum: "\u0928\u0902\u092C\u0930 \u092C\u0926\u0932\u0947\u0902",
    codeSentTo: (n) => `+${n} \u092A\u0930 WhatsApp \u092E\u0947\u0902 \u0915\u094B\u0921 \u092D\u0947\u091C\u093E\u0964`,
    waitCode: "\u0915\u094B\u0921 \u092A\u0939\u0932\u0947 \u0939\u0940 \u092D\u0947\u091C\u093E \u0917\u092F\u093E \u0939\u0948\u0964 WhatsApp \u0926\u0947\u0916\u0947\u0902\u0964",
    sProfile: "\u092A\u094D\u0930\u094B\u092B\u093C\u093E\u0907\u0932",
    tHome: "\u0939\u094B\u092E",
    tVoice: "\u0935\u0949\u0907\u0938",
    tChat: "\u091A\u0948\u091F",
    tSetup: "\u0938\u0947\u091F\u0905\u092A",
    tPlan: "\u092A\u094D\u0932\u093E\u0928",
    tabsLabel: "\u092E\u0941\u0916\u094D\u092F \u091F\u0948\u092C",
    openProfile: "\u092A\u094D\u0930\u094B\u092B\u093C\u093E\u0907\u0932 \u0916\u094B\u0932\u0947\u0902",
    editsLeftT: "\u091F\u094B\u0915\u0928",
    notVerified: "\u0935\u0947\u0930\u0940\u092B\u093C\u093E\u0908 \u0928\u0939\u0940\u0902 \u0939\u0941\u0906",
    quotaSub: (left, l) => `\u091F\u094B\u0915\u0928 \u092C\u0948\u0932\u0947\u0902\u0938 \u2014 \u090F\u0915 \u0935\u0940\u0921\u093F\u092F\u094B ~0.1M \u091F\u094B\u0915\u0928 \xB7 \u0938\u094B\u092E\u0935\u093E\u0930 \u0915\u094B \u0930\u0940\u0938\u0947\u091F`,
    unlimited: "\u0905\u0928\u0932\u093F\u092E\u093F\u091F\u0947\u0921",
    unlimitedSub: "\u0913\u0928\u0930/\u0926\u094B\u0938\u094D\u0924 \u2014 \u0915\u094B\u0908 \u0932\u093F\u092E\u093F\u091F \u0928\u0939\u0940\u0902",
    tooBig: "\u092F\u0939 \u092B\u093C\u093E\u0907\u0932 24 MB \u0938\u0947 \u092C\u0921\u093C\u0940 \u0939\u0948\u0964 24 MB \u0938\u0947 \u091B\u094B\u091F\u0940 \u0935\u0940\u0921\u093F\u092F\u094B \u0905\u091F\u0948\u091A \u0915\u0930\u0947\u0902\u0964",
    attachVideoMsg: "Is video ko chat mein edit karo",
    attachChatNote: "Chat mein edit hoga",
    addMenuLabel: "\u091C\u094B\u0921\u093C\u0947\u0902",
    addGallery: "Gallery",
    addVideos: "Videos",
    addImages: "Images",
    addFiles: "Files",
    addPlugins: "Plugins",
    pluginStyles: "Video styles",
    pluginVoice: "Voice tools",
    attachFileMsg: "Is file ko dekh kar batao",
    dmTitle: "Instagram DM automation",
    dmConnectStep: "DM automation ke liye Instagram messaging permission chahiye \u2014 Instagram ek baar reconnect karo. Tab tak drafts queue me rahenge.",
    dmCheck: "Abhi check karo",
    dmRules: "Rules",
    dmAddRule: "Rule add karo",
    dmRuleName: "Rule name",
    dmKeyword: "Keyword (comment me)",
    dmTemplate: "DM template ({name} chalega)",
    dmAutoSend: "Is rule ke liye auto-send allow",
    dmSave: "Save karo",
    dmQueue: "Send queue",
    dmApprove: "Send karo",
    dmDiscard: "Discard",
    dmEmpty: "Queue empty hai",
    dmDraft: "Draft \u2014 connect ke baad send hoga",
    dmRate: "Instagram limit \u2014 thoda ruko",
    dmTypeKeyword: "Keyword comment",
    dmTypeWelcome: "Welcome",
    dmTypeFaq: "FAQ reply",
    dmOnOff: "DM automation",
    editsLine: (left, l) => "\u091F\u094B\u0915\u0928 \u0939\u094B\u0902 \u0924\u094B \u0915\u093F\u0924\u0928\u0940 \u092D\u0940 \u0935\u0940\u0921\u093F\u092F\u094B \u092C\u0928\u093E \u0938\u0915\u0924\u0947 \u0939\u0948\u0902 \u2014 \u090F\u0915 \u0935\u0940\u0921\u093F\u092F\u094B ~0.1M \u091F\u094B\u0915\u0928",
    jobQueued: "\u090F\u0921\u093F\u091F \u0915\u0924\u093E\u0930 \u092E\u0947\u0902 \u0939\u0948",
    jobRunSub2: "\u0925\u094B\u0921\u093C\u093E \u0938\u092E\u092F \u0932\u0917\u0947\u0917\u093E\u0964 \u0924\u0948\u092F\u093E\u0930 \u0939\u094B\u0928\u0947 \u092A\u0930 \u0921\u093E\u0909\u0928\u0932\u094B\u0921 \u092F\u0939\u0940\u0902 \u092E\u093F\u0932\u0947\u0917\u093E\u0964",
    jobDoneSub2: "\u0921\u093E\u0909\u0928\u0932\u094B\u0921 \u0915\u0930\u0947\u0902 (3 \u0926\u093F\u0928 \u0924\u0915 \u0930\u0939\u0947\u0917\u093E)\u0964",
    jobFailSub2: "\u092F\u0939 \u090F\u0921\u093F\u091F \u0906\u092A\u0915\u0947 \u092B\u094D\u0930\u0940 \u0915\u093E\u0909\u0902\u091F \u092E\u0947\u0902 \u0928\u0939\u0940\u0902 \u0917\u093F\u0928\u093E \u0917\u092F\u093E\u0964 \u0932\u093F\u0902\u0915/\u092B\u093C\u093E\u0907\u0932 \u0926\u0947\u0916\u0915\u0930 \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964",
    email: "\u0908\u092E\u0947\u0932",
    phone: "\u092B\u093C\u094B\u0928",
    planL: "\u092A\u094D\u0932\u093E\u0928",
    planFree: "\u092B\u094D\u0930\u0940",
    planPrem: "\u092A\u094D\u0930\u0940\u092E\u093F\u092F\u092E (\u0913\u0928\u0930/\u0926\u094B\u0938\u094D\u0924)",
    waLogin: "WhatsApp \u0932\u0949\u0917 \u0907\u0928",
    f0: "\u0939\u092B\u093C\u094D\u0924\u0947 \u092E\u0947\u0902 5 \u0932\u093E\u0916 \u091F\u094B\u0915\u0928 (\u092B\u094D\u0930\u0940)",
    openMenu: "\u092E\u0947\u0928\u0942 \u0916\u094B\u0932\u0947\u0902",
    closeMenu: "\u092E\u0947\u0928\u0942 \u092C\u0902\u0926 \u0915\u0930\u0947\u0902",
    menu: "\u092E\u0941\u0916\u094D\u092F \u092E\u0947\u0928\u0942",
    heyDivya: "\u0939\u0947 Julie \u2014 \u092C\u094B\u0932\u093F\u090F",
    quickActions: "\u0936\u0949\u0930\u094D\u091F\u0915\u091F",
    sHome: "\u0939\u094B\u092E",
    sChat: "\u091A\u0948\u091F",
    sVoice: "\u0935\u0949\u0907\u0938 \u0905\u0938\u093F\u0938\u094D\u091F\u0947\u0902\u091F",
    sConnect: "\u0905\u0915\u093E\u0909\u0902\u091F \u0915\u0928\u0947\u0915\u094D\u091F",
    sSetup: "\u0938\u0930\u094D\u0935\u0930 \u0914\u0930 API \u0938\u0947\u091F\u0905\u092A",
    sPlan: "\u0938\u092C\u094D\u0938\u0915\u094D\u0930\u093F\u092A\u094D\u0936\u0928",
    sAdmin: "Admin",
    planAdminKeys: "Payment keys \u091C\u094B\u0921\u093C\u0947\u0902 (Admin)",
    adminLockedT: "Admin access",
    adminChecking: "Admin access check \u0939\u094B \u0930\u0939\u093E \u0939\u0948\u2026",
    adminLockedMsg: (a) => `\u0907\u0938 account \u0915\u094B admin access \u0928\u0939\u0940\u0902 \u0939\u0948${a ? " (" + a + ")" : ""}. Admin account \u0938\u0947 login \u0915\u0930\u0947\u0902.`,
    adminCheckFail: "Admin access check \u0928\u0939\u0940\u0902 \u0939\u0941\u0906. Connection \u0926\u0947\u0916\u0915\u0930 \u092B\u093F\u0930 try \u0915\u0930\u0947\u0902.",
    adminRecheck: "\u092B\u093F\u0930 check \u0915\u0930\u0947\u0902",
    sDownload: "\u0910\u092A \u0921\u093E\u0909\u0928\u0932\u094B\u0921",
    sMemory: "\u092E\u0947\u092E\u094B\u0930\u0940",
    sSettings: "\u0938\u0947\u091F\u093F\u0902\u0917\u094D\u0938",
    logout: "\u0932\u0949\u0917 \u0906\u0909\u091F",
    gChat: "\u091A\u0948\u091F",
    gVoice: "\u0935\u0949\u0907\u0938",
    gConnect: "\u0915\u0928\u0947\u0915\u094D\u091F",
    gSetup: "\u0938\u0930\u094D\u0935\u0930 \u0938\u0947\u091F\u0905\u092A",
    gPlan: "\u092A\u094D\u0932\u093E\u0928",
    gDownload: "\u0921\u093E\u0909\u0928\u0932\u094B\u0921",
    gSettings: "\u0938\u0947\u091F\u093F\u0902\u0917\u094D\u0938",
    planDesignSub: "\u091F\u094B\u0915\u0928 \xB7 \u092A\u0939\u0932\u0947 weekly, \u092B\u093F\u0930 permanent",
    packsT: "Token packs",
    plansT: "Plans",
    buyT: "Buy",
    weeklyResetT: "Weekly reset Monday",
    connectDesignSub: "Accounts connect \u0915\u0930\u0928\u0947 \u092A\u0930 Julie \u0915\u093E\u092E \u0915\u0930\u0924\u0940 \u0939\u0948",
    settingsDesignSub: "App \xB7 account \xB7 privacy",
    setupDesignSub: "Models \xB7 servers \xB7 keys",
    voiceDesignSub: "\u092C\u094B\u0932\u093F\u090F, Julie \u0915\u093E\u092E \u0915\u0930\u0924\u0940 \u0939\u0948",
    appT: "App",
    voiceSettingsT: "Voice settings",
    recentT: "Recent",
    modelsT: "Models",
    serversT: "Servers",
    modelsReadyT: "Models ready",
    tapTalkT: "Tap \u0915\u0930\u0915\u0947 \u092C\u094B\u0932\u093F\u090F",
    voiceCmdsSub: "Call \xB7 WhatsApp \xB7 open \xB7 songs \xB7 reminders",
    connectAfterT: "Connect \u0939\u094B\u0928\u0947 \u0915\u0947 \u092C\u093E\u0926",
    connectAfterDesc: "Julie upload, mail, messages \u0938\u092C chat \u0938\u0947 \u0915\u0930\u0924\u0940 \u0939\u0948\u0964 Passwords chat \u092E\u0947\u0902 \u0915\u092D\u0940 \u0928\u0939\u0940\u0902 \u092E\u093E\u0902\u0917\u0947 \u091C\u093E\u0924\u0947\u0964",
    readyT: "ready",
    liveT: "Live",
    backupServerT: "Backup server",
    setupChipT: "Setup",
    chatModelsT: "Chat models",
    videoModelsT: "Video models",
    doneT: "Done",
    screen: (n) => `${n} \u0938\u094D\u0915\u094D\u0930\u0940\u0928`,
    newChat: "\u0928\u0908 \u091A\u0948\u091F",
    openTabs: "\u091A\u0948\u091F\u094D\u0938 \u0916\u094B\u0932\u0947\u0902",
    heySub: "\u091F\u0948\u092A \u0915\u0930\u0915\u0947 \u092C\u094B\u0932\u0947\u0902: \u0915\u0949\u0932, WhatsApp, \u0916\u094B\u0932\u0947\u0902, \u0917\u093E\u0928\u0947, \u0930\u093F\u092E\u093E\u0907\u0902\u0921\u0930",
    noJob: "\u0915\u094B\u0908 \u090F\u0921\u093F\u091F \u0928\u0939\u0940\u0902 \u0939\u0948",
    noJobSub: "\u091A\u0948\u091F \u092E\u0947\u0902 \u091F\u0949\u092A\u093F\u0915 \u092C\u0924\u093E\u0913 \u2014 Julie \u0935\u0940\u0921\u093F\u092F\u094B \u092C\u0928\u093E \u0926\u0947\u0917\u0940\u0964",
    online: "\u0911\u0928\u0932\u093E\u0907\u0928",
    thinking: "\u091F\u093E\u0907\u092A \u0915\u0930 \u0930\u0939\u0940 \u0939\u0948\u2026",
    listening: "\u0938\u0941\u0928 \u0930\u0939\u0940 \u0939\u0942\u0901\u2026",
    releaseToSend: "\u091B\u094B\u0921\u093C\u0928\u0947 \u092A\u0930 \u092D\u0947\u091C\u093E \u091C\u093E\u090F\u0917\u093E",
    typeMsg: "\u092E\u0948\u0938\u0947\u091C\u2026",
    bubblePh: "Julie se baat karo\u2026",
    holdMic: "\u092E\u093E\u0907\u0915 \u0926\u092C\u093E\u0915\u0930 \u0930\u0916\u0947\u0902, \u092C\u094B\u0932\u0947\u0902, \u092B\u093F\u0930 \u091B\u094B\u0921\u093C\u0947\u0902\u0964",
    holdToTalk: "\u0926\u092C\u093E\u0915\u0930 \u0930\u0916\u0947\u0902 \u0914\u0930 \u092C\u094B\u0932\u0947\u0902, \u092F\u093E \u092E\u0948\u0938\u0947\u091C \u092D\u0947\u091C\u0947\u0902",
    attachImage: "\u0907\u092E\u0947\u091C / \u0935\u0940\u0921\u093F\u092F\u094B \u092D\u0947\u091C\u0947\u0902",
    emptyTitle: "Julie",
    emptySub: "\u091A\u0948\u091F \u0915\u0930\u0947\u0902, \u092C\u094B\u0932\u0947\u0902, \u092F\u093E \u0915\u093E\u092E \u092C\u0924\u093E\u090F\u0901\u0964",
    s1: "YouTube \u0916\u094B\u0932\u0947\u0902",
    s2: "\u0905\u092D\u0940 \u0938\u092E\u092F \u0915\u094D\u092F\u093E \u0939\u0948?",
    s3: "\u0924\u0941\u092E \u0915\u094D\u092F\u093E-\u0915\u094D\u092F\u093E \u0915\u0930 \u0938\u0915\u0924\u0940 \u0939\u094B?",
    length: "\u0932\u0902\u092C\u093E\u0908",
    jobRun: "\u090F\u0921\u093F\u091F \u0939\u094B \u0930\u0939\u093E \u0939\u0948",
    jobRunSub: "\u0925\u094B\u0921\u093C\u093E \u0938\u092E\u092F \u0932\u0917\u0947\u0917\u093E\u0964 \u0924\u0948\u092F\u093E\u0930 \u0939\u094B\u0928\u0947 \u092A\u0930 \u092F\u0939\u0940\u0902 \u092D\u0947\u091C\u0942\u0901\u0917\u0940\u0964",
    jobDone: "\u090F\u0921\u093F\u091F \u0924\u0948\u092F\u093E\u0930 \u2713",
    jobDoneSub: "Chat \u092E\u0947\u0902 \u0926\u0947\u0916\u0947\u0902\u0964",
    jobFail: "\u090F\u0921\u093F\u091F \u092B\u093C\u0947\u0932 \u0939\u094B \u0917\u092F\u093E",
    jobFailSub: "\u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964",
    started: "\u0935\u0940\u0921\u093F\u092F\u094B \u0936\u0941\u0930\u0942 \u0915\u0930 \u0926\u093F\u092F\u093E! \u0924\u0948\u092F\u093E\u0930 \u0939\u094B\u0928\u0947 \u092A\u0930 \u092F\u0939\u0940\u0902 \u092D\u0947\u091C\u0942\u0901\u0917\u0940\u0964",
    jobReadyAgo: (a) => `${a} pehle ready hua`,
    jobStartedAgo: (a) => `${a} pehle shuru hua`,
    jobFailedAgo: (a) => `${a} pehle fail hua`,
    tapToTalk: "\u091F\u0948\u092A \u0915\u0930\u0915\u0947 \u092C\u094B\u0932\u0947\u0902",
    vIdle: "\u091F\u0948\u092A \u0915\u0930\u0915\u0947 \u092C\u094B\u0932\u0947\u0902",
    vWake: '"Hey Julie" \u0915\u0947 \u0932\u093F\u090F \u0938\u0941\u0928 \u0930\u0939\u0940 \u0939\u0942\u0901\u2026',
    vListen: "\u0938\u0941\u0928 \u0930\u0939\u0940 \u0939\u0942\u0901\u2026 \u092C\u094B\u0932\u093F\u090F",
    vThink: "\u0938\u094B\u091A \u0930\u0939\u0940 \u0939\u0942\u0901\u2026",
    vSpeak: "\u092C\u094B\u0932 \u0930\u0939\u0940 \u0939\u0942\u0901\u2026",
    vNoSR: "\u0907\u0938 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0935\u0949\u0907\u0938 \u092A\u0939\u091A\u093E\u0928 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 \u0928\u0940\u091A\u0947 \u091F\u093E\u0907\u092A \u0915\u0930\u0915\u0947 \u092D\u0947\u091C\u0947\u0902 \u2014 \u092E\u0948\u0902 \u091C\u0935\u093E\u092C \u0926\u0942\u0901\u0917\u0940\u0964",
    vStop: "\u0930\u094B\u0915\u0947\u0902",
    vErrNet: "\u0935\u0949\u0907\u0938 \u0915\u0947 \u0932\u093F\u090F \u0907\u0902\u091F\u0930\u0928\u0947\u091F \u091A\u093E\u0939\u093F\u090F \u2014 \u0928\u0947\u091F\u0935\u0930\u094D\u0915 \u0926\u0947\u0916\u0915\u0930 \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964",
    vErrNoSpeech: "\u0938\u0941\u0928\u093E\u0908 \u0928\u0939\u0940\u0902 \u0926\u093F\u092F\u093E\u0964 \u0911\u0930\u094D\u092C \u091F\u0948\u092A \u0915\u0930\u0915\u0947 \u092B\u093F\u0930 \u092C\u094B\u0932\u0947\u0902, \u092F\u093E \u0928\u0940\u091A\u0947 \u091F\u093E\u0907\u092A \u0915\u0930\u0947\u0902\u0964",
    vErrMic: "\u092E\u093E\u0907\u0915 \u0915\u093E\u092E \u0928\u0939\u0940\u0902 \u0915\u0930 \u0930\u0939\u093E\u0964 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u0938\u0947\u091F\u093F\u0902\u0917\u094D\u0938 \u092E\u0947\u0902 \u092E\u093E\u0907\u0915 \u0905\u0928\u0941\u092E\u0924\u093F \u0926\u0947\u0902\u0964",
    vErrLang: "\u0907\u0938 \u092D\u093E\u0937\u093E \u0915\u0940 \u0935\u0949\u0907\u0938 \u092A\u0939\u091A\u093E\u0928 \u0907\u0938 \u092B\u093C\u094B\u0928 \u092E\u0947\u0902 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 \u0928\u0940\u091A\u0947 \u091F\u093E\u0907\u092A \u0915\u0930\u0947\u0902\u0964",
    vErrGeneric: "\u0935\u0949\u0907\u0938 \u0936\u0941\u0930\u0942 \u0928\u0939\u0940\u0902 \u0939\u0941\u0908\u0964 \u092B\u093F\u0930 \u091F\u0948\u092A \u0915\u0930\u0947\u0902, \u092F\u093E \u0928\u0940\u091A\u0947 \u091F\u093E\u0907\u092A \u0915\u0930\u0947\u0902\u0964",
    vTypePh: "Julie \u0915\u094B \u091F\u093E\u0907\u092A \u0915\u0930\u0947\u0902\u2026",
    vSend: "\u092D\u0947\u091C\u0947\u0902",
    wakeSub: "\u0938\u093F\u0930\u094D\u092B\u093C \u091C\u092C \u0910\u092A \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u092A\u0930 \u0916\u0941\u0932\u093E \u0939\u094B, \u0924\u092C \u0938\u0941\u0928\u0924\u0940 \u0939\u0948",
    freeTitle: "\u092B\u094D\u0930\u0940:",
    freeList: "\u0939\u092B\u093C\u094D\u0924\u0947 \u092E\u0947\u0902 5 \u0936\u0949\u0930\u094D\u091F\u094D\u0938 (\u092B\u094D\u0930\u0940), \u0915\u0949\u0932, WhatsApp \u092E\u0948\u0938\u0947\u091C, \u0910\u092A\u094D\u0938/\u0938\u093E\u0907\u091F \u0916\u094B\u0932\u0928\u093E, \u0917\u093E\u0928\u0947, \u0930\u093F\u092E\u093E\u0907\u0902\u0921\u0930, \u0938\u092E\u092F, \u092E\u094C\u0938\u092E, \u091B\u094B\u091F\u0947 \u0938\u0935\u093E\u0932\u0964",
    proTitle: "\u092A\u094D\u0930\u094B:",
    proList: "\u0905\u0928\u0932\u093F\u092E\u093F\u091F\u0947\u0921 \u0936\u0949\u0930\u094D\u091F\u094D\u0938, \u092E\u0932\u094D\u091F\u0940-\u0938\u094D\u091F\u0947\u092A \u090F\u091C\u0947\u0902\u091F \u0915\u093E\u092E, \u0932\u0902\u092C\u0940 \u0930\u093F\u0938\u0930\u094D\u091A, \u0905\u0915\u093E\u0909\u0902\u091F \u0911\u091F\u094B\u092E\u0947\u0936\u0928\u0964",
    voiceHonest: "Julie \u0938\u093F\u0930\u094D\u092B\u093C \u091C\u092C \u0910\u092A \u0916\u0941\u0932\u093E \u0939\u094B \u0914\u0930 \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u092A\u0930 \u0939\u094B, \u0924\u092C \u0938\u0941\u0928\u0924\u0940 \u0939\u0948 (\u0935\u0947\u092C \u0910\u092A \u092C\u0948\u0915\u0917\u094D\u0930\u093E\u0909\u0902\u0921 \u092E\u0947\u0902 \u0928\u0939\u0940\u0902 \u0938\u0941\u0928\u0924\u093E)\u0964 \u0915\u0949\u0932/WhatsApp \u091A\u0941\u092A\u091A\u093E\u092A \u0928\u0939\u0940\u0902 \u092D\u0947\u091C \u0938\u0915\u0924\u0940: \u0921\u093E\u092F\u0932\u0930 \u092F\u093E WhatsApp \u0938\u092C \u0915\u0941\u091B \u092D\u0930\u0915\u0930 \u0916\u094B\u0932\u0924\u0940 \u0939\u0948, \u0906\u092A Call/Send \u0926\u092C\u093E\u0924\u0947 \u0939\u0948\u0902\u0964 \u0935\u0949\u0907\u0938 \u092A\u0939\u091A\u093E\u0928 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u0915\u0940 \u0938\u0930\u094D\u0935\u093F\u0938 (Chrome \u092E\u0947\u0902 Google) \u0938\u0947 \u0939\u094B\u0924\u0940 \u0939\u0948\u0964",
    callBtn: (n) => `\u0915\u0949\u0932 \u0915\u0930\u0947\u0902 ${n}`,
    waBtn: "WhatsApp \u0916\u094B\u0932\u0947\u0902",
    openBtn: (n) => `${n} \u0916\u094B\u0932\u0947\u0902`,
    playBtn: "YouTube \u092A\u0930 \u0938\u0941\u0928\u0947\u0902",
    openedTab: (n) => `${n} naye tab mein khola`,
    openedApp: (n) => `${n} khola`,
    openYTApp: "YouTube \u0910\u092A \u0916\u0941\u0932 \u0917\u092F\u093E \u2713",
    ytNoApp: "YouTube \u0910\u092A \u0928\u0939\u0940\u0902 \u0916\u0941\u0932\u093E \u2014 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0916\u094B\u0932\u093E\u0964 Julie Android app install \u0915\u0930\u0915\u0947 Accessibility on \u0915\u0930\u0947\u0902, \u092B\u093F\u0930 app \u092E\u0947\u0902 \u0939\u0940 play \u0915\u0930\u0942\u0901\u0917\u0940\u0964",
    ytOpening: "YouTube \u0910\u092A \u0916\u094B\u0932 \u0930\u0939\u0940 \u0939\u0942\u0901\u2026",
    waApp: "WhatsApp \u0910\u092A \u0916\u0941\u0932 \u0917\u092F\u093E \u2713",
    appNoApp: (n) => `${n} \u0910\u092A \u0907\u0938 \u092B\u093C\u094B\u0928 \u092E\u0947\u0902 \u0928\u0939\u0940\u0902 \u0939\u0948 \u2014 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0916\u094B\u0932\u093E\u0964`,
    waNoApp: "WhatsApp \u0910\u092A \u0928\u0939\u0940\u0902 \u0916\u0941\u0932\u093E \u2014 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0916\u094B\u0932\u093E\u0964",
    waOpening: "WhatsApp \u0910\u092A \u0916\u094B\u0932 \u0930\u0939\u0940 \u0939\u0942\u0901\u2026",
    waSent: "WhatsApp message \u092D\u0947\u091C\u093E \u2713",
    waReady: "WhatsApp \u0916\u094B\u0932\u093E \u2014 message \u0924\u0948\u092F\u093E\u0930 \u0939\u0948; \u092D\u0947\u091C\u093E \u0917\u092F\u093E \u092F\u093E \u0928\u0939\u0940\u0902 chat \u092E\u0947\u0902 \u0926\u0947\u0916\u0947\u0902",
    bubbleBridgeErr: "Julie app update \u0915\u0930\u0947\u0902 \u2014 bubble bridge \u0915\u093E\u092E \u0928\u0939\u0940\u0902 \u0915\u0930 \u0930\u0939\u093E",
    updBanner: (v) => `\u0928\u092F\u093E \u0935\u0930\u094D\u0936\u0928 ${v} \u0906 \u0917\u092F\u093E \u2014 \u0930\u093F\u092B\u094D\u0930\u0947\u0936 \u0915\u0930\u0947\u0902\u0964`,
    updRefresh: "\u0930\u093F\u092B\u094D\u0930\u0947\u0936 \u0915\u0930\u0947\u0902",
    updCheck: "\u0910\u092A \u0905\u092A\u0921\u0947\u091F \u091A\u0947\u0915 \u0915\u0930\u0947\u0902",
    updLatest: "\u0910\u092A \u0932\u0947\u091F\u0947\u0938\u094D\u091F \u0935\u0930\u094D\u0936\u0928 \u092A\u0930 \u0939\u0948 \u2713",
    bubbleT: "Chat bubble (\u0926\u0942\u0938\u0930\u0947 apps \u0915\u0947 \u090A\u092A\u0930)",
    bubbleSub: "Julie \u0915\u093E bubble \u0926\u0942\u0938\u0930\u0947 apps \u0915\u0947 \u090A\u092A\u0930 \u092D\u0940 \u0926\u093F\u0916\u0947\u0917\u093E",
    bubbleNeedApp: "Bubble \u0915\u0947 \u0932\u093F\u090F Julie Android app (APK) \u091A\u093E\u0939\u093F\u090F \u2014 browser \u092E\u0947\u0902 \u0928\u0939\u0940\u0902 \u0939\u094B\u0917\u093E",
    bubbleNeedPerm: "Settings \u092E\u0947\u0902 'Display over other apps' allow \u0915\u0930\u0947\u0902",
    bubbleOn: "Bubble on \u0939\u094B \u0917\u092F\u093E \u2713",
    bubbleOff: "Bubble off \u0915\u093F\u092F\u093E",
    phoneT: "Phone control",
    phoneSub: "Chat \u0938\u0947 phone apps control \u0915\u0930\u0947\u0902",
    phoneNeedApp: "Phone control \u0915\u0947 \u0932\u093F\u090F Julie Android app (APK) \u091A\u093E\u0939\u093F\u090F",
    phoneNeedAccess: "Settings \u2192 Accessibility \u092E\u0947\u0902 Julie on \u0915\u0930\u0947\u0902, \u092B\u093F\u0930 \u092A\u0942\u091B\u0947\u0902",
    phoneDone: "Phone \u092A\u0930 \u0915\u093F\u092F\u093E \u2713",
    phoneFail: "Phone \u092A\u0930 \u0928\u0939\u0940\u0902 \u0939\u0941\u0906 \u2014 screen \u092A\u0930 \u0928\u0939\u0940\u0902 \u0926\u093F\u0916\u093E",
    phoneSetBtn: "Accessibility settings \u0916\u094B\u0932\u0947\u0902",
    phoneOn: "Phone control ready \u2713",
    openBlocked: "Browser ne roka \u2014 neeche link dabao",
    openOff: "Auto-open band hai \u2014 neeche link dabao",
    calBtn: "Google Calendar \u092E\u0947\u0902 \u091C\u094B\u0921\u093C\u0947\u0902",
    subBtn: "\u092A\u094D\u0932\u093E\u0928 \u0926\u0947\u0916\u0947\u0902",
    pickContact: "\u0915\u0949\u0928\u094D\u091F\u0948\u0915\u094D\u091F \u0938\u0947 \u091A\u0941\u0928\u0947\u0902",
    typeNumber: "\u0928\u0902\u092C\u0930 \u091F\u093E\u0907\u092A \u0915\u0930\u0947\u0902",
    noNumber: (n) => `${n} \u0915\u093E \u0928\u0902\u092C\u0930 \u092E\u0947\u0930\u0947 \u092A\u093E\u0938 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 "${n} \u0938\u0947\u0935 \u0915\u0930\u0947\u0902 98xxxxxxxx" \u0915\u0939\u0947\u0902, \u092F\u093E \u0915\u0949\u0928\u094D\u091F\u0948\u0915\u094D\u091F \u0938\u0947 \u091A\u0941\u0928\u0947\u0902\u0964`,
    askNumber: (n) => `${n} \u0915\u093E \u092B\u093C\u094B\u0928 \u0928\u0902\u092C\u0930?`,
    saved: (n, x) => `${n} \u0915\u093E \u0928\u0902\u092C\u0930 \u0938\u0947\u0935 \u0915\u0930 \u0932\u093F\u092F\u093E (+${x})\u0964 \u092F\u0939 \u0938\u093F\u0930\u094D\u092B\u093C \u0907\u0938\u0940 \u092B\u093C\u094B\u0928 \u092E\u0947\u0902 \u0930\u0939\u0947\u0917\u093E\u0964`,
    remFire: (t2) => `\u0930\u093F\u092E\u093E\u0907\u0902\u0921\u0930: ${t2}`,
    notifTitle: "Julie \u0930\u093F\u092E\u093E\u0907\u0902\u0921\u0930",
    connectNote: "\u0932\u0949\u0917 \u0907\u0928 \u092A\u0947\u091C \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0916\u0941\u0932\u0947\u0917\u093E\u0964 \u0915\u0928\u0947\u0915\u094D\u091F \u0939\u094B\u0928\u0947 \u0915\u0947 \u092C\u093E\u0926 \u092F\u0939\u093E\u0901 \u0935\u093E\u092A\u0938 \u0906\u090F\u0901\u0964",
    connect: "\u0915\u0928\u0947\u0915\u094D\u091F",
    connectedP: "\u0915\u0928\u0947\u0915\u094D\u091F\u0947\u0921",
    soon: "\u091C\u0932\u094D\u0926 \u0906 \u0930\u0939\u093E \u0939\u0948",
    ytNoChannel: "\u0915\u0928\u0947\u0915\u094D\u091F\u0947\u0921, \u0932\u0947\u0915\u093F\u0928 \u0907\u0938 \u0905\u0915\u093E\u0909\u0902\u091F \u092A\u0930 YouTube \u091A\u0948\u0928\u0932 \u0928\u0939\u0940\u0902 \u092E\u093F\u0932\u093E",
    connNoAccount: "\u0915\u0928\u0947\u0915\u094D\u091F\u0947\u0921, \u0932\u0947\u0915\u093F\u0928 \u0915\u094B\u0908 \u0905\u0915\u093E\u0909\u0902\u091F \u0928\u0939\u0940\u0902 \u092E\u093F\u0932\u093E",
    ytNoChannelShort: "\u091A\u0948\u0928\u0932 \u0928\u0939\u0940\u0902 \u092E\u093F\u0932\u093E",
    connNoAccountShort: "\u0905\u0915\u093E\u0909\u0902\u091F \u0928\u0939\u0940\u0902 \u092E\u093F\u0932\u093E",
    acctTitle: "Google \u0916\u093E\u0924\u0947",
    acctAdd: "\uFF0B \u0916\u093E\u0924\u093E \u091C\u094B\u0921\u093C\u0947\u0902",
    addAcc: "+ Add acc",
    acctDefault: "\u0921\u093F\u092B\u093C\u0949\u0932\u094D\u091F",
    acctMakeDefault: "\u0921\u093F\u092B\u093C\u0949\u0932\u094D\u091F \u0915\u0930\u0947\u0902",
    acctRemove: "\u0939\u091F\u093E\u090F\u0902",
    acctRemoveQ: "\u092F\u0939 \u0916\u093E\u0924\u093E \u0939\u091F\u093E\u090F\u0902?",
    acctCap: "10 \u0916\u093E\u0924\u0947 \u0939\u094B \u0917\u090F \u2014 \u0928\u092F\u093E \u091C\u094B\u0921\u093C\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F \u092A\u0939\u0932\u0947 \u090F\u0915 \u0939\u091F\u093E\u090F\u0902\u0964",
    acctYtNone: "YouTube \u091A\u0948\u0928\u0932 \u0928\u0939\u0940\u0902 \u0939\u0948",
    acctExpired: "\u092B\u093F\u0930 \u0938\u0947 \u0915\u0928\u0947\u0915\u094D\u091F \u0915\u0930\u0947\u0902",
    ytWallShort: "\u091A\u0948\u0928\u0932 verify \u0928\u0939\u0940\u0902 \u0939\u0941\u0906",
    ytWall: "\u0915\u0928\u0947\u0915\u094D\u091F\u0947\u0921, \u0932\u0947\u0915\u093F\u0928 \u091A\u0948\u0928\u0932 verify \u0928\u0939\u0940\u0902 \u0939\u094B \u092A\u093E\u092F\u093E (YouTube API wall) \u2014 \u0907\u0938\u0915\u093E \u092E\u0924\u0932\u092C \u092F\u0939 \u0928\u0939\u0940\u0902 \u0915\u093F \u0905\u0915\u093E\u0909\u0902\u091F \u092A\u0930 \u091A\u0948\u0928\u0932 \u0928\u0939\u0940\u0902 \u0939\u0948; \u092C\u093E\u0926 \u092E\u0947\u0902 \u092B\u093F\u0930 \u0926\u0947\u0916\u0947\u0902",
    acctYtWall: "\u091A\u0948\u0928\u0932 verify \u0928\u0939\u0940\u0902 \u0939\u0941\u0906",
    passTitle: "Secure password card",
    passSub: "\u0905\u092A\u0928\u093E provider-account password \u092F\u0939\u093E\u0901 save \u0915\u0930\u0947\u0902 \u2014 \u092F\u0939 sealed \u0930\u0939\u0924\u093E \u0939\u0948, \u0915\u092D\u0940 \u0926\u093F\u0916\u0924\u093E \u0928\u0939\u0940\u0902, \u0914\u0930 chat \u092E\u0947\u0902 \u0915\u092D\u0940 \u0928 \u092D\u0947\u091C\u0947\u0902\u0964 Sign-in \u0915\u0947 \u0938\u092E\u092F Julie \u0907\u0938\u0947 \u0905\u092A\u0928\u0947 \u0906\u092A \u0907\u0938\u094D\u0924\u0947\u092E\u093E\u0932 \u0915\u0930\u0947\u0917\u0940 \u0914\u0930 \u092B\u093F\u0930 \u0928\u0939\u0940\u0902 \u092A\u0942\u091B\u0947\u0917\u0940\u0964",
    passProvL: "Provider",
    passEmailL: "Email (account email, \u0905\u0917\u0930 \u0939\u094B)",
    passL: "Password",
    passPh: "Password \u092F\u0939\u093E\u0901 \u0932\u093F\u0916\u0947\u0902",
    passSave: "Sealed save \u0915\u0930\u0947\u0902",
    passSaved: "Saved \u2713 \u2014 sealed",
    passNone: "\u0905\u092D\u0940 \u0915\u094B\u0908 password save \u0928\u0939\u0940\u0902 \u0939\u0948\u0964",
    passChain: "Julie \u0926\u094D\u0935\u093E\u0930\u093E \u092C\u0928\u093E\u090F \u091C\u093E\u0928\u0947 \u0935\u093E\u0932\u0947 \u0928\u090F accounts \u0915\u0947 \u0932\u093F\u090F",
    passDel: "Saved password \u0939\u091F\u093E\u090F\u0902",
    passMsgOk: "Saved \u2713 \u2014 sealed, \u0915\u093F\u0938\u0940 \u0915\u094B \u0928\u0939\u0940\u0902 \u0926\u093F\u0916\u0947\u0917\u093E\u0964",
    setupIntro: "\u0938\u093F\u0930\u094D\u092B\u093C \u0926\u094B \u0924\u0930\u0940\u0915\u0947: (1) Automate with Julie \u2014 Julie \u0916\u0941\u0926 \u0938\u092C setup \u0915\u0930\u0924\u0940 \u0939\u0948, \u0906\u092A\u0915\u0940 \u090F\u0915 \u092C\u093E\u0930 \u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928 \u0938\u0947\u0964 (2) Manual \u2014 \u092A\u0939\u0932\u0947 \u0938\u0947 model key \u0939\u0948 \u0924\u094B \u0928\u0940\u091A\u0947 Add Model \u092E\u0947\u0902 \u0926\u0947\u0902\u0964 \u092C\u0938 \u0907\u0924\u0928\u093E \u0939\u0940\u0964",
    autoTitle: "Automate with Julie",
    modelTitle: "Manual \u2014 Add Model",
    modelSub: "\u092A\u0939\u0932\u0947 \u0938\u0947 \u0915\u094B\u0908 AI model key \u0939\u0948? \u092F\u0939\u093E\u0901 \u0926\u0947\u0902 \u2014 Julie test \u0915\u0930\u0915\u0947 save \u0915\u0930\u0947\u0917\u0940 \u0914\u0930 \u0909\u0938\u0947 \u0939\u0940 \u0906\u092A\u0915\u0940 chat brain \u092C\u0928\u093E\u090F\u0917\u0940\u0964 Key chat \u092E\u0947\u0902 \u0928 \u092D\u0947\u091C\u0947\u0902 \u2014 \u0938\u093F\u0930\u094D\u092B\u093C \u0907\u0938 secure card \u092E\u0947\u0902 \u0921\u093E\u0932\u0947\u0902\u0964",
    modelNameL: "Model name",
    modelKeyL: "API key",
    modelNamePh: "\u091C\u0948\u0938\u0947: gpt-5 \u2014 \u092F\u093E \u0938\u093F\u0930\u094D\u092B\u093C provider: cerebras, groq",
    modelKeyPh: "API key paste \u0915\u0930\u0947\u0902",
    modelOwn: "\u0906\u092A\u0915\u0940 key \u0906\u092A\u0915\u0947 \u0905\u092A\u0928\u0947 server \u092A\u0930 \u0939\u0940 sealed \u0930\u0939\u0924\u0940 \u0939\u0948 \u2014 \u0907\u0938\u0932\u093F\u090F \u0909\u0938\u0915\u093E misuse \u0928\u0939\u0940\u0902 \u0939\u094B \u0938\u0915\u0924\u093E \u0914\u0930 \u0935\u0939 \u0915\u093F\u0938\u0940 \u0915\u094B \u0926\u093F\u0916\u0924\u0940 \u0928\u0939\u0940\u0902\u0964",
    kaggleTitle: "Kaggle GPU \u2014 \u0924\u0947\u091C\u093C voice",
    kaggleSub: "Voice \u091C\u0932\u094D\u0926\u0940 \u0924\u0948\u092F\u093E\u0930 \u0939\u094B\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F free GPU. Julie Automate \u0938\u0947 \u0906\u092A\u0915\u093E Kaggle account \u0916\u0941\u0926 \u092C\u0928\u093E \u0938\u0915\u0924\u0940 \u0939\u0948 (\u0938\u093F\u0930\u094D\u092B\u093C OTP/captcha steps \u0906\u092A\u0938\u0947 \u092A\u0942\u091B\u0947\u0917\u0940) \u2014 \u092F\u093E kaggle.com \u092A\u0930 \u0916\u0941\u0926 account \u092C\u0928\u093E\u0915\u0930 phone verify \u0915\u0930\u0947\u0902, \u092B\u093F\u0930 Settings \u2192 API \u2192 Create New Token \u0938\u0947 kaggle.json \u0915\u093E username + key \u092F\u0939\u093E\u0901 paste \u0915\u0930\u0947\u0902\u0964",
    kaggleUserL: "Kaggle username",
    kaggleKeyL: "API key",
    kaggleUserPh: "Kaggle username",
    kaggleKeyPh: "kaggle.json \u0935\u093E\u0932\u0940 key paste \u0915\u0930\u0947\u0902",
    kaggleNone: "Kaggle \u0905\u092D\u0940 connect \u0928\u0939\u0940\u0902 \u0939\u0941\u0906\u0964",
    kaggleConnected: (m) => `Kaggle connected \u2713 \u2014 ${m}`,
    kaggleOwn: "\u0906\u092A\u0915\u093E Kaggle account, \u0906\u092A\u0915\u0940 key \u2014 sealed save \u0939\u094B\u0924\u0940 \u0939\u0948, \u0915\u093F\u0938\u0940 \u0915\u094B \u0926\u093F\u0916\u0924\u0940 \u0928\u0939\u0940\u0902\u0964 Kaggle \u0915\u0940 limit \u0916\u093C\u0924\u094D\u092E \u0939\u094B \u0924\u094B Julie \u0905\u092A\u0928\u0947 \u0906\u092A GitHub runners \u092A\u0930 switch \u0915\u0930 \u091C\u093E\u0924\u0940 \u0939\u0948\u0964",
    modelNone: "\u0905\u092D\u0940 \u0906\u092A\u0915\u0940 \u0905\u092A\u0928\u0940 \u0915\u094B\u0908 model save \u0928\u0939\u0940\u0902 \u0939\u0948\u0964",
    modelConnected: (m) => `Connected \u2713 \u2014 ${m}`,
    keysTitle: (n) => `\u0906\u092A\u0915\u0940 keys (${n})`,
    keysNone: "\u0905\u092D\u0940 \u0915\u094B\u0908 key add \u0928\u0939\u0940\u0902 \u0939\u0941\u0908\u0964",
    modelHealthT: (n) => `Chat models: ${n}`,
    modelHealthNone: "\u0905\u092D\u0940 \u0915\u094B\u0908 model load \u0928\u0939\u0940\u0902 \u0939\u0941\u0906 \u2014 \u0928\u0940\u091A\u0947 Add Model \u092E\u0947\u0902 \u090F\u0915 key \u090F\u0915 \u092C\u093E\u0930 paste \u0915\u0930\u0947\u0902, login \u0915\u0940 \u091C\u093C\u0930\u0942\u0930\u0924 \u0928\u0939\u0940\u0902\u0964",
    modelHealthInvalid: (name) => `${name} key \u0915\u093E\u092E \u0928\u0939\u0940\u0902 \u0915\u0930 \u0930\u0939\u0940 \u2014 Add Model \u092E\u0947\u0902 fresh ${name} key \u090F\u0915 \u092C\u093E\u0930 paste \u0915\u0930\u0947\u0902\u0964`,
    memSub: "Julie \u0906\u092A\u0915\u0947 \u092C\u093E\u0930\u0947 \u092E\u0947\u0902 \u091C\u094B \u092F\u093E\u0926 \u0930\u0916\u0924\u0940 \u0939\u0948 \u0935\u0939 \u092F\u0939\u093E\u0901 \u0926\u0947\u0916\u0947\u0902 \u2014 \u0917\u093C\u0932\u0924 \u0939\u094B \u0924\u094B edit \u0915\u0930\u0947\u0902, \u0928 \u091A\u093E\u0939\u093F\u090F \u0924\u094B forget \u0915\u0930\u0947\u0902\u0964",
    memNotes: "\u091C\u094B \u0906\u092A\u0928\u0947 \u092F\u093E\u0926 \u0930\u0916\u0928\u0947 \u0915\u094B \u0915\u0939\u093E",
    memSummaries: "\u092A\u093F\u091B\u0932\u0940 \u092C\u093E\u0924\u091A\u0940\u0924 \u0915\u0947 \u0938\u093E\u0930\u093E\u0902\u0936",
    memEmpty: "\u0905\u092D\u0940 \u0915\u0941\u091B \u092F\u093E\u0926 \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 Chat \u092E\u0947\u0902 'remember\u2026' \u0915\u0939\u0947\u0902 \u0924\u094B \u092F\u0939\u093E\u0901 \u0926\u093F\u0916\u0947\u0917\u093E\u0964",
    memEdit: "Edit",
    memForget: "Forget",
    memSave: "Save",
    memCancel: "Cancel",
    memSaved: "Save \u0939\u094B \u0917\u092F\u093E \u2713",
    memForgot: "\u092D\u0941\u0932\u093E \u0926\u093F\u092F\u093E \u2713",
    memFacts: "\u0906\u092A\u0915\u0940 \u091C\u093E\u0928\u0915\u093E\u0930\u0940",
    keyWorking: "Working \u2713",
    keyNotWorking: "\u0915\u093E\u092E \u0928\u0939\u0940\u0902 \u0915\u0930 \u0930\u0939\u0940",
    keySrcManual: "Manual",
    keySrcDivya: "Julie added",
    modelTesting: "Test \u0939\u094B \u0930\u0939\u093E \u0939\u0948\u2026",
    tcTitle: "Take Control \u2014 sign-in screen",
    tcHint: "\u092F\u0939 screen Julie \u0915\u0947 browser \u0915\u0940 \u0939\u0948\u0964 Screen \u092A\u0930 tap \u0915\u0930\u0915\u0947 \u0914\u0930 \u0928\u0940\u091A\u0947 box \u092E\u0947\u0902 type \u0915\u0930\u0915\u0947 sign in \u0915\u0930\u0947\u0902 \u2014 \u092B\u093F\u0930 \u090A\u092A\u0930 '\u092E\u0948\u0902\u0928\u0947 \u0915\u0930 \u0926\u093F\u092F\u093E \u2713' \u0926\u092C\u093E\u090F\u0901\u0964",
    tcTypeBtn: "Type \u0915\u0930\u0947\u0902",
    tcPh: "\u092F\u0939\u093E\u0901 type \u0915\u0930\u0947\u0902\u2026",
    googleRow: "Continue with Google",
    googleSub: "\u0906\u092A\u0915\u093E \u0908\u092E\u0947\u0932 \u0938\u0947\u091F\u0905\u092A \u0915\u0947 \u0932\u093F\u090F \u0907\u0938\u094D\u0924\u0947\u092E\u093E\u0932 \u0939\u094B\u0917\u093E",
    continueGoogle: "\u091C\u093E\u0930\u0940 \u0930\u0916\u0947\u0902",
    orLoginPw: "\u092F\u093E",
    consent: "\u092E\u0948\u0902 Julie \u0915\u094B \u0905\u092A\u0928\u0940 keys \u090F\u0928\u094D\u0915\u094D\u0930\u093F\u092A\u094D\u091F \u0915\u0930\u0915\u0947 \u0938\u0947\u0935 \u0915\u0930\u0928\u0947 \u0914\u0930 \u0938\u093F\u0930\u094D\u092B\u093C \u092E\u0947\u0930\u0940 \u0930\u093F\u0915\u094D\u0935\u0947\u0938\u094D\u091F \u0915\u0947 \u0932\u093F\u090F \u0907\u0938\u094D\u0924\u0947\u092E\u093E\u0932 \u0915\u0930\u0928\u0947 \u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928 \u0926\u0947\u0924\u093E/\u0926\u0947\u0924\u0940 \u0939\u0942\u0901\u0964",
    guideBtn: "\u{1F50A} \u0935\u0949\u0907\u0938 \u0938\u0947 \u092E\u0948\u0928\u0941\u0905\u0932 \u0938\u0947\u091F\u0905\u092A",
    needConsent: "Julie \u0915\u094B \u0916\u093C\u0941\u0926 \u0915\u0930\u0928\u0947 \u0926\u0947\u0902? \u0935\u0939 \u0939\u0930 step \u0916\u093C\u0941\u0926 \u0915\u0930\u0947\u0917\u0940 \u2014 code \u092A\u0942\u091B\u093E \u091C\u093E\u090F \u0924\u092D\u0940 \u0906\u092A type \u0915\u0930\u0947\u0902\u0917\u0947\u0964",
    allow: "\u0905\u0932\u093E\u0909 \u0915\u0930\u0947\u0902",
    cancel: "\u0915\u0948\u0902\u0938\u093F\u0932",
    save: "\u0938\u0947\u0935 \u0915\u0930\u0947\u0902",
    next: "\u0905\u0917\u0932\u093E \u0938\u094D\u091F\u0947\u092A",
    done: "\u0939\u094B \u0917\u092F\u093E",
    delData: "\u092E\u0947\u0930\u093E \u0921\u0947\u091F\u093E \u0921\u093F\u0932\u0940\u091F \u0915\u0930\u0947\u0902",
    delDataConfirm: "\u0906\u092A\u0915\u093E \u0905\u0915\u093E\u0909\u0902\u091F, \u091A\u0948\u091F, \u091F\u094B\u0915\u0928 \u2014 \u0938\u092C \u0921\u093F\u0932\u0940\u091F \u0939\u094B \u091C\u093E\u090F\u0917\u093E\u0964 \u092F\u0939 \u0935\u093E\u092A\u0938 \u0928\u0939\u0940\u0902 \u0939\u094B\u0917\u093E\u0964 \u0915\u0928\u094D\u092B\u093C\u0930\u094D\u092E \u0915\u0930\u0947\u0902?",
    delDataDone: "\u0906\u092A\u0915\u093E \u0921\u0947\u091F\u093E \u0921\u093F\u0932\u0940\u091F \u0915\u0930 \u0926\u093F\u092F\u093E \u0917\u092F\u093E\u0964",
    templateLabel: "\u0938\u094D\u091F\u093E\u0907\u0932 \u091F\u0947\u092E\u094D\u092A\u0932\u0947\u091F",
    stepNot: "\u0905\u092D\u0940 \u0938\u0947\u091F \u0928\u0939\u0940\u0902 \u0939\u0948",
    stepOk: (w) => `\u0915\u0928\u0947\u0915\u094D\u091F\u0947\u0921${w ? " \xB7 " + w : ""}`,
    stepFail: "\u091F\u0947\u0938\u094D\u091F \u092B\u093C\u0947\u0932",
    oneTap: "\u0935\u0928-\u091F\u0948\u092A \u0915\u0928\u0947\u0915\u094D\u091F",
    openCreate: "\u0916\u094B\u0932\u0947\u0902 \u0914\u0930 key \u092C\u0928\u093E\u090F\u0901",
    pasteKey: "Key \u092F\u0939\u093E\u0901 \u092A\u0947\u0938\u094D\u091F \u0915\u0930\u0947\u0902",
    paste: "\u092A\u0947\u0938\u094D\u091F \u0915\u0930\u0947\u0902",
    testSave: "\u091F\u0947\u0938\u094D\u091F \u0914\u0930 \u0938\u0947\u0935 \u0915\u0930\u0947\u0902",
    test: "\u091F\u0947\u0938\u094D\u091F",
    remove: "\u0939\u091F\u093E\u090F\u0901",
    oauthSoon: "OAuth \u0932\u0949\u0917 \u0907\u0928 \u091C\u0932\u094D\u0926 \u0906 \u0930\u0939\u093E \u0939\u0948; \u0905\u092D\u0940 \u091F\u094B\u0915\u0928 \u092A\u0947\u0938\u094D\u091F \u0915\u0930\u0947\u0902\u0964",
    foundKey: (n, l) => `${n} key \u092E\u093F\u0932\u0940 (\u2026${l})\u0964 \u0938\u0947\u0935 \u0915\u0930\u0947\u0902?`,
    keySaved: (n) => `${n} key \u0938\u0947\u0935 \u0939\u094B \u0917\u0908, \u091F\u0947\u0938\u094D\u091F \u092A\u093E\u0938\u0964`,
    keyBad: (n) => `\u092F\u0939 ${n} key \u091C\u0948\u0938\u0940 \u0928\u0939\u0940\u0902 \u0932\u0917\u0924\u0940\u0964`,
    guideStep: (n, d) => `${n} \u092E\u0948\u0928\u0941\u0905\u0932 step\u0964 ${d} \u0905\u0917\u0930 \u0906\u092A\u0915\u0947 \u092A\u093E\u0938 key \u0939\u0948 \u0924\u094B \u092F\u0939\u093E\u0901 paste \u0915\u0930\u0947\u0902 \u2014 \u092F\u093E \u0935\u0928-\u091F\u0948\u092A \u0938\u0947\u091F\u0905\u092A \u0938\u0947 Julie \u0938\u092C \u0915\u0930 \u0926\u0947\u0917\u0940\u0964`,
    guideReturn: "Key \u0915\u0949\u092A\u0940 \u0915\u0930 \u0932\u0940? \u0915\u094D\u0932\u093F\u092A\u092C\u094B\u0930\u094D\u0921 \u0926\u0947\u0916 \u0930\u0939\u0940 \u0939\u0942\u0901\u0964",
    guidePaste: "Key \u092C\u0949\u0915\u094D\u0938 \u092E\u0947\u0902 \u092A\u0947\u0938\u094D\u091F \u0915\u0930\u0947\u0902 \u0914\u0930 Test & save \u0926\u092C\u093E\u090F\u0901\u0964",
    guideDone: "\u0938\u093E\u0930\u0947 \u0938\u094D\u091F\u0947\u092A \u0939\u094B \u0917\u090F\u0964 \u092C\u0939\u0941\u0924 \u092C\u0922\u093C\u093F\u092F\u093E!",
    guideNextQ: (n) => `\u0905\u0917\u0932\u093E: ${n}\u0964 \u091C\u093E\u0930\u0940 \u0930\u0916\u0942\u0901?`,
    serverTitle: "\u0906\u092A\u0915\u093E \u0905\u092A\u0928\u093E \u0938\u0930\u094D\u0935\u0930: ",
    serverText: "Cloudflare server \u092D\u0940 Julie \u0939\u0940 setup \u0915\u0930\u0924\u0940 \u0939\u0948 \u2014 \u0906\u092A\u0915\u0940 \u090F\u0915 \u092C\u093E\u0930 \u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928 \u0938\u0947\u0964 \u0906\u092A\u0915\u094B \u0915\u0941\u091B \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E \u0939\u0948\u0964",
    serverShifted: (n) => `Server 1 hit its limit \u2014 shifted to ${n}. Julie keeps working.`,
    serverBack: "Server 1 is back \u2014 returned to it.",
    serverLogin: "Log in on the backup server \u2014 your main session is safe.",
    serverPoolT: "Your servers (auto-shift)",
    serverSetupBtn: "Set up a backup server",
    serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?",
    serverSetupStart: "Backup server setup started \u2014 the sign-in step will show here when it comes.",
    serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.",
    serverActive: "active now",
    serverDown: "down",
    d_openrouter: "\u092B\u094D\u0930\u0940 AI \u092E\u0949\u0921\u0932 \u0915\u0947 \u0938\u093E\u0925 \u092C\u094D\u0930\u0947\u0928 (\u092C\u0948\u0915\u0905\u092A)\u0964",
    d_groq: "\u092B\u093C\u093E\u0938\u094D\u091F \u092C\u094D\u0930\u0947\u0928 + \u0935\u0949\u0907\u0938-\u091F\u0942-\u091F\u0947\u0915\u094D\u0938\u094D\u091F\u0964",
    d_gemini: "\u0907\u092E\u0947\u091C/\u0938\u094D\u0915\u094D\u0930\u0940\u0928\u0936\u0949\u091F \u092A\u0922\u093C\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F\u0964",
    d_cloudflare: "\u0906\u092A\u0915\u0947 \u0905\u092A\u0928\u0947 \u0938\u0930\u094D\u0935\u0930 (Worker) \u0915\u0947 \u0932\u093F\u090F\u0964",
    d_github: "\u0935\u0940\u0921\u093F\u092F\u094B \u092E\u0936\u0940\u0928 (Actions) \u0915\u0947 \u0932\u093F\u090F\u0964",
    d_huggingface: "AI \u092E\u0949\u0921\u0932/\u0935\u0949\u0907\u0938 \u0915\u0947 \u0932\u093F\u090F\u0964",
    planNow: (p, bal) => `\u0906\u092A\u0915\u093E \u092A\u094D\u0932\u093E\u0928: ${p === "premium" ? "\u092A\u094D\u0930\u0940\u092E\u093F\u092F\u092E (\u0913\u0928\u0930/\u0926\u094B\u0938\u094D\u0924 \u090F\u0915\u094D\u0938\u0947\u0938)" : "\u092B\u094D\u0930\u0940"}\u0964 \u091F\u094B\u0915\u0928: ${fmtTok(bal || 0)} \u2014 \u090F\u0915 \u0935\u0940\u0921\u093F\u092F\u094B ~0.1M \u091F\u094B\u0915\u0928; \u091F\u094B\u0915\u0928 \u0939\u094B\u0902 \u0924\u094B \u0915\u093F\u0924\u0928\u0940 \u092D\u0940 \u0935\u0940\u0921\u093F\u092F\u094B \u092C\u0928\u093E \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964`,
    freePlan: "\u092B\u094D\u0930\u0940",
    f1: "\u0935\u0949\u0907\u0938 \u0915\u092E\u093E\u0902\u0921: \u0915\u0949\u0932, WhatsApp, \u0910\u092A \u0916\u094B\u0932\u0928\u093E, \u0917\u093E\u0928\u0947, \u0930\u093F\u092E\u093E\u0907\u0902\u0921\u0930, \u0938\u092E\u092F, \u092E\u094C\u0938\u092E",
    f2: "\u091A\u0948\u091F \u0914\u0930 \u091B\u094B\u091F\u0947 \u0938\u0935\u093E\u0932",
    f3: "\u092C\u094D\u0932\u093E\u0907\u0902\u0921 \u092F\u0942\u091C\u093C\u0930\u094D\u0938 \u0915\u0947 \u0932\u093F\u090F \u0935\u0949\u0907\u0938-\u092B\u093C\u0930\u094D\u0938\u094D\u091F \u092E\u094B\u0921",
    f4: "\u0905\u092A\u0928\u0940 API keys \u0907\u0938\u094D\u0924\u0947\u092E\u093E\u0932 \u0915\u0930 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902",
    p1: "\u0905\u0928\u0932\u093F\u092E\u093F\u091F\u0947\u0921 \u0935\u0940\u0921\u093F\u092F\u094B \u090F\u0921\u093F\u091F",
    p2: "\u092E\u0932\u094D\u091F\u0940-\u0938\u094D\u091F\u0947\u092A \u090F\u091C\u0947\u0902\u091F \u0915\u093E\u092E, \u0932\u0902\u092C\u0940 \u0930\u093F\u0938\u0930\u094D\u091A",
    p3: "\u0905\u0915\u093E\u0909\u0902\u091F \u0911\u091F\u094B\u092E\u0947\u0936\u0928 (\u092A\u094B\u0938\u094D\u091F/\u0905\u092A\u0932\u094B\u0921 \u2014 \u0906\u092A\u0915\u0940 OK \u0915\u0947 \u0938\u093E\u0925)",
    priceSoon: "\u0915\u0940\u092E\u0924: \u091C\u0932\u094D\u0926 \u0906 \u0930\u0939\u0940 \u0939\u0948",
    comingSoon: "\u091C\u0932\u094D\u0926 \u0906 \u0930\u0939\u093E \u0939\u0948",
    noPayNote: "\u0905\u092D\u0940 \u092A\u0947\u092E\u0947\u0902\u091F \u0928\u0939\u0940\u0902 \u0939\u0948\u0964 Pro \u0924\u0948\u092F\u093E\u0930 \u0939\u094B\u0928\u0947 \u092A\u0930 \u092C\u0924\u093E\u090F\u0901\u0917\u0947\u0964",
    payMethodT: "\u092A\u0947\u092E\u0947\u0902\u091F \u092E\u0947\u0925\u0921",
    payNone: "\u0905\u092D\u0940 \u0915\u094B\u0908 \u092A\u0947\u092E\u0947\u0902\u091F \u092E\u0947\u0925\u0921 \u0928\u0939\u0940\u0902 \u091C\u094B\u0921\u093C\u093E \u0917\u092F\u093E",
    payNoneShort: "\u0928\u0939\u0940\u0902 \u0939\u0948",
    payNotConnected: "Provider connected \u0928\u0939\u0940\u0902 \u0939\u0948",
    payAdd: "\u092A\u0947\u092E\u0947\u0902\u091F \u092E\u0947\u0925\u0921 \u091C\u094B\u0921\u093C\u0947\u0902",
    paySetupNote: "Card details Julie \u092E\u0947\u0902 \u0915\u092D\u0940 collect \u0928\u0939\u0940\u0902 \u0939\u094B\u0924\u0947\u0964 Card \u0938\u093F\u0930\u094D\u092B provider \u0915\u0947 hosted secure page \u092A\u0930 \u0921\u093E\u0932\u0928\u093E \u0939\u094B\u0917\u093E\u0964",
    payNotReady: "Payment provider \u0905\u092D\u0940 connected \u0928\u0939\u0940\u0902 \u0939\u0948 \u2014 owner \u0915\u0947 provider account/KYC setup \u0915\u0947 \u092C\u093E\u0926 hosted secure page \u0916\u0941\u0932\u0947\u0917\u093E\u0964 Card details \u092F\u0939\u093E\u0901 \u0928 \u0921\u093E\u0932\u0947\u0902\u0964",
    payFeeNote: "Razorpay fee \u0915\u092E \u0939\u0948 (2% + GST)\u0964 Direct UPI 0% \u0939\u0948 \u092A\u0930 manual verification \u091A\u093E\u0939\u093F\u090F \u2014 \u092C\u093E\u0926 \u0915\u093E option\u0964",
    payProcessing: "Payment process \u0939\u094B \u0930\u0939\u093E \u0939\u0948\u2026",
    payDone: "Payment \u0938\u092B\u0932 \u0939\u094B\u0928\u0947 \u092A\u0930 tokens permanently \u091C\u0941\u0921\u093C \u091C\u093E\u0924\u0947 \u0939\u0948\u0902\u0964",
    paySuccess: "Payment \u0938\u092B\u0932 \u2014 tokens \u091C\u0941\u0921\u093C \u0917\u090F\u0964",
    payFailed: "Payment fail \u0939\u0941\u0906\u0964 Tokens \u0928\u0939\u0940\u0902 \u0915\u091F\u0947\u0964",
    payCancelled: "Payment cancel \u0939\u0941\u0906\u0964 Tokens \u0928\u0939\u0940\u0902 \u0915\u091F\u0947\u0964",
    payReady: "Razorpay connected \u0939\u0948",
    payTestMode: "\u091F\u0947\u0938\u094D\u091F \u092E\u094B\u0921 \u092E\u0947\u0902 \u0939\u0948 \u2014 \u0905\u0938\u0932\u0940 \u092A\u0947\u092E\u0947\u0902\u091F \u0915\u093E\u092E \u0928\u0939\u0940\u0902 \u0915\u0930\u0947\u0917\u093E\u0964 \u0932\u093E\u0907\u0935 keys \u091A\u093E\u0939\u093F\u090F\u0964",
    needField: "\u092A\u0939\u0932\u0947 details \u0921\u093E\u0932\u0947\u0902\u0964",
    payPhoneNeeded: "\u0907\u0938 payment \u0915\u0947 \u0932\u093F\u090F linked phone number \u091A\u093E\u0939\u093F\u090F \u2014 Profile \u092E\u0947\u0902 phone verify \u0915\u0930\u0915\u0947 \u092B\u093F\u0930 try \u0915\u0930\u0947\u0902\u0964",
    payKeysT: "Payment keys (secure card)",
    payKeysSub: "Razorpay / Cashfree keys \u092F\u0939\u093E\u0901 \u0921\u093E\u0932\u0947\u0902\u0964 Keys sealed save \u0939\u094B\u0924\u0940 \u0939\u0948\u0902 \u0914\u0930 \u0915\u092D\u0940 \u0926\u093F\u0916\u0924\u0940 \u0928\u0939\u0940\u0902\u0964 Chat \u092E\u0947\u0902 keys \u0915\u092D\u0940 \u0928 \u092D\u0947\u091C\u0947\u0902\u0964",
    payKeysIdL: "Key ID",
    payKeysSecL: "Secret key",
    payKeysWhL: "Webhook secret (optional)",
    payKeysSave: "Keys save \u0915\u0930\u0947\u0902",
    payKeysSaved: "Keys save \u0939\u094B \u0917\u0908\u0902 \u2713 \u2014 sealed \u0939\u0948\u0902\u0964",
    payKeysBad: "Key ID \u0914\u0930 Secret key \u0926\u094B\u0928\u094B\u0902 \u0921\u093E\u0932\u0947\u0902\u0964",
    payKeysIncomplete: "Secret key \u0905\u0927\u0942\u0930\u0940 \u0939\u0948 \u2014 Razorpay dialog \u0938\u0947 \u092A\u0942\u0930\u0940 Secret copy \u0915\u0930\u0915\u0947 \u092B\u093F\u0930 save \u0915\u0930\u0947\u0902\u0964",
    currentPlan: "\u092E\u094C\u091C\u0942\u0926\u093E plan",
    payPickPack: "\u090A\u092A\u0930 \u0935\u093E\u0932\u093E pack \u0926\u092C\u093E\u090F\u0901 \u2014 Razorpay secure page \u0916\u0941\u0932\u0947\u0917\u093E\u0964",
    payKeysAdminOnly: "Keys save \u0915\u0930\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F admin account \u0938\u0947 login \u0915\u0930\u0947\u0902\u0964",
    payKeysNet: "Server \u0924\u0915 \u092A\u0939\u0941\u0901\u091A \u0928\u0939\u0940\u0902 \u0939\u0941\u0906\u0964 \u092B\u093F\u0930 try \u0915\u0930\u0947\u0902\u0964",
    installNow: "\u0910\u092A \u0907\u0902\u0938\u094D\u091F\u0949\u0932 \u0915\u0930\u0947\u0902",
    installed: "Julie \u0907\u0938 \u0921\u093F\u0935\u093E\u0907\u0938 \u092E\u0947\u0902 \u0910\u092A \u0915\u0940 \u0924\u0930\u0939 \u0907\u0902\u0938\u094D\u091F\u0949\u0932 \u0939\u094B \u091A\u0941\u0915\u0940 \u0939\u0948 \u2713",
    canInstall: "\u0907\u0938 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0935\u0928-\u091F\u0948\u092A \u0907\u0902\u0938\u094D\u091F\u0949\u0932 \u0939\u0948\u0964",
    cantPrompt: "\u092F\u0939 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u0911\u091F\u094B \u0907\u0902\u0938\u094D\u091F\u0949\u0932 \u0928\u0939\u0940\u0902 \u0926\u093F\u0916\u093E\u0924\u093E \u2014 \u0928\u0940\u091A\u0947 \u0926\u093F\u090F \u0938\u094D\u091F\u0947\u092A \u092B\u0949\u0932\u094B \u0915\u0930\u0947\u0902\u0964",
    notApk: "\u092F\u0939 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u0938\u0947 \u0910\u092A \u0915\u0940 \u0924\u0930\u0939 \u0907\u0902\u0938\u094D\u091F\u0949\u0932 \u0939\u094B\u0924\u0940 \u0939\u0948 (PWA)\u0964 Play Store APK \u0928\u0939\u0940\u0902 \u0939\u0948\u0964",
    and1: "Chrome \u092E\u0947\u0902 \u092F\u0939 \u092A\u0947\u091C \u0916\u094B\u0932\u0947\u0902\u0964",
    and2: '\u090A\u092A\u0930 "\u0910\u092A \u0907\u0902\u0938\u094D\u091F\u0949\u0932 \u0915\u0930\u0947\u0902" \u0926\u092C\u093E\u090F\u0901, \u092F\u093E \u092E\u0947\u0928\u0942 (\u22EE) \u2192 "Install app" / "Add to Home screen"\u0964',
    and3: "\u0939\u094B\u092E \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u092A\u0930 Julie \u0906\u0907\u0915\u0928 \u0906 \u091C\u093E\u090F\u0917\u093E\u0964",
    ios1: "Safari \u092E\u0947\u0902 \u092F\u0939 \u092A\u0947\u091C \u0916\u094B\u0932\u0947\u0902\u0964",
    ios2: 'Share (\u25A1\u2191) \u0926\u092C\u093E\u090F\u0901 \u2192 "Add to Home Screen"\u0964',
    ios3: '"Add" \u0926\u092C\u093E\u090F\u0901\u0964 \u0939\u094B\u092E \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u0938\u0947 \u0916\u094B\u0932\u0947\u0902\u0964',
    pc1: "Chrome/Edge \u090F\u0921\u094D\u0930\u0947\u0938 \u092C\u093E\u0930 \u092E\u0947\u0902 \u0907\u0902\u0938\u094D\u091F\u0949\u0932 \u0906\u0907\u0915\u0928 (\u2295 / \u092E\u0949\u0928\u093F\u091F\u0930) \u0926\u092C\u093E\u090F\u0901\u0964",
    pc2: '\u092F\u093E \u092E\u0947\u0928\u0942 \u2192 "Install Julie" / "Apps \u2192 Install this site as an app"\u0964',
    language: "\u092D\u093E\u0937\u093E",
    voiceReplies: "\u0935\u0949\u0907\u0938 \u091C\u0935\u093E\u092C",
    voiceRepliesSub: "\u092E\u093E\u0907\u0915 \u092E\u0947\u0902 \u092A\u0942\u091B\u0928\u0947 \u092A\u0930 Julie \u091C\u093C\u094B\u0930 \u0938\u0947 \u091C\u0935\u093E\u092C \u0926\u0947\u0924\u0940 \u0939\u0948",
    voiceFirst: "\u0935\u0949\u0907\u0938-\u092B\u093C\u0930\u094D\u0938\u094D\u091F \u092E\u094B\u0921",
    voiceFirstSub: "\u0939\u0930 \u0930\u093F\u091C\u093C\u0932\u094D\u091F \u091C\u093C\u094B\u0930 \u0938\u0947 \u092C\u094B\u0932\u0924\u0940 \u0939\u0948, \u091C\u0935\u093E\u092C \u0915\u0947 \u092C\u093E\u0926 \u092B\u093F\u0930 \u0938\u0941\u0928\u0924\u0940 \u0939\u0948 (\u092C\u094D\u0932\u093E\u0907\u0902\u0921 \u092F\u0942\u091C\u093C\u0930\u094D\u0938 \u0915\u0947 \u0932\u093F\u090F)",
    blindMode: "\u092C\u094D\u0932\u093E\u0907\u0902\u0921 \u092E\u094B\u0921",
    blindModeSub: "\u0938\u092C \u0915\u0941\u091B \u0935\u0949\u0907\u0938 \u0938\u0947 \u2014 \u092C\u0921\u093C\u0947 \u092C\u091F\u0928, \u0939\u093E\u0908 \u0915\u0949\u0928\u094D\u091F\u094D\u0930\u093E\u0938\u094D\u091F, \u0915\u0948\u092A\u094D\u091A\u093E \u0917\u093E\u0907\u0921, \u0935\u0949\u0907\u0938 \u0938\u093E\u0907\u0928\u0905\u092A",
    theme: "\u0925\u0940\u092E",
    auto: "\u0911\u091F\u094B",
    light: "\u0932\u093E\u0907\u091F",
    dark: "\u0921\u093E\u0930\u094D\u0915",
    connected: "\u0915\u0928\u0947\u0915\u094D\u091F\u0947\u0921 \u0905\u0915\u093E\u0909\u0902\u091F",
    inviteTitle: "\u0926\u094B\u0938\u094D\u0924\u094B\u0902 \u0915\u094B \u0907\u0928\u094D\u0935\u093E\u0907\u091F \u0915\u0930\u0947\u0902",
    inviteSub: "\u090F\u0915 \u0926\u094B\u0938\u094D\u0924 \u0915\u0947 \u091C\u0949\u0907\u0928 \u0915\u0930\u0928\u0947 \u092A\u0930 \u0926\u094B\u0928\u094B\u0902 \u0915\u094B 1M \u091F\u094B\u0915\u0928 \u092E\u093F\u0932\u0924\u0947 \u0939\u0948\u0902 (10 \u0936\u0949\u0930\u094D\u091F\u094D\u0938 \u092F\u093E 1\xD7 10 \u092E\u093F\u0928\u091F \u0915\u093E \u0935\u0940\u0921\u093F\u092F\u094B)\u0964 \u092A\u0942\u0932 \u091F\u094B\u0915\u0928 \u0915\u092D\u0940 \u090F\u0915\u094D\u0938\u092A\u093E\u092F\u0930 \u0928\u0939\u0940\u0902 \u0939\u094B\u0924\u0947\u0964",
    copy: "\u0915\u0949\u092A\u0940 \u0915\u0930\u0947\u0902",
    redeem: "\u0930\u093F\u0921\u0940\u092E \u0915\u0930\u0947\u0902",
    inviteStatus: (i, e) => `${i} \u0907\u0928\u094D\u0935\u093E\u0907\u091F \xB7 ${fmtTok(e || 0)} \u091F\u094B\u0915\u0928 \u092E\u093F\u0932\u0947`,
    tokSub: (w, p, v, d) => `\u0907\u0938 \u0939\u092B\u093C\u094D\u0924\u0947 ${fmtTok(w)} \u091F\u094B\u0915\u0928 \u092C\u091A\u0947 \xB7 permanent ${fmtTok(p)} \xB7 \u090F\u0915 \u0935\u0940\u0921\u093F\u092F\u094B ~0.1M \u091F\u094B\u0915\u0928 \xB7 \u0930\u0940\u0938\u0947\u091F ${d}`,
    wkTokT: "Weekly tokens",
    permTokT: "Permanent tokens",
    permNever: "Permanent tokens \u0915\u092D\u0940 expire \u0928\u0939\u0940\u0902 \u0939\u094B\u0924\u0947",
    voiceSignup: "\u0935\u0949\u0907\u0938 \u0938\u0947 \u0938\u093E\u0907\u0928 \u0905\u092A \u0915\u0930\u0947\u0902",
    voiceIncluded: "\u0935\u0949\u0907\u0938 \u0905\u0938\u093F\u0938\u094D\u091F\u0947\u0902\u091F \u0939\u0930 \u092A\u094D\u0932\u093E\u0928 \u092E\u0947\u0902 \u0936\u093E\u092E\u093F\u0932 \u0939\u0948",
    tokensL: "\u091F\u094B\u0915\u0928",
    userIdL: "\u0906\u092A\u0915\u0940 ID",
    waConnect: "WhatsApp \u0915\u0928\u0947\u0915\u094D\u091F \u0915\u0930\u0947\u0902",
    quickActionsT: "Quick actions",
    tokTotalL: "\u0915\u0941\u0932 \u091F\u094B\u0915\u0928",
    setupHeroPaused: (n) => `\u0938\u0947\u091F\u0905\u092A \u0930\u0941\u0915\u093E \u0939\u0948 \u2014 ${n} \u0915\u0947 \u0932\u093F\u090F \u0906\u092A\u0915\u093E \u090F\u0915 \u091F\u0948\u092A \u091A\u093E\u0939\u093F\u090F`,
    setupHeroWaiting: "\u0938\u0947\u091F\u0905\u092A \u2014 \u0935\u0947\u0930\u093F\u092B\u093C\u093F\u0915\u0947\u0936\u0928 \u092E\u0947\u0932 \u0915\u093E \u0907\u0902\u0924\u091C\u093C\u093E\u0930 \u0939\u0948; Julie \u0916\u093C\u0941\u0926 \u0916\u094B\u0932\u0947\u0917\u0940",
    setupProgress: (a, b) => `${b} \u092E\u0947\u0902 \u0938\u0947 ${a} \u092E\u0949\u0921\u0932 \u0924\u0948\u092F\u093E\u0930`,
    setupNow: "\u0905\u092D\u0940 \u0939\u094B \u0930\u0939\u093E \u0939\u0948",
    setupModelsAdded: "\u092E\u0949\u0921\u0932 \u091C\u0941\u0921\u093C\u0947",
    setupServersAdded: "\u0938\u0930\u094D\u0935\u0930 \u091C\u0941\u0921\u093C\u0947",
    setupKeysAdded: "Keys \u091C\u0941\u0921\u093C\u0940\u0902",
    setupNext: "\u0905\u0917\u0932\u093E",
    setupDemoT: "How to setup \u2014 demo video",
    setupDemoSub: "\u090F\u0915 Allow \u0938\u0947 Julie models + servers setup \u0915\u0930\u0924\u0940 \u0939\u0948\u0964 Progress \u092F\u0939\u0940\u0902 live \u0926\u093F\u0916\u0924\u093E \u0939\u0948\u0964",
    inviterModelsNote: "\u0906\u092A\u0915\u0947 \u0905\u092A\u0928\u0947 \u092E\u0949\u0921\u0932 \u0905\u092D\u0940 \u0924\u0948\u092F\u093E\u0930 \u0928\u0939\u0940\u0902 \u0939\u0948\u0902 \u2014 \u092B\u093C\u093F\u0932\u0939\u093E\u0932 \u0906\u092A\u0915\u0947 inviter \u0915\u0947 \u092E\u0949\u0921\u0932 \u0938\u0947 \u0915\u093E\u092E \u091A\u0932 \u0930\u0939\u093E \u0939\u0948\u0964 \u0906\u092A\u0915\u0940 keys \u0924\u0948\u092F\u093E\u0930 \u0939\u094B\u0924\u0947 \u0939\u0940 \u0905\u092A\u0928\u0947 \u092E\u0949\u0921\u0932 \u092A\u0930 shift \u0939\u094B \u091C\u093E\u090F\u0917\u093E\u0964",
    capDone: "\u0915\u0948\u092A\u094D\u091A\u093E \u0938\u0949\u0932\u094D\u0935 \u0939\u094B \u0917\u092F\u093E \u2713",
    capNo: "\u0920\u0940\u0915 \u0939\u0948, \u0938\u0949\u0932\u094D\u0935 \u0928\u0939\u0940\u0902 \u0915\u093F\u092F\u093E\u0964",
    capAskShot: "\u0915\u0948\u092A\u094D\u091A\u093E \u0915\u093E \u0938\u094D\u0915\u094D\u0930\u0940\u0928\u0936\u0949\u091F \u092D\u0947\u091C\u0947\u0902, \u092E\u0948\u0902 \u092A\u0922\u093C\u0915\u0930 \u091C\u0935\u093E\u092C \u092C\u0924\u093E\u090A\u0901\u0917\u0940\u0964",
    blindHello: "\u092C\u094D\u0932\u093E\u0907\u0902\u0921 \u092E\u094B\u0921 \u0911\u0928\u0964 \u0938\u092C \u0915\u0941\u091B \u0935\u0949\u0907\u0938 \u0938\u0947 \u092C\u0924\u093E\u090A\u0901\u0917\u0940\u0964",
    netErr: "\u0928\u0947\u091F\u0935\u0930\u094D\u0915 \u092A\u094D\u0930\u0949\u092C\u094D\u0932\u092E\u0964 \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964",
    micDenied: "\u092E\u093E\u0907\u0915 \u092A\u0930\u092E\u093F\u0936\u0928 \u0926\u0947\u0902 (\u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u0938\u0947\u091F\u093F\u0902\u0917\u094D\u0938 \u092E\u0947\u0902)\u0964",
    noRec: "\u0907\u0938 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0935\u0949\u0907\u0938 \u0930\u093F\u0915\u0949\u0930\u094D\u0921 \u0928\u0939\u0940\u0902 \u0939\u094B\u0924\u0940\u0964",
    loggedIn: (n) => `${n} \u0938\u0947 \u0932\u0949\u0917 \u0907\u0928`,
    orDone: "OpenRouter \u0915\u0928\u0947\u0915\u094D\u091F \u0939\u094B \u0917\u092F\u093E \u2713",
    orFail: "OpenRouter \u0915\u0928\u0947\u0915\u094D\u091F \u0928\u0939\u0940\u0902 \u0939\u0941\u0906\u0964",
    voicePick: "\u0935\u0949\u0907\u0938 (Julie \u0915\u0940 \u0906\u0935\u093E\u091C\u093C)",
    voiceLoading: "Voices load ho rahi hain\u2026 (pehli baar ~90 MB download)",
    voiceMaking: "\u0906\u0935\u093E\u091C\u093C \u092C\u0928 \u0930\u0939\u0940 \u0939\u0948\u2026",
    lvMiniT: "Floating message box",
    lvMiniSub: "Live view \u092A\u0930 \u091B\u094B\u091F\u093E message box \u2014 page \u091B\u094B\u0921\u093C\u0947 \u092C\u093F\u0928\u093E Julie \u0938\u0947 \u092C\u093E\u0924 \u0915\u0930\u0947\u0902",
    lvMiniPh: "Julie \u0915\u094B message\u2026",
    lvMiniSent: "Julie \u0915\u094B \u092D\u0947\u091C\u093E \u2713",
    voiceReady: "Voices ready \u2713 (Kokoro)",
    voiceLoadFail: "Voices load nahi hui \u2014 internet check karke phir try karo. Abhi phone voice se bol rahi hoon.",
    voiceRetry: "\u0906\u0935\u093E\u091C\u093C\u0947\u0902 \u092B\u093F\u0930 \u0938\u0947 \u0932\u094B\u0921 \u0915\u0930\u0947\u0902",
    voiceRetryNote: "Kokoro \u0932\u094B\u0921 \u0928\u0939\u0940\u0902 \u0939\u0941\u0906 \u2014 \u0905\u092D\u0940 \u0938\u093F\u0930\u094D\u092B\u093C \u092B\u093C\u094B\u0928 \u0915\u0940 \u0938\u093F\u0938\u094D\u091F\u092E \u0935\u0949\u0907\u0938 \u092C\u091C\u0947\u0917\u0940, \u0907\u0938\u0932\u093F\u090F \u0938\u092D\u0940 \u0906\u0935\u093E\u091C\u093C\u0947\u0902 \u090F\u0915 \u091C\u0948\u0938\u0940 \u0938\u0941\u0928\u093E\u0908 \u0926\u0947\u0924\u0940 \u0939\u0948\u0902\u0964",
    voicePlayedSystem: (l) => `Ye Kokoro nahi tha \u2014 phone ki system voice (${l}) se baja. Kokoro load hone par selected voice sunai degi.`,
    voiceNoVoice: "Voice play nahi hui \u2014 Kokoro load nahi hua, phone me voice bhi nahi hai. Internet check karo.",
    voiceSample: "\u092E\u0948\u0902 \u0907\u0938\u0940 \u0906\u0935\u093E\u091C\u093C \u092E\u0947\u0902 \u092C\u094B\u0932\u0942\u0901\u0917\u0940\u0964",
    voiceHouseNote: "\u092F\u0939 Julie \u0915\u0940 \u0905\u092A\u0928\u0940 \u0906\u0935\u093E\u091C\u093C \u0939\u0948 \u2014 sample approved recording \u0939\u0940 \u0939\u0948, \u091C\u0948\u0938\u0940 \u0939\u0948 \u0935\u0948\u0938\u0940\u0964",
    voiceHouseDown: "Julie \u0915\u0940 \u0906\u0935\u093E\u091C\u093C \u0905\u092D\u0940 \u0909\u092A\u0932\u092C\u094D\u0927 \u0928\u0939\u0940\u0902 \u0939\u0948 \u2014 \u092C\u093F\u0928\u093E \u092C\u0924\u093E\u090F \u0926\u0942\u0938\u0930\u0940 \u0906\u0935\u093E\u091C\u093C \u0928\u0939\u0940\u0902 \u0932\u0917\u093E\u090A\u0901\u0917\u0940\u0964",
    voiceDiviFallback: "Divi voice abhi nahi aayi \u2014 phone voice se explanation jaari hai, steps sync me rahenge.",
    voiceVisualOnly: "Voice abhi nahi hai \u2014 sirf visual steps dikha rahi hoon.",
    lecCapStyleT: "Caption style chunein",
    lecCapPosT: "Captions kahan hon?",
    lecBgmT: "Topic ke hisaab se background music jodein",
    lecMakeVideo: "Video banayein",
    lecCapKaraoke: "Karaoke highlight",
    lecCapBold: "Bold pop",
    lecCapMinimal: "Minimal clean",
    lecCapMarker: "Yellow marker",
    lecCapType: "Typewriter",
    lecPosBottom: "Neeche",
    lecPosTop: "Upar",
    lecPosCenter: "Beech me",
    lecCapPreview: "Captions aise dikhenge",
    vChild: "\u092C\u091A\u094D\u091A\u0947",
    vTeen: "\u091F\u0940\u0928\u090F\u091C",
    vAdult: "30\u201360",
    vElder: "60+ \u092C\u0941\u091C\u093C\u0941\u0930\u094D\u0917",
    vFemale: "\u092E\u0939\u093F\u0932\u093E",
    vMale: "\u092A\u0941\u0930\u0941\u0937",
    gsAsk: "\u0915\u094D\u092F\u093E \u092E\u0948\u0902 \u0938\u092C \u0915\u0941\u091B setup \u0915\u0930\u0942\u0901? Julie \u0938\u092C \u0915\u0930\u0924\u0940 \u0939\u0948 \u2014 accounts, API keys, server \u2014 \u0906\u092A\u0915\u094B \u0915\u0941\u091B \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E \u0939\u0948\u0964",
    gsDeclined: "\u0920\u0940\u0915 \u0939\u0948, \u0938\u0947\u091F\u0905\u092A \u0928\u0939\u0940\u0902 \u0915\u093F\u092F\u093E\u0964 \u091A\u0948\u091F \u091A\u0932\u0924\u0940 \u0930\u0939\u0947\u0917\u0940 \u2014 Setup \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u0938\u0947 \u0915\u092D\u0940 \u092D\u0940 \u0936\u0941\u0930\u0942 \u0915\u0930 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964",
    gsStopped: "\u0920\u0940\u0915 \u0939\u0948, \u092F\u0939\u0940\u0902 \u0930\u0941\u0915 \u0930\u0939\u0940 \u0939\u0942\u0901\u0964 Setup \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u0938\u0947 \u091C\u093E\u0930\u0940 \u0930\u0916 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964",
    gsVerifyAsk: "\u0935\u0947\u0930\u093F\u092B\u093C\u093F\u0915\u0947\u0936\u0928 \u092E\u0947\u0932 \u0906 \u0917\u092F\u093E \u0939\u0948 \u2014 link Julie \u0916\u0941\u0926 \u0916\u094B\u0932\u0947\u0917\u0940, \u092C\u093E\u0915\u0940 \u0938\u092C Julie \u0915\u0930 \u0926\u0947\u0917\u0940\u0964",
    sPost: "YouTube \u092A\u094B\u0938\u094D\u091F",
    postIntro: "\u090F\u0921\u093F\u091F \u0915\u093F\u092F\u093E \u0935\u0940\u0921\u093F\u092F\u094B YouTube \u092A\u0930 \u092A\u094B\u0938\u094D\u091F \u0915\u0930\u0947\u0902\u0964 \u091F\u093E\u0907\u091F\u0932, \u0921\u093F\u0938\u094D\u0915\u094D\u0930\u093F\u092A\u094D\u0936\u0928 \u0914\u0930 \u091F\u0948\u0917 \u0926\u0947\u0902 \u2014 \u0936\u0947\u0921\u094D\u092F\u0942\u0932 \u092D\u0940 \u0915\u0930 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964",
    postVideo: "\u0935\u0940\u0921\u093F\u092F\u094B (job id \u092F\u093E \u0932\u093F\u0902\u0915)",
    postJobPh: "Job id \u092F\u093E \u0935\u0940\u0921\u093F\u092F\u094B \u0932\u093F\u0902\u0915",
    postTitle: "\u091F\u093E\u0907\u091F\u0932",
    postDesc: "\u0921\u093F\u0938\u094D\u0915\u094D\u0930\u093F\u092A\u094D\u0936\u0928",
    postTags: "\u091F\u0948\u0917 (\u0915\u0949\u092E\u093E \u0938\u0947 \u0905\u0932\u0917 \u0915\u0930\u0947\u0902)",
    postTagsPh: "julie, ai, video",
    postPrivacy: "\u092A\u094D\u0930\u093E\u0907\u0935\u0947\u0938\u0940",
    postSchedule: "\u0936\u0947\u0921\u094D\u092F\u0942\u0932 (\u0935\u0948\u0915\u0932\u094D\u092A\u093F\u0915)",
    postThumb: "\u0925\u0902\u092C\u0928\u0947\u0932 (\u0935\u0948\u0915\u0932\u094D\u092A\u093F\u0915)",
    postBtn: "YouTube \u092A\u0930 \u092A\u094B\u0938\u094D\u091F \u0915\u0930\u0947\u0902",
    postDone: "\u092A\u094B\u0938\u094D\u091F \u0939\u094B \u0917\u092F\u093E \u2713",
    postViews: "\u0935\u094D\u092F\u0942\u091C\u093C",
    postLikes: "\u0932\u093E\u0907\u0915\u094D\u0938",
    postComments: "\u0915\u092E\u0947\u0902\u091F\u094D\u0938",
    postNeedVideo: "\u0935\u0940\u0921\u093F\u092F\u094B job id \u092F\u093E \u0932\u093F\u0902\u0915 \u0926\u0947\u0902\u0964",
    sHistory: "Meri activity",
    gHistory: "Meri activity",
    histIntro: "Aapke videos aur lecture rooms, sab ek jagah. Koi bhi video download karo; lecture room captions ke saath video ban kar download hoga.",
    histEmpty: "Abhi kuch nahi hai. Chat me video attach karo ya lecture maango.",
    histWatch: "Dekho / Download",
    histUpload: "Upload karo",
    histDone: "Ready",
    histFail: "Fail ho gaya",
    histEditing: "Edit ho raha hai",
    actSecVideos: "Videos",
    actSecLectures: "Lecture rooms",
    lecOpen: "Lecture kholo",
    lecDownload: "Captions ke saath video download",
    lecMaking: "Lecture video ban raha hai\u2026",
    lecFail: "Lecture video fail ho gaya \u2014 phir try karo",
    lecSteps: (n) => `${n} steps`,
    setupOneTap: "\u0935\u0928-\u091F\u0948\u092A \u0938\u0947\u091F\u0905\u092A \u0936\u0941\u0930\u0942 \u0915\u0930\u0947\u0902 (\u090F\u0915 \u092C\u093E\u0930 \u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928)",
    setupConsent: "\u090F\u0915 \u092C\u093E\u0930 \u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928 \u0938\u0947 Julie \u0938\u092C \u0915\u0941\u091B \u0915\u0930\u0924\u0940 \u0939\u0948 \u2014 accounts \u092C\u0928\u093E\u0928\u093E, API keys \u0932\u0947\u0928\u093E, captchas solve \u0915\u0930\u0928\u093E, server setup \u2014 \u0938\u092C Julie \u0915\u0930\u0924\u0940 \u0939\u0948\u0964 \u0906\u092A\u0915\u094B \u0915\u0941\u091B \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E \u0939\u0948\u0964",
    setupHowT: "\u0938\u0947\u091F\u0905\u092A \u0915\u0948\u0938\u0947 \u0915\u093E\u092E \u0915\u0930\u0924\u093E \u0939\u0948?",
    setupHowDivyaT: "Julie \u0915\u0930\u0924\u0940 \u0939\u0948: ",
    setupHowDivya: "accounts \u092C\u0928\u093E\u0928\u093E, API keys \u0932\u0947\u0928\u093E, captchas solve \u0915\u0930\u0928\u093E, \u0914\u0930 Cloudflare server setup \u0915\u0930\u0928\u093E \u2014 \u0938\u092C Julie \u0915\u0930\u0924\u0940 \u0939\u0948, \u0906\u092A\u0915\u0940 \u090F\u0915 \u092C\u093E\u0930 \u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928 \u0938\u0947\u0964",
    setupHowYouT: "\u0906\u092A\u0938\u0947 \u0938\u093F\u0930\u094D\u092B\u093C \u090F\u0915 \u092C\u093E\u0930: ",
    setupHowAfterT: "\u0909\u0938\u0915\u0947 \u092C\u093E\u0926: ",
    setupHowAfter: "\u0938\u0947\u091F\u0905\u092A \u0939\u094B\u0928\u0947 \u092A\u0930 Julie chat \u092E\u0947\u0902 \u092C\u0924\u093E \u0926\u0947\u0917\u0940 \u2014 \u0909\u0938\u0915\u0947 \u092C\u093E\u0926 Julie \u0906\u092A\u0915\u0947 accounts \u0938\u0947 \u0915\u093E\u092E \u0915\u0930\u0947\u0917\u0940\u0964",
    setupHowNote: "Julie \u0938\u092C \u0915\u0941\u091B \u0915\u0930\u0924\u0940 \u0939\u0948 \u2014 \u0906\u092A\u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928 \u0938\u0947\u0964 SMS code \u0915\u0947 \u0905\u0932\u093E\u0935\u093E, \u0906\u092A\u0915\u094B \u0915\u0941\u091B \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E \u0939\u0948 \u2014 verification link Julie \u0916\u0941\u0926 \u0916\u094B\u0932\u0924\u0940 \u0939\u0948\u0964",
    setupStepNote: "\u0928\u0940\u091A\u0947 \u0939\u0930 step \u0915\u0940 state \u0926\u093F\u0916\u0924\u0940 \u0939\u0948: Connected = key save \u0939\u094B \u0917\u0908 \u2713 \xB7 Waiting on you = \u0938\u093F\u0930\u094D\u092B\u093C SMS code, \u092F\u093E email link (Julie \u0916\u0941\u0926 \u0916\u094B\u0932\u0947\u0917\u0940) \u091A\u093E\u0939\u093F\u090F \xB7 Not set = \u0905\u092D\u0940 \u0928\u0939\u0940\u0902 \u0939\u0941\u0906 \xB7 Test failed = key \u0915\u093E\u092E \u0928\u0939\u0940\u0902 \u0915\u0930 \u0930\u0939\u0940, \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964",
    stepWaiting: "\u0907\u0902\u0924\u091C\u093C\u093E\u0930 \u0939\u0948 \u2014 SMS code, \u092F\u093E email link (Julie \u0916\u094B\u0932\u0947\u0917\u0940)",
    stepYouDo: "\u092F\u0939 step Julie \u0915\u0930 \u0930\u0939\u0940 \u0939\u0948 \u2014 \u0906\u092A\u0915\u094B \u0915\u0941\u091B \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E \u0939\u0948\u0964",
    setupNeedEmail: "\u0928\u090F \u0905\u0915\u093E\u0909\u0902\u091F \u0915\u0947 \u0932\u093F\u090F \u0908\u092E\u0947\u0932 \u091A\u093E\u0939\u093F\u090F \u2014 \u092A\u094D\u0930\u094B\u092B\u093C\u093E\u0907\u0932 \u092E\u0947\u0902 \u0908\u092E\u0947\u0932 \u0938\u0947\u091F \u0915\u0930\u094B\u0964",
    setupOpen: "\u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0916\u094B\u0932\u094B",
    liveBtn: "Browser \u0916\u094B\u0932\u0947\u0902",
    liveTitle: "Julie \u0915\u093E browser \u2014 live",
    liveWaiting: "Browser frame \u0915\u093E \u0907\u0902\u0924\u091C\u093C\u093E\u0930 \u0939\u094B \u0930\u0939\u093E \u0939\u0948\u2026",
    setupStop: "Stop task",
    setupTake: "Take control",
    handBack: "Hand back",
    setupContinue: "Continue",
    setupDone: "\u0938\u0947\u091F\u0905\u092A \u0939\u094B \u0917\u092F\u093E \u2713",
    setupRunning: "\u0938\u0947\u091F\u0905\u092A \u091A\u0932 \u0930\u0939\u093E \u0939\u0948\u2026",
    setupPaused: "\u0930\u0941\u0915\u093E \u0939\u0941\u0906 \u0939\u0948 \u2014 \u0906\u092A\u0915\u0947 \u090F\u0915 tap \u0915\u093E \u0907\u0902\u0924\u091C\u093C\u093E\u0930 \u0939\u0948\u0964",
    setupFailed: "\u0938\u0947\u091F\u0905\u092A \u092B\u093C\u0947\u0932 \u0939\u094B \u0917\u092F\u093E\u0964",
    setupStalled: "\u0938\u0947\u091F\u0905\u092A \u0930\u0941\u0915 \u0917\u092F\u093E \u0939\u0948",
    setupStalledSub: "30 \u092E\u093F\u0928\u091F \u0938\u0947 \u0915\u094B\u0908 progress \u0928\u0939\u0940\u0902 \u0939\u0948 \u2014 \u0938\u0947\u091F\u0905\u092A \u092E\u0936\u0940\u0928 \u0930\u0941\u0915 \u0917\u0908 \u0932\u0917\u0924\u0940 \u0939\u0948\u0964 Retry \u0915\u0930\u0915\u0947 \u092B\u093F\u0930 \u0936\u0941\u0930\u0942 \u0915\u0930\u0947\u0902\u0964",
    setupStepStalled: "\u0930\u0941\u0915 \u0917\u092F\u093E \u0939\u0948 \u2014 \u0915\u094B\u0908 progress \u0928\u0939\u0940\u0902",
    setupRetry: "\u0938\u0947\u091F\u0905\u092A \u092B\u093F\u0930 \u0938\u0947 \u091A\u0932\u093E\u090F\u0901",
    setupAsk: "\u0915\u094D\u092F\u093E \u092E\u0948\u0902 \u0938\u092C \u0915\u0941\u091B setup \u0915\u0930\u0942\u0901? Julie \u0938\u092C \u0915\u0930\u0924\u0940 \u0939\u0948 \u2014 accounts, API keys, server \u2014 \u0906\u092A\u0915\u094B \u0915\u0941\u091B \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E \u0939\u0948\u0964",
    setupAllow: "\u0938\u0947\u091F\u0905\u092A \u0915\u0930\u094B",
    setupDoneMsg: "\u0938\u0947\u091F\u0905\u092A \u0939\u094B \u0917\u092F\u093E \u2713 \u2014 \u091A\u0948\u091F \u0905\u092C \u0924\u0948\u092F\u093E\u0930 \u0939\u0948",
    setupFeedLine: "\u092A\u0942\u0930\u093E \u0938\u0947\u091F\u0905\u092A \u0938\u094D\u091F\u0947\u091F\u0938 Setup \u0938\u094D\u0915\u094D\u0930\u0940\u0928 \u092A\u0930 \u0939\u0948 \u2014 \u091A\u0948\u091F \u092E\u0947\u0902 \u0938\u093F\u0930\u094D\u092B\u093C \u090F\u0915 \u0932\u093E\u0907\u0928\u0964",
    setupStepDone: "\u0939\u094B \u0917\u092F\u093E \u2713",
    setupStepRunning: "\u091A\u0932 \u0930\u0939\u093E \u0939\u0948\u2026",
    setupStepPaused: "\u0906\u092A\u0915\u0947 \u090F\u0915 tap \u0915\u0947 \u0932\u093F\u090F \u0930\u0941\u0915\u093E \u0939\u0948",
    setupStepFailed: "\u092B\u093C\u0947\u0932 \u0939\u094B \u0917\u092F\u093E \u2014 \u092C\u093E\u0915\u0940 steps \u0938\u0947 \u091C\u093E\u0930\u0940 \u0939\u0948",
    setupPauseEmail: "Verification link \u0906\u092A\u0915\u0947 email \u092A\u0930 \u092D\u0947\u091C\u093E \u0917\u092F\u093E \u0939\u0948 \u2014 \u0909\u0938\u0947 tap \u0928 \u0915\u0930\u0947\u0902\u0964 Julie \u0916\u0941\u0926 link \u0916\u094B\u0932\u0915\u0930 sign in \u0915\u0930\u0947\u0917\u0940\u0964",
    gmailConsentT: "Gmail permission chahiye",
    gmailConsentLine: "Julie ko ek baar Gmail padhne ki permission chahiye \u2014 allow karein, Julie khud verification mail padhkar setup jaari rakhegi.",
    gmailAllowBtn: "Gmail access allow karo",
    gmailWaitMail: "Verification mail ka intezaar hai \u2014 mail aate hi Julie khud link kholegi.",
    lvMailNoToken: "Julie ke paas abhi aapki Gmail permission nahi hai \u2014 isliye woh verification link khud nahi le pa rahi hai. Setup screen par 'Gmail access allow karo' ek baar tap karein \u2014 uske baad Julie khud link kholegi. (Runner intezaar kar raha hai.)",
    gmailReadErr: "Gmail padh nahi paya \u2014 phir try kar raha hoon.",
    setupPauseSms: "\u092B\u093C\u094B\u0928 \u092A\u0930 \u0906\u090F SMS code \u0915\u094B \u0921\u093E\u0932\u0947\u0902 \u2014 \u092C\u093E\u0915\u0940 \u0938\u092C Julie \u0915\u0930 \u0926\u0947\u0917\u0940\u0964",
    setupDidIt: "\u092E\u0948\u0902\u0928\u0947 \u0915\u0930 \u0926\u093F\u092F\u093E \u2713",
    setupPauseSignin: "\u0938\u093E\u0907\u0928-\u0907\u0928 \u091A\u093E\u0939\u093F\u090F \u2014 'Take control' \u0938\u0947 Julie \u0915\u0947 \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u092E\u0947\u0902 \u0938\u093E\u0907\u0928-\u0907\u0928 \u0915\u0930\u0947\u0902, \u092B\u093F\u0930 '\u092E\u0948\u0902\u0928\u0947 \u0915\u0930 \u0926\u093F\u092F\u093E \u2713' \u0926\u092C\u093E\u090F\u0901\u0964",
    setupPauseCaptcha: "\u0907\u092E\u0947\u091C \u091A\u0948\u0932\u0947\u0902\u091C \u0906\u092F\u093E \u0939\u0948 \u2014 'Take control' \u0938\u0947 \u0935\u0939 \u090F\u0915 \u0938\u094D\u091F\u0947\u092A \u0915\u0930\u0947\u0902, \u092B\u093F\u0930 \u091C\u093E\u0930\u0940 \u0930\u0916\u0947\u0902\u0964",
    setupParkedLine: "Ye ek step aapke liye wait kar raha hai \u2014 baaki models continue karenge.",
    autoLogT: "Julie \u0928\u0947 \u0916\u0941\u0926 \u0915\u094D\u092F\u093E setup \u0915\u093F\u092F\u093E \u2014 auto log",
    openYT: "YouTube \u0916\u094B\u0932\u0947\u0902",
    setupYouEmail: "Verification link \u0906\u092A\u0915\u0947 email \u092A\u0930 \u092D\u0947\u091C\u093E \u0917\u092F\u093E \u0939\u0948 \u2014 \u0909\u0938\u0947 tap \u0928 \u0915\u0930\u0947\u0902\u0964 Julie \u0916\u0941\u0926 link \u0916\u094B\u0932\u0915\u0930 sign in \u0915\u0930\u0947\u0917\u0940\u0964",
    setupYouSms: "\u092B\u093C\u094B\u0928 \u092A\u0930 \u0906\u090F SMS code \u0915\u094B \u090F\u0915 \u092C\u093E\u0930 \u0921\u093E\u0932\u0947\u0902 \u2014 \u092C\u093E\u0915\u0940 \u0938\u092C Julie \u0915\u0930 \u0926\u0947\u0917\u0940\u0964",
    capSolving: "Captcha \u0906 \u0917\u092F\u093E \u0939\u0948 \u2014 Julie \u0906\u092A\u0915\u0940 \u092A\u0930\u092E\u093F\u0936\u0928 \u0938\u0947 \u0916\u0941\u0926 solve \u0915\u0930 \u0930\u0939\u0940 \u0939\u0948\u0964",
    capNeedTap: "\u0905\u0917\u0930 image challenge \u0939\u0948 \u0924\u094B \u090F\u0915 tap \u0915\u0930\u0947\u0902, \u092E\u0948\u0902 solve \u0915\u0930 \u0926\u0942\u0901\u0917\u0940\u0964",
    browseT: "\u{1F310} \u092C\u094D\u0930\u093E\u0909\u091C\u093C\u0930 \u0915\u093E\u092E",
    browseRunningT: "\u{1F310} \u092C\u094D\u0930\u093E\u0909\u091C\u093C \u091A\u0932 \u0930\u0939\u093E \u0939\u0948\u2026",
    browseDoneT: "\u{1F310} \u092C\u094D\u0930\u093E\u0909\u091C\u093C \u0939\u094B \u0917\u092F\u093E \u2713",
    browseFailT: "\u{1F310} \u092C\u094D\u0930\u093E\u0909\u091C\u093C \u092A\u0942\u0930\u093E \u0928\u0939\u0940\u0902 \u0939\u0941\u0906",
    browsePausedT: "\u{1F310} \u092C\u094D\u0930\u093E\u0909\u091C\u093C \u0930\u0941\u0915\u093E \u0939\u0948 \u2014 \u0906\u092A\u0915\u093E \u090F\u0915 step \u091A\u093E\u0939\u093F\u090F"
  },
  "hi-Latn": {
    skip: "Content par jao",
    numLabel: "WhatsApp number",
    codeLabel: "6 digit ka code",
    loginSub: "Apna WhatsApp number dalo. Code WhatsApp par aayega.",
    loginSub2: "Aapki personal AI.",
    loginWays: "Log in karne ke tareeke",
    tabLogin: "Log in",
    tabSignup: "Sign up",
    tabWa: "WhatsApp",
    idLabel: "Email ya phone number",
    idPh: "Email ya phone number",
    pwLabel: "Password",
    newPwLabel: "Password (kam se kam 8)",
    nameLabel: "Aapka naam",
    emailLabel: "Email",
    phoneLabel: "Phone (WhatsApp) \u2014 optional",
    showPw: "Password dikhao",
    logIn: "Log in",
    forgot: "Password bhool gaye?",
    createAcct: "Account banao",
    suHint: "Naye accounts Free plan par shuru hote hain.",
    forgotT: "Password reset",
    forgotSub: "Apna email ya verified phone dalo. Email par email code, phone par WhatsApp code aayega.",
    fgWaBtn: "WhatsApp code bhejo",
    sendResetCode: "Reset code bhejo",
    backLogin: "Log in par wapas",
    setPw: "Naya password set karo",
    rsSentTo: (n) => `${n} par WhatsApp me code bheja.`,
    rsSentEmail: (n) => `${n} par email me code bheja.`,
    fgNoChannel: "Is account ka WhatsApp phone link nahi hai aur email code abhi nahi bhej sakte. Google se login karke Profile me password badlo, ya Julie owner se madad mango.",
    verifyPhoneT: "Phone verify karo",
    pvSentTo: (n) => `${n} par WhatsApp me 6 digit ka code bheja.`,
    later: "Baad me",
    needId: "Email ya phone dalo.",
    needPw: "Password dalo.",
    need10: "10 digit ka number dalo.",
    triesLeft: (n) => ` (${n} mauke bache)`,
    netBlockedT: "Julie ke server se connect nahi ho raha.",
    netBlocked: "Aapka network Julie ke server ko block kar raha ho sakta hai. Julie DNS khud fix kar sakti hai \u2014 aapko kuch bhi type nahi karna.",
    offline: "Internet nahi hai. Connection dekh kar phir try karo.",
    retry: "Phir try karo",
    checking: "Check kar rahe hain\u2026",
    backOnline: "Phir connect ho gaya \u2713",
    dnsHelp: "Julie, fix karo",
    msgSending: "Bheja ja raha hai\u2026",
    queueSent: "Queue wala message send ho gaya \u2713",
    serverLimitT: "Julie ke server ki limit khatm ho gayi.",
    serverLimit: "Free server ki limit khatm ho gayi. Subah 5:30 baje reset hogi.",
    serverErrT: "Julie ke server me problem hai.",
    serverErr: "Ye aapke network ki problem nahi hai \u2014 server jawab nahi de raha. Thodi der baad phir try karo.",
    tokLoading: "Tokens load ho rahe hain\u2026",
    tokUnavailable: "Tokens abhi nahi dikha sakte \u2014 server jawab nahi de raha.",
    tokUnavailableLimit: "Server limit khatm \u2014 tokens subah 5:30 ke baad phir dikhenge.",
    account: "Account",
    phoneOk: (n) => `Phone: ${n} \u2713 verify ho gaya`,
    phoneNone: "Koi phone link nahi hai. Link karne par phone se log in + password reset milega.",
    phonePend: (n) => `Phone ${n}: abhi verify nahi hua.`,
    sendCode: "Code bhejo",
    phoneLinked: "Phone link ho gaya \u2713",
    delAcct: "Account delete karo",
    delWarn: "Isse aapka account, log in, app chat history delete ho jayegi. Password se confirm karo.",
    delConfirm: "Delete confirm karo",
    deleted: "Account delete ho gaya.",
    getCode: "Code bhejo",
    verify: "Log in",
    codeHint: 'Code nahi aaya? WhatsApp par Julie ko "login" bhejo.',
    changeNum: "Number badlo",
    codeSentTo: (n) => `+${n} par WhatsApp me code bheja.`,
    waitCode: "Code pehle hi bheja gaya hai. WhatsApp dekho.",
    sProfile: "Profile",
    tHome: "Home",
    tVoice: "Voice",
    tChat: "Chat",
    tSetup: "Setup",
    tPlan: "Plan",
    tabsLabel: "Main tabs",
    openProfile: "Profile kholo",
    editsLeftT: "Tokens",
    notVerified: "verify nahi hua",
    quotaSub: (left, l) => `Token balance \u2014 ek video ~0.1M tokens \xB7 Monday ko reset`,
    unlimited: "Unlimited",
    unlimitedSub: "Owner/friend \u2014 koi limit nahi",
    tooBig: "Ye file 24 MB se badi hai. 24 MB se chhoti video attach karo.",
    attachVideoMsg: "Is video ko chat me edit karo",
    attachChatNote: "Chat me edit hoga",
    addMenuLabel: "Add karo",
    addGallery: "Gallery",
    addVideos: "Videos",
    addImages: "Images",
    addFiles: "Files",
    addPlugins: "Plugins",
    pluginStyles: "Video styles",
    pluginVoice: "Voice tools",
    attachFileMsg: "Is file ko dekh kar batao",
    dmTitle: "Instagram DM automation",
    dmConnectStep: "DM automation ke liye Instagram messaging permission chahiye \u2014 Instagram ek baar reconnect karo. Tab tak drafts queue me rahenge.",
    dmCheck: "Abhi check karo",
    dmRules: "Rules",
    dmAddRule: "Rule add karo",
    dmRuleName: "Rule name",
    dmKeyword: "Keyword (comment me)",
    dmTemplate: "DM template ({name} chalega)",
    dmAutoSend: "Is rule ke liye auto-send allow",
    dmSave: "Save karo",
    dmQueue: "Send queue",
    dmApprove: "Send karo",
    dmDiscard: "Discard",
    dmEmpty: "Queue empty hai",
    dmDraft: "Draft \u2014 connect ke baad send hoga",
    dmRate: "Instagram limit \u2014 thoda ruko",
    dmTypeKeyword: "Keyword comment",
    dmTypeWelcome: "Welcome",
    dmTypeFaq: "FAQ reply",
    dmOnOff: "DM automation",
    editsLine: (left, l) => "Tokens hon to kitni bhi videos bana sakte hain \u2014 ek video ~0.1M tokens",
    jobQueued: "Edit queue me hai",
    jobRunSub2: "Thoda time lagega. Ready hone par download yahin milega.",
    jobDoneSub2: "Download karo (3 din tak rahega).",
    jobFailSub2: "Ye edit aapke free count me nahi gina gaya. Link/file dekh kar phir try karo.",
    email: "Email",
    phone: "Phone",
    planL: "Plan",
    planFree: "Free",
    planPrem: "Premium (owner/friend)",
    waLogin: "WhatsApp log in",
    f0: "Hafte me 0.5M tokens (free)",
    openMenu: "Menu kholo",
    closeMenu: "Menu band karo",
    menu: "Main menu",
    heyDivya: "Hey Julie \u2014 bolo",
    quickActions: "Shortcuts",
    sHome: "Home",
    sChat: "Chat",
    sVoice: "Voice assistant",
    sConnect: "Accounts connect",
    sSetup: "Server & API setup",
    sPlan: "Subscription",
    sAdmin: "Admin",
    planAdminKeys: "Payment keys add karo (Admin)",
    adminLockedT: "Admin access",
    adminChecking: "Admin access check ho raha hai\u2026",
    adminLockedMsg: (a) => `Is account ko admin access nahi hai${a ? " (" + a + ")" : ""}. Admin account se login karo.`,
    adminCheckFail: "Admin access check nahi hua. Connection dekhkar phir try karo.",
    adminRecheck: "Phir check karo",
    sDownload: "App download",
    sMemory: "Memory",
    sSettings: "Settings",
    logout: "Log out",
    gChat: "Chat",
    gVoice: "Voice",
    gConnect: "Connect",
    gSetup: "Server setup",
    gPlan: "Plan",
    gDownload: "Download",
    gSettings: "Settings",
    planDesignSub: "Tokens \xB7 weekly first, phir permanent",
    packsT: "Token packs",
    plansT: "Plans",
    buyT: "Buy",
    weeklyResetT: "Weekly reset Monday",
    connectDesignSub: "Accounts connect karne par Julie kaam karti hai",
    settingsDesignSub: "App \xB7 account \xB7 privacy",
    setupDesignSub: "Models \xB7 servers \xB7 keys",
    voiceDesignSub: "Bolo, Julie kaam karti hai",
    appT: "App",
    voiceSettingsT: "Voice settings",
    recentT: "Recent",
    modelsT: "Models",
    serversT: "Servers",
    modelsReadyT: "Models ready",
    tapTalkT: "Tap karke bolo",
    voiceCmdsSub: "Call \xB7 WhatsApp \xB7 open \xB7 songs \xB7 reminders",
    connectAfterT: "Connect hone ke baad",
    connectAfterDesc: "Julie upload, mail, messages sab chat se karti hai. Passwords chat me kabhi nahi mange jate.",
    readyT: "ready",
    liveT: "Live",
    backupServerT: "Backup server",
    setupChipT: "Setup",
    chatModelsT: "Chat models",
    videoModelsT: "Video models",
    doneT: "Done",
    screen: (n) => `${n} screen`,
    newChat: "Nayi chat",
    openTabs: "Chats kholo",
    heySub: "Tap karke bolo: call, WhatsApp, open, gaane, reminders",
    noJob: "Koi edit nahi hai",
    noJobSub: "Chat me topic batao \u2014 Julie video bana degi.",
    online: "Online",
    thinking: "Typing\u2026",
    listening: "Sun rahi hoon\u2026",
    releaseToSend: "Chhodne par bheja jayega",
    typeMsg: "Message\u2026",
    bubblePh: "Julie se baat karo\u2026",
    holdMic: "Mic dabakar rakho, bolo, phir chhodo.",
    holdToTalk: "Dabakar rakho aur bolo, ya message bhejo",
    attachImage: "Image / video bhejo",
    emptyTitle: "Julie",
    emptySub: "Chat karo, bolo, ya kaam batao.",
    s1: "YouTube kholo",
    s2: "Abhi time kya hai?",
    s3: "Tum kya-kya kar sakti ho?",
    length: "Length",
    jobRun: "Edit ho raha hai",
    jobRunSub: "Thoda time lagega. Ready hone par yahin bhejungi.",
    jobDone: "Edit ready \u2713",
    jobDoneSub: "Chat me dekho.",
    jobFail: "Edit fail ho gaya",
    jobFailSub: "Phir try karo.",
    started: "Video shuru kar diya! Ready hone par yahin bhejungi.",
    jobReadyAgo: (a) => `${a} pehle ready hua`,
    jobStartedAgo: (a) => `${a} pehle shuru hua`,
    jobFailedAgo: (a) => `${a} pehle fail hua`,
    tapToTalk: "Tap karke bolo",
    vIdle: "Tap karke bolo",
    vWake: '"Hey Julie" ke liye sun rahi hoon\u2026',
    vListen: "Sun rahi hoon\u2026 bolo",
    vThink: "Soch rahi hoon\u2026",
    vSpeak: "Bol rahi hoon\u2026",
    vNoSR: "Is browser me voice recognition nahi hai. Neeche type karke bhejo \u2014 main jawab dungi.",
    vStop: "Roko",
    vErrNet: "Voice ke liye internet chahiye \u2014 network check karke phir try karo.",
    vErrNoSpeech: "Sunai nahi diya. Orb tap karke phir bolo, ya neeche type karo.",
    vErrMic: "Mic kaam nahi kar raha. Browser settings me mic permission do.",
    vErrLang: "Is language ki voice recognition is phone me nahi hai. Neeche type karo.",
    vErrGeneric: "Voice start nahi hui. Phir tap karo, ya neeche type karo.",
    vTypePh: "Julie ko type karo\u2026",
    vSend: "Bhejo",
    wakeSub: "Sirf jab app screen par khula ho, tab sunti hai",
    freeTitle: "Free:",
    freeList: "Hafte me 0.5M free tokens, calls, WhatsApp message, apps/sites open, gaane, reminders, time, weather, chhote sawaal.",
    proTitle: "Pro:",
    proList: "unlimited shorts, multi-step agent kaam, long research, account automation.",
    voiceHonest: "Julie sirf jab app khula ho aur screen par ho, tab sunti hai (web app background me nahi sunta). Call/WhatsApp chupchaap nahi bhej sakti: dialer ya WhatsApp sab kuch bharkar kholti hai, aap Call/Send dabate hain. Voice pehchan browser ki service (Chrome me Google) se hoti hai.",
    callBtn: (n) => `Call karo ${n}`,
    waBtn: "WhatsApp kholo",
    openBtn: (n) => `${n} kholo`,
    playBtn: "YouTube par suno",
    openedTab: (n) => `${n} naye tab mein khola`,
    openedApp: (n) => `${n} khola`,
    openYTApp: "YouTube app khul gaya \u2713",
    ytNoApp: "YouTube app nahi khula \u2014 browser mein khola. Julie Android app install karke Accessibility on karo, phir app mein hi play karungi.",
    ytOpening: "YouTube app khol rahi hoon\u2026",
    waApp: "WhatsApp app khul gaya \u2713",
    appNoApp: (n) => `${n} app is phone mein nahi hai \u2014 browser mein khola.`,
    waNoApp: "WhatsApp app nahi khula \u2014 browser mein khola.",
    waOpening: "WhatsApp app khol rahi hoon\u2026",
    waSent: "WhatsApp message bheja \u2713",
    waReady: "WhatsApp khola \u2014 message ready hai; bheja gaya ya nahi chat me dekho",
    bubbleBridgeErr: "Julie app update karo \u2014 bubble bridge kaam nahi kar raha",
    updBanner: (v) => `Naya version ${v} aa gaya \u2014 refresh karo.`,
    updRefresh: "Refresh karo",
    updCheck: "App update check karo",
    updLatest: "App latest version par hai \u2713",
    bubbleT: "Chat bubble (dusre apps ke upar)",
    bubbleSub: "Julie ka bubble dusre apps ke upar bhi dikhega",
    bubbleNeedApp: "Bubble ke liye Julie Android app (APK) chahiye \u2014 browser me nahi hoga",
    bubbleNeedPerm: "Settings me 'Display over other apps' allow karo",
    bubbleOn: "Bubble on ho gaya \u2713",
    bubbleOff: "Bubble off kiya",
    phoneT: "Phone control",
    phoneSub: "Chat se phone apps control karo",
    phoneNeedApp: "Phone control ke liye Julie Android app (APK) chahiye",
    phoneNeedAccess: "Settings \u2192 Accessibility me Julie on karo, phir poochho",
    phoneDone: "Phone par kiya \u2713",
    phoneFail: "Phone par nahi hua \u2014 screen par nahi dikha",
    phoneSetBtn: "Accessibility settings kholo",
    phoneOn: "Phone control ready \u2713",
    openBlocked: "Browser ne roka \u2014 neeche link dabao",
    openOff: "Auto-open band hai \u2014 neeche link dabao",
    calBtn: "Google Calendar me jodo",
    subBtn: "Plans dekho",
    pickContact: "Contacts se chuno",
    typeNumber: "Number type karo",
    noNumber: (n) => `${n} ka number mere paas nahi hai. "${n} save karo 98xxxxxxxx" kaho, ya contacts se chuno.`,
    askNumber: (n) => `${n} ka phone number?`,
    saved: (n, x) => `${n} ka number save kar liya (+${x}). Ye sirf isi phone me rahega.`,
    remFire: (t2) => `Reminder: ${t2}`,
    notifTitle: "Julie reminder",
    connectNote: "Log in page browser me khulega. Connect hone ke baad yahan wapas aao.",
    connect: "Connect",
    connectedP: "Connected",
    soon: "Jald aa raha hai",
    ytNoChannel: "Connected, lekin is account par YouTube channel nahi mila",
    connNoAccount: "Connected, lekin koi account nahi mila",
    ytNoChannelShort: "Channel nahi mila",
    connNoAccountShort: "Account nahi mila",
    acctTitle: "Google accounts",
    acctAdd: "\uFF0B Account jodo",
    addAcc: "+ Add acc",
    acctDefault: "Default",
    acctMakeDefault: "Default karo",
    acctRemove: "Hatao",
    acctRemoveQ: "Ye account hataein?",
    acctCap: "10 accounts ho gaye \u2014 naya jodne ke liye pehle ek hatao.",
    acctYtNone: "YouTube channel nahi hai",
    acctExpired: "Phir se connect karo",
    ytWallShort: "Channel verify nahi hua",
    ytWall: "Connected, lekin channel verify nahi ho paya (YouTube API wall) \u2014 iska matlab ye nahi ki account par channel nahi hai; baad me phir dekho",
    acctYtWall: "Channel verify nahi hua",
    passTitle: "Secure password card",
    passSub: "Apna provider-account password yahan save karo \u2014 ye sealed rehta hai, kabhi dikhta nahi, aur chat me kabhi mat bhejo. Sign-in ke time Julie ise apne aap istemal karegi aur phir nahi puchegi.",
    passProvL: "Provider",
    passEmailL: "Email (account email, agar ho)",
    passL: "Password",
    passPh: "Password yahan likho",
    passSave: "Sealed save karo",
    passSaved: "Saved \u2713 \u2014 sealed",
    passNone: "Abhi koi password save nahi hai.",
    passChain: "Julie ke banaye naye accounts ke liye",
    passDel: "Saved password hatao",
    passMsgOk: "Saved \u2713 \u2014 sealed, kisi ko nahi dikhega.",
    setupIntro: "Sirf do tareeke: (1) Automate with Julie \u2014 Julie khud sab setup karti hai, aapki ek baar ki permission se. (2) Manual \u2014 pehle se model key hai to neeche Add Model me dein. Bas itna hi.",
    autoTitle: "Automate with Julie",
    modelTitle: "Manual \u2014 Add Model",
    modelSub: "Pehle se koi AI model key hai? Yahan dein \u2014 Julie test karke save karegi aur use hi aapki chat brain banayegi. Key chat me mat bhejo \u2014 sirf is secure card me dalo.",
    modelNameL: "Model name",
    modelKeyL: "API key",
    modelNamePh: "jaise: gpt-5 \u2014 ya sirf provider: cerebras, groq",
    modelKeyPh: "API key paste karo",
    modelOwn: "Aapki key aapke apne server par hi sealed rehti hai \u2014 isliye uska misuse nahi ho sakta aur woh kisi ko dikhti nahi.",
    kaggleTitle: "Kaggle GPU \u2014 fast voice",
    kaggleSub: "Voice fast ready hone ke liye free GPU. Julie Automate se aapka Kaggle account khud bana sakti hai (sirf OTP/captcha steps aapse puchegi) \u2014 ya kaggle.com par khud account bana kar phone verify karo, phir Settings \u2192 API \u2192 Create New Token se kaggle.json ka username + key yahan paste karo.",
    kaggleUserL: "Kaggle username",
    kaggleKeyL: "API key",
    kaggleUserPh: "Kaggle username",
    kaggleKeyPh: "kaggle.json wali key paste karo",
    kaggleNone: "Kaggle abhi connect nahi hua.",
    kaggleConnected: (m) => `Kaggle connected \u2713 \u2014 ${m}`,
    kaggleOwn: "Aapka Kaggle account, aapki key \u2014 sealed save hoti hai, kisi ko dikhti nahi. Kaggle limit khatam ho to Julie apne aap GitHub runners par switch kar jaati hai.",
    modelNone: "Abhi aapki apni koi model save nahi hai.",
    modelConnected: (m) => `Connected \u2713 \u2014 ${m}`,
    keysTitle: (n) => `Aapki keys (${n})`,
    keysNone: "Abhi koi key add nahi hui.",
    modelHealthT: (n) => `Chat models: ${n}`,
    modelHealthNone: "Abhi koi model load nahi hua \u2014 neeche Add Model me ek key ek baar paste karo, login ki zaroorat nahi.",
    modelHealthInvalid: (name) => `${name} key kaam nahi kar rahi \u2014 Add Model me fresh ${name} key ek baar paste karo.`,
    memSub: "Julie tumhare baare mein jo yaad rakhti hai yahan dekho \u2014 galat ho to edit karo, na chahiye to forget karo.",
    memNotes: "Jo tumne yaad rakhne ko kaha",
    memSummaries: "Purani conversations ke summaries",
    memEmpty: "Abhi kuch yaad nahi hai. Chat mein 'remember\u2026' kaho to yahan dikhega.",
    memEdit: "Edit",
    memForget: "Forget",
    memSave: "Save",
    memCancel: "Cancel",
    memSaved: "Save ho gaya \u2713",
    memForgot: "Bhula diya \u2713",
    memFacts: "Tumhari details",
    keyWorking: "Working \u2713",
    keyNotWorking: "Kaam nahi kar rahi",
    keySrcManual: "Manual",
    keySrcDivya: "Julie added",
    modelTesting: "Test ho raha hai\u2026",
    tcTitle: "Take Control \u2014 sign-in screen",
    tcHint: "Ye screen Julie ke browser ki hai. Screen par tap karke aur neeche box me type karke sign in karo \u2014 phir upar 'Maine kar diya \u2713' dabao.",
    tcTypeBtn: "Type karo",
    tcPh: "Yahan type karo\u2026",
    googleRow: "Continue with Google",
    googleSub: "Aapka email setup ke liye use hoga",
    continueGoogle: "Continue",
    orLoginPw: "ya",
    consent: "Main Julie ko apni keys encrypt karke save karne aur sirf meri requests ke liye use karne ki permission deta/deti hoon.",
    guideBtn: "\u{1F50A} Voice se manual setup",
    needConsent: "Julie ko khud karne do? Woh har step khud karegi \u2014 code poochha jaye tabhi aap type karoge.",
    allow: "Allow",
    cancel: "Cancel",
    save: "Save",
    next: "Next step",
    done: "Ho gaya",
    delData: "Mera data delete karo",
    delDataConfirm: "Aapka account, chats, tokens \u2014 sab delete ho jayega. Ye wapas nahi hoga. Confirm karo?",
    delDataDone: "Aapka data delete kar diya gaya.",
    templateLabel: "Style template",
    stepNot: "Abhi set nahi hai",
    stepOk: (w) => `Connected${w ? " \xB7 " + w : ""}`,
    stepFail: "Test fail",
    oneTap: "One-tap connect",
    openCreate: "Kholo aur key banao",
    pasteKey: "Key yahan paste karo",
    paste: "Paste",
    testSave: "Test & save",
    test: "Test",
    remove: "Remove",
    oauthSoon: "OAuth log in jald aa raha hai; abhi token paste karo.",
    foundKey: (n, l) => `${n} key mili (\u2026${l}). Save karein?`,
    keySaved: (n) => `${n} key save ho gayi, test pass.`,
    keyBad: (n) => `Ye ${n} key jaisi nahi lagti.`,
    guideStep: (n, d) => `${n} manual step. ${d} Agar aapke paas key hai to yahan paste karo \u2014 ya one-tap setup se Julie sab kar degi.`,
    guideReturn: "Key copy kar li? Clipboard dekh rahi hoon.",
    guidePaste: "Key box me paste karo aur Test & save dabao.",
    guideDone: "Saare steps ho gaye. Bahut badhiya!",
    guideNextQ: (n) => `Agla: ${n}. Jaari rakhoon?`,
    serverTitle: "Aapka apna server: ",
    serverText: "Cloudflare server bhi Julie hi setup karti hai \u2014 aapki ek baar ki permission se. Aapko kuch nahi karna hai.",
    serverShifted: (n) => `Server 1 hit its limit \u2014 shifted to ${n}. Julie keeps working.`,
    serverBack: "Server 1 is back \u2014 returned to it.",
    serverLogin: "Log in on the backup server \u2014 your main session is safe.",
    serverPoolT: "Your servers (auto-shift)",
    serverSetupBtn: "Set up a backup server",
    serverSetupAsk: "Julie will set up a backup server in your own free Cloudflare account. You sign in once; Julie does everything else. Allow?",
    serverSetupStart: "Backup server setup started \u2014 the sign-in step will show here when it comes.",
    serverNone: "No backup server yet. If server 1 hits its limit, Julie stops.",
    serverActive: "active now",
    serverDown: "down",
    d_openrouter: "Free AI models ke saath brain (backup).",
    d_groq: "Fast brain + voice-to-text.",
    d_gemini: "Images/screenshots padhne ke liye.",
    d_cloudflare: "Aapke apne server (Worker) ke liye.",
    d_github: "Video machine (Actions) ke liye.",
    d_huggingface: "AI models/voices ke liye.",
    planNow: (p, bal) => `Aapka plan: ${p === "premium" ? "Premium (owner/friend access)" : "Free"}. Tokens: ${fmtTok(bal || 0)} \u2014 ek video ~0.1M tokens; tokens hon to kitni bhi videos bana sakte hain.`,
    freePlan: "Free",
    f1: "Voice commands: call, WhatsApp, open apps, gaane, reminders, time, weather",
    f2: "Chat & chhote sawaal",
    f3: "Blind users ke liye voice-first mode",
    f4: "Apni API keys use kar sakte hain",
    p1: "Unlimited video edits",
    p2: "Multi-step agent kaam, long research",
    p3: "Account automation (post/upload \u2014 aapki OK ke saath)",
    priceSoon: "Price: jald aa raha hai",
    comingSoon: "Jald aa raha hai",
    noPayNote: "Abhi payments nahi hain. Pro ready hone par batayenge.",
    payMethodT: "Payment method",
    payNone: "Abhi koi payment method add nahi hua",
    payNoneShort: "Nahi hai",
    payNotConnected: "Payment abhi connect nahi hua",
    payAdd: "Payment method add karo",
    paySetupNote: "Card details Julie me kabhi collect nahi hote. Card sirf provider ke hosted secure page par dalna hoga.",
    payNotReady: "Payment provider abhi connect nahi hai \u2014 owner ke provider account/KYC setup ke baad hosted secure page khulega. Card details yahan mat dalo.",
    payFeeNote: "Razorpay fee kam hai (2% + GST). Direct UPI 0% hai par manual verify chahiye \u2014 baad ka option.",
    payProcessing: "Payment process ho raha hai\u2026",
    payDone: "Payment hone par tokens permanent add ho jate hain.",
    paySuccess: "Payment success \u2014 tokens add ho gaye.",
    payFailed: "Payment fail hua. Tokens nahi kate.",
    payCancelled: "Payment cancel hua. Tokens nahi kate.",
    payReady: "Razorpay connected hai",
    payTestMode: "Test mode \u2014 real payment work nahi karega. Live keys chahiye.",
    needField: "Pehle details dalo.",
    payPhoneNeeded: "Is payment ke liye linked phone number chahiye \u2014 Profile me phone verify karke phir try karo.",
    payKeysT: "Payment keys (secure card)",
    payKeysSub: "Razorpay / Cashfree keys yahan dalo. Keys sealed save hoti hain aur kabhi dikhti nahi. Chat me keys kabhi mat bhejo.",
    payKeysIdL: "Key ID",
    payKeysSecL: "Secret key",
    payKeysWhL: "Webhook secret (optional)",
    payKeysSave: "Keys save karo",
    payKeysSaved: "Keys save ho gayi \u2713 \u2014 sealed hain.",
    payKeysBad: "Key ID aur Secret key dono dalo.",
    payKeysIncomplete: "Secret key adhoori hai \u2014 Razorpay dialog se poori Secret copy karke phir save karo.",
    currentPlan: "Current plan",
    payPickPack: "Upar wala pack dabao \u2014 Razorpay secure page khulega.",
    payKeysAdminOnly: "Keys save karne ke liye admin account se login karo.",
    payKeysNet: "Server tak nahi pahuncha. Phir try karo.",
    installNow: "App install karo",
    installed: "Julie is device me app ki tarah install ho chuki hai \u2713",
    canInstall: "Is browser me one-tap install hai.",
    cantPrompt: "Ye browser auto install nahi dikhata \u2014 neeche diye steps follow karo.",
    notApk: "Ye browser se app ki tarah install hoti hai (PWA). Play Store APK nahi hai.",
    and1: "Chrome me ye page kholo.",
    and2: 'Upar "App install karo" dabao, ya menu (\u22EE) \u2192 "Install app" / "Add to Home screen"\u0964',
    and3: "Home screen par Julie icon aa jayega.",
    ios1: "Safari me ye page kholo.",
    ios2: 'Share (\u25A1\u2191) dabao \u2192 "Add to Home Screen"\u0964',
    ios3: '"Add" dabao. Home screen se kholo.',
    pc1: "Chrome/Edge address bar me install icon (\u2295 / monitor) dabao.",
    pc2: 'Ya menu \u2192 "Install Julie" / "Apps \u2192 Install this site as an app"\u0964',
    language: "Language",
    voiceReplies: "Voice replies",
    voiceRepliesSub: "Mic me poochhne par Julie zor se jawab deti hai",
    voiceFirst: "Voice-first mode",
    voiceFirstSub: "Har result zor se bolti hai, jawab ke baad phir sunti hai (blind users ke liye)",
    blindMode: "Blind Mode",
    blindModeSub: "Sab kuch voice se \u2014 bade buttons, high contrast, captcha guide, voice signup",
    theme: "Theme",
    auto: "Auto",
    light: "Light",
    dark: "Dark",
    connected: "Connected accounts",
    inviteTitle: "Doston ko invite karo",
    inviteSub: "Ek dost ke join karne par dono ko 1M tokens milte hain (10 shorts ya 1\xD7 10 minute ka video). Pool tokens kabhi expire nahi hote.",
    copy: "Copy",
    redeem: "Redeem",
    inviteStatus: (i, e) => `${i} invites \xB7 ${fmtTok(e || 0)} tokens mile`,
    tokSub: (w, p, v, d) => `Is hafte ${fmtTok(w)} tokens bache \xB7 permanent ${fmtTok(p)} \xB7 ek video ~0.1M tokens \xB7 reset ${d}`,
    wkTokT: "Weekly tokens",
    permTokT: "Permanent tokens",
    permNever: "Permanent tokens kabhi expire nahi hote",
    voiceSignup: "Voice se sign up karo",
    voiceIncluded: "Voice assistant har plan me included hai",
    tokensL: "Tokens",
    userIdL: "Aapki ID",
    waConnect: "WhatsApp connect karo",
    quickActionsT: "Quick actions",
    tokTotalL: "Total tokens",
    setupHeroPaused: (n) => `Setup paused \u2014 ${n} ke liye aapka ek tap chahiye`,
    setupHeroWaiting: "Setup \u2014 verification mail ka wait hai; Julie khud kholegi",
    setupProgress: (a, b) => `${a}/${b} models ready hain`,
    setupNow: "Abhi ho raha hai",
    setupModelsAdded: "Models add hue",
    setupServersAdded: "Servers add hue",
    setupKeysAdded: "Keys add hui",
    setupNext: "Next",
    setupDemoT: "How to setup \u2014 demo video",
    setupDemoSub: "Ek Allow se Julie models + servers setup karti hai. Progress yahin live dikhta hai.",
    inviterModelsNote: "Aapke own models abhi ready nahi hain \u2014 filhaal aapke inviter ke models se kaam chal raha hai. Aapki keys ready hote hi apne models par shift ho jayega.",
    capDone: "Captcha solve ho gaya \u2713",
    capNo: "Theek hai, solve nahi kiya.",
    capAskShot: "Captcha ka screenshot bhejo, main padhkar jawab bataungi.",
    blindHello: "Blind Mode on. Sab kuch voice se bataungi.",
    netErr: "Network problem. Phir try karo.",
    micDenied: "Mic permission do (browser settings me).",
    noRec: "Is browser me voice record nahi hoti.",
    loggedIn: (n) => `${n} se log in`,
    orDone: "OpenRouter connect ho gaya \u2713",
    orFail: "OpenRouter connect nahi hua.",
    voicePick: "Voice (Julie ki awaaz)",
    voiceLoading: "Voices load ho rahi hain\u2026 (pehli baar ~90 MB download)",
    voiceMaking: "\u0906\u0935\u093E\u091C\u093C \u092C\u0928 \u0930\u0939\u0940 \u0939\u0948\u2026",
    lvMiniT: "Floating message box",
    lvMiniSub: "Live view \u092A\u0930 \u091B\u094B\u091F\u093E message box \u2014 page \u091B\u094B\u0921\u093C\u0947 \u092C\u093F\u0928\u093E Julie \u0938\u0947 \u092C\u093E\u0924 \u0915\u0930\u0947\u0902",
    lvMiniPh: "Julie \u0915\u094B message\u2026",
    lvMiniSent: "Julie \u0915\u094B \u092D\u0947\u091C\u093E \u2713",
    voiceReady: "Voices ready \u2713 (Kokoro)",
    voiceLoadFail: "Voices load nahi hui \u2014 internet check karke phir try karo. Abhi phone voice se bol rahi hoon.",
    voiceRetry: "Voices phir se load karo",
    voiceRetryNote: "Kokoro load nahi hua \u2014 abhi sirf phone ki system voice bajegi, isliye saari voices ek jaisi sunai deti hain.",
    voicePlayedSystem: (l) => `Ye Kokoro nahi tha \u2014 phone ki system voice (${l}) se baja. Kokoro load hone par selected voice sunai degi.`,
    voiceNoVoice: "Voice play nahi hui \u2014 Kokoro load nahi hua, phone me voice bhi nahi hai. Internet check karo.",
    voiceSample: "Main isi awaaz me bolungi.",
    voiceHouseNote: "Ye Julie ki apni awaaz hai \u2014 sample approved recording hi hai, jaisi hai waisi.",
    voiceHouseDown: "Julie ki awaaz abhi available nahi hai \u2014 bina bataye dusri awaaz nahi lagaungi.",
    voiceDiviFallback: "Divi voice abhi nahi aayi \u2014 phone voice se explanation jaari hai, steps sync me rahenge.",
    voiceVisualOnly: "Voice abhi nahi hai \u2014 sirf visual steps dikha rahi hoon.",
    lecCapStyleT: "Caption style chunein",
    lecCapPosT: "Captions kahan hon?",
    lecBgmT: "Topic ke hisaab se background music jodein",
    lecMakeVideo: "Video banayein",
    lecCapKaraoke: "Karaoke highlight",
    lecCapBold: "Bold pop",
    lecCapMinimal: "Minimal clean",
    lecCapMarker: "Yellow marker",
    lecCapType: "Typewriter",
    lecPosBottom: "Neeche",
    lecPosTop: "Upar",
    lecPosCenter: "Beech me",
    lecCapPreview: "Captions aise dikhenge",
    vChild: "Bachche",
    vTeen: "Teenage",
    vAdult: "30\u201360",
    vElder: "60+ buzurg",
    vFemale: "Mahila",
    vMale: "Purush",
    gsAsk: "Kya main sab kuch setup karoon? Julie sab karti hai \u2014 accounts, API keys, server \u2014 aapko kuch nahi karna hai.",
    gsDeclined: "Theek hai, setup nahi kiya. Chat chalti rahegi \u2014 Setup screen se kabhi bhi shuru kar sakte hain.",
    gsStopped: "Theek hai, yahin ruk rahi hoon. Setup screen se jaari rakh sakte hain.",
    gsVerifyAsk: "Verification mail aa gaya hai \u2014 link Julie khud kholegi, baaki sab Julie kar degi.",
    sPost: "YouTube post",
    postIntro: "Edit kiya video YouTube par post karo. Title, description aur tags do \u2014 schedule bhi kar sakte ho.",
    postVideo: "Video (job id ya link)",
    postJobPh: "Job id ya video link",
    postTitle: "Title",
    postDesc: "Description",
    postTags: "Tags (comma se alag karo)",
    postTagsPh: "julie, ai, video",
    postPrivacy: "Privacy",
    postSchedule: "Schedule (optional)",
    postThumb: "Thumbnail (optional)",
    postBtn: "YouTube par post karo",
    postDone: "Post ho gaya \u2713",
    postViews: "Views",
    postLikes: "Likes",
    postComments: "Comments",
    postNeedVideo: "Video job id ya link do.",
    sHistory: "Meri activity",
    gHistory: "Meri activity",
    histIntro: "Aapke videos aur lecture rooms, sab ek jagah. Koi bhi video download karo; lecture room captions ke saath video ban kar download hoga.",
    histEmpty: "Abhi kuch nahi hai. Chat me video attach karo ya lecture maango.",
    histWatch: "Dekho / Download",
    histUpload: "Upload karo",
    histDone: "Ready",
    histFail: "Fail ho gaya",
    histEditing: "Edit ho raha hai",
    actSecVideos: "Videos",
    actSecLectures: "Lecture rooms",
    lecOpen: "Lecture kholo",
    lecDownload: "Captions ke saath video download",
    lecMaking: "Lecture video ban raha hai\u2026",
    lecFail: "Lecture video fail ho gaya \u2014 phir try karo",
    lecSteps: (n) => `${n} steps`,
    setupOneTap: "One-tap setup shuru karo (ek baar ki permission)",
    setupConsent: "Ek baar ki permission se Julie sab kuch karti hai \u2014 accounts banana, API keys lena, captchas solve karna, server setup \u2014 sab Julie karti hai. Aapko kuch nahi karna hai.",
    setupHowT: "Setup kaise kaam karta hai?",
    setupHowDivyaT: "Julie karti hai: ",
    setupHowDivya: "accounts banana, API keys lena, captchas solve karna, aur Cloudflare server setup karna \u2014 sab Julie karti hai, aapki ek baar ki permission se.",
    setupHowYouT: "Aapse sirf ek baar: ",
    setupHowAfterT: "Uske baad: ",
    setupHowAfter: "Setup hone par Julie chat me bata degi \u2014 uske baad Julie aapke accounts se kaam karegi.",
    setupHowNote: "Julie sab kuch karti hai \u2014 aapki permission se. SMS code ke alawa, aapko kuch nahi karna hai \u2014 verification link Julie khud kholti hai.",
    setupStepNote: "Neeche har step ki state dikhti hai: Connected = key save ho gayi \u2713 \xB7 Waiting on you = sirf SMS code, ya email link (Julie khud kholegi) chahiye \xB7 Not set = abhi nahi hua \xB7 Test failed = key kaam nahi kar rahi, phir try karo.",
    stepWaiting: "Intezaar hai \u2014 SMS code, ya email link (Julie kholegi)",
    stepYouDo: "Ye step Julie kar rahi hai \u2014 aapko kuch nahi karna hai.",
    setupNeedEmail: "Naye accounts ke liye email chahiye \u2014 Profile me email set karo.",
    setupOpen: "Browser me kholo",
    liveBtn: "Browser kholo",
    liveTitle: "Julie ka browser \u2014 live",
    liveWaiting: "Browser frame ka wait ho raha hai\u2026",
    setupStop: "Stop task",
    setupTake: "Take control",
    handBack: "Hand back",
    setupContinue: "Continue",
    setupDone: "Setup ho gaya \u2713",
    setupRunning: "Setup chal raha hai\u2026",
    setupPaused: "Ruka hua hai \u2014 aapke ek tap ka intezaar hai.",
    setupFailed: "Setup fail ho gaya.",
    setupStalled: "Setup ruk gaya hai",
    setupStalledSub: "30 minute se koi progress nahi hai \u2014 setup machine ruk gayi lagti hai. Retry karke phir shuru karo.",
    setupStepStalled: "Ruk gaya hai \u2014 koi progress nahi",
    setupRetry: "Setup phir se chalao",
    setupAsk: "Kya main sab kuch setup karoon? Julie sab karti hai \u2014 accounts, API keys, server \u2014 aapko kuch nahi karna hai.",
    setupAllow: "Setup karo",
    setupDoneMsg: "Setup ho gaya \u2713 \u2014 chat ab ready hai",
    setupFeedLine: "Poora setup status Setup screen par hai \u2014 chat me sirf ek line.",
    setupStepDone: "Ho gaya \u2713",
    setupStepRunning: "Chal raha hai\u2026",
    setupStepPaused: "Aapke ek tap ke liye ruka hai",
    setupStepFailed: "Fail ho gaya \u2014 baaki steps se jaari hai",
    setupPauseEmail: "Verification link aapke email par bheja gaya hai \u2014 use tap na karo. Julie khud link kholkar sign in karegi.",
    gmailConsentT: "Gmail permission chahiye",
    gmailConsentLine: "Julie ko ek baar Gmail padhne ki permission chahiye \u2014 allow karo, Julie khud verification mail padhkar setup continue karegi.",
    gmailAllowBtn: "Gmail allow karo",
    gmailWaitMail: "Verification mail ka wait kar raha hoon \u2014 mail aate hi Julie khud link open karegi.",
    lvMailNoToken: "Julie ke paas abhi aapki Gmail permission nahi hai \u2014 isliye woh verification link khud nahi le pa rahi hai. Setup screen par 'Gmail allow karo' ek baar tap karo \u2014 uske baad Julie khud link kholegi. (Runner wait kar raha hai.)",
    gmailReadErr: "Gmail padh nahi paya \u2014 dobara try kar raha hoon.",
    setupPauseSms: "Phone par aaye SMS code ko dalo \u2014 baaki sab Julie kar degi.",
    setupDidIt: "Maine kar diya \u2713",
    setupPauseSignin: "Sign-in chahiye \u2014 'Take control' se Julie ke browser me sign-in karo, phir 'Maine kar diya \u2713' dabao.",
    setupPauseCaptcha: "Image challenge aaya hai \u2014 'Take control' se woh ek step karo, phir continue karo.",
    setupParkedLine: "Ye ek step aapke liye wait kar raha hai \u2014 baaki models continue karenge.",
    autoLogT: "Julie ne khud kya setup kiya \u2014 auto log",
    openYT: "YouTube kholo",
    setupYouEmail: "Verification link aapke email par bheja gaya hai \u2014 use tap na karo. Julie khud link kholkar sign in karegi.",
    setupYouSms: "Phone par aaye SMS code ko ek baar dalo \u2014 baaki sab Julie kar degi.",
    capSolving: "Captcha aa gaya hai \u2014 Julie aapki permission se khud solve kar rahi hai.",
    capNeedTap: "Agar image challenge hai to ek tap karo, main solve kar dungi.",
    browseT: "\u{1F310} Browser kaam",
    browseRunningT: "\u{1F310} Browse chal raha hai\u2026",
    browseDoneT: "\u{1F310} Browse ho gaya \u2713",
    browseFailT: "\u{1F310} Browse poora nahi hua",
    browsePausedT: "\u{1F310} Browse ruka hai \u2014 aapka ek step chahiye"
  }
};
Object.assign(T.te, { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "Notifications levu.", notifModels: (n) => `Usage ki inka models kavali \u2014 ${n} models varaku add cheyadaniki Allow kavali.`, notifServers: (n) => `Usage heavy ga undhi \u2014 inka ${n} servers add cheyadaniki Allow kavali.`, notifExpires: (d) => `${d} rojullo expire avuthundi`, notifExpired: "Expire ayyindhi \u2014 chat lo \u201Cmalli allow adugu\u201D ani cheppu, malli adugutha.", notifErr: (r) => `Notifications load avvaledu \u2014 ${r}. Bell malli tap cheyyi.`, notifLogin: "Login avvaledu \u2014 malli login cheyyi.", notifDismiss: "Vaddu", oneTimeT: "Okka sari payment \xB7 permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} \xB7 Servers ${sv}/${sc}` });
Object.assign(T.te, { cfTokenTitle: "Cloudflare API token \u2014 backup servers", cfTokenSub: "Cloudflare dashboard lo create chesina API token ikkada paste cheyyi (My Profile \u2192 API Tokens \u2192 \u201CEdit Cloudflare Workers\u201D template). Julie test chesi sealed ga save chesthundhi \u2014 tarvatha backup servers sign-in lekunda deploy avthayi.", cfTokenNone: "Cloudflare token inka save avvaledu.", cfTokenConnected: "Cloudflare token save ayyindhi \u2713 \u2014 server setup kindha live ga chudu; setup ayye varaku server ready kaadhu.", cfTokenKeyPh: "Cloudflare API token paste cheyyi", cfTokenOwn: "Nee token nee own server lone sealed ga untundhi \u2014 evariki kanipinchadhu.", cfTokenNeed: "Mundhu kindha token card lo Cloudflare token save cheyyi \u2014 save cheyyagane server setup thane start avthundhi, malli Allow adaganu.", cfSetupStarted: "Token save ayyindhi \u2713 Server setup start ayyindhi \u2014 steps ikkade live ga chudu.", cfSetupPending: "Token save ayyindhi \u2713 Kaani server setup inka start avvaledu: " });
Object.assign(T.en, { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "No notifications.", notifModels: (n) => `Your usage needs more models \u2014 Allow to add models up to ${n}.`, notifServers: (n) => `Your usage is heavy \u2014 Allow to add ${n} more servers.`, notifExpires: (d) => `Expires in ${d} day${d === 1 ? "" : "s"}`, notifExpired: "Expired \u2014 say \u201Cmalli allow adugu\u201D in chat and I'll ask again.", notifErr: (r) => `Could not load notifications \u2014 ${r}. Tap the bell again.`, notifLogin: "Not logged in \u2014 please log in again.", notifDismiss: "Dismiss", oneTimeT: "One-time \xB7 permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} \xB7 Servers ${sv}/${sc}` });
Object.assign(T.en, { cfTokenTitle: "Cloudflare API token \u2014 backup servers", cfTokenSub: "Paste the API token you created in the Cloudflare dashboard (My Profile \u2192 API Tokens \u2192 \u201CEdit Cloudflare Workers\u201D template). Julie tests it and saves it sealed \u2014 backup servers then deploy with no sign-in.", cfTokenNone: "No Cloudflare token saved yet.", cfTokenConnected: "Cloudflare token saved \u2713 \u2014 watch server setup live below; the server is not ready until setup finishes.", cfTokenKeyPh: "Paste the Cloudflare API token", cfTokenOwn: "Your token stays sealed on your own server \u2014 nobody can see it.", cfTokenNeed: "First save your Cloudflare token in the card below \u2014 setup auto-starts on save, and I won't ask Allow again.", cfSetupStarted: "Token saved \u2713 Server setup started \u2014 watch the steps live here.", cfSetupPending: "Token saved \u2713 But server setup has not started yet: " });
Object.assign(T.hi, { cfTokenNeed: "\u092A\u0939\u0932\u0947 \u0928\u0940\u091A\u0947 token card \u092E\u0947\u0902 Cloudflare token save \u0915\u0930\u0947\u0902 \u2014 save \u0915\u0930\u0924\u0947 \u0939\u0940 server setup \u0916\u0941\u0926 start \u0939\u094B\u0917\u093E, Allow \u092B\u093F\u0930 \u0928\u0939\u0940\u0902 \u092A\u0942\u091B\u0942\u0901\u0917\u0940\u0964", cfSetupStarted: "Token save \u0939\u094B \u0917\u092F\u093E \u2713 Server setup start \u0939\u094B \u0917\u092F\u093E \u2014 steps \u092F\u0939\u093E\u0901 live \u0926\u0947\u0916\u0947\u0902\u0964", cfSetupPending: "Token save \u0939\u094B \u0917\u092F\u093E \u2713 \u0932\u0947\u0915\u093F\u0928 server setup \u0905\u092D\u0940 start \u0928\u0939\u0940\u0902 \u0939\u0941\u0906: " });
Object.assign(T["hi-Latn"], { cfTokenNeed: "Pehle neeche token card me Cloudflare token save karo \u2014 save karte hi server setup khud start hoga, Allow phir nahi poochungi.", cfSetupStarted: "Token save ho gaya \u2713 Server setup start ho gaya \u2014 steps yahan live dekho.", cfSetupPending: "Token save ho gaya \u2713 Lekin server setup abhi start nahi hua: " });
Object.assign(T.hi, { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "\u0915\u094B\u0908 notification \u0928\u0939\u0940\u0902 \u0939\u0948\u0964", notifModels: (n) => `\u0906\u092A\u0915\u0947 usage \u0915\u0947 \u0932\u093F\u090F \u0914\u0930 models \u091A\u093E\u0939\u093F\u090F \u2014 ${n} models \u0924\u0915 \u091C\u094B\u0921\u093C\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F Allow \u091A\u093E\u0939\u093F\u090F\u0964`, notifServers: (n) => `\u0906\u092A\u0915\u093E usage heavy \u0939\u0948 \u2014 ${n} \u0914\u0930 servers \u091C\u094B\u0921\u093C\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F Allow \u091A\u093E\u0939\u093F\u090F\u0964`, notifExpires: (d) => `${d} \u0926\u093F\u0928 \u092E\u0947\u0902 expire \u0939\u094B\u0917\u093E`, notifExpired: "Expire \u0939\u094B \u0917\u092F\u093E \u2014 chat \u092E\u0947\u0902 \u201Cmalli allow adugu\u201D \u0915\u0939\u0947\u0902, \u092B\u093F\u0930 \u092A\u0942\u091B\u0942\u0901\u0917\u0940\u0964", notifErr: (r) => `Notifications load \u0928\u0939\u0940\u0902 \u0939\u0941\u090F \u2014 ${r}\u0964 Bell \u092B\u093F\u0930 \u0938\u0947 \u0926\u092C\u093E\u090F\u0901\u0964`, notifLogin: "Login \u0928\u0939\u0940\u0902 \u0939\u0941\u0906 \u0939\u0948 \u2014 \u0915\u0943\u092A\u092F\u093E \u092B\u093F\u0930 \u0938\u0947 login \u0915\u0930\u0947\u0902\u0964", notifDismiss: "\u0939\u091F\u093E\u090F\u0901", oneTimeT: "\u090F\u0915 \u092C\u093E\u0930 \u0915\u093E payment \xB7 permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} \xB7 Servers ${sv}/${sc}` });
Object.assign(T.hi, { cfTokenTitle: "Cloudflare API token \u2014 backup servers", cfTokenSub: "Cloudflare dashboard \u092E\u0947\u0902 \u092C\u0928\u093E\u092F\u093E \u0917\u092F\u093E API token \u092F\u0939\u093E\u0901 paste \u0915\u0930\u0947\u0902 (My Profile \u2192 API Tokens \u2192 \u201CEdit Cloudflare Workers\u201D template)\u0964 Julie test \u0915\u0930\u0915\u0947 \u0909\u0938\u0947 sealed save \u0915\u0930\u0947\u0917\u0940 \u2014 \u092B\u093F\u0930 server setup \u0928\u0940\u091A\u0947 live \u0926\u0947\u0916\u0947\u0902; setup \u092A\u0942\u0930\u093E \u0939\u094B\u0928\u0947 \u0924\u0915 server ready \u0928\u0939\u0940\u0902 \u0939\u0948\u0964", cfTokenNone: "Cloudflare token \u0905\u092D\u0940 save \u0928\u0939\u0940\u0902 \u0939\u0941\u0906\u0964", cfTokenConnected: "Cloudflare token connected \u2713 \u2014 server setup \u0928\u0940\u091A\u0947 live \u0926\u0947\u0916\u0947\u0902; setup \u092A\u0942\u0930\u093E \u0939\u094B\u0928\u0947 \u0924\u0915 server ready \u0928\u0939\u0940\u0902 \u0939\u0948\u0964", cfTokenKeyPh: "Cloudflare API token paste \u0915\u0930\u0947\u0902", cfTokenOwn: "\u0906\u092A\u0915\u093E token \u0906\u092A\u0915\u0947 \u0905\u092A\u0928\u0947 server \u092A\u0930 \u0939\u0940 sealed \u0930\u0939\u0924\u093E \u0939\u0948 \u2014 \u0915\u093F\u0938\u0940 \u0915\u094B \u0926\u093F\u0916\u0924\u093E \u0928\u0939\u0940\u0902\u0964" });
Object.assign(T["hi-Latn"], { openNotifs: "Notifications", notifT: "Notifications", notifEmpty: "Notifications nahi hain.", notifModels: (n) => `Tumhare usage ke liye aur models chahiye \u2014 ${n} models tak add karne ke liye Allow chahiye.`, notifServers: (n) => `Tumhara usage heavy hai \u2014 ${n} aur servers add karne ke liye Allow chahiye.`, notifExpires: (d) => `${d} din me expire hoga`, notifExpired: "Expire ho gaya \u2014 chat me \u201Cmalli allow adugu\u201D kaho, phir poochhungi.", notifErr: (r) => `Notifications load nahi hue \u2014 ${r}. Bell phir se dabao.`, notifLogin: "Login nahi hua hai \u2014 phir se login karo.", notifDismiss: "Hatao", oneTimeT: "Ek baar ka payment \xB7 permanent", batchLine: (m, mt, sv, sc) => `Models ${m}/${mt} \xB7 Servers ${sv}/${sc}` });
Object.assign(T["hi-Latn"], { cfTokenTitle: "Cloudflare API token \u2014 backup servers", cfTokenSub: "Cloudflare dashboard me banaya gaya API token yahan paste karo (My Profile \u2192 API Tokens \u2192 \u201CEdit Cloudflare Workers\u201D template). Julie test karke use sealed save karegi \u2014 phir server setup neeche live dekho; setup poora hone tak server ready nahi hai.", cfTokenNone: "Cloudflare token abhi save nahi hua.", cfTokenConnected: "Cloudflare token connected \u2713 \u2014 server setup neeche live dekho; setup poora hone tak server ready nahi hai.", cfTokenKeyPh: "Cloudflare API token paste karo", cfTokenOwn: "Aapka token aapke apne server par hi sealed rehta hai \u2014 kisi ko dikhta nahi." });
Object.assign(T.te, { phoneNoShell: "Phone task ki Julie Android app (APK) + Accessibility kavali.", vlTitle: "Video nunchi nerchuko \u2014 Julie chusi as-is ga chesthundhi", vlSub: "Screen recording pick cheyyi. Julie andulo steps chadivi, phone lo thane as-is ga chesthundhi \u2014 prathi step nokkadaniki mundhu screen lo check chesthundhi.", vlPickBtn: "Screen recording pick cheyyi", vlLearnBtn: "Steps nerchuko", vlStartBtn: "Julie, ee steps cheyu", vlNoFile: "Mundhu video pick cheyyi.", vlLearning: "Steps nerchukuntundhi\u2026", vlNoSteps: "Ee video lo steps kanipinchaledhu.", vlStepsTitle: "Nerchukunna steps", vlRunning: "Julie steps chesthundhi\u2026", vlDone: "Video steps ayipoyayi \u2713", vlFailed: "Step aagipoyindhi \u2014 Julie aapi aduguthundhi.", vlNoShell: "Video steps ki Julie Android app (APK) + Accessibility kavali.", vlNoVision: "Screen vision ee phone lo ledu." });
Object.assign(T.en, { phoneNoShell: "The phone task needs the Julie Android app (APK) + Accessibility.", vlTitle: "Learn from a video \u2014 Julie watches and does it as-is", vlSub: "Pick a screen recording. Julie reads the steps from it and does them on your phone herself, as-is \u2014 each step checked on the screen before she taps.", vlPickBtn: "Pick a screen recording", vlLearnBtn: "Learn the steps", vlStartBtn: "Julie, do these steps", vlNoFile: "Pick a video first.", vlLearning: "Learning the steps\u2026", vlNoSteps: "No steps found in this video.", vlStepsTitle: "Learned steps", vlRunning: "Julie is doing the steps\u2026", vlDone: "Video steps done \u2713", vlFailed: "A step stopped \u2014 Julie stopped and will ask.", vlNoShell: "Video steps need the Julie Android app (APK) + Accessibility.", vlNoVision: "Screen vision is not on this phone." });
Object.assign(T.hi, { phoneNoShell: "Phone task \u0915\u0947 \u0932\u093F\u090F Julie Android app (APK) + Accessibility \u091A\u093E\u0939\u093F\u090F\u0964", vlTitle: "\u0935\u0940\u0921\u093F\u092F\u094B \u0938\u0947 \u0938\u0940\u0916\u094B \u2014 Julie \u0926\u0947\u0916\u0915\u0930 \u0935\u0948\u0938\u093E \u0939\u0940 \u0915\u0930\u0924\u0940 \u0939\u0948", vlSub: "Screen recording \u091A\u0941\u0928\u0947\u0902\u0964 Julie \u0909\u0938\u0938\u0947 steps \u092A\u0922\u093C\u0915\u0930 \u0906\u092A\u0915\u0947 phone \u092A\u0930 \u0916\u0941\u0926 \u0935\u0948\u0938\u093E \u0939\u0940 \u0915\u0930\u0924\u0940 \u0939\u0948 \u2014 \u0939\u0930 step tap \u0915\u0930\u0928\u0947 \u0938\u0947 \u092A\u0939\u0932\u0947 screen \u092A\u0930 check \u0915\u0930\u0924\u0940 \u0939\u0948\u0964", vlPickBtn: "Screen recording \u091A\u0941\u0928\u0947\u0902", vlLearnBtn: "Steps \u0938\u0940\u0916\u094B", vlStartBtn: "Julie, ye steps karo", vlNoFile: "\u092A\u0939\u0932\u0947 video \u091A\u0941\u0928\u0947\u0902\u0964", vlLearning: "Steps \u0938\u0940\u0916 \u0930\u0939\u0940 \u0939\u0948\u2026", vlNoSteps: "\u0907\u0938 video \u092E\u0947\u0902 steps \u0928\u0939\u0940\u0902 \u092E\u093F\u0932\u0947\u0964", vlStepsTitle: "\u0938\u0940\u0916\u0947 \u0939\u0941\u090F steps", vlRunning: "Julie steps \u0915\u0930 \u0930\u0939\u0940 \u0939\u0948\u2026", vlDone: "Video steps \u092A\u0942\u0930\u0947 \u2713", vlFailed: "\u090F\u0915 step \u0930\u0941\u0915 \u0917\u092F\u093E \u2014 Julie \u0930\u0941\u0915\u0915\u0930 \u092A\u0942\u091B\u0947\u0917\u0940\u0964", vlNoShell: "Video steps \u0915\u0947 \u0932\u093F\u090F Julie Android app (APK) + Accessibility \u091A\u093E\u0939\u093F\u090F\u0964", vlNoVision: "\u0907\u0938 phone \u092A\u0930 screen vision \u0928\u0939\u0940\u0902 \u0939\u0948\u0964" });
Object.assign(T["hi-Latn"], { phoneNoShell: "Phone task ke liye Julie Android app (APK) + Accessibility chahiye.", vlTitle: "Video se seekho \u2014 Julie dekhkar waisa hi karti hai", vlSub: "Screen recording chuno. Julie usse steps padhkar aapke phone par khud waisa hi karti hai \u2014 har step tap karne se pehle screen par check karti hai.", vlPickBtn: "Screen recording chuno", vlLearnBtn: "Steps seekho", vlStartBtn: "Julie, ye steps karo", vlNoFile: "Pehle video chuno.", vlLearning: "Steps seekh rahi hai\u2026", vlNoSteps: "Is video me steps nahi mile.", vlStepsTitle: "Seekhe hue steps", vlRunning: "Julie steps kar rahi hai\u2026", vlDone: "Video steps poore \u2713", vlFailed: "Ek step ruk gaya \u2014 Julie rukkar poochegi.", vlNoShell: "Video steps ke liye Julie Android app (APK) + Accessibility chahiye.", vlNoVision: "Is phone par screen vision nahi hai." });
Object.assign(T.te, { voiceAllowHint: "Avunu ani cheppandi, lekapothe Allow button nokkandi." });
Object.assign(T.en, { voiceAllowHint: "Say yes to allow, or tap Allow." });
Object.assign(T.hi, { voiceAllowHint: "Allow karne ke liye haan bolen, ya Allow dabayen." });
Object.assign(T["hi-Latn"], { voiceAllowHint: "Allow karne ke liye haan bolo, ya Allow dabao." });
Object.assign(T.te, { alltimeNo: "Vadhu", alltimeGranted: "All-Time Allow \u2713 \u2014 ee task lo malli adaganu", alltimeRevoked: "All-Time Allow revoke chesa \u2014 ippati nunchi malli aduguthundhi", alltimeDeclined: "All-Time Allow vadhu \u2014 allows ki okkokati aduguthundhi", alltimeRevoke: "Revoke", alltimeGrantDone: "All-Time Allow \u2713 \u2014 ee task lo anni allows deenithone continue avthayi" });
Object.assign(T.en, { alltimeNo: "No", alltimeGranted: "All-Time Allow \u2713 \u2014 I won't ask again in this task", alltimeRevoked: "All-Time Allow revoked \u2014 I'll ask again for allows from now on", alltimeDeclined: "No All-Time Allow \u2014 I'll ask for each allow", alltimeRevoke: "Revoke", alltimeGrantDone: "All-Time Allow \u2713 \u2014 every allow in this task continues with it" });
Object.assign(T.hi, { alltimeNo: "\u0928\u0939\u0940\u0902", alltimeGranted: "\u0911\u0932-\u091F\u093E\u0907\u092E \u0905\u0932\u093E\u0909 \u2713 \u2014 \u0907\u0938 task \u092E\u0947\u0902 \u092B\u093F\u0930 \u0928\u0939\u0940\u0902 \u092A\u0942\u091B\u0942\u0901\u0917\u0940", alltimeRevoked: "\u0911\u0932-\u091F\u093E\u0907\u092E \u0905\u0932\u093E\u0909 \u0930\u0926\u094D\u0926 \u0915\u093F\u092F\u093E \u2014 \u0905\u092C \u0938\u0947 allows \u0915\u0947 \u0932\u093F\u090F \u092B\u093F\u0930 \u092A\u0942\u091B\u0942\u0901\u0917\u0940", alltimeDeclined: "\u0911\u0932-\u091F\u093E\u0907\u092E \u0905\u0932\u093E\u0909 \u0928\u0939\u0940\u0902 \u2014 \u0939\u0930 allow \u0915\u0947 \u0932\u093F\u090F \u092A\u0942\u091B\u0942\u0901\u0917\u0940", alltimeRevoke: "\u0930\u0926\u094D\u0926 \u0915\u0930\u0947\u0902", alltimeGrantDone: "\u0911\u0932-\u091F\u093E\u0907\u092E \u0905\u0932\u093E\u0909 \u2713 \u2014 \u0907\u0938 task \u0915\u0947 \u0938\u092D\u0940 allows \u0907\u0938\u0940 \u0938\u0947 \u091A\u0932\u0924\u0947 \u0930\u0939\u0947\u0902\u0917\u0947" });
Object.assign(T["hi-Latn"], { alltimeNo: "Nahi", alltimeGranted: "All-Time Allow \u2713 \u2014 is task me phir nahi poochungi", alltimeRevoked: "All-Time Allow revoke kiya \u2014 ab se allows ke liye phir poochungi", alltimeDeclined: "All-Time Allow nahi \u2014 har allow ke liye poochungi", alltimeRevoke: "Revoke", alltimeGrantDone: "All-Time Allow \u2713 \u2014 is task ke sab allows isi se continue honge" });
Object.assign(T.te, { dnsT: "Private DNS", dnsSub: "Server reach avvakapothe Julie thane DNS sarichesthundhi. Nuvvu emi type cheyyavu.", dnsAsk: "Julie nee phone Private DNS ni one.one.one.one ki thane set cheyyana? Nuvvu emi type cheyyavu. Tarvatha eppudaina Auto ki venakki marchukovachu.", dnsRestoreAsk: "Julie Private DNS ni Auto ki venakki marchana?", dnsSetBtn: "Julie, DNS set cheyyi", dnsRestoreBtn: "Auto ki venakki", dnsWorking: "Julie DNS set chesthundhi\u2026", dnsDone: "DNS set ayyindhi \u2713 Julie server ni malli check chesthunna.", dnsDoneNoNet: "DNS correct ga set ayyindhi \u2713 kani server inka reach avvatledhu. Data / Wi-Fi chusi konchem aagi malli try cheyyi.", dnsAlready: "DNS already correct ga undhi \u2713", dnsAlreadyAuto: "DNS already Auto lo undhi \u2713", dnsRestored: "DNS Auto ki venakki vachindhi \u2713", dnsFailed: "DNS set avvaledu. Julie emi marchaledhu ani phone cheppindhi \u2014 malli try cheyyi, leda Julie app update cheyyi.", dnsNeedConfirm: "Julie DNS nimpindhi \u2014 phone okka Save tap matrame aduguthundhi. Aa okka tap cheyyi.", dnsNeedApp: "Ee phone lo Julie app pata version undhi, leda browser lo unnavu. DNS thane set cheyyadaniki kotha Julie app update kavali.", dnsStateCorrect: "DNS: correct \u2713", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: tappu hostname undhi \u2014 internet aagipovachu. Julie saricheyagaladhu.", dnsStateUnknown: "DNS status teliyaledhu." });
Object.assign(T.en, { dnsT: "Private DNS", dnsSub: "If the server can't be reached, Julie fixes the DNS herself. You never type anything.", dnsAsk: "Shall Julie set your phone's Private DNS to one.one.one.one herself? You type nothing. You can switch back to Auto any time.", dnsRestoreAsk: "Shall Julie switch Private DNS back to Auto?", dnsSetBtn: "Julie, set the DNS", dnsRestoreBtn: "Back to Auto", dnsWorking: "Julie is setting the DNS\u2026", dnsDone: "DNS set \u2713 Checking Julie's server again.", dnsDoneNoNet: "DNS is set correctly \u2713 but the server still can't be reached. Check data / Wi-Fi and try again in a little while.", dnsAlready: "DNS is already correct \u2713", dnsAlreadyAuto: "DNS is already on Auto \u2713", dnsRestored: "DNS is back on Auto \u2713", dnsFailed: "The DNS was not set \u2014 the phone says nothing changed. Try again, or update the Julie app.", dnsNeedConfirm: "Julie filled the DNS in \u2014 the phone only needs one Save tap from you.", dnsNeedApp: "This is an old Julie app, or you're in a browser. Setting the DNS herself needs the new Julie app update.", dnsStateCorrect: "DNS: correct \u2713", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: a wrong hostname is set \u2014 it can break the internet. Julie can fix it.", dnsStateUnknown: "DNS status unknown." });
Object.assign(T.hi, { dnsT: "Private DNS", dnsSub: "Server \u0928 \u092E\u093F\u0932\u0947 \u0924\u094B Julie DNS \u0916\u093C\u0941\u0926 \u0920\u0940\u0915 \u0915\u0930\u0924\u0940 \u0939\u0948\u0964 \u0906\u092A\u0915\u094B \u0915\u0941\u091B type \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E\u0964", dnsAsk: "Julie \u0906\u092A\u0915\u0947 phone \u0915\u093E Private DNS one.one.one.one \u092A\u0930 \u0916\u093C\u0941\u0926 set \u0915\u0930\u0947? \u0906\u092A\u0915\u094B \u0915\u0941\u091B type \u0928\u0939\u0940\u0902 \u0915\u0930\u0928\u093E\u0964 \u092C\u093E\u0926 \u092E\u0947\u0902 \u0915\u092D\u0940 \u092D\u0940 Auto \u092A\u0930 \u0935\u093E\u092A\u0938 \u0915\u0930 \u0938\u0915\u0924\u0947 \u0939\u0948\u0902\u0964", dnsRestoreAsk: "Julie Private DNS \u0915\u094B Auto \u092A\u0930 \u0935\u093E\u092A\u0938 \u0915\u0930\u0947?", dnsSetBtn: "Julie, DNS set \u0915\u0930\u094B", dnsRestoreBtn: "Auto \u092A\u0930 \u0935\u093E\u092A\u0938", dnsWorking: "Julie DNS set \u0915\u0930 \u0930\u0939\u0940 \u0939\u0948\u2026", dnsDone: "DNS set \u0939\u094B \u0917\u092F\u093E \u2713 Server \u092B\u093F\u0930 check \u0915\u0930 \u0930\u0939\u0940 \u0939\u0942\u0901\u0964", dnsDoneNoNet: "DNS \u0938\u0939\u0940 set \u0939\u0948 \u2713 \u0932\u0947\u0915\u093F\u0928 server \u0905\u092D\u0940 \u0928\u0939\u0940\u0902 \u092E\u093F\u0932 \u0930\u0939\u093E\u0964 Data / Wi-Fi \u0926\u0947\u0916\u0915\u0930 \u0925\u094B\u0921\u093C\u0940 \u0926\u0947\u0930 \u092C\u093E\u0926 \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902\u0964", dnsAlready: "DNS \u092A\u0939\u0932\u0947 \u0938\u0947 \u0938\u0939\u0940 \u0939\u0948 \u2713", dnsAlreadyAuto: "DNS \u092A\u0939\u0932\u0947 \u0938\u0947 Auto \u092A\u0930 \u0939\u0948 \u2713", dnsRestored: "DNS Auto \u092A\u0930 \u0935\u093E\u092A\u0938 \u0906 \u0917\u092F\u093E \u2713", dnsFailed: "DNS set \u0928\u0939\u0940\u0902 \u0939\u0941\u0906 \u2014 phone \u0915\u0939\u0924\u093E \u0939\u0948 \u0915\u0941\u091B \u0928\u0939\u0940\u0902 \u092C\u0926\u0932\u093E\u0964 \u092B\u093F\u0930 \u0915\u094B\u0936\u093F\u0936 \u0915\u0930\u0947\u0902, \u092F\u093E Julie app update \u0915\u0930\u0947\u0902\u0964", dnsNeedConfirm: "Julie \u0928\u0947 DNS \u092D\u0930 \u0926\u093F\u092F\u093E \u2014 phone \u0915\u094B \u0938\u093F\u0930\u094D\u092B\u093C \u090F\u0915 Save tap \u091A\u093E\u0939\u093F\u090F\u0964", dnsNeedApp: "\u092F\u0939 \u092A\u0941\u0930\u093E\u0928\u093E Julie app \u0939\u0948, \u092F\u093E \u0906\u092A browser \u092E\u0947\u0902 \u0939\u0948\u0902\u0964 DNS \u0916\u093C\u0941\u0926 set \u0915\u0930\u0928\u0947 \u0915\u0947 \u0932\u093F\u090F \u0928\u092F\u093E Julie app update \u091A\u093E\u0939\u093F\u090F\u0964", dnsStateCorrect: "DNS: \u0938\u0939\u0940 \u2713", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: \u0917\u093C\u0932\u0924 hostname \u0939\u0948 \u2014 internet \u0930\u0941\u0915 \u0938\u0915\u0924\u093E \u0939\u0948\u0964 Julie \u0920\u0940\u0915 \u0915\u0930 \u0938\u0915\u0924\u0940 \u0939\u0948\u0964", dnsStateUnknown: "DNS status \u092A\u0924\u093E \u0928\u0939\u0940\u0902\u0964" });
Object.assign(T["hi-Latn"], { dnsT: "Private DNS", dnsSub: "Server na mile to Julie DNS khud fix karti hai. Aapko kuch type nahi karna.", dnsAsk: "Julie aapke phone ka Private DNS one.one.one.one par khud set kare? Aapko kuch type nahi karna. Baad me kabhi bhi Auto par wapas kar sakte hain.", dnsRestoreAsk: "Julie Private DNS ko Auto par wapas kare?", dnsSetBtn: "Julie, DNS set karo", dnsRestoreBtn: "Auto par wapas", dnsWorking: "Julie DNS set kar rahi hai\u2026", dnsDone: "DNS set ho gaya \u2713 Server phir check kar rahi hoon.", dnsDoneNoNet: "DNS sahi set hai \u2713 lekin server abhi nahi mil raha. Data / Wi-Fi dekh kar thodi der baad phir try karo.", dnsAlready: "DNS pehle se sahi hai \u2713", dnsAlreadyAuto: "DNS pehle se Auto par hai \u2713", dnsRestored: "DNS Auto par wapas aa gaya \u2713", dnsFailed: "DNS set nahi hua \u2014 phone kehta hai kuch nahi badla. Phir try karo, ya Julie app update karo.", dnsNeedConfirm: "Julie ne DNS bhar diya \u2014 phone ko sirf ek Save tap chahiye.", dnsNeedApp: "Ye purana Julie app hai, ya aap browser me hain. DNS khud set karne ke liye naya Julie app update chahiye.", dnsStateCorrect: "DNS: sahi \u2713", dnsStateAuto: "DNS: Auto", dnsStateOff: "DNS: off", dnsStateWrong: "DNS: galat hostname hai \u2014 internet ruk sakta hai. Julie fix kar sakti hai.", dnsStateUnknown: "DNS status pata nahi." });
const t = (k, ...a) => {
  const v = (T[S.lang] || T.te)[k];
  return typeof v === "function" ? v(...a) : v != null ? v : k;
};
function tChat(k, userText, ...a) {
  const lg = detectReplyLang(userText || "", S.lang);
  const pack = lg === "te" ? T.te : lg === "hi" ? T["hi-Latn"] || T.hi : T.en;
  const v = (pack || T.te)[k];
  return typeof v === "function" ? v(...a) : v != null ? v : k;
}
function applyLang() {
  document.documentElement.lang = S.lang;
  $$("[data-t]").forEach((e) => e.textContent = t(e.dataset.t));
  $$("[data-tp]").forEach((e) => e.placeholder = t(e.dataset.tp));
  $$("[data-tl]").forEach((e) => e.setAttribute("aria-label", t(e.dataset.tl)));
  $$("#setLang button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === S.lang);
    b.setAttribute("aria-checked", b.dataset.v === S.lang);
  });
  if ($("#msgs .empty")) renderEmpty();
  if (S.token) {
    $("#me").textContent = t("loggedIn", whoAmI());
    $("#drawerMe").textContent = whoAmI();
    renderAcct();
    renderAvatar();
    if (cur === "profile") renderProfile();
    if (S.quota) showQuota(S.quota.left, S.quota.limit, S.quota.used);
  }
  if (cur) setTitle(cur);
  setVState(VA.state || "idle");
  renderModel();
  showVoiceName();
  if (voiceListEl() && !voiceListEl().hidden) renderVoiceList();
  updateLiveStatus();
  netState(netOkState, netKindState);
}
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  $$("#setTheme button").forEach((b) => {
    b.classList.toggle("on", b.dataset.v === S.theme);
    b.setAttribute("aria-checked", b.dataset.v === S.theme);
  });
  const dark = S.theme === "dark" || S.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches;
  $$('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute("media");
    m.content = dark ? "#212121" : "#FFFFFF";
  });
}
function announce(msg) {
  const e = $("#sr");
  e.textContent = "";
  setTimeout(() => e.textContent = msg, 60);
}
function toast(msg, say) {
  const e = $("#toast");
  if (!e || authOpen()) {
    if (say || S.vf) speak(msg);
    return;
  }
  e.textContent = msg;
  e.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => e.classList.remove("show"), 3e3);
  if (say || S.vf) speak(msg);
}
function sheet(msg, btns, voice) {
  const va = voice ? startVoiceAllow({ text: voice.text || msg, onYes: () => {
    $("#sheet").hidden = true;
    voice.onYes && voice.onYes();
  }, onNo: () => {
    $("#sheet").hidden = true;
    voice.onNo && voice.onNo();
  }, alive: () => !$("#sheet").hidden }) : null;
  $("#sheetText").textContent = msg;
  const box = $("#sheetBtns");
  box.innerHTML = "";
  (btns || [{ label: "OK", primary: true }]).forEach((b) => {
    const x = document.createElement("button");
    x.className = "btn " + (b.primary ? "primary" : "secondary");
    x.textContent = b.label;
    x.onclick = () => {
      const first = !va || va.done || va.resolve("tap");
      $("#sheet").hidden = true;
      if (first) b.fn && b.fn();
    };
    box.appendChild(x);
  });
  $("#sheet").hidden = false;
  setTimeout(() => {
    var _a2;
    return (_a2 = box.querySelector(".primary")) == null ? void 0 : _a2.focus();
  }, 50);
  if (!voice && S.vf) speak(msg);
}
(_b = $("#sheet")) == null ? void 0 : _b.addEventListener("click", (e) => {
  if (e.target.id === "sheet") {
    $("#sheet").hidden = true;
    cancelVoiceAllow();
  }
});
const VAllow = { id: 0, current: null, active: false };
let setupBoxGmailAsked = false, setupBoxGmailVa = null;
let alltimeStateCache = {};
let alltimeFetching = {};
async function alltimeFetch(taskId) {
  if (!taskId || taskId in alltimeStateCache) return alltimeStateCache[taskId];
  if (alltimeFetching[taskId]) return alltimeFetching[taskId];
  alltimeFetching[taskId] = api("tasks/allow?taskId=" + encodeURIComponent(taskId)).then((r) => {
    const ok = !!(r && r.ok && r.alltime && !r.alltime.revoked);
    alltimeStateCache[taskId] = ok;
    return ok;
  }).catch(() => {
    alltimeStateCache[taskId] = false;
    return false;
  }).finally(() => {
    delete alltimeFetching[taskId];
  });
  return alltimeFetching[taskId];
}
const V_ALLOW_YES = /* @__PURE__ */ new Set(["yes", "yeah", "yep", "yup", "allow", "allowed", "ok", "okay", "okey", "avunu", "avunandi", "avuna", "sare", "sarey", "cheyu", "cheyyi", "cheyandi", "haan", "han", "haa", "ji", "\u0C05\u0C35\u0C41\u0C28\u0C41", "\u0C38\u0C30\u0C47", "\u0C1A\u0C47\u0C2F\u0C3F", "\u0939\u093E\u0901", "\u0939\u093E\u0902", "\u0915\u0930\u094B"]);
const V_ALLOW_NO = /* @__PURE__ */ new Set(["no", "nope", "nah", "not", "later", "cancel", "stop", "vadhu", "vaddhu", "vaddu", "kadhu", "kadu", "nahi", "nahin", "na", "\u0C35\u0C26\u0C4D\u0C26\u0C41", "\u0C15\u0C3E\u0C26\u0C41", "\u0928\u0939\u0940\u0902", "\u0928\u0939\u0940"]);
function vAllowWord(heard) {
  const words = String(heard || "").toLowerCase().split(/[^a-z\u0C00-\u0C7F\u0900-\u097F]+/).filter(Boolean);
  for (const w of words) {
    if (V_ALLOW_YES.has(w)) return "yes";
    if (V_ALLOW_NO.has(w)) return "no";
  }
  return "";
}
function cancelVoiceAllow() {
  const c = VAllow.current;
  if (c) c.cancel();
}
function startVoiceAllow(o) {
  cancelVoiceAllow();
  const id = ++VAllow.id;
  const ctl = { id, done: false, r: null, timer: 0, poll: 0, speaking: false };
  const stop = () => {
    clearTimeout(ctl.timer);
    clearInterval(ctl.poll);
    if (ctl.r) {
      const r = ctl.r;
      ctl.r = null;
      r.onend = null;
      r.onresult = null;
      r.onerror = null;
      try {
        r.abort();
      } catch {
      }
    }
    if (VAllow.current === ctl) VAllow.current = null;
    VAllow.active = false;
    if (ctl.speaking) {
      try {
        speechSynthesis == null ? void 0 : speechSynthesis.cancel();
      } catch {
      }
    }
    if (typeof VA !== "undefined" && VA && VA.on && !document.hidden) {
      try {
        vaListen("wake");
      } catch {
      }
    }
  };
  ctl.cancel = () => {
    if (ctl.done) return;
    ctl.done = true;
    stop();
  };
  ctl.resolve = (how) => {
    if (ctl.done) return false;
    if (o.alive && !o.alive()) {
      ctl.done = true;
      stop();
      return false;
    }
    ctl.done = true;
    stop();
    if (how === "yes" && o.onYes) o.onYes();
    else if (how === "no" && o.onNo) o.onNo();
    return true;
  };
  VAllow.current = ctl;
  VAllow.active = true;
  ctl.poll = setInterval(() => {
    if (ctl.done) return clearInterval(ctl.poll);
    if (o.alive && !o.alive()) ctl.cancel();
  }, 500);
  (async () => {
    if (o.speak !== false) {
      ctl.speaking = true;
      try {
        await Promise.race([speak(o.text), new Promise((r2) => setTimeout(r2, 15e3))]);
      } catch {
      }
      ctl.speaking = false;
    }
    if (ctl.done) return;
    const t0 = Date.now();
    while (Date.now() - t0 < 3e3) {
      let speaking = false;
      try {
        speaking = !!(window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending));
      } catch {
      }
      if (!speaking) break;
      await new Promise((r2) => setTimeout(r2, 200));
    }
    if (ctl.done) return;
    if (!SR) return;
    if (typeof VA !== "undefined" && VA) {
      try {
        vaKill();
      } catch {
      }
    }
    const r = new SR();
    ctl.r = r;
    r.lang = srLang();
    r.continuous = false;
    r.interimResults = false;
    r.maxAlternatives = 1;
    ctl.timer = setTimeout(() => ctl.cancel(), 12e3);
    r.onresult = (e) => {
      try {
        if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) return;
      } catch {
      }
      const { final } = extractTranscript(e.results, e.resultIndex);
      const w = vAllowWord(final);
      if (w) ctl.resolve(w);
    };
    r.onerror = (e) => {
      if (String(e.error || "") === "aborted") return;
      ctl.cancel();
    };
    r.onend = () => {
      if (!ctl.done) ctl.cancel();
    };
    try {
      r.start();
    } catch {
      ctl.cancel();
    }
  })();
  return ctl;
}
function voiceAllowForButton(btn, text, onNo, alive) {
  if (!btn) return null;
  if (!btn.__vaWrapped) {
    btn.__vaOrig = btn.onclick;
    btn.onclick = (e) => {
      const va2 = btn.__va;
      if (!va2 || va2.done || va2.resolve("tap")) {
        if (btn.__vaOrig) btn.__vaOrig.call(btn, e);
      }
    };
    btn.__vaWrapped = true;
  }
  const va = startVoiceAllow({ text, onYes: () => {
    if (btn.__vaOrig) btn.__vaOrig.call(btn);
  }, onNo: onNo || (() => {
  }), alive });
  btn.__va = va;
  return va;
}
function voiceAllowForButtons(btns, askText, alive, speakIt) {
  const ab = (btns || []).find((b) => b && b.voiceAllow && typeof b.fn === "function");
  if (!ab) return null;
  const origFn = ab.fn;
  let va = null;
  ab.fn = async (...args) => {
    if (!va || va.done || va.resolve("tap")) await origFn(...args);
  };
  va = startVoiceAllow({ text: askText + " " + t("voiceAllowHint"), speak: speakIt, onYes: () => origFn(), onNo: () => {
  }, alive });
  return va;
}
$$("[role=radiogroup] button").forEach((b) => b.setAttribute("role", "radio"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function apiFetch(path, opts, primary) {
  const NET_RETRY_DELAYS = [2e3, 5e3];
  if (opts && opts.method && opts.method !== "GET") opts = { ...opts, timeoutMs: 90000 };
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = primary ? await apiPool.requestPrimary(path, opts) : await apiPool.request(path, opts);
      API = r.base;
      netState(true);
      try {
        r.response.__julie = { serverId: r.server && r.server.id, tokenSent: !!r.tokenSent };
      } catch {
      }
      return r.response;
    } catch (e2) {
      lastErr = e2;
      if ((e2.kind || "network") !== "network" || e2.hardStop) break;
      if (opts && opts.method && opts.method !== "GET") break; // POSTs are not idempotent: one send, no retry storm
      if (navigator.onLine === false) break;
      if (attempt < 2) {
        await sleep(NET_RETRY_DELAYS[attempt]);
        continue;
      }
      break;
    }
  }
  const e = lastErr;
  if (e.kind === "auth") throw e;
  netState(false, e.kind || "network");
  const err = new Error("net");
  err.attempts = e.attempts || [];
  err.kind = e.kind || "network";
  throw err;
}
const apiCache = /* @__PURE__ */ new Map();
const CACHEABLE_GET = /^(status|me|prefs)(\?|$)/;
async function sessionDead(forceId) {
  try {
    const st = apiPool.getState();
    const srv = st.servers.find((x) => x.id === (forceId || activeServerId()));
    if (!srv) return false;
    const pd = await apiPool.probeDetail(srv, true, true);
    if (!pd.ok) {
      netState(false, pd.kind);
      return false;
    }
  } catch {
    return false;
  }
  return true;
}
const apiInflight = /* @__PURE__ */ new Map();
async function api(path, opts = {}) {
  if ((opts.method || "GET") !== "GET") return apiOnce(path, opts);
  const k = path + "|" + S.lang + "|" + (opts.primary ? "primary" : "pool");
  if (apiInflight.has(k)) return apiInflight.get(k);
  const q = apiOnce(path, opts).finally(() => {
    if (apiInflight.get(k) === q) apiInflight.delete(k);
  });
  apiInflight.set(k, q);
  return q;
}
async function apiOnce(path, { method = "GET", json, form, primary = false } = {}) {
  const cacheKey = method === "GET" && CACHEABLE_GET.test(path) ? path + "|" + S.lang + "|" + (primary ? "primary" : activeServerId()) : null;
  if (cacheKey) {
    const hit = apiCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 2e4) return hit.data;
  }
  if (method !== "GET") apiCache.clear();
  const h = {};
  const isPublic = /^(auth\/|login\/|health)/.test(path);
  let body;
  if (json) {
    h["content-type"] = "application/json";
    body = JSON.stringify({ lang: S.lang, ...json });
  } else if (form) body = form;
  const sep = path.includes("?") ? "&" : "?";
  let r;
  try {
    r = await apiFetch(path + (method === "GET" ? `${sep}lang=${S.lang}` : ""), { method, headers: h, body, requiresAuth: !isPublic, authForServer: (id) => isPublic ? "" : tokenForServer(id), authFallback: isPublic ? "" : S.token }, primary);
  } catch (e) {
    if (e && e.kind === "auth") throw new Error("login");
    throw e;
  }
  const d = await r.json().catch(() => ({ ok: false, error: "bad response" }));
  if (r.status === 401 && !/^(login\/verify|auth\/|account\/(password|delete))/.test(path)) {
    const meta = r.__julie || {};
    const callServer = meta.serverId || (primary ? "primary" : "");
    const invalid = d.session_invalid === true;
    const healthy = invalid && meta.tokenSent && callServer ? await sessionDead(callServer) : false;
    if (!shouldEndJulieSession({ status: r.status, sessionInvalid: invalid, tokenSent: !!meta.tokenSent, stateHealthy: healthy, issuedAt: callServer === "primary" ? store.get("sessAt", 0) : 0 })) {
      const err = new Error("net");
      err.kind = netKindState;
      throw err;
    }
    if (callServer !== "primary") {
      clearTokenFor(callServer);
      if (S.token) {
        const err = new Error("net");
        err.kind = "server";
        throw err;
      }
      showLogin();
      throw new Error("login");
    }
    logout(true);
    throw new Error("login");
  }
  const out = { status: r.status, ...d };
  if (cacheKey && out.ok) apiCache.set(cacheKey, { at: Date.now(), data: out });
  return out;
}
let netOkState = true, netKindState = "network";
function errTitle(e) {
  const k = e && e.kind || "network";
  return k === "serverLimit" ? t("serverLimitT") : k === "server" ? t("serverErrT") : t("netBlockedT");
}
function errText(e) {
  const k = e && e.kind || "network";
  return k === "serverLimit" ? t("serverLimit") : k === "server" ? t("serverErr") : t("netErr");
}
function netState(ok, kind) {
  netOkState = ok;
  if (kind) netKindState = kind;
  $$(".net-banner").forEach((b) => {
    b.hidden = ok;
    if (ok) {
      const ds2 = b.querySelector(".nb-dns");
      if (ds2) ds2.hidden = true;
      return;
    }
    const title = navigator.onLine === false ? t("netBlockedT") : errTitle({ kind: netKindState });
    const text = navigator.onLine === false ? t("offline") : netKindState === "serverLimit" ? t("serverLimit") : netKindState === "server" ? t("serverErr") : t("netBlocked");
    const bt = b.querySelector("b");
    if (bt) bt.textContent = title;
    b.querySelector(".nb-text").textContent = text;
    const db = b.querySelector("[data-dns]");
    if (db) db.hidden = !(netKindState === "network" && navigator.onLine !== false);
    const ds = b.querySelector(".nb-dns");
    if (ds && db && db.hidden) ds.hidden = true;
  });
  if (ok) flushOfflineQueue();
}
async function netCheck(force) {
  const st = apiPool.getState();
  let kind = "network";
  for (const srv of st.servers) {
    const pd = await apiPool.probeDetail(srv, !!force);
    if (pd.ok) {
      netState(true);
      return true;
    }
    if (pd.kind === "serverLimit") kind = "serverLimit";
    else if (pd.kind === "server" && kind !== "serverLimit") kind = "server";
  }
  netState(false, kind);
  return false;
}
const DNS_HOSTNAME = "one.one.one.one";
let dnsBusy = false;
function dnsBridge() {
  const p = divyaPlugin();
  return p && typeof p.dnsStatus === "function" && typeof p.dnsSet === "function" && typeof p.dnsRestore === "function" ? p : null;
}
function dnsIntent(text) {
  const x = " " + String(text || "").toLowerCase().replace(/[^a-z\u0c00-\u0c7f\u0900-\u097f]+/g, " ") + " ";
  if (!/\bdns\b/.test(x)) return "";
  if (/\b(auto|restore|remove|off|venakki|venaki|wapas|hatao|band)\b/.test(x)) return "restore";
  if (/\b(set|fix|repair|on|cheyyi|cheyu|chey|cheyandi|saricheyyi|sarichey|marchu|pettu|karo|kar|lagao|thik|theek|problem|raavatledhu|ravatledhu|avvatledhu)\b/.test(x)) return "set";
  return "";
}
function dnsVerified(r, want) {
  if (!r || r.ok !== true || r.verified === false) return false;
  return want === "restore" ? r.state === "auto" : r.state === "correct" || r.correct === true;
}
function dnsStateLine(st) {
  if (!st) return t("dnsStateUnknown");
  return st.state === "correct" ? t("dnsStateCorrect") : st.state === "auto" ? t("dnsStateAuto") : st.state === "off" ? t("dnsStateOff") : st.state === "wrong_hostname" ? t("dnsStateWrong") : t("dnsStateUnknown");
}
async function dnsStatusSafe() {
  const p = dnsBridge();
  if (!p) return null;
  try {
    return await Promise.race([p.dnsStatus(), sleep(8e3).then(() => null)]);
  } catch {
    return null;
  }
}
async function refreshDnsRows() {
  const els = $$(".dns-status");
  if (!els.length) return;
  if (!dnsBridge()) {
    els.forEach((e) => {
      e.textContent = t("dnsNeedApp");
    });
    return;
  }
  const st = await dnsStatusSafe();
  els.forEach((e) => {
    e.textContent = dnsStateLine(st);
  });
}
function dnsSay(msg, say, banner) {
  if (banner) {
    const ds = banner.querySelector(".nb-dns");
    if (ds) {
      ds.hidden = false;
      ds.textContent = msg;
    }
  }
  if (say) say(msg);
  else toast(msg, true);
}
async function dnsRun(want, say, banner) {
  const p = dnsBridge();
  if (!p) {
    dnsSay(t("dnsNeedApp"), say, banner);
    return;
  }
  if (dnsBusy) return;
  dnsBusy = true;
  dnsSay(t("dnsWorking"), null, banner);
  let r = null;
  try {
    const call = want === "restore" ? p.dnsRestore({ consent: true }) : p.dnsSet({ consent: true, checkHealth: true });
    r = await Promise.race([call, sleep(9e4).then(() => null)]);
  } catch {
    r = null;
  }
  dnsBusy = false;
  refreshDnsRows();
  if (!dnsVerified(r, want)) {
    dnsSay(r && r.needsConfirmation ? t("dnsNeedConfirm") : t("dnsFailed"), say, banner);
    return;
  }
  if (want === "restore") {
    dnsSay(r.route === "already_auto" ? t("dnsAlreadyAuto") : t("dnsRestored"), say, banner);
    return;
  }
  const ok = await netCheck(true).catch(() => false);
  dnsSay(ok ? r.route === "already_correct" ? t("dnsAlready") : t("dnsDone") : t("dnsDoneNoNet"), say, banner);
  if (ok) toast(t("backOnline"), true);
}
async function askDns(want, say, banner) {
  if (!dnsBridge()) {
    dnsSay(t("dnsNeedApp"), say, banner);
    return;
  }
  const st = await dnsStatusSafe();
  if (st && want === "set" && st.state === "correct") {
    dnsSay(t("dnsAlready"), say, banner);
    netCheck(true).catch(() => {
    });
    return;
  }
  if (st && want === "restore" && st.state === "auto") {
    dnsSay(t("dnsAlreadyAuto"), say, banner);
    return;
  }
  const ask = want === "restore" ? t("dnsRestoreAsk") : t("dnsAsk");
  const go2 = () => dnsRun(want, say, banner);
  sheet(
    ask,
    [{ label: t("allow"), primary: true, fn: go2 }, { label: t("later") }],
    { text: ask + " " + t("voiceAllowHint"), onYes: go2 }
  );
}
async function retryBanner(rb) {
  if (rb.disabled) return;
  rb.disabled = true;
  rb.textContent = t("checking");
  const ok = await netCheck(true);
  rb.disabled = false;
  rb.textContent = t("retry");
  if (ok) toast(t("backOnline"));
}
document.addEventListener("click", (e) => {
  const rb = e.target.closest("[data-retry]");
  if (rb) {
    retryBanner(rb);
    return;
  }
  const db = e.target.closest("[data-dns]");
  if (db) {
    askDns("set", null, db.closest(".net-banner"));
    return;
  }
  if (e.target.closest("[data-dns-set]")) {
    askDns("set");
    return;
  }
  if (e.target.closest("[data-dns-restore]")) askDns("restore");
});
window.addEventListener("online", () => netCheck());
const AUTH_FORMS = ["pwForm", "suForm", "numForm", "codeForm", "fgForm", "rsForm", "pvForm"];
let authTab = ["pw", "su", "wa"].includes(store.get("authTab", "pw")) ? store.get("authTab", "pw") : "pw";
function showForm(id, focus) {
  AUTH_FORMS.forEach((f) => $("#" + f).hidden = f !== id);
  $("#loginErr").textContent = "";
  ["#pwErr", "#suErr", "#fgErr", "#rsErr"].forEach((s) => {
    const e = $(s);
    if (e) e.textContent = "";
  });
  const tab = { pwForm: "pw", suForm: "su", numForm: "wa", codeForm: "wa" }[id];
  $("#authTabs").hidden = !tab;
  $$("#authTabs button").forEach((b) => {
    const on = b.dataset.v === tab;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on);
    b.tabIndex = on ? 0 : -1;
  });
  if (focus) setTimeout(() => {
    var _a2;
    const ae = document.activeElement;
    if (ae && ae.id !== focus && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    (_a2 = $("#" + focus)) == null ? void 0 : _a2.focus();
  }, 200);
}
function setTab(v, focus = true) {
  authTab = v;
  store.set("authTab", v);
  showForm({ pw: "pwForm", su: "suForm", wa: "numForm" }[v], focus ? { pw: "pwId", su: "suName", wa: "num" }[v] : null);
}
$$("#authTabs button").forEach((b) => b.onclick = () => setTab(b.dataset.v));
$("#authTabs").addEventListener("keydown", (e) => {
  if (!/Arrow(Left|Right)/.test(e.key)) return;
  const v = ["pw", "su", "wa"], i = v.indexOf(authTab);
  setTab(v[(i + (e.key === "ArrowRight" ? 1 : 2)) % 3], false);
  $("#tab-" + authTab).focus();
});
$$(".eye").forEach((b) => b.onclick = () => {
  const i = b.parentElement.querySelector("input");
  const show = i.type === "password";
  i.type = show ? "text" : "password";
  b.setAttribute("aria-pressed", show);
});
function showLogin() {
  $("#main").hidden = true;
  $("#login").hidden = false;
  document.body.classList.add("auth-open");
  {
    const te = $("#toast");
    if (te) te.classList.remove("show");
    const ub = $("#updBanner");
    if (ub) ub.hidden = true;
  }
  $("#bubble").hidden = true;
  $("#bubblePanel").hidden = true;
  setTab(authTab, false);
  vaStop();
  setTimeout(() => {
    const ae = document.activeElement;
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    $({ pw: "#pwId", su: "#suName", wa: "#num" }[authTab]).focus();
  }, 300);
  netCheck();
}
const whoAmI = () => {
  var _a2;
  return S.number ? "+" + S.number : ((_a2 = S.acct) == null ? void 0 : _a2.email) || "";
};
const normId = (v) => {
  v = v.trim();
  return v.includes("@") ? v.toLowerCase() : v.replace(/[^\d+]/g, "");
};
function setSession(d) {
  var _a2, _b2;
  if (activeServerId() === "primary") {
    S.token = d.token;
    store.set("token", S.token);
  } else saveTokenForActive(d.token);
  S.number = d.number || S.number || "";
  S.acct = d.account || S.acct || null;
  S.pubid = d.pubid || ((_a2 = d.account) == null ? void 0 : _a2.pubid) || S.pubid || "";
  store.set("pubid", S.pubid);
  S.waPhone = d.wa_phone || ((_b2 = d.account) == null ? void 0 : _b2.wa_phone) || S.waPhone || "";
  store.set("waPhone", S.waPhone);
  if (activeServerId() === "primary") {
    store.set("sessAt", Date.now());
    store.set("sessRefreshAt", Date.now());
  }
  try {
    navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {
    });
  } catch {
  }
  S.admin = false;
  adminCheckState = "unknown";
  store.set("number", S.number);
  store.set("acct", S.acct);
  store.set("admin", false);
  applyAdmin();
  loadServers();
}
function showAuthErr(msg) {
  $("#loginErr").textContent = msg;
  for (const [f, s] of [["pwForm", "#pwErr"], ["suForm", "#suErr"], ["fgForm", "#fgErr"], ["rsForm", "#rsErr"]]) {
    const e = $(s);
    if (e && !$("#" + f).hidden) {
      e.textContent = msg;
      e.scrollIntoView({ block: "center" });
    }
  }
}
async function authCall(btn, path, json, onOk) {
  if (btn.disabled) return null;
  showAuthErr("");
  btn.disabled = true;
  try {
    const d = await api(path, { method: "POST", json });
    if (!d.ok) {
      const msg = (d.error || t("netErr")) + (d.tries_left > 0 && d.tries_left < 5 ? t("triesLeft", d.tries_left) : "");
      showAuthErr(msg);
      if (S.vf) speak(msg);
      return d;
    }
    await onOk(d);
    return d;
  } catch (e) {
    showAuthErr(e.message === "net" ? errText(e) : t("netErr"));
  } finally {
    btn.disabled = false;
  }
}
function submitPwLogin() {
  if ($("#pwBtn").disabled) return;
  const id = normId($("#pwId").value), pw = $("#pwPass").value;
  if (!id) {
    showAuthErr(t("needId"));
    return $("#pwId").focus();
  }
  if (!pw) {
    showAuthErr(t("needPw"));
    return $("#pwPass").focus();
  }
  authCall($("#pwBtn"), "auth/login", { id, password: pw }, (d) => {
    $("#pwPass").value = "";
    setSession(d);
    enter();
  });
}
$("#pwForm").onsubmit = (e) => {
  e.preventDefault();
  submitPwLogin();
};
$("#pwBtn").onclick = (e) => {
  e.preventDefault();
  submitPwLogin();
};
$("#suForm").onsubmit = (e) => {
  e.preventDefault();
  const json = { name: $("#suName").value.trim(), email: $("#suEmail").value.trim(), phone: $("#suPhone").value.replace(/[^\d+]/g, ""), password: $("#suPass").value };
  authCall($("#suBtn"), "auth/signup", json, (d) => {
    $("#suPass").value = "";
    setSession(d);
    if (d.phone_status === "sent" || d.phone_status === "cooldown") {
      $("#pvSent").textContent = t("pvSentTo", "+" + d.account.phone_pending);
      showForm("pvForm", "pvCode");
      return;
    }
    enter();
    if (d.phone_msg) setTimeout(() => sheet(d.phone_msg), 400);
  }).then((d) => {
    var _a2;
    if (d && !d.ok && d.field) (_a2 = $("#su" + d.field[0].toUpperCase() + d.field.slice(1))) == null ? void 0 : _a2.focus();
  });
};
$("#forgotBtn").onclick = () => {
  $("#fgId").value = $("#pwId").value;
  showForm("fgForm", "fgId");
};
$$("[data-back]").forEach((b) => b.onclick = () => setTab("pw"));
$("#fgForm").onsubmit = async (e) => {
  e.preventDefault();
  const id = normId($("#fgId").value);
  const fe = $("#fgErr");
  if (!id) {
    if (fe) fe.textContent = t("needId");
    $("#loginErr").textContent = t("needId");
    return $("#fgId").focus();
  }
  const btn = $("#fgBtn");
  btn.disabled = true;
  if (fe) fe.textContent = "";
  $("#loginErr").textContent = "";
  $("#fgWaBtn").hidden = true;
  const fail = (m) => {
    if (fe) {
      fe.textContent = m;
      fe.scrollIntoView({ block: "nearest" });
    }
    $("#loginErr").textContent = m;
    if (S.vf) speak(m);
  };
  const openReset = (d) => {
    S.resetId = id;
    S.resetMode = d.channel === "email" ? "email" : "wa";
    $("#rsSent").textContent = S.resetMode === "email" ? t("rsSentEmail", d.to || "") : t("rsSentTo", d.to || "");
    showForm("rsForm", "rsCode");
  };
  try {
    const d = await api("auth/forgot", { method: "POST", json: { id } });
    if (d.ok) {
      openReset(d);
      return;
    }
    if (d.email_failed && d.wa_available) {
      fail(d.error || t("netErr"));
      $("#fgWaBtn").hidden = false;
      return;
    }
    fail(d.no_channel ? t("fgNoChannel") : d.error || t("netErr"));
  } catch (err) {
    fail(err.message === "net" ? errTitle(err) : t("netErr"));
  } finally {
    btn.disabled = false;
  }
};
$("#fgWaBtn").onclick = async () => {
  const id = normId($("#fgId").value);
  const fe = $("#fgErr");
  const btn = $("#fgWaBtn");
  btn.disabled = true;
  try {
    const d = await api("auth/forgot", { method: "POST", json: { id, channel: "wa" } });
    if (d.ok) {
      S.resetId = id;
      S.resetMode = "wa";
      $("#rsSent").textContent = t("rsSentTo", d.to || "");
      showForm("rsForm", "rsCode");
      return;
    }
    if (fe) fe.textContent = d.error || t("netErr");
  } catch (err) {
    if (fe) fe.textContent = err.message === "net" ? errTitle(err) : t("netErr");
  } finally {
    btn.disabled = false;
  }
};
$("#rsForm").onsubmit = (e) => {
  e.preventDefault();
  authCall($("#rsBtn"), S.resetMode === "email" ? "auth/reset-email" : "auth/reset", { id: S.resetId, channel: S.resetMode, code: $("#rsCode").value, password: $("#rsPass").value }, (d) => {
    $("#rsPass").value = "";
    $("#rsCode").value = "";
    setSession(d);
    enter();
  });
};
$("#pvForm").onsubmit = (e) => {
  e.preventDefault();
  authCall($("#pvBtn"), "account/phone/verify", { code: $("#pvCode").value }, (d) => {
    S.number = d.phone;
    store.set("number", S.number);
    toast(t("phoneLinked"), true);
    enter();
  });
};
$("#pvSkip").onclick = () => enter();
["#pvCode", "#rsCode", "#lvCode"].forEach((sel) => $(sel).addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
}));
$("#numForm").onsubmit = async (e) => {
  e.preventDefault();
  const n = $("#num").value.replace(/\D/g, "");
  if (n.length !== 10) {
    $("#loginErr").textContent = t("need10");
    return;
  }
  $("#numBtn").disabled = true;
  $("#loginErr").textContent = "";
  try {
    const d = await api("login/start", { method: "POST", json: { number: n } });
    if (!d.ok) {
      $("#loginErr").textContent = d.error || t("netErr");
      return;
    }
    S.pendingNum = "91" + n;
    $("#codeSent").textContent = d.sent === false ? t("waitCode") : t("codeSentTo", "91" + n);
    showForm("codeForm", "code");
  } catch (e2) {
    $("#loginErr").textContent = e2.message === "net" ? errText(e2) : t("netErr");
  } finally {
    $("#numBtn").disabled = false;
  }
};
$("#code").oninput = (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
  if (e.target.value.length === 6) $("#codeForm").requestSubmit();
};
$("#codeForm").onsubmit = async (e) => {
  e.preventDefault();
  $("#codeBtn").disabled = true;
  $("#loginErr").textContent = "";
  try {
    const d = await api("login/verify", { method: "POST", json: { number: S.pendingNum, code: $("#code").value } });
    if (!d.ok) {
      $("#loginErr").textContent = d.error || t("netErr");
      $("#code").value = "";
      return;
    }
    S.acct = null;
    setSession(d);
    enter();
  } catch (e2) {
    $("#loginErr").textContent = e2.message === "net" ? errText(e2) : t("netErr");
  } finally {
    $("#codeBtn").disabled = false;
  }
};
$("#changeNum").onclick = () => setTab("wa");
function logout(silent) {
  const tok = S.token;
  try {
    S.token = "";
    S.number = "";
    S.waPhone = "";
    S.acct = null;
    S.admin = false;
    ["token", "number", "waPhone", "acct", "admin", "tok", "chat", "sessAt", "sessRefreshAt", "pubid"].forEach((k) => {
      try {
        store.del(k);
      } catch {
      }
    });
    try {
      localStorage.removeItem("dv_toks");
    } catch {
    }
    try {
      apiCache.clear();
    } catch {
    }
    try {
      $("#msgs").innerHTML = "";
    } catch {
    }
    try {
      closeDrawer();
    } catch {
    }
  } finally {
    showLogin();
  }
  if (!silent && tok) {
    try {
      api("logout", { method: "POST", json: {}, primary: true, token: tok }).catch(() => {
      });
    } catch {
    }
  }
}
document.addEventListener("click", (e) => {
  if (e.target.closest && e.target.closest("#profLogout,#drawerLogout,#logout")) {
    e.preventDefault();
    logout(false);
  }
}, true);
const ROUTES = ["home", "chat", "voice", "connect", "setup", "plan", "download", "settings", "profile", "history", "memory", "admin"];
let cur = "";
function openDrawer() {
  $("#drawer").classList.add("open");
  $("#drawer").inert = false;
  $("#drawerBg").hidden = false;
  document.body.classList.add("drawer-open");
  $("#menuBtn").setAttribute("aria-expanded", "true");
  $("#menuBtn").setAttribute("aria-label", t("closeMenu"));
  refreshMe();
  setTimeout(() => {
    var _a2, _b2;
    return ((_a2 = $("#drawer a[aria-current=page]")) == null ? void 0 : _a2.focus()) || ((_b2 = $("#drawer a")) == null ? void 0 : _b2.focus());
  }, 60);
}
function closeDrawer(focusBack) {
  $("#drawer").classList.remove("open");
  $("#drawer").inert = true;
  $("#drawerBg").hidden = true;
  document.body.classList.remove("drawer-open");
  $("#menuBtn").setAttribute("aria-expanded", "false");
  $("#menuBtn").setAttribute("aria-label", t("openMenu"));
  if (focusBack) $("#menuBtn").focus();
}
$("#menuBtn").onclick = () => $("#drawer").classList.contains("open") ? closeDrawer(true) : openDrawer();
$("#drawerBg").onclick = () => closeDrawer(true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!$("#sheet").hidden) $("#sheet").hidden = true;
    else if ($("#drawer").classList.contains("open")) closeDrawer(true);
  }
});
$("#drawer").addEventListener("click", (e) => {
  if (e.target.closest("a")) closeDrawer();
});
$("#drawerLogout").onclick = () => logout(false);
function setTitle(name) {
  const s = $("#s-" + name);
  $("#screen-title").textContent = t(s.dataset.title);
  document.title = `${t(s.dataset.title)} \xB7 Julie`;
}
function route() {
  if ($("#main").hidden) return;
  let name = (location.hash.match(/^#\/(\w+)/) || [])[1];
  if (name === "create") name = "chat";
  if (!ROUTES.includes(name)) name = "home";
  if (CHAT_ONLY) name = "chat";
  const first = !cur;
  if (name === cur) return;
  cur = name;
  document.body.dataset.screen = name;
  $$("#screens .screen").forEach((s) => s.classList.toggle("active", s.id === "s-" + name));
  {
    syncBubble();
    renderTabCount();
  }
  $$("#drawer a[data-r], #tabbar a[data-r]").forEach((a) => a.dataset.r === name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  name === "profile" ? $("#avatarBtn").setAttribute("aria-current", "page") : $("#avatarBtn").removeAttribute("aria-current");
  setTitle(name);
  if (!first) {
    $("#screen-title").focus({ preventScroll: true });
  }
  announce(t("screen", t($("#s-" + name).dataset.title)));
  if (S.vf && !first && VA.state !== "speak") speak(t("screen", t($("#s-" + name).dataset.title)));
  if (name === "connect" || name === "settings") loadConnect();
  if (name === "settings" || name === "setup") refreshDnsRows();
  if (name === "home") loadStatus();
  if (name === "profile") {
    renderProfile();
    loadPlan();
    loadConnect();
  }
  if (name === "memory") loadMemory();
  if (name === "setup") {
    loadModel();
    loadKeys();
    loadModelHealth();
    loadKaggle();
    loadConnect();
    loadSetupState();
    loadServers();
  }
  if (name === "history") loadVideos();
  if (name === "plan" || name === "home") loadPlan();
  if (S.token) loadNotifications();
  if (name === "admin") enterAdmin();
  if (name === "download") renderDownload();
  if (name === "voice") warmVoices();
  if (name === "chat") {
    scrollDown();
    pollSetup();
  }
}
window.addEventListener("hashchange", route);
const go = (name) => {
  location.hash = "#/" + name;
};
const srLang = () => S.lang === "hi" || S.lang === "hi-Latn" ? "hi-IN" : S.lang === "en" ? "en-IN" : "te-IN";
const TE_WORDS = new Set("cheyyi cheyu cheppu ivvu undhi undi ledhu ledu naaku neeku nenu nuvvu meeru avthundi avuthundi chestha chesthunna sare avunu kaadhu kadhu enti enduku ela ikkada akkada ippudu tarvatha tarwatha kuda ante kaani kani kosam gurinchi ayyindi ayindi vachindi vastundi pothundi chudu vintunna matladu pampu adugu telusu thelusu ardham baaga chaala chala konchem malli inkenti vellu undha leda avvaledu avvaledhu cheyyandi ivvandi chudandi".split(" "));
const TE_STRONG = new Set("cheyyi cheyu cheppu undhi ledhu naaku avthundi sare avunu avvaledu avvaledhu vintunna".split(" "));
const HI_WORDS = new Set("hai nahi karo kya mujhe tum aap chahiye raha rahi hoga bolo suno dekho kaise kahan kab kyun mera bahut thoda phir abhi theek accha samajh batao karna hota hoti sakte sakta karta karti".split(" "));
function detectReplyLang(text, appLang) {
  const t2 = String(text || "");
  if (/[\u0C00-\u0C7F]/.test(t2)) return "te";
  if (/[\u0900-\u097F]/.test(t2)) return "hi";
  const words = t2.toLowerCase().match(/[a-z]+/g) || [];
  let te = 0, hi = 0;
  for (const w of words) {
    if (TE_WORDS.has(w)) te += TE_STRONG.has(w) ? 2 : 1;
    if (HI_WORDS.has(w)) hi += 1;
  }
  if (te >= 2 && te >= hi) return "te";
  if (te >= 1 && hi === 0 && words.some((w) => TE_STRONG.has(w))) return "te";
  if (hi >= 2 && hi > te) return "hi";
  if (words.length <= 2) return appLang === "hi" || appLang === "hi-Latn" ? "hi" : appLang === "te" ? "te" : "en";
  return "en";
}
function ttsWantFor(lang) {
  return lang === "te" ? ["te-IN", "hi-IN", "en-IN", "en-US"] : lang === "hi" ? ["hi-IN", "en-IN", "en-US"] : ["en-IN", "en-GB", "en-US", "hi-IN"];
}
function srErrorKey(err) {
  switch (String(err || "")) {
    case "not-allowed":
    case "service-not-allowed":
      return "micDenied";
    case "network":
      return "vErrNet";
    case "no-speech":
      return "vErrNoSpeech";
    case "audio-capture":
      return "vErrMic";
    case "language-not-supported":
      return "vErrLang";
    case "aborted":
      return null;
    // our own stop — never an error to show
    default:
      return "vErrGeneric";
  }
}
function extractTranscript(results, from) {
  let fin = "", interim = "";
  for (let i = from || 0; i < (results ? results.length : 0); i++) {
    const r = results[i], txt = r && r[0] ? String(r[0].transcript || "") : "";
    if (r && r.isFinal) fin += txt;
    else interim = txt;
  }
  return { final: fin.trim(), interim: interim.trim() };
}
function chunkSpeech(text, max) {
  const limit = max || 180, parts = String(text || "").split(/(?<=[.!?।\n])\s+/).filter((x) => x.trim());
  const out = [];
  let cur2 = "";
  for (const p of parts) {
    if (p.length > limit) {
      if (cur2) {
        out.push(cur2);
        cur2 = "";
      }
      for (let i = 0; i < p.length; i += limit) out.push(p.slice(i, i + limit));
      continue;
    }
    if ((cur2 + " " + p).trim().length > limit) {
      out.push(cur2);
      cur2 = p;
    } else cur2 = (cur2 + " " + p).trim();
  }
  if (cur2) out.push(cur2);
  return out.length ? out : [String(text || "")];
}
async function speakSystem(clean, pick) {
  if (!("speechSynthesis" in window)) {
    speak.last = { engine: "none", label: "" };
    announceVoiceFail("voiceNoVoice");
    return false;
  }
  const list = await waitVoices();
  if (!list.length) {
    speak.last = { engine: "none", label: "" };
    announceVoiceFail("voiceNoVoice");
    return false;
  }
  const want = ttsWantFor(detectReplyLang(clean, S.lang));
  let v = pickSystemVoice(list, pick, want);
  if (!v) v = list.find((x) => String(x.lang || "").replace("_", "-").split("-")[0] === want[0].split("-")[0]) || list[0];
  speak.last = { engine: "system", label: v.name + " (" + v.lang + ")" };
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    try {
      speechSynthesis.cancel();
    } catch {
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  for (const chunk of chunkSpeech(clean)) {
    const ok = await new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(chunk);
      u.voice = v;
      u.lang = v.lang;
      u.rate = pick && pick.rate || 1;
      u.pitch = pick && pick.pitch || 1;
      let done = false;
      const fin = (o) => {
        if (!done) {
          done = true;
          resolve(o);
        }
      };
      u.onend = () => fin(true);
      u.onerror = () => fin(false);
      setTimeout(() => fin(false), Math.min(6e4, 4e3 + chunk.length * 150));
      try {
        speechSynthesis.speak(u);
      } catch {
        fin(false);
      }
    });
    if (!ok) return false;
  }
  return true;
}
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
  { id: "m-elder-pedda", engine: "kokoro", kokoro: "bm_lewis", kokoroHi: "hm_psi", name: "Pedda Nanna", gender: "M", age: "elder", pitch: 0.8, rate: 0.9, kokoroPitch: 0.92 }
];
const voiceById = (id) => VOICES.find((v) => v.id === id) || VOICES.find((v) => v.id === "house-julie");
const SYS_FEMALE_NAMES = ["heera", "veena", "neerja", "swara", "kalpana", "zira", "samantha", "aria", "jenny", "ava", "shruti", "pallavi", "ananya", "priya", "kavya", "aditi", "sara", "sarah", "emma", "zira"];
const SYS_MALE_NAMES = ["ravi", "prabhat", "madhur", "mohan", "christopher", "eric", "guy", "david", "daniel", "alex", "fred", "rishi", "andrew", "brian", "valluvar", "george", "ryan", "thomas"];
function systemVoiceGender(name) {
  const n = " " + String(name || "").toLowerCase().replace(/[^a-z]+/g, " ").trim() + " ";
  if (/\b(female|woman|girl)\b/.test(n)) return "F";
  if (/\b(male|man|boy)\b/.test(n)) return "M";
  if (n.includes(" google us english ")) return "F";
  if (SYS_FEMALE_NAMES.some((x) => n.includes(" " + x + " "))) return "F";
  if (SYS_MALE_NAMES.some((x) => n.includes(" " + x + " "))) return "M";
  return "";
}
function pickSystemVoice(list, pick, want) {
  const gender = pick && pick.gender === "M" ? "M" : "F";
  const norm = (v) => String(v.lang || "").replace("_", "-");
  const spread = (pool) => {
    const group = VOICES.filter((v) => v.gender === gender);
    const gi = Math.max(0, group.findIndex((v) => pick && v.id === pick.id));
    return pool[gi % pool.length];
  };
  for (const l of want) {
    const c = list.filter((x) => norm(x) === l);
    if (!c.length) continue;
    const same = c.filter((x) => systemVoiceGender(x.name) === gender);
    if (same.length) return spread(same);
    const unknown = c.filter((x) => !systemVoiceGender(x.name));
    if (unknown.length) return spread(unknown);
  }
  for (const l of want) {
    const base = l.split("-")[0];
    const c = list.filter((x) => norm(x).split("-")[0] === base);
    if (!c.length) continue;
    const same = c.filter((x) => systemVoiceGender(x.name) === gender);
    if (same.length) return spread(same);
    const unknown = c.filter((x) => !systemVoiceGender(x.name));
    if (unknown.length) return spread(unknown);
  }
  return null;
}
const LECTURE_VOICE_SETTINGS = { phrasePauseMs: 340, sentencePauseMs: 520, stepPauseMs: 650, rate: 0.97, emphasisRate: 0.94, emphasisPitch: 1.02 };
function lecturerPick(pick) {
  const p = pick || voiceById(S.voiceId);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  return { ...p, rate: clamp((p.rate || 1) * LECTURE_VOICE_SETTINGS.rate, 0.82, 1.05), pitch: clamp(p.pitch || 1, 0.85, 1.15), kokoroPitch: clamp(p.kokoroPitch || 1, 0.9, 1.1) };
}
const ageLabel = (a) => t({ child: "vChild", teen: "vTeen", adult: "vAdult", elder: "vElder" }[a]);
function showVoiceName() {
  $$(".voiceName").forEach((e) => e.textContent = voiceById(S.voiceId).name);
}
function voiceStatusText() {
  if (voiceById(S.voiceId).engine === "house") return t("voiceHouseNote");
  const st = typeof kokoroStatus === "function" ? kokoroStatus() : { state: "unknown" };
  if (st.state === "ready") return t("voiceReady");
  if (st.state === "failed") return t("voiceLoadFail");
  if (st.state === "loading") return t("voiceLoading") + (st.progress ? " " + st.progress + "%" : "");
  return t("voiceLoading");
}
function renderVoiceList() {
  const el = $("#voiceList");
  if (!el) return;
  const group = (g) => `<h3 class="h3">${g === "F" ? t("vFemale") : t("vMale")}</h3>` + VOICES.filter((v) => v.gender === g).map((v) => `<div class="row voice-row"><button class="btn voice-btn" data-vid="${v.id}"><span class="voice-label">${v.name} \xB7 <span class="muted small">${ageLabel(v.age)}</span>${S.voiceId === v.id ? " \u2713" : ""}</span>${v.engine === "house" ? `<span class="voice-house">Default</span>` : ""}</button><button class="btn secondary voice-sample" data-play="${v.id}" aria-label="Sample">\u25B6</button></div>`).join("");
  const kst = typeof kokoroStatus === "function" ? kokoroStatus() : { state: "unknown" };
  el.innerHTML = `<p class="muted small voice-note" id="voiceStatus">${voiceStatusText()}</p>` + // v37: when Kokoro failed, say so and offer a retry — the old list just
  // sat there while every sample silently played the one phone voice.
  // v39: append the REAL reason (kokoroStatus().short) so a failure is
  // diagnosable instead of the generic "check your internet".
  (kst.state === "failed" ? `<button class="btn secondary" id="voiceRetry" type="button">${esc(t("voiceRetry"))}</button><p class="muted small voice-note">${esc(t("voiceRetryNote"))}${kst.short ? " " + esc(kst.short) + "." : ""}</p>` : "") + group("F") + group("M");
  const retry = $("#voiceRetry");
  if (retry) retry.onclick = () => {
    if (typeof kokoroRetry === "function") kokoroRetry();
    retry.disabled = true;
    retry.textContent = t("voiceLoading");
    warmVoices();
    renderVoiceList();
  };
  refreshVoiceStatus();
}
function refreshVoiceStatus() {
  const st = $("#voiceStatus");
  if (!st || $("#voiceList").hidden) return;
  st.textContent = voiceStatusText();
  if (typeof kokoroStatus === "function" && kokoroStatus().state === "loading") {
    clearTimeout(refreshVoiceStatus._t);
    refreshVoiceStatus._t = setTimeout(refreshVoiceStatus, 3e3);
  }
}
let voices = [];
const loadVoices = () => voices = (typeof speechSynthesis !== "undefined" && speechSynthesis && typeof speechSynthesis.getVoices === "function" ? speechSynthesis.getVoices() : []) || [];
if ("speechSynthesis" in window) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}
function waitVoices(ms = 2e3) {
  return new Promise((res) => {
    if (!("speechSynthesis" in window)) return res([]);
    if (typeof speechSynthesis.getVoices === "function" && speechSynthesis.getVoices().length) {
      loadVoices();
      return res(voices);
    }
    let done = false;
    const fin = () => {
      if (!done) {
        done = true;
        loadVoices();
        res(voices);
      }
    };
    const prev = speechSynthesis.onvoiceschanged;
    speechSynthesis.onvoiceschanged = () => {
      loadVoices();
      if (prev) prev();
      fin();
    };
    setTimeout(fin, ms);
  });
}
function toastPlain(msg) {
  const e = $("#toast");
  if (!e || authOpen()) return;
  e.textContent = msg;
  e.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => e.classList.remove("show"), 4e3);
}
function chatVoiceText(key) {
  const users = $$("#msgs .msg.user");
  const last = users.length ? String(users[users.length - 1].dataset.text || "") : "";
  const te = /\b(cheyu|cheyyi|ivvu|ayindha|naaku|undhi|ledhu|avvaledhu|cheppu)\b/i.test(last);
  return te && I18N.te && I18N.te[key] ? I18N.te[key] : t(key);
}
let _voiceFailToastAt = 0;
function announceVoiceFail(key) {
  var _a2;
  if (!((_a2 = $("#login")) == null ? void 0 : _a2.hidden)) return;
  const now = Date.now();
  if (now - _voiceFailToastAt < 3e4) return;
  _voiceFailToastAt = now;
  if (cur === "chat") bubble("bot", chatVoiceText(key));
  else toastPlain(t(key));
  const st = $("#voiceStatus");
  if (st) st.textContent = t(key);
}
let sampleAudio = null;
function playAudioFile(url) {
  try {
    if (sampleAudio) {
      try {
        sampleAudio.pause();
      } catch {
      }
    }
    const a = new Audio(url);
    sampleAudio = a;
    const p = a.play();
    return new Promise((resolve) => {
      let started = false;
      a.onplaying = () => {
        started = true;
      };
      a.onended = () => resolve(true);
      a.onerror = () => resolve(false);
      if (p && p.catch) p.catch(() => resolve(false));
      setTimeout(() => {
        if (!started && a.readyState < 2) resolve(false);
      }, 5e3);
    });
  } catch {
    return Promise.resolve(false);
  }
}
function playHouseSample() {
  return playAudioFile("house-sample-en.mp3");
}
function playVoiceSample(id) {
  return playAudioFile("voice-sample-" + id + ".mp3");
}
function speak(text, ov, opts) {
  return new Promise(async (res) => {
    const fin = (ok) => res(!!ok);
    const clean = String(text || "").replace(/https?:\/\/\S+/g, "").replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, "").replace(/[✓•…]/g, " ").trim();
    if (!clean) return fin(true);
    const pick = ov || voiceById(S.voiceId);
    if (!(opts && opts.preview)) {
      const okL = await speakSystem(clean, pick);
      return fin(okL);
    }
    if (pick.engine === "house") {
      try {
        const r = await api("voice/speak", { method: "POST", json: { text: clean, voice: "house" } });
        if (r && r.ok && r.job) {
          try {
            setVState("making");
          } catch {
          }
          const deadline = Date.now() + 3e5;
          while (Date.now() < deadline) {
            await new Promise((r2) => setTimeout(r2, 4e3));
            const st = await api("voice/status?job=" + encodeURIComponent(r.job)).catch(() => null);
            if (st && st.state === "done") {
              const au = await api("voice/audio?job=" + encodeURIComponent(r.job)).catch(() => null);
              if (au && au.audio) {
                const a = new Audio("data:audio/mpeg;base64," + au.audio);
                await new Promise((resolve, reject) => {
                  a.onended = resolve;
                  a.onerror = reject;
                  a.play().catch(reject);
                });
                speak.last = { engine: "house", label: pick.name };
                return fin(true);
              }
              break;
            }
            if (st && st.state === "failed") break;
          }
        }
        throw new Error(r && r.error || "house_unavailable");
      } catch (e) {
        speak.last = { engine: "house-down", label: "" };
        announceVoiceFail("voiceHouseDown");
        return fin(false);
      }
    }
    const waitMs = opts && opts.waitMs || 25e3;
    const setLast = (engine, label) => {
      speak.last = { engine, label: label || "" };
    };
    if (pick.engine === "kokoro" && typeof kokoroPlay === "function") {
      try {
        await Promise.race([kokoroPlay(clean, pick), new Promise((_, rej) => setTimeout(() => rej(new Error("kokoro timeout")), waitMs))]);
        setLast("kokoro", pick.name + " \xB7 " + (typeof kokoroVoiceFor === "function" ? kokoroVoiceFor(pick, clean) : pick.kokoro || ""));
        return fin(true);
      } catch (e) {
        announceVoiceFail("voiceLoadFail");
      }
    } else if (pick.engine === "kokoro") {
      announceVoiceFail("voiceLoadFail");
    }
    if (!("speechSynthesis" in window)) {
      setLast("none");
      announceVoiceFail("voiceNoVoice");
      return fin(false);
    }
    const list = await waitVoices();
    const want = ttsWantFor(detectReplyLang(clean, S.lang));
    if (!list.length) {
      setLast("none");
      announceVoiceFail("voiceNoVoice");
      return fin(false);
    }
    const u = new SpeechSynthesisUtterance(clean);
    let v = pickSystemVoice(list, pick, want);
    if (!v) v = list[0];
    u.voice = v;
    u.lang = v.lang;
    setLast("system", v.name + " (" + v.lang + ")");
    u.rate = pick.rate;
    u.pitch = pick.pitch;
    let done = false;
    const done1 = (ok) => {
      if (!done) {
        done = true;
        fin(ok);
      }
    };
    u.onend = () => done1(true);
    u.onerror = () => done1(false);
    setTimeout(() => done1(false), Math.min(3e4, 1500 + clean.length * 90));
    if (speechSynthesis.speaking || speechSynthesis.pending) {
      try {
        speechSynthesis.cancel();
      } catch {
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    try {
      speechSynthesis.speak(u);
    } catch {
      done1(false);
    }
  });
}
speak.last = { engine: "none", label: "" };
function warmVoices() {
  var _a2;
  if (voiceById(S.voiceId).engine !== "kokoro" && ((_a2 = $("#voiceList")) == null ? void 0 : _a2.hidden) !== false) return;
  if (typeof kokoroWarm === "function") {
    kokoroWarm().then(() => {
      const st = $("#voiceStatus");
      if (st && !$("#voiceList").hidden) renderVoiceList();
    }).catch(() => {
    }).catch(() => {
      const st = $("#voiceStatus");
      if (st && !$("#voiceList").hidden) renderVoiceList();
    });
  }
}
const voiceListEl = () => $("#voiceList");
$("#voiceRow") && ($("#voiceRow").onclick = () => {
  const el = voiceListEl();
  if (!el) return;
  el.hidden = !el.hidden;
  renderVoiceList();
  if (!el.hidden) warmVoices();
});
voiceListEl() && voiceListEl().addEventListener("click", async (e) => {
  const play = e.target.closest("[data-play]");
  if (play) {
    const label = play.textContent;
    play.textContent = "\u23F8";
    play.disabled = true;
    if (voiceById(play.dataset.play).engine === "house") {
      const okH = await playHouseSample();
      play.textContent = label;
      play.disabled = false;
      speak.last = { engine: okH ? "house" : "none", label: "" };
      if (!okH) announceVoiceFail("voiceHouseDown");
      return;
    }
    const okS = await playVoiceSample(play.dataset.play);
    if (okS) {
      play.textContent = label;
      play.disabled = false;
      speak.last = { engine: "sample", label: voiceById(play.dataset.play).name };
      return;
    }
    const ok = await speak(t("voiceSample"), voiceById(play.dataset.play), { waitMs: 12e4, preview: true });
    play.textContent = label;
    play.disabled = false;
    const last = speak.last || {};
    if (!ok) toast(t(last.engine === "none" ? "voiceNoVoice" : "voiceLoadFail"), true);
    else if (last.engine === "system") toast(t("voicePlayedSystem", last.label || ""), true);
    return;
  }
  const sel = e.target.closest("[data-vid]");
  if (sel) {
    S.voiceId = sel.dataset.vid;
    store.set("voiceId", S.voiceId);
    showVoiceName();
    renderVoiceList();
    if (voiceById(S.voiceId).engine === "house") {
      const okH = await playHouseSample();
      if (!okH) announceVoiceFail("voiceHouseDown");
      return;
    }
    const okSv = await playVoiceSample(S.voiceId);
    if (okSv) {
      speak.last = { engine: "sample", label: voiceById(S.voiceId).name };
      return;
    }
    const ok = await speak(t("voiceSample"), void 0, { waitMs: 12e4, preview: true });
    const last = speak.last || {};
    if (!ok) toast(t(last.engine === "none" ? "voiceNoVoice" : "voiceLoadFail"), true);
    else if (last.engine === "system") toast(t("voicePlayedSystem", last.label || ""), true);
  }
});
function chime(up = true) {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    chime.c = chime.c || new C();
    const c = chime.c;
    const n = c.currentTime;
    [[up ? 660 : 880, 0], [up ? 990 : 590, 0.11]].forEach(([f, d]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, n + d);
      g.gain.linearRampToValueAtTime(0.18, n + d + 0.02);
      g.gain.exponentialRampToValueAtTime(1e-3, n + d + 0.22);
      o.connect(g).connect(c.destination);
      o.start(n + d);
      o.stop(n + d + 0.25);
    });
  } catch {
  }
}
const contacts = () => store.get("contacts", {});
function findContact(name) {
  if (!name) return "";
  const c = contacts();
  const k = name.toLowerCase().trim();
  if (c[k]) return c[k];
  const hit = Object.keys(c).find((x) => x.includes(k) || k.includes(x));
  return hit ? c[hit] : "";
}
function saveContact(name, num) {
  const c = contacts();
  c[name.toLowerCase().trim()] = num;
  store.set("contacts", c);
}
function normNum(s) {
  const d = String(s || "").replace(/\D/g, "");
  if (d.length < 7) return "";
  return d.length === 10 ? "91" + d : d;
}
function localCommand(text) {
  let m = text.match(/^(?:save|సేవ్)\s+(.+?)\s+(?:number\s+|నంబర్\s+)?(\+?[\d\s-]{10,})\s*(?:save\s*(?:cheyyi|chey)?)?$/i) || text.match(/^(.+?)\s+number\s+(\+?[\d\s-]{10,})\s+save\s*(?:cheyyi|chey)?$/i);
  if (m) {
    const n = normNum(m[2]);
    if (n) {
      saveContact(m[1], n);
      return { reply: t("saved", m[1], n) };
    }
  }
  if (pendingContact && /\d{10}/.test(text.replace(/\D/g, ""))) {
    const n = normNum(text);
    const p = pendingContact;
    pendingContact = null;
    saveContact(p.name, n);
    return { reply: t("saved", p.name, n), action: { ...p.action, number: n } };
  }
  return null;
}
let pendingContact = null;
async function openUrl(url) {
  if (store.get("noauto", false)) return "off";
  if (/^tel:/.test(url)) {
    location.href = url;
    return "navigated";
  }
  if (/^intent:/.test(url)) {
    const p = divyaPlugin();
    if (p && p.openUrl) {
      try {
        const r = await p.openUrl({ url });
        if (r && r.opened) return r.target === "browser" ? "browser" : "app";
        return "blocked";
      } catch {
        return "blocked";
      }
    }
    return openIntent(url);
  }
  let w = null;
  try {
    w = window.open(url, "_blank", "noopener");
  } catch {
  }
  if (w) return "opened";
  return "blocked";
}
function openIntent(url) {
  return new Promise((res) => {
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      document.removeEventListener("visibilitychange", onVis);
      res(r);
    };
    const onVis = () => {
      if (document.hidden) finish("app");
    };
    document.addEventListener("visibilitychange", onVis);
    let w = null;
    try {
      w = window.open(url, "_blank", "noopener");
    } catch {
    }
    if (!w) {
      if (document.hidden) return finish("app");
      setTimeout(() => {
        if (document.hidden) return finish("app");
        location.href = url;
        setTimeout(() => finish("blocked"), 1200);
      }, 1500);
      return;
    }
    const t0 = Date.now();
    const iv = setInterval(() => {
      let closed = false;
      try {
        closed = w.closed;
      } catch {
        closed = true;
      }
      if (closed) {
        clearInterval(iv);
        finish("app");
      } else if (Date.now() - t0 > 1500) {
        clearInterval(iv);
        finish("browser");
      }
    }, 150);
  });
}
function openSay(host, r) {
  return r === "opened" ? t("openedTab", host) : r === "navigated" ? t("openedApp", host) : r === "off" ? t("openOff", host) : t("openBlocked", host);
}
function ytUrl(q) {
  const web = "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
  return isAndroid ? `intent://www.youtube.com/results?search_query=${encodeURIComponent(q)}#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${encodeURIComponent(web)};end` : web;
}
function ytVideoId(u) {
  const m = String(u || "").match(/(?:watch\?v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
}
function ytWatchUrl(vid) {
  const web = "https://www.youtube.com/watch?v=" + vid;
  return isAndroid ? `intent://www.youtube.com/watch?v=${vid}#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${encodeURIComponent(web)};end` : web;
}
function ytAppUrl() {
  const web = "https://www.youtube.com";
  return isAndroid ? `intent://www.youtube.com/#Intent;scheme=https;package=com.google.android.youtube;S.browser_fallback_url=${encodeURIComponent(web)};end` : web;
}
function openYTSay(r) {
  if (r === "app") return t("openYTApp");
  if (r === "browser") return t("ytNoApp");
  if (r === "blocked") return t("openBlocked");
  if (r === "off") return t("openOff");
  return t("ytOpening");
}
function waIntentUrl(num, text) {
  const web = `https://wa.me/${num}?text=${encodeURIComponent(text || "")}`;
  return isAndroid ? `intent://wa.me/${num}?text=${encodeURIComponent(text || "")}#Intent;scheme=https;package=com.whatsapp;S.browser_fallback_url=${encodeURIComponent(web)};end` : web;
}
function openWaSay(r) {
  if (r === "app") return t("waApp");
  if (r === "browser") return t("waNoApp");
  if (r === "blocked") return t("openBlocked");
  if (r === "off") return t("openOff");
  return t("waOpening");
}
function calUrl(at, text) {
  const f = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text, dates: `${f(at)}/${f(at + 15 * 6e4)}`, details: "Julie reminder" });
}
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
    const num = a.number || findContact(a.name);
    const who = a.name || "+" + num;
    if (num) {
      out.buttons.push({ label: t("callBtn", who), href: "tel:+" + num });
      out.auto = () => openUrl("tel:+" + num);
    } else {
      pendingContact = { name: a.name, action: a };
      out.say = t("noNumber", a.name);
      addContactButtons(out, a);
    }
  } else if (a.type === "whatsapp") {
    if (a.sent) {
    } else {
      const num = a.number || findContact(a.name);
      const url = num ? waIntentUrl(num, a.text) : `https://wa.me/?text=${encodeURIComponent(a.text || "")}`;
      out.buttons.push({ label: t("waBtn"), href: url });
      out.auto = async () => {
        const r = await openUrl(url);
        out.say = num ? openWaSay(r) : openSay("WhatsApp", r);
        const p = divyaPlugin();
        if (num && a.text && p && p.phoneControl) {
          try {
            await new Promise((res) => setTimeout(res, 1500));
            await phoneTaskLease("WhatsApp message", ["com.whatsapp"], "user-chat", 100, "main");
            const sr = await phoneCtl("send", "", "user-chat", 100);
            await phoneTaskDone(!!(sr && sr.ok), sr && sr.ok ? t("waSent") : t("waReady"), "user-chat", 100);
            out.say = sr && sr.ok ? t("waSent") : t("waReady");
          } catch {
            out.say = t("waReady");
          }
        } else if (num && a.text) out.say = t("waReady");
      };
      if (!num && a.name) addContactButtons(out, a, true);
    }
  } else if (a.type === "open") {
    const host = new URL(a.url).hostname.replace(/^www\./, "");
    const isYT = /^youtube\.com$/.test(host);
    const href = isYT ? ytAppUrl() : a.url;
    const isSignin = /accounts\.google\.com/.test(a.url) || /\/signin|\/login/.test(a.url);
    out.buttons.push({ label: isSignin ? t("setupOpen") : t("openBtn", host), href });
    out.auto = async () => {
      const r = await openUrl(href);
      out.say = isYT ? openYTSay(r) : openSay(host, r);
    };
  } else if (a.type === "play") {
    const vid = a.videoId || ytVideoId(a.url);
    const u = vid ? ytWatchUrl(vid) : ytUrl(a.query || "");
    out.buttons.push({ label: t("playBtn"), href: u });
    out.auto = async () => {
      const p = divyaPlugin();
      if (p && p.phoneControl) {
        try {
          await phoneTaskLease("YouTube play", ["com.google.android.youtube"], "user-chat", 100, "main");
          const r2 = await phoneCtl("yt_play", JSON.stringify(vid ? { url: u } : { query: a.query || "" }), "user-chat", 100);
          await phoneTaskDone(!!(r2 && r2.ok), r2 && r2.say || "", "user-chat", 100);
          out.say = r2 && r2.ok ? (r2.say || "Video play avuthondi \u2713") + " \u2014 YouTube app lone, .com kaadhu" : r2 && r2.say || t("phoneFail");
          if (!(r2 && r2.ok)) out.blockedKey = "phoneFail";
          return;
        } catch {
          out.blockedKey = "phoneFail";
          out.say = t("phoneFail");
          return;
        }
      }
      const r = await openUrl(u);
      out.say = openYTSay(r);
    };
  } else if (a.type === "reminder") {
    addReminder(a.at, a.text);
    out.buttons.push({ label: t("calBtn"), href: calUrl(a.at, a.text), alt: true });
  } else if (a.type === "phone") {
    out.auto = async () => {
      const p = divyaPlugin();
      if (!p || !p.phoneControl) {
        out.blockedKey = "phoneNeedApp";
        out.say = t("phoneNeedApp");
        return;
      }
      try {
        let r;
        await phoneTaskLease(a.text || "Phone task", [], "user-chat", 100, "main");
        r = await phoneCtl(a.op || "", a.text || "", "user-chat", 100);
        await phoneTaskDone(!!(r && r.ok), r && r.say || "", "user-chat", 100);
        if (r && r.ok) out.say = r.say || t("phoneDone");
        else if (r && r.reason === "not_found" && a.op === "open_app") {
          const url = appFallbackUrl(a.text || "");
          const rr = await openUrl(url);
          out.say = rr === "blocked" ? t("openBlocked") : t("appNoApp", a.text || "");
          out.buttons.push({ label: t("openBtn", new URL(url).hostname.replace(/^www\./, "")), href: url });
        } else if (r && r.reason === "accessibility_off") {
          out.blockedKey = "phoneNeedAccess";
          out.say = t("phoneNeedAccess");
        } else {
          out.blockedKey = "phoneFail";
          out.say = r && r.say || t("phoneFail");
        }
      } catch {
        out.blockedKey = "phoneFail";
        out.say = t("phoneFail");
      }
    };
  } else if (a.type === "phonetask") {
    out.auto = async () => {
      const goal = String(a.goal || "");
      const isYtSearch = /(sea+ch|search|vetuku)/i.test(goal) && !/(instagram|insta|whatsapp)/i.test(goal);
      const plug = divyaPlugin();
      if (isYtSearch && plug && plug.phoneControl) {
        const query = goal.replace(/\b(sea+ch|search|youtube|yt|lo|in|for|cheyu|cheyyi)\b/gi, " ").replace(/['’]s\b/g, "s").replace(/\s+/g, " ").trim();
        if (query) {
          try {
            await phoneTaskLease("YouTube search: " + query, ["com.google.android.youtube"], "user-chat", 100, "main", 12e4, true);
            const r = await phoneCtl("yt_search", query, "user-chat", 100);
            await phoneTaskDone(!!(r && r.ok), r && r.say || "", "user-chat", 100, true);
            out.say = r && r.say || t("phoneFail");
            if (!(r && r.ok)) out.blockedKey = "phoneFail";
            return;
          } catch {
            out.blockedKey = "phoneFail";
            out.say = t("phoneFail");
            return;
          }
        }
      }
      phonePollStart();
      phonePollTick().catch(() => {
      });
    };
  } else if (a.type === "allow") {
    out.buttons.push({ label: t("allow"), voiceAllow: true, fn: async () => {
      const r = await api("notifications/allow", { method: "POST", json: { id: a.id }, primary: true }).catch(() => ({}));
      toast(r && r.ok ? r.reply || t("done") : t("notifExpired"), !!(r && r.ok));
      loadNotifications(true);
      loadSetupState();
    } });
  } else if (a.type === "alltime") {
    out.buttons.push({ label: t("allow"), voiceAllow: true, fn: async function(ev) {
      const btn = ev && ev.currentTarget;
      const r = await api("tasks/allow", { method: "POST", json: { taskId: a.taskId } }).catch(() => ({}));
      if (r && r.ok) {
        try {
          if (btn) {
            btn.disabled = true;
            btn.textContent = "\u2713 " + t("allow");
          }
        } catch {
        }
        toast(t("alltimeGrantDone"), true);
        alltimeStateCache[a.taskId] = true;
        loadSetupState();
      } else toast(t("notifExpired"), false);
    } });
    out.buttons.push({ label: t("alltimeNo"), alt: true, fn: async function(ev) {
      const btn = ev && ev.currentTarget;
      try {
        if (btn) btn.disabled = true;
      } catch {
      }
      toast(t("alltimeDeclined"), true);
    } });
  } else if (a.type === "subscribe") out.buttons.push({ label: t("subBtn"), href: "#/plan" });
  else if (a.type === "route" && ROUTES.includes(a.to)) {
    out.buttons.push({ label: t("s" + a.to[0].toUpperCase() + a.to.slice(1)), href: "#/" + a.to });
    out.auto = () => go(a.to);
  }
  return out;
}
function addContactButtons(out, a, alt) {
  var _a2;
  if ((_a2 = navigator.contacts) == null ? void 0 : _a2.select) out.buttons.push({ label: t("pickContact"), alt: true, fn: async () => {
    var _a3;
    try {
      const [c] = await navigator.contacts.select(["name", "tel"], { multiple: false });
      const n = normNum((_a3 = c == null ? void 0 : c.tel) == null ? void 0 : _a3[0]);
      if (n) {
        saveContact(a.name, n);
        pendingContact = null;
        runAction({ ...a, number: n }, true);
      }
    } catch {
    }
  } });
  out.buttons.push({ label: t("typeNumber"), alt: true, fn: () => {
    const v = prompt(t("askNumber", a.name));
    const n = normNum(v);
    if (n) {
      saveContact(a.name, n);
      pendingContact = null;
      runAction({ ...a, number: n }, true);
    }
  } });
}
async function runAction(a, auto) {
  const p = planAction(a);
  if (auto && p.auto) await p.auto();
  return p;
}
function renderButtons(box, btns) {
  btns.forEach((b) => {
    const el = document.createElement(b.href ? "a" : "button");
    el.className = "act-btn" + (b.alt ? " alt" : "");
    el.textContent = b.label;
    if (b.href) {
      el.href = b.href;
      if (!b.href.startsWith("#")) {
        el.target = "_blank";
        el.rel = "noopener";
      }
    } else el.onclick = b.fn;
    box.appendChild(el);
  });
}
const remTimers = {};
function addReminder(at, text) {
  const l = store.get("rem", []).filter((r) => r.at > Date.now());
  if (!l.some((r) => r.at === at)) l.push({ at, text });
  store.set("rem", l);
  schedule();
  if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {
  });
}
function schedule() {
  store.get("rem", []).forEach((r) => {
    if (remTimers[r.at] || r.at < Date.now() - 6e4) return;
    remTimers[r.at] = setTimeout(() => {
      var _a2, _b2;
      chime(false);
      (_a2 = navigator.vibrate) == null ? void 0 : _a2.call(navigator, [200, 100, 200]);
      const msg = t("remFire", r.text);
      toast(msg, true);
      try {
        if (Notification.permission === "granted") (_b2 = navigator.serviceWorker) == null ? void 0 : _b2.ready.then((reg) => reg.showNotification(t("notifTitle"), { body: r.text, icon: "icon-192.png" }));
      } catch {
      }
      store.set("rem", store.get("rem", []).filter((x) => x.at !== r.at));
    }, Math.max(0, r.at - Date.now()));
  });
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const linkify = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
function scrollDown() {
  const m = $("#msgs");
  requestAnimationFrame(() => {
    m.scrollTop = m.scrollHeight;
    requestAnimationFrame(() => {
      m.scrollTop = m.scrollHeight;
    });
  });
}
function feedSetupOnce(sig, text) {
  const key = "setupFeedSig";
  let last = "";
  try {
    last = localStorage.getItem(key) || "";
  } catch {
  }
  if (last === sig) return false;
  try {
    localStorage.setItem(key, sig);
  } catch {
  }
  bubble("bot", text);
  saveChat();
  return true;
}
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
function boardArrow(i) {
  return `<svg class="b-arrow" style="--i:${i}" viewBox="0 0 40 20" aria-hidden="true"><path d="M2 10 L30 10 M22 3 L32 10 L22 17" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function mEsc(x) {
  return String(x || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function mLabel(x, y, t2, size, anchor) {
  return `<text x="${x}" y="${y}" font-size="${size || 13}" font-weight="700" text-anchor="${anchor || "middle"}" fill="currentColor">${mEsc(t2)}</text>`;
}
function mObj(kind, x, y, z) {
  return `<g transform="translate(${x - z / 2} ${y - z / 2}) scale(${z / 100})">${visObject(kind, 100).replace(/<svg[^>]*>|<\/svg>/g, "")}</g>`;
}
let boardSeq = 0;
const SK_W = 360, SK_H = 640, SK_TOP = 64;
const SK_SX = 1.125, SK_SY = 1.125;
function skViewH(board) {
  const r = board && board._skRatio;
  if (r === "16:9") return 202.5;
  if (r === "9:16") return 640;
  return typeof window !== "undefined" && window.innerWidth > window.innerHeight ? 202.5 : 640;
}
const SK_MODEL_FORMAT = { abstract: "flowchart", abstractinfo: "diagram", architecture: "flowchart", balance: "compare", brainlearn: "diagram", brainparts: "drawing", bridgebuild: "drawing", buildingblocks: "pyramid", citymap: "map", comicstrip: "scene", compare: "compare", criteria: "diagram", crosssection: "flowchart", cycle: "diagram", datacharts: "coordinate", dataflow: "flowchart", dependency: "flowchart", detectiveboard: "diagram", editorial: "flowchart", eduinfo: "diagram", exploded: "flowchart", familytree: "diagram", filmscenes: "scene", flow: "flowchart", flowchart: "flowchart", framework: "diagram", funnel: "pyramid", gardengrowth: "timeline", gearsmachine: "diagram", geometric: "flowchart", graph: "coordinate", houserooms: "diagram", iceberg: "drawing", iconmap: "diagram", interactive: "flowchart", isometric: "flowchart", journeypath: "map", labexperiment: "flowchart", ladder: "pyramid", layered: "flowchart", loop: "diagram", mapping: "diagram", mathreps: "diagram", mechblueprint3d: "diagram", metaphor: "flowchart", mindmap: "diagram", mountainclimb: "map", musicrhythm: "timeline", network: "diagram", neural: "diagram", parts: "drawing", pencilsketch: "drawing", pipeline: "flowchart", poster: "drawing", puzzlefit: "diagram", pyramid: "pyramid", quadrant: "coordinate", recipesteps: "flowchart", riverflow: "flowchart", rocketlaunch: "timeline", sankey: "flowchart", scales: "compare", shieldguard: "drawing", simulation: "flowchart", sketchnote: "drawing", sportsplay: "scene", statemachine: "flowchart", storyboard: "scene", swimlane: "flowchart", timeline: "timeline", timelinepath: "timeline", trafficsignals: "flowchart", treasuremap: "map", tree: "diagram", triangle: "pyramid", venn: "venn", viswheel: "diagram", weatherwatch: "scene" };
function skFormatFor(v) {
  const m = String(v && (v.model || v.style) || "").toLowerCase();
  if (SK_MODEL_FORMAT[m]) return SK_MODEL_FORMAT[m];
  if (v && v.style === "compare") return "compare";
  if (v && v.style === "parts") return "drawing";
  if (v && v.style === "timeline") return "timeline";
  return "flowchart";
}
function skHead(step) {
  const h = String(step && step.head || "").trim();
  if (h) return h;
  const STOP = /* @__PURE__ */ new Set(["the", "a", "an", "is", "are", "of", "to", "in", "on", "and", "or", "it", "its", "ni", "ki", "lo", "nundi", "tho", "ga", "kuda", "mariyu", "inka", "tarvatha", "varaku", "dhaggara", "meeda", "kindha", "paiki", "kindhaki", "munduku", "venaka"]);
  const words = String(step && step.line || "Point").trim().split(/\s+/).filter(Boolean);
  const content = words.filter((w) => !STOP.has(w.toLowerCase().replace(/[^a-z]/gi, "")));
  return (content.length ? content : words).slice(0, 2).join(" ");
}
function skLabelLines(text, maxChars) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur2 = "";
  for (const w of words) {
    if (!cur2) {
      cur2 = w;
      continue;
    }
    if ((cur2 + " " + w).length <= maxChars) cur2 += " " + w;
    else {
      lines.push(cur2);
      cur2 = w;
    }
  }
  if (cur2) lines.push(cur2);
  if (lines.length > 2) {
    lines[1] = lines.slice(1).join(" ");
    lines.length = 2;
  }
  return lines.length ? lines : [""];
}
function skLabelLinesByWidth(text, size, avail) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const wOf = (t2) => skTextUnits(String(t2).toUpperCase()) * size;
  if (words.length === 1 || wOf(words.join(" ")) <= avail) return [words.join(" ")];
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(" "), b = words.slice(k).join(" ");
    const m = Math.max(wOf(a), wOf(b));
    if (!best || m < best.m) best = { m, lines: [a, b] };
  }
  return best ? best.lines : [words.join(" ")];
}
function skLabelAvail(n) {
  return n.side ? Math.max(24, n.w - (n.ds || 26) - 20) : Math.max(24, n.w - 18);
}
function skRect(n) {
  return { x1: n.x - n.w / 2, y1: n.y - n.h / 2, x2: n.x + n.w / 2, y2: n.y + n.h / 2 };
}
function skEdgePoint(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (!dx && !dy) return { x: from.x, y: from.y };
  if (from.shape === "circle") {
    const r = from.w / 2, len = Math.hypot(dx, dy) || 1;
    return { x: from.x + dx / len * r, y: from.y + dy / len * r };
  }
  const t2 = Math.min(dx ? from.w / 2 / Math.abs(dx) : Infinity, dy ? from.h / 2 / Math.abs(dy) : Infinity);
  return { x: from.x + dx * t2, y: from.y + dy * t2 };
}
function skSegHitsRect(p, q, r) {
  const x1 = r.x1 + 1, x2 = r.x2 - 1, y1 = r.y1 + 1, y2 = r.y2 - 1;
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  const clip = (a, b) => {
    if (Math.abs(a) < 1e-9) return b >= 0;
    const t2 = b / a;
    if (a < 0) {
      if (t2 > t1) return false;
      if (t2 > t0) t0 = t2;
    } else {
      if (t2 < t0) return false;
      if (t2 < t1) t1 = t2;
    }
    return true;
  };
  return clip(-dx, p.x - x1) && clip(dx, x2 - p.x) && clip(-dy, p.y - y1) && clip(dy, y2 - p.y) && t1 > t0;
}
function skLineWidth(t2, size) {
  return skTextUnits(String(t2 || "").toUpperCase()) * size;
}
function skLabelSize(n, head) {
  const base = n.fs || 12.5;
  const words = String(head || "").split(/\s+/).filter(Boolean);
  const avail = Math.max(30, n.w - 18);
  const widest = Math.max(0.5, ...words.map((w) => skTextUnits(w)));
  return Math.max(9, Math.min(base, avail / widest));
}
function skMaxChars(n, head) {
  const size = head ? skLabelSize(n, head) : n.fs || 12.5;
  return Math.max(4, Math.floor(Math.max(30, n.w - 18) / (size * 0.64) + 1e-4));
}
function skDrawingRect(n) {
  const ds = n.ds || 52;
  if (n.side) {
    const cx = n.x - n.w / 2 + 4 + ds / 2;
    return { x1: cx - ds / 2, y1: n.y - ds / 2, x2: cx + ds / 2, y2: n.y + ds / 2, cx, cy: n.y, ds };
  }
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
    const w2 = Math.min(n.w - (n.ds || 26) - 14.5, Math.max(...lines.map((l) => skLineWidth(l, size))) + 10);
    const x1 = dr.x2 + 6.5;
    return { x1, y1: dr.cy - h / 2, x2: x1 + w2, y2: dr.cy + h / 2, lines, size };
  }
  const w = Math.min(n.w - 12, Math.max(...lines.map((l) => skLineWidth(l, size))) + 10);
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
    if (layout.titleRect) {
      const tr = layout.titleRect;
      if (r.x1 - 4 < tr.x2 && tr.x1 - 4 < r.x2 && r.y1 - 4 < tr.y2 && tr.y1 - 4 < r.y2) issues.push(`node${i}-title-touch`);
    }
    if (lr.x1 < r.x1 + 4 || lr.x2 > r.x2 - 4 || lr.y2 > r.y2 - 3) issues.push(`node${i}-label-space`);
    if (n.shape !== "label" && Math.max(lr.x1 - dr.x2, dr.x1 - lr.x2, lr.y1 - dr.y2, dr.y1 - lr.y2) < 6) issues.push(`node${i}-label-touch`);
    for (const ln of skLabelLinesByWidth(skHead(steps[i]), skLabelSize(n, skHead(steps[i])), skLabelAvail(n))) if (skLineWidth(ln, skLabelSize(n, skHead(steps[i]))) > skLabelAvail(n) + 2) issues.push(`node${i}-label`);
  });
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = skRect(nodes[i]), b = skRect(nodes[j]), g = 3;
    if (a.x1 - g < b.x2 && b.x1 - g < a.x2 && a.y1 - g < b.y2 && b.y1 - g < a.y2) issues.push(`overlap-${i}-${j}`);
  }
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
function skCleanSteps(steps) {
  const ECHO = /* @__PURE__ */ new Set(["kind", "child", "teacher", "romanized", "script", "source", "steps", "compare", "timeline", "flow", "parts", "lines", "line", "per", "only", "small", "idea", "max", "words", "numbered", "telugu", "latin", "detail", "how", "one", "start", "imagine", "format", "output", "head", "title", "style", "lecture", "arc", "hook", "evidence", "recap", "misconception", "intuition", "example", "visual", "explain"]);
  steps = steps.filter((s) => {
    const w = `${s.head || ""} ${s.line || ""}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return w.length && w.filter((x) => ECHO.has(x)).length / w.length < 0.5;
  });
  return steps.map((s) => {
    const line = String(s.line || "").trim();
    let head = skHead(s);
    const lw = line.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const hw = head.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!hw.length || !hw.every((w) => lw.includes(w))) head = skHead({ line }) || "Point";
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
  if (layout.dense && steps.length >= 6) {
    const tA = layout.titleRect ? (layout.titleRect.x2 - layout.titleRect.x1) * (layout.titleRect.y2 - layout.titleRect.y1) : 0;
    const cover = nodes.reduce((a, nd) => a + nd.w * nd.h, 0) / (304 * 542 - tA);
    if (cover < 0.5) issues.push("sparse-board");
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
    if (lk.arrow && lk.a != null && lk.a >= 0 && lk.b != null && nodes[lk.a] && nodes[lk.b]) {
      const d = Math.hypot(nodes[lk.b].x - nodes[lk.a].x, nodes[lk.b].y - nodes[lk.a].y);
      if (d > 170) issues.push("arrow-far");
    }
  }
  const lrs = nodes.map((n, i) => skLabelRect(n, steps[i]));
  for (let i = 0; i < lrs.length; i++) for (let j = i + 1; j < lrs.length; j++) {
    const a = lrs[i], b = lrs[j];
    if (a.x1 - 2 < b.x2 && b.x1 - 2 < a.x2 && a.y1 - 2 < b.y2 && b.y1 - 2 < a.y2) issues.push(`label-overlap-${i}-${j}`);
  }
  if (layout.titleW != null && layout.titleW > 330) issues.push("title-fit");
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
  if (n >= 1) {
    const BW = 320, BH = 560, X0 = 8, X1 = 312, Y0 = 10, Y1 = 552;
    const packGap = 6.6, minGap = 6.6 + (gapBoost ? 1.6 : 0);
    let seed = 2166136261;
    const seedText = (steps || []).map((s) => `${s.head || ""}${s.line || ""}`).join("|") + "#" + n;
    for (let i = 0; i < seedText.length; i++) {
      seed ^= seedText.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }
    const rnd = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) % 1e4 / 1e4;
    };
    const dsBase = n >= 36 ? 22 : n >= 24 ? 26 : n >= 18 ? 31 : 40;
    const fsBase = n >= 36 ? 9 : n >= 24 ? 10 : 11;
    const mult = [1.12, 0.88, 1, 0.82, 1.06, 0.94, 1.18, 0.9, 0.84, 1.02, 0.96, 1.08];
    const sizeOf = (s, i) => {
      const head = skHead(steps[i]);
      const words = head.split(/\s+/).filter(Boolean);
      const uOf = (t2) => skTextUnits(String(t2).toUpperCase());
      const headU = uOf(words.join(" "));
      let splitU = headU;
      if (words.length > 1) {
        splitU = Infinity;
        for (let k = 1; k < words.length; k++) splitU = Math.min(splitU, Math.max(uOf(words.slice(0, k).join(" ")), uOf(words.slice(k).join(" "))));
      }
      let best = null;
      for (const size of [.../* @__PURE__ */ new Set([fsBase, 9])]) {
        const lh1 = size + 7, lh2 = 2 * size + 9;
        const cands = [
          { side: false, w: Math.max(40, Math.ceil(headU * size + 19), Math.ceil(s.ds * 1.12)), lh: lh1 },
          { side: true, w: Math.ceil(s.ds + 6.5 + headU * size + 18), lh: lh1 }
        ];
        if (words.length > 1) cands.push(
          { side: false, w: Math.max(40, Math.ceil(splitU * size + 19), Math.ceil(s.ds * 1.12)), lh: lh2 },
          { side: true, w: Math.ceil(s.ds + 6.5 + splitU * size + 18), lh: lh2 }
        );
        for (const c of cands) {
          c.h = c.side ? Math.ceil(Math.max(s.ds, c.lh) + 7) : Math.ceil(s.ds + 6.5 + c.lh + 7);
          c.size = size;
          c.pitch = (c.w + packGap) * (c.h + packGap);
          const adj = c.pitch * (c.side ? i % 2 === 1 ? 0.9 : 1.03 : i % 2 === 0 ? 0.88 : 1.02);
          if (!best || adj < best.adj) best = { ...c, adj };
        }
      }
      s.fs = best.size;
      s.w = best.w;
      s.h = best.h;
      s.lh = best.lh;
      s.side = best.side;
      s.ds = Math.round(s.ds);
    };
    const sizes = [];
    for (let i = 0; i < n; i++) {
      const s = { ds: dsBase * mult[i % mult.length] * (0.94 + rnd() * 0.12) };
      sizeOf(s, i);
      sizes.push(s);
    }
    const titleArea = titleRect ? (titleRect.x2 - titleRect.x1) * (titleRect.y2 - titleRect.y1) : 0;
    const usable = (X1 - X0) * (Y1 - Y0) - titleArea;
    const pitchSum = () => sizes.reduce((a, s) => a + (s.w + packGap) * (s.h + packGap), 0);
    for (let k = 0; k < 60 && pitchSum() > usable * 0.84; k++) {
      let bi = -1, bp = 0;
      sizes.forEach((s, i) => {
        const p = (s.w + packGap) * (s.h + packGap);
        if (s.ds > 20 && p > bp) {
          bp = p;
          bi = i;
        }
      });
      if (bi < 0) break;
      sizes[bi].ds = Math.max(20, sizes[bi].ds * 0.9);
      sizeOf(sizes[bi], bi);
    }
    for (let k = 0; k < 20 && n <= 24 && pitchSum() < usable * (n < 18 ? 0.8 : 0.76); k++) sizes.forEach((s, i) => {
      s.ds = Math.min(96, s.ds * 1.07);
      sizeOf(s, i);
    });
    const rectOf = (x, y, s) => ({ x1: x - s.w / 2, y1: y - s.h / 2, x2: x + s.w / 2, y2: y + s.h / 2 });
    const gapTo = (r, q) => Math.max(q.x1 - r.x2, r.x1 - q.x2, q.y1 - r.y2, r.y1 - q.y2);
    const BX = X0 - packGap / 2, BY = Y0 - packGap / 2, BWd = X1 - X0 + packGap, BHd = Y1 - Y0 + packGap;
    let free = [{ x: BX, y: BY, w: BWd, h: BHd }];
    const splitFree = (p) => {
      const out = [];
      for (const f of free) {
        if (p.x >= f.x + f.w || p.x + p.w <= f.x || p.y >= f.y + f.h || p.y + p.h <= f.y) {
          out.push(f);
          continue;
        }
        if (p.x > f.x) out.push({ x: f.x, y: f.y, w: p.x - f.x, h: f.h });
        if (p.x + p.w < f.x + f.w) out.push({ x: p.x + p.w, y: f.y, w: f.x + f.w - (p.x + p.w), h: f.h });
        if (p.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: p.y - f.y });
        if (p.y + p.h < f.y + f.h) out.push({ x: f.x, y: p.y + p.h, w: f.w, h: f.y + f.h - (p.y + p.h) });
      }
      free = out.filter((f, i) => f.w > 2 && f.h > 2 && !out.some((g, j) => j !== i && f.x >= g.x && f.y >= g.y && f.x + f.w <= g.x + g.w && f.y + f.h <= g.y + g.h));
    };
    if (titleRect) splitFree({ x: titleRect.x1 - packGap / 2, y: titleRect.y1 - packGap / 2, w: titleRect.x2 - titleRect.x1 + packGap, h: titleRect.y2 - titleRect.y1 + packGap });
    const packWith = (orderList, usePrev, fitHeavy) => {
      let freeL = [{ x: BX, y: BY, w: BWd, h: BHd }];
      const splitL = (p) => {
        const out2 = [];
        for (const f of freeL) {
          if (p.x >= f.x + f.w || p.x + p.w <= f.x || p.y >= f.y + f.h || p.y + p.h <= f.y) {
            out2.push(f);
            continue;
          }
          if (p.x > f.x) out2.push({ x: f.x, y: f.y, w: p.x - f.x, h: f.h });
          if (p.x + p.w < f.x + f.w) out2.push({ x: p.x + p.w, y: f.y, w: f.x + f.w - (p.x + p.w), h: f.h });
          if (p.y > f.y) out2.push({ x: f.x, y: f.y, w: f.w, h: p.y - f.y });
          if (p.y + p.h < f.y + f.h) out2.push({ x: f.x, y: p.y + p.h, w: f.w, h: f.y + f.h - (p.y + p.h) });
        }
        freeL = out2.filter((f, i) => f.w > 2 && f.h > 2 && !out2.some((g, j) => j !== i && f.x >= g.x && f.y >= g.y && f.x + f.w <= g.x + g.w && f.y + f.h <= g.y + g.h));
      };
      if (titleRect) splitL({ x: titleRect.x1 - packGap / 2, y: titleRect.y1 - packGap / 2, w: titleRect.x2 - titleRect.x1 + packGap, h: titleRect.y2 - titleRect.y1 + packGap });
      const out = new Array(n);
      let fallback = false, dirL = 1;
      for (const i of orderList) {
        const s = { ...sizes[i] };
        let spot = null;
        for (let shrink2 = 0; shrink2 < 14 && !spot; shrink2++) {
          if (shrink2) {
            s.ds = Math.max(20, Math.round(s.ds * 0.93));
            sizeOf(s, i);
          }
          const W = s.w + packGap, H = s.h + packGap;
          const prev = usePrev && i > 0 ? out[i - 1] : null;
          let bestScore = Infinity;
          for (const f of freeL) {
            if (f.w < W || f.h < H) continue;
            for (const [px, py] of [[f.x, f.y], [f.x + f.w - W, f.y], [f.x, f.y + f.h - H], [f.x + f.w - W, f.y + f.h - H]]) {
              const cx = px + packGap / 2 + s.w / 2, cy = py + packGap / 2 + s.h / 2;
              const shortLeft = Math.min(f.w - W, f.h - H);
              const waste = (f.w * f.h - W * H) / 1e3;
              let score = shortLeft * (usePrev ? fitHeavy ? 1.6 : 0.7 : 3) + waste * (usePrev ? 0.12 : 0.08) + rnd() * (usePrev ? 6 : 3);
              if (prev) {
                score += Math.hypot(cx - prev.x, cy - prev.y) * (fitHeavy ? 1.1 : 2.4);
                if ((cx - prev.x) * dirL < -24) score += 22;
                if (cy < prev.y - 34) score += 12;
              } else if (usePrev) score += cy * 0.3;
              if (score < bestScore) {
                bestScore = score;
                spot = { px, py, cx, cy };
              }
            }
          }
        }
        if (!spot) {
          fallback = true;
          const H = s.h + packGap;
          spot = { px: BX, py: BY + BHd - H, cx: X0 + s.w / 2, cy: Y1 - s.h / 2 };
        }
        splitL({ x: spot.px, y: spot.py, w: s.w + packGap, h: s.h + packGap });
        out[i] = { s, x: spot.cx, y: spot.cy };
        if (spot.cx > X1 - 72) dirL = -1;
        else if (spot.cx < X0 + 72) dirL = 1;
      }
      return { pts: out, fallback };
    };
    let packed = packWith(sizes.map((s, i) => i), true, false);
    if (packed.fallback) packed = packWith(sizes.map((s, i) => i), true, true);
    if (packed.fallback) packed = packWith(sizes.map((s, i) => i).sort((a, b) => (sizes[b].w + packGap) * (sizes[b].h + packGap) - (sizes[a].w + packGap) * (sizes[a].h + packGap)), false, false);
    const pts = packed.pts;
    const flowCost = () => {
      let c = pts[0].y * 6;
      for (let i = 1; i < n; i++) {
        const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        c += d + Math.max(0, d - 85) * 3 + Math.max(0, pts[i - 1].y - pts[i].y) * 0.6;
      }
      return c;
    };
    const fitsAt = (idx, x, y) => {
      const r = rectOf(x, y, pts[idx].s);
      if (r.x1 < X0 || r.x2 > X1 || r.y1 < Y0 || r.y2 > Y1) return false;
      if (titleRect && gapTo(r, titleRect) < minGap) return false;
      return pts.every((q, j) => j === idx || gapTo(r, rectOf(q.x, q.y, q.s)) >= minGap);
    };
    let cost = flowCost();
    for (let it = 0; it < 15e3; it++) {
      const i = 1 + Math.floor(rnd() * (n - 1));
      if (rnd() < 0.55) {
        const j = 1 + Math.floor(rnd() * (n - 1));
        if (j === i) continue;
        const a = pts[i], b = pts[j];
        const ax = a.x, ay = a.y, bx = b.x, by = b.y;
        a.x = bx;
        a.y = by;
        b.x = ax;
        b.y = ay;
        if (fitsAt(i, a.x, a.y) && fitsAt(j, b.x, b.y)) {
          const nc = flowCost();
          if (nc < cost) cost = nc;
          else {
            a.x = ax;
            a.y = ay;
            b.x = bx;
            b.y = by;
          }
        } else {
          a.x = ax;
          a.y = ay;
          b.x = bx;
          b.y = by;
        }
      } else {
        const p = pts[i], prev = pts[i - 1], next = pts[Math.min(n - 1, i + 1)];
        let tx, ty;
        if (rnd() < 0.55) {
          const pr = rectOf(prev.x, prev.y, prev.s), side = Math.floor(rnd() * 4);
          tx = side === 0 ? pr.x2 + minGap + p.s.w / 2 : side === 1 ? pr.x1 - minGap - p.s.w / 2 : prev.x + (rnd() - 0.5) * 30;
          ty = side === 2 ? pr.y2 + minGap + p.s.h / 2 : side === 3 ? pr.y1 - minGap - p.s.h / 2 : prev.y + (rnd() - 0.5) * 30;
        } else {
          tx = rnd() < 0.5 ? (prev.x + next.x) / 2 + (rnd() - 0.5) * 44 : prev.x + (rnd() - 0.5) * 76;
          ty = rnd() < 0.5 ? (prev.y + next.y) / 2 + (rnd() - 0.5) * 44 : prev.y + 14 + rnd() * 34;
        }
        if (fitsAt(i, tx, ty)) {
          const ox = p.x, oy = p.y;
          p.x = tx;
          p.y = ty;
          const nc = flowCost();
          if (nc < cost) cost = nc;
          else {
            p.x = ox;
            p.y = oy;
          }
        }
      }
    }
    const ptFits = (idx, x, y) => {
      const p = pts[idx], r = rectOf(x, y, p.s);
      if (r.x1 < X0 || r.x2 > X1 || r.y1 < Y0 || r.y2 > Y1) return false;
      if (titleRect && gapTo(r, titleRect) < minGap) return false;
      return pts.every((q, j) => j === idx || gapTo(r, rectOf(q.x, q.y, q.s)) >= minGap);
    };
    const anchor = pts.map((p) => ({ x: p.x, y: p.y }));
    for (let it = 0; it < 5200; it++) {
      const idx = Math.floor(rnd() * pts.length), p = pts[idx];
      const tx = p.x + (rnd() - 0.5) * 30, ty = p.y + (rnd() - 0.5) * 30;
      if (Math.hypot(tx - anchor[idx].x, ty - anchor[idx].y) <= 26 && ptFits(idx, tx, ty)) {
        p.x = tx;
        p.y = ty;
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      const cols = 10, rows = 18, cw = (X1 - X0) / cols, ch = (Y1 - Y0) / rows;
      const filled = /* @__PURE__ */ new Set();
      pts.forEach((p) => {
        const r = rectOf(p.x, p.y, p.s);
        for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
          const cx = X0 + (gx + 0.5) * cw, cy = Y0 + (gy + 0.5) * ch;
          if (cx > r.x1 - 4 && cx < r.x2 + 4 && cy > r.y1 - 4 && cy < r.y2 + 4) filled.add(gy * cols + gx);
        }
      });
      let movedAny = false;
      for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
        if (filled.has(gy * cols + gx)) continue;
        const cx = X0 + (gx + 0.5) * cw, cy = Y0 + (gy + 0.5) * ch;
        const cands = pts.map((p, i) => [Math.hypot(p.x - cx, p.y - cy), i]).sort((a, b) => a[0] - b[0]).slice(0, 6);
        for (const [, idx] of cands) {
          if (idx === 0) continue;
          const p = pts[idx], ox = p.x, oy = p.y, oc = flowCost();
          const tx = Math.max(X0 + p.s.w / 2, Math.min(X1 - p.s.w / 2, cx + (rnd() - 0.5) * 8)), ty = Math.max(Y0 + p.s.h / 2, Math.min(Y1 - p.s.h / 2, cy + (rnd() - 0.5) * 8));
          if (!ptFits(idx, tx, ty)) continue;
          p.x = tx;
          p.y = ty;
          if (flowCost() > oc + 20) {
            p.x = ox;
            p.y = oy;
            continue;
          }
          movedAny = true;
          break;
        }
      }
      if (!movedAny) break;
    }
    const nodes = pts.map((p, i) => N(Math.max(8 + p.s.w / 2, Math.min(312 - p.s.w / 2, Math.round(p.x))), Math.max(10 + p.s.h / 2, Math.min(552 - p.s.h / 2, Math.round(p.y))), p.s.w, p.s.h, { fs: p.s.fs, ds: p.s.ds, lh: p.s.lh, side: p.s.side, ...i === 0 ? { hero: true } : {} }));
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
      for (let shrink2 = 0; shrink2 < 7 && !moved; shrink2++) {
        if (shrink2) {
          nd.ds = Math.max(20, Math.round(nd.ds * 0.93));
          nd.h = nd.side ? Math.ceil(Math.max(nd.ds, nd.lh) + 7) : Math.ceil(nd.ds + 6.5 + nd.lh + 7);
        }
        let bestScore = Infinity, bestPos = null;
        const tryPos = (x, y) => {
          x = Math.round(x);
          y = Math.round(y);
          if (!nodeFits(bad, x, y)) return;
          const score = Math.hypot(x - nd.x, y - nd.y) + rnd() * 18;
          if (score < bestScore) {
            bestScore = score;
            bestPos = { x, y };
          }
        };
        for (const q of nodes) {
          if (q === nd) continue;
          const qr = rectOf(q.x, q.y, q);
          tryPos(qr.x2 + minGap + nd.w / 2, q.y);
          tryPos(qr.x1 - minGap - nd.w / 2, q.y);
          tryPos(q.x, qr.y2 + minGap + nd.h / 2);
          tryPos(q.x, qr.y1 - minGap - nd.h / 2);
        }
        for (let c = 0; c < 400; c++) tryPos(X0 + nd.w / 2 + rnd() * (X1 - X0 - nd.w), Y0 + nd.h / 2 + rnd() * (Y1 - Y0 - nd.h));
        if (bestPos) {
          nd.x = bestPos.x;
          nd.y = bestPos.y;
          moved = true;
        }
      }
      if (!moved) break;
    }
    const labelRects = nodes.map((nd, i) => skLabelRect(nd, steps[i]));
    const nodeRects = nodes.map((nd) => skRect(nd));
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
      let pa2 = null, pb = null, bestD = Infinity;
      for (const ra of els[a]) for (const rb of els[b]) {
        const pa = { x: clamp((rb.x1 + rb.x2) / 2, ra.x1, ra.x2), y: clamp((rb.y1 + rb.y2) / 2, ra.y1, ra.y2) };
        const pb0 = { x: clamp(pa.x, rb.x1, rb.x2), y: clamp(pa.y, rb.y1, rb.y2) };
        const pa0 = { x: clamp(pb0.x, ra.x1, ra.x2), y: clamp(pb0.y, ra.y1, ra.y2) };
        const d = Math.hypot(pb0.x - pa0.x, pb0.y - pa0.y);
        if (d < bestD) {
          bestD = d;
          pa2 = pa0;
          pb = pb0;
        }
      }
      const dx = pb.x - pa2.x, dy = pb.y - pa2.y;
      const gap = Math.hypot(dx, dy);
      if (gap < 9) return null;
      const ux = dx / gap, uy = dy / gap;
      const len = Math.max(7, Math.min(13, gap - 7));
      const mx = (pa2.x + pb.x) / 2, my = (pa2.y + pb.y) / 2;
      const ang = Math.atan2(uy, ux), s = Math.min(5.5, len * 0.45);
      const r1 = (v) => Math.round(v * 10) / 10;
      const cands = [];
      for (const po of [0, -4, 4, -8, 8]) cands.push([mx - uy * po, my + ux * po]);
      for (const [cx, cy] of cands) {
        const p = { x: cx - ux * len / 2, y: cy - uy * len / 2 }, q = { x: cx + ux * len / 2, y: cy + uy * len / 2 };
        if (!segClear(p, q, a, b)) continue;
        const b1 = { x: q.x - s * Math.cos(ang - 0.5), y: q.y - s * Math.sin(ang - 0.5) };
        const b2 = { x: q.x - s * Math.cos(ang + 0.42), y: q.y - s * Math.sin(ang + 0.42) };
        if (!segClear(b1, q, a, b) || !segClear(b2, q, a, b)) continue;
        return { a, b, arrow: true, gap: true, poly: [[r1(p.x), r1(p.y)], [r1(q.x), r1(q.y)]] };
      }
      return null;
    };
    const links = [];
    for (let i = 1; i < n; i++) {
      const lk = gapArrow(i - 1, i);
      if (lk) links.push(lk);
    }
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
      const nodes = Array.from({ length: n }, (_, i) => {
        const w = n === 1 ? 180 : 96 + i * (140 / (n - 1));
        return N(160, 100 + i * gap, Math.round(w), 28, { icon: w >= 140 });
      });
      return { nodes, links: [], under: "" };
    }
    case "venn": {
      const P = n <= 2 ? [[82, 222], [238, 222]] : n === 3 ? [[72, 196], [248, 196], [160, 232]] : [[70, 168], [250, 168], [160, 200], [160, 344], [76, 296], [244, 296], [160, 116], [160, 404]];
      const nodes = P.slice(0, n).map((p) => N(p[0], p[1], 74, 28, { icon: false, shape: "label" }));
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
      const nodes = Array.from({ length: n }, (_, i) => {
        const a = -Math.PI / 2 + i * (2 * Math.PI / Math.max(1, n));
        return N(Math.round(160 + 100 * Math.cos(a)), Math.round(258 + 130 * Math.sin(a)), 84, 26);
      });
      const center = { x: 160, y: 258, w: 62, h: 62, shape: "circle", icon: false };
      return { nodes, links: nodes.map((_, i) => ({ a: -1, b: i, arrow: false })), center, under: "" };
    }
    case "drawing": {
      const P = [[78, 322], [242, 322], [78, 404], [242, 404]];
      const nodes = [N(160, 166, 112, 112, { icon: false, shape: "circle", big: true })].concat(P.slice(0, Math.max(0, n - 1)).map((p) => N(p[0], p[1], 100, 30)));
      return { nodes, links: nodes.slice(1).map((_, i) => ({ a: i < 2 ? 0 : i - 1, b: i + 1, arrow: false })), under: "" };
    }
    case "scene": {
      const P = [[84, 322], [236, 322], [84, 392], [236, 392]];
      const nodes = [N(160, 160, 112, 106, { icon: false, shape: "circle", big: true })].concat(P.slice(0, Math.max(0, n - 1)).map((p) => N(p[0], p[1], 110, 30)));
      const links = nodes.slice(1).map((_, i) => ({ a: i < 2 ? 0 : i - 1, b: i + 1, arrow: false }));
      return { nodes, links, under: "" };
    }
    case "map": {
      const P = [[54, 398], [130, 336], [78, 272], [170, 224], [250, 170], [272, 104]];
      const m = Math.min(n, P.length);
      const nodes = P.slice(0, m).map((p) => N(Math.max(62, Math.min(258, p[0] + (p[0] < 160 ? 66 : -66))), p[1] + 4, 96, 28));
      const links = [];
      for (let i = 1; i < m; i++) links.push({ pts: [P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]], a: i - 1, b: i, arrow: true, path: true });
      P.slice(0, m).forEach((p, i) => links.push({ pts: [p[0], p[1], nodes[i].x + (p[0] < 160 ? -58 : 58), nodes[i].y], b: i, dot: p }));
      return { nodes, links, under: "" };
    }
    case "compare": {
      const half = Math.ceil(n / 2);
      const nodes = Array.from({ length: n }, (_, i) => N(i < half ? 84 : 236, 112 + i % half * 56, 112, 32));
      return { nodes, links: [], under: `<path d="M160 88 Q157 258 161 428" stroke="#000000" stroke-width="1.45" stroke-dasharray="6 6" fill="none"/><path d="${skWobEllipse(160, 258, 16, 15, 83)}" fill="#FFFFFF" stroke="#000000" stroke-width="1.6" stroke-linecap="round"/>${skText(160, 262, "vs", 11, 91)}` };
    }
    default: {
      if (n > 8) {
        const rows = Math.ceil(n / 2);
        const nodes2 = Array.from({ length: n }, (_, i) => N(i < rows ? 84 : 236, 100 + i % rows * 54, 112, 30));
        const links = chain().filter((lk) => lk.b !== rows);
        const yb = nodes2[rows - 1].y, yt = nodes2[rows].y;
        links.push({ pts: [154, yb, 160, yb], b: rows }, { pts: [160, yb, 160, yt], b: rows }, { pts: [160, yt, 166, yt], b: rows, arrow: true });
        return { nodes: nodes2, links, under: "" };
      }
      const h = n <= 5 ? 32 : 28, gap = n <= 5 ? 60 : 42;
      const nodes = Array.from({ length: n }, (_, i) => N(160, 92 + i * gap, 150, h));
      return { nodes, links: chain(), under: "" };
    }
  }
}
function skPruneFarArrows(layout) {
  if (!layout || !layout.links) return layout;
  layout.links = layout.links.filter((lk) => {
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
  const titleUp = String(v && v.title || "Visual lecture").slice(0, 34).toUpperCase();
  const tSize = skTitleFitSize(titleUp);
  const tw = skTitleWidthAt(titleUp, tSize);
  const titleRect = { x1: (180 - tw / 2) / SK_SX - 8, y1: (60 - tSize - 8) / SK_SY - 4, x2: (180 + tw / 2) / SK_SX + 8, y2: (64 - 8) / SK_SY + 4 };
  let format = skFormatFor(v);
  let layout = skPruneFarArrows(skLayoutFor(format, steps.length, steps, mode, 0, titleRect));
  layout.mode = mode;
  layout.titleW = tw;
  let issues = skGateCheck(layout, steps);
  if (issues.length && format !== "flowchart") {
    format = "flowchart";
    layout = skPruneFarArrows(skLayoutFor(format, steps.length, steps, mode, 0, titleRect));
    layout.mode = mode;
    issues = skGateCheck(layout, steps);
  }
  if (issues.some((i) => i.startsWith("gap-") || i.startsWith("crowd-") || i.startsWith("overlap-"))) {
    layout = skPruneFarArrows(skLayoutFor("flowchart", steps.length, steps, mode, 36, titleRect));
    layout.mode = mode;
    issues = skGateCheck(layout, steps);
  }
  if (issues.length) {
    const short = steps.map((s) => ({ ...s, head: skHead(s).split(/\s+/).slice(0, 2).join(" ") }));
    layout = skPruneFarArrows(skLayoutFor("flowchart", steps.length, short, mode, 36, titleRect));
    layout.mode = mode;
    issues = skGateCheck(layout, short);
    return { layout, format: "flowchart", issues, steps: short };
  }
  return { layout, format, issues, steps };
}
function skJ(seed, amt) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return (x - Math.floor(x) - 0.5) * 2 * (amt || 1.6);
}
function skWobLine(x1, y1, x2, y2, seed) {
  const mx = (x1 + x2) / 2 + skJ(seed, 3.4), my = (y1 + y2) / 2 + skJ(seed + 7, 3.4);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}
function skWobEllipse(cx, cy, rx, ry, seed) {
  const p = [];
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    p.push([cx + rx * Math.cos(a) + skJ(seed + k * 3, 1.9), cy + ry * Math.sin(a) + skJ(seed + k * 5, 1.9)]);
  }
  const mid = (a, b) => [((a[0] + b[0]) / 2).toFixed(1), ((a[1] + b[1]) / 2).toFixed(1)];
  let d = `M${mid(p[11], p[0])[0]} ${mid(p[11], p[0])[1]}`;
  for (let k = 0; k < 12; k++) {
    const m = mid(p[k], p[(k + 1) % 12]);
    d += ` Q${p[k][0].toFixed(1)} ${p[k][1].toFixed(1)} ${m[0]} ${m[1]}`;
  }
  return d + ` L${(Number(mid(p[11], p[0])[0]) + skJ(seed + 41, 1.8)).toFixed(1)} ${(Number(mid(p[11], p[0])[1]) + skJ(seed + 43, 1.8)).toFixed(1)}`;
}
function skHandSubpaths(d) {
  const toks = String(d).match(/[MLCQZ]|-?\d*\.?\d+/g) || [];
  const subs = [];
  let cur2 = null, cmd = "", i = 0, px = 0, py = 0, sx = 0, sy = 0;
  const num = () => Number(toks[i++]);
  const push = (x, y) => {
    cur2.pts.push([x, y]);
    px = x;
    py = y;
  };
  while (i < toks.length) {
    if (/[MLCQZ]/.test(toks[i])) {
      cmd = toks[i++];
      if (cmd === "Z") {
        if (cur2) {
          cur2.closed = true;
          push(sx, sy);
        }
        continue;
      }
    }
    if (cmd === "M") {
      sx = num();
      sy = num();
      cur2 = { pts: [[sx, sy]], closed: false };
      subs.push(cur2);
      px = sx;
      py = sy;
      cmd = "L";
    } else if (cmd === "L") {
      const x = num(), y = num();
      const dist = Math.hypot(x - px, y - py), steps = Math.max(1, Math.round(dist / 15));
      for (let s = 1; s <= steps; s++) push(px + (x - px) * s / steps, py + (y - py) * s / steps);
    } else if (cmd === "C") {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num(), ox = px, oy = py;
      for (let s = 1; s <= 8; s++) {
        const t2 = s / 8, u = 1 - t2;
        push(u * u * u * ox + 3 * u * u * t2 * x1 + 3 * u * t2 * t2 * x2 + t2 * t2 * t2 * x, u * u * u * oy + 3 * u * u * t2 * y1 + 3 * u * t2 * t2 * y2 + t2 * t2 * t2 * y);
      }
    } else if (cmd === "Q") {
      const x1 = num(), y1 = num(), x = num(), y = num(), ox = px, oy = py;
      for (let s = 1; s <= 6; s++) {
        const t2 = s / 6, u = 1 - t2;
        push(u * u * ox + 2 * u * t2 * x1 + t2 * t2 * x, u * u * oy + 2 * u * t2 * y1 + t2 * t2 * y);
      }
    } else break;
  }
  return subs;
}
function skHandJitter(sub, seed, amt) {
  const pts = sub.pts.map((p, pi) => {
    const end = pi === 0 || pi === sub.pts.length - 1;
    const a = end ? amt * 0.3 : amt * 0.55;
    return [p[0] + Math.sin(seed * 0.37 + pi * 0.3) * a, p[1] + Math.cos(seed * 0.53 + pi * 0.26) * a];
  });
  if (pts.length > 2) {
    const n = pts.length;
    const ext = (a, b, f) => [a[0] + (a[0] - b[0]) * f, a[1] + (a[1] - b[1]) * f];
    if (sub.closed) pts.push(ext(pts[0], pts[1], 0.12));
    else {
      pts[0] = ext(pts[0], pts[1], 0.1);
      pts[n - 1] = ext(pts[n - 1], pts[n - 2], 0.14);
    }
  }
  return pts;
}
function skSmoothD(pts) {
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
    for (let k = 0; k < 10; k++) {
      const a = k * Math.PI / 5;
      pts.push([cx + rx * (1 + skJ(seed + k * 3, 0.12)) * Math.cos(a), cy + ry * (1 + skJ(seed + k * 5, 0.12)) * Math.sin(a)]);
    }
    return `<path class="sk-draw" pathLength="100" d="${pts.map((p, pi) => `${pi ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ")} Z" fill="#000000" stroke="#000000" stroke-width="1"/>`;
  }
  const start = skJ(seed, 2.4), sweep = 5.5 + Math.abs(skJ(seed + 9, 0.45));
  for (let k = 0; k <= 16; k++) {
    const a = start + sweep * k / 16;
    pts.push([cx + rx * (1 + skJ(seed + k * 3, 0.07)) * Math.cos(a) + skJ(seed + k * 7, 0.8), cy + ry * (1 + skJ(seed + k * 5, 0.07)) * Math.sin(a) + skJ(seed + k * 11, 0.8)]);
  }
  return `<path class="sk-draw" pathLength="100" d="${skSmoothD(pts)}" fill="none" stroke="#000000" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function skHandify(inner, seed) {
  let out = String(inner).replace(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"([^>]*)\/>/g, (m, cx, cy, r, attrs) => skHandCircle(Number(cx), Number(cy), Number(r), Number(r), seed + Number(cx), /fill="#000000"/.test(attrs)));
  out = out.replace(/<ellipse cx="([\d.]+)" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)"([^>]*)\/>/g, (m, cx, cy, rx, ry, attrs) => skHandCircle(Number(cx), Number(cy), Number(rx), Number(ry), seed + Number(cx) + 3, /fill="#000000"/.test(attrs)));
  out = out.replace(/<path d="([^"]+)"([^>]*)\/>/g, (m, d, attrs) => {
    const dm = /stroke-dasharray="([^"]+)"/.exec(attrs);
    return skHandEls(d, seed + d.length, 2.8, dm ? dm[1] : "");
  });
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
  const sx = s / 100 * (1 + skJ(x + y * 3, 0.05)), sy = s / 100 * (1 + skJ(x * 5 + y, 0.05));
  return `<g transform="translate(${x} ${y}) rotate(${rot}) translate(${(-s / 2).toFixed(1)} ${(-s / 2).toFixed(1)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})" fill="none" stroke="#000000" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">${skHandify(d, Math.round(x * 3 + y * 7 + String(kind).length * 13))}</g>`;
}
const SK_GLYPH = {
  A: [5.6, [[[0.3, 10], [2.8, 0.3], [5.3, 10]], [[1.5, 6.9], [4.1, 6.7]]]],
  B: [5.2, [[[1, 0.3], [0.9, 10]], [[0.9, 0.5], [3.2, 0.4], [4.4, 1.5], [4.3, 3.2], [3, 4.4], [0.9, 4.5]], [[0.9, 4.5], [3.4, 4.5], [4.7, 6], [4.5, 8.3], [3.2, 9.9], [0.9, 10]]]],
  C: [5.2, [[[4.7, 2], [3.6, 0.6], [2, 1], [1, 3.2], [1, 6.6], [2, 9], [3.7, 9.8], [4.8, 8.4]]]],
  D: [5.4, [[[1, 0.3], [0.9, 10]], [[0.9, 0.4], [3, 0.4], [4.7, 2], [4.9, 5], [4.5, 8], [3, 9.9], [0.9, 10]]]],
  E: [4.8, [[[4.4, 0.4], [1, 0.4], [0.9, 10], [4.5, 10]], [[0.9, 5], [3.5, 4.9]]]],
  F: [4.6, [[[4.4, 0.4], [1, 0.4], [0.9, 10]], [[0.9, 4.9], [3.4, 4.9]]]],
  G: [5.4, [[[4.9, 2.1], [3.8, 0.6], [2, 1.1], [1, 3.4], [1, 6.7], [2.1, 9.1], [3.9, 9.8], [5, 8.7], [5, 6.2], [3.3, 6.1]]]],
  H: [5.6, [[[1, 0.3], [0.9, 10]], [[4.7, 0.3], [4.6, 10]], [[0.9, 5.1], [4.6, 5]]]],
  I: [2.6, [[[1.3, 0.4], [1.3, 9.9]], [[0.5, 0.4], [2.1, 0.4]], [[0.5, 9.9], [2.1, 9.9]]]],
  J: [4.2, [[[3.8, 0.4], [3.8, 7.4], [3, 9.5], [1.6, 9.9], [0.7, 8.8]]]],
  K: [5.4, [[[1, 0.3], [0.9, 10]], [[4.6, 0.4], [1.2, 5]], [[2, 4.1], [4.9, 10]]]],
  L: [4.6, [[[1, 0.3], [0.9, 9.6], [1.3, 10], [4.3, 9.9]]]],
  M: [6.8, [[[0.5, 10], [0.6, 0.4], [3.4, 5], [6.2, 0.4], [6.3, 10]]]],
  N: [5.8, [[[0.7, 10], [0.8, 0.4], [5, 9.5], [5.1, 0.4]]]],
  O: [5.6, [[[2.9, 0.3], [4.4, 1], [5, 3.2], [4.9, 6.4], [4, 8.8], [2.7, 9.9], [1.3, 8.8], [0.6, 6.2], [0.7, 3.2], [1.6, 1.1], [2.9, 0.4]]]],
  P: [5.2, [[[1, 10], [0.9, 0.3]], [[0.9, 0.4], [3.4, 0.3], [4.6, 1.7], [4.4, 3.7], [3.2, 4.9], [0.9, 4.9]]]],
  Q: [5.8, [[[2.9, 0.3], [4.4, 1], [5, 3.2], [4.9, 6.4], [4, 8.8], [2.7, 9.9], [1.3, 8.8], [0.6, 6.2], [0.7, 3.2], [1.6, 1.1], [2.9, 0.4]], [[3.3, 7.4], [5.4, 10.4]]]],
  R: [5.4, [[[1, 10], [0.9, 0.3]], [[0.9, 0.4], [3.4, 0.3], [4.6, 1.7], [4.4, 3.7], [3.2, 4.9], [0.9, 4.9]], [[3, 4.9], [5, 10]]]],
  S: [5, [[[4.4, 1.9], [3.3, 0.5], [1.7, 0.9], [1.1, 2.7], [2, 4.5], [3.8, 5.7], [4.5, 7.3], [3.8, 9.2], [2.2, 9.9], [0.7, 8.7]]]],
  T: [5.2, [[[0.3, 0.5], [4.9, 0.4]], [[2.6, 0.4], [2.6, 10]]]],
  U: [5.6, [[[0.8, 0.3], [0.8, 6.6], [1.6, 9.1], [2.8, 9.9], [4, 9.1], [4.8, 6.6], [4.8, 0.3]]]],
  V: [5.6, [[[0.3, 0.3], [2.8, 10], [5.3, 0.3]]]],
  W: [7.4, [[[0.2, 0.3], [1.7, 10], [3.6, 3.4], [5.5, 10], [7.2, 0.3]]]],
  X: [5.4, [[[0.5, 0.3], [4.9, 10]], [[4.9, 0.3], [0.5, 10]]]],
  Y: [5.4, [[[0.4, 0.3], [2.7, 4.5], [5, 0.3]], [[2.7, 4.5], [2.7, 10]]]],
  Z: [5.2, [[[0.5, 0.5], [4.7, 0.4], [0.7, 9.7], [4.9, 9.8]]]],
  "0": [5, [[[2.7, 0.3], [4.1, 1.1], [4.6, 3.4], [4.4, 6.5], [3.5, 8.9], [2.3, 9.9], [1.1, 8.7], [0.6, 6], [0.7, 3.2], [1.5, 1.1], [2.7, 0.4]]]],
  "1": [3.2, [[[1, 2.3], [2.1, 0.4], [2.1, 10]], [[1, 10], [3, 10]]]],
  "2": [4.9, [[[0.8, 2.4], [2, 0.6], [3.8, 0.8], [4.4, 2.7], [3.2, 5.3], [0.8, 9.8], [4.6, 9.8]]]],
  "3": [4.9, [[[0.9, 1.3], [2.9, 0.4], [4.3, 1.7], [3.9, 3.7], [2.5, 4.8], [4.1, 5.5], [4.5, 7.7], [3.4, 9.7], [1.4, 9.6], [0.7, 8.6]]]],
  "4": [5.2, [[[3.4, 10], [3.4, 0.3], [0.6, 7.1], [4.9, 7.1]]]],
  "5": [4.9, [[[4.3, 0.4], [1.1, 0.4], [0.9, 4.3], [3, 3.9], [4.5, 5.5], [4.3, 8.1], [2.7, 9.8], [0.9, 9.3], [0.6, 8.2]]]],
  "6": [5, [[[4.1, 1.6], [2.3, 0.6], [1.1, 2.5], [0.7, 6.1], [1.4, 8.9], [2.9, 9.9], [4.4, 8.7], [4.5, 6.3], [3.2, 4.9], [1.4, 5.5], [0.8, 7]]]],
  "7": [4.7, [[[0.6, 0.4], [4.5, 0.4], [2.5, 10]]]],
  "8": [5, [[[2.5, 4.9], [1.2, 3.6], [1.4, 1.4], [2.7, 0.4], [4, 1.3], [3.9, 3.4], [2.5, 4.9], [1.1, 6.4], [1.3, 8.7], [2.7, 9.9], [4.1, 8.8], [4.2, 6.5], [2.5, 4.9]]]],
  "9": [5, [[[1, 8.4], [2.9, 9.5], [4.2, 7.5], [4.5, 3.8], [3.8, 1.2], [2.3, 0.4], [0.9, 1.4], [0.9, 3.7], [2.1, 5.1], [4, 4.5], [4.5, 3.2]]]],
  " ": [3, []],
  ".": [2, [[[1, 9.5], [1.05, 9.9]]]],
  ",": [2.2, [[[1.3, 8.4], [0.9, 10.9]]]],
  "'": [1.9, [[[1.1, 0.4], [0.8, 2.4]]]],
  "-": [3.3, [[[0.3, 5.2], [3, 5]]]],
  "+": [4.2, [[[2.1, 2.4], [2.1, 7.6]], [[0.5, 5], [3.7, 5]]]],
  "/": [3.4, [[[2.9, 0.4], [0.5, 10]]]],
  "(": [2.7, [[[2.2, 0.4], [1.1, 2.6], [0.9, 5.2], [1.1, 7.8], [2.2, 9.8]]]],
  ")": [2.7, [[[0.5, 0.4], [1.6, 2.6], [1.8, 5.2], [1.6, 7.8], [0.5, 9.8]]]],
  ":": [2, [[[1, 3.4], [1.05, 3.8]], [[1, 8.2], [1.05, 8.6]]]],
  "!": [2, [[[1, 0.4], [1, 6.6]], [[1, 9.5], [1.05, 9.9]]]],
  "?": [4.6, [[[0.9, 2.2], [2, 0.6], [3.8, 0.8], [4.3, 2.7], [3, 4.5], [2.3, 6]], [[2.3, 9.4], [2.35, 9.8]]]],
  "%": [7.6, [[[2, 0.6], [3.1, 1.2], [3, 2.7], [1.9, 3.3], [1, 2.5], [1.1, 1.2], [2, 0.7]], [[6.2, 0.4], [1.4, 9.8]], [[5.6, 6.6], [6.7, 7.2], [6.6, 8.7], [5.5, 9.3], [4.6, 8.5], [4.7, 7.2], [5.6, 6.7]]]],
  "&": [5.8, [[[4.5, 9.8], [2, 6.4], [1.1, 4.6], [1.6, 2.2], [3.1, 1], [4.2, 2], [3.4, 4.2], [1.3, 7], [0.7, 8.8], [2, 9.9], [3.8, 8.6], [5.1, 6.4]]]]
};
function skGlyphAdv(ch) {
  const g = SK_GLYPH[ch];
  return g ? g[0] : 6.2;
}
const SK_REF_GAP = 1.4;
function skGlyphInk(ch) {
  const g = SK_GLYPH[ch];
  if (!g || !g[1].length) return null;
  let mn = 99, mx = -99;
  g[1].forEach((s) => s.forEach((p) => {
    if (p[0] < mn) mn = p[0];
    if (p[0] > mx) mx = p[0];
  }));
  return [mn, mx];
}
function skGlyphLayout(up, size) {
  const u = (size || 17) / 10;
  const strokeU = Math.max(1.05, (size || 17) * 0.125) / u;
  let extra = 0, offsets = [], total = 0;
  for (let pass = 0; pass < 4; pass++) {
    offsets = [];
    let cursor = 0, prevRight = null, ok = true;
    [...up].forEach((ch) => {
      const ink = skGlyphInk(ch);
      if (!ink) {
        offsets.push(cursor);
        cursor += skGlyphAdv(ch);
        prevRight = cursor;
        return;
      }
      let left = cursor + ink[0];
      if (prevRight !== null && left - prevRight < SK_REF_GAP + strokeU + extra) {
        cursor += SK_REF_GAP + strokeU + extra - (left - prevRight);
        left = cursor + ink[0];
      }
      if (prevRight !== null && left - prevRight < SK_REF_GAP + strokeU) ok = false;
      offsets.push(cursor);
      prevRight = cursor + ink[1];
      cursor += skGlyphAdv(ch);
    });
    total = prevRight === null ? cursor : prevRight + 0.6;
    if (ok) break;
    extra += 0.4;
  }
  return { offsets, total };
}
function skTextUnits(t2) {
  return skGlyphLayout(String(t2 || "").toUpperCase(), 17).total / 10;
}
function skGlyphStroke(pts, cx, y, u, seed, w, delay) {
  const raw = [];
  for (let i = 0; i < pts.length; i++) {
    if (i) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 2.6));
      for (let s = 1; s < n; s++) raw.push([ax + (bx - ax) * s / n, ay + (by - ay) * s / n]);
    }
    raw.push(pts[i]);
  }
  const P = raw.map(([gx, gy], pi) => [cx + (gx + Math.sin(seed * 0.41 + pi * 0.85) * 0.1) * u, y - (10 - gy + Math.cos(seed * 0.57 + pi * 0.75) * 0.1) * u]);
  if (P.length < 2) return "";
  const len = P.reduce((a, p, i) => i ? a + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : a, 0);
  if (len < u * 0.8) {
    const [mx, my] = P[Math.floor(P.length / 2)];
    return `<circle class="sk-letter-draw" style="animation-delay:${delay}ms" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="${(w * 0.55).toFixed(2)}" fill="#000000"/>`;
  }
  return `<path class="sk-letter-draw" style="animation-delay:${delay}ms" pathLength="100" d="${skSmoothD(P)}" fill="none" stroke="#000000" stroke-width="${w.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function skGlyphText(x, y, t2, size, seed, anchor, cls) {
  const up = String(t2 || "").toUpperCase();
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
    if (!g) {
      out += `<text x="${(cursor + adv / 2).toFixed(1)}" y="${y}" font-size="${size}" font-weight="600" text-anchor="middle" fill="#000000">${mEsc(ch)}</text>`;
      return;
    }
    const vs = 1 + skJ(sd + ci * 3, 0.03);
    const rot = skJ(sd + ci * 11, 0.9) * Math.PI / 180;
    const shift = skJ(sd + ci * 5, 0.18);
    const w = Math.max(1.05, size * 0.125) * (1 + skJ(sd + ci * 13, 0.05));
    const ccx = cursor + adv / 2, ccy = y - 5 * u;
    const rotP = (px, py) => {
      const dx = px - ccx, dy = py - ccy;
      return [ccx + dx * Math.cos(rot) - dy * Math.sin(rot), ccy + dx * Math.sin(rot) + dy * Math.cos(rot)];
    };
    g[1].forEach((stroke, si) => {
      const pts = stroke.map(([gx, gy]) => rotP(cursor + gx * u, y - (10 - gy) * u * vs + shift * u));
      out += skGlyphStroke(pts.map((p) => [(p[0] - cursor) / u, 10 - (y - p[1]) / u]), cursor, y, u, sd + ci * 31 + si * 7, w, ci * 55 + si * 25);
    });
  });
  return `<g class="sk-glyph-text${cls ? " " + cls : ""}" role="img" aria-label="${mEsc(String(t2 || ""))}">${out}</g>`;
}
function skText(x, y, t2, size, seed, anchor) {
  return skGlyphText(x, y, String(t2 || "").toUpperCase(), size, seed, anchor);
}
function skTitleUnits(t2) {
  const SMALL = /* @__PURE__ */ new Set(["A", "AN", "THE", "IS", "OF", "TO", "IN", "ON", "AND", "OR", "FOR"]);
  return String(t2 || "").toUpperCase().split(/\s+/).filter(Boolean).reduce((a, w) => a + skTextUnits(w) * (SMALL.has(w) ? 0.74 : 1.14) + 0.55, 0);
}
function skTitleWidthAt(t2, size) {
  const SMALL = /* @__PURE__ */ new Set(["A", "AN", "THE", "IS", "OF", "TO", "IN", "ON", "AND", "OR", "FOR"]);
  const words = String(t2 || "").toUpperCase().split(/\s+/).filter(Boolean);
  return words.reduce((a, w) => {
    const sf = size * (SMALL.has(w) ? 0.74 : 1.14);
    return a + skGlyphLayout(w, sf).total * (sf / 10);
  }, 0) + Math.max(0, words.length - 1) * size * 0.55;
}
function skTitleFitSize(t2) {
  let size = Math.max(18, Math.min(32, Math.floor(330 / Math.max(1, skTitleUnits(t2)))));
  while (size > 10 && skTitleWidthAt(t2, size) > 330) size -= 1;
  return size;
}
function skTitleText(x, y, t2, size, seed) {
  const SMALL = /* @__PURE__ */ new Set(["A", "AN", "THE", "IS", "OF", "TO", "IN", "ON", "AND", "OR", "FOR"]);
  const words = String(t2 || "").toUpperCase().split(/\s+/).filter(Boolean);
  const widths = words.map((w) => skTextUnits(w) * size * (SMALL.has(w) ? 0.74 : 1.14));
  const total = widths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * size * 0.55;
  let cursor = x - total / 2, out = "";
  words.forEach((w, wi) => {
    out += skGlyphText(cursor, y, w, size * (SMALL.has(w) ? 0.74 : 1.14), (seed || 1) + wi * 97, "start", "sk-title");
    cursor += widths[wi] + size * 0.55;
  });
  return out;
}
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
const SK_STYLE_CANDIDATES = [
  { id: "mechblueprint3d", name: "3D blueprint", topicTypes: ["mechanical", "how-it-works", "engine", "machine"], renderer: "mech-blueprint-3d", sourcePatterns: ["blueprint grid", "isometric projection", "exploded view", "dimension callouts"], originalTemplate: true, motionFitting: true, gates: { meaning: true, overlap: true, letters: true, titleFit: true, liveMotion: true }, signature: "bp-grid-iso-cutaway-callouts" }
];
function skStyleCandidateVerdict(c, library) {
  const reasons = [];
  if (!c || !c.id || !c.name || !c.renderer) reasons.push("metadata");
  if (!c || !Array.isArray(c.topicTypes) || !c.topicTypes.length) reasons.push("topic-types");
  if (!c || !Array.isArray(c.sourcePatterns) || !c.sourcePatterns.length) reasons.push("research");
  if (!c || c.originalTemplate !== true) reasons.push("original-template");
  const g = c && c.gates || {};
  for (const k of ["meaning", "overlap", "letters", "titleFit"]) if (g[k] !== true) reasons.push(k);
  if (c && c.motionFitting && g.liveMotion !== true) reasons.push("liveMotion");
  const sig = String(c && (c.signature || c.id) || "");
  if ((library || []).some((s) => s.id === (c && c.id) || s.signature === sig)) reasons.push("duplicate");
  return { adopted: reasons.length === 0, reasons };
}
function skAdoptStyles(candidates) {
  const library = [], rejected = [];
  for (const c of candidates || []) {
    const v = skStyleCandidateVerdict(c, library);
    if (v.adopted) library.push(c);
    else rejected.push({ id: c && c.id || "", reasons: v.reasons });
  }
  return { library, rejected };
}
const SK_ADOPTED_STYLES = skAdoptStyles(SK_STYLE_CANDIDATES).library;
function skAdoptedStyleForTopic(topic) {
  const s = String(topic || "").toLowerCase();
  return SK_ADOPTED_STYLES.find((st) => st.topicTypes.some((t2) => s.includes(t2)) || st.id === "mechblueprint3d" && /bike|engine|motor|pump|machine|vehicle|car|scooter/.test(s)) || null;
}
function skStepText(step) {
  return `${step && step.head || ""} ${step && step.line || ""}`.toLowerCase();
}
function skArcOf(step) {
  return String(step && (step.arc || step.phase) || "").toLowerCase();
}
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
  const clampTotal = (b) => Math.max(4, Math.min(10, Math.round(b) || 10));
  let m = /(\d+)\s*(?:of|\/)\s*(\d+)/.exec(s);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]);
    if (b > 10) return { total: 10, filled: Math.max(0, Math.min(10, Math.round(a / b * 10))) };
    const total = clampTotal(b);
    return { total, filled: Math.max(0, Math.min(total, a)) };
  }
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
  const line = String(step && step.line || "");
  const caps = line.split(/\s+/).find((w) => {
    const clean = w.replace(/[^A-Za-z]/g, "");
    return clean.length >= 3 && clean === clean.toUpperCase();
  });
  if (caps) return caps.replace(/[^A-Za-z0-9%]/g, "");
  const STOP = /* @__PURE__ */ new Set(["the", "a", "an", "is", "are", "of", "to", "in", "on", "and", "or", "it", "its", "this", "that", "with", "from"]);
  const words = `${step && step.head || ""} ${line}`.split(/[^A-Za-z0-9%]+/).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase()));
  words.sort((a, b) => b.length - a.length);
  return words[0] || "POINT";
}
function skEvidenceNumber(step) {
  const s = `${step && step.head || ""} ${step && step.line || ""}`;
  const m = /(\d+(?:\.\d+)?\s*(?:%|percent))|(\b\d{4}\b)|(\b\d+(?:\.\d+)?\b)/i.exec(s);
  return m ? m[0].replace(/\s+/g, "") : "";
}
function skStyleForStep(step, ctx) {
  const explicit = String(step && (step.styleCode || step.catalogStyle) || "").toUpperCase();
  if (SK_STYLE_CATALOG[explicit]) return explicit;
  const s = skStepText(step), arc = skArcOf(step);
  const index = ctx && Number.isFinite(ctx.index) ? ctx.index : step && Number.isFinite(step.index) ? step.index : -1;
  const total = ctx && Number.isFinite(ctx.total) ? ctx.total : step && Number.isFinite(step.total) ? step.total : 0;
  if (step && step.opening || /opening|title|chapter|intro/.test(arc) || index === 0 || /\bwelcome\b|chapter (one|two|three|1|2|3)/.test(s)) return "W";
  if (/recap/.test(arc) || /\brecap\b|summary|main points|remember all|all together|whole picture|zoom out|poster/.test(s)) return /poster|whole picture|zoom out|final board/.test(s) || total > 1 && index === total - 1 ? "M" : "B";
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
  for (const [id, r] of named) {
    const m = r.exec(s);
    if (m && m.index < bestAt) {
      best = id;
      bestAt = m.index;
    }
  }
  return best;
}
function skStickIdentity(step) {
  return skNamedIdentity(step) || (/\b(she|her)\b/.test(skStepText(step)) ? "girl" : "");
}
function skLectureIdentities(steps) {
  let female = "", male = "";
  return (steps || []).map((step) => {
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
    ["gesture", /say|talk|explain|cheppu|matladu|ask|adugu/]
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
    out += skHandCircle(hx - 3.4 * u, hy - 1 * u, 3.2 * u, 3.2 * u, seed + 21, false) + skHandCircle(hx + 3.4 * u, hy - 1 * u, 3.2 * u, 3.2 * u, seed + 23, false) + skHandEls(`M${hx - 0.6 * u} ${hy - 1 * u} L${hx + 0.6 * u} ${hy - 1 * u}`, seed + 25, 2.2);
  }
  out += skHandCircle(hx - 3 * u, hy - 1 * u, 0.9 * u, 0.9 * u, seed + 27, true) + skHandCircle(hx + 3 * u, hy - 1 * u, 0.9 * u, 0.9 * u, seed + 29, true);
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
  const poseName = opts && opts.pose || skStickPose(step);
  const pose = SK_POSE_LIBRARY[poseName] || SK_POSE_LIBRARY.stand;
  const act = pose.action || skStickAction(step);
  const identity = opts && opts.identity || step && step._skIdentity || skStickIdentity(step);
  const P = pose.points, seed = Math.round(cx * 3 + cy * 7 + ds + poseName.length * 11);
  const seg = (a, b, c, sd) => skHandEls(`M${a[0]} ${a[1]} L${b[0]} ${b[1]} L${c[0]} ${c[1]}`, seed + sd, 2.6);
  const marks = skStickIdentityMarks(identity, P.head, P.shoulder, P.hip, seed, false);
  const head = `<g class="sk-stick-head">${skHandCircle(P.head[0], P.head[1], SK_STICK.headR, SK_STICK.headR, seed + 5, false)}${skStickFace(pose.face, P.head[0], P.head[1], identity, seed, false)}${marks.headMarks}</g>`;
  const bubble2 = poseName === "think" ? skHandCircle(73, 15, 6, 5.4, seed + 51, false) + skHandCircle(63, 26, 2, 2, seed + 53, true) : "";
  const body = `<g class="sk-stick sk-stick-${act} sk-pose-${poseName}" data-action="${act}" data-pose="${poseName}" data-identity="${identity}">${head}${skHandEls(`M${P.neck[0]} ${P.neck[1]} L${P.hip[0]} ${P.hip[1]}`, seed + 7, 2.6)}${marks.bodyMarks}<g class="sk-limb sk-arm-l">${seg(P.shoulder, P.elbowL, P.handL, 9)}</g><g class="sk-limb sk-arm-r">${seg(P.shoulder, P.elbowR, P.handR, 11)}</g><g class="sk-limb sk-leg-l">${seg(P.hip, P.kneeL, P.footL, 13)}</g><g class="sk-limb sk-leg-r">${seg(P.hip, P.kneeR, P.footR, 15)}</g>${bubble2}</g>`;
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
function skKineticSize(keyword, ds) {
  return Math.max(11, Math.min(ds * 0.42, (ds - 14) / Math.max(1, skTextUnits(keyword))));
}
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
  if (!look || look.ink === "#000000" && look.accent === "#000000") return svg;
  return String(svg).replace(/class="sk-draw"/g, 'class="sk-draw sk-col"').replace(/class="sk-letter-draw"/g, 'class="sk-letter-draw sk-col"').replace(/class="([^"]*)"([^>]*?)fill="#000000"/g, 'class="$1 sk-colf"$2fill="#000000"');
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
    case "A":
      return skStageGroup(dr, bg + skStageRect(6, 6, 88, 88, 8, "none", "#3A3A46", 1) + skStageCircle(12, 12, 3, look.accent, "none") + skStageRect(18, 10.5, 24, 3, 1.5, "#9A9AA5", "none"));
    case "B":
      return skStageGroup(dr, bg + skHandEls(skFrameD(4, 4, 96, 96, 4), seed, 2.2) + skStageRect(26, 7, 48, 9, 2, "#FFFFFF", "#000000", 1.8) + skStagePath("M12 11 L13.4 14.6 L17 14.8 L14.2 16.9 L15 20.4 L12 18.4 L9 20.4 L9.8 16.9 L7 14.8 L10.6 14.6 Z", "#000000", 1, "#000000") + skStagePath("M88 11 L89.4 14.6 L93 14.8 L90.2 16.9 L91 20.4 L88 18.4 L85 20.4 L85.8 16.9 L83 14.8 L86.6 14.6 Z", "#000000", 1, "#000000"));
    case "C":
      return skStageGroup(dr, bg + skStagePath("M6 28 L94 28 M6 48 L94 48 M6 68 L94 68 M6 88 L94 88", "#C7DCEA", 1) + `<g transform="rotate(-24 82 82)"><rect x="78" y="58" width="7" height="27" rx="2" style="fill:#2B2B2B;stroke:#2B2B2B"/><path d="M78 85 L81.5 93 L85 85 Z" style="fill:#2B2B2B"/></g><ellipse cx="87" cy="90" rx="10" ry="6.5" style="fill:#F2C9A8;stroke:#B98A5E;stroke-width:1.4"/>`);
    case "D":
      return skStageGroup(dr, bg + skStageRect(4, 62, 26, 20, 5, "#FDE8D7", look.frame, 1.6) + skStageRect(37, 62, 26, 20, 5, "#D7EBFD", look.frame, 1.6) + skStageRect(70, 62, 26, 20, 5, "#DDF3E4", look.frame, 1.6) + skStagePath("M30 72 L37 72 M63 72 L70 72 M34 68 L37.5 72 L34 76 M67 68 L70.5 72 L67 76", look.accent, 2.2) + skStageCircle(17, 72, 3, look.accent, "none") + skStageCircle(50, 72, 3, look.accent, "none") + skStageCircle(83, 72, 3, look.accent, "none"));
    case "E": {
      const cols = ["#CD3E40", "#2E86DE", "#2FA37C", "#8E6CC8"], ends = [[16, 18], [84, 18], [16, 82], [84, 82]];
      let out = bg;
      ends.forEach((e, k) => {
        out += skStagePath(`M50 50 Q${(50 + e[0]) / 2 + (k % 2 ? 6 : -6)} ${(50 + e[1]) / 2} ${e[0]} ${e[1]}`, cols[k], 3) + skStageCircle(e[0], e[1], 5, cols[k], "none");
      });
      return skStageGroup(dr, out + skStageCircle(50, 50, 12, "#F2B60E", look.ink, 1.8));
    }
    case "F":
      return skStageGroup(dr, bg + skStageRect(30, 6, 40, 20, 4, "#DCEBFA", look.ink, 1.8) + skStagePath("M50 34 L66 46 L50 58 L34 46 Z", look.ink, 1.8, "#FFF3D6") + skStageRect(30, 66, 40, 20, 4, "#DDF3E4", look.ink, 1.8) + skStagePath("M50 26 L50 34 M50 58 L50 66 M47 62 L50 66 L53 62", look.accent, 2.2));
    case "G":
      return skStageGroup(dr, bg + skStageRect(6, 53, 88, 3, 1.5, look.accent, "none") + skStageCircle(16, 54.5, 4, look.ink, "none") + skStageCircle(38, 54.5, 4, look.accent, "none") + skStageCircle(62, 54.5, 4, look.ink, "none") + skStageCircle(84, 54.5, 4, look.accent, "none") + skStageRect(8, 34, 16, 10, 3, "#FFF3D6", look.frame, 1.4) + skStageRect(30, 62, 16, 10, 3, "#FFF3D6", look.frame, 1.4) + skStageRect(54, 34, 16, 10, 3, "#FFF3D6", look.frame, 1.4) + skStageRect(76, 62, 16, 10, 3, "#FFF3D6", look.frame, 1.4));
    case "H":
      return skStageGroup(dr, bg + skStageCircle(38, 50, 26, "#2FA37C", look.ink, 1.8, 0.3) + skStageCircle(62, 50, 26, "#F2B60E", look.ink, 1.8, 0.38));
    case "I":
      return skStageGroup(dr, bg + skStagePath("M20 8 L20 92 M40 8 L40 92 M60 8 L60 92 M80 8 L80 92 M8 20 L92 20 M8 40 L92 40 M8 60 L92 60 M8 80 L92 80", "#D5DCE8", 1) + skStagePath("M12 88 L12 12 M12 88 L90 88", look.ink, 2) + skStagePath("M16 78 L38 60 L60 42 L84 18", look.accent, 3.2) + skStageCircle(16, 78, 3, look.accent, "none") + skStageCircle(38, 60, 3, look.accent, "none") + skStageCircle(60, 42, 3, look.accent, "none") + skStageCircle(84, 18, 3, look.accent, "none"));
    case "J": {
      const fills = ["#CD3E40", "#E8833A", "#F2B60E", "#2FA37C"], ws = [30, 48, 66, 84];
      let out = bg;
      ws.forEach((w, k) => {
        const y1 = 14 + k * 18, y2 = y1 + 16;
        out += skStagePath(`M${50 - w / 2 + 4} ${y1} L${50 + w / 2 - 4} ${y1} L${50 + w / 2} ${y2} L${50 - w / 2} ${y2} Z`, "#FFFFFF", 1.5, fills[k]);
      });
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
    case "M":
      return skStageGroup(dr, bg + skStageRect(26, 4, 48, 10, 3, look.accent, "none") + skStageRect(5, 18, 42, 30, 4, "#FDE8D7", "none") + skStageRect(53, 14, 42, 26, 4, "#D7EBFD", "none") + skStageRect(8, 54, 38, 32, 4, "#DDF3E4", "none") + skStageRect(54, 48, 42, 38, 4, "#FDE3E3", "none"));
    case "N":
      return skStageGroup(dr, bg + skStageRect(6, 38, 24, 24, 4, "#D7EBFD", look.ink, 1.8) + skStageRect(38, 38, 24, 24, 4, "#DDF3E4", look.ink, 1.8) + skStageRect(70, 38, 24, 24, 4, "#FDE8D7", look.ink, 1.8) + skStagePath("M30 50 L38 50 M62 50 L70 50 M35 46 L39 50 L35 54 M67 46 L71 50 L67 54", look.accent, 2.2) + skStageCircle(18, 50, 3, look.ink, "none") + skStageCircle(50, 50, 6, "none", look.ink, 1.8) + skStagePath("M76 50 L80 55 L88 44", "#2FA37C", 2.6));
    case "O":
      return skStageGroup(dr, bg + skStagePath("M50 20 A30 30 0 0 1 80 50", "#2E86DE", 13) + skStagePath("M80 50 A30 30 0 0 1 50 80", "#2FA37C", 13) + skStagePath("M50 80 A30 30 0 0 1 20 50", "#F2B60E", 13) + skStagePath("M20 50 A30 30 0 0 1 50 20", "#CD3E40", 13) + skStagePath("M74 42 L82 52 L72 54 Z", "#2E86DE", 1, "#2E86DE") + skStageCircle(50, 50, 9, "#FFFFFF", look.ink, 1.8));
    case "P":
      return skStageGroup(dr, bg + skStageRect(8, 84, 84, 2, 1, look.frame, "none"));
    case "Q":
      return skStageGroup(dr, bg + skStagePath("M10 90 L90 90 M20 86 L20 90 M35 86 L35 90 M50 86 L50 90 M65 86 L65 90 M80 86 L80 90", look.frame, 1.4));
    case "R":
      return skStageGroup(dr, bg + skStageRect(8, 36, 84, 26, 4, look.accent, "none", 0, 0.9));
    case "S":
      return skStageGroup(dr, skStagePath("M16 18 L34 13 L52 18 L70 13 L86 20 L82 38 L88 55 L82 72 L86 84 L66 79 L48 86 L30 80 L14 85 L18 66 L12 50 L18 34 Z", look.frame, 1.8, look.bg) + `<g transform="rotate(-18 22 14)"><rect x="12" y="9" width="20" height="9" style="fill:#F2D492;opacity:.85"/></g><g transform="rotate(16 80 14)"><rect x="70" y="9" width="20" height="9" style="fill:#F2D492;opacity:.85"/></g>` + skStageRect(24, 24, 52, 52, 2, "#FFFFFF", look.frame, 1.4));
    case "T":
      return skStageGroup(dr, skStageRect(1, 1, 49, 98, 6, "#FDE3E3", "none") + skStageRect(50, 1, 49, 98, 6, "#D7EBFD", "none") + skStageRect(49.2, 1, 1.6, 98, 0, look.ink, "none") + skStageCircle(50, 50, 10, "#FFFFFF", look.ink, 1.8) + skGlyphText(50, 54, "VS", 10, seed + 5));
    case "U":
      return skStageGroup(dr, bg + skStagePath("M12 82 C30 60 24 44 44 40 C64 36 58 22 80 16", look.ink, 2.6, "none", "5 4") + skStageCircle(12, 82, 3.4, look.accent, "none") + skStageCircle(44, 40, 3.4, look.accent, "none") + skStageCircle(80, 16, 3.4, look.accent, "none") + skStagePath("M80 16 L80 4", look.ink, 2) + skStagePath("M80 4 L90 7 L80 10 Z", look.accent, 1, look.accent));
    case "V":
      return skStageGroup(dr, skStageRect(8, 8, 84, 84, 5, look.bg, look.frame, 1.8) + skStagePath("M74 8 L92 26 L74 26 Z", look.frame, 1.4, "#F2DFA8") + skStageRect(18, 20, 34, 3, 1.5, look.accent, "none"));
    case "W":
      return skStageGroup(dr, bg + skStageRect(9, 9, 82, 82, 3, "none", look.frame, 1.2) + skStageRect(1, 1, 8, 8, 0, look.accent, "none") + skStageRect(91, 1, 8, 8, 0, look.accent, "none") + skStageRect(1, 91, 8, 8, 0, look.accent, "none") + skStageRect(91, 91, 8, 8, 0, look.accent, "none"));
    case "X":
      return skStageGroup(dr, skStageCircle(50, 50, 47, "#FFE3D3", look.frame, 1.4));
    default:
      return skStageGroup(dr, bg);
  }
}
function skStyleSvg(fm, step, dr, i) {
  const seed = Math.round(dr.cx * 3 + dr.cy * 7 + (i || 0) * 31 + fm.style.charCodeAt(0));
  switch (fm.style) {
    case "A":
      return skStickman(step, dr.cx, dr.cy + 2, dr.ds * 0.72, { pose: fm.pose, identity: fm.identity });
    case "C":
      return skConcreteSvg(fm, step, dr, 0.92) + `<g class="sk-marker-tip" style="--sk-tip-x:${(dr.ds - 20).toFixed(1)}px;--sk-tip-y:${(dr.ds * 0.42).toFixed(1)}px"><path class="sk-draw" pathLength="100" d="M${(dr.x1 + 7).toFixed(1)} ${(dr.y1 + 9).toFixed(1)} L${(dr.x1 + 14).toFixed(1)} ${(dr.y1 + 3).toFixed(1)}" fill="none" stroke="#000000" stroke-width="2.4" stroke-linecap="round"/><circle cx="${(dr.x1 + 7).toFixed(1)}" cy="${(dr.y1 + 9).toFixed(1)}" r="2.6" fill="#000000"/></g>`;
    case "D":
      return skConcreteSvg(fm, step, dr, 0.5, 0, -0.16);
    case "E":
      return fm.vis === "mindmap" ? skDoodle("spark", dr.cx, dr.cy, dr.ds * 0.3) : skConcreteSvg(fm, step, dr, 0.3);
    case "F":
      return skConcreteSvg(fm, step, dr, 0.32, 0, -0.26);
    case "G":
      return fm.vis !== "timeline" ? skConcreteSvg(fm, step, dr, 0.3, 0.22, -0.22) : "";
    case "H":
      return skDoodle("venn", dr.cx, dr.cy, dr.ds * 0.96) + (fm.vis !== "venn" ? skConcreteSvg(fm, step, dr, 0.3) : "");
    case "I":
      return "";
    case "J":
      return "";
    case "K": {
      if (fm.variant === "scale") return skLocalGroup(dr, skHandEls("M24 34 L76 26 M50 30 L50 72 M24 34 L14 54 L34 54 Z M76 26 L66 46 L86 46 Z M36 82 L64 82 L56 72 L44 72 Z", seed, 2.5));
      if (fm.variant === "chain") return skLocalGroup(dr, skHandCircle(21, 50, 10, 7, seed + 3, false) + skHandCircle(35, 50, 10, 7, seed + 5, false) + skHandCircle(65, 50, 10, 7, seed + 7, false) + skHandCircle(79, 50, 10, 7, seed + 9, false) + skHandEls("M47 37 L53 45 L47 53 L53 61", seed + 11, 2.5));
      if (fm.variant === "mirror") return skLocalGroup(dr, skHandCircle(50, 42, 24, 30, seed + 3, false) + skHandEls("M50 72 L50 84 M36 86 L64 86", seed + 5, 2.5) + skStickFace(/sad|tears/.test(skStepText(step)) ? "sad" : "viewer", 50, 42, fm.identity, seed, false));
      if (fm.variant === "seedtree") return skDoodle("seed", dr.cx - dr.ds * 0.22, dr.cy + dr.ds * 0.08, dr.ds * 0.42) + skLocalGroup(dr, skHandEls("M38 58 C46 49 54 49 62 58 M58 52 L63 58 L56 60", seed, 2.4)) + skDoodle("tree", dr.cx + dr.ds * 0.2, dr.cy - dr.ds * 0.02, dr.ds * 0.52);
      if (fm.variant === "iceberg") return "";
      return skDoodle(fm.variant === "bridge" ? "bridge" : "mountain", dr.cx, dr.cy, dr.ds * 0.96);
    }
    case "L": {
      const count = /before|after|then|dialogue|story/.test(skStepText(step)) ? 3 : 2;
      const panels = count === 3 ? [[7, 28], [36, 28], [65, 28]] : [[10, 38], [52, 38]];
      const poses = ["stand", fm.pose || "point", /sad|adjust/.test(skStepText(step)) ? "head-down" : "chest-out"];
      let out = skLocalGroup(dr, panels.map((p, pi) => skHandEls(skFrameD(p[0], 20, p[0] + p[1], 80, 4), seed + pi * 7, 2.4)).join(""));
      panels.forEach((p, pi) => {
        out += skStickman(step, dr.x1 + dr.ds * (p[0] + p[1] / 2) / 100, dr.y1 + dr.ds * 0.5, dr.ds * (count === 3 ? 0.34 : 0.42), { pose: poses[pi], identity: fm.identity });
      });
      if (/\b(say|asks|talk|question)\b/.test(skStepText(step))) out += skDoodle("speech", dr.x1 + dr.ds * (panels[1][0] + panels[1][1] - 4) / 100, dr.y1 + dr.ds * 0.3, dr.ds * 0.18);
      return out;
    }
    case "M":
      return skLocalGroup(dr, skHandEls(skFrameD(14, 11, 86, 29, 4) + " " + skFrameD(56, 39, 85, 63, 4) + " M20 78 L44 78 M24 78 L24 68 M34 78 L34 62 M44 78 L44 70 M44 50 L56 50 M70 63 L52 72", seed, 2.4) + skHandCircle(30, 50, 13, 13, seed + 3, false)) + skConcreteSvg(fm, step, dr, 0.32, -0.2, 0);
    case "N":
      return "";
    case "O":
      return skConcreteSvg(fm, step, dr, 0.26);
    case "P": {
      const c = fm.counts || { total: 10, filled: 5 };
      let out = "";
      const spacing = c.total === 1 ? 80 : 80 / (c.total - 1), hw = Math.min(4, spacing * 0.34), hr = Math.min(3.1, spacing * 0.3);
      for (let k = 0; k < c.total; k++) {
        const x = c.total === 1 ? 50 : 10 + k * spacing;
        const filled = k < c.filled;
        out += `<g class="sk-count" style="animation-delay:${(k * 0.15).toFixed(2)}s">` + skHandCircle(x, 46, hr, hr, seed + k * 7, filled) + skHandEls(`M${x.toFixed(1)} 52 L${x.toFixed(1)} 66 M${x.toFixed(1)} 57 L${(x - hw).toFixed(1)} 63 M${x.toFixed(1)} 57 L${(x + hw).toFixed(1)} 63 M${x.toFixed(1)} 66 L${(x - hw).toFixed(1)} 80 M${x.toFixed(1)} 66 L${(x + hw).toFixed(1)} 80`, seed + k * 11, filled ? 2.6 : 2.1) + `</g>`;
      }
      return skLocalGroup(dr, out);
    }
    case "Q": {
      if (fm.variant === "balance") return skDoodle("scale", dr.cx, dr.cy, dr.ds * 0.96);
      if (fm.variant === "numberline") {
        const num2 = Number((/(\d+(?:\.\d+)?)/.exec(skStepText(step)) || [0, 5])[1]);
        const x = 14 + Math.max(0, Math.min(10, num2)) * 7.2;
        return skLocalGroup(dr, skHandEls("M12 58 L88 58 M82 52 L90 58 L82 64 M20 52 L20 64 M36 52 L36 64 M52 52 L52 64 M68 52 L68 64 M84 52 L84 64", seed, 2.5) + skHandCircle(x, 58, 3.4, 3.4, seed + 3, true));
      }
      const s = skStepText(step);
      let num = 1, den = 2;
      const m = /(\d+)\s*\/\s*(\d+)/.exec(s);
      if (m) {
        num = Number(m[1]);
        den = Number(m[2]);
      } else if (/three quarters/.test(s)) {
        num = 3;
        den = 4;
      } else if (/quarter/.test(s)) {
        num = 1;
        den = 4;
      } else if (/third/.test(s)) {
        num = 1;
        den = 3;
      }
      den = Math.max(2, Math.min(8, den));
      num = Math.max(0, Math.min(den, num));
      let out = "";
      for (let k = 0; k < den; k++) {
        const x1 = 12 + k * (76 / den), x2 = 12 + (k + 1) * (76 / den);
        const d = skHandD(`M${x1.toFixed(1)} 38 L${x2.toFixed(1)} 38 L${x2.toFixed(1)} 62 L${x1.toFixed(1)} 62 Z`, seed + k * 7, 1);
        out += `<path class="${k < num ? "sk-draw sk-fillbar" : "sk-draw"}" style="animation-delay:${(k * 0.18).toFixed(2)}s" pathLength="100" d="${d}" fill="${k < num ? "#000000" : "none"}" stroke="#000000" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      return skLocalGroup(dr, out);
    }
    case "R": {
      const kw = fm.keyword || "POINT";
      const size = skKineticSize(kw, dr.ds);
      const w = skTextUnits(kw) * size;
      return skGlyphText(dr.cx, dr.cy + size * 0.36, kw, size, seed) + `<path class="sk-draw" pathLength="100" d="${skHandD(`M${(dr.cx - w / 2).toFixed(1)} ${(dr.cy + size * 0.58).toFixed(1)} L${(dr.cx + w / 2).toFixed(1)} ${(dr.cy + size * 0.58).toFixed(1)}`, seed + 3, 1.1)}" fill="none" stroke="#000000" stroke-width="2.2" stroke-linecap="round"/>`;
    }
    case "S":
      return skLocalGroup(dr, skHandEls("M16 18 L34 13 L52 18 L70 13 L86 20 L82 38 L88 55 L82 72 L86 84 L66 79 L48 86 L30 80 L14 85 L18 66 L12 50 L18 34 Z M24 16 L34 24 M76 16 L66 24", seed, 2.4)) + skConcreteSvg(fm, step, dr, 0.52);
    case "T":
      return skDoodle("compare", dr.cx, dr.cy, dr.ds * 0.96);
    case "U":
      return /\b(girl|boy|woman|man|person|she|he)\b/.test(skStepText(step)) ? skStickman(step, dr.cx - dr.ds * 0.28, dr.cy + dr.ds * 0.27, dr.ds * 0.3, { pose: "walk", identity: fm.identity }) : "";
    case "V": {
      const txt = fm.evidence || fm.keyword || "STUDY";
      const size = Math.max(11, Math.min(dr.ds * 0.34, dr.ds * 0.58 / Math.max(1, skTextUnits(txt))));
      return skGlyphText(dr.cx, dr.cy + 2, txt, size, seed + 5);
    }
    /* v188: no SOURCE overlay text — it sat on the step label and made both unreadable */
    case "W":
      return skConcreteSvg(fm, step, dr, 0.58);
    case "X":
      return skCloseupSvg(step, dr, fm);
    default:
      return skConcreteSvg(fm, step, dr, 0.96);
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
    ["scene", "scene", "sway", /scene|village|mountain scene|place scene/]
  ];
  const legacy = F.find((f) => f[3].test(s));
  const vis0 = boardVisKind(s) || step.vis || "person";
  const A = { sun: "rise", vapour: "rise", rain: "fall", snow: "fall", water: "flow", river: "flow", gear: "spin", cycle: "spin", plant: "grow", sprout: "grow", tree: "grow", seed: "grow", person: "bounce", behavior: "bounce", emotion: "bounce", heart: "pulse", idea: "pulse", thought: "pulse", star: "pulse", spark: "pulse", bird: "wave", fish: "wave", fire: "pulse", clock: "spin", chart: "grow", battery: "pulse" };
  let form = cat.form, vis = vis0, anim = legacy && legacy[2] || A[vis0] || "sway";
  if (["A", "X", "L"].includes(style)) {
    vis = "person";
    anim = "stick";
  } else if (style === "J") {
    vis = "pyramid";
    anim = "grow";
  } else if (style === "K") {
    vis = meta.variant;
    anim = meta.variant === "seedtree" ? "grow" : "morph";
  } else if (style === "N") {
    vis = "pipeline";
    anim = "flow";
  } else if (style === "P") {
    vis = "pictogram";
    anim = "grow";
  } else if (style === "Q") {
    vis = "math";
    anim = "grow";
  } else if (style === "R") {
    vis = "kinetic";
    anim = "pulse";
  } else if (style === "T") {
    vis = "compare";
    anim = "sway";
  } else if (style === "V") {
    vis = "evidence";
    anim = "pulse";
  } else if (["E", "G", "H", "I", "O", "U"].includes(style)) {
    if (vis0 === "person" || vis0 === "scene") vis = cat.doodle;
  } else if (style === "F" || style === "D") anim = "flow";
  return { form, vis, anim, action: skStickAction(step), style, styleName: cat.name, variant: meta.variant, keyword: meta.keyword, counts: meta.counts, evidence: meta.evidence, pose: skStickPose(step), identity: step && step._skIdentity || skStickIdentity(step) };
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
  let inner;
  if (n.lh != null) {
    if (["P", "Q", "R", "A", "X", "L", "V"].includes(fm.style)) inner = skStyleSvg(fm, step, dr, i);
    else if (fm.style === "K") inner = fm.variant === "iceberg" ? skDoodle("iceberg", dr.cx, dr.cy, dr.ds * 0.96) : skStyleSvg(fm, step, dr, i);
    else if (fm.style === "H") inner = skDoodle("venn", dr.cx, dr.cy, dr.ds * 0.96);
    else if (fm.style === "T") inner = skDoodle("compare", dr.cx, dr.cy, dr.ds * 0.96);
    else if (fm.style === "U") inner = skDoodle("journey", dr.cx, dr.cy, dr.ds * 0.96) + skStyleSvg(fm, step, dr, i);
    else inner = skConcreteSvg({ ...fm, vis: fm.vis === "pipeline" ? "flowchart" : fm.vis }, step, dr, 0.96);
  } else inner = skStyleStage(fm, dr, i) + skRecolor(skStyleSvg(fm, step, dr, i), look);
  const draw = `<g class="sk-anim sk-anim-${fm.anim}" data-form="${fm.form}" data-style="${fm.style}" style="--sk-ink:${n.lh != null ? "#000000" : look.ink};--sk-accent:${n.lh != null ? "#000000" : look.accent}">${inner}</g>`;
  const talk = ["person", "behavior", "emotion", "speech", "thought", "portrait"].includes(vis) || /\b(say|says|ask|asks|talk|question|cheppu|adugu)\b/i.test(String(step.line || ""));
  const bubble2 = n.lh == null && talk && vis !== "speech" && !["L", "M", "N", "P", "Q", "R", "V", "W"].includes(fm.style) ? skDoodle("speech", dr.cx + dr.ds / 2 + 13, dr.cy - 16, 19) : "";
  return draw + bubble2 + label;
}
function skLinkSvg(lk, layout) {
  const segs = skLinkSegments(lk, layout);
  const dot = lk.dot ? `<path d="${skWobEllipse(lk.dot[0], lk.dot[1], 4, 3.6, (lk.b || 0) * 7 + 2)}" fill="#000000" stroke="#000000" stroke-width="1.1"/>` : "";
  const pts = lk.poly ? lk.poly : [[segs[0][0].x, segs[0][0].y], [segs[0][1].x, segs[0][1].y]];
  const baseW = lk.dash ? 1.1 : 1.3;
  const line = `<path class="sk-draw" pathLength="100" d="${skSmoothD(pts.map((q) => [Number(q[0]), Number(q[1])]))}" fill="none" stroke="#000000" stroke-width="${baseW}" stroke-linecap="round" stroke-linejoin="round"${lk.dash ? ` stroke-dasharray="5 5"` : ""}/>`;
  let head = "";
  if (lk.arrow && pts.length > 1) {
    const q = { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] };
    const prev = { x: pts[pts.length - 2][0], y: pts[pts.length - 2][1] };
    const a = Math.atan2(q.y - prev.y, q.x - prev.x);
    const segLen = Math.hypot(q.x - prev.x, q.y - prev.y);
    const cap = lk.gap ? Math.min(6, segLen * 0.45) : Infinity;
    const s1 = Math.min(8.5 + skJ((lk.b || 0) * 7, 1.2), cap), s2 = Math.min(7 + skJ((lk.b || 0) * 11, 1.2), cap);
    head = `<path class="sk-draw" pathLength="100" d="${skSmoothD([[q.x - s1 * Math.cos(a - 0.5), q.y - s1 * Math.sin(a - 0.5)], [q.x, q.y], [q.x - s2 * Math.cos(a + 0.42), q.y - s2 * Math.sin(a + 0.42)]])}" stroke="#000000" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return dot + line + head;
}
const MECH_ORDER = ["petrol", "piston", "spark", "crank", "chain", "wheel"];
const MECH_RX = { petrol: /petrol|fuel|tank|intake/, piston: /piston/, spark: /spark/, crank: /crank/, chain: /\bchain\b/, wheel: /wheel|tyre|tire/ };
const MECH_FALLBACK = {
  petrol: ["Petrol", "petrol tank nundi engine ki velthundhi"],
  piston: ["Piston", "piston paiki kindhaki kaduluthundhi"],
  spark: ["Spark plug", "spark plug petrol ni fire chesthundhi"],
  crank: ["Crank", "crank shaft tiruguthundhi"],
  chain: ["Chain", "chain venaka wheel ni tiruguthundhi"],
  wheel: ["Wheel", "wheel tirigithe bike munduku velthundhi"]
};
function mechSteps(v) {
  const cards = (v && v.cards || []).filter((c) => c && (c.line || c.head));
  const used = /* @__PURE__ */ new Set();
  return MECH_ORDER.map((part) => {
    const hit = cards.find((c) => !used.has(c) && (c.part === part || MECH_RX[part].test(`${c.head || ""} ${c.line || ""}`.toLowerCase())));
    if (hit) used.add(hit);
    const fb = MECH_FALLBACK[part];
    return { head: fb[0], line: hit ? hit.line : fb[1], vis: part === "spark" ? "sparkplug" : part, part };
  });
}
function mechGateCheck(labels) {
  const issues = [];
  const drawings = [
    { x1: 70, y1: 268, x2: 142, y2: 308, t: "tank" },
    { x1: 164, y1: 228, x2: 214, y2: 336, t: "cylinder" },
    { x1: 166, y1: 186, x2: 206, y2: 240, t: "spark" },
    { x1: 143, y1: 314, x2: 240, y2: 404, t: "engine" },
    { x1: 162, y1: 344, x2: 206, y2: 388, t: "crank" },
    { x1: 202, y1: 348, x2: 252, y2: 410, t: "chain" },
    { x1: 208, y1: 344, x2: 316, y2: 452, t: "wheel" },
    { x1: 20, y1: 368, x2: 96, y2: 442, t: "frontwheel" }
  ];
  const rects = labels.map((l) => {
    const w = skGlyphLayout(l.t, l.size).total * (l.size / 10);
    const x1 = l.anchor === "end" ? l.x - w : l.anchor === "start" ? l.x : l.x - w / 2;
    return { x1, x2: x1 + w, y1: l.y - l.size, y2: l.y + 3, t: l.t };
  });
  const clear = (a, b) => a.x2 + 4 <= b.x1 || b.x2 + 4 <= a.x1 || a.y2 + 4 <= b.y1 || b.y2 + 4 <= a.y1;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) if (!clear(rects[i], rects[j])) issues.push(`mech-label-overlap-${rects[i].t}-${rects[j].t}`);
    for (const d of drawings) if (!clear(rects[i], d)) issues.push(`mech-label-on-drawing-${rects[i].t}-${d.t}`);
  }
  return issues;
}
function mechTopicOfApp(v) {
  if (!v) return false;
  const t2 = String(v.title || "").toLowerCase();
  const s = t2 + " " + (v.cards || []).concat(v.details || []).map((c) => `${c.head || ""} ${c.line || ""}`).join(" ").toLowerCase();
  if (/machine learning|deep learning|neural network|algorithm|software/i.test(t2)) return false;
  const machine = /\b(bike|motorcycle|engine|motor|pump|machine|vehicle|car|scooter)\b/.test(t2);
  const howWork = /ela|how|run|work|pani|tirug|kadul|engine|parts|lopala/.test(t2) || /\b(piston|crank|spark plug|engine)\b/.test(s);
  return machine && howWork;
}
function mechSvg(v, opts) {
  const all = !!(opts && opts.all);
  const steps = mechSteps(v);
  const title = String(v.title || "Bike engine").slice(0, 34);
  const titleUp = title.toUpperCase();
  const tSize = skTitleFitSize(titleUp);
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
    { t: "WHEEL", x: 262, y: 470, size: 12.5, anchor: "middle" }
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
    { x: 104, y: 288, w: 110, h: 54 },
    { x: 185, y: 286, w: 86, h: 110 },
    { x: 185, y: 216, w: 76, h: 64 },
    { x: 184, y: 366, w: 70, h: 70 },
    { x: 228, y: 378, w: 96, h: 64 },
    { x: 262, y: 398, w: 124, h: 124 }
  ];
  const out = `<rect x="0" y="0" width="${SK_W}" height="640" fill="#0B3D91" stroke="none"/><defs><pattern id="bp-grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#7FB2E5" stroke-width="0.7" opacity="0.35"/></pattern><pattern id="bp-grid-lg" width="90" height="90" patternUnits="userSpaceOnUse"><path d="M90 0H0V90" fill="none" stroke="#BFE3FF" stroke-width="1" opacity="0.28"/></pattern></defs><rect x="0" y="0" width="${SK_W}" height="640" fill="url(#bp-grid)"/><rect x="0" y="0" width="${SK_W}" height="640" fill="url(#bp-grid-lg)"/><rect x="8" y="8" width="344" height="624" fill="none" stroke="#BFE3FF" stroke-width="1.4" opacity="0.65"/><g class="mech-bp-title">${skTitleText(180, 60, titleUp, tSize, 500)}</g><g class="mech-bp" transform="translate(0 8) scale(${SK_SX} ${SK_SY})">${body}</g><g class="m-focusring mech-bp-focus" transform="translate(180 120)"><g class="m-ringpulse"><ellipse class="m-ring2" rx="124" ry="42"/><ellipse class="m-ring" rx="124" ry="42"/><path class="m-pointer" d="M16 14 L30 4 L27 18 L38 18 L22 30Z" fill="${focus}" stroke="${focus}" stroke-width="2" stroke-linejoin="round"/></g></g>`;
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
  const titleUp = title.toUpperCase();
  const tSize = skTitleFitSize(titleUp);
  const boardH = Math.round(8 + (layout.h || 460) * SK_SY);
  let out = `<rect x="0" y="0" width="${SK_W}" height="${boardH}" fill="#FFFFFF" stroke="none"/>` + skTitleText(180, 60, titleUp, tSize, 500) + `<g transform="translate(0 8) scale(${SK_SX} ${SK_SY})">`;
  const handUnder = String(layout.under || "").replace(/d="([^"]+)"/g, (m, d) => `d="${skHandD(d, d.length * 3 + 11, 1.3)}"`);
  const identities = skLectureIdentities(steps);
  steps.forEach((step, i) => {
    step._skIdentity = identities[i];
    const links = layout.links.filter((lk) => (lk.b != null ? lk.b : lk.a + 1) === i);
    let group = `<g class="sk-step${all ? " shown" : ""}" data-step="${i}">` + (i === 0 ? handUnder : "") + (layout.center && i === 0 ? `<path class="sk-draw sk-box" pathLength="100" d="${skHandD(skWobEllipse(layout.center.x, layout.center.y, 30, 29, 44), 97, 1.3)}" fill="#FFFFFF" stroke="#000000" stroke-width="1.7" stroke-linecap="round"/>` + skDoodle(step.vis || "spark", layout.center.x, layout.center.y, 28) : "") + links.map((lk) => skLinkSvg(lk, layout)).join("") + skNodeSvg(layout.nodes[i], step, i, steps.length) + `</g>`;
    let di = 0;
    group = group.replace(/class="sk-draw/g, () => `style="animation-delay:${di++ * 240}ms" class="sk-draw`);
    out += group;
  });
  out += `</g><g class="m-focusring" transform="translate(180 120)"><g class="m-ringpulse"><ellipse class="m-ring2" rx="124" ry="42"/><ellipse class="m-ring" rx="124" ry="42"/><path class="m-pointer" d="M16 14 L30 4 L27 18 L38 18 L22 30Z" fill="#000000" stroke="#000000" stroke-width="2" stroke-linejoin="round"/></g></g>`;
  return { svg: out, layout, format: built.format, issues: built.issues, boardH };
}
function skDepthMode(v, steps0) {
  const text = `${v && v.title || ""} ${(steps0 || []).map((s) => `${s.head || ""} ${s.line || ""}`).join(" ")}`;
  if (v && (v.deep || v.depth === "deep") || /deep|lkg|child|pillalu|simple ga|easy ga|artham ayyela/i.test(text)) return "deep";
  const words = (steps0 || []).reduce((a, s) => a + String(s.line || "").split(/\s+/).filter(Boolean).length, 0);
  return words <= 50 ? "small" : "normal";
}
function boardSteps(v) {
  if (v && (v.rep === "mech" || mechTopicOfApp(v))) return mechSteps(v);
  const cards = (v && v.cards || []).filter((c) => c && (c.line || c.head));
  const details = (v && v.details || []).filter((c) => c && (c.line || c.head));
  const all = cards.concat(details.map((d) => ({ ...d, detail: true })));
  return skExpandSteps(all, skDepthMode(v, all));
}
function skExpandSteps(steps, mode) {
  const MIN = mode === "deep" ? 36 : mode === "small" ? 10 : 30, MAX = mode === "deep" ? 40 : mode === "small" ? 16 : 32;
  const wordsOf = (s) => String(s.line || "").trim().split(/\s+/).filter(Boolean);
  let out = steps.filter((s) => wordsOf(s).length).map((s) => ({ ...s }));
  const splitAt = (s, minSide) => {
    const words = wordsOf(s);
    if (words.length < minSide * 2) return null;
    let cut = Math.floor(words.length / 2);
    let best = -1;
    for (let i = minSide; i <= words.length - minSide; i++) {
      if (/,$/.test(words[i - 1]) || /^(and|mariyu|inka|then|tarvatha)$/i.test(words[i])) {
        best = i;
        if (i >= cut) break;
      }
    }
    if (best > 0) cut = best;
    const STOPW = /* @__PURE__ */ new Set(["the", "a", "an", "is", "are", "of", "to", "in", "on", "and", "or", "it", "its"]);
    const hasContent = (t2) => {
      const ws = t2.split(/\s+/).filter(Boolean);
      if (ws.length < 3) return false;
      const content = ws.filter((w) => !STOPW.has(w.toLowerCase().replace(/[^a-z]/gi, ""))).length;
      return content >= 2;
    };
    const cuts = [];
    for (let i = minSide; i <= words.length - minSide; i++) cuts.push(i);
    cuts.sort((x, y) => Math.abs(x - cut) - Math.abs(y - cut));
    let a = "", b = "";
    for (const c of cuts) {
      a = words.slice(0, c).join(" ").replace(/,$/, "");
      b = words.slice(c).join(" ").replace(/^(and|mariyu|inka|then|tarvatha)\s+/i, "");
      if (a && b && hasContent(a) && hasContent(b)) {
        cut = c;
        break;
      }
      a = "";
      b = "";
    }
    if (!a || !b) return null;
    return [{ ...s, line: a }, { ...s, line: b, head: "", vis: boardVisKind(b) || s.vis, sub: true }];
  };
  for (const minSide of [3]) {
    while (out.length < MIN && out.length < MAX) {
      let bi = -1, bw = 0;
      out.forEach((s, i) => {
        const w = wordsOf(s).length;
        if (w >= minSide * 2 && w > bw) {
          bw = w;
          bi = i;
        }
      });
      if (bi < 0) break;
      const pair = splitAt(out[bi], minSide);
      if (!pair) break;
      out.splice(bi, 1, pair[0], pair[1]);
    }
    if (out.length >= MIN) break;
  }
  return out.slice(0, MAX);
}
function boardNarrationPhrases(line, head) {
  let s = String(line || "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  if (!s) return [];
  s = s.replace(/(\d),(\d)/g, "$1$2");
  let parts = s.split(/\s*[,;:]\s*|\s+-\s+/).map((x) => x.trim()).filter(Boolean);
  const splitLong = (arr) => {
    const out = [];
    for (const p of arr) {
      const words = p.split(/\s+/);
      if (words.length <= 7) {
        out.push(p);
        continue;
      }
      let cut = -1;
      for (let k = 2; k < words.length - 1; k++) {
        if (/^(mariyu|inka|tarvatha|and|then|because|kaani|but|so)$/i.test(words[k])) {
          cut = k;
          break;
        }
      }
      if (cut < 0) {
        out.push(p);
        continue;
      }
      out.push(words.slice(0, cut).join(" "));
      out.push(...splitLong([words.slice(cut).join(" ").replace(/^(mariyu|and)\s+/i, "")]));
    }
    return out;
  };
  parts = splitLong(parts).map((p) => p.replace(/\u0001/g, ","));
  const headWords = String(head || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  return parts.map((p) => ({ text: p, emphasis: /\d/.test(p) || headWords.some((w) => p.toLowerCase().includes(w)) }));
}
function boardNarrationPlan(step, i = 0, total = 0) {
  const head = String(step.head || "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  const line = String(step.line || "").trim();
  const te = /undhi|chesthundhi|avthundhi|chudu|telusukovali|gurthu|artham|kotha|daily|main points/i.test(line + " " + head) || typeof S !== "undefined" && String(S.lang || "").startsWith("te");
  const plan = [];
  const add = (text, pauseAfterMs, emphasis) => {
    if (text) plan.push({ text, pauseAfterMs, emphasis: !!emphasis });
  };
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
  const st = boardState(board);
  st.index = idx;
  board.dataset.focusIndex = String(idx);
  board.dataset.focusHead = steps[idx].head || "";
  board.classList.add("has-focus");
  board.querySelectorAll("[data-step]").forEach((el) => {
    const s = +el.dataset.step || 0;
    el.classList.toggle("focus", s === idx);
    el.classList.toggle("shown", s <= idx);
  });
  const head = String(steps[idx].head || "").toLowerCase();
  board.querySelectorAll("[data-chip]").forEach((el) => el.classList.toggle("focus", String(el.dataset.chip || "").toLowerCase() === head));
  board.querySelectorAll(".m-step").forEach((el) => el.classList.toggle("on", (+el.dataset.i || 0) === idx));
  const ring = board.querySelector(".m-focusring");
  if (ring) {
    const p = boardFocusPos(board, idx);
    const from = st.focusPos || p;
    st.focusPos = p;
    ring.querySelectorAll("ellipse").forEach((e) => {
      e.setAttribute("rx", p[2]);
      e.setAttribute("ry", p[3]);
    });
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || from[0] === p[0] && from[1] === p[1]) ring.setAttribute("transform", `translate(${p[0]} ${p[1]})`);
    else {
      const t0 = performance.now();
      const move = (now2) => {
        if (st.focusPos !== p) return;
        const k = Math.min(1, (now2 - t0) / 480);
        const e = 1 - Math.pow(1 - k, 3);
        const x = from[0] + (p[0] - from[0]) * e + Math.sin(k * Math.PI) * 4;
        const y = from[1] + (p[1] - from[1]) * e - Math.sin(k * Math.PI) * 3;
        ring.setAttribute("transform", `translate(${x} ${y})`);
        if (k < 1) requestAnimationFrame(move);
      };
      requestAnimationFrame(move);
    }
  }
  const svg = board.querySelector(".b-svg");
  const boardH = board._skBoardH || SK_H;
  const vh = skViewH(board);
  if (svg && boardH > vh) {
    const p = boardFocusPos(board, idx);
    const target = Math.max(0, Math.min(boardH - vh, p[1] - vh * 0.62));
    const fromY = st.panY || 0;
    st.panY = target;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || fromY === target) svg.setAttribute("viewBox", `0 ${target} ${SK_W} ${vh}`);
    else {
      const t0 = performance.now();
      const pan = (nowMs) => {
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
  if (now) now.textContent = `${idx + 1}/${steps.length} \xB7 ${steps[idx].head ? steps[idx].head + " \u2014 " : ""}${steps[idx].line || ""}`;
}
let activeBoard = null;
if (typeof window !== "undefined" && window.addEventListener) {
  let skRotT = null;
  window.addEventListener("resize", () => {
    if (!activeBoard || !activeBoard._v) return;
    clearTimeout(skRotT);
    skRotT = setTimeout(() => {
      if (activeBoard && activeBoard._v) setBoardFocus(activeBoard, activeBoard._v, boardState(activeBoard).index || 0);
    }, 160);
  });
}
function boardState(board) {
  if (!board._bv) board._bv = { playing: false, paused: false, token: 0, index: 0, manual: false, finished: false, tour: null, timer: null, audio: null, ctx: null, src: null, mode: "", houseCache: {}, focusPos: null };
  return board._bv;
}
function boardSetVoiceUI(board) {
  const st = boardState(board);
  const b = board.querySelector(".b-voicebtn");
  if (b) b.textContent = st.playing ? st.paused ? "Resume" : "Pause" : st.finished ? "Replay voice" : "Play voice";
  const s = board.querySelector(".b-vstatus");
  const teV = String(typeof S !== "undefined" && S.lang || "").startsWith("te");
  if (s) s.textContent = st.playing ? st.paused ? teV ? "Voice pause ayindhi" : "Voice paused" : teV ? "Voice play avthundhi" : "Voice playing" : st.finished ? teV ? "Voice ayipoyindhi" : "Voice finished" : teV ? "Voice ready ga undhi" : "Voice ready";
}
function boardStopTour(board) {
  const st = boardState(board);
  if (st.tour) {
    clearInterval(st.tour);
    st.tour = null;
  }
}
function boardStopVoice(board, reset) {
  const st = boardState(board);
  st.token++;
  st.playing = false;
  st.paused = false;
  if (st.timer) {
    clearInterval(st.timer);
    st.timer = null;
  }
  if (st.audio) {
    try {
      st.audio.pause();
      if (reset) st.audio.currentTime = 0;
    } catch {
    }
    st.audio = null;
  }
  if (st.src) {
    try {
      st.src.stop();
    } catch {
    }
    st.src = null;
  }
  if (st.ctx) {
    try {
      st.ctx.resume();
    } catch {
    }
  }
  if (st.mode === "system" && "speechSynthesis" in window) {
    try {
      speechSynthesis.cancel();
    } catch {
    }
  }
  st.mode = "";
  if (reset) {
    st.finished = false;
    st.manual = false;
    st.index = 0;
  }
  boardSetVoiceUI(board);
}
function boardPauseVoice(board) {
  const st = boardState(board);
  if (!st.playing || st.paused) return;
  st.paused = true;
  if (st.audio) {
    try {
      st.audio.pause();
    } catch {
    }
  }
  if (st.ctx) {
    try {
      st.ctx.suspend();
    } catch {
    }
  }
  if (st.mode === "system" && "speechSynthesis" in window) {
    try {
      speechSynthesis.pause();
    } catch {
    }
  }
  boardSetVoiceUI(board);
}
function boardResumeVoice(board) {
  const st = boardState(board);
  if (!st.playing || !st.paused) return;
  st.paused = false;
  if (st.audio) {
    try {
      st.audio.play().catch(() => {
      });
    } catch {
    }
  }
  if (st.ctx) {
    try {
      st.ctx.resume();
    } catch {
    }
  }
  if (st.mode === "system" && "speechSynthesis" in window) {
    try {
      speechSynthesis.resume();
    } catch {
    }
  }
  boardSetVoiceUI(board);
}
async function boardWaitPaused(board, token) {
  const st = boardState(board);
  while (st.token === token && st.playing && st.paused) await new Promise((r) => setTimeout(r, 160));
  return st.token === token && st.playing;
}
async function boardSpeakSystem(board, text, token, pick) {
  const st = boardState(board);
  st.mode = "system";
  if (!("speechSynthesis" in window)) {
    announceVoiceFail("voiceNoVoice");
    return false;
  }
  const list = await waitVoices();
  if (!list.length) {
    announceVoiceFail("voiceNoVoice");
    return false;
  }
  if (!await boardWaitPaused(board, token)) return false;
  return await new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    const isTe = /[\u0C00-\u0C7F]/.test(text), isHi = /[\u0900-\u097F]/.test(text);
    const want = isTe ? ["te-IN"] : isHi ? ["hi-IN"] : S.lang === "hi" || S.lang === "hi-Latn" ? ["hi-IN", "en-IN"] : ["en-IN", "hi-IN", "en-GB", "en-US"];
    const v = pickSystemVoice(list, pick, want);
    if (!v) {
      announceVoiceFail("voiceNoVoice");
      resolve(false);
      return;
    }
    u.voice = v;
    u.lang = v.lang;
    u.rate = pick.rate || 1;
    u.pitch = pick.pitch || 1;
    let done = false;
    const fin = (ok) => {
      if (!done) {
        done = true;
        resolve(!!ok && st.token === token);
      }
    };
    u.onend = () => fin(true);
    u.onerror = () => fin(false);
    try {
      speechSynthesis.speak(u);
    } catch {
      fin(false);
    }
  });
}
async function boardSpeakKokoro(board, text, token, pick) {
  const st = boardState(board);
  st.mode = "kokoro";
  const audio = await Promise.race([kokoroSpeak(text, pick), new Promise((_, rej) => setTimeout(() => rej(new Error("kokoro timeout")), 25e3))]);
  if (st.token !== token || !st.playing) return false;
  if (!await boardWaitPaused(board, token)) return false;
  if (!audio || !audio.toBlob) throw new Error("kokoro no blob");
  const blob = audio.toBlob();
  const pitch = pick.kokoroPitch || 1;
  const ctx = typeof kokoroAudioCtx === "function" ? kokoroAudioCtx() : null;
  if (ctx) {
    try {
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      if (st.token !== token || !st.playing) return false;
      if (!await boardWaitPaused(board, token)) return false;
      return await new Promise((resolve) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = pitch;
        st.ctx = ctx;
        st.src = src;
        src.onended = () => {
          st.src = null;
          resolve(st.token === token);
        };
        src.connect(ctx.destination);
        try {
          src.start();
        } catch {
          resolve(false);
        }
      });
    } catch {
    }
  }
  const url = URL.createObjectURL(blob);
  return await new Promise((resolve) => {
    const a = new Audio(url);
    st.audio = a;
    a.onended = () => {
      URL.revokeObjectURL(url);
      st.audio = null;
      resolve(st.token === token);
    };
    a.onerror = () => {
      URL.revokeObjectURL(url);
      st.audio = null;
      resolve(false);
    };
    a.play().catch(() => {
      URL.revokeObjectURL(url);
      st.audio = null;
      resolve(false);
    });
  });
}
async function boardSpeakStep(board, step, token, pick, index = 0, total = 0) {
  const st = boardState(board);
  const plan = boardNarrationPlan(step, index, total);
  if (!plan.length) return true;
  const base = lecturerPick(pick);
  for (let k = 0; k < plan.length; k++) {
    if (st.token !== token || !st.playing) return false;
    if (!await boardWaitPaused(board, token)) return false;
    const p = plan[k];
    const pick2 = p.emphasis ? { ...base, rate: Math.max(0.82, base.rate * (LECTURE_VOICE_SETTINGS.emphasisRate / LECTURE_VOICE_SETTINGS.rate)), pitch: Math.min(1.15, base.pitch * LECTURE_VOICE_SETTINGS.emphasisPitch), kokoroPitch: Math.min(1.1, base.kokoroPitch * 1.01) } : base;
    let ok = false;
    if (pick.engine === "kokoro" && typeof kokoroSpeak === "function") {
      try {
        ok = await boardSpeakKokoro(board, p.text, token, pick2);
      } catch {
        announceVoiceFail("voiceLoadFail");
        ok = await boardSpeakSystem(board, p.text, token, pick2);
      }
    } else {
      ok = await boardSpeakSystem(board, p.text, token, pick2);
    }
    if (!ok) return false;
    if (k < plan.length - 1 && p.pauseAfterMs > 0) {
      await new Promise((r) => setTimeout(r, p.pauseAfterMs));
      if (!await boardWaitPaused(board, token)) return false;
    }
  }
  return true;
}
function boardHouseChunks(steps, start) {
  const chunks2 = [];
  let cur2 = [], len = 0;
  for (let i = start; i < steps.length; i++) {
    const tx = boardNarrationText(steps[i], i, steps.length);
    if (cur2.length && len + tx.length + 2 > 560) {
      chunks2.push(cur2);
      cur2 = [];
      len = 0;
    }
    cur2.push({ i, tx });
    len += tx.length + 2;
  }
  if (cur2.length) chunks2.push(cur2);
  return chunks2;
}
async function boardHouseAudio(board, chunk, token) {
  const st = boardState(board);
  const key = chunk[0].i + ":" + chunk.map((c) => c.tx).join(" ").length;
  if (st.houseCache[key]) return st.houseCache[key];
  const status = board.querySelector(".b-vstatus");
  if (status) status.textContent = "Voice thayaru avthundhi\u2026";
  const text = chunk.map((c) => c.tx).join(" ");
  const r = await api("voice/speak", { method: "POST", json: { text, voice: "house", style: "lecture", settings: LECTURE_VOICE_SETTINGS } }).catch(() => null);
  if (!r || !r.ok || !r.job) throw new Error("house");
  const deadline = Date.now() + 3e5;
  while (Date.now() < deadline) {
    if (st.token !== token || !st.playing) return "";
    await new Promise((r2) => setTimeout(r2, 4e3));
    const s = await api("voice/status?job=" + encodeURIComponent(r.job)).catch(() => null);
    if (s && s.state === "done") {
      const au = await api("voice/audio?job=" + encodeURIComponent(r.job)).catch(() => null);
      if (au && au.audio) {
        const url = "data:audio/mpeg;base64," + au.audio;
        st.houseCache[key] = url;
        return url;
      }
      break;
    }
    if (s && s.state === "failed") break;
  }
  throw new Error("house");
}
async function boardPlayHouseChunk(board, v, chunk, url, token) {
  const st = boardState(board);
  const weights = chunk.map((c) => Math.max(8, c.tx.length + 8));
  const total = weights.reduce((a, b) => a + b, 0);
  const bounds = [];
  let acc = 0;
  weights.forEach((w) => {
    acc += w / total;
    bounds.push(acc);
  });
  return await new Promise((resolve) => {
    const a = new Audio(url);
    st.audio = a;
    let done = false;
    const fin = (ok) => {
      if (done) return;
      done = true;
      if (st.timer) {
        clearInterval(st.timer);
        st.timer = null;
      }
      if (st.audio === a) st.audio = null;
      resolve(!!ok && st.token === token);
    };
    const tick = () => {
      if (st.token !== token || !st.playing) {
        fin(false);
        return;
      }
      const d = a.duration && isFinite(a.duration) ? a.duration : 0;
      if (!d) return;
      const ratio = Math.min(0.999, Math.max(0, a.currentTime / d));
      let k = bounds.findIndex((b) => ratio < b);
      if (k < 0) k = chunk.length - 1;
      const gi = chunk[k].i;
      if (st.index !== gi) {
        st.index = gi;
        setBoardFocus(board, v, gi);
      }
    };
    a.onended = () => fin(true);
    a.onerror = () => fin(false);
    st.timer = setInterval(tick, 160);
    a.play().catch(() => fin(false));
  });
}
async function boardPlayHouse(board, v, token) {
  const st = boardState(board);
  st.mode = "house";
  const steps = boardSteps(v);
  const start = st.manual ? st.index : 0;
  const chunks2 = boardHouseChunks(steps, start);
  for (const chunk of chunks2) {
    if (st.token !== token || !st.playing) return false;
    st.index = chunk[0].i;
    setBoardFocus(board, v, chunk[0].i);
    let url = "";
    try {
      url = await boardHouseAudio(board, chunk, token);
    } catch {
      speak.last = { engine: "house-down", label: "" };
      announceVoiceFail("voiceDiviFallback");
      const status = board.querySelector(".b-vstatus");
      if (status) status.textContent = t("voiceDiviFallback");
      st.manual = true;
      st.index = chunk[0].i;
      const okF = await boardPlaySteps(board, v, token, { ...lecturerPick(voiceById(S.voiceId)), engine: "system" });
      if (!okF && st.token === token && st.playing) announceVoiceFail("voiceVisualOnly");
      return okF;
    }
    if (!url || st.token !== token || !st.playing) return false;
    if (!await boardWaitPaused(board, token)) return false;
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
  setTimeout(() => {
    try {
      el.classList.remove("beat");
    } catch {
    }
  }, 520);
}
function boardStartStepBeats(board, token, i) {
  const st = boardState(board);
  const timer = setInterval(() => {
    if (st.token !== token || !st.playing) {
      clearInterval(timer);
      return;
    }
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
    st.index = i;
    setBoardFocus(board, v, i);
    boardPulseStep(board, i);
    await new Promise((r) => setTimeout(r, SK_ANTICIPATION_MS));
    if (st.token !== token || !st.playing) return false;
    const beatTimer = boardStartStepBeats(board, token, i);
    let ok = false;
    try {
      ok = await boardSpeakStep(board, steps[i], token, pick, i, steps.length);
    } finally {
      clearInterval(beatTimer);
    }
    if (st.token !== token || !st.playing) return false;
    if (!ok) return false;
    if (i < steps.length - 1) await new Promise((r) => setTimeout(r, Math.max(0, LECTURE_VOICE_SETTINGS.stepPauseMs - SK_ANTICIPATION_MS)));
  }
  return true;
}
async function boardPlayVoice(board) {
  const v = board._v;
  if (!v) return;
  const st = boardState(board);
  if (st.playing) {
    st.paused ? boardResumeVoice(board) : boardPauseVoice(board);
    return;
  }
  if (activeBoard && activeBoard !== board) {
    boardStopTour(activeBoard);
    boardStopVoice(activeBoard, true);
  }
  activeBoard = board;
  boardStopTour(board);
  st.playing = true;
  st.paused = false;
  st.finished = false;
  const token = ++st.token;
  boardSetVoiceUI(board);
  const pick = voiceById(S.voiceId);
  let ok = false;
  try {
    ok = pick.engine === "house" ? await boardPlayHouse(board, v, token) : await boardPlaySteps(board, v, token, pick);
  } catch {
    ok = false;
  }
  if (st.token === token) {
    st.playing = false;
    st.paused = false;
    st.finished = !!ok;
    st.manual = false;
    boardSetVoiceUI(board);
    if (!ok && board.isConnected) boardStartTour(board);
  }
}
function boardStartTour(board) {
  const v = board._v;
  if (!v) return;
  const st = boardState(board);
  if (st.playing) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  boardStopTour(board);
  const steps = boardSteps(v);
  if (steps.length < 2) return;
  st.tour = setInterval(() => {
    if (st.playing) {
      boardStopTour(board);
      return;
    }
    const next = (st.index || 0) + 1;
    if (next >= steps.length) {
      boardStopTour(board);
      return;
    }
    st.manual = false;
    setBoardFocus(board, v, next);
  }, 2400);
}
function boardLiveStart(board) {
  if (!board || !board._v) return;
  if (activeBoard && activeBoard !== board) {
    boardStopTour(activeBoard);
    boardStopVoice(activeBoard, true);
  }
  activeBoard = board;
  const st = boardState(board);
  st.index = 0;
  st.manual = false;
  st.finished = false;
  setBoardFocus(board, board._v, 0);
  setTimeout(() => {
    if (board.isConnected) boardPlayVoice(board);
  }, 350);
}
function boardDoubt(board) {
  const v = board._v || {};
  const st = boardState(board);
  const steps = boardSteps(v);
  const step = steps[st.index || 0] || {};
  const head = step.head || "ee part";
  const title = v.title || "ee topic";
  boardStopTour(board);
  if (st.playing) boardStopVoice(board, false);
  const askInput = board.querySelector(".b-askinput");
  if (askInput) {
    askInput.value = `Doubt: ${title} lo ${head} gurinchi artham kaaledhu, explain cheyu`;
    askInput.focus();
    try {
      askInput.setSelectionRange(askInput.value.length, askInput.value.length);
    } catch {
    }
    return;
  }
  closeLectureRoom();
  const input2 = $("#input");
  if (input2) {
    input2.value = `Doubt: ${title} lo ${head} gurinchi artham kaaledhu, explain cheyu`;
    input2.dispatchEvent(new Event("input", { bubbles: true }));
    input2.focus();
    try {
      input2.setSelectionRange(input2.value.length, input2.value.length);
    } catch {
    }
  }
}
function boardVisKind(text) {
  const s = String(text || "").toLowerCase();
  const M = [["petrol", /petrol|fuel|diesel/], ["piston", /piston/], ["crank", /crank/], ["sparkplug", /spark ?plug|spark/], ["chain", /\bchain\b/], ["wheel", /wheel|tyre|tire/], ["engine", /engine|motor/], ["cycle", /cycle|repeat|again|tirigi|malli malli/], ["sun", /sun|surya|sunlight|velugu|light falls/], ["leaf", /leaf|aaku|green part|greenness/], ["sprout", /grow|grows|growing|peruguthundhi|molaka/], ["earth", /surface|earth surface/], ["earth", /soil|ground|mannu/], ["circle", /\bholes?\b/], ["sun", /morning|every day|daily/], ["water", /water|neeru|river|sea/], ["cloud", /cloud|megha/], ["rain", /rain|varsham/], ["food", /food|aaharam|apple|fruit/], ["air", /oxygen|air|gaali|wind/], ["cat", /\bcat\b|pilli/], ["dog", /\bdog\b|kukka/], ["fire", /fire|flame|burn/], ["earth", /earth|bhoomi|world/], ["moon", /moon|chandrudu/], ["star", /\bstar\b|nakshatram/], ["heart", /heart|love/], ["brain", /brain|medadu|mind/], ["book", /book|pustakam|read|study/], ["clock", /clock|time|samayam/], ["flower", /flower|puvvu/], ["stem", /stem|kandam/], ["root", /root|verlu/], ["seed", /seed|vithanam/], ["sprout", /sprout|molaka/], ["fish", /fish|chepa/], ["tree", /tree|chettu/], ["house", /house|home|illu|kitchen/], ["car", /\bcar\b|vehicle/], ["phone", /phone|mobile/], ["computer", /computer|app|software/], ["robot", /robot/], ["eye", /eye|chudu/], ["chart", /chart|graph/], ["target", /target|goal/], ["gear", /gear|machine/], ["battery", /battery|energy|power/], ["shield", /shield|safe|protect/], ["key", /\bkey\b/], ["lock", /lock/], ["map", /map|route|path/], ["bridge", /bridge/], ["ladder", /ladder/], ["pyramid", /pyramid/], ["mountain", /mountain|konda/], ["bird", /bird|pakshi/], ["snow", /snow|ice/], ["idea", /idea/], ["question", /question|doubt/], ["check", /check|correct/], ["number", /number|count/], ["scale", /scale|balance|taraju/], ["magnet", /magnet/], ["plant", /plant|mokka/], ["vapour", /vapour|vapor|steam/], ["iceberg", /iceberg/], ["thought", /thought|alochana/], ["emotion", /emotion|feeling/], ["behavior", /behavior|behaviour/], ["cue", /cue|signal/], ["reward", /reward|prize/], ["data", /data|input/], ["result", /result|output|answer/], ["weight", /weight|heavy/], ["blocks", /blocks/], ["speech", /speech|words/], ["pencil", /pencil/]];
  let best = "", bestAt = Infinity;
  for (const [k, r] of M) {
    const m = s.match(r);
    if (m && m.index < bestAt) {
      bestAt = m.index;
      best = k;
    }
  }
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
  boardStopTour(board);
  if (st.playing) boardStopVoice(board, false);
  if (/animate|animation|kadilin|kadulu|live ga|move cheyu|chalinchu/i.test(ask)) {
    const i = st.index || 0;
    const el = board.querySelector(`[data-step="${i}"]`);
    if (el) {
      el.classList.remove("focus", "shown", "beat");
      void el.getBoundingClientRect();
    }
    setBoardFocus(board, v, i);
    boardPulseStep(board, i);
    const sv = board.querySelector(".b-vstatus");
    if (sv) sv.textContent = "Live ga animate chesthunna";
    if (/anni|all|motham|full/i.test(ask)) setTimeout(() => {
      if (board.isConnected) boardPlayVoice(board);
    }, 300);
    return;
  }
  const steps0 = boardSteps(v);
  const cur2 = steps0[st.index || 0] || {};
  const nv = JSON.parse(JSON.stringify(v));
  const model = boardLiveModel(ask, nv.model || nv.style || "");
  const kind = boardVisKind(ask);
  const moreDraw = /(inka|ekkuva|more|add|example|draw|geey|geyu|chupinchu)/i.test(ask);
  const simpler = /(simple|easy|artham kaaledhu|doubt|explain|malli cheppu|vivarinchu)/i.test(ask);
  let focus = st.index || 0, changed = false;
  if (model && model !== (nv.model || nv.style || "")) {
    nv.model = model;
    nv.style = ["compare", "parts", "timeline", "flow"].includes(model) ? model : nv.style || "steps";
    changed = true;
  }
  if (kind || moreDraw) {
    const head = kind ? kind[0].toUpperCase() + kind.slice(1) : cur2.head || "Example";
    const line = kind ? `${head} ni chudu, topic ki connect avthundhi` : `${cur2.head || "Ee point"} ki inka okka example chudu`;
    nv.details = [...nv.details || [], { head, line, vis: kind || cur2.vis || "spark", liveExtra: true }].slice(-6);
    nv.liveExtras = [...nv.liveExtras || [], { head, vis: kind || cur2.vis || "spark" }].slice(-4);
    focus = boardSteps(nv).length - 1;
    changed = true;
  }
  if (!changed && simpler) {
    const head = cur2.head || "Ee part";
    const line = `${head} ante ${cur2.line || "simple ga chudu"}`.split(" ").slice(0, 12).join(" ");
    nv.details = [...nv.details || [], { head, line, vis: cur2.vis || "spark", liveExtra: true }].slice(-6);
    nv.liveExtras = [...nv.liveExtras || [], { head, vis: cur2.vis || "spark" }].slice(-4);
    focus = boardSteps(nv).length - 1;
    changed = true;
  }
  if (!changed) {
    try {
      const d = await api("chat", { method: "POST", json: { text: `${v.title || ""} ${ask} explain cheyu visual ga`, lang: S.lang, conv: convId() } });
      if (d && d.visual) {
        const keep = nv.liveExtras;
        Object.assign(nv, d.visual);
        if (keep) nv.liveExtras = keep;
        focus = 0;
        changed = true;
      }
    } catch {
    }
  }
  if (!changed) {
    const s2 = board.querySelector(".b-vstatus");
    if (s2) s2.textContent = "Artham kaaledhu, malli cheppu";
    return;
  }
  const nb = buildBoard(nv);
  nb.dataset.liveChanged = model || kind || "ask";
  board.replaceWith(nb);
  const nst = boardState(nb);
  nst.manual = true;
  nst.finished = false;
  setBoardFocus(nb, nv, focus);
  const s = nb.querySelector(".b-vstatus");
  if (s) s.textContent = "Marchesa, live ga chudu";
  setTimeout(() => {
    if (nb.isConnected) boardPlayVoice(nb);
  }, 350);
}
function boardInitInteractions(board, v) {
  board._v = v;
  boardState(board);
  setBoardFocus(board, v, 0);
  board.querySelectorAll("[data-step]").forEach((el) => el.addEventListener("click", () => {
    const st = boardState(board);
    boardStopTour(board);
    if (st.playing) boardStopVoice(board, false);
    st.manual = true;
    st.finished = false;
    setBoardFocus(board, v, +el.dataset.step || 0);
    boardSetVoiceUI(board);
  }));
  const voiceBtn = board.querySelector(".b-voicebtn");
  if (voiceBtn) voiceBtn.addEventListener("click", () => boardPlayVoice(board));
  const doubtBtn = board.querySelector(".b-doubtbtn");
  if (doubtBtn) doubtBtn.addEventListener("click", () => boardDoubt(board));
  const askInput = board.querySelector(".b-askinput");
  const askBtn = board.querySelector(".b-askbtn");
  const submitAsk = () => {
    if (askInput && askInput.value.trim()) {
      const q = askInput.value;
      askInput.value = "";
      boardLiveAsk(board, q);
    }
  };
  if (askBtn) askBtn.addEventListener("click", submitAsk);
  if (askInput) askInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitAsk();
    }
  });
  boardSetVoiceUI(board);
}
function closeLectureRoom() {
  const room = document.querySelector(".lecture-room");
  if (!room) return;
  const board = room.querySelector(".board");
  if (board) {
    boardStopTour(board);
    boardStopVoice(board, true);
  }
  const card = room._card;
  room.remove();
  document.body.classList.remove("lecture-open");
  if (card && card.focus) card.focus();
}
function openLectureRoom(v, cardEl) {
  closeLectureRoom();
  const room = document.createElement("div");
  room.className = "lecture-room";
  room.setAttribute("role", "dialog");
  room.setAttribute("aria-modal", "true");
  room.setAttribute("aria-label", (v.title || "Visual lecture") + " lecture room");
  const head = document.createElement("div");
  head.className = "lecture-head";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "lecture-back";
  back.textContent = "Back";
  const title = document.createElement("div");
  title.className = "lecture-room-title";
  title.textContent = v.title || "Visual lecture";
  const exit = document.createElement("button");
  exit.type = "button";
  exit.className = "lecture-exit";
  exit.textContent = "Exit";
  back.addEventListener("click", closeLectureRoom);
  exit.addEventListener("click", closeLectureRoom);
  head.appendChild(back);
  head.appendChild(title);
  head.appendChild(exit);
  const board = buildBoard(v);
  room.appendChild(head);
  room.appendChild(board);
  room._card = cardEl || null;
  room.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeLectureRoom();
  });
  document.body.appendChild(room);
  document.body.classList.add("lecture-open");
  boardLiveStart(board);
  back.focus();
}
function boardChrome(board, title) {
  const head = document.createElement("div");
  head.className = "b-head";
  const mascot = document.createElement("div");
  mascot.className = "b-mascot";
  mascot.setAttribute("aria-hidden", "true");
  mascot.innerHTML = '<svg viewBox="0 0 80 80"><circle cx="34" cy="22" r="13" fill="#FDBA74"/><path d="M24 20 C26 8 44 8 46 20 C40 14 30 14 24 20Z" fill="#7C2D12"/><circle cx="30" cy="22" r="2" fill="#1F2937"/><circle cx="39" cy="22" r="2" fill="#1F2937"/><path d="M29 29 C32 32 37 32 40 29" stroke="#7C2D12" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M34 36 L30 58 M34 42 L58 34 M30 58 L22 74 M30 58 L42 72" stroke="#2563EB" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M58 34 L68 30" stroke="#FDBA74" stroke-width="5" stroke-linecap="round"/><path d="M66 18 l2 5 5 1 -4 3 1 5 -4 -3 -4 3 1 -5 -4 -3 5 -1Z" fill="#FACC15"/></svg>';
  const ti = document.createElement("div");
  ti.className = "b-title";
  ti.textContent = title || "";
  head.appendChild(mascot);
  head.appendChild(ti);
  board.appendChild(head);
  const controls = document.createElement("div");
  controls.className = "b-controls";
  const voice = document.createElement("button");
  voice.type = "button";
  voice.className = "b-voicebtn";
  voice.textContent = "Play voice";
  const doubt = document.createElement("button");
  doubt.type = "button";
  doubt.className = "b-doubtbtn";
  doubt.textContent = "Doubt";
  const status = document.createElement("span");
  status.className = "b-vstatus";
  status.textContent = "Voice ready";
  controls.appendChild(voice);
  controls.appendChild(doubt);
  controls.appendChild(status);
  board.appendChild(controls);
  const now = document.createElement("div");
  now.className = "b-now";
  now.setAttribute("aria-live", "polite");
  board.appendChild(now);
  const ask = document.createElement("div");
  ask.className = "b-ask";
  const askInput = document.createElement("input");
  askInput.type = "text";
  askInput.className = "b-askinput";
  askInput.placeholder = "Julie ni adugu: style marchu, example draw cheyu\u2026";
  askInput.setAttribute("aria-label", "Lecture lo Julie ni adugu");
  const askBtn = document.createElement("button");
  askBtn.type = "button";
  askBtn.className = "b-askbtn";
  askBtn.textContent = "Cheyu";
  ask.appendChild(askInput);
  ask.appendChild(askBtn);
  board.appendChild(ask);
}
function boardDetails(board, v) {
  const details = (v.details || []).filter((d) => d && d.line);
  if (!details.length) return;
  const offset = (v.cards || []).length;
  const box = document.createElement("div");
  box.className = "b-details";
  const h = document.createElement("div");
  h.className = "b-detail-title";
  h.textContent = "Inka telusuko";
  box.appendChild(h);
  const grid = document.createElement("div");
  grid.className = "b-detail-grid";
  details.forEach((d, i) => {
    const r = document.createElement("div");
    r.className = "b-detail";
    r.style.setProperty("--i", i);
    r.dataset.step = offset + i;
    const num = document.createElement("span");
    num.className = "b-num";
    num.textContent = offset + i + 1;
    r.appendChild(num);
    r.insertAdjacentHTML("beforeend", visObject(d.vis || "spark", 42));
    const t2 = document.createElement("span");
    t2.textContent = (d.head ? d.head + " \u2014 " : "") + d.line;
    r.appendChild(t2);
    grid.appendChild(r);
  });
  box.appendChild(grid);
  board.appendChild(box);
}
function buildBoard(v) {
  const board = document.createElement("div");
  board.className = "board";
  board._v = v;
  boardChrome(board, v.title || "");
  const built = skSvg(v, {});
  board._skLayout = built.layout;
  board._skBoardH = built.boardH || SK_H;
  board._skRatio = v && (v.ratio === "16:9" || v.ratio === "9:16") ? v.ratio : "";
  board.dataset.skFormat = built.format;
  board.dataset.skIssues = built.issues.join(",");
  const sc = document.createElement("div");
  sc.className = "b-scene";
  sc.innerHTML = `<svg class="b-svg" viewBox="0 0 360 ${skViewH(board)}" role="img" aria-label="${mEsc(v.title || "visual")}">${built.svg}</svg>`;
  board.appendChild(sc);
  boardInitInteractions(board, v);
  return board;
}
function lecturePreview(v) {
  const prev = document.createElement("div");
  prev.className = "lecture-preview";
  if (v.model && !["compare", "parts", "timeline", "flow"].includes(v.model)) {
    const uid = "c" + ++boardSeq;
    prev.innerHTML = `<svg class="lecture-svg" viewBox="0 0 360 640" aria-hidden="true">${skSvg(v, { all: true }).svg}</svg>`;
    return prev;
  }
  const row = document.createElement("div");
  row.className = "lecture-preview-row";
  (v.cards || []).slice(0, 4).forEach((c, i) => {
    if (i) row.insertAdjacentHTML("beforeend", boardArrow(i));
    const item = document.createElement("span");
    item.className = "lecture-preview-item";
    item.innerHTML = visObject(c.vis || "spark", 54);
    const lab = document.createElement("span");
    lab.textContent = c.head || "";
    item.appendChild(lab);
    row.appendChild(item);
  });
  prev.appendChild(row);
  return prev;
}
function renderVisual(v) {
  const wrap = document.createElement("div");
  wrap.className = "vis";
  wrap.dataset.style = v.model || v.style || "steps";
  const steps = boardSteps(v);
  const card = document.createElement("button");
  card.type = "button";
  card.className = "lecture-card";
  card.setAttribute("aria-label", `${v.title || "Visual lecture"} lecture open cheyu, ${steps.length} steps`);
  card.appendChild(lecturePreview(v));
  const body = document.createElement("span");
  body.className = "lecture-card-body";
  const title = document.createElement("span");
  title.className = "lecture-card-title";
  title.textContent = v.title || "Visual lecture";
  const sub = document.createElement("span");
  sub.className = "lecture-card-sub";
  sub.textContent = `Visual lecture \xB7 ${steps.length} steps \xB7 voice + drawing`;
  const open = document.createElement("span");
  open.className = "lecture-open";
  open.textContent = "Open lecture";
  body.appendChild(title);
  body.appendChild(sub);
  body.appendChild(open);
  card.appendChild(body);
  card.addEventListener("click", () => openLectureRoom(v, card));
  wrap.appendChild(card);
  return wrap;
}
function bubble(role, text, extra = {}) {
  var _a2, _b2, _c2;
  if (role === "bot" && typeof text === "string" && text.length > 120) {
    const hits = Object.values(PNAMES).filter((n) => text.includes(n)).length;
    if (hits >= 3 && /(⏸|Not set|Done ✓|Paused —|paused —)/.test(text)) text = t("setupFeedLine");
  }
  (_a2 = $("#msgs .empty")) == null ? void 0 : _a2.remove();
  const d = document.createElement("div");
  d.className = "msg " + (role === "user" ? "me" : role === "sys" ? "sys" : "bot");
  d.dataset.text = text || "";
  if (((_b2 = extra.buttons) == null ? void 0 : _b2.length) === 1 && typeof text === "string") {
    const lb = String(extra.buttons[0].label || "").trim();
    if (lb && text.trimEnd().endsWith(lb)) text = text.trimEnd().slice(0, text.trimEnd().length - lb.length).trimEnd();
  }
  if (extra.vid) {
    const v = document.createElement("video");
    v.controls = true;
    v.preload = "metadata";
    v.playsInline = true;
    v.className = "msg-vid";
    if (extra.vid.url) v.src = extra.vid.url;
    if (extra.vid.job) {
      d.dataset.vidjob = extra.vid.job;
      if (!extra.vid.url) vidGet(extra.vid.job).then((b) => {
        if (b && !v.src) v.src = URL.createObjectURL(b);
      });
    }
    if (extra.vid.name) d.dataset.vidname = extra.vid.name;
    if (extra.vid.dur) d.dataset.viddur = extra.vid.dur;
    d.appendChild(v);
    const cap = document.createElement("div");
    cap.className = "vid-cap";
    cap.textContent = "\u{1F3AC} " + (extra.vid.name || "video") + (extra.vid.dur ? " \xB7 " + extra.vid.dur : "");
    d.appendChild(cap);
    v.addEventListener("loadedmetadata", () => {
      if (!d.dataset.viddur && v.duration && isFinite(v.duration)) {
        const ds = fmtDur(v.duration);
        d.dataset.viddur = ds;
        cap.textContent = "\u{1F3AC} " + (extra.vid.name || "video") + " \xB7 " + ds;
        saveChat();
      }
    });
    if (text) {
      const p = document.createElement("div");
      p.className = "vid-text";
      p.textContent = text;
      d.appendChild(p);
    }
  } else if (extra.visual) {
    d.dataset.visual = JSON.stringify(extra.visual);
    d.appendChild(renderVisual(extra.visual));
  } else if (extra.img) {
    const i = new Image();
    i.src = extra.img;
    i.alt = "image";
    d.appendChild(i);
    if (text) {
      const p = document.createElement("div");
      p.textContent = text;
      d.appendChild(p);
    }
  } else {
    const sp = document.createElement("span");
    sp.className = "msg-text";
    sp.innerHTML = (extra.heard ? `<span class="heard" aria-hidden="true">\u{1F399}\uFE0F</span>` : "") + linkify(text);
    d.appendChild(sp);
  }
  if ((_c2 = extra.buttons) == null ? void 0 : _c2.length) {
    const box = document.createElement("div");
    box.className = "act";
    renderButtons(box, extra.buttons);
    d.appendChild(box);
  }
  $("#msgs").appendChild(d);
  scrollDown();
  return d;
}
function typing(on) {
  var _a2;
  setLive("chat", on === true ? t("thinking") : "");
  (_a2 = $("#msgs .typing")) == null ? void 0 : _a2.remove();
  if (on === true) {
    const d = document.createElement("div");
    d.className = "msg bot typing";
    d.setAttribute("aria-label", t("thinking"));
    d.innerHTML = "<i></i><i></i><i></i>";
    $("#msgs").appendChild(d);
    scrollDown();
  }
}
let replyTo = null;
function replyBarEl() {
  var _a2;
  let b = $("#replyBar");
  if (!b) {
    b = document.createElement("div");
    b.id = "replyBar";
    b.hidden = true;
    b.innerHTML = "<span></span><button type='button' aria-label='Cancel reply'>\u2715</button>";
    b.querySelector("button").onclick = () => {
      replyTo = null;
      b.hidden = true;
    };
    (_a2 = document.querySelector(".composer-wrap")) == null ? void 0 : _a2.prepend(b);
  }
  return b;
}
function setReply(msgEl) {
  var _a2;
  const text = (msgEl.dataset.text || msgEl.textContent || "").trim();
  if (!text) return;
  replyTo = { who: msgEl.classList.contains("me") ? "user" : "bot", text };
  const b = replyBarEl();
  b.querySelector("span").textContent = (replyTo.who === "user" ? "You: " : "Julie: ") + text.slice(0, 90);
  b.hidden = false;
  (_a2 = $("#input")) == null ? void 0 : _a2.focus();
}
function hideReplyBar() {
  const b = $("#replyBar");
  if (b) b.hidden = true;
}
let editingEl = null;
function msgMenu(msgEl, x, y) {
  var _a2;
  (_a2 = document.querySelector(".ctxmenu")) == null ? void 0 : _a2.remove();
  const m = document.createElement("div");
  m.className = "ctxmenu";
  const mk = (label, fn) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.onclick = () => {
      m.remove();
      fn();
    };
    m.appendChild(btn);
    return btn;
  };
  mk("Reply", () => setReply(msgEl));
  mk("Copy", async () => {
    const tx = (msgEl.dataset.text || msgEl.textContent || "").trim();
    try {
      await navigator.clipboard.writeText(tx);
      toast("Copied \u2713");
    } catch {
      toast(tx.slice(0, 60));
    }
  });
  if (msgEl.classList.contains("me")) {
    mk("Edit", () => {
      editingEl = msgEl;
      const inp = $("#input");
      inp.value = (msgEl.dataset.text || msgEl.textContent || "").trim();
      autoGrow();
      updateBtn();
      inp.focus();
    });
    mk("Delete", () => {
      var _a3;
      (_a3 = document.querySelector(".ctxmenu")) == null ? void 0 : _a3.remove();
      const c = document.createElement("div");
      c.className = "ctxmenu";
      const q = document.createElement("span");
      q.className = "ctxmenu-q";
      q.textContent = "Delete this message?";
      c.appendChild(q);
      const mk2 = (label, fn) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.onclick = () => {
          c.remove();
          fn();
        };
        c.appendChild(b);
      };
      mk2("Delete", () => {
        msgEl.remove();
        saveChat();
      });
      mk2("Cancel", () => {
      });
      document.body.appendChild(c);
      const r2 = c.getBoundingClientRect();
      c.style.left = Math.max(8, Math.min(x, innerWidth - r2.width - 8)) + "px";
      c.style.top = Math.max(8, y - r2.height - 10) + "px";
      setTimeout(() => addEventListener("pointerdown", function h(e) {
        if (!c.contains(e.target)) {
          c.remove();
          removeEventListener("pointerdown", h);
        }
      }), 10);
    });
  }
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + "px";
  m.style.top = Math.max(8, y - r.height - 10) + "px";
  setTimeout(() => addEventListener("pointerdown", function h(e) {
    if (!m.contains(e.target)) {
      m.remove();
      removeEventListener("pointerdown", h);
    }
  }), 10);
}
(() => {
  const box = $("#msgs");
  if (!box) return;
  let st = null;
  box.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".msg");
    if (!el || el.classList.contains("typing")) return;
    st = { el, x: e.clientX, y: e.clientY, dx: 0, dy: 0, lp: setTimeout(() => {
      if (st && Math.hypot(st.dx, st.dy) < 14) {
        const elx = st.el;
        msgMenu(elx, st.x, st.y);
        st = null;
      }
    }, 450) };
  });
  box.addEventListener("contextmenu", (e) => {
    const el = e.target.closest(".msg");
    if (!el || el.classList.contains("typing")) return;
    e.preventDefault();
    msgMenu(el, e.clientX, e.clientY);
  });
  box.addEventListener("pointermove", (e) => {
    if (!st) return;
    st.dx = e.clientX - st.x;
    st.dy = e.clientY - st.y;
    if (Math.abs(st.dy) > 12) clearTimeout(st.lp);
    if (st.dx > 0 && Math.abs(st.dy) < 40) st.el.style.transform = `translateX(${Math.min(st.dx, 70)}px)`;
  });
  const end = () => {
    if (!st) return;
    clearTimeout(st.lp);
    const dx = st.dx || 0, dy = st.dy || 0;
    st.el.style.transform = "";
    if (dx > 60 && Math.abs(dy) < 40) setReply(st.el);
    st = null;
  };
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
})();
function renderEmpty() {
  const m = $("#msgs");
  m.innerHTML = "";
  const e = document.createElement("div");
  e.className = "empty";
  e.innerHTML = `<h2>${esc(t("emptyTitle"))}</h2><div class="muted">${esc(t("emptySub"))}</div><div class="chips">${["s1", "s2", "s3"].map((k) => `<button class="chip">${esc(t(k))}</button>`).join("")}</div>`;
  e.querySelectorAll(".chip").forEach((c) => c.onclick = () => send(c.textContent));
  m.appendChild(e);
}
let chatTabsState = null;
const chatAcctKey = () => {
  var _a2, _b2;
  return (S.number || ((_a2 = S.acct) == null ? void 0 : _a2.email) || ((_b2 = S.acct) == null ? void 0 : _b2.name) || "anon").toString().replace(/[^\w@.+-]/g, "_");
};
const tabsStoreKey = () => "chatTabs_" + chatAcctKey();
const snapshotMsgs = () => $$("#msgs .msg:not(.typing):not(.sys)").slice(-40).map((e) => {
  var _a2;
  const o = { r: e.classList.contains("me") ? "user" : "assistant", c: e.querySelector("img") ? "[image]" : ((_a2 = e.firstChild) == null ? void 0 : _a2.nodeType) === 3 || !e.querySelector(".act") ? e.textContent : [...e.childNodes].filter((n) => !(n.classList && n.classList.contains("act"))).map((n) => n.textContent).join("") };
  if (e.dataset.vidjob) {
    o.c = e.dataset.text || "";
    o.v = { job: e.dataset.vidjob, name: e.dataset.vidname || "video", dur: e.dataset.viddur || "" };
  }
  if (e.dataset.visual) {
    try {
      o.vis = JSON.parse(e.dataset.visual);
    } catch {
    }
  }
  if (e.dataset.qid) {
    o.c = e.dataset.text || "";
    o.q = e.dataset.qid;
  }
  return o;
});
function ensureTabs() {
  if (chatTabsState) return chatTabsState;
  const saved = store.get(tabsStoreKey(), null);
  if (saved && Array.isArray(saved.tabs) && saved.tabs.length) chatTabsState = saved;
  else {
    const legacy = store.get("chat", null);
    const first = { id: "t" + Date.now(), msgs: Array.isArray(legacy) ? legacy : [], ts: Date.now(), created: Date.now() };
    chatTabsState = { activeId: first.id, tabs: [first] };
  }
  if (!chatTabsState.tabs.some((x) => "conv" in x)) {
    const oldest = [...chatTabsState.tabs].sort((a, b) => (a.ts || 0) - (b.ts || 0))[0];
    chatTabsState.tabs.forEach((x) => {
      x.conv = x === oldest ? null : x.id;
    });
  }
  if (chatTabsState && Array.isArray(chatTabsState.tabs)) chatTabsState.tabs.forEach((t2) => {
    if (t2 && !t2.created) t2.created = t2.ts || Date.now();
  });
  persistTabs();
  return chatTabsState;
}
const convId = () => {
  const tb = activeTab();
  return tb && tb.conv ? tb.conv : null;
};
const lastUserText = () => {
  const tb = activeTab();
  const ms = tb && tb.msgs || [];
  for (let i = ms.length - 1; i >= 0; i--) if (ms[i].r === "user") return String(ms[i].c || "");
  return "";
};
function persistTabs() {
  if (chatTabsState) store.set(tabsStoreKey(), chatTabsState);
  renderTabCount();
}
function activeTab() {
  const st = ensureTabs();
  return st.tabs.find((x) => x.id === st.activeId) || st.tabs[0];
}
function renderTabCount() {
  const st = chatTabsState || store.get(tabsStoreKey(), null);
  const el = $("#tabCount");
  if (el) el.textContent = String(st && st.tabs ? st.tabs.length : 1);
}
function saveChat() {
  const tab = activeTab();
  if (!tab) return;
  tab.msgs = snapshotMsgs();
  tab.ts = Date.now();
  store.set("chat", tab.msgs);
  persistTabs();
}
function drawTab(tab) {
  $("#msgs").innerHTML = "";
  if (!tab || !tab.msgs || !tab.msgs.length) return renderEmpty();
  tab.msgs.forEach((x) => {
    const el = bubble(x.r, x.c, x.vis ? { visual: x.vis } : x.v ? { vid: x.v } : {});
    if (x.q) {
      el.dataset.qid = x.q;
      offqBubbleState(el, "sending");
    }
  });
}
function createChatTab() {
  saveChat();
  const st = ensureTabs();
  const curTab = activeTab();
  st.tabs = st.tabs.filter((x) => x === curTab || x.msgs && x.msgs.length);
  if (curTab && !(curTab.msgs && curTab.msgs.length)) {
    st.activeId = curTab.id;
    persistTabs();
    renderTabCount();
    closeTabSwitcher();
    if (cur !== "chat") go("chat");
    setTimeout(() => {
      var _a2;
      return (_a2 = $("#input")) == null ? void 0 : _a2.focus();
    }, 60);
    return;
  }
  const tab = { id: "t" + Date.now(), msgs: [], ts: Date.now(), conv: "t" + Date.now(), created: Date.now() };
  tab.conv = tab.id;
  st.tabs.unshift(tab);
  st.activeId = tab.id;
  persistTabs();
  setupBoxEl = null;
  renderEmpty();
  renderTabCount();
  closeTabSwitcher();
  if (cur !== "chat") go("chat");
  setTimeout(() => {
    var _a2;
    return (_a2 = $("#input")) == null ? void 0 : _a2.focus();
  }, 60);
}
function switchChatTab(id) {
  const st = ensureTabs();
  if (id === st.activeId) {
    closeTabSwitcher();
    return;
  }
  saveChat();
  st.activeId = id;
  persistTabs();
  setupBoxEl = null;
  drawTab(activeTab());
  closeTabSwitcher();
  if (cur !== "chat") go("chat");
  flushOfflineQueue();
}
function closeChatTab(id) {
  const st = ensureTabs();
  const i = st.tabs.findIndex((x) => x.id === id);
  if (i < 0) return;
  const was = st.activeId === id;
  st.tabs.splice(i, 1);
  if (!st.tabs.length) {
    const tab = { id: "t" + Date.now(), msgs: [], ts: Date.now() };
    tab.conv = tab.id;
    st.tabs.push(tab);
    st.activeId = tab.id;
  } else if (was) st.activeId = st.tabs[Math.min(i, st.tabs.length - 1)].id;
  persistTabs();
  if (was) {
    setupBoxEl = null;
    drawTab(activeTab());
  }
  renderTabList();
}
const tabTitle = (tab) => {
  const f = (tab.msgs || []).find((m) => m.r === "user" && m.c);
  return f ? String(f.c).slice(0, 60) : "New chat";
};
function renderTabList() {
  const el = $("#tabList");
  if (!el) return;
  const st = ensureTabs();
  el.innerHTML = "";
  [...st.tabs].sort((a, b) => (b.ts || 0) - (a.ts || 0)).forEach((tab) => {
    const row = document.createElement("div");
    row.className = "tab-item" + (tab.id === st.activeId ? " on" : "");
    const main = document.createElement("button");
    main.className = "tt";
    main.style.cssText = "background:none;border:0;text-align:left;padding:0";
    const when = tab.ts ? new Date(tab.ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
    main.innerHTML = `<b>${esc(tabTitle(tab))}</b><span>${esc(when)}</span>`;
    main.onclick = () => switchChatTab(tab.id);
    const x = document.createElement("button");
    x.className = "tab-close";
    x.textContent = "\u2715";
    x.setAttribute("aria-label", "Close chat");
    x.onclick = (e) => {
      e.stopPropagation();
      closeChatTab(tab.id);
    };
    row.append(main, x);
    el.appendChild(row);
  });
}
function openTabSwitcher() {
  renderTabList();
  const e = $("#tabSwitcher");
  if (e) e.hidden = false;
}
function closeTabSwitcher() {
  const e = $("#tabSwitcher");
  if (e) e.hidden = true;
}
$("#newChatBtn") && ($("#newChatBtn").onclick = () => createChatTab());
$("#tabCountBtn") && ($("#tabCountBtn").onclick = () => openTabSwitcher());
$("#tabSwitcherClose") && ($("#tabSwitcherClose").onclick = () => closeTabSwitcher());
$("#tabNewBtn") && ($("#tabNewBtn").onclick = () => createChatTab());
(_c = $("#tabSwitcher")) == null ? void 0 : _c.addEventListener("click", (e) => {
  if (e.target.id === "tabSwitcher") closeTabSwitcher();
});
async function loadHistory() {
  const st = ensureTabs();
  const tab = activeTab();
  const draw = (list) => {
    if (!list.length) return renderEmpty();
    $("#msgs").innerHTML = "";
    list.forEach((x) => {
      const el = bubble(x.r, x.c, x.vis ? { visual: x.vis } : x.v ? { vid: x.v } : {});
      if (x.q) {
        el.dataset.qid = x.q;
        offqBubbleState(el, "sending");
      }
    });
  };
  if (tab && tab.msgs && tab.msgs.length) {
    draw(tab.msgs);
    renderTabCount();
    return;
  }
  if (st.tabs.length === 1) {
    try {
      const d = await api("history");
      if (document.querySelector("#msgs .msg")) return;
      if (d.ok) {
        const list = d.messages.filter((m) => m.content).map((m) => ({ r: m.role, c: m.content.replace(/^\[screenshot\] /, "\u{1F5BC}\uFE0F ").replace(/^\[app\] /, "") }));
        if (list.length) {
          draw(list);
          saveChat();
          return;
        }
      }
    } catch {
    }
  }
  if (document.querySelector("#msgs .msg")) return;
  renderEmpty();
}
let coords = store.get("coords", null);
function getCoords() {
  return new Promise((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition((p) => {
      coords = { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() };
      store.set("coords", coords);
      res(coords);
    }, () => res(null), { timeout: 8e3, maximumAge: 36e5 });
  });
}
function tabFieldsObj() {
  const tb = activeTab();
  return { tabId: tb ? tb.id : "", tabTs: tb ? tb.created || tb.ts || 0 : 0 };
}
async function assist(text, edited) {
  const local = localCommand(text);
  if (local) return { ok: true, local: true, ...local };
  const c = coords && Date.now() - coords.at < 864e5 ? coords : null;
  let d = await api("assist", { method: "POST", json: { text, tz, voiceId: S.voiceId, conv: convId(), ...edited ? { edited: true } : {}, ...c ? { lat: c.lat, lon: c.lon } : {}, ...tabFieldsObj() } });
  if (d.need === "location") {
    const g = await getCoords();
    if (g) d = await api("assist", { method: "POST", json: { text, tz, voiceId: S.voiceId, conv: convId(), ...edited ? { edited: true } : {}, lat: g.lat, lon: g.lon, ...tabFieldsObj() } });
  }
  return d;
}
const fmtDur = (s) => {
  s = Math.max(0, Math.round(s || 0));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
function vidDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("julie-vids", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("vids");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function vidPut(job, blob) {
  try {
    const db = await vidDb();
    await new Promise((res, rej) => {
      const tx = db.transaction("vids", "readwrite");
      tx.objectStore("vids").put(blob, job);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
    const keep = store.get("vidJobs", []);
    if (!keep.includes(job)) keep.push(job);
    while (keep.length > 5) {
      const old = keep.shift();
      if (old !== job) vidDel(old);
    }
    store.set("vidJobs", keep);
  } catch {
  }
}
async function vidGet(job) {
  try {
    const db = await vidDb();
    return await new Promise((res) => {
      const rq = db.transaction("vids").objectStore("vids").get(job);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => res(null);
    });
  } catch {
    return null;
  }
}
async function vidDel(job) {
  try {
    const db = await vidDb();
    db.transaction("vids", "readwrite").objectStore("vids").delete(job);
  } catch {
  }
}
function probeDur(pv) {
  try {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      if (v.duration && isFinite(v.duration)) {
        pv.dur = fmtDur(v.duration);
        showChip();
      }
    };
    v.src = pv.url;
  } catch {
  }
}
let pendingVideo = null;
let pendingFile = null;
let pendingPlugin = null;
function showChip() {
  const c = $("#attachChip");
  if (!c) return;
  const parts = [];
  if (pendingVideo) parts.push("\u{1F4CE} " + pendingVideo.name + (pendingVideo.dur ? " \xB7 " + pendingVideo.dur : "") + " \xB7 " + t("attachChatNote"));
  if (pendingFile) parts.push("\u{1F4CE} " + pendingFile.name);
  if (pendingPlugin) parts.push("\u{1F9E9} " + pendingPlugin.label);
  if (!parts.length) {
    c.hidden = true;
    return;
  }
  $("#attachChipTxt").textContent = parts.join(" \xB7 ");
  c.hidden = false;
}
$("#attachChipX").onclick = () => {
  if (pendingVideo && pendingVideo.url) URL.revokeObjectURL(pendingVideo.url);
  pendingVideo = null;
  pendingFile = null;
  pendingPlugin = null;
  showChip();
  updateBtn();
};
let busy = false;
const sendQueue = [];
const sendQueueEls = [];
let queueTimer = null;
let lastSentText = "", lastSentAt = 0;
function isDupSend(text) {
  const now = Date.now();
  if (text && text === lastSentText && now - lastSentAt < 4e3) return true;
  lastSentText = text;
  lastSentAt = now;
  return false;
}
let composerComposing = false;
function clearComposer(sentText) {
  const inp = $("#input");
  if (!inp) return;
  if (sentText && inp.value.trim() !== sentText.trim()) return;
  if (composerComposing) {
    try {
      inp.blur();
    } catch {
    }
    composerComposing = false;
  }
  inp.value = "";
  try {
    inp.setSelectionRange(0, 0);
  } catch {
  }
  inp.dispatchEvent(new Event("input", { bubbles: true }));
  autoGrow();
  updateBtn();
  if (document.activeElement !== inp) {
    try {
      inp.focus({ preventScroll: true });
    } catch {
    }
  }
}
function restoreComposer(sentText) {
  const inp = $("#input");
  if (!inp || !sentText || inp.value.trim()) return;
  inp.value = sentText;
  autoGrow();
  updateBtn();
}
function queueMessage(text) {
  if (isDupSend(text)) return;
  const rt = replyTo;
  replyTo = null;
  hideReplyBar();
  const bEl = bubble("user", text);
  if (rt) {
    const q = document.createElement("span");
    q.className = "quote-in";
    q.textContent = (rt.who === "user" ? "You: " : "Julie: ") + rt.text.slice(0, 140);
    bEl.prepend(q);
  }
  sendQueue.push(text);
  sendQueueEls.push(bEl);
  clearComposer(text);
  saveChat();
  if (!queueTimer) queueTimer = setInterval(() => {
    if (!busy && sendQueue.length) drainQueue();
    if (!sendQueue.length && queueTimer) {
      clearInterval(queueTimer);
      queueTimer = null;
    }
  }, 1e3);
}
async function drainQueue() {
  if (busy || !sendQueue.length) return;
  const batch = sendQueue.splice(0).filter((x, i, a) => x !== a[i - 1]).join("\n");
  const els = sendQueueEls.splice(0);
  await send(batch, { batched: true, els });
}
const OFFQ_KEY = "offlineQueue";
let offqFlushing = false, offqCoolUntil = 0;
function offqLoad() {
  const v = store.get(OFFQ_KEY, []);
  return Array.isArray(v) ? v : [];
}
function offqSave(q) {
  store.set(OFFQ_KEY, q);
}
function offqBubbleState(el, state) {
  var _a2;
  if (!el) return;
  if (state === "sending") {
    el.classList.add("queued");
    let tag = el.querySelector(".send-state");
    if (!tag) {
      tag = document.createElement("span");
      tag.className = "send-state";
      el.appendChild(tag);
    }
    tag.textContent = t("msgSending");
  } else {
    el.classList.remove("queued");
    (_a2 = el.querySelector(".send-state")) == null ? void 0 : _a2.remove();
    delete el.dataset.qid;
  }
}
function markOffqBubble(id, state) {
  let el = null;
  try {
    el = document.querySelector('[data-qid="' + CSS.escape(String(id)) + '"]');
  } catch {
  }
  offqBubbleState(el, state);
  saveChat();
}
function enqueueOffline(text, serverText, bEl) {
  const item = { id: "q" + Date.now() + Math.floor(Math.random() * 1e3), text, serverText, at: Date.now(), conv: convId() };
  const q = offqLoad();
  q.push(item);
  offqSave(q);
  offqCoolUntil = Date.now() + 2e4;
  if (bEl) {
    bEl.dataset.qid = item.id;
    offqBubbleState(bEl, "sending");
  }
  saveChat();
  return item;
}
async function showAssistReply(d, text, restore) {
  let reply = String(d.reply || "");
  reply = reply.replace(/\[\[TEMPLATES\]\]/g, "").trim();
  if (!d.ok && !reply) {
    typing(false);
    if (restore) restoreComposer(text);
    bubble("bot", d.error || t("netErr"));
    return;
  }
  const p = await runAction(d.action, true);
  typing(false);
  const shown = p.blockedKey ? tChat(p.blockedKey, text) : reply + (p.say ? "\n" + p.say : "");
  let bel = null;
  voiceAllowForButtons(p.buttons, shown, () => bel && document.body.contains(bel), !(S.vf && !d.visual));
  bel = bubble("bot", shown, { buttons: p.buttons, ...d.image ? { img: d.image } : {}, ...d.visual ? { visual: d.visual } : {} });
  if (S.vf && d.visual) speak((d.visual.title || "Visual lecture") + " lecture ready. Card tap cheyu.");
  else if (S.vf) speak(shown);
  if (d.video_started) {
    toast(t("started"));
    if (d.video_num != null && d.video_job) pollChatVideo(d.video_num, d.video_job);
  }
  if (d.browse_started || d.agent_started) pollSetup();
}
async function flushOfflineQueue() {
  if (offqFlushing) return;
  if (!offqLoad().length) return;
  if (Date.now() < offqCoolUntil) return;
  if (navigator.onLine === false) return;
  offqFlushing = true;
  let sentAny = false;
  try {
    for (; ; ) {
      const items = offqLoad();
      if (!items.length) break;
      if (busy) break;
      const tabs = ensureTabs().tabs || [];
      const tabConvs = new Set(tabs.map((x) => {
        var _a2;
        return (_a2 = x.conv) != null ? _a2 : null;
      }));
      const idx = items.findIndex((it) => {
        var _a2;
        return it.conv === convId() || !tabConvs.has((_a2 = it.conv) != null ? _a2 : null);
      });
      if (idx < 0) break;
      const item = items[idx];
      busy = true;
      typing(true);
      let d;
      try {
        d = await assist(item.serverText, false);
      } catch (e) {
        busy = false;
        typing(false);
        if (e.message === "net" && e.kind === "network") {
          offqCoolUntil = Date.now() + 2e4;
          break;
        }
        offqSave(items.filter((x) => x !== item));
        markOffqBubble(item.id, "sent");
        if (e.message !== "login") {
          restoreComposer(item.text);
          bubble("sys", e.message === "net" ? errText(e) : t("netErr"));
        }
        continue;
      }
      offqSave(items.filter((x) => x !== item));
      markOffqBubble(item.id, "sent");
      try {
        await showAssistReply(d, item.text, false);
      } catch {
        typing(false);
      }
      busy = false;
      saveChat();
      sentAny = true;
    }
  } finally {
    offqFlushing = false;
  }
  if (sentAny) toast(t("queueSent"));
}
function restoreOfflineQueue() {
  var _a2;
  const q = offqLoad();
  for (const item of q) {
    const tabs = ensureTabs().tabs || [];
    const tabConvs = new Set(tabs.map((x) => {
      var _a3;
      return (_a3 = x.conv) != null ? _a3 : null;
    }));
    if (item.conv !== convId() && tabConvs.has((_a2 = item.conv) != null ? _a2 : null)) continue;
    let el = null;
    try {
      el = document.querySelector('[data-qid="' + CSS.escape(String(item.id)) + '"]');
    } catch {
    }
    if (!el) {
      el = bubble("user", item.text);
      el.dataset.qid = item.id;
      offqBubbleState(el, "sending");
    }
  }
  saveChat();
  flushOfflineQueue();
}
async function send(text, opts) {
  text = (text || "").trim();
  if (!text && !pendingVideo && !pendingFile && !pendingPlugin) return;
  if (!text && pendingVideo) text = t("attachVideoMsg");
  if (!text && pendingFile) text = t("attachFileMsg");
  clearComposer(text);
  const dnsWant = !pendingVideo && !pendingFile && !pendingPlugin && !(opts && opts.batched) ? dnsIntent(text) : "";
  if (dnsWant) {
    bubble("user", text);
    saveChat();
    await askDns(dnsWant, (m) => {
      bubble("bot", m);
      saveChat();
    });
    return;
  }
  if (busy && !(opts && opts.batched)) {
    queueMessage(text);
    return;
  }
  if (!(opts && opts.batched) && isDupSend(text)) return;
  busy = true;
  const rt = replyTo;
  replyTo = null;
  hideReplyBar();
  const pv = pendingVideo;
  const editEl = editingEl;
  let bEl;
  if (opts && opts.batched) {
    bEl = opts.els && opts.els[opts.els.length - 1] || null;
  } else if (editEl && !pv) {
    bEl = editEl;
    bEl.dataset.text = text;
    const sp = bEl.querySelector(".msg-text");
    if (sp) sp.innerHTML = linkify(text);
  } else bEl = bubble("user", text, pv ? { vid: pv } : {});
  if (editEl) {
    if (!editEl.querySelector(".edited-tag")) {
      const tg = document.createElement("span");
      tg.className = "edited-tag";
      tg.textContent = " \xB7 edited";
      editEl.appendChild(tg);
    }
    editingEl = null;
  }
  let serverText = text;
  if (rt) serverText += `
(Replying to ${rt.who === "user" ? "my own" : "Julie's"} earlier message: "${rt.text.slice(0, 200)}")`;
  if (pendingVideo) serverText += `
[[EDITVIDEO: ${pendingVideo.job}]]`;
  if (pendingFile) serverText += `
[[FILE: ${pendingFile.id}]]`;
  if (pendingPlugin) serverText += `
[[PLUGIN: ${pendingPlugin.id}]]`;
  const hadAttach = !!(pv || pendingFile || pendingPlugin);
  pendingVideo = null;
  pendingFile = null;
  pendingPlugin = null;
  showChip();
  try {
    const d = await assist(serverText, !!editEl);
    await showAssistReply(d, text, true);
  } catch (e) {
    typing(false);
    if (e.message === "login") {
      restoreComposer(text);
    } else if (e.message === "net" && e.kind === "network" && !editEl && !hadAttach) {
      enqueueOffline(text, serverText, bEl);
    } else {
      restoreComposer(text);
      bubble("sys", e.message === "net" ? errText(e) : t("netErr"));
      checkSetupPrompt(true);
    }
  }
  busy = false;
  saveChat();
  if (typeof phonePollKick === "function") phonePollKick(); // quota audit: a chat order may have just queued a phone task — poll now, not after idle backoff
  flushOfflineQueue();
  if (sendQueue.length) drainQueue();
}
let chatPoll = null, chatPollGen = 0;
function videoBubble(num, url) {
  var _a2;
  const el = $("#msgs");
  if (!el) return;
  (_a2 = $("#msgs .empty")) == null ? void 0 : _a2.remove();
  const d = document.createElement("div");
  d.className = "msg bot";
  d.innerHTML = `<b>${esc(t("jobDone"))} \u2014 video ${num}</b><video controls preload="metadata" playsinline src="${url}" style="width:100%;border-radius:12px;margin-top:6px"></video><br><a href="${url}" download="divya-video-${num}.mp4">${esc(t("histWatch"))}</a>`;
  el.appendChild(d);
  scrollDown();
  saveChat();
}
function videoBubbleFail(num) {
  var _a2;
  (_a2 = document.getElementById("prog-" + num)) == null ? void 0 : _a2.remove();
  bubble("bot", `${t("jobFail")} \u2014 video ${num}`);
  saveChat();
}
function showProgress(num, v) {
  var _a2;
  let d = document.getElementById("prog-" + num);
  if (!d) {
    (_a2 = $("#msgs .empty")) == null ? void 0 : _a2.remove();
    d = document.createElement("div");
    d.className = "msg bot prog";
    d.id = "prog-" + num;
    $("#msgs").appendChild(d);
  }
  const pct = Math.max(3, Math.min(99, v.pct || 5));
  d.innerHTML = `<div class="small muted">${esc(v.note || "Video tayaru avuthondi\u2026")}</div><div class="progbar"><i style="width:${pct}%"></i></div><div class="small"><b>${pct}%</b> \u2014 video ${num}</div>`;
  scrollDown();
}
async function pollChatVideo(num, job) {
  if (chatPoll) clearTimeout(chatPoll);
  const gen = ++chatPollGen, startedAt = Date.now();
  let fails = 0, tickBusy = false, stopped = false;
  const stop = () => {
    stopped = true;
    if (gen === chatPollGen && chatPoll) {
      clearTimeout(chatPoll);
      chatPoll = null;
    }
  };
  const tick = async () => {
    if (stopped || gen !== chatPollGen || tickBusy) return;
    tickBusy = true;
    try {
      await tickBody();
    } catch {
      fails++;
    } finally {
      tickBusy = false;
    }
    if (!stopped && gen === chatPollGen) chatPoll = setTimeout(tick, document.hidden ? 6e4 : Math.min(15e3 * Math.pow(2, fails), 3e5)); // quota audit: was 10s
  };
  const tickBody = async () => {
    var _a2;
    if (Date.now() - startedAt > 35 * 6e4) {
      stop();
      return;
    }
    let v = null;
    try {
      const d = await api("videos");
      v = (d.videos || []).find((x) => x.job === job || x.n === num);
      fails = 0;
    } catch (e) {
      fails++;
      return;
    }
    if (!v) return;
    if (v.state === "failed") {
      stop();
      videoBubbleFail(num);
      return;
    }
    if (v.state === "running" || v.state === "queued") {
      showProgress(num, v);
      return;
    }
    if (v.state === "done" && v.has_result) {
      stop();
      (_a2 = document.getElementById("prog-" + num)) == null ? void 0 : _a2.remove();
      try {
        const r = await apiFetch("result?job=" + job, { headers: { authorization: "Bearer " + S.token } }, true);
        if (!r.ok) {
          videoBubbleFail(num);
          return;
        }
        videoBubble(num, URL.createObjectURL(await r.blob()));
      } catch {
        videoBubbleFail(num);
      }
    }
  };
  tick();
}
let lastAutoLog = [];
function renderAutoLog() {
  const ul = $("#autoLog");
  if (!ul) return;
  const card = $("#autoLogCard");
  if (card) card.hidden = !lastAutoLog.length;
  ul.innerHTML = lastAutoLog.map((e) => {
    const when = e.at ? new Date(e.at).toLocaleString() : "";
    const who = e.provider ? (PNAMES[e.provider] || e.provider) + ": " : "";
    return `<li class="muted small">${esc(when)} \u2014 ${esc(who + (e.action || ""))}${e.why ? " \u2014 " + esc(e.why) : ""} (${esc(e.result || "")})</li>`;
  }).join("");
}
let setupPoll = null, setupPollGen = 0, setupBoxEl = null, lastPauseSig = "", lastSetupStatus = null;
function syncOneTapBtn() {
  const b = $("#oneTapBtn");
  if (b) b.disabled = !S.consent;
}
async function startOneTapSetup(allowGiven) {
  if (allowGiven) {
    S.consent = true;
    store.set("consent", true);
    const cb = $("#consent");
    if (cb) cb.checked = true;
  }
  if (!S.consent) {
    if (!needConsent(() => startOneTapSetup(true))) return;
    return;
  }
  const btn = $("#oneTapBtn");
  if (btn) btn.disabled = true;
  try {
    let email = S.account && S.account.email || "";
    if (!email) {
      try {
        const me = await api("me");
        email = me.account && me.account.email || "";
      } catch {
      }
    }
    const startId = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const d = await api("setup/start", { method: "POST", json: { email, providers: ["groq", "openrouter", "gemini", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai", "elevenlabs", "stability", "jina", "kaggle", "pexels"], startId } });
    if (!d.ok) {
      toast(d.error || t("netErr"), true);
      return;
    }
    location.hash = "#/chat";
    if (activeTab()) store.set("setupTab", activeTab().id);
    bubble("bot", t("setupRunning"));
    pollSetup();
  } finally {
    syncOneTapBtn();
  }
}
let setupPause = null;
function setupProgressHtml(p, compact = false) {
  if (!p || typeof p !== "object") return "";
  const models = p.models || {}, servers = p.servers || {}, keys = p.keys || {};
  const added = Array.isArray(models.added) ? models.added : [];
  const modelItems = Array.isArray(models.items) ? models.items : [];
  const serverItems = Array.isArray(servers.items) ? servers.items : [];
  const failures = Array.isArray(p.failures) ? p.failures : [];
  const line = `<div class="muted small">${esc(t("setupModelsAdded"))}: ${Number(models.count) || 0}/${Number(models.target) || 0} \xB7 ${esc(t("setupServersAdded"))}: ${Number(servers.count) || 0}/${Number(servers.max) || 0} \xB7 ${esc(t("setupKeysAdded"))}: ${Number(keys.count) || 0}</div>`;
  if (compact) return `<div><b>${esc(t("setupNow"))}:</b> ${esc(p.currentStep || "")}</div>${line}`;
  const modelList = modelItems.filter((m) => m && m.state !== "pending").map((m) => `<div class="muted small">${esc(m.name || m.id || "")} \u2014 ${esc(m.state || "")}${m.reason ? ` \xB7 ${esc(m.reason)}` : ""}</div>`).join("");
  const serverList = serverItems.map((s2) => `<div class="muted small">${esc(s2.name || "")} \u2014 ${esc(s2.state || "")}</div>`).join("");
  const failList = failures.map((f) => `<div class="muted small">\u26A0 ${esc(f.name || f.id || "")} \u2014 ${esc(f.reason || "")}</div>`).join("");
  return `<div class="setup-progress"><div><b>${esc(t("setupNow"))}:</b> ${esc(p.currentStep || "")}</div>${line}${added.length ? `<div class="muted small">${esc(added.join(", "))}</div>` : ""}${modelList}${serverList}${failList}${p.nextAction ? `<div class="muted small"><b>${esc(t("setupNext"))}:</b> ${esc(p.nextAction)}</div>` : ""}</div>`;
}
function setupStepLabel(st) {
  const name = st.name || st.id || st.site || "";
  const state = String(st.state || "").toLowerCase();
  const queued = state === "queued" || state === "pending" || state === "waiting";
  const mark = state === "done" ? "\u2713 " : state === "paused" ? "\u23F8 " : state === "failed" ? "\u2717 " : state === "stalled" ? "\u26A0 " : queued ? "\xB7 " : "\u2026 ";
  const word = state === "done" ? t("setupStepDone") : state === "paused" ? t("setupStepPaused") : state === "failed" ? t("setupStepFailed") : state === "stalled" ? t("setupStepStalled") : queued ? t("stepNot") : t("setupStepRunning");
  return `<div class="muted small">${esc(mark + name + ": " + word)}${st.note ? " \u2014 " + esc(st.note) : ""}</div>`;
}
function agentNeedsCard(a) {
  return !!(a && (a.active || !a.reported && ["done", "failed", "stopped", "unverified"].includes(String(a.state || "").toLowerCase())));
}
function renderBrowseBox(d, br) {
  var _a2;
  if (!setupBoxEl || !document.body.contains(setupBoxEl)) {
    (_a2 = $("#msgs .empty")) == null ? void 0 : _a2.remove();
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
  if (setupBoxEl.querySelector("[data-tc-img]")) {
    tcStart();
    const ci = setupBoxEl.querySelector(".browser-card img");
    if (ci) ci.onclick = () => openLive(paused);
  } else tcStop();
  scrollDown();
}
function renderSetupBox(d) {
  var _a2, _b2, _c2;
  lastSetupStatus = d;
  const tt = (k, ...a) => tChat(k, lastUserText(), ...a);
  const steps0 = Array.isArray(d.steps) ? d.steps : [];
  const paused0 = steps0.some((s) => String(s.state || "").toLowerCase() === "paused") || d.current && String(d.current.state || "").toLowerCase() === "paused";
  const ownerTab = store.get("setupTab", null);
  if (!paused0 && !agentNeedsCard(d.agent) && ownerTab && activeTab() && activeTab().id !== ownerTab) {
    if (setupBoxEl && document.body.contains(setupBoxEl)) setupBoxEl.remove();
    setupBoxEl = null;
    return;
  }
  if (agentNeedsCard(d.agent) && activeTab()) store.set("setupTab", activeTab().id);
  else if (!ownerTab && activeTab()) store.set("setupTab", activeTab().id);
  const browseActive0 = d.browse && d.browse.active;
  const agentJob = agentNeedsCard(d.agent) ? d.agent : null;
  const setupRunning0 = !!(d.current && (d.current.state === "running" || d.current.state === "paused"));
  const agentTerminal0 = !!(agentJob && !agentJob.active);
  if (agentJob && (agentTerminal0 ? !paused0 : !setupRunning0) && !browseActive0) {
    if (!setupBoxEl || !document.body.contains(setupBoxEl)) {
      (_a2 = $("#msgs .empty")) == null ? void 0 : _a2.remove();
      setupBoxEl = document.createElement("div");
      setupBoxEl.className = "msg bot setup-box";
      $("#msgs").appendChild(setupBoxEl);
    }
    const st = alltimeStateCache[agentJob.job];
    const enA = S.lang === "en", aState = String(agentJob.state || "").toLowerCase();
    let html2;
    if (!agentJob.active) {
      const title2 = aState === "done" ? enA ? "App ready" : "App ready ayyindhi" : enA ? "App build didn't finish" : "App build complete avvaledu";
      html2 = `<b>${esc(title2)}</b>` + (agentJob.task ? `<div class="muted small">${esc(agentJob.task)}</div>` : "") + (aState === "done" && agentJob.answer ? `<div>${esc(String(agentJob.answer).slice(0, 700))}</div>` : "") + (agentJob.output && agentJob.output.source === "built-in-template-fallback" ? `<div class="muted small">Built-in template fallback</div>` : "") + (aState !== "done" ? `<div class="muted small">${esc(agentJob.note || (enA ? "It failed at the agent machine. Nothing was faked \u2014 ask again to retry." : "Agent machine daggara fail ayyindhi. Fake cheyyaledhu \u2014 malli adigithe retry chestha."))}</div>` : "") + (aState === "done" && agentJob.output ? `<div class="act"><button class="pill" data-a="agent-open">${esc(enA ? "Open app" : "App open cheyu")}</button></div>` : "");
      setLive("setup", "");
    } else {
      html2 = `<b>${esc(agentJob.task || "")}</b><div class="muted small">${esc((agentJob.step || agentJob.state || "") + (agentJob.note ? " \u2014 " + agentJob.note : ""))}</div>`;
      if (st === true) html2 += `<div>${esc(t("alltimeGranted"))}</div><div class="act"><button class="pill" data-a="alltime-revoke">${esc(t("alltimeRevoke"))}</button></div>`;
      else if (st === void 0) alltimeFetch(agentJob.job).then(() => {
        if (lastSetupStatus === d) renderSetupBox(d);
      });
    }
    setupBoxEl.innerHTML = html2;
    const ob = setupBoxEl.querySelector('[data-a="agent-open"]');
    if (ob) ob.onclick = async () => {
      const r = await api("agent/output?job=" + encodeURIComponent(agentJob.job), { primary: true }).catch(() => null);
      if (r && r.ok && r.html) {
        const u2 = URL.createObjectURL(new Blob([r.html], { type: "text/html" }));
        window.open(u2, "_blank");
      } else toast(enA ? "App file could not be loaded." : "App file load avvaledu.", false);
    };
    const rb = setupBoxEl.querySelector('[data-a="alltime-revoke"]');
    if (rb) rb.onclick = async () => {
      const r = await api("tasks/allow/revoke", { method: "POST", json: { taskId: agentJob.job } }).catch(() => ({}));
      if (r && r.ok) {
        alltimeStateCache[agentJob.job] = false;
        toast(t("alltimeRevoked"), true);
        loadSetupState();
      } else toast(t("notifExpired"), false);
    };
    scrollDown();
    return;
  }
  if (!paused0 && !browseActive0 && d.state !== "done" && d.state !== "failed") {
    if (!setupBoxEl || !document.body.contains(setupBoxEl)) {
      (_b2 = $("#msgs .empty")) == null ? void 0 : _b2.remove();
      setupBoxEl = document.createElement("div");
      setupBoxEl.className = "msg bot setup-box";
      $("#msgs").appendChild(setupBoxEl);
    }
    setupBoxEl.innerHTML = `<span class="muted small">${esc(tt("setupRunning"))} ${esc(tChat("setupFeedLine", lastUserText()))}</span>`;
    scrollDown();
    return;
  }
  const steps = Array.isArray(d.steps) ? d.steps : null;
  const cur2 = d.current;
  const brd = d.browse || null;
  const setupActive = !!(cur2 && (cur2.state === "running" || cur2.state === "paused"));
  if (brd && !setupActive && (brd.active || !brd.reported)) {
    renderBrowseBox(d, brd);
    return;
  }
  if (!steps && !cur2) return;
  if (!setupBoxEl || !document.body.contains(setupBoxEl)) {
    (_c2 = $("#msgs .empty")) == null ? void 0 : _c2.remove();
    setupBoxEl = document.createElement("div");
    setupBoxEl.className = "msg bot setup-box";
    $("#msgs").appendChild(setupBoxEl);
  }
  const state = String(d.state || cur2 && cur2.state || (d.active ? "running" : "")).toLowerCase();
  const done = state === "done";
  const failed = state === "failed" || state === "stopped";
  const stalled = state === "stalled" || d.stalled === true;
  const pausedStep = steps ? steps.find((s) => String(s.state || "").toLowerCase() === "paused") : cur2 && cur2.state === "paused" ? cur2 : null;
  const title = done ? tt("setupDone") : failed ? tt("setupFailed") : stalled ? tt("setupStalled") : pausedStep ? tt("setupPaused") : tt("setupRunning");
  setLive("setup", done || failed || stalled || pausedStep ? "" : title);
  const gmail = d.gmail || null;
  const gstate = gmail ? String(gmail.state || "").toLowerCase() : "";
  const gmailNeeds = gstate === "needs-scope" || gstate === "no-token";
  const gmailWaiting = gstate === "no-mail-yet";
  const gmailError = gstate === "error";
  const pauseKind = pausedStep ? String(pausedStep.kind || pausedStep.pause || "").toLowerCase() : "";
  const pauseIsEmail = !!pausedStep && !["sms", "phone", "code", "signin", "captcha"].includes(pauseKind);
  const newPause = pausedStep ? { id: pausedStep.id || pausedStep.provider || "" } : null;
  if (JSON.stringify(newPause) !== JSON.stringify(setupPause)) {
    setupPause = newPause;
  }
  const boxTitle = pausedStep ? pauseIsEmail ? tt("setupHeroWaiting") : tt("setupHeroPaused", pausedStep.name || pausedStep.id || "") : title;
  let html = `<b>${esc(boxTitle)}</b>`;
  if (steps) {
    const doneCount = steps.filter((s) => String(s.state || "").toLowerCase() === "done").length;
    if (!done && !failed) html += `<div class="muted small">${esc(tt("setupProgress", doneCount, steps.length))}</div>`;
    html += setupProgressHtml(d.progress);
    if (pausedStep) {
      const kind = pauseKind;
      let line = null;
      if (pauseIsEmail && (gmailWaiting || gstate === "ok")) line = tt("gmailWaitMail");
      else if (pauseIsEmail && gmailError) line = tt("gmailReadErr");
      else if (!(pauseIsEmail && gmailNeeds)) line = kind === "sms" || kind === "phone" || kind === "code" ? tt("setupPauseSms") : kind === "signin" ? tt("setupPauseSignin") : kind === "captcha" ? tt("setupPauseCaptcha") : tt("setupPauseEmail");
      if (line) html += `<div>${esc(line)}</div>`;
      if (pausedStep.parked) html += `<div class="muted small">${esc(tt("setupParkedLine"))}</div>`;
    }
    if (stalled && d.finished && d.finished.note) html += `<div class="muted small">${esc(d.finished.note)}</div>`;
  } else {
    html += `<div class="muted small">${esc(cur2.site || "")} \xB7 ${esc(cur2.step || "")}</div>` + (cur2.note ? `<div>${esc(cur2.note)}</div>` : "") + `<div class="muted small">${esc((d.providers || []).join(" \u2192 "))}${d.done && d.done.length ? " \xB7 \u2713 " + d.done.join(", ") : ""}</div>`;
  }
  if (gmailNeeds) {
    html += `<div class="card note" data-gmail-consent><b>${esc(t("gmailConsentT"))}</b><div>${esc(t("gmailConsentLine"))}</div><div class="act"><button class="pill" data-a="gmail">${esc(t("gmailAllowBtn"))}</button></div></div>`;
  }
  const secureProv = String(pausedStep && (pausedStep.provider || pausedStep.id) || cur2 && cur2.provider || "chain").toLowerCase();
  const needsSecureCard = !!pausedStep && pauseKind === "signin";
  if (needsSecureCard && passState === null) loadPasscard().then(() => {
    if (lastSetupStatus === d) renderSetupBox(d);
  });
  if (needsSecureCard && passState && !passSavedFor(secureProv)) html += securePassCardHtml(secureProv);
  const tcOn = !!(d.action && d.action.tc);
  if (tcOn) {
    html += `<div class="tc-panel"><b>${esc(tt("tcTitle"))}</b><div class="muted small">${esc(tt("tcHint"))}</div><img class="tc-img" data-tc-img alt=""></div>`;
  }
  const actionUrl = d.action && d.action.url || cur2 && cur2.url || "";
  window.__lvUrl = actionUrl;
  window.__lvJob = { state: cur2 && cur2.state || state, note: cur2 && cur2.note || title, pauseReason: cur2 && cur2.pauseReason || "", pausedAt: cur2 && cur2.pausedAt || 0, mailTries: cur2 && cur2.mailTries || 0, mailFetchAt: cur2 && cur2.mailFetchAt || 0 };
  window.__lvGmail = d.gmail && d.gmail.state || "";
  const jobActive = !!(cur2 && (cur2.state === "running" || cur2.state === "paused"));
  if (jobActive && !tcOn) {
    html += `<div class="browser-card"><img data-tc-img alt=""><div class="bc-meta"><span class="bc-dot"></span><span class="bc-step">${esc(cur2 && cur2.note || title)}</span></div></div>`;
  }
  html += `<div class="act"><button class="pill" data-a="live">${esc(tt("liveBtn"))}</button>` + (pausedStep ? `<button class="pill" data-a="done">${esc(tt("setupDidIt"))}</button>` : "") + (cur2 && cur2.state === "paused" && !pausedStep ? `<button class="pill" data-a="continue">${esc(tt("setupContinue"))}</button>` : "") + (failed || stalled ? `<button class="pill" data-a="retry">${esc(tt("setupRetry"))}</button>` : "") + `<button class="pill" data-a="take">${esc(tt("setupTake"))}</button><button class="pill" data-a="stop">${esc(tt("setupStop"))}</button></div>`;
  setupBoxEl.innerHTML = html;
  const pbSel = gmailNeeds ? '[data-a="gmail"]' : tcOn ? null : pausedStep ? pauseKind === "sms" || pauseKind === "phone" || pauseKind === "code" ? '[data-a="done"]' : pauseKind === "signin" ? '[data-a="take"]' : pauseKind === "captcha" ? '[data-a="take"]' : pauseIsEmail ? gmailWaiting || gstate === "ok" ? null : gmailError ? '[data-a="take"]' : '[data-a="done"]' : '[data-a="done"]' : cur2 && cur2.state === "paused" ? '[data-a="continue"]' : failed || stalled ? '[data-a="retry"]' : null;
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
  if (didIt) didIt.onclick = async () => {
    await api("setup/continue", { method: "POST", json: {} });
    pollSetup();
  };
  const gmailBtn = setupBoxEl.querySelector('[data-a="gmail"]');
  if (gmailBtn) {
    gmailBtn.onclick = () => {
      if (!setupBoxGmailVa || setupBoxGmailVa.done || setupBoxGmailVa.resolve("tap")) connectLink("google");
    };
    if (!setupBoxGmailAsked) {
      setupBoxGmailAsked = true;
      setupBoxGmailVa = startVoiceAllow({ text: t("gmailConsentLine") + " " + t("voiceAllowHint"), onYes: () => {
        const b = setupBoxEl.querySelector('[data-a="gmail"]');
        if (b) b.click();
      }, onNo: () => {
      }, alive: () => !!setupBoxEl.querySelector('[data-a="gmail"]') });
    }
  } else {
    setupBoxGmailAsked = false;
    setupBoxGmailVa = null;
  }
  const retry = setupBoxEl.querySelector('[data-a="retry"]');
  if (retry) retry.onclick = () => startOneTapSetup();
  const take = setupBoxEl.querySelector('[data-a="take"]');
  if (take) take.onclick = async () => {
    if (pausedStep && pausedStep.parked) {
      await api("setup/continue", { method: "POST", json: {} });
      pollSetup();
      return;
    }
    const kind = pausedStep && (pausedStep.kind || pausedStep.pause) || "signin";
    await api("setup/pause", { method: "POST", json: { reason: String(kind).toLowerCase() } });
    openLive(true);
    pollSetup();
  };
  const stop = setupBoxEl.querySelector('[data-a="stop"]');
  if (stop) stop.onclick = async () => {
    await api("setup/stop", { method: "POST", json: {} });
    pollSetup();
  };
  const cont = setupBoxEl.querySelector('[data-a="continue"]');
  if (cont) cont.onclick = async () => {
    await api("setup/continue", { method: "POST", json: {} });
    pollSetup();
  };
  if (tcOn) {
    tcBind(setupBoxEl);
    const ti = setupBoxEl.querySelector("[data-tc-text]");
    if (ti && tcTextKeep) {
      ti.value = tcTextKeep;
      ti.__tcPrev = tcTextKeep;
    }
    tcStart();
  } else if (setupBoxEl.querySelector("[data-tc-img]")) {
    tcStart();
    const ci = setupBoxEl.querySelector(".browser-card img");
    if (ci) ci.onclick = () => openLive(false);
  } else tcStop();
  const pauseSig = pausedStep ? String(pausedStep.id || pausedStep.provider || "") + ":" + String(pausedStep.kind || pausedStep.pause || "") + ":" + String(pausedStep.state || "") : "";
  if (pausedStep && pauseSig && pauseSig !== lastPauseSig) {
    lastPauseSig = pauseSig;
    announce(title);
  }
  if (!pausedStep) lastPauseSig = "";
  scrollDown();
}
let tcPoll = null, tcTextKeep = "";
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
let tcTypeBuf = "", tcTypeTimer = null;
function tcFlushType() {
  if (tcTypeTimer) {
    clearTimeout(tcTypeTimer);
    tcTypeTimer = null;
  }
  if (tcTypeBuf) {
    const t2 = tcTypeBuf;
    tcTypeBuf = "";
    api("setup/tc/input", { method: "POST", json: { type: "type", text: t2 } }).catch(() => {
    });
  }
}
function tcSend(json) {
  if (json && json.type === "type" && json.text) {
    tcTypeBuf += json.text;
    if (!tcTypeTimer) tcTypeTimer = setTimeout(tcFlushType, 90);
    return;
  }
  tcFlushType();
  api("setup/tc/input", { method: "POST", json }).catch(() => {
  });
}
let tcFrameSeq = 0;
function tcSetFrame(img, b64) {
  if (!img || !b64) return;
  const seq = ++tcFrameSeq;
  const pre = new Image();
  pre.onload = () => {
    if (seq !== tcFrameSeq) return;
    const done = () => {
      if (seq === tcFrameSeq) img.src = pre.src;
    };
    if (pre.decode) pre.decode().then(done).catch(done);
    else done();
  };
  pre.src = "data:image/jpeg;base64," + b64;
}
function tcWireTypeBox(inp) {
  if (!inp || inp.__tcWired) return;
  inp.__tcWired = true;
  if (inp.__tcPrev === void 0) inp.__tcPrev = inp.value || "";
  inp.addEventListener("input", () => {
    const v = inp.value, prev = inp.__tcPrev || "";
    if (v === prev) return;
    if (v.startsWith(prev)) {
      const add = v.slice(prev.length);
      if (add) tcSend({ type: "type", text: add });
    } else if (prev.startsWith(v)) {
      const n = prev.length - v.length;
      for (let i = 0; i < n; i++) tcSend({ type: "key", key: "Backspace" });
    } else if (v) {
      tcSend({ type: "type", text: v.slice(-1) });
    }
    inp.__tcPrev = v;
    tcTextKeep = v;
  });
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      tcSend({ type: "key", key: "Enter" });
      inp.value = "";
      inp.__tcPrev = "";
      tcTextKeep = "";
    }
  });
}
function tcStart() {
  if (tcPoll) return;
  tcPoll = 1;
  const fetchFrame = async () => {
    if (!tcPoll) return;
    const img = setupBoxEl && setupBoxEl.querySelector("[data-tc-img]");
    if (!img) {
      tcStop();
      return;
    }
    try {
      const d = await api("setup/tc");
      const im2 = setupBoxEl && setupBoxEl.querySelector("[data-tc-img]");
      if (d && d.ok && d.active && d.img && im2) tcSetFrame(im2, d.img);
    } catch {
    }
    if (tcPoll) tcPoll = setTimeout(fetchFrame, 800);
  };
  fetchFrame();
}
function tcStop() {
  if (tcPoll) {
    clearTimeout(tcPoll);
    clearInterval(tcPoll);
    tcPoll = null;
  }
}
function tcBind(box) {
  const img = box.querySelector("[data-tc-img]");
  if (img) img.onclick = () => openLive(true);
}
let livePoll = null, liveCtl = false;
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
  if (j.mailFetchAt) {
    try {
      bits.push("last " + new Date(j.mailFetchAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour12: false }));
    } catch {
    }
  }
  if (j.pausedAt) {
    const s = Math.max(0, Math.floor((Date.now() - j.pausedAt) / 1e3));
    bits.push(Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"));
  }
  if (bits.length) line += " \xB7 " + bits.join(" \xB7 ");
  return line;
}
function openLive(control) {
  let v = $("#liveView");
  if (!v) {
    v = document.createElement("div");
    v.id = "liveView";
    v.className = "liveview";
    v.hidden = true;
    v.innerHTML = `<div class="lv-head"><b data-lv-status></b><button class="lv-x" data-lv-close aria-label="Close">\u2715</button></div><div class="lv-sub" data-lv-step></div><div class="lv-stage"><img data-lv-img alt=""><div class="muted small" data-lv-wait>${esc(t("liveWaiting"))}</div></div><input class="lv-kbd" data-lv-text type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-hidden="true" tabindex="-1"><div class="lv-bar"><button class="lv-btn danger" data-lv-stop>${esc(t("setupStop"))}</button><button class="lv-btn primary" data-lv-done>${esc(t("setupDidIt"))}</button><button class="lv-btn" data-lv-take>${esc(t("setupTake"))}</button></div>`;
    document.body.appendChild(v);
    bindLive(v);
  }
  v.hidden = false;
  liveCtl = !!control;
  syncLiveCtl(v);
  applyLvMini();
  {
    const st = v.querySelector("[data-lv-status]");
    if (st) st.textContent = "Opening\u2026";
  }
  const fetchF = async () => {
    try {
      const d = await api("setup/tc");
      const im = v.querySelector("[data-lv-img]");
      const wt = v.querySelector("[data-lv-wait]");
      if (d && d.ok && d.active && d.img && im) {
        tcSetFrame(im, d.img);
        if (wt) wt.hidden = true;
      }
      if (d && d.url) window.__lvUrl = d.url;
      const st = v.querySelector("[data-lv-status]");
      if (st) {
        const host = String(window.__lvUrl || "").replace(/^https?:\/\//, "").split("/")[0];
        const j = window.__lvJob || {};
        const word = liveCtl ? "You control" : j.state === "done" ? "Completed" : j.state === "paused" ? "Paused" : j.state === "failed" || j.state === "stopped" ? "Failed" : "Working";
        st.textContent = host ? `${word} \xB7 ${host}` : word;
      }
      const sp = v.querySelector("[data-lv-step]");
      if (sp) sp.textContent = lvStepLine();
      const ue = v.querySelector("[data-lv-url]");
      if (ue) ue.textContent = window.__lvUrl || "";
    } catch {
    }
  };
  if (livePoll) {
    clearTimeout(livePoll);
    clearInterval(livePoll);
    livePoll = null;
  }
  const loop = async () => {
    await fetchF();
    if (!v.hidden) livePoll = setTimeout(loop, document.hidden ? 5e3 : liveCtl ? 800 : 2e3); // quota audit: was 500/1200ms setup/tc (auth+chain+frame reads each)
  };
  loop();
}
function closeLive() {
  const v = $("#liveView");
  if (v) v.hidden = true;
  if (livePoll) {
    clearTimeout(livePoll);
    clearInterval(livePoll);
    livePoll = null;
  }
}
function syncLiveCtl(v) {
  const tk = v.querySelector("[data-lv-take]");
  if (tk) {
    tk.classList.toggle("on", liveCtl);
    tk.textContent = liveCtl ? t("handBack") : t("setupTake");
  }
  if (!liveCtl) {
    const kbd = v.querySelector("[data-lv-text]");
    if (kbd && document.activeElement === kbd) kbd.blur();
  }
}
function bindLive(v) {
  const setLvStatus = (txt) => {
    const el = v.querySelector("[data-lv-status]");
    if (el) el.textContent = txt;
  };
  v.querySelectorAll(".lv-btn, .lv-x").forEach((b) => b.addEventListener("pointerdown", () => {
    b.classList.add("pressed");
    setTimeout(() => b.classList.remove("pressed"), 300);
  }));
  v.querySelector("[data-lv-close]").onclick = () => {
    setLvStatus("Closing\u2026");
    closeLive();
  };
  v.querySelector("[data-lv-stop]").onclick = async () => {
    setLvStatus("Stopping\u2026");
    await api("setup/stop", { method: "POST", json: {} }).catch(() => {
    });
    closeLive();
    pollSetup();
  };
  v.querySelector("[data-lv-done]").onclick = async () => {
    setLvStatus("Continuing\u2026");
    await api("setup/continue", { method: "POST", json: {} }).catch(() => {
    });
    closeLive();
    pollSetup();
  };
  v.querySelector("[data-lv-take]").onclick = async () => {
    if (!liveCtl) {
      setLvStatus("Taking control\u2026");
      await api("setup/pause", { method: "POST", json: { reason: "signin" } }).catch(() => {
      });
      liveCtl = true;
      syncLiveCtl(v);
      pollSetup();
    } else {
      setLvStatus("Handing back\u2026");
      liveCtl = false;
      syncLiveCtl(v);
      await api("setup/continue", { method: "POST", json: {} }).catch(() => {
      });
      pollSetup();
    }
  };
  const img = v.querySelector("[data-lv-img]");
  let lvPtr = null, lvScrollAcc = 0, lvScrollTimer = null;
  const lvFlushScroll = () => {
    lvScrollTimer = null;
    if (!lvScrollAcc) return;
    const dy = Math.max(-1600, Math.min(1600, Math.round(lvScrollAcc * 3)));
    lvScrollAcc = 0;
    tcSend({ type: "scroll", dy });
  };
  img.addEventListener("pointerdown", (e) => {
    if (!liveCtl) return;
    lvPtr = { x: e.clientX, y: e.clientY, lastY: e.clientY, at: Date.now(), moved: false };
    try {
      img.setPointerCapture(e.pointerId);
    } catch {
    }
  });
  img.addEventListener("pointermove", (e) => {
    if (!liveCtl || !lvPtr) return;
    const dy = lvPtr.lastY - e.clientY;
    lvPtr.lastY = e.clientY;
    if (Math.abs(e.clientY - lvPtr.y) > 10 || Math.abs(e.clientX - lvPtr.x) > 10) lvPtr.moved = true;
    if (lvPtr.moved && dy) {
      lvScrollAcc += dy;
      if (!lvScrollTimer) lvScrollTimer = setTimeout(lvFlushScroll, 70);
    }
  });
  img.addEventListener("pointerup", (e) => {
    if (!liveCtl || !lvPtr) return;
    const p0 = lvPtr;
    lvPtr = null;
    if (p0.moved) {
      lvFlushScroll();
      return;
    }
    if (Date.now() - p0.at > 600) return;
    const p = tcImgPoint(img, e);
    if (!p) return;
    tcSend({ type: "click", x: p.x, y: p.y });
    const kbd = v.querySelector("[data-lv-text]");
    if (kbd) kbd.focus({ preventScroll: true });
  });
  img.addEventListener("pointercancel", () => {
    lvPtr = null;
  });
  img.addEventListener("wheel", (e) => {
    if (!liveCtl) return;
    e.preventDefault();
    tcSend({ type: "scroll", dy: Math.max(-1200, Math.min(1200, Math.round(e.deltaY * 2))) });
  }, { passive: false });
  const inp = v.querySelector("[data-lv-text]");
  if (inp) tcWireTypeBox(inp);
}
function applyLvMini() {
  const m = document.querySelector("[data-lv-mini]");
  if (m) m.hidden = !S.lvMini;
  const cb = $("#setLvMini");
  if (cb) cb.checked = !!S.lvMini;
}
async function pollSetup() {
  if (setupPoll) clearTimeout(setupPoll);
  const gen = ++setupPollGen;
  let fails = 0, tickBusy = false, stopped = false;
  const startedAt = Date.now();
  const stopSetupPoll = () => {
    stopped = true;
    if (gen === setupPollGen && setupPoll) {
      clearTimeout(setupPoll);
      setupPoll = null;
    }
  };
  const tick = async () => {
    if (stopped || gen !== setupPollGen || tickBusy) return;
    tickBusy = true;
    try {
      await tickBody();
    } catch {
      fails++;
    } finally {
      tickBusy = false;
    }
    if (!stopped && gen === setupPollGen) setupPoll = setTimeout(tick, Math.min(1e4 * Math.pow(2, fails), 3e5));
  };
  let setupTickN = 0;
  const tickBody = async () => {
    if (Date.now() - startedAt > 30 * 6e4) {
      stopSetupPoll();
      setupShowStalled();
      return;
    }
    if (document.hidden) return; // quota audit: no setup/status burn while hidden; next visible tick refreshes
    let d = null;
    // Quota audit: setup/status already carries the agent record, so the
    // separate agent/status pre-call runs only every 4th tick (it exists
    // so an agent card survives a setup/status tail failure).
    if (setupTickN++ % 4 === 0) try {
      const a = await api("agent/status", { primary: true });
      if (a && a.ok && agentNeedsCard(a.agent)) {
        fails = 0;
        renderSetupBox({ agent: a.agent });
        if (!a.agent.active) {
          stopSetupPoll();
          setLive("setup", "");
        }
        return;
      }
    } catch {
    }
    try {
      d = await api("setup/status", { primary: true });
    } catch (e) {
      fails++;
      return;
    }
    if (!d || !d.ok) return;
    fails = 0;
    if (Array.isArray(d.autoLog)) {
      lastAutoLog = d.autoLog;
      renderAutoLog();
    }
    if (cur === "setup") {
      const slEl = $("#setupStepsList");
      if (slEl) slEl.innerHTML = (Array.isArray(d.steps) ? d.steps : []).map(setupStepLabel).join("");
      const prEl = $("#setupProgressBox");
      if (prEl) prEl.innerHTML = setupProgressHtml(d.progress);
      const card = $("#setupStateCard");
      if (card && (d.active || d.state === "running")) card.hidden = false;
    }
    if (cur === "setup") renderGmailConsentCard(d);
    const state = String(d.state || d.finished && d.finished.state || "").toLowerCase();
    if (!d.active && !agentNeedsCard(d.agent) && (state === "done" || state === "failed" || state === "stalled" || d.finished)) {
      stopSetupPoll();
      setLive("setup", "");
      if (state === "done") {
        if (setupBoxEl && document.body.contains(setupBoxEl)) {
          setupBoxEl.remove();
          setupBoxEl = null;
        }
        setupPause = null;
        const fdone = d.finished || {};
        feedSetupOnce("done|" + (fdone.at || fdone.finishedAt || "") + "|" + (fdone.done || []).length, t("setupDoneMsg"));
        return;
      }
      if (d.finished && setupBoxEl && document.body.contains(setupBoxEl)) {
        const f = d.finished;
        const doneKeys = (f.done || []).filter((id) => d.keys && d.keys[id]);
        const stalled = state === "stalled" || f.state === "stalled";
        const title = stalled ? t("setupStalled") : t("setupFailed");
        const line = f.state === "done" ? `${t("setupDone")} \u2014 ${doneKeys.length} \u2713` : `${title} \u2014 ${doneKeys.length} \u2713${f.note ? " \xB7 " + f.note : ""}`;
        setupBoxEl.innerHTML = `<b>${esc(title)}</b><div>${esc(line)}</div><div class="act"><button class="pill" data-a="retry">${esc(t("setupRetry"))}</button></div>`;
        setupBoxEl.querySelector('[data-a="retry"]').onclick = () => startOneTapSetup();
        feedSetupOnce(state + "|" + (f.at || f.finishedAt || "") + "|" + (f.done || []).length, line);
        setupBoxEl = null;
      }
      return;
    }
    if (state === "not-started" && !d.active && !d.current && !(d.browse && (d.browse.active || !d.browse.reported)) && !agentNeedsCard(d.agent)) {
      stopSetupPoll();
      setLive("setup", "");
      if (setupBoxEl && document.body.contains(setupBoxEl)) {
        setupBoxEl.remove();
        setupBoxEl = null;
      }
      return;
    }
    if ((state === "stalled" || d.stalled) && !agentNeedsCard(d.agent) && !(d.browse && d.browse.active)) {
      stopSetupPoll();
      renderSetupBox(d);
      return;
    }
    if (d.browse && !d.browse.active && !d.browse.reported && ["done", "failed", "stopped"].includes(String(d.browse.state || "").toLowerCase()) && !agentNeedsCard(d.agent) && !(d.current && (d.current.state === "running" || d.current.state === "paused"))) {
      renderSetupBox(d);
      stopSetupPoll();
      setLive("setup", "");
      return;
    }
    if (d.agent && !d.agent.active && agentNeedsCard(d.agent) && !(d.current && (d.current.state === "running" || d.current.state === "paused"))) {
      renderSetupBox(d);
      stopSetupPoll();
      setLive("setup", "");
      return;
    }
    if (d.active || d.steps || d.current || d.browse && (d.browse.active || !d.browse.reported) || agentNeedsCard(d.agent)) renderSetupBox(d);
  };
  tick();
}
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
(_d = $("#serverSetupBtn")) == null ? void 0 : _d.addEventListener("click", () => startServerSetup());
syncOneTapBtn();
const input = $("#input");
function autoGrow() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
}
function updateBtn() {
  $("#chatSend").disabled = !input.value.trim() && !pendingVideo && !pendingFile && !pendingPlugin;
}
$("#chatSend").onclick = () => send(input.value);
input.addEventListener("input", () => {
  autoGrow();
  updateBtn();
});
input.addEventListener("compositionstart", () => {
  composerComposing = true;
});
input.addEventListener("compositionend", () => {
  composerComposing = false;
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) {
    e.preventDefault();
    send(input.value);
  }
});
$("#composer").onsubmit = (e) => {
  e.preventDefault();
  send(input.value);
};
const PICK_ACCEPT = { gallery: "image/*,video/*", videos: "video/*", images: "image/*", files: "" };
let pickKind = "gallery";
function closeAddMenus() {
  const m = $("#addMenu"), pm = $("#pluginMenu");
  if (m) m.hidden = true;
  if (pm) pm.hidden = true;
  const a = $("#attach");
  if (a) a.setAttribute("aria-expanded", "false");
  document.body.classList.remove("add-open");
}
$("#attach").onclick = () => {
  const m = $("#addMenu");
  if (!m) {
    $("#file").click();
    return;
  }
  const open = m.hidden;
  closeAddMenus();
  m.hidden = !open;
  $("#attach").setAttribute("aria-expanded", open ? "true" : "false");
  if (open) {
    document.body.classList.add("add-open");
    const msgs = $("#msgs");
    if (msgs) msgs.scrollTop = msgs.scrollHeight;
  }
};
$$("#addMenu [data-add]").forEach((b) => b.onclick = () => {
  const k = b.dataset.add;
  if (k === "plugins") {
    $("#addMenu").hidden = true;
    openPluginMenu();
    return;
  }
  pickKind = k;
  closeAddMenus();
  const fi = $("#file");
  fi.accept = PICK_ACCEPT[k] || "";
  fi.click();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".composer-wrap")) closeAddMenus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAddMenus();
});
let pluginCache = null;
async function openPluginMenu() {
  const pm = $("#pluginMenu"), list = $("#pluginList");
  if (!pm || !list) return;
  pm.hidden = false;
  if (!pluginCache) {
    try {
      const d = await api("plugins");
      if (d && d.ok && Array.isArray(d.plugins)) pluginCache = d.plugins;
    } catch {
    }
    if (!pluginCache) pluginCache = [
      ...Object.entries(SK_STYLE_CATALOG).map(([code, c]) => ({ id: "style:" + code, label: c.name || code, group: "styles" })),
      { id: "tool:transcribe", label: "Transcribe", group: "voice" },
      { id: "tool:dub_video", label: "Dub video", group: "voice" },
      { id: "tool:narrate_longform", label: "Narrate", group: "voice" },
      { id: "tool:voice_clone_speak", label: "Voice clone", group: "voice" },
      { id: "tool:voice_presets", label: "Voice presets", group: "voice" },
      { id: "tool:voice_gallery", label: "Voice gallery", group: "voice" }
    ];
  }
  const grp = (g) => pluginCache.filter((p) => p.group === g);
  const row = (p) => `<button type="button" class="add-item" data-plugin="${esc(p.id)}"><span>${esc(p.label)}</span></button>`;
  list.innerHTML = `<div class="plugin-head">${esc(t("pluginStyles"))}</div>` + grp("styles").map(row).join("") + `<div class="plugin-head">${esc(t("pluginVoice"))}</div>` + grp("voice").map(row).join("");
  list.querySelectorAll("[data-plugin]").forEach((b) => b.onclick = () => {
    const p = pluginCache.find((x) => x.id === b.dataset.plugin);
    if (!p) return;
    pendingPlugin = { id: p.id, label: p.label };
    closeAddMenus();
    showChip();
    updateBtn();
    if (!input.value.trim()) {
      input.value = p.label + ": ";
      autoGrow();
      updateBtn();
    }
    input.focus();
  });
}
$("#file").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f || busy) return;
  const isImg = f.type && f.type.startsWith("image/");
  const isVid = f.type && f.type.startsWith("video/");
  if (!isImg && !isVid) {
    if (f.size > 16 * 1048576) {
      toast(t("tooBig"), true);
      return;
    }
    busy = true;
    typing(true);
    try {
      const fd2 = new FormData();
      fd2.append("file", f, f.name);
      const d = await xhrUpload("file/stage", fd2, () => {
      });
      if (d.ok && d.staged) {
        pendingFile = { id: d.staged, name: d.name || f.name };
        showChip();
        updateBtn();
      } else toast(d.error || t("netErr"), true);
    } catch (x) {
      if (x.message !== "login") toast(t("netErr"), true);
    }
    typing(false);
    busy = false;
    return;
  }
  if (f.type && f.type.startsWith("video/")) {
    if (f.size > 24 * 1048576) {
      toast(t("tooBig"), true);
      return;
    }
    busy = true;
    typing(true);
    try {
      const fd2 = new FormData();
      fd2.append("stage", "1");
      fd2.append("video", f, f.name);
      const d = await xhrUpload("edit", fd2, () => {
      });
      if (d.ok && d.staged) {
        pendingVideo = { job: d.staged, name: f.name, url: URL.createObjectURL(f) };
        vidPut(d.staged, f);
        probeDur(pendingVideo);
        showChip();
        updateBtn();
      } else toast(d.error || t("netErr"), true);
    } catch (x) {
      if (x.message !== "login") toast(t("netErr"), true);
    }
    typing(false);
    busy = false;
    return;
  }
  const small = await shrink(f);
  const url = URL.createObjectURL(small);
  const q = input.value.trim();
  input.value = "";
  autoGrow();
  updateBtn();
  busy = true;
  bubble("user", q, { img: url });
  typing(true);
  const fd = new FormData();
  fd.append("image", small, "image.jpg");
  fd.append("lang", S.lang);
  if (q) fd.append("q", q);
  try {
    const d = await api("image", { method: "POST", form: fd });
    typing(false);
    bubble("bot", d.reply || d.error || t("netErr"));
    if (S.vf) speak(d.reply || "");
  } catch (er) {
    typing(false);
    if (er.message !== "login") bubble("sys", t("netErr"));
  }
  busy = false;
  saveChat();
};
function shrink(file) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const m = 1600, k = Math.min(1, m / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => res(b || file), "image/jpeg", 0.85);
    };
    img.onerror = () => res(file);
    img.src = URL.createObjectURL(file);
  });
}
let rec, chunks = [], recStart = 0, recTimer, stream, recTarget = "chat";
function pickMime() {
  var _a2;
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (window.MediaRecorder && ((_a2 = MediaRecorder.isTypeSupported) == null ? void 0 : _a2.call(MediaRecorder, m))) return m;
  return "";
}
async function startRec(btn, target) {
  var _a2, _b2;
  if (busy) return;
  recTarget = target;
  if (!((_a2 = navigator.mediaDevices) == null ? void 0 : _a2.getUserMedia) || !window.MediaRecorder) return toast(t("noRec"), true);
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    return toast(t("micDenied"), true);
  }
  if (!btn.pressed) {
    stream.getTracks().forEach((x) => x.stop());
    return;
  }
  speechSynthesis == null ? void 0 : speechSynthesis.cancel();
  vaPause();
  const mime = pickMime();
  rec = new MediaRecorder(stream, mime ? { mimeType: mime } : void 0);
  chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = onRecStop;
  rec.start();
  recStart = Date.now();
  btn.classList.add("recording");
  if (target === "chat") $("#recBar").hidden = false;
  else setVState("listen");
  (_b2 = navigator.vibrate) == null ? void 0 : _b2.call(navigator, 15);
  recTimer = setInterval(() => {
    const s = Math.floor((Date.now() - recStart) / 1e3);
    $("#recTime").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (s >= 120) stopRec(btn);
  }, 250);
}
function stopRec(btn) {
  clearInterval(recTimer);
  btn.classList.remove("recording");
  $("#recBar").hidden = true;
  $("#recTime").textContent = "0:00";
  if (rec && rec.state !== "inactive") rec.stop();
}
let lastRecStopAt = 0;
async function onRecStop() {
  lastRecStopAt = Date.now();
  stream == null ? void 0 : stream.getTracks().forEach((x) => x.stop());
  const dur = Date.now() - recStart;
  if (dur < 600) {
    toast(t("holdMic"), true);
    if (recTarget !== "chat") setVState(vaIdleState());
    return;
  }
  const type = rec.mimeType || "audio/webm";
  const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
  const blob = new Blob(chunks, { type });
  const fd = new FormData();
  fd.append("audio", blob, "voice." + ext);
  fd.append("lang", S.lang);
  fd.append("assist", "1");
  fd.append("tz", tz);
  fd.append("voiceId", S.voiceId);
  if (coords) {
    fd.append("lat", coords.lat);
    fd.append("lon", coords.lon);
  }
  busy = true;
  if (recTarget === "chat") {
    const me = bubble("user", "\u{1F399}\uFE0F \u2026");
    typing(true);
    try {
      const d = await api("voice", { method: "POST", form: fd });
      if (d.heard) {
        me.innerHTML = `<span class="heard" aria-hidden="true">\u{1F399}\uFE0F</span>` + linkify(d.heard);
        const p = await runAction(d.action, true);
        typing(false);
        const hShown = (d.reply || d.error || "") + (p.say ? "\n" + p.say : "");
        let hBel = null;
        voiceAllowForButtons(p.buttons, hShown, () => hBel && document.body.contains(hBel), !(S.voice || S.vf));
        hBel = bubble("bot", hShown, { buttons: p.buttons, ...d.image ? { img: d.image } : {} });
        if (S.voice || S.vf) speak((d.reply || "") + " " + (p.say || ""));
        if (d.video_started) toast(t("started"));
      } else {
        typing(false);
        me.remove();
        bubble("sys", d.error || t("netErr"));
      }
    } catch (e) {
      typing(false);
      me.remove();
      if (e.message !== "login") bubble("sys", t("netErr"));
    }
    busy = false;
    saveChat();
  } else {
    setVState("think");
    try {
      const d = await api("voice", { method: "POST", form: fd });
      busy = false;
      if (d.heard) await vaShow(d.heard, d);
      else {
        $("#vReply").textContent = d.error || t("netErr");
        speak(d.error || t("netErr"));
        setVState(vaIdleState());
      }
    } catch (e) {
      busy = false;
      $("#vReply").textContent = t("netErr");
      setVState(vaIdleState());
    }
  }
}
function holdable(btn, target, isSendable) {
  btn.addEventListener("pointerdown", (e) => {
    var _a2;
    if (isSendable && btn.classList.contains("send")) return;
    if (target === "voice" && SR) return;
    e.preventDefault();
    btn.pressed = true;
    (_a2 = btn.setPointerCapture) == null ? void 0 : _a2.call(btn, e.pointerId);
    startRec(btn, target);
  });
  const up = () => {
    if (!btn.pressed) return;
    btn.pressed = false;
    if (rec && rec.state === "recording") stopRec(btn);
  };
  btn.addEventListener("pointerup", up);
  btn.addEventListener("pointercancel", up);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}
const micBtn = $("#micSend");
holdable(micBtn, "chat", false);
micBtn.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && micBtn.classList.contains("mic")) {
    e.preventDefault();
    go("voice");
    setTimeout(() => vaOnce(), 300);
  }
});
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const WAKE = /\b(?:hey|hi|hay|he|ok|okay|ఓకే|హే|హాయ్)[\s,]*(?:julie|juliee|joolie|juli|జూలీ|divya|diviya|divyaa|dhivya|divia|దివ్య|దివ్యా)\b|(?:హే|హాయ్)\s*(?:జూలీ|దివ్యా?)/i;
const VA = { on: false, state: "idle", r: null, cmdTimer: 0, once: false, followUp: false, interim: "", errShown: false, errStreak: 0, cmdSeq: 0, userStopped: false };
function setVState(s) {
  VA.state = s;
  const o = $("#orb");
  if (o) o.dataset.state = s;
  const txt = { idle: SR ? "" : t("vNoSR"), wake: t("vWake"), listen: t("vListen"), think: t("vThink"), speak: t("vSpeak"), making: t("voiceMaking") }[s] || "";
  $("#vState").textContent = txt;
  const wd = $("#wakeDot");
  if (wd) wd.hidden = !(VA.on && s === "wake");
  const sb = $("#vStopBtn");
  if (sb) sb.hidden = !(s === "listen" || s === "think" || s === "speak" || s === "making");
}
const vaIdleState = () => VA.on ? "wake" : "idle";
function vaKill() {
  if (VA.r) {
    VA.r.onend = null;
    VA.r.onresult = null;
    VA.r.onerror = null;
    try {
      VA.r.abort();
    } catch {
    }
    VA.r = null;
  }
  clearTimeout(VA.cmdTimer);
}
function vaFail(key, fatal) {
  VA.errShown = true;
  vaKill();
  $("#vReply").textContent = t(key);
  if (fatal) {
    VA.on = false;
    store.set("wake", false);
    const wt = $("#wakeToggle");
    if (wt) wt.checked = false;
    setVState("idle");
  } else if (VA.on) vaListen("wake");
  else setVState("idle");
}
function vaListen(mode) {
  if (VAllow.active) return;
  if (!SR || document.hidden || $("#main").hidden) return;
  vaKill();
  const r = new SR();
  VA.r = r;
  VA.interim = "";
  VA.errShown = false;
  r.lang = srLang();
  r.continuous = mode === "wake";
  r.interimResults = true;
  r.maxAlternatives = 1;
  setVState(mode);
  if (mode === "listen") VA.cmdTimer = setTimeout(() => {
    if (VA.state === "listen") {
      vaKill();
      VA.followUp = false;
      if (VA.interim.length > 1) return vaCommand(VA.interim);
      $("#vReply").textContent = t("vErrNoSpeech");
      if (VA.on) vaListen("wake");
      else setVState("idle");
    }
  }, VA.followUp ? 7e3 : 9e3);
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i], txt = res[0].transcript.trim();
      if (VA.state === "wake") {
        const m = txt.match(WAKE);
        if (m) {
          const after = txt.slice(m.index + m[0].length).replace(/^[\s,.!]+/, "");
          chime();
          if (res.isFinal && after.length > 1) return vaCommand(after);
          setVState("listen");
          clearTimeout(VA.cmdTimer);
          VA.cmdTimer = setTimeout(() => {
            if (VA.state === "listen") setVState("wake");
          }, 8e3);
          $("#vHeard").textContent = after;
        }
      } else if (VA.state === "listen") {
        const clean = txt.replace(WAKE, "").replace(/^[\s,.!]+/, "");
        VA.interim = clean;
        VA.errStreak = 0;
        $("#vHeard").textContent = clean;
        if (res.isFinal && clean.length > 1) return vaCommand(clean);
      }
    }
  };
  r.onerror = (e) => {
    const key = srErrorKey(e.error);
    if (!key) return;
    if (mode === "listen") return vaFail(key, key === "micDenied");
    VA.errStreak++;
    if (key === "micDenied" || VA.errStreak >= 3) vaFail(key, true);
  };
  r.onend = () => {
    if (VA.r !== r) return;
    VA.r = null;
    if (document.hidden) return;
    if (VA.state === "wake" && VA.on) {
      if (VA.errStreak < 3) setTimeout(() => VA.on && VA.state === "wake" && !VA.r && vaListen("wake"), 300);
      return;
    }
    if (VA.state === "listen") {
      if (VA.interim.length > 1) return vaCommand(VA.interim);
      if (!VA.errShown) vaFail("vErrNoSpeech");
    }
  };
  try {
    r.start();
  } catch {
    vaFail("vErrGeneric", mode === "wake");
  }
}
async function vaCommand(text) {
  vaKill();
  VA.followUp = false;
  VA.userStopped = false;
  const seq = ++VA.cmdSeq;
  setVState("think");
  $("#vHeard").textContent = "\u201C" + text + "\u201D";
  $("#vReply").textContent = "";
  $("#vActions").innerHTML = "";
  if (cur !== "voice") go("voice");
  try {
    const d = await assist(text);
    if (seq !== VA.cmdSeq) return;
    await vaShow(text, d);
  } catch (e) {
    if (seq !== VA.cmdSeq) return;
    $("#vReply").textContent = t("netErr");
    await speak(t("netErr"));
    vaAfter();
  }
}
async function vaShow(heard, d) {
  if (VA.userStopped) {
    VA.userStopped = false;
    return;
  }
  $("#vHeard").textContent = "\u201C" + heard + "\u201D";
  {
    const wrap = $("#voiceRecentWrap"), rl = $("#voiceRecentList");
    if (wrap && rl && heard) {
      wrap.hidden = false;
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML = `<div class="prov"><div class="pi" aria-hidden="true">\u25B6</div><div class="pt"><b></b><span class="muted small"></span></div></div><span class="pill ok"></span>`;
      row.querySelector("b").textContent = "\u201C" + heard + "\u201D";
      row.querySelector(".muted").textContent = (/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      row.querySelector(".pill").textContent = t("doneT");
      rl.prepend(row);
      while (rl.children.length > 3) rl.lastChild.remove();
    }
  }
  const p = await runAction(d.action, true);
  const reply = (d.reply || d.error || t("netErr")) + (p.say ? " " + p.say : "");
  $("#vReply").textContent = reply;
  $("#vActions").innerHTML = "";
  renderButtons($("#vActions"), p.buttons);
  if (d.video_started) toast(t("started"));
  setVState("speak");
  await speak(reply);
  vaAfter();
}
function vaAfter() {
  if (VA.userStopped) {
    VA.userStopped = false;
    return;
  }
  if (document.hidden) {
    setVState(vaIdleState());
    return;
  }
  if (S.vf && SR) {
    VA.followUp = true;
    chime();
    vaListen("listen");
  } else if (VA.on) vaListen("wake");
  else setVState("idle");
}
function vaOnce() {
  if (!SR) {
    $("#vReply").textContent = t("vNoSR");
    toastPlain(t("vNoSR"));
    const ti = $("#vTextInput");
    if (ti) ti.focus();
    return;
  }
  VA.userStopped = false;
  speechSynthesis == null ? void 0 : speechSynthesis.cancel();
  chime();
  $("#vReply").textContent = "";
  $("#vHeard").textContent = "";
  $("#vActions").innerHTML = "";
  vaListen("listen");
}
function vaStopTalk() {
  VA.cmdSeq++;
  VA.userStopped = true;
  vaKill();
  VA.followUp = false;
  VA.interim = "";
  try {
    speechSynthesis == null ? void 0 : speechSynthesis.cancel();
  } catch {
  }
  if (sampleAudio) {
    try {
      sampleAudio.pause();
    } catch {
    }
  }
  setVState(vaIdleState());
  if (VA.on) vaListen("wake");
}
function vaStart() {
  if (!SR) {
    $("#vReply").textContent = t("vNoSR");
    toastPlain(t("vNoSR"));
    setVState("idle");
    return;
  }
  VA.errStreak = 0;
  VA.on = true;
  store.set("wake", true);
  $("#wakeToggle").checked = true;
  if (VA.state !== "listen" && VA.state !== "think" && VA.state !== "speak") vaListen("wake");
}
function vaStop() {
  VA.on = false;
  store.set("wake", false);
  $("#wakeToggle").checked = false;
  vaKill();
  setVState("idle");
}
function vaPause() {
  vaKill();
}
$("#wakeToggle").onchange = (e) => e.target.checked ? vaStart() : vaStop();
$("#orbBtn").addEventListener("click", () => {
  if (Date.now() - lastRecStopAt < 800) return;
  if (VA.state === "listen" || VA.state === "speak" || VA.state === "think" || VA.state === "making") return vaStopTalk();
  vaOnce();
});
$("#vStopBtn") && ($("#vStopBtn").onclick = () => vaStopTalk());
$("#vTextForm") && ($("#vTextForm").onsubmit = (e) => {
  e.preventDefault();
  const ti = $("#vTextInput");
  const text = (ti.value || "").trim();
  if (!text) return;
  ti.value = "";
  vaCommand(text);
});
holdable($("#orbBtn"), "voice", false);
$("#avatarBtn").onclick = () => go("profile");
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    vaKill();
    if (VA.state !== "idle") setVState(vaIdleState());
  } else if (S.token && !$("#main").hidden) {
    if (VA.on) vaListen("wake");
    if (cur === "connect" || cur === "setup") loadConnect();
  }
});
async function watchJob(job) {
  try {
    const r = await apiFetch("result?job=" + job, { headers: { authorization: "Bearer " + S.token } }, true);
    if (!r.ok) {
      toast(t("netErr"), true);
      return;
    }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `julie-edit-${job}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6e4);
  } catch {
    toast(t("netErr"), true);
  }
}
let actLectures = [], actPollT = null;
const lecAutoDl = /* @__PURE__ */ new Set();
async function makeLectureVideo(L, opts) {
  if (!L || !L.visual) return;
  lecAutoDl.add(L.id);
  try {
    const ratio = L.visual && (L.visual.ratio === "16:9" || L.visual.ratio === "9:16") ? L.visual.ratio : window.innerWidth > window.innerHeight ? "16:9" : "9:16";
    const o = opts || {};
    const r = await api("lecture/render", { method: "POST", json: { lec: L.id, lecture: L.visual, ratio, captionStyle: o.captionStyle || "karaoke", captionPos: o.captionPos || "bottom", bgm: !!o.bgm, voiceId: S.voiceId } });
    if (r && r.ok) {
      loadVideos();
      return;
    }
    lecAutoDl.delete(L.id);
    announce(r && r.error || t("lecFail"));
  } catch {
    lecAutoDl.delete(L.id);
    announce(t("lecFail"));
  }
}
async function loadVideos() {
  const el = $("#histList");
  if (!el) return;
  try {
    const d = await api("videos");
    if (!d.ok) return;
    const list = (d.videos || []).filter((v) => v.kind !== "lecture");
    const lecs = d.lectures || [];
    actLectures = lecs;
    $("#histEmpty").hidden = list.length + lecs.length > 0;
    const vidHtml = list.map((v) => {
      const st = v.state === "done" ? t("histDone") : v.state === "failed" ? t("histFail") : t("histEditing");
      const posted = [v.yt ? "YouTube \u2713" : "", v.ig ? "Instagram \u2713" : ""].filter(Boolean).join(" \xB7 ");
      const date = v.at ? new Date(v.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
      const meta = [esc(v.kind || ""), esc(v.length || ""), date, st].filter((x) => x).join(" \xB7 ");
      return `<div class="card hist-item"><div class="hist-num">video ${v.n}</div><b>${esc(v.title || v.topic || "")}</b>
        <div class="muted small">${meta}${posted ? " \xB7 " + posted : ""}</div>
        <div class="row">${v.has_result ? `<button class="btn secondary" data-watch="${v.job}">${t("histWatch")}</button>` : ""}<button class="btn" data-up="${v.n}">${t("histUpload")}</button></div>
        ${v.yt ? `<div class="muted small"><a href="${v.yt.url}" target="_blank" rel="noopener">${v.yt.url}</a></div>` : ""}${v.ig ? `<div class="muted small"><a href="${v.ig.url}" target="_blank" rel="noopener">${v.ig.url}</a></div>` : ""}</div>`;
    }).join("");
    const lecHtml = lecs.map((L, i) => {
      const r = L.render || null;
      const making = r && (r.state === "editing" || r.state === "running" || r.state === "queued");
      const meta = [esc(L.model || ""), t("lecSteps", L.steps || 0)].filter((x) => x).join(" \xB7 ");
      let dl;
      if (r && r.has_result) dl = `<button class="btn secondary" data-lec-dl="${esc(r.job)}">${t("lecDownload")}</button>`;
      else if (making) dl = `<button class="btn secondary" data-lec-make="${i}" disabled>${t("lecMaking")}${r.pct ? " " + r.pct + "%" : ""}</button>`;
      else if (r && r.state === "failed") dl = `<button class="btn secondary" data-lec-make="${i}">${t("lecFail")}</button>`;
      else dl = `<button class="btn secondary" data-lec-make="${i}">${t("lecDownload")}</button>`;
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
    el.querySelectorAll("[data-watch]").forEach((b) => b.onclick = () => watchJob(b.dataset.watch));
    el.querySelectorAll("[data-up]").forEach((b) => b.onclick = () => {
      go("chat");
      setTimeout(() => send(`upload video ${b.dataset.up} to YouTube and Instagram`), 300);
    });
    el.querySelectorAll("[data-lec-open]").forEach((b) => b.onclick = () => {
      const L = actLectures[+b.dataset.lecOpen];
      if (L && L.visual) openLectureRoom(L.visual, null);
    });
    el.querySelectorAll("[data-lec-dl]").forEach((b) => b.onclick = () => watchJob(b.dataset.lecDl));
    el.querySelectorAll("[data-lec-make]").forEach((b) => b.onclick = () => {
      const p = el.querySelector(`[data-lec-picker="${b.dataset.lecMake}"]`);
      if (p) {
        p.hidden = !p.hidden;
        return;
      }
      makeLectureVideo(actLectures[+b.dataset.lecMake]);
    });
    el.querySelectorAll(".lec-picker").forEach((p) => {
      const prev = p.querySelector(".lec-cap-preview");
      const syncPrev = () => {
        var _a2, _b2;
        const st2 = ((_a2 = (p.querySelector("[data-cap-style].on") || {}).dataset) == null ? void 0 : _a2.capStyle) || "karaoke";
        const ps2 = ((_b2 = (p.querySelector("[data-cap-pos].on") || {}).dataset) == null ? void 0 : _b2.capPos) || "bottom";
        if (prev) prev.className = `lec-cap-preview cap-${st2} pos-${ps2}`;
      };
      p.querySelectorAll("[data-cap-style]").forEach((c) => c.onclick = () => {
        p.querySelectorAll("[data-cap-style]").forEach((x) => x.classList.remove("on"));
        c.classList.add("on");
        syncPrev();
      });
      p.querySelectorAll("[data-cap-pos]").forEach((c) => c.onclick = () => {
        p.querySelectorAll("[data-cap-pos]").forEach((x) => x.classList.remove("on"));
        c.classList.add("on");
        syncPrev();
      });
    });
    el.querySelectorAll("[data-lec-makevideo]").forEach((b) => b.onclick = () => {
      var _a2, _b2;
      const p = el.querySelector(`[data-lec-picker="${b.dataset.lecMakevideo}"]`);
      const opts = {
        captionStyle: ((_a2 = (p && p.querySelector("[data-cap-style].on") || {}).dataset) == null ? void 0 : _a2.capStyle) || "karaoke",
        captionPos: ((_b2 = (p && p.querySelector("[data-cap-pos].on") || {}).dataset) == null ? void 0 : _b2.capPos) || "bottom",
        bgm: !!(p && p.querySelector("[data-lec-bgm]") && p.querySelector("[data-lec-bgm]").checked)
      };
      makeLectureVideo(actLectures[+b.dataset.lecMakevideo], opts);
    });
    clearTimeout(actPollT);
    const stillMaking = lecs.some((L) => L.render && ["editing", "running", "queued"].includes(L.render.state));
    lecs.forEach((L) => {
      if (L.render && L.render.has_result && lecAutoDl.delete(L.id)) watchJob(L.render.job);
    });
    if (stillMaking && cur === "history") actPollT = setTimeout(loadVideos, 15e3); // quota audit: was 8s
  } catch {
  }
}
function xhrUpload(path, form, onProg) {
  return new Promise((res, rej) => {
    const base = PRIMARY_SERVER.bases.includes(API) ? API : PRIMARY_SERVER.bases[0];
    const x = new XMLHttpRequest();
    x.open("POST", base + "/" + path);
    x.setRequestHeader("authorization", "Bearer " + S.token);
    x.upload.onprogress = (e) => e.lengthComputable && onProg(Math.round(e.loaded / e.total * 100));
    x.onload = async () => {
      let d = {};
      try {
        d = JSON.parse(x.responseText);
      } catch {
      }
      if (x.status === 401) {
        const invalid = d.session_invalid === true;
        if (shouldEndJulieSession({ status: 401, sessionInvalid: invalid, tokenSent: !!S.token, stateHealthy: invalid ? await sessionDead("primary") : false, issuedAt: store.get("sessAt", 0) })) {
          logout(true);
          return rej(new Error("login"));
        }
        const err = new Error("net");
        err.kind = netKindState;
        return rej(err);
      }
      res({ status: x.status, ...d });
    };
    x.onerror = () => {
      netState(false);
      rej(new Error("net"));
    };
    x.send(form);
  });
}
const liveSrc = { setup: "", job: "", chat: "" };
function updateLiveStatus() {
  const prog = liveSrc.setup || liveSrc.job || liveSrc.chat || "";
  const active = !!prog;
  const pe = $("#liveProgress");
  if (pe) {
    pe.textContent = prog;
    pe.classList.toggle("working", active);
  }
  const m = $("#mascotImg");
  if (m) m.classList.toggle("working", active);
}
function setLive(src, text) {
  liveSrc[src] = text || "";
  updateLiveStatus();
}
let lastJob = null;
function setJob(kind, when, job) {
  lastJob = job || null;
  const title = kind ? t(kind === "queued" ? "jobQueued" : kind === "run" ? "jobRun" : kind === "done" ? "jobDone" : "jobFail") : t("noJob");
  let sub = kind ? t(job ? kind === "done" ? "jobDoneSub2" : kind === "fail" ? "jobFailSub2" : "jobRunSub2" : kind === "done" ? "jobDoneSub" : kind === "fail" ? "jobFailSub" : "jobRunSub") : t("noJobSub");
  if (job && job.note && kind !== "done") sub = job.note + " \xB7 " + sub;
  if (when) sub += " \xB7 " + when;
  const cls = "pulse" + (kind === "done" ? " done" : kind === "fail" ? " fail" : kind ? "" : " idle");
  const jc = $("#jobCard");
  if (jc) {
    jc.hidden = !kind;
    const jd = $("#jobDot");
    if (jd) jd.className = cls;
    const jt = $("#jobTitle");
    if (jt) jt.textContent = title;
    const js = $("#jobSub");
    if (js) js.textContent = sub;
  }
  $("#homeJobDot").className = cls;
  $("#homeJobTitle").textContent = title;
  $("#homeJobSub").textContent = sub;
  const lb = $("#liveBar");
  if (lb) {
    const live = kind === "queued" || kind === "run";
    lb.hidden = !live;
    const lf = $("#liveBarFill");
    if (lf) {
      const pct = job && typeof job.pct === "number" ? Math.max(3, Math.min(99, job.pct)) : null;
      lf.style.width = pct === null ? "40%" : pct + "%";
      lf.classList.toggle("indet", pct === null);
    }
  }
  setLive("job", kind === "queued" || kind === "run" ? title : "");
  const db = $("#dlBtn");
  if (db) db.hidden = !(job && job.has_result);
}
function showQuota(left, limit, used) {
  var _a2, _b2, _c2, _d2, _e2, _f2;
  S.quota = { left, limit, used };
  const perm = S.tok ? tokN((_b2 = (_a2 = S.tok.permanent) != null ? _a2 : S.tok.pool) != null ? _b2 : 0) : 0;
  const tot = S.tok ? tokN(S.tok.weekLeft) + perm : null;
  const hqn = $("#homeQuotaNum");
  hqn.textContent = S.tok ? S.tok.unlimited ? "\u221E" : fmtTok(tot) : limit === null || limit === void 0 ? "\u221E" : left;
  hqn.style.fontSize = hqn.textContent.length <= 6 ? "21px" : hqn.textContent.length <= 8 ? "17px" : hqn.textContent.length <= 10 ? "14px" : "12px";
  $("#homeQuotaSub").textContent = S.tok ? t("tokSub", S.tok.weekLeft, (_d2 = (_c2 = S.tok.permanent) != null ? _c2 : S.tok.pool) != null ? _d2 : 0, S.tok.videosWeek, S.tok.weekEnds) : limit === null || limit === void 0 ? t("unlimitedSub") : t("quotaSub", left, limit);
  const C = 326.73, rw = $("#tokRingWeek"), rp = $("#tokRingPerm");
  if (rw && rp) {
    const wt = S.tok ? S.tok.week || ((_e2 = S.tok.weekly) == null ? void 0 : _e2.total) || 5e5 : 0;
    const cap = wt + perm;
    const wArc = S.tok ? S.tok.unlimited ? C : cap > 0 ? Math.max(0, Math.min(C, (S.tok.weekLeft || 0) / cap * C)) : 0 : 0;
    const pArc = S.tok && !S.tok.unlimited && cap > 0 ? Math.max(0, Math.min(C - wArc, perm / cap * C)) : 0;
    rw.style.strokeDasharray = `${wArc} ${C - wArc}`;
    rw.style.strokeDashoffset = "0";
    rw.style.opacity = wArc > 0.5 ? "1" : "0";
    rp.style.strokeDasharray = `${pArc} ${C - pArc}`;
    rp.style.strokeDashoffset = `${-wArc}`;
    rp.style.opacity = pArc > 0.5 ? "1" : "0";
  }
  const prw = $("#planRingWeek"), prp = $("#planRingPerm");
  if (prw && prp && rw && rp) {
    prw.style.strokeDasharray = rw.style.strokeDasharray;
    prw.style.strokeDashoffset = "0";
    prw.style.opacity = rw.style.opacity;
    prp.style.strokeDasharray = rp.style.strokeDasharray;
    prp.style.strokeDashoffset = rp.style.strokeDashoffset;
    prp.style.opacity = rp.style.opacity;
  }
  const pt = $("#planTokTotal");
  if (pt) pt.textContent = S.tok ? S.tok.unlimited ? "\u221E" : fmtTok(tot) + " " + t("tokensL") : "\u2013";
  const ps2 = $("#planTokSplit");
  if (ps2) ps2.textContent = S.tok ? `${t("wkTokT")} ${fmtTok(S.tok.weekLeft || 0)} \xB7 ${t("permTokT")} ${fmtTok(perm)}` : "";
  const wc = $("#tokWeekCount");
  if (wc) wc.textContent = S.tok ? `${fmtTok(S.tok.weekLeft || 0)} / ${fmtTok(S.tok.week || ((_f2 = S.tok.weekly) == null ? void 0 : _f2.total) || 5e5)}` : "\u2013";
  const pc = $("#tokPermCount");
  if (pc) pc.textContent = S.tok ? fmtTok(perm) : "\u2013";
  const eq = $("#editQuota");
  if (eq) eq.textContent = t("editsLine", left, limit != null ? limit : null);
  $("#profEdits").textContent = S.tok ? S.tok.unlimited ? t("unlimited") : fmtTok(tot) : limit === null || limit === void 0 ? t("unlimited") : `${left}/${limit}`;
}
let statusTimer, statusFails = 0;
function tokUnavailable() {
  if (S.tok) return;
  const num = $("#homeQuotaNum"), sub = $("#homeQuotaSub");
  if (num) num.textContent = "\u2014";
  if (sub) sub.textContent = netKindState === "serverLimit" ? t("tokUnavailableLimit") : t("tokUnavailable");
  ["#tokRingWeek", "#tokRingPerm", "#planRingWeek", "#planRingPerm"].forEach((s) => {
    const e = $(s);
    if (e) e.style.strokeDasharray = "0 326.73";
  });
  ["#tokWeekCount", "#tokPermCount"].forEach((s) => {
    const e = $(s);
    if (e) e.textContent = "\u2013";
  });
}
async function loadStatus() {
  clearTimeout(statusTimer);
  if (document.hidden) {
    statusTimer = setTimeout(loadStatus, 3e4);
    return;
  }
  if (!S.tok) {
    const sub = $("#homeQuotaSub");
    if (sub && !sub.textContent) sub.textContent = t("tokLoading");
  }
  try {
    const d = await api("status");
    if (!d.ok) {
      tokUnavailable();
      return;
    }
    statusFails = 0;
    if (d.tok) {
      S.tok = d.tok;
      store.set("tok", d.tok);
      showQuota();
    }
    if (!loadStatus._prefsAt || Date.now() - loadStatus._prefsAt > 3e5) { loadStatus._prefsAt = Date.now(); api("prefs").then((pr) => { // quota audit: prefs rode every status poll
      if (pr && pr.ok && pr.prefs && typeof pr.prefs.lvMini === "boolean" && pr.prefs.lvMini !== S.lvMini) {
        S.lvMini = pr.prefs.lvMini;
        store.set("lvMini", S.lvMini);
        applyLvMini();
      }
    }).catch(() => {
    }); }
    const ago = (ts) => {
      const m = Math.max(0, Math.round((Date.now() - new Date(ts)) / 6e4));
      return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
    };
    const j = d.job, lv = d.lastVideo;
    let active = false;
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
      else {
        active = true;
        setJob("run", t("jobStartedAgo", ago(lv.at)));
      }
    } else setJob(null);
    if (cur === "home" && active) statusTimer = setTimeout(loadStatus, 15e3); // quota audit: was 10s
  } catch (e) {
    tokUnavailable();
    statusFails++;
    const serverSide = e && (e.kind === "server" || e.kind === "serverLimit");
    if (cur === "home" && !(serverSide && statusFails >= 5)) statusTimer = setTimeout(loadStatus, Math.min(1e4 * Math.pow(2, statusFails), 3e5));
  }
}
function initials() {
  var _a2;
  const n = ((_a2 = S.acct) == null ? void 0 : _a2.name) || "";
  return n ? n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() : "";
}
function renderAvatar() {
  var _a2, _b2, _c2;
  const i = initials();
  ["#avatarTop", "#avatarBig", "#setAv"].forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    if (i) el.textContent = i;
    else if (sel !== "#setAv" && !el.querySelector("svg")) el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
    else if (sel === "#setAv") el.textContent = "J";
  });
  const sn = $("#setName");
  if (sn) sn.textContent = ((_a2 = S.acct) == null ? void 0 : _a2.name) || "Julie";
  const sw2 = $("#setWho");
  if (sw2) sw2.textContent = ((_b2 = S.acct) == null ? void 0 : _b2.email) || (S.number ? "+" + S.number : "");
  $("#avatarBtn").setAttribute("aria-label", t("openProfile") + (((_c2 = S.acct) == null ? void 0 : _c2.name) ? ": " + S.acct.name : ""));
}
function renderProfile() {
  renderAvatar();
  const a = S.acct;
  $("#profName").textContent = (a == null ? void 0 : a.name) || (S.number ? "+" + S.number : "Julie");
  $("#profSub").textContent = a ? a.email || "" : t("waLogin");
  $("#profEmail").textContent = (a == null ? void 0 : a.email) || "\u2014";
  $("#profPhone").textContent = S.number ? "+" + S.number + " \u2713" : (a == null ? void 0 : a.phone_pending) ? "+" + a.phone_pending + " (" + t("notVerified") + ")" : "\u2014";
  const pidEl = $("#profId");
  if (pidEl) pidEl.textContent = (a == null ? void 0 : a.pubid) || S.pubid || "\u2014";
  const pidCopy = $("#profIdCopy");
  if (pidCopy) pidCopy.onclick = () => {
    const v = (a == null ? void 0 : a.pubid) || S.pubid;
    if (v && navigator.clipboard) navigator.clipboard.writeText(v).then(() => toast(t("copy") + " \u2713", true)).catch(() => {
    });
  };
  const waPhone = (a == null ? void 0 : a.wa_phone) || S.waPhone || S.number || "";
  const waEl = $("#profWa");
  if (waEl) waEl.textContent = waPhone ? "+" + waPhone + " \u2713" : "\u2014";
  const waBtn = $("#profWaConnect");
  if (waBtn) {
    waBtn.hidden = !!waPhone;
    waBtn.onclick = () => connectWhatsApp();
  }
  $("#profPlan").textContent = S.plan === "premium" ? t("planPrem") : S.plan ? t("planFree") : "\u2026";
  const ptEl = $("#profTok");
  if (ptEl) ptEl.textContent = S.tok ? S.tok.unlimited ? "\u221E" : fmtTok(tokN(S.tok.weekLeft) + tokN(S.tok.pool)) : "\u2013";
  if (S.quota) showQuota(S.quota.left, S.quota.limit, S.quota.used);
  if (!S.plan && !renderProfile._planAsked) {
    renderProfile._planAsked = true;
    loadPlan().then(() => {
      if (cur === "profile") renderProfile();
    }).catch(() => {
    });
  }
  renderAcct();
}
$("#profLogout").onclick = () => logout(false);
const PDESC = { te: { youtube: "Videos upload cheyadaniki", google: "Gmail, Drive", instagram: "Reels post cheyadaniki", facebook: "Page lo post cheyadaniki", telegram: "Telegram lo kuda Julie" }, en: { youtube: "Upload videos", google: "Gmail, Drive", instagram: "Post Reels", facebook: "Post to your Page", telegram: "Julie on Telegram too" } };
let connData = [];
async function connectLink(prov, account) {
  const r = await api("connect/link", { method: "POST", json: { provider: prov, ...account ? { account } : {} } }).catch(() => ({}));
  if (r.ok && r.url) location.href = r.url;
  else toast(r.error || t("netErr"));
}
async function connectWhatsApp() {
  const r = await api("connect/whatsapp/code", { method: "POST", json: {} }).catch(() => ({}));
  if (!r.ok) {
    toast(r.error || t("netErr"));
    return;
  }
  if (r.waNumber) {
    await openUrl(waIntentUrl(r.waNumber, r.text));
    toast(t("waReady"), true);
  } else {
    if (navigator.clipboard) navigator.clipboard.writeText(r.text).catch(() => {
    });
    toast("WhatsApp code: " + r.code, true);
  }
}
function renderAccts(d) {
  const el = $("#acctList");
  if (!el) return;
  const list = d.accounts || [], cap = d.acctCap || 10;
  const rows = list.map((a) => {
    const badges = [a.gmail ? "Gmail \u2713" : "", a.yt ? a.ytChannel ? a.ytChannel : a.ytWall ? t("acctYtWall") : a.ytNoChannel ? t("acctYtNone") : "YouTube \u2713" : ""].filter(Boolean).join(" \xB7 ");
    const state = a.state === "expired" ? (badges ? " \xB7 " : "") + t("acctExpired") : "";
    return `<div class="row acct-row"><div class="prov"><div class="pi" aria-hidden="true">${esc((a.email || "G").charAt(0).toUpperCase())}</div><div class="pt"><b>${esc(a.email || a.ytChannel || "Google")}</b><span class="muted small">${esc(badges + state)}${a.def ? "" : ` <button class="mini-link" data-acct-def="${a.id}">${t("acctMakeDefault")}</button>`} <button class="mini-link" data-acct-del="${a.id}">${t("acctRemove")}</button></span></div></div>${a.def ? `<span class="pill ok">${t("acctDefault")}</span>` : ""}</div>`;
  }).join("");
  const atCap = list.length >= cap;
  el.innerHTML = `<p class="acct-h">${t("acctTitle")} (${list.length}/${cap})</p>` + rows + (atCap ? `<p class="muted small acct-cap">${t("acctCap")}</p>` : "");
  $$("#acctList [data-acct-def]").forEach((b) => b.onclick = async () => {
    const r = await api("connect/default", { method: "POST", json: { account: b.dataset.acctDef } }).catch(() => ({}));
    if (r.ok) loadConnect();
    else toast(r.error || t("netErr"));
  });
  $$("#acctList [data-acct-del]").forEach((b) => b.onclick = async () => {
    if (!confirm(t("acctRemoveQ"))) return;
    const r = await api("connect/remove", { method: "POST", json: { account: b.dataset.acctDel } }).catch(() => ({}));
    if (r.ok) loadConnect();
    else toast(r.error || t("netErr"));
  });
  const add = $("#acctAdd");
  if (add) add.onclick = () => connectLink("google", "new");
}
async function renderIgConnect(connected) {
  const el = $("#igAcctList");
  if (!el || !connected) return;
  const te = S.lang === "te";
  const L = te ? { title: "Instagram account", pick: "Julie edi post cheyyalo select cheyyi \u2014 select chese varaku emi post avvadu.", use: "Idi vadu", using: "Vaduthundhi", recheck: "Recheck", nolink: "Facebook Page ki link aina Instagram professional account kanipinchaledu.", wall: "Instagram account ni ippudu verify cheyyalekapoya (Meta API wall). Page link ledhu ani kaadhu \u2014 konchem sepu aagi Recheck nokku.", page: "Page" } : { title: "Instagram account", pick: "Pick the account Julie should post to \u2014 nothing is posted until you pick.", use: "Use this", using: "In use", recheck: "Recheck", nolink: "No Instagram professional account linked to a Facebook Page was found.", wall: "The Instagram account could not be verified just now (Meta API wall). This does not mean the Page link is missing \u2014 tap Recheck in a little while.", page: "Page" };
  let d;
  try {
    d = await api("connect/instagram");
  } catch {
    return;
  }
  if (!el.isConnected || !d || !d.connected) return;
  if (d.kind === "ok" && (d.accounts || []).length) {
    const only = d.accounts.length === 1;
    el.innerHTML = `<p class="acct-h">${esc(L.title)}</p>` + (d.needsPicker ? `<p class="muted small ig-note">${esc(L.pick)}</p>` : "") + d.accounts.map((a) => {
      const on = only || d.selected === a.id;
      return `<div class="row acct-row"><div class="prov"><div class="pi" aria-hidden="true">I</div><div class="pt"><b>@${esc(a.username || a.id)}</b><span class="muted small">${esc(a.pageName ? L.page + ": " + a.pageName : "")}</span></div></div>${on ? `<span class="pill ok">\u2713 ${esc(L.using)}</span>` : `<button class="pill go" data-ig-pick="${esc(a.id)}">${esc(L.use)}</button>`}</div>`;
    }).join("");
    $$("#igAcctList [data-ig-pick]").forEach((b) => b.onclick = async () => {
      b.disabled = true;
      const r = await api("connect/instagram/select", { method: "POST", json: { account: b.dataset.igPick } }).catch(() => ({}));
      if (r.ok) renderIgConnect(true);
      else {
        b.disabled = false;
        toast(r.error || t("netErr"));
      }
    });
    return;
  }
  if (d.kind === "nolink" || d.kind === "apiwall") {
    el.innerHTML = `<p class="acct-h">${esc(L.title)}</p><p class="muted small ig-note">${esc(d.kind === "nolink" ? L.nolink : L.wall)}</p>` + ((d.guide || []).length ? `<ol class="muted small ig-guide">${d.guide.map((g) => `<li>${esc(g)}</li>`).join("")}</ol>` : "") + `<button class="pill go ig-recheck" data-ig-recheck="1">${esc(L.recheck)}</button>`;
    const b = $("#igAcctList [data-ig-recheck]");
    if (b) b.onclick = () => {
      b.disabled = true;
      renderIgConnect(true);
    };
  }
}
let loadConnectP = null;
function loadConnect() {
  if (!loadConnectP) loadConnectP = loadConnectOnce().finally(() => {
    loadConnectP = null;
  });
  return loadConnectP;
}
async function loadConnectOnce() {
  var _a2;
  try {
    const d = await api("connect");
    if (!d.ok) throw new Error(d.error || "connect_load_failed");
    connData = d.providers || [];
    $("#connCount").textContent = $("#profConn").textContent = `${d.providers.filter((p) => p.connected).length}/${d.providers.length}`;
    const gIdx = d.providers.findIndex((p) => p.id === "google");
    const rowArr = d.providers.map((p) => {
      var _a3;
      const noAcct = p.connected && p.noAccount;
      const noAcctShort = p.id === "youtube" ? p.ytWall ? t("ytWallShort") : t("ytNoChannelShort") : t("connNoAccountShort");
      const noAcctLong = p.id === "youtube" ? p.ytWall ? t("ytWall") : t("ytNoChannel") : t("connNoAccount");
      const sub = noAcct ? noAcctShort : p.connected ? p.id === "youtube" ? String(p.who || "").replace(/^channel "/, "").replace(/"$/, "") || t("connectedP") : p.who || t("connectedP") : ((_a3 = PDESC[S.lang]) == null ? void 0 : _a3[p.id]) || p.desc;
      if (p.id === "youtube") {
        const yn = $("#ytNote");
        if (yn) {
          yn.hidden = !noAcct;
          yn.textContent = noAcct ? noAcctLong : "";
        }
      }
      const pill = p.ready ? `<button class="pill go" data-p="${p.id}" aria-label="${esc((p.connected ? t("addAcc") : t("connect")) + " " + p.name)}">${p.connected ? t("addAcc") : t("connect")}</button>` : `<span class="pill wait">${t("soon")}</span>`;
      const ytOpen = p.id === "youtube" && p.connected && !noAcct ? ` <button class="mini-link" data-yt="1">${esc(t("openYT"))}</button>` : "";
      return `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">${esc(p.name[0])}</div><div class="pt"><b>${esc(p.name)}</b><span class="muted small">${esc(sub)}${ytOpen}</span></div></div>${pill}</div>` + (p.id === "instagram" ? `<div id="igAcctList" class="acct-block"></div>` : "");
    });
    rowArr.splice(gIdx >= 0 ? gIdx + 1 : rowArr.length, 0, `<div id="acctList" class="acct-block"></div>`);
    $("#provList").innerHTML = rowArr.join("");
    renderAccts(d);
    renderIgConnect(!!(d.providers.find((p) => p.id === "instagram") || {}).connected);
    const ma = $("#msgApps");
    if (ma) {
      const tg = d.providers.find((p) => p.id === "telegram");
      S.waPhone = d.waPhone || S.waPhone || "";
      const waNum = S.waPhone || S.number;
      const waOn = !!waNum;
      ma.innerHTML = `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">W</div><div class="pt"><b>WhatsApp</b><span class="muted small">${waOn ? esc("+" + waNum) : esc(t("kaggleNone").replace("Kaggle", "WhatsApp"))}</span></div></div>${waOn ? `<span class="pill ok">\u2713 ${t("connectedP")}</span>` : `<button class="pill go" data-wa-connect="1">${t("connect")}</button>`}</div>` + (tg ? `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">T</div><div class="pt"><b>Telegram</b><span class="muted small">${esc(tg.connected ? tg.who || t("connectedP") : ((_a2 = PDESC[S.lang]) == null ? void 0 : _a2.telegram) || tg.desc || "")}</span></div></div>${tg.ready ? `<button class="pill go" data-p="telegram">${tg.connected ? t("addAcc") : t("connect")}</button>` : `<span class="pill wait">${t("soon")}</span>`}</div>` : "");
      $$("#msgApps [data-p]").forEach((b) => b.onclick = () => connectLink(b.dataset.p));
      $$("#msgApps [data-wa-connect]").forEach((b) => b.onclick = () => connectWhatsApp());
    }
    $$("#provList [data-p]").forEach((b) => b.onclick = () => {
      const p = d.providers.find((x) => x.id === b.dataset.p);
      if (p && p.id === "google" && p.connected) {
        if ((d.accounts || []).length >= (d.acctCap || 10)) {
          toast(t("acctCap"));
          return;
        }
        connectLink("google", "new");
      } else connectLink(b.dataset.p);
    });
    $$("#provList [data-yt]").forEach((b) => b.onclick = () => {
      openUrl(ytAppUrl());
    });
    renderDm();
    const g = d.providers.find((p) => p.id === "google");
    if (g) {
      const more = (d.accounts || []).length > 1 ? ` +${d.accounts.length - 1}` : "";
      $("#gWho").textContent = g.connected ? (g.noAccount ? t("connNoAccount") : g.who || t("connectedP")) + more : t("googleSub");
      $("#gBtn").hidden = !g.ready;
    }
  } catch {
    const fail = `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">!</div><div class="pt"><b>${esc(t("netErr"))}</b><span class="muted small">${esc(t("retry"))}</span></div></div><button class="pill go" data-retry-connect="1">${esc(t("retry"))}</button></div>`;
    const pl = $("#provList");
    if (pl) pl.innerHTML = fail;
    const ma = $("#msgApps");
    if (ma) ma.innerHTML = fail;
    $$("[data-retry-connect]").forEach((b) => b.onclick = () => loadConnect());
  }
}
$("#gBtn").onclick = () => {
  const g = connData.find((p) => p.id === "google");
  connectLink("google", g && g.connected ? "new" : void 0);
};
$("#loginGoogleBtn") && ($("#loginGoogleBtn").onclick = async () => {
  const r = await api("auth/google", { method: "POST", json: {} }).catch(() => ({}));
  if (r.ok && r.url) location.href = r.url;
  else toast(r.error || t("netErr"));
});
const PNAMES = { groq: "Groq", openrouter: "OpenRouter", gemini: "Gemini", cloudflare: "Cloudflare", pexels: "Pexels", cohere: "Cohere", together: "Together AI", sambanova: "SambaNova", fireworks: "Fireworks AI", cerebras: "Cerebras", nvidia: "NVIDIA NIM", mistral: "Mistral AI", ai21: "AI21", voyage: "Voyage AI", tavily: "Tavily", serper: "Serper", exa: "Exa", deepgram: "Deepgram", assemblyai: "AssemblyAI", elevenlabs: "ElevenLabs", stability: "Stability AI", jina: "Jina AI", kaggle: "Kaggle (GPU)" };
let modelState = null;
async function loadModel() {
  try {
    const d = await api("model");
    modelState = d && d.ok ? d.model : null;
  } catch {
    modelState = null;
  }
  renderModel();
}
function renderModel() {
  const st = $("#modelState");
  if (!st) return;
  const btns = $("#modelBtns");
  if (modelState && modelState.model) {
    st.textContent = t("modelConnected", modelState.model) + (modelState.ok ? "" : " \u2014 " + t("stepFail"));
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
  if (!key) {
    if (msg) msg.textContent = t("needField");
    keyEl && keyEl.focus();
    return;
  }
  if (!needConsent(() => saveModel())) return;
  if (msg) msg.textContent = t("modelTesting");
  const d = await api("model/save", { method: "POST", json: { name, key, consent: true } }).catch(() => ({}));
  if (d.ok) {
    if (keyEl) keyEl.value = "";
    if (msg) msg.textContent = t("modelConnected", d.model);
    toast(t("modelConnected", d.model), true);
    loadModel();
    loadKeys();
    loadModelHealth();
  } else if (msg) msg.textContent = d.error || t("netErr");
}
$("#modelSaveBtn") && ($("#modelSaveBtn").onclick = () => saveModel());
$("#modelTestBtn") && ($("#modelTestBtn").onclick = async () => {
  const d = await api("model/test", { method: "POST", json: {} }).catch(() => ({}));
  toast(d.ok ? t("modelConnected", d.model) : d.error || t("netErr"), true);
  loadModel();
  loadKeys();
  loadModelHealth();
});
$("#modelDelBtn") && ($("#modelDelBtn").onclick = async () => {
  await api("model/delete", { method: "POST", json: {} }).catch(() => {
  });
  const m = $("#modelMsg");
  if (m) m.textContent = "";
  loadModel();
  loadKeys();
  loadModelHealth();
});
let kaggleState = null;
async function loadKaggle() {
  try {
    const d = await api("keys/kaggle");
    kaggleState = d && d.ok ? d : null;
  } catch {
    kaggleState = null;
  }
  renderKaggle();
}
function renderKaggle() {
  const st = $("#kaggleState");
  if (!st) return;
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
  if (!username) {
    if (msg) msg.textContent = t("needField");
    userEl && userEl.focus();
    return;
  }
  if (!key) {
    if (msg) msg.textContent = t("needField");
    keyEl && keyEl.focus();
    return;
  }
  if (!needConsent(() => saveKaggle())) return;
  if (msg) msg.textContent = t("modelTesting");
  const d = await api("keys/kaggle", { method: "POST", json: { username, key, consent: true } }).catch(() => ({}));
  if (d.ok) {
    if (keyEl) keyEl.value = "";
    if (msg) msg.textContent = t("kaggleConnected", d.who || username);
    toast(t("kaggleConnected", d.who || username), true);
    loadKaggle();
    loadKeys();
  } else if (msg) msg.textContent = d.error || t("netErr");
}
$("#kaggleBtn") && ($("#kaggleBtn").onclick = () => saveKaggle());
const PASS_PROVIDERS = ["kaggle", "groq", "openrouter", "gemini", "cloudflare", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai", "elevenlabs", "stability", "jina", "pexels"];
let passState = null, passStateLoading = null, securePassKeep = { provider: "", email: "", pw: "" };
function passSavedFor(provider) {
  const p = String(provider || "chain").toLowerCase();
  if (!passState) return false;
  if (p === "chain") return !!passState.chainSaved;
  return (passState.logins || []).some((l) => String(l.provider || "").toLowerCase() === p);
}
async function loadPasscard(force) {
  if (passState && !force) return passState;
  if (passStateLoading) return passStateLoading;
  passStateLoading = (async () => {
    try {
      const d = await api("setup/passcard");
      passState = d && d.ok ? d : { ok: true, chainSaved: false, logins: [] };
    } catch {
      passState = { ok: true, chainSaved: false, logins: [] };
    }
    passStateLoading = null;
    return passState;
  })();
  return passStateLoading;
}
function securePassCardHtml(provider) {
  const p = securePassKeep.provider || (PASS_PROVIDERS.includes(provider) ? provider : "chain");
  const opts = [`<option value="chain"${p === "chain" ? " selected" : ""}>${esc(t("passChain"))}</option>`].concat(PASS_PROVIDERS.map((id) => `<option value="${id}"${id === p ? " selected" : ""}>${esc(id.charAt(0).toUpperCase() + id.slice(1))}</option>`)).join("");
  return `<div class="card note secure-pass-card" data-secure-pass><b>${esc(t("passTitle"))}</b><div class="muted small">${esc(t("passSub"))}</div><label class="fld"><span>${esc(t("passProvL"))}</span><select class="keyfield" data-pass-prov>${opts}</select></label><label class="fld"><span>${esc(t("passEmailL"))}</span><input class="keyfield" data-pass-email type="email" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(securePassKeep.email)}"></label><label class="fld"><span>${esc(t("passL"))}</span><input class="keyfield" data-pass-pw type="password" autocomplete="off" spellcheck="false" placeholder="${esc(t("passPh"))}" value="${esc(securePassKeep.pw)}"></label><div class="act"><button class="pill primary-act" data-pass-save>${esc(t("passSave"))}</button></div><p class="muted small" data-pass-msg aria-live="polite"></p></div>`;
}
function bindSecurePassCard(root) {
  const card = root && root.querySelector("[data-secure-pass]");
  if (!card) return;
  const sel0 = card.querySelector("[data-pass-prov]"), pw0 = card.querySelector("[data-pass-pw]"), em0 = card.querySelector("[data-pass-email]");
  if (sel0) sel0.onchange = () => {
    securePassKeep.provider = sel0.value;
  };
  if (em0) em0.oninput = () => {
    securePassKeep.email = em0.value;
  };
  if (pw0) pw0.oninput = () => {
    securePassKeep.pw = pw0.value;
  };
  const btn = card.querySelector("[data-pass-save]");
  if (!btn) return;
  btn.onclick = async () => {
    const sel = card.querySelector("[data-pass-prov]"), pwEl = card.querySelector("[data-pass-pw]"), emEl = card.querySelector("[data-pass-email]"), msg = card.querySelector("[data-pass-msg]");
    const pw = pwEl ? pwEl.value : "";
    if (!pw) {
      pwEl && pwEl.focus();
      return;
    }
    const d = await api("setup/passcard", { method: "POST", json: { provider: sel ? sel.value : "chain", email: emEl ? emEl.value.trim() : "", password: pw } }).catch(() => ({}));
    if (pwEl) pwEl.value = "";
    securePassKeep.pw = "";
    if (d.ok) {
      if (msg) msg.textContent = t("passMsgOk");
      toast(t("passMsgOk"), true);
      await loadPasscard(true);
      await api("setup/continue", { method: "POST", json: {} }).catch(() => {
      });
      pollSetup();
    } else if (msg) msg.textContent = d.error || t("netErr");
  };
}
$("#kaggleTestBtn") && ($("#kaggleTestBtn").onclick = async () => {
  const d = await api("keys/test", { method: "POST", json: { provider: "kaggle" } }).catch(() => ({}));
  toast(d.ok ? t("kaggleConnected", d.who || "Kaggle") : d.error || t("netErr"), true);
  loadKaggle();
  loadKeys();
  loadModelHealth();
});
$("#kaggleDelBtn") && ($("#kaggleDelBtn").onclick = async () => {
  await api("keys/delete", { method: "POST", json: { provider: "kaggle" } }).catch(() => {
  });
  const m = $("#kaggleMsg");
  if (m) m.textContent = "";
  loadKaggle();
  loadKeys();
  loadModelHealth();
});
function cfTokenRow() {
  const rows = keysState && keysState.keys || [];
  return rows.find((r) => r.id === "cloudflare") || null;
}
function renderCfToken() {
  const st = $("#cfTokenState");
  if (!st) return;
  const btns = $("#cfTokenBtns");
  const row = cfTokenRow();
  const connected = !!(row && row.ok);
  const keyEl = $("#cfTokenKey");
  if (keyEl) {
    const fld = keyEl.closest(".fld") || keyEl;
    fld.hidden = connected;
    if (connected) keyEl.value = "";
  }
  for (const sel of ["#cfTokenPasteBtn", "#cfTokenBtn"]) {
    const b = $(sel);
    if (b) b.hidden = connected;
  }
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
  if (!key) {
    if (msg) msg.textContent = t("needField");
    keyEl && keyEl.focus();
    return;
  }
  if (!needConsent(() => saveCfToken())) return;
  if (msg) msg.textContent = t("modelTesting");
  const d = await api("keys/save", { method: "POST", json: { provider: "cloudflare", key, consent: true, autoStartServer: true } }).catch(() => ({}));
  if (d.ok) {
    if (keyEl) keyEl.value = "";
    const ss = d.serverSetup || null;
    if (ss && (ss.started || ss.alreadyRunning)) {
      if (msg) msg.textContent = t("cfSetupStarted");
      toast(t("cfSetupStarted"), true);
      loadSetupState();
      pollSetup();
    } else if (ss) {
      if (msg) msg.textContent = t("cfSetupPending") + (ss.error || t("netErr"));
      toast(t("cfSetupPending") + (ss.error || ""), true);
      loadSetupState();
    } else {
      if (msg) msg.textContent = t("cfTokenConnected");
      toast(t("cfTokenConnected"), true);
    }
    loadKeys();
    loadModelHealth();
    loadServers();
  } else if (msg) msg.textContent = d.error || t("netErr");
}
async function pasteCfToken() {
  const keyEl = $("#cfTokenKey"), msg = $("#cfTokenMsg");
  if (!keyEl) return;
  try {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      if (msg) msg.textContent = t("netErr");
      return;
    }
    const tx = (await navigator.clipboard.readText() || "").trim();
    if (!tx) {
      if (msg) msg.textContent = t("needField");
      return;
    }
    keyEl.value = tx;
    if (msg) msg.textContent = "";
    keyEl.focus();
  } catch {
    if (msg) msg.textContent = t("netErr");
  }
}
$("#cfTokenPasteBtn") && ($("#cfTokenPasteBtn").onclick = () => pasteCfToken());
$("#cfTokenBtn") && ($("#cfTokenBtn").onclick = () => saveCfToken());
$("#cfTokenTestBtn") && ($("#cfTokenTestBtn").onclick = async () => {
  const d = await api("keys/test", { method: "POST", json: { provider: "cloudflare" } }).catch(() => ({}));
  toast(d.ok ? t("cfTokenConnected") : d.error || t("netErr"), true);
  loadKeys();
  loadModelHealth();
});
$("#cfTokenDelBtn") && ($("#cfTokenDelBtn").onclick = async () => {
  await api("keys/delete", { method: "POST", json: { provider: "cloudflare" } }).catch(() => {
  });
  const m = $("#cfTokenMsg");
  if (m) m.textContent = "";
  loadKeys();
  loadModelHealth();
});
let phonePollTimer = 0, phoneRunning = false, phonePollIdle = 0;
const phoneTaskUserClosed = /* @__PURE__ */ new Set();
// 2026-12-19 quota audit: this poll ran 2 endpoints every 15s forever
// (each a list + up to 20 state reads server-side) — an idle phone
// alone could burn the DO free budget in hours. Now ONE combined
// ?any=1 call (server batches reads + returns the driver base), idle
// backoff 15s -> 30s -> 60s cap, 60s while hidden, and a kick on
// focus/visibility/chat-send so a just-created task starts fast.
function phonePollSchedule() {
  if (phonePollTimer) clearTimeout(phonePollTimer);
  const wait = document.hidden ? 6e4 : Math.min(15e3 * Math.pow(2, phonePollIdle), 6e4);
  phonePollTimer = setTimeout(() => { phonePollTimer = 0; phonePollTick().catch(() => {}); }, wait);
}
function phonePollKick() { phonePollIdle = 0; if (!phoneRunning) { if (phonePollTimer) clearTimeout(phonePollTimer); phonePollTimer = 0; phonePollTick().catch(() => {}); } }
function phonePollStart() {
  if (phonePollTimer) return;
  phonePollTick().catch(() => {
  });
}
function phonePollStop() {
  if (phonePollTimer) {
    clearTimeout(phonePollTimer);
    phonePollTimer = 0;
  }
}
async function phonePollTick() {
  if (phoneRunning || !divyaPlugin() || !divyaPlugin().phoneControl) { phonePollSchedule(); return; }
  // A-to-Z server setup (2026-12-19): cf-own-server + chat tasks both
  // ride the one combined poll; base tells the driver which step API.
  const ct = await api("phone-task?any=1").catch(() => null);
  if (ct && ct.ok && ct.task && ct.task.state !== "done" && ct.task.state !== "failed") { phonePollIdle = 0; runPhoneTask(ct.task.id, ct.base || "phone-task").catch(() => {}); }
  else phonePollIdle = Math.min(phonePollIdle + 1, 2);
  phonePollSchedule();
}
function phoneChromeIntent(url) {
  try {
    const u = new URL(url);
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
  } catch {
    return url;
  }
}
function phoneRedactSnapshot(text) {
  return String(text || "").replace(/[A-Za-z0-9_\-]{32,}/g, "[redacted]");
}
let currentPhoneOwner = "legacy";
let currentPhonePriority = 60;
let currentPhoneSurface = "main";
async function phoneCtl(op, text, owner, priority) {
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return { ok: false, reason: "no-shell", say: t("phoneNoShell") };
  return p.phoneControl({
    op,
    text: text || "",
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
  // dec20 route-C: API-key setup runs in Julie's mini (her pane), not
  // the user's main screen — goto/key_ready only work on mini surface.
  return /^API key setup\b/i.test(String(goal || "")) ? "mini" : "main";
}
async function phoneScreenInfo(owner, priority, surface) {
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return { text: "", package: "", app: "", reason: "no-shell" };
  try {
    const r = await phoneCtl(surface === "mini" ? "mini_screen" : "screen", "{}", owner || "legacy", priority == null ? 60 : priority);
    return {
      text: String(r && (r.text || r.say) || ""),
      package: String(r && r.package || ""),
      app: String(r && r.app || ""),
      reason: String(r && r.reason || "")
    };
  } catch {
    return { text: "", package: "", app: "", reason: "exec-threw" };
  }
}
async function phoneScreenText(owner, priority, surface) {
  return (await phoneScreenInfo(owner, priority, surface)).text;
}
const PHONE_TARGET_PACKAGES = {
  instagram: "com.instagram.android",
  insta: "com.instagram.android",
  youtube: "com.google.android.youtube",
  whatsapp: "com.whatsapp",
  facebook: "com.facebook.katana",
  telegram: "org.telegram.messenger",
  spotify: "com.spotify.music",
  gmail: "com.google.android.gm",
  maps: "com.google.android.apps.maps",
  chrome: "com.android.chrome",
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
  if ([
    "android",
    "com.android.systemui",
    "com.android.permissioncontroller",
    "com.google.android.permissioncontroller",
    "com.android.packageinstaller",
    "com.google.android.packageinstaller",
    "com.android.intentresolver",
    "com.google.android.intentresolver"
  ].includes(p)) return true;
  return targets.includes(p);
}
async function phoneTaskLease(goal, targets, owner, priority, surface, ttlMs, keepOpen) {
  try {
    return await phoneCtl("task_lease", JSON.stringify({
      goal: String(goal || "").slice(0, 160),
      targets: targets || [],
      owner: owner || currentPhoneOwner,
      priority: priority == null ? currentPhonePriority : priority,
      surface: surface || currentPhoneSurface,
      ttlMs: ttlMs || 45e3,
      keepOpen: !!keepOpen
    }), owner, priority);
  } catch {
    return null;
  }
}
async function phoneTaskDone(ok, say, owner, priority, keepOpen) {
  try {
    return await phoneCtl("task_done", JSON.stringify({
      ok: !!ok,
      say: String(say || ""),
      owner: owner || currentPhoneOwner,
      priority: priority == null ? currentPhonePriority : priority,
      keepOpen: !!keepOpen
    }), owner, priority);
  } catch {
    return null;
  }
}
async function execPhoneAction(action, ctx) {
  const owner = ctx && ctx.owner || currentPhoneOwner;
  const priority = ctx && ctx.priority != null ? ctx.priority : currentPhonePriority;
  const surface = ctx && ctx.surface || currentPhoneSurface;
  const goal = ctx && ctx.goal || "";
  const targets = ctx && ctx.targets || [];
  const screen = async () => phoneScreenInfo(owner, priority, surface);
  const withScreen = async (base) => {
    if (base && base.screenText != null) return base;
    const info = await screen();
    return { ...base, screenText: info.text, screenPackage: info.package, screenApp: info.app, screenReason: info.reason };
  };
  const fromResult = (r, fallbackDetail) => ({
    ok: !!(r && r.ok),
    detail: String(r && (r.say || r.reason) || fallbackDetail || ""),
    reason: String(r && r.reason || ""),
    screenText: r && r.text != null ? String(r.text || "") : null,
    screenPackage: String(r && r.package || ""),
    screenApp: String(r && r.app || ""),
    url: String(r && r.url || "")
  });
  try {
    if (action.action === "key_ready") {
      // dec20 route-C seal callback: extract the created key LOCALLY
      // from the unredacted screen by provider pattern and post it
      // straight to keys/save (Worker tests, then seals). The value
      // never reaches chat/history/logs; snapshot stays redacted.
      const prov = String(action.provider || ctx.keysProvider || "");
      const info = await screen();
      const raw = String(info && info.text || "");
      const pats = { groq: /gsk_[A-Za-z0-9]{20,}/, openrouter: /sk-or-(?:v1-)?[A-Za-z0-9\-]{20,}/, gemini: /AIza[A-Za-z0-9_\-]{20,}/, cerebras: /csk-[A-Za-z0-9_\-]{20,}/, nvidia: /nvapi-[A-Za-z0-9_\-]{20,}/, tavily: /tvly-[A-Za-z0-9\-]{16,}/, jina: /jina_[A-Za-z0-9]{32,}/ };
      const m = pats[prov] ? raw.match(pats[prov]) : null;
      const cand = m ? m[0] : "";
      if (!prov || !cand) return { ok: false, detail: "key-not-on-screen", screenText: phoneRedactSnapshot(raw) };
      const d = await api("keys/save", { method: "POST", json: { provider: prov, key: cand, consent: true } }).catch(() => null);
      return { ok: !!(d && d.ok), detail: d && d.ok ? "key sealed+verified" : "key save failed", screenText: phoneRedactSnapshot(raw) };
    }
    if (surface === "mini") {
      if (action.action === "goto") {
        const r = await phoneCtl("mini_open", JSON.stringify({
          url: action.url,
          goal: goal || "Julie mini screen",
          targets,
          package: targets[0] || "com.android.chrome",
          app: "Chrome"
        }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "open_app") {
        const site = miniSiteForName(action.text);
        if (!site) return { ok: false, detail: "mini site ledu", reason: "mini_site_missing", screenText: "" };
        const r = await phoneCtl("mini_open", JSON.stringify({
          url: site.url,
          goal: goal || site.label + " mini screen lo",
          targets: [site.pkg],
          package: site.pkg,
          app: site.label
        }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "tap_text") {
        const r = await phoneCtl("mini_tap", JSON.stringify({ text: String(action.text || "") }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "type" || action.action === "type_password" || action.action === "type_otp") {
        // Password/OTP values arrive from the Worker for typing only;
        // never rendered, logged or stored here.
        const r = await phoneCtl("mini_type", JSON.stringify({
          text: String(action.text || ""),
          password: action.action === "type_password"
        }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "token_ready") {
        // Extract the token LOCALLY from the unredacted mini screen and
        // post it straight to Julie's token endpoint (seal + provision
        // auto-resume). The value never reaches chat/history/logs.
        const info = await screen();
        const raw = String(info && info.text || "");
        const m = raw.match(/[A-Za-z0-9_\-]{40,}/g) || [];
        const cand = m.filter(x => !/^[a-f0-9]{32}$/.test(x)).sort((a,b)=>b.length-a.length)[0] || "";
        if (!cand) return { ok: false, detail: "token-not-on-screen", screenText: phoneRedactSnapshot(raw) };
        const d = await api("setup/servers/token", { method: "POST", json: { accountId: ctx.accountId || "own", key: cand, serverName: ctx.sub || "julie-own-test" } }).catch(() => null);
        return { ok: !!(d && d.ok), detail: d && d.ok ? "token sealed, server setup resumed" : "token save failed", screenText: phoneRedactSnapshot(raw) };
      }
      if (action.action === "mini_search") {
        const r = await phoneCtl("mini_search", JSON.stringify({ query: String(action.text || "") }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "mini_play") {
        const r = await phoneCtl("mini_play", JSON.stringify({ text: String(action.text || "") }), owner, priority);
        return withScreen(fromResult(r));
      }
      if (action.action === "mini_pause" || action.action === "mini_resume" || action.action === "mini_stop") {
        const r = await phoneCtl(action.action, "{}", owner, priority);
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
        await new Promise((res) => setTimeout(res, Math.max(0, Math.min(1e4, Math.floor(+action.ms || 0)))));
        return withScreen({ ok: true, detail: "" });
      }
      if (action.action === "screen") return withScreen({ ok: true, detail: "" });
      if (action.action === "ask_human") {
        const said = await new Promise((res) => {
          startVoiceAllow({ text: String(action.prompt || ""), onYes: () => res(true), onNo: () => res(false), alive: () => phoneRunning });
        });
        return withScreen({ ok: said, detail: said ? "user said yes" : "user said no" });
      }
      return { ok: false, detail: "unknown-action", screenText: "" };
    }
    if (action.action === "goto") {
      const r = await openUrl(phoneChromeIntent(action.url));
      await new Promise((res) => setTimeout(res, 2500));
      return withScreen({ ok: r !== "blocked", detail: String(r || ""), url: action.url });
    }
    const p = divyaPlugin();
    if (!p || !p.phoneControl) return { ok: false, detail: "no-shell", screenText: "" };
    if (action.action === "open_app") {
      const r = await phoneCtl("open_app", String(action.text || ""), owner, priority);
      await new Promise((res) => setTimeout(res, 1500));
      return withScreen(fromResult(r));
    }
    if (action.action === "tap_text") {
      const r = await phoneCtl("tap_text", String(action.text || ""), owner, priority);
      await new Promise((res) => setTimeout(res, 800));
      return withScreen(fromResult(r));
    }
    if (action.action === "type" || action.action === "type_password" || action.action === "type_otp") {
      const r = await phoneCtl("type", String(action.text || ""), owner, priority);
      return withScreen(fromResult(r));
    }
    if (action.action === "token_ready") {
      const info = await screen();
      const raw = String(info && info.text || "");
      const m = raw.match(/[A-Za-z0-9_\-]{40,}/g) || [];
      const cand = m.filter(x => !/^[a-f0-9]{32}$/.test(x)).sort((a,b)=>b.length-a.length)[0] || "";
      if (!cand) return { ok: false, detail: "token-not-on-screen", screenText: phoneRedactSnapshot(raw) };
      const d = await api("setup/servers/token", { method: "POST", json: { accountId: ctx.accountId || "own", key: cand, serverName: ctx.sub || "julie-own-test" } }).catch(() => null);
      return { ok: !!(d && d.ok), detail: d && d.ok ? "token sealed, server setup resumed" : "token save failed", screenText: phoneRedactSnapshot(raw) };
    }
    if (action.action === "scroll") {
      const r = await phoneCtl(action.dir === "up" ? "scroll_up" : "scroll_down", "", owner, priority);
      return withScreen(fromResult(r));
    }
    if (action.action === "back") {
      const r = await phoneCtl("back", "", owner, priority);
      return withScreen(fromResult(r));
    }
    if (action.action === "wait") {
      await new Promise((res) => setTimeout(res, Math.max(0, Math.min(1e4, Math.floor(+action.ms || 0)))));
      return withScreen({ ok: true, detail: "" });
    }
    if (action.action === "screen") return withScreen({ ok: true, detail: "" });
    if (action.action === "ask_human") {
      const said = await new Promise((res) => {
        startVoiceAllow({ text: String(action.prompt || ""), onYes: () => res(true), onNo: () => res(false), alive: () => phoneRunning });
      });
      return withScreen({ ok: said, detail: said ? "user said yes" : "user said no" });
    }
    return { ok: false, detail: "unknown-action", screenText: "" };
  } catch {
    return { ok: false, detail: "exec-threw", screenText: "" };
  }
}
let phoneDriverIdCache = "";
function phoneDriverId() {
  if (phoneDriverIdCache) return phoneDriverIdCache;
  const ctx = typeof window !== "undefined" && window.__juliePhoneBridge ? "bubble" : "main";
  try {
    phoneDriverIdCache = ctx + "-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  } catch {
    phoneDriverIdCache = ctx + "-driver";
  }
  return phoneDriverIdCache;
}
function phoneDetectChooser(text) {
  const t2 = String(text || "");
  if (!/(open with|choose an app|complete action using|just once)/i.test(t2)) return null;
  const lines = t2.split(/\n/).map((s) => s.trim()).filter((s) => s.length > 1 && s.length < 60);
  const opts = lines.filter((s) => !/^(open with|choose an app|complete action using|just once|always)$/i.test(s)).slice(0, 6);
  return { isChooser: true, options: opts };
}
async function runPhoneTask(taskId, base) {
  const B = base === "setup/servers/phone-task" ? "setup/servers/phone-task" : "phone-task";
  if (phoneTaskUserClosed.has(taskId)) return;
  if (!divyaPlugin() || !divyaPlugin().phoneControl) {
    await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: t("phoneNoShell") } }).catch(() => {
    });
    return;
  }
  phoneRunning = true;
  const taskInfo = await api(B + "?id=" + encodeURIComponent(taskId)).catch(() => null);
  const tk = taskInfo && taskInfo.task || {};
  const isCf = B === "setup/servers/phone-task";
  const goal = String(tk.goal || (isCf ? "Cloudflare server setup " + (tk.sub || "") : "Phone task"));
  const targets = isCf ? ["com.android.chrome"] : phoneTargetsForGoal(goal);
  const owner = (isCf ? "server:" : "chat:") + taskId;
  const priority = 80;
  // Dec24: worker task surface is the truth — explicit mini order
  // (surface:"mini") must run in Julie's mini pane; deriving from the
  // goal alone sent it to the main screen (yt_play surface=main root).
  const surface = isCf || tk.surface === "mini" ? "mini" : miniSurfaceForGoal(goal, targets);
  const ctx = { owner, priority, surface, goal, targets, accountId: tk.accountId || (isCf ? "own" : ""), sub: tk.sub || "", keysProvider: tk.keysProvider || "" };
  currentPhoneOwner = owner;
  currentPhonePriority = priority;
  currentPhoneSurface = surface;
  const lease = await phoneTaskLease(goal, targets, owner, priority, surface, 12e4);
  if (lease && lease.reason === "preempted_by_user_task") {
    phoneRunning = false;
    return;
  }
  let snapshot = { url: "", title: "", text: "", elements: [], chooser: null, foregroundPackage: surface === "mini" ? targets[0] || "mini.browser" : "", foregroundApp: surface === "mini" ? "Julie mini screen" : "", surface };
  let last = null;
  try {
    for (let i = 0; i < 60; i++) {
      const leaseNow = await phoneTaskLease(goal, targets, owner, priority, surface, 12e4);
      if (leaseNow && leaseNow.reason === "preempted_by_user_task") break;
      if (surface !== "mini" && snapshot.foregroundPackage && !phoneForegroundAllowed(targets, snapshot.foregroundPackage)) {
        let resumed = false;
        for (let w = 0; w < 10; w++) {
          await new Promise((res2) => setTimeout(res2, 3e3));
          if (w < 5) await phoneTaskLease(goal, targets, owner, priority, surface, 12e4);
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
        if (attempt < 4) await new Promise((res2) => setTimeout(res2, 3e3));
      }
      if (!d || !d.ok) {
        await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: d && d.error || "brain step failed" } }).catch(() => {
        });
        break;
      }
      if (d && d.busy) break;
      const action = d.action || {};
      if (surface === "mini" && action.action === "wait" && /paused/i.test(String(action.reason || ""))) {
        await phoneCtl("mini_pause", "{}", owner, priority).catch(() => null);
      }
      if (surface === "mini" && action.action === "fail" && /stopped/i.test(String(action.reason || ""))) {
        await phoneCtl("mini_stop", "{}", owner, priority).catch(() => null);
      }
      if (action.action === "done") {
        await phoneTaskDone(true, action.answer || "Task ayipoyindhi \u2713", owner, priority);
        await api(B + "/result", { method: "POST", json: { id: taskId, state: "done" } }).catch(() => {
        });
        if (action.answer) toast(String(action.answer).slice(0, 200), true);
        break;
      }
      if (action.action === "fail") {
        await phoneTaskDone(false, action.reason || "Task avvaledhu", owner, priority);
        await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: action.reason || "failed" } }).catch(() => {
        });
        toast(t("phoneFail") + ": " + String(action.reason || "").slice(0, 120), false);
        break;
      }
      const res = await execPhoneAction(action, ctx);
      snapshot = { url: res.url || snapshot.url, title: "", text: phoneRedactSnapshot(res.screenText || ""), elements: [], chooser: phoneDetectChooser(res.screenText || ""), foregroundPackage: res.screenPackage || snapshot.foregroundPackage || "", foregroundApp: res.screenApp || snapshot.foregroundApp || "", surface };
      last = { op: action.action, ok: res.ok, detail: res.detail || "" };
      if (res.reason === "preempted_by_user_task") break;
      if (res.reason === "mini_closed_by_user" || res.reason === "mini_closed") {
        phoneTaskUserClosed.add(taskId);
        await api(B + "/result", { method: "POST", json: { id: taskId, state: "failed", detail: "user closed Julie mini screen" } }).catch(() => {
        });
        break;
      }
      if (!res.ok && action.action !== "ask_human") {
      }
    }
  } finally {
    phoneRunning = false;
  }
}
let vlSteps = [], vlTaskId = "", vlRunning = false;
function vlDisplaySize(imgW, imgH) {
  try {
    const dpr = typeof window !== "undefined" && window.devicePixelRatio || 1;
    const sw = Math.round((window.screen.width || 0) * dpr), sh = Math.round((window.screen.height || 0) * dpr);
    if (sw > 0 && sh > 0) return { w: sw, h: sh };
  } catch {
  }
  return { w: imgW || 0, h: imgH || 0 };
}
async function vlSampleFrames(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  try {
    await new Promise((res, rej) => {
      v.onloadedmetadata = res;
      v.onerror = () => rej(new Error("load"));
      setTimeout(() => rej(new Error("load-timeout")), 8e3);
    });
    if (v.duration && !isFinite(v.duration)) {
      // WebM recordings often report Infinity duration until a far
      // seek forces the browser to compute the real length.
      await new Promise((res) => {
        v.ondurationchange = res;
        try { v.currentTime = 1e7; } catch { res(); }
        setTimeout(res, 3e3);
      });
    }
    const dur = v.duration && isFinite(v.duration) ? v.duration : 0;
    if (!dur || !v.videoWidth) return [];
    const n = 12, frames = [];
    const cw = Math.min(720, v.videoWidth), ch = Math.round(v.videoHeight * (cw / v.videoWidth));
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext("2d");
    for (let i = 0; i < n; i++) {
      const t2 = dur * (i + 0.5) / n;
      v.currentTime = t2;
      await new Promise((res) => {
        v.onseeked = res;
        setTimeout(res, 400);
      });
      try {
        ctx.drawImage(v, 0, 0, cw, ch);
      } catch {
        continue;
      }
      const du = c.toDataURL("image/jpeg", 0.7);
      const b64 = du.indexOf(",") >= 0 ? du.slice(du.indexOf(",") + 1) : "";
      if (b64) frames.push({ t: Math.round(t2 * 1e3), image: b64 });
    }
    return frames;
  } catch {
    return [];
  } finally {
    try {
      URL.revokeObjectURL(url);
    } catch {
    }
  }
}
function vlRenderSteps() {
  const box = $("#vlSteps"), list = $("#vlStepsList");
  if (!box || !list) return;
  if (!vlSteps.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  list.innerHTML = "";
  vlSteps.forEach((s, i) => {
    const row = document.createElement("div");
    row.className = "row";
    const left = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = i + 1 + ". " + s.action + " \u2014 " + (s.target || s.app || "");
    const sub = document.createElement("div");
    sub.className = "muted small";
    sub.textContent = (s.text ? "type: " + s.text + " \xB7 " : "") + (s.app ? s.app : "");
    left.append(b, sub);
    row.append(left);
    list.appendChild(row);
  });
}
async function vlLearn() {
  const msg = $("#vlMsg"), file = ($("#vlFile") || {}).files ? $("#vlFile").files[0] : null;
  if (!file) {
    if (msg) msg.textContent = t("vlNoFile");
    return;
  }
  if (msg) msg.textContent = t("vlLearning");
  const frames = await vlSampleFrames(file);
  if (!frames.length) {
    if (msg) msg.textContent = t("vlNoSteps");
    return;
  }
  const d = await api("learn/video", { method: "POST", json: { frames, taskId: "learn-" + Date.now() } }).catch(() => ({ ok: false, error: t("netErr") }));
  if (!d || !d.ok || !Array.isArray(d.steps) || !d.steps.length) {
    if (msg) msg.textContent = d && d.error || t("vlNoSteps");
    vlSteps = [];
    vlRenderSteps();
    return;
  }
  vlSteps = d.steps;
  if (msg) msg.textContent = "";
  vlRenderSteps();
}
async function vlCapture() {
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return null;
  try {
    const r = await p.phoneControl({ op: "vision_capture", text: "" });
    if (!r || !r.ok || !r.image) return null;
    return { image: String(r.image), w: Math.floor(+r.width || 0), h: Math.floor(+r.height || 0) };
  } catch {
    return null;
  }
}
async function vlVision(cap, target, text, taskId) {
  const ds = vlDisplaySize(cap.w, cap.h);
  const d = await api("phone/vision", { method: "POST", json: { image: cap.image, width: cap.w, height: cap.h, screenW: ds.w, screenH: ds.h, target, text: text || "", taskId: taskId || "video-learn" } }).catch(() => null);
  if (!d || !d.ok || d.uncertain || !d.action) return null;
  return d.action;
}
async function vlExecStep(step, verifyTarget, taskId) {
  const p = divyaPlugin();
  if (!p || !p.phoneControl) return { ok: false, visionOk: true, detail: "no-shell" };
  const before = await phoneScreenText();
  try {
    if (step.action === "open") {
      const r = await p.phoneControl({ op: "open_app", text: String(step.app || step.target || "") });
      if (!(r && r.ok)) return { ok: false, visionOk: true, detail: String(r && (r.say || r.reason) || "open failed") };
    } else if (step.action === "tap" || step.action === "type") {
      const cap = await vlCapture();
      if (!cap) return { ok: false, visionOk: false, detail: "no-capture" };
      const action = await vlVision(cap, step.target, step.action === "type" ? step.text : "", taskId);
      if (!action) return { ok: false, visionOk: false, detail: "target not found on the live screen" };
      const act = await p.phoneControl({ op: "vision_act", text: JSON.stringify(action) });
      if (!act || !act.ok) return { ok: false, visionOk: !(act && act.uncertain), detail: String(act && (act.say || act.reason) || "vision_act failed") };
    } else if (step.action === "scroll" || step.action === "back" || step.action === "wait") {
      const res = await execPhoneAction({ action: step.action, dir: "down", ms: 1e3, text: "" });
      if (!res.ok) return { ok: false, visionOk: true, detail: res.detail || "exec failed" };
    } else return { ok: false, visionOk: true, detail: "unknown-action" };
    await new Promise((res) => setTimeout(res, 900));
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
  } catch {
    return { ok: false, visionOk: true, detail: "exec-threw" };
  }
}
async function runVideoLearnTask(taskId) {
  if (!divyaPlugin() || !divyaPlugin().phoneControl) {
    await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "failed", detail: t("vlNoShell") } }).catch(() => {
    });
    const m = $("#vlMsg");
    if (m) m.textContent = t("vlNoShell");
    return;
  }
  vlRunning = true;
  const prog = $("#vlProg"), progText = $("#vlProgText"), progList = $("#vlProgList"), msg = $("#vlMsg");
  if (prog) prog.hidden = false;
  let last = null;
  try {
    for (let i = 0; i < 20; i++) {
      const d = await api("learn/video/task/step", { method: "POST", json: { id: taskId, last } }).catch(() => ({}));
      if (!d || !d.ok) {
        await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "failed", detail: d && d.error || "brain step failed" } }).catch(() => {
        });
        break;
      }
      const task = d.task || {};
      if (progText) progText.textContent = t("vlRunning") + " " + (task.cur || 0) + "/" + (task.total || 0);
      if (progList) {
        progList.innerHTML = "";
        (task.steps || []).forEach((s, j) => {
          const row = document.createElement("div");
          row.className = "row";
          const b = document.createElement("b");
          b.textContent = j + 1 + ". " + s.action + " \u2014 " + s.target + (s.ok ? " \u2713" : "");
          row.append(b);
          progList.appendChild(row);
        });
      }
      const action = d.action || {};
      if (action.action === "done") {
        await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "done" } }).catch(() => {
        });
        if (msg) msg.textContent = t("vlDone");
        break;
      }
      if (action.action === "fail") {
        await api("learn/video/task/result", { method: "POST", json: { id: taskId, state: "failed", detail: action.reason || "failed" } }).catch(() => {
        });
        if (msg) msg.textContent = t("vlFailed") + " \u2014 " + (action.reason || "");
        break;
      }
      const step = d.step || {};
      const res = await vlExecStep(step, d.verifyTarget || "", taskId);
      last = { op: step.action || "step", ok: res.ok, visionOk: res.visionOk, detail: res.detail || "" };
      if (!res.ok) {
        if (msg) msg.textContent = t("vlFailed") + " \u2014 " + (res.detail || "");
        continue;
      }
    }
  } finally {
    vlRunning = false;
  }
}
async function vlStart() {
  if (!vlSteps.length) return;
  const msg = $("#vlMsg");
  const d = await api("learn/video/task", { method: "POST", json: { steps: vlSteps, source: "video" } }).catch(() => ({}));
  if (!d || !d.ok || !d.task) {
    if (msg) msg.textContent = d && d.error || t("netErr");
    return;
  }
  vlTaskId = d.task.id;
  runVideoLearnTask(vlTaskId).catch(() => {
  });
}
$("#vlPickBtn") && ($("#vlPickBtn").onclick = () => {
  const f = $("#vlFile");
  if (f) f.click();
});
$("#vlLearnBtn") && ($("#vlLearnBtn").onclick = () => vlLearn());
$("#vlStartBtn") && ($("#vlStartBtn").onclick = () => vlStart());
let keysState = null;
async function loadKeys() {
  try {
    const d = await api("setup/keys");
    keysState = d && d.ok ? d : null;
  } catch {
    keysState = null;
  }
  renderKeys();
}
function renderKeys() {
  const title = $("#keysTitle"), list = $("#keysList"), none = $("#keysNone");
  if (!title || !list) return;
  const rows = keysState && keysState.keys || [];
  title.textContent = t("keysTitle", keysState ? keysState.count : 0);
  list.innerHTML = "";
  rows.forEach((r) => {
    const row = document.createElement("div");
    row.className = "row";
    const left = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = r.name + (r.version && r.version !== r.name ? " \u2014 " + r.version : "");
    const sub = document.createElement("div");
    sub.className = "muted small";
    sub.textContent = r.ok ? t("keyWorking") : t("keyNotWorking");
    left.append(b, sub);
    const pill = document.createElement("span");
    pill.className = "pill";
    pill.textContent = r.source === "manual" ? t("keySrcManual") : t("keySrcDivya");
    row.append(left, pill);
    list.appendChild(row);
  });
  if (none) none.hidden = rows.length > 0;
  const working = rows.filter((r) => r.ok).length, total = rows.length || working;
  const rc = $("#setupReadyCount");
  if (rc) rc.textContent = total ? `${working} / ${total}` : "\u2013";
  const rb = $("#setupReadyBar");
  if (rb) rb.style.width = (total ? Math.round(working / total * 100) : 0) + "%";
  const cc = $("#setupChatChip");
  if (cc) {
    cc.textContent = total ? `${working} ${t("readyT")}` : "\u2013";
    cc.className = "pill " + (working ? "ok" : "wait");
  }
  const vc = $("#setupVideoChip");
  if (vc) {
    const kon = !!(kaggleState && kaggleState.set);
    vc.textContent = kon ? "Kaggle \u2713" : t("setupChipT");
    vc.className = "pill " + (kon ? "ok" : "wait");
  }
  const voc = $("#setupVoiceChip");
  if (voc) {
    voc.textContent = voiceById(S.voiceId).name;
    voc.className = "pill ok";
  }
  renderCfToken();
}
let modelHealthState = null;
async function loadModelHealth() {
  try {
    const d = await api("setup/model-health");
    modelHealthState = d && d.ok ? d : null;
  } catch {
    modelHealthState = null;
  }
  renderModelHealth();
}
function renderModelHealth() {
  const el = $("#modelHealth");
  if (!el) return;
  const d = modelHealthState;
  if (!d) {
    el.textContent = "";
    return;
  }
  const parts = [t("modelHealthT", d.models || 0)];
  if ((d.models || 0) === 0 && (d.keys || 0) === 0 && !(d.invalid && d.invalid.length)) parts.push(t("modelHealthNone"));
  (d.invalid || []).forEach((iv) => parts.push(t("modelHealthInvalid", iv.name)));
  el.textContent = parts.join(" ");
}
$("#consent").onchange = (e) => {
  S.consent = e.target.checked;
  store.set("consent", S.consent);
  syncOneTapBtn();
};
function needConsent(then) {
  if (S.consent) return true;
  const allowFn = () => {
    S.consent = true;
    store.set("consent", true);
    $("#consent").checked = true;
    then && then();
  };
  sheet(t("needConsent"), [{ label: t("allow"), primary: true, fn: allowFn }, { label: t("cancel") }], { text: t("needConsent") + " " + t("voiceAllowHint"), onYes: allowFn });
  return false;
}
let setupPromptShown = false;
async function checkSetupPrompt(force) {
  var _a2;
  if (setupPromptShown || !S.token) return false;
  let d = null;
  try {
    d = await api("setup/status");
  } catch {
    return false;
  }
  if (!d || !d.ok) return false;
  if (Array.isArray(d.autoLog)) {
    lastAutoLog = d.autoLog;
    renderAutoLog();
  }
  if (d.active) return false;
  const needs = (_a2 = d.needsSetup) != null ? _a2 : setupNeedsFrom(d);
  if (!needs) return false;
  if (!force && store.get("setupDeclined", false)) return false;
  setupPromptShown = true;
  renderSetupNotice();
  return true;
}
let setupNoticeEl = null;
function renderSetupNotice() {
  var _a2;
  const host = $("#msgs");
  if (!host) return;
  if (setupNoticeEl && document.body.contains(setupNoticeEl)) return;
  (_a2 = $("#msgs .empty")) == null ? void 0 : _a2.remove();
  const d = document.createElement("div");
  d.className = "msg bot setup-box setup-notice";
  const p = document.createElement("div");
  p.textContent = t("setupAsk");
  d.appendChild(p);
  const row = document.createElement("div");
  row.className = "act";
  let va = null;
  const doGo = () => {
    store.del("setupDeclined");
    d.remove();
    setupNoticeEl = null;
    startOneTapSetup(true);
  };
  const doLater = () => {
    store.set("setupDeclined", true);
    setupPromptShown = false;
    d.remove();
    setupNoticeEl = null;
    toast(t("gsDeclined"));
  };
  const go2 = document.createElement("button");
  go2.className = "pill go";
  go2.textContent = t("setupAllow");
  go2.onclick = () => {
    if (!va || va.done || va.resolve("tap")) doGo();
  };
  const later = document.createElement("button");
  later.className = "pill";
  later.textContent = t("later");
  later.onclick = () => {
    if (!va || va.done || va.resolve("tap")) doLater();
  };
  row.append(go2, later);
  d.appendChild(row);
  host.appendChild(d);
  setupNoticeEl = d;
  host.scrollTop = host.scrollHeight;
  va = startVoiceAllow({ text: t("setupAsk") + " " + t("voiceAllowHint"), onYes: doGo, onNo: doLater, alive: () => setupNoticeEl === d && document.body.contains(d) });
}
function setupNeedsFrom(d) {
  if (d.active) return false;
  if (d.finished && d.finished.state === "done") return false;
  const keys = d.keys || {};
  return !["groq", "openrouter", "gemini"].every((id) => keys[id]);
}
async function loadServers() {
  if (!S.token || activeServerId() !== "primary") {
    renderServerPool();
    return;
  }
  let backupCount = null;
  try {
    const d = await api("servers");
    if (d && d.ok && Array.isArray(d.servers)) {
      backupCount = d.servers.length;
      if (d.servers.length) {
        const list = [PRIMARY_SERVER, ...d.servers.map((x) => ({ id: x.id, name: x.name, bases: [x.base] }))];
        if (apiPool.setServers(list)) localStorage.setItem("dv_pool_servers", JSON.stringify(list));
      }
    }
  } catch {
  }
  renderServerPool();
  maybeAskBackup(backupCount);
}
let backupAsked = false;
function maybeAskBackup(backupCount) {
  if (backupAsked || backupCount === null || backupCount >= 1 || S.consent) return;
  try {
    if (localStorage.getItem("dv_backup_ask")) return;
  } catch {
  }
  backupAsked = true;
  try {
    localStorage.setItem("dv_backup_ask", "1");
  } catch {
  }
  const go2 = async () => {
    saveAllowLocal();
    try {
      const d = await api("servers/provision", { method: "POST", json: { consent: true, backup: true } });
      if (d && d.ok) {
        toast(t("serverSetupStart"), true);
        loadSetupState();
        pollSetup();
      } else if (d && d.needsToken) {
        location.hash = "#/setup";
        setTimeout(() => focusCfTokenCard(d.error || t("cfTokenNeed")), 300);
      } else toast(d && d.error || t("netErr"), true);
    } catch {
      toast(t("netErr"), true);
    }
  };
  sheet(t("serverSetupAsk"), [{ label: t("allow") || "Allow", primary: true, fn: go2 }, { label: t("later") }], { text: t("serverSetupAsk") + " " + t("voiceAllowHint"), onYes: go2 });
}
let autoAddAt = 0;
async function maybeAutoAddServers() {
  // Ajju 2026-12-19 20:30: pool exhausted/quota-dead aithe wait vaddu,
  // instant ga kotha server setup chesi continue cheyali. Idhi empty
  // return undedhi — auto-add eppudu jaragaledhu. Ippudu pool dwara
  // (answer chese healthy server ki) backup provision order velthundhi;
  // sealed token + standing one-Allow server-side check avuthayi,
  // user step ledhu. 10 min throttle, fail aithe silent (next
  // pool-exhausted / server sweep malli try chesthundhi).
  if (Date.now() - autoAddAt < 10 * 60000) return;
  autoAddAt = Date.now();
  // jan2: autoAdd flag pampaka pothe server cap/intent theliyadhu;
  // order fail aithe throttle reset — lekapothe pool motham dead
  // unna 10 min wait eh, Ajju rule ki against. Pool exhausted event
  // episode ki okkasari maatrame kabatti retry bounded eh.
  try {
    const d = await api("servers/provision", { method: "POST", json: { backup: true, autoAdd: true } });
    if (!d || (!d.ok && !d.pending && !d.alreadyRunning && !d.alreadySetUp)) autoAddAt = 0;
  } catch { autoAddAt = 0; }
}
function renderServerPool() {
  const list = $("#serverPoolList");
  if (!list) return;
  const st = apiPool.getState();
  list.innerHTML = st.servers.map((x) => `<div class="row"><div class="prov"><div class="pi" aria-hidden="true">\u25A6</div><div class="pt"><b>${esc(x.name)}</b><span class="muted small">${x.active ? t("serverActive") : x.down ? t("serverDown") : ""}</span></div></div>${x.active ? `<span class="pill ok">${esc(t("liveT"))}</span>` : ""}</div>`).join("");
  const none = $("#serverPoolNone");
  if (none) none.hidden = st.servers.length > 1;
  const btn = $("#serverSetupBtn");
  if (btn) btn.disabled = st.servers.length >= 7; // primary + up to 6 own-account backups
}
function focusCfTokenCard(msgText) {
  var _a2;
  const card = $("#cfTokenCard");
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  const msg = $("#cfTokenMsg");
  if (msg && msgText) msg.textContent = msgText;
  const keyEl = $("#cfTokenKey");
  if (keyEl && !((_a2 = keyEl.closest(".fld")) == null ? void 0 : _a2.hidden)) setTimeout(() => keyEl.focus(), 350);
}
function saveAllowLocal() {
  S.consent = true;
  store.set("consent", true);
  const cb = $("#consent");
  if (cb) cb.checked = true;
  syncOneTapBtn();
}
async function startServerSetup() {
  const row = cfTokenRow();
  if (keysState && !(row && row.ok)) {
    focusCfTokenCard(t("cfTokenNeed"));
    return;
  }
  if (S.consent) {
    try {
      const d = await api("servers/provision", { method: "POST", json: { backup: true } });
      if (d && d.ok) {
        toast(t("serverSetupStart"), true);
        loadSetupState();
        pollSetup();
        return;
      }
      if (d && d.needsToken) {
        focusCfTokenCard(d.error || t("cfTokenNeed"));
        return;
      }
      if (d && /Allow/.test(String(d.error || ""))) {
      } else {
        toast(d && d.error || t("netErr"), true);
        return;
      }
    } catch {
      toast(t("netErr"), true);
      return;
    }
  }
  const go2 = async () => {
    saveAllowLocal();
    try {
      const d = await api("servers/provision", { method: "POST", json: { consent: true, backup: true } });
      if (d && d.ok) {
        toast(t("serverSetupStart"), true);
        loadSetupState();
        pollSetup();
      } else if (d && d.needsToken) {
        toast(d.error || t("cfTokenNeed"), true);
        focusCfTokenCard(d.error || t("cfTokenNeed"));
      } else toast(d && d.error || t("netErr"), true);
    } catch {
      toast(t("netErr"), true);
    }
  };
  sheet(t("serverSetupAsk"), [{ label: t("allow") || "Allow", primary: true, fn: go2 }, { label: t("later") }], { text: t("serverSetupAsk") + " " + t("voiceAllowHint"), onYes: go2 });
}
let notifCacheAt = 0;
const notifVoiceAsked = /* @__PURE__ */ new Set();
function notifText(nt) {
  return nt.kind === "models" ? t("notifModels", nt.nextTarget || 0) : t("notifServers", nt.extra || 3);
}
function notifShowError(reason) {
  const badge = $("#notifBadge");
  if (badge) badge.hidden = true;
  const el = $("#notifList");
  if (!el) return;
  el.innerHTML = `<p class="muted small">${esc(t("notifErr", reason))}</p>`;
}
async function loadNotifications(force) {
  if (!S.token) {
    notifShowError(t("notifLogin"));
    return;
  }
  if (!force && Date.now() - notifCacheAt < 6e4) return;
  let d = null, failReason = "";
  try {
    d = await api("notifications", { primary: true });
  } catch (e) {
    failReason = e && e.message === "login" ? t("notifLogin") : e && e.kind || "network";
    if (e && Array.isArray(e.attempts) && e.attempts.length) failReason += " \xB7 " + e.attempts.map((a) => (a.server || "") + ":" + (a.reason || "")).join(", ");
    notifShowError(failReason);
    return;
  }
  if (!d || !d.ok) {
    notifShowError(d && (d.error || "HTTP " + d.status) || "network");
    return;
  }
  notifCacheAt = Date.now();
  const list = Array.isArray(d.notifications) ? d.notifications : [];
  const pending = list.filter((x) => x.status === "pending");
  const badge = $("#notifBadge");
  if (badge) {
    badge.textContent = String(pending.length);
    badge.hidden = !pending.length;
  }
  const el = $("#notifList");
  if (!el) return;
  const show = list.filter((x) => x.status === "pending" || x.status === "expired").slice(0, 10);
  el.innerHTML = show.length ? show.map((nt) => {
    const days = Math.max(0, Math.ceil(((+nt.expiresAt || 0) - Date.now()) / 864e5));
    const exp = nt.status === "expired";
    return `<div class="notif-row"><div class="grow"><div class="d-desc">${esc(notifText(nt))}</div><div class="muted small">${esc(exp ? t("notifExpired") : t("notifExpires", days))}</div></div>${exp ? "" : `<button class="d-btn" data-notif-allow="${esc(nt.id)}">${esc(t("allow"))}</button><button class="d-btn ghost" data-notif-dismiss="${esc(nt.id)}">${esc(t("notifDismiss"))}</button>`}</div>`;
  }).join("") : `<p class="muted small">${esc(t("notifEmpty"))}</p>`;
  el.querySelectorAll("[data-notif-allow]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    const r = await api("notifications/allow", { method: "POST", json: { id: b.dataset.notifAllow }, primary: true }).catch(() => ({}));
    toast(r && r.ok ? r.reply || t("done") : t("notifExpired"), !!(r && r.ok));
    loadNotifications(true);
    loadSetupState();
  });
  el.querySelectorAll("[data-notif-dismiss]").forEach((b) => b.onclick = async () => {
    await api("notifications/dismiss", { method: "POST", json: { id: b.dataset.notifDismiss }, primary: true }).catch(() => {
    });
    loadNotifications(true);
  });
  const firstPending = pending[0];
  if (firstPending && !notifVoiceAsked.has(firstPending.id)) {
    notifVoiceAsked.add(firstPending.id);
    const btn = [...el.querySelectorAll("[data-notif-allow]")].find((b) => b.dataset.notifAllow === firstPending.id);
    const dis = [...el.querySelectorAll("[data-notif-dismiss]")].find((b) => b.dataset.notifDismiss === firstPending.id);
    if (btn) voiceAllowForButton(btn, notifText(firstPending) + " " + t("voiceAllowHint"), () => {
      if (dis) dis.click();
    }, () => document.body.contains(btn) && !btn.disabled);
  }
}
$("#notifBtn").onclick = () => {
  const panel = $("#notifPanel");
  const open = panel.hidden;
  panel.hidden = !open;
  $("#notifBtn").setAttribute("aria-expanded", String(open));
  if (open) loadNotifications(true);
};
$("#notifClose").onclick = () => {
  $("#notifPanel").hidden = true;
  $("#notifBtn").setAttribute("aria-expanded", "false");
};
async function loadSetupState() {
  const card = $("#setupStateCard");
  if (!card) return;
  let d = null;
  try {
    d = await api("setup/status");
  } catch {
  }
  if (!d || !d.ok) {
    renderGmailConsentCard(null);
    card.hidden = true;
    const inote0 = $("#inviterNote");
    if (inote0) inote0.hidden = true;
    return;
  }
  renderGmailConsentCard(d);
  const bl = $("#setupBatchLine");
  if (bl) bl.textContent = d.batch ? t("batchLine", d.batch.models.count, d.batch.models.target, d.batch.servers.backups, d.batch.servers.cap) : "";
  const slEl = $("#setupStepsList");
  if (slEl) slEl.innerHTML = (Array.isArray(d.steps) ? d.steps : []).map(setupStepLabel).join("");
  const prEl = $("#setupProgressBox");
  if (prEl) prEl.innerHTML = setupProgressHtml(d.progress);
  const inote = $("#inviterNote");
  if (inote) {
    const on = d.keyTier === "inviter";
    inote.hidden = !on;
    if (on) $("#inviterNoteTxt").textContent = t("inviterModelsNote");
  }
  const state = String(d.state || "").toLowerCase();
  const title = $("#setupStateTitle"), sub = $("#setupStateSub"), retry = $("#setupRetryBtn");
  const show = (t2, s, canRetry, active) => {
    title.textContent = t2;
    sub.textContent = s || "";
    sub.hidden = !s;
    retry.hidden = !canRetry;
    card.hidden = false;
  };
  if (state === "done") return show(t("setupDone"), "");
  if (state === "failed" || state === "stopped") return show(t("setupFailed"), "", true);
  if (state === "stalled" || d.stalled) return show(t("setupStalled"), t("setupStalledSub"), true);
  if (state.startsWith("paused")) {
    const step = (d.steps || []).find((s) => s.state === "paused");
    const g = d.gmail ? String(d.gmail.state || "").toLowerCase() : "";
    const kind = step ? String(step.kind || step.pause || "").toLowerCase() : "";
    const emailKind = step && !["sms", "phone", "code", "signin", "captcha"].includes(kind);
    const sub2 = emailKind && (g === "no-mail-yet" || g === "ok") ? t("gmailWaitMail") : emailKind && (g === "error" || g === "no-link") ? t("gmailReadErr") : step ? step.note || "" : "";
    return show(emailKind ? t("setupHeroWaiting") : t("setupPaused"), sub2, false, true);
  }
  if (state === "running" || d.active) {
    const step = (d.steps || []).find((s) => s.state === "running");
    return show(t("setupRunning"), step ? step.note || "" : "", false, true);
  }
  card.hidden = true;
}
let gmailCardVoiceAsked = false;
function renderGmailConsentCard(d) {
  const card = $("#gmailConsentCard");
  if (!card) return;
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
  if (showCard && !gmailCardVoiceAsked) {
    gmailCardVoiceAsked = true;
    voiceAllowForButton($("#gmailConsentBtn"), t("gmailConsentLine") + " " + t("voiceAllowHint"), null, () => !card.hidden && !!document.querySelector("#gmailConsentBtn"));
  } else if (!showCard) gmailCardVoiceAsked = false;
}
$("#setupRetryBtn") && ($("#setupRetryBtn").onclick = () => startOneTapSetup());
$("#gmailConsentBtn") && ($("#gmailConsentBtn").onclick = () => connectLink("google"));
async function loadMemory() {
  const fEl = $("#memFacts"), nEl = $("#memNotes"), sEl = $("#memSummaries");
  if (!fEl || !nEl || !sEl) return;
  const st = $("#memStatus");
  if (st) st.textContent = "";
  let d;
  try {
    d = await api("memory");
  } catch {
    return;
  }
  if (!d || !d.ok) return;
  const esc2 = (s) => String(s != null ? s : "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const row = (kind, idx, field, title, text, source) => `
    <div class="mem-row" data-kind="${kind}" data-idx="${idx === null || idx === void 0 ? "" : idx}" data-field="${esc2(field || "")}">
      <div class="mem-main">${title ? `<b>${esc2(title)}</b>` : ""}<div class="mem-text">${esc2(text)}</div><div class="muted small mem-src">${esc2(source || "")}</div></div>
      <div class="mem-actions">
        <button type="button" class="btn secondary mem-edit">${t("memEdit")}</button>
        <button type="button" class="btn ghost mem-forget">${t("memForget")}</button>
      </div>
      <div class="mem-editor" hidden>
        <textarea class="mem-ta" rows="3" maxlength="700" aria-label="${t("memEdit")}">${esc2(text)}</textarea>
        <div class="mem-actions">
          <button type="button" class="btn primary mem-save">${t("memSave")}</button>
          <button type="button" class="btn ghost mem-cancel">${t("memCancel")}</button>
        </div>
      </div>
    </div>`;
  fEl.innerHTML = (d.facts || []).map((f) => row("fact", null, f.field, f.label, f.value, f.source)).join("");
  nEl.innerHTML = (d.notes || []).map((n) => row("note", n.idx, "", "", n.text, n.source)).join("");
  sEl.innerHTML = (d.summaries || []).map((n) => row("summary", n.idx, "", "", n.text, n.source)).join("");
  const empty = !(d.facts || []).length && !(d.notes || []).length && !(d.summaries || []).length;
  const emEl = $("#memEmpty");
  if (emEl) emEl.hidden = !empty;
  $$("#s-memory .mem-h").forEach((h) => {
    h.hidden = false;
  });
  const nh = $("#memNotesH"), sh = $("#memSummH"), fh = $("#memFactsH");
  if (fh) fh.hidden = !(d.facts || []).length;
  if (nh) nh.hidden = !(d.notes || []).length;
  if (sh) sh.hidden = !(d.summaries || []).length;
  fEl.hidden = !(d.facts || []).length;
  nEl.hidden = !(d.notes || []).length;
  sEl.hidden = !(d.summaries || []).length;
  $$("#s-memory .mem-row").forEach((el) => {
    const kind = el.dataset.kind, idx = el.dataset.idx === "" ? void 0 : Number(el.dataset.idx), field = el.dataset.field || void 0;
    const ed = el.querySelector(".mem-editor"), ta = el.querySelector(".mem-ta");
    el.querySelector(".mem-edit").onclick = () => {
      ed.hidden = false;
      ta.focus();
    };
    el.querySelector(".mem-cancel").onclick = () => {
      ed.hidden = true;
    };
    el.querySelector(".mem-save").onclick = async () => {
      const text = ta.value.trim();
      if (!text) return;
      const r = await api("memory/edit", { method: "POST", json: { kind, idx, field, text } }).catch(() => ({}));
      if (r.ok) {
        if (st) st.textContent = t("memSaved");
        loadMemory();
      }
    };
    el.querySelector(".mem-forget").onclick = async () => {
      const r = await api("memory/forget", { method: "POST", json: { kind, idx, field } }).catch(() => ({}));
      if (r.ok) {
        if (st) st.textContent = t("memForgot");
        loadMemory();
      }
    };
  });
}
async function loadPlan() {
  var _a2, _b2, _c2, _d2, _e2;
  if (!payBusy) {
    const ps = $("#payStatus");
    if (ps) ps.textContent = "";
  }
  try {
    const d = await api("plan");
    if (d.ok) {
      S.plan = d.plan;
      S.tok = d.tok || null;
      if (d.tok) store.set("tok", d.tok);
      const wkEl = $("#tokWeekly");
      if (wkEl) wkEl.textContent = d.tok ? fmtTok(d.tok.weekLeft || 0) : "\u2013";
      const pmEl = $("#tokPerm");
      if (pmEl) pmEl.textContent = d.tok ? fmtTok((_b2 = (_a2 = d.tok.permanent) != null ? _a2 : d.tok.pool) != null ? _b2 : 0) : "\u2013";
      const wb = $("#tokWeeklyBar");
      if (wb) {
        const wt = d.tok ? d.tok.week || ((_c2 = d.tok.weekly) == null ? void 0 : _c2.total) || 5e5 : 0;
        wb.style.width = (wt > 0 ? Math.max(2, Math.min(100, Math.round((d.tok.weekLeft || 0) / wt * 100))) : 0) + "%";
      }
      const pb = $("#tokPermBar");
      if (pb) {
        const pm = d.tok ? (_e2 = (_d2 = d.tok.permanent) != null ? _d2 : d.tok.pool) != null ? _e2 : 0 : 0;
        const dn = pm + (d.tok ? d.tok.weekLeft || 0 : 0);
        pb.style.width = (dn > 0 ? Math.max(pm > 0 ? 2 : 0, Math.min(100, Math.round(pm / dn * 100))) : 0) + "%";
      }
      const wsEl = $("#tokWeeklySub");
      if (wsEl) wsEl.textContent = t("weeklyResetT");
      $("#planNow").textContent = t("planNow", d.plan, d.tok ? (d.tok.weekLeft || 0) + (d.tok.pool || 0) : 0);
      showQuota();
      renderPlans(d);
      renderPay(d);
      if (!payBusy) {
        const ls = await api("pay/status?order=last").catch(() => ({}));
        const ps = $("#payStatus");
        if (ps && ls.ok && ls.status === "failed" && ls.ts && Date.now() - ls.ts < 7 * 864e5) ps.textContent = t("payFailed") + " " + payReasonLine(ls.reason);
      }
      loadReferral();
      if (cur === "profile") renderProfile();
    }
  } catch {
  }
}
async function loadReferral() {
  try {
    const d = await api("referral/me");
    if (d.ok) {
      $("#refCode").textContent = d.code;
      $("#refStatus").textContent = t("inviteStatus", d.invites, d.earned);
    }
  } catch {
  }
}
function renderPlans(d) {
  const el = $("#planList");
  if (!el || !d.plans) return;
  const entries = Object.entries(d.plans);
  const payOn = !!(d.pay && d.pay.configured);
  el.innerHTML = entries.map(([id, p]) => {
    const price = +p.price || 0;
    const free = id === "free" || !(price > 0);
    const grantTxt = free ? t("f0") : `${fmtTok(p.tokens)} ${t("permTokT")} \xB7 ${t("oneTimeT")}`;
    const priceTxt = price > 0 ? `\u20B9${price}` : "Free";
    const act = free ? "" : payOn ? `<button class="d-btn plan-buy" data-plan="${esc(id)}">${esc(t("buyT"))}</button>` : `<span class="muted small">${esc(t("payNotConnected"))}</span>`;
    return `<div class="plan-row"><div class="grow"><div class="d-name">${esc(p.name)}</div><div class="d-desc">${esc(grantTxt)}</div></div><b class="plan-price">${esc(priceTxt)}</b>${act}</div>`;
  }).join("") + (entries.some(([, p]) => p.voice !== false) ? `<p class="muted small plan-voice-note">\u2713 ${esc(t("voiceIncluded"))}</p>` : "");
  el.querySelectorAll(".plan-buy").forEach((b) => b.onclick = () => payBuy(b.dataset.plan));
}
let deferred = null;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferred = e;
  renderDownload();
});
window.addEventListener("appinstalled", () => {
  deferred = null;
  renderDownload();
});
function renderDownload() {
  const st = $("#dlStatus"), b = $("#installBtn");
  if (standalone()) {
    st.textContent = t("installed");
    b.hidden = true;
    return;
  }
  b.hidden = false;
  st.textContent = deferred ? t("canInstall") : t("cantPrompt");
}
$("#installBtn").onclick = async () => {
  if (deferred) {
    deferred.prompt();
    await deferred.userChoice.catch(() => {
    });
    deferred = null;
    renderDownload();
  } else sheet(isIOS ? `${t("ios1")}
${t("ios2")}
${t("ios3")}` : isAndroid ? `${t("and1")}
${t("and2")}` : `${t("pc1")}
${t("pc2")}`);
};
function renderAcct() {
  const a = S.acct, card = $("#acctCard");
  card.hidden = !a;
  if (!a) return;
  $("#acctInfo").textContent = `${a.name} \xB7 ${a.email}`;
  $("#phoneInfo").textContent = a.phone ? t("phoneOk", "+" + a.phone) : a.phone_pending ? t("phonePend", "+" + a.phone_pending) : t("phoneNone");
  $("#lpForm").hidden = !!a.phone;
  if (a.phone) $("#lvForm").hidden = true;
  if (!$("#lpPhone").value && a.phone_pending) $("#lpPhone").value = a.phone_pending.replace(/^91(?=\d{10}$)/, "");
}
async function acctCall(btn, path, json, onOk) {
  $("#acctErr").textContent = "";
  btn.disabled = true;
  try {
    const d = await api(path, { method: "POST", json });
    if (!d.ok) {
      $("#acctErr").textContent = d.error || t("netErr");
      if (S.vf) speak($("#acctErr").textContent);
      return;
    }
    await onOk(d);
  } catch (e) {
    if (e.message !== "login") $("#acctErr").textContent = e.message === "net" ? errTitle(e) : t("netErr");
  } finally {
    btn.disabled = false;
  }
}
$("#lpForm").onsubmit = (e) => {
  e.preventDefault();
  acctCall($("#lpBtn"), "account/phone", { phone: $("#lpPhone").value.replace(/[^\d+]/g, "") }, (d) => {
    if (d.status === "linked") return;
    $("#phoneInfo").textContent = t("pvSentTo", d.to);
    $("#lvForm").hidden = false;
    $("#lvCode").focus();
  });
};
$("#lvForm").onsubmit = (e) => {
  e.preventDefault();
  acctCall($("#lvBtn"), "account/phone/verify", { code: $("#lvCode").value }, (d) => {
    S.number = d.phone;
    S.acct = { ...S.acct, phone: d.phone, phone_pending: "" };
    store.set("number", S.number);
    store.set("acct", S.acct);
    $("#lvCode").value = "";
    applyLang();
    toast(t("phoneLinked"), true);
  });
};
$("#delOpen").onclick = () => {
  $("#delForm").hidden = !$("#delForm").hidden;
  if (!$("#delForm").hidden) $("#delPass").focus();
};
$("#delForm").onsubmit = (e) => {
  e.preventDefault();
  acctCall($("#delBtn"), "account/delete", { password: $("#delPass").value }, () => {
    $("#delPass").value = "";
    $("#delForm").hidden = true;
    toast(t("deleted"), true);
    logout(true);
  });
};
async function refreshMe() {
  var _a2, _b2;
  if (!S.admin) adminCheckState = "checking";
  try {
    const d = await api("me");
    if (d.ok) {
      S.number = d.number || "";
      S.acct = d.account || null;
      S.pubid = d.pubid || ((_a2 = d.account) == null ? void 0 : _a2.pubid) || "";
      store.set("pubid", S.pubid);
      S.waPhone = d.wa_phone || ((_b2 = d.account) == null ? void 0 : _b2.wa_phone) || "";
      store.set("waPhone", S.waPhone);
      S.admin = !!d.admin;
      adminCheckState = S.admin ? "yes" : "no";
      store.set("number", S.number);
      store.set("acct", S.acct);
      store.set("admin", S.admin);
      applyLang();
      applyAdmin();
      return S.admin;
    }
    adminCheckState = "error";
  } catch {
    if (adminCheckState !== "yes") adminCheckState = "error";
  }
  applyAdmin();
  return S.admin;
}
function applyAdmin() {
  const el = $("#drawerAdmin");
  if (el) el.hidden = !S.admin;
  const pk = $("#planAdminKeys");
  if (pk) pk.hidden = !S.admin;
  const locked = $("#adminLocked"), content = $("#adminContent"), msg = $("#adminLockedMsg");
  if (locked) locked.hidden = !!S.admin;
  if (content) content.hidden = !S.admin;
  if (msg && !S.admin) msg.textContent = adminCheckState === "checking" || adminCheckState === "unknown" ? t("adminChecking") : adminCheckState === "error" ? t("adminCheckFail") : t("adminLockedMsg", S.acct && S.acct.email || S.number || "");
}
async function enterAdmin() {
  applyAdmin();
  if (S.admin) {
    loadAdmin();
    return;
  }
  adminCheckState = "checking";
  applyAdmin();
  await refreshMe();
  if (cur !== "admin") return;
  applyAdmin();
  if (S.admin) loadAdmin();
}
$("#adminRecheck") && ($("#adminRecheck").onclick = () => enterAdmin());
async function loadAdmin() {
  if (!S.admin) return;
  const st = $("#adminStatus");
  const say = (m) => {
    if (st) st.textContent = m;
  };
  say("Loading\u2026");
  try {
    const [ov, us, od, jb] = await Promise.all([api("admin/overview").catch(() => null), api("admin/users").catch(() => null), api("admin/orders").catch(() => null), api("admin/jobs").catch(() => null)]);
    if (!ov || !ov.ok) {
      say("Admin data load avvaledhu.");
      return;
    }
    const row = (a, b) => `<div class="row"><span>${esc(a)}</span><span class="muted r">${esc(b)}</span></div>`;
    $("#adminStats").innerHTML = row("Users", ov.users.total) + row("Premium users", ov.users.premium) + row("Revenue (paid)", "\u20B9" + ov.revenue.total) + row("Paid orders", ov.revenue.paidOrders + " / " + ov.revenue.orders) + row("Jobs running", ov.jobs.running + " / " + ov.jobs.total);
    $("#adminPayState").textContent = `Razorpay: ${ov.payments.razorpay ? "connected \u2713" : "not connected"} \xB7 Cashfree backup: ${ov.payments.cashfree ? "connected \u2713" : "not connected"}`;
    $("#adminServer").innerHTML = row("Server", ov.server.ok ? "ok \u2713" : "down") + row("Time", ov.server.time);
    $("#adminConnects").innerHTML = (ov.connects || []).map((c) => row(c.name, c.connected ? "connected \u2713" : "not connected")).join("") || row("Connects", "\u2014");
    const users = us && us.ok ? us.users || [] : null;
    $("#adminUsers").innerHTML = users === null ? `<p class="muted small">Users load avvaledhu. Malli try cheyu.</p>` : users.length ? users.map((x) => `<div class="row"><span>${esc(x.name || x.email || x.phone || x.n)}<br><span class="muted small">${esc(x.email || "")} ${esc(x.phone || "")} \xB7 ID ${esc(x.pubid || "\u2014")} \xB7 ${esc(x.plan)} \xB7 tokens ${fmtTok(x.tokens.permanent)} perm / ${fmtTok(x.tokens.weekLeft)} week</span></span><span class="r"><input type="number" min="1" placeholder="tokens" aria-label="Credit tokens" style="width:90px"><button class="btn" data-credit="${esc(x.n)}">Credit</button></span></div>`).join("") : `<p class="muted small">Users leru.</p>`;
    $$("#adminUsers [data-credit]").forEach((b) => b.onclick = async () => {
      const inp = b.parentElement.querySelector("input");
      const amt = Math.floor(+inp.value || 0);
      if (!amt) {
        say("Tokens enter cheyu.");
        inp.focus();
        return;
      }
      b.disabled = true;
      const r = await api("admin/tokens/credit", { method: "POST", json: { user: b.dataset.credit, amount: amt } }).catch(() => ({}));
      say(r.ok ? `Credited ${fmtTok(amt)} tokens \u2713` : "Credit fail ayindhi.");
      if (r.ok) loadAdmin();
      else b.disabled = false;
    });
    const orders = od && od.ok ? od.orders || [] : null;
    $("#adminOrders").innerHTML = orders === null ? `<p class="muted small">Orders load avvaledhu. Malli try cheyu.</p>` : orders.length ? orders.slice(0, 30).map((o) => row(`\u20B9${o.amount} \xB7 ${o.plan} \xB7 ${o.provider}`, `${o.status}${o.reason ? " \u2014 " + o.reason : ""} \xB7 ${o.user}`)).join("") : `<p class="muted small">Orders levu.</p>`;
    const jobs = jb && jb.ok ? jb.jobs || [] : null;
    $("#adminJobs").innerHTML = jobs === null ? `<p class="muted small">Jobs load avvaledhu. Malli try cheyu.</p>` : jobs.length ? jobs.slice(0, 30).map((j) => row(j.brief || j.job, `${j.state} \xB7 ${j.user}`)).join("") : `<p class="muted small">Jobs levu.</p>`;
    const sp = await api("admin/selfprops").catch(() => null);
    const spEl = $("#adminSelfProps");
    if (spEl) {
      const props = sp && sp.ok ? sp.proposals || [] : null;
      spEl.innerHTML = props === null ? `<p class="muted small">Self-improvement load avvaledhu.</p>` : props.length ? props.slice(-20).reverse().map((pr) => `<div class="row"><span>${esc(pr.summary)}<br><span class="muted small">${esc(pr.kind)} \xB7 ${esc(pr.status)}</span></span>${pr.status === "pending-admin" ? `<span class="r"><button class="btn" data-selfprop-approve="${esc(pr.id)}">Approve</button><button class="btn secondary" data-selfprop-reject="${esc(pr.id)}">Reject</button></span>` : ""}</div>`).join("") : `<p class="muted small">Proposals levu.</p>`;
      spEl.querySelectorAll("[data-selfprop-approve]").forEach((b) => b.onclick = async () => {
        b.disabled = true;
        const r = await api("admin/selfprop/decide", { method: "POST", json: { id: b.dataset.selfpropApprove, approve: true } }).catch(() => ({}));
        say(r.ok ? "Approved \u2713 \u2014 fix queue lo pettanu." : "Approve fail ayindhi.");
        if (r.ok) loadAdmin();
        else b.disabled = false;
      });
      spEl.querySelectorAll("[data-selfprop-reject]").forEach((b) => b.onclick = async () => {
        b.disabled = true;
        const r = await api("admin/selfprop/decide", { method: "POST", json: { id: b.dataset.selfpropReject, approve: false } }).catch(() => ({}));
        say(r.ok ? "Rejected." : "Reject fail ayindhi.");
        if (r.ok) loadAdmin();
        else b.disabled = false;
      });
    }
    say(us && us.ok && od && od.ok && jb && jb.ok ? "" : "Konni admin sections load avvaledhu \u2014 malli try cheyu.");
  } catch {
    say("Admin data load avvaledhu.");
  }
}
$$("#setLang button").forEach((b) => b.onclick = () => {
  S.lang = b.dataset.v;
  store.set("lang", S.lang);
  applyLang();
  loadConnect();
  if (VA.r) vaListen(VA.state);
});
$$("#setTheme button").forEach((b) => b.onclick = () => {
  S.theme = b.dataset.v;
  store.set("theme", S.theme);
  applyTheme();
});
$("#setVoice").onchange = (e) => {
  S.voice = e.target.checked;
  store.set("voice", S.voice);
  const vt = $("#voiceRepliesToggle");
  if (vt) vt.checked = S.voice;
};
$("#voiceRepliesToggle") && ($("#voiceRepliesToggle").onchange = (e) => {
  S.voice = e.target.checked;
  store.set("voice", S.voice);
  $("#setVoice").checked = S.voice;
});
$("#setVF").onchange = (e) => {
  S.vf = e.target.checked;
  store.set("vf", S.vf);
  if (S.vf) {
    S.voice = true;
    store.set("voice", true);
    $("#setVoice").checked = true;
    speak(t("voiceFirst") + " on");
  }
};
$("#setLvMini").onchange = (e) => {
  S.lvMini = e.target.checked;
  store.set("lvMini", S.lvMini);
  applyLvMini();
  api("prefs", { method: "POST", json: { lvMini: S.lvMini } }).catch(() => {
  });
};
$("#setBlind").onchange = (e) => {
  S.blind = e.target.checked;
  store.set("blind", S.blind);
  applyBlind();
};
function applyBlind() {
  document.body.classList.toggle("blind", !!S.blind);
  if (S.blind) {
    S.vf = true;
    S.voice = true;
    store.set("vf", true);
    store.set("voice", true);
    $("#setVoice").checked = true;
    $("#setVF").checked = true;
    speak(t("blindHello"));
  }
}
$("#refCopy").onclick = async () => {
  const c = $("#refCode").textContent;
  if (!c) {
    toast(t("netErr"));
    return;
  }
  try {
    await navigator.clipboard.writeText(`https://divya-app.n8n00101.workers.dev/?ref=${c}`);
    toast(t("copy") + " \u2713");
  } catch {
    toast(c);
  }
};
$("#refRedeemBtn").onclick = async () => {
  const code = $("#refInput").value.trim().toUpperCase();
  if (!code) {
    $("#refStatus").textContent = t("netErr");
    return;
  }
  const d = await api("referral/redeem", { method: "POST", json: { code } }).catch(() => ({}));
  $("#refStatus").textContent = d.ok ? `\u2713 +${fmtTok(d.reward || 0)} tokens` : d.error || t("netErr");
  if (d.ok) loadPlan();
};
const PAY_PACKS = [["pack19", 19, 1e6], ["pack38", 38, 2e6], ["pack95", 95, 5e6], ["pack190", 190, 1e7]];
function renderPay(d) {
  const el = $("#payPacks");
  if (!el) return;
  const on = !!(d && d.pay && d.pay.configured);
  S.payOn = on;
  S.payMode = d && d.pay && d.pay.mode || "";
  const stEl = $("#payStateTxt");
  if (stEl) {
    stEl.textContent = on ? S.payMode === "test" ? t("payTestMode") : t("connectedP") : t("payNotConnected");
    stEl.className = "pill " + (on ? "ok" : "wait");
  }
  const noneEl = $("#payNoneTxt");
  if (noneEl) noneEl.textContent = on ? S.payMode === "test" ? t("payTestMode") : "UPI \xB7 Cards \xB7 Netbanking" : t("payNone");
  const addBtn = $("#payAddBtn");
  if (addBtn) addBtn.hidden = on;
  el.innerHTML = on ? PAY_PACKS.map(([id, amt, tok]) => `<div class="pay-pack-box"><div class="pp-price">\u20B9${amt}</div><div class="pp-tok">${fmtTok(tok)} tokens</div><button class="d-btn solid pay-pack" data-pack="${id}">${esc(t("buyT"))}</button></div>`).join("") : "";
  el.querySelectorAll(".pay-pack").forEach((b) => b.onclick = () => payBuy(b.dataset.pack));
}
let rzpSdkP = null;
function rzpSdk() {
  if (window.Razorpay) return Promise.resolve();
  if (!rzpSdkP) rzpSdkP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = res;
    s.onerror = rej;
    document.head.appendChild(s);
  });
  return rzpSdkP;
}
let cfSdkP = null;
function cfSdk() {
  if (window.Cashfree) return Promise.resolve();
  if (!cfSdkP) cfSdkP = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    s.onload = res;
    s.onerror = rej;
    document.head.appendChild(s);
  });
  return cfSdkP;
}
let payBusy = false;
function payReasonLine(reason) {
  const r = String(reason || "").toLowerCase();
  const te = S.lang !== "en";
  if (/timed out|timeout|could not complete it in time|drop/.test(r)) return te ? "UPI app lo time ki approve avvaledhu \u2014 bank side nundi fail ayindhi. Money cut avvaledhu." : "The UPI approval didn't finish in time \u2014 it failed at the bank side. No money was deducted.";
  if (/declined|bank|insufficient|limit/.test(r)) return te ? "Bank payment ni accept cheyyaledhu. Money cut avvaledhu." : "The bank didn't accept the payment. No money was deducted.";
  if (/cancel|user/.test(r)) return te ? "Payment complete avvakunda aagipoyindhi. Money cut avvaledhu." : "The payment stopped before completing. No money was deducted.";
  return te ? "Bank/UPI side nundi payment process avvaledhu. Money cut avvaledhu." : "The payment couldn't be processed at the bank/UPI side. No money was deducted.";
}
async function payBuy(item) {
  if (payBusy) return;
  payBusy = true;
  const st = $("#payStatus");
  const say = (m) => {
    if (st) st.textContent = m;
    if (S.vf) speak(m);
  };
  const btns = $$("#payPacks .pay-pack, #planList .plan-buy");
  btns.forEach((b) => b.disabled = true);
  try {
    if (S.payMode === "test") {
      say(t("payTestMode"));
      return;
    }
    say(t("payProcessing"));
    const d = await api("pay/order", { method: "POST", json: { item } }).catch(() => ({}));
    if (!d.ok || !d.razorpayOrderId && !d.paymentSessionId) {
      say(d.error === "pay_not_connected" ? t("payNotReady") : d.error === "pay_phone_needed" ? t("payPhoneNeeded") : t("netErr"));
      return;
    }
    let outcome = "closed", failErr = "";
    if (d.provider === "cashfree") {
      await cfSdk();
      const cf = window.Cashfree({ mode: d.cfMode === "sandbox" ? "sandbox" : "production" });
      const r = await cf.checkout({ paymentSessionId: d.paymentSessionId, redirectTarget: "_modal" }).catch(() => null);
      outcome = r && r.paymentDetails ? "paid" : "closed";
    } else {
      await rzpSdk();
      await new Promise((res) => {
        const rzp = new window.Razorpay({ key: d.keyId, amount: d.amountPaise, currency: "INR", order_id: d.razorpayOrderId, name: "Julie", config: { display: { blocks: { upi: { name: "Pay via UPI", instruments: [{ method: "upi" }] } }, sequence: ["block.upi", "card", "netbanking", "wallet"], preferences: { show_default_blocks: true } } }, handler: () => {
          outcome = "paid";
          res();
        }, modal: { ondismiss: () => res() } });
        rzp.on("payment.failed", (resp) => {
          const e = resp && resp.error;
          failErr = e ? String((e.code || "") + (e.description ? " \u2014 " + e.description : "")).slice(0, 200) : "";
          outcome = "failed";
          res();
        });
        rzp.open();
      });
    }
    const tries = outcome === "paid" ? 20 : outcome === "failed" ? 6 : 3;
    for (let i = 0; i < tries; i++) {
      const s = await api("pay/status?order=" + encodeURIComponent(d.orderId)).catch(() => ({}));
      if (s.ok && s.status === "paid") {
        say(t("paySuccess"));
        loadPlan();
        return;
      }
      if (s.ok && (s.status === "failed" || s.status === "expired")) {
        say(t("payFailed") + (s.reason || failErr ? " " + (s.reason ? payReasonLine(s.reason) : failErr) : ""));
        return;
      }
      if (outcome === "paid") say(t("payProcessing"));
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 2e3));
    }
    if (outcome === "paid") {
      say(t("payDone"));
      loadPlan();
      return;
    }
    say(outcome === "failed" ? t("payFailed") + (failErr ? " " + failErr : "") : t("payCancelled"));
  } catch {
    say(t("netErr"));
  } finally {
    payBusy = false;
    btns.forEach((b) => b.disabled = false);
  }
}
$("#payAddBtn").onclick = () => {
  var _a2;
  const st = $("#payStatus");
  if (S.payOn) {
    (_a2 = $("#payPacks")) == null ? void 0 : _a2.scrollIntoView({ block: "nearest" });
    if (st) st.textContent = t("payPickPack");
    return;
  }
  if (st) st.textContent = t("payNotReady");
  if (S.vf) speak(t("payNotReady"));
};
$("#payKeysSave") && ($("#payKeysSave").onclick = async () => {
  const st = $("#payKeysStatus"), btn = $("#payKeysSave"), prov = $("#payKeysProv").value, id = $("#payKeysId").value.trim(), sec = $("#payKeysSec").value.trim(), wh = $("#payKeysWh").value.trim();
  if (!id || !sec) {
    if (st) st.textContent = t("payKeysBad");
    return;
  }
  btn.disabled = true;
  if (st) st.textContent = "\u2026";
  const r = await api("pay/keys", { method: "POST", json: { provider: prov, id, secret: sec, webhookSecret: wh } }).catch(() => null);
  btn.disabled = false;
  if (r && r.ok) {
    $("#payKeysId").value = "";
    $("#payKeysSec").value = "";
    $("#payKeysWh").value = "";
    if (st) st.textContent = t("payKeysSaved");
    loadPlan();
    loadAdmin();
    return;
  }
  if (st) st.textContent = !r ? t("payKeysNet") : r.error === "admin_only" ? t("payKeysAdminOnly") : r.detail === "razorpay_pair_incomplete" ? t("payKeysIncomplete") : r.detail === "wrong_provider_id" ? t("payKeysBad") : t("payKeysBad");
});
$("#logout").onclick = () => logout(false);
$("#delDataBtn") && ($("#delDataBtn").onclick = () => sheet(t("delDataConfirm"), [{ label: t("cancel") }, { label: t("delData"), primary: true, fn: async () => {
  const d = await api("account/delete-data", { method: "POST", json: {} }).catch(() => ({}));
  if (d.ok) {
    toast(t("delDataDone"));
    logout(false);
  } else toast(d.error || t("netErr"));
} }]));
(_f = (_e = matchMedia("(prefers-color-scheme: dark)")).addEventListener) == null ? void 0 : _f.call(_e, "change", applyTheme);
function bubbleLog(who, text, buttons) {
  const el = $("#bubbleLog");
  if (!el) return;
  const d = document.createElement("div");
  d.className = who;
  d.textContent = (who === "me" ? "Nuvvu: " : "Julie: ") + text;
  el.appendChild(d);
  if (buttons && buttons.length) {
    const row = document.createElement("div");
    row.className = "act";
    buttons.forEach((b) => {
      const a = document.createElement(b.href ? "a" : "button");
      a.className = "act-btn" + (b.alt ? " alt" : "");
      a.textContent = b.label;
      if (b.href) {
        a.href = b.href;
        a.target = "_blank";
        a.rel = "noopener";
      } else if (b.fn) a.onclick = b.fn;
      row.appendChild(a);
    });
    el.appendChild(row);
  }
  el.scrollTop = el.scrollHeight;
}
function bubbleOpen() {
  const b = $("#bubble"), p = $("#bubblePanel");
  if (!b || !p) return;
  b.hidden = false;
  p.hidden = false;
  $("#bubbleText").focus();
}
function bubbleClose() {
  const p = $("#bubblePanel");
  if (p) p.hidden = true;
  syncBubble();
}
function syncBubble() {
  const b = $("#bubble");
  if (!b) return;
  const show = !$("#main").hidden && cur !== "chat";
  b.hidden = !show;
  if (!show) {
    const p = $("#bubblePanel");
    if (p) p.hidden = true;
  }
}
async function bubbleSend() {
  const inp = $("#bubbleText");
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";
  bubbleLog("me", text);
  try {
    const d = await assist(text);
    const reply = d.reply || d.error || "";
    const p = await runAction(d.action, true);
    bubbleLog("divya", reply + (p.say ? "\n" + p.say : ""), p.buttons);
    if (S.vf || S.blind) speak(reply + (p.say ? " " + p.say : ""));
  } catch {
    bubbleLog("divya", t("netErr"));
  }
}
$("#bubbleSend").onclick = bubbleSend;
$("#bubbleText").addEventListener("keydown", (e) => {
  if (e.key === "Enter") bubbleSend();
});
$("#bubbleClose").onclick = bubbleClose;
(function() {
  const box = $("#bubble"), btn = $("#bubbleBtn"), head = document.querySelector(".bubble-head");
  if (!box || !btn) return;
  function clampPos(x, y) {
    const w = box.offsetWidth || 56, h = box.offsetHeight || 56;
    const minX = 8, maxX = Math.max(minX, innerWidth - w - 8);
    const minY = 76, maxY = Math.max(minY, innerHeight - h - 140);
    return { x: Math.max(minX, Math.min(x, maxX)), y: Math.max(minY, Math.min(y, maxY)) };
  }
  function applyPos(x, y) {
    const p = clampPos(x, y);
    box.style.left = p.x + "px";
    box.style.top = p.y + "px";
    box.style.right = "auto";
    box.style.bottom = "auto";
    return p;
  }
  const saved = store.get("bubblePos", null);
  if (saved && isFinite(saved.x) && isFinite(saved.y) && saved.y >= 76) applyPos(saved.x, saved.y);
  else if (saved) store.del("bubblePos");
  const reClamp = () => {
    if (box.hidden) return;
    const r = box.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const p = clampPos(r.left, r.top);
    if (Math.round(r.left) !== p.x || Math.round(r.top) !== p.y) {
      applyPos(p.x, p.y);
      store.set("bubblePos", { x: p.x, y: p.y });
    }
  };
  addEventListener("resize", reClamp);
  addEventListener("orientationchange", () => setTimeout(reClamp, 300));
  const panel = $("#bubblePanel"), grip = $("#bubbleResize");
  function clampSize(w, h) {
    return { w: Math.max(260, Math.min(w, innerWidth - 16)), h: Math.max(280, Math.min(h, innerHeight - 156)) };
  }
  function applySize(w, h) {
    if (!panel) return;
    const s = clampSize(w, h);
    panel.style.width = s.w + "px";
    panel.style.height = s.h + "px";
    return s;
  }
  const savedSize = store.get("bubbleSize", null);
  if (savedSize && isFinite(savedSize.w) && isFinite(savedSize.h)) applySize(savedSize.w, savedSize.h);
  if (grip && panel) {
    let rz = null;
    grip.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const r = panel.getBoundingClientRect();
      rz = { x0: e.clientX, y0: e.clientY, w: r.width, h: r.height, pid: e.pointerId };
      try {
        grip.setPointerCapture(e.pointerId);
      } catch {
      }
    });
    grip.addEventListener("pointermove", (e) => {
      if (!rz || e.pointerId !== rz.pid) return;
      applySize(rz.w + (e.clientX - rz.x0), rz.h + (e.clientY - rz.y0));
      reClamp();
    });
    const rzEnd = (e) => {
      if (!rz || e.pointerId !== rz.pid) return;
      rz = null;
      const r = panel.getBoundingClientRect();
      store.set("bubbleSize", { w: Math.round(r.width), h: Math.round(r.height) });
      reClamp();
    };
    grip.addEventListener("pointerup", rzEnd);
    grip.addEventListener("pointercancel", rzEnd);
  }
  addEventListener("resize", () => {
    if (panel && !panel.hidden) {
      const r = panel.getBoundingClientRect();
      applySize(r.width, r.height);
      reClamp();
    }
  });
  setTimeout(reClamp, 400);
  setTimeout(reClamp, 1500);
  let drag = null, suppressClickUntil = 0;
  function onDown(e) {
    if (e.button !== void 0 && e.button !== 0) return;
    const r = box.getBoundingClientRect();
    drag = { x0: e.clientX, y0: e.clientY, left: r.left, top: r.top, moved: false, pid: e.pointerId };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
    }
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) > 7) {
      drag.moved = true;
      box.classList.add("dragging");
    }
    if (!drag.moved) return;
    const w = box.offsetWidth, h = box.offsetHeight;
    const minBottom = 140;
    let left = drag.left + dx, top = drag.top + dy;
    left = Math.max(8, Math.min(left, innerWidth - w - 8));
    top = Math.max(76, Math.min(top, innerHeight - h - minBottom));
    box.style.left = left + "px";
    box.style.top = top + "px";
    box.style.right = "auto";
    box.style.bottom = "auto";
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const wasDrag = drag.moved;
    drag = null;
    box.classList.remove("dragging");
    if (wasDrag) {
      const r = box.getBoundingClientRect();
      store.set("bubblePos", { x: Math.round(r.left), y: Math.round(r.top) });
      suppressClickUntil = Date.now() + 300;
    }
  }
  [btn, head].forEach((el) => {
    if (!el) return;
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
  });
  btn.addEventListener("click", () => {
    if (Date.now() < suppressClickUntil) return;
    bubbleOpen();
  });
})();
const captchaGuide = {
  pending: null,
  start(question, answer, onConfirm) {
    this.pending = { answer, onConfirm };
    const msg = `${t("capSolving")}${question ? " " + question : ""}${answer ? " Answer: " + answer + "." : ""} ${t("capNeedTap")}`;
    speak(msg);
    toast(msg);
    bubbleOpen();
    bubbleLog("divya", `${question} Answer: ${answer}. ${t("capNeedTap")}`);
    const log = $("#bubbleLog");
    const row = document.createElement("div");
    row.className = "cap-row";
    row.innerHTML = `<button class="btn primary" id="capYes">\u2713 Cheyu</button><button class="btn" id="capNo">Kadhu</button>`;
    log.appendChild(row);
    log.scrollTop = log.scrollHeight;
    $("#capYes").onclick = () => this.confirm();
    $("#capNo").onclick = () => this.decline();
    this.listenYesNo();
  },
  listenYesNo() {
    const SRc = typeof SR !== "undefined" && SR || window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SRc) return;
    try {
      const r = new SRc();
      r.lang = srLang();
      r.interimResults = false;
      r.maxAlternatives = 1;
      r.onresult = (e) => {
        const heard = (e.results[0][0].transcript || "").toLowerCase();
        if (/cheyu|avunu|yes|do it|sare/.test(heard)) this.confirm();
        else if (/kadhu|no|vadhu|aagu/.test(heard)) this.decline();
      };
      r.onerror = () => {
      };
      r.onend = () => {
      };
      r.start();
      setTimeout(() => {
        try {
          r.stop();
        } catch {
        }
      }, 12e3);
    } catch {
    }
  },
  confirm() {
    const p = this.pending;
    this.pending = null;
    if (p == null ? void 0 : p.onConfirm) p.onConfirm();
    speak(t("capDone"));
    toast(t("capDone"), true);
  },
  decline() {
    this.pending = null;
    speak(t("capNo"));
    toast(t("capNo"));
  }
};
function askVoice(question) {
  return new Promise((res) => {
    speak(question);
    const SRc = typeof SR !== "undefined" && SR || window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SRc) return res(null);
    try {
      const r = new SRc();
      r.lang = srLang();
      r.interimResults = false;
      let done = false;
      r.onresult = (e) => {
        if (!done) {
          done = true;
          res((e.results[0][0].transcript || "").trim() || null);
        }
      };
      r.onerror = () => {
        if (!done) {
          done = true;
          res(null);
        }
      };
      r.onend = () => {
        if (!done) {
          done = true;
          res(null);
        }
      };
      r.start();
      setTimeout(() => {
        try {
          r.stop();
        } catch {
        }
      }, 15e3);
    } catch {
      res(null);
    }
  });
}
async function blindSignup() {
  const steps = [
    { id: "suName", q: "Nee peru enti?", back: (v) => `Peru ${v}. Correct aa? "Avunu" ani cheppu.` },
    { id: "suEmail", q: "Email enti?", back: (v) => `Email ${v}. Correct aa? "Avunu" ani cheppu.` },
    { id: "suPhone", q: "WhatsApp number enti? 10 digits cheppu.", back: (v) => `Number ${v}. Correct aa? "Avunu" ani cheppu.` }
  ];
  for (const s of steps) {
    const v = await askVoice(s.q);
    if (!v) {
      speak("Vinaledu. Type cheyyi leda malli cheppu.");
      continue;
    }
    const ok = await askVoice(s.back(v));
    if (!/avunu|yes|correct|sare/.test((ok || "").toLowerCase())) {
      speak("Sare, malli cheppu.");
      continue;
    }
    const el = $("#" + s.id);
    if (el) el.value = s.id === "suPhone" ? v.replace(/\D/g, "").slice(-10) : v;
  }
  speak("Password ni voice lo cheppaku \u2014 pakkana unna vallaki vinipisthundhi. Password type cheyyi, tarvatha Create nokku. Nenu guide chestha.");
}
$("#suVoiceBtn").onclick = () => blindSignup();
async function refreshSession() {
  if (!S.token || Date.now() - (+store.get("sessRefreshAt", 0) || 0) < 864e5) return;
  try {
    const d = await api("session/refresh", { method: "POST", json: {}, primary: true });
    if (d && d.ok) store.set("sessRefreshAt", Date.now());
  } catch {
  }
}
function enter() {
  $("#login").hidden = true;
  $("#main").hidden = false;
  document.body.classList.remove("auth-open");
  setTimeout(() => {
    if (updPendingV && updPendingV !== APP_V) showUpdBanner(updPendingV);
  }, 0);
  $("#me").textContent = t("loggedIn", whoAmI());
  $("#drawerMe").textContent = whoAmI();
  renderAcct();
  applyAdmin();
  if (S.tok) showQuota();
  refreshMe();
  loadHistory();
  restoreOfflineQueue();
  schedule();
  cur = "";
  setTimeout(refreshSession, 4e3);
  route();
  setTimeout(() => $("#screen-title").focus({ preventScroll: true }), 50);
  if (S.wake && SR) vaStart();
  setTimeout(() => checkSetupPrompt(), 3e3);
}
if (location.pathname.endsWith("/setup") || new URLSearchParams(location.search).has("orcb")) {
  const c = new URLSearchParams(location.search).get("code");
  if (c) store.set("orcode", c);
  history.replaceState(null, "", BASE + "#/setup");
}
const gt = new URLSearchParams(location.search).get("gtoken");
if (gt) {
  S.token = gt;
  S.admin = false;
  adminCheckState = "unknown";
  store.set("token", gt);
  store.set("sessAt", Date.now());
  store.set("sessRefreshAt", Date.now());
  store.set("admin", false);
  history.replaceState(null, "", BASE + "#/home");
}
const connBack = new URLSearchParams(location.search).get("connected");
if (connBack) {
  history.replaceState(null, "", BASE + "#/chat");
  setTimeout(() => {
    toast("\u2713 " + connBack + " connect ayyindi");
    loadConnect().catch(() => {
    });
    if (S.token) pollSetup();
  }, 600);
}
applyTheme();
applyLang();
$("#setVoice").checked = S.voice;
{
  const vt = $("#voiceRepliesToggle");
  if (vt) vt.checked = S.voice;
}
$("#setVF").checked = S.vf;
$("#setBlind").checked = S.blind;
applyBlind();
applyLvMini();
$("#wakeToggle").checked = S.wake && !!SR;
$("#wakeToggle").disabled = !SR;
updateBtn();
setJob(null);
setVState("idle");
if (S.token || hasBackupSession()) enter();
else showLogin();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((r) => r.update().catch(() => {
})).catch(() => {
});
let updShown = false, updPendingV = "";
function updDismissedV() {
  try {
    return localStorage.getItem("updDismissedV") || "";
  } catch {
    return "";
  }
}
function showUpdBanner(v) {
  if (v === updDismissedV()) return;
  const same = updShown && updPendingV === v;
  updPendingV = v;
  const b = $("#updBanner");
  if (!b) return;
  if (authOpen()) {
    updShown = false;
    b.hidden = true;
    return;
  }
  if (same) return;
  updShown = true;
  $("#updText").textContent = t("updBanner", v);
  b.hidden = false;
}
function hideUpdBanner() {
  updShown = false;
  updPendingV = "";
  const b = $("#updBanner");
  if (b) b.hidden = true;
}
let updCheckedAt = 0;
async function checkUpdate(manual) {
  var _a2;
  if (!manual && Date.now() - updCheckedAt < 15 * 60 * 1e3) return;
  updCheckedAt = Date.now();
  try {
    const r = await fetch("sw.js", { cache: "no-store" });
    const m = (await r.text()).match(/const V = "([^"]+)"/);
    if (!m) {
      if (manual) toast(t("netErr"), true);
      return;
    }
    if (manual) {
      try {
        localStorage.removeItem("updDismissedV");
      } catch {
      }
    }
    if (m[1] === APP_V) {
      hideUpdBanner();
      try {
        localStorage.removeItem("updDismissedV");
      } catch {
      }
      if (manual) toast(t("updLatest"));
      return;
    }
    (_a2 = navigator.serviceWorker) == null ? void 0 : _a2.getRegistration().then((r2) => r2 == null ? void 0 : r2.update().catch(() => {
    }));
    if (m[1] !== updDismissedV()) showUpdBanner(m[1]);
  } catch {
    if (manual) toast(t("netErr"), true);
  }
}
$("#updRefreshBtn") && ($("#updRefreshBtn").onclick = async () => {
  var _a2;
  hideUpdBanner();
  try {
    const reg = await ((_a2 = navigator.serviceWorker) == null ? void 0 : _a2.getRegistration());
    await (reg == null ? void 0 : reg.update());
  } catch {
  }
  location.reload();
});
$("#updRow") && ($("#updRow").onclick = () => checkUpdate(true));
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    var _a2;
    if (!hadController) return;
    const key = "updReloaded:" + (updPendingV || APP_V);
    if (sessionStorage.getItem(key) === "1") return;
    if (busy || authOpen() || ((_a2 = $("#jobCard")) == null ? void 0 : _a2.hidden) === false) {
      updCheckedAt = 0;
      checkUpdate(false);
      return;
    }
    sessionStorage.setItem(key, "1");
    location.reload();
  });
}
checkUpdate(false);
setInterval(() => checkUpdate(false), 15 * 60 * 1e3);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkUpdate(false);
});
async function renderDm() {
  const box = $("#dmBox");
  if (!box) return;
  let d = null;
  try {
    d = await api("dm/state");
  } catch {
  }
  if (!d || !d.ok) {
    box.innerHTML = "";
    return;
  }
  const ruleRow = (r) => `<div class="row"><div class="prov"><div class="pt"><b>${esc(r.name)}</b><span class="muted small">${esc(r.type)}${r.keyword ? " \xB7 " + esc(r.keyword) : ""}${r.autoSend ? " \xB7 auto" : ""}</span><span class="muted small">${esc(r.template)}</span></div></div><button class="pill" data-dmdel="${esc(r.id)}">${esc(t("dmDiscard"))}</button></div>`;
  const qRow = (e) => `<div class="row"><div class="prov"><div class="pt"><b>@${esc(e.fromUsername || "")}</b><span class="muted small">${esc(e.state)}${e.state === "draft" ? " \xB7 " + esc(t("dmDraft")) : ""}</span><span class="muted small">${esc(e.text)}</span></div></div>${e.state !== "sent" ? `<button class="pill go" data-dmapprove="${esc(e.id)}">${esc(t("dmApprove"))}</button><button class="pill" data-dmdiscard="${esc(e.id)}">${esc(t("dmDiscard"))}</button>` : `<span class="pill ok">\u2713</span>`}</div>`;
  box.innerHTML = (d.messagingReady ? "" : `<div class="row"><span class="muted small">${esc(t("dmConnectStep"))}</span><button class="pill go" data-dmconnect="1">${esc(t("connect"))}</button></div>`) + (d.rateLimited ? `<div class="row"><span class="muted small">${esc(t("dmRate"))}</span></div>` : "") + `<div class="row"><label for="dmToggle"><span>${esc(t("dmOnOff"))}</span></label><input type="checkbox" id="dmToggle" class="switch" ${d.enabled ? "checked" : ""}></div><div class="row"><button class="pill go" data-dmcheck="1">${esc(t("dmCheck"))}</button></div><h4 class="surf-h">${esc(t("dmRules"))}</h4>` + (d.rules || []).map(ruleRow).join("") + `<div class="row"><div class="pt"><input id="dmName" type="text" placeholder="${esc(t("dmRuleName"))}"><select id="dmType"><option value="keyword">${esc(t("dmTypeKeyword"))}</option><option value="welcome">${esc(t("dmTypeWelcome"))}</option><option value="faq">${esc(t("dmTypeFaq"))}</option></select><input id="dmKeyword" type="text" placeholder="${esc(t("dmKeyword"))}"><textarea id="dmTemplate" rows="2" placeholder="${esc(t("dmTemplate"))}"></textarea><label class="muted small"><input type="checkbox" id="dmAuto"> ${esc(t("dmAutoSend"))}</label></div><button class="pill go" data-dmsave="1">${esc(t("dmSave"))}</button></div><h4 class="surf-h">${esc(t("dmQueue"))}</h4>` + ((d.queue || []).length ? d.queue.map(qRow).join("") : `<div class="row"><span class="muted small">${esc(t("dmEmpty"))}</span></div>`);
  const tg = $("#dmToggle");
  if (tg) tg.onchange = async () => {
    await api("dm/toggle", { method: "POST", json: { enabled: tg.checked } }).catch(() => {
    });
    renderDm();
  };
  $$("#dmBox [data-dmconnect]").forEach((b) => b.onclick = () => connectLink("instagram"));
  $$("#dmBox [data-dmcheck]").forEach((b) => b.onclick = async () => {
    await api("dm/check", { method: "POST", json: {} }).catch(() => {
    });
    renderDm();
  });
  $$("#dmBox [data-dmsave]").forEach((b) => b.onclick = async () => {
    const r = await api("dm/rules", { method: "POST", json: { name: $("#dmName").value, type: $("#dmType").value, keyword: $("#dmKeyword").value, template: $("#dmTemplate").value, autoSend: $("#dmAuto").checked } }).catch(() => null);
    if (r && !r.ok) toast(r.error || t("netErr"), true);
    renderDm();
  });
  $$("#dmBox [data-dmdel]").forEach((b) => b.onclick = async () => {
    await api("dm/rules/delete", { method: "POST", json: { id: b.dataset.dmdel } }).catch(() => {
    });
    renderDm();
  });
  $$("#dmBox [data-dmapprove]").forEach((b) => b.onclick = async () => {
    const r = await api("dm/approve", { method: "POST", json: { id: b.dataset.dmapprove } }).catch(() => null);
    if (r && !r.ok) toast(r.error === "connect" ? t("dmDraft") : r.error || t("netErr"), true);
    renderDm();
  });
  $$("#dmBox [data-dmdiscard]").forEach((b) => b.onclick = async () => {
    await api("dm/discard", { method: "POST", json: { id: b.dataset.dmdiscard } }).catch(() => {
    });
    renderDm();
  });
}
function divyaPlugin() {
  try {
    return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.DivyaPlugin || null;
  } catch {
    return null;
  }
}
async function refreshBubbleRow() {
  const sw = $("#setBubble"), sub = $("#bubbleSub");
  if (!sw || !sub) return;
  const p = divyaPlugin();
  if (!p) {
    sw.checked = false;
    sw.disabled = true;
    sub.textContent = t("bubbleNeedApp");
    return;
  }
  sw.disabled = false;
  try {
    const st = await p.getBubbleState();
    sw.checked = !!(st && st.bubbleEnabled && st.overlayGranted);
    sub.textContent = st && st.overlayGranted ? st.bubbleEnabled ? t("bubbleOn") : t("bubbleSub") : t("bubbleNeedPerm");
  } catch {
    sub.textContent = t("bubbleBridgeErr");
  }
}
async function bubbleToggle() {
  const sw = $("#setBubble");
  const p = divyaPlugin();
  if (!sw) return;
  if (!p || !p.getBubbleState || !p.requestOverlayPermission || !p.setBubbleEnabled) {
    sw.checked = false;
    toast(t("bubbleBridgeErr"));
    refreshBubbleRow();
    return;
  }
  try {
    if (sw.checked) {
      const st = await p.getBubbleState();
      if (!st || !st.overlayGranted) {
        try {
          localStorage.setItem("bubblePending", "1");
        } catch {
        }
        await p.requestOverlayPermission();
        sw.checked = false;
        toast(t("bubbleNeedPerm"));
        refreshBubbleRow();
        return;
      }
      const r = await p.setBubbleEnabled({ enabled: true });
      sw.checked = !!(r && r.enabled);
      toast(sw.checked ? t("bubbleOn") : t("bubbleNeedPerm"));
    } else {
      await p.setBubbleEnabled({ enabled: false });
      toast(t("bubbleOff"));
    }
  } catch {
    sw.checked = false;
  }
  refreshBubbleRow();
}
$("#setBubble") && ($("#setBubble").onchange = bubbleToggle);
async function refreshPhoneRow() {
  const sub = $("#phoneSub");
  if (!sub) return;
  const p = divyaPlugin();
  if (!p || !p.getPhoneControlState) {
    sub.textContent = t("phoneNeedApp");
    return;
  }
  try {
    const st = await p.getPhoneControlState();
    sub.textContent = st && st.accessibilityOn ? t("phoneOn") : t("phoneNeedAccess");
  } catch {
    sub.textContent = t("phoneSub");
  }
}
$("#phoneRow") && ($("#phoneRow").onclick = async () => {
  const p = divyaPlugin();
  if (!p || !p.openAccessibilitySettings) {
    toast(t("phoneNeedApp"));
    return;
  }
  try {
    await p.openAccessibilitySettings();
  } catch {
  }
});
refreshPhoneRow();
async function bubbleResumeCheck() {
  try {
    if (localStorage.getItem("bubblePending") !== "1") {
      refreshBubbleRow();
      return;
    }
    const p = divyaPlugin();
    if (!p) return;
    const st = await p.getBubbleState();
    if (st && st.overlayGranted) {
      localStorage.removeItem("bubblePending");
      await p.setBubbleEnabled({ enabled: true });
      toast(t("bubbleOn"));
    }
  } catch {
  }
  refreshBubbleRow();
  refreshPhoneRow();
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) bubbleResumeCheck();
});
window.addEventListener("focus", bubbleResumeCheck);
window.addEventListener("pageshow", bubbleResumeCheck);
refreshBubbleRow();
let __vvMax = 0;
function kbWatch() {
  const vv = window.visualViewport;
  if (!vv) return;
  __vvMax = Math.max(__vvMax, vv.height);
  const open = __vvMax - vv.height > 120;
  if (open !== document.body.classList.contains("kb-open")) {
    document.body.classList.toggle("kb-open", open);
    if (open && cur === "chat") setTimeout(scrollDown, 60);
  }
}
if (window.visualViewport) {
  visualViewport.addEventListener("resize", kbWatch);
  kbWatch();
}
(function introInit() {
  const el = document.getElementById("intro");
  if (!el) return;
  const done = () => {
    el.classList.add("done");
    setTimeout(() => el.remove(), 400);
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.remove();
    return;
  }
  try {
    if (localStorage.getItem("julieIntroSeen")) {
      el.remove();
      return;
    }
    localStorage.setItem("julieIntroSeen", "1");
  } catch {
  }
  el.addEventListener("click", done);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " " || e.key === "Escape") done();
  });
  setTimeout(done, 2800);
})();
let phoneBgWatch = 0, phoneBgStarted = false;
function phoneBgTryStart() {
  if (phoneBgStarted) return;
  const p = divyaPlugin();
  if (p && p.phoneControl) {
    phoneBgStarted = true;
    if (phoneBgWatch) {
      clearInterval(phoneBgWatch);
      phoneBgWatch = 0;
    }
    phonePollStart();
  }
}
function phoneBgWatchStart() {
  if (phoneBgWatch || phoneBgStarted) return;
  phoneBgTryStart();
  if (phoneBgStarted) return;
  let n = 0;
  phoneBgWatch = setInterval(() => {
    phoneBgTryStart();
    if (phoneBgStarted || ++n >= 30) {
      clearInterval(phoneBgWatch);
      phoneBgWatch = 0;
    }
  }, 2e3);
}
phoneBgWatchStart();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { phoneBgTryStart(); if (typeof phonePollKick === "function") phonePollKick(); }
});
window.addEventListener("focus", () => { phoneBgTryStart(); if (typeof phonePollKick === "function") phonePollKick(); });
