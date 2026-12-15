"""Test 2/10 (2026-12-15): locked Divi Telugu is never faked.

Divi Telugu = OmniVoice (CC-BY-NC pretrained weights), so Julie's
normal paid/monetized pipeline must refuse it upfront -- never
Edge Telugu, never Tripti/IndicF5 relabelled. Tripti remains the
honestly-named IndicF5 fallback.
Run: python3 divivoicetest.py
"""
import asyncio
import sys

import spec_engine as se

fails = []
def ok(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)

for prompt in (
    "10 minutes Telugu video, Divi voice",
    "Divi Telugu voice lo video chey",
    "Telugu video, voice: Divi",
    "Telugu video with OmniVoice narration",
    "use Divi for narration, Telugu video",
):
    spec = se.extract_spec(prompt)
    problems = se.capability_check(spec, kind="long")
    ok(f"blocked upfront: {prompt!r}",
       bool(problems) and "CC-BY-NC" in problems[0]["reason"]
       and "not Divi" in problems[0]["alternative"])

# LLM-shaped spec values are caught in the resolver too.
spec = [{"id": "R1", "type": "language", "value": "te", "quote": "Telugu"},
        {"id": "R2", "type": "voice", "value": "Divi (OmniVoice)",
         "quote": "Divi"}]
ok("LLM-shaped Divi value blocked",
   "CC-BY-NC" in se.capability_check(spec, kind="long")[0]["reason"])

# Honest fallback still routes, named as IndicF5/Tripti.
spec = se.extract_spec("10 minutes Telugu video, Tripti voice")
cfg = se.resolve_render_config(spec, kind="long")
ok("fallback order routes to tripti", cfg["voice_id"] == "tripti")
ok("fallback engine is indicf5-fixed, not Divi",
   cfg["voice_choice"]["engine"] == "indicf5-fixed"
   and "divi" not in str(cfg["voice_choice"]).lower())

# A video merely ABOUT Divi, with an ordinary voice, is not blocked.
spec = se.extract_spec("Divi app gurinchi video chey, female voice")
ok("topic mention of Divi not blocked",
   not se.capability_check(spec, kind="long"))

# Defence in depth: direct synth_voice callers cannot bypass.
import doc  # noqa: E402
try:
    asyncio.run(doc.synth_voice("test", "divi", "calm", "/tmp/divi-never.mp3"))
    ok("doc.synth_voice('divi') raises", False)
except RuntimeError as e:
    ok("doc.synth_voice('divi') raises CC-BY-NC, no Edge/IndicF5",
       "CC-BY-NC" in str(e))

import hark_produce as hp  # noqa: E402
_ok, _info = hp.divi_voice("test", "te", "/tmp/divi-never.wav")
ok("divi_voice(te) refuses instead of IndicF5-default fake",
   not _ok and "CC-BY-NC" in _info["error"])

print(f"\n{len(fails)} failures")
sys.exit(1 if fails else 0)
