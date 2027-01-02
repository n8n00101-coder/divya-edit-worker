#!/usr/bin/env python3
"""Blueprint360 jet-engine explainer for Julie runner (v3, 2027-01-02).

Ajju rejected v2 ("bagoledhu"): hero too small, translucent casing with
flat discs showing through, details invisible, no music. v3 fixes:
- Hero fills the frame; solid shaded nacelle with a cutaway window
  (upper-front casing removed) so interior parts read as real parts,
  not discs behind glass.
- Real-life colours with lambert-style shading: silver fan, titanium
  compressor stack, copper pipes, orange combustion cans + flame,
  heat-blued turbine, dark exhaust cone. Blueprint grid, dimension
  lines and labels stay as overlay.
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
    ("FAN",         -4.55, 2.12, (208, 217, 228)),
    ("COMPRESSOR",  -2.00, 1.45, (148, 168, 192)),
    ("COMBUSTION",   0.85, 1.10, (255, 142, 42)),
    ("TURBINE",      2.55, 1.22, (156, 138, 205)),
    ("EXHAUST",      4.45, 0.95, (96, 102, 118)),
]
DETAIL_CHECKLIST = {
    "FAN": ["18 swept blades", "spinner cone", "intake lip", "bolt ring"],
    "COMPRESSOR": ["6 stacked discs", "small blades", "copper bleed pipes", "rivets"],
    "COMBUSTION": ["12 fuel cans", "fuel nozzles", "flame glow", "copper fuel pipes"],
    "TURBINE": ["2 heat-blued discs", "shaft", "sensor probes", "wiring loom"],
    "EXHAUST": ["exhaust cone", "heat tint bands", "panel seams", "bolt ring"],
}

# sentence, part, azimuth, elevation, distance  (az -32 -> 328 = 360)
BEATS = [
    ("How does this tube push a whole plane through the sky?", None, -32, 14, 7.6),
    ("First, this huge fan pulls in a river of air.", "FAN", 58, 6, 7.1),
    ("Most air slips around the core, and that bypass air gives most of the push.", "FAN", 104, 16, 8.8),
    ("The rest is squeezed tighter and tighter by the compressor.", "COMPRESSOR", 148, 10, 6.2),
    ("Fuel sprays in and burns, and the air explodes outward with heat.", "COMBUSTION", 196, 12, 5.6),
    ("That hot rush spins the turbine, which keeps the fan turning.", "TURBINE", 232, 10, 6.2),
    ("Then everything blasts out of the back, and the plane is pushed forward.", "EXHAUST", 254, 10, 7.6),
    ("Fan, squeeze, burn, spin, blast. That is a jet engine.", None, 328, 14, 7.6),
]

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


def draw_frame(az, el, dist, target, highlight=None, spin=0.0, t=0.0):
    # background: vertical gradient + blueprint grid + vignette feel
    top = np.array([10, 38, 88], float); bot = np.array([5, 20, 50], float)
    grad = (top[None, None, :] + (bot - top)[None, None, :] *
            np.linspace(0, 1, H)[:, None, None])
    img = Image.fromarray(np.repeat(grad, W, axis=1).astype(np.uint8))
    d = ImageDraw.Draw(img, "RGBA")
    for gx in range(0, W, 64):
        d.line([(gx, 0), (gx, H)], fill=GRID + (120,))
    for gy in range(0, H, 64):
        d.line([(0, gy), (W, gy)], fill=GRID + (120,))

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

    def dim_of(name):
        return 0.52 if (highlight and name != highlight) else 1.0

    casing_dim = 0.78 if highlight else 1.0

    # ---- interior first (painter sort handles order) ----
    # shaft
    line([(-5.2, 0, 0), (5.3, 0, 0)], (238, 222, 170), 7)
    line([(-5.2, 0, 0), (5.3, 0, 0)], (120, 105, 70), 2)

    def bladed_disc(x, r, col, nb, blade_w, dim, hub_r=0.30, sweep=0.5):
        c = _shade(col, dim)
        for si in range(36):  # sector fill: per-sector depth, blades never buried
            sa1 = 2 * math.pi * si / 36; sa2 = 2 * math.pi * (si + 1) / 36
            poly([(x, 0, 0),
                  (x, r * math.cos(sa1), r * math.sin(sa1)),
                  (x, r * math.cos(sa2), r * math.sin(sa2))],
                 fill=_shade(c, 0.58) + (255,), outline=None)
        poly(_ring(x, r), fill=None,
             outline=_shade((235, 242, 250), dim), width=3)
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
             outline=_shade((255, 255, 255), dim), width=2)

    # FAN: big swept blades + spinner cone
    fd = dim_of("FAN")
    bladed_disc(-4.55, 2.12, PARTS[0][3], 18, 0.34, fd, hub_r=0.24, sweep=0.55)
    for i in range(24):  # spinner cone shading triangles
        a1 = 2 * math.pi * i / 24; a2 = 2 * math.pi * (i + 1) / 24
        f = 0.55 + 0.5 * max(0.0, math.sin(a1 + 0.7))
        poly([(-5.45, 0, 0),
              (-4.55, 0.52 * math.cos(a1), 0.52 * math.sin(a1)),
              (-4.55, 0.52 * math.cos(a2), 0.52 * math.sin(a2))],
             fill=_shade((225, 232, 242), f * fd) + (255,), outline=None)
    dot((-5.45, 0, 0), 5, (255, 210, 90))

    # COMPRESSOR: 6 stacked discs shrinking
    cd = dim_of("COMPRESSOR")
    for k in range(6):
        x = -3.25 + k * 0.46
        r = 1.58 - k * 0.085
        bladed_disc(x, r, _mix(PARTS[1][3], (110, 132, 162), k / 5),
                    26, 0.20, cd, hub_r=0.42, sweep=0.3)
        poly(_ring(x, r + 0.07), fill=None,
             outline=_shade((200, 218, 238), cd), width=2)

    # COMBUSTION: 12 cans around core + flame
    bd = dim_of("COMBUSTION")
    poly(_ring(0.85, 1.02), fill=_shade((120, 52, 18), bd) + (255,),
         outline=_shade((255, 190, 110), bd), width=3)
    for i in range(12):
        a = 2 * math.pi * i / 12 + 0.26
        cy, cz = 0.82 * math.cos(a), 0.82 * math.sin(a)
        for j in range(10):
            a1 = 2 * math.pi * j / 10; a2 = 2 * math.pi * (j + 1) / 10
            f = 0.55 + 0.5 * max(0.0, math.sin(a1 + 0.7))
            poly([(0.25, cy + 0.27 * math.cos(a1), cz + 0.27 * math.sin(a1)),
                  (1.45, cy + 0.24 * math.cos(a1), cz + 0.24 * math.sin(a1)),
                  (1.45, cy + 0.24 * math.cos(a2), cz + 0.24 * math.sin(a2)),
                  (0.25, cy + 0.27 * math.cos(a2), cz + 0.27 * math.sin(a2))],
                 fill=_shade((214, 116, 52), f * bd) + (255,), outline=None)
        poly([(1.45, cy + 0.24 * math.cos(2 * math.pi * j / 10),
               cz + 0.24 * math.sin(2 * math.pi * j / 10)) for j in range(11)],
             fill=_shade((255, 170, 70), bd) + (255,),
             outline=_shade((90, 40, 10), bd), width=1)
        # fuel nozzle + copper feed pipe per can
        line([(-0.15, 1.45 * math.cos(a), 1.45 * math.sin(a)),
              (0.25, cy, cz)], _shade((222, 140, 78), bd), 5)
        dot((0.25, cy, cz), 5, _shade((255, 205, 120), bd))
    fl = 0.8 + 0.2 * math.sin(t * 9.0)
    for k, (fx, fr, fc) in enumerate([(1.0, 0.78, (255, 150, 40)),
                                      (1.5, 0.55, (255, 190, 70)),
                                      (1.95, 0.34, (255, 225, 140))]):
        poly(_ring(fx, fr * fl, 30), fill=fc + (165 - k * 30,), outline=None)

    # TURBINE: 2 heat-blued discs
    td = dim_of("TURBINE")
    bladed_disc(2.35, 1.26, PARTS[3][3], 24, 0.22, td, hub_r=0.40, sweep=0.35)
    bladed_disc(3.00, 1.16, _mix(PARTS[3][3], (104, 96, 168), 0.6),
                24, 0.22, td, hub_r=0.40, sweep=0.35)
    for i in range(6):  # sensor probes
        a = 0.4 + i * 1.05
        line([(2.65, 1.80 * math.cos(a), 1.80 * math.sin(a)),
              (2.65, 1.28 * math.cos(a), 1.28 * math.sin(a))],
             _shade((175, 222, 255), td), 4)
        dot((2.65, 1.82 * math.cos(a), 1.82 * math.sin(a)), 5,
            _shade((220, 240, 255), td))

    # EXHAUST: solid tapered cone + heat bands
    ed = dim_of("EXHAUST")
    for k in range(5):
        x1 = 3.55 + k * 0.42; x2 = x1 + 0.42
        r1 = 0.98 - k * 0.13; r2 = 0.98 - (k + 1) * 0.13
        band = _mix((120, 110, 140), (72, 76, 92), k / 4)
        for i in range(36):
            a1 = 2 * math.pi * i / 36; a2 = 2 * math.pi * (i + 1) / 36
            f = 0.45 + 0.6 * max(0.0, math.sin(a1 + 0.7))
            poly([(x1, r1 * math.cos(a1), r1 * math.sin(a1)),
                  (x2, r2 * math.cos(a1), r2 * math.sin(a1)),
                  (x2, r2 * math.cos(a2), r2 * math.sin(a2)),
                  (x1, r1 * math.cos(a2), r1 * math.sin(a2))],
                 fill=_shade(band, f * ed) + (255,), outline=None)
        poly(_ring(x1, r1), fill=None, outline=_shade((210, 200, 225), ed), width=2)
    poly(_ring(5.65, 0.33, 28), fill=_shade((52, 56, 70), ed) + (255,),
         outline=_shade((220, 225, 240), ed), width=2)

    # ---- solid nacelle casing with cutaway window ----
    # Skip quads on the upper camera-facing side so the interior is
    # revealed like a textbook cutaway; everything else is SOLID.
    for (x1, r1), (x2, r2) in zip(PROFILE, PROFILE[1:]):
        for i in range(48):
            a1 = 2 * math.pi * i / 48; a2 = 2 * math.pi * (i + 1) / 48
            am = (a1 + a2) / 2
            n = np.array([0.0, math.cos(am), math.sin(am)])
            facing = float(np.dot(n, near))
            if facing > 0.30 and math.sin(am) > -0.15:
                continue  # cutaway window
            f = 0.60 + 0.48 * max(0.0, math.sin(am + 0.65))
            base = _mix((88, 108, 134), (150, 172, 198), max(0.0, math.sin(am + 0.65)))
            poly([(x1, r1 * math.cos(a1), r1 * math.sin(a1)),
                  (x2, r2 * math.cos(a1), r2 * math.sin(a1)),
                  (x2, r2 * math.cos(a2), r2 * math.sin(a2)),
                  (x1, r1 * math.cos(a2), r1 * math.sin(a2))],
                 fill=_shade(base, f * casing_dim) + (255,),
                 outline=(52, 84, 128, 90), width=1)
    # intake lip: thick shaded rings at the front
    for k, (lx, lr, lc) in enumerate([(-5.05, 2.30, (196, 208, 224)),
                                      (-4.92, 2.38, (168, 184, 206)),
                                      (-4.78, 2.42, (140, 160, 188))]):
        poly(_ring(lx, lr, 64), fill=None,
             outline=_shade(lc, casing_dim), width=10 - k * 2)
    # panel seams + bolt rings at profile stations (visible size)
    for sx, sr in PROFILE[1:-1]:
        poly(_ring(sx, sr + 0.015, 64), fill=None,
             outline=_shade((205, 226, 248), casing_dim), width=2)
        for bx, by, bz in _ring(sx, sr + 0.03, 28)[:-1]:
            if math.sin(math.atan2(bz, by)) < -0.55:
                continue
            dot((bx, by, bz), 4.6, _shade((238, 242, 248), casing_dim))
    # longitudinal panel seams
    for k in range(8):
        a = k * math.pi / 4 + 0.2
        if math.sin(a) > 0.25:
            continue
        line([(x, (r + 0.02) * math.cos(a), (r + 0.02) * math.sin(a))
              for x, r in PROFILE], _shade((70, 104, 148), casing_dim), 2)
    # copper pipes + wiring loom along the casing (outside, lower side)
    for k, (pa, pc, pw) in enumerate([( -0.55, (222, 140, 78), 6),
                                      (-0.85, (196, 116, 62), 5),
                                      (-1.15, (70, 150, 220), 4),
                                      (-1.42, (220, 90, 80), 4)]):
        pts = [(x, (r + 0.10) * math.cos(pa), (r + 0.10) * math.sin(pa))
               for x, r in PROFILE[1:-1]]
        line(pts, _shade(pc, casing_dim), pw)
        for px, py, pz in pts[::2]:
            dot((px, py, pz), 5, _shade((240, 200, 150), casing_dim))
    # pylon strut on top rear
    poly([(2.9, 0, 1.60), (4.3, 0, 1.42), (4.55, 0, 2.42), (3.55, 0, 2.48)],
         fill=_shade((128, 148, 176), casing_dim) + (255,),
         outline=_shade((220, 235, 250), casing_dim), width=2)

    # airflow: bypass streaks outside + core streaks + exhaust blast
    for k in range(16):
        a = k * 2.39996
        rr = 2.65 + 0.16 * (k % 3)
        xx = -6.2 + ((t * 4.2 + k * 0.79) % 12.6)
        line([(xx, rr * math.cos(a), rr * math.sin(a)),
              (xx + 0.7, rr * math.cos(a), rr * math.sin(a))],
             (165, 228, 255), 3)
    for k in range(10):
        a = k * 2.39996 + 1.1
        rr = 0.5 + 0.1 * (k % 4)
        xx = -5.6 + ((t * 5.0 + k * 1.13) % 11.4)
        col = (255, 180, 90) if xx > 1.6 else (190, 235, 255)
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

    # dimension line under the engine (blueprint overlay)
    s1, _ = project([(-5.05, 0, -3.05)]); s2, _ = project([(5.65, 0, -3.05)])
    if 40 < s1[0, 1] < H - 30 and 40 < s2[0, 1] < H - 30:
        d.line([(s1[0, 0], s1[0, 1]), (s2[0, 0], s2[0, 1])],
               fill=(140, 200, 245, 170), width=2)
        for sx in (s1[0, 0], s2[0, 0]):
            d.line([(sx, s1[0, 1] - 12), (sx, s1[0, 1] + 12)],
                   fill=(140, 200, 245, 170), width=2)

    if highlight:  # glow ring + big label; NO captions anywhere
        name, x, r, col = [p for p in PARTS if p[0] == highlight][0]
        s, _ = project(_ring(x, r + 0.34, 64))
        pts = [tuple(v) for v in s]
        pulse = 0.75 + 0.25 * math.sin(t * 4.0)
        d.line(pts, fill=(255, 210, 90, int(190 * pulse)), width=7)
        d.line(pts, fill=(255, 240, 190, 255), width=2)
        f = _font(54)
        tw = d.textlength(name, font=f)
        anchor, _ = project([(x, 0, r + 0.55)])
        tx = min(max(anchor[0, 0] + 70, 40), W - tw - 90)
        ty = min(max(anchor[0, 1] - 120, 70), H - 170)
        d.line([(anchor[0, 0], anchor[0, 1]), (tx, ty + 36)],
               fill=(255, 210, 90), width=4)
        d.ellipse([anchor[0, 0] - 7, anchor[0, 1] - 7,
                   anchor[0, 0] + 7, anchor[0, 1] + 7], fill=(255, 210, 90))
        d.rectangle([tx, ty, tx + tw + 44, ty + 76], fill=(6, 24, 58, 235),
                    outline=(255, 210, 90), width=3)
        d.text((tx + 22, ty + 9), name, font=f, fill=(255, 238, 190))
    d.rectangle([36, 28, 560, 82], fill=(6, 24, 58, 200))
    d.text((48, 38), "JET ENGINE - BLUEPRINT 360", font=_font(32),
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
    return draw_frame(az, el, dist, tgt, highlight=BEATS[i][1],
                      spin=t * 3.2, t=t)


def _probe_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(out.stdout.strip())


async def _tts_beats(workdir):
    import edge_tts
    files = []
    for i, (text, *_rest) in enumerate(BEATS):
        out = os.path.join(workdir, f"voice_{i}.mp3")
        await edge_tts.Communicate(text, VOICE, rate="+4%").save(out)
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

    sheet = Image.new("RGB", (1920, 540), BG)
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
