// v225 regression: login tap eaten by the permanent update banner.
// Mocked only — no network, no real credentials, no live server.
// Root cause: v224 bumped sw.js alone (APP_V stayed julie-v223), so
// checkUpdate() showed "New version julie-v224 is out" forever; the
// fixed banner sat over Log in and ate the dummy phone's tap twice.
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = f => readFileSync(new URL(f, import.meta.url), "utf8");
const app = read("./app.js"), sw = read("./sw.js"), html = read("./index.html"), css = read("./app.css");
const worker = read("../cfworker/divya.js");
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error("FAIL", m); process.exit(1); } console.log("ok", n, m); };

/* ---- static laws ---- */
const appV = (app.match(/const APP_V = "([^"]+)"/) || [])[1];
const swV = (sw.match(/const V = "([^"]+)"/) || [])[1];
ok(appV && appV === swV, `APP_V === sw V (${appV}) — no permanent banner`);
ok(/<button type="submit" class="btn primary" id="pwBtn"/.test(html), "Log in is an explicit submit button");
ok(css.includes("body.auth-open .upd-banner,body.auth-open .toast{display:none!important}"), "CSS: banner+toast never render over auth");
ok(app.includes('document.body.classList.add("auth-open")') && app.includes('document.body.classList.remove("auth-open")'), "showLogin/enter own the auth-open state");
ok(/busy \|\| authOpen\(\) \|\|/.test(app), "controllerchange never reloads the login screen");
ok(sw.includes("self.skipWaiting()") && sw.includes("self.clients.claim()") && sw.includes('cache: "reload"'), "SW update flow intact: fresh install, skipWaiting, claim");
ok(sw.includes('u.pathname.endsWith("/sw.js")') && sw.includes('u.pathname.includes("/api/")'), "SW: sw.js + API network-only");
ok(worker.includes("const MULTI_ACCOUNT_SETUP_DISABLED = true;"), "six-account setup stays disabled");
ok(!app.includes('$("#loginErr").textContent = t("needPw")'), "empty-password error is inline, not below the form");

/* ---- behaviour: run the shipped functions against a mock DOM ---- */
const slice = (a, b) => { const i = app.indexOf(a), j = app.indexOf(b, i); if (i < 0 || j < 0) throw new Error("slice " + a); return app.slice(i, j); };
const code = [
  slice("const authOpen =", "\nconst store ="),
  slice("function toast(msg, say)", "\nfunction sheet("),
  slice("function toastPlain(msg)", "\n// v155"),
  slice("function showAuthErr(msg)", '$("#suForm").onsubmit'),
  'let updShown = false, updPendingV = "";',
  slice("function updDismissedV()", "\nlet updCheckedAt"),
].join("\n");
const el = () => ({ hidden: false, disabled: false, value: "", textContent: "", classes: new Set(),
  classList: null, focus() { this.focused = true; }, scrollIntoView() {} });
const els = {};
for (const id of ["login","toast","updBanner","updText","loginErr","pwForm","pwErr","suForm","suErr","fgForm","fgErr","rsForm","rsErr","pwId","pwPass","pwBtn"]) {
  const e = el(); e.classList = { add: c => e.classes.add(c), remove: c => e.classes.delete(c) }; els["#" + id] = e;
}
els["#suForm"].hidden = els["#fgForm"].hidden = els["#rsForm"].hidden = els["#updBanner"].hidden = true;
let apiCalls = 0, entered = 0, spoken = 0, release;
const ctx = vm.createContext({
  $: s => els[s] || null, S: { vf: false }, console, setTimeout, clearTimeout,
  localStorage: { getItem: () => null },
  t: (k, v) => v ? `${k}:${v}` : k, speak: () => spoken++, errText: () => "netErr",
  normId: v => v.trim().toLowerCase(), setSession: () => {}, enter: () => entered++,
  api: async path => { apiCalls++; if (path !== "auth/login") throw new Error(path);
    await new Promise(r => release = r); return { ok: true }; },
});
vm.runInContext(code + "\nthis.__f = { toast, toastPlain, showUpdBanner, hideUpdBanner, submitPwLogin, get pending() { return updPendingV; } };", ctx);
const F = ctx.__f, ev = { preventDefault() {} };

// Auth open: overlays cannot show, update is deferred not lost
F.toast("Voices failed to load", false); F.toastPlain("Kokoro failed");
ok(!els["#toast"].classes.has("show"), "Kokoro/voice toast never shows over login");
F.showUpdBanner("julie-v999");
ok(els["#updBanner"].hidden && F.pending === "julie-v999", "update banner deferred on login, pending kept");

// Empty password: visible inline error, no request
els["#pwId"].value = "dummy@example.test"; els["#pwPass"].value = "";
els["#pwBtn"].onclick(ev);
ok(els["#pwErr"].textContent === "needPw" && apiCalls === 0, "empty password = inline error, no request");

// The tap itself submits; tap+form-submit+double tap = ONE request
els["#pwPass"].value = "mock-only";
els["#pwBtn"].onclick(ev); els["#pwForm"].onsubmit(ev); els["#pwBtn"].onclick(ev);
ok(apiCalls === 1 && els["#pwBtn"].disabled, "login tap submits once, in-flight guard holds");
release(); await new Promise(r => setTimeout(r, 10));
ok(entered === 1 && !els["#pwBtn"].disabled && els["#pwPass"].value === "", "success enters, button re-enabled, password cleared");

// After login the deferred update is offered; clearing it is final
els["#login"].hidden = true; F.showUpdBanner(F.pending);
ok(!els["#updBanner"].hidden && els["#updText"].textContent === "updBanner:julie-v999", "deferred banner shows after login");
F.hideUpdBanner();
ok(els["#updBanner"].hidden && F.pending === "", "cleared update never resurrects");
F.toastPlain("later");
ok(els["#toast"].classes.has("show"), "toasts still work inside the app");
console.log(`LOGIN-V225 ${n}/${n} PASS`);
