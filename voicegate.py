#!/usr/bin/env python3
"""v172 clean-voice gate (Ajju 2026-12-05): lecture voice must be
clean and human — no robotic artifacts, buzz, or mechanical noise.

Stdlib-only acoustic check on the finished audio file:
  - no clipping (peak <= -0.5 dBFS)
  - speech level sane (overall RMS between -30 and -8 dBFS)
  - pauses are clean: interior RMS <= -52 dBFS, peak <= -32 dBFS
  - no constant hum tone in pauses (50/60/100/120 Hz Goertzel
    energy share <= 0.45 unless the pause is near-silent)

Measured on Ajju's Divi sample (59.6 s): peak -1.8 dB, pause
interior RMS -57.5 dB, pause peak -37.7 dB — passes with margin.
Returns (ok, metrics dict); never raises on bad audio.
"""
import array
import math
import subprocess

SR = 16000


def _decode(path):
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR),
         "-f", "s16le", "-"], capture_output=True, timeout=120)
    if r.returncode != 0 or not r.stdout:
        return None
    a = array.array("h")
    a.frombytes(r.stdout[: len(r.stdout) - (len(r.stdout) % 2)])
    return [x / 32768.0 for x in a]


def _db(x):
    return 20.0 * math.log10(x + 1e-12)


def _goertzel_share(samples, freq):
    n = len(samples)
    if n < 64:
        return 0.0
    w = 2.0 * math.pi * freq / SR
    cw = math.cos(w)
    coeff = 2.0 * cw
    s0 = s1 = s2 = 0.0
    for x in samples:
        s0 = x + coeff * s1 - s2
        s2 = s1
        s1 = s0
    power = s1 * s1 + s2 * s2 - coeff * s1 * s2
    total = sum(x * x for x in samples) * n / 2.0 + 1e-20
    return max(0.0, power / total)


def clean_voice_gate(path):
    y = _decode(path)
    if not y or len(y) < SR // 2:
        return False, {"reason": "unreadable_or_too_short"}
    peak = max(abs(v) for v in y)
    rms = math.sqrt(sum(v * v for v in y) / len(y))
    metrics = {"peak_db": round(_db(peak), 2), "rms_db": round(_db(rms), 2),
               "duration_s": round(len(y) / SR, 2)}
    if metrics["peak_db"] > -0.5:
        return False, {**metrics, "reason": "clipping"}
    if not (-30.0 <= metrics["rms_db"] <= -8.0):
        return False, {**metrics, "reason": "level_out_of_band"}
    # Pause segments >= 0.22 s; check their interiors. The pause
    # threshold adapts to the speech level so a hum sitting just
    # under a fixed -35 dB line still counts as pause noise.
    frame = int(0.02 * SR)
    n = len(y) // frame
    frame_db = []
    for i in range(n):
        seg = y[i * frame:(i + 1) * frame]
        fr = math.sqrt(sum(v * v for v in seg) / len(seg))
        frame_db.append(_db(fr))
    speech_db = sorted(frame_db)[min(n - 1, int(0.9 * n))] if n else -20.0
    thr = max(-45.0, min(-28.0, speech_db - 12.0))
    metrics["pause_threshold_db"] = round(thr, 2)
    silent = [d <= thr for d in frame_db]
    interiors = []
    i = 0
    while i < n:
        if silent[i]:
            j = i
            while j < n and silent[j]:
                j += 1
            if (j - i) * 0.02 >= 0.22:
                a = i + (j - i) // 5
                b = j - (j - i) // 5
                interiors.extend(y[a * frame:b * frame])
            i = j
        else:
            i += 1
    if interiors:
        prms = math.sqrt(sum(v * v for v in interiors) / len(interiors))
        ppeak = max(abs(v) for v in interiors)
        metrics["pause_rms_db"] = round(_db(prms), 2)
        metrics["pause_peak_db"] = round(_db(ppeak), 2)
        metrics["pause_s"] = round(len(interiors) / SR, 2)
        if metrics["pause_rms_db"] > -52.0:
            return False, {**metrics, "reason": "pause_noise"}
        if metrics["pause_peak_db"] > -32.0:
            return False, {**metrics, "reason": "pause_peak_noise"}
        hum = max(_goertzel_share(interiors, f) for f in (50, 60, 100, 120))
        metrics["hum_share"] = round(hum, 3)
        if hum > 0.45 and metrics["pause_rms_db"] > -58.0:
            return False, {**metrics, "reason": "hum_tone"}
    return True, metrics
