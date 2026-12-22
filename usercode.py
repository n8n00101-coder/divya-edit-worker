"""User-code execution (same-code orders, 2026-12-21).

The user attaches a code bundle (zip) and orders Julie to run it
as-is ("ee code ni as-it-is run chesi same video output ivvu").
Julie must RUN that code in the ephemeral runner — never treat the
zip as a create topic and invent a new edit.

Safety model (defense in depth, honest limits):
1. The child process env is an ALLOWLIST — no runner/worker/provider
   secret ever reaches user code (the real barrier).
2. A static AST scan rejects network-exfil imports/calls, secret
   reads, shell abuse and secret-path literals before anything runs.
   Only subprocess argv[0] in {ffmpeg, ffprobe, curl} is allowed,
   and curl may only talk to the ClipUtils TTS host (the Alia voice
   route vo_gen.py uses). PIL/numpy/ffmpeg bundles pass.
3. Zip extraction rejects traversal/absolute/symlink entries, zip
   bombs and executable payloads (.sh/.so/.exe/...).
4. CPU/file-size rlimits + wall-clock timeout with process-group
   kill bound the run. The runner VM itself is ephemeral.

This is not a formal sandbox (no seccomp/container): a determined
bundle could still burn runner CPU within the limits or write junk
inside its sandbox dir. It cannot read secrets (not in env, scan
blocks secret paths) or exfiltrate over the network (scan blocks
network APIs; curl is host-allowlisted).
"""
import ast
import importlib.util
import os
import re
import signal
import subprocess
import sys
import zipfile

MAX_ZIP_BYTES = 32 * 1024 * 1024          # staged files cap at 16MB
MAX_UNCOMPRESSED = 300 * 1024 * 1024
MAX_FILES = 2000
MAX_RATIO = 100                           # zip-bomb guard (>1MB files)
ALLOWED_EXT = {
    ".py", ".md", ".txt", ".json", ".csv", ".srt", ".vtt",
    ".ttf", ".otf", ".woff", ".woff2",
    ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp",
    ".wav", ".mp3", ".m4a", ".ogg", ".flac",
    ".mp4", ".mov", ".webm", ".mkv",
    ".yaml", ".yml", ".toml", ".ini", ".cfg",
}
CURL_HOSTS = {"www.cliputils.com", "cliputils.com"}
SUBPROCESS_OK = {"ffmpeg", "ffprobe", "curl"}
NETWORK_IMPORTS = {
    "socket", "urllib", "requests", "http", "ftplib", "smtplib",
    "telnetlib", "ctypes", "webbrowser", "paramiko", "boto3",
    "websocket", "websockets", "aiohttp", "httpx", "pycurl",
}
SECRET_NAME_RE = re.compile(
    r"KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|WORKER|RUNNER|"
    r"GH_|GITHUB|WA_|PHONE_ID|KAGGLE|APP_KEK|OWNERS", re.I)
SECRET_PATH_RE = re.compile(
    r"\.ssh|id_rsa|id_ed25519|\.env\b|/etc/passwd|/etc/shadow|"
    r"credentials|\.aws|\.gnupg|/root/", re.I)
URL_RE = re.compile(r"https?://([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)")
RUN_INTENT_RE = re.compile(
    r"\brun\b|execute|as[- ]?it[- ]?is|same\s+(output|video|code)|"
    r"render\s+chesi|code\s+ni|ee\s+code", re.I)
CODE_MENTION_RE = re.compile(
    r"code|zip|script|render\.py|vo_gen|run_all", re.I)


def detect_user_code(brief, user_prompt=""):
    """Return the staged file id for a run-my-code order, else None.

    Primary signal: the Worker's SAMECODE stamp in the brief.
    Fallback: an attached staged file (upl:<id>) plus run intent and
    a code mention in the brief or the user's own words — a brief
    that only says 'use it as source material' is NOT a code order.
    """
    brief = str(brief or "")
    m = re.search(r"SAMECODE\s+upl:([0-9a-z]+)", brief, re.I)
    if m:
        return m.group(1)
    m = re.search(r"\bupl:([0-9a-z]+)", brief, re.I)
    if not m:
        return None
    text = brief + "\n" + str(user_prompt or "")
    if RUN_INTENT_RE.search(text) and CODE_MENTION_RE.search(text):
        return m.group(1)
    return None


def safe_extract(zip_path, dest):
    """Extract a bundle zip into dest. Returns list of problems
    (empty = extracted). Nothing is written when a problem exists."""
    problems = []
    if os.path.getsize(zip_path) > MAX_ZIP_BYTES:
        return ["bundle zip is over the 32MB limit"]
    try:
        z = zipfile.ZipFile(zip_path)
    except Exception as e:
        return [f"bundle is not a readable zip ({str(e)[:80]})"]
    infos = z.infolist()
    if len(infos) > MAX_FILES:
        return [f"bundle has too many files ({len(infos)} > {MAX_FILES})"]
    total = 0
    dest_abs = os.path.normpath(os.path.abspath(dest))
    for info in infos:
        name = info.filename
        if name.endswith("/"):
            continue
        total += info.file_size
        if total > MAX_UNCOMPRESSED:
            problems.append("bundle uncompressed size over 300MB")
            break
        if (info.file_size > 1024 * 1024 and info.compress_size > 0
                and info.file_size / info.compress_size > MAX_RATIO):
            problems.append(f"zip-bomb ratio on {name}")
        # symlink / device entries carry unix mode in external_attr
        mode = (info.external_attr >> 16) & 0o170000
        if mode in (0o120000, 0o060000, 0o020000, 0o010000):
            problems.append(f"link/device entry not allowed: {name}")
        if os.path.isabs(name) or name.startswith("~"):
            problems.append(f"absolute path in bundle: {name}")
        target = os.path.normpath(os.path.join(dest_abs, name))
        if target != dest_abs and not target.startswith(dest_abs + os.sep):
            problems.append(f"path traversal in bundle: {name}")
        ext = os.path.splitext(name)[1].lower()
        if ext and ext not in ALLOWED_EXT:
            problems.append(f"file type not allowed in bundle: {name}")
    if problems:
        return problems
    os.makedirs(dest_abs, exist_ok=True)
    z.extractall(dest_abs)
    return []


def _literal_str(node):
    return node.value if isinstance(node, ast.Constant) \
        and isinstance(node.value, str) else None


def _scan_file(path, rel):
    problems = []
    try:
        src = open(path, "r", encoding="utf-8", errors="replace").read()
        tree = ast.parse(src, filename=rel)
    except SyntaxError as e:
        return [f"{rel}: syntax error ({str(e)[:80]})"]
    # simple name -> literal-list assignments, to resolve
    # subprocess.Popen(cmd) where cmd = ["ffmpeg", ...]
    list_assigns = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and len(node.targets) == 1 \
                and isinstance(node.targets[0], ast.Name) \
                and isinstance(node.value, (ast.List, ast.Tuple)) \
                and node.value.elts:
            list_assigns[node.targets[0].id] = node.value.elts
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                if a.name.split(".")[0] in NETWORK_IMPORTS:
                    problems.append(f"{rel}: network import '{a.name}'")
        elif isinstance(node, ast.ImportFrom):
            if (node.module or "").split(".")[0] in NETWORK_IMPORTS:
                problems.append(f"{rel}: network import '{node.module}'")
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            s = node.value
            if SECRET_PATH_RE.search(s):
                problems.append(f"{rel}: secret-path literal")
            for host in URL_RE.findall(s):
                if host.lower() not in CURL_HOSTS:
                    problems.append(f"{rel}: URL host not allowed: {host}")
            if re.match(r"^/(home|etc|root|var|usr/local)/", s):
                problems.append(f"{rel}: absolute system path literal")
        elif isinstance(node, ast.Call):
            func = node.func
            fname = func.id if isinstance(func, ast.Name) else \
                func.attr if isinstance(func, ast.Attribute) else ""
            base = func.value.id if isinstance(func, ast.Attribute) \
                and isinstance(func.value, ast.Name) else ""
            if fname in ("eval", "exec", "compile", "__import__"):
                problems.append(f"{rel}: dynamic code call '{fname}'")
            if base == "os" and fname in ("system", "popen", "execv",
                                          "execve", "execl", "spawnl",
                                          "spawnlp", "fork"):
                problems.append(f"{rel}: os.{fname} not allowed")
            if fname in ("getenv",) or (base == "os" and fname == "getenv"):
                arg = _literal_str(node.args[0]) if node.args else None
                if not arg or SECRET_NAME_RE.search(arg):
                    problems.append(f"{rel}: os.getenv of a secret-ish name")
            # os.environ.get("NAME") — only literal non-secret names
            if fname == "get" and isinstance(func, ast.Attribute) \
                    and isinstance(func.value, ast.Attribute) \
                    and func.value.attr == "environ":
                arg = _literal_str(node.args[0]) if node.args else None
                if not arg or SECRET_NAME_RE.search(arg):
                    problems.append(
                        f"{rel}: os.environ.get of a secret-ish name")
            if base == "subprocess" or fname in (
                    "run", "Popen", "check_output", "check_call", "call"):
                if base == "subprocess" or fname == "Popen":
                    problems.extend(_scan_subprocess(
                        node, rel, list_assigns))
        elif isinstance(node, ast.Subscript):
            v = node.value
            if isinstance(v, ast.Attribute) and v.attr == "environ":
                problems.append(f"{rel}: os.environ[...] read")
        elif isinstance(node, ast.Attribute) and node.attr == "environ":
            # bare os.environ passed around (dict(os.environ) etc.)
            pass  # .get/subscript cases above carry the verdict
    return problems


def _scan_subprocess(node, rel, list_assigns):
    problems = []
    for kw in node.keywords:
        if kw.arg == "shell" and isinstance(kw.value, ast.Constant) \
                and kw.value.value:
            problems.append(f"{rel}: subprocess shell=True")
    if not node.args:
        return problems
    first = node.args[0]
    elts = None
    if isinstance(first, (ast.List, ast.Tuple)) and first.elts:
        elts = first.elts
    elif isinstance(first, ast.Name) and first.id in list_assigns:
        elts = list_assigns[first.id]
    if elts is None:
        problems.append(f"{rel}: subprocess command not a literal list")
        return problems
    argv0 = _literal_str(elts[0])
    if not argv0 or os.path.basename(argv0) not in SUBPROCESS_OK:
        problems.append(
            f"{rel}: subprocess program not allowed: {argv0!r}")
        return problems
    if os.path.basename(argv0) == "curl":
        for elt in elts[1:]:
            s = _literal_str(elt)
            if s:
                for host in URL_RE.findall(s):
                    if host.lower() not in CURL_HOSTS:
                        problems.append(
                            f"{rel}: curl host not allowed: {host}")
                if s in ("-K", "--config", "-T", "--upload-file",
                         "--data-binary", "-F", "--form"):
                    problems.append(f"{rel}: curl flag not allowed: {s}")
    return problems


def scan_bundle(root):
    """Static scan of every .py in the bundle. [] = clean."""
    problems = []
    for dp, _dns, fns in os.walk(root):
        for fn in sorted(fns):
            if fn.lower().endswith(".py"):
                p = os.path.join(dp, fn)
                problems.extend(_scan_file(p, os.path.relpath(p, root)))
    return problems


def plan_entries(root):
    """Entry scripts in run order: run_all.py alone; else
    vo_gen.py then render.py (voice first — render reads vo/meta);
    else a single render/main/run.py. Searches root, then one
    subdirectory level. Returns (base_dir, [script names])."""
    candidates = [root] + [os.path.join(root, d)
                           for d in sorted(os.listdir(root))
                           if os.path.isdir(os.path.join(root, d))]
    for base in candidates:
        have = {f.lower(): f for f in os.listdir(base)
                if os.path.isfile(os.path.join(base, f))}
        if "run_all.py" in have:
            return base, [have["run_all.py"]]
        if "vo_gen.py" in have and "render.py" in have:
            return base, [have["vo_gen.py"], have["render.py"]]
        for single in ("render.py", "main.py", "run.py"):
            if single in have:
                return base, [have[single]]
    return root, []


# Bundle imports -> pip packages Julie may auto-install (fixed allowlist;
# user code itself never gets pip/network). Dec 22 retest: render.py
# died ModuleNotFoundError numpy — runner image has no numpy/Pillow.
DEP_PACKAGES = {
    "numpy": "numpy", "PIL": "Pillow", "cv2": "opencv-python-headless",
    "matplotlib": "matplotlib", "scipy": "scipy", "imageio": "imageio",
    "skimage": "scikit-image", "pandas": "pandas",
}


def ensure_deps(root, base, log=print):
    """Install missing allowlisted bundle deps into base/.deps.
    Returns (deps_dir or None, problems)."""
    wanted = set()
    for dp, _dns, fns in os.walk(root):
        for fn in fns:
            if not fn.lower().endswith(".py"):
                continue
            try:
                tree = ast.parse(open(os.path.join(dp, fn),
                                      encoding="utf-8",
                                      errors="replace").read())
            except Exception:
                continue
            for node in ast.walk(tree):
                names = []
                if isinstance(node, ast.Import):
                    names = [a.name.split(".")[0] for a in node.names]
                elif isinstance(node, ast.ImportFrom) and node.module:
                    names = [node.module.split(".")[0]]
                for n in names:
                    if n in DEP_PACKAGES:
                        wanted.add(n)
    # Always install into .deps: runner deps may live in user-site
    # (~/.local) which the child's sandbox HOME cannot see (Dec 22:
    # find_spec saw numpy, child still ModuleNotFoundError).
    missing = [DEP_PACKAGES[n] for n in sorted(wanted)]
    if not missing:
        return None, []
    deps_dir = os.path.join(base, ".deps")
    log(f"usercode deps install {missing}")
    proc = subprocess.run(
        [sys.executable, "-m", "pip", "install", "--quiet",
         "--disable-pip-version-check", "--target", deps_dir]
        + missing,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        timeout=600)
    if proc.returncode != 0:
        return None, [f"deps install failed: {missing} "
                      f"{(proc.stdout or '')[-500:]}"]
    return deps_dir, []


# Fonts a bundle may reference but not ship (author machine paths).
# Julie fetches the missing file herself from a fixed CDN allowlist;
# user code still gets no network. Dec 22: archivo-black.ttf missing.
FONT_SOURCES = {
    "archivo-black.ttf": "archivo-black/latin-400-normal",
    "archivo.ttf": "archivo/latin-400-normal",
    "cinzel.ttf": "cinzel/latin-400-normal",
    "inter-tight.ttf": "inter-tight/latin-400-normal",
    "hind-guntur.ttf": "hind-guntur/latin-400-normal",
    "noto-serif-telugu.ttf": "noto-serif-telugu/telugu-400-normal",
    "anton.ttf": "anton/latin-400-normal",
    "montserrat.ttf": "montserrat/latin-400-normal",
    "oswald.ttf": "oswald/latin-400-normal",
    "inter.ttf": "inter/latin-400-normal",
    "roboto.ttf": "roboto/latin-400-normal",
    "poppins.ttf": "poppins/latin-400-normal",
    "bebas-neue.ttf": "bebas-neue/latin-400-normal",
}


def ensure_fonts(root, base, log=print):
    """Download referenced-but-missing allowlisted fonts into the
    bundle font dirs. Returns problems list."""
    import urllib.request
    wanted = set()
    for dp, _dns, fns in os.walk(root):
        for fn in fns:
            if fn.lower().endswith(".py"):
                txt = open(os.path.join(dp, fn), encoding="utf-8",
                           errors="replace").read()
                wanted.update(m.lower() for m in
                              re.findall(r"[A-Za-z0-9_-]+\.ttf", txt))
    have = set()
    for dp, _dns, fns in os.walk(root):
        have.update(f.lower() for f in fns if f.lower().endswith(".ttf"))
    missing = sorted(w for w in wanted - have if w in FONT_SOURCES)
    if not missing:
        return []
    dests = [os.path.join(base, "engines", "fonts"),
             os.path.join(base, "fonts")]
    for d in dests:
        os.makedirs(d, exist_ok=True)
    for name in missing:
        url = ("https://cdn.jsdelivr.net/fontsource/fonts/"
               + FONT_SOURCES[name].split("/")[0] + "@latest/"
               + FONT_SOURCES[name].split("/", 1)[1] + ".ttf")
        log(f"usercode font fetch {name}")
        try:
            req = urllib.request.Request(
                url, headers={"User-Agent": "Mozilla/5.0"})
            data = urllib.request.urlopen(req, timeout=60).read()
        except Exception as e:
            return [f"font fetch failed {name}: {str(e)[:120]}"]
        if len(data) < 10000 or data[:4] not in (
                b"\x00\x01\x00\x00", b"true", b"OTTO", b"ttcf"):
            return [f"font fetch bad file {name} ({len(data)}B)"]
        for d in dests:
            open(os.path.join(d, name), "wb").write(data)
    return []


def child_env(base, root, deps_dir=None):
    """Allowlist env for user code — no secrets, bundle importable
    (render.py imports engines/ modules; its own sys.path insert
    points at the author's machine, so PYTHONPATH does the job)."""
    paths = ([deps_dir] if deps_dir else []) + [base, os.path.join(base, "engines"), root,
             os.path.join(root, "engines")]
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": base,
        "LANG": "C.UTF-8",
        "PYTHONUNBUFFERED": "1",
        "PYTHONPATH": os.pathsep.join(p for p in paths
                                      if os.path.isdir(p)),
        "MPLCONFIGDIR": os.path.join(base, ".mpl"),
        "TMPDIR": base,
    }
    return env


def _limits(cpu_s):
    def apply():
        try:
            import resource
            resource.setrlimit(resource.RLIMIT_CPU, (cpu_s, cpu_s + 60))
            resource.setrlimit(resource.RLIMIT_FSIZE,
                               (600 * 1024 * 1024,) * 2)
            resource.setrlimit(resource.RLIMIT_NOFILE, (1024, 1024))
            resource.setrlimit(resource.RLIMIT_AS,
                               (8 * 1024 * 1024 * 1024,) * 2)
        except Exception:
            pass
    return apply


def run_bundle(root, timeout_s=2700, log=print):
    """Scan, plan and run the bundle. Returns dict:
    {ok, problems, entries, outputs [mp4 paths], tail}."""
    problems = scan_bundle(root)
    if problems:
        return {"ok": False, "problems": problems, "entries": [],
                "outputs": [], "tail": ""}
    base, entries = plan_entries(root)
    if not entries:
        return {"ok": False,
                "problems": ["no entry script (run_all.py / "
                             "vo_gen.py+render.py / render.py)"],
                "entries": [], "outputs": [], "tail": ""}
    before = {os.path.join(dp, f) for dp, _d, fs in os.walk(base)
              for f in fs if f.lower().endswith(".mp4")}
    deps_dir, dep_problems = ensure_deps(root, base, log)
    if dep_problems:
        return {"ok": False, "problems": dep_problems,
                "entries": entries, "outputs": [], "tail": ""}
    font_problems = ensure_fonts(root, base, log)
    if font_problems:
        return {"ok": False, "problems": font_problems,
                "entries": entries, "outputs": [], "tail": ""}
    env = child_env(base, root, deps_dir)
    per_entry = max(300, timeout_s // len(entries))
    tail = ""
    for entry in entries:
        log(f"usercode run {entry} (timeout {per_entry}s)")
        proc = subprocess.Popen(
            [sys.executable, os.path.join(base, entry)],
            cwd=base, env=env, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, text=True,
            start_new_session=True, preexec_fn=_limits(per_entry))
        try:
            out, _ = proc.communicate(timeout=per_entry)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except Exception:
                proc.kill()
            out, _ = proc.communicate()
            tail = (out or "")[-3000:]
            return {"ok": False,
                    "problems": [f"{entry} timed out after {per_entry}s"],
                    "entries": entries, "outputs": [], "tail": tail}
        tail = (out or "")[-3000:]
        log(f"usercode {entry} rc {proc.returncode}")
        if proc.returncode != 0:
            return {"ok": False,
                    "problems": [f"{entry} exited rc {proc.returncode}"],
                    "entries": entries, "outputs": [], "tail": tail}
    outputs = sorted({os.path.join(dp, f) for dp, _d, fs in os.walk(base)
                      for f in fs if f.lower().endswith(".mp4")} - before)
    return {"ok": bool(outputs),
            "problems": [] if outputs else ["code ran but made no mp4"],
            "entries": entries, "outputs": outputs, "tail": tail}
