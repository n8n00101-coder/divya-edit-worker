"""Teardown / size-comparison dispatch (2026-12-30, fix-fast C leg).

Root bug: a size-comparison order routed to generic create_job
(brain:none, video_job started, output unverified) because
TEARDOWN_3D_PROCEDURE / APPLY-FORMULA gates were prompt-only and
never wired into the runner. Generic create then makes a
wrong-shape video or nothing checkable.

This module is the runner-side gate: detect the order, build a
manifest, validate preconditions in code, and FAIL CLOSED with
the exact blocked legs instead of falling through to generic
create. It renders nothing and claims nothing; the Kaggle render
engine plugs in only after validate_manifest() passes.

Procedure: ../TEARDOWN_3D_PROCEDURE.md
Formula:   ~/workspace/skills3d-run-dec29/APPLY-FORMULA.md (G2a-G2f)
Assets:    ~/workspace/asset-library/INDEX.md (library first, CC0)
"""
import re

STAMP = "TEARDOWN:on"

# Narrow detection: stamp, or explicit size/teardown nouns.
# Generic "video cheyu" must NOT be hijacked.
_PATTERNS = (
    r"\bsize\s*(comparison|compare|comparing)\b",
    r"\bsizes?\b[^.]{0,40}\b(compare|comparison)\b",
    r"\b(compare|comparison)\b[^.]{0,40}\bsizes?\b",
    r"\bteardown\b",
    r"\bexploded\s*(view|diagram)?\b",
    r"\bcutaway\b",
)

# Known hero dims ONLY where a workspace record states them.
# Unknown dims stay None = research owed, never guessed.
KNOWN_HEROES = {
    "human": {"label_m": 1.75, "exact": True, "checklist_floor": 25,
              "asset": "asset-library/starter/human/makehuman_base.obj (CC0)"},
    "burj khalifa": {"label_m": 828, "exact": True, "checklist_floor": 25,
                     "asset": None},  # no CC0 exact; own blueprint model owed
    "whale": {"label_m": 30, "exact": False, "checklist_floor": 25,
              "asset": None},  # exact blue-whale CC0 not verified
    "car": {"label_m": None, "exact": True, "checklist_floor": 25,
            "asset": None},  # named-car dims = manual research owed
    "house": {"label_m": None, "exact": True, "checklist_floor": 20,
              "asset": None},
    "stadium": {"label_m": None, "exact": False, "checklist_floor": 20,
                "asset": None},
    "asteroid": {"label_m": None, "exact": False, "checklist_floor": 20,
                 "asset": None},
}

GATES = ("G0", "G1", "G2a", "G2b", "G2c", "G2d", "G2e", "G2f",
         "G3", "G4", "G5", "G6", "G7", "G8", "G9", "G10", "G11", "G12")


def is_teardown_order(brief):
    text = str(brief or "")
    if STAMP in text:
        return True
    low = text.lower()
    return any(re.search(p, low) for p in _PATTERNS)


def parse_heroes(brief):
    low = str(brief or "").lower()
    return [name for name in KNOWN_HEROES if name in low]


def build_manifest(brief, legs=None):
    """legs: dict of leg->bool proven-ready, e.g.
    {"render_kaggle": False, "voice": False, "assets": False}.
    Absent leg = not ready (fail closed)."""
    legs = legs or {}
    heroes = []
    for name in parse_heroes(brief):
        h = dict(KNOWN_HEROES[name])
        h["name"] = name
        h["checklist_items"] = 0      # filled by research leg, pre-model
        h["reference_photos"] = 0     # >=2 per hero required (G2b)
        heroes.append(h)
    return {
        "kind": "teardown_size",
        "stamp": STAMP,
        "heroes": heroes,
        "gates_required": list(GATES),
        "legs": {
            "render_kaggle": bool(legs.get("render_kaggle")),
            "voice": bool(legs.get("voice")),
            "assets": bool(legs.get("assets")),
            "research": bool(legs.get("research")),
        },
        "delivery_rule": "all gates pass or no delivery; "
                         "correct numbers + wrong shape = FAIL",
    }


def validate_manifest(m):
    """Return list of exact blockers; empty = render may start."""
    problems = []
    heroes = m.get("heroes") or []
    if not heroes:
        problems.append("heroes: none parsed from brief — "
                        "name each hero object explicitly")
    if len(heroes) > 4:
        problems.append(f"scope: {len(heroes)} heroes — split the sheet, "
                        "never cut detail per object (G0/G12)")
    for h in heroes:
        if h.get("label_m") is None:
            problems.append(f"{h['name']}: labelled dimension owed "
                            "(manual/patent/agency research, G1/G2a)")
        if not h.get("asset"):
            problems.append(f"{h['name']}: no verified CC0/blueprint asset "
                            "(asset-library check owed)")
        if (h.get("checklist_items") or 0) < h.get("checklist_floor", 20):
            problems.append(f"{h['name']}: detail checklist "
                            f"{h.get('checklist_items', 0)}/"
                            f"{h.get('checklist_floor', 20)} (G2b, "
                            "written before modelling)")
        if (h.get("reference_photos") or 0) < 2:
            problems.append(f"{h['name']}: reference photos "
                            f"{h.get('reference_photos', 0)}/2 (G2b/G2c)")
    legs = m.get("legs") or {}
    if not legs.get("render_kaggle"):
        problems.append("render leg: Kaggle GPU not proven-ready "
                        "(kernel queued/cancelled, no sec/frame proof)")
    if not legs.get("voice"):
        problems.append("voice leg: no clean female Telugu leg ready "
                        "(stills-only until proven; never robotic)")
    if not legs.get("research"):
        problems.append("research leg: blueprint dims/refs not gathered")
    return problems
