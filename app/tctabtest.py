#!/usr/bin/env python3
# tctabtest.py — Take Control reachable from any tab (paused setup box).
#
# The v195 ownerTab gate in renderSetupBox removed the in-chat setup box
# whenever the current tab id differed from the stored setupTab owner —
# so a runner-started paused run (no owner tab at all, or a stale owner
# from an earlier app-started setup) NEVER showed its Take Control /
# "Nenu chesa" buttons in any tab, and the pause could not be resumed.
# The fix (julie-v200): a PAUSED run renders the full box in the current
# tab regardless of the stored owner; a merely-running run keeps the v195
# one-line behaviour in non-owner tabs.
#
# Proof: real Chromium (Playwright) loads the shipped app, seeds
# localStorage with a stale ownerTab + a different active tab id, calls
# the shipped window.renderSetupBox with a canned setup/status payload,
# and asserts on the real DOM.
#
# Cases:
#   (a) ownerTab mismatch + PAUSED job  -> full box with Take Control + "Nenu chesa",
#       and tapping Take Control opens the live view.
#   (b) ownerTab mismatch + merely-RUNNING job -> NO box at all (v195: a
#       non-owner tab never inherits another tab's running card).
#   (c) ownerTab match + PAUSED job -> full box (no regression).
#   (d) no ownerTab (runner-started) + PAUSED job -> full box.
#   (e) ownerTab match + merely-RUNNING job -> one line only, no Take
#       Control (v155 collapse preserved in the owner tab).
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/tctabtest.py [appDir]
#       (default appDir: this file's folder). Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading

APP_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__)))

from playwright.sync_api import sync_playwright  # noqa: E402

PAUSED = {
    "ok": True, "active": True, "state": "paused",
    "steps": [
        {"id": "cloudflare", "name": "Cloudflare (server)", "state": "paused",
         "kind": "signin", "pause": "signin", "note": "Cloudflare sign-in needed"},
        {"id": "groq", "name": "Groq", "state": "done"},
    ],
    "current": {"state": "paused", "provider": "cloudflare", "site": "Cloudflare",
                "step": "Cloudflare sign-in", "note": "Sign in to continue",
                "pauseReason": "signin", "pausedAt": 1796649000000},
    "action": {"tc": False, "url": "https://dash.cloudflare.com/login"},
    "progress": {"currentStep": "Cloudflare sign-in",
                 "models": {"count": 0, "target": 10},
                 "servers": {"count": 0, "max": 9}, "keys": {"count": 0}},
    "gmail": {"state": "ok"},
}
RUNNING = {
    "ok": True, "active": True, "state": "running",
    "steps": [
        {"id": "cloudflare", "name": "Cloudflare (server)", "state": "running"},
        {"id": "groq", "name": "Groq", "state": "done"},
    ],
    "current": {"state": "running", "provider": "cloudflare", "site": "Cloudflare",
                "step": "Working", "note": ""},
    "progress": {"currentStep": "Working",
                 "models": {"count": 0, "target": 10},
                 "servers": {"count": 0, "max": 9}, "keys": {"count": 0}},
    "gmail": {"state": "ok"},
}

# The seed is a bare script string (not a function): this Playwright
# version's add_init_script evaluates the string as a script — a passed
# function would only be defined, never invoked, and the seed would
# silently not apply. The negative control (case (a) must FAIL pre-fix)
# guards against exactly that.
SEED_TMPL = """localStorage.setItem("dv_token", JSON.stringify("test-token")); const __owner = {owner_json};
if (__owner !== null) localStorage.setItem("dv_setupTab", JSON.stringify(__owner));
localStorage.setItem("dv_chatTabs_anon", JSON.stringify({{
  activeId: "t-CURRENT",
  tabs: [{{id: "t-CURRENT", msgs: [], ts: 1796649000000, created: 1796649000000, conv: null}}]
}}));"""

READ_BOX = """() => {
  const box = document.querySelector("#msgs .setup-box");
  if (!box) return {exists: false};
  return {exists: true,
    hasTake: !!box.querySelector('[data-a="take"]'),
    hasDone: !!box.querySelector('[data-a="done"]'),
    text: (box.textContent || "").trim()};
}"""


def chromium_exe():
    for pat in ("/home/hatch/.cache/ms-playwright/chromium-*/chrome-linux64/chrome",
                "/home/hatch/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell"):
        hits = sorted(glob.glob(pat))
        if hits:
            return hits[-1]
    return None


def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=APP_DIR)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def run_case(pw, base, name, owner, payload):
    exe = chromium_exe()
    browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
    try:
        ctx = browser.new_context()
        ctx.add_init_script(SEED_TMPL.format(owner_json=json.dumps(owner)))
        page = ctx.new_page()
        page.route("**/api/**", lambda r: r.fulfill(status=200, content_type="application/json",
                                                    body=json.dumps({"ok": False})))
        page.goto(base + "/#/chat", wait_until="load")
        page.wait_for_function("() => typeof window.renderSetupBox === 'function'", timeout=15000)
        page.evaluate("(d) => window.renderSetupBox(d)", payload)
        page.wait_for_timeout(600)
        st = page.evaluate(READ_BOX)
        extra = ""
        if name in ("a", "c", "d") and st.get("exists") and st.get("hasTake"):
            # The box lives in #msgs; the app sits on the login screen in
            # this rig (no session), so the button is in the DOM but its
            # ancestors are display:none — dispatch the click in-page to
            # prove the wiring (the handler runs, the live view opens).
            page.evaluate("() => document.querySelector('#msgs .setup-box [data-a=\"take\"]').click()")
            page.wait_for_timeout(700)
            lv = page.evaluate("() => { const v = document.querySelector('#liveView'); return v ? !v.hidden : false; }")
            extra = f" take-opens-live={lv}"
            st["takeOpensLive"] = lv
        return st, extra
    finally:
        browser.close()


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    fails = []
    with sync_playwright() as pw:
        cases = [
            ("a", "t-OTHER-OWNER", PAUSED, "full"),
            ("b", "t-OTHER-OWNER", RUNNING, "nobox"),
            ("c", "t-CURRENT", PAUSED, "full"),
            ("d", None, PAUSED, "full"),
            ("e", "t-CURRENT", RUNNING, "oneline"),
        ]
        for name, owner, payload, want in cases:
            st, extra = run_case(pw, base, name, owner, payload)
            if want == "full":
                ok = bool(st.get("exists") and st.get("hasTake") and st.get("hasDone") and st.get("takeOpensLive"))
                detail = f"exists={st.get('exists')} take={st.get('hasTake')} done={st.get('hasDone')}{extra}"
            elif want == "nobox":
                ok = not st.get("exists")
                detail = f"exists={st.get('exists')} (v195: non-owner tab shows no running card)"
            else:  # oneline
                ok = st.get("exists") and not st.get("hasTake") and not st.get("hasDone") and len(st.get("text", "")) > 0
                detail = f"exists={st.get('exists')} take={st.get('hasTake')} done={st.get('hasDone')} textlen={len(st.get('text',''))}"
            print(("ok    " if ok else "WRONG ") + f"case {name} ({'paused' if payload is PAUSED else 'running'}, owner={owner!r}) {detail}")
            if not ok:
                fails.append(name)
    srv.shutdown()
    if fails:
        print(f"FAIL: cases {fails}")
        return 1
    print("tctabtest: 5/5 PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
