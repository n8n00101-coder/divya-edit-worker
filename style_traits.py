"""style_traits.py — measured style-trait verification (2026-12-04).

Best-method programme: on the deterministic render path, delivery is
judged by measured traits on extracted frames, not by a vision
model's opinion. Dec 4 evidence showed the vision frame judge
failing films with its own reasoning text while real defects
(empty backgrounds, frozen stretches) are pixel-measurable.

Each trait returns a check {rule, status, detail, scene} in the
same shape compliance checks use, so failures enter the director
review defects mechanically (rules TRAIT-* are critical).
"""

import json
import os
import re
import subprocess


def _check(rule, ok, detail, scene=None):
    return {"rule": rule, "status": "PASS" if ok else "FAIL",
            "detail": detail, "scene": scene}


def _frames(video_path, tmp, fps=2, w=270, h=480):
    os.makedirs(tmp, exist_ok=True)
    pat = os.path.join(tmp, "tf_%04d.png")
    r = subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", video_path,
         "-vf", f"fps={fps},scale={w}:{h}", pat],
        capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        return []
    return [os.path.join(tmp, f) for f in sorted(os.listdir(tmp))
            if f.startswith("tf_")]


def _load(path):
    from PIL import Image
    import numpy as np
    return np.asarray(Image.open(path).convert("RGB")).astype("float32")


def _zone(a, y0, y1, x0=0.0, x1=1.0):
    h, w = a.shape[:2]
    return a[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)]


def _bright_share(zone, thresh=140.0):
    return float((zone.mean(axis=2) > thresh).mean())


def _content_share(zone, frame=None):
    """Share of pixels that differ from the frame's background
    colour (sampled at the corners) — the A1 empty-background
    measure in trait form. A glass card + beat graphics differ
    from the starfield background; an empty gradient with a tiny
    icon does not."""
    import numpy as np
    if frame is not None:
        corners = np.concatenate([
            frame[:8, :8].reshape(-1, 3), frame[:8, -8:].reshape(-1, 3),
            frame[-8:, :8].reshape(-1, 3), frame[-8:, -8:].reshape(-1, 3)])
        bg = np.median(corners, axis=0)
    else:
        bg = np.array([12.0, 12.0, 20.0])
    dist = np.abs(zone - bg).max(axis=2)
    return float((dist > 14).mean())


def measure_lufs(video_path):
    try:
        r = subprocess.run(
            ["ffmpeg", "-i", video_path, "-af",
             "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
             "-f", "null", "-"], capture_output=True, text=True,
            timeout=300)
        m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr)
        if m:
            return float(json.loads(m.group(0))["input_i"])
    except Exception:
        pass
    return None


def _caption_box_pads(a):
    """Measure (padtop, padbot, padleft, padright) of the
    highlighted caption word inside its yellow box on one
    frame array (RGB float). The caption box is isolated as
    ONE connected yellow component in the caption band —
    the old whole-zone yellow bbox also spanned card chips /
    keyword yellows above the captions, inflating the box
    and reporting a false 43px imbalance (pilot 7ea22c19).
    Glyph = dark components inside the box that do not touch
    the box border (rounded-corner background touches the
    border and is excluded)."""
    import numpy as np
    h, w = a.shape[:2]
    zy0 = int(0.72 * h)
    zone = a[zy0:int(0.92 * h)]
    r, g, b = zone[:, :, 0], zone[:, :, 1], zone[:, :, 2]
    yellow = (r > 190) & (g > 140) & (g < 240) & (b < 100)
    if int(yellow.sum()) < 40:
        return None
    # Label yellow components (4-connectivity BFS, small zone)
    # and keep the caption-box candidate: centroid in the
    # caption band (>= 78% of frame height), box-like size.
    lab = np.zeros(yellow.shape, dtype=int)
    comps = []
    cur = 0
    hh, ww = yellow.shape
    for sy in range(hh):
        for sx in range(ww):
            if yellow[sy, sx] and lab[sy, sx] == 0:
                cur += 1
                stack = [(sy, sx)]
                lab[sy, sx] = cur
                pts = []
                while stack:
                    cy, cx = stack.pop()
                    pts.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < hh and 0 <= nx < ww \
                                and yellow[ny, nx] \
                                and lab[ny, nx] == 0:
                            lab[ny, nx] = cur
                            stack.append((ny, nx))
                ys_c = [p[0] for p in pts]
                xs_c = [p[1] for p in pts]
                comps.append((len(pts), min(ys_c), max(ys_c),
                              min(xs_c), max(xs_c),
                              sum(ys_c) / len(ys_c)))
    cand = None
    for area, cy0, cy1, cx0, cx1, cym in comps:
        if area < 40:
            continue
        if (zy0 + cym) < 0.78 * h:
            continue
        if (cy1 - cy0 + 1) > 0.07 * h or (cx1 - cx0 + 1) < 12:
            continue
        if cand is None or area > cand[0]:
            cand = (area, cy0, cy1, cx0, cx1)
    if cand is None:
        return None
    _, y0, y1, x0, x1 = cand
    sub = zone[y0:y1 + 1, x0:x1 + 1]
    dark = (sub[:, :, 0] < 80) & (sub[:, :, 1] < 80) \
        & (sub[:, :, 2] < 80)
    # label dark components (4-connectivity BFS, small zone)
    lab = np.zeros(dark.shape, dtype=int)
    cur = 0
    hh, ww = dark.shape
    for sy in range(hh):
        for sx in range(ww):
            if dark[sy, sx] and lab[sy, sx] == 0:
                cur += 1
                stack = [(sy, sx)]
                lab[sy, sx] = cur
                while stack:
                    cy, cx = stack.pop()
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < hh and 0 <= nx < ww \
                                and dark[ny, nx] \
                                and lab[ny, nx] == 0:
                            lab[ny, nx] = cur
                            stack.append((ny, nx))
    border = set(np.unique(np.concatenate(
        [lab[0, :], lab[-1, :], lab[:, 0], lab[:, -1]]))) - {0}
    glyph = np.isin(lab, [i for i in range(1, cur + 1)
                           if i not in border])
    if int(glyph.sum()) < 8:
        return None
    gy, gx = np.where(glyph)
    return (int(gy.min()), int((y1 - y0) - gy.max()),
            int(gx.min()), int((x1 - x0) - gx.max()))


def _music_gap_rms(video_path):
    """RMS of the quietest 0.5 s windows of the film audio —
    the music bed must still be audible where the voice
    pauses (a voice-only mix reads near silence there)."""
    import numpy as np
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(video_path),
         "-vn", "-f", "s16le", "-ac", "1", "-ar", "22050", "-"],
        capture_output=True, timeout=300)
    if r.returncode != 0 or not r.stdout:
        return None
    a = np.frombuffer(r.stdout, dtype="<i2").astype("float32") \
        / 32768.0
    win = 11025
    if len(a) < win * 4:
        return None
    rms = [float(np.sqrt((a[i:i + win] ** 2).mean()))
           for i in range(0, len(a) - win, win)]
    rms.sort()
    quiet = rms[:max(1, len(rms) // 5)]
    return float(np.median(quiet))


def verify_traits(video_path, profile=None, plan_info=None, tmp=None):
    """Measured trait checks for a rendered film. plan_info carries
    {beats_per_10s, title_text, caption_words, ordered_topic}."""
    profile = profile or {}
    plan_info = plan_info or {}
    tmp = tmp or (str(video_path) + ".traits")
    checks = []
    frames = _frames(video_path, tmp)
    if len(frames) < 4:
        return [_check("TRAIT-FRAMES", False,
                       f"only {len(frames)} frames extracted — "
                       "film cannot be trait-verified")]
    arrs = [_load(f) for f in frames]
    mid = arrs[2:-2] or arrs

    # TRAIT-TITLE: persistent top hook title zone occupied.
    shares = [_bright_share(_zone(a, 0.03, 0.24)) for a in mid]
    med = sorted(shares)[len(shares) // 2]
    checks.append(_check(
        "TRAIT-TITLE", med >= 0.01,
        f"top title zone bright share median {med:.3f} "
        f"(floor 0.010)"))

    # TRAIT-CAPTION: caption zone changes between 0.5 s frames
    # (karaoke highlight moving), in most sampled pairs.
    diffs = []
    for a, b in zip(arrs, arrs[1:]):
        za = _zone(a, 0.66, 0.90).mean(axis=2)
        zb = _zone(b, 0.66, 0.90).mean(axis=2)
        diffs.append(float(abs(za - zb).mean()))
    moving = sum(1 for d in diffs if d > 1.2)
    share = moving / max(1, len(diffs))
    checks.append(_check(
        "TRAIT-CAPTION", share >= 0.5,
        f"caption zone animates in {moving}/{len(diffs)} frame "
        f"pairs ({share:.0%}, floor 50%)"))

    # TRAIT-CARD: center graphic zone is not empty background.
    cshares = [_content_share(_zone(a, 0.30, 0.62, 0.06, 0.94), a)
               for a in mid]
    cmed = sorted(cshares)[len(cshares) // 2]
    checks.append(_check(
        "TRAIT-CARD", cmed >= 0.18,
        f"center graphic content share median {cmed:.2f} "
        f"(floor 0.18)"))

    # TRAIT-MOTION: no frozen stretches in the film body — the
    # final endcard hold (last ~1.5 s) is a designed static card
    # and is excluded.
    body = arrs[:-3] if len(arrs) > 6 else arrs
    mdiffs = []
    for a, b in zip(body, body[2:]):
        mdiffs.append(float(abs(a.mean(axis=2)
                                - b.mean(axis=2)).mean()))
    frozen = sum(1 for d in mdiffs if d < 0.35)
    checks.append(_check(
        "TRAIT-MOTION", frozen == 0,
        f"frozen 1 s frame pairs in body: {frozen}/{len(mdiffs)} "
        f"(min change {min(mdiffs) if mdiffs else 0:.2f})"))

    # TRAIT-CADENCE: graphic beats per 10 s in the Hark band.
    bp = plan_info.get("beats_per_10s")
    if bp is not None:
        checks.append(_check(
            "TRAIT-CADENCE", 2.0 <= float(bp) <= 5.0,
            f"graphic beats {float(bp):.2f}/10 s "
            f"(Hark band 2.0–5.0)"))

    # TRAIT-VARIETY: distinct graphic kinds across beats (the
    # deterministic replacement for the library widget budget).
    kinds = plan_info.get("beat_kinds") or []
    if len(kinds) >= 6:
        distinct = len(set(kinds))
        checks.append(_check(
            "TRAIT-VARIETY", distinct >= 4,
            f"distinct graphic kinds {distinct} "
            f"(floor 4): {sorted(set(kinds))}"))

    # TRAIT-LOUDNESS: Hark corpus band −16..−12 LUFS.
    lufs = measure_lufs(video_path)
    if lufs is not None:
        checks.append(_check(
            "TRAIT-LOUDNESS", -16.0 <= lufs <= -12.0,
            f"integrated loudness {lufs:.1f} LUFS "
            f"(Hark band −16..−12)"))

    # TRAIT-TOPIC: ordered-topic subject words appear in the
    # film's title/caption text.
    ordered = str(plan_info.get("ordered_topic") or "")
    if ordered:
        import topic_lock
        anchors = topic_lock.content_words(ordered)
        # Title-anchor requirement (deep fix 2026-12-04): a lone
        # anchor word in captions passed an off-topic film; the
        # persistent title itself must carry the topic.
        title_seen = topic_lock.content_words(
            str(plan_info.get("title_text") or ""))
        cap_seen = topic_lock.content_words(
            str(plan_info.get("caption_words") or ""))
        title_hit = anchors & title_seen
        hit = anchors & (title_seen | cap_seen)
        checks.append(_check(
            "TRAIT-TOPIC", bool(title_hit) and bool(hit),
            f"title anchors {sorted(title_hit) or 'none'}; "
            f"on-screen anchors {sorted(hit) or 'none'} "
            f"of {sorted(anchors)}"))

    # TRAIT-CAPCENTER (BRAIN RULE CAP-CENTER, Ajju 2026-12-05):
    # the highlighted caption word sits centered in its yellow
    # box — measured pads on sampled frames, never eyeballed.
    cap_meas = []
    for a in mid:
        m = _caption_box_pads(a)
        if m:
            cap_meas.append(m)
    if cap_meas:
        # Centered means BOTH axes: vertical and horizontal
        # pad imbalance (Ajju: word centered in the box).
        diffs_c = [max(abs(m[0] - m[1]), abs(m[2] - m[3]))
                   for m in cap_meas]
        mins_c = [min(m) for m in cap_meas]
        med_d = sorted(diffs_c)[len(diffs_c) // 2]
        med_m = sorted(mins_c)[len(mins_c) // 2]
        checks.append(_check(
            "TRAIT-CAPCENTER", med_d <= 2 and med_m >= 1,
            f"caption box pad imbalance median {med_d}px, "
            f"min pad median {med_m}px over {len(cap_meas)} "
            f"frames (270px scale; centered = imbalance <=2, "
            f"pad >=1)"))

    # TRAIT-MUSIC (BRAIN RULE MUSIC-TOPIC): a music bed is
    # audible in the voice gaps and its mood matches the
    # topic. Gap windows = quietest 0.5 s slices of the mix.
    gap_rms = _music_gap_rms(video_path)
    if gap_rms is not None:
        mood = str(plan_info.get("music_mood") or "")
        topic_txt = (str(plan_info.get("ordered_topic") or "")
                     + " " + str(plan_info.get("caption_words")
                                 or ""))
        mood_ok = True
        if mood:
            import hark_render as _hr_m
            mood_ok = (_hr_m.music_mood_for(topic_txt) == mood)
        checks.append(_check(
            "TRAIT-MUSIC", gap_rms >= 0.004 and mood_ok,
            f"music bed RMS in voice gaps {gap_rms:.4f} "
            f"(floor 0.004); mood {mood or 'unset'} "
            f"{'matches topic' if mood_ok else 'MISMATCHES topic'}"))

    # TRAIT-ENDCARD: final second carries the channel endcard
    # (dark frame, bright center text).
    last = arrs[-1]
    center = _bright_share(_zone(last, 0.40, 0.58, 0.15, 0.85))
    checks.append(_check(
        "TRAIT-ENDCARD", center >= 0.01,
        f"endcard center bright share {center:.3f} (floor 0.010)"))
    return checks


def trait_fails(checks):
    return [c for c in checks or [] if c.get("status") == "FAIL"]
