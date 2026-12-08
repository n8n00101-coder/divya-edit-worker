#!/usr/bin/env python3
# chatphonetasktest.py — chat multi-step phone tasks driven by the bubble driver.
#
# Ajju 2026-12-08 13:29 IST: "insta open chesi random ga oka id search
# chesi chupinchu" — a chat message that is a MULTI-STEP phone task.
# It used to parse as a single one-shot "open" action, so the follow-up
# steps never happened and the task stalled after the app opened (main
# app backgrounds, its WebView freezes). Now it becomes a chat phone
# task, driven step-by-step by the Worker brain and executed by the app
# through the SAME bubble driver loop as the six-card phone tasks
# (runPhoneTask, 45s driver lock).
#
# Also covers the APP CHOOSER RULE (Ajju 2026-12-08 13:29 IST): his
# phone has two Instagrams ("1 insta" and "dual insta"). When a chooser
# appears, Julie must pick the MAIN app herself — never ask the user.
# The driver surfaces the chooser state in the snapshot (sixDetectChooser)
# so the brain's chooser rule fires.
#
# Proof: real Chromium (Playwright) loads the shipped app as a bubble
# chatWebView (CHAT_ONLY, stubbed bridge), serves canned /api responses,
# and asserts on the real driver behaviour. Dummy values only.
#
# Cases:
#   (k) chat phone task driven by the bubble driver: open_app (Instagram)
#       -> screen -> tap_text (Search) -> type (randomid) -> done. The
#       driver id must be bubble-*, the task completes, no JS errors.
#   (l) chooser: after open_app the screen shows a chooser ("Open with",
#       two Instagrams, "Just once"/"Always"). The step snapshot must
#       carry chooser {isChooser: true, options: [...]}, and the driver
#       must tap the MAIN app (first option) and continue to done.
#   (m) sixDetectChooser unit checks via the live page.
#
# Negative control: run with --neg against a pre-fix app dir (e.g. an
# origin/main checkout): runPhoneTask has no "phone-task" base and
# sixDetectChooser is undefined. That run must PASS (feature correctly
# absent).
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/chatphonetasktest.py [appDir]
#       ~/workspace/.venv-divya-test/bin/python app/chatphonetasktest.py --neg [appDir]
#       Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading, time

APP_DIR = os.path.abspath(sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].startswith("--") else os.path.dirname(os.path.abspath(__file__)))
NEG = "--neg" in sys.argv

from playwright.sync_api import sync_playwright  # noqa: E402

GOAL = "insta open chesi random ga oka id search chesi chupinchu"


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


def bubble_bridge_js(screen_text):
    return """(txt) => {
        window.__juliePhoneBridge = true;
        window.__phoneCalls = [];
        window.__screenText = txt;
        window.Capacitor = { Plugins: { DivyaPlugin: {
            openUrl: async (a) => { window.__phoneCalls.push({fn: 'openUrl', url: a && a.url}); return {opened: true, target: 'browser'}; },
            phoneControl: async (opts) => {
                window.__phoneCalls.push({fn: 'phoneControl', op: opts && opts.op, text: opts && opts.text, owner: opts && opts.owner, priority: opts && opts.priority});
                if (opts && (opts.op === 'screen' || opts.op === 'mini_screen' || opts.op === 'mini_open' || opts.op === 'mini_tap' || opts.op === 'mini_type')) return {ok: true, text: window.__screenText, package: 'com.instagram.android', app: 'Instagram'};
                return {ok: true, text: ''};
            },
        } } };
    }""" , screen_text


def new_bubble_page(pw, base, handler):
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
                page.goto(base + "/#/chat?bubble=1", wait_until="load")
                page.wait_for_timeout(1500)
                has_det = page.evaluate("() => typeof window.sixDetectChooser")
                # runPhoneTask must NOT accept a chat base on pre-fix code:
                # its source has no "phone-task" endpoint string.
                src = page.evaluate("() => window.runPhoneTask ? window.runPhoneTask.toString() : ''")
                ok = has_det == "undefined" and '"phone-task"' not in src
                print(("ok    " if ok else "WRONG ") +
                      f"neg (pre-fix app) sixDetectChooser={has_det} "
                      f"phoneTaskBase={'present' if '\"phone-task\"' in src else 'absent'}")
                if not ok:
                    fails.append("neg")
            finally:
                browser.close()
            srv.shutdown()
            print("chatphonetasktest-neg: " + ("1/1 PASS" if not fails else f"FAIL {fails}"))
            return 1 if fails else 0

        # ---- (k) chat phone task driven by the bubble driver -----------
        kstate = {"step_bodies": [], "result": [], "seq": 0, "loop_calls": 0}
        KSEQ = [{"action": "open_app", "text": "Instagram"},
                {"action": "screen"},
                {"action": "tap_text", "text": "Search"},
                {"action": "type", "text": "randomid"},
                {"action": "done", "answer": "Instagram lo @randomid kanipinchindhi"}]

        def khandler(route):
            req = route.request
            url = req.url
            try:
                posted = req.post_data_json or {}
            except Exception:
                posted = {}
            if "/api/setup/servers/loop" in url and req.method == "GET":
                kstate["loop_calls"] += 1
                # Six-card loop is done + all healthy: the six-card path
                # is idle, so ONLY the chat task must drive.
                body = {"ok": True, "loop": {"state": "done", "accounts": []}, "pool": [], "health": [{"healthy": True}]}
            elif "/api/phone-task/step" in url and req.method == "POST":
                kstate["step_bodies"].append(posted)
                act = KSEQ[min(kstate["seq"], len(KSEQ) - 1)]
                kstate["seq"] += 1
                body = {"ok": True, "task": {"id": "pt-chat", "state": "running"}, "action": act}
            elif "/api/phone-task" in url and req.method == "GET":
                body = {"ok": True, "task": {"id": "pt-chat", "kind": "chat", "goal": GOAL,
                        "state": "done" if kstate["result"] else "running"}}
            elif "/api/phone-task/result" in url and req.method == "POST":
                kstate["result"].append(posted)
                body = {"ok": True, "task": {"id": "pt-chat", "state": posted.get("state")}}
            elif "/api/setup/servers/loop/step" in url and req.method == "POST":
                body = {"ok": True, "loop": {"state": "done", "accounts": []}, "done": True}
            elif "/api/setup/servers/chain" in url:
                body = {"ok": True, "rows": [], "loop": None, "pool": []}
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        kbrowser, kpage, kerrors = new_bubble_page(pw, base, khandler)
        try:
            js, txt = bubble_bridge_js("Instagram home feed. Search button. Reels tab.")
            kpage.evaluate(js, txt)
            deadline = time.time() + 30
            tick = 0
            while not kstate["result"] and time.time() < deadline:
                time.sleep(0.3)
                tick += 1
                if tick % 10 == 0:
                    kpage.evaluate("() => sixBgStarted")
            calls = kpage.evaluate("() => window.__phoneCalls || []")
            drivers = [s.get("driver", "") for s in kstate["step_bodies"]]
            ops = [c.get("op") for c in calls if c.get("fn") == "phoneControl"]
            ok = (not kerrors and len(kstate["result"]) >= 1
                  and kstate["result"][0].get("state") == "done"
                  and drivers and all(d.startswith("bubble-") for d in drivers if d)
                  and any(c.get("op") == "mini_open" and "instagram.com" in (c.get("text") or "") for c in calls)
                  and "open_app" not in ops and "mini_tap" in ops and "mini_type" in ops
                  and any(c.get("op") == "mini_type" and "randomid" in (c.get("text") or "") for c in calls)
                  and "task_lease" in ops and "task_done" in ops
                  and any(c.get("op") == "task_lease" and "com.instagram.android" in (c.get("text") or "") for c in calls)
                  and all(c.get("priority") == 80 for c in calls if c.get("fn") == "phoneControl"))
            print(("ok    " if ok else "WRONG ") +
                  f"case k (chat driver) errors={kerrors} result={kstate['result']} "
                  f"drivers={drivers} ops={ops}")
            if not ok:
                fails.append("k")
        finally:
            kbrowser.close()

        # ---- (l) chooser surfaced + main app tapped --------------------
        lstate = {"step_bodies": [], "result": [], "seq": 0}
        LSEQ = [{"action": "open_app", "text": "Instagram"},
                {"action": "screen"},
                {"action": "tap_text", "text": "Instagram"},
                {"action": "done", "answer": "Instagram open chesa"}]

        def lhandler(route):
            req = route.request
            url = req.url
            try:
                posted = req.post_data_json or {}
            except Exception:
                posted = {}
            if "/api/setup/servers/loop" in url and req.method == "GET":
                body = {"ok": True, "loop": {"state": "done", "accounts": []}, "pool": [], "health": [{"healthy": True}]}
            elif "/api/phone-task/step" in url and req.method == "POST":
                lstate["step_bodies"].append(posted)
                act = LSEQ[min(lstate["seq"], len(LSEQ) - 1)]
                lstate["seq"] += 1
                body = {"ok": True, "task": {"id": "pt-chat-chooser", "state": "running"}, "action": act}
            elif "/api/phone-task" in url and req.method == "GET":
                body = {"ok": True, "task": {"id": "pt-chat-chooser", "kind": "chat", "goal": GOAL,
                        "state": "done" if lstate["result"] else "running"}}
            elif "/api/phone-task/result" in url and req.method == "POST":
                lstate["result"].append(posted)
                body = {"ok": True, "task": {"id": "pt-chat-chooser", "state": posted.get("state")}}
            elif "/api/setup/servers/loop/step" in url and req.method == "POST":
                body = {"ok": True, "loop": {"state": "done", "accounts": []}, "done": True}
            elif "/api/setup/servers/chain" in url:
                body = {"ok": True, "rows": [], "loop": None, "pool": []}
            else:
                body = {"ok": False}
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps(body))

        lbrowser, lpage, lerrors = new_bubble_page(pw, base, lhandler)
        try:
            # After open_app the screen IS the chooser: two Instagrams.
            js, txt = bubble_bridge_js("Open with\nInstagram\nInstagram\nJust once\nAlways")
            lpage.evaluate(js, txt)
            deadline = time.time() + 30
            tick = 0
            while not lstate["result"] and time.time() < deadline:
                time.sleep(0.3)
                tick += 1
                if tick % 10 == 0:
                    lpage.evaluate("() => sixBgStarted")
            calls = lpage.evaluate("() => window.__phoneCalls || []")
            # The snapshot sent to the step endpoint AFTER the chooser
            # screen must carry the chooser state (not a generic screen).
            chooser_snaps = [s.get("snapshot", {}).get("chooser") for s in lstate["step_bodies"]]
            chooser_ok = any(c and c.get("isChooser") is True and len(c.get("options", [])) >= 2 for c in chooser_snaps)
            tapped_main = any(c.get("op") == "mini_tap" and "Instagram" in (c.get("text") or "") for c in calls)
            ok = (not lerrors and len(lstate["result"]) >= 1
                  and lstate["result"][0].get("state") == "done"
                  and chooser_ok and tapped_main)
            print(("ok    " if ok else "WRONG ") +
                  f"case l (chooser) errors={lerrors} result={lstate['result']} "
                  f"chooserSnaps={chooser_snaps} tappedMain={tapped_main}")
            if not ok:
                fails.append("l")
        finally:
            lbrowser.close()

        # ---- (m) sixDetectChooser unit checks --------------------------
        mbrowser, mpage, merrors = new_bubble_page(pw, base, khandler)
        try:
            mpage.evaluate("() => { window.__juliePhoneBridge = true; }")
            r1 = mpage.evaluate("() => window.sixDetectChooser('Open with\\nInstagram\\nInstagram\\nJust once\\nAlways')")
            r2 = mpage.evaluate("() => window.sixDetectChooser('Instagram home feed. Search button.')")
            r3 = mpage.evaluate("() => window.sixDetectChooser('Choose an app\\nChrome\\nFirefox')")
            r4 = mpage.evaluate("() => window.phoneTargetsForGoal('open crome', false)")
            r5 = mpage.evaluate("() => window.phoneForegroundAllowed(['com.instagram.android'], 'com.whatsapp')")
            ok = (r1 and r1.get("isChooser") is True and r1.get("options") == ["Instagram", "Instagram"]
                  and r2 is None
                  and r3 and r3.get("isChooser") is True and r3.get("options") == ["Chrome", "Firefox"]
                  and r4 == ["com.android.chrome"] and r5 is False)
            print(("ok    " if ok else "WRONG ") +
                  f"case m (sixDetectChooser) chooser={r1} plain={r2} chooseApp={r3}")
            if not ok:
                fails.append("m")
        finally:
            mbrowser.close()

    srv.shutdown()
    print("chatphonetasktest: " + ("3/3 PASS" if not fails else f"FAIL {fails}"))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
