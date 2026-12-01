# Stickman style credits

- Method inspiration: ThanksAI Sticky Man Video plugin by
  ThanksAI — Sai Ramesh (thanksai.org), scanned 2026-12-01
  from Ajju's Drive copy (`thanksai-sticky-man-video v1.1`).
- Scan result: engine subprocess calls are ffmpeg/ffprobe
  argument lists only; no shell=True, network, eval,
  credential or publishing code found.
- Held, not run: `scripts/setup.sh` pip installs and the
  optional ASR model download. Renderer dependencies run
  from a prebuilt venv; timing uses pause-based fallback.
- Held: the plugin's blurred 9:16 vertical mode. Julie's
  vertical output is full-frame crop/pan only.
- Julie's style spec (`stickman_styles.py`) is rewritten
  in Julie's own words as data; no plugin prose, characters
  or shot lists are copied.
