"""Divya 3D method skill pack for Julie (2026-12-31, replace fix).

One simple pack, no patch layers: heroes with verified dims +
detail checklists + materials + blocking + gates. Julie brain and
runner load THIS. Method transfer, not divya brain copy.
Sources: APPLY-FORMULA.md, TEARDOWN_3D_PROCEDURE.md, asset-library,
physicallybased.info (CC0 values), CozyClay blocking pattern only.
"""
PACK = "divya-3d-skillpack-1"

# checklist = divya audit lists (Dec 29-30). Asset = divya blueprint
# module path vendored in engines/teardown_assets/ (proven renders,
# NOT a CC0 claim; exact CC0 car/whale/burj do not exist). Render:
# engines/teardown_render.py (Blender headless; fail-closed w/o it).
HEROES = {
    "human": {"label_m": 1.75, "exact": True, "floor": 25,
              "checklist": 25, "refs": 2,
              "asset": "MakeHuman CC0 sculpted (asset-library starter)",
              "route": "sculpted CC0 mesh, never code doll"},
    "car": {"label_m": 4.63, "exact": True, "floor": 25,
            "checklist": 25, "refs": 2, "asset": "blueprint module engines/teardown_assets/build_car_v2.py (Corolla E210 loft+arch-cut, divya-proven Dec30, NOT CC0)",
            "route": "Toyota Corolla E210 blueprint 4630x1780x1435 "
                     "wheelbase2700; arch cut 69mm gap, no stick lines"},
    "whale": {"label_m": 30, "exact": False, "floor": 25,
              "checklist": 25, "refs": 2, "asset": "blueprint module engines/teardown_assets/build_ref_fix.py build_whale + sheet build_size_v4.py (divya-proven, NOT CC0)",
              "route": "blue whale anatomy: head25% flippers3.6 "
                       "fluke7.6 pleats eye mouth notch"},
    "burj khalifa": {"label_m": 828, "exact": True, "floor": 25,
                     "checklist": 29, "refs": 2, "asset": "blueprint module engines/teardown_assets/burj_module.py build_burj_correct (divya-proven, NOT CC0)",
                     "route": "Y-plan 3 wings 27 spiral setbacks "
                              "spire glass fins podium (SOM/CTBUH)"},
    "house": {"label_m": 9, "exact": False, "floor": 20,
              "checklist": 20, "refs": 2, "asset": "blueprint module engines/teardown_assets/build_size_v4.py build_house (divya sheet v4, NOT CC0)",
              "route": "complete house: tiles windows door porch "
                       "chimney downpipe foundation"},
    "stadium": {"label_m": 176, "exact": False, "floor": 20,
                "checklist": 20, "refs": 2, "asset": "blueprint module engines/teardown_assets/build_size_v4.py build_stadium (divya sheet v4, NOT CC0)",
                "route": "bowl tiers seats roof pitch105x68 arches"},
    "asteroid": {"label_m": 19.8, "exact": False, "floor": 20,
                 "checklist": 20, "refs": 2, "asset": "blueprint module engines/teardown_assets/build_size_v4.py build_rock/chely (divya sheet v4, NOT CC0)",
                 "route": "dark crater rock, never sand colour"},
}

MATERIALS = {  # physicallybased.info CC0, plastic look = FAIL
    "rule": "values from physicallybased.info, never guessed",
    "metal": "metallic=1 rough~0.3", "car_paint": "clearcoat IOR~1.5",
    "plastic": "rough~0.4", "tyre": "rough~0.9 dark",
    "glass": "blue-grey reflective", "rock": "dark charcoal rough1",
}
BLOCKING = ("blocking-first: hero->inside->part close->cutaway->final; "
            "every camera angle has reason; parts divide one by one; "
            "active label only near part; captions <=5 words empty space")
GATES = ("G2a dims<=1% 1unit=1m", "G2b checklist100% single miss=FAIL",
         "G2c reference side-by-side + label-blind recognisable",
         "G2d colour/texture identity", "G2e bevelled edges",
         "G2f detail density blank face<=30%",
         "audit>=2 rounds defect list closed",
         "correct numbers + wrong shape = FAIL")
LEGS = ("research", "assets", "render", "voice")  # order->legs->output
