// Resume/continue chat routing (main tests dec19): typed
// "continue cheyu / resume cheyu" reached NO handler (paused job
// resumed only from the waproc:continue button; brain claimed),
// "app/keys/server/supabase continue cheyu" started a FRESH
// build/setup, "resume vaddu" fired provider-skip, and
// "continue cheyu server vaddu" / "groq vaddu" / "status vaddu"
// were isStopIntent=true so WA stopped everything first.
// Extracts real functions from divya.js. Run: node resumeroutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const fn = n => grab(new RegExp(`function ${n}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
const WA = ["groq","openrouter","gemini","cloudflare","cohere","together","sambanova","fireworks","cerebras","nvidia","mistral","ai21","voyage","tavily","serper","exa","deepgram","assemblyai","elevenlabs","stability","jina","kaggle","pexels"];
const code = [
 `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)}; const SETUP_PROVIDERS={supabase:1,${WA.map(p=>p+":1").join(",")}}; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini','google ai studio':'gemini','hugging face':'huggingface'};`,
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
 ...(src.includes("function negAfterMention") ? [fn("negAfterMention")] : []),
 fn("waSkipKind"), fn("waRunRestKind"), fn("waResumeKind"),
].join("\n");
const F = new Function(code + "; return {explicitChatIntent, waStatusKind, waRetryKind, waSkipKind, waRunRestKind, waStateKind, isStopIntent, isBareStop, waResumeKind}")();
let pass = 0, fail = 0; const fails = [];
const ck = (n, c, got) => { if (c) pass++; else { fail++; fails.push(n + " got " + JSON.stringify(got)); } };
const ex = s => F.explicitChatIntent(s), kind = s => (ex(s) || {}).kind || null;
const rs = s => F.waResumeKind(s), sk = s => F.waSkipKind(s), stp = s => F.isStopIntent(s);

// resume positives: typed continue reaches the handler
for (const s of ["continue cheyu","resume cheyu","aapina pani continue cheyu","setup continue cheyu","keys setup continue cheyu","server setup continue cheyu","app continue cheyu","supabase continue cheyu","groq continue cheyu","paused job resume cheyu","aagipoina pani malli start cheyu","continue","resume","continue vaddu continue cheyu","continue cheyu server vaddu","server vaddu continue cheyu","continue cheyu status cheppu"])
  ck("resume+ " + s, rs(s) === "resume", rs(s));
// resume negated / question / video: never fires
for (const s of ["continue cheyyaku","resume vaddu","continue vaddu","resume cheyaku","continue cheyu continue vaddu","ela continue cheyali","continue cheyala","video continue cheyu","youtube upload continue cheyu","continue feature kavali"])
  ck("resume- " + s, rs(s) === null, rs(s));
// continue is not a fresh build/setup/creation
for (const s of ["app continue cheyu","app build continue cheyu","keys setup continue cheyu","server setup continue cheyu","supabase continue cheyu","setup continue cheyu","continue cheyu","groq continue cheyu"])
  ck("exnull " + s, ex(s) === null, ex(s));
// a real remaining order still routes
ck("continue + server setup", kind("continue cheyu server setup cheyu") === "server", ex("continue cheyu server setup cheyu"));
ck("server setup + continue", kind("server setup cheyu continue cheyu") === "server", ex("server setup cheyu continue cheyu"));
ck("app build + continue", kind("app build cheyu continue cheyu") === "app", ex("app build cheyu continue cheyu"));
ck("continue button app build", kind("continue button unna app build cheyu") === "app", ex("continue button unna app build cheyu"));
// negated resume never settles a provider
for (const s of ["resume vaddu","continue vaddu","continue vaddu continue cheyu"])
  ck("skip- " + s, sk(s) === null, sk(s));
ck("skip groq vaddu stays", (sk("groq vaddu") || {}).provider === "groq", sk("groq vaddu"));
// control vaddu is not a stop-everything
for (const s of ["resume vaddu","continue vaddu","retry vaddu","status vaddu","groq vaddu","continue cheyu server vaddu","server vaddu continue cheyu","status cheppu server vaddu","retry cheyu server vaddu"])
  ck("stop- " + s, stp(s) === false, stp(s));
// real stops still stop
for (const s of ["aapu","video aapu","stop","cheyyaku","setup aapu","continue cheyu aapu"])
  ck("stop+ " + s, stp(s) === true, stp(s));
console.log(`resumeroute ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
for (const x of fails) console.log("FAIL", x);
process.exit(fail ? 1 : 0);
