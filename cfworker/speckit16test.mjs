// jan1 speckit-16: one-tap completion parity gaps (best-route a/b).
// Roots traced in code:
// 1) oauthRoutes state ni token exchange MUNDU delete chesedhi —
//    transient Google/Meta token fail okka-tap link burn, user malli
//    order ivvali (OR callback dec25 fix ee door ki raaledhu).
// 2) POST keys/openrouter third copy: verify retry ledhu, settle ledhu
//    (speckit-15 rendu callback copies maatrame fix chesindhi).
// 3) keys/save manual seal+verify, keys/test re-verify pass, Google
//    connect/login Gemini provision seal — anni settleChainKey
//    pilavaledhu, chain current paused lone aagipothundhi.
// Rig: source probe, network ledhu.
import fs from "node:fs";
import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const src = fs.readFileSync(path.join(HERE, "divya.js"), "utf8");
let pass = 0, fail = 0;
const T = (label, cond) => { console.log((cond ? "PASS " : "FAIL ") + label); cond ? pass++ : fail++; };

T("build speckit-17 (speckit-16 fix land owed)", src.includes("2027-01-01-speckit-17"));

// 1) oauth block: state delete exchange success tharvatha maatrame
const oauthStart = src.indexOf("async function oauthRoutes");
const oauthBlock = src.slice(oauthStart, src.indexOf("const CALL_URL", oauthStart));
const exchAt = oauthBlock.indexOf("oauth2.googleapis.com/token");
const firstDel = oauthBlock.indexOf("env.KV.delete(`oauth:${state}`)");
T("oauth block dorikindi", oauthStart > 0 && exchAt > 0 && firstDel > 0);
T("oauth state delete exchange tharvatha", firstDel > exchAt);
T("google+meta rendu delete-after-success", (oauthBlock.match(/speckit-16 exchange success tharvatha/g) || []).length === 2);
T("pre-exchange delete ledhu", !oauthBlock.includes('cancel). WhatsApp lo malli /connect try cheyyi.");\n    await env.KV.delete'));

// 2) POST keys/openrouter copy
const postStart = src.indexOf('if (p === "keys/openrouter") {');
const postBlock = src.slice(postStart, postStart + 2200);
T("POST openrouter block dorikindi", postStart > 0);
T("POST verify retry undhi", postBlock.includes("for (let i = 0; i < 2 && !res.ok; i++)"));
T("POST settle seal tharvatha", postBlock.indexOf("settleChainKey") > postBlock.indexOf("storeKey") && postBlock.indexOf("storeKey") > 0);

// 3) keys/save + keys/test settle
const saveStart = src.indexOf('if (p === "keys/save") {');
const saveBlock = src.slice(saveStart, saveStart + 1600);
T("keys/save settle undhi", saveBlock.includes("await settleChainKey(env, u.n, prov)"));
const testStart = src.indexOf('if (p === "keys/test") {');
const testBlock = src.slice(testStart, testStart + 1400);
T("keys/test pass aithe settle", testBlock.includes("if (res.ok) await settleChainKey(env, u.n, prov)"));

// 4) Gemini provision settle rendu chotla (connect + login)
T("google connect gemini settle", oauthBlock.includes('await settleChainKey(env, s.user, "gemini")'));
T("google login gemini settle", oauthBlock.includes('await settleChainKey(env, nid, "gemini")'));

// settleChainKey swa live-probe (gate redundant proof, speckit-15 parity)
const settleStart = src.indexOf("async function settleChainKey");
T("settleChainKey live-probe", src.slice(settleStart, settleStart + 700).includes("storedModelKeyCheck"));

console.log(`speckit16test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
