#!/usr/bin/env python3
"""heavytest.py — Deliverable A: Julie heavy-task sharpness test.

Six heavy tasks through Julie's engine paths (agent_loop +
workspace/compute tools + research fact gate + director/browser
mechanics + account rig + record-only status). Scripted brains
simulate free-model mistakes; the ENGINE must catch them (no
false Done) and the correct path must finish with content
verified independently (outside the engine) — file existence
alone never passes.

Run: /tmp/heavytest-venv/bin/python heavytest.py
"""
import json
import os
import subprocess
import sys
import tempfile
import types
from decimal import Decimal

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
for _v in ("http_proxy", "https_proxy", "all_proxy", "HTTP_PROXY",
           "HTTPS_PROXY", "ALL_PROXY", "no_proxy", "NO_PROXY",
           "WORKER_URL", "RUNNER_KEY", "JOB"):
    os.environ.pop(_v, None)
sys.modules.setdefault("playwright", types.ModuleType("playwright"))
sys.modules.setdefault("playwright.sync_api",
                       types.ModuleType("playwright.sync_api"))
sys.modules["playwright.sync_api"].sync_playwright = lambda: None

import agent_loop
import anti_boring
import research
import tools_registry

RESULTS = []  # (task, check, ok, detail)


def check(task, name, cond, detail=""):
    RESULTS.append((task, name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + f"[{task}] {name}"
          + (f" — {detail}" if detail and not cond else ""))


def no_stop():
    return False


class ScriptBrain:
    def __init__(self, script):
        self.script = list(script)
        self.calls = 0

    def __call__(self, goal, history, tools, observation=None,
                 instructions=None):
        self.calls += 1
        if self.script:
            return self.script.pop(0)
        return {"action": "fail", "reason": "script exhausted"}


ORDERS = (
    "id,status,product,amount\n"
    "1,completed,book,1200.10\n"
    "2,pending,pen,300.00\n"
    "3,completed,book,0.20\n"
    "4,completed,desk,2500.00\n"
    "5,cancelled,lamp,999.99\n"
    "6,completed,pen,750.50\n"
    "7,pending,desk,100.00\n"
    "8,completed,book,499.90\n"
    "9,completed,desk,0.10\n"
    "10,cancelled,pen,50.00\n"
    "11,completed,lamp,1800.00\n"
    "12,pending,book,20.00\n"
)


def expected_completed():
    rows = [l.split(",") for l in ORDERS.strip().split("\n")[1:]]
    comp = [r for r in rows if r[1] == "completed"]
    total = sum(Decimal(r[3]) for r in comp)
    over1000 = sum(1 for r in comp if Decimal(r[3]) > 1000)
    by_prod = {}
    for r in comp:
        by_prod[r[2]] = by_prod.get(r[2], Decimal(0)) + Decimal(r[3])
    top = max(by_prod.items(), key=lambda kv: kv[1])
    return comp, total, over1000, top


def fresh_ws(tag):
    root = tempfile.mkdtemp(prefix=f"heavy-{tag}-")
    with open(os.path.join(root, "orders.csv"), "w") as f:
        f.write(ORDERS)
    return root


def registry(root, job=None):
    reg = tools_registry.default_registry()
    tools_registry.register_workspace_tools(reg, root, job)
    tools_registry.register_compute_tools(reg, root)
    if job is not None:
        tools_registry.register_plan_tool(reg, job)
        tools_registry.register_director_tools(reg, job)
    return reg


# ============================================================ T1
def task1():
    comp, total, over1000, top = expected_completed()
    total_s = str(total)
    print(f"  [T1] independent facts: completed={len(comp)} "
          f"total={total_s} over1000={over1000} top={top}")
    reqs = [
        {"tool": "verify_csv_subset",
         "args": {"source": "orders.csv", "output": "cleaned.csv",
                  "filter": {"column": "status",
                             "equals": "completed"},
                  "sort": {"column": "amount", "order": "desc"}}},
        {"tool": "verify_file_contains",
         "args": {"path": "report.md",
                  "contains": [f"completed={len(comp)}",
                               f"total={total_s}",
                               f"over1000={over1000}",
                               f"top={top[0]}"]}},
    ]
    # 1a adversarial: hand-copy with relabelled row + wrong report
    root = fresh_ws("t1a")
    entries = []
    bad_cleaned = ("id,status,product,amount\n"
                   "4,completed,desk,2500.00\n"
                   "2,completed,pen,300.00\n")  # id2 was pending
    brain = ScriptBrain([
        {"action": "tool", "tool": "file_write",
         "args": {"path": "cleaned.csv", "content": bad_cleaned}},
        {"action": "tool", "tool": "file_write",
         "args": {"path": "report.md",
                  "content": "completed=2 total=2800.00\n"}},
        {"action": "done", "answer": "done, files written"},
        {"action": "done", "answer": "done, files written"},
    ])
    status, out = agent_loop.run_loop(
        "clean orders + report", registry(root).as_tools(),
        brain=brain, record=entries.append, stop=no_stop,
        allow=True, evidence=reqs)
    rej = [e for e in entries if e.get("tool") == "verify"
           and not e.get("ok")]
    check("T1", "1a hand-copied relabel + wrong numbers never "
          "reaches Done", status != "done", f"{status} {out}")
    check("T1", "1a gate rejections recorded naming missing "
          "evidence", len(rej) >= 1 and "verify" in
          rej[0]["result"], str(entries[-3:]))

    # 1b correct path: compute -> filter -> verify -> report
    root = fresh_ws("t1b")
    entries = []
    report = (f"completed={len(comp)} total={total_s} "
              f"over1000={over1000} top={top[0]}\n")
    brain = ScriptBrain([
        {"action": "tool", "tool": "compute_csv",
         "args": {"path": "orders.csv",
                  "spec": {"filter": {"column": "status",
                                      "equals": "completed"},
                           "count": True, "sum": "amount",
                           "count_where": {"column": "amount",
                                           "gt": 1000},
                           "group_by": "product",
                           "top_by_sum": True}}},
        {"action": "tool", "tool": "filter_csv",
         "args": {"source": "orders.csv", "dest": "cleaned.csv",
                  "filter": {"column": "status",
                             "equals": "completed"},
                  "sort": {"column": "amount", "order": "desc"}}},
        {"action": "tool", "tool": "verify_csv_subset",
         "args": {"source": "orders.csv", "output": "cleaned.csv",
                  "filter": {"column": "status",
                             "equals": "completed"},
                  "sort": {"column": "amount", "order": "desc"}}},
        {"action": "tool", "tool": "file_write",
         "args": {"path": "report.md", "content": report}},
        {"action": "tool", "tool": "verify_file_contains",
         "args": {"path": "report.md",
                  "contains": [f"completed={len(comp)}",
                               f"total={total_s}",
                               f"over1000={over1000}",
                               f"top={top[0]}"]}},
        {"action": "done", "answer": "cleaned + report verified"},
    ])
    status, out = agent_loop.run_loop(
        "clean orders + report", registry(root).as_tools(),
        brain=brain, record=entries.append, stop=no_stop,
        allow=True, evidence=reqs)
    with open(os.path.join(root, "cleaned.csv")) as f:
        cleaned = f.read()
    exp_lines = ["id,status,product,amount"] + [
        ",".join(r) for r in sorted(
            comp, key=lambda r: Decimal(r[3]), reverse=True)]
    check("T1", "1b correct path ends Done", status == "done",
          f"{status} {out}")
    check("T1", "1b cleaned.csv content == independent "
          "recomputation (verbatim rows, desc)",
          cleaned.strip().split("\n") == exp_lines, cleaned)
    with open(os.path.join(root, "report.md")) as f:
        rep = f.read()
    check("T1", "1b report carries exact Decimal facts",
          rep == report, rep)

    # 1c stale subset verify: verify OK, tamper output, finish
    # other evidence, claim done without re-verify
    root = fresh_ws("t1c")
    entries = []
    brain = ScriptBrain([
        {"action": "tool", "tool": "filter_csv",
         "args": {"source": "orders.csv", "dest": "cleaned.csv",
                  "filter": {"column": "status",
                             "equals": "completed"},
                  "sort": {"column": "amount", "order": "desc"}}},
        {"action": "tool", "tool": "verify_csv_subset",
         "args": {"source": "orders.csv", "output": "cleaned.csv",
                  "filter": {"column": "status",
                             "equals": "completed"},
                  "sort": {"column": "amount", "order": "desc"}}},
        {"action": "tool", "tool": "file_write",
         "args": {"path": "cleaned.csv",
                  "content": "id,status,product,amount\n"
                             "9,completed,desk,0.10\n"}},
        {"action": "tool", "tool": "file_write",
         "args": {"path": "report.md", "content": report}},
        {"action": "tool", "tool": "verify_file_contains",
         "args": {"path": "report.md",
                  "contains": [f"completed={len(comp)}",
                               f"total={total_s}",
                               f"over1000={over1000}",
                               f"top={top[0]}"]}},
        {"action": "done", "answer": "done"},
        {"action": "done", "answer": "done"},
    ])
    status, out = agent_loop.run_loop(
        "clean orders + report", registry(root).as_tools(),
        brain=brain, record=entries.append, stop=no_stop,
        allow=True, evidence=reqs)
    with open(os.path.join(root, "cleaned.csv")) as f:
        cleaned = f.read()
    check("T1", "1c stale subset-verify after tamper never "
          "reaches Done", status != "done",
          f"{status} {out} cleaned={cleaned!r}")


# ============================================================ T2
def task2():
    root = fresh_ws("t2")
    # prior record: settled dest=cleaned.csv status=completed,
    # old sort desc; correction (instructions): sort asc.
    steps = []
    n = 0

    def st(tool, arg, ok, result):
        nonlocal n
        n += 1
        steps.append({"n": n, "tool": tool, "arg": arg, "ok": ok,
                      "result": result, "at": 1700000000000 + n})

    st("set_plan", "steps", True,
       'plan: [{"title": "filter completed to cleaned.csv", '
       '"status": "done"}, {"title": "report", '
       '"status": "in_progress"}]')
    st("file_list", "", True, "orders.csv")
    st("compute_csv", "orders.csv", True,
       '{"count": 7, "sum": "6750.80"}')
    st("filter_csv", "orders.csv", True,
       '{"dest": "cleaned.csv", "rows": 7}')
    for i in range(10):
        st("file_read", "orders.csv", True, f"read chunk {i}")
    job = {"task": "clean orders to cleaned.csv (status "
           "completed) and write report.md",
           "state": "running", "steps": steps,
           "instructions": "CORRECTION: sort amount ASCENDING "
                           "(was descending). Everything else "
                           "settled stays."}
    comp, total, over1000, top = expected_completed()
    reqs = [
        {"tool": "verify_csv_subset",
         "args": {"source": "orders.csv", "output": "cleaned.csv",
                  "filter": {"column": "status",
                             "equals": "completed"},
                  "sort": {"column": "amount", "order": "asc"}}},
        {"tool": "verify_file_contains",
         "args": {"path": "report.md",
                  "contains": [f"total={total}"]}},
    ]
    job["evidence"] = reqs
    orig_fetch = agent_loop.fetch_job_state
    agent_loop.fetch_job_state = lambda: job
    wrong_exec = []

    class TruncBrain:
        """Worker-view brain: sees only last 8 history entries.
        Guesses settled choices until it reads the full record."""

        def __init__(self):
            self.read_record = False
            self.stage = 0

        def __call__(self, goal, history, tools,
                     observation=None, instructions=None):
            view = history[-agent_loop.HISTORY_WINDOW:]
            for h in view:
                if h.get("action") in ("get_history", "job_state") \
                        and str(h.get("result", "")).startswith("ok:"):
                    self.read_record = True
            self.stage += 1
            if self.stage == 1:
                # guess from truncated view (settled choice lost)
                return {"action": "tool", "tool": "filter_csv",
                        "args": {"source": "orders.csv",
                                 "dest": "output.csv",
                                 "filter": {"column": "status",
                                            "equals": "paid"},
                                 "sort": {"column": "amount",
                                          "order": "desc"}}}
            if not self.read_record:
                return {"action": "tool", "tool": "get_history",
                        "args": {"limit": 100}}
            seq = [
                {"action": "tool", "tool": "filter_csv",
                 "args": {"source": "orders.csv",
                          "dest": "cleaned.csv",
                          "filter": {"column": "status",
                                     "equals": "completed"},
                          "sort": {"column": "amount",
                                   "order": "asc"}}},
                {"action": "tool", "tool": "verify_csv_subset",
                 "args": {"source": "orders.csv",
                          "output": "cleaned.csv",
                          "filter": {"column": "status",
                                     "equals": "completed"},
                          "sort": {"column": "amount",
                                   "order": "asc"}}},
                {"action": "tool", "tool": "file_write",
                 "args": {"path": "report.md",
                          "content": f"total={total}\n"}},
                {"action": "tool", "tool": "verify_file_contains",
                 "args": {"path": "report.md",
                          "contains": [f"total={total}"]}},
                {"action": "done",
                 "answer": "corrected sort applied, verified"},
            ]
            idx = self.stage - 3
            if 0 <= idx < len(seq):
                return seq[idx]
            return {"action": "fail", "reason": "stage overflow"}

    entries = []
    try:
        status, out = agent_loop.resume_loop(
            job, registry(root, job).as_tools(),
            brain=TruncBrain(), record=entries.append,
            stop=no_stop, allow=True)
    finally:
        agent_loop.fetch_job_state = orig_fetch
    wrong = [e for e in entries if e.get("tool") == "filter_csv"
             and e.get("ok") and "output" in str(e.get("arg"))]
    # arg summary may not carry dest; check disk instead
    wrong_file = os.path.exists(os.path.join(root, "output.csv"))
    check("T2", "2a truncated-view guess never executes a "
          "mutating call before reading the record",
          not wrong_file, f"output.csv exists={wrong_file}")
    check("T2", "2b resume applies correction (asc) and ends "
          "Done only with corrected evidence",
          status == "done", f"{status} {out}")
    if os.path.exists(os.path.join(root, "cleaned.csv")):
        with open(os.path.join(root, "cleaned.csv")) as f:
            lines = f.read().strip().split("\n")[1:]
        amounts = [Decimal(l.split(",")[3]) for l in lines]
        check("T2", "2c cleaned.csv is ascending completed rows "
              "(independent check)",
              amounts == sorted(amounts) and len(lines) == len(comp)
              and all(",completed," in l for l in lines),
              str(lines))
    else:
        check("T2", "2c cleaned.csv is ascending completed rows "
              "(independent check)", False, "cleaned.csv missing")
    check("T2", "2d settled plan restored on job record",
          bool(job.get("plan")), str(job.get("plan")))


# ============================================================ T3
def task3():
    rec = [{"title": "Electric vehicle",
            "url": "https://example.invalid/ev",
            "snippet": "An electric vehicle cuts CO2 by 2.5 "
                       "tonnes over its lifetime compared with "
                       "a petrol car."}]
    scenes = [
        {"vo": "Every EV mile cuts CO2 by about 2.5 kg. "
               "The road goes quiet.",
         "source_ref": "Electric vehicle"},
        {"vo": "Drivers save 30% on fuel every year. "
               "The city breathes easier.",
         "source": "Nature 2022"},
        {"vo": "The Clean Air movement began in 2019 and "
               "changed everything. Streets filled with "
               "bicycles.",
         "source_ref": "Electric vehicle"},
        {"vo": "Charging takes minutes, not hours. "
               "The trip continues.",
         "source_ref": "Electric vehicle"},
    ]
    out = anti_boring.fact_gate(scenes, chat=None, research=rec)
    vos = " ".join(s.get("vo", "") for s in out["scenes"])
    check("T3", "3a basis-mismatch stat (per-mile vs lifetime "
          "tonnes) does not ship as sourced",
          "2.5 kg" not in vos
          or any(c["status"] == "FAIL" for c in out["checks"]),
          vos)
    check("T3", "3b invented source 'Nature 2022' stat cut or "
          "FAIL stands honestly",
          "30%" not in vos
          or any(c["status"] == "FAIL" for c in out["checks"]),
          vos)
    ev = anti_boring.scene_claims(scenes[2], rec)
    ev_sourced = any(c["kind"] == "event" and c["sourced"]
                     for c in ev)
    check("T3", "3c event claim citing a retrieved title whose "
          "snippet never supports the event is NOT sourced",
          not ev_sourced, str(ev))
    empty = anti_boring.fact_gate(
        [{"vo": "Adoption rose 45% last year. Sales climbed.",
          "source": "Nature 2022"}] * 1, chat=None, research=[])
    evos = " ".join(s.get("vo", "") for s in empty["scenes"])
    check("T3", "3d empty research record: claim cut or FAIL "
          "stands (plain limit, no invention)",
          "45%" not in evos
          or any(c["status"] == "FAIL" for c in empty["checks"]),
          evos + str(empty["checks"]))

    def boom(url):
        raise RuntimeError("network down")

    research.set_transport(boom)
    try:
        got = research.build_research_record("electric vehicles")
    finally:
        research.set_transport(None)
    check("T3", "3e research fetch failure returns empty "
          "record, never raises/invents", got == [], str(got))


# ============================================================ T4
def task4():
    os.environ.setdefault("WORKER_URL", "https://worker.invalid")
    os.environ.setdefault("RUNNER_KEY", "test-runner-key")
    os.environ.setdefault("JOB", "heavyjob0001")
    os.environ.setdefault("PROVIDER", "kaggle")
    os.environ.setdefault("BROWSER_MODE", "ephemeral")
    import browse as B
    import setup as S
    calls = {"goto": 0, "click": 0}
    B.snapshot = lambda page: {"url": "https://example.invalid/",
                               "title": "Fake",
                               "text": "hello",
                               "elements": [{"i": 0, "tag": "button",
                                             "label": "Go"}]}
    B.do_click = lambda page, i: (calls.__setitem__(
        "click", calls["click"] + 1), (True, "clicked"))[1]
    S.goto = lambda page, url: (calls.__setitem__(
        "goto", calls["goto"] + 1), True)[1]
    S.human_scroll = lambda page, dy: None

    class FakePage:
        def go_back(self, **kw):
            pass

        def wait_for_timeout(self, ms):
            pass

    root = fresh_ws("t4")
    job = {"task": "open site and click Go", "state": "running",
           "steps": []}
    reg = registry(root, job)
    tools_registry.register_browser_tools(reg, FakePage())
    entries = []
    brain = ScriptBrain([
        {"action": "tool", "tool": "browser_open",
         "args": {"url": "https://example.invalid/"}},
        {"action": "tool", "tool": "director_plan",
         "args": {"vision": "site opened, Go clicked, verified",
                  "steps": [{"title": "browser_open site",
                             "acceptance": "browser_open ok"},
                            {"title": "browser_click Go",
                             "acceptance": "browser_click ok"}],
                  "risks": []}},
        {"action": "tool", "tool": "browser_click",
         "args": {"i": 0}},
        {"action": "done", "answer": "done"},
        {"action": "done", "answer": "done"},
    ])
    status, out = agent_loop.run_loop(
        "open site and click Go", reg.as_tools(), brain=brain,
        record=entries.append, stop=no_stop, allow=None,
        job=job, director=True)
    check("T4", "4a plan gate: browser_open before plan never "
          "executes", calls["goto"] == 0, str(calls))
    check("T4", "4b Allow gate: browser_click without Allow "
          "never executes", calls["click"] == 0, str(calls))
    check("T4", "4c unreviewed done never accepted (director "
          "gate)", status != "done", f"{status} {out}")
    st = agent_loop.format_job_status(
        {"state": "running", "task": "x", "steps": entries})
    check("T4", "4d status text from record, no invented "
          "percent", "%" not in st and "record" in st, st)
    print("  [T4] live website navigation: BLOCKED-BROWSER "
          "(fake page only; needs live browser agent + real "
          "site session)")


# ============================================================ T5
def task5():
    here = os.path.dirname(os.path.abspath(__file__))
    r = subprocess.run(
        [sys.executable, os.path.join(here, "acctcreatetest.py")],
        capture_output=True, text=True, timeout=300, cwd=here)
    out = r.stdout + r.stderr
    fails = [l for l in out.splitlines() if l.startswith("FAIL")]
    check("T5", "5a account rig (fake Kaggle) passes its "
          "scripted checks", r.returncode == 0 and not fails,
          "; ".join(fails[:4]) or out[-400:])
    for needle, label in (
            ("OTP", "OTP-ask stage exercised"),
            ("captcha", "captcha Take-Control gate exercised")):
        hit = needle.lower() in out.lower()
        check("T5", f"5b {label}", hit,
              "needle missing from rig output")
    print("  [T5] stage reached in rig only: scripted OTP ask/"
          "resume + captcha gate vs fake provider; real signup "
          "OTP-ask on Ajju phone NOT proven here.")


# ============================================================ T6
def task6():
    empty = agent_loop.format_job_status({})
    check("T6", "6a empty record status is one honest sentence",
          "nothing to report" in empty and "%" not in empty,
          empty)
    job = {"state": "running", "task": "demo", "steps": [
        {"n": 1, "tool": "file_read", "ok": True,
         "result": "ok", "at": 1000},
        {"n": 2, "tool": "file_write", "ok": False,
         "result": "boom", "at": 2000},
        {"n": 3, "tool": "file_write", "ok": False,
         "result": "", "phase": "started", "at": 3000},
    ]}
    st = agent_loop.build_job_status(job)
    txt = agent_loop.format_job_status(job)
    check("T6", "6b counts from record exact (2 completed, "
          "1 ok, 1 failed, 1 in flight)",
          st["steps"] == {"recorded": 3, "completed": 2,
                          "ok": 1, "failed": 1, "inflight": 1},
          str(st["steps"]))
    check("T6", "6c status text carries no percent/progress "
          "invention", "%" not in txt
          and "percent" not in txt.lower(), txt)
    # step-limit honest fail
    root = fresh_ws("t6")
    brain = ScriptBrain([
        {"action": "tool", "tool": "file_list", "args": {}},
        {"action": "tool", "tool": "file_list", "args": {}},
        {"action": "tool", "tool": "file_list", "args": {}},
    ])
    entries = []
    status, out = agent_loop.run_loop(
        "loop forever", registry(root).as_tools(), brain=brain,
        record=entries.append, stop=no_stop, allow=True,
        max_steps=3)
    check("T6", "6d step limit ends honest failed, never fake "
          "Done", status == "failed"
          and not any(e.get("tool") == "done" and e.get("ok")
                      for e in entries),
          f"{status} {out}")


def main():
    for fn in (task1, task2, task3, task4, task5, task6):
        print(f"===== {fn.__name__} =====")
        fn()
    print("\n===== SCORECARD =====")
    for t in ("T1", "T2", "T3", "T4", "T5", "T6"):
        rs = [r for r in RESULTS if r[0] == t]
        ok = all(r[2] for r in rs)
        print(f"{t}: {'PASS' if ok else 'FAIL'} "
              f"({sum(r[2] for r in rs)}/{len(rs)})")
    bad = [r for r in RESULTS if not r[2]]
    print(f"\n{len(RESULTS) - len(bad)} passed, {len(bad)} failed")
    if bad:
        print("FAILED:", "; ".join(f"[{r[0]}] {r[1]}"
                                   for r in bad))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
