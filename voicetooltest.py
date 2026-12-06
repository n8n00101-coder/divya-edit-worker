"""voicetooltest.py — rig for voice_tools.py (2026-12-05).

Quota-lean: no engine is run. Synthesis is a fake that writes
real WAV bursts, so the gates, chunking, concat, dub stages and
registry wiring are exercised for real while Chatterbox/Kokoro/
Whisper stay unloaded (they are absent on this VM — the held
paths are asserted instead).

  (a) consent gate: missing/vague consent refuses plainly;
      'own'/'owner_permission' pass the gate.
  (b) licence record: MIT/Apache lines present; OmniVoice
      CC-BY-NC HELD and unwired.
  (c) presets: 21-voice catalog, language/gender filters,
      design = preset+rate/pitch only, ranges enforced.
  (d) language honesty: te/hi cloning refused; script mismatch
      refused; Kokoro has no Telugu; house has no Hindi.
  (e) level math: constant bursts pass, a ramp fails.
  (f) clone_speak with fake synth: gates pass on constant
      audio, fail on ramped audio; held engine named.
  (g) dub stages: no translation -> translate HELD, nothing
      faked; with translation + fake synth -> mux done.
  (h) narrate_longform: chapters, manifest markers, level.
  (i) transcribe: held naming faster-whisper when ASR absent.
  (j) registry wiring + gallery consent sidecars.
"""

import importlib.util
import json
import math
import os
import struct
import subprocess
import tempfile
import wave

import voice_tools as VT
import tools_registry
import engine_instructions

PASS = 0


def check(cond, label, extra=""):
    global PASS
    assert cond, f"FAIL: {label} {extra}"
    PASS += 1
    print(f"  ok {label}")


def write_bursts(path, amp_fn, seconds=3.6, sr=24000):
    """Speech-like WAV: 0.4s sine bursts, 0.2s silences.
    amp_fn(t_fraction) sets each burst's amplitude."""
    frames = []
    t = 0.0
    while t < seconds:
        amp = amp_fn(min(1.0, t / seconds))
        for i in range(int(0.4 * sr)):
            v = amp * math.sin(2 * math.pi * 220 * (t + i / sr))
            frames.append(struct.pack("<h", int(max(-1, min(1, v)) * 32767)))
        frames.extend([b"\x00\x00"] * int(0.2 * sr))
        t += 0.6
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"".join(frames))
    return path


def fake_clone_synth(amp_fn=lambda f: 0.5):
    def _synth(text, ref, out, lang):
        write_bursts(out, amp_fn)
        return True, {"pace": {"action": "none", "rate": 5.2,
                               "ref_rate": 5.24}}
    return _synth


def fake_synth(amp_fn=lambda f: 0.5, seconds=1.2):
    def _synth(text, out, lang):
        write_bursts(out, amp_fn, seconds=seconds)
        return True, {"engine": "fake"}
    return _synth


# (a) consent ---------------------------------------------------------
for bad in (None, "", "yes", "friend said ok", "permission"):
    ok, why = VT.check_consent(bad)
    check(not ok and "consent" in why, f"a consent {bad!r} refused")
for good in ("own", "owner_permission", "OWN"):
    ok, _ = VT.check_consent(good)
    check(ok, f"a consent {good!r} passes")

# (b) licences ----------------------------------------------------------
lic = VT.ENGINE_LICENCES
check(lic["chatterbox"]["licence"] == "MIT" and lic["chatterbox"]["wired"],
      "b1 chatterbox MIT wired")
check(lic["kokoro"]["licence"] == "Apache-2.0", "b2 kokoro Apache-2.0")
check(lic["faster-whisper"]["licence"] == "MIT", "b3 faster-whisper MIT")
check(lic["omnivoice"]["wired"] is False
      and lic["omnivoice"]["monetized_ok"] is False
      and "CC-BY-NC" in lic["omnivoice"]["licence"],
      "b4 omnivoice CC-BY-NC held, unwired")
check(any("HELD" in ln for ln in VT.licence_lines()),
      "b5 licence lines name the held engine")

# (c) presets -----------------------------------------------------------
presets = VT.list_presets()
check(len(presets) == 21, "c1 catalog is house + 20 kokoro", str(len(presets)))
check([p["id"] for p in VT.list_presets(lang="te")] == ["house-julie"],
      "c2 only the house voice claims Telugu")
check(len(VT.list_presets(lang="hi")) == 20
      and all(p["engine"] == "kokoro" for p in VT.list_presets(lang="hi")),
      "c3 Hindi = kokoro presets only")
check(len(VT.list_presets(gender="M")) == 10, "c4 gender filter")
ok, design = VT.design_preset("f-adult-priya", rate=1.2, pitch=0.9)
check(ok and design["rate"] == 1.2 and "not a newly trained voice"
      in design["design_note"], "c5 design is preset+parameters")
ok, why = VT.design_preset("f-adult-priya", rate=3.0)
check(not ok and "out of range" in why, "c6 rate range enforced")
ok, why = VT.design_preset("no-such-voice")
check(not ok, "c7 unknown preset refused")

# (d) language honesty --------------------------------------------------
g = VT.language_gate("te", "hello", "chatterbox_clone")
check(not g["ok"] and "refusing" in g["reason"], "d1 te cloning refused")
g = VT.language_gate("hi", "hello", "chatterbox_clone")
check(not g["ok"], "d2 hi cloning refused")
g = VT.language_gate("en", "ఇది తెలుగు వాక్యం", "chatterbox_clone")
check(not g["ok"] and "script" in g["reason"], "d3 script mismatch refused")
g = VT.language_gate("en", "A plain English line.", "chatterbox_clone")
check(g["ok"], "d4 english clone line passes")
g = VT.language_gate("te", "ఇది తెలుగు", "kokoro")
check(not g["ok"], "d5 kokoro has no Telugu")
g = VT.language_gate("hi", "यह हिंदी है", "house")
check(not g["ok"], "d6 house has no Hindi clone")

# (e) level math --------------------------------------------------------
sr = 16000
const = []
for k in range(6):
    const += [0.5 * math.sin(2 * math.pi * 220 * i / sr)
              for i in range(int(0.4 * sr))]
    const += [0.0] * int(0.2 * sr)
m = VT.level_metrics(const, sr)
ok, why = VT.constant_level_verdict(m)
check(ok and m["drift_db"] <= 3.0, "e1 constant level passes", str(m))
ramp = []
for k in range(6):
    amp = 0.05 + 0.13 * k
    ramp += [amp * math.sin(2 * math.pi * 220 * i / sr)
             for i in range(int(0.4 * sr))]
    ramp += [0.0] * int(0.2 * sr)
m = VT.level_metrics(ramp, sr)
ok, why = VT.constant_level_verdict(m)
check(not ok and m["drift_db"] > 3.0, "e2 ramp fails the level gate", str(m))

# (f) clone_speak -------------------------------------------------------
with tempfile.TemporaryDirectory() as td:
    ref = write_bursts(os.path.join(td, "ref.wav"), lambda f: 0.5)
    out = os.path.join(td, "clone.wav")
    ok, rep = VT.clone_speak("Hello there, this is a test line.",
                             ref, out, consent=None,
                             synth_fn=fake_clone_synth())
    check(not ok and rep["gates"]["consent"]["ok"] is False
          and not os.path.exists(out),
          "f1 no consent -> refused, nothing synthesized")
    ok, rep = VT.clone_speak("Hello there, this is a test line.",
                             ref, out, consent="own", lang="te",
                             synth_fn=fake_clone_synth())
    check(not ok and rep["gates"]["language"]["ok"] is False,
          "f2 te clone refused by the language gate")
    ok, rep = VT.clone_speak("Hello there, this is a test line.",
                             ref, out, consent="owner_permission",
                             synth_fn=fake_clone_synth())
    check(ok and rep["shippable"] and os.path.isfile(out),
          "f3 consented en clone passes all gates", str(rep["gates"]))
    check(rep["gates"]["pace"]["record"]["action"] == "none"
          and rep["gates"]["constant_level"]["ok"]
          and rep["gates"]["clean_voice"]["ok"],
          "f4 pace + level + clean-voice gates recorded")
    ok, rep = VT.clone_speak("Hello there, this is a test line.",
                             ref, out, consent="own",
                             synth_fn=fake_clone_synth(
                                 lambda f: 0.05 + 0.75 * f))
    check(not ok and rep["gates"]["constant_level"]["ok"] is False
          and rep["shippable"] is False,
          "f5 ramped clone fails constant-level, not shippable")
    ok, rep = VT.clone_speak("Hello.", os.path.join(td, "nope.wav"),
                             out, consent="own",
                             synth_fn=fake_clone_synth())
    check(not ok and "not found" in rep.get("held", ""),
          "f6 missing ref held, named")

# (g) dub stages ----------------------------------------------------------
with tempfile.TemporaryDirectory() as td:
    vid = os.path.join(td, "in.mp4")
    subprocess.run(["ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "testsrc=duration=2:size=160x120:rate=10",
                    "-f", "lavfi", "-i", "sine=frequency=330:duration=2",
                    "-shortest", vid], check=True)
    out = os.path.join(td, "dubbed.mp4")
    ok, rep = VT.dub_pipeline(vid, out)
    stages = {s["stage"]: s["status"] for s in rep["stages"]}
    check(not ok and stages.get("extract_audio") == "done"
          and stages.get("translate") == "held"
          and not os.path.exists(out),
          "g1 no translation -> translate held, nothing faked", str(stages))
    ok, rep = VT.dub_pipeline(
        vid, out, translated_text="A dubbed line in English.",
        synth_fn=fake_synth(seconds=1.8),
        transcribe_fn=lambda p: (True, {"segments": [{"text": "x"}],
                                        "language": "en",
                                        "text": "x"}))
    stages = {s["stage"]: s["status"] for s in rep["stages"]}
    check(ok and stages.get("mux") == "done" and os.path.isfile(out),
          "g2 full dub muxes with fake synth", str(stages))
    check("timing" in rep and "lip-sync not claimed" in rep["timing"]["note"],
          "g3 timing reported without a lip-sync claim")
    ok, rep = VT.dub_pipeline(
        vid, out, translated_text="A dubbed line.",
        ref_path=vid, consent=None, synth_fn=fake_synth())
    stages = {s["stage"]: s["status"] for s in rep["stages"]}
    check(not ok and stages.get("synth") == "held",
          "g4 clone dub without consent held at synth")

# (h) narrate -------------------------------------------------------------
chapters = VT.chunk_longform(
    "Chapter 1 Start\nFirst sentence here. Second sentence follows.\n"
    "Chapter 2 Middle\nThird sentence arrives. Fourth one too.",
    max_chars=40)
check(len(chapters) == 2 and chapters[0]["title"].startswith("Chapter 1"),
      "h1 chapters split on headings")
check(all(len(c) <= 40 for ch in chapters for c in ch["chunks"]),
      "h2 chunks respect max_chars")
with tempfile.TemporaryDirectory() as td:
    out = os.path.join(td, "story.wav")
    ok, rep = VT.narrate_longform(
        "Chapter 1 Start\nFirst sentence here. Second sentence follows.\n"
        "Chapter 2 Middle\nThird sentence arrives. Fourth one too.",
        out, synth_fn=fake_synth(seconds=1.2), max_chars=40)
    check(ok and os.path.isfile(out) and os.path.isfile(rep["manifest"]),
          "h3 narration + manifest written", str(rep.get("held")))
    man = json.load(open(rep["manifest"], encoding="utf-8"))
    starts = [c["start_s"] for c in man["chapters"]]
    check(len(man["chapters"]) == 2 and starts[1] > starts[0]
          and man["level_gate"]["ok"],
          "h4 chapter markers ordered, level gate ok", str(man["chapters"]))
    ok, rep = VT.narrate_longform(
        "Chapter 1\nA line to narrate.", out,
        synth_fn=lambda t, o, l: (False, {"held": "engine absent (fake)"}))
    check(not ok and "chunk 0" in rep["held"],
          "h5 held chunk stops narration, named")

# (i) transcribe ------------------------------------------------------------
if importlib.util.find_spec("faster_whisper") is None:
    with tempfile.TemporaryDirectory() as td:
        wav = write_bursts(os.path.join(td, "a.wav"), lambda f: 0.5)
        ok, rep = VT.transcribe_file(wav)
        check(not ok and "faster-whisper" in rep["held"],
              "i1 ASR absent -> held naming faster-whisper")
else:
    print("  skip i1 (faster-whisper installed here)")

# (j) registry + gallery ----------------------------------------------------
with tempfile.TemporaryDirectory() as root:
    os.makedirs(os.path.join(root, "voice_refs"))
    write_bursts(os.path.join(root, "voice_refs", "mine.wav"),
                 lambda f: 0.5, seconds=1.2)
    with open(os.path.join(root, "voice_refs", "mine.json"), "w") as f:
        json.dump({"consent": "own", "name": "Mine", "lang": "en"}, f)
    write_bursts(os.path.join(root, "voice_refs", "mystery.wav"),
                 lambda f: 0.5, seconds=1.2)
    reg = tools_registry.Registry()
    tools_registry.register_voice_tools(reg, root)
    names = reg.names()
    for n in ("voice_clone_speak", "voice_presets", "transcribe",
              "dub_video", "narrate_longform", "voice_gallery"):
        check(n in names, f"j tool {n} registered")
    check(reg.get("voice_clone_speak")["mutating"]
          and reg.get("voice_clone_speak")["needs_allow"],
          "j clone is mutating + needs Allow")
    check(not reg.get("voice_presets")["mutating"]
          and not reg.get("voice_gallery")["needs_allow"]
          and not reg.get("transcribe")["mutating"],
          "j reads are read-only")
    tools = {t["name"]: t for t in reg.as_tools()}
    ok, rep = tools["voice_clone_speak"]["run"](
        {"text": "Hi.", "ref_path": "voice_refs/mine.wav"})
    check(ok is False and rep["gates"]["consent"]["ok"] is False,
          "j handler consent gate refuses")
    ok, rep = tools["voice_clone_speak"]["run"](
        {"text": "Hi.", "ref_path": "../escape.wav", "consent": "own"})
    check(ok is False, "j path escape refused")
    ok, rep = tools["voice_presets"]["run"]({"action": "design",
                                             "preset_id": "m-adult-ravi",
                                             "rate": 9})
    check(ok is False, "j design range enforced via registry")
    ok, rep = tools["voice_gallery"]["run"]({})
    refs = {v["id"]: v for v in rep["voices"] if v["kind"] == "user_ref"}
    check(ok and refs["mine"]["usable_for_clone"] is True
          and refs["mystery"]["usable_for_clone"] is False,
          "j gallery: consented ref usable, unconsented not")
    check(all(v.get("licence") for v in rep["voices"]),
          "j every gallery voice carries a licence")

check("voice_clone_speak" in engine_instructions.ENGINE_CORE,
      "j ENGINE_CORE carries the voice-tools rule")

print(f"voicetooltest: {PASS} checks passed")
