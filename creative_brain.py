"""Deterministic Creative Director Brain for Julie.

Gives ANY model (even small/free chat models) concrete, pro-grade video
editing decisions without needing an expensive vision/frontier LLM:
- 11 complete visual styles: 3 footage-based + 8 footage-free
  Footage:      documentary, cinematic_dark, hybrid_reel
  Footage-free: motion_explainer, kinetic_type, paper_evidence,
                detective_board, map_zoom, line_draw_sketch,
                split_screen_vs, search_headline
- Auto style/mood/palette selection from topic & script
- Anti-boredom beat rhythm (2.2-3.5s shots, never repeating same move/kind)
- Concrete stock-footage query generator (visual nouns, not abstract words)
- Camera moves, transitions, SFX cues, hook checker, safe-zone layout rules
"""
import re

STYLE_PROFILES = {
    # --- FOOTAGE-BASED STYLES ---
    "documentary": {
        "needs_footage": True,
        "desc": "Evidence-desk documentary: bright real footage, subtle lower/center stat cards, Ken Burns motion.",
        "bg_brightness": -0.05,
        "card_alpha": 125,
        "bg_color": (14, 16, 22),
        "text_color": (245, 245, 240),
        "accent": (235, 190, 65),
        "danger": (225, 65, 65),
        "cut_range_s": (2.5, 4.0),
        "default_transitions": ["cut", "cross_dissolve", "cut"],
    },
    "cinematic_dark": {
        "needs_footage": True,
        "desc": "Dark moody psychology documentary: high-contrast footage, clean red/white typography, dramatic pacing.",
        "bg_brightness": -0.10,
        "card_alpha": 145,
        "bg_color": (10, 10, 14),
        "text_color": (250, 250, 250),
        "accent": (220, 55, 55),
        "danger": (235, 60, 60),
        "cut_range_s": (2.5, 3.8),
        "default_transitions": ["cut", "fade_black", "cut"],
    },
    "hybrid_reel": {
        "needs_footage": True,
        "desc": "Fast viral Shorts/Reels: bright B-roll alternating with sleek stat cards & bold safe-zone captions.",
        "bg_brightness": -0.05,
        "card_alpha": 140,
        "bg_color": (16, 20, 32),
        "text_color": (255, 255, 255),
        "accent": (255, 210, 60),
        "danger": (240, 70, 70),
        "cut_range_s": (2.0, 3.2),
        "default_transitions": ["cut", "whip_slide", "zoom_punch"],
    },
    # --- FOOTAGE-FREE STYLES (zero stock video required) ---
    "motion_explainer": {
        "needs_footage": False,
        "desc": "Clean animated stat/chart explainer on sleek dark-slate canvas with smooth eased data graphics.",
        "bg_brightness": 0.0,
        "card_alpha": 195,
        "bg_color": (15, 20, 34),
        "text_color": (245, 248, 255),
        "accent": (75, 195, 255),
        "danger": (245, 85, 85),
        "cut_range_s": (2.4, 3.5),
        "default_transitions": ["slide_up", "scale_pop", "cut"],
    },
    "kinetic_type": {
        "needs_footage": False,
        "desc": "Modern editorial kinetic typography: bold animated words synced to speech beats on crisp high-contrast backdrop.",
        "bg_brightness": 0.0,
        "card_alpha": 0,
        "bg_color": (18, 22, 30),
        "text_color": (250, 250, 248),
        "accent": (255, 208, 66),
        "danger": (240, 78, 78),
        "cut_range_s": (1.8, 3.0),
        "default_transitions": ["cut", "zoom_punch", "slide_up"],
    },
    "paper_evidence": {
        "needs_footage": False,
        "desc": "Vox/newspaper evidence-card style: warm parchment backdrop, framed headline cards, animated yellow/red highlighter sweep.",
        "bg_brightness": 0.0,
        "card_alpha": 0,
        "bg_color": (244, 237, 222),   # warm archival paper
        "text_color": (28, 26, 24),     # deep ink black
        "accent": (252, 218, 82),       # highlighter yellow
        "danger": (210, 52, 48),        # editorial crimson
        "cut_range_s": (2.2, 3.5),
        "default_transitions": ["paper_slide", "cut", "zoom_punch"],
    },
    # --- FOOTAGE-FREE TAB STYLES (Tab's Dec 6 styles; code-drawn only) ---
    "detective_board": {
        "needs_footage": False,
        "desc": "Evidence-board investigation: pinned case cards joined by red string, case-file labels, magnifier focus on the key clue.",
        "bg_brightness": 0.0,
        "card_alpha": 220,
        "bg_color": (32, 28, 24),       # dark corkboard
        "text_color": (244, 238, 226),  # cream card ink
        "accent": (220, 60, 50),        # red string / stamp
        "danger": (225, 65, 65),
        "cut_range_s": (2.4, 3.5),
        "default_transitions": ["cut", "zoom_punch", "slide_up"],
        "caption": "bold centered captions in the Tab safe zone (pill center y~1650/1920); footer below captions",
        "graphic_kinds": ["evidence_board", "list", "statement"],
    },
    "map_zoom": {
        "needs_footage": False,
        "desc": "Zooming map backdrop: drawn map grid and route line, location pins, distance labels.",
        "bg_brightness": 0.0,
        "card_alpha": 200,
        "bg_color": (16, 28, 44),       # deep map navy
        "text_color": (235, 242, 250),
        "accent": (255, 205, 60),       # route gold
        "danger": (235, 70, 70),
        "cut_range_s": (2.4, 3.5),
        "default_transitions": ["zoom_punch", "slide_up", "cut"],
        "caption": "bold centered captions in the Tab safe zone (pill center y~1650/1920); footer below captions",
        "graphic_kinds": ["map_route", "counter", "statement"],
    },
    "line_draw_sketch": {
        "needs_footage": False,
        "desc": "Hand-drawn line sketch: thin black line drawings animating in on plain paper, sketch annotations.",
        "bg_brightness": 0.0,
        "card_alpha": 0,
        "bg_color": (250, 248, 242),    # plain sketch paper
        "text_color": (30, 28, 26),     # ink black
        "accent": (30, 28, 26),         # ink black
        "danger": (200, 50, 45),
        "cut_range_s": (2.2, 3.4),
        "default_transitions": ["cut", "slide_up", "zoom_punch"],
        "caption": "bold centered captions in the Tab safe zone (pill center y~1650/1920); footer below captions",
        "graphic_kinds": ["sketch", "statement", "list"],
    },
    "split_screen_vs": {
        "needs_footage": False,
        "desc": "Split-screen comparison: two contrasting sides with a VS divider, contrasting stats per side.",
        "bg_brightness": 0.0,
        "card_alpha": 200,
        "bg_color": (18, 20, 28),
        "text_color": (245, 245, 245),
        "accent": (255, 205, 60),       # VS gold
        "danger": (235, 70, 70),
        "cut_range_s": (2.2, 3.2),
        "default_transitions": ["cut", "zoom_punch", "slide_up"],
        "caption": "bold centered captions in the Tab safe zone (pill center y~1650/1920); footer below captions",
        "graphic_kinds": ["compare", "counter", "statement"],
    },
    "search_headline": {
        "needs_footage": False,
        "desc": "Search-bar + scrolling headlines: typed query bar, headline ticker, result cards.",
        "bg_brightness": 0.0,
        "card_alpha": 210,
        "bg_color": (14, 18, 26),       # dark search UI
        "text_color": (240, 244, 250),
        "accent": (90, 170, 255),       # link blue
        "danger": (235, 70, 70),
        "cut_range_s": (2.0, 3.2),
        "default_transitions": ["slide_up", "cut", "zoom_punch"],
        "caption": "bold centered captions in the Tab safe zone (pill center y~1650/1920); footer below captions",
        "graphic_kinds": ["headline_scroll", "list", "statement"],
    },
}

_CAMERA_MOVES = ["zoom_in", "pan_right", "zoom_out", "pan_left", "punch_in"]

_WEAK_HOOKS = (
    "did you know", "today we will", "in this video", "welcome back",
    "have you ever wondered", "hello everyone", "let us talk about",
)

_ABSTRACT_TO_VISUAL = {
    "alcohol": "glass whiskey bottle dark bar night",
    "drunk": "car headlights blurry night road",
    "accident": "traffic road night emergency lights",
    "crime": "dark city alley street lamp night",
    "violence": "shadow silhouette tense moody room",
    "cancer": "hospital laboratory microscope medical",
    "liver": "medical scan doctor clinic desk",
    "heart": "heartbeat monitor hospital dark screen",
    "brain": "person thinking window rain moody",
    "psychology": "person sitting alone silhouette window",
    "addiction": "person scrolling phone dark bedroom night",
    "dopamine": "smartphone glowing face dark room",
    "money": "currency notes counting desk closeup",
    "study": "research paper notebook coffee desk",
    "future": "sunrise city skyline aerial cinematic",
    "habit": "alarm clock morning routine desk",
    "loneliness": "empty bench park rain evening",
    "stress": "tired student desk late night lamp",
}

_SAFE_ZONES = {
    "9:16": {"title_y": (0.08, 0.19), "card_y": (0.23, 0.64), "caption_y": (0.68, 0.76), "ui_forbidden_y": (0.80, 1.00)},
    "16:9": {"title_y": (0.06, 0.16), "card_y": (0.20, 0.74), "caption_y": (0.78, 0.88), "ui_forbidden_y": (0.92, 1.00)},
}


def check_hook(first_sentence):
    """Evaluate opening hook strength (0-100) and return concrete fix if weak."""
    s = str(first_sentence or "").strip()
    low = s.lower()
    issues = []
    score = 85
    for bad in _WEAK_HOOKS:
        if low.startswith(bad):
            issues.append(f"Weak cliché opener ('{bad}...') — start directly with the shock stat or conflict.")
            score -= 35
            break
    words = s.split()
    if len(words) > 18:
        issues.append("Opening line too long (>18 words) — tighten to <=12 words for a 2-second hook.")
        score -= 15
    if not any(ch.isdigit() for ch in s) and "?" not in s and not any(
        w in low for w in ("never", "every", "secret", "hidden", "kills", "loses", "wrong", "trap", "truth")
    ):
        issues.append("Add a concrete number, contrast, or curiosity gap in the first 2 seconds.")
        score -= 15
    return {"score": max(0, score), "ok": score >= 65, "issues": issues}


def pick_style(topic, script_text="", has_footage=True, requested="auto"):
    """Select the strongest editing style automatically when requested='auto'."""
    req = str(requested or "auto").strip().lower()
    if req in STYLE_PROFILES:
        return req
    low = f"{topic} {script_text}".lower()
    if not has_footage:
        # Tab's Dec 6 footage-free styles first: their keywords
        # overlap the generic ones below ("evidence" is also a
        # paper_evidence cue), so the specific match must win.
        if any(k in low for k in ("detective", "case file",
                                  "evidence board", "clue board",
                                  "investigation board")):
            return "detective_board"
        if any(k in low for k in ("map zoom", "map route",
                                  "map style", "location pin",
                                  "route line", "zooming map",
                                  "distance label")):
            return "map_zoom"
        if any(k in low for k in ("line-draw", "line draw",
                                  "hand-drawn sketch",
                                  "hand drawn sketch",
                                  "sketch style",
                                  "sketch drawing")):
            return "line_draw_sketch"
        if any(k in low for k in ("versus", " vs ",
                                  "split-screen", "split screen",
                                  "before and after",
                                  "two sides")):
            return "split_screen_vs"
        if any(k in low for k in ("search bar", "search-bar",
                                  "headline scroll",
                                  "scrolling headline",
                                  "search query",
                                  "trending headline")):
            return "search_headline"
        if any(k in low for k in ("study", "report", "secret", "history", "expose", "truth", "file", "evidence", "psychology")):
            return "paper_evidence"
        if any(k in low for k in ("%", "percent", "million", "billion", "data", "stat", "cost")):
            return "motion_explainer"
        return "kinetic_type"
    if any(k in low for k in ("psychology", "mind", "dark", "addiction", "loneliness", "trauma", "fear")):
        return "cinematic_dark"
    if any(k in low for k in ("history", "documentary", "system", "society", "investigation", "report")):
        return "documentary"
    return "hybrid_reel"


def visual_query_for(sentence, topic=""):
    """Turn a script sentence into a concrete, filmable stock-video search query."""
    low = f"{sentence} {topic}".lower()
    for key, concrete in _ABSTRACT_TO_VISUAL.items():
        if key in low:
            return concrete
    stop = {"the", "and", "that", "this", "with", "from", "your", "have", "they", "their", "about", "into", "over", "more", "than", "just", "every", "people"}
    words = [w for w in re.findall(r"[a-z]{4,}", low) if w not in stop]
    return " ".join(words[:4]) + " cinematic" if words else "cinematic city night moody"


def pick_music_mood(text):
    low = str(text or "").lower()
    if any(k in low for k in ("death", "kill", "rape", "crash", "cancer", "grief", "lonely", "pain", "addict", "suicide", "tragedy")):
        return "somber"
    if any(k in low for k in ("secret", "trap", "crime", "danger", "war", "warning", "threat", "scam", "control", "hidden")):
        return "tense"
    if any(k in low for k in ("hope", "solution", "heal", "grow", "future", "change", "freedom", "better")):
        return "hopeful"
    return "neutral"


def direct_video(topic, sentences, has_footage=True, style="auto", aspect="9:16"):
    """Build a complete creative direction plan usable by any small/free model.

    Returns dict with: style, profile, music_mood, hook_audit, safe_zones,
    and per-beat creative directions (camera, transition, sfx, search_query,
    target_dur_s, emphasis_words).
    """
    sents = [str(s).strip() for s in (sentences or []) if str(s).strip()]
    full_text = " ".join(sents)
    chosen = pick_style(topic, full_text, has_footage=has_footage, requested=style)
    prof = STYLE_PROFILES[chosen]
    mood = pick_music_mood(f"{topic} {full_text}")
    hook = check_hook(sents[0] if sents else "")
    trans_cycle = prof["default_transitions"]
    min_s, max_s = prof["cut_range_s"]

    beats = []
    prev_cam = None
    for i, s in enumerate(sents):
        cam = _CAMERA_MOVES[i % len(_CAMERA_MOVES)]
        if cam == prev_cam:
            cam = _CAMERA_MOVES[(i + 1) % len(_CAMERA_MOVES)]
        prev_cam = cam
        has_num = bool(re.search(r"\d", s))
        trans = "zoom_punch" if (i == 0 or has_num) else trans_cycle[i % len(trans_cycle)]
        sfx = "thud" if i == 0 else ("tick" if has_num else ("whoosh" if i % 2 == 1 else "none"))
        # Key emphasis words (numbers or strongest content words)
        emph = re.findall(r"\b\d[\d,.]*%?\b", s)
        if not emph:
            cands = [w for w in re.findall(r"[A-Za-z']{5,}", s)
                     if w.lower() not in ("about", "their", "every", "which", "there", "these", "would", "could")]
            emph = cands[:2]
        beats.append({
            "index": i,
            "sentence": s,
            "camera": cam,
            "transition": trans,
            "sfx": sfx,
            "search_query": visual_query_for(s, topic) if prof["needs_footage"] else None,
            "emphasis_words": emph[:3],
            "target_dur_s": round(min(max_s, max(min_s, len(s.split()) / 2.7)), 2),
        })

    return {
        "style": chosen,
        "needs_footage": prof["needs_footage"],
        "profile": prof,
        "music_mood": mood,
        "music_mix": {"voice_lufs": -14.0, "music_duck_db": -24.0},
        "safe_zones": _SAFE_ZONES.get(aspect, _SAFE_ZONES["9:16"]),
        "hook_audit": hook,
        "beats": beats,
    }


def render_footage_free_frame(W, H, style, title, pill, main_text,
                              stat_text="", highlight_words=None, p=0.85):
    """Render a crisp, resolution-independent footage-free frame
    (paper_evidence, kinetic_type, or motion_explainer) with auto-fit fonts
    and zero text overflow/overlap at any resolution."""
    import os
    from PIL import Image, ImageDraw, ImageFont

    prof = STYLE_PROFILES.get(style, STYLE_PROFILES["paper_evidence"])
    bg = prof["bg_color"]
    fg = prof["text_color"]
    acc = prof["accent"]
    dng = prof["danger"]
    sc = min(W / 1080.0, H / 1920.0)
    def S(v): return max(1, int(round(v * sc)))

    im = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(im, "RGBA")

    def _f(sz, bold=True):
        paths = (
            ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
             "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"]
            if bold else
            ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
             "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"]
        )
        for fp in paths:
            if os.path.isfile(fp):
                return ImageFont.truetype(fp, max(12, int(sz)))
        return ImageFont.load_default()

    def _fit(txt, start_sz, max_w, min_sz=18):
        sz = int(start_sz)
        while sz > min_sz:
            f = _f(sz)
            bb = d.textbbox((0, 0), str(txt), font=f)
            if (bb[2] - bb[0]) <= max_w:
                return f
            sz -= 2
        return _f(min_sz)

    def _wrap(txt, font, max_w, max_lines=5):
        words = str(txt or "").split()
        lines, cur = [], ""
        for w in words:
            cand = (cur + " " + w).strip()
            bb = d.textbbox((0, 0), cand, font=font)
            if (bb[2] - bb[0]) <= max_w or not cur:
                cur = cand
            else:
                lines.append(cur)
                cur = w
        if cur:
            lines.append(cur)
        return lines[:max_lines]

    hl_set = {w.lower().strip(".,!?:;\"'") for w in (highlight_words or [])}

    if style == "paper_evidence":
        m = S(56)
        for gy in range(S(90), H - S(90), S(60)):
            d.line([(m, gy), (W - m, gy)], fill=(215, 206, 188, 95), width=1)
        d.rectangle([m, S(78), W - m, S(85)], fill=fg)
        d.rectangle([m, S(92), W - m, S(95)], fill=fg)
        d.text((S(66), S(116)), str(pill or "EVIDENCE FILE").upper(), font=_fit(str(pill or "EVIDENCE FILE").upper(), S(34), W - S(140)), fill=dng)
        if title:
            tt = str(title).upper()
            d.text((S(66), S(168)), tt, font=_fit(tt, S(58), W - S(132)), fill=fg)
        cx0, cy0, cx1, cy1 = S(64), int(H * 0.23), W - S(64), int(H * 0.69)
        pad = S(48)
        inner_w = (cx1 - cx0) - 2 * pad
        d.rounded_rectangle([cx0 + S(12), cy0 + S(14), cx1 + S(12), cy1 + S(14)], radius=S(22), fill=(30, 26, 20, 42))
        d.rounded_rectangle([cx0, cy0, cx1, cy1], radius=S(22), fill=(255, 253, 247, 255), outline=(40, 36, 30, 220), width=max(2, S(3)))
        d.rectangle([cx0 + pad, cy0 + S(36), cx0 + pad + S(160), cy0 + S(46)], fill=dng)
        ty = cy0 + S(74)
        if stat_text:
            sf = _fit(str(stat_text), S(132), inner_w)
            sbb = d.textbbox((0, 0), str(stat_text), font=sf)
            d.text((cx0 + pad, ty), str(stat_text), font=sf, fill=dng)
            ty += (sbb[3] - sbb[1]) + S(42)
        avail_h = max(S(100), (cy1 - S(42)) - ty)
        body_sz = S(50)
        body_f = _f(body_sz)
        lines = _wrap(main_text, body_f, inner_w, max_lines=5)
        while len(lines) * int(body_sz * 1.42) > avail_h and body_sz > S(28):
            body_sz -= 3
            body_f = _f(body_sz)
            lines = _wrap(main_text, body_f, inner_w, max_lines=6)
        lh = int(body_sz * 1.42)
        sp_w = max(S(12), d.textbbox((0, 0), " ", font=body_f)[2])
        for ln in lines:
            x = cx0 + pad
            for w in ln.split():
                bb = d.textbbox((0, 0), w, font=body_f)
                ww, wh = bb[2] - bb[0], bb[3] - bb[1]
                if w.lower().strip(".,!?:;\"'") in hl_set:
                    hw = int((ww + S(16)) * min(1.0, max(0.25, p)))
                    d.rounded_rectangle([x - S(8), ty + bb[1] - S(4), x - S(8) + hw, ty + bb[3] + S(6)],
                                        radius=S(6), fill=(acc[0], acc[1], acc[2], 220))
                d.text((x, ty), w, font=body_f, fill=fg)
                x += ww + sp_w
            ty += lh
        ft = "W H O   T A U G H T   U S"
        ff = _f(S(30))
        fbb = d.textbbox((0, 0), ft, font=ff)
        d.text(((W - (fbb[2] - fbb[0])) // 2, int(H * 0.74)), ft, font=ff, fill=(108, 100, 88))

    elif style == "kinetic_type":
        d.ellipse([-S(120), int(H * 0.10), W + S(120), int(H * 0.80)], fill=(34, 44, 68, 125))
        pt = str(pill or "KEY INSIGHT").upper()
        pf = _fit(pt, S(32), W - S(180))
        pbb = d.textbbox((0, 0), pt, font=pf)
        pw = (pbb[2] - pbb[0]) + S(56)
        ph = (pbb[3] - pbb[1]) + S(26)
        py = int(H * 0.13)
        d.rounded_rectangle([(W - pw) // 2, py, (W + pw) // 2, py + ph],
                            radius=ph // 2, fill=(acc[0], acc[1], acc[2], 32), outline=acc, width=max(1, S(2)))
        d.text(((W - (pbb[2] - pbb[0])) // 2, py + (ph - (pbb[3] - pbb[1])) // 2 - pbb[1]), pt, font=pf, fill=acc)
        ty = int(H * 0.25)
        if stat_text:
            sf = _fit(str(stat_text), S(148), W - S(140))
            sbb = d.textbbox((0, 0), str(stat_text), font=sf)
            d.text(((W - (sbb[2] - sbb[0])) // 2, ty), str(stat_text), font=sf, fill=acc)
            ty += (sbb[3] - sbb[1]) + S(58)
        bf = _f(S(64))
        lines = _wrap(main_text, bf, W - S(150), max_lines=5)
        sp_w = max(S(16), d.textbbox((0, 0), " ", font=bf)[2])
        lh = S(86)
        for ln in lines:
            ws = ln.split()
            tot_w = sum(d.textbbox((0, 0), w, font=bf)[2] - d.textbbox((0, 0), w, font=bf)[0] for w in ws) + sp_w * max(0, len(ws) - 1)
            x = (W - tot_w) // 2
            for w in ws:
                wbb = d.textbbox((0, 0), w, font=bf)
                ww = wbb[2] - wbb[0]
                col = acc if w.lower().strip(".,!?:;\"'") in hl_set else fg
                d.text((x, ty), w, font=bf, fill=col)
                x += ww + sp_w
            ty += lh
        bar_w = W - S(260)
        bw = int(bar_w * min(1.0, max(0.15, p)))
        bar_y = max(ty + S(36), int(H * 0.72))
        d.rounded_rectangle([S(130), bar_y, S(130) + bar_w, bar_y + S(10)], radius=S(5), fill=(48, 58, 82, 255))
        d.rounded_rectangle([S(130), bar_y, S(130) + bw, bar_y + S(10)], radius=S(5), fill=acc)

    elif style == "motion_explainer":
        for gx in range(S(60), W - S(40), S(72)):
            for gy in range(S(60), H - S(40), S(72)):
                r0 = max(1, S(2))
                d.ellipse([gx - r0, gy - r0, gx + r0, gy + r0], fill=(90, 120, 175, 48))
        cx0, cy0, cx1, cy1 = S(68), int(H * 0.19), W - S(68), int(H * 0.71)
        pad = S(48)
        inner_w = (cx1 - cx0) - 2 * pad
        d.rounded_rectangle([cx0, cy0, cx1, cy1], radius=S(34),
                            fill=(24, 32, 52, 235), outline=(acc[0], acc[1], acc[2], 145), width=max(2, S(3)))
        pt = str(pill or "DATA BREAKDOWN").upper()
        d.text((cx0 + pad, cy0 + S(44)), pt, font=_fit(pt, S(32), inner_w), fill=acc)
        ty = cy0 + S(112)
        if stat_text:
            sf = _fit(str(stat_text), S(142), inner_w)
            sbb = d.textbbox((0, 0), str(stat_text), font=sf)
            col = dng if any(k in str(main_text).lower() for k in ("kill", "death", "cancer", "risk", "rape", "crash")) else acc
            d.text((cx0 + pad, ty), str(stat_text), font=sf, fill=col)
            ty += (sbb[3] - sbb[1]) + S(38)
            bh = S(20)
            d.rounded_rectangle([cx0 + pad, ty, cx1 - pad, ty + bh], radius=bh // 2, fill=(45, 58, 86, 255))
            d.rounded_rectangle([cx0 + pad, ty, cx0 + pad + int(inner_w * min(1.0, max(0.25, p))), ty + bh],
                                radius=bh // 2, fill=col)
            ty += bh + S(44)
        bf = _f(S(48))
        for ln in _wrap(main_text, bf, inner_w, max_lines=5):
            d.text((cx0 + pad, ty), ln, font=bf, fill=fg)
            ty += S(66)

    elif style == "detective_board":
        # Dark corkboard, pinned cream case cards joined by red
        # string, magnifier ring on the single key clue (M40:
        # one number only, never a label beside a counter).
        # Caption band (0.83-0.88H) stays empty; footer sits
        # below it at 0.905H.
        for gy in range(S(90), H - S(60), S(96)):
            for gx in range(S(60), W - S(40), S(96)):
                d.ellipse([gx - S(2), gy - S(2), gx + S(2),
                           gy + S(2)], fill=(70, 62, 52, 70))
        pt = str(pill or "CASE FILE").upper()
        pf = _fit(pt, S(34), W - S(200))
        pbb = d.textbbox((0, 0), pt, font=pf)
        pw = (pbb[2] - pbb[0]) + S(64)
        ph = (pbb[3] - pbb[1]) + S(28)
        py = S(96)
        d.rounded_rectangle([(W - pw) // 2, py, (W + pw) // 2,
                             py + ph], radius=S(8),
                            fill=(32, 28, 24, 255), outline=acc,
                            width=max(2, S(3)))
        d.text(((W - (pbb[2] - pbb[0])) // 2,
                py + (ph - (pbb[3] - pbb[1])) // 2 - pbb[1]),
               pt, font=pf, fill=acc)
        if title:
            tt = str(title).upper()
            d.text((S(66), int(H * 0.10)), tt,
                   font=_fit(tt, S(52), W - S(132)), fill=fg)
        card_x0, card_x1 = S(64), W - S(64)
        a_y0, a_y1 = int(H * 0.235), int(H * 0.435)
        b_y0, b_y1 = int(H * 0.475), int(H * 0.785)
        ink = (38, 34, 28)
        paper = (245, 240, 225)
        for (cy0, cy1) in ((a_y0, a_y1), (b_y0, b_y1)):
            d.rounded_rectangle([card_x0 + S(10), cy0 + S(12),
                                 card_x1 + S(10), cy1 + S(12)],
                                radius=S(18), fill=(0, 0, 0, 90))
            d.rounded_rectangle([card_x0, cy0, card_x1, cy1],
                                radius=S(18), fill=paper)
            d.ellipse([W // 2 - S(14), cy0 - S(10),
                       W // 2 + S(14), cy0 + S(18)],
                      fill=acc, outline=(120, 30, 25),
                      width=max(1, S(2)))
        # Red strings: case-card A pins down to case-card B.
        for sx in (int(W * 0.25), int(W * 0.75)):
            d.line([(sx, a_y1), (sx + S(14), (a_y1 + b_y0) // 2),
                    (sx, b_y0)], fill=acc, width=max(2, S(4)))
        clue = str(stat_text or "").strip()
        if not clue:
            clue = " ".join(str(main_text or "").split()[:3]).upper()
        d.text((card_x0 + S(48), a_y0 + S(44)), "KEY CLUE",
               font=_fit("KEY CLUE", S(30), (card_x1 - card_x0) - S(96)),
               fill=acc)
        cf = _fit(clue, S(118), (card_x1 - card_x0) - S(120))
        cbb = d.textbbox((0, 0), clue, font=cf)
        ccx, ccy = W // 2, (a_y0 + a_y1) // 2 + S(18)
        d.text((ccx - (cbb[2] - cbb[0]) // 2 - cbb[0],
                ccy - (cbb[3] - cbb[1]) // 2 - cbb[1]),
               clue, font=cf, fill=acc)
        # Magnifier ring around the clue + handle (outline only,
        # never covering the text).
        mr = max((cbb[2] - cbb[0]) // 2, (cbb[3] - cbb[1]) // 2) + S(56)
        d.ellipse([ccx - mr, ccy - mr, ccx + mr, ccy + mr],
                  outline=acc, width=max(3, S(7)))
        hx, hy = int(ccx + mr * 0.72), int(ccy + mr * 0.72)
        d.line([(hx, hy), (hx + S(130), hy + S(130))],
               fill=acc, width=max(3, S(10)))
        bf = _f(S(46))
        blines = _wrap(main_text, bf, (card_x1 - card_x0) - S(96),
                       max_lines=5)
        if len(blines) * S(64) > (b_y1 - b_y0 - S(90)):
            bf = _f(S(38))
            blines = _wrap(main_text, bf, (card_x1 - card_x0) - S(96),
                           max_lines=6)
        ty = b_y0 + S(48)
        sp_w = max(S(12), d.textbbox((0, 0), " ", font=bf)[2])
        for ln in blines:
            x = card_x0 + S(48)
            for w in ln.split():
                bb = d.textbbox((0, 0), w, font=bf)
                col = acc if w.lower().strip(".,!?:;\"'") in hl_set else ink
                d.text((x, ty), w, font=bf, fill=col)
                x += (bb[2] - bb[0]) + sp_w
            ty += S(62)
        ft = "W H O   T A U G H T   U S"
        ff = _f(S(30))
        fbb = d.textbbox((0, 0), ft, font=ff)
        d.text(((W - (fbb[2] - fbb[0])) // 2, int(H * 0.905)),
               ft, font=ff, fill=(150, 140, 125))

    elif style == "map_zoom":
        # Drawn map: faint grid + contour rings, gold dashed
        # route through three pins, distance pill on the route,
        # main text in a card below the map. No arrows, no green.
        for gx in range(S(60), W - S(40), S(120)):
            d.line([(gx, int(H * 0.15)), (gx, int(H * 0.62))],
                   fill=(60, 90, 130, 55), width=1)
        for gy in range(int(H * 0.15), int(H * 0.62), S(120)):
            d.line([(S(40), gy), (W - S(40), gy)],
                   fill=(60, 90, 130, 55), width=1)
        pt = str(pill or "ROUTE MAP").upper()
        d.text((S(66), S(96)), pt,
               font=_fit(pt, S(34), W - S(132)), fill=acc)
        if title:
            tt = str(title).upper()
            d.text((S(66), S(150)), tt,
                   font=_fit(tt, S(52), W - S(132)), fill=fg)
        p1 = (int(W * 0.20), int(H * 0.56))
        p2 = (int(W * 0.50), int(H * 0.40))
        p3 = (int(W * 0.80), int(H * 0.27))
        for rr in (S(300), S(210), S(120)):
            d.ellipse([p2[0] - rr, p2[1] - rr, p2[0] + rr,
                       p2[1] + rr], outline=(90, 130, 175, 60),
                      width=max(1, S(2)))
        # Gold dashed route through the pins.
        import math as _math
        for (ax, ay), (bx, by) in ((p1, p2), (p2, p3)):
            _len = _math.hypot(bx - ax, by - ay)
            _steps = max(1, int(_len // S(46)))
            for _i in range(_steps):
                _f0, _f1 = _i / _steps, (_i + 0.6) / _steps
                d.line([(ax + (bx - ax) * _f0, ay + (by - ay) * _f0),
                        (ax + (bx - ax) * _f1, ay + (by - ay) * _f1)],
                       fill=acc, width=max(3, S(6)))
        for (px, py) in (p1, p2, p3):
            d.ellipse([px - S(26), py - S(26), px + S(26),
                       py + S(26)], fill=acc)
            d.ellipse([px - S(13), py - S(13), px + S(13),
                       py + S(13)], fill=bg)
            d.ellipse([px - S(6), py - S(6), px + S(6),
                       py + S(6)], fill=(255, 255, 255))
        dist = str(stat_text or "").strip() or \
            (sorted(hl_set)[0].upper() if hl_set else "")
        if dist:
            df = _fit(dist, S(44), W - S(300))
            dbb = d.textbbox((0, 0), dist, font=df)
            dw = (dbb[2] - dbb[0]) + S(56)
            dh = (dbb[3] - dbb[1]) + S(28)
            dx, dy = (p1[0] + p2[0]) // 2, (p1[1] + p2[1]) // 2 - S(70)
            d.rounded_rectangle([dx - dw // 2, dy - dh // 2,
                                 dx + dw // 2, dy + dh // 2],
                                radius=dh // 2,
                                fill=(24, 36, 56, 255), outline=acc,
                                width=max(2, S(3)))
            d.text((dx - (dbb[2] - dbb[0]) // 2 - dbb[0],
                    dy - (dbb[3] - dbb[1]) // 2 - dbb[1]),
                   dist, font=df, fill=acc)
        cx0, cy0, cx1, cy1 = S(64), int(H * 0.635), W - S(64), int(H * 0.79)
        d.rounded_rectangle([cx0, cy0, cx1, cy1], radius=S(28),
                            fill=(24, 36, 56, 235), outline=acc,
                            width=max(2, S(3)))
        bf = _f(S(46))
        ty = cy0 + S(44)
        for ln in _wrap(main_text, bf, (cx1 - cx0) - S(96), max_lines=4):
            x = cx0 + S(48)
            sp_w = max(S(12), d.textbbox((0, 0), " ", font=bf)[2])
            for w in ln.split():
                bb = d.textbbox((0, 0), w, font=bf)
                col = acc if w.lower().strip(".,!?:;\"'") in hl_set else fg
                d.text((x, ty), w, font=bf, fill=col)
                x += (bb[2] - bb[0]) + sp_w
            ty += S(62)
        ft = "W H O   T A U G H T   U S"
        ff = _f(S(30))
        fbb = d.textbbox((0, 0), ft, font=ff)
        d.text(((W - (fbb[2] - fbb[0])) // 2, int(H * 0.905)),
               ft, font=ff, fill=(140, 155, 175))

    elif style == "line_draw_sketch":
        # Plain paper, thin black line drawings animating in:
        # wobbly frame edges draw to fraction p, sketch
        # annotations point at the stat, no filled shapes.
        ink = fg
        def _sk(x0, y0, x1, y1, frac, wdt=None):
            import math as _math
            _len = _math.hypot(x1 - x0, y1 - y0)
            if _len < 1:
                return
            _n = max(2, int(_len // S(90)))
            _wob = (0, S(3), -S(3), S(2), 0, -S(2))
            _ux, _uy = (x1 - x0) / _len, (y1 - y0) / _len
            _px, _py = -_uy, _ux
            _shown = max(1, int(_n * min(1.0, max(0.15, frac))))
            for _i in range(_shown):
                _a = _i / _n
                _b = min(1.0, (_i + 1) / _n)
                _o1 = _wob[_i % len(_wob)]
                _o2 = _wob[(_i + 1) % len(_wob)]
                d.line([(x0 + (x1 - x0) * _a + _px * _o1,
                         y0 + (y1 - y0) * _a + _py * _o1),
                        (x0 + (x1 - x0) * _b + _px * _o2,
                         y0 + (y1 - y0) * _b + _py * _o2)],
                       fill=ink, width=wdt or max(2, S(4)))
        pt = str(pill or "SKETCH NOTES").upper()
        d.text((S(66), S(96)), pt,
               font=_fit(pt, S(34), W - S(132)), fill=ink)
        if title:
            tt = str(title).upper()
            tf = _fit(tt, S(52), W - S(132))
            tbb = d.textbbox((0, 0), tt, font=tf)
            d.text((S(66), S(150)), tt, font=tf, fill=ink)
            _sk(S(66), S(150) + (tbb[3] - tbb[1]) + S(18),
                S(66) + (tbb[2] - tbb[0]), S(150) + (tbb[3] - tbb[1]) + S(18),
                p)
        fx0, fy0, fx1 = S(64), int(H * 0.24), W - S(64)
        # Frame height follows the content (fixed tall frames
        # left the sketch half-empty); the frame itself draws
        # complete — only the inner sketch strokes animate in
        # with p, so a still never reads as a broken box.
        bf = _f(S(46))
        _blines = _wrap(main_text, bf, (W - S(64) - S(64)) - S(120),
                        max_lines=5)
        _stat_h = S(160) if stat_text else 0
        # Doodle strip at the frame's foot (star, check-circle,
        # arrow) so the sketch page reads full, not sparse.
        fy1 = fy0 + S(56) + _stat_h + len(_blines) * S(62) + S(64) + S(150)
        _sk(fx0, fy0, fx1, fy0, 1.0)
        _sk(fx1, fy0, fx1, fy1, 1.0)
        _sk(fx1, fy1, fx0, fy1, 1.0)
        _sk(fx0, fy1, fx0, fy0, 1.0)
        stat = str(stat_text or "").strip()
        ty = fy0 + S(56)
        if stat:
            sf = _fit(stat, S(120), (fx1 - fx0) - S(120))
            sbb = d.textbbox((0, 0), stat, font=sf)
            d.text(((W - (sbb[2] - sbb[0])) // 2, ty), stat,
                   font=sf, fill=ink)
            ty += (sbb[3] - sbb[1]) + S(40)
            # Sketch arrow pointing at the stat from its left —
            # anchored to the stat's own left edge and vertical
            # centre (ty has already advanced past the stat by
            # the time this runs, so anchor from the stat top).
            _sl = (W - (sbb[2] - sbb[0])) // 2
            _scy = (fy0 + S(56)) + (sbb[1] + sbb[3]) // 2
            if _sl - S(190) >= fx0 + S(10):
                _sk(_sl - S(190), _scy, _sl - S(40), _scy, p)
                d.line([(_sl - S(40), _scy),
                        (_sl - S(68), _scy - S(18))],
                       fill=ink, width=max(2, S(4)))
                d.line([(_sl - S(40), _scy),
                        (_sl - S(68), _scy + S(18))],
                       fill=ink, width=max(2, S(4)))
        for ln in _blines:
            d.text((fx0 + S(60), ty), ln, font=bf, fill=ink)
            ty += S(62)
        # Doodle strip: star, check-circle, arrow — plain line
        # drawings, no meaning claimed.
        import math as _math2
        _dy = fy1 - S(96)
        _scx = [int(W * 0.25), int(W * 0.50), int(W * 0.75)]
        _pts = []
        for _k in range(5):
            _a = -_math2.pi / 2 + _k * 2 * _math2.pi / 5
            _pts.append((_scx[0] + S(34) * _math2.cos(_a),
                         _dy + S(34) * _math2.sin(_a)))
            _a2 = -_math2.pi / 2 + (_k + 0.5) * 2 * _math2.pi / 5
            _pts.append((_scx[0] + S(15) * _math2.cos(_a2),
                         _dy + S(15) * _math2.sin(_a2)))
        for _k in range(10):
            _sk(_pts[_k][0], _pts[_k][1],
                _pts[(_k + 1) % 10][0], _pts[(_k + 1) % 10][1], p)
        for _k in range(12):
            _a0 = _k * 2 * _math2.pi / 12
            _a1 = (_k + 1) * 2 * _math2.pi / 12
            _sk(_scx[1] + S(32) * _math2.cos(_a0),
                _dy + S(32) * _math2.sin(_a0),
                _scx[1] + S(32) * _math2.cos(_a1),
                _dy + S(32) * _math2.sin(_a1), p)
        _sk(_scx[1] - S(14), _dy, _scx[1] - S(2), _dy + S(14), p)
        _sk(_scx[1] - S(2), _dy + S(14), _scx[1] + S(18), _dy - S(14), p)
        _sk(_scx[2] - S(40), _dy, _scx[2] + S(30), _dy, p)
        d.line([(_scx[2] + S(30), _dy),
                (_scx[2] + S(8), _dy - S(16))],
               fill=ink, width=max(2, S(4)))
        d.line([(_scx[2] + S(30), _dy),
                (_scx[2] + S(8), _dy + S(16))],
               fill=ink, width=max(2, S(4)))
        # Sketch annotations: highlight words, small caps with a
        # hand underline, tucked under the frame.
        ann = [w for w in sorted(hl_set)][:3]
        ay = fy1 + S(44)
        for _i, _w in enumerate(ann):
            _ax = S(80) + _i * S(330)
            _af = _f(S(30))
            d.text((_ax, ay), _w.upper(), font=_af, fill=ink)
            _wb = d.textbbox((0, 0), _w.upper(), font=_af)
            _sk(_ax, ay + (_wb[3] - _wb[1]) + S(10),
                _ax + (_wb[2] - _wb[0]), ay + (_wb[3] - _wb[1]) + S(10),
                p, wdt=max(1, S(3)))
        ft = "W H O   T A U G H T   U S"
        ff = _f(S(30))
        fbb = d.textbbox((0, 0), ft, font=ff)
        d.text(((W - (fbb[2] - fbb[0])) // 2, int(H * 0.905)),
               ft, font=ff, fill=(110, 105, 95))

    elif style == "split_screen_vs":
        # Two contrasting sides, VS divider circle in the middle.
        # Left = first half of the line, right = second half;
        # big texts are the style's two real stats/keywords.
        mid = W // 2
        d.rectangle([0, 0, mid, H], fill=(48, 22, 26))
        d.rectangle([mid, 0, W, H], fill=(20, 34, 52))
        d.line([(mid, int(H * 0.14)), (mid, int(H * 0.80))],
               fill=acc, width=max(2, S(6)))
        words = str(main_text or "").split()
        half = max(1, len(words) // 2)
        left_txt, right_txt = " ".join(words[:half]), " ".join(words[half:])
        left_big = str(stat_text or "").strip() or \
            (words[0].upper() if words else "A")
        right_big = (sorted(hl_set)[0].upper() if hl_set else "") or \
            (words[half].upper() if len(words) > half else "B")
        # Content block is vertically centered in the
        # 0.16-0.80H band (top-anchored text left the lower
        # half of both panels empty); the VS circle sits at
        # the block's vertical middle.
        _sf = _f(S(40))
        # Big/small text must clear the VS circle: wrap/fit to
        # the panel width minus the circle's intrusion.
        _clear = S(160)
        _left_lines = _wrap(left_txt, _sf, (mid - S(48)) - S(48) - _clear,
                            max_lines=6)
        _right_lines = _wrap(right_txt, _sf, (W - S(48)) - (mid + S(48)) - _clear,
                             max_lines=6)
        _nlines = max(len(_left_lines), len(_right_lines))
        _big_h = S(110)
        _block_h = _big_h + S(60) + _nlines * S(56)
        _band_top, _band_h = int(H * 0.16), int(H * 0.64)
        _by = _band_top + max(0, (_band_h - _block_h) // 2)
        for _side, (_x0, _x1) in enumerate(((S(48), mid - S(48)),
                                            (mid + S(48), W - S(48)))):
            _cx = (_x0 + _x1) // 2
            _lab = "SIDE A" if _side == 0 else "SIDE B"
            _lf = _fit(_lab, S(32), _x1 - _x0)
            _lb = d.textbbox((0, 0), _lab, font=_lf)
            d.text((_cx - (_lb[2] - _lb[0]) // 2, S(150)), _lab,
                   font=_lf, fill=acc)
            _big = left_big if _side == 0 else right_big
            _bf = _fit(_big, S(110), (_x1 - _x0) - _clear)
            _bb = d.textbbox((0, 0), _big, font=_bf)
            d.text((_cx - (_bb[2] - _bb[0]) // 2 - _bb[0], _by),
                   _big, font=_bf,
                   fill=fg if _side == 0 else acc)
            _lines = _left_lines if _side == 0 else _right_lines
            _ty = _by + (_bb[3] - _bb[1]) + S(60)
            for ln in _lines:
                _lb2 = d.textbbox((0, 0), ln, font=_sf)
                d.text((_cx - (_lb2[2] - _lb2[0]) // 2, _ty), ln,
                       font=_sf, fill=fg)
                _ty += S(56)
        # VS divider circle over the split.
        _vc = (mid, _by + _big_h // 2)
        _vr = S(92)
        d.ellipse([_vc[0] - _vr, _vc[1] - _vr, _vc[0] + _vr,
                   _vc[1] + _vr], fill=acc)
        _vf = _f(S(58))
        _vb = d.textbbox((0, 0), "VS", font=_vf)
        d.text((_vc[0] - (_vb[2] - _vb[0]) // 2 - _vb[0],
                _vc[1] - (_vb[3] - _vb[1]) // 2 - _vb[1]),
               "VS", font=_vf, fill=(18, 20, 28))
        ft = "W H O   T A U G H T   U S"
        ff = _f(S(30))
        fbb = d.textbbox((0, 0), ft, font=ff)
        d.text(((W - (fbb[2] - fbb[0])) // 2, int(H * 0.905)),
               ft, font=ff, fill=acc)

    elif style == "search_headline":
        # Typed query bar, red LIVE headline ticker, two result
        # cards: headline + snippet, then the big stat card.
        pt = str(pill or "SEARCH").upper()
        d.text((S(66), S(96)), pt,
               font=_fit(pt, S(34), W - S(132)), fill=acc)
        bx0, by0, bx1, by1 = S(64), int(H * 0.15), W - S(64), int(H * 0.15) + S(110)
        d.rounded_rectangle([bx0, by0, bx1, by1], radius=S(55),
                            fill=(28, 36, 52, 255), outline=acc,
                            width=max(2, S(3)))
        _mx, _my = bx0 + S(64), (by0 + by1) // 2
        d.ellipse([_mx - S(22), _my - S(22), _mx + S(22), _my + S(22)],
                  outline=(200, 210, 225), width=max(2, S(4)))
        d.line([(_mx + S(16), _my + S(16)), (_mx + S(34), _my + S(34))],
               fill=(200, 210, 225), width=max(2, S(5)))
        query = str(title or "").strip()
        qf = _fit(query, S(46), (bx1 - bx0) - S(220))
        qbb = d.textbbox((0, 0), query, font=qf)
        d.text((bx0 + S(120), (by0 + by1) // 2 - (qbb[3] - qbb[1]) // 2 - qbb[1]),
               query, font=qf, fill=fg)
        d.text((bx0 + S(120) + (qbb[2] - qbb[0]) + S(8),
                (by0 + by1) // 2 - (qbb[3] - qbb[1]) // 2 - qbb[1]),
               "|", font=qf, fill=acc)
        # Headline ticker: red LIVE strip, first words of the line.
        ty0, ty1 = int(H * 0.265), int(H * 0.265) + S(84)
        d.rectangle([0, ty0, W, ty1], fill=(198, 52, 46))
        d.ellipse([S(64), (ty0 + ty1) // 2 - S(12),
                   S(64) + S(24), (ty0 + ty1) // 2 + S(12)],
                  fill=(255, 255, 255))
        d.text((S(104), (ty0 + ty1) // 2 - S(22)), "LIVE",
               font=_f(S(34)), fill=(255, 255, 255))
        tick = " ".join(str(main_text or "").split()[:7]).upper()
        d.text((S(230), (ty0 + ty1) // 2 - S(24)),
               tick, font=_fit(tick, S(38), W - S(300)),
               fill=(255, 255, 255))
        words = str(main_text or "").split()
        head = " ".join(words[:6])
        snip = " ".join(words[6:])
        c1y0, c1y1 = int(H * 0.375), int(H * 0.575)
        d.rounded_rectangle([S(64), c1y0, W - S(64), c1y1],
                            radius=S(24), fill=(28, 36, 52, 255),
                            outline=(70, 90, 125), width=max(2, S(2)))
        _hsz = S(52)
        hf = _f(_hsz)
        hlines = _wrap(head, hf, W - S(240), max_lines=2)
        while len(hlines) > 2 and _hsz > S(34):
            _hsz -= 4
            hf = _f(_hsz)
            hlines = _wrap(head, hf, W - S(240), max_lines=2)
        hy = c1y0 + S(40)
        for ln in hlines:
            d.text((S(112), hy), ln, font=hf, fill=fg)
            hy += S(68)
        # Gold rule separates the headline from its snippet.
        d.line([(S(112), hy + S(6)), (S(112) + S(120), hy + S(6))],
               fill=acc, width=max(2, S(4)))
        hy += S(28)
        sf = _f(S(38))
        for ln in _wrap(snip, sf, W - S(240), max_lines=3):
            d.text((S(112), hy), ln, font=sf, fill=(170, 180, 195))
            hy += S(52)
        c2y0, c2y1 = int(H * 0.60), int(H * 0.79)
        d.rounded_rectangle([S(64), c2y0, W - S(64), c2y1],
                            radius=S(24), fill=(28, 36, 52, 255),
                            outline=acc, width=max(2, S(3)))
        stat = str(stat_text or "").strip()
        if stat:
            stf = _fit(stat, S(110), W - S(280))
            sbb = d.textbbox((0, 0), stat, font=stf)
            # Stat + label block centered in the card (it sat
            # high with the card's lower half empty).
            _lab = str(pill or "TOP RESULT").upper()
            _lf2 = _fit(_lab, S(30), W - S(224))
            _lbb = d.textbbox((0, 0), _lab, font=_lf2)
            _bh = (sbb[3] - sbb[1]) + S(24) + (_lbb[3] - _lbb[1])
            _sy = c2y0 + ((c2y1 - c2y0) - _bh) // 2
            d.text(((W - (sbb[2] - sbb[0])) // 2, _sy - sbb[1]),
                   stat, font=stf, fill=acc)
            d.text(((W - (_lbb[2] - _lbb[0])) // 2,
                    _sy + (sbb[3] - sbb[1]) + S(24) - _lbb[1]),
                   _lab, font=_lf2, fill=(170, 180, 195))
        else:
            bf = _f(S(44))
            for ln in _wrap(main_text, bf, W - S(240), max_lines=3):
                d.text((S(112), c2y0 + S(44)), ln, font=bf, fill=fg)
                c2y0 += S(60)
        ft = "W H O   T A U G H T   U S"
        ff = _f(S(30))
        fbb = d.textbbox((0, 0), ft, font=ff)
        d.text(((W - (fbb[2] - fbb[0])) // 2, int(H * 0.905)),
               ft, font=ff, fill=(140, 155, 175))

    else:  # unknown footage-free style: motion_explainer fallback
        for gx in range(S(60), W - S(40), S(72)):
            for gy in range(S(60), H - S(40), S(72)):
                r0 = max(1, S(2))
                d.ellipse([gx - r0, gy - r0, gx + r0, gy + r0], fill=(90, 120, 175, 48))
        cx0, cy0, cx1, cy1 = S(68), int(H * 0.19), W - S(68), int(H * 0.71)
        pad = S(48)
        inner_w = (cx1 - cx0) - 2 * pad
        d.rounded_rectangle([cx0, cy0, cx1, cy1], radius=S(34),
                            fill=(24, 32, 52, 235), outline=(acc[0], acc[1], acc[2], 145), width=max(2, S(3)))
        pt = str(pill or "DATA BREAKDOWN").upper()
        d.text((cx0 + pad, cy0 + S(44)), pt, font=_fit(pt, S(32), inner_w), fill=acc)
        ty = cy0 + S(112)
        if stat_text:
            sf = _fit(str(stat_text), S(142), inner_w)
            sbb = d.textbbox((0, 0), str(stat_text), font=sf)
            col = dng if any(k in str(main_text).lower() for k in ("kill", "death", "cancer", "risk", "rape", "crash")) else acc
            d.text((cx0 + pad, ty), str(stat_text), font=sf, fill=col)
            ty += (sbb[3] - sbb[1]) + S(38)
            bh = S(20)
            d.rounded_rectangle([cx0 + pad, ty, cx1 - pad, ty + bh], radius=bh // 2, fill=(45, 58, 86, 255))
            d.rounded_rectangle([cx0 + pad, ty, cx0 + pad + int(inner_w * min(1.0, max(0.25, p))), ty + bh],
                                radius=bh // 2, fill=col)
            ty += bh + S(44)
        bf = _f(S(48))
        for ln in _wrap(main_text, bf, inner_w, max_lines=5):
            d.text((cx0 + pad, ty), ln, font=bf, fill=fg)
            ty += S(66)

    return im
