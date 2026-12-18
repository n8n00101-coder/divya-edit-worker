// Mini/desktop routing (Ajju 2026-12-18 18:05): Julie herself decides
// mini vs API vs Linux/desktop per task, enters mini herself, reads
// OTP from connected email herself, clicks Yes herself. Rig only:
// in-memory KV, stubbed network, fake code in stub mail only.
// Run: node cfworker/miniroutetest.mjs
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
const b64u = s => Buffer.from(s).toString("base64url");
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes("generativelanguage.googleapis.com")) {
    const body = String((opts && opts.body) || "");
    const txt = body.includes("OTPTESTMARKER") ? '{"action":"type_otp","provider":"generic"}' : "Sare.";
    return Response.json({ candidates: [{ content: { parts: [{ text: txt }] } }] });
  }
  if (u.includes("api.groq.com")) return Response.json({ data: [] });
  if (u.includes("gmail.googleapis.com/gmail/v1/users/me/messages?")) return Response.json({ messages: [{ id: "m1" }] });
  if (u.includes("gmail.googleapis.com/gmail/v1/users/me/messages/m1")) return Response.json({
    internalDate: String(Date.now()),
    payload: { headers: [{ name: "From", value: "noreply@example.com" }, { name: "Subject", value: "Verify your login" }],
      parts: [{ mimeType: "text/plain", body: { data: b64u("Your verification code is 482916. It expires soon.") } }] },
  });
  if (u.includes("api.cloudflare.com/client/v4/user/tokens/verify")) return Response.json({ success: true, result: { status: "active" } });
  if (u.includes("api.cloudflare.com/client/v4/accounts")) return Response.json({ success: true, result: [{ id: "ownacct", name: "Own" }] });
  if (u.includes("api.github.com")) return new Response(null, { status: 204 });
  return new Response("stub-404", { status: 404 });
};
let seqUser = 0;
function freshUser() {
  seqUser++;
  const num = "91981000" + String(1000 + seqUser);
  const uid = "um" + seqUser;
  const tok = (seqUser.toString(16).padStart(4, "0") + "abcdef").padEnd(48, "0");
  store.set(`acct:${uid}`, JSON.stringify({ uid, name: "Test", email: `user${seqUser}@example.com`, phone: num, pwv: 1, created: 1 }));
  store.set(`sess:${tok}`, `a:${uid}:1`);
  store.set(`ph:${num}`, uid);
  return { num, uid, tok };
}
const env = { KV, APP_KEK: Buffer.alloc(32, 7).toString("base64"), RUNNER_KEY: "test-runner", GH_TOKEN: "ghp_test", GH_REPO: "owner/repo", OWNERS: "", FRIENDS: "", GROQ_KEY: "", GEMINI_KEY: "test-gemini", WA_TOKEN: "wa-test", PHONE_ID: "1555000111" };
const worker = (await import(pathToFileURL(path.join(HERE, "divya.js")).href)).default;
async function call(method, p, body, headers = {}) {
  const r = await worker.fetch(new Request("https://divya.test" + p, { method, headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, { waitUntil() {}, passThroughOnException() {} });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}
const chat = (u, text) => call("POST", "/api/chat", { text, lang: "te" }, { authorization: `Bearer ${u.tok}` });
const rec = k => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
const tasksOf = n => [...store.keys()].filter(k => k.startsWith(`phonetask:${n}:`)).map(rec).filter(Boolean);

// 1. Insta reel post -> Julie decides mini, enters herself, no user step
{ const u = freshUser();
  const r = await chat(u, "insta lo reel post cheyu");
  const ts = tasksOf(u.num).filter(t => t.kind === "chat");
  check(r.json.intent === "screentask" && r.json.route === "mini" && ts.length === 1 && ts[0].route === "mini"
    && ts[0].otp === "connected-email-first" && ts[0].yes === "julie-clicks-under-allow"
    && /mini loki velli/.test(r.json.reply || "") && /OTP.*nene chadivi enter/.test(r.json.reply || "")
    && !/tap cheyyi|open cheyyi|nuvvu cheyyi/.test(r.json.reply || ""),
    "insta reel post -> Julie mini herself, OTP/Yes hers, no user step", { r: r.json, ts });
}
// 2. Linux named -> desktop surface, Julie herself
{ const u = freshUser();
  const r = await chat(u, "linux lo insta open chesi reel post cheyu");
  check(r.json.intent === "screentask" && r.json.route === "desktop" && /Linux\/desktop lo nene/.test(r.json.reply || ""),
    "linux named -> desktop surface, Julie herself", r.json);
}
// 3. OTP enter order -> mini
{ const u = freshUser();
  const r = await chat(u, "otp enter cheyu");
  check(r.json.intent === "screentask" && r.json.route === "mini", "otp enter -> mini", r.json);
}
// 4. Server setup keeps own machinery (API first, mini for sign-in step)
{ const u = freshUser();
  await call("POST", "/api/setup/passcard", { provider: "chain", password: "SavedPass-12345" }, { authorization: `Bearer ${u.tok}` });
  const r = await chat(u, "server setup cheyu go head");
  const ts = tasksOf(u.num).filter(t => t.kind === "cf-own-server");
  check(ts.length === 1 && /mini lo sign-in/.test(r.json.reply || ""), "server setup -> saved-login mini task (Linux/mini route)", { r: r.json, ts });
}
// 5. type_otp: code read from connected email server-side, typed by
//    app only, never in task record/chat
{ const u = freshUser();
  store.set(`gaccts:${u.num}`, JSON.stringify({ list: [{ id: "a1", email: `user1@example.com`, gmail: true, yt: false, state: "ok" }], def: "a1" }));
  store.set(`tok:${u.num}:google`, JSON.stringify({ access_token: "stub-access", at: Date.now(), expires_in: 3600 }));
  const r = await chat(u, "insta lo reel post cheyu OTPTESTMARKER");
  const t = tasksOf(u.num).find(x => x.kind === "chat");
  const step = await call("POST", "/api/phone-task/step", { id: t.id, driver: "d1", snapshot: { text: "Enter verification code", elements: [] } }, { authorization: `Bearer ${u.tok}` });
  const after = rec(`phonetask:${u.num}:${t.id}`);
  check(step.json.action && step.json.action.action === "type_otp" && step.json.action.text === "482916"
    && !JSON.stringify(after).includes("482916") && !(r.json.reply || "").includes("482916"),
    "type_otp -> code from connected email, app-typing only, never stored/shown", { step: step.json && step.json.action && step.json.action.action });
}
// 6. type_otp with no connected email -> wait/retry, no user ask yet
{ const u = freshUser();
  const r = await chat(u, "insta lo reel post cheyu OTPTESTMARKER");
  const t = tasksOf(u.num).find(x => x.kind === "chat");
  const step = await call("POST", "/api/phone-task/step", { id: t.id, driver: "d1", snapshot: { text: "Enter verification code", elements: [] } }, { authorization: `Bearer ${u.tok}` });
  check(step.json.action && step.json.action.action === "wait", "no connected email yet -> Julie waits/retries herself", step.json);
}
// 7. Account creation, API possible -> server route, no screen task
{ const u = freshUser();
  const r = await chat(u, "api tho account create cheyu");
  const ts = tasksOf(u.num).filter(t => t.kind === "chat");
  check(ts.length === 0 && r.json.route !== "mini", "account creation API -> server route, no mini task", { r: r.json, ts });
}
// 8. Account creation needing phone/Yes -> humanized mini, user free
{ const u = freshUser();
  const r = await chat(u, "phone lo account create cheyu yes prompt vasthe nuve click cheyu");
  const ts = tasksOf(u.num).filter(t => t.kind === "chat");
  check(r.json.intent === "screentask" && r.json.route === "mini" && ts.length === 1 && ts[0].humanized === true
    && !/tap cheyyi|open cheyyi|nuvvu cheyyi/.test(r.json.reply || ""),
    "account creation device/Yes -> humanized mini, user not involved", { r: r.json, ts });
}
// 9. App-only account creation -> mini
{ const u = freshUser();
  const r = await chat(u, "app lo account create cheyu sms otp vastundhi");
  check(r.json.intent === "screentask" && r.json.route === "mini", "app-only/SMS account creation -> mini", r.json);
}
// 10. Captcha teach-first (Ajju 19:06): free-route first, show in chat, teach, ask again, fallback — never self-solve
{ const u = freshUser();
  const r = await chat(u, "insta lo reel post cheyu");
  const ts = tasksOf(u.num).filter(t => t.kind === "chat");
  const consent = rec(`wholetaskconsent:${u.num}`);
  check(ts.length === 1 && ts[0].captcha === "captcha-free-first-teach-ask-fallback"
    && JSON.stringify(ts[0].signinRoutes) === JSON.stringify(["saved-login","passkey-biometric","google-apple-signin-yes-in-mini","phone-otp","email-magic-link-otp"])
    && Array.isArray(ts[0].captchaFallback) && ts[0].captchaFallback.includes("alternate-service-same-job")
    && consent && consent.captchaRoute === "captcha-free-first-teach-ask-fallback"
    && /captcha leni vidhanam/.test(r.json.reply || "") && /chat lo chupinchi modata simple Telugu lo nerpinchi malli adugutha/.test(r.json.reply || "")
    && !/nene mini lo solve|nene solve chesi/.test(r.json.reply || ""),
    "captcha -> free-route first, teach in chat, ask again, fallback; Julie never self-solves", { r: r.json, ts, consent });
}
console.log(`\nminiroute: ${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
