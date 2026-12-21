#!/usr/bin/env python3
"""pres4 JOURNEY / MAP PATH. Camera travels a winding dashed route across a
big teal map canvas (2600x3400), parallax bg, glowing vehicle, 6 stations
synced to Alia beats, end pull-back to whole-route mini."""
import math, random
import numpy as np
from engines.present5_common import *  # noqa
from PIL import Image, ImageDraw, ImageFilter

TEAL_D = (6, 35, 31); TEAL = (11, 61, 54); TEAL_L = (23, 96, 82)
CREAM = (244, 234, 210); AMBER = (255, 181, 46); CORAL = (255, 107, 74)
INKT = (8, 42, 37)
CW, CH = 2600, 3400

# path points (route) + station icon offsets alternating sides
PX = [1000, 1600, 1000, 1600, 1000, 1300]
PY = [420, 950, 1480, 2010, 2540, 3070]
SIDE = [-1, 1, -1, 1, -1, 0]
IX = [PX[i] + SIDE[i] * 235 for i in range(6)]     # icon centres
ARR = [0.22, 1.05, 2.02, 4.05, 5.50, 10.45]       # station arrival times

# ---------- route curve (Catmull-Rom) ----------
CTRL = [(1300, 60)] + list(zip(PX, PY)) + [(1300, 3340)]
def catmull(p0, p1, p2, p3, u):
    u2, u3 = u * u, u * u * u
    return tuple(0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * u +
                        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
                        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3)
                 for k in (0, 1))
PATH = []
for i in range(len(CTRL) - 1):
    p0 = CTRL[max(0, i - 1)]; p3 = CTRL[min(len(CTRL) - 1, i + 2)]
    for j in range(36):
        PATH.append(catmull(p0, CTRL[i], CTRL[i + 1], p3, j / 36))
PATH.append(CTRL[-1])
ARC = [0.0]
for i in range(1, len(PATH)):
    ARC.append(ARC[-1] + math.hypot(PATH[i][0] - PATH[i-1][0],
                                    PATH[i][1] - PATH[i-1][1]))
# arc length at each station (ctrl index i+1 -> sample (i+1)*90)
ST_ARC = [ARC[(i + 1) * 36] for i in range(6)]
def path_at_arc(a):
    a = clamp(a, 0, ARC[-1])
    lo, hi = 0, len(ARC) - 1
    while lo < hi:
        mid = (lo + hi) // 2
        if ARC[mid] < a: lo = mid + 1
        else: hi = mid
    i = max(1, lo); d = ARC[i] - ARC[i-1] or 1
    f = (a - ARC[i-1]) / d
    return (lerp(PATH[i-1][0], PATH[i][0], f), lerp(PATH[i-1][1], PATH[i][1], f))

# ---------- parallax map background (padded) ----------
PADX, PADY = 500, 700
def build_bg():
    bw, bh = CW + PADX * 2, CH + PADY * 2
    y = np.linspace(0, 1, bh)[:, None, None]
    arr = np.array(TEAL)[None, None, :] * (1 - y) + np.array(TEAL_D)[None, None, :] * y
    img = Image.fromarray(np.repeat(arr, bw, axis=1).astype(np.uint8)).convert("RGBA")
    rng = random.Random(11)
    # soft blobs (blurred layer)
    bl = Image.new("RGBA", (bw // 2, bh // 2), (0, 0, 0, 0)); bd = ImageDraw.Draw(bl)
    for _ in range(46):
        x, yy = rng.uniform(0, bw / 2), rng.uniform(0, bh / 2)
        r = rng.uniform(90, 340)
        col = TEAL_L if rng.random() < 0.7 else (16, 78, 66)
        bd.ellipse([x - r, yy - r, x + r, yy + r], fill=col + (rng.randint(36, 78),))
    img.alpha_composite(bl.filter(ImageFilter.GaussianBlur(46)).resize((bw, bh), Image.BILINEAR))
    d = ImageDraw.Draw(img)
    # contour rings
    for _ in range(15):
        cx, cy = rng.uniform(0, bw), rng.uniform(0, bh)
        for r in range(60, 420, 58):
            d.ellipse([cx - r, cy - r * 0.72, cx + r, cy + r * 0.72],
                      outline=CREAM + (26,), width=3)
    # dot grid
    for gx in range(90, bw, 150):
        for gy in range(90, bh, 150):
            d.ellipse([gx - 5, gy - 5, gx + 5, gy + 5], fill=CREAM + (16,))
    # little map marks: plus signs + tree clusters
    for _ in range(70):
        x, yy = rng.uniform(60, bw - 60), rng.uniform(60, bh - 60)
        if rng.random() < 0.5:
            d.line([x - 13, yy, x + 13, yy], fill=CREAM + (52,), width=4)
            d.line([x, yy - 13, x, yy + 13], fill=CREAM + (52,), width=4)
        else:
            for dx, dy, r in [(0, 0, 26), (-30, 16, 19), (30, 16, 19)]:
                d.ellipse([x + dx - r, yy + dy - r, x + dx + r, yy + dy + r],
                          fill=(18, 110, 84, 90))
    return img
BG = build_bg().resize(((CW + PADX*2)//2, (CH + PADY*2)//2), Image.BILINEAR)

# ---------- station layers (icon + huge label), 980x880 ----------
SW, SH = 980, 880
def label(d, cx, cy, s, size, fill=CREAM, font=BLACK_F, tr=2):
    lay = text_layer(s, font, size, fill + (255,), tr=tr, pad=36)
    sh = text_layer(s, font, size, (0, 0, 0, 150), tr=tr, pad=36)
    paste_c_layer(d, sh, cx, cy + 10); paste_c_layer(d, lay, cx, cy)
def paste_c_layer(base, lay, cx, cy):
    base.alpha_composite(lay, (int(cx - lay.width / 2), int(cy - lay.height / 2)))
def sub(d, cx, cy, s, fill=AMBER):
    lay = text_layer(s, XB_F, 46, fill + (255,), tr=8, pad=24)
    paste_c_layer(d, lay, cx, cy)

def st_idea():
    img = Image.new("RGBA", (SW, SH), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    cx, cy = SW // 2, 300
    for a in range(0, 360, 36):  # rays
        r1, r2 = 205, 262
        x1, y1 = cx + r1 * math.cos(math.radians(a)), cy + r1 * math.sin(math.radians(a))
        x2, y2 = cx + r2 * math.cos(math.radians(a)), cy + r2 * math.sin(math.radians(a))
        d.line([x1, y1, x2, y2], fill=AMBER + (255,), width=20)
    paste_shadow(img, cx, cy + 30, 330, 330, r=165, alpha=110, blur=34)
    d = ImageDraw.Draw(img)
    d.ellipse([cx - 165, cy - 165, cx + 165, cy + 165], fill=AMBER + (255,))
    d.ellipse([cx - 105, cy - 125, cx - 25, cy - 45], fill=(255, 222, 150, 255))
    # filament
    d.line([cx - 55, cy + 60, cx - 20, cy - 30, cx + 20, cy + 60, cx + 55, cy - 30],
           fill=INKT + (255,), width=13, joint="curve")
    rr(d, [cx - 62, cy + 150, cx + 62, cy + 205], 14, fill=CREAM + (255,))
    rr(d, [cx - 48, cy + 218, cx + 48, cy + 252], 12, fill=CREAM + (210,))
    label(img, cx, 665, "IDEA", 190)
    sub(img, cx, 785, "UNDHA?")
    return img

def st_video():
    img = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    cx, cy = SW // 2, 305
    paste_shadow(img, cx, cy + 26, 640, 420, r=44, alpha=120, blur=34)
    d = ImageDraw.Draw(img)
    rr(d, [cx - 320, cy - 210, cx + 320, cy + 210], 44, fill=CREAM + (255,))
    rr(d, [cx - 320, cy - 210, cx + 320, cy - 128], 44, fill=INKT + (255,))
    d.rectangle([cx - 320, cy - 172, cx + 320, cy - 128], fill=INKT + (255,))
    for i, c in enumerate([CORAL, AMBER, (46, 196, 130)]):
        x = cx - 262 + i * 62
        d.ellipse([x - 19, cy - 188, x + 19, cy - 150], fill=c + (255,))
    d.polygon([(cx - 62, cy - 28), (cx - 62, cy + 128), (cx + 92, cy + 50)],
              fill=AMBER + (255,))
    for i in range(6):  # sprocket holes
        x = cx - 272 + i * 108
        rr(d, [x - 22, cy + 158, x + 22, cy + 188], 8, fill=INKT + (70,))
    label(img, cx, 645, "VIDEO", 168)
    label(img, cx, 795, "READY!", 120, fill=AMBER)
    return img

def st_edit():
    img = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    cx, cy = SW // 2, 300
    paste_shadow(img, cx, cy + 60, 680, 300, r=36, alpha=115, blur=32)
    d = ImageDraw.Draw(img)
    # timeline tracks
    tracks = [(AMBER, 0.86), ((46, 196, 130), 0.58), (CORAL, 0.72)]
    for i, (c, frac) in enumerate(tracks):
        y = cy + 62 + i * 78
        rr(d, [cx - 340, y, cx + 340, y + 54], 16, fill=CREAM + (46,))
        rr(d, [cx - 340, y, cx - 340 + 680 * frac, y + 54], 16, fill=c + (255,))
        for k in range(1, 5):
            x = cx - 340 + k * 136
            d.line([x, y + 6, x, y + 48], fill=INKT + (110,), width=5)
    d.line([cx + 60, cy + 44, cx + 60, cy + 318], fill=CREAM + (255,), width=8)
    d.polygon([(cx + 38, cy + 18), (cx + 82, cy + 18), (cx + 60, cy + 50)],
              fill=CREAM + (255,))
    # scissors above
    sx, sy = cx - 40, cy - 130
    d.line([sx - 150, sy - 120, sx + 190, sy + 95], fill=CREAM + (255,), width=30)
    d.line([sx - 150, sy + 95, sx + 190, sy - 120], fill=CREAM + (255,), width=30)
    d.line([sx + 40, sy - 62, sx + 190, sy - 120], fill=AMBER + (255,), width=30)
    d.line([sx + 40, sy + 40, sx + 190, sy + 95], fill=AMBER + (255,), width=30)
    for dy in (-128, 103):
        d.ellipse([sx - 218, sy + dy - 52, sx - 114, sy + dy + 52],
                  outline=AMBER + (255,), width=26)
    d.ellipse([sx + 2, sy - 24, sx + 50, sy + 24], fill=INKT + (255,))
    label(img, cx, 705, "EDIT", 190)
    sub(img, cx, 822, "JULIE CHESTHUNDHI")
    return img

def phone(d, cx, cy, w, h, screen=CREAM):
    rr(d, [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], 52, fill=INKT + (255,))
    rr(d, [cx - w / 2 + 16, cy - h / 2 + 16, cx + w / 2 - 16, cy + h / 2 - 16],
       40, fill=screen + (255,))
    rr(d, [cx - 62, cy - h / 2 + 34, cx + 62, cy - h / 2 + 62], 14, fill=INKT + (255,))

def st_app():
    img = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    cx, cy = SW // 2, 315
    paste_shadow(img, cx, cy + 30, 360, 560, r=52, alpha=120, blur=34)
    d = ImageDraw.Draw(img)
    phone(d, cx, cy, 360, 560)
    cols = [AMBER, CORAL, (46, 196, 130), (90, 160, 255), (178, 120, 255),
            AMBER, (46, 196, 130), CORAL, (90, 160, 255)]
    for i, c in enumerate(cols):
        x = cx - 104 + (i % 3) * 104; y = cy - 150 + (i // 3) * 118
        rr(d, [x - 40, y - 40, x + 40, y + 40], 22, fill=c + (255,))
    rr(d, [cx - 118, cy + 196, cx + 118, cy + 248], 26, fill=INKT + (255,))
    d.text((cx, cy + 223), "BUILD", font=F(XB_F, 36), fill=CREAM + (255,), anchor="mm")
    # plus badge
    bx, by = cx + 205, cy - 215
    d.ellipse([bx - 72, by - 72, bx + 72, by + 72], fill=AMBER + (255,))
    d.line([bx - 34, by, bx + 34, by], fill=INKT + (255,), width=20)
    d.line([bx, by - 34, bx, by + 34], fill=INKT + (255,), width=20)
    label(img, cx, 705, "APP", 190)
    sub(img, cx, 822, "KUDA BUILD!")
    return img

def st_phone():
    img = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
    cx, cy = SW // 2 - 60, 300
    paste_shadow(img, cx, cy + 30, 340, 540, r=52, alpha=120, blur=34)
    d = ImageDraw.Draw(img)
    phone(d, cx, cy, 340, 540)
    d.ellipse([cx - 66, cy - 190, cx + 66, cy - 58], fill=AMBER + (255,))
    d.text((cx, cy - 122), "J", font=F(SERIF_F, 88), fill=INKT + (255,), anchor="mm")
    for i, wd in enumerate([210, 160, 190]):
        y = cy + 6 + i * 62
        rr(d, [cx - 118, y, cx - 118 + wd, y + 34], 17, fill=INKT + (52,))
    rr(d, [cx - 118, cy + 196, cx + 118, cy + 248], 26, fill=(46, 196, 130, 255))
    d.text((cx, cy + 223), "READY", font=F(XB_F, 34), fill=(255, 255, 255, 255),
           anchor="mm")
    # signal arcs
    for r in (70, 118, 166):
        d.arc([cx + 150 - r, cy - 300 - r, cx + 150 + r, cy - 300 + r],
              start=-58, end=58, fill=AMBER + (255,), width=17)
    d.ellipse([cx + 132, cy - 318, cx + 168, cy - 282], fill=AMBER + (255,))
    label(img, SW // 2, 675, "PHONE", 158)
    label(img, SW // 2, 815, "CHAALU!", 132, fill=AMBER)
    return img

def price_layer():
    """₹10 badge + tokens pill, pops at beat 4 over station 5."""
    img = Image.new("RGBA", (SW, SH), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    bx, by = SW // 2 + 300, 200
    paste_shadow(img, bx, by + 22, 330, 330, r=165, alpha=125, blur=30)
    d = ImageDraw.Draw(img)
    d.ellipse([bx - 168, by - 168, bx + 168, by + 168], fill=AMBER + (255,))
    d.ellipse([bx - 168, by - 168, bx + 168, by + 168], outline=CREAM + (255,), width=10)
    d.text((bx, by - 38), "₹10", font=F(RUPEE_F, 138), fill=INKT + (255,), anchor="mm")
    d.text((bx, by + 78), "KEVALAM", font=F(XB_F, 44), fill=INKT + (255,), anchor="mm")
    # tokens card under badge (clear of label, pin and vehicle)
    rr(d, [bx - 198, 414, bx + 198, 578], 36, fill=INKT + (248,),
       outline=AMBER + (255,), width=4)
    d.text((bx, 474), "10,00,000", font=F(BLACK_F, 64),
           fill=CREAM + (255,), anchor="mm")
    d.text((bx, 538), "FREE TOKENS", font=F(XB_F, 42),
           fill=AMBER + (255,), anchor="mm")
    return img
PRICE = price_layer()

def st_start():
    img = Image.new("RGBA", (SW, SH), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    cx = SW // 2
    # arch poles + banner
    for x in (cx - 330, cx + 330):
        paste_shadow(img, x, 330, 44, 520, r=20, alpha=100, blur=24)
    d = ImageDraw.Draw(img)
    for x in (cx - 330, cx + 330):
        rr(d, [x - 22, 90, x + 22, 580], 20, fill=CREAM + (255,))
        d.ellipse([x - 34, 52, x + 34, 120], fill=AMBER + (255,))
    rr(d, [cx - 372, 108, cx + 372, 248], 34, fill=AMBER + (255,))
    d.text((cx, 180), "START", font=F(BLACK_F, 104), fill=INKT + (255,), anchor="mm")
    # checkered flag
    fx, fy = cx + 88, 300
    d.line([fx, fy, fx, fy + 250], fill=CREAM + (255,), width=14)
    for r in range(4):
        for c in range(6):
            col = INKT if (r + c) % 2 == 0 else CREAM
            d.rectangle([fx + 8 + c * 38, fy + 6 + r * 38,
                         fx + 8 + (c + 1) * 38, fy + 6 + (r + 1) * 38],
                        fill=col + (255,))
    label(img, cx, 695, "JULIE", 172)
    label(img, cx, 830, "READY!", 128, fill=AMBER)
    return img

STATIONS = [st_idea(), st_video(), st_edit(), st_app(), st_phone(), st_start()]
_SRC = []
for _im in STATIONS + [PRICE]:
    _bb = _im.getbbox()
    _SRC.append((_im.crop(_bb), (_bb[0] + _bb[2]) / 2 - SW / 2,
                 (_bb[1] + _bb[3]) / 2 - SH / 2))
_CACHE = {}
def cached_layer(i, nw, alpha):
    nwq = max(4, int(round(nw / 6.0)) * 6)
    aq = round(clamp(alpha) * 20) / 20.0
    key = (i, nwq, aq)
    if key not in _CACHE:
        src, ox, oy = _SRC[i]
        k = nwq / SW
        lay = src.resize((max(2, int(src.width * k)),
                          max(2, int(src.height * k))), Image.BILINEAR)
        if aq < 0.999: lay = set_alpha(lay, aq)
        if len(_CACHE) > 240: _CACHE.clear()
        _CACHE[key] = (lay, ox * k, oy * k)
    return _CACHE[key]

# ---------- camera + vehicle keyframes ----------
FOCUS = [(IX[i] - SIDE[i] * 55, PY[i] + 10) for i in range(6)]
# (t, focus_x, focus_y, scale, vehicle_station_float)
KEYS = [
    (0.00, FOCUS[0][0] + 130, FOCUS[0][1] - 330, 0.90, -0.55),
    (0.50, FOCUS[0][0], FOCUS[0][1], 1.13, 0.0),
    (0.82, FOCUS[0][0] - 26, FOCUS[0][1] + 26, 1.16, -0.02),
    (1.22, FOCUS[1][0], FOCUS[1][1], 1.13, 1.0),
    (1.60, FOCUS[1][0] + 26, FOCUS[1][1] + 30, 1.16, 0.96),
    (2.20, FOCUS[2][0], FOCUS[2][1], 1.13, 2.0),
    (3.35, FOCUS[2][0] - 30, FOCUS[2][1] + 44, 1.17, 1.96),
    (4.20, FOCUS[3][0], FOCUS[3][1], 1.13, 3.0),
    (4.85, FOCUS[3][0] + 30, FOCUS[3][1] + 40, 1.17, 2.96),
    (5.65, FOCUS[4][0], FOCUS[4][1], 1.13, 4.0),
    (7.55, FOCUS[4][0] - 90, FOCUS[4][1] + 66, 1.05, 3.96),
    (8.30, FOCUS[4][0] + 40, FOCUS[4][1] + 30, 1.10, 3.97),
    (9.55, FOCUS[4][0] + 96, FOCUS[4][1] + 96, 1.06, 4.10),
    (10.60, FOCUS[5][0], FOCUS[5][1], 1.12, 5.0),
    (11.35, FOCUS[5][0], FOCUS[5][1] - 30, 1.19, 5.03),
    (12.55, 1300, 1800, 0.44, 5.10),
    (13.00, 1300, 1812, 0.45, 5.10),
]
def cam_at(t):
    if t <= KEYS[0][0]: k = KEYS[0]; return k[1], k[2], k[3], k[4]
    for i in range(len(KEYS) - 1):
        a, b = KEYS[i], KEYS[i + 1]
        if a[0] <= t <= b[0]:
            f = eio(clamp((t - a[0]) / (b[0] - a[0])))
            return tuple(lerp(a[j], b[j], f) for j in (1, 2, 3, 4))
    k = KEYS[-1]; return k[1], k[2], k[3], k[4]

CONFETTI = []
_rng = random.Random(5)
for _ in range(130):
    CONFETTI.append((_rng.uniform(-560, 560), _rng.uniform(0, 900),
                     _rng.uniform(9, 20), _rng.choice([AMBER, CORAL, CREAM,
                     (46, 196, 130), (90, 160, 255)]), _rng.uniform(120, 260),
                     _rng.uniform(0, 6.28)))

def scene(t, beats, total):
    cx, cy, s, veh = cam_at(t)
    # gentle never-static drift (fades during pull-back)
    pb = seg(t, 11.35, 12.55)
    cx += 7 * math.sin(t * 0.8) * (1 - pb); cy += 6 * math.sin(t * 0.63 + 1) * (1 - pb)
    def X(px): return W / 2 + (px - cx) * s
    def Y(py): return H / 2 + (py - cy) * s
    # parallax background crop
    bs = s * 0.88
    bcx = CW / 2 + (cx - CW / 2) * 0.60
    bcy = CH / 2 + (cy - CH / 2) * 0.60
    bw2, bh2 = W / bs, H / bs
    box = (int((bcx + PADX - bw2 / 2) / 2), int((bcy + PADY - bh2 / 2) / 2),
           int((bcx + PADX + bw2 / 2) / 2), int((bcy + PADY + bh2 / 2) / 2))
    img = BG.crop(box).resize((W, H), Image.BILINEAR).convert("RGBA")
    d = ImageDraw.Draw(img)
    # route: faint ahead, cream dashes drawn up to ahead of vehicle
    veh_arc = lerp(ST_ARC[0] - 420, ST_ARC[5], 0)  # placeholder replaced below
    vi = clamp(veh, -0.6, 5.1)
    if vi < 0: veh_arc = ST_ARC[0] + vi * 700
    elif vi >= 5: veh_arc = ST_ARC[5] + (vi - 5) * 700
    else:
        i0 = int(math.floor(vi)); veh_arc = lerp(ST_ARC[i0], ST_ARC[i0 + 1], vi - i0)
    drawn = veh_arc + 520
    pts = [(X(px), Y(py)) for px, py in PATH]
    # underlay
    d.line(pts, fill=CREAM + (16,), width=max(3, int(20 * s)), joint="curve")
    run, run_col = [], None
    def flush():
        if len(run) > 1:
            d.line(run, fill=run_col, width=max(2, int((25 if run_col[3] > 200 else 18) * s)),
                   joint="curve")
    for i in range(len(PATH)):
        on = (ARC[i] % 132) < 68
        col = CREAM + (255,) if ARC[i] <= drawn else CREAM + (64,)
        vis = -90 < pts[i][0] < W + 90 and -90 < pts[i][1] < H + 90
        if on and vis and col == run_col:
            run.append(pts[i])
        else:
            flush(); run, run_col = ([pts[i]] if on and vis else []), col
    flush()
    # station pins on path
    for i in range(6):
        px, py = X(PX[i]), Y(PY[i])
        if -60 < px < W + 60 and -60 < py < H + 60:
            r = 30 * s
            d.ellipse([px - r, py - r, px + r, py + r], fill=INKT + (255,),
                      outline=CREAM + (255,), width=max(2, int(7 * s)))
            d.text((px, py), str(i + 1), font=F(XB_F, max(12, int(34 * s))),
                   fill=AMBER + (255,), anchor="mm")
    # stations (pop on arrival, shrink behind, restore for mini)
    for i in range(6):
        pop = spring(seg(t, ARR[i], ARR[i] + 0.55))
        nxt = ARR[i + 1] if i < 5 else 99
        shrink = lerp(1.0, 0.55, eio(seg(t, nxt, nxt + 0.9)))
        alpha = clamp(pop * 1.8) * lerp(1.0, 0.45, eio(seg(t, nxt, nxt + 0.9)))
        sc = lerp(0.80, 1.0, pop) * shrink
        sc = lerp(sc, 0.66, pb); alpha = lerp(alpha, 1.0, pb)
        sx, sy = X(IX[i]), Y(PY[i] + 60)
        if not (-700 < sx < W + 700 and -700 < sy < H + 700): continue
        nw, nh = max(4, int(SW * s * sc)), max(4, int(SH * s * sc))
        lay2, ox, oy = cached_layer(i, nw, alpha)
        img.alpha_composite(lay2, (int(sx + ox - lay2.width / 2),
                                   int(sy + oy - lay2.height / 2)))
        if i == 4:  # price badge pops on beat 4
            pp = spring(seg(t, 7.74, 8.35))
            if pp > 0:
                psc = lerp(0.55, 1.0, pp) * sc
                nw2, nh2 = max(4, int(SW * s * psc)), max(4, int(SH * s * psc))
                lay3, ox, oy = cached_layer(6, nw2, lerp(clamp(pp * 2.0), 1.0, pb))
                img.alpha_composite(lay3, (int(sx + ox - lay3.width / 2),
                                           int(sy + oy - lay3.height / 2)))
    d = ImageDraw.Draw(img)
    # confetti at finish
    if t > 10.45:
        for dx, dy0, r, c, spd, ph in CONFETTI:
            yy = PY[5] - 420 + ((dy0 + (t - 10.45) * spd) % 980)
            xx = IX[5] + dx + 26 * math.sin(t * 2.2 + ph)
            sx, sy = X(xx), Y(yy)
            if -30 < sx < W + 30 and -30 < sy < H + 30:
                rr2 = r * s
                d.ellipse([sx - rr2, sy - rr2 * 0.6, sx + rr2, sy + rr2 * 0.6],
                          fill=c + (235,))
    # glowing vehicle
    vx, vy = path_at_arc(veh_arc)
    sx, sy = X(vx), Y(vy)
    pulse = 1 + 0.16 * math.sin(t * 5.2)
    for r, a in [(58, 40), (40, 70), (27, 110)]:
        rr2 = r * s * pulse
        d.ellipse([sx - rr2, sy - rr2, sx + rr2, sy + rr2], fill=AMBER + (a,))
    r = 20 * s
    d.ellipse([sx - r, sy - r, sx + r, sy + r], fill=AMBER + (255,),
              outline=CREAM + (255,), width=max(2, int(6 * s)))
    d.polygon([(sx, sy - 58 * s), (sx + 42 * s, sy - 42 * s), (sx, sy - 26 * s)],
              fill=CORAL + (255,))
    d.line([sx, sy - 62 * s, sx, sy - 4 * s], fill=CREAM + (255,),
           width=max(2, int(6 * s)))
    # progress dots, right edge
    cur = beat_at(beats, t)
    for i in range(6):
        yy = H / 2 - 150 + i * 60
        if i <= cur:
            d.ellipse([W - 44, yy - 11, W - 22, yy + 11], fill=AMBER + (255,))
        else:
            d.ellipse([W - 40, yy - 7, W - 26, yy + 7], fill=CREAM + (90,))
    # end title over mini route
    tp = eo(seg(t, 11.9, 12.5))
    if tp > 0:
        lay = text_layer("JULIE READY!", BLACK_F, 104, CREAM + (255,), tr=2, pad=36)
        sh = text_layer("JULIE READY!", BLACK_F, 104, (0, 0, 0, 160), tr=2, pad=36)
        paste_c(img, set_alpha(sh, tp), W / 2, 178 + (1 - tp) * 30)
        paste_c(img, set_alpha(lay, tp), W / 2, 168 + (1 - tp) * 30)
    return img

if __name__ == "__main__":
    cli(scene, "pres4-journey", 246.9, caption_y=1760, dark_pill=True, accent=AMBER)
