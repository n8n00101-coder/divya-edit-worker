#!/usr/bin/env python3
# alltimetest.py — All-Time Allow (julie-v206).
#
# Ajju 2026-12-07 22:52 IST: ONE allow for a whole task — Julie asks
# once when the task starts (on-screen AND voice), then finishes the
# task without asking again, until she reports it finished + tested +
# passed. The task view shows the allow state (granted / revoked) with
# a Revoke button; a revoked allow stops autonomous grants at once.
#
# Proof: real Chromium (Playwright) loads the shipped app on the chat
# screen, serves canned /api responses, and asserts on the real DOM.
# Dummy values only — no real password or token anywhere.
#
# Cases:
#   (a) i18n present in all 4 locales (te/en/hi/hi-Latn): alltimeNo,
#       alltimeGranted, alltimeRevoked, alltimeDeclined, alltimeRevoke,
#       alltimeGrantDone — each a real string, not the key itself.
#   (b) the chat action renders Allow + No buttons (canned /api/assist
#       reply carrying action {type:"alltime", taskId}); Allow POSTs
#       exactly one tasks/allow {taskId} and disables itself (the ask
#       is once per task — the same bubble cannot grant twice).
#   (c) No declines: no tasks/allow POST, the decline toast shows.
#   (d) the setup-box agent card shows the granted state + a Revoke
#       button (canned setup/status with an active agent job + canned
#       tasks/allow GET granted); Revoke POSTs tasks/allow/revoke and
#       shows the revoked toast.
#
# Negative control: run with --neg against a pre-fix app dir (e.g. an
# origin/main checkout): planAction ignores the alltime action (no
# buttons) and the i18n keys are absent. That run must PASS (feature
# correctly absent).
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/alltimetest.py [appDir]
#       ~/workspace/.venv-divya-test/bin/python app/alltimetest.py --neg [appDir]
#       Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading

APP_DIR = os.path.abspath(sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].startswith("--") else os.path.dirname(os.path.abspath(__file__)))
NEG = "--neg" in sys.argv

from playwright.sync_api import sync_playwright  # noqa: E402

TASK = "task-test-1"
ASSIST_REPLY = {
    "ok": True,
    "reply": "Agent task start chesa — \u201ctest task\u201d. Naa agent pani chesthundhi; ayyaka ikkade cheptha.",
    "agent_started": True, "agent_job": TASK,
    "action": {"type": "alltime", "taskId": TASK, "task": "test task"},
}
AGENT_STATUS = {
    "ok": True, "state": "not-started", "active": False,
    "agent": {"job": TASK, "active": True, "state": "running", "step": "working on it",
              "note": "", "task": "test task"},
    "current": None, "steps": [], "browse": None, "progress": None,
}
ALLOW_GRANTED = {"ok": True, "alltime": {"taskId": TASK, "task": "test task",
    "kinds": ["browser", "agent", "message_send", "upload_post", "key_setup", "server_setup", "device_local"],
    "grantedAt": 1796667000000, "revoked": False, "revokedAt": 0, "grants": []}}
KEYS = ["alltimeNo", "alltimeGranted", "alltimeRevoked", "alltimeDeclined", "alltimeRevoke", "alltimeGrantDone"]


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


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    fails = []
    with sync_playwright() as pw:
        exe = chromium_exe()
        browser = pw.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else pw.chromium.launch(args=["--no-sandbox"])
        try:
            state = {"allow_posts": [], "revoke_posts": [], "assist_calls": 0}

            def handler(route):
                req = route.request
                url = req.url
                try:
                    posted = req.post_data_json or {}
                except Exception:
                    posted = {}
                if "/api/assist" in url and req.method == "POST":
                    state["assist_calls"] += 1
                    body = dict(ASSIST_REPLY)
                elif "/api/tasks/allow/revoke" in url and req.method == "POST":
                    state["revoke_posts"].append(posted)
                    body = {"ok": True, "taskId": posted.get("taskId"), "revoked": True,
                            "revokedAt": 1796667001000, "kinds": [], "grantedAt": 0, "grants": []}
                elif "/api/tasks/allow" in url and req.method == "POST":
                    state["allow_posts"].append(posted)
                    body = {"ok": True, "taskId": posted.get("taskId"),
                            "kinds": ALLOW_GRANTED["alltime"]["kinds"],
                            "grantedAt": 1796667000000, "revoked": False, "revokedAt": 0, "grants": []}
                elif "/api/tasks/allow" in url and req.method == "GET":
                    body = dict(ALLOW_GRANTED)
                elif "/api/setup/status" in url:
                    body = {"ok": True, "state": "not-started", "active": False}
                elif "/api/me" in url:
                    body = {"ok": True, "account": {"email": "test@example.com"}}
                elif "/api/history" in url:
                    body = {"ok": True, "messages": []}
                elif "/api/status" in url:
                    body = {"ok": True}
                else:
                    body = {"ok": False}
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(body))

            ctx = browser.new_context(service_workers="block")
            # A session, so the app enters instead of showing login. The
            # store JSON-parses values, so the token must be JSON-encoded.
            ctx.add_init_script("try { localStorage.setItem('dv_token', '\\\"test-token\\\"'); } catch {}")
            ctx.route("**/api/**", handler)
            page = ctx.new_page()
            page.goto(base + "/#/chat", wait_until="load")
            page.wait_for_function("() => typeof window.send === 'function'", timeout=15000)
            page.wait_for_function("() => !document.querySelector('#main').hidden", timeout=15000)

            if NEG:
                # (neg) the pre-fix app must NOT know the alltime action or keys.
                missing = page.evaluate(
                    """(keys) => keys.map(k => ({ k, v: (typeof T !== 'undefined' && T.te) ? T.te[k] : undefined }))""", KEYS)
                has_action = page.evaluate(
                    """() => { const p = planAction({ type: 'alltime', taskId: 'x' }); return (p.buttons || []).length; }""")
                ok = all(m["v"] is None for m in missing) and has_action == 0
                print(("ok    " if ok else "WRONG ") + f"neg (pre-fix app) i18n-missing={missing} alltime-buttons={has_action}")
                if not ok:
                    fails.append("neg")
                print("alltimetest-neg: " + ("1/1 PASS" if not fails else f"FAIL {fails}"))
                return 1 if fails else 0

            # ---- (a) i18n in all 4 locales -----------------------------
            i18n = page.evaluate(
                """(keys) => {
                    const out = {};
                    for (const lang of ['te', 'en', 'hi', 'hi-Latn']) {
                        out[lang] = {};
                        for (const k of keys) out[lang][k] = (T[lang] || {})[k];
                    }
                    return out;
                }""", KEYS)
            ok = all(isinstance(i18n[lang][k], str) and i18n[lang][k] and i18n[lang][k] != k
                     for lang in i18n for k in KEYS)
            print(("ok    " if ok else "WRONG ") + f"case a (i18n 4 locales) {i18n}")
            if not ok:
                fails.append("a")

            # helper (in-page): the last bot bubble that has action buttons
            page.evaluate(
                """() => { window.__lastBtnBubble = () => { const ms = [...document.querySelectorAll('#msgs .msg.bot')].filter(m => m.querySelector('.act-btn')); return ms[ms.length - 1] || null; }; }""")
            # ---- (b) chat action renders Allow + No; Allow grants once -
            page.evaluate(
                """(d) => showAssistReply(d, 'test task', false)""", ASSIST_REPLY)
            page.wait_for_selector(".msg.bot .act-btn", timeout=15000)
            btns = page.evaluate(
                """() => [...window.__lastBtnBubble().querySelectorAll('.act-btn')].map(b => b.textContent.trim())""")
            ok = len(btns) == 2 and btns[0] == "Allow" and btns[1] != "Allow"
            print(("ok    " if ok else "WRONG ") + f"case b (Allow+No buttons) buttons={btns}")
            if not ok:
                fails.append("b-buttons")
            page.evaluate(
                """() => window.__lastBtnBubble().querySelectorAll('.act-btn') && [...window.__lastBtnBubble().querySelectorAll('.act-btn')].find(b => b.textContent.trim() === 'Allow').click()""")
            page.wait_for_function(
                """() => document.querySelector('#toast') && document.querySelector('#toast').classList.contains('show')""",
                timeout=15000)
            page.wait_for_timeout(300)
            posts = state["allow_posts"]
            disabled = page.evaluate(
                """() => { const b = [...window.__lastBtnBubble().querySelectorAll('.act-btn')].find(b => b.textContent.includes('Allow')); return b ? b.disabled : null; }""")
            toast = page.evaluate("""() => document.querySelector('#toast').textContent""")
            ok = (len(posts) == 1 and posts[0].get("taskId") == TASK
                  and disabled is True and "All-Time Allow" in toast)
            print(("ok    " if ok else "WRONG ") + f"case b (Allow grants once) posts={posts} disabled={disabled} toast={toast!r}")
            if not ok:
                fails.append("b-grant")
            # the same bubble cannot grant twice: a re-click posts nothing.
            page.evaluate(
                """() => { const b = [...window.__lastBtnBubble().querySelectorAll('.act-btn')].find(b => b.textContent.includes('Allow')); if (b && !b.disabled) b.click(); }""")
            page.wait_for_timeout(400)
            ok = len(state["allow_posts"]) == 1
            print(("ok    " if ok else "WRONG ") + f"case b (no second grant) posts={len(state['allow_posts'])}")
            if not ok:
                fails.append("b-once")

            # ---- (c) No declines: no POST, decline toast ---------------
            page.evaluate(
                """(d) => showAssistReply(d, 'test task 2', false)""", ASSIST_REPLY)
            page.wait_for_function(
                """() => [...document.querySelectorAll('.msg.bot .act-btn')].filter(b => b.textContent.trim() !== 'Allow' && !b.disabled).length >= 1""",
                timeout=15000)
            page.evaluate(
                """() => { const bs = [...window.__lastBtnBubble().querySelectorAll('.act-btn')]; const no = bs.find(b => b.textContent.trim() !== 'Allow'); if (no) no.click(); }""")
            page.wait_for_timeout(400)
            toast = page.evaluate("""() => document.querySelector('#toast').textContent""")
            ok = len(state["allow_posts"]) == 1 and "All-Time Allow" in toast
            print(("ok    " if ok else "WRONG ") + f"case c (No declines) posts={len(state['allow_posts'])} toast={toast!r}")
            if not ok:
                fails.append("c")

            # ---- (d) setup-box agent card: granted + Revoke ------------
            page.evaluate("""(d) => renderSetupBox(d)""", AGENT_STATUS)
            page.wait_for_selector('[data-a="alltime-revoke"]', timeout=15000)
            card = page.evaluate(
                """() => { const rb = document.querySelector('[data-a="alltime-revoke"]'); const el = rb ? rb.closest('.msg.bot.setup-box') : null; return el ? el.innerText : ''; }""")
            ok = "All-Time Allow" in card and "test task" in card
            print(("ok    " if ok else "WRONG ") + f"case d (agent card granted) card={card!r}")
            if not ok:
                fails.append("d-card")
            page.evaluate("""() => document.querySelector('[data-a="alltime-revoke"]').click()""")
            page.wait_for_timeout(500)
            toast = page.evaluate("""() => document.querySelector('#toast').textContent""")
            ok = (len(state["revoke_posts"]) == 1 and state["revoke_posts"][0].get("taskId") == TASK
                  and "All-Time Allow" in toast)
            print(("ok    " if ok else "WRONG ") + f"case d (Revoke) revoke-posts={state['revoke_posts']} toast={toast!r}")
            if not ok:
                fails.append("d-revoke")
        finally:
            browser.close()
        srv.shutdown()
    print(f"alltimetest: {'PASS' if not fails else 'FAIL ' + str(fails)}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
