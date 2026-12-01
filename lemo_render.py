"""lemo_render.py — deterministic template renderer for Julie's
documentary style library (wave 1: whiteboard explainer).

Contract (Julie's own implementation of the render(t) idea):
  - A film is a list of beats on one timeline. Each beat owns
    drawn elements with draw-on windows and caption phrases.
  - render_frame(t) is a pure function of t: same t, same frame.
  - EV: sound cues derived from element windows (every drawn
    element lands with a cue).
  - TEXTS: caption events checked by readcheck() before render.
No network, no downloads: LEMO_FETCH must stay "0".
"""

import json
import math
import os
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import lemo_styles

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def _check_env():
    if os.environ.get("LEMO_FETCH", "0") != "0":
        raise RuntimeError("LEMO_FETCH must be 0: no render-time "
                           "downloads in Julie's style renderer")


def readcheck(texts, style):
    """texts: [{text, start, end}]. Returns list of failures."""
    rules = style["type_rules"]
    fails = []
    for ev in texts:
        hold = float(ev["end"]) - float(ev["start"])
        words = len(str(ev["text"]).split())
        need = max(rules["caption_min_hold_s"],
                   words / rules["caption_read_wps"])
        if hold < need:
            fails.append({"text": ev["text"], "hold_s": round(hold, 2),
                          "need_s": round(need, 2)})
        if words > rules["caption_max_words"]:
            fails.append({"text": ev["text"], "words": words,
                          "max_words": rules["caption_max_words"]})
    return fails


def _font(size, bold=True):
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)


def _partial_line(draw, p1, p2, frac, color, width):
    x = p1[0] + (p2[0] - p1[0]) * frac
    y = p1[1] + (p2[1] - p1[1]) * frac
    draw.line([p1, (x, y)], fill=color, width=width)


def _draw_element(draw, el, frac, W, H, pal):
    color = pal.get(el.get("color", "ink"), pal["ink"])
    kind = el["kind"]
    if kind == "line":
        _partial_line(draw, (el["x1"] * W, el["y1"] * H),
                      (el["x2"] * W, el["y2"] * H), frac, color,
                      el.get("width", 8))
    elif kind == "arrow":
        p1 = (el["x1"] * W, el["y1"] * H)
        p2 = (el["x2"] * W, el["y2"] * H)
        _partial_line(draw, p1, p2, frac, color, el.get("width", 8))
        if frac > 0.85:
            ang = math.atan2(p2[1] - p1[1], p2[0] - p1[0])
            for da in (2.6, -2.6):
                hx = p2[0] + 34 * math.cos(ang + da)
                hy = p2[1] + 34 * math.sin(ang + da)
                draw.line([p2, (hx, hy)], fill=color,
                          width=el.get("width", 8))
    elif kind == "circle":
        cx, cy, r = el["cx"] * W, el["cy"] * H, el["r"] * H
        draw.arc([cx - r, cy - r, cx + r, cy + r], start=-90,
                 end=-90 + 360 * frac, fill=color,
                 width=el.get("width", 8))
    elif kind == "rect":
        x, y = el["x"] * W, el["y"] * H
        w, h = el["w"] * W, el["h"] * H
        per = 2 * (w + h)
        pts = [(x, y), (x + w, y), (x + w, y + h), (x, y + h),
               (x, y)]
        acc = 0.0
        for i in range(4):
            seg = math.dist(pts[i], pts[i + 1])
            f = min(1.0, max(0.0, (frac * per - acc) / seg))
            if f > 0:
                _partial_line(draw, pts[i], pts[i + 1], f, color,
                              el.get("width", 7))
            acc += seg
    elif kind == "check":
        x, y, s = el["x"] * W, el["y"] * H, el.get("s", 0.06) * H
        p1, p2, p3 = (x, y), (x + s * 0.5, y + s * 0.6), \
                     (x + s * 1.4, y - s * 0.7)
        if frac <= 0.4:
            _partial_line(draw, p1, p2, frac / 0.4, color, 9)
        else:
            draw.line([p1, p2], fill=color, width=9)
            _partial_line(draw, p2, p3, (frac - 0.4) / 0.6,
                          color, 9)
    elif kind == "text":
        text = str(el["text"])
        shown = text[:max(1, int(len(text) * frac))] \
            if frac < 1 else text
        draw.text((el["x"] * W, el["y"] * H), shown,
                  font=_font(el.get("size", 54)), fill=color,
                  anchor="mm")
    elif kind == "underline":
        _partial_line(draw, (el["x1"] * W, el["y"] * H),
                      (el["x2"] * W, el["y"] * H), frac,
                      pal["marker_red"], 7)


def render_frame(t, beats, style):
    W, H = style["width"], style["height"]
    pal = style["palette"]
    img = Image.new("RGB", (W, H), pal["board"])
    draw = ImageDraw.Draw(img)
    # faint board frame
    draw.rectangle([24, 24, W - 24, H - 24],
                   outline=(225, 218, 200), width=3)
    for beat in beats:
        # Board clears at idea boundaries: only the current
        # beat's drawings are on the board.
        if t < beat["start"] or t >= beat["end"]:
            continue
        span = max(0.001, beat["end"] - beat["start"])
        for el in beat.get("elements", []):
            es = beat["start"] + el.get("ds", 0.0) * span
            ee = beat["start"] + el.get("de", 1.0) * span
            if t < es:
                continue
            frac = min(1.0, (t - es) / max(0.001, ee - es))
            _draw_element(draw, el, frac, W, H, pal)
    # caption: current phrase, bottom-centre on ink pill
    for beat in beats:
        for ph in beat.get("captions", []):
            if ph["start"] <= t < ph["end"]:
                text = ph["text"]
                font = _font(46)
                tw = draw.textlength(text, font=font)
                cx, cy = W / 2, H - 92
                pad = 26
                draw.rounded_rectangle(
                    [cx - tw / 2 - pad, cy - 40,
                     cx + tw / 2 + pad, cy + 40],
                    radius=18, fill=pal["caption_bg"])
                draw.text((cx, cy), text, font=font,
                          fill=pal["caption_fg"], anchor="mm")
    return img


def build_events(beats):
    """EV: one marker cue at each element start, pop at completion."""
    ev = []
    for beat in beats:
        span = max(0.001, beat["end"] - beat["start"])
        for el in beat.get("elements", []):
            ev.append({"t": beat["start"] + el.get("ds", 0.0) * span,
                       "kind": "marker_stroke"})
            ev.append({"t": beat["start"] + el.get("de", 1.0) * span,
                       "kind": "pop"})
    return sorted(ev, key=lambda e: e["t"])


def build_texts(beats):
    texts = []
    for beat in beats:
        for ph in beat.get("captions", []):
            texts.append({"text": ph["text"], "start": ph["start"],
                          "end": ph["end"]})
    return texts


def _sfx_track(events, dur, sr=48000):
    n = int(dur * sr)
    track = np.zeros(n, dtype=np.float32)
    rng = np.random.default_rng(7)
    for ev in events:
        i0 = int(ev["t"] * sr)
        if ev["kind"] == "marker_stroke":
            m = int(0.14 * sr)
            seg = rng.standard_normal(m).astype(np.float32)
            seg = np.convolve(seg, np.ones(24) / 24, mode="same")
            seg *= np.linspace(0.05, 0.0, m)
        else:
            m = int(0.09 * sr)
            tt = np.arange(m) / sr
            seg = (np.sin(2 * np.pi * 880 * tt) *
                   np.exp(-tt * 40) * 0.10).astype(np.float32)
        i1 = min(n, i0 + len(seg))
        if i0 < n:
            track[i0:i1] += seg[:i1 - i0]
    return track


def _music_bed(dur, sr=48000):
    n = int(dur * sr)
    track = np.zeros(n, dtype=np.float32)
    notes = [261.6, 329.6, 392.0, 493.9, 392.0, 329.6]
    step = 2.0
    t = 0.5
    i = 0
    while t < dur - 0.5:
        f = notes[i % len(notes)]
        m = int(1.4 * sr)
        tt = np.arange(m) / sr
        seg = (np.sin(2 * np.pi * f * tt) * np.exp(-tt * 2.2) *
               0.045).astype(np.float32)
        i0 = int(t * sr)
        i1 = min(n, i0 + m)
        track[i0:i1] += seg[:i1 - i0]
        t += step
        i += 1
    return track


def _write_wav(path, samples, sr=48000):
    import wave
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def _load_wav_mono(path, sr=48000):
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1",
         "-ar", str(sr), "-f", "f32le", "-"],
        capture_output=True, check=True, timeout=300)
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def render_film(beats, voice_wav, out_mp4, style_id="doc_style_whiteboard",
                work_dir=None):
    """Render beats + voice to out_mp4. Returns evidence dict.
    Raises ValueError when readcheck fails (delivery blocking)."""
    _check_env()
    style = lemo_styles.get_style(style_id)
    if not style:
        raise ValueError(f"unknown style {style_id}")
    texts = build_texts(beats)
    fails = readcheck(texts, style)
    if fails:
        raise ValueError(f"readcheck failed: {fails}")
    voice = _load_wav_mono(voice_wav)
    dur = max(b["end"] for b in beats)
    sr = 48000
    n = int(dur * sr)
    mix = np.zeros(n, dtype=np.float32)
    mix[:min(n, len(voice))] += voice[:n]
    mix += _sfx_track(build_events(beats), dur, sr)
    mix += _music_bed(dur, sr)
    work_dir = work_dir or os.path.dirname(os.path.abspath(out_mp4))
    os.makedirs(work_dir, exist_ok=True)
    mix_wav = os.path.join(work_dir, "lemo_mix.wav")
    _write_wav(mix_wav, mix, sr)
    fps = style["fps"]
    frames = int(dur * fps)
    proc = subprocess.Popen(
        ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo",
         "-pix_fmt", "rgb24", "-s",
         f"{style['width']}x{style['height']}", "-r", str(fps),
         "-i", "-", "-i", mix_wav, "-c:v", "libx264",
         "-pix_fmt", "yuv420p", "-crf", "19",
         "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
         "-c:a", "aac", "-b:a", "160k", "-shortest", out_mp4],
        stdin=subprocess.PIPE)
    ink_samples = []
    for i in range(frames):
        t = i / fps
        img = render_frame(t, beats, style)
        if i % fps == 0 and t >= 1.0:
            arr = np.asarray(img, dtype=np.int32)
            ink = float((np.abs(arr - np.array(
                style["palette"]["board"])).sum(axis=2) > 60).mean())
            ink_samples.append({"t": round(t, 2), "ink": round(ink, 4)})
        proc.stdin.write(img.tobytes())
    proc.stdin.close()
    proc.wait(timeout=1800)
    if proc.returncode != 0:
        raise RuntimeError("ffmpeg render failed")
    blank = [s for s in ink_samples if s["ink"] < 0.002]
    return {"out": out_mp4, "duration_s": dur, "frames": frames,
            "texts": len(texts), "events": len(build_events(beats)),
            "ink_samples": ink_samples, "blank_samples": blank}
