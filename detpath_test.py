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
             "beats": bp["beats"], "duration_s": dur},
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
                 "ordered_topic": "why rejection hurts like real pain"},
                tmp=os.path.join(td, "tf"))
            for c in tc:
                check(c["rule"], c["status"] == "PASS", c["detail"])
            loud = st.measure_lufs(out)
            print(f"measured loudness: {loud} LUFS")

    print(f"\n{'ALL PASS' if not FAIL else 'FAILURES: ' + ', '.join(FAIL)}")
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
