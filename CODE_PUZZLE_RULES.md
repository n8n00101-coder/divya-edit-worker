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
