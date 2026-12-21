#!/usr/bin/env python3
"""Original paper / newspaper motion-template renderer (1080x1920, full-screen).

Built from the *visible behaviour categories* of public paper-animation
template galleries (template names on public pages). All drawing code,
shapes, words and presets here are original; no third-party code, assets,
branding or media. Config-driven: a video = list of scenes, each scene =
{template, duration, ...params}. Output is the main edit full-screen only.
Deps: Pillow + numpy + ffmpeg. Fonts: bundled Google Fonts (OFL) in ../fonts.
"""
import json, math, os, random, subprocess, sys, wave, struct
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1920, 24
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FD = os.path.join(ROOT, "fonts")
FONTS = {
    "anton": "anton.ttf", "archivo_black": "archivo-black.ttf",
    "archivo": "archivo.ttf", "cinzel": "cinzel.ttf",
    "inter": "inter-tight.ttf", "montserrat": "montserrat.ttf",
    "playfair": "playfair-italic.ttf",
}
MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
_fc = {}
def font(size, kind="anton"):
    size = max(8, int(size)); k = (size, kind)
    if k not in _fc:
        path = MONO if kind == "mono" else os.path.join(FD, FONTS.get(kind, "anton.ttf"))
        _fc[k] = ImageFont.truetype(path, size)
    return _fc[k]

def clamp(v, a=0.0, b=1.0): return max(a, min(b, v))
def lerp(a, b, t): return a + (b - a) * t
def eo(t): t = clamp(t); return 1 - (1 - t) ** 3
def eio(t): t = clamp(t); return t * t * (3 - 2 * t)
def eback(t, c=1.70158):
    t = clamp(t); return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2
def seg(t, start, dur): return clamp((t - start) / dur) if dur > 0 else 1.0
def hexc(s, default=(20, 18, 16)):
    if isinstance(s, (list, tuple)): return tuple(s)
    if isinstance(s, str) and s.startswith("#") and len(s) == 7:
        return tuple(int(s[i:i+2], 16) for i in (1, 3, 5))
    return default
def mix(a, b, t): return tuple(int(lerp(a[i], b[i], t)) for i in range(3))

INK = (24, 21, 18); RED = (214, 40, 40); CREAM = (244, 238, 224)

def tw(d, s, f): return d.textbbox((0, 0), s, font=f)[2]
def th(d, s, f):
    b = d.textbbox((0, 0), s, font=f); return b[3] - b[1]
def fit(d, s, max_w, size, kind="anton"):
    while size > 16 and tw(d, s, font(size, kind)) > max_w: size -= 4
    return font(size, kind)
def ctext(d, cx, cy, s, f, fill, stroke=0, sfill=(0, 0, 0)):
    b = d.textbbox((0, 0), s, font=f)
    d.text((cx - (b[2]-b[0])/2 - b[0], cy - (b[3]-b[1])/2 - b[1]), s,
           font=f, fill=fill, stroke_width=stroke, stroke_fill=sfill)
    return b[2] - b[0]
def tracked(d, cx, cy, s, f, fill, track=10):
    widths = [tw(d, ch, f) for ch in s]
    total = sum(widths) + track * (len(s) - 1); x = cx - total / 2
    for ch, wch in zip(s, widths):
        b = d.textbbox((0, 0), ch, font=f)
        d.text((x - b[0], cy - (b[3]-b[1])/2 - b[1]), ch, font=f, fill=fill)
        x += wch + track
    return total

_bg = {}
def paper_bg(tint=CREAM, seed=7):
    key = (tint, seed)
    if key in _bg: return _bg[key].copy()
    img = Image.new("RGB", (W, H), tint); d = ImageDraw.Draw(img)
    rng = random.Random(seed)
    for _ in range(2600):  # paper grain
        x, y = rng.randrange(W), rng.randrange(H); r = rng.choice((1, 1, 2))
        c = mix(tint, (120, 105, 80), rng.uniform(0.05, 0.16))
        d.ellipse([x, y, x + r, y + r], fill=c)
    for _ in range(26):  # fibres
        x, y = rng.randrange(W), rng.randrange(H); a = rng.uniform(0, 6.28)
        d.line([x, y, x + 14 * math.cos(a), y + 14 * math.sin(a)],
               fill=mix(tint, (130, 115, 90), 0.18), width=1)
    vig = Image.new("L", (W // 4, H // 4), 0); vd = ImageDraw.Draw(vig)
    vd.ellipse([-70, -90, W // 4 + 70, H // 4 + 90], fill=255)
    vig = vig.filter(ImageFilter.GaussianBlur(46)).resize((W, H))
    img = Image.composite(img, Image.new("RGB", (W, H), mix(tint, (60, 48, 32), 0.28)), vig)
    _bg[key] = img
    return img.copy()

def shadow_paste(img, sprite, xy, blur=14, alpha=90, off=(0, 14)):
    sh = Image.new("RGBA", sprite.size, (0, 0, 0, 0))
    sh.putalpha(sprite.split()[3].point(lambda a: int(a * alpha / 255)))
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    img.paste(sh, (xy[0] + off[0], xy[1] + off[1]), sh)
    img.paste(sprite, xy, sprite)

def jagged_poly(x0, y0, x1, y1, rng, amp=16, step=54):
    pts = []
    x = x0
    while x < x1: pts.append((x, y0 + rng.uniform(-amp, amp))); x += step
    pts.append((x1, y0 + rng.uniform(-amp, amp)))
    y = y0
    while y < y1: pts.append((x1 + rng.uniform(-amp, amp), y)); y += step
    pts.append((x1 + rng.uniform(-amp, amp), y1))
    x = x1
    while x > x0: pts.append((x, y1 + rng.uniform(-amp, amp))); x -= step
    pts.append((x0, y1 + rng.uniform(-amp, amp)))
    y = y1
    while y > y0: pts.append((x0 + rng.uniform(-amp, amp), y)); y -= step
    return pts

def fake_columns(d, x, y, w, h, rng, ink=(70, 64, 56), lh=17, cols=2, gap=34):
    cw = (w - gap * (cols - 1)) / cols
    for c in range(cols):
        cx = x + c * (cw + gap); cy = y
        while cy < y + h:
            if rng.random() < 0.10: cy += lh * 1.4; continue  # paragraph break
            lw = cw * rng.uniform(0.72, 1.0)
            d.rounded_rectangle([cx, cy, cx + lw, cy + 6], radius=3, fill=ink)
            cy += lh

def halftone_box(d, x, y, w, h, rng, base=(196, 186, 166)):
    d.rectangle([x, y, x + w, y + h], fill=base)
    for yy in range(int(y) + 12, int(y + h) - 8, 22):
        for xx in range(int(x) + 12, int(x + w) - 8, 22):
            v = 0.5 + 0.5 * math.sin(xx * 0.011 + yy * 0.017 + rng.uniform(-0.4, 0.4))
            r = 2 + 6 * v
            d.ellipse([xx - r, yy - r, xx + r, yy + r], fill=mix(base, (52, 46, 40), 0.25 + 0.55 * v))
    d.rectangle([x, y, x + w, y + h], outline=(90, 80, 66), width=3)

MASTHEADS = ["THE DAILY CUT", "MORNING PAPER", "THE CITY POST", "EVENING TIMES", "THE SUNDAY EDIT"]
HEADLINES = ["STORIES THAT\nSTOP THE SCROLL", "PAPER IS\nBACK IN STYLE", "SMALL TOWN,\nBIG HEADLINE",
             "THE EDIT\nEVERYONE COPIES", "INK, GLUE &\nGOOD TIMING"]
_pages = {}
def newspaper_page(variant):
    if variant in _pages: return _pages[variant]
    rng = random.Random(100 + variant * 37)
    tint = [(238, 231, 214), (232, 224, 204), (242, 236, 222), (228, 218, 196), (236, 228, 208)][variant % 5]
    img = paper_bg(tint, seed=40 + variant); d = ImageDraw.Draw(img)
    d.line([70, 210, W - 70, 210], fill=INK, width=5)
    ctext(d, W/2, 150, MASTHEADS[variant % 5], fit(d, MASTHEADS[variant % 5], 880, 92, "cinzel"), INK)
    tracked(d, W/2, 252, "VOL. 12  ·  PRICE: ONE GOOD IDEA", font(30, "montserrat"), (96, 86, 72), 4)
    d.line([70, 292, W - 70, 292], fill=INK, width=2)
    lines = HEADLINES[variant % 5].split("\n")
    y = 420
    for ln in lines:
        ctext(d, W/2, y, ln, fit(d, ln, 920, 118, "archivo_black"), INK); y += 128
    if variant % 2 == 0:
        halftone_box(d, 90, 700, 900, 430, rng)
        fake_columns(d, 90, 1180, 900, 560, rng, cols=3)
    else:
        fake_columns(d, 90, 700, 430, 1000, rng, cols=1)
        halftone_box(d, 560, 700, 430, 520, rng)
        fake_columns(d, 560, 1270, 430, 430, rng, cols=1)
    d.line([70, 1780, W - 70, 1780], fill=INK, width=3)
    tracked(d, W/2, 1830, "PRINTED WITH INK AND PATIENCE", font(28, "montserrat"), (96, 86, 72), 5)
    _pages[variant] = img
    return img

# ---------------------------------------------------------------- engines
# Each: draw(img, d, p, t, dur)  t = seconds into scene. p = scene params.

def e_text_match_cut(img, d, p, t, dur):
    word = p.get("word", "JULIE"); accent = hexc(p.get("accent", "#D62828"))
    step = float(p.get("cut_every", 0.7))
    idx = int(t / step)
    page = newspaper_page(idx % 5)
    img.paste(page, (0, 0)); d = ImageDraw.Draw(img)
    # fixed centre band with torn edges; keyword never moves (match cut)
    rng = random.Random(9)
    band = jagged_poly(-30, 800, W + 30, 1140, rng, amp=13, step=64)
    d.polygon([(x, y + 16) for x, y in band], fill=(70, 58, 44))
    d.polygon(band, fill=(248, 243, 230))
    since = t - idx * step
    punch = 1 + 0.05 * math.exp(-since * 9)
    f = fit(d, word, 880, int(p.get("size", 250) * punch), "anton")
    ctext(d, W/2, 958, word, f, INK)
    uw = 300 * eo(seg(since, 0, 0.3))
    d.rounded_rectangle([W/2 - uw/2, 1096, W/2 + uw/2, 1110], radius=7, fill=accent)
    if p.get("sub"):
        f = font(46, "playfair"); wch = tw(d, p["sub"], f)
        d.rounded_rectangle([W/2 - wch/2 - 36, 1206, W/2 + wch/2 + 36, 1286], radius=40,
                            fill=(248, 243, 230))
        ctext(d, W/2, 1246, p["sub"], f, (70, 60, 48))

def e_comment_match_cut(img, d, p, t, dur):
    word = p.get("word", "TRENDY"); accent = hexc(p.get("accent", "#D62828"))
    img.paste(paper_bg(hexc(p.get("paper", "#F4EEDF"), CREAM), 11), (0, 0))
    d = ImageDraw.Draw(img)
    # comment card
    slide = eo(seg(t, 0, 0.55)); shrink = eio(seg(t, 1.25, 0.75))
    cw, ch = 880, 330
    cx, cy = W/2, lerp(1250, 900, slide) - 260 * shrink
    scale = lerp(1.0, 0.72, shrink)
    card = Image.new("RGBA", (cw, ch), (0, 0, 0, 0)); cd = ImageDraw.Draw(card)
    cd.rounded_rectangle([4, 4, cw - 4, ch - 4], radius=44, fill=(255, 255, 252, 255),
                         outline=(214, 205, 188, 255), width=3)
    cd.ellipse([44, 44, 164, 164], fill=accent + (255,))
    ctext(cd, 104, 104, p.get("initial", "a"), font(74, "archivo_black"), (255, 255, 255))
    cd.text((196, 52), p.get("user", "@creator"), font=font(48, "montserrat"), fill=INK)
    cd.text((196, 116), "2h  ·  liked by many", font=font(34, "inter"), fill=(140, 132, 118))
    pre = p.get("pre", "this edit is "); post = p.get("post", " fr")
    fnt = font(62, "inter"); x = 52; y = 216
    cd.text((x, y), pre, font=fnt, fill=INK); x += tw(cd, pre, fnt)
    hl = eo(seg(t, 0.65, 0.35))
    if hl > 0:
        ww = tw(cd, word, font(62, "archivo_black"))
        cd.rounded_rectangle([x - 8, y - 4, x - 8 + (ww + 16) * hl, y + 80], radius=14,
                             fill=(255, 214, 64, 255))
    cd.text((x, y), word, font=font(62, "archivo_black"), fill=INK)
    x += tw(cd, word, font(62, "archivo_black"))
    cd.text((x, y), post, font=fnt, fill=INK)
    if scale != 1.0:
        card = card.resize((int(cw * scale), int(ch * scale)), Image.LANCZOS)
    fade = 1 - 0.82 * shrink
    if fade < 1:
        card.putalpha(card.split()[3].point(lambda a: int(a * fade)))
    shadow_paste(img, card, (int(cx - card.width/2), int(cy - card.height/2)), alpha=70)
    d = ImageDraw.Draw(img)
    # the word itself scales up to headline (match cut)
    grow = eback(seg(t, 1.35, 0.85), c=1.2)
    if grow > 0.02:
        size = int(lerp(62, p.get("size", 238), clamp(grow)))
        f = fit(d, word, 920, size, "anton")
        wy = lerp(cy + 66 * scale, 900, eio(seg(t, 1.35, 0.85)))
        ctext(d, W/2, wy, word, f, INK)
        circ = eo(seg(t, 2.25, 0.6))
        if circ > 0:  # hand circle
            pts = []
            for i in range(int(90 * circ) + 1):
                a = -0.4 + i / 90 * math.pi * 2.15
                rx = 470 + 14 * math.sin(a * 3); ry = 185 + 10 * math.cos(a * 2)
                pts.append((W/2 + rx * math.cos(a), 900 + ry * math.sin(a)))
            if len(pts) > 1: d.line(pts, fill=accent, width=11, joint="curve")
    if p.get("sub") and t > 2.6:
        ctext(d, W/2, 1240, p["sub"], font(50, "playfair"), (70, 60, 48))

_pieces = {}
def torn_piece(i, w, h):
    key = (i, w, h)
    if key in _pieces: return _pieces[key]
    rng = random.Random(300 + i * 53)
    sp = Image.new("RGBA", (w + 60, h + 60), (0, 0, 0, 0)); sd = ImageDraw.Draw(sp)
    poly = jagged_poly(30, 30, 30 + w, 30 + h, rng, amp=17, step=58)
    tint = [(238, 231, 214), (226, 216, 194), (244, 238, 224), (216, 204, 180)][i % 4]
    sd.polygon(poly, fill=tint + (255,))
    mask = Image.new("L", sp.size, 0); ImageDraw.Draw(mask).polygon(poly, fill=255)
    inner = Image.new("RGBA", sp.size, (0, 0, 0, 0)); idr = ImageDraw.Draw(inner)
    if i % 3 == 0:
        halftone_box(idr, 70, 70, w - 80, h - 110, rng)
    elif i % 3 == 1:
        idr.text((66, 56), ["EXTRA!", "NEWS", "DAILY", "POST"][i % 4],
                 font=font(74, "cinzel"), fill=INK + (255,))
        fake_columns(idr, 66, 160, w - 90, h - 190, rng, cols=2)
    else:
        fake_columns(idr, 66, 66, w - 90, h - 110, rng, cols=2)
    sp.paste(Image.composite(inner, Image.new("RGBA", sp.size, (0, 0, 0, 0)), mask), (0, 0),
             Image.composite(inner, Image.new("RGBA", sp.size, (0, 0, 0, 0)), mask))
    sd = ImageDraw.Draw(sp); sd.line(poly + [poly[0]], fill=(250, 246, 236, 255), width=5)
    _pieces[key] = sp
    return sp

def e_torn_headline_reveal(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#D62828"))
    img.paste(paper_bg((36, 32, 30), 13), (0, 0)); d = ImageDraw.Draw(img)
    specs = [  # w,h, final cx,cy, angle, from dx,dy
        (640, 520, 330, 560, -7, -760, -500), (600, 480, 760, 520, 6, 780, -460),
        (660, 560, 320, 1330, 5, -800, 520), (620, 540, 770, 1360, -6, 800, 560),
        (560, 420, 540, 330, 3, 0, -760), (580, 430, 540, 1620, -4, 0, 780),
    ]
    for i, (w, h, cx, cy, ang, dx, dy) in enumerate(specs):
        pr = eo(seg(t, i * 0.13, 0.75))
        if pr <= 0: continue
        sp = torn_piece(i, w, h)
        rot = sp.rotate(lerp(ang * 3.2, ang, pr), resample=Image.BICUBIC, expand=True)
        x = lerp(cx + dx, cx, pr) - rot.width / 2
        y = lerp(cy + dy, cy, pr) - rot.height / 2
        shadow_paste(img, rot, (int(x), int(y)), alpha=110)
    d = ImageDraw.Draw(img)
    lines = p.get("lines") or ["PAPER", "CUTS"]
    reveal = eo(seg(t, 0.95, 0.8))
    if reveal > 0:
        layer = Image.new("RGBA", (W, H), (0, 0, 0, 0)); ld = ImageDraw.Draw(layer)
        y = 830
        for ln in lines:
            f = fit(ld, ln, 900, p.get("size", 252), "anton")
            ctext(ld, W/2, y, ln, f, (248, 243, 230, 255), stroke=10, sfill=INK + (255,))
            y += 262
        mask = Image.new("L", (W, H), 0); md = ImageDraw.Draw(mask)
        md.rectangle([0, 0, W * reveal, H], fill=255)
        img.paste(Image.composite(layer, Image.new("RGBA", (W, H), (0, 0, 0, 0)), mask), (0, 0),
                  Image.composite(layer, Image.new("RGBA", (W, H), (0, 0, 0, 0)), mask))
        d = ImageDraw.Draw(img)
        ex = W * reveal
        if reveal < 1:  # torn reveal edge
            rng = random.Random(5)
            pts = [(ex + rng.uniform(-16, 16), yy) for yy in range(620, 1320, 46)]
            d.line(pts, fill=accent, width=9, joint="curve")
    if p.get("sub") and t > 2.1:
        f = font(52, "playfair"); wch = tw(d, p["sub"], f)
        d.rounded_rectangle([W/2 - wch/2 - 40, 1364, W/2 + wch/2 + 40, 1452], radius=44, fill=INK)
        ctext(d, W/2, 1408, p["sub"], f, (248, 243, 230))

CHIP_STYLES = [  # bg, fg, font kind
    ((214, 40, 40), (255, 246, 230), "anton"), ((248, 243, 230), INK, "cinzel"),
    ((24, 21, 18), (255, 214, 64), "archivo_black"), ((255, 214, 64), INK, "montserrat"),
    ((238, 231, 214), (214, 40, 40), "playfair"), ((37, 99, 235), (255, 255, 255), "anton"),
    ((248, 243, 230), INK, "archivo_black"), ((20, 120, 90), (255, 246, 230), "cinzel"),
]
def e_magazine_letters(img, d, p, t, dur):
    img.paste(paper_bg(hexc(p.get("paper", "#EFE7D3"), CREAM), 17), (0, 0))
    d = ImageDraw.Draw(img)
    rng = random.Random(21)
    rows = p.get("rows") or ["TRENDY", "EDIT"]
    size = p.get("size", 196)
    y = 760 if len(rows) > 1 else 900
    idx = 0
    for row in rows:
        widths = []
        for ch in row:
            f = font(size, CHIP_STYLES[idx % len(CHIP_STYLES)][2]); idx += 1
            widths.append(tw(d, ch, f) + 52)
        idx -= len(row)
        total = sum(widths) + 16 * (len(row) - 1)
        if total > 960:  # shrink row to fit
            k = 960 / total; widths = [w * k for w in widths]
        else:
            k = 1.0
        x = W/2 - sum(widths)/2 - 8 * (len(row) - 1)
        for j, ch in enumerate(row):
            bg, fg, kind = CHIP_STYLES[idx % len(CHIP_STYLES)]
            ang = rng.uniform(-7, 7); dy = rng.uniform(-16, 16)
            pop = eback(seg(t, 0.12 + idx * 0.11, 0.5), c=2.0)
            idx += 1
            if pop <= 0.02:
                x += widths[j] + 16; continue
            cw, chh = int(widths[j] * pop), int((size * k + 64) * pop)
            if cw < 12 or chh < 12:
                x += widths[j] + 16; continue
            chip = Image.new("RGBA", (cw + 24, chh + 24), (0, 0, 0, 0)); cd = ImageDraw.Draw(chip)
            poly = jagged_poly(12, 12, 12 + cw, 12 + chh, random.Random(idx * 7), amp=6, step=44)
            cd.polygon(poly, fill=bg + (255,))
            f = font(int(size * k * pop), kind)
            ctext(cd, chip.width/2, chip.height/2, ch, f, fg)
            if j % 3 == 1:  # tape strip
                cd.rectangle([chip.width/2 - 52, 0, chip.width/2 + 52, 34],
                             fill=(250, 240, 200, 165))
            rot = chip.rotate(ang, resample=Image.BICUBIC, expand=True)
            shadow_paste(img, rot, (int(x + widths[j]/2 - rot.width/2),
                                    int(y + dy - rot.height/2)), alpha=80, blur=10, off=(0, 10))
            x += widths[j] + 16
        y += int(size * 1.42)
    d = ImageDraw.Draw(img)
    if p.get("sub") and t > 1.9:
        ctext(d, W/2, y + 90, p["sub"], font(52, "playfair"), (70, 60, 48))

def e_text_trail(img, d, p, t, dur):
    word = p.get("word", "MOTION"); accent = hexc(p.get("accent", "#D62828"))
    img.paste(paper_bg(hexc(p.get("paper", "#F4EEDF"), CREAM), 19), (0, 0))
    d = ImageDraw.Draw(img)
    # dotted guide path
    def pos(tt):
        pr = eio(seg(tt, 0.15, 1.9))
        x = lerp(240, W/2, pr)
        y = lerp(560, 900, pr) + math.sin(pr * math.pi * 2.2) * 190 * (1 - pr)
        return x, y
    for i in range(46):
        pr = i / 45
        x = lerp(240, W/2, pr); y = lerp(560, 900, pr) + math.sin(pr * math.pi * 2.2) * 190 * (1 - pr)
        if i % 2 == 0: d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(176, 164, 142))
    f = fit(d, word, 860, p.get("size", 208), "anton")
    # echo trail: past positions, fading
    for k in range(9, 0, -1):
        tt = t - k * 0.075
        if tt < 0.15: continue
        x, y = pos(tt); a = (10 - k) / 10
        col = mix(CREAM, accent if k % 3 == 0 else INK, 0.16 + 0.5 * a * 0.55)
        ctext(d, x, y, word, f, col)
    x, y = pos(t)
    ctext(d, x, y, word, f, INK)
    circ = eo(seg(t, 2.0, 0.6))
    if circ > 0:
        pts = []
        for i in range(int(96 * circ) + 1):
            a = -0.5 + i / 96 * math.pi * 2.2
            rx = 468 + 16 * math.sin(a * 3 + 1); ry = 178 + 12 * math.cos(a * 2)
            pts.append((W/2 + rx * math.cos(a), 900 + ry * math.sin(a)))
        if len(pts) > 1: d.line(pts, fill=accent, width=11, joint="curve")
    link = eo(seg(t, 2.6, 0.45))
    if link > 0:  # connect line to handwritten note
        x0, y0, x1, y1 = W/2 + 330, 1052, 760, 1300
        pts = []
        for i in range(int(40 * link) + 1):
            pr = i / 40
            pts.append((lerp(x0, x1, pr), lerp(y0, y1, pr) + math.sin(pr * math.pi) * 60))
        if len(pts) > 1: d.line(pts, fill=INK, width=7, joint="curve")
        if link >= 1:
            d.polygon([(x1, y1), (x1 - 34, y1 - 6), (x1 - 12, y1 - 34)], fill=INK)
            ctext(d, 700, 1408, p.get("note", "look here"), font(72, "playfair"), accent)

def e_typewriter(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#D62828"))
    img.paste(paper_bg((44, 40, 38), 23), (0, 0)); d = ImageDraw.Draw(img)
    lines = p.get("lines") or ["Dear viewer,", "this story", "starts now."]
    fnt = font(p.get("size", 66), "mono")
    total_chars = sum(len(s) for s in lines)
    typed = int(total_chars * eio(seg(t, 0.35, dur - 1.15)))
    # current line / carriage offset: sheet slides left as you type, snaps back
    seen, cur_line, cur_col = 0, 0, 0
    for i, s in enumerate(lines):
        if typed <= seen + len(s):
            cur_line, cur_col = i, typed - seen; break
        seen += len(s)
    else:
        cur_line, cur_col = len(lines) - 1, len(lines[-1])
    char_w = tw(d, "M", fnt)
    carriage = 0 if typed >= total_chars else -cur_col * char_w * 0.55
    # paper sheet
    sheet = Image.new("RGBA", (820, 880), (0, 0, 0, 0)); sd = ImageDraw.Draw(sheet)
    sd.rounded_rectangle([6, 6, 814, 874], radius=10, fill=(248, 243, 230, 255))
    sd.line([70, 120, 750, 120], fill=(196, 186, 166, 255), width=3)
    seen = 0
    for i, s in enumerate(lines):
        n = max(0, min(len(s), typed - seen)); seen += len(s)
        if n <= 0: continue
        col = accent if i == len(lines) - 1 else INK
        sd.text((76, 190 + i * 118), s[:n], font=fnt, fill=col + (255,))
        if i == cur_line and typed < total_chars and int(t * 2.4) % 2 == 0:
            cx = 76 + n * char_w
            sd.rectangle([cx + 4, 196 + i * 118, cx + 34, 196 + i * 118 + 62], fill=INK + (255,))
    if typed >= total_chars:
        sd.text((76, 190 + len(lines) * 118 + 26), "— 30 —", font=font(44, "mono"),
                fill=(120, 110, 94, 255))
    sx = int(max(56, W/2 - 410 + carriage)); sy = 330
    shadow_paste(img, sheet, (sx, sy), alpha=120, blur=18, off=(0, 20))
    d = ImageDraw.Draw(img)
    # typewriter body
    d.rounded_rectangle([90, 1240, W - 90, 1620], radius=56, fill=(28, 26, 28))
    d.rounded_rectangle([90, 1240, W - 90, 1330], radius=40, fill=(48, 44, 48))
    d.rounded_rectangle([150, 1188, W - 150, 1268], radius=38, fill=(18, 17, 19))  # roller
    d.ellipse([104, 1196, 176, 1268], fill=(70, 64, 70)); d.ellipse([W - 176, 1196, W - 104, 1268], fill=(70, 64, 70))
    rng = random.Random(3)
    for r in range(3):
        for c in range(9):
            kx = 196 + c * 86 + (r % 2) * 40; ky = 1406 + r * 74
            pressed = (int(t * 9) + r * 9 + c) % 27 == 0 and typed < total_chars
            d.ellipse([kx - 32, ky - 32 + (7 if pressed else 0), kx + 32, ky + 32 + (7 if pressed else 0)],
                      fill=(214, 40, 40) if pressed else (236, 230, 216))
            ctext(d, kx, ky + (7 if pressed else 0), ["QWERTYUIO", "ASDFGHJKL", "ZXCVBNM··"][r][c],
                  font(34, "montserrat"), INK if not pressed else (255, 255, 255))
    d.rounded_rectangle([330, 1628, 750, 1684], radius=28, fill=(236, 230, 216))  # space bar

def e_receipt_printer(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#D62828"))
    img.paste(paper_bg((52, 58, 66), 29), (0, 0)); d = ImageDraw.Draw(img)
    items = p.get("items") or [["HOOK", "0.00"], ["PAPER CUTS", "0.00"], ["BIG TYPE", "0.00"],
                                ["GOOD STORY", "0.00"]]
    grow = eio(seg(t, 0.3, dur - 1.0))
    pw = 700; px = W/2 - pw/2; top = 470
    full_h = 300 + len(items) * 96 + 330
    ph = int(full_h * grow)
    if ph > 40:
        receipt = Image.new("RGBA", (pw + 40, full_h + 60), (0, 0, 0, 0))
        rd = ImageDraw.Draw(receipt)
        rng = random.Random(8)
        pts = [(20, 10), (20 + pw, 10), (20 + pw, 10 + full_h)]
        x = 20 + pw  # jagged torn bottom edge
        while x > 20:
            pts.append((x - 22, 10 + full_h + rng.choice((0, 20, 4, 24)))); x -= 44
        pts.append((20, 10 + full_h))
        rd.polygon(pts, fill=(250, 248, 242, 255))
        ctext(rd, 20 + pw/2, 96, p.get("shop", "JULIE MART"), font(76, "anton"), INK)
        ctext(rd, 20 + pw/2, 168, p.get("sub", "fresh edits daily"), font(40, "playfair"), (110, 102, 90))
        rd.line([70, 222, 20 + pw - 50, 222], fill=INK, width=4)
        y = 290
        for name, price in items:
            rd.text((76, y), name, font=font(52, "mono"), fill=INK)
            pr = str(price); rd.text((20 + pw - 76 - tw(rd, pr, font(52, "mono")), y),
                                     pr, font=font(52, "mono"), fill=INK)
            for xx in range(76, 20 + pw - 70, 26):
                rd.line([xx, y + 76, xx + 14, y + 76], fill=(176, 168, 152), width=3)
            y += 96
        rd.text((76, y + 8), "TOTAL", font=font(64, "mono"), fill=accent)
        tot = p.get("total", "FREE")
        rd.text((20 + pw - 76 - tw(rd, tot, font(64, "mono")), y + 8), tot,
                font=font(64, "mono"), fill=accent)
        bx = 170; rng2 = random.Random(4)  # barcode
        while bx < 20 + pw - 170:
            bw2 = rng2.choice((5, 9, 14, 6))
            rd.rectangle([bx, y + 120, bx + bw2, y + 230], fill=INK)
            bx += bw2 + rng2.choice((5, 8, 12))
        ctext(rd, 20 + pw/2, y + 286, "THANK YOU · COME AGAIN", font(34, "montserrat"), (110, 102, 90))
        crop = receipt.crop((0, 0, pw + 40, ph + 40))
        shadow_paste(img, crop, (int(px - 20), top), alpha=110, blur=16, off=(0, 16))
        d = ImageDraw.Draw(img)
    # printer body on top
    d.rounded_rectangle([110, 300, W - 110, 520], radius=48, fill=(24, 24, 28))
    d.rounded_rectangle([110, 300, W - 110, 392], radius=44, fill=(52, 52, 60))
    d.rounded_rectangle([px - 26, 452, px + pw + 26, 492], radius=20, fill=(10, 10, 12))
    blink = int(t * 2) % 2 == 0
    d.ellipse([W - 210, 336, W - 178, 368], fill=(60, 220, 120) if blink else (30, 110, 60))
    ctext(d, W/2 - 40, 352, "RECEIPT", font(44, "montserrat"), (220, 222, 228))

def e_magnetic_text(img, d, p, t, dur):
    word = p.get("word", "MAGNETIC"); accent = hexc(p.get("accent", "#D62828"))
    img.paste(paper_bg(hexc(p.get("paper", "#F4EEDF"), CREAM), 31), (0, 0))
    d = ImageDraw.Draw(img)
    rng = random.Random(42)
    f = fit(d, word, 900, p.get("size", 196), "anton")
    widths = [tw(d, ch, f) for ch in word]
    total = sum(widths) + 14 * (len(word) - 1)
    x = W/2 - total/2; targets = []
    for wch in widths:
        targets.append(x + wch/2); x += wch + 14
    starts = [(rng.uniform(130, W - 130), rng.uniform(420, 1500), rng.uniform(-38, 38))
              for _ in word]
    # horseshoe magnet sweeps above, letters snap in one by one
    mx = lerp(220, W - 220, eio(seg(t, 0.2, 2.2)))
    my = 560 + math.sin(t * 2.4) * 26
    for i, ch in enumerate(word):
        pr = seg(t, 0.35 + i * 0.24, 0.55)
        sx, sy, sang = starts[i]
        if pr <= 0:
            cx, cy, ang, col = sx, sy, sang, mix(CREAM, INK, 0.45)
        else:
            e = eback(pr, c=2.4)
            cx = lerp(sx, targets[i], clamp(e)); cy = lerp(sy, 980, clamp(e))
            ang = lerp(sang, 0, clamp(e)); col = INK
            if pr >= 1 and t - (0.35 + i * 0.24 + 0.55) < 0.4:  # snap ring
                rr = 90 + 130 * eo(seg(t, 0.35 + i * 0.24 + 0.55, 0.4))
                d.ellipse([targets[i] - rr, 980 - rr * 0.62, targets[i] + rr, 980 + rr * 0.62],
                          outline=mix(CREAM, accent, 0.65), width=6)
        glyph = Image.new("RGBA", (int(widths[i]) + 60, f.size + 70), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glyph)
        ctext(gd, glyph.width/2, glyph.height/2, ch, f, col + (255,))
        rot = glyph.rotate(ang, resample=Image.BICUBIC, expand=True)
        img.paste(rot, (int(cx - rot.width/2), int(cy - rot.height/2)), rot)
    d = ImageDraw.Draw(img)
    # magnet (drawn last, on top)
    d.arc([mx - 105, my - 130, mx + 105, my + 80], start=180, end=360, fill=accent, width=64)
    d.rectangle([mx - 137, my - 26, mx - 73, my + 96], fill=accent)
    d.rectangle([mx + 73, my - 26, mx + 137, my + 96], fill=accent)
    d.rectangle([mx - 137, my + 56, mx - 73, my + 96], fill=(226, 228, 232))
    d.rectangle([mx + 73, my + 56, mx + 137, my + 96], fill=(226, 228, 232))
    done = eo(seg(t, 0.35 + len(word) * 0.24 + 0.5, 0.4))
    if done > 0:
        uw = total * done
        d.rounded_rectangle([W/2 - uw/2, 1128, W/2 + uw/2, 1144], radius=8, fill=accent)
    if p.get("sub") and t > 3.0:
        ctext(d, W/2, 1260, p["sub"], font(52, "playfair"), (70, 60, 48))

def _bez(p0, p1, p2, pr):
    x = (1-pr)**2 * p0[0] + 2*(1-pr)*pr * p1[0] + pr**2 * p2[0]
    y = (1-pr)**2 * p0[1] + 2*(1-pr)*pr * p1[1] + pr**2 * p2[1]
    dx = 2*(1-pr)*(p1[0]-p0[0]) + 2*pr*(p2[0]-p1[0])
    dy = 2*(1-pr)*(p1[1]-p0[1]) + 2*pr*(p2[1]-p1[1])
    return (x, y), math.degrees(math.atan2(dy, dx))

def e_paper_flight(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#D62828"))
    img.paste(paper_bg((238, 232, 210), 37), (0, 0)); d = ImageDraw.Draw(img)
    for gx in range(90, W, 120):  # map grid
        d.line([gx, 240, gx, 1720], fill=(206, 198, 172), width=2)
    for gy in range(300, 1760, 120):
        d.line([60, gy, W - 60, gy], fill=(206, 198, 172), width=2)
    rng = random.Random(6)
    lands = [  # stylised landmasses (original blobs, not a real map)
        ((300, 640), 250, 190, (196, 208, 164)), ((800, 560), 230, 170, (222, 206, 160)),
        ((560, 1180), 300, 220, (204, 214, 172)), ((240, 1480), 190, 140, (222, 206, 160)),
        ((850, 1440), 200, 150, (196, 208, 164)),
    ]
    for (cx, cy), rx, ry, col in lands:
        pts = []
        for i in range(26):
            a = i / 26 * math.pi * 2
            r = 1 + 0.22 * math.sin(a * 3 + cx) + rng.uniform(-0.06, 0.06)
            pts.append((cx + rx * r * math.cos(a), cy + ry * r * math.sin(a)))
        d.polygon(pts, fill=col, outline=(150, 148, 116), width=4)
    cities = p.get("cities") or ["HYDERABAD", "DELHI", "GOA"]
    stops = [(250, 1450), (760, 880), (300, 520)][:len(cities)]
    legs = [(stops[0], (620, 1280), stops[1]), (stops[1], (430, 640), stops[2])][:len(cities)-1]
    prog = eio(seg(t, 0.35, dur - 1.1)) * len(legs)
    plane_pos, plane_ang = stops[0], -40
    for li, (p0, p1, p2) in enumerate(legs):
        lp = clamp(prog - li)
        for i in range(60):  # dashed route draws itself
            pr = i / 60
            if pr > lp: break
            if i % 2 == 1: continue
            (x, y), _ = _bez(p0, p1, p2, pr)
            (x2, y2), _ = _bez(p0, p1, p2, min(1, pr + 0.012))
            d.line([x, y, x2, y2], fill=accent, width=9)
        if 0 < lp < 1 or (li == len(legs) - 1 and lp >= 1):
            plane_pos, plane_ang = _bez(p0, p1, p2, lp)
    for i, ((cx, cy), name) in enumerate(zip(stops, cities)):
        reached = i == 0 or prog >= i - 0.02
        pop = eback(seg(t, 0.2, 0.45)) if i == 0 else (1.0 if reached else 0.45)
        r = 20 * max(pop, 0.01)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=accent if reached else (168, 158, 136),
                  outline=(248, 243, 230), width=6)
        f = font(52, "anton")
        offs = [(34, -26), (-34 - tw(d, name, f), -26), (40, 42)]
        ox, oy = offs[i % len(offs)]
        lx, ly = cx + ox, cy + oy
        d.rounded_rectangle([lx - 16, ly - 10, lx + tw(d, name, f) + 16, ly + 72],
                            radius=16, fill=(248, 243, 230))
        d.text((lx, ly), name, font=f, fill=INK)
    # paper plane follows the route tangent
    plane = Image.new("RGBA", (220, 220), (0, 0, 0, 0)); pd = ImageDraw.Draw(plane)
    pd.polygon([(196, 110), (24, 30), (74, 110)], fill=(255, 255, 252, 255), outline=(150, 142, 124, 255))
    pd.polygon([(196, 110), (74, 110), (60, 186)], fill=(232, 226, 210, 255), outline=(150, 142, 124, 255))
    pd.line([196, 110, 74, 110], fill=(150, 142, 124, 255), width=4)
    rot = plane.rotate(-plane_ang, resample=Image.BICUBIC, expand=True)
    shadow_paste(img, rot, (int(plane_pos[0] - rot.width/2), int(plane_pos[1] - rot.height/2)),
                 alpha=80, blur=10, off=(10, 18))
    d = ImageDraw.Draw(img)
    if p.get("title"):
        ctext(d, W/2, 1660, p["title"], fit(d, p["title"], 900, 84, "anton"), INK)

# ------------------------------------------------- data + showcase engines
def ease_out_expo(t):
    t = clamp(t); return 1.0 if t >= 1 else 1 - 2 ** (-10 * t)

_dark = {}
def dark_bg(top=(10, 12, 24), bottom=(24, 14, 44), glow=(60, 40, 120)):
    key = (top, bottom, glow)
    if key in _dark: return _dark[key].copy()
    sw, sh = W // 4, H // 4
    img = Image.new("RGB", (sw, sh), top); d = ImageDraw.Draw(img)
    for y in range(sh):
        d.line([0, y, sw, y], fill=mix(top, bottom, y / sh))
    gl = Image.new("RGB", (sw, sh), (0, 0, 0)); gd = ImageDraw.Draw(gl)
    gd.ellipse([-80, 90, 150, 330], fill=glow); gd.ellipse([150, 300, 370, 520], fill=mix(glow, (0,0,0), 0.4))
    img = Image.blend(img, Image.blend(img, gl.filter(ImageFilter.GaussianBlur(42)), 0.6), 0.55)
    img = img.resize((W, H), Image.BILINEAR)
    d = ImageDraw.Draw(img); rng = random.Random(4)
    for _ in range(160):
        x, y = rng.randrange(W), rng.randrange(H)
        d.ellipse([x, y, x + 3, y + 3], fill=(90, 96, 130))
    _dark[key] = img
    return img.copy()

CARD_PALETTE = [("#D62828", "#7A1020"), ("#2563EB", "#172554"), ("#FFD60A", "#B45309"),
                ("#14B87A", "#064E3B"), ("#8B5CF6", "#3B1470"), ("#FF7A00", "#7C2D12"),
                ("#06B6D4", "#164E63"), ("#EC4899", "#6D1039")]
_cards = {}
def card_sprite(text, sub, c1, c2, w=420, h=560):
    key = (text, sub, c1, c2, w, h)
    if key in _cards: return _cards[key]
    a, b = hexc(c1), hexc(c2)
    small = Image.new("RGB", (w // 4, h // 4)); sd = ImageDraw.Draw(small)
    for y in range(h // 4):
        sd.line([0, y, w // 4, y], fill=mix(a, b, y / (h // 4)))
    img = small.resize((w, h), Image.BILINEAR).convert("RGBA"); d = ImageDraw.Draw(img)
    d.ellipse([w - 130, -90, w + 70, 110], fill=(255, 255, 255, 30))
    d.ellipse([-120, h - 180, 130, h + 70], fill=(0, 0, 0, 46))
    for i in range(4):
        d.line([44, h - 150 + i * 30, 44 + 150 - i * 26, h - 150 + i * 30],
               fill=(255, 255, 255, 110), width=9)
    f = fit(d, text, w - 70, 104, "anton")
    d.text((44, 56), text, font=f, fill=(255, 255, 255))
    if sub:
        tracked(d, 44 + sum(tw(d, ch, font(34, "montserrat")) for ch in sub) / 2 + 4 * len(sub),
                56 + f.size + 52, sub, font(34, "montserrat"), (255, 255, 255), 8)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=44, fill=255)
    img.putalpha(mask)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([2, 2, w - 3, h - 3], radius=44, outline=(255, 255, 255, 90), width=3)
    _cards[key] = img
    return img

def norm_cards(p, default_words):
    raw = p.get("cards") or [{"text": w} for w in default_words]
    out = []
    for i, c in enumerate(raw):
        if isinstance(c, str): c = {"text": c}
        cols = c.get("colors") or CARD_PALETTE[i % len(CARD_PALETTE)]
        out.append((c.get("text", "CARD"), c.get("sub", "JULIE EDIT"), cols[0], cols[1]))
    return out

def e_percentage_data(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#FFD60A"))
    img.paste(dark_bg(hexc(p.get("bg_top", "#0A0C18"), (10, 12, 24)),
                      hexc(p.get("bg_bottom", "#1E1038"), (24, 14, 44)),
                      mix(accent, (0, 0, 0), 0.62)), (0, 0))
    d = ImageDraw.Draw(img)
    if p.get("style") == "bars":  # data-card variant: bars grow, values count
        title = p.get("title", "GROWTH DATA")
        ctext(d, W/2, 380, title, fit(d, title, 900, 104, "anton"), (255, 255, 255))
        bars = p.get("bars") or [["HOOK", 82], ["WATCH", 64], ["SHARE", 47], ["FOLLOW", 91]]
        y = 620
        for i, (name, val) in enumerate(bars):
            pr = ease_out_expo(seg(t, 0.35 + i * 0.28, 1.5))
            d.text((110, y), name, font=font(50, "montserrat"), fill=(220, 224, 240))
            d.rounded_rectangle([110, y + 72, W - 110, y + 128], radius=28, fill=(58, 60, 84))
            bw = (W - 220) * clamp(float(val) / 100) * pr
            if bw > 56:
                d.rounded_rectangle([110, y + 72, 110 + bw, y + 128], radius=28, fill=accent)
            ctext(d, W - 110 - 60, y + 26, f"{float(val) * pr:.0f}%",
                  font(56, "anton"), accent)
            y += 232
        if p.get("sub"):
            ctext(d, W/2, y + 60, p["sub"], font(48, "inter"), (170, 176, 200))
        return
    value = float(p.get("value", 64.5)); dec = int(p.get("decimals", 1))
    pr = ease_out_expo(seg(t, 0.3, dur - 1.3))
    # staggered labels
    words = (p.get("title") or "PEOPLE WATCH").split()
    x = W/2 - (sum(tw(d, w, font(76, "anton")) for w in words) + 26 * (len(words) - 1)) / 2
    for i, w in enumerate(words):
        a = eo(seg(t, 0.15 + i * 0.16, 0.45))
        if a > 0:
            f = font(76, "anton")
            d.text((x, 330 + (1 - a) * 46), w, font=f,
                   fill=mix((10, 12, 24), (255, 255, 255), a))
            x += tw(d, w, f) + 26
    cx, cy, r = W/2, 940, 348
    d.arc([cx - r, cy - r, cx + r, cy + r], 0, 360, fill=(255, 255, 255), width=46)
    # dim track by overpainting translucent dark, then accent arc synced to count
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(overlay)
    od.arc([cx - r, cy - r, cx + r, cy + r], 0, 360, fill=(18, 20, 38, 205), width=46)
    if pr > 0.003:
        od.arc([cx - r, cy - r, cx + r, cy + r], -90, -90 + 360 * clamp(value / 100) * pr,
               fill=accent + (255,), width=46)
        ea = math.radians(-90 + 360 * clamp(value / 100) * pr)
        ex, ey = cx + r * math.cos(ea), cy + r * math.sin(ea)
        od.ellipse([ex - 34, ey - 34, ex + 34, ey + 34], fill=(255, 255, 255, 255))
        od.ellipse([ex - 20, ey - 20, ex + 20, ey + 20], fill=accent + (255,))
    img.paste(overlay, (0, 0), overlay); d = ImageDraw.Draw(img)
    num = f"{value * pr:.{dec}f}%"
    ctext(d, cx, cy - 26, num, fit(d, num, 600, 238, "anton"), (255, 255, 255))
    ctext(d, cx, cy + 148, p.get("unit", "OF VIEWERS"), font(40, "montserrat"), accent)
    # synced bar
    bx0, bx1, by = 140, W - 140, 1480
    d.rounded_rectangle([bx0, by, bx1, by + 40], radius=20, fill=(255, 255, 255))
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    od.rounded_rectangle([bx0, by, bx1, by + 40], radius=20, fill=(18, 20, 38, 205))
    bw = (bx1 - bx0) * clamp(value / 100) * pr
    if bw > 40:
        od.rounded_rectangle([bx0, by, bx0 + bw, by + 40], radius=20, fill=accent + (255,))
    img.paste(ov, (0, 0), ov); d = ImageDraw.Draw(img)
    labels = p.get("labels") or ["first 3 seconds", "decide everything"]
    for i, s in enumerate(labels):
        a = eo(seg(t, 1.5 + i * 0.3, 0.5))
        if a > 0:
            ctext(d, W/2, 1610 + i * 78 + (1 - a) * 34, s, font(54, "inter"),
                  mix((10, 12, 24), (205, 210, 230), a))

def e_orbit_showcase(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#FFD60A"))
    img.paste(dark_bg(), (0, 0)); d = ImageDraw.Draw(img)
    cards = norm_cards(p, ["JULIE", "PAPER", "CUTS", "TRENDY", "MOTION", "DATA", "EDIT", "HOOK"])
    n = len(cards); cx, cy = W/2, 970
    d.ellipse([cx - 430, cy - 590, cx + 430, cy + 590], outline=(90, 96, 140), width=3)
    items = []
    for i, (text, sub, c1, c2) in enumerate(cards):
        a = i / n * math.pi * 2 + t * (math.pi * 2 / max(dur, 1)) * 0.55
        depth = math.sin(a)  # -1 back, +1 front
        x = cx + math.cos(a) * 385; y = cy + math.sin(a) * 545
        scale = lerp(0.44, 0.84, (depth + 1) / 2)
        items.append((depth, x, y, scale, text, sub, c1, c2))
    def draw_card(it):
        depth, x, y, scale, text, sub, c1, c2 = it
        sp = card_sprite(text, sub, c1, c2, 360, 480)
        w2, h2 = int(sp.width * scale), int(sp.height * scale)
        sp2 = sp.resize((w2, h2), Image.LANCZOS)
        if depth < 0:
            sp2.putalpha(sp2.split()[3].point(lambda a: int(a * (0.55 + 0.45 * (depth + 1)))))
        shadow_paste(img, sp2, (int(x - w2/2), int(y - h2/2)), alpha=90, blur=12, off=(0, 14))
    for it in sorted([i for i in items if i[0] < 0], key=lambda i: i[0]): draw_card(it)
    d = ImageDraw.Draw(img)
    title = p.get("title", "JULIE")
    pop = eback(seg(t, 0.1, 0.6))
    ctext(d, cx, cy - 70, title, fit(d, title, 600, int(168 * max(pop, 0.01)), "anton"),
          (255, 255, 255))
    if p.get("sub"):
        ctext(d, cx, cy + 58, p["sub"], font(50, "playfair"), accent)
    for it in sorted([i for i in items if i[0] >= 0], key=lambda i: i[0]): draw_card(it)

def e_carousel_showcase(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#FFD60A"))
    img.paste(dark_bg((12, 10, 26), (34, 12, 40), (70, 36, 90)), (0, 0))
    d = ImageDraw.Draw(img)
    title = p.get("title", "TRENDY EDITS")
    ctext(d, W/2, 360, title, fit(d, title, 920, 118, "anton"), (255, 255, 255))
    if p.get("sub"):
        ctext(d, W/2, 478, p["sub"], font(48, "playfair"), accent)
    cards = norm_cards(p, ["PAPER", "CUTS", "MOTION", "DATA", "JULIE", "HOOK", "TRENDY"])
    n = len(cards); phase = 0.6 + t * 0.85
    items = []
    for i, (text, sub, c1, c2) in enumerate(cards):
        rel = (i - phase) % n
        if rel > n / 2: rel -= n
        items.append((abs(rel), rel, text, sub, c1, c2))
    for _, rel, text, sub, c1, c2 in sorted(items, key=lambda i: -i[0]):
        if abs(rel) > 2.6: continue
        scale = max(0.42, 1.12 - 0.30 * abs(rel))
        x = W/2 + rel * 392; y = 1040 + abs(rel) * 56
        sp = card_sprite(text, sub, c1, c2, 460, 620)
        sp2 = sp.resize((int(sp.width * scale), int(sp.height * scale)), Image.LANCZOS)
        sp2 = sp2.rotate(rel * -7, resample=Image.BICUBIC, expand=True)
        fade = clamp(1.15 - abs(rel) * 0.34)
        sp2.putalpha(sp2.split()[3].point(lambda a: int(a * fade)))
        shadow_paste(img, sp2, (int(x - sp2.width/2), int(y - sp2.height/2)),
                     alpha=100, blur=14, off=(0, 16))
    d = ImageDraw.Draw(img)
    for i in range(n):  # progress dots
        on = int(phase) % n == i
        d.ellipse([W/2 - n * 26 + i * 52 - 11, 1560, W/2 - n * 26 + i * 52 + 11, 1582],
                  fill=accent if on else (100, 104, 140))

def e_iso_grid(img, d, p, t, dur):
    accent = hexc(p.get("accent", "#FFD60A"))
    img.paste(dark_bg((8, 16, 22), (10, 34, 44), (20, 80, 90)), (0, 0))
    d = ImageDraw.Draw(img)
    cards = norm_cards(p, ["JULIE", "PAPER", "CUTS", "TRENDY", "MOTION", "DATA",
                           "EDIT", "HOOK", "STORY", "TYPE", "INK", "GLUE",
                           "REEL", "POST", "VIEW", "LIKE", "SHARE", "SAVE", "LOOP", "PRO"])
    cols, rows = 4, 5
    items = []
    for idx in range(cols * rows):
        col, row = idx % cols, idx // cols
        text, sub, c1, c2 = cards[idx % len(cards)]
        x = W/2 + (col - row) * 152
        y = 480 + (col + row) * 130
        delay = (col + row) * 0.10
        pop = eback(seg(t, delay, 0.55), c=1.6)
        if pop <= 0.02: continue
        wave = math.sin(t * 3.2 - (col + row) * 0.85) * 16 * eo(seg(t, delay + 0.6, 0.6))
        items.append((col + row, x, y - wave - (1 - clamp(pop)) * 130, clamp(pop), text, sub, c1, c2))
    for _, x, y, scale, text, sub, c1, c2 in sorted(items, key=lambda i: i[0]):
        sp = card_sprite(text, "", c1, c2, 340, 430)
        # isometric shear: squash vertically, skew horizontally
        padded = Image.new("RGBA", (sp.width + 220, sp.height + 80), (0, 0, 0, 0))
        padded.paste(sp, (110, 40), sp)
        iso = padded.transform((padded.width + 160, int(padded.height * 0.66)), Image.AFFINE,
                               (1, -0.34, 150, 0, 1 / 0.66, 0), resample=Image.BICUBIC)
        w2, h2 = int(iso.width * 0.50 * scale), int(iso.height * 0.50 * scale)
        if w2 < 10 or h2 < 10: continue
        iso = iso.resize((w2, h2), Image.LANCZOS)
        shadow_paste(img, iso, (int(x - w2/2), int(y - h2/2)), alpha=80, blur=10, off=(0, 12))
    d = ImageDraw.Draw(img)
    title = p.get("title", "ISO GRID")
    a = eo(seg(t, 0.9, 0.5))
    if a > 0:
        ctext(d, W/2, 1620, title, fit(d, title, 900, 128, "anton"),
              mix((8, 16, 22), (255, 255, 255), a))
    if p.get("sub") and t > 1.3:
        ctext(d, W/2, 1740, p["sub"], font(50, "playfair"), accent)


ENGINES = {
    "text_match_cut": e_text_match_cut,
    "comment_match_cut": e_comment_match_cut,
    "torn_headline_reveal": e_torn_headline_reveal,
    "magazine_letters": e_magazine_letters,
    "text_trail": e_text_trail,
    "typewriter": e_typewriter,
    "receipt_printer": e_receipt_printer,
    "magnetic_text": e_magnetic_text,
    "paper_flight": e_paper_flight,
    "percentage_data": e_percentage_data,
    "orbit_showcase": e_orbit_showcase,
    "carousel_showcase": e_carousel_showcase,
    "iso_grid": e_iso_grid,
}
# Named presets = engine + parameters. Add a row = new template variant.
PRESETS = {
    "text_match_cut": ("text_match_cut", {}),
    "comment_match_cut": ("comment_match_cut", {}),
    "torn_headline_reveal": ("torn_headline_reveal", {}),
    "magazine_letters": ("magazine_letters", {}),
    "text_trail": ("text_trail", {}),
    "typewriter": ("typewriter", {}),
    "receipt_printer": ("receipt_printer", {}),
    "magnetic_text": ("magnetic_text", {}),
    "paper_flight": ("paper_flight", {}),
    "match_cut_red": ("text_match_cut", {"accent": "#D62828"}),
    "match_cut_blue": ("text_match_cut", {"accent": "#2563EB"}),
    "ransom_note": ("magazine_letters", {"paper": "#E7DCC2"}),
    "trail_blue": ("text_trail", {"accent": "#2563EB"}),
    "magnet_blue": ("magnetic_text", {"accent": "#2563EB"}),
    "flight_red": ("paper_flight", {"accent": "#D62828"}),
    "percentage_data": ("percentage_data", {}),
    "percentage_bars": ("percentage_data", {"style": "bars"}),
    "orbit_showcase": ("orbit_showcase", {}),
    "carousel_showcase": ("carousel_showcase", {}),
    "iso_grid": ("iso_grid", {}),
}

def render_scene_frame(scene, t, bg_cache=None):
    name = scene.get("template", "text_match_cut")
    engine_name, defaults = PRESETS.get(name, (name, {}))
    p = {**defaults, **scene}
    img = paper_bg(CREAM, 7); d = ImageDraw.Draw(img)
    ENGINES[engine_name](img, d, p, t, float(scene.get("duration", 3.5)))
    label = p.get("label", engine_name.replace("_", " ").upper())
    if label:
        d = ImageDraw.Draw(img)
        dark = engine_name in ("torn_headline_reveal", "typewriter", "receipt_printer")
        f = font(34, "montserrat")
        lw = sum(tw(d, ch, f) for ch in label) + 8 * (len(label) - 1)
        d.rounded_rectangle([W/2 - lw/2 - 34, 72, W/2 + lw/2 + 34, 136], radius=32, fill=INK, outline=(248, 243, 230), width=3)
        tracked(d, W/2, 104, label, f, (248, 243, 230), 8)
        d.rounded_rectangle([W/2 - 34, 148, W/2 + 34, 156], radius=4, fill=RED)
    return img

def make_audio(path, scenes, total):
    """Generated music + SFX, summed (no normalize)."""
    import numpy as np
    sr = 44100; n = int(total * sr); tt = np.arange(n) / sr
    out = np.zeros(n)
    chords = [(220.0, 261.63, 329.63), (174.61, 220.0, 261.63),
              (130.81, 196.0, 261.63), (196.0, 246.94, 293.66)]  # Am F C G
    bar = 2.0
    for i in range(int(total / bar) + 1):
        s0, s1 = int(i * bar * sr), min(n, int((i + 1) * bar * sr))
        if s0 >= n: break
        seg_t = tt[s0:s1] - i * bar
        env = np.minimum(1, seg_t / 0.08) * np.exp(-seg_t * 0.55)
        for fq in chords[i % 4]:
            out[s0:s1] += 0.055 * env * (np.sin(2*np.pi*fq*seg_t) +
                                         0.4 * np.sin(2*np.pi*fq*2*seg_t))
        out[s0:s1] += 0.10 * env * np.sin(2*np.pi*chords[i % 4][0]/2*seg_t)
    for beat in np.arange(0, total, 0.5):  # soft kick + hat
        s0 = int(beat * sr); ln = min(int(0.16 * sr), n - s0)
        if ln <= 0: continue
        bt = np.arange(ln) / sr
        out[s0:s0+ln] += 0.16 * np.exp(-bt * 22) * np.sin(2*np.pi*(110 - 260*bt)*bt)
        rng = np.random.default_rng(int(beat * 10))
        out[s0:s0+ln] += 0.025 * np.exp(-bt * 60) * rng.standard_normal(ln)
    def pop(at, fq=880, amp=0.30, dec=30):
        s0 = int(at * sr); ln = min(int(0.14 * sr), n - s0)
        if ln <= 0 or s0 < 0: return
        bt = np.arange(ln) / sr
        out[s0:s0+ln] += amp * np.exp(-bt * dec) * np.sin(2*np.pi*fq*bt)
    def noise(at, dur, amp, seed, lp=0.25):
        s0 = int(at * sr); ln = min(int(dur * sr), n - s0)
        if ln <= 0 or s0 < 0: return
        rng = np.random.default_rng(seed)
        nz = rng.standard_normal(ln)
        sm = np.convolve(nz, np.ones(24) / 24, mode="same") / max(lp, 0.01) * 0.24
        env = np.sin(np.pi * np.arange(ln) / ln) ** 1.5
        out[s0:s0+ln] += amp * env * sm
    acc = 0.0
    for si, s in enumerate(scenes):
        dur = float(s.get("duration", 3.5)); name = s.get("template", "")
        pop(acc + 0.02, 660, 0.22)                       # scene pop
        noise(acc + 0.03, 0.35, 0.35, 100 + si)          # paper shuffle
        if name == "text_match_cut":
            for k in range(1, int(dur / 0.7)): pop(acc + k * 0.7, 980, 0.20)
        elif name == "comment_match_cut":
            pop(acc + 0.65, 1200, 0.25); pop(acc + 2.25, 740, 0.25)
            noise(acc + 2.25, 0.5, 0.18, 210)            # circle scribble
        elif name == "torn_headline_reveal":
            for k in range(6): noise(acc + k * 0.13, 0.4, 0.5, 220 + k)  # tears
            pop(acc + 1.75, 520, 0.3)
        elif name == "magazine_letters":
            for k in range(10): pop(acc + 0.12 + k * 0.11, 700 + k * 60, 0.22)
        elif name == "text_trail":
            noise(acc + 0.2, 1.8, 0.12, 230)             # whoosh trail
            noise(acc + 2.25, 0.6, 0.2, 231)
        elif name == "typewriter":
            for k in range(26): pop(acc + 0.4 + k * 0.1, 1900, 0.16, dec=90)
            pop(acc + dur - 0.75, 1560, 0.3)             # bell
        elif name == "receipt_printer":
            for k in range(30): pop(acc + 0.35 + k * 0.09, 2400, 0.07, dec=120)
            noise(acc + dur - 0.8, 0.35, 0.4, 240)       # tear off
        elif name == "magnetic_text":
            for k in range(8): pop(acc + 0.9 + k * 0.24, 480 + k * 40, 0.28, dec=45)
        elif name == "paper_flight":
            noise(acc + 0.35, dur - 1.2, 0.10, 250)      # air whoosh
            pop(acc + dur * 0.55, 1040, 0.2); pop(acc + dur - 0.8, 1320, 0.25)
        elif name == "percentage_data":
            for k in range(14): pop(acc + 0.3 + k * 0.14, 620 + k * 55, 0.13, dec=70)
            pop(acc + dur - 0.85, 1320, 0.28)
        elif name == "orbit_showcase":
            noise(acc + 0.2, dur - 0.6, 0.10, 260)
            for k in range(4): pop(acc + 0.5 + k * 0.8, 760 + k * 90, 0.16)
        elif name == "carousel_showcase":
            for k in range(4): pop(acc + 0.45 + k * 0.85, 880, 0.20)
            noise(acc + 0.2, dur - 0.6, 0.08, 270)
        elif name == "iso_grid":
            for k in range(9): pop(acc + 0.1 + k * 0.1, 700 + k * 45, 0.15)
            pop(acc + 1.5, 1040, 0.22)
        acc += dur
    out = np.tanh(out * 1.15) * 0.92  # soft clip guard only; mix is summed, not normalized
    data = (out * 32767).astype("<i2")
    stereo = np.repeat(data[:, None], 2, axis=1).tobytes()
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(stereo)

def main():
    if len(sys.argv) >= 2 and sys.argv[1] == "--list":
        print(f"{len(ENGINES)} engines, {len(PRESETS)} presets")
        for k, (e, _) in sorted(PRESETS.items()): print(f"  {k:26s} -> {e}")
        return
    cfg_path, out = sys.argv[1], sys.argv[2]
    stills = None
    if "--stills" in sys.argv: stills = sys.argv[sys.argv.index("--stills") + 1]
    cfg = json.load(open(cfg_path)); scenes = cfg["scenes"]
    total = sum(float(s.get("duration", 3.5)) for s in scenes)
    if stills:
        os.makedirs(stills, exist_ok=True)
        for i, s in enumerate(scenes):
            dur = float(s.get("duration", 3.5))
            render_scene_frame(s, dur * 0.78).save(
                os.path.join(stills, f"scene{i:02d}-{s.get('template')}.png"))
        print(f"stills: {len(scenes)} -> {stills}")
        if "--stills-only" in sys.argv: return
    wav = out + ".wav"
    make_audio(wav, scenes, total)
    proc = subprocess.Popen(
        ["ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
         "-i", "-", "-i", wav, "-c:v", "libx264", "-preset", "veryfast", "-x264-params", "threads=2", "-crf", "19",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-shortest", out],
        stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for s in scenes:
        dur = float(s.get("duration", 3.5)); n = int(dur * FPS)
        for f in range(n):
            proc.stdin.write(render_scene_frame(s, f / FPS).tobytes())
    proc.stdin.close(); proc.wait(); os.remove(wav)
    print(f"rendered {out}: {total:.1f}s {W}x{H}@{FPS} scenes={len(scenes)} rc={proc.returncode}")

if __name__ == "__main__":
    main()
