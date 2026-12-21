// AgentMail one-provider route (dec21): "AgentMail okkate target...
// vere provider vaddu" => queue total 1, setup-runner dispatch.
// Run: node cfworker/agentmailtest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_freekeys.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_freekeys.mjs").href)).default;
const store = new Map();
const KV = { async get(k){return store.has(k)?store.get(k):null;}, async put(k,v){store.set(k,String(v));}, async delete(k){store.delete(k);}, async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}, async mget(ks){const o={};for(const k of ks)o[k]=store.has(k)?store.get(k):null;return o;} };
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK:kek, RUNNER_KEY:"test-runner", GH_TOKEN:"ghp_test", GH_REPO:"o/r", OWNERS:"919999999999", GROQ_KEY:"gsk_"+"d".repeat(40) };
const ctx = { ps:[], waitUntil(p){this.ps.push(Promise.resolve(p).catch(()=>{}));}, passThroughOnException(){} };
let dispatchInputs=null;
globalThis.fetch = async (url, opts={}) => { const u=String(url);
  if (u.includes("/actions/workflows/setup.yml/dispatches")) { dispatchInputs=JSON.parse(opts.body).inputs; return new Response(null,{status:204}); }
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({workflow_runs:[]});
  if (u.includes("api.groq.com")) return Response.json({choices:[{message:{content:"ok"}}],data:[]});
  if (u.includes("api.agentmail.to")) return Response.json({inboxes:[]});
  return new Response("nf",{status:404}); };
async function call(method,p,body,token,headers={}){ const r=await worker.fetch(new Request("https://divya.n8n00101.workers.dev"+p,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t);}catch{} return{status:r.status,json:j,text:t}; }
let pass=0,fail=0; const ck=(n,c,x="")=>{if(c){pass++;console.log("ok  ",n);}else{fail++;console.log("FAIL",n,x);}};

const PROVS=[["OpenRouter","openrouter"],["Cohere","cohere"],["SambaNova","sambanova"],["Tavily","tavily"],["Exa","exa"],["Deepgram","deepgram"],["Resend","resend"],["Brevo","brevo"]];
for(const [name,id] of PROVS){
  dispatchInputs=null;
  const su=await call("POST","/api/auth/signup",{name:"Julie Keys Test",email:`fk-${id}@example.test`,password:"Test-pass-12345",lang:"te"});
  const order=await call("POST","/api/chat",{text:`${name} okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu`,lang:"te"},su.json.token);
  ck(`${id} order setup-runner queue1`,order.json&&order.json.executor==="setup-runner"&&order.json.keysQueue&&order.json.keysQueue.total===1&&order.json.keysQueue.current===id,JSON.stringify(order.json).slice(0,300));
  ck(`${id} dispatch+reply name`,dispatchInputs&&dispatchInputs.provider===id&&new RegExp(name.split(" ")[0]+" okkate target").test(order.json.reply||""),JSON.stringify(dispatchInputs)+" "+(order.json&&order.json.reply));
}
ck("card-wall excluded from runner-single",!/RUNNER_SINGLE_PROVIDERS = \[[^\]]*"(together|cerebras|mistral)"/.test(SRC));
console.log(`\nfreekeystest: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
