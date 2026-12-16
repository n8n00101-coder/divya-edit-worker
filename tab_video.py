"""Tab style in the NORMAL video path (2026-12-15).

Before this, Tab lived only in agent tools (tab_styles plan,
hark_gates.tab_checks, creative_brain frames): a normal chat
video order naming a Tab style rendered the ordinary doc.py
short, style words riding only as prompt text.

Wired here, honestly scoped: the code-drawn card family
(motion_graphics, kinetic_typography) renders for real from
tab_styles.build_tab_plan beats through hark_render.render_film
in Tab zones (title / card / caption safe zone / footer), with
the normal path's own plan, TTS voice and word timings, ducked
music + per-beat SFX from the renderer, then hark_gates.
tab_checks (real measured loudness) AND tab_styles.frame_qc on
the finished MP4. Any gate FAIL raises: no delivery dressed as
a Tab film. Documentary/hybrid (PR #291) render over real
per-scene footage frames from doc._attach_broll and fail
honestly below their footage floors (documentary 70% of
runtime, hybrid every scene beat) counting only frames
verified real on disk. The remaining Tab styles
(detective_board/map_zoom/line_draw_sketch/split_screen_vs/
search_headline frames exist in creative_brain but have no
caption-safe film renderer yet) fail honestly by name instead
of silently rendering a normal short. map_story (2026-12-16,
Ajju order after the Bruce Map Story Kit test) renders for
real through Julie's own map_story.py engine: one engraved
paper map, flying camera between real places named in the
script, yellow paint, ransom-note big number, paper cards.
"""
import json
import os
import re

SUPPORTED = ("motion_graphics", "kinetic_typography",
             "documentary", "hybrid", "map_story")
FOOTAGE_STYLES = ("documentary", "hybrid")

# Explicit style names only. Underscore ids are unambiguous on
# their own; spaced names need the word "tab" or "style" nearby
# so an ordinary topic ("detective board game") never hijacks
# the normal path.
_NAMES = [
    ("motion_graphics", ("motion_graphics", "motion graphics")),
    ("kinetic_typography",
     ("kinetic_typography", "kinetic typography")),
    ("detective_board", ("detective_board", "detective board")),
    ("map_story", ("map_story", "map story", "map-story",
                   "vox map", "collage map", "paper map")),
    ("map_zoom", ("map_zoom", "map zoom")),
    ("line_draw_sketch",
     ("line_draw_sketch", "line draw sketch", "line-draw sketch")),
    ("split_screen_vs",
     ("split_screen_vs", "split screen vs", "split-screen vs")),
    ("search_headline",
     ("search_headline", "search headline", "headline scroll")),
    ("documentary", ("documentary",)),
    ("hybrid", ("hybrid",)),
]


def detect_tab_style(text):
    """Tab style the user/brief EXPLICITLY requested, or None.

    A TAB_STYLE: marker (stamped by the runner from the user's
    exact words) wins. Chat context appended to a brief is never
    an instruction, so it is cut before matching."""
    t = str(text or "")
    # Marker first: the runner stamps it AFTER the brief's chat
    # context; the context cut below would eat it.
    m = re.search(r"TAB_STYLE:\s*([a-z_]+)", t)
    if m:
        import tab_styles
        return tab_styles.normalize_style(m.group(1)) \
            if m.group(1) in tab_styles.STYLES else None
    t = t.split("Chat context ONLY")[0]
    low = " " + re.sub(r"\s+", " ", t.lower()) + " "
    has_tab = bool(re.search(r"\btab\b", low))
    for style, names in _NAMES:
        for name in names:
            if name not in low:
                continue
            if "_" in name:
                return style
            if has_tab or re.search(
                    re.escape(name) + r"\s+style\b", low):
                return style
    # "Tab style" with no named style = Tab's explainer default
    # for the code family, never a guess at footage styles.
    if re.search(r"\btab\s+(?:editing\s+)?style\b", low):
        return "motion_graphics"
    return None


def script_rules(style):
    """Brief lines so the normal planner writes a script the Tab
    gates can honestly pass (they still judge the real result)."""
    if style == "map_story":
        return (
            "\nTAB_STYLE: map_story\n"
            "MAP STORY SCRIPT RULES (the paper-map renderer and "
            "gates enforce these): this is a story that MOVES "
            "across a real map (a purchase, war, voyage, border, "
            "how a place was made). Scene 1 is a sharp hook "
            "QUESTION naming the featured place (Why/How/What), "
            "never 'Did you know'. EVERY scene line names at "
            "least one real place by its common English name "
            "(city or country, e.g. Goa, Panaji, Portugal, "
            "India) so the camera can fly there — a scene with "
            "no place cannot render honestly. One idea per "
            "scene, short lines, 7-10 scenes. Every year and "
            "number is written in digits exactly as it should "
            "appear on screen (1961, 451, 36 — never spelled "
            "out, never a bare 0). Include ONE surprising true "
            "big number in digits in its own scene (the ransom-"
            "note reveal). Facts must be true and checkable; "
            "hedge anything disputed. No stock footage queries "
            "needed — visuals are the code-drawn paper map. "
            "Title: short, spaced words, hides the ending.")
    return (
        f"\nTAB_STYLE: {style}\n"
        "TAB STYLE SCRIPT RULES (the renderer and gates enforce "
        "these): scene 1 voice line is a sharp hook QUESTION "
        "in the video's own language (Why/How/What in English), "
        "never 'Did you know' — "
        "EXCEPT a later long chapter or extension, which "
        "continues the story with no new hook. "
        "Every number spoken is written in digits exactly as it "
        "should appear on screen, with comma grouping (12,000 "
        "not 12000, never a bare 0 stat). One idea per scene, "
        "short lines. "
        + ("REAL FOOTAGE style: every scene carries 2 concrete "
           "stock-footage queries that SHOW its own line (people, "
           "places, actions a library tags), plus an evidence/stat "
           "card idea; no off-topic graphics. "
           if style in FOOTAGE_STYLES else
           "Visuals are code-drawn stat cards / kinetic keywords "
           "about the line itself — no stock footage, no "
           "off-topic graphics. ")
        + "Every scene line "
        "names the topic in its own key words. Title: short, spaced "
        "words that fit two lines.")


def _real_footage(info):
    """A broll entry counts only if its frames are really on
    disk and readable: dir + frame count + first/mid frame
    files that decode and are not near-black/uniform. A
    truthy dict with a missing dir rendered as a dark void
    with sparks while coverage counted it as footage."""
    try:
        if not isinstance(info, dict):
            return False
        d = info.get("dir")
        n = int(info.get("frames") or 0)
        if not d or n <= 0 or not os.path.isdir(d):
            return False
        from PIL import Image
        import numpy as np
        for idx in {1, max(1, n // 2)}:
            fp = os.path.join(d, f"f{idx:05d}.jpg")
            if not os.path.isfile(fp) or os.path.getsize(fp) < 500:
                return False
            a = np.asarray(Image.open(fp).convert("L")
                           .resize((64, 36)), dtype=float)
            if a.mean() < 12.0 or a.std() < 4.0:
                return False
        return True
    except Exception:
        return False


def _retime(plan, starts, total):
    """build_tab_plan spreads sentences evenly; the film runs on
    real TTS timing. Beat/scene i starts at its voice start
    (beat 0 at 0 so the hook is on screen from frame 1), ends
    where the next begins, last ends at total. Internal visual
    changes (count-up, word reveal, chips, progress — all
    continuous in the renderer) are declared at <=3.5s spacing
    for long beats, same rule build_tab_plan uses."""
    n = len(plan["beats"])
    bounds = [0.0] + [float(starts[i]) for i in range(1, n)] \
        + [float(total)]
    for i in range(n):
        s0, e0 = bounds[i], bounds[i + 1]
        changes = []
        ct = s0 + 3.0  # 3.0 spacing: a 3.51s beat still gets one
        while ct < e0 - 0.05:
            changes.append(round(ct, 3))
            ct += 3.0
        for rec in (plan["beats"][i], plan["scenes"][i]):
            rec["start"] = round(s0, 3)
            rec["end"] = round(e0, 3)
            rec["change_times"] = changes
        plan["beats"][i]["anchor"] = round(
            float(starts[i]) if i < len(starts) else s0, 3)
        plan["scenes"][i]["duration"] = round(e0 - s0, 3)
    plan["duration_s"] = float(total)
    return plan


def render_tab_video(p, wd, starts, total, brief, style, cfg=None):
    """Render + gate a Tab film from the normal path's plan and
    mixed voice.wav. Returns the MP4 path; raises RuntimeError
    on any Tab gate / frame QC fail (honest fail, no delivery).
    Records plan/checks on p and tab_qc.json in the workdir."""
    if style not in SUPPORTED:
        raise RuntimeError(
            f"TAB STYLE not wired in the normal video path yet: "
            f"{style} (wired: {', '.join(SUPPORTED)}) — refusing "
            f"to deliver a normal short dressed as Tab {style}")
    import hark_gates
    import hark_render
    import tab_styles
    scenes = p.get("scenes") or []
    sentences = [str(s.get("vo") or "").strip() for s in scenes]
    if not sentences or not all(sentences):
        raise RuntimeError("Tab render: plan scenes have no voice lines")
    cfg = cfg or p.get("render_config") or {}
    # Display text follows Ajju's caption rule (doc.write_ass):
    # Telugu/Hindi narration shows ROMANIZED text. The Tab cards,
    # hook gate and Anton renderer are Latin-only, so feeding
    # Telugu script shipped "THE POINT" cards and failed TAB-HOOK
    # on every Telugu Tab film. Voice/audio stay untouched; an
    # explicit native-script ask fails honestly (no Indic font
    # or conjunct shaping in this renderer), never tofu.
    _lang = str(cfg.get("lang") or p.get("lang") or "")
    _indic = bool(re.search(r"[\u0900-\u097f\u0c00-\u0c7f]",
                            " ".join(sentences)))
    _display = lambda t: str(t or "")
    if _indic:
        if cfg.get("caption_script") == "native":
            raise RuntimeError(
                "TAB native Indic script not wired: the Tab film "
                "renderer has no Indic font/shaping; Romanized "
                "captions (the default) are the wired route")
        import translit as _tr
        _display = lambda t: _tr.transliterate(str(t or ""), _lang)
        sentences = [_display(x) for x in sentences]
    words = []
    for i, s in enumerate(scenes):
        st = float(starts[i]) if i < len(starts) else 0.0
        for (o, d, w) in (s.get("words") or []):
            words.append({"w": _display(w),
                          "s": round(st + float(o), 3),
                          "e": round(st + float(o) + float(d), 3),
                          "sent": i})
    if not words:
        raise RuntimeError("Tab render: no word timings from TTS")
    if style == "map_story":
        return _render_map_story(p, wd, starts, total, brief,
                                 cfg, scenes, sentences,
                                 _display)
    width = int(cfg.get("width") or 1080)
    height = int(cfg.get("height") or 1920)
    title_words = _display(p.get("title") or "WATCH THIS").split()
    if width > height:
        title_lines = [" ".join(title_words)]  # one long-film line
    else:
        half = max(1, (len(title_words) + 1) // 2)
        title_lines = [t for t in (" ".join(title_words[:half]),
                                   " ".join(title_words[half:])) if t]
    # Real footage doc._attach_broll already chose/verified for
    # these exact scenes (shared no-repeat pool on long jobs).
    _broll = p.get("broll") or {}
    # Only frames verified real on disk count or render; an
    # invalid entry is dropped, never a dark-void beat that
    # coverage claims as footage.
    beat_frames = []
    for i in range(len(scenes)):
        _info = ((_broll.get(i) or _broll.get(str(i)))
                 if style in FOOTAGE_STYLES else None)
        beat_frames.append(_info if _real_footage(_info) else None)
    # Duration-weighted coverage: one long uncovered scene is
    # most of the film even when scene-count share looks fine.
    _bounds = [0.0] + [float(starts[i]) if i < len(starts) else 0.0
                       for i in range(1, len(scenes))] \
        + [float(total)]
    _durs = [max(0.0, _bounds[i + 1] - _bounds[i])
             for i in range(len(scenes))]
    _cov = (sum(d for d, x in zip(_durs, beat_frames) if x)
            / sum(_durs)) if sum(_durs) > 0 else 0.0
    # Documentary floor aligns with FG-SHARE's 70% long target;
    # hybrid alternates card/scene, so every scene-mode (odd)
    # beat must carry real footage, not just a 40% average.
    _floor = 0.7 if style == "documentary" else 0.4
    _scene_missing = [i for i in range(1, len(scenes), 2)
                      if style == "hybrid" and not beat_frames[i]]
    if style in FOOTAGE_STYLES and (_cov < _floor
                                    or _scene_missing):
        raise RuntimeError(
            f"TAB {style} footage floor: real footage on "
            f"{_cov:.0%} of runtime (floor {_floor:.0%})"
            + (f", hybrid scene beats without footage: "
               f"{_scene_missing}" if _scene_missing else "")
            + " — refusing cards/dark void dressed as a "
              "footage film")
    sources = [str(s.get("source_ref") or s.get("source") or "")
               for s in scenes]
    plan = tab_styles.build_tab_plan(
        style, title_lines, sentences, float(total),
        sources=sources,
        bg_clips=[(x or {}).get("dir") for x in beat_frames],
        width=width, height=height)
    plan["beat_frames"] = beat_frames
    _ch = re.search(r"chapter (\d+) of \d+", str(brief or ""))
    plan["hook_required"] = not (
        "EXTENSION" in str(brief or "")
        or (_ch and int(_ch.group(1)) > 1))
    plan = _retime(plan, starts, total)
    plan["topic"] = _display(p.get("topic") or p.get("title") or "")
    plan["music_mood"] = hark_render.music_mood_for(
        plan["topic"] + " " + " ".join(sentences))
    # Stamp the RENDERED beats onto the normal plan scenes so
    # downstream compliance/taste gates judge the film that
    # ships, not library-visual leftovers (live 2c60999a: Tab
    # 14/14 pass, then TASTE-GRAPHICS read 67% off stale scenes
    # and blocked a 100%-graphics film).
    for _i, (s, b) in enumerate(zip(scenes, plan["beats"])):
        s["visual"] = b["kind"]
        s["graphic_type"] = b["kind"]
        s["tab_beat"] = True
        s["has_footage"] = bool(beat_frames[_i])
        s.pop("lib_visual", None)
        s["label"] = str(b.get("pill") or s.get("label") or "")
    out = os.path.join(wd, "divya_doc.mp4")
    ok, info = hark_render.render_film(
        plan, words, os.path.join(wd, "voice.wav"), [], out)
    if not ok:
        raise RuntimeError(
            "Tab render failed: "
            + str((info or {}).get("error") or "unknown")[:200])
    # Gates judge the REAL film: measured loudness from the
    # renderer's master, then frame QC on the finished MP4.
    plan["loudness"] = (info or {}).get("loudness") or {}
    checks = hark_gates.tab_checks(plan)
    fq = tab_styles.frame_qc(out, out_dir=os.path.join(wd, "tab_frames"),
                             expected_size=(width, height))
    checks = checks + list(fq.get("checks") or [])
    fails = [c for c in checks if c.get("status") == "FAIL"]
    record = {"style": style, "width": width, "height": height,
              "footage_share": round(_cov, 3),
              "footage_sources": [
                  {"scene": i + 1,
                   "clip_id": (x or {}).get("clip_id"),
                   "provider": (x or {}).get("provider"),
                   "query": (x or {}).get("query"),
                   "verify": (x or {}).get("verify")}
                  for i, x in enumerate(beat_frames) if x],
              "title_lines": title_lines,
              "beats": [{"kind": b["kind"], "start": b["start"],
                         "end": b["end"], "data": b["data"],
                         "scene_mode": b.get("scene_mode")}
                        for b in plan["beats"]],
              "checks": checks, "loudness": plan["loudness"],
              "contact_sheet": fq.get("contact_sheet"),
              "duration_s": float(total)}
    p["tab_style"] = style
    p["tab_qc"] = record
    try:
        with open(os.path.join(wd, "tab_qc.json"), "w",
                  encoding="utf-8") as f:
            json.dump(record, f, indent=1, default=str)
    except OSError:
        pass
    print(f"tab {style}: {len(plan['beats'])} beats, "
          f"{len(checks) - len(fails)}/{len(checks)} gates pass"
          + ("; FAIL " + "; ".join(
              f"{c['rule']}: {c['detail'][:90]}" for c in fails)
             if fails else ""))
    if fails:
        raise RuntimeError(
            f"TAB GATE FAIL ({style}), delivery blocked: "
            + "; ".join(f"{c['rule']}: {c['detail'][:120]}"
                        for c in fails))
    return out


def _render_map_story(p, wd, starts, total, brief, cfg, scenes,
                      sentences, _display):
    """map_story branch: Julie's own paper-map engine renders
    the film (1920x1080 always — the style is landscape), then
    the same Tab gates + frame QC judge the finished MP4.
    Gate FAIL raises; no normal short dressed as map story."""
    import hark_gates
    import map_story as ms
    import tab_styles
    # Display sentences (Romanized for Indic) ride a plan copy;
    # voice/audio untouched.
    mp = dict(p)
    mp["scenes"] = [dict(s, vo=sentences[i])
                    for i, s in enumerate(scenes)]
    mp["title"] = _display(p.get("title") or "MAP STORY")
    mp["topic"] = _display(p.get("topic") or mp["title"])
    out, rec = ms.render_map_story(mp, wd, starts, total, brief,
                                   cfg=cfg)
    plan = ms.build_plan(mp, starts, total)
    plan["loudness"] = rec.get("loudness") or {}
    _ch = re.search(r"chapter (\d+) of \d+", str(brief or ""))
    plan["hook_required"] = not (
        "EXTENSION" in str(brief or "")
        or (_ch and int(_ch.group(1)) > 1))
    checks = hark_gates.tab_checks(plan)
    fq = tab_styles.frame_qc(
        out, out_dir=os.path.join(wd, "tab_frames"),
        expected_size=(1920, 1080))
    checks = checks + list(fq.get("checks") or [])
    fails = [c for c in checks if c.get("status") == "FAIL"]
    record = {"style": "map_story", "width": 1920,
              "height": 1080, "footage_share": 0.0,
              "places": rec.get("places"),
              "big_number": rec.get("big_number"),
              "render_s": rec.get("render_s"),
              "beats": [{"kind": "map_story",
                         "start": s["start"], "end": s["end"],
                         "data": s.get("data") or {},
                         "scene_mode": "map_story"}
                        for s in plan["scenes"]],
              "checks": checks,
              "loudness": plan["loudness"],
              "contact_sheet": fq.get("contact_sheet"),
              "duration_s": float(total)}
    for _i, s in enumerate(scenes):
        s["visual"] = "map_story"
        s["graphic_type"] = "map_story"
        s["tab_beat"] = True
        s["has_footage"] = False
        s.pop("lib_visual", None)
    p["tab_style"] = "map_story"
    p["tab_qc"] = record
    try:
        with open(os.path.join(wd, "tab_qc.json"), "w",
                  encoding="utf-8") as f:
            json.dump(record, f, indent=1, default=str)
    except OSError:
        pass
    print(f"tab map_story: {len(plan['scenes'])} beats, "
          f"{len(checks) - len(fails)}/{len(checks)} gates pass"
          + ("; FAIL " + "; ".join(
              f"{c['rule']}: {c['detail'][:90]}" for c in fails)
             if fails else ""))
    if fails:
        raise RuntimeError(
            "TAB GATE FAIL (map_story), delivery blocked: "
            + "; ".join(f"{c['rule']}: {c['detail'][:120]}"
                        for c in fails))
    return out
