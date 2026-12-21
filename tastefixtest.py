#!/usr/bin/env python3
"""Rig tastefix Dec21: script gate rejects generic fallback, repair
route recovers, total brain failure raises (never fallback success),
kinetic bg flips + continuous motion, all concepts still frame."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engines.template_script import (write_script, validate,  # noqa
                                     ScriptFailed)

fails = []


def check(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


FALLBACK = [{"caption": c, "tts": "x"} for c in (
    "Julie gurinchi telusa?", "Simple ga cheptha, vinu.",
    "Idhi chaala use avthundhi.", "Time kuda save avthundhi.",
    "Try chesi chudu okkasari.", "Nachithe share cheyyi!")]
check("old fallback rejected by gate",
      len(validate("Julie", FALLBACK, "Julie app")) >= 3)

GOOD = {"title": "Julie App", "lines": [
    {"caption": "Julie app telusa neeku?", "tts": "జూలీ యాప్ తెలుసా నీకు?"},
    {"caption": "Idea cheppu, video ready", "tts": "ఐడియా చెప్పు, వీడియో రెడీ"},
    {"caption": "Julie edit kuda chesthundhi", "tts": "జూలీ ఎడిట్ కూడా చేస్తుంది"},
    {"caption": "App kuda build chesthundhi", "tts": "యాప్ కూడా బిల్డ్ చేస్తుంది"},
    {"caption": "Kevalam 10 rupees maatrame", "tts": "కేవలం 10 రూపీస్ మాత్రమే"},
    {"caption": "Julie tho start cheyyi ippude", "tts": "జూలీతో స్టార్ట్ చెయ్యి ఇప్పుడే"}]}
check("topic script passes gate",
      validate(GOOD["title"], GOOD["lines"], "Julie app") == [])

calls = {"n": 0}


def flaky(key, model, messages):
    calls["n"] += 1
    if calls["n"] == 1:
        raise RuntimeError("openai/gpt-oss-20b HTTP 429")
    if calls["n"] == 2:  # generic -> must trigger repair re-prompt
        return json.dumps({"title": "Julie", "lines": FALLBACK})
    assert "REJECTED" in messages[-1]["content"]
    return json.dumps(GOOD)


title, lines = write_script("Julie app", "motion graphics video",
                            keys=["k1", "k2"], call=flaky,
                            sleep=lambda s: None)
check("429+generic repaired to topic script",
      title == "Julie App" and len(lines) == 6 and calls["n"] == 3)


def dead(key, model, messages):
    raise RuntimeError("HTTP 429")


try:
    write_script("Julie app", "", keys=["k1"], call=dead,
                 sleep=lambda s: None)
    check("brain dead raises, no fallback", False)
except ScriptFailed:
    check("brain dead raises, no fallback", True)

src = open(os.path.join(os.path.dirname(__file__), "runner.py")).read()
check("runner has no generic fallback lines",
      "Simple ga cheptha" not in src and "write_script" in src)
check("alia te_alia 1.2 unchanged",
      "speed=1.2" in src and '"te_alia"' in open(os.path.join(
          os.path.dirname(__file__), "engines/alia_voice.py")).read())

beats = [{"caption": "Julie app telusa neeku?", "start": 0.25,
          "dur": 1.4, "end": 1.65},
         {"caption": "Idea cheppu video ready", "start": 1.83,
          "dur": 1.4, "end": 3.23},
         {"caption": "Kevalam 10 rupees maatrame", "start": 3.41,
          "dur": 1.4, "end": 4.81}]
from engines.present_concepts import SCENES  # noqa
import numpy as np  # noqa
f0 = np.asarray(SCENES["kinetic"](0.9, beats, 5.3, "Julie App")
                .convert("RGB"), dtype=int)
f1 = np.asarray(SCENES["kinetic"](2.4, beats, 5.3, "Julie App")
                .convert("RGB"), dtype=int)
f0b = np.asarray(SCENES["kinetic"](1.15, beats, 5.3, "Julie App")
                 .convert("RGB"), dtype=int)
check("kinetic bg flips per beat (ink vs cream)",
      abs(f0.mean() - f1.mean()) > 60)
check("kinetic continuous motion within beat",
      np.abs(f0 - f0b).mean() > 0.5)
for cid, scene in SCENES.items():
    check(f"concept frame {cid}",
          scene(2.4, beats, 5.3, "Julie App").size == (1080, 1920))

print("FAILURES:", fails if fails else "none")
sys.exit(1 if fails else 0)
