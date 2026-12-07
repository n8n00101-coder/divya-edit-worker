#!/usr/bin/env python3
"""Re-bind regression (2026-12-07, blind backup chain): re-provisioning
an already-pooled Cloudflare account could not re-deploy, so a backup
server stripped by GitHub auto-deploy stayed 503.

Root cause: flow_cloudflare's token branch skipped the deploy when the
token's account was already in the pool (`if _acct and _acct not in
_pool`) and fell through to the browser sign-in path — which then hit
the Cloudflare wall in the runner and failed (live job
c6ae006667c6eb79c151, setup run 47879040486: "Cloudflare security wall
(just a moment)"). The fall-through assumed an already-pooled account
needed a DIFFERENT account's sign-in; in reality a push to main
triggers GitHub auto-deploy on the backup Worker, which redeploys from
wrangler.toml WITHOUT the KV binding and strips it — the server goes
503 while the pool entry survives (live 2026-12-07: blind's backup,
PR #232/#233 merges). Only a re-deploy heals it.

The fix: when the token verifies and yields an account id, deploy via
_cf_deploy_and_seed anyway — whether or not the account is already in
the pool. The re-deploy is idempotent: cf_deploy_worker reuses the
existing julie-kv namespace (found by title, data preserved) and the
pool entry is keyed by base (serversRegister dedupes by base), so no
duplicate registration. Only a missing/invalid token falls through to
the sign-in path.

Proves (fake page + fake Worker + fake clock, no network, no browser):
  1. token valid + account ALREADY in pool -> _cf_deploy_and_seed IS
     called and the result is done (the new behaviour).
  2. token valid + account NOT in pool -> deploy called, done
     (existing behaviour, unchanged).
  3. invalid token -> falls through to the sign-in path, no deploy
     (existing behaviour, unchanged).
  4. already pooled + deploy fails -> honest fail naming the deploy
     error (not a wall fail, not a silent pass).
The dummy token below is NOT a real secret.
"""
import os, sys, types, time

os.environ.setdefault("WORKER_URL", "https://worker.invalid")
os.environ.setdefault("RUNNER_KEY", "test-runner-key")
os.environ.setdefault("JOB", "cfrebindjob001")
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
DEPLOY = {"fail": False, "err": "Worker script upload failed: test deploy error"}
VERIFY_CALLS, ACCT_CALLS, DEPLOY_CALLS = [], [], []

def fake_verify(token):
    VERIFY_CALLS.append(token)
    return VERIFY["ok"]
def fake_acct(token):
    ACCT_CALLS.append(token)
    return ACCT
def fake_deploy(job, token, account_id, missing):
    DEPLOY_CALLS.append({"token": token, "account": account_id, "missing": missing})
    if DEPLOY["fail"]:
        return setup._fail(f"Cloudflare Worker deploy avvaledu: {DEPLOY['err']} — token save ayyindhi.",
                           key=token, extra={"account_id": account_id})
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
    DEPLOY["fail"] = False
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

# ---------------- 1. token valid + account ALREADY in pool -> re-bind ----------------
reset(cf_job(pool=[ACCT]))
res1, page1 = run(cf_job(pool=[ACCT]))
check(len(DEPLOY_CALLS) == 1 and DEPLOY_CALLS[0]["token"] == TOKEN
      and DEPLOY_CALLS[0]["account"] == ACCT,
      "pooled+valid: _cf_deploy_and_seed IS called for the already-pooled account")
check(len(VERIFY_CALLS) == 1 and VERIFY_CALLS[0] == TOKEN,
      "pooled+valid: the token is verified before the re-bind deploy")
check(not any(p.get("state") == "paused" for p in PROGRESS),
      "pooled+valid: NO pause is posted (nothing for the user to do)")
check(not page1.gotos,
      "pooled+valid: the browser is never loaded (no sign-up page, no wall)")
check(res1.get("status") == "done",
      f"pooled+valid: result is the deploy's done (got {res1.get('status')})")

# ---------------- 2. token valid + account NOT in pool -> deploy (unchanged) ----------------
reset(cf_job(pool=[]))
res2, page2 = run(cf_job(pool=[]))
check(len(DEPLOY_CALLS) == 1 and DEPLOY_CALLS[0]["account"] == ACCT,
      "fresh+valid: the deploy runs for a not-yet-pooled account")
check(res2.get("status") == "done",
      f"fresh+valid: result is done (got {res2.get('status')})")

# ---------------- 3. invalid token -> sign-in path, no deploy (unchanged) ----------------
reset(cf_job())
VERIFY["ok"] = False
res3, page3 = run(cf_job())
check(not DEPLOY_CALLS,
      "badtoken: an unverifiable token never deploys")
check(any(p.get("step") == "signin" for p in PROGRESS),
      "badtoken: the fall-through reaches the sign-in path")
check(not any("Cloudflare security wall" in n for n in paused_notes()),
      "badtoken: the entry-wall pause did NOT fire (token skip still holds)")
check(res3.get("status") == "failed",
      f"badtoken: the walled sign-in fails honestly without deploying (got {res3.get('status')})")

# ---------------- 4. already pooled + deploy fails -> honest deploy error ----------------
reset(cf_job(pool=[ACCT]))
DEPLOY["fail"] = True
res4, page4 = run(cf_job(pool=[ACCT]))
check(len(DEPLOY_CALLS) == 1,
      "pooled+deployfail: the re-bind deploy IS attempted")
check(res4.get("status") == "failed",
      f"pooled+deployfail: result is failed (got {res4.get('status')})")
check("deploy avvaledu" in str(res4.get("error") or "") and "test deploy error" in str(res4.get("error") or ""),
      "pooled+deployfail: the error names the deploy error honestly")
check("wall" not in str(res4.get("error") or "").lower(),
      "pooled+deployfail: the error is NOT a wall fail (the wall was never hit)")
check(not any(p.get("state") == "paused" for p in PROGRESS),
      "pooled+deployfail: no pause is posted (no silent pass, no user step)")
check(not page4.gotos,
      "pooled+deployfail: the browser is never loaded")

print()
if FAILS:
    print(f"cfrebindtest: {len(FAILS)} FAILURES: {FAILS}")
    sys.exit(1)
print("cfrebindtest: all checks passed")
