// jan2 Ajju order: server limit ayithe wait/report kaadhu — instant
// shift, adhi workout avvakapothe instant ga inko server add.
// Ee rig app pool trigger ni test chesthundhi: quota-dead primary ->
// healthy backup shift; anni down -> pool-exhausted (auto-add trigger)
// okkasari fire avvali, kind edaina sare (503/network/500).
import { readFileSync } from "fs";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { createJulieApiPool } = require("../app/api_pool.js");

let pass = 0, fail = 0;
const T = (n, c, extra = "") => {
  if (c) { pass++; console.log("PASS", n, extra); }
  else { fail++; console.log("FAIL", n, extra); }
};
const resp = (status, body) => ({
  status, ok: status >= 200 && status < 300,
  clone() { return resp(status, body); },
  async text() { return typeof body === "string" ? body : JSON.stringify(body || {}); },
  async json() { return body || {}; },
});
const servers = [
  { id: "primary", name: "S1", bases: ["https://s1.example/api"] },
  { id: "backup2", name: "S2", bases: ["https://s2.example/api"] },
];

// 1) quota-dead primary (503) -> instant shift to healthy backup
{
  const events = [];
  const pool = createJulieApiPool({
    servers, onStatus: e => events.push(e.type),
    fetchImpl: async url => url.includes("s1.")
      ? resp(503, { ok: false, error: "store quota dead" })
      : resp(200, { ok: true }),
  });
  const r = await pool.request("chat", { method: "POST" });
  T("quota-dead primary shifts to backup", r.server.id === "backup2" && r.shifted);
  T("shift event fired", events.includes("shift") || events.includes("server-down"), events.join(","));
}

// 2) all quota-dead -> pool-exhausted fires once (auto-add trigger)
{
  const events = [];
  const pool = createJulieApiPool({
    servers, onStatus: e => events.push(e.type),
    fetchImpl: async url => url.includes("health-state")
      ? resp(503, { ok: false, state: false })
      : resp(503, { ok: false }),
  });
  let threw = false;
  try { await pool.request("chat", { method: "POST" }); } catch { threw = true; }
  T("all quota-dead throws honest", threw);
  T("pool-exhausted fired (auto-add)", events.filter(t => t === "pool-exhausted").length === 1, events.join(","));
}

// 3) all network-down -> pool-exhausted must ALSO fire (jan2 bug:
//    emit only when every server was limitDead; network/server kinds
//    never triggered auto-add, app waited)
{
  const events = [];
  const pool = createJulieApiPool({
    servers, onStatus: e => events.push(e.type),
    fetchImpl: async () => { throw new Error("unreachable"); },
  });
  let threw = false;
  try { await pool.request("chat", { method: "POST" }); } catch { threw = true; }
  T("all network-down throws honest", threw);
  T("pool-exhausted fired on network all-down",
    events.filter(t => t === "pool-exhausted").length === 1, events.join(","));
}

// 4) single-server pool quota-dead -> exhausted (fresh user auto-add)
{
  const events = [];
  const pool = createJulieApiPool({
    servers: [servers[0]], onStatus: e => events.push(e.type),
    fetchImpl: async () => resp(503, { ok: false }),
  });
  try { await pool.request("chat", { method: "POST" }); } catch {}
  T("single quota-dead pool-exhausted", events.includes("pool-exhausted"), events.join(","));
}

// 5) app auto-add handler: sends autoAdd, throttle only on success
{
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const fn = app.match(/async function maybeAutoAddServers\(\) \{[\s\S]*?\n\}/);
  T("maybeAutoAddServers exists", !!fn);
  T("auto-add sends autoAdd flag", !!fn && /autoAdd:\s*true/.test(fn[0]));
  T("auto-add throttle resets on failure", !!fn && /autoAddAt = 0/.test(fn[0]));
}

// 6) same-account register health (jan2 live root): worker->same
//    account workers.dev subrequest blocked; definitive quota-dead
//    JSON maatrame reject, unreachable same-account accept (app
//    pool probe phone nunchi verify chesthundhi).
{
  const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
  const fn = src.match(/function sameAccountWorkersDev[\s\S]*?\n}\n/)[0];
  const healthFn = src.match(/async function serverHealthOk[\s\S]*?\n}\n/)[0];
  let mode = "unreachable";
  const cloudFetch = async () => {
    if (mode === "unreachable") return null;
    if (mode === "dead") return { ok: false, status: 503, json: async () => ({ ok: false, state: false }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, state: true }) };
  };
  const { serverHealthOk } = new Function("cloudFetch",
    fn + healthFn + "; return { serverHealthOk };")(cloudFetch);
  const env = { WORKER_URL: "https://divya.n8n00101.workers.dev" };
  T("same-account unreachable accepted",
    await serverHealthOk("https://divya-jan2.n8n00101.workers.dev/api", env) === true);
  T("cross-account unreachable rejected",
    await serverHealthOk("https://julie-backup-4.blindworld632.workers.dev/api", env) === false);
  mode = "dead";
  T("definitive quota-dead rejected even same-account",
    await serverHealthOk("https://divya-jan2.n8n00101.workers.dev/api", env) === false);
  mode = "ok";
  T("healthy accepted",
    await serverHealthOk("https://julie-backup-4.blindworld632.workers.dev/api", env) === true);
}

console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
