"""Generic presentation-concept renderer (2026-12-21).

present5 concepts (chat/kinetic/before_after/journey/cinematic) +
Swiss-shadow orbit + motion-sites showcase + paper/Vox/clean-intro/
retro/WhiteStair signature scenes, driven by ANY topic's beats —
Julie picks the concept herself, no user code. Original present5/
swiss/family modules ride in engines/ as the reference engines;
this adapter renders each family's signature scene from beat specs.
Captions: max 4 words on screen, small pill, empty bottom zone,
rise-animated, active word accent (Ajju Dec 20 rule).
1080x1920, PIL/ffmpeg, music ducked under Alia voice.
"""
import math
import os
import subprocess

from PIL import Image, ImageDraw, ImageFilter

from engines.motion_sites_v2 import (  # noqa
    W, H, FPS, BLACK_F, XB_F, BOLD_F, MED_F, SERIF_F, INK, PAPER, DARK,
    CARD, ACCENT, GREY, F, clamp, seg, eo, eio, spring, lerp, make_bg,
    finish, music, text_layer, paste_c, paste_reveal, set_alpha,
    fit_size, shadow_layer)
from engines.present5_common import draw_captions

CREAM = (244, 238, 224)
TEAL = (0, 150, 160)
GOLD = (196, 154, 60)


def _wrap(text, font_path, size, max_w):
    d = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    f = F(font_path, size)
    lines, cur = [], ""
    for w in str(text).split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= max_w or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
    if cur:
        lines.append(cur)
    return lines[:4]


def _headline(img, text, cy, size=92, color=PAPER, accent_last=True,
              font=BLACK_F, max_w=920):
    lines = _wrap(text, font, size, max_w)
    lh = int(size * 1.12)
    y = cy - lh * (len(lines) - 1) / 2
    for i, ln in enumerate(lines):
        col = ACCENT if (accent_last and i == len(lines) - 1
                         and len(lines) > 1) else color
        paste_c(img, text_layer(ln, font, size, col), W / 2, y + i * lh)
    return y + len(lines) * lh


def _card(img, cx, cy, w, h, fill, r=36, shadow=True):
    if shadow:
        sh = shadow_layer(int(w), int(h), r=r, alpha=120, blur=30)
        img.alpha_composite(sh, (int(cx - sh.width / 2),
                                 int(cy - sh.height / 2 + 22)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2],
                        radius=r, fill=fill + (255,))


def _beat(beats, t):
    for i, b in enumerate(beats):
        if t < b["end"] + 0.18:
            return i, b
    return len(beats) - 1, beats[-1]


def _prog(b, t):
    return clamp((t - b["start"]) / max(0.01, b["dur"]))


# ---------- concept scenes: scene(t, beats, total, title) ----------
def scene_chat(t, beats, total, title):
    img = make_bg((16, 18, 24), (10, 12, 18), glow=(40, 90, 120))
    _headline(img, title, 300, size=76)
    idx, b = _beat(beats, t)
    y = 560
    for i in range(idx + 1):
        bb = beats[i]
        p = spring(seg(t, bb["start"], bb["start"] + 0.45))
        if p <= 0:
            continue
        me = i % 2 == 1
        lines = _wrap(bb["caption"], MED_F, 40, 620)
        bh = 58 * len(lines) + 44
        bw = 700
        cx = W - 90 - bw / 2 if me else 90 + bw / 2
        cy = y + bh / 2
        if cy > 1560:
            break
        lay = Image.new("RGBA", (bw + 8, bh + 8), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        d.rounded_rectangle([4, 4, bw + 4, bh + 4], radius=34,
                            fill=(ACCENT + (255,)) if me else (233, 230, 222, 255))
        for j, ln in enumerate(lines):
            d.text((36, 24 + j * 58), ln, font=F(MED_F, 40),
                   fill=(255, 255, 255, 255) if me else INK + (255,))
        s = lerp(0.86, 1.0, p)
        lay = lay.resize((max(2, int(lay.width * s)),
                          max(2, int(lay.height * s))), Image.LANCZOS)
        paste_c(img, set_alpha(lay, clamp(p * 2.4)), cx, cy)
        y += bh + 34
    return img


# pres2-grade kinetic (tastefix Dec 21): bg flips per beat
# (ink/cream/accent), giant slam words + serif accent line,
# alignment rotates, soft shadow depth, underline draw, drift,
# exit through/off — never the static cream freeze Ajju called
# boring. One accent colour only.
_KIN_BG_CACHE = {}
_KIN_BGS = [((24, 24, 29), (9, 9, 13), (246, 242, 233), ACCENT),
            ((250, 246, 237), (235, 227, 211), INK, ACCENT),
            (ACCENT, (226, 48, 20), (255, 252, 246), (18, 18, 21))]


def scene_kinetic(t, beats, total, title):
    idx, b = _beat(beats, t)
    top, bot, main_c, acc_c = _KIN_BGS[idx % 3]
    # bg cached per palette: make_bg blur per frame was ~seconds
    if idx % 3 not in _KIN_BG_CACHE:
        _KIN_BG_CACHE[idx % 3] = make_bg(top, bot, glow=acc_c,
                                         glow_xy=(0.5, 0.42), glow_a=22)
    img = _KIN_BG_CACHE[idx % 3].copy()
    words = b["caption"].rstrip(".").split()
    half = max(1, (len(words) + 1) // 2)
    rows = [(" ".join(words[:half]).upper(), BLACK_F, main_c, 320),
            (" ".join(words[half:]), SERIF_F, acc_c, 240)]
    lt = t - b["start"]
    align = ("left", "centre", "right")[idx % 3]
    # exit: last 0.22s scale-through or slide off, alternating
    ex = seg(t, b["end"] - 0.22, b["end"] + 0.05)
    ex_scale = 1 + 0.55 * ex * ex
    ex_dx = (1150 if idx % 2 else -1150) * ex * ex if idx % 3 == 2 else 0
    drift = 1 + 0.028 * eio(seg(lt, 0.35, max(0.4, b["dur"]))) \
        + 0.006 * math.sin(t * 1.7)
    y = 700
    for j, (text, font, col, cap) in enumerate(rows):
        if not text:
            continue
        p = spring(seg(lt, j * 0.14, j * 0.14 + 0.42))  # slam in
        if p <= 0:
            continue
        size = fit_size(text, font, 940, cap)
        lay = text_layer(text, font, size, col)
        scale = (0.72 + 0.28 * p) * drift * ex_scale
        w2, h2 = max(2, int(lay.width * scale)), max(2, int(lay.height * scale))
        lay2 = lay.resize((w2, h2), Image.LANCZOS)
        cx = (56 + w2 / 2 if align == "left" else
              W - 56 - w2 / 2 if align == "right" else W / 2)
        cy = y + j * 300 + 6 * math.sin(t * 0.9 + idx + j)
        sh = Image.new("RGBA", lay2.size, (20, 12, 6, 255))
        sh.putalpha(lay2.getchannel("A").point(lambda a: int(a * 0.32)))
        sh = sh.filter(ImageFilter.GaussianBlur(14))
        paste_c(img, set_alpha(sh, clamp(p * 2) * (1 - ex)), cx + ex_dx, cy + 20)
        paste_c(img, set_alpha(lay2, clamp(p * 2.2) * (1 - ex)), cx + ex_dx, cy)
        if j == len(rows) - 1:  # accent underline draws in
            uw = min(880, w2) * eo(seg(lt, 0.3, 0.75))
            d = ImageDraw.Draw(img)
            d.rounded_rectangle([cx - uw / 2 + ex_dx, cy + h2 / 2 + 34,
                                 cx + uw / 2 + ex_dx, cy + h2 / 2 + 48],
                                radius=7, fill=acc_c + (255,))
    d = ImageDraw.Draw(img)
    paste_c(img, text_layer(f"{idx + 1:02d}", XB_F, 44,
                            acc_c if idx % 3 != 2 else main_c), 110, 240)
    paste_c(img, text_layer(title.upper(), XB_F, 40,
                            main_c), W / 2, 240)
    d.rounded_rectangle([90, 1560, 90 + 900 * (t / total), 1576],
                        radius=8, fill=acc_c + (255,))
    return img


def scene_before_after(t, beats, total, title):
    img = make_bg((20, 20, 26), (12, 12, 18), glow=(120, 60, 40))
    _headline(img, title, 290, size=76)
    idx, b = _beat(beats, t)
    half = idx >= len(beats) / 2
    p = eo(seg(t, b["start"], b["start"] + 0.5))
    # left BEFORE (grey) / right AFTER (accent) panels, wipe by progress
    wipe = 0.5 + 0.32 * math.sin(t * 0.7) * (1 if half else -1)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([70, 520, 1010, 1420], radius=40, fill=(52, 52, 60, 255))
    x0 = 70 + 940 * clamp(wipe, 0.18, 0.82)
    d.rounded_rectangle([x0, 520, 1010, 1420], radius=40, fill=ACCENT + (255,))
    d.rectangle([x0, 520, x0 + 40, 1420], fill=ACCENT + (255,))
    paste_c(img, text_layer("BEFORE", XB_F, 52, (200, 200, 205)), 300, 620)
    paste_c(img, text_layer("AFTER", XB_F, 52, (255, 255, 255)), 790, 620)
    big = "100%" if half else "20%"
    paste_c(img, text_layer(big, BLACK_F, 170, (255, 255, 255) if half else (170, 170, 178)),
            790 if half else 300, 980)
    _headline(img, b["caption"], 1560, size=54, font=XB_F)
    return img


def scene_journey(t, beats, total, title):
    img = make_bg((14, 26, 34), (10, 16, 24), glow=(30, 110, 130))
    _headline(img, title, 290, size=76)
    idx, b = _beat(beats, t)
    n = len(beats)
    pts = [(150 + (780 * i / max(1, n - 1)), 1180 - 520 * (i / max(1, n - 1))
            + 90 * math.sin(i * 1.7)) for i in range(n)]
    d = ImageDraw.Draw(img)
    for i in range(n - 1):
        col = TEAL if i < idx else (70, 90, 105)
        d.line([pts[i], pts[i + 1]], fill=col + (255,), width=10)
    for i, (x, y) in enumerate(pts):
        r = 46 if i == idx else 30
        d.ellipse([x - r, y - r, x + r, y + r],
                  fill=(ACCENT if i == idx else (40, 60, 78)) + (255,),
                  outline=(255, 255, 255, 255), width=5)
        paste_c(img, text_layer(str(i + 1), XB_F, 40, (255, 255, 255)), x, y)
    _card(img, W / 2, 1460, 880, 210, (245, 243, 238))
    _headline(img, b["caption"], 1460, size=52, color=INK, font=XB_F, max_w=800)
    return img


def scene_cinematic(t, beats, total, title):
    img = make_bg((10, 10, 14), (6, 6, 10), glow=(90, 70, 40))
    idx, b = _beat(beats, t)
    zoom = 1.0 + 0.06 * (t / total)
    _card(img, W / 2, 900, int(820 * zoom), int(980 * zoom), (24, 24, 30), r=28)
    paste_c(img, text_layer(title, SERIF_F, fit_size(title, SERIF_F, 760, 96),
                            (240, 232, 214)), W / 2, 640)
    d = ImageDraw.Draw(img)
    d.rectangle([W / 2 - 90, 760, W / 2 + 90, 766], fill=GOLD + (255,))
    _headline(img, b["caption"], 1020, size=58, font=XB_F, max_w=740)
    paste_c(img, text_layer(f"{idx + 1:02d} / {len(beats):02d}", MED_F, 36, GREY),
            W / 2, 1300)
    return img


def scene_swiss_shadow(t, beats, total, title):
    img = make_bg((246, 244, 240), (236, 233, 226), glow=(255, 210, 190))
    _headline(img, title, 300, size=80, color=INK)
    idx, b = _beat(beats, t)
    labels = [bb["caption"].split()[0].upper() if bb["caption"].split() else "STEP"
              for bb in beats]
    cx0, cy0, R = W / 2, 980, 330
    for i, lab in enumerate(labels):
        ang = -math.pi / 2 + i * (2 * math.pi / len(labels)) + t * 0.12
        x, y = cx0 + R * math.cos(ang), cy0 + R * 0.82 * math.sin(ang)
        active = i == idx
        w, h = (360, 240) if active else (280, 190)
        # layered soft shadows (Swiss hero): glow + ambient + contact
        for dy, alpha, blur in [(46, 60, 42), (30, 70, 26), (12, 95, 12)]:
            sh = shadow_layer(w, h, r=24, alpha=alpha, blur=blur)
            img.alpha_composite(sh, (int(x - sh.width / 2),
                                     int(y - sh.height / 2 + dy)))
        _card(img, x, y, w, h, ACCENT if active else (255, 255, 255), r=24,
              shadow=False)
        paste_c(img, text_layer(lab, XB_F, 44 if active else 36,
                                (255, 255, 255) if active else INK), x, y)
    return img


def scene_motion_sites(t, beats, total, title):
    img = make_bg((13, 13, 16), (20, 20, 28), glow=(255, 77, 36))
    _headline(img, title, 320, size=84)
    idx, b = _beat(beats, t)
    # phone-ish hero card with beat bars (launch/data signature)
    _card(img, W / 2, 1020, 620, 900, (28, 28, 36), r=64)
    d = ImageDraw.Draw(img)
    for i, bb in enumerate(beats):
        y = 700 + i * 110
        frac = 0.35 + 0.6 * ((i * 37 % 10) / 10)
        if i == idx:
            frac = max(frac, _prog(bb, t))
        d.rounded_rectangle([290, y, 790, y + 44], radius=22, fill=(52, 52, 64, 255))
        d.rounded_rectangle([290, y, 290 + 500 * clamp(frac), y + 44],
                            radius=22, fill=(ACCENT if i == idx else TEAL) + (255,))
    paste_c(img, text_layer(f"{idx + 1}/{len(beats)}", XB_F, 44, PAPER), W / 2, 1400)
    return img


def scene_paper(t, beats, total, title):
    img = make_bg(CREAM, (236, 226, 205), glow=(255, 220, 180))
    idx, b = _beat(beats, t)
    _card(img, W / 2, 420, 900, 300, (250, 246, 236), r=18)
    _headline(img, title, 420, size=78, color=INK)
    for i in range(idx + 1):
        ang = (-4, 3, -2, 4, -3, 2)[i % 6]
        lay = Image.new("RGBA", (820, 190), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        d.rounded_rectangle([4, 4, 816, 186], radius=14,
                            fill=((200, 40, 30) if i == idx else (250, 246, 236)) + (255,))
        lines = _wrap(beats[i]["caption"], XB_F, 46, 740)
        for j, ln in enumerate(lines[:2]):
            d.text((410, 55 + j * 62), ln, font=F(XB_F, 46),
                   fill=((255, 255, 255) if i == idx else INK) + (255,), anchor="mm")
        lay = lay.rotate(ang, expand=True, resample=Image.BICUBIC)
        paste_c(img, lay, W / 2, 760 + i * 150)
    return img


def scene_vox(t, beats, total, title):
    img = make_bg((238, 234, 222), (226, 220, 200), glow=(255, 230, 190))
    _headline(img, title, 300, size=80, color=INK)
    idx, b = _beat(beats, t)
    d = ImageDraw.Draw(img)
    # map grid + highlighted region + pins (Vox signature)
    for gx in range(90, 1000, 90):
        d.line([(gx, 520), (gx, 1420)], fill=(200, 192, 170, 255), width=3)
    for gy in range(520, 1430, 90):
        d.line([(90, gy), (990, gy)], fill=(200, 192, 170, 255), width=3)
    hx = 240 + (idx % 3) * 220
    hy = 640 + (idx // 3) * 260
    d.rounded_rectangle([hx, hy, hx + 300, hy + 220], radius=26,
                        fill=(255, 190, 60, 235), outline=INK + (255,), width=6)
    for i in range(idx + 1):
        x = 300 + (i % 3) * 220
        y = 720 + (i // 3) * 260
        d.ellipse([x - 26, y - 26, x + 26, y + 26], fill=(200, 40, 30, 255),
                  outline=(255, 255, 255, 255), width=5)
    _card(img, W / 2, 1540, 900, 170, INK, r=20)
    _headline(img, b["caption"], 1540, size=50, font=XB_F, max_w=820)
    return img


def scene_clean_intro(t, beats, total, title):
    img = Image.new("RGBA", (W, H), (250, 250, 248, 255))
    idx, b = _beat(beats, t)
    p = eo(seg(t, 0, 0.9))
    lay = text_layer(title.upper(), BLACK_F,
                     fit_size(title.upper(), BLACK_F, 920, 120), INK)
    paste_c(img, set_alpha(lay, p), W / 2, 820 - (1 - p) * 60)
    d = ImageDraw.Draw(img)
    d.rectangle([W / 2 - 160 * p, 960, W / 2 + 160 * p, 968], fill=ACCENT + (255,))
    _headline(img, b["caption"], 1120, size=56, color=(70, 70, 76), font=MED_F)
    return img


def scene_retro(t, beats, total, title):
    img = make_bg((58, 46, 34), (38, 30, 22), glow=(150, 110, 60))
    idx, b = _beat(beats, t)
    d = ImageDraw.Draw(img)
    d.rectangle([46, 46, W - 46, H - 46], outline=(220, 200, 160, 255), width=6)
    for y in range(120, H - 100, 140):
        d.rounded_rectangle([66, y, 106, y + 70], radius=10, fill=(220, 200, 160, 200))
        d.rounded_rectangle([W - 106, y, W - 66, y + 70], radius=10,
                            fill=(220, 200, 160, 200))
    paste_c(img, text_layer(title.upper(), SERIF_F,
                            fit_size(title.upper(), SERIF_F, 800, 92),
                            (238, 224, 192)), W / 2, 560)
    _card(img, W / 2, 1020, 800, 560, (232, 220, 192), r=10)
    _headline(img, b["caption"], 1020, size=60, color=(52, 40, 28), font=XB_F,
              max_w=720)
    paste_c(img, text_layer(f"REEL {idx + 1:02d}", MED_F, 38, (220, 200, 160)),
            W / 2, 1480)
    return img


def scene_whitestair(t, beats, total, title):
    img = make_bg((250, 250, 252), (238, 240, 248), glow=(190, 210, 255))
    _headline(img, title, 300, size=80, color=INK)
    idx, b = _beat(beats, t)
    for i in range(len(beats)):
        x = 180 + i * (720 / max(1, len(beats) - 1)) if len(beats) > 1 else W / 2
        y = 1380 - i * 130
        active = i == idx
        _card(img, x, y, 300, 200, ACCENT if active else (255, 255, 255), r=28)
        paste_c(img, text_layer(str(i + 1), BLACK_F, 72,
                                (255, 255, 255) if active else INK), x, y - 30)
        lab = beats[i]["caption"].split()[0].upper() if beats[i]["caption"].split() else ""
        paste_c(img, text_layer(lab, XB_F, 32,
                                (255, 255, 255) if active else GREY), x, y + 48)
    return img


SCENES = {
    "chat": scene_chat, "kinetic": scene_kinetic,
    "before_after": scene_before_after, "journey": scene_journey,
    "cinematic": scene_cinematic, "swiss_shadow": scene_swiss_shadow,
    "motion_sites": scene_motion_sites, "paper": scene_paper,
    "vox": scene_vox, "clean_intro": scene_clean_intro,
    "retro": scene_retro, "whitestair": scene_whitestair,
    "prompt_motion": scene_kinetic,
}
DARK_CAPTION = {"kinetic", "swiss_shadow", "paper", "vox",
                "clean_intro", "whitestair"}


def render(concept, title, beats, total, voice_wav, out):
    """beats carry caption + start/dur/end. Voice + ducked music."""
    scene = SCENES[concept]
    mus = out + ".music.wav"
    events = [(b["start"], "whoosh") for b in beats] + \
             [(beats[-1]["start"] + 0.4, "ding")]
    music(mus, total, 220.0, events)
    fc = ("[1:a]volume=0.5[m];[m][2:a]sidechaincompress=threshold=0.02:"
          "ratio=8:attack=5:release=250[duck];[2:a]volume=1.0[v];"
          "[duck][v]amix=inputs=2:normalize=0,alimiter=limit=0.95[a]")
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo",
           "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "-", "-i", mus, "-i", voice_wav,
           "-filter_complex", fc, "-map", "0:v", "-map", "[a]",
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17",
           "-preset", "medium", "-c:a", "aac", "-b:a", "192k",
           "-t", f"{total:.3f}", out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    dark_pill = concept not in DARK_CAPTION
    for i in range(int(total * FPS)):
        t = i / FPS
        img = scene(t, beats, total, title)
        _z = 1.035 + 0.012 * math.sin(t * 0.55)
        _big = img.resize((int(W * _z), int(H * _z)), Image.BILINEAR)
        _ox = int((_big.width - W) / 2 + 14 * math.sin(t * 0.4))
        _oy = int((_big.height - H) / 2 + 10 * math.cos(t * 0.33))
        img = _big.crop((_ox, _oy, _ox + W, _oy + H))
        # kinetic words ARE the captions — no duplicate pill
        if concept not in ("kinetic", "prompt_motion"):
            img = draw_captions(img, t, beats, y=1740, dark_pill=dark_pill)
        p.stdin.write(finish(img, t).convert("RGB").tobytes())
    p.stdin.close(); p.wait()
    if os.path.exists(mus):
        os.remove(mus)
    if p.returncode != 0 or not os.path.exists(out):
        raise RuntimeError(f"concept render failed rc={p.returncode}")
    print(f"rendered {concept} -> {out}", flush=True)
    return out
