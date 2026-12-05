"""Rig: style_guide catalog/matrix/beat-sheet/QC (2026-12-05)."""
import copy
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import style_guide as sg
import hark_produce as hp

PASS = FAIL = 0


def chk(name, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("PASS", name)
    else:
        FAIL += 1
        print("FAIL", name, detail)


def rules(fails):
    return [f["rule"] for f in fails]


# --- catalog completeness -----------------------------------
codes = [chr(c) for c in range(ord("A"), ord("X") + 1)]
chk("catalog has 24 codes A-X",
    sorted(sg.STYLE_CATALOG) == codes,
    sorted(sg.STYLE_CATALOG))
chk("catalog entries complete", all(
    sg.STYLE_CATALOG[c]["name"]
    and sg.STYLE_CATALOG[c]["idea_types"]
    and sg.STYLE_CATALOG[c]["motion_verbs"]
    and sg.STYLE_CATALOG[c]["build_notes"]
    for c in codes))
chk("motion verbs from section 3 vocabulary", all(
    set(sg.STYLE_CATALOG[c]["motion_verbs"])
    <= set(sg.MOTION_VERBS) for c in codes))
glass = sg.HOUSE_CARDS["glass_card"]
chk("glass card spec", glass["width"] == 668
    and glass["height"] == 427
    and glass["safe_margin_px"] == 48
    and glass["blur_sigma"] == 12
    and glass["corner_radius_px"] == 20
    and glass["drop_shadow"] is False, glass)
chk("title card spec",
    sg.HOUSE_CARDS["title_card"]["frame"]["outer"]
    == ((330, 214), (1592, 866))
    and sg.HOUSE_CARDS["title_card"]["channel_name"]["text"]
    == "WHO TAUGHT US")
chk("chapter card spec",
    sg.HOUSE_CARDS["chapter_card"]["label"]["size_px"] == 31
    and sg.HOUSE_CARDS["chapter_card"]["hold_s"] == 2.0)
chk("stickman spec",
    sg.STICKMAN["construction"]["head_diameter_px"] == (22, 26)
    and sg.STICKMAN["colours"]["#F2B60E"]
    and len(sg.STICKMAN["poses"]) == 12
    and sg.STICKMAN["motion"]["keyframes_per_line_min"] == 3)

# --- section 9 matrix picks ---------------------------------
MATRIX = [
    ("The girl walks to school and helps her mother cook "
     "dinner every morning.", None, "A"),
    ("She feels alone and sad.", None, "X"),
    ("The little girl asks her mother what happened today.",
     None, "L"),
    ("The process has three steps to finish.", None, "F"),
    ("Each stage leads to the next stage of learning.",
     None, "D"),
    ("Twenty years later, the little girl grew up.", None,
     "G"),
    ("Same house, but her brother gets a different lesson.",
     None, "T"),
    ("Both share the same need in common.", None, "H"),
    ("It is a trade-off between cost and quality.", None,
     "I"),
    ("Trust sits on top of layers of small promises.", None,
     "J"),
    ("The real cause stays hidden below the surface.", None,
     "K"),
    ("There are many reasons why people stay silent.", None,
     "E"),
    ("Inside the brain, the system sends a danger signal.",
     None, "N"),
    ("The habit repeats again and again every day.", None,
     "O"),
    ("Twenty six percent of adults felt lonely last year.",
     None, "P"),
    ("A 2023 study found that loneliness raises risk.", None,
     "V"),
    ("Half of the fraction equals one quarter of the whole.",
     None, "Q"),
    ("Why does loneliness hurt like real pain?", None, "X"),
    ("Her journey to the city changed her life.", None, "U"),
    ("In short, three key points matter here.", None, "B"),
    ("Chapter one begins now.", None, "W"),
    ("Any opening line.", "opening", "W"),
    ("Any closing line.", "recap", "B"),
    ("Any final line.", "open_question", "X"),
]
for sent, phase, want in MATRIX:
    got = sg.select_style(sent, phase)
    chk(f"matrix {want}: {sent[:32]}", got == want, got)

# --- beat sheet shape + anticipation math -------------------
SENTS = ["Picture this lonely room at night.",
         "Why does silence hurt so much?",
         "At home the kitchen feels empty.",
         "First the brain sends a danger signal.",
         "Many think it is weakness, not pain.",
         "A study found higher risk in lonely adults.",
         "In short, connection heals slowly.",
         "Who will you call today?"]
WORDS = []
t = 0.0
for s in SENTS:
    for w in s.split():
        WORDS.append({"w": w, "s": round(t, 2),
                      "e": round(t + 0.3, 2)})
        t += 0.32
    t += 0.25
sheet = sg.build_beat_sheet(
    SENTS, WORDS, sources=["Study A 2020"] * len(SENTS),
    arc_phases=sg.ARC_PHASES,
    footage=["pexels:123 (room)"] * len(SENTS))
chk("sheet one entry per sentence", len(sheet) == len(SENTS))
chk("sheet shape", all(
    set(("line", "start", "end", "voice", "keywords",
         "style", "beats", "caption_keyword"))
    <= set(e) for e in sheet))
chk("sheet lines numbered", [e["line"] for e in sheet]
    == list(range(1, len(SENTS) + 1)))
chk("sheet styles valid", all(
    e["style"] in sg.STYLE_CATALOG for e in sheet))
chk("keywords carry times", all(
    e["keywords"] and "t" in e["keywords"][0]
    for e in sheet))
ant_ok = True
for e in sheet:
    for k in e["keywords"]:
        linked = [b for b in e["beats"]
                  if b.get("keyword") == k["word"]]
        if not linked or abs(linked[0]["peak_t"] - k["t"]) > 1e-9 \
                or abs(linked[0]["t"]
                       - max(0.0, k["t"] - 0.2)) > 1e-9:
            ant_ok = False
chk("anticipation 0.2s before keyword", ant_ok)
points = sorted(b["t"] for e in sheet for b in e["beats"])
gaps = [points[i + 1] - points[i]
        for i in range(len(points) - 1)]
chk("no frozen gap in built sheet", max(gaps) <= 4.0,
    max(gaps))

long_words = [{"w": f"w{i}", "s": i * 0.4, "e": i * 0.4 + 0.35}
              for i in range(20)]
long_sheet = sg.build_beat_sheet(
    [" ".join(f"w{i}" for i in range(20)) + "."], long_words)
lp = sorted(b["t"] for b in long_sheet[0]["beats"])
chk("long line gets build beats",
    len(lp) >= 3 and max(lp[i + 1] - lp[i]
                         for i in range(len(lp) - 1)) <= 4.0,
    lp)

# --- QC gates: clean sheet passes ---------------------------
clean_meta = {"language": "en", "speech_speed": 1.05,
              "footage_provider": "pexels",
              "arc": list(sg.ARC_PHASES)}
clean_fails = sg.qc_checklist(sheet, clean_meta)
chk("clean sheet passes QC", clean_fails == [], clean_fails)

# --- QC gates: seeded failures ------------------------------
frozen = copy.deepcopy(sheet)
frozen[0]["beats"] = [{"t": frozen[0]["start"],
                       "do": "card enters",
                       "keyword": frozen[0]["caption_keyword"],
                       "peak_t": frozen[0]["keywords"][0]["t"]}]
for e in frozen[1:]:
    e["beats"] = [{"t": e["start"] + 20.0, "do": "late beat",
                   "keyword": e["caption_keyword"],
                   "peak_t": e["keywords"][0]["t"]}]
    e["end"] = e["start"] + 21.0
chk("QC catches frozen gap",
    "STYLEGUIDE-FROZEN-GAP"
    in rules(sg.qc_checklist(frozen, clean_meta)),
    rules(sg.qc_checklist(frozen, clean_meta)))

bad_footage = copy.deepcopy(sheet)
bad_footage[0]["footage"] = "pixabay:999 (room)"
chk("QC catches non-Pexels footage",
    "STYLEGUIDE-FOOTAGE-PROVIDER"
    in rules(sg.qc_checklist(bad_footage, clean_meta)))
chk("QC catches non-Pexels provider meta",
    "STYLEGUIDE-FOOTAGE-PROVIDER" in rules(sg.qc_checklist(
        sheet, {"footage_provider": "pixabay"})))

unsourced = copy.deepcopy(sheet)
unsourced[5]["source"] = ""
chk("QC catches unsourced evidence",
    "STYLEGUIDE-EVIDENCE-SOURCE"
    in rules(sg.qc_checklist(unsourced, clean_meta)),
    rules(sg.qc_checklist(unsourced, clean_meta)))

late = copy.deepcopy(sheet)
kw0 = late[0]["keywords"][0]
for b in late[0]["beats"]:
    if b.get("keyword") == kw0["word"]:
        b["peak_t"] = kw0["t"] + 0.5
        b["t"] = kw0["t"] + 0.3
chk("QC catches keyword 0.5s late",
    "STYLEGUIDE-KEYWORD-SYNC"
    in rules(sg.qc_checklist(late, clean_meta)),
    rules(sg.qc_checklist(late, clean_meta)))

nobeat = copy.deepcopy(sheet)
nobeat[1]["beats"] = []
chk("QC catches missing visual beat",
    "STYLEGUIDE-VISUAL-BEAT"
    in rules(sg.qc_checklist(nobeat, clean_meta)))
chk("QC catches wrong speech speed",
    "STYLEGUIDE-SPEECH-SPEED" in rules(sg.qc_checklist(
        sheet, {"language": "te", "speech_speed": 1.05})))
chk("QC catches incomplete arc",
    "STYLEGUIDE-ARC-COMPLETE" in rules(sg.qc_checklist(
        sheet, {"arc": ["hook", "evidence"]})))

# --- hark_produce wiring ------------------------------------
bp = hp.beat_plan(SENTS, WORDS,
                  sources=["Study A 2020"] * len(SENTS))
chk("beat_plan attaches styles", all(
    b.get("style") in sg.STYLE_CATALOG for b in bp["beats"]))
chk("beat_plan anticipation math", all(
    abs(b["anticipation_t"]
        - max(0.0, b["keyword_t"] - 0.2)) < 1e-9
    for b in bp["beats"]))
chk("beat_plan carries beat sheet",
    len(bp.get("beat_sheet") or []) == len(SENTS))
plan = {"beats": bp["beats"], "duration_s": bp["duration_s"],
        "beat_sheet": bp["beat_sheet"],
        "title_lines": ["TEST"]}
gp = hp._gate_plan(plan, WORDS, None, [])
chk("gate plan QC clean on sourced sheet",
    gp["style_guide_fails"] == [], gp["style_guide_fails"])
bad_plan = dict(plan, footage_provider="pixabay")
gp_bad = hp._gate_plan(bad_plan, WORDS, None, [])
chk("gate plan surfaces QC failure",
    "STYLEGUIDE-FOOTAGE-PROVIDER" in gp_bad["style_guide_fails"]
    and any(c["status"] == "FAIL"
            for c in gp_bad["style_guide_checks"]),
    gp_bad["style_guide_fails"])

print(f"\nstyleguidetest: {PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
