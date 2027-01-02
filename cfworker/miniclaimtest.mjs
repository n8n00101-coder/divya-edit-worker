// jan1 claim fix rig: miniTaskClaimPick + miniTaskClaim lease,
// extracted from divya.js (phonetaskstatustest pattern). Rig only,
// phone/live proof kaadhu.
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const pickFn = src.match(/function miniTaskClaimPick[\s\S]*?\n}\n/)[0];
const claimFn = src.match(/async function miniTaskClaim\(env, n, claimer\) \{[\s\S]*?\n}\n/)[0];
let store = [];
let puts = 0;
const stubs = `
  async function miniExecutorStamp(env, n) {}
  async function phoneTaskScan(env, n, cap) { return store; }
  async function sixPhoneTaskPut(env, n, t) { puts++; }
`;
const { miniTaskClaimPick, miniTaskClaim } = new Function(
  "getStore", "getPuts", "setPuts",
  stubs.replace("store", "getStore()").replace("puts++", "setPuts(getPuts()+1)")
  + pickFn + claimFn
  + "; return { miniTaskClaimPick, miniTaskClaim };"
)(() => store, () => puts, v => { puts = v; });

let pass = 0, fail = 0;
const T = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };
const now = 1_000_000;
const task = (id, extra = {}) => ({ id, kind: "chat", goal: "g" + id, state: "queued", createdAt: 1, ...extra });

T("fifo oldest first", miniTaskClaimPick([task("b", { createdAt: 2 }), task("a", { createdAt: 1 })], now, "p1").id === "a");
T("paused skipped, later claimed", miniTaskClaimPick([task("a", { state: "paused" }), task("b", { createdAt: 2 })], now, "p1").id === "b");
T("done/failed/stopped skipped", miniTaskClaimPick([task("a", { state: "done" }), task("b", { state: "failed" }), task("c", { state: "stopped" })], now, "p1") === null);
T("duplicate id once", miniTaskClaimPick([task("a", { state: "done" }), task("a", { createdAt: 2 })], now, "p1") === null);
T("video-learn excluded", miniTaskClaimPick([task("a", { kind: "video-learn" })], now, "p1") === null);
T("fresh driver blocks claim", miniTaskClaimPick([task("a", { driver: "web", driverAt: now - 1000, state: "running" })], now, "p1") === null);
T("stale driver reclaimable", miniTaskClaimPick([task("a", { driver: "web", driverAt: now - 60000, state: "running" })], now, "p1").id === "a");
T("fresh lease other claimer blocked", miniTaskClaimPick([task("a", { miniClaimBy: "p2", miniClaimUntil: now + 60000 })], now, "p1") === null);
T("expired lease reclaim", miniTaskClaimPick([task("a", { miniClaimBy: "p2", miniClaimUntil: now - 1 })], now, "p1").id === "a");
T("same claimer idempotent pick", miniTaskClaimPick([task("a", { miniClaimBy: "p1", miniClaimUntil: now + 60000 })], now, "p1").id === "a");
T("paused-label priority", miniTaskClaimPick([task("a", { createdAt: 1 }), task("b", { createdAt: 2, label: "paused-captcha:x" })], now, "p1").id === "b");
T("empty queue null", miniTaskClaimPick([], now, "p1") === null);

store = [task("a")]; puts = 0;
const r1 = await miniTaskClaim({}, "u1", "native-mini-poller");
T("handler claims one", r1.ok && r1.tasks.length === 1 && r1.tasks[0].id === "a" && r1.tasks[0].goal === "ga");
T("handler lease ~120s", r1.tasks[0].leaseUntil > Date.now() + 100000);
T("handler one put", puts === 1);
const r2 = await miniTaskClaim({}, "u1", "native-mini-poller");
T("handler re-poll same task", r2.tasks.length === 1 && r2.tasks[0].id === "a");
T("handler re-poll no extra put (quota)", puts === 1);
const r3 = await miniTaskClaim({}, "u1", "other-poller");
T("handler other claimer blocked by lease", r3.tasks.length === 0);
store = [];
const r4 = await miniTaskClaim({}, "u1", "native-mini-poller");
T("handler empty tasks array", r4.ok && Array.isArray(r4.tasks) && r4.tasks.length === 0);
T("route in auth scope", src.includes('p === "mini-task/claim"') && src.indexOf('p === "mini-task/claim"') > src.indexOf("const u = await appAuth(env, req);"));
T("build bumped", src.includes('"2027-01-02-quota-shift-2"'));
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
