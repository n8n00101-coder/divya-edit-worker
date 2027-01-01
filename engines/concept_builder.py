"""Julie concept-builder leg (2027-01-01): order -> checklist/
reference -> module generate -> QC stills, in runner code.

Root gap: only hand-written concept modules existed (Stirling,
Archimedes screw). A NEW concept order (e.g. "washing machine ela
pani chesthundhi") parsed to zero heroes and either failed empty or
fell to generic create; an Archimedes order validated, then the
runner rendered the size-sheet frames (wrong output). This leg is
the automatic path for engine/appliance explainers:

  order text -> parse_concept()      (known concept or fail closed)
             -> build_plan()         (checklist + reference dims/views
                                      + flow route + camera formula)
             -> generate_module()    (spec -> Blender module file;
                                      existing hand modules reused)
             -> run_qc_stills()      (Blender headless, fail closed
                                      without a binary, never fake)
             -> qc_check()           (checklist coverage from the
                                      module's own audit.json, bbox
                                      dims vs reference, PNG res,
                                      skillpack quality gate)

QC stills are NOT delivery: full 1920x1080 orbit video + label-blind
side-by-side vs reference photos stay owed (QUALITY_LOCK). Specs
below are divya-written appliance layouts at real dimensions
(1 unit = 1 m, G2a); reference "views" are the views the QC stills
must match, photo side-by-side is a delivery gate, not claimed here.
"""
import json, math, os, re, struct, subprocess, time

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "teardown_assets")
CHECKLIST_FLOOR = 25
QC_FRAMES = (24, 72, 120, 168, 228, 276)  # one per camera segment
QC_NAMES = ("qc_hero.png", "qc_cutaway.png", "qc_part.png",
            "qc_flow.png", "qc_exploded.png", "qc_final.png")

# --- shared palette: physicallybased.info-style values, no plastic
# look (metallic/rough per teardown_skillpack.MATERIALS).
PALETTE = {
    "enamel":  {"c": [0.74, 0.76, 0.79], "met": 0.1, "rough": 0.32},
    "steel":   {"c": [0.62, 0.66, 0.70], "met": 1.0, "rough": 0.28},
    "chrome":  {"c": [0.75, 0.78, 0.82], "met": 1.0, "rough": 0.15},
    "dark":    {"c": [0.05, 0.055, 0.06], "met": 0.6, "rough": 0.4},
    "rubber":  {"c": [0.08, 0.08, 0.09], "met": 0.0, "rough": 0.9},
    "plastic": {"c": [0.55, 0.57, 0.60], "met": 0.0, "rough": 0.42},
    "concrete": {"c": [0.42, 0.42, 0.40], "met": 0.0, "rough": 0.8},
    "floor":   {"c": [0.52, 0.50, 0.47], "met": 0.0, "rough": 0.85},
    "water":   {"c": [0.05, 0.45, 0.95], "met": 0.0, "rough": 0.12,
                "alpha": 0.75},
    "glass":   {"c": [0.55, 0.78, 0.88], "met": 0.0, "rough": 0.08,
                "alpha": 0.28},
    "blue":    {"c": [0.04, 0.30, 0.80], "met": 0.1, "rough": 0.35},
    "orange":  {"c": [0.88, 0.16, 0.008], "met": 0.1, "rough": 0.45},
    "teal":    {"c": [0.02, 0.42, 0.45], "met": 0.35, "rough": 0.35},
    "red":     {"c": [0.72, 0.08, 0.05], "met": 0.2, "rough": 0.38},
    "yellow":  {"c": [0.90, 0.65, 0.05], "met": 0.0, "rough": 0.5},
    "green":   {"c": [0.10, 0.55, 0.25], "met": 0.0, "rough": 0.5},
    "screen":  {"c": [0.02, 0.10, 0.14], "met": 0.0, "rough": 0.2,
                "emit": [0.1, 0.7, 0.9]},
    "lamp":    {"c": [0.95, 0.92, 0.80], "met": 0.0, "rough": 0.4,
                "emit": [1.0, 0.95, 0.8]},
    "hi":      {"c": [1.0, 0.55, 0.02], "met": 0.0, "rough": 0.3,
                "emit": [1.0, 0.45, 0.0]},
}


def _p(n, s, loc, size, m, rot=(0, 0, 0), g="static", hero=True):
    return {"n": n, "s": s, "loc": list(loc), "size": list(size),
            "m": m, "rot": list(rot), "g": g, "hero": hero}


def _washing_machine():
    P = []
    A = P.append
    A(_p("floor", "box", (0, 0, -0.02), (3.0, 2.4, 0.04), "floor",
         hero=False))
    for sx in (-1, 1):
        A(_p("side panel", "box", (sx * 0.285, 0, 0.445),
             (0.03, 0.58, 0.81), "enamel"))
    A(_p("top panel", "box", (0, 0, 0.835), (0.60, 0.60, 0.03), "enamel"))
    A(_p("back panel", "box", (0, 0.285, 0.445), (0.60, 0.03, 0.81),
         "enamel", g="back"))
    A(_p("bottom panel", "box", (0, 0, 0.055), (0.60, 0.60, 0.03),
         "enamel"))
    # front panel as strips around the door opening (group: front)
    for loc, size in (((-0.26, -0.29, 0.44), (0.08, 0.03, 0.44)),
                      ((0.26, -0.29, 0.44), (0.08, 0.03, 0.44)),
                      ((0, -0.29, 0.755), (0.60, 0.03, 0.19)),
                      ((0, -0.29, 0.13), (0.60, 0.03, 0.18))):
        A(_p("front panel", "box", loc, size, "enamel", g="front"))
    A(_p("control panel", "box", (0, -0.308, 0.775), (0.58, 0.015, 0.13),
         "enamel", g="front"))
    A(_p("detergent drawer", "box", (-0.19, -0.318, 0.775),
         (0.17, 0.012, 0.11), "plastic", g="front"))
    A(_p("drawer groove", "box", (-0.19, -0.326, 0.735),
         (0.13, 0.006, 0.015), "dark", g="front"))
    A(_p("control knob", "cyl", (0, -0.325, 0.775), (0.035, 0.04),
         "dark", rot=(90, 0, 0), g="front"))
    A(_p("knob marker", "box", (0, -0.347, 0.80), (0.008, 0.004, 0.02),
         "orange", g="front"))
    A(_p("display screen", "box", (0.18, -0.318, 0.79),
         (0.16, 0.01, 0.06), "screen", g="front"))
    for i in range(4):
        A(_p("control button", "cyl", (0.125 + i * 0.037, -0.32, 0.74),
             (0.011, 0.012), "dark", rot=(90, 0, 0), g="front"))
    A(_p("filter flap", "box", (0.18, -0.308, 0.10), (0.16, 0.012, 0.12),
         "plastic", g="front"))
    # door (group: door)
    A(_p("door frame", "torus", (0, -0.315, 0.44), (0.215, 0.032),
         "chrome", rot=(90, 0, 0), g="door"))
    A(_p("door glass", "sphere", (0, -0.30, 0.44), (0.19, 0.055, 0.19),
         "glass", g="door"))
    A(_p("door hinge", "box", (-0.245, -0.31, 0.44), (0.04, 0.03, 0.12),
         "steel", g="door"))
    A(_p("door latch", "box", (0.24, -0.31, 0.44), (0.025, 0.025, 0.05),
         "dark", g="door"))
    A(_p("rubber gasket", "torus", (0, -0.265, 0.44), (0.20, 0.028),
         "rubber", rot=(90, 0, 0)))
    # outer tub (static) + water
    A(_p("outer tub", "tube", (0, -0.02, 0.44), (0.255, 0.40),
         "plastic", rot=(90, 0, 0)))
    A(_p("tub back", "cyl", (0, 0.18, 0.44), (0.255, 0.02), "plastic",
         rot=(90, 0, 0)))
    A(_p("tub water", "box", (0, -0.02, 0.26), (0.40, 0.34, 0.09),
         "water"))
    # drum rotor: local coords around pivot (0,-0.03,0.44), spin = Y
    A(_p("stainless drum", "tube", (0, 0, 0), (0.24, 0.38), "steel",
         rot=(90, 0, 0), g="drum"))
    A(_p("drum back disc", "cyl", (0, 0.19, 0), (0.24, 0.015), "steel",
         rot=(90, 0, 0), g="drum"))
    A(_p("drum rim", "torus", (0, -0.19, 0), (0.24, 0.015), "chrome",
         rot=(90, 0, 0), g="drum"))
    for k in range(3):
        a = math.radians(30 + k * 120)
        A(_p("drum lifter", "box",
             (math.cos(a) * 0.20, 0, math.sin(a) * 0.20),
             (0.055, 0.34, 0.07), "plastic", rot=(0, -math.degrees(a), 0),
             g="drum"))
    for ring_r, cnt in ((0.08, 8), (0.15, 12)):
        for k in range(cnt):
            a = 2 * math.pi * k / cnt
            A(_p("drum perforation", "sphere",
                 (math.cos(a) * ring_r, 0.178, math.sin(a) * ring_r),
                 (0.008, 0.004, 0.008), "dark", g="drum"))
    for loc, m in (((-0.08, -0.05, -0.13), "red"),
                   ((0.07, 0.02, -0.14), "yellow"),
                   ((0.0, -0.10, -0.10), "teal")):
        A(_p("clothes bundle", "sphere", loc, (0.10, 0.09, 0.08), m,
             g="drum"))
    # drive + suspension + plumbing
    A(_p("drive shaft", "cyl", (0, 0.215, 0.44), (0.025, 0.07), "steel",
         rot=(90, 0, 0)))
    A(_p("motor", "cyl", (0, 0.25, 0.44), (0.13, 0.06), "dark",
         rot=(90, 0, 0)))
    A(_p("motor rotor disc", "cyl", (0, 0.225, 0.44), (0.10, 0.02),
         "orange", rot=(90, 0, 0)))
    A(_p("counterweight", "box", (0, -0.16, 0.72), (0.44, 0.12, 0.14),
         "concrete", g="weight"))
    for sx in (-1, 1):
        A(_p("suspension spring", "cyl", (sx * 0.20, -0.02, 0.76),
             (0.012, 0.12), "steel"))
        A(_p("shock absorber", "cyl", (sx * 0.22, -0.02, 0.15),
             (0.02, 0.20), "dark", rot=(0, sx * 12, 0)))
    A(_p("inlet valve", "box", (0.20, 0.20, 0.78), (0.09, 0.08, 0.06),
         "blue"))
    A(_p("inlet hose", "cyl", (0.20, 0.42, 0.70), (0.018, 0.38), "blue",
         rot=(25, 0, 0), hero=False))
    A(_p("drain pump", "box", (-0.18, -0.16, 0.12), (0.14, 0.14, 0.12),
         "plastic"))
    A(_p("pump filter cap", "cyl", (-0.18, -0.29, 0.12), (0.035, 0.03),
         "dark", rot=(90, 0, 0), g="front"))
    A(_p("drain hose", "cyl", (-0.24, 0.42, 0.32), (0.016, 0.55),
         "plastic", rot=(-18, 0, 0), hero=False))
    A(_p("power cord", "cyl", (0.26, 0.40, 0.20), (0.008, 0.45), "dark",
         rot=(30, 0, 0), hero=False))
    for sx in (-1, 1):
        for sy in (-1, 1):
            A(_p("adjustable foot", "cyl", (sx * 0.24, sy * 0.24, 0.02),
                 (0.025, 0.04), "rubber"))
    return {
        "label": "Front-load washing machine",
        "aliases": ("washing machine", "washer"),
        "dims_m": [0.60, 0.65, 0.85],  # W x D(incl door) x H, standard
        "route": "inlet valve->detergent drawer->outer tub->drum "
                 "tumbles clothes in water->drain pump->drain hose; "
                 "motor+shaft spin, springs/shocks/counterweight "
                 "hold the tub",
        "reference_views": ["front: door circle centre, control strip "
                            "top, drawer left knob centre display right",
                            "cutaway: gasket->drum->tub->motor stack "
                            "on one axis, counterweight on top"],
        "groups": {"front": {"explode": [0, -0.45, 0]},
                   "back": {"explode": [0, 0.50, 0]},
                   "door": {"explode": [0, -0.85, 0]},
                   "weight": {"explode": [0, 0, 0.22]},
                   "drum": {"pivot": [0, -0.03, 0.44], "spin_axis": "y",
                            "spin_rps": 0.45, "explode": [0, -0.28, 0]}},
        "parts": P,
        "labels": [("DOOR", (-0.58, -0.55, 0.44)),
                   ("DRUM", (0.58, -0.55, 0.30)),
                   ("MOTOR", (0.58, -0.55, 0.62)),
                   ("INLET", (0.58, -0.55, 0.85)),
                   ("DRAIN PUMP", (-0.58, -0.55, 0.10))],
        "arrows": [((0.20, -0.05, 0.98), (180, 0, 0), "blue"),
                   ((-0.18, -0.45, 0.12), (90, 0, 0), "orange"),
                   ((0.0, -0.48, 0.70), (90, 0, 0), "blue")],
        "highlights": [((0, -0.34, 0.44), 0.30, (90, 0, 0), 1),
                       ((-0.19, -0.34, 0.775), 0.13, (90, 0, 0), 2),
                       ((0.20, 0.20, 0.78), 0.11, (90, 0, 0), 3)],
        "camera": [(-38, 18, 2.3, 1.05, (0, 0, 0.45)),
                   (18, -24, 1.7, 0.75, (0, -0.08, 0.44)),
                   (-22, 26, 1.45, 1.02, (0, -0.10, 0.72)),
                   (-35, 25, 2.5, 1.25, (0, 0, 0.45)),
                   (-35, 35, 2.7, 1.15, (0, -0.15, 0.45)),
                   (35, -18, 2.3, 1.05, (0, 0, 0.45))],
    }


def _refrigerator():
    P = []
    A = P.append
    A(_p("floor", "box", (0, 0, -0.02), (3.0, 2.4, 0.04), "floor",
         hero=False))
    for sx in (-1, 1):
        A(_p("side panel", "box", (sx * 0.335, 0, 0.925),
             (0.03, 0.64, 1.75), "enamel"))
    A(_p("top panel", "box", (0, 0, 1.785), (0.70, 0.68, 0.03), "enamel"))
    A(_p("back panel", "box", (0, 0.325, 0.925), (0.70, 0.03, 1.75),
         "enamel"))
    A(_p("bottom panel", "box", (0, 0, 0.065), (0.70, 0.68, 0.03),
         "enamel"))
    A(_p("freezer divider", "box", (0, 0, 1.22), (0.64, 0.60, 0.04),
         "plastic"))
    # doors (groups explode forward; interior revealed)
    A(_p("freezer door", "box", (0, -0.335, 1.51), (0.68, 0.04, 0.54),
         "enamel", g="door_top"))
    A(_p("fridge door", "box", (0, -0.335, 0.63), (0.68, 0.04, 1.14),
         "enamel", g="door_bot"))
    for z, h, g in ((1.51, 0.50, "door_top"), (0.63, 1.08, "door_bot")):
        A(_p("door gasket", "box", (0, -0.31, z), (0.62, 0.015, h),
             "rubber", g=g))
    A(_p("freezer handle", "cyl", (0.28, -0.385, 1.32), (0.014, 0.30),
         "chrome", g="door_top"))
    A(_p("fridge handle", "cyl", (0.28, -0.385, 1.02), (0.014, 0.42),
         "chrome", g="door_bot"))
    A(_p("logo plate", "box", (-0.20, -0.36, 1.68), (0.14, 0.008, 0.035),
         "chrome", g="door_top"))
    for z in (1.80, 1.24, 0.10):
        A(_p("door hinge", "box", (0.33, -0.33, z), (0.05, 0.04, 0.04),
             "steel"))
    # interior
    for z in (0.55, 0.85, 1.45):
        A(_p("glass shelf", "box", (0, -0.02, z), (0.60, 0.48, 0.012),
             "glass"))
    A(_p("crisper drawer", "box", (0, -0.04, 0.28), (0.56, 0.44, 0.30),
         "glass"))
    A(_p("vegetables", "sphere", (-0.12, -0.08, 0.34), (0.13, 0.12, 0.09),
         "green"))
    A(_p("vegetables", "sphere", (0.13, -0.02, 0.34), (0.11, 0.11, 0.08),
         "orange"))
    for loc, m in (((-0.18, -0.10, 0.68), "red"), ((0.0, -0.06, 0.68),
                   "yellow"), ((0.18, -0.12, 0.68), "teal")):
        A(_p("food box", "box", loc, (0.13, 0.13, 0.22), m))
    for x in (-0.20, -0.08, 0.04):
        A(_p("bottle", "cyl", (x, 0.08, 0.98), (0.035, 0.24), "blue"))
        A(_p("bottle cap", "cyl", (x, 0.08, 1.115), (0.018, 0.03), "red"))
    A(_p("egg tray", "box", (0.18, -0.10, 0.90), (0.20, 0.14, 0.05),
         "plastic"))
    for i in range(4):
        A(_p("egg", "sphere", (0.115 + i * 0.045, -0.10, 0.945),
             (0.018, 0.018, 0.023), "enamel"))
    A(_p("door bin", "box", (0, -0.27, 0.80), (0.52, 0.07, 0.16),
         "glass", g="door_bot"))
    A(_p("interior light", "box", (0, 0.24, 1.12), (0.16, 0.03, 0.05),
         "lamp"))
    A(_p("evaporator cover", "box", (0, 0.27, 1.52), (0.44, 0.03, 0.40),
         "plastic"))
    A(_p("fan grille", "torus", (0, 0.245, 1.58), (0.09, 0.012), "dark",
         rot=(90, 0, 0)))
    for k in range(5):  # fan rotor, local around pivot, spin = Y
        a = math.radians(k * 72)
        A(_p("fan blade", "box",
             (math.cos(a) * 0.045, 0, math.sin(a) * 0.045),
             (0.07, 0.008, 0.035), "plastic",
             rot=(0, -math.degrees(a), 25), g="fan"))
    A(_p("thermostat knob", "cyl", (0.24, 0.10, 1.10), (0.03, 0.04),
         "dark", rot=(90, 0, 0)))
    # refrigeration circuit at the back
    A(_p("compressor", "sphere", (-0.15, 0.24, 0.20), (0.13, 0.11, 0.11),
         "dark"))
    A(_p("compressor pipe", "cyl", (-0.15, 0.30, 0.42), (0.012, 0.30),
         "chrome"))
    A(_p("refrigerant tube", "cyl", (0.18, 0.30, 0.90), (0.010, 1.30),
         "orange"))
    for i in range(6):
        A(_p("condenser coil", "cyl", (0, 0.375, 0.55 + i * 0.19),
             (0.011, 0.56), "dark", rot=(0, 90, 0), hero=False))
    A(_p("drain pan", "box", (0.15, 0.18, 0.10), (0.30, 0.24, 0.04),
         "plastic"))
    A(_p("power cord", "cyl", (0.28, 0.44, 0.35), (0.008, 0.55), "dark",
         rot=(25, 0, 0), hero=False))
    for sx in (-1, 1):
        for sy in (-1, 1):
            A(_p("adjustable foot", "cyl", (sx * 0.28, sy * 0.26, 0.025),
                 (0.028, 0.05), "rubber"))
    return {
        "label": "Double-door refrigerator",
        "aliases": ("refrigerator", "fridge"),
        "dims_m": [0.70, 0.72, 1.80],
        "route": "compressor squeezes refrigerant->condenser coils "
                 "throw heat out back->evaporator+fan blow cold air "
                 "inside->thermostat cycles the compressor",
        "reference_views": ["front: freezer door top third, fridge "
                            "door below, handles right, logo top-left",
                            "cutaway: shelves/crisper inside, "
                            "compressor+coils at back bottom"],
        "groups": {"door_top": {"explode": [0, -0.55, 0]},
                   "door_bot": {"explode": [0, -0.85, 0]},
                   "fan": {"pivot": [0, 0.255, 1.58], "spin_axis": "y",
                           "spin_rps": 2.0, "explode": [0, 0, 0]}},
        "parts": P,
        "labels": [("FREEZER", (-0.55, -0.55, 1.55)),
                   ("SHELVES", (0.55, -0.55, 0.85)),
                   ("FAN", (0.55, -0.55, 1.58)),
                   ("COMPRESSOR", (-0.55, -0.55, 0.20)),
                   ("COILS", (0.55, -0.55, 0.35))],
        "arrows": [((0.0, -0.10, 1.32), (180, 0, 0), "blue"),
                   ((0.35, 0.45, 1.20), (0, 0, -90), "orange"),
                   ((-0.15, -0.45, 0.20), (90, 0, 0), "orange")],
        "highlights": [((0, -0.36, 0.85), 0.42, (90, 0, 0), 1),
                       ((-0.15, 0.24, 0.20), 0.20, (90, 0, 0), 2),
                       ((0, 0.40, 1.02), 0.42, (90, 0, 0), 3)],
        "camera": [(-35, 18, 3.4, 1.5, (0, 0, 0.95)),
                   (18, -22, 2.6, 1.15, (0, -0.08, 0.90)),
                   (118, 172, 3.2, 1.4, (0, 0.10, 0.85)),
                   (-32, 20, 3.6, 1.6, (0, 0, 0.95)),
                   (-32, 32, 3.8, 1.5, (0, -0.18, 0.95)),
                   (32, -16, 3.4, 1.5, (0, 0, 0.95))],
    }


SPECS = {"washing_machine": _washing_machine,
         "refrigerator": _refrigerator}
# Hand-written modules already proven; builder reuses, never regens.
EXISTING = {"archimedes": "build_archimedes.py",
            "stirling": "build_stirling.py"}
_ALIASES = {"archimedes": ("archimedes",), "stirling": ("stirling",)}
for _k, _fn in SPECS.items():
    _ALIASES[_k] = _fn()["aliases"]

_HOW = (r"ela\s+pani", r"how\s+(does|do|it\s+works?)", r"\bworking\b",
        r"\bexplainer\b", r"\bteardown\b", r"\bcutaway\b",
        r"\bexploded\b", r"lopala", r"3d\s*(video|explainer|model)")


def parse_concept(brief):
    """Concept key if the order names a known concept AND asks how
    it works / for a 3D explainer. Generic orders not hijacked."""
    low = str(brief or "").lower()
    if not any(re.search(p, low) for p in _HOW):
        return None
    for key, aliases in _ALIASES.items():
        if any(a in low for a in aliases):
            return key
    return None


def is_concept_order(brief):
    return parse_concept(brief) is not None


def checklist_of(spec):
    seen = []
    for p in spec["parts"]:
        if p["n"] not in seen:
            seen.append(p["n"])
    return seen + ["flow arrows", "part labels", "highlight rings"]


def build_plan(brief):
    """order -> plan dict. Unknown concept = exact blockers,
    fail closed (research owed), never a generic fallthrough."""
    key = parse_concept(brief)
    if key is None:
        return {"ok": False, "concept": None, "blockers": [
            "concept: none known in order — checklist/reference "
            "research owed before modelling (known: "
            + ", ".join(sorted(_ALIASES)) + ")"]}
    if key in EXISTING:
        from engines.teardown_skillpack import CONCEPTS
        c = CONCEPTS[key]
        return {"ok": True, "concept": key, "source": "existing-module",
                "module": os.path.join(ASSETS, EXISTING[key]),
                "checklist_items": c["checklist"],
                "checklist_floor": c["floor"],
                "reference_views": c["refs"], "route": c["route"],
                "qc_frames": list(QC_FRAMES), "qc_names": list(QC_NAMES),
                "blockers": []}
    spec = SPECS[key]()
    checklist = checklist_of(spec)
    blockers = []
    if len(checklist) < CHECKLIST_FLOOR:
        blockers.append(f"checklist {len(checklist)}/{CHECKLIST_FLOOR}")
    if len(spec["reference_views"]) < 2:
        blockers.append("reference views <2")
    if not all(spec["dims_m"]):
        blockers.append("reference dims owed")
    return {"ok": not blockers, "concept": key, "source": "generated",
            "label": spec["label"], "checklist": checklist,
            "checklist_items": len(checklist),
            "checklist_floor": CHECKLIST_FLOOR,
            "reference": {"dims_m": spec["dims_m"],
                          "views": spec["reference_views"],
                          "photo_side_by_side":
                              "owed before delivery, not claimed"},
            "route": spec["route"], "qc_frames": list(QC_FRAMES),
            "qc_names": list(QC_NAMES), "blockers": blockers,
            "_spec": spec}

# --- generated Blender module runtime (spec JSON + this code) ---
_RUNTIME = r'''
import bpy, json, math, os
from mathutils import Vector
SPEC = json.loads(SPEC_JSON)
OUT = os.environ.get("OUT", os.path.expanduser("~/workspace/concept-out"))
FPS = 24; END = 288
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = END
sc.render.fps = FPS
_res = os.environ.get("RES", "1280x720").split("x")
sc.render.resolution_x, sc.render.resolution_y = int(_res[0]), int(_res[1])
sc.render.resolution_percentage = 100
try: sc.render.engine = 'BLENDER_EEVEE_NEXT'
except Exception: sc.render.engine = 'BLENDER_EEVEE'
try:
    sc.eevee.taa_render_samples = int(os.environ.get("SAMPLES", "64"))
    sc.eevee.use_bloom = False; sc.eevee.use_ssr = False
    sc.eevee.use_shadow = True
    sc.eevee.shadow_cube_size = '512'
    sc.eevee.shadow_cascade_size = '512'
except Exception as e: print(e)
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'Medium High Contrast'
world = bpy.data.worlds.new("W"); sc.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.82, 0.84, 0.86, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.55

def mat(n, d):
    m = bpy.data.materials.new(n); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*d["c"], 1)
    b.inputs["Metallic"].default_value = d.get("met", 0)
    b.inputs["Roughness"].default_value = d.get("rough", .45)
    if d.get("alpha", 1) < 1:
        b.inputs["Alpha"].default_value = d["alpha"]
        m.blend_method = 'BLEND'; m.show_transparent_back = False
    if d.get("emit"):
        try:
            b.inputs["Emission Color"].default_value = (*d["emit"], 1)
            b.inputs["Emission Strength"].default_value = 3
        except Exception: pass
    return m
M = {k: mat(k, v) for k, v in SPEC["palette"].items()}

def finish(o, m, bevel=0.006):
    if m: o.data.materials.append(m)
    if bevel and o.type == 'MESH':
        mod = o.modifiers.new("bev", 'BEVEL')
        mod.width = bevel; mod.segments = 2
    return o

def make(p):
    n, s, loc, size = p["n"], p["s"], p["loc"], p["size"]
    rot = tuple(math.radians(a) for a in p["rot"])
    if s == "box":
        bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
        o = bpy.context.object; o.dimensions = size
        bpy.ops.object.transform_apply(location=False, rotation=False,
                                       scale=True)
    elif s in ("cyl", "tube"):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=48, radius=size[0], depth=size[1], location=loc,
            rotation=rot,
            end_fill_type='NOTHING' if s == "tube" else 'NGON')
        o = bpy.context.object
        if s == "tube":
            sol = o.modifiers.new("sol", 'SOLIDIFY'); sol.thickness = .008
    elif s == "torus":
        bpy.ops.mesh.primitive_torus_add(
            major_radius=size[0], minor_radius=size[1], major_segments=64,
            minor_segments=16, location=loc, rotation=rot)
        o = bpy.context.object
    elif s == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=loc,
                                             rotation=rot)
        o = bpy.context.object; o.scale = size
    elif s == "cone":
        bpy.ops.mesh.primitive_cone_add(
            vertices=32, radius1=size[0], radius2=size[1], depth=size[2],
            location=loc, rotation=rot)
        o = bpy.context.object
    else:
        raise ValueError("shape " + s)
    o.name = n
    return finish(o, M[p["m"]], 0.004 if s != "box" else 0.006)

# group empties (explode / spin pivots); parts parented after creation
groups = {}
for gname, g in SPEC["groups"].items():
    bpy.ops.object.empty_add(location=g.get("pivot", (0, 0, 0)))
    e = bpy.context.object; e.name = "grp_" + gname; groups[gname] = e
hero_objs = []
for p in SPEC["parts"]:
    o = make(p)
    if p["g"] in groups:
        o.parent = groups[p["g"]]
        o.location = p["loc"]  # local for pivot groups, world otherwise
        o.rotation_euler = tuple(math.radians(a) for a in p["rot"])
    if p.get("hero"):
        hero_objs.append(o)
arrows = []
for loc, rot, m in SPEC["arrows"]:
    a = make({"n": "flow arrow", "s": "cone", "loc": loc,
              "size": [0.035, 0.004, 0.11], "m": m, "rot": rot,
              "g": "static", "hero": False})
    arrows.append(a)
his = []
for loc, R, rot, seg in SPEC["highlights"]:
    h = make({"n": "highlight ring", "s": "torus", "loc": loc,
              "size": [R, 0.012], "m": "hi", "rot": rot,
              "g": "static", "hero": False})
    his.append((h, seg))
for body, loc in SPEC["labels"]:
    bpy.ops.object.text_add(location=loc)
    o = bpy.context.object; o.name = "label"
    o.data.body = body; o.data.size = SPEC["label_size"]
    o.data.align_x = 'CENTER'; o.data.extrude = .002
    o.rotation_euler = (math.pi / 2, 0, 0)
    o.data.materials.append(M["dark"])
def light(n, loc, e, size=4):
    bpy.ops.object.light_add(type='AREA', location=loc)
    o = bpy.context.object; o.name = n; o.data.energy = e
    o.data.shape = 'DISK'; o.data.size = size
    o.rotation_euler = (Vector(SPEC["camera"][0][4]) - Vector(loc)
                        ).to_track_quat('-Z', 'Y').to_euler()
    return o
_t = SPEC["camera"][0][4]; _s = SPEC["scene_scale"]
light('key', (_t[0] + 3*_s, _t[1] - 4*_s, _t[2] + 4*_s), 70*_s*_s, 4)
light('fill', (_t[0] - 3*_s, _t[1] - 2*_s, _t[2] + 2.5*_s), 35*_s*_s, 3)
light('rim', (_t[0], _t[1] + 4*_s, _t[2] + 3*_s), 50*_s*_s, 3)
bpy.ops.object.camera_add(); cam = bpy.context.object; sc.camera = cam
cam.data.lens = 36; cam.data.clip_end = 100

def smooth(x):
    x = max(0.0, min(1.0, x)); return x * x * (3 - 2 * x)
def hold_u(u):  # pause at segment start+end (camera formula law)
    return smooth((u - 0.18) / 0.64)
def explode_amt(f):
    if f < 193: return 0
    if f < 220: return smooth((f - 193) / 27)
    if f <= 240: return 1
    return smooth(1 - (f - 240) / 24) if f <= 264 else 0
SEGS = SPEC["camera"]
for f in range(1, END + 1):
    sc.frame_set(f); t = (f - 1) / FPS; ex = explode_amt(f)
    for gname, g in SPEC["groups"].items():
        e = groups[gname]; piv = Vector(g.get("pivot", (0, 0, 0)))
        e.location = piv + Vector(g.get("explode", (0, 0, 0))) * ex
        if g.get("spin_axis"):
            ang = t * 2 * math.pi * g.get("spin_rps", 0.5)
            e.rotation_euler = tuple(
                ang if ax == g["spin_axis"] else 0 for ax in "xyz")
        e.keyframe_insert("location", frame=f)
        e.keyframe_insert("rotation_euler", frame=f)
    seg = min(5, (f - 1) // 48); u = hold_u(((f - 1) % 48) / 47)
    a0, a1, rad, h, target = SEGS[seg]; target = Vector(target)
    ang = math.radians(a0 + (a1 - a0) * u)
    r = rad - (0.12 * rad * math.sin(u * math.pi) if seg in (1, 2) else 0)
    cam.location = (target.x + math.sin(ang) * r,
                    target.y - math.cos(ang) * r, h)
    cam.rotation_euler = (target - cam.location
                          ).to_track_quat('-Z', 'Y').to_euler()
    cam.keyframe_insert("location", frame=f)
    cam.keyframe_insert("rotation_euler", frame=f)
    for a in arrows:
        s = 1 if 145 <= f <= 192 else 0.001; a.scale = (s,) * 3
        a.keyframe_insert("scale", frame=f)
    for hi, hseg in his:
        s = 1 if hseg == seg else 0.001; hi.scale = (s,) * 3
        hi.keyframe_insert("scale", frame=f)
os.makedirs(OUT, exist_ok=True)
# audit at rest pose: part coverage + hero bbox vs reference dims
sc.frame_set(1)
bpy.context.view_layer.update()
counts = {}
for o in bpy.data.objects:
    if o.type in ('MESH', 'FONT'):
        base = o.name.split('.')[0]
        counts[base] = counts.get(base, 0) + 1
lo = Vector((1e9,) * 3); hi_v = Vector((-1e9,) * 3)
_dg = bpy.context.evaluated_depsgraph_get()
for o in hero_objs:
    ev = o.evaluated_get(_dg)
    me = ev.to_mesh()
    for v in me.vertices:
        w = ev.matrix_world @ v.co
        lo = Vector(map(min, lo, w)); hi_v = Vector(map(max, hi_v, w))
    ev.to_mesh_clear()
audit = {"concept": SPEC["concept"], "part_counts": counts,
         "hero_bbox_m": [round(hi_v[i] - lo[i], 4) for i in range(3)],
         "reference_dims_m": SPEC["dims_m"],
         "res": [sc.render.resolution_x, sc.render.resolution_y],
         "samples": int(os.environ.get("SAMPLES", "64"))}
with open(os.path.join(OUT, "audit.json"), "w") as fh:
    json.dump(audit, fh, indent=1)
bpy.ops.wm.save_as_mainfile(
    filepath=os.path.join(OUT, SPEC["concept"] + ".blend"))
if os.environ.get("QC_STILLS", "1") == "1":
    _all = list(zip(SPEC["qc_frames"], SPEC["qc_names"]))
    _want = os.environ.get("QC_FRAMES")
    if _want:
        _all = [x for x in _all if str(x[0]) in _want.split(",")]
    for fr, name in _all:
        sc.frame_set(fr); sc.render.filepath = os.path.join(OUT, name)
        bpy.ops.render.render(write_still=True); print("QC", name, flush=True)
print("CONCEPT_BUILD_OK", SPEC["concept"], END)
if os.environ.get("RENDER_ANIM"):
    _fr = os.environ.get("FRAME_RANGE")
    if _fr:
        a, b = _fr.split('-'); sc.frame_start = int(a); sc.frame_end = int(b)
    import time; s = time.time()
    os.makedirs(os.path.join(OUT, "frames"), exist_ok=True)
    sc.render.filepath = os.path.join(OUT, "frames", "f")
    sc.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(animation=True)
    print("ANIM_SECS", round(time.time() - s, 1), flush=True)
'''


def generate_module(plan, out_dir):
    """Spec -> standalone Blender module file in out_dir. Returns
    path. Existing hand modules are reused as-is (no regen)."""
    if plan["source"] == "existing-module":
        return plan["module"]
    spec = dict(plan["_spec"])
    spec["concept"] = plan["concept"]
    spec["palette"] = PALETTE
    spec["qc_frames"] = list(QC_FRAMES)
    spec["qc_names"] = list(QC_NAMES)
    spec["label_size"] = 0.045 if plan["concept"] == "washing_machine" \
        else 0.06
    spec["scene_scale"] = max(spec["dims_m"])
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "build_%s.py" % plan["concept"])
    header = ('"""%s — GENERATED by engines/concept_builder.py.\n'
              "Checklist %d items: %s\nReference dims (m) %s; views: %s\n"
              "Route: %s\nCamera: skillpack CAMERA_FORMULA 6 segments, "
              "pause-hold. QC stills != delivery.\n\"\"\"\n"
              % (spec["label"], plan["checklist_items"],
                 ", ".join(plan["checklist"]), spec["dims_m"],
                 "; ".join(spec["reference_views"]), spec["route"]))
    with open(path, "w") as f:
        f.write(header)
        f.write("SPEC_JSON = %r\n" % json.dumps(spec))
        f.write(_RUNTIME)
    return path


def run_qc_stills(module_path, out_dir, frames=None, timeout=1500):
    """Blender headless QC stills. No binary = fail closed."""
    from engines.teardown_render import find_blender, WALL
    b = find_blender()
    if not b:
        return {"ok": False, "wall": WALL}
    os.makedirs(out_dir, exist_ok=True)
    env = dict(os.environ, OUT=out_dir, QC_STILLS="1")
    if frames:
        env["QC_FRAMES"] = ",".join(str(f) for f in frames)
    t = time.time()
    r = subprocess.run([b, "-b", "--factory-startup", "--python",
                        module_path], capture_output=True, text=True,
                       env=env, timeout=timeout)
    pngs = sorted(f for f in os.listdir(out_dir) if f.endswith(".png"))
    audit = None
    ap = os.path.join(out_dir, "audit.json")
    if os.path.isfile(ap):
        audit = json.load(open(ap))
    return {"ok": r.returncode == 0 and bool(pngs), "rc": r.returncode,
            "secs": round(time.time() - t, 1), "pngs": pngs,
            "audit": audit, "tail": (r.stdout + r.stderr)[-800:]}


def _png_res(path):
    with open(path, "rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", head[16:24])


def qc_check(plan, out_dir, run):
    """Checklist coverage + dims + PNG res + quality gate.
    Returns list of failures; empty = QC stills pass."""
    from engines.teardown_skillpack import quality_gate
    bad = []
    if not run.get("ok"):
        return ["render failed: " + str(run.get("wall") or
                                        run.get("tail", ""))[-300:]]
    audit = run.get("audit") or {}
    if plan["source"] == "generated":
        counts = audit.get("part_counts") or {}
        for item in plan["checklist"]:
            key = {"flow arrows": "flow arrow", "part labels": "label",
                   "highlight rings": "highlight ring"}.get(item, item)
            if not counts.get(key):
                bad.append("checklist missing in scene: " + item)
        got, want = audit.get("hero_bbox_m"), plan["reference"]["dims_m"]
        if not got:
            bad.append("audit: hero bbox missing")
        else:
            for i, axis in enumerate("WDH"):
                if abs(got[i] - want[i]) > 0.05 * want[i]:
                    bad.append("dims %s got %.3fm want %.3fm (>5%%)"
                               % (axis, got[i], want[i]))
    for name in run.get("pngs") or []:
        res = _png_res(os.path.join(out_dir, name))
        if not res:
            bad.append(name + ": not a PNG")
            continue
        bad += [name + ": " + x for x in
                quality_gate(audit.get("samples", 64), True,
                             res[0], res[1])]
        if os.path.getsize(os.path.join(out_dir, name)) < 10000:
            bad.append(name + ": suspiciously small (blank?)")
    if not run.get("pngs"):
        bad.append("no QC stills produced")
    return bad


def run_concept(brief, out_dir, frames=None):
    """Full leg: order -> plan -> module -> QC stills -> QC verdict.
    Writes plan.json (spec stripped) into out_dir. Never claims a
    finished video; delivery gates stay with the caller."""
    os.makedirs(out_dir, exist_ok=True)
    plan = build_plan(brief)
    public = {k: v for k, v in plan.items() if not k.startswith("_")}
    if not plan["ok"]:
        return {"ok": False, "stage": "plan", "plan": public,
                "blockers": plan["blockers"]}
    module = generate_module(plan, out_dir)
    public["module"] = module
    with open(os.path.join(out_dir, "plan.json"), "w") as f:
        json.dump(public, f, indent=1)
    run = run_qc_stills(module, out_dir, frames=frames)
    failures = qc_check(plan, out_dir, run)
    return {"ok": not failures, "stage": "qc", "plan": public,
            "module": module, "pngs": run.get("pngs") or [],
            "secs": run.get("secs"), "audit": run.get("audit"),
            "qc_failures": failures,
            "delivery": "QC stills only — full 1920x1080 orbit video "
                        "+ reference photo side-by-side still owed"}
