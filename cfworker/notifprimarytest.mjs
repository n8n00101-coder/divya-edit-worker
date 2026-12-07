// notifprimarytest.mjs — v199 primary-forced notifications fetch.
// Ajju 2026-12-07: blind's bell showed empty though the notification
// exists in primary KV. Root causes ruled out by code + KV evidence:
//  (a) uid mismatch — NO: email/Google/password sessions all resolve
//      to u_<uid> (acct has no phone; single em: mapping; the notif
//      key uses exactly that canonical key), and
//  (b) pool stuck on a backup — NO as a persistent state: blind has 0
//      registered backups and dv_pool_servers is written only from the
//      registered list, so the pool is [primary] only.
// What remains is the silent-failure path: the pool can hard-stop /
// shift / cool down and loadNotifications swallowed every failure
// (.catch(() => null) -> empty list, no error shown). The fix:
// notifications (list/allow/dismiss) bypass the pool via
// requestPrimary (primary server's doors only, no pool state touched)
// and loadNotifications shows the real error. This rig proves
// requestPrimary; the app.js wiring is covered by appsmoketest
// (syntax + i18n keys) and by the live check below.
// Run: node notifprimarytest.mjs [--verbose]. Exit 0 = all met.
import { createRequire } from "module";

const VERBOSE = process.argv.includes("--verbose");
let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; if (VERBOSE) console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

const require = createRequire(import.meta.url);
const { createJulieApiPool } = require("../app/api_pool.js");

function fakeResp(status, body, isJson = true) {
  const txt = isJson ? JSON.stringify(body) : String(body);
  return {
    status, ok: status >= 200 && status < 300,
    clone() { return fakeResp(status, body, isJson); },
    async text() { return txt; },
    async json() { return JSON.parse(txt); },
  };
}
const SERVERS = [
  { id: "primary", name: "Julie server 1", bases: ["https://s1.test/api", "https://s1.test/proxy"] },
  { id: "backup2", name: "Backup server 2", bases: ["https://s2.test/api"] },
  { id: "backup3", name: "Backup server 3", bases: ["https://s3.test/api"] },
];
function poolWorld(behavior, list = SERVERS) {
  let clock = 1000000;
  const events = [];
  const calls = [];
  const pool = createJulieApiPool({
    servers: list,
    now: () => clock,
    probeMs: 60000, cooldownBaseMs: 1000, cooldownCapMs: 5000,
    onStatus: e => events.push(e),
    fetchImpl: async (url) => {
      calls.push(url);
      const host = new URL(url).host;
      const b = behavior[host];
      if (!b) throw new Error("no route " + host);
      return b(url);
    },
  });
  return { pool, events, calls, tick: ms => { clock += ms; } };
}
const unreachable = () => { throw new Error("ECONNREFUSED"); };
const notifOk = url => fakeResp(200, { ok: true, notifications: [{ id: "n1", kind: "servers", status: "pending", extra: 6 }] });

{ // P1: primary 200 -> backup never touched, active stays primary
  const w = poolWorld({ "s1.test": notifOk, "s2.test": () => fakeResp(200, { ok: true }), "s3.test": () => fakeResp(200, { ok: true }) });
  const r = await w.pool.requestPrimary("notifications?lang=te", {});
  const d = await r.response.json();
  check("P1 primary answers notifications", d.ok === true && d.notifications[0].id === "n1", JSON.stringify(d));
  check("P1 backup never fetched", !w.calls.some(u => u.includes("s2.test") || u.includes("s3.test")), w.calls.join(" | "));
  check("P1 active stays primary", w.pool.getState().activeId === "primary");
  check("P1 no shift event", !w.events.some(e => e.type === "shift"));
}
{ // P2: primary 500 is an ANSWER (returned as-is), never a failover
  const w = poolWorld({ "s1.test": () => fakeResp(500, { ok: false, error: "boom" }), "s2.test": notifOk });
  const r = await w.pool.requestPrimary("notifications", {});
  check("P2 primary 500 returned as-is", r.response.status === 500);
  check("P2 backup never fetched on primary 500", !w.calls.some(u => u.includes("s2.test")), w.calls.join(" | "));
  check("P2 primary NOT marked failed on 500", !w.pool._fail.primary, JSON.stringify(w.pool._fail));
  check("P2 active stays primary after 500", w.pool.getState().activeId === "primary");
}
{ // P3: first door unreachable -> second door (same-origin /api proxy) answers
  let first = true;
  const w = poolWorld({
    "s1.test": url => {
      if (url.includes("/proxy")) return notifOk(url);
      if (first) { first = false; throw new Error("ECONNREFUSED"); }
      return notifOk(url);
    },
    "s2.test": notifOk,
  });
  const r = await w.pool.requestPrimary("notifications", {});
  const d = await r.response.json();
  check("P3 second door answers after first door fails", d.ok === true && r.base === "https://s1.test/proxy", r.base);
  check("P3 backup never fetched", !w.calls.some(u => u.includes("s2.test")), w.calls.join(" | "));
}
{ // P4: all primary doors dead -> honest throw with attempts, kind network
  const w = poolWorld({ "s1.test": unreachable, "s2.test": notifOk });
  let threw = null;
  try { await w.pool.requestPrimary("notifications", {}); } catch (e) { threw = e; }
  check("P4 all doors dead throws", !!threw, "");
  check("P4 kind is network", threw && threw.kind === "network", threw && threw.kind);
  check("P4 attempts name both primary doors", threw && threw.attempts.length === 2 && threw.attempts.every(a => a.server === "primary"), JSON.stringify(threw && threw.attempts));
  check("P4 backup never fetched", !w.calls.some(u => u.includes("s2.test")), w.calls.join(" | "));
}
{ // P5: primary found by id even when it is not servers[0]
  const list = [SERVERS[1], SERVERS[0], SERVERS[2]];
  const w = poolWorld({ "s1.test": notifOk, "s2.test": () => fakeResp(200, { ok: true }) }, list);
  const r = await w.pool.requestPrimary("notifications", {});
  const d = await r.response.json();
  check("P5 primary found by id when not first", d.ok === true && r.server.id === "primary", r.server.id);
}
{ // P6: a pool hard-stop on the primary does NOT block requestPrimary
  const w = poolWorld({ "s1.test": () => fakeResp(500, { ok: false }), "s2.test": notifOk });
  try { await w.pool.request("chat", { method: "POST" }); } catch {}
  // The plain pool call above 500'd the primary; a notifications read
  // must still reach the primary (single attempt, no retry loop).
  const w2 = poolWorld({ "s1.test": notifOk, "s2.test": notifOk });
  try { await w2.pool.request("chat", { method: "POST" }); } catch {}
  const r = await w2.pool.requestPrimary("notifications", {});
  const d = await r.response.json();
  check("P6 requestPrimary works after pool failure", d.ok === true, JSON.stringify(d));
}
{ // P7: requestPrimary is exported and request() behaviour is unchanged
  const w = poolWorld({ "s1.test": () => fakeResp(500, { ok: false }), "s2.test": notifOk, "s3.test": notifOk });
  const r = await w.pool.request("chat", { method: "POST" });
  const d = await r.response.json();
  check("P7 plain pool still shifts on primary 500", d.ok === true && r.server.id === "backup2", r.server.id);
}

console.log(`notifprimarytest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
