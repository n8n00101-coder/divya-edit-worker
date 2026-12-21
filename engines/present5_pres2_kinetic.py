#!/usr/bin/env python3
"""pres2 KINETIC TYPE ONLY. No cards/phone/header: giant words ARE the visual.
Bg colour flips per sub-beat (ink->cream->red...), words slam / letter-stagger /
slide in, exit scaling past camera or sliding off. Serif-italic accent word."""
from engines.present5_common import *
from PIL import Image, ImageDraw, ImageFilter

CREAM = (246, 242, 233); INKC = (18, 18, 21); REDC = (255, 77, 36)
BGS = {
    "ink":   make_bg((24, 24, 29), (9, 9, 13), glow=REDC, glow_xy=(0.5, 0.42), glow_a=20),
    "cream": make_bg((250, 246, 237), (235, 227, 211), glow=REDC, glow_xy=(0.85, 0.12), glow_a=12),
    "red":   make_bg((255, 84, 42), (226, 48, 20), glow=(255, 200, 160), glow_xy=(0.5, 0.3), glow_a=26),
}
# palette: main, serif-accent, index, underline, light-bg?
PAL = {
    "ink":   (CREAM, REDC, (150, 148, 155), REDC, False),
    "cream": (INKC, REDC, (140, 132, 118), REDC, True),
    "red":   (CREAM, INKC, (255, 205, 185), INKC, False),
}
FONTS = {"B": BLACK_F, "S": SERIF_F, "R": RUPEE_F, "X": XB_F}

# line: (text, font, role main/accent, max_w, cap_size, delay)
# sub: (start, end, bg, align, mode, exit, lines, underline_line_idx)
SUBS = [
    (0.05, 1.02, "ink", "left", "slam", "through",
     [("IDEA", "B", "m", 940, 380, 0.0), ("undha?", "S", "a", 760, 300, 0.14)], 1),
    (1.02, 1.96, "red", "centre", "letters", "offR",
     [("VIDEO", "B", "m", 940, 380, 0.0), ("ready!", "S", "a", 700, 300, 0.20)], 1),
    (1.96, 2.88, "cream", "left", "slideL", "through",
     [("JULIE", "B", "m", 940, 380, 0.0), ("ki cheppu", "S", "a", 820, 260, 0.14)], 1),
    (2.88, 4.00, "ink", "right", "slam", "offL",
     [("EDIT", "B", "m", 940, 400, 0.0), ("chesi isthundhi", "S", "a", 880, 210, 0.14)], 1),
    (4.00, 5.47, "red", "centre", "letters", "through",
     [("APP", "B", "m", 940, 460, 0.0), ("kuda", "S", "a", 560, 240, 0.18),
      ("BUILD", "B", "m", 940, 340, 0.34)], 1),
    (5.47, 6.58, "cream", "left", "slideL", "offR",
     [("TECHNICAL", "B", "m", 950, 200, 0.0), ("knowledge", "S", "a", 820, 250, 0.12),
      ("avasaram ledhu", "B", "m", 950, 190, 0.26)], 1),
    (6.58, 7.74, "ink", "centre", "slam", "through",
     [("PHONE", "B", "m", 940, 380, 0.0), ("chaalu", "S", "a", 700, 300, 0.14)], 1),
    (7.74, 8.95, "cream", "centre", "slam", "through",
     [("kevalam", "S", "a", 620, 210, 0.0), ("₹10", "R", "m", 900, 560, 0.12),
      ("RUPEES", "X", "m", 700, 52, 0.30)], 0),
    (8.95, 10.40, "red", "centre", "counter", "offL",
     [("10,00,000", "B", "m", 950, 300, 0.0), ("free tokens", "S", "a", 780, 240, 0.55)], 1),
    (10.40, 11.38, "cream", "left", "letters", "through",
     [("ippude", "S", "a", 560, 220, 0.0), ("START", "B", "m", 940, 380, 0.12),
      ("cheyu", "S", "a", 620, 260, 0.30)], 2),
    (11.38, 13.20, "ink", "centre", "slam", "hold",
     [("JULIE", "B", "m", 940, 400, 0.0), ("ready!", "S", "a", 720, 320, 0.16)], 1),
]
IDX = ["01", "01", "02", "02", "03", "04", "04", "05", "05", "06", "06"]

_cache = {}
def layer(text, fk, size, col, tr=0):
    k = (text, fk, size, col, tr)
    if k not in _cache:
        _cache[k] = text_layer(text, FONTS[fk], size, col + (255,), tr=tr, pad=36)
    return _cache[k]

def shadow_of(lay):
    k = ("sh", id(lay))
    if k not in _cache:
        sh = Image.new("RGBA", lay.size, (30, 20, 10, 255))
        sh.putalpha(lay.getchannel("A").point(lambda a: int(a * 0.34)))
        _cache[k] = sh.filter(ImageFilter.GaussianBlur(14))
    return _cache[k]

def paste_word(base, lay, cx, cy, scale=1.0, alpha=1.0, blur=0.0, shadow=False):
    if alpha <= 0.01 or scale <= 0.02:
        return
    w, h = max(2, int(lay.width * scale)), max(2, int(lay.height * scale))
    img = lay.resize((w, h), Image.LANCZOS) if abs(scale - 1) > 0.003 else lay
    if blur > 0.7:
        img = img.filter(ImageFilter.GaussianBlur(min(14, blur)))
    if shadow:
        sh = shadow_of(lay).resize((w, h), Image.BILINEAR)
        paste_c(base, set_alpha(sh, alpha), cx, cy + 20 * scale)
    paste_c(base, set_alpha(img, alpha), cx, cy)

def line_cx(align, lay):
    if align == "left":
        return 36 + lay.width / 2
    if align == "right":
        return W - 36 - lay.width / 2
    return W / 2

def scene(t, beats, total):
    si = next((i for i, s in enumerate(SUBS) if t < s[1]), len(SUBS) - 1)
    start, end, bgk, align, mode, exitm, lines, ul_i = SUBS[si]
    main_c, acc_c, idx_c, ul_c, light = PAL[bgk]
    img = BGS[bgk].copy()
    lt = t - start                      # local time
    dur = end - start
    # exit transform (shared by whole stack)
    ex = seg(t, end - 0.22, end) if exitm != "hold" else 0.0
    ex_e = ex * ex
    if exitm == "through":
        ex_scale, ex_dx, ex_a = 1 + 0.60 * ex_e, 0, 1 - ex
    elif exitm == "offR":
        ex_scale, ex_dx, ex_a = 1.0, 1150 * ex_e, 1 - 0.6 * ex_e
    elif exitm == "offL":
        ex_scale, ex_dx, ex_a = 1.0, -1150 * ex_e, 1 - 0.6 * ex_e
    else:
        ex_scale, ex_dx, ex_a = 1.0, 0, 1.0
    drift = 1 + 0.028 * eio(seg(lt, 0.35, dur)) + 0.006 * math.sin(t * 1.7)
    drift_x = 7 * math.sin(t * 0.9 + si)

    # resolve line layers + stack geometry (centre ~810, caption clear at 1760)
    resolved = []
    for text, fk, role, maxw, cap, delay in lines:
        col = main_c if role == "m" else acc_c
        tr = int(cap * 0.32) if text == "RUPEES" else 0
        if mode == "counter" and text == "10,00,000":
            size = fit_size("10,00,000", BLACK_F, maxw, cap)
            val = int(round(1000000 * eio(seg(lt, 0.05, 1.05))))
            text = inr(val)
        else:
            size = fit_size(text, FONTS[fk], maxw, cap, tr_ratio=0.32 if tr else 0.0)
        lay = layer(text, fk, size, col, tr)
        resolved.append((text, fk, size, col, delay, lay))
    heights = [size * (0.98 if fk in "BR" else 1.02) for _, fk, size, _, _, _ in resolved]
    gap = 26
    if len(heights) > 1:
        gap = max(26, min(120, (820 - sum(heights)) / (len(heights) - 1)))
    total_h = sum(heights) + gap * (len(heights) - 1)
    y = 860 - total_h / 2
    centres = []
    for h in heights:
        centres.append(y + h / 2); y += h + gap

    for li, (text, fk, size, col, delay, lay) in enumerate(resolved):
        cy = 860 + (centres[li] - 860) * ex_scale
        cx = 540 + (line_cx(align, lay) - 540) * ex_scale + drift_x + ex_dx
        p = seg(lt, delay, delay + 0.40)          # entry progress
        if p <= 0:
            continue
        e = eo(p)
        scale, alpha, blur, dx, dy = drift * ex_scale, ex_a, 0.0, 0.0, 0.0
        m = mode
        if m == "counter":
            m = "slam" if li == 0 else "slideR"
        if li > 0 and mode in ("slam", "letters"):
            m = "rise"                            # accent word masked-rises
        if m == "slam":
            scale *= lerp(2.0, 1.0, e); alpha *= e; blur = (1 - e) * 11
        elif m == "rise":
            dy = (1 - e) * 90; alpha *= e; blur = (1 - e) * 7
            scale *= lerp(0.92, 1.0, e)
        elif m in ("slideL", "slideR"):
            sgn = -1 if m == "slideL" else 1
            dx = sgn * (1 - e) * 980; alpha *= clamp(p * 2.4); blur = (1 - e) * 6
        elif m == "letters":
            # per-letter stagger rise, shared exit/drift
            d0 = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
            fnt = F(FONTS[fk], size)
            advs = [d0.textlength(c, font=fnt) for c in text]
            x = cx - sum(advs) / 2
            for ci, (c, adv) in enumerate(zip(text, advs)):
                cp = seg(lt, delay + ci * 0.055, delay + ci * 0.055 + 0.34)
                if cp > 0:
                    ce = eo(cp)
                    clay = layer(c, fk, size, col)
                    paste_word(img, clay, x + adv / 2, cy + (1 - ce) * 150,
                               scale * lerp(1.25, 1.0, ce), alpha * ce,
                               (1 - ce) * 8, shadow=light)
                x += adv
            continue
        paste_word(img, lay, cx + dx, cy + dy, scale, alpha, blur, shadow=light)

    # underline sweep under chosen line
    if ul_i is not None and ex < 0.5:
        text, fk, size, col, delay, lay = resolved[ul_i]
        up = eo(seg(lt, delay + 0.38, delay + 0.78))
        if up > 0:
            tw = lay.width - 72
            cx = line_cx(align, lay) + drift_x + ex_dx
            x0 = cx - tw / 2
            uy = centres[ul_i] + size * 0.57
            d = ImageDraw.Draw(img)
            d.rounded_rectangle([x0, uy, x0 + tw * up, uy + 13], radius=6,
                                fill=ul_c + (int(255 * ex_a),))
    # small index, top-left corner only
    ilay = layer(f"{IDX[si]} / 06", "X", 30, idx_c, tr=4)
    paste_word(img, ilay, 36 + ilay.width / 2, 92, 1.0, 0.95 * ex_a)
    # 1-frame-ish flash on flip
    if lt < 0.05 and si > 0:
        img.alpha_composite(Image.new("RGBA", (W, H), (255, 255, 255, int(70 * (1 - lt / 0.05)))))
    return img

if __name__ == "__main__":
    cli(scene, "pres2-kinetic", 220.0, caption_y=1760, dark_pill=True, accent=REDC)
