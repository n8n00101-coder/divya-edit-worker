"""Julie app tools: html_app_check — the test instrument for
app-building jobs (supervised app loop, 2026-12-06).

Julie could write an HTML file but had no way to RUN it: run_command
stays behind a real Allow in production, and verify_file_contains
only proves strings exist, not that the app's script runs or that
its logic API exists. This tool is the missing instrument: it loads
a workspace HTML file, runs its inline script in Node with
window/document/localStorage stubs, and reports — by code, not by
the brain's claim — whether the script ran without error, whether
required element ids are present, and whether required window
globals (e.g. an app's logic API) are exposed.

Read-only: the app file is never modified. Node missing or a script
error is a FAILED step with the exact reason, never a silent pass.
"""
import json
import os
import re
import shutil
import subprocess
import tempfile

import workspace_tools

_NODE_RUNNER = r"""
import fs from 'fs';
import vm from 'vm';
const [htmlPath, specPath] = process.argv.slice(2);
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const html = fs.readFileSync(htmlPath, 'utf8');
const out = { ids: {}, globals: {}, scriptError: '', scriptBlocks: 0 };
// Ids must be real element attributes: an id mentioned only in an
// HTML comment or a JS string is not an element (false-pass).
const markup = html
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const id of spec.required_ids || []) {
  // Whitespace before id: data-id="app" is not element id "app".
  out.ids[id] = new RegExp('<[^>]*\\sid\\s*=\\s*(?:["\']' + esc(id) +
    '["\']|' + esc(id) + '(?=[\\s>]))', 'i').test(markup);
}
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
out.scriptBlocks = scripts.length;
const store = {};
const localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; },
};
function makeEl() {
  return { children: [], style: {}, dataset: {}, value: '', textContent: '',
    innerHTML: '', classList: { add(){}, remove(){}, toggle(){}, contains(){ return false; } },
    addEventListener(){}, appendChild(c){ this.children.push(c); registerEl(c); return c; },
    removeChild(){}, setAttribute(){}, getAttribute(){ return null; },
    querySelector(){ return makeEl(); }, querySelectorAll(){ return []; } };
}
const els = {};
// Real ids from markup only: getElementById for an id that is not
// in the markup must return null like a browser, else a script
// wiring a typo'd/missing element passes unrun (false-pass).
const markupIds = new Set();
for (const m of markup.matchAll(/<[^>]*\sid\s*=\s*(?:["']([^"']+)["']|([^\s>]+))/gi))
  markupIds.add(m[1] || m[2]);
function registerEl(el) { if (el && el.id) { markupIds.add(el.id); els[el.id] = el; } }
// Init usually lives in DOMContentLoaded/load handlers: capture and
// fire them, else a broken init passes unrun (false-pass).
const readyHandlers = [];
const captureReady = (type, fn) => {
  if ((type === 'DOMContentLoaded' || type === 'load') &&
      typeof fn === 'function') readyHandlers.push(fn);
};
const byId = id => markupIds.has(id) ? (els[id] ||= makeEl()) : null;
const selId = sel => { const m = /^#([\w-]+)$/.exec(String(sel).trim());
  return m ? m[1] : null; };
const documentStub = {
  getElementById: byId,
  querySelector: sel => { const id = selId(sel);
    return id === null ? makeEl() : byId(id); },
  querySelectorAll: sel => { const id = selId(sel);
    if (id === null) return []; const el = byId(id);
    return el ? [el] : []; },
  createElement: () => makeEl(), addEventListener: captureReady,
  body: makeEl(), readyState: 'complete',
};
const windowStub = { localStorage, document: documentStub, console,
  addEventListener: captureReady };
windowStub.window = windowStub;
const timers = [];
const setTimeoutStub = (fn) => { if (typeof fn === 'function') timers.push(fn); return timers.length; };
windowStub.setTimeout = setTimeoutStub;
const sandbox = { window: windowStub, document: documentStub, localStorage,
  setTimeout: setTimeoutStub, clearTimeout(){},
  console, Date, Math, JSON, Number, String, Array, Object, parseFloat, parseInt, isNaN };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
// Compile each script first so a syntax error reports WHERE it
// broke (line/col + excerpt) — a bare "Invalid or unexpected
// token" gives the brain nothing to fix (app loop run 2).
function locateBreak(code) {
  // Smallest cumulative prefix that fails to compile for a reason
  // other than "unexpected end of input" — the segment holding
  // the break. Works on one-line scripts where stack carets are
  // useless (app loop run 2: col always reported as 1).
  const units = code.includes('\n') ? code.split('\n') : code.split(';');
  const joiner = code.includes('\n') ? '\n' : ';';
  let prefix = '';
  for (const u of units) {
    prefix += (prefix ? joiner : '') + u;
    try { new vm.Script(prefix); }
    catch (e) {
      const msg = String(e && e.message || e);
      if (!msg.includes('Unexpected end of input')) {
        // Context window ending at the break: a bare segment
        // like "};" gives the brain nothing to edit (run 8).
        return prefix.slice(-220).trim();
      }
    }
  }
  return '';
}
for (let i = 0; i < scripts.length; i++) {
  try { new vm.Script(scripts[i], { filename: 'app-script-' + i + '.js' }); }
  catch (e) {
    const stack = String(e && e.stack || '');
    const m = stack.match(new RegExp('app-script-' + i + '\\\\.js:(\\\\d+)'));
    const line = m ? parseInt(m[1]) : 1;
    const seg = locateBreak(scripts[i]);
    out.scriptError = 'script ' + i + ' line ' + line +
      ': ' + String(e && e.message || e).slice(0, 120) +
      (seg ? ' broken code: ' + seg : '');
    break;
  }
}
if (!out.scriptError) {
  try {
    for (const s of scripts) vm.runInContext(s, sandbox, { timeout: 5000 });
    for (const fn of readyHandlers) fn({ type: 'DOMContentLoaded' });
    if (typeof windowStub.onload === 'function') windowStub.onload();
    for (let n = 0; timers.length && n < 50; n++) timers.shift()();
  } catch (e) { out.scriptError = String(e && e.message || e).slice(0, 300); }
}
for (const g of spec.required_globals || []) {
  const v = sandbox.window[g] !== undefined ? sandbox.window[g] : sandbox[g];
  out.globals[g] = v !== undefined;
}
console.log(JSON.stringify(out));
"""


def _html_app_check(root, args):
    path = str(args.get("path") or "index.html")
    target = workspace_tools._confined(os.path.realpath(root), path)
    if target is None or target == os.path.realpath(root):
        return False, f"refused: {path!r} escapes the workspace"
    if not os.path.isfile(target):
        return False, f"html_app_check: {path} does not exist yet"
    node = shutil.which("node")
    if not node:
        return False, ("html_app_check unavailable: node is not "
                       "installed on this runner")
    spec = {
        "required_ids": [str(x) for x in (args.get("required_ids") or [])],
        "required_globals": [str(x) for x in
                             (args.get("required_globals") or [])],
    }
    with tempfile.TemporaryDirectory() as td:
        runner = os.path.join(td, "check.mjs")
        specf = os.path.join(td, "spec.json")
        with open(runner, "w", encoding="utf-8") as f:
            f.write(_NODE_RUNNER)
        with open(specf, "w", encoding="utf-8") as f:
            json.dump(spec, f)
        try:
            r = subprocess.run([node, runner, target, specf],
                               capture_output=True, text=True, timeout=30)
        except Exception as e:
            return False, f"html_app_check failed to run: {str(e)[:160]}"
    if r.returncode != 0:
        return False, (f"html_app_check runner error: "
                       f"{(r.stderr or r.stdout)[:300]}")
    try:
        out = json.loads((r.stdout or "").strip().splitlines()[-1])
    except Exception:
        return False, f"html_app_check: unparsable runner output {(r.stdout or '')[:200]}"
    fails = []
    if out.get("scriptBlocks", 0) == 0:
        fails.append("no inline <script> block found")
    if out.get("scriptError"):
        fails.append(f"script error: {out['scriptError']}")
    for i, ok in (out.get("ids") or {}).items():
        if not ok:
            fails.append(f"missing element id {i!r}")
    for g, ok in (out.get("globals") or {}).items():
        if not ok:
            fails.append(f"window.{g} is not exposed by the script")
    summary = (f"script blocks={out.get('scriptBlocks')}, "
               f"ids={out.get('ids')}, globals={out.get('globals')}")
    if fails:
        return False, ("html_app_check FAIL: " + "; ".join(fails) +
                       f" ({summary}). Fix: file_read the file, "
                       "correct the broken code with edit_file, "
                       "then re-run html_app_check — re-running "
                       "it unchanged cannot pass.")
    return True, f"html_app_check PASS: script runs clean ({summary})"


def register_app_tools(reg, root):
    def _check(args):
        return _html_app_check(root, args)

    reg.register(
        "html_app_check",
        "Test a workspace HTML app by running its script: proves the "
        "script runs without error and required ids/globals exist. "
        "Args: {path, required_ids?, required_globals?}. Read-only.",
        {"path": {"type": "string", "required": False,
                  "desc": "workspace HTML file (default index.html)"},
         "required_ids": {"type": "array", "required": False,
                          "desc": "element ids that must exist"},
         "required_globals": {"type": "array", "required": False,
                              "desc": "window globals the script must expose"}},
        _check, mutating=False, needs_allow=False, timeout=60)
    return reg
