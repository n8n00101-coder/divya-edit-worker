// dec21 runnerattempt-17: runner auth-fail reason lands on the job record
// (key-mismatch vs never-reached), throttled, invented jobs write nothing.
// Run: node cfworker/runnerattempttest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_runnerattempt.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_runnerattempt.mjs").href)).default;
const store = new Map();
const KV = { async get(k){return store.has(k)?store.get(k):null;}, async put(k,v){store.set(k,String(v));}, async delete(k){store.delete(k);}, async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}, async mget(ks){const o={};for(const k of ks)o[k]=store.has(k)?store.get(k):null;return o;} };
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK:kek, RUNNER_KEY:"test-runner", GH_TOKEN:"ghp_test", GH_REPO:"o/r", OWNERS:"919999999999", GROQ_KEY:"gsk_"+"d".repeat(40) };
const ctx = { ps:[], waitUntil(p){this.ps.push(Promise.resolve(p).catch(()=>{}));}, passThroughOnException(){} };
globalThis.fetch = async (url, opts={}) => { const u=String(url);
  if (u.includes("/actions/workflows/setup.yml/dispatches")) return new Response(null,{status:204});
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({workflow_runs:[]});
  if (u.includes("api.groq.com")) return Response.json({choices:[{message:{content:"ok"}}],data:[]});
  return new Response("nf",{status:404}); };
async function call(method,p,body,token,headers={}){ const r=await worker.fetch(new Request("https://divya.n8n00101.workers.dev"+p,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t);}catch{} return{status:r.status,json:j,text:t}; }
let pass=0,fail=0; const ck=(n,c,x="")=>{if(c){pass++;console.log("ok  ",n);}else{fail++;console.log("FAIL",n,x);}};
const su=await call("POST","/api/auth/signup",{name:"Runner Attempt Test",email:"runnerattempt@example.test",password:"Test-pass-12345",lang:"te"});
ck("signup 200",su.status===200&&!!(su.json&&su.json.token),su.text.slice(0,200));
const order=await call("POST","/api/chat",{text:"Jina okkate target, nuvve Jina API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu",lang:"te"},su.json.token);
ck("jina order setup-runner",order.json&&order.json.executor==="setup-runner"&&order.json.keysQueue&&order.json.keysQueue.total===1,JSON.stringify(order.json).slice(0,300));
const st1=await call("GET","/api/setup/status",undefined,su.json.token);
const job=st1.json&&st1.json.current&&st1.json.current.job;
ck("current job id present, no attempt yet",!!job&&!(st1.json.current.runnerAttempt),JSON.stringify(st1.json&&st1.json.current).slice(0,300));
const bad=await call("GET",`/api/setup/runner/job?job=${job}`,undefined,null,{"x-runner-key":"wrong-key"});
ck("wrong key 403",bad.status===403,String(bad.status));
const st2=await call("GET","/api/setup/status",undefined,su.json.token);
ck("status shows key-mismatch attempt",st2.json&&st2.json.current&&st2.json.current.runnerAttempt&&st2.json.current.runnerAttempt.result==="key-mismatch"&&st2.json.current.runnerAttempt.path==="setup/runner/job",JSON.stringify(st2.json&&st2.json.current&&st2.json.current.runnerAttempt));
const before=store.size;
const inv=await call("GET","/api/setup/runner/job?job=inventedjob123",undefined,null,{"x-runner-key":"wrong-key"});
ck("invented job 403 + no KV write",inv.status===403&&store.size===before&&!store.has("setupjob:inventedjob123"),String(inv.status)+" size "+before+"->"+store.size);
const good=await call("GET",`/api/setup/runner/job?job=${job}`,undefined,null,{"x-runner-key":"test-runner"});
ck("right key still 200 job fetch",good.status===200&&good.json&&good.json.job&&good.json.job.provider==="jina",good.text.slice(0,200));
console.log(`\nrunnerattempttest: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
