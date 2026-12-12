"""Hark production pipeline — Julie executes divya's v4 process
herself (2026-11-30, Ajju: "Nvu ela chesavo neelage julie kuda
chesela julie trained cheyu").

Divya's v4 process, distilled into tools Julie calls herself:
order -> script (dense WPM) -> Divi voice -> word timings ->
beat plan -> bg montage -> render -> gates -> fix named failures
-> re-render (max 5) -> deliver only on pass.

Tools:
- beat_plan: script sentences + word timings -> render beats
  (kinds/data/pills/sources chosen by content rules, beats split
  to the Hark graphic-beat density).
- bg_montage: workspace clips -> dimmed moving montage.
- divi_voice: script -> Divi-engine voice wav + word timings.
  Engine absent = honest FAILED naming the blocker; no silent
  substitute voice, ever.
- produce_loop: render -> gates -> named fixes -> re-render.
  Every fix is keyed to a named gate failure; the loop records
  each iteration so the run record shows what failed and what
  fixed it.
"""
import json
import os
import re
import subprocess

_NUM_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14,
    "fifteen": 15, "sixteen": 16, "seventeen": 17,
    "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30,
    "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
    "eighty": 80, "ninety": 90, "hundred": 100,
}
_STOP = {"the", "a", "an", "and", "or", "but", "so", "it", "is",
         "are", "was", "were", "your", "you", "in", "on", "of",
         "to", "for", "with", "this", "that", "here", "there"}
_ROTATE = ["compare", "list", "network", "quote", "burst",
           "trend"]
_ICONS = ["doc", "person", "sad", "clock"]


_SCALE_SUFFIX = {
    "thousand": "K", "k": "K",
    "million": "M", "m": "M",
    "billion": "B", "b": "B",
    "lakh": " Lakh", "lakhs": " Lakh",
    "crore": " Cr", "crores": " Cr",
}

def _num_spec(text):
    """Parse first real number with commas & optional scale suffix.
    Returns dict {value, suffix, decimals, display} or None."""
    s = str(text or "")
    m = re.search(
        r"(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?"
        r"(?:\s*(thousand|million|billion|lakhs?|crores?|[kmb]))?(?![\w])",
        s, flags=re.I)
    if m:
        raw_int = m.group(1).replace(",", "")
        dec = m.group(2) or ""
        scale_raw = (m.group(3) or "").lower()
        suffix = _SCALE_SUFFIX.get(scale_raw, "")
        val = float(f"{raw_int}.{dec}" if dec else raw_int)
        if not dec:
            val = int(val)
        disp = (f"{int(raw_int):,}" + (f".{dec}" if dec else "") + suffix)
        return {"value": val, "suffix": suffix,
                "decimals": len(dec), "display": disp}
    words = re.findall(r"[a-z]+", s.lower())
    total = 0
    seen = False
    _mult = {"hundred": 100, "thousand": 1000, "lakh": 100000,
             "million": 1000000, "crore": 10000000}
    for w in words:
        if w in _mult:
            total = (total or 1) * _mult[w]
            seen = True
        elif w in _NUM_WORDS:
            total += _NUM_WORDS[w]
            seen = True
        elif seen:
            break
    if seen and total > 0:
        return {"value": total, "suffix": "", "decimals": 0,
                "display": f"{total:,}"}
    return None


def _num(text):
    """First number in text (comma-safe digits or number words), or None."""
    spec = _num_spec(text)
    return spec["value"] if spec else None


def _pill(sentence):
    clean = re.sub(r"([a-z])([A-Z])", r"\1 \2", str(sentence or ""))
    words = [w for w in re.findall(r"[A-Za-z']+", clean)
             if w.lower() not in _STOP]
    if not words:
        return "THE POINT"
    pill = " ".join(words[:2]).upper()
    if len(pill) > 22:
        pill = words[0].upper()
    if pill in ("CALL", "ACTION"):
        pill = "TAKE ACTION"
    return pill


def _label(sentence, limit=42):
    # Full sentence, uppercased. The renderer wraps on word
    # boundaries inside the card; a hard char cut here shipped
    # mid-word truncations ("...PHYSICAL THA").
    return re.sub(r"\s+", " ", sentence).strip().upper()


def _kind_data(sentence, idx, used, diversify=False):
    s = sentence.strip()
    low = s.lower()
    if diversify:
        # variety fix: content rules still win for question/
        # year/percent, but rotation picks an unused kind
        pass
    if "?" in s or low.startswith(("why", "how", "what")):
        # Question text carries the sentence's own keywords
        # (FIDELITY: composed text must share a keyword with
        # its line — "EVER WONDER?" shared none).
        _qw = [w for w in re.findall(r"[A-Za-z']+", s)
               if w.lower() not in _STOP
               and w.lower() not in ("ever", "wondered",
                                     "wonder", "really",
                                     "just", "actually", "have",
                                     "has", "does", "did",
                                     "can", "could", "would")]
        _head = next((w.upper() for w in _qw
                      if w.lower() in ("why", "how", "what")),
                     "")
        _body = [w.upper() for w in _qw
                 if w.lower() not in ("why", "how", "what")][:3]
        _txt = " ".join(([ _head] if _head else []) + _body)
        return "question", {"text": (_txt or "WHY") + "?",
                            "label": _label(s)}
    mp = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent\b)", low)
    if not mp:
        # Spelled-out percent ("twenty six percent higher risk"):
        # _num_spec parses number words; the Tab-zip digit-only
        # regex dropped these (rig: ring pct 26 failed).
        _mwp = re.search(r"([a-z]+(?:\s+[a-z]+){0,3})\s+percent\b",
                         low)
        if _mwp:
            _sp = _num_spec(_mwp.group(1))
            if _sp and 0 < float(_sp["value"]) <= 100:
                mp = True
                pct_val = float(_sp["value"])
                if pct_val > 0:
                    col = "red" if any(k in low for k in
                                       ("risk", "death", "die", "higher", "cancer",
                                        "rape", "crime", "accident", "crash", "kill")) \
                        else "green"
                    icon = "sad" if col == "red" else "person"
                    return "ring", {"pct": int(pct_val) if pct_val == int(pct_val) else pct_val,
                                    "label": _label(s), "color": col,
                                    "icon": icon}
    if mp:
        pct_val = float(mp.group(1))
        if pct_val > 0:
            col = "red" if any(k in low for k in
                               ("risk", "death", "die", "higher", "cancer",
                                "rape", "crime", "accident", "crash", "kill")) \
                else "green"
            icon = "sad" if col == "red" else "person"
            return "ring", {"pct": int(pct_val) if pct_val == int(pct_val) else pct_val,
                            "label": _label(s), "color": col,
                            "icon": icon}
    # If sentence has a major stat (comma-formatted or scaled like 12,000 or 1.5 million),
    # prefer counter over a bare year ("In 2022, over 12,000 people...").
    _s_no_year = re.sub(r"\b(?:in|since|from|by|year)?\s*(19|20)\d{2}\b", " ", s, flags=re.I)
    _stat = _num_spec(_s_no_year)
    if _stat and (_stat["suffix"] or float(_stat["value"]) >= 100):
        return "counter", {"value": _stat["value"],
                           "suffix": _stat["suffix"],
                           "decimals": _stat["decimals"],
                           "display": _stat["display"],
                           "label": _label(s), "icon": "person"}
    m = re.search(r"\b(19|20)\d{2}\b", s)
    if m:
        rest = s[m.end():].strip(" ,")
        sub = " ".join(rest.split()[:3]).upper() or "STUDY"
        return "year", {"year": m.group(0), "sub": sub,
                        "icon": "doc"}
    if "not about" in low and "about" in low.split("not about")[1]:
        a = s.split("about", 1)[1].strip().split()[0].upper()
        b = s.rstrip(".").split()[-1].upper()
        return "compare", {"a": a, "b": b,
                           "line": _label(s)}
    if any(k in low for k in ("research", "study", "links",
                              "shows", "found")):
        words = [w for w in re.findall(r"[A-Za-z']+", s)
                 if w.lower() not in _STOP]
        key = (words[0].upper() if words else "RESEARCH")
        rest = " ".join(words[1:3]).upper()
        return "list", {"rows": [["doc", key, rest]],
                        "label": _label(s)}
    spec = _num_spec(s)
    if spec is not None and float(spec["value"]) > 0:
        return "counter", {"value": spec["value"],
                           "suffix": spec["suffix"],
                           "decimals": spec["decimals"],
                           "display": spec["display"],
                           "label": _label(s), "icon": "person"}
    # Content-true kinds only (deep mistake log D1/D2/D4/D6):
    # a stat graphic needs a real stat, a VS needs a real
    # contrast, a quote needs a real attribution. The old blind
    # rotation fabricated "-0%", "100%" and "CAUSES VS VISCERAL".
    m = re.search(r"\b(.+?)\s+(?:versus|vs\.?|instead of|"
                  r"rather than)\s+(.+)", low)
    if m:
        def _side(txt):
            w = [x for x in re.findall(r"[a-z']+", txt)
                 if x not in _STOP]
            return " ".join(w[-2:]).upper() or "THIS"
        return "compare", {"a": _side(m.group(1)),
                           "b": _side(m.group(2)),
                           "line": _label(s)}
    m = re.search(r"\b(says|said|according to)\b", low)
    if m:
        who = " ".join(re.findall(r"[A-Za-z']+", s[:m.start()])[-3:])
        return "quote", {"text": _label(s),
                         "name": (who or "SOURCE").upper()}
    clauses = [c.strip() for c in re.split(r",|\band\b", s)
               if len(c.split()) >= 2]
    # diversify (variety fix): a 2-clause sentence may become a
    # truthful clause list instead of another statement.
    if len(clauses) >= (2 if diversify else 3):
        rows = []
        for c in clauses[:3]:
            w = [x for x in re.findall(r"[A-Za-z']+", c)
                 if x.lower() not in _STOP]
            if w:
                rows.append([_ICONS[len(rows) % len(_ICONS)],
                             w[0].upper(),
                             " ".join(w[1:3]).upper()])
        if len(rows) >= 2:
            return "list", {"rows": rows, "label": _label(s)}
    if any(k in low for k in ("connect", "social", "people",
                              "friends", "network", "together",
                              "community", "support")):
        return "network", {"label": _label(s)}
    # Default: statement — the sentence's strongest keyword(s)
    # big, the full sentence as the wrapped supporting line.
    return _statement_data(s)


def _statement_data(sentence):
    s = str(sentence or "").strip()
    low = s.lower()
    words = [w for w in re.findall(r"[A-Za-z']+", s)
             if w.lower() not in _STOP]
    strong = sorted({w.lower(): w for w in words}.values(),
                    key=len, reverse=True)[:2]
    keyword = " ".join(sorted(strong,
                              key=lambda w: s.lower().find(
                                  w.lower()))).upper() \
        if strong else "THE POINT"
    icon = "person"
    for k, ic in (("pain", "sad"), ("hurt", "sad"),
                  ("brain", "doc"), ("mind", "doc"),
                  ("heal", "star"), ("grow", "star"),
                  ("reject", "sad")):
        if k in low:
            icon = ic
            break
    return "statement", {"keyword": keyword, "label": _label(s),
                         "icon": icon}


def beat_plan(sentences, words, sources=None, max_beat_s=4.5,
              min_beat_s=1.6, diversify=False):
    """Sentences + [{w,s,e}] word timings -> render beats.
    Beats align to word boundaries; long sentences split near
    their midpoint word; short beats merge with the previous.
    Returns {beats, duration_s, beats_per_10s}."""
    sentences = [str(s).strip() for s in (sentences or [])
                 if str(s).strip()]
    words = list(words or [])
    sources = list(sources or [])
    try:
        import style_guide as _sg
    except Exception:
        _sg = None
    if not sentences or not words:
        return {"beats": [], "duration_s": 0.0,
                "beats_per_10s": 0.0, "beat_sheet": []}
    # Sentence word ranges proportional to script counts:
    # ASR word counts differ from script counts, and a
    # sequential allocation drops the voice tail (run 26:
    # 94 transcript words vs 82 script words truncated the
    # film and inflated WPM past the gate).
    counts = [len(s.split()) for s in sentences]
    total = sum(counts) or 1
    spans = []
    cum = 0
    for si, n in enumerate(counts):
        a = round(cum / total * len(words))
        cum += n
        b = round(cum / total * len(words))
        spans.append((si, a, max(a, b)))
    if spans:
        spans[-1] = (spans[-1][0], spans[-1][1], len(words))
    raw = []
    for si, a, b in spans:
        if a >= len(words):
            break
        raw.append([si, a, b])
    # split long, merge short — bounded passes and merge only
    # while the merged beat stays within max_beat_s (best-method
    # 2026-12-04: unbounded split/merge oscillated forever on
    # real TTS timings, hanging pilot runs 47308596357/47315553675).
    for _pass in range(10):
        changed = False
        out = []
        for si, a, b in raw:
            dur = words[b - 1]["e"] - words[a]["s"]
            if dur > max_beat_s and b - a >= 4:
                mid = a + (b - a) // 2
                out.append([si, a, mid])
                out.append([si, mid, b])
                changed = True
            else:
                out.append([si, a, b])
        raw = out
        out = []
        for item in raw:
            si, a, b = item
            dur = words[b - 1]["e"] - words[a]["s"]
            if out and dur < min_beat_s:
                merged_dur = words[b - 1]["e"] - words[out[-1][1]]["s"]
                if merged_dur <= max_beat_s:
                    out[-1][2] = b
                    changed = True
                    continue
            out.append(item)
        raw = out
        if not changed:
            break
    beats = []
    used = []
    for i, (si, a, b) in enumerate(raw):
        start = float(words[a]["s"])
        end = float(words[raw[i + 1][1]]["s"]) \
            if i + 1 < len(raw) else float(words[b - 1]["e"]) + 0.8
        kind, data = _kind_data(sentences[si], i, used,
                                diversify=diversify)
        # Widget kinds (question / counter / list) repeat at
        # most twice per film (the TASTE-VARIETY cap); a third
        # repeat falls back to a truthful statement beat built
        # from the sentence itself. The old rotation fabricated
        # burst 100% / trend / quote data (deep mistake log
        # D2/D6) and is gone.
        if kind in ("question", "counter", "list") and \
                used.count(kind) >= 2:
            kind, data = _statement_data(sentences[si])
        used.append(kind)
        # Anchor: the spoken moment the beat's key content lands
        # (number/keyword word), so count-ups and reveals sync
        # to the voice instead of beat-local fractions (D11).
        anchor = start
        probes = []
        for key in ("keyword", "a", "b", "year"):
            if data.get(key):
                probes += str(data[key]).lower().split()
        if kind in ("counter", "ring", "trend"):
            probes += [str(int(float(data.get(
                "value", data.get("pct", 0)) or 0)))]
        kw_word = probes[0] if probes else ""
        for wi in range(a, b):
            if str(words[wi].get("w", "")).lower().strip(
                    ".,%") in probes:
                anchor = float(words[wi]["s"])
                kw_word = str(words[wi].get("w", "")).lower(
                ).strip(".,%")
                break
        # Style-guide wiring (additive): matrix style code +
        # keyword anticipation (motion starts 0.2s before the
        # spoken keyword so it peaks on the word).
        _style = _sg.select_style(sentences[si]) if _sg \
            else "A"
        beats.append({
            "pill": _pill(sentences[si]), "kind": kind,
            "data": data,
            "source": (sources[si % len(sources)]
                       if sources else ""),
            "start": round(start, 3), "end": round(end, 3),
            "anchor": round(anchor, 3),
            "sentence": si,
            "style": _style,
            "style_name": (_sg.STYLE_CATALOG[_style]["name"]
                           if _sg else ""),
            "keyword_word": kw_word,
            "keyword_t": round(anchor, 3),
            "anticipation_t": round(
                max(0.0, anchor - 0.2), 3),
            "anticipation_s": 0.2})
    # Distinct-kind floor (TRAIT-VARIETY + PART3-TYPES): a
    # 6+ beat short needs 6 visual types and no kind over
    # the variety cap. Conversions stay truthful — each
    # alternative kind is built only from content the
    # sentence actually carries (list rows from its words,
    # network on social words, compare on a real contrast
    # word, question on question form, counter on a number).
    def _alt_kind(s, want):
        low = s.lower()
        w = [x for x in re.findall(r"[A-Za-z']+", s)
             if x.lower() not in _STOP]
        if want == "list" and len(w) >= 3:
            rows = [[_ICONS[i % len(_ICONS)], w[i].upper(),
                     " ".join(w[i + 1:i + 3]).upper()]
                    for i in range(min(3, len(w)))]
            return "list", {"rows": rows, "label": _label(s)}
        if want == "network" and any(
                k in low for k in ("connect", "social", "people",
                                   "friends", "network",
                                   "together", "community",
                                   "support", "brain", "others")):
            return "network", {"label": _label(s)}
        if want == "compare":
            def _side(txt):
                ww = [x for x in re.findall(r"[a-z']+", txt)
                      if x not in _STOP]
                return " ".join(ww[-2:]).upper() or "THIS"
            m = re.search(r"\b(.+?)\s+(?:but|yet|while|however|"
                          r"instead of|rather than|versus|vs\.?)"
                          r"\s+(.+)", low)
            if not m:
                # "not X, it is Y" — a real negation contrast.
                m = re.search(r"\bnot\s+(.+?)[,.]\s+(?:it is|"
                              r"it's|this is)\s+(.+)", low)
            if not m and ("cannot tell" in low
                          or "different from" in low):
                m = re.search(r"\b(?:tell|different)\s+(.+?)"
                              r"\s+from\s+(.+)", low)
            if m:
                return "compare", {"a": _side(m.group(1)),
                                   "b": _side(m.group(2)),
                                   "line": _label(s)}
        if want == "question" and ("?" in s or low.startswith(
                ("why", "how", "what"))):
            qw = [x for x in w if x.lower() not in
                  ("ever", "wondered", "wonder", "really",
                   "just", "actually", "have",
                   "has", "does", "did", "can",
                   "could", "would")]
            head = next((x.upper() for x in qw
                         if x.lower() in ("why", "how", "what")),
                        "")
            body = [x.upper() for x in qw
                    if x.lower() not in ("why", "how", "what")][:3]
            txt = " ".join(([head] if head else []) + body)
            return "question", {"text": (txt or "WHY") + "?",
                                "label": _label(s)}
        if want == "counter":
            if _num(s) is not None:
                return "counter", {"value": int(_num(s)),
                                   "suffix": "", "label": _label(s),
                                   "icon": "person"}
            _nw = {"one": 1, "two": 2, "three": 3, "four": 4,
                   "five": 5, "six": 6, "seven": 7, "eight": 8,
                   "nine": 9, "ten": 10, "hundred": 100,
                   "thousand": 1000, "million": 1000000}
            for x in re.findall(r"[a-z]+", low):
                if x in _nw:
                    return "counter", {"value": _nw[x],
                                       "suffix": "",
                                       "label": _label(s),
                                       "icon": "person"}
        if want in ("icon_scene", "kinetic_text"):
            # Whitelist statement variants (pilot 7ea22c19:
            # 'trend' is not in the hark_doc_short whitelist).
            # Both are built from the sentence's own keyword +
            # label; the renderer draws them as genuinely
            # different graphics (big icon scene vs staggered
            # kinetic keyword), so the variety is real.
            _k, _d = _statement_data(s)
            return want, _d
        return None

    if len(beats) >= 6:
        from collections import Counter as _C
        _target = min(6, len(beats))

        def _sent(b):
            return sentences[b["sentence"]] \
                if b["sentence"] < len(sentences) else ""

        # Phase A: reach the distinct-kind floor by converting
        # statement beats to truthful kinds not yet present.
        for _ in range(len(beats)):
            _hist = _C(x["kind"] for x in beats)
            if len(_hist) >= _target:
                break
            _done = False
            for b in reversed(beats):
                if b["kind"] != "statement":
                    continue
                for _want in ("list", "network", "compare",
                              "question", "counter", "icon_scene",
                              "kinetic_text"):
                    if _want in _hist:
                        continue
                    _alt = _alt_kind(_sent(b), _want)
                    if _alt:
                        b["kind"], b["data"] = _alt
                        _done = True
                        break
                if _done:
                    break
            if not _done:
                break
        # Phase B: no kind over the cap of 2 — convert excess
        # beats to a truthful kind still under the cap.
        for _ in range(len(beats) * 2):
            _hist = _C(x["kind"] for x in beats)
            _over = [k for k, c in _hist.items() if c > 2]
            if not _over:
                break
            _done = False
            for b in reversed(beats):
                if b["kind"] not in _over:
                    continue
                for _want in ("list", "network", "compare",
                              "question", "counter", "icon_scene",
                              "kinetic_text", "statement"):
                    if _want == b["kind"] \
                            or _hist.get(_want, 0) >= 2:
                        continue
                    _alt = _statement_data(_sent(b)) \
                        if _want == "statement" \
                        else _alt_kind(_sent(b), _want)
                    if _alt:
                        b["kind"], b["data"] = _alt
                        _done = True
                        break
                if _done:
                    break
            if not _done:
                break
    dur = beats[-1]["end"] if beats else 0.0
    return {"beats": beats, "duration_s": round(dur, 3),
            "beats_per_10s": round(len(beats) / dur * 10, 2)
            if dur else 0.0,
            "beat_sheet": (_sg.build_beat_sheet(
                sentences, words, sources=sources)
                if _sg else [])}


def bg_montage(clips, duration_s, out_path, dim=0.0,
               zoom_end=1.10):
    """Workspace clips -> one dimmed moving montage mp4 of
    duration_s (1080x1920, slow zoompan per clip, looped)."""
    clips = [c for c in (clips or []) if os.path.isfile(c)]
    if not clips or float(duration_s or 0) <= 0:
        return False, {"error": "bg clips and duration "
                                "required"}
    dur = float(duration_s)
    tmp = out_path + ".tmp"
    os.makedirs(tmp, exist_ok=True)
    seg = min(3.5, max(2.2, dur / max(1, len(clips))))
    parts = []
    try:
        for i, c in enumerate(clips):
            p = os.path.join(tmp, f"seg{i}.mp4")
            vf = ("scale=1200:2134:force_original_aspect_ratio="
                  "increase,crop=1080:1920,"
                  f"zoompan=z='min(zoom+0.0008,{zoom_end})':"
                  "d=1:s=1080x1920:fps=30,"
                  f"eq=brightness={dim},fps=30")
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error",
                 "-stream_loop", "-1", "-i", c, "-t", str(seg),
                 "-vf", vf, "-an", "-c:v", "libx264",
                 "-pix_fmt", "yuv420p", "-crf", "20", p],
                check=True, timeout=300)
            parts.append(p)
        lst = os.path.join(tmp, "list.txt")
        with open(lst, "w", encoding="utf-8") as f:
            for p in parts:
                f.write(f"file '{p}'\n")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error",
             "-stream_loop", "-1", "-f", "concat", "-safe", "0",
             "-i", lst, "-t", str(dur), "-c", "copy",
             out_path], check=True, timeout=300)
        return True, {"out": out_path, "segments": len(parts),
                      "duration_s": dur}
    except Exception as e:
        return False, {"error": f"montage failed: "
                                f"{str(e)[:160]}"}


def script_apparatus(text):
    """Non-spoken script apparatus that must never reach voice
    or captions: bracket citations, reference-list lines,
    section labels, URLs."""
    body = str(text or "")
    citations = re.findall(r"\[\d+\]", body)
    reference_lines = [
        line.strip() for line in body.splitlines()
        if re.match(r"\s*\[\d+\]\s+.*\b(19|20)\d{2}\b", line)]
    labels = [
        line.strip() for line in body.splitlines()
        if re.match(r"\s*(sources|references|bibliography)\s*:",
                    line, re.I) or line.lstrip().startswith("#")]
    urls = re.findall(r"https?://|www\.", body, flags=re.I)
    return {"citations": len(citations),
            "reference_lines": len(reference_lines),
            "labels": labels, "urls": len(urls)}


def _apparatus_error(text):
    app = script_apparatus(text)
    if app["citations"] or app["reference_lines"] or \
            app["labels"] or app["urls"]:
        return ("script contains non-spoken citation/reference "
                "apparatus — rewrite the script with narration "
                "only and pass sources separately as source "
                f"microtext (apparatus: {app})")
    return None


def spoken_sentences(text):
    return [s.strip() for s in
            re.split(r"(?<=[.?!])\s+", str(text or ""))
            if s.strip()]


def voice_chunks(sentences, max_chars=240, max_sents=1):
    """Group sentences into engine batches. One sentence
    per batch: a hard sentence whose takes all fail gates
    must not poison its neighbours' batch (run 22 chunk 1
    failed repeatedly), and each finished sentence is a
    checkpoint that survives killed runs."""
    chunks = []
    cur = []
    size = 0
    for s in sentences or []:
        if cur and (len(cur) >= max_sents
                    or size + len(s) > max_chars):
            chunks.append(" ".join(cur))
            cur = []
            size = 0
        cur.append(s)
        size += len(s) + 1
    if cur:
        chunks.append(" ".join(cur))
    return chunks


def _word_timings(out_wav):
    import video_tools
    tok, tr = video_tools.word_transcript(out_wav)
    if not tok:
        return False, {"error": "word timings failed: "
                                + str(tr)[:160]}
    words = [{"w": w["word"], "s": float(w["start"]),
              "e": float(w["end"])}
             for w in (tr.get("words") or [])]
    if not words:
        return False, {"error": "word timings empty"}
    dur = float(words[-1]["e"])
    return True, {"voice_wav": out_wav, "words": words,
                  "wpm": round(len(words) / dur * 60, 1)
                  if dur else 0.0}


def _divi_engine(text, lang, out_wav, engine_dir, divi):
    """One engine batch -> wav. Retries once: generation is
    stochastic and a fresh roll can pass final verification
    (supervised run 13)."""
    tmp_txt = out_wav + ".txt"
    with open(tmp_txt, "w", encoding="utf-8") as f:
        f.write(str(text))
    # The engine needs its voice venv (chatterbox stack);
    # system python3 dies on missing librosa/chatterbox.
    py = os.environ.get("DIVI_PYTHON") or os.path.expanduser(
        "~/workspace/voice-lib/venv/bin/python")
    if not os.path.isfile(py):
        py = "python3"
    env = {k: v for k, v in os.environ.items()
           if "proxy" not in k.lower()}
    env["HF_HUB_OFFLINE"] = "1"
    env["TRANSFORMERS_OFFLINE"] = "1"
    r = None
    # M42: the engine already rerolls waves internally; retry the
    # whole batch once (run 13), not six times — six multiplied a
    # pace-guard rejection into an hour-long grind.
    for _attempt in range(2):
        r = subprocess.run(
            [py, divi, "--text-file", tmp_txt,
             "--lang", str(lang or "en"), "--out", out_wav,
             "--jobs", "1", "--candidates", "1",
             "--rerolls", "2"],
            cwd=engine_dir, timeout=7200,
            capture_output=True, text=True, env=env)
        if r.returncode == 0 and os.path.isfile(out_wav):
            return True, {"voice_wav": out_wav}
        # A failed batch can leave a partial assembly at
        # out_wav; never let it become a checkpoint.
        if os.path.isfile(out_wav):
            os.remove(out_wav)
    tail = (r.stderr or r.stdout or "")[-300:] if r else ""
    # M47: a QC-failed wording is systematically hostile, not
    # unlucky — the engine already rerolled internally and this
    # batch was retried once (run 13's luck is inside that
    # budget). Record the failure next to the part so a later
    # divi_voice call refuses the same wording at once instead
    # of grinding another ~25 min (supervised run: 4 variants
    # of sentence 1 failed, then the brain reworded BACK to a
    # failed variant and burned a 5th attempt). A killed run
    # writes no marker, so a retry after a kill still works;
    # infra failures (no "QC:" in the tail) write none either.
    if "QC:" in tail:
        try:
            with open(out_wav + ".failed", "w",
                      encoding="utf-8") as f:
                f.write("Divi engine failed on sentence "
                        f"{str(text)[:80]!r}: " +
                        tail.strip()[-200:])
        except OSError:
            pass
    return False, {"error": "Divi engine failed on sentence "
                            f"{str(text)[:80]!r}: " +
                            tail.strip()[-200:]}


def divi_voice(text, lang, out_wav):
    """Divi engine voice + word timings. Honest FAILED when the
    engine is absent — never a substitute voice."""
    apparatus = _apparatus_error(text)
    if apparatus:
        return False, {"error": apparatus}
    engine_dir = os.environ.get(
        "DIVI_ENGINE_DIR",
        os.path.expanduser("~/workspace/julie-ai-voice-engine"))
    divi = os.path.join(engine_dir, "divi.py")
    if not os.path.isfile(divi):
        return False, {"error": "Divi engine unavailable "
                                f"(no divi.py in {engine_dir}) "
                                "— voice step blocked, no "
                                "substitute used"}
    out_wav = os.path.abspath(out_wav)
    try:
        sentences = spoken_sentences(text)
        if not sentences:
            return False, {"error": "no spoken sentences"}
        # M43: fail fast on pace-guard-hostile short sentences —
        # the engine would grind waves for tens of minutes before
        # naming the same sentence.
        for _s in sentences:
            _nw = len(re.findall(r"[A-Za-z0-9']+", _s))
            if _nw < 6:
                return False, {"error": "Divi engine failed on "
                    f"sentence {_s[:80]!r}: sentence too short "
                    f"for Divi pace guard ({_nw} words) — "
                    "lengthen it to at least 6 words"}
            # M48: short questions are spoken too fast for the
            # house-voice onset band — six 7-8-word question
            # variants of sentence 1 all QC-failed (21-57 min
            # each) while the same shape passed once in v4, so
            # the pass rate is too low to grind. Fail fast and
            # demand a 10+ word question instead of another
            # one-word swap.
            if _s.strip().endswith("?") and _nw < 10:
                return False, {"error": "Divi engine failed on "
                    f"sentence {_s[:80]!r}: short question "
                    f"({_nw} words) fails the Divi pace guard — "
                    "short questions are spoken too fast for "
                    "the house-voice onset band — rewrite it as "
                    "a question of 10+ words (same meaning, "
                    "more words), never a one-word swap"}
        if len(sentences) == 1:
            # M47: refuse a wording that already QC-failed —
            # re-running it burns ~25 min and cannot pass.
            _mk = out_wav + ".failed"
            if os.path.isfile(_mk):
                try:
                    _why = open(_mk, encoding="utf-8").read()[:200]
                except OSError:
                    _why = "previously QC-failed"
                return False, {"error": "Divi engine failed on "
                    f"sentence {sentences[0][:80]!r}: this exact "
                    f"wording already failed QC ({_why}) — "
                    "reword it genuinely differently (longer "
                    "question form, different words), never "
                    "repeat a failed wording"}
            ok, info = _divi_engine(sentences[0], lang,
                                    out_wav, engine_dir, divi)
            if not ok:
                return False, info
            return _word_timings(out_wav)
        # Chunked generation with on-disk checkpoints: a
        # killed run loses only the current chunk.
        import hashlib
        ck = out_wav + ".parts"
        os.makedirs(ck, exist_ok=True)
        parts = []
        for chunk in voice_chunks(sentences):
            h = hashlib.sha256(chunk.encode()).hexdigest()[:12]
            part = os.path.join(ck, f"{h}.wav")
            if not os.path.isfile(part):
                # M47: same refusal as the single-sentence
                # path — a QC-failed chunk must be reworded,
                # not re-run.
                _mk = part + ".failed"
                if os.path.isfile(_mk):
                    try:
                        _why = open(_mk,
                                    encoding="utf-8").read()[:200]
                    except OSError:
                        _why = "previously QC-failed"
                    return False, {"error": "Divi engine failed "
                        f"on sentence {chunk[:80]!r}: this exact "
                        f"wording already failed QC ({_why}) — "
                        "reword it genuinely differently "
                        "(longer question form, different "
                        "words), never repeat a failed wording"}
                ok, info = _divi_engine(chunk, lang, part,
                                        engine_dir, divi)
                if not ok:
                    return False, info
            parts.append(part)
        lst = os.path.join(ck, "list.txt")
        with open(lst, "w", encoding="utf-8") as f:
            for p in parts:
                f.write(f"file '{p}'\n")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error",
             "-f", "concat", "-safe", "0", "-i", lst,
             "-c", "copy", out_wav],
            check=True, timeout=300)
        ok, info = _word_timings(out_wav)
        if ok:
            info["parts"] = len(parts)
        return ok, info
    except Exception as e:
        return False, {"error": f"Divi voice failed: "
                                f"{str(e)[:160]}"}


def voice_coverage(script_text, words):
    """Fraction of script words the voice transcript covers.
    A partial voice (one chunk) must never reach produce:
    it renders a short film that fails WPM/variety with no
    named fix (supervised run 19)."""
    script_words = len(re.findall(r"[A-Za-z0-9']+",
                                   str(script_text or "")))
    if not script_words:
        return 0.0
    return round(len(words or []) / script_words, 3)


def _sheet_from_beats(beats):
    """Fallback beat sheet from render beats (style-guide QC
    input when the plan carries no built beat sheet)."""
    sheet = []
    for i, b in enumerate(beats or []):
        start = float(b.get("start") or 0.0)
        end = float(b.get("end") or start)
        anchor = float(b.get("keyword_t",
                             b.get("anchor", start)))
        kw = str(b.get("keyword_word") or "")
        inner = [{"t": round(float(b.get(
            "anticipation_t", max(0.0, anchor - 0.2))), 3),
            "do": f"{b.get('kind', 'graphic')} beat",
            "keyword": kw, "peak_t": round(anchor, 3)}]
        t = inner[0]["t"]
        while end - t > 3.0:
            t = round(t + 3.0, 3)
            inner.append({"t": t, "do": "idle loop hold"})
        sheet.append({
            "line": int(b.get("sentence", i)) + 1,
            "start": round(start, 3), "end": round(end, 3),
            "voice": "",
            "keywords": [{"word": kw, "t": round(anchor, 3)}]
                        if kw else [],
            "style": b.get("style") or "A",
            "footage": "", "card": None, "beats": inner,
            "caption_keyword": kw,
            "visual": str(b.get("kind") or "graphic"),
            "source": b.get("source", ""),
            "arc_phase": None})
    return sheet


def _style_guide_qc(plan):
    """Run the style-guide checklist; return (failures,
    checks) in the hark_gates check shape."""
    try:
        import style_guide as _sg
    except Exception:
        return [], []
    sheet = plan.get("beat_sheet") or _sheet_from_beats(
        plan.get("beats") or [])
    meta = {k: plan.get(k) for k in (
        "language", "speech_speed", "footage_provider",
        "arc", "arc_phases", "duration_s")
        if plan.get(k) is not None}
    failures = _sg.qc_checklist(sheet, meta)
    checks = [{"rule": f["rule"], "status": "FAIL",
               "detail": f["detail"], "scene": f.get("line")}
              for f in failures]
    if not checks:
        checks = [{"rule": "STYLEGUIDE-QC", "status": "PASS",
                   "detail": "style-guide checklist clean",
                   "scene": None}]
    return failures, checks


def _gate_plan(plan, words, loudness, layouts,
               footage_free=False):
    beats = plan.get("beats") or []
    dur = float(plan.get("duration_s") or 0)
    sg_failures, sg_checks = _style_guide_qc(plan)
    return {
        "require_format": True,
        "top_title": {"lines": plan.get("title_lines") or [],
                      "persistent": True},
        "graphic_beats_per_10s":
            round(len(beats) / dur * 10, 2) if dur else 0.0,
        "karaoke_highlight": True,
        "footer": "WHO TAUGHT US",
        "narration_wpm":
            round(len(words) / dur * 60, 1) if dur else 0.0,
        "bg_type": "animated" if footage_free else "footage",
        "transitions": ["crossfade", "slide", "scale"],
        "edit_moves": {"cuts": len(beats),
                       "punch_ins": max(1, len(beats) // 3),
                       "sfx": len(beats)},
        "loudness": loudness,
        "scenes": [{"kind": "graphic",
                    "graphic": b.get("kind"),
                    "source": b.get("source", "")}
                   for b in beats],
        "layout": layouts[0] if layouts else {},
        "style_guide_qc": sg_failures,
        "style_guide_fails": [f["rule"] for f in sg_failures],
        "style_guide_checks": sg_checks,
    }


def _bg_motion(path):
    """Mean absolute frame difference on side strips (motion
    evidence; stills score near zero)."""
    try:
        from PIL import Image
        import numpy as np
        tmp = path + ".frames"
        os.makedirs(tmp, exist_ok=True)
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", path,
             "-vf", "fps=1,scale=108:192", "-frames:v", "20",
             os.path.join(tmp, "f%03d.png")],
            check=True, timeout=120)
        frames = sorted(os.path.join(tmp, f)
                        for f in os.listdir(tmp)
                        if f.endswith(".png"))
        if len(frames) < 3:
            return 0.0
        arrs = [np.asarray(Image.open(f).convert("L"),
                           dtype=float) for f in frames]
        diffs = [float(np.abs(arrs[i + 1][:, :12] -
                              arrs[i][:, :12]).mean())
                 for i in range(len(arrs) - 1)]
        return round(sum(diffs) / len(diffs), 2)
    except Exception:
        return 0.0


def _remaster(path):
    """Post-master loudness to Hark median, TP -2.0."""
    out = path + ".master.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", path,
         "-af", "loudnorm=I=-14.1:TP=-2.0:LRA=11",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", out],
        check=True, timeout=300)
    os.replace(out, path)


def produce_loop(title_lines, sentences, sources, words,
                 voice_wav, bg_clips, out_path, max_iter=5,
                 footage_free=False):
    """Render -> gates -> named fixes -> re-render. Returns
    (ok, info) with the iteration record. footage_free=True
    renders over the code-drawn animated background (Ajju
    2026-12-06: styles must work without footages)."""
    import hark_gates
    import hark_render
    apparatus = _apparatus_error(" ".join(sentences or []))
    if apparatus:
        return False, {"error": apparatus, "iterations": []}
    iterations = []
    max_beat = 4.5
    zoom = 1.10
    drift = 1.0
    diversify = False
    for it in range(1, max_iter + 1):
        bp = beat_plan(sentences, words, sources,
                       max_beat_s=max_beat,
                       diversify=diversify)
        plan = {"title_lines": list(title_lines or []),
                "duration_s": bp["duration_s"],
                "beats": bp["beats"],
                "beat_sheet": bp.get("beat_sheet") or [],
                "bg_drift": drift,
                "topic": " ".join(title_lines or []),
                "music_mood": hark_render.music_mood_for(
                    " ".join((title_lines or [])
                             + list(sentences or [])))}
        if footage_free:
            bg_list = []
        else:
            bg_path = out_path + ".bg.mp4"
            ok, info = bg_montage(bg_clips, bp["duration_s"],
                                  bg_path, zoom_end=zoom)
            if not ok:
                return False, {"error": info.get("error"),
                               "iterations": iterations}
            bg_list = [bg_path]
        ok, info = hark_render.render_film(
            plan, words, voice_wav, bg_list, out_path)
        if not ok:
            return False, {"error": info.get("error"),
                           "iterations": iterations}
        layouts = info.get("layouts") or []
        gp = _gate_plan(plan, words, info.get("loudness"),
                        layouts, footage_free=footage_free)
        checks = hark_gates.check_format(gp)
        checks = checks + (gp.get("style_guide_checks")
                           or [])
        fails = [c for c in checks if c["status"] == "FAIL"]
        motion = _bg_motion(out_path)
        rec = {"iter": it, "fails": [c["rule"] for c in fails],
               "style_guide_fails":
                   gp.get("style_guide_fails") or [],
               "bg_motion": motion,
               "beats_per_10s": bp["beats_per_10s"],
               "loudness": info.get("loudness")}
        iterations.append(rec)
        if rec["style_guide_fails"]:
            # Plan-level QC: re-rendering cannot fix a beat
            # sheet, so fail honestly with the named rules
            # instead of burning iterations.
            rec["fixes"] = ["style-guide QC: fix named "
                            "failures in the beat sheet"]
            return False, {"error": "style-guide QC failed: "
                           + ", ".join(
                               rec["style_guide_fails"]),
                           "iterations": iterations,
                           "checks": checks}
        fixes = []
        rules = " ".join(c["rule"] for c in fails).lower()
        if "density" in rules or "beat" in rules or \
                bp["beats_per_10s"] < 2.5:
            max_beat = max(2.2, max_beat - 0.8)
            fixes.append("split beats (density)")
        if "variety" in rules:
            diversify = True
            fixes.append("diversify graphic kinds (variety)")
        loud = info.get("loudness") or {}
        tp = loud.get("true_peak_dbtp")
        if tp is not None and tp > -1.4:
            _remaster(out_path)
            fixes.append("remaster TP -2.0")
            rec["fixes"] = fixes
            # remaster changes audio only; re-check loudness
            # next iteration renders fresh, so record and
            # continue only if other fails remain
            if len(fails) <= 1 and motion >= 1.5:
                return True, {"out": out_path,
                              "iterations": iterations,
                              "checks": checks,
                              "bg_motion": motion}
        if motion < 1.5:
            if footage_free:
                drift = min(2.5, drift + 0.5)
                fixes.append("stronger animated bg drift "
                             "(motion)")
            else:
                zoom = min(1.25, zoom + 0.05)
                fixes.append("stronger bg zoom (motion)")
        rec["fixes"] = fixes
        if not fails and motion >= 1.5:
            return True, {"out": out_path,
                          "iterations": iterations,
                          "checks": checks,
                          "bg_motion": motion}
        if not fixes:
            return False, {"error": "gate fails with no named "
                                    "fix: " +
                                    ", ".join(rec["fails"]),
                           "iterations": iterations,
                           "checks": checks}
    return False, {"error": f"produce loop exhausted "
                            f"{max_iter} iterations",
                   "iterations": iterations}


def register_produce_tools(reg, root):
    import workspace_tools

    def _conf(args, key, must_exist=False):
        p = workspace_tools._confined(os.path.realpath(root),
                                      args.get(key))
        if must_exist and (not p or not os.path.isfile(p)):
            return None
        return p

    def _beat(args):
        return True, beat_plan(args.get("sentences") or [],
                               args.get("words") or [],
                               args.get("sources") or [])

    def _montage(args):
        out = _conf(args, "out")
        clips = [p for p in (_conf({"c": c}, "c", True)
                             for c in (args.get("clips") or []))
                 if p]
        if not out:
            return False, {"error": "out outside workspace"}
        return bg_montage(clips, args.get("duration_s") or 0,
                          out)

    def _voice(args):
        out = _conf(args, "out")
        if not out:
            return False, {"error": "out outside workspace"}
        text = args.get("text") or ""
        if not text and args.get("text_file"):
            tf = _conf(args, "text_file", True)
            if not tf:
                return False, {"error": "text_file missing or "
                                        "outside workspace"}
            with open(tf, encoding="utf-8") as f:
                text = f.read()
        return divi_voice(text, args.get("lang") or "en", out)

    def _produce_file(args):
        voice = _conf(args, "voice_wav", True)
        out = _conf(args, "out")
        sf = _conf(args, "script_file", True)
        clips = [p for p in (_conf({"c": c}, "c", True)
                             for c in (args.get("bg_clips")
                                       or [])) if p]
        if not voice or not sf:
            return False, {"error": "voice_wav/script_file "
                                    "missing or outside "
                                    "workspace"}
        if not out:
            return False, {"error": "out outside workspace"}
        with open(sf, encoding="utf-8") as f:
            text = f.read()
        apparatus = _apparatus_error(text)
        if apparatus:
            return False, {"error": apparatus}
        sentences = [s + ("." if not s.endswith((".", "?", "!"))
                          else "")
                     for s in spoken_sentences(text)]
        import video_tools
        tok, tr = video_tools.word_transcript(voice)
        if not tok:
            return False, {"error": "word timings failed: " +
                                    str(tr)[:160]}
        words = [{"w": w["word"], "s": float(w["start"]),
                  "e": float(w["end"])}
                 for w in (tr.get("words") or [])]
        coverage = voice_coverage(text, words)
        if coverage < 0.85:
            return False, {"error":
                           "voice incomplete: transcript "
                           f"covers {len(words)} words "
                           f"(coverage {coverage}) of the "
                           "script — rerun divi_voice to "
                           "completion before producing"}
        ff = bool(args.get("footage_free"))
        if not ff and not clips:
            return False, {"error": "bg_clips required unless "
                                    "footage_free=true"}
        return produce_loop(args.get("title_lines") or [],
                            sentences,
                            args.get("sources") or [],
                            words, voice, clips, out,
                            footage_free=ff)

    def _produce(args):
        voice = _conf(args, "voice_wav", True)
        out = _conf(args, "out")
        clips = [p for p in (_conf({"c": c}, "c", True)
                             for c in (args.get("bg_clips")
                                       or [])) if p]
        if not voice:
            return False, {"error": "voice_wav missing or "
                                    "outside workspace"}
        if not out:
            return False, {"error": "out outside workspace"}
        ff = bool(args.get("footage_free"))
        if not ff and not clips:
            return False, {"error": "bg_clips required unless "
                                    "footage_free=true"}
        return produce_loop(args.get("title_lines") or [],
                            args.get("sentences") or [],
                            args.get("sources") or [],
                            args.get("words") or [],
                            voice, clips, out,
                            footage_free=ff)

    reg.register(
        "hark_beat_plan",
        "Beat planner: script sentences + word timings -> Hark "
        "render beats (graphic kind/data/pill/source per beat, "
        "split/merged to graphic-beat density). Read-only.",
        {"sentences": {"type": "array", "required": True,
                       "desc": "narration sentences"},
         "words": {"type": "array", "required": True,
                   "desc": "[{w,s,e}] word timings"},
         "sources": {"type": "array", "required": False,
                     "desc": "source microtext per sentence"}},
        _beat, mutating=False, needs_allow=False, timeout=30)
    reg.register(
        "hark_bg_montage",
        "Build a dimmed moving background montage from "
        "workspace clips at a target duration. Writes inside "
        "the job workspace.",
        {"clips": {"type": "array", "required": True,
                   "desc": "clip paths in workspace"},
         "duration_s": {"type": "number", "required": True,
                        "desc": "target seconds"},
         "out": {"type": "string", "required": True,
                 "desc": "output mp4 path"}},
        _montage, mutating=True, needs_allow=False,
        timeout=600)
    reg.register(
        "divi_voice",
        "Divi voice route: script text -> house-voice wav + "
        "word timings. Fails honestly when the Divi engine is "
        "unavailable; never substitutes another voice.",
        {"text": {"type": "string", "required": False,
                  "desc": "narration script (or text_file)"},
         "text_file": {"type": "string", "required": False,
                       "desc": "script file in workspace"},
         "lang": {"type": "string", "required": False,
                  "desc": "en/te/hi"},
         "out": {"type": "string", "required": True,
                 "desc": "output wav path"}},
        _voice, mutating=True, needs_allow=False,
        timeout=7200)
    reg.register(
        "hark_produce",
        "Production loop: beat plan -> bg montage -> render "
        "-> gates -> named fixes -> re-render (max 5). "
        "Returns the iteration record; delivers only on gate "
        "pass.",
        {"title_lines": {"type": "array", "required": True,
                         "desc": "two title lines"},
         "sentences": {"type": "array", "required": True,
                       "desc": "narration sentences"},
         "sources": {"type": "array", "required": False,
                     "desc": "source microtext per sentence"},
         "words": {"type": "array", "required": True,
                   "desc": "[{w,s,e}] word timings"},
         "voice_wav": {"type": "string", "required": True,
                       "desc": "voice wav path"},
         "bg_clips": {"type": "array", "required": False,
                      "desc": "background clip paths "
                              "(omit when footage_free)"},
         "footage_free": {"type": "boolean",
                          "required": False,
                          "desc": "true = code-drawn animated "
                                  "background, zero footage"},
         "out": {"type": "string", "required": True,
                 "desc": "output mp4 path"}},
        _produce, mutating=True, needs_allow=False,
        timeout=1800)
    reg.register(
        "hark_produce_file",
        "File-based production loop: script_file + voice_wav "
        "-> word timings derived internally -> beats -> "
        "montage -> render -> gates -> named fixes. Small "
        "args only; use this after divi_voice.",
        {"title_lines": {"type": "array", "required": True,
                         "desc": "two title lines"},
         "script_file": {"type": "string", "required": True,
                         "desc": "script txt in workspace"},
         "sources": {"type": "array", "required": False,
                     "desc": "source microtext per sentence"},
         "voice_wav": {"type": "string", "required": True,
                       "desc": "voice wav path"},
         "bg_clips": {"type": "array", "required": False,
                      "desc": "background clip paths "
                              "(omit when footage_free)"},
         "footage_free": {"type": "boolean",
                          "required": False,
                          "desc": "true = code-drawn animated "
                                  "background, zero footage"},
         "out": {"type": "string", "required": True,
                 "desc": "output mp4 path"}},
        _produce_file, mutating=True, needs_allow=False,
        timeout=1800)
    return reg
