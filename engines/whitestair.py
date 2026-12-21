#!/usr/bin/env python3
"""Free original motion-template + caption renderer v2 (1080x1920, 30fps).

v2 premium design system (v1 rejected: flat, empty, no depth): warm paper /
ink editorial palette, layered soft shadows, grain + dot grid, glow orbs,
hero type (Anton/Inter/Playfair, OFL), spring easing, staggered reveals,
continuous motion (drift/pulse/parallax). Real India state boundaries from
assets/india_states.json (see assets/ATTRIBUTION.md). All code/presets
original; no third-party code, branding or media. Config-driven scenes,
full-screen main edit only. Deps: Pillow + ffmpeg. No account/key/payment.
"""
import json, math, os, random, subprocess, sys, wave, struct
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1920, 30
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(os.path.dirname(HERE), "assets")
def _fp(name, fb):
    p = os.path.join(ASSETS, "fonts", name)
    return p if os.path.exists(p) else fb
FONTS = {
    "black": _fp("Inter-Black.ttf", "/usr/share/fonts/truetype/noto/NotoSans-Black.ttf"),
    "xbold": _fp("Inter-ExtraBold.ttf", "/usr/share/fonts/truetype/noto/NotoSans-ExtraBold.ttf"),
    "bold":  _fp("Inter-Bold.ttf", "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"),
    "reg":   _fp("Inter-Medium.ttf", "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"),
    "anton": _fp("Anton-Regular.ttf", "/usr/share/fonts/truetype/noto/NotoSans-Black.ttf"),
    "serif": _fp("PlayfairDisplay-BlackItalic.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"),
    "sym":   "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
}
_fc = {}
def font(size, kind="black"):
    size = max(int(size), 8); k = (size, kind)
    if k not in _fc: _fc[k] = ImageFont.truetype(FONTS[kind], size)
    return _fc[k]

PAPER, PAPER2, INK, MUTED = (246,241,231), (236,227,209), (22,19,14), (112,104,90)
CARD, LINE = (255,253,248), (222,212,192)
DARK, DARK2, DMUTED = (15,14,20), (30,27,42), (170,166,184)
def clamp(v, a=0.0, b=1.0): return max(a, min(b, v))
def lerp(a, b, t): return a + (b - a) * t
def eo(t): t = clamp(t); return 1 - (1 - t) ** 3
def eback(t, s=1.9):
    t = clamp(t); return 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2
def spring(t, dur=0.55):
    if t <= 0: return 0.0
    x = t / dur
    return 1 - math.exp(-5.0 * x) * math.cos(7.2 * x)
def seg(t, start, dur): return clamp((t - start) / dur) if dur > 0 else 1.0
def hexc(s, default=(255,255,255)):
    if isinstance(s, (list, tuple)): return tuple(s)
    if isinstance(s, str) and s.startswith("#") and len(s) == 7:
        return tuple(int(s[i:i+2], 16) for i in (1, 3, 5))
    return default
def mix(a, b, t): return tuple(int(lerp(a[i], b[i], clamp(t))) for i in range(3))
def rgba(c, a): return (c[0], c[1], c[2], int(a))
def floaty(t, amp=10, speed=1.6, phase=0.0): return amp * math.sin(t * speed + phase)
def theme_of(p):
    if p.get("theme"): return p["theme"]
    if p.get("bg_top"):
        return "dark" if sum(hexc(p["bg_top"])) / 3 < 110 else "light"
    return "light"
def fg(p):    return (255,255,255) if theme_of(p) == "dark" else INK
def mut(p):   return DMUTED if theme_of(p) == "dark" else MUTED
def cardc(p): return (36,33,50) if theme_of(p) == "dark" else CARD
def linec(p): return (70,66,88) if theme_of(p) == "dark" else LINE

_bg_cache, _grain, _vig = {}, None, {}
def _make_grain():
    global _grain
    if _grain is None:
        rnd = random.Random(42)
        g = Image.new("L", (W//2, H//2))
        g.putdata([rnd.randint(0, 255) for _ in range((W//2)*(H//2))])
        _grain = g.resize((W, H), Image.NEAREST)
    return _grain
def _make_vig(dark):
    if dark not in _vig:
        sw, sh = W//4, H//4
        v = Image.new("L", (sw, sh), 0)
        ImageDraw.Draw(v).ellipse([-sw*0.55, -sh*0.30, sw*1.55, sh*1.30], fill=255)
        v = v.filter(ImageFilter.GaussianBlur(46)).resize((W, H), Image.BILINEAR)
        _vig[dark] = v.point(lambda x: int((255-x) * (0.36 if dark else 0.15)))
    return _vig[dark]
_bg_frame_cache = {}
def background(p, t):
    # quantize to 0.1s steps + LRU: orb drift stays smooth, render ~3x faster
    qt = round(t*10)/10
    ck = (theme_of(p), p.get("accent"), p.get("bg_top"), p.get("bg_bottom"), qt)
    if ck in _bg_frame_cache: return _bg_frame_cache[ck].copy()
    img = _background(p, qt)
    if len(_bg_frame_cache) > 48: _bg_frame_cache.clear()
    _bg_frame_cache[ck] = img
    return img.copy()
def _background(p, t):
    th = theme_of(p); accent = hexc(p.get("accent", "#FF5A1F"))
    key = (th, accent, p.get("bg_top"), p.get("bg_bottom"))
    if key not in _bg_cache:
        top = hexc(p["bg_top"]) if p.get("bg_top") else (DARK if th == "dark" else PAPER)
        bot = hexc(p["bg_bottom"]) if p.get("bg_bottom") else (DARK2 if th == "dark" else PAPER2)
        sw, sh = W//3, H//3
        img = Image.new("RGB", (sw, sh), top); d = ImageDraw.Draw(img)
        for y in range(sh): d.line([0, y, sw, y], fill=mix(top, bot, y/sh))
        img = img.resize((W, H), Image.BILINEAR)
        d = ImageDraw.Draw(img, "RGBA")
        dot = rgba((255,255,255) if th == "dark" else INK, 30 if th == "dark" else 22)
        for gx in range(66, W, 72):
            for gy in range(66, H, 72):
                d.ellipse([gx-2, gy-2, gx+2, gy+2], fill=dot)
        _bg_cache[key] = img
    img = _bg_cache[key].copy()
    ow, oh = W//3, H//3
    orb = Image.new("RGBA", (ow, oh), (0,0,0,0)); od = ImageDraw.Draw(orb)
    a1 = 96 if th == "dark" else 70
    x1 = ow*0.84 + 26*math.sin(t*0.55); y1 = oh*0.13 + 20*math.cos(t*0.42)
    x2 = ow*0.08 + 22*math.cos(t*0.48); y2 = oh*0.87 + 24*math.sin(t*0.38)
    od.ellipse([x1-125, y1-125, x1+125, y1+125], fill=rgba(accent, a1))
    od.ellipse([x2-145, y2-145, x2+145, y2+145],
               fill=rgba(mix(accent, (96,64,255), 0.55), int(a1*0.85)))
    orb = orb.filter(ImageFilter.GaussianBlur(52)).resize((W, H), Image.BILINEAR)
    img = Image.alpha_composite(img.convert("RGBA"), orb).convert("RGB")
    grain = Image.new("RGBA", (W, H), (0,0,0,0))
    grain.putalpha(_make_grain().point(lambda x: int(abs(x-128)*0.11)))
    off = int(t*FPS) % 4
    img.paste(Image.new("RGB", (W, H), (0,0,0)), (-off, off), grain)
    img.paste(Image.new("RGB", (W, H), (10,8,6)), (0,0), _make_vig(th == "dark"))
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle([34,34,W-34,H-34], radius=36,
                        outline=rgba((255,255,255) if th=="dark" else INK, 54), width=2)
    return img

def tw(d, s, f):
    b = d.textbbox((0,0), s, font=f); return b[2]-b[0]
def fit_font(d, s, max_w, size, kind="black"):
    while size > 18 and tw(d, s, font(size, kind)) > max_w: size -= 4
    return font(size, kind)
def ctext(d, cx, y, s, f, fill, stroke=0, sfill=(0,0,0)):
    w = tw(d, s, f)
    d.text((cx-w/2, y), s, font=f, fill=fill, stroke_width=stroke, stroke_fill=sfill)
    return w
def tracked(d, cx, y, s, f, fill, track=14):
    widths = [tw(d, ch, f) for ch in s]
    total = sum(widths) + track*(len(s)-1); x = cx-total/2
    for ch, w in zip(s, widths):
        d.text((x, y), ch, font=f, fill=fill); x += w+track
    return total
def wrap(d, s, f, max_w):
    lines, cur = [], ""
    for word in s.split():
        tt = (cur+" "+word).strip()
        if tw(d, tt, f) <= max_w or not cur: cur = tt
        else: lines.append(cur); cur = word
    if cur: lines.append(cur)
    return lines


# ---- v3 layout system: one grid for every engine ---------------------------
MARGIN = 72                 # consistent side margin, every scene
CONTENT_W = W - 2*MARGIN    # 936
TOP_ZONE, FOOT_ZONE = 215, 1685
_qc_boxes = []              # (kind, label, box) recorded for qc_layout.py
def _record(kind, label, box):
    _qc_boxes.append((kind, str(label)[:40], tuple(float(v) for v in box)))
def tbbox(d, s, f):
    return d.textbbox((0,0), s, font=f)
def tsize(d, s, f):
    b = tbbox(d, s, f); return b[2]-b[0], b[3]-b[1]
def ctext_c(d, cx, cy, s, f, fill, record=True):
    """Optically centred text: measured bbox centre lands on (cx, cy)."""
    b = tbbox(d, s, f)
    x = cx - (b[0]+b[2])/2; y = cy - (b[1]+b[3])/2
    d.text((x, y), s, font=f, fill=fill)
    if record: _record("text", s, (cx-(b[2]-b[0])/2, cy-(b[3]-b[1])/2,
                                   cx+(b[2]-b[0])/2, cy+(b[3]-b[1])/2))
    return b[2]-b[0], b[3]-b[1]
def ltext_c(d, x, cy, s, f, fill, record=True):
    """Left-aligned at x, optically centred vertically on cy."""
    b = tbbox(d, s, f)
    d.text((x-b[0], cy-(b[1]+b[3])/2), s, font=f, fill=fill)
    if record: _record("text", s, (x, cy-(b[3]-b[1])/2, x+b[2]-b[0], cy+(b[3]-b[1])/2))
    return b[2]-b[0], b[3]-b[1]
def rtext_c(d, x, cy, s, f, fill, record=True):
    b = tbbox(d, s, f); w = b[2]-b[0]
    return ltext_c(d, x-w, cy, s, f, fill, record)
def fit_size(d, s, max_w, size, kind="black", min_size=24):
    while size > min_size and tw(d, s, font(size, kind)) > max_w: size -= 2
    return size
def chip_row(img, labels, cy, fsize=37, kind="xbold", fills=None, fgcols=None,
             pad_x=34, pad_y=16, gap=24, track=0, max_w=CONTENT_W, t=None, delay=0.0):
    """Centred row of pills, auto-shrunk to fit margins; never overlaps."""
    d = ImageDraw.Draw(img, "RGBA")
    if not labels: return []
    def widths(sz):
        f = font(sz, kind)
        return [tw(d, s, f) + (track*max(len(s)-1,0)) + 2*pad_x for s in labels]
    sz = fsize
    while sz > 24 and sum(widths(sz)) + gap*(len(labels)-1) > max_w: sz -= 2
    ws = widths(sz); total = sum(ws) + gap*(len(labels)-1)
    x = W/2 - total/2; boxes = []
    for i, (s, w) in enumerate(zip(labels, ws)):
        if t is None or spring(t-delay-i*0.13) > 0:
            fill = fills[i] if fills else cardc({})
            fgcol = fgcols[i] if fgcols else INK
            boxes.append(pill(img, x+w/2, cy, s, font(sz, kind), fill, fgcol,
                              pad_x, pad_y, lift=0.7, track=track))
        x += w + gap
    return boxes
def footer_line(img, p, t, s=None, cy=FOOT_ZONE):
    s = s or p.get("footer")
    if not s or spring(t-1.0) <= 0: return
    d = ImageDraw.Draw(img, "RGBA")
    f = font(fit_size(d, s, CONTENT_W-160, 44, "xbold"), "xbold")
    w, _ = tsize(d, s, f)
    ctext_c(d, W/2, cy, s, f, mut(p))
    for sx in (W/2-w/2-78, W/2+w/2+30):
        d.rounded_rectangle([sx, cy-3, sx+48, cy+3], radius=3,
                            fill=rgba(hexc(p.get("accent","#FF5A1F")), 200))

_shadow_cache = {}
def _shadow_sprite(w, h, radius, lift):
    key = (int(w), int(h), int(radius), round(lift,1))
    if key in _shadow_cache: return _shadow_cache[key]
    pad = int(90*lift)+30
    spr = Image.new("RGBA", (int(w)+pad*2, int(h)+pad*2), (0,0,0,0))
    ImageDraw.Draw(spr).rounded_rectangle(
        [pad, pad+28*lift, pad+w, pad+h+28*lift], radius=radius, fill=(32,24,12,int(70*lift)))
    spr = spr.filter(ImageFilter.GaussianBlur(int(36*lift)+6))
    ImageDraw.Draw(spr).rounded_rectangle(
        [pad, pad+9*lift, pad+w, pad+h+9*lift], radius=radius, fill=(32,24,12,int(54*lift)))
    spr = spr.filter(ImageFilter.GaussianBlur(int(13*lift)+3))
    _shadow_cache[key] = (spr, pad)
    return spr, pad
def shadow_card(img, box, radius=40, fill=CARD, lift=1.0, outline=None, ow=2):
    x0,y0,x1,y1 = box
    radius = max(min(radius, (x1-x0)/2-3, (y1-y0)/2-3), 1)
    spr, pad = _shadow_sprite(x1-x0, y1-y0, radius, lift)
    img.paste(spr, (int(x0-pad), int(y0-pad)), spr)
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline,
                        width=ow if outline else 1)
    return d
def pill(img, cx, cy, s, f, bg, fgcol, pad_x=42, pad_y=20, lift=0.7, track=0):
    d0 = ImageDraw.Draw(img)
    if track:
        w = sum(tw(d0,ch,f) for ch in s) + track*max(len(s)-1,0)
        _, h = tsize(d0, s, f)
    else:
        w, h = tsize(d0, s, f)
    box = [cx-w/2-pad_x, cy-h/2-pad_y, cx+w/2+pad_x, cy+h/2+pad_y]
    d = shadow_card(img, box, radius=int((box[3]-box[1])/2), fill=bg, lift=lift)
    if track:
        # tracked(): y is draw-top; shift so bbox centre = cy
        b = tbbox(d, s, f)
        tracked(d, cx, cy-(b[1]+b[3])/2, s, f, fgcol, track)
    else:
        ctext_c(d, cx, cy, s, f, fgcol, record=False)
    _record("pill", s, box)
    return box
def kicker(img, p, cx, y, s, t):
    pr = spring(t-0.05)
    if pr <= 0: return
    yy = y + (1-clamp(pr))*26
    dark = theme_of(p) == "dark"
    d = ImageDraw.Draw(img, "RGBA")
    sz = fit_size(d, s, CONTENT_W-180, 38, "xbold")
    pill(img, cx, yy, s, font(sz,"xbold"), (255,255,255) if dark else INK,
         INK if dark else PAPER, 40, 17, lift=0.55, track=9)
def dashed_ring(d, cx, cy, r, col, width=5, dash=28, gap=22, rot=0.0):
    circ = 2*math.pi*r; n = max(int(circ/(dash+gap)), 6)
    for i in range(n):
        a0 = rot + i/n*2*math.pi; a1 = a0 + dash/circ*2*math.pi
        d.arc([cx-r,cy-r,cx+r,cy+r], math.degrees(a0), math.degrees(a1), fill=col, width=width)
def sparkle(d, cx, cy, s, col, rot=0.0):
    pts = []
    for i in range(8):
        a = rot + i*math.pi/4; r = s if i % 2 == 0 else s*0.34
        pts.append((cx+r*math.cos(a), cy+r*math.sin(a)))
    d.polygon(pts, fill=col)
def hero_title(img, p, t, lines, y, accent, size=210, kind="anton", delay=0.18):
    """Lines optically centred in their line boxes; clean type, no offset ghost."""
    d = ImageDraw.Draw(img, "RGBA")
    lh = size*1.08
    for i, line in enumerate(lines):
        pr = spring(t-delay-i*0.16)
        if pr <= 0: continue
        sz = fit_size(d, line, CONTENT_W, size, kind)
        cy = y + lh*(i+0.5) + (1-clamp(pr))*70
        ctext_c(d, W/2, cy, line, font(sz, kind), fg(p))
    return y + len(lines)*lh
def scene_head(img, p, t, title, accent, y=330, size=110):
    """Kicker pill centred at TOP_ZONE, title optically centred at y."""
    kicker(img, p, W/2, TOP_ZONE, p.get("kicker","TEMPLATE"), t)
    d = ImageDraw.Draw(img, "RGBA")
    pr = spring(t-0.15)
    if pr > 0:
        sz = fit_size(d, title, CONTENT_W, size, "anton")
        # accent underline bar, centred, below title bbox
        _, th = tsize(d, title, font(sz,"anton"))
        cy = y + (1-clamp(pr))*56
        ctext_c(d, W/2, cy, title, font(sz,"anton"), fg(p))
        bw = 150*eo(seg(t,0.45,0.45))
        if bw > 6:
            d.rounded_rectangle([W/2-bw/2, cy+th/2+26, W/2+bw/2, cy+th/2+38],
                                radius=6, fill=accent)

# ---------------------------------------------------------------- engines
def e_block_reveal(img, d, p, t, dur):
    lines = p.get("lines") or [p.get("title","YOUR TITLE")]
    accent = hexc(p.get("accent","#FF5A1F"))
    d = ImageDraw.Draw(img, "RGBA")
    if p.get("kicker"): kicker(img, p, W/2, TOP_ZONE, p["kicker"], t)
    # chips: one measured row under kicker, collision-free
    chips = p.get("chips", ["MAPS","CAPTIONS","CHARTS"])
    chip_row(img, chips, 345, fsize=38, fills=[cardc(p)]*len(chips),
             fgcols=[fg(p)]*len(chips), pad_x=38, pad_y=16, track=5, t=t, delay=0.35)
    d = ImageDraw.Draw(img, "RGBA")
    # blocks: box = text bbox + even padding, text optically centred
    size = p.get("size", 248)
    sizes = [fit_size(d, ln, CONTENT_W-128, size, "anton") for ln in lines]
    size = min(sizes)
    f = font(size, "anton")
    dims = [tsize(d, ln, f) for ln in lines]
    bh = max(h for _, h in dims) + 92          # even top/bottom padding
    gap = 40
    total_h = bh*len(lines) + gap*(len(lines)-1)
    y = 960 - total_h/2 + 30                   # optical centre of frame
    for i, (line, (tw_, th_)) in enumerate(zip(lines, dims)):
        pr = eo(seg(t, 0.25+i*0.32, 0.55))
        if pr <= 0: y += bh+gap; continue
        bw_full = min(tw_ + 128, CONTENT_W)
        bw = bw_full * pr
        x0 = W/2 - bw_full/2
        shadow_card(img, [x0, y, x0+bw, y+bh], radius=30, fill=accent, lift=0.95)
        d = ImageDraw.Draw(img, "RGBA")
        if pr > 0.55:  # text fades in once block mostly open, centred in box
            ctext_c(d, W/2, y+bh/2, line, f, (255,255,255))
        y += bh + gap
    if p.get("sub"):
        pr = spring(t-1.0)
        if pr > 0:
            sz = fit_size(d, p["sub"], CONTENT_W, 76, "serif")
            ctext_c(d, W/2, y+78+(1-clamp(pr))*30, p["sub"], font(sz,"serif"), fg(p))
    sparkle(d, 132, 560+floaty(t,12,2.2), 30, accent, rot=t*1.4)
    sparkle(d, 132, 1500+floaty(t,11,1.9,2), 26, accent, rot=-t*1.2)
    footer_line(img, p, t)


def e_title(img, d, p, t, dur):
    style = p.get("style","cinematic"); lines = p.get("lines") or [p.get("title","TITLE")]
    accent = hexc(p.get("accent","#FF5A1F"))
    d = ImageDraw.Draw(img, "RGBA")
    if p.get("kicker"): kicker(img, p, W/2, TOP_ZONE, p["kicker"], t)
    size = p.get("size", 196)
    size = min(fit_size(d, ln, CONTENT_W, size, "anton") for ln in lines)
    lh = size*1.1
    y0 = 920 - lh*len(lines)/2
    for i, line in enumerate(lines):
        pr = spring(t-0.15-i*0.18)
        if pr <= 0: continue
        cy = y0 + lh*(i+0.5) + (1-clamp(pr))*64
        f = font(size, "anton")
        if style == "neon":
            for r, col in ((12, rgba(accent,90)), (6, rgba(accent,180))):
                b = tbbox(d, line, f)
                d.text((W/2-(b[0]+b[2])/2, cy-(b[1]+b[3])/2), line, font=f,
                       fill=col, stroke_width=r, stroke_fill=col)
            ctext_c(d, W/2, cy, line, f, (255,255,255))
        elif style == "glitch":
            off = int(11*math.sin(t*38)) if seg(t,.15,.8) < 1 else int(3*math.sin(t*7))
            ctext_c(d, W/2-off, cy, line, f, (255,45,85), record=False)
            ctext_c(d, W/2+off, cy, line, f, (0,200,255), record=False)
            ctext_c(d, W/2, cy, line, f, fg(p))
        else:
            ctext_c(d, W/2, cy, line, f, fg(p))
    bw = 170*eo(seg(t,0.6,0.5))
    if bw > 6:
        d.rounded_rectangle([W/2-bw/2, y0-64, W/2+bw/2, y0-52], radius=6, fill=accent)
    if p.get("sub") and spring(t-0.85) > 0:
        sz = fit_size(d, p["sub"], CONTENT_W, 70, "serif")
        ctext_c(d, W/2, y0+lh*len(lines)+86, p["sub"], font(sz,"serif"), fg(p))
    footer_line(img, p, t)


def e_lower_third(img, d, p, t, dur):  # person intro, clean composition
    accent = hexc(p.get("accent","#FF3B30"))
    d = ImageDraw.Draw(img, "RGBA")
    # arch portrait: centred, inside margins
    pr = spring(t-0.1)
    aw, ah = 620, 790
    ax0, ax1 = W/2-aw/2, W/2+aw/2
    ay0 = 285 + (1-clamp(pr))*90; ay1 = ay0+ah
    d.ellipse([ax0-70+floaty(t,9,1.4), ay0-30, ax1+30, ay0+520], fill=rgba(accent,54))
    shadow_card(img, [ax0,ay0,ax1,ay1], radius=300,
                fill=mix(accent,(255,255,255),0.84) if theme_of(p)=="light"
                else mix(accent,(0,0,0),0.55), lift=0.75+0.45*clamp(pr))
    sil = Image.new("RGBA", (W,H), (0,0,0,0)); sd = ImageDraw.Draw(sil)
    cx = W/2; bob = floaty(t, 6, 1.8)
    ink2 = mix(INK, accent, 0.22)
    sd.ellipse([cx-190, ay0+120, cx+190, ay0+500], fill=rgba(mix(accent,(255,255,255),0.72),255))
    sd.ellipse([cx-138, ay0+205+bob, cx+138, ay0+481+bob], fill=rgba(ink2,255))   # head
    sd.rounded_rectangle([cx-285, ay0+520+bob, cx+285, ay0+ah+60+bob], radius=180,
                         fill=rgba(ink2,255))                                       # shoulders
    mask = Image.new("L", (W,H), 0)
    ImageDraw.Draw(mask).rounded_rectangle([ax0,ay0,ax1,ay1], radius=300, fill=255)
    img.paste(sil, (0,0), Image.composite(sil.split()[3], Image.new("L",(W,H),0), mask))
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle([ax0,ay0,ax1,ay1], radius=300, outline=rgba((255,255,255),200), width=5)
    sparkle(d, ax0-52, ay0+230+floaty(t,11,2.1), 32, accent, rot=t*1.3)
    sparkle(d, ax1+52, ay0+430+floaty(t,10,1.9,2), 26, accent, rot=-t*1.2)
    # badge pill centred on arch base (balanced, inside margins)
    if spring(t-0.55) > 0:
        pill(img, W/2, ay1, p.get("badge","CREATOR"), font(40,"xbold"),
             accent, (255,255,255), 42, 18, lift=0.9, track=7)
    # name hero below badge, measured, never clipped
    name = p.get("name","Your Name").upper()
    pr2 = spring(t-0.4)
    if pr2 > 0:
        sz = fit_size(d, name, CONTENT_W, 168, "anton")
        ctext_c(d, W/2, 1245+(1-clamp(pr2))*56, name, font(sz,"anton"), fg(p))
    if spring(t-0.65) > 0:
        pill(img, W/2, 1408, p.get("role","Creator"), font(46,"xbold"),
             cardc(p), fg(p), 46, 20, lift=0.8)
    stats = p.get("stats", [])
    if stats:
        chip_row(img, stats, 1548, fsize=37,
                 fills=[mix(accent,(255,255,255),0.86) if theme_of(p)=="light"
                        else (36,33,50)]*len(stats),
                 fgcols=[fg(p)]*len(stats), pad_x=34, pad_y=16, t=t, delay=0.8)
    if p.get("headline") and spring(t-1.05) > 0:
        sz = fit_size(d, p["headline"], CONTENT_W, 70, "serif")
        ctext_c(ImageDraw.Draw(img,"RGBA"), W/2, FOOT_ZONE, p["headline"],
                font(sz,"serif"), fg(p))


def e_counter(img, d, p, t, dur):
    accent = hexc(p.get("accent","#FF5A1F"))
    d = ImageDraw.Draw(img, "RGBA")
    pr = eo(seg(t, 0.2, min(1.7, dur-0.45)))
    val = float(p.get("value",100000)) * (pr + 0.012*math.sin(pr*math.pi)*(1-pr))
    num = p.get("format","{:,.0f}").format(val)
    prefix, suffix = p.get("prefix",""), p.get("suffix","")
    if p.get("label"): kicker(img, p, W/2, TOP_ZONE+40, p["label"], t)
    cy, r = 920, 428
    dashed_ring(d, W/2, cy, r, rgba(accent,105), 6, 36, 28, rot=t*0.3)
    d.arc([W/2-r,cy-r,W/2+r,cy+r], -90, -90+360*pr, fill=accent, width=20)
    # number + affixes share one baseline (bbox-bottom aligned)
    size = fit_size(d, prefix+num+suffix, 760, p.get("size", 320), "anton")
    nf = font(size, "anton")
    af = font(int(size*0.62), "anton")
    nw, nh = tsize(d, num, nf)
    pw = tsize(d, prefix, af)[0] + 14 if prefix else 0
    sw = tsize(d, suffix, af)[0] + 14 if suffix else 0
    total = pw + nw + sw
    x = W/2 - total/2
    base_y = cy + nh/2          # shared baseline (bbox bottom)
    if prefix:
        _, ph = tsize(d, prefix, af)
        ltext_c(d, x, cy, prefix, af, accent, record=False)
    ltext_c(d, x+pw, cy, num, nf, fg(p))
    if suffix:
        _, sh = tsize(d, suffix, af)
        ltext_c(d, x+pw+nw+14, cy, suffix, af, accent, record=False)
    if p.get("sub") and spring(t-0.9) > 0:
        sz = fit_size(d, p["sub"], CONTENT_W, 72, "serif")
        ctext_c(d, W/2, cy+r+118, p["sub"], font(sz,"serif"), fg(p))
    if pr > 0.97:
        for i in range(10):
            a = i/10*2*math.pi + t*0.6
            sparkle(d, W/2+505*math.cos(a), cy+505*math.sin(a),
                    20+9*math.sin(t*5+i), accent, rot=t*2+i)
    footer_line(img, p, t)


def _smooth(pts, samples=90):
    if len(pts) < 3: return pts
    out = []
    ext = [pts[0]] + pts + [pts[-1]]
    for i in range(len(ext)-3):
        p0,p1,p2,p3 = ext[i:i+4]
        n = max(samples//(len(pts)-1), 4)
        for j in range(n):
            u = j/n
            out.append(tuple(0.5*((2*p1[k]) + (-p0[k]+p2[k])*u +
                (2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*u*u +
                (-p0[k]+3*p1[k]-3*p2[k]+p3[k])*u*u*u) for k in (0,1)))
    out.append(pts[-1]); return out

def e_chart(img, d, p, t, dur):
    data = p.get("data",[20,45,35,70,100]); labels = p.get("labels",[])
    accent = hexc(p.get("accent","#16A34A")); style = p.get("style","bar")
    scene_head(img, p, t, p.get("title","GROWTH"), accent, y=335, size=112)
    if p.get("delta") and spring(t-0.7) > 0:
        pill(img, W/2, 505, p["delta"], font(46,"xbold"), accent, (255,255,255), 42, 18, lift=0.8)
    box = [MARGIN, 625, W-MARGIN, 1565]
    pr = spring(t-0.25)
    off = (1-clamp(pr))*80; box[1] += off; box[3] += off
    d = shadow_card(img, box, radius=52, fill=cardc(p), lift=1.1, outline=linec(p))
    # plot area with room for y-axis labels (left) and x labels (below)
    x0, x1 = box[0]+150, box[2]-64
    yt, yb = box[1]+128, box[3]-150
    mx = max(data) or 1; n = len(data); slot = (x1-x0)/n
    for gi in range(5):
        gy = yb - (yb-yt)*gi/4
        d.line([x0,gy,x1,gy], fill=rgba(mut(p),66), width=3)
        rtext_c(d, x0-26, gy, str(round(mx*gi/4)), font(40,"bold"), mut(p), record=False)
    d.line([x0,yt-24,x0,yb], fill=rgba(mut(p),130), width=4)
    d.line([x0,yb,x1,yb], fill=rgba(mut(p),130), width=4)
    if style == "line":
        pts = [(x0+slot*(i+.5), yb-(yb-yt)*v/mx) for i,v in enumerate(data)]
        curve = _smooth(pts)
        draw_pr = eo(seg(t, 0.45, 1.25))
        shown = curve[:max(int(len(curve)*draw_pr),2)]
        if len(shown) > 1:
            d.polygon(shown+[(shown[-1][0],yb),(shown[0][0],yb)], fill=rgba(accent,50))
            d.line(shown, fill=accent, width=16, joint="curve")
            ex, ey = shown[-1]
            pulse = 25+8*math.sin(t*5)
            d.ellipse([ex-pulse,ey-pulse,ex+pulse,ey+pulse], fill=rgba(accent,80))
            d.ellipse([ex-18,ey-18,ex+18,ey+18], fill=(255,255,255), outline=accent, width=9)
        for i,(x,y) in enumerate(pts):
            if seg(t, 0.45+i*0.2, 0.3) > 0:
                d.ellipse([x-13,y-13,x+13,y+13], fill=cardc(p), outline=accent, width=8)
                # value label above point, clamped inside card
                ly = max(y-62, box[1]+52)
                ctext_c(d, x, ly, str(data[i]), font(50,"xbold"), fg(p), record=False)
    elif style == "funnel":
        fy = yt+10; fh = min(150, (yb-yt-20)/max(n,1)-22)
        for i,v in enumerate(data):
            pr2 = spring(t-0.35-i*0.18)
            wdt = (x1-x0-40)*(v/mx)*clamp(pr2)
            y = fy + i*(fh+22)
            if wdt > 30:
                shadow_card(img, [W/2-wdt/2, y, W/2+wdt/2, y+fh], radius=28,
                            fill=mix(accent,(255,255,255),i*0.17), lift=0.7)
                d = ImageDraw.Draw(img, "RGBA")
                lab = f"{labels[i] if i<len(labels) else ''}  {v}".strip()
                if wdt > tw(d,lab,font(52,"xbold"))+72:
                    ctext_c(d, W/2, y+fh/2, lab, font(52,"xbold"),
                            (255,255,255) if i<2 else INK, record=False)
        footer_line(img, p, t); return
    else:
        for i,v in enumerate(data):
            pr2 = spring(t-0.35-i*0.15); h = (yb-yt)*v/mx*clamp(pr2)
            x = x0+slot*i+slot*0.17
            col = accent if i == n-1 else mix(accent, cardc(p), 0.55)
            if h > 8:
                shadow_card(img, [x, yb-h, x+slot*0.66, yb], radius=20, fill=col, lift=0.65)
                d = ImageDraw.Draw(img, "RGBA")
            ctext_c(d, x+slot*0.33, max(yb-h-52, box[1]+52), str(v),
                    font(52,"xbold"), fg(p), record=False)
    for i in range(min(n,len(labels))):
        ctext_c(d, x0+slot*(i+.5), yb+62, str(labels[i]), font(46,"bold"), mut(p),
                record=False)
    footer_line(img, p, t)


def e_ring(img, d, p, t, dur):
    pct = float(p.get("percent",85)); pr = eo(seg(t,0.2,1.5))
    accent = hexc(p.get("accent","#FF9500")); d = ImageDraw.Draw(img,"RGBA")
    if p.get("kicker"): kicker(img, p, W/2, TOP_ZONE+40, p["kicker"], t)
    cy, r = 920, 428
    dashed_ring(d, W/2, cy, r+52, rgba(accent,85), 5, 30, 26, rot=t*0.25)
    box = [W/2-330, cy-330, W/2+330, cy+330]
    d.arc(box, 0, 360, fill=rgba(mut(p),90), width=64)
    d.arc(box, -90, -90+360*pct/100*pr, fill=accent, width=64)
    a = math.radians(-90+360*pct/100*pr)
    ex, ey = W/2+330*math.cos(a), cy+330*math.sin(a)
    d.ellipse([ex-33,ey-33,ex+33,ey+33], fill=(255,255,255), outline=accent, width=10)
    s = f"{int(pct*pr)}%"
    sz = fit_size(d, s, 560, 272, "anton")
    ctext_c(d, W/2, cy, s, font(sz,"anton"), fg(p))
    if p.get("label") and spring(t-0.8) > 0:
        sz2 = fit_size(d, p["label"], CONTENT_W, 68, "serif")
        ctext_c(d, W/2, cy+r+150, p["label"], font(sz2,"serif"), fg(p))
    footer_line(img, p, t)


def e_checklist(img, d, p, t, dur):
    items = p.get("items",["Point one","Point two","Point three"])
    accent = hexc(p.get("accent","#16A34A")); style = p.get("style","check")
    scene_head(img, p, t, p.get("title","3 TIPS"), accent, y=360, size=152)
    ih, gap = 208, 38
    y = 590
    for i, item in enumerate(items):
        pr = spring(t-0.35-i*0.42)
        if pr > 0:
            x = lerp(-(CONTENT_W+120), MARGIN, clamp(pr))
            yy = y + floaty(t,4,1.7,i*1.4)
            fill = cardc(p) if style != "pill" else accent
            d = shadow_card(img, [x,yy,x+CONTENT_W,yy+ih], radius=48, fill=fill,
                            lift=0.75+0.45*clamp(pr),
                            outline=linec(p) if style!="pill" else None)
            cx, cy = x+118, yy+ih/2
            d.ellipse([cx-57,cy-57,cx+57,cy+57],
                      fill=accent if style!="pill" else (255,255,255))
            if style == "number":
                ctext_c(d, cx, cy, str(i+1), font(70,"anton"),
                        (255,255,255) if style!="pill" else accent, record=False)
            else:
                cp = eo(seg(t, 0.55+i*0.42, 0.35))
                col = (255,255,255) if style!="pill" else accent
                p1 = (cx-30, cy+2); p2 = (cx-8, cy+27); p3 = (cx+35, cy-31)
                if cp > 0:
                    mid = (lerp(p1[0],p2[0],clamp(cp*2)), lerp(p1[1],p2[1],clamp(cp*2)))
                    d.line([p1,mid], fill=col, width=15, joint="curve")
                if cp > 0.5:
                    end = (lerp(p2[0],p3[0],(cp-0.5)*2), lerp(p2[1],p3[1],(cp-0.5)*2))
                    d.line([p2,end], fill=col, width=15, joint="curve")
            # item text: wrapped, optically centred, clear of number at right
            tx, tw_max = x+222, CONTENT_W-222-118
            sz = min(fit_size(d, it, tw_max, 66, "xbold", 46) for it in items)
            lines = [item] if tw(d, item, font(sz,"xbold")) <= tw_max else \
                wrap(d, item, font(sz,"xbold"), tw_max)
            lh = sz*1.22
            for li, ln in enumerate(lines[:2]):
                ltext_c(d, tx, cy-lh*(len(lines[:2])-1)/2+li*lh, ln,
                        font(sz,"xbold"),
                        fg(p) if style!="pill" else (255,255,255), record=False)
            rtext_c(d, x+CONTENT_W-52, cy, f"0{i+1}", font(44,"xbold"),
                    rgba(mut(p),175) if style!="pill" else rgba((255,255,255),200),
                    record=False)
        y += ih + gap
    # progress: label row + track + fill, all on grid
    py = y + 66
    pr = eo(seg(t,0.4,dur-0.7))
    d = ImageDraw.Draw(img,"RGBA")
    ltext_c(d, MARGIN, py, "PROGRESS", font(42,"xbold"), mut(p), record=False)
    rtext_c(d, W-MARGIN, py, f"{int(pr*100)}%", font(46,"xbold"), accent, record=False)
    ty = py + 58
    d.rounded_rectangle([MARGIN,ty,W-MARGIN,ty+30], radius=15, fill=rgba(mut(p),66))
    if pr > 0.02:
        d.rounded_rectangle([MARGIN,ty,MARGIN+CONTENT_W*pr,ty+30], radius=15, fill=accent)
    footer_line(img, p, t)


def _search_card(img, d, p, t, dur, ai=False):
    q = p.get("query","free video templates")
    accent = hexc(p.get("accent", "#2563EB" if not ai else "#0E9F6E"))
    scene_head(img, p, t, p.get("title", "AI SEARCH" if ai else "SEARCH"), accent,
               y=335, size=118)
    pr = spring(t-0.2)
    wy = 520 + (1-clamp(pr))*110
    # card height = content height (no dead space inside)
    card_h = 1085
    d = shadow_card(img, [MARGIN,wy,W-MARGIN,wy+card_h], radius=56,
                    fill=cardc(p), lift=1.15, outline=linec(p))
    pad = 52
    # browser chrome: dots left, address pill right (one row, aligned)
    for i, c in enumerate([(255,95,86),(255,189,46),(39,201,63)]):
        cx = MARGIN+pad+20+i*58
        d.ellipse([cx-19, wy+62-19, cx+19, wy+62+19], fill=c)
    ax0 = MARGIN+pad+196; ax1 = W-MARGIN-pad
    d.rounded_rectangle([ax0,wy+34,ax1,wy+90], radius=28, fill=rgba(mut(p),44))
    ltext_c(d, ax0+34, wy+62, "ai.assistant" if ai else "video-templates",
            font(38,"bold"), mut(p), record=False)
    # query pill
    sy = wy+222
    d = shadow_card(img, [MARGIN+pad,sy-76,W-MARGIN-pad,sy+76], radius=76,
                    fill=(255,255,255) if theme_of(p)=="light" else (24,22,34),
                    lift=0.8, outline=linec(p))
    if ai:
        pulse = 45+5*math.sin(t*4)
        icx = MARGIN+pad+76
        d.ellipse([icx-pulse,sy-pulse,icx+pulse,sy+pulse], fill=accent)
        sparkle(d, icx, sy, 29, (255,255,255), rot=t*1.5)
        tx = MARGIN+pad+158
    else:
        # magnifier icon (drawn, no duplicate dot rows)
        icx = MARGIN+pad+74
        d.ellipse([icx-30,sy-30,icx+22,sy+22], outline=accent, width=11)
        d.line([icx+16,sy+18,icx+44,sy+46], fill=accent, width=12)
        tx = MARGIN+pad+150
    typed = q[:int(len(q)*seg(t,0.55,0.95))]
    qsz = fit_size(d, q, W-MARGIN-pad-48-tx, 56, "bold")
    qf = font(qsz, "bold")
    ltext_c(d, tx, sy, typed, qf, fg(p), record=False)
    if int(t*2.4) % 2 == 0:
        cxp = tx + tw(d, typed, qf) + 10
        d.rounded_rectangle([cxp,sy-38,cxp+7,sy+38], radius=3, fill=accent)
    rp = spring(t-1.6)
    ry = sy + 142
    if rp > 0:
        ry += (1-clamp(rp))*56
        if ai:
            lines = wrap(d, p.get("result","Your answer appears here."),
                         font(50,"reg"), CONTENT_W-2*pad-104)
            ah = 128 + len(lines)*70 + 44
            d.rounded_rectangle([MARGIN+pad,ry,W-MARGIN-pad,ry+ah], radius=44,
                                fill=mix(accent, cardc(p), 0.88) if theme_of(p)=="light"
                                else (28,42,38))
            ltext_c(d, MARGIN+pad+52, ry+66, p.get("result_title","Answer"),
                    font(fit_size(d,p.get("result_title","Answer"),
                                  CONTENT_W-2*pad-104,60,"xbold"),"xbold"),
                    fg(p), record=False)
            for i, ln in enumerate(lines):
                lp = spring(t-1.85-i*0.2)
                if lp > 0:
                    ltext_c(d, MARGIN+pad+52, ry+146+i*70+(1-clamp(lp))*22, ln,
                            font(50,"reg"), mix(mut(p), fg(p), 0.45), record=False)
            # chips: one measured row inside card padding
            chips = p.get("chips",["HOOK","CHART","CAPTIONS"])
            chip_fill = (52,48,72) if theme_of(p)=="dark" else cardc(p)
            chip_row(img, chips, ry+ah+86, fsize=40, fills=[chip_fill]*len(chips),
                     fgcols=[fg(p)]*len(chips), pad_x=38, pad_y=17, track=4,
                     max_w=CONTENT_W-2*pad, t=t, delay=1.95)
            # badge row aligned to card bottom padding
            pill(img, MARGIN+pad+86, wy+card_h-86, p.get("badge","AI"),
                 font(42,"xbold"), accent, (255,255,255), 40, 17, lift=0.7, track=5)
            rtext_c(ImageDraw.Draw(img,"RGBA"), W-MARGIN-pad, wy+card_h-86,
                    "done in code", font(44,"serif"), mut(p), record=False)
        else:
            results = p.get("results") or [
                (p.get("result_title","Top result"), p.get("result","Your answer appears here.")),
                ("Templates gallery", "234 motion graphics, ready to use."),
                ("Caption styles", "Word-by-word, big and readable.")]
            rh = 184
            for i,(rt, rb) in enumerate(results[:3]):
                lp = spring(t-1.65-i*0.26)
                if lp <= 0: continue
                yy = ry + i*rh + (1-clamp(lp))*48
                icx, icy = MARGIN+pad+42, yy+58
                d.ellipse([icx-42,icy-42,icx+42,icy+42],
                          fill=mix(accent,(255,255,255),i*0.25))
                ctext_c(d, icx, icy, rt[0].upper(), font(46,"xbold"),
                        (255,255,255), record=False)
                tx2 = MARGIN+pad+122
                tw_max = W-MARGIN-pad-tx2
                ltext_c(d, tx2, yy+36, rt,
                        font(fit_size(d,rt,tw_max,56,"xbold"),"xbold"),
                        accent if i==0 else fg(p), record=False)
                blines = wrap(d, rb, font(44,"reg"), tw_max)  # full text, wrapped
                for li, ln in enumerate(blines[:2]):
                    ltext_c(d, tx2, yy+104+li*56, ln, font(44,"reg"), mut(p),
                            record=False)
                if i < 2:
                    d.line([tx2, yy+rh-24, W-MARGIN-pad, yy+rh-24],
                           fill=rgba(mut(p),52), width=3)
            # badge row aligned to card bottom padding, on grid
            ltext_c(ImageDraw.Draw(img,"RGBA"), MARGIN+pad, wy+card_h-86,
                    "no tokens needed", font(44,"serif"), mut(p), record=False)
            pill(img, W-MARGIN-pad-92, wy+card_h-86, p.get("badge","FREE"),
                 font(42,"xbold"), accent, (255,255,255), 40, 17, lift=0.7, track=5)
    footer_line(img, p, t)


def e_google_search(img, d, p, t, dur): _search_card(img, d, p, t, dur, ai=False)


def e_ai_search(img, d, p, t, dur): _search_card(img, d, p, t, dur, ai=True)


# ---- India map: real state boundaries (assets/india_states.json) ----------
_india = None
def _load_india():
    global _india
    if _india is None:
        path = os.path.join(ASSETS, "india_states.json")
        _india = json.load(open(path)) if os.path.exists(path) else {}
    return _india
def _centroid(rings):
    pts = [pt for r in rings for pt in r]
    return (sum(x for x,y in pts)/len(pts), sum(y for x,y in pts)/len(pts))
def e_india_map(img, d, p, t, dur):
    accent = hexc(p.get("accent","#FF5A1F")); accent2 = hexc(p.get("accent2","#2563EB"))
    states = p.get("states") or [p.get("state","Telangana")]
    india = _load_india()
    scene_head(img, p, t, p.get("title","INDIA MAP"), accent, y=335, size=118)
    pr = spring(t-0.2)
    box = [MARGIN, 505+(1-clamp(pr))*100, W-MARGIN, 1475+(1-clamp(pr))*100]
    d = shadow_card(img, box, radius=56, fill=cardc(p), lift=1.15, outline=linec(p))
    for gx in range(int(box[0])+78, int(box[2])-40, 104):
        d.line([gx,box[1]+42,gx,box[3]-42], fill=rgba(mut(p),34), width=2)
    for gy in range(int(box[1])+78, int(box[3])-40, 104):
        d.line([box[0]+42,gy,box[2]-42,gy], fill=rgba(mut(p),34), width=2)
    span = max(dur-0.8, 0.6)
    ft = clamp((t-0.7)/span) * len(states)
    idx = min(int(ft), len(states)-1); local = ft-idx
    cur = states[idx]
    zoom = 1.0 + 0.055*eo(seg(local,0,0.45)) if t > 0.7 else 0.94+0.06*eo(seg(t,0,0.7))
    pad = 54
    mw, mh = (box[2]-box[0]-pad*2), (box[3]-box[1]-pad*2)
    scale = min(mw/29.6, mh/30.8) * zoom
    ccx, ccy = (box[0]+box[2])/2, (box[1]+box[3])/2
    if cur in india and t > 0.7:
        clon, clat = _centroid(india[cur])
        panx = clamp((82.8-clon)*scale*0.16, -55, 55) + floaty(t,4,0.9)
        pany = clamp((clat-21.8)*scale*0.16, -48, 48)
    else:
        panx = pany = 0
    def P(lon, lat):
        return (ccx + (lon-82.8)*scale + panx, ccy - (lat-21.8)*scale + pany)
    layer = Image.new("RGBA", (W,H), (0,0,0,0)); ld = ImageDraw.Draw(layer)
    base_fill = (224,211,184) if theme_of(p)=="light" else (52,50,68)
    for name, rings in india.items():
        if name == cur: continue
        for ring in rings:
            ld.polygon([P(x,y) for x,y in ring], fill=rgba(base_fill,255),
                       outline=rgba((255,255,255) if theme_of(p)=="light" else (90,88,110),255))
    col = accent if idx % 2 == 0 else accent2
    if cur in india:
        glow = Image.new("RGBA", (W,H), (0,0,0,0)); gd = ImageDraw.Draw(glow)
        for ring in india[cur]:
            gd.polygon([P(x,y) for x,y in ring], fill=rgba(col,150))
        glow = glow.filter(ImageFilter.GaussianBlur(24))
        layer.paste(Image.alpha_composite(layer, glow), (0,0))
        ld = ImageDraw.Draw(layer)
        pop = 0.95 + 0.05*spring(t-(0.7+idx*span/len(states)))
        clon, clat = _centroid(india[cur]); cpx, cpy = P(clon, clat)
        for ring in india[cur]:
            pts = [(lerp(cpx,x,pop), lerp(cpy,y,pop)) for x,y in (P(x,y) for x,y in ring)]
            ld.polygon(pts, fill=rgba(col,255))
            ld.line(pts+[pts[0]], fill=(255,255,255,255), width=4, joint="curve")
    mask = Image.new("L", (W,H), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=56, fill=255)
    img.paste(layer, (0,0), Image.composite(layer.split()[3], Image.new("L",(W,H),0), mask))
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle(box, radius=56, outline=linec(p), width=3)
    # pin + pulse only (no floating label covering the map; name is in chips)
    if cur in india and t > 0.75:
        clon, clat = _centroid(india[cur]); px, py = P(clon, clat)
        for k in range(2):
            rp = ((t*0.9 + k*0.5) % 1.0); r = 22 + rp*78
            d.ellipse([px-r,py-r,px+r,py+r], outline=rgba(col,int(165*(1-rp))), width=6)
        drop = spring(t-(0.75+idx*span/len(states)))
        pin_y = py - 104*clamp(drop) + floaty(t,5,2.4)
        d.polygon([(px-27,pin_y+30),(px+27,pin_y+30),(px,py-8)], fill=(220,38,38))
        d.ellipse([px-40,pin_y-40,px+40,pin_y+40], fill=(220,38,38),
                  outline=(255,255,255), width=7)
        d.ellipse([px-14,pin_y-14,px+14,pin_y+14], fill=(255,255,255))
    # state chips: one measured row, active filled
    fills = [(accent if i%2==0 else accent2) if i==idx else cardc(p)
             for i in range(len(states))]
    fgcols = [(255,255,255) if i==idx else mut(p) for i in range(len(states))]
    chip_row(img, [s.upper() for s in states], 1585, fsize=38, fills=fills,
             fgcols=fgcols, pad_x=38, pad_y=17, track=3)
    footer_line(img, p, t)


def e_map_route(img, d, p, t, dur):
    accent = hexc(p.get("accent","#2563EB"))
    scene_head(img, p, t, p.get("title","ROUTE"), accent, y=340, size=118)
    box = [MARGIN,540,W-MARGIN,1540]
    d = shadow_card(img, box, radius=56, fill=cardc(p), lift=1.1, outline=linec(p))
    for gx in range(150, 1000, 106): d.line([gx,580,gx,1500], fill=rgba(mut(p),44), width=3)
    for gy in range(620, 1540, 106): d.line([120,gy,960,gy], fill=rgba(mut(p),44), width=3)
    pts = [(230,1380),(430,1080),(570,1190),(760,830),(855,650)]
    curve = _smooth(pts, 120)
    pr = eo(seg(t,0.35,1.5)); upto = max(int(len(curve)*pr),2)
    shown = curve[:upto]
    # dashed casing + solid route
    d.line(shown, fill=rgba(accent,70), width=30, joint="curve")
    d.line(shown, fill=accent, width=15, joint="curve")
    ex, ey = shown[-1]
    pulse = 30+10*math.sin(t*5)
    d.ellipse([ex-pulse,ey-pulse,ex+pulse,ey+pulse], fill=rgba(accent,80))
    d.ellipse([ex-20,ey-20,ex+20,ey+20], fill=(255,255,255), outline=accent, width=9)
    for (x,y), lab in zip([pts[0],pts[-1]],[p.get("from","Start"),p.get("to","Goal")]):
        d.ellipse([x-42,y-42,x+42,y+42], fill=(220,38,38), outline=(255,255,255), width=7)
        d.ellipse([x-15,y-15,x+15,y+15], fill=(255,255,255))
        pill(img, x, y-118, lab, font(50,"xbold"), cardc(p), fg(p), 40, 18, lift=0.8)

def e_subscribe(img, d, p, t, dur):
    accent = hexc(p.get("accent","#FF0033"))
    d = ImageDraw.Draw(img,"RGBA")
    if p.get("kicker"): kicker(img, p, W/2, TOP_ZONE, p["kicker"], t)
    # avatar with play icon (no meaningless initial)
    pr = spring(t-0.1); r = 158*clamp(pr)
    cy = 545 + floaty(t,8,1.8)
    dashed_ring(d, W/2, cy, 218, rgba(accent,95), 5, 30, 26, rot=t*0.3)
    if r > 20:
        spr, pad = _shadow_sprite(r*2, r*2, r, 1.0)
        img.paste(spr, (int(W/2-r-pad), int(cy-r-pad)), spr)
        d = ImageDraw.Draw(img,"RGBA")
        d.ellipse([W/2-r,cy-r,W/2+r,cy+r], fill=mix(accent,INK,0.16),
                  outline=(255,255,255), width=10)
        s = r*0.42
        d.polygon([(W/2-s*0.62,cy-s),(W/2-s*0.62,cy+s),(W/2+s*1.05,cy)],
                  fill=(255,255,255))
    if p.get("channel") and spring(t-0.4) > 0:
        sz = fit_size(d, p["channel"], CONTENT_W, 86, "xbold")
        ctext_c(d, W/2, 838, p["channel"], font(sz,"xbold"), fg(p))
    # button + bell row, both inside margins with a real gap
    by = 1075 + floaty(t,6,2.0,1)
    bp = spring(t-0.55)
    bw, bh = 612*clamp(bp), 196
    bcx = MARGIN + 612/2          # button centre (fixed slot, grows in place)
    press = 1 - 0.05*math.exp(-((t-1.55)**2)/0.012)
    if bw > 90:
        d = shadow_card(img, [bcx-bw/2, by-bh*press/2, bcx+bw/2, by+bh*press/2],
                        radius=int(bh*press/2), fill=accent, lift=1.2)
        if bp > 0.6:
            sz = fit_size(d, p.get("text","SUBSCRIBE"), 612-110, 88, "anton")
            ctext_c(d, bcx, by, p.get("text","SUBSCRIBE"), font(sz,"anton"),
                    (255,255,255))
    bellp = spring(t-0.95)
    bell_cx = W - MARGIN - 92
    if bellp > 0:
        br = 92*clamp(bellp)
        wig = 9*math.sin(t*9)*math.exp(-max(t-1.6,0)*1.6)
        d = shadow_card(img, [bell_cx-br,by-br,bell_cx+br,by+br],
                        radius=int(br), fill=cardc(p), lift=1.0)
        # drawn bell (body + clapper), centred
        bx = bell_cx + wig
        d.pieslice([bx-46,by-58,bx+46,by+34], 180, 360, fill=fg(p))
        d.rectangle([bx-46,by-12,bx+46,by+26], fill=fg(p))
        d.rounded_rectangle([bx-58,by+22,bx+58,by+40], radius=9, fill=fg(p))
        d.ellipse([bx-14,by+42,bx+14,by+68], fill=accent)
        d.ellipse([bx-11,by-74,bx+11,by-52], fill=fg(p))
    # cursor points at button edge, never covers the text
    cp = seg(t, 1.15, 0.45)
    if 0 < cp < 1.6:
        cxp = lerp(920, bcx+262, eo(cp)); cyp = lerp(1520, by+52, eo(cp))
        d.polygon([(cxp,cyp),(cxp,cyp+88),(cxp+32,cyp+61),(cxp+55,cyp+107),
                   (cxp+80,cyp+94),(cxp+57,cyp+50),(cxp+99,cyp+50)],
                  fill=(255,255,255), outline=INK)
    if t > 1.55:
        rp = ((t-1.55)*1.4) % 1.0; r2 = 36+rp*240
        d.ellipse([bcx+262-r2,by+52-r2*0.6,bcx+262+r2,by+52+r2*0.6],
                  outline=rgba(accent,int(170*(1-rp))), width=7)
    # hearts/stars: fixed side/top slots, clear of channel + button text
    slots = [(150,470),(930,470),(128,720),(952,720),(138,1235),(942,1235),
             (300,300),(780,300)]
    for i,(x,y) in enumerate(slots):
        hp = eo(seg(t, 1.0+i*0.07, 0.8))
        if hp <= 0: continue
        ctext_c(d, x, y+floaty(t,10,2.2,i), "♥" if i%3 else "★",
                font(int((52+(i%3)*14)*hp),"sym"),
                [(255,45,85),(255,180,0),accent][i%3], record=False)
    if p.get("sub") and spring(t-1.0) > 0:
        sz = fit_size(d, p["sub"], CONTENT_W, 72, "serif")
        ctext_c(d, W/2, 1365, p["sub"], font(sz,"serif"), fg(p))
    footer_line(img, p, t, cy=1560)


def e_countdown(img, d, p, t, dur):
    n = int(p.get("from",3)); step = dur/max(n,1)
    i = min(int(t/step), n-1); local = (t-i*step)/step
    accent = hexc(p.get("accent","#FF5A1F")); d = ImageDraw.Draw(img,"RGBA")
    dashed_ring(d, W/2, 960, 470, rgba(accent,100), 6, 36, 28, rot=t*0.5)
    ring = 380*(1-local*0.22)
    d.ellipse([W/2-ring,960-ring,W/2+ring,960+ring], outline=accent, width=22)
    d.arc([W/2-380,580,W/2+380,1340], -90, -90+360*local, fill=fg(p), width=10)
    scale = 1.55-0.55*eo(local); size = int(620*scale)
    ctext(d, W/2+9, 960-size//2+12, str(n-i), font(size,"anton"), rgba(accent,170))
    ctext(d, W/2, 960-size//2, str(n-i), font(size,"anton"), fg(p))
    if p.get("label"): kicker(img, p, W/2, TOP_ZONE+40, p["label"], t)
    footer_line(img, p, t)

def e_money(img, d, p, t, dur):
    rnd = random.Random(11); sym = p.get("symbol","₹")
    d = ImageDraw.Draw(img,"RGBA")
    for i in range(40):
        x = rnd.random()*W; speed = 360+rnd.random()*540; off = rnd.random()*2300
        y = ((off+t*speed) % 2400)-240; size = int(64+rnd.random()*110)
        col = [(22,163,74),(255,170,0),fg(p)][i%3]
        ctext(d, x+46*math.sin(t*3+i), y, sym, font(size,"sym"), rgba(col,215))
    if p.get("title") and spring(t-0.3) > 0:
        pill(img, W/2, 960+floaty(t,10,2.0), p["title"], font(96,"anton"),
             INK if theme_of(p)=="light" else (255,255,255),
             (255,196,0) if theme_of(p)=="light" else INK, 64, 36, lift=1.1)

def e_confetti(img, d, p, t, dur):
    rnd = random.Random(5)
    cols = [(255,45,85),(255,170,0),(22,163,74),(37,99,235),(168,85,247)]
    d = ImageDraw.Draw(img,"RGBA")
    for i in range(100):
        x0 = rnd.random()*W; speed = 320+rnd.random()*620; off = rnd.random()*2300
        y = ((off+t*speed) % 2400)-240; x = x0+64*math.sin(t*4+i)
        s = 18+rnd.random()*30; ang = t*(2+rnd.random()*4)+i
        pts = [(x+s*math.cos(ang+k*1.57), y+s*0.52*math.sin(ang+k*1.57)) for k in range(4)]
        d.polygon(pts, fill=cols[i%len(cols)])
    if p.get("title") and spring(t-0.25) > 0:
        hero_title(img, p, t, wrap(d,p["title"],font(150,"anton"),920), 800,
                   hexc(p.get("accent","#FF2D55")), size=170, delay=0.25)

def e_notification(img, d, p, t, dur):
    items = p.get("items") or [{"app":"Messages","text":"New message received"}]
    scene_head(img, p, t, p.get("title","ALERTS"), hexc(p.get("accent","#16A34A")), y=350, size=120)
    y = 580
    for i, it in enumerate(items):
        if isinstance(it, str): it = {"app": "Alert", "text": it}
        pr = spring(t-0.3-i*0.55)
        if pr > 0:
            yy = y + (1-clamp(pr))*-240 + floaty(t,5,1.8,i*1.5)
            d = shadow_card(img, [MARGIN,yy,W-MARGIN,yy+262], radius=52, fill=cardc(p),
                            lift=0.8+0.4*clamp(pr), outline=linec(p))
            col = hexc(it.get("color","#22C55E"))
            d.rounded_rectangle([132,yy+50,296,yy+214], radius=42, fill=col)
            ctext(d, 214, yy+86, it.get("icon","✉"), font(92,"sym"), (255,255,255))
            d.text((344,yy+48), it.get("app","App"), font=font(60,"xbold"), fill=fg(p))
            d.text((344,yy+134), it.get("text",""),
                   font=fit_font(d,it.get("text",""),600,52,"reg"), fill=mut(p))
            rtext_c(d, W-MARGIN-52, yy+72, "now", font(42,"reg"), mut(p), record=False)
        y += 318

def e_dock(img, d, p, t, dur):
    apps = p.get("apps",["▶","♪","✉","☎","★","♥","⚙"])
    cols = [(255,45,85),(168,85,247),(37,99,235),(34,197,94),(255,149,0),(255,59,48),(100,116,139)]
    scene_head(img, p, t, p.get("title","APPS"), hexc(p.get("accent","#8B5CF6")), y=470, size=130)
    cy = 1010+floaty(t,8,1.7)
    focus = (t/max(dur,.1))*(len(apps)-1)
    d = shadow_card(img, [MARGIN,cy-150,W-MARGIN,cy+150], radius=76,
                    fill=rgba(cardc(p),235), lift=1.15, outline=linec(p))
    slot = CONTENT_W/len(apps)
    for i, icon in enumerate(apps):
        mag = 1+0.6*max(0,1-abs(i-focus))
        s = 112*mag; x = MARGIN+slot*(i+.5); y = cy-(mag-1)*105
        d = shadow_card(img, [x-s/2,y-s/2,x+s/2,y+s/2], radius=int(s*0.3),
                        fill=cols[i%len(cols)], lift=0.55*mag)
        ctext(d, x, y-int(s*0.36), icon, font(int(s*0.64),"sym"), (255,255,255))

def e_social_proof(img, d, p, t, dur):
    style = p.get("style","stars"); accent = hexc(p.get("accent","#FF9500"))
    scene_head(img, p, t, p.get("title","RATING"), accent, y=520, size=130)
    d = ImageDraw.Draw(img,"RGBA")
    if style == "stars":
        n = float(p.get("stars",5))
        for i in range(5):
            pr = spring(t-0.3-i*0.18); x = W/2+(i-2)*188
            if pr > 0:
                ctext(d, x, 820+floaty(t,8,2.2,i), "★",
                      font(int(176*clamp(pr)),"sym"),
                      accent if i < round(n) else rgba(mut(p),110))
        if p.get("sub") and spring(t-1.1) > 0:
            ctext(d, W/2, 1120, p["sub"], font(72,"serif"), fg(p))
    elif style == "coupon":
        pr = spring(t-0.2); bw = 860*clamp(pr)
        if bw > 80:
            d = shadow_card(img, [W/2-bw/2,800,W/2+bw/2,1140], radius=44, fill=cardc(p),
                            lift=1.1, outline=linec(p))
            for hx in (W/2-bw/2, W/2+bw/2):
                d.ellipse([hx-34,936,hx+34,1004], fill=PAPER if theme_of(p)=="light" else DARK)
            if pr > 0.7:
                ctext(d, W/2, 866, p.get("code","FREE100"), font(128,"anton"), fg(p))
                tracked(d, W/2, 1036, p.get("sub","USE THIS CODE"), font(46,"xbold"), mut(p), 8)
    else:
        pr = spring(t-0.2); r = 330*clamp(pr)
        if r > 24:
            pts = []
            for i in range(28):
                a = i/28*2*math.pi + t*0.35; rr = r if i%2==0 else r*0.82
                pts.append((W/2+rr*math.cos(a), 980+rr*math.sin(a)))
            spr, pad = _shadow_sprite(r*2, r*2, r, 1.0)
            img.paste(spr, (int(W/2-r-pad), int(980-r-pad)), spr)
            d = ImageDraw.Draw(img,"RGBA")
            d.polygon(pts, fill=hexc(p.get("accent","#FF3B30")))
            ctext(d, W/2, 880, p.get("big","50%"), font(176,"anton"), (255,255,255))
            tracked(d, W/2, 1076, p.get("sub","OFF TODAY"), font(58,"xbold"), (255,255,255), 8)

def e_carousel(img, d, p, t, dur):
    cards = p.get("cards",["One","Two","Three","Four"]); style = p.get("style","slide")
    cols = [(37,99,235),(255,45,85),(22,163,74),(255,149,0),(168,85,247)]
    scene_head(img, p, t, p.get("title","PICK ONE"), cols[0], y=380, size=120)
    d = ImageDraw.Draw(img,"RGBA")
    if style == "list":
        y = 620; active = int(t/max(dur,.1)*len(cards)) % len(cards)
        for i,c in enumerate(cards):
            pr = spring(t-0.2-i*0.16); x = lerp(-(CONTENT_W+80), MARGIN, clamp(pr))
            d = shadow_card(img, [x,y,x+CONTENT_W,y+196], radius=48,
                            fill=cols[i%len(cols)] if i==active else cardc(p),
                            lift=0.9 if i==active else 0.55,
                            outline=None if i==active else linec(p))
            d.text((x+64,y+56), c, font=fit_font(d,c,740,72,"xbold"),
                   fill=(255,255,255) if i==active else fg(p))
            y += 246
        return
    pos = (t/max(dur,.1))*(len(cards)-1)
    order = sorted(range(len(cards)), key=lambda i: -abs(i-pos))
    for i in order:
        c = cards[i]; off = i-pos
        if style == "orbit":
            a = off*0.92; x = W/2+math.sin(a)*450; scale = 0.6+0.4*math.cos(a)
            y = 1030+(1-math.cos(a))*150
        else:
            x = W/2+off*660; scale = max(0.55,1-abs(off)*0.22); y = 1030
        cw, ch = 600*scale, 780*scale
        if x+cw/2 < 0 or x-cw/2 > W: continue
        d = shadow_card(img, [x-cw/2,y-ch/2,x+cw/2,y+ch/2], radius=int(56*scale),
                        fill=cols[i%len(cols)], lift=0.5+0.7*scale)
        sparkle(d, x, y-ch/2+110*scale, 44*scale, rgba((255,255,255),200), rot=t*1.6+i)
        ctext(d, x, y-70*scale, c, fit_font(d,c,cw-80,int(96*scale),"anton"), (255,255,255))
        tracked(d, x, y+ch/2-110*scale, f"0{i+1}", font(int(48*scale),"xbold"),
                rgba((255,255,255),190), 6)

def e_news(img, d, p, t, dur):
    accent = hexc(p.get("accent","#DC2626"))
    scene_head(img, p, t, p.get("title","NEWS"), accent, y=420, size=140)
    pr = eo(seg(t,0.15,0.45))
    d = shadow_card(img, [MARGIN,1080,MARGIN+CONTENT_W*pr,1266], radius=36, fill=accent, lift=0.9)
    if pr > 0.55: ltext_c(d, MARGIN+56, 1173, p.get("tag","BREAKING"), font(92,"anton"), (255,255,255), record=False)
    lines = wrap(d, p.get("headline","Big headline here"), font(84,"xbold"), 840)
    hp = spring(t-0.5)
    if hp > 0:
        yy = 1300+(1-clamp(hp))*90
        d = shadow_card(img, [MARGIN,yy,W-MARGIN,yy+118*len(lines)+84], radius=40,
                        fill=cardc(p), lift=1.0, outline=linec(p))
        for i,ln in enumerate(lines):
            ltext_c(d, MARGIN+56, yy+88+i*118, ln, font(84,"xbold"), fg(p), record=False)
    tick = p.get("ticker","")
    if tick:
        d.rectangle([0,1760,W,1920], fill=INK if theme_of(p)=="light" else (255,255,255))
        s = (tick+"   •   ")*3
        unit = tw(d, tick+"   •   ", font(56,"xbold"))
        x = W-int((t*280) % unit)
        d.text((x-unit,1808), s, font=font(56,"xbold"),
               fill=(255,196,0) if theme_of(p)=="light" else INK)

def e_compare(img, d, p, t, dur):
    left, right = p.get("left",{}), p.get("right",{})
    accent = hexc(p.get("accent","#16A34A"))
    scene_head(img, p, t, p.get("title","COMPARE"), accent, y=360, size=120)
    for side, cfg, x0, col in (("l",left,MARGIN,(150,142,128)),("r",right,W-MARGIN-448,accent)):
        pr = spring(t-(0.25 if side=="l" else 0.55))
        y = 620+(1-clamp(pr))*160+floaty(t,6,1.8,0 if side=="l" else 2)
        d = shadow_card(img, [x0,y,x0+448,y+820], radius=48, fill=cardc(p),
                        lift=0.8 if side=="l" else 1.15, outline=linec(p))
        d.rounded_rectangle([x0,y,x0+448,y+168], radius=48, fill=col)
        d.rectangle([x0,y+110,x0+448,y+168], fill=col)
        ctext_c(d, x0+224, y+84, cfg.get("title",side.upper()), font(70,"anton"), (255,255,255), record=False)
        yy = y+238
        for j,row in enumerate(cfg.get("rows",[])[:5]):
            rp = spring(t-0.6-j*0.16-(0 if side=="l" else 0.25))
            if rp <= 0: yy += 112; continue
            d.text((x0+42,yy), "✓" if side=="r" else "✕", font=font(54,"sym"),
                   fill=col if side=="r" else (210,50,50))
            d.text((x0+112,yy), row, font=fit_font(d,row,330,52,"xbold"), fill=fg(p))
            yy += 112
    d = ImageDraw.Draw(img,"RGBA")
    pr = spring(t-0.85)
    if pr > 0:
        r = 86*clamp(pr)
        d.ellipse([W/2-r,950-r,W/2+r,950+r], fill=INK if theme_of(p)=="light" else (255,255,255),
                  outline=(255,255,255) if theme_of(p)=="light" else INK, width=8)
        ctext(d, W/2, 950-52, "VS", font(76,"anton"),
              (255,255,255) if theme_of(p)=="light" else INK)

def e_caption(img, d, p, t, dur):
    """Big word-by-word captions on a stage card (red wipe / creator / spark)."""
    words = (p.get("text","your words appear here")).split()
    style = p.get("style","creator_pop"); accent = hexc(p.get("accent","#FFC400"))
    per = dur/max(len(words),1); active = min(int(t/per), len(words)-1)
    d = ImageDraw.Draw(img,"RGBA")
    if p.get("style_label"): kicker(img, p, W/2, TOP_ZONE, p["style_label"], t)
    # stage card fills content zone; caption centred inside it
    card = [MARGIN, 470, W-MARGIN, 1385]
    pr = spring(t-0.15)
    off = (1-clamp(pr))*80
    card[1] += off; card[3] += off
    stage_fill = INK if theme_of(p)=="light" else (28,25,40)
    d = shadow_card(img, card, radius=60, fill=stage_fill, lift=1.1,
                    outline=linec(p) if theme_of(p)=="dark" else None)
    sparkle(d, card[0]+78, card[1]+92+floaty(t,10,2.1), 28, accent, rot=t*1.5)
    sparkle(d, card[2]-78, card[3]-92+floaty(t,9,1.9,2), 24, accent, rot=-t*1.3)
    per_line = 3
    group_start = (active//(per_line*2))*(per_line*2)
    group = words[group_start:group_start+per_line*2]
    lines = [group[i:i+per_line] for i in range(0,len(group),per_line)]
    size = p.get("size", 186)
    def line_w(line, sz):
        return sum(tw(d,w.upper(),font(sz,"anton")) for w in line)+46*(len(line)-1)
    while size > 64 and any(line_w(ln,size) > CONTENT_W-150 for ln in lines):
        size -= 6
    f = font(size,"anton"); lh = size*1.24
    cy0 = (card[1]+card[3])/2 - 64 - lh*(len(lines)-1)/2
    idx = group_start
    for li, line in enumerate(lines):
        total = line_w(line,size); x = W/2-total/2; cy = cy0+li*lh
        for w in line:
            label = w.upper(); ww, wh = tsize(d, label, f)
            local = clamp((t-idx*per)/per)
            if idx < active:
                ltext_c(d, x, cy, label, f, (255,255,255), record=False)
            elif idx == active:
                if style == "red_wipe":
                    wipe = clamp(local*1.8)
                    bw = (ww+52)*wipe
                    if bw > 24:
                        shadow_card(img, [x-26,cy-wh/2-24,x-26+bw,cy+wh/2+24],
                                    radius=26, fill=(220,38,38), lift=0.8)
                        d = ImageDraw.Draw(img,"RGBA")
                    ltext_c(d, x, cy, label, f, (255,255,255), record=False)
                elif style == "spark":
                    sc = 1+0.16*(1-eo(local))
                    ctext_c(d, x+ww/2, cy, label, font(int(size*sc),"anton"),
                            accent, record=False)
                    for k in range(6):
                        a = k*math.pi/3+t*2.4
                        sparkle(d, x+ww/2+math.cos(a)*(ww*0.66),
                                cy+math.sin(a)*size*0.72,
                                24*(1-local)+9, accent, rot=t*3+k)
                elif style == "classic":
                    ltext_c(d, x, cy, label, f, accent, record=False)
                else:  # creator pop: highlight box = bbox + even padding
                    sc = clamp(spring(t-idx*per, 0.32), 0.05, 1.1)
                    sf = font(int(size*sc),"anton")
                    sw, sh = tsize(d, label, sf)
                    shadow_card(img, [x+ww/2-sw/2-28, cy-sh/2-24,
                                      x+ww/2+sw/2+28, cy+sh/2+24],
                                radius=28, fill=accent, lift=0.85)
                    d = ImageDraw.Draw(img,"RGBA")
                    ctext_c(d, x+ww/2, cy, label, sf, INK, record=False)
            else:
                ltext_c(d, x, cy, label, f, rgba((255,255,255),105), record=False)
            x += ww+46; idx += 1
    # audio waveform inside card bottom (caption = voice, visual anchor)
    wy = card[3]-104
    for i in range(28):
        bx = W/2 + (i-13.5)*26
        bh = 22 + 44*abs(math.sin(i*1.7 + t*6)) * (0.45+0.55*clamp(local if False else 1))
        d.rounded_rectangle([bx-6, wy-bh/2, bx+6, wy+bh/2], radius=6,
                            fill=rgba(accent, 190 if i/28 <= (active+1)/max(n if False else len(words),1) else 70))
    # word progress dots below card, on grid
    n = len(words); gap = min(54, 720/max(n,1))
    x0 = W/2-gap*(n-1)/2
    for i in range(n):
        r = 13 if i == active else 8
        d.ellipse([x0+i*gap-r, 1485-r, x0+i*gap+r, 1485+r],
                  fill=accent if i <= active else rgba(mut(p),120))
    if p.get("sub") and spring(t-0.7) > 0:
        sz = fit_size(d, p["sub"], CONTENT_W, 70, "serif")
        ctext_c(d, W/2, 1605, p["sub"], font(sz,"serif"), fg(p))
    footer_line(img, p, t)


ENGINES = {
    "block_reveal": e_block_reveal, "title": e_title, "lower_third": e_lower_third,
    "counter": e_counter, "chart": e_chart, "ring": e_ring, "checklist": e_checklist,
    "google_search": e_google_search, "ai_search": e_ai_search, "india_map": e_india_map,
    "map_route": e_map_route, "subscribe": e_subscribe, "countdown": e_countdown,
    "money": e_money, "confetti": e_confetti, "notification": e_notification,
    "dock": e_dock, "social_proof": e_social_proof, "carousel": e_carousel,
    "news": e_news, "compare": e_compare, "caption": e_caption,
}
PRESETS = {
    "block_reveal": ("block_reveal", {}), "cinematic_title": ("title", {"style":"cinematic"}),
    "neon_title": ("title", {"style":"neon","accent":"#FF2D95","theme":"dark"}),
    "glitch_title": ("title", {"style":"glitch"}), "chapter_title": ("title", {"style":"cinematic","size":150}),
    "person_intro": ("lower_third", {}), "lower_third_red": ("lower_third", {"accent":"#FF3B30"}),
    "lower_third_blue": ("lower_third", {"accent":"#2563EB"}),
    "counter_money": ("counter", {"prefix":"₹","accent":"#16A34A"}),
    "counter_followers": ("counter", {"suffix":"+","accent":"#FF2D95"}),
    "counter_percent": ("counter", {"suffix":"%","format":"{:.0f}"}),
    "bar_chart": ("chart", {"style":"bar"}), "line_graph": ("chart", {"style":"line"}),
    "growth_graph": ("chart", {"style":"line","accent":"#16A34A"}),
    "drop_graph": ("chart", {"style":"line","accent":"#FF3B30"}),
    "funnel": ("chart", {"style":"funnel"}), "percent_ring": ("ring", {}),
    "checklist": ("checklist", {"style":"check"}), "glass_list": ("checklist", {"style":"glass"}),
    "bullet_pills": ("checklist", {"style":"pill"}), "number_cards": ("checklist", {"style":"number"}),
    "google_search": ("google_search", {}), "chatgpt_search": ("ai_search", {}),
    "ai_chat": ("ai_search", {"accent":"#8B5CF6"}),
    "india_state_map": ("india_map", {}), "state_swap": ("india_map", {}),
    "places_swap": ("india_map", {}), "map_image": ("india_map", {}),
    "map_route": ("map_route", {}), "location_pin": ("map_route", {}),
    "subscribe": ("subscribe", {}), "follow_pop": ("subscribe", {"text":"FOLLOW","accent":"#2563EB"}),
    "like_burst": ("subscribe", {"text":"LIKE","accent":"#FF2D55"}),
    "comment_pop": ("subscribe", {"text":"COMMENT","accent":"#8B5CF6"}),
    "countdown": ("countdown", {}), "money_rain": ("money", {}), "money_burst": ("money", {}),
    "confetti": ("confetti", {}), "emoji_pop": ("confetti", {}),
    "notification": ("notification", {}), "chat_bubbles": ("notification", {}),
    "incoming_call": ("notification", {}), "mac_dock": ("dock", {}), "app_icons": ("dock", {}),
    "star_rating": ("social_proof", {"style":"stars"}), "sale_badge": ("social_proof", {"style":"sale"}),
    "coupon_code": ("social_proof", {"style":"coupon"}), "price_drop": ("social_proof", {"style":"sale"}),
    "slide_carousel": ("carousel", {"style":"slide"}), "orbit_carousel": ("carousel", {"style":"orbit"}),
    "list_carousel": ("carousel", {"style":"list"}), "breaking_news": ("news", {}),
    "headline": ("news", {"tag":"NEWS"}), "compare_table": ("compare", {}),
    "caption_red_wipe": ("caption", {"style":"red_wipe","theme":"dark"}),
    "caption_spark": ("caption", {"style":"spark","accent":"#FFC400","theme":"dark"}),
    "caption_creator": ("caption", {"style":"creator_pop","accent":"#FFC400"}),
    "caption_creator_green": ("caption", {"style":"creator_pop","accent":"#22FF88"}),
    "caption_classic": ("caption", {"style":"classic","theme":"dark"}),
}

def render_scene_frame(scene, t):
    name = scene.get("template","block_reveal")
    engine_name, defaults = PRESETS.get(name, (name, {}))
    p = {**defaults, **scene}
    img = background(p, t)
    d = ImageDraw.Draw(img, "RGBA")
    ENGINES[engine_name](img, d, p, t, float(scene.get("duration",2.5)))
    return img

def make_audio(path, boundaries, total):
    sr = 44100; frames = int(total*sr); data = bytearray()
    pops = [int(b*sr) for b in boundaries]
    for i in range(frames):
        v = (0.035*math.sin(2*math.pi*261.6*i/sr) + 0.028*math.sin(2*math.pi*329.6*i/sr)
             + 0.022*math.sin(2*math.pi*392*i/sr))
        for b in pops:
            dt = i-b
            if 0 <= dt < sr*0.14:
                v += 0.42*math.exp(-dt/(sr*0.03))*math.sin(2*math.pi*880*dt/sr)
                v += 0.16*math.exp(-dt/(sr*0.07))*math.sin(2*math.pi*1320*dt/sr)
        s = max(-32767, min(32767, int(v*32767)))
        data += struct.pack("<hh", s, s)
    with wave.open(path,"wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(bytes(data))

def main():
    if len(sys.argv) >= 2 and sys.argv[1] == "--list":
        print(f"{len(ENGINES)} engines, {len(PRESETS)} presets")
        for k,(e,_) in sorted(PRESETS.items()): print(f"  {k:26s} -> {e}")
        return
    cfg_path, out = sys.argv[1], sys.argv[2]
    stills = sys.argv[sys.argv.index("--stills")+1] if "--stills" in sys.argv else None
    cfg = json.load(open(cfg_path)); scenes = cfg["scenes"]
    total = sum(float(s.get("duration",2.5)) for s in scenes)
    if stills:
        os.makedirs(stills, exist_ok=True)
        for i,s in enumerate(scenes):
            dur = float(s.get("duration",2.5))
            render_scene_frame(s, dur*0.74).save(
                os.path.join(stills, f"scene{i:02d}-{s.get('template')}.png"))
        print(f"stills: {len(scenes)} -> {stills}")
        if "--stills-only" in sys.argv: return
    wav = out+".wav"; bounds, acc = [], 0.0
    for s in scenes: bounds.append(acc); acc += float(s.get("duration",2.5))
    make_audio(wav, bounds, total)
    proc = subprocess.Popen(
        ["ffmpeg","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),
         "-i","-","-i",wav,"-c:v","libx264","-preset","medium","-crf","18",
         "-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-shortest",out],
        stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for s in scenes:
        dur = float(s.get("duration",2.5)); n = int(dur*FPS)
        for f in range(n):
            proc.stdin.write(render_scene_frame(s, f/FPS).tobytes())
    proc.stdin.close(); proc.wait(); os.remove(wav)
    print(f"rendered {out}: {total:.1f}s {W}x{H}@{FPS} scenes={len(scenes)} rc={proc.returncode}")

if __name__ == "__main__":
    main()
