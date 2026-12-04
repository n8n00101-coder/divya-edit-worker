"""Hark-format film renderer — Julie's hands for graphic-beat
films (2026-11-29). Renders a Hark-format plan (persistent top
title, glass card graphic beats, karaoke captions, footer) over
moving background footage, with subject-aware caption placement
(layout_brain), per-beat SFX, ducked music, and loudness
mastering to the Hark corpus median (-14.1 LUFS, TP <= -1.4).

Deterministic: same plan + words + voice + clips -> same film.
Workspace-confined through the tool wrapper. Lazy failures are
honest FAILED results, never crashes.
"""
import json, math, os, random, re, subprocess, sys

W, H, FPS = 1080, 1920, 24
YEL = (255, 196, 0); RED = (255, 59, 48); WHI = (255, 255, 255)
BLK = (10, 10, 10); GRY = (150, 150, 150)


_FONT_CACHE = {}


def _font(sz, bold=True):
    # Cached (best-method 2026-12-04): reloading the truetype
    # face per text draw was a major per-frame render cost.
    key = int(sz)
    f = _FONT_CACHE.get(key)
    if f is None:
        from PIL import ImageFont
        here = os.path.dirname(os.path.abspath(__file__))
        anton = os.path.join(here, "Anton.ttf")
        dej = "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf"
        path = anton if os.path.exists(anton) else dej
        f = ImageFont.truetype(path, key)
        _FONT_CACHE[key] = f
    return f


def _text_c(d, cx, y, s, font, fill, glow=None):
    bb = d.textbbox((0, 0), s, font=font)
    tw = bb[2] - bb[0]
    if glow:
        for dx, dy in [(4, 0), (-4, 0), (0, 4), (0, -4),
                       (3, 3), (-3, -3)]:
            d.text((cx - tw / 2 + dx, y + dy), s, font=font,
                   fill=glow)
    d.text((cx - tw / 2, y), s, font=font, fill=fill)
    return tw


def _fit_font(d, s, size, max_w=880):
    """Shrink-to-fit: label text never clips at the card edge
    (best-method 2026-12-04 frame defect: '...LIGHTING UP PAI')."""
    sz = int(size)
    while sz > 24:
        f = _font(sz)
        bb = d.textbbox((0, 0), str(s), font=f)
        if bb[2] - bb[0] <= max_w:
            return f
        sz -= 4
    return _font(24)


def _ease(p):
    return 1 - (1 - min(1.0, max(0.0, p))) ** 3


def _icon(d, kind, cx, cy, s, col):
    if kind == "people":
        for dx, r in [(-0.55, 0.30), (0, 0.38), (0.55, 0.30)]:
            d.ellipse([cx + dx * s - r * s, cy - r * s,
                       cx + dx * s + r * s, cy + r * s], fill=col)
        d.pieslice([cx - s, cy + 0.1 * s, cx + s, cy + s], 180, 360,
                   fill=col)
    elif kind == "gradcap":
        d.polygon([(cx - s, cy), (cx, cy - 0.45 * s),
                   (cx + s, cy), (cx, cy + 0.45 * s)], fill=col)
        d.rectangle([cx - 0.45 * s, cy + 0.15 * s,
                     cx + 0.45 * s, cy + 0.55 * s], fill=col)
    elif kind == "doc":
        d.rounded_rectangle([cx - 0.55 * s, cy - 0.75 * s,
                             cx + 0.55 * s, cy + 0.75 * s],
                            radius=int(0.15 * s), fill=col)
        for i in range(3):
            y = cy - 0.35 * s + i * 0.35 * s
            d.line([cx - 0.32 * s, y, cx + 0.32 * s, y],
                   fill=(20, 20, 20), width=max(2, int(0.09 * s)))
    elif kind == "person":
        d.ellipse([cx - 0.32 * s, cy - 0.85 * s, cx + 0.32 * s,
                   cy - 0.2 * s], fill=col)
        d.pieslice([cx - 0.6 * s, cy - 0.1 * s, cx + 0.6 * s,
                    cy + 0.95 * s], 180, 360, fill=col)
    elif kind == "star":
        pts = []
        for i in range(10):
            r = s if i % 2 == 0 else s * 0.45
            a = -math.pi / 2 + i * math.pi / 5
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        d.polygon(pts, fill=col)
    elif kind == "sad":
        d.ellipse([cx - s, cy - s, cx + s, cy + s], outline=col,
                   width=max(3, int(0.12 * s)))
        for dx in (-0.35, 0.35):
            d.ellipse([cx + dx * s - 0.08 * s, cy - 0.25 * s,
                       cx + dx * s + 0.08 * s, cy - 0.09 * s],
                      fill=col)
        d.arc([cx - 0.45 * s, cy + 0.05 * s, cx + 0.45 * s,
               cy + 0.75 * s], 200, 340, fill=col,
              width=max(3, int(0.1 * s)))
    elif kind == "quote":
        _text_c(d, cx, cy - int(0.7 * s), "“", _font(int(1.8 * s)),
                col)


def _ring(d, cx, cy, r, frac, col, width=26):
    d.ellipse([cx - r, cy - r, cx + r, cy + r],
              outline=(90, 90, 90), width=width)
    if frac > 0:
        d.arc([cx - r, cy - r, cx + r, cy + r], start=-90,
              end=-90 + 360 * frac, fill=col, width=width)


def _draw_beat(d, beat, p, t):
    kind = beat.get("kind", "question")
    data = beat.get("data") or {}
    cx = W // 2
    e = _ease(min(1.0, p * 3))
    if kind == "question":
        lines = str(data.get("text", "")).split("\n")
        y = 640
        for ln in lines:
            _text_c(d, cx, y, ln, _font(88), WHI, glow=(70, 70, 70))
            y += 110
    elif kind == "ring":
        pct = float(data.get("pct", 0))
        col = RED if data.get("color") == "red" else YEL
        frac = pct / 100.0 * _ease(min(1.0, p * 1.6))
        _ring(d, cx, 740, 200, frac, col)
        _icon(d, data.get("icon", "sad"), cx, 560, 34, WHI)
        _text_c(d, cx, 660, f"{int(pct * _ease(min(1.0, p * 1.6)))}%",
                _font(150), col, glow=(100, 60, 0))
        _text_c(d, cx, 1010, str(data.get("label", "")), _fit_font(d, str(data.get("label", "")), 52),
                WHI)
    elif kind == "counter":
        val = float(data.get("value", 0))
        n = int(val * _ease(min(1.0, p * 1.5)))
        _icon(d, data.get("icon", "people"), cx, 590, 56, YEL)
        _text_c(d, cx, 660, f"{n:,}{data.get('suffix', '')}",
                _font(170), YEL, glow=(120, 80, 0))
        _text_c(d, cx, 920, str(data.get("label", "")), _fit_font(d, str(data.get("label", "")), 56),
                WHI)
    elif kind == "year":
        _icon(d, data.get("icon", "doc"), cx, 600, 48, WHI)
        d.line([cx - 260, 680, cx + 260, 680], fill=YEL, width=6)
        _text_c(d, cx, 710, str(data.get("year", "")), _font(190),
                YEL, glow=(120, 80, 0))
        _text_c(d, cx, 950, str(data.get("sub", "")), _fit_font(d, str(data.get("sub", "")), 58), RED,
                glow=(90, 0, 0))
    elif kind == "network":
        cy = 720
        rng = random.Random(7)
        nodes = []
        for i in range(14):
            a = i / 14 * 2 * math.pi + rng.uniform(-0.15, 0.15)
            r = rng.uniform(150, 300)
            nodes.append((cx + r * math.cos(a), cy + r * math.sin(a)
                          * 0.72))
        shown = int(len(nodes) * _ease(min(1.0, p * 1.8)))
        for i, (nx, ny) in enumerate(nodes[:shown]):
            d.line([cx, cy, nx, ny], fill=(200, 160, 40), width=3)
            d.ellipse([nx - 11, ny - 11, nx + 11, ny + 11],
                      fill=WHI)
        d.ellipse([cx - 46, cy - 46, cx + 46, cy + 46], fill=YEL)
        _icon(d, "star", cx, cy, 30, BLK)
        _text_c(d, cx, 1010, str(data.get("label", "")), _fit_font(d, str(data.get("label", "")), 56),
                WHI)
    elif kind == "list":
        rows = data.get("rows") or []
        for i, row in enumerate(rows):
            y = 560 + i * 190
            on = p * len(rows) > i
            col = YEL if on else (110, 110, 110)
            d.ellipse([cx - 380, y, cx - 290, y + 90], fill=col)
            _icon(d, row[0] if row else "person", cx - 335, y + 45,
                  26, BLK)
            d.text((cx - 250, y + 6), str(row[1] if len(row) > 1
                   else ""), font=_font(72),
                   fill=WHI if on else (110, 110, 110))
            if len(row) > 2:
                d.text((cx - 250, y + 84), str(row[2]),
                       font=_font(42), fill=col)
    elif kind == "compare":
        _text_c(d, cx - 240, 700, str(data.get("a", "")), _font(84),
                GRY)
        _text_c(d, cx, 700, "VS", _font(64), WHI)
        _text_c(d, cx + 240, 700, str(data.get("b", "")), _font(84),
                YEL, glow=(120, 80, 0))
        d.line([cx - 360, 860, cx + 360, 860], fill=YEL, width=6)
        _text_c(d, cx, 920, str(data.get("line", "")), _fit_font(d, str(data.get("line", "")), 50),
                WHI)
    elif kind == "quote":
        _icon(d, "quote", cx - 300, 600, 60, YEL)
        _icon(d, "person", cx, 700, 90, (200, 200, 200))
        _text_c(d, cx, 900, str(data.get("name", "")), _font(72),
                YEL, glow=(120, 80, 0))
        _text_c(d, cx, 990, str(data.get("role", "")), _font(42),
                GRY)
    elif kind == "trend":
        pct = float(data.get("pct", 0))
        _text_c(d, cx, 620, f"-{int(pct * _ease(min(1.0, p * 1.5)))}%",
                _font(170), RED, glow=(90, 0, 0))
        pts = []
        for i in range(41):
            x = cx - 320 + i * 16
            y = 920 + 26 * math.sin(i / 3.0) - i * 1.1
            pts.append((x, y))
        d.line(pts, fill=RED, width=5)
        _text_c(d, cx, 1010, str(data.get("label", "")), _fit_font(d, str(data.get("label", "")), 52),
                WHI)
    elif kind == "burst":
        pct = float(data.get("pct", 0))
        for i in range(24):
            a = i / 24 * 2 * math.pi
            r1 = 90 + 60 * e
            d.line([cx + 40 * math.cos(a), 720 + 40 * math.sin(a),
                    cx + r1 * math.cos(a), 720 + r1 * math.sin(a)],
                   fill=YEL if i % 2 else RED, width=5)
        _text_c(d, cx, 660, f"{int(pct * e)}%", _font(140), YEL,
                glow=(120, 80, 0))
        _text_c(d, cx, 1010, str(data.get("label", "")), _fit_font(d, str(data.get("label", "")), 52),
                WHI)
    else:
        _text_c(d, cx, 700, str(data.get("text", "")), _font(80),
                WHI)


def _caption_lines(words):
    lines, cur = [], []
    for i, w in enumerate(words):
        cur.append(i)
        if len(cur) >= 4 or str(w.get("w", "")).endswith(
                (".", "?", ",")):
            lines.append(cur); cur = []
    if cur:
        lines.append(cur)
    return lines


def _draw_caption(d, words, lines, t, zone):
    ai = None
    for i, w in enumerate(words):
        if w["s"] <= t < w["e"] + 0.12:
            ai = i
    if ai is None:
        ai = next((i for i, w in enumerate(words) if w["s"] > t),
                  len(words) - 1)
    line = next((L for L in lines if ai in L), lines[-1])
    y = int(zone[1] * H) + 10
    for size in (66, 58, 50):
        font = _font(size)
        toks = [str(words[i]["w"]).upper().strip(".,") for i in line]
        widths = [d.textbbox((0, 0), tk, font=font)[2] + 24
                  for tk in toks]
        if sum(widths) <= W - 80:
            break
    x = (W - sum(widths)) / 2
    for k, i in enumerate(line):
        tk = toks[k]; tw = widths[k] - 24
        if i == ai:
            d.rounded_rectangle([x - 8, y - 4, x + tw + 8, y + 74],
                                radius=10, fill=YEL)
            d.text((x, y), tk, font=font, fill=BLK)
        else:
            d.text((x + 2, y + 2), tk, font=font, fill=(0, 0, 0))
            d.text((x, y), tk, font=font, fill=WHI)
        x += widths[k]


def _extract_bg(clips, dur, tmp):
    """Extract dimmed moving-bg frames at FPS from clips (looped
    to duration). Returns list of frame paths."""
    frames = []
    need = int(dur * FPS)
    idx = 0
    src = clips or []
    if not src:
        return frames
    while len(frames) < need:
        clip = src[idx % len(src)]; idx += 1
        pat = os.path.join(tmp, f"bg{idx}_%05d.jpg")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", clip,
             "-vf", f"fps={FPS},scale=1080:1920:"
                    "force_original_aspect_ratio=increase,"
                    "crop=1080:1920,eq=brightness=-0.28:"
                    "saturation=0.75,gblur=sigma=1.2",
             "-q:v", "4", pat], check=True, timeout=300)
        got = sorted(f for f in os.listdir(tmp)
                     if f.startswith(f"bg{idx}_"))
        frames += [os.path.join(tmp, g) for g in got]
        if idx > 20:
            break
    return frames[:need]


def _synth_audio(voice_wav, beats, dur, tmp):
    """Voice + ducked pad + per-beat SFX -> mastered mix at
    Hark median loudness. Returns (mix_path, loudness dict)."""
    import numpy as np
    sr = 44100
    n = int(dur * sr)
    pad = np.zeros(n)
    chords = [(110.0, 164.8, 220.0), (87.3, 130.8, 174.6),
              (98.0, 146.8, 196.0), (110.0, 164.8, 220.0)]
    seg = n // len(chords)
    for ci, ch in enumerate(chords):
        t = np.arange(seg) / sr
        env = np.minimum(1, t / 1.5) * np.minimum(
            1, (seg / sr - t) / 1.5)
        # Never fade the bed to silence at the tail (R11 silence
        # at the endcard, pilot 47322038743).
        env = np.maximum(env, 0.35)
        s = sum(np.sin(2 * np.pi * f * t) for f in ch) / len(ch)
        pad[ci * seg:(ci + 1) * seg] += s * env * 0.09
    sfx = np.zeros(n)
    for b in beats:
        st = int(float(b.get("start", 0)) * sr)
        tt = np.arange(int(0.09 * sr)) / sr
        tick = np.sin(2 * np.pi * 1900 * tt) * np.exp(-tt * 60)
        sfx[st:st + len(tick)] += tick * 0.18
        wn = int(0.25 * sr)
        noise = np.random.RandomState(3).randn(wn)
        noise = np.convolve(noise, np.ones(40) / 40, mode="same")
        # J-cut: the whoosh leads the picture change by 0.15s
        wst = max(0, st - int(0.15 * sr))
        sfx[wst:wst + wn] += noise * np.exp(
            -np.arange(wn) / sr * 14) * 0.10
    def _write(name, arr):
        p = os.path.join(tmp, name)
        a = np.clip(arr, -1, 1)
        raw = (a * 32767).astype("<i2").tobytes()
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error",
                        "-f", "s16le", "-ar", str(sr), "-ac", "1",
                        "-i", "-", "-c:a", "pcm_s16le", p],
                       input=raw, check=True, timeout=120)
        return p
    # Beat-level bed swell widens loudness range (LRA 2.8-3.2
    # measured flat, pilot 47326373917).
    for _bi, _b in enumerate(beats):
        _a = int(float(_b.get("start", 0)) * sr)
        _e = int(float(_b.get("end", dur)) * sr)
        pad[_a:_e] *= 1.35 if _bi % 2 == 0 else 0.65
    pad_p = _write("pad.wav", pad)
    sfx_p = _write("sfx.wav", sfx)
    mix = os.path.join(tmp, "mix.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", voice_wav,
         "-i", pad_p, "-i", sfx_p, "-filter_complex",
         "[1:a][0:a]sidechaincompress=threshold=0.02:ratio=6:"
         "attack=20:release=300[duck];"
         "[0:a][duck][2:a]amix=inputs=3:normalize=0,"
         # Peak control before mastering: uncontrolled voice
         # peaks force loudnorm out of linear mode into dynamic
         # overshoot (-12.0 LUFS / TP +0.3, pilot 47329319874).
         "acompressor=threshold=0.5:ratio=3:attack=5:release=120,"
         "alimiter=limit=0.8:level=false[m]",
         "-map", "[m]", "-c:a", "pcm_s16le", mix],
        check=True, timeout=300)
    # two-pass loudnorm to Hark median
    r = subprocess.run(
        ["ffmpeg", "-i", mix, "-af",
         "loudnorm=I=-14.1:TP=-1.45:LRA=11:print_format=json",
         "-f", "null", "-"], capture_output=True, text=True,
        timeout=300)
    meas = {}
    try:
        # Regex parse: ffmpeg versions differ in stderr framing
        # around the JSON block (pilot 47326373917: brace-slice
        # parse failed on the runner, single-pass loudnorm then
        # overshot to -12.0 LUFS / TP +0.3).
        for _k in ("input_i", "input_tp", "input_lra",
                   "input_thresh", "target_offset"):
            _m = re.search(rf'"{_k}"\s*:\s*"(-?[0-9.]+)"', r.stderr)
            if _m:
                meas[_k] = _m.group(1)
        if len(meas) < 5:
            meas = {}
    except Exception:
        meas = {}
    out = os.path.join(tmp, "mix_master.wav")
    if meas:
        af = (f"loudnorm=I=-14.1:TP=-1.45:LRA=11:"
              f"measured_I={meas['input_i']}:"
              f"measured_TP={meas['input_tp']}:"
              f"measured_LRA={meas['input_lra']}:"
              f"measured_thresh={meas['input_thresh']}:"
              f"offset={meas['target_offset']}:linear=true")
    else:
        af = "loudnorm=I=-14.1:TP=-1.45:LRA=11"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mix,
                    "-af", af, "-c:a", "pcm_s16le", out],
                   check=True, timeout=300)
    r2 = subprocess.run(
        ["ffmpeg", "-i", out, "-af", "ebur128=peak=true",
         "-f", "null", "-"], capture_output=True, text=True,
        timeout=300)
    lufs = tp = None
    for line in r2.stderr.splitlines():
        if "I:" in line and "LUFS" in line:
            try: lufs = float(line.split("I:")[1].split()[0])
            except Exception: pass
        if "Peak:" in line and "dBFS" in line:
            try: tp = float(line.split("Peak:")[1].split()[0])
            except Exception: pass
    # Best-method 2026-12-04 (pilot 47306802424 R11): AAC encode
    # shifts true peak up and loudnorm can land off-target on
    # real voice; trim gain to -14.1 LUFS with TP ceiling -1.6
    # and re-measure (bounded, deterministic). Measurement uses
    # loudnorm's input_i — the same instrument compliance R11
    # reads on the delivered mp4 (ebur128 I read ~1.7 LU hotter,
    # pilot 47322038743).
    def _measure_loudnorm(path):
        rr = subprocess.run(
            ["ffmpeg", "-i", path, "-af",
             "loudnorm=I=-14.1:TP=-1.45:LRA=11:print_format=json",
             "-f", "null", "-"], capture_output=True, text=True,
            timeout=300)
        try:
            _mi = re.search(r'"input_i"\s*:\s*"(-?[0-9.]+)"', rr.stderr)
            _mt = re.search(r'"input_tp"\s*:\s*"(-?[0-9.]+)"', rr.stderr)
            if _mi and _mt:
                return float(_mi.group(1)), float(_mt.group(1))
            return None, None
        except Exception:
            return None, None

    lufs, tp = _measure_loudnorm(out)
    for _try in range(3):
        if lufs is None or tp is None:
            break
        gain = -14.1 - lufs
        if abs(gain) < 0.4 and tp <= -1.2:
            break
        tmp_out = os.path.join(tmp, "mix_trim.wav")
        # Gain first, then limit: capping gain by the pre-limit
        # true peak starved the trim at -15.7 LUFS (pilot
        # 47323882606). The limiter holds TP after the gain.
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i",
                        out, "-af",
                        f"volume={gain:.2f}dB,alimiter=limit=0.75:level=false",
                        "-c:a", "pcm_s16le", tmp_out],
                       check=True, timeout=300)
        os.replace(tmp_out, out)
        lufs, tp = _measure_loudnorm(out)
    return out, {"integrated_lufs": lufs, "true_peak_dbtp": tp}


def render_film(plan, words, voice_wav, bg_clips, out_path):
    """Render the film. Returns (ok, info dict)."""
    import layout_brain
    from PIL import Image, ImageDraw
    plan = plan or {}
    beats = plan.get("beats") or []
    if not beats or not words:
        return False, {"error": "plan beats and word timings "
                                "required"}
    dur = float(plan.get("duration_s") or
                (words[-1]["e"] + 1.2))
    tmp = out_path + ".tmp"
    os.makedirs(tmp, exist_ok=True)
    try:
        bg_frames = _extract_bg(bg_clips, dur, tmp)
        # subject-aware layout per beat from bg first frames
        layouts = []
        for bi, b in enumerate(beats):
            subjects = []
            if bg_frames:
                fi = min(len(bg_frames) - 1,
                         int(float(b.get("start", 0)) * FPS))
                f2 = bg_frames[min(len(bg_frames) - 1, fi + FPS)]
                subjects, _ = layout_brain.detect_subjects(
                    bg_frames[fi], f2)
            layouts.append(layout_brain.plan_layout(subjects))
        lines = _caption_lines(words)
        title = plan.get("title_lines") or []
        rng = random.Random(11)
        sparks = [(rng.uniform(0, W), rng.uniform(0, H),
                   rng.uniform(1.5, 3.5), rng.uniform(0, 6.28))
                  for _ in range(90)]
        proc = subprocess.Popen(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo",
             "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
             "-i", "-", "-an", "-c:v", "libx264", "-pix_fmt",
             "yuv420p", "-crf", "18",
             os.path.join(tmp, "video.mp4")],
            stdin=subprocess.PIPE)
        n = int(dur * FPS)
        for f in range(n):
            t = f / FPS
            if bg_frames:
                im = Image.open(bg_frames[min(f, len(bg_frames)
                                              - 1)]).convert("RGB")
            else:
                im = Image.new("RGB", (W, H), (12, 12, 20))
            d = ImageDraw.Draw(im, "RGBA")
            for (sx, sy, sr_, ph) in sparks:
                yy = (sy + t * 16) % H
                a = int(90 + 80 * math.sin(t * 1.7 + ph))
                d.ellipse([sx - sr_, yy - sr_, sx + sr_, yy + sr_],
                          fill=(255, 210, 110, max(0, a)))
            bi = next((i for i, b in enumerate(beats)
                       if float(b.get("start", 0)) <= t
                       < float(b.get("end", dur))), len(beats) - 1)
            b = beats[bi]
            s0 = float(b.get("start", 0)); e0 = float(b.get("end", dur))
            p = (t - s0) / max(0.01, e0 - s0)
            zones = layouts[bi]["zones"]
            # title (persistent, fixed zone)
            ty = int(zones["title"][1] * H)
            if len(title) > 0:
                _text_c(d, W // 2, ty, str(title[0]), _font(94),
                        WHI, glow=(80, 80, 80))
            if len(title) > 1:
                _text_c(d, W // 2, ty + 108, str(title[1]),
                        _font(94), RED, glow=(90, 0, 0))
            # glass card with beat-entry ease
            cx0, cy0 = int(zones["card"][0] * W), int(
                zones["card"][1] * H)
            cx1, cy1 = int(zones["card"][2] * W), int(
                zones["card"][3] * H)
            ea = _ease(min(1.0, (t - s0) / 0.3))
            # Draw the card directly (RGBA draw blends) — a
            # full-frame alpha_composite per frame was the
            # render's main cost (best-method 2026-12-04).
            cd = d
            # Best-method 2026-12-04: the glass card carries a
            # visible fill + top accent so the center graphic
            # reads as content, not empty background (the Dec 4
            # A1 empty-frame failure class).
            cd.rounded_rectangle([cx0, cy0, cx1, cy1], radius=36,
                                 fill=(26, 30, 48, int(215 * ea)),
                                 outline=(220, 220, 220,
                                          int(170 * ea)), width=3)
            cd.rounded_rectangle([cx0 + 40, cy0 + 12, cx1 - 40,
                                  cy0 + 24], radius=6,
                                 fill=(255, 196, 0, int(200 * ea)))
            d = ImageDraw.Draw(im, "RGBA")
            pill = str(b.get("pill", ""))
            if pill:
                pf = _font(34)
                bb = d.textbbox((0, 0), pill, font=pf)
                pw = bb[2] - bb[0]
                # Hark pill straddles the card's top-left corner
                px, py = cx0 + 24, cy0 - 27
                d.rounded_rectangle([px, py, px + pw + 64, py + 54],
                                    radius=26, fill=(0, 0, 0, 200),
                                    outline=(220, 220, 220, 160),
                                    width=2)
                d.ellipse([px + 16, py + 19, px + 32, py + 35],
                          fill=YEL)
                d.text((px + 44, py + 10), pill, font=pf, fill=YEL)
            # beat graphics centered in the measured card zone;
            # paste only the drawn bbox (full-frame paste per
            # frame was the second render cost). Continuous
            # motion (best-method 2026-12-04): the beat breathes
            # (gentle scale) and a highlight sweep crosses the
            # card, so no 1 s span sits frozen after the entry
            # ease completes.
            beat_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            _draw_beat(ImageDraw.Draw(beat_layer), b, p, t)
            _boff = int((cy0 + cy1) / 2 - 830)
            _bb = beat_layer.getbbox()
            if _bb:
                _crop = beat_layer.crop(_bb)
                _br = 1.0 + 0.035 * math.sin(t * 2.1)
                _nw = max(2, int(_crop.width * _br))
                _nh = max(2, int(_crop.height * _br))
                _crop = _crop.resize((_nw, _nh))
                im.paste(_crop, (_bb[0] - (_nw - (_bb[2] - _bb[0])) // 2,
                                 _bb[1] + _boff - (_nh - (_bb[3] - _bb[1])) // 2),
                         mask=_crop)
            d = ImageDraw.Draw(im, "RGBA")
            _sweep_x = cx0 + int((cx1 - cx0 - 30) * ((t * 0.22) % 1.0))
            d.rectangle([_sweep_x, cy0 + 16, _sweep_x + 30, cy1 - 16],
                        fill=(255, 255, 255, 13))
            src = str(b.get("source", ""))
            if src:
                # Hark source microtext sits below the card
                _text_c(d, W // 2, cy1 + 14, src, _font(24),
                        (170, 170, 170))
            _draw_caption(d, words, lines, t, zones["captions"])
            _text_c(d, W // 2, int(zones["footer"][1] * H),
                    "W H O   T A U G H T   U S", _font(34),
                    (200, 200, 200))
            if t >= dur - 1.2:
                d.rectangle([0, 0, W, H], fill=(5, 5, 8, 255))
                _text_c(d, W // 2, 860, "WHO TAUGHT US", _font(96),
                        WHI, glow=(60, 60, 60))
            proc.stdin.write(im.tobytes())
        proc.stdin.close(); proc.wait()
        mix, loud = _synth_audio(voice_wav, beats, dur, tmp)
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i",
             os.path.join(tmp, "video.mp4"), "-i", mix, "-c:v",
             "copy", "-c:a", "aac", "-b:a", "160k", "-shortest",
             out_path], check=True, timeout=300)
        return True, {"out": out_path, "duration_s": dur,
                      "loudness": loud,
                      "layouts": layouts}
    except Exception as e:
        return False, {"error": f"render failed: {str(e)[:200]}"}


def register_render_tools(reg, root):
    import workspace_tools

    def _render(args):
        root_real = os.path.realpath(root)
        voice = workspace_tools._confined(root_real,
                                          args.get("voice_wav"))
        out = workspace_tools._confined(root_real, args.get("out"))
        if not voice or not os.path.isfile(voice):
            return False, {"error": "voice_wav missing or outside "
                                    "workspace"}
        if not out:
            return False, {"error": "out path outside workspace"}
        clips = []
        for c in (args.get("bg_clips") or []):
            p = workspace_tools._confined(root_real, c)
            if p and os.path.isfile(p):
                clips.append(p)
        ok, info = render_film(args.get("plan") or {},
                               args.get("words") or [],
                               voice, clips, out)
        if ok:
            info = dict(info)
            info.pop("layouts", None)
        return ok, info

    reg.register(
        "hark_render",
        "Render a Hark graphic-beat film: plan {title_lines, "
        "beats[{pill,kind,data,source,start,end}], duration_s} + "
        "word timings + voice wav + bg clips -> mp4 with karaoke "
        "captions, subject-aware layout, SFX, ducked music, "
        "loudness mastered to -14.1 LUFS. Writes inside the job "
        "workspace.",
        {"plan": {"type": "object", "required": True,
                  "desc": "render plan"},
         "words": {"type": "array", "required": True,
                   "desc": "[{w,s,e}] word timings"},
         "voice_wav": {"type": "string", "required": True,
                       "desc": "voice wav path in workspace"},
         "bg_clips": {"type": "array", "required": False,
                      "desc": "background clip paths"},
         "out": {"type": "string", "required": True,
                 "desc": "output mp4 path in workspace"}},
        _render, mutating=True, needs_allow=False, timeout=900)
    return reg
