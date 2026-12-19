// Negation spellings (main tests dec19): cheyyaku / cheyaku /
// kaadhu / kadhu / aapu / aapeyi / vaddhu must refuse exactly like
// vaddu in every handler (app/keys/server/supabase/plugin,
// youtube/instagram upload+post/search, account, mini, video,
// voice, reel-setup) — trailing cancels, leading then positive
// wins (last mention), cross-kind drops only that kind.
// Before fix: 273/315 (aapeyi missing everywhere, aapu missing in
// upload/video/voice/mini, kaadhu/kadhu in voice/upload/reel-setup).
// Extracts real functions from divya.js. Run: node negformstest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const WA = ["groq","openrouter","gemini","cloudflare","cohere","together","sambanova","fireworks","cerebras","nvidia","mistral","ai21","voyage","tavily","serper","exa","deepgram","assemblyai","elevenlabs","stability","jina","kaggle","pexels"];
const code = [
 `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)}; const SETUP_PROVIDERS={supabase:1,${WA.map(p=>p+":1").join(",")}}; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini','google ai studio':'gemini','hugging face':'huggingface'};`,
 "const signinRoutePlan = () => []; const captchaFallbackChain = () => [];",
 grab(/const PLUGIN_STYLES = \{[^}]*\};/), grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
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
 "const waOpenSendIntent = () => null; const rremIntent = () => null;",
 grab(/function ruleIntent\(text\) \{[\s\S]*?\n\}/),
 grab(/const STOP_PROD_RX = [^;]+;/),
 grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/), grab(/function isStopIntent\(text\) \{[\s\S]*?\n\}/),
 grab(/function isBareStop\(text\) \{[\s\S]*?\n\}/),
 grab(/function hasNegatedOrder\(text\) \{[\s\S]*?\n\}/),
 grab(/function wholeTaskIdeaStages\(raw\) \{[\s\S]*?\n\}/),
].join("\n");
const F = new Function(code + "; return {explicitChatIntent, screenTaskOrder, uploadPlan, isCreateOrder, isVoiceSaveIntent, ruleIntent, isStopIntent, isBareStop, hasNegatedOrder, wholeTaskIdeaStages}")();
const forms = ["cheyyaku","cheyaku","kaadhu","kadhu","aapu","aapeyi","vaddhu"];
let pass=0, fail=0; const fails=[];
const ck=(n,c,got)=>{ if(c)pass++; else {fail++; fails.push(n+" got "+JSON.stringify(got));} };
const ex=s=>F.explicitChatIntent(s), scr=s=>F.screenTaskOrder(s), plan=s=>F.uploadPlan(s.toLowerCase()).targets.join(",");
const kinds=[["app","app build cheyu","app"],["keys","keys setup cheyu","keys"],["server","server setup cheyu","server"],["supabase","supabase setup cheyu","supabase"],["plugin","plugin build cheyu","app"]];
for(const f of forms){
 for(const [k,order,want] of kinds){
   ck(`${k} trail ${f}`, ex(`${order} ${k} ${f}`)===null, ex(`${order} ${k} ${f}`));
   ck(`${k} lead ${f}`, (ex(`${k} ${f} ${order}`)||{}).kind===want, ex(`${k} ${f} ${order}`));
   ck(`${k} alone ${f}`, ex(`${k} ${f}`)===null, ex(`${k} ${f}`));
 }
 ck(`app cross keys ${f}`, (ex(`app build cheyu keys ${f}`)||{}).kind==="app", ex(`app build cheyu keys ${f}`));
 ck(`keys cross app ${f}`, (ex(`keys setup cheyu app ${f}`)||{}).kind==="keys", ex(`keys setup cheyu app ${f}`));
 ck(`server cross supabase ${f}`, (ex(`server setup cheyu supabase ${f}`)||{}).kind==="server", ex(`server setup cheyu supabase ${f}`));
 ck(`supabase cross server ${f}`, (ex(`supabase setup cheyu server ${f}`)||{}).kind==="supabase", ex(`supabase setup cheyu server ${f}`));
 ck(`app cross plugin ${f}`, (ex(`app build cheyu plugin ${f}`)||{}).kind==="app" && !(ex(`app build cheyu plugin ${f}`)||{}).plugin, ex(`app build cheyu plugin ${f}`));
 ck(`keys gemini excl ${f}`, ((ex(`keys setup cheyu gemini ${f}`)||{}).exclude||[]).includes("gemini"), ex(`keys setup cheyu gemini ${f}`));
 ck(`lone trail app ${f}`, ex(`app build cheyu ${f}`)===null, ex(`app build cheyu ${f}`));
 // upload
 ck(`yt trail ${f}`, plan(`youtube lo upload cheyu youtube ${f}`)==="", plan(`youtube lo upload cheyu youtube ${f}`));
 ck(`yt lead ${f}`, plan(`youtube ${f} youtube lo upload cheyu`)==="yt", plan(`youtube ${f} youtube lo upload cheyu`));
 ck(`ig trail ${f}`, plan(`instagram lo upload cheyu instagram ${f}`)==="", plan(`instagram lo upload cheyu instagram ${f}`));
 ck(`ig lead ${f}`, plan(`instagram ${f} instagram lo upload cheyu`)==="ig", plan(`instagram ${f} instagram lo upload cheyu`));
 ck(`yt cross ig ${f}`, plan(`youtube lo upload cheyu instagram ${f}`)==="yt", plan(`youtube lo upload cheyu instagram ${f}`));
 ck(`upload lone ${f}`, plan(`video 1 upload ${f}`)==="", plan(`video 1 upload ${f}`));
 // screen
 ck(`ig post trail ${f}`, scr(`instagram lo post cheyu instagram ${f}`)===null, scr(`instagram lo post cheyu instagram ${f}`));
 ck(`ig post lead ${f}`, !!scr(`instagram ${f} instagram lo post cheyu`), scr(`instagram ${f} instagram lo post cheyu`));
 ck(`yt search trail ${f}`, scr(`youtube lo search cheyu youtube ${f}`)===null, scr(`youtube lo search cheyu youtube ${f}`));
 ck(`yt search lead ${f}`, !!scr(`youtube ${f} youtube lo search cheyu`), scr(`youtube ${f} youtube lo search cheyu`));
 ck(`account trail ${f}`, scr(`account create cheyu account ${f}`)===null, scr(`account create cheyu account ${f}`));
 ck(`account lead ${f}`, !!scr(`account ${f} account create cheyu`), scr(`account ${f} account create cheyu`));
 ck(`mini trail scr ${f}`, scr(`mini open cheyu mini ${f}`)===null, scr(`mini open cheyu mini ${f}`));
 ck(`mini lead scr/rule ${f}`, !!scr(`mini ${f} mini open cheyu`) || (F.ruleIntent(`mini ${f} mini open cheyu`)||{}).target==="mini", [scr(`mini ${f} mini open cheyu`), F.ruleIntent(`mini ${f} mini open cheyu`)]);
 ck(`mini trail rule ${f}`, F.ruleIntent(`mini open cheyu mini ${f}`)===null, F.ruleIntent(`mini open cheyu mini ${f}`));
 // video
 ck(`video trail ${f}`, F.isCreateOrder(`video create cheyu video ${f}`)===false, F.isCreateOrder(`video create cheyu video ${f}`));
 ck(`video lead ${f}`, F.isCreateOrder(`video ${f} video create cheyu`)===true, F.isCreateOrder(`video ${f} video create cheyu`));
 ck(`video verb ${f}`, F.isCreateOrder(`video create ${f}`)===false, F.isCreateOrder(`video create ${f}`));
 ck(`reel trail ${f}`, F.isCreateOrder(`reel cheyu reel ${f}`)===false, F.isCreateOrder(`reel cheyu reel ${f}`));
 // voice
 ck(`voice trail ${f}`, F.isVoiceSaveIntent(`voice save cheyu voice ${f}`,true)===false, F.isVoiceSaveIntent(`voice save cheyu voice ${f}`,true));
 ck(`voice lead ${f}`, F.isVoiceSaveIntent(`voice ${f} voice save cheyu`,true)===true, F.isVoiceSaveIntent(`voice ${f} voice save cheyu`,true));
 ck(`voice alone ${f}`, F.isVoiceSaveIntent(`voice ${f}`,true)===false, F.isVoiceSaveIntent(`voice ${f}`,true));
 // reelsetup link
 ck(`reelsetup neg ${f}`, ex(`https://www.youtube.com/watch?v=abc ee setup cheyu ${f}`)===null, ex(`https://www.youtube.com/watch?v=abc ee setup cheyu ${f}`));
}
for(const f of forms){
 ck(`hasNegated ${f}`, F.hasNegatedOrder(`app build ${f}`)===true, F.hasNegatedOrder(`app build ${f}`));
 ck(`wholeTask neg ${f}`, F.wholeTaskIdeaStages(`shop app kavali data save avvali ${f}`)===null, F.wholeTaskIdeaStages(`shop app kavali data save avvali ${f}`));
}
ck("stop aapeyi", F.isStopIntent("aapeyi")===true, F.isStopIntent("aapeyi"));
ck("stop video aapeyyi", F.isStopIntent("video aapeyyi")===true, F.isStopIntent("video aapeyyi"));
ck("bare stop aapeyi", F.isBareStop("aapeyi")===true, F.isBareStop("aapeyi"));
ck("wholeTask positive", !!F.wholeTaskIdeaStages("shop app kavali data save avvali"), F.wholeTaskIdeaStages("shop app kavali data save avvali"));
console.log(`negforms ${pass}/${pass+fail} ${fail?"FAIL":"PASS"}`);
for(const x of fails) console.log("FAIL",x);
process.exit(fail?1:0);
