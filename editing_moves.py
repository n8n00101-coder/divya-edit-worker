"""Editing moves — beat-level edit planning from word timings.

Ajju rejected the first Hark proof film (2026-11-28) as footage
assembly with basic captions: technical gates passed, editing
depth absent. These tools encode the moves real editing needs so
Julie plans them deterministically from a word transcript:

- beat_cut_plan: cut/punch beats at pauses and emphasis words.
- punch_in_plan: zoom keyframes timed to emphasis.
- sfx_plan: one accent per beat (impact/whoosh/tick).
- caption_emphasis: short caption chunks with the emphasis word
  marked, timed to speech.
- edit_density: moves per 10s — the assembly-only detector the
  HARK-EDIT-DENSITY gate enforces.

Pure functions over word lists [{word, start, end}] from
video_word_transcript. No model calls, no network.
"""

MIN_PAUSE_S = 0.35
EMPHASIS_MIN_LEN = 4
_STOP = {"the", "and", "you", "your", "its", "it's", "this",
         "that", "with", "from", "then", "than", "into", "over"}


def _clean(word):
    return str(word or "").strip().strip(".,!?;:\"'").lower()


def is_emphasis(word):
    w = _clean(word)
    return len(w) >= EMPHASIS_MIN_LEN and w not in _STOP


def _words(words):
    return [w for w in (words or [])
            if str(w.get("word", "")).strip()]


def beat_cut_plan(words, offset=0.0):
    """Beats from pauses + emphasis words.

    Returns [{t, type, word}] where type is 'cut' at a pause
    (>= MIN_PAUSE_S before the word) or 'punch' at an emphasis
    word. The first word always opens a beat ('open')."""
    ws = _words(words)
    beats = []
    for i, w in enumerate(ws):
        t = round(offset + float(w["start"]), 3)
        if i == 0:
            beats.append({"t": t, "type": "open",
                          "word": w["word"]})
            continue
        gap = float(w["start"]) - float(ws[i - 1]["end"])
        if gap >= MIN_PAUSE_S:
            beats.append({"t": t, "type": "cut",
                          "word": w["word"]})
        elif is_emphasis(w["word"]):
            beats.append({"t": t, "type": "punch",
                          "word": w["word"]})
    return beats


def punch_in_plan(words, offset=0.0, base=1.0, step=0.16,
                  max_zoom=1.45):
    """Zoom keyframes: hold base, punch in at each emphasis word
    (first emphasis steps once, later ones step again), capped."""
    ws = _words(words)
    if not ws:
        return []
    keys = [{"t": round(offset + float(ws[0]["start"]), 3),
             "zoom": base}]
    zoom = base
    for w in ws:
        if is_emphasis(w["word"]):
            zoom = min(max_zoom, round(zoom + step, 3))
            keys.append({"t": round(offset + float(w["start"]), 3),
                         "zoom": zoom})
    return keys


_SFX_FOR = {"open": "impact", "cut": "whoosh", "punch": "tick"}


def sfx_plan(beats):
    """One accent per beat: open=impact, cut=whoosh, punch=tick."""
    return [{"t": b["t"], "sfx": _SFX_FOR.get(b["type"], "tick"),
             "word": b.get("word", "")} for b in (beats or [])]


def caption_emphasis(words, offset=0.0, max_words=3):
    """Caption chunks of <= max_words, each carrying its emphasis
    word (first emphasis word in the chunk, else None)."""
    ws = _words(words)
    chunks = []
    for i in range(0, len(ws), max_words):
        group = ws[i:i + max_words]
        emph = None
        for w in group:
            if is_emphasis(w["word"]):
                emph = w["word"]
                break
        chunks.append({
            "start": round(offset + float(group[0]["start"]), 3),
            "end": round(offset + float(group[-1]["end"]), 3),
            "text": " ".join(w["word"] for w in group),
            "emphasis": emph})
    return chunks


def edit_density(moves, duration_s):
    """Moves per 10 seconds. moves: {cuts, punch_ins, sfx}."""
    dur = float(duration_s or 0)
    if dur <= 0:
        return {"moves": 0, "per_10s": 0.0, "duration_s": dur}
    total = (int(moves.get("cuts", 0)) +
             int(moves.get("punch_ins", 0)) +
             int(moves.get("sfx", 0)))
    return {"moves": total, "duration_s": dur,
            "per_10s": round(total / dur * 10, 2)}


def beat_plan(words, offset=0.0):
    """Full per-scene move plan from one word list."""
    beats = beat_cut_plan(words, offset)
    return {"beats": beats,
            "punch_ins": punch_in_plan(words, offset),
            "sfx": sfx_plan(beats),
            "captions": caption_emphasis(words, offset)}


def register_editing_tools(reg):
    def _plan(args):
        words = args.get("words") or []
        if not words:
            return False, {"error": "words required — run "
                           "video_word_transcript first"}
        return True, beat_plan(words, float(args.get("offset", 0)))

    reg.register(
        "edit_beat_plan",
        "Plan real editing moves from word timings: beat cuts at "
        "pauses/emphasis, punch-in zoom keyframes, per-beat SFX "
        "accents, emphasis caption chunks. Args: {words, offset?}. "
        "words come from video_word_transcript. Read-only.",
        {"words": {"type": "array", "required": True,
                   "desc": "[{word,start,end}] from transcript"},
         "offset": {"type": "number", "required": False,
                    "desc": "scene start offset seconds"}},
        _plan, mutating=False, needs_allow=False, timeout=15)
    return reg
