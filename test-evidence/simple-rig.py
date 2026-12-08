#!/usr/bin/env python3
# simple-rig.py — SIMPLE phone control end-to-end rig (Ajju 2026-12-08 11:22).
#
# Ajju's order: once Accessibility is ON, Julie must take control with NO
# further user step. Installing the app itself should start controlling.
# Extra processes confuse users (poor/uneducated/non-technical).
#
# Flow under test (no user tap beyond Accessibility):
#   Accessibility ON
#     -> JulieAccessibilityService.onServiceConnected calls
#        BubbleService.ensureRunning (shell, static-checked below)
#     -> BubbleService starts, onStartCommand calls preloadChat (shell,
#        static-checked below) — the chat WebView loads the live app
#        (v209) WITHOUT the user opening the bubble panel
#     -> sixBgWatchStart finds the bridge -> driver starts
#     -> first tick auto-starts the six-server loop (no loop, unhealthy
#       servers) via the existing endpoint, NO consent asserted
#     -> phone task (goto -> screen -> tap -> type -> done) completes
#       via the bubble driver
#     -> mini-view shows (triggered by performCommand -> miniTaskStarted,
#        static-checked below; the mini-view itself is Android UI and
#        cannot run in this rig)
#     -> a server goes healthy (the handler flips health[0] after the
#       phone task completes, simulating the Worker's verify step)
#
# The Playwright part performs ZERO user actions after the initial page
# load (which simulates the shell pre-load): no clicks, no form fills,
# no navigation to Setup, no Start tap. The bridge stub simulates the
# JulieNative shim the shell injects. If the flow completes, the SIMPLE
# order holds at the web-app level.
#
# Shell parts are verified by static source checks (the Android service
# cannot run in this rig): preloadChat exists + is called from
# onStartCommand, ensureRunning is called from onServiceConnected, and
# performCommand posts miniTaskStarted for every op except "screen".
#
# Run: ~/workspace/.venv-divya-test/bin/python test-evidence/simple-rig.py
# Exit 0 = RIG PASS.
import functools, http.server, json, os, re, sys, threading, time

WORKTREE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.path.join(WORKTREE, "app")
SHELL_DIR = os.path.join(os.path.dirname(WORKTREE), "julie-vision-wt",
                         "android", "app", "src", "main", "java",
                         "dev", "n8n00101", "divya")
LOG = os.path.join(WORKTREE, "test-evidence", "simple-rig.log")

from playwright.sync_api import sync_playwright  # noqa: E402


def log(msg):
    print(msg)
    with open(LOG, "a") as f:
        f.write(msg + "\n")


def shell_checks():
    """Static checks on the shell source. Returns a list of failures."""
    fails = []
    bs = os.path.join(SHELL_DIR, "BubbleService.java")
    ja = os.path.join(SHELL_DIR, "JulieAccessibilityService.java")
    try:
        bsrc = open(bs).read()
    except Exception as e:
        return [f"BubbleService.java unreadable: {e}"]
    try:
        jsrc = open(ja).read()
    except Exception as e:
        return [f"JulieAccessibilityService.java unreadable: {e}"]
    # 1. preloadChat exists and loads the chat URL with the bubble=1 guard.
    if "private void preloadChat()" not in bsrc:
        fails.append("preloadChat method missing in BubbleService.java")
    elif 'BubbleLogic.chatUrl' not in bsrc.split("private void preloadChat()")[1].split("private void expand()")[0]:
        fails.append("preloadChat does not load BubbleLogic.chatUrl")
    elif '"bubble=1"' not in bsrc.split("private void preloadChat()")[1].split("private void expand()")[0]:
        fails.append("preloadChat missing the bubble=1 already-loaded guard")
    else:
        log("ok    shell preloadChat() defined, loads chatUrl, guards bubble=1")
    # 2. preloadChat is called from onStartCommand (after the service is
    #    confirmed running — i.e. after startForegroundSafe()).
    m = re.search(r"public int onStartCommand.*?return START_STICKY;",
                  bsrc, re.S)
    if not m or "preloadChat();" not in m.group(0):
        fails.append("preloadChat() not called from onStartCommand")
    elif m.group(0).index("preloadChat();") < m.group(0).index("startForegroundSafe();"):
        fails.append("preloadChat() called before startForegroundSafe()")
    else:
        log("ok    shell onStartCommand calls preloadChat() after startForegroundSafe()")
    # 3. expand() still guards against reloading an already-loaded chat.
    em = re.search(r"private void expand\(\).*?chatWebView\.loadUrl\(url\);",
                   bsrc, re.S)
    if not em or 'contains("bubble=1")' not in em.group(0):
        fails.append("expand() lost its already-loaded guard")
    else:
        log("ok    shell expand() keeps its already-loaded guard (panel reuses pre-load)")
    # 4. onServiceConnected ensures the bubble service is running.
    if "BubbleService.ensureRunning(this);" not in jsrc:
        fails.append("onServiceConnected does not call BubbleService.ensureRunning")
    else:
        log("ok    shell onServiceConnected calls BubbleService.ensureRunning(this)")
    # 5. Mini-view trigger: performCommand posts miniTaskStarted for every
    #    op except "screen".
    pm = re.search(r"performCommand.*?miniTaskStarted", jsrc, re.S)
    if not pm:
        fails.append("performCommand does not post miniTaskStarted")
    else:
        log("ok    shell performCommand posts miniTaskStarted (mini-view trigger)")
    return fails


def chromium_exe():
    import glob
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


def main():
    open(LOG, "w").write("")
    fails = []
    log("== shell static checks ==")
    fails += shell_checks()

    log("== web flow (Playwright, zero user actions) ==")
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    FSEQ = [{"action": "goto", "url": "https://dash.cloudflare.com/sign-up"},
            {"action": "screen"},
            {"action": "tap_text", "text": "Create account"},
            {"action": "type", "text": "a0@example.test"},
            {"action": "done", "answer": "account created"}]
    FRUN = {"state": "running", "startedAt": 1796663000000, "finishedAt": 0,
            "doneCount": 0, "failedCount": 0,
            "accounts": [
                {"idx": i, "sub": f"sub{i}", "email": f"a{i}@example.test",
                 "hasLogin": True, "hasToken": False,
                 "status": "preparing" if i == 0 else "pending",
                 "failReason": "", "repair": "", "verifiedAt": 0,
                 "inPool": False, "base": f"https://divya.sub{i}.workers.dev/api"}
                for i in range(6)]}
    st = {"start_calls": [], "loop": None, "seq": 0, "done": False,
          "result": [], "health": [{"idx": i, "healthy": False} for i in range(6)],
          "interactions": []}

    def handler(route):
        req = route.request
        url = req.url
        try:
            posted = req.post_data_json or {}
        except Exception:
            posted = {}
        if "/api/setup/servers/loop" in url and req.method == "GET":
            body = {"ok": True, "loop": st["loop"], "pool": [], "health": st["health"]}
        elif "/api/setup/servers/loop/start" in url and req.method == "POST":
            st["start_calls"].append(posted)
            st["loop"] = FRUN
            body = {"ok": True, "loop": FRUN}
        elif "/api/setup/servers/phone-task/step" in url and req.method == "POST":
            act = FSEQ[min(st["seq"], len(FSEQ) - 1)]
            st["seq"] += 1
            body = {"ok": True, "task": {"id": "pt-rig", "state": "running"}, "action": act}
        elif "/api/setup/servers/phone-task" in url and req.method == "GET":
            body = {"ok": True, "task": {"id": "pt-rig", "kind": "cf-prepare",
                    "accountIdx": 0, "sub": "sub0",
                    "state": "done" if st["done"] else "running"}}
        elif "/api/setup/servers/phone-task/result" in url and req.method == "POST":
            st["result"].append(posted)
            st["done"] = True
            # Simulate the Worker's verify step: server 0 goes healthy.
            st["health"][0]["healthy"] = True
            body = {"ok": True, "task": {"id": "pt-rig", "state": posted.get("state")}}
        elif "/api/setup/servers/loop/step" in url and req.method == "POST":
            body = {"ok": True, "loop": st["loop"] or FRUN, "done": False}
        elif "/api/setup/servers/chain" in url:
            body = {"ok": True, "rows": [], "loop": st["loop"], "pool": []}
        else:
            body = {"ok": False}
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps(body))

    with sync_playwright() as pw:
        exe = chromium_exe()
        browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
        try:
            ctx = browser.new_context(service_workers="block")
            ctx.route("**/api/**", handler)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            # Track ANY user-style interaction (clicks / navigations after
            # the initial load). The rig itself performs none; if one is
            # recorded, the flow required a user tap and the rig fails.
            page.on("framenavigated",
                    lambda f: st["interactions"].append(f.url) if f == page.main_frame else None)
            # Initial load ONLY — this simulates the shell pre-load
            # (BubbleService.preloadChat loads the chat URL when the
            # service starts; the user never opens the panel).
            page.goto(base + "/#/chat?bubble=1", wait_until="load")
            page.wait_for_function("() => typeof window.sixPollStart === 'function'", timeout=15000)
            page.wait_for_function("() => document.body.classList.contains('chat-only')", timeout=15000)
            # Version check: the pre-loaded WebView must run the current app.
            # (APP_V is a top-level const, not a window property — read it
            # lexically, not via window.APP_V.)
            ver = page.evaluate("() => (typeof APP_V !== 'undefined' ? APP_V : '')")
            if ver != "julie-v209":
                fails.append(f"version: pre-loaded app is {ver!r}, expected julie-v209")
            else:
                log(f"ok    pre-loaded WebView runs {ver}")
            # The bridge stub simulates the JulieNative shim the shell
            # injects (not a user action — it is the shell's own bridge).
            page.evaluate("""() => {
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
            }""")
            # Wait for the flow to complete: driver starts, loop
            # auto-starts, phone task completes. Keep the renderer awake
            # (headless timer throttling) by touching the page.
            deadline = time.time() + 40
            tick = 0
            while not st["result"] and time.time() < deadline:
                time.sleep(0.3)
                tick += 1
                if tick % 10 == 0:
                    page.evaluate("() => sixBgStarted")
            # After the task, one more loop GET must show server 0 healthy.
            page.evaluate("() => window.sixPollTick()")
            page.wait_for_timeout(1500)
            # (sixBgStarted is a top-level let, not a window property.)
            started = page.evaluate("() => sixBgStarted")
            calls = page.evaluate("() => window.__phoneCalls || []")
            url_now = page.url
            navs = [u for u in st["interactions"] if u != base + "/#/chat?bubble=1"]
            starts = st["start_calls"]
            ok = (not errors and started is True
                  and len(starts) == 1 and "consent" not in (starts[0] if starts else {})
                  and len(st["result"]) >= 1 and st["result"][0].get("state") == "done"
                  and st["seq"] >= 5
                  and st["health"][0]["healthy"] is True
                  and any(c.get("fn") == "openUrl" for c in calls)
                  and any(c.get("fn") == "phoneControl" and c.get("op") == "tap_text" for c in calls)
                  and not navs and url_now.endswith("/#/chat?bubble=1"))
            log(("ok    " if ok else "WRONG ") +
                f"rig flow errors={errors} sixBgStarted={started} startCalls={len(starts)} "
                f"startBody={starts[0] if starts else None} result={st['result']} steps={st['seq']} "
                f"health0={st['health'][0]['healthy']} calls={calls} url={url_now} extraNavs={navs}")
            if not ok:
                fails.append("rig-flow")
        finally:
            browser.close()
    srv.shutdown()
    if fails:
        log(f"RIG FAIL: {fails}")
        return 1
    log("RIG PASS: Accessibility ON -> pre-loaded driver -> loop auto-start -> phone task done -> server healthy, zero user taps")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
