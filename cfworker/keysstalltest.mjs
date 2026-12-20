// dec20 loop BL: keys mini task queued forever (no mini driver) must
// stall-fail + advance; duplicate order must say waiting, not Start.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL(process.env.DIVYA_SRC || "./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_keysstall.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_keysstall.mjs").href)).default;
const store = new Map();
const KV = {
  async get(k){ return store.has(k)?store.get(k):null; },
  async put(k,v){ store.set(k,String(v)); },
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
const su = await call("POST","/api/auth/signup",{name:"Julie Keys Test",email:"keysstall@test.example",password:"Jk9testpass7",lang:"te"});
ck("signup 200", su.status===200 && !!su.json?.token);
const order={text:"Naaku API keys thechukoni pettuko, anni providers, nuvve cheyu",lang:"te"};
const r1 = await call("POST","/api/chat",order,su.json.token);
ck("order1 200 current groq", r1.status===200 && r1.json?.keysQueue?.current==="groq");
const r2 = await call("POST","/api/chat",order,su.json.token);
ck("duplicate honest waiting", /already nadusthundhi/.test(r2.json?.reply||"") && r2.json?.keysQueue?.current==="groq");
// age the queued mini task past stall window, zero steps
for (const [k,v] of store) { if (k.startsWith("phonetask:")) { const t=JSON.parse(v); if(t.keysProvider==="groq"){ t.createdAt=Date.now()-660000; store.set(k,JSON.stringify(t)); } } }
const r3 = await call("POST","/api/chat",order,su.json.token);
console.log("r3",r3.status,JSON.stringify(r3.json?.keysQueue),String(r3.json?.reply||"").slice(0,160));
ck("stalled groq failed honest", /mini open avvaledu/.test(JSON.stringify(r3.json?.keysQueue?.failed||{})));
ck("advanced to next provider", !!r3.json?.keysQueue?.current && r3.json.keysQueue.current!=="groq");
console.log(`${pass}/${pass+fail}`); process.exit(fail?1:0);
