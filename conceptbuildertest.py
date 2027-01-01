"""Concept-builder rig test: python3 conceptbuildertest.py
Order -> checklist/reference -> module generate -> QC stills.
Real Blender render (washing machine, 3 of 6 QC frames to bound
CPU time; full leg renders all 6). No network/quota. Set
CONCEPT_TEST_FRAMES=all for all 6, =none to skip rendering."""
import os, py_compile, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engines.concept_builder import (build_plan, generate_module,
                                    is_concept_order, parse_concept,
                                    qc_check, run_concept)

# Detection: concept + how-it-works only; generic not hijacked.
assert parse_concept("washing machine ela pani chesthundhi 3d "
                     "explainer cheyu") == "washing_machine"
assert parse_concept("how does a refrigerator work") == "refrigerator"
assert parse_concept("archimedes screw ela pani chesthundhi") == \
    "archimedes"
assert not is_concept_order("oka funny reel video create cheyu")
assert not is_concept_order("washing machine photo pampu")

# Unknown concept fails closed with research owed, no generic route.
p = build_plan("jet engine ela pani chesthundhi 3d explainer")
assert not p["ok"] and "research owed" in p["blockers"][0], p

# New concept: checklist floor + reference dims/views + route.
wm = build_plan("washing machine ela pani chesthundhi")
assert wm["ok"] and wm["source"] == "generated"
assert wm["checklist_items"] >= wm["checklist_floor"] == 25
assert wm["reference"]["dims_m"] == [0.60, 0.65, 0.85]
assert len(wm["reference"]["views"]) >= 2 and wm["route"]
for item in ("stainless drum", "motor", "rubber gasket",
             "counterweight", "drain pump", "detergent drawer"):
    assert item in wm["checklist"], item

# Second new concept proves the builder is not a one-off.
fr = build_plan("fridge ela pani chesthundhi")
assert fr["ok"] and fr["checklist_items"] >= 25

# Existing hand module reused, never regenerated.
ar = build_plan("archimedes screw ela pani chesthundhi")
assert ar["ok"] and ar["source"] == "existing-module"
assert ar["module"].endswith("build_archimedes.py")
assert os.path.isfile(ar["module"])

with tempfile.TemporaryDirectory() as td:
    for plan in (wm, fr):
        mod = generate_module(plan, td)
        py_compile.compile(mod, doraise=True)
    # QC negative: missing checklist part in audit must fail.
    fake_run = {"ok": True, "pngs": [], "audit": {
        "part_counts": {}, "hero_bbox_m": [0.6, 0.65, 0.85],
        "samples": 64}}
    bad = qc_check(wm, td, fake_run)
    assert any("checklist missing" in b for b in bad), bad
    assert any("no QC stills" in b for b in bad), bad

    mode = os.environ.get("CONCEPT_TEST_FRAMES", "3")
    if mode != "none":
        frames = None if mode == "all" else [24, 72, 228]
        out = os.path.join(td, "wm")
        res = run_concept("washing machine ela pani chesthundhi 3d "
                          "explainer cheyu", out, frames=frames)
        print("render secs", res["secs"], "pngs", res["pngs"],
              "bbox", (res["audit"] or {}).get("hero_bbox_m"))
        assert res["ok"], res["qc_failures"]
        assert os.path.isfile(os.path.join(out, "plan.json"))
        assert os.path.isfile(res["module"])
        assert len(res["pngs"]) == (6 if mode == "all" else 3)

print("concept builder tests: ALL PASS")
