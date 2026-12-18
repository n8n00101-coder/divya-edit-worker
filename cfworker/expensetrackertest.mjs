// Expense-tracker app build (Ajju order 2026-12-18): Julie's own
// chat->agent route, then her builder fallback, DOM-tested end to end.
// REAL Worker, in-memory KV, stubbed network (studytimertest pattern).
// Run: node cfworker/expensetrackertest.mjs
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
let fails = 0, passes = 0;
const check = (c, l, e) => { console.log((c ? "PASS " : "FAIL ") + l + (!c && e !== undefined ? " — " + JSON.stringify(e).slice(0, 300) : "")); c ? passes++ : fails++; };
const store = new Map();
const KV = { async get(k) { return store.get(k) ?? null }, async put(k, v) { store.set(k, String(v)) }, async delete(k) { store.delete(k) }, async list({ prefix = "" } = {}) { return { keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) } }, async mget(ks) { const o = {}; for (const k of ks) o[k] = store.get(k) ?? null; return o } };
let dispatches = [];
globalThis.fetch = async (url, opts) => { const u = String(url);
  if (u.includes("api.github.com")) { dispatches.push(u); return new Response(null, { status: 204 }); }
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  return new Response("stub", { status: 404 }); };
function user(i) { const num = "9198000020" + i, uid = "ex" + i, tok = ("e" + i).padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "T", email: `e${i}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`); store.set(`ph:${num}`, uid); return { num, uid, tok }; }
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: "910000000001", FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini", WA_TOKEN: "x", PHONE_ID: "1" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(m, p, body, h = {}) { const r = await worker.fetch(new Request("https://divya.test" + p, { method: m, headers: { "content-type": "application/json", ...h }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, json, text }; }
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };

// --- DOM executor: run the delivered app's script, drive it like a user
function runApp(html) {
  const els = {};
  function makeEl(tag) {
    const el = { tag, children: [], style: {}, dataset: {}, value: "", _text: "", _html: "",
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      _on: {}, addEventListener(ev, fn) { (this._on[ev] ||= []).push(fn); },
      click() { (this._on.click || []).forEach(f => f({ preventDefault() {} })); },
      appendChild(c) { c.parent = this; this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter(x => x !== c); },
      remove() { if (this.parent) this.parent.removeChild(this); },
      setAttribute(k, v) { this.dataset[k] = v; }, getAttribute(k) { return this.dataset[k] ?? null; },
      querySelector() { return makeEl("div"); }, querySelectorAll() { return []; } };
    Object.defineProperty(el, "textContent", { get() { return this._text + this.children.map(c => c.textContent).join(" "); }, set(v) { this._text = String(v); this.children = []; } });
    Object.defineProperty(el, "innerHTML", { get() { return this._html; }, set(v) { this._html = String(v); if (!v) this.children = []; } });
    return el;
  }
  for (const m of html.matchAll(/id="([^"]+)"/g)) els[m[1]] = makeEl("div");
  const store2 = {};
  const localStorage = { getItem: k => store2[k] ?? null, setItem: (k, v) => { store2[k] = String(v); }, removeItem: k => { delete store2[k]; } };
  const document = { getElementById: id => (els[id] ||= makeEl("div")), querySelector: () => makeEl("div"),
    querySelectorAll: () => [], createElement: t => makeEl(t), addEventListener() {}, body: makeEl("body") };
  const sandbox = { document, localStorage, console, Number, String, Array, Object, Math, JSON, parseFloat, parseInt, isNaN, setInterval, clearInterval };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  for (const s of scripts) vm.runInContext(s, sandbox, { timeout: 5000 });
  return els;
}
function findDelete(li) {
  if (!li) return null;
  if ((li._on.click || []).length && /delete|remove|×|✕/i.test(li._text || "")) return li;
  for (const c of li.children) { const d = findDelete(c); if (d) return d; }
  return li.children.find(c => (c._on.click || []).length) || null;
}

// 1) Julie chat order -> her agent job
const u = user(1), auth = { authorization: `Bearer ${u.tok}` };
let r = await call("POST", "/api/chat", { text: "create an expense tracker app: add expense name and amount, show list, automatic total, delete an expense and total updates", lang: "en" }, auth);
check(r.json?.agent_started === true, "chat order starts Julie agent job", r.json);
check(dispatches.some(x => x.includes("agent.yml")), "agent.yml dispatched", dispatches);
const job = r.json.agent_job, j = rec(`setupjob:${job}`);
check(!!j && /index\.html/.test(j.task), "job task names index.html deliverable", j && j.task.slice(0, 200));

// 2) agent produces nothing usable (terminal failed) -> Julie builder fallback
j.state = "failed"; j.upd = Date.now(); store.set(`setupjob:${job}`, JSON.stringify(j));
r = await call("GET", "/api/setup/status?lang=en", undefined, auth);
check(r.json?.agent?.state === "done" && r.json.agent.output?.type === "html", "fallback settles job done with html output", r.json?.agent);
check(r.json?.agent?.output?.source === "built-in-template-fallback", "source labelled template fallback (not agent-made)", r.json?.agent?.output);
check(/expense/i.test(r.json?.agent?.output?.title || ""), "output is an expense tracker, not generic scaffold", r.json?.agent?.output);

// 3) owner opens app; DOM test: add two, total, delete, total updates
r = await call("GET", `/api/agent/output?job=${job}`, undefined, auth);
check(r.json?.ok && typeof r.json.html === "string", "owner opens finished app html", r.status);
const html = r.json?.html || "";
fs.writeFileSync("/tmp/julie-expense-app.html", html);
let els = null, domErr = "";
try { els = runApp(html); } catch (e) { domErr = String(e && e.message || e); }
check(!!els && !domErr, "app script runs clean in DOM", domErr);
if (els) {
  const nameEl = els.nameInput || els.expenseName || els.name;
  const amtEl = els.amountInput || els.expenseAmount || els.amount;
  const addEl = els.addBtn || els.addButton || els.add;
  const listEl = els.list || els.expenseList || els.items;
  const totalEl = els.total || els.totalAmount;
  check(!!(nameEl && amtEl && addEl && listEl && totalEl), "expense controls exist (name/amount/add/list/total)", Object.keys(els));
  if (nameEl && amtEl && addEl && listEl && totalEl) {
    nameEl.value = "Tea"; amtEl.value = "50"; addEl.click();
    nameEl.value = "Bus"; amtEl.value = "30"; addEl.click();
    check(listEl.children.length === 2, "two expenses listed", listEl.children.map(c => c.textContent));
    check(/80/.test(totalEl.textContent), "automatic total = 80", totalEl.textContent);
    const del = findDelete(listEl.children[0]);
    check(!!del, "delete control on expense row");
    if (del) { del.click();
      check(listEl.children.length === 1, "delete removes one expense", listEl.children.map(c => c.textContent));
      check(/30/.test(totalEl.textContent) && !/80/.test(totalEl.textContent), "total updates to 30 after delete", totalEl.textContent);
    }
  }
}
const v = user(2); r = await call("GET", `/api/agent/output?job=${job}`, undefined, { authorization: `Bearer ${v.tok}` });
check(r.status === 404, "other user cannot read output", r.status);

// 4) false-pass gate: agent workspace html WITHOUT expense controls
//    must not be delivered as a done expense app
const w = user(3), wj = "expensebad1";
store.set(`setupjob:${wj}`, JSON.stringify({ job: wj, user: w.num, provider: "agent", task: "create an expense tracker app\nBuild this app itself as ONE self-contained index.html", simpleAppOrder: "create an expense tracker app with total and delete", state: "done", route: "cloud", at: Date.now(), upd: Date.now() }));
store.set(`agentcur:${w.num}`, JSON.stringify({ job: wj, at: Date.now() }));
store.set(`agentws:${wj}`, JSON.stringify({ files: { "index.html": "<!DOCTYPE html><html><head><title>Simple App</title></head><body><h1>Simple App</h1><input id=\"itemInput\"><ul id=\"items\"></ul><script>var x=1;</script></body></html>" }, at: Date.now() }));
r = await call("GET", "/api/setup/status?lang=en", undefined, { authorization: `Bearer ${w.tok}` });
check(r.json?.agent?.output?.source === "built-in-template-fallback" && /expense/i.test(r.json?.agent?.output?.title || ""),
  "non-expense agent html rejected, expense fallback delivered instead", r.json?.agent);

console.log(`\nexpense tracker: ${passes} PASS, ${fails} FAIL (job ${job}, app /tmp/julie-expense-app.html)`);
process.exit(fails ? 1 : 0);
