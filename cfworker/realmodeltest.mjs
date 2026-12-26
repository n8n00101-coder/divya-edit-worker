// dec26 real-model cartoon wire rig: order -> REALMODEL:on stamp job.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_rmc.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_rmc.mjs").href)).default;
const store = new Map();
const KV = { async get(k){return store.has(k)?store.get(k):null;}, async put(k,v){store.set(k,String(v));}, async delete(k){store.delete(k);}, async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}, async mget(ks){const o={};for(const k of ks)o[k]=store.has(k)?store.get(k):null;return o;} };
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK:kek, RUNNER_KEY:"test-runner", GH_TOKEN:"ghp_test", GH_REPO:"o/r", OWNERS:"919999999999", GOOGLE_CLIENT_ID:"cid",
  AI:{ async run(){ return { response:"Sare, start chesa.\n[[CREATE: real-model cartoon short old ship storm, sheet first, short 30s 16:9]]" }; } } };
const ctx = { ps:[], waitUntil(p){this.ps.push(Promise.resolve(p).catch(()=>{}));}, passThroughOnException(){} };
let dispatched = [];
globalThis.fetch = async (url, opts={}) => { const u=String(url);
  if (u.includes("/actions/workflows/")) { dispatched.push(u); return new Response(null,{status:204}); }
  if (u.includes("groq") || u.includes("openai") || u.includes("chat/completions"))
    return Response.json({choices:[{message:{content:"Sare, start chesa.\n[[CREATE: real-model cartoon short old ship storm, sheet first, short 30s 16:9]]"}}]});
  return new Response("nf",{status:404}); };
async function call(method,p,body,token){ const r=await worker.fetch(new Request("https://divya.n8n00101.workers.dev"+p,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t);}catch{} return{status:r.status,json:j,text:t}; }
let pass=0,fail=0; const ck=(n,c,x="")=>{if(c){pass++;console.log("ok  ",n);}else{fail++;console.log("FAIL",n,x);}};
ck("rule in worker", SRC.includes("REAL_MODEL_CARTOON_RULE"));
ck("stamp fn in worker", SRC.includes("REALMODEL:on"));
const su = await call("POST","/api/auth/signup",{name:"RMC Test",email:"rmc@example.test",password:"Test-pass-12345",lang:"te"});
ck("signup", su.status===200 && !!(su.json&&su.json.token), su.text.slice(0,200));
const order = await call("POST","/api/chat",{text:"old ship storm cartoon short cheyu, real models tho, sheet mundhu chupinchu",lang:"te"},su.json.token);
for (const p of ctx.ps) await p;
console.log("order reply", JSON.stringify(order.json).slice(0,300));
const jobs = [...store.entries()].filter(([k])=>k.startsWith("job:")).map(([k,v])=>[k,JSON.parse(v)]);
console.log("jobs", jobs.map(([k,j])=>k+" "+String(j.brief||"").slice(0,160)));
ck("job created", jobs.length>0);
ck("REALMODEL:on stamp in brief", jobs.some(([,j])=>String(j.brief||"").includes("REALMODEL:on")));
console.log(`\n${pass} pass ${fail} fail`);
process.exit(fail?1:0);
