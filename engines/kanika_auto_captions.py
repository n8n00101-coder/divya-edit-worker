#!/usr/bin/env python3
"""auto_captions — word-timing karaoke captions (original engine).

Gap closed: VideoCaptions.ai-style animated captions, ours, free, no watermark.
WHERE TO USE: every talking / voiceover reel; hook punchline emphasis;
Telugu / Romanized-Telugu / Hinglish lines (Hind Guntur + Noto Serif Telugu,
libraqm shaping). Safe zone: captions sit y 1180–1560 (above IG UI), never
under the bottom 340px or top 240px.

API:
  words_from_text(text, start, end) -> [{word,start,end}]  (even split;
      swap in Whisper word timestamps with the same shape for real VO)
  render(cfg, t, dur) -> Image   cfg: {style, words|text, accent, eyebrow}
Styles: "hormozi-pop" | "minimal-serif" | "behind-subject"
"""
from PIL import Image, ImageDraw
from engines.kanika_common import (W, H, CREAM, INK, RED, GOLD, MUTED, bg, header, footer,
                     font, tw, fit, ctext, tracked, clamp, eo, eback, seg, mix)

SAFE_TOP, SAFE_BOT = 240, H - 340          # IG/TikTok UI-safe band
CAP_Y = 1090                                # default caption centre

def words_from_text(text, start=0.0, end=3.0):
    ws = text.split(); n = max(1, len(ws)); step = (end - start) / n
    return [{"word": w, "start": start + i * step,
             "end": start + (i + 1) * step} for i, w in enumerate(ws)]

def _active(words, t):
    for i, w in enumerate(words):
        if w["start"] <= t < w["end"]: return i
    return len(words) - 1 if t >= words[-1]["end"] else -1

def _wrap(d, words, f, max_w=880, upper=False):
    lines, cur = [], []
    for i, w in enumerate(words):
        trial = " ".join(words[j]["word"] for j in cur + [i])
        if upper: trial = trial.upper()
        if cur and tw(d, trial, f) > max_w:
            lines.append(cur); cur = [i]
        else:
            cur.append(i)
    if cur: lines.append(cur)
    return lines

def _hormozi(img, cfg, t, words):
    """Big Archivo Black, active word pops red on a slight scale, rest ink."""
    d = ImageDraw.Draw(img)
    f = font(98, "archivo_black")  # wraps to 2 lines; measure UPPERCASE
    act = _active(words, t)
    lines = _wrap(d, words, f, 880, upper=True)
    lh = int(f.size * 1.22); y = CAP_Y - lh * (len(lines) - 1) / 2
    for line in lines:
        widths = [tw(d, words[i]["word"].upper(), f) for i in line]
        x = W / 2 - (sum(widths) + 36 * (len(line) - 1)) / 2
        for i, wch in zip(line, widths):
            w = words[i]
            if t < w["start"] - 0.05:
                x += wch + 36; continue
            p = seg(t, w["start"], 0.16)
            if i == act:
                fs = font(int(f.size * (1 + 0.06 * eback(p))), "archivo_black")
                ctext(d, x + wch / 2, y, w["word"].upper(), fs, RED)
            else:
                ctext(d, x + wch / 2, y, w["word"].upper(), f,
                      INK if t >= w["start"] else mix(INK, CREAM, 0.55))
            x += wch + 36
        y += lh
    # thin progress hairline under captions (not a bar)
    p = clamp((t - words[0]["start"]) / max(0.01, words[-1]["end"] - words[0]["start"]))
    d.line([W/2 - 160, CAP_Y + lh * len(lines) / 2 + 56,
            W/2 - 160 + 320 * p, CAP_Y + lh * len(lines) / 2 + 56],
           fill=GOLD, width=4)

def _minimal_serif(img, cfg, t, words):
    """Editorial: Playfair italic line, active word ink, others muted;
    one accent word in red serif italic, larger. Telugu-safe font switch."""
    d = ImageDraw.Draw(img)
    text = " ".join(w["word"] for w in words)
    telugu = any("\u0c00" <= ch <= "\u0c7f" for ch in text)
    kind = "noto_te" if telugu else "playfair"
    accent = cfg.get("accent_word", "").lower()
    f = font(96 if telugu else 100, kind)  # wraps, stays hero-size
    act = _active(words, t)
    lines = _wrap(d, words, f, 800)
    lh = int(f.size * 1.3); y = CAP_Y - lh * (len(lines) - 1) / 2
    for line in lines:
        widths = [tw(d, words[i]["word"], f) for i in line]
        x = W / 2 - (sum(widths) + 22 * (len(line) - 1)) / 2
        for i, wch in zip(line, widths):
            w = words[i]; p = eo(seg(t, w["start"], 0.3))
            is_acc = w["word"].strip(".,!").lower() == accent
            col = RED if is_acc else (INK if i <= act else mix(MUTED, CREAM, 0.35))
            col = mix(CREAM, col, p) if t >= w["start"] else mix(MUTED, CREAM, 0.6)
            ff = font(int(f.size * 1.12), kind) if is_acc else f
            ctext(d, x + wch / 2, y + (1 - p) * 18, w["word"], ff, col)
            x += wch + 22
        y += lh

def _behind_subject(img, cfg, t, words):
    """Huge word BEHIND an abstract subject silhouette (arch + head disc).
    In production swap silhouette for a matted subject PNG (alpha) — same API:
    cfg['subject_png'] path with transparency, pasted after the word."""
    d = ImageDraw.Draw(img)
    act = max(0, _active(words, t))
    word = cfg.get("big_word", words[act]["word"]).upper()
    p = eo(seg(t, words[act]["start"], 0.35))
    f = fit(d, word, 960, 300, "anton")
    col = mix(CREAM, RED if act % 2 else INK, 0.92)
    ctext(d, W / 2, 900 + (1 - p) * 60, word, f, col)
    # subject: warm arch + head (placeholder matte)
    subj = cfg.get("subject_png")
    if subj:
        s = Image.open(subj).convert("RGBA")
        s.thumbnail((760, 1150)); img.paste(s, ((W - s.width)//2, H - s.height - 120), s)
    else:
        d.rounded_rectangle([W/2 - 265, 1010, W/2 + 265, H - 90],
                            radius=265, fill=(62, 52, 40))
        d.ellipse([W/2 - 150, 760, W/2 + 150, 1060], fill=(88, 70, 52))
        d.ellipse([W/2 - 150, 760, W/2 + 150, 1060], outline=GOLD, width=3)
    # small live caption line stays in safe zone, above subject base
    line = " ".join(w["word"] for w in words)
    f2 = fit(d, line.upper(), 500, 40, "montserrat")
    ctext(d, W/2, H - 210, line.upper(), f2, CREAM)

STYLES = {"hormozi-pop": _hormozi, "minimal-serif": _minimal_serif,
          "behind-subject": _behind_subject}

def render(cfg, t, dur):
    img = bg(); header(img, cfg.get("eyebrow", "Auto captions"), cfg.get("index", "01"))
    style = cfg.get("style", "hormozi-pop")
    words = cfg.get("words") or words_from_text(
        cfg.get("text", "your words land here"), 0.35, dur - 0.5)
    if style != "behind-subject":
        # one quiet focal above captions: small red dot + rule, lots of air
        d = ImageDraw.Draw(img)
        p = eo(seg(t, 0.1, 0.6))
        d.ellipse([W/2 - 9, 640 - 9, W/2 + 9, 640 + 9], fill=RED)
        d.line([W/2, 670, W/2, 670 + 210 * p], fill=(205, 195, 172), width=2)
    STYLES[style](img, cfg, t, words)
    footer(img, style.replace("-", " · "))
    return img
