// Supabase provider (2026-12-13): secure token connection, project
// list/create and app env wiring through the OFFICIAL Management API
// shape (https://api.supabase.com/v1), plus chat wiring. REAL Worker,
// in-memory KV, fully MOCKED Supabase/GitHub network: no real token,
// no account creation, no signup automation, no captcha, nothing live.
// Secrets are asserted absent from responses and from KV plaintext.
// Run: node cfworker/supabasetest.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0, passes = 0;
function check(cond, label, extra) {
  console.log((cond ? "PASS " : "FAIL ") + label + (!cond && extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 300) : ""));
  if (cond) passes++; else fails++;
}
const store = new Map();
const KV = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, String(v)); },
  async delete(k) { store.delete(k); },
  async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }; },
  async mget(keys) { const o = {}; for (const k of keys) o[k] = store.has(k) ? store.get(k) : null; return o; },
};
// Mock-only values, built at runtime (never real credentials).
const GOOD = "sbp_" + "A".repeat(36);
const MULTI = "sbp_" + "B".repeat(36);
const SCOPED = "sbp_" + "C".repeat(36);
const BAD = "sbp_" + "D".repeat(36);
const EMPTY = "sbp_" + "E".repeat(36);
const PUB = "sb_publishable_" + "P".repeat(24);
const SECRET = "sb_secret_" + "S".repeat(24);
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9." + "a".repeat(40);
const REF1 = "abcdefghijklmnopqrst";
const REF2 = "tsrqponmlkjihgfedcba";
const REF3 = "zzzzzzzzzzzzzzzzzzzz";
let sbCalls = [], rateLimited = false, created = false, emptyCreated = false;
let sbQueries = [], probeVal = "", badCatalog = false, authEmail = false;
const SMTP_FAKE = "smtp_fake_" + "X".repeat(20);
const projectsFor = tok => {
  const base = [{ ref: REF1, name: "todo-db", organization_slug: "org-one", region: "ap-south-1", status: "ACTIVE_HEALTHY", created_at: "2026-12-01T00:00:00Z" },
                { ref: REF3, name: "legacy-db", organization_slug: "org-one", region: "ap-south-1", status: "ACTIVE_HEALTHY", created_at: "2026-12-01T00:00:00Z" }];
  if (created && tok === GOOD) base.push({ ref: REF2, name: "shop-app", organization_slug: "org-one", region: "ap-south-1", status: "COMING_UP", created_at: "2026-12-13T00:00:00Z" });
  if (tok === EMPTY) return emptyCreated ? [{ ref: REF2, name: "julie-app", organization_slug: "org-one", region: "ap-south-1", status: "ACTIVE_HEALTHY", created_at: "2026-12-18T00:00:00Z" }] : [];
  return tok === SCOPED ? base.slice(0, 1) : base;
};
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("generativelanguage.googleapis.com")) return Response.json({ candidates: [{ content: { parts: [{ text: "Sare." }] } }] });
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  if (u.includes(".supabase.co/rest/v1/julie_health")) {
    const k = String((opts.headers || {}).apikey || "");
    if (![PUB, ANON].includes(k)) return Response.json({ message: "bad apikey" }, { status: 401 });
    return Response.json(probeVal ? [{ id: "julie", probe: probeVal }] : []);
  }
  if (u.startsWith("https://api.supabase.com/")) {
    const tok = String((opts.headers || {}).Authorization || "").replace(/^Bearer /, "");
    let body = null; try { body = opts.body ? JSON.parse(opts.body) : null; } catch {}
    sbCalls.push({ method: opts.method || "GET", path: u.slice("https://api.supabase.com".length), tok, body });
    if (![GOOD, MULTI, SCOPED, EMPTY].includes(tok)) return Response.json({ message: "unauthorized" }, { status: 401 });
    const pathOnly = u.slice("https://api.supabase.com".length);
    if (rateLimited) return Response.json({ message: "too many requests" }, { status: 429 });
    if (pathOnly === "/v1/organizations") {
      if (tok === SCOPED) return Response.json({ message: "forbidden" }, { status: 403 });
      return Response.json(tok === MULTI ? [{ slug: "org-one", name: "One" }, { slug: "org-two", name: "Two" }] : [{ slug: "org-one", name: "One" }]);
    }
    if (pathOnly === "/v1/projects" && (opts.method || "GET") === "GET") return Response.json(projectsFor(tok));
    if (pathOnly === "/v1/projects" && opts.method === "POST") {
      if (tok === EMPTY) emptyCreated = true; else created = true;
      return Response.json({ ref: REF2, name: body.name, organization_slug: body.organization_slug, region: "ap-south-1", status: "COMING_UP", created_at: "2026-12-13T00:00:00Z" }, { status: 201 });
    }
    if (pathOnly === `/v1/projects/${REF1}/api-keys?reveal=true`)
      return Response.json([{ type: "secret", name: "default", api_key: SECRET }, { type: "publishable", name: "default", api_key: PUB }]);
    if (pathOnly === `/v1/projects/${REF2}/api-keys?reveal=true`)
      return Response.json([{ type: "secret", name: "default", api_key: SECRET }, { type: "publishable", name: "default", api_key: PUB }]);
    if (pathOnly === `/v1/projects/${REF3}/api-keys?reveal=true`)
      return Response.json([{ type: "legacy", name: "service_role", api_key: SECRET }, { type: "legacy", name: "anon", api_key: ANON }]);
    if (/^\/v1\/projects\/[a-z0-9]+\/config\/auth$/.test(pathOnly)) {
      if (opts.method === "PATCH") { authEmail = body && body.external_email_enabled === true; return Response.json({ external_email_enabled: authEmail }); }
      return Response.json({ external_email_enabled: authEmail, smtp_pass: SMTP_FAKE, site_url: "https://example.com" });
    }
    if (/^\/v1\/projects\/[a-z0-9]+\/database\/query$/.test(pathOnly) && opts.method === "POST") {
      const q = String((body && body.query) || ""); sbQueries.push(q);
      if (q.includes("julie:verify")) {
        if (badCatalog) return Response.json([{ tables: 1, rls_tables: 0, policies: 0, private_bucket: false }], { status: 201 });
        const todo = q.includes("'todos'");
        return Response.json([{ tables: todo ? 4 : 3, rls_tables: todo ? 4 : 3, policies: todo ? 5 : 4, private_bucket: true }], { status: 201 });
      }
      if (q.includes("julie:probe")) { const m = q.match(/'julie', '([0-9a-f]+)'/); probeVal = m ? m[1] : ""; return Response.json([{ probe: probeVal }], { status: 201 }); }
      return Response.json([], { status: 201 });
    }
    return Response.json({ message: "not found" }, { status: 404 });
  }
  return new Response("stub-404", { status: 404 });
};
let seqUser = 0;
function freshUser() {
  seqUser++;
  const num = "91981000" + String(1000 + seqUser);
  const uid = "usb" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `sb${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: "910000000001", FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(method, p, body, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const auth = u => ({ authorization: `Bearer ${u.tok}` });
const chat = (u, text) => call("POST", "/api/chat", { text, lang: "te" }, auth(u));
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const kvPlain = () => [...store.values()].join("\n");
const jobsOf = (n, prov) => [...store.keys()].filter(k => k.startsWith("setupjob:")).map(rec).filter(j => j && j.user === n && (!prov || j.provider === prov));

// --- No token: honest blocker, zero provider calls ---
const u = freshUser();
{ const r = await call("GET", "/api/supabase/status", undefined, auth(u));
  check(r.json.ok && r.json.connected === false && r.json.blocker === "no_supabase_token", "status: no token blocker", r.json); }
{ const before = sbCalls.length; const r = await call("GET", "/api/supabase/projects", undefined, auth(u));
  check(r.status === 409 && r.json.blocker === "no_supabase_token" && sbCalls.length === before, "projects without token: 409, provider never called", r.json); }
{ const r = await call("GET", "/api/supabase/projects");
  check(r.status === 401, "unauthenticated supabase route refused", r.json); }

// --- Secure connection ---
{ const r = await call("POST", "/api/supabase/connect", { token: GOOD }, auth(u));
  check(r.status === 403 && !store.get(`ukey:${u.num}:supabase`), "connect without allow refused, nothing stored", r.json); }
{ const r = await call("POST", "/api/supabase/connect", { token: BAD, consent: true }, auth(u));
  check(!r.json.ok && r.json.provider_status === 401 && !store.get(`ukey:${u.num}:supabase`) && !r.text.includes(BAD), "bad token rejected by provider, never stored/echoed", r.json); }
{ const r = await call("POST", "/api/supabase/connect", { token: GOOD, consent: true }, auth(u));
  const sealed = rec(`ukey:${u.num}:supabase`);
  check(r.json.ok && r.json.connected && sealed && sealed.ct && !r.text.includes(GOOD) && !kvPlain().includes(GOOD), "good token tested + sealed, absent from response/KV plaintext", r.json); }
{ const r = await call("GET", "/api/keys", undefined, auth(u));
  const row = (r.json.providers || []).find(x => x.id === "supabase");
  check(row && row.set && row.ok && !r.text.includes(GOOD), "keys list shows Supabase metadata only", row); }
{ const u2 = freshUser(); const r = await call("POST", "/api/supabase/connect", { token: SCOPED, consent: true }, auth(u2));
  check(r.json.ok && r.json.connected, "scoped token (orgs 403, projects ok) still connects", r.json); }

// --- List ---
{ const r = await call("GET", "/api/supabase/organizations", undefined, auth(u));
  check(r.json.ok && r.json.organizations.length === 1 && r.json.organizations[0].slug === "org-one", "organizations listed", r.json); }
{ const r = await call("GET", "/api/supabase/projects", undefined, auth(u));
  check(r.json.ok && r.json.projects.length === 2 && r.json.projects[0].url === `https://${REF1}.supabase.co` && !r.text.includes(GOOD), "projects listed with real refs/urls", r.json); }

// --- Create: explicit consent, official payload, sealed db password ---
{ const before = sbCalls.filter(c => c.method === "POST").length;
  const r = await call("POST", "/api/supabase/projects", { name: "shop-app" }, auth(u));
  check(r.status === 403 && sbCalls.filter(c => c.method === "POST").length === before, "create without explicit consent: nothing created", r.json); }
{ const r = await call("POST", "/api/supabase/projects", { name: "shop-app", consent: true, region: "ap-south-1" }, auth(u));
  const post = sbCalls.filter(c => c.method === "POST" && c.path === "/v1/projects").pop();
  check(r.json.ok && r.json.project.ref === REF2 && r.json.project.status === "COMING_UP" && r.json.db_password_sealed === true, "project created (COMING_UP reported honestly)", r.json);
  check(post && post.body.name === "shop-app" && post.body.organization_slug === "org-one" && typeof post.body.db_pass === "string" && post.body.db_pass.length >= 32 && post.body.region_selection.code === "ap-south-1", "official create payload: name+organization_slug+db_pass+region_selection", post && { ...post.body, db_pass: "***" });
  check(!r.text.includes(post.body.db_pass) && !kvPlain().includes(post.body.db_pass) && !!(rec(`ukey:${u.num}:supabase:db:${REF2}`) || {}).ct, "db password sealed per project, never returned/plaintext"); }
{ const u3 = freshUser();
  await call("POST", "/api/supabase/connect", { token: MULTI, consent: true }, auth(u3));
  const before = sbCalls.filter(c => c.method === "POST").length;
  const r = await call("POST", "/api/supabase/projects", { name: "x-app", consent: true }, auth(u3));
  check(r.status === 409 && r.json.blocker === "choose_organization" && r.json.organizations.length === 2 && sbCalls.filter(c => c.method === "POST").length === before, "multiple orgs: choose first, nothing created", r.json); }

// --- App env wiring: publishable only, secret discarded ---
{ const r = await call("POST", "/api/supabase/app-env", { ref: REF1 }, auth(u));
  check(r.status === 403 && !store.get(`usupabase:${u.num}`), "app-env without consent refused", r.json); }
{ const r = await call("POST", "/api/supabase/app-env", { ref: "qqqqqqqqqqqqqqqqqqqq", consent: true }, auth(u));
  check(r.status === 404 && r.json.blocker === "project_not_on_account", "foreign ref never wired", r.json); }
{ const r = await call("POST", "/api/supabase/app-env", { ref: REF1, consent: true }, auth(u));
  check(r.json.ok && r.json.env.SUPABASE_URL === `https://${REF1}.supabase.co` && r.json.env.SUPABASE_PUBLISHABLE_KEY === PUB && r.json.secret_included === false, "app env wired: URL + publishable key", r.json && r.json.project);
  check(!r.text.includes(SECRET) && !kvPlain().includes(SECRET) && !kvPlain().includes(GOOD), "secret key + token absent from response and KV"); }
{ const u4 = freshUser();
  await call("POST", "/api/supabase/connect", { token: GOOD, consent: true }, auth(u4));
  const r = await call("POST", "/api/supabase/app-env", { ref: REF3, consent: true }, auth(u4));
  check(r.json.ok && r.json.env.SUPABASE_PUBLISHABLE_KEY === ANON && !r.text.includes(SECRET), "legacy project wires anon, never service_role", r.json && r.json.project); }

// --- 429 is a hard stop, no retry ---
{ rateLimited = true; const before = sbCalls.length;
  const r = await call("GET", "/api/supabase/projects", undefined, auth(u));
  rateLimited = false;
  check(r.status === 429 && sbCalls.length === before + 1, "429 stops with exactly one provider call", r.json); }

// --- Chat ---
{ const u5 = freshUser(); const r = await chat(u5, "Supabase setup cheyu");
  const id = store.get(`chatpending:${u5.num}:supabase`);
  check(r.json.intent === "supabase" && r.json.pending && r.json.blocker === "no_supabase_token" && id && r.json.setup_started && r.json.executor === "setup-runner" && /setup browser/.test(r.json.reply) && /fake/.test(r.json.reply), "chat without token: setup-runner job started + exact blocker, not faked", r.json); }
{ const r = await chat(u, "Supabase setup cheyu");
  check(r.json.intent === "supabase" && r.json.connected && r.json.pending === false && r.json.setup && r.json.setup.verified && r.json.project.ref === REF1 && !r.text.includes(GOOD), "chat order + token: Julie herself wires healthy project + verified setup, no user ask", r.json); }
{ const r = await chat(u, "create a todo app with Supabase database");
  const j = jobsOf(u.num, "agent")[0];
  check(r.json.intent === "fullstack" && r.json.agent_started && r.json.stages && r.json.stages[0].id === "supabase" && r.json.stages[0].status === "done" && j && j.task.includes(`SUPABASE_URL=https://${REF1}.supabase.co`) && j.task.includes(PUB), "wired Supabase env reaches the frontend agent job; supabase stage done", r.json);
  check(j && !j.task.includes(SECRET) && !j.task.includes(GOOD) && /Supabase backend — done/.test(r.json.reply), "agent job has no secret/token; schema stage verified, not faked", r.json.reply); }
{ const u6 = freshUser(); const before = sbCalls.length;
  const r = await chat(u6, `Supabase setup cheyu ${GOOD}`);
  check(!(r.json.reply || "").includes(GOOD) && !(store.get(`h:${u6.num}`) || "").includes(GOOD) && !store.get(`ukey:${u6.num}:supabase`) && sbCalls.length === before, "token pasted in chat: blocked, redacted, never used", r.json); }


// --- Schema/Auth/RLS/storage setup: fixed template, mocked e2e ---
{ const before = sbCalls.length;
  const r = await call("POST", "/api/supabase/setup", { ref: REF1, template: "app_basics" }, auth(u));
  check(r.status === 403 && sbCalls.length === before, "setup without consent: provider never called", r.json); }
{ const before = sbCalls.length;
  const r = await call("POST", "/api/supabase/setup", { ref: REF1, template: "evil", consent: true }, auth(u));
  check(r.status === 400 && r.json.blocker === "unknown_template" && sbCalls.length === before, "unknown template refused before provider", r.json); }
{ const r = await call("POST", "/api/supabase/setup", { ref: "qqqqqqqqqqqqqqqqqqqq", consent: true }, auth(u));
  check(r.status === 404 && r.json.blocker === "project_not_on_account", "foreign ref: no DDL", r.json); }
{ const r = await call("POST", "/api/supabase/setup", { ref: REF1, template: "app_basics", consent: true, sql: "drop table public.profiles; -- EVILSQL" }, auth(u));
  const mig = sbQueries.find(q => q.includes("julie:migration")) || "";
  const patch = sbCalls.filter(c => c.method === "PATCH").pop();
  check(r.json.ok && r.json.setup.verified && r.json.setup.probe_read_write && r.json.setup.auth_email && r.json.setup.storage_public === false, "mocked e2e: auth+migration+catalog+env+probe read/write verified", r.json);
  check(mig.includes("enable row level security") && mig.includes("auth.uid() = owner_id") && mig.includes("'app-files', 'app-files', false") && mig.includes("storage.foldername") && !mig.includes("service_role"), "migration: RLS owner policies + private own-folder storage");
  check(!sbQueries.join("\n").includes("EVILSQL"), "arbitrary body.sql never executed");
  { const ver = sbQueries.find(q => q.includes("julie:verify")) || "";
    check(ver.includes("'julie_profiles_own'") && ver.includes("'julie_app_files_own'") && ver.includes("policyname in (") && !ver.includes("policyname like"), "verify: exact policy names, not a julie_* count"); }
  check(patch && patch.body.external_email_enabled === true, "auth PATCH enables email only");
  check(!r.text.includes(SECRET) && !r.text.includes(SMTP_FAKE) && !r.text.includes(GOOD) && !kvPlain().includes(SECRET) && !kvPlain().includes(SMTP_FAKE), "secret/SMTP/token absent from setup response and KV"); }
{ const r = await call("GET", "/api/supabase/status", undefined, auth(u));
  check(r.json.setup && r.json.setup.verified && r.json.setup.template === "app_basics" && r.json.templates.includes("todo"), "status shows verified setup + templates", r.json); }
{ badCatalog = true;
  const r = await call("POST", "/api/supabase/setup", { ref: REF3, template: "app_basics", consent: true }, auth(u));
  badCatalog = false;
  check(r.status === 502 && r.json.stage === "verify" && r.json.blocker === "catalog_mismatch" && !store.get(`usupabase-setup:${u.num}:${REF3}`), "catalog mismatch: honest fail, nothing stored as verified", r.json); }
{ const r = await chat(u, "Supabase todo schema setup cheyu");
  check(r.json.intent === "supabase" && r.json.pending === false && r.json.setup && r.json.setup.template === "todo" && r.json.setup.tables.includes("todos") && !r.text.includes(GOOD) && !r.text.includes(SMTP_FAKE), "chat todo schema: fixed template verified (mocked)", r.json); }
{ const u7 = freshUser();
  await call("POST", "/api/supabase/connect", { token: GOOD, consent: true }, auth(u7));
  const r = await chat(u7, "Supabase schema setup cheyu");
  check(r.json.pending === false && r.json.setup && r.json.setup.verified && store.get(`usupabase:${u7.num}`), "chat schema without wired project: Julie wires + verifies herself", r.json); }
// --- Empty account: Julie creates julie-app, honest COMING_UP, resume verifies ---
{ const u8 = freshUser();
  await call("POST", "/api/supabase/connect", { token: EMPTY, consent: true }, auth(u8));
  const r1 = await chat(u8, "Supabase setup cheyu");
  check(r1.json.pending && r1.json.blocker === "project_coming_up" && r1.json.project.ref === REF2 && !!(rec(`ukey:${u8.num}:supabase:db:${REF2}`) || {}).ct, "empty account: Julie creates julie-app herself, db pass sealed, COMING_UP honest pending", r1.json);
  const r2 = await chat(u8, "Supabase setup cheyu");
  check(r2.json.pending === false && r2.json.setup && r2.json.setup.verified && r2.json.setup.probe_read_write && !r2.text.includes(EMPTY) && !r2.text.includes(SECRET), "resume after healthy: schema/Auth/RLS/storage/env/probe verified, no secret", r2.json); }

console.log(`\n${passes} pass, ${fails} fail`);
process.exit(fails ? 1 : 0);
