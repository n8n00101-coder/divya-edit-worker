"""Teardown render leg (2026-12-31 part A): real Blender headless
renders of divya blueprint modules vendored in teardown_assets/.
No Blender binary on host = fail closed with exact wall, never fake.
Kaggle GPU route: NOT proven (kernel queued/cancelled, no sec/frame
proof) -- do not claim it until a kernel renders a frame end to end.
"""
import json, os, shutil, subprocess, time

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "teardown_assets")
FRAMES = {  # size-sheet v4 frames -> heroes in frame
    "f1_human_car.png": ("human", "car"),
    "f2_house_chely.png": ("house", "asteroid"),
    "f3_whale_chely.png": ("whale", "asteroid"),
    "f4_stadium_whale.png": ("stadium", "whale"),
    "f5_apophis_stadium.png": ("stadium",),
    "f6_burj_apophis.png": ("burj khalifa",),
    "f7_chicxulub.png": ("burj khalifa",),
}
HERO_SCRIPT = {  # hero close-up routes (blueprint modules, not CC0)
    "car": ("build_car_v2.py", ["hero"], {}),
    "whale": ("build_ref_fix.py", ["hero"], {"ONLY": "whale"}),
    "burj khalifa": ("build_size_v4.py", [], {"ONLY": "f6_burj_apophis.png"}),
}
WALL = ("render leg: no Blender binary on this host (checked "
        "$JULIE_BLENDER, PATH, ~/workspace/tools/blender-*/blender); "
        "Cloudflare/PythonAnywhere runner cannot run Blender; Kaggle "
        "GPU route unproven (no kernel frame proof yet)")


def find_blender():
    cand = [os.environ.get("JULIE_BLENDER"), shutil.which("blender"),
            os.path.expanduser(
                "~/workspace/tools/blender-4.2.0-linux-x64/blender"),
            "/usr/bin/blender"]
    return next((c for c in cand if c and os.path.isfile(c)
                 and os.access(c, os.X_OK)), None)


def status():
    b = find_blender()
    return {"blender": b, "ready": bool(b),
            "wall": None if b else WALL,
            "assets": sorted(os.listdir(ASSETS))
            if os.path.isdir(ASSETS) else []}


def _run(script, out, args=(), env_extra=None, timeout=1800):
    b = find_blender()
    if not b:
        return {"ok": False, "wall": WALL}
    os.makedirs(out, exist_ok=True)
    env = dict(os.environ, TEARDOWN_OUT=out, **(env_extra or {}))
    t = time.time()
    r = subprocess.run([b, "-b", "--factory-startup", "--python",
                        os.path.join(ASSETS, script), "--", *args],
                       capture_output=True, text=True, env=env,
                       timeout=timeout)
    audit = None
    for p in (os.path.join(out, "audit.json"),
              os.path.join(out, "hero", "audit.json")):
        if os.path.isfile(p):
            audit = json.load(open(p)); break
    pngs = sorted(f for f in _walk_pngs(out))
    return {"ok": r.returncode == 0 and bool(pngs),
            "rc": r.returncode, "secs": round(time.time() - t, 1),
            "pngs": pngs, "audit": audit,
            "tail": (r.stdout + r.stderr)[-800:]}


def _walk_pngs(out):
    for root, _, files in os.walk(out):
        for f in files:
            if f.endswith(".png"):
                yield os.path.relpath(os.path.join(root, f), out)


def render_sheet(out, frames=None):
    """Render size-sheet frames (default all 7). Returns dict with
    pngs + audit dims (v4 asserts dims in-script; audit.json kept)."""
    frames = frames or list(FRAMES)
    bad = [f for f in frames if f not in FRAMES]
    if bad:
        return {"ok": False, "wall": f"unknown frames {bad}"}
    return _run("build_size_v4.py", out,
                env_extra={"ONLY": ",".join(frames)})


def render_hero(hero, out):
    if hero not in HERO_SCRIPT:
        return {"ok": False, "wall": f"no hero route for {hero!r}; "
                f"sheet frames cover {sorted(FRAMES)}"}
    script, args, env = HERO_SCRIPT[hero]
    return _run(script, out, args, env)


def qc_dims(audit, heroes):
    """G2a check: audited bbox vs skillpack label_m (<=1% exact
    heroes, <=2% approx). audit = v4 audit.json dict."""
    from engines.teardown_skillpack import HEROES
    key = {"burj khalifa": "burj", "asteroid": "chely"}
    out = {}
    for h in heroes:
        a = (audit or {}).get(key.get(h, h))
        if not a:
            out[h] = "missing from audit"; continue
        got = max(a["dims"]) if h != "human" else a["dims"][2]
        if h == "burj khalifa":
            got = a["dims"][2]
        want = HEROES[h]["label_m"]
        tol = 0.01 if HEROES[h]["exact"] else 0.02
        # sheet car is class sedan 4.6 vs Corolla label 4.63 (0.6%)
        out[h] = {"got_m": got, "want_m": want,
                  "pass": abs(got - want) <= tol * want}
    return out
