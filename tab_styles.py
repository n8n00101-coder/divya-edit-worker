"""Tab editing styles — 10 selectable film styles + frame QC
(2026-12-06, Tab's spec forwarded by Ajju; 5 more styles
2026-12-07 from Tab's Dec 6 reply).

Styles (film-level, selectable per job):
- documentary: full-bleed real footage, clear brightness, light
  vignette only, slow zoom/pan, subtle evidence/headline cards,
  filmic grade.
- motion_graphics: clean animated stat charts/counters (red =
  danger/risk, green = positive), topic-accurate icons only,
  ease-out slide/scale.
- kinetic_typography: bold animated keywords timed to speech
  beats, clean high-contrast layouts.
- hybrid (default Shorts/Reels): alternate B-roll scenes with
  motion-graphic cards every 2.5-4s so nothing feels static.
- detective_board: footage-free evidence board — pinned case
  cards joined by red string, case-file labels, magnifier
  focus on the key clue (code-drawn only).
- map_zoom: footage-free zooming map — drawn map grid and
  route line, location pins, distance labels (code-drawn only).
- line_draw_sketch: footage-free hand-drawn line sketch —
  thin black line drawings animating in on plain paper, sketch
  annotations (code-drawn only).
- split_screen_vs: footage-free split-screen comparison —
  two contrasting sides with a VS divider, contrasting stats
  per side; needs a real contrast in the script (code-drawn
  only).
- search_headline: footage-free search bar + scrolling
  headlines — typed query bar, headline ticker, result cards
  (code-drawn only).
- map_story: footage-free Vox-style old-paper collage map
  story — one engraved paper map, flying camera between real
  places, yellow region paint, ransom-note big number, paper
  title cards, marker notes (code-drawn only, 1920x1080).
  Renderer: map_story.py (Julie's own engine).

Shared Tab rules live in hark_gates.tab_checks; this module owns
the style templates, the plan builder, and the rendered-frame
QC (12-16 frames: zero blank, zero black segments, clear
variety) that must pass before any delivery.
"""
import json
import os
import re
import subprocess

STYLES = {
    "documentary": {
        "label": "Documentary",
        "bg": "footage",
        "card_alpha": 120,
        "grade": "filmic",
        "vignette": "light",
        "brightness": "clear",
        "zoom": "slow",
        "beat_max_s": 3.5,
        "scene_mode": "footage_card",
    },
    "motion_graphics": {
        "label": "Motion Graphics Explainer",
        "bg": "code",
        "card_alpha": 215,
        "grade": "clean",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "none",
        "beat_max_s": 3.5,
        "scene_mode": "card",
    },
    "kinetic_typography": {
        "label": "Kinetic Typography",
        "bg": "code",
        "card_alpha": 0,
        "grade": "clean",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "none",
        "beat_max_s": 3.5,
        "scene_mode": "kinetic",
    },
    "hybrid": {
        "label": "Hybrid",
        "bg": "code_or_footage",
        "card_alpha": 200,
        "grade": "clean",
        "vignette": "light",
        "brightness": "clear",
        "zoom": "slow",
        "beat_max_s": 3.5,
        "scene_mode": "alternate",
    },
    # Footage-free Tab styles (Tab's Dec 6 reply): code-drawn
    # only — bg is always "code", never footage. The renderer
    # is creative_brain.render_footage_free_frame.
    "detective_board": {
        "label": "Detective Board",
        "bg": "code",
        "card_alpha": 220,
        "grade": "clean",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "none",
        "beat_max_s": 3.5,
        "scene_mode": "board",
    },
    "map_zoom": {
        "label": "Map Zoom",
        "bg": "code",
        "card_alpha": 200,
        "grade": "clean",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "none",
        "beat_max_s": 3.5,
        "scene_mode": "map",
    },
    "line_draw_sketch": {
        "label": "Line-Draw Sketch",
        "bg": "code",
        "card_alpha": 0,
        "grade": "clean",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "none",
        "beat_max_s": 3.5,
        "scene_mode": "sketch",
    },
    "split_screen_vs": {
        "label": "Split-Screen VS",
        "bg": "code",
        "card_alpha": 200,
        "grade": "clean",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "none",
        "beat_max_s": 3.5,
        "scene_mode": "vs",
    },
    "search_headline": {
        "label": "Search-Bar / Headline Scroll",
        "bg": "code",
        "card_alpha": 210,
        "grade": "clean",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "none",
        "beat_max_s": 3.5,
        "scene_mode": "search",
    },
    "map_story": {
        "label": "Map Story (paper collage)",
        "bg": "code",
        "card_alpha": 230,
        "grade": "paper",
        "vignette": "none",
        "brightness": "clear",
        "zoom": "flying",
        "beat_max_s": 3.5,
        "scene_mode": "map_story",
    },
}
ALIASES = {
    "doc": "documentary", "documentary": "documentary",
    "motion": "motion_graphics", "motion_graphics": "motion_graphics",
    "motion graphics": "motion_graphics",
    "explainer": "motion_graphics",
    "kinetic": "kinetic_typography",
    "kinetic_typography": "kinetic_typography",
    "kinetic typography": "kinetic_typography",
    "typography": "kinetic_typography",
    "hybrid": "hybrid", "shorts": "hybrid", "reels": "hybrid",
    "detective": "detective_board",
    "detective_board": "detective_board",
    "detective board": "detective_board",
    "case file": "detective_board",
    "evidence board": "detective_board",
    "map": "map_zoom", "map_zoom": "map_zoom",
    "map zoom": "map_zoom", "map route": "map_zoom",
    "sketch": "line_draw_sketch",
    "line_draw_sketch": "line_draw_sketch",
    "line-draw sketch": "line_draw_sketch",
    "line draw sketch": "line_draw_sketch",
    "hand-drawn sketch": "line_draw_sketch",
    "vs": "split_screen_vs",
    "split_screen_vs": "split_screen_vs",
    "split-screen vs": "split_screen_vs",
    "split screen vs": "split_screen_vs",
    "split screen": "split_screen_vs",
    "search": "search_headline",
    "search_headline": "search_headline",
    "search bar": "search_headline",
    "search-bar": "search_headline",
    "headline scroll": "search_headline",
    "headlines": "search_headline",
    "map_story": "map_story", "map story": "map_story",
    "map-story": "map_story", "vox map": "map_story",
    "collage map": "map_story", "paper map": "map_story",
}
# Tab layout: captions end at/above the bottom-20% UI boundary
# (y1 <= 0.80), card shrinks so captions never overlap it.
TAB_ZONES = {
    "title": (0.04, 0.045, 0.96, 0.160),
    "card": (0.049, 0.205, 0.949, 0.700),
    "captions": (0.04, 0.720, 0.96, 0.790),
    "footer": (0.20, 0.165, 0.80, 0.195),
}
CAPTION_SAFE_BOTTOM = 0.80
# 16:9 long layout: no phone UI eats the bottom, so captions sit
# in a real lower-third below the card, title is one line.
TAB_ZONES_LANDSCAPE = {
    "title": (0.04, 0.020, 0.96, 0.100),
    "card": (0.090, 0.155, 0.910, 0.820),
    "captions": (0.04, 0.845, 0.96, 0.940),
    "footer": (0.38, 0.108, 0.62, 0.145),
}
CAPTION_MAX_WORDS = 6
BEAT_MAX_S = 3.5
HYBRID_MIN_S, HYBRID_MAX_S = 2.5, 4.0
HOOK_MAX_S = 2.0


def normalize_style(name):
    key = str(name or "hybrid").strip().lower()
    return ALIASES.get(key, "hybrid")


def format_number(value):
    """Render a number exactly as spoken: thousands separators
    preserved ('12,000'), never split or zero-defaulted."""
    try:
        v = float(value)
    except (TypeError, ValueError):
        return str(value)
    if v == int(v):
        return f"{int(v):,}"
    return f"{v:,}"


def _overlay_text(kind, data):
    data = data or {}
    parts = []
    if kind == "counter":
        parts.append(format_number(data.get("value", 0))
                     + str(data.get("suffix", "")))
    elif kind in ("ring", "trend"):
        parts.append(format_number(data.get("pct", 0)) + "%")
    elif kind == "year":
        parts.append(str(data.get("year", "")))
    for key in ("keyword", "text", "label", "line", "a", "b"):
        if data.get(key):
            parts.append(str(data[key]))
    return " ".join(parts).strip()


def _style_kind(style, sentence, idx, used):
    """Pick a truthful beat kind/data for the style. Content
    rules (hark_produce._kind_data) decide first; the style
    only remaps presentation, never invents content."""
    import hark_produce as hp
    kind, data = hp._kind_data(sentence, idx, used)
    if style == "kinetic_typography":
        if kind in ("counter", "ring", "trend", "year"):
            return kind, data
        _k, d = hp._statement_data(sentence)
        return "kinetic_text", d
    if style == "documentary":
        if kind in ("ring", "trend"):
            return "counter", {"value": data.get("pct", 0),
                               "suffix": "%",
                               "label": data.get("label", ""),
                               "icon": data.get("icon", "doc"),
                               "color": data.get("color", "")}
        return kind, data
    return kind, data


def build_tab_plan(style, title_lines, sentences, duration_s,
                   sources=None, bg_clips=None, width=1080,
                   height=1920):
    """Build a Tab-style plan (render beats + gate scenes)."""
    import hark_produce as hp
    style = normalize_style(style)
    spec = STYLES[style]
    sentences = [str(s).strip() for s in (sentences or [])
                 if str(s).strip()]
    sources = list(sources or [])
    bg_clips = list(bg_clips or [])
    duration_s = float(duration_s or 0)
    n = max(1, len(sentences))
    per = duration_s / n if duration_s else 3.0
    beats, scenes, used = [], [], []
    _prev_icon = None
    _zones = TAB_ZONES_LANDSCAPE if int(width) > int(height) else TAB_ZONES
    t = 0.0
    for i, s in enumerate(sentences):
        kind, data = _style_kind(style, s, i, used)
        used.append(kind)
        # Dec 15 defect: the same icon beat after beat. Question
        # beats declare their icon too, and no icon repeats on
        # consecutive beats (generic alternates only).
        if kind == "question":
            data.setdefault("icon", "sad")
        if data.get("icon") and data["icon"] == _prev_icon:
            data["icon"] = next(
                x for x in ("people", "doc", "person", "star")
                if x != _prev_icon)
        if data.get("icon"):
            _prev_icon = data["icon"]
        dur = per
        # Pacing: a beat longer than the Tab max declares
        # internal visual changes at <=3.5s spacing.
        changes = []
        if dur > BEAT_MAX_S:
            ct = BEAT_MAX_S
            while ct < dur:
                changes.append(round(t + ct, 3))
                ct += BEAT_MAX_S
        mode = spec["scene_mode"]
        if mode == "alternate":
            mode = "card" if i % 2 == 0 else "scene"
        beat = {
            "pill": hp._pill(s), "kind": kind, "data": data,
            "source": sources[i] if i < len(sources) else "",
            "start": round(t, 3), "end": round(t + dur, 3),
            "anchor": round(t, 3), "sentence": i,
            "scene_mode": mode,
            "change_times": changes,
        }
        beats.append(beat)
        scenes.append({
            "kind": "graphic", "graphic": kind, "data": data,
            "vo": s, "overlay": _overlay_text(kind, data),
            "duration": round(dur, 3),
            "start": round(t, 3), "end": round(t + dur, 3),
            "source": beat["source"],
            "change_times": changes,
            "scene_mode": mode,
            "clip": (bg_clips[i] if i < len(bg_clips)
                     else None),
        })
        t += dur
    words = sum(len(s.split()) for s in sentences)
    return {
        "style": style,
        "tab_style": style,
        "require_tab": True,
        "title_lines": list(title_lines or []),
        "full_title": " ".join(title_lines or []),
        "top_title": {"lines": list(title_lines or []),
                      "persistent": True},
        "duration_s": duration_s,
        "beats": beats,
        "scenes": scenes,
        "zones": {k: list(v) for k, v in _zones.items()},
        "layout": {"profile": "tab",
                   "zones": {k: list(v)
                             for k, v in _zones.items()},
                   "subjects": []},
        "caption_fontsize": 62,
        "caption_emphasis": True,
        "caption_zone": list(_zones["captions"]),
        "caption_max_words": CAPTION_MAX_WORDS,
        "karaoke_highlight": True,
        "footer": "WHO TAUGHT US",
        "narration_wpm": round(words / duration_s * 60, 1)
        if duration_s else 0.0,
        "bg_type": ("footage" if any(bg_clips) else "code"),
        "bg_clips": [c for c in bg_clips if c],
        "width": int(width), "height": int(height),
        "card_alpha": spec["card_alpha"],
        "grade": spec["grade"],
        "vignette": spec["vignette"],
        "transitions": ["cut", "zoom", "dissolve"],
        "edit_moves": {"cuts": len(beats),
                       "punch_ins": max(1, len(beats) // 2),
                       "sfx": len(beats)},
        "music_ducked": True,
        "sfx_per_beat": True,
        "hook": sentences[0] if sentences else "",
    }


def _probe_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration", "-of", "json", path],
        capture_output=True, text=True, timeout=60)
    return float(json.loads(out.stdout)["format"]["duration"])


def frame_qc(video_path, frames=14, out_dir=None, expected_size=None):
    """Tab delivery check over rendered frames: extract 12-16
    frames, fail on blank frames, black segments, or missing
    visual variety. Returns checks + frame paths + contact
    sheet path. Text/number correctness is judged on the
    contact sheet by the reviewer; this gate proves the
    measurable half (blank/variety/black)."""
    frames = max(12, min(16, int(frames)))
    checks = []

    def chk(rule, ok, detail):
        checks.append({"rule": rule,
                       "status": "PASS" if ok else "FAIL",
                       "detail": detail, "scene": None})

    if not video_path or not os.path.isfile(video_path):
        chk("TAB-FRAME-QC", False, "video file missing")
        return {"checks": checks, "frames": [],
                "contact_sheet": None}
    dur = _probe_duration(video_path)
    _pr = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height", "-of", "json",
         video_path], capture_output=True, text=True, timeout=60)
    _st = (json.loads(_pr.stdout).get("streams") or [{}])[0]
    _vw, _vh = int(_st.get("width") or 0), int(_st.get("height") or 0)
    if expected_size:
        chk("TAB-FRAME-SIZE",
            (_vw, _vh) == tuple(int(x) for x in expected_size),
            f"rendered {_vw}x{_vh}, expected "
            f"{int(expected_size[0])}x{int(expected_size[1])}")
    # Distinct suffix: _bg_motion already uses ".frames" for
    # its 108x192 strips; sharing the dir mixed frame sizes
    # and crashed the variety diff (tab run 2, step 13).
    out_dir = out_dir or (video_path + ".tabframes")
    os.makedirs(out_dir, exist_ok=True)
    fps = frames / max(dur, 0.1)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", video_path,
         "-vf", f"fps={fps:.4f},scale=" + ("640:360" if _vw > _vh else "360:640"),
         "-frames:v", str(frames),
         os.path.join(out_dir, "f%02d.png")],
        check=True, timeout=180)
    paths = sorted(os.path.join(out_dir, f)
                   for f in os.listdir(out_dir)
                   if f.endswith(".png"))
    # Black segments anywhere in the film fail.
    bd = subprocess.run(
        ["ffmpeg", "-i", video_path, "-vf",
         "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null",
         "-"], capture_output=True, text=True, timeout=300)
    black = re.findall(r"black_start:([\d.]+) black_end:([\d.]+)",
                       bd.stderr or "")
    chk("TAB-FRAME-BLACK", not black,
        f"black segments: {black or 'none'}")
    from PIL import Image
    import numpy as np
    arrs = [np.asarray(Image.open(p).convert("L"), dtype=float)
            for p in paths]
    blanks = [i for i, a in enumerate(arrs)
              if a.std() < 8.0]
    chk("TAB-FRAME-BLANK", not blanks,
        f"blank frames at {blanks or 'none'} "
        f"(std<8 counts as empty)")
    diffs = [float(np.abs(arrs[i + 1] - arrs[i]).mean())
             for i in range(len(arrs) - 1)]
    varied = (sum(1 for d in diffs if d > 2.0)
              / max(1, len(diffs)))
    chk("TAB-FRAME-VARIETY", varied >= 0.7,
        f"{varied:.0%} of frame steps change visibly "
        f"(floor 70%)")
    # Contact sheet for the human/frame inspection step.
    sheet = None
    if paths:
        cols = 4
        rows = (len(paths) + cols - 1) // cols
        im0 = Image.open(paths[0])
        w, h = im0.size
        sheet_im = Image.new("RGB", (cols * w, rows * h),
                             (20, 20, 20))
        for i, p in enumerate(paths):
            sheet_im.paste(Image.open(p),
                           ((i % cols) * w, (i // cols) * h))
        sheet = os.path.join(out_dir, "contact_sheet.jpg")
        sheet_im.save(sheet, quality=88)
    return {"checks": checks, "frames": paths,
            "contact_sheet": sheet, "duration_s": dur}


def register_tab_tools(reg, root):
    import workspace_tools

    def _plan(args):
        plan = build_tab_plan(
            args.get("style") or "hybrid",
            args.get("title_lines") or [],
            args.get("sentences") or [],
            args.get("duration_s") or 0,
            sources=args.get("sources") or [],
            bg_clips=args.get("bg_clips") or [])
        return True, {"plan": plan}

    def _qc(args):
        video = workspace_tools._confined(
            os.path.realpath(root), args.get("video"))
        if not video or not os.path.isfile(video):
            return False, {"error": "video missing or outside "
                                    "workspace"}
        result = frame_qc(video,
                          frames=args.get("frames") or 14)
        fails = [c for c in result["checks"]
                 if c["status"] == "FAIL"]
        result["delivery_allowed"] = not fails
        return True, result

    reg.register(
        "tab_style_plan",
        "Build a Tab-style edit plan in one of 10 selectable "
        "styles (documentary, motion_graphics, "
        "kinetic_typography, hybrid default, detective_board, "
        "map_zoom, line_draw_sketch, split_screen_vs, "
        "search_headline, map_story — the last six are "
        "footage-free, "
        "code-drawn only): beats + gate scenes with Tab "
        "pacing/caption-safe-zone rules. Read-only.",
        {"style": {"type": "string", "required": False,
                   "desc": "documentary|motion_graphics|"
                           "kinetic_typography|hybrid|"
                           "detective_board|map_zoom|"
                           "line_draw_sketch|split_screen_vs|"
                           "search_headline"},
         "title_lines": {"type": "array", "required": True,
                         "desc": "title lines"},
         "sentences": {"type": "array", "required": True,
                       "desc": "narration sentences"},
         "duration_s": {"type": "number", "required": True,
                        "desc": "film duration seconds"},
         "sources": {"type": "array", "required": False,
                     "desc": "source microtext per sentence"},
         "bg_clips": {"type": "array", "required": False,
                      "desc": "background clips (documentary/"
                              "hybrid)"}},
        _plan, mutating=False, needs_allow=False, timeout=30)
    reg.register(
        "tab_frame_qc",
        "Tab delivery frame check: extract 12-16 frames from "
        "the final MP4 and fail on blank frames, black "
        "segments, or missing visual variety; returns the "
        "contact sheet for text/number inspection. Writes "
        "frames inside the job workspace.",
        {"video": {"type": "string", "required": True,
                   "desc": "final mp4 path in workspace"},
         "frames": {"type": "number", "required": False,
                    "desc": "frame count 12-16"}},
        _qc, mutating=True, needs_allow=False, timeout=600)
    return reg
