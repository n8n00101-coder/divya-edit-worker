# Captcha teach-first (Ajju 2026-12-18 19:01 + 19:06): captcha-free
# route first; else shown in Julie chat/WhatsApp, Julie TEACHES in
# simple Telugu (example different from challenge), then asks again
# "ippudu idhi ela solve cheyali cheppu"; user replies voice/typed,
# Julie enters exactly what user said. Still cannot -> teach once
# more simpler -> fallback chain, never dead-end, no second person.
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
prompts = []
def fake_await(page, kind, prompt, attempt=1):
    prompts.append((attempt, prompt))
    return answers.pop(0)
setup.await_user_input = fake_await

# route preference order
check(setup.signin_route_plan() == ["saved-login","passkey-biometric","google-apple-signin-yes-in-mini","phone-otp","email-magic-link-otp"],
      "route choice by speed: fastest first (saved 5s, passkey 10s, Google 15s, phone OTP 30s, email 60s)")
check(setup.signin_route_plan(["email-magic-link-otp","phone-otp"]) == ["phone-otp","email-magic-link-otp"],
      "route choice by speed filters to available, fastest kept")
check(setup.captcha_next_step(1, fallback_est_s=180) == "teach-again"
      and setup.captcha_next_step(1, fallback_est_s=10) == "fallback"
      and setup.captcha_next_step(2, fallback_est_s=180) == "fallback",
      "fallback only when truly faster than teach-retry (time estimate decision)")
check(len(setup.CAPTCHA_TEACH_MSG) < 420 and len(setup.CAPTCHA_TEACH2_MSG) < 520,
      "teach fast: one short voice message, no long lesson")

# alternate captcha-free route on page -> taken, user not asked
pg = Page(sels={"text=continue with google"})
check(setup.maybe_captcha(pg) is True and any("google" in c for c in pg.clicks),
      "captcha-free alternate route taken first, no user ask")

# teach -> ask -> user voice answer (transcribed) -> Julie enters
pg = Page(sels={"input[name*='captcha' i]", "button:has-text('Verify')"})
answers[:] = [{"value": "ab12"}]; prompts.clear()
check(setup.maybe_captcha(pg) is True and pg.filled == "ab12",
      "teach->ask->user voice answer entered by Julie, flow continues")
p1 = prompts[0][1]
check("Modata chinna ga nerpistha" in p1 and "Example, idhi nee prashna kaadhu" in p1
      and "A ante apple" in p1 and "Ippudu idhi ela solve cheyali cheppu" in p1
      and "Voice lo cheppina sare, chat lo type chesina sare" in p1,
      "teach first: what screen is, example different from challenge, then ask again")

# teach -> user typed how-to-solve in chat -> entered exactly as said
pg = Page(sels={"input[name*='captcha' i]", "button:has-text('Verify')"})
answers[:] = [{"value": "bus unna photo lu select cheyu"}]; prompts.clear()
check(setup.maybe_captcha(pg) is True and pg.filled == "bus unna photo lu select cheyu",
      "teach->user typed how-to-solve entered exactly as user said")

# raadhu first time -> teach once more simpler -> user answers -> continue
pg = Page(sels={"input[name*='captcha' i]", "button:has-text('Verify')"})
answers[:] = [{"value": "__cannot__"}, {"value": "xy99"}]; prompts.clear()
check(setup.maybe_captcha(pg) is True and pg.filled == "xy99" and len(prompts) == 2
      and "malli inka simple ga, vere vidhanam lo nerpistha" in prompts[1][1]
      and "idhi nee prashna kaadhu" in prompts[1][1],
      "raadhu -> teach once more simpler/different -> ask again -> continue")

# teach twice, still cannot -> fallback chain, resumable, Telugu
pg = Page()
answers[:] = [{"value": "__cannot__"}, {"value": "__cannot__"}]; prompts.clear()
try:
    setup.maybe_captcha(pg); check(False, "cannot-solve raises fallback")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback" and len(prompts) == 2
          and "chaduvu neeku addu kaakudadhu" in e.message and "aagipovu" in e.message,
          "teach twice -> still raadhu -> fallback chain, never dead-end")

# timeout twice -> teach again first, then fallback
pg = Page(); answers[:] = [{"timeout": True}, {"timeout": True}]; prompts.clear()
try:
    setup.maybe_captcha(pg); check(False, "timeout raises fallback")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback" and len(prompts) == 2,
          "timeout -> teach again -> timeout -> fallback chain")

# no captcha -> clear at once
pg = Page(visible=False)
check(setup.maybe_captcha(pg) is True and not pg.clicks, "no captcha -> clear")

# fallback faster than retry -> fallback at once, no wasted teach retry
pg = Page(); answers[:] = [{"value": "__cannot__"}]; prompts.clear()
try:
    setup.maybe_captcha(pg, fallback_est_s=10); check(False, "fast fallback raises")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback" and len(prompts) == 1,
          "fallback faster (10s < teach 45s) -> fallback at once, no wasted retry")

# false-pass guard: answer given but nowhere to enter -> NOT pass
pg = Page(sels=set()); answers[:] = [{"value": "ab12"}, {"value": "ab12"}]; prompts.clear()
try:
    setup.maybe_captcha(pg); check(False, "not-entered must not pass")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback" and not pg.filled,
          "false-pass guard: answer not entered = no pass claim")

# false-pass guard: entered but challenge still visible -> NOT pass
pg = Page(sels={"input[name*='captcha' i]"})  # no Verify button, stays visible
answers[:] = [{"value": "ab12"}, {"value": "ab12"}]; prompts.clear()
try:
    setup.maybe_captcha(pg); check(False, "still-visible must not pass")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback",
          "false-pass guard: entered but challenge still there = no pass")

print(f"\ncaptcha: {passes} PASS, {fails} FAIL")
sys.exit(1 if fails else 0)
