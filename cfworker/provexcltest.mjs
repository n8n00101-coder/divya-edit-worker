// Provider exclusion in keys orders (main tests dec19): "keys setup
// cheyu gemini vaddu" used to drop the negation and queue EVERY
// provider including gemini; "gemini groq vaddu" selected gemini;
// "supabase account vaddu gemini kavali" routed supabase. Now
// explicitChatIntent carries exclude:[...] and the caller queues
// WA_SETUP_PROVIDERS minus excluded (consent + chatsetupask carry
// the same filtered list). Extracts real functions from divya.js.
// Run: node provexcltest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const WA = ["groq", "openrouter", "gemini", "cloudflare", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai", "elevenlabs", "stability", "jina", "kaggle", "pexels"];
const code = [
  `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)}; const SETUP_PROVIDERS={supabase:1,${WA.map(p => p + ":1").join(",")}}; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini','google ai studio':'gemini','hugging face':'huggingface'};`,
  grab(/const PLUGIN_STYLES = \{[^}]*\};/),
  grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
  grab(/function setupProviderInText\(text\) \{[\s\S]*?\n\}/),
  grab(/function pluginNameInText\(t\) \{[\s\S]*?\n\}/),
  grab(/const CHAT_CONSENT_SCOPE = \{[^}]*\};/),
  grab(/function scopedChatConsent\(kind, opts = \{\}\) \{[\s\S]*?\n\}/),
  grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/),
  grab(/function keysProvidersForIntent\(it\) \{[\s\S]*?\n\}/),
  grab(/function explicitChatIntent\(text\) \{[\s\S]*?\n\}/),
].join("\n");
const { explicitChatIntent, keysProvidersForIntent, scopedChatConsent } =
  new Function(code + "; return {explicitChatIntent, keysProvidersForIntent, scopedChatConsent}")();
let pass = 0, fail = 0;
const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n, JSON.stringify(explicitChatIntent(n))); } };
const it = s => explicitChatIntent(s) || {};
const ex = s => it(s).exclude || null;
const has = (s, ...ps) => { const e = ex(s); return Array.isArray(e) && ps.every(p => e.includes(p)); };
const queue = s => keysProvidersForIntent(explicitChatIntent(s));

// (a) generic keys order + negated provider: exclusion carried, queue filtered
for (const [s, p] of [
  ["keys setup cheyu gemini vaddu", "gemini"],
  ["keys setup cheyu gemini kaadhu", "gemini"],
  ["anni keys setup cheyu groq vaddu", "groq"],
  ["keys kavali gemini vaddu", "gemini"],
  ["gemini vaddu keys setup cheyu", "gemini"],
  ["keys setup cheyu supabase vaddu", "supabase"],
  ["keys setup cheyu ai studio vaddu", "gemini"],
  ["keys setup cheyu openrouter vaddu", "openrouter"],
  ["keys setup cheyu cohere vaddu", "cohere"],
  ["keys setup cheyu cloudflare vaddu", "cloudflare"],
]) {
  ck(s, it(s).kind === "keys" && it(s).provider === null && has(s, p));
  const q = queue(s);
  ck(s + " queue", Array.isArray(q) && !q.includes(p) && !q.includes("cloudflare") && q.length === WA.length - 1 - (p === "cloudflare" || p === "supabase" ? 0 : 1));
}
ck("two exclusions", it("keys setup cheyu gemini vaddu groq vaddu").kind === "keys" && has("keys setup cheyu gemini vaddu groq vaddu", "gemini", "groq")
  && !queue("keys setup cheyu gemini vaddu groq vaddu").includes("gemini") && !queue("keys setup cheyu gemini vaddu groq vaddu").includes("groq"));
ck("provider sequence vaddu", it("keys setup cheyu gemini groq vaddu").kind === "keys" && it("keys setup cheyu gemini groq vaddu").provider === null
  && has("keys setup cheyu gemini groq vaddu", "gemini", "groq"));
ck("three provider sequence vaddu", has("keys setup cheyu gemini groq cohere vaddu", "gemini", "groq", "cohere")
  && it("keys setup cheyu gemini groq cohere vaddu").provider === null);
ck("sequence vaddu first", it("gemini groq vaddu keys setup cheyu").kind === "keys" && has("gemini groq vaddu keys setup cheyu", "gemini", "groq"));

// (b) negated supabase-account never wins over positive provider
ck("supabase account vaddu gemini kavali", it("supabase account vaddu gemini kavali").kind === "keys" && it("supabase account vaddu gemini kavali").provider === "gemini");
ck("supabase vaddu gemini kavali", it("supabase vaddu gemini kavali").kind === "keys" && it("supabase vaddu gemini kavali").provider === "gemini");
ck("openrouter account vaddu groq setup", it("openrouter account vaddu groq setup cheyu").provider === "groq" && has("openrouter account vaddu groq setup cheyu", "openrouter"));

// (c) regressions: already-correct routes unchanged
ck("gemini vaddu groq setup", it("gemini vaddu groq setup cheyu").kind === "keys" && it("gemini vaddu groq setup cheyu").provider === "groq" && has("gemini vaddu groq setup cheyu", "gemini"));
ck("groq setup gemini vaddu", it("groq setup cheyu gemini vaddu").provider === "groq" && JSON.stringify(queue("groq setup cheyu gemini vaddu")) === '["groq"]');
ck("gemini setup cheyyaku null", explicitChatIntent("gemini setup cheyyaku") === null);
ck("keys setup cheyu generic", it("keys setup cheyu").kind === "keys" && it("keys setup cheyu").provider === null && ex("keys setup cheyu").length === 0 && queue("keys setup cheyu") === null);
ck("app build gemini vaddu app", it("app build cheyu gemini vaddu").kind === "app" && has("app build cheyu gemini vaddu", "gemini"));
ck("gemini vaddu lone null", explicitChatIntent("gemini vaddu") === null);
ck("both vaddu null", explicitChatIntent("gemini vaddu groq vaddu") === null);
ck("last mention wins", it("gemini vaddu gemini kavali").provider === "gemini" && !has("gemini vaddu gemini kavali", "gemini"));
ck("kaani positive survives", it("keys setup cheyu gemini vaddu kaani groq kavali").provider === "groq" && has("keys setup cheyu gemini vaddu kaani groq kavali", "gemini"));

// (d) fullstack carries exclusion for its keys stage
ck("fullstack exclude", it("fullstack app build cheyu gemini vaddu").kind === "fullstack" && has("fullstack app build cheyu gemini vaddu", "gemini"));
ck("combined exclude", it("server keys supabase app build cheyu groq vaddu").kind === "fullstack" && has("server keys supabase app build cheyu groq vaddu", "groq"));

// (e) every queueable provider refused -> nothing starts (never "all")
const allVaddu = "keys setup cheyu " + WA.filter(p => p !== "cloudflare").map(p => p + " vaddu").join(" ");
ck("all excluded null", explicitChatIntent(allVaddu) === null);

// (f) consent providers are the filtered list; caller/pending wiring in source
const provs = queue("keys setup cheyu gemini vaddu");
const consent = scopedChatConsent("keys", { providers: provs });
ck("consent filtered", Array.isArray(consent.providers) && !consent.providers.includes("gemini") && consent.providers.length === provs.length);
ck("caller uses keysProvidersForIntent", /const providers = keysProvidersForIntent\(it\);/.test(src));
ck("chatsetupask carries providers", /chatsetupask:\$\{u\.n\}`[\s\S]{0,160}providers: providers \|\| null, needsEmail: true/.test(src));
ck("fullstack plan carries excludeProviders", /excludeProviders: it\.exclude \|\| \[\]/.test(src) && /plan\.excludeProviders/.test(src));
ck("empty explicit list fail-closed", /Array\.isArray\(providers\) && !providers\.length/.test(src));

// (g) one-provider target (Ajju 2026-12-20 19:18 okkoatiga):
// "vere provider vaddu" with a named provider = that provider ONLY,
// never a keys refusal (live backup-4 order fell to brain-unavailable).
const groqOne = "Groq okkate target. Nuvve Groq account create chesi, API key create chesi, seal chesi, verify chesi naa keys lo add cheyu. Vere provider vaddu.";
ck("groq one target", it(groqOne).kind === "keys" && it(groqOne).provider === "groq" && JSON.stringify(queue(groqOne)) === '["groq"]');
ck("gemini one target", it("gemini okkate target, account create chesi key add cheyu, vere provider vaddu").provider === "gemini");
ck("no other provider", it("groq account create chesi api key add cheyu, no other provider").provider === "groq");
ck("generic vere vaddu unchanged", explicitChatIntent("vere provider vaddu") === null);

console.log(`provexcl ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
if (fail) process.exit(1);
