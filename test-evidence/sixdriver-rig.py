#!/usr/bin/env python3
# sixdriver-rig.py — rig proof for the M73 background-resilient driver (julie-v208).
#
# Simulates the real failure: the main app starts the six-card phone task,
# the first brain action (goto) opens Chrome, and the main WebView's JS
# freezes (Chrome in foreground). The bubble's chatWebView (foreground
# BubbleService) must take over and complete the phone task.
#
# Simulation: the main page is CLOSED after its goto — its JS stops
# entirely, which is the strongest form of the freeze (a hidden headless
# page would keep its timers running, so hiding alone would not freeze
# it). The bubble page is already open (foreground) with its own bridge.
# The main driver's 45s lock claim must expire before the bubble can
# claim, so the rig waits up to 90s. Dummy values only.
#
# Run: ~/workspace/.venv-divya-test/bin/python test-evidence/sixdriver-rig.py [appDir]
# Exit 0 = bubble completed the task after the main page froze.
import functools, http.server, json, os, sys, threading, time

APP_DIR = os.path.abspath(sys.argv[-1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__)) + "/../app")
APP_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))

from playwright.sync_api import sync_playwright  # noqa: E402
import glob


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


CHAIN = {"ok": True, "rows": [], "loop": None, "pool": []}
SEQ = [{"action": "goto", "url": "https://dash.cloudflare.com/sign-up"},
       {"action": "screen"},
       {"action": "tap_text", "text": "Create account"},
       {"action": "done", "answer": "account created"}]


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    st = {"step_bodies": [], "result": [], "seq": 0, "done": False,
          "lock": {"driver": "", "at": 0}}
    log = []

    def note(m):
        log.append(f"{time.strftime('%H:%M:%S')} {m}")
        print(log[-1])

    def handler(route):
        req = route.request
        url = req.url
        try:
            posted = req.post_data_json or {}
        except Exception:
            posted = {}
        if "/api/setup/servers/loop" in url and req.method == "GET":
            if st["done"]:
                body = {"ok": True, "loop": {"state": "done", "accounts": []}, "pool": [], "health": []}
            else:
                body = {"ok": True, "loop": {"state": "running", "accounts": [
                    {"idx": 0, "sub": "sub0", "email": "a0@example.test", "hasLogin": True,
                     "hasToken": False, "status": "preparing", "failReason": "", "repair": "",
                     "verifiedAt": 0, "inPool": False, "base": "https://divya.sub0.workers.dev/api"}]}, "pool": [], "health": []}
        elif "/api/setup/servers/phone-task/step" in url and req.method == "POST":
            st["step_bodies"].append(posted)
            drv = str(posted.get("driver") or "")
            now = time.time()
            lk = st["lock"]
            if lk["driver"] and lk["driver"] != drv and (now - lk["at"]) < 45:
                note(f"step: driver {drv} -> busy (held by {lk['driver']})")
                body = {"ok": True, "busy": True, "task": {"id": "pt-rig", "state": "running"}}
            else:
                lk["driver"] = drv
                lk["at"] = now
                act = SEQ[min(st["seq"], len(SEQ) - 1)]
                st["seq"] += 1
                note(f"step: driver {drv} claims, action={act['action']}")
                body = {"ok": True, "task": {"id": "pt-rig", "state": "running"}, "action": act}
        elif "/api/setup/servers/phone-task" in url and req.method == "GET":
            body = {"ok": True, "task": {"id": "pt-rig", "kind": "cf-prepare",
                    "accountIdx": 0, "sub": "sub0",
                    "state": "done" if st["done"] else "running"}}
        elif "/api/setup/servers/phone-task/result" in url and req.method == "POST":
            st["result"].append(posted)
            st["done"] = True
            note(f"result: {posted.get('state')} (driver lock was {st['lock']['driver']})")
            body = {"ok": True, "task": {"id": "pt-rig", "state": posted.get("state")}}
        elif "/api/setup/servers/loop/step" in url and req.method == "POST":
            body = {"ok": True, "loop": {"state": "running", "accounts": []}, "done": False}
        elif "/api/setup/servers/chain" in url:
            body = dict(CHAIN)
        else:
            body = {"ok": False}
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps(body))

    bridge_js = """(isBubble) => {
        if (isBubble) window.__juliePhoneBridge = true;
        window.__phoneCalls = [];
        window.Capacitor = { Plugins: { DivyaPlugin: {
            openUrl: async (a) => { window.__phoneCalls.push({fn: 'openUrl', url: a && a.url}); return {opened: true, target: 'browser'}; },
            phoneControl: async (opts) => {
                window.__phoneCalls.push({fn: 'phoneControl', op: opts && opts.op, text: opts && opts.text});
                if (opts && opts.op === 'screen') return {ok: true, text: 'Cloudflare Sign Up page.'};
                return {ok: true, text: ''};
            },
        } } };
    }"""

    exe = chromium_exe()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
        # Bubble page first (foreground service WebView) — but its bridge
        # is NOT stubbed yet: the watcher must not start the bubble
        # poller before the main page has started the task, or the bubble
        # would claim first and there would be no takeover to prove.
        bctx = browser.new_context(service_workers="block")
        bctx.route("**/api/**", handler)
        bpage = bctx.new_page()
        bpage.goto(base + "/#/chat?bubble=1", wait_until="load")
        bpage.wait_for_function("() => typeof window.sixPollStart === 'function'", timeout=15000)
        note("bubble page open (foreground), bridge NOT stubbed yet")
        # Main page (Setup), bridge stubbed, starts the task.
        mctx = browser.new_context(service_workers="block")
        mctx.route("**/api/**", handler)
        mpage = mctx.new_page()
        mpage.goto(base + "/#/setup", wait_until="load")
        mpage.wait_for_function("() => typeof window.sixPollStart === 'function'", timeout=15000)
        mpage.evaluate(bridge_js, False)
        mpage.evaluate("() => window.sixPollTick()")
        note("main page open, bridge stubbed, tick forced (starts the task)")
        # Wait until the main page has executed the goto (Chrome opens).
        deadline = time.time() + 20
        while time.time() < deadline:
            mcalls = mpage.evaluate("() => window.__phoneCalls || []")
            if any(c.get("fn") == "openUrl" for c in mcalls):
                break
            time.sleep(0.3)
        mcalls = mpage.evaluate("() => window.__phoneCalls || []")
        note(f"main executed goto (Chrome opens): {mcalls}")
        assert any(c.get("fn") == "openUrl" for c in mcalls), "main never executed goto"
        # FREEZE: close the main page — its JS stops entirely, exactly
        # like the main WebView freezing when Chrome comes to foreground.
        mpage.close()
        note("main page CLOSED (simulated WebView freeze after Chrome opened)")
        # NOW stub the bubble bridge: the watcher picks it up, the
        # poller starts, and the bubble must take over the task.
        bpage.evaluate(bridge_js, True)
        note("bubble bridge stubbed — watcher starts the bubble poller")
        # Bubble must take over: its poller ticks every 30s; force ticks
        # every 5s so it retries the claim until the 45s lock expires.
        deadline = time.time() + 90
        while not st["result"] and time.time() < deadline:
            try:
                bpage.evaluate("() => window.sixPollTick()")
            except Exception as e:
                note(f"bubble tick error: {e}")
            for _ in range(10):
                if st["result"]:
                    break
                time.sleep(0.5)
                bpage.evaluate("() => sixBgStarted")
        bcalls = bpage.evaluate("() => window.__phoneCalls || []")
        drivers = [s.get("driver", "") for s in st["step_bodies"]]
        note(f"bubble calls: {bcalls}")
        note(f"drivers seen: {sorted(set(drivers))}")
        ok = (len(st["result"]) >= 1 and st["result"][0].get("state") == "done"
              and any(d.startswith("bubble-") for d in drivers)
              and any(c.get("fn") == "phoneControl" and c.get("op") == "tap_text" for c in bcalls))
        print(("RIG PASS: bubble completed the phone task after the main page froze"
               if ok else "RIG FAIL: bubble did not complete the task"))
        browser.close()
    srv.shutdown()
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sixdriver-rig.log"), "w") as f:
        f.write("\n".join(log) + "\n")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
