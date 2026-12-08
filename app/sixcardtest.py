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
#   (f) SIMPLE auto-start (v209): a bubble page (CHAT_ONLY, stubbed
#       bridge) with NO loop and unhealthy servers auto-starts the loop
#       on its first tick — exactly one POST to setup/servers/loop/start
#       with NO consent field — then drives the phone task to done.
#       No Setup navigation, no Start tap, no bubble-panel open.
#   (g) no auto-start when the loop is already running (just drive it).
#   (h) no auto-start when all servers are already healthy.
#   (i) denied start (permCheck needsAllow): exactly one attempt, no
#       retry on later ticks, no prompt, no JS error.
#   (j) no auto-start without a bridge (driver never starts).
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
                has_bg = page.evaluate("() => typeof window.sixBgTryStart")
                has_drv = page.evaluate("() => typeof window.sixDriverId")
                has_auto = page.evaluate("() => typeof window.sixAutoStartCheck")
                ok = card is None and has_fn == "undefined" and has_bg == "undefined" and has_drv == "undefined" and has_auto == "undefined"
                print(("ok    " if ok else "WRONG ") +
                      f"neg (pre-fix app) sixCard={'absent' if card is None else 'PRESENT'} "
                      f"loadSixChain={has_fn} sixBgTryStart={has_bg} sixDriverId={has_drv} sixAutoStartCheck={has_auto}")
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

        # ---- bubble driver (v208 M73): cases (a) + (c) + (e) ------------
        # The bubble chatWebView is CHAT_ONLY (no Setup DOM) and its bridge
        # (JulieNative shim) arrives after app.js runs. The background
        # watcher must start the poller, drive a canned phone task
        # (goto -> screen -> tap -> done) with NO JS errors, and the
        # driver id must be bubble-*.
        import time as _time2
        bstate = {"step_bodies": [], "result": [], "seq": 0, "done": False,
                  "loop_done": False}
        BSEQ = [{"action": "goto", "url": "https://dash.cloudflare.com/sign-up"},
                {"action": "screen"},
                {"action": "tap_text", "text": "Create account"},
                {"action": "done", "answer": "account created"}]

        def bhandler(route):
            req = route.request
            url = req.url
            try:
                posted = req.post_data_json or {}
            except Exception:
                posted = {}
            if "/api/setup/servers/loop" in url and req.method == "GET":
                if bstate["loop_done"]:
                    body = {"ok": True, "loop": {"state": "done", "accounts": []}, "pool": [], "health": []}
                else:
                    body = {"ok": True, "loop": {"state": "running", "accounts": [
                        {"idx": 0, "sub": "sub0", "email": "a0@example.test", "hasLogin": True,
                         "hasToken": False, "status": "preparing", "failReason": "", "repair": "",
                         "verifiedAt": 0, "inPool": False, "base": "https://divya.sub0.workers.dev/api"}]}, "pool": [], "health": []}
            elif "/api/setup/servers/phone-task/step" in url and req.method == "POST":
                bstate["step_bodies"].append(posted)
                act = BSEQ[min(bstate["seq"], len(BSEQ) - 1)]
                bstate["seq"] += 1
                body = {"ok": True, "task": {"id": "pt-bubble", "state": "running"}, "action": act}
            elif "/api/setup/servers/phone-task" in url and req.method == "GET":
                body = {"ok": True, "task": {"id": "pt-bubble", "kind": "cf-prepare",
                        "accountIdx": 0, "sub": "sub0",
                        "state": "done" if bstate["done"] else "running"}}
            elif "/api/setup/servers/phone-task/result" in url and req.method == "POST":
                bstate["result"].append(posted)
                bstate["done"] = True
                bstate["loop_done"] = True
                body = {"ok": True, "task": {"id": "pt-bubble", "state": posted.get("state")}}
            elif "/api/setup/servers/loop/step" in url and req.method == "POST":
                body = {"ok": True, "loop": {"state": "running", "accounts": []}, "done": False}
            elif "/api/setup/servers/chain" in url:
                body = dict(CHAIN)
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        def bubble_bridge_js():
            return """() => {
                window.__juliePhoneBridge = true;
                window.__phoneCalls = [];
                window.Capacitor = { Plugins: { DivyaPlugin: {
                    openUrl: async (a) => { window.__phoneCalls.push({fn: 'openUrl', url: a && a.url}); return {opened: true, target: 'browser'}; },
                    phoneControl: async (opts) => {
                        window.__phoneCalls.push({fn: 'phoneControl', op: opts && opts.op, text: opts && opts.text});
                        if (opts && opts.op === 'screen') return {ok: true, text: 'Cloudflare Sign Up page. Email field. Create account button.'};
                        return {ok: true, text: ''};
                    },
                } } };
            }"""

        def new_bubble_page(handler):
            exe = chromium_exe()
            browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
            ctx = browser.new_context(service_workers="block")
            ctx.route("**/api/**", handler)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(base + "/#/chat?bubble=1", wait_until="load")
            page.wait_for_function("() => typeof window.sixPollStart === 'function'", timeout=15000)
            page.wait_for_function("() => document.body.classList.contains('chat-only')", timeout=15000)
            return browser, page, errors

        bbrowser, bpage, berrors = new_bubble_page(bhandler)
        try:
            bpage.evaluate(bubble_bridge_js())
            # The watcher (2s interval) picks up the bridge and starts the
            # poller; the canned task (goto -> screen -> tap -> done) must
            # complete within 30s. NOTE: the wait loop touches the page
            # every ~3s — an idle headless page gets its timers throttled,
            # which stalls the watcher/poller; the touch keeps the
            # renderer awake (a real foreground bubble WebView is not
            # throttled this way).
            _deadline = _time2.time() + 30
            _tick = 0
            while not bstate["result"] and _time2.time() < _deadline:
                _time2.sleep(0.3)
                _tick += 1
                if _tick % 10 == 0:
                    bpage.evaluate("() => sixBgStarted")
            calls = bpage.evaluate("() => window.__phoneCalls || []")
            drivers = [s.get("driver", "") for s in bstate["step_bodies"]]
            ok = (not berrors and len(bstate["result"]) >= 1
                  and bstate["result"][0].get("state") == "done"
                  and bstate["seq"] >= 4
                  and all(d.startswith("bubble-") for d in drivers if d)
                  and any(c.get("fn") == "openUrl" for c in calls)
                  and any(c.get("fn") == "phoneControl" and c.get("op") == "screen" for c in calls)
                  and any(c.get("fn") == "phoneControl" and c.get("op") == "tap_text" for c in calls))
            print(("ok    " if ok else "WRONG ") +
                  f"case a+c (bubble driver) errors={berrors} result={bstate['result']} "
                  f"steps={bstate['seq']} drivers={drivers} calls={calls}")
            if not ok:
                fails.append("a+c")

            # ---- (e) no #toast: a driver tick must not throw -----------
            n_err = len(berrors)
            bpage.evaluate("() => { const t = document.querySelector('#toast'); if (t) t.remove(); }")
            bpage.evaluate("() => { window.toast('bubble driver tick', false); window.toastPlain('bubble driver tick'); }")
            bpage.evaluate("() => window.sixPollTick()")
            bpage.wait_for_timeout(1500)
            ok_e = len(berrors) == n_err
            print(("ok    " if ok_e else "WRONG ") +
                  f"case e (no #toast) errorsBefore={n_err} errorsAfter={len(berrors)} {berrors[n_err:] if len(berrors) > n_err else ''}")
            if not ok_e:
                fails.append("e")
        finally:
            bbrowser.close()

        # ---- two drivers (v208 M73): case (b) ---------------------------
        # Main page + bubble page both poll the same task; the handler
        # enforces a 45s driver lock (busy:true for the second driver).
        # Only ONE page may execute phoneControl actions.
        dstate = {"step_bodies": [], "result": [], "seq": 0, "done": False,
                  "lock": {"driver": "", "at": 0}}
        DSEQ = [{"action": "goto", "url": "https://dash.cloudflare.com/sign-up"},
                {"action": "screen"},
                {"action": "tap_text", "text": "Create account"},
                {"action": "done", "answer": "account created"}]

        def dhandler(route):
            req = route.request
            url = req.url
            try:
                posted = req.post_data_json or {}
            except Exception:
                posted = {}
            if "/api/setup/servers/loop" in url and req.method == "GET":
                if dstate["done"]:
                    body = {"ok": True, "loop": {"state": "done", "accounts": []}, "pool": [], "health": []}
                else:
                    body = {"ok": True, "loop": {"state": "running", "accounts": [
                        {"idx": 0, "sub": "sub0", "email": "a0@example.test", "hasLogin": True,
                         "hasToken": False, "status": "preparing", "failReason": "", "repair": "",
                         "verifiedAt": 0, "inPool": False, "base": "https://divya.sub0.workers.dev/api"}]}, "pool": [], "health": []}
            elif "/api/setup/servers/phone-task/step" in url and req.method == "POST":
                dstate["step_bodies"].append(posted)
                drv = str(posted.get("driver") or "")
                now = _time2.time()
                lk = dstate["lock"]
                if lk["driver"] and lk["driver"] != drv and (now - lk["at"]) < 45:
                    body = {"ok": True, "busy": True, "task": {"id": "pt-duo", "state": "running"}}
                else:
                    lk["driver"] = drv
                    lk["at"] = now
                    act = DSEQ[min(dstate["seq"], len(DSEQ) - 1)]
                    dstate["seq"] += 1
                    body = {"ok": True, "task": {"id": "pt-duo", "state": "running"}, "action": act}
            elif "/api/setup/servers/phone-task" in url and req.method == "GET":
                body = {"ok": True, "task": {"id": "pt-duo", "kind": "cf-prepare",
                        "accountIdx": 0, "sub": "sub0",
                        "state": "done" if dstate["done"] else "running"}}
            elif "/api/setup/servers/phone-task/result" in url and req.method == "POST":
                dstate["result"].append(posted)
                dstate["done"] = True
                body = {"ok": True, "task": {"id": "pt-duo", "state": posted.get("state")}}
            elif "/api/setup/servers/loop/step" in url and req.method == "POST":
                body = {"ok": True, "loop": {"state": "running", "accounts": []}, "done": False}
            elif "/api/setup/servers/chain" in url:
                body = dict(CHAIN)
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        def main_bridge_js():
            return """() => {
                window.__phoneCalls = [];
                window.Capacitor = { Plugins: { DivyaPlugin: {
                    openUrl: async (a) => { window.__phoneCalls.push({fn: 'openUrl', url: a && a.url}); return {opened: true, target: 'browser'}; },
                    phoneControl: async (opts) => {
                        window.__phoneCalls.push({fn: 'phoneControl', op: opts && opts.op, text: opts && opts.text});
                        if (opts && opts.op === 'screen') return {ok: true, text: 'Cloudflare Sign Up page. Email field. Create account button.'};
                        return {ok: true, text: ''};
                    },
                } } };
            }"""

        dbrowser, dpage, derrors = new_bubble_page(dhandler)
        try:
            # Main page (Setup) with the same handler. BOTH pages are
            # created before EITHER bridge is stubbed, and the main
            # bridge is stubbed first — otherwise the bubble watcher
            # auto-starts its poller and can finish the short canned
            # task before the main page even exists, so the main driver
            # never gets to race (loop already done -> no step call).
            exe = chromium_exe()
            mbrowser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
            try:
                mctx = mbrowser.new_context(service_workers="block")
                mctx.route("**/api/**", dhandler)
                mpage = mctx.new_page()
                merrors = []
                mpage.on("pageerror", lambda e: merrors.append(str(e)))
                mpage.goto(base + "/#/setup", wait_until="load")
                mpage.wait_for_function("() => typeof window.sixPollStart === 'function'", timeout=15000)
                mpage.evaluate(main_bridge_js())
                dpage.evaluate(bubble_bridge_js())
                # Force both drivers to tick at once (the race the lock
                # exists for): both start runPhoneTask; only one claims.
                mpage.evaluate("() => window.sixPollTick()")
                dpage.evaluate("() => window.sixPollTick()")
                # Same headless-timer-throttle keep-alive as case (a+c).
                _deadline = _time2.time() + 30
                _tick = 0
                while not dstate["result"] and _time2.time() < _deadline:
                    _time2.sleep(0.3)
                    _tick += 1
                    if _tick % 10 == 0:
                        dpage.evaluate("() => sixBgStarted")
                        mpage.evaluate("() => sixBgStarted")
                mcalls = mpage.evaluate("() => window.__phoneCalls || []")
                dcalls = dpage.evaluate("() => window.__phoneCalls || []")
                drivers = [s.get("driver", "") for s in dstate["step_bodies"]]
                # busy is returned by the handler, not recorded in the
                # step bodies list (bodies are requests); detect it via
                # the two distinct drivers + only one page acting.
                ok_b = (not derrors and not merrors and len(dstate["result"]) >= 1
                        and dstate["result"][0].get("state") == "done"
                        and len(set(drivers)) >= 2
                        and ((len(mcalls) > 0 and len(dcalls) == 0)
                             or (len(dcalls) > 0 and len(mcalls) == 0)))
                print(("ok    " if ok_b else "WRONG ") +
                      f"case b (two drivers) mainCalls={len(mcalls)} bubbleCalls={len(dcalls)} "
                      f"drivers={sorted(set(drivers))} result={dstate['result']} "
                      f"errors={derrors + merrors}")
                if not ok_b:
                    fails.append("b")
            finally:
                mbrowser.close()
        finally:
            dbrowser.close()

        # ---- auto-start (v209 SIMPLE): cases (f)–(j) ---------------------
        # Ajju 2026-12-08 11:22: once Accessibility is ON, Julie must take
        # control with NO further user step. The driver (bubble WebView,
        # pre-loaded by the shell) auto-starts the six-server loop on its
        # first tick when the loop is not running and the servers are not
        # all healthy — no Setup navigation, no Start tap, no bubble-panel
        # open. The start goes through the existing endpoint; no consent
        # is asserted (empty body) — permCheck decides from standing
        # consent.
        FHEALTH = [{"idx": i, "healthy": False} for i in range(6)]
        FRUN = {"state": "running", "startedAt": 1796663000000, "finishedAt": 0,
                "doneCount": 0, "failedCount": 0,
                "accounts": [
                    {"idx": i, "sub": f"sub{i}", "email": f"a{i}@example.test",
                     "hasLogin": True, "hasToken": False,
                     "status": "preparing" if i == 0 else "pending",
                     "failReason": "", "repair": "", "verifiedAt": 0,
                     "inPool": False, "base": f"https://divya.sub{i}.workers.dev/api"}
                    for i in range(6)]}
        FSEQ = [{"action": "goto", "url": "https://dash.cloudflare.com/sign-up"},
                {"action": "screen"},
                {"action": "tap_text", "text": "Create account"},
                {"action": "type", "text": "a0@example.test"},
                {"action": "done", "answer": "account created"}]

        def auto_handler(mk_loop, start_ok=True, start_body=None):
            st = {"start_calls": [], "loop": mk_loop, "seq": 0,
                  "done": False, "result": [], "step_bodies": []}

            def h(route):
                req = route.request
                url = req.url
                try:
                    posted = req.post_data_json or {}
                except Exception:
                    posted = {}
                if "/api/setup/servers/loop" in url and req.method == "GET":
                    body = {"ok": True, "loop": st["loop"], "pool": [], "health": FHEALTH}
                elif "/api/setup/servers/loop/start" in url and req.method == "POST":
                    st["start_calls"].append(posted)
                    if start_ok:
                        st["loop"] = FRUN
                        body = {"ok": True, "loop": FRUN}
                    else:
                        body = dict(start_body or {"ok": False, "needsAllow": True,
                                                   "error": "needs allow"})
                elif "/api/setup/servers/phone-task/step" in url and req.method == "POST":
                    st["step_bodies"].append(posted)
                    act = FSEQ[min(st["seq"], len(FSEQ) - 1)]
                    st["seq"] += 1
                    body = {"ok": True, "task": {"id": "pt-auto", "state": "running"}, "action": act}
                elif "/api/setup/servers/phone-task" in url and req.method == "GET":
                    body = {"ok": True, "task": {"id": "pt-auto", "kind": "cf-prepare",
                            "accountIdx": 0, "sub": "sub0",
                            "state": "done" if st["done"] else "running"}}
                elif "/api/setup/servers/phone-task/result" in url and req.method == "POST":
                    st["result"].append(posted)
                    st["done"] = True
                    body = {"ok": True, "task": {"id": "pt-auto", "state": posted.get("state")}}
                elif "/api/setup/servers/loop/step" in url and req.method == "POST":
                    body = {"ok": True, "loop": st["loop"] or FRUN, "done": False}
                elif "/api/setup/servers/chain" in url:
                    body = dict(CHAIN)
                else:
                    body = {"ok": False}
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(body))
            return st, h

        # ---- (f) auto-start: no loop + unhealthy -> one start, no consent,
        #        then the phone task completes ------------------------------
        fstate, fhandler = auto_handler(None, start_ok=True)
        fbrowser, fpage, ferrors = new_bubble_page(fhandler)
        try:
            fpage.evaluate(bubble_bridge_js())
            _deadline = _time2.time() + 30
            _tick = 0
            while not fstate["result"] and _time2.time() < _deadline:
                _time2.sleep(0.3)
                _tick += 1
                if _tick % 10 == 0:
                    fpage.evaluate("() => sixBgStarted")
            starts = fstate["start_calls"]
            ok_f = (not ferrors and len(starts) == 1
                    and "consent" not in (starts[0] if starts else {})
                    and len(fstate["result"]) >= 1
                    and fstate["result"][0].get("state") == "done"
                    and fstate["seq"] >= 5)
            print(("ok    " if ok_f else "WRONG ") +
                  f"case f (auto-start) errors={ferrors} startCalls={len(starts)} "
                  f"startBody={starts[0] if starts else None} result={fstate['result']} steps={fstate['seq']}")
            if not ok_f:
                fails.append("f")
        finally:
            fbrowser.close()

        # ---- (g) no auto-start when the loop is already running ----------
        gstate, ghandler = auto_handler(FRUN, start_ok=True)
        gbrowser, gpage, gerrors = new_bubble_page(ghandler)
        try:
            gpage.evaluate(bubble_bridge_js())
            _deadline = _time2.time() + 30
            _tick = 0
            while not gstate["result"] and _time2.time() < _deadline:
                _time2.sleep(0.3)
                _tick += 1
                if _tick % 10 == 0:
                    gpage.evaluate("() => sixBgStarted")
            ok_g = (not gerrors and len(gstate["start_calls"]) == 0
                    and len(gstate["result"]) >= 1
                    and gstate["result"][0].get("state") == "done")
            print(("ok    " if ok_g else "WRONG ") +
                  f"case g (running: no start) errors={gerrors} startCalls={len(gstate['start_calls'])} "
                  f"result={gstate['result']}")
            if not ok_g:
                fails.append("g")
        finally:
            gbrowser.close()

        # ---- (h) no auto-start when all servers are healthy --------------
        hstate = {"start_calls": []}

        def hhandler(route):
            req = route.request
            url = req.url
            try:
                posted = req.post_data_json or {}
            except Exception:
                posted = {}
            if "/api/setup/servers/loop" in url and req.method == "GET":
                body = {"ok": True, "loop": None, "pool": [],
                        "health": [{"idx": i, "healthy": True} for i in range(6)]}
            elif "/api/setup/servers/loop/start" in url and req.method == "POST":
                hstate["start_calls"].append(posted)
                body = {"ok": True, "loop": FRUN}
            elif "/api/setup/servers/chain" in url:
                body = dict(CHAIN)
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        hbrowser, hpage, herrors = new_bubble_page(hhandler)
        try:
            hpage.evaluate(bubble_bridge_js())
            hpage.wait_for_timeout(8000)
            ok_h = (not herrors and len(hstate["start_calls"]) == 0)
            print(("ok    " if ok_h else "WRONG ") +
                  f"case h (all healthy: no start) errors={herrors} startCalls={len(hstate['start_calls'])}")
            if not ok_h:
                fails.append("h")
        finally:
            hbrowser.close()

        # ---- (i) denied start: one attempt, no retry, no prompt ----------
        istate, ihandler = auto_handler(None, start_ok=False)
        ibrowser, ipage, ierrors = new_bubble_page(ihandler)
        try:
            ipage.evaluate(bubble_bridge_js())
            ipage.wait_for_timeout(8000)
            ipage.evaluate("() => window.sixPollTick()")
            ipage.wait_for_timeout(1000)
            ipage.evaluate("() => window.sixPollTick()")
            ipage.wait_for_timeout(1000)
            ok_i = (not ierrors and len(istate["start_calls"]) == 1)
            print(("ok    " if ok_i else "WRONG ") +
                  f"case i (denied: one try) errors={ierrors} startCalls={len(istate['start_calls'])}")
            if not ok_i:
                fails.append("i")
        finally:
            ibrowser.close()

        # ---- (j) no auto-start without a bridge ---------------------------
        jstate = {"start_calls": []}

        def jhandler(route):
            req = route.request
            url = req.url
            try:
                posted = req.post_data_json or {}
            except Exception:
                posted = {}
            if "/api/setup/servers/loop" in url and req.method == "GET":
                body = {"ok": True, "loop": None, "pool": [], "health": FHEALTH}
            elif "/api/setup/servers/loop/start" in url and req.method == "POST":
                jstate["start_calls"].append(posted)
                body = {"ok": True, "loop": FRUN}
            elif "/api/setup/servers/chain" in url:
                body = dict(CHAIN)
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        jbrowser, jpage, jerrors = new_bubble_page(jhandler)
        try:
            # Do NOT stub the bridge. The watcher never finds one, the
            # poller never starts, and no loop/start is ever called.
            jpage.wait_for_timeout(8000)
            started = jpage.evaluate("() => sixBgStarted")
            ok_j = (not jerrors and len(jstate["start_calls"]) == 0 and started is False)
            print(("ok    " if ok_j else "WRONG ") +
                  f"case j (no bridge: no start) errors={jerrors} startCalls={len(jstate['start_calls'])} sixBgStarted={started}")
            if not ok_j:
                fails.append("j")
        finally:
            jbrowser.close()

    srv.shutdown()
    if fails:
        print(f"FAIL: cases {fails}")
        return 1
    print("sixcardtest: 12/12 PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
