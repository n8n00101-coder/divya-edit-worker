// jan1 speckit-17: phonetask scan parity (best-route c mini egress +
// d own Cloudflare). Root: speckit-11 phoneTaskScan(200) claim/status
// ki maatrame vellindhi; dedupe/control/cleanup/own-server/app-poll
// paths inka KV.list limit20/50 lexicographic window lone unnayi.
// Done/failed tasks 7d TTL tho window nimpesthe live task window
// bayata: chatPhoneTaskCreate dedupe miss -> paused-email duplicates
// malli (dec30 dedupefix root), ownServer dedupe miss -> cf-own-server
// duplicates stack, mini stop/pause live task ni choodadhu, provider
// done cleanup stale paused task ni vadilesthundhi (mini tarvatha
// claim chesthundhi), setup/servers phone-task poll active task
// kanapadadhu. Rig: source probe, network ledhu.
import fs from "node:fs";
import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const src = fs.readFileSync(path.join(HERE, "divya.js"), "utf8");
let pass = 0, fail = 0;
const T = (label, cond) => { console.log((cond ? "PASS " : "FAIL ") + label); cond ? pass++ : fail++; };

T("build speckit-17", src.includes('JULIE_BUILD = "2027-01-01-speckit-17"'));
// per-user phonetask list window inka ledhu (phoneTaskScan lopala
// limit:cap maatrame; global stuckTaskSweep cross-user vere design)
T("per-user phonetask KV.list window ledhu", !/KV\.list\(\{ prefix: `phonetask:\$\{[^}]+\}:`, limit: (20|50) \}\)/.test(src));
T("phoneTaskScan definition undhi", src.includes("async function phoneTaskScan(env, n, cap = 200)"));

const block = (startMarker, len) => { const i = src.indexOf(startMarker); return i < 0 ? "" : src.slice(i, i + len); };
T("miniControl scan", block("async function miniControlReply", 700).includes("phoneTaskScan(env, u.n, 200)"));
T("accttest mini scan", block("mini: latest phonetask record", 500).includes("phoneTaskScan(env, u.n, 200)"));
T("setup/servers phone-task poll scan", block("No id: the latest non-terminal task", 700).includes("phoneTaskScan(env, u.n, 200)"));
T("ownServer dedupe scan", block("async function ownServerPhoneTaskCreate", 1600).includes("phoneTaskScan(env, u.n, 200)"));
T("chatPhoneTaskCreate dedupe scan", block("async function chatPhoneTaskCreate", 1600).includes("phoneTaskScan(env, n, 200)"));
T("provider-done cleanup scan", block("dec30 keysroot: provider done ayina", 700).includes("phoneTaskScan(env, rec.user, 200)"));
T("video-learn task scan", block('p === "learn/video/task" && req.method === "GET"', 900).includes("phoneTaskScan(env, u.n, 200)"));
// claim path speckit-11 scan alage undhi (regression guard)
T("claim poll scan alage", src.includes("phoneTaskScan(env, u.n, 200)).filter"));

console.log(`speckit17test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
