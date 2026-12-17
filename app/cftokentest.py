#!/usr/bin/env python3
# cftokentest.py — Cloudflare API token save card on the Setup screen (v201).
#
# The bug (proven live 2026-12-07, blind backup-server chain): the Setup
# screen had NO place to save a Cloudflare API token. Its "Manual — Add
# Model" card only accepts chat-model providers: pasting a real Cloudflare
# API token there with model name "Cloudflare" returns "I don't know that
# provider yet, so I couldn't connect it... Nothing was saved." The Worker
# endpoint POST /api/keys/save with {provider:"cloudflare", key,
# consent:true} already exists (KEYPROV has a cloudflare test; the
# server-provision flow reads openKey("cloudflare") for its zero-human-
# steps token deploy path) — but the app never called it for cloudflare.
#
# The fix (julie-v201): a Cloudflare API token card right under the
# backup-server row on the Setup screen — one API-key field + Test & save
# (same shape as the Kaggle card). Save calls keys/save with provider
# "cloudflare", shows testing / saved / error states, and refreshes the
# keys list (loadKeys) so the token shows as Connected.
#
# Proof: real Chromium (Playwright) loads the shipped app on the Setup
# screen, serves canned /api responses, and asserts on the real DOM.
# No real token value is used anywhere — the dummy below is obvious.
#
# Cases:
#   (a) paste dummy token -> save -> keys/save called with provider
#       "cloudflare" (+ key + consent), saved state shows Connected,
#       Test/Remove buttons appear, the keys list shows Cloudflare.
#   (b) keys/save returns test-fail -> error shown, nothing marked
#       saved, Test/Remove stay hidden.
#   (c) Manual model card still rejects an unknown provider (no
#       regression): model/save returns the unknown-provider error,
#       the message shows it, and keys/save is never called.
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/cftokentest.py [appDir]
#       (default appDir: this file's folder). Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading

APP_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__)))

from playwright.sync_api import sync_playwright  # noqa: E402

DUMMY = "cf-dummy-token-for-test-only"
MODEL_ERR = "I don't know that provider yet, so I couldn't connect it. Nothing was saved."
SAVE_ERR = "Key test failed (403). Check and paste again."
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


def run_case(pw, base, name, save_ok):
    exe = chromium_exe()
    browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
    try:
        # Service workers blocked: the app's own sw.js would otherwise
        # cache /api GETs through its network-first handler and hide
        # the canned responses from page.route.
        ctx = browser.new_context(service_workers="block")
        # v220 per-server auth: protected api() needs a saved session or it
        # throws login before fetch (same seed as netretrytest).
        ctx.add_init_script("try { localStorage.setItem('dv_token', '\"test-token\"'); } catch {}")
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
            elif "/api/model/save" in url and req.method == "POST":
                body = {"ok": False, "error": MODEL_ERR}
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        ctx.route("**/api/**", handler)
        page = ctx.new_page()
        page.goto(base + "/#/setup", wait_until="load")
        # The app sits on the login screen in this rig (no session), so
        # the Setup screen is in the DOM but display:none — wait for
        # attachment, not visibility (same as tctabtest's in-page clicks).
        # The screen-entry loaders only run for a logged-in user, so call
        # the shipped loadKeys() directly, as tctabtest calls
        # renderSetupBox — the canned /api/setup/keys response drives it.
        page.wait_for_selector("#cfTokenKey", state="attached", timeout=15000)
        page.wait_for_function("() => typeof window.loadKeys === 'function'", timeout=15000)
        page.evaluate("() => window.loadKeys()")
        # Wait until the card state renders (loadKeys -> renderKeys ->
        # renderCfToken).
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
              return {
                state: t('#cfTokenState'),
                msg: t('#cfTokenMsg'),
                btnsHidden: (document.querySelector('#cfTokenBtns') || {}).hidden,
                keyVal: (document.querySelector('#cfTokenKey') || {}).value || '',
                keysList: t('#keysList'),
                modelMsg: t('#modelMsg'),
                modelState: t('#modelState'),
              };
            }""")

        if name in ("a", "b"):
            page.evaluate("(d) => { document.querySelector('#cfTokenKey').value = d; }", DUMMY)
            page.evaluate("() => document.querySelector('#cfTokenBtn').click()")
            page.wait_for_function(
                "() => (document.querySelector('#cfTokenMsg') || {}).textContent !== ''",
                timeout=15000)
            page.wait_for_timeout(800)
        else:  # case (c): Manual card, unknown provider
            page.evaluate("""() => {
              document.querySelector('#modelName').value = 'Cloudflare';
              document.querySelector('#modelKey').value = '""" + DUMMY + """';
              document.querySelector('#modelSaveBtn').click();
            }""")
            page.wait_for_function(
                "() => (document.querySelector('#modelMsg') || {}).textContent !== ''",
                timeout=15000)
            page.wait_for_timeout(500)
        return read(), state
    finally:
        browser.close()


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    fails = []
    with sync_playwright() as pw:
        # (a) save success
        st, rec = run_case(pw, base, "a", save_ok=True)
        calls = rec["save_calls"]
        ok = (len(calls) == 1 and calls[0].get("provider") == "cloudflare"
              and calls[0].get("key") == DUMMY and calls[0].get("consent") is True
              and "token saved" in st["msg"].lower() and "not ready" in st["msg"].lower()
              and "token saved" in st["state"].lower()
              and st["btnsHidden"] is False
              and st["keyVal"] == ""
              and "Cloudflare (server)" in st["keysList"])
        print(("ok    " if ok else "WRONG ") +
              f"case a (save ok) calls={calls} msg={st['msg']!r} state={st['state']!r} "
              f"btnsHidden={st['btnsHidden']} keyCleared={st['keyVal'] == ''} "
              f"keysListHasCf={'Cloudflare (server)' in st['keysList']}")
        if not ok:
            fails.append("a")
        # (b) save test-fail
        st, rec = run_case(pw, base, "b", save_ok=False)
        calls = rec["save_calls"]
        ok = (len(calls) == 1 and calls[0].get("provider") == "cloudflare"
              and "failed" in st["msg"].lower()
              and "No Cloudflare token saved yet" in st["state"]
              and st["btnsHidden"] is True
              and "Cloudflare (server)" not in st["keysList"])
        print(("ok    " if ok else "WRONG ") +
              f"case b (save fail) calls={calls} msg={st['msg']!r} state={st['state']!r} "
              f"btnsHidden={st['btnsHidden']}")
        if not ok:
            fails.append("b")
        # (c) Manual card still rejects unknown provider
        st, rec = run_case(pw, base, "c", save_ok=True)
        ok = ("don't know that provider" in st["modelMsg"]
              and len(rec["save_calls"]) == 0
              and "No Cloudflare token saved yet" in st["state"]
              and "No model of your own saved yet" in st["modelState"])
        print(("ok    " if ok else "WRONG ") +
              f"case c (manual reject) modelMsg={st['modelMsg']!r} "
              f"save_calls={rec['save_calls']} cfState={st['state']!r} "
              f"modelState={st['modelState']!r}")
        if not ok:
            fails.append("c")
    srv.shutdown()
    if fails:
        print(f"FAIL: cases {fails}")
        return 1
    print("cftokentest: 3/3 PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
