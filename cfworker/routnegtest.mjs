// Routing negation outside explicitChatIntent (main tests dec19):
// youtube/instagram/video/mini/voice/account trailing+leading
// "vaddu" — last mention wins, cross-kind refusal drops only that
// kind. Extracts real functions from divya.js.
// Run: node routnegtest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const WA = ["groq", "openrouter", "gemini", "cloudflare", "cohere", "together", "sambanova", "fireworks", "cerebras", "nvidia", "mistral", "ai21", "voyage", "tavily", "serper", "exa", "deepgram", "assemblyai", "elevenlabs", "stability", "jina", "kaggle", "pexels"];
const code = [
 grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/),
  `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)}; const SETUP_PROVIDERS={supabase:1,${WA.map(p => p + ":1").join(",")}}; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini','google ai studio':'gemini','hugging face':'huggingface'};`,
  "const signinRoutePlan = () => []; const captchaFallbackChain = () => [];",
  grab(/const PLUGIN_STYLES = \{[^}]*\};/),
  grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
  grab(/function setupProviderInText\(text\) \{[\s\S]*?\n\}/),
  grab(/function pluginNameInText\(t\) \{[\s\S]*?\n\}/),
  grab(/const CHAT_CONSENT_SCOPE = \{[^}]*\};/),
  grab(/function scopedChatConsent\(kind, opts = \{\}\) \{[\s\S]*?\n\}/),
  grab(/function keysProvidersForIntent\(it\) \{[\s\S]*?\n\}/),
  grab(/function explicitChatIntent\(text\) \{[\s\S]*?\n\}/),
  grab(/function taskSurfaceRoute\(raw\) \{[\s\S]*?\n\}/),
  grab(/function screenTaskOrder\(raw\) \{[\s\S]*?\n\}/),
  src.slice(src.indexOf("function uploadTargets"), src.indexOf("function topicQuery")),
  grab(/function isCreateOrder\(text\) \{[\s\S]*?\n\}/),
  grab(/function isVoiceSaveIntent\(t, freshCand\) \{[\s\S]*?\n\}/),
 grab(/function isNoVideoEditOrder\(text\) \{[\s\S]*?\n\}/),
 grab(/function isKeysCountQuestion\(text\) \{[\s\S]*?\n\}/),
  "const waOpenSendIntent = () => null; const rremIntent = () => null;",
  grab(/function ruleIntent\(text\) \{[\s\S]*?\n\}/),
].join("\n");
const F = new Function(code + "; return {explicitChatIntent, screenTaskOrder, uploadPlan, isCreateOrder, isVoiceSaveIntent, ruleIntent, isKeysCountQuestion}")();
let pass = 0, fail = 0;
const ck = (n, c, got) => { if (c) pass++; else { fail++; console.log("FAIL", n, "got", JSON.stringify(got)); } };
const plan = s => F.uploadPlan(s.toLowerCase()).targets.join(",");
const scr = s => F.screenTaskOrder(s);
const ex = s => F.explicitChatIntent(s);

// youtube/instagram upload: trailing same-kind vaddu cancels, leading then positive wins
ck("yt trail", plan("youtube lo upload cheyu youtube vaddu") === "", plan("youtube lo upload cheyu youtube vaddu"));
ck("yt lead", plan("youtube vaddu youtube lo upload cheyu") === "yt", plan("youtube vaddu youtube lo upload cheyu"));
ck("ig trail", plan("instagram lo upload cheyu instagram vaddu") === "", plan("instagram lo upload cheyu instagram vaddu"));
ck("ig lead", plan("instagram vaddu instagram lo upload cheyu") === "ig", plan("instagram vaddu instagram lo upload cheyu"));
ck("yt cross ig vaddu", plan("youtube lo upload cheyu instagram vaddu") === "yt", plan("youtube lo upload cheyu instagram vaddu"));
ck("ig cross yt vaddu", plan("instagram lo upload cheyu youtube vaddu") === "ig", plan("instagram lo upload cheyu youtube vaddu"));
ck("yt plain", plan("youtube lo upload cheyu") === "yt", plan("youtube lo upload cheyu"));
ck("ig plain", plan("instagram lo upload cheyu") === "ig", plan("instagram lo upload cheyu"));

// screen/mini tasks: ig post, yt search, account create
ck("ig post trail", scr("instagram lo post cheyu instagram vaddu") === null, scr("instagram lo post cheyu instagram vaddu"));
ck("ig post lead", !!scr("instagram vaddu instagram lo post cheyu"), scr("instagram vaddu instagram lo post cheyu"));
ck("yt search trail", scr("youtube lo search cheyu youtube vaddu") === null, scr("youtube lo search cheyu youtube vaddu"));
ck("yt search lead", !!scr("youtube vaddu youtube lo search cheyu"), scr("youtube vaddu youtube lo search cheyu"));
ck("account trail", scr("account create cheyu account vaddu") === null, scr("account create cheyu account vaddu"));
ck("account lead", !!scr("account vaddu account create cheyu"), scr("account vaddu account create cheyu"));
ck("account plain", !!scr("account create cheyu"), scr("account create cheyu"));
ck("ig dm trail", scr("instagram dm pampu instagram vaddu") === null, scr("instagram dm pampu instagram vaddu"));
ck("ig dm lead", !!scr("instagram vaddu instagram dm pampu"), scr("instagram vaddu instagram dm pampu"));

// cross-kind: app maatrame / youtube maatrame / account maatrame
ck("app+yt vaddu", (ex("app build cheyu youtube vaddu") || {}).kind === "app", ex("app build cheyu youtube vaddu"));
ck("app+ig vaddu", (ex("app build cheyu instagram vaddu") || {}).kind === "app", ex("app build cheyu instagram vaddu"));
ck("yt upload+app vaddu plan", plan("youtube lo upload cheyu app vaddu") === "yt", plan("youtube lo upload cheyu app vaddu"));
ck("yt upload+app vaddu ex null", ex("youtube lo upload cheyu app vaddu") === null, ex("youtube lo upload cheyu app vaddu"));
ck("app+account vaddu", (ex("app build cheyu account vaddu") || {}).kind === "app" && scr("app build cheyu account vaddu") === null, ex("app build cheyu account vaddu"));
ck("account+app vaddu", !!scr("account create cheyu app vaddu"), scr("account create cheyu app vaddu"));
ck("app+video vaddu", (ex("app build cheyu video vaddu") || {}).kind === "app", ex("app build cheyu video vaddu"));
ck("keys+yt vaddu", (ex("keys setup cheyu youtube vaddu") || {}).kind === "keys", ex("keys setup cheyu youtube vaddu"));

// video create
ck("video trail", F.isCreateOrder("video create cheyu video vaddu") === false, F.isCreateOrder("video create cheyu video vaddu"));
ck("video lead", F.isCreateOrder("video vaddu video create cheyu") === true, F.isCreateOrder("video vaddu video create cheyu"));
ck("video plain", F.isCreateOrder("video create cheyu") === true, F.isCreateOrder("video create cheyu"));
ck("video+app vaddu", F.isCreateOrder("video create cheyu app vaddu") === true && ex("video create cheyu app vaddu") === null, ex("video create cheyu app vaddu"));
ck("reel trail", F.isCreateOrder("reel cheyu reel vaddu") === false, F.isCreateOrder("reel cheyu reel vaddu"));
ck("video vaddu app build", F.isCreateOrder("video vaddu app build cheyu") === false, F.isCreateOrder("video vaddu app build cheyu"));
ck("video create cheyyaku", F.isCreateOrder("video create cheyyaku") === false, F.isCreateOrder("video create cheyyaku"));

// mini open
ck("mini trail scr", scr("mini open cheyu mini vaddu") === null, scr("mini open cheyu mini vaddu"));
ck("mini trail rule", F.ruleIntent("mini open cheyu mini vaddu") === null, F.ruleIntent("mini open cheyu mini vaddu"));
ck("mini lead rule/scr", ((F.ruleIntent("mini vaddu mini open cheyu") || {}).target === "mini") || !!scr("mini vaddu mini open cheyu"), F.ruleIntent("mini vaddu mini open cheyu"));
ck("mini plain rule", (F.ruleIntent("mini open cheyu") || {}).target === "mini", F.ruleIntent("mini open cheyu"));

// voice save
ck("voice vaddu alone", F.isVoiceSaveIntent("voice vaddu", true) === false, F.isVoiceSaveIntent("voice vaddu", true));
ck("voice trail", F.isVoiceSaveIntent("voice save cheyu voice vaddu", true) === false, F.isVoiceSaveIntent("voice save cheyu voice vaddu", true));
ck("voice lead", F.isVoiceSaveIntent("voice vaddu voice save cheyu", true) === true, F.isVoiceSaveIntent("voice vaddu voice save cheyu", true));
ck("voice plain save", F.isVoiceSaveIntent("voice save cheyu", true) === true, F.isVoiceSaveIntent("voice save cheyu", true));
ck("voice vaadu use", F.isVoiceSaveIntent("ee voice vaadu", true) === true, F.isVoiceSaveIntent("ee voice vaadu", true));
ck("voice save cheyyaku", F.isVoiceSaveIntent("voice save cheyyaku", true) === false, F.isVoiceSaveIntent("voice save cheyyaku", true));
ck("voice use cheyyaku", F.isVoiceSaveIntent("voice use cheyyaku", true) === false, F.isVoiceSaveIntent("voice use cheyyaku", true));
ck("voice store cheyyaku", F.isVoiceSaveIntent("voice store cheyyaku", true) === false, F.isVoiceSaveIntent("voice store cheyyaku", true));
ck("dont save voice", F.isVoiceSaveIntent("don't save my voice", true) === false, F.isVoiceSaveIntent("don't save my voice", true));
ck("voice test save cheyyaku", F.isVoiceSaveIntent("voice test cheyu save cheyyaku", true) === false, F.isVoiceSaveIntent("voice test cheyu save cheyyaku", true));
ck("neg then save wins", F.isVoiceSaveIntent("voice save cheyyaku voice save cheyu", true) === true, F.isVoiceSaveIntent("voice save cheyyaku voice save cheyu", true));

// keys count: negated tell + physical keys never answer API count
ck("keys count plain", F.isKeysCountQuestion("enni keys unnay") === true, F.isKeysCountQuestion("enni keys unnay"));
ck("keys count cheppaku", F.isKeysCountQuestion("enni keys unnayo cheppaku") === false, F.isKeysCountQuestion("enni keys unnayo cheppaku"));
ck("keys count dont tell", F.isKeysCountQuestion("don't tell me how many keys") === false, F.isKeysCountQuestion("don't tell me how many keys"));
ck("keyboard keys", F.isKeysCountQuestion("keyboard lo enni keys unnay") === false, F.isKeysCountQuestion("keyboard lo enni keys unnay"));
ck("car keys", F.isKeysCountQuestion("car keys enni unnay") === false, F.isKeysCountQuestion("car keys enni unnay"));
ck("neg create count ok", F.isKeysCountQuestion("keys create cheyyaku, enni keys unnay") === true, F.isKeysCountQuestion("keys create cheyyaku, enni keys unnay"));
ck("api keys count", F.isKeysCountQuestion("how many api keys do i have") === true, F.isKeysCountQuestion("how many api keys do i have"));

console.log(`routneg ${pass}/${pass + fail} ${fail ? "FAIL" : "PASS"}`);
process.exit(fail ? 1 : 0);
