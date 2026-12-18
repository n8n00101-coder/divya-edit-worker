#!/usr/bin/env python3
"""Server-setup production guard + distinct own-server name (2026-12-18).

Bug found live: Julie's token route always deployed script "divya"
bound to a fresh "julie-kv". On the primary account (script divya,
KV title DIVYA) that would overwrite the live host and wipe its
users/sessions. Fix: job.serverName lands the own server beside the
host (own script + own KV), and cf_deploy_worker refuses to deploy
over an existing script bound to a different KV namespace.

Dummy token only, no network.
"""
import os, sys, types

os.environ.setdefault("WORKER_URL", "https://worker.invalid")
os.environ.setdefault("RUNNER_KEY", "test-runner-key")
os.environ.setdefault("JOB", "cfguardjob001")
os.environ.setdefault("PROVIDER", "cloudflare")
sys.modules["playwright"] = types.ModuleType("playwright")
sys.modules["playwright.sync_api"] = types.ModuleType("playwright.sync_api")
sys.modules["playwright.sync_api"].sync_playwright = lambda: None
import setup  # noqa: E402

FAILS = []
def check(c, label):
    print(("PASS " if c else "FAIL ") + label)
    if not c: FAILS.append(label)

TOKEN = "cf-test-" + "t" * 32
CALLS = []
EXISTING_KV = {"id": None}  # namespace_id bound on existing script

def fake_cf_api(token, method, path, **kw):
    CALLS.append((method, path))
    if "/storage/kv/namespaces" in path and method == "GET":
        return {"success": True, "result": [{"title": "julie-kv", "id": "ns-julie"},
                                            {"title": "julie-own-test-kv", "id": "ns-own"}]}
    if path.endswith("/settings"):
        if EXISTING_KV["id"]:
            return {"success": True, "result": {"bindings": [
                {"type": "kv_namespace", "name": "KV", "namespace_id": EXISTING_KV["id"]}]}}
        return {"success": False, "errors": [{"message": "not found"}]}
    if path.endswith("/subdomain") and method == "GET" and "/scripts/" in path:
        return {"success": True, "result": {"enabled": True}}
    if path.endswith("/workers/subdomain"):
        return {"success": True, "result": {"subdomain": "testacct"}}
    return {"success": True, "result": {}}

class Resp:
    def __init__(self, code=200, data=None):
        self.status_code = code; self._d = data or {"success": True}
    def json(self): return self._d

PUTS = []
def fake_request(method, url, **kw):
    PUTS.append((method, url))
    return Resp(200, {"success": True})
def fake_get(url, **kw):
    return Resp(200, {"ok": True})

setup.cf_api = fake_cf_api
setup.httpx.request = fake_request
setup.httpx.get = fake_get
setup.time.sleep = lambda s: None

# 1. name validation
check(setup._cf_server_name({"serverName": "julie-own-test"}) == "julie-own-test", "valid distinct name kept")
check(setup._cf_server_name({"serverName": "Bad Name!"}) == "divya", "invalid name falls back to divya")
check(setup._cf_server_name({}) == "divya", "no name = classic backup name")

# 2. production guard: existing divya bound to other KV -> refuse, no PUT
EXISTING_KV["id"] = "ns-primary-DIVYA"
CALLS.clear(); PUTS.clear()
ok, err, base = setup.cf_deploy_worker(TOKEN, "acct1", "script-src")
check(not ok and "refusing to overwrite" in err, f"guard refuses overwriting live host (err={err[:60]})")
check(not PUTS, "guard: no deploy PUT was made")

# 3. distinct name beside host -> deploys to own script + own KV
EXISTING_KV["id"] = None
CALLS.clear(); PUTS.clear()
ok, err, base = setup.cf_deploy_worker(TOKEN, "acct1", "script-src",
                                       script_name="julie-own-test", kv_title="julie-own-test-kv")
check(ok and base == "https://julie-own-test.testacct.workers.dev/api",
      f"distinct own server deploys beside host (ok={ok} base={base} err={err[:60]})")
check(any("/scripts/julie-own-test" in u for _, u in PUTS), "deploy PUT targets own script name")
check(not any(u.endswith("/scripts/divya") for _, u in PUTS), "deploy PUT never targets production divya")

# 4. re-bind: existing backup bound to same julie-kv -> proceeds
EXISTING_KV["id"] = "ns-julie"
CALLS.clear(); PUTS.clear()
ok, err, base = setup.cf_deploy_worker(TOKEN, "acct1", "script-src")
check(ok and base == "https://divya.testacct.workers.dev/api",
      f"backup re-bind with matching KV still deploys (ok={ok} err={err[:60]})")

print()
if FAILS:
    print(f"cfserverguardtest: {len(FAILS)} FAILURES {FAILS}"); sys.exit(1)
print("cfserverguardtest: all checks passed")
