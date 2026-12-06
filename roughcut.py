"""Julie agent engine: ROUGH-CUT EDITOR (2026-12-06).

Free, local, subscription-free equivalent of the AutoEdit Creator
Mode rough cut (Ajju order 2026-12-06, reel DgT1_O6NCW-). No paid
model calls, no network: deterministic rules over a local
faster-whisper word transcript.

Pipeline:
  words (video_tools.word_transcript)
    -> utterances (split on long gaps / sentence ends)
    -> decisions: cut long pauses, filler-only fragments, bad
       restarts (incomplete prefix takes), repeated takes (keep the
       stronger take by deterministic score)
    -> keep/cut ranges with reasons (editable EDL/JSON)
    -> rendered rough-cut MP4 (ffmpeg trim/concat) + SRT captions
       remapped onto the output timeline.

The original file is never overwritten. When faster-whisper or
ffmpeg is absent the tool returns FAILED naming the missing piece —
never a fabricated transcript or a fake render.

This is a rough cut, not taste: it cleans dialogue, it does not
make Hark-style editing decisions. The EDL is meant to be reviewed
before delivery.
"""

import json
import os
import re
import subprocess

import workspace_tools

# Safe filler tokens (English). Telugu/Hindi filler sets are NOT
# proven yet — see ROUGHCUT_REALITY.md. "like"/"so" are excluded on
# purpose: they carry meaning too often to cut safely.
FILLERS = {"um", "uh", "uhh", "umm", "er", "erm", "ah", "hmm",
           "mm", "mhm", "uhm"}

_TERMINAL = (".", "!", "?", "…")


def _norm(word):
    return re.sub(r"[^a-z0-9']", "", str(word or "").lower())


def _tokens(words):
    return [t for t in (_norm(w.get("word")) for w in words) if t]


def split_utterances(words, gap_s=0.6):
    """Group timed words into utterances.

    A new utterance starts after a gap >= gap_s or after a word
    ending in terminal punctuation. Returns [{start, end, words,
    text, complete}] where complete means the last word carries
    terminal punctuation.
    """
    ws = [w for w in (words or []) if str(w.get("word", "")).strip()]
    out, cur = [], []
    for w in ws:
        if cur:
            gap = float(w["start"]) - float(cur[-1]["end"])
            prev = str(cur[-1]["word"]).strip()
            if gap >= gap_s or prev.endswith(_TERMINAL):
                out.append(cur)
                cur = []
        cur.append(w)
    if cur:
        out.append(cur)
    utts = []
    for group in out:
        text = " ".join(str(w["word"]).strip() for w in group)
        utts.append({
            "start": round(float(group[0]["start"]), 2),
            "end": round(float(group[-1]["end"]), 2),
            "words": group,
            "text": text,
            "complete": text.rstrip().endswith(_TERMINAL),
        })
    return utts


def take_score(utt):
    """Deterministic strength of one take. Higher = keep.

    Rewards: completeness (terminal punctuation), more content
    words. Penalises: filler ratio. Ties break toward the later
    take at the call site (a restart usually improves on the try
    before it).
    """
    toks = _tokens(utt["words"])
    if not toks:
        return -10.0
    fillers = sum(1 for t in toks if t in FILLERS)
    score = 0.0
    if utt["complete"]:
        score += 3.0
    score += min(len(toks), 20) * 0.1
    score -= (fillers / len(toks)) * 4.0
    return round(score, 3)


def _is_prefix(short, long):
    return 0 < len(short) < len(long) and long[:len(short)] == short


def _overlap(a, b):
    sa, sb = set(a), set(b)
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / min(len(sa), len(sb))


def plan_rough_cut(words, duration, max_pause_s=0.9, pad_s=0.12,
                   repeat_overlap=0.6):
    """Pure planner: words + duration -> {keep, cut, decisions}.

    keep/cut are [{start, end, reason, text}] ranges covering the
    speech; pauses longer than max_pause_s are cut down to pad_s on
    each side. Every cut carries a reviewable reason.
    """
    dur = float(duration or 0)
    utts = split_utterances(words)
    decisions = []
    verdict = {}  # utterance index -> (keep_bool, reason)

    toks = [_tokens(u["words"]) for u in utts]

    # filler-only fragments
    for i, tk in enumerate(toks):
        if tk and all(t in FILLERS for t in tk):
            verdict[i] = (False, "filler_only")

    # bad restarts: incomplete utterance that is a token prefix of
    # the next kept utterance
    for i in range(len(utts) - 1):
        if i in verdict or utts[i]["complete"]:
            continue
        if _is_prefix(toks[i], toks[i + 1]) and len(toks[i]) >= 2:
            verdict[i] = (False, "bad_restart")

    # repeated takes: chains of consecutive utterances with high
    # token overlap; keep the strongest (later wins ties)
    i = 0
    while i < len(utts):
        if i in verdict:
            i += 1
            continue
        chain = [i]
        j = i + 1
        while (j < len(utts) and j not in verdict
               and _overlap(toks[chain[-1]], toks[j]) >= repeat_overlap):
            chain.append(j)
            j += 1
        if len(chain) > 1:
            # Short complete lines repeated back-to-back are usually
            # deliberate emphasis ("Never again. Never again."),
            # not a retake. Keep them; the brain reviews the flag.
            emphasis = all(utts[k]["complete"] and len(toks[k]) <= 4
                           for k in chain)
            if emphasis:
                decisions.append({
                    "type": "emphasis_repeat",
                    "kept": list(chain), "cut": [],
                    "scores": {str(k): take_score(utts[k])
                               for k in chain},
                })
            else:
                best = max(chain, key=lambda k: (take_score(utts[k]), k))
                for k in chain:
                    if k != best:
                        verdict[k] = (False, "repeated_take")
                decisions.append({
                    "type": "repeated_take",
                    "kept": best,
                    "cut": [k for k in chain if k != best],
                    "scores": {str(k): take_score(utts[k])
                               for k in chain},
                })
        i = j if len(chain) > 1 else i + 1

    keep, cut = [], []
    cursor = 0.0
    for i, u in enumerate(utts):
        keep_it, reason = verdict.get(i, (True, "speech"))
        start = max(0.0, u["start"] - pad_s)
        end = min(dur, u["end"] + pad_s) if dur else u["end"] + pad_s
        if start > cursor:
            gap = start - cursor
            if gap > max_pause_s:
                cut.append({"start": round(cursor, 2),
                            "end": round(start, 2),
                            "reason": "long_pause", "text": ""})
            else:
                keep.append({"start": round(cursor, 2),
                             "end": round(start, 2),
                             "reason": "pause", "text": ""})
        entry = {"start": round(start, 2), "end": round(end, 2),
                 "reason": reason, "text": u["text"]}
        (keep if keep_it else cut).append(entry)
        decisions.append({"type": "utterance", "index": i,
                          "keep": keep_it, "reason": reason,
                          "text": u["text"],
                          "score": take_score(u)})
        cursor = max(cursor, end)
    if dur and dur > cursor:
        tail = {"start": round(cursor, 2), "end": round(dur, 2),
                "reason": "long_pause" if dur - cursor > max_pause_s
                else "pause", "text": ""}
        (cut if tail["reason"] == "long_pause" else keep).append(tail)

    # merge adjacent keep ranges
    merged = []
    for r in sorted(keep, key=lambda x: x["start"]):
        if merged and r["start"] <= merged[-1]["end"] + 0.01:
            merged[-1]["end"] = max(merged[-1]["end"], r["end"])
            if r["text"]:
                merged[-1]["text"] = (merged[-1]["text"] + " "
                                      + r["text"]).strip()
        else:
            merged.append(dict(r))
    return {"keep": merged,
            "cut": sorted(cut, key=lambda x: x["start"]),
            "decisions": decisions,
            "utterances": [{"start": u["start"], "end": u["end"],
                            "text": u["text"],
                            "complete": u["complete"]} for u in utts]}


def kept_words(words, keep):
    """Words whose midpoint falls inside a keep range."""
    out = []
    for w in words or []:
        mid = (float(w["start"]) + float(w["end"])) / 2
        if any(r["start"] <= mid <= r["end"] for r in keep):
            out.append(w)
    return out


def srt_from_kept(words, keep, max_chars=42, max_gap=0.8):
    """SRT captions for kept words, remapped to output time."""
    offsets = []
    acc = 0.0
    for r in keep:
        offsets.append((r["start"], r["end"], acc))
        acc += r["end"] - r["start"]

    def remap(t):
        for s, e, off in offsets:
            if s <= t <= e:
                return off + (t - s)
        return None

    remapped = []
    for w in kept_words(words, keep):
        s, e = remap(float(w["start"])), remap(float(w["end"]))
        if s is not None and e is not None:
            remapped.append({"word": w["word"], "start": s, "end": e})

    cues, cur = [], None
    for w in remapped:
        word = str(w["word"]).strip()
        if not word:
            continue
        if cur is None:
            cur = {"start": w["start"], "end": w["end"], "text": word}
            continue
        if (w["start"] - cur["end"] > max_gap
                or len(cur["text"]) + 1 + len(word) > max_chars):
            cues.append(cur)
            cur = {"start": w["start"], "end": w["end"], "text": word}
        else:
            cur["text"] += " " + word
            cur["end"] = w["end"]
    if cur:
        cues.append(cur)

    def ts(t):
        ms = int(round(t * 1000))
        h, ms = divmod(ms, 3600000)
        m, ms = divmod(ms, 60000)
        s, ms = divmod(ms, 1000)
        return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

    blocks = [f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{c['text']}\n"
              for i, c in enumerate(cues, 1)]
    return "\n".join(blocks)


# --- brain hands: take graph, decision review, QC ------------------

def take_graph(words):
    """Sentence/take graph for the brain to reason over.

    Returns {utterances: [{index, start, end, text, complete,
    score, filler_ratio}], edges: [{from, to, kind, value}]}.
    Edge kinds: prefix_of (from is an incomplete prefix of to —
    a restart), similar (token overlap >= 0.6 — candidate retakes).
    The graph proposes; the brain decides and records reasons.
    """
    utts = split_utterances(words)
    toks = [_tokens(u["words"]) for u in utts]
    nodes = []
    for i, u in enumerate(utts):
        tk = toks[i]
        fillers = sum(1 for t in tk if t in FILLERS)
        nodes.append({
            "index": i, "start": u["start"], "end": u["end"],
            "text": u["text"], "complete": u["complete"],
            "score": take_score(u),
            "filler_ratio": round(fillers / len(tk), 2) if tk else 0.0,
            "filler_only": bool(tk) and fillers == len(tk),
        })
    edges = []
    for i in range(len(utts)):
        for j in range(i + 1, len(utts)):
            if _is_prefix(toks[i], toks[j]) and not utts[i]["complete"]:
                edges.append({"from": i, "to": j, "kind": "prefix_of",
                              "value": len(toks[i])})
            ov = _overlap(toks[i], toks[j])
            if ov >= 0.6:
                edges.append({"from": i, "to": j, "kind": "similar",
                              "value": round(ov, 2)})
    return {"utterances": nodes, "edges": edges}


def review_plan(plan):
    """Brain review gate over a rough-cut plan.

    Returns a list of issues; empty means the plan is deliverable
    as a rough cut. Catches: cuts without reasons, kept
    filler-only fragments, empty keep set, overlapping ranges.
    """
    issues = []
    if not plan.get("keep"):
        issues.append("keep set is empty")
    for c in plan.get("cut", []):
        if not c.get("reason"):
            issues.append(f"cut {c.get('start')}-{c.get('end')} "
                          "has no reason")
    for r in plan.get("keep", []):
        toks = _tokens([{"word": w} for w in r.get("text", "").split()])
        if toks and all(t in FILLERS for t in toks):
            issues.append(f"kept range {r['start']}-{r['end']} is "
                          "filler-only")
    ranges = sorted(plan.get("keep", []), key=lambda x: x["start"])
    for a, b in zip(ranges, ranges[1:]):
        if b["start"] < a["end"] - 0.01:
            issues.append("keep ranges overlap")
    return issues


def _longest_silence(path):
    p = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", path, "-af",
         "silencedetect=noise=-35dB:d=0.5", "-f", "null", "-"],
        capture_output=True, text=True)
    starts = [float(x) for x in
              re.findall(r"silence_start: ([\d.]+)", p.stderr)]
    ends = [float(x) for x in
            re.findall(r"silence_end: ([\d.]+)", p.stderr)]
    spans = [e - s for s, e in zip(starts, ends)]
    return round(max(spans), 2) if spans else 0.0


def roughcut_qc(out_path, edl, model_name=None):
    """QC a rendered rough cut against its EDL.

    Checks: output shorter than input, streams present, longest
    remaining silence within tolerance, and (when whisper is
    available) the output transcript still contains the kept
    lines' content words. Returns {ok, checks:[{name, ok, detail}]}.
    """
    checks = []
    dur_out, has_v, has_a = _probe(out_path)
    dur_in = float(edl.get("duration_in") or 0)
    checks.append({"name": "streams_present",
                   "ok": bool(has_a or has_v),
                   "detail": f"video={has_v} audio={has_a}"})
    checks.append({"name": "shorter_than_input",
                   "ok": 0 < dur_out < dur_in,
                   "detail": f"{dur_out:.2f}s vs {dur_in:.2f}s"})
    silence = _longest_silence(out_path)
    checks.append({"name": "no_long_silence", "ok": silence <= 1.6,
                   "detail": f"longest silence {silence}s"})
    import video_tools
    ok, tr = video_tools.word_transcript(out_path, model_name)
    if ok:
        heard = set(_tokens(tr["words"]))
        want = set()
        for r in edl.get("keep", []):
            want |= {t for t in _tokens(
                [{"word": w} for w in r.get("text", "").split()])
                if t not in FILLERS}
        recall = (len(want & heard) / len(want)) if want else 1.0
        checks.append({"name": "kept_words_heard",
                       "ok": recall >= 0.7,
                       "detail": f"recall {recall:.2f} of kept "
                                 "content words"})
    else:
        checks.append({"name": "kept_words_heard", "ok": False,
                       "detail": f"transcript unavailable: {tr}"})
    return {"ok": all(c["ok"] for c in checks), "checks": checks}


# --- media ---------------------------------------------------------

def _probe(path):
    p = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration:stream=codec_type", "-of", "json", path],
        capture_output=True, text=True)
    try:
        data = json.loads(p.stdout)
    except (ValueError, AttributeError):
        return 0.0, False, False
    dur = float(data.get("format", {}).get("duration") or 0)
    kinds = [s.get("codec_type") for s in data.get("streams", [])]
    return dur, "video" in kinds, "audio" in kinds


def render_rough_cut(src, keep, out_path):
    """ffmpeg trim/concat render. Returns (ok, message)."""
    if not keep:
        return False, "render_rough_cut: nothing to keep"
    _dur, has_video, has_audio = _probe(src)
    if not has_audio and not has_video:
        return False, f"render_rough_cut: no streams in {src!r}"
    parts, labels = [], []
    for i, r in enumerate(keep):
        s, e = r["start"], r["end"]
        if has_video:
            parts.append(f"[0:v]trim=start={s}:end={e},"
                         f"setpts=PTS-STARTPTS[v{i}]")
        if has_audio:
            parts.append(f"[0:a]atrim=start={s}:end={e},"
                         f"asetpts=PTS-STARTPTS[a{i}]")
        labels.append((f"[v{i}]" if has_video else "")
                      + (f"[a{i}]" if has_audio else ""))
    n = len(keep)
    if has_video and has_audio:
        parts.append("".join(labels) + f"concat=n={n}:v=1:a=1[v][a]")
        maps = ["-map", "[v]", "-map", "[a]"]
    elif has_video:
        parts.append("".join(labels) + f"concat=n={n}:v=1:a=0[v]")
        maps = ["-map", "[v]"]
    else:
        parts.append("".join(labels) + f"concat=n={n}:v=0:a=1[a]")
        maps = ["-map", "[a]"]
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", src,
           "-filter_complex", ";".join(parts), *maps,
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
           "-c:a", "aac", "-b:a", "160k", out_path]
    if not has_video:
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", src,
               "-filter_complex", ";".join(parts), *maps,
               "-c:a", "aac", "-b:a", "160k", out_path]
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0 or not os.path.exists(out_path):
        return False, f"render_rough_cut failed: {p.stderr.strip()[:300]}"
    return True, "ok"


def rough_cut(path, out_dir, model_name=None, max_pause_s=0.9,
              render=True):
    """Full pipeline. Returns (ok, result_dict_or_message)."""
    import video_tools
    ok, transcript = video_tools.word_transcript(path, model_name)
    if not ok:
        return False, transcript
    duration, _v, _a = _probe(path)
    if duration <= 0:
        return False, f"video_rough_cut: cannot read duration of {path!r}"
    words = transcript["words"]
    if not words:
        return False, "video_rough_cut: no speech found in file"
    plan = plan_rough_cut(words, duration, max_pause_s=max_pause_s)
    if not plan["keep"]:
        return False, "video_rough_cut: plan keeps nothing; refusing"
    os.makedirs(out_dir, exist_ok=True)
    base = os.path.splitext(os.path.basename(path))[0]
    edl_path = os.path.join(out_dir, base + ".roughcut.edl.json")
    srt_path = os.path.join(out_dir, base + ".roughcut.srt")
    mp4_path = os.path.join(out_dir, base + ".roughcut.mp4")
    edl = {"input": os.path.basename(path),
           "duration_in": round(duration, 2),
           "duration_out": round(sum(r["end"] - r["start"]
                                     for r in plan["keep"]), 2),
           "language": transcript.get("language"),
           "model": transcript.get("model"),
           "keep": plan["keep"], "cut": plan["cut"],
           "decisions": plan["decisions"],
           "note": "deterministic rough cut; review EDL before "
                   "delivery; not a taste edit"}
    with open(edl_path, "w") as f:
        json.dump(edl, f, indent=2)
    with open(srt_path, "w") as f:
        f.write(srt_from_kept(words, plan["keep"]))
    rendered = None
    if render:
        ok, msg = render_rough_cut(path, plan["keep"], mp4_path)
        if not ok:
            return False, msg
        rendered = mp4_path
    return True, {"edl": edl_path, "srt": srt_path, "mp4": rendered,
                  "duration_in": edl["duration_in"],
                  "duration_out": edl["duration_out"],
                  "keep_ranges": len(plan["keep"]),
                  "cuts": [{"reason": c["reason"],
                            "start": c["start"], "end": c["end"],
                            "text": c["text"]} for c in plan["cut"]]}


# --- registration --------------------------------------------------

def register_roughcut_tools(reg, root):
    root_real = os.path.realpath(root)

    def _rough(args):
        target = workspace_tools._confined(root_real, args.get("path"))
        if target is None:
            return (False, workspace_tools._refused(args.get("path")))
        out_dir = workspace_tools._confined(
            root_real, args.get("out_dir") or "roughcut_out")
        if out_dir is None:
            return (False, workspace_tools._refused(args.get("out_dir")))
        return rough_cut(target, out_dir, args.get("model"),
                         float(args.get("max_pause_s") or 0.9))

    def _graph(args):
        target = workspace_tools._confined(root_real, args.get("path"))
        if target is None:
            return (False, workspace_tools._refused(args.get("path")))
        import video_tools
        ok, tr = video_tools.word_transcript(target, args.get("model"))
        if not ok:
            return (False, tr)
        return (True, take_graph(tr["words"]))

    def _qc(args):
        target = workspace_tools._confined(root_real, args.get("path"))
        if target is None:
            return (False, workspace_tools._refused(args.get("path")))
        edl_target = workspace_tools._confined(
            root_real, args.get("edl_path"))
        if edl_target is None:
            return (False, workspace_tools._refused(args.get("edl_path")))
        try:
            with open(edl_target) as f:
                edl = json.load(f)
        except (OSError, ValueError) as e:
            return (False, f"roughcut_qc: cannot read EDL: {e}")
        return (True, roughcut_qc(target, edl, args.get("model")))

    reg.register(
        "dialogue_take_graph",
        "Sentence/take graph of a dialogue file for editing decisions: utterances with completeness, take score and filler ratio, plus prefix_of (restart) and similar (retake candidate) edges. Args: {path, model?}. Read-only. Reason over this graph before cutting; record a reason for every cut.",
        {"path": {"type": "string", "required": True,
                  "desc": "workspace-relative dialogue media path"},
         "model": {"type": "string", "required": False,
                   "desc": "whisper model name (default LOCAL_WHISPER or tiny)"}},
        _graph, mutating=False, needs_allow=False, timeout=900)
    reg.register(
        "roughcut_qc",
        "QC a rendered rough cut against its EDL: streams, shorter than input, longest remaining silence, kept content words still heard in the output transcript. Args: {path, edl_path, model?}. Read-only.",
        {"path": {"type": "string", "required": True,
                  "desc": "workspace-relative rough-cut MP4 path"},
         "edl_path": {"type": "string", "required": True,
                      "desc": "workspace-relative EDL JSON path"},
         "model": {"type": "string", "required": False,
                   "desc": "whisper model name (default LOCAL_WHISPER or tiny)"}},
        _qc, mutating=False, needs_allow=False, timeout=900)
    reg.register(
        "video_rough_cut",
        "Free local rough cut of a dialogue video/audio file: cuts long pauses, filler-only fragments, bad restarts and weaker repeated takes (deterministic rules over a local faster-whisper transcript; no paid calls). Args: {path, out_dir?, model?, max_pause_s?}. Writes rough-cut MP4 + editable EDL JSON (keep/cut with reasons) + SRT; original untouched. Review the EDL before delivery — a rough cut is not a taste edit.",
        {"path": {"type": "string", "required": True,
                  "desc": "workspace-relative dialogue media path"},
         "out_dir": {"type": "string", "required": False,
                     "desc": "workspace-relative output dir (default roughcut_out)"},
         "model": {"type": "string", "required": False,
                   "desc": "whisper model name (default LOCAL_WHISPER or tiny)"},
         "max_pause_s": {"type": "number", "required": False,
                         "desc": "pauses longer than this are cut (default 0.9)"}},
        _rough, mutating=True, needs_allow=False, timeout=1200)
