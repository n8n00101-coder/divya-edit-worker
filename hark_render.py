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


def _footer_metrics(height):
    """Footer wordmark font size. dec18: 28 landscape / 34
    portrait were raw constants — height-relative the
    landscape footer read 2.59% of frame height vs portrait
    1.77% (~1.46x heavier). Scale with frame height;
    portrait exact (34), landscape 19."""
    return max(1, round(34 * height / 1920))

def _endcard_metrics(height):
    """(y, font_size) for the closing WHO TAUGHT US card.
    dec18: y=860/font 96 were portrait-raw — on a 1920x1080
    long film the card sat at 79.6% of frame height (portrait
    44.8%, near centre) at 8.9% of height (portrait 5.0%).
    Scale both with frame height; portrait exact (860, 96)."""
    return (round(860 * height / 1920),
            max(1, round(96 * height / 1920)))

def _card_overlay_metrics(height):
    """Ambient glow / source microtext / pill geometry.
    dec18: glow radii 430/310/200, drift 170/130, centre
    cy0+330, source font 24 at cy1-40 and pill font 34 with
    54px height were portrait-raw — on 1920x1080 each read
    ~1.8x heavier relative to frame height and the glow
    centre sat far below the card middle. Scale all with
    frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {
        "glow_dx": r(170), "glow_dy_off": r(330),
        "glow_dy": r(130),
        "glow_radii": tuple(r(v) for v in (430, 310, 200)),
        "src_font": r(24), "src_off": r(40),
        "pill_font": r(34), "pill_x": r(24), "pill_y": r(27),
        "pill_pad": r(64), "pill_h": r(54), "pill_r": r(26),
        "pill_dot_x": r(16), "pill_dot_y": r(19),
        "pill_dot": r(16), "pill_text_x": r(44),
        "pill_outline": r(2),
    }

def _card_frame_metrics(height):
    """Glass-card frame + top accent geometry. dec18: corner
    radius 36, outline 3 and accent inset 40 / top 12 /
    height 12 / radius 6 were portrait-raw — on 1920x1080
    each read ~1.8x heavier relative to frame height.
    Scale with frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {"radius": r(36), "outline": r(3),
            "accent_x": r(40), "accent_top": r(12),
            "accent_h": r(12), "accent_r": r(6)}


def _title_max_w(width):
    """Title fit width. dec18: W-70 left a 35px side margin
    on any canvas — 3.2% of portrait width but only 1.8%
    of landscape, so long titles ran to the frame edge.
    Scale the 70px total margin with frame width;
    portrait exact (1010)."""
    return width - round(70 * width / 1080)


def _title_font_size(width, height):
    """Persistent title font size. dec18: 66 landscape / 94
    portrait were raw binary constants — on a 1280x720 long
    film the title read 9.2% of frame height (6.1% at
    1920x1080) and on 720x1280 portrait 7.3% (4.9% at
    1080x1920). Scale each orientation from its reference
    height; both reference canvases exact (94 / 66)."""
    if width > height:
        return max(1, round(66 * height / 1080))
    return max(1, round(94 * height / 1920))

def _spark_metrics(height):
    """Ambient spark radius range + drift speed. dec18:
    radius 1.5-3.5 and drift 16px/s were portrait-raw — on
    1920x1080 each spark read ~1.8x larger relative to frame
    height and crossed the frame ~1.8x faster. Scale both
    with frame height; portrait exact. Count stays 90:
    landscape/portrait areas are equal."""
    k = height / 1920
    return {"r_lo": 1.5 * k, "r_hi": 3.5 * k, "drift": 16 * k}


def _chip_metrics(height):
    """Keyword chip font/padding/radius/outline/gap. dec18:
    font 36, pad 22/12, radius 18, outline 2, gap 18 were
    portrait-raw — on 1920x1080 each read ~1.8x heavier
    relative to frame height. Scale with frame height;
    portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {"font": r(36), "pad_x": r(22), "pad_y": r(12),
            "radius": r(18), "outline": r(2), "gap": r(18)}


def _pulse_metrics(height):
    """Pulse-ring radius range + stroke. dec18: r 70+120*ph,
    width 4 were portrait-raw — on 1920x1080 the ring read
    ~1.8x larger relative to frame height (19.8% vs 9.9% at
    full expansion). Scale with frame height; portrait
    exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {"r_lo": r(70), "r_span": r(120), "width": r(4)}


def _glow_offsets(height):
    """Text glow halo offsets. dec18: (4,0)/(-4,0)/(0,4)/
    (0,-4)/(3,3)/(-3,-3) were portrait-raw — on 1920x1080
    the halo read ~1.8x thicker relative to frame height.
    Scale with frame height; portrait exact."""
    k = height / 1920
    a = max(1, round(4 * k)); b = max(1, round(3 * k))
    return [(a, 0), (-a, 0), (0, a), (0, -a), (b, b), (-b, -b)]


def _motion_metrics(height):
    """Beat bob / entrance slide amplitudes. dec18: bob 6,
    icon bob 9, slide 46 were portrait-raw — on 1920x1080
    each moved ~1.8x farther relative to frame height.
    Scale with frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {"bob": r(6), "gbob": r(9), "slide": r(46)}


def _beat_text_metrics(height):
    """Beat font sizes + mid_y/label_y text offsets. dec18:
    fonts 92/128/170/190/58/66/40/76/60/64/44/104/118/54 and
    offsets -90/-62/-80/-70/-60/-44/+40/-120 (kinetic step
    118) were portrait-raw — on 1920x1080 each read ~1.8x
    larger relative to frame height, so beat text crowded
    the card vertically. Scale with frame height; portrait
    exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    s = lambda v: round(v * k)
    return {
        "q_font": r(92), "ring_font": r(128),
        "counter_font": r(170), "year_font": r(190),
        "year_sub_font": r(58), "list_font": r(66),
        "list_sub_font": r(40), "compare_font": r(76),
        "vs_font": r(60), "quote_font": r(64),
        "quote_name_font": r(44), "trend_font": r(170),
        "icon_kw_font": r(92), "kinetic_font": r(104),
        "statement_font": r(118), "label_font": r(54),
        "q_y": s(-90), "ring_y": s(-62), "counter_y": s(-80),
        "year_y": s(-70), "compare_y": s(-60),
        "vs_y": s(-44), "quote_name_off": s(40),
        "trend_y": s(-90), "kinetic_y": s(-120),
        "kinetic_step": r(118), "statement_y": s(-70),
    }


def _beat_icon_metrics(height):
    """Beat icon sizes + progress-underline offsets. dec18:
    icons 64/40/54/120/72 and underline offsets 150/160,
    kinetic +16/+26, statement +12/+22 (radius 5) were
    portrait-raw — on 1920x1080 each read ~1.8x larger
    relative to frame height, so icons crowded the card
    and underlines sat too far below their text. Scale
    with frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {
        "q_icon": r(64), "counter_icon": r(64),
        "ring_icon": r(40), "year_icon": r(54),
        "scene_icon": r(120), "statement_icon": r(72),
        "q_underline_y": r(150), "q_underline_y2": r(160),
        "kinetic_underline_off": r(16),
        "kinetic_underline_off2": r(26),
        "statement_underline_off": r(12),
        "statement_underline_off2": r(22),
        "underline_radius": r(5),
    }


def _beat_geo_metrics(height):
    """Network/list beat geometry. dec18: network node
    radius 150-300, line 3, node 11, centre 46, icon 30
    and list ellipse 70/160/90, icon 115/45/26, text
    190/+2/+76 were portrait-raw — on 1920x1080 each
    read ~1.8x larger relative to frame height, so the
    network burst overflowed the card and list rows
    crowded. Scale with frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {
        "net_r_min": r(150), "net_r_max": r(300),
        "net_line_w": r(3), "net_node_r": r(11),
        "net_centre_r": r(46), "net_centre_icon": r(30),
        "list_ellipse_x": r(70), "list_ellipse_x2": r(160),
        "list_ellipse_h": r(90), "list_icon_x": r(115),
        "list_icon_y": r(45), "list_icon": r(26),
        "list_text_x": r(190), "list_text_y": r(2),
        "list_sub_y": r(76),
    }


def _beat_line_metrics(height):
    """Year/compare/trend beat line geometry. dec18: year
    rule half-width 260, y -90, width 6; compare rule
    margin 80, y +90, width 6; trend points x -320 step
    16, y +120, amp 26, slope 1.1, width 5 were
    portrait-raw — on 1920x1080 each read ~1.8x larger
    relative to frame height, so rules sat too far from
    their text and the trend line crowded the card.
    Scale with frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    s = lambda v: round(v * k)
    return {
        "year_line_half": r(260), "year_line_y": s(-90),
        "year_line_w": r(6), "compare_margin": r(80),
        "compare_line_y": r(90), "compare_line_w": r(6),
        "trend_x0": s(-320), "trend_dx": r(16),
        "trend_y": r(120), "trend_amp": r(26),
        "trend_slope": 1.1 * k, "trend_line_w": r(5),
    }


def _beat_text_widths(card_w):
    """Beat text max-widths + underline width. dec18:
    max_w cw-120 / cw-140 and underline cw-300 were
    portrait-raw — portrait card cw~974 gives 12.3%/14.4%
    side margins and a 69% underline, but landscape
    cw~1732 shrinks margins to 6.9%/8.1% (text runs to
    the card edge) and stretches the underline to 83%.
    Scale insets with card width; portrait exact."""
    r = lambda v: round(v * card_w / 974)
    # dec18: underline draw gate _uw > 4 was portrait-raw —
    # 4px is 0.59% of the portrait underline (674) but
    # 0.33% of landscape (1198), so the progress bar
    # appeared at half the relative progress. Gate scales
    # with card width; portrait exact (4), landscape 7.
    return {"text_w": card_w - r(120),
            "quote_w": card_w - r(140),
            "underline_w": card_w - r(300),
            "underline_gate": max(1, r(4))}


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
    x = cx - tw / 2 - bb[0]
    if glow:
        for dx, dy in _glow_offsets(H):
            d.text((x + dx, y + dy), s, font=font, fill=glow)
    d.text((x, y), s, font=font, fill=fill)
    return tw


def _wrap_lines(d, s, font, max_w, max_lines=3):
    """Word-boundary wrap; never cuts a word. Extra words beyond
    max_lines shrink the font instead (caller re-fits)."""
    words = str(s or "").split()
    lines, cur = [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        bb = d.textbbox((0, 0), trial, font=font)
        if bb[2] - bb[0] <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines[:max_lines]


def _shrink_metrics(height):
    """Font shrink floors/step. dec18: wrapped floor 26, fit
    floor 24, step 4 were portrait-raw — beat/title fonts are
    H-scaled, so landscape label_font 30 got one shrink step
    (30->26) before the floor stopped it and _wrap_lines
    silently dropped words past max_lines; portrait 54
    shrinks to 26. Scale with frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {"wrapped_floor": r(26), "fit_floor": r(24),
            "step": r(4)}


def _default_max_w(width):
    """Default wrapped/fit text width. dec18: max_w=880 default
    was portrait-raw — 81.5% of portrait width but only 45.8%
    of landscape 1920, so a caller omitting max_w would shrink
    landscape text into a narrow column. Scale with frame
    width; portrait exact (880)."""
    return round(880 * width / 1080)


def _draw_wrapped_c(d, cx, y, s, size, fill, max_w=None,
                    glow=None, max_lines=3):
    """Wrapped centered text that always fits max_w: shrink the
    font until the wrap fits max_lines (D3 truncation fix)."""
    if max_w is None:
        max_w = _default_max_w(W)
    _sm = _shrink_metrics(H)
    sz = int(size)
    while sz > _sm["wrapped_floor"]:
        font = _font(sz)
        lines = _wrap_lines(d, s, font, max_w, max_lines + 2)
        if len(lines) <= max_lines:
            break
        sz -= _sm["step"]
    font = _font(sz)
    lines = _wrap_lines(d, s, font, max_w, max_lines)
    lh = int(sz * 1.18)
    for i, ln in enumerate(lines):
        _text_c(d, cx, y + i * lh, ln, font, fill, glow=glow)
    return y + len(lines) * lh


def _fit_font(d, s, size, max_w=None):
    """Shrink-to-fit: label text never clips at the card edge
    (best-method 2026-12-04 frame defect: '...LIGHTING UP PAI')."""
    if max_w is None:
        max_w = _default_max_w(W)
    _sm = _shrink_metrics(H)
    sz = int(size)
    while sz > _sm["fit_floor"]:
        f = _font(sz)
        bb = d.textbbox((0, 0), str(s), font=f)
        if bb[2] - bb[0] <= max_w:
            return f
        sz -= _sm["step"]
    return _font(_sm["fit_floor"])


def _ease(p):
    return 1 - (1 - min(1.0, max(0.0, p))) ** 3


def _ease_out_back(p):
    """Entrance overshoot (BRAIN RULE ANIM-LIVE): graphics pop
    in with a slight overshoot instead of fading flat, so a
    beat change reads as live motion, not a static swap."""
    p = min(1.0, max(0.0, p))
    c = 1.70158
    return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2


def _reveal_words(text, p):
    """Voice-synced label reveal: supporting words appear as
    the beat's spoken progress advances (full by 70%)."""
    ws = str(text or "").split()
    if not ws:
        return ""
    n = max(1, int(math.ceil(min(1.0, p / 0.7) * len(ws))))
    return " ".join(ws[:n])


def _chip(d, cx, cy, text, font, on=True):
    """Keyword chip with the word centered on both axes by
    glyph measurement (BRAIN RULE CAP-CENTER applied to
    chips: no word touches a chip edge)."""
    bb = d.textbbox((0, 0), text, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    _cm = _chip_metrics(H)
    pad_x, pad_y = _cm["pad_x"], _cm["pad_y"]
    x0, y0 = cx - tw / 2 - pad_x, cy - th / 2 - pad_y
    x1, y1 = cx + tw / 2 + pad_x, cy + th / 2 + pad_y
    d.rounded_rectangle([x0, y0, x1, y1], radius=_cm["radius"],
                        fill=(255, 196, 0, 235) if on
                        else (60, 60, 60, 160),
                        outline=(255, 220, 120, 200),
                        width=_cm["outline"])
    d.text((cx - tw / 2 - bb[0], cy - th / 2 - bb[1]), text,
           font=font, fill=BLK if on else (160, 160, 160))
    return x1 - x0


def _pulse_rings(d, cx, cy, t, anchor):
    """Expanding rings from the beat anchor moment — motion
    tied to the spoken keyword, repeating while held."""
    if t < anchor:
        return
    for k in range(2):
        ph = ((t - anchor) / 1.3 + k * 0.5) % 1.0
        _pm = _pulse_metrics(H)
        r = _pm["r_lo"] + _pm["r_span"] * ph
        a = int(110 * (1 - ph))
        if a > 4:
            d.ellipse([cx - r, cy - r, cx + r, cy + r],
                      outline=(255, 196, 0, a),
                      width=_pm["width"])


def _icon_stroke(height, s, frac, floor_ref):
    """Icon stroke width. dec18: floors max(2/3, int(frac*s))
    were portrait-raw — s already H-scales, so on 1920x1080
    small icons (list s15, net s17) hit the fixed floor and
    strokes read 20% of icon size vs 11.5% portrait. Scale
    the floor with frame height; portrait exact."""
    floor = max(1, round(floor_ref * height / 1920))
    return max(floor, int(frac * s))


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
                   fill=(20, 20, 20), width=_icon_stroke(H, s, 0.09, 2))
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
                   width=_icon_stroke(H, s, 0.12, 3))
        for dx in (-0.35, 0.35):
            d.ellipse([cx + dx * s - 0.08 * s, cy - 0.25 * s,
                       cx + dx * s + 0.08 * s, cy - 0.09 * s],
                      fill=col)
        d.arc([cx - 0.45 * s, cy + 0.05 * s, cx + 0.45 * s,
               cy + 0.75 * s], 200, 340, fill=col,
              width=_icon_stroke(H, s, 0.1, 3))
    elif kind == "quote":
        _text_c(d, cx, cy - int(0.7 * s), "“", _font(int(1.8 * s)),
                col)


def _ring_metrics(height):
    """Progress-ring stroke. dec18: width 26 was portrait-raw
    — ring radius scales with min(card) so landscape r~124
    vs portrait r~204, and the fixed 26 stroke read 21% of
    radius landscape vs 13% portrait (~1.6x heavier). Scale
    with frame height; portrait exact."""
    return {"width": max(1, round(26 * height / 1920))}


def _ring(d, cx, cy, r, frac, col, width=None):
    if width is None:
        width = _ring_metrics(H)["width"]
    d.ellipse([cx - r, cy - r, cx + r, cy + r],
              outline=(90, 90, 90), width=width)
    if frac > 0:
        d.arc([cx - r, cy - r, cx + r, cy + r], start=-90,
              end=-90 + 360 * frac, fill=col, width=width)


def _default_card(width, height):
    """Fallback beat card. dec18: (53,451,1027,1484) was
    portrait-raw — on 1920x1080 it covered only the left
    half and ran past the bottom edge (1484 > 1080), so a
    card-less beat drew clipped/off-canvas. Scale each axis
    from the portrait reference; portrait exact."""
    return (round(53 * width / 1080),
            round(451 * height / 1920),
            round(1027 * width / 1080),
            round(1484 * height / 1920))


def _draw_beat(d, beat, p, t, card=None):
    """Beat graphics composed inside the card zone (D7/D12):
    icon band, main graphic, wrapped supporting label — scaled
    to the card, never fixed frame coordinates. Count-ups start
    at the beat's spoken anchor time (D11)."""
    kind = beat.get("kind", "statement")
    data = beat.get("data") or {}
    cx0, cy0, cx1, cy1 = card or _default_card(W, H)
    cx = (cx0 + cx1) // 2
    cw, ch = cx1 - cx0, cy1 - cy0
    label_y = cy1 - int(ch * 0.30)
    mid_y = cy0 + int(ch * 0.38)
    anchor = float(beat.get("anchor", beat.get("start", 0)))
    start = float(beat.get("start", 0))
    # animation progress: begins at the anchor word, completes
    # in ~0.9 s, then holds (voice-synced, D11)
    ap = _ease(min(1.0, max(0.0, (t - anchor) / 0.9))) \
        if t >= anchor else _ease(min(1.0, (t - start) / 0.3)) * 0.15
    _mm = _motion_metrics(H)
    _bm = _beat_text_metrics(H)
    _bi = _beat_icon_metrics(H)
    _bg = _beat_geo_metrics(H)
    _bl = _beat_line_metrics(H)
    _bw = _beat_text_widths(cw)
    bob = int(_mm["bob"] * math.sin(t * 2.2))
    label = str(data.get("label", ""))
    # Entrance pop: graphics scale in with overshoot over the
    # first 0.35 s of the beat (ANIM-LIVE).
    pop = _ease_out_back((t - start) / 0.35)
    slide = int((1 - _ease((t - start) / 0.35))
                * _mm["slide"])
    if kind == "question":
        _pulse_rings(d, cx, cy0 + int(ch * 0.16), t, anchor)
        _icon(d, data.get("icon", "sad"), cx, cy0 + int(ch * 0.16) + bob + slide,
              int(_bi["q_icon"] * (0.7 + 0.3 * pop)), YEL)
        _draw_wrapped_c(d, cx, mid_y + _bm["q_y"] + slide,
                        str(data.get("text", "")),
                        int(_bm["q_font"] * (0.85 + 0.15 * pop)), WHI,
                        max_w=_bw["text_w"],
                        glow=(70, 70, 70), max_lines=3)
        _uw = int(_bw["underline_w"] * min(1.0, max(0.0, p)))
        if _uw > _bw["underline_gate"]:
            d.rounded_rectangle(
                [cx - _uw // 2, mid_y + _bi["q_underline_y"], cx + _uw // 2,
                 mid_y + _bi["q_underline_y2"]],
                radius=_bi["underline_radius"], fill=YEL)
    elif kind == "ring":
        pct = max(0.0, min(100.0, float(data.get("pct", 0))))
        col = RED if data.get("color") == "red" else YEL
        r = int(min(cw, ch) * 0.21)
        _ring(d, cx, mid_y, r, pct / 100.0 * ap, col)
        _text_c(d, cx, mid_y + _bm["ring_y"], f"{int(pct * ap)}%",
                _font(_bm["ring_font"]), col, glow=(100, 60, 0))
        _icon(d, data.get("icon", "sad"), cx, cy0 + int(ch * 0.14),
              _bi["ring_icon"], WHI)
    elif kind == "counter":
        val = float(data.get("value", 0))
        n = int(val * ap)
        _pulse_rings(d, cx, cy0 + int(ch * 0.15), t, anchor)
        _icon(d, data.get("icon", "people"), cx,
              cy0 + int(ch * 0.15) + bob + slide,
              int(_bi["counter_icon"] * (0.7 + 0.3 * pop)), YEL)
        _text_c(d, cx, mid_y + _bm["counter_y"] + slide,
                f"{n:,}{data.get('suffix', '')}",
                _font(int(_bm["counter_font"] * (0.85 + 0.15 * pop))), YEL,
                glow=(120, 80, 0))
    elif kind == "year":
        _icon(d, data.get("icon", "doc"), cx,
              cy0 + int(ch * 0.15), _bi["year_icon"], WHI)
        d.line([cx - _bl["year_line_half"],
                mid_y + _bl["year_line_y"],
                cx + _bl["year_line_half"],
                mid_y + _bl["year_line_y"]],
               fill=YEL, width=_bl["year_line_w"])
        _text_c(d, cx, mid_y + _bm["year_y"], str(data.get("year", "")),
                _font(_bm["year_font"]), YEL, glow=(120, 80, 0))
        _draw_wrapped_c(d, cx, label_y, str(data.get("sub", "")),
                        _bm["year_sub_font"], RED, max_w=_bw["text_w"], glow=(90, 0, 0))
        return
    elif kind == "network":
        cy = mid_y + int(ch * 0.08)
        rng = random.Random(7)
        nodes = []
        for i in range(14):
            a = i / 14 * 2 * math.pi + rng.uniform(-0.15, 0.15)
            r = rng.uniform(_bg["net_r_min"], _bg["net_r_max"])
            nodes.append((cx + r * math.cos(a),
                          cy + r * math.sin(a) * 0.72))
        shown = int(len(nodes) * _ease(min(1.0, p * 1.8)))
        for (nx, ny) in nodes[:shown]:
            d.line([cx, cy, nx, ny], fill=(200, 160, 40),
                   width=_bg["net_line_w"])
            _nr = _bg["net_node_r"]
            d.ellipse([nx - _nr, ny - _nr, nx + _nr, ny + _nr],
                      fill=WHI)
        _cr = _bg["net_centre_r"]
        d.ellipse([cx - _cr, cy - _cr, cx + _cr, cy + _cr],
                  fill=YEL)
        _icon(d, "star", cx, cy, _bg["net_centre_icon"], BLK)
    elif kind == "list":
        rows = (data.get("rows") or [])[:3]
        rh = int(ch * 0.52 / max(1, len(rows)))
        for i, row in enumerate(rows):
            y = cy0 + int(ch * 0.12) + i * rh
            on = p * len(rows) > i
            col = YEL if on else (110, 110, 110)
            d.ellipse([cx0 + _bg["list_ellipse_x"], y,
                       cx0 + _bg["list_ellipse_x2"],
                       y + _bg["list_ellipse_h"]], fill=col)
            _icon(d, row[0] if row else "person",
                  cx0 + _bg["list_icon_x"],
                  y + _bg["list_icon_y"], _bg["list_icon"], BLK)
            d.text((cx0 + _bg["list_text_x"],
                    y + _bg["list_text_y"]),
                   str(row[1] if len(row) > 1 else ""),
                   font=_font(_bm["list_font"]),
                   fill=WHI if on else (110, 110, 110))
            if len(row) > 2 and row[2]:
                d.text((cx0 + _bg["list_text_x"],
                        y + _bg["list_sub_y"]), str(row[2]),
                       font=_font(_bm["list_sub_font"]), fill=col)
    elif kind == "compare":
        _draw_wrapped_c(d, cx - int(cw * 0.25), mid_y + _bm["compare_y"],
                        str(data.get("a", "")), _bm["compare_font"], GRY,
                        max_w=int(cw * 0.42), max_lines=2)
        _text_c(d, cx, mid_y + _bm["vs_y"], "VS", _font(_bm["vs_font"]), WHI)
        _draw_wrapped_c(d, cx + int(cw * 0.25), mid_y + _bm["compare_y"],
                        str(data.get("b", "")), _bm["compare_font"], YEL,
                        max_w=int(cw * 0.42), max_lines=2,
                        glow=(120, 80, 0))
        d.line([cx0 + _bl["compare_margin"],
                mid_y + _bl["compare_line_y"],
                cx1 - _bl["compare_margin"],
                mid_y + _bl["compare_line_y"]],
               fill=YEL, width=_bl["compare_line_w"])
        label = str(data.get("line", label))
    elif kind == "quote":
        _draw_wrapped_c(d, cx, cy0 + int(ch * 0.16),
                        "\u201c" + str(data.get("text", "")) + "\u201d",
                        _bm["quote_font"], WHI, max_w=_bw["quote_w"], max_lines=4)
        _text_c(d, cx, label_y + _bm["quote_name_off"], str(data.get("name", "")),
                _font(_bm["quote_name_font"]), YEL, glow=(120, 80, 0))
        return
    elif kind == "trend":
        pct = max(0.0, min(100.0, float(data.get("pct", 0))))
        _up = str(data.get("dir") or "down") == "up"
        if pct:
            _text_c(d, cx, mid_y + _bm["trend_y"],
                    f"{'+' if _up else '-'}{int(pct * ap)}%",
                    _font(_bm["trend_font"]), YEL if _up else RED,
                    glow=(90, 70, 0) if _up else (90, 0, 0))
        pts = []
        for i in range(41):
            x = cx + _bl["trend_x0"] + i * _bl["trend_dx"]
            y = mid_y + _bl["trend_y"] \
                + _bl["trend_amp"] * math.sin(i / 3.0) \
                + (-i * _bl["trend_slope"] if _up
                   else i * _bl["trend_slope"])
            pts.append((x, y))
        d.line(pts, fill=YEL if _up else RED,
               width=_bl["trend_line_w"])
    elif kind == "icon_scene":
        # Big icon scene: the icon owns the card's upper half,
        # keyword sits under it (distinct from statement's
        # icon+keyword pair and kinetic_text's type-only beat).
        _gb = int(_mm["gbob"] * math.sin(t * 2.6))
        _pulse_rings(d, cx, cy0 + int(ch * 0.24), t, anchor)
        _icon(d, data.get("icon", "person"), cx,
              cy0 + int(ch * 0.24) + _gb + slide,
              int(_bi["scene_icon"] * (0.7 + 0.3 * pop)), YEL)
        _draw_wrapped_c(
            d, cx, mid_y + int(ch * 0.10) + slide,
            str(data.get("keyword", "")),
            int(_bm["icon_kw_font"] * (0.85 + 0.15 * pop)), WHI,
            max_w=_bw["text_w"], max_lines=2, glow=(70, 70, 70))
    elif kind == "kinetic_text":
        # Kinetic keyword: words land staggered with the voice
        # progress, alternating white/yellow, no icon.
        _words_kw = str(data.get("keyword", "")).split() or ["POINT"]
        _shown = max(1, int(len(_words_kw)
                            * min(1.0, 0.25 + p)))
        _y = mid_y + _bm["kinetic_y"] + slide
        for _wi, _w in enumerate(_words_kw[:_shown]):
            _text_c(d, cx, _y + _wi * _bm["kinetic_step"], _w,
                    _font(int(_bm["kinetic_font"] * (0.85 + 0.15 * pop))),
                    YEL if _wi % 2 else WHI,
                    glow=(90, 70, 0) if _wi % 2 else (60, 60, 60))
        _uw = int(_bw["underline_w"] * min(1.0, max(0.0, p)))
        if _uw > _bw["underline_gate"]:
            d.rounded_rectangle(
                [cx - _uw // 2, _y + len(_words_kw[:_shown]) * _bm["kinetic_step"]
                 + _bi["kinetic_underline_off"],
                 cx + _uw // 2,
                 _y + len(_words_kw[:_shown]) * _bm["kinetic_step"]
                 + _bi["kinetic_underline_off2"]],
                radius=_bi["underline_radius"], fill=YEL)
    else:  # statement (default; also absorbs legacy burst)
        # Icon + keyword bob together (large-area motion so a
        # held statement beat never reads frozen).
        _gb = int(_mm["gbob"] * math.sin(t * 2.6))
        _pulse_rings(d, cx, cy0 + int(ch * 0.16), t, anchor)
        _icon(d, data.get("icon", "person"), cx,
              cy0 + int(ch * 0.16) + _gb + slide,
              int(_bi["statement_icon"] * (0.7 + 0.3 * pop)), YEL)
        _kw_end = _draw_wrapped_c(
            d, cx, mid_y + _bm["statement_y"] + _gb + slide,
            str(data.get("keyword", "")),
            int(_bm["statement_font"] * (0.85 + 0.15 * pop)), YEL,
            max_w=_bw["text_w"], max_lines=2, glow=(120, 80, 0))
        # Progress underline grows across the beat, below the
        # wrapped keyword (never striking through it).
        _uw = int(_bw["underline_w"] * min(1.0, max(0.0, p)))
        if _uw > _bw["underline_gate"]:
            d.rounded_rectangle(
                [cx - _uw // 2, _kw_end + _bi["statement_underline_off"],
                 cx + _uw // 2,
                 _kw_end + _bi["statement_underline_off2"]],
                radius=_bi["underline_radius"], fill=YEL)
    if label:
        # Supporting line reveals word by word with the voice
        # (ANIM-LIVE), then content chips fill the card's
        # lower band so the beat never sits sparse.
        _draw_wrapped_c(d, cx, label_y, _reveal_words(label, p),
                        _bm["label_font"], WHI, max_w=_bw["text_w"], max_lines=3)
        _kw_words = set(str(data.get("keyword", "")).upper().split())
        _label_words = re.findall(r"[A-Za-z']{4,}", label.upper())
        _chips = [w for w in _label_words[2:]
                  if w not in _kw_words][:3] \
            or [w for w in _label_words
                if w not in _kw_words][:3]
        if _chips:
            _cm = _chip_metrics(H)
            _cf = _font(_cm["font"])
            _widths = []
            for _cw in _chips:
                _bb = d.textbbox((0, 0), _cw, font=_cf)
                _widths.append((_bb[2] - _bb[0])
                               + 2 * _cm["pad_x"])
            _total = sum(_widths) + _cm["gap"] * (len(_chips) - 1)
            _x = cx - _total / 2
            _cy = cy1 - int(ch * 0.09)
            for _i, _cw in enumerate(_chips):
                _on = p > 0.22 + 0.16 * _i
                if _on:
                    _chip(d, _x + _widths[_i] / 2, _cy, _cw, _cf,
                          on=True)
                _x += _widths[_i] + _cm["gap"]


def _caption_metrics(height):
    """Caption font ladder + highlight radius. dec18: sizes
    66/58/50/44 and radius 10 were portrait-raw — on
    1920x1080 the top size read 6.1% of frame height
    (portrait 3.4%) and the wide frame rarely triggered
    the shrink ladder, so long-film captions sat ~1.8x
    heavier. Scale with frame height; portrait exact."""
    k = height / 1920
    r = lambda v: max(1, round(v * k))
    return {"sizes": tuple(r(v) for v in (66, 58, 50, 44)),
            "radius": r(10), "gap": r(12), "margin": r(80),
            "y_off": r(10), "grow": r(5), "shadow": r(2)}

def _caption_lines(words):
    """Caption lines never cross a sentence boundary (D5: fixed
    4-word chunks mixed sentence tails/heads, breaking the
    spoken phrase). Words carry a sentence index from the
    render caller; punctuation is the fallback signal."""
    lines, cur = [], []
    for i, w in enumerate(words):
        if cur and w.get("sent") is not None and \
                words[cur[0]].get("sent") is not None and \
                w.get("sent") != words[cur[0]].get("sent"):
            lines.append(cur); cur = []
        cur.append(i)
        if len(cur) >= 5 or str(w.get("w", "")).endswith(
                (".", "?", "!", ",")):
            lines.append(cur); cur = []
    if cur:
        lines.append(cur)
    return lines


def _caption_pads(size, height=1920):
    """BRAIN RULE CAP-CENTER: the highlight box is the word's
    glyph box plus EQUAL padding on every side, so the word
    sits centered in the box by construction (Ajju 2026-12-05:
    the word touched the box's bottom line — the old box used
    font ascent+descent, floating the glyph in a tall box).
    dec18: floors 10/7 were portrait-raw — landscape sizes
    37/33/28/25 all clamped to 10/7 (pad_x 27-40% of font vs
    portrait 15-23%), fattening the box and inflating line
    widths so the shrink ladder triggered early. Floors scale
    with frame height; portrait exact. The 0.12s active window
    and 0.14s pop are time-based, canvas-independent — audited,
    no scaling."""
    k = height / 1920
    return (max(max(1, round(10 * k)), round(size * 0.18)),
            max(max(1, round(7 * k)), round(size * 0.15)))


def _draw_caption(d, words, lines, t, zone):
    ai = None
    for i, w in enumerate(words):
        if w["s"] <= t < w["e"] + 0.12:
            ai = i
    if ai is None:
        ai = next((i for i, w in enumerate(words) if w["s"] > t),
                  len(words) - 1)
    line = next((L for L in lines if ai in L), lines[-1])
    _cm2 = _caption_metrics(H)
    y = int(zone[1] * H) + _cm2["y_off"]
    # Glyph-measured layout (D9 + CAP-CENTER): widths and the
    # highlight box come from each token's real glyph bbox;
    # the box pads the glyph equally on all four sides.
    for size in _cm2["sizes"]:
        font = _font(size)
        toks = [str(words[i]["w"]).upper().strip(".,") for i in line]
        boxes = [d.textbbox((0, 0), tk, font=font) for tk in toks]
        pad_x, pad_y = _caption_pads(size, H)
        widths = [(bb[2] - bb[0]) + 2 * pad_x + _cm2["gap"]
                  for bb in boxes]
        if sum(widths) <= W - _cm2["margin"]:
            break
    x = (W - sum(widths)) / 2
    for k, i in enumerate(line):
        tk = toks[k]; bb = boxes[k]
        tw = bb[2] - bb[0]
        gx = x + pad_x  # glyph left edge (tx + bb[0])
        tx = gx - bb[0]
        if i == ai:
            # Live pop (BRAIN RULE ANIM-LIVE): the box pulses
            # for 0.14 s when the spoken word lands, expanding
            # equally on all sides so centering never breaks.
            pop = 1.0 - min(1.0, max(0.0,
                                     (t - float(words[i]["s"])) / 0.14))
            grow = int(_cm2["grow"] * pop)
            d.rounded_rectangle(
                [gx - pad_x - grow, y + bb[1] - pad_y - grow,
                 gx + tw + pad_x + grow, y + bb[3] + pad_y + grow],
                radius=_cm2["radius"], fill=YEL)
            d.text((tx, y), tk, font=font, fill=BLK)
        else:
            d.text((tx + _cm2["shadow"], y + _cm2["shadow"]),
                   tk, font=font, fill=(0, 0, 0))
            d.text((tx, y), tk, font=font, fill=WHI)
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
             "-vf", f"fps={FPS},scale={W}:{H}:"
                    "force_original_aspect_ratio=increase,"
                    f"crop={W}:{H},eq=brightness=-0.06:"
                    "contrast=1.06:saturation=1.05",
             "-q:v", "4", pat], check=True, timeout=300)
        got = sorted(f for f in os.listdir(tmp)
                     if f.startswith(f"bg{idx}_"))
        frames += [os.path.join(tmp, g) for g in got]
        if idx > 20:
            break
    return frames[:need]


_MOODS = {
    # mood: (tempo_bpm, [(root_hz, [chord freqs]), ...])
    "somber": (72, [(110.0, [110.0, 130.8, 164.8]),
                    (87.3, [87.3, 110.0, 130.8]),
                    (73.4, [73.4, 110.0, 146.8]),
                    (82.4, [82.4, 123.5, 164.8])]),
    "tense": (96, [(73.4, [73.4, 87.3, 110.0]),
                   (58.3, [58.3, 87.3, 116.5]),
                   (98.0, [98.0, 116.5, 146.8]),
                   (55.0, [55.0, 82.4, 110.0])]),
    "hopeful": (92, [(130.8, [130.8, 164.8, 196.0]),
                     (98.0, [98.0, 123.5, 146.8]),
                     (110.0, [110.0, 130.8, 164.8]),
                     (87.3, [87.3, 110.0, 130.8])]),
    "neutral": (84, [(110.0, [110.0, 130.8, 164.8]),
                     (87.3, [87.3, 110.0, 130.8]),
                     (130.8, [130.8, 164.8, 196.0]),
                     (98.0, [98.0, 123.5, 146.8])]),
}

_MOOD_WORDS = {
    "somber": ("pain", "reject", "hurt", "lonely", "loneliness",
               "grief", "sad", "death", "die", "loss", "cry",
               "anxiety", "depress", "suffer", "broken", "fear"),
    "tense": ("danger", "war", "crime", "secret", "mystery",
              "kill", "threat", "risk", "dark", "trap", "scam"),
    "hopeful": ("grow", "heal", "success", "future", "hope",
                "win", "learn", "build", "rise", "strong"),
}


def music_mood_for(text):
    """BRAIN RULE MUSIC-TOPIC: the music bed is chosen from
    the film's topic, never one generic pad for every film
    (Ajju 2026-12-05: no topic-matching music). Pain /
    rejection / loneliness topics get a somber minor bed;
    danger/mystery gets tense; growth gets hopeful."""
    low = str(text or "").lower()
    best, score = "neutral", 0
    for mood, words in _MOOD_WORDS.items():
        s = sum(1 for w in words if w in low)
        if s > score:
            best, score = mood, s
    return best


def _music_bed(dur, sr, mood):
    """Topic-matched music: slow piano-style arpeggio +
    string pad + soft bass, one chord per bar, constant
    level (ducking happens in the mix, not by pumping)."""
    import numpy as np
    n = int(dur * sr)
    bed = np.zeros(n)
    tempo, prog = _MOODS.get(mood, _MOODS["neutral"])
    beat_s = 60.0 / tempo
    bar_s = beat_s * 4
    t_all = np.arange(n) / sr
    # string pad: detuned sines, slow crossfade per bar
    for bi in range(int(dur / bar_s) + 1):
        root, chord = prog[bi % len(prog)]
        a = int(bi * bar_s * sr)
        b = min(n, int((bi + 1) * bar_s * sr))
        if a >= b:
            continue
        tt = t_all[a:b] - bi * bar_s
        env = np.minimum(1, tt / 0.8) * np.minimum(
            1, (bar_s - tt) / 0.8)
        env = np.maximum(env, 0.35)
        s = np.zeros(b - a)
        for f in chord:
            s += np.sin(2 * np.pi * f * tt) \
                + 0.6 * np.sin(2 * np.pi * f * 1.003 * tt)
        bed[a:b] += s / (len(chord) * 1.6) * env * 0.10
        # soft bass root on beats 1 and 3
        for bt in (0.0, 2 * beat_s):
            ba = a + int(bt * sr)
            bl = int(beat_s * 1.6 * sr)
            if ba + bl <= n:
                bt_t = np.arange(bl) / sr
                bed[ba:ba + bl] += np.sin(
                    2 * np.pi * root / 2 * bt_t) \
                    * np.exp(-bt_t * 2.2) * 0.16
    # piano-style arpeggio: eighth notes cycling chord tones
    step = beat_s / 2
    notes = []
    for bi in range(int(dur / bar_s) + 1):
        _r, chord = prog[bi % len(prog)]
        seq = [chord[0] * 2, chord[2] * 2, chord[1] * 2,
               chord[2] * 2, chord[0] * 2, chord[1] * 2,
               chord[2] * 2, chord[1] * 2]
        notes += [(bi * bar_s + i * step, f)
                  for i, f in enumerate(seq)]
    for st, f in notes:
        a = int(st * sr)
        ln = int(step * 2.4 * sr)
        if a + ln > n:
            ln = n - a
        if ln <= 0:
            continue
        tt = np.arange(ln) / sr
        tone = (np.sin(2 * np.pi * f * tt)
                + 0.45 * np.sin(2 * np.pi * f * 2 * tt)
                + 0.18 * np.sin(2 * np.pi * f * 3 * tt))
        bed[a:a + ln] += tone * np.exp(-tt * 3.0) * 0.085
    # gentle 1 s fade-in; never fade to silence at the tail
    fade = min(n, sr)
    bed[:fade] *= np.linspace(0.3, 1.0, fade)
    return bed


def _synth_audio(voice_wav, beats, dur, tmp, mood="neutral"):
    """Voice + topic-matched ducked music + per-beat SFX ->
    mastered mix at Hark median loudness. Returns
    (mix_path, loudness dict)."""
    import numpy as np
    sr = 44100
    n = int(dur * sr)
    pad = _music_bed(dur, sr, mood)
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
    # Music carries a designed arc (MUSIC-TOPIC + MQ-LRA):
    # the bed swells gently across the film and accents each
    # beat landing, so the mix breathes (LRA floor) without
    # the old alternating 1.8/0.4 pumping. Ducking under the
    # voice is the sidechain's job, at a gentle ratio.
    _tt = np.arange(n) / sr
    _arc = 0.5 + 1.05 * np.sin(
        np.pi * np.minimum(1.0, _tt / max(1.0, dur))) ** 1.1
    # Tail floor: the bed must stay audible through the
    # endcard (R11 silence at 40.0s, pilot 7ea22c19).
    _tail = _tt > max(0.0, dur - 1.5)
    _arc = np.where(_tail, np.maximum(_arc, 0.8), _arc)
    pad = pad * _arc * 1.3
    for _bi, _b in enumerate(beats):
        _a = int(float(_b.get("start", 0)) * sr)
        _e = int(float(_b.get("end", dur)) * sr)
        # gentle per-beat phrasing (musical, not pumping)
        pad[_a:_e] *= 1.25 if _bi % 2 == 0 else 0.8
        _ln = int(0.9 * sr)
        if 0 <= _a < n:
            _seg = np.arange(min(_ln, n - _a)) / sr
            pad[_a:_a + len(_seg)] *= 1.0 + 0.9 * np.exp(
                -_seg * 3.5)
    pad_p = _write("pad.wav", pad)
    sfx_p = _write("sfx.wav", sfx)
    # Narration phrasing (MQ-LRA): TTS voice is flat, so the
    # mix measured LRA 2.9-3.5 LU against the 4 LU floor even
    # with a music arc. Gentle per-beat voice gains (emphasis
    # beats lift, plain beats settle, 80 ms ramps) give the
    # narration a natural dynamic range without pumping.
    voice_p = voice_wav
    try:
        _vr = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", voice_wav, "-f",
             "f32le", "-ac", "1", "-ar", str(sr), "-"],
            capture_output=True, timeout=300)
        if _vr.returncode == 0 and _vr.stdout:
            _va = np.frombuffer(_vr.stdout, dtype="<f4").astype(
                "float64")
            _gain = np.ones(len(_va))
            for _bi, _b in enumerate(beats):
                _a = int(float(_b.get("start", 0)) * sr)
                _e = min(len(_va),
                         int(float(_b.get("end", dur)) * sr))
                if _e <= _a:
                    continue
                _k = str(_b.get("kind") or "")
                _g = 1.20 if _k in ("question", "counter",
                                    "ring", "year", "compare") \
                    else 0.92
                if _bi == 0:
                    _g *= 0.95
                if _bi == len(beats) - 1:
                    _g *= 1.10
                _gain[_a:_e] = _g
            _ramp = max(1, int(0.08 * sr))
            _gain = np.convolve(
                _gain, np.ones(_ramp) / _ramp, mode="same")
            voice_p = _write("voice_dyn.wav", _va * _gain)
    except Exception:
        voice_p = voice_wav
    mix = os.path.join(tmp, "mix.wav")
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", voice_p,
         "-i", pad_p, "-i", sfx_p, "-filter_complex",
         "[1:a][0:a]sidechaincompress=threshold=0.03:ratio=4:"
         "attack=20:release=250[duck];"
         "[0:a][duck][2:a]amix=inputs=3:normalize=0,"
         # Peak control before mastering: uncontrolled voice
         # peaks force loudnorm out of linear mode into dynamic
         # overshoot (-12.0 LUFS / TP +0.3, pilot 47329319874).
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


def _beat_frame(plan, idx, local_t):
    """Real per-scene footage frame attached by doc._attach_broll
    (30 fps frame dirs, optional second shot at the split), or
    None. This is what makes Tab documentary/hybrid footage
    films instead of cards on a dark void."""
    try:
        from PIL import Image
        info = (plan.get("beat_frames") or [None] * (idx + 1))[idx]
        if not info:
            return None
        d, n_frames, lt = info.get("dir"), int(info.get("frames") or 0), local_t
        if info.get("dir2") and local_t >= float(info.get("split") or 0):
            d = info["dir2"]; n_frames = int(info.get("frames2") or 0)
            lt = local_t - float(info.get("split") or 0)
        if not d or n_frames <= 0:
            return None
        fp = os.path.join(d, f"f{int(max(0.0, lt) * 30) % n_frames + 1:05d}.jpg")
        im = Image.open(fp).convert("RGB")
        return im if im.size == (W, H) else im.resize((W, H))
    except Exception:
        return None


def render_film(plan, words, voice_wav, bg_clips, out_path):
    """Canvas comes from the plan (1920x1080 Tab long, 1080x1920
    short); globals are restored so one job never leaks its
    canvas into the next render in the process."""
    global W, H
    _old = (W, H)
    try:
        _w = int((plan or {}).get("width") or 0)
        _h = int((plan or {}).get("height") or 0)
        if _w >= 320 and _h >= 320:
            W, H = _w, _h
        return _render_film_canvas(plan, words, voice_wav,
                                   bg_clips, out_path)
    finally:
        W, H = _old


def _render_film_canvas(plan, words, voice_wav, bg_clips, out_path):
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
        if plan.get("tab_style") and plan.get("zones"):
            # Tab film (tab_video.py): the declared Tab zones ARE
            # the rendered zones — captions end above the bottom
            # 20% UI area, card never under them. Layout-brain
            # defaults put captions at 0.829, inside that area.
            for _lay in layouts:
                _lay["zones"] = {k: list(v) for k, v
                                 in plan["zones"].items()}
        lines = _caption_lines(words)
        title = plan.get("title_lines") or []
        rng = random.Random(11)
        _sm = _spark_metrics(H)
        sparks = [(rng.uniform(0, W), rng.uniform(0, H),
                   rng.uniform(_sm["r_lo"], _sm["r_hi"]),
                   rng.uniform(0, 6.28))
                  for _ in range(90)]
        proc = subprocess.Popen(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo",
             "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
             "-i", "-", "-an", "-c:v", "libx264", "-preset", "veryfast",
             "-pix_fmt", "yuv420p", "-crf", "18",
             os.path.join(tmp, "video.mp4")],
            stdin=subprocess.PIPE)
        n = int(dur * FPS)
        for f in range(n):
            t = f / FPS
            bi = next((i for i, b in enumerate(beats)
                       if float(b.get("start", 0)) <= t
                       < float(b.get("end", dur))), len(beats) - 1)
            b = beats[bi]
            s0 = float(b.get("start", 0)); e0 = float(b.get("end", dur))
            p = (t - s0) / max(0.01, e0 - s0)
            im = _beat_frame(plan, bi, t - s0)
            _footage = im is not None
            if im is None and bg_frames:
                im = Image.open(bg_frames[min(f, len(bg_frames)
                                              - 1)]).convert("RGB")
            elif im is None:
                im = Image.new("RGB", (W, H), (12, 12, 20))
            d = ImageDraw.Draw(im, "RGBA")
            if _footage:
                # Readability scrims only where text lives; the
                # footage itself stays clear (Tab documentary).
                d.rectangle([0, 0, W, int(H * 0.15)],
                            fill=(0, 0, 0, 145))
                d.rectangle([0, int(H * 0.825), W, H],
                            fill=(0, 0, 0, 150))
            else:
                for (sx, sy, sr_, ph) in sparks:
                    yy = (sy + t * _sm["drift"]) % H
                    a = int(90 + 80 * math.sin(t * 1.7 + ph))
                    d.ellipse([sx - sr_, yy - sr_, sx + sr_, yy + sr_],
                              fill=(255, 210, 110, max(0, a)))
            zones = layouts[bi]["zones"]
            # title (persistent, fixed zone)
            ty = int(zones["title"][1] * H)
            _tsz = _title_font_size(W, H)
            if len(title) > 0:
                _text_c(d, W // 2, ty, str(title[0]),
                        _fit_font(d, str(title[0]), _tsz, max_w=_title_max_w(W)),
                        WHI, glow=(80, 80, 80))
            if len(title) > 1:
                _text_c(d, W // 2, ty + int(_tsz * 1.15), str(title[1]),
                        _fit_font(d, str(title[1]), _tsz, max_w=_title_max_w(W)),
                        RED, glow=(90, 0, 0))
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
            # Tab presentation: documentary evidence card and
            # hybrid footage scenes stay translucent over real
            # footage; code/hybrid card beats stay solid.
            _mode = str(b.get("scene_mode") or "")
            _alpha = (75 if _mode == "scene" else
                      115 if _mode == "footage_card" else
                      int(plan.get("card_alpha") or 215)
                      if plan.get("tab_style") else 215)
            _fm = _card_frame_metrics(H)
            cd.rounded_rectangle([cx0, cy0, cx1, cy1],
                                 radius=_fm["radius"],
                                 fill=(26, 30, 48, int(_alpha * ea)),
                                 outline=(220, 220, 220,
                                          int(170 * ea)),
                                 width=_fm["outline"])
            cd.rounded_rectangle(
                [cx0 + _fm["accent_x"], cy0 + _fm["accent_top"],
                 cx1 - _fm["accent_x"],
                 cy0 + _fm["accent_top"] + _fm["accent_h"]],
                radius=_fm["accent_r"],
                fill=(255, 196, 0, int(200 * ea)))
            d = ImageDraw.Draw(im, "RGBA")
            _om = _card_overlay_metrics(H)
            pill = str(b.get("pill", ""))
            if pill:
                pf = _font(_om["pill_font"])
                bb = d.textbbox((0, 0), pill, font=pf)
                pw = bb[2] - bb[0]
                # Hark pill straddles the card's top-left corner
                px, py = cx0 + _om["pill_x"], cy0 - _om["pill_y"]
                d.rounded_rectangle(
                    [px, py, px + pw + _om["pill_pad"],
                     py + _om["pill_h"]],
                    radius=_om["pill_r"], fill=(0, 0, 0, 200),
                    outline=(220, 220, 220, 160),
                    width=_om["pill_outline"])
                d.ellipse([px + _om["pill_dot_x"],
                           py + _om["pill_dot_y"],
                           px + _om["pill_dot_x"] + _om["pill_dot"],
                           py + _om["pill_dot_y"] + _om["pill_dot"]],
                          fill=YEL)
                # Pill word centered vertically by glyph
                # measurement (CAP-CENTER), not a fixed offset.
                d.text((px + _om["pill_text_x"] - bb[0],
                        py + (_om["pill_h"] - (bb[3] - bb[1])) / 2
                        - bb[1]),
                       pill, font=pf, fill=YEL)
            # Beat graphics compose inside the card zone directly
            # (deep fix 2026-12-04): no paste offset, no breathing
            # rescale, and NO sweep bar — the slow translucent
            # sweep read as a static slab artifact on every frame
            # (D8). Motion comes from the entry ease, the
            # anchor-synced count-ups and the icon bob.
            # Ambient motion (pilot c3a29fcc TRAIT-MOTION fail):
            # a slow warm glow drifts inside the card behind the
            # graphics — footage-free films need continuous
            # large-area motion, not a static gradient. Subtle
            # alpha; the graphics stay the subject.
            _gx = ((cx0 + cx1) / 2
                   + _om["glow_dx"] * math.sin(t * 0.6))
            _gy = (cy0 + _om["glow_dy_off"]
                   + _om["glow_dy"] * math.cos(t * 0.52))
            for _r, _a in zip(_om["glow_radii"], (11, 14, 17)):
                d.ellipse([_gx - _r, _gy - _r, _gx + _r, _gy + _r],
                          fill=(255, 196, 64, _a))
            _draw_beat(d, b, p, t, card=(cx0, cy0, cx1, cy1))
            src = str(b.get("source", ""))
            if src:
                # Hark source microtext sits below the card
                _text_c(d, W // 2, cy1 - _om["src_off"], src,
                        _font(_om["src_font"]),
                        (170, 170, 170))
            _draw_caption(d, words, lines, t, zones["captions"])
            _text_c(d, W // 2, int(zones["footer"][1] * H),
                    "W H O   T A U G H T   U S",
                    _font(_footer_metrics(H)),
                    (200, 200, 200))
            if t >= dur - 1.2 and not plan.get("tab_style"):  # Tab: no black endcard (frame QC fails black segments); last beat holds
                d.rectangle([0, 0, W, H], fill=(5, 5, 8, 255))
                _ec_y, _ec_sz = _endcard_metrics(H)
                _text_c(d, W // 2, _ec_y, "WHO TAUGHT US",
                        _font(_ec_sz), WHI, glow=(60, 60, 60))
            proc.stdin.write(im.tobytes())
        proc.stdin.close(); proc.wait()
        mood = str(plan.get("music_mood") or "") or music_mood_for(
            " ".join([str(plan.get("topic") or "")]
                     + [str(x) for x in title]
                     + [str(b.get("pill") or "") for b in beats]
                     + [str((b.get("data") or {}).get("label") or "")
                        for b in beats]))
        mix, loud = _synth_audio(voice_wav, beats, dur, tmp,
                                 mood=mood)
        loud = dict(loud or {})
        loud["music_mood"] = mood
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
