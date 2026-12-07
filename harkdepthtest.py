"""harkdepthtest.py — rig for Hark depth + layout gates
(2026-11-29, Ajju: v3 was not a 100% match; depth and
alignments must be checked, captions must never cover faces).

  (a) v3-shaped plan (stills bg, ring repeated, no microtext,
      one transition, loudness -15.87) fails depth gates.
  (b) v4-shaped plan passes depth gates.
  (c) layout planner moves captions off a face box; alignment
      gate fails an off-zone card.
  (d) hark_render smoke: 2-beat 5s render produces a playable
      mp4 with measured loudness in the corpus band.
"""

import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import hark_gates
import layout_brain

PASS = 0
FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ok {name}")
    else:
        FAIL += 1
        print(f"  FAIL {name} {extra}")


def fails_of(plan):
    return [c["rule"] for c in hark_gates.check_format(plan)
            if c["status"] == "FAIL"]


BASE = {
    "require_format": True,
    "top_title": {"lines": ["WHY LONELINESS", "HURTS LIKE PAIN"],
                  "persistent": True},
    "graphic_beats_per_10s": 2.67,
    "karaoke_highlight": True,
    "footer": "WHO TAUGHT US",
    "narration_wpm": 136.0,
    "edit_moves": {"cuts": 8, "punch_ins": 4, "sfx": 8},
}

print("(a) v3-shaped fails depth")
v3 = dict(BASE)
v3.update({
    "bg_type": "stills",
    "scenes": [{"kind": "graphic", "graphic": "ring"}
               for _ in range(8)],
    "transitions": ["cut"],
    "loudness": {"integrated_lufs": -15.87,
                 "true_peak_dbtp": -1.45},
    "layout": layout_brain.plan_layout([]),
})
f3 = fails_of(v3)
check("v3 fails bgmotion", "HARK-DEPTH-BGMOTION" in f3, str(f3))
check("v3 fails variety", "HARK-DEPTH-VARIETY" in f3, str(f3))
check("v3 fails microtext", "HARK-DEPTH-MICROTEXT" in f3, str(f3))
check("v3 fails transitions", "HARK-DEPTH-TRANSITIONS" in f3,
      str(f3))
check("v3 fails loudness", "HARK-DEPTH-LOUDNESS" in f3, str(f3))
check("v3 passes skeleton title", "HARK-FORMAT-TITLE" not in f3,
      str(f3))

print("(b) v4-shaped passes depth")
kinds = ["question", "network", "year", "ring", "list",
         "compare", "quote", "burst"]
v4 = dict(BASE)
v4.update({
    "bg_type": "footage",
    "scenes": [{"kind": "graphic", "graphic": k,
                "source": "Gallup 2023"} for k in kinds],
    "transitions": ["crossfade", "slide", "scale"],
    "loudness": {"integrated_lufs": -14.1,
                 "true_peak_dbtp": -1.45},
    "layout": layout_brain.plan_layout([]),
})
f4 = fails_of(v4)
check("v4 no fails", f4 == [], str(f4))

print("(c) layout planner")
face_low = [{"kind": "face", "box": [0.4, 0.84, 0.6, 0.90]}]
lay = layout_brain.plan_layout(face_low)
check("captions moved off face", lay["caption_moved"] is True
      and lay["caption_overlap"] == 0.0, str(lay))
lc = {c["rule"]: c["status"]
      for c in layout_brain.check_layout(lay)}
check("layout face gate passes", lc.get("HARK-LAYOUT-FACE")
      == "PASS", str(lc))
bad = layout_brain.plan_layout([])
bad["zones"]["card"] = [0.20, 0.30, 0.80, 0.60]
bc = {c["rule"]: c["status"]
      for c in layout_brain.check_layout(bad)}
check("off-zone card fails alignment",
      bc.get("HARK-LAYOUT-ALIGN") == "FAIL", str(bc))
cover = layout_brain.plan_layout(
    [{"kind": "face", "box": [0.4, 0.81, 0.6, 0.85]}])
cover["zones"]["captions"] = [0.04, 0.800, 0.96, 0.855]
cover["subjects"] = [{"kind": "face",
                      "box": [0.4, 0.81, 0.6, 0.85]}]
cc = {c["rule"]: c["status"]
      for c in layout_brain.check_layout(cover)}
check("caption over face fails", cc.get("HARK-LAYOUT-FACE")
      == "FAIL", str(cc))

print("(d) render smoke")
try:
    import hark_render
    tmp = tempfile.mkdtemp(prefix="harkdepth-")
    voice = os.path.join(tmp, "voice.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
         "-i", "sine=frequency=180:duration=5", "-c:a",
         "pcm_s16le", voice], check=True, timeout=60)
    words = [{"w": w, "s": i * 0.55, "e": i * 0.55 + 0.4}
             for i, w in enumerate(
                 "why does loneliness hurt like real pain "
                 "today".split())]
    plan = {
        "title_lines": ["WHY LONELINESS", "HURTS LIKE PAIN"],
        "duration_s": 5.0,
        "beats": [
            {"pill": "THE QUESTION", "kind": "question",
             "data": {"text": "PAIN?"}, "source": "Gallup 2023",
             "start": 0.0, "end": 2.5},
            {"pill": "2023", "kind": "year",
             "data": {"year": "2023", "sub": "GALLUP",
                      "icon": "people"},
             "source": "Gallup 2023", "start": 2.5, "end": 5.0},
        ],
    }
    out = os.path.join(tmp, "smoke.mp4")
    ok, info = hark_render.render_film(plan, words, voice, [],
                                       out)
    check("render ok", ok, str(info)[:200])
    check("render file exists", ok and os.path.getsize(out) > 10000)
    if ok:
        loud = info.get("loudness") or {}
        lufs = loud.get("integrated_lufs")
        check("loudness in band", lufs is not None
              and -15.1 <= lufs <= -13.4, str(loud))
except Exception as e:
    check("render smoke ran", False, str(e)[:200])

print(f"\n{PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
