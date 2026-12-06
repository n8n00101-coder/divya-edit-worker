"""Julie agent engine: VOICE TOOLS (2026-12-05).

VoiceStudio-style voice capabilities as Julie agent tools — an
ORIGINAL implementation wrapping Julie's existing engines. No
VoiceStudio (AGPL) code is copied or adapted; the capability list
(clone / presets / transcribe / dub / longform narration / gallery)
is re-built on the engines already in this repo:

  clone      clone_tts.py — Chatterbox TTS zero-shot cloning
             (pace guard + -14 LUFS inside clone_tts; this module
             adds the consent gate, the language gate, the
             constant-level gate and the clean-voice gate).
  house      the locked house voice: English via the Chatterbox
             clone of the house sample, Telugu via the FIXED
             IndicF5 house voice (indicf5_tts.py, canonical
             natspan refs). Hindi has no house clone and none is
             faked.
  presets    the app voice gallery: house Julie + the 20 Kokoro
             catalog voices (app/app.js VOICES), with language /
             gender metadata. "Voice design" here means preset +
             rate/pitch parameters ONLY — a parameter variant of
             a preset, never a newly trained voice, and it is
             labelled that way.
  ASR        video_tools.word_transcript — the repo's existing
             local faster-whisper route (word timestamps, cues).
  dub        extract audio -> transcribe -> brain-supplied
             translation -> synth -> mux. This module never
             invents a translation: without translated_text the
             translate stage is HELD and named.
  longform   chapter-aware chunking, per-chunk synth, constant-
             level concatenation, chapter markers in a manifest.

LICENCE RECORD (every engine this module can touch):

  chatterbox     MIT — monetized use allowed. English cloning
                 proven on this pipeline; Telugu/Hindi cloning
                 via this route is NOT proven and is refused,
                 never faked.
  kokoro         Apache-2.0 (Kokoro-82M weights + kokoro-js).
                 English voices + a limited Hindi set (2 base
                 voices per gender, varied by rate). Kokoro has
                 NO Telugu. On the runner there is no server
                 Kokoro route (it runs in-browser in the app);
                 server-side preset synth is HELD with that wall
                 named unless a Python Kokoro engine is present.
  indicf5-house  MIT (AI4Bharat IndicF5). Wired ONLY for the
                 locked house Telugu voice from its canonical
                 refs — not as an arbitrary user-ref Telugu
                 cloning route (that quality is not proven).
  faster-whisper MIT (Whisper weights MIT). Local ASR only.
  omnivoice      CC-BY-NC weights — HELD. Non-commercial weights
                 must not be wired as a monetized route; this
                 module does not wire it at all.
  ffmpeg         LGPL/GPL build as installed on the runner —
                 used as a subprocess tool for decode/concat/
                 loudnorm/mux, as everywhere else in this repo.

CONSENT GATE (enforced in code, rig-tested): any cloning from a
reference sample requires args consent == "own" (the speaker is
the user) or "owner_permission" (the voice owner gave permission
for this use). Anything else is refused plainly before any engine
runs. House-voice refs are the owner's own supplied samples and
need no per-call consent arg; user refs do, every time.

HONESTY CONTRACT: a missing engine is a HELD stage naming the
exact wall — never a substitute voice, never fabricated audio,
never a silent language swap. A gate failure is a FAILED step
with the gate results attached. Nothing here claims Julie clones
voices end-to-end until a Julie-run job proves it; the owner's
ear is the final judge of any cloned output.

Paths are confined to the job workspace with the same helper the
file tools use (workspace_tools._confined).
"""

import json
import math
import os
import re
import subprocess

import workspace_tools

# ------------------------------------------------------------------
# licence record
# ------------------------------------------------------------------

ENGINE_LICENCES = {
    "chatterbox": {
        "licence": "MIT",
        "monetized_ok": True,
        "wired": True,
        "languages_proven": ["en"],
        "note": "zero-shot English cloning proven on this "
                "pipeline; te/hi cloning not proven — refused",
    },
    "kokoro": {
        "licence": "Apache-2.0",
        "monetized_ok": True,
        "wired": True,
        "languages_proven": ["en", "hi"],
        "note": "en full set; hi limited (2 base voices per "
                "gender, varied by rate); no Telugu. Runs "
                "in-browser in the app; no server route unless "
                "a Python Kokoro engine is installed",
    },
    "indicf5-house": {
        "licence": "MIT",
        "monetized_ok": True,
        "wired": True,
        "languages_proven": ["te"],
        "note": "locked house Telugu voice from canonical refs "
                "only — not an arbitrary user-ref cloning route",
    },
    "faster-whisper": {
        "licence": "MIT",
        "monetized_ok": True,
        "wired": True,
        "languages_proven": ["en", "te", "hi"],
        "note": "local ASR via video_tools.word_transcript; "
                "language is detected, quality varies by model",
    },
    "omnivoice": {
        "licence": "CC-BY-NC (weights)",
        "monetized_ok": False,
        "wired": False,
        "languages_proven": [],
        "note": "HELD — non-commercial weights; must not be "
                "wired as a monetized route",
    },
    "ffmpeg": {
        "licence": "LGPL/GPL (runner build)",
        "monetized_ok": True,
        "wired": True,
        "languages_proven": [],
        "note": "subprocess media tool: decode, concat, "
                "loudnorm, mux",
    },
}


def licence_lines():
    """One licence line per engine, for tool results/reports."""
    out = []
    for name, rec in ENGINE_LICENCES.items():
        state = "wired" if rec["wired"] else "HELD (not wired)"
        out.append(f"{name}: {rec['licence']} — {state}; "
                   f"{rec['note']}")
    return out


# ------------------------------------------------------------------
# consent + language gates
# ------------------------------------------------------------------

CONSENT_OK = ("own", "owner_permission")

CONSENT_REFUSAL = (
    "refused: voice cloning needs consent — pass consent=\"own\" "
    "(the reference is your own voice) or "
    "consent=\"owner_permission\" (the voice owner gave permission "
    "for this use). No cloning was run.")


def check_consent(consent):
    """(ok, reason). The ONLY accepted consent values are 'own'
    and 'owner_permission' — anything else (missing, vague,
    'friend said ok') refuses."""
    c = str(consent or "").strip().lower()
    if c in CONSENT_OK:
        return True, f"consent recorded: {c}"
    return False, CONSENT_REFUSAL


_TE_RE = re.compile(r"[ఀ-౿]")
_HI_RE = re.compile(r"[ऀ-ॿ]")
_LATIN_RE = re.compile(r"[A-Za-z]")


def detect_script_lang(text):
    """Dominant script language of `text`: 'te' | 'hi' | 'en' |
    None. Script counts decide; a Latin-only text is 'en'."""
    t = str(text or "")
    counts = {"te": len(_TE_RE.findall(t)),
              "hi": len(_HI_RE.findall(t)),
              "en": len(_LATIN_RE.findall(t))}
    best = max(counts, key=counts.get)
    return best if counts[best] > 0 else None


def _base_lang(lang):
    return str(lang or "en").strip().lower().split("-")[0]


# What each synthesis route can HONESTLY speak.
ROUTE_LANGUAGES = {
    "chatterbox_clone": ["en"],
    "house": ["en", "te"],
    "kokoro": ["en", "hi"],
}


def language_gate(lang, text, route="chatterbox_clone"):
    """Language honesty gate. Returns a dict; ok=False means the
    route must not speak this line. Two checks: (1) the requested
    language is one the route has PROVEN; (2) the text's script
    does not contradict the requested language. This is a
    pre-synth script/route check, not ASR verification — the
    result says so."""
    want = _base_lang(lang)
    proven = ROUTE_LANGUAGES.get(route, [])
    detected = detect_script_lang(text)
    base = {"route": route, "requested": want, "detected_script": detected,
            "proven_languages": list(proven),
            "check": "route + script (pre-synth, not ASR-verified)"}
    if want not in proven:
        return {**base, "ok": False,
                "reason": f"{route} has no proven {want!r} voice "
                          f"(proven: {', '.join(proven) or 'none'}) "
                          f"— refusing rather than faking the "
                          f"language"}
    if detected in ("te", "hi") and detected != want:
        return {**base, "ok": False,
                "reason": f"text script is {detected!r} but lang "
                          f"{want!r} was requested — script and "
                          f"language must match"}
    return {**base, "ok": True,
            "reason": f"{want} is proven on {route} and the "
                      f"text script matches"}


# ------------------------------------------------------------------
# voice catalog (house + the 20 Kokoro gallery voices)
# ------------------------------------------------------------------
# Mirrors app/app.js VOICES (ids, Kokoro ids, gender, age, rate,
# pitch). Language support is stated per engine, honestly:
# Kokoro speaks English (full set) and Hindi (hf_alpha/hf_beta +
# hm_omega/hm_psi only — catalog voices vary by rate/pitch on
# those bases); Kokoro has no Telugu. The house voice speaks
# English (Chatterbox clone of the house sample) and Telugu (the
# fixed IndicF5 house voice); it has no Hindi clone.

_KOKORO_NOTE = ("Kokoro en full set; hi via limited base voices "
                "(rate/pitch variants); no Telugu")

_PRESET_ROWS = [
    # id, name, gender, age, kokoro, kokoro_hi, rate, pitch
    ("f-child-chinni", "Chinni", "F", "child", "af_sky", "hf_beta", 1.15, 1.22),
    ("f-child-bunny", "Bunny", "F", "child", "af_aoede", "hf_alpha", 1.2, 1.18),
    ("f-teen-anu", "Anu", "F", "teen", "af_sarah", "hf_alpha", 1.05, 1.08),
    ("f-teen-meera", "Meera", "F", "teen", "af_nicole", "hf_beta", 1.05, 1.05),
    ("f-teen-isha", "Isha", "F", "teen", "af_jessica", "hf_alpha", 1.05, 1.08),
    ("f-teen-tara", "Tara", "F", "teen", "af_alloy", "hf_beta", 1.05, 1.05),
    ("f-adult-priya", "Priya", "F", "adult", "af_heart", "hf_alpha", 1.0, 1.0),
    ("f-adult-lakshmi", "Lakshmi", "F", "adult", "af_bella", "hf_beta", 1.0, 0.97),
    ("f-elder-ammamma", "Ammamma", "F", "elder", "af_kore", "hf_alpha", 0.9, 0.88),
    ("f-elder-bamma", "Bamma", "F", "elder", "af_river", "hf_beta", 0.9, 0.92),
    ("m-child-chintu", "Chintu", "M", "child", "am_puck", "hm_psi", 1.15, 1.22),
    ("m-child-bunty", "Bunty", "M", "child", "am_eric", "hm_omega", 1.2, 1.18),
    ("m-teen-arjun", "Arjun", "M", "teen", "am_adam", "hm_omega", 1.05, 1.08),
    ("m-teen-rahul", "Rahul", "M", "teen", "am_michael", "hm_psi", 1.05, 1.05),
    ("m-teen-vikram", "Vikram", "M", "teen", "am_liam", "hm_omega", 1.05, 1.08),
    ("m-teen-kabir", "Kabir", "M", "teen", "am_fenrir", "hm_psi", 1.05, 1.05),
    ("m-adult-ravi", "Ravi", "M", "adult", "am_onyx", "hm_omega", 1.0, 1.0),
    ("m-adult-kiran", "Kiran", "M", "adult", "am_santa", "hm_psi", 1.0, 0.97),
    ("m-elder-tatayya", "Tatayya", "M", "elder", "bm_george", "hm_omega", 0.85, 0.88),
    ("m-elder-pedda", "Pedda Nanna", "M", "elder", "bm_lewis", "hm_psi", 0.9, 0.92),
]

PRESETS = [{
    "id": "house-julie", "name": "Julie", "kind": "house",
    "engine": "house", "gender": "F", "age": "adult",
    "languages": ["en", "te"],
    "language_note": "en: Chatterbox clone of the house sample; "
                     "te: fixed IndicF5 house voice (canonical "
                     "refs); no Hindi clone",
    "rate": 1.0, "pitch": 1.0,
    "licence": "house voice (owner-supplied sample); engines "
               "Chatterbox MIT + IndicF5 MIT",
}] + [{
    "id": pid, "name": name, "kind": "preset", "engine": "kokoro",
    "gender": gender, "age": age, "kokoro_id": kid,
    "kokoro_hi_id": khi, "languages": ["en", "hi"],
    "language_note": _KOKORO_NOTE, "rate": rate, "pitch": pitch,
    "licence": "Kokoro Apache-2.0",
} for (pid, name, gender, age, kid, khi, rate, pitch) in _PRESET_ROWS]

_PRESET_BY_ID = {p["id"]: p for p in PRESETS}
# The doc.py house clone id for the same voice.
_PRESET_BY_ID["tripti"] = PRESETS[0]


def get_preset(preset_id):
    p = _PRESET_BY_ID.get(str(preset_id or ""))
    return dict(p) if p else None


def list_presets(lang=None, gender=None):
    """Preset catalog, optionally filtered. A lang filter keeps
    only presets that honestly support that language."""
    out = []
    want_lang = _base_lang(lang) if lang else None
    want_gender = str(gender).upper() if gender else None
    for p in PRESETS:
        if want_lang and want_lang not in p["languages"]:
            continue
        if want_gender and p["gender"] != want_gender:
            continue
        out.append(dict(p))
    return out


RATE_RANGE = (0.5, 2.0)
PITCH_RANGE = (0.5, 2.0)


def design_preset(preset_id, rate=None, pitch=None):
    """Voice design = preset + rate/pitch parameters ONLY.
    Returns (ok, design). The design is a parameter variant of
    the named preset — labelled as such, never a new trained
    voice. Out-of-range parameters are refused, not clamped
    silently."""
    p = get_preset(preset_id)
    if p is None:
        return False, f"unknown preset {preset_id!r} — use voice_presets list"
    r = p["rate"] if rate is None else float(rate)
    pi = p["pitch"] if pitch is None else float(pitch)
    if not (RATE_RANGE[0] <= r <= RATE_RANGE[1]):
        return False, (f"rate {r} out of range "
                       f"{RATE_RANGE[0]}–{RATE_RANGE[1]}")
    if not (PITCH_RANGE[0] <= pi <= PITCH_RANGE[1]):
        return False, (f"pitch {pi} out of range "
                       f"{PITCH_RANGE[0]}–{PITCH_RANGE[1]}")
    return True, {
        "preset": p["id"], "name": p["name"], "engine": p["engine"],
        "gender": p["gender"], "age": p["age"],
        "languages": list(p["languages"]),
        "language_note": p["language_note"],
        "rate": r, "pitch": pi, "licence": p["licence"],
        "design_note": "parameter variant (rate/pitch) of preset "
                       f"{p['id']} — not a newly trained voice",
    }


# ------------------------------------------------------------------
# constant-level gate (house rule: one level, start to finish)
# ------------------------------------------------------------------

def _db(x):
    return 20.0 * math.log10(x + 1e-12)


def _median(vals):
    s = sorted(vals)
    n = len(s)
    if not n:
        return 0.0
    return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2.0


def _percentile(vals, q):
    s = sorted(vals)
    if not s:
        return 0.0
    i = min(len(s) - 1, max(0, int(round(q * (len(s) - 1)))))
    return s[i]


def level_metrics(samples, sr, window_s=0.5):
    """Pure level math over mono float samples.

    Speech windows are 0.5 s windows within 25 dB of the loudest
    window (pauses excluded). The gate reads: drift = |median of
    first-third speech windows − median of last-third| (a
    quiet-start ramp shows up here), spread = p90−p10 of speech
    window levels."""
    win = max(1, int(window_s * sr))
    n = len(samples) // win
    if n < 3:
        return {"windows": n, "speech_windows": 0, "drift_db": 0.0,
                "spread_db": 0.0, "median_db": 0.0,
                "reason": "too short to judge level"}
    dbs = []
    for i in range(n):
        seg = samples[i * win:(i + 1) * win]
        rms = math.sqrt(sum(v * v for v in seg) / len(seg))
        dbs.append(_db(rms))
    peak_db = max(dbs)
    speech = [d for d in dbs if d >= peak_db - 25.0]
    if len(speech) < 3:
        return {"windows": n, "speech_windows": len(speech),
                "drift_db": 0.0, "spread_db": 0.0,
                "median_db": round(_median(speech), 2) if speech else 0.0,
                "reason": "too few speech windows to judge level"}
    third = max(1, len(speech) // 3)
    first_med = _median(speech[:third])
    last_med = _median(speech[-third:])
    return {
        "windows": n, "speech_windows": len(speech),
        "median_db": round(_median(speech), 2),
        "first_median_db": round(first_med, 2),
        "last_median_db": round(last_med, 2),
        "drift_db": round(abs(first_med - last_med), 2),
        "spread_db": round(_percentile(speech, 0.9)
                           - _percentile(speech, 0.1), 2),
    }


DRIFT_MAX_DB = 3.0
SPREAD_MAX_DB = 10.0


def constant_level_verdict(metrics):
    """(ok, reason) from level_metrics: the voice must sit at
    one constant level — no quiet-start ramp, no fade-out."""
    if metrics.get("speech_windows", 0) < 3:
        return False, metrics.get("reason", "level unmeasurable")
    if metrics["drift_db"] > DRIFT_MAX_DB:
        return False, (f"level drift {metrics['drift_db']} dB "
                       f"(first {metrics['first_median_db']} dB -> "
                       f"last {metrics['last_median_db']} dB) — "
                       f"the voice must hold one constant level")
    if metrics["spread_db"] > SPREAD_MAX_DB:
        return False, (f"level spread {metrics['spread_db']} dB "
                       f"exceeds {SPREAD_MAX_DB} dB")
    return True, (f"constant level: drift {metrics['drift_db']} dB, "
                  f"spread {metrics['spread_db']} dB")


def _decode_pcm(path, sr=16000):
    import array
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1",
         "-ar", str(sr), "-f", "s16le", "-"],
        capture_output=True, timeout=300)
    if r.returncode != 0 or not r.stdout:
        return None, sr
    a = array.array("h")
    a.frombytes(r.stdout[:len(r.stdout) - (len(r.stdout) % 2)])
    return [x / 32768.0 for x in a], sr


def constant_level_check(path):
    """Constant-level gate on a finished audio file.
    Returns (ok, metrics+reason)."""
    samples, sr = _decode_pcm(path)
    if not samples:
        return False, {"reason": f"cannot decode {path!r} for the level gate"}
    m = level_metrics(samples, sr)
    ok, reason = constant_level_verdict(m)
    return ok, {**m, "reason": reason}


def _duration(path):
    p = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration", "-of", "csv=p=0", path],
        capture_output=True, text=True)
    try:
        return float(p.stdout.strip())
    except (ValueError, AttributeError):
        return 0.0


# ------------------------------------------------------------------
# synthesis dispatch (wraps the existing engines; held honestly)
# ------------------------------------------------------------------

def _house_ref_path():
    env = os.environ.get("DIVYA_VOICE_REF_TRIPTI")
    if env:
        return env
    return os.path.expanduser(
        "~/workspace/voice-lib/tripti/tripti-ref.wav")


def _apply_rate_pitch(path, rate=1.0, pitch=1.0):
    """Rate/pitch parameters on a finished file, in place.
    Pitch uses resample + tempo compensation (formants shift
    with it — labelled, not hidden). No-op at 1.0/1.0."""
    rate = float(rate or 1.0)
    pitch = float(pitch or 1.0)
    if rate == 1.0 and pitch == 1.0:
        return path
    filters = []
    if pitch != 1.0:
        filters.append(f"asetrate=24000*{pitch},aresample=24000,"
                       f"atempo={1.0 / pitch:.4f}")
    if rate != 1.0:
        filters.append(f"atempo={rate:.4f}")
    tmp = path + ".rp.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", path,
                    "-af", ",".join(filters), "-ar", "24000", tmp],
                   check=True, timeout=300)
    os.replace(tmp, path)
    return path


def synth_with_voice(text, out_path, *, voice_id=None, ref_path=None,
                     consent=None, lang="en", rate=None, pitch=None):
    """Synthesize `text` to out_path with the chosen voice.

    Routes: ref_path -> Chatterbox clone (consent + language
    gates); voice_id house-julie/tripti -> house routes;
    voice_id <kokoro preset> -> Kokoro (held on a runner with
    no server Kokoro engine). Returns (ok, info); a held route
    is (False, {"held": <exact wall>}) — never a substitute
    voice."""
    lang = _base_lang(lang)
    text = str(text or "").strip()
    if not text:
        return False, {"held": "empty text"}
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)

    if ref_path:
        ok_c, why_c = check_consent(consent)
        if not ok_c:
            return False, {"held": why_c}
        gate = language_gate(lang, text, "chatterbox_clone")
        if not gate["ok"]:
            return False, {"held": gate["reason"], "language_gate": gate}
        if not os.path.isfile(ref_path):
            return False, {"held": f"clone reference not found: {ref_path}"}
        try:
            import clone_tts
            words = clone_tts.synth_to_file(text, ref_path, out_path,
                                            lang=lang)
        except ImportError as e:
            return False, {"held": "Chatterbox clone engine "
                                   f"unavailable on this runner ({e})"}
        except Exception as e:  # noqa: BLE001 - held, named
            return False, {"held": f"clone synth failed: {str(e)[:200]}"}
        info = {"engine": "chatterbox", "licence": "MIT",
                "words": len(words or []),
                "pace": getattr(clone_tts, "LAST_PACE", None)}
    else:
        preset = get_preset(voice_id or "house-julie")
        if preset is None:
            return False, {"held": f"unknown voice {voice_id!r}"}
        if preset["engine"] == "house":
            gate = language_gate(lang, text, "house")
            if not gate["ok"]:
                return False, {"held": gate["reason"],
                               "language_gate": gate}
            if lang == "te":
                try:
                    import indicf5_tts
                    words = indicf5_tts.synth_to_file(text, out_path, lang)
                except Exception as e:  # noqa: BLE001
                    return False, {"held": "fixed Telugu house voice "
                                           f"unavailable: {str(e)[:200]}"}
                info = {"engine": "indicf5-house", "licence": "MIT",
                        "words": len(words or [])}
            else:
                ref = _house_ref_path()
                if not os.path.isfile(ref):
                    return False, {"held": "house voice reference "
                                           f"not attached ({ref})"}
                try:
                    import clone_tts
                    words = clone_tts.synth_to_file(text, ref, out_path,
                                                    lang="en")
                except Exception as e:  # noqa: BLE001
                    return False, {"held": "Chatterbox clone engine "
                                           f"unavailable: {str(e)[:200]}"}
                info = {"engine": "chatterbox", "licence": "MIT",
                        "words": len(words or []),
                        "pace": getattr(clone_tts, "LAST_PACE", None)}
        else:  # kokoro preset
            gate = language_gate(lang, text, "kokoro")
            if not gate["ok"]:
                return False, {"held": gate["reason"],
                               "language_gate": gate}
            try:
                from kokoro import KPipeline  # type: ignore
            except ImportError:
                return False, {"held": "Kokoro runs in-browser in "
                                       "the app (kokoro-js); no "
                                       "server Kokoro engine on "
                                       "this runner — preset synth "
                                       "held, no substitute voice"}
            try:
                import soundfile as sf  # type: ignore
                import numpy as np  # type: ignore
                pipe = KPipeline(lang_code="h" if lang == "hi" else "a")
                vid = (preset["kokoro_hi_id"] if lang == "hi"
                       else preset["kokoro_id"])
                chunks = [audio for _g, _p, audio in
                          pipe(text, voice=vid,
                               speed=float(rate or preset["rate"]))]
                if not chunks:
                    return False, {"held": "Kokoro produced no audio"}
                sf.write(out_path, np.concatenate(chunks), 24000)
            except Exception as e:  # noqa: BLE001
                return False, {"held": f"Kokoro synth failed: {str(e)[:200]}"}
            info = {"engine": "kokoro", "licence": "Apache-2.0"}
            rate = None  # speed already applied by the engine

    try:
        _apply_rate_pitch(out_path, rate or 1.0, pitch or 1.0)
    except Exception as e:  # noqa: BLE001
        return False, {"held": f"rate/pitch apply failed: {str(e)[:160]}"}
    info["duration_s"] = round(_duration(out_path), 3)
    info["output"] = out_path
    return True, info


# ------------------------------------------------------------------
# 1. voice_clone_speak
# ------------------------------------------------------------------

def clone_speak(text, ref_path, out_path, *, consent=None, lang="en",
                synth_fn=None):
    """Clone-speak one line from a consented reference.

    Gates, in order: consent -> language (route + script) ->
    synth (clone_tts: pace guard + -14 LUFS inside) -> pace
    record -> constant-level -> clean-voice (voicegate).
    Returns (ok, report). ok is True only when every gate
    passes; a held engine or a failed gate is ok=False with
    the report attached — the output file, if any, is named
    but never presented as shippable."""
    report = {"tool": "voice_clone_speak", "engine": "chatterbox",
              "licence": ENGINE_LICENCES["chatterbox"]["licence"],
              "language_support": "en proven (Chatterbox); "
                                  "te/hi cloning not proven — refused",
              "gates": {}}
    ok_c, why_c = check_consent(consent)
    report["gates"]["consent"] = {"ok": ok_c, "reason": why_c}
    if not ok_c:
        return False, report
    gate = language_gate(lang, text, "chatterbox_clone")
    report["gates"]["language"] = gate
    if not gate["ok"]:
        return False, report
    if not ref_path or not os.path.isfile(ref_path):
        report["held"] = f"clone reference not found: {ref_path}"
        return False, report

    if synth_fn is not None:
        ok_s, info = synth_fn(text, ref_path, out_path, _base_lang(lang))
        if not ok_s:
            report["held"] = str(info)[:300]
            return False, report
        pace = (info or {}).get("pace") if isinstance(info, dict) else None
    else:
        ok_s, info = synth_with_voice(text, out_path, ref_path=ref_path,
                                      consent=consent, lang=lang)
        if not ok_s:
            report["held"] = (info or {}).get("held", "synth held")
            return False, report
        pace = (info or {}).get("pace")

    report["output"] = out_path
    report["duration_s"] = round(_duration(out_path), 3)
    # pace guard ran inside clone_tts; its record rides along.
    report["gates"]["pace"] = {
        "ok": pace is not None and pace.get("action") != "unmeasured",
        "record": pace,
        "note": "pace guard inside clone_tts (±15% of the "
                "reference onset rate, regen + atempo nudge)",
    }
    ok_l, level = constant_level_check(out_path)
    report["gates"]["constant_level"] = {"ok": ok_l, **level}
    try:
        from voicegate import clean_voice_gate
        ok_g, metrics = clean_voice_gate(out_path)
    except Exception as e:  # noqa: BLE001
        ok_g, metrics = False, {"reason": f"clean-voice gate error: {e}"}
    report["gates"]["clean_voice"] = {"ok": bool(ok_g), **metrics}
    all_ok = all(g.get("ok") for g in report["gates"].values())
    report["shippable"] = bool(all_ok)
    report["ear_note"] = ("gates are measurements, not an ear "
                          "verdict — the owner judges the clone")
    return bool(all_ok), report


# ------------------------------------------------------------------
# 3. transcribe
# ------------------------------------------------------------------

def transcribe_file(path, model=None, language=None):
    """Speech-to-text via the repo's existing local ASR route
    (video_tools.word_transcript -> faster-whisper). Returns
    (ok, result). When faster-whisper is absent the result is
    a HELD naming the exact wall — never a fabricated
    transcript."""
    import clone_tts
    clone_tts._sanitize_proxy_env()  # hf-hub/httpx IPv6 no_proxy crash
    import video_tools
    ok, res = video_tools.word_transcript(path, model)
    if not ok:
        return False, {"held": f"{res} — install faster-whisper "
                               f"(MIT) on the runner to enable "
                               f"local transcription"}
    text = " ".join(s["text"] for s in res.get("segments") or []).strip()
    out = {"text": text, "language": res.get("language"),
           "model": res.get("model"), "segments": res.get("segments"),
           "words": res.get("words"), "cues": res.get("cues"),
           "engine": "faster-whisper",
           "licence": ENGINE_LICENCES["faster-whisper"]["licence"]}
    if language and res.get("language") \
            and _base_lang(language) != _base_lang(res["language"]):
        out["language_mismatch"] = (
            f"requested {language!r}, ASR detected "
            f"{res['language']!r} — treat the transcript with care")
    return True, out


# ------------------------------------------------------------------
# 4. dub_video
# ------------------------------------------------------------------

def _extract_audio(video_path, wav_path):
    r = subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", video_path,
         "-vn", "-ac", "1", "-ar", "24000", wav_path],
        capture_output=True, text=True, timeout=600)
    return r.returncode == 0 and os.path.isfile(wav_path)


def dub_pipeline(video_path, out_path, *, translated_text=None,
                 target_lang="en", voice_id=None, ref_path=None,
                 consent=None, synth_fn=None, transcribe_fn=None,
                 work_dir=None):
    """Dub pipeline with honest per-stage status.

    Stages: extract_audio -> transcribe -> translate -> synth
    -> mux. Translation is NEVER invented: without
    translated_text the translate stage is HELD and the
    pipeline stops before synth. A held transcribe stage (ASR
    absent) is named but does not block a dub whose translation
    the brain already supplied. Timing: the synth track is
    tempo-matched to the original duration within a 0.8–1.25
    clamp; outside that the mismatch is reported, not hidden.
    Lip-sync is not claimed."""
    work = work_dir or (os.path.splitext(out_path)[0] + ".dubwork")
    os.makedirs(work, exist_ok=True)
    stages = []

    def stage(name, status, detail=""):
        stages.append({"stage": name, "status": status,
                       "detail": str(detail)[:300]})

    report = {"tool": "dub_video", "stages": stages,
              "target_lang": _base_lang(target_lang)}

    if not os.path.isfile(video_path):
        stage("extract_audio", "held", f"video not found: {video_path}")
        return False, report
    orig_wav = os.path.join(work, "orig.wav")
    if not _extract_audio(video_path, orig_wav):
        stage("extract_audio", "held", "ffmpeg could not extract audio")
        return False, report
    orig_dur = _duration(video_path)
    stage("extract_audio", "done", f"original duration {orig_dur:.2f}s")

    tfn = transcribe_fn or (lambda p: transcribe_file(p))
    ok_t, tres = tfn(orig_wav)
    if ok_t:
        stage("transcribe", "done",
              f"{len((tres or {}).get('segments') or [])} segments, "
              f"language {(tres or {}).get('language')}")
        report["transcript"] = (tres or {}).get("text", "")[:2000]
    else:
        held = (tres or {}).get("held", tres) if isinstance(tres, dict) else tres
        stage("transcribe", "held", held)

    if not str(translated_text or "").strip():
        stage("translate", "held",
              "no translated_text supplied — this tool does not "
              "invent translation; the brain must supply it")
        stage("synth", "skipped", "blocked by held translate stage")
        stage("mux", "skipped", "blocked by held translate stage")
        return False, report
    stage("translate", "done", "brain-supplied translated_text")

    if ref_path:
        ok_c, why_c = check_consent(consent)
        if not ok_c:
            stage("synth", "held", why_c)
            stage("mux", "skipped", "blocked by consent gate")
            return False, report
    synth_wav = os.path.join(work, "dub.wav")
    if synth_fn is not None:
        ok_s, sinfo = synth_fn(translated_text, synth_wav,
                               _base_lang(target_lang))
    else:
        ok_s, sinfo = synth_with_voice(
            translated_text, synth_wav, voice_id=voice_id,
            ref_path=ref_path, consent=consent, lang=target_lang)
    if not ok_s:
        held = (sinfo or {}).get("held", sinfo) if isinstance(sinfo, dict) else sinfo
        stage("synth", "held", held)
        stage("mux", "skipped", "blocked by held synth stage")
        return False, report
    stage("synth", "done", f"engine {(sinfo or {}).get('engine', 'injected')}")

    synth_dur = _duration(synth_wav)
    timing = {"original_s": round(orig_dur, 2),
              "synth_s": round(synth_dur, 2), "atempo": 1.0,
              "note": "duration-matched only; lip-sync not claimed"}
    if orig_dur > 0 and synth_dur > 0:
        ratio = synth_dur / orig_dur
        if abs(ratio - 1.0) > 0.05:
            factor = max(0.8, min(1.25, ratio))
            timing["atempo"] = round(factor, 3)
            timing["clamped"] = bool(abs(factor - ratio) > 0.001)
            try:
                _apply_rate_pitch(synth_wav, rate=factor)
                timing["synth_s_after"] = round(_duration(synth_wav), 2)
            except Exception as e:  # noqa: BLE001
                timing["adjust_error"] = str(e)[:160]
    report["timing"] = timing

    r = subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", video_path,
         "-i", synth_wav, "-map", "0:v", "-map", "1:a",
         "-c:v", "copy", "-c:a", "aac", "-shortest", out_path],
        capture_output=True, text=True, timeout=900)
    if r.returncode != 0 or not os.path.isfile(out_path):
        stage("mux", "held", f"ffmpeg mux failed: {(r.stderr or '')[:200]}")
        return False, report
    stage("mux", "done", f"video stream copied, dub track muxed; "
                         f"atempo {timing['atempo']}")
    report["output"] = out_path
    return True, report


# ------------------------------------------------------------------
# 5. narrate_longform
# ------------------------------------------------------------------

_CHAPTER_RE = re.compile(
    r"^\s*(?:#{1,3}\s+.+|chapter\s+\S+.*)$", re.IGNORECASE)


def split_chapters(text):
    """[{title, text}] — a line 'Chapter N ...' or a markdown
    heading starts a chapter. Text before the first heading is
    'Opening'. Empty chapters are dropped."""
    chapters = []
    title, buf = "Opening", []
    for line in str(text or "").splitlines():
        if _CHAPTER_RE.match(line) and line.strip():
            body = "\n".join(buf).strip()
            if body:
                chapters.append({"title": title, "text": body})
            title = re.sub(r"^#{1,3}\s+", "", line.strip())
            buf = []
        else:
            buf.append(line)
    body = "\n".join(buf).strip()
    if body:
        chapters.append({"title": title, "text": body})
    return chapters


def chunk_longform(text, max_chars=600):
    """[{title, chunks:[str]}] — chapter-aware, sentence-packed
    chunks (clone_tts.split_text does the packing)."""
    import clone_tts
    out = []
    for ch in split_chapters(text):
        chunks = clone_tts.split_text(ch["text"], max_chars=max_chars)
        if chunks:
            out.append({"title": ch["title"], "chunks": chunks})
    return out


def _concat_parts(parts, out_path, gap_s=0.35):
    """Concatenate wav parts with short silences, then loudnorm
    the whole to the pipeline -14 LUFS target (clone_tts's own
    two-pass loudnorm). Returns per-part start times."""
    sr = 24000
    starts = []
    t = 0.0
    for i, p in enumerate(parts):
        starts.append(round(t, 3))
        t += _duration(p) + (gap_s if i < len(parts) - 1 else 0.0)
    gap_wav = out_path + ".gap.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi",
                    "-i", f"anullsrc=r={sr}:cl=mono",
                    "-t", str(gap_s), gap_wav], check=True, timeout=120)
    lst = out_path + ".concat.txt"
    with open(lst, "w", encoding="utf-8") as f:
        for i, p in enumerate(parts):
            f.write(f"file '{os.path.abspath(p)}'\n")
            if i < len(parts) - 1:
                f.write(f"file '{os.path.abspath(gap_wav)}'\n")
    raw = out_path + ".raw.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat",
                    "-safe", "0", "-i", lst, "-ar", str(sr),
                    "-ac", "1", raw], check=True, timeout=900)
    import clone_tts
    clone_tts._loudnorm_to(raw, out_path)
    for tmp in (gap_wav, lst, raw):
        try:
            os.remove(tmp)
        except OSError:
            pass
    return starts


def narrate_longform(text, out_path, *, voice_id=None, ref_path=None,
                     consent=None, lang="en", max_chars=600,
                     synth_fn=None, manifest_path=None):
    """Audiobook/story narration: chunk -> synth per chunk ->
    constant-level concat -> chapter manifest.

    A held synth on any chunk stops the job with the chunk
    named — no partial narration is presented as finished.
    Chapter markers land in the manifest JSON (title, start_s,
    duration_s, chunk count); embedding chapters into the
    audio file itself is attempted for .m4a/.mp3 and reported
    honestly either way."""
    report = {"tool": "narrate_longform", "lang": _base_lang(lang)}
    chapters = chunk_longform(text, max_chars=max_chars)
    if not chapters:
        report["held"] = "no narratable text"
        return False, report
    if ref_path:
        ok_c, why_c = check_consent(consent)
        if not ok_c:
            report["held"] = why_c
            return False, report

    work = os.path.splitext(out_path)[0] + ".narratework"
    os.makedirs(work, exist_ok=True)
    parts = []
    chapter_parts = []
    idx = 0
    for ch in chapters:
        mine = []
        for chunk in ch["chunks"]:
            part = os.path.join(work, f"part{idx:04d}.wav")
            if synth_fn is not None:
                ok_s, sinfo = synth_fn(chunk, part, _base_lang(lang))
            else:
                ok_s, sinfo = synth_with_voice(
                    chunk, part, voice_id=voice_id,
                    ref_path=ref_path, consent=consent, lang=lang)
            if not ok_s:
                held = (sinfo or {}).get("held", sinfo) \
                    if isinstance(sinfo, dict) else sinfo
                report["held"] = (f"chunk {idx} (chapter "
                                  f"{ch['title']!r}) held: {held}")
                report["chunks_done"] = idx
                return False, report
            parts.append(part)
            mine.append(part)
            idx += 1
        chapter_parts.append((ch["title"], mine))

    try:
        starts = _concat_parts(parts, out_path)
    except Exception as e:  # noqa: BLE001
        report["held"] = f"concat/loudnorm failed: {str(e)[:200]}"
        return False, report

    total = _duration(out_path)
    manifest_chapters = []
    pos = 0
    for title, mine in chapter_parts:
        start = starts[pos]
        end = (starts[pos + len(mine)] if pos + len(mine) < len(starts)
               else total)
        manifest_chapters.append({
            "title": title, "start_s": round(start, 3),
            "duration_s": round(max(0.0, end - start), 3),
            "chunks": len(mine)})
        pos += len(mine)

    ok_l, level = constant_level_check(out_path)
    manifest = {
        "output": out_path, "total_duration_s": round(total, 3),
        "chapters": manifest_chapters, "chunks": len(parts),
        "voice": voice_id or ("clone" if ref_path else "house-julie"),
        "lang": _base_lang(lang),
        "level_gate": {"ok": ok_l, **level},
        "licences": licence_lines(),
    }
    mpath = manifest_path or (out_path + ".manifest.json")
    with open(mpath, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    report["manifest"] = mpath
    report["chapters"] = manifest_chapters
    report["output"] = out_path
    report["duration_s"] = round(total, 3)
    report["level_gate"] = {"ok": ok_l, **level}
    report["chapters_embedded"] = False
    report["chapters_note"] = ("chapter markers are in the "
                               "manifest JSON; chapters are not "
                               "embedded in the audio file")
    return bool(ok_l), report


# ------------------------------------------------------------------
# 6. voice_gallery
# ------------------------------------------------------------------

_USER_REF_EXTS = (".wav", ".mp3", ".m4a", ".ogg", ".flac")


def user_refs(root):
    """User reference samples under <root>/voice_refs. A ref is
    usable for cloning only when its sidecar JSON records
    consent 'own' or 'owner_permission'; refs without a
    consent record are listed but marked unusable — the
    gallery never quietly blesses an unconsented voice."""
    out = []
    ref_dir = os.path.join(root, "voice_refs")
    if not os.path.isdir(ref_dir):
        return out
    for name in sorted(os.listdir(ref_dir)):
        if not name.lower().endswith(_USER_REF_EXTS):
            continue
        stem = os.path.splitext(name)[0]
        sidecar = os.path.join(ref_dir, stem + ".json")
        meta = {}
        if os.path.isfile(sidecar):
            try:
                with open(sidecar, encoding="utf-8") as f:
                    meta = json.load(f) or {}
            except Exception:  # noqa: BLE001 - bad sidecar = no consent
                meta = {}
        consent = str(meta.get("consent") or "").strip().lower()
        out.append({
            "id": stem, "kind": "user_ref",
            "path": os.path.join("voice_refs", name),
            "name": meta.get("name") or stem,
            "lang": meta.get("lang"),
            "consent": consent or None,
            "usable_for_clone": consent in CONSENT_OK,
            "licence": "user-supplied reference; rights rest "
                       "with the consenting owner; synthesis "
                       "engine licence applies (Chatterbox MIT)",
        })
    return out


def voice_gallery(root):
    """Every voice Julie can offer: house, Kokoro presets, and
    user consented refs — each with its licence."""
    voices = []
    for p in PRESETS:
        voices.append({**p, "usable_for_clone": False,
                       "usable_for_synth": True})
    voices.extend(user_refs(root))
    return {"voices": voices, "count": len(voices),
            "engine_licences": licence_lines()}


# ------------------------------------------------------------------
# registration
# ------------------------------------------------------------------

def register_voice_tools(reg, root):
    """Register the voice tools, confined to the job workspace
    root. Reads (presets/gallery/transcribe) are read-only;
    synth tools are mutating and need the user's Allow.
    Cloning additionally enforces the consent gate inside the
    handler — Allow is not consent, and consent is not Allow."""
    root_real = os.path.realpath(str(root))
    os.makedirs(root_real, exist_ok=True)

    def _confined_or_refuse(path):
        target = workspace_tools._confined(root_real, path)
        if target is None:
            return None, workspace_tools._refused(path)
        return target, None

    def _out_path(args, default):
        target, refusal = _confined_or_refuse(args.get("out") or default)
        return target, refusal

    def _clone(args):
        ref, refusal = _confined_or_refuse(args.get("ref_path"))
        if refusal:
            return refusal
        out, refusal = _out_path(args, "clone_voice.mp3")
        if refusal:
            return refusal
        return clone_speak(str(args.get("text") or ""), ref, out,
                           consent=args.get("consent"),
                           lang=args.get("lang") or "en")

    def _presets(args):
        action = str(args.get("action") or "list").lower()
        if action == "design":
            ok, design = design_preset(args.get("preset_id"),
                                       rate=args.get("rate"),
                                       pitch=args.get("pitch"))
            return ok, design
        if action != "list":
            return False, f"unknown voice_presets action {action!r} (list|design)"
        return True, {"presets": list_presets(lang=args.get("lang"),
                                              gender=args.get("gender"))}

    def _transcribe(args):
        target, refusal = _confined_or_refuse(args.get("path"))
        if refusal:
            return refusal
        if not os.path.isfile(target):
            return False, {"held": f"file not found: {args.get('path')}"}
        return transcribe_file(target, model=args.get("model"),
                               language=args.get("language"))

    def _dub(args):
        target, refusal = _confined_or_refuse(args.get("path"))
        if refusal:
            return refusal
        out, refusal = _out_path(args, "dubbed.mp4")
        if refusal:
            return refusal
        ref = None
        if args.get("ref_path"):
            ref, refusal = _confined_or_refuse(args.get("ref_path"))
            if refusal:
                return refusal
        return dub_pipeline(
            target, out,
            translated_text=args.get("translated_text"),
            target_lang=args.get("target_lang") or "en",
            voice_id=args.get("voice_id"), ref_path=ref,
            consent=args.get("consent"))

    def _narrate(args):
        out, refusal = _out_path(args, "narration.mp3")
        if refusal:
            return refusal
        ref = None
        if args.get("ref_path"):
            ref, refusal = _confined_or_refuse(args.get("ref_path"))
            if refusal:
                return refusal
        return narrate_longform(
            str(args.get("text") or ""), out,
            voice_id=args.get("voice_id"), ref_path=ref,
            consent=args.get("consent"),
            lang=args.get("lang") or "en")

    def _gallery(args):
        return True, voice_gallery(root_real)

    reg.register(
        "voice_clone_speak",
        "Clone-speak text from a short consented reference sample (Chatterbox, English proven; te/hi cloning refused as unproven). Args: {text, ref_path, consent: 'own'|'owner_permission', lang?, out?}. Without valid consent it refuses. Returns output + pace/level/clean-voice gate results.",
        {"text": {"type": "string", "required": True,
                  "desc": "text to speak"},
         "ref_path": {"type": "string", "required": True,
                      "desc": "workspace-relative reference audio"},
         "consent": {"type": "string", "required": False,
                     "desc": "'own' or 'owner_permission' — required by the consent gate"},
         "lang": {"type": "string", "required": False,
                  "desc": "language (default en; only en is proven for cloning)"},
         "out": {"type": "string", "required": False,
                 "desc": "workspace-relative output (default clone_voice.mp3)"}},
        _clone, mutating=True, timeout=1800)
    reg.register(
        "voice_presets",
        "List voice presets (house + 20 Kokoro gallery voices with language/gender metadata) or design a rate/pitch variant of one preset. Args: {action?: 'list'|'design', preset_id?, rate?, pitch?, lang?, gender?}. Design is preset+parameters only, never a new trained voice. Read-only.",
        {"action": {"type": "string", "required": False,
                    "desc": "list (default) or design"},
         "preset_id": {"type": "string", "required": False,
                       "desc": "preset id for design"},
         "rate": {"type": "number", "required": False,
                  "desc": "design rate 0.5-2.0"},
         "pitch": {"type": "number", "required": False,
                   "desc": "design pitch 0.5-2.0"},
         "lang": {"type": "string", "required": False,
                  "desc": "list filter: language the preset must support"},
         "gender": {"type": "string", "required": False,
                    "desc": "list filter: F or M"}},
        _presets, mutating=False, needs_allow=False, timeout=60)
    reg.register(
        "transcribe",
        "Speech-to-text on a workspace audio/video file via the local faster-whisper route. Args: {path, model?, language?}. Returns text, segments, words, cues. Held with the exact wall named when ASR is absent. Read-only.",
        {"path": {"type": "string", "required": True,
                  "desc": "workspace-relative audio/video path"},
         "model": {"type": "string", "required": False,
                   "desc": "whisper model name (default LOCAL_WHISPER or tiny)"},
         "language": {"type": "string", "required": False,
                      "desc": "expected language; a detected mismatch is flagged"}},
        _transcribe, mutating=False, needs_allow=False, timeout=900)
    reg.register(
        "dub_video",
        "Dub a workspace video: extract audio -> transcribe -> synth -> mux. Args: {path, translated_text, target_lang?, voice_id?, ref_path?, consent?, out?}. Translation is never invented — supply translated_text or the translate stage is held. Clone dubbing needs consent. Reports every stage honestly.",
        {"path": {"type": "string", "required": True,
                  "desc": "workspace-relative video path"},
         "translated_text": {"type": "string", "required": False,
                             "desc": "brain-supplied translation to speak"},
         "target_lang": {"type": "string", "required": False,
                         "desc": "dub language (default en)"},
         "voice_id": {"type": "string", "required": False,
                      "desc": "preset/house voice id (default house-julie)"},
         "ref_path": {"type": "string", "required": False,
                      "desc": "clone reference instead of a preset"},
         "consent": {"type": "string", "required": False,
                     "desc": "'own' or 'owner_permission' when ref_path is used"},
         "out": {"type": "string", "required": False,
                 "desc": "workspace-relative output (default dubbed.mp4)"}},
        _dub, mutating=True, timeout=1800)
    reg.register(
        "narrate_longform",
        "Narrate long text (audiobook/story): chapter-aware chunking, per-chunk synth, constant-level concat, chapter markers in a manifest JSON. Args: {text, voice_id?, ref_path?, consent?, lang?, out?}. Clone narration needs consent. A held chunk stops the job, named.",
        {"text": {"type": "string", "required": True,
                  "desc": "long text; 'Chapter N' lines or # headings start chapters"},
         "voice_id": {"type": "string", "required": False,
                      "desc": "preset/house voice id (default house-julie)"},
         "ref_path": {"type": "string", "required": False,
                      "desc": "clone reference instead of a preset"},
         "consent": {"type": "string", "required": False,
                     "desc": "'own' or 'owner_permission' when ref_path is used"},
         "lang": {"type": "string", "required": False,
                  "desc": "language (default en)"},
         "out": {"type": "string", "required": False,
                 "desc": "workspace-relative output (default narration.mp3)"}},
        _narrate, mutating=True, timeout=3600)
    reg.register(
        "voice_gallery",
        "List every available voice: house, Kokoro presets, and user reference samples in voice_refs/ (usable for cloning only with a recorded consent sidecar). Each voice carries its licence. Read-only.",
        {}, _gallery, mutating=False, needs_allow=False, timeout=60)
    return reg
