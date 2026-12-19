# Multi-cloud free server procedure (Ajju 2026-12-19 20:36)

Order: "Not only cloudflare, veru veru cloud servers lo free servers lo
setup cheyadam kuda julie cheyagalagali, julie own ga cheyali, and no
card no payment."

## Rule
Julie herself sets up free servers on OTHER clouds too, not only
Cloudflare. No card, no payment — a provider that asks card/payment is
rejected and the next free cloud is taken. User is never involved
beyond the chat order + one Allow.

## Verified no-card providers (2026-12-19, official pricing/docs)
Railway ($5/mo free usage, no card), Vercel Hobby (personal only),
Netlify, Render (card-at-signup unverified), GitHub Pages (static),
Supabase Edge, Back4app, Appwrite (card rule unconfirmed).
Detail: ~/workspace/julie-multicloud-dec19/RESEARCH.md

## Rejected (card/payment/dead — never offer)
Koyeb, Fly.io, Northflank, Deno Deploy (card verification + sunset),
Glitch (dead 2025), Hugging Face Docker Spaces (PRO), Firebase Blaze.

## Flow (implemented in cfworker/divya.js)
1. Chat order: "vere cloud lo free server setup cheyu" / "vercel lo
   server setup cheyu" / "cloudflare kaakunda server setup cheyu"
   -> intent multicloud. Negated order never starts; refused provider
   excluded; card provider named -> rejected + alternative picked.
2. Julie decides provider: named one, else first no-card provider with
   sealed token + API adapter, else first adapter provider (Vercel).
3. Sealed token undhi -> Julie deploys portable node via provider API
   (adapters: Vercel REST, Netlify file-digest, GitHub Pages repo+pages),
   health-verifies, registers in server pool with provider field.
4. Token ledhu -> Julie mini task herself: sign-in or create account
   (own email, OTP from connected email, Yes herself, teach-first
   captcha, required terms only), create deploy token, seal via secure
   key card (keys/save, never chat), setup auto-resumes on token save
   (autoStartServer). Card page vaste STOP + report card-required.
5. Auto-shift: app api_pool is provider-agnostic — Cloudflare quota
   dies -> pool shifts to healthy other-cloud server. Portable node
   /api/chat proxies to first healthy pool server, honest 503 if none.

## Portable node
multicloud/julie-node.mjs — one fetch handler: /api/health,
/api/health-state (real write+readback, honest 503), /api/version,
/api/chat proxy-shift. Static clouds serve health files (labelled
static:true, never claimed as full server).

## Honest limits
- Full Julie (KV/DO state, chat brain, jobs) still Cloudflare-shaped;
  other-cloud node = fallback/health/chat-proxy tier today.
- Railway/Render/Back4app/Appwrite: registry + token seal ready,
  deploy adapter pending (mini route). Vercel/Netlify/GitHub adapters live.
- Julie-herself account/token creation on a new provider: mini task
  wired, real-phone proof pending (same gap as fresh-user Cloudflare).
- Vercel Hobby is personal/non-commercial only.

## Live proof 2026-12-19
- Primary deployed 2026-12-19-multicloud-1 (bindings ok; quota-dead
  health-state honest 503).
- GitHub Pages node live: https://n8n00101-coder.github.io/julie-server-github/api/health-state
  -> ok/state true (static node; deploy via existing connected GitHub
  account — divya-assisted, not Julie-herself token creation).
- Rig multicloud 9/9, chatrouting 75/75, backuporder 7/7, failover 51/51,
  node local 5/5 incl. chat shift primary-dead -> backup-4.
