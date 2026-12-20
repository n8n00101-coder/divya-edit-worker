// dec20: realistic-voice create/sample order must hit the honest
// structural route, never the brain / fake sample.
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const fn = src.match(/function voiceCreateReply[\s\S]*?\n}\n/)[0];
const voiceCreateReply = new Function(fn + "; return voiceCreateReply;")();
let pass = 0, fail = 0;
const T = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };
const hit = s => { const r = voiceCreateReply(s, "te"); return !!r && r.intent === "voicecreate" && /ready kaaledhu|not ready/.test(r.reply); };
T("live order hits honest route", hit("Naaku realistic Telugu female voice kavali, human laaga native Telugu accent tho, clear ga, nuvve create chesi oka sample voice pampu"));
T("english create hits", hit("create a realistic female voice sample for me"));
T("negated no hit", !voiceCreateReply("realistic voice create cheyyaku", "te"));
T("dont create no hit", !voiceCreateReply("don't create a voice sample", "en"));
T("video voiceover order no hit", !voiceCreateReply("ee video ki female voice tho voiceover cheyu", "te"));
T("voice save no hit", !voiceCreateReply("naa voice save cheyu", "te"));
T("voice test no hit", !voiceCreateReply("voice test cheyu", "te"));
T("plain chat no hit", !voiceCreateReply("voice bagundhi", "te"));
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
