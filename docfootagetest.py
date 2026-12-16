"""docfootagetest.py — Tab documentary/hybrid footage gate rig.

Fake-pass holes closed 2026-12-16: TAB-STYLE documentary
passed on ANY one clip (bg_type), hybrid passed on alternating
labels with zero footage, tab_video counted truthy broll dicts
(missing dir = dark void) by scene count, short documentary
targeted ~55% footage against a 60% floor, and Tab footage
skipped strict vision verify (taste_profile stripped).
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import anti_boring
import hark_gates
import tab_styles
import tab_video as tv

P = F = 0


def check(n, c, x=""):
    global P, F
    P, F = P + bool(c), F + (not c)
    print(("  ok " if c else "  FAIL ") + n, x)


SENTS = ["Why does loneliness hurt like physical pain?",
         "In one study, 12,000 adults reported daily loneliness.",
         "Lonely people face 26 percent higher risk of early death.",
         "Your brain reads rejection as a real injury signal.",
         "Small daily contact makes recovery stronger and better.",
         "One honest conversation can restart the healing today."]


def fails(plan):
    return {c["rule"] for c in hark_gates.tab_checks(plan)
            if c["status"] == "FAIL"}


def plan(style, clips):
    p = tab_styles.build_tab_plan(style, ["LONELINESS"], SENTS,
                                  24, bg_clips=clips,
                                  width=1920, height=1080)
    p["loudness"] = {"true_peak_dbtp": -1.5}
    return p


check("doc 1/6 clips fails TAB-STYLE",
      "TAB-STYLE" in fails(plan("documentary", ["a.mp4"])))
check("doc 4/6 clips (67%) fails TAB-STYLE",
      "TAB-STYLE" in fails(plan(
          "documentary", [f"c{i}" for i in range(4)])))
check("doc 6/6 clips passes TAB-STYLE",
      "TAB-STYLE" not in fails(plan(
          "documentary", [f"c{i}" for i in range(6)])))
check("hybrid zero footage fails TAB-STYLE",
      "TAB-STYLE" in fails(plan("hybrid", [])))
check("hybrid scene beats covered passes TAB-STYLE",
      "TAB-STYLE" not in fails(plan(
          "hybrid", [None, "h1", None, "h3", None, "h5"])))
check("hybrid one scene beat bare fails TAB-STYLE",
      "TAB-STYLE" in fails(plan(
          "hybrid", [None, "h1", None, None, None, "h5"])))

# tab_video floor: real frames on disk, duration-weighted.
from PIL import Image, ImageDraw
wd = tempfile.mkdtemp(prefix="docfootage_")


def frames(i, color=(60, 90, 140), blank=False):
    d = os.path.join(wd, f"sc{i}")
    os.makedirs(d, exist_ok=True)
    for n in range(30):
        im = Image.new("RGB", (320, 180),
                       (5, 5, 5) if blank else color)
        if not blank:
            dr = ImageDraw.Draw(im)
            dr.ellipse([n * 8 % 260, 40, n * 8 % 260 + 90, 140],
                       fill=(200, 160, 60))
        im.save(os.path.join(d, f"f{n + 1:05d}.jpg"), quality=85)
    return {"dir": d, "frames": 30, "clip_id": f"clip{i}",
            "provider": "rig", "query": "lonely person",
            "verify": {"verdict": "pass"}}


def attempt(style, broll, starts, total):
    scenes = [{"vo": s, "words": [(0.0, 0.4, w)
                                  for w in s.split()]}
              for s in SENTS]
    p = {"title": "LONELINESS", "topic": "loneliness",
         "scenes": scenes, "broll": broll}
    try:
        tv.render_tab_video(p, wd, starts, total, "rig", style,
                            cfg={"width": 1920, "height": 1080})
        return None
    except RuntimeError as e:
        return str(e)


even = [i * 4.0 for i in range(6)]
err = attempt("documentary",
              {i: {"dir": "/nonexistent/sc", "frames": 30}
               for i in range(6)}, even, 24.0)
check("missing frame dirs do not count as footage",
      err and "footage floor" in err, str(err))
err = attempt("documentary",
              {i: frames(i, blank=True) for i in range(6)},
              even, 24.0)
check("near-black blank frames do not count",
      err and "footage floor" in err, str(err))
# 5/6 scenes covered but the bare scene is most of the runtime.
err = attempt("documentary",
              {i: frames(i) for i in range(5)},
              [0, 2, 4, 6, 8, 10], 40.0)
check("duration-weighted: long bare scene fails 70% floor",
      err and "footage floor" in err, str(err))
err = attempt("hybrid", {1: frames(1), 5: frames(5)},
              even, 24.0)
check("hybrid bare scene beat fails by name",
      err and "scene beats without footage: [3]" in err, str(err))

# FG-SHARE audits Tab footage styles at short length too.
sc = [{"has_footage": i < 2} for i in range(6)]
r = anti_boring.audit_footage_share(
    sc, {"kind": "short", "tab_style": "documentary"})
check("FG-SHARE short documentary 2/6 FAILs",
      r and r[0]["status"] == "FAIL", str(r))
r = anti_boring.audit_footage_share(
    sc, {"kind": "short", "tab_style": "motion_graphics"})
check("FG-SHARE code Tab style exempt", r == [])

r = anti_boring.audit_footage_share(
    [], {"kind": "short", "tab_style": "documentary"})
check("FG-SHARE empty documentary FAILs, not silent pass",
      r and r[0]["status"] == "FAIL", str(r))
r = anti_boring.audit_footage_share([], {"kind": "long"})
check("FG-SHARE empty long FAILs", r and r[0]["status"] == "FAIL",
      str(r))

src = open(os.path.join(os.path.dirname(__file__),
                        "doc.py")).read()
check("attach targets every scene + strict verify for Tab "
      "footage styles",
      "_tab_footage" in src
      and "_strict_taste = bool(p.get(\"taste_profile\")) "
          "or _tab_footage" in src)

print(f"\ndocfootagetest: {P} pass, {F} fail")
sys.exit(1 if F else 0)
