// dec20: keys order must not 500 when KV PUT quota (429) hits setup saves.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL(process.env.DIVYA_SRC || "./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_keys500.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_keys500.mjs").href)).default;
const store = new Map(); let quota = false;
const KV = {
  async get(k){ return store.has(k)?store.get(k):null; },
  async put(k,v){ if(quota && /^(setup|keysqueue|phonetask|chatsetupask)/.test(k)) throw new Error("KV PUT failed: 429 Too Many Requests"); store.set(k,String(v)); },
  async delete(k){ store.delete(k); },
  async list({prefix=""}={}){ return {keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))}; },
  async mget(keys){ const o={}; for(const k of keys) o[k]=store.has(k)?store.get(k):null; return o; },
};
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK:kek, RUNNER_KEY:"t", GH_TOKEN:"x", GH_REPO:"o/r", OWNERS:"919999999999", FRIENDS:"", GROQ_KEY:"", WA_TOKEN:"t", PHONE_ID:"1" };
const ctx = { waitUntil(p){ Promise.resolve(p).catch(()=>{}); }, passThroughOnException(){} };
globalThis.fetch = async () => new Response("nf",{status:404});
async function call(method,p,body,token){ const r=await worker.fetch(new Request("https://divya.test"+p,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t)}catch{} return {status:r.status,json:j}; }
let pass=0,fail=0; const ck=(n,c)=>{ c?pass++:fail++; console.log(c?"PASS":"FAIL",n); };
const su = await call("POST","/api/auth/signup",{name:"Julie Keys Test",email:"keys500@test.example",password:"Jk9testpass7",lang:"te"});
ck("signup 200", su.status===200 && !!su.json?.token);
quota = true;
const r = await call("POST","/api/chat",{text:"Naaku API keys thechukoni pettuko, anni providers, nuvve cheyu",lang:"te"},su.json.token);
console.log("order",r.status,JSON.stringify(r.json).slice(0,300));
ck("keys order not 500 under KV quota", r.status!==500);
ck("honest reply present", !!(r.json && (r.json.reply||r.json.error)));
console.log(`${pass}/${pass+fail}`); process.exit(fail?1:0);
