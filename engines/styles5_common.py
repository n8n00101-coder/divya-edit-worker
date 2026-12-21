#!/usr/bin/env python3
"""Shared lib for 5-style Alia-voice set. Imports v2 helpers.
Scene contract: scene(t, beats, total) -> PIL RGBA 1080x1920.
beats = list of sentence dicts {start,end,caption} from vo/timing.json.
Captions + audio handled here so all 5 share exact voice/caption sync."""
import json, math, os, subprocess, sys, time
from engines.motion_sites_v2 import *  # noqa: W,H,FPS,fonts,colours,helpers,finish,music
from PIL import Image, ImageDraw, ImageFont, ImageFilter

D = os.path.dirname(os.path.abspath(__file__))

def load_timing(wait=900):
    p = f"{D}/vo/timing.json"
    t0 = time.time()
    while not os.path.exists(p):
        if time.time() - t0 > wait: raise SystemExit("timing.json missing - Alia voice failed")
        time.sleep(10)
    j = json.load(open(p)); return j["sentences"], j["total"]

def beat_at(beats, t):
    for i, b in enumerate(beats):
        if t < b["end"] + 0.18: return i
    return len(beats) - 1

def draw_captions(img, t, beats, dark_bg=True, accent=ACCENT):
    """Word-by-word, low small, current word accent. y~1680, never hero zone."""
    cur = None
    for b in beats:
        if b["start"] - 0.05 <= t <= b["end"] + 0.12: cur = b; break
    if not cur: return img
    words = cur["caption"].split()
    # proportional word timing by char length
    weights = [len(w) + 2 for w in words]; tot = sum(weights)
    frac = clamp((t - cur["start"]) / max(0.01, cur["dur"]))
    acc = 0; active = len(words) - 1
    for i, wgt in enumerate(weights):
        acc += wgt / tot
        if frac <= acc: active = i; break
    # wrap into <=2 lines, font 44 bold
    font = F(BOLD_F, 44); d0 = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    lines = [[]]; 
    for i, w in enumerate(words):
        trial = " ".join(x[1] for x in lines[-1] + [(i, w)])
        if d0.textlength(trial, font=font) > 880 and lines[-1]: lines.append([])
        lines[-1].append((i, w))
    lh = 58; bh = len(lines) * lh + 36
    bw = max(d0.textlength(" ".join(w for _, w in ln), font=font) for ln in lines) + 64
    x0, y0 = (W - bw) / 2, 1690 - bh / 2
    pill = Image.new("RGBA", (int(bw) + 8, int(bh) + 8), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pill)
    pd.rounded_rectangle([4, 4, bw + 4, bh + 4], radius=34,
                         fill=(10, 10, 12, 205) if dark_bg else (250, 248, 243, 225))
    img.alpha_composite(pill, (int(x0) - 4, int(y0) - 4))
    d = ImageDraw.Draw(img)
    for li, ln in enumerate(lines):
        lw = d0.textlength(" ".join(w for _, w in ln), font=font)
        x = (W - lw) / 2; y = y0 + 18 + li * lh + lh / 2
        for i, w in ln:
            col = accent + (255,) if i == active else ((245, 243, 238, 255) if dark_bg else (22, 22, 24, 255))
            d.text((x, y), w, font=font, fill=col, anchor="lm")
            x += d0.textlength(w + " ", font=font)
    return img

def render(scene, out, root=220.0, events=None, dark_caption=True, accent=ACCENT, crf=17):
    beats, total = load_timing()
    if events is None:
        events = [(b["start"], "whoosh") for b in beats] + [(beats[-1]["start"] + 0.4, "ding")]
    mus = out + ".music.wav"; music(mus, total, root, events)
    voice = f"{D}/vo/alia_voice.wav"
    # duck music under voice via sidechain; voice constant level, normalize=0
    fc = ("[1:a]volume=0.55[m];[m][2:a]sidechaincompress=threshold=0.02:ratio=8:attack=5:release=250[duck];"
          "[2:a]volume=1.0[v];[duck][v]amix=inputs=2:normalize=0,alimiter=limit=0.95[a]")
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", mus, "-i", voice,
           "-filter_complex", fc, "-map", "0:v", "-map", "[a]",
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(crf), "-preset", "medium",
           "-c:a", "aac", "-b:a", "192k", "-t", f"{total:.3f}", out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    n = int(total * FPS)
    for i in range(n):
        t = i / FPS
        img = scene(t, beats, total)
        img = draw_captions(img, t, beats, dark_bg=dark_caption, accent=accent)
        p.stdin.write(finish(img, t).convert("RGB").tobytes())
        if i % 90 == 0: print(out, i, "/", n, flush=True)
    p.stdin.close(); p.wait()
    os.remove(mus); print(out, "rc", p.returncode, "total", total)

def stills(scene, out_prefix, dark_caption=True, accent=ACCENT):
    beats, total = load_timing()
    times = [b["start"] + b["dur"] * 0.55 for b in beats] + [total - 0.45]
    tiles = []
    for t in times:
        img = scene(t, beats, total)
        img = draw_captions(img, t, beats, dark_bg=dark_caption, accent=accent)
        tiles.append(finish(img, t).convert("RGB").resize((360, 640)))
    sheet = Image.new("RGB", (360 * 3, 640 * 2), (0, 0, 0))
    for i, tl in enumerate(tiles): sheet.paste(tl, ((i % 3) * 360, (i // 3) * 640))
    sheet.save(out_prefix + "-contact.jpg", quality=88)
    print(out_prefix + "-contact.jpg", "times", [round(t, 2) for t in times])
