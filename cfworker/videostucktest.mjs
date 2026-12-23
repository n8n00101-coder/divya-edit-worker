// dec23 loop1919: Love 10-min job 113 min stuck, generic status
// reply "inka tayaru avuthondi" with NO stuck honesty (kind-specific
// path had it, waJobStatusReply + videoStatusReply did not).
// Run: node cfworker/videostucktest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const fn = n => grab(new RegExp(`(?:async )?function ${n}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
const code = [
  fn("parseRec"),
  "const setupWatchdog=async()=>null;",
  "const setupPauseSkip=async()=>null;",
  "const waSetupDoneLine=()=>'DONE';",
  "const waSetupProgressLine=()=>'CHAIN';",
  "const agentJobFor=async()=>null;",
  "const agentStatusLine=()=>'AGENT';",
  "const pendLiveKinds=async()=>[];",
  "const histList=async()=>[];",
  fn("waJobStatusReply"),
  "const topicFromBrief=b=>String(b||'').slice(0,80);",
  "const specSummary=()=>'';",
  fn("videoStatusReply"),
].join("\n");
const F = new Function(code + "; return {waJobStatusReply,videoStatusReply}")();
let pass = 0, fail = 0; const fails = [];
const ck = (n, c, got) => { if (c) pass++; else { fail++; fails.push(n + " got " + JSON.stringify(got)); } };
function kv() { const s = new Map(); return { async get(k) { return s.has(k) ? s.get(k) : null; }, async put(k, v) { s.set(k, String(v)); }, async delete(k) { s.delete(k); } }; }
const OLD = Date.now() - 113 * 60000, FRESH = Date.now() - 2 * 60000;
async function wa(at) { const env = { KV: kv() }; await env.KV.put("busy:u1", "1"); await env.KV.put("appjob:u1", JSON.stringify({ at, brief: "love story long video", job: "j1" })); return F.waJobStatusReply(env, "u1"); }
ck("wa old stuck note", /aagipoyi undachu/.test(await wa(OLD)) && /113 min/.test(await wa(OLD)), await wa(OLD));
ck("wa old cancel+refund offer", /aapu/.test(await wa(OLD)) && /refund/.test(await wa(OLD)), await wa(OLD));
ck("wa fresh no stuck", !/aagipoyi/.test(await wa(FRESH)) && /tayaru avuthondi/.test(await wa(FRESH)), await wa(FRESH));
async function vs(at, lang) { return F.videoStatusReply({ KV: kv() }, "u1", lang, { hist: { state: "editing" }, at, spec: {} }, { at, brief: "love story" }, null, "status enti"); }
ck("app old stuck note te", /aagipoyi undachu/.test(await vs(OLD, "te")), await vs(OLD, "te"));
ck("app old stuck note en", /may be stuck/.test(await vs(OLD, "en")), await vs(OLD, "en"));
ck("app fresh no stuck", !/aagipoyi|stuck/.test(await vs(FRESH, "te")), await vs(FRESH, "te"));
console.log(`videostucktest: ${pass}/${pass + fail} PASS`);
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
