#!/usr/bin/env python3
"""QUALITY_GATE automated check (Ajju 2026-12-22). Run before any claim.
Checks: syntax of core JS/py, core rig suite, host version/health once,
claim-label checklist. Exit 1 if any check fails."""
import subprocess, sys, os, urllib.request, json
ROOT = os.path.dirname(os.path.abspath(__file__))
fails = []
def run(label, cmd, timeout=180):
    try:
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
        ok = r.returncode == 0
        tail = (r.stdout + r.stderr).strip().splitlines()[-3:]
        print(f"{'PASS' if ok else 'FAIL'} {label}: " + " | ".join(tail))
        if not ok: fails.append(label)
        return ok
    except Exception as e:
        print(f"FAIL {label}: {e}"); fails.append(label); return False

# 1 syntax core files
for f in ["cfworker/divya.js", "app/app.js"]:
    if os.path.exists(os.path.join(ROOT, f)):
        run(f"syntax {f}", ["node", "--check", f])
for f in ["setup.py", "local_consumer.py"]:
    p = os.path.join(ROOT, f)
    if os.path.exists(p):
        run(f"syntax {f}", [sys.executable, "-m", "py_compile", f])
# changed files syntax (git)
try:
    out = subprocess.run(["git", "diff", "--name-only", "HEAD"], cwd=ROOT,
                         capture_output=True, text=True, timeout=30).stdout.split()
    for f in out:
        if f.endswith((".js", ".mjs")) and os.path.exists(os.path.join(ROOT, f)):
            run(f"syntax changed {f}", ["node", "--check", f])
        elif f.endswith(".py") and os.path.exists(os.path.join(ROOT, f)):
            run(f"syntax changed {f}", [sys.executable, "-m", "py_compile", f])
except Exception as e:
    print("changed-files check skip:", e)

# 2 core rigs (only ones present, quick)
for rig in ["cfworker/agentmailtest.mjs", "cfworker/chatroutingtest.mjs"]:
    if os.path.exists(os.path.join(ROOT, rig)):
        run(f"rig {rig}", ["node", rig])

# 3 hosts health once each (gentle)
for name, url in [("primary", "https://divya.n8n00101.workers.dev/api/health-state"),
                  ("backup-4", "https://julie-backup-4.blindworld632.workers.dev/api/health-state"),
                  ("own-test", "https://julie-own-test.blindworld632.workers.dev/api/health-state")]:
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0"}), timeout=15) as r:
            body = r.read(2000).decode("utf-8", "ignore")
            print(f"HEALTH {name}: {r.status} {body[:160]}")
    except Exception as e:
        print(f"HEALTH {name}: DOWN {e}")

print("""
CLAIM-LABEL CHECKLIST (claim mundhu anni YES undali):
[ ] Plan + break-list raasana?  [ ] Backup theesana?  [ ] Chinna change okkate na?
[ ] Syntax/dead-button/routing/false-state check ayindha?
[ ] Rig result count note chesana?  [ ] Live order-only fresh-user test ayindha?
[ ] Output nene open chesi chusana (screenshot/recording/link)?
[ ] Claim label correct a: rig / builder / dummy / real-phone?
[ ] Mundu pass ayinavi regression check ayindha?  [ ] Agency report + checkpoint?
Gate fail aithe claim ledhu — fix chesi malli gate.""")
print("GATE RESULT:", "FAIL " + ",".join(fails) if fails else "PASS (automated part)")
sys.exit(1 if fails else 0)
