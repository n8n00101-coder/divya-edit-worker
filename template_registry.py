"""Julie edit-brain template registry (2026-12-21, Ajju order: ALL
motion-graphics templates into Julie's edit brain).

One registry merging every Dec-19/20 family, each with a RUNNABLE
engine path in engines/ (never stamp-with-no-consumer again):
Kanika 58 features (kanika_features.py, committed), Prompt Motion,
motion-sites a/b/c + v2, present5 presentation concepts, Swiss
shadow, styles5c shapes (LAYOUT VARIANTS only — shape change is not
style change, Ajju Dec 20), WhiteStair 22 engines/59 presets,
PaperAnimator 13, Vox, clean-intro, retro-archival.

Selection law: presentation CONCEPT first, then per-beat feature
picks (Kanika pick_features), density cap, no repeat of the last
concept (variety), held NEVER picks refused even when named.
Patterns only — no site/paid template, asset or clip is ever copied.
"""
import hashlib
import re

import kanika_features as _kanika

# Presentation concepts (present5 + Swiss + family signature scenes).
# concept -> (family, engine module, where_use, trigger keywords)
CONCEPTS = {
    "chat": ("present5", "engines.present_concepts",
             "app/chat/product explainer, conversation story",
             "chat app message conversation whatsapp product"),
    "kinetic": ("present5", "engines.present_concepts",
                "hook/data/words-only explainer, fast beat cuts",
                "kinetic words data numbers hook fast explainer"),
    "before_after": ("present5", "engines.present_concepts",
                     "transformation, problem->fix, comparison",
                     "before after transformation problem fix compare drain slow fast"),
    "journey": ("present5", "engines.present_concepts",
                "steps/process/timeline/how-it-works",
                "journey steps process timeline how steps ela"),
    "cinematic": ("present5", "engines.present_concepts",
                  "premium/brand/emotional story",
                  "cinematic premium brand emotional luxury story"),
    "swiss_shadow": ("styles5b-swiss", "engines.swiss_shadow",
                     "orbit showcase cards, layered soft shadows",
                     "swiss shadow orbit cards showcase"),
    "motion_sites": ("motion-sites", "engines.motion_sites_v2",
                     "phone launch, kinetic data, loop showcase (a/b/c)",
                     "motion sites raylight swishy animos launch showcase loop"),
    "paper": ("paperanimator", "engines.paper_templates",
              "paper-cut collage explainer, magnetic text",
              "paper collage cutout documentary vox style"),
    "vox": ("vox", "engines.vox_edit",
            "map explainer, highlighted region, label pins",
            "vox map geography country border explainer maps"),
    "clean_intro": ("clean-intro", "engines.clean_intro",
                    "minimal intro/logo reveal, clean title",
                    "clean intro minimal logo reveal title"),
    "retro": ("retro-archival", "engines.retro_archival_edit",
              "archival/history sepia film look",
              "retro vintage archival history old film"),
    "whitestair": ("whitestair", "engines.whitestair",
                   "bright ascending cards, free-template presets (22/59)",
                   "whitestair bright cards template presets"),
    "prompt_motion": ("prompt-motion", "cfworker/prompt_motion.mjs",
                      "prompt-to-motion-graphics scene spec",
                      "prompt motion prompt to video scene"),
}
CONCEPT_ORDER = ["chat", "kinetic", "before_after", "journey",
                 "cinematic", "swiss_shadow", "motion_sites", "paper",
                 "vox", "clean_intro", "retro", "whitestair"]

# styles5c shapes: layout variants UNDER a concept, never styles.
LAYOUT_VARIANTS = ["arch", "circle", "diagonal", "iso", "blob"]

# Kanika engines now in-repo (7 modules, render(cfg,t,dur) contract).
KANIKA_ENGINES = ["kanika_animated_icons", "kanika_asset_tracker",
                  "kanika_auto_captions", "kanika_font_pairings",
                  "kanika_kinetic_script", "kanika_showcase_layouts",
                  "kanika_transitions_pack"]

# Held NEVER (enforced in pick + worker gate + runner gate).
HELD = [
    ("watermark_remover", r"watermark\s*(remov|erase|strip|teey|theey)|remove\s+(the\s+)?watermark"),
    ("clothes_remover", r"clothes?\s*remov|undress|nude\s*(ai|maker|chey)"),
    ("paid_template_copy", r"(paid|premium)\s+template\s*(copy|as[- ]?it[- ]?is|same)|copy\s+(the\s+)?(paid|premium)\s+template"),
    ("transitionhook_reuse", r"transitionhook\s*(clip|reuse|as[- ]?it[- ]?is)"),
]


def held_hit(text):
    """Return held id if the order asks for a NEVER pick, else None."""
    t = str(text or "").lower()
    for hid, rx in HELD:
        if re.search(rx, t):
            return hid
    return None


def kanika_rows():
    return _kanika._ROWS


def pick_beat_features(brief, limit=6):
    """Per-beat Kanika picks; held rows can never be picked."""
    picks = _kanika.pick_features(brief, limit=limit)
    held_ids = {r[0] for r in _kanika._ROWS if r[5] == "held"}
    return [p for p in picks if p not in held_ids]


def pick_concept(topic, brief="", last_concept="", named=""):
    """Concept-first selection with variety: a named concept wins;
    else keyword match; else deterministic topic hash — always
    avoiding last_concept so consecutive orders differ in CONCEPT
    (shape-only change = fail, Ajju Dec 20)."""
    text = f"{topic} {brief}".lower()
    named = str(named or "").lower().strip()
    if named in CONCEPTS:
        return named
    for cid in CONCEPT_ORDER:
        kw = CONCEPTS[cid][3].split()
        if any(re.search(r"\b" + re.escape(k) + r"\b", text) for k in kw):
            if cid != last_concept:
                return cid
            break
    h = int(hashlib.sha256(text.encode()).hexdigest()[:8], 16)
    pool = [c for c in CONCEPT_ORDER[:6] if c != last_concept]
    return pool[h % len(pool)]


def layout_variant(topic):
    h = int(hashlib.sha256(str(topic).encode()).hexdigest()[:4], 16)
    return LAYOUT_VARIANTS[h % len(LAYOUT_VARIANTS)]


def brain_summary():
    """Compact registry summary for briefs/reports (<2KB)."""
    fams = sorted({v[0] for v in CONCEPTS.values()})
    return (f"TEMPLATES:on families={','.join(fams)} "
            f"kanika58=on concepts={','.join(CONCEPT_ORDER)} "
            f"layout_variants={','.join(LAYOUT_VARIANTS)}(not styles) "
            "held_never=watermark_remover,clothes_remover,"
            "paid_template_copy,transitionhook_reuse "
            "captions=max3-5words-small-subject-aware "
            "script=casual-conversational voice=Alia-te_alia-1.2-never-substitute")
