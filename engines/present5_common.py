#!/usr/bin/env python3
"""Shared helpers for present5: 5 FUNDAMENTALLY different presentation
concepts (Ajju Dec 20: shape change != style change). Same Alia audio/script.
Captions: max 4 words, small pill, rise animation, active word accent."""
import json, math, os, subprocess, sys
from engines.motion_sites_v2 import *  # noqa  W,H,FPS,fonts,eo,eio,spring,seg,clamp,lerp,finish,music,make_bg,text_layer,paste_c,paste_reveal,paste_spring,micro,fit_size,shadow_layer,set_alpha,inr
from PIL import Image, ImageDraw, ImageFilter

D = os.path.dirname(os.path.abspath(__file__))

def load_timing():
    j = json.load(open(f"{D}/vo/timing.json")); return j["sentences"], j["total"]

def beat_at(beats, t):
    for i, b in enumerate(beats):
        if t < b["end"] + 0.18: return i
    return len(beats) - 1

def mix(a, b, x): return tuple(int(lerp(a[i], b[i], x)) for i in range(3))

def rr(d, box, r, **kw): d.rounded_rectangle(box, radius=r, **kw)

def soft_shadow(w, h, r=40, alpha=120, blur=30, tint=(0, 0, 0)):
    pad = blur * 3
    img = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([pad, pad, pad + w, pad + h], radius=r, fill=tint + (alpha,))
    return img.filter(ImageFilter.GaussianBlur(blur))

def paste_shadow(base, cx, cy, w, h, r=40, alpha=110, blur=30, tint=(0, 0, 0), dy=26):
    sh = soft_shadow(int(w), int(h), r, alpha, blur, tint)
    base.alpha_composite(sh, (int(cx - sh.width / 2), int(cy - sh.height / 2 + dy)))

def draw_captions(img, t, beats, y=1740, dark_pill=True, accent=ACCENT):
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
    cfrac = sum(weights[:base]) / tot
    cstart = cur["start"] + cfrac * cur["dur"]
    rise = eo(seg(t, cstart, cstart + 0.22))
    font = F(BOLD_F, 40); d0 = ImageDraw.Draw(Image.new("RGBA", (8, 8)))
    text = " ".join(chunk)
    bw = d0.textlength(text, font=font) + 56; bh = 84
    x0, y0 = (W - bw) / 2, y - bh / 2 + (1 - rise) * 26
    pill = Image.new("RGBA", (int(bw) + 8, int(bh) + 8), (0, 0, 0, 0))
    pd = ImageDraw.Draw(pill)
    pd.rounded_rectangle([4, 4, bw + 4, bh + 4], radius=32,
                         fill=(10, 10, 12, 208) if dark_pill else (250, 248, 243, 228))
    img.alpha_composite(set_alpha(pill, rise), (int(x0) - 4, int(y0) - 4))
    d = ImageDraw.Draw(img)
    lw = d0.textlength(text, font=font)
    x = (W - lw) / 2
    for j, w in enumerate(chunk):
        col = accent + (255,) if base + j == active else \
            ((245, 243, 238, 255) if dark_pill else (22, 22, 24, 255))
        d.text((x, y0 + bh / 2), w, font=font, fill=col, anchor="lm")
        x += d0.textlength(w + " ", font=font)
    return img

def render(scene, key, root, caption_y=1740, dark_pill=True, accent=ACCENT):
    beats, total = load_timing()
    out = os.path.join(D, key + ".mp4")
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
        img = scene(t, beats, total)
        img = draw_captions(img, t, beats, y=caption_y, dark_pill=dark_pill, accent=accent)
        p.stdin.write(finish(img, t).convert("RGB").tobytes())
        if i % 120 == 0: print(out, i, "/", n, flush=True)
    p.stdin.close(); p.wait()
    if os.path.exists(mus): os.remove(mus)
    print(out, "rc", p.returncode, flush=True)

def stills(scene, key, caption_y=1740, dark_pill=True, accent=ACCENT):
    beats, total = load_timing()
    times = [b["start"] + b["dur"] * 0.55 for b in beats] + [total - 0.45]
    tiles = []
    for t in times:
        img = scene(t, beats, total)
        img = draw_captions(img, t, beats, y=caption_y, dark_pill=dark_pill, accent=accent)
        tiles.append(finish(img, t).convert("RGB").resize((360, 640)))
    sheet = Image.new("RGB", (360 * 4, 640 * 2), (0, 0, 0))
    for i, tl in enumerate(tiles[:8]):
        sheet.paste(tl, ((i % 4) * 360, (i // 4) * 640))
    sheet.save(os.path.join(D, key + "-contact.jpg"), quality=88)
    print(key, "contact", [round(t, 2) for t in times], flush=True)

def cli(scene, key, root, caption_y=1740, dark_pill=True, accent=ACCENT):
    mode = sys.argv[1] if len(sys.argv) > 1 else "stills"
    if mode == "render": render(scene, key, root, caption_y, dark_pill, accent)
    else: stills(scene, key, caption_y, dark_pill, accent)
