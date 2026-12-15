"""taste_pack.py — machine-readable channel style profiles for Julie.

The taste-guarantee mechanism is delivery blocking, not a promise that
taste can be proved mathematically. This module is the style half of
that mechanism: every channel profile names the format, caption rules,
source-card rules, graphics whitelist, banned visuals, footage floor
and audio floor that the video director gates enforce. A rule that is
not mapped to a check here or in QC does not count as implemented.
"""

import re

INTERNAL_LABELS = {
    "NEXT", "CHAPTER", "INTRO", "OUTRO", "TITLE", "END", "ENDING",
    "HOOK", "CTA", "TEASE", "TRANSITION", "EMOTION", "SCORE",
    "BEAT", "SCENE", "OPENING", "CLOSING", "INTERLUDE", "MONTAGE",
    "TITLE CARD", "CHAPTER CARD", "END CARD",
}
INTERNAL_MARKERS = (
    "the line", "line is about", "line itself", "emotion", "score",
    "stage direction", "writer's", "writer’s", "description",
    "internal", "placeholder", "lorem", "visual opportunity",
    "turning point",
)
NON_SEARCHABLE = (
    "film still", "movie still", "film scene", "movie scene",
    "screenshot", "screen capture", "screen grab", "trailer",
    "poster", "scene from", "clip from", "still from",
)
FACT_WORDS = (
    "study", "studies", "research", "researchers", "according",
    "percent", "%", "found", "showed", "survey", "experiment",
    "psychologists", "scientists", "data", "statistics",
)

PROFILES = {
    "wtu_long_sheet": {
        "id": "wtu_long_sheet",
        "channel": "WHO TAUGHT US",
        "kind": "long",
        "width": 1920,
        "height": 1080,
        "orientation": "landscape",
        "duration_min_s": 60,
        "duration_max_s": 1200,
        "footage_share_min": 0.90,
        "lra_min": 6.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.8,
        "caption": {"max_words": 6, "position": "bottom-centre",
                    "highlight": "keyword", "overlap_allowed": False},
        "source_card": {"required_for_sourced_facts": True,
                        "placement": "corner", "big_stat": True},
        "graphics_whitelist": ("source_card", "data_chart", "diagram",
                               "map_card", "lower_third", "kinetic_text",
                               "icon_scene", "chart", "timeline"),
        "diagram_kinds": ("wave", "growth", "checks", "arrow"),
        "banned_visuals": ("polaroid", "stamp_cta", "stamp", "chat",
                           "phone", "notification", "fake_ui",
                           "document", "quote_card", "title",
                           "filmstrip", "icon_row", "checklist",
                           "dot_grid"),
        "banned_first_beat": ("title", "stamp_cta", "stamp", "card",
                              "quote_card"),
        "transition_rule": "idea boundaries only; plain cuts inside one idea",
        "music_rule": "duck under narration; lift only in gaps; executed curve",
        "language_rules": {
            "en": "English title, description and captions",
            "hi": "Hindi title; English description",
            "te": "Romanized Telugu title/description/captions where required",
        },
        "allow_cta": False,
        "requires_vision_qc": True,
    },
    "wtu_short": {
        "id": "wtu_short",
        "channel": "WHO TAUGHT US",
        "kind": "short",
        "width": 1080,
        "height": 1920,
        "orientation": "portrait",
        "duration_min_s": 15,
        "duration_max_s": 90,
        "footage_share_min": 0.80,
        "lra_min": 5.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.8,
        "caption": {"max_words": 4, "position": "bottom-centre",
                    "highlight": "keyword", "overlap_allowed": False},
        "source_card": {"required_for_sourced_facts": True,
                        "placement": "corner", "big_stat": True},
        "graphics_whitelist": ("source_card", "data_chart", "diagram",
                               "lower_third", "footage"),
        "diagram_kinds": ("wave", "growth", "checks", "arrow"),
        "banned_visuals": ("polaroid", "fake_ui", "blur_pad",
                           "letterbox"),
        "banned_first_beat": ("title", "card"),
        "transition_rule": "fast hook; full-frame cuts; no blur-pad",
        "music_rule": "constant voice level; music under narration",
        "language_rules": {"en": "English", "hi": "Hindi", "te": "Romanized Telugu"},
        "allow_cta": True,
        "requires_vision_qc": True,
    },
    "hark_doc_short": {
        # Best-method pilot profile (2026-12-04): the measured Hark
        # documentary short format, rendered deterministically.
        # Structure (HARK_CHANNEL_ANALYSIS.md): persistent top hook
        # title (white + red/yellow), center graphic beats ~3 s,
        # bottom karaoke captions with yellow word highlight, dark
        # starfield, footer, endcard. Footage-free by construction:
        # the starfield is procedural, beats are template graphics.
        "id": "hark_doc_short",
        "channel": "WHO TAUGHT US",
        "kind": "short",
        "width": 1080,
        "height": 1920,
        "orientation": "portrait",
        "duration_min_s": 25,
        "duration_max_s": 90,
        "footage_share_min": 0.0,
        "graphics_share_min": 0.70,
        "footage_free": True,
        "deterministic_render": True,
        # Voice-led Hark shorts measure LRA ~4-5 LU (speech
        # dominated); 5.0 rejected every det mix (pilot
        # 47322038743: 4.3-4.9).
        "lra_min": 4.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.8,
        "caption": {"max_words": 4, "position": "bottom-centre",
                    "highlight": "keyword", "overlap_allowed": False,
                    "animation": "karaoke_highlight"},
        "source_card": {"required_for_sourced_facts": True,
                        "placement": "below_card", "big_stat": True},
        "graphics_whitelist": ("question", "ring", "counter", "year",
                               "list", "compare", "quote", "network",
                               "statement", "icon_scene",
                               "source_card", "data_chart",
                               "kinetic_text"),
        "diagram_kinds": ("growth", "checks", "arrow"),
        "banned_visuals": ("fake_ui", "blur_pad", "letterbox",
                           "filmstrip", "title"),
        "banned_first_beat": (),
        "transition_rule": "graphic beat change every ~3 s; hook question inside 3 s",
        "music_rule": "duck under narration; per-beat SFX hits",
        "language_rules": {"en": "English", "hi": "Hindi", "te": "Romanized Telugu"},
        "allow_cta": True,
        "requires_vision_qc": False,
        "style_name": "Hark documentary short",
        "traits": ("top_title", "karaoke_captions", "beat_cadence",
                   "card_content", "motion", "loudness_band",
                   "topic_words", "endcard"),
    },
    "todays_ai_ai1": {
        "id": "todays_ai_ai1",
        "channel": "@todays_ai",
        "kind": "short",
        "width": 1080,
        "height": 1920,
        "orientation": "portrait",
        "duration_min_s": 30,
        "duration_max_s": 45,
        "footage_share_min": 0.0,
        "lra_min": 4.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.5,
        "caption": {"max_words": 4, "position": "bottom-centre",
                    "highlight": "accent", "overlap_allowed": False},
        "source_card": {"required_for_sourced_facts": False,
                        "placement": "card", "big_stat": False},
        "graphics_whitelist": ("ui_card", "terminal", "browser", "chat",
                               "price_tag", "notification", "cta"),
        "diagram_kinds": (),
        "banned_visuals": ("stock_image", "ai_video_clip", "fake_ui"),
        "banned_first_beat": (),
        "transition_rule": "one UI card per sentence; slide-in",
        "music_rule": "energetic bed under female voice",
        "language_rules": {"en": "English first; state who announced it"},
        "cta": "Comment KEYWORD",
        "footer": "@todays_ai",
        "allow_cta": True,
        "requires_vision_qc": True,
    },
    "todays_ai_ai2": {
        "id": "todays_ai_ai2",
        "channel": "@todays_ai",
        "kind": "short",
        "width": 720,
        "height": 1280,
        "orientation": "portrait",
        "duration_min_s": 35,
        "duration_max_s": 45,
        "footage_share_min": 0.0,
        "lra_min": 4.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.3,
        "caption": {"max_words": 5, "position": "top-16pct",
                    "highlight": "current-word", "overlap_allowed": False},
        "source_card": {"required_for_sourced_facts": False,
                        "placement": "card", "big_stat": False},
        "graphics_whitelist": ("ui_mockup", "browser", "code_editor",
                               "terminal", "counter", "line_chart",
                               "social_card", "cta"),
        "diagram_kinds": ("growth", "arrow"),
        "banned_visuals": ("bottom_caption", "fake_ui"),
        "banned_first_beat": (),
        "transition_rule": "visual change every 1-2 seconds",
        "music_rule": "light beat under voice",
        "language_rules": {"en": "English first; state who announced it"},
        "cta": "Comment KEYWORD",
        "footer": "@todays_ai",
        "allow_cta": True,
        "requires_vision_qc": True,
    },
    "todays_ai_ai3": {
        "id": "todays_ai_ai3",
        "channel": "@todays_ai",
        "kind": "short",
        "width": 720,
        "height": 1280,
        "orientation": "portrait",
        "duration_min_s": 40,
        "duration_max_s": 45,
        "footage_share_min": 0.0,
        "lra_min": 4.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.5,
        "caption": {"max_words": 1, "position": "y-72pct",
                    "highlight": "marker", "overlap_allowed": False},
        "source_card": {"required_for_sourced_facts": False,
                        "placement": "card", "big_stat": False},
        "graphics_whitelist": ("card", "terminal", "counter",
                               "progress", "checklist", "cta"),
        "diagram_kinds": ("growth", "checks"),
        "banned_visuals": ("presenter", "gradient", "fake_ui"),
        "banned_first_beat": (),
        "transition_rule": "one large card per scene; motion every 1-2 seconds",
        "music_rule": "soft pad plus pop SFX on scene entries",
        "language_rules": {"en": "English first; state who announced it"},
        "cta": "Comment KEYWORD",
        "footer": "@todays_ai",
        "allow_cta": True,
        "requires_vision_qc": True,
    },
    "doc_style_whiteboard": {
        "id": "doc_style_whiteboard",
        "channel": "WHO TAUGHT US",
        "kind": "long",
        "width": 1920,
        "height": 1080,
        "orientation": "landscape",
        "duration_min_s": 20,
        "duration_max_s": 1200,
        "footage_share_min": 0.0,
        "lra_min": 4.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.8,
        "caption": {"max_words": 6, "position": "bottom-centre",
                    "highlight": "keyword", "overlap_allowed": False,
                    "min_hold_s": 1.8, "read_wps": 2.6,
                    "board_text_min_hold_s": 1.8},
        "source_card": {"required_for_sourced_facts": True,
                        "placement": "board-corner", "big_stat": True},
        "graphics_whitelist": ("whiteboard", "diagram", "source_card",
                               "data_chart"),
        "diagram_kinds": ("arrow", "checks", "growth", "wave"),
        "banned_visuals": ("fake_ui", "gradient", "title",
                           "quote_card", "photo"),
        "banned_first_beat": ("title", "card"),
        "transition_rule": "board clears only at idea boundaries; "
                           "draw-on inside one idea",
        "music_rule": "soft pluck bed ducked under narration; "
                      "marker/pop SFX on every drawn element",
        "language_rules": {
            "en": "English title, description and captions",
            "hi": "Hindi title; English description",
            "te": "Romanized Telugu title/description/captions where required",
        },
        "allow_cta": False,
        "requires_vision_qc": True,
        "style_spec": "lemo_styles.doc_style_whiteboard",
    },
    "doc_style_stickman": {
        "id": "doc_style_stickman",
        "channel": "WHO TAUGHT US",
        "kind": "long",
        "width": 1920,
        "height": 1080,
        "orientation": "landscape",
        "duration_min_s": 30,
        "duration_max_s": 900,
        "footage_share_min": 0.0,
        "lra_min": 4.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.8,
        "caption": {"max_words": 6, "position": "bottom-centre",
                    "highlight": "keyword", "overlap_allowed": False,
                    "min_hold_s": 1.8, "read_wps": 2.6},
        "source_card": {"required_for_sourced_facts": True,
                        "placement": "scene-corner", "big_stat": True},
        "graphics_whitelist": ("puppet_scene", "counter", "chart",
                               "document", "split_screen",
                               "source_card"),
        "diagram_kinds": ("growth", "checks", "counter"),
        "banned_visuals": ("blur_pad_vertical", "fake_ui",
                           "gradient", "photo", "likeness"),
        "banned_first_beat": ("title", "card"),
        "transition_rule": "cuts at sentence boundaries; "
                           "voice drives timing, voice never cut",
        "music_rule": "original bed ducked under narration; "
                      "pop/stamp/paper SFX on graphic events",
        "language_rules": {
            "en": "English title, description and captions",
            "hi": "Hindi title; English description",
            "te": "Romanized Telugu title/description/captions where required",
        },
        "allow_cta": False,
        "requires_vision_qc": True,
        "style_spec": "stickman_styles.doc_style_stickman",
    },
    "doc_style_tesseract": {
        "id": "doc_style_tesseract",
        "channel": "WHO TAUGHT US",
        "kind": "long",
        "width": 1920,
        "height": 1080,
        "orientation": "landscape",
        "duration_min_s": 30,
        "duration_max_s": 900,
        "footage_share_min": 0.0,
        "lra_min": 4.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.8,
        "caption": {"max_words": 6, "position": "bottom-centre",
                    "highlight": "keyword", "overlap_allowed": False,
                    "min_hold_s": 1.8, "read_wps": 2.6},
        "source_card": {"required_for_sourced_facts": True,
                        "placement": "scene-corner", "big_stat": True},
        "graphics_whitelist": ("graphic_beat", "diagram",
                               "counter", "chart", "source_card",
                               "hook_title", "lower_third"),
        "diagram_kinds": ("growth", "checks", "counter", "flow"),
        "banned_visuals": ("blur_pad_vertical", "letterbox_vertical",
                           "caption_over_face", "fake_ui",
                           "gradient"),
        "banned_first_beat": ("title", "card"),
        "transition_rule": "graphic beat about every 3s; "
                           "eased keyframes, no hard pop",
        "music_rule": "bed ducked under narration via gain "
                      "curve; constant perceived level",
        "language_rules": {
            "en": "English title, description and captions",
            "hi": "Hindi title; English description",
            "te": "Romanized Telugu title/description/captions where required",
        },
        "allow_cta": False,
        "requires_vision_qc": True,
        "style_spec": "tesseract_styles.build_project_spec",
    },
    "quiet_page": {
        "id": "quiet_page",
        "channel": "Quiet Page",
        "kind": "short",
        "width": 1080,
        "height": 1920,
        "orientation": "portrait",
        "duration_min_s": 10,
        "duration_max_s": 60,
        "footage_share_min": 0.0,
        "lra_min": 3.0,
        "lufs_target": -16.0,
        "silence_max_s": 1.2,
        "caption": {"max_words": 6, "position": "paper-page",
                    "highlight": "none", "overlap_allowed": False},
        "source_card": {"required_for_sourced_facts": False,
                        "placement": "none", "big_stat": False},
        "graphics_whitelist": ("paper_page", "footage"),
        "diagram_kinds": (),
        "banned_visuals": ("nyt_cutz", "fake_ui"),
        "banned_first_beat": (),
        "transition_rule": "quiet page treatment; no loud graphics",
        "music_rule": "calm bed; voice level constant when voice exists",
        "language_rules": {"en": "English page text"},
        "branding": "QUIET_PAGE",
        "allow_cta": False,
        "requires_vision_qc": True,
    },
}

def _doc_style_profile(pid, reference, style_name, kind, **over):
    """One of the 15 Drive-file style families (2026-12-02).

    Julie's own rewritten spec per family: measurable fields ride the
    same gates as channel profiles (caption/source/footage/audio),
    plus style fields the TASTE-STYLE gate checks (required visual
    kinds, visual variety floor, graphic rotation).
    """
    base = {
        "id": pid,
        "channel": "Julie styles",
        "reference": reference,
        "style_name": style_name,
        "kind": kind,
        "width": 1920 if kind == "long" else 1080,
        "height": 1080 if kind == "long" else 1920,
        "orientation": "landscape" if kind == "long" else "portrait",
        "duration_min_s": 45 if kind == "long" else 15,
        "duration_max_s": 1200 if kind == "long" else 90,
        "footage_share_min": 0.0,
        "graphics_share_min": 0.70,
        "footage_free": True,
        "lra_min": 6.0 if kind == "long" else 5.0,
        "lufs_target": -14.0,
        "silence_max_s": 0.8,
        "caption": {"max_words": 6 if kind == "long" else 4,
                    "position": "bottom-centre",
                    "highlight": "keyword", "overlap_allowed": False,
                    "animation": "word_pop"},
        "source_card": {"required_for_sourced_facts": True,
                        "placement": "corner", "big_stat": True},
        "graphics_whitelist": ("source_card", "data_chart", "diagram",
                               "map_card", "lower_third", "kinetic_text",
                               "icon_scene", "chart", "timeline"),
        "diagram_kinds": ("wave", "growth", "checks", "arrow"),
        "banned_visuals": ("fake_ui", "title", "quote_card", "stamp",
                           "blur_pad", "letterbox"),
        "banned_first_beat": ("title", "card", "stamp"),
        "transition_rule": "idea boundaries only; plain cuts inside one idea",
        "music_rule": "duck under narration; lift only in gaps",
        "language_rules": {"en": "English", "hi": "Hindi title; English description",
                           "te": "Romanized Telugu where required"},
        "allow_cta": kind == "short",
        "requires_vision_qc": True,
        "style_visual_rotation": ("diagram", "data_chart", "map_card",
                                  "kinetic_text", "diagram", "icon_scene"),
        "required_visuals_any": ("diagram", "data_chart", "map_card"),
        "min_distinct_visuals": 3,
        "topic_signals": (),
        "visual_rules": "",
        "motion_rules": "",
        "sound_rules": "",
        "render_route": "graphics",
    }
    base.update(over)
    return base


_STYLE15 = [
    _doc_style_profile(
        "doc_style_explainer_maps", "Vox", "Explainer maps & infographics",
        "long",
        topic_signals=("map", "geography", "border", "country", "explain",
                       "how it works", "system", "policy"),
        style_visual_rotation=("diagram", "map_card", "kinetic_text", "data_chart", "diagram", "icon_scene"),
        required_visuals_any=("map_card", "data_chart", "diagram"),
        visual_rules="TUTORIAL RULES (map-animation craft): decluttered vector map fills frame; region fills with accent colour on the spoken cue; callout lines + labels pop in sequence; charts grow exactly when the number is spoken; flat limited palette; no stock footage",
        motion_rules="graphic layer steps at a deliberate 12fps cadence inside the edit; map zooms wide-to-region then pans along the border/route; highlight sweep wipes the key phrase as it is read; camera-blur transitions between sequences",
        sound_rules="narration-led; soft whoosh on graphic entries"),
    _doc_style_profile(
        "doc_style_presenter_journey", "Johnny Harris",
        "Presenter documentary journey", "long",
        topic_signals=("journey", "travel story", "place", "village",
                       "city story", "on the ground", "visit"),
        style_visual_rotation=("diagram", "map_card", "kinetic_text", "lower_third", "icon_scene", "diagram"),
        required_visuals_any=("map_card", "lower_third"),
        visual_rules="TUTORIAL RULES (journey-map craft): route line draws between places on a clean map; zoom from wide region down to street level; place labels appear as lower-thirds on arrival; drawn street scenes carry each stop; no stock footage, no presenter",
        motion_rules="map camera moves with offset bearing feel (slow push + slight drift); each stop opens with a map move then a scene; chapter beats marked by route progress",
        sound_rules="cinematic bed with natural sound under key beats"),
    _doc_style_profile(
        "doc_style_business_cinematic", "MagnatesMedia",
        "Cinematic business documentary", "long",
        topic_signals=("business", "company", "empire", "billionaire",
                       "rise and fall", "startup", "brand story"),
        style_visual_rotation=("diagram", "data_chart", "kinetic_text", "source_card", "map_card", "diagram", "lower_third"),
        required_visuals_any=("data_chart", "source_card", "diagram",
                              "map_card"),
        visual_rules="TUTORIAL RULES (business-doc craft): dark palette; timeline builds era by era; money/growth chart grows on the spoken number; source cards with highlight sweep on the key figure; company structure diagrams assemble piece by piece; no stock footage",
        motion_rules="slow dramatic builds; turning points land with a scale punch on the chart; silence beat before the reveal number",
        sound_rules="tense score with detailed sound design; LRA arc required"),
    _doc_style_profile(
        "doc_style_premium_brand", "Iman Gadzhi",
        "Premium personal brand", "short",
        topic_signals=("luxury", "personal brand", "motivation money",
                       "success habits", "rich", "discipline"),
        style_visual_rotation=("diagram", "lower_third", "kinetic_text", "diagram", "icon_scene", "data_chart"),
        required_visuals_any=("lower_third", "data_chart"),
        visual_rules="TUTORIAL RULES (premium-brand craft): one bold statement per beat in generous negative space; single accent colour; drawn luxury-neutral scenes (desk, skyline shapes) with cinematic grade; no stock footage, no fake wealth props",
        motion_rules="smooth scale entrances (96->100) on statement cards; cuts on sentence ends; never more than one graphic competing on screen",
        sound_rules="motivational bed under voice; constant voice level"),
    _doc_style_profile(
        "doc_style_bright_education", "Ali Abdaal",
        "Bright educational", "long",
        topic_signals=("study", "productivity", "learn", "exam",
                       "habits", "how to study", "education"),
        style_visual_rotation=("diagram", "diagram", "kinetic_text", "data_chart", "lower_third", "icon_scene"),
        required_visuals_any=("diagram", "data_chart"),
        visual_rules="TUTORIAL RULES (bright-education craft): numbered step cards pop in sequence; checklist ticks animate as each step is spoken; bright palette with one accent; recap card rebuilds all steps at the end; no stock footage, no fake presenter",
        motion_rules="friendly bounce pops (overshoot then settle) on key points; diagram builds follow the spoken order step by step",
        sound_rules="light upbeat bed; clear voice first"),
    _doc_style_profile(
        "doc_style_history_thriller", "Imperial",
        "Historical thriller documentary", "long",
        topic_signals=("history", "war", "empire history", "assassination",
                       "cold war", "dictator", "historical"),
        style_visual_rotation=("diagram", "map_card", "kinetic_text", "source_card", "diagram", "icon_scene"),
        required_visuals_any=("map_card", "source_card"),
        visual_rules="TUTORIAL RULES (history-thriller craft): open on the decisive moment as a bold date/place card; map front-lines move as events are narrated; document cards with highlight sweep on sourced claims; three-act escalation; sourced claims only",
        motion_rules="map moves track the event in order; date stamps slam in on turning points; push-ins tighten as tension rises",
        sound_rules="tense orchestral bed; silence before reveals"),
    _doc_style_profile(
        "doc_style_emotional_beats", "Maximize (ByMaximise)",
        "Emotional beat short-form", "short",
        topic_signals=("motivation", "emotional", "podcast clip",
                       "life lesson", "mindset", "never give up"),
        style_visual_rotation=("diagram", "lower_third", "kinetic_text", "diagram", "icon_scene"),
        required_visuals_any=("lower_third", "diagram"),
        visual_rules="TUTORIAL RULES (emotional-beat craft): typography leads — the payoff line builds word by word; drawn scene montage under film-matte bars; one emotional peak per short; no stock footage, no movie/sports clips",
        motion_rules="cuts land on emotional beats of the voice; payoff word gets a scale pop; final line holds longer than the rest",
        sound_rules="music and footage in harmony; voice constant"),
    _doc_style_profile(
        "doc_style_retention_kinetic", "Devin Jatho",
        "Retention kinetic short-form", "short",
        topic_signals=("retention", "hook", "creator growth", "list",
                       "mistakes", "tips", "viral"),
        caption={"max_words": 5, "position": "bottom-centre",
                 "highlight": "keyword", "overlap_allowed": False},
        style_visual_rotation=("diagram", "data_chart", "diagram", "kinetic_text", "lower_third"),
        required_visuals_any=("data_chart", "diagram"),
        visual_rules="TUTORIAL RULES (retention craft): hook text on frame one; something changes every 1.5-3 seconds; 1-4 word caption groups timed word-by-word; keyword gets colour + scale pop; numbered rows slam in sequence; captions stay in the vertical safe zone",
        motion_rules="zoom punches 100->115% on payoff words; snap cuts between points; pattern interrupt at least every 3 seconds; hold half a beat after the key line",
        sound_rules="punchy SFX on keyword hits; no silence gaps"),
    _doc_style_profile(
        "doc_style_motion_3d", "Arsacre",
        "3D cinematic motion graphics", "short",
        footage_share_min=0.0,
        topic_signals=("3d", "motion graphics", "animation reel",
                       "visual art", "abstract"),
        style_visual_rotation=("diagram", "data_chart", "diagram", "diagram", "lower_third"),
        required_visuals_any=("diagram", "data_chart"),
        visual_rules="TUTORIAL RULES (motion-design craft): layered depth planes with parallax drift; micro-UI labels attach to shapes; one light direction per scene; honest limit: template depth, not full 3D character animation",
        motion_rules="elements enter snappy with overshoot, exit soft; shape-distortion transitions between scenes; constant subtle drift so nothing sits dead",
        sound_rules="designed SFX hits with score"),
    _doc_style_profile(
        "doc_style_before_after", "Natt Jongsala",
        "Before/after transformation short-form", "short",
        topic_signals=("before after", "transformation", "edit showcase",
                       "original vs", "makeover", "glow up"),
        style_visual_rotation=("diagram", "lower_third", "kinetic_text", "diagram", "icon_scene"),
        required_visuals_any=("lower_third", "diagram"),
        visual_rules="TUTORIAL RULES (before/after craft): split-screen Original vs Edit labels stay pinned; wipe reveal crosses the frame on the change moment; layered effects stack visibly step by step; the transformation is shown, not just claimed",
        motion_rules="jitter zooms on the reveal; each effect layer pops in sequence so the build is readable",
        sound_rules="energetic bed; hits on reveal"),
    _doc_style_profile(
        "doc_style_cinematic_art", "GRAWX (GAWX)",
        "Cinematic art film", "long",
        topic_signals=("art", "drawing", "cinematic", "film look",
                       "creative process", "painting"),
        style_visual_rotation=("diagram", "kinetic_text", "lower_third", "icon_scene", "diagram"),
        required_visuals_any=("lower_third", "diagram"),
        visual_rules="TUTORIAL RULES (cinematic-art craft): haze gradient light with one direction; film grain + milky grade over drawn scenes; props carry the story beats; minimal typography; no stock footage",
        motion_rules="slow push-ins; match cuts on shape; whip transitions sparingly between scenes",
        sound_rules="rich layered sound design under score"),
    _doc_style_profile(
        "doc_style_travel_cinematic", "Sam Kolder",
        "Cinematic travel", "short",
        topic_signals=("travel", "trip", "journey film", "places",
                       "tour", "destination"),
        style_visual_rotation=("diagram", "kinetic_text", "map_card", "icon_scene", "lower_third"),
        required_visuals_any=("map_card", "lower_third"),
        visual_rules="TUTORIAL RULES (travel-film craft): route line draws across a drawn map; sunrise gradient palette; drawn place scenes linked by shape match cuts; speed-ramp feel via scale ramps on transitions; no stock footage",
        motion_rules="cuts land on music beats; fluid scale/blur transitions carry the journey forward",
        sound_rules="music-synced cutting; natural sound accents"),
    _doc_style_profile(
        "doc_style_vector_science", "Kurzgesagt",
        "Vector science explainer", "long",
        footage_share_min=0.0,
        topic_signals=("science", "space", "biology", "physics",
                       "universe", "human body", "evolution"),
        style_visual_rotation=("diagram", "data_chart", "diagram", "map_card", "diagram"),
        required_visuals_any=("diagram", "data_chart"),
        visual_rules="TUTORIAL RULES (vector-explainer craft): flat rounded shapes, no outlines, soft gradients; deep saturated background with hot accents; busy edges, clear centre; scale zooms are the main effect; sparse labels only; Julie's own shapes, no copied characters; facts sourced",
        motion_rules="nothing ever static — idle drift and parallax; elements pop in snappy with overshoot, staggered in waves; one idea per scene",
        sound_rules="warm soundtrack feel; clear narration"),
    _doc_style_profile(
        "doc_style_minimal_investigative", "LEMMiNO",
        "Minimal investigative documentary", "long",
        topic_signals=("mystery", "investigation", "unsolved",
                       "disappearance", "case", "true crime"),
        style_visual_rotation=("diagram", "diagram", "kinetic_text", "source_card", "icon_scene", "map_card"),
        required_visuals_any=("diagram", "source_card"),
        visual_rules="TUTORIAL RULES (investigative craft): precise typography on a restrained field; custom diagrams build line by line; evidence cards appear one at a time with source labels; long holds let facts land; no sensational fake evidence",
        motion_rules="slow precise builds; each diagram element appears exactly on its spoken cue; no decorative motion",
        sound_rules="immersive soundscape; quiet tension"),
    _doc_style_profile(
        "doc_style_retro_texture", "Metr Media (Metro Media House)",
        "Retro texture premium reel", "short",
        topic_signals=("retro", "vintage", "texture", "nostalgia",
                       "old school", "film photo"),
        style_visual_rotation=("diagram", "lower_third", "kinetic_text", "diagram", "icon_scene"),
        required_visuals_any=("lower_third", "diagram"),
        visual_rules="TUTORIAL RULES (retro-reel craft): grain/halftone texture over framed compositions; bold reel typography in the safe zone; pixel-step reveals; premium grade with warm highlights",
        motion_rules="texture wipes and pixel-step transitions on beats; type slams in with short 0.2s pops",
        sound_rules="reel SFX with warm bed"),
]

for _p15 in _STYLE15:
    PROFILES[_p15["id"]] = _p15

STYLE15_IDS = tuple(p["id"] for p in _STYLE15)
_CAP_ANIM15 = ("word_pop", "slide_up", "kinetic", "word_pop", "slide_up",
               "blur_in", "word_pop", "kinetic", "kinetic", "word_pop",
               "blur_in", "slide_up", "word_pop", "blur_in", "slide_up")
for _p15, _ca15 in zip(_STYLE15, _CAP_ANIM15):
    _p15["caption"] = dict(_p15.get("caption") or {}, animation=_ca15)

ALIASES = {
    "wtu": "wtu_long_sheet",
    "wtu_long": "wtu_long_sheet",
    "sheet": "wtu_long_sheet",
    "sheet_style": "wtu_long_sheet",
    "long": "wtu_long_sheet",
    "short": "wtu_short",
    "ai1": "todays_ai_ai1",
    "ai-1": "todays_ai_ai1",
    "ai2": "todays_ai_ai2",
    "ai-2": "todays_ai_ai2",
    "ai3": "todays_ai_ai3",
    "ai-3": "todays_ai_ai3",
    "quiet": "quiet_page",
    "whiteboard": "doc_style_whiteboard",
    "whiteboard_explainer": "doc_style_whiteboard",
    "stickman": "doc_style_stickman",
    "stickman_explainer": "doc_style_stickman",
    "sticky_man": "doc_style_stickman",
    "tesseract": "doc_style_tesseract",
    "tesseract_motion": "doc_style_tesseract",
    "motion_graphics": "doc_style_tesseract",
    "vox": "doc_style_explainer_maps",
    "explainer_maps": "doc_style_explainer_maps",
    "johnny_harris": "doc_style_presenter_journey",
    "presenter_journey": "doc_style_presenter_journey",
    "magnatesmedia": "doc_style_business_cinematic",
    "business_cinematic": "doc_style_business_cinematic",
    "iman_gadzhi": "doc_style_premium_brand",
    "premium_brand": "doc_style_premium_brand",
    "ali_abdaal": "doc_style_bright_education",
    "bright_education": "doc_style_bright_education",
    "imperial": "doc_style_history_thriller",
    "history_thriller": "doc_style_history_thriller",
    "maximize": "doc_style_emotional_beats",
    "bymaximise": "doc_style_emotional_beats",
    "emotional_beats": "doc_style_emotional_beats",
    "devin_jatho": "doc_style_retention_kinetic",
    "retention_kinetic": "doc_style_retention_kinetic",
    "arsacre": "doc_style_motion_3d",
    "motion_3d": "doc_style_motion_3d",
    "natt_jongsala": "doc_style_before_after",
    "before_after": "doc_style_before_after",
    "grawx": "doc_style_cinematic_art",
    "gawx": "doc_style_cinematic_art",
    "cinematic_art": "doc_style_cinematic_art",
    "sam_kolder": "doc_style_travel_cinematic",
    "travel_cinematic": "doc_style_travel_cinematic",
    "kurzgesagt": "doc_style_vector_science",
    "vector_science": "doc_style_vector_science",
    "lemmino": "doc_style_minimal_investigative",
    "minimal_investigative": "doc_style_minimal_investigative",
    "metr_media": "doc_style_retro_texture",
    "metro_media": "doc_style_retro_texture",
    "retro_texture": "doc_style_retro_texture",
}


def normalize_profile_id(value):
    key = str(value or "").strip().lower().replace(" ", "_")
    return ALIASES.get(key, key)


def get_profile(value):
    pid = normalize_profile_id(value)
    return PROFILES.get(pid)


def explicit_style_profile(text):
    """A named style in the text (creator name or family name)."""
    t = " " + str(text or "").lower().replace("-", " ") + " "
    for alias, pid in ALIASES.items():
        if pid not in STYLE15_IDS:
            continue
        name = alias.replace("_", " ")
        if f" {name} " in t or f" {name}," in t or f" {name}." in t:
            return PROFILES[pid]
    return None


def pick_style_for_topic(text):
    """Julie picks a doc style by topic: explicit name wins, else
    the style whose topic signals score highest (deterministic)."""
    prof = explicit_style_profile(text)
    if prof:
        return prof
    t = str(text or "").lower()
    best, best_score = None, 0
    for pid in STYLE15_IDS:
        p = PROFILES[pid]
        score = sum(1 for s in (p.get("topic_signals") or ())
                    if s and s in t)
        if score > best_score:
            best, best_score = p, score
    return best if best_score >= 1 else None


def profile_for_job(brief="", cfg=None, spec=None):
    cfg = cfg or {}
    for key in ("taste_profile", "tasteProfile", "profile",
                "channel_style", "style_profile"):
        prof = get_profile(cfg.get(key))
        if prof:
            return prof
    if cfg.get("tasteDirectorRequired") or cfg.get("taste_director_required"):
        return PROFILES["wtu_long_sheet"]
    text = " ".join([str(brief or ""), str(spec or "")]).lower()
    if "tab_style:" in text:
        # Explicit Tab order (tab_video.py): Tab beats/gates are
        # the style authority — never also a doc-style15 taste
        # job picked off the word "style" (live cbc3eb14).
        return None
    # Best-method 2026-12-04: an explicit Hark-format order wins
    # before style picking (topic-signal substring scoring matched
    # "art" inside "start now" and routed Hark orders to
    # cinematic_art).
    if "hark_doc_short" in text or "hark documentary" in text or \
            "hark style" in text or "hark format" in text:
        return PROFILES["hark_doc_short"]
    _explicit_style = explicit_style_profile(text)
    if _explicit_style:
        return _explicit_style
    if cfg.get("doc_style_auto") or cfg.get("docStyleAuto") or \
            "style" in text:
        _picked = pick_style_for_topic(text)
        if _picked:
            return _picked
    if "ai-1" in text or "ai1" in text:
        return PROFILES["todays_ai_ai1"]
    if "ai-2" in text or "ai2" in text:
        return PROFILES["todays_ai_ai2"]
    if "ai-3" in text or "ai3" in text:
        return PROFILES["todays_ai_ai3"]
    if "quiet page" in text or "quiet_page" in text:
        return PROFILES["quiet_page"]
    # Only EXPLICIT channel/style markers select a profile from text.
    # Generic words ("long", "documentary", "short") must not turn
    # every legacy job into a taste job — the Worker stamps
    # tasteProfile on the job record and the runner passes it via
    # cfg, which is the authoritative route.
    if "who taught us" in text or "wtu" in text or \
            "sheet style" in text or "wtu_long_sheet" in text:
        return PROFILES["wtu_long_sheet"]
    if "wtu_short" in text or "wtu short" in text:
        return PROFILES["wtu_short"]
    return None


def is_taste_job(cfg=None, brief="", spec=None):
    cfg = cfg or {}
    return bool(cfg.get("taste_profile") or cfg.get("tasteProfile") or
                cfg.get("tasteDirectorRequired") or
                cfg.get("taste_director_required") or
                profile_for_job(brief, cfg, spec))


def cfg_for_profile(profile):
    if not profile:
        return {}
    return {
        "taste_profile": profile["id"],
        "tasteDirectorRequired": True,
        "kind": profile["kind"],
        "width": profile["width"],
        "height": profile["height"],
        "orientation": profile["orientation"],
        "allow_cta": bool(profile.get("allow_cta", True)),
        "show_sources": bool(profile.get("source_card", {}).get(
            "required_for_sourced_facts")),
    }


def _text(scene):
    # Viewer-facing claim text only: the spoken line, its label and
    # its spoken value. The director's internal `why` rationale is
    # never a viewer claim and must not trigger the source gate.
    return " ".join(str((scene or {}).get(k) or "")
                    for k in ("vo", "label", "value"))


def scene_numbers(scene):
    text = _text(scene)
    vals = []
    for m in re.finditer(r"\d[\d,]*(?:\.\d+)?\s*%?", text):
        vals.append(m.group(0).strip())
    return vals


def source_required(scene):
    text = _text(scene).lower()
    if scene_numbers(scene):
        return True
    return any(w in text for w in FACT_WORDS)


def has_source(scene):
    scene = scene or {}
    return bool(str(scene.get("source") or "").strip() or
                str(scene.get("source_ref") or "").strip() or
                str(scene.get("source_text") or "").strip())


def label_is_internal(label):
    lab = str(label or "").strip()
    if not lab:
        return False
    if lab.upper() in INTERNAL_LABELS:
        return True
    low = lab.lower()
    if any(m in low for m in INTERNAL_MARKERS):
        return True
    if re.match(r"^(chapter|scene|beat|part)\s*\d*$", low):
        return True
    return len(lab) > 44 or len(lab.split()) > 6


def variety_allowed(n_scenes, distinct):
    """Max beats one graphic kind may fill: 25% when 4+ kinds
    are in play; with fewer kinds the balanced 3-kind share
    (a 3-kind film cannot beat 3/9, but a 1-kind film still
    fails)."""
    import math as _math
    if distinct >= 4:
        return max(2, int(0.25 * n_scenes))
    return max(2, _math.ceil(n_scenes / 3))


def graphic_type(scene):
    scene = scene or {}
    gt = str(scene.get("graphic_type") or "").strip().lower()
    if gt:
        return gt
    vis = str(scene.get("visual") or scene.get("lib_visual") or "").strip().lower()
    if vis in ("counter", "donut", "bar", "bar_compare", "graph", "gauge"):
        return "data_chart"
    if vis in ("india_map", "world_dots", "map"):
        return "map_card"
    if vis:
        return vis
    return "footage"


def query_is_visible_subject(query):
    q = str(query or "").strip().lower()
    if not q or any(bad in q for bad in NON_SEARCHABLE):
        return False
    words = [w for w in re.findall(r"[a-z][a-z'-]*", q)
             if w not in ("the", "a", "an", "of", "in", "on", "at", "to")]
    return len(words) >= 2


def _check(rule, ok, detail, scene=None):
    return {"rule": rule, "status": "PASS" if ok else "FAIL",
            "detail": detail, "scene": scene}


def validate_scene(scene, profile, beat_index=0):
    scene = scene or {}
    profile = profile or PROFILES["wtu_long_sheet"]
    no = int(scene.get("no") or beat_index + 1)
    checks = []
    need_source = source_required(scene)
    sourced = has_source(scene)
    checks.append(_check(
        "TASTE-SOURCE", (not need_source) or sourced,
        "sourced fact/number carries a source" if sourced or not need_source
        else "fact/number has no source — remove it or source it", no))
    gt = graphic_type(scene)
    checks.append(_check(
        "TASTE-SOURCE-CARD",
        gt != "source_card" or sourced,
        "source card is backed by a source" if gt != "source_card" or sourced
        else "source card requested without a source", no))
    checks.append(_check(
        "TASTE-LABEL", not label_is_internal(scene.get("label")),
        "label is viewer-facing" if not label_is_internal(scene.get("label"))
        else f"label '{scene.get('label')}' is internal/structural", no))
    whitelist = set(profile.get("graphics_whitelist") or ())
    checks.append(_check(
        "TASTE-GRAPHIC", (not whitelist) or gt in whitelist or gt == "footage",
        f"graphic '{gt}' is allowed by {profile['id']}" if gt in whitelist or gt == "footage"
        else f"graphic '{gt}' is not in the {profile['id']} whitelist", no))
    banned = set(profile.get("banned_visuals") or ())
    vis = str(scene.get("visual") or scene.get("lib_visual") or "").lower()
    checks.append(_check(
        "TASTE-BANNED-VISUAL", vis not in banned and gt not in banned,
        "visual is not banned by the profile" if vis not in banned and gt not in banned
        else f"visual '{vis or gt}' is banned by {profile['id']}", no))
    if beat_index == 0:
        bad_first = set(profile.get("banned_first_beat") or ())
        checks.append(_check(
            "TASTE-HOOK", vis not in bad_first and gt not in bad_first,
            "first beat opens on content, not a title/stamp card"
            if vis not in bad_first and gt not in bad_first
            else "first beat is a banned title/stamp/card hook", no))
    queries = [q for q in (scene.get("queries") or []) if str(q).strip()]
    # Best-method 2026-12-04: footage-query searchability binds only
    # profiles that use footage. Footage-free / deterministic-render
    # profiles never search stock, so TASTE-QUERY must not kill
    # their plans (Dec 4 runs 47264305966 died on this at plan time).
    if queries and not (profile.get("footage_free")
                        or profile.get("deterministic_render")):
        bad_q = [q for q in queries if not query_is_visible_subject(q)]
        checks.append(_check(
            "TASTE-QUERY", not bad_q,
            "footage queries name visible subjects" if not bad_q
            else f"unsearchable footage query: {bad_q[0]}", no))
    return checks


def caption_safe_margin_px(profile, width=None):
    """Side safe margin for captions: at least 80 px, and 6% of the
    canvas width on wide frames (1920 -> 115 px) so text never
    touches the frame edge."""
    w = int(width or (profile or {}).get("width") or 1080)
    return max(80, int(round(w * 0.06)))


def caption_estimated_width(text, font_size):
    """Conservative rendered-width estimate for the caption font
    (Anton, bold, uppercase karaoke): ~0.62 em per glyph plus
    spacing. Deliberately pessimistic — a phrase that passes here
    fits inside the safe margins when rendered."""
    t = str(text or "")
    return len(t) * float(font_size) * 0.62 + max(0, len(t) - 1) * 1.0


def caption_events_ok(events, profile):
    profile = profile or PROFILES["wtu_long_sheet"]
    max_words = int((profile.get("caption") or {}).get("max_words") or 6)
    checks = []
    prev_end = None
    for i, ev in enumerate(events or []):
        start = float(ev.get("start") or 0)
        end = float(ev.get("end") or start)
        text = str(ev.get("text") or "")
        words = len(text.split())
        if words > max_words:
            checks.append(_check(
                "TASTE-CAPTION", False,
                f"caption event {i + 1} has {words} words (max {max_words})",
                ev.get("scene")))
        if prev_end is not None and start < prev_end - 0.001:
            checks.append(_check(
                "TASTE-CAPTION", False,
                f"caption event {i + 1} overlaps the previous event",
                ev.get("scene")))
        # Safe-margin rule: when the event carries canvas/font
        # evidence (or the profile canvas is known), the rendered
        # phrase must fit inside the side margins.
        width = ev.get("width") or profile.get("width")
        font_size = ev.get("font_size")
        if width and font_size:
            margin = caption_safe_margin_px(profile, width)
            est = caption_estimated_width(text, font_size)
            if est > float(width) - 2 * margin:
                checks.append(_check(
                    "TASTE-CAPTION", False,
                    f"caption event {i + 1} breaks the safe margin "
                    f"(est {est:.0f}px > {float(width) - 2 * margin:.0f}px "
                    f"inside {margin}px margins)",
                    ev.get("scene")))
        for side in ("margin_l", "margin_r"):
            if ev.get(side) is not None and width:
                margin = caption_safe_margin_px(profile, width)
                if float(ev.get(side)) < margin:
                    checks.append(_check(
                        "TASTE-CAPTION", False,
                        f"caption event {i + 1} {side} "
                        f"{float(ev.get(side)):.0f}px below safe "
                        f"margin {margin}px",
                        ev.get("scene")))
        prev_end = max(prev_end or end, end)
    if not checks:
        checks.append(_check("TASTE-CAPTION", True,
                             "caption events are phrase-level, non-overlapping and inside safe margins"))
    return checks


def profile_checks(plan, profile):
    plan = plan or {}
    profile = profile or PROFILES["wtu_long_sheet"]
    scenes = plan.get("scenes") or []
    checks = []
    for i, scene in enumerate(scenes):
        checks.extend(validate_scene(scene, profile, i))
    if len(scenes) >= 8:
        from collections import Counter
        # Footage is the sheet default, not a graphic — the variety
        # cap governs GRAPHIC types only (a film that is mostly
        # footage is correct, not repetitive). The 25% cap binds
        # when 4+ kinds are in play; with fewer kinds the cap is
        # the balanced share (a 3-kind film cannot beat 3/9 —
        # pilot 7f10cfb0; distinct-kind floor is TRAIT-VARIETY's
        # job, not double-punished here).
        hist = Counter(graphic_type(s) for s in scenes
                       if graphic_type(s) != "footage")
        _allowed_v = variety_allowed(len(scenes), len(hist))
        for kind, count in hist.items():
            if count > _allowed_v:
                checks.append(_check(
                    "TASTE-VARIETY", False,
                    f"graphic type '{kind}' fills {count}/{len(scenes)} beats (cap {_allowed_v})"))
    if scenes and any("has_footage" in s for s in scenes):
        share = sum(1 for s in scenes if s.get("has_footage")) / len(scenes)
        checks.append(_check(
            "TASTE-FOOTAGE", share >= float(profile.get("footage_share_min") or 0),
            f"footage share {share:.0%} (floor {float(profile.get('footage_share_min') or 0):.0%})"))
    # TASTE-STYLE: a doc-style film must actually use its style —
    # at least one required visual kind and enough visual variety.
    if profile.get("id") in STYLE15_IDS and len(scenes) >= 4:
        kinds = [graphic_type(s) for s in scenes]
        visuals = [str(s.get("visual") or s.get("lib_visual") or "").lower()
                   for s in scenes]
        present = set(kinds) | {v for v in visuals if v}
        required = set(profile.get("required_visuals_any") or ())
        if required:
            checks.append(_check(
                "TASTE-STYLE", bool(present & required),
                f"style visual present ({sorted(present & required)})"
                if present & required else
                f"style '{profile.get('style_name')}' needs one of "
                f"{sorted(required)}; plan has {sorted(present)}"))
        min_distinct = int(profile.get("min_distinct_visuals") or 0)
        if min_distinct:
            distinct = len({k for k in kinds if k})
            checks.append(_check(
                "TASTE-STYLE", distinct >= min_distinct,
                f"distinct visual kinds {distinct} (floor {min_distinct})"))
    # TASTE-GRAPHICS: footage-free styles must be graphics-led.
    if profile.get("footage_free") and len(scenes) >= 4:
        kinds_g = [graphic_type(s) for s in scenes]
        gshare = (sum(1 for k in kinds_g if k and k != "footage")
                  / len(scenes))
        floor_g = float(profile.get("graphics_share_min") or 0.70)
        checks.append(_check(
            "TASTE-GRAPHICS", gshare >= floor_g,
            f"graphics share {gshare:.0%} (floor {floor_g:.0%})"))
    if plan.get("caption_events"):
        checks.extend(caption_events_ok(plan.get("caption_events"), profile))
    return checks


def rule_map():
    return {
        "TASTE-SOURCE": "videotastetest.py + fact gate + TASTE-SOURCE QC",
        "TASTE-SOURCE-CARD": "videotastetest.py + hf_primary source_card choice",
        "TASTE-LABEL": "videotastetest.py + hf_primary viewer-text whitelist",
        "TASTE-GRAPHIC": "videotastetest.py + hyperframes layer whitelist",
        "TASTE-BANNED-VISUAL": "videotastetest.py + critic pass",
        "TASTE-HOOK": "videotastetest.py + critic pass",
        "TASTE-QUERY": "videotastetest.py + broll query gate",
        "TASTE-CAPTION": "videotastetest.py + caption boundary QC",
        "TASTE-VARIETY": "videotastetest.py + VHIST/QC",
        "TASTE-FOOTAGE": "videotastetest.py + FG-SHARE/QC",
        "TASTE-AUDIO": "media_qc MQ-LRA + silence QC",
        "TASTE-FRAME": "frame_taste_qc vision audit",
        "TASTE-STYLE": "videotastetest.py style15 + profile_checks",
    }
