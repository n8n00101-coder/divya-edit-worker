"""Julie helper API cloud backend (helper_ops.py) tests.

Fake xdotool/scrot via injected run/which — no real display, no
network. Covers: doctor honesty headless, approval gate, allowlist
apps/shell (arbitrary commands refused), tap/type/scroll/key argv,
screen elements, wait timeout/match, act-verify-adapt.
Run: python3 helperopstest.py  Exit 0 = all pass.
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import helper_ops as H  # noqa: E402

PASS = FAIL = 0


def ck(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("PASS", name)
    else:
        FAIL += 1
        print("FAIL", name, extra)


class Fake:
    """Records argv calls; serves canned xdotool window data."""

    def __init__(self, tools=("xdotool", "scrot", "firefox")):
        self.calls = []
        self.spawned = []
        self.tools = set(tools)
        self.titles = {"111": "Firefox — Example", "222": "Files"}

    def which(self, name):
        return "/usr/bin/" + name if name in self.tools else None

    def spawn(self, argv):
        self.spawned.append(argv)
        return True

    def run(self, argv, timeout=10):
        self.calls.append(list(argv))
        a = argv[1:]
        if a[:2] == ["search", "--onlyvisible"]:
            return 0, "\n".join(self.titles) + "\n", ""
        if a and a[0] == "getwindowname":
            return 0, self.titles.get(a[1], "") + "\n", ""
        if a and a[0] == "getwindowgeometry":
            return 0, "WINDOW=%s\nX=100\nY=50\nWIDTH=800\nHEIGHT=600\n" % a[-1], ""
        if argv[0].endswith("scrot"):
            with open(argv[-1], "wb") as f:
                f.write(b"\x89PNG-fake")
            return 0, "", ""
        if argv[0] == "whoami":
            return 0, "runner\n", ""
        return 0, "", ""


def helper(fake, display=":99"):
    env = {"DISPLAY": display} if display else {}
    return H.CloudHelper(run=fake.run, spawn=fake.spawn, which=fake.which,
                         env=env, sleep=lambda s: None,
                         data_dir=tempfile.mkdtemp())


# doctor: honest headless vs equipped
f = Fake(tools=())
d = helper(f, display="").doctor()
ck("doctor headless: screen/tap unsupported, shell ok",
   d["ok"] and not d["supported"]["screen"] and not d["supported"]["tap_point"]
   and d["supported"]["shell"] and not d["display"], d)
d = helper(Fake()).doctor()
ck("doctor equipped: ops supported, allowlists named",
   d["supported"]["screen"] and d["supported"]["tap_text"]
   and "browser" in d["apps"] and "whoami" in d["shell_commands"], d)

# approval gate: risky ops refused without approved, read-only fine
h = helper(Fake())
for op, args in [("tap_point", {"x": 1, "y": 2}), ("tap_text", {"text": "Files"}),
                 ("type", {"text": "hi"}), ("open_app", {"app": "browser"}),
                 ("shell", {"command": "whoami"})]:
    r = h.dispatch(op, args)
    ck("gate: %s needs approval" % op,
       not r["ok"] and r["error"] == "needs_approval", r)
ck("gate: doctor/screen/scroll/back need no approval",
   h.dispatch("doctor")["ok"] and h.dispatch("screen")["ok"]
   and h.dispatch("scroll", {"direction": "down"})["ok"]
   and h.dispatch("back")["ok"])
ck("unknown op honest unsupported",
   h.dispatch("explode")["error"] == "unsupported")

# headless mutating ops: approved but unsupported, never fake-ok
h0 = helper(Fake(tools=()), display="")
r = h0.dispatch("tap_point", {"x": 1, "y": 2}, approved=True)
ck("headless tap_point unsupported", not r["ok"] and r["error"] == "unsupported", r)
r = h0.dispatch("screen")
ck("headless screen unsupported", not r["ok"] and r["error"] == "unsupported", r)

# tap_point / tap_text argv + geometry centre
f = Fake(); h = helper(f)
r = h.dispatch("tap_point", {"x": 10, "y": 20}, approved=True)
ck("tap_point argv", r["ok"] and f.calls[-1][-4:] == ["10", "20", "click", "1"], f.calls)
ck("tap_point bad coords refused",
   h.dispatch("tap_point", {"x": -1, "y": 0}, approved=True)["error"] == "bad_args"
   and h.dispatch("tap_point", {"x": "1;rm", "y": 0}, approved=True)["error"] == "bad_args")
r = h.dispatch("tap_text", {"text": "firefox"}, approved=True)
ck("tap_text clicks window centre, names match",
   r["ok"] and r["x"] == 500 and r["y"] == 350 and "Firefox" in r["matched"], r)
r = h.dispatch("tap_text", {"text": "Nope"}, approved=True)
ck("tap_text not_found honest", not r["ok"] and r["error"] == "not_found", r)

# type: argv only, flag-looking text stays text, cap enforced
f = Fake(); h = helper(f)
r = h.dispatch("type", {"text": "--help; rm -rf /"}, approved=True)
ck("type passes text as one argv after --",
   r["ok"] and f.calls[-1][-2:] == ["--", "--help; rm -rf /"], f.calls)
ck("type over cap refused",
   h.dispatch("type", {"text": "x" * 2001}, approved=True)["error"] == "bad_args")

# scroll/back/home keys
f = Fake(); h = helper(f)
h.dispatch("scroll", {"direction": "up", "amount": 99})
ck("scroll up button 4, amount capped",
   f.calls[-1][-3:] == ["--repeat", "20", "4"], f.calls)
ck("scroll bad direction refused",
   h.dispatch("scroll", {"direction": "sideways"})["error"] == "bad_args")
h.dispatch("back"); ck("back = alt+Left", f.calls[-1][-1] == "alt+Left", f.calls)
h.dispatch("home"); ck("home = Super_L", f.calls[-1][-1] == "Super_L", f.calls)

# screen: elements + screenshot path only
r = helper(Fake()).dispatch("screen")
ck("screen elements are window titles + shot path",
   r["ok"] and [e["text"] for e in r["elements"]] == ["Firefox — Example", "Files"]
   and r["screenshot"]["path"].endswith("helper-screen.png")
   and r["screenshot"]["bytes"] > 0, r)

# waits: match + timeout (fake sleep, short timeout)
h = helper(Fake())
ck("wait_text match", h.dispatch("wait_text", {"text": "example", "timeout_s": 1})["ok"])
ck("wait_app match", h.dispatch("wait_app", {"app": "Files", "timeout_s": 1})["ok"])
r = h.dispatch("wait_text", {"text": "never", "timeout_s": 0})
ck("wait_text timeout honest", not r["ok"] and r["error"] == "timeout", r)

# open_app allowlist only, no caller args
f = Fake(); h = helper(f)
r = h.dispatch("open_app", {"app": "browser"}, approved=True)
ck("open_app browser spawns firefox, no args",
   r["ok"] and f.spawned == [["/usr/bin/firefox"]], f.spawned)
for bad in ["terminal", "firefox http://x", "/bin/sh", "browser;id"]:
    r = h.dispatch("open_app", {"app": bad}, approved=True)
    ck("open_app refuses %r" % bad, not r["ok"] and r["error"] == "not_allowed", r)
r = helper(Fake(tools=("xdotool",))).dispatch(
    "open_app", {"app": "calculator"}, approved=True)
ck("open_app not-installed unsupported",
   not r["ok"] and r["error"] == "unsupported", r)

# shell allowlist only: name in, fixed argv out; everything else refused
f = Fake(); h = helper(f)
r = h.dispatch("shell", {"command": "whoami"}, approved=True)
ck("shell whoami runs fixed argv", r["ok"] and r["output"] == "runner\n"
   and f.calls[-1] == ["whoami"], r)
for bad in ["rm -rf /", "whoami;id", ["whoami"], "cat /etc/passwd", ""]:
    r = h.dispatch("shell", {"command": bad}, approved=True)
    ck("shell refuses %r" % (bad,), not r["ok"] and r["error"] == "not_allowed", r)
r = h.dispatch("shell", {"command": "whoami", "args": ["--help"]}, approved=True)
ck("shell ignores caller args field", r["ok"] and f.calls[-1] == ["whoami"], f.calls)

# act-verify-adapt: verify decides, adapt retries once
f = Fake(); h = helper(f)
state = {"n": 0}


def verify(hh):
    state["n"] += 1
    return {"ok": state["n"] >= 2}

r = H.act_verify_adapt(h, ("scroll", {"direction": "down"}), verify,
                       adapt=("scroll", {"direction": "down"}), max_attempts=3)
ck("act_verify_adapt retries until verify passes",
   r["ok"] and len(r["attempts"]) == 2, r)
r = H.act_verify_adapt(h, ("scroll", {}), lambda hh: {"ok": False},
                       max_attempts=2)
ck("act_verify_adapt honest verify_failed",
   not r["ok"] and r["error"] == "verify_failed" and len(r["attempts"]) == 2, r)

# no telemetry/network surface in the module source
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "helper_ops.py")).read()
ck("no network/telemetry imports, no shell=True call",
   all(s not in src for s in ("import socket", "import urllib",
                              "import requests", "http.client",
                              "shell=True)", "shell = True")))

print("\n%d pass, %d fail" % (PASS, FAIL))
sys.exit(1 if FAIL else 0)
