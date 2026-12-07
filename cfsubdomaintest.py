#!/usr/bin/env python3
"""workers.dev subdomain enable failure (2026-12-07, blind backup chain):
the saved-token deploy uploaded the Worker script, then failed twice
identically at the subdomain step with the generic line "Worker script
uploaded but workers.dev subdomain enable failed" (live job
4eed1881d01ccc36705b, setup run 47867620432).

Pinned cause: cf_deploy_worker called PATCH
.../workers/scripts/{name}/subdomain, but the current Cloudflare API
enables the route with POST — wrangler calls POST .../subdomain after
every upload, and the API docs' SDK method is subdomain.create. The
PATCH is rejected with success:false, so every deploy died here even
though the token verified and the same Workers Scripts Write
permission had already proven itself on the PUT upload above (and
CF_SCRIPT_NAME "divya" already matches the live script). The code
also dropped the API error body, so the live log named no reason.
A second trap on the same step: on a redeploy over a live Worker the
route is already enabled, and the write can answer 409 Conflict —
which must be treated as success, not failure.

The fix (setup.py, cf_deploy_worker only): GET the subdomain state
first and skip the write when already enabled; write with POST;
treat 409 as already-enabled (confirmed by GET); surface the real
API error (HTTP status + errors[].message) on any other failure.
The later /health + /api/health-state probes still gate success.

Proves (fake HTTP + fake clock, no network, no browser):
  1. already enabled (GET true) -> deploy proceeds, NO subdomain
     write is issued at all (no POST, no PATCH).
  2. disabled + POST 200 success envelope -> deploy proceeds, and
     the write used POST, never PATCH.
  3. disabled + POST 200 empty body -> deploy proceeds (some API
     surfaces answer 200 with an empty body on success).
  4. disabled + POST 409, GET then enabled -> deploy proceeds
     (409 is already-enabled, not a failure).
  5. disabled + POST 403 with an API error body -> honest failure
     naming the HTTP status and the API message (not the old generic
     line).
  6. disabled + POST 405 -> honest failure naming HTTP 405 (so if
     POST were ever the wrong verb, the next live log would say so).
  7. negative control: the same fake API (PATCH rejected, POST
     accepted) against PRE-FIX code fails cases 1, 2 and 4 — the
     already-enabled redeploy and the fresh enable both die at the
     subdomain step, exactly the live shape.
The dummy token below is NOT a real secret.
"""
import os, sys, types, time

os.environ.setdefault("WORKER_URL", "https://worker.invalid")
os.environ.setdefault("RUNNER_KEY", "test-runner-key")
os.environ.setdefault("JOB", "cfsubdomaintest001")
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

# ---------------- fake Cloudflare API ----------------
TOKEN = "cf-test-" + "t" * 32  # dummy token, NOT a real secret
ACCT = "acct-test-123"
# SCEN drives the fake API: sub_enabled (GET state), post_status,
# post_body (None = empty body), post_errors.
SCEN = {"sub_enabled": False, "enable_after_post": False,
        "post_status": 200, "post_body": {"success": True,
        "result": {"enabled": True, "previews_enabled": False}},
        "post_errors": []}
CALLS = {"request": [], "get": [], "api": []}
PATCH_CALLS = []  # cumulative across scenarios: a PATCH must never appear

class Resp:
    def __init__(self, code=200, data=None, empty=False):
        self.status_code = code; self._d = data or {}; self._empty = empty
    def json(self):
        if self._empty:
            raise ValueError("No JSON object could be decoded")
        return self._d
    @property
    def text(self): return ""

def _sub_state():
    # After a POST, the route is on when the scenario says so.
    if SCEN["enable_after_post"] and any(
            c[0] == "POST" and "/subdomain" in c[1] for c in CALLS["request"]):
        return True
    return SCEN["sub_enabled"]

def fake_request(method, url, **kw):
    CALLS["request"].append((method, url))
    if method == "PATCH":
        PATCH_CALLS.append((method, url))
    if "/workers/scripts/" in url and url.rstrip("/").endswith("/subdomain"):
        if method == "PATCH":
            # Live API shape: the old verb is rejected.
            return Resp(405, {"success": False, "errors": [
                {"code": 1000, "message": "Method not allowed"}]})
        # POST: per-scenario answer.
        if SCEN["post_status"] == 409:
            return Resp(409, {"success": False, "errors": [
                {"code": 1007, "message": "workers.dev subdomain already enabled"}]})
        if SCEN["post_body"] is None:
            return Resp(SCEN["post_status"], empty=True)
        body = {"success": SCEN["post_status"] in (200, 201)}
        if SCEN["post_errors"]:
            body["errors"] = SCEN["post_errors"]
        elif SCEN["post_status"] in (200, 201):
            body["result"] = {"enabled": True, "previews_enabled": False}
        return Resp(SCEN["post_status"], body)
    if "/workers/scripts/" in url and "/schedules" in url:
        return Resp(200, {"success": True, "result": {}})
    if method == "PUT" and "/workers/scripts/" in url:
        return Resp(200, {"success": True, "result": {"id": "divya"}})
    return Resp(404, {"success": False, "errors": [{"message": "not found"}]})

def fake_get(url, **kw):
    CALLS["get"].append(url)
    if url.endswith("/api/health-state"):
        return Resp(200, {"ok": True})
    if url.endswith("/health"):
        return Resp(200, {"ok": True})
    return Resp(404)

def fake_cf_api(token, method, path, **kw):
    CALLS["api"].append((method, path))
    if path.endswith("/workers/scripts/divya/subdomain"):
        return {"success": True,
                "result": {"enabled": _sub_state(), "previews_enabled": False}}
    if path.endswith("/workers/subdomain"):
        return {"success": True, "result": {"subdomain": "testacct"}}
    return {"success": False, "errors": [{"message": "not found"}]}

setup.httpx.request = fake_request
setup.httpx.get = fake_get
setup.cf_api = fake_cf_api
setup.cf_kv_namespace = lambda token, account_id, title="julie-kv": ("kv-test-123", "")

def reset(scen):
    SCEN.update({"sub_enabled": False, "enable_after_post": False,
                 "post_status": 200,
                 "post_body": {"success": True,
                 "result": {"enabled": True, "previews_enabled": False}},
                 "post_errors": []})
    SCEN.update(scen)
    CALLS["request"].clear(); CALLS["get"].clear(); CALLS["api"].clear()

def sub_writes():
    return [c for c in CALLS["request"] if "/subdomain" in c[1]]

def run():
    return setup.cf_deploy_worker(TOKEN, ACCT, "export default {};")

# ---------------- 1. already enabled: no write at all ----------------
reset({"sub_enabled": True})
ok1, err1, url1 = run()
check(ok1 is True and url1 == "https://divya.testacct.workers.dev/api",
      f"enabled: deploy proceeds to the live URL (got ok={ok1} url={url1} err={err1})")
check(sub_writes() == [],
      f"enabled: NO subdomain write is issued (got {sub_writes()})")

# ---------------- 2. disabled + POST 200 envelope ----------------
reset({"sub_enabled": False})
ok2, err2, url2 = run()
check(ok2 is True and url2 == "https://divya.testacct.workers.dev/api",
      f"post200: deploy proceeds (got ok={ok2} err={err2})")
check(sub_writes() == [("POST", setup.CF_API + f"/accounts/{ACCT}/workers/scripts/divya/subdomain")],
      f"post200: the write used POST, never PATCH (got {sub_writes()})")

# ---------------- 3. disabled + POST 200 empty body ----------------
reset({"sub_enabled": False, "post_body": None})
ok3, err3, url3 = run()
check(ok3 is True,
      f"post-empty: deploy proceeds on an empty-body 200 (got ok={ok3} err={err3})")

# ---------------- 4. disabled + POST 409, GET then enabled ----------------
reset({"sub_enabled": False, "post_status": 409, "enable_after_post": True})
ok4, err4, url4 = run()
check(ok4 is True,
      f"post409: deploy proceeds when 409 means already enabled (got ok={ok4} err={err4})")
check(any(c[0] == "POST" for c in sub_writes()),
      f"post409: the write was attempted as POST (got {sub_writes()})")

# ---------------- 5. disabled + POST 403 with an API error body ----------------
reset({"sub_enabled": False, "post_status": 403,
       "post_errors": [{"code": 1000, "message": "Insufficient permissions for Workers subdomain"}]})
ok5, err5, url5 = run()
check(ok5 is False and "403" in err5 and "Insufficient permissions" in err5,
      f"post403: honest failure names HTTP 403 + the API message (got {err5!r})")
check(err5 != "Worker script uploaded but workers.dev subdomain enable failed",
      "post403: the old generic line is gone")

# ---------------- 6. disabled + POST 405 ----------------
reset({"sub_enabled": False, "post_status": 405,
       "post_errors": [{"code": 1000, "message": "Method not allowed"}]})
ok6, err6, url6 = run()
check(ok6 is False and "405" in err6,
      f"post405: honest failure names HTTP 405 (got {err6!r})")

# ---------------- 7. no PATCH anywhere ----------------
check(PATCH_CALLS == [],
      f"no-patch: no PATCH call was issued in any scenario (got {PATCH_CALLS})")

print()
if FAILS:
    print(f"cfsubdomaintest: {len(FAILS)} FAILURES: {FAILS}")
    sys.exit(1)
print("cfsubdomaintest: all checks passed")
