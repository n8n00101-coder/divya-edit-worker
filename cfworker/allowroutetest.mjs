// Allow/sare during setup parity + kind-specific status (main tests
// dec19): probe confirmed — multi-word affirmations ("ok allow
// cheyu", "sare cheyu", long forms) granted NOTHING on WA or app
// while the ask stayed armed; "always allow vaddu/cheyyaku" SET the
// standing grant and started setup; "allow cheyyaku" stopped
// everything and "allow vaddu" skipped the current provider; a
// kind-named allow fresh-started that kind while another ask was
// pending; app bare allow claimed "Allow saved / server running"
// for a keys chain and with nothing pending; "app build status"
// fresh-started a build, "keys status enti" got the key-value
// refusal, and video/server/supabase status answered whichever
// kind was running. Negated status was already correct.
// Extracts real functions. Run: node allowroutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const fn = n => grab(new RegExp(`(?:async )?function ${n}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
const WA = ["groq","openrouter","gemini","cloudflare","cohere","together","sambanova","fireworks","cerebras","nvidia","mistral","ai21","voyage","tavily","serper","exa","deepgram","assemblyai","elevenlabs","stability","jina","kaggle","pexels"];
const code = [
 `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)};`,
 grab(/const STOP_PROD_RX = [^;]+;/), fn("isNegatedStop"), fn("isStopIntent"), fn("waStopKind"),
 fn("normTe"), fn("isCreateOrder"), fn("isNoVideoEditOrder"), fn("hasNegatedOrder"),
 grab(/const WA_PROVIDER_RX = [^;]+;/), fn("negAfterMention"), fn("waSkipKind"),
 fn("parseRec"), grab(/const PENDING_ASK_FRESH_MS = [^;]+;/), fn("freshPendingAsk"),
 grab(/const WA_ALLOW_RX = [^;]+;/),
 fn("allowKindsInText"), fn("isAllowDecline"), fn("isAllowAffirmation"),
 grab(/const PEND_NEW_KINDS = \[[^\]]*\];/), fn("pendKindsInText"),
 fn("allowKindLabel"), fn("allowMismatchReply"), fn("kindStatusKind"),
 // status/allow executor stubs via globalThis.__st
 "const waStateReply=async(env,user,kind)=>'STATE:'+kind;",
 "const waSetupProgressLine=async()=>'CHAIN-PROGRESS';",
 "const agentJobFor=async()=>globalThis.__st.agent||null;",
 "const agentStatusLine=(j)=>'AGENT:'+j.state;",
 "const histList=async()=>globalThis.__st.hist||[];",
 "const fullstackPlanGet=async()=>globalThis.__st.plan||null;",
 "const supabaseWiring=async()=>globalThis.__st.wiring||null;",
 "const serversList=async()=>({servers:globalThis.__st.servers||[]});",
 "const waJobStatusReply=async()=>'GENERIC-STATUS';",
 fn("kindStatusReply"),
 "const waGrantSetup=async()=>{globalThis.__g=(globalThis.__g||0)+1;return 'GRANT'};",
 "const waSetAlwaysGrant=async()=>{globalThis.__a=(globalThis.__a||0)+1};",
 "const awaitingJobFor=async()=>null;",
 "const history=async()=>globalThis.__st.histMsgs||[];",
 fn("waAllowFlow"),
].join("\n");
const F = new Function(code + "; return {isAllowAffirmation,isAllowDecline,kindStatusKind,kindStatusReply,waAllowFlow,isStopIntent,waSkipKind}")();
let pass = 0, fail = 0; const fails = [];
const ck = (n, c, got) => { if (c) pass++; else { fail++; fails.push(n + " got " + JSON.stringify(got)); } };
const aff = s => F.isAllowAffirmation(s), dec = s => F.isAllowDecline(s);

// affirmations: bare, multi-word, long, kind-named
for (const s of ["allow","sare","ok","ok allow cheyu","allow cheyu","sare cheyu","sare allow cheyu","ok sare","avunu sare","sare start cheyu","sare allow chesthunna start cheyu","ok allow chesthunna","allow chestha","allow isthunna","naa allow undhi start cheyu","please allow cheyu start cheyu","always allow","always allow cheyu","cheyu","build cheyu","go head"])
  ck("aff+ " + s, !!aff(s), aff(s));
for (const [s,k] of [["server setup allow cheyu","server"],["keys allow cheyu","keys"],["api keys allow cheyu","keys"],["app build allow cheyu","app"],["supabase allow cheyu","supabase"],["video allow cheyu","video"],["setup allow cheyu","setup"],["groq allow cheyu","keys"]])
  ck("aff kind " + s, !!aff(s) && aff(s).kinds.includes(k), aff(s));
// negated allow never affirms; decline reader catches it
for (const s of ["allow vaddu","sare vaddu","allow cheyyaku","sare cheyyaku","allow ivvanu","always allow vaddu","always allow cheyyaku","allow kaadhu","server allow vaddu","keys allow vaddu","app allow cheyyaku"]) {
  ck("aff- " + s, aff(s) === null, aff(s));
  ck("dec+ " + s, !!dec(s), dec(s));
  ck("stop- " + s, F.isStopIntent(s) === false, F.isStopIntent(s));
  ck("skip- " + s, F.waSkipKind(s) === null, F.waSkipKind(s));
}
ck("dec always", dec("always allow vaddu").always === true, dec("always allow vaddu"));
// unrelated chat is not an affirmation
for (const s of ["sare video cheyu","ok naaku oka story cheppu","allow ante enti","sare ayindha","server setup cheyu","keys setup cheyu","ok status enti","video vaddu sare"])
  ck("aff- unrelated " + s, aff(s) === null, aff(s));
ck("dec- video vaddu sare", dec("video vaddu sare") === null, dec("video vaddu sare"));
// real stops still stop
for (const s of ["aapu","setup cheyyaku","server setup aapu"]) ck("stop+ " + s, F.isStopIntent(s) === true, F.isStopIntent(s));

// kind-specific status reader
for (const [s,k] of [["server status enti","server"],["keys status","keys"],["keys status enti","keys"],["app build status","app"],["app status enti","app"],["supabase status","supabase"],["video status","video"],["setup status enti","setup"],["server ayindha","server"],["app ayindha","app"],["supabase ayindha","supabase"],["video ayindha","video"],["keys ayindha","keys"]])
  ck("kstatus " + s, F.kindStatusKind(s) === k, F.kindStatusKind(s));
for (const s of ["server status vaddu","keys status vaddu","app status cheppaku","video status vaddu","supabase status vaddu","status enti","app build cheyu","server setup cheyu"])
  ck("kstatus- " + s, F.kindStatusKind(s) === null, F.kindStatusKind(s));

// WA allow flow over an armed keys ask
const kv = () => { const m = new Map(); return { m, get: async k => m.has(k) ? m.get(k) : null, put: async (k,v) => m.set(k,v), delete: async k => m.delete(k) }; };
async function armed(s) {
  const env = { KV: kv() };
  await env.KV.put("wasetupask:u1", JSON.stringify({ at: Date.now(), kind: "keys", scope: "keys", providers: null }));
  globalThis.__g = 0; globalThis.__a = 0; globalThis.__st = {};
  const r = await F.waAllowFlow(env, "u1", s);
  return { r, g: globalThis.__g, a: globalThis.__a, askLeft: !!(await env.KV.get("wasetupask:u1")) };
}
for (const s of ["allow","sare","ok allow cheyu","allow cheyu","sare cheyu","sare allow chesthunna start cheyu","keys allow cheyu","setup allow cheyu"]) {
  const x = await armed(s);
  ck("WA grant " + s, x.r === "GRANT" && x.g === 1 && x.a === 0, x);
}
{ const x = await armed("always allow"); ck("WA always grant", x.g === 1 && x.a === 1, x); }
for (const s of ["always allow vaddu","always allow cheyyaku","allow vaddu","sare vaddu","allow cheyyaku","allow ivvanu","vaddu","ledhu"]) {
  const x = await armed(s);
  ck("WA decline " + s, x.g === 0 && x.a === 0 && !x.askLeft && /start cheyyaledhu/.test(x.r || ""), x);
}
for (const s of ["server setup allow cheyu","app build allow cheyu","supabase allow cheyu","video allow cheyu"]) {
  const x = await armed(s);
  ck("WA mismatch " + s, x.g === 0 && x.askLeft && /start cheyyaledhu/.test(x.r || ""), x);
}
// no ask: allow-word honest, bare sare not hijacked, live chain status
async function noask(s, setup) {
  const env = { KV: kv() }; globalThis.__g = 0; globalThis.__st = {};
  if (setup) await setup(env);
  return F.waAllowFlow(env, "u1", s);
}
ck("WA noask allow", /pending Allow em ledhu/.test(await noask("allow") || ""), "allow");
ck("WA noask sare chat", (await noask("sare")) === null, "sare");
ck("WA noask sare chain", (await noask("sare", async e => e.KV.put("setupchain:u1", "{}"))) === "GENERIC-STATUS", "chain");

// kind status replies: asked kind only, other kind named as other
async function kstat(kind, setup) {
  const env = { KV: kv() }; globalThis.__st = {};
  if (setup) await setup(env);
  return F.kindStatusReply(env, "u1", kind, "te");
}
const chainEnv = async e => { await e.KV.put("setupchain:u1", JSON.stringify({ providers: ["groq"], done: [], failed: [], current: "j1" })); };
ck("video status over keys chain", /Video ippudu run avvatledhu/.test(await kstat("video", chainEnv)) && /keys setup/.test(await kstat("video", chainEnv)), await kstat("video", chainEnv));
ck("server status over keys chain", /Server setup ippudu run avvatledhu/.test(await kstat("server", chainEnv)), await kstat("server", chainEnv));
ck("app status over keys chain", /App build ippudu run avvatledhu/.test(await kstat("app", chainEnv)), await kstat("app", chainEnv));
ck("keys status chain", (await kstat("keys", chainEnv)) === "STATE:keys", "keys");
ck("video status running", /video inka tayaru/.test(await kstat("video", async e => { await e.KV.put("busy:u1", "1"); await e.KV.put("appjob:u1", JSON.stringify({ at: Date.now(), brief: "space" })); })), "video");
ck("app status agent", (await kstat("app", async e => { globalThis.__st.agent = { state: "running" }; })) === "AGENT:running", "agent");
ck("supabase status pending", /pending/.test(await kstat("supabase", async e => { await e.KV.put("chatpending:u1:supabase", "j9"); await e.KV.put("chatjob:j9", JSON.stringify({ state: "pending", blocker: "no_supabase_token" })); })), "sb");
ck("server status ready", /setup ayyi undhi/.test(await kstat("server", async e => { globalThis.__st.servers = [{ name: "julie-own-test" }]; })), "srv");
ck("app status intake plan", /Allow kosam wait/.test(await kstat("app", async e => { await e.KV.put("appintake:u1", JSON.stringify({ step: 3, at: Date.now() })); })), "intake");

// wiring: app parity + intake + WA always-decline revoke
const exBody = src.slice(src.indexOf("async function explicitChatReply"), src.indexOf("async function explicitChatReply") + 20000); // dec19 dlshare-test hook pushed kindStatusReply past 17000
for (const w of ["isAllowAffirmation(raw)", "isAllowDecline(raw)", "allowMismatchReply(\"keys\"", "allowMismatchReply(\"wholetask\"", "kindStatusKind(raw)", "kindStatusReply(env, u.n, ks, lang)", "pending Allow em ledhu", "waSetupProgressLine(env, u.n, chain)"])
  ck("app wiring " + w, exBody.includes(w), w);
const ihBody = src.slice(src.indexOf("async function appIntakeHandle"), src.indexOf("async function appIntakeStart"));
for (const w of ["kindStatusKind(raw)", "isAllowDecline(raw)", "isAllowAffirmation(raw)", "allowMismatchReply(\"app\""])
  ck("intake wiring " + w, ihBody.includes(w), w);
ck("WA always decline revoke", /always\\s\*allow\\s\*\(cancel\|revoke\|aapu\|stop\|off\|remove\|teesi\|tey\|vaddu/.test(src), "revoke");
console.log(`allowroutetest: ${pass}/${pass+fail} PASS`);
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
