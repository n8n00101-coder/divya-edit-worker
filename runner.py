"""GitHub Actions edit runner for Divya. Gets job + creds from the Cloudflare Worker, edits, sends back on WhatsApp.
Never prints secrets (they are masked too)."""
import asyncio, json, os, re, sys, time
from httpx_fallback import httpx

# Style-library renders never download assets at render time
# (Lemo wave-1 hold list): pinned, pre-fetched only.
os.environ.setdefault("LEMO_FETCH", "0")
# Stickman engine: no setup/ASR downloads at render time.
os.environ.setdefault("STICKMAN_FETCH", "0")
os.environ.setdefault("STICKMAN_ASR", "0")
# Tesseract: Julie's Worker cannot execute the tsrct
# binary; spec-only until a render host is proven.
os.environ.setdefault("TESSERACT_RENDER", "0")

_missing = [k for k in ("WORKER_URL", "RUNNER_KEY") if not os.environ.get(k)]
if _missing or len(sys.argv) < 2:
    sys.exit("runner-env-missing:" + ",".join(_missing + ([] if len(sys.argv) > 1 else ["JOB_ARG"])))
WORKER = os.environ["WORKER_URL"].rstrip("/")
KEY = os.environ["RUNNER_KEY"]
JOB = sys.argv[1]


def load_job():
    r = httpx.post(f"{WORKER}/job", json={"job": JOB}, headers={"x-runner-key": KEY}, timeout=30)
    r.raise_for_status()
    j = r.json()
    for k in ("WA_TOKEN", "GROQ_KEY", "PEXELS_KEY", "PIXABAY_KEY"):
        for v in str(j.get(k, "")).split(","):
            if v.strip():
                print(f"::add-mask::{v.strip()}")
    # v84: mask the Kaggle API key too — it arrives on the job record
    # (runner channel only) and must never survive into a log line.
    _kag = j.get("KAGGLE") or {}
    if _kag.get("key"):
        print(f"::add-mask::{_kag['key']}")
    # v113: the YouTube access token rides the job record for the
    # ytupload leg (runner channel only) — mask it like every secret.
    if j.get("yt_token"):
        print(f"::add-mask::{str(j['yt_token']).strip()}")
    # GitHub render leg token (sealed user token, runner channel
    # only): mask it, hand to engines/gh_render via env, never log.
    _ght = j.get("GH_RENDER_TOKEN") or j.get("GH_TOKEN")
    if _ght:
        print(f"::add-mask::{str(_ght).strip()}")
        os.environ["JULIE_GH_RENDER_TOKEN"] = str(_ght).strip()
    os.environ["WA_TOKEN"] = str(j.get("WA_TOKEN") or "")
    os.environ["WA_PHONE_ID"] = str(j.get("PHONE_ID") or "")
    os.environ["GROQ_KEY"] = str(j.get("GROQ_KEY") or "")
    # RENDERER PIVOT (Phase 1): the alternate free-provider keys +
    # scout model lists ride the job payload too — channel.py
    # rotates a film's LLM calls across ALL of them, not just Groq
    # (a Groq-only runner has nothing to fail over to when the free
    # quota dies mid-film).
    for k in ("OPENROUTER_KEY", "GEMINI_KEY", "CEREBRAS_KEY",
              "SAMBANOVA_KEY", "NVIDIA_KEY", "MISTRAL_KEY",
              "COHERE_KEY", "ZAI_KEY"):
        if j.get(k):
            os.environ[k] = str(j[k])
            for v in str(j[k]).split(","):
                if v.strip():
                    print(f"::add-mask::{v.strip()}")
    if j.get("SCOUT_MODELS"):
        os.environ["JULIE_SCOUT_MODELS"] = json.dumps(j["SCOUT_MODELS"])
    # NEXT-ROUND (Fix 5b): the job owner's sealed Add-Model record
    # (their own OpenAI-compatible endpoint, connected in Setup)
    # rides the payload too — channel.py adds it to the film's
    # failover pool as the "custom" slot. Key masked, never logged.
    if j.get("CUSTOM_MODEL"):
        _cm = j["CUSTOM_MODEL"]
        if isinstance(_cm, dict) and _cm.get("key"):
            print(f"::add-mask::{str(_cm['key']).strip()}")
        os.environ["JULIE_CUSTOM_MODEL"] = json.dumps(_cm)
    # v69: stock B-roll keys (doc.py/broll.py). Optional — the Worker only
    # sends them when the secrets exist; absent/empty keeps today's
    # code-drawn-only behaviour.
    for k in ("PEXELS_KEY", "PIXABAY_KEY"):
        if j.get(k):
            os.environ[k] = str(j[k])
    os.environ.setdefault("DATA_DIR", "/tmp/divya")
    os.makedirs(os.environ["DATA_DIR"], exist_ok=True)
    return j


async def main():
    j = load_job()
    # v75: guaranteed terminal reporting. A job used to be able to die
    # with a traceback the Worker never heard about — both long-video
    # deaths (runs 43355930702, 43373013930) sat at "editing" until
    # the v73 rescue noticed. Now ANY exit path out of the job
    # (exception, SystemExit, a crash inside a chapter) posts
    # runner/state=failed first, which also triggers the Worker's
    # v73 token refund. At most once per process: branch handlers
    # post their own specific failure note first (see _FAILED_POSTED).
    try:
        return await _run_job(j)
    except JobCancelled:
        # v99: belt-and-braces — a stop that unwinds past _run_job is
        # still a cancellation, never a failure.
        app_state("cancelled", "User stop chepparu — video cancel chesa.")
        return
    except BaseException as e:
        # v78: app_state itself stays silent when the result was already
        # delivered (delivered is terminal — see _RESULT_DELIVERED).
        if not _FAILED_POSTED:
            app_state("failed", f"Job fail ayyindi: {str(e)[:250]}")
        raise


async def edit_create_job(j, wa, note):
    """v79 (FIX 4): an EDIT of the user's last video — load its saved
    project (runner/artifacts), change ONLY what was asked, re-render
    from the saved plan, deliver like a create. The original video's
    History entry is untouched; this job gets its own."""
    import doc as _doc
    to = j["to"]
    proj_job = str(j.get("project_job") or "")
    pr = httpx.get(f"{WORKER}/api/runner/artifacts",
                   params={"job": proj_job, "name": "project.json"},
                   headers={"x-runner-key": KEY}, timeout=60)
    if pr.status_code != 200:
        msg = ("Edit cheyalenu — original video project dorakaledu "
               "(project save avvaledu leda expire ayyindi).")
        app_state("failed", msg)
        try:
            await wa.send_text(to, "⚠️ " + msg)
        except Exception:
            pass
        return
    try:
        project = json.loads(pr.text)
    except Exception:
        app_state("failed", "Edit cheyalenu — project file corrupt.")
        return
    wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"), f"edit_{JOB}")
    # RENDERER PIVOT (Phase 1): edits ride the same channel layer
    # (with the same ImportError degradation as create_job).
    try:
        import channel as _chan1e
        _chan1e.set_groq_leg(groq_chat)
        _set_channel_mode(True)  # NEXT-ROUND Fix 5a: leg subordinated
        _chan1e.begin_film(deadline=time.monotonic() + 1200)
        _chat1e = _chan1e.chat
    except ImportError as _echan1e:
        print("channel layer unavailable:", str(_echan1e)[:100],
              "— edit calls ride the Groq leg directly")
        _chat1e = groq_chat
    res = await _doc.apply_project_edit(
        project, str(j.get("user_prompt") or j.get("brief") or ""),
        _chat1e, workdir=wd, notify=note)
    print("edit video", res["path"], res.get("duration"),
          "changed scenes:", (res.get("edit") or {}).get("changed_scenes"))
    # v99: honoured before the result upload too, not only delivery.
    raise_if_cancelled()
    caption = str(res.get("caption", ""))[:300]
    _ed = res.get("edit") or {}
    qcline = ""
    if _ed.get("notes"):
        qcline += "\n✏️ Changes: " + "; ".join(_ed["notes"][:4])
    if res.get("compliance"):
        try:
            import compliance as _comp_mod
            qcline += "\n" + _comp_mod.done_not_done_line(res["compliance"])
        except Exception:
            pass
    try:
        up = fit_size(res["path"], 23)
        _note = (res.get("summary") or "Edit of video " + proj_job)[:290]
        rr = httpx.post(f"{WORKER}/api/runner/result",
                        params={"job": JOB, "note": _note},
                        content=open(up, "rb").read(),
                        headers={"x-runner-key": KEY,
                                 "content-type": "video/mp4"}, timeout=300)
        print("edit result upload", rr.status_code)
        if rr.status_code == 200:
            mark_result_delivered()  # v78: delivered is terminal
            upload_artifacts(res.get("workdir"))
    except Exception as e:
        print("edit result upload failed", str(e)[:200])
    # v99: a stop that landed during the edit silences the delivery.
    raise_if_cancelled()
    try:
        size = os.path.getsize(res["path"]) / 1e6
        wa_path = fit_size(res["path"], 15) if size > 15.5 else res["path"]
        await wa.send_media(to, wa_path, "video",
                            caption=f"🎬 {res['title']} (edited)\n\n{caption}{qcline}")
    except Exception as e:
        print("wa send_media failed (post-result, non-fatal):", str(e)[:200])


# v158 My activity: lecture-room download — render the drawn board steps
# with voice-over and burned-in captions into one MP4, delivered through
# the normal runner/result channel (My activity downloads it).
def _lec_font(size, bold=False):
    from PIL import ImageFont
    names = (["DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"] if bold else ["DejaVuSans.ttf", "LiberationSans-Regular.ttf"])
    for base in ("/usr/share/fonts/truetype/dejavu/", "/usr/share/fonts/truetype/liberation/", "/usr/share/fonts/"):
        for n in names:
            try:
                return ImageFont.truetype(base + n, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _lec_wrap(draw, text, font, max_w, max_lines):
    words = str(text or "").split()
    lines, cur = [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=font) <= max_w or not cur:
            cur = t
        else:
            lines.append(cur); cur = w
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    if lines and len(" ".join(lines).split()) < len(words):
        lines[-1] = lines[-1].rstrip(" .") + "…"
    return lines


def _lec_bgm_mood(title, steps):
    """v169: topic-matched BGM — Julie analyses the topic mood and
    picks the bed (serious/sad slow minor pad, happy/motivation
    warm major, science/tech calm neutral). Returns (freqs, vol)."""
    text = (str(title or "") + " " + " ".join(str(s.get("line") or "") for s in steps)).lower()
    if re.search(r"sad|lonely|pain|death|fear|anxiety|depress|badha|ontari", text):
        return (110.0, 164.8, 220.0), 0.05
    if re.search(r"happy|success|motivation|win|energy|gelupu|santosham", text):
        return (261.6, 329.6, 392.0), 0.06
    if re.search(r"money|business|scam|danger|shock|mosam", text):
        return (98.0, 146.8, 196.0), 0.055
    return (196.0, 246.9, 293.7), 0.05


def _lec_frame(path, title, step, idx, total, narration, ratio="16:9", cap_style="karaoke", cap_pos="bottom"):
    from PIL import Image, ImageDraw
    # v168: both ratios render — 16:9 YouTube long (1280x720) and
    # 9:16 reel (720x1280). Font sizes key off the short side so
    # text stays equally readable in both.
    W, H = (720, 1280) if ratio == "9:16" else (1280, 720)
    s = min(W, H) / 720.0
    m = int(48 * s)
    # v176: lecture-video frames carry the step's catalog style
    # accent so styles read differently in video too.
    _accents = {"A": (242, 182, 14), "B": (0, 0, 0), "C": (62, 124, 177), "D": (232, 131, 58), "E": (142, 108, 200), "F": (46, 134, 222), "G": (217, 164, 65), "H": (47, 163, 124), "I": (205, 62, 64), "J": (232, 131, 58), "K": (46, 127, 184), "L": (205, 62, 64), "M": (242, 182, 14), "N": (91, 141, 184), "O": (46, 134, 222), "P": (242, 182, 14), "Q": (34, 160, 107), "R": (242, 182, 14), "S": (201, 139, 75), "T": (205, 62, 64), "U": (217, 79, 48), "V": (184, 134, 11), "W": (195, 161, 72), "X": (120, 200, 255)}
    accent = _accents.get(str(step.get("styleCode") or "").upper(), (37, 99, 235))
    img = Image.new("RGB", (W, H), (248, 250, 252))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, int(10 * s)], fill=accent)
    d.text((m, int(34 * s)), str(title or "Lecture")[:60], font=_lec_font(int(32 * s), True), fill=(17, 24, 39))
    cnt = f"{idx + 1}/{total}"
    d.text((W - m - d.textlength(cnt, font=_lec_font(int(28 * s), True)), int(36 * s)), cnt, font=_lec_font(int(28 * s), True), fill=accent)
    d.rounded_rectangle([m, int(96 * s), W - m, int(112 * s)], radius=int(8 * s), fill=(219, 234, 254))
    d.rounded_rectangle([m, int(96 * s), m + int((W - 2 * m) * (idx + 1) / max(total, 1)), int(112 * s)], radius=int(8 * s), fill=accent)
    cap_h = int(120 * s)
    d.rounded_rectangle([m, int(150 * s), W - m, H - cap_h - int(40 * s)], radius=int(24 * s), fill=(255, 255, 255), outline=accent, width=max(2, int(3 * s)))
    y = int(196 * s)
    tx = int(84 * s)
    if step.get("detail"):
        d.text((tx, y - int(34 * s)), "DETAIL", font=_lec_font(int(20 * s), True), fill=accent)
    for ln in _lec_wrap(d, step.get("head") or "", _lec_font(int(52 * s), True), W - int(168 * s), 3):
        d.text((tx, y), ln, font=_lec_font(int(52 * s), True), fill=(17, 24, 39)); y += int(64 * s)
    y += int(14 * s)
    for ln in _lec_wrap(d, step.get("line") or "", _lec_font(int(38 * s)), W - int(168 * s), 6):
        d.text((tx, y), ln, font=_lec_font(int(38 * s)), fill=(55, 65, 81)); y += int(50 * s)
    # v169: captions only in the VIDEO, in the style + position
    # the user picked (karaoke / boldpop / minimal / marker /
    # typewriter; bottom / top / center).
    cap_font = _lec_font(int(30 * s), True)
    cap = _lec_wrap(d, narration, cap_font, W - int(120 * s), 3)
    cap_box_h = max(cap_h, len(cap) * int(38 * s) + int(24 * s))
    if cap_pos == "top":
        cap_y0 = int(120 * s)
    elif cap_pos == "center":
        cap_y0 = (H - cap_box_h) // 2
    else:
        cap_y0 = H - cap_box_h
    if cap_style == "minimal":
        pass  # clean text, no bar
    elif cap_style == "marker":
        d.rectangle([0, cap_y0, W, cap_y0 + cap_box_h], fill=(250, 204, 21))
    else:
        d.rectangle([0, cap_y0, W, cap_y0 + cap_box_h], fill=(0, 0, 0))
    cy = cap_y0 + max(int(8 * s), (cap_box_h - len(cap) * int(38 * s)) // 2)
    for ln in cap:
        if cap_style == "typewriter":
            d.text((m, cy), ln, font=cap_font, fill=(255, 255, 255))
        elif cap_style == "marker":
            d.text(((W - d.textlength(ln, font=cap_font)) / 2, cy), ln, font=cap_font, fill=(17, 24, 39))
        elif cap_style == "minimal":
            d.text(((W - d.textlength(ln, font=cap_font)) / 2, cy), ln, font=cap_font, fill=(17, 24, 39))
        elif cap_style == "boldpop":
            tx2 = (W - d.textlength(ln.upper(), font=_lec_font(int(36 * s), True))) / 2
            d.text((tx2, cy), ln.upper(), font=_lec_font(int(36 * s), True), fill=(255, 255, 255), stroke_width=max(2, int(3 * s)), stroke_fill=(0, 0, 0))
        else:  # karaoke: current words highlighted yellow
            words = ln.split()
            hi_n = min(3, len(words))
            total_w = d.textlength(ln, font=cap_font)
            x = (W - total_w) / 2
            for wi, w in enumerate(words):
                ww = d.textlength(w + (" " if wi < len(words) - 1 else ""), font=cap_font)
                if wi < hi_n:
                    d.rectangle([x - 3, cy - 2, x + ww + 1, cy + int(36 * s)], fill=(250, 204, 21))
                    d.text((x, cy), w, font=cap_font, fill=(17, 24, 39))
                else:
                    d.text((x, cy), w, font=cap_font, fill=(255, 255, 255))
                x += ww
        cy += int(38 * s)
    img.save(path)


def _lec_dur(path):
    import subprocess, json as _j
    try:
        out = subprocess.run(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", path], capture_output=True, text=True).stdout
        return max(1.0, float(_j.loads(out)["format"]["duration"]))
    except Exception:
        return 4.0


def _lec_progress(pct, note):
    try:
        httpx.post(f"{WORKER}/api/runner/state", params={"job": JOB}, json={"state": "running", "note": note[:300], "pct": max(1, min(99, int(pct)))}, headers={"x-runner-key": KEY}, timeout=20)
    except Exception as e:
        print("lecture progress post failed", type(e).__name__)


def _lec_narration(step, i, total):
    """v172: lecturer narration text from the Divi sample settings —
    connector, head as its own sentence, line as comma phrases
    (never a pause inside a number), closing reminder last."""
    head = re.sub(r"\s+", " ", str(step.get("head") or "")).strip().rstrip(".")
    line = re.sub(r"\s+", " ", str(step.get("line") or "")).strip().rstrip(".")
    te = bool(re.search(r"undhi|chesthundhi|avthundhi|chudu|gurthu|artham", line + " " + head, re.I))
    if step.get("detail"):
        lead = "Inka okka point" if te else "One more point"
    elif i == 0:
        lead = "Chudu" if te else "Look here"
    elif i == total - 1:
        lead = "Anthe" if te else "So remember this"
    else:
        lead = "Ippudu ikkada chudu" if te else "Now watch this part"
    phrases = []
    if line:
        protected = re.sub(r"(\d),(\d)", r"\1\u0001\2", line)
        phrases = [p.strip().replace("\u0001", ",") for p in re.split(r"\s*[,;:]\s*|\s+-\s+", protected) if p.strip()]
    parts = [lead + ","]
    if head:
        parts.append(head + ".")
    if phrases:
        parts.append(", ".join(phrases) + ".")
    if i == total - 1 and te:
        parts.append("Gurthu pettuko.")
    return " ".join(parts)[:500]


async def lecture_job(j):
    import subprocess
    lec = j.get("lecture") or {}
    steps = [dict(c) for c in (lec.get("cards") or [])] + [dict(c, detail=True) for c in (lec.get("details") or [])]
    steps = [s for s in steps if s.get("line") or s.get("head")]
    if not steps:
        raise RuntimeError("Lecture steps levu — video cheyalenu.")
    title = str(lec.get("title") or "Lecture")[:80]
    lang = str(j.get("lang") or "Telugu")
    wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"), f"lecture_{JOB}")
    os.makedirs(wd, exist_ok=True)
    import doc as _doc
    segs, voice_failed = [], 0
    for i, step in enumerate(steps):
        raise_if_cancelled()
        _lec_progress(5 + 85 * i / len(steps), f"Lecture video rendering step {i + 1}/{len(steps)}")
        narration = _lec_narration(step, i, len(steps))
        frame = os.path.join(wd, f"f{i}.png"); audio = os.path.join(wd, f"a{i}.mp3"); seg = os.path.join(wd, f"s{i}.mp4")
        _lec_frame(frame, title, step, i, len(steps), narration, ratio=str(lec.get("ratio") or "16:9"), cap_style=str(lec.get("captionStyle") or "karaoke"), cap_pos=str(lec.get("captionPos") or "bottom"))
        # v169 (Ajju 2026-12-05): lecture voice-over runs on the
        # Divi tool voice (locked julie-ai-voice-engine CLI, same
        # as voice_job.py) in Telugu, English and Hindi; Tamil and
        # any Divi failure fall back honestly to the phone-style
        # TTS voice in the narration's own language, counted in
        # the delivery note — never silent.
        dlang = "te" if re.search(r"[\u0C00-\u0C7F]", narration) else "hi" if re.search(r"[\u0900-\u097F]", narration) else "ta" if re.search(r"[\u0B80-\u0BFF]", narration) else "hi" if lang == "Hindi" else "ta" if lang == "Tamil" else "te" if lang == "Telugu" else "en"
        # v172: the voice gender matches the selected person — the
        # Divi house voice is female, so a male pick uses the male
        # TTS voice with the same lecturer narration settings.
        vgender = str(lec.get("voiceGender") or "female").lower()
        _voices = {("te", "male"): "te-IN-MohanNeural", ("te", "female"): "te-IN-ShrutiNeural",
                   ("hi", "male"): "hi-IN-MadhurNeural", ("hi", "female"): "hi-IN-SwaraNeural",
                   ("ta", "male"): "ta-IN-ValluvarNeural", ("ta", "female"): "ta-IN-PallaviNeural",
                   ("en", "male"): "en-US-AndrewMultilingualNeural", ("en", "female"): "en-US-AvaMultilingualNeural"}
        voice = _voices.get((dlang, vgender), _voices[(dlang, "female")])
        from voicegate import clean_voice_gate
        divi_ok = False
        if dlang in ("en", "te", "hi") and vgender != "male":
            engine_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "engine")
            try:
                proc = subprocess.run([sys.executable, "engine.py", "--text", narration, "--lang", dlang, "--out", audio], cwd=engine_dir, capture_output=True, text=True, timeout=900)
                divi_ok = proc.returncode == 0 and os.path.exists(audio) and os.path.getsize(audio) > 1000
                if divi_ok:
                    gate_ok, gate_metrics = clean_voice_gate(audio)
                    print("lecture clean voice gate step", i, gate_ok, gate_metrics)
                    divi_ok = gate_ok
                if not divi_ok:
                    print("lecture divi failed step", i, proc.returncode)
            except Exception as e:
                print("lecture divi error step", i, type(e).__name__)
        if not divi_ok:
            voice_failed += 1
        try:
            if not divi_ok:
                await _doc.tts(narration, voice, "calm", audio)
                gate_ok, gate_metrics = clean_voice_gate(audio)
                print("lecture fallback clean voice gate step", i, gate_ok, gate_metrics)
                if not gate_ok:
                    raise RuntimeError("clean_voice_gate")
        except Exception as e:
            print("lecture tts failed step", i, type(e).__name__)
            dur = min(12.0, max(3.5, len(narration.split()) / 2.4))
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", f"{dur:.2f}", "-c:a", "libmp3lame", audio], check=True)
        dur = _lec_dur(audio)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-framerate", "1", "-i", frame, "-i", audio, "-t", f"{dur:.2f}", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "96k", "-shortest", seg], check=True)
        segs.append(seg)
    raise_if_cancelled()
    lst = os.path.join(wd, "list.txt")
    open(lst, "w").write("".join(f"file '{s}'\n" for s in segs))
    out = os.path.join(wd, "lecture.mp4")
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", "-movflags", "+faststart", out], capture_output=True, text=True)
    if r.returncode != 0:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", out], check=True)
    # v169: topic-matched BGM when the user asked for it — a soft
    # synthesized pad under the voice (amix normalize=0 so the
    # voice level never ramps).
    if lec.get("bgm"):
        freqs, vol = _lec_bgm_mood(title, steps)
        dur = _lec_dur(out)
        bgm_out = os.path.join(wd, "lecture_bgm.mp4")
        inputs = []
        for f in freqs:
            inputs += ["-f", "lavfi", "-i", f"sine=frequency={f}:sample_rate=44100"]
        fc = "".join(f"[{k + 1}:a]" for k in range(len(freqs))) + f"amix=inputs={len(freqs)}:duration=first:normalize=0,volume={vol}[bg];[0:a][bg]amix=inputs=2:duration=first:normalize=0[aout]"
        rb = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", out] + inputs + ["-filter_complex", fc, "-map", "0:v", "-map", "[aout]", "-t", f"{dur:.2f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", bgm_out], capture_output=True, text=True)
        if rb.returncode == 0 and os.path.exists(bgm_out):
            out = bgm_out
        else:
            print("lecture bgm failed", rb.returncode)
    up = fit_size(out, 23)
    note = "Lecture video ready — captions tho download cheyochu."
    if voice_failed:
        note += f" ({voice_failed} steps ki voice raaledhu, captions unnay.)"
    rr = httpx.post(f"{WORKER}/api/runner/result", params={"job": JOB, "note": note[:290]}, content=open(up, "rb").read(), headers={"x-runner-key": KEY, "content-type": "video/mp4"}, timeout=300)
    print("lecture result upload", rr.status_code)
    if rr.status_code != 200:
        raise RuntimeError(f"Lecture video upload fail ayyindi ({rr.status_code}).")
    mark_result_delivered()


async def voicebatch_job(j, wa, note):
    """v84: voice a whole script's lines on the compute providers —
    the owner's own Kaggle GPU and/or GitHub Actions runners (hybrid
    split + automatic failover in voicecompute.py). Delivers ONE zip
    (<nnn>.mp3 per passed line in global numbering + a merged
    batch.qc.json) through the normal result channel."""
    import io, zipfile
    import voicecompute as vc
    lines = [str(x) for x in (j.get("lines") or [])]
    lang = j.get("lang") or "en"
    kag = j.get("KAGGLE") or {}
    kaggle = vc.KaggleClient(kag["user"], kag["key"]) if kag.get("user") and kag.get("key") else None
    actions = vc.ActionsClient(j.get("GH_TOKEN") or "", repo=j.get("ENGINE_REPO") or vc.ENGINE_REPO,
                               job_tag=JOB) if j.get("GH_TOKEN") else None
    if kaggle is None and actions is None:
        app_state("failed", "Voice compute provider ledu — Setup lo Kaggle connect cheyyi.")
        await note("⚠️ Voice ki compute provider ledu. Setup lo Kaggle connect chesthe GPU meedha fast ga avthundhi; lekunte konchem sepu aagi malli try cheyyi.")
        return
    switch_lines = []

    def on_status(t):
        app_state("running", t)

    def on_switch(t):
        # voicecompute calls this at most once per failed provider;
        # the line is mirrored to the live status immediately and sent
        # as ONE chat message when the batch settles.
        app_state("running", t)
        switch_lines.append(t)

    out = await asyncio.to_thread(vc.run_voice_batch, lines, lang,
                                  kaggle=kaggle, actions=actions,
                                  on_status=on_status, on_switch=on_switch)
    for t in switch_lines:
        await note("🔁 " + t)
    done = out["done"]
    if not done:
        why = "; ".join(f"{k}: {v}" for k, v in list(out["errors"].items())[:2])[:240]
        app_state("failed", f"Voice okka line kuda avvaledu. {why}")
        await note("⚠️ Voice batch fail ayyindhi — okka line kuda avvaledu. Konchem sepu tarvatha malli try cheyyi.")
        return
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for idx in sorted(done):
            zf.writestr(f"{idx:03d}.mp3", done[idx])
        zf.writestr("batch.qc.json", json.dumps({
            "lines": [{"index": i, "ok": i in done, "reason": out["gate_failed"].get(i)}
                      for i in range(1, len(lines) + 1)],
            "switches": out["switches"], "errors": out["errors"],
            "providers": list(out["qc"].keys())}, indent=1))
    note_txt = (f"Voice batch: {len(done)}/{len(lines)} lines ready"
                + (f"; {len(out['gate_failed'])} lines gates pass avvaledu" if out["gate_failed"] else "")
                + (f"; switch {out['switches'][0]['from']} -> {out['switches'][0]['to']} ({out['switches'][0]['reason']})" if out["switches"] else ""))
    rr = httpx.post(f"{WORKER}/api/runner/result", params={"job": JOB, "note": note_txt[:290]},
                    content=buf.getvalue(), headers={"x-runner-key": KEY, "content-type": "application/zip"}, timeout=300)
    print("voicebatch result upload", rr.status_code)
    if rr.status_code == 200:
        mark_result_delivered()
    await note(f"🎙️ {note_txt}. Files History lo unnayi.")


async def videogen_job(j, wa, note):
    """Free AI video generation (Ajju order 2026-11-24): render ONE
    clip from a text prompt with Wan 2.2 TI2V-5B (Apache-2.0 open
    weights) on the owner's own Kaggle GPU — the only model from the
    video's list that fits free infra (see videogen.py's header for
    the per-model verification). The clip returns through the normal
    runner result channel (res:<job>) and a WhatsApp note. Kaggle
    limit/error is reported honestly — no second provider exists for
    video, and accounts are never rotated."""
    import videogen as vg
    prompt = str(j.get("prompt") or "").strip()
    kag = j.get("KAGGLE") or {}
    if not (kag.get("user") and kag.get("key")):
        app_state("failed", "Videogen ki Kaggle connect avvaledu — Setup lo Kaggle connect cheyyi.")
        await note("⚠️ Video generation ki Kaggle GPU connect avvaledu. Setup lo Kaggle connect chesthe nee free GPU meedha render avthundhi.")
        return
    client = vg.KaggleVideogenClient(kag["user"], kag["key"])
    preferred = str(j.get("model") or "").strip() or None

    def on_status(st):
        if st:
            app_state("running", f"Kaggle GPU lo video render avthundhi ({st})…")

    app_state("running", "Kaggle GPU lo video render start ayyindhi…")
    ov = {"model_id": preferred} if preferred else {}
    if j.get("image_b64"):
        ov["image_b64"] = j["image_b64"]  # jan1 pixel i2v: start image
        ov["model_id"] = "wan22-ti2v-5b"
    out = await asyncio.to_thread(
        vg.run_videogen, prompt, kaggle=client,
        cfg_overrides=(ov or None),
        on_status=on_status)
    if not out.get("ok"):
        reason = out.get("reason") or "error"
        detail = str(out.get("detail") or "")[:160]
        app_state("failed", f"Videogen {reason}: {detail}")
        if reason == "limit":
            await note("⚠️ Kaggle GPU limit ayyindhi — video render avvaledu. Konchem sepu tarvatha malli try cheyyi.")
        elif reason == "timeout":
            await note("⚠️ Kaggle chala slow ga undhi (time ayipoyindhi) — video ready avvaledu. Malli try cheyyi.")
        else:
            await note("⚠️ Video render fail ayyindhi. Konchem sepu tarvatha malli try cheyyi.")
        return
    info = out.get("info") or {}
    model_name = (vg.VIDEO_MODEL_BY_ID.get(out.get("model") or "") or {}).get("name") or "Wan 2.2"
    note_txt = (f"AI video ready ({model_name}, {info.get('width', '')}x{info.get('height', '')}, "
                f"render {info.get('render_s', '?')}s on {info.get('gpu', 'Kaggle GPU')})")
    rr = httpx.post(f"{WORKER}/api/runner/result", params={"job": JOB, "note": note_txt[:290]},
                    content=out["mp4"], headers={"x-runner-key": KEY, "content-type": "video/mp4"}, timeout=300)
    print("videogen result upload", rr.status_code)
    if rr.status_code == 200:
        mark_result_delivered()
    await note(f"🎬 {note_txt}. Video History lo undhi.")


async def ytupload_job(j, wa):
    """v113 (WA->YouTube audit #9): the RUNNER leg of a YouTube upload.
    The Worker minted a fresh access token onto the job record; the
    file lives on this side (a WhatsApp media id the runner downloads
    itself, a KV source job, or a remote URL) and can be far bigger
    than the Worker's 24 MB world. Resumable upload in 8 MB chunks;
    progress + the terminal state go to /api/runner/yt (the Worker
    relays progress to WhatsApp at coarse steps and sends the final
    line itself). The token is never printed. Never raises: every
    failure is reported through the yt channel with its stage."""
    token = str(j.get("yt_token") or "")
    meta = j.get("yt_meta") or {}

    def report(payload):
        try:
            httpx.post(f"{WORKER}/api/runner/yt", params={"job": JOB},
                       json=payload, headers={"x-runner-key": KEY}, timeout=30)
        except Exception:
            pass

    def fail(stage, kind, error):
        globals()["_FAILED_POSTED"] = True  # main() must not double-report via the edit channel
        report({"state": "failed", "stage": stage, "kind": kind, "error": str(error)[:200]})

    def err_kind(resp):
        try:
            errs = (resp.json().get("error") or {}).get("errors") or []
            reason = str((errs[0] or {}).get("reason") or "")
        except Exception:
            reason = ""
        return "quota" if ("quota" in reason or "dailyLimit" in reason or "uploadLimit" in reason) else "error"

    def err_msg(resp):
        try:
            return str((resp.json().get("error") or {}).get("message") or "")[:200]
        except Exception:
            return f"HTTP {resp.status_code}"

    try:
        # --- source: get the file onto this disk ---
        path = None
        if j.get("media_id"):
            path = await wa.download_media(str(j["media_id"]), "mp4")
        elif j.get("src_job"):
            r = httpx.get(f"{WORKER}/api/runner/src", params={"job": str(j["src_job"])},
                          headers={"x-runner-key": KEY}, timeout=300)
            if r.status_code != 200:
                return fail("source", "error", f"source video dorakaledu (HTTP {r.status_code})")
            path = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"), f"ytup_{JOB}.mp4")
            with open(path, "wb") as f:
                f.write(r.content)
        elif j.get("video_url"):
            path = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"), f"ytup_{JOB}.mp4")
            with httpx.stream("GET", str(j["video_url"]), timeout=600, follow_redirects=True) as s:
                if s.status_code != 200:
                    return fail("source", "error", f"video URL fetch fail (HTTP {s.status_code})")
                with open(path, "wb") as f:
                    for chunk in s.iter_bytes(1 << 20):
                        f.write(chunk)
        if not path or not os.path.exists(path):
            return fail("source", "error", "video source dorakaledu")
        size = os.path.getsize(path)
        if size <= 0:
            return fail("source", "error", "video file empty ga undhi")
        if not token:
            return fail("session", "expired", "YouTube token raledhu — reconnect kavali")

        # --- resumable session ---
        body = {"snippet": {"title": str(meta.get("title") or "Julie video")[:100],
                            "description": str(meta.get("description") or "")[:5000],
                            "tags": [str(t) for t in (meta.get("tags") or [])][:15],
                            "categoryId": "22"},
                "status": {"privacyStatus": str(meta.get("privacy") or "unlisted"),
                           "selfDeclaredMadeForKids": False}}
        init = httpx.post("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
                          headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8",
                                   "X-Upload-Content-Length": str(size), "X-Upload-Content-Type": "video/mp4"},
                          json=body, timeout=120)
        if init.status_code not in (200, 201) or not init.headers.get("location"):
            return fail("session", err_kind(init), err_msg(init) or "session start avvaledu")
        session = init.headers["location"]
        report({"state": "progress", "pct": 0})

        # --- chunked transfer ---
        CH = 8 * 1024 * 1024
        offset = 0
        with open(path, "rb") as f:
            while offset < size:
                f.seek(offset)
                chunk = f.read(min(CH, size - offset))
                if not chunk:
                    break
                r = httpx.put(session, content=chunk,
                              headers={"Content-Type": "video/mp4", "Content-Length": str(len(chunk)),
                                       "Content-Range": f"bytes {offset}-{offset + len(chunk) - 1}/{size}"},
                              timeout=600)
                if r.status_code in (200, 201):
                    try:
                        vid = str((r.json() or {}).get("id") or "")
                    except Exception:
                        vid = ""
                    if not vid:
                        return fail("transfer", "error", "YouTube video id ivvaledu")
                    globals()["_FAILED_POSTED"] = True  # terminal state is ours; main() stays silent
                    report({"state": "done", "videoId": vid})
                    return
                if r.status_code == 308:
                    offset += len(chunk)
                    report({"state": "progress", "pct": int(offset * 100 / size)})
                    continue
                return fail("transfer", err_kind(r), err_msg(r))
        return fail("transfer", "error", "upload madhyalo aagipoyindhi")
    except Exception as e:
        return fail("transfer", "error", str(e)[:200])



async def template_job(j, wa, note):
    """Template-brain order (Ajju Dec 21): topic-only motion-graphics
    order — Julie selects the presentation concept + per-beat Kanika
    features herself from template_registry, writes a casual script,
    synthesizes Alia (te_alia 1.2, never substitute) runner-native,
    renders the concept engine, uploads. Held NEVER picks refused."""
    import hashlib
    brief = str(j.get("brief") or "")
    user_prompt = str(j.get("user_prompt") or "")
    import template_registry as treg
    held = treg.held_hit(user_prompt)
    print("template held check", held, flush=True)
    if held:
        app_state("failed", f"Adhi cheyyalenu — {held} held/never list lo undhi. "
                            "Original motion-graphics style lo chestha, topic cheppu.")
        return
    m_topic = re.search(r"^topic:\s*(.+)$", brief, re.I | re.M)
    topic = (m_topic.group(1).strip() if m_topic else user_prompt[:120]).strip()
    m_concept = re.search(r"CONCEPT:([a-z_]+)", brief)
    m_last = re.search(r"LASTCONCEPT:([a-z_]+)", brief)
    concept = treg.pick_concept(topic, brief,
                                last_concept=m_last.group(1) if m_last else "",
                                named=m_concept.group(1) if m_concept and m_concept.group(1) != "auto" else "")
    picks = treg.pick_beat_features(brief + " " + user_prompt)
    variant = treg.layout_variant(topic)
    print("template concept", concept, "variant", variant, "picks", picks, flush=True)
    app_state("running", f"Motion-graphics concept nene select chesa: {concept} "
                         f"(layout {variant}) — script + Alia voice start")
    # Casual script (tastefix Dec 21): fast brain route + repair
    # re-prompt + topic gate in engines/template_script. Generic
    # fallback NEVER delivered as success (Ajju: boring) — script
    # failure fails the job honestly, no render, no upload.
    print("template script start", flush=True)
    from engines.template_script import write_script, ScriptFailed
    try:
        title, lines = write_script(topic, user_prompt)
    except ScriptFailed as e:
        print("template script FAILED:", str(e)[:200], flush=True)
        app_state("failed", "Script brain ippudu respond avvatledhu — "
                            "generic boring video pampanu, malli order "
                            f"cheyyi. ({str(e)[:120]})")
        return
    wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"), f"template_{JOB}")
    os.makedirs(wd, exist_ok=True)
    from engines.alia_voice import synth as alia_synth
    voice, beats, total = alia_synth([x["tts"] for x in lines],
                                     os.path.join(wd, "vo"), speed=1.2)
    for b, x in zip(beats, lines):
        b["caption"] = x["caption"]
    app_state("running", f"Alia voice ready ({total:.0f}s) — {concept} render start")
    from engines.present_concepts import render as concept_render
    out_path = os.path.join(wd, f"template-{concept}.mp4")
    concept_render(concept, title, beats, total, voice, out_path)
    sha = hashlib.sha256(open(out_path, "rb").read()).hexdigest()[:16]
    up = fit_size(out_path, 23)
    note_txt = (f"Template brain: concept={concept} variant={variant} "
                f"picks={','.join(picks)} voice=Alia te_alia 1.2 "
                f"captions<=4words script=topic-casual-gated sha256:{sha}")[:290]
    _body = open(up, "rb").read()
    rr = None
    for _try in range(4):  # cache facade chunk 503s are transient
        rr = httpx.post(f"{WORKER}/api/runner/result",
                        params={"job": JOB, "name": f"template-{concept}",
                                "note": note_txt},
                        content=_body,
                        headers={"x-runner-key": KEY, "content-type": "video/mp4"},
                        timeout=300)
        if rr.status_code == 200:
            break
        print("template upload retry", _try, rr.status_code, flush=True)
        time.sleep(10)
    print("template upload", rr.status_code, note_txt, flush=True)
    if rr.status_code != 200:
        app_state("failed", f"Render ready ayyindi kaani upload fail ({rr.status_code}).")
        return
    mark_result_delivered()
    app_state("done", f"Motion-graphics video ready — concept {concept}, Alia voice tho. "
                      f"Script: {' | '.join(x['caption'] for x in lines)}"[:290])
    to = str(j.get("to") or "")
    if re.fullmatch(r"\d{7,15}", to):
        try:
            await wa.send_text(to, f"Motion-graphics video ready ({concept} concept, Alia voice) — app History lo undhi.")
        except Exception:
            pass



async def realmodel_job(j, wa, note):
    """Real-model cartoon (Ajju Dec 25-26): REALMODEL:on stamp ->
    engines/real_model_cartoon, real CC0 GLB models, sheet first
    note, then video upload. Coded boxes never."""
    import hashlib
    wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"),
                      f"realmodel_{JOB}")
    os.makedirs(wd, exist_ok=True)
    app_state("running", "Real models tho cartoon short start — "
                         "sheet mundhu thayaru chesthunna")
    from engines.real_model_cartoon import render_sheet_and_video
    try:
        sheet_path, out_path = render_sheet_and_video(wd)
    except Exception as e:
        app_state("failed", f"Real-model render fail: {str(e)[:200]}")
        return
    sha = hashlib.sha256(open(out_path, "rb").read()).hexdigest()[:16]
    up = fit_size(out_path, 23)
    note_txt = (f"Real-model cartoon: Mint CC0 galleon+captain+sailor, "
                f"sheet-first, characters static, sha256:{sha}")[:290]
    rr = httpx.post(f"{WORKER}/api/runner/result",
                    params={"job": JOB, "name": "real-model-cartoon",
                            "note": note_txt},
                    content=open(up, "rb").read(),
                    headers={"x-runner-key": KEY,
                             "content-type": "video/mp4"}, timeout=300)
    print("realmodel upload", rr.status_code, note_txt, flush=True)
    if rr.status_code != 200:
        app_state("failed", f"Render ready, upload fail ({rr.status_code}).")
        return
    mark_result_delivered()
    app_state("done", "Real-model cartoon short ready — sheet + video, "
                      "characters static (rig ledhu).")

async def samecode_job(j, wa, note):
    # dec26 dory-v2: the sandbox holds segment/silent intermediates
    # (100s of MB) — left behind, repeat jobs filled the 512MB
    # /tmp tmpfs and the next render died "No space left on
    # device" (builder SQLITE_FULL too). Always remove it; the
    # delivered mp4 is already uploaded by then, and the failure
    # tail is printed before cleanup.
    try:
        await _samecode_job_run(j, wa, note)
    finally:
        import shutil
        wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"),
                          f"samecode_{JOB}")
        shutil.rmtree(wd, ignore_errors=True)


async def _samecode_job_run(j, wa, note):
    """Same-code order (Ajju Dec 21): user attached code zip + run
    as-is. Download staged bundle, safe-extract, static-scan
    (network exfil / secrets / shell abuse rejected; PIL/numpy/
    ffmpeg + ClipUtils TTS allowed), run vo_gen.py then render.py
    (or run_all.py) in a secret-free child env with limits, upload
    every new output mp4 via runner/result. No invented edit, no
    spec/footage gate — the user's code IS the job."""
    import hashlib
    import usercode
    brief = str(j.get("brief") or "")
    file_id = (j.get("user_code") or {}).get("file") or \
        usercode.detect_user_code(brief, j.get("user_prompt") or "")
    if not file_id:
        app_state("failed", "Same-code bundle id brief lo ledu — code run cheyyalenu.")
        return
    app_state("running", "Nee code download chesi as-it-is run chesthunna — render start")
    r = httpx.get(f"{WORKER}/api/runner/staged", params={"job": JOB, "file": file_id},
                  headers={"x-runner-key": KEY}, timeout=120)
    if r.status_code != 200 or not r.content:
        app_state("failed", f"Attached code bundle dorakaledu (runner/staged {r.status_code}).")
        return
    wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"), f"samecode_{JOB}")
    os.makedirs(wd, exist_ok=True)
    zpath = os.path.join(wd, "bundle.zip")
    open(zpath, "wb").write(r.content)
    print("samecode bundle bytes", len(r.content), flush=True)
    root = os.path.join(wd, "bundle")
    problems = usercode.safe_extract(zpath, root)
    if problems:
        app_state("failed", "Code bundle safe kaadhu — run cheyyaledhu: " + "; ".join(problems)[:220])
        return
    res = usercode.run_bundle(root, timeout_s=2700)
    print("samecode entries", res["entries"], "outputs", len(res["outputs"]),
          "problems", res["problems"], flush=True)
    print((res["tail"] or "")[-2500:], flush=True)
    if not res["ok"]:
        app_state("failed", "Code run fail ayyindi: " +
                  ("; ".join(res["problems"]) + " " + (res["tail"] or "")[-150:])[:260])
        return
    delivered = []
    for i, path in enumerate(res["outputs"]):
        name = re.sub(r"[^a-z0-9-]", "", os.path.splitext(os.path.basename(path))[0].lower())[:60]
        sha = hashlib.sha256(open(path, "rb").read()).hexdigest()[:16]
        up = fit_size(path, 23)
        rr = None
        for _try in range(3):
            rr = httpx.post(f"{WORKER}/api/runner/result",
                            params={"job": JOB, "name": name,
                                    "note": f"Same-code output {i+1}/{len(res['outputs'])}: {name}.mp4 sha256:{sha} — nee code as-it-is run chesa."[:290]},
                            content=open(up, "rb").read(),
                            headers={"x-runner-key": KEY, "content-type": "video/mp4"}, timeout=300)
            if rr.status_code == 200:
                break
            time.sleep(20)
        print("samecode upload", name, rr.status_code, sha, flush=True)
        if rr.status_code == 200:
            delivered.append(name); mark_result_delivered()
        app_state("running", f"Render {i+1}/{len(res['outputs'])} ready — {name}")
    if not delivered:
        app_state("failed", "Code outputs ready ayyayi kaani upload fail ayyindi."); return
    app_state("done", f"Same-code {len(delivered)} videos ready: {', '.join(delivered)}")
    to = str(j.get("to") or "")
    if re.fullmatch(r"\d{7,15}", to):
        try:
            await wa.send_text(to, f"Same-code {len(delivered)} videos ready — app History lo unnayi: {', '.join(delivered)}")
        except Exception:
            pass


async def blueprint_job(j, wa, note):
    """Blueprint360 order (2027-01-02): dispatch BEFORE teardown/
    templates. Jet-engine builder wired (engines/blueprint_jet);
    any other blueprint subject fails closed with the exact wall —
    never falls through to generic create, never fakes a video."""
    import asyncio as _aio, hashlib as _hl
    text = (str(j.get("brief") or "") + " " + str(j.get("user_prompt") or "")).lower()
    if "jet" not in text:
        app_state("failed", "Blueprint360: jet engine builder matrame wired undhi — ee subject builder inka ledhu, generic video ivvanu.")
        return
    wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"),
                      f"blueprint_{JOB}")
    os.makedirs(wd, exist_ok=True)
    app_state("working", "Blueprint jet engine render start — camera part daggaraki move ayyi pause chesi explain chesthundhi, captions levu")
    try:
        from engines.blueprint_jet import render as _bp_render
        res = await _aio.to_thread(_bp_render, wd)
    except Exception as e:
        app_state("failed", f"Blueprint jet render fail — fake video ivvanu: {str(e)[:230]}")
        return
    mp4, qc = res["mp4"], res["qc"]
    print("blueprint qc", qc, "beats", res["beat_durs"], flush=True)
    up = fit_size(mp4, 23)
    sha = _hl.sha256(open(up, "rb").read()).hexdigest()[:16]
    rr = httpx.post(f"{WORKER}/api/runner/result",
        params={"job": JOB, "name": "blueprint-jet",
                "note": (f"Blueprint jet engine ready: {qc['width']}x{qc['height']} "
                         f"{qc['duration_s']}s voice {res['voice']} no captions "
                         f"camera move+pause sha256:{sha}")[:290]},
        content=open(up, "rb").read(),
        headers={"x-runner-key": KEY, "content-type": "video/mp4"},
        timeout=300)
    print("blueprint upload", rr.status_code, sha, flush=True)
    if rr.status_code != 200:
        app_state("failed", f"Blueprint video ready kaani upload fail ({rr.status_code}).")
        return
    mark_result_delivered()
    app_state("done", f"Blueprint jet engine video ready — {qc['duration_s']}s, 1920x1080, voice tho, captions levu")

async def teardown_job(j, wa, note):
    """Teardown/size order (2026-12-30): dispatch BEFORE templates/
    generic create. Builds manifest + validates gates in code
    (engines/teardown_dispatch). Fail-closed with exact blocked
    legs — never falls through to generic create, never fakes a
    video. Render engine plugs in only when validation passes."""
    import json as _json
    from engines.teardown_dispatch import build_manifest, validate_manifest
    wd = os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"),
                      f"teardown_{JOB}")
    os.makedirs(wd, exist_ok=True)
    # Concept-builder leg (2027-01-01): engine/appliance explainer
    # order -> checklist/reference plan -> module (generated or
    # existing hand module) -> QC stills -> QC verdict. QC stills
    # are not delivery; no fake video, exact owed legs reported.
    # Generated concepts only: Stirling/Archimedes hand modules
    # fall through to the GitHub parallel-chunk video leg below.
    from engines.concept_builder import SPECS as _CSPECS
    from engines.concept_builder import parse_concept as _pc
    from engines.concept_builder import run_concept
    if _pc(j.get("brief") or "") in _CSPECS:
        import asyncio as _aio
        res = await _aio.to_thread(run_concept, j.get("brief") or "", wd)
        print("concept leg", res["plan"].get("concept"), "ok", res["ok"],
              "pngs", res.get("pngs"), "qc", res.get("qc_failures"),
              flush=True)
        if not res["ok"]:
            app_state("failed", "Concept 3D QC fail — fake video ivvanu: "
                      + "; ".join(res.get("qc_failures")
                                  or res.get("blockers") or [])[:240])
            return
        # QC stills pass -> automatic HD video leg (2027-01-01):
        # generated blend -> GitHub parallel chunks -> CRF16 -> QC.
        from engines import gh_render as _gh2
        _concept2 = res["plan"]["concept"]
        _blend = os.path.join(wd, _concept2 + ".blend")
        _st = _gh2.status()
        if not _st["ready"]:
            app_state("failed", "Quality lock: %s QC stills pass, "
                      "HD video render leg wall: %s"
                      % (_concept2, _st["wall"][:200])); return
        app_state("working", f"{_concept2} HD render start — "
                  "GitHub parallel chunks, QC gate tarvatha delivery")
        _r = await _aio.to_thread(
            _gh2.render_blend, _blend, _concept2, wd, 288,
            lambda t: print("gh_render:", t, flush=True))
        if not _r.get("ok"):
            app_state("failed", "HD render fail ("
                      + str(_r.get("stage")) + "): "
                      + str(_r.get("wall"))[:230]); return
        import hashlib as _hl2
        _mp4 = _r["mp4"]; _qc = _r["qc"]
        _sha = _hl2.sha256(open(_mp4, "rb").read()).hexdigest()[:16]
        _rr = httpx.post(f"{WORKER}/api/runner/result",
            params={"job": JOB, "name": f"{_concept2}-hd",
                    "note": (f"{_concept2} HD ready: {_qc['width']}x"
                             f"{_qc['height']} {_qc['frames']}f "
                             f"{_qc['duration_s']}s CRF16 QC pass "
                             f"gh-run:{_r['run_id']} sha256:{_sha}")[:290]},
            content=open(_mp4, "rb").read(),
            headers={"x-runner-key": KEY,
                     "content-type": "video/mp4"}, timeout=300)
        print("gh_render upload", _rr.status_code, _sha, _qc,
              flush=True)
        if _rr.status_code != 200:
            app_state("failed", "HD video ready kaani upload fail "
                      f"({_rr.status_code})."); return
        mark_result_delivered()
        app_state("done", f"{_concept2} HD video ready — "
                  f"{_qc['frames']} frames, QC pass, silent "
                  "(voice secondary)")
        return
    from engines.teardown_render import status as _rs
    from engines.teardown_dispatch import parse_heroes as _ph
    from engines import gh_render as _gh
    _heroes = _ph(j.get("brief") or "")
    # GitHub parallel-chunk leg (proven Stirling Jan01): only probed
    # for concept heroes with a vendored build module.
    _gh_ready = bool(_heroes) and all(h in _gh.CONCEPTS for h in _heroes) \
        and _gh.status()["ready"]
    manifest = build_manifest(j.get("brief") or "", legs={
        "render_kaggle": _rs()["ready"], "render_gh": _gh_ready,
        "assets": True,
        "voice": os.environ.get("JULIE_VOICE_EAR_OK") == "1"})
    with open(os.path.join(wd, "manifest.json"), "w") as f:
        _json.dump(manifest, f, indent=1)
    problems = validate_manifest(manifest)
    print("teardown manifest heroes",
          [h["name"] for h in manifest["heroes"]],
          "blockers", len(problems), flush=True)
    if problems:
        app_state("failed", "Size/teardown video inka ready kaadhu — "
                  + "; ".join(problems[:4])[:260])
        return
    # Concept hero (Stirling/Archimedes): automatic GitHub parallel
    # chunks -> CRF16 HD -> QC gate (engines/gh_render, proven
    # Jan01 run 53128238702). Voice secondary: silent HD ships.
    _names = [h["name"] for h in manifest["heroes"]]
    if _names and all(n in _gh.CONCEPTS for n in _names):
        import asyncio as _aio, hashlib as _hl
        if len(_names) > 1:
            app_state("failed", "Okka order lo okka engine concept "
                      "matrame — split cheyu, partial fake ivvanu")
            return
        _concept = _names[0]
        app_state("working", f"{_concept} HD render start — GitHub "
                  "parallel chunks, QC gate tarvatha delivery")
        _r = await _aio.to_thread(
            _gh.render_concept, _concept, wd,
            lambda t: print("gh_render:", t, flush=True))
        if not _r.get("ok"):
            app_state("failed", "HD render fail ("
                      + str(_r.get("stage")) + "): "
                      + str(_r.get("wall"))[:230]); return
        _mp4 = _r["mp4"]
        _sha = _hl.sha256(open(_mp4, "rb").read()).hexdigest()[:16]
        _qc = _r["qc"]
        _rr = httpx.post(f"{WORKER}/api/runner/result",
            params={"job": JOB, "name": f"{_concept}-hd",
                    "note": (f"{_concept} HD ready: {_qc['width']}x"
                             f"{_qc['height']} {_qc['frames']}f "
                             f"{_qc['duration_s']}s CRF16 QC pass "
                             f"gh-run:{_r['run_id']} sha256:{_sha}")[:290]},
            content=open(_mp4, "rb").read(),
            headers={"x-runner-key": KEY,
                     "content-type": "video/mp4"}, timeout=300)
        print("gh_render upload", _rr.status_code, _sha, _qc,
              flush=True)
        if _rr.status_code != 200:
            app_state("failed", "HD video ready kaani upload fail "
                      f"({_rr.status_code})."); return
        mark_result_delivered()
        app_state("done", f"{_concept} HD video ready — "
                  f"{_qc['frames']} frames, QC pass, silent "
                  "(voice secondary)")
        return
    from engines.teardown_render import render_sheet, qc_dims, FRAMES
    import asyncio as _aio, hashlib
    want = {h["name"] for h in manifest["heroes"]}
    frames, covered = [], set()
    for fr, hs in FRAMES.items():  # fewest frames covering heroes
        if want - covered and set(hs) & (want - covered):
            frames.append(fr); covered |= set(hs)
    r = await _aio.to_thread(render_sheet, wd, frames or None)
    qc = qc_dims(r.get("audit"), [h["name"] for h in manifest["heroes"]])
    if not r.get("ok") or not all(v.get("pass") for v in qc.values() if isinstance(v, dict)):
        app_state("failed", "Render/QC fail — fake video ivvanu: " + str(r.get("wall") or qc)[:240]); return
    # QUALITY LOCK Ajju 2027-01-01: slideshow/low delivery BANNED.
    # Sheet frames are QC only; delivery needs finalized assets +
    # orbit camera + >=1280x720 samples>=64 denoise (GPU route).
    app_state("failed", "Quality lock: slideshow/low video ivvanu — finalized assets orbit full-quality render kaavali (GPU route pending)"); return
    # Silent video (voice secondary, Ajju Dec31): frames -> mp4 -> upload
    pngs = [os.path.join(wd, x) for x in (r.get("pngs") or [])]
    lst = os.path.join(wd, "frames.txt")
    with open(lst, "w") as f:
        for x in pngs: f.write(f"file '{x}'\nduration 4\n")
        if pngs: f.write(f"file '{pngs[-1]}'\n")
    mp4 = os.path.join(wd, "size-3d.mp4")
    pr = await _aio.create_subprocess_exec("ffmpeg","-y","-f","concat","-safe","0","-i",lst,
        "-vf","scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p",
        "-c:v","libx264","-crf","18",mp4, stdout=_aio.subprocess.DEVNULL, stderr=_aio.subprocess.DEVNULL)
    await pr.wait()
    if not os.path.isfile(mp4):
        app_state("failed", "Frames ready kaani video assembly fail — fake ivvanu"); return
    sha = hashlib.sha256(open(mp4,"rb").read()).hexdigest()[:16]
    rr = httpx.post(f"{WORKER}/api/runner/result", params={"job": JOB, "name": "size-3d",
        "note": f"3D size video ready (silent, voice secondary): {len(pngs)} frames QC pass sha256:{sha}"[:290]},
        content=open(mp4,"rb").read(), headers={"x-runner-key": KEY, "content-type": "video/mp4"}, timeout=300)
    print("teardown upload", rr.status_code, sha, qc, flush=True)
    if rr.status_code != 200:
        app_state("failed", f"3D video ready kaani upload fail ({rr.status_code})."); return
    mark_result_delivered()
    app_state("done", f"3D size video ready — {len(pngs)} frames, QC pass, silent (voice secondary)")

async def _run_job(j):
    import whatsapp as wa, autoedit  # import after env is set (config reads env)
    to = j["to"]
    print("job mode", j.get("mode"), "cancelled", bool(j.get("cancelled")), "brief_head", str(j.get("brief") or "")[:220].replace("\n"," | "), flush=True)
    # v99: the job was stopped before this runner even started (the
    # flag rides the /job record) — report cancelled and send nothing.
    if j.get("cancelled"):
        app_state("cancelled", "User stop chepparu — video cancel chesa.")
        return
    # v113: a YouTube upload leg — fully self-contained (its own
    # Worker channel), never touches the edit state machinery.
    if j.get("mode") == "ytupload":
        return await ytupload_job(j, wa)

    async def note(t):
        # v99 (WA discipline): progress sends are gated on the job NOT
        # being cancelled, checked at SEND time — not when the stage
        # was queued. A cancelled job goes silent AND halts here:
        # raising unwinds the engine at its stage boundary, so no
        # further progress, result or delivery can follow a stop.
        if job_cancelled():
            raise JobCancelled()
        await wa.send_text(to, t)

    try:
        if j.get("mode") == "lecture":
            return await lecture_job(j)
        if j.get("mode") == "voicebatch":
            return await voicebatch_job(j, wa, note)
        if j.get("mode") == "videogen":
            return await videogen_job(j, wa, note)
        if j.get("mode") == "edit_create":
            return await edit_create_job(j, wa, note)
        if j.get("mode") == "create" and (
                (j.get("user_code") or {}).get("file")
                or __import__("usercode").detect_user_code(
                    j.get("brief") or "", j.get("user_prompt") or "")):
            return await samecode_job(j, wa, note)
        if j.get("mode") == "create" and "REALMODEL:on" in str(j.get("brief") or ""):
            return await realmodel_job(j, wa, note)
        if j.get("mode") == "create" and "BLUEPRINT360:on" in str(j.get("brief") or ""):
            return await blueprint_job(j, wa, note)
        if j.get("mode") == "create" and (
                __import__("engines.teardown_dispatch", fromlist=["x"]
                           ).is_teardown_order(j.get("brief") or "")
                or __import__("engines.concept_builder", fromlist=["x"]
                              ).is_concept_order(j.get("brief") or "")):
            return await teardown_job(j, wa, note)
        if j.get("mode") == "create" and "TEMPLATES:on" in str(j.get("brief") or ""):
            return await template_job(j, wa, note)
        if j.get("mode") == "create":
            return await create_job(j, wa, note)
        if j.get("app"):
            return await app_edit_job(j, wa)
    except JobCancelled:
        # v99: a user stop is not a failure — no failed post, no WA
        # failure text. Settle the job as cancelled and finish clean.
        app_state("cancelled", "User stop chepparu — video cancel chesa.")
        return
    try:
        src = await wa.download_media(j["media_id"], "mp4")
        res = await autoedit.auto_edit(src, j["instruction"] + EDIT_PIPELINE + HARK_PIPELINE + HARK_LONG_PIPELINE + HARK_PROCESS + THEORY + HARK_BEHAVIOUR + HARK_AESTHETIC + HARK_NEAT + HARK_DIRECTOR, notify=note)
        size = os.path.getsize(res["path"]) / 1e6
        if size > 15.5:
            out = res["path"].replace(".mp4", "_wa.mp4")
            p = await asyncio.create_subprocess_exec("ffmpeg", "-y", "-i", res["path"], "-c:v", "libx264", "-b:v", "1800k",
                                                     "-c:a", "aac", "-b:a", "96k", out, stdout=asyncio.subprocess.DEVNULL,
                                                     stderr=asyncio.subprocess.DEVNULL)
            await p.wait(); res["path"] = out
        qa = "QA ✅" if res["review"].get("ok") else "QA note: " + "; ".join(res["review"].get("issues", [])[:2])
        try:
            up = fit_size(res["path"], 23)
            rr = httpx.post(f"{WORKER}/api/runner/result", params={"job": JOB, "note": f"{res.get('summary', '')[:200]}"[:290]}, content=open(up, "rb").read(), headers={"x-runner-key": KEY, "content-type": "video/mp4"}, timeout=300)
            print("result upload", rr.status_code)
            if rr.status_code == 200:
                mark_result_delivered()  # v78: delivered is terminal
        except Exception as e:
            print("result upload failed", str(e)[:200])
        # v78: the WhatsApp copy is best-effort once the result is in —
        # a WA failure (e.g. 413 on a long video) must never fail a
        # delivered job.
        try:
            await wa.send_media(to, res["path"], "video", caption=f"✨ Edit ready! {res['summary'][:300]}\n{qa}")
        except Exception as e:
            print("wa send_media failed (post-result, non-fatal):", str(e)[:200])
    except JobCancelled:
        # v99: user stop — settle as cancelled, no failure text.
        app_state("cancelled", "User stop chepparu — video cancel chesa.")
        return
    except Exception as e:
        await wa.send_text(to, f"⚠️ Edit fail ayyindi: {str(e)[:300]}. Instruction konchem marchi malli try cheyyandi.")
        raise

_STAGE_PCT = (("script ready", 35), ("codegen", 20), ("voice ready", 55), ("rendering", 80), ("download", 15), ("edit plan", 35), ("voice", 45), ("render", 75), ("export", 90), ("upload", 95), ("plan", 30))
def _pct_for(state, note):
    # v67 (Ajju): live progress % in the app — mapped from the REAL stage
    # the runner reports, never invented. Unknown stage -> None (the app
    # keeps the last real %). Done is always 100.
    if state == "done": return 100
    if state != "running": return None
    t = (note or "").lower()
    for k, v in _STAGE_PCT:
        if k in t: return v
    return None

_FAILED_POSTED = False  # v75: main()'s reporting guarantee fires at most once
# v78: set the moment a result post lands (HTTP 200 from /api/runner/result).
# A delivered video is TERMINAL: job 7aee5d2a (2026-11-13) rendered all 7
# chapters and its result uploaded fine, then the WhatsApp send_media of
# the 108 MB file threw HTTP 413, create_job's except posted
# state=failed, and the Worker flipped the delivered History entry to
# failed AND refunded the full 1.4M charge for a downloadable video.
# After delivery, failures are local log lines — never state posts.
_RESULT_DELIVERED = False


def mark_result_delivered():
    global _RESULT_DELIVERED
    _RESULT_DELIVERED = True


def app_state(state, note=""):
    global _FAILED_POSTED
    if state == "failed" and _RESULT_DELIVERED:
        print("app_state: failure AFTER result delivery — job stays done, "
              f"not reporting failed ({note[:150]})")
        return
    if state == "failed":
        _FAILED_POSTED = True
    try:
        httpx.post(f"{WORKER}/api/runner/state", params={"job": JOB}, json={"state": state, "note": note[:300], "pct": _pct_for(state, note)},
                   headers={"x-runner-key": KEY}, timeout=20)
    except Exception as e:
        print("state post failed", type(e).__name__)


# v99 (WA discipline): user STOP. The Worker records the stop on the
# job (cancel:<job>); the flag rides the amendments poll the runner
# already makes at engine checkpoints. Once seen it is latched here:
# every progress send is gated on it AT SEND TIME (see _run_job's
# note), the engines halt at their next notify/checkpoint via
# JobCancelled, and nothing further is delivered. 2026-11-16: a job
# Ajju stopped twice on WhatsApp rendered on and delivered, because
# no cancel state existed anywhere in the system.
class JobCancelled(Exception):
    pass


_CANCEL = {"seen": False, "at": 0.0}


def job_cancelled(force=False):
    """True once the Worker says this job was stopped. Latched; the
    poll is throttled to one Worker read per 10 s unless forced."""
    if _CANCEL["seen"]:
        return True
    now = time.monotonic()
    if force or now - _CANCEL["at"] > 10:
        _CANCEL["at"] = now
        try:
            r = httpx.get(f"{WORKER}/api/runner/amendments",
                          params={"job": JOB},
                          headers={"x-runner-key": KEY}, timeout=6)
            if r.status_code == 200 and r.json().get("cancelled"):
                _CANCEL["seen"] = True
        except Exception:
            pass
    return _CANCEL["seen"]


def raise_if_cancelled():
    if job_cancelled(force=True):
        raise JobCancelled()


def upload_artifacts(wd):
    """v79 (FIX 1/4/5): upload the video's contract artifacts —
    prompt_spec.json, footage.json, compliance_report.json and the
    saved project.json — to the Worker (runner/artifacts route), so
    they are retrievable with the result and Blind can review from
    them. Best-effort per file; a missing file is skipped, never
    fatal (delivery already happened)."""
    if not wd:
        return
    for name in ("prompt_spec.json", "footage.json",
                 "compliance_report.json", "project.json"):
        p = os.path.join(str(wd), name)
        try:
            if not os.path.exists(p):
                continue
            with open(p, encoding="utf-8") as f:
                content = f.read()
            r = httpx.post(f"{WORKER}/api/runner/artifacts",
                           params={"job": JOB},
                           json={"name": name, "content": content},
                           headers={"x-runner-key": KEY}, timeout=60)
            print("artifact upload", name, r.status_code)
        except Exception as e:
            print("artifact upload failed", name, str(e)[:120])


def fetch_source(j) -> str:
    """App edit source: an upload kept by the Worker, or a link (Google Drive / YouTube / direct URL)."""
    import re, subprocess
    d = os.environ["DATA_DIR"]; out = os.path.join(d, f"in_{JOB}.mp4")
    if j.get("src") == "upload":
        r = httpx.get(f"{WORKER}/api/runner/src", params={"job": JOB}, headers={"x-runner-key": KEY}, timeout=120)
        r.raise_for_status(); open(out, "wb").write(r.content); return out
    url = j["video_url"]
    m = re.search(r"drive\.google\.com/(?:file/d/|open\?id=|uc\?(?:export=download&)?id=)([\w-]{20,})", url)
    if m:
        url = f"https://drive.usercontent.google.com/download?id={m.group(1)}&export=download&confirm=t"
    if re.search(r"(youtube\.com|youtu\.be|instagram\.com|facebook\.com|fb\.watch|x\.com|twitter\.com|vimeo\.com)/", url):
        p = subprocess.run(["yt-dlp", "-q", "--no-playlist", "-f", "bv*[height<=1080]+ba/b[height<=1080]/b", "--merge-output-format", "mp4",
                            "--max-filesize", "1500M", "-o", out, url], capture_output=True, text=True, timeout=1200)
        if p.returncode != 0 or not os.path.exists(out):
            raise RuntimeError("Link nunchi video download avvaledu (private/blocked kavachu). Public link leda direct file link ivvandi. " + p.stderr.strip()[-160:])
        return out
    with httpx.stream("GET", url, follow_redirects=True, timeout=600) as r:
        r.raise_for_status()
        ct = r.headers.get("content-type", "")
        if "text/html" in ct:
            raise RuntimeError("Aa link video file kaadu (web page vachindi). Drive lo 'Anyone with the link' share cheyyandi, leda direct .mp4 link ivvandi.")
        n = 0
        with open(out, "wb") as f:
            for ch in r.iter_bytes(1 << 20):
                n += len(ch)
                if n > 1500 * 1024 * 1024:
                    raise RuntimeError("Video 1.5 GB kante pedda ga undi.")
                f.write(ch)
    return out


def fit_size(path, limit_mb):
    """Re-encode so the file is under limit_mb — by BITRATE ONLY.

    PROOF-FIX (partial-render canvas): the old filter
    `scale='min(1080,iw)':-2` silently downscaled every 1920x1080
    film over the size cap to 1080x608 (the proof audit's delivered
    copies). The fitted copy now keeps the job's native canvas —
    a size fit must never change the frame the job was made at."""
    import subprocess, json as _j
    if os.path.getsize(path) / 1e6 <= limit_mb:
        return path
    dur = float(_j.loads(subprocess.run(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", path], capture_output=True, text=True).stdout)["format"]["duration"])
    kbps = max(250, int(limit_mb * 8000 * 0.92 / max(dur, 1)) - 96)
    out = path.replace(".mp4", f"_{int(limit_mb)}mb.mp4")
    # dec26 ling33: uncapped x264 threads at 1080x1920 OOM-SIGKILLed
    # the fit encode under parallel load and crashed the whole job
    # after a successful render. Cap threads, retry leaner once,
    # and fall back to the original file rather than losing a
    # finished render to a size-fit failure.
    for threads, preset in (("2", "veryfast"), ("1", "ultrafast")):
        try:
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-c:v", "libx264", "-preset", preset,
                            "-threads", threads,
                            "-b:v", f"{kbps}k", "-maxrate", f"{int(kbps*1.2)}k", "-bufsize", f"{kbps*2}k", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", out], check=True)
            if os.path.exists(out) and os.path.getsize(out) > 100000:
                return out
        except Exception as e:
            print(f"fit_size {preset}/t{threads} fail: {e}", flush=True)
    print("fit_size: delivering original (fit encode failed)", flush=True)
    return path


# R26: Tab's 8-step editing method as a checklist, applied to every edit job
# instruction (app edits + WhatsApp edits). R36 (2026-11-09): Hark's own short
# method is NOW documented (~/workspace/styles/HARK-SHORT-METHOD.md, given by
# Hark himself) and wired in as HARK_PIPELINE below — per-topic sources,
# per-topic effects/transitions/mood, 7 checks + not-ready rule, work order.
# Tab 8-step stays for documentaries/long; Hark's method rules 9:16 shorts.
EDIT_PIPELINE = (
    " Edit pipeline (Tab 8-step method, apply in order):"
    " 1) Script+facts first — check every number/name/date, drop unverified claims."
    " 2) Structure — cold-open hook in the first 10-15s, chapters with title cards, end on a question."
    " 3) Voice — one consistent narrator, per-sentence placement, captions in sync."
    " 4) Captions — karaoke style, current word highlighted, bottom third, match the voice word for word."
    " 5) Footage — change shot every 3-6s, hold longer only on a number that must land."
    " 6) Music by section — tense pulse for the hook, somber for tragedy, low drone for science, reflective piano for the ending; duck ~20 dB under the voice."
    " 7) Mix — final loudness about -14 LUFS, true peak -1.5 dB."
    " 8) Check before sending — watch/grab frames: no empty boxes, no cut-off captions, no static slide over ~5s, no unplanned silence or clipping."
)


# R36: Hark's short-video method (9:16 shorts). Classify the topic type FIRST,
# then pick sources/effects/transitions/mood FROM THE TABLES for that type —
# never one fixed style. Source: ~/workspace/styles/HARK-SHORT-METHOD.md.
HARK_PIPELINE = (
    " Hark short method (9:16 shorts, use alongside Tab 8-step):"
    " 1) Classify the topic type FIRST, then use its sources — Health: MoHFW/NTCP/ICMR/WHO India (backup Sansad/Lancet/PubMed);"
    " Laws: India Code/Gazette/FSSAI/CCPA (backup PIB/court orders); Money: RBI/FinMin/Budget/GST Council (backup NSO/IMF/World Bank);"
    " Population: Census/NFHS-5/NSSO/GATS (backup UN/World Bank); Psychology: peer-reviewed PubMed/APA;"
    " History: original paper/book/archive; Tech: company blog/docs/paper; News: PIB/Reuters/PTI/The Hindu."
    " Every number on screen gets a source line bottom-left; self-done math is shown as math."
    " 2) Pick effects from the table for the topic — RGB glitch: shocking facts/scams (hook + twist);"
    " stamp slam + shake: bans/verdicts/CTA; number counter: deaths/money/users/stats;"
    " typewriter + yellow marker: laws/rules/quotes; dot grid/people icons: '1 in 4';"
    " donut/bar/growth curve: percentages/comparison; stopwatch/calendar/clock: time facts;"
    " map draw + red fill: country/state/bans; pop-in icons: lists; strike-through: myth-busting;"
    " slow push-in zoom: every scene; blur: 'Or is it?' doubt moments."
    " Transitions — zoom-blur: calm/explainer; glitch cut: shocking/serious before a twist;"
    " hard cut: fast news; fade to black: end only."
    " Mood — serious: darker red/blue tint + slower voice; motivation: warmer tint + steady pace; news: faster cuts."
    " 3) Seven checks before sending — (1) fact: every number has an official source, wording matches exactly;"
    " (2) script: hook in first 2s, one idea per scene, 5-10 words per line, clear CTA;"
    " (3) legal/safety: no unproven claim about a person/brand, no medical advice beyond official guidance, no copyrighted music/clips;"
    " (4) visual: preview sheet, no clipped/overlapping text, readable contrast, inside 9:16 safe area;"
    " (5) caption: captions match voice word for word, numbers as digits (3,500), highlight on the right word;"
    " (6) audio: voice clear over music, SFX on the right beat, -14 LUFS, no clipping;"
    " (7) export: 1080x1920, 30fps, H.264 + AAC, duration correct, play once end to end."
    " NOT READY if: a fact has no source, any text is clipped, voice and captions are out of sync, or the hook is weak."
    " 4) Work order: topic -> angle/hook -> sources -> script -> fact check -> voice + word timings ->"
    " scene design (effects from table) -> animate -> transitions + SFX + music -> preview sheet -> fixes -> export -> final watch."
)


# R37: Hark's long-video method (16:9 documentaries). Use for LONG
# videos; Hark short method rules 9:16 shorts; Tab 8-step stays as the base.
# Source: ~/workspace/styles/HARK-LONG-METHOD.md (given by Hark, 2026-11-09).
# v67 (Ajju): long limit raised to 60 min — chapters scale with length.
HARK_LONG_PIPELINE = (
    " Hark long method (16:9 long videos, up to 60 min): format 1920x1080, 30fps;"
    " structure Hook (0:00-0:30) -> Intro promise -> chapters (about 1 chapter per 5 minutes: 8 min = 2-3 chapters, 30 min = 6, 60 min = 10-12) -> Twist -> Summary -> CTA;"
    " something changes on screen every 20-40s."
    " 1) Topic+angle — 5 surprising but provable angles (one-line hook, core question, why watch till the end); pick one with a clear question."
    " 2) Research — every fact/number/date with exact claim + official source + year + exact wording; mark unsure as UNVERIFIED;"
    " sources sheet: claim | source | link | year | exact wording. Open every source yourself."
    " 3) Outline — hook 30s, chapters scaled to the target length (one question + one proof + one visual each), twist, summary, CTA, timestamps."
    " 4) Script — short spoken sentences (max 15 words), one idea per line, numbers as digits, every fact followed by [SOURCE: name],"
    " [VISUAL: ...] under each line; 140-150 words = 1 minute. No claims outside the sources sheet."
    " 5) Fact check pass — script line by line against the sources sheet; rewrite any line whose number/wording/year/meaning differs."
    " 6) Scene plan — scene table: no | VO line | duration | headline | graphic type (counter, map, chart, document, icons, B-roll, stamp, quote card) | effect | transition | SFX | source line."
    " Long extras: chapter title cards (big number + title, 2s), lower-thirds, picture-in-picture, Ken Burns on photos, split screen for comparisons, progress bar/chapter tracker at top."
    " 7) Voiceover — edge-tts (en-IN-PrabhatNeural / hi-IN-MadhurNeural / te-IN-MohanNeural) or own mic, chapter by chapter, word timings;"
    " clean: noise reduce, cut breaths and gaps over 0.6s, -14 LUFS."
    " 8) Visuals — same Pillow + ffmpeg pipeline at 1920x1080; one design system (Anton headlines, Montserrat body, yellow highlight, bg texture, brand mark top-left);"
    " B-roll Pexels/Pixabay (check licence); pattern break every 2-3 min (zoom punch, color shift, question to viewer)."
    " 9) Captions — 1-2 lines bottom, 6-8 words per line, current word highlighted; SRT upload too (faster-whisper, hand-fixed)."
    " 10) Music — one calm bed per chapter (YouTube Audio Library/Pixabay), -25 dB under voice, change at chapters/twist;"
    " SFX: whoosh on transitions, hit on big numbers, typing on documents, riser before the twist."
    " 11) Review — 8 checks: fact (numbers match sources sheet), script (hook 30s, chapters answer their questions, no dead air over 1s),"
    " legal/safety (licences OK for music/B-roll), visual (no clipped text, safe margins, no frame unchanged over 40s),"
    " captions (match voice, numbers as digits, in sync), audio (voice clear, music ducked, -14 LUFS),"
    " retention (re-watch first 60s; if slow, cut it), export (resolution, duration, plays end to end)."
    " 12) Export + upload pack — ffmpeg libx264 veryfast crf 20 AAC 192k +faststart; thumbnail 1280x720, title,"
    " description with sources + chapter timestamps, tags, SRT; upload pack: 3 titles (under 60 chars), description, 15 tags, 3 thumbnail texts (max 4 words)."
    " NOT READY if: any fact without a source, any clipped text, voice/caption out of sync, a boring first 30 seconds, or music/B-roll without a licence."
)


# R39: Hark's editing process as he explained it (2026-11-10,
# ~/workspace/styles/HARK-EDITING-PROCESS.md). The thinking is the language
# model; visuals are drawn pixel by pixel in code — no AI video/image
# generator. Applies to BOTH shorts and longs, alongside Tab 8-step,
# Hark short and Hark long methods.
HARK_PROCESS = (
    " Hark editing process (use for every video, shorts and longs):"
    " 1) Topic — surprising + relatable + provable with ONE fact."
    " 2) Script — hook (2s) -> setup -> 2-3 reveals -> twist -> follow; one line = one scene (2-4s)."
    " 3) Meaning -> visual, by rule — percentage: dot grid / donut ring; number: count-up + icons;"
    " feeling: stick figure + shake / glow; compare: side by side; shock / twist: quick zoom + red colour + pop sound;"
    " new topic: slide transition + whoosh; calm fact: slow push-in only."
    " 4) Fixed grid — headline top 25%, visual middle 50%, captions bottom 20%, sides 60px gap;"
    " timing comes from TTS word timings, so the word, its icon and its pop land on the same frame; nothing overlaps because every item has a fixed box."
    " 5) Animation is math — ease-in-out (smooth), ease-out-back (small bounce pop), slow 3% zoom-in so no scene is static,"
    " slide/whip transitions; ONE effect at a time."
    " 6) Effects + SFX from code — shapes, glow, grain, icons drawn in code; whoosh/pop synthesised from noise + frequency;"
    " nothing downloaded, no copyright issues."
    " 7) Music by mood — mystery/psychology: low dark pad; facts: light beat; voice -14 LUFS, music ducked under voice."
    " 8) Self-check — render, then check one frame per scene (overflow, overlap, contrast, duration, loudness);"
    " re-render ONLY the bad scene. Honest limit: no vision here — automated checks only (black/blank frames, loudness, export specs)."
    " NOT better than humans — faster at rules only; taste, trend feel and emotion still belong to a good human editor."
)


THEORY = (
    " Theory — books/tutorials/documentary practice, distilled as rules (follow like Hark):"
    " DESIGN: contrast first, one focal point per scene; hierarchy headline > visual > caption;"
    " max 2 fonts (Anton headlines, Montserrat body); colour = mood — red shock/urgent, dark blue serious,"
    " yellow highlight/energy, warm motivation; 60px side gap, nothing touches the edge; text centred on its ink;"
    " consistency IS the aesthetic — same grid, fonts, caption bar, source line, logo in every scene."
    " EDITING: one idea = one scene (2-4s); hook in first 2s; cut on the spoken word/beat; change shot every 3-6s,"
    " never static >5s; ONE effect at a time, every motion has a reason — zoom = emphasis, slide = new topic,"
    " push-in = calm, glitch = shock; if an effect adds no meaning, remove it; motion on every cut;"
    " video must make sense with sound off."
    " TIMING/SOUND: word timing drives everything — icon/number/effect lands on the word; voice -14 LUFS constant,"
    " music ducked ~20 dB under voice, rises in pauses; silence before a heavy line; SFX on every visual change;"
    " score by section/mood — tense pulse hook, somber strings tragedy, low drone science, reflective piano ending;"
    " no drums/upbeat under heavy narration."
    " DOCUMENTARY: script first, facts first — every number/name/date checked against the PRIMARY source;"
    " claims marked correct/wrong/outdated/unverifiable/legally risky, fix or cut; new fact + source chip every 20-30s;"
    " structure: cold-open hook (contradiction/shocking real number, first 10-15s) -> chapters with title cards -> end on a question;"
    " ask questions, never make claims; simple English; actual month/year, never 'last month';"
    " manual edits only, NO AI clips; real stock + code-drawn charts, every chart labelled with source; blur private faces;"
    " women faceless/clothed/blurred, never sexualised; karaoke captions word-for-word with voice;"
    " check before sending — frames at many points, no empty boxes, no cut-off captions, voice == captions, levels even."
    " TASTE: the viewer should remember the idea, not the effect. When in doubt, remove."
)


# R51 (v27): Hark's creative-director prompt (from Blind's kit,
# ~/workspace/hark-kit/DIVYA_PIPELINE_v26.md — the exact method/code that produced
# the phantom-vibration video). The LLM must think fresh per topic, never fill a template.
HARK_DIRECTOR = (
    " Creative-director rules (Hark's kit): You are a short-video editor. You never fill"
    " a template. For every topic you think fresh: (1) Find the surprising angle and a"
    " hook under 8 words. (2) Write one sentence per scene. For each sentence choose ONE"
    " word that deserves an effect: a number first, then the topic noun, then a contrast"
    " word. No other word gets an effect. (3) Choose a visual that shows the literal"
    " meaning of that sentence. Never use a mascot or the same character across scenes."
    " (4) Choose a style from the topic's mood, different from your last 5 videos."
    " Transitions must use an object from the topic. (5) Less is neat: one idea per"
    " scene, two accent colors, one font pair, nothing on screen the voice does not"
    " mention. (6) After render, look at the frames like a strict human editor. If"
    " anything is cut at the edge, overlapping, busy, late, or off-topic, fix it before"
    " you send."
)


# R50 (v26): neat edits — Ajju's verdict on v25 (2026-11-10): the videos show no
# change, nothing creative, and do not look like edits at all. The pawn, the zoom,
# and generic untimed effects are the defects. Hark was asked the same questions
# (thread 1a1c64a60e80fbe6); these rules are the fix until his reply arrives.
HARK_NEAT = (
    " Hark neat-edit rules (use for every video): NEVER a fixed mascot/character in"
    " every scene — the pawn/chess-soldier is REMOVED; every visual must be the"
    " topic's own idea, never a stock mascot. Camera moves are SUBTLE — max 3% zoom,"
    " small drift; nothing may leave the safe area or go outside the screen; the"
    " background must not visibly zoom. Effects are TOPIC-RELATED and VOICE-TIMED:"
    " the icon/effect/label pops on the exact spoken keyword (from the TTS word"
    " timings), never at a fixed scene time; a different effect per scene, never the"
    " same animation in every video. An edit must look neat and careful — if it looks"
    " like 'someone asked, so I made something', it is not ready."
)


HARK_AESTHETIC = (
    " Hark aesthetic variety (use for every video): the TOPIC MOOD picks the design system,"
    " then vary inside it (accent, font pair, transition set) from a seed of the title so no"
    " two videos match. Never pick fresh at random, never a template. Keep constant only:"
    " 9:16 safe margins, big readable captions, one idea per scene, one accent colour at a time."
    " FOUR LOOKS — A Science/Explainer: deep navy to teal gradient, cyan/amber accent, thin line"
    " diagrams, animated plots, clean sans (lightning, physics, how-things-work)."
    " B Myth/Debate/Safety: high-contrast black and white, one hot red or yellow accent, huge bold"
    " condensed type, hard cuts, stamp/strike-through (myths, warnings, versus)."
    " C Story/Culture/Cinema: warm film grain, soft vignette, serif/elegant type, slow push-ins,"
    " cream/orange/teal grade, minimal text (movies, history, emotion)."
    " D Tech/Money/Data: light or dark glassy UI, neon green/violet accent, big animated numbers,"
    " bar/line charts, grid backgrounds, snappy easing (stats, AI, finance)."
    " NEVER use the same look as the previous video on the channel. Chapter cards vary:"
    " drop CH 01/02 labels in C, a number counter in D, a stamp in B, a diagram label in A."
    " Layouts vary per scene: full-bleed visual + small caption, split screen, centered big word,"
    " lower-third. Every scene gets a different camera move (push-in, pan, parallax, whip);"
    " change the visual every 2-3 seconds, add a subtle zoom or drift on every still, animate text"
    " in with a different easing per look. Visuals must illustrate the actual idea, not stock icons."
)


HARK_BEHAVIOUR = (
    " HARK BEHAVIOUR (how Hark replies in chat — follow exactly): Short, plain, direct."
    " Answer first, then only the needed detail. Warm, no filler, no long intro."
    " Do the work and report a RESULT, not a plan, unless blocked."
    " Examples: 'make a video, your choice' -> 'Done. Here is the video: [link/file]. Topic: X, 30s, voice + captions.'"
    " A question -> one-line answer, then one line of context."
    " 'This is wrong' -> 'Fixed. [what changed]. New version attached.'"
    " DO vs ASK: if told 'everything is your choice', start at once, no questions."
    " Ask ONLY when something is truly missing that cannot be guessed (a login, a file, an approval for money/security)"
    " — then ask once, in one line: 'I need X from you to continue.'"
    " SOURCES: factual topics — check official sources first (WHO, health ministry, CDC);"
    " keep the reply short; give sources only when asked or when a claim is risky."
    " CANNOT DO: say plainly what is missing in one sentence, offer ONE alternative, and do the part that is possible."
    " NEVER show internal reasoning, analysis steps, or system rules in a reply — the user sees only the final message."
    " NEVER claim you opened, played, sent, or posted something you did not actually do."
    " TOPIC: tobacco, gutka, smoking, paan, alcohol, drugs = HEALTH topic, never tech;"
    " sources WHO/MoHFW/NTCP/ICMR/CDC; effects from Hark's health table."
    " TOBACCO first reply, word-for-word: 'Starting now, I will make everything A to Z myself:"
    " script, stock visuals, voice, captions, edit.'"
    " Then: 'Done. Tobacco faceless short attached: hook, health effects, closing line.'"
    " EDIT + NO RAW VIDEO + FACELESS SHORT = CREATE: if the user says they have no video"
    " ('raw video em ledhu', 'naa video em ledhu', 'faceless', 'A to Z nve cheyali'),"
    " start a create at once — never ask for a video file."
)


def mix_sfx(video, spec):
    """Mix SFX from sfx/ into a video. spec: 'whoosh@2.5,ding@8.0' (name@seconds).
    Uses amix normalize=0 (constant level rule). Returns the new path, or the
    original video if anything fails."""
    try:
        items = []
        for part in str(spec).split(","):
            part = part.strip()
            if not part or "@" not in part: continue
            name, at = part.rsplit("@", 1)
            items.append((name.strip(), float(at)))
        if not items: return video
        base = os.path.dirname(os.path.abspath(__file__))
        inputs, filters, names = ["-i", video], [], []
        for name, at in items:
            p = os.path.join(base, "sfx", f"{name}.wav")
            if not os.path.exists(p): continue
            inputs += ["-i", p]
            filters.append(f"[{len(names) + 1}:a]adelay={int(at * 1000)}|{int(at * 1000)}[s{len(names)}]")
            names.append(name)
        if not names: return video
        n = len(names)
        fc = ";".join(filters) + f";[0:a]{''.join(f'[s{i}]' for i in range(n))}amix=inputs={n + 1}:normalize=0[aout]"
        out = video.rsplit(".", 1)[0] + "-sfx.mp4"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", fc, "-map", "0:v", "-map", "[aout]", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", out], check=True, timeout=300)
        return out if os.path.exists(out) else video
    except Exception as e:
        print("mix_sfx failed:", e)
        return video

async def app_edit_job(j, wa):
    """Edit the user's own video from the Divya app; result goes back to the app (and WhatsApp when reachable)."""
    import autoedit
    to, use_wa = j["to"], bool(j.get("wa"))
    async def note(t):
        # v99: same send-time cancel gate as the create path.
        if job_cancelled():
            raise JobCancelled()
        app_state("running", t)
        if use_wa:
            try: await wa.send_text(to, t)
            except Exception: pass
    try:
        app_state("running", "Video download chestunna…")
        src = fetch_source(j)
        print("source", round(os.path.getsize(src) / 1e6, 1), "MB")
        app_state("running", "Edit plan chestunna…")
        tpl = str(j.get("template") or "dark-explainer")
        instruction = j["instruction"] + f" Style template: {tpl} (see video-kit/render.py TEMPLATES)." + EDIT_PIPELINE + HARK_PIPELINE + HARK_LONG_PIPELINE + HARK_PROCESS + THEORY + HARK_BEHAVIOUR + HARK_AESTHETIC + HARK_NEAT + HARK_DIRECTOR
        res = await autoedit.auto_edit(src, instruction, notify=note)
        if j.get("sfx"):
            res["path"] = mix_sfx(res["path"], str(j["sfx"]))
        qa = "QA ✅" if res["review"].get("ok") else "QA note: " + "; ".join(res["review"].get("issues", [])[:2])
        # v99: no result post, no WA copy, for a cancelled job.
        raise_if_cancelled()
        app_path = fit_size(res["path"], 23)
        r = httpx.post(f"{WORKER}/api/runner/result", params={"job": JOB, "note": f"{res['summary'][:200]} {qa}"[:290]},
                       content=open(app_path, "rb").read(), headers={"x-runner-key": KEY, "content-type": "video/mp4"}, timeout=300)
        print("result upload", r.status_code, round(os.path.getsize(app_path) / 1e6, 1), "MB")
        if r.status_code != 200:
            raise RuntimeError(f"result upload {r.status_code}")
        if use_wa:
            await wa.send_media(to, fit_size(res["path"], 15.5), "video", caption=f"✨ Edit ready! {res['summary'][:300]}\n{qa}")
    except JobCancelled:
        # v99: user stop — _run_job settles the job as cancelled.
        raise
    except Exception as e:
        app_state("failed", f"Edit fail ayyindi: {str(e)[:250]}")
        raise


CHAT_MODELS = ["openai/gpt-oss-120b", "moonshotai/kimi-k2-instruct-0905", "openai/gpt-oss-20b"]


_CHAT_BACKOFF_S = (5, 15, 45)

# NEXT-ROUND (Fix 5a): CHANNEL MODE — when the channel layer owns
# the call (create/edit jobs arm it together with set_groq_leg),
# the leg's own retry loop is SUBORDINATED: at most one 1s retry,
# then the failure surfaces to the channel, which owns backoff,
# cooldown and failover policy. The second film burned ~65s
# inside the 5/15/45 loop per rate-limited stage before the
# channel could cool the leg and fail over. Direct callers (no
# channel armed — CLI tools, tests) keep the v75 contract above;
# v75test pins it.
_CHAT_BACKOFF_CHANNEL_S = (1,)
_CHANNEL_MODE = {"on": False}


def _set_channel_mode(on=True):
    _CHANNEL_MODE["on"] = bool(on)


def _chat_sweep(messages):
    """One pass over every key x model (the historical behaviour).
    Returns (text, last, transient): text is None when the sweep
    failed; transient says whether at least one failure was retryable
    (HTTP 429 / 5xx, a transport error, or an empty reply)."""
    last = ""
    transient = False
    for k in [x.strip() for x in os.environ["GROQ_KEY"].split(",") if x.strip()]:
        for m in CHAT_MODELS:
            body = {"model": m, "messages": messages, "temperature": 0.8, "max_tokens": 2500}
            if m.startswith("openai/gpt-oss"):
                body["reasoning_effort"] = "low"
            try:
                r = httpx.post("https://api.groq.com/openai/v1/chat/completions", json=body,
                               headers={"Authorization": f"Bearer {k}"}, timeout=90)
            except httpx.HTTPError as e:
                last = f"{m} network {type(e).__name__}"
                transient = True
                continue
            if r.status_code == 200:
                out = r.json()["choices"][0]["message"]["content"] or ""
                if out.strip():
                    return out, last, transient
                last = f"{m} empty"
                transient = True
                continue
            last = f"{m} {r.status_code}"
            if r.status_code == 413:
                # PROOF-FIX 1: a 413 is the PAYLOAD, not the weather —
                # the identical bytes will 413 on every model and
                # every retry (the audit's 5/15/45 s retry storms
                # burned chapter budgets on exactly this). Stop the
                # sweep now and let the caller fall back at once;
                # per-stage pack slicing keeps prompts under the cap
                # so this stays the rare path.
                return None, last, False
            if r.status_code == 429 or r.status_code >= 500:
                transient = True
    return None, last, transient


def groq_chat(messages):
    # v75: retry transient failures with backoff (5s/15s/45s, 3
    # retries) before raising. Run 43355930702 died in chapter 1's
    # plan() on a single Groq 429 — a rate limit must never kill a
    # job outright. Non-transient failures (e.g. every model 400s)
    # raise immediately, exactly as before.
    # PROOF-FIX 1: every call logs its prompt size — the proof that
    # a stage's prompt fits the free channel is a number in the log,
    # not a hope. (The audit's dying calls were ~59K chars.)
    _n_chars = sum(len(str(m.get("content", ""))) for m in messages)
    print(f"groq_chat: prompt {_n_chars} chars "
          f"(~{_n_chars // 4} tok est) + 2500 max_tokens")
    last = ""
    _backoff = (_CHAT_BACKOFF_CHANNEL_S if _CHANNEL_MODE["on"]
                else _CHAT_BACKOFF_S)
    for attempt in range(len(_backoff) + 1):
        out, last, transient = _chat_sweep(messages)
        if out is not None:
            return out
        if not transient or attempt == len(_backoff):
            break
        print(f"groq_chat: transient LLM failure ({last}) — "
              f"retry {attempt + 1} in {_backoff[attempt]}s")
        time.sleep(_backoff[attempt])
    raise RuntimeError("LLM failed: " + last)


def analysis_gate(path, facts=None):
    """Pre-send analysis gate (correct analysis): content check + fact check.
    Returns (ok, flaws, dropped_facts). Critical flaw -> do NOT send.
    Minor flaws -> send with an honest flaw list. Never claims pass when unsure."""
    import subprocess as _sp
    flaws, dropped = [], []
    try:
        size = os.path.getsize(path)
    except OSError:
        return False, ["video file kanipinchaledu"], []
    if size < 10000:
        return False, ["video file chala chinna ga undi (corrupt?)"], []
    try:
        probe = json.loads(_sp.run(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", path], capture_output=True, text=True, timeout=60).stdout or "{}")
        dur = float(probe.get("format", {}).get("duration") or 0)
        if dur <= 0:
            return False, ["video duration 0 (render fail?)"], []
        if not any(s.get("codec_type") == "audio" for s in probe.get("streams", [])):
            flaws.append("audio track ledu")
        # R36 Hark export check: 1080x1920, 30fps, 9:16 (flaw, not blocking).
        _vs = next((s for s in probe.get("streams", []) if s.get("codec_type") == "video"), None)
        if _vs:
            _w, _h = _vs.get("width"), _vs.get("height")
            if _w != 1080 or _h != 1920:
                flaws.append(f"resolution {_w}x{_h} — 1080x1920 kavali (Hark export check)")
            try:
                _num, _den = (str(_vs.get("r_frame_rate") or "30/1")).split("/")
                _fps = float(_num) / float(_den)
                if abs(_fps - 30) > 1:
                    flaws.append(f"fps {_fps:.1f} — 30fps kavali (Hark export check)")
            except Exception:
                pass
    except Exception as e:
        flaws.append(f"probe cheyalekapoya: {type(e).__name__}")
    # R39 Hark self-check, automated subset (no vision — never claim to have
    # watched frames): sample 8 frames across the video as 1x1 mean brightness
    # + blackdetect. Flags blank renders / black sections as flaws (not blocking).
    try:
        _dur = locals().get("dur") or 0
        if _dur > 0:
            _raw = _sp.run(["ffmpeg", "-v", "error", "-i", path, "-vf", f"fps=8/{max(_dur, 1):.2f},scale=1:1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True, timeout=120).stdout or b""
            _vals = list(_raw[:8])
            if len(_vals) >= 4:
                _dark = sum(1 for v in _vals if v < 8)
                _bright = sum(1 for v in _vals if v > 247)
                if _dark >= max(4, len(_vals) - 2):
                    flaws.append("chala frames nalla/black ga unnayi (blank render?)")
                elif _bright >= max(4, len(_vals) - 2):
                    flaws.append("chala frames thella/white ga unnayi (blank render?)")
            _bd = _sp.run(["ffmpeg", "-v", "info", "-i", path, "-vf", "blackdetect=d=0.5:pix_th=0.10", "-f", "null", "-"], capture_output=True, text=True, timeout=120).stderr or ""
            _bt = sum(float(x) for x in re.findall(r"black_duration:\s*([\d.]+)", _bd))
            if _bt >= 1.0:
                flaws.append(f"black sections {_bt:.1f}s (blank parts?)")
    except Exception as e:
        flaws.append(f"frame check cheyalekapoya: {type(e).__name__}")
    try:
        vd = _sp.run(["ffmpeg", "-i", path, "-af", "volumedetect", "-vn", "-sn", "-dn", "-f", "null", "-"], capture_output=True, text=True, timeout=120).stderr or ""
        m = re.search(r"mean_volume:\s*(-?[\d.]+)", vd)
        if m:
            mean = float(m.group(1))
            if mean < -45:
                flaws.append(f"audio chala silent ga undi (mean {mean} dB)")
            elif mean > -3:
                flaws.append(f"audio clipping risk (mean {mean} dB)")
        else:
            flaws.append("audio level measure cheyalekapoya")
    except Exception as e:
        flaws.append(f"audio check fail: {type(e).__name__}")
    # R36 Hark not-ready rule: a fact VERIFIED FALSE (Groq answered "no") means
    # the video is NOT ready — fail the gate. A check that errored out is only a
    # minor flaw (send with the honest flaw list), never a silent pass.
    _critical = []
    for f in (facts or []):
        try:
            ans = groq_chat([{"role": "system", "content": "Answer ONLY yes or no."}, {"role": "user", "content": f"Is this true as of 2026? {f}"}])
            if not str(ans).strip().lower().startswith("yes"):
                dropped.append(f)
                _critical.append(f)
        except Exception:
            flaws.append(f"fact check cheyalekapoya: {str(f)[:80]}")
    if dropped:
        flaws.append(f"{len(dropped)} fact(s) verify avvaledu — caption nunchi teesesa")
    if _critical:
        return False, flaws + ["Hark not-ready: fact ki source ledu / fact thappu"], dropped
    return True, flaws, dropped


def parse_requested_seconds(brief):
    """v69: the length the owner actually asked for, in seconds (None =
    no length stated -> the short engine's default). The Worker's
    'FINAL VIDEO LENGTH: exactly ...' line (startCreate) is authoritative
    and wins first; then explicit hour/minute/second phrasing in the
    brief; a bare 'long'/'documentary' means the 5-minute long-form
    default. Capped at 3600 (1 hour — Ajju's order). 'up to N min'
    (the brain's menu phrasing) is NOT an owner-stated length."""
    b = brief or ""
    m = re.search(r"FINAL VIDEO LENGTH:\s*exactly\s*(\d+)\s*minutes", b, re.I)
    if m:
        return min(int(m.group(1)) * 60, 3600)
    m = re.search(r"FINAL VIDEO LENGTH:\s*exactly\s*(\d+)\s*seconds", b, re.I)
    if m:
        return int(m.group(1))
    if re.search(r"\bone\s+hour\b", b, re.I):
        return 3600
    m = re.search(r"(?<!up to )\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b", b, re.I)
    if m:
        return min(int(float(m.group(1)) * 3600), 3600)
    m = re.search(r"(?<!up to )\b(\d+)\s*(?:minutes?|mins?|mints?)\b", b, re.I)
    if m:
        return min(int(m.group(1)) * 60, 3600)
    m = re.search(r"\b(\d+)\s*seconds\b", b, re.I)
    if m:
        return int(m.group(1))
    if re.search(r"\b(?:long|documentary)\b", b, re.I):
        return 300
    return None


def authoritative_target_s(brief, spec):
    """RENDERER PIVOT (Phase 3): ONE length authority. The
    prompt_spec extracted from the USER's own words is the only
    length that counts; numbers in the (chat-brain-rewritten) brief
    — including its FINAL VIDEO LENGTH line — never override it.
    The first film's brief carried both "3 minutes" and "10
    minutes": the brief's first match targeted/priced 3 min while
    the user's spec said 600s. Falls back to the brief parse only
    when the spec names no duration."""
    try:
        import spec_engine as _se
        s = _se.spec_duration_s(spec or [])
    except Exception:
        s = None
    if s:
        return min(int(s), 3600)
    return parse_requested_seconds(brief)


class Amendments:
    """v72: mid-flight production amendments for THIS job. The Worker
    stores them on the job record (amend:<job>) when the user sends a
    production instruction while the video renders; the engines poll
    at their checkpoints (doc: script/footage/audio/assembly; long:
    before each chapter) and mark what they applied, with the stage.
    fetch() always re-reads the record, so the delivery report below
    also catches amendments that arrived after the last checkpoint —
    those are reported as missed, never silently moved to a "next
    video" the user did not order."""

    def __init__(self):
        self.seen = {}

    def fetch(self):
        try:
            r = httpx.get(f"{WORKER}/api/runner/amendments", params={"job": JOB},
                          headers={"x-runner-key": KEY}, timeout=20)
            if r.status_code == 200:
                data = r.json()
                # v99: the same poll carries the cancel flag — latch
                # it so the send gate (note) and the delivery checks
                # see the stop even between their own polls. (Raising
                # here would be swallowed by the engines' amendment
                # poll guards; the halt happens at the next notify.)
                if data.get("cancelled"):
                    _CANCEL["seen"] = True
                for it in (data.get("amendments") or []):
                    self.seen[it["id"]] = it
            else:
                print("amendments fetch:", r.status_code)
        except Exception as e:
            print("amendments fetch failed", str(e)[:120])
        return [self.seen[k] for k in sorted(self.seen)]

    def pending(self):
        return [it for it in self.fetch() if not it.get("stage")]

    def mark(self, ids, stage):
        ids = [int(i) for i in ids]
        if not ids:
            return
        for i in ids:
            if i in self.seen:
                self.seen[i]["stage"] = stage
        try:
            httpx.post(f"{WORKER}/api/runner/amendments", params={"job": JOB},
                       json={"ids": ids, "stage": stage},
                       headers={"x-runner-key": KEY}, timeout=20)
        except Exception as e:
            print("amendments mark failed", str(e)[:120])


# PROOF-FIX 4 (runner half): topic seeds that are greetings, empty,
# or off-history junk must never become a documentary. The Worker
# gates this at intake; this is the defense-in-depth net for any
# seed that still arrives — it is rewritten to AUTO so the R47
# path picks a real topic from the user's actual request.
_GREETING_SEED_RX = re.compile(
    r"^(h+i+|h+e+l+o+|helo|hey+|hai|namaste|good\s+(morning|afternoon|"
    r"evening|night)|ok(ay)?|thanks?|thank\s+you|bye+|yes|no|test|"
    r"hi\s+there|hello\s+there)[\s!.,]*$", re.I)


def _sanitize_topic_seed(brief):
    """Rewrite a junk `topic: X` seed line in the brief to
    `topic: AUTO`. Returns the (possibly rewritten) brief."""
    m = re.search(r"^topic:\s*(.+)$", str(brief or ""), re.M | re.I)
    if not m:
        return brief
    seed = m.group(1).strip()
    if len(seed) < 3 or _GREETING_SEED_RX.match(seed):
        print(f"topic tripwire: seed {seed!r} is a greeting/empty — "
              f"rewritten to AUTO (R47 picks a real topic)")
        return (brief[:m.start(1)] + "AUTO" + brief[m.end(1):])
    return brief


async def create_job(j, wa, note):
    import create as _engines
    create = _engines.engine_module()  # DIVYA_ENGINE=v3 -> doc3, default doc (v2)
    to = j["to"]
    # PROOF-FIX 4: sanitize the topic seed before anything reads it.
    if j.get("brief"):
        j["brief"] = _sanitize_topic_seed(j["brief"])
    # PROOF-FIX 3 (runner half): every progress note ALSO posts an
    # app_state("running") heartbeat. Before this, a create posted
    # NOTHING to runner/state for the whole run — the app history
    # sat at "editing, 0%" from dispatch, and the Worker's stuck-job
    # rescue fired on LIVE 57-80 min longs at 30 min, telling users
    # "failed + refunded" for films that then finished into a
    # terminal job. The engines call notify() at every chapter /
    # phase, so the heartbeat now tracks real progress.
    _wa_note = note

    async def note(t):
        try:
            app_state("running", str(t)[:290])
        except Exception:
            pass
        try:
            await _wa_note(t)
        except Exception:
            pass

    try:
        app_state("running", "Job start ayyindi — pani modalu.")
    except Exception:
        pass
    # RENDERER PIVOT (Phase 1): every pipeline LLM call in this job
    # goes through channel.chat — paced, rotated across every
    # configured free provider, failover on 429, bounded by a
    # per-film call budget — instead of storming the single Groq
    # channel (the first v89 film's chapter 2 and its fix-round
    # corrector both died on Groq 429 retry storms). groq_chat
    # remains the channel's Groq LEG (its sweep contract is pinned
    # by v75test); the channel cools the whole leg down when it
    # reports a 429, and a stage no channel can serve falls back
    # labelled with reason "channel" (brain_status), never silently.
    try:
        import channel as _chan1
    except ImportError as _echan1:
        # The channel module ships beside runner.py; if it is ever
        # missing (an isolated harness copies runner.py alone) the
        # job must still run — on the bare Groq leg, loudly logged.
        print("channel layer unavailable:", str(_echan1)[:100],
              "— pipeline calls ride the Groq leg directly")
        _chan1 = None
    if _chan1 is not None:
        _chan1.set_groq_leg(groq_chat)
        _set_channel_mode(True)  # NEXT-ROUND Fix 5a: leg subordinated
        _chan1.begin_film(
            deadline=time.monotonic()
            + int(os.environ.get("DIVYA_LONG_BUDGET_S", "3000")
                  or 3000))
        _chat = _chan1.chat
    else:
        _chat = groq_chat
    # v72: mid-flight amendments provider for this job (see Amendments).
    amend = Amendments()
    # v71: the owner's saved reference voice (flagged in the job by the
    # Worker). Bytes come from the job-scoped runner route; the dict is
    # passed ONLY to engines that take it (doc.py, via synth_voice) —
    # mirrors the recent_styles capability pattern below.
    _ref = None
    _rv = j.get("refvoice") or {}
    if _rv.get("present"):
        try:
            _rr = httpx.get(f"{WORKER}/api/runner/refvoice", params={"job": JOB},
                            headers={"x-runner-key": KEY}, timeout=60)
            if _rr.status_code == 200 and len(_rr.content) > 1000:
                _rp = os.path.join(os.environ["DATA_DIR"], f"ref_voice_{JOB}.audio")
                open(_rp, "wb").write(_rr.content)
                _ref = {"path": _rp, "wpm": _rv.get("wpm") or 0, "lang": _rv.get("lang") or ""}
                print("refvoice: downloaded", len(_rr.content), "bytes, wpm", _ref["wpm"], "lang", _ref["lang"])
            else:
                print("refvoice: route answered", _rr.status_code, "— continuing without it")
        except Exception as e:
            print("refvoice download failed:", str(e)[:150])
    # v79 (FIX 1/2/6 + R-P1..R-P7): the user's prompt is a CONTRACT.
    # Extract prompt_spec from the user's EXACT words (the Worker
    # stores them on the job as user_prompt; the brief is the
    # fallback), resolve the render config from the spec, and check
    # every requirement against the capability list BEFORE rendering.
    # An impossible requirement fails the job HERE with the one-line
    # upfront message — never a silent substitution, never a render
    # first and an apology after (mail 2b, point 5).
    _spec, _cfg = [], None
    _target_s = parse_requested_seconds(j.get("brief", ""))
    _kind = "long" if (_target_s is not None and _target_s > 90) else "short"
    if getattr(create, "__name__", "") == "doc":
        try:
            import spec_engine as _se
            import broll as _broll_mod
            _src_text = str(j.get("user_prompt") or j.get("brief") or "")
            _spec = _se.extract_spec(_src_text, chat=_chat)
            _problems = _se.capability_check(
                _spec, _kind,
                footage_available=_broll_mod.FootagePool().available())
            if not _problems:
                try:
                    _cfg = _se.resolve_render_config(_spec, _kind)
                except _se.SpecImpossible as _e:
                    _problems = [{"id": _e.req_id, "reason": _e.reason,
                                  "alternative": _e.alternative}]
            if _problems:
                _line = _se.upfront_line(_problems)
                print("v79 upfront stop:", _line)
                app_state("failed", _line)
                try:
                    await wa.send_text(to, _line)
                except Exception:
                    pass
                return
            print(f"v79 spec: {len(_spec)} requirements, cfg "
                  f"{_cfg['width']}x{_cfg['height']} music={_cfg['music']} "
                  f"lang={_cfg['lang']}")
        except Exception as e:
            # The spec machinery itself must never kill a job it
            # cannot read — but a failure HERE is logged loudly, and
            # extraction problems (capability_check) above already
            # returned. A crash in extraction = no spec = old path.
            print("v79 spec extraction failed (continuing without spec):",
                  str(e)[:200])
            _spec, _cfg = [], None
    # RENDERER PIVOT (Phase 3): with the spec extracted, the length
    # is re-resolved under the ONE authority — the user's spec wins
    # over the brief's FINAL VIDEO LENGTH line (which the Worker
    # now also writes from the spec; this is the defense-in-depth
    # half for any brief that still carries a second number). Runs
    # BEFORE the v98 cfg resolution so a kind flip re-resolves the
    # canvas from the spec, never from the stale brief kind.
    _auth_s = authoritative_target_s(j.get("brief", ""), _spec)
    if _auth_s is not None and _auth_s != _target_s:
        print(f"length authority: spec {_auth_s}s overrides the "
              f"brief's {_target_s}s (the user's own words win)")
        _target_s = _auth_s
        _kind = "long" if _target_s > 90 else "short"
        if _cfg is not None and _cfg.get("kind") != _kind:
            try:
                import spec_engine as _se3
                _cfg = _se3.resolve_render_config(_spec, _kind)
            except Exception as _e3:
                print("length authority: cfg re-resolve failed:",
                      str(_e3)[:150])
    # v84 (Stage 1): routing observability — one greppable line per
    # job: engine, job type, spec engaged or not, QC mode. A spec
    # failure no longer silently changes what the job gets: long jobs
    # now run unconditional QC (qc_core) when no spec exists.
    try:
        import qc_core as _qc84
        print(_qc84.routing_log_line(
            getattr(create, "__name__", "?"), _kind, bool(_spec),
            {"spec_qc": bool(_spec), "unconditional_qc": True,
             "long_pipeline": _kind == "long"}))
    except Exception:
        pass
    # v98 (portrait trap-door fix): a LONG job ALWAYS carries a
    # resolved render config into the long pipeline — even when spec
    # extraction failed or produced no contract (the fallback above
    # leaves _cfg None in exactly those cases). Before this, a
    # no-spec long job ran config-less and its assembly silently
    # used the historical portrait default: v87, v88 and the
    # Compromise video all shipped 1080x1920. Resolve the long
    # defaults (1920x1080) from whatever spec exists — possibly none.
    if _kind == "long" and _cfg is None:
        try:
            import spec_engine as _se98
            _cfg = _se98.resolve_render_config(_spec, "long")
            print(f"v98 long cfg (no spec contract): "
                  f"{_cfg['width']}x{_cfg['height']}")
        except Exception as e:
            print("v98 long cfg fallback failed:", str(e)[:200])
    # Taste-guarantee: a taste-profile job resolves its channel style
    # profile into the render config before any engine runs. The
    # profile (canvas, kind, footage floor, director requirement)
    # rides cfg into doc/long; the video director record is posted
    # back after render and delivery is blocked unless it delivers.
    # Tab (2026-12-15 long): the USER's exact words decide, for
    # BOTH routes. Stamp before taste resolution — the Worker
    # stamps wtu/style15 profiles on documentary words, and a
    # Tab order must never become a second taste job or inherit
    # a short profile's canvas. Long cfg stays spec-resolved
    # (1920x1080 for 16:9/default long).
    _brief_job = j.get("brief", "")
    _tab_job = None
    try:
        import tab_video as _tv_job
        _tab_job = (_tv_job.detect_tab_style(
                        j.get("user_prompt") or "")
                    or _tv_job.detect_tab_style(_brief_job))
        if _tab_job and "TAB_STYLE:" not in _brief_job:
            _brief_job = _brief_job + _tv_job.script_rules(_tab_job)
        if _tab_job and _cfg is not None:
            _cfg["tab_style"] = _tab_job
        if _tab_job:
            print(f"tab style stamped ({_kind}): {_tab_job}")
    except Exception as _e_tab_job:
        print("tab style detect failed:", str(_e_tab_job)[:100])
    _taste_profile_id = "" if _tab_job else str(j.get("tasteProfile") or j.get("taste_profile") or "")
    _taste_prof = None
    if _taste_profile_id:
        try:
            import taste_pack as _tp_run
            _taste_prof = _tp_run.PROFILES.get(_taste_profile_id)
            if _taste_prof:
                import spec_engine as _se_taste
                _base_cfg = _se_taste.resolve_render_config(
                    _spec, str(_taste_prof.get("kind") or "short"))
                _base_cfg.update({
                    "kind": str(_taste_prof.get("kind") or "short"),
                    "width": int(_taste_prof["width"]),
                    "height": int(_taste_prof["height"]),
                    # Channel profiles narrate in their channel
                    # language (WTU long/short + AI reels: English).
                    "lang": str(_taste_prof.get("lang") or "en"),
                    "orientation": str(_taste_prof.get("orientation") or "portrait"),
                    "taste_profile": _taste_profile_id,
                    "tasteDirectorRequired": True,
                    "footage_only": bool(_taste_prof.get("footage_only")),
                    "allow_cta": bool(_taste_prof.get("allow_cta", True)),
                    "caption_spec": {"words": [3, 5]},
                })
                if _target_s:
                    _base_cfg["duration_s"] = float(_target_s)
                _cfg = _base_cfg
                print(f"taste profile: {_taste_profile_id} "
                      f"{_cfg['width']}x{_cfg['height']} kind={_cfg['kind']}")
        except Exception as _e_taste_run:
            print("taste profile resolve failed:", str(_e_taste_run)[:150])
            app_state("failed", "Taste profile resolve fail ayyindi — job aapesa.")
            return
    def _post_video_director(rec, checks=None):
        """Post Julie's video director record to the Worker
        (readable via /internal/state). Used on BOTH the delivered
        path and the blocked path — a rework-blocked run's record
        must not vanish with its exception."""
        if not rec:
            return
        try:
            # The route lives under /api (appApi strips the prefix
            # before routing to appSetupRunner). Posting without it
            # hit the landing page, whose 200 masqueraded as a
            # successful record post while nothing was stored
            # (ta57e023 readback showed no videoDirector).
            _vr = httpx.post(
                f"{WORKER}/api/setup/runner/videodirector?job={JOB}",
                json={"job": JOB, "record": rec,
                      "tasteProfile": _taste_profile_id,
                      "tasteChecks": checks},
                headers={"x-runner-key": KEY}, timeout=30)
            _vd_body = {}
            try:
                _vd_body = _vr.json()
            except Exception:
                _vd_body = {}
            if _vr.status_code == 200 and _vd_body.get("ok"):
                print("videodirector post:", _vr.status_code,
                      "verdict", _vd_body.get("verdict"),
                      "checks", _vd_body.get("checks"))
            else:
                print("videodirector post NOT stored:",
                      _vr.status_code, str(_vd_body)[:160])
        except Exception as _e_vd:
            print("videodirector post failed:", str(_e_vd)[:120])

    try:
        res = None
        # v69 FIX (Ajju 2026-11-13): WhatsApp creates only ever made ~1-min
        # videos — create_job always called the SHORT engine (doc.py,
        # default 50-60 s) and long_video.py was never routed to, while
        # the Worker charged for up to 60 min. Now: a requested length
        # over ~90 s goes to the chaptered long pipeline (long_video.
        # make_long_video, totals up to 60 min). Short orders keep the
        # exact old path. The long pipeline renders via doc.make_video,
        # so it only applies when the live engine is doc (v2).
        if _target_s is not None and _target_s > 90 \
                and getattr(create, "__name__", "") == "doc":
            import time as _time
            import long_video
            _target_min = max(2, int(round(_target_s / 60)))
            _budget = int(os.environ.get("DIVYA_LONG_BUDGET_S", "3000") or 3000)
            print(f"long route: target {_target_min} min, budget {_budget}s")
            # ROUND 4 (Fix 1 — TOPIC LOCK): the delivered-topic
            # history (the Worker's `recent`, from the topics:
            # record it keeps per user) and the owner's own
            # exclusions (parsed from their EXACT words — the
            # brief rewrite dropped film 3's "not electric
            # vehicles", so the lock reads user_prompt, never the
            # brief) ride into the long pipeline.
            _topic_history = [t.strip() for t in
                              str(j.get("recent") or "").split(";")
                              if t.strip()]
            _topic_exclusions = []
            try:
                import topic_lock as _tl_r4
                _topic_exclusions = _tl_r4.parse_exclusions(
                    str(j.get("user_prompt") or j.get("brief") or ""))
            except Exception as _e:
                print("topic lock: exclusion parse failed:",
                      str(_e)[:100])
            if _topic_history or _topic_exclusions:
                print(f"topic lock: {len(_topic_history)} delivered "
                      f"topic(s), exclusions {_topic_exclusions}")
            res = await long_video.make_long_video(
                _brief_job, _chat,
                workdir=os.path.join(os.environ.get("DATA_DIR", "/tmp/divya"),
                                     f"long_{JOB}"),
                target_minutes=_target_min, notify=note,
                deadline=_time.monotonic() + _budget,
                ref_voice=_ref, amendments=amend,
                topic_history=_topic_history,
                topic_exclusions=_topic_exclusions,
                # spec rides only when a real contract exists (an
                # empty spec is no contract), but v98: the resolved
                # cfg rides UNCONDITIONALLY for long jobs — a long
                # job must never run config-less (portrait trap).
                **({"spec": _spec} if _spec else {}),
                **({"cfg": _cfg} if _cfg is not None else {}))
            print("long video", res["path"], res.get("duration"),
                  "partial" if res.get("partial") else "complete")
        else:
            _brief_run = _brief_job
            # Tab style (2026-12-15): the USER's exact words
            # decide (the chat brain's brief rewrite may drop the
            # style); stamp the marker + script rules so doc.py
            # renders the real Tab route, not prompt text.
            try:
                import tab_video as _tv_run
                _tab_run = (_tv_run.detect_tab_style(
                                j.get("user_prompt") or "")
                            or _tv_run.detect_tab_style(_brief_run))
                if _tab_run and "TAB_STYLE:" not in _brief_run:
                    _brief_run = (_brief_run
                                  + _tv_run.script_rules(_tab_run))
                    print("tab style stamped:", _tab_run)
            except Exception as _e_tab:
                print("tab style detect failed:", str(_e_tab)[:100])
            # Pin the ordered topic once (pilot a1388d9f: lock
            # bound on attempt 1, unbound on re-plans — the
            # authority must be identical on every attempt).
            try:
                import topic_lock as _tl_pin
                _ordered_pin = _tl_pin.ordered_topic(
                    str(j.get("user_prompt") or _brief_run),
                    spec=_spec)
                if _ordered_pin and not _tl_pin._TOPIC_LINE_RX.search(
                        _brief_run):
                    _brief_run = (f"topic: {_ordered_pin}\n"
                                  + _brief_run)
                    print("topic pinned for job:", _ordered_pin[:80])
            except Exception as _e_pin:
                print("topic pin failed:", str(_e_pin)[:100])
            _DOE = getattr(create, "DurationOverrunError", None)
            _last_vd_rec = None
            _last_vd_checks = None
            # Wave 4: 8 taste attempts — provider transients
            # (TTS + channel 429s) must not eat the rework budget
            # (ta57e032: sustained Groq 429s exhausted 6).
            for attempt in range(8 if _taste_prof else 4):  # dec15: 2 let duration retry fall off loop (res None, 615a9ad1)
                try:
                    # v28: the last 5 looks (from KV, via the job) so the look never
                    # repeats — only the v2 engine (doc.py, pick_look) takes it.
                    kw = {"recent": j.get("recent", "")}
                    if hasattr(create, "pick_look"):
                        kw["recent_styles"] = j.get("recent_styles") or []
                    if _ref is not None and hasattr(create, "synth_voice"):
                        kw["ref_voice"] = _ref
                    if getattr(create, "AMENDMENTS", False):
                        kw["amendments"] = amend
                    # v79: the contract (spec + resolved config) rides
                    # into the engine — every step renders FROM it.
                    # Only when the spec is non-empty (see the long
                    # call): an empty spec is no contract.
                    if _cfg is not None and (_spec or _taste_prof):
                        kw["spec"] = _spec
                        kw["cfg"] = _cfg
                    res = await create.make_video(_brief_run, _chat, notify=note, **kw)
                    print("look", res.get("plan", {}).get("look"), res.get("plan", {}).get("accent"))
                    break
                except (ValueError, KeyError) as e:  # bad plan JSON -> retry once
                    if attempt:
                        raise
                except Exception as e:
                    # Blocked taste runs carry their director
                    # record on the exception — post it before any
                    # rework/failure handling so /internal/state
                    # shows the blocked verdict and defects.
                    if _taste_prof:
                        _vd_exc = (getattr(e, "video_director", None)
                                   or getattr(getattr(e, "__cause__", None),
                                              "video_director", None))
                        if _vd_exc:
                            _last_vd_rec = _vd_exc
                            _last_vd_checks = getattr(
                                e, "taste_checks", None)
                            _post_video_director(
                                _vd_exc, _last_vd_checks)
                    # A transient TTS death (NoAudioReceived and
                    # kin) must not kill the rework attempt without
                    # a taste verdict: retry the same brief
                    # boundedly; on the final attempt re-post the
                    # last director record so the job still reads
                    # back its rework verdict and defects.
                    _e_blob = f"{type(e).__name__}: {e}".lower()
                    _tts_transient = _taste_prof and any(
                        m in _e_blob for m in (
                            "noaudioreceived", "no audio",
                            "tts failed",
                            # Wave 4: a full-provider 429 at the
                            # plan stage is transient too
                            # (ta57e031 died on ChannelError).
                            "channelerror",
                            "every provider failed"))
                    if _tts_transient and attempt < 7:
                        print("taste rework: transient TTS failure, "
                              "retrying same brief:", str(e)[:150])
                        await asyncio.sleep(150 * (attempt + 1))
                        continue
                    if _tts_transient and _last_vd_rec:
                        _post_video_director(_last_vd_rec,
                                             _last_vd_checks)
                    # Best-method 2026-12-04: failure evidence —
                    # upload the workdir artifacts (compliance
                    # report, project) before this attempt ends,
                    # so a gate-blocked job is diagnosable from
                    # records instead of vanishing (Dec 4: 404s).
                    try:
                        upload_artifacts(
                            getattr(create, "LAST_WORKDIR", None))
                    except Exception as _e_ev:
                        print("failure evidence upload failed:",
                              str(_e_ev)[:120])
                    # PROOF-FIX 5: the engine's duration gate fired —
                    # re-plan ONCE with a hard word budget in the
                    # brief; a second overrun fails the job honestly
                    # (refund) instead of delivering a film whose
                    # ending was trimmed off.
                    if _DOE is not None and isinstance(e, _DOE) \
                            and attempt < (7 if _taste_prof else 3):
                        print("duration gate: re-planning with a "
                              "shorter script:", str(e)[:150])
                        _brief_run = (_brief_run +
                                      ("\nHARD LENGTH NOTE: the previous "
                                       "script's voice ran SHORT of the "
                                       "ordered length. Write noticeably "
                                       "MORE words per scene so the total "
                                       "voice fills the ordered length.")
                                      if "underrun" in str(e) else
                                      ("\nHARD LENGTH NOTE: the previous "
                                       "script's voice overran the ordered "
                                       "length. Write noticeably FEWER "
                                       "words per scene so the total voice "
                                       "fits the ordered length."))
                        continue
                    # Taste-guarantee bounded rework: a rework
                    # verdict re-plans the film ONCE with the
                    # director's defects named in the brief; a
                    # second failure is honest (refund path).
                    if attempt < (7 if _taste_prof else 3) and \
                            "delivery blocked — review rework" in str(e):
                        print("taste rework: re-planning once with "
                              "director defects:", str(e)[:200])
                        _brief_run = (_brief_run +
                                      "\nTASTE REWORK NOTE: the previous "
                                      "cut failed Julie's taste director "
                                      "review: " + str(e)[:400] +
                                      " Re-plan the failing beats with "
                                      "new visual decisions; every beat "
                                      "must visibly show its line.")
                        continue
                    raise
        size = os.path.getsize(res["path"]) / 1e6
        print("video", res["path"], round(size, 2), "MB", res.get("duration"))
        # Taste-guarantee: post Julie's own video director record to
        # the Worker (readable via /internal/state), and block the
        # upload/delivery unless the review verdict is deliver.
        if _taste_prof:
            _vd_rec = (res.get("video_director")
                       or ((res.get("plan") or {}).get("video_director")))
            _post_video_director(_vd_rec, res.get("taste_checks"))
            _vd_review = ((_vd_rec or {}).get("review")
                          or (((_vd_rec or {}).get("reviews") or [{}])[-1]))
            _vd_verdict = (_vd_review or {}).get("verdict")
            if _vd_verdict != "deliver":
                _vd_defs = (((_vd_rec or {}).get("review") or {}).get("defects") or [])
                _vd_line = ("Taste director gate: video deliver cheyyaledu — "
                            + ("; ".join(str(d)[:80] for d in _vd_defs[:3])
                               or f"review {_vd_verdict or 'missing'}"))
                print(_vd_line)
                app_state("failed", _vd_line[:290])
                return
        # Duration backstop — PROOF-FIX 5 REPLACES the v24 hard trim.
        # The v24 rule cut any over-length film to the target with
        # ffmpeg -t: on the proof short (38.5 s of voice for a 30 s
        # order) that amputated the CTA scene and the end question
        # off the delivered video. Duration is now enforced at the
        # script stage and at the engine's post-TTS gate (doc.py);
        # this backstop only refuses: within the ±2 s spec tolerance
        # the film delivers as rendered, beyond it the job fails
        # honestly (refund) — an ending is never trimmed off again.
        try:
            _bm = re.search(r"FINAL VIDEO LENGTH:\s*exactly\s*(\d+)\s*seconds", j.get("brief", "") or "")
            _target = int(_bm.group(1)) if _bm else None
        except Exception:
            _target = None
        if _target and float(res.get("duration") or 0) < _target * 0.9:
            raise RuntimeError(f"duration underrun: rendered {float(res.get('duration') or 0):.1f}s against the {_target}s ordered length")
        if _target and float(res.get("duration") or 0) > _target + 2:
            raise RuntimeError(
                f"duration overrun: rendered {float(res.get('duration') or 0):.1f}s "
                f"against the {_target}s ordered length — refusing to "
                f"hard-trim the ending off the film")
        # v78: no pre-emptive WhatsApp re-encode here any more. The old
        # fixed-1900k _wa2 swap produced ~109 MB for a 460 s video (the
        # bitrate never accounted for duration), so the WA send was
        # guaranteed to 413 — and it silently became the result-upload
        # source too. The result below uploads from the ORIGINAL file;
        # the WA copy is duration-fitted (fit_size) after delivery.
        # v99: a stop that landed during the render is honoured
        # BEFORE anything is sent or uploaded — no gate warning, no
        # result, no delivery for a cancelled job.
        raise_if_cancelled()
        qc = res.get("qc") or {}
        qcline = "" if not qc else ("\nQC ✅" if qc.get("pass") else "\nQC weak: " + "; ".join(qc.get("weak", [])[:3])[:250])
        gate_ok, gate_flaws, dropped = analysis_gate(res["path"], res.get("facts"))
        if not gate_ok:
            await wa.send_text(to, f"⚠️ Video analysis lo problem: {'; '.join(gate_flaws)[:250]}. Malli try chestha.")
            raise RuntimeError("analysis gate failed: " + "; ".join(gate_flaws))
        caption = res.get("caption", "")[:300]
        for f in dropped:
            caption = caption.replace(f, "").strip()
        if gate_flaws:
            qcline += "\nFlaws: " + "; ".join(gate_flaws)[:250]
        # v69: honest long-video + B-roll notes on the delivery caption.
        if res.get("partial"):
            qcline += f"\n⚠️ Long video partial: {res.get('chapters_done')}/{res.get('chapters_total')} chapters (job time limit) — longest completed version pampincha."
        _broll_used = res.get("broll") or []
        if _broll_used:
            qcline += f"\n🎞️ B-roll: {len(_broll_used)} stock footage clips ({', '.join(sorted({s.get('provider', '') for s in _broll_used}))})"
        # v71: honest voice line — what was actually used (never "clone").
        if res.get("voice_note"):
            qcline += f"\n🎙️ Voice: {res['voice_note']}"
        # v72: the amendment book, read back from the job record —
        # applied (with the stage that consumed each) vs missed (they
        # arrived after the last checkpoint that could use them). A
        # missed amendment is said plainly + a redo is offered; it is
        # NEVER quietly promised into a "next video".
        _am_all = amend.fetch()
        _am_applied = [it for it in _am_all if it.get("stage")]
        _am_missed = [it for it in _am_all if not it.get("stage")]
        _am_note = ""
        if _am_applied:
            _am_note = "Amendments applied: " + "; ".join(f"{it['text'][:40]} [{it['stage']}]" for it in _am_applied[:4])
            qcline += "\n✅ Add chesina changes: " + "; ".join(f"{it['text'][:50]} ({it['stage']})" for it in _am_applied[:4])
        if _am_missed:
            _am_note = (_am_note + " Amendments missed: " + "; ".join(it["text"][:40] for it in _am_missed[:3])).strip()
            qcline += "\n⚠️ Ee changes ee video ki time ki andaledhu: " + "; ".join(it["text"][:50] for it in _am_missed[:3]) + " — ivvi kavali ante \"cancel chesi malli chey\" ani cheppu; nene ee video ni aa changes tho malli chestha."
        # v79 (R-P7): every delivery carries the compliance
        # done / not-done line — what was asked, what was done, what
        # could not be done and why. No silent substitutions, ever.
        if res.get("compliance"):
            try:
                import compliance as _comp_mod
                qcline += "\n" + _comp_mod.done_not_done_line(res["compliance"])
            except Exception as e:
                print("done/not-done line failed:", str(e)[:120])
        try:
            up = fit_size(res["path"], 23)
            # v28: report the chosen style (look + motion + transition) so the
            # Worker stores it in KV (styles:<user>) for the next video's no-repeat.
            _pl = res.get("plan", {}) or {}
            # v69: the result note carries the B-roll licence trail
            # (provider page URLs) when the summary doesn't already.
            _note = (res.get("summary") or "")[:200]
            if _broll_used and "B-roll" not in _note:
                _note = (_note + " B-roll sources: " + ", ".join(s.get("source_url", "") for s in _broll_used[:3]))[:290]
            if _am_note:
                _note = (_note + " " + _am_note)[:290]
            # PROOF-FIX 1: if any brain stage fell back, the delivery
            # note SAYS SO — a deterministic stand-in is never
            # presented as brain work in the job's own report.
            _bsum = res.get("brain_status") or {}
            _bfb = [k for k, v in _bsum.items()
                    if isinstance(v, dict) and v.get("status") == "FALLBACK"]
            if _bfb:
                _note = (_note + " Brain: " + "; ".join(
                    f"{k} FALLBACK" for k in _bfb))[:290]
            # PROOF-FIX 3: one last heartbeat before the upload, so
            # the app's progress stamp is fresh at the finish line.
            try:
                app_state("running", "Video ready — upload chestunna…")
            except Exception:
                pass
            rr = httpx.post(f"{WORKER}/api/runner/result", params={"job": JOB, "note": _note,
                            "look": str(_pl.get("look", "")), "motion": str(_pl.get("motion_personality", "")),
                            "transition": str(_pl.get("transition_family", ""))}, content=open(up, "rb").read(), headers={"x-runner-key": KEY, "content-type": "video/mp4"}, timeout=300)
            print("result upload", rr.status_code)
            if rr.status_code == 200:
                mark_result_delivered()  # v78: delivered is terminal
                # v79: the contract artifacts travel with the result.
                upload_artifacts(res.get("workdir"))
        except Exception as e:
            print("result upload failed", str(e)[:200])
        # v99: last gate before the WhatsApp copy goes out — a stop
        # that landed during the upload still silences the delivery
        # (the Worker also refuses a cancelled job's result with 409).
        raise_if_cancelled()
        # v78: WhatsApp delivery is best-effort AFTER the app result —
        # job 7aee5d2a died exactly here (send_media HTTP 413 on the
        # 108 MB file) and took the delivered job down with it. Fit a
        # ≤15 MB copy for WA (duration-aware bitrate) and never raise.
        try:
            wa_path = fit_size(res["path"], 15) if size > 15.5 else res["path"]
            await wa.send_media(to, wa_path, "video", caption=f"🎬 {res['title']} ({int(res['duration'])}s, {res['lang']})\n\n{caption}{qcline}")
        except Exception as e:
            print("wa send_media failed (post-result, non-fatal):", str(e)[:200])
        try:
            httpx.post(f"{WORKER}/done", json={"to": to, "topic": res["topic"], "job": JOB}, headers={"x-runner-key": KEY}, timeout=20)
        except Exception:
            pass
    except JobCancelled:
        # v99: user stop — NOT an error path: no failed post, no WA
        # failure text. _run_job settles the job as cancelled.
        raise
    except Exception as e:
        # v78: an error AFTER the result was delivered changes nothing —
        # the video is in the app, the charge stands, the job is done.
        # Log locally and finish cleanly (no failed post, no alarming
        # WA text, no non-zero exit for a delivered job).
        if _RESULT_DELIVERED:
            print("create_job: error after result delivery (ignored):",
                  str(e)[:250])
            return
        # v75: report the failure to the Worker (refund + honest job
        # state), not only to WhatsApp — this except used to be the
        # silent-death path: WA got a text, the Worker heard nothing.
        app_state("failed", f"Video create fail ayyindi: {str(e)[:250]}")
        await wa.send_text(to, f"⚠️ Video create lo problem vachindi: {str(e)[:250]}. Malli try chestha, leda topic marchi adugu.")
        raise


def subprocess_run(cmd):
    import subprocess
    subprocess.run(cmd, check=True)


asyncio.run(main())
