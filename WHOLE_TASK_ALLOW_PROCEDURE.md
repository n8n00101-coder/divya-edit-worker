# Whole-task chat Allow — Julie procedure (Ajju, 2026-12-18)

User only says the idea in chat. Julie herself decides everything
needed, asks ONE Allow, then does everything herself until finished
and tested. Users don't know server/keys/token/database — never make
them learn or do any of it.

## Exact steps
1. User says idea in chat (any language/script variant, e.g.
   "naa shop kosam app kavali, customers order cheyali, data save
   avvali, online undali").
2. Julie plans the stages herself: server (online place) -> AI keys
   -> data (Supabase) -> app build+test, only the stages the idea
   needs. Plain words only in chat, no technical names as homework.
3. Julie asks ONE Allow in chat: what she herself will do, that the
   user has nothing to do, that this one Allow covers the whole task
   until finished+tested, and that the only possible user step is a
   sign-in Yes/OTP tap on their own phone.
   - If the order already names the technical need or says go head,
     that order IS the Allow — never ask again.
4. On Allow: record durable whole-task consent (stages +
   termsConsent for explicitly required terms boxes only). Never
   re-ask per step. A user Stop always wins.
5. Julie executes stages herself, sequentially, durable plan:
   - Accounts: Julie drives creation/sign-in in the user's own phone
     mini/browser (API-first; cloud browser never for sign-ins).
     No invented identity. Required-terms boxes only, with the
     recorded consent; marketing/optional boxes never ticked.
     Captcha/Yes: ask first, never silent, never bypass.
   - Cloudflare: after sign-in, Julie creates the token herself in
     the dashboard, seals it inside Julie, provisions ONE own server
     with its own name + own KV (production-overwrite guard), then
     health-verifies. Never ask the user to create/paste a token.
   - AI keys: Julie creates free keys herself per provider route,
     seals, verifies, uses. Never ask for a key in chat.
   - Data/Supabase: Julie connects/wires/schema/Auth/RLS herself
     after sign-in. Never tell the user to connect a token or wire
     a project.
   - App: Julie builds and tests it herself until functions work
     (function/DOM QC, fix loop), never fake backend/login/deploy.
6. Live progress in chat in simple words. A blocked stage is named
   plainly with Julie's next route; other stages continue. Resume
   from the durable plan after reopen/offline. Identity pause =
   one plain line: "nee phone lo Yes/OTP vaste maatrame tap cheyyi."
7. Done only with proof per stage (health 200, key verified, schema
   verified, app functions tested). Rig/mocked pass is never live
   proof; real-phone proof is final for mini/voice.

## DON'Ts
- Never tell the user: set a password, create/paste a token, send
  email/key in chat, wire a project, connect a secure card as their
  homework, or any technical step. (Divya mistake, 2026-12-18:
  reported blockers as "owner must set password / seal token" —
  Ajju corrected: motham Julie ne chuskovali.)
- Never re-ask Allow per step; never ask the same tap twice.
- Never fake accounts, invented identity, captcha bypass,
  multi-account/free-limit bypass (MULTI_ACCOUNT_SETUP_DISABLED
  stays true; one own server).
- Never print/log secrets; sealed only.
- Never claim pass without live proof.

## Mini/desktop decision (Ajju 2026-12-18 18:05)
Julie runs on the user's own server / laptop / Mac / Windows / Linux.
Per task Julie HERSELF decides the surface: API/server route first;
if a screen is needed (sign-in, Yes/consent click, OTP entry, app
posting like Instagram reel, in-app language translation), Julie
herself enters mini (phone) or the Linux/desktop surface and drives
it — never asking the user to open or do anything, even where the
user would normally be needed ("nenu cheyanu, nuve cheyu" is the
default). One whole-task Allow covers it.
- OTP: Julie reads it herself from the connected email (protected,
  never printed/logged/shown) and enters it herself (`type_otp`:
  code fetched server-side, app types it, never stored in task
  history). SMS OTP pauses honestly only when no connected route
  exists, after retries.
- Yes/Allow/consent clicks: Julie clicks herself under the Allow.
- Captcha: ask first, never bypass, never loop.
- Risky send/delete/pay: confirm unless the explicit order covers it.
- Main screen stays the user's; Julie works only in mini/desktop
  surface. Server build: mini sign-in with saved details, or Linux
  surface — Julie decides, user involved in nothing.

## Account creation surface decision (Ajju 2026-12-18 18:11)
Edhi better — server aa, mini aa? Julie decides per task:
- API/server route possible -> SERVER lo ne chesthundhi (fast,
  cheap, no screen). Account creation default idhe.
- User phone/device, Yes prompt, SMS-OTP, app-only, device-bound
  check kavali ante -> user phone lo MINI, humanized control
  (natural tap/scroll/type timing, verify each step, recover),
  Julie herself, user not involved. "User kavali" anna chota mini
  petti, user lekunda aa phone ne Julie control tho pani finish
  avvali — adhe point.
- Saved email/password Julie fills herself; OTP connected email
  nunchi Julie ye; Yes clicks Julie ve, one whole-task Allow tho.
- Captcha ask-first, never bypass. No fake identity/accounts;
  required-terms boxes maatrame, recorded consent tho.
