# QUALITY GATE — Julie no-mistake process (Ajju order 2026-12-22 21:19 IST)

Ajju: "code pettepudu chuskotledha asalu, mistakes lekunda starting to ending
varaku chese process ey ledha". Undhi, ippati nunchi idhe process. Prathi
change ki, chinna dhi ayina pedha dhi ayina, ee gate tappakunda.

## Recent bug classes (enduku ee gate)
false-done claim, stale backup code, executor-none promise, form-as-app,
terminal recording ni dummy recording laaga pampadam, ownKeyCount null,
inline comment reload break, queue undhi consumer ledhu, mail feed egress,
visible-form trap, login CTA selector miss, plus-alias reject, KV burn.
Root pattern okkate: code pettadam -> full check cheyyakunda claim ->
end-to-end proof lekunda next pani. Gate ee pattern ni aaputhundhi.

## Gate — starting to ending, prathi change ki
1. **Plan mundhu**: em change, enduku, em break avvochu list raayali.
   Break list lekunda code start cheyyaku.
2. **Backup**: change mundhu file backup (.bak-<topic>-<date>) leda git commit.
3. **Chinna change okkate**: oka saari oka fix. Rendu fixes kalipithe
   edi break chesindho theliyadhu.
4. **Code check**: syntax (node --check / py_compile), dead buttons,
   routing, language mixing, false state (ledhu ante ledhu ani cheppali,
   promise ivvakudadhu), queue unte consumer undha, field peru correct a.
5. **Rig tests**: sambandham unna rig suite run, result count note cheyu.
   Rig pass = rig pass maatrame, live pass kaadhu.
6. **Live order-only test**: fresh designated user, chat order maatrame,
   divya help cheyyakudadhu, Julie herself cheyyali. Poll chesi exact
   pass/fail/wall note cheyu.
7. **Output nene chudali**: screenshot / recording / frame / link open
   chesi chudali. Bagaledhu ante Ajju ki pampaku. Terminal recording ni
   dummy recording ani pampaku — label correct ga undali.
8. **Claim proof varake**: rig / builder / dummy / real-phone separate
   labels. Proof ledhu ante "pass" ane maata vadaku.
9. **Regression**: mundu pass ayinavi (AgentMail key, app build, captcha
   teach-first, self-safety) malli check — kottha change paatha pass ni
   break cheyyakudadhu.
10. **Agency report**: agencyteam@googlegroups.com ki report, checkpoint
    + daily memory update.

## Gate fail aithe
Claim ledhu. Root kandukoni fix chesi gate malli starting nunchi.
"Ayipoyindhi" ani cheppadam gate pass ayyaka maatrame.

## Automated gate
`python3 quality_gate.py` — changed JS/py syntax check, core rig suite,
version/health check, claim-label checklist print chesthundhi.
Gate script FAIL ante change complete kaadhu.

## Honest limit
"Bugs asalu raavu" ani guarantee ledhu. Ee process valla mistakes
Ajju ki velle mundhe dorukuthayi — adhe nijamaina promise.
