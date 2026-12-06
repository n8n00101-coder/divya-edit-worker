"""applooptest: app-fix hint/guard mechanics (app loop run 2).
Run: python3 applooptest.py"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agent_loop

PASS = 0


def check(cond, label, detail=""):
    global PASS
    if not cond:
        print(f"FAIL: {label} {detail}")
        sys.exit(1)
    PASS += 1
    print(f"ok {PASS}: {label}")


h = [{"action": "html_app_check",
      "result": "FAILED: html_app_check FAIL: script error: "
                "broken code: el.textContent=₹${a}"}]
hint = agent_loop._app_fix_hint(h)
check(hint and "edit_file" in hint and "textContent" in hint,
      "hint names the fix and the broken code", str(hint))

h2 = h + [{"action": "edit_file", "result": "ok: edited"}]
check(agent_loop._app_fix_hint(h2) is None,
      "hint clears after a successful edit")

h3 = [{"action": "html_app_check", "result": "ok: PASS"}]
check(agent_loop._app_fix_hint(h3) is None,
      "no hint after a passing check")

check(agent_loop._app_fix_hint([]) is None, "no hint on empty history")

# Guard: scripted brain tries html_app_check twice with no edit;
# the second call must be refused by the app-fix guard.
calls = []


def fake_check(args):
    calls.append(1)
    return False, "html_app_check FAIL: broken code: x=;"


def fake_edit(args):
    return True, "edited"


tools = [
    {"name": "html_app_check", "desc": "check", "run": fake_check,
     "mutating": False, "needs_allow": False, "schema": {}},
    {"name": "edit_file", "desc": "edit", "run": fake_edit,
     "mutating": True, "needs_allow": False, "schema": {}},
]
seq = [
    {"action": "tool", "tool": "html_app_check", "args": {}},
    {"action": "tool", "tool": "html_app_check", "args": {}},
    {"action": "tool", "tool": "edit_file", "args": {}},
    {"action": "done", "answer": "fixed and verified by edit"},
]
state = {"i": 0}


def brain(goal, history, tools_, observation=None, instructions=None):
    a = seq[min(state["i"], len(seq) - 1)]
    state["i"] += 1
    return a


status, out = agent_loop.run_loop(
    "fix the app", tools, brain=brain, record=lambda e: None,
    stop=lambda: False, max_steps=10, allow=True, director=False)
check(len(calls) == 1,
      "app-fix guard refused the unedited re-check",
      f"check ran {len(calls)} times")

# Classify-first gate: with a plan recorded, a production tool
# before tool_select is refused; tool_select itself runs.
job = {"director": {"plan": {"vision": "v" * 20,
                             "steps": [{"title": "Write the file",
                                        "acceptance": "file exists"}],
                             "risks": []},
                    "checks": [], "reviews": []}}
ran = []


def fake_select(args):
    ran.append("tool_select")
    return True, "{'tools': ['file_write']}"


def fake_write(args):
    ran.append("file_write")
    return True, "wrote"


tools2 = [
    {"name": "tool_select", "desc": "s", "run": fake_select,
     "mutating": False, "needs_allow": False, "schema": {}},
    {"name": "file_write", "desc": "w", "run": fake_write,
     "mutating": True, "needs_allow": False, "schema": {}},
]
seq2 = [
    {"action": "tool", "tool": "file_write", "args": {}},
    {"action": "tool", "tool": "tool_select", "args": {}},
    {"action": "tool", "tool": "file_write", "args": {}},
    {"action": "done", "answer": "done"},
]
state2 = {"i": 0}


def brain2(goal, history, tools_, observation=None, instructions=None):
    a = seq2[min(state2["i"], len(seq2) - 1)]
    state2["i"] += 1
    return a


seed = [{"action": "job_state", "result": "ok: state"}] * 6
agent_loop.run_loop(
    "build", tools2, brain=brain2, record=lambda e: None,
    stop=lambda: False, max_steps=10, allow=True, director=True,
    job=job, seed_history=seed)
check(ran == ["tool_select", "file_write"],
      "classify-first gate: write refused before select, runs after",
      str(ran))

print(f"\nALL {PASS} CHECKS PASS")
