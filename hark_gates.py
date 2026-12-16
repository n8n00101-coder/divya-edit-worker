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
    _tab_bg_ok = bg == "code" and bool(
        plan.get("tab_style") or plan.get("style"))
    checks.append(_check(
        "HARK-DEPTH-BGMOTION", bg == "footage" or _tab_bg_ok,
        f"background type {bg or 'undeclared'} (moving "
        "footage or animated Tab code background; stills "
        "fail)"))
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


# --- Tab gates (2026-12-06, Tab's spec via Ajju) -------------
# Deterministic delivery gates for Tab's bug list + style rules.
# A FAIL blocks delivery as success: rework or honest failure.

_TAB_BANNED_VISUALS = {"ludo", "pawn", "pawns", "chat",
                       "chat_bubble", "chatbubble", "calendar",
                       "filmstrip", "green_arrow", "arrow_up",
                       "up_arrow"}
_TAB_NEGATIVE = {"risk", "death", "die", "dies", "dying",
                 "higher", "worse", "fall", "falls", "drop",
                 "drops", "decline", "pain", "hurt", "danger",
                 "dangerous", "kill", "kills", "lose", "loses",
                 "fail", "fails", "broken", "damage"}
_TAB_STAT_KINDS = {"counter", "ring", "trend"}
_TAB_STOP = {"the", "a", "an", "and", "or", "but", "so", "it",
             "is", "are", "was", "were", "your", "you", "in",
             "on", "of", "to", "for", "with", "this", "that",
             "here", "there", "from", "into", "than", "then"}
_NUM_WORD_VALS = {"one": 1, "two": 2, "three": 3, "four": 4,
                  "five": 5, "six": 6, "seven": 7, "eight": 8,
                  "nine": 9, "ten": 10, "eleven": 11,
                  "twelve": 12, "thirteen": 13, "fourteen": 14,
                  "fifteen": 15, "sixteen": 16,
                  "seventeen": 17, "eighteen": 18,
                  "nineteen": 19, "twenty": 20, "thirty": 30,
                  "forty": 40, "fifty": 50, "sixty": 60,
                  "seventy": 70, "eighty": 80, "ninety": 90,
                  "hundred": 100, "zero": 0}
_NUM_MULT = {"thousand": 1000, "million": 1000000,
             "lakh": 100000, "crore": 10000000}
_TAB_VOCAB = {"who", "taught", "us", "sexual", "violence",
              "call", "help", "loneliness", "hurts", "like",
              "pain", "why", "your", "brain", "feels",
              "rejection", "social", "media", "the", "truth",
              "about", "never", "told", "you"}


def _spoken_numbers(text):
    """Numbers as spoken: comma-grouped digits stay ONE number
    ('12,000' -> 12000) and number words compose ('twelve
    thousand' -> 12000)."""
    out = set()
    for raw in re.findall(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?"
                          r"|\d+(?:\.\d+)?", str(text or "")):
        out.add(float(raw.replace(",", "")))
    total, seen = 0.0, False
    for w in re.findall(r"[a-z]+", str(text or "").lower()):
        if w in _NUM_MULT and seen:
            total *= _NUM_MULT[w]
        elif w in _NUM_WORD_VALS:
            total += _NUM_WORD_VALS[w]
            seen = True
        elif seen:
            out.add(total)
            total, seen = 0.0, False
    if seen:
        out.add(total)
    return out


def _tab_scenes(plan):
    plan = plan or {}
    scenes = plan.get("scenes") or []
    if scenes and (scenes[0].get("vo") or scenes[0].get("data")):
        return scenes
    out = []
    for b in plan.get("beats") or []:
        data = b.get("data") or {}
        overlay = " ".join(
            str(data.get(k, "")) for k in
            ("keyword", "text", "label", "line")).strip()
        out.append({
            "kind": "graphic", "graphic": b.get("kind"),
            "data": data, "vo": b.get("vo", ""),
            "overlay": overlay,
            "duration": round(float(b.get("end", 0))
                              - float(b.get("start", 0)), 3),
            "start": b.get("start", 0), "end": b.get("end", 0),
            "source": b.get("source", ""),
            "change_times": b.get("change_times") or [],
            "clip": b.get("clip"),
            "scene_mode": b.get("scene_mode"),
        })
    return out


def _title_fits(text, max_w=1010):
    try:
        import os
        from PIL import Image, ImageDraw, ImageFont
        here = os.path.dirname(os.path.abspath(__file__))
        path = os.path.join(here, "Anton.ttf")
        d = ImageDraw.Draw(Image.new("RGB", (10, 10)))
        for sz in range(94, 27, -4):
            f = ImageFont.truetype(path, sz)
            bb = d.textbbox((0, 0), str(text), font=f)
            if bb[2] - bb[0] <= max_w:
                return True
        return False
    except Exception:
        return len(str(text)) * 0.55 * 28 <= max_w


def _merged_token(token):
    t = re.sub(r"[^A-Z]", "", str(token or "").upper())
    if len(t) < 9 or t.lower() in _TAB_VOCAB:
        return False
    # Can the token be split into 2+ known words with no
    # space? ("SEXUALVIOLENCE", "WHOTAUGHTUS")
    n = len(t)

    def cover(i, parts):
        if i == n:
            return parts >= 2
        for j in range(i + 2, n + 1):
            if t[i:j].lower() in _TAB_VOCAB and cover(j, parts + 1):
                return True
        return False
    return cover(0, 0)


def tab_checks(plan):
    """Tab delivery gates over a plan dict (style + scenes or
    beats). Every Tab bug class maps to a named FAIL."""
    import tab_styles
    plan = plan or {}
    checks = []
    style = tab_styles.normalize_style(
        plan.get("tab_style") or plan.get("style"))
    scenes = _tab_scenes(plan)
    dur_total = float(plan.get("duration_s")
                      or _plan_duration(scenes) or 0)

    # TAB-STYLE: selectable style honored.
    style_ok, style_detail = True, f"style={style}"
    if style == "documentary":
        # bg_type=="footage" fires on ANY one clip; a
        # documentary needs real footage on >=70% of scenes
        # (FG-SHARE target), not a token clip over cards.
        _clip_share = (sum(1 for s in scenes if s.get("clip"))
                       / len(scenes)) if scenes else 0.0
        style_ok = (plan.get("bg_type") == "footage"
                    and _clip_share >= 0.7
                    and plan.get("grade") == "filmic"
                    and plan.get("vignette") == "light")
        style_detail += (f" (footage on {_clip_share:.0%} of "
                         "scenes, floor 70%, filmic grade, "
                         "light vignette)")
    elif style == "kinetic_typography":
        kinds = [str(s.get("graphic") or s.get("kind") or "")
                 for s in scenes]
        kin = sum(1 for k in kinds
                  if k in ("kinetic_text", "counter", "ring",
                           "year"))
        style_ok = bool(kinds) and kin / len(kinds) >= 0.6
        style_detail += f" (kinetic/stat beats {kin}/{len(kinds)})"
    elif style == "hybrid":
        modes = [s.get("scene_mode") for s in scenes]
        alt = all(modes[i] != modes[i - 1]
                  for i in range(1, len(modes))) if modes else False
        # Alternating labels alone passed with zero footage:
        # every scene-mode beat must carry a real clip.
        _scene_no_clip = [i for i, s in enumerate(scenes)
                          if s.get("scene_mode") == "scene"
                          and not s.get("clip")]
        style_ok = bool(modes) and alt and not _scene_no_clip
        style_detail += (f" (scene modes alternate: {alt}, "
                         f"scene beats without footage: "
                         f"{_scene_no_clip})")
    elif style in ("detective_board", "map_zoom",
                   "line_draw_sketch", "split_screen_vs",
                   "search_headline", "map_story"):
        # Footage-free Tab styles (Dec 6): code-drawn bg only,
        # every scene in the style's own scene mode. VS also
        # needs at least one REAL contrast beat — a VS film
        # with no compare beat is the wrong style for the
        # script, not a pass.
        _mode = {"detective_board": "board", "map_zoom": "map",
                 "line_draw_sketch": "sketch",
                 "split_screen_vs": "vs",
                 "search_headline": "search",
                 "map_story": "map_story"}[style]
        _modes = [s.get("scene_mode") for s in scenes]
        style_ok = bool(scenes) and \
            all(m == _mode for m in _modes) and \
            plan.get("bg_type") == "code"
        style_detail += (f" (code-drawn bg, scene_mode={_mode} "
                         f"on {sum(1 for m in _modes if m == _mode)}"
                         f"/{len(_modes)} scenes)")
        if style == "split_screen_vs":
            _has_vs = any(str(s.get("graphic")
                              or s.get("kind") or "") == "compare"
                          for s in scenes)
            style_ok = style_ok and _has_vs
            style_detail += ("; real contrast beat present: "
                             f"{_has_vs}")
    checks.append(_check("TAB-STYLE", style_ok, style_detail))

    # TAB-NUMBER: comma numbers intact, no zero defaults,
    # on-screen numbers equal spoken numbers.
    num_bad = []
    for i, s in enumerate(scenes):
        data = s.get("data") or {}
        kind = str(s.get("graphic") or s.get("kind") or "")
        spoken = _spoken_numbers(s.get("vo") or s.get("line"))
        shown = set()
        for raw in re.findall(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?"
                              r"|\d+(?:\.\d+)?",
                              str(s.get("overlay") or "")):
            shown.add(float(raw.replace(",", "")))
            _v = float(raw.replace(",", ""))
            _is_year = 1900 <= _v <= 2099 and "." not in raw
            if _v >= 1000 and "," not in raw and not _is_year:
                num_bad.append(f"scene {i}: {raw} lacks comma "
                               "grouping")
        for key in ("value", "pct", "year"):
            if data.get(key) is not None:
                shown.add(float(data[key]))
        extra = shown - spoken
        if extra:
            num_bad.append(f"scene {i}: shown {sorted(extra)} "
                           f"not spoken {sorted(spoken)}")
        if kind in _TAB_STAT_KINDS:
            val = data.get("value", data.get("pct"))
            if val is None or (float(val) == 0
                               and 0.0 not in spoken):
                num_bad.append(f"scene {i}: {kind} defaults "
                               "to zero without a spoken zero")
    checks.append(_check("TAB-NUMBER", not num_bad,
                         "; ".join(num_bad) or
                         "numbers match voice, commas intact"))

    # TAB-TITLE-FIT: titles/watermarks fit their box, spaces
    # preserved, no clipped fragments.
    title_lines = plan.get("title_lines") or (
        (plan.get("top_title") or {}).get("lines")) or []
    title_bad = []
    for ln in title_lines:
        if not _title_fits(ln, max_w=(int(plan.get("width") or 1080) - 70)):
            title_bad.append(f"title {ln!r} does not fit box")
        for tok in str(ln).split():
            if _merged_token(tok):
                title_bad.append(f"title token {tok!r} lost "
                                 "its spaces")
    full = str(plan.get("full_title") or "")
    joined = " ".join(str(x) for x in title_lines)
    if full and re.sub(r"\s+", "", full).upper() == \
            re.sub(r"\s+", "", joined).upper() \
            and re.sub(r"\s+", " ", full).strip().upper() != \
            re.sub(r"\s+", " ", joined).strip().upper():
        title_bad.append("title lines lost spaces vs full title")
    footer = str(plan.get("footer") or "")
    if footer and not _title_fits(footer, max_w=700):
        title_bad.append("watermark/footer does not fit")
    checks.append(_check("TAB-TITLE-FIT", not title_bad,
                         "; ".join(title_bad) or
                         "titles fit, spaces intact"))

    # TAB-BLANK: full timeline coverage, no empty beats.
    blank_bad = []
    if not scenes:
        blank_bad.append("no scenes")
    cursor = 0.0
    for i, s in enumerate(scenes):
        start = float(s.get("start", cursor))
        end = float(s.get("end", start + float(
            s.get("duration") or 0)))
        if start - cursor > 0.05:
            blank_bad.append(f"gap {cursor:.2f}-{start:.2f}s")
        if not (s.get("graphic") or s.get("kind")
                or s.get("clip")):
            blank_bad.append(f"scene {i} has no visual")
        cursor = max(cursor, end)
    if dur_total and dur_total - cursor > 0.05:
        blank_bad.append(f"tail gap to {dur_total:.2f}s")
    checks.append(_check("TAB-BLANK", not blank_bad,
                         "; ".join(blank_bad) or
                         "timeline fully covered"))

    # TAB-CLIP-REUSE: no stock clip twice in one video.
    bg = [str(c) for c in (plan.get("bg_clips") or [])]
    scene_clips = [str(s["clip"]) for s in scenes
                   if s.get("clip")]
    dupes = sorted(
        {c for c in bg if bg.count(c) > 1}
        | {c for c in scene_clips if scene_clips.count(c) > 1})
    checks.append(_check("TAB-CLIP-REUSE", not dupes,
                         f"reused clips: {dupes}" if dupes
                         else "no clip repeats"))

    # TAB-OFFTOPIC: banned graphics + green-for-negative.
    off_bad = []
    for i, s in enumerate(scenes):
        data = s.get("data") or {}
        tokens = set()
        for v in (s.get("graphic"), s.get("kind"),
                  s.get("visual"), data.get("icon"),
                  data.get("visual")):
            tokens |= set(re.findall(r"[a-z_]+",
                                     str(v or "").lower()))
        hit = tokens & _TAB_BANNED_VISUALS
        if hit:
            off_bad.append(f"scene {i}: banned visual {hit}")
        words = set(re.findall(r"[a-z']+",
                               str(s.get("vo") or "").lower()))
        negative = bool(words & _TAB_NEGATIVE)
        if negative and str(data.get("color") or "") == "green":
            off_bad.append(f"scene {i}: green for a negative "
                           "stat")
        if negative and str(data.get("dir") or "") == "up":
            off_bad.append(f"scene {i}: upward trend for a "
                           "negative line")
    checks.append(_check("TAB-OFFTOPIC", not off_bad,
                         "; ".join(off_bad) or
                         "graphics on-topic, colors honest"))

    # TAB-PACING: visual change every 2-3.5s (hybrid <=4s).
    pace_bad = []
    max_beat = 4.0 if style == "hybrid" else 3.5
    for i, s in enumerate(scenes):
        d = float(s.get("duration")
                  or (float(s.get("end", 0))
                      - float(s.get("start", 0))))
        if d < 0.8:
            pace_bad.append(f"scene {i} is {d}s (blink cut)")
        if d > max_beat:
            changes = sorted(float(c) for c in
                             (s.get("change_times") or []))
            pts = [float(s.get("start", 0))] + changes + \
                [float(s.get("end", 0))]
            if any(pts[j + 1] - pts[j] > 3.5
                   for j in range(len(pts) - 1)):
                pace_bad.append(f"scene {i} holds {d}s without "
                                "a visual change")
    checks.append(_check("TAB-PACING", not pace_bad,
                         "; ".join(pace_bad) or
                         "visual change every <=3.5s"))

    # TAB-LINE-MATCH: visual shares content with spoken line.
    match_bad = []
    for i, s in enumerate(scenes):
        vo_words = {w for w in re.findall(
            r"[a-z']{4,}", str(s.get("vo") or "").lower())
            if w not in _TAB_STOP}
        data = s.get("data") or {}
        vis_text = " ".join(str(x) for x in (
            s.get("overlay"), data.get("keyword"),
            data.get("label"), data.get("text"),
            data.get("line")) if x)
        vis_words = {w for w in re.findall(
            r"[a-z']{4,}", vis_text.lower()) if w not in _TAB_STOP}
        spoken_nums = _spoken_numbers(s.get("vo"))
        shown_nums = _spoken_numbers(vis_text)
        if vo_words and not (vo_words & vis_words) \
                and not (spoken_nums & shown_nums):
            match_bad.append(f"scene {i}: visual shares no "
                             "content with its line")
    checks.append(_check("TAB-LINE-MATCH", not match_bad,
                         "; ".join(match_bad) or
                         "every visual matches its line"))

    # TAB-CAPTION: safe zone, 4-6 words, no bottom overlap.
    cap_bad = []
    zone = plan.get("caption_zone") or (
        (plan.get("zones") or {}).get("captions"))
    if not zone:
        cap_bad.append("caption zone not declared")
    elif float(zone[3]) > (0.95 if int(plan.get("width") or 0)
                           > int(plan.get("height") or 0)
                           else 0.80):
        # Portrait: bottom-20% phone UI. Landscape long: a
        # lower-third is legal, off-frame is not.
        cap_bad.append(f"caption zone ends {zone[3]} outside "
                       "the caption safe area for this canvas")
    max_words = plan.get("caption_max_words")
    if max_words is None or int(max_words) > 6:
        cap_bad.append("caption max words undeclared or >6")
    for ln in plan.get("caption_lines") or []:
        if len(str(ln).split()) > 6:
            cap_bad.append(f"caption line over 6 words: {ln!r}")
    zones = plan.get("zones") or {}
    foot = zones.get("footer")
    if zone and foot:
        overlap = (min(float(zone[2]), float(foot[2]))
                   - max(float(zone[0]), float(foot[0]))) * \
                  (min(float(zone[3]), float(foot[3]))
                   - max(float(zone[1]), float(foot[1])))
        if overlap > 0:
            cap_bad.append("captions overlap footer text")
    checks.append(_check("TAB-CAPTION", not cap_bad,
                         "; ".join(cap_bad) or
                         "captions in safe zone, <=6 words"))

    # TAB-HOOK: sharp visual+script hook inside 2s.
    hook_text = str(plan.get("hook") or
                    (scenes[0].get("vo") if scenes else ""))
    first_start = float(scenes[0].get("start", 0)) if scenes else 99
    scored = hooks_lib.score_hook(hook_text)["total"] \
        if hook_text else 0
    _hook_words = [w for w in re.findall(
        r"[a-z']{3,}", hook_text.lower()) if w not in _TAB_STOP]
    _question_hook = ("?" in hook_text or hook_text.lower(
    ).startswith(("why", "how", "what"))) and len(_hook_words) >= 4
    hook_ok = (first_start <= 0.1
               and (plan.get("hook_required") is False
                    or scored >= HOOK_MIN_SCORE or _question_hook)
               and not hook_text.lower().startswith(
                   "did you know"))
    checks.append(_check(
        "TAB-HOOK", hook_ok,
        f"first beat at {first_start}s, hook score {scored} "
        f"(floor {HOOK_MIN_SCORE}, never 'Did you know')"))

    # TAB-AUDIO: smooth transitions, per-beat SFX, ducked
    # music, measured loudness.
    audio_bad = []
    trans = {str(t).lower() for t in plan.get("transitions")
             or []}
    if len(trans & {"cut", "zoom", "dissolve", "crossfade",
                    "slide", "scale"}) < 2:
        audio_bad.append("fewer than 2 smooth transitions")
    moves = plan.get("edit_moves") or {}
    if int(moves.get("sfx", 0)) < max(1, len(scenes)):
        audio_bad.append("SFX accents below one per beat")
    if not plan.get("music_ducked"):
        audio_bad.append("music ducking not declared")
    loud = plan.get("loudness") or {}
    tp = loud.get("true_peak_dbtp", loud.get("true_peak_db"))
    if tp is None or float(tp) > TRUE_PEAK_MAX_DB:
        audio_bad.append("loudness/true peak not measured "
                         "inside bounds")
    checks.append(_check("TAB-AUDIO", not audio_bad,
                         "; ".join(audio_bad) or
                         "transitions+SFX+ducking measured"))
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
    if plan.get("require_tab") or plan.get("tab_style") \
            or plan.get("style"):
        checks += tab_checks(plan)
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

    def _tab_gate(args):
        plan = dict(args.get("plan") or {})
        plan["require_tab"] = True
        checks = tab_checks(plan)
        fails = hark_critical_fails(checks)
        return True, {"checks": checks, "fails": len(fails),
                      "delivery_allowed": not fails}

    reg.register(
        "tab_gate_check",
        "Run the Tab delivery gates over a plan {style, scenes/"
        "beats, title_lines, caption_zone, transitions, "
        "loudness}: number integrity (comma numbers intact, no "
        "zero defaults), title fit/spaces, blank coverage, clip "
        "reuse, off-topic graphics, 2-3.5s pacing, line match, "
        "caption safe zone, 2s hook, transitions/SFX/ducking. "
        "delivery_allowed=false means rework. Read-only.",
        {"plan": {"type": "object", "required": True,
                  "desc": "plan dict with style + scenes"}},
        _tab_gate, mutating=False, needs_allow=False, timeout=15)
    return reg
