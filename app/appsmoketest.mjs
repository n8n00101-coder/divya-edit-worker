#!/usr/bin/env node
// appsmoketest.mjs — Julie app smoke / bug-hunt rig (static, no deps).
//
// Pattern: an agent-style tester that walks the shipped app surface and
// catches dead buttons, missing screens, version drift, leftover
// placeholder copy, translation gaps and missing assets before a human
// has to tap through every screen.
//
// Usage:  node appsmoketest.mjs [appDir]     (default: this file's folder)
// Exit:   0 = green (warnings allowed), 1 = defects found, 2 = rig error.
//
// Checks (FAIL = defect):
//   1. js-syntax       app.js / sw.js / api_pool.js / voices-kokoro.js parse.
//   2. version-sync    APP_V in app.js === V in sw.js.
//   3. routes          every ROUTES entry has <section id="s-…">, every s-*
//                      section is routed, every href="#/…" and data-r="…"
//                      target is a route, dynamic title keys s<Route> exist.
//   4. control-wiring  every button/control in index.html (with or without
//                      id) has handler evidence in app.js: direct
//                      $("#id").onclick/onsubmit/addEventListener…, an
//                      alias variable bound the same way, a $$() ancestor /
//                      class / data-attr selector binding, submit-in-a-
//                      wired-form, a hash-route anchor, or (inputs) a
//                      value/checked read. Forms need a submit handler.
//   5. js-id-refs      every $("#id") / getElementById("id") in app.js
//                      resolves to an id in index.html or an id created in
//                      JS. Unguarded direct access to a missing id = FAIL;
//                      guarded (?. / if(el)) stale refs = WARN.
//   6. i18n            all language objects in T carry the same key set
//                      (missing keys listed per language), no duplicate
//                      keys, no empty values, and every data-t/data-tp/
//                      data-tl/data-title key plus every literal t("key")
//                      exists in every language (t() falls back to the raw
//                      key name, so a missing key is user-visible).
//   7. placeholders    TODO/FIXME/TBD/XXX/lorem-style leftovers in T values
//                      or index.html user-visible strings = FAIL;
//                      "coming soon" copy = WARN (honest-status review).
//   8. assets          local src/href assets in index.html exist; sw.js
//                      SHELL entries exist; manifest icons exist; literal
//                      asset filenames in app.js exist.
//   9. html-refs       no duplicate ids; label for= / aria-controls targets
//                      exist; in-page href="#id" targets exist.
// WARN (reported, not failing): guarded stale JS id refs, "coming soon"
// strings, hardcoded visible text not routed through data-t, T values
// identical to their key name.
//
// Limits (static analysis): dynamically built selectors/ids
// ($("#s-" + name), id="${…}") cannot be resolved and are skipped.
// Modelled wiring: per-element handlers, alias variables, $$() /
// querySelectorAll batches whose body binds handlers, submit-in-form,
// hash routes, and document click delegation via closest("…").

import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const appDir = resolve(process.argv[2] || dirname(fileURLToPath(import.meta.url)));
const read = f => readFileSync(join(appDir, f), "utf8");
const lineOf = (text, idx) => text.slice(0, idx).split("\n").length;

let html, app, sw, manifestRaw;
try {
  html = read("index.html"); app = read("app.js"); sw = read("sw.js");
  manifestRaw = read("manifest.webmanifest");
} catch (e) { console.error("rig error: cannot read app files in " + appDir + ": " + e.message); process.exit(2); }

const fails = [], warns = [];
const fail = (check, msg) => fails.push(`[${check}] ${msg}`);
const warn = (check, msg) => warns.push(`[${check}] ${msg}`);
const counts = {};

/* ---------------- 1. JS syntax ---------------- */
for (const f of ["app.js", "sw.js", "api_pool.js", "voices-kokoro.js"]) {
  try { new vm.Script(read(f), { filename: f }); }
  catch (e) { fail("js-syntax", `${f} does not parse: ${e.message.split("\n")[0]}`); }
}

/* ---------------- 2. Version sync ---------------- */
const appV = (app.match(/const APP_V\s*=\s*"([^"]+)"/) || [])[1];
const swV = (sw.match(/const V\s*=\s*"([^"]+)"/) || [])[1];
if (!appV || !swV) fail("version-sync", `could not read APP_V (${appV}) / sw V (${swV})`);
else if (appV !== swV) fail("version-sync", `APP_V "${appV}" !== sw.js V "${swV}" — phones would loop on the update banner`);
counts.version = appV;

/* ---------------- HTML model ---------------- */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const elements = [];           // {tag,id,attrs,classes,ancestors:[el],formId,line}
const idMap = new Map();       // id -> [el]
const textNodes = [];          // {text, el} visible-ish text
{
  const stack = [];
  const tagRe = /<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+/g;
  let m;
  while ((m = tagRe.exec(html))) {
    const tok = m[0];
    if (tok.startsWith("<!--")) continue;
    if (!tok.startsWith("<")) {
      const t = tok.trim();
      if (t && stack.length) textNodes.push({ text: t, el: stack[stack.length - 1], line: lineOf(html, m.index) });
      continue;
    }
    const closing = tok.startsWith("</");
    const nameM = tok.match(/^<\/?([a-zA-Z][\w-]*)/);
    if (!nameM) continue;
    const tag = nameM[1].toLowerCase();
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { stack.length = i; break; }
      continue;
    }
    const attrs = new Map();
    for (const am of tok.matchAll(/([a-zA-Z][\w-]*)(?:\s*=\s*"([^"]*)")?/g)) {
      if (am[1].toLowerCase() !== tag) attrs.set(am[1].toLowerCase(), am[2] ?? "");
    }
    const el = {
      tag, attrs, id: attrs.get("id") || null,
      classes: (attrs.get("class") || "").split(/\s+/).filter(Boolean),
      ancestors: [...stack], line: lineOf(html, m.index),
      formId: (stack.find(a => a.tag === "form") || {}).id || null,
    };
    elements.push(el);
    if (el.id) { if (!idMap.has(el.id)) idMap.set(el.id, []); idMap.get(el.id).push(el); }
    if (!VOID.has(tag) && !tok.endsWith("/>")) stack.push(el);
  }
}
counts.htmlIds = idMap.size;

/* ---------------- 9. html-refs ---------------- */
for (const [id, els] of idMap) if (els.length > 1)
  fail("html-refs", `duplicate id "${id}" x${els.length} (index.html:${els.map(e => e.line).join(",")})`);
for (const el of elements) {
  for (const a of ["for", "aria-controls"]) {
    const v = el.attrs.get(a);
    if (v && !idMap.has(v)) fail("html-refs", `<${el.tag}> ${a}="${v}" has no matching id (index.html:${el.line})`);
  }
  const href = el.attrs.get("href") || "";
  if (/^#[^/]/.test(href) && !idMap.has(href.slice(1)))
    fail("html-refs", `href="${href}" target id missing (index.html:${el.line})`);
}

/* ---------------- 3. Routes ---------------- */
const routes = [...(app.match(/const ROUTES\s*=\s*\[([^\]]+)\]/) || [])[1]?.matchAll(/"([^"]+)"/g) || []].map(x => x[1]);
if (!routes.length) fail("routes", "could not parse ROUTES from app.js");
const sections = elements.filter(e => e.tag === "section" && e.id?.startsWith("s-")).map(e => e.id.slice(2));
for (const r of routes) if (!sections.includes(r)) fail("routes", `ROUTES entry "${r}" has no <section id="s-${r}">`);
for (const s of sections) if (!routes.includes(s)) fail("routes", `<section id="s-${s}"> is not in ROUTES (dead screen)`);
for (const el of elements) {
  const href = el.attrs.get("href") || "";
  if (href.startsWith("#/") && !routes.includes(href.slice(2)))
    fail("routes", `href="${href}" is not a ROUTES entry (index.html:${el.line})`);
  const dr = el.attrs.get("data-r");
  if (dr && !routes.includes(dr)) fail("routes", `data-r="${dr}" is not a ROUTES entry (index.html:${el.line})`);
}
counts.routes = routes.length; counts.sections = sections.length;

/* ---------------- i18n model (T object) ---------------- */
// Scanner that walks JS text respecting strings, template literals
// (with ${} nesting), and // + /* */ comments.
function scanT(text, start) {
  // returns {end, langs: Map<lang, {keys:[], values:Map<key,string|null>, dupes:[]}>}
  let i = start, depth = 0, state = null, esc = false;
  const tmpl = []; // depths at which a template ${ opened
  let end = -1;
  // token tracking at depth 1 (lang names) and depth 2 (keys)
  let lang = null, lastSig = "", pendingKey = null;
  const langs = new Map();
  const cur = () => langs.get(lang);
  while (i < text.length) {
    const c = text[i], n2 = text[i + 1] || "";
    if (state === "'" || state === '"') {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === state) { state = null; }
      i++; continue;
    }
    if (state === "`") {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === "`") state = null;
      else if (c === "$" && n2 === "{") { tmpl.push(depth); depth++; state = null; i += 2; lastSig = "{"; continue; }
      i++; continue;
    }
    if (state === "//") { if (c === "\n") state = null; i++; continue; }
    if (state === "/*") { if (c === "*" && n2 === "/") { state = null; i += 2; continue; } i++; continue; }
    if (c === "/" && n2 === "/") { state = "//"; i += 2; continue; }
    if (c === "/" && n2 === "*") { state = "/*"; i += 2; continue; }
    if (c === "'" || c === '"' || c === "`") {
      // string token: possible key (depth<=2, prev sig is { or ,) or value
      const q = c; let j = i + 1, val = "", e2 = false;
      if (q !== "`") {
        while (j < text.length) { const d = text[j]; if (e2) { val += d; e2 = false; } else if (d === "\\") { e2 = true; val += d; } else if (d === q) break; else val += d; j++; }
      }
      let k = q === "`" ? i : j + 1;
      while (/\s/.test(text[k] || "")) k++;
      if (q !== "`" && text[k] === ":" && (lastSig === "{" || lastSig === ",") && depth === 1) {
        lang = val; if (!langs.has(lang)) langs.set(lang, { keys: [], values: new Map(), dupes: [] });
        pendingKey = null;
      } else if (q !== "`" && text[k] === ":" && (lastSig === "{" || lastSig === ",") && depth === 2 && lang) {
        pendingKey = val; const L = cur();
        if (L.values.has(val)) L.dupes.push(val); L.keys.push(val); L.values.set(val, undefined);
      } else if (pendingKey !== null && depth === 2 && lang && q !== "`") {
        cur().values.set(pendingKey, val.replace(/\\(.)/g, "$1")); pendingKey = null;
      }
      state = q; esc = false; lastSig = "s"; i++; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < text.length && /[\w$]/.test(text[j])) j++;
      const word = text.slice(i, j);
      let k = j; while (/\s/.test(text[k] || "")) k++;
      if (text[k] === ":" && (lastSig === "{" || lastSig === ",") && depth === 1) {
        lang = word; if (!langs.has(lang)) langs.set(lang, { keys: [], values: new Map(), dupes: [] });
        pendingKey = null;
      } else if (text[k] === ":" && (lastSig === "{" || lastSig === ",") && depth === 2 && lang) {
        pendingKey = word; const L = cur();
        if (L.values.has(word)) L.dupes.push(word); L.keys.push(word); L.values.set(word, undefined);
      } else if (pendingKey !== null && depth === 2 && lang) {
        cur().values.set(pendingKey, null); pendingKey = null; // function/expr value
      }
      lastSig = "w"; i = j; continue;
    }
    if (c === "{") { depth++; lastSig = "{"; i++; continue; }
    if (c === "}") {
      depth--;
      if (tmpl.length && depth === tmpl[tmpl.length - 1]) { tmpl.pop(); state = "`"; }
      if (depth === 1) { /* lang object closed */ }
      if (depth === 0) { end = i; break; }
      lastSig = "}"; i++; continue;
    }
    if (c === ",") { if (depth === 2) pendingKey = null; lastSig = ","; i++; continue; }
    if (c === ":") { lastSig = ":"; i++; continue; }
    if (!/\s/.test(c)) lastSig = c;
    i++;
  }
  return { end, langs };
}
const tStart = app.indexOf("const T = {");
if (tStart < 0) { console.error("rig error: const T not found in app.js"); process.exit(2); }
const { langs } = scanT(app, app.indexOf("{", tStart));
// Object.assign(T.<lang>, {...}) additions (e.g. notification keys) live
// outside the T literal — merge them, or the i18n checks report keys that
// exist as missing. Same key/value rules as scanT (strings captured,
// function/template values stay undefined).
for (const am of app.matchAll(/Object\.assign\(T(?:\.(\w+)|\["([^"\]]+)"\])\s*,\s*\{/g)) {
  const lang = am[1] || am[2];
  const L = langs.get(lang); if (!L) continue;
  let i = am.index + am[0].length - 1, depth = 0, state = null, esc = false;
  const tmpl = []; // depths at which a template ${ opened (as in scanT)
  let lastSig = "{", pendingKey = null;
  while (i < app.length) {
    const c = app[i], n2 = app[i + 1] || "";
    if (state === "'" || state === '"') {
      if (esc) esc = false; else if (c === "\\") esc = true; else if (c === state) state = null;
      i++; continue;
    }
    if (state === "`") {
      if (esc) esc = false; else if (c === "\\") esc = true; else if (c === "`") state = null;
      else if (c === "$" && n2 === "{") { tmpl.push(depth); depth++; state = null; i += 2; lastSig = "{"; continue; }
      i++; continue;
    }
    if (state === "//") { if (c === "\n") state = null; i++; continue; }
    if (state === "/*") { if (c === "*" && n2 === "/") { state = null; i += 2; continue; } i++; continue; }
    if (c === "/" && n2 === "/") { state = "//"; i += 2; continue; }
    if (c === "/" && n2 === "*") { state = "/*"; i += 2; continue; }
    if (c === "'" || c === '"' || c === "`") {
      const q = c; let j = i + 1, val = "", e2 = false;
      if (q !== "`") { while (j < app.length) { const d = app[j]; if (e2) { val += d; e2 = false; } else if (d === "\\") { e2 = true; val += d; } else if (d === q) break; else val += d; j++; } }
      let k = q === "`" ? i : j + 1; while (/\s/.test(app[k] || "")) k++;
      if (q !== "`" && app[k] === ":" && (lastSig === "{" || lastSig === ",") && depth === 1) {
        pendingKey = val;
        if (L.values.has(val)) L.dupes.push(val); L.keys.push(val); L.values.set(val, undefined);
      } else if (pendingKey !== null && depth === 1 && q !== "`") {
        L.values.set(pendingKey, val.replace(/\\(.)/g, "$1")); pendingKey = null;
      }
      state = q; esc = false; lastSig = "s"; i++; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < app.length && /[\w$]/.test(app[j])) j++;
      const word = app.slice(i, j);
      let k = j; while (/\s/.test(app[k] || "")) k++;
      if (app[k] === ":" && (lastSig === "{" || lastSig === ",") && depth === 1) {
        pendingKey = word;
        if (L.values.has(word)) L.dupes.push(word); L.keys.push(word); L.values.set(word, undefined);
      } else if (pendingKey !== null && depth === 1) {
        L.values.set(pendingKey, null); pendingKey = null;
      }
      lastSig = "w"; i = j; continue;
    }
    if (c === "{") { depth++; lastSig = "{"; i++; continue; }
    if (c === "}") {
      depth--;
      if (tmpl.length && depth === tmpl[tmpl.length - 1]) { tmpl.pop(); state = "`"; }
      if (depth === 0) break;
      lastSig = "}"; i++; continue;
    }
    if (c === ",") { if (depth === 1) pendingKey = null; lastSig = ","; i++; continue; }
    if (c === ":") { lastSig = ":"; i++; continue; }
    if (!/\s/.test(c)) lastSig = c;
    i++;
  }
}
const langNames = [...langs.keys()];
counts.languages = langNames.join(",");
const union = new Set(); for (const L of langs.values()) for (const k of L.keys) union.add(k);
counts.i18nKeys = union.size;
for (const [name, L] of langs) {
  const missing = [...union].filter(k => !L.values.has(k)).sort();
  if (missing.length) fail("i18n", `language "${name}" missing ${missing.length} key(s): ${missing.join(", ")}`);
  for (const d of [...new Set(L.dupes)]) fail("i18n", `language "${name}" defines key "${d}" more than once`);
  for (const [k, v] of L.values) {
    if (typeof v === "string" && v.trim() === "") fail("i18n", `language "${name}" key "${k}" is empty (renders blank)`);
    if (typeof v === "string" && v === k && k.length > 3) warn("i18n", `language "${name}" key "${k}" value equals the key name (untranslated fallback?)`);
  }
}
// keys referenced from HTML + literal t("key") calls must exist everywhere
const htmlKeys = new Set();
for (const el of elements) for (const a of ["data-t", "data-tp", "data-tl", "data-title"]) {
  const v = el.attrs.get(a); if (v) htmlKeys.add(v);
}
const tLits = new Set([...app.matchAll(/\bt\(\s*["']([A-Za-z_$][\w$]*)["']\s*[,)]/g)].map(x => x[1]));
for (const r of routes) tLits.add("s" + r[0].toUpperCase() + r.slice(1)); // t("s" + route) dynamic titles
counts.htmlKeys = htmlKeys.size; counts.tLiteralKeys = tLits.size;
for (const [name, L] of langs) {
  const missH = [...htmlKeys].filter(k => !L.values.has(k)).sort();
  if (missH.length) fail("i18n", `language "${name}" missing HTML-referenced key(s): ${missH.join(", ")} (raw key name would render)`);
  const missT = [...tLits].filter(k => !L.values.has(k)).sort();
  if (missT.length) fail("i18n", `language "${name}" missing t()-referenced key(s): ${missT.join(", ")}`);
}

/* ---------------- 7. Placeholders ---------------- */
const BAD = [/\bTODO\b/, /\bFIXME\b/, /\bTBD\b/, /\bXXX\b/, /lorem ipsum/i, /placeholder text/i, /under construction/i];
for (const [name, L] of langs) for (const [k, v] of L.values) {
  if (typeof v !== "string") continue;
  for (const re of BAD) if (re.test(v)) fail("placeholders", `T.${name}.${k} = "${v.slice(0, 80)}" matches ${re}`);
  if (/coming soon/i.test(v)) warn("placeholders", `T.${name}.${k} = "${v.slice(0, 80)}" — "coming soon" copy, confirm it is honest status text`);
}
for (const el of elements) for (const a of ["aria-label", "placeholder", "title"]) {
  const v = el.attrs.get(a); if (!v) continue;
  for (const re of BAD) if (re.test(v)) fail("placeholders", `${a}="${v}" matches ${re} (index.html:${el.line})`);
}
for (const tn of textNodes) for (const re of BAD)
  if (re.test(tn.text)) fail("placeholders", `visible text "${tn.text.slice(0, 80)}" matches ${re} (index.html:${tn.line})`);
// hardcoded visible text not routed through data-t (WARN: stays English in every language)
{
  const seen = new Set();
  for (const tn of textNodes) {
    if (!/[A-Za-z\u0900-\u097F\u0C00-\u0C7F]/.test(tn.text)) continue;
    if (tn.el.attrs.has("data-t")) continue;
    if (tn.el.ancestors.some(a => a.tag === "svg" || a.tag === "script" || a.tag === "style")) continue;
    if (tn.text === "Julie") continue;
    const key = tn.text;
    if (seen.has(key)) continue; seen.add(key);
    warn("hardcoded-text", `"${tn.text.slice(0, 60)}" is hardcoded in index.html:${tn.line} (no data-t — same text in every language)`);
  }
}

/* ---------------- JS wiring evidence ---------------- */
const HANDLER = "(?:onclick|onsubmit|oninput|onchange|onkeydown|onkeyup|onpointerdown|addEventListener)";
const directHandler = new Set(), anyRef = new Set(), aliasOf = new Map(); // id -> [vars]
for (const m of app.matchAll(/\$\("#([A-Za-z][\w-]*)"\)\s*\.\s*(onclick|onsubmit|oninput|onchange|onkeydown|onkeyup|addEventListener)/g)) directHandler.add(m[1]);
for (const m of app.matchAll(/getElementById\("([A-Za-z][\w-]*)"\)\s*\.\s*(onclick|onsubmit|oninput|onchange|onkeydown|onkeyup|addEventListener)/g)) directHandler.add(m[1]);
for (const m of app.matchAll(/\$\("#([A-Za-z][\w-]*)"\)/g)) anyRef.add(m[1]);
for (const m of app.matchAll(/getElementById\("([A-Za-z][\w-]*)"\)/g)) anyRef.add(m[1]);
for (const m of app.matchAll(/\b([A-Za-z_$][\w$]*)\s*=\s*(?:\$\("#([A-Za-z][\w-]*)"\)|document\.getElementById\("([A-Za-z][\w-]*)"\))/g)) {
  const id = m[2] || m[3]; if (!aliasOf.has(id)) aliasOf.set(id, []); aliasOf.get(id).push(m[1]);
}
const aliasHandler = new Set(), aliasRef = new Set();
for (const [id, vars] of aliasOf) for (const v of vars) {
  if (new RegExp(`\\b${v}\\s*\\.\\s*${HANDLER}\\b`).test(app)) aliasHandler.add(id);
  if (new RegExp(`\\b${v}\\s*\\.\\s*(value|checked)\\b`).test(app)) aliasRef.add(id);
  if (new RegExp(`\\b\\w+\\(\\s*${v}\\b`).test(app)) aliasHandler.add(id); // passed to a binder, e.g. holdable(micBtn, …)
}
// Handler-binding selector batches. A $$("sel") batch counts as wiring
// only when its forEach body actually binds handlers (onclick /
// addEventListener / …) — text-setting batches like $$("[data-t]") in
// applyLang must not make a dead button look wired. Document-level click
// delegation via e.target.closest("sel") counts too.
function balancedBody(text, openIdx) {
  // openIdx at "("; returns text inside the matching ")" (strings/templates skipped)
  let i = openIdx + 1, depth = 1, state = null, esc = false; const tmpl = [];
  while (i < text.length) {
    const c = text[i], n2 = text[i + 1] || "";
    if (state === "'" || state === '"') { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === state) state = null; i++; continue; }
    if (state === "`") {
      if (esc) esc = false; else if (c === "\\") esc = true; else if (c === "`") state = null;
      else if (c === "$" && n2 === "{") { tmpl.push(depth); state = null; i += 2; continue; }
      i++; continue;
    }
    if (c === "'" || c === '"' || c === "`") { state = c; i++; continue; }
    if (c === "(") depth++;
    else if (c === ")") { depth--; if (tmpl.length && depth === tmpl[tmpl.length - 1]) { tmpl.pop(); state = "`"; } else if (depth === 0) return text.slice(openIdx + 1, i); }
    i++;
  }
  return text.slice(openIdx + 1, openIdx + 1200);
}
const BINDS = /\b(onclick|onsubmit|oninput|onchange|onkeydown|onkeyup|addEventListener)\b/;
const bindingSelectors = new Set();
for (const m of app.matchAll(/\$\$\("([^"]+)"\)\s*\.\s*forEach\s*\(/g)) {
  if (BINDS.test(balancedBody(app, m.index + m[0].length - 1))) bindingSelectors.add(m[1]);
}
for (const m of app.matchAll(/querySelectorAll\("([^"]+)"\)\s*\.\s*forEach\s*\(/g)) {
  if (BINDS.test(balancedBody(app, m.index + m[0].length - 1))) bindingSelectors.add(m[1]);
}
for (const m of app.matchAll(/document\.addEventListener\("click"\s*,\s*\(?\s*[A-Za-z_$][\w$]*\s*\)?\s*=>\s*\{/g)) {
  const body = balancedBody(app, app.indexOf("(", m.index));
  for (const cm of body.matchAll(/closest\("([^"]+)"\)/g)) bindingSelectors.add(cm[1]);
}
const dollarSelectors = [...bindingSelectors];
function matchCompound(el, comp) {
  const tag = (comp.match(/^[a-zA-Z][\w-]*/) || [])[0];
  if (tag && el.tag !== tag.toLowerCase()) return false;
  const id = (comp.match(/#([\w-]+)/) || [])[1];
  if (id && el.id !== id) return false;
  for (const cm of comp.matchAll(/\.([\w-]+)/g)) if (!el.classes.includes(cm[1])) return false;
  for (const am of comp.matchAll(/\[([\w-]+)(?:=([^\]]+))?\]/g)) {
    const v = el.attrs.get(am[1].toLowerCase());
    if (v === undefined) return false;
    if (am[2] !== undefined && v !== am[2].replace(/["']/g, "")) return false;
  }
  return true;
}
function matchSelector(el, sel) {
  return sel.split(/,(?![^\[]*\])/).some(part => {
    const comps = part.trim().split(/\s+/).filter(Boolean);
    if (!comps.length || !matchCompound(el, comps[comps.length - 1])) return false;
    let ai = el.ancestors.length - 1;
    for (let ci = comps.length - 2; ci >= 0; ci--) {
      let found = false;
      while (ai >= 0) { if (matchCompound(el.ancestors[ai], comps[ci])) { found = true; ai--; break; } ai--; }
      if (!found) return false;
    }
    return true;
  });
}
const formWired = new Set([...directHandler, ...aliasHandler]);
function wiringOf(el) {
  const id = el.id;
  if (id && directHandler.has(id)) return `direct handler $("#${id}")`;
  if (id && aliasHandler.has(id)) return `alias handler (${(aliasOf.get(id) || []).join("/")})`;
  for (const sel of dollarSelectors) if (matchSelector(el, sel)) return `$$("${sel}") batch`;
  const href = el.attrs.get("href") || "";
  if (el.tag === "a" && href.startsWith("#/") && routes.includes(href.slice(2))) return "hash route";
  if (el.tag === "a" && /^#[^/]/.test(href) && idMap.has(href.slice(1))) return "in-page anchor";
  const type = (el.attrs.get("type") || "").toLowerCase();
  if (el.tag === "button" && el.formId && formWired.has(el.formId) && (type === "" || type === "submit")) return `submit in wired form #${el.formId}`;
  if (el.tag === "input" && type === "submit" && el.formId && formWired.has(el.formId)) return `submit in wired form #${el.formId}`;
  if ((el.tag === "input" || el.tag === "textarea" || el.tag === "select") && id && (anyRef.has(id) || aliasRef.has(id))) return `value read via $("#${id}")`;
  if ((el.tag === "input" || el.tag === "textarea" || el.tag === "select") && el.formId && formWired.has(el.formId)) return `inside wired form #${el.formId}`;
  return null;
}

/* ---------------- 4. Control wiring ---------------- */
const controls = elements.filter(e =>
  ["button", "input", "select", "textarea", "form"].includes(e.tag) ||
  (e.attrs.get("role") === "button") ||
  (e.tag === "a" && (e.attrs.get("href") || "").startsWith("#")));
let wired = 0;
for (const el of controls) {
  const label = `<${el.tag}${el.id ? " #" + el.id : ""}> index.html:${el.line}`;
  if (el.tag === "form") {
    if (el.id && formWired.has(el.id)) { wired++; continue; }
    fail("control-wiring", `${label} form has no submit handler in app.js`); continue;
  }
  const w = wiringOf(el);
  if (w) wired++;
  else fail("control-wiring", `${label} has no handler/wiring evidence in app.js (dead control)`);
}
counts.controls = controls.length; counts.controlsWired = wired;

/* ---------------- 5. JS -> HTML id refs ---------------- */
const dynIds = new Set([
  ...[...app.matchAll(/id=\\?"([A-Za-z][\w-]*)\\?"/g)].map(x => x[1]),
  ...[...app.matchAll(/id='([A-Za-z][\w-]*)'/g)].map(x => x[1]),
  ...[...app.matchAll(/\.id\s*=\s*"([A-Za-z][\w-]*)"/g)].map(x => x[1]),
  ...[...app.matchAll(/setAttribute\("id",\s*"([A-Za-z][\w-]*)"\)/g)].map(x => x[1]),
]);
const jsRefs = new Map(); // id -> {unguarded:bool, line}
for (const m of app.matchAll(/\$\("#([A-Za-z][\w-]*)"\)(\s*\.\s*[A-Za-z]|\s*\?\.)?/g)) {
  const cur = jsRefs.get(m[1]) || { unguarded: false, line: lineOf(app, m.index) };
  if (m[2] && m[2].includes(".") && !m[2].includes("?")) cur.unguarded = true;
  jsRefs.set(m[1], cur);
}
for (const m of app.matchAll(/\$\$\("#([A-Za-z][\w-]*)/g)) if (!jsRefs.has(m[1])) jsRefs.set(m[1], { unguarded: false, line: lineOf(app, m.index) });
for (const m of app.matchAll(/getElementById\("([A-Za-z][\w-]*)"\)/g)) if (!jsRefs.has(m[1])) jsRefs.set(m[1], { unguarded: false, line: lineOf(app, m.index) });
let refsOk = 0;
for (const [id, r] of jsRefs) {
  if (idMap.has(id) || dynIds.has(id)) { refsOk++; continue; }
  if (r.unguarded) fail("js-id-refs", `$("#${id}") at app.js:${r.line} accesses a missing element directly (null crash risk)`);
  else warn("js-id-refs", `$("#${id}") at app.js:${r.line} refers to an element in neither index.html nor JS-created ids (guarded — stale ref)`);
}
counts.jsIdRefs = jsRefs.size; counts.jsIdRefsOk = refsOk;

/* ---------------- 8. Assets ---------------- */
let assetsChecked = 0;
const checkAsset = (ref, where) => {
  const clean = ref.split(/[?#]/)[0];
  if (!clean || /^(https?:|data:|mailto:|tel:|#)/.test(ref)) return;
  assetsChecked++;
  if (!existsSync(join(appDir, clean))) fail("assets", `"${ref}" referenced in ${where} does not exist in app/`);
};
for (const el of elements) for (const a of ["src", "href"]) {
  const v = el.attrs.get(a); if (v) checkAsset(v, `index.html:${el.line}`);
}
for (const m of (sw.match(/const SHELL\s*=\s*\[([^\]]+)\]/) || [])[1]?.matchAll(/"([^"]+)"/g) || [])
  if (m[1] !== "./") checkAsset(m[1], "sw.js SHELL");
try {
  const man = JSON.parse(manifestRaw);
  for (const ic of man.icons || []) checkAsset(ic.src, "manifest.webmanifest");
} catch (e) { fail("assets", `manifest.webmanifest is not valid JSON: ${e.message}`); }
// app.js literals: an existing file is a checked asset; a missing one is a
// defect only in a loading context (src=/fetch/register/…) — bare filename
// strings (e.g. a FormData upload name "image.jpg") are not asset fetches.
for (const m of app.matchAll(/"([\w./-]+\.(?:webp|png|jpe?g|mp3|mp4|wav|css|js|webmanifest))"/g)) {
  const ref = m[1];
  if (ref.startsWith("/") || ref.includes("://")) continue;
  if (existsSync(join(appDir, ref))) { assetsChecked++; continue; }
  const ctx = app.slice(Math.max(0, m.index - 80), m.index + ref.length + 20);
  if (/(\.src\s*=|src=|href=|fetch\(|register\(|new Audio\(|new Image\(|url\(|serviceWorker|import\()/.test(ctx))
    fail("assets", `"${ref}" loaded in app.js:${lineOf(app, m.index)} does not exist in app/`);
  else warn("assets", `"${ref}" in app.js:${lineOf(app, m.index)} names no file in app/ (not a loading context — filename string?)`);
}
counts.assets = assetsChecked;

/* ---- 10. Tap-action family (v178): WhatsApp send + bubble toggle ----
   Ajju's 2026-12-06 bugs: WhatsApp typed but never sent; the bubble
   toggle would not turn on. These checks pin the app-side wiring:
   the WhatsApp action must ask the shell to send AND verify (never
   claim sent on a wa.me open), and the bubble toggle must guard a
   missing bridge honestly and re-check state on every resume path. */
const need = (name, cond) => { if (!cond) fail("tap-actions", name); };
need("whatsapp action calls shell send op", app.includes('phoneCtl("send"') && /async function phoneCtl\(op, text/.test(app) && app.includes("return p.phoneControl({"));
need("whatsapp sent claim gated on verified result", app.includes('sr && sr.ok ? t("waSent")'));
need("whatsapp honest not-sent line exists", app.includes('t("waReady")'));
need("bubble toggle guards missing bridge methods", app.includes("!p.requestOverlayPermission"));
need("bubble resume re-checks on focus", app.includes('addEventListener("focus", bubbleResumeCheck)'));
need("bubble resume re-checks on pageshow", app.includes('addEventListener("pageshow", bubbleResumeCheck)'));
need("bubble bridge error line wired", app.includes('t("bubbleBridgeErr")'));

/* ---- 11. Composer add menu (v179) ---- */
need("add menu has 5 entries", (html.match(/data-add=/g) || []).length === 5);
for (const k of ["gallery", "videos", "images", "files", "plugins"]) need(`add menu entry ${k}`, html.includes(`data-add="${k}"`));
need("picker filters per entry", app.includes('PICK_ACCEPT = { gallery: "image/*,video/*", videos: "video/*", images: "image/*", files: "" }'));
need("attach toggles menu not picker directly", /\$\("#attach"\)\.onclick = \(\) => \{\s*const m = \$\("#addMenu"\)/.test(app)); // v236: es2019 transform reformats
need("plugin list loads from registry route", app.includes('api("plugins")'));
need("plugin tap preselects for next message", app.includes("pendingPlugin = { id: p.id, label: p.label }"));
need("plugin marker rides server text", app.includes("[[PLUGIN: ${pendingPlugin.id}]]"));
need("file marker rides server text", app.includes("[[FILE: ${pendingFile.id}]]"));
need("files stage via file/stage", app.includes('xhrUpload("file/stage"'));
const cssText = read("app.css");
need("add menu floats without panel background", cssText.includes(".add-menu{position:absolute") && cssText.includes("background:transparent;border:0;box-shadow:none"));

/* ---- 12. Instagram DM automation (v180) ---- */
need("dm box in connect screen", html.includes('id="dmBox"'));
need("dm state loaded", app.includes('api("dm/state")'));
need("dm connect step uses instagram connect", app.includes('connectLink("instagram")'));
need("dm approve wired", app.includes('api("dm/approve"'));
need("dm check wired", app.includes('api("dm/check"'));
need("dm toggle wired", app.includes('api("dm/toggle"'));

/* ---------------- Report ---------------- */
console.log(`Julie app smoke test — ${appDir}`);
console.log(`version ${counts.version} | routes ${counts.routes}/${counts.sections} sections | controls ${counts.controlsWired}/${counts.controls} wired | JS id refs ${counts.jsIdRefsOk}/${counts.jsIdRefs} resolved | i18n ${counts.i18nKeys} keys x ${counts.languages} | HTML keys ${counts.htmlKeys} | t() keys ${counts.tLiteralKeys} | assets ${counts.assets} checked | html ids ${counts.htmlIds}`);
if (warns.length) { console.log(`\nWARNINGS (${warns.length}):`); for (const w of warns) console.log("  " + w); }
if (fails.length) {
  console.log(`\nDEFECTS (${fails.length}):`);
  for (const f of fails) console.log("  " + f);
  console.log("\nSMOKE: FAIL");
  process.exit(1);
}
console.log("\nSMOKE: PASS (no defects)");
