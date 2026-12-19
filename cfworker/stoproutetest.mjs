// Aapu/status during setup + app-chat parity (main tests dec19):
// probe confirmed — negated stop ("aapu vaddu / stop vaddu / cancel
// cheyyaku / aapaku") stopped EVERYTHING on WA and "server setup
// aapaku" started a fresh server order in app chat; a 7+ word
// kind-named stop was ignored; kind-named stop was unscoped (video
// cancelled for "server aapu", chain killed for "video/app aapu");
// app chat had no stop-chain/resume/retry/skip/status handlers at
// all (WA only); "setup status vaddu" still answered state.
// Extracts real functions. Run: node stoproutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const fn = n => grab(new RegExp(`(?:async )?function ${n}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
const WA = ["groq","openrouter","gemini","cloudflare","cohere","together","sambanova","fireworks","cerebras","nvidia","mistral","ai21","voyage","tavily","serper","exa","deepgram","assemblyai","elevenlabs","stability","jina","kaggle","pexels"];
const code = [
 `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)}; const SETUP_PROVIDERS={supabase:{name:"Supabase"},${WA.map(p=>p+":{name:'"+p+"'}").join(",")}}; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini','google ai studio':'gemini','hugging face':'huggingface'};`,
 "const signinRoutePlan = () => []; const captchaFallbackChain = () => [];",
 grab(/const PLUGIN_STYLES = \{[^}]*\};/), grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
 fn("setupProviderInText"), fn("pluginNameInText"),
 grab(/const CHAT_CONSENT_SCOPE = \{[^}]*\};/),
 fn("scopedChatConsent"), fn("keysProvidersForIntent"), fn("explicitChatIntent"),
 fn("taskSurfaceRoute"), fn("screenTaskOrder"),
 src.slice(src.indexOf("function uploadTargets"), src.indexOf("function topicQuery")),
 fn("isCreateOrder"), fn("isVoiceSaveIntent"),
 "const waOpenSendIntent = () => null; const rremIntent = () => null;",
 fn("ruleIntent"),
 grab(/const STOP_PROD_RX = [^;]+;/), fn("isNegatedStop"), fn("isStopIntent"), fn("isBareStop"), fn("waStopKind"),
 fn("normTe"), fn("isNoVideoEditOrder"), fn("hasNegatedOrder"),
 grab(/const SETUP_Q_RX = [^;]+;/), fn("isSetupQuestion"),
 fn("waStateKind"), grab(/const WA_CONN_SERVICES = [^;]+;/), fn("waConnKind"), fn("waCountKind"),
 fn("waStatusKind"), fn("waRetryKind"),
 grab(/const WA_PROVIDER_RX = [^;]+;/),
 fn("negAfterMention"), fn("waSkipKind"), fn("waRunRestKind"), fn("waResumeKind"), fn("waRepeatKind"),
 fn("parseRec"), fn("stopReply"),
 // stop executor stubs: video/agent/browse state via globalThis.__st
 "const cancelActiveJob=async()=>{ if(globalThis.__st.video){globalThis.__st.video=false; globalThis.__st.videoCancelled=true; return {job:'v1',delivered:false,refunded:false};} return null; };",
 "const browseJobFor=async()=>globalThis.__st.browse||null;",
 "const agentJobFor=async()=>globalThis.__st.agent||null;",
 "const setupJournal=async()=>{}; const putSetupDone=async()=>true;",
 fn("waStopBrowserJob"), fn("closeWholeTaskPend"), fn("wholeTaskAnswerKind"),
 grab(/const PEND_KINDS = \[[^\]]*\];/), grab(/const PEND_NEW_KINDS = \[[^\]]*\];/), fn("pendKindsInText"), fn("pendStagesInText"), fn("closeChatPend"),
 "const fullstackPlanSave=async(env,plan)=>plan;", fn("closeFullstackStage"), fn("pendLiveKinds"), fn("onlyCheyyakuStop"),
 fn("disarmSetupAsks"), fn("stopKindReply"), fn("negStopReply"),
].join("\n");
const F = new Function(code + "; return {explicitChatIntent,waRetryKind,waSkipKind,waResumeKind,waRepeatKind,isStopIntent,isBareStop,isNegatedStop,waStopKind,waStatusKind,waStateKind,stopKindReply,negStopReply}")();
let pass = 0, fail = 0; const fails = [];
const ck = (n, c, got) => { if (c) pass++; else { fail++; fails.push(n + " got " + JSON.stringify(got)); } };
const stp = s => F.isStopIntent(s), skind = s => F.waStopKind(s);

// negated stop never stops, never skips, never fresh-orders
for (const s of ["aapu vaddu","stop vaddu","cancel cheyyaku","stop cheyyaku","aapu cheyyaku","setup aapu vaddu","stop cheyoddu","aapaku","aapoddu","server setup aapaku","keys aapaku"]) {
  ck("negstop stop- " + s, stp(s) === false, stp(s));
  ck("negstop kind- " + s, skind(s) === null, skind(s));
  ck("negstop explicit- " + s, F.explicitChatIntent(s) === null, F.explicitChatIntent(s));
}
for (const s of ["aapu vaddu","stop vaddu"]) ck("negstop skip- " + s, F.waSkipKind(s) === null, F.waSkipKind(s));
// real stops still stop (incl. cheyyaku alone, long kind-named)
for (const s of ["aapu","stop","cheyyaku","video aapu","server setup aapu","please server setup pani motham ippude aapu","naa keys setup pani ippudu ventane aapeyyi please"])
  ck("stop+ " + s, stp(s) === true, stp(s));
// long non-stop / question / amendment do not stop
for (const s of ["music aapu","server setup ela aapali cheppu please naku","video lo music aapu cheyu please ippudu","reminder aapu"])
  ck("stop- " + s, stp(s) === false, stp(s));
// kind scoping
for (const [s,k] of [["aapu","any"],["anni aapu","all"],["motham aapu","all"],["video aapu","video"],["server setup aapu","setup"],["keys setup aapu","setup"],["supabase aapu","setup"],["groq aapu","setup"],["app build aapu","app"],["agent aapu","app"],["browse aapu","browse"],["server aapu video vaddu","setup"],["video aapu server vaddu","video"],["setup aapu","setup"]])
  ck("kind " + s, skind(s) === k, skind(s));
// status during setup + negated status
for (const s of ["status em ayindhi","server status enti","app status enti","supabase status","em ayindhi","setup em ayindhi"])
  ck("status+ " + s, F.waStatusKind(s) === "status", F.waStatusKind(s));
ck("setup status state", F.waStateKind("setup status enti") === "setup", F.waStateKind("setup status enti"));
for (const s of ["status vaddu","status cheppaku","setup status vaddu","keys status vaddu"]) {
  ck("status- " + s, F.waStatusKind(s) === null, F.waStatusKind(s));
  ck("state- " + s, F.waStateKind(s) === null, F.waStateKind(s));
}
// app parity kind functions (wiring asserted below)
ck("resume kind", F.waResumeKind("continue cheyu") === "resume", F.waResumeKind("continue cheyu"));
ck("retry kind", F.waRetryKind("failed vi malli try cheyu") === "retry", F.waRetryKind("failed vi malli try cheyu"));
ck("repeat kind", F.waRepeatKind("malli cheyu") === "repeat", F.waRepeatKind("malli cheyu"));
ck("skip kind", (F.waSkipKind("groq skip cheyu")||{}).provider === "groq", F.waSkipKind("groq skip cheyu"));
const exBody = src.slice(src.indexOf("async function explicitChatReply"), src.indexOf("async function explicitChatReply") + 20000);
for (const w of ["stopKindReply(env, u.n, raw, lang)", "waSkipCurrent(env, u.n, skp.provider)", "waResumeReply(env, u.n, lang)", "appRetryReply(env, u.n, lang)", "waJobStatusReply(env, u.n)", "negStopReply(env, u.n, lang)"])
  ck("app wiring " + w, exBody.includes(w), w);
ck("app wiring surface guard", exBody.includes('surface !== "wa"'), "guard");

// scoped executor over live state: chain + video + agent all running
const kv = () => { const m = new Map(); return { m, get: async k => m.has(k) ? m.get(k) : null, put: async (k,v) => m.set(k,v), delete: async k => m.delete(k) }; };
async function world() {
  const env = { KV: kv() };
  await env.KV.put("setupchain:u1", JSON.stringify({ providers:["groq","gemini"], done:[], failed:[], current:"j1" }));
  await env.KV.put("setupjob:j1", JSON.stringify({ job:"j1", provider:"groq", state:"running" }));
  globalThis.__st = { video:true, videoCancelled:false, agent:{ job:"a1", state:"running" }, browse:null };
  return env;
}
{
  const env = await world();
  const r = await F.stopKindReply(env, "u1", "server setup aapu", "te");
  ck("setup aapu stops chain", !(await env.KV.get("setupchain:u1")) && /setup stop/.test(r), r);
  ck("setup aapu keeps video+agent", globalThis.__st.video === true && globalThis.__st.agent.state === "running", globalThis.__st);
}
{
  const env = await world();
  const r = await F.stopKindReply(env, "u1", "video aapu", "te");
  ck("video aapu cancels video only", globalThis.__st.videoCancelled === true && !!(await env.KV.get("setupchain:u1")) && globalThis.__st.agent.state === "running", r);
}
{
  const env = await world();
  const r = await F.stopKindReply(env, "u1", "app build aapu", "te");
  ck("app aapu stops agent only", globalThis.__st.agent.state === "stopped" && !!(await env.KV.get("setupchain:u1")) && globalThis.__st.video === true, r);
}
{
  const env = await world();
  const r = await F.stopKindReply(env, "u1", "aapu", "te");
  ck("bare aapu stops all running", globalThis.__st.videoCancelled === true && !(await env.KV.get("setupchain:u1")) && globalThis.__st.agent.state === "stopped", r);
}
{
  const env = await world();
  const r = await F.stopKindReply(env, "u1", "browse aapu", "te");
  ck("browse aapu nothing else", /vere pani em aapaledhu/.test(r) && !!(await env.KV.get("setupchain:u1")) && globalThis.__st.video === true, r);
  const ack = await F.negStopReply(env, "u1", "te");
  ck("negstop ack live", /aapaledhu/.test(ack) && /continue/.test(ack), ack);
  ck("negstop executor null", (await F.stopKindReply(env, "u1", "aapu vaddu", "te")) === null, "not null");
  ck("lone vaddu fallthrough", (await F.stopKindReply(env, "u1", "vaddu", "te")) === null, "not null");
}
console.log(`stoproutetest: ${pass}/${pass+fail} PASS`);
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
