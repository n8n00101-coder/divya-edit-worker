// jan1 speckit-18: own-CF #3 misroute root (0534 live). Order
// "naa own Cloudflare account Workers AI key setup cheyu" normalized
// t lo cloudflare + cloudflareai rendu unnayi; setupProviderInText
// id-loop cloudflare (server) mundhu match chesi provider=cloudflare
// ayyindhi, runnerSingle kaadhu -> pendingExplicit queue, defaults
// chain current ledhu -> job orphan not-started 376s. Fix: normalized
// cloudflareai explicit check id-loop mundu. Rig: source probe +
// function extract eval, network ledhu.
import fs from "node:fs";
import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const src = fs.readFileSync(path.join(HERE, "divya.js"), "utf8");
let pass = 0, fail = 0;
const T = (label, cond) => { console.log((cond ? "PASS " : "FAIL ") + label); cond ? pass++ : fail++; };

T("build speckit-18", src.includes('JULIE_BUILD = "2027-01-01-speckit-18"'));
const fnStart = src.indexOf("function setupProviderInText");
const fn = src.slice(fnStart, src.indexOf("\n}", fnStart) + 2);
T("cloudflareai check id-loop mundu", fn.indexOf('t.includes(" cloudflareai ")') > -1 && fn.indexOf('t.includes(" cloudflareai ")') < fn.indexOf("const ids"));
// extract + eval with stubs (SETUP_PROVIDERS order: cloudflare before cloudflareai, live order)
const SETUP_PROVIDER_ALIASES = { "cloudflare workers ai": "cloudflareai", "workers ai": "cloudflareai" };
const SETUP_PROVIDERS = { cloudflare: {}, cloudflareai: {}, groq: {}, gemini: {} };
const WA_SETUP_PROVIDERS = ["gemini", "cloudflare", "cloudflareai", "groq"];
const ACCOUNT_RUNNER_PROVIDERS = {};
const setupProviderInText = eval("(" + fn.replace("function setupProviderInText", "function") + ")");
T("own CF workers ai key -> cloudflareai", setupProviderInText("naa own cloudflare account cloudflareai key setup cheyu okkate") === "cloudflareai");
T("workers ai alias -> cloudflareai", setupProviderInText("workers ai key setup cheyu") === "cloudflareai");
T("bare cloudflare server -> cloudflare", setupProviderInText("cloudflare server setup cheyu") === "cloudflare");
T("groq -> groq", setupProviderInText("groq key setup cheyu") === "groq");
console.log(`speckit18test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
