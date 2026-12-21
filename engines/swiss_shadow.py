#!/usr/bin/env python3
"""Swiss-orbit SHADOW family x5. Ajju approved Style5 Dec20: shadows good.
Hero feature = soft LAYERED shadows (accent glow + ambient + mid + contact),
shadow offset/alpha/scale swell with card depth + beat lift.
Labels/headline never covered: orbit radius up, cards separated, active
overlay only where layout would overlap. Same Alia voice/captions via
styles5/common.py. Original code/layout."""
import math, os, sys
from engines.styles5_common import *  # noqa
from PIL import Image, ImageDraw, ImageFilter

MX = 72
CW, CH, SS = 252, 176, 2

def mix(a, b, x): return tuple(int(lerp(a[i], b[i], x)) for i in range(3))

# ---------- layered shadow sprite (the hero) ----------
def make_shadow(accent, dark=False, long=False):
    pad = 170
    img = Image.new("RGBA", (CW + pad * 2, CH + pad * 2), (0, 0, 0, 0))
    def layer(offx, offy, blur, col, alpha, grow=0):
        lay = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        d.rounded_rectangle([pad - grow + offx, pad - grow + offy,
                             pad + CW + grow + offx, pad + CH + grow + offy],
                            radius=20 + grow, fill=col + (alpha,))
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(blur)))
    if long:  # diagonal long soft shadow, 5 stacked offsets
        for k in range(5, 0, -1):
            layer(k * 16, k * 20, 10 + k * 9, mix(accent, (0, 0, 0), .55),
                  16 + k * 6, grow=k * 2)
    # accent-tinted glow (visible on dark too)
    layer(0, 30, 46, accent, 80 if dark else 44, grow=10)
    # ambient: big, soft, light
    layer(0, 34, 44, mix(accent, (10, 10, 14), .72), 50, grow=6)
    # mid
    layer(0, 20, 24, mix(accent, (8, 8, 12), .82), 76)
    # contact: tight, darkest
    layer(0, 9, 10, (6, 6, 10), 94)
    return img

def paste_shadow(img, sprite, x, y, s, depth, lift, rot=0):
    """Shadow grows, drops and deepens with depth + lift."""
    ss = s * (1 + 0.05 * depth + 0.10 * lift)
    sh = sprite.resize((max(2, int(sprite.width * ss)),
                        max(2, int(sprite.height * ss))), Image.BILINEAR)
    if rot: sh = sh.rotate(rot, expand=True, resample=Image.BILINEAR)
    a = clamp(0.34 + 0.55 * depth + 0.35 * lift)
    paste_c(img, set_alpha(sh, a), x + 6 * lift, y + (10 + 26 * depth + 30 * lift) * s)

# ---------- cards ----------
def card_layer(num, label, sub, pal, mode):
    w, h = CW * SS, CH * SS
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    if mode == "active":
        fill, fg, subc, rule, bord = pal["accent"], (255, 255, 255), \
            mix(pal["accent"], (255, 255, 255), .72), (255, 255, 255), pal["accent"]
    elif mode == "back":
        fill, fg, subc, rule, bord = pal["back"], pal["mut"], pal["mut"], pal["line"], pal["line"]
    else:
        fill, fg, subc, rule, bord = pal["card"], pal["fg"], pal["mut"], pal["line"], pal["line"]
    d.rounded_rectangle([3 * SS, 3 * SS, w - 3 * SS, h - 3 * SS], radius=20 * SS,
                        fill=fill + (255,), outline=bord + (255,), width=2 * SS)
    pad = 26 * SS
    d.text((pad, 24 * SS), num, font=F(XB_F, 30 * SS),
           fill=(pal["accent"] if mode == "front" else fg) + (255,))
    sq = 15 * SS
    if mode == "active":
        d.rectangle([w - pad - sq, 25 * SS, w - pad, 25 * SS + sq], fill=(255, 255, 255, 255))
    else:
        d.rectangle([w - pad - sq, 25 * SS, w - pad, 25 * SS + sq],
                    outline=pal["accent"] + (255,), width=3 * SS)
    d.line([pad, 68 * SS, w - pad, 68 * SS], fill=rule + (255,), width=2 * SS)
    if label == "PRICE":
        d.text((w / 2, 104 * SS), "₹10", font=F(RUPEE_F, 58 * SS),
               fill=fg + (255,), anchor="mm")
    else:
        size = fit_size(label, XB_F, (CW - 44) * SS, 44 * SS, tr_ratio=0.03)
        draw_tracked(d, w / 2, 104 * SS, label, F(XB_F, size), fg + (255,),
                     tr=int(size * 0.03))
    ssize = fit_size(sub, BOLD_F, (CW - 40) * SS, 20 * SS, tr_ratio=0.13)
    draw_tracked(d, w / 2, h - 30 * SS, sub, F(BOLD_F, ssize), subc + (255,),
                 tr=int(ssize * 0.13))
    return img

CARDS7 = [("01", "VIDEO", "IDEA TO READY"), ("02", "EDIT", "AUTO EDITING"),
          ("03", "APP", "APP BUILDER"), ("04", "PHONE", "PHONE CHAALU"),
          ("05", "PRICE", "10,00,000 TOKENS"), ("06", "VOICE", "TELUGU VOICE"),
          ("07", "POST", "ONE TAP POST")]
CARDS6 = CARDS7[:5] + [("06", "POST", "ONE TAP POST")]
CARDS5 = [("01", "VIDEO", "IDEA TO READY"), ("02", "EDIT", "EDIT + BUILD"),
          ("03", "PHONE", "PHONE CHAALU"), ("04", "PRICE", "10,00,000 TOKENS"),
          ("05", "POST", "ONE TAP POST")]
ACTIVE7 = [{0}, {1, 2}, {3}, {4}, set(range(7))]
ACTIVE6 = [{0}, {1, 2}, {3}, {4}, set(range(6))]
ACTIVE5 = [{0}, {1}, {2}, {3}, set(range(5))]

def active_amt(i, t, beats, active):
    amt = 0.0
    for bi, b in enumerate(beats):
        if i not in active[min(bi, 4)]: continue
        if bi == 4:
            amt = max(amt, 0.12 * eo(seg(t, b["start"], b["start"] + 0.7)))
        else:
            a = eo(seg(t, b["start"] - 0.15, b["start"] + 0.45))
            nxt = beats[bi + 1]["start"] if bi + 1 < len(beats) else b["end"] + 1
            amt = max(amt, a * (1 - eo(seg(t, nxt - 0.1, nxt + 0.5))))
    return amt

def pop(i, t, beats, active):
    s = 1.0
    for bi, b in enumerate(beats[:4]):
        if i in active[bi]:
            x = seg(t, b["start"], b["start"] + 0.55)
            if 0 < x < 1: s = max(s, 1 + 0.09 * math.sin(x * math.pi) * (1 - x * .4))
    return s

class Variant:
    def __init__(self, key, layout, pal, cards, active, bg, dark=False, long=False):
        self.key, self.layout, self.pal, self.cards, self.active = key, layout, pal, cards, active
        self.bg, self.dark = bg, dark
        self.shadow = make_shadow(pal["accent"], dark=dark, long=long)
        self.layers = [(card_layer(*c, pal, "front"), card_layer(*c, pal, "active"),
                        card_layer(*c, pal, "back")) for c in cards]
        a = pal["accent"]; fg = pal["fg"]; mut = pal["mut"]
        self.head = text_layer("JULIE", BLACK_F, 252, fg + (255,), tr=-4)
        self.head_sh = text_layer("JULIE", BLACK_F, 252,
                                  mix(a, (0, 0, 0), .35) + (255,), tr=-4) \
            .filter(ImageFilter.GaussianBlur(9))
        self.tag = text_layer("idea cheppu, video ready.", SERIF_F, 84, a + (255,))
        self.end = text_layer("ippude modalupettandi — mee kosam ready.", SERIF_F, 54, fg + (255,))
        self.top = text_layer("JULIE — AI VIDEO + APP", XB_F, 30, fg + (255,), tr=6)
        self.foot = text_layer("IDEA · EDIT · APP · POST", XB_F, 28, mut + (255,), tr=5)
        self.foot_r = text_layer("₹10", RUPEE_F, 34, a + (255,))
        self.counters = [text_layer(f"0{i+1} / 05", XB_F, 30, a + (255,), tr=4) for i in range(5)]
        self.rows = [text_layer(s, XB_F, 33, fg + (255,), tr=4) for s in (
            "01 — VIDEO READY", "02 — EDIT + APP BUILD", "03 — MEE PHONE CHAALU",
            "— 10,00,000 FREE TOKENS", "ANNI OKKA APP LO")]
        self.row_price = text_layer("₹10", RUPEE_F, 40, a + (255,))

    # ----- shared chrome -----
    def chrome(self, img, t, beats):
        pal, a = self.pal, self.pal["accent"]; bi = beat_at(beats, t)
        d = ImageDraw.Draw(img)
        p = eo(seg(t, 0.05, 0.55))
        if p > 0:
            paste_c(img, set_alpha(self.top, p), MX + self.top.width / 2 - 30, 92)
            c = self.counters[min(bi, 4)]
            paste_c(img, set_alpha(c, p), W - MX - c.width / 2 + 30, 92)
            d = ImageDraw.Draw(img)
            d.line([MX, 132, MX + (W - 2 * MX) * p, 132], fill=pal["fg"] + (255,), width=3)
        # headline with soft layered type shadow (offset grows on beat)
        lift = 0.5 + 0.5 * math.sin(t * 1.6)
        hx, hy = MX + self.head.width / 2 - 30, 308
        paste_reveal(img, set_alpha(self.head_sh, .30), hx + 4, hy + 15 + 5 * lift,
                     seg(t, 0.12, 0.85), slide=60, blur=4)
        paste_reveal(img, self.head, hx, hy, seg(t, 0.12, 0.85), slide=60, blur=6)
        psq = spring(seg(t, 0.55, 1.1))
        if psq > 0:
            sx, s = MX + self.head.width - 62, 34 * psq
            d = ImageDraw.Draw(img)
            d.rectangle([sx + 5, 392 - s + 8, sx + s + 5, 400],
                        fill=mix(a, (0, 0, 0), .4) + (110,))
            d.rectangle([sx, 392 - s, sx + s, 392], fill=a + (255,))
        paste_reveal(img, self.tag, MX + self.tag.width / 2 - 30, 492,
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
            row = self.rows[min(bi, 4)]; b = beats[min(bi, len(beats) - 1)]
            fade = eo(seg(t, b["start"] + 0.05, b["start"] + 0.5)) * p
            x = MX - 30
            if bi == 3:
                paste_c(img, set_alpha(self.row_price, fade), x + self.row_price.width / 2, 1474)
                x += self.row_price.width - 34
            paste_c(img, set_alpha(row, fade), x + row.width / 2, 1474)
            d = ImageDraw.Draw(img)
            for k in range(5):
                sx = W - MX - (5 - k) * 34
                if k <= bi: d.rectangle([sx + 3, 1466, sx + 25, 1488], fill=mix(a, (0,0,0), .45) + (100,))
                if k <= bi: d.rectangle([sx, 1462, sx + 22, 1484], fill=a + (255,))
                else: d.rectangle([sx, 1462, sx + 22, 1484], outline=pal["line"] + (255,), width=2)
        b4 = beats[4] if len(beats) > 4 else beats[-1]
        pe = seg(t, b4["start"] + 0.35, b4["start"] + 1.15)
        if pe > 0: paste_reveal(img, self.end, W / 2, 1552, pe, slide=36, blur=5)
        pf = eo(seg(t, 0.9, 1.5))
        if pf > 0:
            d = ImageDraw.Draw(img)
            d.line([MX, 1808, MX + (W - 2 * MX) * pf, 1808], fill=pal["line"] + (255,), width=2)
            paste_c(img, set_alpha(self.foot, pf), MX + self.foot.width / 2 - 30, 1852)
            paste_c(img, set_alpha(self.foot_r, pf), W - MX - self.foot_r.width / 2 + 30, 1852)

    def draw_card(self, img, i, x, y, s, depth, amt, enter=1.0, rot=0, alpha=1.0):
        if enter <= 0: return
        lift = amt
        paste_shadow(img, self.shadow, x, y, s * enter, depth, lift, rot=rot)
        front, active, back = self.layers[i]
        base = back if depth < 0.38 else front
        lay = base.resize((max(2, int(CW * s * enter)), max(2, int(CH * s * enter))),
                          Image.BILINEAR)
        if amt > 0.01:
            lay.alpha_composite(set_alpha(active.resize(lay.size, Image.BILINEAR), amt))
        if depth < 0.30: lay = lay.filter(ImageFilter.GaussianBlur(2.2))
        elif depth < 0.45: lay = lay.filter(ImageFilter.GaussianBlur(1.0))
        if rot: lay = lay.rotate(rot, expand=True, resample=Image.BILINEAR)
        paste_c(img, set_alpha(lay, alpha * lerp(0.86, 1.0, depth) * clamp(enter * 1.6)), x, y)

    # ----- layouts -----
    def layout_orbit(self, img, t, beats, reverse=False):
        pal, a = self.pal, self.pal["accent"]; N = len(self.cards)
        CX, CY, RX, RY = W / 2, 1015, 362, 272
        step = 2 * math.pi / N; front = math.pi / 2
        sgn = 1 if reverse else -1
        targets = [front + sgn * k * step for k in (0, 1.5, 3, 4, 4.45)]
        if reverse:  # mirror card order so active still lands front
            targets = [front - sgn * k * step for k in (0, 1.5, 3, 4, 4.45)]
        keys = [(0.0, targets[0] - sgn * 0.85)]
        for i, b in enumerate(beats):
            keys.append((b["start"] + b["dur"] * 0.55, targets[min(i, 4)]))
        keys.append((beats[-1]["end"] + 2, targets[4] + sgn * 0.05))
        phase = keys[-1][1]
        for (t0, p0), (t1, p1) in zip(keys, keys[1:]):
            if t <= t1: phase = lerp(p0, p1, eio(seg(t, t0, t1))); break
        # guide ellipse + ticks
        p = eo(seg(t, 0.35, 1.2))
        if p > 0:
            g = Image.new("RGBA", (W, H), (0, 0, 0, 0)); gd = ImageDraw.Draw(g)
            gd.ellipse([CX - RX, CY - RY, CX + RX, CY + RY], outline=pal["line"] + (255,), width=2)
            gd.line([MX, CY, W - MX, CY], fill=pal["line"] + (100,), width=1)
            img.alpha_composite(set_alpha(g, p))
        items = []
        for i in range(N):
            ang = phase + (sgn * i * step if reverse else i * step)
            depth = 0.5 + 0.5 * math.sin(ang)
            items.append((depth, CX + RX * math.cos(ang), CY + RY * math.sin(ang), i))
        for depth, x, y, i in sorted([z for z in items if z[0] <= .5], key=lambda z: z[0]):
            self._orbit_card(img, t, beats, depth, x, y, i)
        # emblem with layered shadow
        pe = spring(seg(t, 0.5, 1.25))
        if pe > 0:
            pulse = 1 + 0.018 * math.sin(t * 2.2); r = 100 * pe * pulse
            for off, blur, al, col in ((34, 40, 70, mix(a, (0,0,0), .6)),
                                       (20, 24, 90, (5, 5, 8)), (9, 10, 110, (5, 5, 8))):
                lay = Image.new("RGBA", (420, 420), (0, 0, 0, 0)); ld = ImageDraw.Draw(lay)
                ld.ellipse([210 - r, 210 - r, 210 + r, 210 + r], fill=col + (al,))
                paste_c(img, lay.filter(ImageFilter.GaussianBlur(blur)), CX, CY + off)
            d = ImageDraw.Draw(img)
            d.ellipse([CX - r - 14, CY - r - 14, CX + r + 14, CY + r + 14],
                      outline=pal["line"] + (255,), width=2)
            d.ellipse([CX - r, CY - r, CX + r, CY + r], fill=pal["emblem"] + (255,))
            d.text((CX - 4, CY + 6), "J", font=F(SERIF_F, int(132 * pe * pulse)),
                   fill=pal["emblem_fg"] + (255,), anchor="mm")
            sq = 25 * pe
            d.rectangle([CX + r * .62 + 4, CY - r * .88 + 6, CX + r * .62 + sq + 4,
                         CY - r * .88 + sq + 6], fill=mix(a, (0,0,0), .4) + (110,))
            d.rectangle([CX + r * .62, CY - r * .88, CX + r * .62 + sq,
                         CY - r * .88 + sq], fill=a + (255,))
        for depth, x, y, i in sorted([z for z in items if z[0] > .5], key=lambda z: z[0]):
            self._orbit_card(img, t, beats, depth, x, y, i)

    def _orbit_card(self, img, t, beats, depth, x, y, i):
        enter = spring(seg(t, 0.30 + i * 0.07, 1.05 + i * 0.07))
        amt = active_amt(i, t, beats, self.active)
        s = lerp(0.50, 1.0, depth ** 0.85) * pop(i, t, beats, self.active) * (1 + .04 * amt)
        self.draw_card(img, i, x, y - 14 * amt, s, depth, amt, enter=enter)

    def layout_columns(self, img, t, beats):
        # strict 3-col grid, columns drift opposite, active lifts in place
        cols = [232, 540, 848]; rows = [855, 1145]
        pos = [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1)]
        d = ImageDraw.Draw(img)
        for cx in cols:
            d.line([cx, 620, cx, 1355], fill=self.pal["line"] + (90,), width=1)
        items = []
        for i, (c, r) in enumerate(pos):
            drift = (1 if c % 2 == 0 else -1) * 26 * math.sin(t * 0.75 + c * 1.7)
            amt = active_amt(i, t, beats, self.active)
            items.append((amt, i, cols[c], rows[r] + drift - 20 * amt))
        for amt, i, x, y in sorted(items, key=lambda z: z[0]):
            enter = spring(seg(t, 0.3 + i * 0.08, 1.1 + i * 0.08))
            s = 1.02 * pop(i, t, beats, self.active) * (1 + .07 * amt)
            self.draw_card(img, i, x, y, s, 0.55 + .45 * amt, amt, enter=enter)
        # price strip under grid on beat 3 handled by beat row; grid ticks
        d = ImageDraw.Draw(img)
        for cx in cols:
            d.rectangle([cx - 7, 1372, cx + 7, 1386], fill=self.pal["accent"] + (255,))

    def layout_deck(self, img, t, beats):
        # fanned deck top, active card pulled front-centre below (labels safe)
        bi = beat_at(beats, t)
        for i in range(5):
            x = 540 + (i - 2) * 186
            y = 820 + abs(i - 2) * 46 + 10 * math.sin(t * 1.1 + i)
            rot = -(i - 2) * 6
            enter = spring(seg(t, 0.3 + i * 0.08, 1.1 + i * 0.08))
            self.draw_card(img, i, x, y, 0.73, 0.45, 0.0, enter=enter, rot=rot, alpha=.96)
        # active overlay(s)
        for i in range(5):
            if bi == 4: break
            amt = active_amt(i, t, beats, self.active)
            if amt <= 0.01: continue
            enter = spring(seg(t, beats[min(bi, 3)]["start"], beats[min(bi, 3)]["start"] + .6)) \
                if bi < 4 else 1.0
            s = 1.28 * pop(i, t, beats, self.active)
            self.draw_card(img, i, 540, 1185 - 16 * amt, s, 1.0, amt,
                           enter=max(enter, amt), alpha=clamp(amt * 1.8))
        if bi == 4:  # settle: centre card gentle
            amt = active_amt(2, t, beats, self.active)
            self.draw_card(img, 2, 540, 1185, 1.28, 1.0, amt, alpha=1.0)

    def layout_cascade(self, img, t, beats):
        # diagonal cascade, long shadows, active lifts in place
        d = ImageDraw.Draw(img)
        d.line([150, 660, 930, 1340], fill=self.pal["line"] + (110,), width=2)
        items = []
        for i in range(5):
            x, y = 188 + i * 176, 705 + i * 150
            amt = active_amt(i, t, beats, self.active)
            items.append((amt, i, x + 10 * amt, y - 22 * amt))
        for amt, i, x, y in sorted(items, key=lambda z: z[0]):
            enter = spring(seg(t, 0.3 + i * 0.13, 1.15 + i * 0.13))
            s = 0.82 * pop(i, t, beats, self.active) * (1 + .13 * amt)
            self.draw_card(img, i, x, y, s, 0.5 + .5 * amt, amt, enter=enter)

    def scene(self, t, beats, total):
        img = self.bg.copy()
        bi = self.chrome(img, t, beats)
        if self.layout == "orbit": self.layout_orbit(img, t, beats)
        elif self.layout == "orbit_dark": self.layout_orbit(img, t, beats, reverse=True)
        elif self.layout == "columns": self.layout_columns(img, t, beats)
        elif self.layout == "deck": self.layout_deck(img, t, beats)
        elif self.layout == "cascade": self.layout_cascade(img, t, beats)
        self.footer(img, t, beats, bi)
        return img

RED = (227, 6, 19)
VARIANTS = [
    Variant("swiss1-orbit-red", "orbit",
            dict(accent=RED, fg=INK, mut=(122,122,126), line=(198,198,196),
                 card=(255,255,255), back=(240,240,238), emblem=INK, emblem_fg=(247,247,245)),
            CARDS7, ACTIVE7, make_bg((248,248,246), (231,231,229))),
    Variant("swiss2-dark-orbit", "orbit_dark",
            dict(accent=RED, fg=(245,242,235), mut=(158,156,150), line=(74,74,80),
                 card=(246,243,236), back=(52,52,58), emblem=(246,243,236), emblem_fg=INK),
            CARDS7, ACTIVE7, make_bg((24,24,28), (11,11,14), glow=RED, glow_xy=(.5,.62), glow_a=20),
            dark=True),
    Variant("swiss3-columns-blue", "columns",
            dict(accent=(24,78,216), fg=INK, mut=(116,122,134), line=(196,204,218),
                 card=(255,255,255), back=(238,242,250), emblem=INK, emblem_fg=(247,247,245)),
            CARDS6, ACTIVE6, make_bg((247,249,252), (230,236,246))),
    Variant("swiss4-deck-terracotta", "deck",
            dict(accent=(196,84,44), fg=(43,32,26), mut=(150,128,112), line=(222,204,188),
                 card=(255,251,244), back=(246,236,224), emblem=(43,32,26), emblem_fg=(255,251,244)),
            CARDS5, ACTIVE5, make_bg((250,243,232), (240,226,206))),
    Variant("swiss5-cascade-teal", "cascade",
            dict(accent=(0,138,126), fg=(16,34,32), mut=(112,134,130), line=(190,214,208),
                 card=(255,255,255), back=(234,244,241), emblem=(16,34,32), emblem_fg=(247,247,245)),
            CARDS5, ACTIVE5, make_bg((244,250,248), (226,240,236)), long=True),
]
ROOTS = [261.6, 220.0, 293.7, 196.0, 246.9]

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    mode = sys.argv[1] if len(sys.argv) > 1 else "stills"
    idx = int(sys.argv[2]) if len(sys.argv) > 2 else None
    for k, v in enumerate(VARIANTS):
        if idx is not None and k != idx: continue
        if mode == "render":
            render(v.scene, os.path.join(here, v.key + ".mp4"), root=ROOTS[k],
                   dark_caption=not v.dark, accent=v.pal["accent"])
        else:
            stills(v.scene, os.path.join(here, v.key),
                   dark_caption=not v.dark, accent=v.pal["accent"])
