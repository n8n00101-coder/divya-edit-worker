// Route-D gap fixes (dec21): runner callback host from dispatch origin
// (WORKER_URL binding absent), bootstrap pool/consent seed not false-fail,
// executor honesty. Run: node cfworker/routedgaptest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_routed.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_routed.mjs").href)).default;
const store = new Map();
const KV = { async get(k){return store.has(k)?store.get(k):null;}, async put(k,v){store.set(k,String(v));}, async delete(k){store.delete(k);}, async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}, async mget(ks){const o={};for(const k of ks)o[k]=store.has(k)?store.get(k):null;return o;} };
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK:kek, RUNNER_KEY:"test-runner", GH_TOKEN:"ghp_test", GH_REPO:"o/r", OWNERS:"919999999999", GROQ_KEY:"gsk_"+"d".repeat(40) }; // no WORKER_URL on purpose
const ctx = { ps:[], waitUntil(p){this.ps.push(Promise.resolve(p).catch(()=>{}));}, passThroughOnException(){} };
let dispatchInputs=null;
globalThis.fetch = async (url, opts={}) => { const u=String(url);
  if (u.includes("/actions/workflows/setup.yml/dispatches")) { dispatchInputs=JSON.parse(opts.body).inputs; return new Response(null,{status:204}); }
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({workflow_runs:[]});
  if (u.includes("api.groq.com")) return Response.json({choices:[{message:{content:"ok"}}],data:[]});
  return new Response("nf",{status:404}); };
async function call(method,p,body,token,headers={}){ const r=await worker.fetch(new Request("https://julie-backup-4.blindworld632.workers.dev"+p,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t);}catch{} return{status:r.status,json:j,text:t}; }
let pass=0,fail=0; const ck=(n,c,x="")=>{if(c){pass++;console.log("ok  ",n);}else{fail++;console.log("FAIL",n,x);}};
const su=await call("POST","/api/auth/signup",{name:"Route D Test",email:"routed@example.test",password:"Test-pass-12345",lang:"te"});
ck("signup 200",su.status===200&&!!(su.json&&su.json.token),su.text.slice(0,200));
const order=await call("POST","/api/chat",{text:"Jina okkate target. Nuvve Jina API key create chesi, seal chesi, verify chesi naa keys lo add cheyu. Vere provider vaddu.",lang:"te"},su.json.token);
ck("jina order setup-runner started",order.json&&order.json.executor==="setup-runner"&&order.json.setup_started===true,JSON.stringify(order.json).slice(0,300));
ck("dispatch worker_url = origin host (no WORKER_URL binding)",dispatchInputs&&dispatchInputs.worker_url==="https://julie-backup-4.blindworld632.workers.dev"&&dispatchInputs.provider==="jina",JSON.stringify(dispatchInputs));
const seed=await call("POST","/api/bootstrap/seed",{seed:{user:"u_owner1",acct:{email:"o@example.test",name:"",phone:""},sessTok:"",sessVal:"",keys:{},servers:JSON.stringify({servers:[{base:"https://julie-backup-4.blindworld632.workers.dev/api",name:"julie-backup-4"}]}),consent:JSON.stringify({at:Date.now(),scope:"server",email:"o@example.test"})}},null,{"x-runner-key":"test-runner"});
ck("pool/consent seed ok (no uid/session false-fail)",seed.status===200&&seed.json&&seed.json.ok===true&&seed.json.seeded.includes("servers")&&seed.json.seeded.includes("consent"),seed.text.slice(0,300));
ck("jina mini goal exact in source",SRC.includes("jina.ai/reader/")&&SRC.includes("auto-issues a free API key"));
console.log(`\nroutedgaptest: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
