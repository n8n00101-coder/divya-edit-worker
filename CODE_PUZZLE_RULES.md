# Code Puzzle — universal rules (Ajju 2026-12-22 22:28)

Ajju point: asalu error raani code ey undali. Puzzle boxes lo
bugs/errors undakudadhu. Bugs idea adjust (glue) lo undochu,
kaani boxes lopala undakudadhu.

## Nijam mundhu
100% zero-error guarantee evaru ivvaleru — bayata companies,
phone system, internet marchipothayi. Kaani block lopala bug
dorike varaku block "ready" kaadhu. Adhe mana promise.

## Universal ways (prathi block ki tappakunda)
1. **Okke plug shape** (`codepuzzle-edge-v1`): input, output,
   error wall, test, version. Plug match avvakapothe connect ledhu.
2. **Bad input lopala ki vellakudadhu**: empty / wrong type / huge
   input ni edge daggare clean cheyyali (`cleanInput`).
3. **Error boundary**: block fail ayina app motham padakudadhu.
   Bayataki vachedhi simple Telugu wall maatrame — lopala error,
   stack, technical maatalu leak avvakudadhu (`runBlock`).
4. **Contract test**: prathi block ki input/output/error shape test.
5. **Fuzz test**: vela bad inputs kotti block paguluthundha chudali.
6. **Self-check start lo**: anni ready blocks contract pass
   avvakapothe ready claim ledhu (`selfCheck`).
7. **Version lock**: block marchithe version penchali, paatha
   version tho kalapadaniki ledhu.
8. **Dress/engine separate**: UI marchina engine break avvakudadhu.
9. **Glue minimal + glue test**: kottha code kalipina chota maatrame,
   dhaaniki kuda test. Bug chance akkade, anduke akkada gate.
10. **Ready claim gate**: test pass + output chudatam + proof label.
    Gate fail aithe "ready" ane maata ledhu.

Code: `cfworker/codepuzzle.mjs`. Rig: `node cfworker/zeroerrortest.mjs`
(12 ready blocks contract + bad-input + fuzz 500 + error boundary +
prathi block own test run).

## Green rule (Ajju 2026-12-22 22:44)
Fixed puzzle, only boxes connect. Connect chesthu velleppude prathi
part check: plug match, contract, block test, mundu parts tho
connection. Green aithe next part, red aithe akkade stop — ready
claim ledhu, exact red part simple Telugu lo. Anni parts green
ayyaka maatrame app link + ready. Chat lo green list (part peru +
🟢/🔴) user ki kanipisthundhi. Code: `assembleGreen` codepuzzle.mjs,
combo path divya.js. Rig: `node cfworker/greengatetest.mjs` 7/7
(deliberate wrong block red gate aapesthundhi).
Honest limit: bayata walls (company site, phone system, internet)
green gate dhaatavu — avi red ga kanipisthayi, false green ledhu.

## Sealed-box isolation (Ajju 2026-12-22 23:25)
5 boxes green ayyaka 6th box connect chesinappudu past 1-5 boxes ki
red asalu raakudadhu. Green chupisthe malli red avvakudadhu.
- Green box sealed/locked: version+hash lock (`sealBlock` freeze),
  kottha box dhaanni marchaledhu.
- Separate space per box (`createBoxSpace`): own box maatrame write,
  vere box data touch chesthe wall.
- Kottha box adjust avvali: adapter/glue kottha box side maatrame
  (`addSealedBox`), paatha boxes ki thagattu place cheyyali.
  Paatha box marchalsi vasthe red, stop.
- Regression recheck still untundhi, kaani design valla red
  raakudadhu — seal break aithe adhi design bug, box seal fix.
Rig: `node cfworker/sealedtest.mjs` 12/12 (attack: modifies,
cross-space write, broken/throw, mutate sealed — 1-5 green alage;
good 6th adapter own side green, hashes unchanged).

## Plug wire (Ajju 2026-12-22 23:41 + 23:56 correction)
Separate wire vadhu. Connect chese plug lone direct ga wire
connect avuthundhi — idhe best and safe. Extra wire ledhu, extra
attack surface ledhu.
- Plug lines: input, output, error, status, dress (`PLUG_LINES`).
  Box connect ayinappude status + dress lines ade plug lo.
- Status plug dwara: green/red/working/wall simple list
  (`connectAll().situation()`, `refreshStatus()` evidence lekunda
  green ledhu).
- Dress (colour/font/size) plug dwara: anni boxes ki prathi plug
  dwara (`setAllDress`) leda individual plug ki (`plug.setDress`),
  vere boxes maaravu individual change ki.
- Dress/status plug connection side store, sealed block lopala
  kaadhu — seal/engine touch kaadhu, seal break avvadhu.
- Plug match kaakapothe connect ledhu, wall. Tappu setting (bad
  colour/font/size, engine field) vasthe wall, okka box kuda
  maaradhu, paatha dress alage.
Rig: `node cfworker/plugwiretest.mjs` 28/28 (separate wire route
ledhu ani kuda test).
