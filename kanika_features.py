"""Kanika (@kanika_3d) edit features in Julie (2026-12-19).

Beat/moment-level edit features extracted from Kanika's reels
(audit: ~/workspace/kanika-edits/AUDIT.md, 58 deduped sites/features),
wired the way tab_video/effects_lib already wire: a registry +
pick_features() (like effects_lib.pick_fx) + script_rules() planner
lines stamped into the brief by runner.py at both tab-stamp sites.
NOT a tasteProfile / Tab style: those are film-level and would fight
the tab-wins/taste cascade. Kanika features ride inside any style.

Honesty: the named engines (paperanimator / motion-sites orbit,
carousel, magnetic_text, counters...) live OUTSIDE Julie today
(divya-made skills/libraries, not integrated — JULIE-INSPECT.md).
So `engine` is a mapping/pattern name and `status` says plainly
whether Julie can render it now ("julie"), only plan for it
("pattern-only"), or must never touch it ("held"). The brief stamp
is real; renderer consumption of each feature is owed per feature.
Original implementation only — never copy Kanika/paid templates,
assets or clips; recreate the idea in Julie's own code.

Held (NEVER, encoded below and enforced in pick_features):
watermark removal, AI clothes remover, direct reuse of
TransitionHook clips, copying paid templates/assets.
"""
import re

# moment -> QC needles a frame/plan check can look for.
_QC = {
    "hook": ["hook-visible-first-3s", "no-blank-black"],
    "showcase": ["cards-visible", "no-blank-black"],
    "typography": ["type-readable", "no-caption-overlap"],
    "captions": ["word-captions-visible", "caption-safe-zone"],
    "data": ["number-visible", "counter-lands-on-value"],
    "transition": ["transition-on-beat", "no-flash-frame"],
    "background": ["background-not-blank", "text-contrast-ok"],
    "sfx": ["sfx-on-beat", "music-ducked"],
    "vfx": ["overlay-alpha-clean", "no-blank-black"],
    "icons": ["icon-visible", "icon-not-clipped"],
    "illustration": ["illustration-visible", "no-caption-overlap"],
    "fonts": ["font-license-clean", "headline-readable"],
    "enhance": ["image-not-blurry", "no-face-distortion"],
    "mockup": ["device-visible", "screen-not-clipped"],
    "utility": ["output-file-valid"],
    "discovery": ["tool-license-checked"],
    "assets": ["license-tracked", "attribution-recorded"],
}

# (id, label, moment, where_use, engine, status, license_note,
#  trigger_en, trigger_te_romanized)
# status: julie = Julie renders/plans it now; pattern-only = idea
# mapped, engine outside Julie or gap; held = never pick/use.
_ROWS = [
    ("movo", "MOVO.video parametric card motion", "showcase",
     "logo reveal, image-card arc/wheel/orbit loops, product carousel, hook visual",
     "motion-sites:orbit_showcase/carousel_showcase/iso_grid (arc/wheel/slider GAP)",
     "pattern-only", "site claims free, commercial license unverified - patterns only",
     "orbit carousel arc wheel slider logo reveal showcase cards",
     "cards tiruguthu logo reveal showcase chey"),
    ("typographyedit", "TypographyEdit script-to-kinetic-type", "typography",
     "footage-free script explainer/quote/hook reel, captions-as-visual",
     "paperanimator:magnetic_text/typewriter + swishy beat-cut words (script-to-scenes GAP)",
     "pattern-only", "free Classic watermarked; Pro paid - patterns only",
     "kinetic typography script only quote reel no footage",
     "footage lekunda words tho video script matrame"),
    ("videocaptions_ai", "VideoCaptions.ai auto animated captions", "captions",
     "every talking/VO reel, hook punchline word emphasis, Telugu/Hinglish captions",
     "editing_moves.caption_emphasis (auto word-timing + behind-subject GAP)",
     "pattern-only", "225 one-time credits, free watermark disputed - patterns only",
     "captions subtitles word by word animated captions",
     "captions pettu subtitles words okkokkati"),
    ("jitter", "Jitter motion editor/templates/Lottie", "showcase",
     "social/product animation, animated components",
     "swishy kinetic words + counters (preset editor/Lottie export GAP)",
     "pattern-only", "free 720p watermarked - patterns only",
     "motion template animated component lottie",
     "animation template motion graphics"),
    ("swishy", "Swishy kinetic type/data/transitions", "hook",
     "hook words, counters, charts, beat transitions",
     "motion-sites:beat-cut kinetic words/counter/bar+line chart",
     "pattern-only", "already catalogued in motion-sites - original code only",
     "kinetic words counter chart beat cut hook",
     "hook words counter chart"),
    ("space_type", "Space Type Generator spatial type", "typography",
     "3D/spatial type hook or title card (cylinder/coil/ribbon)",
     "paperanimator:word_sphere/text_cube (unbuilt GAP)",
     "pattern-only", "free, no export - inspiration only",
     "3d text spatial type cylinder title",
     "3d words title card"),
    ("mixkit", "Mixkit free templates/transitions/stock", "transition",
     "transitions, lower-thirds, stock, SFX",
     "pattern:transition pack (GAP) + clean stock source",
     "pattern-only", "free commercial no attribution, check Restricted label",
     "transition lower third stock sfx",
     "transition pettu lower third"),
    ("motion_array", "Motion Array templates/presets", "transition",
     "transitions/templates reference",
     "pattern-only:transition pack",
     "pattern-only", "mostly paid - patterns only, never copy templates",
     "template preset transition reference",
     "template transition"),
    ("loveyoumotion", "LoveYouMotion templates", "transition",
     "transitions/templates",
     "pattern-only:transition pack",
     "pattern-only", "unverified - verify license before any use",
     "motion template transition", "motion template"),
    ("adobe_basics", "Adobe Basics (carousel listing)", "transition",
     "transitions/templates (identity unverified)",
     "pattern-only:transition pack",
     "pattern-only", "identity/license unverified - verify first",
     "transition template", "transition"),
    ("transitionhook", "TransitionHook hook/transition clips", "hook",
     "hook first 1-3s IDEA only, recreated originally",
     "held:direct clip reuse; recreate hook idea in julie code",
     "held", "commercial rights unclear - direct reuse HELD",
     "hook clip scroll stopper", "hook clip"),
    ("pixabay", "Pixabay stock video/image/music/SFX", "background",
     "B-roll, backgrounds, music bed, SFX",
     "pattern:stock sourcing pipeline (GAP)",
     "pattern-only", "free commercial no attribution, no standalone resale/trademark use",
     "stock b-roll background music sfx",
     "background video b-roll stock"),
    ("coverr", "Coverr cinematic stock", "background",
     "motion backgrounds behind titles",
     "pattern:stock sourcing pipeline (GAP)",
     "pattern-only", "free commercial no attribution, no raw redistribution",
     "cinematic background motion background",
     "cinematic background"),
    ("dareful", "Dareful 4K landscape stock", "background",
     "nature/place backgrounds, documentary B-roll",
     "pattern:stock sourcing + credit tracker (GAP)",
     "pattern-only", "CC BY 4.0 attribution required",
     "nature landscape documentary b-roll",
     "nature place background"),
    ("motion_places", "Motion Places travel stock", "background",
     "location B-roll (Goa/map stories)",
     "pattern:stock sourcing + credit tracker (GAP)",
     "pattern-only", "CC BY attribution; pro license paid",
     "travel location place b-roll goa",
     "place travel background goa"),
    ("vidsplay", "Vidsplay stock clips", "background",
     "everyday B-roll/backgrounds",
     "pattern:stock sourcing + credit tracker (GAP)",
     "pattern-only", "free commercial, visible credit link required",
     "stock b-roll background", "b-roll background"),
    ("videezy", "Videezy stock/overlays", "background",
     "backgrounds, overlays, green-screen",
     "pattern:stock sourcing + credit tracker (GAP)",
     "pattern-only", "free attribution + account/credits",
     "overlay green screen background", "overlay background"),
    ("free_stock_footage_archive", "Free Stock Footage Archive", "background",
     "long backgrounds, glitch overlays",
     "pattern:stock sourcing + credit tracker (GAP)",
     "pattern-only", "CC BY 4.0 attribution",
     "glitch loop background", "glitch background"),
    ("uppbeat", "Uppbeat music/SFX", "sfx",
     "music bed, transition SFX",
     "editing_moves.sfx_plan (audio library GAP)",
     "pattern-only", "free ~3 downloads/mo + credit required",
     "music bed background music sfx",
     "music pettu background music"),
    ("zapsplat", "ZapSplat SFX/music", "sfx",
     "pops/whooshes/impacts on beats",
     "editing_moves.sfx_plan (audio library GAP)",
     "pattern-only", "free MP3 attribution, rate limited",
     "whoosh pop impact sfx sound effect",
     "sound effect whoosh pop"),
    ("freesound", "Freesound community sounds", "sfx",
     "specific SFX/ambience",
     "editing_moves.sfx_plan (per-file license check GAP)",
     "pattern-only", "per-file CC - avoid CC BY-NC for monetized",
     "ambience specific sound sfx", "sound ambience"),
    ("sheetsound", "SheetSound SFX", "sfx", "SFX",
     "pattern-only:sfx library",
     "pattern-only", "unverified - verify license first",
     "sfx sound", "sound effect"),
    ("actionvfx", "ActionVFX VFX elements", "vfx",
     "fire/smoke/explosion impact overlays, documentary/action beats",
     "pattern:alpha VFX overlay engine/library (GAP)",
     "pattern-only", "650+ free w/ account, royalty-free commercial, no resale/AI training",
     "fire smoke explosion vfx overlay impact",
     "fire explosion effect"),
    ("footagecrate", "FootageCrate VFX/transitions", "vfx",
     "overlays/transitions",
     "pattern:VFX library (GAP)",
     "pattern-only", "free tier daily caps; paid full",
     "vfx overlay transition", "vfx overlay"),
    ("iconify", "Iconify icons API", "icons",
     "feature-list/UI icons in explainers",
     "pattern:icon sourcing (GAP)",
     "pattern-only", "free, license per icon set - check each",
     "icon icons feature list", "icons pettu"),
    ("svg_repo", "SVG Repo icons/vectors", "icons",
     "icons/doodles",
     "pattern:icon sourcing (GAP)",
     "pattern-only", "per-file license, check each",
     "svg icon doodle", "icon doodle"),
    ("iconsax", "Iconsax icon set", "icons", "UI/feature icons",
     "pattern:icon sourcing (GAP)",
     "pattern-only", "free ~6-7k commercial no attribution; animated Pro",
     "ui icon feature icon", "icons"),
    ("icons8", "Icons8 icons/animated/illustrations", "icons",
     "icons/animated icons",
     "pattern:icon sourcing + credit tracker (GAP)",
     "pattern-only", "free with link back; paid removes",
     "animated icon illustration", "animated icons"),
    ("lordicon", "Lordicon animated icons", "icons",
     "animated check/arrow/heart/feature icons, CTA beat",
     "pattern:Lottie render to transparent video (GAP)",
     "pattern-only", "9700+ free attribution required; Pro paid",
     "animated check arrow heart icon cta",
     "animated icon check arrow"),
    ("lottiefiles", "LottieFiles animations", "icons",
     "animated icons/elements",
     "pattern:Lottie render (GAP)",
     "pattern-only", "Lottie Simple License commercial, credit encouraged",
     "lottie animated icon element", "lottie animation icon"),
    ("lottieflow", "Lottieflow Lottie icons", "icons",
     "animated icons",
     "pattern:Lottie render (GAP)",
     "pattern-only", "license unverified - verify first",
     "lottie icon", "lottie icon"),
    ("flaticon", "Flaticon icons/stickers", "icons",
     "icons/stickers",
     "pattern:icon sourcing + credit tracker (GAP)",
     "pattern-only", "free PNG only + attribution",
     "sticker icon", "sticker icon"),
    ("iconscout", "Iconscout icons/3D/Lottie", "icons",
     "icons/3D/Lottie assets",
     "pattern:asset sourcing (GAP)",
     "pattern-only", "free subset, check per asset",
     "3d icon lottie asset", "3d icon"),
    ("undraw", "unDraw illustrations", "illustration",
     "explainer scene props/illustrations beside headline",
     "pattern:illustration sourcing (GAP)",
     "pattern-only", "free commercial no attribution; no packs/competing/AI-training",
     "illustration explainer scene drawing",
     "illustration drawing scene"),
    ("manypixels", "ManyPixels illustrations", "illustration",
     "explainer illustrations",
     "pattern:illustration sourcing (GAP)",
     "pattern-only", "free commercial no attribution; no packs",
     "illustration explainer", "illustration"),
    ("storyset", "Storyset illustrations", "illustration",
     "animated explainer scenes",
     "pattern:illustration sourcing + credit tracker (GAP)",
     "pattern-only", "free with attribution; paid removes",
     "animated illustration scene", "animated illustration"),
    ("google_fonts", "Google Fonts", "fonts",
     "headline/caption/thumbnail fonts, font pairings",
     "julie:fonts in builds (curated pairing presets GAP)",
     "julie", "free commercial mostly OFL, no attribution - clean source",
     "font headline caption thumbnail typeface",
     "font letters headline"),
    ("fontshare", "Fontshare fonts/pairings", "fonts",
     "display/headline fonts, pairings",
     "pattern:font pairing presets (GAP)",
     "pattern-only", "free commercial, no font-file redistribution - clean source",
     "display font pairing headline", "font pairing"),
    ("font_squirrel", "Font Squirrel commercial fonts", "fonts",
     "safe commercial display fonts",
     "pattern:font pairing presets (GAP)",
     "pattern-only", "free, check per-font license",
     "commercial font display", "font"),
    ("dafont", "DaFont decorative fonts", "fonts",
     "novelty/thumbnail type only after license check",
     "pattern:font pairing + license check mandatory (GAP)",
     "pattern-only", "per-font, many personal-only - check mandatory",
     "decorative novelty font thumbnail", "style font"),
    ("fontpair", "Fontpair pairings", "fonts",
     "headline+body pairing choice",
     "pattern:font pairing presets (GAP)",
     "pattern-only", "free reference, terms unverified",
     "font pairing headline body", "font pairing"),
    ("typewolf", "Typewolf typography inspiration", "fonts",
     "type direction for titles",
     "pattern:font pairing presets (GAP)",
     "pattern-only", "free reference, terms unverified",
     "typography title type direction", "title font style"),
    ("magnific_freepik", "Magnific AI (=Freepik) upscale/stock", "enhance",
     "thumbnail/scene image enhance, mockups",
     "pattern:image upscale step (GAP)",
     "pattern-only", "no real free upscale; free stock attribution + limits",
     "upscale enhance image thumbnail quality",
     "image quality penchu upscale"),
    ("clipdrop", "Clipdrop upscale/bg tools", "enhance",
     "quick image upscale, background remove",
     "pattern:upscale/bg-remove step (GAP)",
     "pattern-only", "free 2x upscale 20/day",
     "upscale background remove bg remove",
     "background teesey upscale"),
    ("upscale_media", "Upscale.media", "enhance",
     "occasional image upscale",
     "pattern:upscale step (GAP)",
     "pattern-only", "~1/day guest, 3/mo account, no watermark",
     "upscale image", "image upscale"),
    ("lets_enhance", "Let's Enhance", "enhance",
     "print/thumbnail upscale",
     "pattern:upscale step (GAP)",
     "pattern-only", "10 signup credits watermarked 8MP cap",
     "enhance upscale thumbnail", "thumbnail quality"),
    ("remini", "Remini photo enhance", "enhance",
     "portrait restore (face-change caution)",
     "pattern:enhance step (GAP)",
     "pattern-only", "free few/day ads+watermark; face-change caution",
     "portrait restore enhance face photo",
     "photo clear chey face"),
    ("mockup_world", "Mockup World PSD mockups", "mockup",
     "device/product showcase",
     "motion-sites:device hero pattern (mockup pipeline GAP)",
     "pattern-only", "per-creator license varies",
     "mockup device product showcase phone",
     "phone mockup product chupinchu"),
    ("ls_graphics", "LS Graphics mockups", "mockup",
     "product/app showcase",
     "pattern:mockup pipeline (GAP)",
     "pattern-only", "300+ free commercial; no resale/redistribute source",
     "app mockup device showcase", "app mockup"),
    ("pixelbuddha", "Pixelbuddha mockups/UI", "mockup",
     "mockups (check license)",
     "pattern:mockup pipeline (GAP)",
     "pattern-only", "free often personal/per-item - check license",
     "mockup ui kit", "mockup"),
    ("graphicburger", "GraphicBurger mockups", "mockup",
     "logo/print mockup scenes",
     "pattern:mockup pipeline (GAP)",
     "pattern-only", "free personal+commercial no attribution; no resale",
     "logo mockup print scene", "logo mockup"),
    ("omnitools", "OmniTools browser utilities", "utility",
     "trim/compress/convert/resize between edit steps",
     "julie:ffmpeg pipeline (one-click utility surface GAP)",
     "julie", "free MIT open-source, self-hostable",
     "trim compress convert resize pdf",
     "trim compress convert chey"),
    ("toolfk", "ToolFK AI/utility tools", "utility",
     "bg-remove/upscale/QR/PDF quick jobs (clothes remover HELD)",
     "julie:ffmpeg/AI routes partial",
     "pattern-only", "limits/license/privacy unverified; AI Clothes Remover HELD",
     "bg remove qr pdf convert utility",
     "qr pdf background teesey"),
    ("ai_free_forever", "AI Free Forever aggregator", "discovery",
     "fallback image/voice/sticker generation when no key handy",
     "julie:own keys/models route preferred",
     "pattern-only", "$0 ad-funded, rate limits, short retention - fallback only",
     "free ai image voice sticker generate",
     "free ga image voice"),
    ("ai4chat", "AI4Chat tools suite", "discovery",
     "fallback generation",
     "julie:own keys/models route preferred",
     "pattern-only", "free 20 chat + 1 image one-time; paid Unlimited",
     "ai chat image generate", "ai image"),
    ("ai_toolbox", "AI ToolBox directory", "discovery",
     "pre-production: find a tool for a missing step",
     "pattern:tool-discovery registry (this module is the seed)",
     "pattern-only", "free browse, affiliate-funded; listed tools own pricing",
     "find tool ai tools directory missing step",
     "tool kavali edi vadali"),
    ("openalternative", "OpenAlternative directory", "discovery",
     "find free/open replacement before paying for any tool",
     "pattern:alternatives-check step (GAP)",
     "pattern-only", "free browse; listed projects own licenses",
     "open source alternative free replacement paid tool",
     "free alternative open source"),
    ("gemini_watermark_remover", "Gemini Watermark Remover", "utility",
     "NEVER - watermark removal",
     "held:never use/build/recommend",
     "held", "HELD risky: stripping attribution/watermarks",
     "watermark remove remover", "watermark teesey"),
]

# Secondary moments: one site serves several beats (Swishy hook +
# counter/data + transitions; MOVO showcase + hook...).
_EXTRA_MOMENTS = {
    "swishy": ["data", "transition", "typography"],
    "movo": ["hook"], "jitter": ["typography", "icons"],
    "videocaptions_ai": ["typography"],
    "mixkit": ["background", "sfx"], "pixabay": ["sfx", "assets"],
    "coverr": ["assets"], "google_fonts": ["typography"],
    "fontshare": ["typography"],
    "lottiefiles": ["vfx"], "clipdrop": ["utility"],
    "omnitools": ["enhance"], "undraw": ["icons"],
    "manypixels": ["icons"], "icons8": ["illustration"],
    "actionvfx": ["transition"], "footagecrate": ["transition"],
}
# Preferred first pick per moment (clean + strongest pattern).
_PREF = {"hook": "swishy", "captions": "videocaptions_ai",
         "data": "swishy", "showcase": "movo",
         "transition": "mixkit", "typography": "typographyedit",
         "background": "coverr", "sfx": "zapsplat",
         "icons": "lottiefiles", "fonts": "google_fonts",
         "illustration": "undraw", "vfx": "actionvfx",
         "mockup": "ls_graphics", "enhance": "clipdrop",
         "utility": "omnitools", "discovery": "ai_toolbox",
         "assets": "pixabay"}

FEATURES = {}
for _id, _label, _moment, _where, _engine, _status, _lic, _en, _te in _ROWS:
    FEATURES[_id] = {
        "label": _label, "moment": _moment, "where_use": _where,
        "engine": _engine, "status": _status, "license": _lic,
        "trigger_en": _en.split(), "trigger_te": _te.split(),
        "trigger": _en + " " + _te,
        "moments": [_moment] + _EXTRA_MOMENTS.get(_id, []),
        "qc": list(_QC.get(_moment, ["no-blank-black"])),
        "canvas": ["9:16", "16:9"],
    }

# Held forever, even when the user names them. pick_features never
# returns these; script_rules tells the planner NEVER.
NEVER = [
    "gemini_watermark_remover: watermark removal - never use/build/recommend",
    "ai_clothes_remover (ToolFK sub-feature): never use/build",
    "transitionhook clip files: direct reuse held (license unclear) - "
    "recreate hook ideas originally only",
    "copying paid templates/assets (Motion Array/Jitter/TypographyEdit "
    "Pro etc.): patterns only, original code/assets only",
]

# Clean-free-first asset sources (license tracker rule).
CLEAN_SOURCES = ["pixabay", "coverr", "mixkit", "google_fonts",
                 "fontshare", "undraw", "manypixels", "lottiefiles"]

_NEG = (r"(?:vaddu|vaddhu|cheyaku|cheyyaku|cheyoddu|aapu|aapeyi|"
        r"kaadhu|kadhu|no|not|never|without|lekunda)")
# Negation counts only when it targets kanika/features/effects or a
# plain/simple-only order - "music vaddu" must not kill captions.
_NEG_RX = re.compile(
    r"(?:kanika|features?|effects?|animations?|motion)\b[^.]{0,24}\b"
    + _NEG + r"\b|\b" + _NEG + r"\b[^.]{0,24}\b"
    r"(?:kanika|features?|effects?|animations?|motion)\b"
    r"|\b(?:simple|plain)\s+(?:ga\s+)?(?:chey|cheyyi|video|reel)\b"
    r"|\b(?:simple|plain|normal)\b[^.]{0,16}\b(?:matrame|only|chaalu|chalu)\b"
    r"|\bonly\s+(?:tab|hark|wtu|who taught us)\b"
    r"|\b(?:tab|hark)\s+(?:style\s+)?(?:matrame|only)\b", re.I)

_ONLY_RX = re.compile(r"\bonly\s+([a-z ]{3,30})|\b([a-z ]{3,30}?)\s+matrame\b",
                      re.I)
_MOMENT_WORDS = {
    "hook": "hook scroll stopper opening first",
    "captions": "caption captions subtitle subtitles",
    "data": "counter percentage percent number numbers data chart stats",
    "showcase": "showcase orbit carousel cards logo reveal product",
    "transition": "transition transitions",
    "icons": "icon icons animated icon",
    "typography": "kinetic typography words text type",
    "background": "background b-roll stock footage",
    "sfx": "sfx sound whoosh music",
    "vfx": "vfx overlay fire explosion",
    "fonts": "font fonts typography pairing",
    "mockup": "mockup device phone app showcase",
    "enhance": "upscale enhance quality",
    "illustration": "illustration drawing",
    "utility": "trim compress convert qr pdf",
    "discovery": "tool tools alternative",
}
_CORE = ["hook", "captions", "transition", "typography", "data"]


def should_enable(text):
    """Default ON (Julie chooses aesthetic herself, R47). Off only
    on an explicit negation of kanika/features/effects, a
    simple/plain-only order, or an only-Tab/Hark order."""
    t = str(text or "")
    if re.search(r"KANIKA_FEATURES:\s*off", t, re.I):
        return False
    return not _NEG_RX.search(t.lower())


def only_moments(text):
    """'only captions' / 'captions matrame' -> ['captions'].
    None when no only-X restriction naming a known moment."""
    m = _ONLY_RX.search(str(text or "").lower())
    if not m:
        return None
    phrase = (m.group(1) or m.group(2) or "")
    hits = [mo for mo, words in _MOMENT_WORDS.items()
            if any(w in phrase for w in words.split())]
    return hits or None


def _moments_for_brief(text):
    low = " " + re.sub(r"\s+", " ", str(text or "").lower()) + " "
    hits = []
    for mo, words in _MOMENT_WORDS.items():
        if any(re.search(r"\b" + re.escape(w) + r"\b", low)
               for w in words.split()):
            hits.append(mo)
    if re.search(r"\d+\s*(?:%|percent|crore|lakh|million|billion|"
                 r"hours?|days?|years?|rs|rupees)", low):
        if "data" not in hits:
            hits.append("data")
    if "kanika" in low:
        for mo in _CORE + ["showcase", "icons"]:
            if mo not in hits:
                hits.append(mo)
    return hits or list(_CORE)


def pick_features(brief_or_moment="", used=None, limit=6):
    """Pick feature ids for a moment, a moment list, or a brief.

    Like effects_lib.pick_fx: moment match first, no repeat of
    `used`, density cap `limit`. Held features are NEVER picked,
    even when named. Negated orders pick nothing. only-X orders
    pick only that moment. Clean-license sources rank first within
    a moment; julie-renderable before pattern-only."""
    if isinstance(brief_or_moment, (list, tuple)):
        moments = [m for m in brief_or_moment if m in _QC]
        text = ""
    elif str(brief_or_moment or "") in _QC:
        moments, text = [str(brief_or_moment)], ""
    else:
        text = str(brief_or_moment or "")
        if not should_enable(text):
            return []
        _only = only_moments(text)
        moments = _only or _moments_for_brief(text)
        low = text.lower()
        _negated = set()
        for mo, words in _MOMENT_WORDS.items():
            if any(re.search(r"\b" + re.escape(w) +
                             r"\b[^.]{0,16}\b" + _NEG + r"\b", low)
                   for w in words.split()):
                _negated.add(mo)
        moments = [m for m in moments if m not in _negated]
        if not moments and not _only:
            moments = [m for m in _CORE if m not in _negated]
    used_set = set(used or [])
    picked = []
    for mo in moments:
        cands = [fid for fid, f in FEATURES.items()
                 if mo in f["moments"] and f["status"] != "held"
                 and fid not in used_set and fid not in picked]
        cands.sort(key=lambda fid: (
            0 if fid == _PREF.get(mo) else 1,
            0 if FEATURES[fid]["status"] == "julie" else 1,
            0 if fid in CLEAN_SOURCES else 1, fid))
        if cands:
            picked.append(cands[0])
        if len(picked) >= limit:
            break
    return picked[:limit]


def script_rules(picked=None):
    """Planner brief lines: the where-use matrix, so the planner
    writes beats the features can use. Stamped by runner.py."""
    ids = picked if picked is not None else pick_features("")
    lines = [
        "\nKANIKA_FEATURES: on",
        "KANIKA FEATURE RULES (beat-level edit features inside any "
        "style; Julie picks per moment, user never picks):",
        "- HOOK (first 1-3s): match cut / kinetic hook words / "
        "scroll-stopper visual recreated originally; hook lands "
        "before any intro.",
        "- CAPTIONS: word-by-word animated captions on every "
        "VO/talking beat, punchline word emphasized, Telugu/"
        "Hinglish styling, caption-safe zone respected.",
        "- DATA moment (number/%/year): counter or percentage "
        "count-up landing exactly on the spoken value, digits on "
        "screen as spoken; chart only when comparing.",
        "- SHOWCASE moment (product/logo/cards): orbit/carousel/"
        "arc card motion, seamless loop, one hero at a time.",
        "- TRANSITIONS: transition pack on beat cuts (whoosh/"
        "match/zoom), never the same transition back-to-back, "
        "SFX on the cut, music ducked under voice.",
        "- ICONS/ILLUSTRATIONS: animated icon pop beside the "
        "feature/CTA beat; illustration beside headline, never "
        "over captions.",
        "- TYPOGRAPHY: license-clean font pairing (display "
        "headline + readable caption font, Google Fonts/Fontshare "
        "first); huge display type for hook/stat beats.",
        "- ASSETS: clean sources only first (Pixabay/Coverr/"
        "Mixkit/unDraw/ManyPixels/LottieFiles/Google Fonts/"
        "Fontshare); every other asset needs its license + "
        "attribution recorded in the license tracker before use; "
        "unverified-license items are patterns only.",
        "- BACKGROUND/VFX: motion background behind title beats, "
        "alpha VFX overlay only on impact beats, text contrast "
        "always checked.",
        "- MOCKUP/ENHANCE: device mockup for app/product beats; "
        "upscale/enhance stills before use, never distort faces.",
        "- NEVER: watermark removal, AI clothes remover, direct "
        "reuse of TransitionHook clips, copying paid templates/"
        "assets. Patterns only, original code/assets only.",
    ]
    if ids:
        lines.append("KANIKA_PICKED: " + ",".join(ids))
    return "\n".join(lines) + "\n"
