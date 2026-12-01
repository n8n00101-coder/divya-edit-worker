"""lemo_styles.py — Julie's documentary style library (wave 1).

Julie is a multi-style documentary maker: she carries many
documentary styles and picks per topic. This registry holds
Julie's OWN rewritten style specs (parameters, palettes, rules
expressed as data) — never copied third-party prose. Method
inspiration and licence notes live in LEMO_CREDITS.md.

Each spec: palette, type rules, motion rules, camera, sound
palette, native moves, and pitfalls converted to QC checks.
A style counts as implemented only when it has a template
renderer entry in lemo_render.py and a proof film.
"""

STYLES = {
    "doc_style_whiteboard": {
        "id": "doc_style_whiteboard",
        "name": "Whiteboard explainer",
        "family": "sketch-board",
        "template": "whiteboard",
        "width": 1920,
        "height": 1080,
        "fps": 24,
        "palette": {
            "board": (250, 247, 240),
            "ink": (26, 26, 46),
            "marker_red": (197, 48, 49),
            "marker_blue": (31, 95, 153),
            "marker_green": (30, 125, 74),
            "caption_bg": (26, 26, 46),
            "caption_fg": (255, 255, 255),
            "caption_accent": (255, 209, 102),
        },
        "type_rules": {
            "board_font": "handwritten-style sans, ink colour",
            "board_text_max_words": 5,
            "caption_max_words": 6,
            "caption_position": "bottom-centre",
            "caption_min_hold_s": 1.8,
            "caption_read_wps": 2.6,
        },
        "motion_rules": {
            "draw_on": "every element strokes in over its beat window",
            "camera": "locked; the board never moves",
            "erase": "board clears only at idea boundaries",
            "no_blank_frames": True,
        },
        "sound_palette": ("marker_stroke", "pop", "soft_pluck"),
        "native_moves": ("draw_head", "name_tag", "arrow",
                         "underline", "check", "circle_emphasis",
                         "question_mark"),
        "pitfall_checks": (
            "text holds long enough to read (readcheck)",
            "no blank or near-blank frames after beat 1 starts",
            "captions never overlap board text zone",
            "every drawn element lands with a sound cue",
            "numbers/facts carry a source line or are removed",
        ),
        "attribution": "Style family inspired by lemomo-ai/lemo-opuscar "
                       "(MIT code; docs CC BY-NC 4.0 + film-making "
                       "permission). Spec rewritten by Julie; see "
                       "LEMO_CREDITS.md.",
    },
}


def get_style(style_id):
    return STYLES.get(str(style_id or "").strip().lower())


def style_ids():
    return sorted(STYLES)
