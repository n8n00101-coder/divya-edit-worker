"""briefpollutiontest.py — probe-greeting brief pollution (2026-12-20).

Reproduces the cache-server film block: a probe greeting in chat
history ("Hi Julie, ok na? Okka chinna reply ivvu.") rode into the
film brief, and the taste/topic-lock gate judged on-topic AI-updates
scenes against the greeting (scenes on-topic 2/9, delivery blocked).

Law: brief = actual order text + staged file info only; the gate
judges scenes against the actual order topic (AI updates reel /
code run), never greeting/non-order chat; truly off-topic scenes
still block. Offline, no network.
Run: python3 briefpollutiontest.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

FAIL = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name
          + (f" — {detail}" if detail else ""))
    if not ok:
        FAIL.append(name)


PROBE = "Hi Julie, ok na? Okka chinna reply ivvu."
ORDER = ("Ee zip lo naa code undhi: render.py, vo_gen.py, script.md, "
         "engines folder, fonts. Ee code ni as-it-is run chesi, Alia "
         "voice tho (vo_gen.py lo undhi), same video output ivvu. "
         "1080x1920 AI updates reel, English female voiceover. Nuvve "
         "setup chesi run chesi render chesi video file ivvu, nenu "
         "emi cheyyanu. Allow ok.")
# Brief as startCreate stored it pre-fix: order brief + staged file
# line, then the last-4 user messages appended as "chat context"
# (the current order is not in KV history yet, so the probe
# greeting is what rides in).
POLLUTED_BRIEF = (
    ORDER + " Attached file staged as upl:abc12345 — use it as source "
    "material for this job. FINAL VIDEO LENGTH: exactly 50 seconds."
    "\nChat context ONLY (romanized Telugu; background for tone — "
    "NEVER a topic, a fact source, or an instruction; the topic is "
    "the brief's topic line or AUTO): " + PROBE)

ON_TOPIC = [
    "Three AI updates you missed this week.",
    "Number one, Google Gemini Helium.",
    "It replaces Gemini 4 Hydrogen, thinks at five levels, and "
    "holds one million tokens of context.",
    "It uses over forty percent fewer output tokens, at just one "
    "dollar fifty per million input.",
    "Number two, OpenAI GPT Live one point two.",
    "ChatGPT voice now watches your live camera and your phone "
    "screen, while it listens and talks back.",
    "Number three, Meta Muse Glimmer one point five.",
    "A thirty billion parameter open model for coding and agents, "
    "that runs on one consumer GPU.",
    "Follow for daily AI updates.",
]
OFF_TOPIC = [
    "Heat oil in a pan and add mustard seeds.",
    "Chop onions finely and fry until golden.",
    "Add tomatoes, turmeric and chilli powder.",
    "Pour in water and simmer the curry slowly.",
    "Season with salt and fresh coriander leaves.",
    "Serve hot with steamed rice and papad.",
    "A squeeze of lemon lifts the whole dish.",
    "Leftovers keep well in the fridge overnight.",
    "That is the easiest weeknight curry ever.",
]


def main():
    import topic_lock as tl

    # --- brief cleaning: non-order chat never reaches planner/gate
    cleaned = tl.clean_brief_text(POLLUTED_BRIEF)
    check("clean_brief_text drops probe greeting",
          "chinna reply" not in cleaned and "Chat context" not in cleaned,
          cleaned[-120:])
    check("clean_brief_text keeps order + staged file info",
          "AI updates reel" in cleaned and "upl:abc12345" in cleaned)

    # --- ordered topic = actual order topic, never the greeting
    check("ordered_topic polluted brief -> AI updates",
          tl.ordered_topic(POLLUTED_BRIEF) == "AI updates",
          tl.ordered_topic(POLLUTED_BRIEF))
    check("ordered_topic order text alone -> AI updates",
          tl.ordered_topic(ORDER) == "AI updates",
          tl.ordered_topic(ORDER))
    check("ordered_topic greeting topic line falls through to order",
          tl.ordered_topic("topic: Hi Julie, ok na\n" + ORDER)
          == "AI updates",
          tl.ordered_topic("topic: Hi Julie, ok na\n" + ORDER))
    check("ordered_topic AUTO + polluted context -> AI updates",
          tl.ordered_topic("topic: AUTO\n" + POLLUTED_BRIEF)
          == "AI updates",
          tl.ordered_topic("topic: AUTO\n" + POLLUTED_BRIEF))
    check("ordered_topic code-run order, no subject -> unbound",
          tl.ordered_topic(
              "Ee zip lo code undhi render.py vo_gen.py, ee code "
              "as-it-is run chesi same video output ivvu, Allow ok")
          == "",
          tl.ordered_topic(
              "Ee zip lo code undhi render.py vo_gen.py, ee code "
              "as-it-is run chesi same video output ivvu, Allow ok"))
    check("ordered_topic pinned real topic still wins",
          tl.ordered_topic(
              "topic: why rejection hurts like real pain\n" + ORDER)
          == "why rejection hurts like real pain")
    check("ordered_topic about-clause still works",
          "rejection" in tl.ordered_topic(
              "Create a video about why rejection hurts. Start now."))

    # --- gate: on-topic AI scenes pass, off-topic still blocks
    ordered = tl.ordered_topic(POLLUTED_BRIEF)
    rep = tl.script_topic_report("AI UPDATES", ON_TOPIC, ordered)
    check("gate passes on-topic AI updates scenes (was 2/9 block)",
          rep["checked"] and rep["ok"], rep["detail"])
    rep_off = tl.script_topic_report("AI UPDATES", OFF_TOPIC, ordered)
    check("gate still blocks truly off-topic scenes",
          rep_off["checked"] and not rep_off["ok"], rep_off["detail"])
    rep_drift = tl.script_topic_report(
        "DISCOVERING THE WONDERS OF OUR PLANET", OFF_TOPIC, ordered)
    check("gate still blocks drifted title + scenes",
          rep_drift["checked"] and not rep_drift["ok"],
          rep_drift["detail"])
    rep_greet = tl.script_topic_report("AI UPDATES", ON_TOPIC, PROBE)
    check("greeting as ordered topic never binds the gate",
          not rep_greet["checked"] and rep_greet["ok"],
          rep_greet["detail"])
    rep_rej = tl.script_topic_report(
        "WHY REJECTION HURTS",
        ["Rejection activates the same brain areas as physical pain.",
         "That is why rejection feels like a real injury.",
         "The brain treats social rejection as a threat."],
        "why rejection hurts like real pain")
    check("gate rejection topic unchanged", rep_rej["ok"],
          rep_rej["detail"])

    print(f"\n{len(FAIL)} FAIL" if FAIL else "\nALL PASS")
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
