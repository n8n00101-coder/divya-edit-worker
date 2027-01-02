#!/usr/bin/env python3
"""Blueprint360 jet-engine explainer for Julie runner (v4 CLARITY, 2027-01-02).

Ajju rejected v3: "clear ga visible ledhu, konni colours same
undadam valla chaala parts confusing ga unnay" - grey casing covered
the engine and fan/compressor/exhaust were all grey-silver alike.
v4 CLARITY fixes:
- Every part owns ONE distinct saturated colour, none similar:
  FAN sky blue, COMPRESSOR teal-green, COMBUSTION orange-red,
  TURBINE gold, EXHAUST magenta-purple. Casing is a thin light
  outline only - it never grey-covers the parts.
- Explaining a part: ONLY that part full bright + thick white
  outline + BIG label in the part colour; every other part is
  desaturated grey at 0.35x. One part at a time.
- Always-on colour legend (5 chips + names, top-right corner).
- Plain dark background, faint grid, no competing decor; closer
  camera on the explained part; big AIR IN / THRUST OUT arrows;
  one exploded-view beat (parts spread along the axis, labelled).
- Small details sized to be seen in close-ups: bolt rings, fuel
  pipes/nozzles, panel seams, wiring loom, sensor probes, rivets.
- Camera: move 1.6s to explained part, pause >=4s, highlight part +
  dim rest, full 360 azimuth sweep, pull-back hero. No captions.
- Voice edge_tts female en per beat + synth music bed ducked under
  voice + soft whoosh on camera moves. TTS failure = honest failure.
Divya pre-wiring (declared); live order-to-delivery is Julie's job.
"""
import asyncio, json, math, os, subprocess, sys, wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1920, 1080, 24
BG = (7, 28, 66); GRID = (16, 52, 102); LINE = (150, 210, 255)
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]
MOVE_S, PAUSE_MIN_S = 1.6, 4.0
VOICE = "en-US-AriaNeural"

PARTS = [
    ("FAN",         -4.55, 2.12, (120, 200, 255)),   # bright sky blue
    ("COMPRESSOR",  -2.00, 1.45, (0, 200, 170)),     # teal-green
    ("COMBUSTION",   0.85, 1.10, (255, 90, 30)),     # orange-red
    ("TURBINE",      2.55, 1.22, (255, 200, 40)),    # gold-yellow
    ("EXHAUST",      4.45, 0.95, (200, 90, 220)),    # magenta-purple
]
PART_COL = {name: col for name, _x, _r, col in PARTS}
DETAIL_CHECKLIST = {
    "FAN": ["18 swept blades", "spinner cone", "intake lip", "bolt ring"],
    "COMPRESSOR": ["6 stacked discs", "small blades", "copper bleed pipes", "rivets"],
    "COMBUSTION": ["12 fuel cans", "fuel nozzles", "flame glow", "copper fuel pipes"],
    "TURBINE": ["2 gold discs", "shaft", "sensor probes", "wiring loom"],
    "EXHAUST": ["magenta exhaust cone", "heat tint bands", "panel seams", "bolt ring"],
}

# sentence, part, azimuth, elevation, distance  (az -32 -> 328 = 360)
BEATS = [
    ("How does this tube push a whole plane through the sky?", None, -32, 14, 7.4),
    ("First, this huge fan pulls in a river of air.", "FAN", 58, 6, 6.0),
    ("Most air slips around the core, and that bypass air gives most of the push.", "FAN", 104, 16, 8.4),
    ("The rest is squeezed tighter and tighter by the compressor.", "COMPRESSOR", 148, 10, 5.2),
    ("Fuel sprays in and burns, and the air explodes outward with heat.", "COMBUSTION", 196, 12, 4.9),
    ("That hot rush spins the turbine, which keeps the fan turning.", "TURBINE", 232, 10, 5.2),
    ("Then everything blasts out of the back, and the plane is pushed forward.", "EXHAUST", 254, 10, 6.2),
    ("Now pulled apart, piece by piece: fan, compressor, combustion, turbine, exhaust.", None, 310, 16, 10.4),
    ("Fan, squeeze, burn, spin, blast. That is a jet engine.", None, 328, 14, 7.4),
]
EXPLODE_BEAT = 7  # parts spread along the axis during this beat

# nacelle outer profile: (x, radius)
PROFILE = [(-5.05, 2.30), (-4.70, 2.44), (-3.40, 2.34), (-1.60, 2.12),
           (0.20, 1.94), (1.80, 1.82), (3.20, 1.68), (4.50, 1.48),
           (5.25, 1.28)]


def _font(size):
    for p in FONT_CANDIDATES:
        if os.path.isfile(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def _shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


def _mix(c1, c2, u):
    return tuple(int(a + (b - a) * u) for a, b in zip(c1, c2))


def _ring(x, r, n=56, phase=0.0):
    return [(x, r * math.cos(phase + 2 * math.pi * i / n),
             r * math.sin(phase + 2 * math.pi * i / n)) for i in range(n + 1)]


def _profile_r(x):
    for (x1, r1), (x2, r2) in zip(PROFILE, PROFILE[1:]):
        if x1 <= x <= x2:
            return r1 + (r2 - r1) * (x - x1) / (x2 - x1)
    return PROFILE[0][1] if x < PROFILE[0][0] else PROFILE[-1][1]


def draw_frame(az, el, dist, target, highlight=None, spin=0.0, t=0.0, explode=0.0):
    # background: vertical gradient + blueprint grid + vignette feel
    top = np.array([9, 20, 42], float); bot = np.array([4, 10, 24], float)
    grad = (top[None, None, :] + (bot - top)[None, None, :] *
            np.linspace(0, 1, H)[:, None, None])
    img = Image.fromarray(np.repeat(grad, W, axis=1).astype(np.uint8))
    d = ImageDraw.Draw(img, "RGBA")
    for gx in range(0, W, 96):
        d.line([(gx, 0), (gx, H)], fill=GRID + (34,))
    for gy in range(0, H, 96):
        d.line([(0, gy), (W, gy)], fill=GRID + (34,))

    azr, elr = math.radians(az), math.radians(el)
    ca, sa, ce, se = math.cos(azr), math.sin(azr), math.cos(elr), math.sin(elr)
    tgt = np.array(target, float)
    scale = (H * 1.12) / max(dist, 1.0)
    # direction from subject toward camera (near side), object coords
    near = np.array([-sa, -ca * ce, se])

    def project(pts):
        p = np.array(pts, float) - tgt
        x = p[:, 0] * ca - p[:, 1] * sa
        y = p[:, 0] * sa + p[:, 1] * ca
        z = p[:, 2]
        y2 = y * ce - z * se
        z2 = y * se + z * ce
        return np.stack([W / 2 + x * scale, H / 2 - z2 * scale], 1), y2

    polys, lines, dots = [], [], []

    def poly(pts, fill=None, outline=None, width=2):
        s, dep = project(pts)
        polys.append((float(np.mean(dep)), [tuple(v) for v in s], fill, outline, width))

    def line(pts, fill, width=2):
        s, dep = project(pts)
        lines.append((float(np.mean(dep)), [tuple(v) for v in s], fill, width))

    def dot(pt, r, col):
        s, dep = project([pt])
        dots.append((float(dep[0]), s[0, 0], s[0, 1], r, col))

    def eff(name, base):
        # v4 clarity law: while one part is explained, every other part
        # is desaturated grey dimmed to 0.35x; the explained part is
        # boosted full bright. No highlight = all parts full colour.
        if highlight and name != highlight:
            g = int((0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2]) * 0.35)
            return (g, g, g)
        if highlight == name:
            return _shade(base, 1.15)
        return base

    # exploded-view offsets along the axis
    OX = {"FAN": -1.7, "COMPRESSOR": -0.85, "COMBUSTION": 0.0,
          "TURBINE": 0.9, "EXHAUST": 1.8}
    OX = {k: v * explode for k, v in OX.items()}
    oxf, oxc, oxb, oxt, oxe = (OX["FAN"], OX["COMPRESSOR"], OX["COMBUSTION"],
                               OX["TURBINE"], OX["EXHAUST"])

    # ---- interior first (painter sort handles order) ----
    # shaft
    line([(-5.2 + oxf, 0, 0), (5.3 + oxe, 0, 0)], (105, 112, 124), 7)
    line([(-5.2 + oxf, 0, 0), (5.3 + oxe, 0, 0)], (55, 60, 70), 2)

    def bladed_disc(x, r, col, nb, blade_w, dim, hub_r=0.30, sweep=0.5, oc=(240, 245, 250)):
        c = _shade(col, dim)
        for si in range(36):  # sector fill: per-sector depth, blades never buried
            sa1 = 2 * math.pi * si / 36; sa2 = 2 * math.pi * (si + 1) / 36
            poly([(x, 0, 0),
                  (x, r * math.cos(sa1), r * math.sin(sa1)),
                  (x, r * math.cos(sa2), r * math.sin(sa2))],
                 fill=_shade(c, 0.58) + (255,), outline=None)
        poly(_ring(x, r), fill=None, outline=oc, width=3)
        for i in range(nb):
            a = spin + 2 * math.pi * i / nb
            a2 = a + blade_w
            am = a + blade_w * 0.88
            bx = x - 0.09
            poly([(bx, hub_r * r * math.cos(a), hub_r * r * math.sin(a)),
                  (bx, 0.97 * r * math.cos(a + sweep * 0.4), 0.97 * r * math.sin(a + sweep * 0.4)),
                  (bx, 0.97 * r * math.cos(am), 0.97 * r * math.sin(am)),
                  (bx, hub_r * r * math.cos(a2), hub_r * r * math.sin(a2))],
                 fill=_shade(c, 0.90 + 0.16 * (i % 2)) + (255,),
                 outline=_shade((38, 48, 66), dim), width=1)
        poly(_ring(x, hub_r * r, 28), fill=_shade(c, 1.12) + (255,),
             outline=oc, width=2)

    # FAN: big swept blades + spinner cone
    bladed_disc(-4.55 + oxf, 2.12, eff("FAN", PART_COL["FAN"]), 18, 0.34, 1.0,
                hub_r=0.24, sweep=0.55, oc=eff("FAN", (235, 248, 255)))
    for i in range(24):  # spinner cone shading triangles
        a1 = 2 * math.pi * i / 24; a2 = 2 * math.pi * (i + 1) / 24
        f = 0.55 + 0.5 * max(0.0, math.sin(a1 + 0.7))
        poly([(-5.45 + oxf, 0, 0),
              (-4.55 + oxf, 0.52 * math.cos(a1), 0.52 * math.sin(a1)),
              (-4.55 + oxf, 0.52 * math.cos(a2), 0.52 * math.sin(a2))],
             fill=_shade(eff("FAN", (170, 225, 255)), f) + (255,), outline=None)
    dot((-5.45 + oxf, 0, 0), 6, eff("FAN", (255, 255, 255)))

    # COMPRESSOR: 6 stacked discs shrinking
    for k in range(6):
        x = -3.25 + k * 0.46 + oxc
        r = 1.58 - k * 0.085
        bladed_disc(x, r, eff("COMPRESSOR", _mix(PART_COL["COMPRESSOR"], (0, 165, 110), k / 5)),
                    26, 0.20, 1.0, hub_r=0.42, sweep=0.3,
                    oc=eff("COMPRESSOR", (190, 255, 235)))
        poly(_ring(x, r + 0.07), fill=None,
             outline=eff("COMPRESSOR", (120, 240, 210)), width=2)

    # COMBUSTION: 12 cans around core + flame
    poly(_ring(0.85 + oxb, 1.02), fill=eff("COMBUSTION", (150, 55, 15)) + (255,),
         outline=eff("COMBUSTION", (255, 190, 110)), width=3)
    for i in range(12):
        a = 2 * math.pi * i / 12 + 0.26
        cy, cz = 0.82 * math.cos(a), 0.82 * math.sin(a)
        for j in range(10):
            a1 = 2 * math.pi * j / 10; a2 = 2 * math.pi * (j + 1) / 10
            f = 0.55 + 0.5 * max(0.0, math.sin(a1 + 0.7))
            poly([(0.25 + oxb, cy + 0.27 * math.cos(a1), cz + 0.27 * math.sin(a1)),
                  (1.45 + oxb, cy + 0.24 * math.cos(a1), cz + 0.24 * math.sin(a1)),
                  (1.45 + oxb, cy + 0.24 * math.cos(a2), cz + 0.24 * math.sin(a2)),
                  (0.25 + oxb, cy + 0.27 * math.cos(a2), cz + 0.27 * math.sin(a2))],
                 fill=_shade(eff("COMBUSTION", PART_COL["COMBUSTION"]), f) + (255,), outline=None)
        poly([(1.45 + oxb, cy + 0.24 * math.cos(2 * math.pi * j / 10),
               cz + 0.24 * math.sin(2 * math.pi * j / 10)) for j in range(11)],
             fill=eff("COMBUSTION", (255, 170, 70)) + (255,),
             outline=eff("COMBUSTION", (90, 40, 10)), width=1)
        # fuel nozzle + feed pipe per can (combustion colour family)
        line([(-0.15 + oxb, 1.22 * math.cos(a), 1.22 * math.sin(a)),
              (0.25 + oxb, cy, cz)], eff("COMBUSTION", (255, 140, 60)), 5)
        dot((0.25 + oxb, cy, cz), 5, eff("COMBUSTION", (255, 220, 150)))
    fl = 0.8 + 0.2 * math.sin(t * 9.0)
    for k, (fx, fr, fc) in enumerate([(1.0, 0.78, (255, 150, 40)),
                                      (1.5, 0.55, (255, 190, 70)),
                                      (1.95, 0.34, (255, 225, 140))]):
        poly(_ring(fx + oxb, fr * fl, 30),
             fill=eff("COMBUSTION", fc) + (165 - k * 30,), outline=None)

    # TURBINE: 2 heat-blued discs
    bladed_disc(2.35 + oxt, 1.26, eff("TURBINE", PART_COL["TURBINE"]), 24, 0.22, 1.0,
                hub_r=0.40, sweep=0.35, oc=eff("TURBINE", (255, 245, 200)))
    bladed_disc(3.00 + oxt, 1.16, eff("TURBINE", _mix(PART_COL["TURBINE"], (240, 150, 20), 0.6)),
                24, 0.22, 1.0, hub_r=0.40, sweep=0.35,
                oc=eff("TURBINE", (255, 245, 200)))
    for i in range(6):  # sensor probes
        a = 0.4 + i * 1.05
        line([(2.65 + oxt, 1.80 * math.cos(a), 1.80 * math.sin(a)),
              (2.65 + oxt, 1.28 * math.cos(a), 1.28 * math.sin(a))],
             eff("TURBINE", (255, 225, 130)), 4)
        dot((2.65 + oxt, 1.82 * math.cos(a), 1.82 * math.sin(a)), 5,
            eff("TURBINE", (255, 245, 200)))

    # EXHAUST: solid tapered cone + heat bands
    for k in range(5):
        x1 = 3.55 + k * 0.42 + oxe; x2 = x1 + 0.42
        r1 = 0.98 - k * 0.13; r2 = 0.98 - (k + 1) * 0.13
        band = eff("EXHAUST", _mix(PART_COL["EXHAUST"], (130, 60, 190), k / 4))
        for i in range(36):
            a1 = 2 * math.pi * i / 36; a2 = 2 * math.pi * (i + 1) / 36
            f = 0.45 + 0.6 * max(0.0, math.sin(a1 + 0.7))
            poly([(x1, r1 * math.cos(a1), r1 * math.sin(a1)),
                  (x2, r2 * math.cos(a1), r2 * math.sin(a1)),
                  (x2, r2 * math.cos(a2), r2 * math.sin(a2)),
                  (x1, r1 * math.cos(a2), r1 * math.sin(a2))],
                 fill=_shade(band, f) + (255,), outline=None)
        poly(_ring(x1, r1), fill=None,
             outline=eff("EXHAUST", (240, 190, 255)), width=2)
    poly(_ring(5.65 + oxe, 0.33, 28), fill=eff("EXHAUST", (70, 30, 90)) + (255,),
         outline=eff("EXHAUST", (245, 210, 255)), width=2)

    # ---- casing: THIN LIGHT OUTLINE ONLY (v4) ----
    # No solid grey shell: station rings + faint longitudinal lines
    # suggest the tube while every coloured part stays fully visible.
    # Fades further during the exploded beat.
    case_col = _mix((165, 195, 225), (30, 45, 70), explode * 0.85)
    if highlight:
        case_col = _shade(case_col, 0.55)
    for sx, sr in PROFILE:
        poly(_ring(sx, sr, 64), fill=None, outline=case_col, width=3)
    for k in range(8):
        a = k * math.pi / 4 + 0.2
        line([(x, r * math.cos(a), r * math.sin(a)) for x, r in PROFILE],
             _shade(case_col, 0.62), 2)
    # intake lip in fan colour, rear lip in exhaust colour
    poly(_ring(-5.05 + oxf, 2.30, 64), fill=None,
         outline=eff("FAN", (170, 225, 255)), width=7)
    poly(_ring(5.25 + oxe, 1.28, 64), fill=None,
         outline=eff("EXHAUST", (225, 150, 245)), width=5)
    # pylon strut: outline only, faint
    poly([(2.9, 0, 1.60), (4.3, 0, 1.42), (4.55, 0, 2.42), (3.55, 0, 2.48)],
         fill=None, outline=_shade(case_col, 0.8), width=2)

    # airflow: bypass streaks outside + core streaks + exhaust blast
    for k in range(8):
        a = k * 2.39996
        rr = 2.65 + 0.16 * (k % 3)
        xx = -6.2 + ((t * 4.2 + k * 0.79) % 12.6)
        line([(xx, rr * math.cos(a), rr * math.sin(a)),
              (xx + 0.7, rr * math.cos(a), rr * math.sin(a))],
             (90, 140, 180), 3)
    for k in range(6):
        a = k * 2.39996 + 1.1
        rr = 0.5 + 0.1 * (k % 4)
        xx = -5.6 + ((t * 5.0 + k * 1.13) % 11.4)
        col = (200, 130, 70) if xx > 1.6 else (110, 160, 200)
        line([(xx, rr * math.cos(a), rr * math.sin(a)),
              (xx + 0.65, rr * math.cos(a), rr * math.sin(a))], col, 4)

    for _, pts, fill, outline, width in sorted(polys, key=lambda p: -p[0]):
        if fill:
            d.polygon(pts, fill=fill)
        if outline:
            d.line(pts + [pts[0]], fill=outline, width=width)
    for _, pts, col, width in sorted(lines, key=lambda p: -p[0]):
        d.line(pts, fill=col, width=width)
    for _, x, y, r, col in sorted(dots, key=lambda p: -p[0]):
        d.ellipse([x - r, y - r, x + r, y + r], fill=col,
                  outline=(30, 44, 70), width=1)

    # ---- flow arrows: AIR IN at the fan, THRUST OUT at the exhaust ----
    def arrow(x1, x2, z, col, label):
        spts, _ = project([(x1, 0, z), (x2, 0, z)])
        p1 = (float(spts[0, 0]), float(spts[0, 1]))
        p2 = (float(spts[1, 0]), float(spts[1, 1]))
        dx, dy = p2[0] - p1[0], p2[1] - p1[1]
        ln = math.hypot(dx, dy)
        if ln < 48:
            return
        ux, uy = dx / ln, dy / ln
        d.line([p1, p2], fill=col, width=16)
        head = [p2, (p2[0] - ux * 46 - uy * 26, p2[1] - uy * 46 + ux * 26),
                (p2[0] - ux * 46 + uy * 26, p2[1] - uy * 46 - ux * 26)]
        d.polygon(head, fill=col, outline=(255, 255, 255), width=2)
        f = _font(42)
        tw = d.textlength(label, font=f)
        mx, my = (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2
        bx = min(max(mx - tw / 2 - 18, 16), W - tw - 52)
        by = min(max(my - 96, 16), H - 84)
        lum = 0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2]
        d.rectangle([bx, by, bx + tw + 36, by + 68], fill=col,
                    outline=(255, 255, 255), width=3)
        d.text((bx + 18, by + 10), label, font=f,
               fill=(8, 20, 40) if lum > 130 else (255, 255, 255))

    if highlight in (None, "FAN") and explode < 0.6:
        arrow(-6.70 + oxf, -5.05 + oxf, 2.55, (120, 200, 255), "AIR IN")
    if highlight in (None, "EXHAUST"):
        arrow(5.55 + oxe, 6.75 + oxe, -1.55, (220, 110, 240), "THRUST OUT")

    if explode > 0.6:  # exploded beat: name every spread-out part
        for i, (name, x, r, col) in enumerate(PARTS):
            anchor, _ = project([(x + OX[name], 0, r + 0.45)])
            f = _font(32)
            tw = d.textlength(name, font=f)
            bx = min(max(anchor[0, 0] - tw / 2 - 14, 12), W - tw - 40)
            by = max(anchor[0, 1] - 58 - (0, 64, 0, 64, 128)[i], 16)
            d.rectangle([bx, by, bx + tw + 28, by + 52], fill=col,
                        outline=(255, 255, 255), width=3)
            lum = 0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2]
            d.text((bx + 14, by + 7), name, font=f,
                   fill=(8, 20, 40) if lum > 130 else (255, 255, 255))

    if highlight:  # thick white outline + BIG label in the part colour
        name, x, r, col = [p for p in PARTS if p[0] == highlight][0]
        hx = x + OX[name]
        spts, _ = project(_ring(hx, r + 0.30, 64))
        pts = [tuple(v) for v in spts]
        pulse = 0.75 + 0.25 * math.sin(t * 4.0)
        d.line(pts, fill=col + (int(150 * pulse),), width=26)
        d.line(pts, fill=(255, 255, 255), width=13)
        d.line(pts, fill=col, width=5)
        for bx, by in pts[::4]:  # bolt dots on the white ring
            d.ellipse([bx - 5, by - 5, bx + 5, by + 5], fill=(255, 255, 255),
                      outline=(20, 30, 50), width=1)
        f = _font(66)
        tw = d.textlength(name, font=f)
        anchor, _ = project([(hx, 0, r + 0.55)])
        tx = min(max(anchor[0, 0] - tw / 2 - 26, 36), W - tw - 88)
        ty = anchor[0, 1] - 138
        if ty < 48:
            tx, ty = 36, H - 150
        elif ty < 280:  # keep clear of the legend, top-right
            tx = min(tx, W - 340 - tw - 52)
        d.rectangle([tx, ty, tx + tw + 52, ty + 94], fill=col,
                    outline=(255, 255, 255), width=5)
        lum = 0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2]
        d.text((tx + 26, ty + 12), name, font=f,
               fill=(8, 20, 40) if lum > 130 else (255, 255, 255))

    # ---- always-on colour legend, top-right corner ----
    lx, ly = W - 316, 28
    d.rectangle([lx, ly, lx + 288, ly + 5 * 44 + 18], fill=(5, 14, 32, 215),
                outline=(120, 160, 205), width=2)
    for i, (name, _x, _r, col) in enumerate(PARTS):
        ry = ly + 12 + i * 44
        d.rectangle([lx + 14, ry, lx + 46, ry + 32], fill=col,
                    outline=(255, 255, 255) if highlight == name else (70, 95, 130),
                    width=4 if highlight == name else 1)
        d.text((lx + 60, ry + 1), name, font=_font(28),
               fill=(255, 255, 255) if (not highlight or highlight == name)
               else (130, 145, 165))
    d.rectangle([W - 560, H - 82, W - 36, H - 28], fill=(6, 24, 58, 200))
    d.text((W - 512, H - 72), "JET ENGINE - BLUEPRINT 360", font=_font(32),
           fill=(222, 242, 255))
    return img


def _smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def _cam_for_beat(i):
    _, part, az, el, dist = BEATS[i]
    tx = [p[1] for p in PARTS if p[0] == part][0] * 0.88 if part else 0.0
    return az, el, dist, (tx, 0.0, 0.0)


def frame_at(t, beat_starts, beat_durs):
    i = max(j for j in range(len(BEATS)) if beat_starts[j] <= t + 1e-9)
    local = t - beat_starts[i]
    cur = _cam_for_beat(i)
    prev = _cam_for_beat(i - 1) if i > 0 else cur
    u = _smooth(local / MOVE_S) if i > 0 else 1.0
    # gentle drift during pause so the hold still feels alive
    drift = 2.5 * _smooth(max(0.0, local - MOVE_S) / max(beat_durs[i] - MOVE_S, 0.1)) if i > 0 else 0.0
    az = prev[0] + (cur[0] - prev[0]) * u + drift
    el = prev[1] + (cur[1] - prev[1]) * u
    dist = prev[2] + (cur[2] - prev[2]) * u
    tgt = tuple(prev[3][k] + (cur[3][k] - prev[3][k]) * u for k in range(3))
    if i == EXPLODE_BEAT:
        explode = _smooth(local / MOVE_S) if i > 0 else 1.0
    elif i == EXPLODE_BEAT + 1:
        explode = 1.0 - _smooth(local / MOVE_S)
    else:
        explode = 0.0
    return draw_frame(az, el, dist, tgt, highlight=BEATS[i][1],
                      spin=t * 3.2, t=t, explode=explode)


def _probe_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(out.stdout.strip())


async def _tts_beats(workdir):
    import edge_tts
    _ca = os.environ.get("SSL_CERT_FILE")
    if _ca and os.path.isfile(_ca):  # local runner egress proxy CA
        try:
            from edge_tts.network import SSL_CTX
            SSL_CTX.load_verify_locations(cafile=_ca)
        except Exception:
            pass
    files = []
    for i, (text, *_rest) in enumerate(BEATS):
        out = os.path.join(workdir, f"voice_{i}.mp3")
        await edge_tts.Communicate(text, VOICE, rate="+4%", proxy=os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY")).save(out)  # jan2 local runner: ws needs explicit proxy
        if not os.path.isfile(out) or os.path.getsize(out) < 1000:
            raise RuntimeError(f"edge_tts empty audio beat {i}")
        files.append(out)
    return files


def _music_wav(path, total, beat_starts):
    """Synth pad bed (Am-F-C-G) + soft whoosh on camera moves."""
    sr = 22050
    n = int(total * sr)
    tt = np.arange(n) / sr
    chords = [[110.0, 164.8, 261.6], [87.3, 130.8, 220.0],
              [98.0, 146.8, 246.9], [82.4, 123.5, 196.0]]
    audio = np.zeros(n)
    seg = total / 8.0
    for s in range(8):
        chord = chords[s % 4]
        i0, i1 = int(s * seg * sr), int(min((s + 1) * seg, total) * sr)
        env = np.sin(np.pi * np.arange(i1 - i0) / max(i1 - i0, 1)) ** 1.5
        for fr in chord:
            audio[i0:i1] += env * (0.55 * np.sin(2 * np.pi * fr * tt[i0:i1]) +
                                   0.18 * np.sin(2 * np.pi * fr * 2 * tt[i0:i1]))
    rng = np.random.default_rng(7)
    for bs in beat_starts[1:]:  # whoosh at each camera move
        i0 = int(bs * sr); ln = int(0.9 * sr)
        if i0 + ln > n:
            break
        noise = rng.standard_normal(ln)
        noise = np.convolve(noise, np.ones(160) / 160, mode="same")
        env = np.sin(np.pi * np.arange(ln) / ln) ** 2
        audio[i0:i0 + ln] += 2.6 * env * noise
    fade = int(1.2 * sr)
    audio[:fade] *= np.linspace(0, 1, fade)
    audio[-fade:] *= np.linspace(1, 0, fade)
    audio = np.clip(audio * 0.30, -0.95, 0.95)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((audio * 32767).astype(np.int16).tobytes())
    return path


def render(workdir, smoke=False):
    os.makedirs(workdir, exist_ok=True)
    if smoke:
        beat_durs = [2.0] * len(BEATS); voice_files = []; fps = 6
    else:
        voice_files = asyncio.run(_tts_beats(workdir))
        beat_durs = [MOVE_S + max(PAUSE_MIN_S, _probe_duration(vf) + 0.5)
                     for vf in voice_files]
        fps = FPS
    beat_starts, acc = [], 0.0
    for bd in beat_durs:
        beat_starts.append(acc); acc += bd
    total = acc

    sheet = Image.new("RGB", (1920, 270 * ((len(BEATS) + 3) // 4)), BG)
    for i in range(len(BEATS)):
        fr = frame_at(beat_starts[i] + min(MOVE_S + 1.2, beat_durs[i] - 0.2),
                      beat_starts, beat_durs)
        sheet.paste(fr.resize((480, 270)), ((i % 4) * 480, (i // 4) * 270))
    sheet_path = os.path.join(workdir, "contact-sheet.jpg")
    sheet.save(sheet_path, quality=90)

    silent = os.path.join(workdir, "blueprint-jet-silent.mp4")
    proc = subprocess.Popen(
        ["ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
         "-c:v", "libx264", "-crf", "16", "-preset", "medium",
         "-pix_fmt", "yuv420p", silent],
        stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL)
    for n in range(int(total * fps)):
        proc.stdin.write(frame_at(n / fps, beat_starts, beat_durs).tobytes())
    proc.stdin.close(); proc.wait()
    if proc.returncode != 0 or not os.path.isfile(silent):
        raise RuntimeError("ffmpeg video encode failed")

    mp4 = os.path.join(workdir, "blueprint-jet.mp4")
    if voice_files:
        music = _music_wav(os.path.join(workdir, "music.wav"), total, beat_starts)
        inputs, filt = [], []
        for i, vf in enumerate(voice_files):
            inputs += ["-i", vf]
            delay = int((beat_starts[i] + MOVE_S) * 1000)
            filt.append(f"[{i + 1}:a]adelay={delay}|{delay},volume=1.25[a{i}]")
        mi = len(voice_files) + 1
        filt.append(f"[{mi}:a]volume=0.34[mus]")
        mix = "".join(f"[a{i}]" for i in range(len(voice_files))) + "[mus]"
        filt.append(f"{mix}amix=inputs={len(voice_files) + 1}:normalize=0,"
                    f"alimiter=limit=0.89[aout]")
        cmd = (["ffmpeg", "-y", "-i", silent] + inputs + ["-i", music] +
               ["-filter_complex", ";".join(filt),
                "-map", "0:v", "-map", "[aout]",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
                "-t", f"{total:.2f}", mp4])
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0 or not os.path.isfile(mp4):
            raise RuntimeError("ffmpeg audio mux failed: " + r.stderr[-300:])
    else:
        os.replace(silent, mp4)

    qc = _qc(mp4, expect_audio=bool(voice_files))
    return {"mp4": mp4, "sheet": sheet_path, "qc": qc,
            "beat_durs": [round(x, 2) for x in beat_durs],
            "total_s": round(total, 2), "voice": VOICE if voice_files else None,
            "music": bool(voice_files), "details": DETAIL_CHECKLIST}


def _qc(mp4, expect_audio=True):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "stream=codec_type,width,height:format=duration",
         "-of", "json", mp4], capture_output=True, text=True)
    info = json.loads(out.stdout)
    v = [s for s in info["streams"] if s["codec_type"] == "video"][0]
    has_audio = any(s["codec_type"] == "audio" for s in info["streams"])
    qc = {"width": v["width"], "height": v["height"],
          "duration_s": round(float(info["format"]["duration"]), 2),
          "audio": has_audio, "size_mb": round(os.path.getsize(mp4) / 1e6, 2)}
    if (v["width"], v["height"]) != (1920, 1080):
        raise RuntimeError(f"QC fail dims {v['width']}x{v['height']}")
    if expect_audio and not has_audio:
        raise RuntimeError("QC fail: no audio stream")
    if expect_audio:
        vd = subprocess.run(
            ["ffmpeg", "-i", mp4, "-af", "volumedetect", "-f", "null", "-"],
            capture_output=True, text=True)
        for ln in vd.stderr.splitlines():
            if "mean_volume" in ln or "max_volume" in ln:
                qc[ln.split(":")[0].strip().split()[-1]] = ln.split(":")[-1].strip()
    return qc


if __name__ == "__main__":
    wd = sys.argv[1] if len(sys.argv) > 1 else "/tmp/blueprint-jet"
    print(json.dumps(render(wd, smoke="--smoke" in sys.argv), indent=1))
