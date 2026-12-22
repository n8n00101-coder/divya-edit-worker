// Plugin chat routing battery (main tests dec19): install/use/
// remove/list orders must NOT start a plugin/app build, negated and
// correction forms keep the positive remainder, plugin vs app-build
// vs reel/video confusion stays separated, named plugins extract to
// registry ids. Extracts the real functions from divya.js.
// Run: node pluginroutetest.mjs
import { readFileSync } from "fs";
const src = readFileSync(new URL("./divya.js", import.meta.url), "utf8");
const grab = re => src.match(re)[0];
const code = [
 grab(/function isNegatedStop\(text\) \{[\s\S]*?\n\}/),
  grab(/const PLUGIN_STYLES = \{[\s\S]*?\};/),
  grab(/const PLUGIN_TOOLS = \{[\s\S]*?\};/),
  "const setupProviderInText = () => null;",
  grab(/function pluginNameInText\(t\) \{[\s\S]*?\n\}/),
  grab(/function explicitChatIntent\(text\) \{[\s\S]*?\n\}/),
].join("\n");
const { explicitChatIntent } = new Function(code + "; return { explicitChatIntent }")();
let pass = 0, fail = 0;
const T = (name, msg, expKind, expAction, expPlugin) => {
  const r = explicitChatIntent(msg);
  const ok = (r?.kind || null) === expKind && (expAction === undefined || r?.action === expAction)
    && (expPlugin === undefined || (r?.plugin?.id || null) === expPlugin);
  if (ok) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, JSON.stringify(msg), "got", JSON.stringify(r), "exp", expKind, expAction, expPlugin); }
};
// remove/uninstall: opposite of build — the confirmed defect
T("remove named", "transcribe plugin remove cheyu", "plugin", "remove", "tool:transcribe");
T("uninstall", "plugin uninstall cheyu", "plugin", "remove", null);
T("teeseyyi", "ee plugin teeseyyi", "plugin", "remove", null);
T("remove voice clone", "voice clone plugin remove cheyyi", "plugin", "remove", "tool:voice_clone_speak");
// install/add: English + Telugu, named extraction
T("install en", "install the transcribe plugin", "plugin", "install", "tool:transcribe");
T("install te", "ee plugin install cheyyi", "plugin", "install", null);
T("add", "kotha plugin add cheyyi", "plugin", "install", null);
T("install mind map", "mind map plugin install cheyu", "plugin", "install", "style:E");
// use: not a build; video work keeps video route (null here)
T("use style B", "style B plugin use cheyu", "plugin", "use", "style:B");
T("use plain", "plugin use cheyu", "plugin", "use", null);
T("use with video", "mind map plugin use chesi video cheyu", null);
T("plugin tho reel", "plugin tho reel cheyu", null);
// list
T("list chupinchu", "plugins list chupinchu", "plugin", "list");
T("enni plugins", "enni plugins unnayi", "plugin", "list");
T("naa plugins enti", "naa plugins enti", "plugin", "list");
T("plugin ante enti is question", "plugin ante enti", null);
T("ela use question", "plugin ela use cheyyali", null);
T("install ayindha status", "plugin install ayindha", null);
// build still build
T("plugin build", "oka plugin build cheyu", "app");
T("plugin kavali", "naaku plugin kavali", "app");
T("dub plugin kavali", "dub plugin kavali", "app");
// negation / corrections
T("plugin vaddu", "plugin vaddu", null);
T("plugin build cheyyaku", "plugin build cheyyaku", null);
T("plugin install cheyyaku", "plugin install cheyyaku", null);
T("plugin remove cheyyaku", "plugin remove cheyyaku", null);
T("dont install", "don't install plugin", null);
T("ee kaadhu vere build", "ee plugin kaadhu vere plugin build cheyu", "app");
T("transcribe kaadhu dub install", "transcribe plugin kaadhu dub plugin install cheyu", "plugin", "install", "tool:dub_video");
T("plugin kaadhu app", "plugin kaadhu app build cheyu", "app");
T("plugin vaddu server", "plugin vaddu server setup cheyu", "server");
// app / reel confusion
T("app lo plugin add", "app lo plugin add cheyu", "app");
T("plugin use chesi app build", "plugin use chesi app build cheyu", "app");
T("reel setup plugin", "reel setup plugin cheyu", null);
T("video ki plugin pettu", "video ki plugin pettu", null);
// dec20 BE: maintenance verbs are plugin actions, never app build
T("plugin update", "plugin update cheyu", "plugin", "update", null);
T("plugin off", "plugin off cheyu", "plugin", "remove", null);
T("plugin on", "plugin on cheyu", "plugin", "install", null);
T("plugin fix", "plugin pani cheyyatledhu fix cheyu", "plugin", "update", null);
T("plugin settings", "plugin settings open cheyu", "plugin", "list", null);
// dec23 loop: named external plugin carries external name (not list-ask)
{ const r = explicitChatIntent("YouTube plugin install chesi test cheyu");
  const ok = r?.kind === "plugin" && r?.action === "install" && !r?.plugin && r?.external === "youtube";
  if (ok) { pass++; console.log("PASS external youtube plugin"); } else { fail++; console.log("FAIL external youtube plugin", JSON.stringify(r)); } }
{ const r = explicitChatIntent("ee plugin install cheyyi");
  const ok = r?.kind === "plugin" && !r?.external;
  if (ok) { pass++; console.log("PASS generic plugin no external"); } else { fail++; console.log("FAIL generic plugin", JSON.stringify(r)); } }
// handler wiring: honest built-in replies, no fake install/remove
const wire = src.includes('it.kind === "plugin"') && src.includes("nothing to remove") && src.includes("no install needed");
if (wire) { pass++; console.log("PASS handler wiring"); } else { fail++; console.log("FAIL handler wiring"); }
console.log(`pluginroute: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
