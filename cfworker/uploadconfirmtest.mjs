// Upload/post confirm + allow parity (main tests dec19): a waiting
// upload confirm (uppend) or channel pick (uppick) must claim only
// its own answer, on WA + app chat (both land in chatUpload).
// Multi-word/labelled confirms post, declines disarm the pend (a
// later stray "sare" must not post against the owner's no), a
// wrong-platform confirm/decline keeps the pend, a named platform
// inside a both-target pend posts/declines only that one, labelled
// status/resume answer from the pend, negated privacy/title never
// patch, duplicate confirms post once, the channel pick never
// hijacks another kind's order, and an upload-named stop cancels
// only the pend. Extracts real functions; post calls are stubbed
// counters (no production upload). Run: node uploadconfirmtest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const fn = n => grab(new RegExp(`(?:async )?function ${n}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
const code = [
 "const inspectVideo = e => 'ready'; const say = async()=>{};",
 "const histGet = async(env,n,num)=> num===1?{n:1,job:'j1',state:'done',title:'T'}:null;",
 "const histFind = async()=>null; const histList = async()=>[ {n:1,title:'T',state:'done'} ];",
 "const genUploadCopy = async()=>({yt_title:'T',yt_description:'D',yt_tags:['a'],ig_caption:'C',ig_hashtags:['#x']});",
 "const gAccts = async()=>({list:[{id:'a1',yt:true,ytChannelId:'c1',ytChannel:'Chan',email:'e@x.com'}]});",
 "const ytRecheckChannel = async()=>({ok:false});",
 "const doPostYoutube = async()=>{ globalThis.__runs.yt++; if(globalThis.__delay) await new Promise(r=>setTimeout(r,30)); return globalThis.__fail?{ok:false,error:'boom'}:{ok:true,url:'https://yt/x'}; };",
 "const doPostInstagram = async()=>{ globalThis.__runs.ig++; if(globalThis.__delay) await new Promise(r=>setTimeout(r,30)); return globalThis.__fail?{ok:false,error:'boom'}:{ok:true,url:'https://ig/x'}; };",
 grab(/const UPLOAD_OK_RX = [^;]+;/), grab(/const uploadRunningNow = [^;]+;/), fn("uploadPendAction"),
 src.slice(src.indexOf("function uploadTargets"), src.indexOf("function uploadConfirmText")),
 fn("parseRec"), fn("pendNewestAsk"), fn("uploadConfirmText"), fn("chatUploadPick"), fn("chatUpload"), fn("runUpload"),
 grab(/const STOP_PROD_RX = [^;]+;/), fn("isNegatedStop"), fn("isStopIntent"), fn("isBareStop"), fn("waStopKind"),
 "const cancelActiveJob = async()=>globalThis.__cxl||null; const waStopBrowserJob = async()=>globalThis.__bst||null; const stopReply = ()=> 'stopped';",
 fn("closeWholeTaskPend"), fn("wholeTaskAnswerKind"),
 grab(/const PEND_KINDS = \[[^\]]*\];/), grab(/const PEND_NEW_KINDS = \[[^\]]*\];/), fn("pendKindsInText"), fn("pendStagesInText"), fn("closeChatPend"),
 "const fullstackPlanSave=async(env,plan)=>plan;", fn("closeFullstackStage"), fn("onlyCheyyakuStop"),
 fn("disarmSetupAsks"), fn("stopKindReply"),
].join("\n");
let F;
try { F = new Function(code + "; return {chatUpload, stopKindReply}")(); }
catch(e){ console.log("EXTRACT FAIL", e.message); process.exit(2); }
const kv = () => { const m = new Map(); return { m, get: async k => m.has(k)?m.get(k):null, put: async(k,v)=>m.set(k,v), delete: async k=>m.delete(k) }; };
const PEND = targets => ({num:1,job:'j1',mediaId:'',size:0,targets,copy:{yt_title:'T',yt_description:'D',yt_tags:['a'],ig_caption:'C',ig_hashtags:['#x']},privacy:'unlisted',containerOnly:false,ytAcct:'a1',ytLabel:'Chan',ytEmail:'e@x.com',at:Date.now()});
async function run(text, {targets=null, pick=false, fail=false}={}) {
  const env={KV:kv()}; globalThis.__runs={yt:0,ig:0}; globalThis.__fail=fail; globalThis.__delay=false;
  if (targets) await env.KV.put("uppend:u1", JSON.stringify(PEND(targets)));
  if (pick) await env.KV.put("uppick:u1", JSON.stringify({num:1,targets:['yt'],privacy:'unlisted',channels:[{id:'a1',channel:'Chan',email:'e@x.com'},{id:'a2',channel:'Chan2',email:'f@x.com'}],at:Date.now()}));
  const r = await F.chatUpload(env,{n:'u1'},text,'te',{via:'wa'});
  return { r, runs:{...globalThis.__runs}, pend: await env.KV.get("uppend:u1"), pick: await env.KV.get("uppick:u1") };
}
let pass=0,fail=0; const fails=[];
const ck=(n,c,got)=>{ if(c)pass++; else {fail++; fails.push(n+" got "+JSON.stringify(got));} };
// confirm variants on yt pend: run once, pend cleared
for (const s of ["cheyu","sare","ok","yes","avunu","upload cheyu","post cheyu","sare cheyu","ok cheyu","allow","allow cheyu","avunu cheyu","confirm","confirm cheyu","upload confirm cheyu","youtube upload cheyu","youtube lo upload cheyu","sare upload cheyu","okay cheyu","haan cheyu","proceed","go ahead","upload cheyyi","cheyu upload cheyu","yes upload cheyu","confirm: upload cheyu"]) {
  const x=await run(s,{targets:['yt']});
  ck("confirm yt: "+s, x.runs.yt===1 && x.runs.ig===0 && !x.pend, x);
}
// ig pend confirm labelled ig
for (const s of ["instagram post cheyu","instagram lo post cheyu","sare post cheyu","allow post cheyu"]) {
  const x=await run(s,{targets:['ig']});
  ck("confirm ig: "+s, x.runs.ig===1 && x.runs.yt===0 && !x.pend, x);
}
// decline variants: no run, pend cleared, reply
for (const s of ["vaddu","ledhu","upload vaddu","upload cheyyaku","post cheyyaku","cheyyaku","youtube upload vaddu","video 1 upload cheyyaku","sare kaadhu","ok kaadhu","allow vaddu","upload aapu","upload cancel cheyu","cancel","aapu","don't upload","upload cheyyoddu"]) {
  const x=await run(s,{targets:['yt']});
  ck("decline yt: "+s, x.runs.yt===0 && x.runs.ig===0 && !x.pend && !!x.r, x);
}
// wrong-kind confirm: no run, pend kept
for (const s of ["instagram post cheyu","instagram lo post cheyu","ig confirm cheyu"]) {
  const x=await run(s,{targets:['yt']});
  ck("wrongkind yt-pend: "+s, x.runs.yt===0 && x.runs.ig===0 && !!x.pend && !!x.r, x);
}
for (const s of ["youtube upload cheyu","youtube lo upload cheyu"]) {
  const x=await run(s,{targets:['ig']});
  ck("wrongkind ig-pend: "+s, x.runs.yt===0 && x.runs.ig===0 && !!x.pend && !!x.r, x);
}
{ const x=await run("instagram post vaddu",{targets:['yt']}); ck("wrongkind decline keeps pend", x.runs.yt===0 && !!x.pend && !!x.r, x); }
{ const x=await run("instagram post vaddu",{targets:['yt','ig']}); ck("partial decline ig keeps yt", x.runs.ig===0 && x.pend && JSON.parse(x.pend).targets.join()==='yt', x); }
{ const x=await run("youtube upload cheyu",{targets:['yt','ig']}); ck("partial confirm yt keeps ig", x.runs.yt===1 && x.runs.ig===0 && x.pend && JSON.parse(x.pend).targets.join()==='ig', x); }
// other-kind allow flows on (null), pend kept
for (const s of ["server setup allow cheyu","app build allow cheyu","keys allow cheyu","supabase allow cheyu"]) {
  const x=await run(s,{targets:['yt']});
  ck("otherkind allow flow: "+s, x.r===null && !!x.pend && x.runs.yt===0, x);
}
// status during confirm: no run, pend kept, not a fresh confirm re-arm w/ changed copy (reply null or status-ish)
for (const s of ["upload status enti","youtube upload status enti","upload ayindha","youtube upload ayindha"]) {
  const x=await run(s,{targets:['yt']});
  ck("status yt: "+s, x.runs.yt===0 && !!x.pend && (x.r===null || /status|wait|confirm|cheyu/i.test(x.r.reply)) && !(x.r && /Video 1 —/.test(x.r.reply)), x);
}
// resume/continue during confirm: re-show summary, no run, pend kept
for (const s of ["resume cheyu","upload resume cheyu","continue cheyu"]) {
  const x=await run(s,{targets:['yt']});
  ck("resume yt: "+s, x.runs.yt===0 && !!x.pend && !!x.r && /cheyu/.test(x.r.reply), x);
}
// privacy corrections
{ const x=await run("private cheyu",{targets:['yt']}); ck("privacy private patch", x.runs.yt===0 && x.pend && JSON.parse(x.pend).privacy==='private', x); }
{ const x=await run("public vaddu private cheyu",{targets:['yt']}); ck("privacy public vaddu private", x.runs.yt===0 && x.pend && JSON.parse(x.pend).privacy==='private', x); }
{ const x=await run("private vaddu",{targets:['yt']}); ck("privacy private vaddu keeps", x.runs.yt===0 && x.pend && JSON.parse(x.pend).privacy==='unlisted', x); }
{ const x=await run("title marchu: Kotha Title",{targets:['yt']}); ck("title patch", x.runs.yt===0 && x.pend && JSON.parse(x.pend).copy.yt_title==='Kotha Title', x); }
{ const x=await run("title marchu vaddu",{targets:['yt']}); ck("title vaddu no patch", x.runs.yt===0 && x.pend && JSON.parse(x.pend).copy.yt_title==='T', x); }
// duplicate after success: labelled confirm -> no-waiting reply, no run; bare -> null flow
for (const s of ["upload cheyu","post cheyu"]) {
  const x=await run(s,{});
  ck("nothing pending labelled: "+s, x.runs.yt===0 && !!x.r && /wait|ledhu|ledu/i.test(x.r.reply), x);
}
for (const s of ["cheyu","sare","allow","allow cheyu"]) {
  const x=await run(s,{});
  ck("nothing pending bare flow: "+s, x.r===null && x.runs.yt===0, x);
}
// concurrent duplicate confirm: one run only
{
  const env={KV:kv()}; globalThis.__runs={yt:0,ig:0}; globalThis.__fail=false; globalThis.__delay=true;
  await env.KV.put("uppend:u1", JSON.stringify(PEND(['yt'])));
  const [a,b]=await Promise.all([F.chatUpload(env,{n:'u1'},'cheyu','te',{via:'wa'}),F.chatUpload(env,{n:'u1'},'cheyu','te',{via:'app'})]);
  ck("concurrent duplicate one run", globalThis.__runs.yt===1, {runs:globalThis.__runs,a,b});
  globalThis.__delay=false;
}
// failed upload keeps pend, retry cheyu runs again
{
  const env={KV:kv()}; globalThis.__runs={yt:0,ig:0}; globalThis.__fail=true; globalThis.__delay=false;
  await env.KV.put("uppend:u1", JSON.stringify(PEND(['yt'])));
  await F.chatUpload(env,{n:'u1'},'cheyu','te',{via:'wa'});
  const kept=await env.KV.get("uppend:u1");
  globalThis.__fail=false;
  await F.chatUpload(env,{n:'u1'},'cheyu','te',{via:'wa'});
  ck("fail keeps pend + retry", !!kept && globalThis.__runs.yt===2 && !(await env.KV.get("uppend:u1")), {kept:!!kept,runs:globalThis.__runs});
}
// channel pick pending
{ const x=await run("2",{pick:true}); ck("pick number", !!x.pend && !x.pick, x); }
for (const s of ["vaddu","upload vaddu","cancel","cheyyaku"]) {
  const x=await run(s,{pick:true});
  ck("pick decline: "+s, !x.pick && !x.pend && !!x.r && x.runs.yt===0, x);
}
for (const s of ["server setup cheyu","app build cheyu","status enti","allow cheyu","keys setup cheyu","video cheyu"]) {
  const x=await run(s,{pick:true});
  ck("pick other order flow: "+s, x.r===null && !!x.pick, x);
}

// decline then stray sare: nothing posts (the armed-pend bug)
{
  const env={KV:kv()}; globalThis.__runs={yt:0,ig:0}; globalThis.__fail=false; globalThis.__delay=false;
  await env.KV.put("uppend:u1", JSON.stringify(PEND(['yt'])));
  await F.chatUpload(env,{n:'u1'},'upload vaddu','te',{via:'wa'});
  const r2=await F.chatUpload(env,{n:'u1'},'sare','te',{via:'wa'});
  ck("decline then stray sare no post", globalThis.__runs.yt===0 && r2===null, {runs:globalThis.__runs,r2});
}
// fresh claim blocks a sequential duplicate; stale claim retries
{
  const env={KV:kv()}; globalThis.__runs={yt:0,ig:0}; globalThis.__fail=false;
  const p=PEND(['yt']); p.claimAt=Date.now();
  await env.KV.put("uppend:u1", JSON.stringify(p));
  const r=await F.chatUpload(env,{n:'u1'},'cheyu','te',{via:'app'});
  ck("fresh claim already posting", globalThis.__runs.yt===0 && !!r && /already|post avuthondi/.test(r.reply), r);
  p.claimAt=Date.now()-700000;
  await env.KV.put("uppend:u1", JSON.stringify(p));
  await F.chatUpload(env,{n:'u1'},'cheyu','te',{via:'app'});
  ck("stale claim retries", globalThis.__runs.yt===1, globalThis.__runs);
}
// privacy+confirm in one line patches only (two-step stays)
{ const x=await run("public ga upload cheyu",{targets:['yt']}); ck("privacy+confirm patch only", x.runs.yt===0 && x.pend && JSON.parse(x.pend).privacy==='public', x); }
// fresh upload order still arms a confirm, posts nothing
{ const x=await run("upload video 1 to youtube",{}); ck("fresh order arms confirm", x.runs.yt===0 && !!x.pend && !!x.r, x); }
// negated fresh order for another video keeps this pend
{ const x=await run("video 2 upload cheyyaku",{targets:['yt']}); ck("other video neg keeps pend", x.runs.yt===0 && !!x.pend, x); }
// stopKindReply: upload-named stop cancels only the pend
async function stopCase(text,{pend=false,pick=false,cxl=null,bst=null}={}) {
  const env={KV:kv()}; globalThis.__cxl=cxl; globalThis.__bst=bst;
  if(pend) await env.KV.put("uppend:u1", JSON.stringify(PEND(['yt'])));
  if(pick) await env.KV.put("uppick:u1", JSON.stringify({num:1,channels:[],at:Date.now()}));
  const r=await F.stopKindReply(env,'u1',text,'te');
  return {r, pend:await env.KV.get("uppend:u1"), pick:await env.KV.get("uppick:u1")};
}
{ const x=await stopCase("upload aapu",{pend:true}); ck("stop upload aapu clears pend", !!x.r && !x.pend, x); }
{ const x=await stopCase("post cancel cheyu",{pick:true}); ck("stop post cancel clears pick", !!x.r && !x.pick, x); }
{ const x=await stopCase("upload aapu",{}); ck("stop upload aapu no pend line", !!x.r && /wait cheyatledhu/.test(x.r), x); }
{ const x=await stopCase("aapu",{pend:true}); ck("bare aapu clears pend", !!x.r && !x.pend, x); }
{ const x=await stopCase("server setup aapu",{pend:true}); ck("kind stop keeps pend", !!x.pend, x); }
// wiring: both surfaces land in chatUpload; app bare allow/resume yield to the pend
ck("wa chatUpload wiring", src.includes('chatUpload(env, { n: user }, text, "te", { via: "wa" })'), "wa");
ck("app chatUpload wiring", src.includes('chatUpload(env, u, text, lang, { via: "app" })'), "app");
ck("app allow yields to pend", src.includes("dec19 upload-confirm parity: a bare allow"), "allow");
ck("app resume yields to pend", src.includes("dec19: resume while an upload confirm waits"), "resume");

console.log(`uploadconfirm ${pass}/${pass+fail} ${fail ? "FAIL" : "PASS"}`);
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
