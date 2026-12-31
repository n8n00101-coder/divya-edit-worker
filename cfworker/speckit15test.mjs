// jan1 speckit-15: OpenRouter one-tap completion settle gap.
// Root: pre-auth callback settleChainKey ni res.ok gate tho pilichedhi —
// fresh-key verify propagation fail aithe key sealed-valid ayina chain
// current paused lone aagipothundhi, retest/settle path inkoti ledhu.
// Authenticated callback copy lo state exchange mundu delete (tap burn),
// verify retry ledhu, settle ye ledhu. Rig: source probe, network ledhu.
import fs from "node:fs";
import path from "node:path";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const src = fs.readFileSync(path.join(HERE, "divya.js"), "utf8");
let pass = 0, fail = 0;
const T = (label, cond) => { console.log((cond ? "PASS " : "FAIL ") + label); cond ? pass++ : fail++; };

T("build speckit-15", src.includes('JULIE_BUILD = "2027-01-01-speckit-15"'));
T("pre-auth settle res.ok gate ledhu", !src.includes('if (res.ok) await settleChainKey(env, rec.user, "openrouter")'));
T("pre-auth settle unconditional", src.includes('await settleChainKey(env, rec.user, "openrouter")'));
T("auth callback settle undhi", src.includes('await settleChainKey(env, u.n, "openrouter")'));

// auth callback block: state delete exchange tharvatha maatrame
const authStart = src.indexOf('if (p === "keys/openrouter/callback" && req.method === "GET") {');
const authBlock = src.slice(authStart, authStart + 2600);
const delAt = authBlock.indexOf("env.KV.delete(`orpkce:${state}`)");
const exchAt = authBlock.indexOf("openrouter.ai/api/v1/auth/keys");
T("auth callback block dorikindi", authStart > 0 && delAt > 0 && exchAt > 0);
T("auth state delete exchange tharvatha", delAt > exchAt);
T("auth verify retry undhi", authBlock.includes("for (let i = 0; i < 2 && !res.ok; i++)"));
T("auth settle seal tharvatha", authBlock.indexOf("settleChainKey") > authBlock.indexOf("storeKey"));

// settleChainKey swa live-probe chesthundhi (gate redundant proof)
const settleStart = src.indexOf("async function settleChainKey");
T("settleChainKey live-probe", src.slice(settleStart, settleStart + 700).includes("storedModelKeyCheck"));

console.log(`speckit15test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
