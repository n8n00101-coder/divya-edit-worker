// v220 regression: repeated logout + boot smoothness. Mocked only —
// no network, no credentials, no live server.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { createJulieApiPool, shouldEndJulieSession } = require("./api_pool.js");
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error("FAIL", m); process.exit(1); } console.log("ok", n, m); };
const R = (status, body = {}) => ({ status, ok: status < 400, clone: () => ({ text: async () => JSON.stringify(body), json: async () => body }), json: async () => body });
const servers = [{ id: "primary", bases: ["https://p.test/api"] }, { id: "b2", bases: ["https://b.test/api"] }];

// Session law matrix
const base = { status: 401, sessionInvalid: true, tokenSent: true, stateHealthy: true, issuedAt: 0, now: 10_000_000 };
ok(shouldEndJulieSession(base), "proven invalid old session ends");
for (const [m, x] of [["offline/no answer", { status: 0 }], ["500", { status: 500 }], ["503", { status: 503 }], ["timeout", { status: undefined }], ["401 unproven", { sessionInvalid: false }], ["401 no token sent", { tokenSent: false }], ["401 sick store", { stateHealthy: false }], ["fresh KV session", { issuedAt: 10_000_000 - 5000 }]])
  ok(!shouldEndJulieSession({ ...base, ...x }), m + " never logs out");
ok(shouldEndJulieSession({ ...base, issuedAt: 10_000_000 - 91000 }), "past KV grace, proven invalid ends");

// Persisted active backup with NO backup session (the reopen logout):
// protected call must skip it and use the primary session.
{
  const calls = [];
  const pool = createJulieApiPool({ servers, storage: { get: k => k === "active" ? "b2" : null, set() {} },
    fetchImpl: async (u, o) => { calls.push([u, o.headers?.authorization]); return R(200, { ok: true }); } });
  const r = await pool.request("me", { requiresAuth: true, authForServer: id => id === "primary" ? "PTOK" : "" });
  ok(r.server.id === "primary" && calls.filter(c=>c[0].endsWith("/me")).length === 1 && calls.find(c=>c[0].endsWith("/me"))[0].startsWith("https://p.test") && calls.find(c=>c[0].endsWith("/me"))[1] === "Bearer PTOK", "session-less persisted backup skipped, primary session used");
}
// Failover sends each server only its own token
{
  const calls = [];
  const pool = createJulieApiPool({ servers, fetchImpl: async (u, o) => { calls.push([u, o.headers?.authorization]); return u.includes("p.test") ? (u.includes("health-state") ? R(503) : R(500)) : R(200, { ok: true }); } });
  const r = await pool.request("me", { requiresAuth: true, authForServer: id => id === "primary" ? "PTOK" : "BTOK" });
  ok(r.server.id === "b2" && calls.some(c => c[0].includes("b.test") && c[1] === "Bearer BTOK") && !calls.some(c => c[0].includes("b.test") && c[1] === "Bearer PTOK"), "500 failover: backup gets only its own token");
}
// Primary 500 + session-less backup = server error, never a 401/logout
{
  const pool = createJulieApiPool({ servers, fetchImpl: async u => u.includes("health-state") ? R(503) : R(500) });
  let e; try { await pool.request("me", { requiresAuth: true, authForServer: id => id === "primary" ? "PTOK" : "" }); } catch (x) { e = x; }
  ok(e && e.kind !== "auth" && e.message === "net", "500 with no backup session stays a server error");
}
// Offline / timeout
{
  const pool = createJulieApiPool({ servers: [servers[0]], timeoutMs: 30, fetchImpl: (u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(new Error("abort")))) });
  let e; try { await pool.request("me", { requiresAuth: true, authForServer: () => "PTOK" }); } catch (x) { e = x; }
  ok(e && e.kind === "network", "timeout is network, not logout");
  const p2 = createJulieApiPool({ servers: [servers[0]], fetchImpl: async () => { throw new Error("dns"); } });
  let e2; try { await p2.request("me", { requiresAuth: true, authForServer: () => "PTOK" }); } catch (x) { e2 = x; }
  ok(e2 && e2.kind === "network", "DNS/offline is network, not logout");
}
// Strict probe: plain /health green can never prove a sick store healthy
{
  const pool = createJulieApiPool({ servers, fetchImpl: async u => u.includes("health-state") ? R(503) : R(200, { ok: true }) });
  ok(!(await pool.probeDetail(servers[0], true, true)).ok, "strict probe rejects 503 store despite green /health");
  const p2 = createJulieApiPool({ servers, fetchImpl: async u => { if (u.includes("health-state")) throw new Error("x"); return R(200, { ok: true }); } });
  ok(!(await p2.probeDetail(servers[0], true, true)).ok, "strict probe: unreachable health-state is not healthy");
}
// Public call carries no stale token; no-session protected = auth, no fetch
{
  const calls = [];
  const pool = createJulieApiPool({ servers, fetchImpl: async (u, o) => { calls.push(o.headers?.authorization); return R(200, { ok: true }); } });
  await pool.request("auth/login", { method: "POST", authForServer: () => "" });
  ok(!calls[0], "public auth sends no stale token");
  let e; try { await pool.request("me", { requiresAuth: true, authForServer: () => "" }); } catch (x) { e = x; }
  ok(e && e.kind === "auth" && calls.length === 1, "no session anywhere: no doomed request");
}
// requestPrimary 500 returned as-is (caller keeps session)
{
  const pool = createJulieApiPool({ servers, fetchImpl: async () => R(500) });
  const r = await pool.requestPrimary("notifications", { requiresAuth: true, authForServer: () => "PTOK" });
  ok(r.response.status === 500 && r.tokenSent, "primary 500 is an answer, not a logout");
}
// Static guards
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
const srv = readFileSync(new URL("../cfworker/divya.js", import.meta.url), "utf8");
ok((app.match(/APP_V = "(julie-v\d+)"/)||[])[1] && (app.match(/APP_V = "(julie-v\d+)"/)||[])[1] === (sw.match(/V = "(julie-v\d+)"/)||[])[1], "app/sw versions in sync");
ok(!/loadConnect\(\); loadModel\(\); warmVoices\(\);/.test(app), "boot does not eager-load connect/model/Kokoro");
ok(app.includes("apiInflight") && app.includes("loadConnectP"), "GET + connect single-flight");
ok(app.includes('localStorage.getItem("julieIntroSeen")'), "intro once ever");
ok(sw.includes('u.pathname.includes("/api/")') && sw.includes("stale-while-revalidate"), "SW: API network-only, shell SWR");
ok(srv.includes('p === "session/refresh"') && srv.includes("session_invalid"), "sliding refresh + explicit invalid marker");
ok(app.includes('api("logout", { method: "POST", json: {}, primary: true, token: tok })'), "explicit logout still revokes primary session");
ok(srv.includes("const MULTI_ACCOUNT_SETUP_DISABLED = true;"), "six-account loop stays disabled");
console.log(`LOGOUT-SMOOTH ${n}/${n} PASS`);
