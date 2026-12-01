"""lemostyletest.py — wave-1 whiteboard style tests."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import lemo_render
import lemo_styles
import taste_pack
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


style = lemo_styles.get_style("doc_style_whiteboard")
check("style spec exists", bool(style))
check("style template named", style and style["template"] == "whiteboard")

prof = taste_pack.get_profile("whiteboard")
check("taste profile resolves", prof and prof["id"] == "doc_style_whiteboard")
check("code-drawn footage floor 0", prof["footage_share_min"] == 0.0)
check("profile_for_job explicit", taste_pack.profile_for_job(
    "", {"tasteProfile": "doc_style_whiteboard"})["id"]
    == "doc_style_whiteboard")

scene = {"no": 1, "graphic_type": "whiteboard",
         "label": "Why names slip away", "line": "Names slip away."}
checks = taste_pack.validate_scene(scene, prof, 0)
check("whiteboard scene passes profile checks",
      all(c["status"] == "PASS" for c in checks))

bad_scene = {"no": 1, "graphic_type": "title", "label": "Hook",
             "line": "Names slip away."}
checks = taste_pack.validate_scene(bad_scene, prof, 0)
check("title-card first beat blocked",
      any(c["status"] == "FAIL" for c in checks))

sel = tool_routing.select_tools("make a whiteboard explainer film")
check("routing selects doc-style-render",
      "doc-style-render" in sel["caps"])
check("routing offers lemo_style_render",
      "lemo_style_render" in sel["tools"])
check("routing pulls voice dependency",
      "divi_voice" in sel["tools"])

good_texts = [{"text": "Names slip away fast", "start": 0, "end": 2.4}]
check("readcheck passes readable caption",
      lemo_render.readcheck(good_texts, style) == [])
bad_texts = [{"text": "This caption has far too many words here",
              "start": 0, "end": 0.5}]
check("readcheck blocks unreadable caption",
      len(lemo_render.readcheck(bad_texts, style)) >= 1)

sc = gates.style_checks(prof, texts=bad_texts,
                        ink_samples=[{"t": 2.0, "ink": 0.0}])
check("style gates fail bad captions + blank frame",
      all(c["status"] == "FAIL" for c in sc))
sc = gates.style_checks(prof, texts=good_texts,
                        ink_samples=[{"t": 2.0, "ink": 0.05}])
check("style gates pass clean evidence",
      all(c["status"] == "PASS" for c in sc))
check("style gates inert for footage profile",
      gates.style_checks(taste_pack.PROFILES["wtu_long_sheet"],
                         texts=bad_texts) == [])

beats = [{"start": 0.0, "end": 4.0,
          "elements": [{"kind": "circle", "cx": 0.5, "cy": 0.4,
                        "r": 0.12, "ds": 0.0, "de": 0.6},
                       {"kind": "text", "text": "Names?",
                        "x": 0.5, "y": 0.65, "ds": 0.5, "de": 1.0}],
          "captions": [{"text": "Names slip away fast",
                        "start": 0.2, "end": 3.0}]}]
img = lemo_render.render_frame(2.0, beats, style)
check("frame renders at profile size", img.size == (1920, 1080))
ev = lemo_render.build_events(beats)
check("every element lands with cues", len(ev) == 4)
check("texts built from beats",
      lemo_render.build_texts(beats)[0]["text"] == "Names slip away fast")

os.environ["LEMO_FETCH"] = "1"
try:
    lemo_render._check_env()
    check("LEMO_FETCH=1 refused", False)
except RuntimeError:
    check("LEMO_FETCH=1 refused", True)
os.environ["LEMO_FETCH"] = "0"

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
