// v143: password-reset phone resolution (verified > linked set > pending).
import { readFileSync } from "fs";
const SRC = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = (start, end) => { const i = SRC.indexOf(start); const j = SRC.indexOf(end, i); if (i < 0 || j < 0) { console.log("authtest: segment not found", start); process.exit(1); } return SRC.slice(i, j); };
const code = grab("function appNum", "function appAllowed") + grab("const normEmail", "async function newSession") + grab("// v143: phones a reset code", "function pwBad");
const parseRec = s => { try { return JSON.parse(s); } catch { return null; } };
const { acctResetPhones } = new Function("parseRec", code + "\nreturn { acctResetPhones };")(parseRec);
class KV { constructor() { this.m = new Map(); } async get(k) { return this.m.has(k) ? this.m.get(k) : null; } async put(k, v) { this.m.set(k, String(v)); } async delete(k) { this.m.delete(k); } }
let pass = 0, fail = 0; const ck = (n, c) => { if (c) pass++; else { fail++; console.log("FAIL", n); } };
// verified phone first
{ const env = { KV: new KV() }; const r = await acctResetPhones(env, { uid: "a1", phone: "919876543210", pphone: "911111111111" }); ck("verified first", r[0] === "919876543210" && r.includes("911111111111")); }
// linked set phone (Ajju shape: email acct linked to WA phone)
{ const env = { KV: new KV() }; await env.KV.put("link:u_a2", JSON.stringify(["u_a2", "917993610173"])); const r = await acctResetPhones(env, { uid: "a2", phone: "", pphone: "" }); ck("linked phone found", r.includes("917993610173")); }
// linked account's verified phone via 2nd hop
{ const env = { KV: new KV() }; await env.KV.put("link:u_a3", JSON.stringify(["u_a3", "u_b3"])); await env.KV.put("acct:b3", JSON.stringify({ uid: "b3", phone: "918888888888" })); const r = await acctResetPhones(env, { uid: "a3", phone: "", pphone: "" }); ck("linked acct phone", r.includes("918888888888")); }
// pending only
{ const env = { KV: new KV() }; const r = await acctResetPhones(env, { uid: "a4", phone: "", pphone: "917777777777" }); ck("pending phone", r.length === 1 && r[0] === "917777777777"); }
// none
{ const env = { KV: new KV() }; const r = await acctResetPhones(env, { uid: "a5", phone: "", pphone: "" }); ck("no phones", r.length === 0); }
console.log(`authtest: ${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
