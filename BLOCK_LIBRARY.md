# Julie Block Library — puzzle boxes vidhanam (Ajju idea 2026-12-22 22:17)

Ajju idea: app ni puzzle boxes laaga divide chesi, idea ki thagattu
workflow template ni puzzle parts ga chesi assemble chesthe first
attempt lone working app build cheyochu.

## Enduku correct
- Block okkasari build + test + bugs fix ayithe, malli vaadinappudu
  kottha bugs raavu. Kottha code = glue maatrame, bug chance akkade.
- Idea maatrame ichina user ki Julie own plan: blocks select cheyyali,
  user ni details adagakudadhu.
- Block proof level clear: rig / builder / dummy / phone / live.
  Proof kanna ekkuva claim ledhu.

## Block ante enti
Prathi block ki:
1. Purpose okka line
2. In / Out connections (puzzle edges) — em theesukuntundhi, em isthundhi
3. Own test command, gate pass ayyi undali
4. Version + proof level + status (ready / partial / missing)
Registry: `cfworker/blockregistry.json`. Rig: `node cfworker/blocktest.mjs`
— registry entries ki test undha, test file undha, connections unnaya
ani check chesthundhi. Test leni block "ready" ani cheppakudadhu.

## Assembly procedure (Julie app build lo)
1. Idea vinnaka plan: ae blocks kaavali list cheyu (chat lo simple ga).
2. Ready blocks assemble cheyu. Missing block unte honest ga cheppu,
   fake ready anakudadhu — agent route leda pending stage.
3. Glue maatrame kottha code (tabs, nav, data pass). Glue ki kuda
   checklist gate: rendu blocks kanipisthunnaya, buttons pani
   chesthunnaya, dead button ledha.
4. Self-test: link open chesi prathi block pani chesthundha chudali.
5. Link + proof ade reply lo, label honest: template/builder/phone.

## Inventory (2026-12-22 night)
Ready: shop-app, ride-app, snake-game, expense-tracker, study-timer,
appdata-crud, auth-login, chat-routing, agentmail-key (live),
teach-first-captcha, server-self-safety, combo-assembler.
Partial: gmail-verify-feed (rig), supabase-project (account maatrame),
captions-motion (divya tests, Julie proof ledhu).
Missing: mini-pane (shell lo build avvaledu), voice-telugu (cleared
route ledhu).

## Kottha block add chese vidhanam
Quality gate: plan+break-list, backup, chinna change, code check,
block test raayi, rig pass, live order-only fresh-user test, output
nene chudali, registry entry proof level tho, agency report.
