// dec21: multicloud (Render/Railway) mini task queued unte setup/status
// not-started/active-false cheppakudadhu — ye unfinished task unna running.
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const fn = src.match(/function phoneTaskLive[\s\S]*?\n}\n/)[0];
const phoneTaskLive = new Function(fn + "; return phoneTaskLive;")();
let pass=0,fail=0; const T=(n,c)=>{if(c){pass++;console.log("PASS",n)}else{fail++;console.log("FAIL",n)}};
T("queued multicloud live", phoneTaskLive({state:"queued",kind:"multicloud"})===true);
T("running live", phoneTaskLive({state:"running"})===true);
T("done not live", phoneTaskLive({state:"done"})===false);
T("failed not live", phoneTaskLive({state:"failed"})===false);
T("null not live", phoneTaskLive(null)===false);
T("status state uses phoneTask", src.includes('if (serverTask || phoneTaskLive(phoneTask)) state = "running"'));
T("status active includes phoneTask", src.includes("serverTask || keysTask || phoneTask"));
T("status returns phoneTask", src.includes("phoneTask: phoneTask ? sixPhoneTaskPublic(phoneTask) : null"));
T("scan captures any kind", src.includes("if (phoneTaskLive(t)) { if (!phoneTask) phoneTask = t;"));
console.log(`${pass}/${pass+fail}`); process.exit(fail?1:0);
