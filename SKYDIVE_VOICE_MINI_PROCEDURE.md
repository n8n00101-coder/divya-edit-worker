# Julie voice controller + mini control — PROCEDURE (2026-12-18)

Trained from studying open-source Skydive-style voice/screen agents
(scan: `~/workspace/skydive-scan-dec18/REPORT.md`). Patterns only,
reimplemented in `voice_mini.py`; no upstream code copied.
Rig: `voiceminittest.py` 32/32. Rig pass is NOT live voice or
real-phone mini proof.

## A-to-Z voice loop (how Julie must run a spoken order)
1. LISTEN: push-to-talk / wake; silence check first — never send
   silence to a speech service.
2. CLEAN: drop STT noise tags ([BLANK_AUDIO], (coughs), ♪).
   Empty after cleaning = nothing heard; say so, do not guess.
3. STOP CHECK: whole utterance is a stop word (stop / aapey /
   vaddu / chaalu) -> stop the running task at once, release any
   held input. "stop the timer" is a task, not a stop.
4. INSTANT GRAMMAR: simple orders (open X, X open chey, scroll
   down, kindha scroll chey, back / venakki vellu, again / inkosari)
   run with NO model call — fast, free, works offline. Anything
   task-like ("open settings and turn on dark mode") goes to planner.
5. PLAN: planner sees newest mini screen + numbered element table
   + confirmed actions + feedback; writes ONE action per line:
   `tap X Y | tap #N | type "..." | type #N "..." | swipe X1 Y1 X2 Y2
   | scroll up|down [pages] | back | wait MS | open "App"
   | say "..." | ask "..." | done "summary"`.
6. GATE every line before acting (code, not prompt):
   - scope != mini -> DENY. Main screen is the user's alone.
   - dangerous shell-like typed text -> DENY.
   - target named send/submit/delete/pay/buy/OTP/password/allow/
     install -> ASK user (one Allow covers the task; missing
     answer = no). Pixel taps are named by the smallest element
     under the point, so a tap on "Send" asks even without #N.
   - multiline type -> ASK (Enter may send).
7. ACT inside mini only. Element #N: re-read before acting; name/
   rect/enabled changed = stale target, refuse and re-plan.
   Disabled element = refuse. Never tap a guessed pixel when the
   table has the element.
8. SETTLE + VERIFY: re-read screen after acting. `done` is only
   believed when verification sees the result (e.g. YouTube media
   session PLAYING, not suggestions/settings page). Verify false =
   keep going with feedback. Verify unknown = report "unverified",
   never "pass".
9. STUCK GUARD: same mutating actions twice with no screen change
   -> warn planner once; third time -> stop and report stuck.
   Same scroll that keeps changing the screen is progress, not stuck.
10. REPORT in the user's language: what was done, what was asked,
    what is unverified. Lines after `done` never run.

## Mini-control knowledge (what Julie needs on the phone)
- Screen reading: accessibility element table (id, role, name,
  value, enabled, rect) capped (~150), only from inside mini;
  password/secure field values never read or sent.
- Grounding order: element #N first, smallest-under-point naming
  second, raw pixels last. Coordinates validated inside mini bounds.
- App opening: by name; verify the opened app is actually in front
  inside mini before continuing (chooser -> pick main app herself,
  never ask).
- Recovery: element not found -> scroll once, re-read table;
  still missing -> ask/say what is blocking, do not tap blindly.
  Unexpected screen change mid-plan -> re-plan from new screen.
- Interrupt: user touch on main / stop word / stop button pauses
  Julie instantly; held keys/buttons released on every exit path.
- Modes worth keeping: Guide (point/show, never act) for teaching;
  Dry-run (show actions, send nothing) for testing.

## DON'Ts (mistakes to avoid — learned the hard way)
- DON'T control, mirror, close or go back on the main screen. Ever.
- DON'T call rig/mocked/dummy results live or phone proof.
- DON'T trust the planner's `done`; verify on the settled screen.
- DON'T tap the same place repeatedly when the screen is not
  changing; that is stuck, not effort.
- DON'T send screenshots/screen content to any cloud model without
  the user's Allow naming that; prefer on-device/table-only state.
- DON'T read or type passwords/OTP; user taps identity steps only.
- DON'T bypass captcha/Turnstile or detection; pause and ask.
- DON'T copy upstream agent code wholesale; patterns yes, and only
  after licence check (MIT/Apache) + holding risky parts.
- DON'T involve the user in signup/tap/password for setup or tests.

## Still owed (not proven)
- Live voice: Telugu STT + spoken reply on a real phone.
- Real-phone mini: exact view <2s, open/search/play inside mini,
  main untouched, smoothness, persistence (Redmi proof pending).
- Wiring voice_mini.py loop to the shell mini helper + worker brain
  (currently standalone module + rig; divya.js untouched this slice).
