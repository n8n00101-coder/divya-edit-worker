"""Rig: python3 ghrendertest.py — offline, triggers NO GitHub run.
Proves chunk plan, workflow gen, frame verify, CRF16 assemble and
QC gate (synthetic HD frames) + fail-closed paths. If the real
Stirling GH frames/mp4 are on disk, verifies those too."""
import os, shutil, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engines import gh_render as gh

# --- chunk plan: proven 288 = 20x15 (last chunk 286-288) ---
plan = gh.plan_chunks(288)
assert len(plan) == 20 and plan[0] == (0, 1, 15) \
    and plan[-1] == (19, 286, 288), plan
covered = [n for _, s, e in plan for n in range(s, e + 1)]
assert covered == list(range(1, 289))
for total in (1, 15, 100, 1000, 5000):
    p = gh.plan_chunks(total)
    assert len(p) <= 20
    assert [n for _, s, e in p for n in range(s, e + 1)] \
        == list(range(1, total + 1)), total

# --- workflow yaml: proven shape, generalized, no secrets ---
y = gh.workflow_yaml("stirling.blend", 288)
for needle in ("workflow_dispatch", "chunk: [0,1,2", "19]",
               "stirling.blend", "taa_render_samples=16",
               "-gt 288", "frames-${{ matrix.chunk }}",
               "blender-4.2.0", "xvfb-run"):
    assert needle in y, needle
for banned in ("GH_TOKEN", "token", "password", "secret"):
    assert banned not in y.lower(), banned

# --- synthetic HD frames in chunk dirs -> verify+assemble+QC ---
from PIL import Image, ImageDraw
tmp = tempfile.mkdtemp(prefix="ghrig-")
try:
    total = 48
    for n in range(1, total + 1):
        d = os.path.join(tmp, "gh", f"frames-{(n - 1) // 15}")
        os.makedirs(d, exist_ok=True)
        img = Image.new("RGB", (1920, 1080), (30, 40, 60))
        dr = ImageDraw.Draw(img)
        x = 100 + n * 30  # real motion every frame
        dr.ellipse([x, 400, x + 300, 700], fill=(220, 160, 40))
        dr.rectangle([0, 900, 1920, 1080], fill=(90, 60, 30))
        img.save(os.path.join(d, f"f{n:04d}.png"))
    v = gh.verify_frames(os.path.join(tmp, "gh"), total)
    assert v["ok"] and v["distinct_ratio"] == 1.0, v
    mp4 = os.path.join(tmp, "rig-hd.mp4")
    a = gh.assemble(v["found"], total, mp4)
    assert a["ok"], a
    qc = gh.qc_gate(mp4, total)
    assert qc["ok"] and qc["width"] == 1920 and qc["frames"] == total \
        and qc["crf"] == 16, qc
    # QC gate fails closed on wrong expectation
    assert not gh.qc_gate(mp4, total + 24)["ok"]
    assert not gh.qc_gate(os.path.join(tmp, "nope.mp4"), total)["ok"]

    # missing frame -> fail
    os.remove(os.path.join(tmp, "gh", "frames-1", "f0020.png"))
    v2 = gh.verify_frames(os.path.join(tmp, "gh"), total)
    assert not v2["ok"] and "missing" in v2["wall"], v2

    # slideshow (identical frames) -> banned
    slide = os.path.join(tmp, "slide"); os.makedirs(slide)
    for n in range(1, 25):
        shutil.copy(os.path.join(tmp, "gh", "frames-0", "f0001.png"),
                    os.path.join(slide, f"f{n:04d}.png"))
    v3 = gh.verify_frames(slide, 24)
    assert not v3["ok"] and "slideshow" in v3["wall"], v3

    # wrong dims -> fail
    small = os.path.join(tmp, "small"); os.makedirs(small)
    for n in range(1, 25):
        Image.new("RGB", (640, 360), (n * 5 % 255, 0, 0)).save(
            os.path.join(small, f"f{n:04d}.png"))
    v4 = gh.verify_frames(small, 24)
    assert not v4["ok"] and "1920x1080" in v4["wall"], v4
finally:
    shutil.rmtree(tmp, ignore_errors=True)

# --- dry-run plan (status patched: rig stays offline) ---
real_status = gh.status
gh.status = lambda: {"ready": True, "wall": None, "repo": gh.repo()}
try:
    d = gh.render_concept("stirling", "/tmp/ghrig-dry", dry_run=True)
    assert d["ok"] and d["dry_run"] and len(d["plan"]["chunks"]) == 20
    assert d["plan"]["crf"] == 16 and d["plan"]["samples"] == 16
    # trigger fail-closed when not ready (no token/gh)
    gh.status = lambda: {"ready": False, "wall": gh.WALL_NO_GH,
                         "repo": gh.repo()}
    t = gh.trigger("/tmp/x.blend", 288, "/tmp/ghrig-dry")
    assert not t["ok"] and "fake" in t["wall"], t
finally:
    gh.status = real_status

assert not gh.render_concept("unknown-thing", "/tmp/x")["ok"]
assert not gh.build_blend("unknown-thing", "/tmp/x")["ok"]

# --- real Stirling GH output, if still on disk ---
real_frames = os.path.expanduser("~/workspace/julie-stirling-jan01/gh-frames")
real_mp4 = os.path.expanduser("~/workspace/julie-stirling-jan01/stirling-hd.mp4")
if os.path.isdir(real_frames) and os.path.isfile(real_mp4):
    v = gh.verify_frames(real_frames, 288)
    assert v["ok"], v
    qc = gh.qc_gate(real_mp4, 288)
    assert qc["ok"], qc
    print(f"real Stirling: 288 GH frames distinct={v['distinct_ratio']} "
          f"mp4 {qc['width']}x{qc['height']} {qc['duration_s']}s "
          f"{qc['size_mb']}MB {qc['bitrate_mbps']}Mbps QC PASS")
else:
    print("real Stirling frames/mp4 not on disk — synthetic rig only")

print("gh_render rig: ALL PASS")
