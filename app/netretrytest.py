#!/usr/bin/env python3
# netretrytest.py — smart retry + offline queue + banner probe (v204).
#
# The problem (Ajju, 2026-12-07 20:51 IST, screenshot): on his phone the
# app frequently cannot reach *.workers.dev — his ISP blocks/fails the
# domain intermittently — while the server is UP (verified from the VM
# the same evening: primary /health 200, /api/health-state 200, app root
# 200, blind backup /health 200). Each failed send answered with a dead
# "Network problem. Try again." and the banner's "Try again" did a
# cached probe (or nothing visible at all).
#
# The fix (julie-v204), app only:
#   (0) ROOT CAUSE found while reading the code: v183 added ...tabFields
#       to assist() but never defined it — EVERY chat send threw
#       ReferenceError before ANY network call, and send()'s catch
#       showed it as "Network problem. Try again." (verified in the
#       LIVE v203 app.js too). The Worker reads body.tabId/body.tabTs
#       (v183 cross-tab job ownership); v204 defines tabFieldsObj()
#       from the active tab. Without this fix the retry/queue below
#       could never engage — the send died before the network.
#   (a) apiFetch retries a NETWORK failure with backoff — 3 tries over
#       ~10s — before any error reaches the UI.
#   (b) a chat send that still fails with a network error is QUEUED
#       (persisted in localStorage, "Sending…" tag on the bubble, never
#       a dead error) and auto-sends when the server is reachable again.
#   (c) the banner's "Try again" runs a REAL forced reachability probe
#       (no 60s cached answer) with a "Checking…" state, and a Private
#       DNS button shows the exact steps in the banner.
#   (d) server-side failures (HTTP 500 / quota-dead) are NEVER retried
#       and NEVER queued — the v156 quota guard stands.
#
# Proof: real Chromium (Playwright) loads the shipped app, serves canned
# /api responses (aborted routes = the ISP block), and asserts on the
# real DOM + localStorage + the canned call counts. No real user data;
# dummy values only.
#
# Cases:
#   (a) flaky assist (first 4 fetches abort, then ok) -> the send
#       recovers on retry 3: bot reply appears, exactly 5 assist
#       fetches (2+2+1), no error bubble, no "Sending…" tag.
#   (b) all /api down -> the send queues: "Sending…" tag on the user
#       bubble, no error bubble, composer empty, dv_offlineQueue holds
#       the message; after a reload the queued bubble re-renders with
#       the tag and the queue survives; after the server comes back
#       (and the 20s flush cooldown passes) a forced probe flushes it:
#       bot reply appears, tag gone, queue empty, "Queued message
#       sent" toast shown.
#   (c) banner: while down, "Try again" runs a real probe (the
#       /health-state fetch count rises — no cached answer); after the
#       server comes back, "Try again" hides the banner and toasts
#       "Back online ✓"; the Private DNS button (v223: Julie sets DNS
#       herself) in a plain browser says the new app update is needed
#       — never manual typing steps — and does not navigate away.
#   (d) HTTP 500 assist -> NO retry (exactly 2 assist fetches, one
#       pool pass), NOT queued (queue stays empty), composer gets the
#       text back and a server-error bubble shows (old behaviour kept).
#   (e) assist() itself works: a direct call returns the canned reply
#       (no ReferenceError) and sends tabId/tabTs from the active tab.
#
# Negative control: run with --negative against a PRE-FIX app dir —
# (a) must show the dead "Network problem" with ZERO assist fetches
# (the pre-fix send dies on the tabFields ReferenceError before the
# network), (b) must restore the composer + show the error with an
# empty queue, (c) must NOT increase the probe fetch count on
# "Try again" (cached), (e) must throw ReferenceError: tabFields.
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/netretrytest.py [appDir] [--negative]
#       (default appDir: this file's folder). Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading

APP_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__)))
NEGATIVE = "--negative" in sys.argv

from playwright.sync_api import sync_playwright  # noqa: E402

REPLY = "Hello from Julie"
NET_ERR = "Network problem. Try again."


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


def new_page(pw, base, state):
    exe = chromium_exe()
    browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
    ctx = browser.new_context(service_workers="block")
    # A session, so the app enters instead of showing login. The
    # store JSON-parses values, so the token must be JSON-encoded.
    ctx.add_init_script("try { localStorage.setItem('dv_token', '\"test-token\"'); } catch {}")

    def handler(route):
        req = route.request
        url = req.url
        mode = state["mode"]
        # "down" = the ISP block: the whole *.workers.dev domain is
        # unreachable, so EVERY /api request fails (not just health).
        # A canned 200 for any endpoint would let a background poll
        # call netState(true) and hide the banner mid-test.
        if mode == "down":
            return route.abort("failed")
        if "/health-state" in url or url.rstrip("/").endswith("/health"):
            return route.fulfill(status=200, content_type="application/json",
                                 body=json.dumps({"ok": True}))
        if "/assist" in url and req.method == "POST":
            state["assist_calls"] += 1
            try:
                state["assist_bodies"].append(req.post_data_json or {})
            except Exception:
                state["assist_bodies"].append({})
            if mode == "down":
                return route.abort("failed")
            if mode == "flaky":
                if state["assist_aborts"] < state["flaky_abort_n"]:
                    state["assist_aborts"] += 1
                    return route.abort("failed")
                return route.fulfill(status=200, content_type="application/json",
                                     body=json.dumps({"ok": True, "reply": REPLY}))
            if mode == "server500":
                return route.fulfill(status=500, content_type="application/json",
                                     body=json.dumps({"ok": False, "error": "boom"}))
            return route.fulfill(status=200, content_type="application/json",
                                 body=json.dumps({"ok": True, "reply": REPLY}))
        if "/history" in url:
            body = {"ok": True, "messages": []}
        elif "/me" in url:
            body = {"ok": True, "account": {"email": "test@example.com"}}
        elif "/health-state" in url or "/health" in url:
            body = {"ok": True}
        else:
            body = {"ok": False}
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps(body))

    ctx.route("**/api/**", handler)
    # Count real probe fetches (/health-state) separately: the route
    # handler above serves them, so count them there too.
    page = ctx.new_page()
    page.goto(base + "/#/chat", wait_until="load")
    page.wait_for_function("() => typeof window.send === 'function'", timeout=15000)
    page.wait_for_function("() => !document.querySelector('#main').hidden", timeout=15000)
    return browser, page


def chat_state(page):
    return page.evaluate("""() => {
      const q = s => document.querySelector(s);
      const qa = s => [...document.querySelectorAll(s)];
      const msgs = qa('#msgs .msg').map(e => e.textContent || '');
      let queue = [];
      try { queue = JSON.parse(localStorage.getItem('dv_offlineQueue') || '[]'); } catch {}
      return {
        userBubbles: qa('#msgs .msg.me').map(e => (e.querySelector('.msg-text') || {}).textContent || ''),
        sendTags: qa('#msgs .msg.me .send-state').map(e => e.textContent || ''),
        queuedCount: qa('#msgs .msg.me.queued').length,
        sysErr: msgs.some(m => m.includes('Network problem')),
        serverErr: msgs.some(m => m.includes('server') && m.includes('problem')),
        botReply: msgs.some(m => m.includes('Hello from Julie')),
        composer: (q('#input') || {}).value || '',
        queue: queue.map(x => x.text || ''),
        bannerHidden: (q('#netBanner') || {}).hidden !== false && (q('#netBanner2') || {}).hidden !== false,
        bannerShown: (q('#netBanner') || {}).hidden === false || (q('#netBanner2') || {}).hidden === false,
        dnsBtnVisible: qa('[data-dns]').some(b => !b.hidden),
        dnsStepsVisible: qa('.nb-dns').some(b => !b.hidden),
        dnsStepsText: (qa('.nb-dns').find(b => !b.hidden) || {}).textContent || '',
        toast: (q('#toast') || {}).textContent || '',
        href: location.href,
        alive: typeof window.send === 'function',
      };
    }""")


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    fails = []
    with sync_playwright() as pw:
        # ---------- case (a): flaky assist recovers on retry ----------
        state = {"mode": "flaky", "assist_calls": 0, "assist_bodies": [], "assist_aborts": 0, "flaky_abort_n": 4}
        browser, page = new_page(pw, base, state)
        try:
            page.evaluate("() => { send('retry test please'); return true; }")
            page.wait_for_function("() => [...document.querySelectorAll('#msgs .msg')].some(e => { const x = e.textContent || ''; return x.includes('Hello from Julie') || x.includes('Network problem'); })", timeout=25000)
            page.wait_for_timeout(500)
            st = chat_state(page)
            if NEGATIVE:
                # pre-fix: the send dies on the tabFields ReferenceError
                # before ANY api call — zero assist fetches.
                ok = (not st["botReply"] and st["sysErr"] and state["assist_calls"] == 0)
            else:
                ok = (st["botReply"] and not st["sysErr"] and state["assist_calls"] == 5
                      and st["sendTags"] == [] and st["queue"] == []
                      and st["userBubbles"].count("retry test please") == 1)
            print(("ok    " if ok else "WRONG ") +
                  f"case a (flaky retry) botReply={st['botReply']} sysErr={st['sysErr']} "
                  f"assist_calls={state['assist_calls']} sendTags={st['sendTags']} queue={st['queue']} "
                  f"userBubbles={st['userBubbles']}")
            if not ok:
                fails.append("a")
        finally:
            browser.close()

        # ---------- case (b): offline queue, reload, flush ----------
        state = {"mode": "down", "assist_calls": 0, "assist_bodies": [], "assist_aborts": 0, "flaky_abort_n": 0}
        browser, page = new_page(pw, base, state)
        try:
            page.evaluate("() => { send('queue me please'); return true; }")
            page.wait_for_function("() => document.querySelector('#msgs .msg.me .send-state') || [...document.querySelectorAll('#msgs .msg.sys')].some(e => (e.textContent || '').includes('Network problem'))", timeout=20000)
            page.wait_for_timeout(500)
            st = chat_state(page)
            if NEGATIVE:
                ok = (st["sysErr"] and st["composer"] == "queue me please"
                      and st["queue"] == [] and st["sendTags"] == [])
            else:
                ok = (not st["sysErr"] and st["sendTags"] == ["Sending…"]
                      and st["composer"] == "" and st["queue"] == ["queue me please"]
                      and st["userBubbles"].count("queue me please") == 1)
            print(("ok    " if ok else "WRONG ") +
                  f"case b1 (queue while down) sysErr={st['sysErr']} sendTags={st['sendTags']} "
                  f"composer={st['composer']!r} queue={st['queue']} userBubbles={st['userBubbles']}")
            if not ok:
                fails.append("b1")
            if not NEGATIVE:
                # reload: the queued bubble must come back with its tag,
                # and the queue must survive.
                page.reload(wait_until="load")
                page.wait_for_function("() => typeof window.send === 'function'", timeout=15000)
                page.wait_for_function("() => document.querySelector('#msgs .msg.me .send-state')", timeout=20000)
                page.wait_for_timeout(500)
                st = chat_state(page)
                ok = (st["sendTags"] == ["Sending…"] and st["queue"] == ["queue me please"]
                      and st["userBubbles"].count("queue me please") == 1 and not st["sysErr"])
                print(("ok    " if ok else "WRONG ") +
                      f"case b2 (queue survives reload) sendTags={st['sendTags']} queue={st['queue']} "
                      f"userBubbles={st['userBubbles']} sysErr={st['sysErr']}")
                if not ok:
                    fails.append("b2")
                # server comes back; wait out the 20s flush cooldown, then
                # a forced probe must flush the queue.
                state["mode"] = "up"
                page.wait_for_function("() => Date.now() > (typeof offqCoolUntil !== 'undefined' ? offqCoolUntil : 0)", timeout=40000)
                page.evaluate("() => netCheck(true)")
                page.wait_for_function("() => [...document.querySelectorAll('#msgs .msg')].some(e => (e.textContent || '').includes('Hello from Julie'))", timeout=25000)
                page.wait_for_timeout(500)
                st = chat_state(page)
                ok = (st["botReply"] and st["sendTags"] == [] and st["queue"] == []
                      and "Queued message sent" in st["toast"]
                      and st["userBubbles"].count("queue me please") == 1)
                print(("ok    " if ok else "WRONG ") +
                      f"case b3 (flush on probe) botReply={st['botReply']} sendTags={st['sendTags']} "
                      f"queue={st['queue']} toast={st['toast']!r} userBubbles={st['userBubbles']}")
                if not ok:
                    fails.append("b3")
        finally:
            browser.close()

        # ---------- case (c): banner Try again probes + DNS help ----------
        state = {"mode": "down", "assist_calls": 0, "assist_bodies": [], "assist_aborts": 0, "flaky_abort_n": 0}
        browser, page = new_page(pw, base, state)
        try:
            page.wait_for_function("() => (document.querySelector('#netBanner') || {}).hidden === false || (document.querySelector('#netBanner2') || {}).hidden === false", timeout=20000)
            # count probe fetches by watching /health-state requests
            page.evaluate("""() => {
              window.__probeN = window.__probeN || 0;
              const of = window.fetch.bind(window);
              window.fetch = (...a) => {
                if (String(a[0] || '').includes('/health-state')) window.__probeN++;
                return of(...a);
              };
            }""")
            before = page.evaluate("() => window.__probeN || 0")
            page.evaluate("() => document.querySelector('#netBanner [data-retry]').click()")
            page.wait_for_timeout(2500)
            after = page.evaluate("() => window.__probeN || 0")
            st = chat_state(page)
            if NEGATIVE:
                ok = (after == before and st["bannerShown"])
            else:
                ok = (after > before and st["bannerShown"])
            print(("ok    " if ok else "WRONG ") +
                  f"case c1 (Try again probes) probesBefore={before} probesAfter={after} bannerShown={st['bannerShown']}")
            if not ok:
                fails.append("c1")
            if not NEGATIVE:
                # server back: Try again hides the banner, toasts Back online.
                state["mode"] = "up"
                page.evaluate("() => document.querySelector('#netBanner [data-retry]').click()")
                page.wait_for_function("() => (document.querySelector('#netBanner') || {}).hidden !== false && (document.querySelector('#netBanner2') || {}).hidden !== false", timeout=20000)
                page.wait_for_timeout(400)
                st = chat_state(page)
                ok = (st["bannerHidden"] and "Back online" in st["toast"])
                print(("ok    " if ok else "WRONG ") +
                      f"case c2 (Try again recovers) bannerHidden={st['bannerHidden']} toast={st['toast']!r}")
                if not ok:
                    fails.append("c2")
                # back down: banner shows again, DNS button visible;
                # v223 no bridge in this browser rig -> honest app-update
                # line, NO manual hostname steps, no navigation.
                state["mode"] = "down"
                page.evaluate("() => netCheck(true)")
                page.wait_for_function("() => (document.querySelector('#netBanner') || {}).hidden === false", timeout=20000)
                page.wait_for_timeout(400)
                st = chat_state(page)
                href_before = st["href"]
                dns_ok = st["dnsBtnVisible"]
                page.evaluate("() => document.querySelector('#netBanner [data-dns]').click()")
                page.wait_for_timeout(600)
                st = chat_state(page)
                ok = (dns_ok and st["dnsStepsVisible"] and "app update" in st["dnsStepsText"]
                      and "one.one.one.one" not in st["dnsStepsText"] and st["href"] == href_before)
                print(("ok    " if ok else "WRONG ") +
                      f"case c3 (Private DNS help) dnsBtnVisible={dns_ok} dnsStepsVisible={st['dnsStepsVisible']} "
                      f"steps={st['dnsStepsText']!r} hrefUnchanged={st['href'] == href_before}")
                if not ok:
                    fails.append("c3")
        finally:
            browser.close()

        # ---------- case (d): HTTP 500 -> no retry, no queue ----------
        state = {"mode": "server500", "assist_calls": 0, "assist_bodies": [], "assist_aborts": 0, "flaky_abort_n": 0}
        browser, page = new_page(pw, base, state)
        try:
            page.evaluate("() => { send('server test please'); return true; }")
            page.wait_for_timeout(6000)
            st = chat_state(page)
            if NEGATIVE:
                # pre-fix: the send dies on the tabFields ReferenceError
                # before ANY api call — zero assist fetches.
                ok = (state["assist_calls"] == 0 and st["queue"] == []
                      and st["composer"] == "server test please" and not st["botReply"])
            else:
                ok = (state["assist_calls"] == 2 and st["queue"] == []
                      and st["composer"] == "server test please" and not st["botReply"])
            print(("ok    " if ok else "WRONG ") +
                  f"case d (500 no-retry) assist_calls={state['assist_calls']} queue={st['queue']} "
                  f"composer={st['composer']!r} botReply={st['botReply']}")
            if not ok:
                fails.append("d")
        finally:
            browser.close()
        # ---------- case (e): assist() works, tabId/tabTs sent ----------
        state = {"mode": "up", "assist_calls": 0, "assist_bodies": [], "assist_aborts": 0, "flaky_abort_n": 0}
        browser, page = new_page(pw, base, state)
        try:
            got = page.evaluate("""async () => {
              try {
                const d = await assist('hello there', false);
                return {threw: '', ok: !!d.ok, reply: d.reply || ''};
              } catch (e) { return {threw: e.message || String(e), ok: false, reply: ''}; }
            }""")
            calls = state["assist_calls"]
            body = (state["assist_bodies"] or [{}])[0]
            if NEGATIVE:
                ok = ("tabFields" in got["threw"] and not got["ok"] and calls == 0)
            else:
                ok = (got["threw"] == "" and got["ok"] and got["reply"] == REPLY and calls == 1
                      and isinstance(body.get("tabId"), str) and body.get("tabId") != ""
                      and isinstance(body.get("tabTs"), (int, float)) and body.get("tabTs") > 0)
            print(("ok    " if ok else "WRONG ") +
                  f"case e (assist works) threw={got['threw']!r} ok={got['ok']} reply={got['reply']!r} "
                  f"assist_calls={calls} tabId={body.get('tabId')!r} tabTs={body.get('tabTs')!r}")
            if not ok:
                fails.append("e")
        finally:
            browser.close()
    if not NEGATIVE:
        # --- case (f): a message sent while a turn is in flight must show ONCE ---
        # v204: drainQueue re-sent the batch through send(), which bubbled
        # the joined text again — the queued message showed twice (plain
        # instant bubble + batch bubble). Pre-fix this was masked by the
        # tabFields bug (no turn ever started, so nothing was ever busy).
        state = {"mode": "flaky", "assist_calls": 0, "assist_bodies": [], "assist_aborts": 0, "flaky_abort_n": 4}
        with sync_playwright() as pw:
            browser, page = new_page(pw, base, state)
            try:
                page.goto(base + "/#/chat", wait_until="load")
                page.wait_for_function("() => typeof window.send === 'function'", timeout=15000)
                page.wait_for_function("() => !document.querySelector('#main').hidden", timeout=15000)
                page.evaluate("() => { send('first message'); return true; }")
                page.wait_for_timeout(1000)  # first turn still in flight (flaky: ~7s)
                page.evaluate("() => { send('second message'); return true; }")
                page.wait_for_function(
                    "() => [...document.querySelectorAll('#msgs .msg.bot')].filter("
                    "e => (e.textContent||'').includes('Hello from Julie')).length >= 2",
                    timeout=30000)
                page.wait_for_timeout(1000)
                st = chat_state(page)
                second = [b for b in st["userBubbles"] if b == "second message"]
                ok = (len(second) == 1 and st["botReply"] and st["queue"] == []
                      and not st["sysErr"])
                print(("ok    " if ok else "WRONG ") +
                      f"case f (busy queue once) userBubbles={st['userBubbles']!r} "
                      f"secondCount={len(second)} botReply={st['botReply']}")
                if not ok:
                    fails.append("f")
            finally:
                browser.close()
    srv.shutdown()
    if fails:
        print(f"FAIL: cases {fails}")
        return 1
    print("netretrytest: " + ("5/5 PASS (negative control)" if NEGATIVE else "10/10 PASS"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
