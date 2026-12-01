"""tesseract_styles.py — Julie's Tesseract motion-graphics spec.

Wave-1 wiring for Mirage Tesseract (free local creative
engine for agents; source and licence notes in
TESSERACT_CREDITS.md). Julie builds an editable Tesseract
project SPEC here: layers, keyframes with easing, masks,
per-character karaoke caption animation and audio gain
curves, laid out on Hark beat patterns (hook title at top,
a graphic beat about every 3 seconds, karaoke captions at
the bottom in a face/main-subject-safe zone).

RENDER HOLD: Julie's Cloudflare Worker cannot execute the
tsrct binary, so Julie emits the spec only. Rendering stays
held (TESSERACT_RENDER=0) until a render host (divya VM or
Kaggle) is proven with the pinned CLI. A spec is not a film;
no Tesseract render is claimed until a host renders one and
the film passes the taste gates.
"""
import os

TESSERACT_CLI_PINNED = "0.8.0"
RENDER_ENV = "TESSERACT_RENDER"

BEAT_INTERVAL_S = 3.0        # Hark graphic-beat cadence
BEAT_MAX_GAP_S = 4.5         # a longer silent gap reads boring
EASINGS = ("ease_out_cubic", "ease_in_out", "elastic_out",
           "bounce_out", "linear")

# Caption zones as normalised (x, y, w, h) boxes, tried in
# order. Bottom-centre is the Hark default; the others are
# fallbacks when a face/person/main subject sits there.
CAPTION_ZONES = {
    "bottom-centre": (0.10, 0.84, 0.80, 0.12),
    "top-centre": (0.10, 0.04, 0.80, 0.12),
    "left-centre": (0.03, 0.44, 0.34, 0.14),
    "right-centre": (0.63, 0.44, 0.34, 0.14),
}
HOOK_ZONE = (0.06, 0.04, 0.88, 0.16)   # hook title, top


def _overlaps(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return not (ax + aw <= bx or bx + bw <= ax
                or ay + ah <= by or by + bh <= ay)


def safe_caption_zone(subject_boxes=None):
    """First caption zone that covers no face/person/main
    subject box. Falls back to bottom-centre with a flag
    when every zone is occupied (caller must reframe)."""
    boxes = [tuple(b) for b in (subject_boxes or [])]
    for name, zone in CAPTION_ZONES.items():
        if not any(_overlaps(zone, b) for b in boxes):
            return {"zone": name, "box": zone, "safe": True}
    return {"zone": "bottom-centre",
            "box": CAPTION_ZONES["bottom-centre"],
            "safe": False}


def _caption_layer(text, start, end, zone):
    """Karaoke caption layer: per-character highlight
    animation, yellow keyword emphasis, eased entry."""
    chars = []
    span = max(end - start, 0.1)
    n = max(len(text), 1)
    for i, ch in enumerate(text):
        t0 = start + span * i / n
        chars.append({
            "char": ch,
            "keyframes": [
                {"t": round(t0, 3), "opacity": 0.35,
                 "easing": "linear"},
                {"t": round(t0 + 0.08, 3), "opacity": 1.0,
                 "easing": "ease_out_cubic"},
            ],
        })
    return {
        "kind": "caption_karaoke",
        "text": text,
        "start": start, "end": end,
        "box": zone["box"], "zone": zone["zone"],
        "per_character": chars,
        "highlight": "keyword_yellow",
        "mask": {"kind": "rounded_rect", "feather_px": 6},
    }


def _graphic_layer(beat, start, end):
    return {
        "kind": "graphic_beat",
        "beat_kind": beat.get("kind") or "stat",
        "data": beat.get("data"),
        "start": start, "end": end,
        "box": (0.08, 0.30, 0.84, 0.40),
        "keyframes": [
            {"t": start, "scale": 0.92, "opacity": 0.0,
             "easing": "ease_out_cubic"},
            {"t": round(start + 0.25, 3), "scale": 1.0,
             "opacity": 1.0, "easing": "elastic_out"},
            {"t": round(end - 0.2, 3), "opacity": 1.0,
             "easing": "linear"},
            {"t": end, "opacity": 0.0,
             "easing": "ease_in_out"},
        ],
        "mask": {"kind": "track_matte",
                 "note": "graphics stay off face/subject"},
    }


def _audio_curve(duration, narration_spans=None):
    """Music bed gain curve: ducked under narration,
    eased back up in gaps. Gain in dB keyframes."""
    pts = [{"t": 0.0, "gain_db": -6.0, "easing": "linear"}]
    for s, e in (narration_spans or []):
        pts.append({"t": round(max(s - 0.15, 0.0), 3),
                    "gain_db": -16.0, "easing": "ease_in_out"})
        pts.append({"t": round(e + 0.15, 3),
                    "gain_db": -6.0, "easing": "ease_in_out"})
    pts.append({"t": round(duration, 3), "gain_db": -6.0,
                "easing": "linear"})
    return {"kind": "music_bed", "gain_curve": pts,
            "rule": "constant perceived level; no ramp-up "
                    "from quiet at film start"}


def build_project_spec(hook_title, beats, captions,
                       duration_s, width=1920, height=1080,
                       vertical_mode="full_frame",
                       subject_boxes=None,
                       narration_spans=None):
    """Build the Tesseract project spec (data only).

    beats: [{kind, data, start?, end?}] — missing times are
    laid out on the ~3s Hark cadence. captions:
    [{text, start, end}]. Returns the spec dict; run
    validate_spec before handing it to any render host."""
    zone = safe_caption_zone(subject_boxes)
    layers = [{
        "kind": "hook_title",
        "text": hook_title,
        "box": HOOK_ZONE,
        "start": 0.0, "end": round(min(4.0, duration_s), 3),
        "keyframes": [
            {"t": 0.0, "y_offset": -24, "opacity": 0.0,
             "easing": "ease_out_cubic"},
            {"t": 0.35, "y_offset": 0, "opacity": 1.0,
             "easing": "ease_out_cubic"},
        ],
    }]
    t = 0.0
    for beat in beats or []:
        start = float(beat.get("start", t))
        end = float(beat.get("end", start + BEAT_INTERVAL_S))
        layers.append(_graphic_layer(beat, start, end))
        t = end
    for cap in captions or []:
        layers.append(_caption_layer(
            str(cap.get("text") or ""),
            float(cap.get("start") or 0),
            float(cap.get("end") or 0), zone))
    layers.append(_audio_curve(float(duration_s),
                               narration_spans))
    return {
        "engine": "tesseract",
        "cli_pinned": TESSERACT_CLI_PINNED,
        "project_format": ".tsrct (editable; spec emitted "
                          "by Julie, render held)",
        "width": width, "height": height,
        "duration_s": float(duration_s),
        "vertical_mode": vertical_mode,
        "caption_zone": zone,
        "subject_boxes": [list(b) for b in
                          (subject_boxes or [])],
        "layers": layers,
        "export": {
            "mp4_linux": "--encoder-backend "
                         "external-ffmpeg-command "
                         "(libx264 + AAC); Linux bundle "
                         "has no H.264 encoder",
            "max": "4K60",
        },
    }


def validate_spec(spec):
    """Taste problems in a spec; empty list = clean.
    Mirrors the TASTE-TESSERACT-* director gates."""
    problems = []
    vmode = str(spec.get("vertical_mode") or "")
    if vmode in ("blur_pad", "blurred", "letterbox"):
        problems.append(
            f"vertical_mode={vmode}: blur-pad/letterbox "
            "vertical is banned; full-frame crop/pan only")
    zone = spec.get("caption_zone") or {}
    if zone.get("safe") is False:
        problems.append(
            "captions cover the face/person/main subject "
            "in every zone; reframe the shot")
    boxes = [tuple(b) for b in spec.get("subject_boxes")
             or []]
    for layer in spec.get("layers") or []:
        if layer.get("kind") == "caption_karaoke":
            box = tuple(layer.get("box") or (0, 0, 0, 0))
            if any(_overlaps(box, b) for b in boxes):
                problems.append(
                    "caption layer overlaps a face/person/"
                    "main-subject box")
                break
    beats = sorted(
        (l["start"], l["end"]) for l in spec.get("layers")
        or [] if l.get("kind") == "graphic_beat")
    prev_end = 0.0
    for start, end in beats:
        if start - prev_end > BEAT_MAX_GAP_S:
            problems.append(
                f"graphic-beat gap {start - prev_end:.1f}s "
                f"exceeds {BEAT_MAX_GAP_S}s (Hark cadence "
                f"~{BEAT_INTERVAL_S:.0f}s)")
        prev_end = max(prev_end, end)
    return problems


def render_status():
    """Rendering is held until a host proves the pinned
    CLI. Julie's Worker cannot execute the tsrct binary."""
    if os.environ.get(RENDER_ENV) == "1":
        return {"render": "enabled",
                "cli_pinned": TESSERACT_CLI_PINNED}
    return {
        "render": "held",
        "cli_pinned": TESSERACT_CLI_PINNED,
        "reason": "TESSERACT_RENDER=0: Julie's Cloudflare "
                  "Worker cannot execute the tsrct "
                  "binary; spec-only until a render host "
                  "(divya VM / Kaggle) is proven",
    }
