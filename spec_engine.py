"""spec_engine.py — Julie v79: the prompt is a CONTRACT (Blind/Hark mails
2 + 2b, FIX 1/2/3/6 + R-P1..R-P7).

FIX 1: before anything else, the user's prompt is converted into a list
of small, checkable requirements (prompt_spec.json) — every item keeps
the user's exact words in "quote". Types: duration, language, voice,
topic, script, scene_order, scene_content, text_on_screen, colour,
font, footage, effects, transitions, music, sfx, captions, speed,
aspect_ratio, end_card, chapters, structure, exclude ("don't / no /
remove" items are requirements too).

FIX 2 priority order (enforced by resolve_render_config): safety >
prompt_spec > previous video state (edit mode) > Julie defaults. A
default that conflicts with a requirement is switched OFF, never the
other way round.

R-P3/R-P4/R-P5: format, size, duration, voice, caption spec, palette,
music and chapter structure come from the spec as renderer parameters.
Portrait 1080x1920 is the default ONLY when the prompt says nothing
(shorts); a long video is 1920x1080 landscape unless the prompt says
portrait (mail 3, R9). A requirement the engine cannot do raises
SpecImpossible BEFORE render — the job fails loudly with the reason
(mail 2b point 5); it never falls back silently.

Extraction is deterministic-first (regex over the user's exact words
for every render-critical parameter, so "no music" can never be lost
by an LLM summary) plus one LLM pass for the remaining requirement
kinds, merged with a read-back coverage check (mail 2b point 1: count
the requirements, re-read the prompt, look for anything not in the
list — numbers and negations must appear in some quote).

v79.1: "<Language> voice" ("Telugu voice", "voice in Hindi",
"Telugu lo voice") is a voice-LANGUAGE requirement that routes to the
engine's per-language edge-tts catalogue (LANGUAGE_VOICES) — it is
NOT a named voice. Only a genuinely unroutable ask (a language with
no TTS route, a named voice the engine lacks) stops upfront.
"""

import json
import re

# ------------------------------------------------------------------
# Capability list (mail 2b point 3): what the engine can actually do.
# The upfront check compares every requirement against this list.
# ------------------------------------------------------------------
MAX_SIDE = 1920
MIN_SIDE = 360
MAX_DURATION_S = 3600          # 60 minutes (long pipeline ceiling)
MAX_CHAPTERS = 30
LANGUAGES = {"en": ("english",), "te": ("telugu",), "hi": ("hindi",)}
_LANG_NAME_TO_CODE = {name: code for code, names in LANGUAGES.items()
                      for name in names}
_LANG_DISPLAY = {code: names[0].capitalize()
                 for code, names in LANGUAGES.items()}
# Per-language TTS routes (edge-tts) — mirrors doc.VOICES, the
# engine's actual synthesis catalogue (v79.1). A "<Language> voice"
# requirement resolves through this map (gender from the prompt when
# stated, DEFAULT_VOICE_GENDER otherwise, and the choice is recorded
# in cfg["voice_choice"]). doc.VOICES' ("en", "male_calm") mood
# variant is an engine default, not a prompt route, so it is absent.
LANGUAGE_VOICES = {
    "en": {"male": "en-US-AndrewMultilingualNeural",
           "female": "en-US-AvaMultilingualNeural"},
    "te": {"male": "te-IN-MohanNeural", "female": "te-IN-ShrutiNeural"},
    "hi": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural"},
}
# doc.py's own default when a plan says nothing about gender.
DEFAULT_VOICE_GENDER = "male"
# v83: house CLONE voices — real zero-shot clones (Chatterbox via
# doc.clone_tts) of consented house samples, routable as NAMED
# voices ("Tripti voice" passes the gate). Language-limited: the
# clone speaks only its sample's language(s). Asking for one over
# another narration language stops upfront with the honest
# alternative (FIX 6) — English with this voice, or a voice that
# speaks the asked language — never a silent swap, never a fake.
# v99: Telugu joins the list — the FIXED Telugu house voice
# (doc.indicf5_tts, IndicF5 from the canonical natspan refs, gated
# by the voice engine's ship bar; Ajju ear-approved 2026-11-16).
CLONE_VOICES = {"tripti": {"langs": ("en", "te"), "display": "Tripti"}}
# 2026-12-15 (Test 2/10): "Divi" Telugu is NOT a synonym for the
# Tripti/IndicF5 house voice. The ear-approved locked Divi Telugu
# route is k2-fsa OmniVoice (natspan2, speed 1.0, steps 32,
# guidance 2.0; julie-ai-voice-engine README/engine.py). Its code is
# Apache-2.0 but the pretrained weights are CC-BY-NC
# (non-commercial), so it must not be wired into Julie's normal
# paid/monetized video pipeline. The free anonymous HF Space also
# failed the recorded benchmark (68 Telugu sentences, 77m25s,
# 548/631 generation errors, 7/68 passed). A Divi/OmniVoice ask
# therefore stops UPFRONT: never Edge, never IndicF5 relabelled.
DIVI_VOICE_BLOCKER = (
    "the locked Divi Telugu voice (OmniVoice) cannot be used in "
    "Julie's normal video pipeline: OmniVoice pretrained weights "
    "are CC-BY-NC (non-commercial), and no substitute will be "
    "labelled Divi")
DIVI_VOICE_ALTERNATIVE = (
    "Telugu narration in the Tripti fixed house voice (IndicF5, "
    "a different engine -- not Divi), ordered as 'Telugu video, "
    "Tripti voice'")
DIVI_VOICE_RE = re.compile(
    r"\b(?:divi|omnivoice)(?:\s+[a-z]+){0,2}?\s*"
    r"(?:voice-?over|voice|narration|tts)\b"
    r"|\b(?:voice-?over|voice|narration)\s*"
    r"(?:(?::|=|is|in|lo)\s*)?(?:the\s+)?(?:divi|omnivoice)\b"
    r"|\bomnivoice\b")
# edge-tts voices the engine will pass through: the doc.VOICES catalogue
# plus any well-formed <lang>-<REGION>-<Name>Neural id (R-P5: a voice
# named in the prompt is a renderer parameter, never re-chosen).
VOICE_ID_RE = re.compile(r"^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$")
FONTS = {"montserrat", "anton", "noto sans telugu", "dejavu", "bebas"}
COLOURS = {
    "red": (230, 57, 70), "blue": (80, 140, 255), "green": (60, 180, 120),
    "amber": (255, 183, 3), "yellow": (250, 205, 60), "orange": (255, 140, 0),
    "white": (240, 240, 240), "black": (10, 10, 12), "pink": (255, 120, 180),
    "purple": (160, 110, 255), "teal": (40, 190, 180), "gold": (255, 190, 40),
}

SPEC_TYPES = ["duration", "language", "voice", "topic", "script",
              "scene_order", "scene_content", "text_on_screen", "colour",
              "font", "footage", "effects", "transitions", "music", "sfx",
              "captions", "speed", "aspect_ratio", "end_card", "chapters",
              "structure", "exclude", "sources"]

# Footage law (2026-12-21): ONLY an explicit "only real footage"
# order may block a job for want of a stock-footage key. Code /
# graphics / animated orders default to animated graphics and are
# never asked. The LLM extractor invented a footage requirement on
# a same-code order (backup-4 retest) and capability_check blocked
# the render — an invented or merely-mentioned footage item is not
# a footage-only order.
FOOTAGE_ONLY_RE = re.compile(
    r"\bonly\s+(?:real\s+)?footage\b"
    r"|\buse\s+only\s+(?:real\s+)?footage\b"
    r"|\breal\s+footage\s+only\b"
    r"|\bfootage\s+only\b", re.I)


def explicit_footage_only(item):
    """True only when the requirement's own quote/value carries the
    explicit only-footage wording (the user's words, not the
    extractor's paraphrase of a graphics/code order)."""
    text = f"{item.get('quote', '')} {item.get('value', '')}"
    return bool(FOOTAGE_ONLY_RE.search(text))


class SpecImpossible(Exception):
    """A prompt requirement the engine cannot do. Carries the
    requirement id + the one-line reason + the closest alternative —
    the upfront-honesty line (FIX 6 / mail 2b point 3)."""

    def __init__(self, req_id, reason, alternative=""):
        super().__init__(reason)
        self.req_id = req_id
        self.reason = reason
        self.alternative = alternative


# ------------------------------------------------------------------
# FIX 1 — deterministic extraction over the user's exact words
# ------------------------------------------------------------------
def _req(rtype, value, quote):
    return {"type": rtype, "value": value, "quote": quote.strip()}


def _sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?\n])\s+", text or "") if s.strip()]


def _parse_voice_language(value):
    """v79.1 classification: if a voice VALUE is really a voice-
    LANGUAGE ask — "Telugu", "Telugu voice", "female Telugu voice",
    "Telugu female", "voice in Hindi", "Telugu lo voice" — return
    (lang_code, gender|None). Anything else returns None: a named
    voice ("Rowan Telugu HD", "en-US-AndrewNeural") or a description
    ("a celebrity voice") is not a language, and the resolver treats
    it as a named voice (passing it through when it is a real
    edge-tts id, stopping upfront when the engine lacks it)."""
    v = " " + re.sub(r"[^a-z ]", " ", str(value).lower()) + " "
    gender = None
    for g in ("female", "male"):
        if f" {g} " in v:
            gender = g
            v = v.replace(f" {g} ", " ")
    v = re.sub(r"\b(voice|in|lo|a|an|the|" +
               "|".join(sorted(_VOICE_QUALITY)) + r")\b", " ", v)
    v = re.sub(r"\s+", " ", v).strip()
    code = _LANG_NAME_TO_CODE.get(v)
    return (code, gender) if code else None


# Words that, sitting directly before "voice", do NOT name a voice:
# "slow the voice" is an edit instruction, "Rowan Telugu HD voice"
# is a named voice whose trailing word is a quality tag (the LLM
# pass carries the full name as the value in that case).
_VOICE_STOPWORDS = {"the", "a", "an", "my", "your", "his", "her",
                    "their", "our", "this", "that", "same", "own",
                    "hd", "uhd"}
# Quality adjectives before "voice" describe the wanted voice, they
# do not name one: "female clean voice" / "clean female voice" /
# "human natural voice" is a gender/quality ask (Ajju: "female
# clean voices kavali"), never a named voice 'clean' to refuse.
_VOICE_QUALITY = {"clean", "clear", "human", "natural", "realistic",
                  "real", "good", "best", "nice", "sweet", "soft",
                  "energetic", "new", "different", "proper"}
_VOICE_STOPWORDS |= _VOICE_QUALITY

# Correction/negation around a candidate mention: "Telugu kaadhu,
# Hindi lo" / "female voice kaadhu, male voice" negates the first
# mention; "not Telugu, Hindi" negates before it; "Telugu lo,
# kaadhu Hindi lo" replaces the earlier mention with the later
# one. Picking the first/dict-order mention made a corrected
# Hindi/male order render Telugu/female.
_NEG_AFTER = re.compile(
    r"[\s,]*(?:(?:lo|voice|video)\s+){0,2}"
    r"(?:kaadhu|kadhu|kaadu|vaddu|voddu)\b")
# Wider variant for switch/style asks whose match can end before
# the negated noun ("Telugu script captions kaadhu"). NOT used
# for language: there the same words negate only the script, the
# Telugu order itself stands.
_NEG_AFTER_WIDE = re.compile(
    r"[\s,]*(?:(?:lo|voice|video|captions?|script|accent|"
    r"colour|color|chapters?|on\s+screen)\s+){0,2}"
    r"(?:kaadhu|kadhu|kaadu|vaddu|voddu)\b")
_NEG_BEFORE = re.compile(
    r"(kaadhu|kadhu|kaadu|vaddu|voddu|not|no|never)[\s:]+$")


def _live_matches(matches, low, neg_after=_NEG_AFTER):
    """Candidate matches with negated/corrected-away mentions
    removed, in text order."""
    kept = []
    _dropped_prior = False
    for m in sorted(matches, key=lambda m: m.start()):
        if neg_after.match(low[m.end():m.end() + 24]):
            _dropped_prior = True
            continue
        _b = low[max(0, m.start() - 16):m.start()]
        _neg = _NEG_BEFORE.search(_b)
        if _neg:
            if _neg.group(1) in ("not", "no", "never"):
                continue    # "not X" / "…, no X": X is negated
            _pre = _b[:_neg.start()].rstrip()
            if _pre and _pre[-1].isalnum():
                pass        # "female kaadhu male voice": the
                            # kaadhu negates the word before it,
                            # this candidate is the replacement
            elif kept:
                kept = [m]  # "X lo, kaadhu Y lo": Y replaces X
                continue
            elif _dropped_prior:
                pass        # "5 chapters, kaadhu 10 chapters":
                            # X already dropped by its kaadhu,
                            # this Y is the replacement, keep it
            else:
                continue    # "kaadhu X, Y": X itself is negated
        kept.append(m)
    return kept


def extract_deterministic(text):
    """Regex pass: every render-critical parameter that must never be
    lost — durations, sizes/aspect, negations (music/sfx/zoom/
    graphics/captions), language, voice, end card, chapters, colour,
    footage-only. Returns a list of requirement dicts (ids assigned
    later, in prompt order)."""
    text = str(text or "")
    low = text.lower()
    out = []

    def grab(rtype, value, m):
        if m:
            out.append(_req(rtype, value, m.group(0)))

    # duration: "30 seconds", "14 minutes", "1 min", "90s",
    # Romanized Telugu "10 nimishalu" / "10 nimishala" (adjective
    # form) / "pathi nimishalu" / "ardha ganta" / "30 sekandlu",
    # compound "1 hour 30 minutes" sums every component.
    _unit_s = {
        **{u: 1 for u in ("second", "seconds", "sec", "secs", "s",
                           "sekandlu", "sekandla", "sekandulu",
                           "secondlu", "secondla")},
        **{u: 60 for u in ("minute", "minutes", "min", "mins",
                            "mints", "nimishalu", "nimishaalu",
                            "nimishala", "nimishaala", "nimisham")},
        **{u: 3600 for u in ("hour", "hours", "hr", "hrs",
                              "gantalu", "gantala", "ganta")},
    }
    _word_n = {"oka": 1, "okati": 1, "rendu": 2, "moodu": 3,
               "nalugu": 4, "naalugu": 4, "aidu": 5, "aidhu": 5,
               "aaru": 6, "edu": 7, "enimidi": 8, "enimithi": 8,
               "tommidi": 9, "thommidi": 9, "pathi": 10,
               "padi": 10, "padhi": 10, "iruvai": 20,
               "muppai": 30, "ardha": 0.5,
               # Teen word durations dropped silently ("padhihenu
               # nimishalu" = 15 min -> None) while chapters
               # already parsed them; English words too
               # ("fifteen minutes" -> None).
               "padakondu": 11, "pannendu": 12, "padamoodu": 13,
               "padhimoodu": 13, "padnaalugu": 14,
               "padhinaalugu": 14, "padhihenu": 15,
               "padahaaru": 16, "padhaharu": 16, "padihedu": 17,
               "padhihedu": 17, "padhenimidi": 18,
               "panthommidi": 19,
               "one": 1, "two": 2, "three": 3, "four": 4,
               "five": 5, "six": 6, "seven": 7, "eight": 8,
               "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
               "thirteen": 13, "fourteen": 14, "fifteen": 15,
               "sixteen": 16, "seventeen": 17, "eighteen": 18,
               "nineteen": 19, "twenty": 20, "thirty": 30,
               # Tens/hundreds dropped too ("nalabai
               # nimishalu"/"forty minutes"/"nooru nimishalu"
               # -> None).
               "nalabai": 40, "yaabai": 50, "aravai": 60,
               "debbai": 70, "enabai": 80, "tombai": 90,
               "nooru": 100, "vanda": 100,
               "forty": 40, "fifty": 50, "sixty": 60,
               "seventy": 70, "eighty": 80, "ninety": 90,
               "hundred": 100}
    _units = "|".join(sorted(_unit_s, key=len, reverse=True))
    _parts, _spans = [], []
    # Half AFTER the unit dropped/misread: "ganta ardham"
    # (1.5h) -> None, "oka ganta ardham" -> 3600 (half lost),
    # "one and a half hours"/"half hour" -> None. Claim the
    # whole span first so the plain patterns cannot double it.
    # Number >1 too: "rendu gantalu ardham" read 5400 (the
    # pre-pass claimed "gantalu ardham", rendu lost) and
    # "2 hours and a half" 7200; pavu/mupavu (quarter/three-
    # quarter) forms "pavu ganta"/"ganta mupavu" -> None.
    _frac = {"ardham": 0.5, "ardha": 0.5, "half": 0.5,
             "pavu": 0.25, "quarter": 0.25, "mupavu": 0.75}
    _num = r"(?:\d+(?:\.\d+)?|%s)" % "|".join(
        k for k in _word_n if k != "ardha")
    _funit = r"(ganta|gantalu|hours?|nimishalu|nimisham|minutes?)"
    for _m in re.finditer(
            r"\b(?:(%s)\s+)?%s\s+(?:and\s+(?:a\s+)?)?"
            r"(ardham|ardha|half|pavu|mupavu|quarter)\b"
            r"|\b(%s)\s+and\s+(?:a\s+)?"
            r"(half|quarter)\s+%s\b"
            r"|\b(half|pavu|mupavu|quarter)\s+(?:an?\s+)?%s\b"
            % (_num, _funit, _num, _funit, _funit), low):
        if _m.group(2):
            _u, _f = _m.group(2), _frac[_m.group(3)]
            _base = _m.group(1)
            _n = (float(_base) if _base and _base[0].isdigit()
                  else _word_n.get(_base, 1)) + _f
        elif _m.group(4):
            _u = _m.group(6)
            _base = _m.group(4)
            _n = (float(_base) if _base[0].isdigit()
                  else _word_n[_base]) + _frac[_m.group(5)]
        else:
            _u, _n = _m.group(8), _frac[_m.group(7)]
        _spans.append((_m.start(), _m.end()))
        _parts.append((_m, _n * _unit_s[_u]))
    for _pat, _conv in (
            (r"\b(\d+(?:\.\d+)?)\s*(%s)\b" % _units, float),
            (r"\b(%s)\s+(%s)\b" % ("|".join(_word_n),
                                   _units.replace("|s|", "|")),
             _word_n.get)):
        for _m in re.finditer(_pat, low):
            if any(_m.start() < _e and _s < _m.end()
                   for _s, _e in _spans):
                continue
            _spans.append((_m.start(), _m.end()))
            _parts.append((_m, _conv(_m.group(1))
                            * _unit_s[_m.group(2)]))
    if _parts:
        _parts.sort(key=lambda _p: _p[0].start())
        # Correction, not compound: "10 nimishalu kaadhu, 5
        # nimishalu" / "not 10 minutes, 5 minutes" negates the
        # first part; "5 nimishalu, kaadhu 10 nimishalu cheyu"
        # replaces it with the later part. Summing either made a
        # 900s order out of a corrected 300s/600s one.
        _neg = r"(?:kaadhu|kadhu|kaadu|not|no)"
        _kept = []
        for _i, (_m, _v) in enumerate(_parts):
            _after = low[_m.end():_m.end() + 14]
            _before = low[max(0, _m.start() - 14):_m.start()]
            if _i + 1 < len(_parts) and (re.match(
                    r"[\s,]*" + _neg + r"\b", _after)
                    or re.search(_neg + r"[\s,]*$", _before)):
                continue
            if _kept and re.search(_neg + r"[\s,]*$", _before):
                _kept = []
            _kept.append((_m, _v))
        _parts = _kept or _parts
        _total = sum(_v for _, _v in _parts)
        _total = int(_total) if float(_total).is_integer() \
            else _total
        out.append(_req("duration", f"{_total}s",
                        " + ".join(_m.group(0)
                                   for _m, _ in _parts)))

    # exact size / aspect: 1920x1080, 16:9, landscape, 9:16,
    # portrait. Every mention is a candidate; a negated/corrected
    # mention ("16:9 kaadhu, 9:16 lo", "landscape kaadhu,
    # portrait") must not win — first-match/hardcoded 16:9 made a
    # corrected portrait order render landscape. With no
    # correction in play the historical precedence stands
    # (exact size > 16:9 > 9:16).
    _asp_cands = []
    for _m in re.finditer(
            r"\b(1920|1280|1080|720|854|640)\s*x\s*"
            r"(1920|1280|1080|720|854|640)\b", low):
        _asp_cands.append((0, f"{_m.group(1)}x{_m.group(2)}", _m))
    for _m in re.finditer(r"\b16\s*[:x]\s*9\b|\blandscape\b", low):
        _asp_cands.append((1, "16:9", _m))
    for _m in re.finditer(
            r"\b9\s*[:x]\s*16\b|\bportrait\b|\bvertical\b", low):
        _asp_cands.append((2, "9:16", _m))
    if _asp_cands:
        _asp_live = _live_matches([_m for _, _, _m in _asp_cands],
                                  low)
        _asp_by_id = {id(_m): (_p, _v)
                      for _p, _v, _m in _asp_cands}
        if _asp_live:
            if len(_asp_live) == len(_asp_cands):
                _pick_m = min(_asp_live,
                              key=lambda _m: _asp_by_id[id(_m)][0])
            else:
                _pick_m = _asp_live[0]
            grab("aspect_ratio", _asp_by_id[id(_pick_m)][1],
                 _pick_m)

    # negations -> exclude / off switches (FIX 1: "don't" items are
    # requirements too). A corrected-away switch ("no music
    # kaadhu, music undali") must not turn the switch OFF.
    def grab_live(rtype, value, pat):
        _live = _live_matches(re.finditer(pat, low), low,
                              _NEG_AFTER_WIDE)
        if _live:
            grab(rtype, value, _live[0])

    # Romanized Telugu switch-off asks count too: "music vaddu",
    # "captions pettaku", "zoom oddu" were silently dropped while
    # English "no music" worked — the user's own language lost.
    # Correction still wins via grab_live: "music vaddu kaadhu,
    # music undali" keeps music.
    # Intensifier/again words before the switch verb count too:
    # "music assalu vaddu" / "music malli pettaku" were dropped.
    _te_off = r"\s+(?:(?:emi?|assalu|malli|tappakunda)\s+)?(?:vaddu|vaddhu|vadhu|voddu|oddu|pettaku|lekunda|"
    # Telugu removal verbs too: "music teeseyyi" / "captions
    # aapeyyi" / "zoom aapu" / "music remove cheyyi" were
    # silently dropped. "teeseyyaku" (don't remove) must not
    # match: the trailing \b rejects the longer word.
    _te_off += (r"pettoddu|veyyaku|teeseyyandi|teeseyyi|"
                r"aapeyyandi|aapeyyi|aapandi|aapu|"
                r"remove\s+cheyyandi|remove\s+cheyyi|"
                r"remove\s+cheyu)\b")
    # Code-mix / explicit OFF forms too: "music off cheyyi",
    # "captions off", "turn off music", "disable zoom",
    # short "music teesey" / "captions aapey" / "sfx teesi
    # veyyi" were silently dropped while "no music" worked.
    _te_off = _te_off[:-3] + (
        r"|teesey|aapey|teesi\s+veyyandi|teesi\s+veyyi|"
        r"kanipinchakudadhu|vinipinchakudadhu|cheyyaku|aagali|"
        # "music undakudadhu" / "captions raakudadhu" / "zoom
        # choopinchaku" / "music aagipovali" were dropped too.
        r"undakudadhu|raakudadhu|undoddu|veyyoddu|"
        r"choopinchakudadhu|choopinchaku|aagipovali|"
        r"(?:off|disable)\s+cheyyandi|"
        r"(?:off|disable)\s+cheyyi|"
        # "music play cheyyaku" / "captions add cheyyaku" /
        # "zoom start cheyyaku" (don't play/add/start) dropped.
        r"(?:play|add|start|enable|on|continue)\s+cheyyaku|"
        # "music play avvakudadhu" / "music avvakudadhu" dropped.
        r"(?:play\s+)?avvakudadhu|"
        r"(?:off|disable)\s+cheyu|off)\b")
    _en_off = (r"\b(?:turn\s+off|switch\s+off|disable)\s+"
               r"(?:the\s+)?")
    # Explicit ON asks too: "music pettandi" / "captions undali" /
    # "sfx veyyi" / "turn on music" / "enable captions" were
    # silently dropped, so an earlier OFF ("no music, music
    # pettandi") wrongly stayed OFF. Last live order wins;
    # "music undali kaadhu, music vaddu" keeps OFF via grab_live
    # negation on the ON match.
    # "music malli pettu" / "music tappakunda undali" dropped,
    # so "no music, music malli pettu" wrongly stayed OFF.
    _te_on = (r"\s+(?:(?:malli|tappakunda|assalu)\s+)?(?:undali|kavali|pettandi|pettali|pettu|veyyandi|veyyi|veyyali|ravali|"
              r"kanipinchali|vinipinchali|cheyyandi|cheyyi|cheyu|"
              # "captions choopinchali" / "music start cheyyi"
              # were dropped, so "no music, music start cheyyi"
              # wrongly stayed OFF.
              r"choopinchali|choopinchandi|choopinchu|"
              # "music continue cheyyi" / "music play avvali" /
              # "captions kanipisthu undali" / "music aapaku"
              # (don't stop = ON) were dropped, so "no music,
              # music continue cheyyi" wrongly stayed OFF.
              r"(?:kanipisthu|vinipisthu|vastune|vastu)\s+undali|"
              r"aapakunda|aapakandi|aapaku|aapoddu|"
              # "music aagakudadhu" / "music aagakunda undali"
              # / "music nadusthu undali" (must not stop / keep
              # running = ON) were dropped, so "no music,
              # music aagakudadhu" wrongly stayed OFF.
              r"aagakudadhu|aagipokudadhu|"
              r"(?:aagakunda|aagipokunda)\s+"
              r"(?:undali|kanipinchali|vinipinchali)|"
              r"(?:nadusthu|nadustune)\s+undali|nadavali|"
              r"(?:add|on|enable|start|play|continue)\s+cheyyandi|"
              r"(?:add|on|enable|start|play|continue)\s+cheyyi|"
              r"play\s+avvali|"
              r"(?:add|on|enable|start|play|continue)\s+cheyu)\b")
    _en_on = (r"\b(?:turn\s+on|switch\s+on|enable|add)\s+"
              r"(?:the\s+)?")
    for pat, rtype, value, noun, on_type, on_value in (
            (r"\bno\s+music\b|" + _en_off + r"music\b|\bwithout\s+music\b|\bdon'?t\s+(?:add|use)\s+music\b|\bremove\s+(?:the\s+)?music\b|\bmusic" + _te_off, "music", "music OFF", r"music", "music", "music ON"),
            (r"\bno\s+(?:sfx|sound\s+effects)\b|" + _en_off + r"(?:sfx|sound\s+effects)\b|\bwithout\s+(?:sfx|sound\s+effects)\b|\bremove\s+(?:the\s+)?(?:sfx|sound\s+effects)\b|\b(?:sfx|sound\s+effects)" + _te_off, "sfx", "sfx OFF", r"(?:sfx|sound\s+effects)", "sfx", "sfx ON"),
            (r"\bno\s+zoom\b|" + _en_off + r"zoom\b|\bwithout\s+zoom\b|\bzoom" + _te_off, "exclude", "no zoom", r"zoom", "zoom", "zoom ON"),
            (r"\bno\s+graphics\b|" + _en_off + r"(?:graphics|animations?)\b|\bno\s+animations?\b|\b(?:graphics|animations?)" + _te_off, "exclude", "no graphics", r"(?:graphics|animations?)", "graphics", "graphics ON"),
            (r"\bno\s+captions\b|" + _en_off + r"(?:captions|subtitles)\b|\bwithout\s+captions\b|\bno\s+subtitles\b|\bremove\s+(?:the\s+)?captions\b|\b(?:captions|subtitles)" + _te_off, "captions", "captions OFF", r"(?:captions|subtitles)", "captions", "captions ON")):
        _off_live = _live_matches(re.finditer(pat, low), low,
                                  _NEG_AFTER_WIDE)
        _on_pat = _en_on + noun + r"\b|\b" + noun + _te_on
        _on_live = [m for m in _live_matches(
            re.finditer(_on_pat, low), low, _NEG_AFTER_WIDE)
            # "don't add music": the ON-looking "add music" sits
            # inside the OFF match, it is not an ON order.
            if not any(o.start() <= m.start()
                       and m.end() <= o.end()
                       for o in _off_live)]
        if _on_live and (not _off_live
                         or _on_live[-1].start()
                         > _off_live[-1].start()):
            grab(on_type, on_value, _on_live[-1])
        elif _off_live:
            grab(rtype, value, _off_live[0])

    # footage-only / only real footage (not when corrected away:
    # "only real footage kaadhu, graphics tho cheyu")
    grab_live("footage", "only real footage",
              r"\bonly\s+(?:real\s+)?footage\b|\buse\s+only\s+(?:real\s+)?footage\b|\breal\s+footage\s+only\b")

    # language: every mention is a candidate; a negated/corrected
    # mention ("Telugu kaadhu, Hindi lo") must not win. With no
    # correction in play the historical dict-order pick stands.
    _lang_cands = [(code, m) for code, names in LANGUAGES.items()
                   for m in re.finditer(
                       r"\b(" + "|".join(names) + r")\b", low)]
    _lang_live = _live_matches([m for _, m in _lang_cands], low)
    if _lang_live:
        _code_of = {id(m): code for code, m in _lang_cands}
        if len(_lang_live) == len(_lang_cands):
            _pick_m = next(m for code in LANGUAGES
                           for m in _lang_live
                           if _code_of[id(m)] == code)
        else:
            _pick_m = _lang_live[0]
        grab("language", _code_of[id(_pick_m)], _pick_m)

    # voice (v79.1 classification, in order): a named edge-tts id;
    # a voice-LANGUAGE ask ("Telugu voice", "voice in Hindi",
    # "Telugu lo voice", gender optional) — a language requirement
    # with language=<code> (+ gender when stated), NOT a named voice;
    # a bare gender ask; or any other "<word> voice" naming, kept
    # verbatim so resolve_render_config stops it upfront when the
    # engine truly lacks that voice — never silently dropped.
    def _pick(matches):
        _live = _live_matches(list(matches), low)
        return _live[0] if _live else None

    m = _pick(DIVI_VOICE_RE.finditer(low))
    if m:
        # Before "<Language> voice": "Divi Telugu voice" must not
        # lose "Divi" and silently become Edge Telugu. A negated
        # Divi ask ("Divi voice kaadhu, Telugu female voice") is a
        # correction away from Divi, not a Divi order.
        grab("voice", "divi", m)
    elif _pick(re.finditer(r"\b[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural\b", text)):
        m = _pick(re.finditer(r"\b[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural\b", text))
        grab("voice", m.group(0), m)
    else:
        lang_alt = "|".join(_LANG_NAME_TO_CODE)
        _qual = r"(?:\s+(?:" + "|".join(sorted(_VOICE_QUALITY)) + r"))*"
        _lv = []
        for _pat in (r"\b(?:(?:female|male)" + _qual + r"\s+)?(?:" + lang_alt + r")"
                     r"(?:\s+(?:female|male))?" + _qual + r"\s+voice\b",
                     r"\bvoice\s+in\s+(?:" + lang_alt + r")\b",
                     r"\b(?:" + lang_alt + r")\s+lo\s+voice\b"):
            _lv.extend(re.finditer(_pat, low))
        _lv.sort(key=lambda _m: (_m.start(), -_m.end()))
        _dedup, _end = [], -1
        for _m in _lv:
            if _m.start() >= _end:
                _dedup.append(_m)
                _end = _m.end()
        m = _pick(_dedup)
        if m:
            code, gender = _parse_voice_language(m.group(0))
            req = _req("voice", _LANG_DISPLAY[code], m.group(0))
            req["language"] = code
            if gender:
                req["gender"] = gender
            out.append(req)
        else:
            _qual = r"(?:\s+(?:" + "|".join(sorted(_VOICE_QUALITY)) + r"))*"
            m = _pick(re.finditer(r"\b(female|male|girl|boy)" + _qual + r"\s+voice\b|\bvoice\s*:\s*(female|male|girl|boy)\b|\bvoice[-\s]*over\s+gender\s*:\s*(female|male)\b", low))
            if m:
                _g = m.group(1) or m.group(2) or m.group(3)
                grab("voice", {"girl": "female", "boy": "male"}.get(_g, _g), m)
            else:
                # v172: app catalog voice names route by gender — a
                # boy name (Arjun, Rahul, ...) uses a male voice, a
                # girl name uses a female voice, never the reverse.
                m = _pick(re.finditer(r"\b(chinni|bunny|anu|meera|isha|tara|priya|lakshmi|ammamma|bamma|julie|chintu|bunty|arjun|rahul|vikram|kabir|ravi|kiran|tatayya|pedda nanna)\s+voice\b", low))
                if m:
                    _female = {"chinni", "bunny", "anu", "meera", "isha", "tara", "priya", "lakshmi", "ammamma", "bamma", "julie"}
                    grab("voice", "female" if m.group(1) in _female else "male", m)
                else:
                    # gender/language words are not named voices:
                    # a negated "female voice kaadhu" must not
                    # resurrect here as a named voice 'female'.
                    # Style/format words are not names either:
                    # "long video voice: Tejaswi" named the voice
                    # 'video', "documentary voice Tejaswi kaadhu,
                    # Bhavana voice" named it 'documentary' and
                    # swallowed the correction. The voice-first
                    # form ("voice Tejaswi", "voice: Tejaswi") is
                    # a naming too, correction-aware across both.
                    _non_name = _VOICE_STOPWORDS | {
                        "female", "male", "girl", "boy", "video",
                        "documentary", "long", "short", "style",
                        "channel", "over", "in", "lo", "undali",
                        "kaadhu", "kadhu", "kaadu", "vaddu",
                        "voddu", "kavali", "cheyu", "pettu",
                        "ivvu", "matrame", "maatrame",
                        # "voice speed 1.07" / "voice speed penchu"
                        # is a speed ask, not a voice named 'speed'
                        # to refuse upfront; same for pace/rate and
                        # speed adverbs ("voice fast ga").
                        "speed", "pace", "rate", "tempo", "pitch",
                        "volume", "fast", "slow", "faster",
                        "slower", "loud", "penchu", "tagginchu"}
                    _named = {}
                    for _pat in (r"\b([a-z]+)\s+voice\b",
                                 r"\bvoice\s*[:=]?\s+([a-z]+)\b"):
                        for _m in re.finditer(_pat, low):
                            if (_m.group(1) not in _non_name
                                    and _m.group(1)
                                    not in _LANG_NAME_TO_CODE):
                                _named[id(_m)] = (_m, _m.group(1))
                    m = _pick(_m for _m, _ in _named.values())
                    if m:
                        grab("voice", _named[id(m)][1], m)

    # chapters: "8 chapters", "8-9 chapters" — correction wins:
    # "8 chapters kaadhu, 5 chapters" is 5, not first-match 8.
    # Number WORDS count too: "aidu chapters" / "padhi chapters"
    # / "iruvai chapters" (and English "five chapters") were
    # silently dropped — only digits parsed, so a corrected
    # "5 chapters kaadhu aidu chapters" lost both mentions.
    _chap_n = {k: int(v) for k, v in _word_n.items() if v >= 1}
    _chap_n.update({
        "aidhu": 5, "naalugu": 4, "enimithi": 8, "thommidi": 9,
        "padakondu": 11, "pannendu": 12, "padamoodu": 13,
        "padnaalugu": 14, "padhihenu": 15, "padahaaru": 16,
        "padihedu": 17, "padhenimidi": 18, "panthommidi": 19,
        "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
        "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
        "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20,
        "thirty": 30})
    _chap_words = "|".join(sorted(_chap_n, key=len, reverse=True))
    _chap = {}
    for _pat in (r"\b(\d+)\s*(?:-\s*\d+\s*)?chapters?\b",
                 r"\b(%s)\s+chapters?\b" % _chap_words,
                 r"\bchapters?\s*[:=]?\s+(\d+|%s)\b" % _chap_words):
        for _m in re.finditer(_pat, low):
            if any(_m.start() < _e and _s < _m.end()
                   for _s, _e in _chap):
                continue    # "5 chapters aidu nimishalu": one ask
            _chap[(_m.start(), _m.end())] = (
                _m, str(_chap_n.get(_m.group(1),
                                    _m.group(1))))
    _live = _live_matches([_m for _m, _ in _chap.values()], low)
    if _live:
        _m = _live[0]
        grab("chapters", _chap[(_m.start(), _m.end())][1], _m)

    # voice speed: "voice speed 1.07" / "speed 1.07x" / "1.07
    # speed lo" / "1.07x" (Ajju's standing 1.07) was silently
    # dropped — and "voice speed ..." was misread as a voice
    # NAMED 'speed' and refused upfront. Correction wins:
    # "speed 1.07 kaadhu, speed 1.05" is 1.05. A bare decimal-x
    # ("1.07x") counts; integer-x ("2x zoom") does not. With no
    # number, "voice speed penchu" / "speed tagginchu" is a
    # qualitative faster/slower ask, kept, never dropped.
    _spd = {}
    for _pat, _grp in (
            (r"\b(?:voice\s+)?(?:speed|pace|rate)\s*[:=]?\s*"
             r"(\d+(?:\.\d+)?)\s*x?\b", 1),
            (r"\b(\d+(?:\.\d+)?)\s*x?\s+(?:speed|pace)\b", 1),
            (r"\b(\d+\.\d+)\s*x\b", 1)):
        for _m in re.finditer(_pat, low):
            _spd.setdefault((_m.start(), _m.end()),
                            (_m, _m.group(_grp)))
    _spd_live = _live_matches([_m for _m, _ in _spd.values()], low)
    if _spd_live:
        _m = _spd_live[0]
        grab("speed", _spd[(_m.start(), _m.end())][1], _m)
    else:
        _q = _live_matches(re.finditer(
            r"\b(?:voice\s+)?(?:speed|pace)\s+(?:konchem\s+)?"
            r"(penchu|penchandi|penchali|ekkuva|tagginchu|"
            r"tagginchandi|taggali|takkuva)\b"
            r"|\bvoice\s+(?:konchem\s+)?(fast|slow|faster|"
            r"slower)\b", low), low)
        if _q:
            _w = _q[0].group(1) or _q[0].group(2)
            grab("speed",
                 "slower" if _w.startswith(("tagg", "takkuva",
                                            "slow")) else "faster",
                 _q[0])

    # end card: "end with X" / "ending with X" — correction wins:
    # "end with logo kaadhu, end with channel name" is the name,
    # not one card reading "logo kaadhu, end with channel name".
    _live = _live_matches(re.finditer(
        r"\bend(?:ing|s)?\s+with\s+(.+?)"
        r"(?=\s+(?:kaadhu|kadhu|kaadu|vaddu|voddu)\b|[.!]|$)",
        text, re.I), low)
    if _live and len(_live[0].group(1)) <= 80:
        grab("end_card", _live[0].group(1).strip(), _live[0])

    # colour accent: "<colour> colour/color" or "in red" —
    # correction wins: "red colour kaadhu, blue colour" is blue.
    _live = _live_matches(re.finditer(
        r"\b(" + "|".join(COLOURS) + r")\s+(?:colour|color|accent)\b",
        low), low)
    if _live:
        grab("colour", f"{_live[0].group(1)} accent", _live[0])

    # captions style asks: "big white captions", "big captions"
    # (not "big captions kaadhu, small captions")
    grab_live("captions", "big white captions",
              r"\bbig\s+(?:white\s+)?captions\b|\bbig\s+white\s+captions\b")

    # caption SCRIPT ask (v79.2, Ajju's caption rule): native Indic
    # script captions ONLY when explicitly asked ("Telugu script
    # captions", "in Telugu script", "telugu lipi") — otherwise
    # Telugu/Hindi narration captions default to ROMANIZED.
    # ...and "Telugu script captions kaadhu, Romanized captions"
    # is a Romanized order, not a native-script one.
    grab_live("captions", "native script captions",
              r"\b(?:telugu|hindi|native)\s+(?:script|lipi)\b"
              r"|\bin\s+(?:telugu|hindi)\s+script\b")

    # sources ON SCREEN ask (v79.2, Ajju item 7): source/citation
    # lines are drawn into frames ONLY when explicitly asked —
    # otherwise sources live in plan/artifact metadata only.
    # "sources on screen vaddu" is the opposite ask, not this one.
    grab_live("sources", "show sources",
              r"\b(?:show|add|include|display)\s+(?:the\s+)?"
              r"(?:sources?|citations?)\b"
              r"|\bsources?\s+on\s*screen\b"
              r"|\bcite\s+(?:your\s+)?sources?\b")

    # FIX 1: the quote is the user's EXACT words — the matches above
    # ran over the lowercased text, so restore each quote's original
    # casing from the prompt itself.
    for it in out:
        m2 = re.search(re.escape(it["quote"]), text, re.I)
        if m2:
            it["quote"] = m2.group(0)
    return out


_EXTRACT_SYSTEM = (
    "You convert a user's video prompt into a requirements list. "
    "Output STRICT JSON only: a list of {\"type\": ..., \"value\": ..., "
    "\"quote\": ...}. Types: " + ", ".join(SPEC_TYPES) + ". "
    "One item per requirement: every number, size, colour, font, voice, "
    "caption rule, structure rule, scene-content ask and every "
    "\"don't / no / remove\" (type \"exclude\") becomes its own item, "
    "with the user's EXACT words in \"quote\". Do not invent "
    "requirements that are not in the prompt. Emit a \"footage\" "
    "item ONLY when the user explicitly says only real footage; "
    "code/graphics/animation orders are animated by default.")


# v79.2 (defect 3): an "exclude" whose object is a checkable switch
# (music / sfx / captions) is the SAME ask as that switch's OFF
# requirement. Before this merge, "no music" produced a music
# requirement (PASS) AND an exclude requirement (UNVERIFIED, "no
# automatic check") in the same report — one ask, two verdicts, one
# of them a shrug. The exclude folds into the typed requirement and
# the typed check governs. Excludes with their own real check (zoom,
# graphics — see compliance.requirement_verdicts) and genuinely
# uncheckable excludes stay excludes and stay UNVERIFIED.
_EXCLUDE_MERGE = (("music", "music", "music OFF"),
                  ("sound effect", "sfx", "sfx OFF"),
                  ("sfx", "sfx", "sfx OFF"),
                  ("caption", "captions", "captions OFF"),
                  ("subtitle", "captions", "captions OFF"))


def _merge_excludes(items):
    out, typed = [], {}
    for it in items:
        if it.get("type") != "exclude":
            out.append(it)
            typed.setdefault(it.get("type"), it)
            continue
        v = str(it.get("value") or "").lower()
        target = next(((t, off) for pat, t, off in _EXCLUDE_MERGE
                       if pat in v), None)
        if target is None:
            out.append(it)  # zoom / graphics / uncheckable: stays
            continue
        t, off = target
        existing = typed.get(t)
        if existing is not None:
            if "off" not in str(existing.get("value") or "").lower():
                # the negation is the user's explicit ask — it wins
                existing["value"] = off
            # else the OFF requirement already exists: the exclude
            # was a duplicate of the same ask.
        else:
            merged = {"type": t, "value": off,
                      "quote": it.get("quote", "")}
            out.append(merged)
            typed[t] = merged
    # safety net: no exact (type, value) duplicates survive the merge
    seen, deduped = set(), []
    for it in out:
        key = (it.get("type"), str(it.get("value") or "").lower())
        if key in seen:
            continue
        seen.add(key)
        deduped.append(it)
    return deduped


def extract_spec(prompt_text, chat=None):
    """FIX 1 + mail 2b point 1: prompt -> prompt_spec list with ids
    R1..Rn. Deterministic items (render-critical) are extracted from
    the user's exact words first; the LLM pass (when a chat callable
    is given) adds the rest; a read-back coverage check then verifies
    every number and negation in the prompt appears in some quote —
    uncovered fragments ride along in spec[-1] metadata via the
    returned (spec, gaps) only when called through extract_spec_full.
    This function returns just the spec list."""
    spec, _gaps = extract_spec_full(prompt_text, chat)
    return spec


def extract_spec_full(prompt_text, chat=None):
    """Returns (spec, coverage_gaps)."""
    text = str(prompt_text or "").strip()
    det = extract_deterministic(text)
    items = list(det)
    seen = {(i["type"], i["value"].lower()) for i in items}

    if chat is not None and text:
        try:
            raw = chat([{"role": "system", "content": _EXTRACT_SYSTEM},
                        {"role": "user", "content": text}])
            llm_items = json.loads(re.search(r"\[[\s\S]*\]", raw).group(0))
            for it in llm_items:
                if not isinstance(it, dict):
                    continue
                t = str(it.get("type", "")).strip().lower()
                v = str(it.get("value", "")).strip()
                q = str(it.get("quote", "")).strip()
                if t not in SPEC_TYPES or not v or not q:
                    continue
                if q not in text and q.lower() not in text.lower():
                    continue  # a quote that is not the user's words is not evidence
                if t == "footage" and not explicit_footage_only(
                        {"quote": q, "value": v}):
                    continue  # invented/mentioned footage never blocks;
                    # graphics/code orders default animated (2026-12-21)
                item = {"type": t, "value": v, "quote": q}
                if t == "voice":
                    # v79.1: an LLM "voice: Telugu" item is a voice-
                    # LANGUAGE ask, not a named voice — normalise it
                    # to the same shape the deterministic pass emits
                    # (this exact shape stopped a valid job in
                    # production before the fix), BEFORE the dedupe
                    # below so it merges with the deterministic item
                    # instead of duplicating it.
                    parsed = _parse_voice_language(v)
                    if parsed:
                        item["value"] = _LANG_DISPLAY[parsed[0]]
                        item["language"] = parsed[0]
                        if parsed[1]:
                            item["gender"] = parsed[1]
                key = (t, item["value"].lower())
                if key in seen:
                    continue
                seen.add(key)
                items.append(item)
        except Exception:
            pass  # the deterministic pass stands on its own

    # v79.2 (defect 3): fold exclude-of-a-switch items into the
    # switch's own requirement before ids are assigned.
    items = _merge_excludes(items)

    # Order by where the quote first appears in the prompt (the FIX 1
    # example is in prompt order); unknown positions go last, stable.
    low = text.lower()
    def _pos(it):
        i = low.find(it["quote"].lower()[:40])
        return i if i >= 0 else len(low) + 1
    items.sort(key=_pos)
    spec = [{"id": f"R{i + 1}", **it} for i, it in enumerate(items)]

    # Read-back coverage (mail 2b point 1): every number token and
    # every negation in the prompt must appear in some quote.
    quotes = " || ".join(i["quote"].lower() for i in spec)
    gaps = []
    for tok in set(re.findall(r"\d+(?:\.\d+)?", text)):
        if tok not in quotes:
            gaps.append(f"number {tok} not covered")
    for neg in ("no ", "don't", "dont", "never", "remove", "without"):
        if neg in low and neg.strip() not in quotes:
            # only a gap if NO exclude/off item exists at all
            if not any(i["type"] == "exclude" or "OFF" in i["value"] for i in spec):
                gaps.append(f"negation '{neg.strip()}' not covered")
    return spec, gaps


# ------------------------------------------------------------------
# FIX 2 / R-P4 / R-P5 — spec -> renderer parameters.
# ------------------------------------------------------------------
def _find(spec, rtype):
    return [r for r in spec if r.get("type") == rtype]


def spec_duration_s(spec):
    for r in _find(spec, "duration"):
        m = re.match(r"\s*(\d+(?:\.\d+)?)s\s*$", str(r["value"]))
        if m:
            return float(m.group(1))
    return None


def resolve_render_config(spec, kind="short"):
    """The render configuration for a job: every field comes from the
    prompt_spec when the spec speaks (FIX 2: the requirement wins and
    the default is switched off); Julie's defaults apply only where
    the spec is silent. kind is "short" or "long" (the caller's
    routing). Raises SpecImpossible for a stated requirement the
    engine cannot do — the caller fails the job loudly BEFORE render
    (mail 2b point 5); there is no silent fallback."""
    spec = spec or []
    cfg = {"kind": kind, "spec_ids": {}}

    # --- size / aspect (R-P4) ---
    w = h = None
    for r in _find(spec, "aspect_ratio"):
        v = str(r["value"]).lower()
        m = re.match(r"\s*(\d+)\s*x\s*(\d+)\s*$", v)
        if m:
            w, h = int(m.group(1)), int(m.group(2))
        elif v == "16:9":
            w, h = 1920, 1080
        elif v == "9:16":
            w, h = 1080, 1920
        cfg["spec_ids"]["aspect_ratio"] = r["id"]
    if w is None:
        # Defaults ONLY where the spec is silent: short = portrait
        # (R-P4), long = landscape 1920x1080 (mail 3 R9).
        w, h = (1920, 1080) if kind == "long" else (1080, 1920)
    if w > MAX_SIDE or h > MAX_SIDE or w < MIN_SIDE or h < MIN_SIDE:
        raise SpecImpossible(cfg["spec_ids"].get("aspect_ratio", ""),
                             f"size {w}x{h} is outside what the engine renders "
                             f"({MIN_SIDE}..{MAX_SIDE} px per side)",
                             "1920x1080 or 1080x1920")
    cfg["width"], cfg["height"] = w, h
    cfg["orientation"] = "portrait" if h >= w else "landscape"

    # --- duration ---
    dur = spec_duration_s(spec)
    if dur is not None:
        cfg["spec_ids"]["duration"] = _find(spec, "duration")[0]["id"]
        if dur > MAX_DURATION_S:
            raise SpecImpossible(cfg["spec_ids"]["duration"],
                                 f"duration {int(dur)}s is over the {MAX_DURATION_S}s engine ceiling",
                                 "up to 60 minutes")
    cfg["duration_s"] = dur

    # --- language + voice (R-P5: parameters, never re-chosen) ---
    lang = None
    for r in _find(spec, "language"):
        lang = str(r["value"]).lower()
        cfg["spec_ids"]["language"] = r["id"]
    cfg["lang"] = lang
    # v79.1: classify every voice requirement before deciding —
    # a named edge-tts id (passes through exactly), a voice-LANGUAGE
    # ask (routes via LANGUAGE_VOICES), a bare gender, or a genuinely
    # unknown naming (stops upfront). A language ask stated alongside
    # a named voice does not override the named voice.
    voice_id = voice_gender = None
    voice_choice = None
    named_voice = lang_voice = gender_ask = None
    clone_voice = clone_req_id = None
    for r in _find(spec, "voice"):
        v = str(r["value"]).strip()
        cfg["spec_ids"]["voice"] = r["id"]
        if VOICE_ID_RE.match(v):
            named_voice = v
            continue
        # v83: a house clone voice named in the prompt ("Tripti",
        # "Tripti voice") is a routable NAMED voice — the clone
        # route, not an unknown naming that stops upfront.
        _vn = re.sub(r"\s+voice$", "", v.strip().lower())
        if re.search(r"\b(?:divi|omnivoice)\b", v.lower()):
            raise SpecImpossible(r["id"], DIVI_VOICE_BLOCKER,
                                 DIVI_VOICE_ALTERNATIVE)
        if _vn in CLONE_VOICES:
            clone_voice, clone_req_id = _vn, r["id"]
            continue
        code = r.get("language")
        if code not in LANGUAGE_VOICES:
            code = _LANG_NAME_TO_CODE.get(str(code).lower()) if code else None
        parsed = _parse_voice_language(v)
        if parsed:
            code = code or parsed[0]
        if code:
            lang_voice = (code, r.get("gender") or (parsed[1] if parsed else None))
            continue
        if v.lower() in ("male", "female", "boy", "girl"):
            gender_ask = {"boy": "male", "girl": "female"}.get(v.lower(), v.lower())
            continue
        # Wave 4ax: genre/format words the extractor sometimes
        # files as a voice ("documentary explainer") are not a
        # voice ask — ignore them instead of stopping the job.
        if any(w in v.lower() for w in (
                "documentary", "explainer", "narration", "story",
                "video", "film", "style", "format")):
            continue
        # loop2104: task words the extractor files as a voice when
        # the order lists jobs ("script voice edit anni nuvve
        # cheyu" -> voice "script") are not a voice ask either.
        # Exact-value match only, so a real named voice that
        # merely contains one of these words still stops upfront.
        if v.lower() in ("script", "edit", "editing", "caption",
                         "captions", "music", "thumbnail",
                         "voiceover", "voice over", "voice"):
            continue
        # dec30: same class, phrase form — the LLM extractor filed
        # voice "voice-over needed" for an A-to-Z order listing
        # "Script, voice, captions, edit motham nuvve cheyu" and the
        # job died upfront (live jobs 1c104799/d953784b, brain:none
        # deterministic brief). Generic task phrases ("Julie
        # voice-over", "voice kavali", "voice-over needed") name no
        # voice; only a real name/id/language/gender ask stops here.
        if re.fullmatch(r"(?:julie\s+)?(?:voice[-\s]?over|voice)"
                        r"(?:\s+(?:needed|kavali|undali|cheyu|pettu))?",
                        v.strip().lower()):
            continue
        if v:
            raise SpecImpossible(r["id"],
                                 f"voice '{v}' is not a voice the engine has",
                                 "a named edge-tts voice (e.g. en-US-AndrewNeural), "
                                 "male or female, a voice language the engine "
                                 "speaks (English, Telugu, Hindi), or the "
                                 "Tripti house voice (English clone, "
                                 "fixed Telugu)")
    if named_voice:
        voice_id = named_voice
    elif clone_voice:
        # v83: the clone route. Language honesty (FIX 6): the clone
        # speaks only its sample's language(s) — a narration language
        # outside them (asked directly, or via a "<Language> voice"
        # requirement alongside) stops upfront with the alternative,
        # never a fake Telugu clone.
        _langs = CLONE_VOICES[clone_voice]["langs"]
        _want = lang or (lang_voice[0] if lang_voice else None)
        if _want and _want not in _langs:
            _disp = CLONE_VOICES[clone_voice]["display"]
            _wl = _LANG_DISPLAY.get(_want, _want)
            raise SpecImpossible(
                clone_req_id,
                f"voice '{_disp}' is an English clone / fixed "
                f"Telugu house voice — it cannot speak {_wl}",
                f"English or Telugu narration in the {_disp} "
                f"voice, or a {_wl} voice instead")
        voice_id = clone_voice
        if (_want or _langs[0]) == "te":
            # v99: the Telugu leg of the house voice is the FIXED
            # IndicF5 voice, not the Chatterbox clone.
            voice_choice = {"via": "clone", "voice_id": clone_voice,
                            "engine": "indicf5-fixed",
                            "note": CLONE_VOICES[clone_voice]["display"].lower()
                                    + " (fixed telugu house voice)"}
        else:
            voice_choice = {"via": "clone", "voice_id": clone_voice,
                            "engine": "chatterbox",
                            "note": CLONE_VOICES[clone_voice]["display"].lower()
                                    + " (clone of house sample)"}
        if lang is None:
            # A clone-voice ask fixes the narration language to the
            # clone's own when nothing else spoke (mirrors v79.1).
            lang = _langs[0]
            cfg["lang"] = lang
    elif lang_voice:
        code, gender = lang_voice
        use_gender = gender or gender_ask or DEFAULT_VOICE_GENDER
        voice_id = LANGUAGE_VOICES[code][use_gender]
        voice_gender = use_gender
        # Record the routing choice for the compliance artifacts
        # (R-P7: the delivery says what was actually used, and why).
        voice_choice = {"via": "language", "language": code,
                        "gender": use_gender,
                        "gender_source": "prompt" if (gender or gender_ask) else "default",
                        "voice_id": voice_id}
        if lang is None:
            # "Telugu voice" also fixes the narration language when
            # no separate language requirement spoke.
            lang = code
            cfg["lang"] = code
    elif gender_ask:
        voice_gender = gender_ask
    cfg["voice_id"], cfg["voice_gender"] = voice_id, voice_gender
    cfg["voice_choice"] = voice_choice

    # --- music / sfx / captions switches (FIX 2: a conflicting
    # default is switched off) ---
    cfg["music"] = True
    cfg["sfx"] = True
    cfg["captions"] = True
    cfg["caption_spec"] = {}
    for r in _find(spec, "music"):
        if "off" in str(r["value"]).lower():
            cfg["music"] = False
            cfg["spec_ids"]["music"] = r["id"]
    for r in _find(spec, "sfx"):
        if "off" in str(r["value"]).lower():
            cfg["sfx"] = False
            cfg["spec_ids"]["sfx"] = r["id"]
    _script_asked = False
    for r in _find(spec, "captions"):
        v = str(r["value"]).lower()
        if "off" in v:
            cfg["captions"] = False
            cfg["spec_ids"]["captions"] = r["id"]
        else:
            if "big" in v:
                cfg["caption_spec"]["size_scale"] = 1.35
            if "white" in v:
                cfg["caption_spec"]["colour"] = (240, 240, 240)
            if "script" in v or "lipi" in v:
                _script_asked = True
            cfg["spec_ids"]["captions"] = r["id"]
    # caption chunk bounds: long R7 = 4-7 words; short mail 1 = 2-4.
    cfg["caption_spec"].setdefault(
        "words", (4, 7) if kind == "long" else (2, 4))

    # --- caption script (v79.2, Ajju's standing rule, 2026-11-13):
    # "Telugu captions ivvalsina avasaram ledhu — Romanized Telugu
    # lo ichina ok, English lo kuda ok." Burned-in Telugu-script
    # captions render broken glyphs/conjuncts in the caption
    # renderer, so Telugu/Hindi narration captions default to
    # ROMANIZED transliteration of the spoken line; native script
    # ONLY on an explicit script ask (above). English narration is
    # already Latin-script.
    if _script_asked:
        cfg["caption_script"] = "native"
    elif cfg.get("lang") in ("te", "hi"):
        cfg["caption_script"] = "roman"
    else:
        cfg["caption_script"] = "latin"
    cfg["caption_script_explicit"] = _script_asked

    # --- sources on screen (v79.2, Ajju item 7): the renderer NEVER
    # draws a source/citation line into a frame unless the prompt
    # explicitly asked for sources; sources otherwise live in plan
    # + artifact metadata only.
    cfg["show_sources"] = False
    for r in _find(spec, "sources"):
        cfg["show_sources"] = True
        cfg["spec_ids"]["sources"] = r["id"]

    # --- excludes (no zoom / no graphics ...) ---
    excludes = set()
    for r in _find(spec, "exclude"):
        v = str(r["value"]).lower()
        if "zoom" in v:
            excludes.add("zoom")
        if "graphic" in v or "animation" in v:
            excludes.add("graphics")
        cfg["spec_ids"].setdefault("exclude", r["id"])
    cfg["excludes"] = sorted(excludes)
    cfg["no_graphics"] = "graphics" in excludes or any(
        "only real footage" in str(r["value"]).lower()
        for r in _find(spec, "footage"))
    cfg["footage_only"] = cfg["no_graphics"]

    # --- colour accent ---
    cfg["accent"] = None
    for r in _find(spec, "colour"):
        v = str(r["value"]).lower()
        for name, rgb in COLOURS.items():
            if name in v:
                cfg["accent"] = list(rgb)
                cfg["spec_ids"]["colour"] = r["id"]
                break

    # --- font ---
    cfg["font"] = None
    for r in _find(spec, "font"):
        v = str(r["value"]).lower().strip()
        if v not in FONTS:
            raise SpecImpossible(r["id"], f"font '{v}' is not installed in the engine",
                                 "Montserrat, Anton, Bebas or Noto Sans Telugu")
        cfg["font"] = v
        cfg["spec_ids"]["font"] = r["id"]

    # --- chapters ---
    cfg["chapters"] = None
    for r in _find(spec, "chapters"):
        m = re.search(r"\d+", str(r["value"]))
        if m:
            n = int(m.group(0))
            if n > MAX_CHAPTERS:
                raise SpecImpossible(r["id"], f"{n} chapters is over the {MAX_CHAPTERS}-chapter ceiling",
                                     f"up to {MAX_CHAPTERS} chapters")
            cfg["chapters"] = n
            cfg["spec_ids"]["chapters"] = r["id"]

    # --- voice speed ("speed 1.07x" / "voice speed penchu") ---
    cfg["speed"] = None
    cfg["speed_direction"] = None
    for r in _find(spec, "speed"):
        v = str(r["value"]).strip().lower()
        cfg["spec_ids"]["speed"] = r["id"]
        if v in ("faster", "slower"):
            cfg["speed_direction"] = v
            continue
        m = re.match(r"(\d+(?:\.\d+)?)x?$", v)
        if m:
            f = float(m.group(1))
            if not 0.5 <= f <= 2.0:
                raise SpecImpossible(
                    r["id"],
                    f"voice speed {f}x is outside what the engine "
                    f"renders (0.5x..2.0x)",
                    "a speed between 0.5x and 2.0x, e.g. 1.07x")
            cfg["speed"] = f

    # --- end card ---
    cfg["end_card"] = None
    for r in _find(spec, "end_card"):
        cfg["end_card"] = str(r["value"])
        cfg["spec_ids"]["end_card"] = r["id"]

    return cfg


# ------------------------------------------------------------------
# Mail 2b point 3 — the upfront capability check.
# ------------------------------------------------------------------
def capability_check(spec, kind="short", footage_available=True):
    """Compare every requirement against the capability list BEFORE
    render. Returns a list of problems: [{id, reason, alternative}].
    An empty list means every requirement can be attempted. Config
    resolution failures are problems too (never a silent fallback)."""
    problems = []
    try:
        resolve_render_config(spec, kind)
    except SpecImpossible as e:
        problems.append({"id": e.req_id, "reason": e.reason,
                         "alternative": e.alternative})
    for r in spec or []:
        # Only an EXPLICIT only-real-footage order blocks (2026-12-21);
        # any other footage item defaults to animated graphics.
        if r.get("type") == "footage" and not footage_available \
                and explicit_footage_only(r):
            problems.append({
                "id": r["id"],
                "reason": "real footage needs a stock-footage key (Pexels/Pixabay) "
                          "and none is available to the engine right now",
                "alternative": "an animated-graphics video, or footage once a key is set up"})
    return problems


def upfront_line(problems):
    """FIX 6 / mail 2b point 3: the one-line upfront message."""
    if not problems:
        return ""
    p = problems[0]
    line = f"I can do everything except {p['reason']}."
    if p.get("alternative"):
        line += f" I can do {p['alternative']} instead. Shall I go ahead?"
    return line
