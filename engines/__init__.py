"""Julie template engines package (2026-12-21): every Dec-19/20
family has a runnable module here + a beat adapter dispatch."""
from engines.present_concepts import SCENES, render  # noqa

FAMILY_MODULES = [
    "engines.motion_sites", "engines.motion_sites_v2",
    "engines.present5_pres1_chat", "engines.present5_pres2_kinetic",
    "engines.present5_pres3_beforeafter", "engines.present5_pres4_journey",
    "engines.present5_pres5_cinematic", "engines.swiss_shadow",
    "engines.layout_variants", "engines.whitestair",
    "engines.paper_templates", "engines.vox_edit",
    "engines.clean_intro", "engines.retro_archival_edit",
    "engines.kanika_animated_icons", "engines.kanika_asset_tracker",
    "engines.kanika_auto_captions", "engines.kanika_font_pairings",
    "engines.kanika_kinetic_script", "engines.kanika_showcase_layouts",
    "engines.kanika_transitions_pack", "engines.alia_voice",
]


def render_beat(concept, title, beats, total, voice_wav, out):
    return render(concept, title, beats, total, voice_wav, out)
