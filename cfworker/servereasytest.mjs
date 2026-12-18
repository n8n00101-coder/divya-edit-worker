// v235 server-setup easy fixes: token save auto-starts, one Allow
// saved/reused even while pending, direct token card, live progress,
// honest copy, one own server only. Mock KV/fetch, no network.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_servereasy.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_servereasy.mjs").href)).default;
const TOKEN = "cf-test-" + "k".repeat(32);
const store = new Map();
const KV = { async get(k){return store.has(k)?store.get(k):null;}, async put(k,v){store.set(k,String(v));}, async delete(k){store.delete(k);}, async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))};}, async mget(keys){const o={};for(const k of keys)o[k]=store.has(k)?store.get(k):null;return o;} };
const kek = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const env = { KV, APP_KEK: kek, RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "o/r", OWNERS: "919999999999", FRIENDS: "", GROQ_KEY: "", WA_TOKEN: "t", PHONE_ID: "1" };
const ctx = { ps: [], waitUntil(p){this.ps.push(Promise.resolve(p).catch(()=>{}));}, passThroughOnException(){} };
globalThis.fetch = async (url) => { const u=String(url);
  if (u.includes("/dispatches")) return new Response(null,{status:204});
  if (u.includes("/actions/workflows/setup.yml/runs")) return Response.json({workflow_runs:[]});
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({success:true,result:{status:"active"}});
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({success:true,result:[{id:"acct-test",name:"Test"}]});
  return new Response("nf",{status:404}); };
async function call(p, body, token){ const r=await worker.fetch(new Request("https://divya.test"+p,{method:"POST",headers:{"content-type":"application/json",authorization:`Bearer ${token}`},body:JSON.stringify(body)}),env,ctx); const t=await r.text(); let j=null; try{j=JSON.parse(t);}catch{} return{status:r.status,json:j,text:t}; }
let pass=0,fail=0; const check=(n,c,x="")=>{if(c){pass++;console.log("ok  ",n);}else{fail++;console.log("FAIL",n,x);}};
const tok48=()=>Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("hex");
function mkUser(ch,email){ const bare=ch.repeat(24); store.set(`acct:${bare}`,JSON.stringify({uid:bare,name:"T",email,phone:"",pphone:"",pw:"",pwv:1,created:Date.now(),google:true})); const tok=tok48(); store.set(`sess:${tok}`,`a:${bare}:1`); store.set(`em:${email}`,bare); return{bare,n:"u_"+bare,tok,email}; }
// A: Allow given, no token -> pending, Allow SAVED, reused without re-ask
const A=mkUser("a","a-easy@test.example");
let r=await call("/api/servers/provision",{consent:true},A.tok);
check("A provision no-token -> Julie mini task herself + allowSaved (A-to-Z)", r.json&&r.json.pending&&!r.json.needsToken&&r.json.phoneTask&&r.json.allowSaved===true, JSON.stringify(r.json));
check("A setupconsent saved server scope", (()=>{const c=JSON.parse(store.get(`setupconsent:${A.n}`)||"null");return c&&/server/.test(c.scope);})());
r=await call("/api/servers/provision",{},A.tok);
check("A second provision NO consent reuses Allow + same mini task (not needsAllow)", r.json&&r.json.phoneTask&&!r.json.needsAllow, JSON.stringify(r.json));
// B: token card save auto-starts one server setup
const B=mkUser("b","b-easy@test.example");
r=await call("/api/keys/save",{provider:"cloudflare",key:TOKEN,consent:true,autoStartServer:true},B.tok);
check("B token save ok + serverSetup started", r.json&&r.json.ok&&r.json.serverSetup&&r.json.serverSetup.started===true, JSON.stringify(r.json));
check("B response leaks no token", !r.text.includes(TOKEN));
const chain=JSON.parse(store.get(`setupchain:${B.n}`)||"null");
check("B chain one cloudflare, serverOnly, noAccountCreate", chain&&JSON.stringify(chain.providers)==='["cloudflare"]'&&chain.serverOnly&&chain.noAccountCreate, JSON.stringify(chain&&chain.providers));
const job=chain&&chain.current?JSON.parse(store.get(`setupjob:${chain.current}`)||"null"):null;
check("B job carries sealed-token flow", job&&job.cfToken===TOKEN&&job.provider==="cloudflare");
// C: plain save (no autoStart) unchanged — no chain
const C=mkUser("c","c-easy@test.example");
r=await call("/api/keys/save",{provider:"cloudflare",key:TOKEN,consent:true},C.tok);
check("C plain save ok, no auto chain", r.json&&r.json.ok&&!store.has(`setupchain:${C.n}`));
// static app checks
const app=readFileSync(new URL("../app/app.js",import.meta.url),"utf8");
const html=readFileSync(new URL("../app/index.html",import.meta.url),"utf8");
check("app sends autoStartServer + polls progress", /autoStartServer: true/.test(app)&&/cfSetupStarted/.test(app)&&/pollSetup\(\)/.test(app));
check("app direct token card focus, no sheet when no token", /focusCfTokenCard\(t\("cfTokenNeed"\)\)/.test(app));
check("app one Allow saved locally on tap", /saveAllowLocal\(\)/.test(app));
check("poll updates Setup screen steps live", /cur === "setup"[\s\S]{0,400}setupStepsList/.test(app));
check("token card directly under servers, before DNS", html.indexOf('id="serverPoolList"')<html.indexOf('id="cfTokenCard"')&&html.indexOf('id="cfTokenCard"')<html.indexOf('id="dnsCard"'));
check("honest copy: no fake deploy-ready claim", !/deploy without a sign-in/.test(app)&&/not ready until setup finishes/.test(app));
check("multi-account pool stays disabled, own-account backup cap 6", /MULTI_ACCOUNT_SETUP_DISABLED = true/.test(SRC)&&/cap = autoAdd \? MAX_BACKUPS : NORMAL_MAX_BACKUPS/.test(SRC));
console.log(`\nservereasytest: ${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
