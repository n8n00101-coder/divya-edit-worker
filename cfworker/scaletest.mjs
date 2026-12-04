// Scale hardening battery (2026-12-04): per-user rate limits, read cache,
// heavy-job backpressure. Helpers are extracted from the real source and run
// against a mocked KV (named as a mock). Run: node scaletest.mjs
import { readFileSync } from "fs";
let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) pass++; else { fail++; console.log("WRONG", n, x); } };
const src = readFileSync(new URL("./app_api.js", import.meta.url), "utf8");
const divya = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
check("helpers in app_api", src.includes("function rlCheck") && src.includes("async function heavyGate"));
check("helpers mirrored in divya.js", divya.includes("function rlCheck") && divya.includes("async function heavyGate"));
check("rate wiring in dispatch", src.includes('rlCheck(u.n, "heavy", 8, 60000)') && src.includes('rlCheck(u.n, "chat", 30, 60000)'));
check("status cache wired", src.includes('readCacheGet(u.n, "status", 5000)'));
check("tokens cache wired", src.includes('readCacheGet(u.n, "tokens", 5000)'));
check("busy honesty (no tokens cut)", src.includes("no tokens were cut"));
// extract + run the real helper block
const block = src.slice(src.indexOf("const _rl = new Map()"), src.indexOf("const APP_ORIGINS"));
const env = { KV: { m: new Map(), async get(k) { return this.m.get(k) ?? null; }, async put(k, v) { this.m.set(k, v); } } };
const { rlCheck, readCacheGet, readCacheSet, heavyGate } = new Function("env", block + "\nreturn { rlCheck, readCacheGet, readCacheSet, heavyGate };")(env);
// chat bucket: 30 ok, 31st blocked with retry
let ok30 = true; for (let i = 0; i < 30; i++) ok30 = ok30 && rlCheck("u1", "chat", 30, 60000).ok;
check("chat 30/min allowed", ok30);
const blocked = rlCheck("u1", "chat", 30, 60000);
check("chat 31st blocked + retry_s", !blocked.ok && blocked.retry_s >= 1);
check("other user unaffected", rlCheck("u2", "chat", 30, 60000).ok);
// heavy bucket tighter
let ok8 = true; for (let i = 0; i < 8; i++) ok8 = ok8 && rlCheck("u1", "heavy", 8, 60000).ok;
check("heavy 8/min allowed, 9th blocked", ok8 && !rlCheck("u1", "heavy", 8, 60000).ok);
// read cache
readCacheSet("u1", "status", { ok: true, n: 1 });
check("read cache hit within TTL", readCacheGet("u1", "status", 5000)?.n === 1);
check("read cache miss other user", readCacheGet("u9", "status", 5000) === null);
// heavy gate: 40 ok, 41st busy (mocked KV)
let ok40 = true; for (let i = 0; i < 40; i++) ok40 = ok40 && (await heavyGate(env)).ok;
check("heavy gate 40/min allowed (mock KV)", ok40);
check("heavy gate 41st busy", !(await heavyGate(env)).ok);
console.log(`scaletest: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
