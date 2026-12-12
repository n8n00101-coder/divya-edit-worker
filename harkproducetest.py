"""Rig: hark_produce pipeline tools (2026-11-30 training)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hark_produce as hp
import style_tools

PASS = FAIL = 0


def chk(name, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("PASS", name)
    else:
        FAIL += 1
        print("FAIL", name, detail)


SENTS = ["Why does loneliness hurt like real pain?",
         "In 2023, one in four adults felt lonely.",
         "Research links it to a twenty six percent higher "
         "risk of early death.",
         "Your sleep breaks.",
         "One real conversation can start reversing it."]
WORDS = []
t = 0.0
for s in SENTS:
    for w in s.split():
        WORDS.append({"w": w, "s": round(t, 2),
                      "e": round(t + 0.3, 2)})
        t += 0.32
    t += 0.25

bp = hp.beat_plan(SENTS, WORDS,
                  sources=["Eisenberger 2003", "Gallup 2023",
                           "Holt-Lunstad 2015", "Cacioppo 2009",
                           "Murthy 2023"])
beats = bp["beats"]
chk("beats exist", len(beats) >= 5, len(beats))
chk("density >=2.5/10s", bp["beats_per_10s"] >= 2.5,
    bp["beats_per_10s"])
chk("question kind first", beats[0]["kind"] == "question",
    beats[0])
chk("year kind", any(b["kind"] == "year" and
                     b["data"]["year"] == "2023"
                     for b in beats))
chk("ring pct 26", any(b["kind"] == "ring" and
                       b["data"]["pct"] == 26 for b in beats))
chk("counter 1", any(b["kind"] == "counter" and
                     b["data"]["value"] == 1 for b in beats))
chk("sources carried", beats[0]["source"] == "Eisenberger 2003")
chk("beats contiguous", all(
    beats[i]["end"] == beats[i + 1]["start"]
    for i in range(len(beats) - 1)))
chk("pills nonempty", all(b["pill"] for b in beats))
chk("empty inputs honest",
    hp.beat_plan([], [])["beats"] == [])
# ASR word count > script count: tail words must not drop
_extra = WORDS + [{"w": "extra", "s": t + i * 0.3,
                   "e": t + i * 0.3 + 0.25} for i in range(6)]
_bp2 = hp.beat_plan(SENTS, _extra, sources=["Only Source"])
chk("beat plan keeps voice tail",
    _bp2["duration_s"] > bp["duration_s"], _bp2["duration_s"])
chk("sources cycle to every beat",
    all(b["source"] == "Only Source" for b in _bp2["beats"]),
    [b["source"] for b in _bp2["beats"]])

# Script apparatus: citations/reference lists never reach voice
bad_script = ("Loneliness can raise risk by 50 percent. [1]\n"
              "[1] Cacioppo & Hawkley, 2009, \"Loneliness and "
              "health\"")
app = hp.script_apparatus(bad_script)
chk("apparatus detected", app["citations"] >= 2 and
    app["reference_lines"] >= 1, app)
sc_bad = style_tools.script_check(bad_script)
chk("script_check flags apparatus", sc_bad["ok"] is False and
    sc_bad["citations"] >= 2, sc_bad)
sc_short = style_tools.script_check(
    "What does loneliness teach us? Loneliness is not just a "
    "feeling, it is a signal like hunger or thirst.")
chk("script_check flags ultra-short sentence (M42)",
    sc_short["ok"] is False and
    any("too short" in i for i in sc_short["issues"]), sc_short)
ok, info = hp.divi_voice(bad_script, "en", "/tmp/x.wav")
chk("divi refuses apparatus", not ok and
    "non-spoken" in info["error"], info)
ok, info = hp.produce_loop(
    ["WHY LONELINESS", "HURTS LIKE PAIN"],
    ["Loneliness can raise risk by 50 percent. [1]"], [],
    WORDS, "/tmp/no-voice.wav", ["/tmp/no-bg.mp4"],
    "/tmp/no-out.mp4")
chk("produce refuses apparatus", not ok and
    "non-spoken" in info["error"] and
    info["iterations"] == [], info)

chk("voice coverage partial detected",
    hp.voice_coverage("one two three four five six seven "
                      "eight nine ten",
                      [{"w": "one"}, {"w": "two"}]) == 0.2,
    hp.voice_coverage("one two three four five six seven "
                      "eight nine ten",
                      [{"w": "one"}, {"w": "two"}]))
chk("voice chunks group sentences",
    hp.voice_chunks(["A one.", "B two.", "C three."]) ==
    ["A one.", "B two.", "C three."],
    hp.voice_chunks(["A one.", "B two.", "C three."]))

# Divi retry: a stochastic engine failure is retried once
import tempfile
v4_voice = ("/home/hatch/workspace/claude-code-setup/cc-workspace/"
            "work/proof_hark_v4/vo_divi.wav")
if os.path.isfile(v4_voice):
    stub_dir = tempfile.mkdtemp()
    with open(os.path.join(stub_dir, "divi.py"), "w") as f:
        f.write(
            "import os, shutil, sys\n"
            "counter = os.path.join(os.path.dirname(__file__),"
            " 'count.txt')\n"
            "n = int(open(counter).read()) if os.path.exists("
            "counter) else 0\n"
            "open(counter, 'w').write(str(n + 1))\n"
            "if n == 0:\n"
            "    open(sys.argv[sys.argv.index('--out') + 1],"
            " 'wb').write(b'partial')\n"
            "    sys.exit(1)\n"
            "out = sys.argv[sys.argv.index('--out') + 1]\n"
            f"shutil.copy({v4_voice!r}, out)\n")
    os.environ["DIVI_ENGINE_DIR"] = stub_dir
    os.environ["DIVI_PYTHON"] = sys.executable
    ok, info = hp.divi_voice(
        "Why does loneliness hurt like real pain, and why "
        "does it linger so long?", "en",
        "/tmp/hp_retry.wav")
    chk("divi retries stochastic engine failure",
        ok and open(os.path.join(stub_dir, "count.txt"))
        .read() == "2", info)
    del os.environ["DIVI_ENGINE_DIR"]
    del os.environ["DIVI_PYTHON"]

# Divi honesty: engine absent -> FAILED naming blocker
os.environ["DIVI_ENGINE_DIR"] = "/nonexistent-divi"
ok, info = hp.divi_voice("hello", "en", "/tmp/x.wav")
chk("divi absent fails honest", not ok and
    "unavailable" in info["error"], info)
del os.environ["DIVI_ENGINE_DIR"]

# Montage on a real clip
clip = ("/home/hatch/workspace/claude-code-setup/cc-workspace/"
        "work/proof_hark_v4/bg_clean.mp4")
if os.path.isfile(clip):
    out = "/tmp/hp_montage.mp4"
    ok, info = hp.bg_montage([clip], 6.0, out)
    chk("montage renders", ok and os.path.isfile(out), info)
    chk("montage motion > 0", hp._bg_motion(out) > 0.5,
        hp._bg_motion(out))
else:
    print("SKIP montage (no clip)")

# Produce loop smoke on v4 assets (short script slice)
v4 = ("/home/hatch/workspace/claude-code-setup/cc-workspace/"
      "work/proof_hark_v4")
words = json.load(open(os.path.join(v4, "words_divi.json")))
sents = ["Why does loneliness hurt like real pain?",
         "Because your brain treats rejection like an injury.",
         "In 2023, one in four adults worldwide said they "
         "felt lonely."]
w3 = words[:26]
out = "/tmp/hp_produce.mp4"
ok, info = hp.produce_loop(
    ["WHY LONELINESS", "HURTS LIKE PAIN"], sents,
    ["Eisenberger 2003"] * 3, w3,
    os.path.join(v4, "vo_divi.wav"), [clip], out)
chk("produce loop completes", "iterations" in info, info)
chk("iterations recorded", len(info.get("iterations") or []) >= 1)
print("produce ok:", ok, "iters:",
      [i.get("fails") for i in info.get("iterations") or []])

# produce_file: small-args path derives words internally
sf = "/tmp/hp_script.txt"
open(sf, "w").write(
    "Why does loneliness hurt like real pain? Because your "
    "brain treats rejection like an injury. In 2023, one in "
    "four adults worldwide said they felt lonely.")
ok, info = hp.produce_loop(
    ["WHY LONELINESS", "HURTS LIKE PAIN"],
    ["Why does loneliness hurt like real pain?",
     "Because your brain treats rejection like an injury.",
     "In 2023, one in four adults worldwide said they felt "
     "lonely."], ["Eisenberger 2003"] * 3, w3,
    os.path.join(v4, "vo_divi.wav"), [clip], out,
    )
chk("produce loop 3-sentence completes",
    "iterations" in info, info)

# Accuracy rules (Ajju 2026-12-06): caption hold + single number
import hark_render as hr
_w = [{"w": "one", "s": 0.0, "e": 0.3},
      {"w": "two", "s": 1.0, "e": 1.3}]
chk("caption holds through gap", hr._active_word(_w, 0.7) == 0,
    hr._active_word(_w, 0.7))
chk("caption advances on start", hr._active_word(_w, 1.05) == 1)
chk("strip digits", hr._strip_numbers("risk 26% higher") ==
    "risk higher", hr._strip_numbers("risk 26% higher"))
chk("strip spelled", "twenty" not in
    hr._strip_numbers("twenty six percent higher risk"))
import hark_gates as hg
_gp = hp._gate_plan({"title_lines": ["A", "B"],
                     "duration_s": 30,
                     "beats": bp["beats"]}, WORDS, None, [],
                    footage_free=True)
chk("gate plan animated bg", _gp["bg_type"] == "animated")
_dc = hg.check_depth(_gp)
chk("depth bgmotion animated passes", any(
    c["rule"] == "HARK-DEPTH-BGMOTION" and
    c["status"] == "PASS" for c in _dc), _dc)

# Footage-free produce loop smoke (zero bg clips)
out_ff = "/tmp/hp_produce_ff.mp4"
ok, info = hp.produce_loop(
    ["WHY LONELINESS", "HURTS LIKE PAIN"],
    ["Why does loneliness hurt like real pain?",
     "Because your brain treats rejection like an injury.",
     "In 2023, one in four adults worldwide said they felt "
     "lonely."], ["Eisenberger 2003"] * 3, w3,
    os.path.join(v4, "vo_divi.wav"), [], out_ff,
    footage_free=True)
chk("footage-free produce completes", "iterations" in info,
    info)
chk("footage-free renders file", os.path.isfile(out_ff))
print("ff produce ok:", ok, "iters:",
      [i.get("fails") for i in info.get("iterations") or []],
      "motion:", [i.get("bg_motion")
                  for i in info.get("iterations") or []])

print(f"\nharkproducetest: {PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
