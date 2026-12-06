"""Hark gates — deterministic editing checks mined from Hark outputs
and Blind's 32-mistake diagnosis of Julie films (2026-11-13).

Each rule maps to a named, observed defect:
- HARK-CLIP-REUSE: same clip repeated in one edit.
- HARK-NUMBER-MATCH: on-screen number differs from the spoken number.
- HARK-HOOK-3S: opening beat is not footage with a scored hook line.
- HARK-PACING: shots outside the cut-density bounds (static drag or
  blink cuts).
- HARK-ENDINGS: more than one ending/CTA beat in a single film.
- HARK-AUDIO: true peak near clipping or long silent gaps.
- HARK-EDIT-DENSITY: assembly-only edit (footage + plain captions,
  no punch-ins/SFX accents) — Ajju's 2026-11-28 rejection of the
  first proof film. Moves per 10s below the floor, or zero
  punch-ins / zero SFX accents, fails.
- HARK-CAPTION: captions below readable size or without emphasis
  words (basic captions are not editing).

Pure functions over a plan dict; measured values (loudness, gaps)
come from existing tools (audio_loudness, pause_cut_points). A FAIL
blocks delivery as success — rework or honest failure, never a
rationalized defect.
"""

import re

import hooks_lib

MAX_SHOT_S = 8.0
MIN_SHOT_S = 0.8
# Calibrated 2026-11-28: the hooks_lib panel rewards statistic bait
# (specificity), so honest emotional hooks cap near 46 while a
# channel-welcome line scores 21. Floor 40 keeps discrimination
# without forcing invented numbers (a Blind-listed defect).
HOOK_MIN_SCORE = 40
TRUE_PEAK_MAX_DB = -1.0
SILENCE_GAP_MAX_S = 1.5
# Assembly-only floor (2026-11-28): cuts + punch-ins + SFX accents
# per 10s. The rejected proof film scored 2.0 (scene cuts only);
# real beat editing lands well above 3.
# Measured on the Hark corpus (56 unique EN edits, 2026-11-28):
# batch3 shorts detect 2.7-4.5 visual beats/10s and graphic beats
# land every ~3s even when the background holds, so 3.0 is the
# measured floor, not a guess. Hark loudness median -14.1 LUFS
# (range -15.1..-13.4), true peak median -1.45 dBTP.
MIN_MOVES_PER_10S = 3.0
MIN_CAPTION_FONTSIZE = 72
LUFS_RANGE = (-16.0, -12.0)
# Hark graphic scenes hold 15-25s with internal animation beats;
# a long scene is pacing-safe only when it declares internal
# moves (graphic beats / punch-ins) — a static hold still fails.
MAX_STATIC_SHOT_S = 8.0
MAX_MOVING_SHOT_S = 30.0

_END_WORDS = ("stay tuned", "next episode", "next video", "subscribe",
              "follow for", "see you in the next")


def _check(rule, ok, detail, scene=None):
    return {"rule": rule, "status": "PASS" if ok else "FAIL",
            "detail": detail, "scene": scene}


def _clip_id(scene):
    for key in ("clip", "file", "source", "footage", "media"):
        value = scene.get(key)
        if value:
            return str(value)
    return None


def check_clip_reuse(scenes):
    seen = {}
    reused = []
    for i, scene in enumerate(scenes or []):
        clip = _clip_id(scene)
        if not clip or scene.get("repeat_ok"):
            continue
        if clip in seen:
            reused.append((clip, seen[clip], i))
        else:
            seen[clip] = i
    if reused:
        detail = "; ".join(
            f"clip {c} at scenes {a} and {b}" for c, a, b in reused)
        return [_check("HARK-CLIP-REUSE", False, detail)]
    return [_check("HARK-CLIP-REUSE", True, "no clip repeats")]


_NUM_RE = re.compile(r"\d[\d,]*(?:\.\d+)?")


def _numbers(text):
    out = set()
    for raw in _NUM_RE.findall(str(text or "")):
        out.add(raw.replace(",", ""))
    return out


def check_number_match(scenes):
    checks = []
    for i, scene in enumerate(scenes or []):
        parts = [str(scene.get("overlay") or ""),
                 str(scene.get("on_screen") or "")]
        _d = scene.get("data") or {}
        if isinstance(_d, dict):
            for _k in ("display", "value", "pct", "year"):
                if _d.get(_k) is not None and _d.get(_k) != "":
                    parts.append(str(_d.get(_k)))
        overlay = " ".join(parts)
        shown = _numbers(overlay)
        if not shown:
            continue
        spoken = _numbers(scene.get("vo") or scene.get("line") or "")
        # A runtime promise ("in 30 seconds") is packaging, not a
        # factual claim: exempt only when the scene declares it and
        # the film keeps it. Factual numbers must still be spoken.
        promise = scene.get("runtime_promise_s")
        if promise is not None:
            spoken = spoken | {str(int(float(promise)))}
        extra = shown - spoken
        checks.append(_check(
            "HARK-NUMBER-MATCH", not extra,
            ("on-screen number(s) not spoken: " + ", ".join(sorted(extra)))
            if extra else "on-screen numbers match the voice",
            scene=i))
    if not checks:
        checks.append(_check("HARK-NUMBER-MATCH", True,
                             "no on-screen numbers to match"))
    return checks


def _is_footage(scene):
    kind = str(scene.get("kind") or scene.get("type") or "").lower()
    if kind in ("footage", "video", "clip", "broll", "b-roll"):
        return True
    return _clip_id(scene) is not None


def check_hook_opening(scenes, min_score=HOOK_MIN_SCORE):
    if not scenes:
        return [_check("HARK-HOOK-3S", False, "no scenes")]
    first = scenes[0]
    # The declared hook is the opening line the viewer meets; body
    # VO is judged only when no hook is declared.
    line = str(first.get("hook") or first.get("vo") or
               first.get("line") or "")
    scored = hooks_lib.score_hook(line)
    ok = _is_footage(first) and scored["total"] >= min_score
    detail = (f"opening footage={_is_footage(first)} "
              f"hook score={scored['total']} band={scored['band']}")
    return [_check("HARK-HOOK-3S", ok, detail, scene=0)]


def check_pacing(scenes, max_shot_s=MAX_SHOT_S, min_shot_s=MIN_SHOT_S):
    bad = []
    for i, scene in enumerate(scenes or []):
        dur = scene.get("duration") or scene.get("dur_s")
        if dur is None:
            continue
        dur = float(dur)
        # Measured Hark pattern: graphic scenes hold long WITH
        # internal beats. A scene declaring >=2 internal moves may
        # run to MAX_MOVING_SHOT_S; a static hold may not.
        limit = (MAX_MOVING_SHOT_S
                 if int(scene.get("internal_moves", 0)) >= 2
                 else max_shot_s)
        if dur > limit or dur < min_shot_s:
            bad.append((i, dur))
    if bad:
        detail = "; ".join(
            f"scene {i} is {d}s (bounds {min_shot_s}-{max_shot_s}s)"
            for i, d in bad)
        return [_check("HARK-PACING", False, detail)]
    return [_check("HARK-PACING", True, "all shots inside bounds")]


def _is_ending(scene):
    kind = str(scene.get("kind") or scene.get("label") or "").lower()
    if kind in ("end", "ending", "cta", "outro", "endcard"):
        return True
    text = str(scene.get("vo") or scene.get("line") or
               scene.get("overlay") or "").lower()
    return any(w in text for w in _END_WORDS)


def check_endings(scenes):
    endings = [i for i, s in enumerate(scenes or []) if _is_ending(s)]
    ok = len(endings) <= 1
    detail = (f"{len(endings)} ending beats at scenes {endings}"
              if endings else "no ending beat")
    return [_check("HARK-ENDINGS", ok, detail)]


def check_audio(loudness=None, silence_gaps=None):
    """loudness: dict from audio_loudness (true_peak_db). silence_gaps:
    list of gap seconds from pause analysis. Missing measurement is
    a FAIL — unmeasured audio never ships as checked."""
    checks = []
    loud = loudness or {}
    peak = loud.get("true_peak_db")
    if peak is None:
        peak = loud.get("true_peak_dbfs")  # audio_loudness key
    if peak is None:
        checks.append(_check("HARK-AUDIO", False,
                             "true peak not measured"))
    else:
        checks.append(_check(
            "HARK-AUDIO", float(peak) <= TRUE_PEAK_MAX_DB,
            f"true peak {peak} dBTP (max {TRUE_PEAK_MAX_DB})"))
    lufs = loud.get("integrated_lufs")
    if lufs is not None:
        lo, hi = LUFS_RANGE
        checks.append(_check(
            "HARK-AUDIO", lo <= float(lufs) <= hi,
            f"integrated {lufs} LUFS (Hark-measured range "
            f"{lo}..{hi})"))
    gaps = [float(g) for g in (silence_gaps or [])]
    long_gaps = [g for g in gaps if g > SILENCE_GAP_MAX_S]
    checks.append(_check(
        "HARK-AUDIO", not long_gaps,
        (f"silent gaps over {SILENCE_GAP_MAX_S}s: {long_gaps}")
        if long_gaps else "no long silent gaps"))
    return checks


def _plan_duration(scenes):
    total = 0.0
    for s in scenes or []:
        dur = s.get("duration") or s.get("dur_s")
        if dur is not None:
            total += float(dur)
    return total


def check_edit_density(plan):
    """plan.edit_moves: {cuts, punch_ins, sfx}. Missing move data
    is a FAIL — an unplanned edit never ships as edited."""
    plan = plan or {}
    moves = plan.get("edit_moves")
    if not moves:
        return [_check("HARK-EDIT-DENSITY", False,
                       "edit moves not planned (assembly-only risk)")]
    cuts = int(moves.get("cuts", 0))
    punch = int(moves.get("punch_ins", 0))
    sfx = int(moves.get("sfx", 0))
    dur = _plan_duration(plan.get("scenes"))
    per10 = round((cuts + punch + sfx) / dur * 10, 2) if dur else 0.0
    ok = per10 >= MIN_MOVES_PER_10S and punch >= 1 and sfx >= 1
    detail = (f"{cuts} cuts + {punch} punch-ins + {sfx} SFX = "
              f"{per10}/10s (floor {MIN_MOVES_PER_10S}, need "
              f">=1 punch-in and >=1 SFX accent)")
    return [_check("HARK-EDIT-DENSITY", ok, detail)]


def check_caption_style(plan):
    """plan.caption_fontsize + plan.caption_emphasis (bool) or
    per-scene caption_fontsize/caption_emphasis. Missing caption
    data is a FAIL."""
    plan = plan or {}
    size = plan.get("caption_fontsize")
    emph = plan.get("caption_emphasis")
    if size is None or emph is None:
        for s in plan.get("scenes") or []:
            if size is None:
                size = s.get("caption_fontsize")
            if emph is None:
                emph = s.get("caption_emphasis")
    if size is None:
        return [_check("HARK-CAPTION", False,
                       "caption size not declared")]
    ok = float(size) >= MIN_CAPTION_FONTSIZE and bool(emph)
    detail = (f"caption fontsize {size} (min {MIN_CAPTION_FONTSIZE}), "
              f"emphasis words {'on' if emph else 'off'}")
    return [_check("HARK-CAPTION", ok, detail)]


def check_format(plan):
    """HARK-FORMAT visual-match gate (2026-11-28 v2 rejection):
    a Hark-format film needs the measured zones — persistent top
    title, graphic beats >= 2.5/10s, karaoke word highlight,
    footer, narration 120-160 WPM. Footage-assembly plans fail.
    Enforced when the plan declares format/require_format; the
    hark_format_check tool always enforces."""
    plan = plan or {}
    if not (plan.get("require_format")
            or plan.get("format") == "hark-graphic"):
        return []
    checks = []
    title = plan.get("top_title") or {}
    lines = title.get("lines") or []
    checks.append(_check(
        "HARK-FORMAT-TITLE",
        len(lines) >= 1 and bool(title.get("persistent")),
        f"top title lines={len(lines)} persistent="
        f"{bool(title.get('persistent'))}"))
    per10 = plan.get("graphic_beats_per_10s")
    if per10 is None:
        scenes = plan.get("scenes") or []
        graphic = sum(1 for s in scenes if s.get("kind") == "graphic")
        dur = _plan_duration(scenes)
        per10 = round(graphic / dur * 10, 2) if dur else 0.0
    checks.append(_check(
        "HARK-FORMAT-BEATS", float(per10) >= 2.5,
        f"graphic beats {per10}/10s (floor 2.5, Hark ~3.3)"))
    checks.append(_check(
        "HARK-FORMAT-KARAOKE", bool(plan.get("karaoke_highlight")),
        "karaoke word highlight "
        + ("on" if plan.get("karaoke_highlight") else "off")))
    checks.append(_check(
        "HARK-FORMAT-FOOTER", bool(plan.get("footer")),
        f"footer={plan.get('footer')!r}"))
    wpm = plan.get("narration_wpm")
    checks.append(_check(
        "HARK-FORMAT-WPM",
        wpm is not None and 120.0 <= float(wpm) <= 160.0,
        f"narration {wpm} WPM (Hark median 141.5, band 120-160)"))
    checks += check_depth(plan)
    return checks


def check_depth(plan):
    """HARK-DEPTH gates (2026-11-29, Ajju: v3 was not a 100%
    match — depth and alignments must be checked, not assumed).
    A plan can pass the format skeleton and still fail depth:
    still-image backgrounds, repeated graphic types, missing
    source microtext, single-transition monotony, missing
    per-beat SFX, loudness outside the corpus band, and zone
    alignment outside +-2% of the Hark reference all FAIL."""
    plan = plan or {}
    checks = []
    scenes = plan.get("scenes") or plan.get("beats") or []
    bg = str(plan.get("bg_type") or "")
    checks.append(_check(
        "HARK-DEPTH-BGMOTION", bg == "footage",
        f"background type {bg or 'undeclared'} (Hark: moving "
        "footage; stills fail)"))
    kinds = [str(s.get("graphic") or s.get("kind") or "")
             for s in scenes]
    kinds = [k for k in kinds if k and k != "graphic"]
    distinct = len(set(kinds))
    maxrep = max((kinds.count(k) for k in set(kinds)), default=0)
    # Variety floor scales with film length (deep fix
    # 2026-12-04): a flat floor of 5 distinct kinds is
    # unsatisfiable truthfully on a 3-4 beat film — the old
    # rotation met it by fabricating stats/quotes. Full floor
    # 5 applies from 6 beats up.
    floor = 5 if len(kinds) >= 6 else max(2, len(kinds) - 1)
    cap = 2 if len(kinds) <= 8 else 3
    checks.append(_check(
        "HARK-DEPTH-VARIETY", distinct >= floor and maxrep <= cap,
        f"distinct graphic types {distinct} (floor {floor}), max "
        f"repeat {maxrep} (cap {cap})"))
    micro = sum(1 for s in scenes if s.get("source"))
    checks.append(_check(
        "HARK-DEPTH-MICROTEXT",
        bool(scenes) and micro >= max(1, len(scenes) // 2),
        f"source microtext on {micro}/{len(scenes)} beats "
        "(Hark cards carry a citation line)"))
    trans = plan.get("transitions") or []
    checks.append(_check(
        "HARK-DEPTH-TRANSITIONS", len(set(trans)) >= 3,
        f"distinct transitions {len(set(trans))} (floor 3)"))
    moves = plan.get("edit_moves") or {}
    sfx = moves.get("sfx")
    checks.append(_check(
        "HARK-DEPTH-SFX",
        sfx is not None and int(sfx) >= max(1, len(scenes)),
        f"SFX accents {sfx} for {len(scenes)} beats "
        "(one per beat minimum)"))
    loud = plan.get("loudness") or {}
    lufs = loud.get("integrated_lufs")
    tp = loud.get("true_peak_dbtp")
    checks.append(_check(
        "HARK-DEPTH-LOUDNESS",
        lufs is not None and -15.1 <= float(lufs) <= -13.4
        and tp is not None and float(tp) <= -1.4,
        f"loudness {lufs} LUFS / TP {tp} (Hark corpus band "
        "-15.1..-13.4, TP <= -1.4)"))
    import layout_brain
    layout = plan.get("layout") or {}
    if not layout and plan.get("zones"):
        layout = {"zones": plan.get("zones"),
                  "subjects": plan.get("subjects") or []}
    if layout:
        checks += layout_brain.check_layout(layout)
    else:
        checks.append(_check(
            "HARK-LAYOUT-ALIGN", False,
            "no layout declared (zones must be measured against "
            "the Hark reference)"))
    return checks


def hark_checks(plan):
    """All Hark gates over a plan dict: {scenes, loudness,
    silence_gaps}. Returns taste_pack-shaped check dicts."""
    plan = plan or {}
    scenes = plan.get("scenes") or []
    checks = []
    checks += check_clip_reuse(scenes)
    checks += check_number_match(scenes)
    checks += check_hook_opening(scenes)
    checks += check_pacing(scenes)
    checks += check_endings(scenes)
    checks += check_audio(plan.get("loudness"),
                          plan.get("silence_gaps"))
    checks += check_edit_density(plan)
    checks += check_caption_style(plan)
    checks += check_format(plan)
    return checks


def hark_critical_fails(checks):
    return [c for c in (checks or []) if c.get("status") == "FAIL"]


def register_hark_tools(reg):
    def _gate(args):
        plan = args.get("plan") or {}
        checks = hark_checks(plan)
        fails = hark_critical_fails(checks)
        return True, {"checks": checks, "fails": len(fails),
                      "delivery_allowed": not fails}

    reg.register(
        "hark_gate_check",
        "Run the Hark editing gates over a plan {scenes, loudness, "
        "silence_gaps}: clip reuse, spoken vs on-screen numbers, "
        "hook opening, pacing bounds, single ending, audio peak/gaps. "
        "delivery_allowed=false means rework, never ship as success. "
        "Read-only.",
        {"plan": {"type": "object", "required": True,
                  "desc": "plan dict with scenes list"}},
        _gate, mutating=False, needs_allow=False, timeout=15)
    return reg
