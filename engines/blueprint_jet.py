#!/usr/bin/env python3
"""Blueprint360 jet-engine explainer for Julie runner (2027-01-02).

Divya pre-wiring (declared, not Julie A-to-Z): adapts the staged
jet_subject.py (2027-01-01) into a full runner engine. Contract:
blueprint look + real-life colours on solid surfaces, small details
(bolt rings, copper pipes, fuel nozzles, panel seams, cones), camera
moves 1.6s to the part being explained then PAUSES >=4s while voice
explains (mechanism keeps spinning), full 360 azimuth sweep
(-35 -> 325 across beats), labels ok, NO captions, 1920x1080 crf<=17.
Voice: edge_tts female en per beat; TTS failure = honest failure,
never fake voice. Music optional — skipped (voice-only, clean).
"""
import asyncio, json, math, os, subprocess, sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1920, 1080, 20
BG = (8, 32, 74); GRID = (18, 58, 112); LINE = (150, 210, 255)
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]
MOVE_S, PAUSE_MIN_S = 1.6, 4.0
VOICE = "en-US-AriaNeural"  # female en

# part: name, x centre, radius, real-life colour, detail checklist
PARTS = [
    ("FAN",         -4.2, 2.05, (205, 214, 224), ["18 wide blades", "spinner cone", "bolt ring"]),
    ("COMPRESSOR",  -1.9, 1.35, (140, 160, 185), ["stacked discs", "small blades", "copper bleed pipes"]),
    ("COMBUSTION",   0.6, 1.15, (255, 140, 40),  ["fuel nozzles", "orange flame glow", "fuel pipes"]),
    ("TURBINE",      2.6, 1.25, (150, 130, 200), ["heat-blued discs", "shaft", "sensor probes"]),
    ("EXHAUST",      4.4, 0.95, (90, 95, 110),   ["exhaust cone", "heat tint", "panel seams"]),
]
DETAIL_CHECKLIST = {p[0]: p[4] for p in PARTS}

# voice beats: sentence, part, azimuth, elevation, distance
BEATS = [  # azimuth sweeps -35 -> 325 = full 360 orbit across beats
    ("How does this tube push a whole plane through the sky?", None, -35, 16, 9.0),
    ("First, this huge fan pulls in a river of air.", "FAN", 70, 8, 7.6),
    ("Most air slips around the core, and that bypass air gives most of the push.", "FAN", 110, 14, 9.6),
    ("The rest is squeezed tighter and tighter by the compressor.", "COMPRESSOR", 150, 10, 7.6),
    ("Fuel sprays in and burns, and the air explodes outward with heat.", "COMBUSTION", 198, 10, 6.0),
    ("That hot rush spins the turbine, which keeps the fan turning.", "TURBINE", 225, 10, 7.6),
    ("Then everything blasts out of the back, and the plane is pushed forward.", "EXHAUST", 268, 6, 7.0),
    ("Fan, squeeze, burn, spin, blast. That is a jet engine.", None, 325, 16, 9.0),
]


def _font(size):
    for p in FONT_CANDIDATES:
        if os.path.isfile(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def _shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


def _ring(x, r, n=48, phase=0.0):
    return [(x, r * math.cos(phase + 2 * math.pi * i / n),
             r * math.sin(phase + 2 * math.pi * i / n)) for i in range(n + 1)]


def draw_frame(az, el, dist, target, highlight=None, spin=0.0, t=0.0):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img, "RGBA")
    for gx in range(0, W, 64):
        d.line([(gx, 0), (gx, H)], fill=GRID)
    for gy in range(0, H, 64):
        d.line([(0, gy), (W, gy)], fill=GRID)

    azr, elr = math.radians(az), math.radians(el)
    ca, sa, ce, se = math.cos(azr), math.sin(azr), math.cos(elr), math.sin(elr)
    tgt = np.array(target, float)
    scale = (H * 1.08) / max(dist, 1.0)

    def project(pts):
        p = np.array(pts, float) - tgt
        x = p[:, 0] * ca - p[:, 1] * sa
        y = p[:, 0] * sa + p[:, 1] * ca
        z = p[:, 2]
        y2 = y * ce - z * se
        z2 = y * se + z * ce
        return np.stack([W / 2 + x * scale, H / 2 - z2 * scale], 1), y2

    # Collect filled polys with depth, draw far -> near so discs do
    # not paint through the casing out of order.
    polys = []   # (depth, screen_pts, fill, outline, width)
    lines = []   # (depth, screen_pts, colour, width)
    dots = []    # (depth, x, y, r, colour)

    def poly(pts, fill=None, outline=None, width=2):
        s, dep = project(pts)
        polys.append((float(np.mean(dep)), [tuple(v) for v in s], fill, outline, width))

    def line(pts, fill, width=2):
        s, dep = project(pts)
        lines.append((float(np.mean(dep)), [tuple(v) for v in s], fill, width))

    # nacelle casing: translucent shaded shell (interior stays visible,
    # blueprint cutaway feel) with panel seams between part rings
    for (n1, x1, r1, _, _), (n2, x2, r2, _, _) in zip(PARTS, PARTS[1:]):
        for i in range(36):
            a1 = 2 * math.pi * i / 36; a2 = 2 * math.pi * (i + 1) / 36
            f = 0.55 + 0.45 * abs(math.sin(a1 + 0.6))
            poly([(x1, (r1 + 0.28) * math.cos(a1), (r1 + 0.28) * math.sin(a1)),
                  (x2, (r2 + 0.28) * math.cos(a1), (r2 + 0.28) * math.sin(a1)),
                  (x2, (r2 + 0.28) * math.cos(a2), (r2 + 0.28) * math.sin(a2)),
                  (x1, (r1 + 0.28) * math.cos(a2), (r1 + 0.28) * math.sin(a2))],
                 fill=_shade((96, 116, 140), f) + (82,),
                 outline=(70, 130, 190, 70), width=1)

    for name, x, r, col, _ in PARTS:
        dim = 0.45 if (highlight and name != highlight) else 1.0
        c = _shade(col, dim)
        poly(_ring(x, r + 0.28), fill=(30, 90, 160, 36),
             outline=_shade(LINE, dim), width=2)
        for bx, by, bz in _ring(x, r + 0.28, 24)[:-1]:  # bolt ring
            s, dep = project([(bx, by, bz)])
            dots.append((float(dep[0]), s[0, 0], s[0, 1], 3.5,
                         _shade((230, 230, 240), dim)))
        poly(_ring(x, r), fill=c + (225,),
             outline=_shade((255, 255, 255), dim), width=2)
        nb = 18 if name == "FAN" else 24
        for i in range(nb):  # blades, spinning
            a = spin + 2 * math.pi * i / nb
            a2 = a + 0.55
            poly([(x, 0.25 * r * math.cos(a), 0.25 * r * math.sin(a)),
                  (x, r * math.cos(a), r * math.sin(a)),
                  (x, r * math.cos(a2), r * math.sin(a2)),
                  (x, 0.25 * r * math.cos(a2), 0.25 * r * math.sin(a2))],
                 fill=_shade(c, 0.72) + (255,),
                 outline=_shade((40, 50, 70), dim), width=1)
        poly(_ring(x, 0.28 * r, 24), fill=_shade(c, 1.15) + (255,),
             outline=(255, 255, 255))
        if name == "COMBUSTION":  # flame glow flicker
            fl = 0.75 + 0.25 * math.sin(t * 9.0)
            poly(_ring(x + 0.55, r * 0.72, 28),
                 fill=(255, int(120 * fl), 30, 150), outline=None)

    line([(-4.6, 0, 0), (4.8, 0, 0)], (240, 220, 160), 5)  # shaft
    for k in range(3):  # copper pipes along casing
        a = 0.7 + k * 0.5
        line([(x, (r + 0.42) * math.cos(a), (r + 0.42) * math.sin(a))
              for _, x, r, _, _ in PARTS], (205, 125, 70), 4)
    for i in range(10):  # fuel nozzles
        a = 2 * math.pi * i / 10
        line([(0.1, 1.55 * math.cos(a), 1.55 * math.sin(a)),
              (0.6, 0.8 * math.cos(a), 0.8 * math.sin(a))], (255, 180, 90), 3)
    for i in range(6):  # sensor probes on turbine casing
        a = 0.4 + i * 1.05
        line([(2.6, 1.75 * math.cos(a), 1.75 * math.sin(a)),
              (2.6, 1.30 * math.cos(a), 1.30 * math.sin(a))], (170, 220, 255), 3)
    poly(_ring(-4.9, 0.55, 24), fill=(220, 225, 235, 255), outline=(255, 255, 255))
    poly(_ring(5.2, 0.35, 24), fill=(70, 75, 90, 255), outline=(200, 210, 230))
    # airflow streaks through the core (mechanism keeps moving on pause)
    for k in range(14):
        a = k * 2.39996
        rr = 0.45 + 0.09 * (k % 5)
        xx = -5.4 + ((t * 3.2 + k * 0.83) % 11.2)
        line([(xx, rr * math.cos(a), rr * math.sin(a)),
              (xx + 0.55, rr * math.cos(a), rr * math.sin(a))],
             (160, 225, 255), 3)

    for _, pts, fill, outline, width in sorted(polys, key=lambda p: -p[0]):
        if fill:
            d.polygon(pts, fill=fill)
        if outline:
            d.line(pts + [pts[0]], fill=outline, width=width)
    for _, pts, col, width in sorted(lines, key=lambda p: -p[0]):
        d.line(pts, fill=col, width=width)
    for _, x, y, r, col in sorted(dots, key=lambda p: -p[0]):
        d.ellipse([x - r, y - r, x + r, y + r], fill=col)

    if highlight:  # one label with leader line; NO captions anywhere
        name, x, r, col, _ = [p for p in PARTS if p[0] == highlight][0]
        s, _ = project([(x, 0, r + 0.6)])
        f = _font(40)
        tx = min(max(s[0, 0] + 60, 40), W - 420)
        ty = min(max(s[0, 1] - 90, 60), H - 140)
        d.line([(s[0, 0], s[0, 1]), (tx, ty + 24)], fill=(255, 210, 90), width=3)
        d.rectangle([tx, ty, tx + 380, ty + 58], fill=(6, 24, 58),
                    outline=(255, 210, 90), width=2)
        d.text((tx + 18, ty + 8), name, font=f, fill=(255, 235, 180))
    d.text((48, 40), "JET ENGINE - BLUEPRINT 360", font=_font(34),
           fill=(220, 240, 255))
    return img


def _smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def _cam_for_beat(i):
    _, part, az, el, dist = BEATS[i]
    tx = 0.0
    if part:
        tx = [p[1] for p in PARTS if p[0] == part][0] * 0.72
    return az, el, dist, (tx, 0.0, 0.0)


def frame_at(t, beat_starts, beat_durs):
    """Camera: 1.6s smooth move into the beat, then pause/hold."""
    i = max(j for j in range(len(BEATS)) if beat_starts[j] <= t + 1e-9)
    local = t - beat_starts[i]
    cur = _cam_for_beat(i)
    prev = _cam_for_beat(i - 1) if i > 0 else cur
    u = _smooth(local / MOVE_S) if i > 0 else 1.0
    az = prev[0] + (cur[0] - prev[0]) * u
    el = prev[1] + (cur[1] - prev[1]) * u
    dist = prev[2] + (cur[2] - prev[2]) * u
    tgt = tuple(prev[3][k] + (cur[3][k] - prev[3][k]) * u for k in range(3))
    return draw_frame(az, el, dist, tgt, highlight=BEATS[i][1],
                      spin=t * 2.6, t=t)


def _probe_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(out.stdout.strip())


async def _tts_beats(workdir):
    import edge_tts  # runner env installs edge-tts (edit.yml)
    files = []
    for i, (text, *_rest) in enumerate(BEATS):
        out = os.path.join(workdir, f"voice_{i}.mp3")
        await edge_tts.Communicate(text, VOICE, rate="+4%").save(out)
        if not os.path.isfile(out) or os.path.getsize(out) < 1000:
            raise RuntimeError(f"edge_tts empty audio beat {i}")
        files.append(out)
    return files


def render(workdir, smoke=False):
    """Render full video. Returns dict with mp4/sheet/qc. Raises on
    any honest failure (TTS, ffmpeg, QC) — caller reports the wall."""
    os.makedirs(workdir, exist_ok=True)
    if smoke:  # local rig only: silent, 2s/beat, low fps — never delivered
        beat_durs = [2.0] * len(BEATS)
        voice_files = []
        fps = 6
    else:
        voice_files = asyncio.run(_tts_beats(workdir))
        beat_durs = []
        for vf in voice_files:
            vd = _probe_duration(vf)
            beat_durs.append(MOVE_S + max(PAUSE_MIN_S, vd + 0.5))
        fps = FPS
    beat_starts, acc = [], 0.0
    for bd in beat_durs:
        beat_starts.append(acc); acc += bd
    total = acc

    # contact sheet: one frame mid-pause per beat, 4x2 grid
    sheet = Image.new("RGB", (1920, 540), BG)
    for i in range(len(BEATS)):
        fr = frame_at(beat_starts[i] + min(MOVE_S + 1.0, beat_durs[i] - 0.2),
                      beat_starts, beat_durs)
        sheet.paste(fr.resize((480, 270)), ((i % 4) * 480, (i // 4) * 270))
    sheet_path = os.path.join(workdir, "contact-sheet.jpg")
    sheet.save(sheet_path, quality=88)

    silent = os.path.join(workdir, "blueprint-jet-silent.mp4")
    proc = subprocess.Popen(
        ["ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
         "-c:v", "libx264", "-crf", "16", "-preset", "medium",
         "-pix_fmt", "yuv420p", silent],
        stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL)
    nframes = int(total * fps)
    for n in range(nframes):
        fr = frame_at(n / fps, beat_starts, beat_durs)
        proc.stdin.write(fr.tobytes())
    proc.stdin.close(); proc.wait()
    if proc.returncode != 0 or not os.path.isfile(silent):
        raise RuntimeError("ffmpeg video encode failed")

    mp4 = os.path.join(workdir, "blueprint-jet.mp4")
    if voice_files:
        # voice per beat, starts as the camera pause begins;
        # amix normalize=0 (constant level, sequential segments)
        inputs, filt = [], []
        for i, vf in enumerate(voice_files):
            inputs += ["-i", vf]
            delay = int((beat_starts[i] + MOVE_S) * 1000)
            filt.append(f"[{i + 1}:a]adelay={delay}|{delay}[a{i}]")
        mix = "".join(f"[a{i}]" for i in range(len(voice_files)))
        filt.append(f"{mix}amix=inputs={len(voice_files)}:normalize=0[aout]")
        cmd = (["ffmpeg", "-y", "-i", silent] + inputs +
               ["-filter_complex", ";".join(filt),
                "-map", "0:v", "-map", "[aout]",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
                "-t", f"{total:.2f}", mp4])
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0 or not os.path.isfile(mp4):
            raise RuntimeError("ffmpeg audio mux failed: " + r.stderr[-300:])
    else:
        os.replace(silent, mp4)

    qc = _qc(mp4, expect_audio=bool(voice_files))
    return {"mp4": mp4, "sheet": sheet_path, "qc": qc,
            "beat_durs": [round(x, 2) for x in beat_durs],
            "total_s": round(total, 2), "voice": VOICE if voice_files else None,
            "details": DETAIL_CHECKLIST}


def _qc(mp4, expect_audio=True):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "stream=codec_type,width,height:format=duration",
         "-of", "json", mp4], capture_output=True, text=True)
    info = json.loads(out.stdout)
    v = [s for s in info["streams"] if s["codec_type"] == "video"][0]
    has_audio = any(s["codec_type"] == "audio" for s in info["streams"])
    qc = {"width": v["width"], "height": v["height"],
          "duration_s": round(float(info["format"]["duration"]), 2),
          "audio": has_audio, "size_mb": round(os.path.getsize(mp4) / 1e6, 2)}
    if (v["width"], v["height"]) != (1920, 1080):
        raise RuntimeError(f"QC fail dims {v['width']}x{v['height']}")
    if expect_audio and not has_audio:
        raise RuntimeError("QC fail: no audio stream")
    if expect_audio:
        vd = subprocess.run(
            ["ffmpeg", "-i", mp4, "-af", "volumedetect", "-f", "null", "-"],
            capture_output=True, text=True)
        for ln in vd.stderr.splitlines():
            if "mean_volume" in ln or "max_volume" in ln:
                qc[ln.split(":")[0].strip().split()[-1]] = ln.split(":")[-1].strip()
    return qc


if __name__ == "__main__":
    wd = sys.argv[1] if len(sys.argv) > 1 else "/tmp/blueprint-jet"
    smoke = "--smoke" in sys.argv
    print(json.dumps(render(wd, smoke=smoke), indent=1))
