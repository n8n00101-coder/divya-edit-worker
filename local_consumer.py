"""Local queue consumer (dec22 loop2049).

Own-machine hosts (LOCAL_RUNNER=1, no GH_TOKEN) queue video/agent jobs as
localvideo:/localagent: records in the Worker. Nothing discovered them, so
jobs sat queued forever. This consumer polls the runner-key localqueue
endpoint gently, claims the oldest job, runs the same runner the GitHub
workflow would (runner.py <job> for video, agent_runner.py with JOB env
for agent), then marks the queue record done.

Env: WORKER_URL, RUNNER_KEY. Usage: local_consumer.py [--once]
Default: poll every 60s, one job at a time. Never prints the key.
"""
import os, subprocess, sys, time
import urllib.request, json

WORKER = os.environ["WORKER_URL"].rstrip("/")
KEY = os.environ["RUNNER_KEY"]
HERE = os.path.dirname(os.path.abspath(__file__))


def api(body):
    req = urllib.request.Request(
        WORKER + "/api/setup/runner/localqueue",
        data=json.dumps(body).encode(),
        headers={"content-type": "application/json", "x-runner-key": KEY},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def run_one():
    got = api({"claim": True})
    job, kind = got.get("job"), got.get("kind")
    if not job:
        print("localqueue: empty", flush=True)
        return False
    print(f"localqueue: claimed {kind} job {job} (queued {got.get('queued')})", flush=True)
    env = dict(os.environ, WORKER_URL=WORKER, RUNNER_KEY=KEY, JOB=job, PROVIDER="agent" if kind == "agent" else "")
    # dec23 loop1934: proxy vars delete cheyyaku — local Worker NO_PROXY tho
    # direct, external brain legs (nokey/worker fallback) ki proxy kavali;
    # delete cheste ConnectError tho Love outline render mundhe aagipoindhi.
    env["NO_PROXY"] = env["no_proxy"] = "127.0.0.1,localhost"
    cmd = [sys.executable, "runner.py", job] if kind == "video" else [sys.executable, "agent_runner.py"]
    rc = subprocess.run(cmd, cwd=HERE, env=env).returncode
    print(f"localqueue: {kind} job {job} runner exit {rc}", flush=True)
    api({"done": job, "kind": kind} if (rc == 0 or kind == "setup") else {"requeue": job, "kind": kind})  # jan2: failed setup (surge refuse) requeue loop starved video jobs; drop it locally
    return True


if __name__ == "__main__":
    if "--once" in sys.argv:
        run_one()
    else:
        while True:
            try:
                if not run_one():
                    time.sleep(60)
            except Exception as e:  # keep the consumer alive, back off
                print(f"localqueue: error {type(e).__name__}: {e}", flush=True)
                time.sleep(60)
