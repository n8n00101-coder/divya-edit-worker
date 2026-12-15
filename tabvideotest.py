"""tabvideotest.py — Tab style in the NORMAL video path rig.

Detection (explicit only, no hijack), unwired styles fail by
name, and a REAL motion_graphics render from plan+voice+word
timings passes tab_checks + frame_qc and probes as 1080x1920.
Voice here is a tone track (rig only); the live job carries
real TTS.
"""
import json
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tab_video as tv

PASS = FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    PASS, FAIL = PASS + bool(cond), FAIL + (not cond)
    print(("  ok " if cond else "  FAIL ") + name, extra)


check("detect Tab motion_graphics",
      tv.detect_tab_style("30s video in Tab motion_graphics "
                          "style about sleep") == "motion_graphics")
check("detect tab kinetic typography",
      tv.detect_tab_style("tab kinetic typography style")
      == "kinetic_typography")
check("detect plain Tab style",
      tv.detect_tab_style("Tab style video please")
      == "motion_graphics")
check("no hijack: normal topic",
      tv.detect_tab_style("video about a detective board game")
      is None)
check("no hijack: hybrid cars",
      tv.detect_tab_style("hybrid video about cars") is None)
check("chat context never instructs",
      tv.detect_tab_style("brief Chat context ONLY tab "
                          "motion_graphics") is None)
check("runner marker after context wins",
      tv.detect_tab_style("b Chat context ONLY x\n"
                          "TAB_STYLE: kinetic_typography")
      == "kinetic_typography")
try:
    tv.render_tab_video({}, "/tmp", [], 10, "", "detective_board")
    check("unwired style fails by name", False)
except RuntimeError as e:
    check("unwired style fails by name",
          "detective_board" in str(e) and "not wired" in str(e))

SENTS = [
    "Why does loneliness hurt like physical pain?",
    "In one study, 12,000 adults reported daily loneliness.",
    "Lonely people face 26 percent higher risk of early death.",
    "Your brain reads rejection as a real injury signal.",
    "Small daily contact makes recovery stronger and better.",
    "One honest conversation can restart the healing today.",
]
wd = tempfile.mkdtemp(prefix="tabvideo_")
starts, scenes, t = [], [], 0.4
for s in SENTS:
    ws = s.split()
    d = 0.38 * len(ws) + 0.45
    scenes.append({"vo": s, "d": d, "source": "",
                   "words": [(i * 0.38, 0.38, w)
                             for i, w in enumerate(ws)]})
    starts.append(t)
    t += d
total = t + 1.0
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f",
                "lavfi", "-i",
                f"sine=frequency=180:duration={total:.2f}",
                "-af", "volume=0.25", "-ar", "44100", "-ac", "1",
                os.path.join(wd, "voice.wav")], check=True)
p = {"title": "WHY LONELINESS HURTS LIKE PAIN",
     "topic": "loneliness", "scenes": scenes}
out = tv.render_tab_video(p, wd, starts, total, "tab test",
                          "motion_graphics")
qc = json.load(open(os.path.join(wd, "tab_qc.json")))
check("render exists", os.path.getsize(out) > 100000, out)
check("all Tab gates + frame QC pass",
      all(c["status"] == "PASS" for c in qc["checks"]),
      str([(c["rule"], c["status"]) for c in qc["checks"]]))
check("comma number beat intact",
      any(b["data"].get("value") == 12000
          or b["data"].get("value") == 12000.0
          for b in qc["beats"]), str(qc["beats"][:3]))
probe = json.loads(subprocess.run(
    ["ffprobe", "-v", "error", "-show_entries",
     "stream=width,height,codec_type", "-of", "json", out],
    capture_output=True, text=True).stdout)
v = [s for s in probe["streams"] if s["codec_type"] == "video"][0]
check("1080x1920 + audio", (v["width"], v["height"]) == (1080, 1920)
      and any(s["codec_type"] == "audio" for s in probe["streams"]))
check("scenes stamped with rendered Tab beats",
      all(x.get("tab_beat") and x.get("graphic_type")
          and x.get("has_footage") is False for x in p["scenes"]))
print("workdir", wd)
print(f"{PASS} pass, {FAIL} fail")
sys.exit(1 if FAIL else 0)
