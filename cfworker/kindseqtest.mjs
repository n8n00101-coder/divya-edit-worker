// Kind-sequence negation + same-kind last-mention (main tests dec19):
// "server app vaddu keys setup cheyu" staged server+keys (bare kind
// clause before the negated clause kept as a positive stage);
// "app build cheyu app vaddu" / "keys setup cheyu keys vaddu" still
// started (trailing vaddu ignored for app/keys, unlike server/
// supabase); "server vaddu server setup cheyu" returned null
// (leading vaddu killed the later positive, unlike app/keys).
// Extracts real functions from divya.js. Run: node kindseqtest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const WA = ["groq", "openrouter", "gemini", "cloudflare", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai", "elevenlabs", "stability", "jina", "kaggle", "pexels"];
const code = [
 grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/),
  `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)}; const SETUP_PROVIDERS={supabase:1,${WA.map(p => p + ":1").join(",")}}; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini','google ai studio':'gemini','hugging face':'huggingface'};`,
  grab(/const PLUGIN_STYLES = \{[^}]*\};/),
  grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
  grab(/function setupProviderInText\(text\) \{[\s\S]*?\n\}/),
  grab(/function pluginNameInText\(t\) \{[\s\S]*?\n\}/),
  grab(/const CHAT_CONSENT_SCOPE = \{[^}]*\};/),
  grab(/function scopedChatConsent\(kind, opts = \{\}\) \{[\s\S]*?\n\}/),
  grab(/function keysProvidersForIntent\(it\) \{[\s\S]*?\n\}/),
  grab(/function explicitChatIntent\(text\) \{[\s\S]*?\n\}/),
].join("\n");
const { explicitChatIntent } = new Function(code + "; return {explicitChatIntent}")();
let pass = 0, fail = 0;
const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n, JSON.stringify(explicitChatIntent(n))); } };
const it = s => explicitChatIntent(s) || {};
const stages = s => (it(s).stages || []).join(",");

// (a) kind sequence sharing one vaddu: BOTH kinds refused
ck("server app vaddu keys setup cheyu", it("server app vaddu keys setup cheyu").kind === "keys");
ck("app server vaddu keys setup cheyu", it("app server vaddu keys setup cheyu").kind === "keys");
ck("keys app vaddu server setup cheyu", it("keys app vaddu server setup cheyu").kind === "server");
ck("app keys vaddu server setup cheyu", it("app keys vaddu server setup cheyu").kind === "server");
ck("server keys vaddu app build cheyu", it("server keys vaddu app build cheyu").kind === "app");
ck("keys server vaddu app build cheyu", it("keys server vaddu app build cheyu").kind === "app");
ck("app supabase vaddu server setup cheyu", it("app supabase vaddu server setup cheyu").kind === "server");
ck("server supabase vaddu app build cheyu", it("server supabase vaddu app build cheyu").kind === "app");
ck("supabase app vaddu keys setup cheyu", it("supabase app vaddu keys setup cheyu").kind === "keys");
ck("server keys app vaddu supabase setup cheyu", it("server keys app vaddu supabase setup cheyu").kind === "supabase");
ck("server app kaadhu keys setup cheyu", it("server app kaadhu keys setup cheyu").kind === "keys");

// (b) trailing same-kind vaddu cancels (last mention wins, fail-closed)
ck("app build cheyu app vaddu", explicitChatIntent("app build cheyu app vaddu") === null);
ck("keys setup cheyu keys vaddu", explicitChatIntent("keys setup cheyu keys vaddu") === null);
ck("server setup cheyu server vaddu", explicitChatIntent("server setup cheyu server vaddu") === null);
ck("supabase setup cheyu supabase vaddu", explicitChatIntent("supabase setup cheyu supabase vaddu") === null);
ck("setup cheyu keys vaddu", explicitChatIntent("setup cheyu keys vaddu") === null);

// (c) leading vaddu then positive same kind: positive wins
ck("server vaddu server setup cheyu", it("server vaddu server setup cheyu").kind === "server");
ck("app vaddu app build cheyu", it("app vaddu app build cheyu").kind === "app");
ck("keys vaddu keys setup cheyu", it("keys vaddu keys setup cheyu").kind === "keys");
ck("supabase vaddu supabase setup cheyu", it("supabase vaddu supabase setup cheyu").kind === "supabase");

// (d) regressions: bare kinds before a POSITIVE clause stay stages
ck("server keys app build cheyu gemini vaddu", stages("server keys app build cheyu gemini vaddu") === "server,keys,frontend");
ck("app server setup cheyu supabase vaddu", stages("app server setup cheyu supabase vaddu") === "server,frontend");
ck("fullstack app build cheyu supabase vaddu", stages("fullstack app build cheyu supabase vaddu") === "server,keys,frontend");
ck("fullstack app build cheyu server vaddu", stages("fullstack app build cheyu server vaddu") === "keys,supabase,frontend");
ck("app vaddu server setup cheyu", it("app vaddu server setup cheyu").kind === "server");
ck("server vaddu app build cheyu", it("server vaddu app build cheyu").kind === "app");
ck("keys vaddu app build cheyu", it("keys vaddu app build cheyu").kind === "app");
ck("app build cheyu keys vaddu", it("app build cheyu keys vaddu").kind === "app");
ck("keys setup cheyu gemini vaddu", it("keys setup cheyu gemini vaddu").kind === "keys" && (it("keys setup cheyu gemini vaddu").exclude || []).includes("gemini"));
ck("server vaddu keys vaddu app build cheyu", it("server vaddu keys vaddu app build cheyu").kind === "app");

console.log(`kindseq ${pass}/${pass + fail} PASS`);
process.exit(fail ? 1 : 0);
