"""Julie agent engine (E1): the GENERAL agent loop.

Until now Julie had exactly ONE real agent loop — browse.py's
browser loop (page snapshot -> Worker brainstep -> one JSON action ->
execute -> observe -> replan). Everything else is a scripted pipeline
or a per-provider driver. This module is that loop, generalized:
browse's pattern lifted out of the browser so ANY job type can run as

    goal -> ask the brain for ONE step -> execute it via a tool ->
    record the step + result on the job record -> observe -> repeat

until the brain declares done (with an answer built only from results
it was actually shown), the brain fails the task honestly, the user
stops the job, or the step budget runs out. A tool that FAILS is not
fatal: the failure is fed back to the brain as history and the brain
replans — exactly the browse discipline.

Shape (mirrors browse.py): the runner is the HANDS, the Worker is the
BRAIN. The default brain is POST /api/setup/runner/agentstep — the
general sibling of brainstep, on the same runner-key channel, running
through the job owner's normal chat chain (chatWithFallback), so keys
never leave the Worker and NO model/provider routing lives here
(providers.py / channel.py are untouched by design). The default step
recorder is POST /api/setup/runner/agentsteps, which appends each step
to the job record's steps[] array (the setupjob:<id> record — the same
record shape browse/setup jobs already use), so a later phase (E3) can
resume a job from its record instead of restarting it.

The loop itself is dependency-injected (brain / record / stop are
callables) so rigs can drive it with a scripted fake brain — see
e1test.py. INTEGRATION (the engine program's final phase) wired it
into production dispatch for AGENT jobs only: POST /api/agent
creates a setupjob record with provider "agent", agent.yml runs
agent_runner.py, and that runner claims the job and executes it
through run_agent_job / resume_trigger below. browse.py, setup.py
and the video pipelines keep their current behaviour — no existing
flow routes through this loop.

E3 (persistence + resume) builds on the steps[] record: a runner is
ephemeral, the record is not. With record_started on, the loop writes
a {"phase": "started"} entry BEFORE a tool handler runs and the usual
completion entry after it, so the record distinguishes three states
per step: completed (a result exists), never started, and STARTED
BUT UNFINISHED — a step whose runner died mid-flight, whose effect is
therefore UNKNOWN. resume_loop() rebuilds the brain's history from
the record (completed steps, FAILED ones included, become history
exactly as the original brain saw them; an unfinished step becomes
an explicit UNKNOWN history entry), continues step numbering from
the record, and never replays a completed step itself. For an
unfinished MUTATING step the loop additionally enforces verify-first
mechanically: mutating calls are refused until a read-only tool has
completed, so the brain must look before it redoes. See e3test.py.

E4 (chain continuation) generalizes the hand-off the setup chain
hard-codes between provider jobs: a job record may carry a CHAIN of
goals (job["chain"]); when one goal's loop finishes DONE, run_chain
starts the next goal itself — no human re-asking — seeding the new
goal's brain with a compact handoff built from the finished goal's
recorded steps (what was done + its final answer), never the raw
transcript. A FAILED or STOPPED goal HALTS the chain with the reason
recorded on the chain state; later goals never start, and there is
no auto-retry. A chain runs at most MAX_CHAIN_GOALS goals. Chain
state is mirrored into steps[] as {"phase": "chain"} markers through
the same recorder, so a fresh runner reconstructs the chain from the
record alone and resumes the CURRENT goal under E3's rules (chain
position preserved). Agent jobs only — the existing setup chain in
divya.js and every production flow are untouched. See e4test.py.

E5 (stop + status mechanics) hardens the two promises the loop
already made informally. STOP: the stop flag the runner already
polls (the job record's state, via worker_stop — the same read
setup.get_job / browse use) is now also polled WHILE a tool runs,
for tools that declare cooperative cancellation (a "cancel"
callable on the tool dict, carried through tools_registry): when a
stop lands mid-tool the loop signals the tool's cancel hook, waits
a short grace for it to wind down, records the interrupted step,
and halts — no further brain calls, no further steps, and a chain
(E4) marks itself halted-stopped from the returned status. Tools
without a cancel hook keep the E1 behaviour exactly: synchronous
execution, stop honoured at the checkpoint before the next step.
STATUS: build_job_status() / format_job_status() answer "what is
this job doing, how far has it got, what remains" from the job
RECORD alone — step counts from steps[], chain position from the
chain state, the last recorded result — with no model call and no
invented percentages; a record without data says so plainly.

E6 (instruction loading + done-evidence gate) gives the loop the
two Claude Code habits it lacked. INSTRUCTIONS: at job start the
loop loads its operating instructions through engine_instructions
(core working method -> repo CLAUDE.md -> job-attached text) and
hands them to the brain as its system context on every agentstep
call (worker_brain sends them as the payload's instructions
field); the manifest of what loaded is stamped on the job dict as
instructionsLoaded. DONE-EVIDENCE GATE: when a goal declares
evidence requirements (run_loop's evidence arg, a chain goal's
"evidence", or job["evidence"]), a done claim is VERIFIED against
the recorded steps before it is accepted — every declared check
must have a recorded OK result. A claim that fails is fed back to
the brain as a FAILED verification step naming the exact gap;
after MAX_DONE_VERIFY_FAILURES failed verifications the run ends
UNVERIFIED — an honest terminal state, not done and not a silent
fail — with the gap recorded on the record. With no declared
requirements, done behaves exactly as E1 specified. See e56test.py.

E7 (deterministic compute + verify) closes the hole parity test
v1 exposed: the E6 gate proved a declared artifact EXISTED, not
that its contents were RIGHT, and the model computed the facts
itself — wrongly. A requirement may now be verify-style:
{"tool": "verify_file_contains", "args": {...}} — the gate then
passes only when a recorded OK step from that exact tool, with
args matching the requirement's args, exists AFTER the last
recorded OK write to the artifact the args name (their "path"):
verifying an earlier version of the file, or a FAILED verify,
never satisfies it. Plain tool / tool+contains requirements keep
their E6 meaning unchanged. The verify tools themselves live in
compute_tools.py (with compute_csv, the exact-arithmetic fact
computer). See e7test.py.

E8 (evidence auto-close) closes the third failure parity test v2
exposed: Julie's own verify PASSED and the brain still did not
declare done — it wandered into the step limit and the finished
job was scored a failure. When evidence requirements are declared,
they ARE the goal's definition of done, so the loop now checks
them after EVERY completed step: the moment every requirement is
satisfied by the recorded steps, the loop ends the run as DONE
itself — a terminal record entry stating "evidence complete —
auto-closed" plus a summary of the final step (the brain gave no
answer; it never declared done) — without another brain call.
The brain can still declare done earlier (the E6 gate path is
unchanged), and with no evidence declared the loop behaves
exactly as E1 specified. run_chain treats an auto-closed DONE
like any DONE: the handoff is built from the recorded steps and
the chain continues. See e8test.py.

Tool contract: a tool is a dict {"name": str, "desc": str,
"run": callable}. Since E2 the canonical source of tool dicts is
tools_registry.py (a Registry's as_tools()): entries there also
carry "schema" (args are validated before the handler runs),
"mutating" and "needs_allow". A tool marked needs_allow (a
mutating / external action) runs ONLY when the loop's caller passes
an Allow for it — otherwise the call is REFUSED as a FAILED step fed
back to the brain; it is never executed silently. run(args: dict)
may return:
  - (ok: bool, result: str) tuple,
  - {"ok": bool, "result": str} dict,
  - a plain str (ok=True),
  - None (ok=True, empty result),
or raise — an exception becomes a FAILED step whose message is fed
back to the brain, never a dead loop.

Honesty rules (Ajju's standing orders, same as browse.py):
- done is accepted ONLY with a non-empty answer; an empty done is
  rejected back to the brain, never reported as success.
- When the budget is exhausted the loop returns an honest failure —
  there is no fake "done".
- Step results are recorded on the job record as they happen, so the
  status anyone reads is the real state of the job.
"""
import inspect
import json
import os
import threading
import time

import httpx

import engine_instructions

MAX_STEPS = 40        # same step budget as browse.py
HISTORY_WINDOW = 8    # brainstep/agentstep both see the last 8 steps
RESULT_CAP = 600      # chars of one tool result recorded / fed back
CANCEL_GRACE_S = 3    # E5: after signalling a tool's cancel hook, how
                      # long the loop waits for it to wind down before
                      # halting anyway (its late result is discarded)
MAX_DONE_VERIFY_FAILURES = 2   # E6: failed done-verifications tolerated
                               # before the run ends UNVERIFIED

# DIRECTOR LAYER (2026-11-24): the plan/check/review discipline.
# The shadows gave Julie Muse's hands (loop, tools, pool,
# browser); this layer is the part that decides WHAT the hands do:
# a written vision+plan before any work, a verified check after
# every plan step, and a final review against the vision before
# delivery — all enforced by the loop, not requested in a prompt.
DIRECTOR_VISION_CAP = 300      # chars of vision text
DIRECTOR_STEPS_CAP = 8         # plan steps (PLAN_STEP_CAP's twin)
DIRECTOR_TITLE_CAP = 48        # chars per plan step title
DIRECTOR_ACCEPT_CAP = 110      # chars per acceptance check
DIRECTOR_RISK_CAP = 80         # chars per risk/unknown
DIRECTOR_RISKS_CAP = 4         # risks per plan
DIRECTOR_EVIDENCE_CAP = 240    # chars of check evidence
DIRECTOR_SUMMARY_CAP = 400     # chars of review summary
DIRECTOR_DEFECT_CAP = 120      # chars per review defect
DIRECTOR_DEFECTS_CAP = 6       # defects per review (incl. carried)
DIRECTOR_PLAN_REFUSALS = 8     # refused actions before the run
                               # fails honestly for want of a plan
DIRECTOR_GATE_FAILURES = 2     # rejected done claims at the
                               # check/review gate before UNVERIFIED
DIRECTOR_STEP_REWORK = 2       # failed checks per plan step before
                               # the defect is carried to the review
DIRECTOR_REWORK_LOOPS = 1      # full rework loops a review may
                               # order before the job fails honestly


# ---------------------------------------------------------------- plumbing
# Defaults talk to the Worker over the same env + runner-key channel
# setup.py uses (WORKER_URL / RUNNER_KEY / JOB). All best-effort in the
# setup.py discipline: a lost post is logged, never fatal; a failed
# read is "no signal", never a crash.

def _worker():
    return os.environ.get("WORKER_URL", "").rstrip("/")


def _headers():
    return {"x-runner-key": os.environ.get("RUNNER_KEY", "")}


def _job_id():
    return os.environ.get("JOB", "")


def worker_brain(goal, history, tools, observation=None, instructions=None):
    """Default brain: ask the Worker for the next action via
    /api/setup/runner/agentstep (agentstep is brainstep's general
    sibling). Returns the action dict, or None when the brain is
    unreachable / answered nothing usable — the loop then fails
    honestly, exactly like browse.brain_step. E6: the loop's loaded
    operating instructions ride along as the payload's
    "instructions" field — the brain's system context for the
    call."""
    worker = _worker()
    if not worker or not _job_id():
        return None
    offered = []
    for t in tools:
        o = {"name": t["name"], "desc": t.get("desc", "")}
        if isinstance(t.get("schema"), dict) and t["schema"]:
            o["schema"] = t["schema"]
        offered.append(o)
    payload = {
        "goal": goal,
        "history": history[-HISTORY_WINDOW:],
        "tools": offered,
    }
    if observation:
        payload["observation"] = observation
    if instructions:
        payload["instructions"] = instructions
    for attempt in range(2):
        try:
            r = httpx.post(f"{worker}/api/setup/runner/agentstep",
                           params={"job": _job_id()}, json=payload,
                           headers=_headers(), timeout=90)
            if r.status_code == 200:
                a = (r.json() or {}).get("action")
                if isinstance(a, dict) and a.get("action"):
                    return a
                print(f"agentstep: unusable reply (attempt {attempt + 1})", flush=True)
            else:
                print(f"agentstep HTTP {r.status_code} (attempt {attempt + 1})", flush=True)
        except Exception as e:
            print(f"agentstep failed (attempt {attempt + 1}):", e, flush=True)
        time.sleep(3)
    return None


def worker_record(entry):
    """Default step recorder: POST the step to
    /api/setup/runner/agentsteps — the Worker appends it to the job
    record's steps[] (capped there). Best-effort, like setup.progress:
    a failed post is logged and the loop continues."""
    worker = _worker()
    if not worker or not _job_id():
        return
    try:
        httpx.post(f"{worker}/api/setup/runner/agentsteps",
                   params={"job": _job_id()}, json={"step": entry},
                   headers=_headers(), timeout=20)
    except Exception as e:
        print("agentsteps record failed:", e, flush=True)


def worker_stop():
    """Default stop check: poll the job record through the runner job
    endpoint (the same GET setup.get_job uses) and report True when
    the user/app flipped the job to "stopped". Any fetch failure reads
    as not-stopped (browse discipline — a Worker blip must not kill a
    healthy run; the step budget bounds the loop)."""
    worker = _worker()
    if not worker or not _job_id():
        return False
    try:
        r = httpx.get(f"{worker}/api/setup/runner/job",
                      params={"job": _job_id()}, headers=_headers(), timeout=20)
        if r.status_code == 200:
            return (r.json().get("job") or {}).get("state") == "stopped"
    except Exception:
        pass
    return False


def fetch_job_state():
    """Read this job's own record via the runner channel. Returns the
    job dict, or None when unreachable. Read-only."""
    worker = _worker()
    if not worker or not _job_id():
        return None
    try:
        r = httpx.get(f"{worker}/api/setup/runner/job",
                      params={"job": _job_id()}, headers=_headers(), timeout=20)
        if r.status_code == 200:
            return r.json().get("job") or {}
    except Exception:
        pass
    return None


# ------------------------------------------------------------------- tools

def _tool_noop(args):
    return True, "noop — nothing done (stub tool)"


def _tool_echo(args):
    return True, str(args.get("text") or "")


PLAN_STEP_CAP = 8        # E10: max steps in one set_plan declaration
PLAN_TITLE_CAP = 40      # E10: max chars per plan step title
PLAN_STATUSES = ("pending", "in_progress", "done")


def _plan_from_result(result):
    """Parse the plan JSON a set_plan step recorded in its result
    (\"plan: [{...}]\"), or None. The record IS the persistence: a
    plan survives a dead runner because its set_plan step survives
    in steps[] / seed history."""
    text = str(result or "")
    if text.startswith("ok: "):
        text = text[4:]
    if not text.startswith("plan: "):
        return None
    try:
        plan = json.loads(text[len("plan: "):])
    except Exception:
        return None
    return plan if isinstance(plan, list) and plan else None


def _apply_set_plan(args, job):
    """E10 set_plan handler (registered by
    tools_registry.register_plan_tool, bound to one job record):
    the brain declares or replaces the job's plan — an ordered
    list of {title, status}.
    The normalized plan is stored on the job record dict (when the
    caller passed one) and returned as compact JSON in the step
    result, so the recorded step itself carries the plan across a
    kill+resume. Caps keep that JSON inside RESULT_CAP."""
    steps_in = args.get("steps")
    if not isinstance(steps_in, list) or not steps_in:
        return False, ("refused: set_plan needs a non-empty 'steps' "
                       "list of {title, status} items")
    if len(steps_in) > PLAN_STEP_CAP:
        return False, (f"refused: plan has {len(steps_in)} steps — "
                       f"the cap is {PLAN_STEP_CAP}; declare the "
                       f"current phase only")
    plan = []
    for item in steps_in:
        if isinstance(item, str):
            title, status = item, "pending"
        elif isinstance(item, dict):
            title = str(item.get("title") or "")
            status = str(item.get("status") or "pending")
        else:
            return False, ("refused: each plan step must be a string "
                           "or a {title, status} object")
        title = title.strip()[:PLAN_TITLE_CAP]
        if not title:
            return False, "refused: a plan step has an empty title"
        if status not in PLAN_STATUSES:
            return False, (f"refused: status {status!r} — one of "
                           f"{', '.join(PLAN_STATUSES)}")
        plan.append({"title": title, "status": status})
    if isinstance(job, dict):
        job["plan"] = plan
    return True, "plan: " + json.dumps(plan, ensure_ascii=False)


# ------------------------------------------------- DIRECTOR LAYER
# The director record lives on the job dict (job["director"]) and
# is mirrored to the Worker (setup/runner/agentdirector) after every
# mutation, so the DO's copy — rec.director on the setupjob record —
# is the audit trail the Wave-0 /internal/state route reads back.
# Shape: {"plan": {vision, steps: [{title, acceptance}], risks, at},
#         "checks": [{step, verdict, evidence, at}],
#         "reviews": [{verdict, summary, defects, at}]}
# The handlers below are the only writers; run_loop's gates are the
# only enforcers. A rig that never registers these tools and never
# passes director=True runs the pre-director loop exactly.

def worker_director_post(kind, data):
    """Best-effort mirror of one director mutation (plan / check /
    review / sync) onto the job record in the Worker. Same
    discipline as worker_record: a lost post is logged, never
    fatal — agent_runner's terminal sync re-sends the full state
    before the outcome is reported."""
    worker = _worker()
    if not worker or not _job_id():
        return
    try:
        httpx.post(f"{worker}/api/setup/runner/agentdirector",
                   params={"job": _job_id()},
                   json={"kind": kind, "data": data},
                   headers=_headers(), timeout=20)
    except Exception as e:
        print("agentdirector post failed:", e, flush=True)


def worker_director_sync(job):
    """Re-send the job's whole director state (terminal sync)."""
    if isinstance(job, dict) and isinstance(job.get("director"), dict):
        worker_director_post("sync", job["director"])


def _director_state(job):
    if isinstance(job, dict):
        d = job.get("director")
        if isinstance(d, dict):
            return d
    return None


def _director_plan(job):
    """The job's director plan dict, or None when no valid plan
    record exists — the plan gate's single source of truth."""
    d = _director_state(job)
    if d:
        p = d.get("plan")
        if isinstance(p, dict) and isinstance(p.get("steps"), list) \
                and p["steps"]:
            return p
    return None


def _apply_director_plan(args, job):
    """director_plan handler (registered by
    tools_registry.register_director_tools, bound to one job
    record): the brain writes the job's VISION + PLAN before any
    work — the finished deliverable and what 'good' looks like,
    ordered steps each carrying a concrete acceptance check, and
    the risks/unknowns it will verify rather than assume. A plan
    may be replaced freely until the first step check exists;
    after that it is locked — a wrong plan is named by the final
    review, never silently swapped."""
    if not isinstance(job, dict):
        return False, ("director_plan unavailable: no job record is "
                       "bound to this run")
    d = job.get("director") if isinstance(job.get("director"), dict) \
        else {}
    if d.get("checks"):
        return False, ("refused: the director plan is locked — step "
                       "checks are already recorded against it. Work "
                       "the plan; the final review is where a wrong "
                       "plan gets named, not silently replaced.")
    vision = str(args.get("vision") or "").strip()
    if len(vision) < 12:
        return False, ("refused: a vision is required — a few lines "
                       "naming the finished deliverable, who it is "
                       "for, and what 'good' looks like for THIS task")
    steps_in = args.get("steps")
    if not isinstance(steps_in, list) or not steps_in:
        return False, ("refused: director_plan needs a non-empty "
                       "'steps' list of {title, acceptance} items")
    if len(steps_in) > DIRECTOR_STEPS_CAP:
        return False, (f"refused: plan has {len(steps_in)} steps — "
                       f"the cap is {DIRECTOR_STEPS_CAP}; plan the "
                       f"whole job in fewer, larger steps")
    steps = []
    for item in steps_in:
        if not isinstance(item, dict):
            return False, ("refused: each plan step must be a "
                           "{title, acceptance} object")
        title = str(item.get("title") or "").strip()[:DIRECTOR_TITLE_CAP]
        acc = str(item.get("acceptance") or "").strip()[:DIRECTOR_ACCEPT_CAP]
        if not title or not acc:
            return False, ("refused: every plan step needs a title "
                           "AND a concrete acceptance check — what "
                           "will be true, observably, when it is done")
        steps.append({"title": title, "acceptance": acc})
    risks_in = args.get("risks") if isinstance(args.get("risks"), list) \
        else []
    risks = [str(r).strip()[:DIRECTOR_RISK_CAP]
             for r in risks_in[:DIRECTOR_RISKS_CAP] if str(r).strip()]
    plan = {"vision": vision[:DIRECTOR_VISION_CAP], "steps": steps,
            "risks": risks, "at": int(time.time() * 1000)}
    job["director"] = {"plan": plan, "checks": [], "reviews": []}
    worker_director_post("plan", plan)
    return True, (f"director-plan recorded: {len(steps)} steps. Work "
                  f"them IN ORDER; after each step call director_check "
                  f"with evidence from real tool results; before done, "
                  f"verify the deliverable itself and call "
                  f"director_review.")


def _apply_director_check(args, job):
    """director_check handler: the brain checks ONE plan step
    against its acceptance check, with evidence from real tool
    results. Checks land in plan order (an earlier unchecked step
    refuses a later step's check). A fail verdict spends that
    step's rework budget (DIRECTOR_STEP_REWORK); past the budget
    the defect is carried to the final review — mechanically
    appended there by _apply_director_review, so it cannot be
    silently dropped."""
    plan = _director_plan(job)
    if not plan:
        return False, ("refused: no director plan exists yet — call "
                       "director_plan first")
    d = job["director"]
    try:
        step = int(args.get("step"))
    except Exception:
        return False, ("refused: 'step' must be the 1-based plan "
                       "step number")
    nsteps = len(plan["steps"])
    if step < 1 or step > nsteps:
        return False, (f"refused: step {step} is outside the plan "
                       f"(1..{nsteps})")
    verdict = str(args.get("verdict") or "").strip().lower()
    if verdict not in ("pass", "fail"):
        return False, "refused: verdict must be 'pass' or 'fail'"
    evidence = str(args.get("evidence") or "").strip()
    if len(evidence) < 8:
        return False, ("refused: evidence is required — state what "
                       "the tool results actually showed, not what "
                       "you intended")
    checks = d.setdefault("checks", [])
    checked = {c.get("step") for c in checks if isinstance(c, dict)}
    missing_earlier = [i for i in range(1, step) if i not in checked]
    if missing_earlier:
        return False, (f"refused: plan step(s) {missing_earlier} have "
                       f"no check yet — check steps in plan order")
    entry = {"step": step, "verdict": verdict,
             "evidence": evidence[:DIRECTOR_EVIDENCE_CAP],
             "at": int(time.time() * 1000)}
    checks.append(entry)
    worker_director_post("check", entry)
    fails = sum(1 for c in checks
                if c.get("step") == step and c.get("verdict") == "fail")
    done_count = len({c.get("step") for c in checks})
    if verdict == "pass":
        return True, (f"director-check recorded: step {step} PASS "
                      f"({done_count}/{nsteps} steps checked).")
    if fails <= DIRECTOR_STEP_REWORK:
        return True, (f"director-check recorded: step {step} FAIL "
                      f"(rework {fails}/{DIRECTOR_STEP_REWORK}). "
                      f"Rework this step NOW, then director_check it "
                      f"again — do not move on yet.")
    return True, (f"director-check recorded: step {step} FAIL — "
                  f"rework budget exhausted; the defect is carried "
                  f"to the final review as a known defect. Continue "
                  f"with the next step.")


def _apply_director_review(args, job):
    """director_review handler: the brain's final review of the
    deliverable against the VISION and every step check. Refused
    until every plan step carries a check. Steps whose LATEST
    check failed are appended to the review's defect list by the
    handler itself — a deliver verdict cannot hide them. The loop
    acts on the verdict: deliver arms the done gate, rework spends
    the one rework loop, fail ends the job as failed with the
    review's summary as the reason."""
    plan = _director_plan(job)
    if not plan:
        return False, ("refused: no director plan exists yet — call "
                       "director_plan first")
    d = job["director"]
    checks = d.get("checks") or []
    checked = {c.get("step") for c in checks if isinstance(c, dict)}
    missing = [i for i in range(1, len(plan["steps"]) + 1)
               if i not in checked]
    if missing:
        return False, (f"refused: cannot review yet — plan step(s) "
                       f"{missing} have no director_check")
    verdict = str(args.get("verdict") or "").strip().lower()
    if verdict not in ("deliver", "rework", "fail"):
        return False, ("refused: verdict must be 'deliver', "
                       "'rework' or 'fail'")
    summary = str(args.get("summary") or "").strip()
    if len(summary) < 8:
        return False, ("refused: a summary is required — the "
                       "review's judgement of the deliverable "
                       "against the vision, in your own words")
    defects_in = args.get("defects") if isinstance(args.get("defects"),
                                                    list) else []
    defects = [str(x).strip()[:DIRECTOR_DEFECT_CAP]
               for x in defects_in[:DIRECTOR_DEFECTS_CAP]
               if str(x).strip()]
    # Carried defects: steps whose latest check is a fail are known
    # defects of this delivery — appended mechanically.
    latest = {}
    for c in checks:
        if isinstance(c, dict):
            latest[c.get("step")] = c.get("verdict")
    for i in sorted(k for k, v in latest.items() if v == "fail"):
        carried = f"plan step {i} failed its check"
        if carried not in defects:
            defects.append(carried)
    entry = {"verdict": verdict,
             "summary": summary[:DIRECTOR_SUMMARY_CAP],
             "defects": defects[:DIRECTOR_DEFECTS_CAP],
             "at": int(time.time() * 1000)}
    d.setdefault("reviews", []).append(entry)
    worker_director_post("review", entry)
    if verdict == "deliver":
        return True, ("director-review recorded: DELIVER. Now "
                      "declare done — the answer must name the "
                      "deliverable and state only what the recorded "
                      "results showed.")
    if verdict == "rework":
        return True, ("director-review recorded: REWORK. Fix the "
                      "defects, re-check the affected steps, then "
                      "review again.")
    return True, ("director-review recorded: FAIL. The loop ends "
                  "this job as failed, with your summary as the "
                  "reason.")


def _tool_job_state(args):
    """REAL read-only tool: this job's own record, read through the
    existing runner job endpoint (the same read setup.get_job does).
    Reports state/step/note/plan only — no writes, nothing sealed."""
    job = fetch_job_state()
    if job is None:
        return False, "job record unreachable via the runner channel"
    bits = [f"state={job.get('state') or '?'}",
            f"provider={job.get('provider') or '?'}"]
    if job.get("step"):
        bits.append(f"step={job['step']}")
    if job.get("note"):
        bits.append(f"note={str(job['note'])[:160]}")
    nsteps = len(job.get("steps") or [])
    bits.append(f"recorded steps={nsteps}")
    # E10: plan from the record — the plan field when present, else
    # reconstructed from the last recorded set_plan step.
    plan = job.get("plan")
    if not (isinstance(plan, (list, tuple)) and plan):
        plan = None
        for st in job.get("steps") or []:
            if (isinstance(st, dict) and st.get("tool") == "set_plan"
                    and st.get("ok")):
                plan = _plan_from_result(st.get("result")) or plan
    if isinstance(plan, (list, tuple)) and plan:
        def _fmt(p):
            if isinstance(p, dict):
                return f"[{p.get('status') or 'pending'}] {p.get('title') or ''}"
            return str(p)
        plan_lines = "\n".join(f"  - {_fmt(p)[:120]}" for p in plan[:10])
        bits.append(f"plan:\n{plan_lines}")
    return True, "; ".join(bits)


def _tool_get_history(args):
    """REAL read-only tool: retrieve the full step history from the job
    record. Args: {limit?, offset?} — limit defaults to 100, offset
    defaults to 0 (most recent first). Returns the steps with their
    tool, args, ok/FAILED, result, and sequence number. The loop's
    HISTORY_WINDOW limits what the brain sees by default; this tool
    lets the brain access the complete record when context is needed."""
    job = fetch_job_state()
    if job is None:
        return False, "job record unreachable via the runner channel"
    steps = job.get("steps") or []
    if not isinstance(steps, list):
        return True, "no steps recorded yet"
    # Parse args
    try:
        limit = int(args.get("limit") or 100)
    except Exception:
        limit = 100
    try:
        offset = int(args.get("offset") or 0)
    except Exception:
        offset = 0
    limit = max(1, min(500, limit))  # clamp
    offset = max(0, offset)
    # Filter to completed/inflight entries (skip phase markers)
    entries = []
    for e in steps:
        if not isinstance(e, dict):
            continue
        if e.get("phase") in ("started", "chain"):
            continue
        entries.append(e)
    # Most recent first
    entries.reverse()
    total = len(entries)
    slice_entries = entries[offset:offset + limit]
    if not slice_entries:
        return True, f"no steps in range (total={total}, offset={offset}, limit={limit})"
    lines = [f"step history (total={total}, showing {len(slice_entries)} from offset {offset}):"]
    for e in slice_entries:
        tool = str(e.get("tool") or "?")
        arg = str(e.get("arg") or "")
        if len(arg) > 200:
            arg = arg[:200] + "..."
        ok = "ok" if e.get("ok") else "FAILED"
        result = str(e.get("result") or "")
        if len(result) > 300:
            result = result[:300] + "..."
        n = e.get("n") or "?"
        lines.append(f"  #{n} {tool} ({ok}) arg={arg} -> {result}")
    return True, "\n".join(lines)


def default_tools():
    """The minimal E1 tool set: two stubs (noop/echo — they exist so
    rigs and smoke runs can exercise the loop with zero side effects)
    plus real read-only tools (job_state, get_history). Real tool families
    (browser actions, file ops, render primitives) register in E2.

    Each dict includes E2 metadata (mutating, needs_allow, stub, schema)
    so the loop's Allow gate and rigs that inspect the tool list work
    consistently regardless of whether tools came from the Registry or
    this fallback."""
    return [
        {"name": "noop", "desc": "Do nothing and report ok. Stub for smoke tests.",
         "run": _tool_noop, "mutating": False, "needs_allow": False,
         "stub": True, "schema": {}},
        {"name": "echo", "desc": "Return the given text unchanged. Args: {text}. Stub.",
         "run": _tool_echo, "mutating": False, "needs_allow": False,
         "stub": True, "schema": {"text": {"type": "string", "required": True, "desc": "the text to return"}}},
        {"name": "job_state", "desc": "Read this job's own record (state, current step, note, recorded step count, plan). Read-only, no side effects.",
         "run": _tool_job_state, "mutating": False, "needs_allow": False,
         "stub": False, "schema": {}},
        {"name": "get_history", "desc": "Retrieve the full step history from the job record. Args: {limit?, offset?} — limit defaults to 100, offset defaults to 0 (most recent first). Read-only, no side effects.",
         "run": _tool_get_history, "mutating": False, "needs_allow": False,
         "stub": False, "schema": {"limit": {"type": "number", "required": False, "desc": "max steps to return (default 100, max 500)"},
                                  "offset": {"type": "number", "required": False, "desc": "skip this many most-recent steps (default 0)"}}},
    ]


# -------------------------------------------------------------------- loop

def _arg_summary(action):
    args = action.get("args")
    if isinstance(args, dict):
        # sort_keys: the repeat/failed-signature guards key on this
        # summary — the same call with keys emitted in a different
        # order is the same call (app loop run 2: html_app_check
        # repeats slipped the guards on key order alone).
        return json.dumps(args, ensure_ascii=False,
                          sort_keys=True)[:200]
    return str(action.get("arg") or "")[:200]


def _normalize(res):
    """Normalize a tool handler's return to (ok, result_str)."""
    if isinstance(res, tuple) and len(res) == 2:
        return bool(res[0]), str(res[1] or "")
    if isinstance(res, dict):
        return bool(res.get("ok", True)), str(res.get("result") or "")
    if res is None:
        return True, ""
    return True, str(res)


def _voice_reword_hint(history):
    """After a divi_voice failure naming a sentence, the
    next move is rewording that sentence — not calling
    divi_voice again unchanged (supervised run 23)."""
    hist = list(history or [])
    for idx in range(len(hist) - 1, -1, -1):
        h = hist[idx]
        action = str(h.get("action") or "")
        result = str(h.get("result") or "")
        if action in ("edit_file", "file_write") and \
                result.startswith("ok:"):
            return None
        if action != "divi_voice":
            continue
        if result.startswith("FAILED:") and \
                "failed on sentence" in result:
            # M43: name the exact sentence and the exact edit —
            # a vague "reword that sentence" deadlocked the
            # brain against the repeat guard for 100 steps.
            import re as _re
            _m = _re.search(r"failed on sentence '([^']+)'",
                            result)
            _sent = _m.group(1) if _m else ""
            return ("divi_voice FAILED on a named sentence"
                    + (f": {_sent!r}" if _sent else "")
                    + ". reword ONLY that sentence now with "
                    "edit_file: {\"path\": \"script.txt\", "
                    "\"old_text\": "
                    + (f"{_sent!r}" if _sent else
                       "\"<the failing sentence>\"")
                    + ", \"new_text\": \"<same meaning, at "
                    "least 6 words>\"}. Then run script_check, "
                    "then call divi_voice again. Do not call "
                    "divi_voice unchanged.")
        if result.startswith("ok:"):
            return None
    return None


def _app_fix_hint(history):
    """After an html_app_check failure, the next move is fixing
    the named broken code — not calling html_app_check again
    (app loop run 2: checks at steps 25/28/31/38/50/56/58/74/75/83
    with no edit between). Returns the fix instruction while the
    last app check FAILED and no file mutation has succeeded
    since."""
    hist = list(history or [])
    for idx in range(len(hist) - 1, -1, -1):
        h = hist[idx]
        action = str(h.get("action") or "")
        result = str(h.get("result") or "")
        if action in ("edit_file", "file_write", "file_append") \
                and result.startswith("ok:"):
            return None
        if action != "html_app_check":
            continue
        if result.startswith("FAILED:"):
            broken = ""
            marker = "broken code: "
            if marker in result:
                broken = result.split(marker, 1)[1][:160]
            if "no inline <script>" in result \
                    or "script blocks=0" in result:
                # Missing-script failure (app loop run 11): the
                # fix is appending the script, not searching.
                return ("html_app_check FAILED: the app file "
                        "has NO script yet. Call file_append "
                        "NOW to add the <script> part defining "
                        "window.ExpenseApp with the task's API, "
                        "then re-run html_app_check. Do not "
                        "search_text again — there is no broken "
                        "code to find.")
            hint = ("html_app_check FAILED: fix the app before "
                    "checking again. search_text the broken code, "
                    "edit_file the correction (string concatenation, "
                    "no backticks), then re-run html_app_check.")
            if broken:
                hint += f" Broken code: {broken}"
            return hint
        if result.startswith("ok:"):
            return None
    return None


def _app_check_due(history):
    """True when an .html file was written/appended/edited and
    no html_app_check has passed since the last mutation (app
    loop run 9: the brain appended parts, then circled reads
    for 100+ steps without ever checking the app)."""
    hist = list(history or [])
    mutated = False
    for idx in range(len(hist) - 1, -1, -1):
        h = hist[idx]
        action = str(h.get("action") or "")
        result = str(h.get("result") or "")
        arg = str(h.get("arg") or "")
        if action == "html_app_check" and result.startswith("ok:"):
            return False
        if action in ("edit_file", "file_write", "file_append") \
                and result.startswith("ok:") \
                and (".html" in arg or ".html" in result):
            mutated = True
            break
    return mutated


def _app_check_passed(history):
    """True when the latest html_app_check passed and no file
    mutation has happened since (app loop run 12: after PASS
    the brain circled reads/searches instead of recording
    director checks)."""
    hist = list(history or [])
    for idx in range(len(hist) - 1, -1, -1):
        h = hist[idx]
        action = str(h.get("action") or "")
        result = str(h.get("result") or "")
        if action in ("edit_file", "file_write", "file_append") \
                and result.startswith("ok:"):
            return False
        if action == "html_app_check":
            return result.startswith("ok:")
    return False


def _selected_from_result(result, tools):
    """Tools named in a tool_select result (full, untruncated
    result text — the recorded copy is capped)."""
    return [t for t in tools
            if f"'{t['name']}'" in result
            or f'"{t["name"]}"' in result]


def _allowed(allow, name, args):
    """The E2 Allow gate's decision for one needs_allow tool call.
    allow may be: True (everything allowed), a callable
    allow(name, args) -> bool (the job's Allow check), or a container
    of allowed tool names. Anything else — None included — means NOT
    allowed: an un-Allowed mutating call is refused by default, never
    run on silence. A broken Allow check also reads as not allowed."""
    if allow is True:
        return True
    if callable(allow):
        try:
            return bool(allow(name, args))
        except Exception:
            return False
    if isinstance(allow, (set, frozenset, list, tuple)):
        return name in allow
    return False


def _takes_instructions(fn):
    """True when a brain callable accepts the loop's E6 operating
    instructions (an "instructions" parameter, or **kwargs to carry
    it). Brains written against the E1 contract — (goal, history,
    tools, observation) — return False and are called exactly as
    before; worker_brain accepts the parameter and forwards the
    instructions as the agentstep payload's system context."""
    try:
        params = inspect.signature(fn).parameters
    except (TypeError, ValueError):
        return False
    if "instructions" in params:
        return True
    return any(p.kind == inspect.Parameter.VAR_KEYWORD
               for p in params.values())


def _call_handler(tool, args):
    """Run one tool handler synchronously and normalize its outcome
    (a raise becomes a FAILED result, never a dead loop — the E1
    contract)."""
    try:
        return _normalize(tool["run"](args))
    except Exception as e:
        return False, f"{tool['name']} error: {str(e)[:RESULT_CAP]}"


def _call_handler_cancellable(tool, args, stop):
    """E5: run a cancel-declaring tool's handler on a daemon thread
    while polling the stop flag. Returns ("ok", ok, result) when
    the handler finishes on its own, or ("stopped", False, "") when
    a stop lands mid-run: the tool's cancel hook is then called
    (best-effort — signalling IS the cooperative contract) and the
    loop waits CANCEL_GRACE_S for the handler to wind down before
    halting regardless; a handler that ignores its hook may finish
    in the background, but its late result is discarded and never
    recorded as this step's result."""
    box = {}

    def _target():
        box["out"] = _call_handler(tool, args)

    th = threading.Thread(target=_target, daemon=True)
    th.start()
    while th.is_alive():
        th.join(0.05)
        if not th.is_alive():
            break
        try:
            stopped = bool(stop())
        except Exception:
            stopped = False   # a broken stop poll is "no signal"
        if stopped:
            try:
                tool["cancel"]()
            except Exception:
                pass
            th.join(CANCEL_GRACE_S)
            return "stopped", False, ""
    return "ok", box["out"][0], box["out"][1]


# ------------------------------------------------------- E6 done gate

def _norm_requirement(r):
    """Normalize one declared evidence requirement to
    {"tool": str, "contains": str, "args": ...}: a bare string
    names a tool that must have a recorded OK result; a dict may
    name "tool" and/or "contains" (a substring the OK result must
    contain — how a required artifact / check is declared). E7: a
    dict carrying "args" is a VERIFY-style requirement — its
    value rides along untouched (None when the key is absent) and
    _verify_gap interprets it."""
    if isinstance(r, str):
        return {"tool": r, "contains": "", "args": None}
    if isinstance(r, dict):
        return {"tool": str(r.get("tool") or ""),
                "contains": str(r.get("contains")
                                or r.get("result_contains") or ""),
                "args": (r.get("args") if "args" in r else None)}
    return {"tool": "", "contains": "", "args": None}


def _args_match(want, got):
    """Subset match for a verify-style requirement: every key/value
    the requirement declares must equal the recorded step's args
    (the step may carry more). Values compare with ==, so lists
    and dicts match structurally. A step whose args were never
    recorded (None — e.g. a seed-history entry) never matches."""
    if not isinstance(got, dict):
        return False
    return all(got.get(k) == v for k, v in want.items())


def _verify_gap(req, events):
    """E7: check one verify-style requirement against the recorded
    OK events (dicts {"tool", "args", "mutating", "seq"} in run
    order). Returns None when satisfied, else the gap description.

    Satisfied = an OK event from the requirement's tool whose args
    match the requirement's args AND whose seq is AFTER the last
    OK mutating event that wrote the artifact the args name
    (args["path"]) — so a verify of an earlier version of the
    file, or a FAILED verify (never an OK event), cannot pass the
    gate. When no write to the artifact is on record, any matching
    OK verify satisfies it (verifying a pre-existing file)."""
    want_args = req["args"]
    # Heavy-test fix (2026-12-04): the artifact a verify-style
    # requirement guards is named "path" by verify_file_contains /
    # verify_csv_rows but "output" by verify_csv_subset, and a
    # write lands via "path" (file_write/edit_file/file_append)
    # or "dest" (filter_csv). Reading only "path" left subset
    # verifies with no ordering rule at all — a verify recorded
    # before a tampering rewrite satisfied the gate (false Done
    # with wrong cleaned.csv on disk).
    artifact = want_args.get("path") or want_args.get("output")
    last_write = None
    if isinstance(artifact, str) and artifact:
        for ev in (events or []):
            ev_args = ev.get("args") or {}
            wrote = ev_args.get("path") or ev_args.get("dest")
            if ev.get("mutating") and wrote == artifact:
                if last_write is None or ev["seq"] > last_write:
                    last_write = ev["seq"]
    for ev in (events or []):
        if ev.get("tool") != req["tool"]:
            continue
        if not _args_match(want_args, ev.get("args")):
            continue
        if last_write is not None and ev["seq"] <= last_write:
            continue
        return None
    where = (f" after the last write to {artifact!r}"
             if last_write is not None else "")
    return (f"missing evidence: no recorded OK {req['tool']!r} step "
            f"with args {want_args!r}{where}")


def _evidence_gaps(requirements, ok_steps, events=None, job=None):
    """The done-evidence gate's check: for every declared
    requirement, is there a recorded OK step satisfying it?
    ok_steps is a list of (tool, result) pairs — the goal's seed
    history OK entries plus every OK step this run executed.
    events (E7) is the parallel list of OK event dicts carrying
    each step's args + mutating flag + sequence number, which
    verify-style requirements (a dict with "args") are checked
    against; plain requirements keep the E6 check on ok_steps.

    E10: Verify-after-edit gate — when evidence requirements are
    declared, the gate also checks that any mutating file operation
    (edit_file, file_write, file_append) on a file that EXISTED
    before the job's first write to it is followed by a verification
    step for that file (a file_read re-read, a verify_* tool naming
    it, or an OK run_command after the edit). A file the job itself
    created is not gated — creating outputs is the normal case the
    E7/E8 declared-evidence checks already cover.

    Returns the list of gap descriptions (empty = gate passes)."""
    gaps = []
    for r in (requirements or []):
        req = _norm_requirement(r)
        if req["args"] is not None:
            # E7 verify-style: the named tool must have verified,
            # with exactly these args, after the artifact's last
            # write. Content existence (E6) is not enough.
            if not isinstance(req["args"], dict):
                gaps.append("a verify-style evidence requirement "
                            "was declared with non-object args and "
                            "cannot be satisfied")
                continue
            if not req["tool"]:
                gaps.append("a verify-style evidence requirement "
                            "was declared without a tool name and "
                            "cannot be satisfied")
                continue
            gap = _verify_gap(req, events)
            if gap:
                gaps.append(gap)
            continue
        if not req["tool"] and not req["contains"]:
            gaps.append("an empty evidence requirement was declared "
                        "and cannot be satisfied")
            continue
        hit = any((not req["tool"] or t == req["tool"])
                  and (not req["contains"] or req["contains"] in res)
                  for t, res in ok_steps)
        if not hit:
            want = []
            if req["tool"]:
                want.append(f"a recorded OK result from tool {req['tool']!r}")
            if req["contains"]:
                want.append(f"a recorded OK result containing {req['contains']!r}")
            gaps.append("missing evidence: no " + " and ".join(want))

    # E10: Verify-after-edit gate (divya-fixed semantics).
    # Only edits of a PRE-EXISTING file are gated. Pre-existence is
    # decided, per file, by (in order):
    #   1. the workspace layer's record flag
    #      "_e10_file_existed_before_<path>" on the job dict — set by
    #      file_write/file_append at write time, when the registry
    #      was built with the same job record (the production path);
    #   2. inference from the run's own events: the file's first
    #      mutating op was edit_file (an edit can only land on an
    #      existing file), or an OK file_read / a compute/verify step
    #      naming the file precedes its first write — the file was
    #      provably there before the job touched it.
    # Seed-history events carry args=None, so they prove nothing —
    # a resumed run re-verifies in-run (the E7 convention).
    # v127 (divya process): the verify-after-edit gate also bites
    # when NO evidence was declared — mutating a pre-existing file
    # and claiming done without any verification is exactly the
    # unverified-done failure the gate exists to stop.
    if events:
        # Heavy-test fix (2026-12-04): filter_csv writes its dest
        # file — overwriting a pre-existing dest without a later
        # verify is the same unverified mutation file_write is
        # gated for, so filter_csv joins the gated writers (its
        # write path is args["dest"], not args["path"]).
        mutating_file_tools = {"edit_file", "file_write",
                               "file_append", "filter_csv"}
        first_mut = {}   # path -> (seq, tool) of its first mutating op
        last_mut = {}    # path -> seq of its last mutating op
        proof = {}       # path -> earliest seq proving pre-existence
        for ev in events:
            tool = str(ev.get("tool") or "")
            args = ev.get("args") or {}
            path = args.get("path")
            if tool == "filter_csv":
                path = args.get("dest")
            if isinstance(path, str) and path:
                if tool in mutating_file_tools:
                    if path not in first_mut:
                        first_mut[path] = (ev.get("seq", 0), tool)
                    last_mut[path] = ev.get("seq", 0)
                elif tool == "file_read":
                    proof.setdefault(path, ev.get("seq", 0))
            # A read-only step naming a file as path / output /
            # source proves the file was there before any later
            # write to it (verify_csv_subset names its output).
            if tool not in mutating_file_tools:
                for _k in ("path", "output", "source"):
                    _v = args.get(_k)
                    if isinstance(_v, str) and _v:
                        proof.setdefault(_v, ev.get("seq", 0))

        def _is_verify_for(ev, path, after_seq):
            if ev.get("seq", 0) <= after_seq:
                return False
            tool = str(ev.get("tool") or "")
            if tool == "run_command":
                # A command check has no path arg: an OK run after
                # the last edit is the verification (the brief's
                # "run the check after the change").
                return True
            if tool == "file_read" or tool.startswith("verify_"):
                eargs = ev.get("args") or {}
                return (eargs.get("path") == path
                        or eargs.get("output") == path)
            return False

        for path, mut_seq in last_mut.items():
            fseq, ftool = first_mut[path]
            flag = (job.get("_e10_file_existed_before_" + path)
                    if isinstance(job, dict) else None)
            if isinstance(flag, bool):
                existed = flag
            else:
                existed = (ftool == "edit_file"
                           or (path in proof and proof[path] < fseq))
            if not existed:
                continue
            if not any(_is_verify_for(ev, path, mut_seq)
                       for ev in events):
                gaps.append(
                    f"verify-after-edit: file {path!r} was modified by a "
                    f"mutating tool but no subsequent verification "
                    f"(file_read, a verify_* tool, or run_command) was "
                    f"recorded for it"
                )

    return gaps


def run_loop(goal, tools, brain=None, record=None, stop=None,
             max_steps=MAX_STEPS, deadline_s=None, observation=None,
             allow=None, seed_history=None, step_offset=0,
             verify_first_for=None, record_started=False,
             job=None, instructions=None, load_instructions=True,
             evidence=None, director=False):
    """Run the general agent loop.

    goal:        the task text (job-type agnostic).
    tools:       list of tool dicts (see module docstring).
    brain:       callable(goal, history, tools, observation) -> action
                 dict | None. Default: worker_brain (agentstep).
    record:      callable(entry) — persists one step entry. Default:
                 worker_record (job record steps[] via the Worker).
    stop:        callable() -> bool — checked at every step boundary
                 (the checkpoint between steps). Default: worker_stop.
    max_steps:   brain-decision budget (default MAX_STEPS=40, browse's).
                 Counts TOTAL steps including step_offset, so resuming
                 a job does not mint a fresh budget per runner.
    deadline_s:  optional wall-clock budget; None = no deadline.
    observation: optional extra context handed to the brain each step
                 (e.g. a page snapshot for browser-flavoured jobs).
    allow:       the E2 Allow grant for needs_allow tools — True, a
                 callable(name, args) -> bool, or a container of
                 allowed tool names. Default None = no Allow: a
                 needs_allow call is refused as a FAILED step (the
                 handler never runs) and the brain replans.
    seed_history: E3 — history entries rebuilt from a previous run's
                 job record (see build_resume_history); the brain
                 starts from exactly what the record proves happened.
    step_offset: E3 — step number the record already reached; new
                 entries continue from there, never reusing a number.
    verify_first_for: E3 — name of a step a previous runner started
                 but never finished (effect UNKNOWN). While set, any
                 mutating / needs_allow call is REFUSED as a FAILED
                 step until a read-only tool completes — the loop's
                 mechanical verify-before-redo guard.
    record_started: E3 — when True, a {"phase": "started"} entry is
                 recorded BEFORE each tool handler runs, so a runner
                 dying mid-step leaves the started-but-unfinished
                 marker resume reads. Default False keeps the E1/E2
                 record shape for callers that do not resume.
    job:         E6 — the job record dict this run serves, when the
                 caller has it: the source of the job instruction
                 layer and of job["evidence"], and the dict the
                 loaded-instructions manifest is stamped onto as
                 job["instructionsLoaded"].
    instructions: E6 — explicit operating-instructions text. When
                 None (the default) the loop loads the layered text
                 via engine_instructions at job start; pass
                 load_instructions=False to run with none.
    evidence:    E6 — the goal's declared evidence requirements
                 (see _norm_requirement for the shapes). Falls back
                 to job["evidence"] when the arg is None. When any
                 requirements are in force, a done claim must pass
                 the done-evidence gate (module docstring). E7 —
                 a requirement dict carrying "args" is verify-style:
                 it passes only on a recorded OK step from the
                 named (verify) tool with matching args, recorded
                 after the artifact's last write. E8 — the same
                 requirements also auto-close the run: the moment
                 a completed step leaves every requirement
                 satisfied, the loop ends the run DONE itself
                 ("evidence complete — auto-closed") instead of
                 waiting for the brain to declare done.

    director:    DIRECTOR LAYER — when True (production agent jobs,
                 via agent_runner), the loop enforces the plan /
                 check / review discipline mechanically: no tool
                 step executes before a director_plan record exists
                 on the job (the plan gate — a bounded number of
                 refused actions, then the run fails honestly); a
                 done claim is rejected until every plan step
                 carries a director_check and a FRESH director_review
                 with verdict "deliver" exists (the review gate —
                 rejected claims end UNVERIFIED, like the evidence
                 gate); a review verdict of "fail" ends the run as
                 failed with the review's summary, and "rework"
                 spends the single rework loop. Any work after a
                 review makes it stale. The E8 auto-close is disabled
                 while the layer is active — done passes the review
                 gate or not at all. Requires the job dict (the
                 director state lives on it) and the director tools
                 registered in `tools`. Default False: every other
                 caller runs the pre-director loop exactly.

    Returns (status, output): status is "done" | "failed" |
    "stopped" | "unverified" (E6 — done claimed without the
    declared evidence); output is the done answer, the honest
    failure reason, or "".
    """
    brain = brain or worker_brain
    record = record or worker_record
    stop = stop or worker_stop
    by_name = {t["name"]: t for t in tools}
    # ROUTING ENFORCEMENT (2026-11-30 training): after a
    # successful tool_select, the brain is offered only the
    # selected minimal set (+ core). Offering every tool on
    # every step disturbed the brain into loops (supervised
    # runs 2-4); routing must narrow the actual offer.
    selected_tools = None
    history = [dict(h) for h in (seed_history or [])]
    # E10: on a resumed run, restore the plan from the seed record's
    # last set_plan step when the job dict does not already carry it
    # — the record is the persistence, not any runner's memory.
    if isinstance(job, dict) and not job.get("plan"):
        for h in history:
            if str(h.get("action") or "") == "set_plan":
                restored = _plan_from_result(h.get("result"))
                if restored:
                    job["plan"] = restored
    t0 = time.time()
    steps = int(step_offset or 0)
    pending_verify = str(verify_first_for or "") or None

    # E6: operating instructions, loaded at job start and handed to
    # the brain as its system context on every call — but only to
    # brains whose contract accepts them (worker_brain does; the
    # E1-signature rig brains are called exactly as before).
    instructions_text = None
    if instructions is not None:
        instructions_text = str(instructions)
    elif load_instructions:
        try:
            instructions_text, _manifest = \
                engine_instructions.load_instructions(job=job)
            if isinstance(job, dict):
                job["instructionsLoaded"] = _manifest
        except Exception as e:
            print("agent_loop: instruction loading failed:", e, flush=True)
            instructions_text = None
    brain_takes_instructions = bool(instructions_text) \
        and _takes_instructions(brain)

    # E6: the evidence this goal's done claim will be verified
    # against — OK steps the record already holds (seed history)
    # plus every OK step this run executes.
    evidence_reqs = evidence
    if evidence_reqs is None and isinstance(job, dict):
        evidence_reqs = job.get("evidence")
    ok_steps = []
    # E7: the same OK steps as events — tool + args + mutating +
    # sequence — for verify-style requirements. Seed-history
    # entries carry no structured args (their "arg" is a display
    # summary), so their events record args=None: they can never
    # satisfy a verify-style requirement, and a resumed run must
    # verify again in-run. That is the conservative direction —
    # a verify is cheap, a stale one is worthless.
    ok_events = []
    for i, h in enumerate(history):
        res = str(h.get("result") or "")
        if res.startswith("ok: "):
            ok_steps.append((str(h.get("action") or ""), res[4:]))
            ok_events.append({"tool": str(h.get("action") or ""),
                              "args": None, "mutating": False,
                              "seq": i - len(history)})
    verify_failures = 0

    # DIRECTOR LAYER state (inert unless director=True): refused
    # actions at the plan gate, rejected done claims at the
    # check/review gate, rework loops spent, and whether the latest
    # deliver-review is still fresh (any real work or fresh check
    # after it makes it stale — the deliverable it judged changed).
    plan_refusals = 0
    director_gate_failures = 0
    d_rework_loops = 0
    d_review_fresh = False
    fail_rejections = 0
    seen_readonly = {}
    # v127 (divya process): mistake-loop state — signatures of
    # calls whose handler EXECUTED and FAILED. An identical repeat
    # is refused mechanically (fix the cause, change the call);
    # any OK step clears the set (state changed since the failure).
    failed_sigs = {}
    # v127 context-first: a job record with prior steps that the
    # brain was NOT handed as seed history must be read
    # (job_state / get_history) before director_plan is accepted.
    record_read = False
    prior_unread = bool(isinstance(job, dict) and job.get("steps")) \
        and not seed_history
    # Heavy-test fix (2026-12-04): the Worker brain sees only the
    # last HISTORY_WINDOW history entries (worker_brain truncates
    # the payload), so on a long resumed job the settled choices
    # and corrections recorded early are INVISIBLE to it — the
    # heavy test's truncated-view brain guessed a settled filter
    # wrong and the guess executed. When the seed history is
    # longer than the brain's view, no mutating call executes
    # until the brain has read the full record (job_state /
    # get_history) in this run. Read-only calls stay free.
    truncated_view = len(seed_history or []) > HISTORY_WINDOW

    def _next_step():
        dplan = _director_plan(job) if director else None
        if not dplan:
            return None
        dstate = _director_state(job) or {}
        checked = {c.get("step") for c in
                   (dstate.get("checks") or [])
                   if isinstance(c, dict)}
        for i, s in enumerate(dplan.get("steps") or [], 1):
            if i not in checked:
                return i, s
        return None

    def _loop_observation():
        if not director:
            return observation
        appfix = _app_fix_hint(history)
        if appfix:
            parts = [appfix]
            if observation:
                parts.append(str(observation))
            return " ".join(parts)
        if _app_check_due(history):
            parts = ["An .html app file exists and html_app_check "
                     "has not passed since the last edit. Call "
                     "html_app_check NOW on the app file; fix what "
                     "it names before more reads or appends."]
            if observation:
                parts.append(str(observation))
            return " ".join(parts)
        if _app_check_passed(history):
            nxt0 = _next_step()
            if nxt0:
                i0, s0 = nxt0
                parts = [f"html_app_check PASSED. Record "
                         f"director_check for plan step {i0} "
                         f"({s0.get('title', '')}) NOW with "
                         "verdict pass and evidence citing the "
                         "html_app_check PASS. Do not read or "
                         "search the file again."]
                if observation:
                    parts.append(str(observation))
                return " ".join(parts)
        reword = _voice_reword_hint(history)
        if reword:
            parts = [reword]
            if observation:
                parts.append(str(observation))
            return " ".join(parts)
        nxt = _next_step()
        parts = []
        if not _director_plan(job):
            parts.append("No director plan yet: call "
                         "director_plan first.")
        elif nxt:
            i, s = nxt
            step_text = (str(s.get("title", "")) + " "
                         + str(s.get("acceptance", "")))
            named = [t["name"] for t in
                     (selected_tools or tools)
                     if t["name"] in step_text]
            named_done = [n for n in named if any(
                str(h.get("action") or "") == n
                and str(h.get("result") or "")
                .startswith("ok:") for h in history)]
            if named_done:
                parts.append(
                    f"Plan step {i} ({s.get('title', '')}) "
                    f"tool {named_done[0]} already "
                    "succeeded. Call director_check for "
                    f"step {i} now with evidence from that "
                    "result. Do not call "
                    f"{named_done[0]} again.")
            else:
                # Verb->tool nudge (app loop run 3): plan steps
                # that say "write/build" without naming a tool
                # left the brain circling bookkeeping tools. When
                # no file mutation has succeeded yet and the step
                # is a writing step, name file_write concretely.
                suggest = ""
                if named:
                    suggest = f" Call {named[0]} now."
                elif any(w in step_text.lower() for w in
                         ("write", "build", "create", "make")):
                    avail = {t["name"] for t in
                             (selected_tools or tools)}
                    mutated = any(
                        str(h.get("action") or "") in
                        ("file_write", "file_append", "edit_file")
                        and str(h.get("result") or "")
                        .startswith("ok:") for h in history)
                    if "file_write" in avail and not mutated:
                        suggest = (" Call file_write now to "
                                   "create the file this step "
                                   "needs.")
                    elif "file_append" in avail:
                        suggest = (" Call file_append now to "
                                   "add the next part.")
                parts.append(
                    f"Next unfinished plan step: {i} "
                    f"({s.get('title', '')}). Acceptance: "
                    f"{s.get('acceptance', '')}. Execute "
                    "the tool that satisfies this step, "
                    "then director_check it. Do not call "
                    "director_plan or tool_select again."
                    + suggest)
        else:
            if _app_check_passed(history):
                parts.append(
                    "All plan steps checked and "
                    "html_app_check PASSED. Call "
                    "director_review NOW with verdict "
                    "'deliver' and a judgement citing the "
                    "html_app_check PASS, then finish with "
                    "done. Do not read files or job_state "
                    "again.")
            else:
                parts.append("All plan steps checked: verify "
                             "the deliverable and call "
                             "director_review.")
        if selected_tools:
            parts.append(
                "tool_select SUCCEEDED; available tools: "
                + ", ".join(t["name"]
                            for t in selected_tools) + ".")
        if observation:
            parts.append(str(observation))
        return " ".join(parts)

    def emit(entry):
        try:
            record(entry)
        except Exception as e:
            print("agent_loop: record failed:", e, flush=True)

    while steps < max_steps:
        if deadline_s is not None and time.time() - t0 > deadline_s:
            return "failed", f"Time limit ayipoyindhi ({steps} steps tarvatha)."
        # Stop is honoured at the checkpoint BEFORE the next step —
        # the same poll point browse/setup use (the app flips the job
        # state; the runner obeys on its next poll).
        try:
            if stop():
                emit({"n": steps, "tool": "stopped", "arg": "", "ok": True,
                      "result": "stop requested — loop halted at checkpoint",
                      "at": int(time.time() * 1000)})
                return "stopped", ""
        except Exception:
            pass  # a broken stop poll is "no signal", never a dead loop
        offered = selected_tools if selected_tools else tools
        if director and _voice_reword_hint(history):
            # M43: once the record is read, only the reword
            # tools stay offered — read-only loops cannot
            # starve the edit the hint names.
            _rw_tools = ("edit_file", "script_check",
                         "divi_voice") if record_read else (
                "edit_file", "file_read", "script_check",
                "divi_voice", "director_check", "job_state",
                "get_history")
            offered = [t for t in offered
                       if t["name"] in _rw_tools]
        elif director:
            nxt = _next_step()
            if nxt:
                step_text = (str(nxt[1].get("title", ""))
                             + " "
                             + str(nxt[1].get("acceptance",
                                              "")))
                named = [t for t in offered
                         if t["name"] in step_text]
                named_done = [t for t in named if any(
                    str(h.get("action") or "")
                    == t["name"]
                    and str(h.get("result") or "")
                    .startswith("ok:") for h in history)]
                if named_done:
                    offered = [t for t in offered
                               if t["name"] in (
                                   "director_check",
                                   "director_review",
                                   "job_state",
                                   "get_history")]
                    named = []
                if named:
                    keep = ["director_check",
                            "director_review", "job_state",
                            "get_history"]
                    if any(t["name"] == "edit_file"
                           for t in named):
                        keep.append("file_read")
                    offered = named + [
                        t for t in offered
                        if t["name"] in keep
                        and t not in named]
        if brain_takes_instructions:
            action = brain(goal, list(history), offered,
                           _loop_observation(),
                           instructions=instructions_text)
        else:
            action = brain(goal, list(history), offered,
                           _loop_observation())
        if action is None:
            return "failed", "Brain nunchi response raaledhu (agentstep unreachable) — step plan cheyyalekapoya."
        kind = str(action.get("action") or "").lower()
        # Action-shape normalization (app loop run 8): free
        # brains sometimes emit the tool name AS the action
        # ({"action":"job_state","arg":{}}). When the action
        # names an offered tool, treat it as that tool call.
        if kind not in ("tool", "done", "fail") and kind in by_name:
            _args = action.get("args")
            if not isinstance(_args, dict):
                _args = action.get("arg")
            action = {"action": "tool", "tool": kind,
                      "args": _args if isinstance(_args, dict) else {}}
            kind = "tool"
        steps += 1
        if kind == "done":
            answer = str(action.get("answer") or "").strip()
            if not answer:
                history.append({"action": "done",
                                "result": "rejected: empty answer — an answer must state what the tool results actually showed"})
                continue
            if director and not _director_plan(job):
                # DIRECTOR plan gate, done side: a job with no plan
                # record has executed nothing and cannot be done.
                history.append({"action": "done",
                                "result": "FAILED: director plan gate — no plan record exists for this job. Call director_plan first (vision, steps with acceptance checks, risks); a job without a plan does not execute and cannot be done."})
                continue
            if director:
                # DIRECTOR check/review gate: every plan step must
                # carry a check, and a FRESH deliver-review must
                # exist — delivery without a review record is
                # impossible here, not just discouraged. Rejected
                # claims follow the evidence gate's shape: named
                # gaps, a bounded budget, then UNVERIFIED.
                dplan = _director_plan(job)
                dstate = _director_state(job) or {}
                checked = {c.get("step") for c in (dstate.get("checks") or [])
                           if isinstance(c, dict)}
                missing = [i for i in range(1, len(dplan["steps"]) + 1)
                           if i not in checked]
                dgaps = []
                if missing:
                    dgaps.append("plan step(s) " + ", ".join(str(i) for i in missing)
                                 + " have no director_check")
                reviews = dstate.get("reviews") or []
                latest = reviews[-1] if reviews else None
                if not latest or latest.get("verdict") != "deliver" \
                        or not d_review_fresh:
                    dgaps.append("no fresh director_review with verdict "
                                 "'deliver' — verify the deliverable "
                                 "itself, compare it with the vision and "
                                 "every step check, then director_review")
                if dgaps:
                    director_gate_failures += 1
                    gap_text = "; ".join(dgaps)
                    emit({"n": steps, "tool": "verify", "arg": "",
                          "ok": False, "phase": "director",
                          "result": ("done claim rejected — director "
                                     "gate: " + gap_text)[:RESULT_CAP],
                          "at": int(time.time() * 1000)})
                    if director_gate_failures >= DIRECTOR_GATE_FAILURES:
                        reason = (f"UNVERIFIED: done was claimed "
                                  f"{director_gate_failures} times "
                                  f"without the director layer's "
                                  f"checks/review — {gap_text}")
                        emit({"n": steps, "tool": "unverified", "arg": "",
                              "ok": False,
                              "result": reason[:RESULT_CAP],
                              "at": int(time.time() * 1000)})
                        return "unverified", reason[:1800]
                    history.append(
                        {"action": "verify",
                         "result": ("FAILED: done rejected — director "
                                    "gate: " + gap_text + ". Complete "
                                    "the missing checks/review, then "
                                    "declare done again.")})
                    continue
            if True:
                # E6 done-evidence gate: the claim is verified
                # v127: gaps are computed even with no declared
                # evidence, so the verify-after-edit gate still
                # rejects an unverified mutation claim.
                # against the recorded steps BEFORE it is accepted.
                # A failing claim is fed back as a FAILED
                # verification step naming the exact gap; after
                # MAX_DONE_VERIFY_FAILURES failed verifications the
                # run ends UNVERIFIED — never done, never silent.
                gaps = _evidence_gaps(evidence_reqs or [], ok_steps,
                                      ok_events, job)
                if gaps:
                    verify_failures += 1
                    gap_text = "; ".join(gaps)
                    emit({"n": steps, "tool": "verify", "arg": "",
                          "ok": False, "phase": "verify",
                          "result": ("done claim rejected — missing "
                                     "evidence: " + gap_text)[:RESULT_CAP],
                          "at": int(time.time() * 1000)})
                    if verify_failures >= MAX_DONE_VERIFY_FAILURES:
                        reason = (f"UNVERIFIED: done was claimed "
                                  f"{verify_failures} times without the "
                                  f"declared evidence — {gap_text}")
                        emit({"n": steps, "tool": "unverified", "arg": "",
                              "ok": False,
                              "result": reason[:RESULT_CAP],
                              "at": int(time.time() * 1000)})
                        return "unverified", reason[:1800]
                    history.append(
                        {"action": "verify",
                         "result": ("FAILED: done rejected — missing "
                                    "evidence: " + gap_text + ". Produce "
                                    "the missing evidence with tool calls, "
                                    "then declare done again.")})
                    continue
            emit({"n": steps, "tool": "done", "arg": "", "ok": True,
                  "result": answer[:RESULT_CAP], "at": int(time.time() * 1000)})
            return "done", answer[:1800]
        if kind == "fail":
            reason = str(action.get("reason") or "Task complete avvaledu.")[:600]
            # False-availability fail rejection (supervised run
            # 12): the brain read re-classify refusals as
            # "tool_select failed" and gave up while the
            # selected tools were available. A fail claim that
            # contradicts the record is rejected with the
            # record's truth, bounded like the done gates.
            low = reason.lower()
            claims_unavailable = any(p in low for p in (
                "not available", "no suitable tools",
                "tools are not", "previously failed",
                "no tools", "resume safety", "refused",
                "not executed"))
            if director and selected_tools and claims_unavailable \
                    and _next_step() and fail_rejections < 2:
                fail_rejections += 1
                i, s = _next_step()
                gap = ("fail claim rejected — tool_select "
                       "SUCCEEDED and these tools ARE "
                       "available: "
                       + ", ".join(t["name"]
                                   for t in selected_tools)
                       + f". Next unfinished plan step: {i} "
                       f"({s.get('title', '')}). Execute "
                       "its tool now.")
                emit({"n": steps, "tool": "verify", "arg": "",
                      "ok": False, "phase": "director",
                      "result": gap[:RESULT_CAP],
                      "at": int(time.time() * 1000)})
                history.append({"action": "verify",
                                "result": "FAILED: " + gap})
                continue
            emit({"n": steps, "tool": "fail", "arg": "", "ok": False,
                  "result": reason, "at": int(time.time() * 1000)})
            return "failed", reason
        if kind != "tool":
            history.append({"action": kind or "?",
                            "result": f"FAILED: unknown action {kind!r} — reply with a tool call, done, or fail"})
            continue
        name = str(action.get("tool") or "")
        args = action.get("args") if isinstance(action.get("args"), dict) else {}
        tool = by_name.get(name)
        # DIRECTOR plan gate: until a plan record exists, nothing
        # executes except the plan call itself and the read-only
        # record tools (job_state / get_history — the brain may
        # look at its own record before planning). A refused call
        # is a FAILED step with the reason, exactly like the E2/E3
        # refusals — the handler never runs.
        gate_refusal = None
        if director and not _director_plan(job) \
                and name not in ("director_plan", "job_state",
                                 "get_history"):
            gate_refusal = (
                "REFUSED (director plan gate): no plan record exists "
                "for this job yet — nothing executes before the plan. "
                "Call director_plan NOW with {vision, steps: "
                "[{title, acceptance}], risks}: the vision names the "
                "finished deliverable and what 'good' looks like for "
                "THIS task; every step carries a concrete acceptance "
                "check you will verify afterwards with director_check.")
        # Classify-first gate (app loop run 6): after the plan,
        # the brain circled bookkeeping tools and never classified
        # or executed. The procedure is plan -> tool_select ->
        # execute. Enforce it once circling is evident (several
        # steps with neither a classification nor a successful
        # mutation): until tool_select succeeds, only
        # classification and record reads run. A brain that
        # executes promptly is never gated.
        _circling = (
            len(history) >= 6
            and not any(
                str(h.get("result") or "").startswith("ok:")
                and str(h.get("action") or "") in
                ("file_write", "file_append", "edit_file",
                 "filter_csv", "publish_app")
                for h in history))
        if gate_refusal is None and director \
                and _director_plan(job) \
                and _circling \
                and not selected_tools \
                and not any(
                    str(h.get("action") or "") == "tool_select"
                    and str(h.get("result") or "").startswith("ok:")
                    for h in history) \
                and any(t["name"] == "tool_select" for t in tools) \
                and name not in ("tool_select", "job_state",
                                 "get_history", "director_check",
                                 "set_plan"):
            gate_refusal = (
                "REFUSED (classify-first gate): the plan exists "
                "but tool_select has not run yet. Call tool_select "
                "NOW with the task text; it returns the minimal "
                "tool set for this job, then execute plan step 1.")
        # TRAINING GUARDS (2026-11-30 supervised runs): re-planning
        # and re-classifying instead of executing burned whole
        # step budgets (runs 2-4). Mechanics, not brain memory:
        # a second director_plan is refused while a plan exists,
        # and a second tool_select is refused after one succeeded.
        if director and _director_plan(job) \
                and name == "director_plan":
            nxt = _next_step()
            gate_refusal = (
                "REFUSED (re-plan guard): a plan already exists "
                "for this job. Execute the next unfinished plan "
                "step's tool now; re-planning wastes the step "
                "budget."
                + (f" Next step: {nxt[0]} "
                   f"({nxt[1].get('title', '')})."
                   if nxt else ""))
        elif name == "tool_select" and any(
                str(h.get("action") or "") == "tool_select"
                and str(h.get("result") or "").startswith("ok:")
                for h in history):
            nxt = _next_step()
            gate_refusal = (
                "REFUSED (re-classify guard): tool_select "
                "already SUCCEEDED and returned the minimal "
                "tool set"
                + (": " + ", ".join(t["name"]
                                    for t in selected_tools)
                   if selected_tools else "")
                + ". Execute the tool for the next unfinished "
                "plan step now"
                + (f": step {nxt[0]} "
                   f"({nxt[1].get('title', '')})."
                   if nxt else "."))
        # Reword guard (supervised run 28): after a named-
        # sentence voice failure, divi_voice unchanged is
        # refused until the script is edited.
        if gate_refusal is None and name == "divi_voice" \
                and _voice_reword_hint(history):
            gate_refusal = (
                "REFUSED (reword guard): "
                + _voice_reword_hint(history))
        # App-fix guard (app loop run 2): after an
        # html_app_check failure, re-checking before any file
        # mutation is refused — the fix comes first.
        if gate_refusal is None and name == "html_app_check" \
                and _app_fix_hint(history):
            gate_refusal = (
                "REFUSED (app-fix guard): html_app_check "
                "already FAILED and no file has been edited "
                "since. search_text the broken code, edit_file "
                "the correction, then call html_app_check "
                "again.")
        # App-check-due guard (app loop run 9): an .html app
        # exists, html_app_check has not passed since the last
        # edit, and the brain keeps reading bookkeeping instead
        # of checking/fixing. Refuse read/bookkeeping calls;
        # html_app_check, search_text, and mutations stay open.
        if gate_refusal is None and _app_check_due(history) \
                and name in ("file_read", "job_state",
                             "file_list", "list_files",
                             "tool_select", "director_plan"):
            gate_refusal = (
                "REFUSED (app-check guard): the app file "
                "exists and html_app_check has not passed "
                "since the last edit. Call html_app_check "
                "NOW, or file_append/edit_file/file_write "
                "to fix the app. Reads and bookkeeping "
                "wait until the check passes.")
        # Repeat guard (supervised runs 15-17): identical
        # read-only calls with no intervening change burn the
        # step budget (file_list/script_check loops). Refuse
        # the repeat and name the next plan step.
        if gate_refusal is None and tool is not None \
                and not tool.get("mutating") \
                and not tool.get("needs_allow") \
                and not (name == "file_read"
                         and _voice_reword_hint(history)):
            # M43: while a voice reword is pending, file_read
            # stays available — the brain needs the exact
            # script text to form the edit.
            key = (name, _arg_summary(action))
            if key in seen_readonly:
                nxt = _next_step()
                gate_refusal = (
                    f"REFUSED (repeat guard): {name} with "
                    f"the same args already succeeded at step "
                    f"{seen_readonly[key]} and nothing has "
                    "changed since. Execute the next plan "
                    "step's tool now"
                    + (f": step {nxt[0]} "
                       f"({nxt[1].get('title', '')})."
                       if nxt else "."))
        if gate_refusal is None and director and prior_unread \
                and not record_read and name == "director_plan":
            gate_refusal = (
                "REFUSED (context-first gate): this job record "
                "already holds steps you have not read. Call "
                "job_state or get_history FIRST — read the full "
                "record (prior steps, corrections, settled "
                "choices), then plan. Planning blind on a "
                "resumed job re-asks settled work.")
        truncated_refusal = False
        if gate_refusal is None and truncated_view \
                and not record_read and tool is not None \
                and (tool.get("mutating")
                     or tool.get("needs_allow")):
            truncated_refusal = True
            gate_refusal = (
                "REFUSED (record-read gate): this is a long "
                "resumed job and your history view shows only "
                "recent steps — settled choices and corrections "
                "from earlier steps are not in your view. Call "
                "get_history (or job_state) FIRST and read the "
                "full record, then act on what it actually "
                "settled. This mutating call was NOT executed.")
        if gate_refusal is None and tool is not None \
                and failed_sigs.get((name, _arg_summary(action)), 0) >= 2:
            # One identical retry is allowed (transient failures
            # recover — the E1 contract); from the second repeat
            # on, the identical call is the same mistake.
            gate_refusal = (
                f"REFUSED (mistake-loop guard): {name} with the "
                "same args already FAILED twice and nothing has "
                "succeeded since. Repeating the identical "
                "failing call is the same mistake — read the "
                "failure, fix the cause, change the call "
                "(different args or a different tool), then "
                "retest.")
        executed = False
        if tool is None:
            ok, result = False, f"unknown tool {name!r} — available tools: {', '.join(sorted(by_name)) or '(none)'}"
        elif gate_refusal is not None:
            # Only plan-gate refusals count toward the no-plan
            # budget; training-guard refusals (re-plan /
            # re-classify) must not end a planned job with a
            # false "no plan was produced" (run 15). Record-read
            # refusals likewise never burn the plan budget — the
            # brain is being sent to read, not refusing to plan.
            if not _director_plan(job) and not truncated_refusal:
                plan_refusals += 1
            ok, result = False, gate_refusal
        elif pending_verify and (tool.get("mutating") or tool.get("needs_allow")):
            # E3 verify-first guard: a previous runner started the
            # pending_verify step and died before recording its
            # result, so that step's effect is UNKNOWN. Blindly
            # running another mutating call now could double-apply
            # it. The call is REFUSED as a FAILED step (the handler
            # never runs) until the brain verifies with a read-only
            # tool — mechanics, enforced here, not left to the brain.
            ok, result = False, (f"REFUSED (resume safety): step {pending_verify!r} was started by a "
                                 "previous runner but its result was never recorded — its effect is "
                                 "UNKNOWN. Verify it with a read-only tool first, then decide whether "
                                 "it must be redone. This mutating call was NOT executed.")
        elif tool.get("needs_allow") and not _allowed(allow, name, args):
            # E2 Allow gate: a mutating / external action without the
            # user's Allow is REFUSED — recorded as a FAILED step and
            # fed back to the brain like any other failure, so the
            # brain can ask the user or pick a read-only approach.
            # The handler is never executed silently.
            ok, result = False, (f"REFUSED: {name} is a mutating/external action and needs the user's Allow, "
                                 "which was not given — the tool was NOT executed. "
                                 "Ask the user for Allow, or use a read-only approach.")
        else:
            executed = True
            if record_started:
                # E3 checkpoint: mark the step started BEFORE the
                # handler runs. If this process dies inside the
                # handler, the record holds started-without-result —
                # exactly the UNKNOWN state resume_loop reads.
                emit({"n": steps, "tool": name, "arg": _arg_summary(action),
                      "ok": False, "result": "", "phase": "started",
                      "at": int(time.time() * 1000)})
            if callable(tool.get("cancel")):
                # E5: the tool declares cooperative cancellation —
                # it runs under stop polling, and a stop landing
                # mid-run signals its cancel hook and halts the
                # loop here: the interrupted step is recorded, the
                # halt is recorded, and NO further brain or tool
                # call happens after this point.
                outcome, ok, result = _call_handler_cancellable(
                    tool, args, stop)
                if outcome == "stopped":
                    emit({"n": steps, "tool": name,
                          "arg": _arg_summary(action), "ok": False,
                          "result": ("STOPPED mid-step: a stop was "
                                     "requested while this tool was "
                                     "running; its cancellation was "
                                     "signalled and the loop halted. "
                                     "The step's effect may be partial."),
                          "at": int(time.time() * 1000)})
                    emit({"n": steps, "tool": "stopped", "arg": "",
                          "ok": True,
                          "result": "stop requested — loop halted during tool execution",
                          "at": int(time.time() * 1000)})
                    return "stopped", ""
            else:
                ok, result = _call_handler(tool, args)
            if (pending_verify and ok and not tool.get("mutating")
                    and not tool.get("needs_allow")):
                # A read-only verification step completed — the brain
                # has now looked at the real state, so the guard
                # lifts and mutating calls are judged normally again.
                pending_verify = None
        if ok and name == "tool_select":
            # Parse the FULL result before truncation: the
            # recorded result is capped at RESULT_CAP, and a
            # long tool list truncated there silently dropped
            # divi_voice/hark_produce_file from the offered
            # set (supervised run 16).
            picked = _selected_from_result(result, tools)
            if picked:
                selected_tools = picked
        result = result[:RESULT_CAP]
        if ok:
            failed_sigs.clear()
            if name in ("job_state", "get_history"):
                record_read = True
        elif executed or tool is None:
            _sig = (name, _arg_summary(action))
            failed_sigs[_sig] = failed_sigs.get(_sig, 0) + 1
        if ok and tool is not None:
            if tool.get("mutating") or tool.get("needs_allow"):
                seen_readonly.clear()
            else:
                seen_readonly[(name,
                               _arg_summary(action))] = steps
        if ok:
            # E6: a recorded OK result is evidence — the done gate
            # verifies later done claims against exactly this list
            # (plus the seed history's OK entries).
            ok_steps.append((name, result))
            # E7: the same step as an event, with the args it ran
            # with and whether its tool mutates — verify-style
            # requirements match on args, and order themselves
            # against the artifact's last write by step number.
            ok_events.append({"tool": name, "args": dict(args),
                              "mutating": bool(tool.get("mutating")),
                              "seq": steps})
        emit({"n": steps, "tool": name, "arg": _arg_summary(action),
              "ok": ok, "result": result, "at": int(time.time() * 1000)})
        # The result — success OR failure — becomes history, so the
        # brain sees exactly what happened and replans. This feedback
        # is the whole point of the loop (browse discipline).
        history.append({"action": name, "arg": _arg_summary(action),
                        "result": ("ok: " if ok else "FAILED: ") + result})
        if director and gate_refusal is not None \
                and plan_refusals >= DIRECTOR_PLAN_REFUSALS:
            # The plan gate's honest end: the brain would not plan,
            # so the job does not execute — failed, never improvised.
            reason = (f"Director layer: no plan was produced after "
                      f"{plan_refusals} refused actions — a job "
                      f"without a vision+plan record does not execute.")
            emit({"n": steps, "tool": "fail", "arg": "", "ok": False,
                  "result": reason[:RESULT_CAP],
                  "at": int(time.time() * 1000)})
            return "failed", reason[:1800]
        if director and name == "director_review" and ok:
            # DIRECTOR review outcomes, acted on by the loop (the
            # handler only records): fail ends the job as failed
            # with the review's own summary; rework spends the one
            # rework loop (a second rework verdict fails honestly);
            # deliver arms the review gate until any further work
            # makes it stale.
            dstate = _director_state(job) or {}
            reviews = dstate.get("reviews") or []
            latest = reviews[-1] if reviews else None
            if latest:
                rv = str(latest.get("verdict") or "")
                if rv == "fail":
                    reason = ("Director review failed this job: "
                              + str(latest.get("summary") or ""))[:600]
                    emit({"n": steps, "tool": "fail", "arg": "",
                          "ok": False, "result": reason[:RESULT_CAP],
                          "at": int(time.time() * 1000)})
                    return "failed", reason[:1800]
                if rv == "rework":
                    if d_rework_loops >= DIRECTOR_REWORK_LOOPS:
                        reason = ("Director review: rework budget "
                                  "exhausted — the deliverable still "
                                  "does not match the vision: "
                                  + str(latest.get("summary") or ""))[:600]
                        emit({"n": steps, "tool": "fail", "arg": "",
                              "ok": False,
                              "result": reason[:RESULT_CAP],
                              "at": int(time.time() * 1000)})
                        return "failed", reason[:1800]
                    d_rework_loops += 1
                    d_review_fresh = False
                elif rv == "deliver":
                    d_review_fresh = True
        if director and d_review_fresh \
                and name not in ("job_state", "get_history",
                                 "director_review", "file_read") \
                and not name.startswith("verify_"):
            # Work (or a fresh check) after a deliver-review: the
            # deliverable it judged has changed — the review is
            # stale and the done gate will demand a fresh one.
            d_review_fresh = False
        if evidence_reqs and not director and not _evidence_gaps(
                evidence_reqs, ok_steps, ok_events, job):
            # E8 evidence auto-close: every declared requirement is
            # now satisfied by the recorded steps, so the run IS
            # done — mechanically, whether or not the brain notices
            # (parity v2: its verify passed and it still wandered
            # to the step limit). End it here: terminal entry +
            # DONE, the answer a summary of the final step. No
            # further brain call is made.
            summary = (f"evidence complete — auto-closed after "
                       f"step {steps} ({name}: {result})")
            emit({"n": steps, "tool": "done", "arg": "", "ok": True,
                  "result": summary[:RESULT_CAP],
                  "at": int(time.time() * 1000)})
            return "done", summary[:1800]
    return "failed", f"Step limit ayipoyindhi ({max_steps} steps) — task inka complete avvaledu."


# ---------------------------------------------------------------- E3 resume
# The record is the job's memory; a runner is disposable. These
# helpers rebuild a loop from a recorded steps[] and continue it.
# Nothing here dispatches runners or touches production flows — the
# trigger helper only DECIDES resumability and starts the loop in
# resume mode; wiring it into dispatch/cron is a later phase.

TERMINAL_STATES = ("done", "failed", "stopped", "unverified")
TERMINAL_STEP_TOOLS = ("done", "fail", "stopped", "unverified")

UNKNOWN_RESULT = ("UNKNOWN: this step was started by a previous runner but its "
                  "result was never recorded — the runner died mid-step. Do NOT "
                  "assume it succeeded or failed. If the tool is mutating, verify "
                  "its effect with a read-only tool before deciding whether to "
                  "redo it; the loop enforces verify-first for mutating calls.")


def parse_recorded_steps(steps):
    """Split a recorded steps[] into what resume needs.

    Returns {"history", "completed", "inflight", "last_n", "terminal"}:
    - completed: entries with a recorded result — successes AND
      failures (a failed step was completed too: the brain saw its
      failure and replanned; resume preserves that exactly).
    - inflight: entries with a "started" marker and NO completion —
      the runner died mid-step; the step's effect is UNKNOWN.
    - history: brain history rebuilt in recorded order — completed
      steps as ("ok: " / "FAILED: ") results, inflight steps as the
      UNKNOWN_RESULT entry, started markers that DID complete folded
      into their completion (never shown twice).
    - last_n: highest step number recorded (resume continues from
      last_n + 1; a completed step number is never reused).
    - terminal: "done" | "fail" | "stopped" when the record itself
      carries a terminal step entry, else None.
    Entries without a phase (the E1/E2 shape) are completions."""
    completed = {}
    started = {}
    order = []
    last_n = 0
    terminal = None
    for e in (steps if isinstance(steps, list) else []):
        if not isinstance(e, dict):
            continue
        if e.get("phase") == "chain":
            # E4 chain-state marker: engine bookkeeping mirrored
            # into steps[] — never a step, never history, never
            # terminal, never counted in last_n.
            continue
        tool = str(e.get("tool") or "")
        try:
            n = int(e.get("n") or 0)
        except Exception:
            n = 0
        last_n = max(last_n, n)
        if tool in TERMINAL_STEP_TOOLS:
            terminal = tool
            continue
        if e.get("phase") == "started":
            if n not in started:
                order.append(("started", n))
            started[n] = e
        else:
            if n not in completed:
                order.append(("done", n))
            completed[n] = e
    history = []
    inflight = []
    for kind, n in order:
        if kind == "done":
            e = completed[n]
            history.append({"action": str(e.get("tool") or ""),
                            "arg": str(e.get("arg") or ""),
                            "result": ("ok: " if e.get("ok") else "FAILED: ")
                            + str(e.get("result") or "")})
        elif n not in completed:
            e = started[n]
            inflight.append(e)
            history.append({"action": str(e.get("tool") or ""),
                            "arg": str(e.get("arg") or ""),
                            "result": UNKNOWN_RESULT})
    return {"history": history,
            "completed": [completed[n] for kind, n in order if kind == "done"],
            "inflight": inflight,
            "last_n": last_n,
            "terminal": terminal}


def build_resume_history(steps):
    """The brain history a resumed loop starts from (see
    parse_recorded_steps for the exact reconstruction rules)."""
    return parse_recorded_steps(steps)["history"]


def job_terminal(job):
    """Terminal marker for a job record: its state, or the terminal
    step entry its loop recorded, or None when the job can still run.
    Terminal is final — the agentsteps endpoint already refuses to
    rewrite a terminal record, and resume honours the same rule."""
    if not isinstance(job, dict):
        return None
    state = str(job.get("state") or "")
    if state in TERMINAL_STATES:
        return state
    return parse_recorded_steps(job.get("steps"))["terminal"]


def is_resumable(job):
    """Resumability test for the trigger helper: a record exists, is
    NOT terminal, and holds at least one recorded step to resume
    from. (A non-terminal record with zero steps is a fresh run, not
    a resume — resume_loop still handles it, as a fresh run.)"""
    if not isinstance(job, dict) or job_terminal(job):
        return False
    steps = job.get("steps")
    return isinstance(steps, list) and len(steps) > 0


def resume_loop(job, tools=None, brain=None, record=None, stop=None, **kw):
    """Resume the agent loop for a job record (E3 entry point).

    The brain's history is rebuilt from the record's steps[] —
    completed steps are NEVER re-executed by the loop itself (they
    exist only as history; the loop runs nothing until the brain
    decides the next step), step numbering continues from the
    record, and an unfinished mutating step arms the loop's
    verify-first guard. A terminal job is NOT resumed. A record with
    zero steps behaves exactly like a fresh run.

    Returns (status, output) — run_loop's statuses, plus "terminal"
    when the job was already finished and nothing was run."""
    if not isinstance(job, dict):
        return "failed", "Resume asked for a job with no record."
    term = job_terminal(job)
    if term:
        return "terminal", f"Job already {term} — terminal jobs are not resumed."
    goal = str(job.get("task") or job.get("goal") or "").strip()
    if not goal:
        return "failed", "Agent job carries no task text."
    tools = tools if tools is not None else default_tools()
    parsed = parse_recorded_steps(job.get("steps"))
    by_name = {t["name"]: t for t in tools}
    verify_for = None
    for e in parsed["inflight"]:
        t = by_name.get(str(e.get("tool") or ""))
        if t and (t.get("mutating") or t.get("needs_allow")):
            verify_for = str(e.get("tool") or "")
            break
    kw.setdefault("record_started", True)
    return run_loop(goal, tools, brain=brain, record=record, stop=stop,
                    seed_history=parsed["history"],
                    step_offset=parsed["last_n"],
                    verify_first_for=verify_for, job=job, **kw)


def resume_trigger(job, tools=None, **kw):
    """Runner-side resume trigger: when the job is resumable (record
    exists, not terminal, has steps) start the loop in resume mode
    and return its (status, output); otherwise return None — the
    caller decides what a non-resumable job means (fresh dispatch,
    terminal report, ...). Production caller: agent_runner.py tries
    this first for every agent job it claims."""
    if not is_resumable(job):
        return None
    return resume_loop(job, tools, **kw)


def resume_current_job(tools=None, **kw):
    """Resume THIS runner's job: read the record through the runner
    channel (fetch_job_state — the same read job_state uses) and
    resume from it. An unreachable record fails honestly."""
    job = fetch_job_state()
    if job is None:
        return "failed", "Job record unreachable via the runner channel — cannot resume."
    return resume_loop(job, tools, **kw)


def run_agent_job(job, tools=None, **kw):
    """Thin convenience wrapper for a job record: the goal is the
    job's task text. Production caller: agent_runner.py (agent jobs
    created by POST /api/agent). E3: fresh runs through this wrapper
    checkpoint started markers by default, so a job started here is
    resumable if its runner dies."""
    goal = str(job.get("task") or job.get("goal") or "").strip()
    if not goal:
        return "failed", "Agent job carries no task text."
    kw.setdefault("record_started", True)
    return run_loop(goal, tools if tools is not None else default_tools(),
                    job=job, **kw)


# ---------------------------------------------------------------- E5 status
# Status-from-real-state: these builders read ONLY the job record —
# no brain call, no model, no invented percentages. What the record
# does not hold, the status does not claim.

def build_job_status(job):
    """Structured status for a job record, built from the record
    alone: job state, the current goal (the chain's current goal,
    or the job's task), step counts from steps[] (completed / ok /
    failed / in-flight), the last recorded step, the chain position
    when the job carries a chain, and the record's first/last
    activity timestamps. A record with nothing in it — or no record
    at all — returns {"has_data": False} and nothing else is
    claimed."""
    if not isinstance(job, dict):
        return {"has_data": False}
    steps = job.get("steps") if isinstance(job.get("steps"), list) else []
    parsed = parse_recorded_steps(steps)
    chain = _chain_state_from(job)
    state = str(job.get("state") or "")
    task = str(job.get("task") or job.get("goal") or "")
    if not (state or task or steps or chain):
        return {"has_data": False}
    completed = parsed["completed"]
    ok_n = sum(1 for e in completed if e.get("ok"))
    last = completed[-1] if completed else None
    ats = []
    for e in steps:
        if isinstance(e, dict):
            try:
                at = int(e.get("at") or 0)
            except Exception:
                at = 0
            if at:
                ats.append(at)
    chain_out = None
    goal = task or None
    if chain:
        goals = chain["goals"]
        chain_out = {"status": chain["status"],
                     "index": chain["index"],
                     "total": len(goals),
                     "completed": len(chain["handoffs"]),
                     "halt_reason": chain["haltReason"]}
        if chain["status"] != "done" and chain["index"] < len(goals):
            goal = goals[chain["index"]]["goal"] or goal
    return {
        "has_data": True,
        "state": state or None,
        "terminal": job_terminal(job),
        "goal": goal,
        "steps": {"recorded": len(completed) + len(parsed["inflight"]),
                  "completed": len(completed),
                  "ok": ok_n,
                  "failed": len(completed) - ok_n,
                  "inflight": len(parsed["inflight"])},
        "last_step": ({"n": _step_n(last),
                       "tool": str(last.get("tool") or ""),
                       "ok": bool(last.get("ok")),
                       "result": str(last.get("result") or ""),
                       "at": last.get("at")} if last else None),
        "chain": chain_out,
        "first_at": min(ats) if ats else None,
        "last_at": max(ats) if ats else None,
    }


def format_job_status(job):
    """The status as plain text lines, from build_job_status —
    counts and positions only, never a percentage. An empty record
    gets one plain sentence saying there is no data."""
    st = build_job_status(job)
    if not st["has_data"]:
        return "No job data recorded yet — there is nothing to report."
    lines = ["Job status (from the job record):"]
    lines.append(f"- state: {st['state'] or 'not recorded'}"
                 + (f" (terminal: {st['terminal']})" if st["terminal"] else ""))
    if st["goal"]:
        lines.append(f"- current goal: {st['goal']}")
    s = st["steps"]
    lines.append(f"- steps: {s['recorded']} recorded — {s['completed']} "
                 f"completed ({s['ok']} ok, {s['failed']} failed), "
                 f"{s['inflight']} in flight")
    if st["last_step"]:
        ls = st["last_step"]
        lines.append(f"- last step: #{ls['n']} {ls['tool']} — "
                     f"{'ok' if ls['ok'] else 'FAILED'} — {ls['result']}")
    else:
        lines.append("- last step: none recorded")
    if st["chain"]:
        c = st["chain"]
        lines.append(f"- chain: goal {c['index'] + 1} of {c['total']} "
                     f"({c['completed']} completed), status {c['status']}")
        if c["halt_reason"]:
            lines.append(f"- chain halt reason: {c['halt_reason']}")
        remaining = c["total"] - c["index"] - 1
        if c["status"] == "running" and remaining > 0:
            lines.append(f"- remaining: {remaining} goal(s) after the current one")
    return "\n".join(lines)


# ------------------------------------------------------------------ E4 chain
# Chain continuation for agent jobs (see the module docstring). The
# descriptor lives on the job record as job["chain"]:
#   {"goals": [{"goal": str,
#               "tools": [tool names]   (optional subset),
#               "allow": Allow          (optional, E2 semantics)}, ...],
#    "index": int,                      # next goal to run
#    "status": "pending" | "running" | "done" | "halted",
#    "haltReason": str,
#    "goalStartN": int,                 # step number the current goal
#                                       # started after (its recorded
#                                       # steps are the ones above it)
#    "handoffs": [str],                 # one summary per finished goal
#    "lastAnswer": str}
# The live state is mirrored into steps[] as {"phase": "chain"}
# markers through the same recorder the steps use, so the record
# alone reconstructs the chain after a runner dies.

MAX_CHAIN_GOALS = 10      # hard cap on goals a chain will run
HANDOFF_CAP = 1500        # chars per goal handoff summary
HANDOFF_STEP_CAP = 220    # chars per step line inside a handoff


def _step_n(e):
    try:
        return int(e.get("n") or 0)
    except Exception:
        return 0


def _goal_spec(g):
    """Normalize one chain goal entry: a bare string is a goal with
    the job's full tool set; a dict may narrow the tools to a subset
    and/or carry its own Allow (E2 semantics: True, a callable
    allow(name, args) -> bool, or a container of tool names). E6: a
    dict may also carry its own "evidence" requirements (the done
    gate's declared checks for this goal) and "instructions" text
    (the job instruction layer for this goal's run)."""
    if isinstance(g, str):
        return {"goal": g}
    if isinstance(g, dict):
        out = {"goal": str(g.get("goal") or "")}
        if isinstance(g.get("tools"), (list, tuple)) and g["tools"]:
            out["tools"] = [str(t) for t in g["tools"]]
        if "allow" in g:
            out["allow"] = g["allow"]
        if isinstance(g.get("evidence"), (list, tuple)) and g["evidence"]:
            out["evidence"] = list(g["evidence"])
        if str(g.get("instructions") or ""):
            out["instructions"] = str(g["instructions"])
        return out
    return {"goal": ""}


def make_chain(goals):
    """Build a chain descriptor for a job record (shape above).
    Goals beyond MAX_CHAIN_GOALS stay in the descriptor — the cap
    is enforced by run_chain, which halts the chain with the reason
    recorded rather than running on past it."""
    return {"goals": [_goal_spec(g) for g in (goals or [])],
            "index": 0, "status": "pending", "haltReason": "",
            "goalStartN": 0, "handoffs": [], "lastAnswer": ""}


def _chain_state_from(job):
    """Reconstruct the live chain state for a job record: the latest
    chain marker in steps[] wins (it is the newest progress); fall
    back to the descriptor the job was created with. Returns a
    normalized state dict, or None when the job carries no chain."""
    state = None
    if isinstance(job, dict) and isinstance(job.get("chain"), dict):
        state = dict(job["chain"])
    if isinstance(job, dict):
        for e in (job.get("steps") or []):
            if isinstance(e, dict) and e.get("phase") == "chain":
                try:
                    m = json.loads(str(e.get("result") or ""))
                except Exception:
                    continue
                if isinstance(m, dict) and isinstance(m.get("goals"), list):
                    state = m
    if state is None or not isinstance(state.get("goals"), list):
        return None
    out = make_chain(state["goals"])
    for k in ("index", "status", "haltReason", "goalStartN",
              "handoffs", "lastAnswer"):
        if k in state:
            out[k] = state[k]
    out["index"] = _step_n({"n": out.get("index")})
    out["goalStartN"] = _step_n({"n": out.get("goalStartN")})
    out["handoffs"] = [str(h) for h in (out.get("handoffs") or [])]
    out["status"] = str(out.get("status") or "pending")
    out["haltReason"] = str(out.get("haltReason") or "")
    out["lastAnswer"] = str(out.get("lastAnswer") or "")
    return out


def chain_state(job):
    """Public read: the job's live chain state (descriptor + progress
    + halt reason), reconstructed from the record alone."""
    return _chain_state_from(job)


def _chain_emit(record, state):
    """Mirror the chain state into the record as a chain marker
    entry, through the same recorder the steps use (the Worker
    appends it to steps[] via agentsteps in production)."""
    entry = {"n": 0, "tool": "chain", "phase": "chain",
             "ok": state.get("status") != "halted",
             "result": json.dumps(state, ensure_ascii=False, default=str),
             "at": int(time.time() * 1000)}
    try:
        record(entry)
    except Exception as e:
        print("agent_loop: chain record failed:", e, flush=True)


def build_handoff(goal_text, entries, answer):
    """The compact handoff one finished goal passes to the next: the
    goal, one line per completed step (tool + ok/FAILED + recorded
    result, capped), and the goal's final answer — built ONLY from
    the recorded steps, never the raw brain transcript."""
    lines = [f"Completed goal: {goal_text}"]
    for e in parse_recorded_steps(entries)["completed"]:
        lines.append(f"- {e.get('tool') or '?'}: "
                     f"{'ok' if e.get('ok') else 'FAILED'} — "
                     f"{str(e.get('result') or '')[:HANDOFF_STEP_CAP]}")
    lines.append(f"Final answer: {answer}")
    return "\n".join(lines)[:HANDOFF_CAP]


def run_chain(job, tools=None, brain=None, record=None, stop=None,
              max_goals=MAX_CHAIN_GOALS, **kw):
    """Run (or resume) the job's chain of goals, in order.

    Each goal runs through run_loop with that goal's tool subset and
    Allow. When a goal finishes DONE the engine builds its handoff
    and starts the next goal itself, seeding the brain with every
    previous handoff plus the current goal's own recorded history.
    A FAILED or STOPPED goal halts the chain: the chain state is
    marked halted with the reason, later goals never start, and a
    later run_chain on the same record reports "terminal" instead
    of retrying. Running past max_goals goals halts the chain the
    same way. A runner dying mid-goal (exception, kill) leaves the
    chain marker + step record behind; calling run_chain again on
    the record resumes the CURRENT goal under E3's rules — completed
    steps are history, never re-executed; an unfinished mutating
    step arms verify-first — with the chain position preserved.

    Extra **kw (max_steps, deadline_s, observation, allow) pass to
    run_loop; a goal's own "allow" overrides the chain-wide one.

    Returns (status, output): "done" with the last goal's answer,
    "failed" with the halt reason, "stopped", "unverified" (E6 —
    a goal's done claim failed its evidence gate), or "terminal"
    when the chain had already halted before this call."""
    if not isinstance(job, dict):
        return "failed", "Chain asked for a job with no record."
    state = _chain_state_from(job)
    if state is None or not state["goals"]:
        return "failed", "Job carries no chain of goals."
    if state["status"] == "done":
        return "done", state.get("lastAnswer") or ""
    if state["status"] == "halted":
        return "terminal", ("Chain already halted: "
                            + (state.get("haltReason") or "reason not recorded"))
    tools = tools if tools is not None else default_tools()
    base_record = record or worker_record
    snap0 = [e for e in (job.get("steps") or []) if isinstance(e, dict)]
    recorded_now = []

    def _record(entry):
        recorded_now.append(entry)
        base_record(entry)

    def _entries():
        return snap0 + recorded_now

    def _goal_entries():
        return [e for e in _entries()
                if e.get("phase") != "chain"
                and _step_n(e) > state["goalStartN"]]

    def _last_n():
        return parse_recorded_steps(_entries())["last_n"]

    state["status"] = "running"
    _chain_emit(_record, state)
    while state["index"] < len(state["goals"]):
        idx = state["index"]
        if idx >= max_goals:
            state["status"] = "halted"
            state["haltReason"] = (f"chain goal cap reached ({max_goals} goals) — "
                                   f"goal {idx + 1} and later goals were not run")
            _chain_emit(_record, state)
            return "failed", state["haltReason"]
        gspec = state["goals"][idx]
        goal_text = gspec["goal"]
        if not goal_text:
            state["status"] = "halted"
            state["haltReason"] = f"goal {idx + 1} carries no goal text"
            _chain_emit(_record, state)
            return "failed", state["haltReason"]
        gentries = _goal_entries()
        parsed = parse_recorded_steps(gentries)
        if parsed["terminal"]:
            # Crash window: the goal's loop recorded its terminal
            # step but the runner died before the chain marker
            # landed. Settle the goal from the record itself —
            # never re-run it.
            term_entry = {}
            for e in gentries:
                if str(e.get("tool") or "") in TERMINAL_STEP_TOOLS:
                    term_entry = e
            reason = str(term_entry.get("result") or "")
            state["goalStartN"] = _last_n()
            if parsed["terminal"] == "fail":
                state["status"] = "halted"
                state["haltReason"] = f"goal {idx + 1} failed: {reason}"
                _chain_emit(_record, state)
                return "failed", reason
            if parsed["terminal"] == "unverified":
                state["status"] = "halted"
                state["haltReason"] = f"goal {idx + 1} unverified: {reason}"
                _chain_emit(_record, state)
                return "unverified", reason
            if parsed["terminal"] == "stopped":
                state["status"] = "halted"
                state["haltReason"] = f"stopped during goal {idx + 1}"
                _chain_emit(_record, state)
                return "stopped", ""
            status, output = "done", reason
        else:
            by_name = {t["name"]: t for t in tools}
            verify_for = None
            for e in parsed["inflight"]:
                t = by_name.get(str(e.get("tool") or ""))
                if t and (t.get("mutating") or t.get("needs_allow")):
                    verify_for = str(e.get("tool") or "")
                    break
            if gspec.get("tools"):
                goal_tools = [t for t in tools if t["name"] in gspec["tools"]]
            else:
                goal_tools = tools
            seed = [{"action": "handoff", "arg": "", "result": h}
                    for h in state["handoffs"]] + parsed["history"]
            goal_kw = dict(kw)
            goal_kw["allow"] = (gspec["allow"] if "allow" in gspec
                                else goal_kw.get("allow"))
            # E6: this goal's run serves a per-goal view of the job
            # record — the goal's own instruction layer (when the
            # descriptor carries one) and its declared evidence
            # requirements ride into the loop with it.
            goal_job = dict(job)
            if gspec.get("instructions"):
                goal_job["instructions"] = gspec["instructions"]
            goal_kw["job"] = goal_job
            if "evidence" in gspec:
                goal_kw["evidence"] = gspec["evidence"]
            status, output = run_loop(goal_text, goal_tools, brain=brain,
                                      record=_record, stop=stop,
                                      seed_history=seed,
                                      step_offset=_last_n(),
                                      verify_first_for=verify_for,
                                      record_started=True, **goal_kw)
            # Re-capture BEFORE advancing goalStartN: the handoff is
            # built from this goal's entries, which the advance would
            # filter out.
            gentries = _goal_entries()
            state["goalStartN"] = _last_n()
        if status == "done":
            state["handoffs"].append(
                build_handoff(goal_text, gentries, output))
            state["lastAnswer"] = output
            state["index"] = idx + 1
            if state["index"] >= len(state["goals"]):
                state["status"] = "done"
                _chain_emit(_record, state)
                return "done", output
            _chain_emit(_record, state)
            continue
        if status == "stopped":
            state["status"] = "halted"
            state["haltReason"] = f"stopped during goal {idx + 1}"
            _chain_emit(_record, state)
            return "stopped", ""
        if status == "unverified":
            # E6: the goal's done claim never produced its declared
            # evidence — the chain halts with that reason recorded;
            # later goals never start on an unproven completion.
            state["status"] = "halted"
            state["haltReason"] = f"goal {idx + 1} unverified: {output}"
            _chain_emit(_record, state)
            return "unverified", output
        state["status"] = "halted"
        state["haltReason"] = f"goal {idx + 1} failed: {output}"
        _chain_emit(_record, state)
        return "failed", output
    # Index already past the end (a record whose final marker was
    # lost): the chain is complete by its own accounting.
    state["status"] = "done"
    _chain_emit(_record, state)
    return "done", state.get("lastAnswer") or ""
