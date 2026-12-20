// Supabase chat routing battery (main tests dec19): destructive
// supabase orders must never start SETUP, a refused stage is never
// re-added by the fullstack word, supabase-laaga is a reference not
// a stage, and backend/database setup alone reaches the Supabase
// stage. Extracts the real function from divya.js.
// Run: node supabaseroutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const code = [
 grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/),
  "const SETUP_PROVIDERS={supabase:1,gemini:1,groq:1}; const WA_SETUP_PROVIDERS=['groq','gemini']; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini'};",
  grab(/const PLUGIN_STYLES = \{[^}]*\};/),
  grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
  grab(/function setupProviderInText\(text\) \{[\s\S]*?\n\}/),
  grab(/function pluginNameInText\(t\) \{[\s\S]*?\n\}/),
  grab(/function explicitChatIntent\(text\) \{[\s\S]*?\n\}/),
].join("\n");
const { explicitChatIntent } = new Function(code + "; return {explicitChatIntent}")();
let pass = 0, fail = 0;
const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
const k = s => (explicitChatIntent(s) || {}).kind || null;
const stages = s => ((explicitChatIntent(s) || {}).stages || []).join(",");

// Destructive supabase orders start no setup
ck("delete null", k("supabase delete cheyu") === null);
ck("project delete null", k("supabase project delete cheyu") === null);
ck("disconnect null", k("supabase disconnect cheyu") === null);
ck("remove null", k("supabase remove cheyu") === null);
ck("data delete null", k("supabase lo data delete cheyu") === null);
ck("teeseyyi null", k("supabase teeseyyi") === null);
ck("delete cheyyaku null", k("supabase delete cheyyaku") === null);
ck("server + sb delete = server", k("server setup cheyu supabase delete cheyu") === "server");
ck("app + sb delete = app no sb", k("app build cheyu supabase delete cheyu") === "app" && explicitChatIntent("app build cheyu supabase delete cheyu").supabase === false);

// Refused stage never re-added
ck("fullstack sb vaddu", stages("fullstack app build cheyu supabase vaddu") === "server,keys,frontend");
ck("fullstack server vaddu", stages("fullstack app build cheyu server vaddu") === "keys,supabase,frontend");
ck("sb kaadhu server", k("supabase kaadhu server setup cheyu") === "server");
ck("app sb vaddu", explicitChatIntent("app build cheyu supabase vaddu").supabase === false);

// Reference, not a stage
ck("sb laaga app", k("supabase laaga app build cheyu") === "app" && explicitChatIntent("supabase laaga app build cheyu").supabase === false);

// Backend/database alone reaches Supabase stage
ck("backend setup", k("backend setup cheyu") === "supabase");
ck("database setup", k("database setup cheyu") === "supabase");
ck("backend cheyyaku null", k("backend setup cheyyaku") === null);
ck("app ki backend", stages("app ki backend kavali") === "supabase,frontend");

// Positive paths unchanged
ck("sb setup", k("supabase setup cheyu") === "supabase");
ck("sb connect", k("supabase connect cheyu") === "supabase");
ck("sb account create", k("supabase account create cheyu") === "supabase");
ck("sb table create", k("supabase lo table create cheyu") === "supabase");
ck("sb cheyyaku null", k("supabase setup cheyyaku") === null);
ck("sb cheyyaku app", k("supabase setup cheyyaku kaani app build cheyu") === "app");
ck("keys sb vaddu", k("keys setup cheyu supabase vaddu") === "keys");
ck("video sb logo null", k("video lo supabase logo pettu") === null);
ck("sb status null", k("supabase setup ayindha") === null);
// dec20 loop BO: backend/database delete + supabase ops are not setup
ck("database delete null", k("database delete cheyu") === null);
ck("backend delete null", k("backend delete cheyu") === null);
ck("sb pause null", k("supabase pause cheyu") === null);
ck("sb restart null", k("supabase restart cheyu") === null);
ck("sb password change null", k("supabase password change cheyu") === null);

console.log(`supabaseroute ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
process.exit(fail ? 1 : 0);
