// Notification-Allow battery (2026-12-07, bell-only version):
// GET /api/notifications, POST /api/notifications/allow,
// POST /api/notifications/dismiss, POST /api/admin/notifications/issue.
// The Allow tap is the real grant: it calls serversProvision with
// {consent:true} — the exact same path as the Setup button. Consent is
// never invented and never hand-written.
// Run: node notiftest.mjs. Exit 0 = all met.
import { readFileSync, writeFileSync } from "fs";
import { pathToFileURL } from "url";

let pass = 0, fail = 0;
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log(`ok    ${name}`); }
  else { fail++; console.log(`WRONG ${name} ${extra}`); }
}

const BLIND_UID = "f9aa32d44d5b3cc6b710d8de";
const BLIND_N = "u_" + BLIND_UID;
const BLIND_TOK = "b".repeat(48);
const OTHER_TOK = "c".repeat(48);
const ADMIN_TOK = "d".repeat(48);
const FRESH_TOK = "e".repeat(48);
const KEK = Buffer.alloc(32, 7).toString("base64");

class KVStub {
  constructor() { this.m = new Map(); }
  async get(k, opts) {
    const v = this.m.has(k) ? this.m.get(k) : null;
    if (v == null) return null;
    const t = typeof opts === "string" ? opts : (opts && opts.type) || "text";
    if (t === "json") { try { return JSON.parse(v); } catch { return null; } }
    if (t === "arrayBuffer") return new TextEncoder().encode(v).buffer;
    return v;
  }
  async put(k, v) { this.m.set(k, typeof v === "string" ? v : String(v)); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; }
  async mget(keys) { const o = {}; for (const k of keys) o[k] = this.m.has(k) ? this.m.get(k) : null; return o; }
}

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("api.github.com") && u.includes("/dispatches")) return new Response(null, { status: 204 });
  if (u.includes("api.github.com") && u.includes("/runs")) return Response.json({ workflow_runs: [] });
  return new Response("stub-404", { status: 404 });
};

function makeWorld() {
  const kv = new KVStub();
  const env = { KV: kv, OWNERS: "917993610173", FRIENDS: "", GROQ_KEY: "gk-test", WA_TOKEN: "wa-test", PHONE_ID: "1555000111", APP_KEK: KEK, RUNNER_KEY: "rk-test", GH_TOKEN: "gh-test", GH_REPO: "test/repo", FORWARD_SECRET: "" };
  return { kv, env };
}
async function drain(ctx) { const ps = ctx._p || []; for (let i = 0; i < 6; i++) { const b = ps.splice(0); if (!b.length) break; await Promise.all(b); } }
async function call(world, path, { method = "GET", body, token = BLIND_TOK, headers = {} } = {}) {
  const promises = [];
  const ctx = { waitUntil(p) { promises.push(Promise.resolve(p)); } }; ctx._p = promises;
  const h = { ...headers };
  if (token) h.authorization = "Bearer " + token;
  if (body !== undefined) h["content-type"] = "application/json";
  const req = new Request("https://worker.test" + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  const res = await worker.fetch(req, world.env, ctx);
  await drain(ctx);
  const d = await res.json().catch(() => ({}));
  return { status: res.status, d };
}

const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
writeFileSync("/tmp/_divya_notiftest.mjs", SRC);
const worker = (await import(pathToFileURL("/tmp/_divya_notiftest.mjs").href)).default;

const w = makeWorld();
// blind: email account, no phone -> appAuth n = "u_<uid>"
await w.kv.put("sess:" + BLIND_TOK, `a:${BLIND_UID}:1`);
await w.kv.put(`acct:${BLIND_UID}`, JSON.stringify({ uid: BLIND_UID, name: "Arjun", email: "blindworld632@gmail.com", phone: "", pwv: 1, pw: "x" }));
await w.kv.put(`em:blindworld632@gmail.com`, BLIND_UID);
// other: phone user
await w.kv.put("sess:" + OTHER_TOK, `a:u_other:1`);
await w.kv.put(`acct:u_other`, JSON.stringify({ uid: "u_other", name: "Other", email: "other@test.dev", phone: "919888888888", pwv: 1, pw: "x" }));
await w.kv.put(`em:other@test.dev`, "u_other");
// admin: Ajju's phone
await w.kv.put("sess:" + ADMIN_TOK, `a:u_admin:1`);
await w.kv.put(`acct:u_admin`, JSON.stringify({ uid: "u_admin", name: "Ajju", email: "aaha04671@gmail.com", phone: "7993610173", pwv: 1, pw: "x" }));
// fresh user (for needsAllow auto-create): no consent, no servers
await w.kv.put("sess:" + FRESH_TOK, `a:u_fresh:1`);
await w.kv.put(`acct:u_fresh`, JSON.stringify({ uid: "u_fresh", name: "Fresh", email: "fresh@test.dev", phone: "919777777777", pwv: 1, pw: "x" }));
await w.kv.put(`em:fresh@test.dev`, "u_fresh");

let blindId = "";
{ // N1 list-ensure: fresh blind GET creates one pending servers item
  const r = await call(w, "/api/notifications", { method: "GET" });
  check("N1 list returns one pending servers item", r.d.ok === true && Array.isArray(r.d.notifications) && r.d.notifications.length === 1 && r.d.notifications[0].kind === "servers" && r.d.notifications[0].status === "pending", JSON.stringify(r.d));
  check("N1 extra is 6, expiry ~3 days", r.d.notifications[0].extra === 6 && r.d.notifications[0].expiresAt > Date.now() + 86400 * 1000 * 2 && r.d.notifications[0].expiresAt <= Date.now() + 86400 * 1000 * 3 + 60000, JSON.stringify(r.d.notifications[0]));
  blindId = r.d.notifications[0].id;
}
{ // N2 dedupe: second GET still one item, same id
  const r = await call(w, "/api/notifications", { method: "GET" });
  check("N2 second GET dedupes", r.d.notifications.length === 1 && r.d.notifications[0].id === blindId, JSON.stringify(r.d));
}
{ // N3 isolation: other user cannot see blind's item
  const r = await call(w, "/api/notifications", { method: "GET", token: OTHER_TOK });
  check("N3 other user sees only own item", r.d.notifications.length === 1 && r.d.notifications[0].id !== blindId, JSON.stringify(r.d));
  const r2 = await call(w, "/api/notifications/allow", { method: "POST", token: OTHER_TOK, body: { id: blindId } });
  check("N3 other user cannot allow blind item", r2.d.ok === false, JSON.stringify(r2.d));
  check("N3 blind item still pending", (await w.kv.get(`notif:${BLIND_N}:${blindId}`)) !== null);
}
{ // N4 admin issue: fresh target by email -> created; again -> dedupe; non-admin -> 403; unknown -> 404-ish
  const r = await call(w, "/api/admin/notifications/issue", { method: "POST", token: ADMIN_TOK, body: { user: "fresh@test.dev", kind: "servers", extra: 6 } });
  check("N4 admin issue creates for fresh user", r.d.ok === true && r.d.created === true && r.d.user === "919777777777" && r.d.notification && r.d.notification.kind === "servers", JSON.stringify(r.d));
  const freshId = r.d.notification.id;
  const r2 = await call(w, "/api/admin/notifications/issue", { method: "POST", token: ADMIN_TOK, body: { user: "fresh@test.dev", kind: "servers", extra: 6 } });
  check("N4 admin issue dedupes", r2.d.ok === true && r2.d.created === false && r2.d.notification.id === freshId, JSON.stringify(r2.d));
  const r3 = await call(w, "/api/admin/notifications/issue", { method: "POST", token: OTHER_TOK, body: { user: "fresh@test.dev", kind: "servers" } });
  check("N4 non-admin issue refused", r3.status === 403, JSON.stringify(r3.d));
  const r4 = await call(w, "/api/admin/notifications/issue", { method: "POST", token: ADMIN_TOK, body: { user: "nobody@test.dev", kind: "servers" } });
  check("N4 unknown user refused", r4.d.ok === false && r4.d.error === "user_not_found", JSON.stringify(r4.d));
}
{ // N5 allow: blind taps Allow, no sealed CF token yet -> token-first
  // pending (2026-12-07): consent saved, no chain/job, item stays
  // pending so the same Allow completes once the token is sealed.
  const r = await call(w, "/api/notifications/allow", { method: "POST", body: { id: blindId } });
  check("N5 blind Allow token-pending, no fake start", r.d.ok === false && r.d.needsToken === true && !r.d.job, JSON.stringify(r.d));
  const chain = JSON.parse((await w.kv.get(`setupchain:${BLIND_N}`)) || "null");
  check("N5 no chain without sealed token", chain === null, JSON.stringify(chain));
  const consent = JSON.parse((await w.kv.get(`setupconsent:${BLIND_N}`)) || "null");
  check("N5 real consent recorded with server scope", !!consent && /server/.test(consent.scope || "") && consent.email === "blindworld632@gmail.com", JSON.stringify(consent));
  check("N5 item stays pending for token", (await w.kv.get(`notif:${BLIND_N}:${blindId}`)) !== null);
  const r2 = await call(w, "/api/notifications", { method: "GET" });
  check("N5 no duplicate item while pending", r2.d.notifications.length === 1 && r2.d.notifications[0].id === blindId, JSON.stringify(r2.d));
  const r3 = await call(w, "/api/notifications/allow", { method: "POST", body: { id: blindId } });
  check("N5 second Allow still token-pending, no job", r3.d.ok === false && r3.d.needsToken === true && !r3.d.job, JSON.stringify(r3.d));
}
{ // N6 dismiss sticks: dismiss fresh user's item -> next GET does NOT re-create it
  const list = await call(w, "/api/notifications", { method: "GET", token: FRESH_TOK });
  const fid = (list.d.notifications.find(x => x.kind === "servers") || {}).id;
  check("N6 fresh user has servers item", !!fid, JSON.stringify(list.d));
  const r = await call(w, "/api/notifications/dismiss", { method: "POST", token: FRESH_TOK, body: { id: fid } });
  check("N6 dismiss ok", r.d.ok === true, JSON.stringify(r.d));
  const r2 = await call(w, "/api/notifications", { method: "GET", token: FRESH_TOK });
  check("N6 dismissed item stays gone (no re-create)", !r2.d.notifications.some(x => x.id === fid), JSON.stringify(r2.d));
}
{ // N7 expiry: expired item shows expired, Allow fails, no re-create after it drops
  const iss = await call(w, "/api/admin/notifications/issue", { method: "POST", token: ADMIN_TOK, body: { user: "other@test.dev", kind: "models", nextTarget: 12 } });
  check("N7 admin issue models item", iss.d.ok === true && iss.d.created === true && iss.d.notification.kind === "models", JSON.stringify(iss.d));
  const oid = iss.d.notification.id;
  const raw = JSON.parse(await w.kv.get(`notif:919888888888:${oid}`));
  raw.expiresAt = Date.now() - 1000;
  await w.kv.put(`notif:919888888888:${oid}`, JSON.stringify(raw));
  const list = await call(w, "/api/notifications", { method: "GET", token: OTHER_TOK });
  const shown = list.d.notifications.find(x => x.id === oid);
  check("N7 expired item shows expired", shown && shown.status === "expired", JSON.stringify(list.d));
  const r = await call(w, "/api/notifications/allow", { method: "POST", token: OTHER_TOK, body: { id: oid } });
  check("N7 Allow on expired fails", r.d.ok === false, JSON.stringify(r.d));
  await w.kv.delete(`notif:919888888888:${oid}`);
  const r2 = await call(w, "/api/notifications", { method: "GET", token: OTHER_TOK });
  check("N7 expired models item not re-created", !r2.d.notifications.some(x => x.id === oid), JSON.stringify(r2.d));
}
{ // N8 needsAllow auto-create: fresh user provision without consent -> needsAllow + item exists
  // (fresh user's servers item was dismissed in N6, so clear the tombstone to test the provision path cleanly)
  await w.kv.delete(`notifdone:919777777777:servers`);
  const r = await call(w, "/api/servers/provision", { method: "POST", token: FRESH_TOK, body: {} });
  check("N8 provision without consent is needsAllow", r.d.ok === false && r.d.needsAllow === true, JSON.stringify(r.d));
  const list = await call(w, "/api/notifications", { method: "GET", token: FRESH_TOK });
  check("N8 needsAllow auto-created servers item", list.d.notifications.some(x => x.kind === "servers" && x.status === "pending"), JSON.stringify(list.d));
  check("N8 needsAllow started no chain", (await w.kv.get(`setupchain:919777777777`)) === null);
}
{ // N9 unauthenticated list is 401, never leaks items
  const r = await call(w, "/api/notifications", { method: "GET", token: "" });
  check("N9 no token is 401", r.status === 401, JSON.stringify(r.d));
}

console.log(`\nnotiftest: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
