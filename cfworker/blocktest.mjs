// Block library rig: registry entries ki test undha, test file undha,
// connections unnaya, ready block ki proof undha, combo assembler
// divya.js lo undha ani check. Ajju puzzle-box idea 2026-12-22.
import fs from "node:fs";
const reg = JSON.parse(fs.readFileSync(new URL("./blockregistry.json", import.meta.url), "utf8"));
const src = fs.readFileSync(new URL("./divya.js", import.meta.url), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? "PASS " : "FAIL ") + name); };
ok("registry version", !!reg.version);
ok("blocks >= 15", reg.blocks.length >= 15);
const names = new Set();
for (const b of reg.blocks) {
  ok(b.name + " unique", !names.has(b.name)); names.add(b.name);
  ok(b.name + " purpose+edges", !!b.purpose && Array.isArray(b.in) && b.in.length > 0 && Array.isArray(b.out) && b.out.length > 0);
  ok(b.name + " status valid", ["ready", "partial", "missing"].includes(b.status));
  if (b.status === "ready") {
    ok(b.name + " ready has test", !!b.test);
    ok(b.name + " ready has proof", !!b.proof && b.proof !== "none");
  }
  if (b.test) {
    const f = b.test.replace(/^(node|python3)\s+/, "");
    ok(b.name + " test file exists", fs.existsSync(new URL("../" + f, import.meta.url)) || fs.existsSync(new URL("./" + f.replace(/^cfworker\//, ""), import.meta.url)));
  }
}
ok("combo assembler in code", /function comboAppHtml/.test(src) && /function comboAppCheck/.test(src));
ok("combo route before snake/shop", src.indexOf("isComboOrder(raw)") > -1 && src.indexOf("isComboOrder(raw)") < src.indexOf("isSnakeOrder(raw) &&"));
ok("missing blocks honest", reg.blocks.filter(b => b.status === "missing").every(b => b.proof === "none" || b.proof === "none-cleared"));
console.log(`blocktest ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
