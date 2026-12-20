// dec20: scoped keys/server grants must not clobber earlier consent scope.
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const fn = src.match(/function mergeConsentScope[\s\S]*?\n}\n/)[0];
const mergeConsentScope = new Function(fn + "; return mergeConsentScope;")();
let pass = 0, fail = 0;
const T = (n, c) => { if (c) { pass++; console.log("PASS", n); } else { fail++; console.log("FAIL", n); } };
T("keys grant keeps server", mergeConsentScope("server", "keys") === "server+keys");
T("server grant keeps keys", mergeConsentScope("keys", "server") === "keys+server");
T("full scope kept", mergeConsentScope("accounts+keys+captchas+server", "keys") === "accounts+keys+captchas+server");
T("no prev", mergeConsentScope("", "keys") === "keys");
T("null prev", mergeConsentScope(null, "server") === "server");
T("no dup", mergeConsentScope("keys+server", "server") === "keys+server");
T("waRetry uses merge", /fresh-pending-ask/.test(src) && src.includes('mergeConsentScope(parseRec(await env.KV.get(`setupconsent:${user}`)'));
T("waSetup uses merge", src.includes('via: scoped.source, providers: ids, email') && (src.match(/mergeConsentScope\(/g) || []).length >= 5);
T("sweep trace log", src.includes("log: log.slice(-12)"));
T("sweep scope trace", src.includes('trace("candidate", "scope="'));
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
