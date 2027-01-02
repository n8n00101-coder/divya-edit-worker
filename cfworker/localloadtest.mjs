// jan2 Ajju order: server limit ayithe divya Linux meedha load tho
// run cheyali, quota reset kosam wait cheyyakudadhu. Ee rig worker
// mothanni (divya.js) ee VM lone in-memory KV shim tho run chesi,
// signup/login/task-create/claim/lease/dedup/reclaim/paused-skip ni
// concurrent pollers load kindha test chesthundhi. External fetch
// block (provider calls local-blocked 503) — live quota burn ledhu.
// Rig/local proof maatrame, phone proof kaadhu.
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  const s = String((u && u.url) || u);
  if (/127\.0\.0\.1|localhost/.test(s)) return realFetch(u, o);
  return new Response(JSON.stringify({ ok: false, error: "local-blocked" }),
    { status: 503, headers: { "content-type": "application/json" } });
};

const store = new Map();
const ops = { get: 0, put: 0, del: 0, list: 0 };
const KV = {
  async get(k, opts) {
    ops.get++;
    const v = store.get(k);
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  },
  async put(k, v) { ops.put++; store.set(k, typeof v === "string" ? v : new TextDecoder().decode(v)); },
  async delete(k) { ops.del++; store.delete(k); },
  async list(o = {}) {
    ops.list++;
    const p = o.prefix || "";
    const keys = [...store.keys()].filter(k => k.startsWith(p))
      .slice(0, o.limit || 1000).map(name => ({ name }));
    return { keys, list_complete: true, cursor: "" };
  },
};
const worker = (await import("./divya.js")).default;
const env = { KV, LOCAL_RUNNER: "1" };
const ctx = { waitUntil(p) { Promise.resolve(p).catch(() => {}); } };

let pass = 0, fail = 0;
const T = (n, c, extra = "") => {
  if (c) { pass++; console.log("PASS", n, extra); }
  else { fail++; console.log("FAIL", n, extra); }
};
const lat = [];
async function call(method, path, body, token, ip) {
  const t0 = Date.now();
  const r = await worker.fetch(new Request("http://127.0.0.1" + path, {
    method,
    headers: {
      "content-type": "application/json",
      "cf-connecting-ip": ip || "10.0.0.1",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }), env, ctx);
  const txt = await r.text();
  lat.push(Date.now() - t0);
  let j; try { j = JSON.parse(txt); } catch { j = { raw: txt.slice(0, 200) }; }
  return { status: r.status, j };
}
const pct = (a, q) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(q * a.length))] : 0;

// --- phase 1: concurrent fresh signups (distinct users/IPs) ---
const N = 20;
const t0 = Date.now();
const ops0 = { ...ops };
const signups = await Promise.all(Array.from({ length: N }, (_, i) =>
  call("POST", "/api/auth/signup",
    { name: "Load " + i, email: `load${i}-${Date.now()}@example.com`, password: "LoadTest123!" },
    null, `10.0.1.${i}`)));
const suOk = signups.filter(s => s.status === 200 && s.j.ok && s.j.token);
T("concurrent signups", suOk.length === N, `${suOk.length}/${N} in ${Date.now() - t0}ms`);
console.log("ops per signup avg",
  Object.fromEntries(Object.keys(ops).map(k => [k, ((ops[k] - ops0[k]) / N).toFixed(1)])));

// --- phase 2: login each (wrong pw once = 401) ---
const wrong = await call("POST", "/api/auth/login",
  { email: "nobody-" + Date.now() + "@example.com", password: "WrongPass123!" }, null, "10.0.9.9");
T("wrong login rejected", wrong.status === 401 || wrong.j.ok === false, "status=" + wrong.status);

// --- phase 3: each user creates 3 phone tasks concurrently ---
const users = suOk.map(s => s.j.token);
const creates = await Promise.all(users.flatMap((tok, i) =>
  [0, 1, 2].map(k => call("POST", "/api/phone-task",
    { goal: `open settings check item ${k}` }, tok, `10.0.1.${i}`))));
T("concurrent task creates", creates.every(c => c.status === 200 && c.j.ok),
  `${creates.filter(c => c.j.ok).length}/${creates.length}`);

// --- phase 4: concurrent claim pollers, one claimer per user ---
const claims = await Promise.all(users.map((tok, i) =>
  call("GET", "/api/mini-task/claim?claimer=native-mini-poller", null, tok, `10.0.1.${i}`)));
T("concurrent claims one task each",
  claims.every(c => c.status === 200 && c.j.ok && (c.j.tasks || []).length === 1),
  `${claims.filter(c => (c.j.tasks || []).length === 1).length}/${N}`);

// dedup: same claimer re-poll same task, other claimer blocked
const re = await Promise.all(users.map((tok, i) =>
  call("GET", "/api/mini-task/claim?claimer=native-mini-poller", null, tok, `10.0.1.${i}`)));
T("re-poll dedup same task",
  re.every((c, i) => (c.j.tasks || [])[0] && c.j.tasks[0].id === claims[i].j.tasks[0].id));
const other = await Promise.all(users.map((tok, i) =>
  call("GET", "/api/mini-task/claim?claimer=other-poller", null, tok, `10.0.1.${i}`)));
T("other claimer lease-blocked", other.every(c => (c.j.tasks || []).length === 0));

// stranger 401
const stranger = await call("GET", "/api/mini-task/claim", null, "ab".repeat(24), "10.0.9.8");
T("stranger claim 401", stranger.status === 401, "status=" + stranger.status);

// --- phase 5: claim race — 20 different claimers, one fresh user ---
const raceSu = await call("POST", "/api/auth/signup",
  { name: "Race", email: `race-${Date.now()}@example.com`, password: "LoadTest123!" }, null, "10.0.2.1");
const raceTok = raceSu.j.token;
await call("POST", "/api/phone-task", { goal: "open clock" }, raceTok, "10.0.2.1");
const race = await Promise.all(Array.from({ length: 20 }, (_, i) =>
  call("GET", `/api/mini-task/claim?claimer=poller-${i}`, null, raceTok, "10.0.2.1")));
const winners = race.filter(c => (c.j.tasks || []).length === 1);
const winIds = new Set(winners.map(c => c.j.tasks[0].id));
T("claim race exactly one winner", winners.length === 1,
  `winners=${winners.length} ids=${[...winIds].join(",")}`);

// --- phase 6: paused-skip + expired-lease reclaim (store surgery) ---
const uidOf = tok => {
  const v = store.get("sess:" + tok) || "";
  const m = v.match(/^a:([^:]+):/);
  return m ? "u_" + m[1] : v;
};
const raceUid = uidOf(raceTok);
const taskKeys = [...store.keys()].filter(k => k.startsWith(`phonetask:${raceUid}:`));
T("race user tasks in store", taskKeys.length > 0, `keys=${taskKeys.length} uid=${raceUid}`);
// expire every lease + pause the FIFO-oldest claimable, then claim:
// must skip paused and reclaim an expired-lease task.
const recs = taskKeys.map(k => [k, JSON.parse(store.get(k))])
  .filter(([, t]) => t.kind !== "video-learn")
  .sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0));
for (const [k, t] of recs) {
  if (t.miniClaimUntil) t.miniClaimUntil = Date.now() - 1000;
  store.set(k, JSON.stringify(t));
}
const firstClaimable = recs.find(([, t]) =>
  !["done", "failed", "paused", "stopped"].includes(t.state) &&
  !/^paused-/.test(t.label || ""));
if (firstClaimable) {
  firstClaimable[1].state = "paused";
  store.set(firstClaimable[0], JSON.stringify(firstClaimable[1]));
}
const after = await call("GET", "/api/mini-task/claim?claimer=reclaimer", null, raceTok, "10.0.2.1");
const got = (after.j.tasks || [])[0];
T("paused skipped + expired lease reclaimed",
  !!got && (!firstClaimable || got.id !== firstClaimable[1].id),
  `got=${got && got.id} paused=${firstClaimable && firstClaimable[1].id}`);

// --- phase 7: sustained poll load, 10 users x 30 polls concurrent ---
const t1 = Date.now();
const polls = await Promise.all(users.slice(0, 10).flatMap((tok, i) =>
  Array.from({ length: 30 }, () =>
    call("GET", "/api/mini-task/claim?claimer=native-mini-poller", null, tok, `10.0.1.${i}`))));
const pollOk = polls.filter(c => c.status === 200 && c.j.ok).length;
T("sustained poll load", pollOk === polls.length,
  `${pollOk}/${polls.length} in ${Date.now() - t1}ms (${(polls.length / ((Date.now() - t1) / 1000)).toFixed(0)} req/s)`);

console.log("latency ms p50/p95/max", pct(lat, 0.5), pct(lat, 0.95), Math.max(...lat),
  "requests", lat.length);
console.log("store ops total", ops, "keys", store.size);
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
