// AgentMail one-provider route (dec21): "AgentMail okkate target...
// vere provider vaddu" => queue total 1, setup-runner dispatch.
// Run: node cfworker/agentmailtest.mjs
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_agentmail.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_agentmail.mjs").href)).default;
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
const su=await call("POST","/api/auth/signup",{name:"Julie Keys Test",email:"agentmail-test@example.test",password:"Test-pass-12345",lang:"te"});
ck("signup 200",su.status===200&&!!(su.json&&su.json.token),su.text.slice(0,200));
const order=await call("POST","/api/chat",{text:"AgentMail okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu",lang:"te"},su.json.token);
ck("agentmail order setup-runner started",order.json&&order.json.executor==="setup-runner"&&order.json.setup_started===true,JSON.stringify(order.json).slice(0,400));
ck("queue total 1 current agentmail",order.json&&order.json.keysQueue&&order.json.keysQueue.total===1&&order.json.keysQueue.current==="agentmail",JSON.stringify(order.json&&order.json.keysQueue));
ck("dispatch provider agentmail",dispatchInputs&&dispatchInputs.provider==="agentmail",JSON.stringify(dispatchInputs));
ck("reply honest agentmail",order.json&&/AgentMail okkate target/.test(order.json.reply||""),order.json&&order.json.reply);
ck("KEYPROV+KEYLIST+SETUP wired in source",SRC.includes('agentmail: { name: "AgentMail", test:')&&SRC.includes('["agentmail", "AgentMail"]')&&SRC.includes('flow: "agentmail"'));
// dec22 agentmail-feed: runner result inbox_id must be saved durably,
// and a later Groq job (no Gmail grant) must use that mailbox as its
// signup email so verification mail lands where Julie can read it.
const jobId = dispatchInputs && dispatchInputs.job;
ck("dispatch has job id", !!jobId, JSON.stringify(dispatchInputs));
const rr = await call("POST", "/api/setup/runner/result?job=" + jobId, { provider: "agentmail", status: "done", inbox_id: "julie-test123@agentmail.to" }, "", { "x-runner-key": "test-runner" });
ck("runner result ok", rr.status === 200, rr.text.slice(0, 200));
const inboxRec = [...store.entries()].find(([k]) => k.startsWith("agentmailinbox:"));
ck("inbox_id saved durably", !!inboxRec && JSON.parse(inboxRec[1]).inbox_id === "julie-test123@agentmail.to", JSON.stringify(inboxRec));
for (const p of ctx.ps) await p;
const groqOrder = await call("POST", "/api/chat", { text: "Groq okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu", lang: "te" }, su.json.token);
ck("groq order setup-runner", groqOrder.json && groqOrder.json.executor === "setup-runner", JSON.stringify(groqOrder.json).slice(0, 300));
const groqJob = [...store.entries()].filter(([k]) => k.startsWith("setupjob:")).map(([, v]) => JSON.parse(v)).find(j => j.provider === "groq");
ck("groq job gmail-connect preflight (dec22 22:34 live: agentmail inbox count 0 tries 23, silent-reject proven)", !!groqJob && groqJob.mailVia === "gmail-connect-needed", JSON.stringify(groqJob && { email: groqJob.email, mailVia: groqJob.mailVia }));
await call("POST", "/api/setup/runner/result?job=" + (dispatchInputs && dispatchInputs.job), { provider: "groq", status: "failed", reason: "rig terminal" }, "", { "x-runner-key": "test-runner" });
for (const p of ctx.ps) await p;
const cohereOrder = await call("POST", "/api/chat", { text: "Cohere okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu", lang: "te" }, su.json.token);
for (const p of ctx.ps) await p;
const cohereJob = [...store.entries()].filter(([k]) => k.startsWith("setupjob:")).map(([, v]) => JSON.parse(v)).find(j => j.provider === "cohere");
ck("cohere job gmail-connect preflight (agentmail domain silent-reject live)", !!cohereJob && cohereJob.mailVia === "gmail-connect-needed", JSON.stringify({job:cohereJob&&{email:cohereJob.email,mailVia:cohereJob.mailVia},order:cohereOrder.json}));
ck("feed fallback wired in source", SRC.includes("fetchVerifyLinkAgentMail") && SRC.includes("agentmailinbox:"));
// dec22 voyage-plus: Voyage rejects "+" alias emails live; with an
// AgentMail inbox on record the voyage job must use that inbox, and a
// plus-alias user with no inbox gets primary-email + gmail-connect pause.
await call("POST", "/api/setup/runner/result?job=" + (dispatchInputs && dispatchInputs.job), { provider: "cohere", status: "failed", reason: "rig terminal" }, "", { "x-runner-key": "test-runner" });
for (const p of ctx.ps) await p;
await call("POST", "/api/chat", { text: "Voyage okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu", lang: "te" }, su.json.token);
for (const p of ctx.ps) await p;
const voyageJob = [...store.entries()].filter(([k]) => k.startsWith("setupjob:")).map(([, v]) => JSON.parse(v)).find(j => j.provider === "voyage");
ck("voyage job gmail-connect preflight (dec23 live: agentmail inbox count 0 tries 20, silent-reject proven)", !!voyageJob && voyageJob.email === "agentmail-test@example.test" && voyageJob.mailVia === "gmail-connect-needed", JSON.stringify(voyageJob && { email: voyageJob.email, mailVia: voyageJob.mailVia }));
const su2 = await call("POST", "/api/auth/signup", { name: "Julie Voyage Test", email: "voyage-test+alias@example.test", password: "Test-pass-12345", lang: "te" });
await call("POST", "/api/chat", { text: "Voyage okkate target, nuvve account create chesi API key create chesi seal chesi verify chesi naa keys lo add cheyu, vere provider vaddu", lang: "te" }, su2.json.token);
for (const p of ctx.ps) await p;
const voyageJob2 = [...store.entries()].filter(([k]) => k.startsWith("setupjob:")).map(([, v]) => JSON.parse(v)).filter(j => j.provider === "voyage").find(j => j.email === "voyage-test@example.test");
ck("voyage plus-alias stripped + gmail-connect pause", !!voyageJob2 && voyageJob2.mailVia === "gmail-connect-needed", JSON.stringify(voyageJob2 && { email: voyageJob2.email, mailVia: voyageJob2.mailVia }));
console.log(`\nagentmailtest: ${pass} passed, ${fail} failed`); process.exit(fail?1:0);
