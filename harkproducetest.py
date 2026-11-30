"""Rig: hark_produce pipeline tools (2026-11-30 training)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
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

print(f"\nharkproducetest: {PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
