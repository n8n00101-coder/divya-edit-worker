"""editmovestest.py — rig for editing moves + assembly-only gates.

Born from Ajju's 2026-11-28 rejection of proof_hark_film.mp4:
footage assembly with basic captions passed the old gates. Now:
  (a) beat_cut_plan: open/cut/punch beats exact on a fixture.
  (b) punch_in_plan: zoom steps exact, capped.
  (c) sfx_plan + caption_emphasis exact.
  (d) HARK-EDIT-DENSITY: the v1-shaped plan (cuts only) FAILS;
      a beat-edited plan passes; missing move data fails honest.
  (e) HARK-CAPTION: fontsize 54 / no emphasis FAILS; 84 + emphasis
      passes; undeclared size fails honest.
  (f) routing: an editing task picks edit_beat_plan.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import editing_moves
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


def status(checks, rule):
    return [c["status"] for c in checks if c["rule"] == rule]


WORDS = [
    {"word": "Nobody", "start": 0.0, "end": 0.8},
    {"word": "checks", "start": 0.8, "end": 1.22},
    {"word": "on", "start": 1.22, "end": 1.54},
    {"word": "you.", "start": 1.54, "end": 1.84},
    {"word": "silence", "start": 2.6, "end": 3.1},
]

print("(a) beat cuts")
beats = editing_moves.beat_cut_plan(WORDS)
check("beats exact",
      beats == [{"t": 0.0, "type": "open", "word": "Nobody"},
                {"t": 0.8, "type": "punch", "word": "checks"},
                {"t": 2.6, "type": "cut", "word": "silence"}],
      str(beats))

print("(b) punch-ins")
keys = editing_moves.punch_in_plan(WORDS)
check("zoom keys exact",
      keys == [{"t": 0.0, "zoom": 1.0},
               {"t": 0.0, "zoom": 1.16},
               {"t": 0.8, "zoom": 1.32},
               {"t": 2.6, "zoom": 1.45}], str(keys))

print("(c) sfx + captions")
check("sfx exact",
      editing_moves.sfx_plan(beats) ==
      [{"t": 0.0, "sfx": "impact", "word": "Nobody"},
       {"t": 0.8, "sfx": "tick", "word": "checks"},
       {"t": 2.6, "sfx": "whoosh", "word": "silence"}])
caps = editing_moves.caption_emphasis(WORDS)
check("caption chunks exact",
      caps == [{"start": 0.0, "end": 1.54,
                "text": "Nobody checks on", "emphasis": "Nobody"},
               {"start": 1.54, "end": 3.1,
                "text": "you. silence", "emphasis": "silence"}],
      str(caps))
check("density exact",
      editing_moves.edit_density(
          {"cuts": 10, "punch_ins": 8, "sfx": 10}, 40) ==
      {"moves": 28, "duration_s": 40.0, "per_10s": 7.0})

print("(d) edit-density gate")
scenes = [{"kind": "footage", "clip": "a.mp4", "duration": 15.0},
          {"kind": "footage", "clip": "b.mp4", "duration": 15.0}]
v1 = hark_gates.hark_checks(
    {"scenes": scenes,
     "edit_moves": {"cuts": 6, "punch_ins": 0, "sfx": 0}})
check("assembly-only plan fails density",
      status(v1, "HARK-EDIT-DENSITY") == ["FAIL"], str(v1))
v2 = hark_gates.hark_checks(
    {"scenes": scenes,
     "edit_moves": {"cuts": 10, "punch_ins": 8, "sfx": 10}})
check("beat-edited plan passes density",
      status(v2, "HARK-EDIT-DENSITY") == ["PASS"], str(v2))
none = hark_gates.hark_checks({"scenes": scenes})
check("missing move data fails honest",
      status(none, "HARK-EDIT-DENSITY") == ["FAIL"], str(none))

print("(e) caption gate")
small = hark_gates.hark_checks(
    {"scenes": scenes, "caption_fontsize": 54,
     "caption_emphasis": False})
check("basic captions fail",
      status(small, "HARK-CAPTION") == ["FAIL"], str(small))
big = hark_gates.hark_checks(
    {"scenes": scenes, "caption_fontsize": 84,
     "caption_emphasis": True})
check("big emphasis captions pass",
      status(big, "HARK-CAPTION") == ["PASS"], str(big))
check("undeclared caption size fails honest",
      status(none, "HARK-CAPTION") == ["FAIL"], str(none))

print("(f) measured bounds")
long_static = hark_gates.hark_checks(
    {"scenes": [{"kind": "footage", "clip": "a.mp4",
                 "duration": 20.0}]})
check("static 20s hold fails pacing",
      status(long_static, "HARK-PACING") == ["FAIL"],
      str(long_static))
long_moving = hark_gates.hark_checks(
    {"scenes": [{"kind": "footage", "clip": "a.mp4",
                 "duration": 20.0, "internal_moves": 4}]})
check("20s scene with internal beats passes pacing",
      status(long_moving, "HARK-PACING") == ["PASS"],
      str(long_moving))
quiet = hark_gates.hark_checks(
    {"scenes": scenes,
     "loudness": {"true_peak_db": -3.0, "integrated_lufs": -20.0},
     "silence_gaps": []})
check("LUFS below Hark range fails",
      status(quiet, "HARK-AUDIO") == ["PASS", "FAIL", "PASS"],
      str(quiet))
hark_loud = hark_gates.hark_checks(
    {"scenes": scenes,
     "loudness": {"true_peak_db": -1.5, "integrated_lufs": -14.1},
     "silence_gaps": []})
check("Hark-median loudness passes",
      status(hark_loud, "HARK-AUDIO") == ["PASS", "PASS", "PASS"],
      str(hark_loud))

print("(g) routing")
sel = tool_routing.select_tools(
    "edit the video with beat cuts and sfx")
check("editing task picks edit_beat_plan",
      "edit_beat_plan" in sel["tools"], str(sel))

print(f"\n{PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
