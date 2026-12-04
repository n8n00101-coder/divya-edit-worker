"""Video pool tests (2026-12-04): multi-model failover on ONE Kaggle
account, kernel dispatch per model, sign-in-first Kaggle key leg.

All provider transport here is MOCKED (fake Kaggle client) — these
tests prove pool logic, not a real render or a real key creation.
Only wan22-ti2v-5b has a real Kaggle render proof (2026-11-24).

Run: python3 videopooltest.py
"""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import videogen as vg

FAILS = []


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


class FakePoolClient:
    """Mock Kaggle client: fails per model id in `fail` (reason map),
    succeeds otherwise. Records every attempted model."""

    def __init__(self, fail=None):
        self.fail = fail or {}
        self.tried = []

    def run_render(self, cfg, **kw):
        mid = cfg.get("model_id")
        self.tried.append(mid)
        if mid in self.fail:
            raise vg.VideogenError(self.fail[mid], f"mock {self.fail[mid]}")
        return b"MP4", {"model": cfg.get("model"), "width": cfg["width"]}


# 1. Registry shape ---------------------------------------------------
check(len(vg.VIDEO_MODELS) >= 5, "catalog holds 5+ free video models")
check(len(vg.VIDEO_POOL_ORDER) >= 5, "auto pool holds 5+ runnable t2v models")
check(vg.VIDEO_POOL_ORDER[0] == "wan22-ti2v-5b",
      "proven Wan 2.2 leads the pool")
check(vg.VIDEO_MODEL_BY_ID["wan22-ti2v-5b"]["proof"] == "proven",
      "only Wan 2.2 marked proven")
check(all(m["proof"] == "catalog" for m in vg.VIDEO_MODELS
          if m["id"] != "wan22-ti2v-5b"),
      "unrendered models stay catalog, never proven")
check("framepack" not in vg.VIDEO_POOL_ORDER
      and "svd-xt" not in vg.VIDEO_POOL_ORDER,
      "catalog-only models stay out of the auto pool")
check(vg.video_pool_order("ltx-2b")[0] == "ltx-2b",
      "preferred model goes first")
check(vg.video_pool_order("nope") == vg.VIDEO_POOL_ORDER,
      "unknown preference falls back to pool order")

# 2. Kernel dispatch ---------------------------------------------------
for mid in vg.VIDEO_POOL_ORDER:
    m = vg.VIDEO_MODEL_BY_ID[mid]
    cfg = {"model_id": mid, "prompt": "a cat", "width": m["width"],
           "height": m["height"], "frames": m["frames"],
           "steps": m["steps"], "fps": m["fps"], "seed": 42}
    src = vg.build_kernel_script(cfg)
    check(m["hf"] in src and "videogen_out.mp4" in src
          and "render_info.json" in src,
          f"{mid}: kernel carries its model id + output contract")
try:
    vg.build_kernel_script({"model_id": "framepack", "prompt": "x"})
    check(False, "catalog-only model refuses a kernel")
except vg.VideogenError:
    check(True, "catalog-only model refuses a kernel")

# 3. Failover (mocked transport) ---------------------------------------
c = FakePoolClient(fail={"wan22-ti2v-5b": "error", "ltx-2b": "timeout"})
r = vg.run_videogen("a cat", kaggle=c)
check(r["ok"] and r["model"] == "cogvideox-2b",
      "error+timeout fail over to the next model")
check([a["model"] for a in r["attempts"]]
      == ["wan22-ti2v-5b", "ltx-2b", "cogvideox-2b"],
      "attempts recorded in pool order")

c = FakePoolClient(fail={"wan22-ti2v-5b": "limit"})
r = vg.run_videogen("a cat", kaggle=c)
check(not r["ok"] and r["reason"] == "limit" and len(r["attempts"]) == 1,
      "account limit stops the pool (one account, no rotation)")

c = FakePoolClient(fail={m: "error" for m in vg.VIDEO_POOL_ORDER})
r = vg.run_videogen("a cat", kaggle=c)
check(not r["ok"] and len(r["attempts"]) == len(vg.VIDEO_POOL_ORDER),
      "all models failing -> honest pool-exhausted failure")

c = FakePoolClient()
r = vg.run_videogen("a cat", kaggle=c,
                    cfg_overrides={"model_id": "cogvideox-2b"})
check(r["ok"] and r["model"] == "cogvideox-2b" and c.tried == ["cogvideox-2b"],
      "preferred model renders first try")

r = vg.run_videogen("a cat", kaggle=None)
check(not r["ok"] and r["attempts"] == [],
      "no provider connected -> honest refusal, no attempts")

# 4. Wiring (static) ----------------------------------------------------
setup_py = (HERE / "setup.py").read_text(encoding="utf-8")
check('job.get("noAccountCreate")' in setup_py
      and "signinFirst" in setup_py,
      "setup.py: Kaggle leg is sign-in-first (no account creation)")
divya = (HERE / "cfworker" / "divya.js").read_text(encoding="utf-8")
check('nextId === "kaggle"' in divya and "noAccountCreate" in divya,
      "Worker: Kaggle chain leg carries noAccountCreate")
check("VIDEO_MODELS" in divya and 'p === "videomodels"' in divya,
      "Worker: video pool catalog + videomodels route wired")
runner = (HERE / "runner.py").read_text(encoding="utf-8")
check('j.get("model")' in runner and "model_id" in runner,
      "runner: job model preference reaches the pool")

print(f"\n{len(FAILS)} FAILURES" if FAILS else "\nALL PASS")
sys.exit(1 if FAILS else 0)
