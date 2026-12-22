// WALL-C phone handoff rig (dec22): Exa security wall -> paused-phone
// (not terminal), one-tap message + mini task, simulated completion
// callback -> setup resumes (new dispatch). AgentMail API-first: wall
// fail must NOT phone-handoff (agent-signup API route exists).
// Run: node cfworker/phonehandofftest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_phonehandoff.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_phonehandoff.mjs").href)).default;
const store = new Map();
const KV = { async get(k){return store.has(k)?store.get(k):null;}, async put(k,v){store.set(k,String(v));}, async delete(k){store.delete(k);}, async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}, async mget(ks){const o={};for(const k of ks)o[k]=store.has(k)?store.get(k):null;return o;} };
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK:kek, RUNNER_KEY:"test-runner", GH_TOKEN:"ghp_test", GH_REPO:"o/r", OWNERS:"919999999999", GROQ_KEY:"gsk_"+"d".repeat(40) };
const ctx = { ps:[], waitUntil(p){this.ps.push(Promise.resolve(p).catch(()=>{}));}, passThroughOnException(){} };
const dispatches=[];
globalThis.fetch = async (url, opts={}) => { const u=String(url);
  if (u.includes("/actions/workflows/setup.yml/dispatches")) { dispatches.push(JSON.parse(opts.body).inputs); return new Response(null,{status:204}); }
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({workflow_runs:[]});
  if (u.includes("api.groq.com")) return Response.json({choices:[{message:{content:"ok"}}],data:[]});
  return new Response("nf",{status:404}); };
async function call(method,p,body,token,headers={}){ const r=await worker.fetch(new Request("https://divya.n8n00101.workers.dev"+p,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t);}catch{} return{status:r.status,json:j,text:t}; }
let pass=0,fail=0; const ck=(n,c,x="")=>{if(c){pass++;console.log("ok  ",n);}else{fail++;console.log("FAIL",n,String(x).slice(0,400));}};
const su=await call("POST","/api/auth/signup",{name:"Julie Keys Test",email:"phonehandoff-test@example.test",password:"Test-pass-12345",lang:"te"});
ck("signup 200",su.status===200&&!!(su.json&&su.json.token),su.text);
const order=await call("POST","/api/chat",{text:"Exa okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu",lang:"te"},su.json.token);
ck("exa order setup-runner",order.json&&order.json.executor==="setup-runner"&&order.json.setup_started===true,JSON.stringify(order.json));
const job1=dispatches.at(-1)&&dispatches.at(-1).job;
ck("dispatch exa job",!!job1&&dispatches.at(-1).provider==="exa",JSON.stringify(dispatches));
// runner hits security wall (progress first, as setup.py does)
const wall=await call("POST","/api/setup/runner/progress?job="+job1,{provider:"exa",state:"failed",step:"signup form",note:"Exa signup security challenge load avvaledu — captcha/security check wall",wall:"security-challenge",phone_handoff:true},"",{"x-runner-key":"test-runner"});
ck("wall -> paused-phone not terminal",wall.json&&wall.json.state==="paused-phone"&&!!wall.json.phoneHandoff,wall.text);
ck("handoff openUrl+message+apiFirst",wall.json.phoneHandoff.openUrl.includes("exa.ai")&&/nee own phone/i.test(wall.json.phoneHandoff.message)&&wall.json.phoneHandoff.apiFirst==="checked-none",JSON.stringify(wall.json.phoneHandoff));
ck("mini phonetask created",!!wall.json.phoneHandoff.phoneTask,JSON.stringify(wall.json.phoneHandoff));
for (const p of ctx.ps) await p;
const st=await call("GET","/api/setup/status",undefined,su.json.token);
ck("status paused-phone",st.json&&st.json.state==="paused-phone",JSON.stringify(st.json&&{state:st.json.state,phoneHandoff:st.json.phoneHandoff}));
ck("status phoneHandoff surface",!!(st.json&&st.json.phoneHandoff&&st.json.phoneHandoff.provider==="exa"),JSON.stringify(st.json&&st.json.phoneHandoff));
const chain=[...store.entries()].find(([k])=>k.startsWith("setupchain:"));
ck("chain not failed",!!chain&&!JSON.parse(chain[1]).failed.includes("exa"),chain&&chain[1].slice(0,300));
// simulated phone completion callback -> resume dispatch
const before=dispatches.length;
const done=await call("POST","/api/setup/phone-handoff/complete",{simulated:true},su.json.token);
ck("complete callback resumed",done.json&&done.json.resumed===true&&done.json.simulated===true,done.text);
ck("resume re-dispatched exa",dispatches.length>before&&dispatches.at(-1).provider==="exa"&&dispatches.at(-1).job!==job1,JSON.stringify(dispatches));
ck("handoff cleared",![...store.keys()].some(k=>k.startsWith("phonehandoff:")),[...store.keys()].join(","));
// chat phrase with no handoff must not fake resume
const chat2=await call("POST","/api/chat",{text:"ayipoyindhi",lang:"te"},su.json.token);
ck("no-handoff ayipoyindhi no fake resume",!(chat2.json&&chat2.json.intent==="phone-handoff-resume"),JSON.stringify(chat2.json).slice(0,300));
// API-first source: agentmail/cloudflare routes named
ck("api-first routes in source",SRC.includes('wallApiFirstRoute')&&SRC.includes('"agent-signup-api"')&&SRC.includes('"sealed-token-api"'));
console.log(`\nphonehandofftest: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
