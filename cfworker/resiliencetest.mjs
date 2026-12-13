// Task resilience (2026-12-13): recover first, bounded, honest.
// REAL Worker, in-memory KV, stubbed network. Run: node cfworker/resiliencetest.mjs
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails=0,passes=0; const check=(c,l,e)=>{console.log((c?"PASS ":"FAIL ")+l+(!c&&e!==undefined?" — "+JSON.stringify(e).slice(0,300):"")); c?passes++:fails++;};
const store=new Map();
const KV={async get(k){return store.get(k)??null},async put(k,v){store.set(k,typeof v==="string"?v:String(v))},async delete(k){store.delete(k)},async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true}},async mget(ks){const o={};for(const k of ks)o[k]=store.get(k)??null;return o}};
let dispatches=[],ghStatus=204,brainQueue=[],brainCalls=0;
globalThis.fetch=async(url,opts)=>{const u=String(url);
 if(u.includes("generativelanguage")){brainCalls++;const t=brainQueue.length?brainQueue.shift():"garbage";return Response.json({candidates:[{content:{parts:[{text:t}]}}]})}
 if(u.includes("api.github.com")){dispatches.push({u,body:opts&&opts.body?JSON.parse(opts.body):null});return ghStatus===204?new Response(null,{status:204}):new Response("err",{status:ghStatus})}
 if(u.includes("api.groq.com"))return Response.json({data:[]});
 return new Response("stub",{status:404})};
function user(i){const num="9198000020"+String(i).padStart(2,"0"),uid="ur"+i,tok=("a"+i.toString(16)).padEnd(48,"0");
 store.set(`acct:${uid}`,JSON.stringify({uid,name:"T",email:`r${i}@example.com`,phone:num,pwv:1,created:1}));
 store.set(`sess:${tok}`,`a:${uid}:1`);store.set(`ph:${num}`,uid);return{num,uid,tok,auth:{authorization:`Bearer ${tok}`}}}
const env={KV,APP_KEK:Buffer.alloc(32,7).toString("base64"),RUNNER_KEY:"test-runner",GH_TOKEN:"ghp_test",GH_REPO:"owner/repo",OWNERS:"910000000001",FRIENDS:"",GROQ_KEY:"",GEMINI_KEY:"test-gemini",WA_TOKEN:"x",PHONE_ID:"1"};
const worker=(await import(pathToFileURL(path.join(HERE,"divya.js")).href)).default;
async function call(m,p,body,h={}){const r=await worker.fetch(new Request("https://divya.test"+p,{method:m,headers:{"content-type":"application/json",...h},body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){},passThroughOnException(){}});const text=await r.text();let json=null;try{json=JSON.parse(text)}catch{}return{status:r.status,json,text}}
const rec=k=>{try{return JSON.parse(store.get(k)||"null")}catch{return null}};
const now=Date.now(), old=now-2*3600e3;
function agent(u,job,extra={}){store.set(`setupjob:${job}`,JSON.stringify({job,user:u.num,provider:"agent",task:"create a study timer app",state:"running",route:"cloud",step:"writing",at:old,upd:old,steps:[{n:1,tool:"file_write",ok:true,result:"ok"}],...extra}));store.set(`agentcur:${u.num}`,JSON.stringify({job,at:now}))}
function video(u,job,extra={},jobRec={mode:"create",brief:"topic x",to:u.num}){store.set(`histcount:${u.num}`,"1");store.set(`hist:${u.num}:1`,JSON.stringify({n:1,job,title:"x",state:"running",pct:40,at:old,upd:old,has_result:false,src:"create",...extra}));store.set(`histjob:${job}`,`${u.num}:1`);if(jobRec)store.set(`job:${job}`,JSON.stringify(jobRec));store.set(`jobown:${job}`,u.num)}

// 1 runner death (agent): re-dispatched same id from checkpoint, not failed
let u=user(1); agent(u,"deadjob1"); dispatches=[];
let r=await call("GET","/api/setup/status?lang=en",undefined,u.auth);
check(r.json?.agent?.state==="queued"&&r.json.agent.resilience?.attempts===2,"dead agent runner -> recovered try 2/3",r.json?.agent);
check(dispatches.length===1&&dispatches[0].u.includes("agent.yml")&&dispatches[0].body.inputs.job==="deadjob1","same job id re-dispatched (idempotent)",dispatches);
check(/malli start/.test(r.json.agent.note)&&r.json.agent.task.includes("study timer"),"simple progress note + task shown on reopen",r.json.agent.note);
check(rec("setupjob:deadjob1").resilience.resume.steps===1,"checkpoint carries resume steps",rec("setupjob:deadjob1").resilience);
// 2 duplicate prevention: immediate re-read dispatches nothing
r=await call("GET","/api/setup/status?lang=en",undefined,u.auth);
check(dispatches.length===1,"second read: no duplicate dispatch",dispatches.length);
// 3 exhausted: honest terminal + refund exactly once
u=user(2); agent(u,"deadjob2",{resilience:{id:"deadjob2",stage:"retrying",attempts:3,lastError:"runner silent",nextRetry:0,resume:{},lastDispatchAt:old}});
store.set("spend:deadjob2",JSON.stringify({n:u.num,via:"pool",split:null,cost:1000,at:old,refunded:false})); dispatches=[];
r=await call("GET","/api/setup/status?lang=en",undefined,u.auth);
check(r.json?.agent?.state==="failed"&&/Tokens venakki/.test(r.json.agent.note)&&dispatches.length===0,"exhausted -> honest failed+refund, no dispatch",r.json?.agent);
check(store.get(`tokp:${u.num}`)==="1000","refund landed once",store.get(`tokp:${u.num}`));
r=await call("GET","/api/setup/status?lang=en",undefined,u.auth);
check(store.get(`tokp:${u.num}`)==="1000","no double refund");
// 4 provider 500: hard stop, one call, 60m backoff checkpointed
u=user(3); agent(u,"deadjob3"); dispatches=[]; ghStatus=500;
r=await call("GET","/api/setup/status?lang=en",undefined,u.auth); ghStatus=204;
let j3=rec("setupjob:deadjob3");
check(dispatches.length===1&&j3.state==="queued"&&j3.resilience.nextRetry>Date.now()+50*60e3,"500 -> one call, long backoff, still alive",j3.resilience);
r=await call("GET","/api/setup/status?lang=en",undefined,u.auth);
check(dispatches.length===1,"backoff window: never hammered");
// 5 due retry after backoff dispatches again
j3.resilience.nextRetry=Date.now()-1000; j3.resilience.lastDispatchAt=old; store.set("setupjob:deadjob3",JSON.stringify(j3));
r=await call("GET","/api/setup/status?lang=en",undefined,u.auth);
check(dispatches.length===2&&rec("setupjob:deadjob3").resilience.attempts===3,"due retry re-dispatched",dispatches.length);
// 6 user stop / terminal never revived
u=user(4); agent(u,"stopjob1",{state:"stopped"}); dispatches=[];
r=await call("GET","/api/setup/status?lang=en",undefined,u.auth);
check(r.json?.agent?.state==="stopped"&&dispatches.length===0,"user stop wins forever");
// 7 bad model replies: garbage -> unlisted tool -> good (minimal) ; invalid JSON repaired
u=user(5); agent(u,"brainjob",{state:"running",upd:now});
brainQueue=["I think maybe...",JSON.stringify({action:"tool",tool:"not_offered",args:{}}),JSON.stringify({action:"tool",tool:"file_write",args:{name:"a.html"}})]; brainCalls=0;
r=await call("POST","/api/setup/runner/agentstep?job=brainjob",{goal:"app",history:[],tools:[{name:"file_write",desc:"w"}]},{"x-runner-key":"test-runner"});
check(r.json?.ok&&r.json.action.tool==="file_write"&&brainCalls===3,"garbage+unlisted tool recovered on minimal retry",{r:r.json,brainCalls});
brainQueue=['{"action":"tool","tool":"file_write","args":{"name":"a.html","content":"line1\nline2"}}'];
r=await call("POST","/api/setup/runner/agentstep?job=brainjob",{goal:"app",history:[],tools:[{name:"file_write",desc:"w"}]},{"x-runner-key":"test-runner"});
check(r.json?.ok,"invalid JSON (literal newline) repaired",r.json);
brainQueue=["x","y","z"];
r=await call("POST","/api/setup/runner/agentstep?job=brainjob",{goal:"app",history:[],tools:[{name:"file_write",desc:"w"}]},{"x-runner-key":"test-runner"});
check(r.json?.ok===false&&r.json.error==="brain","all routes unusable -> honest brain error, no fake action",r.json);
// 8 stuck video: re-dispatched same id, checkpoint in History
u=user(6); video(u,"vidjob01"); dispatches=[];
r=await call("GET","/api/videos/1",undefined,u.auth);
check(r.json?.video?.state==="editing"&&r.json.video.resilience?.attempts===2&&dispatches.length===1&&dispatches[0].body.inputs.job==="vidjob01","stuck video recovered same id",{v:r.json?.video,d:dispatches.length});
// 9 public-effect job never auto-repeated
u=user(7); video(u,"ytjob001",{},{mode:"ytupload",to:u.num}); dispatches=[];
r=await call("GET","/api/videos/1",undefined,u.auth);
check(dispatches.length===0&&r.json?.video?.state==="failed","ytupload never auto-re-dispatched (no duplicate public post)",r.json?.video);
// 10 runner-reported timeout: scheduled retry, not failed; deterministic stays failed
u=user(8); video(u,"vidjob02",{upd:now,state:"running"});
r=await call("POST","/api/runner/state?job=vidjob02",{state:"failed",note:"network timeout fetching footage 503"},{"x-runner-key":"test-runner"});
check(r.json?.retrying===true&&rec(`hist:${u.num}:1`).state==="editing"&&rec(`hist:${u.num}:1`).resilience.nextRetry>Date.now(),"transient runner failure -> checkpointed retry",r.json);
u=user(9); video(u,"vidjob03",{upd:now,state:"running"});
r=await call("POST","/api/runner/state?job=vidjob03",{state:"failed",note:"script invalid: no scenes"},{"x-runner-key":"test-runner"});
check(rec(`hist:${u.num}:1`).state==="failed","deterministic failure stays honest terminal",rec(`hist:${u.num}:1`));
// 11 cancelled video not revived; missing resume record not invented
u=user(10); video(u,"vidjob04"); store.set("cancel:vidjob04","1"); dispatches=[];
r=await call("GET","/api/videos/1",undefined,u.auth);
check(dispatches.length===0,"cancel flag blocks recovery");
u=user(11); video(u,"vidjob05",{},null); dispatches=[];
r=await call("GET","/api/videos/1",undefined,u.auth);
check(dispatches.length===0&&r.json?.video?.state==="failed","no resume data -> honest failed, nothing invented");
// 12 cron sweep recovers with app closed (scheduled handler)
u=user(12); agent(u,"cronjob1"); dispatches=[];
let waits=[]; await worker.scheduled({scheduledTime:Date.now()},env,{waitUntil(p){waits.push(Promise.resolve(p).catch(()=>{}))}});
await Promise.all(waits);
check(dispatches.some(d=>d.body&&d.body.inputs&&d.body.inputs.job==="cronjob1"),"cron sweep recovers stuck agent, app closed",dispatches.map(d=>d.body));
// static guards
const src=fs.readFileSync(path.join(HERE,"divya.js"),"utf8"), app=fs.readFileSync(path.join(HERE,"../app/app.js"),"utf8");
check(src.includes("MULTI_ACCOUNT_SETUP_DISABLED = true"),"six/multi-account stays disabled");
check(app.includes("offlineQueue")&&app.includes("agentNeedsCard"),"web UI: offline queue + agent card on reopen exist");
check(!/console\.log\([^)]*(GH_TOKEN|resilience)/.test(src),"no credentials in resilience logs");
console.log(`\n${passes} pass, ${fails} fail`); process.exit(fails?1:0);
