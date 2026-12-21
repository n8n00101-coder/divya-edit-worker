"""Test 6/10 (2026-12-15): runner half of Julie-adds-keys-herself.

Mocked only — no live browser, no live APIs, dummy keys.
1. test_key("openrouter") must probe the AUTHENTICATED /api/v1/key
   endpoint, not the public /models list (a public 200 would "verify"
   any string Julie scraped off a page).
2. submit_provider_result: a verified key whose seal post FAILS is an
   honest failure, never "done" (the Worker result handler does not
   store the key, so done-without-seal = key lost, user told ready).
3. Unverified key still stores nothing; verified+sealed still done.
Run: python3 keycreationtest.py
"""
import os
import sys
import types
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
os.environ.setdefault("WORKER_URL", "http://127.0.0.1:9")
os.environ.setdefault("RUNNER_KEY", "test-runner-key")
os.environ.setdefault("JOB", "keycreationtestjob")
os.environ.setdefault("PROVIDER", "openrouter")
_pw = types.ModuleType("playwright")
_pw_api = types.ModuleType("playwright.sync_api")
_pw_api.sync_playwright = lambda: None
_pw.sync_api = _pw_api
sys.modules.setdefault("playwright", _pw)
sys.modules.setdefault("playwright.sync_api", _pw_api)
try:
    import httpx  # noqa: F401
except ModuleNotFoundError:  # runner-only lib; every call here is mocked
    _h = types.ModuleType("httpx")
    _h.get = _h.post = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("no live calls"))
    sys.modules["httpx"] = _h

import setup  # noqa: E402

DUMMY = "dummy-or-" + "k" * 40
fails = []
_total = [0]


def check(name, cond):
    _total[0] += 1
    print(("ok  " if cond else "FAIL"), name)
    if not cond:
        fails.append(name)


class R:
    def __init__(self, code):
        self.status_code = code

    def json(self):
        return {}


# 1. authenticated probe: public /models answers 200 to anyone; /key 401s a bad key
seen = []


def fake_get(url, headers=None, params=None, timeout=None, auth=None):
    seen.append((url, (headers or {}).get("Authorization", "")))
    if url.endswith("/api/v1/models"):
        return R(200)  # public list
    if url.endswith("/api/v1/key"):
        return R(200 if (headers or {}).get("Authorization") == "Bearer " + DUMMY else 401)
    if url == "https://api.brevo.com/v3/account":
        return R(200 if (headers or {}).get("api-key") == DUMMY else 401)
    if url == "https://api.elevenlabs.io/v1/user":
        return R(200 if (headers or {}).get("xi-api-key") == DUMMY else 401)
    return R(404)


real_get = setup.httpx.get
setup.httpx.get = fake_get
try:
    check("openrouter good key verifies", setup.test_key("openrouter", DUMMY) is True)
    check("openrouter bad key rejected (not public /models)",
          setup.test_key("openrouter", "dummy-wrong-" + "z" * 24) is False)
    check("probe hit /api/v1/key only", seen and all(u.endswith("/api/v1/key") for u, _ in seen))
    check("brevo good key verifies (probe was missing)", setup.test_key("brevo", DUMMY) is True)
    check("brevo bad key rejected", setup.test_key("brevo", "dummy-wrong-" + "z" * 24) is False)
    check("elevenlabs authed /v1/user, bad rejected", setup.test_key("elevenlabs", DUMMY) is True and setup.test_key("elevenlabs", "dummy-wrong-" + "z" * 24) is False)
    check("unknown provider fail-closed", setup.test_key("nope", DUMMY) is False)
finally:
    setup.httpx.get = real_get

# 2/3. submit path
real = (setup.test_key, setup.post_key_legacy, setup.report_result, setup.progress)
events, reports = [], []
setup.progress = lambda *a, **k: events.append(a[0])
setup.report_result = lambda p, s, key=None, error=None, extra=None: reports.append((p, s)) or True
try:
    setup.test_key = lambda p, k: True
    setup.post_key_legacy = lambda p, k: False  # seal post lost
    out = setup.submit_provider_result("openrouter", "OpenRouter",
                                       {"status": "done", "key": DUMMY, "error": ""})
    check("seal-post failure -> failed, not done", out["status"] == "failed")
    check("seal-post failure reported failed", reports[-1] == ("openrouter", "failed"))
    check("no done progress on seal failure", "done" not in events)

    setup.post_key_legacy = lambda p, k: True
    out = setup.submit_provider_result("openrouter", "OpenRouter",
                                       {"status": "done", "key": DUMMY, "error": ""})
    check("verified+sealed -> done", out["status"] == "done" and reports[-1][1] == "done")

    posted = []
    setup.test_key = lambda p, k: False
    setup.post_key_legacy = lambda p, k: posted.append(k) or True
    out = setup.submit_provider_result("openrouter", "OpenRouter",
                                       {"status": "done", "key": DUMMY, "error": ""})
    check("unverified key stores nothing, failed", out["status"] == "failed" and not posted)
finally:
    setup.test_key, setup.post_key_legacy, setup.report_result, setup.progress = real


# 4. extract_key: visible text/inputs only, never raw HTML tokens
class FakePage:
    def __init__(self, visible="", html="", inputs=None):
        self._v, self._h, self._i = visible, html, inputs or []
    def content(self): return self._h
    def inner_text(self, sel): return self._v
    def evaluate(self, js): return self._i

_ai21 = [r"\b([A-Za-z0-9_\-]{40,64})\b"]
check("html-only token not extracted (AI21 false done)",
      setup.extract_key(FakePage(visible="Sign in", html="<script>"+"a"*48+"</script>"), _ai21) is None)
check("visible key extracted",
      setup.extract_key(FakePage(visible="Key: "+"b"*48), _ai21) == "b"*48)
check("input-value key extracted",
      setup.extract_key(FakePage(visible="API key", inputs=["c"*48]), _ai21) == "c"*48)

# 5. goto budget/dedupe (dec22 nested-burn root): a stalled host must
# reach an honest fail inside the provider budget, never multiply.
import time as _time
class GotoPage:
    def __init__(self, fail=True):
        self.calls = []
        self.fail = fail
    def goto(self, url, wait_until=None, timeout=None):
        self.calls.append((url, timeout))
        if self.fail:
            raise RuntimeError("ERR_EMPTY_RESPONSE")
    def wait_for_timeout(self, ms):
        pass
    def inner_text(self, sel):
        return getattr(self, "body", "")
setup.dismiss_cookie_banner = lambda p: None
setup._GOTO_FAILED_HOSTS.clear()
setup._PROVIDER_DEADLINE[0] = _time.time() + 420
_gp = GotoPage()
check("goto stalled host fails after 2 tries", setup.goto(_gp, "https://stall.example/signup") is False and len(_gp.calls) == 2)
_gp2 = GotoPage()
check("goto same failed host deduped to 1 short try",
      setup.goto(_gp2, "https://stall.example/login") is False and len(_gp2.calls) == 1 and _gp2.calls[0][1] <= 15000)
setup._PROVIDER_DEADLINE[0] = _time.time() + 8
_gp3 = GotoPage()
check("goto timeout capped by remaining budget",
      setup.goto(_gp3, "https://other.example/x") is False and _gp3.calls and _gp3.calls[0][1] <= 8000)
setup._PROVIDER_DEADLINE[0] = _time.time() - 1
_gp4 = GotoPage()
check("goto skipped when budget spent", setup.goto(_gp4, "https://late.example/x") is False and not _gp4.calls)
setup._PROVIDER_DEADLINE[0] = 0
setup._GOTO_FAILED_HOSTS.clear()
_gp5 = GotoPage(fail=False)
_gp5.body = '{"error":"policy_denied","policy":"sentinel-policy"}'
check("goto policy-denied body is egress wall, not page",
      setup.goto(_gp5, "https://denied.example/signup") is False and setup._GOTO_POLICY_DENIED[0] is True)
setup._GOTO_POLICY_DENIED[0] = False
setup._GOTO_FAILED_HOSTS.clear()

# 6. pause/ask wait cap (dec22 loop0504): PAUSE_SKIP_S signin 900 /
# captcha 1500 exceed the 420s provider budget — waits must cap inside
# it so the job reaches an honest labelled fail, never runner-timeout
# stuck paused (Cloudflare paused-signin root).
setup._PROVIDER_DEADLINE[0] = 0
check("wait uncapped with no budget armed", setup._capped_wait_s(900) == 900)
setup._PROVIDER_DEADLINE[0] = _time.time() + 420
check("signin pause capped inside provider budget",
      0 < setup._capped_wait_s(setup.PAUSE_SKIP_S["signin"]) <= 405)
check("captcha ask capped inside provider budget",
      0 < setup._capped_wait_s(setup.ASK_TTL["captcha"]) <= 405)
setup._PROVIDER_DEADLINE[0] = _time.time() + 10
check("wait zero when only reserve left", setup._capped_wait_s(900) == 0)
setup._PROVIDER_DEADLINE[0] = 0

print(f"\nkeycreationtest.py: {_total[0] - len(fails)} passed, {len(fails)} failed")
sys.exit(1 if fails else 0)
