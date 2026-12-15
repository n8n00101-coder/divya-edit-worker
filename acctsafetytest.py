#!/usr/bin/env python3
"""Account-creation safety fixes (2026-12-15), fake pages only — no
network, no real account.

Proves:
  - identity: only user-provided name/company/username/DOB/phone are
    entered; nothing invented or derived from the email; a visible
    REQUIRED field the job lacks fails closed (SetupSafetyStop);
    no designated email fails closed before any ask;
  - checkboxes: marketing/newsletter/optional/remember-me/unlabelled
    boxes are never ticked; an explicitly labelled required terms box
    is ticked only with the job's recorded termsConsent, and without
    it the flow fails closed with nothing ticked;
  - captcha/Turnstile: pauses for the user, a Continue tap with the
    challenge still up fails closed, an uncheckable page fails closed,
    an invisible security iframe is not a challenge, and the
    Take-Control gate never counts a still-visible challenge as done;
  - disposable-mail jobs are refused by run_flow before any page load,
    and a SetupSafetyStop becomes a labelled no-retry failure;
  - OAuth: no first-account-row pick, no runner click on Allow/Authorize.
"""
import os, sys, types, inspect

os.environ.setdefault("WORKER_URL", "https://worker.invalid")
os.environ.setdefault("RUNNER_KEY", "test-runner-key")
os.environ.setdefault("JOB", "acctsafety01")
os.environ.setdefault("PROVIDER", "groq")
os.environ.setdefault("BROWSER_MODE", "ephemeral")
sys.modules["playwright"] = types.ModuleType("playwright")
sys.modules["playwright.sync_api"] = types.ModuleType("playwright.sync_api")
sys.modules["playwright.sync_api"].sync_playwright = lambda: None
_httpx = types.ModuleType("httpx")  # no network in this harness, ever
_httpx.get = _httpx.post = lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("no network in test"))
sys.modules["httpx"] = _httpx

import setup  # noqa: E402

FAILS = []
def check(cond, label):
    print(("PASS " if cond else "FAIL ") + label)
    if not cond:
        FAILS.append(label)

PROGRESS = []
setup.progress = lambda *a, **kw: PROGRESS.append((a, kw))

class El:
    def __init__(self, label="", required=False, visible=True, checked=False, value=""):
        self.label, self.visible, self.checked, self.value = label, visible, checked, value
        self.attrs = {"required": ""} if required else {}
        self.check_calls = 0
    def is_visible(self): return self.visible
    def is_checked(self): return self.checked
    def check(self, timeout=None): self.check_calls += 1; self.checked = True
    def fill(self, v, timeout=None): self.value = v
    def input_value(self): return self.value
    def get_attribute(self, n): return self.attrs.get(n)
    def evaluate(self, js): return self.label
    def count(self): return 1

class Loc:
    def __init__(self, els): self.els = els
    def count(self): return len(self.els)
    @property
    def first(self): return self.els[0]
    def nth(self, i): return self.els[i]

class Page:
    def __init__(self, sels=None, text="Sign up"):
        self.sels, self.text, self.url = sels or {}, text, "https://provider.invalid/signup"
    def locator(self, sel): return Loc(self.sels.get(sel, []))
    def inner_text(self, sel): return self.text
    def wait_for_timeout(self, ms): pass

def raises_wall(fn, wall):
    try:
        fn()
        return False
    except setup.SetupSafetyStop as e:
        return e.wall == wall

# ---------------- identity: user-provided only ----------------
name, first, last, company, uname = El(), El(), El(), El(), El()
page = Page({"input[name='name']": [name], "input[autocomplete='given-name']": [first],
             "input[autocomplete='family-name']": [last],
             "input[name*='company' i]": [company], "input[name*='username' i]": [uname]})
setup._fill_identity_fields(page, {"email": "person@realmail.in", "userName": "Test User"})
check((name.value, first.value, last.value) == ("Test User", "Test", "User"),
      "identity: name fields get the user's own name")
check(company.value == "" and uname.value == "",
      "identity: optional company/username stay empty — no 'Julie', no email-derived handle")

check(raises_wall(lambda: setup._fill_identity_fields(
        Page({"input[name='name']": [El(required=True)]}), {"email": "p@realmail.in"}),
        "identity-missing:name"),
      "identity: required name the job lacks fails closed")
check(raises_wall(lambda: setup._fill_identity_fields(
        Page({"input[autocomplete='family-name']": [El(required=True)]}),
        {"email": "p@realmail.in", "userName": "Single"}), "identity-missing:last-name"),
      "identity: a one-word name never invents a last name")
check(raises_wall(lambda: setup._fill_identity_fields(
        Page({"input[autocomplete='bday']": [El(required=True)]}),
        {"email": "p@realmail.in", "userName": "Test User"}), "identity-missing:date-of-birth"),
      "identity: required DOB the job lacks fails closed")
dob = El(required=True)
setup._fill_identity_fields(Page({"input[autocomplete='bday']": [dob]}),
                            {"userName": "Test User", "userDob": "2001-02-03"})
check(dob.value == "2001-02-03", "identity: a user-provided DOB is entered as given")
check(raises_wall(lambda: setup._fill_identity_fields(
        Page({"input[name*='username' i]": [El(required=True)]}),
        {"email": "p@realmail.in", "userName": "Test User"}), "identity-missing:username"),
      "identity: required username is never derived from the email")
check(setup.creation_identity(Page(), {"userName": "Test User"}) == {"missing": "email"},
      "identity: no designated email fails closed before any ask")

# ---------------- checkboxes ----------------
T = setup._is_required_terms
check(T("I agree to the Terms of Service", True) and T("Accept the terms and conditions *", False)
      and T("You must agree to the terms", False),
      "terms: explicit required terms labels recognised")
check(not T("I agree to the Terms of Service", False),
      "terms: a terms label with no required marker is not auto-ticked")
for label in ("Email me marketing offers", "Subscribe to our newsletter",
              "I agree to receive promotional emails", "Remember me",
              "Optional: agree to the terms of service", "Share my data with partners",
              "I agree to the terms and receive product updates", "", "Continue"):
    check(not T(label, True), f"terms: never a terms box: {label!r}")

def boxes():
    m = El("Email me marketing offers", required=True)
    r = El("Remember me")
    u = El("")
    t = El("I agree to the Terms of Service", required=True)
    return m, r, u, t, Page({"input[type='checkbox']": [m, r, u, t]})

m, r, u, t, page = boxes()
check(raises_wall(lambda: setup.tick_consent(page, {"email": "p@realmail.in"}), "terms-consent-missing"),
      "checkbox: required terms without recorded consent fails closed")
check(not any(e.checked for e in (m, r, u, t)), "checkbox: nothing at all was ticked")
m, r, u, t, page = boxes()
check(setup.tick_consent(page, {"termsConsent": True}) is True and t.checked
      and not any(e.checked for e in (m, r, u)),
      "checkbox: with consent, ONLY the required terms box is ticked")
check(setup.tick_consent(Page({"input[type='checkbox']": [El("Subscribe to our newsletter", required=True)]}),
                         {"termsConsent": True}) is False,
      "checkbox: a lone marketing box is never the fallback")

# ---------------- captcha / Turnstile: fail closed ----------------
turn = Page({"[class*='cf-turnstile']": [El()]}, text="Sign up")
setup.wait_pause = lambda: False  # user tapped Continue, challenge still up
check(raises_wall(lambda: setup.maybe_captcha(turn), "captcha:unresolved"),
      "captcha: Turnstile still showing after Continue fails closed (raised, not ignorable)")
check(any(a and a[0] == "paused" for a, kw in PROGRESS), "captcha: the user was paused for first")

clearing = Page({"iframe[src*='recaptcha']": [El()]}, text="Sign up")
def user_solves():
    clearing.sels = {}
    return False
setup.wait_pause = user_solves
check(setup.maybe_captcha(clearing) is True, "captcha: user-completed challenge lets the flow continue")

setup.wait_pause = lambda: True  # user stopped the job
check(setup.maybe_captcha(Page({"iframe[src*='hcaptcha']": [El()]})) is False,
      "captcha: a stopped job returns False, never proceeds")
check(setup.maybe_captcha(Page({"iframe[src*='hcaptcha']": [El(visible=False)]})) is True,
      "captcha: an invisible security iframe is not a challenge")
setup.wait_pause = lambda: False
check(raises_wall(lambda: setup.maybe_captcha(Page({}, text="Verify you are human to continue")),
                  "captcha:unresolved"),
      "captcha: challenge text alone also fails closed")

class DeadPage(Page):
    def locator(self, sel): raise RuntimeError("page gone")
    def inner_text(self, sel): raise RuntimeError("page gone")
check(raises_wall(lambda: setup.maybe_captcha(DeadPage()), "captcha:check-failed"),
      "captcha: an uncheckable page fails closed, never reads as clear")

setup.take_control = lambda page, job, cfg: True
check(setup.await_captcha_gate(Page({"iframe[src*='recaptcha']": [El()]}), {}, {}, "captcha?") is False,
      "captcha gate: Take Control ending with the challenge up is not success")

# ---------------- disposable mail + run_flow labelling ----------------
check(setup._disposable_email("x@mailinator.com") and setup._disposable_email("X@YopMail.com")
      and not setup._disposable_email("person@realmail.in") and not setup._disposable_email(""),
      "disposable: throwaway domains recognised, real address untouched")

class NoLoadPage(Page):
    def goto(self, *a, **kw): raise AssertionError("page must not load")
res = setup.run_flow(NoLoadPage(), {"flow": "email", "email": "x@mailinator.com", "pass": "p"},
                     {"name": "Prov", "url": "https://provider.invalid/signup", "flow": "email"})
check(res["status"] == "failed" and res["extra"].get("wall") == "disposable-email"
      and res["extra"].get("no_retry") is True,
      "disposable: run_flow refuses the job before any signup page loads")

setup.flow_google = lambda page, job, cfg: (_ for _ in ()).throw(
    setup.SetupSafetyStop("captcha:unresolved", "challenge still up"))
res = setup.run_flow(Page(), {"flow": "google", "email": "p@realmail.in"},
                     {"name": "Prov", "url": "https://provider.invalid", "flow": "google"})
check(res["status"] == "failed" and res["extra"].get("wall") == "captcha:unresolved"
      and res["extra"].get("no_retry") is True,
      "run_flow: a safety stop is a labelled no-retry failure, not a generic error")

# ---------------- OAuth Yes prompt / account chooser ----------------
src = inspect.getsource(setup._oauth_try_door)
check("rows.first" not in src and "[data-email]" not in src.replace("[data-email='", ""),
      "oauth: no first-account-row pick when the job email is not offered")
check("#submit_approve_access" not in src and "click(page, [\"button:has-text('Authorize')\"" not in src
      and "button:has-text('Allow')" not in src,
      "oauth: the runner never clicks Allow/Authorize/Confirm on a consent screen")
check(src.count("pause_for_signin") >= 2, "oauth: Google and GitHub consent both pause for the user")

whole = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "setup.py"), encoding="utf-8").read()
check("faster-whisper" not in whole and "audio-first" not in whole,
      "source: no captcha audio-solver path or claim remains")
check('], "Julie")' not in whole, "source: no invented 'Julie' identity fill remains")

print()
if FAILS:
    print(f"acctsafetytest: {len(FAILS)} FAIL"); sys.exit(1)
print("acctsafetytest: ALL PASS")
