#!/usr/bin/env python3
"""Token-first drop point (2026-12-07, blind backup chain): the saved
Cloudflare token never reached flow_cloudflare's token branch.

Root cause: run_flow's v68 entry-wall check loads the Cloudflare
sign-up page and PAUSES for Take Control on ANY wall — BEFORE
flow_cloudflare ever runs. In the GitHub runner the dashboard wall is
essentially always up ("Just a moment"), so a token-carrying job paused
at google-signin ~2.5 min after provision with zero token-path
activity (live jobs ef8809c42d653f0ba119 and 961dfa7020f88778e05c).
The attach (setupStartNext -> setupjob record) and the fetch
(setup/runner/job -> get_job) both carry cfToken intact — the entry
wall is the drop point. The fix: when the job carries a saved token
for a no-account-create cloudflare run, run_flow skips the entry-wall
check and goes straight to flow_cloudflare, whose token branch
deploys API-only. If the token is invalid or its account is already
in the pool, the branch falls through to the normal sign-in path.

Proves (fake page + fake Worker + fake clock, no network, no browser):
  1. token job + wall, user ignores -> POST-FIX: the token deploy
     runs, NO pause is posted, the browser is never loaded.
     PRE-FIX (negative control): a paused-signin is posted, the
     pause budget expires, the deploy is NEVER called, the token is
     NEVER verified.
  2. token job + no wall -> the deploy runs (the token branch works
     when reached; the wall, not the branch, was the blocker).
  3. no-token job + wall, user ignores -> pause + labelled
     paused-signin fail, no deploy (the sign-in path is unchanged).
  4. token job + verify fails -> falls through to the sign-in path
     (a "signin" progress is posted), no deploy. On the walled page
     the sign-in path then aborts via the v68 progress wall-guard
     (fail-fast wall error) — pre-existing flow_cloudflare behaviour
     for a walled sign-in, not a deploy.
  5. token job + account already in the pool -> RE-BIND (2026-12-07):
     the deploy runs anyway (re-binds the stripped KV binding), NO
     pause, browser never loaded, result done. A push to main triggers
     GitHub auto-deploy, which strips the KV binding and leaves the
     server 503 while the pool entry survives — only a re-deploy heals
     it, so the token branch must not skip an already-pooled account.
The dummy token below is NOT a real secret.
"""
import os, sys, types, time

os.environ.setdefault("WORKER_URL", "https://worker.invalid")
os.environ.setdefault("RUNNER_KEY", "test-runner-key")
os.environ.setdefault("JOB", "cfwalltokjob001")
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
SIM = {"mode": "ignore", "polls": 0}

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
        return Resp(200, {"job": dict(JOBREC)})
    return Resp(404)

def fake_post(url, **kw):
    data = kw.get("json") or {}
    if "/runner/progress" in url: PROGRESS.append(data)
    elif "/runner/result" in url: RESULTS.append(data)
    return Resp(200, {"ok": True})

setup.httpx.get, setup.httpx.post = fake_get, fake_post

# ---------------- fake page ----------------
class NullLocator:
    def count(self): return 0
    @property
    def first(self): return self
    def is_visible(self): return False

class FakePage:
    """Walled while walled=True (title 'Just a moment'); goto is
    recorded so the test can prove the browser was (not) loaded."""
    def __init__(self):
        self.walled = True
        self.url = "about:blank"
        self.gotos = []
    def goto(self, url, wait_until=None, timeout=None):
        self.url = url
        self.gotos.append(url)
        return None
    def title(self):
        return "Just a moment | Cloudflare" if self.walled else "Cloudflare — Sign up"
    def wait_for_timeout(self, ms):
        time.sleep((ms or 0) / 1000.0)
    def locator(self, sel): return NullLocator()
    def screenshot(self, **kw): return b""
    def content(self): return "Just a moment" if self.walled else "Sign up"
    def evaluate(self, *a, **k): return None

# ---------------- stubs for the token branch's API calls ----------------
TOKEN = "cf-test-" + "t" * 32  # dummy token, NOT a real secret
ACCT = "acct-test-123"
VERIFY = {"ok": True}
VERIFY_CALLS, ACCT_CALLS, DEPLOY_CALLS = [], [], []

def fake_verify(token):
    VERIFY_CALLS.append(token)
    return VERIFY["ok"]
def fake_acct(token):
    ACCT_CALLS.append(token)
    return ACCT
def fake_deploy(job, token, account_id, missing):
    DEPLOY_CALLS.append({"token": token, "account": account_id, "missing": missing})
    return setup._ok(key=token, extra={"account_id": account_id,
                                        "server_url": "https://divya.testacct.workers.dev"})
setup.cf_verify_token = fake_verify
setup.cf_get_account_id = fake_acct
setup._cf_deploy_and_seed = fake_deploy

# ---------------- job fixture: exactly the record setupStartNext builds
# for a server provision (provider cloudflare, flow "token",
# noAccountCreate True, cfToken attached, poolAccountIds []) --------
def cf_job(with_token=True, pool=None):
    job = {"job": os.environ["JOB"], "user": "u_f9aa32d44d5b3cc6b710d8de",
           "provider": "cloudflare", "site": "dash.cloudflare.com",
           "url": "https://dash.cloudflare.com/sign-up", "flow": "token",
           "email": "blindworld632@gmail.com", "pass": "Chain-Pass-123",
           "chain": ["cloudflare"], "browser": "profile",
           "userName": "Arjun", "userPhone": "", "doorBlocked": False,
           "serverOnly": True, "noAccountCreate": True, "seed": None,
           "poolAccountIds": list(pool or []),
           "state": "queued", "step": "starting", "note": "",
           "at": 1700000000000, "upd": 1700000000000}
    if with_token:
        job["cfToken"] = TOKEN
    return job

def reset(job):
    PROGRESS.clear(); RESULTS.clear()
    VERIFY_CALLS.clear(); ACCT_CALLS.clear(); DEPLOY_CALLS.clear()
    SIM["mode"] = "ignore"; SIM["polls"] = 0
    VERIFY["ok"] = True
    JOBREC.clear()
    JOBREC.update(dict(job))
    JOBREC["state"] = "running"
    setup._CUR["page"] = None
    # Fresh-process state: a real setup run is a fresh process, so the
    # v68 wall clock (_CUR["wall_since"]) never leaks across runs. The
    # rig runs several cases in one process — without this, a wall
    # stamped in an earlier case makes a later token-branch progress()
    # raise WallHit, which is a rig artefact, not the code's behaviour.
    setup._CUR["wall_since"] = None

def paused_notes():
    return [str(p.get("message") or "") for p in PROGRESS if p.get("state") == "paused"]

def run(job, walled=True):
    PAGE = FakePage()
    PAGE.walled = walled
    setup._CUR["page"] = PAGE
    return setup.run_flow(PAGE, job, dict(setup.FLOWS["cloudflare"])), PAGE

# ---------------- 1. token job + wall, user ignores ----------------
reset(cf_job())
res1, page1 = run(cf_job())
check(len(DEPLOY_CALLS) == 1 and DEPLOY_CALLS[0]["token"] == TOKEN
      and DEPLOY_CALLS[0]["account"] == ACCT,
      "token+wall: the saved-token deploy runs with the token + account")
check(len(VERIFY_CALLS) == 1 and VERIFY_CALLS[0] == TOKEN,
      "token+wall: the token is verified before the deploy")
check(not any(p.get("state") == "paused" for p in PROGRESS),
      "token+wall: NO pause is posted (nothing for the user to do)")
check(not page1.gotos,
      "token+wall: the browser is never loaded (no sign-up page, no wall)")
check(res1.get("status") == "done",
      f"token+wall: result is the deploy's done (got {res1.get('status')})")

# ---------------- 2. token job + no wall ----------------
reset(cf_job())
res2, page2 = run(cf_job(), walled=False)
check(len(DEPLOY_CALLS) == 1,
      "token+nowall: the deploy runs (the token branch works when reached)")
check(not any(p.get("state") == "paused" for p in PROGRESS),
      "token+nowall: no pause is posted")
check(res2.get("status") == "done",
      f"token+nowall: result is done (got {res2.get('status')})")

# ---------------- 3. no-token job + wall, user ignores ----------------
reset(cf_job(with_token=False))
res3, page3 = run(cf_job(with_token=False))
check(not DEPLOY_CALLS and not VERIFY_CALLS,
      "notoken+wall: no deploy and no verify without a token")
check(any("Cloudflare security wall" in n for n in paused_notes()),
      "notoken+wall: the entry wall still pauses for Take Control")
check(res3.get("status") == "failed" and "paused-signin" in str(res3.get("error") or ""),
      "notoken+wall: over-budget pause fails labelled paused-signin")

# ---------------- 4. token job + verify fails -> sign-in path ----------------
# The token branch fails verify, so flow_cloudflare falls through to
# its sign-in path (a "signin" progress is posted). On the walled page
# the v68 progress wall-guard then aborts with a fail-fast wall error
# (pre-existing flow_cloudflare behaviour for a walled sign-in) — the
# entry-wall pause must NOT have fired, and nothing deploys.
reset(cf_job())
VERIFY["ok"] = False
res4, page4 = run(cf_job())
check(not DEPLOY_CALLS,
      "badtoken+wall: an unverifiable token never deploys")
check(any(p.get("step") == "signin" for p in PROGRESS),
      "badtoken+wall: the fall-through reaches the sign-in path")
check(not any("Cloudflare security wall" in n for n in paused_notes()),
      "badtoken+wall: the entry-wall pause did NOT fire (fix skipped it)")
check(res4.get("status") == "failed",
      f"badtoken+wall: the walled sign-in fails honestly without deploying (got {res4.get('status')})")

# ---------------- 5. token job + account already in the pool -> RE-BIND
# (2026-12-07): the deploy runs anyway — a GitHub auto-deploy strips
# the KV binding (server 503, pool entry survives), so only a re-deploy
# heals it. The token branch must not skip an already-pooled account.
reset(cf_job(pool=[ACCT]))
res5, page5 = run(cf_job(pool=[ACCT]))
check(len(DEPLOY_CALLS) == 1 and DEPLOY_CALLS[0]["token"] == TOKEN
      and DEPLOY_CALLS[0]["account"] == ACCT,
      "pooled+wall: the re-bind deploy runs with the token + account")
check(len(VERIFY_CALLS) == 1 and VERIFY_CALLS[0] == TOKEN,
      "pooled+wall: the token is verified before the re-bind")
check(not any(p.get("state") == "paused" for p in PROGRESS),
      "pooled+wall: NO pause is posted (nothing for the user to do)")
check(not page5.gotos,
      "pooled+wall: the browser is never loaded (no sign-up page, no wall)")
check(res5.get("status") == "done",
      f"pooled+wall: result is the deploy's done (got {res5.get('status')})")

print()
if FAILS:
    print(f"cfwalltokentest: {len(FAILS)} FAILURES: {FAILS}")
    sys.exit(1)
print("cfwalltokentest: all checks passed")
