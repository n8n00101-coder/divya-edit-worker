// v223 Julie Private DNS self-setup — mocked bridge + static tests.
// Extracts the real DNS-CORE block from app.js and runs it with stubs;
// no network, no phone, no credentials.
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const sw = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
let n = 0, bad = 0;
const ck = (name, ok) => { n++; if (!ok) { bad++; console.log("FAIL", name); } };

// static: manual typing gone, exact bridge names, consent only in dnsRun
ck("no dnsSteps/manual steps", !app.includes("dnsSteps") && !app.includes("PRIVATE_DNS_SETTINGS") && !app.includes("1.1.1.1 / dns.google"));
ck("no wrong hostname", !app.includes("1.1.1.1.cloudflare-dns.com"));
ck("correct hostname", app.includes('DNS_HOSTNAME = "one.one.one.one"'));
ck("bridge names exact", ["p.dnsStatus()", "p.dnsSet({ consent: true, checkHealth: true })", "p.dnsRestore({ consent: true })"].every(x => app.includes(x)));
ck("web never sends hostname to bridge", !/dns(Set|Restore)\(\{[^}]*hostname/.test(app));
ck("consent:true only twice (set+restore)", (app.slice(app.indexOf("DNS-CORE-START"), app.indexOf("DNS-CORE-END")).match(/consent: true/g) || []).length === 2);
ck("voice allow wired", app.includes('text: ask + " " + t("voiceAllowHint"), onYes: go'));
ck("chat local intent wired", app.includes("dnsIntent(text)") && app.includes("askDns(dnsWant"));
ck("banner+setup+settings controls", (html.match(/data-dns-set/g) || []).length === 2 && (html.match(/data-dns-restore/g) || []).length === 2 && html.includes("data-dns hidden"));
ck("version sync", (() => { const a = (app.match(/APP_V = "(julie-v\d+)"/) || [])[1]; const s = (sw.match(/V = "(julie-v\d+)"/) || [])[1]; return !!a && a === s; })());
ck("strings 4 packs", (app.match(/dnsNeedApp:/g) || []).length === 4 && (app.match(/dnsRestoreAsk:/g) || []).length === 4);
ck("six-account untouched by dns", !/dns[\s\S]{0,200}six/i.test(app.slice(app.indexOf("DNS-CORE-START"), app.indexOf("DNS-CORE-END"))));

// mocked run of the real core
const core = app.slice(app.indexOf("/* DNS-CORE-START"), app.indexOf("/* DNS-CORE-END */"));
let plugin = null, sheetCall = null, toasts = [], netOk = true;
const env = {
  divyaPlugin: () => plugin,
  t: k => k, sleep: ms => new Promise(r => setTimeout(r, Math.min(ms, 5))),
  $$: () => [], toast: m => toasts.push(m),
  sheet: (msg, btns, voice) => { sheetCall = { msg, btns, voice }; },
  netCheck: async () => netOk,
};
const F = new Function(...Object.keys(env), core + "; return { dnsIntent, dnsVerified, dnsBridge, askDns, dnsRun, dnsStateLine };");
const d = F(...Object.values(env));

ck("intent set te", d.dnsIntent("Julie DNS set cheyyi") === "set");
ck("intent fix en", d.dnsIntent("fix my private DNS") === "set");
ck("intent restore", d.dnsIntent("DNS auto ki venakki marchu") === "restore");
ck("intent question not order", d.dnsIntent("what is DNS?") === "");
ck("intent no dns", d.dnsIntent("set a reminder") === "");
ck("verified needs readback", !d.dnsVerified({ ok: true }, "set") && d.dnsVerified({ ok: true, verified: true, state: "correct" }, "set") && !d.dnsVerified({ ok: true, verified: false, state: "correct" }, "set") && d.dnsVerified({ ok: true, state: "auto" }, "restore"));

// old shell / browser: honest app-update, no sheet, no fake success
plugin = { phoneControl() {} }; let said = [];
await d.askDns("set", m => said.push(m));
ck("old shell honest", said.join() === "dnsNeedApp" && !sheetCall);
plugin = null; said = []; await d.askDns("set", m => said.push(m));
ck("browser honest", said.join() === "dnsNeedApp");

// full flow: status wrong -> Allow sheet (screen+voice) -> consent write -> verified
let calls = [];
plugin = {
  dnsStatus: async () => ({ ok: true, state: "wrong_hostname" }),
  dnsSet: async a => { calls.push(["set", a]); return { ok: true, verified: true, state: "correct", route: "helper", health: "ok" }; },
  dnsRestore: async a => { calls.push(["restore", a]); return { ok: true, verified: true, state: "auto", route: "direct" }; },
};
said = []; await d.askDns("set", m => said.push(m));
ck("allow sheet screen+voice", sheetCall && sheetCall.btns[0].label === "allow" && typeof sheetCall.voice.onYes === "function" && calls.length === 0);
await sheetCall.voice.onYes(); await new Promise(r => setTimeout(r, 20));
ck("voice yes writes with consent", calls.length === 1 && calls[0][1].consent === true && calls[0][1].checkHealth === true && !("hostname" in calls[0][1]));
ck("verified success said", said.includes("dnsDone"));

// restore Auto
sheetCall = null; said = []; await d.askDns("restore", m => said.push(m));
await sheetCall.btns[0].fn(); await new Promise(r => setTimeout(r, 20));
ck("restore auto", calls[1][0] === "restore" && said.includes("dnsRestored"));

// bridge failure / needsConfirmation / correct-but-no-net stay honest
plugin.dnsSet = async () => ({ ok: false, reason: "settings_drive_timeout", state: "auto" });
said = []; await d.dnsRun("set", m => said.push(m));
ck("failure honest", said.includes("dnsFailed") && !said.includes("dnsDone"));
plugin.dnsSet = async () => ({ ok: false, needsConfirmation: true, filled: true });
said = []; await d.dnsRun("set", m => said.push(m));
ck("one save tap honest", said.includes("dnsNeedConfirm"));
plugin.dnsSet = async () => ({ ok: true, verified: true, state: "correct", health: "unreachable" }); netOk = false;
said = []; await d.dnsRun("set", m => said.push(m));
ck("correct but server down said plainly", said.includes("dnsDoneNoNet"));
plugin.dnsStatus = async () => ({ ok: true, state: "correct" }); sheetCall = null; said = [];
await d.askDns("set", m => said.push(m));
ck("already correct no ask", said.includes("dnsAlready") && !sheetCall);

console.log(`dnsselftest: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
