"""Hark style-guide data + beat-sheet/QC logic for Julie.

Implements the video-edit half of the Julie Live Visual
Explainer Style Guide (sections 3-6, 8, 9, 12): the 24-style
catalog, the idea->style selection matrix, house card and
stick-man specs as data, the section 8 beat-sheet format, and
the section 12 quality checklist as named gate failures.

Deterministic and dependency-free so the produce pipeline can
call it on every run.
"""
import re

ANTICIPATION_S = 0.2
KEYWORD_TOLERANCE_S = 0.25
MAX_FROZEN_GAP_S = 4.0
STYLES_PER_MINUTE = (2, 4)
SPEECH_SPEED = {"en": 1.05, "english": 1.05, "hi": 1.05,
                "hindi": 1.05, "te": 1.07, "telugu": 1.07}
FOOTAGE_PROVIDER = "pexels"
ARC_PHASES = ["hook", "question", "intuition", "build",
              "misconception", "evidence", "recap",
              "open_question"]

_ARC_ALIASES = {
    "hook": "hook", "opening": "opening", "title": "opening",
    "chapter": "opening", "intro": "opening",
    "question": "question", "big question": "question",
    "big_question": "question",
    "intuition": "intuition", "example": "intuition",
    "build": "build", "step by step": "build",
    "step-by-step": "build", "steps": "build",
    "misconception": "misconception", "check": "misconception",
    "myth": "misconception",
    "evidence": "evidence", "proof": "evidence",
    "recap": "recap", "summary": "recap",
    "open question": "open_question",
    "open_question": "open_question",
    "closing question": "open_question",
}

_STOP = {"the", "a", "an", "and", "or", "but", "so", "it",
         "is", "are", "was", "were", "your", "you", "in",
         "on", "of", "to", "for", "with", "this", "that",
         "here", "there", "just", "really", "very"}

# Motion vocabulary (guide section 3). Styles reference these
# verbs so beat text and QC share one language.
MOTION_VERBS = ["draw-on", "pop", "fade-rise", "grow",
                "morph", "highlight", "dim-others",
                "cross-out", "count-up", "camera-push",
                "pose-to-pose", "idle-loop"]

STYLE_CATALOG = {
    "A": {"name": "Glass stick-man card",
          "idea_types": ["person acting", "person feeling",
                         "story on real footage"],
          "motion_verbs": ["pose-to-pose", "pop", "highlight",
                           "idle-loop"],
          "build_notes": "Frosted glass card over blurred "
                         "footage; white stick-men act the "
                         "line pose-to-pose on keywords; "
                         "props pop in; exact spec in "
                         "HOUSE_CARDS."},
    "B": {"name": "Sketchnote / visual-thinking page",
          "idea_types": ["summary", "recap", "big picture",
                         "many-part overview"],
          "motion_verbs": ["draw-on", "camera-push",
                           "highlight"],
          "build_notes": "Large hand-lettered canvas; camera "
                         "pans as elements draw on; final "
                         "zoom-out shows the whole page."},
    "C": {"name": "Whiteboard hand-drawing animation",
          "idea_types": ["lecture steps", "storytelling",
                         "watch it being built"],
          "motion_verbs": ["draw-on", "camera-push"],
          "build_notes": "Stroke reveal with a hand at the "
                         "pen tip; picture appears behind "
                         "the stroke; hand leaves on holds."},
    "D": {"name": "Visual vocabulary row",
          "idea_types": ["stage sequence", "learning path",
                         "cause-effect chain"],
          "motion_verbs": ["draw-on", "grow", "dim-others"],
          "build_notes": "3-6 icon+label slots joined by "
                         "arrows; labels stay 1-3 words; "
                         "previous stage dims as the next "
                         "draws in."},
    "E": {"name": "Mind map / radial map",
          "idea_types": ["many related sub-ideas",
                         "all the reasons why",
                         "brainstorming"],
          "motion_verbs": ["grow", "camera-push", "pop"],
          "build_notes": "Centre idea first; curved branches "
                         "grow out as named; camera pushes "
                         "into a branch then pulls back."},
    "F": {"name": "Flowchart / process",
          "idea_types": ["process", "decision",
                         "what happens when"],
          "motion_verbs": ["highlight", "grow", "draw-on"],
          "build_notes": "Boxes and yes/no diamonds; the "
                         "active path lights up like a "
                         "travelling signal; max 7 boxes."},
    "G": {"name": "Timeline",
          "idea_types": ["history", "life stages",
                         "change over time"],
          "motion_verbs": ["grow", "pop", "camera-push"],
          "build_notes": "Line grows left to right; dated "
                         "markers pop as each date is "
                         "spoken; one picture per marker."},
    "H": {"name": "Venn / overlap",
          "idea_types": ["comparison", "shared ground",
                         "sweet spot"],
          "motion_verbs": ["fade-rise", "highlight"],
          "build_notes": "Circles slide in and overlap; the "
                         "overlap fills with accent colour "
                         "on the key word."},
    "I": {"name": "2x2 matrix / coordinate system",
          "idea_types": ["trade-offs", "classification",
                         "priorities"],
          "motion_verbs": ["draw-on", "pop"],
          "build_notes": "Axes draw on in plain words; dots "
                         "fly to their quadrant as "
                         "explained; max 6 dots."},
    "J": {"name": "Pyramid / hierarchy / layers",
          "idea_types": ["levels", "foundations",
                         "what sits on what"],
          "motion_verbs": ["fade-rise", "highlight"],
          "build_notes": "Built bottom-up one layer per "
                         "sentence; current layer lifts "
                         "slightly; 3-6 layers."},
    "K": {"name": "Visual metaphor",
          "idea_types": ["abstract idea", "emotional idea",
                         "hidden cause", "balance"],
          "motion_verbs": ["highlight", "morph", "pop"],
          "build_notes": "One familiar object carries the "
                         "idea (iceberg, scale, bridge, "
                         "seed); parts label one by one; "
                         "key moment animates it."},
    "L": {"name": "Comic-strip scene / storyboard panels",
          "idea_types": ["mini story", "dialogue",
                         "before-after behaviour"],
          "motion_verbs": ["pose-to-pose", "pop", "fade-rise"],
          "build_notes": "2-4 hand-drawn panels reveal in "
                         "reading order; same characters "
                         "across panels; speech bubbles "
                         "type on."},
    "M": {"name": "Graphic recording / big wall poster",
          "idea_types": ["chapter overview", "end summary",
                         "whole-talk poster"],
          "motion_verbs": ["draw-on", "camera-push"],
          "build_notes": "Poster grid planned first, one "
                         "cluster per chapter; built "
                         "section by section; slow zoom-out "
                         "reveals the full poster."},
    "N": {"name": "Research architecture diagram",
          "idea_types": ["technical system",
                         "how it works inside",
                         "science pipeline"],
          "motion_verbs": ["highlight", "grow",
                           "camera-push"],
          "build_notes": "Left-to-right pastel pipeline; "
                         "each module lights as data passes "
                         "through; colour encodes function."},
    "O": {"name": "Cycle / wheel infographic",
          "idea_types": ["repeating cycle", "habit loop",
                         "parts of a whole"],
          "motion_verbs": ["count-up", "grow", "highlight"],
          "build_notes": "4-8 segments fill clockwise; a "
                         "pointer travels the loop; the loop "
                         "repeats to show it keeps going."},
    "P": {"name": "Pictogram / data build-up",
          "idea_types": ["statistic", "survey result",
                         "comparison of amounts"],
          "motion_verbs": ["count-up", "pop"],
          "build_notes": "Numbers shown as people or bars; "
                         "count-up synced to the spoken "
                         "number; source labelled on screen."},
    "Q": {"name": "Concrete math / visual models",
          "idea_types": ["maths", "ratios", "money",
                         "quantity reasoning"],
          "motion_verbs": ["morph", "grow", "pop"],
          "build_notes": "Area models, number lines and "
                         "fraction bars; each operation is "
                         "one motion of the blocks."},
    "R": {"name": "Kinetic typography + keyword captions",
          "idea_types": ["quote", "hook line",
                         "main message"],
          "motion_verbs": ["pop", "highlight", "fade-rise"],
          "build_notes": "Words land on the voice beat; "
                         "keyword scales up in gold; max 6 "
                         "words on screen, phone-readable."},
    "S": {"name": "Paper cut-out / collage",
          "idea_types": ["personal story", "memory",
                         "culture topic"],
          "motion_verbs": ["fade-rise", "pop"],
          "build_notes": "Paper grain, cut edges and soft "
                         "shadows; pieces slide in with "
                         "slight rotation, stop-motion feel."},
    "T": {"name": "Split screen / before-after",
          "idea_types": ["contrast", "double standard",
                         "transformation", "myth vs fact"],
          "motion_verbs": ["pose-to-pose", "dim-others",
                           "highlight"],
          "build_notes": "Same composition both sides so "
                         "differences read instantly; the "
                         "discussed side stays lit, the "
                         "other dims."},
    "U": {"name": "Journey / map path",
          "idea_types": ["life journey", "steps to a goal",
                         "migration", "progress"],
          "motion_verbs": ["draw-on", "pose-to-pose", "pop"],
          "build_notes": "Path draws ahead of the walking "
                         "character; 4-6 stops pop as "
                         "reached; flag at the goal."},
    "V": {"name": "Evidence / study card",
          "idea_types": ["claim needing proof", "study",
                         "sourced number"],
          "motion_verbs": ["fade-rise", "count-up",
                           "highlight"],
          "build_notes": "Paper card with journal and year; "
                         "big number counts up; key finding "
                         "underlines; real sources only."},
    "W": {"name": "Title intro + chapter intro cards",
          "idea_types": ["video opening",
                         "chapter opening"],
          "motion_verbs": ["draw-on", "fade-rise", "grow"],
          "build_notes": "Gold double-line frame draws from "
                         "the corners; channel name small, "
                         "topic title big; exact spec in "
                         "HOUSE_CARDS."},
    "X": {"name": "Character close-up emotion beat",
          "idea_types": ["emotional turning point",
                         "direct question to viewer"],
          "motion_verbs": ["camera-push", "pose-to-pose",
                           "idle-loop"],
          "build_notes": "One big face or posture fills the "
                         "card; slow push-in; a single small "
                         "motion; hold; one prop maximum."},
}

HOUSE_CARDS = {
    "frame": {"width": 1920, "height": 1080},
    "glass_card": {
        "width": 668, "height": 427,
        "scale_range": (0.64, 1.00),
        "safe_margin_px": 48,
        "positions": {"right": (1204, 240),
                      "left": (48, 240),
                      "top_left": (48, 48),
                      "top_right": (1204, 48)},
        "blur_sigma": 12,
        "border_px": 1, "border_opacity": 0.40,
        "corner_radius_px": 20, "drop_shadow": False,
        "header": {"font": "Inter Bold", "cap_height_px": 17,
                   "gold_dot": True, "position": "top-left"},
        "caption": {"position": "bottom centre",
                    "font": "Montserrat/Inter semibold",
                    "keyword_colour": "#F2B60E"},
        "enter_before_line_s": 0.3, "exit_after_line_s": 0.3,
        "scale_from": 0.96, "scale_to": 1.0,
        "placement_rule": "side away from footage subject",
    },
    "title_card": {
        "background": {"blur_radius": 28,
                       "mean_brightness": 0.10},
        "frame": {"outer": ((330, 214), (1592, 866)),
                  "outer_px": 2, "outer_colour": "#C3A148",
                  "inner_inset_px": 15, "inner_px": 1,
                  "corner_square_px": 10},
        "channel_name": {"text": "WHO TAUGHT US",
                         "font": "Playfair Display Regular",
                         "size_px": 30,
                         "letter_spacing_px": 14,
                         "colour": "#B5AA92", "y": 352,
                         "rule": {"x": (850, 1070), "y": 398,
                                  "px": 1}},
        "topic_title": {"font": "Playfair Display SC Bold",
                        "size_px": (84, 90), "lines": 2,
                        "baselines_y": (522, 640),
                        "colours": {"plain": "#F2EEE6",
                                    "key": "#F2B60E",
                                    "contrast": "#CD3E40"}},
        "animation": ["frame lines draw from corners",
                      "channel name fades in",
                      "title words appear one by one",
                      "gold underline grows", "hold",
                      "fade to black"],
    },
    "chapter_card": {
        "frame": "same as title card",
        "icon": {"size_px": 75, "colour": "gold line"},
        "label": {"font": "Montserrat SemiBold",
                  "size_px": 31, "colour": "gold",
                  "letter_spacing_px": 9, "y": 490,
                  "underline": {"px": 3, "x": (810, 1112),
                                "y": 527}},
        "title": {"font": "Playfair Display SC Bold",
                  "max_size_px": 96, "colour": "white",
                  "baseline_y": 676,
                  "bar": {"px": 4, "x": (700, 1220),
                          "y": 724}},
        "hold_s": 2.0,
        "animation": ["frame draws", "icon draws",
                      "label fades",
                      "title letters reveal left to right",
                      "bar grows", "hold", "fade"],
    },
    "speech_speed": dict(SPEECH_SPEED),
    "footage_provider": "Pexels",
}

STICKMAN = {
    "card_height_px": 427,
    "construction": {
        "head_diameter_px": (22, 26), "head_stroke_px": 3,
        "head_fill": "none (20% main character)",
        "body_px": (45, 55),
        "arm_segments_px": (22, 20),
        "leg_segments_px": (26, 24),
        "joints": ["neck", "shoulders", "elbows", "hips",
                   "knees"],
        "stroke": {"colour": "#FFFFFF",
                   "opacity": (0.90, 1.00), "px": 3,
                   "caps": "round"},
        "identity_marks": ["bow or long hair line (girl)",
                           "small crown (king of the house)",
                           "apron line (mother)",
                           "glasses (researcher)"],
        "face": "two dots + curve only when emotion needs "
                "it; tears are small blue drops; anger is a "
                "red zig-zag above the head",
    },
    "colours": {
        "#FFFFFF": "neutral lines, all characters",
        "#F2B60E": "keyword, important, positive/highlight",
        "#CD3E40": "warning, harm, myth, cross-outs",
        "#78C8FF": "tears, calm, information",
        "#9A9A9A": "past, background, dimmed steps",
    },
    "poses": [
        {"name": "stand neutral", "reads": "listening"},
        {"name": "head down, shoulders in",
         "reads": "sad, enduring, adjusting"},
        {"name": "chest out, hands on hips",
         "reads": "dominant, entitled"},
        {"name": "shrug", "reads": "what can we do"},
        {"name": "pointing", "reads": "teaching, blaming"},
        {"name": "wiping eyes", "reads": "hidden pain"},
        {"name": "kneeling / small",
         "reads": "powerless, a child"},
        {"name": "walking", "reads": "time passing, journey"},
        {"name": "arms crossed",
         "reads": "refusing, closed"},
        {"name": "hug", "reads": "comfort"},
        {"name": "looking at viewer",
         "reads": "direct question"},
        {"name": "thinking",
         "reads": "realising (hand on chin + bubble)"},
    ],
    "motion": {
        "pose_to_pose_s": (0.3, 0.6),
        "min_hold_frames_30fps": 6,
        "head_lag_frames": 2,
        "idle_breathing_s": (2, 4),
        "idle_scale": (1.00, 1.02),
        "prop_pop_s": 0.25, "prop_overshoot": 1.08,
        "keyframes_per_line_min": 3,
        "rule": "act out the verb of the sentence",
    },
}


def _arc_norm(phase):
    if not phase:
        return None
    key = str(phase).strip().lower()
    return _ARC_ALIASES.get(key, key)


def _has(low, cues):
    return any(c in low for c in cues)


def select_style(sentence, arc_phase=None):
    """Section 9 matrix: idea type -> style code A-X.

    Deterministic first-match rules, most specific first.
    """
    s = str(sentence or "").strip()
    low = s.lower()
    phase = _arc_norm(arc_phase)
    if phase == "opening":
        return "W"
    if phase == "recap":
        return "B"
    if phase == "open_question":
        return "X"
    if phase == "question":
        return "X"
    if re.search(r"\bchapter\s+(one|two|three|four|five|"
                 r"\d+)\b", low):
        return "W"
    if _has(low, ("fraction", "equation", "ratio",
                  "number line", "area model", "multiply",
                  "divide", "equals", "angle")):
        return "Q"
    if _has(low, ("trade-off", "tradeoff", "quadrant",
                  "classify", "two axes", "2x2")):
        return "I"
    study = _has(low, ("study", "research", "survey",
                       "journal", "scientists found",
                       "data shows", "experiment"))
    stat = ("percent" in low or "%" in s
            or _has(low, ("one in", "most people",
                          "statistics", "out of ten",
                          "out of four"))
            or bool(re.search(r"\b\d+\s+of\s+\d+\b", low)))
    if phase == "evidence":
        return "P" if _has(low, ("one in", "most")) else "V"
    if study:
        return "V"
    if stat:
        return "P"
    if _has(low, ("system", "pipeline", "module", "organ",
                  "circuit", "mechanism", "data flows",
                  "inside the brain", "inside the body",
                  "inside a machine", "works inside")):
        return "N"
    if _has(low, ("cycle", "again and again", "repeats",
                  "repeat", "loop", "keeps going",
                  "over and over", "habit")):
        return "O"
    if _has(low, ("hidden", "underneath", "invisible",
                  "root cause", "below the surface",
                  "iceberg", "unseen", "beneath")):
        return "K"
    if _has(low, ("levels", "layers", "foundation",
                  "hierarchy", "pyramid", "sits on top",
                  "base layer")):
        return "J"
    if _has(low, ("big picture", "whole story", "overview",
                  "poster")):
        return "M"
    if _has(low, ("many reasons", "all the reasons",
                  "several reasons", "many causes",
                  "branches", "reasons why",
                  "related ideas")):
        return "E"
    if _has(low, ("in common", "overlap", "sweet spot",
                  "both share", "shared ground")):
        return "H"
    if _has(low, ("scale tips", "balance", "weighs",
                  "tip the scale")):
        return "K"
    if phase == "misconception":
        return "T"
    if _has(low, ("versus", " vs ", "compared",
                  "difference between", "double standard",
                  "different lesson", "myth",
                  "before and after", "not about",
                  "then vs now")) or re.search(
            r"\b(boy|girl|son|daughter|brother|sister)\b"
            r".*\b(but|while|different)\b", low):
        return "T"
    if _has(low, ("journey", "path to", "road to",
                  "migration", "steps to reach",
                  "walk towards", "goal")):
        return "U"
    if _has(low, ("years later", "years old", "timeline",
                  "history", "grew up", "over time",
                  "decade", "century")):
        return "G"
    if _has(low, ("stage", "stages", "sequence",
                  "leads to", "cause and effect",
                  "chain of", "marks to")):
        return "D"
    if _has(low, ("steps", "process", "what happens when",
                  "step by step", "first,", "finally",
                  "decision")):
        return "F"
    if _has(low, ("let me draw", "watch this being drawn",
                  "draw it")):
        return "C"
    if _has(low, ("in short", "to sum up", "key points",
                  "recap", "summary", "three points")):
        return "B"
    if '"' in s or _has(low, ("main message",
                              "never forget", "the point is")):
        return "R"
    if _has(low, ("memory", "childhood", "old photo",
                  "back then", "remember when")):
        return "S"
    if _has(low, ("asks", "asked", "says", "said", "tells",
                  "replies")):
        return "L"
    if "?" in s or low.startswith(("why", "how", "what",
                                   "who", "when")):
        return "X"
    emotion = _has(low, ("tears", "crying", "cries",
                         "head down", "shrug", "feels alone",
                         "heartbreak", "ashamed", "scared",
                         "pain", "hurt", "lonely",
                         "loneliness", "sad"))
    if emotion and (len(s.split()) <= 9
                    or phase == "hook"):
        return "X"
    if phase == "build":
        return "F"
    if phase == "intuition" and _has(
            low, ("like a", "imagine", "picture")):
        return "K"
    return "A"


def _norm_word(w):
    return str(w or "").strip().lower().strip(".,!?;:\"'()")


def _timing_fields(t):
    w = t.get("w") or t.get("word") or t.get("text") or ""
    start = t.get("s", t.get("start", t.get("t", 0.0)))
    end = t.get("e", t.get("end", start))
    return str(w), float(start or 0.0), float(end or 0.0)


def _primary_keyword(sentence):
    caps = re.findall(r"\b[A-Z]{3,}\b", sentence)
    if caps:
        return caps[0].lower()
    words = re.findall(r"[A-Za-z']+", sentence)
    num = re.search(r"\b\d+(?:\.\d+)?\b", sentence)
    if num:
        return num.group(0)
    content = [w for w in words
               if w.lower() not in _STOP and len(w) >= 3]
    if content:
        best = max(content, key=lambda w: (len(w),))
        for w in content:
            if len(w) == len(best):
                return w.lower()
    return words[0].lower() if words else "point"


def _keyword_time(keyword, sentence, a, b, timings):
    for i in range(a, b):
        if _norm_word(timings[i][0]) == keyword:
            return timings[i][1]
    sw = re.findall(r"[A-Za-z']+|\d+(?:\.\d+)?", sentence)
    idx = next((i for i, w in enumerate(sw)
                if _norm_word(w) == keyword), 0)
    if b > a and sw:
        ti = a + round(idx / max(1, len(sw) - 1) * (b - a - 1))
        return timings[min(ti, b - 1)][1]
    return timings[a][1] if a < len(timings) else 0.0


def build_beat_sheet(sentences, word_timings, sources=None,
                     arc_phases=None, footage=None):
    """Section 8 beat sheet: one entry per sentence.

    word_timings accepts {w,s,e} or {word,start,end} dicts.
    Beats anticipate their keyword by ANTICIPATION_S and
    long lines get build beats so no frozen gap exceeds
    MAX_FROZEN_GAP_S. Styles follow select_style with the
    2-4-per-minute mix cap applied per rolling minute.
    """
    sentences = [str(s).strip() for s in (sentences or [])
                 if str(s).strip()]
    timings = [_timing_fields(t) for t in (word_timings or [])]
    sources = list(sources or [])
    arc_phases = list(arc_phases or [])
    footage = list(footage or [])
    if not sentences:
        return []
    spans = []
    if timings:
        counts = [len(s.split()) for s in sentences]
        total = sum(counts) or 1
        cum = 0
        for si, n in enumerate(counts):
            a = round(cum / total * len(timings))
            cum += n
            b = round(cum / total * len(timings))
            spans.append((a, max(a, b)))
        spans[-1] = (spans[-1][0], len(timings))
    else:
        t = 0.0
        for s in sentences:
            dur = max(2.0, len(s.split()) * 0.35)
            spans.append((t, t + dur))
            t += dur
    styles = []
    for si, s in enumerate(sentences):
        phase = arc_phases[si] if si < len(arc_phases) else None
        styles.append(select_style(s, phase))
    starts = []
    for si, (a, b) in enumerate(spans):
        if timings:
            starts.append(timings[a][1] if a < len(timings)
                          else timings[-1][2])
        else:
            starts.append(float(a))
    for si in range(len(styles)):
        window = [styles[j] for j in range(si)
                  if starts[si] - starts[j] < 60.0]
        if styles[si] not in window and \
                len(set(window)) >= STYLES_PER_MINUTE[1]:
            styles[si] = styles[si - 1] if si else "A"
    sheet = []
    for si, s in enumerate(sentences):
        a, b = spans[si]
        if timings:
            start = timings[a][1] if a < len(timings) \
                else timings[-1][2]
            end = timings[b - 1][2] if b > a else start
            if end <= start:
                end = start + 0.3
        else:
            start, end = float(a), float(b)
        kw = _primary_keyword(s)
        kw_t = _keyword_time(kw, s, a, b, timings) \
            if timings else round(start + (end - start) / 2, 3)
        keywords = [{"word": kw, "t": round(float(kw_t), 3)}]
        num = re.search(r"\b\d+(?:\.\d+)?\b", s)
        if num and num.group(0) != kw and timings:
            nt = _keyword_time(num.group(0), s, a, b, timings)
            keywords.append({"word": num.group(0),
                             "t": round(float(nt), 3)})
            keywords.sort(key=lambda k: k["t"])
        style = styles[si]
        verb = STYLE_CATALOG[style]["motion_verbs"][0]
        beats = [{"t": round(max(0.0, start - ANTICIPATION_S), 3),
                  "do": f"{STYLE_CATALOG[style]['name']} "
                        f"enters for line {si + 1}"}]
        for k in keywords:
            beats.append({
                "t": round(max(0.0, k["t"] - ANTICIPATION_S), 3),
                "do": f"{verb} peaks on '{k['word']}'",
                "keyword": k["word"], "peak_t": k["t"]})
        beats.sort(key=lambda x: x["t"])
        filled = []
        for beat in beats:
            while filled and beat["t"] - filled[-1]["t"] > 3.0:
                filled.append({
                    "t": round(filled[-1]["t"] + 3.0, 3),
                    "do": "build continues; idle loop holds "
                          "the frame alive"})
            filled.append(beat)
        while end - filled[-1]["t"] > 3.0:
            filled.append({
                "t": round(filled[-1]["t"] + 3.0, 3),
                "do": "hold with breathing idle loop"})
        header = " ".join(
            w for w in re.findall(r"[A-Za-z']+", s)
            if w.lower() not in _STOP)[:42].upper()
        card = None
        if style in ("A", "X", "L"):
            card = {"pos": list(
                        HOUSE_CARDS["glass_card"]
                        ["positions"]["right"]),
                    "scale": 1.0, "header": header}
        sheet.append({
            "line": si + 1,
            "start": round(float(start), 3),
            "end": round(float(end), 3),
            "voice": s,
            "keywords": keywords,
            "style": style,
            "footage": footage[si] if si < len(footage) else "",
            "card": card,
            "beats": filled,
            "caption_keyword": kw,
            "visual": f"{STYLE_CATALOG[style]['name']}: "
                      f"{filled[0]['do']}",
            "source": sources[si % len(sources)]
                      if sources else "",
            "arc_phase": arc_phases[si]
                         if si < len(arc_phases) else None,
        })
    return sheet


def _entries(beat_sheet):
    if isinstance(beat_sheet, dict):
        for key in ("lines", "entries", "beat_sheet",
                    "sheet"):
            if isinstance(beat_sheet.get(key), list):
                return beat_sheet[key]
        if isinstance(beat_sheet.get("beats"), list):
            return beat_sheet["beats"]
        return []
    return list(beat_sheet or [])


def _is_evidence(entry):
    if entry.get("style") in ("V", "P"):
        return True
    voice = str(entry.get("voice") or
                entry.get("sentence") or "").lower()
    return bool(re.search(
        r"\b(study|research|survey|percent|statistics|"
        r"journal|experiment)\b|%|one in \d", voice))


def _fail(rule, detail, line=None):
    return {"rule": rule, "status": "FAIL",
            "detail": detail, "line": line}


def qc_checklist(beat_sheet, meta=None):
    """Section 12 gates. Returns named failures (empty=pass).

    meta may carry language, speech_speed, footage_provider,
    arc/arc_phases and duration_s. Gates that need data the
    caller did not supply (speech speed, arc) only fire when
    that data is given.
    """
    meta = dict(meta or {})
    entries = _entries(beat_sheet)
    fails = []
    if not entries:
        return [_fail("STYLEGUIDE-VISUAL-BEAT",
                      "beat sheet is empty")]
    for e in entries:
        line = e.get("line")
        beats = e.get("beats") or []
        if not beats:
            fails.append(_fail(
                "STYLEGUIDE-VISUAL-BEAT",
                f"line {line} has no visual beat", line))
        style = e.get("style")
        visual = e.get("visual") or (
            beats[0].get("do") if beats else "")
        if style not in STYLE_CATALOG or not beats or not (
                e.get("caption_keyword") or visual):
            fails.append(_fail(
                "STYLEGUIDE-MUTE-READABLE",
                f"line {line} lacks a valid style+visual "
                f"(style={style!r})", line))
        for k in e.get("keywords") or []:
            kt = float(k.get("t", 0.0))
            word = _norm_word(k.get("word"))
            linked = [b for b in beats
                      if _norm_word(b.get("keyword")) == word]
            pool = linked or beats
            if not pool:
                continue
            deltas = [abs(float(b.get(
                "peak_t", float(b.get("t", 0.0))
                + ANTICIPATION_S)) - kt) for b in pool]
            if min(deltas) > KEYWORD_TOLERANCE_S:
                fails.append(_fail(
                    "STYLEGUIDE-KEYWORD-SYNC",
                    f"line {line} keyword {word!r} motion "
                    f"is {min(deltas):.2f}s from the spoken "
                    f"word (limit {KEYWORD_TOLERANCE_S}s)",
                    line))
        if _is_evidence(e) and not str(
                e.get("source") or "").strip():
            fails.append(_fail(
                "STYLEGUIDE-EVIDENCE-SOURCE",
                f"line {line} is an evidence line with no "
                f"source", line))
        footage = str(e.get("footage") or "").strip()
        if footage and not footage.lower().startswith(
                FOOTAGE_PROVIDER):
            fails.append(_fail(
                "STYLEGUIDE-FOOTAGE-PROVIDER",
                f"line {line} footage is not Pexels: "
                f"{footage[:40]}", line))
    points = sorted(float(b.get("t", 0.0)) for e in entries
                    for b in (e.get("beats") or []))
    if points:
        first_start = min(float(e.get("start", points[0]))
                          for e in entries)
        last_end = max(float(e.get("end", points[-1]))
                       for e in entries)
        gaps = [points[0] - first_start]
        gaps += [points[i + 1] - points[i]
                 for i in range(len(points) - 1)]
        gaps.append(last_end - points[-1])
        worst = max(gaps) if gaps else 0.0
        if worst > MAX_FROZEN_GAP_S:
            fails.append(_fail(
                "STYLEGUIDE-FROZEN-GAP",
                f"frozen gap {worst:.2f}s exceeds "
                f"{MAX_FROZEN_GAP_S}s"))
    duration = float(meta.get("duration_s") or max(
        (float(e.get("end", 0.0)) for e in entries),
        default=0.0))
    lo, hi = STYLES_PER_MINUTE
    ordered = sorted(entries,
                       key=lambda e: float(e.get("start", 0.0)))
    if duration >= 60.0:
        for e in ordered:
            s0 = float(e.get("start", 0.0))
            window = {x.get("style") for x in ordered
                      if s0 <= float(x.get("start", 0.0))
                      < s0 + 60.0}
            if len(window) > hi:
                fails.append(_fail(
                    "STYLEGUIDE-STYLE-RATE",
                    f"{len(window)} styles in the minute "
                    f"from {s0:.0f}s (limit {hi})"))
                break
        for e in ordered:
            s0 = float(e.get("start", 0.0))
            if s0 + 60.0 > duration:
                break
            window = {x.get("style") for x in ordered
                      if s0 <= float(x.get("start", 0.0))
                      < s0 + 60.0}
            if len(window) < lo:
                fails.append(_fail(
                    "STYLEGUIDE-STYLE-RATE",
                    f"only {len(window)} style(s) in the "
                    f"minute from {s0:.0f}s (floor {lo})"))
                break
    else:
        distinct = {e.get("style") for e in entries}
        if len(distinct) > hi:
            fails.append(_fail(
                "STYLEGUIDE-STYLE-RATE",
                f"{len(distinct)} styles in "
                f"{duration:.0f}s (limit {hi} per minute)"))
    provider = str(meta.get("footage_provider") or
                   meta.get("provider") or "").strip().lower()
    if provider and provider != FOOTAGE_PROVIDER:
        fails.append(_fail(
            "STYLEGUIDE-FOOTAGE-PROVIDER",
            f"footage provider {provider!r} is not Pexels"))
    lang = str(meta.get("language") or meta.get("lang")
               or "").strip().lower()
    speed = meta.get("speech_speed", meta.get("speed"))
    if lang and speed is not None:
        want = SPEECH_SPEED.get(lang)
        if want is not None and abs(float(speed) - want) > 0.005:
            fails.append(_fail(
                "STYLEGUIDE-SPEECH-SPEED",
                f"speech speed {speed} for {lang} "
                f"(guide: {want})"))
    arc = meta.get("arc") or meta.get("arc_phases")
    if not arc:
        arc = [e.get("arc_phase") for e in entries
               if e.get("arc_phase")]
    if arc:
        have = {_arc_norm(p) for p in arc}
        have = {p for p in have if p in ARC_PHASES}
        missing = [p for p in ARC_PHASES if p not in have]
        if missing:
            fails.append(_fail(
                "STYLEGUIDE-ARC-COMPLETE",
                "lecture arc missing: " + ", ".join(missing)))
    return fails
