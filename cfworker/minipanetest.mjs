// Mini-pane box rig (Ajju 2026-12-23 night): shell lo mini ops unnaya,
// backup seed undha, false-done ledha ani check. Phone proof kaadhu.
import { readFileSync, existsSync } from "fs";
const shell = process.env.HOME + "/workspace/divya-shell-v37";
let p = 0, f = 0;
const c = (b, n) => { if (b) p++; else { f++; console.log("FAIL", n); } };
const logic = readFileSync(shell + "/android/app/src/main/java/dev/n8n00101/divya/MiniLogic.java", "utf8");
const svc = readFileSync(shell + "/android/app/src/main/java/dev/n8n00101/divya/MiniPaneService.java", "utf8");
const plugin = readFileSync(shell + "/android/app/src/main/java/dev/n8n00101/divya/DivyaPlugin.java", "utf8");
const manifest = readFileSync(shell + "/android/app/src/main/AndroidManifest.xml", "utf8");
const index = readFileSync(shell + "/www/index.html", "utf8");
for (const op of ["mini_open","mini_screen","mini_tap","mini_type","mini_scroll","mini_back","mini_close","mini_search","mini_play"])
  c(logic.includes(op) && svc.includes(op), "op " + op);
c(logic.includes("165") && logic.includes("280"), "165x280");
c(svc.includes("TYPE_APPLICATION_OVERLAY"), "overlay pane");
c(svc.includes("playingJs"), "honest playing check");
c(plugin.includes("isMiniOp") && plugin.includes("SEED_ORIGINS"), "plugin route + backup seed");
c(manifest.includes("MiniPaneService"), "manifest service");
c(index.includes("julie-backup-4") && index.includes("julie-own-test"), "index backup seed");
c(!svc.includes("GLOBAL_ACTION"), "main screen touch ledhu");
console.log(`minipane rig ${p}/${p + f}`);
process.exit(f ? 1 : 0);
