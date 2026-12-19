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
const st=s=>stages(s);
// plugin trailing vaddu cancels build/install/use (last mention wins)
for(const s of ["plugin setup cheyu plugin vaddu","plugin build cheyu plugin vaddu","plugin install cheyu plugin vaddu","plugin use cheyu plugin vaddu","transcribe plugin setup cheyu plugin vaddu","plugin setup cheyu app vaddu"]) ck(s,explicitChatIntent(s)===null);
// leading vaddu then positive wins
ck("plugin vaddu plugin setup cheyu",it("plugin vaddu plugin setup cheyu").plugin===true);
ck("app vaddu plugin setup cheyu",it("app vaddu plugin setup cheyu").plugin===true);
ck("plugin vaddu app build cheyu",it("plugin vaddu app build cheyu").kind==="app"&&!it("plugin vaddu app build cheyu").plugin);
// plugin refused, other stage survives
ck("app build cheyu plugin vaddu",it("app build cheyu plugin vaddu").kind==="app"&&!it("app build cheyu plugin vaddu").plugin);
ck("server setup cheyu plugin vaddu",it("server setup cheyu plugin vaddu").kind==="server");
ck("plugin setup cheyu server vaddu",it("plugin setup cheyu server vaddu").plugin===true);
ck("fullstack app build cheyu plugin vaddu",st("fullstack app build cheyu plugin vaddu")==="server,keys,supabase,frontend");
ck("fullstack plugin build cheyu plugin vaddu",st("fullstack plugin build cheyu plugin vaddu")==="server,keys,supabase");
// frontend/backend/database vaddu drops only that stage
ck("fullstack app build cheyu frontend vaddu",st("fullstack app build cheyu frontend vaddu")==="server,keys,supabase");
ck("fullstack app build cheyu backend vaddu",st("fullstack app build cheyu backend vaddu")==="server,keys,frontend");
ck("fullstack app build cheyu database vaddu",st("fullstack app build cheyu database vaddu")==="server,keys,frontend");
ck("backend setup cheyu frontend vaddu",it("backend setup cheyu frontend vaddu").kind==="supabase");
ck("frontend build cheyu backend vaddu",it("frontend build cheyu backend vaddu").kind==="app");
ck("keys setup cheyu frontend vaddu",it("keys setup cheyu frontend vaddu").kind==="keys");
ck("app build cheyu frontend vaddu",explicitChatIntent("app build cheyu frontend vaddu")===null);
ck("supabase setup cheyu backend vaddu",explicitChatIntent("supabase setup cheyu backend vaddu")===null);
ck("database vaddu backend setup cheyu",it("database vaddu backend setup cheyu").kind==="supabase");
ck("frontend vaddu app build cheyu",it("frontend vaddu app build cheyu").kind==="app");
ck("backend vaddu supabase setup cheyu",it("backend vaddu supabase setup cheyu").kind==="supabase");
console.log(`pluginneg ${pass}/${pass+fail} PASS`); process.exit(fail?1:0);
