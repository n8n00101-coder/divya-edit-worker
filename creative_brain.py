"""Deterministic Creative Director Brain for Julie.

Gives ANY model (even small/free chat models) concrete, pro-grade video
editing decisions without needing an expensive vision/frontier LLM:
- 6 complete visual styles: 3 footage-based + 3 footage-free
  Footage:      documentary, cinematic_dark, hybrid_reel
  Footage-free: motion_explainer, kinetic_type, paper_evidence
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

    else:  # motion_explainer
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
