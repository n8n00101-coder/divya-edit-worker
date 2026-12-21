#!/usr/bin/env python3
"""Clean Intro Edit renderer (free, code-only).

Reverse-engineered technique set from a vertical "WHO am i?" style
self-intro reel: solid colour background, blurred desaturated crowd
foreground layers with parallax, subject rising from behind the crowd,
focus pull (blur -> sharp), warm gold duotone subject grade, soft glow,
big condensed headline pop with overshoot easing, italic script accent
overlapping the headline, staggered right-aligned tagline reveal,
chromatic aberration (RGB split), film grain + vignette, slow push-in.

Full-screen main edit only. No dashboard / comment / chat framing.

Usage: python3 clean_intro.py config.json output.mp4
Assets: subject + crowd images shot/generated on a green screen
(solid #00FF00) are chroma-keyed in code. Transparent PNG cutouts
also work (alpha is used as-is).
"""
import json, math, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1080, 1920, 30

_HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = {
    "headline": "/usr/share/fonts/truetype/noto/NotoSansDisplay-CondensedBlack.ttf",
    # Bundled OFL script font (see assets/fonts/OFL-GreatVibes.txt): true
    # connected handwriting, not italic serif.
    "script":   os.path.join(_HERE, "..", "assets", "fonts", "GreatVibes-Regular.ttf"),
    "tagline":  "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
}

# ---------- easing ----------
def clamp01(x): return max(0.0, min(1.0, x))
def ease_out_cubic(x): x = clamp01(x); return 1 - (1 - x) ** 3
def ease_inout(x): x = clamp01(x); return x * x * (3 - 2 * x)
def ease_out_back(x, s=1.9):
    x = clamp01(x); return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2
def seg(t, a, b): return clamp01((t - a) / (b - a)) if b > a else 1.0

# ---------- image helpers ----------
def chroma_key(im):
    """Green-screen -> RGBA with despill. Transparent PNG passes through."""
    im = im.convert("RGBA")
    a = np.asarray(im).astype(np.float32)
    if (a[..., 3] < 250).mean() > 0.05:      # already has real alpha
        return im
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dom = g - np.maximum(r, b)
    alpha = 255.0 * (1.0 - np.clip((dom - 18) / 70.0, 0, 1))
    a[..., 1] = np.minimum(g, np.maximum(r, b) + 12)   # despill
    a[..., 3] = alpha
    out = Image.fromarray(a.astype(np.uint8), "RGBA")
    alpha_im = out.split()[3].filter(ImageFilter.GaussianBlur(1.2))
    out.putalpha(alpha_im)
    return out

def duotone_gold(im, strength=0.78):
    """Warm gold duotone: black-brown shadows, gold mids, pale highlights."""
    a = np.asarray(im.convert("RGBA")).astype(np.float32)
    lum = (0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]) / 255.0
    stops = np.array([[16, 9, 3], [132, 80, 8], [232, 168, 36], [255, 218, 112]], np.float32)
    pos = np.array([0.0, 0.35, 0.68, 1.0])
    duo = np.stack([np.interp(lum, pos, stops[:, c]) for c in range(3)], -1)
    a[..., :3] = a[..., :3] * (1 - strength) + duo * strength
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")

def gradient_map_grade(im, stops, pos, blue_clamp=8):
    """Measured subject grade (reel DhGEUAeNW1B): extreme saturated
    orange-yellow gradient map, NOT a soft duotone blend. Skin sampled
    from original: shadow (72,46,4), mid (153,102,4), highlight
    (185,129,4) — hue 37-41, saturation 0.94-0.98, blue channel ~0-7
    at every level. Full gradient map (strength 1.0) + blue clamp."""
    a = np.asarray(im.convert("RGBA")).astype(np.float32)
    lum = (0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]) / 255.0
    stops = np.array(stops, np.float32); pos = np.array(pos, np.float32)
    a[..., :3] = np.stack([np.interp(lum, pos, stops[:, c]) for c in range(3)], -1)
    a[..., 2] = np.minimum(a[..., 2], blue_clamp)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")

def desat_dark(im, darken=0.72):
    a = np.asarray(im.convert("RGBA")).astype(np.float32)
    lum = 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]
    grey = lum * darken
    a[..., 0], a[..., 1], a[..., 2] = grey * 0.94, grey * 0.97, grey * 1.10  # cool tint
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")

def chromatic(im, shift=4):
    """RGB split: red channel left, blue channel right."""
    a = np.asarray(im.convert("RGBA")).copy()
    a[..., 0] = np.roll(a[..., 0], -shift, axis=1)
    a[..., 2] = np.roll(a[..., 2], shift, axis=1)
    return Image.fromarray(a, "RGBA")

def text_layer(text, font_path, size, color, tracking=0, gradient=None):
    font = ImageFont.truetype(font_path, size)
    tmp = Image.new("RGBA", (10, 10)); d = ImageDraw.Draw(tmp)
    bbox = d.textbbox((0, 0), text, font=font)
    w = bbox[2] - bbox[0] + tracking * max(0, len(text) - 1) + 40
    h = bbox[3] - bbox[1] + 40
    im = Image.new("RGBA", (int(w), int(h)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x = 20 - bbox[0]
    for ch in text:
        d.text((x, 20 - bbox[1]), ch, font=font, fill=color + (255,))
        x += d.textlength(ch, font=font) + tracking
    if gradient:  # vertical colour gradient clipped to glyph alpha
        top, bot = [np.array(c, np.float32) for c in gradient]
        yy = np.linspace(0, 1, im.height, dtype=np.float32)[:, None, None]
        grad = (top[None, None, :] * (1 - yy) + bot[None, None, :] * yy)
        grad = np.repeat(grad, im.width, axis=1)
        a = np.asarray(im).astype(np.float32)
        a[..., :3] = grad
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    return im

def paste_alpha(base, layer, x, y, opacity=1.0):
    if opacity <= 0: return
    if opacity < 1.0:
        layer = layer.copy()
        layer.putalpha(layer.split()[3].point(lambda v: int(v * opacity)))
    base.alpha_composite(layer, (int(x), int(y)))

def scale_layer(layer, s):
    if abs(s - 1) < 0.001: return layer
    return layer.resize((max(1, int(layer.width * s)), max(1, int(layer.height * s))),
                        Image.LANCZOS)

# ---------- audio: soft pad + whoosh + pops, constant level ----------
def make_audio(path, dur, beats):
    sr = 44100; n = int(sr * dur); t = np.arange(n) / sr
    mix = np.zeros(n, np.float32)
    for f, g in [(110, .16), (164.8, .10), (220, .12), (329.6, .06)]:  # A-minor pad
        env = np.minimum(1, t / 0.8) * np.minimum(1, (dur - t) / 0.8)
        mix += g * env * np.sin(2 * np.pi * f * t)
    rng = np.random.default_rng(7)
    def whoosh(t0, length=0.45, gain=0.20):
        i0, m = int(t0 * sr), int(length * sr)
        noise = rng.standard_normal(m).astype(np.float32)
        k = np.ones(240, np.float32) / 240
        noise = np.convolve(noise, k, "same")
        env = np.sin(np.pi * np.arange(m) / m) ** 2
        mix[i0:i0 + m] += gain * env * noise / (np.abs(noise).max() + 1e-6)
    def pop(t0, gain=0.30):
        i0, m = int(t0 * sr), int(0.09 * sr)
        tt = np.arange(m) / sr
        mix[i0:i0 + m] += gain * np.exp(-tt * 55) * np.sin(2 * np.pi * (620 - 2600 * tt) * tt)
    whoosh(beats["rise"][0]); pop(beats["headline"][0])
    pop(beats["script"][0], .24)
    for i in range(3): pop(beats["tagline"] + i * 0.25, .16)
    mix = np.clip(mix / (np.abs(mix).max() + 1e-6) * 0.82, -1, 1)
    stereo = np.stack([mix, mix], 1)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((stereo * 32767).astype(np.int16).tobytes())

# ---------- main render ----------
def render(cfg, out_path):
    dur = cfg.get("duration", 8.0)
    bg = tuple(cfg.get("bg_color", [5, 24, 102]))
    beats = {"rise": (0.3, 1.7), "focus": (0.9, 2.1), "headline": (1.7, 2.25),
             "script": (2.35, 2.95), "tagline": 3.05, "push": (4.6, dur)}
    beats.update({k: tuple(v) if isinstance(v, list) else v
                  for k, v in cfg.get("beats", {}).items()})

    base_dir = cfg.get("_dir", ".")
    def load(p): return Image.open(os.path.join(base_dir, p))

    # subject: key -> gold duotone -> size
    subj_raw = load(cfg["subject_image"])
    if cfg.get("subject_crop"):  # [left, top, right, bottom] fractions
        l, tp, r, bt = cfg["subject_crop"]
        subj_raw = subj_raw.crop((int(subj_raw.width * l), int(subj_raw.height * tp),
                                  int(subj_raw.width * r), int(subj_raw.height * bt)))
    subj = duotone_gold(chroma_key(subj_raw), cfg.get("duotone_strength", 0.96))
    sw = cfg.get("subject_width", 720)
    subj = subj.resize((sw, int(subj.height * sw / subj.width
                                * cfg.get("subject_y_scale", 1.0))), Image.LANCZOS)
    bf = cfg.get("subject_bottom_feather", 0.20)   # chest melts into crowd
    if bf:
        a = np.asarray(subj).astype(np.float32)
        start = int(subj.height * (1 - bf))
        ramp = np.ones(subj.height, np.float32)
        ramp[start:] = np.clip(1 - (np.arange(subj.height - start)
                               / max(1, subj.height - start)), 0, 1) ** 1.3
        a[..., 3] *= ramp[:, None]
        side = max(1, int(subj.width * 0.05))    # feather cropped arm edges
        sramp = np.clip(np.minimum(np.arange(subj.width),
                        subj.width - 1 - np.arange(subj.width)) / side, 0, 1)
        a[..., 3] *= sramp[None, :]
        subj = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    subj_blur = subj.filter(ImageFilter.GaussianBlur(16))
    # glow silhouette behind subject
    glow = Image.new("RGBA", subj.size, (0, 0, 0, 0))
    glow.putalpha(subj.split()[3].filter(ImageFilter.GaussianBlur(26)))
    ga = np.asarray(glow).astype(np.float32)
    ga[..., 0], ga[..., 1], ga[..., 2] = 255, 205, 110
    ga[..., 3] *= cfg.get("glow_strength", 0.14)
    glow = Image.fromarray(ga.astype(np.uint8), "RGBA")

    # crowd: two depth layers (back = smaller/higher/less blur, front = bigger/lower/more blur)
    crowd_raw = desat_dark(chroma_key(load(cfg["crowd_image"])), cfg.get("crowd_darken", 0.85))
    # crop empty top (green area) so heads sit at the layer top edge
    if cfg.get("crowd_crop"):  # [left, top, right, bottom] fractions
        l, tp, r, bt = cfg["crowd_crop"]
        crowd_raw = crowd_raw.crop((int(crowd_raw.width * l), int(crowd_raw.height * tp),
                                    int(crowd_raw.width * r), int(crowd_raw.height * bt)))
    else:
        crowd_raw = crowd_raw.crop((0, int(crowd_raw.height * cfg.get("crowd_crop_top", 0.36)),
                                    crowd_raw.width, crowd_raw.height))
    def crowd_layer(width, blur):
        c = crowd_raw.resize((width, int(crowd_raw.height * width / crowd_raw.width)),
                             Image.LANCZOS)
        c = c.filter(ImageFilter.GaussianBlur(blur))
        a = np.asarray(c).astype(np.float32)      # feather top edge into bg
        feather = max(1, int(c.height * 0.15))
        ramp = np.clip(np.arange(c.height) / feather, 0, 1) ** 1.5
        a[..., 3] *= ramp[:, None]
        return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    crowd_back = crowd_layer(cfg.get("crowd_back_width", 1650), cfg.get("crowd_back_blur", 7))
    crowd_front = crowd_layer(cfg.get("crowd_front_width", 2350), cfg.get("crowd_front_blur", 16))

    # text layers (chromatic aberration baked in)
    headline = text_layer(cfg.get("headline", "WHO"), FONTS["headline"],
                          cfg.get("headline_size", 420), (255, 255, 255), tracking=2)
    xs = cfg.get("headline_x_scale", 0.60)   # tall narrow condensed look
    headline = headline.resize((int(headline.width * xs), headline.height), Image.LANCZOS)
    headline = chromatic(headline, shift=cfg.get("aberration", 2))
    script = chromatic(text_layer(cfg.get("script_accent", "am i?"), FONTS["script"],
                                  cfg.get("script_size", 165),
                                  tuple(cfg.get("script_color", [255, 140, 10])),
                                  gradient=[(255, 190, 30), (240, 90, 5)]),
                       shift=cfg.get("aberration", 2))
    tag_layers = [chromatic(text_layer(line, FONTS["tagline"],
                                       cfg.get("tagline_size", 42), (255, 255, 255)),
                            shift=1)
                  for line in cfg.get("tagline_lines", [])]

    # vignette (precomputed multiplier)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dist = np.sqrt(((xx - W / 2) / (W * 0.72)) ** 2 + ((yy - H / 2) / (H * 0.62)) ** 2)
    vignette = np.clip(1.04 - 0.58 * np.clip(dist - 0.50, 0, None) ** 1.6, 0.40, 1.0)

    rng = np.random.default_rng(11)
    subj_x = (W - subj.width) // 2 + cfg.get("subject_x_offset", 0)
    subj_y_final = cfg.get("subject_y", 760)          # top of subject at rest
    subj_y_start = subj_y_final + cfg.get("rise_distance", 560)

    preview_t = cfg.get("_preview_t")
    frames = int(dur * FPS)
    proc = None if preview_t is not None else subprocess.Popen(
        ["ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
         "-r", str(FPS), "-i", "-", "-i", "/tmp/clean_intro_audio.wav",
         "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "192k", "-shortest", out_path],
        stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if preview_t is None:
        make_audio("/tmp/clean_intro_audio.wav", dur, beats)

    for i in ([0] if preview_t is not None else range(frames)):
        t = preview_t if preview_t is not None else i / FPS
        frame = Image.new("RGBA", (W, H), bg + (255,))
        # subtle radial light behind subject
        # back crowd (parallax drift left, gentle bob)
        drift_b = int(-14 * ease_inout(seg(t, 0, dur)) + 4 * math.sin(t * 0.7))
        paste_alpha(frame, crowd_back, (W - crowd_back.width) // 2 + drift_b,
                    cfg.get("crowd_back_y", 1300) + int(5 * math.sin(t * 0.9)))
        # subject rise + focus pull + glow
        rise = ease_out_cubic(seg(t, *beats["rise"]))
        sy = subj_y_start + (subj_y_final - subj_y_start) * rise
        focus = ease_inout(seg(t, *beats["focus"]))
        breathe = 1.0 + 0.006 * math.sin(t * 1.4)   # never fully frozen
        s_layer = scale_layer(subj, breathe); sb_layer = scale_layer(subj_blur, breathe)
        sx_off = subj_x - (s_layer.width - subj.width) // 2
        sy_off = sy - (s_layer.height - subj.height) // 2
        paste_alpha(frame, glow, subj_x, sy, opacity=rise)
        paste_alpha(frame, sb_layer, sx_off, sy_off)
        paste_alpha(frame, s_layer, sx_off, sy_off, opacity=focus)
        # front crowd (parallax drift right, more blur = nearer camera)
        drift_f = int(20 * ease_inout(seg(t, 0, dur)) + 6 * math.sin(t * 0.6 + 1.3))
        paste_alpha(frame, crowd_front, (W - crowd_front.width) // 2 + drift_f,
                    cfg.get("crowd_front_y", 1410) + int(7 * math.sin(t * 0.8 + 0.6)))
        # headline pop with overshoot
        hp = seg(t, *beats["headline"])
        if hp > 0:
            s = 0.55 + 0.45 * ease_out_back(hp)
            layer = scale_layer(headline, s)
            hx = cfg.get("headline_x", 140) + (headline.width - layer.width) // 2
            hy = cfg.get("headline_y", 170) + (headline.height - layer.height) // 2
            paste_alpha(frame, layer, hx, hy, opacity=clamp01(hp * 3))
        # script accent: slides in overlapping headline, slight settle rotation
        sp = seg(t, *beats["script"])
        if sp > 0:
            e = ease_out_cubic(sp)
            layer = script.rotate(3 + 4 * (1 - e), resample=Image.BICUBIC, expand=True)
            sx = cfg.get("script_x", 300) + int(70 * (1 - e))
            sy2 = cfg.get("script_y", 430) + int(26 * (1 - e))
            paste_alpha(frame, layer, sx, sy2, opacity=e)
        # tagline lines: staggered fade + rise, right-aligned
        for j, layer in enumerate(tag_layers):
            lp = ease_out_cubic(seg(t, beats["tagline"] + j * 0.25,
                                    beats["tagline"] + j * 0.25 + 0.45))
            if lp > 0:
                tx = cfg.get("tagline_right_x", 950) - layer.width
                ty = cfg.get("tagline_y", 478) + j * cfg.get("tagline_line_h", 74) \
                     + int(26 * (1 - lp))
                paste_alpha(frame, layer, tx, ty, opacity=lp)
        # slow push-in on hold
        push = 1.0 + 0.045 * ease_inout(seg(t, *beats["push"]))
        if push > 1.001:
            big = frame.resize((int(W * push), int(H * push)), Image.LANCZOS)
            x0, y0 = (big.width - W) // 2, (big.height - H) // 2
            frame = big.crop((x0, y0, x0 + W, y0 + H))
        # grain + vignette + faint whole-frame chromatic fringe
        frame = frame.filter(ImageFilter.GaussianBlur(0.7))  # filmic softness
        a = np.asarray(frame.convert("RGB")).astype(np.float32)
        a[..., 0] = np.roll(a[..., 0], -1, axis=1)
        a[..., 2] = np.roll(a[..., 2], 1, axis=1)
        a *= vignette[..., None]
        a += rng.normal(0, cfg.get("grain", 3.4), (H, W, 1)).astype(np.float32)
        if preview_t is not None:
            Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(out_path)
        else:
            proc.stdin.write(np.clip(a, 0, 255).astype(np.uint8).tobytes())
    if proc is not None:
        proc.stdin.close(); proc.wait()
    print(f"wrote {out_path} ({dur}s, {W}x{H})")

# ---------- as-it-is recreation mode (measured cut table, see CUTS.md) ----------
def _lerp_keys(t, keys):
    if t <= keys[0][0]: return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * ease_inout(seg(t, t0, t1))
    return keys[-1][1]

def make_audio_asitis(path, dur):
    """Recreated bed matching original beat shape (not the original track):
    in 0.2, hits 0.4/1.45/3.15/4.4, dip 3.9-4.2, fade 6.5-8."""
    sr = 44100; n = int(sr * dur); t = np.arange(n) / sr
    mix = np.zeros(n, np.float32)
    env = np.clip((t - 0.15) / 0.3, 0, 1) * np.clip((dur - t) / 1.6, 0, 1)
    dip = 1 - 0.75 * np.exp(-((t - 4.05) / 0.22) ** 2)
    for f, g in [(87.3, .20), (130.8, .12), (174.6, .13), (261.6, .07), (349.2, .05)]:
        mix += g * env * dip * np.sin(2 * np.pi * f * t)
    def kick(t0, gain=0.55):
        i0, m = int(t0 * sr), int(0.28 * sr); tt = np.arange(m) / sr
        mix[i0:i0+m] += gain * np.exp(-tt * 14) * np.sin(2*np.pi*(120-260*tt)*tt)
    def hit(t0, gain=0.4):
        i0, m = int(t0 * sr), int(0.35 * sr); tt = np.arange(m) / sr
        mix[i0:i0+m] += gain * np.exp(-tt*10) * np.sin(2*np.pi*523*tt)
        kick(t0, gain*1.2)
    for bt in [0.4, 1.05, 1.7, 2.35, 3.0, 4.4, 5.05, 5.7, 6.35]:
        kick(bt, 0.42)
    for bt in [0.4, 1.45, 3.15, 4.4, 5.1, 5.9]:
        hit(bt, 0.34)
    rng = np.random.default_rng(3)
    for t0 in [1.25, 2.95, 4.2]:  # riser whooshes into flashes
        i0, m = int(t0*sr), int(0.3*sr)
        noise = np.convolve(rng.standard_normal(m).astype(np.float32),
                            np.ones(160, np.float32)/160, "same")
        mix[i0:i0+m] += 0.22 * (np.arange(m)/m)**2 * noise/(np.abs(noise).max()+1e-6)
    mix = np.clip(mix/(np.abs(mix).max()+1e-6)*0.85, -1, 1)
    stereo = np.stack([mix, mix*0.97], 1)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((stereo*32767).astype(np.int16).tobytes())

def render_asitis(cfg, out_path):
    dur = cfg.get("duration", 8.0)
    base_dir = cfg.get("_dir", ".")
    def load(p): return Image.open(os.path.join(base_dir, p))
    # subject
    subj_raw = load(cfg["subject_image"])
    if cfg.get("subject_crop"):
        l, tp, r, bt = cfg["subject_crop"]
        subj_raw = subj_raw.crop((int(subj_raw.width*l), int(subj_raw.height*tp),
                                  int(subj_raw.width*r), int(subj_raw.height*bt)))
    grade = cfg.get("grade")
    subj_keyed = chroma_key(subj_raw)
    sw = cfg.get("subject_width", 760)
    def make_subject(stops):
        if grade:  # measured gradient-map grade, see gradient_map_grade
            s = gradient_map_grade(subj_keyed, stops, grade["pos"],
                                   grade.get("blue_clamp", 8))
        else:
            s = duotone_gold(subj_keyed, cfg.get("duotone_strength", 0.98))
        s = s.resize((sw, int(s.height*sw/s.width*cfg.get("subject_y_scale", 1.0))),
                     Image.LANCZOS)
        a = np.asarray(s).astype(np.float32)  # bottom feather into crowd
        start = int(s.height*0.82)
        ramp = np.ones(s.height, np.float32)
        ramp[start:] = np.clip(1-(np.arange(s.height-start)/max(1, s.height-start)), 0, 1)**1.3
        a[..., 3] *= ramp[:, None]
        s = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
        inv = np.asarray(s).copy()  # negative subject for invert flashes
        inv[..., :3] = 255 - inv[..., :3]
        return s, s.filter(ImageFilter.GaussianBlur(13)), Image.fromarray(inv, "RGBA")
    # Time-varying grade (measured on original): early phase darker/deeper
    # orange (skin mid ~(133,79,2) hue 35 at 0.8-5.6s), final phase brighter
    # yellow-orange (mid ~(159,107,4) hue 40 at 7.9s); transition ~5.6-6.8s.
    # grade.early_stops -> grade.stops (final), factor keyframed by grade.keys
    # [[t, factor], ...]. Variants cached at 1/20 factor steps.
    grade_keys = [(float(k[0]), float(k[1])) for k in grade.get("keys", [])] if grade else []
    _subj_cache = {}
    def subject_at(t):
        if not grade or not grade.get("early_stops") or not grade_keys:
            stops = grade["stops"] if grade else None
            key = "final"
        else:
            f = clamp01(_lerp_keys(t, grade_keys))
            key = round(f*20)
            f = key/20
            early = np.array(grade["early_stops"], np.float32)
            final = np.array(grade["stops"], np.float32)
            stops = (early*(1-f) + final*f).tolist()
        if key not in _subj_cache:
            _subj_cache[key] = make_subject(stops)
        return _subj_cache[key]
    subj, subj_blur, subj_inv = subject_at(0)
    glow = Image.new("RGBA", subj.size, (0, 0, 0, 0))
    glow.putalpha(subj.split()[3].filter(ImageFilter.GaussianBlur(24)))
    ga = np.asarray(glow).astype(np.float32)
    ga[..., 0], ga[..., 1], ga[..., 2] = 255, 205, 110
    ga[..., 3] *= cfg.get("glow_strength", 0.08)
    glow = Image.fromarray(ga.astype(np.uint8), "RGBA")
    # crowd with visible faces: two layers
    crowd_raw = desat_dark(chroma_key(load(cfg["crowd_image"])), cfg.get("crowd_darken", 0.9))
    if cfg.get("crowd_crop"):
        l, tp, r, bt = cfg["crowd_crop"]
        crowd_raw = crowd_raw.crop((int(crowd_raw.width*l), int(crowd_raw.height*tp),
                                    int(crowd_raw.width*r), int(crowd_raw.height*bt)))
    def crowd_layer(width, blur):
        c = crowd_raw.resize((width, int(crowd_raw.height*width/crowd_raw.width)), Image.LANCZOS)
        c = c.filter(ImageFilter.GaussianBlur(blur))
        aa = np.asarray(c).astype(np.float32)
        feather = max(1, int(c.height*0.16))
        aa[..., 3] *= (np.clip(np.arange(c.height)/feather, 0, 1)**1.5)[:, None]
        return Image.fromarray(np.clip(aa, 0, 255).astype(np.uint8), "RGBA")
    crowd_back = crowd_layer(cfg.get("crowd_back_width", 1500), cfg.get("crowd_back_blur", 5))
    crowd_front = crowd_layer(cfg.get("crowd_front_width", 1900), cfg.get("crowd_front_blur", 10))
    # text
    headline = text_layer(cfg.get("headline", "WHO"), FONTS["headline"],
                          cfg.get("headline_size", 380), (255, 255, 255), tracking=2)
    headline = headline.resize((int(headline.width*cfg.get("headline_x_scale", 0.48)),
                                headline.height), Image.LANCZOS)
    headline = chromatic(headline, shift=cfg.get("aberration", 2))
    # bolder script: Pacifico if configured
    script_font = os.path.join(_HERE, "..", "assets", "fonts",
                               cfg.get("script_font", "Pacifico-Regular.ttf"))
    script = chromatic(text_layer(cfg.get("script_accent", "am i?"), script_font,
                                  cfg.get("script_size", 150),
                                  tuple(cfg.get("script_color", [255, 140, 10])),
                                  gradient=[(255, 200, 40), (245, 95, 5)]),
                       shift=cfg.get("aberration", 2))
    script_pink = chromatic(text_layer(cfg.get("script_accent", "am i?"), script_font,
                                       cfg.get("script_size", 150), (255, 90, 200)),
                            shift=3)
    tag_layers = [chromatic(text_layer(line, FONTS["tagline"],
                                       cfg.get("tagline_size", 42), (255, 255, 255)), shift=1)
                  for line in cfg.get("tagline_lines", [])]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dist = np.sqrt(((xx-W/2)/(W*0.72))**2 + ((yy-H/2)/(H*0.62))**2)
    vignette = np.clip(1.04-0.58*np.clip(dist-0.50, 0, None)**1.6, 0.40, 1.0)
    rng = np.random.default_rng(11)
    subj_x = (W-subj.width)//2 + cfg.get("subject_x_offset", 0)
    subj_y = cfg.get("subject_y", 760)
    preview_t = cfg.get("_preview_t")
    proc = None
    if preview_t is None:
        make_audio_asitis("/tmp/clean_intro_audio.wav", dur)
        proc = subprocess.Popen(
            ["ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
             "-r", str(FPS), "-i", "-", "-i", "/tmp/clean_intro_audio.wav",
             "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "192k", "-shortest", out_path],
            stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # measured keyframes: camera scale, camera y-shift, subject rise offset,
    # subject blur 0..1, bg brightness
    cam_s = [(0,1.04),(0.35,1.08),(1.2,1.16),(1.5,1.25),(2.9,1.20),(3.15,1.29),
             (3.85,1.18),(4.35,1.22),(4.42,1.40),(5.1,1.14),(6.1,1.08),(8,1.0)]
    cam_y = [(0,60),(1.2,40),(1.5,-30),(3.85,-10),(4.42,120),(5.1,30),(8,0)]
    rise_y = [(0,740),(0.35,190),(0.8,45),(1.2,0),(8,0)]
    blur_k = [(0,0),(1.2,0),(1.5,1),(4.35,1),(4.5,0),(8,0)]
    bright_k = [(0,1.0),(1.2,1.0),(1.45,1.35),(1.8,1.08),(2.9,1.05),(3.15,1.45),
                (3.6,1.08),(4.35,1.3),(4.5,1.12),(5.1,1.0),(6.1,0.95),(8,0.86)]
    for i in ([0] if preview_t is not None else range(int(dur*FPS))):
        t = preview_t if preview_t is not None else i/FPS
        bgv = _lerp_keys(t, [(0,1.15),(1.5,1.25),(4.4,1.2),(6.1,0.95),(8,0.62)])
        bg = tuple(min(255, int(c*bgv)) for c in cfg.get("bg_color", [8, 42, 165]))
        frame = Image.new("RGBA", (W, H), bg+(255,))
        paste_alpha(frame, crowd_back, (W-crowd_back.width)//2 + int(6*math.sin(t*0.7)),
                    cfg.get("crowd_back_y", 1270))
        sy = subj_y + _lerp_keys(t, rise_y)
        blur_amt = _lerp_keys(t, blur_k)
        invert = (0.07 < t < 0.18) or (0.23 < t < 0.33) or (5.9 < t < 6.06)
        subj_t, subj_blur_t, subj_inv_t = subject_at(t)
        paste_alpha(frame, glow, subj_x, sy)
        if invert:
            paste_alpha(frame, subj_inv_t, subj_x, sy)
        else:
            paste_alpha(frame, subj_blur_t, subj_x, sy)
            paste_alpha(frame, subj_t, subj_x, sy, opacity=1-blur_amt)
        paste_alpha(frame, crowd_front, (W-crowd_front.width)//2 + int(8*math.sin(t*0.6+1)),
                    cfg.get("crowd_front_y", 1390))
        # orange bar glitch 5.22-5.34 behind script
        if 5.22 < t < 5.34:
            d = ImageDraw.Draw(frame)
            d.rectangle([55, cfg.get("script_y", 445)+55, 330, cfg.get("script_y", 445)+115],
                        fill=(245, 150, 30, 255))
        # WHO + script: in 1.35-1.75, pink script while settling/glitching
        text_in = ease_out_cubic(seg(t, 1.35, 1.75))
        if text_in > 0:
            grow = 0.8 + 0.2*text_in
            layer = scale_layer(headline, grow)
            hx = cfg.get("headline_x", 200) + (headline.width-layer.width)//2
            hy = cfg.get("headline_y", 205) + (headline.height-layer.height)//2 \
                 - int(40*(1-text_in))
            paste_alpha(frame, layer, hx, hy, opacity=text_in)
            pink = (t < 1.85) or (2.95 < t < 3.35) or (4.38 < t < 4.62)
            sl = script_pink if pink else script
            sl = sl.rotate(3, resample=Image.BICUBIC, expand=True)
            paste_alpha(frame, sl, cfg.get("script_x", 300), cfg.get("script_y", 445),
                        opacity=ease_out_cubic(seg(t, 1.5, 1.9)))
        # tagline: streak in 3.22-3.6 from right
        for j, layer in enumerate(tag_layers):
            lp = ease_out_cubic(seg(t, 3.22+j*0.07, 3.55+j*0.07))
            if lp > 0:
                tx = cfg.get("tagline_right_x", 895)-layer.width + int(260*(1-lp))
                ty = cfg.get("tagline_y", 540)+j*cfg.get("tagline_line_h", 50)
                paste_alpha(frame, layer, tx, ty, opacity=lp)
        # invert inset glitch rectangles
        for (a0, a1, rx) in [(5.08, 5.19, 640), (5.38, 5.49, 90)]:
            if a0 < t < a1:
                box = frame.crop((rx, 980, rx+300, 1400)).convert("RGB")
                inv_box = Image.fromarray(255-np.asarray(box))
                frame.paste(inv_box, (rx, 980))
        # camera zoom about centre + y shift
        s = _lerp_keys(t, cam_s); yoff = _lerp_keys(t, cam_y)
        if abs(s-1) > 0.001 or abs(yoff) > 1:
            big = frame.resize((int(W*s), int(H*s)), Image.LANCZOS)
            x0 = (big.width-W)//2; y0 = int((big.height-H)//2 + yoff*s)
            y0 = max(0, min(big.height-H, y0))
            frame = big.crop((x0, y0, x0+W, y0+H))
        frame = frame.filter(ImageFilter.GaussianBlur(0.7))
        arr = np.asarray(frame.convert("RGB")).astype(np.float32)
        arr[..., 0] = np.roll(arr[..., 0], -1, axis=1)
        arr[..., 2] = np.roll(arr[..., 2], 1, axis=1)
        arr *= (_lerp_keys(t, bright_k) * vignette)[..., None]
        arr += rng.normal(0, cfg.get("grain", 3.4), (H, W, 1)).astype(np.float32)
        if preview_t is not None:
            Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(out_path)
        else:
            proc.stdin.write(np.clip(arr, 0, 255).astype(np.uint8).tobytes())
    if proc is not None:
        proc.stdin.close(); proc.wait()
    print(f"wrote {out_path} ({dur}s, {W}x{H}) asitis")

if __name__ == "__main__":
    cfg = json.load(open(sys.argv[1]))
    cfg["_dir"] = os.path.dirname(os.path.abspath(sys.argv[1]))
    if len(sys.argv) > 3 and sys.argv[3] == "--preview":
        cfg["_preview_t"] = float(sys.argv[4])   # single frame PNG, fast QC
    (render_asitis if cfg.get("mode")=="asitis" else render)(cfg, sys.argv[2])
