#!/usr/bin/env python3
"""Rig: template registry completeness, held NEVER, variety,
caption cap, every concept renders a frame, family modules import."""
import importlib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import template_registry as tr  # noqa

fails = []


def check(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


check("kanika 58 rows", len(tr.kanika_rows()) == 58)
check("concepts >=12", len(tr.CONCEPTS) >= 12)
for fam in ["present5", "styles5b-swiss", "motion-sites", "paperanimator",
            "vox", "clean-intro", "retro-archival", "whitestair",
            "prompt-motion"]:
    check(f"family {fam}", any(v[0] == fam for v in tr.CONCEPTS.values()))
check("layout variants not concepts",
      not any(v in tr.CONCEPTS for v in tr.LAYOUT_VARIANTS))
check("held watermark", tr.held_hit("watermark remover style lo cheyyi") == "watermark_remover")
check("held clothes", tr.held_hit("AI clothes remover video") == "clothes_remover")
check("held paid copy", tr.held_hit("copy the paid template as-it-is") == "paid_template_copy")
check("held clean order", tr.held_hit("Julie gurinchi motion graphics video") is None)
picks = tr.pick_beat_features("watermark remover hook counter showcase captions")
held_ids = {r[0] for r in tr.kanika_rows() if r[5] == "held"}
check("held never picked", not (set(picks) & held_ids) and len(picks) > 0)
c1 = tr.pick_concept("Julie app gurinchi", "motion graphics video")
c2 = tr.pick_concept("phone battery drain", "motion graphics video", last_concept=c1)
check(f"variety concept differs ({c1} vs {c2})", c1 != c2)
check("named concept wins", tr.pick_concept("x", "", named="journey") == "journey")

import compliance  # noqa
_ws = [(i * 0.3, 0.3, w) for i, w in enumerate(
    "Julie ki cheppu edit chesi isthundhi app kuda build chesthundhi".split())]
chunks = compliance.chunk_caption_words(_ws, 3, 7)
check("caption chunks <=5", all(len(c) <= 5 for c in chunks))
src = open(os.path.join(os.path.dirname(__file__), "doc.py")).read()
check("doc long caption cap 5", "(4, 7)" not in src)

beats = [{"caption": "Idea undha? Video ready!", "start": 0.25, "dur": 1.5, "end": 1.75},
         {"caption": "Julie ki cheppu, edit isthundhi.", "start": 1.93, "dur": 1.8, "end": 3.73},
         {"caption": "App kuda build chesthundhi.", "start": 3.91, "dur": 1.4, "end": 5.31}]
from engines.present_concepts import SCENES  # noqa
for cid, scene in SCENES.items():
    img = scene(2.6, beats, 5.8, "Julie")
    check(f"concept frame {cid}", img.size == (1080, 1920))

import engines  # noqa
for mod in engines.FAMILY_MODULES:
    try:
        importlib.import_module(mod)
        check(f"import {mod}", True)
    except Exception as e:
        check(f"import {mod} ({str(e)[:80]})", False)

print("FAILURES:", fails if fails else "none")
sys.exit(1 if fails else 0)
