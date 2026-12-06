"""Browse playback regression: search -> tap -> PLAYING (verified).

The live bug: Julie opened YouTube, searched, tapped the result —
and playback never started, because headless autoplay policy
leaves the watch-page video paused and nothing verified playback.
browse.py now (1) exposes video state in the snapshot, (2) taps
play and verifies currentTime advances, (3) gates `done` on that
proof. This rig proves the runner primitives against a local
fixture that mimics the watch page: a results page with a watch
link, and a watch page whose <video> starts paused behind a play
button (autoplay blocked). Run: python3 browsetest.py
Exit 0 = all checks pass. Needs: playwright + chromium (the same
stack browse.yml installs on the runner).
"""
import base64
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# browse.py imports setup.py (env-driven); stub the env it reads at
# import time so the primitives load without a live job.
os.environ.setdefault("WORKER_URL", "https://worker.test")
os.environ.setdefault("RUNNER_KEY", "test")
os.environ.setdefault("JOB", "browsetest")
os.environ.setdefault("PROVIDER", "browse")

import browse as B  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PASS = FAIL = 0


def ck(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("PASS", name)
    else:
        FAIL += 1
        print("FAIL", name, str(extra)[:200])


def make_fixture(d):
    mp4 = os.path.join(d, "v.mp4")
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc=duration=6:size=320x240:rate=10",
         "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", mp4],
        check=True, capture_output=True)
    b64 = base64.b64encode(open(mp4, "rb").read()).decode()
    watch = f"""<!doctype html><title>Fixture Video - Watch</title>
<h1>Fixture Video</h1>
<div class="html5-video-player">
<video id="v" width="320" height="240" src="data:video/mp4;base64,{b64}"></video>
<button class="ytp-play-button" aria-label="Play" onclick="document.getElementById('v').play()">Play</button>
</div>"""
    results = """<!doctype html><title>fixture - Search</title>
<h1>Results</h1>
<a href="watch.html">Fixture Video - Official</a>
<a href="watch.html">Other Video</a>"""
    open(os.path.join(d, "watch.html"), "w").write(watch)
    open(os.path.join(d, "results.html"), "w").write(results)
    return "file://" + os.path.join(d, "results.html")


def main():
    d = tempfile.mkdtemp(prefix="browsetest-")
    start = make_fixture(d)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        page.goto(start)
        snap = B.snapshot(page)
        watch_links = [e for e in snap["elements"] if "watch.html" in (e.get("href") or "")]
        ck("snapshot lists watch links", len(watch_links) >= 1, snap["elements"])
        ck("snapshot video state absent on results", not (snap.get("video") or {}).get("found"))
        target = next(e for e in watch_links if e.get("label"))
        ok, res = B.do_click(page, target["i"])
        ck("tap result navigates", ok and "watch.html" in page.url, res + " " + page.url)
        st = B.video_state(page)
        ck("watch page video starts paused (autoplay blocked)", st.get("found") and st.get("paused"), st)
        snap2 = B.snapshot(page)
        ck("snapshot exposes paused video", (snap2.get("video") or {}).get("paused") is True, snap2.get("video"))
        okp, detp = B.ensure_playing(page)
        ck("ensure_playing starts playback", okp, detp)
        st2 = B.video_state(page)
        ck("playback verified: not paused, time > 0", st2.get("found") and not st2.get("paused") and st2.get("currentTime", 0) > 0, st2)
        okp2, detp2 = B.ensure_playing(page)
        ck("ensure_playing idempotent while playing", okp2 and "already playing" in detp2, detp2)
        browser.close()
    print(f"\nbrowsetest: {PASS} pass, {FAIL} fail")
    return 1 if FAIL else 0


if __name__ == "__main__":
    raise SystemExit(main())
