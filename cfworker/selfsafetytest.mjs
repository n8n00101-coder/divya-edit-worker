// Self-safety (Ajju 2026-12-22): mundhu jagratha — warning/critical
// lone fallback/shift, death varaku wait kaadhu; users ki limits
// theliyavu. Rig: real worker health + real api_pool early shift.
import path from "node:path"; import { pathToFileURL } from "node:url"; import fs from "node:fs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let pass=0, fail=0; const check=(c,l,x)=>{console.log((c?"PASS ":"FAIL ")+l+(c?"":" "+JSON.stringify(x||""))); c?pass++:fail++;};
const store=new Map(); let probePuts=0, kvGets=0;
const KV={async get(k){kvGets++;return store.has(k)?store.get(k):null;},async put(k,v){if(k==="health:probe")probePuts++;store.set(k,String(v));},async delete(k){store.delete(k);},async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};},async mget(ks){const o={};for(const k of ks)o[k]=store.has(k)?store.get(k):null;return o;}};
const doStore=new Map();
const STATE={idFromName:()=>"id",get:()=>({fetch:async(u,o)=>{const b=JSON.parse(o.body);if(b.op==="get")return Response.json({v:doStore.has(b.key)?doStore.get(b.key):null});if(b.op==="put"||b.op==="putnx"){if(b.op==="put"||!doStore.has(b.key))doStore.set(b.key,b.value);return Response.json({ok:true});}if(b.op==="del"){doStore.delete(b.key);return Response.json({ok:true});}if(b.op==="list")return Response.json({keys:[...doStore.keys()].filter(k=>k.startsWith(b.prefix||"")).map(name=>({name}))});if(b.op==="mget"){const v={};for(const k of b.keys)if(doStore.has(k))v[k]=doStore.get(k);return Response.json({v});}return Response.json({ok:true});}})};
const env={KV,STATE,AI:{},APP_KEK:Buffer.alloc(32,7).toString("base64"),RUNNER_KEY:"t",GH_TOKEN:"t",GH_REPO:"o/r",OWNERS:"910000000001"};
const worker=(await import(pathToFileURL(path.join(HERE,"divya.js")).href)).default;
const ctx={waitUntil(){}};
let r=await worker.fetch(new Request("https://x.workers.dev/api/health-state"),env,ctx);
let d=await r.json();
check(r.status===200&&d.ok===true,"health ok",d);
check(d.selfSafety&&d.selfSafety.level==="ok"&&d.selfSafety.headroomPct>90,"meter level ok + headroom",d.selfSafety);
r=await worker.fetch(new Request("https://x.workers.dev/api/health-state"),env,ctx); d=await r.json();
check(probePuts<=1,"burn cut: probe put okkasari (hourly)",probePuts);
// pool early shift on critical (before death: health ok:true + critical)
const poolMod=await import(pathToFileURL(path.join(HERE,"../app/api_pool.js")).href);
const {createJulieApiPool}=poolMod.default||poolMod;
let t=1000000; const events=[];
const servers=[{id:"primary",name:"Server 1",bases:["https://p.test/api"]},{id:"backup",name:"Backup",bases:["https://b.test/api"]}];
const pool=createJulieApiPool({servers,now:()=>t,probeMs:1000,onStatus:e=>events.push(e),fetchImpl:async u=>{
  if(u.includes("p.test")&&u.includes("health-state"))return Response.json({ok:true,version:"v",selfSafety:{level:"critical",headroomPct:10}});
  if(u.includes("b.test")&&u.includes("health-state"))return Response.json({ok:true,version:"v",selfSafety:{level:"ok",headroomPct:90}});
  if(u.includes("b.test"))return Response.json({ok:true,reply:"sare"});
  return Response.json({ok:true,reply:"primary"});
}});
t+=2000;
const out=await pool.request("chat",{method:"POST",requiresAuth:true,authForServer:()=>"tok"});
check(out.server.id==="backup","critical lone mundhe healthy fallback ki shift",out.server);
check(!JSON.stringify(events).toLowerCase().includes("limit"),"user status lo limit maata ledhu",events);
// source gates: warning add + healthyLatest + burn cuts + simple words
const src=fs.readFileSync(path.join(HERE,"divya.js"),"utf8");
check(src.includes('ssNow.level === "warning"')&&src.includes("healthyLatest < 2"),"sweep: warning lone fallback add, healthy latest pool min 2");
check(src.includes("list-skip-burncut")&&src.includes("3600000) { // self-safety burn cut"),"burn cut: list hourly + probe put hourly");
const app=fs.readFileSync(path.join(HERE,"../app/app.js"),"utf8");
check(!app.includes("server limit ayipoyindhi")&&!app.includes("Free server limit"),"app user words: limit cheppadhu");
check(app.includes("Ready chesthunna"),"app simple maata undhi");
console.log(`\n${pass}/${pass+fail} PASS`); process.exit(fail?1:0);
