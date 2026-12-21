#!/usr/bin/env python3
"""Shared design system for Kanika gap engines (original code).
Aesthetic law (Epstein-v2 / Ajju): hero type, negative space, ONE focal,
no bars / no clutter / no permanent furniture. Palette: cream/ink/red/gold.
Config-driven: every engine = render(cfg: dict, t: float, dur: float) -> Image.
Fonts: Google Fonts OFL files already in the workspace (searched, not copied).
"""
import math, os, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1920, 24
CREAM = (244, 238, 224); PAPER = (250, 246, 236); INK = (26, 23, 18)
RED = (200, 40, 30); GOLD = (196, 154, 60); MUTED = (122, 112, 96)
LINE = (205, 195, 172)

_FONT_DIRS = [
    os.path.expanduser("~/workspace/paperanimator-templates/fonts"),
    os.path.expanduser("~/workspace/doc-epstein-files/fonts"),
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "fonts"),
]
FONTS = {"anton": "Anton-Regular.ttf", "archivo_black": "Inter-Black.ttf",
         "archivo": "Inter-Bold.ttf", "cinzel": "InstrumentSerif-Italic.ttf",
         "inter": "Inter-Medium.ttf", "montserrat": "Montserrat.ttf",
         "playfair": "InstrumentSerif-Italic.ttf", "hind_guntur": "NotoSansTelugu.ttf",
         "noto_te": "NotoSansTelugu.ttf"}
_fc = {}
def font(size, kind="anton"):
    size = max(8, int(size)); k = (size, kind)
    if k not in _fc:
        name = FONTS.get(kind, "anton.ttf")
        path = next((os.path.join(d, name) for d in _FONT_DIRS
                     if os.path.exists(os.path.join(d, name))), None)
        if path is None:
            raise FileNotFoundError(f"font {name} not in {_FONT_DIRS}")
        _fc[k] = ImageFont.truetype(path, size)
    return _fc[k]

def clamp(v, a=0.0, b=1.0): return max(a, min(b, v))
def lerp(a, b, t): return a + (b - a) * t
def eo(t): t = clamp(t); return 1 - (1 - t) ** 3
def eio(t): t = clamp(t); return t * t * (3 - 2 * t)
def eback(t, c=1.9):
    t = clamp(t); return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2
def seg(t, start, dur): return clamp((t - start) / dur) if dur > 0 else 1.0
def mix(a, b, t): return tuple(int(lerp(a[i], b[i], t)) for i in range(3))
def hexc(s, default=INK):
    if isinstance(s, (list, tuple)): return tuple(s)
    if isinstance(s, str) and s.startswith("#") and len(s) == 7:
        return tuple(int(s[i:i+2], 16) for i in (1, 3, 5))
    return default

def tw(d, s, f):
    b = d.textbbox((0, 0), s, font=f); return b[2] - b[0]
def fit(d, s, max_w, size, kind="anton"):
    while size > 18 and tw(d, s, font(size, kind)) > max_w: size -= 4
    return font(size, kind)
def ctext(d, cx, cy, s, f, fill, stroke=0, sfill=INK):
    b = d.textbbox((0, 0), s, font=f)
    d.text((cx - (b[2]-b[0])/2 - b[0], cy - (b[3]-b[1])/2 - b[1]), s,
           font=f, fill=fill, stroke_width=stroke, stroke_fill=sfill)
    return b[2] - b[0]
def ltext(d, x, cy, s, f, fill):
    b = d.textbbox((0, 0), s, font=f)
    d.text((x - b[0], cy - (b[3]-b[1])/2 - b[1]), s, font=f, fill=fill)
    return b[2] - b[0]
def tracked(d, x, cy, s, f, fill, track=8, align="left"):
    widths = [tw(d, ch, f) for ch in s]
    total = sum(widths) + track * max(0, len(s) - 1)
    if align == "center": x -= total / 2
    if align == "right": x -= total
    for ch, wch in zip(s, widths):
        b = d.textbbox((0, 0), ch, font=f)
        d.text((x - b[0], cy - (b[3]-b[1])/2 - b[1]), ch, font=f, fill=fill)
        x += wch + track
    return total

_bg = {}
def bg(tint=CREAM, seed=11):
    """Warm paper: fine grain + soft vignette. Cached; returns a copy."""
    key = (tint, seed)
    if key not in _bg:
        img = Image.new("RGB", (W, H), tint); d = ImageDraw.Draw(img)
        rng = random.Random(seed)
        for _ in range(5200):
            x, y = rng.randrange(W), rng.randrange(H)
            c = mix(tint, (110, 96, 70), rng.uniform(0.04, 0.13))
            d.point((x, y), fill=c)
            if rng.random() < 0.3: d.point((x + 1, y), fill=c)
        vig = Image.new("L", (W // 4, H // 4), 0); vd = ImageDraw.Draw(vig)
        vd.ellipse([-90, -120, W // 4 + 90, H // 4 + 120], fill=255)
        vig = vig.filter(ImageFilter.GaussianBlur(52)).resize((W, H))
        img = Image.composite(img, Image.new("RGB", (W, H),
                              mix(tint, (74, 60, 40), 0.22)), vig)
        _bg[key] = img
    return _bg[key].copy()

_overlay_cache = {}
def header(img, eyebrow, index="", dark=False):
    """Editorial furniture, kept whisper-quiet: eyebrow + hairline + index."""
    key = ("h", eyebrow, index, dark)
    if key in _overlay_cache:
        img.paste(_overlay_cache[key], (0, 0), _overlay_cache[key]); return ImageDraw.Draw(img)
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    tracked(d, 84, 150, eyebrow.upper(), font(27, "montserrat"),
            (196, 186, 164) if dark else MUTED, 9)
    if index:
        tracked(d, W - 84, 150, index, font(27, "montserrat"), RED, 4, "right")
    d.line([84, 196, W - 84, 196],
           fill=(92, 82, 66) if dark else LINE, width=2)
    if len(_overlay_cache) > 20: _overlay_cache.clear()
    if len(_overlay_cache) > 20: _overlay_cache.clear()
    _overlay_cache[key] = ov
    img.paste(ov, (0, 0), ov)
    return ImageDraw.Draw(img)

def footer(img, text, dark=False):
    key = ("f", text, dark)
    if key in _overlay_cache:
        img.paste(_overlay_cache[key], (0, 0), _overlay_cache[key]); return
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    tracked(d, W // 2, H - 130, text.upper(), font(24, "montserrat"),
            (196, 186, 164) if dark else MUTED, 7, "center")
    if len(_overlay_cache) > 20: _overlay_cache.clear()
    _overlay_cache[key] = ov
    img.paste(ov, (0, 0), ov)

def fade_in(img, p):
    """Fade whole frame from cream (scene entry). p: 0..1 progress."""
    if p >= 1: return img
    return Image.blend(Image.new("RGB", img.size, CREAM), img, eo(p))

def masked_line(img, cx, cy, s, f, fill, p, rise=46):
    """Masked reveal: text rises into its own clip box (no bar, no box drawn)."""
    if p <= 0: return
    b = ImageDraw.Draw(img).textbbox((0, 0), s, font=f)
    w, h = b[2] - b[0], b[3] - b[1]
    pad = 14
    layer = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.text((pad - b[0], pad - b[1] + (1 - eo(p)) * rise), s, font=f,
            fill=fill + (255,))
    x0, y0 = int(cx - w / 2 - pad), int(cy - h / 2 - pad)
    img.paste(layer, (x0, y0), layer)

def soft_shadow(img, box, radius=26, blur=22, alpha=52, off=(0, 18)):
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0)); sd = ImageDraw.Draw(sh)
    sd.rounded_rectangle([box[0] + off[0], box[1] + off[1],
                          box[2] + off[0], box[3] + off[1]],
                         radius=radius, fill=(60, 48, 30, alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    img.paste(sh, (0, 0), sh)
