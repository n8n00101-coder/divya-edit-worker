"""harkformattest.py — rig for the Hark graphic-beat format
template + visual-match gate (2026-11-28 v2 rejection).

  (a) hark_format_plan builds the measured zones: persistent
      two-line title, graphic beats, karaoke, footer, WPM exact.
  (b) v3-shaped plan passes every HARK-FORMAT check.
  (c) v2-shaped plan (footage scenes + punch-ins, no title /
      karaoke / footer, sparse narration) FAILS the format gate.
  (d) routing: a Hark-format task picks hark_format_plan +
      hark_format_check; a poem task still matched=False.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import hark_format
import hark_gates
import tool_routing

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


SENTENCES = [
    "Why does loneliness hurt like real pain?",
    "Because your brain treats rejection like an injury.",
    "In 2023 one in four adults worldwide felt lonely.",
    "Research links it to higher risk of early death.",
    "Your stress stays high and your sleep breaks.",
    "It is not about being alone at all.",
    "One real conversation can start reversing it.",
    "So message one person today not tomorrow.",
]

print("(a) format plan")
plan = hark_format.build_hark_format_plan(
    ["WHY LONELINESS", "HURTS LIKE PAIN"], SENTENCES, 30.0)
check("format tag", plan["format"] == "hark-graphic")
check("title persistent", plan["top_title"]["persistent"] is True
      and len(plan["top_title"]["lines"]) == 2)
check("beats = sentences", len(plan["scenes"]) == 8)
check("beats per10 exact", plan["graphic_beats_per_10s"] == 2.67,
      str(plan["graphic_beats_per_10s"]))
words = sum(len(s.split()) for s in SENTENCES)
check("wpm exact", plan["narration_wpm"] == round(words / 30 * 60, 1),
      str(plan["narration_wpm"]))
check("karaoke+footer", plan["karaoke_highlight"] is True
      and plan["footer"] == "WHO TAUGHT US")

print("(b) v4-shaped passes (format + depth)")
plan4 = hark_format.build_hark_format_plan(
    ["WHY LONELINESS", "HURTS LIKE PAIN"], SENTENCES, 30.0,
    loudness={"integrated_lufs": -14.1, "true_peak_dbtp": -1.45},
    sources=["Gallup 2023", "Holt-Lunstad 2015", "Gallup 2023",
             "Holt-Lunstad 2015", "Cacioppo 2011", "Murthy 2023",
             "Murthy 2023", "WHO 2023"])
checks = hark_gates.check_format(plan4)
check("all format+depth checks pass",
      all(c["status"] == "PASS" for c in checks),
      str([(c["rule"], c["status"]) for c in checks]))
print("(b2) v3-shaped fails depth")
checks3 = hark_gates.check_format(plan)
fails3 = [c["rule"] for c in checks3 if c["status"] == "FAIL"]
check("v3 fails microtext", "HARK-DEPTH-MICROTEXT" in fails3,
      str(fails3))
check("v3 fails loudness", "HARK-DEPTH-LOUDNESS" in fails3,
      str(fails3))

print("(c) v2-shaped fails")
v2 = {
    "require_format": True,
    "scenes": [{"kind": "footage", "clip": "a.mp4", "duration": 5.0},
               {"kind": "footage", "clip": "b.mp4", "duration": 5.0}],
    "edit_moves": {"cuts": 9, "punch_ins": 6, "sfx": 8},
    "caption_fontsize": 90, "caption_emphasis": True,
    "narration_wpm": 48.0,
}
checks = hark_gates.check_format(v2)
fails = [c["rule"] for c in checks if c["status"] == "FAIL"]
check("v2 fails title", "HARK-FORMAT-TITLE" in fails, str(fails))
check("v2 fails beats", "HARK-FORMAT-BEATS" in fails, str(fails))
check("v2 fails karaoke", "HARK-FORMAT-KARAOKE" in fails, str(fails))
check("v2 fails footer", "HARK-FORMAT-FOOTER" in fails, str(fails))
check("v2 fails wpm", "HARK-FORMAT-WPM" in fails, str(fails))
plain = {"scenes": [{"kind": "footage", "clip": "a.mp4",
                     "duration": 4.0}]}
check("undeclared format untouched",
      hark_gates.check_format(plain) == [])

print("(d) routing")
sel = tool_routing.select_tools(
    "make a who taught us film in hark format with karaoke")
names = sel.get("tools") or sel.get("selected") or []
flat = str(sel)
check("format task picks plan tool", "hark_format_plan" in flat, flat)
check("format task picks check tool", "hark_format_check" in flat, flat)
sel2 = tool_routing.select_tools("write a poem about the moon")
check("poem still unmatched", sel2.get("matched") is False, str(sel2))

print(f"\n{PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
