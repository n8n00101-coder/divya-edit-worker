// dec20: keys mini task queued unte setup/status failed/active-false cheppakudadhu.
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const fn = src.match(/function keysQueueLive[\s\S]*?\n}\n/)[0];
const keysQueueLive = new Function(fn + "; return keysQueueLive;")();
let pass=0,fail=0; const T=(n,c)=>{if(c){pass++;console.log("PASS",n)}else{fail++;console.log("FAIL",n)}};
T("queued task live", keysQueueLive({current:"groq"}, {state:"queued"})===true);
T("running task live", keysQueueLive({current:"groq"}, {state:"running"})===true);
T("failed task not live", keysQueueLive({current:"groq"}, {state:"failed"})===false);
T("done task not live", keysQueueLive({current:"groq"}, {state:"done"})===false);
T("no current not live", keysQueueLive({current:null}, {state:"queued"})===false);
T("finished queue not live", keysQueueLive({current:"groq",finishedAt:1}, {state:"queued"})===false);
T("no task not live", keysQueueLive({current:"groq"}, null)===false);
T("status uses helper", src.includes("if (keysQueueLive(keysQueue, keysTask)) state = \"running\""));
T("status active includes keysTask", src.includes("serverTask || keysTask"));
console.log(`${pass}/${pass+fail}`); process.exit(fail?1:0);
