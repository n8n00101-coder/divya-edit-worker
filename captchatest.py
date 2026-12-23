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
def fake_await(page, kind, prompt, attempt=1, **kw):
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
pg = Page(sels=set()); answers[:] = [{"value": "ab12"}] * 4; prompts.clear()
try:
    setup.maybe_captcha(pg); check(False, "not-entered must not pass")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback" and not pg.filled,
          "false-pass guard: answer not entered = no pass claim")

# false-pass guard: entered but challenge still visible -> NOT pass
pg = Page(sels={"input[name*='captcha' i]"})  # no Verify button, stays visible
answers[:] = [{"value": "ab12"}] * 4; prompts.clear()
try:
    setup.maybe_captcha(pg); check(False, "still-visible must not pass")
except setup.SetupSafetyStop as e:
    check(e.wall == "captcha:fallback",
          "false-pass guard: entered but challenge still there = no pass")


# dec22 wall-B: grid question shown in prompt + user tile numbers entered
class FrameLoc:
    def __init__(self, fr, sel): self.fr = fr; self.sel = sel
    @property
    def first(self): return self
    def count(self): return self.fr.tiles if "task-image" in self.sel else (1 if "Verify" in self.sel else 0)
    def is_visible(self): return True
    def nth(self, i):
        outer = self
        class N:
            def click(self, timeout=None): outer.fr.clicks.append(i + 1)
        return N()
    def click(self, timeout=None): self.fr.clicks.append("verify")
class Frame:
    url = "https://newassets.hcaptcha.com/captcha/v1/challenge"
    def __init__(self): self.tiles = 9; self.clicks = []
    def inner_text(self, sel): return "Please select all images with a bus. Verify"
    def locator(self, sel): return FrameLoc(self, sel)
pg = Page(sels=set()); pg.frames = [Frame()]
# grid clears after user numbers entered: simulate via inner_text flip
orig_click = FrameLoc.click
answers[:] = [{"value": "1 4 7"}]; prompts.clear()
# make page clear once verify clicked
class GridPage(Page):
    pass
pg2 = GridPage(sels=set()); fr = Frame(); pg2.frames = [fr]
def grid_inner(sel):
    return "welcome" if "verify" in fr.clicks else "verify you are human"
pg2.inner_text = grid_inner
check(setup.maybe_captcha(pg2) is True and fr.clicks == [1, 4, 7, "verify"],
      "grid: user tile numbers 1 4 7 clicked exactly + verify, flow continues")
check("Screen lo unna prashna" in prompts[0][1] and "bus" in prompts[0][1]
      and "1 4 7" in prompts[0][1],
      "grid: real question + how-to-answer numbers shown in chat prompt")

# checkbox: user chat instruction enters tap; no instruction = no entry
class CbFrame:
    url = "https://challenges.cloudflare.com/turnstile"
    def __init__(self): self.clicks = []
    def inner_text(self, sel): return "Verify you are human"
    def locator(self, sel):
        outer = self
        class L:
            @property
            def first(self): return self
            def count(self): return 1 if sel == "body" else 0
            def is_visible(self): return True
            def click(self, timeout=None): outer.clicks.append(sel)
        return L()
pg3 = Page(sels=set()); cbf = CbFrame(); pg3.frames = [cbf]
pg3.inner_text = lambda sel: "welcome" if cbf.clicks else "verify you are human"
answers[:] = [{"value": "box tap cheyyi"}]; prompts.clear()
check(setup.maybe_captcha(pg3) is True and cbf.clicks == ["body"],
      "checkbox: user 'box tap cheyyi' instruction entered, flow continues")
check("box tap cheyyi" in prompts[0][1], "checkbox: teach prompt names box + chat instruction")

# user cleared it themselves on live screen -> resume, no chat answer needed
pg4 = Page(sels=set()); answers[:] = [{"value": "__cleared__"}]; prompts.clear()
check(setup.maybe_captcha(pg4) is True, "live-screen own tap cleared -> resume")


# drag puzzle: classified drag, user drag numbers entered exactly
class DragFrame:
    url = "https://newassets.hcaptcha.com/captcha/v1/challenge"
    def inner_text(self, sel): return "Drag the letter to the place where it fits Skip"
    def locator(self, sel):
        class L:
            @property
            def first(self): return self
            def count(self): return 0
            def is_visible(self): return False
        return L()
class Mouse:
    def __init__(self): self.events = []
    def move(self, x, y, steps=None): self.events.append(("move", x, y))
    def down(self): self.events.append(("down",))
    def up(self): self.events.append(("up",))
pg5 = Page(sels=set()); pg5.frames = [DragFrame()]; pg5.mouse = Mouse()
pg5.viewport_size = {"width": 1000, "height": 500}
pg5.inner_text = lambda sel: "welcome" if ("up",) in pg5.mouse.events else "verify you are human"
answers[:] = [{"value": "drag 80 40 55 45"}]; prompts.clear()
check(setup.maybe_captcha(pg5) is True
      and pg5.mouse.events == [("move", 800.0, 200.0), ("down",), ("move", 550.0, 225.0), ("up",)],
      "drag: user drag numbers entered exactly, flow continues")
check("drag check" in prompts[0][1] and "Drag the letter" in prompts[0][1],
      "drag: real question + drag how-to shown in chat prompt")


# point check: classified point, user point numbers entered exactly
class PointFrame:
    url = "https://newassets.hcaptcha.com/captcha/v1/challenge"
    def inner_text(self, sel): return "Find the item powered by electricity Skip"
    def locator(self, sel):
        class L:
            @property
            def first(self): return self
            def count(self): return 0
            def is_visible(self): return False
        return L()
pg6 = Page(sels=set()); pg6.frames = [PointFrame()]; pg6.mouse = Mouse()
pg6.mouse.clicks = []
pg6.mouse.click = lambda x, y: pg6.mouse.clicks.append((x, y))
pg6.viewport_size = {"width": 1000, "height": 500}
pg6.inner_text = lambda sel: "welcome" if pg6.mouse.clicks else "verify you are human"
answers[:] = [{"value": "point 60 55"}]; prompts.clear()
check(setup.maybe_captcha(pg6) is True and pg6.mouse.clicks == [(600.0, 275.0)],
      "point: user point numbers entered exactly, flow continues")
check("vastu ni tap" in prompts[0][1] and "powered by electricity" in prompts[0][1],
      "point: real question + tap-object teach shown in chat prompt")

# dec24 loop0134: runner-budget cap — captcha extension/wait must fit
# inside the external kill (NewsAPI local 600s timeout124 root)
import time as _t
setup.RUNNER_BUDGET_S = 600
setup._RUNNER_START[0] = _t.time() - 500  # 100s of runner left
setup._PROVIDER_DEADLINE[0] = _t.time() + 420
check(setup._capped_wait_s(900) <= 85,
      "runner cap: 900s ask capped to runner-left minus reserve")
setup.RUNNER_BUDGET_S = 0
setup._PROVIDER_DEADLINE[0] = 0.0
check(setup._capped_wait_s(900) == 900,
      "runner cap: no budget armed = requested unchanged (rigs/GH)")

print(f"\ncaptcha: {passes} PASS, {fails} FAIL")
sys.exit(1 if fails else 0)
