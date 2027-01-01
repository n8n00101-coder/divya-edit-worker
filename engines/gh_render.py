"""GitHub parallel-chunk render leg (2027-01-01, proven Stirling route).

Proven end to end by divya-team on 2027-01-01: private repo
n8n00101-coder/julie-stirling-render, workflow "render" run
53128238702 success in 20m54s — 20 parallel ubuntu chunks x 15
frames, Blender 4.2 Eevee TAA 16 under xvfb, 1920x1080, artifacts
frames-0..19 (288 PNGs) -> ffmpeg CRF16 HD mp4 (12.0s, 24fps).
TAA16 vs 64-sample frame36 MAE 0.32/255 (no grain) — that is why
16 is the floor here, not a low-quality shortcut. Slideshow/low/
upscale delivery stays banned: qc_gate() fails closed.

This module makes that route automatic from a Julie job:
  concept -> build .blend (vendored teardown_assets module)
          -> push blend + generated workflow to the render repo
             (push is the proven trigger; workflow_dispatch when
             nothing changed)
          -> gentle-poll the run (30s, never minute-burn)
          -> download chunk artifacts
          -> verify exact frame sequence 1..N, HD PNG dims
          -> assemble ffmpeg libx264 CRF16
          -> QC gate (res/fps/frames/duration/motion) or FAIL

Auth: `gh` CLI only. Token comes from gh's own login or the
JULIE_GH_RENDER_TOKEN / GH_TOKEN env (sealed user token on the
runner). The token is passed via env to gh subprocesses, never
printed, never written to disk by this module. No token/no gh =
fail closed with the exact wall. Nothing here fakes a render.
"""
import hashlib, json, os, re, shutil, struct, subprocess, time

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "teardown_assets")
DEFAULT_REPO = "n8n00101-coder/julie-stirling-render"
BLENDER_VER = "4.2.0"
CHUNK_FRAMES = 15          # proven: 20 chunks x 15 = 288 frames
MAX_PARALLEL = 20          # proven matrix width; GH free cap-safe
SAMPLES = 16               # proven TAA16 (MAE 0.32 vs 64)
WIDTH, HEIGHT, FPS = 1920, 1080, 24
CRF = 16
POLL_SECS = 30             # gentle polling law
RUN_TIMEOUT = 3600

# Concept heroes with a vendored build module + known timeline.
CONCEPTS = {
    "stirling":   {"script": "build_stirling.py",
                   "blend": "stirling.blend", "frames": 288},
    "archimedes": {"script": "build_archimedes.py",
                   "blend": "archimedes.blend", "frames": 288},
}

WALL_NO_GH = ("render leg: gh CLI/token ledu — JULIE_GH_RENDER_TOKEN "
              "(sealed user token) runner ki raavali; fake render ivvanu")


def repo():
    return os.environ.get("JULIE_GH_RENDER_REPO") or DEFAULT_REPO


def _gh_env():
    env = dict(os.environ)
    tok = (os.environ.get("JULIE_GH_RENDER_TOKEN")
           or os.environ.get("GH_TOKEN"))
    if tok:
        env["GH_TOKEN"] = tok
    return env


def _run(cmd, cwd=None, timeout=600):
    r = subprocess.run(cmd, cwd=cwd, env=_gh_env(), capture_output=True,
                       text=True, timeout=timeout)
    return r.returncode, (r.stdout or ""), (r.stderr or "")


def status():
    """Read-only readiness: gh present + authed + repo reachable.
    Never returns or prints any token value."""
    gh = shutil.which("gh")
    if not gh:
        return {"ready": False, "wall": WALL_NO_GH, "repo": repo()}
    rc, _, _ = _run(["gh", "auth", "status"], timeout=30)
    if rc != 0:
        return {"ready": False, "wall": WALL_NO_GH, "repo": repo()}
    rc, out, _ = _run(["gh", "repo", "view", repo(),
                       "--json", "name,visibility"], timeout=60)
    if rc != 0:
        return {"ready": False, "repo": repo(),
                "wall": f"render repo {repo()} reach avvaledhu "
                        "(create/access owed); fake render ivvanu"}
    return {"ready": True, "wall": None, "repo": repo(),
            "visibility": json.loads(out).get("visibility")}


def plan_chunks(total_frames, chunk_frames=CHUNK_FRAMES,
                max_parallel=MAX_PARALLEL):
    """[(chunk_idx, start, end)] covering 1..total exactly.
    Chunk size grows only if needed to stay within max_parallel."""
    if total_frames < 1:
        raise ValueError("total_frames < 1")
    size = max(chunk_frames,
               -(-total_frames // max_parallel))
    out, s, i = [], 1, 0
    while s <= total_frames:
        out.append((i, s, min(s + size - 1, total_frames)))
        s += size; i += 1
    return out


def workflow_yaml(blend_name, total_frames, samples=SAMPLES):
    """The proven render.yml, generalized (blend/frames/samples).
    Same shape as run 53128238702: push+dispatch, matrix chunks,
    Blender 4.2 tarball, xvfb Eevee, artifact per chunk."""
    chunks = plan_chunks(total_frames)
    matrix = ",".join(str(c[0]) for c in chunks)
    size = chunks[0][2] - chunks[0][1] + 1
    return f"""name: render
on: [workflow_dispatch, push]
jobs:
  chunk:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        chunk: [{matrix}]
    steps:
      - uses: actions/checkout@v4
      - name: Install Blender + GL
        run: |
          sudo apt-get update -qq
          sudo apt-get install -y -qq xvfb libgl1-mesa-dri libegl1 libxkbcommon-x11-0 libsm6 libxi6 libxrender1 libxfixes3 > /dev/null
          wget -q https://download.blender.org/release/Blender{BLENDER_VER.rsplit('.',1)[0]}/blender-{BLENDER_VER}-linux-x64.tar.xz
          tar -xf blender-{BLENDER_VER}-linux-x64.tar.xz
      - name: Render chunk
        run: |
          mkdir -p frames
          S=$(( ${{{{ matrix.chunk }}}} * {size} + 1 ))
          E=$(( S + {size - 1} )); if [ $E -gt {total_frames} ]; then E={total_frames}; fi
          echo "frames $S-$E"
          xvfb-run -a ./blender-{BLENDER_VER}-linux-x64/blender -b {blend_name} --python-expr "import bpy; s=bpy.context.scene; s.eevee.taa_render_samples={samples}; s.render.resolution_x={WIDTH}; s.render.resolution_y={HEIGHT}; s.render.resolution_percentage=100; s.render.fps={FPS}" -o frames/f -s $S -e $E -a
          ls frames | wc -l
      - uses: actions/upload-artifact@v4
        with:
          name: frames-${{{{ matrix.chunk }}}}
          path: frames/
          retention-days: 3
"""


def build_blend(concept, workdir):
    """Run the vendored build module headless -> .blend in workdir.
    QC stills skipped (JULIE_SKIP_STILLS) — chunk render is the QC.
    Fail closed if no Blender on this host."""
    spec = CONCEPTS.get(concept)
    if not spec:
        return {"ok": False,
                "wall": f"no vendored build module for {concept!r}"}
    from engines.teardown_render import find_blender
    b = find_blender()
    if not b:
        return {"ok": False, "wall": "blend build: no Blender binary "
                "on runner host ($JULIE_BLENDER/PATH/tools)"}
    os.makedirs(workdir, exist_ok=True)
    env = dict(os.environ, OUT=workdir, JULIE_SKIP_STILLS="1",
               QC_STILLS="0")
    env.pop("RENDER_ANIM", None)
    r = subprocess.run([b, "-b", "--factory-startup", "--python",
                        os.path.join(ASSETS, spec["script"])],
                       capture_output=True, text=True, env=env,
                       timeout=1800)
    blend = os.path.join(workdir, spec["blend"])
    ok = r.returncode == 0 and os.path.isfile(blend) \
        and os.path.getsize(blend) > 100_000
    return {"ok": ok, "blend": blend if ok else None,
            "tail": (r.stdout + r.stderr)[-600:]}


def _latest_run_id(before_ids):
    rc, out, _ = _run(["gh", "run", "list", "-R", repo(),
                       "--workflow", "render", "--limit", "10",
                       "--json", "databaseId,status,event"],
                      timeout=60)
    if rc != 0:
        return None
    for run in json.loads(out or "[]"):
        if run["databaseId"] not in before_ids:
            return run["databaseId"]
    return None


def trigger(blend_path, total_frames, workdir):
    """Push blend+workflow to render repo (proven trigger), or
    workflow_dispatch if identical. Returns {ok, run_id} fail-closed.
    The blend is the only payload; no credentials are committed."""
    st = status()
    if not st["ready"]:
        return {"ok": False, "wall": st["wall"]}
    blend_name = os.path.basename(blend_path)
    clone = os.path.join(workdir, "render-repo")
    if os.path.isdir(os.path.join(clone, ".git")):
        rc, _, err = _run(["git", "-C", clone, "pull", "-q"], timeout=300)
    else:
        rc, _, err = _run(["gh", "repo", "clone", repo(), clone,
                           "--", "-q"], timeout=600)
    if rc != 0:
        return {"ok": False, "wall": f"render repo clone fail: "
                f"{err.strip()[-200:]}"}
    shutil.copyfile(blend_path, os.path.join(clone, blend_name))
    wf_dir = os.path.join(clone, ".github", "workflows")
    os.makedirs(wf_dir, exist_ok=True)
    with open(os.path.join(wf_dir, "render.yml"), "w") as f:
        f.write(workflow_yaml(blend_name, total_frames))
    # remember existing runs so we bind to OUR run, not a stale one
    rc, out, _ = _run(["gh", "run", "list", "-R", repo(),
                       "--workflow", "render", "--limit", "10",
                       "--json", "databaseId"], timeout=60)
    before = {r["databaseId"] for r in json.loads(out or "[]")} \
        if rc == 0 else set()
    _run(["git", "-C", clone, "add", "-A"], timeout=120)
    rc, _, _ = _run(["git", "-C", clone, "diff", "--cached",
                     "--quiet"], timeout=60)
    if rc != 0:  # changes staged -> commit+push triggers render
        _run(["git", "-C", clone, "-c", "user.name=julie-render",
              "-c", "user.email=julie-render@users.noreply.github.com",
              "commit", "-q", "-m",
              f"render {blend_name} {total_frames}f"], timeout=120)
        rc, _, err = _run(["git", "-C", clone, "push", "-q"],
                          timeout=600)
        if rc != 0:
            return {"ok": False,
                    "wall": f"render push fail: {err.strip()[-200:]}"}
    else:  # identical blend+workflow -> dispatch a fresh run
        rc, _, err = _run(["gh", "workflow", "run", "render",
                           "-R", repo()], timeout=120)
        if rc != 0:
            return {"ok": False, "wall": "workflow_dispatch fail: "
                    f"{err.strip()[-200:]}"}
    deadline = time.time() + 300
    while time.time() < deadline:
        rid = _latest_run_id(before)
        if rid:
            return {"ok": True, "run_id": rid, "repo": repo()}
        time.sleep(15)
    return {"ok": False, "wall": "render run kanipinchaledhu 5min lo "
            "(push ayyindhi, run bind fail) — fake claim ivvanu"}


def wait_run(run_id, timeout=RUN_TIMEOUT, poll=POLL_SECS,
             notify=None):
    """Gentle-poll until the run completes. Success only on
    conclusion=success; anything else is an honest fail."""
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        rc, out, _ = _run(["gh", "run", "view", str(run_id),
                           "-R", repo(), "--json",
                           "status,conclusion"], timeout=60)
        if rc == 0:
            d = json.loads(out)
            state = (d.get("status"), d.get("conclusion"))
            if state != last and notify:
                notify(f"render run {run_id}: {state[0]}"
                       + (f"/{state[1]}" if state[1] else ""))
            last = state
            if d.get("status") == "completed":
                return {"ok": d.get("conclusion") == "success",
                        "status": d.get("status"),
                        "conclusion": d.get("conclusion")}
        time.sleep(poll)
    return {"ok": False, "status": "timeout",
            "conclusion": None,
            "wall": f"render run {run_id} {timeout}s lo complete "
                    "kaaledhu"}


def download_frames(run_id, dest):
    os.makedirs(dest, exist_ok=True)
    rc, _, err = _run(["gh", "run", "download", str(run_id),
                       "-R", repo(), "-D", dest], timeout=1800)
    if rc != 0:
        return {"ok": False,
                "wall": f"artifact download fail: {err.strip()[-200:]}"}
    return {"ok": True, "dir": dest}


_FRAME_RE = re.compile(r"f(\d{4})\.png$")


def collect_frames(root):
    """All fNNNN.png under root -> {frame_no: path}. Duplicates with
    different bytes are a hard error (chunk overlap corruption)."""
    found = {}
    for dirpath, _, files in os.walk(root):
        for fn in files:
            m = _FRAME_RE.search(fn)
            if not m:
                continue
            n, p = int(m.group(1)), os.path.join(dirpath, fn)
            if n in found:
                h = lambda q: hashlib.sha256(
                    open(q, "rb").read()).hexdigest()
                if h(found[n]) != h(p):
                    raise ValueError(f"frame {n} duplicate, bytes differ")
                continue
            found[n] = p
    return found


def png_dims(path):
    with open(path, "rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", head[16:24])


def verify_frames(root, total_frames, width=WIDTH, height=HEIGHT):
    """Exact sequence 1..N, every PNG at HD dims, real motion
    (distinct hashes — slideshow frames fail here)."""
    try:
        found = collect_frames(root)
    except ValueError as e:
        return {"ok": False, "wall": str(e)}
    missing = [n for n in range(1, total_frames + 1) if n not in found]
    extra = sorted(n for n in found if n > total_frames)
    if missing or extra:
        return {"ok": False, "found": len(found),
                "wall": f"frames incomplete: missing {missing[:12]}"
                        f"{'...' if len(missing) > 12 else ''} "
                        f"extra {extra[:6]}"}
    bad_dims, hashes = [], set()
    for n in range(1, total_frames + 1):
        if png_dims(found[n]) != (width, height):
            bad_dims.append(n)
        hashes.add(hashlib.sha256(
            open(found[n], "rb").read()).hexdigest())
    if bad_dims:
        return {"ok": False,
                "wall": f"frames not {width}x{height}: {bad_dims[:12]}"}
    distinct = len(hashes) / total_frames
    if distinct < 0.9:
        return {"ok": False, "distinct_ratio": round(distinct, 3),
                "wall": "slideshow suspect: distinct frames "
                        f"{len(hashes)}/{total_frames} — delivery banned"}
    return {"ok": True, "frames": total_frames, "found": found,
            "distinct_ratio": round(distinct, 3)}


def assemble(found, total_frames, out_mp4, fps=FPS):
    """Staged symlink sequence -> ffmpeg libx264 CRF16 HD.
    One final encode, faststart, yuv420p."""
    stage = out_mp4 + ".frames"
    shutil.rmtree(stage, ignore_errors=True)
    os.makedirs(stage)
    for n in range(1, total_frames + 1):
        os.symlink(os.path.abspath(found[n]),
                   os.path.join(stage, f"f{n:04d}.png"))
    cmd = ["ffmpeg", "-y", "-framerate", str(fps),
           "-i", os.path.join(stage, "f%04d.png"),
           "-c:v", "libx264", "-crf", str(CRF), "-preset", "medium",
           "-pix_fmt", "yuv420p", "-r", str(fps),
           "-movflags", "+faststart", out_mp4]
    r = subprocess.run(cmd, capture_output=True, text=True,
                       timeout=1800)
    shutil.rmtree(stage, ignore_errors=True)
    # size is NOT the gate (flat scenes compress tiny at CRF16);
    # qc_gate() on the file itself decides delivery.
    ok = r.returncode == 0 and os.path.isfile(out_mp4) \
        and os.path.getsize(out_mp4) > 10_000
    return {"ok": ok, "mp4": out_mp4 if ok else None,
            "tail": (r.stdout + r.stderr)[-400:]}


def qc_gate(mp4, total_frames, fps=FPS, width=WIDTH, height=HEIGHT):
    """Delivery gate on the assembled file itself (ffprobe truth):
    h264, exact HD, exact fps, frame count, duration. Any miss =
    no delivery, exact reason."""
    if not os.path.isfile(mp4):
        return {"ok": False, "wall": "mp4 ledu"}
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-count_frames", "-select_streams",
         "v:0", "-show_entries",
         "stream=codec_name,width,height,r_frame_rate,nb_read_frames",
         "-show_entries", "format=duration,size,bit_rate",
         "-of", "json", mp4], capture_output=True, text=True,
        timeout=600)
    if r.returncode != 0:
        return {"ok": False, "wall": f"ffprobe fail: {r.stderr[-200:]}"}
    d = json.loads(r.stdout)
    s = (d.get("streams") or [{}])[0]
    fmt = d.get("format") or {}
    checks = {
        "codec_h264": s.get("codec_name") == "h264",
        "hd_exact": (s.get("width"), s.get("height")) == (width, height),
        "fps_exact": s.get("r_frame_rate") == f"{fps}/1",
        "frames_exact": int(s.get("nb_read_frames") or 0) == total_frames,
        "duration_ok": abs(float(fmt.get("duration") or 0)
                           - total_frames / fps) < 0.6,
    }
    return {"ok": all(checks.values()), "checks": checks,
            "width": s.get("width"), "height": s.get("height"),
            "fps": s.get("r_frame_rate"),
            "frames": int(s.get("nb_read_frames") or 0),
            "duration_s": round(float(fmt.get("duration") or 0), 2),
            "size_mb": round(int(fmt.get("size") or 0) / 1e6, 2),
            "bitrate_mbps": round(int(fmt.get("bit_rate") or 0) / 1e6, 2),
            "crf": CRF,
            "wall": None if all(checks.values()) else
                    "QC fail: " + ",".join(
                        k for k, v in checks.items() if not v)}


def render_concept(concept, workdir, notify=None, dry_run=False):
    """Full automatic leg for one concept hero. dry_run = plan only
    (chunk plan + workflow + readiness), triggers nothing."""
    spec = CONCEPTS.get(concept)
    if not spec:
        return {"ok": False,
                "wall": f"no GH render route for {concept!r} yet"}
    total = spec["frames"]
    plan = {"concept": concept, "frames": total, "fps": FPS,
            "chunks": plan_chunks(total), "samples": SAMPLES,
            "repo": repo(), "crf": CRF}
    if dry_run:
        return {"ok": True, "dry_run": True, "plan": plan,
                "status": status(),
                "workflow": workflow_yaml(spec["blend"], total)}
    os.makedirs(workdir, exist_ok=True)
    b = build_blend(concept, workdir)
    if not b["ok"]:
        return {"ok": False, "stage": "build_blend",
                "wall": b.get("wall") or b.get("tail")}
    return render_blend(b["blend"], concept, workdir, total,
                        notify=notify, plan=plan)


def render_blend(blend_path, concept, workdir, total=288,
                 notify=None, plan=None):
    """Generated/hand blend -> GH parallel chunks -> HD QC gate.
    Concept-builder blends enter here (2027-01-01 wire): same
    proven route, no vendored-module requirement."""
    plan = plan or {"concept": concept, "frames": total,
                    "fps": FPS, "chunks": plan_chunks(total),
                    "samples": SAMPLES, "repo": repo(), "crf": CRF}
    if not os.path.isfile(blend_path) or \
            os.path.getsize(blend_path) < 100_000:
        return {"ok": False, "stage": "build_blend",
                "wall": f"blend missing/small: {blend_path}"}
    os.makedirs(workdir, exist_ok=True)
    if notify:
        notify(f"{concept} blend ready — GitHub parallel chunks "
               f"({len(plan['chunks'])} chunks, {total} frames HD)")
    t = trigger(blend_path, total, workdir)
    if not t["ok"]:
        return {"ok": False, "stage": "trigger", "wall": t["wall"]}
    w = wait_run(t["run_id"], notify=notify)
    if not w["ok"]:
        return {"ok": False, "stage": "wait_run", "run_id": t["run_id"],
                "wall": w.get("wall") or
                f"render run {w.get('conclusion')}"}
    dl = download_frames(t["run_id"],
                         os.path.join(workdir, "gh-frames"))
    if not dl["ok"]:
        return {"ok": False, "stage": "download", "wall": dl["wall"]}
    v = verify_frames(dl["dir"], total)
    if not v["ok"]:
        return {"ok": False, "stage": "verify_frames",
                "wall": v["wall"]}
    mp4 = os.path.join(workdir, f"{concept}-hd.mp4")
    a = assemble(v["found"], total, mp4)
    if not a["ok"]:
        return {"ok": False, "stage": "assemble", "wall": a["tail"]}
    qc = qc_gate(mp4, total)
    if not qc["ok"]:
        return {"ok": False, "stage": "qc_gate", "wall": qc["wall"],
                "qc": qc}
    return {"ok": True, "mp4": mp4, "run_id": t["run_id"],
            "repo": repo(), "qc": qc,
            "distinct_ratio": v["distinct_ratio"], "plan": plan}
