// Own-server chat routing battery (main tests dec19): destructive
// server orders must never start SETUP/consent, a refused/deleted
// server stage is never re-added (even by fullstack), server-laaga
// is a reference not a stage, and status asks start nothing while
// the positive server order still routes. Extracts the real
// function from divya.js.
// Run: node serverroutetest.mjs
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
const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
const k = s => (explicitChatIntent(s) || {}).kind || null;
const stages = s => ((explicitChatIntent(s) || {}).stages || []).join(",");

// Destructive server orders start no setup
ck("delete null", k("server delete cheyu") === null);
ck("own remove null", k("own server remove cheyu") === null);
ck("own disconnect null", k("own server disconnect cheyu") === null);
ck("cloudflare server delete null", k("cloudflare server delete cheyu") === null);
ck("backup server delete null", k("backup server delete cheyu") === null);
ck("data delete null", k("server lo data delete cheyu") === null);
ck("teeseyyi null", k("server teeseyyi") === null);
ck("uninstall null", k("server uninstall cheyu") === null);
ck("drop null", k("server drop cheyu") === null);
ck("delete-first null", k("delete cheyu server ni") === null);
ck("remove cheyyaku null", k("server remove cheyyaku") === null);
ck("delete cheyyaku null", k("server delete cheyyaku") === null);

// Combined: only the positive remainder routes, server never re-added
ck("sb + server delete = sb", k("supabase setup cheyu server delete cheyu") === "supabase");
ck("app + server delete = app", k("app build cheyu server delete cheyu") === "app");
ck("server delete + app = app", k("server delete cheyu app build cheyu") === "app");
ck("keys + server delete = keys", k("keys setup cheyu server delete cheyu") === "keys");
ck("cf disconnect + keys = keys", k("cloudflare server disconnect cheyu keys setup cheyu") === "keys");
ck("fullstack server delete", stages("fullstack app build cheyu server delete cheyu") === "keys,supabase,frontend");
ck("data delete + app = app", k("server lo data delete cheyu app build cheyu") === "app");
ck("teeseyyi + app = app", k("server teeseyyi app build cheyu") === "app");
ck("delete cheyyaku + app = app", k("server delete cheyyaku app build cheyu") === "app");
ck("delete-first + keys = keys", k("delete cheyu server ni keys setup cheyu") === "keys");
ck("delete-first supabase null", k("delete cheyu supabase ni") === null);

// Refused stage never re-added
ck("fullstack server vaddu", stages("fullstack app build cheyu server vaddu") === "keys,supabase,frontend");
ck("server vaddu app", k("server vaddu app build cheyu") === "app");
ck("server kaadhu sb", k("server kaadhu supabase setup cheyu") === "supabase");

// Reference, not a stage
ck("server laaga app", k("server laaga app build cheyu") === "app");
ck("server laanti app", k("server laanti app build cheyu") === "app");

// Status / questions start nothing
ck("status enti null", k("server status enti") === null);
ck("setup ayindha null", k("server setup ayindha") === null);
ck("server enti null", k("server enti") === null);
ck("ela undhi null", k("naa server ela undhi") === null);
ck("gurinchi null", k("server gurinchi cheppu") === null);
ck("video logo null", k("video lo server logo pettu") === null);

// Positive paths unchanged
ck("server setup", k("server setup cheyu") === "server");
ck("own server setup", k("own server setup cheyu") === "server");
ck("backup server setup", k("backup server setup cheyu") === "server");
ck("server create", k("server create cheyu") === "server");
ck("server cheyyaku null", k("server setup cheyyaku") === null);
ck("server cheyyaku app", k("server setup cheyyaku kaani app build cheyu") === "app");
ck("sb delete + server = server", k("server setup cheyu supabase delete cheyu") === "server");
ck("fullstack anni stages", stages("fullstack app build cheyu") === "server,keys,supabase,frontend");
ck("6 servers", k("6 servers setup cheyu") === "six-servers");

// Server ops / other-server orders are not own-server setup (dec20)
ck("restart null", k("server restart cheyu") === null);
ck("reboot null", k("own server reboot cheyu") === null);
ck("restart-first null", k("restart cheyu server ni") === null);
ck("password change null", k("server password change cheyu") === null);
ck("minecraft null", k("minecraft server setup cheyu") === null);
ck("game server null", k("game server create cheyu") === null);
ck("restart + keys = keys", k("server restart cheyu, keys setup cheyu") === "keys");
ck("minecraft + sb = sb", k("minecraft server setup cheyu supabase setup cheyu") === "supabase");
ck("server update still routes", k("server update cheyu") === "server");
ck("own setup still routes", k("naa own server setup cheyu") === "server");

console.log(`serverroute ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
process.exit(fail ? 1 : 0);
