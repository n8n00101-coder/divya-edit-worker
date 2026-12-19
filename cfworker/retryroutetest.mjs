// App-test / status / retry / resume routing (main tests dec19):
// "app test/check cheyu" started a BUILD, "keys/server/supabase
// test cheyu" started creation/setup, negated retry/run-rest/skip
// still fired ("failed vi malli try cheyyaku", "migatha try
// cheyyaku", "groq skip cheyyaku"), "app test vaddu"/"status vaddu"
// fired provider-skip, "status vaddu/cheppaku" still answered
// status, "em ayindhi" never reached the status reporter (normTe
// maps ayindi->ayindhi, regex wanted ayindi), "setup status cheppu"
// armed setup, and "status cheppu server setup cheyu" / "setup
// cheyu status cheppu" killed the positive order.
// Extracts real functions from divya.js. Run: node retryroutetest.mjs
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
 fn("waSkipKind"), fn("waRunRestKind"),
].join("\n");
const F = new Function(code + "; return {explicitChatIntent, waStatusKind, waRetryKind, waSkipKind, waRunRestKind, waStateKind}")();
let pass = 0, fail = 0; const fails = [];
const ck = (n, c, got) => { if (c) pass++; else { fail++; fails.push(n + " got " + JSON.stringify(got)); } };
const ex = s => F.explicitChatIntent(s), kind = s => (ex(s) || {}).kind || null;
const rt = s => F.waRetryKind(s), st = s => F.waStatusKind(s), sk = s => F.waSkipKind(s), rr = s => F.waRunRestKind(s);

// retry positives (incl. last-mention + cross-kind survival)
for (const s of ["malli try cheyu","retry cheyu","failed vi malli try cheyu","setup malli try cheyu","keys retry cheyu","retry vaddu retry cheyu","groq vaddu failed vi malli try cheyu","retry cheyu server vaddu","malli try cheyu app vaddu"])
  ck("retry+ " + s, rt(s) === "retry", rt(s));
// retry negated: never arms
for (const s of ["failed vi malli try cheyyaku","failed vi malli try vaddu","failed vi malli try cheyaku","setup malli try vaddu","keys retry vaddu","retry cheyu retry vaddu","malli try cheyyaku","retry vaddu"])
  ck("retry- " + s, rt(s) === null, rt(s));
ck("retry vaddu server setup", rt("retry vaddu server setup cheyu") === null && kind("retry vaddu server setup cheyu") === "server", [rt("retry vaddu server setup cheyu"), ex("retry vaddu server setup cheyu")]);
ck("server setup retry vaddu", rt("server setup cheyu retry vaddu") === null && kind("server setup cheyu retry vaddu") === "server", [rt("server setup cheyu retry vaddu"), ex("server setup cheyu retry vaddu")]);

// run-the-rest positives / negated
for (const s of ["migatha try cheyu","vere models try cheyu","migatha try cheyu server vaddu"])
  ck("rest+ " + s, !!rr(s), rr(s));
ck("rest exclude groq", (rr("groq kakunda migatha try cheyu") || {}).exclude?.includes("groq"), rr("groq kakunda migatha try cheyu"));
for (const s of ["migatha try cheyyaku","migatha try vaddu","vere models try vaddu","vere models try cheyyaku"])
  ck("rest- " + s, rr(s) === null, rr(s));

// skip positives stay
ck("skip groq vaddu", (sk("groq vaddu") || {}).provider === "groq", sk("groq vaddu"));
ck("skip bare vaddu", !!sk("vaddu"), sk("vaddu"));
ck("skip provider vaddu", !!sk("provider vaddu"), sk("provider vaddu"));
ck("skip cheyu", !!sk("skip cheyu"), sk("skip cheyu"));
ck("skip groq skip cheyu", (sk("groq skip cheyu") || {}).provider === "groq", sk("groq skip cheyu"));
ck("skip next ki", !!sk("next ki vellu"), sk("next ki vellu"));
// skip negated / other-kind vaddu: never settles a provider
for (const s of ["groq skip cheyyaku","skip cheyyaku","skip vaddu","app test vaddu","status vaddu","retry vaddu","server vaddu","keys vaddu","video vaddu","app vaddu","status cheppu server vaddu","retry cheyu server vaddu"])
  ck("skip- " + s, sk(s) === null, sk(s));

// status positives (em ayindhi + setup status reach the reporter)
for (const s of ["status cheppu","em ayindhi","em ayindi","ayindha","app status cheppu","server status cheppu","status vaddu status cheppu","status cheppu server vaddu","entha percent complete ayindhi"])
  ck("status+ " + s, st(s) === "status", st(s));
// "setup status cheppu" is the setup STATE reporter's (waStateKind
// runs before waStatusKind in the WA flow) — truthful either way,
// never the setup allow ask.
ck("setup status state reporter", F.waStateKind("setup status cheppu") === "setup", F.waStateKind("setup status cheppu"));
// status negated: no status reply
for (const s of ["status vaddu","status cheppaku","app status vaddu","status cheppu status vaddu","em ayindhi status vaddu"])
  ck("status- " + s, st(s) === null, st(s));

// test/check is not build/setup/creation
for (const s of ["app test cheyu","app check cheyu","app malli test cheyu","app ni test cheyu","test cheyu app ni","keys test cheyu","keys check cheyu","server test cheyu","supabase check cheyu","app test cheyyaku"])
  ck("testonly " + s, ex(s) === null, ex(s));
ck("app test + server setup", kind("app test cheyu server setup cheyu") === "server", ex("app test cheyu server setup cheyu"));
ck("app build + test", kind("app build chesi test cheyu") === "app", ex("app build chesi test cheyu"));
ck("app build plain", kind("app build cheyu") === "app", ex("app build cheyu"));
ck("keys setup + check", kind("keys setup chesi check cheyu") === "keys", ex("keys setup chesi check cheyu"));

// status word must not kill a positive order; questions stay null
ck("status + server setup", kind("status cheppu server setup cheyu") === "server", ex("status cheppu server setup cheyu"));
ck("server setup + status", kind("server setup cheyu status cheppu") === "server", ex("server setup cheyu status cheppu"));
ck("server setup + status vaddu", kind("server setup cheyu status vaddu") === "server", ex("server setup cheyu status vaddu"));
ck("setup + status", kind("setup cheyu status cheppu") === "keys", ex("setup cheyu status cheppu"));
ck("app status ex null", ex("app status cheppu") === null, ex("app status cheppu"));
ck("setup status ex null", ex("setup status cheppu") === null, ex("setup status cheppu"));
ck("app build ela null", ex("app build ela cheyali") === null, ex("app build ela cheyali"));
ck("server setup status enti null", ex("server setup status enti") === null, ex("server setup status enti"));
ck("keys status kvq", kind("keys status cheppu") === "key-value-question", ex("keys status cheppu"));
ck("app test vaddu server setup", kind("app test vaddu server setup cheyu") === "server", ex("app test vaddu server setup cheyu"));

console.log(`retryroute ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
for (const x of fails) console.log("FAIL", x);
process.exit(fail ? 1 : 0);
