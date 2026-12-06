"""roughcuttest.py — rig for roughcut.py (free local rough cut,
2026-12-06) + registry wiring + routing + ENGINE_CORE rule.

  (a) split_utterances: gap + terminal-punctuation splits.
  (b) take_score: complete clean take beats filler-heavy take.
  (c) plan_rough_cut: long pause cut, filler-only cut, bad
      restart cut, repeated take keeps the stronger later take.
  (d) srt_from_kept: kept words only, times remapped to output.
  (e) registry contract: video_rough_cut registered, confined
      paths refused, missing media fails honestly.
  (f) routing: rough-cut task selects video_rough_cut; unrelated
      task does not.
  (g) ENGINE_CORE carries the rough-cut rule.
"""

import roughcut
import tool_routing
import tools_registry
import engine_instructions

PASS = 0


def check(cond, label, extra=""):
    global PASS
    assert cond, f"FAIL: {label} {extra}"
    PASS += 1
    print(f"  ok {label}")


def W(text, start, step=0.3):
    return [{"word": w, "start": round(start + i * step, 2),
             "end": round(start + i * step + 0.25, 2)}
            for i, w in enumerate(text.split())]


# (a) utterances ------------------------------------------------------
words = W("Hello there friend.", 0.0) + W("Second line here", 3.0)
utts = roughcut.split_utterances(words)
check(len(utts) == 2, "a1 two utterances", str(utts))
check(utts[0]["complete"] is True, "a2 terminal punctuation complete")
check(utts[1]["complete"] is False, "a3 no punctuation incomplete")

# (b) take score --------------------------------------------------------
clean = roughcut.split_utterances(W("The answer is simple today.", 0))[0]
messy = roughcut.split_utterances(W("Um the answer is uh simple", 0))[0]
check(roughcut.take_score(clean) > roughcut.take_score(messy),
      "b1 clean take scores higher",
      f"{roughcut.take_score(clean)} vs {roughcut.take_score(messy)}")

# (c) plan ---------------------------------------------------------------
# 0.0 clean line | 3s pause | bad restart (prefix) | clean take |
# repeat of the clean take | filler-only fragment
words = (W("Welcome to the show.", 0.0)
         + W("Today we talk about", 4.2)
         + W("Today we talk about money and work.", 6.0)
         + W("Today we talk about money and work.", 9.0)
         + W("Um uh", 12.0)
         + W("That is the end.", 13.5))
plan = roughcut.plan_rough_cut(words, 15.5)
reasons = [c["reason"] for c in plan["cut"]]
check("long_pause" in reasons, "c1 long pause cut", str(reasons))
check("bad_restart" in reasons, "c2 bad restart cut", str(reasons))
check("repeated_take" in reasons, "c3 repeated take cut", str(reasons))
check("filler_only" in reasons, "c4 filler-only cut", str(reasons))
kept_text = " ".join(r["text"] for r in plan["keep"])
check(kept_text.count("Today we talk about money and work.") == 1,
      "c5 exactly one full take kept", kept_text)
check("Welcome to the show." in kept_text
      and "That is the end." in kept_text,
      "c6 clean lines kept", kept_text)
rep = [d for d in plan["decisions"] if d["type"] == "repeated_take"]
check(len(rep) == 1 and rep[0]["kept"] > rep[0]["cut"][0],
      "c7 later take wins tie", str(rep))
out_dur = sum(r["end"] - r["start"] for r in plan["keep"])
check(out_dur < 15.5, "c8 output shorter than input", str(out_dur))

# (d) SRT ----------------------------------------------------------------
srt = roughcut.srt_from_kept(words, plan["keep"])
check("Welcome to the show." in srt, "d1 srt has kept line")
check(srt.count("Today we talk about money and work.") == 1,
      "d2 srt has one take only")
check("00:00:00" in srt, "d3 srt starts at zero", srt[:60])

# (e) registry ------------------------------------------------------------
class FakeReg:
    def __init__(self):
        self.tools = {}

    def register(self, name, desc, args, fn, **kw):
        self.tools[name] = (desc, args, fn, kw)


reg = FakeReg()
tools_registry.register_video_tools(reg, "/tmp")
check("video_rough_cut" in reg.tools, "e1 rough cut registered")
fn = reg.tools["video_rough_cut"][2]
ok, msg = fn({"path": "../etc/passwd"})
check(ok is False, "e2 outside path refused", str(msg))
ok, msg = fn({"path": "missing.mp4"})
check(ok is False, "e3 missing media fails honestly", str(msg))

# (f) routing ---------------------------------------------------------------
sel = tool_routing.select_tools(
    "make a rough cut of this dialogue and remove pauses and bad takes")
check("video_rough_cut" in sel["tools"], "f1 rough-cut task selects tool",
      str(sel["tools"]))
sel2 = tool_routing.select_tools("score these hook candidates")
check("video_rough_cut" not in sel2["tools"],
      "f2 unrelated task does not select it", str(sel2["tools"]))

# (g) ENGINE_CORE -------------------------------------------------------------
core = engine_instructions.ENGINE_CORE
check("video_rough_cut" in core and "not Hark taste" in core,
      "g1 ENGINE_CORE rough-cut rule")
for phrase in ("READ THE MEANING", "TAKE GRAPH", "DECIDE KEEP/CUT",
               "REVIEW THE EDL", "QC THE RENDER", "RECORD MISTAKES",
               "repeated for emphasis"):
    check(phrase in core, f"g2 brain procedure has {phrase!r}")

# (h) brain cases ---------------------------------------------------------------
# emphasis: short complete line repeated back-to-back stays
words_e = (W("Never again.", 0.0) + W("Never again.", 1.5)
           + W("We move forward now.", 3.0))
plan_e = roughcut.plan_rough_cut(words_e, 5.0)
kept_e = " ".join(r["text"] for r in plan_e["keep"])
check(kept_e.count("Never again.") == 2,
      "h1 emphasis repeat kept twice", kept_e)
check(any(d["type"] == "emphasis_repeat" for d in plan_e["decisions"]),
      "h2 emphasis decision recorded")
# non-adjacent repeat (later callback) is not a retake chain
words_c = (W("Money matters here.", 0.0)
           + W("Work comes first always.", 2.0)
           + W("Money matters here.", 4.5))
plan_c = roughcut.plan_rough_cut(words_c, 7.0)
kept_c = " ".join(r["text"] for r in plan_c["keep"])
check(kept_c.count("Money matters here.") == 2,
      "h3 non-adjacent repeat kept", kept_c)
# graph edges
graph = roughcut.take_graph(words)
kinds = {(e["from"], e["to"], e["kind"]) for e in graph["edges"]}
check(any(k == "prefix_of" for _f, _t, k in kinds),
      "h4 graph has restart edge", str(kinds))
check(any(k == "similar" for _f, _t, k in kinds),
      "h5 graph has retake edge", str(kinds))
check(graph["utterances"][4]["filler_only"] is True,
      "h6 graph flags filler-only utterance")
# review gate
check(roughcut.review_plan(plan) == [], "h7 clean plan passes review",
      str(roughcut.review_plan(plan)))
bad = {"keep": [{"start": 0, "end": 1, "reason": "speech",
                 "text": "Um uh"}],
       "cut": [{"start": 1, "end": 2, "text": ""}]}
issues = roughcut.review_plan(bad)
check(len(issues) == 2, "h8 review catches filler keep + reasonless cut",
      str(issues))

# (i) render + QC structure -------------------------------------------------------
import os
import subprocess
import tempfile

with tempfile.TemporaryDirectory() as td:
    src = os.path.join(td, "src.mp4")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "lavfi",
         "-i", "color=c=black:s=320x240:r=10:d=4", "-f", "lavfi",
         "-i", "sine=frequency=440:duration=4", "-shortest",
         "-c:v", "libx264", "-c:a", "aac", src], check=True)
    out = os.path.join(td, "out.mp4")
    ok, msg = roughcut.render_rough_cut(
        src, [{"start": 0.0, "end": 1.5}, {"start": 2.5, "end": 4.0}], out)
    check(ok, "i1 render succeeds", msg)
    dur, hv, ha = roughcut._probe(out)
    check(2.8 < dur < 3.2 and hv and ha, "i2 output 3s with streams",
          f"{dur} v={hv} a={ha}")
    qc = roughcut.roughcut_qc(out, {"duration_in": 4.0, "keep": []})
    names = {c["name"]: c["ok"] for c in qc["checks"]}
    check(names.get("streams_present") and names.get("shorter_than_input"),
          "i3 qc stream/duration checks pass", str(qc))

print(f"roughcuttest: {PASS}/{PASS} PASS")
