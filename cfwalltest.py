#!/usr/bin/env python3
"""v129 (2026-12-07, blind backup chain): the Cloudflare dashboard entry
wall must PAUSE for Take Control instead of failing fast.

The v68 entry wall check in run_flow pre-loads the provider URL; on a
persistent "Just a moment" wall it failed fast (no_retry) before
flow_cloudflare's own sign-in pause could ever run — so a backup-server
provision died in ~11s with no way for the user to Take Control.

Proves (fake page + fake Worker + fake clock, no network, no browser):
  1. cloudflare + wall -> a paused-signin progress is posted (job
     paused, chain live), NO fail-fast; after the simulated user
     solves the wall + taps Continue, run_flow proceeds INTO
     flow_cloudflare.
  2. other providers keep the fail-fast: email (groq) + wall -> failed
     with no_retry + wall marker, NO pause posted.
  3. a pause that outlives its budget raises PauseExpired through
     run_flow (labelled paused-signin fail) and does NOT fall through
     into flow_cloudflare on a walled page (the `except PauseExpired:
     raise` guard in the entry check).
  4. a user Stop during the pause returns stopped, flow not entered.
"""
import os, sys, types, time

os.environ.setdefault("WORKER_URL", "https://worker.invalid")
os.environ.setdefault("RUNNER_KEY", "test-runner-key")
os.environ.setdefault("JOB", "cfwalljob0001")
os.environ.setdefault("PROVIDER", "cloudflare")
os.environ.setdefault("BROWSER_MODE", "profile")

sys.modules["playwright"] = types.ModuleType("playwright")
sys.modules["playwright.sync_api"] = types.ModuleType("playwright.sync_api")
sys.modules["playwright.sync_api"].sync_playwright = lambda: None

import setup  # noqa: E402

FAILS = []
def check(cond, label):
    print(("PASS " if cond else "FAIL ") + label)
    if not cond:
        FAILS.append(label)

# ---------------- fake clock ----------------
class Clock:
    def __init__(self): self.t = 1_700_000_000.0
    def time(self): return self.t
    def sleep(self, s):
        try: self.t += min(float(s or 0), 30)
        except Exception: pass
CLOCK = Clock()
time.time, time.sleep = CLOCK.time, CLOCK.sleep

# ---------------- fake Worker (httpx stub) ----------------
PROGRESS, RESULTS = [], []
JOBREC = {}
# user behaviour per scenario: "resume" (solve wall + Continue after the
# pause posts), "ignore" (never act), "stop" (Stop the job mid-pause)
SIM = {"mode": "resume", "polls": 0}

class Resp:
    def __init__(self, code=200, data=None):
        self.status_code = code; self._d = data or {}
    def json(self): return self._d
    @property
    def text(self): return ""

def fake_get(url, **kw):
    if "/api/setup/runner/job" in url:
        SIM["polls"] += 1
        paused_posted = any(p.get("state") == "paused" for p in PROGRESS)
        if paused_posted and JOBREC.get("state") == "running":
            JOBREC["state"] = "paused"  # Worker flips the job paused
        if SIM["mode"] == "resume" and paused_posted and SIM["polls"] >= 2:
            JOBREC["state"] = "running"  # user solved the wall + Continue
        elif SIM["mode"] == "stop" and paused_posted:
            JOBREC["state"] = "stopped"
        return Resp(200, {"job": dict(JOBREC)})
    return Resp(404)

def fake_post(url, **kw):
    data = kw.get("json") or {}
    if "/runner/progress" in url: PROGRESS.append(data)
    elif "/runner/result" in url: RESULTS.append(data)
    return Resp(200, {"ok": True})

setup.httpx.get, setup.httpx.post = fake_get, fake_post

def reset(mode="resume"):
    PROGRESS.clear(); RESULTS.clear()
    SIM["mode"] = mode; SIM["polls"] = 0
    JOBREC.clear()
    JOBREC.update({"job": os.environ["JOB"], "provider": "cloudflare",
                   "email": "blindworld632@gmail.com", "pass": "Chain-Pass-123",
                   "userName": "Arjun", "noAccountCreate": True,
                   "state": "running"})
    setup._CUR["page"] = None

# ---------------- fake page ----------------
class NullLocator:
    def count(self): return 0
    @property
    def first(self): return self
    def is_visible(self): return False

class FakePage:
    """Walled while walled=True (title 'Just a moment'); the simulated
    user clears it by flipping walled=False (Take Control solve)."""
    def __init__(self):
        self.walled = True
        self.url = "about:blank"
        self.frames = []
    def goto(self, url, wait_until=None, timeout=None):
        self.url = url
        return None
    def title(self):
        return "Just a moment | Cloudflare" if self.walled else "Cloudflare — Sign up"
    def wait_for_timeout(self, ms): pass
    def locator(self, sel): return NullLocator()
    def screenshot(self, **kw): return b""
    def content(self): return "Just a moment" if self.walled else "Sign up"
    def evaluate(self, *a, **k): return None

def cf_job():
    return {"job": os.environ["JOB"], "provider": "cloudflare",
            "email": JOBREC["email"], "pass": JOBREC["pass"],
            "userName": "Arjun", "noAccountCreate": True}

# flow_cloudflare is stubbed with an entry recorder: the test proves
# run_flow PROCEEDS INTO it (its own sign-in/token/deploy steps are
# covered by the live flow, not by this entry-gate test).
CF_CALLS = []
_real_cf = setup.flow_cloudflare
def fake_cf(page, job, cfg):
    CF_CALLS.append({"url": page.url, "walled": page.walled})
    return {"status": "done", "key": "fake-cf-key", "extra": {"created": True}}
setup.flow_cloudflare = fake_cf

# user solves the wall when the job flips back to running
CURRENT_PAGE = [None]
def fake_get_solve(url, **kw):
    r = fake_get(url, **kw)
    if SIM["mode"] == "resume" and JOBREC.get("state") == "running" \
            and any(p.get("state") == "paused" for p in PROGRESS) \
            and CURRENT_PAGE[0] is not None:
        CURRENT_PAGE[0].walled = False
    return r
setup.httpx.get = fake_get_solve

# ---------------- 1. cloudflare wall -> pause -> Continue -> flow ----------------
reset("resume")
PAGE = FakePage()
CURRENT_PAGE[0] = PAGE
setup._CUR["page"] = PAGE
CF_CALLS.clear()
res = setup.run_flow(PAGE, cf_job(), dict(setup.FLOWS["cloudflare"]))
paused = [p for p in PROGRESS if p.get("state") == "paused"]
check(any(p.get("status") == "paused-signin" and p.get("reason") == "signin" for p in paused),
      "cf wall: a paused-signin progress is posted (job paused, chain live)")
check(any("Take Control" in str(p.get("message") or "") for p in paused),
      "cf wall: the pause tells the user to Take Control + solve the challenge")
check(len(CF_CALLS) == 1 and CF_CALLS[0]["walled"] is False,
      "cf wall: after Continue with the wall cleared, run_flow proceeds into flow_cloudflare")
check(res.get("status") == "done",
      f"cf wall: result is the flow's done, not a fail-fast (got {res.get('status')})")
check("wall" not in (res.get("extra") or {}),
      "cf wall: no wall fail-fast marker on the result")

# ---------------- 2. other providers keep the fail-fast ----------------
reset("resume")
PAGE2 = FakePage()
CURRENT_PAGE[0] = PAGE2
setup._CUR["page"] = PAGE2
CF_CALLS.clear()
job2 = {"job": os.environ["JOB"], "provider": "groq", "email": "user@example.com",
        "pass": "Chain-Pass-123", "userName": "Test"}
res2 = setup.run_flow(PAGE2, job2, dict(setup.FLOWS["groq"]))
check(res2.get("status") == "failed" and (res2.get("extra") or {}).get("no_retry") is True
      and (res2.get("extra") or {}).get("wall") == "just a moment",
      "email wall: still fails fast with no_retry + wall marker")
check(not any(p.get("state") == "paused" for p in PROGRESS),
      "email wall: no pause is posted for other providers")
check(not CF_CALLS, "email wall: flow_cloudflare is not entered")

# ---------------- 3. pause budget expiry -> labelled fail, no fall-through ----------------
reset("ignore")
PAGE3 = FakePage()
CURRENT_PAGE[0] = PAGE3
setup._CUR["page"] = PAGE3
CF_CALLS.clear()
res3 = setup.run_flow(PAGE3, cf_job(), dict(setup.FLOWS["cloudflare"]))
check(res3.get("status") == "failed" and "paused-signin" in str(res3.get("error") or ""),
      "cf wall expiry: over-budget pause fails labelled paused-signin")
check((res3.get("extra") or {}).get("no_retry") is True,
      "cf wall expiry: labelled fail carries no_retry (chain advances)")
check(not CF_CALLS,
      "cf wall expiry: PauseExpired is NOT swallowed — flow_cloudflare never runs on a walled page")
check(PAGE3.walled is True, "cf wall expiry: the wall was still up when the budget expired")

# ---------------- 4. user Stop during the pause ----------------
reset("stop")
PAGE4 = FakePage()
CURRENT_PAGE[0] = PAGE4
setup._CUR["page"] = PAGE4
CF_CALLS.clear()
res4 = setup.run_flow(PAGE4, cf_job(), dict(setup.FLOWS["cloudflare"]))
check(res4.get("status") == "stopped",
      f"cf wall stop: user Stop during the pause returns stopped (got {res4.get('status')})")
check(not CF_CALLS, "cf wall stop: flow_cloudflare is not entered after Stop")

setup.flow_cloudflare = _real_cf

print()
if FAILS:
    print(f"cfwalltest: {len(FAILS)} FAILURES: {FAILS}")
    sys.exit(1)
print("cfwalltest: all checks passed")
