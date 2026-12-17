#!/usr/bin/env python3
# cfpastetest.py — Paste button on the Cloudflare API token card (v203).
#
# The problem (Ajju, 2026-12-07 20:18 IST — "tokens kuds nve chusko,
# don't involve me"): blind's Cloudflare API token sits on his phone
# clipboard, and the v201 token card has only a manual input + Test & save.
# Device-browser automation cannot paste from the clipboard by itself
# (long-press / Ctrl+V / pixel input all unsupported — proven the same day),
# and Ajju must not be asked to paste. So the token could not be saved
# without a fix.
#
# The fix (julie-v203): a Paste button on the Cloudflare token card that
# reads the token from the clipboard via navigator.clipboard.readText()
# into the password field. The button tap is the user gesture readText()
# needs. A denied/empty read shows the card's existing error text; the
# token is never rendered as text (the field stays type=password).
#
# Proof: real Chromium (Playwright) loads the shipped app on the Setup
# screen, serves canned /api responses, stubs navigator.clipboard, and
# asserts on the real DOM. No real token value is used anywhere — the
# dummy below is obvious.
#
# Cases:
#   (a) tap Paste -> readText called -> field filled with the stubbed
#       value -> Test & save calls keys/save with provider "cloudflare"
#       (+ key + consent), saved state shows Connected.
#   (b) readText rejects (denied) -> error shown, field unchanged,
#       no crash (the page keeps working).
#   (c) manual entry + Test & save still works (no regression).
#   (d) the token value is never displayed (field type stays password
#       after the paste).
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/cfpastetest.py [appDir]
#       (default appDir: this file's folder). Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading

APP_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__)))

from playwright.sync_api import sync_playwright  # noqa: E402

DUMMY = "cf-dummy-token-for-test-only"
SAVE_ERR = "Key test failed (403). Check and paste again."
NET_ERR = "Network problem. Try again."
KEYS_EMPTY = {"ok": True, "count": 0, "keys": []}
KEYS_SAVED = {"ok": True, "count": 1, "keys": [
    {"id": "cloudflare", "name": "Cloudflare (server)", "version": "",
     "ok": True, "source": "manual", "at": 1796649000000, "tested": 1796649000000}]}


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


def run_case(pw, base, name, save_ok=True, clipboard="ok"):
    exe = chromium_exe()
    browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
    try:
        # Service workers blocked: the app's own sw.js would otherwise
        # cache /api GETs through its network-first handler and hide
        # the canned responses from page.route.
        ctx = browser.new_context(service_workers="block")
        state = {"saved": False, "save_calls": []}

        def handler(route):
            req = route.request
            url = req.url
            if "/api/setup/keys" in url:
                body = KEYS_SAVED if state["saved"] else KEYS_EMPTY
            elif "/api/keys/save" in url and req.method == "POST":
                try:
                    state["save_calls"].append(req.post_data_json or {})
                except Exception:
                    state["save_calls"].append({})
                if save_ok:
                    state["saved"] = True
                    body = {"ok": True, "provider": "cloudflare", "who": "token active"}
                else:
                    body = {"ok": False, "error": SAVE_ERR}
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        ctx.route("**/api/**", handler)
        # Stub navigator.clipboard.readText before the app loads. Plain
        # statements (not a bare arrow function — that would define a
        # function and never run it).
        if clipboard == "ok":
            stub = ("const __v = { readText: async () => '" + DUMMY + "' };"
                    "try { Object.defineProperty(navigator, 'clipboard', { value: __v, configurable: true }); }"
                    "catch (e) { try { navigator.clipboard.readText = __v.readText; } catch (e2) {} }")
        else:  # "deny": readText rejects like a denied permission
            stub = ("const __v = { readText: async () => { throw new DOMException('denied', 'NotAllowedError'); } };"
                    "try { Object.defineProperty(navigator, 'clipboard', { value: __v, configurable: true }); }"
                    "catch (e) { try { navigator.clipboard.readText = __v.readText; } catch (e2) {} }")
        # v220 per-server auth: protected api() needs a saved session or it
        # throws login before fetch (same seed as netretrytest).
        ctx.add_init_script("try { localStorage.setItem('dv_token', '\"test-token\"'); } catch {}")
        ctx.add_init_script(stub)
        page = ctx.new_page()
        page.goto(base + "/#/setup", wait_until="load")
        # The app sits on the login screen in this rig (no session), so
        # the Setup screen is in the DOM but display:none — wait for
        # attachment, not visibility (same as cftokentest).
        page.wait_for_selector("#cfTokenKey", state="attached", timeout=15000)
        page.wait_for_selector("#cfTokenPasteBtn", state="attached", timeout=15000)
        page.wait_for_function("() => typeof window.loadKeys === 'function'", timeout=15000)
        page.evaluate("() => window.loadKeys()")
        page.wait_for_function(
            "() => (document.querySelector('#cfTokenState') || {}).textContent !== ''",
            timeout=15000)
        # Consent on, so save*() skips the Allow sheet.
        page.evaluate(
            "() => { const cb = document.querySelector('#consent'); "
            "if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change')); } }")

        def read():
            return page.evaluate("""() => {
              const t = s => (document.querySelector(s) || {}).textContent || '';
              const k = document.querySelector('#cfTokenKey') || {};
              return {
                state: t('#cfTokenState'),
                msg: t('#cfTokenMsg'),
                btnsHidden: (document.querySelector('#cfTokenBtns') || {}).hidden,
                keyVal: k.value || '',
                keyType: k.type || '',
                keysList: t('#keysList'),
                alive: typeof window.loadKeys === 'function',
              };
            }""")

        if name in ("a", "b"):
            page.evaluate("() => document.querySelector('#cfTokenPasteBtn').click()")
            page.wait_for_timeout(800)
            st = read()
            if name == "a":
                # field filled by the paste, then Test & save
                page.evaluate("() => document.querySelector('#cfTokenBtn').click()")
                page.wait_for_function(
                    "() => (document.querySelector('#cfTokenMsg') || {}).textContent !== ''",
                    timeout=15000)
                page.wait_for_timeout(800)
                st = read()
            return st, state
        elif name == "d":  # paste only: value in the field, never as text
            page.evaluate("() => document.querySelector('#cfTokenPasteBtn').click()")
            page.wait_for_timeout(800)
            st = read()
            st["renderedHasToken"] = (DUMMY in (st["msg"] + st["state"] + st["keysList"]))
            return st, state
        else:  # case (c): manual entry, no paste
            page.evaluate("(d) => { document.querySelector('#cfTokenKey').value = d; }", DUMMY)
            page.evaluate("() => document.querySelector('#cfTokenBtn').click()")
            page.wait_for_function(
                "() => (document.querySelector('#cfTokenMsg') || {}).textContent !== ''",
                timeout=15000)
            page.wait_for_timeout(800)
            return read(), state
    finally:
        browser.close()


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    fails = []
    with sync_playwright() as pw:
        # (a) Paste fills the field, then Test & save stores it
        st, rec = run_case(pw, base, "a", save_ok=True, clipboard="ok")
        calls = rec["save_calls"]
        ok = (len(calls) == 1 and calls[0].get("provider") == "cloudflare"
              and calls[0].get("key") == DUMMY and calls[0].get("consent") is True
              and "token saved" in st["msg"].lower() and "not ready" in st["msg"].lower()
              and "token saved" in st["state"].lower()
              and st["btnsHidden"] is False
              and st["keyVal"] == ""
              and st["keyType"] == "password"
              and "Cloudflare (server)" in st["keysList"])
        print(("ok    " if ok else "WRONG ") +
              f"case a (paste+save) calls={calls} msg={st['msg']!r} state={st['state']!r} "
              f"btnsHidden={st['btnsHidden']} keyCleared={st['keyVal'] == ''} "
              f"keysListHasCf={'Cloudflare (server)' in st['keysList']}")
        if not ok:
            fails.append("a")
        # (b) clipboard denied -> error, field unchanged, no crash
        st, rec = run_case(pw, base, "b", save_ok=True, clipboard="deny")
        ok = (len(rec["save_calls"]) == 0
              and st["msg"] == NET_ERR
              and st["keyVal"] == ""
              and "No Cloudflare token saved yet" in st["state"]
              and st["alive"] is True)
        print(("ok    " if ok else "WRONG ") +
              f"case b (denied) msg={st['msg']!r} keyVal={st['keyVal']!r} "
              f"save_calls={rec['save_calls']} state={st['state']!r} alive={st['alive']}")
        if not ok:
            fails.append("b")
        # (c) manual entry still works
        st, rec = run_case(pw, base, "c", save_ok=True, clipboard="ok")
        calls = rec["save_calls"]
        ok = (len(calls) == 1 and calls[0].get("provider") == "cloudflare"
              and calls[0].get("key") == DUMMY
              and "token saved" in st["msg"].lower()
              and "Cloudflare (server)" in st["keysList"])
        print(("ok    " if ok else "WRONG ") +
              f"case c (manual) calls={calls} msg={st['msg']!r}")
        if not ok:
            fails.append("c")
        # (d) token never displayed: after the paste the value sits in the
        # password field only — it appears in no rendered text.
        st, rec = run_case(pw, base, "d", save_ok=True, clipboard="ok")
        ok = (st["keyVal"] == DUMMY and st["keyType"] == "password"
              and st["renderedHasToken"] is False)
        print(("ok    " if ok else "WRONG ") +
              f"case d (never displayed) keyValIsDummy={st['keyVal'] == DUMMY} "
              f"keyType={st['keyType']!r} renderedHasToken={st['renderedHasToken']}")
        if not ok:
            fails.append("d")
    srv.shutdown()
    if fails:
        print(f"FAIL: cases {fails}")
        return 1
    print("cfpastetest: 4/4 PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
