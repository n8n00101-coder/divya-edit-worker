"""tesseracttest.py — Tesseract motion-graphics tests."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import taste_pack
import tesseract_styles
import tool_routing
import video_director_gates as gates

PASS = 0
FAIL = 0


def check(name, ok):
    global PASS, FAIL
    if ok:
        PASS += 1
        print(f"PASS {name}")
    else:
        FAIL += 1
        print(f"FAIL {name}")


beats = [{"kind": "stat", "data": {"value": "70%"}},
         {"kind": "chart", "data": {"points": [1, 2, 3]}},
         {"kind": "counter", "data": {"to": 100}}]
caps = [{"text": "why do we scroll", "start": 0.0, "end": 3.0},
        {"text": "the feed never ends", "start": 3.0, "end": 6.0}]
spec = tesseract_styles.build_project_spec(
    "WHY WE SCROLL", beats, caps, 9.0,
    narration_spans=[(0.0, 9.0)])
kinds = [l["kind"] for l in spec["layers"]]
check("spec pins CLI 0.8.0", spec["cli_pinned"] == "0.8.0")
check("hook title layer at top",
      "hook_title" in kinds
      and spec["layers"][0]["box"][1] < 0.2)
check("graphic beats on ~3s cadence",
      kinds.count("graphic_beat") == 3
      and [l["start"] for l in spec["layers"]
           if l["kind"] == "graphic_beat"] == [0.0, 3.0, 6.0])
check("beat keyframes carry easing",
      all(kf.get("easing") in tesseract_styles.EASINGS
          for l in spec["layers"]
          if l["kind"] == "graphic_beat"
          for kf in l["keyframes"]))
cap_layers = [l for l in spec["layers"]
              if l["kind"] == "caption_karaoke"]
check("karaoke captions bottom by default",
      cap_layers and cap_layers[0]["zone"] == "bottom-centre")
check("per-character caption animation present",
      cap_layers and len(cap_layers[0]["per_character"])
      == len(cap_layers[0]["text"]))
check("audio gain curve ducks under narration",
      any(l["kind"] == "music_bed"
          and any(p["gain_db"] == -16.0
                  for p in l["gain_curve"])
          for l in spec["layers"]))
check("clean spec validates", tesseract_styles.validate_spec(spec) == [])

# Face sits bottom-centre -> captions must move to a free zone.
face_bottom = [(0.35, 0.80, 0.30, 0.18)]
spec2 = tesseract_styles.build_project_spec(
    "HOOK", beats, caps, 9.0, subject_boxes=face_bottom)
check("caption zone avoids face at bottom",
      spec2["caption_zone"]["zone"] != "bottom-centre"
      and spec2["caption_zone"]["safe"] is True)
check("face-safe spec validates",
      tesseract_styles.validate_spec(spec2) == [])

bad = tesseract_styles.build_project_spec(
    "HOOK", beats, caps, 9.0, vertical_mode="blur_pad")
check("blur-pad vertical spec rejected",
      any("blur-pad" in p
          for p in tesseract_styles.validate_spec(bad)))
gap = tesseract_styles.build_project_spec(
    "HOOK", [{"kind": "stat", "start": 0.0, "end": 3.0},
             {"kind": "stat", "start": 9.0, "end": 12.0}],
    caps, 12.0)
check("long beat gap rejected",
      any("gap" in p for p in tesseract_styles.validate_spec(gap)))

check("render held by default",
      tesseract_styles.render_status()["render"] == "held")

prof = taste_pack.get_profile("tesseract")
check("taste profile resolves",
      prof and prof["id"] == "doc_style_tesseract")
check("blur_pad in banned visuals",
      "blur_pad_vertical" in prof["banned_visuals"])
check("caption-over-face banned",
      "caption_over_face" in prof["banned_visuals"])

sel = tool_routing.select_tools(
    "make motion graphics with tesseract for this film")
check("routing selects tesseract-motion",
      "tesseract-motion" in sel["caps"])
check("routing offers tesseract_motion_render",
      "tesseract_motion_render" in sel["tools"])
check("routing pulls layout dependency", "layout" in sel["caps"])
sel2 = tool_routing.select_tools("make a stickman documentary film")
check("stickman task does not select tesseract",
      "tesseract_motion_render" not in sel2["tools"])
sel3 = tool_routing.select_tools("hello there friend")
check("unrelated task stays unmatched",
      sel3["matched"] is False
      and "tesseract_motion_render" not in sel3["tools"])

bad_v = gates.style_checks(
    prof, media_info={"vertical_mode": "letterbox"})
check("letterbox vertical gate fails",
      any(c["rule"] == "TASTE-TESSERACT-VERTICAL"
          and c["status"] == "FAIL" for c in bad_v))
bad_c = gates.style_checks(prof, media_info={
    "vertical_mode": "full_frame",
    "caption_box": (0.10, 0.84, 0.80, 0.12),
    "subject_boxes": [(0.35, 0.80, 0.30, 0.18)]})
check("caption-over-face gate fails",
      any(c["rule"] == "TASTE-TESSERACT-CAPTION-SAFE"
          and c["status"] == "FAIL" for c in bad_c))
good = gates.style_checks(prof, media_info={
    "vertical_mode": "full_frame",
    "caption_box": (0.10, 0.84, 0.80, 0.12),
    "subject_boxes": [(0.35, 0.10, 0.30, 0.30)]})
check("safe caption gate passes",
      not any(c["rule"].startswith("TASTE-TESSERACT")
              for c in good))

print(f"{PASS}/{PASS + FAIL} passed")
sys.exit(1 if FAIL else 0)
