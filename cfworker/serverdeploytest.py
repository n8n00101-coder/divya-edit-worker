#!/usr/bin/env python3
"""Host-failover provisioning proof (mocked Cloudflare API).

Proves cf_deploy_worker runs every step of a full backup-server
deploy — KV namespace, Worker module with KV/STATE/AI bindings +
v66-state migration, workers.dev subdomain, */15 cron, health +
health-state verification — and fails honestly when a step fails.
The Cloudflare account/sign-in itself is the user's human step and
is NOT proven here (mocked provider, named as such).
Run: python3 serverdeploytest.py. Exit 0 = all met.
"""
import json, os, sys

os.environ.setdefault("WORKER_URL", "https://primary.test")
os.environ.setdefault("RUNNER_KEY", "rk-test")
os.environ.setdefault("JOB", "job1")
os.environ.setdefault("PROVIDER", "cloudflare")
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import types  # noqa: E402
for _m in ("httpx", "playwright", "playwright.sync_api"):
    sys.modules.setdefault(_m, types.ModuleType(_m))
sys.modules["playwright.sync_api"].sync_playwright = lambda: None
import setup  # noqa: E402

PASS = FAIL = 0
def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"ok    {name}")
    else:
        FAIL += 1
        print(f"WRONG {name} {extra}")


class FakeResp:
    def __init__(self, status=200, payload=None):
        self.status_code = status
        self._p = payload or {}
    def json(self):
        return self._p


class FakeHttpx:
    """Records every CF call; behaviour flags drive the scenarios."""
    def __init__(self):
        self.calls = []
        self.kv_exists = False
        self.health_state_ok = True
        self.deploy_ok = True
        # PR #231 subdomain state (the real API's script-level endpoint):
        # sub_enabled is what GET .../workers/scripts/{name}/subdomain
        # answers for "enabled"; sub_post_409 makes the POST answer 409
        # (already enabled) so the caller must confirm by GET.
        self.sub_enabled = False
        self.sub_post_409 = False
        self.sub_posted = False
    def request(self, method, url, headers=None, json=None, files=None, content=None, timeout=None):
        self.calls.append((method, url, json, files))
        if "/storage/kv/namespaces" in url and method == "GET":
            return FakeResp(200, {"success": True, "result": [{"id": "ns1", "title": "julie-kv"}] if self.kv_exists else []})
        if "/storage/kv/namespaces" in url and method == "POST":
            return FakeResp(200, {"success": True, "result": {"id": "ns1", "title": "julie-kv"}})
        if "/workers/scripts/" in url and url.endswith("/settings") and method == "GET":
            # Audit-C: post-deploy binding readback (KV/STATE/AI must read back)
            return FakeResp(200, {"success": True, "result": {"bindings": [
                {"name": "KV", "type": "kv_namespace", "namespace_id": "ns1"},
                {"name": "STATE", "type": "durable_object_namespace", "class_name": "JulieState"},
                {"name": "AI", "type": "ai"}]}})
        if "/workers/scripts/" in url and method == "PUT" and "/schedules" not in url and "/secrets" not in url:
            return FakeResp(200, {"success": self.deploy_ok, "errors": [] if self.deploy_ok else [{"message": "boom"}]})
        if "/subdomain" in url and method == "PATCH":
            return FakeResp(200, {"success": True})
        if "/workers/scripts/" in url and url.endswith("/subdomain") and method == "GET":
            # PR #231 GET-first: the script-level subdomain state. The
            # real API answers {"success": true, "result": {"enabled":
            # bool}}. After a 409 POST the route is enabled, so the
            # confirm-GET answers True.
            enabled = self.sub_enabled or (self.sub_post_409 and self.sub_posted)
            return FakeResp(200, {"success": True, "result": {"enabled": enabled}})
        if "/workers/scripts/" in url and url.endswith("/subdomain") and method == "POST":
            # PR #231: the write verb is POST — wrangler calls POST
            # .../workers/scripts/{name}/subdomain after every upload,
            # and the API docs' SDK method is subdomain.create. The old
            # PATCH is rejected by the real API. A 409 means already
            # enabled; the caller confirms by GET.
            self.sub_posted = True
            if self.sub_post_409:
                return FakeResp(409, {"success": False, "errors": [{"message": "subdomain already enabled"}]})
            return FakeResp(200, {"success": True, "result": {"enabled": True}})
        if "/schedules" in url:
            return FakeResp(200, {"success": True})
        if "/secrets" in url:
            return FakeResp(200, {"success": True})
        if url.endswith("/workers/subdomain"):
            return FakeResp(200, {"success": True, "result": {"subdomain": "useracct"}})
        return FakeResp(404, {"success": False})
    def get(self, url, timeout=None, headers=None):
        self.calls.append(("GET", url, None, None))
        if url.endswith("/health"):
            return FakeResp(200, {"ok": True})
        if url.endswith("/api/health-state"):
            return FakeResp(200, {"ok": True, "state": True}) if self.health_state_ok else FakeResp(503, {"ok": False})
        return FakeResp(404, {})
    def post(self, url, json=None, headers=None, timeout=None, params=None):
        self.calls.append(("POST", url, json, None))
        return FakeResp(200, {"ok": True, "seeded": ["account"]})


fake = FakeHttpx()
setup.httpx = fake
setup.time.sleep = lambda s: None  # no real waits in the rig

ok, err, base = setup.cf_deploy_worker("tok", "acc1", "// worker")
check("deploy succeeds", ok and base == "https://divya.useracct.workers.dev/api", f"{ok} {err} {base}")
puts = [c for c in fake.calls if c[0] == "PUT" and "/workers/scripts/" in c[1] and "/schedules" not in c[1] and "/secrets" not in c[1]]
check("deploy PUT happened", len(puts) >= 1)
meta = json.loads(puts[0][3]["metadata"][1])
btypes = {(b["name"], b["type"]) for b in meta["bindings"]}
check("bindings KV+STATE+AI", ("KV", "kv_namespace") in btypes and ("STATE", "durable_object_namespace") in btypes and ("AI", "ai") in btypes, str(btypes))
check("STATE class + v66-state migration", any(b.get("class_name") == "JulieState" for b in meta["bindings"]) and meta["migrations"]["new_tag"] == "v66-state")
check("KV namespace id bound", any(b.get("namespace_id") == "ns1" for b in meta["bindings"]))
check("subdomain enabled", any(c[0] == "POST" and "/subdomain" in c[1] for c in fake.calls))
cron = [c for c in fake.calls if "/schedules" in c[1]]
check("cron */15 set", bool(cron) and cron[0][2] == [{"cron": "*/15 * * * *"}], str(cron))
check("health + health-state verified", any(c[1].endswith("/health") for c in fake.calls) and any(c[1].endswith("/api/health-state") for c in fake.calls))

# 409: the POST says already enabled; the confirm-GET must show
# enabled and the deploy still succeeds (PR #231).
fake6 = FakeHttpx(); fake6.sub_post_409 = True
setup.httpx = fake6
ok, err, base = setup.cf_deploy_worker("tok", "acc1", "// worker")
check("subdomain 409 confirms enabled by GET", ok and base == "https://divya.useracct.workers.dev/api", f"{ok} {err} {base}")

# Already enabled: the GET-first check answers True, so no POST
# write happens at all (PR #231 skip).
fake7 = FakeHttpx(); fake7.sub_enabled = True
setup.httpx = fake7
ok, err, base = setup.cf_deploy_worker("tok", "acc1", "// worker")
check("subdomain already enabled skips POST", ok and base == "https://divya.useracct.workers.dev/api" and not any(c[0] == "POST" and "/subdomain" in c[1] for c in fake7.calls), f"{ok} {err} {base}")

# honest failure: state store never answers
fake2 = FakeHttpx(); fake2.health_state_ok = False
setup.httpx = fake2
ok, err, base = setup.cf_deploy_worker("tok", "acc1", "// worker")
check("state-dead deploy fails honestly", not ok and "health-state" in err and base == "", f"{ok} {err}")

# honest failure: script upload rejected
fake3 = FakeHttpx(); fake3.deploy_ok = False
setup.httpx = fake3
ok, err, base = setup.cf_deploy_worker("tok", "acc1", "// worker")
check("upload failure named", not ok and "upload failed" in err, f"{ok} {err}")

# secrets helper
fake4 = FakeHttpx(); setup.httpx = fake4
check("secret set", setup.cf_set_secret("tok", "acc1", "RUNNER_KEY", "rk") is True)
check("empty secret skipped", setup.cf_set_secret("tok", "acc1", "RUNNER_KEY", "") is False)

# saved-token deploy+seed helper (zero-human-step path): deploys with an
# existing token, sets runner secrets, posts the seed, returns done.
fake5 = FakeHttpx(); setup.httpx = fake5
res = setup._cf_deploy_and_seed({"seed": {"runnerKey": "rk", "appKek": "kek", "user": "u1"}}, "tok", "acc1", [])
check("saved-token deploy done", res.get("status") == "done" and (res.get("extra") or {}).get("server_url") == "https://divya.useracct.workers.dev/api", str(res)[:300])
check("saved-token seed posted", (res.get("extra") or {}).get("seeded") is True and any(c[1].endswith("/bootstrap/seed") for c in fake5.calls))
check("saved-token secrets set", sum(1 for c in fake5.calls if "/secrets" in c[1]) == 2)

# sign-in-only branch exists and never signs up (static proof)
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "setup.py"), encoding="utf-8").read()
i = src.index('if job.get("noAccountCreate"):')
j = src.index("# (b) API token", i)
branch = src[i:j]
check("noAccountCreate branch pauses for sign-in", "pause_for_signin" in branch and "login_url" in branch)
pre_else = branch.split("\n    else:")[0]
check("noAccountCreate branch never signs up", "Sign up" not in pre_else and "signup" not in pre_else)
check("seed posted to backup", "/bootstrap/seed" in src and "server_url" in src)

print(f"\nserverdeploytest: {PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
