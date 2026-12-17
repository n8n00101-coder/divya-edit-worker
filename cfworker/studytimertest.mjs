// Study-timer app build failure (2026-12-13): dispatch was real, but
// the brain never got runner guidance, output tokens truncated writes,
// terminal agent jobs were never shown, and done apps were unreachable.
// REAL Worker, in-memory KV, stubbed network. Run: node cfworker/studytimertest.mjs
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails=0,passes=0; const check=(c,l,e)=>{console.log((c?"PASS ":"FAIL ")+l+(!c&&e!==undefined?" — "+JSON.stringify(e).slice(0,300):"")); c?passes++:fails++;};
const store=new Map();
const KV={async get(k){return store.get(k)??null},async put(k,v){store.set(k,String(v))},async delete(k){store.delete(k)},async list({prefix=""}={}){return{keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))}},async mget(ks){const o={};for(const k of ks)o[k]=store.get(k)??null;return o}};
let dispatches=[],brainBodies=[];
globalThis.fetch=async(url,opts)=>{const u=String(url);
 if(u.includes("generativelanguage")){brainBodies.push(JSON.parse(opts.body));return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({action:"tool",tool:"director_plan",args:{vision:"timer",steps:[{title:"write",acceptance:"html_app_check pass"}],risks:[]}})}]}}]})}
 if(u.includes("api.github.com")){dispatches.push(u);return new Response(null,{status:204})}
 if(u.includes("api.groq.com"))return Response.json({data:[]});
 return new Response("stub",{status:404})};
function user(i){const num="9198000010"+i,uid="us"+i,tok=("a"+i).padEnd(48,"0");
 store.set(`acct:${uid}`,JSON.stringify({uid,name:"T",email:`u${i}@example.com`,phone:num,pwv:1,created:1}));
 store.set(`sess:${tok}`,`a:${uid}:1`);store.set(`ph:${num}`,uid);return{num,uid,tok}}
const env={KV,APP_KEK:Buffer.alloc(32,7).toString("base64"),RUNNER_KEY:"test-runner",GH_TOKEN:"ghp_test",GH_REPO:"owner/repo",OWNERS:"910000000001",FRIENDS:"",GROQ_KEY:"",GEMINI_KEY:"test-gemini",WA_TOKEN:"x",PHONE_ID:"1"};
const worker=(await import(pathToFileURL(path.join(HERE,"divya.js")).href)).default;
async function call(m,p,body,h={}){const r=await worker.fetch(new Request("https://divya.test"+p,{method:m,headers:{"content-type":"application/json",...h},body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){},passThroughOnException(){}});const text=await r.text();let json=null;try{json=JSON.parse(text)}catch{}return{status:r.status,json,text}}
const rec=k=>{try{return JSON.parse(store.get(k)||"null")}catch{return null}};
const u=user(1), auth={authorization:`Bearer ${u.tok}`};
let r=await call("POST","/api/chat",{text:"create a study timer app",lang:"en"},auth);
check(r.json?.agent_started===true,"chat order starts real agent job",r.json);
check(dispatches.some(x=>x.includes("agent.yml")),"agent.yml dispatched (204-gated)",dispatches);
const job=r.json.agent_job, j=rec(`setupjob:${job}`);
check(/index\.html/.test(j.task)&&/html_app_check/.test(j.task)&&/Do not call publish_app/.test(j.task),"task names deliverable+check, no public publish",j.task);
// brain step gets observation + 1800 tokens
r=await call("POST",`/api/setup/runner/agentstep?job=${job}`,{goal:j.task,history:[],tools:[{name:"director_plan",desc:"plan"}],observation:"No director plan yet: call director_plan first.",instructions:"CORE"},{"x-runner-key":"test-runner"});
check(r.json?.ok&&r.json.action.tool==="director_plan","agentstep returns usable action",r.json);
const sent=JSON.stringify(brainBodies.at(-1));
check(sent.includes("RUNNER GUIDANCE")&&sent.includes("call director_plan first"),"observation reaches brain (was discarded)");
check(brainBodies.at(-1).generationConfig.maxOutputTokens===1800,"1800 output tokens, not 900",brainBodies.at(-1).generationConfig);
// done + owner output + status flag
j.state="done";j.answer="Timer built, html_app_check PASS";j.upd=Date.now();store.set(`setupjob:${job}`,JSON.stringify(j));
store.set(`agentws:${job}`,JSON.stringify({files:{"index.html":"<h1>25:00</h1>"},at:Date.now()}));
r=await call("GET","/api/setup/status?lang=en",undefined,auth);
check(r.json?.agent?.state==="done"&&r.json.agent.output?.source==="built-in-template-fallback"&&r.json.agent.reported===false,"status: done+output+unreported",r.json?.agent);
r=await call("GET",`/api/agent/output?job=${job}`,undefined,auth);
check(r.json?.ok&&r.json.html.includes("25:00")&&r.json.html.includes('id="startBtn"')&&r.json.html.includes("Built-in template fallback"),"owner opens finished app",r.json);
const v=user(2); r=await call("GET",`/api/agent/output?job=${job}`,undefined,{authorization:`Bearer ${v.tok}`});
check(r.status===404,"other user cannot read output",r.status);
// watchdog: silent cloud runner fails honestly
const w=user(3); const wj="deadjob1";
store.set(`setupjob:${wj}`,JSON.stringify({job:wj,user:w.num,provider:"agent",task:"create a study timer app",state:"running",route:"cloud",at:Date.now()-3600e3,upd:Date.now()-3600e3}));
store.set(`agentcur:${w.num}`,JSON.stringify({job:wj,at:Date.now()}));
r=await call("GET","/api/setup/status?lang=en",undefined,{authorization:`Bearer ${w.tok}`});
check(r.json?.agent?.state==="queued"&&/malli start/.test(r.json.agent.note),"silent runner -> resilience re-dispatch first (2026-12-13), not started forever",r.json?.agent);
// long order not truncated before instructions
const x=user(4); r=await call("POST","/api/chat",{text:"create a study timer app "+("with a big clear display and gentle colours ".repeat(12)),lang:"en"},{authorization:`Bearer ${x.tok}`});
const lj=rec(`setupjob:${r.json?.agent_job}`);
check(lj&&lj.task.length>600&&/html_app_check/.test(lj.task),"long order + build instructions survive",lj?.task?.length);

// fallback: failed simple app, 12-min watchdog, stopped/backend never faked
async function seeded(i,job,extra){const z=user(i);store.set(`setupjob:${job}`,JSON.stringify({job,user:z.num,provider:"agent",task:extra.task||"create a study timer app\nBuild this app itself as ONE self-contained index.html",state:extra.state||"failed",route:"cloud",at:extra.at||Date.now(),upd:Date.now(),...extra}));store.set(`agentcur:${z.num}`,JSON.stringify({job,at:Date.now()}));return{z,r:await call("GET","/api/setup/status?lang=en",undefined,{authorization:`Bearer ${z.tok}`})}}
let f=await seeded(5,"fallback1",{simpleAppOrder:"create a study timer app"});
check(f.r.json?.agent?.state==="done"&&f.r.json.agent.output?.title==="Study Timer","failed model -> checked timer fallback",f.r.json?.agent);
f=await seeded(6,"fallback2",{simpleAppOrder:"create a shopping list app",state:"running",at:Date.now()-13*60e3});
check(f.r.json?.agent?.state==="done"&&f.r.json.agent.output?.source==="built-in-template-fallback","12-min watchdog inside 25-min user window",f.r.json?.agent);
f=await seeded(7,"fallback3",{simpleAppOrder:"create a study timer app",state:"running",at:Date.now()-5*60e3});
check(f.r.json?.agent?.state==="running"&&!f.r.json.agent.output,"young running job not pre-empted",f.r.json?.agent);
f=await seeded(8,"fallback4",{simpleAppOrder:"create a study timer app",state:"stopped"});
check(f.r.json?.agent?.state==="stopped"&&!f.r.json.agent.output,"user stop never fallback",f.r.json?.agent);
f=await seeded(9,"fallback5",{task:"create a study timer app with database\nBuild this app itself as ONE self-contained index.html Requested setup: database."});
check(f.r.json?.agent?.state==="failed"&&!f.r.json.agent.output,"backend order never template-faked",f.r.json?.agent);
// UI static
const app=fs.readFileSync(path.join(HERE,"../app/app.js"),"utf8");
check(app.includes("d.browse_started || d.agent_started"),"UI polls after agent_started");
check(app.includes("agentNeedsCard")&&app.includes("agent-open")&&app.includes("App build didn't finish"),"UI terminal card + open app + honest failure");
check(!/MULTI_ACCOUNT_SETUP_DISABLED = false/.test(fs.readFileSync(path.join(HERE,"divya.js"),"utf8")),"six loop stays disabled");
// 2026-12-14 server-reach: settled job is idempotent (no agentws
// re-read / setupjob rewrite per poll), pollers cannot die early.
const settledUpd = rec(`setupjob:${job}`).upd;
store.set(`agentws:${job}`, JSON.stringify({files:{"index.html":"<p>poison</p>"},at:Date.now()}));
r=await call("GET","/api/setup/status?lang=en",undefined,auth);
check(r.json?.agent?.state==="done"&&r.json.agent.output?.source==="built-in-template-fallback","settled done+output survives poisoned workspace (idempotent reconcile)",r.json?.agent);
check(rec(`setupjob:${job}`).upd===settledUpd,"settled job not rewritten on status poll",{settledUpd,now:rec(`setupjob:${job}`).upd});
const appJs=fs.readFileSync(path.join(HERE,"../app/app.js"),"utf8");
check(appJs.includes("setupPollGen")&&appJs.includes("chatPollGen"),"pollers supersede orphans (generation guard)");
check(!appJs.includes("fails >= 5) stop"),"5 server failures no longer kill job polling");
check(appJs.includes('state === "stalled" || d.stalled) && !agentNeedsCard(d.agent)'),"stalled setup cannot kill agent polling");
check((appJs.includes("35 * 60000")||appJs.includes("35 * 6e4"))&&!appJs.includes("++tries > 90"),"video poll cap is 35min time, not ~15min tries");

// 2026-12-14 root: v227 light agent/status returned a PLAIN OBJECT from
// appApi; Workers fetch must return a Response, so live it was a 1101
// every poll and the setup/status fallback could bury the card.
{
  const z=user(10);
  store.set(`setupjob:rootjob1`,JSON.stringify({job:"rootjob1",user:z.num,provider:"agent",task:"create a study timer app\nBuild this app itself as ONE self-contained index.html",simpleAppOrder:"create a study timer app",state:"running",route:"cloud",at:Date.now()-514e3,upd:Date.now()-514e3}));
  store.set(`agentcur:${z.num}`,JSON.stringify({job:"rootjob1",at:Date.now()}));
  const raw=await worker.fetch(new Request("https://divya.test/api/agent/status?lang=en",{headers:{authorization:`Bearer ${z.tok}`}}),env,{waitUntil(){},passThroughOnException(){}});
  check(raw instanceof Response,"agent/status returns a real Response (not plain object/1101)",typeof raw);
  const j=raw instanceof Response?await raw.json().catch(()=>null):null;
  check(j?.agent?.state==="done"&&j.agent.output?.type==="html","514s timer: 6-min fallback delivered via agent/status",j?.agent);
  // polling reads must not be in the 8/min heavy bucket
  let last=null; for(let i=0;i<10;i++) last=await call("GET","/api/agent/status?lang=en",undefined,{authorization:`Bearer ${z.tok}`});
  check(last.status===200&&last.json?.ok===true,"agent/status poll not heavy-rate-limited (10 reads)",last.status);
  check(appJs.includes("agentTerminal0"),"terminal agent card not buried by running setup");
}
// Word counter simple app: checked built-in fallback really counts.
{
  const z=user(11);
  store.set(`setupjob:wordjob1`,JSON.stringify({job:"wordjob1",user:z.num,provider:"agent",task:"build a small private word counter plugin app\nBuild this app itself as ONE self-contained index.html",simpleAppOrder:"build a small private word counter plugin app",state:"running",route:"cloud",at:Date.now()-7*60e3,upd:Date.now()}));
  store.set(`agentcur:${z.num}`,JSON.stringify({job:"wordjob1",at:Date.now()}));
  let rr=await call("GET","/api/agent/status?lang=en",undefined,{authorization:`Bearer ${z.tok}`});
  check(rr.json?.agent?.output?.title==="Word Counter","word counter fallback title",rr.json?.agent);
  rr=await call("GET","/api/agent/output?job=wordjob1",undefined,{authorization:`Bearer ${z.tok}`});
  check(rr.json?.html?.includes(String.raw`split(/\s+/)`),"word counter regex survives template literal");
  check(rr.json?.html?.includes('id="textInput"')&&rr.json.html.includes('id="wordCount"')&&rr.json.html.includes("Built-in template fallback"),"word counter output has input+count+honest label");
}

{
  const z=user(12);
  store.set(`setupjob:donejob1`,JSON.stringify({job:"donejob1",user:z.num,provider:"agent",task:"build a word counter app",state:"done",answer:"done",route:"cloud",at:Date.now(),upd:Date.now(),output:{type:"html",title:"Word Counter",source:"agent",name:"index.html"}}));
  store.set(`agentcur:${z.num}`,JSON.stringify({job:"donejob1",at:Date.now()}));
  const rr=await call("POST","/api/chat",{text:"make a 30 second short video on why sleep helps memory with captions",lang:"en"},{authorization:`Bearer ${z.tok}`});
  check(!/Agent job done/.test(rr.json?.reply||""),"finished agent does not swallow new video order",rr.json);
}
{
  const z=user(13); store.set(`jobown:vidjob1`,z.num);
  store.set(`res:vidjob1`,new Uint8Array([0,1,2,3,4,5,6,7,8,9]).buffer);
  const raw=await worker.fetch(new Request("https://divya.test/api/result?job=vidjob1",{headers:{authorization:`Bearer ${z.tok}`,range:"bytes=2-5"}}),env,{waitUntil(){},passThroughOnException(){}});
  const bytes=[...new Uint8Array(await raw.arrayBuffer())];
  check(raw.status===206&&raw.headers.get("content-range")==="bytes 2-5/10"&&bytes.join(",")==="2,3,4,5","video result Range 206 slice",{status:raw.status,bytes});
}
console.log(`\n${passes} pass, ${fails} fail`); process.exit(fails?1:0);
