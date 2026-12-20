// Provider-name-only / negated-provider / account-creation routing
// battery (main tests dec19): "gemini kavali" is a provider keys
// order (also as remainder after a delete clause); a negated
// provider never wins and never kills a positive other provider;
// "account create cheyu" starts Julie's own mini work, while
// negated/delete/feature account asks start nothing. Extracts the
// real functions from divya.js. Run: node provnegaccttest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const code = [
  "const SETUP_PROVIDERS={supabase:1,gemini:1,groq:1,cloudflare:1}; const WA_SETUP_PROVIDERS=['groq','gemini']; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini'};",
  grab(/const PLUGIN_STYLES = \{[^}]*\};/),
  grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
  grab(/function setupProviderInText\(text\) \{[\s\S]*?\n\}/),
  grab(/function pluginNameInText\(t\) \{[\s\S]*?\n\}/),
  grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/),
  grab(/function explicitChatIntent\(text\) \{[\s\S]*?\n\}/),
  grab(/const SIGNIN_ROUTE_EST_S = \{[^}]*\};/),
  grab(/function signinRoutePlan\(available\) \{[\s\S]*?\n\}/),
  grab(/const CAPTCHA_TEACH_RETRY_EST_S[^\n]*/),
  grab(/function captchaNextStep\(attempt, fallbackEstS\) \{[\s\S]*?\n\}/),
  grab(/function captchaFallbackChain\(\) \{[\s\S]*?\n\}/),
  grab(/function taskSurfaceRoute\(raw\) \{[\s\S]*?\n\}/),
  grab(/function screenTaskOrder\(raw\) \{[\s\S]*?\n\}/),
].join("\n");
const { explicitChatIntent, taskSurfaceRoute, screenTaskOrder } =
  new Function(code + "; return {explicitChatIntent, taskSurfaceRoute, screenTaskOrder}")();
let pass = 0, fail = 0;
const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n, JSON.stringify(explicitChatIntent(n)), JSON.stringify(screenTaskOrder(n))); } };
const k = s => (explicitChatIntent(s) || {}).kind || null;
const prov = s => (explicitChatIntent(s) || {}).provider || null;
const scr = s => (screenTaskOrder(s) || {}).route || null;

// (a) provider-name-only remainder / alone
ck("keys del + gemini kavali", k("keys delete cheyu gemini kavali") === "keys" && prov("keys delete cheyu gemini kavali") === "gemini");
ck("gemini kavali alone", k("gemini kavali") === "keys" && prov("gemini kavali") === "gemini");
ck("groq kavali alone", k("groq kavali") === "keys" && prov("groq kavali") === "groq");
ck("groq keys kavali", k("groq keys kavali") === "keys" && prov("groq keys kavali") === "groq");
ck("app del + groq kavali", k("app delete cheyu groq kavali") === "keys" && prov("app delete cheyu groq kavali") === "groq");
ck("keys del + ai studio kavali", k("keys delete cheyu ai studio kavali") === "keys" && prov("keys delete cheyu ai studio kavali") === "gemini");
ck("cloudflare kavali", k("cloudflare kavali") === "keys" && prov("cloudflare kavali") === "cloudflare");
ck("bare provider no order null", k("keys delete cheyu gemini") === null);
ck("gemini video kavali not keys", k("gemini tho video kavali") === null);
ck("app lo gemini kavali app", k("app lo gemini kavali") === "app");

// (b) negated provider
ck("gemini vaddu groq setup", k("gemini vaddu groq setup cheyu") === "keys" && prov("gemini vaddu groq setup cheyu") === "groq");
ck("gemini setup cheyyaku null", k("gemini setup cheyyaku") === null);
ck("groq kaadhu gemini keys", k("groq kaadhu gemini keys setup cheyu") === "keys" && prov("groq kaadhu gemini keys setup cheyu") === "gemini");
ck("gemini vaddu lone null", k("gemini vaddu") === null);
ck("groq setup gemini vaddu tail", k("groq setup cheyu gemini vaddu") === "keys" && prov("groq setup cheyu gemini vaddu") === "groq");
ck("gemini kaadhu groq kavali", k("gemini kaadhu groq kavali") === "keys" && prov("gemini kaadhu groq kavali") === "groq");
ck("gemini keys vaddu groq keys", k("gemini keys vaddu groq keys kavali") === "keys" && prov("gemini keys vaddu groq keys kavali") === "groq");
ck("ai studio vaddu groq setup", k("ai studio vaddu groq setup cheyu") === "keys" && prov("ai studio vaddu groq setup cheyu") === "groq");
ck("gemini account vaddu groq", k("gemini account vaddu groq setup cheyu") === "keys" && prov("gemini account vaddu groq setup cheyu") === "groq");
ck("both vaddu null", k("gemini vaddu groq vaddu") === null);

// (c) account creation routing
ck("account create mini", scr("account create cheyu") === "mini");
ck("gmail account create mini", scr("gmail account create cheyu") === "mini");
ck("account create cheyyaku nothing", k("account create cheyyaku") === null && scr("account create cheyyaku") === null);
ck("account delete nothing", k("account delete cheyu") === null && scr("account delete cheyu") === null
  && !/account creation/.test(taskSurfaceRoute("account delete cheyu").reason));
ck("gmail account delete nothing", k("gmail account delete cheyu") === null && scr("gmail account delete cheyu") === null);
ck("account+keys keys route", k("account create cheyu keys setup cheyu") === "keys");
ck("account+server server route", k("account create cheyu server setup cheyu") === "server");
ck("gemini account keys route", k("gemini account create cheyu") === "keys" && prov("gemini account create cheyu") === "gemini");
ck("account vaddu keys survive", k("account vaddu keys setup cheyu") === "keys");
ck("keys + account cheyyaku tail", k("keys setup cheyu account create cheyyaku") === "keys");
ck("account feature app build", k("app lo account create feature kavali") === "app" && scr("app lo account create feature kavali") === null);
ck("account+app build app", k("account create cheyu app build cheyu") === "app" && scr("account create cheyu app build cheyu") === null);
ck("account del + keys survive", k("account delete cheyu keys setup cheyu") === "keys");
ck("keys del + account create mini", scr("keys delete cheyu account create cheyu") === "mini");
ck("account create + keys cheyyaku mini", scr("account create cheyu keys setup cheyyaku") === "mini");
ck("api tho account api route", scr("api tho account create cheyu") === null && taskSurfaceRoute("api tho account create cheyu").route === "api");
ck("phone lo account mini", scr("phone lo account create cheyu yes prompt vasthe nuve click cheyu") === "mini");

// (d) dec20 BH: negated creation (cheyyoddu/don't/never) never routes
// mini; deactivate/password-change/bank-account are not creation.
ck("account create cheyyoddu nothing", scr("account create cheyyoddu") === null && taskSurfaceRoute("account create cheyyoddu").route === "api");
ck("dont create account nothing", scr("don't create an account") === null && taskSurfaceRoute("don't create an account").route === "api");
ck("never create account nothing", scr("never create account") === null && taskSurfaceRoute("never create account").route === "api");
ck("account deactivate not creation", scr("account deactivate cheyu") === null && taskSurfaceRoute("account deactivate cheyu").route === "api");
ck("account password change not creation", scr("account password change cheyu") === null && taskSurfaceRoute("account password change cheyu").route === "api");
ck("bank account not creation", scr("bank account open cheyu") === null && taskSurfaceRoute("bank account open cheyu").route === "api");
ck("signup still mini", scr("signup cheyu") === "mini");
ck("account create still mini", scr("account create cheyu") === "mini");

console.log(`provnegacct ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
if (fail) process.exit(1);
