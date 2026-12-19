// App/keys delete chat routing battery (main tests dec19):
// destructive app/keys orders must never start BUILD/CREATION, a
// deleted stage is never re-added (even by fullstack), app/keys
// laaga is a reference not a stage, delete-feature answers still
// build, and positive app/keys orders still route. Extracts the
// real function from divya.js.
// Run: node appkeysroutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const code = [
 grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/),
  "const SETUP_PROVIDERS={supabase:1,gemini:1,groq:1,cloudflare:1}; const WA_SETUP_PROVIDERS=['groq','gemini']; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini'};",
  grab(/const PLUGIN_STYLES = \{[^}]*\};/),
  grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
  grab(/function setupProviderInText\(text\) \{[\s\S]*?\n\}/),
  grab(/function pluginNameInText\(t\) \{[\s\S]*?\n\}/),
  grab(/function explicitChatIntent\(text\) \{[\s\S]*?\n\}/),
].join("\n");
const { explicitChatIntent } = new Function(code + "; return {explicitChatIntent}")();
let pass = 0, fail = 0;
const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n, JSON.stringify(explicitChatIntent(n))); } };
const k = s => (explicitChatIntent(s) || {}).kind || null;
const stages = s => ((explicitChatIntent(s) || {}).stages || []).join(",");

// Destructive app orders start no build
for (const s of ["app delete cheyu", "app remove cheyu", "app uninstall cheyu", "app drop cheyu",
  "app disconnect cheyu", "app teeseyyi", "delete cheyu app ni", "remove cheyu app ni",
  "app lo data delete cheyu", "app delete cheyyaku", "application delete cheyu"])
  ck(s, k(s) === null);

// Destructive keys orders start no creation
for (const s of ["keys delete cheyu", "keys remove cheyu", "keys revoke cheyu", "keys uninstall cheyu",
  "key delete cheyu", "api keys delete cheyu", "api key revoke cheyu", "delete cheyu keys ni",
  "revoke cheyu keys ni", "keys teeseyyi", "keys delete cheyyaku", "gemini keys delete cheyu"])
  ck(s, k(s) === null);

// Combined: only the positive remainder routes, deleted stage not re-added
ck("app build + keys delete = app", k("app build cheyu keys delete cheyu") === "app");
ck("keys delete + app build = app", k("keys delete cheyu app build cheyu") === "app");
ck("app delete + keys setup = keys", k("app delete cheyu keys setup cheyu") === "keys");
ck("keys setup + app delete = keys", k("keys setup cheyu app delete cheyu") === "keys");
ck("app delete + server = server", k("app delete cheyu server setup cheyu") === "server");
ck("keys delete + server = server", k("keys delete cheyu server setup cheyu") === "server");
ck("server + app delete = server", k("server setup cheyu app delete cheyu") === "server");
ck("supabase + keys delete = supabase", k("supabase setup cheyu keys delete cheyu") === "supabase");
ck("app remove + supabase = supabase", k("app remove cheyu supabase setup cheyu") === "supabase");
ck("delete-first app + keys = keys", k("delete cheyu app ni keys setup cheyu") === "keys");
ck("delete-first keys + app = app", k("delete cheyu keys ni app build cheyu") === "app");
ck("app teeseyyi + keys = keys", k("app teeseyyi keys setup cheyu") === "keys");
ck("keys teeseyyi + app = app", k("keys teeseyyi app build cheyu") === "app");
ck("fullstack app delete", stages("fullstack app build cheyu app delete cheyu") === "server,keys,supabase");
ck("fullstack keys delete", stages("fullstack app build cheyu keys delete cheyu") === "server,supabase,frontend");
ck("app delete cheyyaku + keys = keys", k("app delete cheyyaku keys setup cheyu") === "keys");
ck("keys delete cheyyaku + app = app", k("keys delete cheyyaku app build cheyu") === "app");

// Reference, not a stage
ck("keys laaga app", k("keys laaga app build cheyu") === "app");
ck("app laaga keys", k("app laaga keys setup cheyu") === "keys");
ck("keys laaga server", k("keys laaga server setup cheyu") === "server");
ck("app laaga website build", k("app laaga website build cheyu") === "app");
ck("app laanti app build", k("app laanti app build cheyu") === "app");

// Feature answers still build, no spurious keys stage
ck("app lo delete feature kavali", k("app lo delete feature kavali") === "app");
ck("app lo delete feature build", k("app lo delete feature build cheyu") === "app");
ck("delete feature unna app", k("delete feature unna app build cheyu") === "app");
ck("keys delete feature unna app", k("keys delete feature unna app build cheyu") === "app");
ck("app delete feature kavali", k("app delete feature kavali") === "app");
ck("app lo delete button add", k("app lo delete button add cheyu") === "app");
ck("delete option unna app", k("delete option unna app build cheyu") === "app");
ck("keys + delete feature app", stages("keys setup cheyu app lo delete feature build cheyu") === "keys,frontend");

// Positive paths unchanged
ck("app build", k("app build cheyu") === "app");
ck("keys setup", k("keys setup cheyu") === "keys");
ck("keys create", k("keys create cheyu") === "keys");
ck("app build cheyyaku null", k("app build cheyyaku") === null);
ck("keys setup cheyyaku null", k("keys setup cheyyaku") === null);
ck("app vaddu keys", k("app vaddu keys setup cheyu") === "keys");
ck("keys vaddu app", k("keys vaddu app build cheyu") === "app");
ck("fullstack anni stages", stages("fullstack app build cheyu") === "server,keys,supabase,frontend");
ck("app status null", k("app status enti") === null);

console.log(`appkeysroute ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
if (fail) process.exit(1);
