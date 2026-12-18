#!/usr/bin/env python3
"""ROUND-4 tests — one block per fix from the third film's QC
("The Rise of Electric Cars: Revolution on Wheels", job 2035f85b).

Fix 1: TOPIC LOCK — AUTO dedupe vs delivered history + exclusions
       (outline), compliance topic verdict, top-up coherence gate.
Fix 2: FACT GATE on every pass — per-pass events recorded, plan()
       fails closed in documentary contexts, make_video refuses an
       ungated plan_override, an ungated top-up never joins.
Fix 3: vision verifier decisiveness — "uncertain" is retried
       forced-choice, then resolves to pass/fail or UNDECIDED;
       indecision > 50% is declared an outage; undecided pool
       picks are flagged keyword_only.
Fix 4: chapter throughput cap — per-chapter budget shares; a
       chapter's optional passes stop at its own share and every
       chapter is still attempted.
Fix 5: depiction-budget counter — plan-level mix, DEPICTION FAIL
       rides the chapter fix loop.
Fix 6: frame_qc broadcast-shapes crash — backgrounds are built at
       the extracted frame's own shape (landscape included).
Fix 7: v87test taste-pack pin is integrity-based (asserted here
       against the same pack the pin reads).
Fold-ins: packaging grades the DELIVERED title, never "Auto".

Run: python3 round4test.py
"""
import asyncio
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

fails = []


def T(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name
          + (f" — {extra}" if extra and not cond else ""))
    if not cond:
        fails.append(name)


_FG = {"claims": 2, "rewrite_round": False, "removed": [],
       "dropped_scenes": []}

# ================= Fix 1a: outline topic lock =================
import long_video
import topic_lock as tl

T("F1a 'electric cars' and 'electric vehicles' are the same "
  "subject", tl.topics_collide("The Rise of Electric Vehicles",
                               "The Rise of Electric Cars: "
                               "Revolution on Wheels"))
T("F1a unrelated subjects do not collide",
  not tl.topics_collide("The Rise of Electric Vehicles",
                        "The Hidden Life of Urban Bees"))
T("F1a exclusion hits through the synonym fold",
  tl.exclusion_hit("The Rise of Electric Cars",
                   ["electric vehicles"]) == "electric vehicles")
_ex = tl.parse_exclusions(
    "make a 10 minute long documentary, topic AUTO, choose a "
    "strong subject, not electric vehicles and not bees please")
T("F1a exclusions parse from the owner's own words",
  "electric vehicles" in _ex and "bees" in _ex, str(_ex))
T("F1a manner phrases are not topic exclusions ('not too long')",
  tl.parse_exclusions("make a documentary about the moon, "
                       "not too long") == [])


def _outline_json(title):
    return json.dumps({"title": title, "chapters": [
        {"title": "One", "brief": "first part", "minutes": 1},
        {"title": "Two", "brief": "second part", "minutes": 1}]})


_picks = {"n": 0}


def _chat_repick(messages):
    _picks["n"] += 1
    if _picks["n"] == 1:
        return _outline_json("The Rise of Electric Cars")
    return _outline_json("The Hidden Life of Urban Bees")


_out = long_video.outline(
    "topic AUTO, long documentary", _chat_repick, target_minutes=2,
    topic_history=["The Rise of Electric Vehicles"],
    exclusions=["electric vehicles"])
T("F1a a colliding AUTO pick is rejected and re-picked",
  _out["title"] == "The Hidden Life of Urban Bees"
  and _picks["n"] == 2, str(_out)[:200])

try:
    long_video.outline(
        "topic AUTO, long documentary",
        lambda m: _outline_json("Electric Cars Forever"),
        target_minutes=2,
        topic_history=["The Rise of Electric Vehicles"],
        exclusions=[])
    _raised = ""
except ValueError as e:
    _raised = str(e)
T("F1a when every pick collides the conflict is stated plainly",
  "TOPIC LOCK" in _raised, _raised[:200])

_out2 = long_video.outline(
    "a documentary about electric vehicles",
    lambda m: _outline_json("The Rise of Electric Cars"),
    target_minutes=2,
    topic_history=["The Rise of Electric Vehicles"],
    exclusions=[])
T("F1a an explicitly ordered topic is NOT history-blocked",
  _out2["title"] == "The Rise of Electric Cars")

# ================= Fix 1b: compliance topic verdict =================
import compliance as comp

_SPEC_AUTO = [{"id": "R1", "type": "topic",
               "value": "AUTO (choose strong documentary subject)",
               "quote": "topic AUTO"}]
_v = comp.requirement_verdicts(
    _SPEC_AUTO, {}, {"title": "The Rise of Electric Cars",
                     "topic": "electric cars",
                     "topic_history": ["The Rise of Electric Vehicles"],
                     "topic_exclusions": ["electric vehicles"]}, {})
T("F1b film 3's verdict is now FAIL (exclusion + repeat), not "
  "the word-match PASS",
  _v[0]["status"] == "FAIL" and "Electric Cars" in _v[0]["evidence"],
  str(_v))
_v = comp.requirement_verdicts(
    _SPEC_AUTO, {}, {"title": "The Hidden Life of Urban Bees",
                     "topic": "urban bees",
                     "topic_history": ["The Rise of Electric Vehicles"],
                     "topic_exclusions": ["electric vehicles"]}, {})
T("F1b a clean AUTO pick PASSes against history + exclusions",
  _v[0]["status"] == "PASS", str(_v))
_v = comp.requirement_verdicts(
    _SPEC_AUTO, {}, {"title": "The Hidden Life of Urban Bees",
                     "topic": "urban bees"}, {})
T("F1b an AUTO pick with nothing on record is UNVERIFIED",
  _v[0]["status"] == "UNVERIFIED", str(_v))
_v = comp.requirement_verdicts(
    [{"id": "R1", "type": "topic", "value": "electric vehicles",
      "quote": "electric vehicles"}], {},
    {"title": "The Rise of Electric Cars", "topic": "electric cars"},
    {})
T("F1b a concrete topic is covered via the synonym fold",
  _v[0]["status"] == "PASS", str(_v))
_v = comp.requirement_verdicts(
    [{"id": "R1", "type": "topic", "value": "the deep ocean",
      "quote": "the deep ocean"}], {},
    {"title": "The Rise of Electric Cars", "topic": "electric cars"},
    {})
T("F1b a concrete topic the film did not deliver FAILs",
  _v[0]["status"] == "FAIL", str(_v))

# ============ Fix 1c + 2 + 4 + 5: render_chapters rigs ============
import doc

_EV_OUTLINE = {"title": "The Rise of Electric Cars", "chapters": [
    {"title": "Why Electric Cars Won",
     "brief": "electric vehicles, batteries and charging reshape "
              "cities", "minutes": 2}]}
_EV_MAIN = [
    "Electric cars are quietly taking over city streets.",
    "Battery packs now store far more energy than a decade ago.",
    "Charging networks are spreading along every highway.",
]
_SEATBELT_TOPUP = [
    "Did you know most drivers wear their seatbelts wrong?",
    "A twisted lap belt can cause serious internal injuries.",
    "Seatbelt reminder alerts now chime in every new model.",
]
_EV_TOPUP = [
    "In Norway, electric cars took most new car sales last year.",
    "Oslo is replacing diesel buses with electric ones.",
    "Battery factories are hiring across three continents.",
]


def _run_chapters(ext_scenes, outline=_EV_OUTLINE, main_dur=59.0,
                  ext_gate=True, deadline=None, ext_dur=60.0):
    orig_mv, orig_join = doc.make_video, long_video._join_clips
    orig_probe = long_video._probe_duration
    joins = {"n": 0}

    async def _mv(brief, chat, **kw):
        if "EXTENSION" in brief:
            plan = {"scenes": ext_scenes}
            if ext_gate:
                plan["fact_gate"] = dict(_FG)
            return {"path": "ext.mp4", "duration": ext_dur,
                    "compliance": {"checks": []}, "plan": plan}
        return {"path": "ch1.mp4", "duration": main_dur,
                "compliance": {"checks": []},
                "plan": {"fact_gate": dict(_FG),
                         "scenes": [{"vo": v} for v in _EV_MAIN]}}

    def _fake_join(paths, out):
        joins["n"] += 1
        return out

    doc.make_video = _mv
    long_video._join_clips = _fake_join
    long_video._probe_duration = lambda p: 119.0
    try:
        out = []
        wd = tempfile.mkdtemp(prefix="r4_ch_")
        asyncio.run(long_video.render_chapters(
            outline, lambda m: "{}", wd, results_out=out,
            deadline=deadline, spec=None, cfg={"kind": "long"}))
        return out, joins["n"]
    finally:
        doc.make_video = orig_mv
        long_video._join_clips = orig_join
        long_video._probe_duration = orig_probe


_res, _jn = _run_chapters([{"vo": v} for v in _SEATBELT_TOPUP])
T("F1c the seatbelt top-up is REJECTED as topic drift (no join)",
  _jn == 0 and _res and "topic drift" in str(
      _res[0].get("topup_rejected")), str(_res)[:300])
T("F1c the coherence report rides the chapter record",
  _res and (_res[0].get("topup_coherence") or {}).get("coherent")
  is False, str(_res)[:300])
_res, _jn = _run_chapters([{"vo": v} for v in _EV_TOPUP])
T("F1c an on-subject top-up joins as before",
  _jn == 1 and _res and _res[0].get("topped_up") is True,
  str(_res)[:300])
T("F2 every pass left a fact-gate event on the chapter record",
  _res and [p["pass"] for p in _res[0].get("fact_gate_passes") or []]
  == ["main", "topup"], str(_res)[:300])
_res, _jn = _run_chapters([{"vo": v} for v in _EV_TOPUP],
                          ext_gate=False)
T("F2 an UNGATED top-up never joins (fail closed at the join)",
  _jn == 0 and _res and "no fact-gate event" in str(
      _res[0].get("topup_rejected")), str(_res)[:300])

# ================= Fix 2: plan/make_video fail closed =================
import anti_boring
import research as _research_mod

_orig_fg, _orig_res = anti_boring.fact_gate, \
    _research_mod.build_research_record
anti_boring.fact_gate = lambda *a, **k: (_ for _ in ()).throw(
    RuntimeError("gate exploded"))
_research_mod.build_research_record = lambda topic: []
_PLAN_JSON = json.dumps({
    "title": "TEST FILM", "topic": "electric cars",
    "scenes": [{"vo": f"Scene {i} speaks plainly about cars.",
                "visual": "chat", "mood": "calm", "label": f"S{i}"}
               for i in range(4)]})
try:
    doc.plan("Long video 'X', chapter 1 of 2: Cars.",
             lambda m: _PLAN_JSON, cfg={"kind": "long"})
    _plan_raise = ""
except RuntimeError as e:
    _plan_raise = str(e)
finally:
    anti_boring.fact_gate = _orig_fg
    _research_mod.build_research_record = _orig_res
T("F2 plan() fails closed when the gate cannot run (doc context)",
  "FACT GATE fail-closed" in _plan_raise, _plan_raise[:200])


async def _mv_override():
    return await doc.make_video(
        "Long video 'X', chapter 1 of 2: Cars.", lambda m: "{}",
        plan_override={"title": "X", "scenes": [], "topic": "cars"},
        cfg={"kind": "long"})


try:
    asyncio.run(_mv_override())
    _mv_raise = ""
except RuntimeError as e:
    _mv_raise = str(e)
T("F2 make_video refuses a plan_override with no gate event",
  "FACT GATE fail-closed" in _mv_raise, _mv_raise[:200])

# ================= Fix 3: verifier decisiveness =================
import broll_verify

_td = tempfile.mkdtemp(prefix="r4_vis_")
_clip = os.path.join(_td, "clip.mp4")
subprocess.run(
    ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
     "-i", "testsrc=size=320x180:rate=10:duration=2",
     "-c:v", "libx264", "-pix_fmt", "yuv420p", _clip],
    check=True)

_calls = {"n": 0}


def _verdict_stub(seq):
    def v(frames, narration, why, forced=False):
        _calls["n"] += 1
        return seq[min(_calls["n"] - 1, len(seq) - 1)]
    return v


_calls["n"] = 0
_ver = broll_verify.BrollVerifier(
    call_budget=10,
    verifier=_verdict_stub([{"verdict": "uncertain", "reason": "?"},
                            {"verdict": "pass", "reason": "matches"}]))
_v, _r, _c = _ver.verify_candidate(
    {"id": "c1", "path": _clip}, "electric cars in the city",
    "electric cars", workdir=_td)
T("F3 an uncertain verdict is retried forced-choice and resolves",
  _v == "pass" and _ver.forced_retries == 1 and _ver.decisive == 1,
  f"{_v} / {_r}")

_calls["n"] = 0
_ver = broll_verify.BrollVerifier(
    call_budget=10,
    verifier=_verdict_stub([{"verdict": "uncertain", "reason": "?"}]))
_v, _r, _c = _ver.verify_candidate(
    {"id": "c2", "path": _clip}, "a line about nothing in frame",
    "nothing", workdir=_td)
T("F3 still-no-choice after the retry is UNDECIDED, not a keep",
  _v == "undecided" and _ver.undecided == 1, f"{_v} / {_r}")

_ver = broll_verify.BrollVerifier(
    call_budget=10,
    verifier=lambda frames, n, w: {"verdict": "uncertain",
                                   "reason": "stub"})
_v, _r, _c = _ver.verify_candidate(
    {"id": "c3", "path": _clip}, "another line", "another",
    workdir=_td)
T("F3 a 3-arg (pre-forced-mode) verifier still resolves undecided",
  _v == "undecided", f"{_v} / {_r}")

_ver = broll_verify.BrollVerifier(
    call_budget=20,
    verifier=_verdict_stub([{"verdict": "uncertain", "reason": "?"}]))
for _i in range(3):
    _ver.verify_candidate({"id": f"u{_i}", "path": _clip},
                          f"line number {_i} unique", "q",
                          workdir=_td)
_rep = _ver.report()
T("F3 >50% undecided is declared an outage in the report",
  _rep["outage"] is True and "INDECISIVE" in _rep.get("note", "")
  and _rep["undecided"] == 3, str(_rep))

# ================= Fix 4: chapter throughput cap =================
_SHARE_OUTLINE = {"title": "Three Chapters", "chapters": [
    {"title": f"C{i + 1}", "brief": "a chapter", "minutes": 1}
    for i in range(3)]}
_ext_calls = {"n": 0}


def _run_shares():
    orig_mv = doc.make_video
    orig_probe = long_video._probe_duration

    async def _mv(brief, chat, **kw):
        if "EXTENSION" in brief:
            if "chapter 1 of 3" in brief:
                _ext_calls["n"] += 1
            return {"path": "ext.mp4", "duration": 30.0,
                    "compliance": {"checks": []},
                    "plan": {"fact_gate": dict(_FG), "scenes": []}}
        if "chapter 1 of 3" in brief:
            await asyncio.sleep(1.2)  # chapter 1 eats past its share
        return {"path": "ch.mp4", "duration": 30.0,
                "compliance": {"checks": []},
                "plan": {"fact_gate": dict(_FG), "scenes": []}}

    doc.make_video = _mv
    long_video._probe_duration = lambda p: 30.0
    try:
        out = []
        wd = tempfile.mkdtemp(prefix="r4_sh_")
        asyncio.run(long_video.render_chapters(
            _SHARE_OUTLINE, lambda m: "{}", wd, results_out=out,
            deadline=time.monotonic() + 3.0,
            spec=None, cfg={"kind": "long"}))
        return out
    finally:
        doc.make_video = orig_mv
        long_video._probe_duration = orig_probe


_res = _run_shares()
T("F4 every chapter is attempted even when chapter 1 overspends",
  len(_res) == 3, f"{len(_res)} chapters")
T("F4 chapter 1's top-up is skipped once its share is spent",
  _ext_calls["n"] == 0 and not _res[0].get("topped_up"),
  str(_res[0])[:200])
T("F4 the chapter budget share is recorded (remaining / chapters "
  "left)", _res and abs(
      (_res[0].get("chapter_budget") or {}).get("share_s", 0) - 1.0)
  < 0.3, str(_res[0].get("chapter_budget")))

# ================= Fix 5: depiction counter =================
import depiction_qc as dq

T("F5 a source-backed beat is evidence",
  dq.classify_beat({"vo": "x", "visual": "chat",
                    "source_ref": "Electric car"}) == "evidence")
T("F5 a data visual carrying a spoken number is evidence",
  dq.classify_beat({"vo": "Sales rose 40 percent last year.",
                    "visual": "counter", "value": "40"}) == "evidence")
T("F5 footage whose queries name the line's subject is literal",
  dq.classify_beat({"vo": "Electric cars glide through the city.",
                    "visual": "chat", "has_footage": True,
                    "queries": ["electric cars city streets"]})
  == "literal")
T("F5 footage barely touching the line is context",
  dq.classify_beat({"vo": "Nobody saw the change coming.",
                    "visual": "chat", "has_footage": True,
                    "queries": ["aerial coastline waves"]})
  == "context")
T("F5 a symbolic visual is metaphor",
  dq.classify_beat({"vo": "The warning signs were everywhere.",
                    "visual": "icon_row"}) == "metaphor")
T("F5 a bare script scene is unclassifiable (excluded, not "
  "counted)", dq.classify_beat({"vo": "just words"}) is None)

_LIT = [{"vo": "Electric cars glide through city streets.",
         "visual": "chat", "has_footage": True,
         "queries": ["electric cars city"]} for _ in range(6)]
_rep = dq.depiction_report(_LIT)
T("F5 an all-literal chapter is over budget and FAILs",
  _rep["over_budget"] and _rep["literal_share"] == 1.0
  and dq.depiction_checks(_LIT)[0]["rule"] == "DEPICTION",
  str(_rep))
_MIX = _LIT[:1] + [
    {"vo": "Sales rose 40 percent.", "visual": "counter",
     "value": "40"},
    {"vo": "The mood shifted.", "visual": "icon_row"},
    {"vo": "Nobody saw it coming.", "visual": "chat",
     "has_footage": True, "queries": ["aerial coastline"]},
    {"vo": "A study counted the cost.", "visual": "chat",
     "source_ref": "Some Study"},
]
_rep = dq.depiction_report(_MIX)
T("F5 a mixed chapter at 20% literal is inside budget",
  not _rep["over_budget"] and _rep["literal_share"] == 0.2,
  str(_rep))


def _run_depiction():
    orig_mv = doc.make_video
    orig_probe = long_video._probe_duration
    calls = {"n": 0}

    async def _mv(brief, chat, **kw):
        calls["n"] += 1
        return {"path": "ch.mp4", "duration": 60.0,
                "compliance": {"checks": []},
                "plan": {"fact_gate": dict(_FG),
                         "scenes": [dict(s) for s in _LIT]}}

    doc.make_video = _mv
    long_video._probe_duration = lambda p: 60.0
    try:
        out = []
        wd = tempfile.mkdtemp(prefix="r4_dep_")
        asyncio.run(long_video.render_chapters(
            {"title": "T", "chapters": [
                {"title": "C1", "brief": "the only chapter",
                 "minutes": 1}]},
            lambda m: "{}", wd, results_out=out,
            spec=None, cfg={"kind": "long"}))
        return out, calls["n"]
    finally:
        doc.make_video = orig_mv
        long_video._probe_duration = orig_probe


_res, _ncalls = _run_depiction()
_dep_failed = [c for c in (_res[0].get("compliance") or {})
               .get("checks") or [] if c.get("rule") == "DEPICTION"
               and c.get("status") == "FAIL"]
T("F5 the DEPICTION FAIL rides the fix loop (identical-signature "
  "round stops it — dec18) and stays on the shipped chapter",
  _ncalls == 2 and _res[0].get("fix_rounds_used") == 1
  and len(_dep_failed) == 1
  and (_res[0].get("depiction") or {}).get("over_budget") is True,
  f"calls={_ncalls} res={str(_res)[:300]}")

# F5b (dec18 v75): a fix pass that shrinks the chapter (fresh
# make_video loses the top-up extension: 60s -> 13s) must NOT be
# accepted even when its FAIL count improves.
def _run_shrink():
    orig_mv = doc.make_video
    orig_probe = long_video._probe_duration
    calls = {"n": 0}
    async def _mv(brief, chat, **kw):
        calls["n"] += 1
        if calls["n"] == 1:
            return {"path": "ch.mp4", "duration": 60.0,
                    "compliance": {"checks": []},
                    "plan": {"fact_gate": dict(_FG),
                             "scenes": [dict(x) for x in _LIT]}}
        return {"path": "fix.mp4", "duration": 13.0,
                "compliance": {"checks": []},
                "plan": {"fact_gate": dict(_FG),
                         "scenes": [dict(x) for x in _MIX]}}
    doc.make_video = _mv
    long_video._probe_duration = lambda p: 60.0
    try:
        out = []
        wd = tempfile.mkdtemp(prefix="r4_shrink_")
        asyncio.run(long_video.render_chapters(
            {"title": "T", "chapters": [
                {"title": "C1", "brief": "the only chapter",
                 "minutes": 1}]},
            lambda m: "{}", wd, results_out=out,
            spec=None, cfg={"kind": "long"}))
        return out
    finally:
        doc.make_video = orig_mv
        long_video._probe_duration = orig_probe

_resS = _run_shrink()
T("F5b a shrinking fix pass is not accepted over the topped-up cut",
  _resS[0].get("duration") == 60.0
  and _resS[0].get("path") == "ch.mp4",
  f"res={str(_resS)[:300]}")

# F5c (dec18 v75 real chapter, 1308s): the fix render of a
# topped-up chapter must carry the extension narration in its
# brief — the bare brief re-rendered only the 13s main pass and
# the shrink guard threw the whole fix render away.
def _run_fix_brief():
    orig_mv, orig_join = doc.make_video, long_video._join_clips
    orig_probe = long_video._probe_duration
    briefs = []
    _fail = [{"rule": "FG-SHARE", "status": "FAIL", "scene": None,
              "detail": "no footage"}]
    async def _mv(brief, chat, **kw):
        briefs.append(brief)
        if "EXTENSION" in brief:
            return {"path": "ext.mp4", "duration": 47.0,
                    "compliance": {"checks": []},
                    "plan": {"fact_gate": dict(_FG),
                             "scenes": [{"vo": v}
                                        for v in _EV_TOPUP]}}
        if "COMPLIANCE FIXES" in brief:
            return {"path": "fix.mp4", "duration": 60.0,
                    "compliance": {"checks": list(_fail)},
                    "plan": {"fact_gate": dict(_FG),
                             "scenes": [{"vo": v}
                                        for v in _EV_MAIN]}}
        return {"path": "ch1.mp4", "duration": 13.0,
                "compliance": {"checks": list(_fail)},
                "plan": {"fact_gate": dict(_FG),
                         "scenes": [{"vo": v} for v in _EV_MAIN]}}
    doc.make_video = _mv
    long_video._join_clips = lambda paths, out: out
    long_video._probe_duration = lambda p: 60.0
    try:
        out = []
        wd = tempfile.mkdtemp(prefix="r4_fixbrief_")
        asyncio.run(long_video.render_chapters(
            _EV_OUTLINE, lambda m: "{}", wd, results_out=out,
            spec=None, cfg={"kind": "long"}))
        return out, briefs
    finally:
        doc.make_video = orig_mv
        long_video._join_clips = orig_join
        long_video._probe_duration = orig_probe

_resB, _briefsB = _run_fix_brief()
_fix_brief = next((b for b in _briefsB
                   if "COMPLIANCE FIXES" in b), "")
T("F5c fix brief of a topped-up chapter carries the full "
  "narration (main + extension)",
  "KEEP THE FULL NARRATION" in _fix_brief
  and all(v in _fix_brief for v in _EV_MAIN + _EV_TOPUP),
  f"briefs={len(_briefsB)} fix={_fix_brief[:200]}")

# F5d (dec18 v75 real chapter): the 47s top-up rendered 65s
# (chapter 78.7s vs 60s budget) — 17 short scenes, each carrying
# ~1s of gap/transition over its speech. The extension brief must
# cap scenes and size words by speech seconds after overhead.
_ext_brief = next((b for b in _briefsB if "EXTENSION" in b), "")
_sz47 = long_video.topup_sizing(47)
# the stub chapter is 2 min with a 13s main pass: missing 107s,
# cap 18 scenes, speech 89s after overhead -> 222 words.
T("F5d top-up brief caps scenes and sizes words after overhead",
  _sz47 == {"max_scenes": 8, "words": 98, "words_per_scene": 12, "chars": 552}
  and "at most 18 scenes" in _ext_brief
  and "about 222 words" in _ext_brief,
  f"sizing={_sz47} ext={_ext_brief[:300]}")
# F5e (dec18 audit): per-scene guidance must agree with the total
# budget at every size — the old fixed "12-16 words each" told the
# writer ~2x the budget on a small (13s) top-up.
_sz13 = long_video.topup_sizing(13)
T("F5e top-up per-scene words agree with total budget",
  _sz13["words_per_scene"] == 8
  and all(abs(long_video.topup_sizing(m)["words_per_scene"]
              * long_video.topup_sizing(m)["max_scenes"]
              - long_video.topup_sizing(m)["words"])
          <= long_video.topup_sizing(m)["max_scenes"] / 2
          for m in range(13, 181))
  and "about 12 words per scene" in _ext_brief
  and "12-16 words" not in _ext_brief,
  f"sz13={_sz13} ext={_ext_brief[:300]}")

# F5f (dec18 audit): a joined top-up outside 80-120% of budget
# must not be summarised as "reached length" (78.7s on a 60s
# budget is 131% — over, not reached).
T("F5f joined top-up duration band is honest",
  long_video.chapter_duration_band(78.7, 60) == "over"
  and long_video.chapter_duration_band(47, 60) == "under"
  and long_video.chapter_duration_band(48, 60) == "in_band"
  and long_video.chapter_duration_band(72, 60) == "in_band"
  and long_video.chapter_duration_band(0, 60) == "unverified")

# ================= Fix 6: frame_qc broadcast shapes =================
import numpy as np

_bg = doc._qc_bg_gray("calm", "A", None, (152, 270))
T("F6 a landscape frame's background is built at ITS shape",
  _bg.shape == (152, 270), str(_bg.shape))
_bg2 = doc._qc_bg_gray("calm", "A", None, (480, 270))
T("F6 a portrait frame's background keeps the portrait shape",
  _bg2.shape == (480, 270), str(_bg2.shape))
_frame = np.zeros((152, 270), dtype=np.float32)
_diff = float(np.abs(_frame - _bg).mean())
T("F6 frame-minus-background broadcasts cleanly (the old crash)",
  _diff >= 0.0)

_td6 = tempfile.mkdtemp(prefix="r4_fq_")
_vid6 = os.path.join(_td6, "land.mp4")
subprocess.run(
    ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi",
     "-i", "color=c=navy:s=320x180:d=1", "-pix_fmt", "yuv420p",
     _vid6], check=True)
_orig_sf, _orig_qa, _orig_qg = doc.scene_frame, doc._qc_audit, \
    doc._qc_geometry
doc.scene_frame = lambda *a, **k: (
    None, (10, 10, 60, 60), (10, 80, 60, 100), None, None)
doc._qc_audit = lambda sc, i: []
doc._qc_geometry = lambda *a, **k: ([], [])
try:
    _fq = doc.frame_qc(
        {"scenes": [{"vo": "A line.", "mood": "calm",
                     "visual": "chat", "d": 1.0, "label": "LINE"}],
         "look": "A", "starts": [0.0]}, _vid6, _td6)
finally:
    doc.scene_frame, doc._qc_audit, doc._qc_geometry = \
        _orig_sf, _orig_qa, _orig_qg
T("F6 frame_qc on a LANDSCAPE film has no broadcast flaw",
  not any("broadcast" in f for f in _fq["flaws"]),
  str(_fq["flaws"])[:300])

# F6b (dec18 render-speed/cache audit): the frame caches keyed
# without (W, H) served a stale PORTRAIT background/parallax to a
# LANDSCAPE chapter when make_video switched canvas in one
# process — scene_frame's alpha_composite then raised "images do
# not match". Size is part of every frame-cache key now; a repeat
# at the same size still hits the cache (no re-render).
_W0, _H0 = doc.W, doc.H
doc._bg.clear(); doc._par.clear(); doc._SIMG.clear()
try:
    doc.W, doc.H = 540, 960
    _b1 = doc.background("mystery", "D", "fact")
    _p1 = doc._parallax_layer("mystery", "D", 0)
    _n_bg = len(doc._bg)
    _b1b = doc.background("mystery", "D", "fact")
    doc.W, doc.H = 960, 540
    _b2 = doc.background("mystery", "D", "fact")
    _p2 = doc._parallax_layer("mystery", "D", 0)
    doc.W, doc.H = 540, 960
    _b3 = doc.background("mystery", "D", "fact")
    _imgp = os.path.join(_td6, "backdrop.png")
    doc.Image.new("RGB", (64, 64), (40, 80, 120)).save(_imgp)
    _sp = {"sceneimg": {0: {"path": _imgp, "blur": False}},
           "scenes": [{"d": 6.0}]}
    _s1 = doc._sceneimg_frame(_sp, 0, 0.0)
    doc.W, doc.H = 960, 540
    _s2 = doc._sceneimg_frame(_sp, 0, 0.0)
    T("F6b frame caches are keyed by canvas size (no stale "
      "portrait frame in a landscape chapter)",
      _b1.size == (540, 960) and _b2.size == (960, 540)
      and _p1.size == (540, 960) and _p2.size == (960, 540)
      and _s1.size == (540, 960) and _s2.size == (960, 540)
      and len(doc._SIMG) == 2,
      f"bg {_b1.size}->{_b2.size} par {_p1.size}->{_p2.size} "
      f"simg {len(doc._SIMG)}")
    T("F6b same-size repeats still hit the cache (no re-render)",
      _b1b.size == (540, 960) and _b3.size == (540, 960)
      and len(doc._bg) == _n_bg + 1,
      f"bg entries {_n_bg}->{len(doc._bg)}")
finally:
    doc.W, doc.H = _W0, _H0
    doc._bg.clear(); doc._par.clear(); doc._SIMG.clear()

# F6c (dec18): PART/_DUST coords were import-time portrait pixels
# (x in 0..1080) — a landscape chapter got no particles/dust on
# its right ~44%. Fractions now, scaled at draw. Transition
# endpoint frames (next scene t=0 / outro t=0) were re-rendered
# every frame of the TR window; cached per plan+canvas now.
T("F6c particle/dust coords are canvas fractions (landscape "
  "right side covered)",
  all(0 <= x <= 1 and 0 <= y <= 1 for x, y, *_ in doc.PART + doc._DUST)
  and max(x for x, *_ in doc.PART) > 0.9
  and max(x for x, *_ in doc._DUST) > 0.9,
  f"part max x {max(x for x,*_ in doc.PART):.2f} "
  f"dust max x {max(x for x,*_ in doc._DUST):.2f}")
_calls = {"n": 0}
def _mk():
    _calls["n"] += 1
    return doc.Image.new("RGB", (8, 8), (10, 20, 30))
_p6 = {"starts": [0.0, 5.0], "voice_end": 10.0}
_a = doc._endpoint(_p6, ("scene", 1), _mk)
_a.putpixel((0, 0), (255, 0, 0))  # mutate the handed-out copy
_b = doc._endpoint(_p6, ("scene", 1), _mk)
_p6b = {"starts": [0.0, 6.0], "voice_end": 10.0}
_c = doc._endpoint(_p6b, ("scene", 1), _mk)
T("F6c transition endpoint rendered once per plan, copies "
  "isolated, new plan re-renders",
  _calls["n"] == 2 and _b.getpixel((0, 0)) == (10, 20, 30),
  f"renders {_calls['n']} px {_b.getpixel((0, 0))}")

# F6d (dec18): scene_frame rebuilt the code-drawn base (bg + 4
# parallax composites + scene_bg) EVERY frame though parallax
# offsets tick only every 5-15 frames; outro re-rendered every
# frame though pop() saturates at t>=0.5 (static end card).
_W0, _H0 = doc.W, doc.H
doc.W, doc.H = 540, 960
doc._BASE.clear(); doc._OUTRO.clear()
try:
    _pb = {"look": "D"}
    _scb = {"section": "fact"}
    _bb1 = doc._base_bg(_pb, _scb, "mystery", "D", 1.00)
    _bb1.putpixel((0, 0), (255, 0, 0))  # mutate handed-out copy
    _bb2 = doc._base_bg(_pb, _scb, "mystery", "D", 1.03)  # same offsets
    _n1 = len(doc._BASE)
    _bb3 = doc._base_bg(_pb, _scb, "mystery", "D", 1.50)  # offset ticked
    _po = {"scenes": [{"mood": "mystery", "section": "fact"}],
           "look": "D", "end_question": "Did you know this?"}
    _o1 = doc.outro(_po, 0.6)
    _o1.putpixel((0, 0), (255, 0, 0))
    _o2 = doc.outro(_po, 0.9)
    _o3 = doc.outro(_po, 0.2)  # animating: must not use static cache
    T("F6d base bg cached per parallax offset, copies isolated, "
      "offset tick re-renders",
      _n1 == 1 and len(doc._BASE) == 2
      and _bb2.getpixel((0, 0)) != (255, 0, 0)
      and _bb2.size == (540, 960) and _bb3.size == (540, 960),
      f"base entries {_n1}->{len(doc._BASE)}")
    T("F6d outro static frame cached (t>=0.5), copies isolated",
      len(doc._OUTRO) == 1 and _o2.getpixel((0, 0)) != (255, 0, 0)
      and _o2.size == (540, 960) and _o3.size == (540, 960),
      f"outro entries {len(doc._OUTRO)}")
finally:
    doc.W, doc.H = _W0, _H0
    doc._BASE.clear(); doc._OUTRO.clear()


# F6e (dec18): label() pops/alpha/underline saturate by ~0.8s but
# shadow+text re-measured/re-drew every frame. Static overlay crop
# cache; animating frames unchanged; composite over the pattern-
# break highlight bar must match the direct draw exactly.
doc._LABEL.clear()
def _lab(t, bar=False, text="THE BILL IS LYING", direct=False):
    _im = doc.Image.new("RGBA", (doc.W, doc.H), (0, 0, 0, 0))
    _d = doc.ImageDraw.Draw(_im, "RGBA")
    if bar:
        _d.rectangle([90, 205, 990, 365], fill=(255, 210, 0, 90))
    (doc._label_draw if direct else doc.label)(
        _d, text, t, (255, 120, 0), 0, keyword="BILL",
        **({} if direct else {"static_cache": not bar}))
    return _im
_a1 = _lab(0.1)                      # animating: no cache entry
_n_anim = len(doc._LABEL)
_s1 = _lab(2.0); _s1.putpixel((0, 0), (255, 0, 0))  # mutate handed frame
_s2 = _lab(5.0)
_sd = _lab(2.0, direct=True)
_b1 = _lab(2.0, bar=True); _bd = _lab(2.0, bar=True, direct=True)
_o1 = _lab(2.0, text="OTHER TITLE HERE")
T("F6e static label cached once, exact vs direct draw, bar composite exact",
  _n_anim == 0 and len(doc._LABEL) == 2
  and _s2.tobytes() == _sd.tobytes() and _b1.tobytes() == _bd.tobytes()
  and _a1.tobytes() != _s2.tobytes(),
  f"cache anim={_n_anim} after={len(doc._LABEL)}")
doc._LABEL.clear()

# F6f (dec18): outro y=700 was portrait-only; on 1920x1080 the
# JULIE line clipped off the bottom (y~1070-1210 > 1080).
_po2 = {"scenes": [{"mood": "mystery", "section": "fact"}],
        "look": "A", "end_question": "Did you know this really?"}
_yr = {}
for _w, _h in ((1080, 1920), (1920, 1080)):
    doc.W, doc.H = _w, _h; doc._OUTRO.clear()
    _im = doc.outro(_po2, 1.0)
    _bg = doc.background("mystery", "A", "fact")
    _d = abs(_im.convert("L").tobytes().__len__() - 0)  # size sanity
    import numpy as _np
    _diff = abs(_np.asarray(_im).astype(int)
                - _np.asarray(_bg).astype(int)).sum(axis=2)
    _ys = _np.where(_diff > 30)[0]
    _yr[(_w, _h)] = (int(_ys.min()), int(_ys.max()))
doc.W, doc.H = 1080, 1920; doc._OUTRO.clear()
T("F6f outro fits landscape, portrait unchanged position",
  _yr[(1920, 1080)][1] < 1040 and _yr[(1080, 1920)][0] >= 700,
  str(_yr))

# F6g (dec18): zone Y coords (title 120-450, visual 480-1410) are
# portrait-authored; raw on 1920x1080 they clipped visuals off the
# bottom (ff bbox bottom hit 1080). _zy scales by H/1920; portrait
# must stay exact.
from PIL import Image as _Im, ImageDraw as _Id
_zr = {}
for _w, _h in ((1080, 1920), (1920, 1080)):
    doc.W, doc.H = _w, _h
    _lay = _Im.new("RGBA", (_w, _h), (0, 0, 0, 0))
    _Id.Draw(_lay).rectangle([_w//2-260, _h//3, _w//2+260, _h//3+280],
                             fill=(255, 0, 0, 255))
    _zr[(_w, _h)] = doc._ff_fill(_lay, doc._zy(480), doc._zy(1410)).getbbox()
doc.W, doc.H = 1080, 1920
T("F6g visual band scales to canvas, portrait exact",
  doc._zy(480) == 480 and doc._zy(1410) == 1410
  and _zr[(1920, 1080)][3] < 1080 and _zr[(1920, 1080)][1] >= 270,
  str(_zr))

# F6h (dec18): _qc_geometry thresholds + source bbox were portrait-raw:
# on 1920x1080 the caption band sat off-frame (intrusion never flagged)
# while clean landscape scenes got false title/header flaws. _zy now.
doc.W, doc.H = 1920, 1080
_qbad = doc._qc_geometry((400,300,1500,900),(600,70,1300,240),False)[0]
_qok = doc._qc_geometry((400,300,1500,780),(600,70,1300,240),True,
                        src_bb=(800,doc._zy(1782),1100,doc._zy(1818)))[0]
doc.W, doc.H = 1080, 1920
_qp = doc._qc_geometry((200,600,880,1300),(300,150,780,400),True,
                       src_bb=(400,1782,680,1818))[0]
T("F6h QC zones scale to canvas, portrait exact",
  any("caption band" in f for f in _qbad) and _qok == [] and _qp == [],
  f"{_qbad} | {_qok} | {_qp}")

# F6i (dec18): background glow centre/radii + character baseline were
# portrait-raw (860/520/620, by=1530): on 1920x1080 the glow peaked
# at 64% height (portrait 48%) and the character pasted fully
# off-frame. Scaled to canvas; portrait exact.
import numpy as _np
_pk = {}
for _w, _h in ((1080, 1920), (1920, 1080)):
    doc.W, doc.H = _w, _h
    _col = _np.asarray(doc.background("calm")).astype(int)[:, _w // 2].sum(axis=1)
    _sm = _np.convolve(_col, _np.ones(31) / 31, mode="same")
    _pk[(_w, _h)] = (int(_np.argmax(_sm[31:-31])) + 31) / _h
doc.W, doc.H = 1920, 1080
_ch = _Im.new("RGB", (1920, 1080), (0, 0, 0))
doc.character(_ch, "calm", 0.0, (90, 170, 255))
_chbb = _ch.getbbox()
doc.W, doc.H = 1080, 1920
T("F6i glow + character scale to canvas, portrait exact",
  0.42 <= _pk[(1080, 1920)] <= 0.55 and 0.42 <= _pk[(1920, 1080)] <= 0.55
  and _chbb is not None and _chbb[3] <= 1080,
  f"peak_frac={_pk} char_bbox={_chbb}")

# F6j (dec18): label headline 132/96 + 908 safe width were portrait-raw
# while title-zone Y scales via _zy: landscape two lines 73px apart
# under a 96px floor overlapped, long labels overflowed the frame.
_lb = {}
for _w, _h in ((1080, 1920), (1920, 1080)):
    doc.W, doc.H = _w, _h
    _im = _Im.new("RGBA", (_w, _h), (0, 0, 0, 0))
    doc._label_draw(_Id.Draw(_im, "RGBA"),
                    "THE QUICK BROWN FOX JUMPS OVER LAZY DOGS AGAIN TODAY",
                    2.0, (255, 200, 0), 0)
    _lb[(_w, _h)] = (doc._label_metrics(), _im.getbbox())
doc.W, doc.H = 1080, 1920
T("F6j label size/safe-width scale to canvas, portrait exact",
  _lb[(1080, 1920)][0] == (132, 96, 908.0)
  and _lb[(1920, 1080)][0][0] == 74 and _lb[(1920, 1080)][0][1] == 54
  and 0 < _lb[(1920, 1080)][1][0] and _lb[(1920, 1080)][1][2] < 1920
  and 0 < _lb[(1080, 1920)][1][0] and _lb[(1080, 1920)][1][2] < 1080,
  str(_lb))

# F6k (dec18): caption side margin 80 + outline/shadow 6/3 were
# portrait-raw while font/MarginV scale with H: landscape captions
# nearer the edge proportionally, outline 11% of the 54px font.
import tempfile as _tf
_cm = {}
for _w, _h in ((1080, 1920), (1920, 1080)):
    doc.W, doc.H = _w, _h
    _ass = _tf.mktemp(suffix=".ass")
    doc.write_ass({"lang": "en", "render_config": {"kind": "long"},
                   "scenes": [{"words": [(0.0, 0.5, "hello"),
                                          (0.5, 0.5, "world")],
                               "vo": "hello world", "adur": 1.0}],
                   "starts": [0.0]}, _ass)
    _style = [l for l in open(_ass) if l.startswith("Style: K,")][0]
    _cm[(_w, _h)] = (doc._caption_style_metrics(), _style.strip())
doc.W, doc.H = 1080, 1920
T("F6k caption margin/outline/shadow scale to canvas, portrait exact",
  _cm[(1080, 1920)][0] == (80, 6, 3)
  and _cm[(1920, 1080)][0] == (142, 3, 2)
  and ",1,0,0,0,100,100,1,0,3,6,3,2,80,80,200,1" in _cm[(1080, 1920)][1]
  and ",1,0,0,0,100,100,1,0,3,3,2,2,142,142,112,1" in _cm[(1920, 1080)][1],
  str(_cm))

# F6l (dec18): source line fixed 34px clipped long research titles
# (74 chars = 931px on the 720 layer, bbox 0-720) and doc's QC bbox
# used portrait-raw 34px*1.5 on landscape too.
import visuals_lib as _VL
_long_src = ("Source: National Family Health Survey (NFHS-5) "
             "2019-21, Ministry of Health")
_sl_lay = _VL.VIS["source_line"](2.0, 0.0, 0.4, text=_long_src, y=1200)
_sl_bb = _sl_lay.getchannel("A").getbbox()
T("F6l source line shrinks to fit, short line exact 34px",
  _VL.source_font("Source: MoHFW 2023").size == 34
  and _VL.source_font(_long_src).size < 34
  and _sl_bb[0] > 0 and _sl_bb[2] < 720,
  f"long size={_VL.source_font(_long_src).size} bbox={_sl_bb}")

# F6m (dec18): outro end-card 96/130/110/120 portrait-raw — landscape
# question font 8.9% of height vs 5% portrait.
import doc as _docm
_docm.W, _docm.H = 1080, 1920
_om_p = _docm._outro_metrics()
_docm.W, _docm.H = 1920, 1080
_om_l = _docm._outro_metrics()
_docm.W, _docm.H = 1080, 1920
T("F6m outro metrics scale to canvas, portrait exact",
  _om_p == (96, 130, 110, 120) and _om_l == (54, 73, 62, 68),
  f"portrait={_om_p} landscape={_om_l}")

# F6n (dec18): horizontal margins portrait-raw — highlight pad 24 and
# outro wrap margin 80/side were 2.2%/7.4% of portrait width but only
# 1.25%/4.2% on 1920 landscape, crowding edges.
_docm.W, _docm.H = 1080, 1920
_zx_p = (_docm._zx(24), _docm._zx(80))
_docm.W, _docm.H = 1920, 1080
_zx_l = (_docm._zx(24), _docm._zx(80))
_docm.W, _docm.H = 1080, 1920
T("F6n horizontal margins scale to canvas, portrait exact",
  _zx_p == (24, 80) and _zx_l == (43, 142),
  f"portrait={_zx_p} landscape={_zx_l}")

# F6o (dec18): character x=175 + pawn scale 0.55 portrait-raw —
# landscape left-edge hug (9% vs 16% width), 21% vs 12% height.
_docm.W, _docm.H = 1080, 1920
_cm_p = _docm._character_metrics()
_docm.W, _docm.H = 1920, 1080
_cm_l = _docm._character_metrics()
_docm.W, _docm.H = 1080, 1920
T("F6o character metrics scale to canvas, portrait exact",
  _cm_p == (175, 0.55) and _cm_l[0] == 311 and abs(_cm_l[1] - 0.309375) < 1e-9,
  f"portrait={_cm_p} landscape={_cm_l}")

# F6p (dec18): put() ground shadow (50/10-40/blur9/off25) and label
# tracking +2 / shadow +6 portrait-raw — landscape shadow 39% of
# character height vs 22% portrait, label shadow ~1.8x relative.
_docm.W, _docm.H = 1080, 1920
_ps_p = (_docm._put_shadow_metrics(), _docm._zy(2), _docm._zy(6))
_docm.W, _docm.H = 1920, 1080
_ps_l = (_docm._put_shadow_metrics(), _docm._zy(2), _docm._zy(6))
_docm.W, _docm.H = 1080, 1920
T("F6p shadow/tracking scale to canvas, portrait exact",
  _ps_p == ((50, 10, 40, 9, 25), 2, 6) and _ps_l == ((28, 6, 22, 5, 14), 1, 3),
  f"portrait={_ps_p} landscape={_ps_l}")

# F6q (dec18): backdrop blurs (parallax 10 quarter-canvas, sceneimg
# 7 full-size) + parallax margin 50 / ellipse radii portrait-raw —
# landscape blur ~1.8x relative height, margin 18.5% vs 10.4% of
# small-height, ellipse height 13-30% vs 7-17%.
_docm.W, _docm.H = 1080, 1920
_bb_p = (_docm._backdrop_blur_metrics(), _docm._zy(50), _docm._zx(80), _docm._zy(40))
_docm.W, _docm.H = 1920, 1080
_bb_l = (_docm._backdrop_blur_metrics(), _docm._zy(50), _docm._zx(80), _docm._zy(40))
_docm.W, _docm.H = 1080, 1920
T("F6q backdrop blur/parallax scale to canvas, portrait exact",
  _bb_p == ((10, 7), 50, 80, 40) and _bb_l == ((6, 4), 28, 142, 22),
  f"portrait={_bb_p} landscape={_bb_l}")

# F6r (dec18): background texture steps portrait-raw — look-D grid
# 90 (8.3%W/4.7%H portrait vs 4.7%W/8.3%H landscape), scanline +
# grain block 6 (0.31%H vs 0.56%H, ~1.8x heavier bands/blocks).
_docm.W, _docm.H = 1080, 1920
_bt_p = _docm._bg_texture_metrics()
_docm.W, _docm.H = 1920, 1080
_bt_l = _docm._bg_texture_metrics()
_docm.W, _docm.H = 1080, 1920
T("F6r bg grid/scanline/grain scale to canvas, portrait exact",
  _bt_p == (90, 90, 6, 6) and _bt_l == (160, 51, 3, 3),
  f"portrait={_bt_p} landscape={_bt_l}")

# F6s (dec18): bokeh/dust radius+speed+sway+margins portrait-raw —
# ~1.8x relative height and frame-crossing speed on landscape.
_docm.W, _docm.H = 1080, 1920
_pm_p = (_docm._particle_metrics(), _docm._particle_scale())
_docm.W, _docm.H = 1920, 1080
_pm_l = (_docm._particle_metrics(), _docm._particle_scale())
_docm.W, _docm.H = 1080, 1920
T("F6s bokeh/dust scale to canvas, portrait exact",
  _pm_p == ((20, 140, 200, 100, 10, 40, 20), 1.0)
  and _pm_l == ((36, 79, 112, 56, 18, 22, 11), 0.5625),
  f"portrait={_pm_p} landscape={_pm_l}")

# F6t (dec18): parallax drift 2/6 px/s + stamp shake 6px
# portrait-raw — drift ~44% slower relative width, shake ~1.8x
# relative height on landscape. Shade blur 18 audited sprite-space
# (240x420 mask, scaled by pawn scale) — effective blur/H already
# invariant, no change.
_docm.W, _docm.H = 1080, 1920
_mv_p = (_docm._parallax_speeds(), _docm._shake_px(),
         18 * _docm._character_metrics()[1] / 1920)
_docm.W, _docm.H = 1920, 1080
_mv_l = (_docm._parallax_speeds(), _docm._shake_px(),
         18 * _docm._character_metrics()[1] / 1080)
_docm.W, _docm.H = 1080, 1920
T("F6t parallax drift/shake scale to canvas, portrait exact, shade invariant",
  _mv_p[:2] == ((2.0, 6.0), 6)
  and abs(_mv_l[0][0] - 3.5556) < 1e-3 and abs(_mv_l[0][1] - 10.6667) < 1e-3
  and _mv_l[1] == 3 and abs(_mv_p[2] - _mv_l[2]) < 1e-9,
  f"portrait={_mv_p} landscape={_mv_l}")


# F6u (dec18): camera pan/whip/drift/parallax offsets + tense shake
# portrait-raw — dx ~44% smaller relative width, dy/shake ~1.8x
# relative height on landscape.
_docm.W, _docm.H = 1080, 1920
_cm_p = (_docm._camera_move("pan", 0, 4), _docm._camera_move("drift", 4, 4))
_docm.W, _docm.H = 1920, 1080
_cm_l = (_docm._camera_move("pan", 0, 4), _docm._camera_move("drift", 4, 4))
_docm.W, _docm.H = 1080, 1920
T("F6u camera offsets scale to canvas, portrait exact",
  _cm_p[0][1] == -16.0 and _cm_p[1][1:] == (10.0, 8.0)
  and abs(_cm_l[0][1] - -28.4444) < 1e-3
  and abs(_cm_l[1][1] - 17.7778) < 1e-3 and _cm_l[1][2] == 4.5,
  f"portrait={_cm_p} landscape={_cm_l}")

# F6v (dec18): 40px safe-edge margin portrait-raw — landscape lo
# ~44% tighter relative width, QC pass + fit cap wider.
_docm.W, _docm.H = 1080, 1920
_em_p = _docm._edge_margin()
_qc_p50 = _docm._qc_geometry((50, 600, 1030, 1300), (200, 200, 880, 400), False)
_qc_p30 = _docm._qc_geometry((30, 600, 1050, 1300), (200, 200, 880, 400), False)
_docm.W, _docm.H = 1920, 1080
_em_l = _docm._edge_margin()
_qc_l50 = _docm._qc_geometry((50, 300, 1870, 700), (700, 80, 1220, 240), False)
_qc_l80 = _docm._qc_geometry((80, 300, 1840, 700), (700, 80, 1220, 240), False)
from PIL import Image as _PILImage, ImageDraw as _PILDraw
_lay = _PILImage.new("RGBA", (1920, 1080), (0, 0, 0, 0))
_PILDraw.Draw(_lay).rectangle((10, 275, 1909, 804), fill=(255, 255, 255, 255))
_fit_bb = _docm._fit_above_label(_lay).getbbox()
_docm.W, _docm.H = 1080, 1920
T("F6v edge margin scales to canvas, portrait exact",
  _em_p == 40 and _em_l == 71
  and not _qc_p50[1] and any("40 px margin" in w for w in _qc_p30[1])
  and any("71 px margin" in w for w in _qc_l50[1]) and not _qc_l80[1]
  and _fit_bb is not None and (_fit_bb[2] - _fit_bb[0]) <= 1778,
  f"margin p={_em_p} l={_em_l} fit_w={_fit_bb[2]-_fit_bb[0] if _fit_bb else None}")

# F6w (dec18): fit cap was W-margin (margin/2 per side centred)
# and the in-band early return skipped the width check entirely,
# so an edge-hugging wide visual passed through untouched; the
# centering also centred the layer (dx=0 full-width), not content.
_docm.W, _docm.H = 1920, 1080
_lay2 = _PILImage.new("RGBA", (1920, 1080), (0, 0, 0, 0))
_PILDraw.Draw(_lay2).rectangle((10, 300, 1909, 700), fill=(255, 255, 255, 255))
_bb_l = _docm._fit_above_label(_lay2).getbbox()
_docm.W, _docm.H = 1080, 1920
_lay3 = _PILImage.new("RGBA", (1080, 1920), (0, 0, 0, 0))
_PILDraw.Draw(_lay3).rectangle((10, 600, 1069, 1300), fill=(255, 255, 255, 255))
_bb_p = _docm._fit_above_label(_lay3).getbbox()
_lay4 = _PILImage.new("RGBA", (1080, 1920), (0, 0, 0, 0))
_PILDraw.Draw(_lay4).rectangle((0, 200, 199, 900), fill=(255, 255, 255, 255))
_bb_c = _docm._fit_above_label(_lay4).getbbox()
T("F6w fit cap both-side margin + in-band wide visual capped/centred",
  _bb_l is not None and _bb_l[0] >= 71 and _bb_l[2] <= 1920 - 71
  and _bb_p is not None and _bb_p[0] >= 40 and _bb_p[2] <= 1080 - 40
  and _bb_c is not None and abs((_bb_c[0] + _bb_c[2]) / 2 - 540) <= 1,
  f"landscape={_bb_l} portrait={_bb_p} centred={_bb_c}")

# F6x (dec18): preview-sheet thumb was portrait-raw (270, 480) —
# landscape frames stretched ~3.2x vertically in the QC sheet.
_docm.W, _docm.H = 1080, 1920
_pt_p = _docm._preview_thumb_size()
_docm.W, _docm.H = 1920, 1080
_pt_l = _docm._preview_thumb_size()
_sf_real = _docm.scene_frame
_docm.scene_frame = lambda p, i, t: _PILImage.new(
    "RGB", (_docm.W, _docm.H), (10, 20, 30))
try:
    with tempfile.TemporaryDirectory() as _td:
        _sheet_l = _PILImage.open(_docm.preview_sheet(
            {"scenes": [{"vo": "one two", "d": 1.0}]}, _td)).size
        _docm.W, _docm.H = 1080, 1920
        _sheet_p = _PILImage.open(_docm.preview_sheet(
            {"scenes": [{"vo": "one two", "d": 1.0}]}, _td)).size
finally:
    _docm.scene_frame = _sf_real
    _docm.W, _docm.H = 1080, 1920
T("F6x preview thumb keeps canvas aspect, portrait exact",
  _pt_p == (270, 480) and _pt_l == (270, 152)
  and _sheet_l == (1620, 152) and _sheet_p == (1620, 480),
  f"thumb p={_pt_p} l={_pt_l} sheet p={_sheet_p} l={_sheet_l}")

# F6y (dec18): FX layer enter/emphasis returned fixed portrait
# (1080,1920) for a 1920x1080 landscape visual layer — transform()
# output size + centre were portrait constants, so doc.scene_frame's
# alpha_composite crashed on size mismatch for every pop/slide/drop/
# punch on a long. Layer size/centre now; portrait unchanged.
import effects as _fxm
_fx_names = ["fade_in", "pop_in", "slide_in", "rise_in", "drop_in",
             "zoom_in_blur", "wipe_in", "iris_in", "spin_in",
             "flip_in", "glitch_in", "punch", "shake", "wiggle", "glow"]
_fx_bad = []
for _sz in [(1920, 1080), (1080, 1920)]:
    for _nm in _fx_names:
        _lay = _PILImage.new("RGBA", _sz, (200, 40, 40, 255))
        _out = getattr(_fxm, _nm)(_lay, 0.2, 0.0)
        if _out.size != _sz:
            _fx_bad.append((_nm, _sz, _out.size))
    _lay = _PILImage.new("RGBA", _sz, (200, 40, 40, 255))
    if _fxm.pulse(_lay, 0.2, 0.8).size != _sz:
        _fx_bad.append(("pulse", _sz, _fxm.pulse(_lay, 0.2, 0.8).size))
    # composite must not crash on either canvas
    _base = _PILImage.new("RGBA", _sz, (0, 0, 0, 0))
    _base.alpha_composite(_fxm.pop_in(
        _PILImage.new("RGBA", _sz, (200, 40, 40, 255)), 0.2, 0.0))
T("F6y FX layer effects keep canvas size, portrait exact",
  not _fx_bad, f"bad={_fx_bad}")

# F6z (dec18): FX transitions used fixed portrait W,H — push/whip/
# zoom/coin returned 1080x1920 for a 1920x1080 long and iris/paper/
# ink crashed on mask size mismatch; wipe/glitch/heartbeat/screen
# geometry was portrait-raw. Canvas now from A, constants axis-scaled.
_tr_bad = []
for _sz in [(1920, 1080), (1080, 1920)]:
    for _nm, (_fn, _tags) in _fxm.TRANSITIONS.items():
        for _p in (0.25, 0.5, 0.75):
            _A = _PILImage.new("RGB", _sz, (200, 40, 40))
            _B = _PILImage.new("RGB", _sz, (40, 40, 200))
            try:
                _out = _fn(_A, _B, _p)
                if _out.size != _sz:
                    _tr_bad.append((_nm, _sz, _p, _out.size))
            except Exception as _e:
                _tr_bad.append((_nm, _sz, _p, f"{type(_e).__name__}: {_e}"))
T("F6z FX transitions keep canvas size, portrait exact",
  not _tr_bad, f"bad={_tr_bad}")

# F6aa (dec18): flash/stagger/ring/bar/underline/circle used fixed
# portrait canvas — flash covered only left 1080/1920 of a landscape
# long, stagger cropped a landscape item to nothing, bbox_ok judged
# landscape elements against portrait SAFE. Size now from caller/item.
from PIL import ImageDraw as _IDraw
_cv_bad = []
for _sz in [(1920, 1080), (1080, 1920)]:
    _cx, _cy = _sz[0]//2, _sz[1]//2
    _it = _PILImage.new("RGBA", _sz, (0, 0, 0, 0))
    _IDraw.Draw(_it).rectangle([_sz[0]-220, _cy-100, _sz[0]-20, _cy+100],
                                fill=(255, 0, 0, 255))
    for _nm, _out in [
            ("flash", _fxm.flash(0.05, 0, size=_sz)),
            ("stagger", _fxm.stagger([_it], 1.0)),
            ("ring", _fxm.ring_fill(_cx, _cy, 200, 50, 1, 0, size=_sz)),
            ("bar", _fxm.bar_grow(100, _sz[1]-100, 100, 400, 1, 0, size=_sz)),
            ("underline", _fxm.underline_draw(100, _sz[0]-100, _cy, 1, 0, size=_sz)),
            ("circle", _fxm.circle_draw(_cx, _cy, 200, 1, 0, size=_sz))]:
        if _out.size != _sz or not _out.getbbox():
            _cv_bad.append((_nm, _sz, _out.size, _out.getbbox()))
    _edge = _PILImage.new("RGBA", _sz, (0, 0, 0, 0))
    _IDraw.Draw(_edge).rectangle([_cx-100, _cy-100, _cx+100, _cy+100],
                                 fill=(255, 0, 0, 255))
    if not _fxm.bbox_ok(_edge):
        _cv_bad.append(("bbox_ok centre", _sz))
T("F6aa FX overlay canvas size + bbox SAFE fractions, portrait exact",
  not _cv_bad, f"bad={_cv_bad}")

# F6ab (dec18): slide_out/shake/drift/glitch_in kept portrait px —
# landscape slide/drift travelled ~44% less of frame width, shake dy
# ~1.8x relative height, glitch bands/shift unscaled. Axis-scaled now.
_mv_bad = []
for _sz in [(1920, 1080), (1080, 1920)]:
    _cx, _cy = _sz[0]//2, _sz[1]//2
    _L = _PILImage.new("RGBA", _sz, (0, 0, 0, 0))
    _IDraw.Draw(_L).rectangle([_cx-50, _cy-50, _cx+50, _cy+50],
                              fill=(255, 0, 0, 255))
    _so = _fxm.slide_out(_L, 0.15, 0, d=.3, to="left").getbbox()
    _exp = -0.125*300*(_sz[0]/1080)
    if abs((_so[0]-(_cx-50)) - _exp) > 2: _mv_bad.append(("slide_out", _sz, _so[0]-(_cx-50), _exp))
    _dr = _fxm.drift(_L, 10, 10).getbbox()
    _exp = 12*(_sz[0]/1080)
    if abs((_dr[0]-(_cx-50)) - _exp) > 2: _mv_bad.append(("drift", _sz, _dr[0]-(_cx-50), _exp))
    for _nm, _out in [("shake", _fxm.shake(_L, 0.1, 0)),
                      ("glitch", _fxm.glitch_in(_L, 0.1, 0))]:
        if _out.size != _sz or not _out.getbbox():
            _mv_bad.append((_nm, _sz, _out.size))
T("F6ab slide_out/shake/drift/glitch axis-scaled px, portrait exact",
  not _mv_bad, f"bad={_mv_bad}")

# F6ac (dec18): zoom_in_blur/glow blur radius portrait-raw — glow
# halo was 5.8% of landscape height vs 3.3% portrait (~1.8x heavier).
# Height-scaled now; halo height fraction must match across canvases.
_bl_bad = []
_fracs = {}
for _sz in [(1920, 1080), (1080, 1920)]:
    _cx, _cy = _sz[0]//2, _sz[1]//2
    _L = _PILImage.new("RGBA", _sz, (0, 0, 0, 0))
    _IDraw.Draw(_L).rectangle([_cx-50, _cy-50, _cx+50, _cy+50],
                              fill=(255, 0, 0, 255))
    _g = _fxm.glow(_L, 0.25, 0)
    _a = _g.getchannel("A").point(lambda v: 255 if v > 10 else 0)
    _bb = _a.getbbox()
    _fracs[_sz] = (_bb[3]-_bb[1]-100)/_sz[1]
    _z = _fxm.zoom_in_blur(_L, 0.05, 0)
    if _z.size != _sz or not _z.getbbox(): _bl_bad.append(("zoom", _sz))
if abs(_fracs[(1920, 1080)] - _fracs[(1080, 1920)]) > 0.008:
    _bl_bad.append(_fracs)
T("F6ac zoom/glow blur radius height-scaled, portrait exact",
  not _bl_bad, f"bad={_bl_bad} fracs={_fracs}")

# F6ad (dec18): draw_on_line/underline/circle/ring stroke width
# portrait-raw — underline was 0.74% of landscape height vs 0.42%
# portrait (~1.8x heavier). Height-scaled now; thickness fraction
# must match across canvases and portrait stays exact (8px).
_st_bad = []
_st_fracs = {}
for _sz in [(1920, 1080), (1080, 1920)]:
    _u = _fxm.underline_draw(100, _sz[0]-100, _sz[1]//2, 1, 0, size=_sz)
    _bb = _u.getchannel("A").getbbox()
    _st_fracs[_sz] = (_bb[3]-_bb[1])/_sz[1]
    if _sz == (1080, 1920) and (_bb[3]-_bb[1]) != 8:
        _st_bad.append(("portrait underline", _bb))
    _r = _fxm.ring_fill(_sz[0]//2, _sz[1]//2, 200, 50, 2, 0, size=_sz)
    _st_fracs[("ring", _sz)] = sum(
        1 for v in _r.getchannel("A").getdata() if v > 0)/_sz[1]
if abs(_st_fracs[(1920, 1080)] - _st_fracs[(1080, 1920)]) > 0.0015:
    _st_bad.append(_st_fracs)
if abs(_st_fracs[("ring", (1920, 1080))]
       - _st_fracs[("ring", (1080, 1920))]) > 1.5:
    _st_bad.append(_st_fracs)
T("F6ad stroke width height-scaled, portrait exact",
  not _st_bad, f"bad={_st_bad} fracs={_st_fracs}")

# F6ae: effects_lib._xf fixed portrait canvas/centre — a landscape layer
# came back 1080x1920, scaled around (540,960) and clipped at the edge.
import effects_lib as _el
from PIL import Image as _Im, ImageDraw as _ID
_xf_bad = []
for _sz in ((1920, 1080), (1080, 1920)):
    _L = _Im.new("RGBA", _sz, (0, 0, 0, 0))
    _ID.Draw(_L).rectangle([_sz[0]//2-100, _sz[1]//2-100,
                            _sz[0]//2+100, _sz[1]//2+100],
                           fill=(255, 210, 0, 255))
    _o = _el._xf(_L, s=1.1)
    _bb = _o.getbbox()
    if _o.size != _sz or not _bb:
        _xf_bad.append((_sz, _o.size, _bb))
    elif abs((_bb[0]+_bb[2])/2 - _sz[0]/2) > 2 or \
            abs((_bb[1]+_bb[3])/2 - _sz[1]/2) > 2:
        _xf_bad.append((_sz, "off-centre", _bb))
    if _sz == (1080, 1920) and _bb != (429, 849, 652, 1072):
        _xf_bad.append(("portrait changed", _bb))
T("F6ae _xf canvas/centre from layer, portrait exact",
  not _xf_bad, f"bad={_xf_bad}")

# F6af: transitions_lib blur/whip/rgb-split offsets were portrait-raw
# px — landscape rgb shift was 1.25% of width vs 2.22% portrait, blur
# radius 1.67% of height vs 0.94%. Axis-scaled now; intensity std-dev
# fractions must match across canvases and portrait stays exact.
import transitions_lib as _tl
import numpy as _np
def _std_frac(_o, _axis, _dim):
    _a = _np.asarray(_o.convert("L"), dtype=_np.float64)
    _prof = _a.sum(axis=1) if _axis == 1 else _a.sum(axis=0)
    _idx = _np.arange(_dim)
    _m = (_prof*_idx).sum()/_prof.sum()
    return float(_np.sqrt((_prof*(_idx-_m)**2).sum()/_prof.sum())/_dim)
_tl_bad = []
_tl_fracs = {}
for _sz in [(1920, 1080), (1080, 1920)]:
    _A = _Im.new("RGB", _sz, (0, 0, 0))
    _cx, _cy = _sz[0]//2, _sz[1]//2
    _dx, _dy = _sz[0]//216, _sz[1]//384  # portrait dot half-size 5,5
    _ID.Draw(_A).rectangle([_cx-_dx, _cy-_dy, _cx+_dx, _cy+_dy],
                           fill=(255, 255, 255))
    _o = _tl.BY_NAME["rgb_split_24"]["fn"](_A, _A.copy(), 0.5)
    _r = _o.split()[0].getbbox()
    _tl_fracs[("rgb", _sz)] = (_r[0]-(_cx-_dx))/_sz[0]
    if _sz == (1080, 1920) and _r[0]-(_cx-_dx) != 24:
        _tl_bad.append(("portrait rgb shift", _r))
    _o = _tl.BY_NAME["blur_dissolve_1.0_smooth"]["fn"](_A, _A.copy(), 0.5)
    _tl_fracs[("blur", _sz)] = _std_frac(_o, 1, _sz[1])
    _bb = _o.convert("L").point(lambda v: 255 if v > 10 else 0).getbbox()
    if _sz == (1080, 1920) and _bb != (527, 947, 554, 974):
        _tl_bad.append(("portrait blur changed", _bb))
    _o = _tl.BY_NAME["whip_left_1.0"]["fn"](_A, _A.copy(), 0.5)
    _tl_fracs[("whip", _sz)] = _std_frac(_o, 0, _sz[0])
    _bb = _o.convert("L").point(lambda v: 255 if v > 10 else 0).getbbox()
    if _sz == (1080, 1920) and _bb != (563, 955, 580, 966):
        _tl_bad.append(("portrait whip changed", _bb))
for _k in ("rgb", "blur", "whip"):
    if abs(_tl_fracs[(_k, (1920, 1080))]
           - _tl_fracs[(_k, (1080, 1920))]) > 0.001:
        _tl_bad.append((_k, _tl_fracs))
T("F6af transitions_lib px axis-scaled, portrait exact",
  not _tl_bad, f"bad={_tl_bad} fracs={_tl_fracs}")

# F6ag: _project focal was fov*w for both axes; landscape x-axis flips
# f/h=2.84 vs portrait 0.90 (y-span 0.718 vs 0.836). Axis focal now.
import math as _math
import transitions_lib as _tl2
_pj_bad = []; _pj_spans = {}
for _w, _h in [(1080, 1920), (1920, 1080)]:
    for _ax in ("x", "y"):
        _pr = _tl2._project(_tl2._rot_plane(_w, _h, _math.pi/4, _ax),
                            _w, _h, axis=_ax)
        _dim = _h if _ax == "x" else _w
        _vals = [p[1] if _ax == "x" else p[0] for p in _pr]
        _pj_spans[(_ax, _w)] = (max(_vals)-min(_vals))/_dim
    # portrait exact: old f=1.6*w both axes
    _pts = _tl2._rot_plane(_w, _h, 0.7, "x")
    if (_w, _h) == (1080, 1920):
        _old = [(540 + x*1728/(z+1728), 960 + y*1728/(z+1728))
                for x, y, z in _pts]
        if _tl2._project(_pts, _w, _h, axis="x") != _old:
            _pj_bad.append("portrait x changed")
        _pts = _tl2._rot_plane(_w, _h, 0.7, "y")
        _old = [(540 + x*1728/(z+1728), 960 + y*1728/(z+1728))
                for x, y, z in _pts]
        if _tl2._project(_pts, _w, _h, axis="y") != _old:
            _pj_bad.append("portrait y changed")
for _ax in ("x", "y"):
    if abs(_pj_spans[(_ax, 1920)] - _pj_spans[(_ax, 1080)]) > 0.001:
        _pj_bad.append((_ax, _pj_spans))
T("F6ag _project axis focal, portrait exact", not _pj_bad,
  f"bad={_pj_bad} spans={_pj_spans}")


# F6ah: effects tr_whip/tr_zoom_through/tr_ink_spread blur radii were
# width-scaled; landscape whip r=44.4 = 4.1% of height vs 1.3% portrait.
# Height-scaled now, portrait exact.
import effects as _fx
from PIL import Image as _Im, ImageFilter as _IF
_fx_bad = []
for _w, _h in [(1080, 1920), (1920, 1080)]:
    _A = _Im.new("RGB", (_w, _h), (200, 30, 30)); _B = _Im.new("RGB", (_w, _h), (30, 30, 200))
    _exp = _fx.tr_push(_A, _B, .5).filter(_IF.BoxBlur(25*(_h/1920)))
    if _fx.tr_whip(_A, _B, .5).tobytes() != _exp.tobytes():
        _fx_bad.append(("whip", _w))
    _s = 1+2*_fx.in_cubic(.25*2); _a = _A.resize((int(_w*_s), int(_h*_s)))
    _x, _y = (_a.width-_w)//2, (_a.height-_h)//2
    _exp = _a.crop((_x, _y, _x+_w, _y+_h)).filter(_IF.GaussianBlur(8*(_h/1920)*.25))
    if _fx.tr_zoom_through(_A, _B, .25).tobytes() != _exp.tobytes():
        _fx_bad.append(("zoom", _w))
    if _fx.tr_ink_spread(_A, _B, .5).size != (_w, _h):
        _fx_bad.append(("ink size", _w))
T("F6ah effects blur radii height-scaled, portrait exact", not _fx_bad,
  f"bad={_fx_bad}")

# F6ai: transitions_lib _noise cell + pixelate cell were raw portrait px;
# landscape noise blobs 0.42% of width vs 0.74% portrait, pixelate cells
# ~44% finer. Width-scaled now, portrait exact.
import transitions_lib as _tl3
_np_bad = []
# portrait noise identical to old formula (cell 8*scale)
_r = np.random.default_rng(3)
_small = _r.random((1920//16, 1080//16)).astype(np.float32)
_exp = np.asarray(_Im.fromarray((_small*255).astype(np.uint8)).resize((1080, 1920), _Im.BICUBIC), dtype=np.float32)/255
if not np.array_equal(_tl3._noise(1080, 1920, 3, 2), _exp):
    _np_bad.append("portrait noise changed")
# landscape: cell round(8*2*1920/1080)=28 -> grid 1080//28 x 1920//28
_r = np.random.default_rng(3)
_small = _r.random((1080//28, 1920//28)).astype(np.float32)
_exp = np.asarray(_Im.fromarray((_small*255).astype(np.uint8)).resize((1920, 1080), _Im.BICUBIC), dtype=np.float32)/255
if not np.array_equal(_tl3._noise(1920, 1080, 3, 2), _exp):
    _np_bad.append("landscape noise cell not width-scaled")
for _w, _h in [(1080, 1920), (1920, 1080)]:
    _A = _Im.new("RGB", (_w, _h), (200, 30, 30)); _B = _Im.new("RGB", (_w, _h), (30, 30, 200))
    _n = max(1, int(24*1.0*_w/1080))+1
    _exp = _B.resize((max(1, _w//_n), max(1, _h//_n)), _Im.NEAREST).resize((_w, _h), _Im.NEAREST)  # q=.5 -> src B
    if _tl3.make_color_tr("pixelate", 24, "linear")(_A, _B, .5).tobytes() != _exp.tobytes():
        _np_bad.append(("pixelate", _w))
T("F6ai noise+pixelate cells width-scaled, portrait exact", not _np_bad,
  f"bad={_np_bad}")

# F6aj: scene_bg was portrait-only; doc cover-cropped it onto
# landscape, keeping only the middle ~32% of gradient/vignette
# (top-centre/centre 1.08 vs 1.20 portrait). Canvas-aspect w/h now,
# portrait default exact.
import visuals_lib as _vl2
_sb_bad = []
_p = np.asarray(_vl2.scene_bg("navy", grain=0)).astype(float)
if _p.shape != (1280, 720, 3):
    _sb_bad.append(("portrait size", _p.shape))
_l = np.asarray(_vl2.scene_bg("navy", grain=0, w=1280, h=720)).astype(float)
if _l.shape != (720, 1280, 3):
    _sb_bad.append(("landscape size", _l.shape))
_pr = _p[0, 360].mean() / _p[640, 360].mean()
_lr = _l[0, 640].mean() / _l[360, 640].mean()
if abs(_pr - _lr) > 0.02:
    _sb_bad.append(("gradient ratio", _pr, _lr))
_pc = _p[0, 0].mean() / _p[640, 360].mean()
_lc = _l[0, 0].mean() / _l[360, 640].mean()
if abs(_pc - _lc) > 0.02:
    _sb_bad.append(("corner ratio", _pc, _lc))
T("F6aj scene_bg canvas-aspect gradient/vignette, portrait exact",
  not _sb_bad, f"bad={_sb_bad}")

# F6ak: create.draw_visual is authored on fixed 1080x1920 portrait
# (cx 540, x hardcoded 100-980); doc drew it straight onto the
# 1920x1080 landscape layer, so counter/check sat in the left half
# (centre x~545 vs canvas centre 960). Non-portrait canvases now
# render it on a portrait layer + fit_inside/band fit; portrait
# direct draw must stay pixel-exact (bbox below is pre-fix).
import doc as _doc2
from PIL import Image as _Im2, ImageDraw as _Id2
_cv_bad = []
for _W2, _H2, _want in ((1080, 1920, (354, 847, 737, 1013)),
                        (1920, 1080, None)):
    _doc2.W, _doc2.H = _W2, _H2
    _vl = _Im2.new("RGBA", (_W2, _H2), (0, 0, 0, 0))
    _doc2.draw_scene_visual(
        _Id2.Draw(_vl, "RGBA"), _vl, {"topic": "x"}, 0,
        {"visual": "counter", "value": "80%", "d": 2.0,
         "vo": "80 percent"}, 1.5, _doc2._zy(945), (255, 210, 0))
    _bb2 = _vl.getbbox()
    if _want is not None and _bb2 != _want:
        _cv_bad.append(("portrait bbox changed", _bb2))
    if _want is None:
        if not _bb2 or abs((_bb2[0] + _bb2[2]) / 2 - _W2 / 2) > 4:
            _cv_bad.append(("landscape not centred", _bb2))
        if _bb2 and (_bb2[1] < _doc2._zy(480) or _bb2[3] > _doc2._zy(1410)):
            _cv_bad.append(("landscape outside band", _bb2))
_doc2.W, _doc2.H = 1080, 1920
T("F6ak create visual centred on landscape, portrait exact",
  not _cv_bad, f"bad={_cv_bad}")

# F6al: landscape create visuals were a small island (~26% frame
# width) because fit_inside_canvas shrank the whole portrait
# canvas (0.5625) and only _ff_fill (full_frame plans) upscaled
# the shrunk layer back (blurry). Content is now cropped from
# the full-res portrait layer and scaled once to the band
# (94% band height, capped 1.35x full-res upscale), centred,
# even without full_frame; portrait stays pixel-exact (F6ak).
_cv2_bad = []
for _kind2 in ("versus", "chat", "list"):
    _doc2.W, _doc2.H = 1920, 1080
    _doc2._FF_ACTIVE = False
    _vl2 = _Im2.new("RGBA", (1920, 1080), (0, 0, 0, 0))
    _doc2.draw_scene_visual(
        _Id2.Draw(_vl2, "RGBA"), _vl2, {"topic": "x"}, 0,
        {"visual": _kind2, "value": "", "d": 4.0, "vo": ""},
        2.0, _doc2._zy(945), (255, 210, 0))
    _bb3 = _vl2.getbbox()
    _span2 = _doc2._zy(1410) - _doc2._zy(480)
    if not _bb3 or (_bb3[3] - _bb3[1]) < 0.85 * _span2:
        _cv2_bad.append((_kind2, "island", _bb3))
    if _bb3 and (_bb3[1] < _doc2._zy(480) or _bb3[3] > _doc2._zy(1410)
                 or abs((_bb3[0] + _bb3[2]) / 2 - 960) > 4):
        _cv2_bad.append((_kind2, "band/centre", _bb3))
_doc2.W, _doc2.H = 1080, 1920
T("F6al landscape create visual fills band, centred",
  not _cv2_bad, f"bad={_cv2_bad}")

# F6am: visuals_lib/custom 720x1280 layers had the same landscape
# island as create visuals — fit_inside shrank the whole canvas
# (0.84375), leaving speech_bubble/four/stamp_cta at 31-40% of
# band height without full_frame, and _ff_fill upscaled the
# already-shrunk layer (double resize, blurry). Non-portrait now
# crops content from the source layer and scales once to the
# band (cap = _ff_fill effective source upscale 2.025), so FF
# sizes hold with or without full_frame; portrait pixel-exact.
_lv_bad = []
for _name3 in ("speech_bubble", "four", "stamp_cta"):
    _doc2.W, _doc2.H = 1920, 1080
    _doc2._FF_ACTIVE = False
    _vl3 = _Im2.new("RGBA", (1920, 1080), (0, 0, 0, 0))
    _doc2.draw_scene_visual(
        _Id2.Draw(_vl3, "RGBA"), _vl3, {"topic": "test topic"}, 0,
        {"visual": "card", "lib_visual": _name3, "d": 4.0,
         "vo": "test line here", "label": "Test"},
        2.0, _doc2._zy(945), (255, 210, 0))
    _bb4 = _vl3.getbbox()
    _span3 = _doc2._zy(1410) - _doc2._zy(480)
    if not _bb4 or (_bb4[3] - _bb4[1]) < 0.70 * _span3:
        _lv_bad.append((_name3, "island", _bb4))
    if _bb4 and (_bb4[1] < _doc2._zy(480) or _bb4[3] > _doc2._zy(1410)
                 or abs((_bb4[0] + _bb4[2]) / 2 - 960) > 4):
        _lv_bad.append((_name3, "band/centre", _bb4))
_doc2.W, _doc2.H = 1080, 1920
_doc2._FF_ACTIVE = False
_vl4 = _Im2.new("RGBA", (1080, 1920), (0, 0, 0, 0))
_doc2.draw_scene_visual(
    _Id2.Draw(_vl4, "RGBA"), _vl4, {"topic": "test topic"}, 0,
    {"visual": "card", "lib_visual": "speech_bubble", "d": 4.0,
     "vo": "test line here", "label": "Test"},
    2.0, _doc2._zy(945), (255, 210, 0))
if _vl4.getbbox() != (121, 635, 959, 925):
    _lv_bad.append(("portrait bbox changed", _vl4.getbbox()))
T("F6am lib visual fills band on landscape, portrait exact",
  not _lv_bad, f"bad={_lv_bad}")

# F6an: island band portrait-raw — landscape island never flagged
# (top_dead always 0 on 1080-tall frame); band now scales with H.
import compliance as _comp6an
_isl_bad = []
if not _comp6an.island_metrics((710, 432, 1210, 632),
                               width=1920, height=1080)[0]:
    _isl_bad.append("landscape island not flagged")
if _comp6an.island_metrics((460, 322, 1460, 742),
                           width=1920, height=1080)[0]:
    _isl_bad.append("landscape decent flagged")
if not _comp6an.island_metrics((340, 900, 740, 1150))[0]:
    _isl_bad.append("portrait island changed")
if _comp6an.island_metrics((40, 500, 1040, 1390))[0]:
    _isl_bad.append("portrait full changed")
_a6 = _comp6an.audit_central_island([(1, (710, 432, 1210, 632), False)],
                                     width=1920, height=1080)
if not (_a6 and _a6[0]["status"] == "FAIL"):
    _isl_bad.append(("landscape A6 audit", _a6))
T("F6an island band scales with frame height, portrait exact",
  not _isl_bad, f"bad={_isl_bad}")

# F6ao: frame_fill downscale was fixed portrait 96x170 — landscape
# frames squeezed anisotropically, share/edge orientation-dependent
# (9-line landscape card false-FAILed A1); aspect-preserving now.
from PIL import Image as _Im6ao, ImageDraw as _Id6ao
_ff_bad = []
_limg = _Im6ao.new("RGB", (1920, 1080), (20, 20, 30))
_ld = _Id6ao.Draw(_limg)
for _k in range(9):
    _y = int(1080 * 0.15) + _k * int(1080 * 0.7 / 9)
    _ld.rectangle([int(1920 * 0.15), _y, int(1920 * 0.85), _y + 6],
                  fill=(240, 240, 240))
if _comp6an.audit_frame_fill([(1, _limg, False)]):
    _ff_bad.append(("landscape lines false FAIL",
                    _comp6an.frame_fill_metrics(_limg)))
_lone = _Im6ao.new("RGB", (1920, 1080), (30, 25, 20))
_Id6ao.Draw(_lone).ellipse([870, 450, 1050, 630], fill=(240, 200, 60))
if not _comp6an.audit_frame_fill([(1, _lone, False)]):
    _ff_bad.append("landscape lone element not flagged")
_pimg = _Im6ao.new("RGB", (1080, 1920), (20, 20, 30))
_pd = _Id6ao.Draw(_pimg)
for _k in range(9):
    _y = int(1920 * 0.15) + _k * int(1920 * 0.7 / 9)
    _pd.rectangle([int(1080 * 0.15), _y, int(1080 * 0.85), _y + 6],
                  fill=(240, 240, 240))
_ps, _pe = _comp6an.frame_fill_metrics(_pimg)
if abs(_ps - 0.058) > 0.02 or abs(_pe - 0.0195) > 0.01:
    _ff_bad.append(("portrait metrics drifted", _ps, _pe))
T("F6ao frame_fill aspect-preserving downscale, portrait exact",
  not _ff_bad, f"bad={_ff_bad}")

# F6ap: R6 title-fit measured at portrait floor 96 against
# frame_w-160 — on 1920x1080 (real floor 54, safe 1614) an
# over-safe 1700px title passed and wrapped; scaled now.
_tf_bad = []
_tf_seen = []
def _tf_measure(txt, size):
    _tf_seen.append(size)
    return 1700
_tf_scene = [{"label": "The Long Road", "vo": "the long road home",
              "visual": "photo", "d": 5}]
_tf_land = _comp6an.audit_plan(
    _tf_scene, {"kind": "long", "width": 1920, "height": 1080},
    topic_text="road", measure=_tf_measure)
if not any(c["rule"] == "R6" and "does not fit" in c["detail"]
           for c in _tf_land):
    _tf_bad.append("landscape over-safe title passed R6")
if _tf_seen != [54]:
    _tf_bad.append(("landscape floor size", _tf_seen))
_tf_seen.clear()
_tf_port = _comp6an.audit_plan(
    _tf_scene, {"kind": "short", "width": 1080, "height": 1920},
    topic_text="road", measure=lambda txt, size: 919)
if any(c["rule"] == "R6" and "does not fit" in c["detail"]
       for c in _tf_port):
    _tf_bad.append("portrait 919px title now fails (was pass)")
T("F6ap R6 title-fit floor/margin scaled, portrait exact",
  not _tf_bad, f"bad={_tf_bad}")

# F6aq: hark endcard y=860/font 96 portrait-raw — landscape
# 1920x1080 lo card 79.6% height daggara, font 8.9% height;
# H-scale ippudu, portrait exact (860, 96).
import hark_render as _hr6aq
_ec_bad = []
if _hr6aq._endcard_metrics(1920) != (860, 96):
    _ec_bad.append(("portrait drift", _hr6aq._endcard_metrics(1920)))
_ly, _lsz = _hr6aq._endcard_metrics(1080)
if (_ly, _lsz) != (484, 54):
    _ec_bad.append(("landscape", _ly, _lsz))
if abs(_ly / 1080 - 860 / 1920) > 0.01 or abs(_lsz / 1080 - 96 / 1920) > 0.01:
    _ec_bad.append(("relative drift", _ly / 1080, _lsz / 1080))
T("F6aq hark endcard H-scaled, portrait exact",
  not _ec_bad, f"bad={_ec_bad}")


# F6ar: hark card overlays portrait-raw — glow radii/drift/
# centre, source font 24, pill font 34/height 54 ~1.8x
# relative height landscape lo; H-scale, portrait exact.
import hark_render as _hr6ar
_om_bad = []
_pm = _hr6ar._card_overlay_metrics(1920)
if (_pm["glow_radii"], _pm["glow_dy_off"], _pm["src_font"],
        _pm["pill_font"], _pm["pill_h"]) != ((430, 310, 200),
                                             330, 24, 34, 54):
    _om_bad.append(("portrait drift", _pm))
_lm = _hr6ar._card_overlay_metrics(1080)
if (_lm["glow_radii"], _lm["glow_dy_off"], _lm["src_font"],
        _lm["pill_font"], _lm["pill_h"]) != ((242, 174, 112),
                                             186, 14, 19, 30):
    _om_bad.append(("landscape", _lm))
for _k in ("glow_dx", "glow_dy", "src_off", "pill_x",
           "pill_pad", "pill_text_x"):
    if abs(_lm[_k] / 1080 - _pm[_k] / 1920) > 0.002:
        _om_bad.append(("relative drift", _k))
T("F6ar hark glow/source/pill H-scaled, portrait exact",
  not _om_bad, f"bad={_om_bad}")

# F6as: hark card frame portrait-raw — radius 36, outline 3,
# accent 40/12/12/6 ~1.8x relative height landscape lo;
# title max_w W-70 margin 1.8% width vs portrait 3.2%.
# H/W-scale, portrait exact.
import hark_render as _hr6as
_fm_bad = []
_pfm = _hr6as._card_frame_metrics(1920)
if _pfm != {"radius": 36, "outline": 3, "accent_x": 40,
            "accent_top": 12, "accent_h": 12, "accent_r": 6}:
    _fm_bad.append(("portrait drift", _pfm))
_lfm = _hr6as._card_frame_metrics(1080)
if _lfm != {"radius": 20, "outline": 2, "accent_x": 22,
            "accent_top": 7, "accent_h": 7, "accent_r": 3}:
    _fm_bad.append(("landscape", _lfm))
if _hr6as._title_max_w(1080) != 1010:
    _fm_bad.append(("title portrait", _hr6as._title_max_w(1080)))
if _hr6as._title_max_w(1920) != 1796:
    _fm_bad.append(("title landscape", _hr6as._title_max_w(1920)))
T("F6as hark card frame/title margin scaled, portrait exact",
  not _fm_bad, f"bad={_fm_bad}")


# F6at: hark sparks portrait-raw — radius 1.5-3.5, drift
# 16px/s ~1.8x relative height / frame-crossing landscape lo.
# H-scale, portrait exact.
import hark_render as _hr6at
_sm_bad = []
_psm = _hr6at._spark_metrics(1920)
if _psm != {"r_lo": 1.5, "r_hi": 3.5, "drift": 16}:
    _sm_bad.append(("portrait drift", _psm))
_lsm = _hr6at._spark_metrics(1080)
for _k in ("r_lo", "r_hi", "drift"):
    if abs(_lsm[_k] / 1080 - _psm[_k] / 1920) > 1e-9:
        _sm_bad.append(("relative drift", _k, _lsm))
T("F6at hark sparks H-scaled, portrait exact",
  not _sm_bad, f"bad={_sm_bad}")


# F6au: hark chip pad 22/12/font 36/radius 18 + pulse ring
# r 70+120*ph/width 4 portrait-raw — ~1.8x relative height
# landscape lo. H-scale, portrait exact.
import hark_render as _hr6au
_cm_bad = []
_pcm = _hr6au._chip_metrics(1920)
if _pcm != {"font": 36, "pad_x": 22, "pad_y": 12,
            "radius": 18, "outline": 2, "gap": 18}:
    _cm_bad.append(("portrait chip", _pcm))
_ppm = _hr6au._pulse_metrics(1920)
if _ppm != {"r_lo": 70, "r_span": 120, "width": 4}:
    _cm_bad.append(("portrait pulse", _ppm))
_lcm = _hr6au._chip_metrics(1080)
_lpm = _hr6au._pulse_metrics(1080)
for _k in _pcm:
    if abs(_lcm[_k] / 1080 - _pcm[_k] / 1920) > 0.001:
        _cm_bad.append(("relative chip", _k, _lcm))
for _k in _ppm:
    if abs(_lpm[_k] / 1080 - _ppm[_k] / 1920) > 0.001:
        _cm_bad.append(("relative pulse", _k, _lpm))
T("F6au hark chip/pulse H-scaled, portrait exact",
  not _cm_bad, f"bad={_cm_bad}")

# F6av: hark glow offsets 4/3 + bob 6/icon-bob 9/slide 46
# portrait-raw — ~1.8x relative height landscape lo.
# H-scale, portrait exact.
import hark_render as _hr6av
_gm_bad = []
_pgo = _hr6av._glow_offsets(1920)
if _pgo != [(4, 0), (-4, 0), (0, 4), (0, -4), (3, 3), (-3, -3)]:
    _gm_bad.append(("portrait glow", _pgo))
_pmm = _hr6av._motion_metrics(1920)
if _pmm != {"bob": 6, "gbob": 9, "slide": 46}:
    _gm_bad.append(("portrait motion", _pmm))
_lgo = _hr6av._glow_offsets(1080)
_lmm = _hr6av._motion_metrics(1080)
for (_px, _py), (_lx, _ly) in zip(_pgo, _lgo):
    if abs(abs(_lx) / 1080 - abs(_px) / 1920) > 0.001 or \
       abs(abs(_ly) / 1080 - abs(_py) / 1920) > 0.001:
        _gm_bad.append(("relative glow", _lgo))
        break
for _k in _pmm:
    if abs(_lmm[_k] / 1080 - _pmm[_k] / 1920) > 0.001:
        _gm_bad.append(("relative motion", _k, _lmm))
T("F6av hark glow/motion H-scaled, portrait exact",
  not _gm_bad, f"bad={_gm_bad}")

# F6aw: hark beat font sizes + mid_y/label_y text offsets
# portrait-raw — ~1.8x relative height landscape lo.
# H-scale, portrait exact.
import hark_render as _hr6aw
_bm_bad = []
_pbm = _hr6aw._beat_text_metrics(1920)
_exp_bm = {
    "q_font": 92, "ring_font": 128, "counter_font": 170,
    "year_font": 190, "year_sub_font": 58, "list_font": 66,
    "list_sub_font": 40, "compare_font": 76, "vs_font": 60,
    "quote_font": 64, "quote_name_font": 44,
    "trend_font": 170, "icon_kw_font": 92,
    "kinetic_font": 104, "statement_font": 118,
    "label_font": 54, "q_y": -90, "ring_y": -62,
    "counter_y": -80, "year_y": -70, "compare_y": -60,
    "vs_y": -44, "quote_name_off": 40, "trend_y": -90,
    "kinetic_y": -120, "kinetic_step": 118,
    "statement_y": -70}
if _pbm != _exp_bm:
    _bm_bad.append(("portrait beat text", _pbm))
_lbm = _hr6aw._beat_text_metrics(1080)
for _k in _pbm:
    if abs(_lbm[_k] / 1080 - _pbm[_k] / 1920) > 0.001:
        _bm_bad.append(("relative beat text", _k, _lbm))
T("F6aw hark beat text H-scaled, portrait exact",
  not _bm_bad, f"bad={_bm_bad}")

# F6ax: hark beat icon sizes + underline offsets
# portrait-raw — ~1.8x relative height landscape lo.
# H-scale, portrait exact.
_bi_bad = []
_pbi = _hr6aw._beat_icon_metrics(1920)
_exp_bi = {
    "q_icon": 64, "counter_icon": 64, "ring_icon": 40,
    "year_icon": 54, "scene_icon": 120,
    "statement_icon": 72, "q_underline_y": 150,
    "q_underline_y2": 160, "kinetic_underline_off": 16,
    "kinetic_underline_off2": 26,
    "statement_underline_off": 12,
    "statement_underline_off2": 22, "underline_radius": 5}
if _pbi != _exp_bi:
    _bi_bad.append(("portrait beat icon", _pbi))
_lbi = _hr6aw._beat_icon_metrics(1080)
for _k in _pbi:
    if abs(_lbi[_k] / 1080 - _pbi[_k] / 1920) > 0.001:
        _bi_bad.append(("relative beat icon", _k, _lbi))
T("F6ax hark beat icon/underline H-scaled, portrait exact",
  not _bi_bad, f"bad={_bi_bad}")

# F6ay: hark network/list beat geometry portrait-raw —
# ~1.8x relative height landscape lo. H-scale, portrait exact.
_bg_bad = []
_pbg = _hr6aw._beat_geo_metrics(1920)
_exp_bg = {
    "net_r_min": 150, "net_r_max": 300, "net_line_w": 3,
    "net_node_r": 11, "net_centre_r": 46,
    "net_centre_icon": 30, "list_ellipse_x": 70,
    "list_ellipse_x2": 160, "list_ellipse_h": 90,
    "list_icon_x": 115, "list_icon_y": 45, "list_icon": 26,
    "list_text_x": 190, "list_text_y": 2, "list_sub_y": 76}
if _pbg != _exp_bg:
    _bg_bad.append(("portrait beat geo", _pbg))
_lbg = _hr6aw._beat_geo_metrics(1080)
for _k in _pbg:
    if abs(_lbg[_k] / 1080 - _pbg[_k] / 1920) > 0.001:
        _bg_bad.append(("relative beat geo", _k, _lbg))
T("F6ay hark network/list geo H-scaled, portrait exact",
  not _bg_bad, f"bad={_bg_bad}")

# F6az: hark year/compare/trend line geometry portrait-raw —
# ~1.8x relative height landscape lo. H-scale, portrait exact.
_bl_bad = []
_pbl = _hr6aw._beat_line_metrics(1920)
_exp_bl = {
    "year_line_half": 260, "year_line_y": -90,
    "year_line_w": 6, "compare_margin": 80,
    "compare_line_y": 90, "compare_line_w": 6,
    "trend_x0": -320, "trend_dx": 16, "trend_y": 120,
    "trend_amp": 26, "trend_slope": 1.1, "trend_line_w": 5}
if _pbl != _exp_bl:
    _bl_bad.append(("portrait beat line", _pbl))
_lbl = _hr6aw._beat_line_metrics(1080)
for _k in _pbl:
    if abs(_lbl[_k] / 1080 - _pbl[_k] / 1920) > 0.001:
        _bl_bad.append(("relative beat line", _k, _lbl))
T("F6az hark year/compare/trend line H-scaled, portrait exact",
  not _bl_bad, f"bad={_bl_bad}")

# F6ba: hark beat text widths portrait-raw — landscape lo
# margins sagam, underline 83% card. cw-scale, portrait exact.
_bw_bad = []
_pbw = _hr6aw._beat_text_widths(974)
if _pbw != {"text_w": 854, "quote_w": 834, "underline_w": 674,
            "underline_gate": 4}:
    _bw_bad.append(("portrait beat widths", _pbw))
_lbw = _hr6aw._beat_text_widths(1732)
for _k in _pbw:
    if abs(_lbw[_k] / 1732 - _pbw[_k] / 974) > 0.002:
        _bw_bad.append(("relative beat widths", _k, _lbw))
T("F6ba hark beat text widths cw-scaled, portrait exact",
  not _bw_bad, f"bad={_bw_bad}")

# F6bb: hark _ring stroke 26 portrait-raw — landscape ring
# radius chinna, stroke 21% radius vs 13% portrait. H-scale.
_rg_bad = []
if _hr6aw._ring_metrics(1920) != {"width": 26}:
    _rg_bad.append(("portrait ring", _hr6aw._ring_metrics(1920)))
_lrg = _hr6aw._ring_metrics(1080)
if abs(_lrg["width"] / 1080 - 26 / 1920) > 0.001:
    _rg_bad.append(("relative ring", _lrg))
T("F6bb hark ring stroke H-scaled, portrait exact",
  not _rg_bad, f"bad={_rg_bad}")

# F6bc: hark shrink floors 26/24 step 4 portrait-raw —
# landscape label_font 30 okka step ke floor, words drop.
_sh_bad = []
if _hr6aw._shrink_metrics(1920) != {"wrapped_floor": 26,
                                    "fit_floor": 24,
                                    "step": 4}:
    _sh_bad.append(("portrait shrink",
                    _hr6aw._shrink_metrics(1920)))
_lsh = _hr6aw._shrink_metrics(1080)
for _k, _v in (("wrapped_floor", 26), ("fit_floor", 24),
               ("step", 4)):
    if abs(_lsh[_k] / 1080 - _v / 1920) > 0.001:
        _sh_bad.append(("relative shrink", _k, _lsh))
T("F6bc hark shrink floors H-scaled, portrait exact",
  not _sh_bad, f"bad={_sh_bad}")

# F6bd: hark caption sizes 66/58/50/44 + radius 10
# portrait-raw — landscape top size 6.1% of height vs 3.4%.
_cap_bad = []
if _hr6aw._caption_metrics(1920) != {"sizes": (66, 58, 50, 44),
                                     "radius": 10, "gap": 12,
                                     "margin": 80, "y_off": 10,
                                     "grow": 5, "shadow": 2}:
    _cap_bad.append(("portrait caption",
                     _hr6aw._caption_metrics(1920)))
_lcap = _hr6aw._caption_metrics(1080)
for _got, _v in zip(_lcap["sizes"], (66, 58, 50, 44)):
    if abs(_got / 1080 - _v / 1920) > 0.001:
        _cap_bad.append(("relative caption size", _got, _v))
if abs(_lcap["radius"] / 1080 - 10 / 1920) > 0.001:
    _cap_bad.append(("relative caption radius", _lcap))
T("F6bd hark caption sizes/radius H-scaled, portrait exact",
  not _cap_bad, f"bad={_cap_bad}")

# F6be: hark caption gap 12 / margin 80 / y_off 10 /
# pop grow 5 / shadow 2 portrait-raw — landscape font
# shrinks 0.5625x kaani constants full, gap font ki
# ~1.8x relative.
_cap2_bad = []
_lcap2 = _hr6aw._caption_metrics(1080)
for _k, _v in (("gap", 12), ("margin", 80), ("y_off", 10),
               ("grow", 5), ("shadow", 2)):
    if abs(_lcap2[_k] / 1080 - _v / 1920) > 0.001:
        _cap2_bad.append((_k, _lcap2[_k], _v))
T("F6be hark caption gap/margin/y/grow/shadow H-scaled",
  not _cap2_bad, f"bad={_cap2_bad} landscape={_lcap2}")

# F6bf: hark caption pad floors 10/7 portrait-raw —
# landscape sizes 37/33/28/25 anni 10/7 ke clamp, pad_x
# font lo 27-40% (portrait 15-23%), box fat + widths
# inflated. Floors H-scale, portrait exact. 0.12s/0.14s
# time-based, canvas-independent (audit, no scale).
_pad_bad = []
for _s, _want in ((66, (12, 10)), (58, (10, 9)),
                  (50, (10, 8)), (44, (10, 7))):
    if _hr6aw._caption_pads(_s, 1920) != _want:
        _pad_bad.append(("portrait", _s,
                         _hr6aw._caption_pads(_s, 1920)))
for _s in (37, 33, 28, 25):
    _px, _py = _hr6aw._caption_pads(_s, 1080)
    if _px / _s > 0.24 or _py / _s > 0.20:
        _pad_bad.append(("landscape fat", _s, _px, _py))
T("F6bf hark caption pad floors H-scaled, portrait exact",
  not _pad_bad, f"bad={_pad_bad}")

# F6bg: hark _draw_beat default card (53,451,1027,1484)
# portrait-raw — landscape left-half + past bottom edge.
# Axis-scaled fallback, portrait exact.
_dc_bad = []
if _hr6aw._default_card(1080, 1920) != (53, 451, 1027, 1484):
    _dc_bad.append(("portrait", _hr6aw._default_card(1080, 1920)))
_lx0, _ly0, _lx1, _ly1 = _hr6aw._default_card(1920, 1080)
if not (0 < _lx0 < _lx1 < 1920 and 0 < _ly0 < _ly1 < 1080):
    _dc_bad.append(("landscape bounds", (_lx0, _ly0, _lx1, _ly1)))
if abs((_lx0 + _lx1) / 2 - 960) > 2:
    _dc_bad.append(("landscape off-centre", (_lx0, _lx1)))
T("F6bg hark default beat card axis-scaled, portrait exact",
  not _dc_bad, f"bad={_dc_bad}")

# F6bh: hark footer font 28 landscape / 34 portrait raw —
# height-relative landscape ~1.46x heavier. H-scaled,
# portrait exact.
_ff_bad = []
if _hr6aw._footer_metrics(1920) != 34:
    _ff_bad.append(("portrait", _hr6aw._footer_metrics(1920)))
if _hr6aw._footer_metrics(1080) != 19:
    _ff_bad.append(("landscape", _hr6aw._footer_metrics(1080)))
if abs(_hr6aw._footer_metrics(1080) / 1080
       - _hr6aw._footer_metrics(1920) / 1920) > 0.001:
    _ff_bad.append(("relative mismatch", _hr6aw._footer_metrics(1080)))
T("F6bh hark footer font H-scaled, portrait exact",
  not _ff_bad, f"bad={_ff_bad}")

# F6bi: hark _icon stroke floors max(2/3,...) portrait-raw —
# landscape small icons hit fixed floor, stroke 20% of size
# vs 11.5% portrait. Floor H-scaled, portrait exact.
_is_bad = []
for _s, _f, _fl, _want in [(26,0.09,2,2),(54,0.09,2,4),
                           (26,0.12,3,3),(64,0.12,3,7),
                           (26,0.1,3,3),(64,0.1,3,6)]:
    if _hr6aw._icon_stroke(1920,_s,_f,_fl) != _want:
        _is_bad.append(("portrait",_s,_f,_hr6aw._icon_stroke(1920,_s,_f,_fl)))
for _s, _f, _fl, _want in [(15,0.09,2,1),(15,0.12,3,2),
                           (15,0.1,3,2),(17,0.12,3,2),
                           (36,0.12,3,4)]:
    if _hr6aw._icon_stroke(1080,_s,_f,_fl) != _want:
        _is_bad.append(("landscape",_s,_f,_hr6aw._icon_stroke(1080,_s,_f,_fl)))
T("F6bi hark icon stroke floors H-scaled, portrait exact",
  not _is_bad, f"bad={_is_bad}")

# F6bj: _draw_wrapped_c/_fit_font default max_w=880 portrait-raw
# (81.5% portrait width, 45.8% landscape). Default W-scaled,
# portrait exact.
_mw_bad = []
if _hr6aw._default_max_w(1080) != 880:
    _mw_bad.append(("portrait", _hr6aw._default_max_w(1080)))
if _hr6aw._default_max_w(1920) != 1564:
    _mw_bad.append(("landscape", _hr6aw._default_max_w(1920)))
import inspect as _insp
for _fn in (_hr6aw._draw_wrapped_c, _hr6aw._fit_font):
    if _insp.signature(_fn).parameters["max_w"].default is not None:
        _mw_bad.append(("default", _fn.__name__))
T("F6bj hark default max_w W-scaled, portrait exact",
  not _mw_bad, f"bad={_mw_bad}")


# F6bk: underline gate _uw > 4 portrait-raw (0.59% of
# portrait underline vs 0.33% landscape). Gate card-scaled,
# portrait exact.
_ug_bad = []
if _hr6aw._beat_text_widths(974)["underline_gate"] != 4:
    _ug_bad.append(("portrait", _hr6aw._beat_text_widths(974)))
if _hr6aw._beat_text_widths(1732)["underline_gate"] != 7:
    _ug_bad.append(("landscape", _hr6aw._beat_text_widths(1732)))
import pathlib as _pl
_src = _pl.Path("hark_render.py").read_text()
if "if _uw > 4:" in _src or _src.count('if _uw > _bw["underline_gate"]:') != 3:
    _ug_bad.append(("sites", _src.count('if _uw > _bw["underline_gate"]:')))
T("F6bk hark underline gate card-scaled, portrait exact",
  not _ug_bad, f"bad={_ug_bad}")


# F6bl: title size 66/94 raw binary (1280x720 lo 9.2%H,
# 720x1280 lo 7.3%H). Orientation reference-height scaled,
# reference canvases exact.
_ts_bad = []
for _wh, _exp in (((1080, 1920), 94), ((1920, 1080), 66),
                  ((720, 1280), 63), ((1280, 720), 44)):
    if _hr6aw._title_font_size(*_wh) != _exp:
        _ts_bad.append((_wh, _hr6aw._title_font_size(*_wh)))
import pathlib as _pl2
_src2 = _pl2.Path("hark_render.py").read_text()
if "66 if W > H else 94" in _src2 or "_tsz = _title_font_size(W, H)" not in _src2:
    _ts_bad.append(("site", None))
T("F6bl hark title size reference-scaled, canvases exact",
  not _ts_bad, f"bad={_ts_bad}")



# F6bm: caption candidate-3 (0.749-0.804) overlapped the card
# (bottom 0.773) by 0.0216; planner + gates never checked
# caption-vs-card, low face -> captions over card, all PASS.
import layout_brain as _lb
_cc_bad = []
for _cand in _lb.CAPTION_CANDIDATES:
    if _lb._overlap(_cand, _lb.REF_ZONES["card"]) != 0.0:
        _cc_bad.append(("cand-card", _cand))
_low = _lb.plan_layout([{"kind": "face",
                         "box": (0.4, 0.845, 0.6, 0.95)}])
if _lb._overlap(tuple(_low["zones"]["captions"]),
                _lb.REF_ZONES["card"]) != 0.0:
    _cc_bad.append(("plan-card", _low["zones"]["captions"]))
_over = {"zones": {k: list(v) for k, v in _lb.REF_ZONES.items()},
         "subjects": []}
_over["zones"]["captions"] = [0.04, 0.749, 0.96, 0.804]
_gate = {c["rule"]: c["status"]
         for c in _lb.check_layout(_over)}
if _gate.get("HARK-LAYOUT-CARD") != "FAIL":
    _cc_bad.append(("gate", _gate))
T("F6bm caption candidates/gate never over card",
  not _cc_bad, f"bad={_cc_bad}")

# F6bn: tab planner returned the fixed caption zone even with
# a face in the band (caption_moved always False). Candidates
# stay under the tab card (bottom 0.700) and above the 0.80 UI
# area; a low face moves captions up, overlap honestly lower.
_tab_bad = []
for _cand in _lb.TAB_CAPTION_CANDIDATES:
    if _lb._overlap(_cand, _lb.TAB_ZONES["card"]) != 0.0 \
            or _cand[3] > 0.80:
        _tab_bad.append(("cand", _cand))
_face = [{"kind": "face", "box": (0.4, 0.78, 0.6, 0.90)}]
_tab = _lb.plan_layout(_face, profile="tab")
_default_ov = _lb._overlap(
    _lb.TAB_CAPTION_CANDIDATES[0],
    _lb._expand((0.4, 0.78, 0.6, 0.90)))
if not _tab["caption_moved"] \
        or not _tab["caption_overlap"] < _default_ov:
    _tab_bad.append(("plan", _tab["zones"]["captions"],
                     _tab["caption_overlap"], _default_ov))
_tgate = {c["rule"]: c["status"]
          for c in _lb.check_layout(_tab)}
if _tgate.get("HARK-LAYOUT-ALIGN") != "PASS" \
        or _tgate.get("HARK-LAYOUT-CARD") != "PASS":
    _tab_bad.append(("gate", _tgate))
_clean = _lb.plan_layout([], profile="tab")
if _clean["caption_moved"] \
        or _clean["zones"]["captions"] != [0.04, 0.72, 0.96, 0.79]:
    _tab_bad.append(("clean", _clean["zones"]["captions"]))
T("F6bn tab captions move off low face, card/UI clear",
  not _tab_bad, f"bad={_tab_bad}")

# F6bo: ALIGN_TOL (0.02) drift can push a zone onto its
# neighbour (tab footer gaps 0.005/0.010) with every gate
# PASS — no pairwise zone-overlap gate existed. Drifted
# footer on the card must FAIL HARK-LAYOUT-ZONES while ALIGN
# still passes; clean plans (both profiles) must PASS it.
_zone_bad = []
_drift = _lb.plan_layout([], profile="tab")
_drift["zones"]["footer"] = [0.20, 0.185, 0.80, 0.215]
_dgate = {c["rule"]: c["status"]
          for c in _lb.check_layout(_drift)}
if _dgate.get("HARK-LAYOUT-ALIGN") != "PASS" \
        or _dgate.get("HARK-LAYOUT-ZONES") != "FAIL":
    _zone_bad.append(("drift", _dgate))
for _prof in (None, "tab"):
    _cgate = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _cgate.get("HARK-LAYOUT-ZONES") != "PASS":
        _zone_bad.append(("clean", _prof, _cgate))
T("F6bo zone-overlap gate catches ALIGN_TOL footer drift",
  not _zone_bad, f"bad={_zone_bad}")

# F6bp: ALIGN_TOL drift pushes tab caption bottom 0.790 ->
# 0.809, inside the bottom-20% Shorts/Reels UI area, with
# every gate PASS — no UI safe-area gate existed. Drifted
# captions must FAIL HARK-LAYOUT-UI while ALIGN still passes;
# clean tab plan must PASS it; REF profile gets no UI gate.
_ui_bad = []
_uidrift = _lb.plan_layout([], profile="tab")
_uidrift["zones"]["captions"] = [0.04, 0.739, 0.96, 0.809]
_uigate = {c["rule"]: c["status"]
           for c in _lb.check_layout(_uidrift)}
if _uigate.get("HARK-LAYOUT-ALIGN") != "PASS" \
        or _uigate.get("HARK-LAYOUT-UI") != "FAIL":
    _ui_bad.append(("drift", _uigate))
_uclean = {c["rule"]: c["status"] for c in _lb.check_layout(
    _lb.plan_layout([], profile="tab"))}
if _uclean.get("HARK-LAYOUT-UI") != "PASS":
    _ui_bad.append(("clean-tab", _uclean))
_uref = {c["rule"]: c["status"] for c in _lb.check_layout(
    _lb.plan_layout([]))}
if "HARK-LAYOUT-UI" in _uref:
    _ui_bad.append(("ref-has-ui-gate", _uref))
T("F6bp tab caption UI safe-area gate catches ALIGN_TOL drift",
  not _ui_bad, f"bad={_ui_bad}")

# F6bq: ALIGN_TOL drift squeezes REF captions to bottom
# 0.900, a 0.001 gap above the footer (top 0.901) — no
# overlap, so ALIGN/ZONES PASS while text blocks touch.
# No minimum-gap gate existed. Drifted captions must FAIL
# HARK-LAYOUT-GAP while ALIGN/ZONES still pass; clean plans
# (both profiles, smallest intended gap 0.005) must PASS it.
_gap_bad = []
_gdrift = _lb.plan_layout([])
_gdrift["zones"]["captions"] = [0.04, 0.845, 0.96, 0.900]
_ggate = {c["rule"]: c["status"]
          for c in _lb.check_layout(_gdrift)}
if _ggate.get("HARK-LAYOUT-ALIGN") != "PASS" \
        or _ggate.get("HARK-LAYOUT-ZONES") != "PASS" \
        or _ggate.get("HARK-LAYOUT-GAP") != "FAIL":
    _gap_bad.append(("drift", _ggate))
for _prof in (None, "tab"):
    _cgate = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _cgate.get("HARK-LAYOUT-GAP") != "PASS":
        _gap_bad.append(("clean", _prof, _cgate))
T("F6bq zone min-gap gate catches ALIGN_TOL squeeze drift",
  not _gap_bad, f"bad={_gap_bad}")

# F6br: ALIGN_TOL drift pulls title/captions to x 0.021-0.979
# and card to 0.030-0.968 — safe_margin_x 0.04 nearly halved,
# text against the frame edge, ALIGN/ZONES/GAP all PASS. No
# side-margin gate existed. Drifted zones must FAIL
# HARK-LAYOUT-MARGIN while ALIGN still passes; clean plans
# (both profiles) must PASS it.
_margin_bad = []
_mdrift = _lb.plan_layout([])
_mdrift["zones"]["title"] = [0.021, 0.060, 0.979, 0.165]
_mdrift["zones"]["captions"] = [0.021, 0.829, 0.979, 0.884]
_mdrift["zones"]["card"] = [0.030, 0.235, 0.968, 0.773]
_mgate = {c["rule"]: c["status"]
          for c in _lb.check_layout(_mdrift)}
if _mgate.get("HARK-LAYOUT-ALIGN") != "PASS" \
        or _mgate.get("HARK-LAYOUT-MARGIN") != "FAIL":
    _margin_bad.append(("drift", _mgate))
for _prof in (None, "tab"):
    _cgate = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _cgate.get("HARK-LAYOUT-MARGIN") != "PASS":
        _margin_bad.append(("clean", _prof, _cgate))
T("F6br side safe-margin gate catches ALIGN_TOL edge drift",
  not _margin_bad, f"bad={_margin_bad}")

# F6bs: ALIGN_TOL per-edge drift moves footer to x 0.22-0.82
# (center 0.52) or widens it to 0.185-0.815 (width 0.63) with
# ALIGN/MARGIN/ZONES/GAP all PASS. Drifted footer must FAIL
# HARK-LAYOUT-CENTER while ALIGN passes; clean plans (both
# profiles) must PASS it.
_center_bad = []
for _fx in ([0.22, 0.901, 0.82, 0.931], [0.185, 0.901, 0.815, 0.931]):
    _cdrift = _lb.plan_layout([])
    _cdrift["zones"]["footer"] = _fx
    _cg = {c["rule"]: c["status"]
           for c in _lb.check_layout(_cdrift)}
    if _cg.get("HARK-LAYOUT-ALIGN") != "PASS" \
            or _cg.get("HARK-LAYOUT-CENTER") != "FAIL":
        _center_bad.append(("drift", _fx, _cg))
for _prof in (None, "tab"):
    _cg = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _cg.get("HARK-LAYOUT-CENTER") != "PASS":
        _center_bad.append(("clean", _prof, _cg))
T("F6bs center/width gate catches ALIGN_TOL footer drift",
  not _center_bad, f"bad={_center_bad}")

# F6bt: CENTER guards only x — ALIGN_TOL drift stretches title
# to y 0.040-0.185 (height 0.145 vs ref 0.105) or footer to
# height 0.068 vs ref 0.030 with every gate PASS. Drifted
# zones must FAIL HARK-LAYOUT-VCENTER while ALIGN passes;
# clean plans (both profiles, captions moved to candidate-3)
# must PASS it.
_vcenter_bad = []
_vdrift = _lb.plan_layout([])
_vdrift["zones"]["title"] = [0.04, 0.040, 0.96, 0.185]
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_vdrift)}
if _vg.get("HARK-LAYOUT-ALIGN") != "PASS" \
        or _vg.get("HARK-LAYOUT-VCENTER") != "FAIL":
    _vcenter_bad.append(("title", _vg))
_vdrift = _lb.plan_layout([])
_vdrift["zones"]["captions"] = [0.04, 0.779, 0.96, 0.834]
_vdrift["zones"]["footer"] = [0.20, 0.882, 0.80, 0.950]
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_vdrift)}
if _vg.get("HARK-LAYOUT-ALIGN") != "PASS" \
        or _vg.get("HARK-LAYOUT-VCENTER") != "FAIL":
    _vcenter_bad.append(("footer", _vg))
for _prof in (None, "tab"):
    _vg = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _vg.get("HARK-LAYOUT-VCENTER") != "PASS":
        _vcenter_bad.append(("clean", _prof, _vg))
_vmoved = _lb.plan_layout(
    [{"kind": "face", "box": (0.4, 0.82, 0.6, 0.90)}])
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_vmoved)}
if _vg.get("HARK-LAYOUT-VCENTER") != "PASS":
    _vcenter_bad.append(("moved-captions", _vmoved["zones"], _vg))
T("F6bt y-center/height gate catches ALIGN_TOL stretch drift",
  not _vcenter_bad, f"bad={_vcenter_bad}")

# F6bu: a NaN zone coordinate makes every gate comparison
# False, so a NaN title passed ALL gates (false pass); a
# non-numeric coordinate crashed check_layout instead of
# failing closed. Both must FAIL HARK-LAYOUT-VALID (and
# ALIGN), clean plans both profiles must PASS it.
_valid_bad = []
_nan = _lb.plan_layout([])
_nan["zones"]["title"] = [float("nan"), 0.060, 0.96, 0.165]
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_nan)}
if _vg.get("HARK-LAYOUT-VALID") != "FAIL" \
        or _vg.get("HARK-LAYOUT-ALIGN") != "FAIL":
    _valid_bad.append(("nan-title", _vg))
_str = _lb.plan_layout([])
_str["zones"]["footer"] = [0.20, "x", 0.80, 0.931]
try:
    _vg = {c["rule"]: c["status"]
           for c in _lb.check_layout(_str)}
    if _vg.get("HARK-LAYOUT-VALID") != "FAIL":
        _valid_bad.append(("str-footer", _vg))
except Exception as _e:
    _valid_bad.append(("str-footer-crash", repr(_e)))
_nansubj = _lb.plan_layout([])
_nansubj["subjects"] = [{"kind": "face",
                         "box": [float("nan"), 0.8, 0.6, 0.9]}]
_vg = {c["rule"]: c["status"]
       for c in _lb.check_layout(_nansubj)}
if _vg.get("HARK-LAYOUT-VALID") != "FAIL":
    _valid_bad.append(("nan-subject", _vg))
for _prof in (None, "tab"):
    _vg = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _vg.get("HARK-LAYOUT-VALID") != "PASS":
        _valid_bad.append(("clean", _prof, _vg))
T("F6bu NaN/non-numeric boxes fail closed, never false-pass",
  not _valid_bad, f"bad={_valid_bad}")

# F6bv: inverted / fully off-canvas / zero-area subject boxes
# overlap nothing, so all gates PASSed (false pass). They must
# FAIL HARK-LAYOUT-VALID; clean + partially off-canvas PASS.
_box_bad = []
for _nm, _box in (("inverted", [0.6, 0.9, 0.4, 0.82]),
                  ("offcanvas", [2, 2, 3, 3]),
                  ("zero", [0.5, 0.85, 0.5, 0.85])):
    _l = _lb.plan_layout([])
    _l["subjects"] = [{"kind": "face", "box": _box}]
    _vg = {c["rule"]: c["status"] for c in _lb.check_layout(_l)}
    if _vg.get("HARK-LAYOUT-VALID") != "FAIL":
        _box_bad.append((_nm, _vg))
_l = _lb.plan_layout([])
_l["subjects"] = [{"kind": "face", "box": [-0.1, 0.3, 0.4, 0.6]}]
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_l)}
if _vg.get("HARK-LAYOUT-VALID") != "PASS":
    _box_bad.append(("partial-offcanvas", _vg))
for _prof in (None, "tab"):
    _vg = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _vg.get("HARK-LAYOUT-VALID") != "PASS":
        _box_bad.append(("clean", _prof, _vg))
T("F6bv inverted/off-canvas boxes fail closed, never false-pass",
  not _box_bad, f"bad={_box_bad}")

# F6bw: malformed container types (zones list/str, subjects
# dict, layout list) crashed check_layout with AttributeError
# — no verdict at all. They must FAIL HARK-LAYOUT-VALID.
_type_bad = []
for _nm, _mut in (("zones-list", {"zones": [1, 2]}),
                  ("zones-str", {"zones": "x"}),
                  ("layout-list", [1, 2])):
    try:
        _vg = {c["rule"]: c["status"]
               for c in _lb.check_layout(_mut)}
    except Exception as _e:
        _type_bad.append((_nm, "crash", str(_e)))
        continue
    if _vg.get("HARK-LAYOUT-VALID") != "FAIL":
        _type_bad.append((_nm, _vg))
_l = _lb.plan_layout([])
_l["subjects"] = {"kind": "face", "box": [0.4, 0.8, 0.6, 0.9]}
try:
    _vg = {c["rule"]: c["status"] for c in _lb.check_layout(_l)}
    if _vg.get("HARK-LAYOUT-VALID") != "FAIL":
        _type_bad.append(("subjects-dict", _vg))
except Exception as _e:
    _type_bad.append(("subjects-dict", "crash", str(_e)))
for _prof in (None, "tab"):
    _vg = {c["rule"]: c["status"] for c in _lb.check_layout(
        _lb.plan_layout([], profile=_prof))}
    if _vg.get("HARK-LAYOUT-VALID") != "PASS":
        _type_bad.append(("clean", _prof, _vg))
T("F6bw malformed layout types fail closed, never crash",
  not _type_bad, f"bad={_type_bad}")

# F6bx: kind/profile casing bypassed safety — subject kind
# "Face" over the captions passed every gate (faces list
# empty), planner never moved captions, profile "Tab" skipped
# the UI safe-area gate, unknown kind silently ignored.
_kind_bad = []
_l = _lb.plan_layout([])
_l["subjects"] = [{"kind": "Face", "box": [0.3, 0.82, 0.7, 0.89]}]
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_l)}
if _vg.get("HARK-LAYOUT-FACE") != "FAIL":
    _kind_bad.append(("Face-capital", _vg))
if not _lb.plan_layout(
        [{"kind": " Face ", "box": [0.3, 0.82, 0.7, 0.89]}]
        )["caption_moved"]:
    _kind_bad.append(("planner-Face-capital", "not moved"))
_l = _lb.plan_layout([])
_l["subjects"] = [{"kind": "unknown",
                   "box": [0.3, 0.82, 0.7, 0.89]}]
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_l)}
if _vg.get("HARK-LAYOUT-VALID") != "FAIL":
    _kind_bad.append(("unknown-kind", _vg))
_l = _lb.plan_layout([], profile="tab")
_l["profile"] = "Tab"
_l["zones"]["captions"] = [0.04, 0.72, 0.96, 0.809]
_vg = {c["rule"]: c["status"] for c in _lb.check_layout(_l)}
if _vg.get("HARK-LAYOUT-UI") != "FAIL":
    _kind_bad.append(("Tab-capital", _vg))
T("F6bx kind/profile casing cannot bypass layout gates",
  not _kind_bad, f"bad={_kind_bad}")

# ================= Fix 7: pack integrity =================
import visual_director as VD

_pack = VD.taste_pack()
T("F7 the pack loads in full (head + tail markers, sane band)",
  _pack.startswith("# JULIE TASTE PACK")
  and "Post-film self-grade" in _pack[-600:]
  and "delivery note." in _pack[-200:]
  and 40000 <= len(_pack) <= 120000, f"{len(_pack)} chars")

# ================= Fold-in: packaging grades the film =================
import packaging as pkg

_pkg = pkg.build_packaging(
    "Auto", "The Rise of Electric Cars: Revolution on Wheels",
    [{"title": "The Shift", "start_s": 0, "end_s": 100}],
    duration=100)
T("P1 packaging with an AUTO topic grades the DELIVERED title",
  "Auto" not in _pkg["chosen_pair"]["title"]
  and _pkg["topic"] == "The Rise of Electric Cars: "
  "Revolution on Wheels", str(_pkg["chosen_pair"]))

print(f"\nround4test: {len(fails)} failed")
if fails:
    print("FAILED:", fails)
    sys.exit(1)
print("round4test: ALL PASS")
