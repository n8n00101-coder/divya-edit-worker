# Captcha solution (Ajju 2026-12-18 19:01): captcha-free route
# first; else shown in Julie chat/WhatsApp, user's own answer
# entered by Julie; cannot solve -> fallback chain, never dead-end.
# Julie never solves captcha herself. Fake page rig only.
# Run: python3 captchatest.py
import os, sys, types
os.environ.setdefault("WORKER_URL", "https://divya.test")
os.environ.setdefault("RUNNER_KEY", "test")
os.environ.setdefault("JOB", "job1")
os.environ.setdefault("PROVIDER", "groq")
sys.modules.setdefault("httpx_fallback", types.SimpleNamespace(httpx=types.SimpleNamespace()))
import setup

fails = passes = 0
def check(cond, label):
    global fails, passes
    print(("PASS " if cond else "FAIL ") + label)
    passes += bool(cond); fails += not cond

class Loc:
    def __init__(self, page, sel): self.page = page; self.sel = sel
    @property
    def first(self): return self
    def count(self): return 1 if self.sel in self.page.sels else 0
    def is_visible(self): return self.sel in self.page.sels
    def click(self, timeout=None):
        self.page.clicks.append(self.sel)
        if "google" in self.sel: self.page.visible = False
        if self.page.filled and "Verify" in self.sel: self.page.visible = False
    def fill(self, v): self.page.filled = v
class Page:
    url = "https://example.com/signup"
    def __init__(self, sels=(), visible=True):
        self.sels = set(sels); self.visible = visible; self.clicks = []; self.filled = ""
    def locator(self, sel): return Loc(self, sel)
    def inner_text(self, sel): return "verify you are human" if self.visible else "welcome"
    def wait_for_timeout(self, ms): pass

progress_calls = []
setup.progress = lambda *a, **k: progress_calls.append((a, k))
answers = []
setup.await_user_input = lambda page, kind, prompt, attempt=1: answers.pop(0)

# route preference order
check(setup.signin_route_plan() == ["saved-login","phone-otp","email-magic-link-otp","google-apple-signin-yes-in-mini","passkey-biometric"],
      "route order: saved login, phone OTP, email OTP, Google/Apple, passkey")
check(setup.signin_route_plan(["passkey-biometric","phone-otp"]) == ["phone-otp","passkey-biometric"],
      "route order filters to available, preference kept")

# alternate captcha-free route on page -> taken, user not asked
pg = Page(sels={"text=continue with google"})
check(setup.maybe_captcha(pg) is True and any("google" in c for c in pg.clicks),
      "captcha-free alternate route taken first, no user ask")

# user answer shown-in-chat -> Julie enters it herself
pg = Page(sels={"input[name*='captcha' i]", "button:has-text('Verify')"})
answers[:] = [{"value": "ab12"}]
check(setup.maybe_captcha(pg) is True and pg.filled == "ab12",
      "user answer from chat entered by Julie, flow continues")

# cannot solve -> fallback chain, resumable, simple Telugu status
pg = Page()
answers[:] = [{"value": "__cannot__"}]
try:
    setup.maybe_captcha(pg); check(False, "cannot-solve raises fallback")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback" and "chaduvu neeku addu kaakudadhu" in e.message and "aagipovu" in e.message,
          "raadhu -> fallback chain, never dead-end, simple Telugu")

# timeout -> fallback too
pg = Page(); answers[:] = [{"timeout": True}]
try:
    setup.maybe_captcha(pg); check(False, "timeout raises fallback")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback", "ask timeout -> fallback chain")

# no captcha -> clear at once
pg = Page(visible=False)
check(setup.maybe_captcha(pg) is True and not pg.clicks, "no captcha -> clear")

print(f"\ncaptcha: {passes} PASS, {fails} FAIL")
sys.exit(1 if fails else 0)
