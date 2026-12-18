"""Layout brain — Hark-measured grid zones + subject-aware
placement (2026-11-29, Ajju: alignment rules and procedures
must live in Julie's brain; face/person/main-subject-aware
layout).

Provenance of the methods: grid zones and sizes are measured
from Hark reference frames (batch3 corpus, frame fractions);
subject-aware placement follows standard editing craft (safe
areas, never caption over a face); detection is free and local
(OpenCV YuNet face detector when available, motion-box
fallback in pure numpy). No paid service, no scraping.

Zones are frame fractions (x0, y0, x1, y1). The planner picks
the caption zone that does not cover a detected face/person
box; alignment gates fail any zone drifting beyond tolerance.
"""

# Reference zones measured from Hark batch3 frames (fractions;
# medians: title 127-311px, card L53/R1025/T452/B1484, caption
# baseline 1607px, footer top 1717px at 1080x1920).
REF_ZONES = {
    "title": (0.04, 0.060, 0.96, 0.165),
    "card": (0.049, 0.235, 0.949, 0.773),
    "captions": (0.04, 0.829, 0.96, 0.884),
    "footer": (0.20, 0.901, 0.80, 0.931),
}
ALIGN_TOL = 0.02  # +-2% of frame dimension

# Sizes as rules (fractions of frame height unless noted).
SIZE_RULES = {
    "title_font_h": 0.049,
    "caption_font_h": 0.034,
    "card_w": 0.90,          # of frame width
    "safe_margin_x": 0.04,   # of frame width
    "stat_font_h": 0.083,
}

# Effects rules (when each move is used).
EFFECT_RULES = {
    "graphic_change_s": 3.0,       # one graphic beat ~every 3s
    "transition_s": 0.3,           # crossfade between beats
    "punch_in": "on emphasis words inside a beat",
    "counter": "numbers count up over the first 60% of a beat",
    "sfx": "one accent per beat change + tick on stat land",
}

# Caption candidate zones, ranked: default under the card,
# then tighter under the card, then highest still under the
# card (card bottom 0.773 + 0.006 gap). The old third zone
# (0.749-0.804) sat ON the card: planner/gates never checked
# caption-vs-card, so a low face pushed captions over the
# card with every gate PASS (2026-12-18 audit).
CAPTION_CANDIDATES = [
    (0.04, 0.829, 0.96, 0.884),
    (0.04, 0.789, 0.96, 0.844),
    (0.04, 0.779, 0.96, 0.834),
]


def _overlap(a, b):
    x = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    y = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    return x * y


def _expand(box, m=0.02):
    return (box[0] - m, box[1] - m, box[2] + m, box[3] + m)


# Tab profile zones (2026-12-06): captions end above the
# bottom-20% Shorts/Reels UI area; the card shrinks so captions
# never overlap it; the watermark sits under the title, clear
# of the caption band.
TAB_ZONES = {
    "title": (0.04, 0.045, 0.96, 0.160),
    "card": (0.049, 0.205, 0.949, 0.700),
    "captions": (0.04, 0.720, 0.96, 0.790),
    "footer": (0.20, 0.165, 0.80, 0.195),
}

# Tab caption candidates, ranked: default, then highest still
# under the card (card bottom 0.700 + 0.006 gap; bottom stays
# above the 0.80 Shorts/Reels UI area). The tab planner used
# to return the fixed zone even with a face in the caption
# band (caption_moved always False, 2026-12-18 audit).
TAB_CAPTION_CANDIDATES = [
    (0.04, 0.720, 0.96, 0.790),
    (0.04, 0.706, 0.96, 0.776),
]


def _norm_kind(subject):
    kind = subject.get("kind") if isinstance(subject, dict) else None
    return kind.strip().lower() if isinstance(kind, str) else ""


def plan_layout(subjects=None, foreground=False, profile=None):
    # Kind/profile casing must not bypass safety: kind "Face"
    # over the captions passed every gate and the planner never
    # moved captions; profile "Tab" skipped the UI safe-area
    # gate (2026-12-19 audit). Normalize before comparing.
    if isinstance(profile, str) and profile.strip().lower() == "tab":
        subjects = subjects or []
        avoid = [_expand(s["box"]) for s in subjects
                 if _norm_kind(s) in ("face", "person")]
        chosen = None
        best = None
        for cand in TAB_CAPTION_CANDIDATES:
            ov = sum(_overlap(cand, b) for b in avoid) \
                + _overlap(cand, TAB_ZONES["card"])
            if ov == 0.0:
                chosen = (cand, 0.0)
                break
            if best is None or ov < best[1]:
                best = (cand, ov)
        if chosen is None:
            chosen = best or (TAB_CAPTION_CANDIDATES[0], 0.0)
        zones = {k: list(v) for k, v in TAB_ZONES.items()}
        zones["captions"] = list(chosen[0])
        return {
            "profile": "tab",
            "zones": zones,
            "caption_overlap": round(chosen[1], 5),
            "caption_moved": chosen[0] != TAB_CAPTION_CANDIDATES[0],
            "subjects": subjects,
            "foreground_subject": bool(foreground),
            "sizes": SIZE_RULES,
            "effects": EFFECT_RULES,
            "align_tol": ALIGN_TOL,
        }
    """subjects: [{kind: face|person|subject, box: (x0,y0,x1,y1)
    fractions}]. Returns zones + decisions. Captions move to
    the first candidate zone with zero overlap against face /
    person boxes (2% safety margin); when none is clean the
    least-overlap zone wins and the decision says so."""
    subjects = subjects or []
    avoid = [_expand(s["box"]) for s in subjects
             if _norm_kind(s) in ("face", "person")]
    chosen = None
    best = None
    for cand in CAPTION_CANDIDATES:
        # Card overlap counts too: a candidate clean of faces
        # but over the card is never a clean pick.
        ov = sum(_overlap(cand, b) for b in avoid) \
            + _overlap(cand, REF_ZONES["card"])
        if ov == 0.0:
            chosen = (cand, 0.0)
            break
        if best is None or ov < best[1]:
            best = (cand, ov)
    if chosen is None:
        chosen = best or (CAPTION_CANDIDATES[0], 0.0)
    zones = dict(REF_ZONES)
    zones["captions"] = chosen[0]
    return {
        "zones": {k: list(v) for k, v in zones.items()},
        "caption_overlap": round(chosen[1], 5),
        "caption_moved": chosen[0] != CAPTION_CANDIDATES[0],
        "subjects": subjects,
        "foreground_subject": bool(foreground),
        "sizes": SIZE_RULES,
        "effects": EFFECT_RULES,
        "align_tol": ALIGN_TOL,
    }


def check_layout(layout):
    """Deterministic layout gates over a plan_layout result (or
    any dict with zones/subjects). Returns taste_pack-shaped
    checks. Caption-over-face and off-tolerance alignment FAIL."""
    def chk(name, ok, detail):
        return {"rule": name, "status": "PASS" if ok else "FAIL",
                "detail": detail, "scene": None}
    # Malformed container types must fail closed, not crash:
    # zones as a list/str raised AttributeError on .items(),
    # so the gate produced no verdict at all (2026-12-18
    # audit). Non-dict layout/zones and non-list subjects are
    # recorded invalid below.
    _layout_bad = layout is not None and not isinstance(layout, dict)
    layout = layout if isinstance(layout, dict) else {}
    checks = []
    # Validity first: a NaN coordinate makes every comparison
    # False, so a NaN title passed ALL gates (false pass), and
    # a non-numeric coordinate crashed the gate instead of
    # failing closed (2026-12-18 audit). Zones/subject boxes
    # must be 4 finite numbers; invalid ones FAIL here and are
    # dropped so ALIGN fails too, never crash, never pass.
    import math

    def _finite_box(box):
        try:
            vals = [float(v) for v in box]
        except (TypeError, ValueError):
            return None
        if len(vals) != 4 or not all(math.isfinite(v)
                                     for v in vals):
            return None
        # Ordered, positive-area, on-canvas: an inverted box
        # (x0>x1) or a fully off-canvas box (2,2,3,3) overlaps
        # nothing, so every overlap gate PASSed it (false pass,
        # 2026-12-18 audit). Partially off-canvas stays valid.
        if not (vals[0] < vals[2] and vals[1] < vals[3]
                and vals[2] > 0 and vals[3] > 0
                and vals[0] < 1 and vals[1] < 1):
            return None
        return vals

    zones = {}
    invalid = ["layout"] if _layout_bad else []
    _raw_zones = layout.get("zones")
    if _raw_zones is not None and not isinstance(_raw_zones, dict):
        invalid.append("zones")
        _raw_zones = {}
    for _name, _z in (_raw_zones or {}).items():
        _box = _finite_box(_z)
        if _box is None:
            invalid.append(str(_name))
        else:
            zones[_name] = _box
    subjects = []
    _raw_subjects = layout.get("subjects")
    if _raw_subjects is not None \
            and not isinstance(_raw_subjects, (list, tuple)):
        invalid.append("subjects")
        _raw_subjects = []
    for _s in _raw_subjects or []:
        _box = _finite_box(_s.get("box")) \
            if isinstance(_s, dict) else None
        # Kind casing/unknown kinds: "Face" over the captions
        # passed every gate (faces list empty), and an unknown
        # kind was silently ignored (2026-12-19 audit).
        # Normalize known kinds; unknown kind fails closed.
        _kind = _norm_kind(_s)
        if _box is None or _kind not in ("face", "person",
                                         "subject"):
            invalid.append("subject")
        else:
            subjects.append({**_s, "kind": _kind, "box": _box})
    checks.append(chk(
        "HARK-LAYOUT-VALID", not invalid,
        "invalid (non-finite/non-numeric) boxes: "
        + (", ".join(invalid) if invalid else "none")
        + " (must be none)"))
    # Alignment: title/card/footer must sit in reference zones;
    # captions must sit in one of the candidate zones. The Tab
    # profile aligns against TAB_ZONES instead (captions above
    # the bottom-20% UI area).
    _prof = layout.get("profile")
    tab_profile = isinstance(_prof, str) \
        and _prof.strip().lower() == "tab"
    refs = TAB_ZONES if tab_profile else REF_ZONES
    bad = []
    for name in ("title", "card", "footer"):
        z = zones.get(name)
        ref = refs[name]
        if not z or any(abs(float(z[i]) - ref[i]) > ALIGN_TOL
                        for i in range(4)):
            bad.append(name)
    cap = zones.get("captions")
    cap_ok = bool(cap) and any(
        all(abs(float(cap[i]) - c[i]) <= ALIGN_TOL for i in range(4))
        for c in (TAB_CAPTION_CANDIDATES if tab_profile
                  else CAPTION_CANDIDATES))
    if not cap_ok:
        bad.append("captions")
    checks.append(chk(
        "HARK-LAYOUT-ALIGN", not bad,
        f"zones within +-{ALIGN_TOL} of Hark reference"
        + (f"; off: {','.join(bad)}" if bad else "")))
    faces = [s["box"] for s in subjects if s.get("kind") == "face"]
    persons = [s["box"] for s in subjects
               if s.get("kind") == "person"]
    cap_ov = 0.0
    if cap:
        cap_ov = sum(_overlap(tuple(cap), _expand(tuple(b)))
                     for b in faces + persons)
    checks.append(chk(
        "HARK-LAYOUT-FACE", cap_ov == 0.0,
        f"caption/face-person overlap {round(cap_ov, 5)} "
        "(must be 0)"))
    card_z = zones.get("card")
    cap_card_ov = (_overlap(tuple(cap), tuple(card_z))
                   if cap and card_z else 0.0)
    checks.append(chk(
        "HARK-LAYOUT-CARD", cap_card_ov == 0.0,
        f"caption/card overlap {round(cap_card_ov, 5)} "
        "(must be 0)"))
    # Pairwise zone overlap: ALIGN_TOL drift alone can push a
    # zone onto its neighbour (tab footer +0.02 sits on the
    # card, gaps are 0.005-0.017) with every other gate PASS
    # (2026-12-18 audit). No two text zones may overlap.
    zone_names = ("title", "card", "captions", "footer")
    pair_ov = []
    for i, a in enumerate(zone_names):
        for b in zone_names[i + 1:]:
            za, zb = zones.get(a), zones.get(b)
            if za and zb:
                ov = _overlap(tuple(za), tuple(zb))
                if ov > 0.0:
                    pair_ov.append(f"{a}/{b} {round(ov, 5)}")
    checks.append(chk(
        "HARK-LAYOUT-ZONES", not pair_ov,
        "zone overlaps: " + (", ".join(pair_ov)
                             if pair_ov else "none")
        + " (must be 0)"))
    # Minimum breathing gap: ALIGN_TOL drift can squeeze two
    # stacked zones to a 0.001 gap (REF captions bottom 0.900
    # vs footer top 0.901) with no overlap, so ALIGN/ZONES
    # PASS while the text blocks visually touch. Smallest
    # intended reference gap is 0.005 (tab title/footer), so
    # stacked x-overlapping zones must keep >= 0.004
    # (2026-12-18 audit).
    gap_bad = []
    for i, a in enumerate(zone_names):
        for b in zone_names[i + 1:]:
            za, zb = zones.get(a), zones.get(b)
            if not za or not zb:
                continue
            if min(za[2], zb[2]) - max(za[0], zb[0]) <= 0:
                continue
            if za[3] <= zb[1]:
                gap = zb[1] - za[3]
            elif zb[3] <= za[1]:
                gap = za[1] - zb[3]
            else:
                continue  # overlap: ZONES gate owns it
            if gap < 0.004:
                gap_bad.append(f"{a}/{b} {round(gap, 5)}")
    checks.append(chk(
        "HARK-LAYOUT-GAP", not gap_bad,
        "stacked zone gaps: " + (", ".join(gap_bad)
                                  if gap_bad else "ok")
        + " (must be >= 0.004)"))
    # Side safe margin: SIZE_RULES safe_margin_x is 0.04, but
    # ALIGN_TOL drift alone pulls title/captions to x 0.021-0.979
    # (card 0.030-0.968) — margin nearly halved, text against
    # the frame edge / side UI, every other gate PASS
    # (2026-12-18 audit). Zones must keep >= 0.035 each side
    # (0.04 rule minus the same 0.005 slack as the GAP gate).
    margin_bad = []
    for name in zone_names:
        z = zones.get(name)
        if z and (float(z[0]) < 0.035 or float(z[2]) > 0.965):
            margin_bad.append(
                f"{name} x {round(float(z[0]), 5)}-"
                f"{round(float(z[2]), 5)}")
    checks.append(chk(
        "HARK-LAYOUT-MARGIN", not margin_bad,
        "zone side margins: " + (", ".join(margin_bad)
                                  if margin_bad else "ok")
        + " (must keep x within 0.035-0.965)"))
    # Center/width: ALIGN_TOL is per-edge, so footer can drift
    # to x 0.22-0.82 (center 0.52, off-center) or 0.18-0.82
    # (width 0.64 vs ref 0.60) with ALIGN/MARGIN/ZONES/GAP all
    # PASS (2026-12-18 audit). Every zone stays centered on its
    # reference center (+-0.005) at reference width (+-0.01).
    center_bad = []
    for name in zone_names:
        z = zones.get(name)
        if not z:
            continue
        ref = refs[name]
        ctr = (float(z[0]) + float(z[2])) / 2
        ref_ctr = (ref[0] + ref[2]) / 2
        wid = float(z[2]) - float(z[0])
        ref_wid = ref[2] - ref[0]
        if abs(ctr - ref_ctr) > 0.005 or abs(wid - ref_wid) > 0.01:
            center_bad.append(
                f"{name} center {round(ctr, 5)} width "
                f"{round(wid, 5)} (ref {round(ref_ctr, 5)}/"
                f"{round(ref_wid, 5)})")
    checks.append(chk(
        "HARK-LAYOUT-CENTER", not center_bad,
        "zone center/width: " + (", ".join(center_bad)
                                  if center_bad else "ok")
        + " (center +-0.005, width +-0.01 of reference)"))
    # Vertical center/height: CENTER guards only x. ALIGN_TOL
    # per-edge drift stretches title y 0.040-0.185 (height
    # 0.145 vs ref 0.105, +38%) or footer to height 0.068 vs
    # ref 0.030 with every other gate PASS (2026-12-18 audit).
    # Every zone stays on its reference y-center (+-0.005) at
    # reference height (+-0.01); captions compare against the
    # nearest candidate zone (they legitimately move up).
    vcenter_bad = []
    for name in zone_names:
        z = zones.get(name)
        if not z:
            continue
        if name == "captions":
            cands = (TAB_CAPTION_CANDIDATES if tab_profile
                     else CAPTION_CANDIDATES)
            ref = min(cands, key=lambda c: abs(
                (float(z[1]) + float(z[3])) / 2
                - (c[1] + c[3]) / 2))
        else:
            ref = refs[name]
        vctr = (float(z[1]) + float(z[3])) / 2
        ref_vctr = (ref[1] + ref[3]) / 2
        hei = float(z[3]) - float(z[1])
        ref_hei = ref[3] - ref[1]
        if abs(vctr - ref_vctr) > 0.005 \
                or abs(hei - ref_hei) > 0.01:
            vcenter_bad.append(
                f"{name} y-center {round(vctr, 5)} height "
                f"{round(hei, 5)} (ref {round(ref_vctr, 5)}/"
                f"{round(ref_hei, 5)})")
    checks.append(chk(
        "HARK-LAYOUT-VCENTER", not vcenter_bad,
        "zone y-center/height: " + (", ".join(vcenter_bad)
                                    if vcenter_bad else "ok")
        + " (y-center +-0.005, height +-0.01 of reference)"))
    # Tab UI safe area: captions must end above the bottom-20%
    # Shorts/Reels UI (0.80). ALIGN_TOL drift alone pushes the
    # default tab caption bottom 0.790 to 0.809 — inside the UI
    # area with every other gate PASS (2026-12-18 audit).
    if tab_profile:
        cap_bottom = float(cap[3]) if cap else 1.0
        checks.append(chk(
            "HARK-LAYOUT-UI", cap_bottom <= 0.80,
            f"tab caption bottom {round(cap_bottom, 5)} "
            "(must be <= 0.80, above Shorts/Reels UI)"))
    subj = [s["box"] for s in subjects if s.get("kind") == "subject"]
    card = zones.get("card")
    subj_ov = 0.0
    if card and layout.get("foreground_subject"):
        subj_ov = sum(_overlap(tuple(card), tuple(b)) for b in subj)
    checks.append(chk(
        "HARK-LAYOUT-SUBJECT", subj_ov == 0.0,
        f"card/foreground-subject overlap {round(subj_ov, 5)} "
        "(background ambience subjects are exempt)"))
    return checks


def detect_subjects(frame_path, frame2_path=None):
    """Detect face/person/subject boxes (frame fractions) in a
    frame image. YuNet face detection when OpenCV + model are
    available (model path: $HARK_YUNET_MODEL or
    /tmp/yunet.onnx); person box = face box expanded downward
    (labeled estimate — this OpenCV build has no HOG person
    detector); main subject = largest person/face box, else a
    motion box from frame differencing when frame2 is given.
    Returns (subjects, note). Never raises."""
    import os
    subjects = []
    notes = []
    try:
        import cv2
        model = os.environ.get("HARK_YUNET_MODEL", "/tmp/yunet.onnx")
        if os.path.exists(model):
            im = cv2.imread(frame_path)
            if im is not None:
                h, w = im.shape[:2]
                det = cv2.FaceDetectorYN_create(
                    model, "", (w, h), 0.5, 0.3, 5000)
                _, faces = det.detect(im)
                if faces is not None:
                    for f in faces:
                        x, y, fw, fh = (float(f[0]) / w,
                                        float(f[1]) / h,
                                        float(f[2]) / w,
                                        float(f[3]) / h)
                        subjects.append({
                            "kind": "face",
                            "box": [x, y, x + fw, y + fh]})
                        subjects.append({
                            "kind": "person",
                            "box": [max(0.0, x - fw * 0.6), y,
                                    min(1.0, x + fw * 1.6),
                                    min(1.0, y + fh * 4.0)],
                            "estimate": True})
                notes.append(f"yunet faces={len(subjects)//2}")
        else:
            notes.append("yunet model absent")
    except Exception as e:  # lazy dep: honest note, no crash
        notes.append(f"face detection unavailable: {str(e)[:80]}")
    if not subjects and frame2_path:
        try:
            import numpy as np
            from PIL import Image
            a = np.asarray(Image.open(frame_path).convert("L"),
                           dtype=float)
            b = np.asarray(Image.open(frame2_path).convert("L"),
                           dtype=float)
            d = np.abs(a - b)
            ys, xs = np.where(d > 25)
            if len(xs) > 50:
                h, w = d.shape
                subjects.append({
                    "kind": "subject",
                    "box": [float(xs.min()) / w, float(ys.min()) / h,
                            float(xs.max()) / w,
                            float(ys.max()) / h],
                    "estimate": True})
                notes.append("motion subject box")
        except Exception as e:
            notes.append(f"motion box unavailable: {str(e)[:80]}")
    persons = [s for s in subjects if s["kind"] in ("face", "person")]
    if persons:
        big = max(persons, key=lambda s: (s["box"][2] - s["box"][0])
                  * (s["box"][3] - s["box"][1]))
        subjects.append({"kind": "subject", "box": big["box"],
                         "estimate": bool(big.get("estimate"))})
    return subjects, "; ".join(notes)


def register_layout_tools(reg, root):
    import os
    import workspace_tools

    def _plan(args):
        subjects = args.get("subjects") or []
        layout = plan_layout(subjects,
                             foreground=bool(args.get("foreground")))
        return True, {"layout": layout,
                      "checks": check_layout(layout)}

    def _detect(args):
        root_real = os.path.realpath(root)
        target = workspace_tools._confined(root_real,
                                           args.get("path"))
        if target is None or not os.path.isfile(target):
            return False, {"error": "frame path missing or "
                                    "outside workspace"}
        f2 = None
        if args.get("path2"):
            f2 = workspace_tools._confined(root_real,
                                           args.get("path2"))
        subjects, note = detect_subjects(target, f2)
        return True, {"subjects": subjects, "note": note}

    reg.register(
        "layout_plan",
        "Subject-aware Hark layout: given detected face/person/"
        "subject boxes (frame fractions), returns grid zones "
        "(title/card/captions/footer) with captions moved off "
        "faces, plus alignment gate results. Read-only.",
        {"subjects": {"type": "array", "required": False,
                      "desc": "[{kind, box:[x0,y0,x1,y1]}]"},
         "foreground": {"type": "boolean", "required": False,
                        "desc": "subject is foreground (card must "
                                "not cover it)"}},
        _plan, mutating=False, needs_allow=False, timeout=15)
    reg.register(
        "subject_detect",
        "Detect face/person/main-subject boxes in a workspace "
        "frame image (YuNet face detection when available, "
        "motion-box fallback). Returns boxes as frame fractions "
        "for layout_plan. Read-only.",
        {"path": {"type": "string", "required": True,
                  "desc": "frame image path in workspace"},
         "path2": {"type": "string", "required": False,
                   "desc": "second frame for motion box"}},
        _detect, mutating=False, needs_allow=False, timeout=60)
    return reg
