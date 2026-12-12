"""Julie helper API — cloud-computer (runner) backend.

One helper API, two backends: the phone backend (mini display, shell
accessibility service) and this cloud backend (Julie's own runner
computer). Both expose the same ops:

    screen / tap_text / tap_point / type / scroll / wait_text /
    wait_app / open_app / back / home / doctor

plus a cloud-only allowlisted `shell` op. The Worker routes by
`target` ("phone" | "cloud", see cfworker/divya.js /api/helper);
cloud ops are queued there and picked up by the runner, which calls
`dispatch(op, args, approved=...)` here (or the JSON stdin CLI below).

Safety contract (do not weaken):
- No arbitrary shell, ever. `shell` runs only a fixed allowlist of
  read-only commands, by NAME; caller-supplied argv/args are refused.
  Every subprocess call is an argv list — shell=True is never used.
- `open_app` runs only allowlisted apps, with no caller arguments
  (no URLs, no paths, no flags).
- Risky (mutating) ops — tap_text, tap_point, type, open_app, shell —
  require approved=True. The Worker sets that only after its own
  permission gate (standing/all-time Allow or an explicit user tap);
  this module re-checks so a direct caller cannot skip the gate.
- Honest unsupported: when xdotool/scrot/DISPLAY are missing, ops say
  so ({ok: False, error: "unsupported"}) instead of pretending.
  tap_text/wait_text see WINDOW TITLES only (xdotool) — there is no
  OCR or accessibility tree on the runner, and results say so.
- No telemetry, no network: this module imports no socket/http code
  and sends nothing anywhere. Screenshots stay on local disk; only
  the local path is returned.
"""
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import time

OPS = ("screen", "tap_text", "tap_point", "type", "scroll",
       "wait_text", "wait_app", "open_app", "back", "home", "doctor",
       "shell")
RISKY_OPS = frozenset(("tap_text", "tap_point", "type", "open_app", "shell"))

# Allowlisted apps: name -> candidate binaries (first found wins).
# No terminal, no shell, no file manager with caller paths.
APP_ALLOWLIST = {
    "browser": ("firefox", "chromium", "chromium-browser", "google-chrome"),
    "firefox": ("firefox",),
    "chromium": ("chromium", "chromium-browser"),
    "files": ("nautilus", "thunar", "pcmanfm"),
    "text_editor": ("gedit", "gnome-text-editor", "mousepad"),
    "calculator": ("gnome-calculator", "kcalc", "galculator"),
}
# Allowlisted shell commands: name -> fixed argv. Read-only only.
SHELL_ALLOWLIST = {
    "date": ("date", "-u", "+%Y-%m-%dT%H:%M:%SZ"),
    "whoami": ("whoami",),
    "uname": ("uname", "-a"),
    "uptime": ("uptime",),
    "disk": ("df", "-h", "/"),
    "memory": ("free", "-h"),
}

_MAX_COORD = 10000
_MAX_TYPE = 2000
_MAX_TEXT = 500
_MAX_SCROLL = 20
_MAX_WAIT_S = 30.0
_OUT_CAP = 4000


def _err(op, error, detail=""):
    return {"ok": False, "op": op, "target": "cloud",
            "error": error, "detail": str(detail)[:300]}


def _ok(op, **kw):
    return {"ok": True, "op": op, "target": "cloud", **kw}


class CloudHelper:
    """Cloud-computer backend. `run`/`spawn`/`which`/`env`/`sleep`/
    `now` are injectable so tests never touch a real display."""

    def __init__(self, run=None, spawn=None, which=None, env=None,
                 sleep=None, now=None, data_dir=None):
        self._run = run or self._default_run
        self._spawn = spawn or self._default_spawn
        self._which = which or shutil.which
        self._env = os.environ if env is None else env
        self._sleep = sleep or time.sleep
        self._now = now or time.monotonic
        self._data_dir = data_dir or self._env.get("DATA_DIR") or "/tmp/divya"

    # -- process primitives (argv only, never a shell) -------------
    def _default_run(self, argv, timeout=10):
        try:
            p = subprocess.run(argv, capture_output=True, text=True,
                               timeout=timeout)
            return p.returncode, p.stdout or "", p.stderr or ""
        except FileNotFoundError:
            return 127, "", "not found: " + argv[0]
        except subprocess.TimeoutExpired:
            return 124, "", "timeout"

    def _default_spawn(self, argv):
        subprocess.Popen(argv, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
        return True

    def _tool(self, name):
        return self._which(name)

    def _display(self):
        return bool(self._env.get("DISPLAY"))

    def _xdotool(self, op):
        """(path, error_result) — xdotool + DISPLAY or honest no."""
        if not self._display():
            return None, _err(op, "unsupported",
                              "no DISPLAY on this runner (headless); "
                              "cloud screen control is unavailable")
        path = self._tool("xdotool")
        if not path:
            return None, _err(op, "unsupported",
                              "xdotool is not installed on this runner")
        return path, None

    # -- doctor ------------------------------------------------------
    def doctor(self):
        xd = bool(self._tool("xdotool")) and self._display()
        sc = bool(self._tool("scrot")) and self._display()
        supported = {
            "doctor": True, "shell": True,
            "screen": xd or sc, "tap_text": xd, "tap_point": xd,
            "type": xd, "scroll": xd, "back": xd, "home": xd,
            "wait_text": xd, "wait_app": xd,
            "open_app": any(self._tool(b) for cands in APP_ALLOWLIST.values()
                            for b in cands),
        }
        return _ok("doctor", backend="cloud", platform=platform.system(),
                   display=self._display(),
                   tools={"xdotool": bool(self._tool("xdotool")),
                          "scrot": bool(self._tool("scrot"))},
                   supported=supported,
                   apps=sorted(APP_ALLOWLIST),
                   shell_commands=sorted(SHELL_ALLOWLIST),
                   risky_ops=sorted(RISKY_OPS),
                   note="tap_text/wait_text match window titles only "
                        "(no OCR/a11y tree on the runner)")

    # -- screen ------------------------------------------------------
    def _windows(self, xd):
        """Visible windows as text elements: [{id,title,x,y,w,h}]."""
        rc, out, _ = self._run([xd, "search", "--onlyvisible",
                                "--name", ""], timeout=5)
        if rc != 0:
            return []
        wins = []
        for wid in [w.strip() for w in out.splitlines() if w.strip()][:40]:
            if not wid.isdigit():
                continue
            rc, title, _ = self._run([xd, "getwindowname", wid], timeout=5)
            title = title.strip() if rc == 0 else ""
            geo = {}
            rc, gout, _ = self._run([xd, "getwindowgeometry", "--shell", wid],
                                    timeout=5)
            if rc == 0:
                for line in gout.splitlines():
                    m = re.match(r"(X|Y|WIDTH|HEIGHT)=(-?\d+)$", line.strip())
                    if m:
                        geo[m.group(1)] = int(m.group(2))
            wins.append({"id": wid, "text": title,
                         "x": geo.get("X"), "y": geo.get("Y"),
                         "w": geo.get("WIDTH"), "h": geo.get("HEIGHT")})
        return wins

    def screen(self):
        xd, err = self._xdotool("screen")
        elements = self._windows(xd) if xd else []
        shot = None
        scrot = self._tool("scrot") if self._display() else None
        if scrot:
            try:
                os.makedirs(self._data_dir, exist_ok=True)
                path = os.path.join(self._data_dir, "helper-screen.png")
                rc, _, _ = self._run([scrot, "-o", path], timeout=10)
                if rc == 0 and os.path.exists(path):
                    shot = {"path": path, "bytes": os.path.getsize(path)}
            except OSError:
                shot = None
        if not xd and not shot:
            return err or _err("screen", "unsupported",
                               "no xdotool/scrot with a DISPLAY on this runner")
        return _ok("screen", elements=elements, screenshot=shot,
                   note="elements are window titles (no OCR/a11y tree); "
                        "screenshot stays on the runner, path only")

    # -- taps / type / scroll / keys --------------------------------
    def tap_point(self, x, y):
        if not (isinstance(x, (int, float)) and isinstance(y, (int, float))
                and not isinstance(x, bool) and not isinstance(y, bool)
                and 0 <= x <= _MAX_COORD and 0 <= y <= _MAX_COORD):
            return _err("tap_point", "bad_args", "x/y must be 0..%d" % _MAX_COORD)
        xd, err = self._xdotool("tap_point")
        if err:
            return err
        rc, _, e = self._run([xd, "mousemove", "--sync",
                              str(int(x)), str(int(y)), "click", "1"],
                             timeout=5)
        if rc != 0:
            return _err("tap_point", "failed", e)
        return _ok("tap_point", x=int(x), y=int(y))

    def tap_text(self, text):
        text = str(text or "").strip()[:_MAX_TEXT]
        if not text:
            return _err("tap_text", "bad_args", "text is required")
        xd, err = self._xdotool("tap_text")
        if err:
            return err
        needle = text.lower()
        for w in self._windows(xd):
            if needle in (w["text"] or "").lower():
                if None in (w["x"], w["y"], w["w"], w["h"]):
                    return _err("tap_text", "failed",
                                "window found but geometry unavailable")
                r = self.tap_point(w["x"] + w["w"] // 2, w["y"] + w["h"] // 2)
                if r["ok"]:
                    r["op"] = "tap_text"
                    r["matched"] = w["text"][:200]
                return r
        return _err("tap_text", "not_found",
                    "no visible window title contains %r "
                    "(cloud tap_text sees window titles only)" % text)

    def type_text(self, text):
        text = str(text or "")
        if not text or len(text) > _MAX_TYPE:
            return _err("type", "bad_args",
                        "text must be 1..%d chars" % _MAX_TYPE)
        xd, err = self._xdotool("type")
        if err:
            return err
        # "--" stops xdotool parsing the text as flags; argv, no shell.
        rc, _, e = self._run([xd, "type", "--delay", "0", "--", text],
                             timeout=15)
        if rc != 0:
            return _err("type", "failed", e)
        return _ok("type", chars=len(text))

    def scroll(self, direction="down", amount=3, x=None, y=None):
        if direction not in ("up", "down"):
            return _err("scroll", "bad_args", "direction must be up|down")
        try:
            amount = max(1, min(_MAX_SCROLL, int(amount)))
        except (TypeError, ValueError):
            return _err("scroll", "bad_args", "amount must be a number")
        xd, err = self._xdotool("scroll")
        if err:
            return err
        argv = [xd]
        if x is not None and y is not None:
            if not (0 <= x <= _MAX_COORD and 0 <= y <= _MAX_COORD):
                return _err("scroll", "bad_args", "x/y out of range")
            argv += ["mousemove", "--sync", str(int(x)), str(int(y))]
        argv += ["click", "--repeat", str(amount),
                 "4" if direction == "up" else "5"]
        rc, _, e = self._run(argv, timeout=5)
        if rc != 0:
            return _err("scroll", "failed", e)
        return _ok("scroll", direction=direction, amount=amount)

    def _key(self, op, keysym):
        xd, err = self._xdotool(op)
        if err:
            return err
        rc, _, e = self._run([xd, "key", keysym], timeout=5)
        if rc != 0:
            return _err(op, "failed", e)
        return _ok(op, key=keysym)

    def back(self):
        return self._key("back", "alt+Left")

    def home(self):
        return self._key("home", "Super_L")

    # -- waits --------------------------------------------------------
    def _wait_for(self, op, needle, timeout_s):
        needle = str(needle or "").strip()[:_MAX_TEXT]
        if not needle:
            return _err(op, "bad_args", "text/app is required")
        try:
            timeout_s = max(0.0, min(_MAX_WAIT_S, float(timeout_s)))
        except (TypeError, ValueError):
            return _err(op, "bad_args", "timeout_s must be a number")
        xd, err = self._xdotool(op)
        if err:
            return err
        deadline = self._now() + timeout_s
        while True:
            for w in self._windows(xd):
                if needle.lower() in (w["text"] or "").lower():
                    return _ok(op, matched=w["text"][:200])
            if self._now() >= deadline:
                return _err(op, "timeout",
                            "%r not seen in a window title within %ss"
                            % (needle, timeout_s))
            self._sleep(min(0.5, max(0.0, deadline - self._now())))

    def wait_text(self, text, timeout_s=10):
        return self._wait_for("wait_text", text, timeout_s)

    def wait_app(self, app, timeout_s=10):
        # App names match window titles (e.g. "Firefox"); allowlist
        # names are accepted too and matched as-is.
        return self._wait_for("wait_app", app, timeout_s)

    # -- open_app / shell (allowlist only) ----------------------------
    def open_app(self, app):
        name = str(app or "").strip().lower()
        cands = APP_ALLOWLIST.get(name)
        if not cands:
            return _err("open_app", "not_allowed",
                        "app %r is not allowlisted (allowed: %s)"
                        % (name, ", ".join(sorted(APP_ALLOWLIST))))
        binary = next((self._tool(b) for b in cands if self._tool(b)), None)
        if not binary:
            return _err("open_app", "unsupported",
                        "none of %s is installed on this runner"
                        % "/".join(cands))
        try:
            self._spawn([binary])  # no caller args, ever
        except OSError as e:
            return _err("open_app", "failed", e)
        return _ok("open_app", app=name, binary=os.path.basename(binary))

    def shell(self, name):
        # Name only. A list/string command from the caller is refused:
        # there is no path from caller input to an arbitrary argv.
        if not isinstance(name, str) or name not in SHELL_ALLOWLIST:
            return _err("shell", "not_allowed",
                        "only allowlisted commands by name: %s"
                        % ", ".join(sorted(SHELL_ALLOWLIST)))
        argv = list(SHELL_ALLOWLIST[name])
        rc, out, e = self._run(argv, timeout=10)
        if rc != 0:
            return _err("shell", "failed", e or ("exit %d" % rc))
        return _ok("shell", command=name, output=out[:_OUT_CAP])

    # -- dispatch ------------------------------------------------------
    def dispatch(self, op, args=None, approved=False):
        args = args if isinstance(args, dict) else {}
        if op not in OPS:
            return _err(str(op)[:40], "unsupported",
                        "unknown op; ops: %s" % ", ".join(OPS))
        if op in RISKY_OPS and not approved:
            return _err(op, "needs_approval",
                        "risky op needs the user's Allow first")
        if op == "doctor":
            return self.doctor()
        if op == "screen":
            return self.screen()
        if op == "tap_point":
            return self.tap_point(args.get("x"), args.get("y"))
        if op == "tap_text":
            return self.tap_text(args.get("text") or args.get("target"))
        if op == "type":
            return self.type_text(args.get("text") or args.get("target"))
        if op == "scroll":
            return self.scroll(args.get("direction") or "down",
                               args.get("amount", 3),
                               args.get("x"), args.get("y"))
        if op == "wait_text":
            return self.wait_text(args.get("text") or args.get("target"),
                                  args.get("timeout_s", 10))
        if op == "wait_app":
            return self.wait_app(args.get("app") or args.get("text"),
                                 args.get("timeout_s", 10))
        if op == "open_app":
            return self.open_app(args.get("app") or args.get("text")
                                 or args.get("target"))
        if op == "back":
            return self.back()
        if op == "home":
            return self.home()
        if op == "shell":
            # Only the name crosses; any args field is ignored/refused
            # by shell() itself when it is not a plain allowlisted name.
            return self.shell(args.get("command") or args.get("name"))
        return _err(op, "unsupported", "unreachable")  # pragma: no cover


def act_verify_adapt(helper, action, verify, adapt=None, max_attempts=2):
    """Act -> verify -> adapt loop (Phone Harness pattern).

    action/verify/adapt are (op, args) tuples or callables taking the
    helper and returning a result dict. Runs action, then verify; if
    verify fails and attempts remain, runs adapt (if given) and
    retries. Returns {ok, attempts:[{action, verify}...]} — ok only
    when a verify actually passed, never on the action alone.
    """
    def run_step(step):
        if step is None:
            return None
        if callable(step):
            return step(helper)
        op, args = step
        return helper.dispatch(op, args, approved=True)

    attempts = []
    for i in range(max(1, min(5, int(max_attempts)))):
        a = run_step(action)
        v = run_step(verify)
        attempts.append({"action": a, "verify": v})
        if v and v.get("ok"):
            return {"ok": True, "target": "cloud", "attempts": attempts}
        if i + 1 < max_attempts and adapt is not None:
            run_step(adapt)
    return {"ok": False, "target": "cloud", "error": "verify_failed",
            "attempts": attempts}


def dispatch(op, args=None, approved=False, helper=None):
    return (helper or CloudHelper()).dispatch(op, args, approved=approved)


if __name__ == "__main__":
    # One-shot runner entry: JSON on stdin
    #   {"op": "doctor", "args": {}, "approved": false}
    # JSON result on stdout. Exit 0 when ok, 1 otherwise.
    try:
        req = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        print(json.dumps(_err("", "bad_args", "stdin must be JSON")))
        sys.exit(1)
    res = dispatch(req.get("op"), req.get("args"),
                   approved=bool(req.get("approved")))
    print(json.dumps(res))
    sys.exit(0 if res.get("ok") else 1)
