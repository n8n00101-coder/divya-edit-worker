"""Hark graphic-beat format — template plan builder + visual-match
gate (2026-11-28, Ajju's v2 rejection: footage + punch-ins did not
match Hark's channel videos even 1%).

Measured Hark format (56 unique EN edits, HARK_CHANNEL_ANALYSIS):
persistent two-line top hook title (white + red), center glass
card with animated graphics (counters / rings / scales / lists)
changing ~every 3s, bottom karaoke captions with the current word
yellow-highlighted, WHO TAUGHT US footer, dense narration
(median 141.5 WPM), loudness median -14.1 LUFS.

build_hark_format_plan turns a title + script sentences into a
plan dict in that format. check_format (in hark_gates) fails any
plan that declares the Hark format but lacks its zones — a
footage-assembly plan can never pass as a Hark-format film.
"""

ZONES = {
    "title": {"y": [60, 300], "lines": 2, "persistent": True},
    "card": {"x": [70, 1010], "y": [340, 1250]},
    "captions": {"y": [1592, 1708], "karaoke_highlight": True},
    "footer": {"y": [1730, 1788], "text": "WHO TAUGHT US"},
}
GRAPHIC_KINDS = ["question", "ring", "counter", "year",
                 "network", "list", "compare", "quote", "trend",
                 "burst"]
MIN_GRAPHIC_BEATS_PER_10S = 2.5
WPM_RANGE = (120.0, 160.0)


def build_hark_format_plan(title_lines, sentences, duration_s,
                           loudness=None, sources=None):
    """sentences: list of strings (the narration script, one
    graphic beat per sentence). Returns a plan dict that
    hark_gates.check_format can judge, including the depth
    fields (moving-footage background, varied graphic types,
    source microtext, transitions, layout zones)."""
    import layout_brain
    sentences = [s.strip() for s in (sentences or []) if s.strip()]
    sources = list(sources or [])
    duration_s = float(duration_s or 0)
    words = sum(len(s.split()) for s in sentences)
    wpm = round(words / duration_s * 60, 1) if duration_s else 0.0
    beats = []
    for i, s in enumerate(sentences):
        beats.append({
            "kind": "graphic",
            "graphic": GRAPHIC_KINDS[i % len(GRAPHIC_KINDS)],
            "vo": s,
            "duration": round(duration_s / max(1, len(sentences)), 2),
            "internal_moves": 2,
            "source": sources[i] if i < len(sources) else "",
        })
    per10 = round(len(beats) / duration_s * 10, 2) if duration_s else 0.0
    layout = layout_brain.plan_layout([])
    return {
        "format": "hark-graphic",
        "require_format": True,
        "top_title": {"lines": list(title_lines or []),
                      "persistent": True},
        "zones": layout["zones"],
        "layout": layout,
        "bg_type": "footage",
        "transitions": ["crossfade", "slide", "scale"],
        "scenes": beats,
        "graphic_beats_per_10s": per10,
        "karaoke_highlight": True,
        "footer": "WHO TAUGHT US",
        "narration_wpm": wpm,
        "caption_fontsize": 58,
        "caption_emphasis": True,
        "edit_moves": {"cuts": len(beats),
                       "punch_ins": max(1, len(beats) // 2),
                       "sfx": len(beats)},
        "loudness": loudness,
    }


def register_format_tools(reg):
    def _plan(args):
        plan = build_hark_format_plan(
            args.get("title_lines") or [],
            args.get("sentences") or [],
            args.get("duration_s") or 0,
            loudness=args.get("loudness"))
        return True, {"plan": plan}

    def _check(args):
        import hark_gates
        plan = dict(args.get("plan") or {})
        plan["require_format"] = True
        checks = hark_gates.check_format(plan)
        fails = hark_gates.hark_critical_fails(checks)
        return True, {"checks": checks, "fails": len(fails),
                      "format_match": not fails}

    reg.register(
        "hark_format_plan",
        "Build a Hark graphic-beat format plan (persistent top "
        "title, center graphic beats, karaoke captions, footer) "
        "from title_lines + script sentences + duration_s. "
        "Read-only.",
        {"title_lines": {"type": "array", "required": True,
                         "desc": "two title lines"},
         "sentences": {"type": "array", "required": True,
                       "desc": "narration sentences"},
         "duration_s": {"type": "number", "required": True,
                        "desc": "film duration seconds"}},
        _plan, mutating=False, needs_allow=False, timeout=15)
    reg.register(
        "hark_format_check",
        "Visual-match gate: fail any plan that is not in Hark's "
        "graphic-beat format (top title, graphic beats >=2.5/10s, "
        "karaoke highlight, footer, narration 120-160 WPM). "
        "Footage-assembly plans fail. Read-only.",
        {"plan": {"type": "object", "required": True,
                  "desc": "plan dict"}},
        _check, mutating=False, needs_allow=False, timeout=15)
    return reg
