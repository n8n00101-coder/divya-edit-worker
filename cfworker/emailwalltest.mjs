// WALL-A rig: AgentMail spam-labelled verification mail must feed.
// Run: node cfworker/emailwalltest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_emailwall.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_emailwall.mjs").href)).default;
const store = new Map();
const KV = { async get(k){return store.has(k)?store.get(k):null;}, async put(k,v){store.set(k,String(v));}, async delete(k){store.delete(k);}, async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}, async mget(ks){const o={};for(const k of ks)o[k]=store.has(k)?store.get(k):null;return o;} };
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK:kek, RUNNER_KEY:"test-runner", GH_TOKEN:"ghp_test", GH_REPO:"o/r", OWNERS:"919999999999", GROQ_KEY:"gsk_"+"d".repeat(40) };
const ctx = { ps:[], waitUntil(p){this.ps.push(Promise.resolve(p).catch(()=>{}));}, passThroughOnException(){} };
let dispatchInputs=null, listUrl="";
globalThis.fetch = async (url, opts={}) => { const u=String(url);
  if (u.includes("/actions/workflows/setup.yml/dispatches")) { dispatchInputs=JSON.parse(opts.body).inputs; return new Response(null,{status:204}); }
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({workflow_runs:[]});
  if (u.includes("api.groq.com")) return Response.json({choices:[{message:{content:"ok"}}],data:[]});
  if (u.includes("api.agentmail.to") && u.includes("/messages?")) { listUrl=u;
    // spam-labelled mail: only returned because include_spam=true asked
    if (!u.includes("include_spam=true")) return Response.json({count:0,messages:[]});
    return Response.json({count:1,messages:[{message_id:"<m1@stytch.com>",from:"noreply@groq.com",subject:"Your Groq login request",timestamp:new Date().toISOString(),labels:["spam","unauthenticated"],preview:"sign in https://truncated.example/…"}]}); }
  if (u.includes("api.agentmail.to") && u.includes("/messages/")) return Response.json({message_id:"<m1@stytch.com>",from:"noreply@groq.com",subject:"Your Groq login request",text:"Sign in: https://console.groq.com/login?token=abc123",html:""});
  if (u.includes("api.agentmail.to")) return Response.json({inboxes:[{inbox_id:"julie-test123@agentmail.to"}]});
  return new Response("nf",{status:404}); };
async function call(method,p,body,token,headers={}){ const r=await worker.fetch(new Request("https://divya.n8n00101.workers.dev"+p,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t);}catch{} return{status:r.status,json:j,text:t}; }
let pass=0,fail=0; const ck=(n,c,x="")=>{if(c){pass++;console.log("ok  ",n);}else{fail++;console.log("FAIL",n,x);}};
const su=await call("POST","/api/auth/signup",{name:"Julie Keys Test",email:"emailwall-test@example.test",password:"Test-pass-12345",lang:"te"});
ck("signup",su.status===200&&!!su.json.token);
await call("POST","/api/chat",{text:"AgentMail okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu",lang:"te"},su.json.token);
const amJob=dispatchInputs.job;
await call("POST","/api/setup/runner/key?job="+amJob,{key:"am_testkey1234567890"},"",{"x-runner-key":"test-runner"});
await call("POST","/api/setup/runner/result?job="+amJob,{provider:"agentmail",status:"done",inbox_id:"julie-test123@agentmail.to"},"",{"x-runner-key":"test-runner"});
for(const p of ctx.ps) await p;
await call("POST","/api/chat",{text:"Groq okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu",lang:"te"},su.json.token);
const groqJobId=dispatchInputs.job;
ck("groq dispatched",!!groqJobId&&dispatchInputs.provider==="groq",JSON.stringify(dispatchInputs));
await call("POST","/api/setup/runner/progress?job="+groqJobId,{provider:"groq",state:"paused",step:"verify-email",status:"paused-email",reason:"email",verifyWait:true,note:"waiting"},"",{"x-runner-key":"test-runner"});
const poll=await call("GET","/api/setup/runner/job?job="+groqJobId,undefined,"",{"x-runner-key":"test-runner"});
const jobRec=[...store.entries()].filter(([k])=>k.startsWith("setupjob:")).map(([,v])=>JSON.parse(v)).find(j=>j.provider==="groq");
ck("list asked include_spam/blocked/unauthenticated",listUrl.includes("include_spam=true")&&listUrl.includes("include_blocked=true")&&listUrl.includes("include_unauthenticated=true"),listUrl);
ck("spam mail link fed to job",!!jobRec&&String(jobRec.verifyLink||"").includes("console.groq.com"),JSON.stringify(jobRec&&{state:jobRec.state,mailFetch:jobRec.mailFetch,mailDiag:jobRec.mailDiag}));
ck("mailDiag counts, no link inside",!!jobRec&&jobRec.mailDiag&&jobRec.mailDiag.count===1&&!JSON.stringify(jobRec.mailDiag).includes("token="),JSON.stringify(jobRec&&jobRec.mailDiag));
ck("source: agentmail-error distinct + cohere matcher",SRC.includes('"agentmail-error"')&&SRC.includes('cohere: { domains:'));
const setupPy=readFileSync(new URL("../setup.py",import.meta.url),"utf8");
ck("setup.py wait-cut fix",setupPy.includes("WALL-A wait-cut root")&&setupPy.includes("keys page bouncing to sign-in"));
console.log(`\nemailwalltest: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
