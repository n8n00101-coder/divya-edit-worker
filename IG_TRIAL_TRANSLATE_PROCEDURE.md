# Instagram trial reel + languages translations + schedule — procedure (Ajju go-ahead 2026-12-21)

Julie brain training: Instagram upload with Trial + voice
translations + scheduling. Worker: `IG_TRIAL_TRANSLATE_RULE` in both
chat prompts, `igTrialTranslatePlan()` / `igTrialTranslateGoal()`
routing in `cfworker/divya.js`, rig
`cfworker/igtrialtranslatetest.mjs`. Procedure only — this training
posts nothing; a real post still needs the owner's per-upload
"cheyu" on the confirm summary.

## Triggers (all mean this procedure)
- "trial reel", "trail reel" (Ajju's spelling), "trial ga upload
  cheyu", "non-followers ki first pettu", "followers ki chupinchakunda
  test cheyu".
- "languages translations on chesi upload cheyu", "translate voice
  on cheyu", "anni bhashalu / anni languages translations", "voice
  translation tho pettu", "bhashalu anni on chesi schedule cheyu".
- Combined: "video 1 trial reel ga, languages translations on chesi,
  repu 7 ki schedule cheyu".
- Negations win per setting: "trial vaddu, translations maatrame"
  = translations only; "translations vaddu, trial maatrame" =
  trial only. A question ("trial reel ante enti?") is not an order.
- Trial/translations are Instagram settings. If the order names
  only YouTube, say so plainly — never pretend YouTube has them.
  If both platforms are named, YouTube uploads normally and
  Instagram follows this procedure.

## Route law (API vs mini)
- Graph API has `trial_params` (`graduation_strategy`:
  `SS_PERFORMANCE` = auto-share if it performs, `MANUAL`) on the
  standard `video_url` container — but NO voice-translation
  parameter, no captions-sticker/accessibility toggle, and no
  scheduled-trial publish. Sending `trial_params` alone would
  silently drop translations/captions/schedule = fake done.
- Therefore: trial+translations, translations alone, or any
  scheduled trial -> **mini app route** (Julie herself in the
  Instagram app on the user's phone, humanized). API only if a
  future verified API truly supports trial_params AND translations
  AND schedule together — re-verify, never assume.
- Never publish a normal reel and call it trial/translated.

## Eligibility check FIRST (before touching Share)
1. Account public? Trial + translations need a public account;
   translations also need Meta AI available in the country.
2. Trial followers: professional (creator/business) 200+, personal
   1,000+, and account eligible for recommendations.
3. Reel audio: voice translation needs the reel's own original
   voice (one speaker best); music/other voices/no speech can show
   "Voice translation is not available".
4. Read the actual toggles on the publish screen. A missing toggle
   is the exact wall — report which one is missing and the likely
   eligibility reason from what the screen shows, keep the reel
   unpublished (draft/back out), never share normally as a
   substitute, never fake the setting.

## Burned-captions check FIRST (Ajju 2026-12-22 10:37)
"Captions already in video, why again in reel?" — double captions
are a defect. Before adding any Instagram caption layer, check
whether the video already carries burned-in captions (owner said
so, Julie's own render record, or the preview/frames in mini —
word captions visible on the picture itself):
- **Burned captions present** -> NO Captions sticker, **Show
  captions OFF** (never ON). The burned captions are the captions.
- **No burned captions** -> add Captions sticker (off the main
  subject) + **Show captions ON** (accessibility).
- **Unknown** -> look at the video preview first and decide from
  what is visible; never add the sticker/toggle blindly.
- Translate voice / language selection is a SEPARATE setting: it
  stays ON in all three cases — burned captions never turn
  translations off, and translations never justify double captions.
- Report which branch was taken (burned present/absent) with the
  screenshot proof.

## Settings checklist (every item, in order, mini)
1. Open Instagram in mini (native app, never .com), correct
   account — verify username on profile before creating.
2. Create -> Reel -> pick THE ordered video (verify title/duration/
   thumbnail against the order; if it is not on the phone, get
   Julie's delivered file onto the phone first — never substitute
   another video).
3. Burned-captions check (section above): preview the video.
   Burned captions present -> NO Captions sticker. Absent -> add
   Captions sticker in the editor if offered, off the main subject.
4. Caption text + hashtags from the confirm summary, audience
   public (never Close Friends / private audience for trial).
5. More options / Advanced settings:
   - **Trial ON** (before share — it cannot be added after).
   - **Trial settings -> Share to everyone automatically ON**
     (Instagram judges ~72h; manual Share to everyone stays
     available in insights). Tap Got it if shown.
   - **Translate voice / Translate voices with Meta AI ON**;
     first time tap Allow on the explainer.
   - **Modify translation settings -> select languages**: all
     offered of the 14 — English, Spanish, Hindi, Portuguese,
     Bengali, Tamil, Telugu, Marathi, Kannada, French, German,
     Italian, Japanese, Korean (skip the reel's original language
     if it is pre-marked Original). Lip sync ON if offered.
     Approve-before-share OFF unless the owner asked to approve
     (translations can take up to ~24h to appear).
   - **Show captions**: ON only if NO burned captions; OFF if the
     video already has burned captions (double captions).
6. Schedule: Schedule / Schedule this reel -> owner's date+time
   (Asia/Kolkata unless the owner said another zone; no time named
   = ask once in the confirm, never invent a time). If scheduling
   is not offered with Trial on this account, that is the wall —
   report it, do not share now instead.
7. Screenshot-verify BEFORE final tap: Trial on, auto-share on,
   Translate voice on + languages, captions branch correct
   (burned present = no sticker + Show captions off; absent =
   sticker + Show captions on), public, schedule time all
   visible. Then Schedule/Share once only.
8. Verify AFTER: profile -> Reels tab -> Drafts and trial reels /
   Scheduled shows the reel with the right time; screenshot that
   as proof. Report: scheduled time, trial on, auto-share on,
   translation languages selected, captions branch (burned
   present/no double captions, or sticker+Show captions added) —
   only what the screenshots show. "Posted" is never claimed for a scheduled
   trial; insights/share-to-everyone come later (~24h insights).

## Fallbacks
- Toggle missing / eligibility wall: stop before Share, exact
  wall in chat (which toggle, account type/followers/public as
  seen), reel kept as draft, next step named (e.g. switch to
  professional/public, reach 200 followers). No normal post.
- "Voice translation is not available" (music/multi-voice): wall
  named; offer the honest alternative (same reel dubbed/subtitled
  copy) only as a question — never silently swap.
- Schedule option missing with Trial: wall named; ask owner
  share-now-trial vs wait — never decide silently.
- Wrong account / login wall / captcha: mini sign-in rules apply
  (saved login, OTP from connected email, captcha teach-first,
  never solve hard captcha). Passwords never in chat.
- Duplicate guard: one Share/Schedule tap; if the result screen
  is unclear, check Drafts and trial reels / Scheduled before
  any second tap.
- API container/test guards unchanged: a testUpload/containerOnly
  order never becomes a trial post.

## Mistakes to not repeat
- API publish dropping translations/trial silently (old
  igPostOpts named them unsupported but chat upload still posted
  normally) — now the confirm summary names the mini route and
  runUpload creates the mini task instead of the API post.
- "trail reel" spelling missed -> brain answered, nothing routed.
- Claiming scheduled/trial from the tap alone without the
  Drafts-and-trial-reels / Scheduled screenshot.
- Adding Captions sticker / Show captions ON over a video that
  already has burned-in captions (double captions — Ajju
  2026-12-22). Check first; translations stay ON either way.

## Dec 22 fix round (integrate-40)
- Eligibility pre-check BEFORE upload flow: followers/account
  type/public first. @todays__ai 4 followers (professional, public)
  = NOT trial eligible (needs 200+); who_taught_us_ 0, nyt_once 0,
  falthuus_0 1 — no Ajju account trial-eligible yet. Below threshold:
  state exact wall in user's language, stop, never normal-post
  substitute without owner's word.
- Executor honesty: no mini executor seen (shell step/result stamp)
  = say exact wall + task queued, never promise "mini loki velli
  chesthunna". Fresh/web user has no executor until Julie app/mini
  connects and claims.
- Caption carry: exact ordered caption full into mini goal
  (1400 cap), hashtags included; 60-char truncation removed.
- Reach guidance in goal: hook caption as ordered, cover readable
  hook frame, alt text, public audience, no fake location/tags,
  verified mentions only.
- Quota: primary 500/KV-dead -> shift order to healthy backup host;
  never hammer primary.
