#!/usr/bin/env python3
"""font_pairings — license-safe pairing presets + type specimens (original).

Gap closed: Fontpair/Typewolf-style pairing system, curated to fonts we
already hold (all Google Fonts, OFL — free commercial, no attribution).
WHERE TO USE: pick headline+accent+caption combo per channel/style before
building scenes; thumbnail type; Telugu lines use Hind Guntur (sans) or
Noto Serif Telugu (serif) so Romanized + Telugu script pair cleanly.

API: PAIRINGS dict; render(cfg, t, dur) specimen scene.
"""
from PIL import ImageDraw
from engines.kanika_common import (W, H, CREAM, INK, RED, GOLD, MUTED, LINE, bg, header,
                     footer, font, fit, ctext, tracked, eo, seg, mix)

PAIRINGS = {
    "anton-playfair": {
        "display": "anton", "accent": "playfair", "body": "montserrat",
        "license": "OFL (Google Fonts)", "use": "documentary / hook headline",
        "sample": ("PAPER", "trails", "quiet pages, loud story")},
    "archivo-inter": {
        "display": "archivo_black", "accent": "inter", "body": "inter",
        "license": "OFL (Google Fonts)", "use": "captions / explainer UI",
        "sample": ("CLEAR", "every word", "readable at arm's length")},
    "cinzel-montserrat": {
        "display": "cinzel", "accent": "montserrat", "body": "montserrat",
        "license": "OFL (Google Fonts)", "use": "premium / history / title card",
        "sample": ("EMPIRE", "of dust", "carved, not typed")},
    "hind-guntur": {
        "display": "hind_guntur", "accent": "noto_te", "body": "hind_guntur",
        "license": "OFL (Google Fonts)", "use": "Telugu + Romanized lines",
        "sample": ("మన కథ", "mana katha", "Telugu script + Romanized")},
}

def render(cfg, t, dur):
    names = cfg.get("pairings", list(PAIRINGS))
    img = bg(); header(img, cfg.get("eyebrow", "Font pairings"), cfg.get("index", "06"))
    d = ImageDraw.Draw(img)
    ctext(d, W/2, 400, "TYPE PAIRS", font(104, "anton"), INK)
    tracked(d, W/2, 488, "ALL OFL · FREE COMMERCIAL · NO ATTRIBUTION",
            font(25, "montserrat"), MUTED, 6, "center")
    y = 700
    for i, name in enumerate(names):
        p = eo(seg(t, 0.4 + i * 0.65, 0.7))
        if p <= 0:
            y += 268; continue
        pair = PAIRINGS[name]
        big, acc, small = pair["sample"]
        rise = (1 - p) * 44
        col = lambda c: mix(CREAM, c, p)
        # left: pairing name (tiny, tracked) ; centre-left hero sample
        tracked(d, 110, y - 78 + rise, name.replace("-", " + ").upper(),
                font(24, "montserrat"), col(RED), 5)
        f = fit(d, big, 560, 118, pair["display"])
        b = d.textbbox((0, 0), big, font=f)
        d.text((110 - b[0], y + rise - (b[3]-b[1])/2 - b[1]), big,
               font=f, fill=col(INK))
        fa = font(64, pair["accent"])
        ba = d.textbbox((0, 0), acc, font=fa)
        d.text((W - 110 - (ba[2]-ba[0]) - ba[0],
                y + 6 + rise - (ba[3]-ba[1])/2 - ba[1]), acc,
               font=fa, fill=col(RED))
        tracked(d, 110, y + 88 + rise, pair["use"].upper(),
                font(23, "montserrat"), col(MUTED), 4)
        if i < len(names) - 1:
            d.line([110, y + 134, W - 110, y + 134], fill=LINE, width=2)
        y += 268
    footer(img, "anton · archivo · cinzel · hind guntur")
    return img
