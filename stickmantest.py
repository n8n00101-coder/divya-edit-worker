"""stickmantest.py — stickman documentary style tests."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import stickman_styles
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


style = stickman_styles.get_style("doc_style_stickman")
check("style spec exists", bool(style))
check("style template named", style and style["template"] == "stickman")
check("blur-pad vertical banned in spec",
      style and "banned" in style["motion_rules"]["vertical"])

prof = taste_pack.get_profile("stickman")
check("taste profile resolves",
      prof and prof["id"] == "doc_style_stickman")
check("code-drawn footage floor 0", prof["footage_share_min"] == 0.0)
check("blur_pad in banned visuals",
      "blur_pad_vertical" in prof["banned_visuals"])

sel = tool_routing.select_tools("make a stickman documentary film")
check("routing selects doc-style-render",
      "doc-style-render" in sel["caps"])
check("routing offers stickman_style_render",
      "stickman_style_render" in sel["tools"])
check("routing pulls voice dependency", "divi_voice" in sel["tools"])

bad = gates.style_checks(prof, media_info={"vertical_mode": "blur_pad"})
check("blur-pad vertical gate fails",
      any(c["rule"] == "TASTE-STICKMAN-VERTICAL"
          and c["status"] == "FAIL" for c in bad))
good = gates.style_checks(prof, media_info={"vertical_mode": "full_frame"})
check("full-frame vertical gate passes",
      not any(c["rule"] == "TASTE-STICKMAN-VERTICAL" for c in good))

print(f"{PASS}/{PASS + FAIL} passed")
sys.exit(1 if FAIL else 0)
