#!/usr/bin/env python3
"""animated_icons — drawn vector-style icons, animated (original artwork).

Gap closed: Lordicon/Icons8-style animated icons without attribution debt.
WHERE TO USE: feature-list beats beside captions, CTA moment (bell/heart),
success tick, chart-up proof beat. Transparent-ready: draw_icon() returns
RGBA sprite -> save PNG sequence / ProRes 4444 for overlay use, or render()
composites on-scene.

API:
  draw_icon(name, size, p, colour) -> RGBA Image   p = 0..1 draw-on progress
  render(cfg, t, dur)  cfg: {icons: [names], labels, eyebrow}
Icons: check, arrow, play, heart, bell, chart-up
"""
import math
from PIL import Image, ImageDraw
from engines.kanika_common import (W, H, CREAM, PAPER, INK, RED, GOLD, MUTED, LINE, bg,
                     header, footer, font, ctext, tracked, clamp, eo, eback,
                     seg, mix, hexc)

SS = 3  # supersample for clean vector edges

def _polyline(d, pts, fill, width):
    d.line(pts, fill=fill, width=width, joint="curve")
    for x, y in (pts[0], pts[-1]):
        r = width / 2; d.ellipse([x - r, y - r, x + r, y + r], fill=fill)

def _partial(pts, p):
    """First p fraction (by length) of a polyline."""
    segs = [math.dist(pts[i], pts[i+1]) for i in range(len(pts) - 1)]
    total = sum(segs); want = total * clamp(p); out = [pts[0]]
    for i, s in enumerate(segs):
        if want >= s:
            out.append(pts[i+1]); want -= s
        else:
            u = want / s if s else 0
            out.append((pts[i][0] + (pts[i+1][0]-pts[i][0]) * u,
                        pts[i][1] + (pts[i+1][1]-pts[i][1]) * u)); break
    return out

_icon_cache = {}
def draw_icon(name, size=300, p=1.0, colour=INK, accent=RED):
    key = (name, size, round(p * 40) / 40, colour, accent)
    if key in _icon_cache: return _icon_cache[key].copy()
    img = _draw_icon(name, size, key[2], colour, accent)
    if len(_icon_cache) > 90: _icon_cache.clear()
    _icon_cache[key] = img
    return img.copy()

def _draw_icon(name, size=300, p=1.0, colour=INK, accent=RED):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    lw = int(s * 0.075); c = colour + (255,); a = accent + (255,)
    u = s / 100.0  # design units 0..100
    pop = eback(clamp(p / 0.35)) if p < 1 else 1.0
    if name == "check":
        d.ellipse([8*u, 8*u, 92*u, 92*u], outline=c, width=lw)
        pts = [(30*u, 52*u), (45*u, 67*u), (72*u, 34*u)]
        _polyline(d, _partial(pts, seg(p, 0.25, 0.55)), a, lw)
    elif name == "arrow":
        pts = [(16*u, 50*u), (76*u, 50*u)]
        _polyline(d, _partial(pts, seg(p, 0, 0.55)), c, lw)
        hp = eo(seg(p, 0.5, 0.4))
        if hp > 0:
            _polyline(d, [(58*u, 30*u), (80*u, 50*u), (58*u, 70*u)], a, lw)
    elif name == "play":
        d.ellipse([8*u, 8*u, 92*u, 92*u], fill=c)
        r = 1.0
        tri = [(42*u, 32*u), (42*u, 68*u), (72*u, 50*u)]
        cx, cy = 50*u, 50*u
        tri = [(cx + (x-cx)*pop, cy + (y-cy)*pop) for x, y in tri]
        d.polygon(tri, fill=PAPER + (255,))
    elif name == "heart":
        # two arcs + point, filled, heartbeat scale baked into p tail
        beat = 1 + 0.10 * math.sin(clamp(seg(p, 0.55, 0.45)) * math.pi * 2) * seg(p, 0.55, 0.45)
        pts = []
        for i in range(80):
            th = i / 79 * 2 * math.pi
            x = 16 * math.sin(th) ** 3
            y = 13*math.cos(th) - 5*math.cos(2*th) - 2*math.cos(3*th) - math.cos(4*th)
            pts.append(((50 + x * 2.05 * beat * pop) * u,
                        (52 - y * 2.05 * beat * pop) * u))
        d.polygon(pts, fill=a)
    elif name == "bell":
        swing = math.sin(clamp(seg(p, 0.2, 0.8)) * math.pi * 3) * 9 * (1 - seg(p, 0.2, 0.8))
        layer = Image.new("RGBA", (s, s), (0, 0, 0, 0)); ld = ImageDraw.Draw(layer)
        ld.pieslice([26*u, 18*u, 74*u, 74*u], 180, 360, fill=c)
        ld.rectangle([26*u, 46*u, 74*u, 68*u], fill=c)
        ld.rounded_rectangle([20*u, 64*u, 80*u, 76*u], radius=6*u, fill=c)
        ld.ellipse([43*u, 78*u, 57*u, 92*u], fill=a)
        ld.ellipse([45*u, 10*u, 55*u, 22*u], fill=c)
        img.alpha_composite(layer.rotate(swing, center=(50*u, 16*u),
                                         resample=Image.BICUBIC))
    elif name == "chart-up":
        _polyline(d, _partial([(14*u, 86*u), (14*u, 14*u)], seg(p, 0, 0.3)), c, lw)
        _polyline(d, _partial([(14*u, 86*u), (88*u, 86*u)], seg(p, 0, 0.3)), c, lw)
        pts = [(24*u, 70*u), (44*u, 50*u), (58*u, 60*u), (82*u, 28*u)]
        _polyline(d, _partial(pts, seg(p, 0.25, 0.6)), a, lw)
        hp = eo(seg(p, 0.8, 0.2))
        if hp > 0:
            _polyline(d, [(66*u, 26*u), (84*u, 24*u), (86*u, 42*u)], a, lw)
    else:
        raise ValueError(f"unknown icon {name}")
    return img.resize((size, size), Image.LANCZOS)

ICONS = ["check", "arrow", "play", "heart", "bell", "chart-up"]
LABELS = {"check": "done", "arrow": "next", "play": "watch",
          "heart": "like", "bell": "subscribe", "chart-up": "growth"}

def render(cfg, t, dur):
    names = cfg.get("icons", ICONS)
    img = bg(); header(img, cfg.get("eyebrow", "Animated icons"), cfg.get("index", "04"))
    d = ImageDraw.Draw(img)
    ctext(d, W/2, 430, "SMALL MOVES", font(104, "anton"), INK)
    tracked(d, W/2, 520, "DRAWN · TRANSPARENT-READY · NO ATTRIBUTION",
            font(25, "montserrat"), MUTED, 6, "center")
    cols, size = 3, 250
    for i, name in enumerate(names):
        col, row = i % cols, i // cols
        cx = W/2 + (col - 1) * 330; cy = 880 + row * 470
        p = seg(t, 0.5 + i * 0.45, 1.1)
        if p <= 0: continue
        sprite = draw_icon(name, size, p,
                           colour=hexc(cfg.get("colour"), INK))
        scale = 0.6 + 0.4 * eback(seg(t, 0.5 + i * 0.45, 0.5))
        sp = sprite.resize((int(size*scale), int(size*scale)), Image.LANCZOS)
        img.paste(sp, (int(cx - sp.width/2), int(cy - sp.height/2)), sp)
        lp = eo(seg(t, 0.9 + i * 0.45, 0.4))
        if lp > 0:
            tracked(d, cx, cy + 185, LABELS.get(name, name).upper(),
                    font(27, "montserrat"), mix(CREAM, MUTED, lp), 6, "center")
    footer(img, "check · arrow · play · heart · bell · chart-up")
    return img
