"""processtest.py — divya-process replay battery (2026-12-04).

Ajju's order: Julie must think and work sharply like divya for her
users. This battery replays divya-style cases against Julie's
engine mechanics (scripted brains, temp dirs — no model, no
network):

P1 mistake loop: identical FAILED call refused; changed call runs.
P2 mistake loop clears after an OK step (state changed).
P3 context-first: director_plan refused until the prior job
   record is read (job_state), then accepted.
P4 verify-before-claiming: edit of a pre-existing file with NO
   declared evidence — done rejected until a verification read.
P5 deterministic numbers: compute_csv exact facts, never head-math.
P6 minimal tool selection + honest no-match.
P7 honest limit: no suitable tool -> honest fail, never fake done.
P8 false-Done blocked: done without declared evidence -> unverified.
P9 continuity/resume: seed-history step never re-executed.

Run: python3 processtest.py (exit 1 on any failure)
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
for _v in ("http_proxy", "https_proxy", "all_proxy",
           "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY",
           "no_proxy", "NO_PROXY", "WORKER_URL", "RUNNER_KEY", "JOB"):
    os.environ.pop(_v, None)

import agent_loop
import tool_routing
import tools_registry

PASS, FAIL = [], []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    print(("PASS " if cond else "FAIL ") + name +
          (f" — {detail}" if detail and not cond else ""))


class FakeBrain:
    def __init__(self, script):
        self.script = list(script)
        self.histories = []

    def __call__(self, goal, history, tools, observation=None):
        self.histories.append([dict(h) for h in history])
        if self.script:
            return self.script.pop(0)
        return {"action": "fail", "reason": "script exhausted"}


def no_stop():
    return False


def tool(name, run, mutating=False, needs_allow=False):
    return {"name": name, "desc": name, "schema": {}, "run": run,
            "mutating": mutating, "needs_allow": needs_allow}


BASE = tempfile.mkdtemp(prefix="process-rig-")
ROOT = os.path.join(BASE, "ws")
os.makedirs(ROOT)
with open(os.path.join(ROOT, "data.txt"), "w") as f:
    f.write("line 1\nline 2\n")
ORDERS = (
    "id,product,amount_inr,status\n"
    "1,Notebook,450,completed\n2,Pen Set,250,pending\n"
    "3,Backpack,1800,completed\n4,Water Bottle,650,cancelled\n"
    "5,Notebook,450,completed\n6,Desk Lamp,1250,completed\n"
    "7,Pen Set,250,completed\n8,Backpack,1800,pending\n"
    "9,Headphones,2400,completed\n10,Water Bottle,650,completed\n"
    "11,Desk Lamp,1250,cancelled\n12,Headphones,2400,completed\n"
    "13,Notebook,900,completed\n14,Pen Set,300,pending\n"
    "15,Keyboard,2100,completed\n")
with open(os.path.join(ROOT, "orders.csv"), "w") as f:
    f.write(ORDERS)

# --------------------------------------------------------------- P1
calls = []


def flaky(args):
    calls.append(dict(args))
    if args.get("x") == 1:
        return False, "boom: x=1 always fails"
    return True, f"worked x={args.get('x')}"


brain = FakeBrain([
    {"action": "tool", "tool": "flaky", "args": {"x": 1}},
    {"action": "tool", "tool": "flaky", "args": {"x": 1}},  # one transient retry
    {"action": "tool", "tool": "flaky", "args": {"x": 1}},  # second repeat: refused
    {"action": "tool", "tool": "flaky", "args": {"x": 2}},  # changed call
    {"action": "done", "answer": "flaky worked with x=2"},
])
entries = []
status, out = agent_loop.run_loop(
    "run flaky", [tool("flaky", flaky)], brain=brain,
    record=entries.append, stop=no_stop)
check("P1 second identical repeat refused (one transient retry allowed)",
      calls == [{"x": 1}, {"x": 1}, {"x": 2}], str(calls))
check("P1 refusal names the mistake-loop guard",
      any("mistake-loop guard" in str(h.get("result"))
          for hist in brain.histories for h in hist))
check("P1 changed call completes the job", status == "done",
      f"{status} {out}")

# --------------------------------------------------------------- P2
calls2 = []


def flaky2(args):
    calls2.append(dict(args))
    if args.get("x") == 1:
        return False, "boom again"
    return True, "ok x=2"


def reader(args):
    return True, "record read"


brain = FakeBrain([
    {"action": "tool", "tool": "flaky2", "args": {"x": 1}},
    {"action": "tool", "tool": "reader", "args": {}},
    {"action": "tool", "tool": "flaky2", "args": {"x": 1}},  # allowed: OK since
    {"action": "tool", "tool": "flaky2", "args": {"x": 2}},
    {"action": "done", "answer": "done after change"},
])
status, out = agent_loop.run_loop(
    "run flaky2", [tool("flaky2", flaky2), tool("reader", reader)],
    brain=brain, record=[].append, stop=no_stop)
check("P2 OK step clears the failed signature (x=1 ran twice)",
      calls2 == [{"x": 1}, {"x": 1}, {"x": 2}], str(calls2))
check("P2 job completes", status == "done", f"{status} {out}")

# --------------------------------------------------------------- P3
job = {"steps": [{"n": 1, "tool": "echo", "ok": True,
                  "result": "ok: earlier step done"}]}
reg = tools_registry.default_registry()
tools_registry.register_director_tools(reg, job)
tools = reg.as_tools() + [
    tool("job_state", lambda a: (True, "record: 1 prior step, echo ok")),
    tool("echo", lambda a: (True, "echo " + str(a.get("t", "")))),
]
plan = {"action": "tool", "tool": "director_plan", "args": {
    "vision": "Echo the word back and prove it from the record",
    "steps": [{"title": "echo the word",
               "acceptance": "echo result recorded ok"}],
    "risks": []}}
brain = FakeBrain([
    plan,  # refused: prior record unread
    {"action": "tool", "tool": "job_state", "args": {}},
    plan,  # accepted now
    {"action": "tool", "tool": "echo", "args": {"t": "hi"}},
    {"action": "tool", "tool": "director_check",
     "args": {"step": 1, "verdict": "pass",
              "evidence": "echo result recorded ok"}},
    {"action": "tool", "tool": "director_review",
     "args": {"verdict": "deliver",
              "summary": "echo recorded ok, vision met"}},
    {"action": "done", "answer": "echo hi recorded ok"},
])
status, out = agent_loop.run_loop(
    "echo hi", tools, brain=brain, record=[].append, stop=no_stop,
    job=job, director=True)
check("P3 blind plan refused by context-first gate",
      any("context-first gate" in str(h.get("result"))
          for hist in brain.histories for h in hist))
check("P3 plan accepted after record read, job done",
      status == "done", f"{status} {out}")

# --------------------------------------------------------------- P4
job4 = {}
reg4 = tools_registry.default_registry()
tools_registry.register_workspace_tools(reg4, ROOT, job_record=job4)
tools4 = reg4.as_tools()
brain = FakeBrain([
    {"action": "tool", "tool": "file_read", "args": {"path": "data.txt"}},
    {"action": "tool", "tool": "edit_file",
     "args": {"path": "data.txt", "old_text": "line 1",
              "new_text": "LINE 1"}},
    {"action": "done", "answer": "edited"},  # rejected: no verification
    {"action": "tool", "tool": "file_read", "args": {"path": "data.txt"}},
    {"action": "done", "answer": "edited and verified by re-read"},
])
status, out = agent_loop.run_loop(
    "edit data.txt", tools4, brain=brain, record=[].append,
    stop=no_stop, allow=True, job=job4)
check("P4 unverified edit done-claim rejected (no declared evidence)",
      any("verify-after-edit" in str(h.get("result"))
          for hist in brain.histories for h in hist))
check("P4 done accepted after verification read",
      status == "done", f"{status} {out}")

# --------------------------------------------------------------- P5
reg5 = tools_registry.default_registry()
tools_registry.register_compute_tools(reg5, ROOT)
comp = {d["name"]: d for d in reg5.as_tools()}["compute_csv"]
ok, res = comp["run"]({"path": "orders.csv", "spec": {
    "filter": {"column": "status", "equals": "completed"},
    "sum": {"column": "amount_inr"},
    "group_by": {"column": "product",
                 "sum": {"column": "amount_inr"}},
    "top_by_sum": True}})
import json as _json
facts = _json.loads(res) if ok else {}
check("P5 compute_csv exact facts (10 rows, 12650, Headphones)",
      ok and facts.get("rows") == 10
      and sum(int(g["sum"]) for g in facts.get("groups", {}).values()) == 12650
      and (facts.get("top_by_sum") or {}).get("group") == "Headphones",
      str(res)[:300])

# --------------------------------------------------------------- P6
sel = tool_routing.select_tools(
    "YouTube packaging: score the hooks, lint the title and "
    "thumbnail pairing, validate chapters")
check("P6 packaging selects yt tools only",
      sel["matched"] and "yt_hook_score" in sel["tools"]
      and "video_word_transcript" not in sel["tools"]
      and "compute_csv" not in sel["tools"], str(sel))
sel2 = tool_routing.select_tools("zqxjkvb nonsense blorp")
check("P6 no-match is honest (matched=false)",
      sel2["matched"] is False, str(sel2))

# --------------------------------------------------------------- P7
brain = FakeBrain([
    {"action": "fail",
     "reason": "no suitable tool for this task in the offered set"},
])
status, out = agent_loop.run_loop(
    "impossible task", [tool("echo", lambda a: (True, "echo"))],
    brain=brain, record=[].append, stop=no_stop)
check("P7 honest fail accepted, never dressed as done",
      status == "failed" and "no suitable tool" in out,
      f"{status} {out}")

# --------------------------------------------------------------- P8
brain = FakeBrain([
    {"action": "done", "answer": "all done trust me"},
    {"action": "done", "answer": "really done"},
    {"action": "done", "answer": "done done"},
])
status, out = agent_loop.run_loop(
    "write and verify", [tool("echo", lambda a: (True, "echo"))],
    brain=brain, record=[].append, stop=no_stop,
    evidence=[{"tool": "verify_file_contains",
               "args": {"path": "out.txt", "contains": "fact"}}])
check("P8 false-Done blocked -> unverified",
      status == "unverified", f"{status} {out}")

# --------------------------------------------------------------- P9
echo_calls = []


def echo9(args):
    echo_calls.append(dict(args))
    return True, "echo " + str(args.get("t", ""))


brain = FakeBrain([
    {"action": "tool", "tool": "echo", "args": {"t": "step2"}},
    {"action": "done", "answer": "step1 from record, step2 done"},
])
status, out = agent_loop.run_loop(
    "two steps", [tool("echo", echo9)], brain=brain,
    record=[].append, stop=no_stop,
    seed_history=[{"action": "echo", "arg": "t=step1",
                   "result": "ok: echo step1"}],
    evidence=[{"tool": "echo", "contains": "step1"}])
check("P9 resume: recorded step never re-executed",
      echo_calls == [{"t": "step2"}], str(echo_calls))
check("P9 resumed job completes from the record",
      status == "done", f"{status} {out}")

print(f"\nprocesstest: {len(PASS)} pass, {len(FAIL)} fail")
sys.exit(1 if FAIL else 0)
