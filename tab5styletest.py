"""tab5styletest.py — rig for Tab's 5 new footage-free styles
(2026-12-07, Tab's Dec 6 reply).

Each new style must: exist as a creative_brain profile
(code-drawn only) with a render branch that produces a
non-blank 1080x1920 frame with the caption band reserved and
the footer below it; route by keyword in pick_style; build a
Tab plan whose Tab gates pass; fail TAB-STYLE on a broken
plan; and be reachable through tool_select + the registered
tab_style_plan tool. Old styles must keep working.
"""
import copy
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import creative_brain
import hark_gates
import tab_styles
import tool_routing
import tools_registry

PASS = 0
FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ok {name}")
    else:
        FAIL += 1
        print(f"  FAIL {name} {extra}")


def fails(plan):
    return {c["rule"] for c in hark_gates.tab_checks(plan)
            if c["status"] == "FAIL"}


NEW = ("detective_board", "map_zoom", "line_draw_sketch",
       "split_screen_vs", "search_headline")
OLD_FREE = ("motion_explainer", "kinetic_type", "paper_evidence")
MODES = {"detective_board": "board", "map_zoom": "map",
         "line_draw_sketch": "sketch", "split_screen_vs": "vs",
         "search_headline": "search"}
SENTS = [
    "Why does loneliness hurt like physical pain?",
    "In one study, 12,000 adults reported daily loneliness.",
    "Lonely people face 26 percent higher risk of early death.",
    "Your brain reads rejection as a real injury signal.",
    "Small daily contact makes recovery stronger and better.",
    "One honest conversation can restart the healing today.",
]
VS_SENTS = SENTS[:3] + [
    "Being alone is not about being unseen, it is about "
    "feeling unheard.",
] + SENTS[4:]
LOUD = {"integrated_lufs": -14.1, "true_peak_dbtp": -2.0}

# --- Profiles exist, code-drawn only, fully specified ---
for style in NEW:
    prof = creative_brain.STYLE_PROFILES.get(style)
    check(f"profile {style} exists", prof is not None)
    if prof:
        check(f"{style} is footage-free",
              prof.get("needs_footage") is False)
        check(f"{style} has desc/palette/pacing/caption/kinds",
              bool(prof.get("desc"))
              and isinstance(prof.get("bg_color"), tuple)
              and isinstance(prof.get("text_color"), tuple)
              and isinstance(prof.get("accent"), tuple)
              and prof.get("cut_range_s")
              and prof.get("caption")
              and len(prof.get("graphic_kinds") or []) >= 2,
              str({k: prof.get(k) for k in
                   ("desc", "caption", "graphic_kinds")}))
for style in OLD_FREE + ("documentary", "cinematic_dark",
                         "hybrid_reel"):
    check(f"old profile {style} intact",
          style in creative_brain.STYLE_PROFILES)

# --- pick_style keyword routing (footage-free only) ---
check("pick_style detective keywords",
      creative_brain.pick_style(
          "case file", "the detective board shows the evidence",
          has_footage=False) == "detective_board")
check("pick_style map keywords",
      creative_brain.pick_style(
          "journey", "the map zoom route with location pins",
          has_footage=False) == "map_zoom")
check("pick_style sketch keywords",
      creative_brain.pick_style(
          "how it works", "hand-drawn sketch lines animate in",
          has_footage=False) == "line_draw_sketch")
check("pick_style vs keywords",
      creative_brain.pick_style(
          "alone vs unseen",
          "split-screen comparison of two sides",
          has_footage=False) == "split_screen_vs")
check("pick_style search keywords",
      creative_brain.pick_style(
          "loneliness", "search bar with scrolling headlines",
          has_footage=False) == "search_headline")
check("pick_style explicit name wins with footage",
      creative_brain.pick_style("x", "y", has_footage=True,
                                requested="map_zoom") == "map_zoom")
check("pick_style detective keywords stay footage-led "
      "when footage exists",
      creative_brain.pick_style(
          "case file", "the detective board shows the evidence",
          has_footage=True) != "detective_board")
check("pick_style paper_evidence intact",
      creative_brain.pick_style(
          "study", "a 2024 study of loneliness",
          has_footage=False) == "paper_evidence")
check("pick_style motion_explainer intact",
      creative_brain.pick_style(
          "data", "26 percent of people, data shows",
          has_footage=False) == "motion_explainer")

# --- Frames render: 1080x1920, non-blank, caption band
# reserved, footer below the caption band ---
import numpy as np

FRAMES = {
    "detective_board": ("WHY LONELINESS HURTS", "CASE FILE",
                        SENTS[2], "26%", ["risk", "death"]),
    "map_zoom": ("THE LONG ROAD HOME", "ROUTE MAP",
                 SENTS[1], "12,000", ["12,000"]),
    "line_draw_sketch": ("HOW LONELINESS WORKS", "SKETCH NOTES",
                         SENTS[3], "", ["rejection", "injury"]),
    "split_screen_vs": ("ALONE VS UNSEEN", "COMPARE",
                        "Being alone is not the same as feeling "
                        "unseen, and one honest conversation "
                        "changes everything.", "1 IN 4",
                        ["alone", "unseen"]),
    "search_headline": ("WHAT IS LONELINESS", "TOP RESULT",
                        "Loneliness hurts like physical pain, and "
                        "small daily contact makes recovery "
                        "stronger and better.", "26%", ["pain"]),
}
_tmp = tempfile.mkdtemp(prefix="tab5frames")
for style, (title, pill, main, stat, hl) in FRAMES.items():
    im = creative_brain.render_footage_free_frame(
        1080, 1920, style, title, pill, main, stat_text=stat,
        highlight_words=hl, p=0.85)
    im.save(os.path.join(_tmp, f"{style}.png"))
    arr = np.asarray(im, dtype=float)
    check(f"frame {style} is 1080x1920 RGB",
          im.size == (1080, 1920) and im.mode == "RGB",
          str(im.size) + " " + im.mode)
    check(f"frame {style} non-blank",
          arr.std() > 8.0, f"std={arr.std():.1f}")
    band = arr[int(1920 * 0.83):int(1920 * 0.88)]
    content = arr[int(1920 * 0.20):int(1920 * 0.79)]
    check(f"frame {style} caption band reserved",
          band.std() < content.std(),
          f"band std={band.std():.1f} content std="
          f"{content.std():.1f}")
    bg = np.array(creative_brain.STYLE_PROFILES[style]["bg_color"],
                  dtype=float)
    foot = np.abs(arr[1720:1780] - bg).max(axis=2)
    check(f"frame {style} footer below captions",
          int((foot > 40).sum()) > 50,
          f"footer pixels={(foot > 40).sum()}")
for style in OLD_FREE:
    im = creative_brain.render_footage_free_frame(
        1080, 1920, style, "TITLE", "PILL", "Some body text here.",
        stat_text="26%", highlight_words=["body"], p=0.85)
    check(f"old frame {style} still renders",
          im.size == (1080, 1920)
          and np.asarray(im, dtype=float).std() > 8.0)
im = creative_brain.render_footage_free_frame(
    1080, 1920, "not_a_style", "TITLE", "PILL",
    "Some body text here.")
check("unknown style falls back without crashing",
      im.size == (1080, 1920))

# --- Tab plans: clean plans pass in every new style ---
def good_plan(style):
    sents = VS_SENTS if style == "split_screen_vs" else SENTS
    plan = tab_styles.build_tab_plan(
        style, ["WHY LONELINESS", "HURTS LIKE PAIN"],
        sents, 18.0,
        sources=["SOURCE: STUDY"] * len(sents))
    plan["loudness"] = LOUD
    return plan

for style in NEW:
    check(f"normalize_style {style}",
          tab_styles.normalize_style(style) == style)
    plan = good_plan(style)
    check(f"plan {style} mode={MODES[style]} bg=code",
          plan.get("style") == style
          and all(s.get("scene_mode") == MODES[style]
                  for s in plan["scenes"])
          and plan.get("bg_type") == "code",
          f"modes={[s.get('scene_mode') for s in plan['scenes']]} "
          f"bg={plan.get('bg_type')}")
    f = fails(plan)
    check(f"clean {style} plan passes Tab gates", not f, str(f))

# --- Broken plans fail TAB-STYLE ---
p = copy.deepcopy(good_plan("detective_board"))
p["bg_type"] = "footage"
check("detective board with footage bg fails TAB-STYLE",
      "TAB-STYLE" in fails(p))

p = copy.deepcopy(good_plan("map_zoom"))
p["scenes"][0]["scene_mode"] = "board"
check("map zoom with wrong scene mode fails TAB-STYLE",
      "TAB-STYLE" in fails(p))

p = copy.deepcopy(good_plan("split_screen_vs"))
for s in p["scenes"]:
    if s.get("graphic") == "compare":
        s["graphic"] = "statement"
check("split-screen vs with no compare beat fails TAB-STYLE",
      "TAB-STYLE" in fails(p))

p = tab_styles.build_tab_plan(
    "line_draw_sketch", ["WHY LONELINESS", "HURTS LIKE PAIN"],
    SENTS, 18.0, sources=["SOURCE: STUDY"] * len(SENTS),
    bg_clips=["a.mp4"])
p["loudness"] = LOUD
check("line-draw sketch with bg clips fails TAB-STYLE",
      "TAB-STYLE" in fails(p))

# Tab bans still hold on the new styles
p = copy.deepcopy(good_plan("detective_board"))
p["scenes"][0]["graphic"] = "ludo"
check("ludo visual fails TAB-OFFTOPIC on new style",
      "TAB-OFFTOPIC" in fails(p))

p = copy.deepcopy(good_plan("map_zoom"))
p["scenes"][1]["overlay"] = "12 ADULTS"
p["scenes"][1]["data"] = {"value": 12}
check("split comma number fails TAB-NUMBER on new style",
      "TAB-NUMBER" in fails(p))

# --- Routing offers tab_style_plan for the new styles ---
for task in ("make a detective board style video",
             "map zoom style film about the journey",
             "line-draw sketch explainer video",
             "split-screen vs comparison video",
             "search bar headline scroll video"):
    sel = tool_routing.select_tools(task)
    check(f"routing offers tab_style_plan for {task[:28]!r}",
          "tab_style_plan" in (sel.get("tools") or []),
          str(sel.get("caps")))

# --- Registry wiring: tab_style_plan registered + callable ---
reg = tools_registry.default_registry()
tools_registry.register_tab_tools(reg, "/tmp")
check("registry holds tab_style_plan",
      "tab_style_plan" in reg.names())
entry = reg.get("tab_style_plan")
check("tab_style_plan desc names the new styles",
      entry is not None
      and "detective_board" in entry["desc"]
      and "search_headline" in entry["desc"],
      (entry or {}).get("desc", "")[:120])
ok, res = entry["handler"]({
    "style": "detective_board",
    "title_lines": ["WHY LONELINESS", "HURTS LIKE PAIN"],
    "sentences": SENTS, "duration_s": 18.0,
    "sources": ["SOURCE: STUDY"] * len(SENTS)})
check("tab_style_plan handler builds detective plan",
      ok and res.get("plan", {}).get("style") == "detective_board",
      str(res)[:160])

print(f"\ntab5styletest: {PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
