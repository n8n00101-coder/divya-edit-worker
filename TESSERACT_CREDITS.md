# Tesseract credits and licence notes

- Engine: Tesseract by Mirage (mirage.app/tesseract),
  public repo github.com/mirage-hq/Tesseract. Julie pins
  CLI **0.8.0** (`cli-version.txt` in the upstream skills).
  Local engine is free; no Mirage account or API key is
  needed for local use (read claim, runtime unproven here).
- Verified facts (2026-12-01 scan, plain-text viewing
  only — see the reality sheet): Linux bundle is
  `linux-x86_64`, glibc 2.35+, needs a Vulkan driver
  (Mesa lavapipe named as the software option). The Linux
  bundle has **no H.264 encoder**: MP4 export needs
  `--encoder-backend external-ffmpeg-command` with an
  ffmpeg carrying libx264 + AAC. Vulkan behaviour on our
  hosts is **unproven**; no Tesseract render has been
  produced by Julie, Nod or divya yet.
- Licence limits (Tesseract Plugin Terms, read
  2026-12-01): use is licensed for personal, nonprofit,
  educational, governmental, professional and commercial
  purposes **only while the business's annual revenue is
  under US$1,000,000**; at or above that, commercial use
  needs a separate written agreement with Mirage. The
  licence is non-transferable and non-sublicensable: the
  engine must **not** be provided as a service, embedded
  for other users, redistributed, or used to build a
  product that substitutes for or competes with
  Tesseract. Julie therefore uses Tesseract only to make
  **our own channels' videos**; the engine is never
  embedded in Julie for her users. Output ownership
  stays with the creator.
- Render-host hold: Julie's Cloudflare Worker cannot
  execute the `tsrct` binary. `TESSERACT_RENDER=0`
  (runner.py) keeps Julie spec-only —
  `tesseract_styles.py` emits the project spec, and
  rendering waits for a proven host (divya VM / Kaggle)
  running the pinned CLI with checksum verification.
- Julie's spec builder is rewritten in Julie's own words
  as data (Hark beat patterns, safe caption zones, taste
  gates); no upstream prose, examples or assets are
  copied.
