# M73 six-driver test evidence (julie-v208, branch sixdriver-dec8)
# Worktree: ~/workspace/pr228-deploy-wt, base main b98d765 (PR #240)
# Date: 2026-12-08 IST. All runs against the fixed build unless noted.

## Worker battery
- node cfworker/sixcardtest.mjs: 89 passed, 0 failed
  (75 pre-existing + 14 new R12b driver-lock cases:
   a claim, a2 last appended, b busy:true no brain call, c no step appended,
   d no driver id leaked, e same-driver renew, f expiry lets B claim,
   g/g2 done clears lock, h/h2 fail clears lock, i result-done clears,
   j result-failed clears)
- Negative control DIVYA_SRC=/tmp/divya_orig.js (pre-fix Worker):
  83 passed, 6 failed — the 6 lock cases fail (R12b-b, R12b-c, R12b-g2,
  R12b-h2, R12b-i, R12b-j), proving the tests detect the fix.

## App battery
- ~/workspace/.venv-divya-test/bin/python app/sixcardtest.py: 7/7 PASS
  (a 6 rows, b one submit, c loop mixed, d phone token, a+c bubble driver,
   e no #toast, b two drivers) — run twice, both 7/7.
  Note: the (a+c)/(b) wait loops touch the page every ~3s; an idle
  headless page gets its timers throttled, which stalls the watcher.
  A real foreground bubble WebView is not throttled this way.
- Negative control --neg vs pre-M73 app dir (git archive HEAD b98d765):
  sixCard=PRESENT (expected, six-card since PR #232), loadSixChain=function,
  sixBgTryStart=undefined, sixDriverId=undefined — the new M73 driver
  code is absent on the pre-fix build.

## Rig proof (simulated backgrounding)
- python test-evidence/sixdriver-rig.py: RIG PASS (log: sixdriver-rig.log)
  Main claimed + executed goto (Chrome opens) at 04:41:06, main page
  CLOSED at 04:41:07 (simulated WebView freeze), bubble got busy
  04:41:08-04:41:51 (45s lock held by main), claimed at 04:41:55,
  executed screen -> tap_text -> done, result done at 04:41:58.

## Regressions (fixed build)
- cfworker/phonetest.mjs: 8/8
- cfworker/phonevisiontest.mjs: 36/36
- cfworker/serverdeploytest.py: 20 pass, 0 fail
- cfworker/failovertest.mjs: 43 pass, 0 fail
- cfworker/livelearntest.mjs: 60/60
- cfworker/alltimetest.mjs: 24 passed, 0 failed
- cfworker/controlguardtest.mjs: 57 pass, 5 fail — SAME 5 failures on
  pristine HEAD (b98d765): html buttons, paid plans buy buttons, ring
  weekly-first order, ring blur permanent colour, 401 keeps session.
  All pre-existing, none touch the six-card phone task or the driver lock.

## Notes
- cfworker/servertest.mjs does not exist; the server battery is
  serverdeploytest.py (above). cfworker/app_api.js contains NO six-card
  phone-task code (0 matches for sixPhoneTask/sixLoop) — there was no
  shared block to mirror; the driver lock lives only in cfworker/divya.js.
- sixPhoneTaskPublic does not leak driver/driverAt (verified by code read
  + R12b-d: busy response carries no driver id).
