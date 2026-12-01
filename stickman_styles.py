"""stickman_styles.py — Julie's stickman documentary style spec.

Julie carries many documentary styles and picks per topic.
This spec is Julie's OWN rewritten parameter set for the
flat ink-on-paper puppet documentary family — never copied
third-party prose, characters, logos or shot lists. Method
inspiration and licence notes live in STICKMAN_CREDITS.md.

A style counts as implemented only with a renderer entry
and a proof film; this wave wires spec + routing + gates.
The render engine itself is the scanned ThanksAI plugin
engine (subprocess = ffmpeg/ffprobe arg lists only; setup
and ASR downloads held).
"""

STYLES = {
    "doc_style_stickman": {
        "id": "doc_style_stickman",
        "name": "Stickman puppet documentary",
        "family": "ink-puppet",
        "template": "stickman",
        "width": 1920,
        "height": 1080,
        "fps": 24,
        "palette": {
            "paper": (247, 242, 230),
            "ink": (24, 24, 32),
            "night_bg": (38, 34, 64),
            "day_bg": (140, 196, 230),
            "accent_red": (197, 48, 49),
            "accent_yellow": (255, 209, 102),
            "caption_bg": (24, 24, 32),
            "caption_fg": (255, 255, 255),
        },
        "type_rules": {
            "label_max_words": 4,
            "caption_max_words": 6,
            "caption_position": "bottom-centre",
            "caption_min_hold_s": 1.8,
            "caption_read_wps": 2.6,
            "numbers_on_screen": True,
        },
        "motion_rules": {
            "camera": "slow push or pan inside a shot; "
                      "cuts only at sentence boundaries",
            "voice_drives_timing": True,
            "never_edit_voice": True,
            "no_blank_frames": True,
            "vertical": "full-frame crop/pan only; "
                        "blur-pad vertical is banned",
        },
        "sound_palette": ("pop", "stamp_thud", "paper_slide",
                          "counter_tick", "soft_bed"),
        "native_moves": ("name_tag", "counter", "chart",
                         "document_slide", "split_screen",
                         "chapter_card", "polaroid_ending"),
        "pitfall_checks": (
            "original characters only; real people are "
            "generic puppets with a name tag, never a likeness",
            "every spoken number appears on screen",
            "sourced facts carry a source line or are removed",
            "labels never cover a face or the main subject",
            "no blur-pad or letterbox vertical output",
            "voice is never cut; picture follows the voice",
        ),
        "attribution": "Style family from the ThanksAI "
                       "sticky-man video plugin (Sai Ramesh), "
                       "scanned 2026-12-01; spec rewritten "
                       "by Julie. See STICKMAN_CREDITS.md.",
    },
}


def get_style(style_id):
    return STYLES.get(str(style_id or "").strip().lower())


def style_ids():
    return sorted(STYLES)
