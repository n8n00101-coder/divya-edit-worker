// Email/OTP answer during setup parity (main tests dec19): a waiting
// in-chat ask (OTP / identity field / captcha) must claim ONLY its
// own answer. Orders and job controls typed while an ask is open
// (server/keys/app setup, allow/decline, status, skip/resume/retry/
// repeat, negated orders) flow on untouched; a labelled code
// ("otp 123456") still reaches the OTP ask; a wrong-kind value
// (email while OTP/name waits, bare code while email waits) is not
// consumed; a stale/delivered chain ask never blocks a live browse
// ask. Extracts real functions. Run: node awaitroutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const fn = n => grab(new RegExp(`(?:async )?function ${n}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
const WA = ["groq","openrouter","gemini","cloudflare","cohere","together","sambanova","fireworks","cerebras","nvidia","mistral","ai21","voyage","tavily","serper","exa","deepgram","assemblyai","elevenlabs","stability","jina","kaggle","pexels"];
const code = [
 `const WA_SETUP_PROVIDERS=${JSON.stringify(WA)}; const SETUP_PROVIDERS={supabase:{name:"Supabase"},browse:{name:"the site"},${WA.map(p=>p+":{name:'"+p+"'}").join(",")}}; const SETUP_PROVIDER_ALIASES={'ai studio':'gemini','google ai studio':'gemini','hugging face':'huggingface'};`,
 "const signinRoutePlan = () => []; const captchaFallbackChain = () => [];",
 grab(/const PLUGIN_STYLES = \{[^}]*\};/), grab(/const PLUGIN_TOOLS = \{[^}]*\};/),
 fn("setupProviderInText"), fn("pluginNameInText"),
 grab(/const CHAT_CONSENT_SCOPE = \{[^}]*\};/),
 fn("scopedChatConsent"), fn("keysProvidersForIntent"), fn("explicitChatIntent"),
 fn("taskSurfaceRoute"), fn("screenTaskOrder"),
 src.slice(src.indexOf("function uploadTargets"), src.indexOf("function topicQuery")),
 fn("isCreateOrder"), fn("isVoiceSaveIntent"),
 "const waOpenSendIntent = () => null; const rremIntent = () => null;",
 fn("ruleIntent"),
 grab(/const STOP_PROD_RX = [^;]+;/), fn("isNegatedStop"), fn("isStopIntent"), fn("isBareStop"), fn("waStopKind"),
 fn("normTe"), fn("isNoVideoEditOrder"), fn("hasNegatedOrder"),
 grab(/const SETUP_Q_RX = [^;]+;/), fn("isSetupQuestion"),
 fn("waStateKind"), grab(/const WA_CONN_SERVICES = [^;]+;/), fn("waConnKind"), fn("waCountKind"),
 fn("waStatusKind"), fn("waRetryKind"),
 grab(/const WA_PROVIDER_RX = [^;]+;/),
 fn("negAfterMention"), fn("waSkipKind"), fn("waRunRestKind"), fn("waResumeKind"), fn("waRepeatKind"),
 fn("parseRec"),
 grab(/const WA_ALLOW_RX = [^;]+;/),
 grab(/const PEND_NEW_KINDS = \[[^\]]*\];/), fn("pendKindsInText"),
 fn("allowKindsInText"), fn("isAllowDecline"), fn("isAllowAffirmation"), fn("kindStatusKind"),
 fn("isDeployOrder"), fn("isBrowseOrder"),
 "const browseJobFor=async()=>globalThis.__st.browse||null;",
 fn("liveAwaiting"), fn("isAwaitingNonAnswer"), fn("otpCodeInText"), fn("redactAwaitingAnswer"),
 fn("awaitingJobFor"), fn("setupDeliverUserInput"), fn("setupAwaitingReply"),
].join("\n");
const F = new Function(code + "; return {setupAwaitingReply,awaitingJobFor,setupDeliverUserInput,redactAwaitingAnswer,otpCodeInText}")();
let pass = 0, fail = 0; const fails = [];
const ck = (n, c, got) => { if (c) pass++; else { fail++; fails.push(n + " got " + JSON.stringify(got)); } };
const kv = () => { const m = new Map(); return { m, get: async k => m.has(k) ? m.get(k) : null, put: async (k,v) => m.set(k,v), delete: async k => m.delete(k) }; };
// one paused chain job carrying the given ask; returns reply + stored userInput
async function ask(aw, text, extra = {}) {
  const env = { KV: kv() }; globalThis.__st = {};
  const job = { state: "paused", provider: aw.provider || "groq", awaiting: { id: "a1", provider: "groq", expires: Date.now() + 600000, ...aw }, ...extra };
  await env.KV.put("setupchain:u1", JSON.stringify({ current: "j1" }));
  await env.KV.put("setupjob:j1", JSON.stringify(job));
  const r = await F.setupAwaitingReply(env, { n: "u1" }, text, "te");
  const after = JSON.parse(await env.KV.get("setupjob:j1"));
  return { r, ui: after.userInput || null };
}
const NONANSWERS = ["server setup cheyu","keys setup cheyu","app build cheyu","supabase setup cheyu","server delete cheyu","allow cheyu","allow vaddu","sare cheyu","status enti","server status enti","groq skip cheyu","continue cheyu","resume cheyu","retry cheyu","malli cheyu","repeat cheyu","video cheyyaku","app build vaddu","keys vaddu","plugin install cheyu","youtube upload cheyu"];
// field asks (name/email/phone) never consume orders/controls
for (const field of ["name","email","phone"])
  for (const s of NONANSWERS) {
    const x = await ask({ kind: "field", field }, s);
    ck(`field/${field} nonanswer ${s}`, x.r === null && x.ui === null, x);
  }
// captcha ask never consumes orders/controls either
for (const s of NONANSWERS) {
  const x = await ask({ kind: "captcha", attempts: 1 }, s);
  ck(`captcha nonanswer ${s}`, x.r === null && x.ui === null, x);
}
// real field answers still land
for (const [field, val] of [["name","Ajju Kumar"],["email","ajju.test@example.com"],["phone","9876543210"],["phone","+91 98765 43210"]]) {
  const x = await ask({ kind: "field", field }, val);
  ck(`field/${field} answer ${val}`, !!x.r && x.ui && x.ui.value.replace(/\s/g,"") === val.replace(/\s/g,""), x);
}
// wrong-kind values are not consumed
for (const [aw, s] of [
  [{ kind: "otp" }, "ajju.test@example.com"],
  [{ kind: "field", field: "name" }, "ajju.test@example.com"],
  [{ kind: "field", field: "name" }, "123456"],
  [{ kind: "field", field: "email" }, "123456"],
  [{ kind: "field", field: "email" }, "9876543210"],
  [{ kind: "field", field: "phone" }, "ajju.test@example.com"],
  [{ kind: "captcha", attempts: 1 }, "ajju.test@example.com"],
]) {
  const x = await ask(aw, s);
  ck(`wrongkind ${aw.kind}/${aw.field||""} ${s}`, x.r === null && x.ui === null, x);
}
// OTP: bare, spaced and labelled codes land; non-codes flow on
for (const s of ["123456","123 456","otp 123456","code: 123456","123456 otp","naa otp 123456","OTP code 1234"]) {
  const x = await ask({ kind: "otp" }, s);
  ck(`otp answer ${s}`, !!x.r && x.ui && /^\d{4,8}$/.test(x.ui.value), x);
}
for (const s of ["server setup cheyu","allow cheyu","status enti","otp vaddu","code cheppaku"]) {
  const x = await ask({ kind: "otp" }, s);
  ck(`otp nonanswer ${s}`, x.r === null && x.ui === null, x);
}
// captcha real answers still land (word, digits, raadhu)
for (const s of ["traffic light","7","raadhu","rendu cars unnayi"]) {
  const x = await ask({ kind: "captcha", attempts: 1 }, s);
  ck(`captcha answer ${s}`, !!x.r && !!x.ui, x);
}
// stale / delivered / non-paused chain ask must not block a live browse ask
async function browseFallback(chainJob) {
  const env = { KV: kv() };
  await env.KV.put("setupchain:u1", JSON.stringify({ current: "j1" }));
  await env.KV.put("setupjob:j1", JSON.stringify(chainJob));
  globalThis.__st = { browse: { job: "b1", state: "paused", provider: "browse", awaiting: { id: "ba1", kind: "otp", provider: "browse", expires: Date.now() + 600000 } } };
  await env.KV.put("setupjob:b1", JSON.stringify(globalThis.__st.browse));
  const r = await F.setupAwaitingReply(env, { n: "u1" }, "654321", "te");
  const b = JSON.parse(await env.KV.get("setupjob:b1"));
  return { r, ui: b.userInput || null };
}
for (const [name, job] of [
  ["expired", { state: "paused", awaiting: { id: "a1", kind: "otp", provider: "groq", expires: Date.now() - 1000 } }],
  ["delivered", { state: "paused", awaiting: { id: "a1", kind: "otp", provider: "groq", expires: Date.now() + 600000 }, userInput: { value: "111111", askId: "a1", at: Date.now() } }],
  ["running", { state: "running", awaiting: { id: "a1", kind: "otp", provider: "groq", expires: Date.now() + 600000 } }],
]) {
  const x = await browseFallback(job);
  ck(`browse fallback ${name}`, !!x.r && x.ui && x.ui.value === "654321", x);
}
// live chain ask still wins over browse
{
  const x = await browseFallback({ state: "paused", awaiting: { id: "a1", kind: "otp", provider: "groq", expires: Date.now() + 600000 } });
  ck("chain ask wins", !!x.r && x.ui === null, x);
}
// OTP never lands in chat history (WA + app wiring)
ck("redact bare otp", F.redactAwaitingAnswer("123456") === "••••••", F.redactAwaitingAnswer("123456"));
ck("redact labelled otp", F.redactAwaitingAnswer("otp 123456") === "••••••", F.redactAwaitingAnswer("otp 123456"));
ck("redact keeps name", F.redactAwaitingAnswer("Ajju Kumar") === "Ajju Kumar", F.redactAwaitingAnswer("Ajju Kumar"));
ck("wa history redact wiring", src.includes("content: redactAwaitingAnswer(text)"), "wa");
ck("app history redact wiring", src.includes("redactAwaitingAnswer(h[li2].content)"), "app");
console.log(`awaitroutetest: ${pass}/${pass+fail} PASS`);
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
