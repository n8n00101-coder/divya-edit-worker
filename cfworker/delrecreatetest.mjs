// Delete-then-recreate chat routing battery (main tests dec19):
// "app delete chesi kotha app build cheyu" / "keys delete cheyu
// gemini setup cheyu" is a RECREATE order — the positive clause
// after the delete clause routes, provider name preserved. A
// delete clause AFTER the positive clause still wins (null /
// stage excluded). Extracts the real function from divya.js.
// Run: node delrecreatetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const code = [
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
const prov = s => (explicitChatIntent(s) || {}).provider || null;
const stages = s => ((explicitChatIntent(s) || {}).stages || []).join(",");

// Provider-only positive remainder after a delete clause routes,
// provider preserved
ck("keys del + gemini setup", k("keys delete cheyu gemini setup cheyu") === "keys" && prov("keys delete cheyu gemini setup cheyu") === "gemini");
ck("app del + gemini setup", k("app delete cheyu gemini setup cheyu") === "keys" && prov("app delete cheyu gemini setup cheyu") === "gemini");
ck("server del + gemini setup", k("server delete cheyu gemini setup cheyu") === "keys" && prov("server delete cheyu gemini setup cheyu") === "gemini");
ck("supabase del + gemini setup", k("supabase delete cheyu gemini setup cheyu") === "keys" && prov("supabase delete cheyu gemini setup cheyu") === "gemini");
ck("keys del + groq setup", k("keys delete cheyu groq setup cheyu") === "keys" && prov("keys delete cheyu groq setup cheyu") === "groq");
ck("keys del + gemini keys setup", k("keys delete cheyu gemini keys setup cheyu") === "keys" && prov("keys delete cheyu gemini keys setup cheyu") === "gemini");
ck("app del + groq keys setup prov", k("app delete cheyu groq keys setup cheyu") === "keys" && prov("app delete cheyu groq keys setup cheyu") === "groq");
ck("keys del + ai studio setup", k("keys delete cheyu ai studio setup cheyu") === "keys" && prov("keys delete cheyu ai studio setup cheyu") === "gemini");
ck("delete-first keys + gemini setup", k("delete cheyu keys ni gemini setup cheyu") === "keys" && prov("delete cheyu keys ni gemini setup cheyu") === "gemini");
ck("keys vaddu + gemini setup", k("keys vaddu gemini setup cheyu") === "keys" && prov("keys vaddu gemini setup cheyu") === "gemini");

// Delete-then-recreate same kind routes the recreate
ck("app del + app build", k("app delete cheyu app build cheyu") === "app");
ck("keys del + keys setup", k("keys delete cheyu keys setup cheyu") === "keys");
ck("server del + server setup", k("server delete cheyu server setup cheyu") === "server");
ck("supabase del + supabase setup", k("supabase delete cheyu supabase setup cheyu") === "supabase");
ck("app delete chesi kotha app", k("app delete chesi kotha app build cheyu") === "app");
ck("pata app del kotha app", k("pata app delete cheyu kotha app build cheyu") === "app");
ck("keys delete chesi kotha keys", k("keys delete chesi kotha keys setup cheyu") === "keys");
ck("app del + fullstack all stages", stages("app delete cheyu fullstack app build cheyu") === "server,keys,supabase,frontend");
ck("keys del + fullstack all stages", stages("keys delete cheyu fullstack app build cheyu") === "server,keys,supabase,frontend");

// Delete AFTER the positive clause still wins (fail-closed)
ck("app build + app del null", k("app build cheyu app delete cheyu") === null);
ck("keys setup + keys del null", k("keys setup cheyu keys delete cheyu") === null);
ck("server setup + server del null", k("server setup cheyu server delete cheyu") === null);
ck("gemini setup + keys del null", k("gemini setup cheyu keys delete cheyu") === null);
ck("fullstack + app del stages", stages("fullstack app build cheyu app delete cheyu") === "server,keys,supabase");
ck("fullstack + keys del stages", stages("fullstack app build cheyu keys delete cheyu") === "server,supabase,frontend");

// Destructive-only still starts nothing
ck("app del + gemini keys del null", k("app delete cheyu gemini keys delete cheyu") === null);
ck("gemini keys del + app build", k("gemini keys delete cheyu app build cheyu") === "app");
ck("keys del lone null", k("keys delete cheyu") === null);
ck("app del lone null", k("app delete cheyu") === null);

// Delete-feature Telugu variants still build
ck("delete chesey feature", k("app lo delete chesey feature build cheyu") === "app");
ck("delete cheyyataniki option", k("app lo delete cheyyataniki option add cheyu") === "app");
ck("delete chese feature", k("app lo delete chese feature kavali") === "app");

console.log(`delrecreate ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
if (fail) process.exit(1);
