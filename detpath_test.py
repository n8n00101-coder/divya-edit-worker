"""detpath_test.py — best-method deterministic path tests (2026-12-04).

Offline: topic lock verdicts, TASTE-QUERY scoping, guaranteed R2
why alignment, beat-plan wiring, and a REAL deterministic render
(synthetic voice wav + word timings -> hark_render film -> trait
verification). No network, no brain calls.
"""
import json
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

FAIL = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name
          + (f" — {detail}" if detail else ""))
    if not ok:
        FAIL.append(name)


def main():
    import topic_lock as tl
    import taste_pack as tp
    import brain_quality as bq

    # --- topic lock ---
    brief = ("Create a new 40 second vertical short video in Hark "
             "documentary style about why rejection hurts like "
             "real pain. English female voice, captions and music. "
             "Start now.\ntopic: why rejection hurts like real pain")
    check("ordered_topic pinned line",
          tl.ordered_topic(brief) == "why rejection hurts like real pain",
          tl.ordered_topic(brief))
    check("ordered_topic about-clause",
          "rejection" in tl.ordered_topic(
              "Create a video about why rejection hurts. Start now."))
    check("ordered_topic AUTO unbound",
          tl.ordered_topic("Create a video. topic: AUTO") == "")
    rep = tl.script_topic_report(
        "WHY REJECTION HURTS",
        ["Rejection activates the same brain areas as physical pain.",
         "That is why rejection feels like a real injury.",
         "The brain treats social rejection as a threat."],
        "why rejection hurts like real pain")
    check("topic lock on-topic script passes", rep["ok"], rep["detail"])
    rep2 = tl.script_topic_report(
        "DISCOVERING THE WONDERS OF OUR PLANET",
        ["Our planet holds wonders in every ocean.",
         "Mountains rise above the clouds."],
        "mistakes that kill a short video hook")
    check("topic lock drifted script fails",
          rep2["checked"] and not rep2["ok"], rep2["detail"])
    # v190 (video 5, 2026-12-06): a Romanized Telugu ordered topic
    # binds English scenes about the same subject (padava=boat,
    # mandhi=people, veltthunatu=journey) — 0/7 was the bug.
    rep3 = tl.script_topic_report(
        "16TH CENTURY OCEAN VOYAGE",
        ["In the 16th century, a wooden ship crossed the ocean.",
         "Sailors lived on the boat for months.",
         "The crew faced storms on the open sea."],
        "16 century lo oka padava tho chaala mandhi ocean lo "
        "veltthunatu ai")
    check("topic lock romanized telugu topic passes",
          rep3["ok"], rep3["detail"])

    # --- deep-fix regressions (2026-12-04 mistake log) ---
    check("ordered_topic spec list form",
          tl.ordered_topic("", spec=[{"topic": "why rejection hurts"}])
          == "why rejection hurts")
    check("ordered_topic spec item form",
          tl.ordered_topic("", spec=[{"type": "topic",
                                      "value": "why rejection hurts",
                                      "quote": "about why rejection"}])
          == "why rejection hurts")
    check("pinned AUTO does not veto explicit about-topic",
          "rejection" in tl.ordered_topic(
              "topic: AUTO\nCreate a video about why rejection "
              "hurts like real pain. Start now."))
    import hark_produce as _hp2
    _sk, _sd = _hp2._statement_data(
        "AI revolutionizes. That is where revolutionizes "
        "quietly shapes what happens next.")
    check("statement keyword never duplicated",
          _sd["keyword"].split()[0] != _sd["keyword"].split()[-1]
          or len(_sd["keyword"].split()) == 1, _sd["keyword"])
    import hark_produce as _hp2
    _kinds = [_hp2._kind_data(s, i, [])[0] for i, s in enumerate([
        "This causes visceral ache.",
        "Evolution used pain for protection.",
        "Social media amplifies these feelings."])]
    check("no fabricated stat/compare/quote kinds",
          all(k in ("statement", "network", "list")
              for k in _kinds), str(_kinds))
    check("pill never mid-word",
          _hp2._pill("Understanding rejection helps you heal")
          == "UNDERSTANDING")
    check("label never mid-word truncated",
          _hp2._label("Brains process rejection like physical "
                      "pain that is real").endswith("REAL"))
    import hark_render as _hr2
    _ws = [{"w": "ache.", "s": 0, "e": 1, "sent": 0},
           {"w": "Evolution", "s": 1, "e": 2, "sent": 1},
           {"w": "used", "s": 2, "e": 3, "sent": 1},
           {"w": "pain", "s": 3, "e": 4, "sent": 1}]
    _lines = _hr2._caption_lines(_ws)
    check("caption lines respect sentence boundary",
          _lines[0] == [0] and _lines[1] == [1, 2, 3],
          str(_lines))

    # --- brain rules (Ajju 2026-12-05) ---
    # CAP-CENTER: highlighted word centered in its box,
    # measured on a real drawn caption frame.
    from PIL import Image as _Im, ImageDraw as _Id
    _im = _Im.new("RGB", (1080, 1920), (12, 12, 20))
    _d = _Id.Draw(_im, "RGBA")
    _cws = [{"w": w, "s": i * 0.4, "e": i * 0.4 + 0.35,
             "sent": 0}
            for i, w in enumerate(
                ["Hitting", "harder", "than", "a", "punch"])]
    _hr2._draw_caption(_d, _cws, _hr2._caption_lines(_cws),
                       0.45, (0.0, 0.79, 1.0, 0.86))
    import style_traits as _st2
    import numpy as _np
    _pads = _st2._caption_box_pads(
        _np.asarray(_im).astype("float32"))
    check("CAP-CENTER word centered in highlight box",
          _pads is not None
          and abs(_pads[0] - _pads[1]) <= 2
          and abs(_pads[2] - _pads[3]) <= 2
          and min(_pads) >= 6,
          f"pads top/bot/left/right={_pads}")
    # MUSIC-TOPIC: mood chosen from the topic.
    check("MUSIC-TOPIC rejection topic -> somber",
          _hr2.music_mood_for(
              "why rejection hurts like real pain") == "somber")
    check("MUSIC-TOPIC growth topic -> hopeful",
          _hr2.music_mood_for(
              "how habits help you grow and heal") == "hopeful")
    _bed = _hr2._music_bed(6.0, 44100, "somber")
    check("MUSIC-TOPIC somber bed audible",
          float((_bed ** 2).mean() ** 0.5) > 0.02,
          f"bed rms {float((_bed ** 2).mean() ** 0.5):.3f}")
    # ANIM-LIVE helpers: reveal grows with voice progress.
    check("ANIM-LIVE label reveal grows",
          len(_hr2._reveal_words("one two three four", 0.1).split())
          < len(_hr2._reveal_words("one two three four",
                                   0.9).split()))

    check("statement whitelisted for hark_doc_short",
          "statement" in (tp.PROFILES["hark_doc_short"]
                          .get("graphics_whitelist") or ()))
    _vp = {"scenes": [
        {"no": i + 1, "vo": f"Point number {i} about rejection.",
         "graphic_type": "list", "why": "Shows rejection point"}
        for i in range(9)]}
    bq.repair_plan(_vp, tp.PROFILES["hark_doc_short"])
    from collections import Counter as _Ctr
    _hist = _Ctr(s.get("graphic_type") for s in _vp["scenes"])
    check("variety demotion distributes, no kind over cap",
          _hist.get("list", 0) <= 2
          and max(_hist.values()) <= 2, str(dict(_hist)))

    # --- profile routing + TASTE-QUERY scoping ---
    prof = tp.profile_for_job(brief, {}, None)
    check("hark_doc_short routed",
          prof and prof["id"] == "hark_doc_short",
          str((prof or {}).get("id")))
    scene = {"no": 1, "vo": "Rejection hurts like real pain today.",
             "visual": "counter", "graphic_type": "counter",
             "label": "REJECTION", "why": "Shows rejection pain",
             "queries": ["the clinking the"]}
    checks = tp.profile_checks({"scenes": [dict(scene)]}, prof)
    check("TASTE-QUERY scoped off footage-free profile",
          not any(c["rule"] == "TASTE-QUERY" for c in checks))
    plan = {"scenes": [dict(scene)]}
    fixes = bq.repair_plan(plan, prof)
    check("repair drops queries on footage-free profile",
          plan["scenes"][0]["queries"] == [], "; ".join(fixes[:2]))

    # --- guaranteed R2 why alignment ---
    plan2 = {"scenes": [
        {"no": 7, "vo": "Water filled cisterns beneath the streets.",
         "why": "Shows the system sustained from the"},
        {"no": 8, "vo": "The aqueduct carried water into the city.",
         "why": ""}]}
    bq.force_why_alignment(plan2)
    import compliance
    r2 = [c for c in compliance.audit_plan(
        plan2["scenes"], {"kind": "short"}, topic_text="aqueducts")
        if c["rule"] == "R2" and c["status"] == "FAIL"]
    check("force_why_alignment clears R2", not r2,
          "; ".join(c["detail"] for c in r2[:2]))

    # --- real deterministic render + traits ---
    import hark_produce as hp
    import hark_render as hr
    import style_traits as st
    sentences = [
        "Why does rejection hurt like real pain?",
        "Brain scans show rejection lighting up pain areas.",
        "In one study, 78 percent of people felt it physically.",
        "The brain treats social rejection as a real threat.",
        "That is why a small rejection can ruin your whole day.",
        "Pain from rejection fades, but the memory stays longer.",
    ]
    words = []
    t = 0.4
    for s in sentences:
        for w in s.split():
            words.append({"w": w, "s": round(t, 3),
                          "e": round(t + 0.32, 3)})
            t += 0.42
        t += 0.5
    dur = t + 1.4
    bp = hp.beat_plan(sentences, words, diversify=True)
    check("beat plan produced", len(bp["beats"]) >= 6,
          f"{len(bp['beats'])} beats {bp['beats_per_10s']}/10s")
    with tempfile.TemporaryDirectory() as td:
        voice = os.path.join(td, "voice.wav")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
             "-i", f"sine=frequency=220:duration={dur:.1f}",
             "-ar", "44100", voice], check=True)
        out = os.path.join(td, "film.mp4")
        ok, info = hr.render_film(
            {"title_lines": ["WHY REJECTION", "HURTS LIKE PAIN"],
             "beats": bp["beats"], "duration_s": dur,
             "topic": "why rejection hurts like real pain",
             "music_mood": "somber"},
            words, voice, [], out)
        check("det render ok", ok and os.path.exists(out),
              str(info)[:160])
        if ok:
            pr = subprocess.run(
                ["ffprobe", "-v", "quiet", "-print_format", "json",
                 "-show_format", "-show_streams", out],
                capture_output=True, text=True)
            pj = json.loads(pr.stdout or "{}")
            v = next((s for s in pj.get("streams", [])
                      if s.get("codec_type") == "video"), {})
            check("ffprobe 1080x1920",
                  v.get("width") == 1080 and v.get("height") == 1920,
                  f"{v.get('width')}x{v.get('height')}")
            tc = st.verify_traits(
                out, prof,
                {"beats_per_10s": bp["beats_per_10s"],
                 "title_text": "WHY REJECTION HURTS LIKE PAIN",
                 "caption_words": " ".join(sentences),
                 "music_mood": "somber",
                 "ordered_topic": "why rejection hurts like real pain"},
                tmp=os.path.join(td, "tf"))
            for c in tc:
                check(c["rule"], c["status"] == "PASS", c["detail"])
            loud = st.measure_lufs(out)
            print(f"measured loudness: {loud} LUFS")
            # FILL rule: beat content spans most of the card
            # height (no small graphic lost in an empty card).
            _fr = st._frames(out, os.path.join(td, "fill"),
                             fps=1, w=540, h=960)
            _spans = []
            for _fp in _fr[2:-2]:
                _a = st._load(_fp)
                _card = _a[int(0.24 * 960):int(0.78 * 960),
                           int(0.05 * 540):int(0.95 * 540)]
                _rows = (_card.mean(axis=2) > 40).any(axis=1)
                if _rows.any():
                    _idx = [i for i, v in enumerate(_rows) if v]
                    _spans.append((_idx[-1] - _idx[0])
                                  / len(_rows))
            _med_span = sorted(_spans)[len(_spans) // 2] \
                if _spans else 0
            check("FILL beat content spans card height",
                  _med_span >= 0.55,
                  f"median content row-span {_med_span:.2f} "
                  f"(floor 0.55)")

    print(f"\n{'ALL PASS' if not FAIL else 'FAILURES: ' + ', '.join(FAIL)}")
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
