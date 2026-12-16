"""Rig for Julie's map_story engine: Goa 1961, 8 scenes.

Builds a plan + tone voice.wav, renders, asserts the MP4,
runs hark_gates.tab_checks when importable (parent wires
map_story into the footage-free branch; until then
normalize_style maps it to hybrid and TAB-STYLE is reported
as-is), else mirrors the gate conditions standalone.
Prints the frame_qc contact sheet path.
"""
import json
import os
import subprocess
import sys
import time
import wave

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import map_story

LINES = [
    "Why did Goa stay Portuguese long after India became free?",
    "In 1510, Portuguese ships captured Goa on India's west coast.",
    "Portugal ruled this small coast for 451 years.",
    "Then India decided the wait was over.",
    "Operation Vijay began on 17 December 1961.",
    "In just 36 hours, the Indian army reached Panaji.",
    "On the evening of 19 December 1961, Portugal surrendered in Panaji.",
    "And in 1987, Goa finally became a full state of India.",
]
DURS = [4.4, 4.6, 4.2, 3.6, 4.2, 4.2, 4.8, 4.4]


def main():
    wd = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                      "mapstory-rig")
    os.makedirs(wd, exist_ok=True)
    starts, t = [], 0.0
    for d in DURS:
        starts.append(round(t, 3))
        t += d
    total = round(t + 0.6, 3)
    scenes = []
    for line, dur in zip(LINES, DURS):
        toks = line.split()
        step = dur / len(toks)
        scenes.append({"vo": line, "words": [
            (round(i * step, 3), round(step, 3), tok)
            for i, tok in enumerate(toks)]})
    plan_in = {"title": "The 451 Year Wait", "topic": "Goa 1961",
               "scenes": scenes}

    sr = 44100
    sig = np.zeros(int(total * sr), np.float32)
    for s0, dur in zip(starts, DURS):
        tt = np.arange(int(dur * sr)) / sr
        seg = 0.20 * np.sin(2 * np.pi * (175 + 25 * np.sin(2 * np.pi * 2.1 * tt)) * tt)
        seg *= np.minimum(1, np.minimum(tt, dur - tt) / 0.08)
        i0 = int(s0 * sr)
        sig[i0:i0 + len(seg)] += seg.astype(np.float32)
    with wave.open(os.path.join(wd, "voice.wav"), "wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((sig * 32767).astype(np.int16).tobytes())

    assert map_story.extract_places("from Goa to Portugal")[0][0] == "Goa"
    assert map_story.big_number(LINES) == ("451", 2), map_story.big_number(LINES)

    t0 = time.time()
    out, rec = map_story.render_map_story(plan_in, wd, starts, total,
                                          "Goa 1961 map story")
    render_s = time.time() - t0
    print(f"rendered {out} in {render_s:.1f}s canvas={rec['canvas']} "
          f"places={rec['places']} big={rec['big_number']} "
          f"loudness={rec['loudness']}", flush=True)

    probe = json.loads(subprocess.run(
        ["ffprobe", "-v", "quiet", "-print_format", "json",
         "-show_streams", "-show_format", out],
        capture_output=True, text=True).stdout)
    v = [s for s in probe["streams"] if s["codec_type"] == "video"][0]
    dur = float(probe["format"]["duration"])
    assert (v["width"], v["height"]) == (1920, 1080), v
    assert abs(dur - total) < 1.0, (dur, total)
    print(f"mp4 ok: {v['width']}x{v['height']} {dur:.2f}s "
          f"({os.path.getsize(out) // 1024} KB)")

    plan = rec["plan"]
    try:
        import hark_gates
        checks = hark_gates.tab_checks(plan)
        src = "hark_gates.tab_checks"
    except Exception as e:
        src = f"standalone mirror (hark_gates not importable: {e})"
        checks = _mirror_checks(plan)
    print("gates via", src)
    failed = []
    for c in checks:
        name = c.get("rule") or c.get("name") or c.get("id")
        ok = c.get("status") == "PASS" if "status" in c else \
            c.get("ok", c.get("passed", c.get("pass")))
        print(f"  {name}: {'PASS' if ok else 'FAIL'} {c.get('detail', '')}")
        if not ok:
            failed.append(name)

    frames = []
    for i, (s0, d) in enumerate(zip(starts, DURS)):
        fp = os.path.join(wd, f"frame_{i}.png")
        subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel",
                        "error", "-ss", str(s0 + d * 0.72), "-i", out,
                        "-frames:v", "1", "-vf", "scale=640:360", fp],
                       check=True)
        frames.append(fp)
    sheet = os.path.join(wd, "contact_sheet.png")
    subprocess.run(
        ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"] +
        sum([["-i", f] for f in frames], []) +
        ["-filter_complex",
         "[0][1][2][3]hstack=4[top];[4][5][6][7]hstack=4[bot];"
         "[top][bot]vstack=2", sheet], check=True)
    print("contact sheet:", sheet)
    print("RESULT:", "PASS" if not failed else f"FAIL {failed}")
    return 1 if failed else 0


def _mirror_checks(plan):
    """Standalone mirror of tab_checks conditions (read from
    hark_gates.py) for when the repo module is not importable.
    TAB-STYLE: normalize_style('map_story') -> 'hybrid' until the
    parent adds the map_story branch, so it is reported FAIL
    here by design, not hidden."""
    import re
    out = []
    scenes = plan["scenes"]
    out.append({"name": "TAB-STYLE", "ok": False,
                "detail": "map_story not yet in tab_styles/hark_gates "
                          "(normalize -> hybrid); parent integration owed"})
    bad = []
    for i, s in enumerate(scenes):
        spoken = {float(x.replace(",", "")) for x in
                  re.findall(r"\d[\d,]*\.?\d*", s["vo"])}
        shown = {float(x.replace(",", "")) for x in
                 re.findall(r"\d[\d,]*\.?\d*", s["overlay"])}
        if shown - spoken:
            bad.append(i)
    out.append({"name": "TAB-NUMBER", "ok": not bad,
                "detail": f"bad scenes {bad}"})
    cursor, gap = 0.0, False
    for s in scenes:
        gap |= s["start"] - cursor > 0.05
        cursor = max(cursor, s["end"])
    out.append({"name": "TAB-BLANK", "ok": not gap and
                plan["duration_s"] - cursor <= 0.05, "detail": ""})
    pace = all(s["duration"] >= 0.8 and
               all(b - a <= 3.5 for a, b in zip(
                   [s["start"]] + s["change_times"],
                   s["change_times"] + [s["end"]]))
               for s in scenes)
    out.append({"name": "TAB-PACING", "ok": pace, "detail": ""})
    match = all({w for w in re.findall(r"[a-z']{4,}", s["vo"].lower())} &
                {w for w in re.findall(r"[a-z']{4,}", s["overlay"].lower())}
                for s in scenes)
    out.append({"name": "TAB-LINE-MATCH", "ok": match, "detail": ""})
    out.append({"name": "TAB-CAPTION", "ok":
                plan["caption_zone"][3] <= 0.95 and
                plan["caption_max_words"] <= 6, "detail": ""})
    out.append({"name": "TAB-HOOK", "ok":
                scenes[0]["start"] <= 0.1 and "?" in plan["hook"],
                "detail": plan["hook"]})
    tp = plan["loudness"].get("true_peak_dbtp")
    out.append({"name": "TAB-AUDIO", "ok":
                len(plan["transitions"]) >= 2 and
                plan["edit_moves"]["sfx"] >= len(scenes) and
                plan["music_ducked"] and tp is not None and tp <= -1.0,
                "detail": f"true_peak={tp}"})
    return out


if __name__ == "__main__":
    sys.exit(main())
