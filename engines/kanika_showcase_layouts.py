#!/usr/bin/env python3
"""showcase_layouts — parametric arc / wheel / slider card motion (original).

Gap closed: MOVO-style Arc/Wheel/Slider presets (patterns only, own code).
WHERE TO USE: showcase moment — logo/feature cards, product carousel,
hook visual, "styles in this app" beat. Cards are config: {label, sub,
colour} or {image: path}. Count / radius / speed are parameters.

API: render(cfg, t, dur)  cfg: {preset: arc|wheel|slider, cards, title,
     radius, speed, card_w, card_h}
"""
import math
from PIL import Image, ImageDraw
from engines.kanika_common import (W, H, CREAM, PAPER, INK, RED, GOLD, MUTED, LINE, bg,
                     header, footer, font, fit, ctext, tracked, clamp, eo,
                     eio, seg, mix, hexc, soft_shadow)

DEFAULT_CARDS = [
    {"label": "HOOK", "sub": "first 3 seconds", "colour": "#C8281E"},
    {"label": "STORY", "sub": "one clear line", "colour": "#1A1712"},
    {"label": "TYPE", "sub": "hero words", "colour": "#C49A3C"},
    {"label": "SOUND", "sub": "beat + voice", "colour": "#5A6B4F"},
    {"label": "CTA", "sub": "one action", "colour": "#31456B"},
    {"label": "LOOP", "sub": "watch again", "colour": "#7A3B4F"},
]

_card_cache = {}
def _card(card, cw, ch, active=False):
    key = (card.get("label"), card.get("sub"), card.get("colour"),
           card.get("image"), cw, ch, active)
    if key in _card_cache: return _card_cache[key].copy()
    img = _make_card(card, cw, ch, active)
    _card_cache[key] = img
    return img.copy()

def _make_card(card, cw, ch, active=False):
    img = Image.new("RGBA", (cw, ch), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    col = hexc(card.get("colour"), INK)
    d.rounded_rectangle([0, 0, cw - 1, ch - 1], radius=30, fill=PAPER + (255,),
                        outline=col + (255,) if active else LINE + (255,),
                        width=5 if active else 2)
    if card.get("image"):
        im = Image.open(card["image"]).convert("RGB")
        im = im.resize((cw - 36, ch - 170))
        img.paste(im, (18, 18))
    else:
        d.ellipse([cw/2 - 52, 64, cw/2 + 52, 168], fill=col + (255,))
        ctext(d, cw/2, 116, card["label"][:1], font(64, "cinzel"), PAPER)
    f = fit(d, card["label"], cw - 60, 58, "anton")
    ctext(d, cw/2, ch - 118, card["label"], f, INK)
    ctext(d, cw/2, ch - 58, card.get("sub", ""), font(30, "playfair"), MUTED)
    return img

_xform_cache = {}
def _paste_rot(base, sprite, cx, cy, angle, scale=1.0, key=None):
    ck = (key, round(angle * 2) / 2, round(scale * 24) / 24) if key else None
    if ck and ck in _xform_cache:
        sprite = _xform_cache[ck]
    else:
        if scale != 1.0:
            sprite = sprite.resize((int(sprite.width * scale),
                                    int(sprite.height * scale)), Image.BILINEAR)
        if angle:
            sprite = sprite.rotate(angle, expand=True, resample=Image.BILINEAR)
        if ck:
            if len(_xform_cache) > 70: _xform_cache.clear()
            _xform_cache[ck] = sprite
    base.paste(sprite, (int(cx - sprite.width/2), int(cy - sprite.height/2)), sprite)

def render(cfg, t, dur):
    preset = cfg.get("preset", "arc")
    cards = cfg.get("cards", DEFAULT_CARDS)
    cw, ch = cfg.get("card_w", 340), cfg.get("card_h", 460)
    speed = cfg.get("speed", 1.0)
    img = bg(); header(img, cfg.get("eyebrow", "Showcase layouts"), cfg.get("index", "03"))
    d = ImageDraw.Draw(img)
    title = cfg.get("title", preset.upper())
    f = fit(d, title, 880, 110, "anton")
    p = eo(seg(t, 0.05, 0.6))
    ctext(d, W/2, 420 - (1 - p) * 40, title, f, INK)
    tracked(d, W/2, 512, cfg.get("sub", "cards in motion").upper(),
            font(26, "montserrat"), MUTED, 8, "center")
    enter = eo(seg(t, 0.25, 0.9))
    n = len(cards)

    if preset == "arc":
        cw = min(cw, 300); ch = int(ch * 0.92)
        # cards fan along a shallow arc, slow sway; centre card largest
        R = cfg.get("radius", 1020); spread = cfg.get("spread", 0.6)
        sway = math.sin(t * 0.7 * speed) * 0.05
        order = sorted(range(n), key=lambda i: abs(i - (n - 1) / 2), reverse=True)
        for i in order:
            u = (i - (n - 1) / 2) / max(1, (n - 1) / 2)      # -1..1
            ang = u * spread + sway
            cx = W/2 + math.sin(ang) * R
            cy = 1760 - math.cos(ang) * R + (1 - enter) * 260
            scale = (1 - abs(u) * 0.22) * (0.7 + 0.3 * enter)
            _paste_rot(img, _card(cards[i], cw, ch, abs(u) < 0.2),
                       cx, cy, -math.degrees(ang) * 0.55, scale, key=('arc', i, abs(u) < 0.2, cw))
    elif preset == "wheel":
        # cards orbit a big wheel; top card upright-ish & highlighted
        R = cfg.get("radius", 375); cx0, cy0 = W/2, 1190
        d.ellipse([cx0 - R, cy0 - R, cx0 + R, cy0 + R], outline=LINE, width=2)
        base_ang = -math.pi/2 + t * 0.42 * speed
        items = []
        for i in range(n):
            a = base_ang + i * 2 * math.pi / n
            items.append((math.sin(a), i, a))
        for depth, i, a in sorted(items):
            cx = cx0 + math.cos(a) * R; cy = cy0 + math.sin(a) * R
            scale = (0.54 + 0.26 * (depth + 1) / 2) * (0.7 + 0.3 * enter)
            _paste_rot(img, _card(cards[i], cw, ch, depth > 0.85),
                       cx, cy, -math.degrees(a + math.pi/2) * 0.14, scale, key=('wheel', i, depth > 0.85, cw))
        ctext(d, cx0, cy0, "✳", font(72, "cinzel"), GOLD)
    else:  # slider — horizontal track, eased snap between cards, dots
        step_t = cfg.get("step_time", 1.15)
        pos = t / step_t
        i0 = int(pos) % n; frac = eio(clamp((pos - int(pos)) / 0.45))
        cur = i0 + frac
        for k in range(-2, 3):
            i = (round(cur) + k) % n
            off = (round(cur) + k) - cur
            cx = W/2 + off * (cw + 64)
            scale = (1 - min(abs(off), 1.6) * 0.16) * (0.7 + 0.3 * enter)
            cy = 1160 + abs(off) * 46 + (1 - enter) * 200
            if abs(off) < 0.5:
                from PIL import ImageFilter as _F
                sh = Image.new("RGBA", (int(cw*scale)+60, int(ch*scale)+60), (0,0,0,0))
                ImageDraw.Draw(sh).rounded_rectangle([30,30,sh.width-30,sh.height-30],
                    radius=30, fill=(60,48,30,60))
                sh = sh.filter(_F.GaussianBlur(18))
                img.paste(sh, (int(cx-sh.width/2), int(cy-sh.height/2+16)), sh)
            _paste_rot(img, _card(cards[i], cw, ch, abs(off) < 0.5),
                       cx, cy, off * -4, scale, key=('slider', i, abs(off) < 0.5, cw))
        for i in range(n):
            cx = W/2 + (i - (n - 1) / 2) * 36
            d.ellipse([cx - 6, 1530 - 6, cx + 6, 1530 + 6],
                      fill=RED if i == round(cur) % n else LINE)
    footer(img, f"{preset} preset · count {n} · radius/speed parametric")
    return img
