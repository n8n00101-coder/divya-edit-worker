"""tabstyletest.py — rig for Tab's editing upgrade (2026-12-06).

Bad plans must FAIL their named Tab gate; a clean Tab plan
passes; comma numbers parse whole; percent lines never
default to zero; all 4 styles build plans.
"""
import copy
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import hark_gates
import hark_produce
import tab_styles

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


def fails(plan):
    return {c["rule"] for c in hark_gates.tab_checks(plan)
            if c["status"] == "FAIL"}


SENTS = [
    "Why does loneliness hurt like physical pain?",
    "In one study, 12,000 adults reported daily loneliness.",
    "Lonely people face 26 percent higher risk of early death.",
    "Your brain reads rejection as a real injury signal.",
    "Small daily contact makes recovery stronger and better.",
    "One honest conversation can restart the healing today.",
]
LOUD = {"integrated_lufs": -14.1, "true_peak_dbtp": -2.0}


def good_plan(style="hybrid"):
    plan = tab_styles.build_tab_plan(
        style, ["WHY LONELINESS", "HURTS LIKE PAIN"],
        SENTS, 18.0,
        sources=["SOURCE: STUDY"] * len(SENTS),
        bg_clips=([f"c{i}.mp4" for i in range(len(SENTS))]
                  if style == "documentary" else
                  [None, "h1.mp4", None, "h3.mp4", None,
                   "h5.mp4"] if style == "hybrid" else []))
    plan["loudness"] = LOUD
    return plan


# Number parsing (Tab bug 1)
check("comma number parses whole",
      hark_produce._num("12,000 adults") == 12000)
check("number words compose",
      hark_produce._num("twelve thousand adults") == 12000)
check("spoken numbers keep commas",
      hark_gates._spoken_numbers("12,000 adults") == {12000.0})
kind, data = hark_produce._kind_data(
    "Many people feel percent worse today.", 0, [])
check("percent without number never defaults to zero",
      not (kind == "ring" and data.get("pct") == 0),
      f"{kind} {data}")
kind, data = hark_produce._kind_data(
    "Risk rises 26 percent higher here.", 0, [])
check("negative percent is red",
      kind == "ring" and data.get("color") == "red")
kind, data = hark_produce._kind_data(
    "Recovery grows 26 percent better here.", 0, [])
check("positive percent is green",
      kind == "ring" and data.get("color") == "green")

# Clean plans pass in every style
for style in ("documentary", "motion_graphics",
              "kinetic_typography", "hybrid"):
    f = fails(good_plan(style))
    check(f"clean {style} plan passes Tab gates", not f,
          str(f))

base = good_plan()

p = copy.deepcopy(base)
p["scenes"][1]["overlay"] = "12 ADULTS"
p["scenes"][1]["data"] = {"value": 12}
check("split comma number fails TAB-NUMBER",
      "TAB-NUMBER" in fails(p))

p = copy.deepcopy(base)
p["scenes"][2]["data"] = {"pct": 0, "color": "red"}
p["scenes"][2]["overlay"] = "0%"
check("zero-default percent fails TAB-NUMBER",
      "TAB-NUMBER" in fails(p))

p = copy.deepcopy(base)
p["title_lines"] = ["SEXUALVIOLENCE", "HURTS"]
p["full_title"] = "SEXUAL VIOLENCE HURTS"
check("merged title words fail TAB-TITLE-FIT",
      "TAB-TITLE-FIT" in fails(p))

p = copy.deepcopy(base)
p["scenes"][1]["start"] = p["scenes"][1]["start"] + 2.0
check("timeline gap fails TAB-BLANK",
      "TAB-BLANK" in fails(p))

p = copy.deepcopy(base)
p["bg_clips"] = ["a.mp4", "a.mp4"]
check("repeated clip fails TAB-CLIP-REUSE",
      "TAB-CLIP-REUSE" in fails(p))

p = copy.deepcopy(base)
p["scenes"][0]["graphic"] = "filmstrip"
check("filmstrip fails TAB-OFFTOPIC",
      "TAB-OFFTOPIC" in fails(p))

p = copy.deepcopy(base)
p["scenes"][2]["data"] = {"pct": 26, "color": "green"}
check("green for negative stat fails TAB-OFFTOPIC",
      "TAB-OFFTOPIC" in fails(p))

p = copy.deepcopy(base)
p["scenes"][0]["duration"] = 9.0
p["scenes"][0]["end"] = p["scenes"][0]["start"] + 9.0
p["scenes"][0]["change_times"] = []
check("9s static hold fails TAB-PACING",
      "TAB-PACING" in fails(p))

p = copy.deepcopy(base)
p["scenes"][3]["overlay"] = "BANANA ORBIT QUANTUM"
p["scenes"][3]["data"] = {"keyword": "BANANA",
                          "label": "ORBIT QUANTUM"}
check("off-line visual fails TAB-LINE-MATCH",
      "TAB-LINE-MATCH" in fails(p))

p = copy.deepcopy(base)
p["caption_zone"] = [0.04, 0.84, 0.96, 0.90]
check("captions in bottom UI fail TAB-CAPTION",
      "TAB-CAPTION" in fails(p))

p = copy.deepcopy(base)
p["caption_lines"] = ["one two three four five six seven"]
check("7-word caption fails TAB-CAPTION",
      "TAB-CAPTION" in fails(p))

p = copy.deepcopy(base)
p["hook"] = "Did you know that loneliness exists?"
check("weak hook fails TAB-HOOK", "TAB-HOOK" in fails(p))

p = copy.deepcopy(base)
p["music_ducked"] = False
check("unducked music fails TAB-AUDIO",
      "TAB-AUDIO" in fails(p))

p = good_plan("documentary")
p["bg_type"] = "code"
check("documentary without footage fails TAB-STYLE",
      "TAB-STYLE" in fails(p))

# Routing picks the Tab tools for a taste-gate task
import tool_routing
sel = tool_routing.select_tools(
    "run the delivery gate before sending this video")
names = sel.get("tools") or []
check("routing offers tab_gate_check",
      "tab_gate_check" in names, str(names))

print(f"\ntabstyletest: {PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
