# Real-model cartoon short — procedure (2026-12-25)

Ajju order: sheet-v3 cartoon short (old ship storm) Julie herself cheyyali,
as-it-is. Divya chesina pani Julie ki train cheyyali.

## Root lesson (DON'T)
Coded primitive shapes (boxes/cones) tho ship/human/ocean chesthe Ajju
reject chesthadu: "real ga anipinchatledhu, boxes ga unnay, accurate ga
levu" (Dec 22-25, bike/car/ship/cartoon anni). Subject real ga kanipinchali
ante coded shapes saripovu — real 3D model vaadali.

## Procedure (DO)
1. Story beats first (writer role): 5 beats, okko beat okka visual idea.
2. Real CC0/CC-BY models vethuku: Mint free models (mint.gg, CC0),
   Kenney (CC0), Poly Pizza, Quaternius. Sketchfab/CGTrader download ki
   login kaavali — user credentials vaadakudadhu, signup cheyyakudadhu.
3. License check prathi model ki: CC0 best; CC-BY aithe credit file;
   CC-BY-NC monetized ki vaadakudadhu. Credits CREDITS.md lo raayi.
4. Download scan: GLB/glTF binary maatrame, executables levu ani confirm.
5. Ocean/environment: realistic water shader — deep blue-green, waves,
   foam crests, sun glint, wake; sky gradient, rain/lightning storm ki.
   Flat pastel water DON'T.
6. Characters static/rig lekunte honest ga cheppu — acting cheyyaleru,
   ship tho oogutharu maatrame. Fake acting claim DON'T.
7. Sheet first: assembled frames sheet user ki chupinchu, verdict
   tharvatha ne full video render. Sheet lo defects audit chesi
   honest ga list cheyu (shadow blobs, hull cut, clutter).
8. Video: three.js headless render 960x540 12fps, upscale 1920x1080,
   music + storm SFX, captions chinna ga max 3-5 words, text subject
   meedha pettakudadhu.
9. Authorship: divya-made ni Julie-made ani cheppakudadhu. Julie herself
   order-only test pass ayithe maatrame Julie-made.

## Proof example (divya-made, 2026-12-25)
~/workspace/cartoon-short/sheet-v3.jpg — Wooden Sailing Galleon +
Pirate Captain + Navy Sailor (Mint CC0), ocean shader, storm.
Models: ~/workspace/cartoon-short/models/ + CREDITS.md.

## Wiring status (2026-12-26)
WIRED: worker REAL_MODEL_CARTOON_RULE + REALMODEL:on stamp
(cfworker/divya.js, deployed primary), runner consumer
realmodel_job -> engines/real_model_cartoon.py (CC0 GLB assets in
engines/assets/, software render, sheet+video), pushed to
divya-edit-worker. Rig proof: cfworker/realmodeltest.mjs 5/5 —
order -> job brief REALMODEL:on. Root cause previous fail:
stamp/consumer ledhu, order generic create ki vellindhi, sheet
route ye ledhu. Live order-only wall Dec 26: primary signup
403/problem (KV), fresh user create avvaledhu — live sheet proof
pending, rig proof maatrame. Fake pass DON'T.
