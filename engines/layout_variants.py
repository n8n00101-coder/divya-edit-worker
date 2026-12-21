#!/usr/bin/env python3
"""Variety x5: different STYLE + ANGLE + SHAPE, smooth motion, layered
shadows (Ajju-approved Swiss-orbit shadow DNA), corrected casual script,
Alia voice (styles5c/vo). Original code/layout. Alignment: strict grid
MX=72, hero 150-560, stage 600-1400, beat row 1440, captions ~1690,
footer 1830; text fit-checked inside every shape, labels never covered."""
import json, math, os, subprocess, sys
from engines.motion_sites_v2 import *  # noqa
from PIL import Image, ImageDraw, ImageFilter

D = os.path.dirname(os.path.abspath(__file__))
MX = 72
SS = 2
CARDS = [("01", "VIDEO", "IDEA TO READY"), ("02", "EDIT", "EDIT CHESI ISTHUNDHI"),
         ("03", "APP", "APP BUILDER"), ("04", "PHONE", "NEE PHONE CHAALU"),
         ("05", "PRICE", "10,00,000 TOKENS"), ("06", "POST", "ONE TAP POST")]
ROWS = ["01 — VIDEO READY", "02 — EDIT READY", "03 — APP BUILD",
        "04 — NEE PHONE CHAALU", "— 10,00,000 FREE TOKENS", "JULIE READY"]

def mix(a, b, x): return tuple(int(lerp(a[i], b[i], x)) for i in range(3))

def load_timing():
    j = json.load(open(f"{D}/vo/timing.json")); return j["sentences"], j["total"]

def beat_at(beats, t):
    for i, b in enumerate(beats):
        if t < b["end"] + 0.18: return i
    return len(beats) - 1

def active_amt(i, t, beats):
    """Card i active on beat i; beat5 = all gentle. Smooth in/out."""
    amt = 0.0
    for bi, b in enumerate(beats):
        if bi == 5:
            amt = max(amt, 0.14 * eo(seg(t, b["start"], b["start"] + 0.7)))
        elif i == bi:
            a = eo(seg(t, b["start"] - 0.12, b["start"] + 0.5))
            nxt = beats[bi + 1]["start"]
            amt = max(amt, a * (1 - eo(seg(t, nxt - 0.08, nxt + 0.55))))
    return amt

def pop(i, t, beats):
    if i >= 5: return 1.0
    b = beats[i]; x = seg(t, b["start"], b["start"] + 0.6)
    return 1 + 0.08 * math.sin(x * math.pi) * (1 - x * .35) if 0 < x < 1 else 1.0

# ---------------- shapes (silhouette + face) ----------------
SIZES = {"arch": (300, 348), "circle": (264, 264), "para": (348, 204),
         "iso": (316, 300), "blob": (336, 252)}

def shape_mask(shape, w, h):
    m = Image.new("L", (w, h), 0); d = ImageDraw.Draw(m)
    if shape == "arch":
        d.pieslice([0, 0, w, w], 180, 360, fill=255)
        d.rectangle([0, w // 2, w, h], fill=255)
    elif shape == "circle":
        d.ellipse([0, 0, w, h], fill=255)
    elif shape == "para":
        sk = int(h * 0.42)
        d.polygon([(sk, 0), (w, 0), (w - sk, h), (0, h)], fill=255)
    elif shape == "iso":
        # front face only for mask; top/side drawn in face
        d.polygon(iso_pts(w, h)["front"], fill=255)
        d.polygon(iso_pts(w, h)["top"], fill=255)
        d.polygon(iso_pts(w, h)["side"], fill=255)
    elif shape == "blob":
        pts = []
        for k in range(72):
            a = k / 72 * 2 * math.pi
            r = 1 + 0.10 * math.sin(3 * a + 0.6) + 0.05 * math.cos(5 * a)
            pts.append((w / 2 + math.cos(a) * w * 0.46 * r,
                        h / 2 + math.sin(a) * h * 0.44 * r))
        d.polygon(pts, fill=255)
    return m

def iso_pts(w, h):
    dx, dy = int(w * 0.30), int(h * 0.26)      # depth offset
    fx0, fy0 = 0, dy                            # front face top-left
    fx1, fy1 = w - dx, h
    return {"front": [(fx0, fy0), (fx1, fy0), (fx1, fy1), (fx0, fy1)],
            "top": [(fx0, fy0), (fx0 + dx, 0), (w, 0), (fx1, fy0)],
            "side": [(fx1, fy0), (w, 0), (w, h - dy), (fx1, fy1)]}

def make_shadow(shape, accent, dark=False, long=False):
    w, h = SIZES[shape]; pad = 180
    img = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    mask = shape_mask(shape, w, h)
    def layer(offx, offy, blur, col, alpha, grow=0):
        lay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        mm = mask.resize((w + grow * 2, h + grow * 2), Image.BILINEAR) if grow else mask
        solid = Image.new("RGBA", mm.size, col + (alpha,))
        lay.paste(solid, (pad - grow + offx, pad - grow + offy), mm)
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(blur)))
    if long:
        for k in range(5, 0, -1):
            layer(k * 15, k * 19, 9 + k * 9, mix(accent, (0, 0, 0), .55), 15 + k * 6, k * 2)
    layer(0, 30, 46, accent, 82 if dark else 44, 10)                 # accent glow
    layer(0, 34, 44, mix(accent, (10, 10, 14), .72), 50, 6)         # ambient
    layer(0, 20, 24, mix(accent, (8, 8, 12), .82), 76)              # mid
    layer(0, 9, 10, (6, 6, 10), 94)                                 # contact
    return img

def paste_shadow(img, sprite, x, y, s, depth, lift):
    ss = s * (1 + 0.05 * depth + 0.10 * lift)
    sh = sprite.resize((max(2, int(sprite.width * ss)), max(2, int(sprite.height * ss))),
                       Image.BILINEAR)
    a = clamp(0.34 + 0.55 * depth + 0.35 * lift)
    paste_c(img, set_alpha(sh, a), x + 6 * lift, y + (10 + 26 * depth + 30 * lift) * s)

def card_layer(shape, num, label, sub, pal, mode):
    w0, h0 = SIZES[shape]; w, h = w0 * SS, h0 * SS
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    if mode == "active":
        fill, fg, subc, bord = pal["accent"], (255, 255, 255), \
            mix(pal["accent"], (255, 255, 255), .75), pal["accent"]
    elif mode == "back":
        fill, fg, subc, bord = pal["back"], pal["mut"], pal["mut"], pal["line"]
    else:
        fill, fg, subc, bord = pal["card"], pal.get("card_fg", pal["fg"]), pal["mut"], pal["line"]
    mask = shape_mask(shape, w, h)
    if shape == "iso":
        pts = iso_pts(w, h)
        d.polygon(pts["top"], fill=mix(fill, (255, 255, 255), .28) + (255,))
        d.polygon(pts["side"], fill=mix(fill, (0, 0, 0), .20) + (255,))
        d.polygon(pts["front"], fill=fill + (255,))
        # text zone = front face
        zx0, zy0, zx1, zy1 = 0, int(h * 0.26), int(w * 0.70), h
    else:
        solid = Image.new("RGBA", (w, h), fill + (255,))
        img.paste(solid, (0, 0), mask)
        # border: mask edge via offset paste trick
        edge = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        em = mask.filter(ImageFilter.MaxFilter(2 * SS + 1))
        edge.paste(Image.new("RGBA", (w, h), bord + (255,)), (0, 0), em)
        edge.paste(Image.new("RGBA", (w, h), (0, 0, 0, 0)), (0, 0),
                   mask.filter(ImageFilter.MinFilter(2 * SS + 1)))
        base = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        base.alpha_composite(edge); base.alpha_composite(img); img = base
        d = ImageDraw.Draw(img)
        inset = {"arch": .16, "circle": .20, "para": .20, "blob": .18}[shape]
        zx0, zx1 = int(w * inset), int(w * (1 - inset))
        zy0, zy1 = int(h * (0.30 if shape == "arch" else 0.20)), int(h * 0.86)
    cx, zw = (zx0 + zx1) / 2, zx1 - zx0
    # number + square marker, inside safe zone top
    d.text((zx0 + 6 * SS, zy0 + 4 * SS), num, font=F(XB_F, 28 * SS),
           fill=(pal["accent"] if mode == "front" else fg) + (255,))
    sq = 14 * SS
    if mode == "active":
        d.rectangle([zx1 - sq, zy0 + 6 * SS, zx1, zy0 + 6 * SS + sq], fill=(255, 255, 255, 255))
    else:
        d.rectangle([zx1 - sq, zy0 + 6 * SS, zx1, zy0 + 6 * SS + sq],
                    outline=pal["accent"] + (255,), width=3 * SS)
    ly = zy0 + (zy1 - zy0) * 0.46
    if label == "PRICE":
        d.text((cx, ly), "₹10", font=F(RUPEE_F, 56 * SS), fill=fg + (255,), anchor="mm")
    else:
        size = fit_size(label, XB_F, zw - 16 * SS, 42 * SS, tr_ratio=0.03)
        draw_tracked(d, cx, ly, label, F(XB_F, size), fg + (255,), tr=int(size * 0.03))
    ssize = fit_size(sub, BOLD_F, zw - 12 * SS, 19 * SS, tr_ratio=0.10)
    draw_tracked(d, cx, zy1 - 16 * SS, sub, F(BOLD_F, ssize), subc + (255,),
                 tr=int(ssize * 0.10))
    return img

class Variant:
    def __init__(self, key, shape, pal, bg, dark=False, long=False):
        self.key, self.shape, self.pal = key, shape, pal
        self.bg, self.dark = bg, dark
        self.shadow = make_shadow(shape, pal["accent"], dark=dark, long=long)
        self.layers = [(card_layer(shape, *c, pal, "front"),
                        card_layer(shape, *c, pal, "active"),
                        card_layer(shape, *c, pal, "back")) for c in CARDS]
        a, fg, mut = pal["accent"], pal["fg"], pal["mut"]
        self.head = text_layer("JULIE", BLACK_F, 252, fg + (255,), tr=-4)
        self.head_sh = text_layer("JULIE", BLACK_F, 252,
                                  mix(a, (0, 0, 0), .35) + (255,), tr=-4) \
            .filter(ImageFilter.GaussianBlur(9))
        self.tag = text_layer("idea cheppu, video ready.", SERIF_F, 84, a + (255,))
        self.end = text_layer("ippude start cheyu — Julie ready.", SERIF_F, 58, fg + (255,))
        self.top = text_layer("JULIE — AI VIDEO + APP", XB_F, 30, fg + (255,), tr=6)
        self.foot = text_layer("IDEA · EDIT · APP · POST", XB_F, 28, mut + (255,), tr=5)
        self.foot_r = text_layer("₹10", RUPEE_F, 34, a + (255,))
        self.counters = [text_layer(f"0{i+1} / 06", XB_F, 30, a + (255,), tr=4)
                         for i in range(6)]
        self.rows = [text_layer(s, XB_F, 33, fg + (255,), tr=4) for s in ROWS]
        self.row_price = text_layer("₹10", RUPEE_F, 40, a + (255,))

    def chrome(self, img, t, beats, drift):
        pal, a = self.pal, self.pal["accent"]; bi = beat_at(beats, t)
        dx, dy = drift
        p = eo(seg(t, 0.05, 0.55))
        if p > 0:
            paste_c(img, set_alpha(self.top, p), MX + self.top.width / 2 - 30, 92)
            c = self.counters[min(bi, 5)]
            paste_c(img, set_alpha(c, p), W - MX - c.width / 2 + 30, 92)
            d = ImageDraw.Draw(img)
            d.line([MX, 132, MX + (W - 2 * MX) * p, 132], fill=pal["fg"] + (255,), width=3)
        lift = 0.5 + 0.5 * math.sin(t * 1.6)
        hx, hy = MX + self.head.width / 2 - 30 + dx * .4, 308 + dy * .4
        paste_reveal(img, set_alpha(self.head_sh, .30), hx + 4, hy + 15 + 5 * lift,
                     seg(t, 0.12, 0.85), slide=60, blur=4)
        paste_reveal(img, self.head, hx, hy, seg(t, 0.12, 0.85), slide=60, blur=6)
        psq = spring(seg(t, 0.55, 1.1))
        if psq > 0:
            sx, s = MX + self.head.width - 62 + dx * .4, 34 * psq
            d = ImageDraw.Draw(img)
            d.rectangle([sx + 5, 392 - s + 8 + dy * .4, sx + s + 5, 400 + dy * .4],
                        fill=mix(a, (0, 0, 0), .4) + (110,))
            d.rectangle([sx, 392 - s + dy * .4, sx + s, 392 + dy * .4], fill=a + (255,))
        paste_reveal(img, self.tag, MX + self.tag.width / 2 - 30 + dx * .5, 492 + dy * .5,
                     seg(t, 0.45, 1.15), slide=40, blur=5)
        p2 = eo(seg(t, 0.8, 1.4))
        if p2 > 0:
            d = ImageDraw.Draw(img)
            d.line([MX, 560, MX + (W - 2 * MX) * p2, 560], fill=pal["line"] + (255,), width=2)
        return bi

    def footer(self, img, t, beats, bi):
        pal, a = self.pal, self.pal["accent"]
        p = eo(seg(t, 1.0, 1.6))
        if p > 0:
            d = ImageDraw.Draw(img)
            d.line([MX, 1432, MX + (W - 2 * MX) * p, 1432], fill=pal["line"] + (255,), width=2)
            row = self.rows[min(bi, 5)]; b = beats[min(bi, len(beats) - 1)]
            fade = eo(seg(t, b["start"] + 0.05, b["start"] + 0.5)) * p
            x = MX - 30
            if bi == 4:
                paste_c(img, set_alpha(self.row_price, fade),
                        x + self.row_price.width / 2, 1474)
                x += self.row_price.width - 34
            paste_c(img, set_alpha(row, fade), x + row.width / 2, 1474)
            d = ImageDraw.Draw(img)
            for k in range(6):
                sx = W - MX - (6 - k) * 34
                if k <= bi:
                    d.rectangle([sx + 3, 1466, sx + 25, 1488],
                                fill=mix(a, (0, 0, 0), .45) + (100,))
                    d.rectangle([sx, 1462, sx + 22, 1484], fill=a + (255,))
                else:
                    d.rectangle([sx, 1462, sx + 22, 1484],
                                outline=pal["line"] + (255,), width=2)
        b5 = beats[5]
        pe = seg(t, b5["start"] + 0.35, b5["start"] + 1.15)
        if pe > 0:
            paste_reveal(img, self.end, W / 2, 1552, pe, slide=36, blur=5)
        pf = eo(seg(t, 0.9, 1.5))
        if pf > 0:
            d = ImageDraw.Draw(img)
            d.line([MX, 1808, MX + (W - 2 * MX) * pf, 1808],
                    fill=pal["line"] + (255,), width=2)
            paste_c(img, set_alpha(self.foot, pf), MX + self.foot.width / 2 - 30, 1852)
            paste_c(img, set_alpha(self.foot_r, pf),
                    W - MX - self.foot_r.width / 2 + 30, 1852)

    def draw_card(self, img, i, x, y, s, depth, amt, enter=1.0, rot=0, alpha=1.0):
        if enter <= 0: return
        paste_shadow(img, self.shadow, x, y, s * enter, depth, amt)
        front, active, back = self.layers[i]
        w0, h0 = SIZES[self.shape]
        base = back if depth < 0.38 else front
        lay = base.resize((max(2, int(w0 * s * enter)), max(2, int(h0 * s * enter))),
                          Image.BILINEAR)
        if amt > 0.01:
            lay.alpha_composite(set_alpha(active.resize(lay.size, Image.BILINEAR), amt))
        if depth < 0.30: lay = lay.filter(ImageFilter.GaussianBlur(2.2))
        elif depth < 0.45: lay = lay.filter(ImageFilter.GaussianBlur(1.0))
        if rot: lay = lay.rotate(rot, expand=True, resample=Image.BILINEAR)
        paste_c(img, set_alpha(lay, alpha * lerp(0.86, 1.0, depth) * clamp(enter * 1.6)),
                x, y)

    # ----- layouts: each returns via draw_card; drift = camera drift -----
    def lay_arch(self, img, t, beats, drift):
        dx, dy = drift
        cols, rows = [232, 540, 848], [838, 1222]
        items = []
        for i in range(6):
            c, r = i % 3, i // 3
            amt = active_amt(i, t, beats)
            bob = 9 * math.sin(t * 1.15 + i * 1.05)
            items.append((amt, i, cols[c] + dx, rows[r] + dy + bob - 26 * amt))
        for amt, i, x, y in sorted(items, key=lambda z: z[0]):
            enter = spring(seg(t, 0.3 + i * 0.09, 1.15 + i * 0.09))
            s = 0.92 * pop(i, t, beats) * (1 + .08 * amt)
            self.draw_card(img, i, x, y, s, 0.55 + .45 * amt, amt, enter=enter)

    def lay_circle(self, img, t, beats, drift):
        dx, dy = drift; pal, a = self.pal, self.pal["accent"]
        CX, CY, RX, RY = W / 2 + dx, 1008 + dy, 356, 296
        N = 6; step = 2 * math.pi / N; front = math.pi / 2
        # phase: active card i to front on beat i, smooth eio between keys
        keys = [(0.0, front - 0.9)]
        for i, b in enumerate(beats[:5]):
            keys.append((b["start"] + b["dur"] * 0.55, front - i * step))
        keys.append((beats[5]["start"] + 0.8, front - 5 * step))
        keys.append((beats[5]["end"] + 2, front - 5 * step - 0.12))
        phase = keys[-1][1]
        for (t0, p0), (t1, p1) in zip(keys, keys[1:]):
            if t <= t1: phase = lerp(p0, p1, eio(seg(t, t0, t1))); break
        p = eo(seg(t, 0.35, 1.2))
        if p > 0:
            g = Image.new("RGBA", (W, H), (0, 0, 0, 0)); gd = ImageDraw.Draw(g)
            gd.ellipse([CX - RX, CY - RY, CX + RX, CY + RY],
                       outline=pal["line"] + (255,), width=2)
            gd.ellipse([CX - RX * .62, CY - RY * .62, CX + RX * .62, CY + RY * .62],
                       outline=pal["line"] + (90,), width=1)
            img.alpha_composite(set_alpha(g, p))
        items = []
        for i in range(N):
            ang = phase + i * step
            depth = 0.5 + 0.5 * math.sin(ang)
            items.append((depth, CX + RX * math.cos(ang), CY + RY * math.sin(ang), i))
        for depth, x, y, i in sorted([z for z in items if z[0] <= .5],
                                     key=lambda z: z[0]):
            self._orbit_card(img, t, beats, depth, x, y, i)
        pe = spring(seg(t, 0.5, 1.25))
        if pe > 0:
            pulse = 1 + 0.018 * math.sin(t * 2.2); r = 96 * pe * pulse
            for off, blur, al, col in ((34, 40, 70, mix(a, (0, 0, 0), .6)),
                                       (20, 24, 90, (5, 5, 8)), (9, 10, 110, (5, 5, 8))):
                lay = Image.new("RGBA", (420, 420), (0, 0, 0, 0)); ld = ImageDraw.Draw(lay)
                ld.ellipse([210 - r, 210 - r, 210 + r, 210 + r], fill=col + (al,))
                paste_c(img, lay.filter(ImageFilter.GaussianBlur(blur)), CX, CY + off)
            d = ImageDraw.Draw(img)
            d.ellipse([CX - r - 14, CY - r - 14, CX + r + 14, CY + r + 14],
                      outline=pal["line"] + (255,), width=2)
            d.ellipse([CX - r, CY - r, CX + r, CY + r], fill=pal["emblem"] + (255,))
            d.text((CX - 4, CY + 6), "J", font=F(SERIF_F, int(126 * pe * pulse)),
                   fill=pal["emblem_fg"] + (255,), anchor="mm")
            sq = 24 * pe
            d.rectangle([CX + r * .62 + 4, CY - r * .88 + 6, CX + r * .62 + sq + 4,
                         CY - r * .88 + sq + 6], fill=mix(a, (0, 0, 0), .4) + (110,))
            d.rectangle([CX + r * .62, CY - r * .88, CX + r * .62 + sq,
                         CY - r * .88 + sq], fill=a + (255,))
        for depth, x, y, i in sorted([z for z in items if z[0] > .5],
                                     key=lambda z: z[0]):
            self._orbit_card(img, t, beats, depth, x, y, i)

    def _orbit_card(self, img, t, beats, depth, x, y, i):
        enter = spring(seg(t, 0.30 + i * 0.07, 1.05 + i * 0.07))
        amt = active_amt(i, t, beats)
        s = lerp(0.52, 1.02, depth ** 0.85) * pop(i, t, beats) * (1 + .04 * amt)
        self.draw_card(img, i, x, y - 14 * amt, s, depth, amt, enter=enter)

    def lay_diag(self, img, t, beats, drift):
        dx, dy = drift
        d = ImageDraw.Draw(img)
        # diagonal guide bands (whole composition on diagonal axis)
        for k in range(-2, 4):
            off = k * 300 + 40 * math.sin(t * 0.5)
            d.line([-80, 700 + off, W + 80, 700 + off - 420],
                   fill=self.pal["line"] + (70,), width=2)
        items = []
        for i in range(6):
            # two diagonal rows of 3, sliding smoothly along axis
            r, c = i // 3, i % 3
            slide = 26 * math.sin(t * 0.65 + r * 2.1)
            x = 238 + c * 302 + (r * 70) + slide + dx
            y = 850 + r * 395 - c * 58 + dy
            amt = active_amt(i, t, beats)
            # lift perpendicular to diagonal
            items.append((amt, i, x + 14 * amt, y - 30 * amt))
        for amt, i, x, y in sorted(items, key=lambda z: z[0]):
            enter = spring(seg(t, 0.3 + i * 0.09, 1.15 + i * 0.09))
            s = 0.96 * pop(i, t, beats) * (1 + .07 * amt)
            self.draw_card(img, i, x, y, s, 0.55 + .45 * amt, amt, enter=enter)

    def lay_iso(self, img, t, beats, drift):
        dx, dy = drift
        cols, rows = [250, 540, 830], [856, 1196]
        # iso floor grid lines
        d = ImageDraw.Draw(img)
        for k in range(7):
            y0 = 660 + k * 118
            d.line([MX, y0, W - MX, y0 - 150], fill=self.pal["line"] + (60,), width=1)
            d.line([MX, y0 - 150, W - MX, y0], fill=self.pal["line"] + (40,), width=1)
        items = []
        for i in range(6):
            c, r = i % 3, i // 3
            amt = active_amt(i, t, beats)
            bob = 7 * math.sin(t * 1.05 + i * 0.9)
            items.append((r, amt, i, cols[c] + dx + (r * 26 - 13),
                          rows[r] + dy + bob - 34 * amt))
        for r, amt, i, x, y in sorted(items, key=lambda z: (z[0], z[1])):
            enter = spring(seg(t, 0.3 + i * 0.09, 1.15 + i * 0.09))
            s = 0.84 * pop(i, t, beats) * (1 + .07 * amt)
            self.draw_card(img, i, x, y, s, 0.55 + .45 * amt, amt, enter=enter)

    def lay_blob(self, img, t, beats, drift):
        dx, dy = drift; pal = self.pal
        # wavy divider under hero + above footer
        for base_y, amp in ((600, 16), (1406, 14)):
            pts = [(x, base_y + amp * math.sin(x / 130 + t * 1.4))
                   for x in range(MX, W - MX + 1, 12)]
            d = ImageDraw.Draw(img)
            d.line(pts, fill=pal["accent"] + (150,), width=4, joint="curve")
        pos = [(286, 800), (772, 768), (300, 1052), (786, 1020),
               (292, 1296), (780, 1268)]
        items = []
        for i, (x, y) in enumerate(pos):
            amt = active_amt(i, t, beats)
            breathe = 1 + 0.022 * math.sin(t * 1.7 + i * 1.3)
            bob = 11 * math.sin(t * 1.2 + i * 1.1)
            items.append((amt, i, x + dx, y + dy + bob - 24 * amt, breathe))
        for amt, i, x, y, breathe in sorted(items, key=lambda z: z[0]):
            enter = spring(seg(t, 0.3 + i * 0.09, 1.15 + i * 0.09))
            s = 0.94 * breathe * pop(i, t, beats) * (1 + .08 * amt)
            rot = 3.5 * math.sin(t * 0.9 + i * 1.4)
            self.draw_card(img, i, x, y, s, 0.55 + .45 * amt, amt,
                           enter=enter, rot=rot)

    def scene(self, t, beats, total):
        img = self.bg.copy()
        drift = (9 * math.sin(t * 0.45), 7 * math.sin(t * 0.6 + 1.2))
        bi = self.chrome(img, t, beats, drift)
        {"arch": self.lay_arch, "circle": self.lay_circle, "para": self.lay_diag,
         "iso": self.lay_iso, "blob": self.lay_blob}[self.shape](img, t, beats, drift)
        self.footer(img, t, beats, bi)
        return img

RED = (227, 6, 19)
VARIANTS = [
    Variant("var1-arch-red", "arch",
            dict(accent=RED, fg=INK, mut=(122, 122, 126), line=(198, 198, 196),
                 card=(255, 255, 255), back=(240, 240, 238),
                 emblem=INK, emblem_fg=(247, 247, 245)),
            make_bg((248, 248, 246), (231, 231, 229))),
    Variant("var2-circle-dark", "circle",
            dict(accent=RED, fg=(245, 242, 235), mut=(158, 156, 150), line=(74, 74, 80),
                 card=(246, 243, 236), card_fg=(18, 18, 20), back=(52, 52, 58),
                 emblem=(246, 243, 236), emblem_fg=INK),
            make_bg((24, 24, 28), (11, 11, 14), glow=RED, glow_xy=(.5, .62), glow_a=20),
            dark=True),
    Variant("var3-diagonal-blue", "para",
            dict(accent=(24, 78, 216), fg=INK, mut=(116, 122, 134), line=(196, 204, 218),
                 card=(255, 255, 255), back=(238, 242, 250),
                 emblem=INK, emblem_fg=(247, 247, 245)),
            make_bg((247, 249, 252), (230, 236, 246)), long=True),
    Variant("var4-iso-teal", "iso",
            dict(accent=(0, 138, 126), fg=(16, 34, 32), mut=(112, 134, 130),
                 line=(190, 214, 208), card=(255, 255, 255), back=(234, 244, 241),
                 emblem=(16, 34, 32), emblem_fg=(247, 247, 245)),
            make_bg((244, 250, 248), (226, 240, 236)), long=True),
    Variant("var5-blob-terracotta", "blob",
            dict(accent=(196, 84, 44), fg=(43, 32, 26), mut=(150, 128, 112),
                 line=(222, 204, 188), card=(255, 251, 244), back=(246, 236, 224),
                 emblem=(43, 32, 26), emblem_fg=(255, 251, 244)),
            make_bg((250, 243, 232), (240, 226, 206))),
]
ROOTS = [261.6, 220.0, 293.7, 246.9, 196.0]

# ---------------- captions / render / stills ----------------
def draw_captions(img, t, beats, dark_bg=True, accent=ACCENT):
    """Max 4 words on screen, small, low empty zone, chunk rises in."""
    cur = None
    for b in beats:
        if b["start"] - 0.05 <= t <= b["end"] + 0.12: cur = b; break
    if not cur: return img
    words = cur["caption"].split()
    weights = [len(w) + 2 for w in words]; tot = sum(weights)
    frac = clamp((t - cur["start"]) / max(0.01, cur["dur"]))
    acc = 0; active = len(words) - 1
    for i, wgt in enumerate(weights):
        acc += wgt / tot
        if frac <= acc: active = i; break
    chunks = [words[i:i + 4] for i in range(0, len(words), 4)]
    ci = min(active // 4, len(chunks) - 1)
    chunk = chunks[ci]; base = ci * 4
    # chunk start time (proportional) for rise animation
    cfrac = sum(weights[:base]) / tot
    cstart = cur["start"] + cfrac * cur["dur"]
    rise = eo(seg(t, cstart, cstart + 0.22))
    font = F(BOLD_F, 40); d0 = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    text = " ".join(chunk)
    bw = d0.textlength(text, font=font) + 56; bh = 84
    x0, y0 = (W - bw) / 2, 1690 - bh / 2 + (1 - rise) * 26
    pill = Image.new("RGBA", (int(bw) + 8, int(bh) + 8), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pill)
    pd.rounded_rectangle([4, 4, bw + 4, bh + 4], radius=32,
                         fill=(10, 10, 12, 205) if dark_bg else (250, 248, 243, 225))
    img.alpha_composite(set_alpha(pill, rise), (int(x0) - 4, int(y0) - 4))
    d = ImageDraw.Draw(img)
    lw = d0.textlength(text, font=font)
    x = (W - lw) / 2; y = y0 + bh / 2
    for j, w in enumerate(chunk):
        col = accent + (255,) if base + j == active else \
            ((245, 243, 238, 255) if dark_bg else (22, 22, 24, 255))
        d.text((x, y), w, font=font, fill=col, anchor="lm")
        x += d0.textlength(w + " ", font=font)
    return img

def render(v, root):
    beats, total = load_timing()
    out = os.path.join(D, v.key + ".mp4")
    events = [(b["start"], "whoosh") for b in beats] + [(beats[-1]["start"] + 0.4, "ding")]
    mus = out + ".music.wav"; music(mus, total, root, events)
    fc = ("[1:a]volume=0.55[m];[m][2:a]sidechaincompress=threshold=0.02:ratio=8:"
          "attack=5:release=250[duck];[2:a]volume=1.0[v];"
          "[duck][v]amix=inputs=2:normalize=0,alimiter=limit=0.95[a]")
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", mus,
           "-i", f"{D}/vo/alia_voice.wav", "-filter_complex", fc,
           "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p",
           "-crf", "17", "-preset", "medium", "-c:a", "aac", "-b:a", "192k",
           "-t", f"{total:.3f}", out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    n = int(total * FPS)
    for i in range(n):
        t = i / FPS
        img = v.scene(t, beats, total)
        img = draw_captions(img, t, beats, dark_bg=not v.dark, accent=v.pal["accent"])
        p.stdin.write(finish(img, t).convert("RGB").tobytes())
        if i % 120 == 0: print(out, i, "/", n, flush=True)
    p.stdin.close(); p.wait(); os.remove(mus)
    print(out, "rc", p.returncode, "total", total, flush=True)

def stills(v):
    beats, total = load_timing()
    times = [b["start"] + b["dur"] * 0.55 for b in beats] + [total - 0.45]
    tiles = []
    for t in times:
        img = v.scene(t, beats, total)
        img = draw_captions(img, t, beats, dark_bg=not v.dark, accent=v.pal["accent"])
        tiles.append(finish(img, t).convert("RGB").resize((360, 640)))
    sheet = Image.new("RGB", (360 * 4, 640 * 2), (0, 0, 0))
    for i, tl in enumerate(tiles[:8]):
        sheet.paste(tl, ((i % 4) * 360, (i // 4) * 640))
    sheet.save(os.path.join(D, v.key + "-contact.jpg"), quality=88)
    print(v.key, "contact", [round(t, 2) for t in times])

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "stills"
    idx = int(sys.argv[2]) if len(sys.argv) > 2 else None
    for k, v in enumerate(VARIANTS):
        if idx is not None and k != idx: continue
        if mode == "render": render(v, ROOTS[k])
        else: stills(v)
