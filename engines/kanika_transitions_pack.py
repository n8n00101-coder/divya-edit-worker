#!/usr/bin/env python3
"""transitions_pack — reusable scene transitions (original functions).

Gap closed: Mixkit/Swishy-style transition pack, ours. (TransitionHook
clips stay HELD for reuse — these recreate the *ideas* originally.)
WHERE TO USE: between scenes/beats; whip on energy cuts, sweep on chapter
change, scale-dive into a detail, match-cut zoom on same-word cuts,
paper tear for paper/documentary styles.

API: apply(name, img_a, img_b, p) -> Image   p 0..1 (a -> b)
     render(cfg, t, dur)  demo: cycles transitions between word cards.
"""
import math, random
from PIL import Image, ImageDraw, ImageFilter
from engines.kanika_common import (W, H, CREAM, INK, RED, GOLD, MUTED, bg, header, footer,
                     font, fit, ctext, tracked, clamp, eo, eio, seg, mix)

def _whip_blur(a, b, p):
    """Horizontal whip: a streaks out left, b streaks in, motion blur peak mid."""
    img = Image.new("RGB", (W, H), CREAM)
    blur = int(46 * math.sin(p * math.pi))
    for src, off in ((a, -int(eio(p) * W * 1.15)),
                     (b, int((1 - eio(p)) * W * 1.15))):
        s = src.filter(ImageFilter.GaussianBlur(blur)) if blur > 2 else src
        # horizontal streak: squash-blur via resize trick
        if blur > 2:
            s = s.resize((max(8, W // 6), H)).resize((W, H))
        img.paste(s, (off, 0))
    return img

def _scale_dive(a, b, p):
    """Dive through a (scale up + fade) into b settling from slight zoom."""
    q = eio(p)
    img = b.copy()
    zb = 1.22 - 0.22 * q
    bb = b.resize((int(W * zb), int(H * zb)), Image.LANCZOS)
    img.paste(bb, (int((W - bb.width)/2), int((H - bb.height)/2)))
    za = 1 + 1.5 * q
    aa = a.resize((int(W * za), int(H * za)), Image.LANCZOS).convert("RGBA")
    aa.putalpha(int(255 * (1 - q)))
    img.paste(aa, (int((W - aa.width)/2), int((H - aa.height)/2)), aa)
    return img

def _colour_sweep(a, b, p, colour=RED):
    """Colour panel sweeps across, swapping a->b underneath its trailing edge."""
    q = eio(p); img = a.copy() if q < 0.5 else b.copy()
    d = ImageDraw.Draw(img)
    edge = -W * 0.35 + q * W * 1.7
    slant = 190
    d.polygon([(edge, 0), (edge + W * 0.42, 0),
               (edge + W * 0.42 - slant, H), (edge - slant, H)], fill=colour)
    d.polygon([(edge + W * 0.42, 0), (edge + W * 0.42 + 26, 0),
               (edge + W * 0.42 + 26 - slant, H), (edge + W * 0.42 - slant, H)],
              fill=GOLD)
    return img

def _match_cut_zoom(a, b, p):
    """Same focal word: quick punch-in on a, land on b at matched scale."""
    q = eio(p)
    z = 1 + 0.55 * math.sin(q * math.pi * 0.5) if q < 0.5 else \
        1.55 - 0.55 * eio((q - 0.5) * 2)
    src = a if q < 0.5 else b
    s = src.resize((int(W * z), int(H * z)), Image.LANCZOS)
    return s.crop((int((s.width - W)/2), int((s.height - H)/2),
                   int((s.width - W)/2) + W, int((s.height - H)/2) + H))

def _paper_tear(a, b, p, seed=5):
    """a tears along a jagged diagonal; halves slide apart revealing b."""
    rng = random.Random(seed)
    pts, y = [], -60
    while y < H + 60:
        pts.append((W * 0.5 + rng.uniform(-70, 70) + (y / H - 0.5) * 160, y))
        y += rng.uniform(90, 170)
    img = b.copy(); q = eio(p)
    for side in (0, 1):
        mask = Image.new("L", (W, H), 0); md = ImageDraw.Draw(mask)
        poly = pts + ([(-80, H + 80), (-80, -80)] if side == 0
                      else [(W + 80, H + 80), (W + 80, -80)])
        md.polygon(poly, fill=255)
        half = a.copy(); half.putalpha(mask)
        # torn white edge
        ed = ImageDraw.Draw(half)
        ed.line(pts, fill=(255, 252, 244, 255), width=7)
        off = int(q * W * 0.85) * (-1 if side == 0 else 1)
        img.paste(half, (off, int(q * 60) * (1 if side else -1)), half)
    return img

TRANSITIONS = {"whip-blur": _whip_blur, "scale-dive": _scale_dive,
               "colour-sweep": _colour_sweep, "match-cut-zoom": _match_cut_zoom,
               "paper-tear": _paper_tear}

def apply(name, img_a, img_b, p):
    return TRANSITIONS[name](img_a, img_b, clamp(p))

_tcard_cache = {}
def _card(word, sub, dark=False):
    key = (word, sub, dark)
    if key in _tcard_cache: return _tcard_cache[key].copy()
    img = _make_card(word, sub, dark)
    _tcard_cache[key] = img
    return img.copy()

def _make_card(word, sub, dark=False):
    img = bg(INK if dark else CREAM, seed=23 if dark else 11)
    d = ImageDraw.Draw(img)
    f = fit(d, word, 800, 215, "anton")
    ctext(d, W/2, H/2 - 60, word, f, CREAM if dark else INK)
    tracked(d, W/2, H/2 + 130, sub.upper(), font(28, "montserrat"),
            GOLD if dark else MUTED, 9, "center")
    d.ellipse([W/2 - 8, H/2 - 300, W/2 + 8, H/2 - 284], fill=RED)
    return img

def render(cfg, t, dur):
    names = cfg.get("transitions", list(TRANSITIONS))
    words = cfg.get("words", ["BEFORE", "AFTER", "DEEPER", "CHAPTER",
                              "SAME WORD", "NEW PAGE"])
    per = dur / len(names)
    idx = min(len(names) - 1, int(t / per)); lt = t - idx * per
    a = _card(words[idx], "scene " + str(idx + 1), dark=(idx % 2 == 1))
    b = _card(words[idx + 1], "scene " + str(idx + 2), dark=((idx + 1) % 2 == 1))
    hold, trans = per * 0.42, per * 0.58
    if lt < hold:
        img = a
    else:
        img = apply(names[idx], a, b, seg(lt, hold, trans))
    dark = sum(img.getpixel((90, 150))) < 300
    header(img, cfg.get("eyebrow", "Transitions pack"), cfg.get("index", "05"), dark=dark)
    footer(img, names[idx].replace("-", " · "), dark=dark)
    return img
