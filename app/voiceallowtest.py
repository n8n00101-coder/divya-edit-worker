#!/usr/bin/env python3
# voiceallowtest.py — voice Allow (v202): every Allow is asked TWO ways,
# on-screen AND voice (Ajju 2026-12-07, WhatsApp).
#
# Deaf users use the on-screen Allow; blind users the voice Allow, without
# touching the phone. The voice ask speaks the ask text (existing speak() /
# on-device TTS, user's language) then listens one-shot for yes/no
# equivalents (en yes/allow/ok, Romanized Telugu avunu/sare/cheyu, Hindi
# haan, plus Telugu/Devanagari script forms); a voice "yes" calls the
# exact same grant handler a tap would, a voice "no" declines exactly as
# the tap decline would, and whichever resolves first (tap or voice) wins
# — never a double grant.
#
# Surfaces covered: consent sheet (needConsent), backup-server sheets
# (maybeAskBackup / startServerSetup), in-chat setup notice, bell-panel
# notification Allow, chat allow action button, Gmail allow (Setup screen
# card + in-chat setup box). The delete-data confirm sheet is deliberately
# NOT voice-asked (destructive confirm, not an Allow).
#
# Proof: real Chromium (Playwright) loads the shipped app, serves canned
# /api responses, stubs speechSynthesis + SpeechRecognition with fakes
# (the platform APIs are stubbed because headless Chromium has no voices
# and no mic — the app logic under test is real). No real user data;
# dummy values only.
#
# Cases:
#   (a) needConsent sheet appears -> speak() called with the allow text
#       AND the on-screen Allow is shown AND a listener starts (en-IN).
#   (b) simulated voice "avunu" grants the Allow — the same grant as the
#       tap (S.consent true, then-callback), exactly once; a second "yes"
#       does not grant again.
#   (c) a tap grants it and the voice listener stops (SR aborted, no
#       double grant on a later voice "yes").
#   (d) a voice "vadhu" declines it (sheet hides, no consent, no grant).
#   (e) delete-data confirm sheet -> NO voice ask (no TTS, no SR) and
#       the on-screen buttons are unchanged.
#   (f) bell-panel notification Allow -> TTS + listener; voice "yes"
#       POSTs notifications/allow once with the notification id.
#   (g) in-chat setup notice -> TTS + listener; voice "yes" POSTs
#       setup/start once (the same start the "Setup cheyu" tap runs).
#
# Negative control: run with --negative against a PRE-FIX app dir —
# case (a) must show NO TTS and NO SR (the old sheet only speaks in
# Blind Mode and never listens).
#
# Run:  ~/workspace/.venv-divya-test/bin/python app/voiceallowtest.py [appDir] [--negative]
#       (default appDir: this file's folder). Exit 0 = all pass.
import functools, glob, http.server, json, os, sys, threading, time

APP_DIR = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__)))
NEGATIVE = "--negative" in sys.argv

from playwright.sync_api import sync_playwright  # noqa: E402

HINT_EN = "Say yes to allow"
NOTIF_ID = "n1"

INIT_SCRIPT = """
window.__ttsLog = [];
window.__ttsCancel = 0;
window.__srInstances = [];
window.__srStarted = [];
window.__srAborted = [];
window.__thenCalls = 0;
class FakeUtterance {
  constructor(text) { this.text = text; this.voice = null; this.lang = ""; this.rate = 1; this.pitch = 1; this.onend = null; this.onerror = null; }
}
window.SpeechSynthesisUtterance = FakeUtterance;
const __fakeVoices = [{ name: "Test Voice", lang: "en-IN" }];
Object.defineProperty(window, "speechSynthesis", {
  value: {
    speaking: false, pending: false,
    getVoices: () => __fakeVoices.slice(),
    onvoiceschanged: null,
    speak(u) { window.__ttsLog.push(u.text); setTimeout(() => { try { u.onend && u.onend(); } catch {} }, 5); },
    cancel() { window.__ttsCancel++; },
  },
  configurable: true,
});
class FakeSR {
  constructor() {
    this.lang = ""; this.continuous = false; this.interimResults = false; this.maxAlternatives = 1;
    this.onresult = null; this.onerror = null; this.onend = null;
    window.__srInstances.push(this);
  }
  start() { window.__srStarted.push(this); }
  stop() { try { this.onend && this.onend(); } catch {} }
  abort() { window.__srAborted.push(this); }
}
window.SpeechRecognition = FakeSR;
window.webkitSpeechRecognition = FakeSR;
window.__deliverSR = (transcript) => {
  const inst = window.__srInstances[window.__srInstances.length - 1];
  if (!inst || !inst.onresult) return false;
  const r = [{ transcript }];
  r.isFinal = true;
  inst.onresult({ results: [r], resultIndex: 0 });
  return true;
};
"""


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
    ctx.add_init_script(INIT_SCRIPT)

    def handler(route):
        req = route.request
        url = req.url
        if "/api/notifications/allow" in url and req.method == "POST":
            try:
                state["allow_calls"].append(req.post_data_json or {})
            except Exception:
                state["allow_calls"].append({})
            body = {"ok": True, "reply": "Allowed"}
        elif "/api/notifications/dismiss" in url and req.method == "POST":
            body = {"ok": True}
        elif "/api/notifications" in url:
            body = {"ok": True, "notifications": [
                {"id": NOTIF_ID, "kind": "servers", "status": "pending",
                 "extra": 6, "expiresAt": 1796649000000}]}
        elif "/api/setup/start" in url and req.method == "POST":
            try:
                state["setup_calls"].append(req.post_data_json or {})
            except Exception:
                state["setup_calls"].append({})
            body = {"ok": True}
        elif "/api/setup/status" in url:
            body = {"ok": False}
        elif "/api/me" in url:
            body = {"ok": True, "account": {"email": "test@example.com"}}
        else:
            body = {"ok": False}
        route.fulfill(status=200, content_type="application/json",
                      body=json.dumps(body))

    ctx.route("**/api/**", handler)
    page = ctx.new_page()
    page.goto(base + "/#/setup", wait_until="load")
    page.wait_for_function("() => typeof window.needConsent === 'function'", timeout=15000)
    return browser, page


def tts_joined(page):
    return " ".join(page.evaluate("() => window.__ttsLog") or [])


def sr_count(page):
    return page.evaluate("() => window.__srInstances.length")


def open_consent_sheet(page):
    page.evaluate("() => { window.__thenCalls = 0; S.consent = false; needConsent(() => { window.__thenCalls++; }); }")
    page.wait_for_function("() => !document.querySelector('#sheet').hidden", timeout=15000)


def wait_sr(page, timeout=15000):
    page.wait_for_function("() => window.__srInstances.length > 0", timeout=timeout)


def sheet_state(page):
    return page.evaluate("""() => ({
      hidden: document.querySelector('#sheet').hidden,
      text: (document.querySelector('#sheetText') || {}).textContent || '',
      consent: S.consent,
      thenCalls: window.__thenCalls,
    })""")


def run_case(pw, base, name):
    state = {"allow_calls": [], "setup_calls": []}
    browser, page = new_page(pw, base, state)
    try:
        if name == "a":
            open_consent_sheet(page)
            wait_sr(page)
            st = sheet_state(page)
            lang = page.evaluate("() => (window.__srInstances[0] || {}).lang || ''")
            return {
                "sheetShown": not st["hidden"],
                "sheetText": st["text"],
                "ttsHasHint": HINT_EN in tts_joined(page),
                "srStarted": sr_count(page) >= 1,
                "srLang": lang,
            }, state
        if name == "b":
            open_consent_sheet(page)
            wait_sr(page)
            delivered = page.evaluate("() => window.__deliverSR('avunu')")
            page.wait_for_function(
                "() => S.consent === true && document.querySelector('#sheet').hidden",
                timeout=15000)
            page.wait_for_timeout(400)
            onresult_null = page.evaluate("() => window.__srInstances[0].onresult === null")
            again = page.evaluate("() => window.__deliverSR('yes')")
            page.wait_for_timeout(300)
            st = sheet_state(page)
            return {
                "delivered": delivered, "consent": st["consent"],
                "sheetHidden": st["hidden"], "thenCalls": st["thenCalls"],
                "onresultNull": onresult_null, "secondDeliverAccepted": again,
            }, state
        if name == "c":
            open_consent_sheet(page)
            wait_sr(page)
            page.evaluate("() => document.querySelector('#sheetBtns .btn.primary').click()")
            page.wait_for_function(
                "() => S.consent === true && document.querySelector('#sheet').hidden",
                timeout=15000)
            page.wait_for_timeout(400)
            aborted = page.evaluate("() => window.__srAborted.length >= 1")
            onresult_null = page.evaluate("() => window.__srInstances[0].onresult === null")
            again = page.evaluate("() => window.__deliverSR('yes')")
            page.wait_for_timeout(300)
            st = sheet_state(page)
            return {
                "consent": st["consent"], "sheetHidden": st["hidden"],
                "thenCalls": st["thenCalls"], "aborted": aborted,
                "onresultNull": onresult_null, "secondDeliverAccepted": again,
            }, state
        if name == "d":
            open_consent_sheet(page)
            wait_sr(page)
            delivered = page.evaluate("() => window.__deliverSR('vadhu')")
            page.wait_for_function(
                "() => document.querySelector('#sheet').hidden", timeout=15000)
            page.wait_for_timeout(300)
            st = sheet_state(page)
            return {
                "delivered": delivered, "consent": st["consent"],
                "sheetHidden": st["hidden"], "thenCalls": st["thenCalls"],
            }, state
        if name == "e":
            page.evaluate("() => document.querySelector('#delDataBtn').click()")
            page.wait_for_function("() => !document.querySelector('#sheet').hidden", timeout=15000)
            page.wait_for_timeout(600)
            st = sheet_state(page)
            return {
                "sheetShown": not st["hidden"], "sheetText": st["text"],
                "ttsLog": page.evaluate("() => window.__ttsLog"),
                "srCount": sr_count(page),
            }, state
        if name == "f":
            page.evaluate("() => { S.token = 'dummy-test-token'; }")
            page.evaluate("() => loadNotifications(true)")
            wait_sr(page)
            page.wait_for_timeout(300)
            delivered = page.evaluate("() => window.__deliverSR('yes')")
            t0 = time.time()
            while time.time() - t0 < 10 and len(state["allow_calls"]) < 1:
                time.sleep(0.2)
            page.wait_for_timeout(800)
            return {
                "delivered": delivered, "ttsHasHint": HINT_EN in tts_joined(page),
                "srStarted": sr_count(page) >= 1,
                "allowCalls": state["allow_calls"],
            }, state
        if name == "g":
            # v220 per-server auth: setup/start needs a saved session (as case f)
            page.evaluate("() => { S.token = 'dummy-test-token'; }")
            page.evaluate("() => renderSetupNotice()")
            wait_sr(page)
            page.wait_for_timeout(300)
            delivered = page.evaluate("() => window.__deliverSR('yes')")
            t0 = time.time()
            while time.time() - t0 < 10 and len(state["setup_calls"]) < 1:
                time.sleep(0.2)
            page.wait_for_timeout(800)
            return {
                "delivered": delivered,
                "ttsHasSetupAsk": "Shall I set everything up?" in tts_joined(page),
                "srStarted": sr_count(page) >= 1,
                "setupCalls": state["setup_calls"],
            }, state
        raise ValueError(name)
    finally:
        browser.close()


def main():
    srv = serve()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    fails = []
    with sync_playwright() as pw:
        if NEGATIVE:
            # Pre-fix app: case (a) must show NO voice ask at all.
            state = {"allow_calls": [], "setup_calls": []}
            browser, page = new_page(pw, base, state)
            try:
                open_consent_sheet(page)
                page.wait_for_timeout(1500)
                ok = (len(page.evaluate("() => window.__ttsLog")) == 0
                      and sr_count(page) == 0)
                print(("ok    " if ok else "WRONG ") +
                      f"negative (pre-fix) ttsLog={page.evaluate('() => window.__ttsLog')} "
                      f"srCount={sr_count(page)}")
                if not ok:
                    fails.append("negative")
            finally:
                browser.close()
            srv.shutdown()
            print("voiceallowtest negative: " + ("PASS" if not fails else f"FAIL {fails}"))
            return 0 if not fails else 1
        # (a) Allow appears -> spoken ask + on-screen Allow + listener
        st, _ = run_case(pw, base, "a")
        ok = (st["sheetShown"] and st["ttsHasHint"] and st["srStarted"]
              and st["srLang"] == "en-IN")
        print(("ok    " if ok else "WRONG ") +
              f"case a (ask spoken+shown) sheetShown={st['sheetShown']} "
              f"ttsHasHint={st['ttsHasHint']} srStarted={st['srStarted']} "
              f"srLang={st['srLang']!r} sheetText={st['sheetText'][:60]!r}")
        if not ok:
            fails.append("a")
        # (b) voice "avunu" grants once
        st, _ = run_case(pw, base, "b")
        ok = (st["delivered"] and st["consent"] and st["sheetHidden"]
              and st["thenCalls"] == 1 and st["onresultNull"]
              and st["secondDeliverAccepted"] is False)
        print(("ok    " if ok else "WRONG ") +
              f"case b (voice yes grants once) delivered={st['delivered']} "
              f"consent={st['consent']} sheetHidden={st['sheetHidden']} "
              f"thenCalls={st['thenCalls']} onresultNull={st['onresultNull']} "
              f"secondAccepted={st['secondDeliverAccepted']}")
        if not ok:
            fails.append("b")
        # (c) tap grants, listener stops, no double grant
        st, _ = run_case(pw, base, "c")
        ok = (st["consent"] and st["sheetHidden"] and st["thenCalls"] == 1
              and st["aborted"] and st["onresultNull"]
              and st["secondDeliverAccepted"] is False)
        print(("ok    " if ok else "WRONG ") +
              f"case c (tap grants, listener stops) consent={st['consent']} "
              f"sheetHidden={st['sheetHidden']} thenCalls={st['thenCalls']} "
              f"aborted={st['aborted']} onresultNull={st['onresultNull']} "
              f"secondAccepted={st['secondDeliverAccepted']}")
        if not ok:
            fails.append("c")
        # (d) voice "vadhu" declines
        st, _ = run_case(pw, base, "d")
        ok = (st["delivered"] and not st["consent"] and st["sheetHidden"]
              and st["thenCalls"] == 0)
        print(("ok    " if ok else "WRONG ") +
              f"case d (voice no declines) delivered={st['delivered']} "
              f"consent={st['consent']} sheetHidden={st['sheetHidden']} "
              f"thenCalls={st['thenCalls']}")
        if not ok:
            fails.append("d")
        # (e) delete-data sheet -> no voice ask, on-screen unchanged
        st, _ = run_case(pw, base, "e")
        ok = (st["sheetShown"] and "delete" in st["sheetText"].lower()
              and len(st["ttsLog"]) == 0 and st["srCount"] == 0)
        print(("ok    " if ok else "WRONG ") +
              f"case e (del-data: no voice) sheetShown={st['sheetShown']} "
              f"ttsLog={st['ttsLog']} srCount={st['srCount']} "
              f"sheetText={st['sheetText'][:60]!r}")
        if not ok:
            fails.append("e")
        # (f) notification Allow -> voice yes POSTs notifications/allow once
        st, _ = run_case(pw, base, "f")
        calls = st["allowCalls"]
        ok = (st["delivered"] and st["ttsHasHint"] and st["srStarted"]
              and len(calls) == 1 and calls[0].get("id") == NOTIF_ID)
        print(("ok    " if ok else "WRONG ") +
              f"case f (notif voice yes) delivered={st['delivered']} "
              f"ttsHasHint={st['ttsHasHint']} srStarted={st['srStarted']} "
              f"allowCalls={calls}")
        if not ok:
            fails.append("f")
        # (g) setup notice -> voice yes POSTs setup/start once
        st, _ = run_case(pw, base, "g")
        calls = st["setupCalls"]
        ok = (st["delivered"] and st["ttsHasSetupAsk"] and st["srStarted"]
              and len(calls) == 1 and isinstance(calls[0].get("providers"), list))
        print(("ok    " if ok else "WRONG ") +
              f"case g (setup notice voice yes) delivered={st['delivered']} "
              f"ttsHasSetupAsk={st['ttsHasSetupAsk']} srStarted={st['srStarted']} "
              f"setupCalls={calls}")
        if not ok:
            fails.append("g")
    srv.shutdown()
    if fails:
        print(f"FAIL: cases {fails}")
        return 1
    print("voiceallowtest: 7/7 PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
