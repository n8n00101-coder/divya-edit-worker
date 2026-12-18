# Captcha under one whole-task Allow (Ajju 2026-12-18 18:37):
# Julie solves herself fast, bounded retries, user never asked.
# Fake page only — rig, not live proof. Run: python3 captchatest.py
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
    def __init__(self, page): self.page = page
    @property
    def first(self): return self
    def count(self): return 1
    def is_visible(self): return self.page.visible
    def click(self, timeout=None):
        self.page.clicks += 1
        if self.page.clicks >= self.page.clear_after:
            self.page.visible = False
class Page:
    url = "https://example.com/signup"
    def __init__(self, clear_after=1):
        self.visible = True; self.clicks = 0; self.clear_after = clear_after
    def locator(self, sel): return Loc(self)
    def inner_text(self, sel): return "verify you are human" if self.visible else "welcome"
    def wait_for_timeout(self, ms): pass

progress_calls = []
setup.progress = lambda *a, **k: progress_calls.append((a, k))

# clears on 2nd try -> continue, no pause-for-user progress
pg = Page(clear_after=2)
check(setup.maybe_captcha(pg) is True and pg.clicks == 2, "captcha clears after retry -> continue")
check(all(a[0] != "paused" for a, k in progress_calls), "no paused-for-user progress during captcha solve")

# never clears -> bounded retries then honest stuck, resumable
pg = Page(clear_after=999)
try:
    setup.maybe_captcha(pg); check(False, "stuck captcha raises")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:stuck" and pg.clicks == 5 and "Nuvvu em cheyyalsina pani ledhu" in e.message,
          "stuck after 5 retries -> one honest status, user nothing to do")

# no captcha -> clear at once
pg = Page(); pg.visible = False
check(setup.maybe_captcha(pg) is True and pg.clicks == 0, "no captcha -> clear")

print(f"\ncaptcha: {passes} PASS, {fails} FAIL")
sys.exit(1 if fails else 0)
