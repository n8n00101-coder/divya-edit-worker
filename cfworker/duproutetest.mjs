// Duplicate/repeat order handling (main tests dec19): bare
// "malli cheyu / repeat cheyu / same malli" reached NO handler,
// "repeat vaddu / malli vaddu" settled the current provider (skip)
// and stopped everything, "malli setup cheyu" routed nowhere, and
// repeating a pending order (server/supabase/app/fullstack) created
// a second pending record + second mini task; repeating keys reset
// the live queue. Extracts real functions. Run: node duproutetest.mjs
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
 fn("scopedChatConsent"), fn("keysProvidersForIntent"), fn("isNegatedStop"), fn("explicitChatIntent"),
 fn("taskSurfaceRoute"), fn("screenTaskOrder"),
 src.slice(src.indexOf("function uploadTargets"), src.indexOf("function topicQuery")),
 fn("isCreateOrder"), fn("isVoiceSaveIntent"),
 "const waOpenSendIntent = () => null; const rremIntent = () => null;",
 fn("ruleIntent"),
 grab(/const STOP_PROD_RX = [^;]+;/), fn("isStopIntent"), fn("isBareStop"),
 fn("normTe"), fn("isNoVideoEditOrder"), fn("hasNegatedOrder"),
 grab(/const SETUP_Q_RX = [^;]+;/), fn("isSetupQuestion"),
 fn("waStateKind"), grab(/const WA_CONN_SERVICES = [^;]+;/), fn("waConnKind"), fn("waCountKind"),
 fn("waStatusKind"), fn("waRetryKind"),
 grab(/const WA_PROVIDER_RX = [^;]+;/),
 fn("negAfterMention"), fn("waSkipKind"), fn("waRunRestKind"), fn("waResumeKind"), fn("waRepeatKind"),
 fn("parseRec"),
 "let __id=0; const setupJobId=()=>'job'+(++__id);",
 fn("chatPendingJob"),
 fn("keysQueueGoal"),
 "let __adv=0; const keysQueueAdvance=async(env,n,q)=>{__adv++; return {queue:q,task:null,advanced:true};};",
 fn("keysQueueStart"),
 // repeatReply stubs: state injected per case via globalThis.__st
 "const waBrowserJobFor=async()=>globalThis.__st.found||null;",
 "const waContinueBrowserJob=async()=>{globalThis.__st.resumed=(globalThis.__st.resumed||0)+1; return 'Continue chesa';};",
 "const agentJobFor=async()=>globalThis.__st.agent||null;",
 fn("repeatReply"),
].join("\n");
const F = new Function(code + "; return {explicitChatIntent,waRetryKind,waSkipKind,waResumeKind,waRepeatKind,isStopIntent,chatPendingJob,keysQueueStart,repeatReply}")();
let pass = 0, fail = 0; const fails = [];
const ck = (n, c, got) => { if (c) pass++; else { fail++; fails.push(n + " got " + JSON.stringify(got)); } };
const ex = s => F.explicitChatIntent(s), kind = s => (ex(s) || {}).kind || null;
const rp = s => F.waRepeatKind(s), sk = s => F.waSkipKind(s), stp = s => F.isStopIntent(s);

// bare repeat reaches the handler
for (const s of ["malli cheyu","repeat cheyu","same malli cheyu","adhe pani malli cheyu","malli adhe cheyu","do it again","again cheyu","redo cheyu","same cheyu","adhe cheyu","same pani cheyu","restart cheyu","malli","repeat"])
  ck("repeat+ " + s, rp(s) === "repeat", rp(s));
// kind-named / video / retry / question / feature / negated: not bare repeat
for (const s of ["malli app build cheyu","app malli build cheyu","malli server setup cheyu","keys malli setup cheyu","supabase malli setup cheyu","groq malli setup cheyu","video malli cheyu","youtube upload malli cheyu","malli try cheyu","failed vi malli try cheyu","ela malli cheyali","malli cheyala","repeat feature kavali","malli cheyyaku","repeat vaddu","malli vaddu","repeat cheyyaku","app build cheyu","continue cheyu"])
  ck("repeat- " + s, rp(s) === null, rp(s));
// kind-named repeats keep explicit route (downstream dedupe answers)
for (const [s,k] of [["malli app build cheyu","app"],["app build malli cheyu","app"],["malli server setup cheyu","server"],["server setup malli cheyu","server"],["malli keys setup cheyu","keys"],["supabase malli setup cheyu","supabase"],["malli setup cheyu","keys"],["setup malli cheyu","keys"],["setup restart cheyu","keys"],["restart setup cheyu","keys"],["app build cheyu app build cheyu","app"],["server setup cheyu server setup cheyu","server"],["inkoka app build cheyu","app"],["backup server setup cheyu","server"]])
  ck("ex " + s, kind(s) === k, ex(s));
// negated repeat: no provider settle, vaddu-only is not stop-all
for (const s of ["repeat vaddu","malli vaddu","keys setup malli vaddu"])
  ck("skip- " + s, sk(s) === null, sk(s));
for (const s of ["repeat vaddu","malli vaddu","keys setup malli vaddu"])
  ck("stop- " + s, stp(s) === false, stp(s));
ck("setup keys vaddu null", ex("setup cheyu keys vaddu") === null, ex("setup cheyu keys vaddu"));
ck("malli setup keys vaddu null", ex("malli setup cheyu keys vaddu") === null, ex("malli setup cheyu keys vaddu"));
ck("skip groq vaddu stays", (sk("groq vaddu") || {}).provider === "groq", sk("groq vaddu"));
for (const s of ["aapu","stop","cheyyaku","malli cheyyaku"])
  ck("stop+ " + s, stp(s) === true, stp(s));

// chatPendingJob dedupe: same kind+request reuses, changed/done fresh
const kv = () => { const m = new Map(); return { m, get: async k => m.has(k) ? m.get(k) : null, put: async (k,v) => m.set(k,v), delete: async k => m.delete(k) }; };
{
  const env = { KV: kv() };
  const a = await F.chatPendingJob(env, "u1", "supabase", { request: "supabase setup cheyu", blocker: "no_supabase_token" });
  const b = await F.chatPendingJob(env, "u1", "supabase", { request: "Supabase  setup cheyu", blocker: "no_supabase_token" });
  ck("pending dup same id", b.id === a.id && b.duplicate === true, b);
  const c = await F.chatPendingJob(env, "u1", "supabase", { request: "supabase todo setup cheyu" });
  ck("pending changed fresh", c.id !== a.id && !c.duplicate, c);
  const d = await F.chatPendingJob(env, "u1", "server", { request: "supabase todo setup cheyu" });
  ck("pending other kind fresh", d.id !== c.id, d);
  // done record never blocks a genuine repeat
  const rec = JSON.parse(env.KV.m.get("chatjob:" + c.id)); rec.state = "done";
  env.KV.m.set("chatjob:" + c.id, JSON.stringify(rec));
  const e = await F.chatPendingJob(env, "u1", "supabase", { request: "supabase todo setup cheyu" });
  ck("pending done fresh", e.id !== c.id && !e.duplicate, e);
  // url dedupe (video-link-setup)
  const f1 = await F.chatPendingJob(env, "u1", "video-link-setup", { url: "https://instagram.com/reel/x", request: "setup cheyu" });
  const f2 = await F.chatPendingJob(env, "u1", "video-link-setup", { url: "https://instagram.com/reel/x", request: "indhulo setup cheyu" });
  ck("pending url dup", f2.id === f1.id && f2.duplicate === true, f2);
}
// keysQueueStart dedupe: live queue same set returns as-is, no reset
{
  const env = { KV: kv() };
  env.KV.m.set("keysqueue:u1", JSON.stringify({ providers: ["groq","gemini"], done: ["groq"], failed: {}, current: "gemini", currentTask: "pt9", at: Date.now() }));
  const r = await F.keysQueueStart(env, "u1", ["gemini","groq"]);
  ck("keysqueue dup", r.duplicate === true && r.task.id === "pt9" && r.queue.done.includes("groq"), r);
  const env2 = { KV: kv() };
  env2.KV.m.set("keysqueue:u1", JSON.stringify({ providers: ["groq"], done: ["groq"], failed: {}, current: null, finishedAt: Date.now(), at: Date.now() }));
  const r2 = await F.keysQueueStart(env2, "u1", ["groq"]);
  ck("keysqueue finished fresh advance", !r2.duplicate && r2.advanced === true, r2);
}
// repeatReply: paused resumes once, live = already-running no dup, none = honest ask
{
  const env = { KV: kv() };
  globalThis.__st = { found: { j: { state: "paused" } } };
  const r = await F.repeatReply(env, "u1", "te");
  ck("repeat paused resumes", r.resumed === true && globalThis.__st.resumed === 1, r);
  globalThis.__st = { found: { j: { state: "running" } } };
  const r2 = await F.repeatReply(env, "u1", "te");
  ck("repeat live already", r2.duplicate === true && /Already nadusthundhi/.test(r2.reply), r2);
  globalThis.__st = {};
  env.KV.m.set("chatpending:u1:server", "jobX");
  env.KV.m.set("chatjob:jobX", JSON.stringify({ id: "jobX", kind: "server", state: "pending", at: Date.now() }));
  const r3 = await F.repeatReply(env, "u1", "en");
  ck("repeat pending already en", r3.duplicate === true && /Already running/.test(r3.reply), r3);
  const env4 = { KV: kv() };
  globalThis.__st = {};
  const r4 = await F.repeatReply(env4, "u1", "te");
  ck("repeat none honest", r4.pending === false && /run avvatledhu/.test(r4.reply), r4);
}
console.log(`duproute ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
for (const x of fails) console.log("FAIL", x);
process.exit(fail ? 1 : 0);
