#!/usr/bin/env python3
# sixcardtest.py — the single-card 6-server setup flow (julie-v205).
#
# Ajju 2026-12-07 21:59 + 22:02 IST: ONE card, 6 rows (Server 1-6,
# Cloudflare email + password), ONE submit — then Julie finishes all
# 6 backup servers herself in a loop (phone-side account + token
# creation where needed, token deploy, verify-before-moving-on, KV
# re-bind + Workers-Builds disable on a 503), never involving the
# user again. A failing server must never stop the others.
#
# Proof: real Chromium (Playwright) loads the shipped app on the Setup
# screen, serves canned /api responses, and asserts on the real DOM.
# Dummy values only — no real password or token anywhere.
#
# Cases:
#   (a) card renders 6 rows (email + password each) from the chain.
#   (b) one submit saves all 6: exactly one POST to
#       setup/servers/accounts with all 6 rows; every password field
#       is cleared afterwards; no password appears in page text.
#   (c) loop status renders: done / deploying / failed rows; the
#       failed row shows its reason while the others continue.
#   (d) phone-task token local-save: the shell bridge is stubbed with
#       a screen containing a dummy 40-char token; the brain returns
#       token_ready; the app extracts the token LOCALLY and posts it
#       straight to setup/servers/token — NO brain-step request body
#       contains the token, and the token never appears in page text.
#
# Negative control: run with --neg against a pre-fix app dir (e.g. an
# origin/main checkout): the card is absent and loadSixChain is
# undefined. That run must PASS (feature correctly absent).
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/sixcardtest.py [appDir]
#       ~/workspace/.venv-divya-test/bin/python app/sixcardtest.py --neg [appDir]
#       Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading

APP_DIR = os.path.abspath(sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].startswith("--") else os.path.dirname(os.path.abspath(__file__)))
NEG = "--neg" in sys.argv

from playwright.sync_api import sync_playwright  # noqa: E402

ROWS = [
    {"idx": i, "id": f"id-{i}", "sub": f"sub{i}", "label": f"Server {i + 1} — sub{i}",
     "email": "", "hasLogin": False, "hasToken": False,
     "workerUrl": f"https://divya.sub{i}.workers.dev"}
    for i in range(6)]
CHAIN = {"ok": True, "rows": ROWS, "loop": None, "pool": []}
LOOP_MIXED = {"ok": True, "loop": {
    "state": "running", "startedAt": 1796663000000, "finishedAt": 0,
    "doneCount": 2, "failedCount": 1,
    "accounts": [
        {"idx": 0, "sub": "sub0", "email": "a0@example.test", "hasLogin": True, "hasToken": True, "status": "done", "failReason": "", "repair": "", "verifiedAt": 1, "inPool": True, "base": "https://divya.sub0.workers.dev/api"},
        {"idx": 1, "sub": "sub1", "email": "a1@example.test", "hasLogin": True, "hasToken": True, "status": "deploying", "failReason": "", "repair": "", "verifiedAt": 0, "inPool": False, "base": "https://divya.sub1.workers.dev/api"},
        {"idx": 2, "sub": "sub2", "email": "a2@example.test", "hasLogin": True, "hasToken": True, "status": "failed", "failReason": "paused-signin: token did not reach the job", "repair": "", "verifiedAt": 0, "inPool": False, "base": "https://divya.sub2.workers.dev/api"},
        {"idx": 3, "sub": "sub3", "email": "a3@example.test", "hasLogin": True, "hasToken": True, "status": "repairing", "failReason": "", "repair": "builds-dashboard", "verifiedAt": 0, "inPool": False, "base": "https://divya.sub3.workers.dev/api"},
        {"idx": 4, "sub": "sub4", "email": "a4@example.test", "hasLogin": True, "hasToken": True, "status": "verifying", "failReason": "", "repair": "", "verifiedAt": 0, "inPool": False, "base": "https://divya.sub4.workers.dev/api"},
        {"idx": 5, "sub": "sub5", "email": "a5@example.test", "hasLogin": True, "hasToken": True, "status": "pending", "failReason": "", "repair": "", "verifiedAt": 0, "inPool": False, "base": "https://divya.sub5.workers.dev/api"},
    ]}, "pool": [], "health": []}
DUMMY_PASS = [f"SixTest-Pass-{i}-dummy" for i in range(6)]
DUMMY_EMAIL = [f"six-test-{i + 1}@example.test" for i in range(6)]
DUMMY_TOKEN = "A" * 40  # obvious dummy 40-char token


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


def new_page(pw, base, handler):
    exe = chromium_exe()
    browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
    ctx = browser.new_context(service_workers="block")
    ctx.route("**/api/**", handler)
    page = ctx.new_page()
    page.goto(base + "/#/setup", wait_until="load")
    page.wait_for_selector("#sixCard", state="attached", timeout=15000)
    page.wait_for_function("() => typeof window.loadSixChain === 'function'", timeout=15000)
    page.evaluate(
        "() => { const cb = document.querySelector('#consent'); "
        "if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change')); } }")
    return browser, page


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    fails = []
    with sync_playwright() as pw:
        if NEG:
            exe = chromium_exe()
            browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
            try:
                ctx = browser.new_context(service_workers="block")
                page = ctx.new_page()
                page.goto(base + "/#/setup", wait_until="load")
                page.wait_for_timeout(1500)
                card = page.query_selector("#sixCard")
                has_fn = page.evaluate("() => typeof window.loadSixChain")
                ok = card is None and has_fn == "undefined"
                print(("ok    " if ok else "WRONG ") +
                      f"neg (pre-fix app) sixCard={'absent' if card is None else 'PRESENT'} "
                      f"loadSixChain={has_fn}")
                if not ok:
                    fails.append("neg")
            finally:
                browser.close()
            srv.shutdown()
            print("sixcardtest-neg: " + ("1/1 PASS" if not fails else f"FAIL {fails}"))
            return 1 if fails else 0

        state = {"accounts_calls": [], "token_calls": [], "step_bodies": [], "loop_mode": "chain"}

        def handler(route):
            req = route.request
            url = req.url
            try:
                posted = req.post_data_json or {}
            except Exception:
                posted = {}
            if "/api/setup/servers/chain" in url:
                body = dict(CHAIN)
                if state["loop_mode"] == "mixed":
                    body = {"ok": True, "rows": ROWS, "loop": LOOP_MIXED["loop"], "pool": []}
            elif "/api/setup/servers/accounts" in url and req.method == "POST":
                state["accounts_calls"].append(posted)
                body = {"ok": True, "rows": [
                    {"idx": i, "ok": True, "generated": False, "email": DUMMY_EMAIL[i]}
                    for i in range(6)]}
            elif "/api/setup/servers/token" in url and req.method == "POST":
                state["token_calls"].append(posted)
                body = {"ok": True, "accountId": posted.get("accountId"), "sub": "sub0"}
            elif "/api/setup/servers/phone-task/step" in url and req.method == "POST":
                state["step_bodies"].append(posted)
                body = {"ok": True, "task": {"id": "pt-test", "state": "running"},
                        "action": {"action": "token_ready"}}
            elif "/api/setup/servers/phone-task" in url and req.method == "GET":
                body = {"ok": True, "task": {"id": "pt-test", "kind": "cf-prepare",
                        "accountIdx": 0, "sub": "sub0", "state": "running"}}
            elif "/api/setup/servers/phone-task/result" in url and req.method == "POST":
                body = {"ok": True, "task": {"id": "pt-test", "state": posted.get("state")}}
            elif "/api/setup/servers/loop" in url and req.method == "GET":
                body = LOOP_MIXED if state["loop_mode"] == "mixed" else {"ok": True, "loop": None, "pool": [], "health": []}
            elif "/api/setup/servers/loop/step" in url and req.method == "POST":
                body = {"ok": True, "loop": LOOP_MIXED["loop"], "done": False}
            elif "/api/setup/servers/loop/start" in url and req.method == "POST":
                body = {"ok": True, "loop": LOOP_MIXED["loop"]}
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        # ---- (a) card renders 6 rows --------------------------------
        browser, page = new_page(pw, base, handler)
        try:
            page.evaluate("() => window.loadSixChain()")
            page.wait_for_function(
                "() => document.querySelectorAll('#sixRows .six-row').length === 6",
                timeout=15000)
            rows = page.evaluate("""() => [...document.querySelectorAll('#sixRows .six-row')].map(el => ({
                idx: el.dataset.idx,
                emailType: (el.querySelector('[data-field="email"]') || {}).type,
                passType: (el.querySelector('[data-field="pass"]') || {}).type }))""")
            ok = (len(rows) == 6 and all(r["emailType"] == "email" and r["passType"] == "password" for r in rows)
                  and [r["idx"] for r in rows] == ["0", "1", "2", "3", "4", "5"])
            print(("ok    " if ok else "WRONG ") + f"case a (6 rows) rows={rows}")
            if not ok:
                fails.append("a")

            # ---- (b) one submit saves all 6, passwords cleared -------
            for i in range(6):
                page.evaluate("""(o) => {
                    const row = document.querySelectorAll('#sixRows .six-row')[o.i];
                    row.querySelector('[data-field="email"]').value = o.em;
                    row.querySelector('[data-field="pass"]').value = o.pw;
                }""", {"i": i, "em": DUMMY_EMAIL[i], "pw": DUMMY_PASS[i]})
            page.evaluate("() => document.querySelector('#sixSaveBtn').click()")
            page.wait_for_function(
                "() => [...document.querySelectorAll('#sixRows .six-row [data-field=\"status\"]')]"
                ".every(el => el.textContent.includes('saved'))",
                timeout=15000)
            page.wait_for_timeout(500)
            calls = state["accounts_calls"]
            pw_vals = page.evaluate(
                "() => [...document.querySelectorAll('#sixRows .six-row [data-field=\"pass\"]')].map(el => el.value)")
            page_text = page.evaluate("() => document.body.innerText")
            ok = (len(calls) == 1 and len(calls[0].get("accounts", [])) == 6
                  and all(calls[0]["accounts"][i]["email"] == DUMMY_EMAIL[i]
                          and calls[0]["accounts"][i]["pass"] == DUMMY_PASS[i]
                          for i in range(6))
                  and all(v == "" for v in pw_vals)
                  and not any(p in page_text for p in DUMMY_PASS))
            print(("ok    " if ok else "WRONG ") +
                  f"case b (one submit) calls={len(calls)} rows={len(calls[0].get('accounts', [])) if calls else 0} "
                  f"pwCleared={all(v == '' for v in pw_vals)} pwInText={any(p in page_text for p in DUMMY_PASS)}")
            if not ok:
                fails.append("b")

            # ---- (c) loop status renders, failed row shows reason ----
            state["loop_mode"] = "mixed"
            page.evaluate("() => window.loadSixChain()")
            page.wait_for_function(
                "() => document.querySelectorAll('#sixLoopList .row').length === 6",
                timeout=15000)
            loop_text = page.evaluate("() => document.querySelector('#sixLoopList').innerText")
            ok = ("Server 1 — sub0" in loop_text and "Server 3 — sub2" in loop_text
                  and "paused-signin" in loop_text
                  and "dashboard Disconnect needed" in loop_text
                  and loop_text.count("✓") >= 1 and "✗" in loop_text)
            print(("ok    " if ok else "WRONG ") +
                  f"case c (loop mixed) text={loop_text[:220]!r}")
            if not ok:
                fails.append("c")

            # ---- (d) phone-task token local-save ---------------------
            page.evaluate("""(tok) => {
                window.Capacitor = { Plugins: { DivyaPlugin: {
                    openUrl: async () => 'ok',
                    phoneControl: async (opts) => {
                        if (opts && opts.op === 'screen')
                            return { ok: true, text: 'Your API Token is ready. Copy it: ' + tok };
                        return { ok: true, text: '' };
                    },
                } } };
            }""", DUMMY_TOKEN)
            page.evaluate("() => window.runPhoneTask('pt-test')")
            # runPhoneTask is async; poll the recorded calls (Python side)
            # until the token save lands or 15s pass.
            import time as _time
            _deadline = _time.time() + 15
            while not state["token_calls"] and _time.time() < _deadline:
                _time.sleep(0.2)
            tok_calls = state["token_calls"]
            step_blob = json.dumps(state["step_bodies"])
            page_text = page.evaluate("() => document.body.innerText")
            ok = (len(tok_calls) == 1 and tok_calls[0].get("key") == DUMMY_TOKEN
                  and tok_calls[0].get("accountId") == "id-0"
                  and DUMMY_TOKEN not in step_blob
                  and DUMMY_TOKEN not in page_text)
            print(("ok    " if ok else "WRONG ") +
                  f"case d (phone token) tokenCalls={tok_calls} "
                  f"tokenInStep={DUMMY_TOKEN in step_blob} tokenInText={DUMMY_TOKEN in page_text}")
            if not ok:
                fails.append("d")
        finally:
            browser.close()
    srv.shutdown()
    if fails:
        print(f"FAIL: cases {fails}")
        return 1
    print("sixcardtest: 4/4 PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
