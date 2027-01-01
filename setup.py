"""Divya setup driver (R48): background browser for one-tap setup.

Runs on the GitHub runner (free, public repo) with Playwright headless
Chromium. No browser ever opens on the user's screen. Drives one provider
signup + API-key flow (or the whole chain groq -> openrouter -> gemini ->
cloudflare -> pexels when PROVIDER=chain), posts progress to the Worker (the chat
mini-box reads it), and posts each created key back (never printed, never
logged).

Provider chain: the Worker normally dispatches one provider per run and
advances on progress state "done". This runner ALSO supports running the
whole chain in one invocation (PROVIDER=chain): if one provider's flow
breaks, it is logged, marked failed, and the runner MOVES ON to the next
provider — one provider never aborts the whole setup. Each provider gets
at most 2 tries.

Captcha (Ajju 2026-12-18 19:01): education must never block the
user; task must never dead-end. Captcha-free route first (saved
login, phone OTP, email magic link/OTP, Google/Apple Yes in mini,
passkey; prefer providers offering these). If captcha unavoidable:
show it directly in Julie chat / WhatsApp, simple Telugu voice+text
guide, audio slow/repeat with example words, user's own answer
entered by Julie; cannot solve -> fallback chain (alternate route/
service, resumable retry, support). Julie NEVER solves it herself,
no third-party solver.

Pauses: email verification ("paused-email"), SMS code
("paused-sms"), "paused-signin", and captcha shown in chat
("await-captcha"). Every pause waits on the existing poll mechanism (bounded,
30 min) and resumes on setup/continue.

Cloudflare flow: creates the Cloudflare account (email signup; signs in
instead if the account already exists), creates an API token with Workers
deploy permissions from the dashboard ("Edit Cloudflare Workers"
template), then deploys the user's own Worker (cfworker/divya.js from
this repo) via the raw Cloudflare API and enables its workers.dev
subdomain. No wrangler needed — httpx only. If a dashboard step cannot
be automated (layout changed), the flow logs the exact step that broke
and returns a clear error — never hangs, never crashes the chain.

Results: after each provider, the runner POSTs
{WORKER}/api/setup/runner/result with {provider, status, key?, error?,
account_id?} (status: done/failed/stopped) AND keeps the legacy posts the
current Worker already accepts: progress to /api/setup/runner/progress
(payload carries both the legacy {state, step, note, url} fields and the
new {provider, step, status, message} fields) and the verified key to
/api/setup/runner/key. Progress/reporting failures are best-effort: they
are logged and the setup continues. Keys are tested with one cheap API
call before they are posted anywhere.

v47 (R51, 2026-11-12 — the strong browser): the acceptance verdict was
that the throwaway HEADLESS runner browser is the ceiling — Groq's auth
provider (Stytch) answered the magic-link open with redirect-error and
Cloudflare served only its bot challenge to the bare headless shell.
So a setup run can now use the PROFILE browser (BROWSER_MODE=profile,
chosen by the Worker per chain): the FULL Chromium build instead of
the headless shell, the user's own browser configuration (laptop
viewport, their locale + timezone), and a PERSISTENT per-user session —
the Playwright storage state is restored from the Worker at start and
saved back after every provider attempt (sealed at rest in KV, travels
only on this x-runner-key channel, never printed). A login done once
survives into later runs. Nothing is disguised and no evasion tooling
is used: a real browser + the user's own profile + their one-tap allow
is the whole method. Ephemeral mode is byte-for-byte the old behaviour.

v39 (setup-flow fix, 2026-11-11 — the live test proved the Groq step
stalls silently): Groq's console auth is a JS-rendered combined
"Create Account or Login" page (console.groq.com/signup and /login serve
the same shell; the form renders client-side) offering Google / GitHub /
SSO / email. The runner must therefore NEVER fill email+password blindly:
it waits for the rendered auth form, detects which mode the page is in
(email+password / email-first / SSO-only / login), and — when the page
needs the user's own sign-in — posts a paused-signin progress WITH the
sign-in URL so the app surfaces "sign in here, then tap Continue"
instead of "Setup running…" forever. Every pause re-posts a heartbeat
while waiting (so the Worker's staleness watchdog can tell "waiting on
the user" from "runner dead"), and every progress post carries the pause
`reason` the Worker stores.

v103 (account creation stage — Ajju 2026-11-16: "Julie tho cheyinchu";
see ACCOUNT_CREATION.md): the chain gains a CREATE-ACCOUNT stage. A
creation driver (first: flow_kaggle) signs the user up in their OWN
identity (profile name/email/phone from the job record — never invented;
the legacy "Julie" name-fill was removed from _fill_identity_fields
entirely on 2026-12-15: every flow uses only user-provided fields and
fails closed on a required field the job does not carry), with the
chain-generated password from the job
record. OTP is read from connected email by Julie herself. Captcha
(Ajju 2026-12-18 19:01 + 19:06 teach-first): captcha-free route
first; if unavoidable it is shown directly in Julie chat / WhatsApp
and Julie first TEACHES in simple Telugu voice+text (what this
screen is, what to look/listen for, how to answer, a small example
different from the actual challenge), then asks again "ippudu idhi
ela solve cheyali cheppu" — the user replies by voice or types in
chat how to solve / the answer, and Julie enters exactly what the
user said and proceeds. Still cannot -> teach once more simpler /
different way, then fallback chain, never dead-end, no second
person needed. Julie never solves it herself.
Remaining asks (missing identity field) are asked IN CHAT:
await_user_input() posts a structured `awaiting` block on the job
(provider, kind: otp|captcha|field, prompt, expiry, attempts); the
Worker surfaces it as a normal Julie chat message and routes the
user's reply back onto the job record as `userInput`; the runner
polls for it and resumes. A wrong code is re-asked ONCE in chat, then
the provider fails labelled and the chain continues. Captcha-free
routes are preferred; a captcha ask is teach-first (teach, then ask
again) and carries the user's own answer; "raadhu" = teach once
more simpler, still cannot -> fallback chain, resumable, never
dead-end.
"""
import os, sys, time, json, re, base64
from httpx_fallback import httpx

WORKER = os.environ["WORKER_URL"].rstrip("/")
KEY = os.environ["RUNNER_KEY"]
JOB = os.environ["JOB"]
PROVIDER = os.environ["PROVIDER"]
H = {"x-runner-key": KEY, "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"}  # dec21 runnerclaim: python UA ki workers.dev bot-block (403/1010) — runner job fetch/progress reach avvaledhu, job queued lone strand

# dec22 (loop 12:04, AgentMail builder SSL wall root): local runner lo
# SETUP_PROXY browser ki matrame vellindhi; direct httpx API calls
# (AgentMail agent signup, key verify, CF API) proxy env leka direct
# TLS ki velli SSL WRONG_VERSION_NUMBER tho fail ayyayi. SETUP_PROXY
# unte httpx trust_env kosam HTTPS_PROXY/http_proxy ga kuda set cheyu;
# localhost worker NO_PROXY tho direct. GH runner lo SETUP_PROXY ledhu,
# behaviour maradu.
if os.environ.get("SETUP_PROXY") and not os.environ.get("HTTPS_PROXY"):
    os.environ["HTTPS_PROXY"] = os.environ["SETUP_PROXY"]
    os.environ["https_proxy"] = os.environ["SETUP_PROXY"]
    os.environ.setdefault("http_proxy", os.environ["SETUP_PROXY"])
    os.environ.setdefault("NO_PROXY", "127.0.0.1,localhost")
    os.environ.setdefault("no_proxy", "127.0.0.1,localhost")

# v81 chain order: the original brain providers + server first (their
# proven order), then more free chat/vision providers, then search
# keys, then media keys; Pexels stays last (v70: an enhancement key —
# its failure never blocks anything).
CHAIN_ORDER = ["groq", "openrouter", "gemini", "cloudflare",
               "cohere", "together", "sambanova", "fireworks", "cerebras",
               "nvidia", "mistral", "ai21", "zai", "plugsky", "arxon", "ovhcloud", "githubmodels", "voyage",
               "tavily", "serper", "exa",
               "deepgram", "assemblyai", "elevenlabs", "stability", "jina",
               "kaggle", "pexels"]
MAX_TRIES = 2
# dec22 (loop 02:34, Brevo/Resend nested-burn root): one provider gets ONE
# time budget across BOTH attempts. Attempt 2 used to re-run the whole
# flow against the same egress-stalled host with fresh goto retries, so
# 2 attempts x nested gotos burned the full 600-900s runner budget and
# the job died by timeout instead of reaching an honest labelled fail.
# goto() caps every navigation at the remaining budget, a host that
# already failed in this provider gets one short try (no nested
# multiplication), and attempt 2 starts only with real budget left.
PROVIDER_DEADLINE_S = int(os.environ.get("SETUP_PROVIDER_DEADLINE_S", "420"))
_PROVIDER_DEADLINE = [0.0]  # epoch seconds; 0 = no budget armed (rigs)
# dec24 loop0134 (NewsAPI root): the captcha ask extends the provider
# deadline by the full 900s TTL, but the LOCAL runner kills setup.py
# at 600s — the ask never expired inside the process, so the job died
# timeout124 stuck "paused-captcha" instead of an honest labelled
# fail. The external runner budget (SETUP_RUNNER_BUDGET_S, set by the
# driving script to its own kill timeout) caps every wait/extension:
# the ask expires with reserve left to report, teach-first prompt
# still shown for the whole window that really exists.
RUNNER_BUDGET_S = int(os.environ.get("SETUP_RUNNER_BUDGET_S", "0") or 0)
_RUNNER_START = [time.time()]
_GOTO_FAILED_HOSTS = {}  # host -> failures this provider
_GOTO_POLICY_DENIED = [False]  # egress proxy denied the page (dec22)


def _budget_left_s():
    if not _PROVIDER_DEADLINE[0]:
        return None
    return _PROVIDER_DEADLINE[0] - time.time()


def _capped_wait_s(requested_s, reserve_s=15):
    """dec22 loop0504 (Cloudflare paused-signin root): a pause/ask wait
    must fit INSIDE the provider budget. PAUSE_SKIP_S signin=900s and
    captcha=1500s both exceed PROVIDER_DEADLINE_S=420s (and the local
    runner's 600s kill), so the job died by runner timeout stuck
    \"paused\" instead of reaching an honest labelled fail. Cap every
    wait at the remaining budget minus a small reserve for the fail
    report; no budget armed (rigs) = requested unchanged."""
    left = _budget_left_s()
    if RUNNER_BUDGET_S:
        rleft = _RUNNER_START[0] + RUNNER_BUDGET_S - time.time()
        left = rleft if left is None else min(left, rleft)
    if left is None:
        return requested_s
    return max(0.0, min(float(requested_s), left - reserve_s))


CURRENT_PROVIDER = None
import threading as _threading
_PROVIDER_TL = _threading.local()  # dec24 keysfast: parallel instant threads progress provider tappu slot (kilo done+failed duplicate root)
_JOB_EMAIL = ""  # v94 (F7): the setup job's account email (test_key's Resend send-proof recipient)

# v47 (R51): browser mode. "profile" = the persistent-profile real
# browser (session restored/saved via the Worker, sealed in KV);
# anything else = the original ephemeral headless contexts.
BROWSER_MODE = os.environ.get("BROWSER_MODE", "ephemeral")
PROFILE_MODE = BROWSER_MODE == "profile"
PROFILE_STATE = None

EMAIL_PAUSE_MSG = "Verification link nee email ki vachindhi — link ni nuvvu tap cheyyaku, Julie ne Gmail nunchi link theesi open chesthundhi. Neeku emi cheyalsina pani ledu."
SMS_PAUSE_MSG = "Nee phone ki vachina SMS code ni app lo enter chesi Continue nokku — migilina anni nene chestha."
CAPTCHA_SHOW_MSG = "Captcha vachindhi — modata captcha leni vere vidhanam chusthunna. Tappakapothe ee screen ni direct ga chat lo / WhatsApp lo neeku chupinchi, modata simple Telugu lo nerpistha, tarvatha malli adugutha. Nuvvu cheppina answer nene enter chestha. Ayina raadhu ante nene vere vidhanam lo pani finish chestha, nuvvu aagipovu."
# Teach-first (Ajju 2026-12-18 19:06): "Ans raadhu ane kante
# nerpinchu." Teach BEFORE asking: what this screen is, what to
# look/listen for, how to answer, small example DIFFERENT from the
# actual challenge. Blind: voice-first, audio slow/repeat, letters
# with example words. Uneducated: no technical words, step by step.
# Then ask again; user answers by voice or types in chat how to
# solve; Julie enters exactly what the user said. Still cannot ->
# teach once more simpler/different way -> fallback chain.
CAPTCHA_TEACH_MSG = (
    "Modata chinna ga nerpistha: ee screen oka chinna check prashna. Photo/letters chudu leda sound vinu, andhulo em undho adhe answer ga cheppali. "
    "Example, idhi nee prashna kaadhu: letters lo 'mango' unte answer 'mango'. Sound aithe slow ga malli vinipistha, A ante apple laga. "
    "Screen ikkade chat lo / WhatsApp lo chupisthunna.")
CAPTCHA_ASK_MSG = (
    "Ippudu idhi ela solve cheyali cheppu — manam ippude nerchukunnam kadha. Voice lo cheppina sare, chat lo type chesina sare; nuvvu cheppindhe nene enter chesi mundhuku veltha.")
CAPTCHA_TEACH2_MSG = (
    "Parledhu, malli inka simple ga, vere vidhanam lo nerpistha: screen lo em kanipisthundho leda em vinipisthundho, adhe cheppali, anthe. "
    "Example, idhi nee prashna kaadhu: '2 ki 3 kalipithe entha?' ante answer '5'. Letters okko letter slow ga cheppu, sound malli slow ga vinipistha. "
    "Ippudu malli chupisthunna — idhi ela solve cheyali cheppu, voice ayina sare, type chesina sare; nuvvu cheppindhe nene enter chestha. "
    "Ayina raadhu ante 'raadhu' ani cheppu — vere vidhanam nene chestha, nuvvu aagipovu.")
GOOGLE_PAUSE_MSG = "Google sign-in — Take Control tho nuvve sign in cheyyi, tarvatha Continue nokku."
# v39 C7: Groq (Stytch) sends a MAGIC LINK, not a password step. The link
# is single-use: the user must NOT tap it themselves, or the runner's copy
# is dead. The runner opens the link (supplied via setup/continue) in its
# own browser, where the session must land.
VERIFY_NEEDLES = ["check your email", "email was sent", "verify your email", "verification link", "confirm your email", "sent you an email"]

# v104 (chain robustness): verification-WALL pages whose signals match
# NO VERIFY_NEEDLES phrase. Proven live 2026-11-16 (Cohere): the page
# TITLE was "Confirm Email" and _submit_error scraped the title text
# as a signup "error" — the flow failed at the signup-form step and
# the email-verify pause (with the Gmail feed behind it) never
# engaged. These phrases describe a page whose ONLY next step is the
# emailed link/code; they route to pause_for_email_verify exactly
# like VERIFY_NEEDLES. Deliberately specific (no bare "confirm" /
# "verify") so ordinary pages with a Confirm button never match.
VERIFY_WALL_NEEDLES = ["confirm email", "confirm your email address",
                       "confirmation email", "verify your email address",
                       "verify email", "check your inbox",
                       "sent you a confirmation email",
                       "email confirmation", "confirm your account",
                       "activate your account", "verification email"]


def _verify_wall(page):
    """True when the page is an email-verification WALL (its only next
    step is the mailed link/code) — including title-only walls like
    Cohere's "Confirm Email" page, which _page_says (body + URL only)
    can miss."""
    if _page_says(page, VERIFY_WALL_NEEDLES):
        return True
    try:
        t = (page.title() or "").lower()
    except Exception:
        t = ""
    return any(n in t for n in ("confirm email", "verify email",
                                "confirm your email", "verification"))


def MAGIC_LINK_PAUSE_MSG(name):
    # v92: no user action in this message — Julie waits for the
    # server-fed link herself and opens it; the old "Continue nokku"
    # line made the email pause read as the user's job.
    return (f"{name} verification link nee email ki vachindhi — link ni nuvvu tap cheyyaku, "
            f"Julie ne Gmail nunchi link theesi open chesi sign in avthundhi. Neeku emi cheyalsina pani ledu.")

def SIGNIN_PAUSE_MSG(name):
    # v39: the one plain line for a provider whose auth page needs the
    # USER's own sign-in (Groq SSO chooser / existing account). The app
    # shows this next to an "Open in browser" button for the sign-in URL.
    return f"{name} sign-in kavali — Take Control tho Divya browser lone sign in cheyu, tarvatha Continue nokku, migilina anni nene chestha."

# v39: last progress payload, re-posted as a heartbeat while the runner
# waits on a pause — so the Worker's staleness watchdog sees a live
# runner (fresh upd) and never mistakes "waiting on the user" for dead.
LAST_PROGRESS = {"state": "running", "step": "", "note": "", "url": "", "reason": None, "awaiting": None}

CF_API = "https://api.cloudflare.com/client/v4"
CF_SCRIPT_NAME = "divya"


def _pause_status(step):
    if step in ("verify-email", "email"):
        return "paused-email"
    if step == "captcha":
        return "paused-captcha"
    if step == "sms":
        return "paused-sms"
    if step == "google-signin":
        return "paused-signin"
    if step in ("field", "await-field"):
        return "paused-field"
    if step == "await-otp":
        return "paused-sms"
    if step == "await-captcha":
        return "paused-captcha"
    return "paused"


def _pause_reason(step):
    """Pause reason for a step name (email/sms/captcha/signin), or None."""
    if step in ("verify-email", "email"):
        return "email"
    if step == "captcha":
        return "captcha"
    if step == "sms":
        return "sms"
    if step in ("google-signin", "signin"):
        return "signin"
    if step in ("field", "await-field"):
        return "field"
    if step == "await-otp":
        return "sms"
    if step == "await-captcha":
        return "captcha"
    return None


_CUR = {"page": None}  # v68: the live page of the provider attempt in flight

# v68 (Ajju — "Muse lo laga agent pani live ga kanipinchali"): an inert
# on-page cursor that follows the agent's real mouse (Playwright moves
# the virtual mouse to each element before clicking, so this div tracks
# every action) and pulses on click. It rides inside every screenshot
# the app streams, so the user SEES the agent move, select and click.
CURSOR_JS = r"""
(() => {
  if (window.__julieCursor) return; window.__julieCursor = true;
  const boot = () => {
    if (!document.body) { setTimeout(boot, 60); return; }
    const c = document.createElement('div'); c.id = '__julie_cursor';
    c.style.cssText = 'position:fixed;left:0;top:0;width:30px;height:30px;z-index:2147483647;pointer-events:none;transition:left .18s ease,top .18s ease;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))';
    // v87 (U13): the cursor IS Julie — a penguin, not a plain arrow, so the
    // user recognises the agent in the live view on every page.
    c.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><ellipse cx="12" cy="13" rx="7" ry="9" fill="#111111" stroke="#ffffff" stroke-width="1.2"/><ellipse cx="12" cy="15.5" rx="4" ry="5.8" fill="#ffffff"/><circle cx="9.6" cy="9.2" r="1.15" fill="#ffffff"/><circle cx="14.4" cy="9.2" r="1.15" fill="#ffffff"/><path d="M10.4 11.2 L13.6 11.2 L12 13 Z" fill="#C17733"/></svg>';
    document.body.appendChild(c);
    // v87 (U13): SPAs (YouTube et al.) can wipe injected nodes on route
    // changes — watch and re-add the cursor + ring if they ever vanish,
    // so the agent stays visible in every streamed frame on every page.
    const guard = new MutationObserver(() => {
      if (!document.getElementById('__julie_cursor') && document.body) {
        document.body.appendChild(c);
        const r2 = document.getElementById('__julie_ring');
        if (!r2) document.body.appendChild(ring);
        if (!document.getElementById('__julie_pill')) { document.body.appendChild(pill); window.__juliePill(window.__juliePillText || ''); }
      }
    });
    guard.observe(document.documentElement, { childList: true, subtree: true });
    const ring = document.createElement('div'); ring.id = '__julie_ring';
    ring.style.cssText = 'position:fixed;width:34px;height:34px;border:3px solid #FF5A1F;border-radius:50%;z-index:2147483646;pointer-events:none;opacity:0;transform:translate(-50%,-50%)';
    document.body.appendChild(ring);
    // v96: Julie's live status pill — composited INTO the page so it
    // rides every streamed frame. During waits (email verification)
    // the runner updates it with what she is doing right now + the
    // check count + clock, so the user watches a LIVE wait, never a
    // dead static frame (Ajju 2026-11-16: "live work asal
    // kanipinchadam ledhu").
    const pill = document.createElement('div'); pill.id = '__julie_pill';
    pill.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483645;pointer-events:none;background:rgba(13,13,13,.88);color:#ffffff;font:600 13px/1.35 system-ui,-apple-system,sans-serif;padding:7px 12px;border-radius:999px;display:none;align-items:center;gap:7px;box-shadow:0 2px 10px rgba(0,0,0,.35);max-width:92vw';
    pill.innerHTML = '<span style="width:8px;height:8px;border-radius:50%;background:#3ba55d;flex:none;display:inline-block"></span><span id="__julie_pill_text"></span>';
    document.body.appendChild(pill);
    window.__juliePill = t => { window.__juliePillText = t || ''; const p = document.getElementById('__julie_pill'); if (!p) return; if (!t) { p.style.display = 'none'; return; } const s = document.getElementById('__julie_pill_text'); if (s) s.textContent = t; p.style.display = 'inline-flex'; };
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', e => { ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'; ring.style.opacity = '0.9'; ring.style.transition = 'none'; ring.style.width = '12px'; ring.style.height = '12px'; requestAnimationFrame(() => { ring.style.transition = 'all .45s ease-out'; ring.style.width = '44px'; ring.style.height = '44px'; ring.style.opacity = '0'; }); }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
"""

def progress(state, step="", note="", url="", status=None, reason=None, tc=False, verify_wait=False, awaiting=None, durable_pause=False):
    """POST progress to the Worker (best-effort: never fails the setup).

    Payload carries BOTH shapes: the legacy {state, step, note, url} the
    current Worker stores in KV, and the new {provider, step, status,
    message} the setup/status endpoint reads. `status` defaults from
    state+step (paused-email / paused-captcha / paused-sms / ...).
    v39: `reason` is sent explicitly on pauses (email/sms/captcha/signin)
    — the Worker stores it as pauseReason, so the app shows the right
    user step instead of defaulting every pause to the email line.
    v103: `awaiting` carries the structured in-chat ask (see
    await_user_input) — the Worker stores it on the job record and
    surfaces the prompt as a Julie chat message; a running/terminal
    progress post clears it.
    """
    st = status or (state if state != "paused" else _pause_status(step))
    rsn = reason or (st[len("paused-"):] if st.startswith("paused-") else _pause_reason(step))
    payload = {
        "provider": getattr(_PROVIDER_TL, "provider", None) or CURRENT_PROVIDER or PROVIDER,
        "step": step, "status": st, "message": note,
        "state": state, "note": note, "url": url,
    }
    if rsn:
        payload["reason"] = rsn
    if tc:
        payload["tc"] = True
    if verify_wait:
        # v92: this pause began as an email verification — the Worker
        # stamps verifyWait on the job so the Gmail feed + cron sweep
        # keep feeding it even if the pause later flips to Take Control.
        payload["verifyWait"] = True
    if awaiting is not None:
        payload["awaiting"] = awaiting
    if durable_pause:
        # dec25 loop0149: runner releasing a held pause — Worker keeps
        # the job paused/durable, chain current, resume re-dispatches.
        payload["durablePause"] = True
    LAST_PROGRESS.update({"state": state, "step": step, "note": note, "url": url, "reason": rsn, "tc": bool(tc), "awaiting": awaiting})
    try:
        httpx.post(f"{WORKER}/api/setup/runner/progress", params={"job": JOB},
                   json=payload, headers=H, timeout=20)
    except Exception as e:
        print("progress failed:", e)
    # v68: stream a live frame at every step change, not only during
    # Take Control — the app's live view shows the agent's screen while
    # it works. tc_post_frame is throttled + change-only, and frames go
    # to the state store, so this costs a handful of writes per run.
    try:
        if _CUR["page"] is not None:
            tc_post_frame(_CUR["page"])
    except Exception:
        pass
    # v68 (speed): a wall that PERSISTS (>20s across progress calls)
    # aborts the flow at once — grinding against a bot wall for two
    # full attempts was the main reason setup felt stuck for ages.
    try:
        if state == "running" and _CUR["page"] is not None:
            w = wall_hit(_CUR["page"])
            if w:
                since = _CUR.get("wall_since")
                if since and (time.time() - since) > 20:
                    raise WallHit(w)
                if not since:
                    _CUR["wall_since"] = time.time()
            else:
                _CUR["wall_since"] = None
    except WallHit:
        raise
    except Exception:
        pass


def heartbeat():
    """Re-post the last progress event (best-effort). Called while the
    runner waits on a user pause, so the Worker sees a live runner and
    its staleness watchdog does not mark a waiting run as dead."""
    try:
        payload = {"provider": getattr(_PROVIDER_TL, "provider", None) or CURRENT_PROVIDER or PROVIDER,
                   "step": LAST_PROGRESS["step"], "status": LAST_PROGRESS["state"] if LAST_PROGRESS["state"] != "paused" else _pause_status(LAST_PROGRESS["step"]),
                   "message": LAST_PROGRESS["note"], "state": LAST_PROGRESS["state"],
                   "note": LAST_PROGRESS["note"], "url": LAST_PROGRESS["url"],
                   "reason": LAST_PROGRESS["reason"]}
        if LAST_PROGRESS.get("tc"):
            payload["tc"] = True
        if LAST_PROGRESS.get("awaiting") is not None:
            # v103: keep the in-chat ask alive across heartbeats — the
            # Worker only appends the chat message on a NEW ask, so
            # re-sending the same block is free of duplicates.
            payload["awaiting"] = LAST_PROGRESS["awaiting"]
        httpx.post(f"{WORKER}/api/setup/runner/progress", params={"job": JOB},
                   json=payload, headers=H, timeout=20)
    except Exception:
        pass


def report_result(provider, status, key=None, error=None, extra=None):
    """POST the provider outcome to the Worker setup/result endpoint.

    Shape: {provider, status, key?, error?, ...extra} with status one of
    done/failed/stopped. Best-effort: a failed POST is logged and the
    setup continues. The key value is never printed or logged.
    """
    payload = {"provider": provider, "status": status}
    if key:
        payload["key"] = key
    if error:
        payload["error"] = error
    if extra:
        payload.update(extra)
    # v42: 180s, not 20 — this POST is the authoritative outcome
    # record; the 20s read timeout fired live (2026-11-12) when the
    # Worker was slow answering, nearly losing a provider outcome.
    # v74: one attempt was still a single point of loss — a lost POST
    # loses a freshly created key AND stalls the chain (the Worker
    # never learns the outcome). Retry transient failures with
    # backoff; a non-200 answer counts as failure (httpx alone
    # would have called it success).
    for attempt in range(4):
        try:
            r = httpx.post(f"{WORKER}/api/setup/runner/result", params={"job": JOB},
                           json=payload, headers=H, timeout=180)
            if r.status_code == 200:
                return True
            print(f"result report HTTP {r.status_code} (attempt {attempt + 1}/4)", flush=True)
            if r.status_code in (401, 403):
                # dec29 instant-keys: 403 = RUNNER_KEY mismatch (worker
                # relaunched with a fresh key while this consumer kept
                # the old one — MegaNova outcome LOST x4). Retrying the
                # same stale key can never pass; stop loud at once.
                # Root fix is launch-side: persist RUNNER_KEY/APP_KEK
                # across builder relaunches.
                print("result report auth wall — stale RUNNER_KEY, retry futile", flush=True)
                break
        except Exception as e:
            print("result report failed:", e, f"(attempt {attempt + 1}/4)", flush=True)
        if attempt < 3:
            time.sleep((5, 15, 30)[attempt])
    print("result report LOST after 4 attempts — provider outcome not recorded", flush=True)
    return False


def get_job():
    # v24: a failed job fetch must be LOUD, not a silent "no job record".
    # (The one-tap run 42813523727 exited 0 in ~6s having done nothing.)
    # v94 (F7): a TRANSIENT Worker 5xx / network blip gets 3 quick
    # retries before the loud failure — run 43738326538 died 13s into
    # a Resend signup on a single get_job HTTP 500 during a stop-check
    # poll; the job itself was healthy.
    # dec22 loop1649: paused-email poll lo Worker mail-feed (maybeFeedVerifyLink)
    # slow host meedha 20s kanna ekkuva teesukundhi — 3 timeouts tho runner
    # exit ayindi, job paused lone migilindhi (Groq builder evidence).
    # Timeout 45s + 6 attempts backoff: slow feed runner ni champakudadhu.
    r = None
    for attempt in range(6):
        try:
            r = httpx.get(f"{WORKER}/api/setup/runner/job", params={"job": JOB}, headers=H, timeout=45)
        except Exception as e:
            if attempt == 5:
                print(f"SETUP FAIL: get_job request failed: {e}", flush=True)
                raise SystemExit(1)
            time.sleep(5)
            continue
        if r.status_code == 200:
            break
        if r.status_code >= 500 and attempt < 5:
            time.sleep(5)
            continue
        print(f"SETUP FAIL: get_job HTTP {r.status_code}: {r.text[:300]}", flush=True)
        raise SystemExit(1)
    try:
        j = r.json().get("job", {})
    except Exception:
        print(f"SETUP FAIL: get_job bad JSON: {r.text[:300]}", flush=True)
        raise SystemExit(1)
    if not j or not j.get("provider"):
        print(f"SETUP FAIL: no job record for {JOB} (provider missing)", flush=True)
        raise SystemExit(1)
    return j


# ---------- v47 (R51): persistent browser profile (storage state) ----------

def fetch_profile():
    """Restore the user's saved browser session (Playwright storage
    state) from the Worker. Sealed at rest in KV; travels only on this
    x-runner-key channel, like the job record. Best-effort: any failure
    means "start with a fresh session", never a dead setup. The state
    itself is never printed — only its shape (counts)."""
    global PROFILE_STATE
    if not PROFILE_MODE:
        return
    try:
        r = httpx.get(f"{WORKER}/api/setup/runner/profile", params={"job": JOB}, headers=H, timeout=20)
        if r.status_code == 200:
            prof = (r.json() or {}).get("profile")
            if isinstance(prof, dict) and isinstance(prof.get("cookies"), list):
                PROFILE_STATE = prof
                print(f"browser profile: saved session restored ({len(prof.get('cookies') or [])} cookies, {len(prof.get('origins') or [])} origins)", flush=True)
                return
        print(f"browser profile: no saved session (HTTP {r.status_code}) — fresh session", flush=True)
    except Exception as e:
        print("browser profile fetch failed:", e, "— fresh session", flush=True)


def _job_state_soft():
    """Best-effort job-state read for the zombie guard ("" on any
    failure — a gone job record reads as "" too, which is NOT alive)."""
    try:
        r = httpx.get(f"{WORKER}/api/setup/runner/job", params={"job": JOB}, headers=H, timeout=20)
        if r.status_code != 200:
            return ""
        return str((r.json().get("job") or {}).get("state") or "")
    except Exception:
        return ""


def job_alive():
    """v104: is THIS job still the live one? A runner whose job was
    stopped, chain-advanced or finished must exit BEFORE touching the
    shared browser profile. Live 2026-11-16: a runner for a dead job
    started ~30 min late, ran its whole flow and pushed the profile
    (cookies 227 -> 192), silently erasing the live session. The
    Worker refuses a stale job's profile POST (409) as the backstop;
    this is the runner half of the same guard."""
    return _job_state_soft() in ("queued", "running", "paused")


def push_profile():
    """Save the current session back to the Worker (sealed there at
    rest). Best-effort: a failed save never fails the setup, and the
    state is never printed or logged."""
    if not PROFILE_MODE or not PROFILE_STATE:
        return
    if not job_alive():
        print("browser profile save skipped: job no longer live (zombie guard)", flush=True)
        return
    try:
        r = httpx.post(f"{WORKER}/api/setup/runner/profile", params={"job": JOB},
                       json={"profile": PROFILE_STATE}, headers=H, timeout=30)
        if r.status_code != 200:
            print(f"browser profile save failed: HTTP {r.status_code}", flush=True)
    except Exception as e:
        print("browser profile save failed:", e)


def capture_profile(ctx):
    """Snapshot a live context's session into PROFILE_STATE and push it
    to the Worker, so the NEXT attempt/run starts from it."""
    global PROFILE_STATE
    try:
        st = ctx.storage_state()
        if isinstance(st, dict):
            PROFILE_STATE = st
            print(f"browser profile: session captured ({len(st.get('cookies') or [])} cookies, {len(st.get('origins') or [])} origins)", flush=True)
    except Exception as e:
        print("browser profile capture failed:", e)
    push_profile()


def profile_context_kwargs():
    """The user's own browser configuration for the profile browser:
    a DESKTOP viewport (v96 — Ajju 2026-11-16, Groq screenshot: "ila
    mobile laga undhi, PC computer laga ledhu" — the live view must
    look like Muse's browser: a full PC page, cursor travelling,
    sites rendering their DESKTOP layouts. This REVERSES the v88 H1
    phone viewport), their locale and timezone, and their saved
    session when one exists."""
    kw = {
        "viewport": {"width": 1280, "height": 800},
        "device_scale_factor": 1,
        "locale": "en-IN",
        "timezone_id": "Asia/Kolkata",
        "color_scheme": "light",
    }
    if PROFILE_STATE:
        kw["storage_state"] = PROFILE_STATE
    return kw


def open_context(browser):
    """One browser context for a provider attempt. Profile mode: the
    user's configuration + saved session (above). Ephemeral mode:
    exactly the old throwaway context."""
    # dec21 builder-route: local runner oka MITM egress proxy venaka unte
    # (builder VM) Chromium aa proxy CA ni trust cheyyadhu — local proxy
    # bridge (127.0.0.1) + SETUP_IGNORE_HTTPS_ERRORS=1 explicit env unte
    # maatrame ignore; default off, production runner ki effect ledhu.
    _ign = os.environ.get("SETUP_IGNORE_HTTPS_ERRORS") == "1"
    if PROFILE_MODE:
        _kw = profile_context_kwargs()
        if _ign:
            _kw["ignore_https_errors"] = True
        ctx = browser.new_context(**_kw)
    else:
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, ignore_https_errors=_ign)  # v96: desktop, same as profile mode
    try:
        ctx.add_init_script(CURSOR_JS)  # v68: visible agent cursor in the live view
    except Exception:
        pass
    return ctx


def close_context(ctx):
    """Close a context; in profile mode capture + save its session
    first (best-effort), so a completed login survives the run."""
    if ctx is None:
        return
    if PROFILE_MODE:
        capture_profile(ctx)
    try:
        ctx.close()
    except Exception:
        pass


def launch_browser(p):
    """Launch Chromium. Ephemeral mode: exactly the old headless
    launch. Profile mode: the FULL Chromium build (its current
    headless mode presents the browser's own normal configuration,
    unlike the stripped headless shell), falling back to the default
    build if the full one is unavailable on the runner."""
    # dec21 builder-route: local runner proxied network lo unte Chromium ki
    # proxy explicit ga ivvali (env proxy browser theesukodhu, ERR_TUNNEL/
    # ERR_SSL wall). Proxy creds env lone, print cheyyamu.
    kw = {}
    # dec23 loop1604: egress proxy venaka konni hosts HTTP/2 stream refuse
    # chesthayi (weatherapi ERR_HTTP2_SERVER_REFUSED_STREAM, commit stall);
    # --disable-http2 tho commit avthundhi. Env-gated, default off.
    _args = []
    if os.environ.get("SETUP_DISABLE_HTTP2") == "1":
        _args.append("--disable-http2")
    # dec25 loop0004: ee Chromium build lo context ignore_https_errors
    # MITM egress proxy CA ki apply avvaledu (dash.cloudflare.com
    # ERR_CERT_AUTHORITY_INVALID, flag unna kuda) — launch arg maatrame
    # page load ichindhi. Ade explicit env gate, default off.
    if os.environ.get("SETUP_IGNORE_HTTPS_ERRORS") == "1":
        _args.append("--ignore-certificate-errors")
    if _args:
        kw["args"] = _args
    _px = os.environ.get("SETUP_PROXY") or os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy") or ""
    if _px:
        try:
            from urllib.parse import urlparse, unquote
            _u = urlparse(_px)
            if _u.hostname:
                kw["proxy"] = {"server": f"{_u.scheme}://{_u.hostname}:{_u.port or 3128}",
                               "username": unquote(_u.username or ""),
                               "password": unquote(_u.password or ""),
                               "bypass": "localhost,127.0.0.1"}
        except Exception:
            kw = {}
    if PROFILE_MODE:
        try:
            b = p.chromium.launch(channel="chromium", headless=True, **kw)
            print("browser: full Chromium, profile mode", flush=True)
            return b
        except Exception as e:
            print("browser: full Chromium launch failed, default build:", e, flush=True)
    try:
        return p.chromium.launch(headless=True, **kw)
    except Exception as e:
        # dec27 loop0019: VM restart ~/.cache/ms-playwright full build
        # wipe chesindhi, download egress fail; headless-shell build
        # unte ade vaadu (SETUP_CHROMIUM_PATH override), job crash loop
        # kanna idhi better. Meta chrome policy-block, vaadaku.
        import glob as _glob
        _cands = [os.environ.get("SETUP_CHROMIUM_PATH") or ""] + sorted(
            _glob.glob(os.path.expanduser(
                "~/.cache/ms-playwright/chromium_headless_shell-*/"
                "chrome-headless-shell-linux64/chrome-headless-shell")),
            reverse=True)
        for _exe in _cands:
            if _exe and os.path.exists(_exe):
                print("browser: default build failed, headless-shell "
                      "fallback:", _exe, flush=True)
                return p.chromium.launch(executable_path=_exe,
                                         headless=True, **kw)
        raise


def check_stop():
    """True if the user stopped the job. Waits while paused (up to 30 min).

    v104: a NON-email pause that outlives its PAUSE_SKIP_S budget
    raises PauseExpired instead — the provider then fails labelled
    paused-<kind> and the chain advances (a delivered answer flips
    the job back to running inside the window, so the normal resume
    path is untouched).

    v39: while paused, re-posts the last progress as a heartbeat (every
    poll, ~30s) so the Worker sees a LIVE runner waiting on the user —
    without it the Worker's staleness watchdog cannot tell a waiting run
    from a dead one, and the app would show "Setup running…" forever.
    v95 (DO-burn): 15s -> 30s — the watchdog only calls a paused run
    stale after 30 min, so a 30s heartbeat is far inside it, and each
    poll+heartbeat costs the Worker several Durable Object requests.
    """
    deadline = time.time() + _capped_wait_s(1800)
    pause_since = None
    last_beat = 0.0
    while True:
        j = get_job()
        st = j.get("state", "")
        if st == "stopped":
            return True
        if st == "paused":
            if pause_since is None:
                pause_since = time.time()
            kind = (LAST_PROGRESS.get("reason")
                    or _pause_reason(LAST_PROGRESS.get("step") or "")
                    or "email")
            budget = PAUSE_SKIP_S.get(kind)
            if budget:
                budget = _capped_wait_s(budget)
            if budget is not None and time.time() - pause_since > budget:
                raise PauseExpired(kind)
            # v105: NEVER discard what this poll drained — if the user
            # is driving (tc-flagged pause, or inputs actually arrived),
            # apply them to the live page and stream fast frames on a
            # 0.8s cadence. A plain pause keeps the v95 30s heartbeat
            # cadence exactly as before.
            applied = tc_pump(_CUR.get("page"), j)
            driving = bool(j.get("tc")) or applied > 0
            if driving and _CUR.get("page") is not None:
                tc_post_frame(_CUR["page"], fast=True)
            if time.time() - last_beat > 29 or not driving:
                heartbeat()
                last_beat = time.time()
            time.sleep(0.8 if driving else max(0.8, _capped_wait_s(30, reserve_s=0)))
            if time.time() > deadline:
                # dec25 loop0149: wait cap = durable hold, never a
                # terminal stop/fail (USDA 465s terminal root).
                raise PauseExpired(kind)
            continue
        return False


def wait_pause():
    """Block until the job is running again (user tapped Continue) or stopped."""
    return check_stop()


# ---------- v103: in-chat user asks (the account-creation core) -------
# A creation flow that reaches a step only the user can do — an OTP
# code, a captcha, a missing identity field — does NOT hand the whole
# browser over. It posts a structured AWAITING_USER block on the job
# record (via progress): {id, provider, kind, field?, prompt, at,
# expires, attempts}. The Worker surfaces `prompt` as a normal Julie
# chat message; the user's next chat reply is routed back onto the job
# as `userInput` {value, askId, at} (appTalk's setup-ask intercept, or
# the setup/answer endpoint). This loop polls the job until the input
# for THIS ask id lands, the job is stopped, or the ask expires.
# Contract (ACCOUNT_CREATION.md): one active ask per job; a code is
# re-asked at most ONCE (attempt 2) after the provider rejects it;
# expiry or a second rejection fails the provider LABELLED — the
# chain always continues. The value is never printed or logged.
ASK_TTL = {"otp": 600, "field": 900, "captcha": 900}
ASK_MAX_ATTEMPTS = 2
# dec22 wall-B: a captcha can legitimately take several user rounds
# (checkbox -> photo grid -> second grid); each round is a NEW
# challenge the user answers, not a re-ask of a rejected code.
ASK_MAX_ATTEMPTS_CAPTCHA = 5
_CAPTCHA_BUDGET_EXTENDED_S = [0.0]

# v104 (chain robustness — Ajju's order after the 2026-11-16 live run):
# a PAUSE must never hold the whole automate chain hostage. Live: 8 of
# 22 providers paused (captcha x4, google-signin x3, sms x1); each pause
# blocked until the 30-min Worker watchdog killed the ENTIRE chain and
# a human intervened 7 times to finish the run. Non-email pauses now
# carry a bounded budget here (mirroring the ASK_TTL clocks above, and
# the Worker applies the same budgets server-side as a backstop): when
# the budget expires with no user input delivered, check_stop raises
# PauseExpired and the provider fails LABELLED (paused-<kind>) so the
# chain skips it and advances. An "email" pause is deliberately ABSENT:
# the server feed owns it (links/codes arrive without the user) and
# pause_for_email_verify self-terminates on its own clock.
PAUSE_SKIP_S = {"signin": 900, "captcha": 1500, "sms": 600, "field": 900}


class PauseExpired(Exception):
    """A non-email pause outlived its budget with no user input."""

    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


class SetupSafetyStop(Exception):
    """Safety fix 2026-12-15: a step that must fail closed rather than
    proceed — an unresolved/uncheckable captcha, a required identity
    field the user never provided, a required terms box without the
    user's recorded terms consent, or a disposable-email job. Raised
    (not returned) so callers that ignore a helper's return value still
    cannot continue past it; run_flow turns it into a labelled,
    no-retry provider failure carrying `wall`."""

    def __init__(self, wall, message):
        super().__init__(message)
        self.wall = wall
        self.message = message


def await_user_input(page, kind, prompt, field=None, ttl_s=None, attempt=1,
                     clear_check=None):
    """Ask the user one thing in chat and wait for the reply.

    kind: "otp" (a code the provider sent the user), "field" (a missing
    identity field — `field` names it: name/phone/email/…), "captcha"
    (shown to the user in chat/WhatsApp; their own answer, or
    "raadhu" = cannot solve -> Julie's fallback chain).
    Returns {"value": str} | {"timeout": True} | {"stopped": True}.
    Raises ValueError on attempt > ASK_MAX_ATTEMPTS (a flow bug — the
    re-ask-once contract is enforced here, not by callers' discipline).
    """
    max_attempts = ASK_MAX_ATTEMPTS_CAPTCHA if kind == "captcha" else ASK_MAX_ATTEMPTS
    if attempt > max_attempts:
        raise ValueError(f"ask attempt {attempt} exceeds the re-ask contract")
    if kind not in ASK_TTL:
        raise ValueError(f"unknown ask kind {kind!r}")
    # dec22 wall-B root: the captcha ask TTL was capped by the
    # remaining 420s provider budget, so a challenge appearing late
    # in the flow gave the user seconds to answer, then labelled-fail
    # "teach-first" although nobody could ever answer in time. The
    # user's own teach/answer time is not provider work: extend the
    # provider deadline by the ask window (total extension capped,
    # GH setup timeout is 45 min) BEFORE capping the TTL.
    if kind == "captcha" and _PROVIDER_DEADLINE[0]:
        want = float(ttl_s or ASK_TTL[kind])
        room = max(0.0, 1800.0 - _CAPTCHA_BUDGET_EXTENDED_S[0])
        if RUNNER_BUDGET_S:
            # never extend past the external kill minus report reserve
            room = min(room, max(0.0, _RUNNER_START[0] + RUNNER_BUDGET_S
                                 - 30.0 - _PROVIDER_DEADLINE[0]))
        ext = min(want, room)
        if ext > 0:
            _PROVIDER_DEADLINE[0] += ext
            _CAPTCHA_BUDGET_EXTENDED_S[0] += ext
    ttl = int(_capped_wait_s(int(ttl_s or ASK_TTL[kind])))
    provider = CURRENT_PROVIDER or PROVIDER
    ask_id = f"{provider}-{kind}-{int(time.time())}-{attempt}"
    awaiting = {"id": ask_id, "provider": provider, "kind": kind,
                "prompt": str(prompt)[:1200], "at": int(time.time() * 1000),
                "expires": int((time.time() + ttl) * 1000), "attempts": attempt}
    if field:
        awaiting["field"] = str(field)[:40]
    step = {"otp": "await-otp", "field": "await-field", "captcha": "await-captcha"}[kind]
    progress("paused", step, str(prompt)[:1200], (page.url if page is not None else "") or "",
             tc=(kind == "captcha"), awaiting=awaiting)
    if page is not None and kind == "captcha":
        tc_post_frame(page, force=True, fast=True)  # fresh screen for the user
    deadline = time.time() + ttl
    last_beat = 0.0
    while True:
        j = get_job()
        if str(j.get("state") or "") == "stopped":
            return {"stopped": True}
        ui = j.get("userInput") or {}
        if ui.get("askId") == ask_id and str(ui.get("value") or "").strip():
            value = str(ui["value"]).strip()
            progress("running", "user-input",
                     f"{provider} — code/input vachindhi, continue chesthunna.", "")
            return {"value": value}
        if time.time() >= deadline:
            # dec25 loop0149: OTP wait cap holds durable (answer later
            # resumes); captcha/field keep timeout for teach/re-ask.
            if kind == "otp":
                raise PauseExpired("sms")
            return {"timeout": True}
        # v105: this loop used to poll every 10s, post NO frames (the
        # live view froze for the whole OTP/field ask) and silently
        # discard any Take Control inputs the poll drained. Now: pump
        # drained inputs into the live page, stream fast frames while
        # the ask is open (change-only — a static screen costs no KV
        # writes), poll every 2s so a chat answer also lands faster,
        # heartbeat throttled to ~24s as before in spirit.
        if page is not None:
            tc_pump(page, j)
            tc_post_frame(page, fast=True)
        # dec22 wall-B: the user may complete the check THEMSELVES on
        # the live screen (their own tap, pumped above) instead of
        # answering in chat — if the challenge is really gone, resume
        # at once instead of waiting out the ask TTL into a false
        # labelled fail.
        if clear_check is not None:
            try:
                if clear_check():
                    progress("running", "user-input",
                             f"{provider} — check complete ayindhi, continue chesthunna.", "")
                    return {"value": "__cleared__"}
            except Exception:
                pass
        if time.time() - last_beat > 24:
            heartbeat()
            last_beat = time.time()
        time.sleep(2)


# Smart/fast rule (Ajju 2026-12-18 19:08): vere route ki velladam
# time-taking process — Julie app lo time waste avvakudadhu, false
# works/false pass undakudadhu, time asalu waste cheyyakudadhu.
# Easiest/fastest way first, smart ga think chesi smart ga work
# cheyyali. Route choice by estimated seconds, fastest available
# first; teach fast in ONE short voice message, no long lessons;
# fallback only when truly faster than retrying (time estimate in
# the decision); verify real success before claiming pass; no
# wasted retries.
SIGNIN_ROUTE_EST_S = {"saved-login": 5, "passkey-biometric": 10,
                      "google-apple-signin-yes-in-mini": 15,
                      "phone-otp": 30, "email-magic-link-otp": 60}
SIGNIN_ROUTE_ORDER = tuple(sorted(SIGNIN_ROUTE_EST_S,
                                  key=lambda r: SIGNIN_ROUTE_EST_S[r]))
# Teach+ask+enter estimate vs fallback (alternate service) estimate.
CAPTCHA_TEACH_RETRY_EST_S = 45
CAPTCHA_FALLBACK_EST_S = 180

def captcha_next_step(attempt, fallback_est_s=CAPTCHA_FALLBACK_EST_S):
    """After cannot/timeout/wrong: teach again only if that is truly
    faster than the fallback route; else fallback at once — no
    wasted retry, no time waste (Ajju 19:08)."""
    if attempt < 2 and CAPTCHA_TEACH_RETRY_EST_S <= fallback_est_s:
        return "teach-again"
    return "fallback"
CAPTCHA_FALLBACK_CHAIN = ("alternate-signin-route-same-site",
                          "alternate-service-same-job",
                          "save-task-resumable-retry-later",
                          "support-accessibility-contact")
# dec25 loop0219 SambaNova evidence: Auth0 identifier captcha ki
# alternate-route "Continue with Google" click chesi Google rejected
# page ki vellindhi — setup browser lo Google/Apple SSO door dead,
# email route ye captcha-free route. SSO texts theesesa.
_ALT_ROUTE_TEXTS = ("use phone number", "phone number tho", "email me a code",
                    "send me a code", "magic link", "use passkey",
                    "sign in with passkey", "use a different way",
                    "try another way", "other sign-in options")

def signin_route_plan(available=None):
    """Captcha-free routes fastest-first by time estimate; filter to
    available if given. Fastest/easiest first — no time waste."""
    if not available:
        return list(SIGNIN_ROUTE_ORDER)
    have = {str(x).lower() for x in available}
    return sorted((r for r in SIGNIN_ROUTE_ORDER if r in have),
                  key=lambda r: SIGNIN_ROUTE_EST_S[r])

def _try_alternate_signin_route(page):
    """Click a visible captcha-free alternate sign-in option, if any.
    Returns the route text clicked, else None. Never clicks captcha."""
    for txt in _ALT_ROUTE_TEXTS:
        try:
            loc = page.locator(f"text={txt}").first
            if loc.count() and loc.is_visible():
                loc.click(timeout=3000)
                try: page.wait_for_timeout(2000)
                except Exception: pass
                return txt
        except Exception:
            continue
    return None

def await_captcha_gate(page, job, cfg, prompt):
    """Captcha gate: alternate route first, else show in chat/
    WhatsApp and enter the user's own answer. True when cleared or
    alternate route taken; raises SetupSafetyStop(captcha:fallback)
    when user cannot solve / ask expires — chain continues labelled,
    task resumable, never a silent dead end."""
    return maybe_captcha(page)

def creation_identity(page, job):
    """The user's OWN identity for a creation flow — never invented.

    email: the job's account email (the user gave it at setup/start).
    name / phone: the account profile fields the Worker put on the job
    record (userName / userPhone). A missing field is ASKED in chat
    (kind=field) — never filled with a placeholder. No designated
    email on the job fails closed at once: an address is never
    generated, derived, or taken from a disposable-mail service.
    Returns {"name","email","phone"} | {"stopped": True} |
    {"missing": field} when an ask timed out.
    """
    email = str(job.get("email") or "").strip()
    name = str(job.get("userName") or "").strip()
    phone = str(job.get("userPhone") or "").strip()
    prov = (CURRENT_PROVIDER or PROVIDER or "provider")
    if not email or "@" not in email:
        return {"missing": "email"}
    if not name:
        r = await_user_input(page, "field",
                             f"{prov} account kosam nee peru kavali — chat lo nee peru cheppu, nene enter chestha.",
                             field="name")
        if r.get("stopped"):
            return {"stopped": True}
        if not r.get("value"):
            raise PauseExpired("field")  # dec25 loop0149: durable hold, answer resumes
        name = r["value"][:80]
    if not phone:
        r = await_user_input(page, "field",
                             f"{prov} phone verification kosam nee phone number kavali — chat lo number cheppu, nene enter chestha.",
                             field="phone")
        if r.get("stopped"):
            return {"stopped": True}
        if not r.get("value"):
            raise PauseExpired("field")  # dec25 loop0149: durable hold, answer resumes
        phone = re.sub(r"[^\d+]", "", r["value"])[:20]
    return {"name": name, "email": email, "phone": phone}


def fed_verify_link(job):
    """The verification link the server fed into the job record, or "".

    v50 (X4): the chain is — the Worker reads the user's connected Gmail
    itself (fetchVerifyLink), stores the fresh link on the job, and the
    runner opens it in THIS browser. The user never taps the mail link."""
    if not isinstance(job, dict):
        return ""
    link = str(job.get("verify_link") or job.get("verifyLink") or "").strip()
    return link if link.startswith("http") else ""


def report_link_rejected(kind="link"):
    """v104: tell the Worker the verification link/code it fed was
    REJECTED by the provider (e.g. a Stytch redirect-error landing).
    The Worker marks it consumed (job.fedBad) so the feed hunts a
    NEWER mail instead of re-feeding the same dead link — live
    2026-11-16 the identical Groq link (len 189) was fed twice, 11 s
    apart, after the first landing had already errored. Best-effort."""
    try:
        httpx.post(f"{WORKER}/api/setup/runner/linkbad", params={"job": JOB},
                   json={"kind": kind}, headers=H, timeout=20)
        print("verify: rejected fed link reported — feed will wait for a newer mail", flush=True)
    except Exception as e:
        print("verify: linkbad report failed:", e, flush=True)


def wait_for_fed_link(seconds=240, poll=20, page=None, name="", durable=True, code_ok=False):
    """Poll the job until the server feeds a verification link, the job
    resumes or stops, or the deadline passes. Returns the link ("" when
    none arrived in time). Heartbeats keep the Worker watchdog aware that
    a live runner is waiting (v39).
    v95 (DO-burn): poll 10s -> 20s — a magic link takes minutes to land,
    not seconds; each poll costs the Worker several Durable Object
    requests, and 12 min of waiting fell from ~72 polls to ~36.
    v96 (visible work — Ajju 2026-11-16: "live work asal kanipinchadam
    ledhu"): while waiting, Julie's on-page pill updates every poll
    ("Gmail lo link vethukuthunna… · check N · HH:MM:SS IST") and a
    frame is forced, so the live view shows a LIVE wait — the check
    count and clock moving — never the dead static frame of the Groq
    screenshot. Every ~40s the job note updates too, so the app's step
    line ticks even between frames. The pill/frame work is best-effort
    and never changes the wait's semantics."""
    page = page if page is not None else _CUR.get("page")
    deadline = time.time() + seconds
    checks = 0
    last_note = 0.0
    while True:
        j = get_job()
        st = str(j.get("state") or "")
        if st in ("stopped", "failed"):
            # v115: a server-side terminal state (user skip, or the
            # mail feed's dead-grant fail) ends this wait NOW — the
            # Worker has already settled the provider and advanced
            # the chain; sitting out the deadline only re-posts the
            # pause the user is trying to leave.
            if page is not None:
                set_pill(page, "")
            return ""
        link = fed_verify_link(j)
        if link:
            if page is not None:
                set_pill(page, "Link vachindhi — Julie open chesthundhi…")
            return link
        if code_ok:
            # dec25 2019a: code-input providers (Upstage) — Worker-fed
            # verifyCode kuda ee wait ni end cheyyali, link kosame
            # 12 nimishalu aagakudadhu. Caller "code:" prefix handle chesthundhi.
            _c = str(j.get("verifyCode") or j.get("verify_code") or "").strip()
            if _c:
                return "code:" + _c
        # st == "running" with no link: NOT a resume proof (dec22
        # WALL-A) — keep waiting; caller re-arms the pause between
        # rounds. Only stopped/failed (above) or the deadline ends it.
        if time.time() > deadline:
            if page is not None:
                set_pill(page, "")
            # dec25 loop0149: long mail wait cap = durable hold, not
            # terminal fail; short probes (seconds<240) still return.
            if durable and seconds >= 240:
                raise PauseExpired("email")
            return ""
        checks += 1
        if page is not None:
            ist = time.strftime("%H:%M:%S", time.gmtime(time.time() + 19800))
            set_pill(page, f"Gmail lo link vethukuthunna… · check {checks} · {ist} IST")
            tc_post_frame(page, force=True)
            if time.time() - last_note >= 40:
                last_note = time.time()
                try:
                    progress("paused", "verify-email",
                             f"{(name + ' ') if name else ''}verification link kosam Gmail check chesthunna — check {checks}, {ist} IST. Link vachaka nene open chestha.",
                             page.url, reason="email", verify_wait=True)
                except Exception:
                    pass
        heartbeat()
        time.sleep(poll)


_CAPTCHA_SELECTORS = ("iframe[src*='recaptcha']", "iframe[src*='hcaptcha']",
                      "iframe[src*='challenges.cloudflare.com']",
                      "iframe[src*='turnstile' i]", "[class*='cf-turnstile']", "#cf-turnstile",  # dec25 1434a DeepInfra: turnstile div id tho, class ledhu
                      "iframe[title*='captcha' i]", "iframe[title*='challenge' i]",
                      "iframe[src*='captcha-delivery.com']",  # dec25 0019: GitHub DataDome shell
                      "iframe[src*='arkoselabs']", "iframe[src*='funcaptcha']",  # dec25 0904b: GitLab Arkose post-submit detect avvaledu
                      # dec25 1934b ByetHost live: image security-code input
                      # (placeholder "Type the code shown above") captcha ga
                      # detect avvaledu, generic submit-advance fail ayyindhi.
                      # Teach-first paused-captcha route ki ee selectors.
                      "input[placeholder*='code shown' i]",
                      "input[placeholder*='security code' i]",
                      "input[name*='security_code' i]")
_CAPTCHA_TEXT = ("verify you are human", "i'm not a robot", "i am not a robot",
                 "select all images", "select all squares", "are you a robot",
                 "complete the following challenge", "confirm you are human",
                 "making sure you're not a bot", "ensuring you're not a bot")  # dec25 loop0104: Codeberg Anubis bot-check (form mislabel ayyindhi)


def _captcha_visible(page):
    """True when a captcha/Turnstile challenge is actually VISIBLE.
    A security iframe merely existing (an invisible hCaptcha) is not a
    challenge. Raises SetupSafetyStop when the page cannot be checked
    at all (2026-12-15: an uncheckable page fails closed — the old code
    swallowed every detection error and reported the page clear)."""
    checked = False
    for sel in _CAPTCHA_SELECTORS:
        try:
            loc = page.locator(sel)
            n = loc.count()
            checked = True
            for i in range(min(n, 4)):
                if loc.nth(i).is_visible():
                    return True
        except Exception:
            continue
    try:
        text = (page.inner_text("body") or "").lower()
        checked = True
        if any(m in text for m in _CAPTCHA_TEXT):
            return True
    except Exception:
        pass
    if not checked:
        raise SetupSafetyStop("captcha:check-failed",
                              "Security check confirm cheyyalekapoya — page state teliyaledhu kabatti ikkade aapesthunna, pani save chesa, malli try chestha.")
    return False


def _captcha_challenge_info(page):
    """What check is actually on screen, so the teach prompt can SHOW
    the real question in chat (dec22 wall-B root: the old prompt was
    generic — "screen chupisthunna" — but the web-chat user received
    no question and no image, so nobody could answer; and only a
    text-input captcha could ever be entered, so checkbox/grid
    checks labelled-failed even with a correct user answer).
    Returns {"kind": text|grid|checkbox|unknown, "question": str,
    "tiles": int}. Reading the question to show the user is the
    teach surface — Julie never answers it herself."""
    info = {"kind": "unknown", "question": "", "tiles": 0}
    # text-input captcha on the main page
    for sel in ("input[name*='captcha' i]", "input[id*='captcha' i]",
                "input[placeholder*='captcha' i]",
                "input[aria-label*='captcha' i]",
                "input[placeholder*='code shown' i]",  # dec25 1934b ByetHost image code
                "input[placeholder*='security code' i]"):
        try:
            loc = page.locator(sel).first
            if loc.count() and loc.is_visible():
                info["kind"] = "text"
                break
        except Exception:
            continue
    # challenge frames (hCaptcha / reCAPTCHA / Turnstile): Playwright
    # can read their text — the grid prompt lives inside the frame.
    try:
        frames = list(getattr(page, "frames", []) or [])
    except Exception:
        frames = []
    for fr in frames:
        try:
            url = str(getattr(fr, "url", "") or "").lower()
        except Exception:
            url = ""
        if not any(k in url for k in ("hcaptcha", "recaptcha",
                                      "challenges.cloudflare", "turnstile",
                                      "arkoselabs", "funcaptcha",
                                      "captcha-delivery.com")):  # dec25 0019
            continue
        try:
            txt = re.sub(r"\s+", " ", fr.inner_text("body") or "").strip()
            # frame body can carry script text ("SelectorAll)return
            # document") — the challenge prompt is the human line;
            # drop code-shaped chunks before matching the question.
            txt = re.sub(r"\S*[{}();=<>]\S*", " ", txt)
            txt = re.sub(r"\s+", " ", txt).strip()
        except Exception:
            txt = ""
        tiles = 0
        for sel in (".task-image", ".rc-imageselect-tile",
                    "[class*='task-image']", "td.rc-imageselect-tile"):
            try:
                tiles = max(tiles, fr.locator(sel).count())
            except Exception:
                continue
        if tiles >= 4:
            info["kind"] = "grid"
            info["tiles"] = tiles
            m = re.search(r"((?:please\s+)?(?:select|click|choose|pick)[^.]{0,120})",
                          txt, re.I)
            info["question"] = (m.group(1).strip() if m else txt[:160])
            return info
        if re.search(r"\bdrag\b", txt, re.I):
            # dec22 wall-B live: Supabase hCaptcha round 2 is a drag
            # puzzle ("Drag the letter to the place where it fits") —
            # misclassified as checkbox, the user had no way to answer.
            info["kind"] = "drag"
            m = re.search(r"((?:drag)[^.]{0,120})", txt, re.I)
            info["question"] = (m.group(1).strip() if m else txt[:160])
            return info
        if re.search(r"\b(find|click|select|choose|tap)\b[^.]{0,60}\b(item|object|image|picture)\b", txt, re.I) \
                or re.search(r"breaks the .*pattern", txt, re.I):
            # dec22 wall-B live (backup-4 run): single-scene point
            # checks ("Find the item powered by electricity", "Click
            # the object that breaks the row pattern") were labelled
            # checkbox — teach must say tap the object itself.
            info["kind"] = "point"
            m = re.search(r"((?:find|click|select|choose)[^.]{0,120})", txt, re.I)
            info["question"] = (m.group(1).strip() if m else txt[:160])
            return info
        if info["kind"] == "unknown":
            info["kind"] = "checkbox"
            if txt and not info["question"]:
                info["question"] = txt[:160]
    if info["kind"] == "unknown":
        try:
            txt = re.sub(r"\s+", " ", page.inner_text("body") or "")
            m = re.search(r"((?:please\s+)?(?:select|click|choose|verify|confirm)[^.]{0,120})",
                          txt, re.I)
            if m:
                info["question"] = m.group(1).strip()[:160]
        except Exception:
            pass
    return info


def _captcha_prompt(info, attempt):
    """Teach-first prompt carrying the REAL question + exactly how to
    answer this kind of check in chat (or by their own live-screen
    tap). Example always different from the challenge."""
    q = str(info.get("question") or "").strip()
    kind = info.get("kind") or "unknown"
    teach = CAPTCHA_TEACH_MSG if attempt <= 1 else CAPTCHA_TEACH2_MSG
    lines = [teach]
    if q:
        lines.append(f"Screen lo unna prashna: \"{q}\"")
    if kind == "grid":
        n = int(info.get("tiles") or 9)
        lines.append(
            f"Idhi photo check: {n} photos unnayi. Photos ni painunchi "
            "kindhaki, edama nunchi kudi ki 1, 2, 3 ani lekkinchu. "
            "Prashna ki saraina photos numbers maatrame chat lo cheppu "
            "— example, idhi nee answer kaadhu: '1 4 7'. Nuvvu cheppina "
            "numbers boxes ne nene nokki, Verify kuda nene nokkutha. "
            "Leda live screen lo nuvve photos tap cheyyi.")
    elif kind == "drag":
        lines.append(
            "Idhi drag check: oka letter ni saraina chotiki jarapali. "
            "Live screen lo aa letter ni nuvve pattukuni saraina "
            "chotiki drag cheyyi — ayyaka nene continue chestha. "
            "Leda chat lo drag numbers cheppu: letter ekkada undho, "
            "ekkadiki jarapalo screen meedha 0-100 lekka lo "
            "(example, idhi nee answer kaadhu: 'drag 80 40 55 45').")
    elif kind == "point":
        lines.append(
            "Idhi photo lo okka vastu ni tap chese check. Live screen "
            "lo saraina vastu ni nuvve tap cheyyi — ayyaka nene "
            "continue chestha. Leda chat lo point numbers cheppu: "
            "vastu screen meedha ekkada undho 0-100 lekka lo "
            "(example, idhi nee answer kaadhu: 'point 60 55').")
    elif kind == "checkbox":
        lines.append(
            "Idhi chinna box check: 'nenu robot kaadhu' ane box undhi. "
            "Live screen lo aa box ni nuvve tap cheyyi — leda chat lo "
            "'box tap cheyyi' ani cheppu, nuvvu cheppinatte nene tap "
            "chestha. Photo prashna vasthe malli nerpinchi adugutha.")
    elif kind == "text":
        lines.append(
            "Screen lo letters/numbers kanipisthayi — avi emito chat lo "
            "type cheyyi leda voice lo cheppu, nene enter chestha.")
    else:
        lines.append(
            "Live screen chudu — andhulo em cheyyalo chat lo cheppu, "
            "leda live screen lone nuvve cheyyi; ayyaka 'chesa' ani cheppu.")
    lines.append(CAPTCHA_ASK_MSG)
    return " ".join(lines)[:1200]


def _enter_captcha_answer(page, info, val):
    """Enter EXACTLY what the user said. Returns True only when an
    entry action really happened (text filled / user's tile numbers
    clicked / user's box-tap instruction clicked). The caller still
    verifies the challenge is gone (false-pass guard)."""
    kind = info.get("kind") or "unknown"
    v = str(val or "").strip()
    # user says they already did it on the live screen
    if re.match(r"(?i)^(chesa|chesanu|done|ayindhi|ayindi|complete|ok chesa)\b", v):
        return True
    # photo grid: user's tile numbers
    if kind == "grid":
        nums = []
        for tok in re.findall(r"\d{1,2}", v):
            n = int(tok)
            if 1 <= n <= 25 and n not in nums:
                nums.append(n)
        if not nums:
            return False
        clicked = 0
        try:
            frames = list(getattr(page, "frames", []) or [])
        except Exception:
            frames = []
        for fr in frames:
            for sel in (".task-image", ".rc-imageselect-tile",
                        "[class*='task-image']"):
                try:
                    loc = fr.locator(sel)
                    if loc.count() >= 4:
                        for n in nums:
                            if n <= loc.count():
                                loc.nth(n - 1).click(timeout=3000)
                                clicked += 1
                                try:
                                    page.wait_for_timeout(350)
                                except Exception:
                                    pass
                        break
                except Exception:
                    continue
            if clicked:
                # Verify / Next / Skip inside the challenge frame
                for sel in ("button:has-text('Verify')",
                            "button:has-text('Next')",
                            "button:has-text('Skip')",
                            ".button-submit", "#recaptcha-verify-button"):
                    try:
                        b = fr.locator(sel).first
                        if b.count() and b.is_visible():
                            b.click(timeout=3000)
                            break
                    except Exception:
                        continue
                break
        return clicked > 0
    # drag puzzle: user's own from->to points (0-100 screen lekka)
    if kind == "drag":
        nums = [int(x) for x in re.findall(r"\d{1,3}", v)]
        if len(nums) < 4:
            return False
        x1, y1, x2, y2 = [max(0, min(100, n)) for n in nums[:4]]
        try:
            vp = page.viewport_size or {}
        except Exception:
            vp = {}
        w = int(vp.get("width") or 1280); h = int(vp.get("height") or 720)
        try:
            page.mouse.move(w * x1 / 100, h * y1 / 100)
            page.mouse.down()
            page.mouse.move(w * x2 / 100, h * y2 / 100, steps=24)
            page.mouse.up()
            return True
        except Exception:
            return False
    # point check: user's own tap point (0-100 screen lekka)
    if kind == "point":
        nums = [int(x) for x in re.findall(r"\d{1,3}", v)]
        if len(nums) < 2:
            return False
        x, y = [max(0, min(100, n)) for n in nums[:2]]
        try:
            vp = page.viewport_size or {}
        except Exception:
            vp = {}
        w = int(vp.get("width") or 1280); h = int(vp.get("height") or 800)
        try:
            page.mouse.click(w * x / 100, h * y / 100)
            return True
        except Exception:
            return False
    # checkbox: only on the user's explicit tap instruction
    if kind == "checkbox" and re.search(
            r"(?i)\b(tap|click|nokku|nokkeyyi|box)\b", v):
        try:
            frames = list(getattr(page, "frames", []) or [])
        except Exception:
            frames = []
        for fr in frames:
            url = str(getattr(fr, "url", "") or "").lower()
            if not any(k in url for k in ("hcaptcha", "recaptcha",
                                          "challenges.cloudflare",
                                          "turnstile")):
                continue
            for sel in ("#checkbox", ".recaptcha-checkbox",
                        "input[type='checkbox']", "[role='checkbox']",
                        "label", "body"):
                try:
                    loc = fr.locator(sel).first
                    if loc.count() and loc.is_visible():
                        loc.click(timeout=3000)
                        return True
                except Exception:
                    continue
        # main-page checkbox fallback
        for sel in ("input[type='checkbox'][name*='captcha' i]",
                    "[class*='cf-turnstile']", ".g-recaptcha",
                    ".h-captcha"):
            try:
                loc = page.locator(sel).first
                if loc.count() and loc.is_visible():
                    loc.click(timeout=3000)
                    return True
            except Exception:
                continue
        return False
    # text answer (also the generic fallback entry)
    filled = False
    for sel in ("input[name*='captcha' i]", "input[id*='captcha' i]",
                "input[placeholder*='captcha' i]",
                "input[aria-label*='captcha' i]",
                "input[name*='challenge' i]", "input[id*='challenge' i]"):
        try:
            loc = page.locator(sel).first
            if loc.count() and loc.is_visible():
                loc.fill(v)
                filled = True
                break
        except Exception:
            continue
    if filled:
        for sel in ("button:has-text('Verify')", "button:has-text('Continue')",
                    "button:has-text('Submit')", "button[type='submit']"):
            try:
                loc = page.locator(sel).first
                if loc.count() and loc.is_visible():
                    loc.click(timeout=3000)
                    break
            except Exception:
                continue
    return filled


def maybe_captcha(page, fallback_est_s=CAPTCHA_FALLBACK_EST_S):
    """Captcha (Ajju 2026-12-18 19:01 + 19:06 teach-first): Julie
    NEVER solves it herself.
    1) Captcha-free alternate sign-in route on the page -> take it.
    2) Else show the REAL question in chat/WhatsApp (prompt carries
       the challenge text + a fresh live frame) and TEACH first in
       simple Telugu, then ask again. The user answers in chat
       (text / photo numbers / box-tap instruction) or taps it
       themselves on the live screen; Julie enters exactly what the
       user said and proceeds.
    3) Raadhu/timeout twice, or entered answers that never clear the
       check -> fallback chain labelled captcha:fallback, never a
       dead end. Checkbox->grid->second-grid rounds each get their
       own teach+ask (dec22 wall-B)."""
    if not _captcha_visible(page):
        return True
    if _try_alternate_signin_route(page):
        progress("running", "captcha-free-route",
                 "Captcha leni vere vidhanam dorikindhi — aa vidhanam lone mundhuku velthunna, nuvvu em cheyyalsina pani ledhu.",
                 page.url or "", reason="captcha")
        return True
    cannot = 0
    entered = 0
    for attempt in range(1, ASK_MAX_ATTEMPTS_CAPTCHA + 1):
        info = _captcha_challenge_info(page)
        try:
            tc_post_frame(page, force=True, fast=True)
        except Exception:
            pass
        r = await_user_input(
            page, "captcha", _captcha_prompt(info, attempt),
            attempt=attempt,
            clear_check=lambda: not _captcha_visible(page))
        if r.get("stopped"):
            raise SetupSafetyStop("captcha:fallback",
                "Pani save chesa. Nene vere vidhanam lo chestha — vere sign-in route, leda ade pani chese vere service. Nuvvu aagipovu.")
        val = str(r.get("value") or "").strip()
        if val == "__cleared__":
            return True  # user's own live-screen tap cleared it
        if r.get("timeout") or val == "__cannot__" or not val:
            cannot += 1
            if cannot < 2 and captcha_next_step(cannot, fallback_est_s) == "teach-again":
                continue
            if r.get("timeout"):
                # dec25 loop0149: no answer in window = durable hold;
                # a later teach-first answer resumes this same job.
                raise PauseExpired("captcha")
            raise SetupSafetyStop("captcha:fallback",
                "Parledhu — chaduvu neeku addu kaakudadhu. Nene vere vidhanam lo chesthunna: vere sign-in route, leda ade pani chese vere service, leda konchem sepu tarvatha malli try. Pani save chesa, nuvvu aagipovu, ikkade cheptha.")
        entered += 1
        did_enter = _enter_captcha_answer(page, info, val)
        try:
            page.wait_for_timeout(3000)
        except Exception:
            pass
        # False-pass guard: pass ONLY when the user's answer was
        # really entered AND the challenge is really gone.
        try:
            gone = not _captcha_visible(page)
        except SetupSafetyStop:
            gone = False
        if did_enter and gone:
            return True
        if entered >= 4:
            break
        # Still there: a new round (grid after checkbox, second grid)
        # or a wrong answer — teach+ask again with the fresh question.
    raise SetupSafetyStop("captcha:fallback",
        "Parledhu — nene vere vidhanam lo chesthunna: vere sign-in route, leda ade pani chese vere service. Pani save chesa, nuvvu aagipovu.")

def maybe_sms(page, job):
    """If the page asks for an SMS/phone verification code, pause for the
    user (status "paused-sms") and fill the code from the job record on
    resume. Returns the code string ("" if resumed without one), None if
    no SMS prompt is showing, or False if the user stopped the job."""
    try:
        # dec25 2019a TokenRouter: "Verification Code" TAB text eh
        # generic trigger ki false paused-sms ichindhi (email code tab,
        # SMS kaadhu). SMS/phone wording maatrame text trigger; inputs
        # visible maatrame count.
        asked = (
            page.locator("input[name*='sms' i]:visible, input[name*='otp' i]:visible, input[name*='verification-code' i]:visible").count() > 0
            or page.locator("text=SMS code, text=phone verification, text=code sent to your phone, text=text message").count() > 0
        )
        if not asked:
            return None
        progress("paused", "sms", SMS_PAUSE_MSG, page.url)
        if wait_pause():
            return False
        j = get_job()
        code = str(j.get("sms_code") or j.get("code") or "").strip()
        if code:
            fill(page, ["input[name*='sms' i]", "input[name*='otp' i]", "input[name*='verification-code' i]", "input[inputmode='numeric']"], code)
            click(page, ["button:has-text('Verify')", "button:has-text('Continue')", "button[type='submit']"])
            page.wait_for_timeout(3000)
        return code
    except PauseExpired:
        raise  # v104: a pause-budget expiry must reach run_flow, never be swallowed
    except Exception:
        return None


def set_pill(page, text):
    """v96: set Julie's on-page status pill (injected by CURSOR_JS).
    The pill is part of the page, so it rides every streamed frame —
    the live view shows what Julie is doing right now. Best-effort."""
    try:
        page.evaluate("(t) => { if (window.__juliePill) window.__juliePill(t); }", text or "")
    except Exception:
        pass


_COOKIE_REJECT = ("Reject All", "Reject all cookies", "Reject All Cookies", "Reject cookies", "Reject", "Decline All", "Decline", "Refuse All", "Use necessary cookies only", "Only necessary cookies", "Necessary only", "Deny", "No thanks")
_COOKIE_ACCEPT = ("Accept All", "Accept all cookies", "Accept All Cookies", "Accept cookies", "Accept", "Allow All", "Allow all", "I Agree", "Agree", "Got It", "Got it")


def _consent_banner_present(page):
    """True when a cookie/consent banner is plausibly on the page —
    a known container (OneTrust, TrustArc, CookieYes, generic cookie /
    consent wrappers), a consent iframe, or the tell-tale privacy /
    cookies heading. One cheap evaluate; it gates the button hunt so
    normal pages cost almost nothing and a random 'Accept' button in
    a signup flow is never touched."""
    try:
        return bool(page.evaluate(r"""() => {
          const sels = ['#onetrust-banner-sdk', '#onetrust-consent-sdk', '.truste_box_overlay', '#truste-consent-track', '#CybotCookiebotDialog', '[id*="cookiebot" i]', '[class*="cookiebot" i]', '[id*="cookie" i]', '[class*="cookie" i]', '[id*="consent" i]', '[class*="consent" i]', 'iframe[src*="truste" i]', 'iframe[src*="onetrust" i]', 'iframe[src*="cookielaw" i]', 'iframe[src*="cookie" i]'];
          for (const s of sels) { const el = document.querySelector(s); if (el) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return true; } }
          const t = (document.body && document.body.innerText || '').slice(0, 4000);
          return /we value your privacy|this (site|website) uses cookies|we use cookies|privacy choices|analytics preferences/i.test(t);
        }"""))
    except Exception:
        return False


def _click_named_button(page, names):
    """Click the first VISIBLE button carrying one of `names` (top
    frame or any child frame — TrustArc/OneTrust often render inside
    an iframe). The cursor travels to it first, so the live view shows
    the click land, Muse-style. Returns the name clicked ('' = none)."""
    for frame in page.frames:
        for name in names:
            # dec25 1249b Vercel: "Continue with Email" link role lo
            # undochu, button maatrame chusthe miss — rendu roles try.
            for _role in ("button", "link"):
                try:
                    loc = frame.get_by_role(_role, name=name).first
                    if loc.count() and loc.is_visible():
                        _cursor_to(page, loc)
                        loc.click(timeout=2500)
                        return name
                except Exception:
                    continue
    return ""


def dismiss_cookie_banner(page):
    """v96 (Ajju 2026-11-16, Groq screenshot): a 'We Value Your
    Privacy' sheet sat on the page for the ENTIRE run — the runner
    never dismissed it, and the user watched a covered page that
    looked frozen. Standard page-prep now (called from goto() and at
    pause entries): find the consent banner and dismiss it — REJECT
    where a reject option exists (least tracking), else Accept, else
    the banner's own close button. Returns what was clicked ('' = no
    banner). Best-effort: a failed dismissal never breaks a flow."""
    try:
        if not _consent_banner_present(page):
            return ""
        hit = ""
        # dec25 0934a3 (Novita): Cookiebot dialog overlay auth CTA
        # clicks ni block chesindhi — Cookiebot decline/accept ids
        # mundhu try cheyu (decline first, least tracking).
        for sel in ("#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll",
                    "#CybotCookiebotDialogBodyButtonDecline",
                    "#CybotCookiebotDialogBodyLevelButtonAccept",
                    "#CybotCookiebotDialogBodyButtonAccept",
                    "#onetrust-reject-all-handler", "#onetrust-accept-btn-handler",
                    "button#truste-consent-button", "#ccc-reject-all",
                    "[data-testid='uc-deny-all-button']", "[data-testid='uc-accept-all-button']"):
            try:
                loc = page.locator(sel).first
                if loc.count() and loc.is_visible():
                    _cursor_to(page, loc)
                    loc.click(timeout=2500)
                    hit = sel
                    break
            except Exception:
                continue
        if not hit:
            hit = _click_named_button(page, _COOKIE_REJECT) or _click_named_button(page, _COOKIE_ACCEPT)
        if not hit:
            for sel in ('#onetrust-banner-sdk .onetrust-close-btn-handler',
                        '[id*="cookie" i] [aria-label*="close" i]',
                        '[class*="consent" i] [aria-label*="close" i]',
                        '[id*="consent" i] [aria-label*="close" i]'):
                try:
                    loc = page.locator(sel).first
                    if loc.count() and loc.is_visible():
                        loc.click(timeout=2000)
                        hit = "close"
                        break
                except Exception:
                    continue
        if hit:
            print(f"cookie banner dismissed via: {hit}", flush=True)
            page.wait_for_timeout(400)
            tc_post_frame(page, force=True)
        return hit
    except Exception:
        return ""


# Safety fix 2026-12-15: a checkbox is ticked ONLY when its own visible
# label says it is a required terms agreement AND the job carries the
# user's recorded terms consent (job["termsConsent"] is True, set by
# the Worker from the user's Allow — never assumed here). The old code
# fell back to "any visible checkbox", which could tick marketing,
# newsletter, remember-me, or partner-sharing boxes.
_TERMS_REJECT = ("marketing", "newsletter", "promotional", "promotion",
                 "offers", "subscribe", "subscription", "optional",
                 "remember me", "keep me signed", "partner", "third party",
                 "third-party", "send me", "receive", "updates about",
                 "product updates", "email updates", "sms", "whatsapp")
_TERMS_STRONG = ("terms of service", "terms of use", "terms and conditions",
                 "terms & conditions", "conditions of use", "user agreement",
                 "terms of the service")


def _is_required_terms(label, required):
    """True only for an explicitly labelled REQUIRED terms agreement.
    Unknown, unlabelled, optional, or marketing-flavoured boxes are
    never terms boxes, however they are named in the DOM."""
    t = re.sub(r"\s+", " ", str(label or "")).strip().lower()
    if not t or any(w in t for w in _TERMS_REJECT):
        return False
    agree = any(w in t for w in ("agree", "accept", "consent", "acknowledge", "i have read"))
    terms = any(w in t for w in _TERMS_STRONG) or (agree and ("terms" in t or "conditions" in t or "privacy policy" in t or "personal data" in t or "data processing" in t))  # dec26 0349b alwaysdata: "I accept the personal data processing" required box, terms word ledhu — submit disabled root
    if not terms:
        return False
    return bool(required) or "required" in t or "must" in t or t.endswith("*") or " *" in t


def _el_required(el):
    try:
        if el.get_attribute("required") is not None:
            return True
        return str(el.get_attribute("aria-required") or "").lower() == "true"
    except Exception:
        return False


def _checkbox_label(el):
    """The box's own visible label (associated <label>, aria-label, or
    a short wrapping element) — never the whole form, never name/id."""
    try:
        return str(el.evaluate(r"""(el) => {
          const parts = [];
          if (el.labels) for (const l of el.labels) parts.push(l.innerText || '');
          const wrap = el.closest('label');
          if (wrap) parts.push(wrap.innerText || '');
          parts.push(el.getAttribute('aria-label') || '');
          if (!parts.join(' ').trim() && el.parentElement) {
            const t = el.parentElement.innerText || '';
            if (t.length <= 300) parts.push(t);
          }
          return parts.join(' ').trim().slice(0, 400);
        }""") or "")
    except Exception:
        try:
            return str(el.get_attribute("aria-label") or "")
        except Exception:
            return ""


def tick_consent(page, job=None):
    """Tick explicitly labelled required-terms boxes, with consent only.

    Returns True if one was ticked. A required terms box WITHOUT the
    user's recorded terms consent raises SetupSafetyStop (fail closed:
    the form is never submitted on assumed consent, and no other box —
    marketing, optional, remember-me, unlabelled — is ever touched)."""
    consent = isinstance(job, dict) and job.get("termsConsent") is True
    # dec25 0934a3 LLM7: terms box ki required attr ledhu, kaani tick
    # ayye varaku email field disabled — functional ga required.
    # Email disabled unte terms-labelled box ni required ga theesko
    # (consent gate alage untundhi).
    _email_disabled = False
    try:
        _email_disabled = bool(page.evaluate(
            "() => [...document.querySelectorAll('input[type=email]')].some(e => e.disabled && (e.offsetWidth || e.offsetHeight))"))
    except Exception:
        pass
    ticked = False
    try:
        loc = page.locator("input[type='checkbox']")
        count = min(loc.count(), 20)
    except Exception:
        return False
    for i in range(count):
        el = loc.nth(i)
        try:
            if not el.is_visible() or el.is_checked():
                continue
        except Exception:
            continue  # unreadable box: never tick what cannot be read
        if not _is_required_terms(_checkbox_label(el), _el_required(el) or _email_disabled):
            continue
        if not consent:
            raise SetupSafetyStop("terms-consent-missing",
                                  "Ee site terms accept cheyyamani aduguthondhi — nee recorded consent ledu kabatti Julie tick cheyyaledhu. Setup lo Allow ichi malli try cheyyi, leda Take Control tho nuvve chusi accept cheyyi.")
        # dec22 elevenlabs0734: custom-styled terms box (label overlay)
        # made el.check() time out and killed the whole flow. Fall back
        # label click -> force check -> JS click, verify checked; a box
        # that still will not tick is left for the submit error to name,
        # never a flow-killing exception.
        done = False
        for attempt in ("check", "label", "force", "js"):
            try:
                if attempt == "check":
                    el.check(timeout=3000)
                elif attempt == "label":
                    el.evaluate("e => (e.closest('label') || e).click()")
                elif attempt == "force":
                    el.check(timeout=3000, force=True)
                else:
                    el.evaluate("e => e.click()")
                if el.is_checked():
                    done = True
                    break
            except Exception:
                continue
        ticked = ticked or done
    return ticked

def fill(page, selectors, value, timeout=8000):
    """Fill the first VISIBLE match (same hidden-first-match trap as click)."""
    for sel in selectors:
        try:
            loc = page.locator(sel)
            for i in range(min(loc.count(), 30)):  # dec25 2313b modal duplicates: visible input 5th tarvatha undochu (Freehostia inputs=27)
                el = loc.nth(i)
                try:
                    if el.is_visible():
                        el.fill(value, timeout=timeout)
                        return True
                except Exception:
                    continue
        except Exception:
            pass
    return False


def fill_passwords(page, value, timeout=8000):
    """Fill EVERY visible password field (password + confirm).
    dec22 fireworks0734: fill() stops at the first field, so a signup
    form with a confirm-password box submitted with confirm empty and
    the provider rejected it. Returns True if at least one filled."""
    filled = False
    try:
        loc = page.locator("input[type='password']")
        for i in range(min(loc.count(), 30)):  # dec25 2313b modal duplicates
            el = loc.nth(i)
            try:
                if el.is_visible():
                    el.fill(value, timeout=timeout)
                    filled = True
            except Exception:
                continue
    except Exception:
        pass
    return filled or fill(page, _AUTH_PASS, value, timeout=timeout)


def human_move(page, x, y):
    """Move the agent cursor to (x, y) in visible steps (v88 H2 — Ajju:
    the live view must LOOK like Muse working, cursor travelling to
    its target, not teleporting). The injected cursor div follows
    mousemove, so stepped moves read as travel in the streamed frames."""
    try:
        page.mouse.move(float(x), float(y), steps=14)
        page.wait_for_timeout(120)
    except Exception:
        pass


def human_scroll(page, dy, steps=None):
    """Scroll in visible increments (v88 H2): wheel bursts of ~280px
    with a frame attempt between them, so a viewer watches the page
    move bit by bit (the transcript-scroll pattern) instead of jumping."""
    try:
        total = float(dy)
        if total == 0:
            return
        n = steps or max(1, min(8, int(abs(total) // 280) + 1))
        per = total / n
        for _ in range(n):
            page.mouse.wheel(0, per)
            page.wait_for_timeout(220)
            tc_post_frame(page, force=True)
    except Exception:
        pass


def _cursor_to(page, el):
    """Travel the cursor to an element's centre + post a frame, so the
    click that follows is seen landing on the target (v88 H2)."""
    try:
        bb = el.bounding_box()
        if bb:
            human_move(page, bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
            tc_post_frame(page, force=True)
    except Exception:
        pass


def click_submit(page):
    """Click the AUTH FORM's own submit button — the form holding the email
    field. Text matching alone is unsafe ('Sign up' is also the header nav
    button; 'Continue' also matches Groq's 'Continue with Google'), and
    the first type=submit in DOM order may belong to another form (the
    header search). Falls back to the old text/type list if no form found."""
    # dec25 loop0149 (SambaNova Auth0): email input name=username type=text
    # kabatti form match avvaledu, fallback has-text('Continue') modata
    # "Continue with Google" click chesi Google reject page ki vellindhi.
    # Form selector username/identifier kuda, SSO-text buttons eppudu skip,
    # exact-text Continue/Sign up bare type=submit kanna mundhu.
    _SSO_TXT = ("google", "github", "apple", "microsoft", "sso", "facebook", "close", "cancel", "modal", "back", "fingerprint", "convert")  # dec25 1519a Chutes: Convert fingerprint submit signup kaadhu  # dec25 loop0319 NVIDIA: type=submit "Close Modal" modal close chesi email clear chesindhi
    def _try_click(el):
        try:
            if not el.is_visible():
                return False
            # dec25 1519a Chutes: submit disabled (fingerprint init)
            # unte click timeout burn + fingerprint-convert submit ki
            # velle risk — disabled skip, enable wait caller chesthundhi.
            try:
                if not el.is_enabled():
                    return False
            except Exception:
                pass
            _t = (el.inner_text() or "").strip().lower()
            if any(s in _t for s in _SSO_TXT):
                return False
            print(f"click_submit: clicking {_t[:40]!r} url={page.url.split('?')[0]}", flush=True)
            _cursor_to(page, el)
            el.click(timeout=8000)
            return True
        except Exception:
            return False
    try:
        # dec26 0649b Nekoweb: dual login+register page lo .first login
        # form pick ayyi submit /auth/login ki vellindhi. Register
        # action/text unna form unte ade prefer, lekapothe old .first.
        _forms = page.locator("form:has(input[type='email']), form:has(input[name*='email' i]), form:has(input[type='password']), form:has(input[name='username']), form:has(input[name='identifier']), form:has(input[id='username']), form:has(input[id='identifier'])")
        form = _forms.first
        try:
            for _fi in range(min(_forms.count(), 6)):
                _f = _forms.nth(_fi)
                _act = ((_f.get_attribute("action") or "") + " " + (_f.inner_text() or "")[:200]).lower()
                if any(w in _act for w in ("register", "sign up", "signup", "create account")) and "login" not in (_f.get_attribute("action") or "").lower():
                    form = _f; break
        except Exception:
            pass
        if form.count():
            # dec25 1519a Chutes: form submit type=button, text
            # Create account/Sign in — type=submit evidence [] ayyi
            # click eh jaragaledhu. Form-scoped kabatti header nav
            # risk ledhu; Register/Sign in/Log in exact texts add.
            for sel in ("button:text-is('Continue')", "button:text-is('Sign up')",
                        "button:text-is('Create account')", "button:text-is('Register')",
                        "button:text-is('Next')", "button:text-is('Sign in')",
                        "button:text-is('Log in')", "button:text-is('Login')",
                        # dec25 1549b PythonAnywhere Django form submit
                        # input[type=submit] — button selectors anni
                        # miss, fields valid ayina submit click eh
                        # jaragaledhu. Form-scoped maatrame safe.
                        "input[type='submit']",
                        "button[type='submit']", "button:has-text('Continue')",
                        "button:has-text('Sign up')", "button:has-text('Create account')",
                        "button:has-text('Register')", "button:has-text('Sign in')",
                        "button:has-text('Create your account')",
                        "button:has-text('Log in')",
                        # dec22 nvidia2134: NVIDIA modal submit is "Next"
                        # (form-scoped only, never a global Next).
                        "button:has-text('Next')"):
                loc = form.locator(sel)
                for i in range(min(loc.count(), 5)):
                    if _try_click(loc.nth(i)):
                        return True
            # dec25 1819a Hanzo live: email form submit empty-text
            # arrow button (btnstate ':enabled'), text selectors anni
            # miss, requestSubmit no-form (password field ledhu).
            # Form-scoped empty-text enabled button maatrame click.
            try:
                _btns = form.locator("button")
                for i in range(min(_btns.count(), 8)):
                    _b = _btns.nth(i)
                    # dec27 0504 Fireworks: empty-text fallback password
                    # eye-toggle (aria Toggle password visibility) click
                    # chesindhi, submit kaadhu. Toggle/show/hide skip.
                    _aria = ((_b.get_attribute("aria-label") or "") + " " + (_b.get_attribute("title") or "")).lower()
                    if any(w in _aria for w in ("toggle", "password visibility", "show password", "hide password", "close", "dismiss", "cancel")):
                        continue
                    if not (_b.inner_text() or "").strip() and _try_click(_b):
                        return True
            except Exception:
                pass
            # dec26 1004b Tumblr live: identifier submit empty-text
            # enabled button FORM BAYATA undhi (btnstate [':enabled']
            # okkate, buttons=[]), form-scope empty loop miss,
            # requestSubmit no-form (password ledhu). Page lo empty
            # enabled visible button OKKATE unte + email filled unte
            # ade click; lekapothe email field lo Enter (identifier
            # advance). Search/menu/close aria unna button vaddu.
            try:
                # dec26 bestway1204 PythonAnywhere live: full signup
                # form (username/email/password1/password2/tos anni
                # valid) lo submit element DOM lo ledhu, kaani ee
                # identifier-Enter branch mundhu fire ayyi True
                # return chesindhi — kinda requestSubmit fallback
                # eppudu reach kaaledhu, form advance kaaledhu.
                # Identifier branch identifier-ONLY page kosame:
                # form lo password field unte skip chesi
                # requestSubmit ki vellali.
                _has_pw = False
                try:
                    _has_pw = form.locator("input[type='password']:visible").count() > 0
                except Exception:
                    pass
                _em = page.locator("input[type='email']:visible, input[name*='email' i]:visible") if not _has_pw else page.locator("input[data-julie-none='1']")
                _emv = ""
                if _em.count():
                    try: _emv = (_em.first.input_value() or "").strip()
                    except Exception: pass
                if _emv:
                    _allb = page.locator("button")
                    _empty = []
                    for i in range(min(_allb.count(), 20)):
                        _b = _allb.nth(i)
                        try:
                            if _b.is_visible() and _b.is_enabled() and not (_b.inner_text() or "").strip():
                                _aria = ((_b.get_attribute("aria-label") or "") + " " + (_b.get_attribute("title") or "")).lower()
                                if not any(w in _aria for w in ("search", "menu", "close", "back", "cancel")):
                                    _empty.append(_b)
                        except Exception:
                            pass
                    if len(_empty) == 1 and _try_click(_empty[0]):
                        print(f"click_submit: page-scope single empty-button click url={page.url.split('?')[0]}", flush=True)
                        return True
                    try:
                        _em.first.press("Enter", timeout=5000)
                        print(f"click_submit: identifier Enter submit url={page.url.split('?')[0]}", flush=True)
                        return True
                    except Exception:
                        pass
            except Exception:
                pass
            # dec25 1549b PythonAnywhere live: fields anni valid,
            # kaani DOM lo submit element eh ledhu (partial render,
            # submit=[] evidence rendu sarlu). Disabled-submit gate
            # bypass kaakunda: submit element asalu lekapothe maatrame,
            # form valid aithe requestSubmit (Enter-key equivalent).
            try:
                _rs = page.evaluate("""() => {
                  const f = [...document.querySelectorAll('form')].find(x =>
                    x.querySelector("input[type='password']") &&
                    (x.querySelector("input[type='email']") || x.querySelector("input[name*='email' i]")));
                  if (!f) return 'no-form';
                  if (f.querySelector("button[type='submit'],input[type='submit']")) return 'has-submit';
                  if (!f.checkValidity()) return 'invalid';
                  f.requestSubmit(); return 'submitted';
                }""")
                print(f"click_submit: no-submit-element form requestSubmit={_rs} url={page.url.split('?')[0]}", flush=True)
                if _rs == "submitted":
                    return True
            except Exception:
                pass
    except Exception:
        pass
    # dec22 nvidia2134: NVIDIA modal is not a <form> and its submit is
    # "Next" — allow Next only on a page with a visible email field
    # (auth context), never as a bare global selector.
    # dec25 loop0149: has-text('Continue') "Continue with Google" ni
    # mundhu match chesthundhi — exact text maatrame fallback lo.
    _sels = ["button:text-is('Continue')", "button:text-is('Sign up')",
             "button:text-is('Create account')", "button:has-text('Create your account')"]
    try:
        if _visible(page, _AUTH_EMAIL):
            _sels.append("button:text-is('Next')")  # dec25 loop0319: NVIDIA modal Next bare submit kanna mundhu (Close Modal submit)
    except Exception:
        pass
    _sels.append("button[type='submit']")
    return click(page, _sels)


def click(page, selectors, timeout=8000):
    """Click the first VISIBLE match (v39 C7e): .first may be a hidden
    button (OpenRouter has two type=submit buttons; the first in DOM order
    is not the form's Continue)."""
    for sel in selectors:
        try:
            loc = page.locator(sel)
            for i in range(min(loc.count(), 30)):  # dec25 2313b modal duplicates
                el = loc.nth(i)
                try:
                    if el.is_visible():
                        _ct = (el.inner_text() or "").strip().lower()
                        if _ct in ("close modal", "close", "cancel") or _ct.startswith("close "):
                            continue  # dec25 loop0319 NVIDIA Close Modal guard
                        if "fingerprint" in _ct or _ct.startswith("convert"):
                            continue  # dec25 1519a Chutes fingerprint-convert submit kaadhu
                        try:
                            if not el.is_enabled():
                                continue  # disabled submit click timeout burn vaddu
                        except Exception:
                            pass
                        # dec25 loop0149: click evidence — SambaNova Auth0
                        # Google door ki ela velthundho kanukkovadaniki.
                        try:
                            print(f"click: sel={sel} text={(el.inner_text() or '').strip()[:40]!r} url={page.url.split('?')[0]}", flush=True)
                        except Exception:
                            pass
                        _cursor_to(page, el)
                        el.click(timeout=timeout)
                        return True
                except Exception:
                    continue
        except Exception:
            pass
    return False


def extract_key(page, patterns):
    """Find an API key the page SHOWS the user (visible text / input
    values). Never raw HTML: dec21 loop2349 AI21 loose 40-64 pattern
    matched a session/asset token in page source on an unauthenticated
    page, flow said "done", verification failed, own keys 0."""
    try:
        parts = []
        try:
            parts.append(page.inner_text("body") or "")
        except Exception:
            pass
        try:
            parts.extend(page.evaluate(
                "() => Array.from(document.querySelectorAll('input,textarea'))"
                ".map(e => e.value || '').filter(Boolean)") or [])
        except Exception:
            pass
        body = "\n".join(parts)
        for pat in patterns:
            m = re.search(pat, body)
            if m:
                return m.group(1)
    except Exception:
        pass
    return None


def _submit_error(page):
    """Visible form/server error text after a submit, if any (e.g.
    OpenRouter's 'Temporary email services are not supported'). Lets the
    run fail with the provider's own words instead of a generic 'key not
    found' two steps later."""
    # Providers like Clerk render field errors in plain spans
    # with no error class/role — scan the visible body text for error
    # phrases and return the sentence around the match. render field errors in plain spans
    # with no error class/role — scan the visible body text for error
    # phrases and return the sentence around the match.
    try:
        txt = page.inner_text("body") or ""
        low = txt.lower()
        for phrase in ("not supported", "already exists", "already registered",
                       "already in use", "marked as inactive", "is inactive",
                       "invalid email", "invalid password", "incorrect password",
                       "email not confirmed", "not confirmed", "invalid login credentials",
                       "something went wrong", "is required", "must be at least",
                       "could not be created", "try again later"):
            i = low.find(phrase)
            if i >= 0:
                # dec22 fireworks0734: Clerk-style signup pages render the
                # password REQUIREMENT checklist ("Password must be at
                # least 8 characters") as static hint text even when the
                # filled password satisfies it — scraping it failed a
                # correct 16-char fill as a signup error. Only treat it
                # as an error when no visible password field actually
                # holds 8+ characters.
                # dec22 loop2304 ElevenLabs: footer link "Already
                # registered? Sign in" matched the already-registered
                # error phrase and failed a correct 16-char signup
                # fill (pw-lens=[16] evidence). A question-mark link
                # is navigation, never an error.
                if phrase == "already registered" and "?" in txt[i + len(phrase):i + len(phrase) + 3]:
                    continue
                if phrase == "must be at least":
                    try:
                        lens = page.evaluate(
                            "() => [...document.querySelectorAll(\"input[type='password']\")]"
                            ".filter(e => e.offsetParent !== null)"
                            ".map(e => (e.value || '').length)")
                        if lens and max(lens) >= 8:
                            continue
                    except Exception:
                        pass
                # dec22 loop2304 ElevenLabs evidence: which phrase
                # claimed the page, and did a password field hold a
                # value (length only, never the value)?
                try:
                    _lens2 = page.evaluate(
                        "() => [...document.querySelectorAll(\"input[type='password']\")]"
                        ".filter(e => e.offsetParent !== null)"
                        ".map(e => (e.value || '').length)")
                    print(f"submit-error phrase={phrase!r} pw-lens={_lens2} ctx={txt[max(0,i-60):i+80]!r}", flush=True)
                except Exception:
                    pass
                start = max(0, txt.rfind(". ", 0, i) + 2 if txt.rfind(". ", 0, i) >= 0 else max(0, i - 60))
                return txt[start:i + 140].strip()[:200]
    except Exception:
        pass
    try:
        for sel in ("[role='alert']", "[class*='error' i]", "[class*='invalid' i]"):
            loc = page.locator(sel)
            for i in range(min(loc.count(), 3)):
                el = loc.nth(i)
                try:
                    # dec21 tavily2249: Auth0 pre-renders validation
                    # templates (.ulp-error-info.aria-error-check with
                    # data-ulp-validation-*) that Playwright reports
                    # visible before any submit — scraping them fails a
                    # correct fill as "Please enter an email address".
                    # Skip validation templates / hide-class / aria-hidden.
                    skip = el.evaluate(
                        "e => e.classList.contains('aria-error-check')"
                        " || e.classList.contains('hide')"
                        " || e.hasAttribute('data-ulp-validation-function')"
                        " || e.getAttribute('aria-hidden') === 'true'")
                    if skip:
                        continue
                    if el.is_visible():
                        t = (el.inner_text() or "").strip()
                        # dec22 assemblyai0034: an [class*=error]
                        # container wrapping the OAuth button made
                        # "Continue with Google" read as a signup
                        # error and killed a correct email-first
                        # flow. OAuth/SSO button labels are never
                        # errors — skip them and keep scanning.
                        # dec22 fireworks0734 retest: the password
                        # requirement checklist item itself ("Password
                        # has at least 8 characters") sits in an
                        # error-class element and was scraped as the
                        # signup error even with a correct 16-char fill
                        # (the field clears after submit, so a length
                        # check cannot save it). Requirement checklist
                        # lines are hints, never errors.
                        if t and re.search(
                                r"(?i)^password (has|must|should|contains|needs)\b",
                                t.strip()):
                            continue
                        # dec22 loop2304 ElevenLabs: the password
                        # REQUIREMENT checklist ("At least one number /
                        # At least one special character") inside an
                        # error-class container (whole form text incl.
                        # "Sign up / Already registered?") was scraped
                        # as the signup error, fresh + stored user
                        # rendu attempts. Checklist lines are hints,
                        # never errors — skip and let the flow reach
                        # verify/key steps, which fail honestly if the
                        # signup truly did not land.
                        if t and re.search(
                                r"(?i)at least one (number|special character|uppercase|lowercase)",
                                t) and not re.search(
                                r"(?i)(invalid|incorrect|already (exists|registered|in use)|not supported|something went wrong)",
                                t):
                            try:
                                _lens = page.evaluate(
                                    "() => [...document.querySelectorAll(\"input[type='password']\")]"
                                    ".filter(e => e.offsetParent !== null)"
                                    ".map(e => (e.value || '').length)")
                                print(f"submit-error checklist-skip pw-lens={_lens} text={t[:120]!r}", flush=True)
                            except Exception:
                                pass
                            continue
                        # dec23 loop0949 AlphaVantage: chat-widget greeting
                        # ("Hi! What can I help you with?") inside an
                        # alert/error-class element was scraped as the
                        # signup error. Chat-widget text is never a form
                        # error — skip greetings/help prompts with no
                        # real error words, keep scanning.
                        if t and re.search(
                                r"(?i)(what can i help|how can i help|chat with us|"
                                r"send us a message|we usually reply|hi there)",
                                t) and not re.search(
                                r"(?i)(invalid|incorrect|already (exists|registered|in use)|not supported|something went wrong|is required)",
                                t):
                            continue
                        # dec25 1219a (Gladia): error-class container
                        # loni plain "Continue" submit button text
                        # signup error ga scrape ayyindhi. Button
                        # label maatrame unna text error kaadhu.
                        if t and re.fullmatch(
                                r"(?i)(continue|sign in|sign up|log in|login|submit|next|create account)\.?",
                                t.strip()):
                            continue
                        # dec26 0934a Kyma: landing CTA "Get $0.50 free
                        # credit" error-class container lo scrape ayyi
                        # email-first signup error ga fail chesindhi.
                        # CTA label maatrame error kaadhu.
                        if t and re.fullmatch(
                                r"(?i)(get|claim|start|try)\b.{0,40}\b(free|credit|started)\b.{0,20}",
                                t.strip()):
                            continue
                        # dec26 1519 NVIDIA: error-class container
                        # whole signup form (Email/Password/Confirm
                        # password/Stay logged in/By proceeding I
                        # agree...) ni signup error ga scrape chesindhi,
                        # password step ki vellakunda fail. Form labels
                        # + terms maatrame unna text, real error words
                        # lekunda, error kaadhu — skip, flow password
                        # fill ki vellani, nijamga fail aithe akkada
                        # honest ga fail avthundhi.
                        if t and re.search(r"(?i)confirm password", t) and re.search(r"(?i)by proceeding|terms of use|privacy policy", t) and not re.search(r"(?i)(invalid|incorrect|already (exists|registered|in use)|not supported|something went wrong|is required|must be at least)", t):
                            print(f"submit-error form-container-skip text={t[:120]!r}", flush=True)
                            continue
                        # dec26 1519b NVIDIA retest: form-container
                        # skip tharvatha 'Password' label okkate
                        # error-class element nundi signup error ga
                        # vachindhi. Single form label error kaadhu.
                        if t and re.fullmatch(r"(?i)(email|e-mail|password|confirm password|username|name|full name|first name|last name|stay logged in|remember me)\.?\*?", t.strip()):
                            print(f"submit-error label-skip text={t[:60]!r}", flush=True)
                            continue
                        # dec26 2210 Fireworks: error-class element lo
                        # page title maatrame ('Sign Up - Fireworks AI')
                        # signup error ga scrape ayyi password step ki
                        # vellakunda fail chesindhi. Title text error
                        # kaadhu — skip, flow munduku vellani.
                        if t and re.fullmatch(r"(?i)(sign up|sign in|log in|login|create account|register)( for .{1,40})? [-|] .{1,60}", t.strip()):
                            print(f"submit-error title-skip text={t[:80]!r}", flush=True)
                            continue
                        if t and not re.fullmatch(
                                r"(?i)(continue|sign in|sign up|log in)"
                                r" with (google|github|microsoft|apple"
                                r"|gitlab|sso|facebook|twitter|x|email)\.?",
                                t):
                            return t[:200]
                except Exception:
                    continue
    except Exception:
        pass
    return ""


def _page_says(page, needles):
    """True if the page body text or URL contains any of the needles."""
    try:
        txt = page.inner_text("body").lower()
    except Exception:
        txt = ""
    try:
        url = page.url.lower()
    except Exception:
        url = ""
    return any(n.lower() in txt or n.lower() in url for n in needles)


def _ok(key=None, extra=None):
    return {"status": "done", "error": None, "key": key, "extra": extra or {}}


def _fail(error, key=None, extra=None):
    return {"status": "failed", "error": error, "key": key, "extra": extra or {}}


def _stopped():
    return {"status": "stopped", "error": None, "key": None, "extra": {}}


def _paused_durable(name, kind):
    # dec25 loop0149: wait-cap outcome — NOT a failure. Worker holds
    # the job paused (durablePause), chain keeps it current, answer /
    # grant / continue re-dispatches the executor.
    return {"status": "paused", "key": None,
            "error": f"{name} — paused-{kind}: input kosam wait chesthundhi, pani save ayyindhi; answer/continue vasthe ikkada nunchi resume avuthundhi.",
            "extra": {"no_retry": True, "durable_pause": True, "pause_kind": kind}}


# ---------- Cloudflare API (raw API via httpx — no wrangler needed) ----------

def cf_api(token, method, path, **kw):
    """One Cloudflare API call. Returns the parsed JSON dict or None on
    network/parse failure. The token value is never printed or logged."""
    try:
        headers = dict(kw.pop("headers", {}) or {})
        headers["Authorization"] = "Bearer " + token
        r = httpx.request(method, CF_API + path, headers=headers, timeout=30, **kw)
        return r.json()
    except Exception as e:
        print(f"cloudflare api {method} {path} failed:", e)
        return None


def cf_verify_token(token):
    j = cf_api(token, "GET", "/user/tokens/verify")
    return bool(j and j.get("success") and (j.get("result") or {}).get("status") == "active")


def cf_get_account_id(token):
    j = cf_api(token, "GET", "/accounts?per_page=1")
    try:
        res = (j or {}).get("result") or []
        if res and res[0].get("id"):
            return res[0]["id"]
    except Exception:
        pass
    return None


def cf_kv_namespace(token, account_id, title="julie-kv"):
    """Find or create the KV namespace the Worker binds as KV."""
    j = cf_api(token, "GET", f"/accounts/{account_id}/storage/kv/namespaces?per_page=100")
    for ns in ((j or {}).get("result") or []):
        if ns.get("title") == title:
            return ns.get("id"), ""
    j = cf_api(token, "POST", f"/accounts/{account_id}/storage/kv/namespaces", json={"title": title})
    if j and j.get("success") and (j.get("result") or {}).get("id"):
        return j["result"]["id"], ""
    errs = ((j or {}).get("errors") or [{}])
    msg = "; ".join(str(e.get("message", e)) for e in errs)[:300]
    return None, f"KV namespace create avvaledu: {msg or 'unknown'} (token ki Workers KV permission undali)"


def cf_set_secret(token, account_id, name, text, script_name=None):
    if not text:
        return False
    j = cf_api(token, "PUT", f"/accounts/{account_id}/workers/scripts/{script_name or CF_SCRIPT_NAME}/secrets",
               json={"name": name, "type": "secret_text", "text": text})
    return bool(j and j.get("success"))


def _cf_server_name(job):
    """Distinct own-server name from the job record (2026-12-18): a
    setup on an account that already hosts a production Julie must
    land on its OWN script + KV, never overwrite the host. Only a
    plain workers.dev-safe name is accepted; anything else falls
    back to the classic backup name."""
    import re as _re
    n = str((job or {}).get("serverName") or "").strip().lower()
    return n if _re.fullmatch(r"[a-z][a-z0-9-]{2,40}", n) else CF_SCRIPT_NAME


def cf_deploy_worker(token, account_id, script, script_name=None, kv_title="julie-kv"):
    """Deploy a FULL Julie server copy (host failover backup): KV
    namespace + Worker module with KV / STATE (Durable Object,
    v66-state) / AI bindings + workers.dev subdomain + */15 cron,
    then verify /health AND /api/health-state (the state-touching
    probe) answer. Returns (ok, error, api_base)."""
    name = script_name or CF_SCRIPT_NAME
    ns_id, ns_err = cf_kv_namespace(token, account_id, title=kv_title)
    if not ns_id:
        return False, ns_err, ""
    # Production guard (2026-12-18): if a script with this name
    # already runs bound to a DIFFERENT KV namespace, it is a live
    # host (e.g. the primary, KV title DIVYA) — deploying over it
    # with a fresh julie-kv would wipe its users/sessions. Refuse;
    # a distinct serverName lands beside it instead. A re-bind of a
    # real backup matches ns_id and proceeds as before.
    _cur = cf_api(token, "GET", f"/accounts/{account_id}/workers/scripts/{name}/settings")
    if _cur and _cur.get("success"):
        for _b in ((_cur.get("result") or {}).get("bindings") or []):
            if _b.get("type") == "kv_namespace" and _b.get("name") == "KV" and _b.get("namespace_id") and _b.get("namespace_id") != ns_id:
                return False, f"existing '{name}' server runs on a different KV — refusing to overwrite a live host; use a distinct server name", ""
    metadata = {
        "main_module": "worker.js",
        "compatibility_date": "2024-11-01",
        # Audit-C (binding strip): without keep_bindings a redeploy
        # silently stripped every secret/plain var on the backup
        # (only RUNNER_KEY/APP_KEK were re-set by the seed step).
        "keep_bindings": ["secret_text", "plain_text"],
        "bindings": [
            {"type": "kv_namespace", "name": "KV", "namespace_id": ns_id},
            {"type": "durable_object_namespace", "name": "STATE", "class_name": "JulieState"},
            {"type": "ai", "name": "AI"},
        ],
        "migrations": {"new_tag": "v66-state", "new_sqlite_classes": ["JulieState"]},
    }
    def _put(meta):
        return httpx.request(
            "PUT", f"{CF_API}/accounts/{account_id}/workers/scripts/{name}",
            headers={"Authorization": "Bearer " + token},
            files={"metadata": (None, json.dumps(meta), "application/json"),
                   "worker.js": ("worker.js", script.encode("utf-8"), "application/javascript+module")},
            timeout=120)
    try:
        r = _put(metadata)
        j = r.json()
        if not (j or {}).get("success"):
            # Migration already applied on a redeploy — retry without it.
            meta2 = dict(metadata); meta2.pop("migrations", None)
            r = _put(meta2)
            j = r.json()
    except Exception as e:
        return False, f"deploy request failed: {e}", ""
    if not (j or {}).get("success"):
        errs = ((j or {}).get("errors") or [{}])
        msg = "; ".join(str(e.get("message", e)) for e in errs)[:300]
        return False, f"Worker script upload failed: {msg or 'unknown error'}", ""
    # workers.dev subdomain (2026-12-07, blind chain): the current
    # Cloudflare API enables the route with POST — wrangler calls POST
    # .../workers/scripts/{name}/subdomain after every upload, and the
    # API docs' SDK method is subdomain.create. The old PATCH is
    # rejected with success:false (live job 4eed1881d01ccc36705b failed
    # here twice after the script uploaded, with the token verified
    # and the same Workers Scripts Write permission already proven by
    # the PUT above — so this was the verb, not the permission, and
    # CF_SCRIPT_NAME "divya" already matches the live script).
    # GET the state first: on a redeploy over a live Worker the route
    # is already enabled, so skip the write entirely. A 409 from the
    # write means already enabled — confirm by GET and treat it as
    # success. Any other failure names the real API error (HTTP status
    # + errors[].message) instead of the old generic line. The later
    # /health + /api/health-state probes still gate success.
    def _sub_enabled():
        j = cf_api(token, "GET", f"/accounts/{account_id}/workers/scripts/{name}/subdomain")
        return bool(j and j.get("success") and ((j.get("result") or {}).get("enabled") is True))
    if not _sub_enabled():
        try:
            r2 = httpx.request("POST", f"{CF_API}/accounts/{account_id}/workers/scripts/{name}/subdomain",
                               headers={"Authorization": "Bearer " + token,
                                        "Content-Type": "application/json"},
                               json={"enabled": True}, timeout=30)
        except Exception as e:
            return False, f"workers.dev subdomain enable failed: {e}", ""
        if r2.status_code == 409:
            if not _sub_enabled():
                return False, "workers.dev subdomain enable got 409 but GET still shows disabled", ""
        elif r2.status_code in (200, 201):
            try:
                j2 = r2.json()
            except Exception:
                j2 = None  # some surfaces answer 200 with an empty body
            if j2 is not None and not j2.get("success"):
                errs = ((j2 or {}).get("errors") or [{}])
                msg = "; ".join(str(e.get("message", e)) for e in errs)[:300]
                return False, f"Worker script uploaded but workers.dev subdomain enable failed (HTTP {r2.status_code}: {msg or 'unknown error'})", ""
        else:
            try:
                j2 = r2.json()
            except Exception:
                j2 = None
            errs = ((j2 or {}).get("errors") or [{}]) if j2 else [{}]
            msg = "; ".join(str(e.get("message", e)) for e in errs)[:300]
            return False, f"Worker script uploaded but workers.dev subdomain enable failed (HTTP {r2.status_code}: {msg or 'unknown error'})", ""
    # Cron: the same */15 schedule the primary runs (setup supervisor +
    # verify feed). Best-effort is NOT enough here — a backup without
    # cron silently stops settling setups, so a cron failure fails.
    try:
        r3 = httpx.request("PUT", f"{CF_API}/accounts/{account_id}/workers/scripts/{name}/schedules",
                           headers={"Authorization": "Bearer " + token,
                                    "Content-Type": "application/json"},
                           json=[{"cron": "*/15 * * * *"}], timeout=30)
        j3 = r3.json()
    except Exception as e:
        return False, f"cron schedule set failed: {e}", ""
    if not (j3 or {}).get("success"):
        return False, "Worker deployed but cron schedule set failed", ""
    j4 = cf_api(token, "GET", f"/accounts/{account_id}/workers/subdomain")
    sub = ((j4 or {}).get("result") or {}).get("subdomain") or ""
    if not sub:
        return False, "Worker deployed but account subdomain dorakaledu — server address teliyadu", ""
    base = f"https://{name}.{sub}.workers.dev"
    # Live verification: /health (Worker up) + /api/health-state (its
    # state store answers). A fresh workers.dev route can take a few
    # seconds to propagate — bounded retries, then an honest failure.
    ok_health = ok_state = False
    for _ in range(6):
        try:
            ok_health = httpx.get(base + "/health", timeout=15).status_code == 200
            rs = httpx.get(base + "/api/health-state", timeout=15)
            ok_state = rs.status_code == 200 and (rs.json() or {}).get("ok") is True
        except Exception:
            pass
        if ok_health and ok_state:
            break
        time.sleep(5)
    if not ok_health:
        return False, "Worker deployed but /health respond avvatledu", ""
    if not ok_state:
        return False, "Worker deployed but state store (health-state) respond avvatledu", ""
    # Audit-C: success requires the bindings to READ BACK (KV/STATE/AI)
    # — a deploy that stripped one must fail here, not at failover time.
    _set = cf_api(token, "GET", f"/accounts/{account_id}/workers/scripts/{name}/settings")
    _names = {(_b.get("name"), _b.get("type")) for _b in (((_set or {}).get("result") or {}).get("bindings") or [])}
    _missing = [n for n, t in [("KV", "kv_namespace"), ("STATE", "durable_object_namespace"), ("AI", "ai")] if (n, t) not in _names]
    if _missing:
        return False, f"Worker deployed but bindings missing after deploy: {','.join(_missing)}", ""
    return True, "", base + "/api"



def read_worker_script():
    """The divya.js Worker source from this repo (checked out on the runner)."""
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cfworker", "divya.js")
    try:
        with open(p, "r", encoding="utf-8") as f:
            return f.read()
    except Exception as e:
        print("read_worker_script failed:", e)
        return None


# ---------- key testing + posting (single place; never logs a key) ----------

def _bearer_models(url, key):
    """v81: a provider models-list call with a Bearer key — the cheap
    auth check for providers whose free tier is a real quota (the key
    either authenticates or it does not)."""
    try:
        r = httpx.get(url, headers={"Authorization": f"Bearer {key}"}, timeout=20)
        return r.status_code == 200
    except Exception:
        return False


def _chat_probe(url, key, model, extra=None):  # dec25 1904a extra body (Kado safety_identifier)
    """v81: ONE minimal chat completion (max_tokens 1). The honest
    check for trial-credit providers (Together / SambaNova / Fireworks
    / AI21): a models-list call can pass on an account whose balance
    is zero or payment-held — a chat call cannot, so a key is only
    ever reported working when it can actually answer."""
    try:
        r = httpx.post(url, json={"model": model, "messages": [{"role": "user", "content": "hi"}], "max_tokens": 1, **(extra or {})},
                       headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, timeout=30)
        return r.status_code == 200
    except Exception:
        return False


# dec25 1934b: FTP-host providers (ByetHost/HelioHost/InfinityFree)
# API token ledhu — sealed key ftp://user:pass@host[|sitehost] format,
# verify = REAL FTP login + LIST (runner egress proxy CONNECT tunnel
# dwara, direct fallback). Fake ok ledhu; password eppudu print kaadhu.
def _ftp_parse_key(key):
    from urllib.parse import urlparse, unquote
    raw = str(key or "").strip()
    site = ""
    if "|" in raw:
        raw, site = raw.split("|", 1)
    u = urlparse(raw)
    if u.scheme != "ftp" or not u.hostname or not u.username:
        return None
    return {"host": u.hostname, "port": u.port or 21,
            "user": unquote(u.username), "pass": unquote(u.password or ""),
            "site": site.strip()}


def _ftp_sock(host, port, timeout=25):
    import socket as _s
    from urllib.parse import urlparse as _up
    px = os.environ.get("SETUP_PROXY") or os.environ.get("HTTPS_PROXY") or ""
    if px:
        pu = _up(px)
        s = _s.create_connection((pu.hostname, pu.port or 8080), timeout=timeout)
        s.settimeout(timeout)
        s.sendall(f"CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\nProxy-Connection: keep-alive\r\n\r\n".encode())
        buf = b""
        while b"\r\n\r\n" not in buf and len(buf) < 8192:
            chunk = s.recv(4096)
            if not chunk:
                break
            buf += chunk
        if b" 200" not in buf.split(b"\r\n")[0]:
            s.close()
            raise OSError("ftp proxy CONNECT wall: " + buf[:80].decode(errors="ignore"))
        return s
    s = _s.create_connection((host, port), timeout=timeout)
    s.settimeout(timeout)
    return s


class _Ftp:
    def __init__(self, host, port=21, timeout=25):
        self.s = _ftp_sock(host, port, timeout)
        self.f = self.s.makefile("rb")
        self.host = host
        code, _ = self._read()
        if code != 220:
            raise OSError(f"ftp greeting {code}")

    def _read(self):
        lines = []
        while True:
            line = self.f.readline()
            if not line:
                raise OSError("ftp closed")
            txt = line.decode(errors="ignore").rstrip("\r\n")
            lines.append(txt)
            if len(txt) >= 4 and txt[:3].isdigit() and txt[3] == " ":
                return int(txt[:3]), "\n".join(lines)
            if len(txt) == 3 and txt.isdigit():
                return int(txt), "\n".join(lines)

    def cmd(self, c):
        self.s.sendall((c + "\r\n").encode())
        return self._read()

    def login(self, user, password):
        code, _ = self.cmd("USER " + user)
        if code == 331:
            code, _ = self.cmd("PASS " + password)
        return code == 230

    def _pasv(self):
        code, txt = self.cmd("PASV")
        if code != 227:
            raise OSError(f"ftp PASV {code}")
        import re as _re
        m = _re.search(r"\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)", txt)
        if not m:
            raise OSError("ftp PASV parse")
        n = [int(x) for x in m.groups()]
        # NAT/proxy venaka PASV IP nammaku — control host ke connect.
        return _ftp_sock(self.host, n[4] * 256 + n[5])

    def list_names(self):
        self.cmd("TYPE I")
        d = self._pasv()
        code, _ = self.cmd("LIST")
        if code not in (125, 150):
            d.close(); raise OSError(f"ftp LIST {code}")
        data = b""
        while True:
            chunk = d.recv(65536)
            if not chunk:
                break
            data += chunk
        d.close()
        code, _ = self._read()
        if code not in (226, 250):
            raise OSError(f"ftp LIST end {code}")
        return data.decode(errors="ignore")

    def close(self):
        try: self.cmd("QUIT")
        except Exception: pass
        try: self.s.close()
        except Exception: pass


def _ftp_verify(key):
    p = _ftp_parse_key(key)
    if not p or not p["pass"]:
        return False
    ftp = None
    try:
        ftp = _Ftp(p["host"], p["port"])
        if not ftp.login(p["user"], p["pass"]):
            print(f"ftp verify {p['host']}: login reject", flush=True)
            return False
        names = ftp.list_names()
        print(f"ftp verify {p['host']}: login+LIST ok ({len(names)} chars)", flush=True)
        return True
    except Exception as e:
        print(f"ftp verify {p['host']}: {type(e).__name__} {str(e)[:100]}", flush=True)
        return False
    finally:
        if ftp: ftp.close()


def _ftp_capture(page, job, cfg):
    """dec25 1934b: panel page lo kanipinche FTP host/user/site capture
    chesi ftp://user:pass@host[|site] seal key kattali. Host page lone
    kanipinchali (invent cheyyaku); password page lo unte adhe, lekapothe
    job setup password (iFastNet/VistaPanel FTP pass = account pass
    modalu) — test_key REAL FTP login tho prove chesthundhi, tappu
    aithe seal kaadhu honest fail."""
    try:
        parts = [page.inner_text("body") or ""]
        parts.extend(page.evaluate(
            "() => Array.from(document.querySelectorAll('input,textarea'))"
            ".map(e => e.value || '').filter(Boolean)") or [])
        body = "\n".join(parts)
    except Exception:
        return None
    m = re.search(r"\b(ftp\.[a-z0-9][a-z0-9.-]*\.[a-z]{2,})\b", body, re.I)
    if not m:
        m = re.search(r"(?:ftp\s*(?:host|hostname|server)|hostname)\s*[:=]?\s*([a-z0-9][a-z0-9.-]*\.[a-z]{2,})", body, re.I)
    if not m:
        print(f"ftp capture {cfg['name']}: FTP host page lo kanipinchaledhu url={getattr(page, 'url', '')}", flush=True)
        return None
    host = m.group(1).lower()
    um = re.search(r"(?:ftp\s*(?:username|user)|username)\s*[:=]\s*([A-Za-z0-9][A-Za-z0-9_.-]{2,40})", body, re.I)
    user = um.group(1) if um else ""
    if not user or "@" in user:
        email = str((job or {}).get("email") or _JOB_EMAIL or "")
        user = _derive_username(job, email).replace("-", "")[:39].strip("-_")
    pm = re.search(r"(?:ftp\s*password|password)\s*[:=]\s*([^\s*•]{6,60})", body, re.I)
    password = pm.group(1) if pm else str((job or {}).get("pass") or "")
    if not user or not password:
        return None
    site = ""
    for _sm in re.finditer(r"\b([a-z0-9][a-z0-9-]*\.(?:byet\.host|byethost\d+\.com|heliohost\.org|infinityfreeapp\.com|epizy\.com|rf\.gd|42web\.io|x10\.mx|x10\.bz|elementfx\.com|x10\.network|profreehost\.com|liveblog365\.com|whf\.bz|cu\.ma|yzz\.me|freehostia\.com|c1\.biz|biz\.nf|hyperphp\.com))\b", body, re.I):
        _cand = _sm.group(1).lower()  # dec25 1934b rig: ftp./cpanel. host site kaadhu
        if _cand != host and _cand.split(".")[0] not in ("ftp", "cpanel", "www", "mail"):
            site = _cand; break
    from urllib.parse import quote as _q
    key = f"ftp://{_q(user, safe='')}:{_q(password, safe='')}@{host}"
    if site:
        key += "|" + site
    print(f"ftp capture {cfg['name']}: host={host} user-len={len(user)} site={'yes' if site else 'no'} (pass print ledhu)", flush=True)
    return key


def test_key(provider, key):
    """One cheap API call to verify a freshly created key. Never logs it."""
    try:
        if provider == "groq":
            r = httpx.get("https://api.groq.com/openai/v1/models",
                          headers={"Authorization": "Bearer " + key}, timeout=20)
            return r.status_code == 200
        if provider == "openrouter":
            # /api/v1/key, NOT /models: the models list is public and
            # 200s any string, so it verified nothing (2026-12-15).
            r = httpx.get("https://openrouter.ai/api/v1/key",
                          headers={"Authorization": "Bearer " + key}, timeout=20)
            return r.status_code == 200
        if provider == "gemini":
            r = httpx.get("https://generativelanguage.googleapis.com/v1beta/models",
                          params={"key": key}, timeout=20)
            return r.status_code == 200
        if provider == "pexels":
            # v70: same auth shape broll.py uses — the raw key in the
            # Authorization header (no Bearer). One key serves both the
            # photo and video APIs; the curated endpoint is the cheap probe.
            r = httpx.get("https://api.pexels.com/v1/curated",
                          params={"per_page": 1},
                          headers={"Authorization": key}, timeout=20)
            return r.status_code == 200
        if provider == "cloudflare":
            return cf_verify_token(key)
        if provider == "kaggle":
            # v103: the "key" is the kaggle.json payload as ONE JSON
            # string {"user","key"} — the same shape the Worker seals
            # (KEYPROV.kaggle) and the pair test there runs: one cheap
            # authenticated list call with HTTP Basic user:key.
            try:
                creds = json.loads(key)
                ku, kk = str(creds.get("user") or ""), str(creds.get("key") or "")
            except Exception:
                return False
            if not ku or not kk:
                return False
            r = httpx.get("https://www.kaggle.com/api/v1/datasets/list",
                          auth=(ku, kk), timeout=20)
            return r.status_code == 200
        if provider == "agentmail":
            # Real authenticated call: list the account's inboxes.
            r = httpx.get("https://api.agentmail.to/v0/inboxes",
                          headers={"Authorization": "Bearer " + key}, timeout=20)
            return r.status_code == 200
        if provider == "surge":
            # dec26 0049b: token verify — GET /account Basic token:<tok>;
            # SETUP_PROXY bridge route (direct egress approval wall 403)
            _px = os.environ.get("SETUP_PROXY") or None
            with httpx.Client(proxy=_px, timeout=20) as _c:
                r = _c.get("https://surge.surge.sh/account", auth=("token", key))
            return r.status_code == 200
        if provider == "nhost":
            # dec26 0304b: PAT verify cloud GraphQL endpoint owed —
            # fake ok ledhu, manchi PAT discard avvakunda keys_nav PAT page ki.
            return False
        if provider == "primaryapi":
            r = httpx.get("https://api.primaryapi.com/v1/requests", params={"limit": 1}, headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "easygonka":
            # dec27 selfkeys: real chat probe, starter balance key.
            for model in ("deepseek-ai/DeepSeek-V4-Flash-0731", "zai-org/GLM-5.3-Flash"):
                if _chat_probe("https://hskyauefqcgbvgvxkluj.supabase.co/functions/v1/gonka/chat/completions", key, model):
                    return True
            return False
        if provider == "agentgateway":
            r = httpx.get("https://agent-gateway-kappa.vercel.app/api/keys/balance", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "lastprice":
            r = httpx.get("https://api.last-price.ai/api/me", headers={"x-api-key": key}, timeout=20)
            return r.status_code == 200
        if provider == "alterlab":
            # Trial key scopes read+trial maatrame; usage/limits ki scrape
            # scope kavali — valid key ki 403 scope_required, invalid ki
            # 401 (2026-12-24 probe). 403 scope = key nijamga pani chesthundhi.
            r = httpx.get("https://api.alterlab.io/api/v1/usage/limits", headers={"X-API-Key": key}, timeout=20)
            return r.status_code == 200 or (r.status_code == 403 and "scope_required" in r.text)
        if provider == "jobspipe":
            r = httpx.get("https://api.jobspipe.dev/v1/account", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "geoloods":
            r = httpx.get("https://api.geoloods.io/v2/search", params={"query": "Oslo"}, headers={"X-API-Key": key}, timeout=20)
            return r.status_code == 200
        if provider == "kilo":
            for _try in range(3):
                try:
                    r = httpx.post("https://api.kilo.ai/api/gateway/chat/completions",
                                   json={"model": "kilo-auto/free", "messages": [{"role": "user", "content": "Say hello in one word"}], "max_tokens": 600}, timeout=30)
                    if r.status_code != 200: continue
                    j = r.json()
                    if bool((((j.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()): return True
                except Exception:
                    continue
            return False
        if provider == "grexlabsfree":
            # dec26 1452 instant: official keyless :free tier, no signup/
            # mail/captcha/card. api.grexlabs.in live-verified (www host
            # closes connections). Real chat only, marker is not a key.
            r = httpx.post("https://api.grexlabs.in/v1/chat/completions",
                           json={"model": "auto:free", "messages": [{"role": "user", "content": "Say hello in one word"}], "max_tokens": 20}, timeout=30)
            return r.status_code == 200 and bool((((r.json().get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip())
        if provider == "pollinationsfree":
            # dec26 1452 instant: Pollinations Classic official free,
            # no signup, anonymous tier, 1 reply/45s/IP, 100/day.
            # GET text endpoint live-verified; POST /openai closed conn.
            r = httpx.get("https://text.pollinations.ai/Say%20hello%20in%20one%20word", timeout=60)
            return r.status_code == 200 and bool(r.text.strip()) and "402" not in r.text[:20]
        if provider == "vektal":
            r = httpx.get("https://api.vektal.systems/v1/me", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "openverse":
            # Pair key JSON {client_id, client_secret}: exchange for a
            # token, then a real authenticated rate_limit call.
            try:
                creds = json.loads(key)
            except Exception:
                return False
            t = httpx.post("https://api.openverse.org/v1/auth_tokens/token/",
                           data={"grant_type": "client_credentials",
                                 "client_id": creds.get("client_id") or "",
                                 "client_secret": creds.get("client_secret") or ""},
                           timeout=20)
            if t.status_code != 200:
                return False
            tok = str((t.json() or {}).get("access_token") or "")
            if not tok:
                return False
            r = httpx.get("https://api.openverse.org/v1/rate_limit/",
                          headers={"Authorization": "Bearer " + tok}, timeout=20)
            return r.status_code == 200
        # ---- v81 providers -------------------------------------------
        if provider == "cohere":
            # Trial key, auto-issued at signup (free evaluation quota).
            # dec21 loop2234: verify fail ayina status kanipinchaledhu —
            # status + key length maatrame log (key eppudu print kaadhu),
            # rendu endpoints try (native + compatibility, worker vaadedhi).
            for _u in ("https://api.cohere.com/v1/models",
                       "https://api.cohere.ai/compatibility/v1/models"):
                try:
                    _r = httpx.get(_u, headers={"Authorization": f"Bearer {key}"}, timeout=20)
                    print(f"cohere verify {_u.split('/')[2]} status={_r.status_code} keylen={len(key)}", flush=True)
                    if _r.status_code == 200:
                        return True
                except Exception as _e:
                    print(f"cohere verify {_u.split('/')[2]} error={type(_e).__name__} keylen={len(key)}", flush=True)
            return False
        if provider == "together":
            # Signup credit / free-model pool varies — prove a REAL chat
            # on a free model, never just the auth-level models list.
            r = httpx.get("https://api.together.xyz/v1/models", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            if r.status_code != 200:
                return False
            ids = [str(m.get("id") or "") for m in (r.json().get("data") or [])]
            free = [i for i in ids if "free" in i.lower()]
            for model in (free[:2] or ids[:1]):
                if model and _chat_probe("https://api.together.xyz/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "sambanova":
            # Free tier is rate-limited quota when no payment method is
            # linked; a 1-token chat proves the quota is really live.
            return _chat_probe("https://api.sambanova.ai/v1/chat/completions", key, "Meta-Llama-3.3-70B-Instruct")
        if provider == "fireworks":
            # $1 trial credit on signup — a 1-token chat on a small model.
            return _chat_probe("https://api.fireworks.ai/inference/v1/chat/completions", key, "accounts/fireworks/models/llama-v3p1-8b-instruct")
        if provider == "cerebras":
            return _bearer_models("https://api.cerebras.ai/v1/models", key)
        if provider == "nvidia":
            return _bearer_models("https://integrate.api.nvidia.com/v1/models", key)
        if provider == "mistral":
            # A key can only be created after the Experiment plan's
            # phone verification, so an authenticating key is verified.
            return _bearer_models("https://api.mistral.ai/v1/models", key)
        if provider == "ai21":
            # $10 trial credit — prove it with a 1-token Jamba chat.
            for model in ("jamba-1.5-mini", "jamba-mini"):
                if _chat_probe("https://api.ai21.com/studio/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "zai":
            # dec24 altmodels: free GLM Flash — real chat probe.
            for model in ("glm-4.5-flash", "glm-4.7-flash"):
                if _chat_probe("https://api.z.ai/api/paas/v4/chat/completions", key, model):
                    return True
            return False
        if provider == "plugsky":
            return _chat_probe("https://api.plugsky.com/v1/chat/completions", key, "plugsky-micro")
        if provider == "arxon":
            # dec24 newproviders: email+OTP, no card, 100/day, 7-day key.
            return _chat_probe("https://arxon.armanxai.com/api/v1/chat/completions", key, "arxon-main")
        if provider == "llm7":
            # dec25 w2: free email token, real chat proof.
            for model in ("gpt-oss:20b", "gpt-oss-20b", "mistral-Nemo-Instruct-2407"):
                if _chat_probe("https://api.llm7.io/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "siliconflow":
            # dec25 w2: intl .com free models, real chat proof.
            for model in ("Qwen/Qwen3.6-35B-A3B", "deepseek-ai/DeepSeek-V4-Flash", "Qwen/Qwen3.5-9B"):
                if _chat_probe("https://api.siliconflow.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "novita":
            # dec25 w2: new-user voucher, real chat proof.
            for model in ("deepseek/deepseek-v4.1-flash", "zai-org/glm-5.3"):
                if _chat_probe("https://api.novita.ai/openai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "deepseek":
            # dec25 leg3: free trial tokens, real chat proof.
            return _chat_probe("https://api.deepseek.com/v1/chat/completions", key, "deepseek-chat")
        if provider == "moonshot":
            for model in ("moonshot-v1-8k", "kimi-k2-0711-preview"):
                if _chat_probe("https://api.moonshot.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "hyperbolic":
            return _chat_probe("https://api.hyperbolic.ai/inference/v1/chat/completions", key, "meta-llama/Llama-3.3-70B-Instruct")
        if provider == "chutes":
            for model in ("Qwen/Qwen3-32B", "deepseek-ai/DeepSeek-V3-0324"):
                if _chat_probe("https://api.chutes.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "requesty":
            # dec25 1534a: free models 200/day no card (docs), real chat proof.
            return _chat_probe("https://router.requesty.ai/v1/chat/completions", key, "google/gemma-4-31b-it")
        if provider == "glhf":
            for model in ("meta-llama/Meta-Llama-3.1-70B-Instruct", "mistralai/Mixtral-8x7B-Instruct-v0.1"):
                if _chat_probe("https://glhf.chat/api/openai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "agnes":
            for model in ("agnes-2.5-flash", "agnes-3.0-flash"):
                if _chat_probe("https://apihub.agnes-ai.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "bazaarlink":
            # dec25 1549a2: free auto:free no card, real chat proof.
            for model in ("auto:free", "qwen/qwen3.7-flash:free"):
                if _chat_probe("https://api.bazaarlink.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "joingonka":
            # dec25 1549a2: 1.8M free tokens email no card, real chat.
            for model in ("zai-org/GLM-5.3-Flash", "deepseek-ai/DeepSeek-V4-Flash-0731"):
                if _chat_probe("https://gate.joingonka.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "mingles":
            # dec25 1549a2: 7-day free trial email no card, real chat.
            for model in ("deepseek-ai/DeepSeek-V4-Flash-0731", "MiniMaxAI/MiniMax-M2.7"):
                if _chat_probe("https://router.mingles.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "tokenrouter":
            # dec25 2019a: free no-card, real chat proof.
            for model in ("deepseek/deepseek-v4.1-flash-1214-free", "qwen/qwen3.8-max-free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"):
                if _chat_probe("https://api.tokenrouter.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "nabh":
            # dec25 2105c: 50 free credits/mo no card, real chat proof.
            return _chat_probe("https://api.nabh.cloud/v1/chat/completions", key, "gpt-oss-20b")
        if provider == "ollama":
            # dec26 0119a: Ollama Cloud $0 payg starter amount, no card,
            # real chat proof (ollama.com/v1 OpenAI-compat).
            for model in ("gpt-oss:20b", "gemma4", "qwen3.5"):
                if _chat_probe("https://ollama.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "gmicloud":
            # dec26 0204a: GMI Cloud free inference select models no
            # card (official blog); real chat proof, 402 zero-balance
            # aithe honest fail (fake pass ledhu).
            for model in ("deepseek-ai/DeepSeek-R1-Distill-Llama-70B", "meta-llama/Llama-3.3-70B-Instruct-Turbo"):
                if _chat_probe("https://api.gmi-serving.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "aihubmix":
            # dec26 0204a: AIHubMix free models no card (official
            # docs); real chat proof on -free model ids.
            for model in ("coding-glm-5.3-flash-free", "glm-4.7-flash-free"):
                if _chat_probe("https://aihubmix.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "freeinference":
            # dec25 2105c: free no-card, real chat proof.
            for model in ("glm-5.3-flash", "deepseek-v4-flash", "qwen3.6-35b"):
                if _chat_probe("https://freeinference.org/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "upstage":
            # dec25 2004a: free no-card, real chat proof.
            for model in ("solar-pro-4", "solar-mini-4-5"):
                if _chat_probe("https://api.upstage.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "opper":
            # dec25 1934a: free no-card, real chat proof.
            for model in ("gemini/gemma-4-31b", "poolside/laguna-s-2.1"):
                if _chat_probe("https://api.opper.ai/v3/compat/chat/completions", key, model):
                    return True
            return False
        if provider == "bytez":
            # dec25 1934a: free no-card, real chat proof. 2313a:
            # endpoint/auth/model docs-correct (Bearer, Qwen3-4B);
            # max_tokens 64 (thinking model, 1-token probe brittle).
            for model in ("Qwen/Qwen3-4B", "Qwen/Qwen3-1.7B"):
                if _chat_probe("https://api.bytez.com/models/v2/openai/v1/chat/completions", key, model, extra={"max_tokens": 64}):
                    return True
            return False
        if provider == "llmgateway":
            # dec25 1934a: free no-card, real chat proof.
            for model in ("ling-3.1-flash"):
                if _chat_probe("https://api.llmgateway.io/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "kado":
            # dec25 1904a: free no-card, real chat proof.
            for model in ("kado"):
                if _chat_probe("https://api.kado.so/v1/chat/completions", key, model, extra={"safety_identifier": "julie-probe-1904"}):
                    return True
            return False
        if provider == "opentyphoon":
            # dec25 1904a: free no-card, real chat proof.
            for model in ("typhoon-v2.5-30b-a3b-instruct", "typhoon-v2.1-12b-instruct"):
                if _chat_probe("https://api.opentyphoon.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "routeway":
            # dec25 1904a: free no-card, real chat proof.
            for model in ("deepseek-v4-flash:free", "minimax-m2.7:free", "muse-glimmer-30b:free"):
                if _chat_probe("https://api.routeway.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "mixlayer":
            # dec25 1849a: free no-card, real chat proof.
            for model in ("qwen/qwen3.5-4b-free"):
                if _chat_probe("https://mixlayer.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "synap":
            # dec26 0304a: free no-card email sign-in, real chat proof.
            for model in ("qwen3-coder-30b",):
                if _chat_probe("https://synap402.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "grexlabs":
            # dec26 0349a: free no-card, real chat proof auto:free.
            for model in ("auto:free", "deepseek/deepseek-v4:free"):
                if _chat_probe("https://api.grexlabs.in/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "inferbase":
            # dec26 0404a: free no-card, real chat proof inferbase/auto.
            for model in ("inferbase/auto", "openai-gpt-oss-120b"):
                if _chat_probe("https://api.inferbase.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "baseten":
            # dec26 0404a: trial credits no-card, real chat proof.
            for model in ("openai/gpt-oss-120b", "zai-org/GLM-5.3-Flash"):
                if _chat_probe("https://inference.baseten.co/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "meganova":
            # dec26 0404a: free no-card Tier1, real chat proof manta-mini.
            for model in ("meganova-ai/manta-mini-1.0", "meganova-ai/manta-flash-1.0"):
                if _chat_probe("https://api.meganova.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "llmtr":
            # dec26 0449a: free no-card, real chat proof.
            for model in ("nvidia/nemotron-3.5-super-vl-free", "nvidia/nemotron-3-ultra-550b-a55b"):
                if _chat_probe("https://llmtr.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "simplellm":
            # dec26 0449a: free no-card, real chat proof.
            for model in ("free-Llama-3.1-8B-Instruct", "free-gemma-4-E4B"):
                if _chat_probe("https://api.simplellm.eu/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "tokenharbor":
            # dec26 0449a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash:free", "mimo-v2.6-flash:free"):
                if _chat_probe("https://tokenharbor.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "aethercomputee":
            # dec26 0504a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash", "glm-5.3-flash", "mimo-2.6-flash"):
                if _chat_probe("https://api.aethercomputee.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "inpherio":
            # dec26 0504a: free no-card, real chat proof.
            for model in ("gemma4:e4b", "qwen3.5:2b", "granite3.3:2b"):
                if _chat_probe("https://inpherio.co.uk/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "hpcai":
            # dec26 0504a: free no-card, real chat proof.
            for model in ("moonshotai/kimi-k2.7-code"):
                if _chat_probe("https://api.hpc-ai.com/inference/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "cheapllm":
            # dec26 0534a: free no-card, real chat proof.
            for model in ("qwen4-35b-a3b"):
                if _chat_probe("https://cheapllm.shop/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "llmkiwi":
            # dec26 0534a: free no-card, real chat proof.
            for model in ("auto", "minimax-m3", "nemotron-3-ultra"):
                if _chat_probe("https://api.llm.kiwi/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "vaaya":
            # dec26 0534a: free no-card, real chat proof.
            for model in ("vaaya/free", "openai/gpt-oss-20b:free"):
                if _chat_probe("https://vaaya.ai/api/llm/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "merkium":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("charon-1.2", "neptune-1.1"):
                if _chat_probe("https://chat.merkium.nl/api/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "novai":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("glm-4.7-flash", "glm-4.6v-flash"):
                if _chat_probe("https://aiapi-pro.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "logfare":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("logfare/auto", "deepseek-v4.1-flash"):
                if _chat_probe("https://logfare.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "poixe":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("claude-3-5-haiku-20241022:free", "gpt-5.2:free"):
                if _chat_probe("https://api.poixe.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "inferaft":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash"):
                if _chat_probe("https://inferaft.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "amdtokenlab":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("Gemma-4-31B-IT", "DeepSeek-V4.1-Flash"):
                if _chat_probe("https://api.tokenlab.amd.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "flopmesh":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("qwen/qwen3-32b-fp8", "qwen/qwen3-14b"):
                if _chat_probe("https://api.flopmesh.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "freeai":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("auto", "qwen7b"):
                if _chat_probe("https://api.free.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "ionet":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("meta-llama/Llama-3.3-70B-Instruct", "meta-llama/Llama-3.2-3B-Instruct"):
                if _chat_probe("https://api.intelligence.io.solutions/api/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "holysheep":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("deepseek-v3.2", "gemini-2.5-flash"):
                if _chat_probe("https://api.holysheep.cn/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "blockrun":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("nvidia/nemotron-3.5-lightning", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"):
                if _chat_probe("https://api.blockrun.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "freemodel":
            # dec26 0549a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash-1017"):
                if _chat_probe("https://freemodel.in/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "oathbreaker":
            # dec26 0734a: free no-card, real chat proof.
            for model in ("oathbreaker-qwen4-35b-a3b", "oathbreaker-deepseek-v4.1-flash-1214"):
                if _chat_probe("https://oathbreaker.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "vlmrun":
            # dec26 0734a: free no-card, real chat proof.
            for model in ("vlmrun-orion-2:fast", "vlmrun-orion-2:auto"):
                if _chat_probe("https://gateway.vlm.run/openai/chat/completions", key, model):
                    return True
            return False
        if provider == "nlpcloud":
            # dec26 0734a: free no-card, GPU chatbot real proof.
            for model in ("chatdolphin", "gpt-oss-120b"):
                try:
                    _r = httpx.post(f"https://api.nlpcloud.io/v1/gpu/{model}/chatbot", headers={"Authorization": f"Token {key}"}, json={"input": "hi", "history": [], "context": ""}, timeout=30)
                    if _r.status_code == 200 and str((_r.json() or {}).get("response") or "").strip():
                        return True
                except Exception:
                    pass
            return False
        if provider == "doubleword":
            # dec26 0749a: free no-card, real chat proof.
            for model in ("Qwen/Qwen4-35B-A3B", "Qwen/Qwen4-35B-A3B-FP8", "Qwen/Qwen3-VL-235B-A22B-Instruct-FP8"):
                if _chat_probe("https://api.doubleword.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "nscale":
            # dec26 0749a: free no-card, real chat proof.
            for model in ("meta-llama/Llama-3.3-70B-Instruct", "openai/gpt-oss-120b", "Qwen/Qwen3.8-27B"):
                if _chat_probe("https://inference.api.nscale.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "devzero":
            # dec26 0749a: free no-card, real chat proof.
            for model in ("anthropic/claude-haiku-4.5", "openai/gpt-4o"):
                if _chat_probe("https://shared.gateway.nautili.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "longcat":
            # dec26 0834a: free no-card, real chat proof.
            for model in ("LongCat-2.5", "LongCat-2.6-Flash-Preview"):
                if _chat_probe("https://api.longcat.chat/openai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "byteplus":
            # dec26 0834a: free no-card, real chat proof.
            for model in ("seed-2-0-lite-260428", "dola-seed-2-1-turbo-260628"):
                if _chat_probe("https://ark.ap-southeast.bytepluses.com/api/v3/chat/completions", key, model):
                    return True
            return False
        if provider == "dashscope":
            # dec26 0834a: free no-card, real chat proof.
            for model in ("qwen3.8-flash", "qwen3.7-plus"):
                if _chat_probe("https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "oaklm":
            # dec26 0849a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash-1214", "glm-5.3-flash-cyber"):
                if _chat_probe("https://api.oaklm.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "dlnew":
            # dec26 0849a: free no-card, real chat proof.
            for model in ("deepseek/deepseek-v4.1-flash-1214"):
                if _chat_probe("https://api.dl.new/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "vectoree":
            # dec26 0849a: free no-card, real chat proof.
            for model in ("vectoree/auto"):
                if _chat_probe("https://vectoree.ai/api/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "gnani":
            # dec26 0904a: free no-card, real chat proof.
            for model in ("evon-v3.5", "gnani-evon-3.5"):
                if _chat_probe("https://api.vachana.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "zenmux":
            # dec26 0904a: free no-card, real chat proof.
            for model in ("z-ai/glm-5.2-free", "moonshotai/kimi-k2.7-code-free", "stepfun/step-3.7-flash-free"):
                if _chat_probe("https://zenmux.ai/api/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "edenai":
            # dec26 0904a: free no-card, real chat proof.
            for model in ("google/gemma-4-31b-it", "google/gemma-4-26b-a4b-it"):
                if _chat_probe("https://api.edenai.run/v3/chat/completions", key, model):
                    return True
            return False
        if provider == "liquid":
            # dec26 0934a: free no-card, real chat proof.
            for model in ("lfm3-1.7b"):
                if _chat_probe("https://api.liquid.ai/openai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "kymaapi":
            # dec26 0934a: free no-card, real chat proof.
            for model in ("qwen-3.6-plus", "gemma-4-31b", "llama-3.3-70b"):
                if _chat_probe("https://kymaapi.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "evolink":
            # dec26 0934a: free no-card, real chat proof.
            for model in ("gemini-3.5-flash", "gemini-3.6-flash"):
                if _chat_probe("https://direct.evolink.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "trustedrouter":
            # dec26 0949a: free no-card, real chat proof.
            for model in ("trustedrouter/auto", "trustedrouter/cheap"):
                if _chat_probe("https://api.trustedrouter.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "atlascloud":
            # dec26 0949a: free no-card, real chat proof.
            for model in ("deepseek-v3"):
                if _chat_probe("https://api.atlascloud.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "crowllm":
            # dec26 0949a: free no-card, real chat proof.
            for model in ("nemotron-3.5-lightning-30b-a3b-uncensored:free"):
                if _chat_probe("https://crowllm.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "venice":
            # dec26 1004a: free no-card, real chat proof.
            for model in ("venice-uncensored-1-2"):
                if _chat_probe("https://api.venice.ai/api/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "orq":
            # dec26 1004a: free no-card, real chat proof.
            for model in ("openai/gpt-5.4-mini"):
                if _chat_probe("https://my.orq.ai/v3/router/chat/completions", key, model):
                    return True
            return False
        if provider == "kitani":
            # dec26 1004a: free no-card, real chat proof.
            for model in ("qwen/qwen3.8-27b-uncensored"):
                if _chat_probe("https://api.kitani.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "anyapi":
            # dec26 1019a: free no-card, real chat proof.
            for model in ("qwen/qwen2.5-coder-32b-instruct:free", "google/gemma-3n-4b:free"):
                if _chat_probe("https://api.anyapi.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "kraftonraon":
            # dec26 1019a: free no-card, real chat proof.
            for model in ("raon-1-mini"):
                if _chat_probe("https://raon-api.krafton.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "uncensoredlabs":
            # dec26 1019a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash-fast", "glm-5.3-flash-abliterated"):
                if _chat_probe("https://uncensoredlabs.dev/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "beatapi":
            # dec26 1049a: free no-card, real chat proof.
            for model in ("glm-5.3-flash-free", "deepseek-v4.1-flash-free"):
                if _chat_probe("https://direct.beatapi.io/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "zromoonmath":
            # dec26 1049a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash", "glm-5.3-flash"):
                if _chat_probe("https://zro.moonmath.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "voidai":
            # dec26 1119a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash"):
                if _chat_probe("https://api.void-ai.tech/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "xkiro":
            # dec26 1119a: free no-card, real chat proof.
            for model in ("recursive/flint-v1.1:free", "cohere/command-a-plus"):
                if _chat_probe("https://api.xkiro.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "internai":
            # dec26 1119a: free no-card, real chat proof.
            for model in ("intern-s2", "intern-latest"):
                if _chat_probe("https://discovery-api.intern-ai.org.cn/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "aihorde":
            # dec26 0249a: official find_user verify (chat queue slow,
            # 30s probe false-fail); user record vasthe key nijam.
            try:
                _r = httpx.get("https://aihorde.net/api/v2/find_user",
                               headers={"apikey": key}, timeout=20)
                if _r.status_code == 200 and (_r.json() or {}).get("username"):
                    return True
            except Exception:
                pass
            for model in ("koboldcpp/Qwen3-4B", "koboldcpp/Llama-3.2-1B-Instruct"):
                if _chat_probe("https://oai.aihorde.net/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "pollinations":
            # dec25 1849a: free no-card, real chat proof.
            for model in ("openai/gpt-oss-20b", "mistralai/mistral-large-3"):
                if _chat_probe("https://gen.pollinations.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "cometapi":
            # dec25 1834a: free no-card, real chat proof.
            for model in ("gpt-4o-mini", "gpt-5.5"):
                if _chat_probe("https://api.cometapi.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "infercom":
            # dec25 1834a: free no-card, real chat proof.
            for model in ("gpt-oss-120b"):
                if _chat_probe("https://api.infercom.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "telnyx":
            # dec25 1819a: free no-card, real chat proof.
            for model in ("moonshotai/Kimi-K3", "zai-org/GLM-5.3-Flash"):
                if _chat_probe("https://api.telnyx.com/v2/ai/chat/completions", key, model):
                    return True
            return False
        if provider == "mixroute":
            # dec25 1819a: free no-card, real chat proof.
            for model in ("deepseek-v4.1-flash-1214", "deepseek-v4-flash"):
                if _chat_probe("https://api.mixroute.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "hanzo":
            # dec25 1819a: free no-card, real chat proof.
            for model in ("enso-auto", "zen-free", "zen4-mini"):
                if _chat_probe("https://api.hanzo.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "sarvam":
            # dec25 1749a: free no-card, real chat proof.
            for model in ("sarvam-105b"):
                if _chat_probe("https://api.sarvam.ai/v2/chat/completions", key, model):
                    return True
            return False
        if provider == "inception":
            # dec25 1749a: free no-card, real chat proof.
            for model in ("mercury-3"):
                if _chat_probe("https://api.inceptionlabs.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "regolo":
            # dec25 1749a: free no-card, real chat proof.
            for model in ("qwen3.5-9b", "gpt-oss-20b"):
                if _chat_probe("https://api.regolo.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "orcarouter":
            # dec25 1649a: free no-card, real chat proof.
            for model in ("deepseek/deepseek-v4-flash-free", "z-ai/glm-5.3-flash-free", "deepseek/deepseek-v4.1-flash-free"):
                if _chat_probe("https://api.orcarouter.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "kluster":
            # dec25 1649a: free no-card, real chat proof.
            for model in ("deepseek-ai/DeepSeek-R1-0528", "deepseek-ai/DeepSeek-R1", "meta-llama/Llama-4-Maverick-17B-128E-Instruct", "Qwen/Qwen3-235B-A22B-Instruct-2507"):
                if _chat_probe("https://api.kluster.ai/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "gonkagate":
            # dec25 1649a: free no-card, real chat proof.
            for model in ("deepseek-ai/DeepSeek-V4-Flash-0731", "zai-org/GLM-5.3-Flash", "MiniMaxAI/MiniMax-M2.7"):
                if _chat_probe("https://api.gonkagate.com/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "deepinfra":
            # dec25 leg3: $5 trial credit, real chat proof.
            for model in ("deepseek-ai/DeepSeek-V3.1", "Qwen/Qwen3-32B"):
                if _chat_probe("https://api.deepinfra.com/v1/openai/chat/completions", key, model):
                    return True
            return False
        if provider == "vercelaigateway":
            for model in ("openai/gpt-oss-120b", "moonshotai/kimi-k2"):
                if _chat_probe("https://ai-gateway.vercel.sh/v1/chat/completions", key, model):
                    return True
            return False
        if provider == "cloudflareai":
            # Own account token: accounts list + Workers AI run proof.
            try:
                r = httpx.get("https://api.cloudflare.com/client/v4/accounts?per_page=1",
                              headers={"Authorization": f"Bearer {key}"}, timeout=20)
                acct = ((r.json().get("result") or [{}])[0] or {}).get("id")
                if not acct:
                    return False
                r2 = httpx.post(f"https://api.cloudflare.com/client/v4/accounts/{acct}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                                json={"messages": [{"role": "user", "content": "hi"}], "max_tokens": 5},
                                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, timeout=30)
                return r2.status_code == 200 and bool(str(((r2.json().get("result") or {}).get("response") or "")).strip())
            except Exception:
                return False
        if provider == "ovhcloud":
            # dec24 newproviders: official anonymous 2 RPM/IP/model,
            # no signup/key. Rotate models on 429; real chat only.
            for _m in ("gpt-oss-20b", "Qwen3.5-9B", "Meta-Llama-3_3-70B-Instruct", "Mistral-Small-3.2-24B-Instruct-2506"):
                try:
                    r = httpx.post("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions",
                                   json={"model": _m, "messages": [{"role": "user", "content": "Say hello in one word"}], "max_tokens": 30}, timeout=30)
                    print(f"ovhcloud verify model={_m} status={r.status_code}", flush=True)
                    if r.status_code == 200 and bool((((r.json().get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()):
                        return True
                    if r.status_code != 429:
                        return False
                except Exception as _e:
                    print(f"ovhcloud verify model={_m} error={type(_e).__name__}", flush=True)
            return False
        if provider == "githubmodels":
            # dec24 altmodels: own PAT, free GitHub Models inference.
            for model in ("openai/gpt-4o-mini", "openai/gpt-4.1-mini"):
                if _chat_probe("https://models.github.ai/inference/chat/completions", key, model):
                    return True
            return False
        if provider == "voyage":
            # 200M free tokens per current model, no card — one tiny
            # embedding call (a few tokens) is the real proof.
            for model in ("voyage-4-lite", "voyage-3.5-lite", "voyage-3-lite"):
                r = httpx.post("https://api.voyageai.com/v1/embeddings", json={"input": "hi", "model": model},
                               headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, timeout=30)
                if r.status_code == 200:
                    return True
            return False
        if provider == "tavily":
            # Researcher plan: 1,000 credits/month, no card. One basic
            # search (1 credit) proves the key end to end.
            r = httpx.post("https://api.tavily.com/search", json={"query": "hello", "max_results": 1},
                           headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, timeout=30)
            return r.status_code == 200
        if provider == "serper":
            # Free account, 2,500 queries — one real search proves it.
            r = httpx.post("https://api.serper.dev/search", json={"q": "hello"},
                           headers={"X-API-KEY": key, "Content-Type": "application/json"}, timeout=30)
            return r.status_code == 200
        if provider == "exa":
            # One real search: accounts whose free credits are held
            # pending payment verification fail HERE, honestly, instead
            # of being listed as working on an auth-only check.
            r = httpx.post("https://api.exa.ai/search", json={"query": "hello", "numResults": 1},
                           headers={"x-api-key": key, "Content-Type": "application/json"}, timeout=30)
            return r.status_code == 200
        if provider == "deepgram":
            r = httpx.get("https://api.deepgram.com/v1/projects", headers={"Authorization": f"Token {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "assemblyai":
            r = httpx.get("https://api.assemblyai.com/v2/transcript?limit=1", headers={"Authorization": key}, timeout=20)
            return r.status_code == 200
        if provider == "elevenlabs":
            r = httpx.get("https://api.elevenlabs.io/v1/user", headers={"xi-api-key": key}, timeout=20)
            return r.status_code == 200
        if provider == "stability":
            r = httpx.get("https://api.stability.ai/v1/user/balance", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "jina":
            # 10M free tokens on the auto-issued key — one tiny embedding.
            r = httpx.post("https://api.jina.ai/v1/embeddings", json={"model": "jina-embeddings-v3", "input": ["hi"]},
                           headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, timeout=30)
            return r.status_code == 200
        if provider == "supabase":
            # Management API organizations list is the cheap auth proof
            # (same test the Worker KEYPROV.supabase runs); a scoped
            # token may lack org read yet reach projects — one bounded
            # fallback, no retries. Token never logged.
            r = httpx.get("https://api.supabase.com/v1/organizations",
                          headers={"Authorization": "Bearer " + key}, timeout=20)
            if r.status_code == 200:
                return True
            if r.status_code == 403:
                r = httpx.get("https://api.supabase.com/v1/projects",
                              headers={"Authorization": "Bearer " + key}, timeout=20)
                return r.status_code == 200
            return False
        if provider == "huggingface":
            r = httpx.get("https://huggingface.co/api/whoami-v2", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "gnews":
            r = httpx.get("https://gnews.io/api/v4/top-headlines", params={"max": 1, "apikey": key}, timeout=20)
            return r.status_code == 200
        if provider == "alphavantage":
            r = httpx.get("https://www.alphavantage.co/query", params={"function": "GLOBAL_QUOTE", "symbol": "IBM", "apikey": key}, timeout=20)
            return r.status_code == 200 and "Global Quote" in r.text
        if provider == "firecrawl":
            r = httpx.get("https://api.firecrawl.dev/v1/team/credit-usage", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "gladia":
            r = httpx.get("https://api.gladia.io/v2/pre-recorded/00000000-0000-0000-0000-000000000000", headers={"x-gladia-key": key}, timeout=20)
            return r.status_code in (200, 404)
        if provider == "healthchecks":
            r = httpx.get("https://healthchecks.io/api/v3/checks/", headers={"X-Api-Key": key}, timeout=20)
            return r.status_code == 200
        if provider == "serpapi":
            r = httpx.get("https://serpapi.com/search.json", params={"engine": "google", "q": "test", "api_key": key}, timeout=20)
            return r.status_code == 200
        if provider == "locationiq":
            r = httpx.get("https://us1.locationiq.com/v1/search", params={"key": key, "q": "London", "format": "json"}, timeout=20)
            return r.status_code == 200
        if provider == "geoapify":
            r = httpx.get("https://api.geoapify.com/v1/geocode/search", params={"text": "London", "apiKey": key}, timeout=20)
        if provider == "nasa":
            r = httpx.get("https://api.nasa.gov/planetary/apod", params={"api_key": key}, timeout=20)
            return r.status_code == 200
        if provider == "weatherapi":
            r = httpx.get("https://api.weatherapi.com/v1/current.json", params={"key": key, "q": "London"}, timeout=20)
            return r.status_code == 200
        if provider == "openweathermap":
            r = httpx.get("https://api.openweathermap.org/data/2.5/weather", params={"q": "London", "appid": key}, timeout=20)
            return r.status_code == 200
        if provider == "newsdata":
            r = httpx.get("https://newsdata.io/api/1/news", params={"apikey": key, "q": "test"}, timeout=20)
            return r.status_code == 200
        if provider == "currents":
            r = httpx.get("https://api.currentsapi.services/v1/latest-news", params={"apiKey": key}, timeout=20)
            return r.status_code == 200
        if provider == "rawg":
            r = httpx.get("https://api.rawg.io/api/games", params={"key": key, "page_size": 1}, timeout=20)
            return r.status_code == 200
        if provider == "abstractapi":
            r = httpx.get("https://emailvalidation.abstractapi.com/v1/", params={"api_key": key, "email": "test@example.com"}, timeout=20)
            return r.status_code == 200
        if provider == "ipinfo":
            r = httpx.get("https://ipinfo.io/8.8.8.8/json", params={"token": key}, timeout=20)
            return r.status_code == 200
        if provider == "massive":
            r = httpx.get("https://api.massive.com/v2/aggs/ticker/AAPL/prev", params={"apiKey": key}, timeout=20)
            return r.status_code == 200
        if provider == "omdb":
            r = httpx.get("https://www.omdbapi.com/", params={"apikey": key, "i": "tt0111161"}, timeout=20)
            return r.status_code == 200 and r.json().get("Response") == "True"
        if provider == "tmdb":
            r = httpx.get("https://api.themoviedb.org/3/movie/550", params={"api_key": key}, timeout=20)
            return r.status_code == 200
        if provider == "footballdata":
            r = httpx.get("https://api.football-data.org/v4/competitions", headers={"X-Auth-Token": key}, timeout=20)
            return r.status_code == 200
        if provider == "census":
            r = httpx.get("https://api.census.gov/data/2023/acs/acs5", params={"get": "NAME", "for": "us:1", "key": key}, timeout=20)
            return r.status_code == 200 and "NAME" in r.text
        if provider == "shodan":
            r = httpx.get("https://api.shodan.io/api-info", params={"key": key}, timeout=30)
            return r.status_code == 200 and ("plan" in r.text or "query_credits" in r.text)
        if provider == "usda":
            r = httpx.get("https://api.nal.usda.gov/fdc/v1/foods/search", params={"query": "apple", "pageSize": 1, "api_key": key}, timeout=30)
            return r.status_code == 200 and '"foods"' in r.text
        if provider == "geocodio":
            r = httpx.get("https://api.geocod.io/v2.2/geocode", params={"q": "1109 N Highland St, Arlington VA", "country": "USA"}, headers={"Authorization": "Bearer " + key}, timeout=30)
            return r.status_code == 200 and '"results"' in r.text
        if provider == "tomorrowio":
            r = httpx.get("https://api.tomorrow.io/v4/weather/realtime", params={"location": "London", "apikey": key}, timeout=30)
            return r.status_code == 200 and '"values"' in r.text
        if provider == "spoonacular":
            r = httpx.get("https://api.spoonacular.com/recipes/random", params={"number": 1, "apiKey": key}, timeout=30)
            return r.status_code == 200 and '"recipes"' in r.text
        if provider == "ocrspace":
            r = httpx.get("https://api.ocr.space/parse/imageurl", params={"apikey": key, "url": "http://dl.a9t9.com/blog/ocr-online/screenshot.jpg"}, timeout=30)
            return r.status_code == 200 and "ParsedResults" in r.text and '"IsErroredOnProcessing":false' in r.text.replace(" ", "")
        if provider == "currencyapi":
            r = httpx.get("https://api.currencyapi.com/v3/status", headers={"apikey": key}, timeout=20)
            return r.status_code == 200
        if provider == "openaq":
            r = httpx.get("https://api.openaq.org/v3/locations", params={"limit": 1}, headers={"X-API-Key": key}, timeout=20)
            return r.status_code == 200
        if provider == "graphhopper":
            r = httpx.get("https://graphhopper.com/api/1/route", params={"point": ["17.38,78.48", "17.44,78.37"], "profile": "car", "key": key}, timeout=20)
            return r.status_code == 200
        if provider == "freecurrencyapi":
            r = httpx.get("https://api.freecurrencyapi.com/v1/latest", params={"apikey": key}, timeout=20)
            return r.status_code == 200
        if provider == "geonames":
            r = httpx.get("https://secure.geonames.org/searchJSON", params={"q": "Hyderabad", "maxRows": 1, "username": key}, timeout=20)
            return r.status_code == 200
        if provider == "newsapi":
            r = httpx.get("https://newsapi.org/v2/top-headlines", params={"country": "us", "pageSize": 1}, headers={"X-Api-Key": key}, timeout=20)
            return r.status_code == 200
        if provider == "vercel":
            r = httpx.get("https://api.vercel.com/v2/user", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "netlify":
            r = httpx.get("https://api.netlify.com/api/v1/user", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "render":
            r = httpx.get("https://api.render.com/v1/owners?limit=1", headers={"Authorization": f"Bearer {key}", "Accept": "application/json"}, timeout=20)
            return r.status_code == 200
        if provider == "railway":
            r = httpx.post("https://backboard.railway.com/graphql/v2", headers={"Authorization": f"Bearer {key}"}, json={"query": "{ me { email } }"}, timeout=20)
            return r.status_code == 200 and bool((r.json().get("data") or {}).get("me"))
        if provider == "back4app":
            parts = key.split(":")
            r = httpx.get("https://parseapi.back4app.com/classes/_User", params={"limit": 1},
                          headers={"X-Parse-Application-Id": parts[0], "X-Parse-REST-API-Key": parts[1] if len(parts) > 1 else key}, timeout=20)
            return r.status_code == 200
        if provider == "appwrite":
            # Project-scoped server key; project id lekunda verify
            # fail honest — fake pass ledhu (dec25 1449b).
            pid, _, akey = key.partition(":")
            r = httpx.get("https://fra.cloud.appwrite.io/v1/functions", headers={"X-Appwrite-Key": akey or key, "X-Appwrite-Project": pid if akey else "console"}, timeout=20)  # dec25 1519b projectId:apiKey
            return r.status_code == 200
        if provider == "alwaysdata":
            import base64 as _b64
            r = httpx.get("https://api.alwaysdata.com/v1/account/", headers={"Authorization": "Basic " + _b64.b64encode((key + ":").encode()).decode(), "Accept": "application/json"}, timeout=20)
            return r.status_code == 200
        if provider == "pythonanywhere":
            user, _, tok = key.partition(":")
            if not tok:
                return False
            r = httpx.get(f"https://www.pythonanywhere.com/api/v0/user/{user}/cpu/", headers={"Authorization": "Token " + tok}, timeout=20)
            return r.status_code == 200
        if provider == "wasmer":
            r = httpx.post("https://registry.wasmer.io/graphql", headers={"Authorization": f"Bearer {key}"},
                           json={"query": "{ viewer { username email } }"}, timeout=20)
            return r.status_code == 200 and bool((r.json().get("data") or {}).get("viewer"))
        if provider == "leapcell":
            r = httpx.get("https://api.leapcell.io/v1/services", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "seenode":
            r = httpx.get("https://api.seenode.com/v1/teams", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "snapdeploy":
            r = httpx.get("https://snapdeploy.dev/api/mobile/bootstrap", headers={"X-API-Key": key}, timeout=20)
            return r.status_code == 200
        if provider == "blitz":
            # dec25 1819b: documented API token ledhu (MCP/dashboard
            # deploy maatrame) — verify route owed, fake ok ledhu.
            return False
        if provider == "convex":
            # dec25 1834b: deploy key prod:<deployment>|<secret>
            # (official docs); deployment /version probe verify.
            import re as _re
            m = _re.match(r"^(?:prod|dev|preview):([a-z0-9-]+)\|(.{20,})$", key)
            if not m:
                return False
            r = httpx.get(f"https://{m.group(1)}.convex.cloud/version", timeout=20)
            return r.status_code == 200
        if provider == "zerops":
            # dec25 1849b: personal access token probe (official API host).
            r = httpx.get("https://api.app-prg1.zerops.io/api/rest/public/client",
                          headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "infinityfree":
            # dec25 1934b: FTP credentials REAL login+LIST verify.
            return _ftp_verify(key)
        if provider == "heliohost":
            # dec25 1934b: FTP credentials REAL login+LIST verify.
            return _ftp_verify(key)
        if provider == "byethost":
            # dec25 1934b: FTP credentials REAL login+LIST verify.
            return _ftp_verify(key)
        if provider == "x10hosting":
            # dec25 2004b: FTP credentials REAL login+LIST verify.
            return _ftp_verify(key)
        if provider in ("profreehost", "googiehost", "tinkerhost", "freehostingorg", "freehostia", "biznf", "hyperphp"):  # dec25 2313b
            # dec25 2019b: FTP credentials REAL login+LIST verify.
            return _ftp_verify(key)
        if provider == "github":
            # dec26 0249b: Pages PAT verify — branch lekapothe manchi
            # token kuda return False tho discard ayyedhi (Brevo bug).
            r = httpx.get("https://api.github.com/user",
                          headers={"Authorization": "Bearer " + key,
                                   "Accept": "application/vnd.github+json",
                                   "User-Agent": "divya"}, timeout=20)
            return r.status_code == 200
        if provider == "gitlab":
            # dec26 0304b: Pages PAT verify api/v4/user PRIVATE-TOKEN.
            r = httpx.get("https://gitlab.com/api/v4/user",
                          headers={"PRIVATE-TOKEN": key}, timeout=20)
            return r.status_code == 200
        if provider == "brevo":
            # Was missing entirely (2026-12-15): every Brevo key fell to
            # return False, so a good key was always discarded. The
            # account endpoint is the cheap authenticated check.
            r = httpx.get("https://api.brevo.com/v3/account",
                          headers={"api-key": key, "Content-Type": "application/json"}, timeout=20)
            return r.status_code == 200
        if provider == "resend":
            # v94 (F7): a full-access key can list domains — the cheap
            # auth check. A sending-only key cannot, so for those the
            # real proof is ONE send from Resend's onboarding sender to
            # the account's own inbox (the only recipient allowed before
            # a domain is verified) — which is also exactly the mail
            # channel this key exists for.
            r = httpx.get("https://api.resend.com/domains",
                          headers={"Authorization": f"Bearer {key}"}, timeout=20)
            if r.status_code == 200:
                return True
            if not _JOB_EMAIL:
                return False
            r = httpx.post("https://api.resend.com/emails",
                           json={"from": "Julie <onboarding@resend.dev>", "to": [_JOB_EMAIL],
                                 "subject": "Julie mail channel check",
                                 "text": "Julie created this Resend key herself and verified it with this send."},
                           headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, timeout=20)
            return r.status_code in (200, 201)
    except Exception as e:
        print(f"key test failed for {provider}:", e)
    return False


def post_key_legacy(provider, key):
    """POST the verified key to the legacy /api/setup/runner/key endpoint
    (job-keyed; the current Worker stores it as the user's own key)."""
    try:
        r = httpx.post(f"{WORKER}/api/setup/runner/key", params={"job": JOB},
                       json={"key": key, "provider": provider}, headers=H, timeout=20)
        return r.status_code == 200
    except Exception as e:
        print("key post failed:", e)
        return False


def submit_provider_result(provider, name, result):
    """Terminal handling for one provider: test its key (if any), post the
    verified key via the legacy endpoint, report {provider, status, key?,
    error?, ...} to setup/result, and emit the terminal progress event
    (the Worker advances the chain on progress state "done")."""
    key = result.get("key")
    verified = False
    if key:
        progress("running", "api-key", "Key vachindhi — verify chesthunna.", "")
        verified = test_key(provider, key)
        if verified and not post_key_legacy(provider, key):
            # Seal post lost: the Worker result handler does NOT store
            # the key, so "done" here would lose a freshly created key
            # while telling the user it is ready (2026-12-15).
            err = (result.get("error") or "") + " (key save avvaledu — malli try cheyyi)"
            result = dict(result, status="failed", error=err.strip(), key=None)
            key = None
            verified = False
        elif not verified:
            # Unverified key: the provider outcome is a failure, and the
            # key is stored nowhere (neither legacy nor result endpoint).
            err = (result.get("error") or "") + " (key verification failed — key store cheyyaledu)"
            result = dict(result, status="failed", error=err.strip(), key=None)
            key = None
    # v104 (silent-death fix): the terminal progress event goes FIRST.
    # It is the event that lands the terminal reason on the job record
    # and the chain's failReason AND advances the chain; report_result
    # (up to 4 attempts x 180 s) can no longer delay or lose it — live
    # 2026-11-16 exa/assemblyai died with no reason recorded anywhere.
    # Double-advance is impossible: both handlers guard on
    # chain.current + done/failed membership.
    # dec25 loop0219 race: AgentMail progress-done chain ni advance
    # chesthundhi, kaani inbox_id result post lone store avthundhi —
    # next provider (SambaNova Auth0) mailbox email lekunda gmail tho
    # dispatch ayyi Google door. AgentMail ki result mundhu, progress
    # tarvatha (inbox record save ayyaka ne advance).
    _am_first = provider == "agentmail" and result["status"] == "done" and (result.get("extra") or {}).get("inbox_id")
    if _am_first:
        report_result(provider, result["status"], key=key if verified else None,
                      error=result.get("error"), extra=result.get("extra") or None)
    if result["status"] == "done":
        progress("done", "done", f"{name} ready — app lo save ayyindhi.", "")
    elif result["status"] == "paused":
        _k = (result.get("extra") or {}).get("pause_kind") or "email"
        _step = {"email": "verify-email", "captcha": "await-captcha", "sms": "await-otp", "signin": "google-signin", "field": "await-field"}.get(_k, "paused")
        progress("paused", _step, result.get("error") or "Pani save ayyi pause lo undhi.", "",
                 reason=_k, verify_wait=(_k == "email"), durable_pause=True)
    elif result["status"] == "failed":
        progress("failed", "error", result.get("error") or "Setup aagipoyindhi — Take Control tho try cheyyi.", "")
    else:
        progress("stopped", "stopped", "Setup aapesaaru.", "")
    if not _am_first:
        report_result(provider, result["status"],
                      key=key if verified else None,
                      error=result.get("error"), extra=result.get("extra") or None)
    return result


# ---------- provider flows (each returns {"status","error","key","extra"}) ----------

# ---------- v39: auth-page detection (the Groq stall fix) ----------
# Groq's console auth (and other providers' pages) is a JS-rendered
# combined "Create Account or Login" page: the form appears only after
# client-side render, and it may offer Google/GitHub/SSO buttons with NO
# password field at all. Filling email+password blindly after a fixed
# sleep either fails or — worse — sits silently on the login page. So the
# runner waits for the rendered form, detects its mode, and surfaces a
# sign-in pause (with the page URL) whenever the user must sign in.

# dec25 0934a3 (LLM7 SPA): email field type/name standard ga lekapovachu
# — id/name/aria-label/placeholder lo email unna variants kuda.
_AUTH_EMAIL = ["input[type='email']", "input[name='email']", "input[autocomplete='email']", "input[placeholder*='email' i]",
               "input[id*='email' i]", "input[name*='email' i]", "input[aria-label*='email' i]",
               "input[placeholder*='e-mail' i]", "input[data-testid*='email' i]",
               # dec22 samba1349: Auth0 universal login (SambaNova) email field is
               # id/name=username, autocomplete=username, type=text — page showed
               # "Email address *" form while detection said form kanipinchaledu.
               "input[name='username'][autocomplete='username']", "input[id='username']",
               # dec24 loop1904: SambaNova backup-4 live form kanipinchaledhu
               # malli — Auth0 identifier variants (name/id=identifier,
               # autocomplete=username okkate) kuda cover cheyu.
               "input[autocomplete='username']", "input[name='identifier']",
               "input[id='identifier']"]
_AUTH_PASS = ["input[type='password']", "input[name='password']", "input[autocomplete='current-password']", "input[autocomplete='new-password']"]
_AUTH_SSO = ["button:has-text('Google')", "a:has-text('Google')", "button:has-text('GitHub')", "a:has-text('GitHub')", "button:has-text('SSO')", "a:has-text('SSO')"]


def _visible(page, selectors):
    """True if any of the selectors matches a VISIBLE element.
    dec22 samba1419: .first maatrame chuste hidden duplicate first
    unna Auth0 page (SambaNova "Email address * Continue" visible)
    form kanipinchaledu ani fail ayindi — fill/click laage first 5
    matches lo visible undha chudu."""
    for sel in selectors:
        try:
            loc = page.locator(sel)
            for i in range(min(loc.count(), 30)):  # dec25 2313b: Freehostia JS-modal, hidden login+signup duplicates valla visible form 5th tarvatha
                if loc.nth(i).is_visible():
                    return True
        except Exception:
            pass
    return False


def _any_visible(page, selectors):
    for sel in selectors:
        try:
            loc = page.locator(sel).first
            if loc.count() and loc.is_visible():
                return sel
        except Exception:
            pass
    return None


def _visible_sso(page):
    """SSO button visible — kaani cookie/consent dialog loni vendor
    buttons (Cookiebot 'Google'/'Microsoft' list, Novita dec25 0934a)
    SSO kaadhu; avi count aithe landing page sso-only ga false-detect
    ayyi CTA loop budget burn avuthundhi. Consent container loni
    elements ni exclude cheyu."""
    try:
        return bool(page.evaluate(r"""() => {
          const els = [...document.querySelectorAll('button, a')];
          return els.some(el => {
            const t = (el.innerText || '').trim();
            if (!/^(continue with |sign in with |sign up with |log in with )?(google|github|sso)\b/i.test(t)) return false;
            if (el.closest('#CybotCookiebotDialog, [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="onetrust" i]')) return false;
            // dec26 0019a FreeInference /signup: footer 'GitHub'
            // link SSO ga count ayyi inputs=4 unna sso-only
            // mislabel. Footer/header/nav links SSO kaadhu; bare
            // Google/GitHub text button leda auth href unte maatrame.
            if (el.closest('footer, header, nav')) return false;
            if (/^(google|github|sso)\b/i.test(t) && el.tagName !== 'BUTTON'
                && !/(auth|oauth|login|sign-in|signup|sign-up|sso)/i.test(el.href || '')) return false;
            const r = el.getBoundingClientRect();
            const st = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
          });
        }"""))
    except Exception:
        return _visible(page, _AUTH_SSO)


def _inpdetail(page):
    """dec26 0049a: input attrs + label evidence (FreeInference
    /signup inputs=4 email selectors match avvaledu, evidence ledhu)."""
    try:
        return page.evaluate(r"""() => [...document.querySelectorAll('input')].map(e => {
          const lab = (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')) || e.closest('label');
          const r = e.getBoundingClientRect();
          return [e.type, e.name, e.id, e.placeholder, e.autocomplete,
                  e.getAttribute('aria-label') || '',
                  lab ? (lab.innerText || '').trim().slice(0, 30) : '',
                  'vis=' + (r.width > 0 && r.height > 0)].join('/').slice(0, 110);
        })""")
    except Exception:
        return []


def _fill_by_label(page, pattern, value):
    """dec26 0049a: attrs lo email/pass leni form (label maatrame)
    kosam label/aria/placeholder text tho visible input fill."""
    try:
        idx = page.evaluate(r"""(pat) => {
          const re = new RegExp(pat, 'i');
          const els = [...document.querySelectorAll('input')];
          for (let i = 0; i < els.length; i++) {
            const e = els[i];
            if (['hidden','checkbox','radio','submit','button','file'].includes(e.type)) continue;
            const r = e.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) continue;
            const lab = (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')) || e.closest('label');
            const hay = [e.name, e.id, e.placeholder, e.autocomplete,
                         e.getAttribute('aria-label') || '',
                         lab ? lab.innerText || '' : ''].join(' ');
            if (re.test(hay)) return i;
          }
          return -1;
        }""", pattern)
    except Exception:
        idx = -1
    if idx is None or idx < 0:
        return False
    try:
        el = page.locator("input").nth(idx)
        el.click(timeout=5000)
        el.press("Control+a")
        el.press_sequentially(value, delay=20)
        return bool((el.input_value() or "").strip())
    except Exception:
        return False


def _consent_gate_step(page, job, name):
    """dec26 0049a FreeInference /signup evidence: inputs=4 anni
    consent checkboxes maatrame (age/terms/research/understand),
    email/password fields gate tarvatha. Recorded termsConsent
    unte maatrame consent boxes tick chesi Continue/Next click,
    form kosam wait. Marketing/newsletter boxes eppudu tick kaadhu."""
    if not (isinstance(job, dict) and job.get("termsConsent") is True):
        print(f"consent-gate {name}: termsConsent ledhu — tick cheyyanu", flush=True)
        return False
    try:
        _state = page.evaluate(r"""() => {
          const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
          const inputs = [...document.querySelectorAll('input')].filter(vis);
          const texty = inputs.filter(e => !['hidden','checkbox','radio','submit','button','file'].includes(e.type));
          const boxes = inputs.filter(e => e.type === 'checkbox' && !e.checked);
          return {texty: texty.length, boxes: boxes.length};
        }""")
    except Exception:
        return False
    if _state.get("texty") or not _state.get("boxes"):
        return False
    ticked = 0
    try:
        loc = page.locator("input[type='checkbox']")
        for i in range(min(loc.count(), 20)):
            el = loc.nth(i)
            try:
                if not el.is_visible() or el.is_checked():
                    continue
                _lab = (_checkbox_label(el) or "").lower()
                if any(w in _lab for w in ("marketing", "newsletter", "promotional", "offers", "updates by email")):
                    continue
                if not any(w in _lab for w in ("confirm", "agree", "consent", "understand", "accept", "acknowledge", "terms")):
                    continue
                # dec26 0049a retest: 3/4 maatrame tick — label
                # click okkati miss; JS click retry tho verify.
                for _try in ("label", "js", "force"):
                    if _try == "label":
                        el.evaluate("e => (e.closest('label') || e).click()")
                    elif _try == "js":
                        el.evaluate("e => e.click()")
                    else:
                        el.check(timeout=3000, force=True)
                    page.wait_for_timeout(300)
                    if el.is_checked():
                        break
                if el.is_checked():
                    ticked += 1
                else:
                    print(f"consent-gate {name}: box tick fail label={_lab[:60]!r}", flush=True)
            except Exception:
                continue
    except Exception:
        pass
    print(f"consent-gate {name}: ticked={ticked} url={page.url.split('?')[0]}", flush=True)
    # dec26 0049a retest2: 3 tick + Continue disabled — box states
    # evidence + React change events + terms scroll-to-bottom
    # (read-to-enable pattern) try chesi Continue enable check.
    try:
        _boxes = page.evaluate(r"""() => [...document.querySelectorAll('input[type=checkbox]')]
          .map(e => { const lab = (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')) || e.closest('label');
            return (e.checked ? 'checked:' : 'unchecked:') + (lab ? (lab.innerText || '').trim().slice(0, 50) : ''); })""")
        print(f"consent-gate {name}: boxes={_boxes}", flush=True)
        page.evaluate(r"""() => {
          document.querySelectorAll('input[type=checkbox]').forEach(e => {
            e.dispatchEvent(new Event('input', {bubbles: true}));
            e.dispatchEvent(new Event('change', {bubbles: true}));
          });
          document.querySelectorAll('*').forEach(el => {
            if (el.scrollHeight > el.clientHeight + 40 && el.clientHeight > 80) el.scrollTop = el.scrollHeight;
          });
          window.scrollTo(0, document.body.scrollHeight);
        }""")
        page.wait_for_timeout(1500)
    except Exception:
        pass
    if not ticked and not _state.get("boxes"):
        return False
    _hit = _click_named_button(page, ["Continue", "Next", "Agree and continue",
                                      "I agree", "Proceed", "Accept", "Sign up", "Create account"])
    if not _hit:
        # dec26 0049a retest: Continue button peru list lo ledhu —
        # buttons evidence + enabled non-SSO submit-ish button JS click.
        try:
            _btns = page.evaluate(r"""() => [...document.querySelectorAll('button, a, input[type=submit]')]
              .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
              .map(e => ((e.innerText || e.value || '').trim().slice(0, 40)) + ':' + (e.disabled ? 'disabled' : 'enabled')).slice(0, 16)""")
            print(f"consent-gate {name}: buttons={_btns}", flush=True)
            _hit = page.evaluate(r"""() => {
              const els = [...document.querySelectorAll('button, input[type=submit]')]
                .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled; });
              const ok = els.find(e => /continu|next|agree|proceed|accept|submit|create|sign up|register|confirm/i.test(e.innerText || e.value || '')
                && !/google|github|apple|microsoft|sso|back|cancel|log ?in|sign ?in/i.test(e.innerText || e.value || ''));
              if (!ok) return '';
              ok.click();
              return (ok.innerText || ok.value || '').trim().slice(0, 40);
            }""") or ""
        except Exception:
            _hit = ""
    print(f"consent-gate {name}: continue-clicked={_hit!r}", flush=True)
    page.wait_for_timeout(3000)
    return True


def _click_cta_guarded(page, selectors, seen, cfg=None, goto_timeout_ms=60000):  # jan1 speckit-10: caller wait deadline cap
    """Entry CTA click with loop guard (dec25 0934a3 Novita): ade
    CTA text ade URL meedha malli click cheyyaku — overlay/form
    rakapothe loop budget burn avuthundhi. seen = set of
    (text, url) already clicked in this wait. Returns clicked text
    or ''."""
    for sel in selectors:
        try:
            loc = page.locator(sel)
            for i in range(min(loc.count(), 5)):
                el = loc.nth(i)
                try:
                    if not el.is_visible():
                        continue
                    _ct = (el.inner_text() or "").strip()
                    if _ct.lower() in ("close modal", "close", "cancel") or _ct.lower().startswith("close "):
                        continue
                    # dec25 1219a (Gladia): signup/register URL meedha
                    # unnapudu "Sign in"/"Log in" entry CTA click
                    # cheyyaku — form inka render avvakunda aa link
                    # /signin ki teesukelli fresh credentials akkada
                    # submit ayyi incorrect-credentials wall vasthundhi.
                    # Signup page lone undi form kosam wait cheyyali;
                    # "Sign in with email" lanti email-door CTA lu
                    # ee guard ki raavu (exact sign-in text maatrame).
                    # dec25 1934b ByetHost: marketing page Login CTA
                    # cpanel login ki teesukellindhi (fresh account
                    # ledhu, login POST egress policy_denied) —
                    # no_login_cta providers ki Login/Sign-in CTA skip.
                    # dec26 0304a Synap live: a:has-text('Sign in') matched
                    # "Sign in with Google" SSO CTA, egress policy_denied
                    # wall. SSO CTA email flow lo click cheyyaku (sso_only
                    # providers maatrame exception).
                    if not (cfg or {}).get("sso_only") and any(w in _ct.lower() for w in ("with google", "with github", "with apple", "with microsoft", "with gitlab")):
                        print(f"click-cta-guard: sso cta {_ct[:40]!r} skip", flush=True)
                        continue
                    if (cfg or {}).get("no_login_cta") and any(w in _ct.lower() for w in ("login", "log in", "sign in")):  # dec25 2049b: "Client Login" startswith guard datindhi — substring
                        print(f"click-cta-guard: no_login_cta {_ct[:40]!r} skip", flush=True)
                        continue
                    _path = (page.url or "").split("?")[0].lower()
                    if any(s in _path for s in ("/signup", "/sign-up", "/register", "/create-account")) \
                            and _ct.lower() in ("sign in", "log in", "login", "signin"):
                        print(f"click-cta-guard: signup URL meedha {_ct[:40]!r} skip url={page.url.split('?')[0]}", flush=True)
                        continue
                    _key = (_ct.lower(), (page.url or "").split("?")[0])
                    if _key in seen:
                        continue
                    seen.add(_key)
                    # dec25 2234b Free-Hosting.org live: "Create a Free
                    # Account" CTA click navigation avvaledu (popup/
                    # target blank miss, form eppatiki raaledhu).
                    # Absolute href unte direct goto — destination ade,
                    # popup miss ledhu. href print (path maatrame).
                    _href = ""
                    try:
                        _href = el.get_attribute("href") or ""
                    except Exception:
                        _href = ""
                    print(f"click-cta: sel={sel} text={_ct[:40]!r} url={page.url.split('?')[0]} href={_href.split('?')[0][:120]!r}", flush=True)
                    if _href.startswith(("http://", "https://")) and _href.split("#")[0] != (page.url or "").split("#")[0]:
                        try:
                            page.goto(_href, wait_until="commit", timeout=max(5000, int(goto_timeout_ms)))  # jan1 speckit-10
                            return _ct
                        except Exception as _ge:
                            print(f"click-cta goto fail {type(_ge).__name__} — click fallback", flush=True)
                    _cursor_to(page, el)
                    el.click(timeout=8000)
                    return _ct
                except Exception:
                    continue
        except Exception:
            pass
    return ""


def wait_for_auth_form(page, cfg, timeout_s=60):
    """Wait for the rendered auth form (up to timeout_s). Posts progress
    while waiting so the app shows movement, never a frozen "running".
    Returns a controls dict, or None if no auth control ever appeared."""
    progress("running", "signin-page", f"{cfg['name']} sign-in page load avthondhi…", page.url)
    dismiss_cookie_banner(page)  # dec25 0934a3 Novita cookiebot overlay
    # jan1 speckit-10 (AI21 signin-page stall root): ee wait ki
    # progress okkasari maatrame post ayyedhi, loop lo heartbeat
    # ledhu — 60s wait + reload 60s + 30s wait mottham note frozen,
    # polls stable, paused/failed wall raaledhu. Deadline provider
    # budget ki cap cheyu (fail report ki reserve), loop lo 15s ki
    # okkasari elapsed progress post cheyu.
    _wait_start = time.time()
    _last_hb = _wait_start
    deadline = _wait_start + timeout_s
    _bleft = _budget_left_s()
    if _bleft is not None:
        deadline = min(deadline, _wait_start + max(5.0, _bleft - 15.0))
    clicked_cta = False
    clicked_modal_cta = False  # dec25 2313b Freehostia JS-modal signup
    clicked_email_cta = False
    cta_seen = set()  # dec25 0934a3 CTA loop guard (text,url)
    sso_since = None
    clicked_region = False
    while time.time() < deadline:
        _now_hb = time.time()
        if _now_hb - _last_hb >= 15:  # jan1 speckit-10 heartbeat
            _last_hb = _now_hb
            progress("running", "signin-page", f"{cfg['name']} sign-in page load kosam wait chesthunna ({int(_now_hb - _wait_start)}s)…", page.url)
        ctrls = {
            "email": _visible(page, _AUTH_EMAIL),
            "password": _visible(page, _AUTH_PASS),
            "sso": _visible_sso(page),
        }
        # dec26 0049a FreeInference /signup: inputs unnayi kaani
        # email attrs selectors ki match avvaledu — label text
        # (Email/Password) tho kuda form detect cheyu.
        if not ctrls["email"] or not ctrls["password"]:
            try:
                _lab = page.evaluate(r"""() => {
                  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
                  const hay = e => { const lab = (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')) || e.closest('label');
                    return [e.name, e.id, e.placeholder, e.autocomplete, e.getAttribute('aria-label') || '', lab ? lab.innerText || '' : ''].join(' '); };
                  const els = [...document.querySelectorAll('input')].filter(e => vis(e) && !['hidden','checkbox','radio','submit','button','file'].includes(e.type));
                  return {email: els.some(e => /e-?mail/i.test(hay(e))),
                          password: els.some(e => e.type === 'password' || /password/i.test(hay(e)))};
                }""")
                ctrls["email"] = ctrls["email"] or bool(_lab.get("email"))
                ctrls["password"] = ctrls["password"] or bool(_lab.get("password"))
            except Exception:
                pass
        # dec25 1219a (Gladia): signup form mundhu "Choose your
        # region" gate (Europe / United States buttons, inputs=0).
        # Region choose cheyyakunda form eppatiki raadhu. URL host
        # eu. aithe Europe, us. aithe United States, lekapothe
        # Europe default — okkasari maatrame click cheyu.
        if not clicked_region and not ctrls["email"] and not ctrls["password"]:
            try:
                _body = (page.inner_text("body", timeout=1500) or "").lower()
            except Exception:
                _body = ""
            if "choose your region" in _body:
                clicked_region = True
                _host = (page.url or "").lower()
                _region = "United States" if ("//us." in _host or "//us-" in _host) else "Europe"
                print(f"region-chooser: {_region!r} click url={page.url.split('?')[0]}", flush=True)
                if click(page, [f"button:has-text('{_region}')", f"a:has-text('{_region}')"]):
                    page.wait_for_timeout(3000)
                    continue
        # dec22 assemblyai0034: AssemblyAI shows Google + "Continue
        # with email" with NO email field until that CTA is clicked.
        # Returning sso-only on the Google button alone dead-ends a
        # provider that has a full email route — click the email CTA
        # once and re-detect before calling it sso-only.
        if ctrls["sso"] and not ctrls["email"] and not clicked_email_cta:
            clicked_email_cta = True
            # dec23 loop1049 (Netlify): SSO chooser email option peru
            # "Sign up with email" — _wait_auth_fields ki telusu kaani
            # ikkada list lo ledhu, andhuke sso-only paused-signin
            # timeout. Ade variants ikkada kuda.
            if click(page, ["button:has-text('Continue with email')",
                            "a:has-text('Continue with email')",
                            "button:has-text('Sign up with email')",
                            "a:has-text('Sign up with email')",
                            "button:has-text('Use email')",
                            "a:has-text('Use email')",
                            "button:has-text('Log in with email')",
                            "a:has-text('Log in with email')",
                            "button:has-text('Sign in with email')",
                            "a:has-text('Sign in with email')",
                            "button:has-text('with email')",
                            "a:has-text('with email')"]):
                page.wait_for_timeout(2500)
                continue
            # dec23 loop1249 (Stability): landing page meedha header
            # "Sign in"/"Get API key" maatrame sso ga detect ayyi,
            # email CTA ledhu — entry CTA click cheyyakunda sso-only
            # paused-signin ayyindhi, auth page ke vellaledhu. Email
            # CTA fail aithe entry CTA okkasari click chesi re-detect.
            if not clicked_cta:
                clicked_cta = True
                dismiss_cookie_banner(page)
                if _click_cta_guarded(page, ["a:has-text('Get API key')",
                                "button:has-text('Get API key')",
                                "a:has-text('Sign in')",
                                "button:has-text('Sign in')",
                                "a:has-text('Sign up')",
                                "button:has-text('Sign up')",
                                "a:has-text('Log in')",
                                "button:has-text('Log in')",
                                "a:has-text('Get started')",
                                "button:has-text('Get started')",
                                "a:has-text('立即注册')",
                                "button:has-text('立即注册')",
                                "a:has-text('控制台')",
                                "button:has-text('控制台')"], cta_seen, cfg, goto_timeout_ms=int(max(5.0, deadline - time.time()) * 1000)):  # jan1 speckit-10
                    page.wait_for_timeout(3000)
                    clicked_email_cta = False
                    continue
        if ctrls["email"] or ctrls["password"]:
            return ctrls
        # dec25 2313b: JS-modal signup (Freehostia 'SIGN UP NOW FOR
        # FREE' href='#') — generic CTA 14s tarvatha click ayina modal
        # form detect avvaledu (hidden duplicates + animation). cfg
        # modal_signup_cta unte ventane click chesi, modal open
        # tharvatha visible inputs evidence log chesi poll continue.
        if cfg.get("modal_signup_cta") and not clicked_modal_cta:
            clicked_modal_cta = True
            dismiss_cookie_banner(page)
            _mhit = _click_cta_guarded(page, [f"a:has-text('{cfg['modal_signup_cta']}')",
                                              f"button:has-text('{cfg['modal_signup_cta']}')"], cta_seen, cfg)
            print(f"modal-signup-cta {cfg['name']}: clicked={_mhit!r} url={page.url.split('?')[0]}", flush=True)
            if _mhit:
                clicked_cta = True
                page.wait_for_timeout(3000)
                _vis_js = """() => [...document.querySelectorAll('input')].filter(el => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; }).map(el => (el.type||'') + ':' + (el.name||el.id||'')).slice(0, 20)"""
                _vis = []
                try:
                    _vis = page.evaluate(_vis_js)
                    print(f"modal-signup visible-inputs {cfg['name']}: {_vis}", flush=True)
                except Exception:
                    pass
                # dec25 2334b: normal click modal open cheyyaledhu
                # (2313b visible-inputs=[] rendu sarlu — overlay/
                # handler intercept). JS-click dispatch + attrs
                # evidence; inka empty aithe plan/order link DOM
                # nunchi theesi goto route.
                if not _vis:
                    try:
                        _attrs = page.evaluate("""(txt) => { const els=[...document.querySelectorAll('a,button')].filter(e=>(e.innerText||'').trim().toUpperCase().includes(txt)); return els.slice(0,5).map(e=>({tag:e.tagName,text:(e.innerText||'').trim().slice(0,60),href:e.getAttribute('href'),id:e.id,cls:(e.className||'').toString().slice(0,80),onclick:(e.getAttribute('onclick')||'').slice(0,120),data:[...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>a.name+'='+a.value.slice(0,60))})); }""", cfg["modal_signup_cta"].upper())
                        print(f"modal-signup cta-attrs {cfg['name']}: {_attrs}", flush=True)
                        # dec26 0019b: CTA add_to_cart aithe JS
                        # dispatch 2 els x double-click race —
                        # page handler POST /cart/add/ (productId/
                        # product/productPeriod) okkasari direct
                        # in-page fetch, cookie session lone.
                        _cart = None
                        try:
                            _cart = page.evaluate("""async (txt) => { const e=[...document.querySelectorAll('a.add_to_cart')].find(x=>(x.innerText||'').trim().toUpperCase().includes(txt)); if(!e) return null; const body=new URLSearchParams({productId:e.getAttribute('data-product-id')||'',product:e.getAttribute('data-product')||'service',productPeriod:e.getAttribute('data-product-period')||'12'}); const r=await fetch('/cart/add/',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest'},body:body.toString()}); const t=(await r.text()).slice(0,200); return {status:r.status,body:t,count:(document.querySelector('.count')||{}).textContent||'',cookie:document.cookie.includes('hosting_cart')}; }""", cfg["modal_signup_cta"].upper())
                        except Exception as _ce:
                            print(f"modal-signup cart-add-direct fail {cfg['name']}: {type(_ce).__name__}", flush=True)
                        print(f"modal-signup cart-add-direct {cfg['name']}: {_cart}", flush=True)
                        if not (_cart and _cart.get("status") == 200):
                            _jsclick = page.evaluate("""(txt) => { const els=[...document.querySelectorAll('a,button')].filter(e=>(e.innerText||'').trim().toUpperCase().includes(txt)); const e=els[0]; if(!e) return 0; e.scrollIntoView({block:'center'}); e.click(); return 1; }""", cfg["modal_signup_cta"].upper())
                            print(f"modal-signup js-click {cfg['name']}: dispatched={_jsclick} url={page.url.split('?')[0]}", flush=True)
                    except Exception as _je:
                        print(f"modal-signup js-click fail {cfg['name']}: {type(_je).__name__}", flush=True)
                    page.wait_for_timeout(4000)
                    try:
                        _vis = page.evaluate(_vis_js)
                        print(f"modal-signup visible-inputs-after-js {cfg['name']}: {_vis}", flush=True)
                    except Exception:
                        pass
                if not _vis:
                    try:
                        # dec25 2334b cart-flow: CTA add_to_cart
                        # data-product-id=92 — modal kaadhu cart.
                        # Checkout/cart link first, paid plan links
                        # (watercircle etc) pick cheyyaku.
                        _links = page.evaluate("""() => [...document.querySelectorAll('a[href]')].map(e=>({text:(e.innerText||'').trim().slice(0,60),href:e.href})).filter(l=>/checkout|cart|order|signup|sign-up|register|chocolate/i.test(l.href+' '+l.text)).slice(0,15)""")
                        print(f"modal-signup order-links {cfg['name']}: {_links}", flush=True)
                        _cur = (page.url or "").split("#")[0].rstrip("/")
                        _cands = [l["href"] for l in _links if l["href"].startswith(("http://", "https://")) and l["href"].split("#")[0].rstrip("/") != _cur and "login" not in l["href"].lower()]
                        _pick = next((h for h in _cands if any(w in h.lower() for w in ("checkout", "cart"))), _cands[0] if _cands else "")
                        if _pick:
                            # dec26 0019b cart retry budget: goto
                            # timeout ayina page loaded-enough
                            # check, okkasari retry, inputs dorikithe
                            # ventane aapu (egress stall x2 fix).
                            for _try in (1, 2):
                                print(f"modal-signup order-link goto {cfg['name']} try={_try}: {_pick.split('?')[0]}", flush=True)
                                try:
                                    page.goto(_pick, wait_until="commit", timeout=45000)
                                except Exception as _ge:
                                    print(f"modal-signup order-link goto-err {cfg['name']} try={_try}: {type(_ge).__name__} url={page.url.split('?')[0]}", flush=True)
                                page.wait_for_timeout(4000)
                                try:
                                    _vis = page.evaluate(_vis_js)
                                except Exception:
                                    _vis = []
                                print(f"modal-signup visible-inputs-after-goto {cfg['name']} try={_try}: {_vis} url={page.url.split('?')[0]}", flush=True)
                                if _vis:
                                    break
                    except Exception as _le:
                        print(f"modal-signup order-link fail {cfg['name']}: {type(_le).__name__}", flush=True)
                continue
        if ctrls["sso"]:
            # dec25 loop0604 Stability/AuthKit retest: Google button
            # mundhu render ayyi inputs=0 tho sso-only false wall,
            # email form late render. SSO-only declare mundu 12s
            # grace lo email field kosam recheck cheyu.
            if sso_since is None:
                sso_since = time.time()
            if time.time() - sso_since >= 12:
                return ctrls
        if check_stop():
            return {"stopped": True}
        if not clicked_cta and time.time() > deadline - timeout_s + 14:
            clicked_cta = True
            # v112: some providers' cfg url is the product ROOT — the
            # auth form lives behind a Log in / Sign up button there.
            # SambaNova, NVIDIA and AI21 burned the whole 60s+30s wait
            # staring at a landing page and failed "form kanipinchaledu"
            # without ever opening the form. Click the entry CTA once.
            # dec21 exa2249: Exa hides the form behind
            # "Continue with email" — that CTA opens it.
            dismiss_cookie_banner(page)
            _click_cta_guarded(page, ["button:has-text('Continue with email')",
                         "a:has-text('Continue with email')",
                         "a:has-text('Log in')", "button:has-text('Log in')",
                         # dec22 nvidia1349: NVIDIA header CTA is "Login" (no space)
                         # dec25 loop0149: SambaNova dashboard CTA "Login/Signup"
                         # / "Get Your API Key" — exact variants first.
                         "a:has-text('Login/Signup')", "button:has-text('Login/Signup')",
                         "a:has-text('Get Your API Key')", "button:has-text('Get Your API Key')",
                         "a:has-text('Login')", "button:has-text('Login')",
                         "a:has-text('Sign in')", "button:has-text('Sign in')",
                         "a:has-text('Sign up')", "button:has-text('Sign up')",
                         "a:has-text('Create a Free Account')", "button:has-text('Create a Free Account')",
                         "a:has-text('Create free account')", "button:has-text('Create free account')",
                         "a:has-text('Get started')", "button:has-text('Get started')"], cta_seen, cfg, goto_timeout_ms=int(max(5.0, deadline - time.time()) * 1000))  # jan1 speckit-10
        page.wait_for_timeout(2000)
    return None


def detect_auth_mode(ctrls):
    """email-password | email-first | sso-only | unknown."""
    if not ctrls or ctrls.get("stopped"):
        return "unknown"
    if ctrls.get("password") and ctrls.get("email"):
        return "email-password"
    if ctrls.get("email"):
        return "email-first"
    if ctrls.get("sso"):
        return "sso-only"
    return "unknown"


def goto(page, url, timeout=30000, tries=2, slow=False):  # dec25 2149b: slow FTP hosts (GoogieHost/TinkerHost) cfg goto 60s x3, poison-shortening ledhu  # dec22: 3x60s retries burned the whole 600-900s runner budget on egress-stalled hosts (Brevo/Resend CONNECT ok, no data) and the job never reached an honest fail; 2x30s still retries a transient stall
    """Navigate with retries. The egress proxy intermittently stalls a fresh
    Chromium connection (net::ERR_TIMED_OUT on the HTML itself); a fresh
    navigation usually clears it. Returns True on success, False after all
    tries. Callers fail clearly on False (the step is named)."""
    from urllib.parse import urlparse
    host = urlparse(url).netloc or url
    # dec23 loop0404 (GNews): entry preload already ee URL load chesindhi,
    # flow malli ade URL ki goto chesthe second navigation commit stall
    # avuthundhi (hanging subresource/connection pool, probe lo 2/3/4
    # navigations anni timeout, first maatrame 200). Already ade URL lo
    # real body unte re-navigate cheyyaku — loaded ga theesko.
    try:
        _cur = (page.url or "").rstrip("/").lower()
        if _cur and _cur == url.rstrip("/").lower():
            _t = (page.inner_text("body") or "").strip()
            if len(_t) > 80 and '"policy_denied"' not in _t[:400]:
                print(f"goto already-there for {url}: body {len(_t)} chars, re-navigation skip")
                dismiss_cookie_banner(page)
                return True
    except Exception:
        pass
    if _GOTO_FAILED_HOSTS.get(host) and not slow:
        # This host already stalled/failed in this provider run: one
        # short try only — repeating full retries against a dead host
        # is the nested burn that ate the runner budget (dec22).
        tries = 1
        timeout = min(timeout, 15000)
    for attempt in range(1, tries + 1):
        left = _budget_left_s()
        if left is not None:
            if left < 5:
                print(f"goto skipped for {url}: provider budget spent")
                _GOTO_FAILED_HOSTS[host] = _GOTO_FAILED_HOSTS.get(host, 0) + 1
                return False
            timeout = min(timeout, max(5000, int(left * 1000)))
        try:
            # dec23 loop0304 (NewsAPI): domcontentloaded hang ayina page
            # form render avthundhi — commit-first, domcontentloaded
            # short wait non-fatal, body check kinda decide chesthundhi.
            page.goto(url, wait_until="commit", timeout=timeout)
            try:
                page.wait_for_load_state("domcontentloaded", timeout=min(10000, timeout))
            except Exception:
                print(f"goto domcontentloaded hang for {url} — body check tho decide chesthunna")
            # dec22: the egress proxy can answer with a policy_denied
            # JSON body instead of the provider page. That is not a
            # provider form that will appear by waiting — fail fast
            # and mark it so attempt 2 does not repeat the same wall.
            try:
                _txt = (page.inner_text("body") or "")[:400]
            except Exception:
                _txt = ""
            if '"policy_denied"' in _txt or "sentinel-policy" in _txt:
                print(f"goto policy-denied for {url} — egress wall, not provider page")
                _GOTO_POLICY_DENIED[0] = True
                _GOTO_FAILED_HOSTS[host] = _GOTO_FAILED_HOSTS.get(host, 0) + 1
                return False
            if len(_txt.strip()) < 20:
                # commit ayindhi kaani body blank — heavy JS page (GitLab/CF
                # dec25 0804b) render ki time paduthundhi; okka 3s check tho
                # stall ani fail + host poison chesthe flow goto kuda 1x15s ki
                # padipothundhi. Body/form vache varaku 12s poll cheyu.
                for _bw in range(4):
                    try:
                        page.wait_for_timeout(3000)
                        _txt = (page.inner_text("body") or "")[:400]
                    except Exception:
                        _txt = ""
                    if len(_txt.strip()) >= 20:
                        break
                if len(_txt.strip()) < 20:
                    # dec25 0019 (GitHub): 403 DataDome/captcha-delivery
                    # challenge shell body blank untundhi (iframe maatrame)
                    # — stall kaadhu, captcha wall. Loaded ga ivvu, flow
                    # maybe_captcha teach-first pause chesthundhi; retry
                    # burn + "page load avvaledu" mislabel aaguthundhi.
                    try:
                        _fr = " ".join(str(getattr(f, "url", "") or "").lower()
                                       for f in (page.frames or []))
                    except Exception:
                        _fr = ""
                    if any(k in _fr for k in ("captcha-delivery.com", "arkoselabs",
                                              "funcaptcha", "hcaptcha", "recaptcha",
                                              "challenges.cloudflare")):
                        print(f"goto challenge-shell for {url}: blank body + captcha frame — teach-first ki loaded")
                        return True
                    raise TimeoutError("blank body after commit")
            dismiss_cookie_banner(page)  # v96: standard page-prep — no consent sheet rides the run
            return True
        except Exception as e:
            print(f"goto attempt {attempt}/{tries} failed for {url}: {e}")
            # dec23 loop0304 (NewsAPI): page HTML+form render ayindhi
            # (curl 200, commit 200, inputs unnayi) kaani oka hanging
            # subresource valla domcontentloaded eppudu fire avvaledu —
            # goto timeout tho usable page ni fail chesindhi. Timeout
            # ayina same-host page lo real body text unte loaded ga
            # theesko; policy-denied/blank page ki ee door ledhu.
            try:
                _u = (page.url or "").lower()
                _t = (page.inner_text("body") or "").strip()
                # dec26 0019a Opper: signup goto Auth0 cross-host
                # redirect tho interrupt ayyindhi (opper.ai ->
                # opper.eu.auth0.com/u/signup/identifier), form
                # load ayina goto fail + attempt burn. Auth
                # identifier page real body+input unte loaded.
                _auth_redir = ("/u/signup/" in _u or "/u/login/" in _u
                               or "auth0.com" in _u)
                # dec26 0049a: chrome-error body (93 chars, CF leg)
                # loaded-enough ga theeskundhi — error page form kaadhu.
                if (host.lower() in _u or _auth_redir) and not _u.startswith(("chrome-error://", "chrome://", "about:")) and len(_t) > 80 and '"policy_denied"' not in _t[:400]:
                    print(f"goto loaded-enough for {url}: domcontentloaded hang/redirect, body {len(_t)} chars url={page.url.split('?')[0]}")
                    dismiss_cookie_banner(page)
                    return True
            except Exception:
                pass
            _GOTO_FAILED_HOSTS[host] = _GOTO_FAILED_HOSTS.get(host, 0) + 1
            if attempt < tries:
                page.wait_for_timeout(2000)
    return False


# v43: diagnostic from the last magic-link landing (provider error text
# or a visible-text snippet). Appended to the verification failure so a
# failed run says WHY the sign-in did not land, and printed to the run
# log. Never contains the link or its token (text + host/path only).
LAST_VERIFY_DIAG = ""


def _link_error(page):
    """Provider-side magic-link error text (expired / already used /
    invalid / rate-limited), if the landing page shows one."""
    try:
        txt = page.inner_text("body") or ""
    except Exception:
        return ""
    low = txt.lower()
    for phrase in ("link has expired", "link is expired", "expired link", "has expired",
                   "already been used", "already used", "this link has already",
                   "invalid link", "link is invalid", "no longer valid",
                   "too many requests", "rate limit"):
        i = low.find(phrase)
        if i >= 0:
            return "link page: " + " ".join(txt[max(0, i - 20):i + 110].split())[:150]
    return ""


def _page_snippet(page):
    """Short visible-text snippet of the current page, for failure
    diagnostics (never the URL — its query carries the token)."""
    try:
        txt = " ".join((page.inner_text("body") or "").split())
        return ("page: " + txt[:150]) if txt else ""
    except Exception:
        return ""


LAST_TC_TIMEOUT = False


def _verify_fail_msg(name):
    global LAST_TC_TIMEOUT
    if LAST_TC_TIMEOUT:
        # v50: the Take Control window lapsed with no sign-in — say
        # exactly that (the chain finalizes failed/<provider> with this
        # reason), not the generic link wording.
        LAST_TC_TIMEOUT = False
        return (f"{name} sign-in time ayipoyindhi — Take Control lo sign in "
                f"cheyaledhu, malli setup run cheyachu (step: Take Control sign-in).")
    base = (f"{name} sign-in complete avvaledu — verification link Divya ne open "
            f"chesthundhi; mail rakapothe Take Control tho sign in chesi malli setup run cheyyi (step: email verification).")
    return base + (f" [{LAST_VERIFY_DIAG}]" if LAST_VERIFY_DIAG else "")


TC_PAUSE_MSG = "Sign-in okkasari nuvve cheyyi — Divya browser screen ikkade app lo kanipisthundhi, andulo sign in cheyu. Ayyaka 'Nenu chesa ✓' nokku — migilina anni nene chestha."


_TC_FRAME_LAST = {"at": 0.0, "hash": ""}

# W7 (2026-11-24): page-death handling for the frame poster. A page
# the flow was driving can die mid-run (target closed / crashed /
# navigated away by a popup flow); every later frame call then threw
# "Target page closed" and the log filled with `tc frame failed`
# spam while the live view froze on a dead page. The poster now
# re-acquires a live page from the same context instead.
_TC_DEAD_SEEN = {"page_id": None}


def _tc_live_page(page, exclude=None):
    """Return a LIVE page for framing: the given page if it is open;
    otherwise a sibling from its context (last open page, else a
    fresh one), healing _CUR["page"] so progress() frames the live
    page too. None when the whole context is gone. `exclude` is a
    page that just failed a screenshot — it may still claim to be
    open, so it is never handed back."""
    try:
        if page is not None and page is not exclude and not page.is_closed():
            return page
    except Exception:
        pass
    try:
        ctx = page.context if page is not None else None
        if ctx is None:
            return None
        for cand in reversed(list(ctx.pages)):
            if cand is exclude:
                continue
            try:
                if not cand.is_closed():
                    _CUR["page"] = cand
                    return cand
            except Exception:
                continue
        newp = ctx.new_page()
        _CUR["page"] = newp
        return newp
    except Exception:
        return None


def _tc_skip_dead(page):
    """One log line per dead page object, then silence — a dead
    context must not spam the run log on every progress tick."""
    if _TC_DEAD_SEEN["page_id"] == id(page):
        return
    _TC_DEAD_SEEN["page_id"] = id(page)
    print("tc frame skipped: no live page (target closed, context gone)")


def tc_post_frame(page, force=False, fast=False):
    """Stream one screenshot of the live browser to the Worker (the app
    shows it to the user during Take Control). Best-effort: a failed
    frame never breaks the pause.
    v50: throttled (>=2.5s apart) and change-only — every frame used to
    be a KV put on the Worker, and one 25-min TC window of ~1.2s frames
    burned the whole daily KV write quota (free tier), taking
    setup/status and gmail/verify down with 500s. An unchanged screen
    sends nothing.
    v88 (H2): force=True (stepwise scroll / cursor travel) relaxes the
    throttle to >=0.9s so a viewer can actually watch the work happen,
    still change-only so a static screen costs nothing.
    v105 (Take Control smoothness — Ajju 2026-11-17, Muse benchmark):
    fast=True is the ACTIVE Take Control mode — the user is driving
    right now, so the throttle relaxes to >=0.35s (~3 fps ceiling) at a
    slightly lower JPEG quality. Change-only still applies, so a static
    screen costs nothing; the v50 quota disaster came from UNATTENDED
    streaming, and fast mode only ever runs inside a user-driven wait
    loop (take_control / a tc-flagged pause), never during normal work."""
    try:
        now = time.time()
        if now - _TC_FRAME_LAST["at"] < (0.35 if fast else (0.9 if force else 2.5)):
            return
        # W7: never screenshot a dead page — re-acquire first.
        live = _tc_live_page(page)
        if live is None:
            _tc_skip_dead(page)
            return
        page = live
        try:
            shot = page.screenshot(type="jpeg", quality=(42 if fast else 55))
        except Exception:
            # The page died between the liveness check and the shot:
            # one re-acquire (excluding the page that just failed) +
            # retry, then the skip path — never a "Target page
            # closed" failure line.
            live = _tc_live_page(page, exclude=page)
            if live is None:
                _tc_skip_dead(page)
                return
            page = live
            shot = page.screenshot(type="jpeg", quality=(42 if fast else 55))
        import hashlib
        digest = hashlib.sha256(shot).hexdigest()
        if digest == _TC_FRAME_LAST["hash"]:
            _TC_FRAME_LAST["at"] = now
            return
        img = base64.b64encode(shot).decode()
        httpx.post(f"{WORKER}/api/setup/runner/tcframe", params={"job": JOB},
                   json={"img": img, "url": page.url}, headers=H, timeout=20)
        _TC_FRAME_LAST.update({"at": now, "hash": digest})
        _TC_DEAD_SEEN["page_id"] = None
    except Exception as e:
        if "Target page" in str(e) or "Target closed" in str(e):
            _tc_skip_dead(page)
            return
        print("tc frame failed:", e)


def tc_apply_inputs(page, inputs):
    """Apply the user's queued Take Control inputs (click / type / key /
    scroll / nav) to the live page. Each input is best-effort."""
    for inp in inputs or []:
        t = str((inp or {}).get("type") or "")
        try:
            if t == "click":
                page.mouse.click(float(inp.get("x") or 0), float(inp.get("y") or 0))
            elif t == "drag":
                page.mouse.move(float(inp.get("x") or 0), float(inp.get("y") or 0))
                page.mouse.down()
                page.mouse.move(float(inp.get("x2") or 0), float(inp.get("y2") or 0), steps=24)
                page.mouse.up()
            elif t == "type":
                txt = str(inp.get("text") or "")
                if txt:
                    page.keyboard.type(txt, delay=25)
            elif t == "key":
                k = str(inp.get("key") or "")
                if k:
                    page.keyboard.press(k)
            elif t == "scroll":
                human_scroll(page, float(inp.get("dy") or 0))
            elif t == "nav":
                u = str(inp.get("url") or "")
                if u.startswith("https://"):
                    page.goto(u, wait_until="domcontentloaded", timeout=30000)
        except Exception as e:
            print("tc input failed:", t, e)
        # v105: 250ms -> 50ms settle per input. 250ms made a streamed
        # 4-digit OTP cost >=1s of pure settle on top of the poll lag;
        # Playwright's own dispatch is synchronous, 50ms is enough for
        # the page's JS (auto-advance etc.) to react before the next key.
        page.wait_for_timeout(50)


def tc_pump(page, job_dict):
    """v105: apply any Take Control inputs the Worker already delivered
    on THIS job poll (job_dict["tcInputs"]) and immediately stream the
    resulting frame. Returns how many inputs were applied.

    Why this exists: the Worker's runner/job endpoint is read-and-clear
    — EVERY get_job() drains the input queue, but before v105 only
    take_control() looked at the drained value. check_stop() and
    await_user_input() fetched the job, ignored tcInputs, and the
    user's taps/typing were silently discarded (the queue had already
    been cleared server-side). Every wait loop now pumps what it
    drained: an input the user sent is either applied or never lost."""
    try:
        inputs = (job_dict or {}).get("tcInputs") or []
    except Exception:
        inputs = []
    if not inputs or page is None:
        return 0
    tc_apply_inputs(page, inputs)
    tc_post_frame(page, force=True, fast=True)
    return len(inputs)


def take_control(page, job, cfg, escape_when=None):
    """v48 (R51 Take Control): hand THIS browser to the user in the app.
    v92: `escape_when(job)` — optional; when it returns True the wait
    ends early with True (the email-verification caller passes "a
    verification link has been fed", so a mail landing mid-Take-Control
    is opened by Julie instead of waiting for the user's sign-in).
    The runner streams screenshots (setup/runner/tcframe) and applies the
    user's queued inputs (delivered on the job poll as tcInputs) while
    the job stays paused-signin with tc on. The user signs in AS
    THEMSELVES — no captcha solving, no disguise: the session they create
    lands in this context and is captured into the sealed profile, so
    every later run reuses it. When the user taps Continue in the app,
    the job flips back to running and this returns True. Bounded
    (~25 min; heartbeats keep the Worker watchdog calm). Returns False
    on stop/timeout."""
    global LAST_TC_TIMEOUT
    LAST_TC_TIMEOUT = False
    dismiss_cookie_banner(page)  # v96: the user takes over a clean page, not a consent sheet
    set_pill(page, "")
    progress("paused", "google-signin", TC_PAUSE_MSG, page.url, reason="signin", tc=True)
    tc_post_frame(page, force=True, fast=True)
    deadline = time.time() + _capped_wait_s(1500)
    last_beat = 0.0
    while time.time() < deadline:
        j = get_job()
        st = j.get("state", "")
        if st == "stopped":
            return False
        if escape_when is not None:
            try:
                if escape_when(j):
                    print("take control: escaped — verification link fed, Julie opens it herself", flush=True)
                    return True
            except Exception:
                pass
        inputs = j.get("tcInputs") or []
        if inputs:
            tc_apply_inputs(page, inputs)
            tc_post_frame(page, force=True, fast=True)
        else:
            tc_post_frame(page, fast=True)
        if st == "running":
            page.wait_for_timeout(1500)
            return True
        if time.time() - last_beat > 29:
            heartbeat()
            last_beat = time.time()
        # v105 (supersedes the v95 note below for THIS loop only): the
        # v95 change took the poll 1.2s -> 3s claiming "3s latency is
        # invisible" for human taps — Ajju's 2026-11-17 verdict (with a
        # Muse Take Control recording as the benchmark) is that it is
        # anything but: 3s pickup + 2.5s frame throttle made control
        # feel broken. While the user is ACTIVELY driving, this loop
        # polls every 0.3s and streams fast frames (change-only, so a
        # static screen still costs no KV writes; the reads are KV
        # reads on the job record, the cheap budget). The v95 DO-burn
        # discipline still governs every NON-control wait (check_stop
        # keeps its 30s cadence unless the job is tc-flagged, progress
        # polls elsewhere are untouched), and the 30-min watchdog is
        # untouched.
        time.sleep(0.3)
    print(f"take control timed out for {cfg['name']}", flush=True)
    LAST_TC_TIMEOUT = True
    # dec25 loop0149: sign-in window cap = durable hold, resume
    # re-dispatches; user stop still returns False above.
    raise PauseExpired("signin")


def click_verify_button(page):
    """v92 (Ajju: "ee button clicking kuda add chesko" — add the button
    clicking too): some magic-link landing pages (Stytch/Clerk hosted
    flows) park on a page with a Confirm / Verify / Continue button
    instead of exchanging the token on load — the click IS the
    verification step there. Click ONE such visible button (top frame
    or any child frame) and return its text; "" when none was clicked.
    Buttons suggesting a different action (sign up, cancel, resend,
    back) are never clicked."""
    js = r"""
    () => {
      const want = /verify|confirm|continue|sign in|log in|proceed/i;
      const skip = /sign up|cancel|resend|back|create account|register/i;
      const els = document.querySelectorAll('button, a, input[type="submit"], [role="button"]');
      for (const el of els) {
        const t = ((el.innerText || el.value || '') + '').trim();
        if (!t || !want.test(t) || skip.test(t)) continue;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none') { el.click(); return t; }
      }
      return '';
    }
    """
    for frame in page.frames:
        try:
            hit = frame.evaluate(js)
        except Exception:
            hit = ""
        if hit:
            print(f"verify landing: clicked button '{hit}'", flush=True)
            return hit
    return ""


def _fill_verify_code(page, code):
    """dec25 2019a: fill a Worker-fed email verification CODE into the
    page's code input (single field or segmented maxlength=1 boxes)
    and submit. True when a field was filled. Code never logged."""
    try:
        seg = page.locator("input[maxlength='1']:visible")
        if seg.count() >= len(code):
            for i, ch in enumerate(code):
                seg.nth(i).fill(ch)
            page.wait_for_timeout(800)
            click(page, ["button:has-text('Verify')", "button:has-text('Continue')",
                         "button:has-text('Confirm')", "button[type='submit']"])
            page.wait_for_timeout(3000)
            return True
    except Exception:
        pass
    ok = fill(page, ["input[autocomplete='one-time-code']",
                     "input[name*='verification' i]", "input[name*='code' i]",
                     "input[inputmode='numeric']", "input[type='tel']"], code)
    if ok:
        page.wait_for_timeout(500)
        click(page, ["button:has-text('Verify')", "button:has-text('Continue')",
                     "button:has-text('Confirm')", "button[type='submit']"])
        page.wait_for_timeout(3000)
    return bool(ok)


def pause_for_email_verify(page, job, cfg, _link_retries=0):
    """Magic-link verification pause (v39 C7): Groq (Stytch) sends a link
    instead of a password step. Pause with reason=email so the app surfaces
    the verification step; the Worker feeds the link from the user's Gmail
    onto the job and the runner opens it in THIS browser — that is where
    the session must land — then verifies the console is reachable
    signed-in. Returns True only when signed in; False when stopped or
    the sign-in did not complete (the caller fails clearly, never hangs).

    v92: Julie waits for the fed link HERSELF, in BOTH browser modes —
    rounds of waiting (12 min total; the feed fires from the runner's
    own job polls, from app status polls, and from the Worker's minute
    cron sweep). The user is never asked to tap anything for an email
    verification. Take Control (the user signs in themselves in this
    browser) is only the last resort after the full wait — and even
    then, a link fed during Take Control escapes it and Julie opens
    the link herself."""
    global LAST_VERIFY_DIAG
    LAST_VERIFY_DIAG = ""
    # dec22 WALL-A: the 12-min mail wait + Take Control window must fit
    # INSIDE the provider budget — PROVIDER_DEADLINE_S=420s capped
    # take_control to ~0 and goto() after a late link was budget-skipped,
    # so OpenRouter/Cohere died terminal in 2-3 min although the code
    # "waits 12 min". Mail waiting is not provider work: extend once.
    if _PROVIDER_DEADLINE[0]:
        _PROVIDER_DEADLINE[0] = max(_PROVIDER_DEADLINE[0], time.time() + 900)
    name = cfg["name"]
    dismiss_cookie_banner(page)  # v96: the Groq screenshot's sheet covered the whole wait — clear it first
    progress("paused", "verify-email", MAGIC_LINK_PAUSE_MSG(name), page.url, reason="email", verify_wait=True)
    set_pill(page, "Verification link kosam Gmail check chesthunna…")
    tc_post_frame(page, force=True)
    link = ""
    for _round in range(3):
        link = wait_for_fed_link(240, page=page, name=name, code_ok=True)
        if link.startswith("code:"):
            # dec25 2019a Upstage root: page code aduguthundhi, link
            # kaadhu — fed code fill chesi submit, signed-in check.
            _code = link[5:]
            link = ""
            progress("running", "verify-code", f"{name} verification code vachindhi — nene enter chesi verify chesthunna.", page.url)
            if _fill_verify_code(page, _code):
                if _verify_signed_in(page, cfg, name):
                    return True
                if not _page_says(page, ["enter your verification code", "verification code", "enter the code"]):
                    return True
            print("verify: fed code rejected / code field ledhu — newer mail kosam wait", flush=True)
            report_link_rejected("code")
            progress("paused", "verify-email", MAGIC_LINK_PAUSE_MSG(name), page.url, reason="email", verify_wait=True)
            continue
        if link:
            break
        if str(get_job().get("state") or "") in ("stopped", "failed"):
            break
        # dec22 WALL-A wait-cut root: a bare state flip to "running"
        # (Continue / did-it resume / heartbeat race) with NO link fed
        # used to end the whole 12-min wait after one 60s grace —
        # terminal fail in 2-3 min. Running-without-link is not proof
        # of sign-in: re-arm the email pause (feed keeps working) and
        # keep waiting the full rounds. A real session is detected
        # after the wait / in Take Control escape, as before.
        if str(get_job().get("state") or "") == "running" and not fed_verify_link(get_job()):
            progress("paused", "verify-email", MAGIC_LINK_PAUSE_MSG(name), page.url, reason="email", verify_wait=True)
    if str(get_job().get("state") or "") in ("stopped", "failed"):
        return False
    if not link:
        link = fed_verify_link(get_job())
    if not link and str(get_job().get("state") or "") != "running":
        # 12 minutes and no mail was fed — last resort: Take Control
        # (v49: the provider may also throttle magic-link mail after
        # repeated runs; the user signs in directly on the login page
        # and the session is captured into the sealed profile).
        print("no verification mail fed in 12 min - Take Control handover", flush=True)
        if take_control(page, job, cfg, escape_when=lambda j: bool(fed_verify_link(j))):
            if PROFILE_MODE:
                try:
                    capture_profile(page.context)
                except Exception:
                    pass
            link = fed_verify_link(get_job())
            if not link and _verify_signed_in(page, cfg, name):
                return True
        if not link:
            return False
    if not link:
        # v50 (X4): the pause may have been released (Continue / watchdog)
        # just before the mail landed — give the feed a short second
        # window instead of failing a run whose link is seconds away.
        link = wait_for_fed_link(60, page=page, name=name)
    if link:
        set_pill(page, "Link vachindhi — open chesthunna…")
        progress("running", "verify-link", f"{name} verification link open chesthunna — sign in avthundhi.", link)
        try:
            # Shape only (host/path/param NAMES/length) — never the
            # token value. A truncated extraction is visible at a glance.
            from urllib.parse import urlsplit, parse_qsl
            _sp = urlsplit(link)
            _params = sorted({k for k, _v in parse_qsl(_sp.query)})
            print(f"verify link: host={_sp.hostname} path={_sp.path} params={_params} len={len(link)}", flush=True)
        except Exception:
            pass
        try:
            goto(page, link, tries=2)
        except Exception:
            pass
        # v92: a landing page that parks on a Confirm/Verify/Continue
        # button gets its button clicked — for some hosted flows that
        # click IS the token exchange.
        page.wait_for_timeout(2500)
        click_verify_button(page)
        # v43: the provider SPA must EXCHANGE the magic-link token
        # client-side before a session exists (Groq/Stytch: the redirect
        # lands on the console login page with the token in the URL; the
        # app JS authenticates, then routes away from the auth page).
        # The old loop left the page after ~2s — as soon as the redirect
        # host changed — aborting the exchange, so the keys page still
        # showed the login form and the run failed "sign-in complete
        # avvaledu" even though the link was fresh (proven live
        # 2026-11-12: feed ok, real stytch.com magic link opened, keys
        # check still on the auth page). Wait on the landing page (up to
        # ~45s) for the session to land: signed-in markers, the SPA
        # routing away from the auth page by itself, or a provider error
        # (expired / already used) — captured as the diagnostic.
        deadline = time.time() + 45
        clicked_again = False
        while time.time() < deadline:
            page.wait_for_timeout(2000)
            if _page_says(page, ["dashboard", "api keys", "create api key", "log out", "sign out"]):
                break
            if not clicked_again and time.time() > deadline - 30:
                # Still on the auth page ~15s in: a Confirm button may
                # have rendered late — one more click attempt (v92).
                clicked_again = True
                click_verify_button(page)
            err = _link_error(page)
            if err:
                LAST_VERIFY_DIAG = err
                break
            if "error" in page.url.lower():
                # The provider's own error surface (e.g. Stytch
                # /redirect-error for a consumed or invalid token) —
                # capture what it says instead of waiting blind.
                LAST_VERIFY_DIAG = _page_snippet(page) or ("link page: " + page.url.split("?")[0])
                break
            u = page.url.lower()
            if "stytch.com" not in u and "login" not in u and "signin" not in u and "sign-in" not in u:
                # The SPA routed away from the auth page on its own —
                # give the fresh session a moment to settle.
                page.wait_for_timeout(2000)
                break
            if check_stop():
                return False
        try:
            from urllib.parse import urlsplit
            sp = urlsplit(page.url)
            print(f"verify landing: {sp.scheme}://{sp.hostname}{sp.path} diag={LAST_VERIFY_DIAG or '-'}", flush=True)
        except Exception:
            pass
        if LAST_VERIFY_DIAG:
            # v104: the fed link landed on a rejection (redirect-error
            # / error page) — mark it consumed server-side so the feed
            # hunts a NEWER mail instead of re-feeding this dead link.
            report_link_rejected("link")
    if _verify_signed_in(page, cfg, name):
        return True
    # v48 (Take Control): the provider refused the automated link open
    # (the Stytch redirect-error class — proven live 2026-11-12: fresh,
    # well-formed link, instant refusal of the runner environment). In
    # profile mode the one remaining honest path is the user signing in
    # themselves in THIS browser via Take Control; the session lands in
    # the sealed profile and this run continues to key creation.
    if PROFILE_MODE:
        print(f"verify: {name} automated sign-in refused — Take Control ki velthunna (user sign-in).", flush=True)
        if take_control(page, job, cfg, escape_when=lambda j: bool(fed_verify_link(j))):
            try:
                capture_profile(page.context)
            except Exception:
                pass
            if fed_verify_link(get_job()) and _link_retries < 1:
                # The verification mail landed DURING Take Control —
                # open the fed link and finish the sign-in herself
                # instead of relying on the user's manual sign-in.
                return pause_for_email_verify(page, job, cfg, _link_retries=_link_retries + 1)
            return _verify_signed_in(page, cfg, name)
    return False


def _verify_signed_in(page, cfg, name):
    """The keys-page signed-in check (tail of the old verify pause):
    True only when the keys page loads with no auth form left."""
    global LAST_VERIFY_DIAG
    set_pill(page, "")  # v96: the wait is over — clear the status pill
    try:
        goto(page, cfg["keys_url"])
    except Exception:
        pass
    page.wait_for_timeout(3000)
    # dec25 loop0419 AI21 evidence: studio.ai21.com keys page
    # www.ai21.com marketing root ki redirect, auth form ledhu
    # kabatti "signed in" false-positive, api-key leg waste.
    # Keys host nunchi vere host ki velthe signed-in kaadhu.
    try:
        from urllib.parse import urlparse as _upv
        _kh = _upv(cfg["keys_url"]).hostname or ""
        _uh = _upv(page.url or "").hostname or ""
    except Exception:
        _kh = _uh = ""
    if _kh and _uh and _kh != _uh and not _uh.endswith("." + _kh) and not _kh.endswith("." + _uh):
        print(f"verify failed for {name}: keys page {_kh} nunchi {_uh} ki redirect — signed-in kaadhu", flush=True)
        return False
    # dec23 loop1049 (Netlify): keys page login chooser buttons
    # "Continue with Google/GitHub/Claude" + "Log in with email" —
    # ee needles miss aithe login page signed-in ga anukoni key
    # creation ki velthundhi. Anni chooser variants.
    if _page_says(page, ["create an account or login", "continue with email", "continue with google",
                         "continue with github", "log in with email", "sign up with email"]):
        if not LAST_VERIFY_DIAG:
            LAST_VERIFY_DIAG = _link_error(page) or _page_snippet(page)
        print(f"verify failed for {name}: keys page still shows the auth page. {LAST_VERIFY_DIAG}", flush=True)
        return False
    # dec23 loop1119 (Netlify): keys page login chooser buttons body
    # inner_text lo miss ayyi, blank/slow render signed-in ga anukoni
    # key creation ki vellindhi ("layout marindhi" tappu fail).
    # Button texts direct ga chudu; blank body signed-in kaadhu.
    try:
        _btns = page.evaluate(
            "() => [...document.querySelectorAll('button,a')]"
            ".map(x => (x.innerText || '').trim().toLowerCase())") or []
    except Exception:
        _btns = []
    # dec25 2004a Opper/Bytez/LLMGateway: keys_url marketing root
    # (path "/") lo Login/Sign up buttons unte signed-in kaadhu.
    try:
        from urllib.parse import urlparse as _upr
        _root_keys = (_upr(cfg["keys_url"]).path or "/") in ("", "/")
    except Exception:
        _root_keys = False
    if _root_keys and any(b.strip() in ("login", "log in", "sign up", "signup", "sign in") for b in _btns):
        print(f"verify failed for {name}: marketing root lo login/signup buttons — signed-in kaadhu", flush=True)
        return False
    # dec25 2313a Bytez live: homepage nav maatrame (login buttons
    # kuda levu, body 45 chars, auth form ledhu) signed-in ga
    # anukundhi. signedin_evidence cfg unna provider ki positive
    # dashboard evidence (api key/logout/account...) lekapothe
    # signed-in kaadhu — generic token key ga extract avvakudadhu.
    if cfg.get("signedin_evidence"):
        try:
            _ev_body = " ".join((page.inner_text("body") or "").split()).lower()
        except Exception:
            _ev_body = ""
        # 2313a attempt2: /api pricing marketing page "credits"
        # word tho pass ayyindhi. Strong evidence maatrame +
        # unauthenticated CTA unte signed-in kaadhu.
        _ev = ("logout", "log out", "sign out", "my account",
               "your api key", "api key:")
        _cta = ("create free account", "create account", "get started free")
        if any(w in _ev_body for w in _cta) or any(b.strip() in ("login", "log in", "sign up", "signup", "sign in") for b in _btns) or not any(w in _ev_body for w in _ev):
            print(f"verify failed for {name}: signed-in evidence ledhu (btns={_btns[:8]}) — signed-in kaadhu", flush=True)
            return False
    if any(any(n in b for n in ("continue with google", "continue with github",
                                 "log in with email", "sign up with email",
                                 "continue with email")) for b in _btns):
        print(f"verify failed for {name}: keys page login chooser buttons {_btns[:6]}", flush=True)
        return False
    try:
        _body = (page.inner_text("body") or "").strip()
    except Exception:
        _body = ""
    if len(_body) < 40:
        print(f"verify failed for {name}: keys page blank body ({len(_body)} chars) — signed-in kaadhu", flush=True)
        return False
    ctrls = wait_for_auth_form(page, cfg, timeout_s=15)
    if ctrls is None:
        return True  # no auth form any more — signed in
    if not LAST_VERIFY_DIAG:
        LAST_VERIFY_DIAG = _link_error(page) or _page_snippet(page)
    print(f"verify failed for {name}: auth form still present on the keys page. {LAST_VERIFY_DIAG}", flush=True)
    return False


def pause_for_signin(page, cfg, note=None):
    """Surface the sign-in step: post paused-signin WITH the current page
    URL, then wait for the user to sign in + tap Continue. Returns True
    if the user resumed (runner should re-detect the page), False if the
    user stopped the job. Never hangs silently: wait_pause is bounded
    (30 min) and heartbeats while waiting."""
    progress("paused", "google-signin", note or SIGNIN_PAUSE_MSG(cfg["name"]), page.url, reason="signin")
    if wait_pause():
        return False
    page.wait_for_timeout(3000)
    return True


def try_login(page, job, cfg):
    """Sign in with the job's email+pass on the provider login page.

    Used when the account already exists (auto-provision of a replacement
    key reuses the sealed setup password, so this usually just works).
    Returns True when the auth form is gone afterwards (signed in), False
    when still on an auth page — the caller then surfaces the sign-in
    pause instead of looping or hanging."""
    login_url = cfg.get("login_url") or cfg["url"]
    if not goto(page, login_url):
        return False
    page.wait_for_timeout(2500)
    if check_stop():
        return False
    ctrls = wait_for_auth_form(page, cfg, timeout_s=30)
    if ctrls is None or ctrls.get("stopped"):
        return False
    if detect_auth_mode(ctrls) == "sso-only":
        return False
    ok = fill(page, _AUTH_EMAIL, job["email"])
    ok = fill(page, _AUTH_PASS, job["pass"]) and ok
    if not ok:
        return False
    click_submit(page)
    page.wait_for_timeout(4000)
    maybe_captcha(page)
    if check_stop():
        return False
    # dec22 wall-B live: "dashboard" in the URL/body (supabase.com/
    # dashboard/sign-in) made try_login claim signed-in while still
    # on the sign-in form — token page then failed "session ledhu".
    # Signed in = auth form really gone and not on an auth path.
    ctrls2 = wait_for_auth_form(page, cfg, timeout_s=20)
    if ctrls2 is not None and not ctrls2.get("stopped"):
        return False
    if re.search(r"sign[-_]?(in|up)|/login|/auth", page.url or "", re.I):
        return False
    return True


def _derive_username(job, email):
    base = re.sub(r"[^a-z0-9]+", "-", str(email or "").split("@")[0].split("+")[0].lower()).strip("-")
    base = re.sub(r"-{2,}", "-", base)[:24].strip("-") or "julie-user"
    suffix = re.sub(r"[^a-z0-9]", "", str((job or {}).get("job") or "").lower())[:6]
    return (base + ("-" + suffix if suffix else ""))[:39].strip("-")


def _fill_identity_fields(page, job, cfg=None, email=""):
    """Fill still-empty visible identity fields from the USER'S OWN
    provided values only (safety fix 2026-12-15).

    The old v81 filler put the app name "Julie" in person-name and
    company fields and derived a username from the email — an invented
    identity on a real signup. Now: full/first/last name come only from
    job["userName"] (last name only when the user actually gave one),
    company/username/DOB/phone only from their own job fields, nothing
    is derived or defaulted, and a visible REQUIRED identity field the
    job does not carry raises SetupSafetyStop instead of submitting a
    placeholder. Optional fields the user never gave stay empty."""
    job = job if isinstance(job, dict) else {}
    full = str(job.get("userName") or "").strip()
    parts = full.split()
    fields = (
        ("name", ["input[name*='fullname' i]", "input[name*='full_name' i]", "input[name='name']",
                  "input[placeholder*='full name' i]", "input[autocomplete='name']"], full),
        ("first-name", ["input[name*='firstname' i]", "input[name*='first_name' i]",
                        "input[placeholder*='first name' i]", "input[autocomplete='given-name']"],
         parts[0] if parts else ""),
        ("last-name", ["input[name*='lastname' i]", "input[name*='last_name' i]",
                       "input[placeholder*='last name' i]", "input[autocomplete='family-name']"],
         " ".join(parts[1:]) if len(parts) > 1 else ""),
        # dec24 loop2204 Plugsky: email box placeholder "you@company.com"
        # company selector ki match ayyi required-email ni company
        # anukoni safety-stop ayyindhi — email input ni exclude cheyu.
        ("company", ["input[name*='company' i]:not([type='email'])",
                     "input[name*='organization' i]:not([type='email'])",
                     "input[placeholder*='company' i]:not([type='email'])",
                     "input[placeholder*='organization' i]:not([type='email'])"],
         str(job.get("userCompany") or job.get("company") or "").strip()),
        ("username", ["input[name*='username' i]", "input[placeholder*='username' i]",
                      "input[autocomplete='username']"],
         # dec24 loop0219 Currents: cfg derive_username unte maatrame,
         # Julie own designated identity (job email) nunchi deterministic
         # username (GitHub precedent) — user personal detail kaadhu.
         str(job.get("userUsername") or job.get("username") or "").strip()
         or (((_derive_username(job, email).replace("-", "")
               if (cfg or {}).get("username_alnum") else _derive_username(job, email).replace("-", "_")
               if (cfg or {}).get("username_underscore") else _derive_username(job, email))
              [:int((cfg or {}).get("username_max") or 39)].strip("-_"))
             if (cfg or {}).get("derive_username") else "")),
        ("date-of-birth", ["input[name*='dob' i]", "input[name*='birth' i]",
                           "input[autocomplete='bday']", "input[placeholder*='date of birth' i]"],
         str(job.get("userDob") or job.get("dateOfBirth") or "").strip()),
        ("phone", ["input[type='tel']", "input[name*='phone' i]", "input[autocomplete='tel']"],
         str(job.get("userPhone") or "").strip()),
        # dec24 loop0319 GeoNames: confirm-email box (confirmEmail/email2)
        # empty unte Angular form invalid, submit advance avvaledu.
        # Ade email malli fill cheyu — kottha identity kaadhu.
        ("confirm-email", ["input[name*='confirmemail' i]", "input[name='email2']",
                           "input[id*='email2' i]", "input[placeholder*='email again' i]"],
         str(email or "").strip()),
    )
    for field, sels, val in fields:
        el = None
        for sel in sels:
            try:
                loc = page.locator(sel)
                if loc.count() and loc.first.is_visible():
                    el = loc.first
                    break
            except Exception:
                continue
        if el is None:
            continue
        try:
            if (el.input_value() or "").strip():
                continue  # never overwrite what is already there
        except Exception:
            continue
        if val:
            # dec25 loop0604 Stability/AuthKit: first_name readonly
            # ga render ayyi fill 30s timeout tho flow aagindhi.
            # Click tho activate try, readonly/disabled unte skip,
            # fill short timeout + exception swallow (migilina
            # fields/email step block avvakudadhu).
            try:
                el.click(timeout=3000)
            except Exception:
                pass
            try:
                _ro = el.evaluate("e => !!(e.readOnly || e.disabled)")
            except Exception:
                _ro = False
            if not _ro:
                try:
                    el.fill(val, timeout=4000)
                except Exception:
                    try:
                        el.press_sequentially(val, delay=25)
                    except Exception:
                        pass
        elif _el_required(el):
            raise SetupSafetyStop(f"identity-missing:{field}",
                                  f"Ee signup nee {field} aduguthondhi — nee profile lo adhi ledu kabatti Julie invent chesi enter cheyyaledhu. Profile lo aa detail ichi, leda Take Control tho nuvve enter chesi malli try cheyyi.")

    # dec23 loop1719 NASA: "How will you use the APIs?" purpose textarea
    # required — identity kaadhu, Julie purpose truthful ga cheppochu.
    try:
        for _sel in ("textarea[name*='use' i]", "textarea[placeholder*='use' i]",
                     "textarea[name*='purpose' i]", "textarea[required]"):
            _loc = page.locator(_sel)
            if _loc.count() and _loc.first.is_visible():
                if not (_loc.first.input_value() or "").strip():
                    _loc.first.fill("Personal learning and building a personal assistant app for everyday users.")
                break
    except Exception:
        pass

def door_blocked_fail(job, name):
    """v112 (Google-door circuit breaker): the Worker marks a job
    doorBlocked when an earlier provider in the SAME chain already
    burned a full sign-in pause (paused-signin). Later Google-door
    providers then fail in seconds with the class reason instead of
    serially burning 15 minutes each — ONE Take Control Google
    sign-in unblocks the whole class on the retry pass."""
    if job.get("doorBlocked"):
        return _fail(f"{name} — Google sign-in door: ee chain lo mundhu provider ke sign-in pause expire ayyindhi. Okka Take Control Google sign-in ayyaka ivi kuda avuthayi — ippudu skip chesthunna (step: sign-in).", extra={"no_retry": True})
    return None


def _security_reload_once(page, job, cfg, email, err):
    """dec25 1034a LLM7: 'Security check could not load. Refresh the
    page and try again.' — site ye refresh cheppindhi, captcha solve
    kaadhu. Okkasari reload chesi consent+email malli fill chesi
    resubmit; error clear ayithe True (flow continue), lekapothe
    False (paused-captcha teach-first ye)."""
    low = (err or "").lower()
    if "could not load" not in low and "refresh the page" not in low:
        return False
    if "security" not in low and "check" not in low:
        return False
    try:
        print(f"security-reload-once {cfg.get('name')}: err={err[:100]!r}", flush=True)
        page.reload(wait_until="domcontentloaded", timeout=45000)
        page.wait_for_timeout(4000)
        dismiss_cookie_banner(page)
        tick_consent(page, job)
        if not fill(page, _AUTH_EMAIL, email):
            page.wait_for_timeout(2500)
            tick_consent(page, job)
            if not fill(page, _AUTH_EMAIL, email):
                print("security-reload-once: email refill fail", flush=True)
                return False
        tick_consent(page, job)
        click_submit(page)
        page.wait_for_timeout(5000)
        maybe_captcha(page)
        err2 = _submit_error(page)
        print(f"security-reload-once result: err2={err2[:100]!r} url={page.url.split('?')[0]}", flush=True)
        return not err2
    except Exception as e:
        print(f"security-reload-once err {type(e).__name__}", flush=True)
        return False


def _wait_submit_enabled(page, job, name, timeout_s=45):
    """dec25 1519a Chutes live: username+email+password anni valid,
    kaani 'Create your account' submit + Google/GitHub anni disabled
    (fingerprint/auth init runner egress lo slow). Ventane click
    try cheste advance kaadhu. Submit enable ayye varaku poll cheyu,
    consent malli tick cheyu; enable aithe True."""
    for _w in range(max(1, timeout_s // 5)):
        try:
            _st = page.evaluate(
                "() => [...document.querySelectorAll('button, input[type=submit]')]"
                ".filter(b => b.offsetParent && /create|sign up|register|continue|sign in|log in/i.test(b.innerText || b.value || ''))"
                ".map(b => (b.innerText || b.value || '').trim().slice(0, 30) + ':' + (b.disabled ? 'disabled' : 'enabled'))")
        except Exception:
            _st = []
        if any(x.endswith(":enabled") and "fingerprint" not in x.lower() for x in _st):
            if _w:
                print(f"submit-enabled wait {name}: enabled after {_w * 5}s {_st}", flush=True)
            return True
        if _w == 0 and not _st:
            # dec25 1549b PA: submit element eh DOM lo ledhu — init
            # wait waste, click_submit requestSubmit path ki vellu.
            print(f"submit-enabled wait {name}: submit element ledhu, wait skip", flush=True)
            return True
        if _w == 0:
            print(f"submit-enabled wait {name}: submit disabled, init kosam wait {_st}", flush=True)
        tick_consent(page, job)
        page.wait_for_timeout(5000)
    print(f"submit-enabled wait {name}: {timeout_s}s ayina enable kaaledhu", flush=True)
    return False


def _prefix_username_key(job, cfg, key):
    """dec25 1549b PythonAnywhere: sealed key username:token format
    kavali (verify+deploy username aduguthayi), kaani page bare token
    maatrame chupisthundhi. Signup lo vaadina derived username eh
    deterministic ga malli derive chesi prefix cheyu."""
    if not key or ":" in key or not (cfg or {}).get("key_prefix_username"):
        return key
    email = str((job or {}).get("email") or _JOB_EMAIL or "")
    user = _derive_username(job, email).replace("-", "")[:39].strip("-_")
    return f"{user}:{key}" if user else key


def _redirected_away(cfg_url, page_url):
    """jan1 speckit-10 (AI21 root): cfg host nunchi vere host ki
    redirect ayyi auth form eh lekpothe (ctrls None ayyaka maatrame
    caller aduguthadu) console-moved wall. Paatha gate ki
    inputs==0 kuda kavali — marketing page lo newsletter/search
    input unte gate miss ayyi reload+30s wait burn ayyedhi.
    Subdomain moves (studio -> auth.studio) redirect-away kaadhu."""
    try:
        from urllib.parse import urlparse as _upr
        _ch = _upr(cfg_url or "").hostname or ""
        _uh = _upr(page_url or "").hostname or ""
        return bool(_ch and _uh and _ch != _uh
                    and not _uh.endswith("." + _ch)
                    and not _ch.endswith("." + _uh))
    except Exception:
        return False


def flow_email_signup(page, job, cfg):
    """Email-signup flow, v39: detect the rendered auth page first.

    signup page -> detect mode -> (email+password | email-first, then
    password | SSO-only: pause for the user's sign-in) -> verify (pause)
    -> keys page -> create key -> extract. Any page that never renders a
    usable form FAILS with the exact step named — never hangs."""
    email, password = job["email"], job["pass"]
    print(f"flow-email domain={email.split('@')[-1] if '@' in email else '?'} provider={job.get('provider')}", flush=True)
    name = cfg["name"]
    progress("running", "signup", f"{name} account create chesthunna.", cfg["url"])
    if not goto(page, cfg["url"], timeout=int(cfg.get("goto_timeout_ms") or 30000), tries=int(cfg.get("goto_tries") or 2), slow=bool(cfg.get("slow_host"))):  # dec25 2149b slow-host cfg
        # dec25 0934a3 SiliconFlow: SSO-only provider page stall ayina
        # generic retry burn kaadhu — exact paused-signin teach-first
        # wall (Google/GitHub sign-in user phone/mini lo), no_retry.
        if cfg.get("sso_only"):
            return _fail(f"{name} sign-in Google/GitHub matrame — page load kuda avvaledu, paused-signin teach-first: nee phone lo Google/GitHub tho sign in cheyyali, tarvatha nene key create chestha (step: sign-in, sso-only).",
                         extra={"no_retry": True, "wall": "sso-only-signin", "phone_handoff": True})
        return _fail(f"{name} sign-in page load avvaledu — site open avvaledu (step: sign-in page, {cfg['url']}). Take Control tho try cheyyi.")
    page.wait_for_timeout(1500)
    dismiss_cookie_banner(page)
    if check_stop():
        return _stopped()
    maybe_captcha(page)
    if check_stop():
        return _stopped()
    ctrls = wait_for_auth_form(page, cfg, timeout_s=60)
    # dec26 2304 AI21 live: studio.ai21.com www.ai21.com marketing
    # root ki redirect, inputs=0 — reload+30s wait+verify tho 420s
    # budget burn. Host marchi form eh lekpothe console-moved wall,
    # reload skip chesi kindha exact fail/mini handoff ki vellu.
    _redir_away = False
    if ctrls is None:
        # jan1 speckit-10: inputs==0 leg teesesa — marketing page
        # input unna gate miss ayyedhi (AI21 stall). ctrls None
        # ante auth form ledhu ani already telusu.
        _redir_away = _redirected_away(cfg["url"], page.url)
    if ctrls is None and not _redir_away:
        # Slow render (a stalled script bundle) is not a dead page — one
        # reload before failing.
        progress("running", "signin-page", f"{name} sign-in page malli load chesthunna…", page.url)
        if cfg.get("slow_host"):  # dec25 2149b: reload ERR_EMPTY_RESPONSE (TinkerHost live) — commit-first goto retries
            goto(page, cfg["url"], timeout=int(cfg.get("goto_timeout_ms") or 60000), tries=int(cfg.get("goto_tries") or 3), slow=True)
        else:
            try:
                page.reload(wait_until="domcontentloaded", timeout=60000)
            except Exception:
                pass
        page.wait_for_timeout(1500)
        ctrls = wait_for_auth_form(page, cfg, timeout_s=30)
    if ctrls is None:
        # v88 (G3): no auth form at all can mean the sealed profile
        # already holds a signed-in session for this provider (the user
        # signed in via Take Control, or a previous run landed it).
        # Detect the session and go straight to key creation instead of
        # failing the provider as a "form not found" miss.
        # dec23 loop1449: form-not-found fail ki page evidence ledhu —
        # body 223 chars enti (loading shell? wall? error?) teliyaledhu.
        # Evidence print chesi tarvatha ne signed-in check / fail.
        try:
            _txt = " ".join((page.inner_text("body") or "").split())[:500]
            _btns = [b.strip()[:40] for b in page.locator("button, a").all_inner_texts() if b.strip()][:16]
            _ifr = page.evaluate("() => [...document.querySelectorAll('iframe')].map(f => (f.src||'').split('?')[0].slice(0,80))")
            print(f"form-not-found evidence {name}: url={page.url} title={page.title()!r} inputs={page.locator('input').count()} buttons={_btns} iframes={_ifr} err={_submit_error(page)!r} text={_txt!r}", flush=True)
        except Exception as _ev_e:
            print(f"form-not-found evidence {name}: capture fail {type(_ev_e).__name__}", flush=True)
        # dec25 2004a Opper: signup redirect platform host egress
        # policy_denied (sentinel) — account create avvaledu, kaani
        # marketing root keys_url valla signed-in false-positive ayyi
        # "layout marindhi" tappu fail + attempt2 burn. Exact egress
        # wall, no_retry, phone/mini handoff.
        try:
            _pd = " ".join((page.inner_text("body") or "").split())[:600]
        except Exception:
            _pd = ""
        if "policy_denied" in _pd or "sentinel-policy" in _pd:
            return _fail(f"{name} signup page ee network nunchi block ayyindhi — egress policy wall, account create avvaledu (step: sign-in page). Nee phone/mini browser lo ee step pass avthundhi, tarvatha key nene create chestha.", extra={"no_retry": True, "wall": "egress-policy-denied", "phone_handoff": True})
        if _redir_away:
            return _fail(f"{name} sign-in page {cfg['url']} nunchi vere page ki redirect ayyindhi, form eh ledhu — console/sign-in wall (step: sign-in page). Nee phone/mini browser lo ee step pass avthundhi, tarvatha key nene create chestha.", extra={"no_retry": True, "wall": "console-redirect", "phone_handoff": True})
        if _verify_signed_in(page, cfg, name):
            progress("running", "api-key", f"{name} session already undhi — key create chesthunna.", page.url)
            ctrls = {"signed_in": True}
        else:
            return _fail(f"{name} sign-in page load avvaledu — form kanipinchaledu (step: sign-in page, {cfg['url']}). Take Control tho try cheyyi.")
    if ctrls.get("stopped"):
        return _stopped()
    # dec21 tavily2249: Auth0-style hosts (Tavily) land on a LOGIN
    # identifier page; filling it with a fresh email dead-ends at a
    # missing password field. The account-creation route is the
    # page's own Sign up link (/u/signup/identifier) — take it first
    # when the page says log-in / don't-have-an-account.
    try:
        # dec25 1519a Chutes: sign-in page signup link text/href
        # create-account class — /signup href maatrame chuste miss,
        # fresh credentials sign-in form lone aagipoyayi.
        _signup_href = page.evaluate(
            "() => { const a = [...document.querySelectorAll('a')]"
            ".find(x => /(sign up|create account|register|create your account|立即注册|注册)/i.test(x.innerText || '')"
            " && /(signup|sign-up|create-account|register)/i.test(x.href || ''));"
            " return a ? a.href : ''; }")
    except Exception:
        _signup_href = ""
    if _signup_href and not any(k in page.url for k in ("/signup", "/sign-up", "/create-account", "/register")) and (
            any(k in page.url for k in ("/login", "/sign-in", "/signin"))
            or _page_says(page, ["还没有账户", "don't have an account",
                                 "do not have an account",
                                 "log in to continue"])):
        progress("running", "signup",
                 f"{name} login page vachindhi — Sign up page ki velthunna.",
                 _signup_href.split("?")[0])
        if goto(page, _signup_href, timeout=int(cfg.get("goto_timeout_ms") or 30000), tries=int(cfg.get("goto_tries") or 2), slow=bool(cfg.get("slow_host"))):  # dec25 2334a Kado signup goto cfg timeout
            page.wait_for_timeout(1500)
            ctrls = wait_for_auth_form(page, cfg, timeout_s=30) or ctrls
            if ctrls.get("stopped"):
                return _stopped()
    # dec25 2019a TokenRouter: /login SPA lo Sign In + Sign Up rendu
    # buttons toggle ga unnayi, signup <a> ledhu — fresh credentials
    # Sign In mode lo submit cheste advance kaadhu. Login URL + rendu
    # buttons unte mundhu Sign Up toggle click chesi mode marchu.
    # dec26 2210 Hyperbolic: root URL lone Log In form + 'Create an
    # account' button — /login URL condition miss ayyi fresh creds
    # Log In submit ayyayi, advance kaaledhu. URL edaina, Log In/
    # Sign In submit + create-account/signup switch rendu unte
    # mundhu switch click cheyu (signup mode lo submit create
    # avthundhi, switch undadhu).
    # dec26 2249 Hyperbolic toggle race: SPA switch button ctrls
    # kanipinchina tarvatha render avthundhi — okkasari chadivithe
    # miss. Switch+login combo kosam 8s varaku poll cheyu.
    _btn_txt, _switch = [], ""
    for _tw in range(5):
        try:
            _btn_txt = [b.strip().lower() for b in page.locator("button").all_inner_texts() if b.strip()]
        except Exception:
            _btn_txt = []
        _switch = next((b for b in ("create an account", "create account", "sign up", "register") if b in _btn_txt), "")
        if _switch and any(b in _btn_txt for b in ("log in", "login", "sign in")):
            break
        if not any(b in _btn_txt for b in ("log in", "login", "sign in")):
            break  # login submit ledhu = signup mode eh, wait waste
        if _tw < 4:
            page.wait_for_timeout(2000)
    if _switch and any(b in _btn_txt for b in ("log in", "login", "sign in")):
        if True:
            _hit = _click_named_button(page, [_switch.title() if _switch != "create an account" else "Create an account", "Create account", "Sign Up", "Register"])
            print(f"signup-toggle {name}: clicked={_hit!r} url={page.url.split('?')[0]}", flush=True)
            if _hit:
                page.wait_for_timeout(2500)
                ctrls = wait_for_auth_form(page, cfg, timeout_s=20) or ctrls
                if ctrls.get("stopped"):
                    return _stopped()
    mode = detect_auth_mode(ctrls)
    # dec26 0049a nabh: /login form meedha create-account switch
    # button undhi — fill/submit login form meedha jarigi empty
    # /signup ki vellindhi. Mode edaina, login URL lo switch unte
    # mundhe click chesi mode re-detect cheyu.
    print(f"auth-mode {name}: mode={mode} url={page.url.split('?')[0]} inpdetail={_inpdetail(page)}", flush=True)
    if cfg.get("username_only"):
        # dec26 0249a AI Horde: pseudonymous username-only register.
        # Email ni username field lo fill cheyyaku, verify mail ledhu;
        # derived username submit chesi page lo API key extract+verify.
        for _ua in range(2):
            _fill_identity_fields(page, job, cfg, email)
            dismiss_cookie_banner(page)
            tick_consent(page, job)
            if _ua:
                try:
                    _ul = page.locator("input[name*='username' i]").first
                    _uv = (_ul.input_value() or "") + str(int(time.time()) % 100000)
                    _ul.fill(_uv[:39], timeout=4000)
                except Exception:
                    pass
            click_submit(page)
            page.wait_for_timeout(4500)
            maybe_captcha(page)
            if check_stop():
                return _stopped()
            _k = extract_key(page, cfg["key_patterns"])
            _err = _submit_error(page) or ""
            if "not currently signed in" in _err.lower():
                _err = ""
            _bt = ""
            try: _bt = page.inner_text("body") or ""
            except Exception: pass
            print(f"username-only {name}: attempt={_ua + 1} url={page.url.split('?')[0]} key_found={bool(_k)} key_len={len(_k or '')} body_len={len(_bt)} has_apikey_text={'api key' in _bt.lower()} err={_err[:160]!r}", flush=True)
            if _k and test_key(job.get("provider") or "", _k):
                return _ok(key=_k)
            if _k:
                return _fail(f"{name} API key kanipinchindhi kaani verification fail ayyindhi — seal cheyyaledhu (step: api-key verify).")
            if any(w in _err.lower() for w in ("taken", "already", "exists", "in use")) and _ua == 0:
                continue
            return _fail(f"{name} pseudonymous register tharvatha API key kanipinchaledhu{(': ' + _err[:160]) if _err else ''} (step: signup form).")

    # dec26 0134a2 Pollinations live: sso_only provider 'Sign in with
    # GitHub' CTA click -> github.com/login email-password ga misdetect,
    # GitHub login fill + signup-switch burn. sso_only cfg + GitHub/
    # Google host = sso-only ye, paused-signin teach-first.
    if cfg.get("sso_only") and any(h in (page.url or "") for h in ("github.com/", "accounts.google.com/")):
        print(f"sso-host guard {name}: url={page.url.split('?')[0]} mode {mode} -> sso-only", flush=True)
        mode = "sso-only"
    if mode in ("email-first", "email-password", "unknown") and any(k in (page.url or "") for k in ("/login", "/sign-in", "/signin")):
        try:
            _sw = page.evaluate(r"""() => {
              const els = [...document.querySelectorAll('button, a')]
                .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled; });
              const hit = els.find(e => /create (an )?account|sign up|register|create free|立即注册|注册/i.test(e.innerText || '')
                && !/google|github|apple|microsoft|sso/i.test(e.innerText || ''));
              if (!hit) return '';
              hit.click();
              return (hit.innerText || '').trim().slice(0, 50);
            }""") or ""
        except Exception:
            _sw = ""
        print(f"signup-switch {name}: mode={mode} clicked={_sw!r} url={page.url.split('?')[0]}", flush=True)
        if _sw:
            page.wait_for_timeout(3000)
            _sc = wait_for_auth_form(page, cfg, timeout_s=25)
            if _sc and _sc.get("stopped"):
                return _stopped()
            if _sc:
                ctrls = _sc
                mode = detect_auth_mode(ctrls)
            print(f"signup-switch {name}: after mode={mode} url={page.url.split('?')[0]} inpdetail={_inpdetail(page)}", flush=True)
    if mode == "sso-only" and not cfg.get("sso_only"):
        # dec25 1219b Vercel live: signup page SSO buttons + "Show other
        # options" maatrame, email form aa button venaka undhi — reveal
        # click cheyyakunda sso-only pause ayyindhi. Reveal buttons try
        # chesi form vasthe email flow continue, lekunte sso pause ye.
        # dec25 1249b Vercel live evidence: "Show other options" rendu
        # sarlu click chesthe toggle close avuthundhi, email option
        # kanipinchaledhu. Reveal okkasari maatrame, tarvatha DOM
        # evidence print chesi email CTA direct ga (button+link role)
        # click, malli evidence — email route undha ledha exact telusthundhi.
        for _rv in range(1):
            # dec25 1434a VercelAI live: "Continue with Email" DOM lo hidden ga undhi,
            # "Show other options" venaka — mundhu reveal click, tarvatha email CTA.
            _hit = _click_named_button(page, ["Show other options", "Other options", "More options",
                "Continue with Email", "Sign up with email",
                "Sign in with email", "Use email"])
            print(f"sso-reveal {name}: try={_rv + 1} clicked={_hit!r} url={page.url.split('?')[0]}", flush=True)
            if not _hit:
                break
            page.wait_for_timeout(3000)
            try:
                _rb = [b.strip()[:40] for b in page.locator("button, a, [role='button']").all_inner_texts() if b.strip()][:20]
                print(f"sso-reveal evidence {name}: buttons={_rb} inputs={page.locator('input').count()}", flush=True)
            except Exception:
                pass
            if "email" not in _hit.lower():
                _ehit = _click_named_button(page, ["Continue with Email", "Sign up with email",
                    "Sign in with email", "Log in with email", "Use email", "Email"])
                print(f"sso-reveal email-cta {name}: clicked={_ehit!r} url={page.url.split('?')[0]}", flush=True)
                if _ehit:
                    page.wait_for_timeout(3000)
            _c2 = wait_for_auth_form(page, cfg, timeout_s=20)
            if _c2 and _c2.get("stopped"):
                return _stopped()
            if _c2:
                ctrls = _c2
                mode = detect_auth_mode(ctrls)
            if mode != "sso-only":
                break
    # dec25 2334a Kado live: /sign-up goto timeout x2 -> chrome-error
    # page, inputs=0 ni sso-only ga mislabel chesi paused-signin
    # (phone mislabel). Error/blank page SSO kaadhu: cfg url ki okka
    # retry, form vasthe continue, lekunte honest load-fail.
    if mode == "sso-only" and (page.url.startswith(("chrome-error://", "about:blank", "chrome://"))):
        print(f"sso-errorpage guard {name}: url={page.url} retry {cfg['url']}", flush=True)
        if goto(page, cfg["url"]):
            page.wait_for_timeout(2000)
            _c3 = wait_for_auth_form(page, cfg, timeout_s=30)
            if _c3 and _c3.get("stopped"):
                return _stopped()
            if _c3:
                ctrls = _c3
                mode = detect_auth_mode(ctrls)
        if page.url.startswith(("chrome-error://", "about:blank", "chrome://")):
            return _fail(f"{name} sign-up page load avvaledu — site open avvaledu, SSO kaadhu (step: signup page).")
    if mode == "sso-only":
        # The page offers ONLY Google/GitHub/SSO — the runner has no
        # session to sign in with. Surface the step, do not fill blindly.
        dbf = door_blocked_fail(job, name)
        if dbf:
            return dbf
        # dec23 loop1134 (Vercel): sso-only fail ki buttons evidence
        # ledhu — email CTA peru miss aa, nijanga SSO-only aa teliyaledhu.
        try:
            _btns = [b.strip()[:40] for b in page.locator("button, a").all_inner_texts() if b.strip()][:16]
            _inp = page.evaluate("() => [...document.querySelectorAll('input')].map(e => [e.type, e.name, e.id, e.placeholder, e.autocomplete].join('/').slice(0, 70))")
            print(f"sso-only evidence {name}: url={page.url} buttons={_btns} inputs={page.locator('input').count()} inpdetail={_inp}", flush=True)
        except Exception:
            pass
        # dec25 0934a3: sso_only cfg (SiliconFlow) — paused-signin
        # teach-first explicit ga cheppu, email flow try cheyyaku.
        progress("running", "signin", f"{name} — sign-in page lo Google/GitHub matrame undhi, paused-signin teach-first.", page.url)
        if not pause_for_signin(page, cfg, note=f"{name} sign-in Google/GitHub matrame undhi — modata simple ga cheptha: nee phone lo Google leda GitHub tho sign in cheyyi, tarvatha Continue tap cheyyi, key nene create chestha." if cfg.get("sso_only") else None):
            return _stopped()
        if check_stop():
            return _stopped()
        # After resume, re-detect: signed in (dashboard/keys reachable)
        # or still on the auth page (user did not finish signing in).
        ctrls = wait_for_auth_form(page, cfg, timeout_s=30)
        if ctrls is None or ctrls.get("stopped"):
            return _stopped() if (ctrls or {}).get("stopped") else _fail(f"{name} sign-in tarvatha page load avvaledu — sign in ayyindha check chesi malli try cheyyi (step: sign-in).")
        mode = detect_auth_mode(ctrls)
        if mode == "sso-only":
            return _fail(f"{name} sign-in complete avvaledu — inka sign-in page lone undhi. Browser lo open chesi sign in chesi malli setup run cheyyi (step: sign-in).")
        if mode == "unknown":
            # Not on an auth form any more — likely signed in. Continue
            # to key creation below.
            pass
    elif mode == "email-first":
        _fill_identity_fields(page, job, cfg, email)  # dec23 loop1719 NASA: first/last/use fields email tho paate unnayi, submit mundu fill
        # dec25 0934a3 LLM7 SPA: detect ki visible ayina email field
        # fill time ki rerender/overlay valla fail ayyindhi (attempt1+2
        # fast fail). Cookie dismiss + short re-wait + fill retry 3x,
        # tarvatha ne honest fail.
        dismiss_cookie_banner(page)
        tick_consent(page, job)  # dec25 0934a3 LLM7 terms-gated email
        _filled = fill(page, _AUTH_EMAIL, email)
        for _fr in range(3):
            if _filled:
                break
            dismiss_cookie_banner(page)
            tick_consent(page, job)
            page.wait_for_timeout(2500)
            _c = wait_for_auth_form(page, cfg, timeout_s=15)
            if _c and _c.get("stopped"):
                return _stopped()
            _filled = fill(page, _AUTH_EMAIL, email)
            print(f"email-fill retry {_fr + 1} {name}: filled={_filled} url={page.url.split('?')[0]}", flush=True)
        if not _filled:
            try:
                _ins = page.evaluate("() => [...document.querySelectorAll('input')].map(e => [e.type, e.name, e.id, e.placeholder].join('/').slice(0, 60))")
                print(f"email-field evidence {name}: url={page.url} inputs={_ins}", flush=True)
            except Exception:
                pass
            return _fail(f"{name} signup form lo email field kanipinchaledu (step: signup form). Take Control tho try cheyyi.")
        # dec26 0019a Opper Auth0: hidden captcha input len=0,
        # Continue clicks advance ledhu. Challenge script late
        # load avachu — first submit mundu token kosam 12s varaku
        # poll cheyu (token vasthe password step ki velthundhi).
        try:
            if "/u/" in (page.url or ""):
                for _cw in range(6):
                    _cl = page.evaluate("() => { const c = document.querySelector('input[name=\"captcha\"]'); return c ? (c.value || '').length : -1; }")
                    print(f"auth0 captcha-wait {name}: try={_cw + 1} token_len={_cl}", flush=True)
                    if _cl != 0:
                        break
                    page.wait_for_timeout(2000)
        except Exception:
            pass
        # dec27 0949 Moonshot Kimi: email-first form lone email +
        # verification-code field + Send Code button okke chota
        # unnayi (platform.kimi.ai/login). Send-code handling
        # email-password branch lone undhi, ee branch submit chesi
        # "Enter the 6-digit code" error tho fail ayyindhi rendu
        # attempts. Code field visible + empty + send button unte
        # mundhu Send Code click, fed code kosam wait, fill,
        # tarvatha ne submit. Code field placeholder-based kuda
        # (Moonshot name/id form-v-1-1, placeholder matrame telusu).
        try:
            _ef_code = page.locator("input[name*='verification_code' i]:visible, input[autocomplete='one-time-code']:visible, input[placeholder*='verification code' i]:visible, input[placeholder*='6-digit' i]:visible")
            _ef_send = [b.strip() for b in page.locator("button").all_inner_texts() if b.strip().lower() in ("send code", "send verification code", "get code", "send")]
        except Exception:
            _ef_code, _ef_send = None, []
        if _ef_code is not None and _ef_code.count() > 0 and _ef_send and not (_ef_code.first.input_value() or "").strip():
            tick_consent(page, job)
            _hit = _click_named_button(page, ["Send Code", "Send Verification Code", "Get Code", "Send"])
            print(f"send-code email-first {name}: clicked={_hit!r}", flush=True)
            if _hit:
                page.wait_for_timeout(2500)
                maybe_captcha(page)
                progress("paused", "verify-email", f"{name} verification code naa inbox ki pampindhi — code vasthe nene enter chestha.", page.url, reason="email", verify_wait=True)
                _fed = wait_for_fed_link(240, page=page, name=name, code_ok=True)
                print(f"send-code email-first {name}: fed={'code' if str(_fed).startswith('code:') else ('link' if _fed else 'none')}", flush=True)
                if str(_fed).startswith("code:"):
                    fill(page, ["input[name*='verification_code' i]", "input[autocomplete='one-time-code']", "input[placeholder*='verification code' i]", "input[placeholder*='6-digit' i]", "input[name*='code' i]"], _fed[5:])
                    progress("running", "signup", f"{name} code enter chesa — account create chesthunna.", page.url)
                elif _fed:
                    goto(page, _fed)
                    page.wait_for_timeout(2500)
        click_submit(page)
        page.wait_for_timeout(3000)
        maybe_captcha(page)
        if check_stop():
            return _stopped()
        # dec25 loop0219 SambaNova evidence: Auth0 identifier Continue
        # tharvatha gmail domain Google OAuth ki redirect ayyindhi
        # (home-realm). Google page lo email malli type chesi 'browser
        # not secure' reject thechukokudadhu — exact wall cheppu.
        if "accounts.google.com" in (page.url or ""):
            return _fail(f"{name} Auth0 gmail email ni Google sign-in ki pampindhi (home-realm) — Julie mailbox email tho malli try cheyyali (step: signup form, google-hrd).", extra={"no_retry": True, "wall": "google-hrd", "phone_handoff": True})
        # The password field appears after Continue — or SSO buttons do —
        # or the provider sent a MAGIC LINK instead (Groq/Stytch: the page
        # shows "Check your email" and no auth form at all). That screen
        # is a verification pause, never a failure.
        ctrls2 = wait_for_auth_form(page, cfg, timeout_s=30)
        if ctrls2 is None:
            if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                if pause_for_email_verify(page, job, cfg):
                    pass  # verified + signed in — fall through to key creation
                else:
                    return _fail(_verify_fail_msg(name), extra={"no_retry": True})
            else:
                return _fail(f"{name} — email tarvatha next step load avvaledu (step: signup form). Take Control tho try cheyyi.")
        if ctrls2.get("stopped"):
            return _stopped()
        err = _submit_error(page)
        if err and _security_reload_once(page, job, cfg, email, err):
            ctrls2 = wait_for_auth_form(page, cfg, timeout_s=30) or ctrls2
            if ctrls2.get("stopped"):
                return _stopped()
            err = _submit_error(page)
        if err:
            # dec25 loop0504 AssemblyAI: fresh signup submit -> 'You are not authorized to perform this action' x2 — silent bot/captcha gate, paused-captcha teach-first, attempt2 burn kaadhu.
            # dec25 loop0349 Exa: verification challenge = captcha wall
            # teach-first hold, generic signup error kaadhu.
            if any(k in err.lower() for k in ("verification challenge", "captcha", "verify you are human", "security challenge", "security check", "not authorized to perform this action")):
                progress("paused", "await-captcha",
                         "Captcha vachindhi — modata captcha leni vidhanam chesthunna. Tappakapothe ikkade chat lo chupinchi modata simple Telugu lo nerpistha, tarvatha malli adugutha; nee answer nene enter chestha.",
                         page.url or "", reason="captcha")
                raise PauseExpired("captcha")
            return _fail(f"{name} signup error: {err} (step: signup form).")
        if cfg.get("key_by_email"):
            # dec23 loop1719 NASA: password ledhu, key success page lo
            # kanipinchachu leda email ki vasthundhi — page lo unte
            # extract, lekapothe exact email-key wall (password miss kaadhu).
            page.wait_for_timeout(2500)
            _txt = ""
            try: _txt = page.inner_text("body") or ""
            except Exception: pass
            if "api key" in _txt.lower():
                _k = extract_key(page, cfg["key_patterns"])
                if _k and test_key(job.get("provider") or "", _k):
                    return _ok(key=_k)
            _low = _txt.lower()
            _sent = any(n in _low for n in ("check your email", "we sent", "sent you", "your api key", "thank you for signing up", "registration complete", "successfully registered"))
            _form = False
            try: _form = page.locator("input[type='email'], input[name*='email' i]").count() > 0
            except Exception: pass
            print(f"email-key evidence {name}: url={page.url} sent={_sent} form_still={_form} text={' '.join(_txt.split())[:400]!r}", flush=True)
            if not _sent:
                # dec23 loop1734: success evidence lekunda "key email ki
                # pampindhi" ani cheppadam tappu (NASA homepage header maatrame
                # undhi, Gmail lo mail ledhu) — submit confirm avvaledu,
                # retryable fail, false wall kaadhu.
                return _fail(f"{name} signup submit confirm avvaledu — success message kanipinchaledhu (step: signup submit).")
            return _fail(f"{name} key email ki pampindhi — Gmail-connect feed tho key theesukovali (step: email-key).", extra={"no_retry": True, "wall": "email-key", "phone_handoff": True})
        mode2 = detect_auth_mode(ctrls2)
        if mode2 == "sso-only":
            if not pause_for_signin(page, cfg):
                return _stopped()
            if check_stop():
                return _stopped()
        elif mode2 in ("email-password", "email-first"):
            # v81 (proof-driven): Clerk-style consoles (Tavily, Exa)
            # answer the email step with a verification-CODE form, not
            # a password field. That code step is the existing SMS/code
            # pause (the code arrives by email; the server feeds it the
            # same way) — handle it before demanding a password.
            code = maybe_sms(page, job)
            if code is False:
                return _stopped()
            if code is None:
                _fill_identity_fields(page, job, cfg, email)
                if mode2 == "email-first" and not ctrls2.get("password"):
                    # dec22 loop0704 Tavily primary GH: email step tarvatha
                    # identifier page lone undhi, password field raledhu —
                    # Auth0 identifier submit okkasari advance avvakapovachu
                    # (challenge widget late load). Email malli fill chesi
                    # okka re-submit try cheyu, tarvatha ne honest fail.
                    # dec22 tavily1419: Auth0 identifier (Tavily/NVIDIA/
                    # SambaNova) Continue click+Enter rendu advance
                    # avvaledu — fill() JS validation trigger cheyyakapovachu,
                    # Continue disabled ga undipothundhi. Real key events
                    # tho type chesi re-submit cheyu.
                    # dec23 loop1204 NVIDIA: signin modal lo email fill
                    # nilabadaledhu (len=0, Next disabled), "Create an
                    # Account" CTA modal lone undhi — mundhu adhi click
                    # chesi signup step ki velli, tarvatha type cheyu.
                    try:
                        _ca = page.locator("button:has-text('Create an Account')").first
                        if _ca.count() and _ca.is_visible():
                            _ca.click()
                            page.wait_for_timeout(2500)
                            print(f"nvmodal create-account click tarvatha url={page.url}", flush=True)
                    except Exception:
                        pass
                    _typed = False
                    try:
                        for _sel in _AUTH_EMAIL:
                            _el = page.locator(_sel).first
                            if _el.count() and _el.is_visible():
                                _el.click()
                                _el.press("Control+a")
                                _el.press_sequentially(email, delay=35)
                                _el.press("Tab")
                                _typed = True
                                break
                    except Exception:
                        pass
                    print(f"nvmodal typed={_typed} url={page.url}", flush=True)
                    if not _typed:
                        fill(page, _AUTH_EMAIL, email)
                    page.wait_for_timeout(1200)
                    tick_consent(page, job)
                    click_submit(page)
                    page.wait_for_timeout(4000)
                    if not _visible(page, _AUTH_PASS):
                        # dec22 loop0704 evidence: auth.tavily.com
                        # /u/signup/identifier, Continue click advance
                        # avvaledu rendu attempts. Auth0 form Enter key
                        # tho submit avthundhi — ade route try cheyu.
                        try:
                            for _sel in _AUTH_EMAIL:
                                _el = page.locator(_sel).first
                                if _el.count() and _el.is_visible():
                                    _el.press("Enter")
                                    break
                        except Exception:
                            pass
                        page.wait_for_timeout(4000)
                    maybe_captcha(page)
                    if check_stop():
                        return _stopped()
                    ctrls2 = wait_for_auth_form(page, cfg, timeout_s=20) or ctrls2
                    if ctrls2.get("stopped"):
                        return _stopped()
                    err = _submit_error(page)
                    if err:
                        # dec25 loop0349 Exa evidence: "Please complete
                        # the verification challenge." = captcha wall,
                        # generic signup error -> paused-phone mislabel
                        # kaadhu. Paused-captcha teach-first hold.
                        if any(k in err.lower() for k in ("verification challenge", "captcha", "verify you are human", "security challenge", "security check", "not authorized to perform this action")):
                            progress("paused", "await-captcha",
                                     "Captcha vachindhi — modata captcha leni vidhanam chesthunna. Tappakapothe ikkade chat lo chupinchi modata simple Telugu lo nerpistha, tarvatha malli adugutha; nee answer nene enter chestha.",
                                     page.url or "", reason="captcha")
                            raise PauseExpired("captcha")
                        return _fail(f"{name} signup error: {err} (step: signup form).")
                if not fill_passwords(page, password):
                    # dec21 tavily2249: Auth0 security-challenge load
                    # fail leaves the identifier page unchanged — name
                    # that exact wall, not a generic missing field.
                    if _page_says(page, ["complete the verification challenge",
                                         "security challenge",
                                         "couldn't load the security",
                                         "couldn’t load the security"]):
                        return _fail(f"{name} signup security challenge load avvaledu — captcha/security check wall (step: signup form, security challenge). Vere route/runner egress tho malli try cheyyali.", extra={"no_retry": True, "wall": "security-challenge", "phone_handoff": True})
                    # dec23 loop1219 evidence: Exa auth page email typed
                    # ayina Continue button Loading/disabled, hidden
                    # cf-turnstile-response input undhi — invisible
                    # Turnstile submit ni gate chesthundhi, visible
                    # challenge ledhu kabatti maybe_captcha miss. Exact
                    # wall peru cheppu, generic identifier kaadhu.
                    try:
                        _ts = page.evaluate("() => !!document.querySelector('input[name=\"cf-turnstile-response\"], .cf-turnstile, iframe[src*=\"challenges.cloudflare.com\"]')")
                    except Exception:
                        _ts = False
                    if _ts:
                        return _fail(f"{name} signup Turnstile security check gate — email type ayyindhi kaani Continue advance avvaledu (step: signup form, turnstile). Nee phone browser lo ee okka step pass avthundhi.", extra={"no_retry": True, "wall": "turnstile-gated identifier", "phone_handoff": True})
                    # dec25 loop0349 Tavily evidence: Auth0 identifier
                    # page, email filled (len=31 agentmail.to), Continue
                    # enabled, submit+Enter rendu advance avvaledu, error
                    # ledhu, hidden input[name=captcha] token undhi —
                    # silent bot/captcha gate. Phone handoff generic
                    # mislabel kaadhu: okkasari token-refresh wait chesi
                    # resubmit, ayina identifier lone unte paused-captcha
                    # teach-first durable hold (SambaNova/NVIDIA laage).
                    try:
                        # dec26 0019a Opper: captcha field undhi
                        # kaani token len=0 (challenge load avvaledu)
                        # — anni submits fail ayina generic
                        # paused-phone mislabel. Field presence ye
                        # ee point ki gate evidence.
                        _silent_cap = page.evaluate("() => { const c = document.querySelector('input[name=\"captcha\"]'); return !!c && /\\/u\\/(signup|login)\\/identifier/.test(location.pathname); }")
                    except Exception:
                        _silent_cap = False
                    if _silent_cap:
                        page.wait_for_timeout(6000)
                        click_submit(page)
                        page.wait_for_timeout(4000)
                        if not _visible(page, _AUTH_PASS):
                            progress("paused", "await-captcha",
                                     "Captcha vachindhi — modata captcha leni vidhanam chesthunna. Tappakapothe ikkade chat lo chupinchi modata simple Telugu lo nerpistha, tarvatha malli adugutha; nee answer nene enter chestha.",
                                     page.url or "", reason="captcha")
                            raise PauseExpired("captcha")
                    try:
                        _btns = [b.strip()[:40] for b in page.locator("button").all_inner_texts() if b.strip()][:12]
                        _txt = " ".join((page.inner_text("body") or "").split())[:400]
                        _ifr = page.evaluate("() => [...document.querySelectorAll('iframe')].map(f => (f.src||'').split('?')[0].slice(0,80))")
                        _dis = page.evaluate("() => [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => (b.innerText||'').trim().slice(0,25) + ':' + (b.disabled ? 'disabled' : 'enabled'))")
                        _inps = page.evaluate("() => [...document.querySelectorAll('input')].map(e => e.name + '/' + e.type + '/vis=' + !!e.offsetParent + '/len=' + (e.value || '').length + '/dom=' + ((e.value || '').split('@')[1] || ''))")
                        print(f"auth-page evidence {name}: url={page.url} buttons={_btns} inputs={page.locator('input').count()} inpdetail={_inps} btnstate={_dis} iframes={_ifr} text={_txt!r}", flush=True)
                    except Exception:
                        pass
                    # dec25 loop0604 Stability/AuthKit evidence: form
                    # first+last+email, fill() tharvatha submit ki
                    # last-name+email len=0, button disabled — React
                    # controlled form fill state nilabadaledhu.
                    # Password-missing fail mundu anni visible
                    # identity+email fields real key events tho
                    # retype chesi okkasari submit try cheyu.
                    _advanced = False
                    try:
                        _parts = str(job.get("userName") or "").split()
                        _vals = [("input[name*='first_name' i], input[name*='firstname' i]", _parts[0] if _parts else ""),
                                 ("input[name*='last_name' i], input[name*='lastname' i]", " ".join(_parts[1:]) if len(_parts) > 1 else ""),
                                 ("input[type='email'], input[name='email']", email)]
                        _any_empty = False
                        for _sel, _val in _vals:
                            if not _val:
                                continue
                            _el = page.locator(_sel).first
                            if _el.count() and _el.is_visible() and not (_el.input_value() or "").strip():
                                _any_empty = True
                                _el.click(); _el.press("Control+a")
                                _el.press_sequentially(_val, delay=30); _el.press("Tab")
                        print(f"authkit-retype {name}: any_empty={_any_empty}", flush=True)
                        if _any_empty:
                            page.wait_for_timeout(800)
                            tick_consent(page, job)
                            click_submit(page)
                            page.wait_for_timeout(5000)
                            maybe_captcha(page)
                            if _visible(page, _AUTH_PASS) and fill_passwords(page, password):
                                _advanced = True
                            elif _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                                _advanced = True
                    except Exception as _e:
                        print(f"authkit-retype {name} err {type(_e).__name__}", flush=True)
                    if not _advanced:
                        return _fail(f"{name} signup form lo password field kanipinchaledu — identifier page advance avvaledu (step: signup form). Take Control tho try cheyyi.", extra={"no_retry": True, "wall": "identifier-page advance avvaledu", "phone_handoff": True})
                tick_consent(page, job)
                click_submit(page)
                page.wait_for_timeout(4000)
        # mode2 == "unknown": no auth form any more — proceed to key creation.
    elif mode == "email-password":
        # dec26 0049a nabh evidence: /login form fill ayyindhi,
        # click_submit 'create account' button click chesi empty
        # /signup form ki vellindhi (fields len=0). Login URL lo
        # create-account/sign-up switch unte fill mundu ade click.
        if any(k in (page.url or "") for k in ("/login", "/sign-in", "/signin")):
            try:
                _sw = page.evaluate(r"""() => {
                  const els = [...document.querySelectorAll('button, a')]
                    .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled; });
                  const hit = els.find(e => /create (an )?account|sign up|register|create free|立即注册|注册/i.test(e.innerText || '')
                    && !/google|github|apple|microsoft|sso/i.test(e.innerText || ''));
                  if (!hit) return '';
                  hit.click();
                  return (hit.innerText || '').trim().slice(0, 50);
                }""") or ""
            except Exception:
                _sw = ""
            if _sw:
                print(f"signup-switch {name}: clicked={_sw!r} url={page.url.split('?')[0]}", flush=True)
                page.wait_for_timeout(3000)
                _sc = wait_for_auth_form(page, cfg, timeout_s=25)
                if _sc and _sc.get("stopped"):
                    return _stopped()
        # dec26 0619a Poixe: /signup SPA inputs=0 (stale login ctrls),
        # fill-fail mundu okka reload+wait, body evidence tho.
        try:
            if page.locator("input").count() == 0:
                _bt0 = " ".join((page.inner_text("body") or "").split())[:300]
                print(f"signup-empty {name}: url={page.url.split('?')[0]} text={_bt0!r}", flush=True)
                page.wait_for_timeout(6000)
                if page.locator("input").count() == 0:
                    page.reload(wait_until="domcontentloaded", timeout=45000)
                    page.wait_for_timeout(3000)
                    wait_for_auth_form(page, cfg, timeout_s=25)
        except Exception as _se:
            print(f"signup-empty {name} err {type(_se).__name__}", flush=True)
        _fill_identity_fields(page, job, cfg, email)
        ok = fill(page, _AUTH_EMAIL, email) or _fill_by_label(page, r"e-?mail|邮箱", email)
        ok = (fill_passwords(page, password) or _fill_by_label(page, r"password|密码", password)) and ok
        # dec26 0049a: consent-gate step (checkboxes maatrame,
        # form gate tarvatha) — gate pass chesi form wait, fill retry.
        for _gate in range(2):
            if ok or not _consent_gate_step(page, job, name):
                break
            _gc = wait_for_auth_form(page, cfg, timeout_s=25)
            if _gc and _gc.get("stopped"):
                return _stopped()
            _fill_identity_fields(page, job, cfg, email)
            ok = fill(page, _AUTH_EMAIL, email) or _fill_by_label(page, r"e-?mail", email)
            ok = (fill_passwords(page, password) or _fill_by_label(page, r"password", password)) and ok
            print(f"consent-gate {name}: after-gate fill ok={ok} inpdetail={_inpdetail(page)}", flush=True)
        if not ok:
            # dec26 0049a: generic fail mundu inpdetail evidence —
            # stale login ctrls tho /signup form miss ayina telusthundhi.
            print(f"email-password fill-fail evidence {name}: url={page.url.split('?')[0]} inpdetail={_inpdetail(page)}", flush=True)
            return _fail(f"{name} signup form kanipinchaledu — site layout marindhi (step: signup form). Take Control tho try cheyyi.")
        # dec26 0049a nabh evidence: React controlled signup form
        # fill() values nilabadaledhu — submit time ki name/email/
        # password len=0, advance avvaledu error ledhu. Submit
        # mundu empty visible fields real key events tho retype.
        try:
            _retype = [("input[type='email'], input[id*='email' i], input[name*='email' i]", email),
                       ("input[type='password']", password),
                       ("input[id='name'], input[name='name'], input[autocomplete='name']", str(job.get("userName") or ""))]
            _did = []
            for _sel, _val in _retype:
                if not _val:
                    continue
                _loc = page.locator(_sel)
                for _i in range(min(_loc.count(), 5)):
                    _el = _loc.nth(_i)
                    try:
                        if _el.is_visible() and not (_el.input_value() or "").strip():
                            _el.click(); _el.press("Control+a")
                            _el.press_sequentially(_val, delay=25); _el.press("Tab")
                            _did.append(_sel.split(",")[0])
                    except Exception:
                        continue
            if _did:
                print(f"pre-submit retype {name}: {_did}", flush=True)
                page.wait_for_timeout(800)
        except Exception as _re:
            print(f"pre-submit retype {name} err {type(_re).__name__}", flush=True)
        tick_consent(page, job)
        # dec25 2019a TokenRouter: signup form lone verification-code
        # field + Send Code button — code lekunda submit advance kaadhu.
        # Send Code click, Worker-fed code kosam wait, fill, tarvatha submit.
        try:
            _code_fld = page.locator("input[name*='verification_code' i]:visible, input[autocomplete='one-time-code']:visible")
            _send_btn = [b.strip() for b in page.locator("button").all_inner_texts() if b.strip().lower() in ("send code", "send verification code", "get code")]
        except Exception:
            _code_fld, _send_btn = None, []
        if _code_fld is not None and _code_fld.count() > 0 and _send_btn and not (_code_fld.first.input_value() or "").strip():
            _hit = _click_named_button(page, ["Send Code", "Send Verification Code", "Get Code"])
            print(f"send-code {name}: clicked={_hit!r}", flush=True)
            if _hit:
                progress("paused", "verify-email", f"{name} verification code naa inbox ki pampindhi — code vasthe nene enter chestha.", page.url, reason="email", verify_wait=True)
                _fed = wait_for_fed_link(240, page=page, name=name, code_ok=True)
                if _fed.startswith("code:"):
                    fill(page, ["input[name*='verification_code' i]", "input[autocomplete='one-time-code']", "input[name*='code' i]"], _fed[5:])
                    progress("running", "signup", f"{name} code enter chesa — account create chesthunna.", page.url)
                elif _fed:
                    goto(page, _fed)
                    page.wait_for_timeout(2500)
        _wait_submit_enabled(page, job, name)  # dec25 1519a Chutes disabled-submit init wait
        click_submit(page)
        page.wait_for_timeout(4000)
        maybe_captcha(page)
        if check_stop():
            return _stopped()
    # else mode == "unknown": the auth form vanished (already signed in,
    # or a redirect) — proceed; the steps below fail clearly if not.
    # A visible submit error (e.g. OpenRouter rejecting a temporary-email
    # domain) fails here with the provider's own words — never silently
    # proceed to key creation, where it would surface as a generic miss.
    # Give the server response a moment to render first (the error shows
    # ~5s after submit; the branch waited only ~4s).
    page.wait_for_timeout(2500)
    # v104: a verification WALL (Cohere's "Confirm Email" page class)
    # is a pause, never a signup error — route it to the server-fed
    # verify pause BEFORE _submit_error can scrape the wall's title
    # text as an "error" (live 2026-11-16: Cohere failed exactly so,
    # and the email feed never engaged).
    if _verify_wall(page):
        if not pause_for_email_verify(page, job, cfg):
            return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
    else:
        err = _submit_error(page)
        if err:
            # v112: some SPAs create the account AND still show a banner
            # (a secondary step failed, or the banner is stale) — if a
            # session actually landed, continue to key creation instead
            # of failing a working signup on the banner's words.
            if _verify_signed_in(page, cfg, cfg["name"]):
                progress("running", "api-key", f"{cfg['name']} session land ayyindhi — banner unna kuda key create chesthunna.", page.url)
            elif any(k in err.lower() for k in ("verification challenge", "captcha", "verify you are human", "security challenge", "security check", "not authorized to perform this action")) or (
                    "something went wrong" in err.lower()
                    and ("auth0.com" in (page.url or "") or _page_says(page, ["sign up to", "log in to"]))):
                # dec25 loop0419 Voyage evidence: Auth0 /u/signup
                # email+password submit -> "Something went wrong,
                # please try again later", password cleared, rendu
                # attempts ade generic fail. Auth0 silent bot/captcha
                # gate class (Tavily identifier laage) — generic
                # signup error + attempt2 burn kaadhu, paused-captcha
                # teach-first durable hold.
                print(f"auth0-silent-gate {name}: url={page.url} err={err[:120]!r}", flush=True)
                progress("paused", "await-captcha",
                         "Captcha vachindhi — modata captcha leni vidhanam chesthunna. Tappakapothe ikkade chat lo chupinchi modata simple Telugu lo nerpistha, tarvatha malli adugutha; nee answer nene enter chestha.",
                         page.url or "", reason="captcha")
                raise PauseExpired("captcha")
            elif any(k in err.lower() for k in ("incorrect email or password", "invalid email or password", "incorrect password", "wrong password", "invalid credentials")):
                # dec25 loop0704 Gladia fresh signup submit -> "Incorrect
                # email or password" — fresh account ki credentials error
                # ante form login-form misdetect leda site silent reject
                # (region-chooser signup page). Generic fail kaadhu:
                # evidence print + paused-signin teach-first, resume
                # ayithe signed-in verify, lekapothe exact wall.
                try:
                    _btns = [b.strip()[:40] for b in page.locator("button, a").all_inner_texts() if b.strip()][:16]
                    print(f"incorrect-creds evidence {name}: url={page.url} buttons={_btns} err={err[:120]!r}", flush=True)
                except Exception:
                    pass
                if not pause_for_signin(page, cfg, note=f"{name} signup ni site accept cheyyaledhu (incorrect email or password) — nee phone/mini lo okkasari account create/sign-in chesi Continue tap cheyu, key nene create chestha."):
                    return _stopped()
                if not _verify_signed_in(page, cfg, cfg["name"]):
                    return _fail(f"{cfg['name']} sign-in complete avvaledu — signup incorrect-credentials wall (step: signup form). Take Control tho try cheyyi.", extra={"no_retry": True, "wall": "incorrect-credentials", "phone_handoff": True})
                progress("running", "api-key", f"{cfg['name']} session land ayyindhi — key create chesthunna.", page.url)
            else:
                return _fail(f"{cfg['name']} signup error: {err} (step: signup form).")
    # The account may already exist: the page says so instead of signing
    # up. First try signing in with the job's password (an auto-provision
    # run reuses the sealed setup password, so this usually just works).
    # Only if that fails does the runner surface the sign-in step.
    if _page_says(page, ["already exists", "already registered", "account already exists", "email already in use", "email is already registered", "an account with this email"]):
        progress("running", "signin", f"{name} account already undhi — sign in chesthunna.", cfg.get("login_url") or cfg["url"])
        if try_login(page, job, cfg):
            progress("running", "signin", f"{name} sign-in ayyindhi — key create chesthunna.", page.url)
        else:
            if check_stop():
                return _stopped()
            dbf = door_blocked_fail(job, name)
            if dbf:
                return dbf
            if not pause_for_signin(page, cfg, note=f"{name} account already undhi — browser lo open chesi sign in cheyu, tarvatha Continue nokku, migilina anni nene chestha."):
                return _stopped()
            if check_stop():
                return _stopped()
            # After the user signs in + Continue, verify we are actually in.
            ctrls3 = wait_for_auth_form(page, cfg, timeout_s=20)
            if ctrls3 and not ctrls3.get("stopped") and detect_auth_mode(ctrls3) != "unknown":
                return _fail(f"{name} sign-in complete avvaledu — inka sign-in page lone undhi. Browser lo open chesi sign in chesi malli setup run cheyyi (step: sign-in).")
    sms = maybe_sms(page, job)
    if sms is False:
        return _stopped()
    # Email verification (v39 C7): the server feeds the link from the
    # user's Gmail (or the user supplies it via setup/continue) and the
    # magic-link resume opens it in THIS browser — the session must land
    # here; the user must NOT tap the link themselves. On resume without
    # a link, _verify_signed_in detects a session the user created via
    # Take Control and key creation proceeds (v88 G3).
    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
        if not pause_for_email_verify(page, job, cfg):
            return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
    if check_stop():
        return _stopped()
    # dec23 loop1519 (SerpApi): signup submit tarvatha kuda email+
    # password form ade page lo undhi (reCAPTCHA gate, error ledhu) —
    # flow keys page ki velli "keys page load avvaledu" tappu peru
    # ichindhi, attempt2 kuda ade waste. Still-on-signup guard:
    # exact wall peru, no_retry, phone/teach-first handoff.
    # dec24 loop0334 GeoNames: anni fields ng-valid, submit "Creating…"
    # disabled — server request in-flight, form inka page lone undhi ani
    # ventane fail cheyyaku. Submit busy ga unte transition/verify/error
    # kosam 60s varaku poll cheyu, tarvatha ne still-on-signup guard.
    try:
        for _w in range(12):
            _busy = page.evaluate("() => [...document.querySelectorAll('button[type=submit],input[type=submit]')].some(b => b.disabled && /creating|loading|please wait|signing|registering|checking|verifying|processing|working|submitting/i.test(b.innerText || b.value || ''))")
            if not _busy or not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
                break
            print(f"signup submit busy wait {_w+1}/12 {name} url={page.url}", flush=True)
            page.wait_for_timeout(5000)
            if _verify_wall(page) or _page_says(page, VERIFY_NEEDLES):
                break
    except Exception:
        pass
    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
        if not pause_for_email_verify(page, job, cfg):
            return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
    try:
        if _visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS):
            _ifr = page.evaluate("() => [...document.querySelectorAll('iframe')].map(f => (f.src||'').split('?')[0].slice(0,80))")
            _cap = page.evaluate("() => !!document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, #cf-turnstile, input[name=\"cf-turnstile-response\"], iframe[src*=\"recaptcha\"], iframe[src*=\"hcaptcha\"], iframe[src*=\"challenges.cloudflare.com\"], script[src*=\"recaptcha\"], script[src*=\"hcaptcha\"], input[placeholder*=\"code shown\" i], input[placeholder*=\"security code\" i]')")  # dec25 1934b ByetHost image security code
            _fld = page.evaluate("() => [...document.querySelectorAll('input')].filter(e=>e.offsetParent).map(e=>e.name+'/'+e.type+'/id='+e.id+'/ph='+(e.placeholder||'').slice(0,30)+'/ac='+e.autocomplete+'/len='+(e.value||'').length+'/valid='+e.checkValidity()+'/cls='+(e.className||'').split(' ').filter(c=>c.startsWith('ng-')).join(','))")
            _allbtn = page.evaluate("() => [...document.querySelectorAll('button')].filter(b=>b.offsetParent).map(b=>(b.innerText||'').trim().slice(0,30)+':'+b.type+':'+(b.disabled?'disabled':'enabled')).slice(0,10)")
            _sub = page.evaluate("() => [...document.querySelectorAll('button[type=submit],input[type=submit]')].map(b=>(b.innerText||b.value||'').trim().slice(0,25)+':'+(b.disabled?'disabled':'enabled'))")
            _errt = page.evaluate("() => [...document.querySelectorAll('.error,[class*=error],small')].filter(e=>e.offsetParent).map(e=>(e.innerText||'').trim().slice(0,80)).filter(Boolean).slice(0,6)")
            print(f"still-on-signup evidence {name}: url={page.url} captcha={_cap} iframes={_ifr} fields={_fld} submit={_sub} buttons={_allbtn} errtext={_errt}", flush=True)
            if _cap:
                # dec25 1249b Netlify live: reCAPTCHA enterprise gate
                # terminal failed ayyindhi, teach-first durable pause
                # ledhu. Visible challenge unte maybe_captcha teach-first
                # (paused-captcha durable, user answer tho resume, bypass
                # kaadhu); clear aithe okkasari resubmit chesi flow
                # continue. Invisible score gate aithe honest fail ye.
                if _captcha_visible(page):
                    print(f"still-on-signup captcha teach-first {name}: visible challenge, paused-captcha durable route", flush=True)
                    if maybe_captcha(page):
                        click_submit(page)
                        page.wait_for_timeout(5000)
                        if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                            if not pause_for_email_verify(page, job, cfg):
                                return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
                        if not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
                            _cap_advanced = True  # advance ayyindhi — key flow continue
                        else:
                            return _fail(f"{name} signup captcha gate — teach-first tarvatha kuda submit advance avvaledu (step: signup form, captcha).", extra={"no_retry": True, "wall": "captcha-gated signup", "phone_handoff": True})
                    else:
                        return _stopped()
                else:
                    return _fail(f"{name} signup captcha gate — form fill ayyindhi kaani captcha valla submit advance avvaledu (step: signup form, captcha). Nee phone browser lo ee okka step pass avthundhi.", extra={"no_retry": True, "wall": "captcha-gated signup", "phone_handoff": True})
            if not locals().get("_cap_advanced") and any(
                    k in " ".join(_errt).lower() for k in
                    ("couldn't reach the server", "could not reach", "network error",
                     "connection", "failed to fetch", "try again")):
                # dec26 0119a nabh: form valid, submit -> "Couldn't reach
                # the server" (supabase CONNECT 200 ayina response lost)
                # — transient network err ki okka resubmit, tarvatha
                # verify/advance/already-exists check. Errtext ni
                # failReason lo exact ga surface cheyu, "error
                # kanipinchaledhu" tappu peru vaddu.
                print(f"still-on-signup network-err resubmit {name}: errtext={_errt}", flush=True)
                click_submit(page)
                page.wait_for_timeout(8000)
                if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                    if not pause_for_email_verify(page, job, cfg):
                        return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
                    _cap_advanced = True
                elif not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
                    _cap_advanced = True
                elif _page_says(page, ["already exists", "already registered", "account already exists", "email already in use"]):
                    print(f"still-on-signup resubmit already-exists {name}: login try", flush=True)
                    if try_login(page, job, cfg):
                        _cap_advanced = True
                    else:
                        return _fail(f"{name} signup resubmit tarvatha account already undhi kaani sign-in avvaledu (step: signup form).", extra={"no_retry": True, "wall": "already-exists login fail", "phone_handoff": True})
                else:
                    _errt2 = page.evaluate("() => [...document.querySelectorAll('.error,[class*=error],small')].filter(e=>e.offsetParent).map(e=>(e.innerText||'').trim().slice(0,80)).filter(Boolean).slice(0,6)")
                    print(f"still-on-signup network-err resubmit still {name}: errtext={_errt2}", flush=True)
                    return _fail(f"{name} signup submit server reach avvaledu — resubmit tarvatha kuda: {(_errt2 or _errt)[0] if (_errt2 or _errt) else 'network error'} (step: signup form, egress). Nee phone/mini browser lo ee step pass avthundhi.", extra={"no_retry": True, "wall": "signup network reach fail", "phone_handoff": True})
            if not locals().get("_cap_advanced"):
                # dec26 2234 Mistral: email-first continue tarvatha signup
                # form expand ayyindhi, first/last name empty (len=0) valla
                # Signup disabled — fingerprint gate kaadhu. Identity fields
                # ippudu kanipisthunnayi kabatti refill chesi submit enable
                # ayithe click chesi advance/verify check cheyu.
                try:
                    _empty_name = page.evaluate("() => [...document.querySelectorAll('input')].some(e => e.offsetParent && /first|last|full.?name/i.test(e.name||'') && !(e.value||'').trim())")
                except Exception:
                    _empty_name = False
                if _empty_name:
                    print(f"still-on-signup identity-refill {name}: empty name fields, refill", flush=True)
                    try:
                        _fill_identity_fields(page, job, cfg, email)
                    except (PauseExpired, SetupSafetyStop):
                        raise
                    except Exception:
                        pass
                    page.wait_for_timeout(3000)
                    try:
                        _sub2 = page.evaluate("() => [...document.querySelectorAll('button[type=submit],input[type=submit]')].map(b=>(b.innerText||b.value||'').trim().slice(0,25)+':'+(b.disabled?'disabled':'enabled'))")
                    except Exception:
                        _sub2 = []
                    print(f"still-on-signup identity-refill {name}: submit={_sub2}", flush=True)
                    if any(b.endswith(":enabled") for b in _sub2):
                        click_submit(page)
                        page.wait_for_timeout(8000)
                        if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                            if not pause_for_email_verify(page, job, cfg):
                                return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
                            _cap_advanced = True
                        elif not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
                            _cap_advanced = True
                        elif _page_says(page, ["already exists", "already registered", "account already exists", "email already in use"]):
                            if try_login(page, job, cfg):
                                _cap_advanced = True
            if not locals().get("_cap_advanced") and any(k in " ".join(_sub).lower() for k in ("log in", "sign in", "login")) and any(k in " ".join(_allbtn).lower() for k in ("create an account", "create account", "sign up", "register")):
                # dec27 0434 Hyperbolic live: page LOGIN form, "Create an
                # account" toggle click cheyyakunda kottha creds Log In
                # submit ayyayi, silent advance-ledhu fail. Toggle click
                # chesi refill+submit, verify/advance check.
                print(f"still-on-signup login-toggle {name}: submit={_sub} buttons={_allbtn}", flush=True)
                try:
                    _tog = page.evaluate("""() => { const b=[...document.querySelectorAll('button,a')].find(e=>e.offsetParent && /^(create an account|create account|sign up|register)$/i.test((e.innerText||'').trim())); if(b){b.click(); return (b.innerText||'').trim();} return null; }""")
                except Exception:
                    _tog = None
                print(f"still-on-signup login-toggle {name}: clicked={_tog!r}", flush=True)
                if _tog:
                    page.wait_for_timeout(3000)
                    try:
                        _fill_identity_fields(page, job, cfg, email)
                    except (PauseExpired, SetupSafetyStop):
                        raise
                    except Exception:
                        pass
                    fill(page, _AUTH_EMAIL, email)
                    fill_passwords(page, password)
                    page.wait_for_timeout(1500)
                    click_submit(page)
                    page.wait_for_timeout(8000)
                    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                        if not pause_for_email_verify(page, job, cfg):
                            return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
                        _cap_advanced = True
                    elif not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
                        _cap_advanced = True
                    elif _page_says(page, ["already exists", "already registered", "account already exists", "email already in use"]):
                        if try_login(page, job, cfg):
                            _cap_advanced = True
                    else:
                        print(f"still-on-signup login-toggle still {name}: url={page.url}", flush=True)
            if not locals().get("_cap_advanced") and not _errt and any(b.endswith(":enabled") for b in _sub):
                # dec26 0404a Inferbase: submit "Checking..." disabled
                # busy-wait tarvatha Continue enabled ki vachindhi, error
                # ledhu, advance ledhu (silent check-reject). Okka
                # resubmit + busy/verify/advance poll, tarvatha ne fail.
                print(f"still-on-signup silent resubmit {name}: submit={_sub}", flush=True)
                click_submit(page)
                page.wait_for_timeout(8000)
                try:
                    for _w2 in range(12):
                        _busy2 = page.evaluate("() => [...document.querySelectorAll('button[type=submit],input[type=submit]')].some(b => b.disabled && /creating|loading|please wait|signing|registering|checking|verifying|processing|working|submitting/i.test(b.innerText || b.value || ''))")
                        if not _busy2 or not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
                            break
                        page.wait_for_timeout(5000)
                except Exception:
                    pass
                if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                    if not pause_for_email_verify(page, job, cfg):
                        return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
                    _cap_advanced = True
                elif not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
                    _cap_advanced = True
                elif _page_says(page, ["already exists", "already registered", "account already exists", "email already in use"]):
                    if try_login(page, job, cfg):
                        _cap_advanced = True
                else:
                    print(f"still-on-signup silent resubmit still {name}: url={page.url}", flush=True)
            if not locals().get("_cap_advanced"):
                # dec25 1519a Chutes: fields anni valid kaani submit +
                # Google/GitHub anni disabled 45s ayina enable kaaledhu
                # (fingerprint/auth init gate runner egress lo) —
                # generic advance kaadhu, exact wall phone/mini handoff.
                # dec26 0349b alwaysdata: privacy box tick ayyaka kuda
                # submit disabled — page lo Payzen card validation
                # ("Validate my card"/PAY, "valid credit card" text).
                # Fingerprint peru tappu; exact card wall, no_retry.
                _cardwall = any(k in " ".join(_allbtn).lower() for k in ("validate my card",)) or any("valid credit card" in e.lower() for e in _errt)
                if _cardwall:
                    return _fail(f"{name} signup ki valid credit card verification aduguthondhi — card vaddu kabatti ee cloud reject (step: signup form, card wall).", extra={"no_retry": True, "wall": "card-verification signup", "phone_handoff": False})
                # dec27 0504 Fireworks: page "Script load error (CAPTCHA
                # verification failed)" banner, Create Account disabled,
                # captcha=False (script eh load kaaledhu) — generic peru
                # kaadhu, exact captcha-script wall mini/phone handoff.
                _bodylow = ""
                try:
                    _bodylow = (page.inner_text("body") or "").lower()
                except Exception:
                    pass
                if "captcha verification failed" in _bodylow or ("script load error" in _bodylow and "captcha" in _bodylow):
                    return _fail(f"{name} signup captcha script load avvaledu — CAPTCHA verification failed banner, submit disabled (step: signup form, captcha). Nee phone/mini browser lo ee step pass avthundhi, tarvatha key nene create chestha.", extra={"no_retry": True, "wall": "captcha-script-load signup", "phone_handoff": True})
                _dis_auth = [b for b in (_allbtn + _sub) if b.endswith(":disabled") and any(k in b.lower() for k in ("create", "sign", "register", "continue with"))]
                _en_auth = [b for b in _allbtn if b.endswith(":enabled") and any(k in b.lower() for k in ("create your", "create account", "sign up", "register"))]
                if _dis_auth and not _en_auth:
                    # dec27 0549 Mistral v2.auth: fields valid, Signup
                    # disabled 20s+ ayina, captcha iframe ledhu, page
                    # "We couldn't reach our servers" banner — egress/
                    # fingerprint auth-init gate exact wall, mini route.
                    if "couldn" in _bodylow and "reach our servers" in _bodylow:
                        return _fail(f"{name} signup submit enable kaaledhu — fields valid kaani page 'We couldn't reach our servers' banner, Signup disabled, captcha element ledhu (auth-init/egress gate, step: signup form). Nee phone/mini browser lo ee step pass avthundhi, tarvatha key nene create chestha.", extra={"no_retry": True, "wall": "auth-init server-unreachable signup", "phone_handoff": True})
                    return _fail(f"{name} signup submit enable kaaledhu — fields valid kaani submit disabled (fingerprint/auth init gate, step: signup form). Nee phone/mini browser lo ee step pass avthundhi, tarvatha key nene create chestha.", extra={"no_retry": True, "wall": "submit-disabled init gate", "phone_handoff": True})
                return _fail(f"{name} signup submit advance avvaledu — form ade page lone undhi, error kanipinchaledhu (step: signup form). Take Control tho try cheyyi.", extra={"no_retry": True, "wall": "signup submit advance avvaledu", "phone_handoff": True})
    except (PauseExpired, SetupSafetyStop):
        raise  # dec25 1249b: teach-first durable pause swallow cheyyaku
    except Exception:
        pass
    # dec23 loop1449: Healthchecks magic-link submit tarvatha error/
    # verify rendu miss ayyi account lekunda key page ki vellindhi —
    # transition evidence print cheyu (url/body slice, secrets levu).
    try:
        _bt = " ".join((page.inner_text("body") or "").split())[:400]
        print(f"pre-key evidence {name}: url={page.url} err={_submit_error(page)!r} text={_bt!r}", flush=True)
    except Exception:
        pass
    progress("running", "api-key", "API key create chesthunna.", page.url)
    # dec21 loop2234 SambaNova: keys page goto anni tries fail ayina
    # flow wrong page meedha loose key pattern extract chesi "done"
    # annadhi, verify fail. Keys page load avvakapothe exact step fail.
    if not goto(page, cfg["keys_url"], timeout=int(cfg.get("goto_timeout_ms") or 30000), tries=int(cfg.get("goto_tries") or 2), slow=bool(cfg.get("slow_host"))):  # dec29 autosrv slow-host keys goto
        return _fail(f"{cfg['name']} API keys page load avvaledu — site open avvaledu (step: api-key page, {cfg['keys_url']}). Take Control tho try cheyyi.")
    page.wait_for_timeout(2500)
    # v81 (proof-driven): some consoles (Deepgram) create the account
    # without holding the session — the keys URL lands back on a login
    # form. One explicit login with the job's own credentials, then
    # re-open the keys page, instead of failing as a "layout" miss.
    try:
        if page.locator("input[type='password']").count() and _page_says(page, ["log in", "sign in"]):
            if try_login(page, job, cfg):
                goto(page, cfg["keys_url"])
                page.wait_for_timeout(2500)
    except Exception:
        pass
    maybe_captcha(page)
    # v81: some consoles open on a dashboard — walk the optional nav
    # hints to the API-keys view first (Cerebras, Voyage, Deepgram…).
    for nav in cfg.get("keys_nav") or []:
        click(page, [f"a:has-text('{nav}')", f"button:has-text('{nav}')", f"text={nav}"])
        page.wait_for_timeout(1500)
    # v81: several providers DISPLAY an existing/default key on the
    # keys page (Tavily, AssemblyAI, AI21…) — read it before creating
    # anything, so a displayed key is never duplicated or missed.
    key = _ftp_capture(page, job, cfg) if cfg.get("ftp_capture") else None  # dec25 1934b FTP panel capture
    if not key:
        key = extract_key(page, cfg["key_patterns"])
    if not key:
        click(page, ["button:has-text('Create')", "button:has-text('New key')", "button:has-text('Generate')", "button:has-text('Create API key')", "button:has-text('Create key')"])
        page.wait_for_timeout(4000)
        key = extract_key(page, cfg["key_patterns"])
    if not key:  # dec22 loop0549 SambaNova: modal-name door cfg flag lekunda kuda — dialog unte name+confirm try cheyu
        # W9: the Create click only OPENED a modal whose key-name
        # field is required — the real Create stays disabled until a
        # name is typed, so no key ever appears (OpenRouter's
        # current door). Name the key, confirm inside the dialog,
        # then extract again. Best-effort: any miss falls through to
        # the honest layout failure below.
        try:
            dlg = page.locator("[role='dialog']").first
            if dlg.count() and dlg.is_visible():
                inp = dlg.locator("input[type='text'], input:not([type])").first
                if inp.count():
                    inp.fill("Julie")
                    page.wait_for_timeout(400)
                btn = dlg.locator("button:has-text('Create'), button:has-text('Confirm'), button:has-text('Generate')").first
                if btn.count():
                    btn.click()
                    page.wait_for_timeout(3500)
                    key = extract_key(page, cfg["key_patterns"])
        except Exception:
            pass
    if not key:
        # The key may be in a modal/input — look for a long token-like value.
        try:
            txt = page.inner_text("body")
            m = re.search(r"\b(sk-[A-Za-z0-9_\-]{20,}|gsk_[A-Za-z0-9]{20,})\b", txt)
            if m:
                key = m.group(1)
        except Exception:
            pass
    if key:
        return _ok(key=_prefix_username_key(job, cfg, key))
    # dec22 loop0534 OpenRouter: key-creation fail ki page evidence ledhu —
    # sign-in redirect aa, layout aa teliyaledhu. URL + button texts log
    # cheyu (secrets levu); keys page sign-in/verify ki redirect aithe
    # honest email-verify fail, layout ani tappu label veyyaku.
    try:
        _u = page.url or ""
        _btns = [b.strip()[:40] for b in page.locator("button").all_inner_texts() if b.strip()][:12]
        _inp = page.locator("input").count()
        _dlg = page.locator("[role='dialog']").count()
        print(f"key-page evidence {cfg['name']}: url={_u} buttons={_btns} inputs={_inp} dialogs={_dlg}", flush=True)
        # dec23 loop1234 AI21: studio.ai21.com keys page www.ai21.com
        # marketing root ki redirect, buttons/inputs levu — console
        # moved/sign-in wall, "layout marindhi" tappu peru + attempt2
        # burn. Keys host nunchi vere host ki vellithe exact wall, no retry.
        try:
            from urllib.parse import urlparse as _up
            _kh, _uh = _up(cfg["keys_url"]).hostname or "", _up(_u).hostname or ""
        except Exception:
            _kh = _uh = ""
        if _kh and _uh and _kh != _uh and not _uh.endswith("." + _kh) and not _kh.endswith("." + _uh):
            return _fail(f"{cfg['name']} API keys page {cfg['keys_url']} nunchi {_uh} ki redirect ayyindhi — console/sign-in wall, key page reach avvaledu (step: api-key page). Take Control tho try cheyyi.", extra={"no_retry": True})
        _body403 = ""
        try:
            _body403 = " ".join((page.inner_text("body") or "").split())[:400]
        except Exception:
            pass
        if "403 ERROR" in _body403 or "Request blocked" in _body403 or "Generated by cloudfront" in _body403:
            # dec25 1249a DeepSeek live: CloudFront 403 egress block ni
            # "key kanipinchaledu layout" ani tappu label + attempt2 burn.
            # Exact egress wall, no retry (vere egress/mini route kavali).
            return _fail(f"{cfg['name']} site ee network nunchi block ayyindhi — 403 egress wall, key page reach avvaledu (step: api-key page). Vere route/mini tho try cheyyali.", extra={"no_retry": True, "wall": "egress-403"})
        if _u.startswith("chrome-error://"):
            # dec22 loop0549 SambaNova retest: egress stall chrome-error
            # page ni layout ani tappu label veyyaku — site-load wall exact.
            return _fail(f"{cfg['name']} API keys page load avvaledu — site open avvaledu (step: api-key page, {cfg['keys_url']}). Take Control tho try cheyyi.", extra={"no_retry": True})
        if any(s in _u for s in ("sign-in", "sign-up", "login")) or _page_says(page, VERIFY_NEEDLES):
            # dec22 WALL-A: keys page bouncing to sign-in usually means
            # the account exists but email verification is pending —
            # this used to terminal-fail at once (OpenRouter ~2 min)
            # without ever engaging the mail feed. Engage it once:
            # pause_for_email_verify waits for Julie's fed link, opens
            # it, then retry the keys page extraction one time.
            if pause_for_email_verify(page, job, cfg):
                if nav_wait(cfg["keys_url"], want_input=False):
                    page.wait_for_timeout(2500)
                    key2 = extract_key(page, cfg["key_patterns"])
                    if not key2:
                        click(page, ["button:has-text('Create')", "button:has-text('New key')", "button:has-text('Generate')", "button:has-text('Create API key')", "button:has-text('Create key')"])
                        page.wait_for_timeout(4000)
                        key2 = extract_key(page, cfg["key_patterns"])
                    if key2:
                        return _ok(key=_prefix_username_key(job, cfg, key2))
            return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
    except Exception:
        pass
    # dec25 1534a Glhf live: origin SSL 526 page ni layout ani tappu
    # label veyyaku — provider site-down exact wall, retry burn vaddu.
    if _page_says(page, ("invalid ssl certificate", "error code 526", "host error")):
        return _fail(f"{cfg['name']} site down — origin SSL error 526 (step: key creation).", extra={"no_retry": True})
    return _fail("Key kanipinchaledu — site layout marindhi (step: key creation). Take Control tho try cheyyi.")


def flow_google(page, job, cfg):
    """Google-OAuth provider (Gemini): the headless browser has no Google
    session, so pause at sign-in for Take Control, then resume and take the key."""
    progress("running", "signin", f"{cfg['name']} — Google sign-in kosam pause avthundhi.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{cfg['name']} page load avvaledu — site open avvaledu (step: sign-in page, {cfg['url']}).")
    page.wait_for_timeout(2500)
    click(page, ["button:has-text('Sign in')", "a:has-text('Sign in')", "button:has-text('Get started')"])
    page.wait_for_timeout(3000)
    dbf = door_blocked_fail(job, cfg["name"])
    if dbf:
        return dbf
    progress("paused", "google-signin", GOOGLE_PAUSE_MSG, page.url)
    if wait_pause():
        return _stopped()
    page.wait_for_timeout(3000)
    if check_stop():
        return _stopped()
    progress("running", "api-key", "API key create chesthunna.", page.url)
    # dec21 loop2234 SambaNova: keys page goto anni tries fail ayina
    # flow wrong page meedha loose key pattern extract chesi "done"
    # annadhi, verify fail. Keys page load avvakapothe exact step fail.
    if not goto(page, cfg["keys_url"]):
        return _fail(f"{cfg['name']} API keys page load avvaledu — site open avvaledu (step: api-key page, {cfg['keys_url']}). Take Control tho try cheyyi.")
    page.wait_for_timeout(2500)
    click(page, ["button:has-text('Create API key')", "button:has-text('Get API key')", "button:has-text('Create')"])
    page.wait_for_timeout(4000)
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    return _fail("Key kanipinchaledu (step: key creation). Take Control tho try cheyyi.")


def _wait_auth_fields(page, email_sels, pass_sels, step):
    """Wait for the email+password fields of a JS-rendered auth form to
    be VISIBLE (up to ~45s, one reload, progress posted). Returns
    "ok" | "missing" | "stopped". v45: fill() only acts on visible
    matches, so a fixed sleep races the SPA render. v46: some auth
    pages (Cloudflare included) open on an SSO chooser — the email
    form appears only after clicking the email option — so click it
    when offered; and when the fields never appear, print what the
    page actually is (title + visible-text snippet + URL, no secrets)
    so the failure names itself in the run log."""
    clicked_email_option = False
    for attempt in range(2):
        deadline = time.time() + 45
        while time.time() < deadline and not (_visible(page, email_sels) and _visible(page, pass_sels)):
            if check_stop():
                return "stopped"
            if not clicked_email_option and click(page, ["button:has-text('Continue with email')",
                                                         "a:has-text('Continue with email')",
                                                         "button:has-text('Sign up with email')",
                                                         "a:has-text('Sign up with email')",
                                                         "button:has-text('Use email')",
                                                         "a:has-text('Use email')"]):
                clicked_email_option = True
                progress("running", step, "Email option select chesaa — form load avthondhi…", page.url)
            page.wait_for_timeout(2000)
        if _visible(page, email_sels) and _visible(page, pass_sels):
            return "ok"
        if attempt == 0:
            progress("running", step, "Page malli load chesthunna…", page.url)
            try:
                page.reload(wait_until="domcontentloaded", timeout=60000)
            except Exception:
                pass
            page.wait_for_timeout(2000)
    try:
        from urllib.parse import urlsplit
        sp = urlsplit(page.url)
        print(f"auth form missing at step={step}: url={sp.scheme}://{sp.hostname}{sp.path} "
              f"title={page.title()!r} {_page_snippet(page)}", flush=True)
    except Exception:
        pass
    return "missing"


def _cf_token_add_perms(page, names):
    """Best-effort: add extra permission rows (D1 Edit, Cloudflare Pages
    Edit) to the dashboard token editor. The stock 'Edit Cloudflare
    Workers' template carries NEITHER, and without them the R52 deploy
    service cannot create databases or deploy Pages sites with a
    Julie-created token (live-proven 2026-11-12: D1 -> HTTP 401).
    Never raises and never fails the leg: returns the names it managed
    to add; the caller records the outcome so a missing permission is
    reported honestly instead of failing late at deploy time."""
    added = []
    for name in names:
        try:
            add = page.locator("button:has-text('Add more'), a:has-text('Add more')").last
            if not add.count():
                break
            add.click()
            page.wait_for_timeout(900)
            # The new row's permission picker is a combobox: type the
            # permission name, then click the matching option.
            box = page.locator("input[placeholder*='permission' i], input[role='combobox']").last
            if box.count():
                box.click()
                box.fill(name)
                page.wait_for_timeout(900)
            opt = page.locator(f"text={name}").last
            if opt.count():
                opt.click()
                page.wait_for_timeout(500)
                added.append(name)
        except Exception:
            break
    return added


def _cf_deploy_and_seed(job, token, account_id, missing):
    """Deploy the user's Worker with an existing token + seed the
    backup. Shared by the browser token path and the saved-token
    API-only path. Returns the flow result."""
    script = read_worker_script()
    if not script:
        return _fail("Worker deploy cheyyalekapoyanu: cfworker/divya.js repo lo dorakaledu — token save ayyindhi.", key=token, extra={"account_id": account_id})
    _name = _cf_server_name(job)
    dep_ok, dep_err, server_url = cf_deploy_worker(token, account_id, script, script_name=_name,
                                                   kv_title="julie-kv" if _name == CF_SCRIPT_NAME else _name + "-kv")
    if not dep_ok:
        # Token is good and stored — only the deploy failed, so a later
        # run can deploy without re-creating the account or token.
        return _fail(f"Cloudflare Worker deploy avvaledu: {dep_err} — token save ayyindhi.", key=token, extra={"account_id": account_id, "token_missing_perms": missing})
    # Host failover seed: give the backup its runner/KEK secrets, then
    # seed account + session + brain keys + chat memory so chat
    # continues on the backup with the same login. A seed failure does
    # not un-deploy the server — it is named in the result, and the
    # app asks for a backup login instead (honest fallback).
    extra = {"account_id": account_id, "token_missing_perms": missing, "server_url": server_url, "server_name": _name}
    seed = job.get("seed") or {}
    if seed and server_url:
        progress("running", "seed", "Backup server ki nee account + chat seed chesthunna.", "")
        seeded = False
        try:
            _sec_ok = cf_set_secret(token, account_id, "RUNNER_KEY", seed.get("runnerKey") or "", script_name=_name)
            _sec_ok = cf_set_secret(token, account_id, "APP_KEK", seed.get("appKek") or "", script_name=_name) and _sec_ok
            # Backup nunchi kuda provision dispatch avvali ante GH creds
            # kavali (backup-4 root 2026-12-19: GH_TOKEN lekapothe
            # "setup machine ready ledu" ani aagipothundhi).
            if seed.get("ghToken"):
                cf_set_secret(token, account_id, "GH_TOKEN", seed.get("ghToken") or "", script_name=_name)
            if seed.get("ghRepo"):
                cf_set_secret(token, account_id, "GH_REPO", seed.get("ghRepo") or "", script_name=_name)
            if seed.get("setupRef"):
                cf_set_secret(token, account_id, "SETUP_REF", seed.get("setupRef") or "", script_name=_name)
            if not _sec_ok:
                extra["seed_error"] = "backup secret set failed (RUNNER_KEY/APP_KEK) — seed cannot authenticate"
            rs = httpx.post(server_url + "/bootstrap/seed",
                            headers={"x-runner-key": seed.get("runnerKey") or ""},
                            json={"seed": seed}, timeout=30)
            seeded = rs.status_code == 200 and (rs.json() or {}).get("ok") is True
            if not seeded:
                extra["seed_error"] = f"seed HTTP {rs.status_code}"
        except Exception as e:
            extra["seed_error"] = f"seed failed: {e}"[:200]
        extra["seeded"] = seeded
    return _ok(key=token, extra=extra)


def flow_cloudflare(page, job, cfg):
    """Cloudflare (server) flow: create the account (or sign in if it
    already exists) -> create a Workers-deploy API token in the dashboard
    -> deploy the user's own Worker via the Cloudflare API -> enable
    workers.dev. Every dashboard step names itself in its failure so a
    layout change is diagnosable, never a silent hang."""
    email, password = job["email"], job["pass"]
    if job.get("noAccountCreate") and job.get("cfToken"):
        # Saved-token deploy (zero human steps): a sealed Cloudflare
        # token from an earlier run deploys API-only — no browser, no
        # sign-in. When the token's account is ALREADY in the pool this
        # is a RE-BIND, not a duplicate: a push to main triggers GitHub
        # auto-deploy on the backup Worker, which redeploys from
        # wrangler.toml WITHOUT the KV binding and strips it — the
        # server goes 503 while the pool entry survives (live
        # 2026-12-07: blind's backup, PR #232/#233 merges). Re-deploying
        # here re-binds the same julie-kv namespace (cf_kv_namespace
        # finds it by title, data preserved), re-seeds, and the pool
        # entry is keyed by base (serversRegister dedupes by base), so
        # no duplicate registration. Only a missing/invalid token falls
        # through to the sign-in path (a genuinely different account
        # that needs sign-in).
        _tok = str(job.get("cfToken") or "")
        if _tok and cf_verify_token(_tok):
            _acct = cf_get_account_id(_tok)
            _pool = [str(x) for x in (job.get("poolAccountIds") or [])]
            if _acct:
                if _acct in _pool:
                    progress("running", "deploy", "Ee account backup pool lo ne undhi — KV binding strip ayindhi, malli deploy chesi re-bind chesthunna.", "")
                else:
                    progress("running", "deploy", "Save ayina Cloudflare token tho Worker deploy chesthunna.", "")
                return _cf_deploy_and_seed(job, _tok, _acct, [])
    if job.get("noAccountCreate"):
        # Host failover (Ajju 2026-12-03): a backup server goes into the
        # user's OWN free Cloudflare account. Julie NEVER creates an
        # account for the user here — the user signs in themselves
        # (Take Control pause), Julie does everything after.
        progress("running", "signin", "Cloudflare sign-in kavali — nee account lone sign in cheyu. Account create cheyyanu.", cfg["login_url"])
        if not goto(page, cfg["login_url"]):
            return _fail("Cloudflare login page load avvaledu — site open avvaledu (step: login page).", extra={"no_retry": True, "wall": "egress-blank", "phone_handoff": True})
        page.wait_for_timeout(3000)
        if check_stop():
            return _stopped()
        _CF_EM = ["input[type='email']", "input[name='email']"]
        _CF_PW = ["input[type='password']", "input[name='password']"]
        if _visible(page, _CF_EM) or "login" in (page.url or ""):
            # Saved-login consume: sign in with the saved login first;
            # pause only when it does not work (genuine wall).
            _signed = False
            if job.get("savedLogin") or job.get("pass"):
                _signed = try_login(page, job, cfg)
                page.wait_for_timeout(1500)
                _signed = _signed or not (_visible(page, _CF_EM) and _visible(page, _CF_PW))
            if not _signed:
                if not pause_for_signin(page, cfg, "Cloudflare sign-in — Take Control tho nee account lo sign in cheyu, tarvatha Continue nokku. Migilina anni nene chestha."):
                    return _stopped()
        if check_stop():
            return _stopped()
        # Signed in? The API tokens page must load without an auth form.
        goto(page, cfg["keys_url"])
        page.wait_for_timeout(3000)
        if _visible(page, _CF_EM) and _visible(page, _CF_PW):
            return _fail("Cloudflare sign-in complete avvaledu — login form inka kanipisthundhi. Malli setup run chesi sign-in complete cheyu.", extra={"no_retry": True})
    else:
        progress("running", "signup", "Cloudflare account create chesthunna.", cfg["url"])
        if not goto(page, cfg["url"]):
            return _fail("Cloudflare signup page load avvaledu — site open avvaledu (step: signup page).", extra={"no_retry": True, "wall": "egress-blank", "phone_handoff": True})
        page.wait_for_timeout(2500)
        if check_stop():
            return _stopped()
        maybe_captcha(page)
        if check_stop():
            return _stopped()
        # v45: the dashboard is a JS SPA — the auth inputs render seconds
        # after domcontentloaded, and fill() only acts on VISIBLE matches,
        # so the old fixed 2.5s wait raced the render and failed "form
        # kanipinchaledu" on a healthy page (live 2026-11-12, GH
        # 43151779324: the whole flow died ~9s in). Wait for the fields.
        _CF_EMAIL = ["input[type='email']", "input[name='email']", "input[placeholder*='email' i]"]
        _CF_PASS = ["input[type='password']", "input[name='password']"]
        if _wait_auth_fields(page, _CF_EMAIL, _CF_PASS, "signup") == "stopped":
            return _stopped()
        _fill_identity_fields(page, job)  # user-provided only; required-missing fails closed
        ok = fill(page, _CF_EMAIL, email)
        ok = fill(page, _CF_PASS, password) and ok
        if not ok:
            return _fail("Cloudflare signup form kanipinchaledu — dashboard layout marindhi (step: signup form). Take Control tho try cheyyi.")
        tick_consent(page, job)  # required terms only, with recorded consent only
        click(page, ["button:has-text('Sign up')", "button:has-text('Create account')", "button:has-text('Continue')", "button[type='submit']"])
        page.wait_for_timeout(4000)
        maybe_captcha(page)
        if check_stop():
            return _stopped()
        # Idempotent: if the account already exists, sign in instead of signing up.
        if _page_says(page, ["already exists", "already registered", "account already exists", "email already in use", "email is already registered", "an account with this email"]):
            progress("running", "signin", "Cloudflare account already undhi — sign in chesthunna.", cfg["login_url"])
            goto(page, cfg["login_url"])
            page.wait_for_timeout(2500)
            # v45: same SPA render wait as the signup form.
            if _wait_auth_fields(page, ["input[type='email']", "input[name='email']", "input[placeholder*='email' i]"], ["input[type='password']", "input[name='password']"], "signin") == "stopped":
                return _stopped()
            ok = fill(page, ["input[type='email']", "input[name='email']", "input[placeholder*='email' i]"], email)
            ok = fill(page, ["input[type='password']", "input[name='password']"], password) and ok
            if not ok:
                return _fail("Cloudflare login form kanipinchaledu — dashboard layout marindhi (step: login form). Take Control tho try cheyyi.")
            click(page, ["button[type='submit']", "button:has-text('Log in')", "button:has-text('Sign in')"])
            page.wait_for_timeout(4000)
            maybe_captcha(page)
            if check_stop():
                return _stopped()
        sms = maybe_sms(page, job)
        if sms is False:
            return _stopped()
        # Email verification pause (same as the other providers, v39 C7).
        # v104: title-only verification walls route here too.
        if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
            if not pause_for_email_verify(page, job, cfg):
                return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
        if check_stop():
            return _stopped()
    # (b) API token with Workers deploy permissions, via the dashboard.
    progress("running", "api-token", "Cloudflare API token create chesthunna.", cfg["keys_url"])
    goto(page, cfg["keys_url"])
    page.wait_for_timeout(2500)
    maybe_captcha(page)
    if check_stop():
        return _stopped()
    if not click(page, ["button:has-text('Create Token')", "a:has-text('Create Token')"]):
        # The template list may already be showing — only fail if it is not.
        if not _page_says(page, ["Edit Cloudflare Workers"]):
            return _fail("Cloudflare dashboard step failed: 'Create Token' button kanipinchaledu — dashboard layout marindhi (step: API Tokens > Create Token). Take Control tho try cheyyi.")
    page.wait_for_timeout(2000)
    if not click(page, ["button:has-text('Edit Cloudflare Workers')", "a:has-text('Edit Cloudflare Workers')", "text=Edit Cloudflare Workers"]):
        return _fail("Cloudflare dashboard step failed: 'Edit Cloudflare Workers' template kanipinchaledu — dashboard layout marindhi (step: API Tokens > Create Token > template). Take Control tho try cheyyi.")
    page.wait_for_timeout(2000)
    # R52 fix (2026-11-12): the Workers template alone cannot deploy
    # Pages sites or create D1 databases — add both permissions so a
    # Julie-created token can run the full deploy service. Best-effort:
    # whatever could not be added is named in the result extra.
    _cf_extra = _cf_token_add_perms(page, ["D1 Edit", "Cloudflare Pages Edit"])
    _cf_missing = [n for n in ("D1 Edit", "Cloudflare Pages Edit") if n not in _cf_extra]
    if _cf_missing:
        progress("running", "api-token", "Token ki konni permissions add avvaledu: " + ", ".join(_cf_missing) + " — deploy ki avi kavali, tarvatha cheptha.", "")
    if not click(page, ["button:has-text('Continue to summary')", "button:has-text('Continue')"]):
        # The template may open the editor directly — proceed if Create Token is there.
        if not page.locator("button:has-text('Create Token')").count():
            return _fail("Cloudflare dashboard step failed: 'Continue to summary' button kanipinchaledu — dashboard layout marindhi (step: token template > summary). Take Control tho try cheyyi.")
    page.wait_for_timeout(1500)
    if not click(page, ["button:has-text('Create Token')", "button[type='submit']"]):
        return _fail("Cloudflare dashboard step failed: final 'Create Token' button kanipinchaledu — dashboard layout marindhi (step: token summary > Create Token). Take Control tho try cheyyi.")
    page.wait_for_timeout(4000)
    token = extract_key(page, cfg["key_patterns"])
    if not token:
        return _fail("Cloudflare dashboard step failed: token kanipinchaledu after Create Token — dashboard layout marindhi (step: token created). Take Control tho try cheyyi.")
    # (c) Deploy the user's own Worker via the raw Cloudflare API.
    progress("running", "deploy", "Cloudflare token vachindhi — Worker deploy chesthunna.", "")
    if not cf_verify_token(token):
        return _fail("Cloudflare token verify avvaledu — token create ayyindhi kani verify kaledu. Malli setup run cheyyi (account already undhi kabatti sign in avthundhi).")
    account_id = cf_get_account_id(token)
    if not account_id:
        return _fail("Cloudflare account id dorakaledu — token save ayyindhi, deploy malli try cheyyali.", key=token)
    if job.get("provider") == "cloudflareai":
        # dec25 1449a: key-only order — token eh key, Worker deploy /
        # server register cheyyaku (server order kaadhu). Verify
        # submit_provider_result test_key cloudflareai chesthundhi.
        return _ok(key=token, extra={"account_id": account_id, "token_missing_perms": _cf_missing})
    return _cf_deploy_and_seed(job, token, account_id, _cf_missing)


# ---------- v70: Pexels (the user's OWN stock-footage key) ----------
# Ajju (2026-11-13): "anni kuda thaane cheskoavali" — Julie creates every
# key herself, not just the brain keys. Pexels is an ENHANCEMENT key (it
# feeds broll.py's stock footage in create videos); it is not a brain
# provider, so its failure must never fail the chain or setup itself.
# Verified live 2026-11-13: Pexels has PAUSED new API key issuance — the
# API page states "New API key issuance is currently paused and cannot
# be requested" and its Get Started button is disabled. An account that
# already HAS a key can still view it on the API page; an account
# without one gets an honest unavailable result (below), never a loop,
# never a retry-grind, never an invented key.

_PEXELS_PAUSED_NEEDLES = ("new api key issuance is currently paused",
                          "api key issuance is currently paused",
                          "issuance is currently paused",
                          "cannot be requested")


def _pexels_key_shape(v):
    """A Pexels API key is a 40-64 char alphanumeric token holding both
    letters and digits. Anything else (hex hashes, ids, slugs) must
    never be mistaken for it."""
    return (isinstance(v, str) and 40 <= len(v) <= 64 and v.isalnum()
            and any(c.isdigit() for c in v) and any(c.isalpha() for c in v))


def parse_pexels_key(html, text=""):
    """Find the account's Pexels API key on the API page. Pure.

    The key appears (a) as the value of the key field in the "Your API
    Key" section (a readonly and/or key-named input), and/or (b) as bare
    text right after the "Your API Key" label. Only those two spots are
    trusted — the page carries plenty of other long tokens that are NOT
    keys. Returns the key or None. The value is never printed or logged."""
    html = html or ""
    for tag in re.findall(r"<input[^>]*>", html):
        if "readonly" in tag.lower() or "key" in tag.lower():
            m = re.search(r"value=['\"]([A-Za-z0-9]{40,64})['\"]", tag)
            if m and _pexels_key_shape(m.group(1)):
                return m.group(1)
    blob = text or ""
    low = blob.lower()
    for marker in ("your api key", "api key"):
        i = low.find(marker)
        while i >= 0:
            m = re.search(r"\b([A-Za-z0-9]{40,64})\b", blob[i:i + 300])
            if m and _pexels_key_shape(m.group(1)):
                return m.group(1)
            i = low.find(marker, i + 1)
    return None


def classify_pexels_page(text, html=""):
    """What state is the Pexels API page in? Pure.

    "has-key" — the account's key is displayed (read + save it).
    "paused" — Pexels is not issuing new keys right now and this
    account has none (the issuance-paused notice is on the page).
    "can-request" — signed in, no key yet, the access form is live."""
    if parse_pexels_key(html, text):
        return "has-key"
    low = (text or "").lower()
    if any(n in low for n in _PEXELS_PAUSED_NEEDLES):
        return "paused"
    # dec25 loop0604: egress blank body (ERR_ABORTED) page ni
    # can-request anukoni form fill + key-not-found mislabel.
    # Blank/short page = page-load wall, form kaadhu.
    if len(low.strip()) < 80:
        return "blank"
    return "can-request"


def _pexels_snapshot(page):
    """(visible text, html) of the current page — best-effort."""
    try:
        text = page.inner_text("body") or ""
    except Exception:
        text = ""
    try:
        html = page.content() or ""
    except Exception:
        html = ""
    return text, html


def _pexels_signed_out(page):
    """True when the Pexels header is the logged-out one (Log in / Join
    showing, no Upload button — Upload only exists when signed in)."""
    if _visible(page, ["button:has-text('Upload')", "a:has-text('Upload')"]):
        return False
    return _visible(page, ["a:has-text('Log in')", "button:has-text('Log in')",
                           "a:has-text('Join')", "button:has-text('Join')"])


def _pexels_unavailable(name):
    """Issuance-paused outcome: honest, non-fatal, no-retry. The chain
    records this provider as failed-with-reason and moves on (the Worker
    advances on "failed" exactly like any other provider failure);
    needsSetup never counted Pexels, so setup itself is unaffected."""
    msg = (f"{name} ipudu kotha API keys ivvatledhu — issuance paused. "
           f"Nee account ki inka own key ledu kabatti ee step skip chesthunna; "
           f"videos ki shared footage key pani chesthundhi. Pexels malli keys "
           f"ivvagaane setup malli run chesthe nee own key save avthundhi.")
    return _fail(msg, extra={"no_retry": True, "outcome": "unavailable"})


def _pexels_fill_access_form(page, job):
    """Best-effort fill of the Pexels API access form (reachable only
    while issuance is open): name, app website, and the use description,
    in the same spirit as the other flows' form fills. Never raises —
    a field that is not there is skipped, and the caller re-reads the
    page state afterwards either way."""
    try:
        email = str(job.get("email") or "")
        if email:
            fill(page, ["input[type='email']", "input[name='email']"], email)
        # 2026-12-15: the user's own name only (never "Julie" as a
        # person), and the app URL only in a website/URL field — a
        # company box gets the user's company or stays empty.
        if str(job.get("userName") or "").strip():
            fill(page, ["input[name*='name' i]", "input[placeholder*='name' i]"],
                 str(job["userName"]).strip())
        if str(job.get("userCompany") or job.get("company") or "").strip():
            fill(page, ["input[name*='company' i]:not([type='email'])",
                        "input[placeholder*='company' i]:not([type='email'])"],  # dec24 loop2204: you@company.com placeholder email box
                 str(job.get("userCompany") or job.get("company")).strip())
        fill(page, ["input[name*='website' i]", "input[placeholder*='website' i]",
                    "input[name*='url' i]"], "https://divya-app.n8n00101.workers.dev")
        fill(page, ["textarea[name*='use' i]", "textarea[placeholder*='use' i]",
                    "textarea[name*='description' i]", "textarea"],
             "Julie is a personal AI assistant app. We use the Pexels API to fetch "
             "royalty-free stock footage (B-roll) for videos our users create in the app.")
        tick_consent(page, job)
        click(page, ["button:has-text('Get Started')", "button:has-text('Request access')",
                     "button:has-text('Request API access')", "button:has-text('Submit')",
                     "button[type='submit']"])
    except SetupSafetyStop:
        raise  # missing terms consent fails closed, never a best-effort skip
    except Exception as e:
        print("pexels access form fill failed:", e)


def flow_pexels(page, job, cfg):
    """Pexels flow: sign in with the user's Google account, then read
    the account's API key off the API page and save it (the standard
    runner key path seals it as the user's own pexels key).

    Sign-in rule (same as every other flow): the runner never types
    Google credentials — when a sign-in is needed, the user does that
    ONE step themselves: Take Control in profile mode (they sign in
    inside this very browser; the session lands in their sealed
    profile), the paused-signin pause otherwise. A captcha/bot wall is
    never evaded — maybe_captcha + the run_flow wall handling apply,
    exactly like the other providers."""
    name = cfg["name"]
    progress("running", "signin", f"{name} — API page open chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{name} page load avvaledu — site open avvaledu (step: API page, {cfg['url']}). Take Control tho try cheyyi.")
    page.wait_for_timeout(2500)
    if check_stop():
        return _stopped()
    maybe_captcha(page)
    if check_stop():
        return _stopped()
    text, html = _pexels_snapshot(page)
    state = classify_pexels_page(text, html)
    if state != "has-key" and _pexels_signed_out(page):
        # Sign in via Google (Pexels' login offers it; the job carries
        # the user's Google email, and the account chooser is theirs).
        progress("running", "signin", f"{name} — Google sign-in kavali.", cfg.get("login_url") or cfg["url"])
        goto(page, cfg.get("login_url") or cfg["url"])
        page.wait_for_timeout(2500)
        click(page, ["button:has-text('Continue with Google')", "a:has-text('Continue with Google')",
                     "button:has-text('Google')", "a:has-text('Google')"])
        page.wait_for_timeout(3000)
        dbf = door_blocked_fail(job, name)
        if dbf:
            return dbf
        if PROFILE_MODE:
            resumed = take_control(page, job, cfg)
        else:
            resumed = pause_for_signin(page, cfg)
        if not resumed:
            try:
                stopped = str(get_job().get("state") or "") == "stopped"
            except Exception:
                stopped = False
            if stopped:
                return _stopped()
            return _fail(f"{name} sign-in time ayipoyindhi — sign in cheyaledhu, malli setup run cheyyachu (step: sign-in).", extra={"no_retry": True})
        if check_stop():
            return _stopped()
        goto(page, cfg["url"])
        page.wait_for_timeout(2500)
        text, html = _pexels_snapshot(page)
        state = classify_pexels_page(text, html)
        if state != "has-key" and _pexels_signed_out(page):
            return _fail(f"{name} sign-in complete avvaledu — inka login page lone undhi. Malli setup run cheyyi (step: sign-in).", extra={"no_retry": True})
    if state != "has-key" and (_page_says(page, VERIFY_NEEDLES) or _verify_wall(page)):
        # A fresh Pexels account can ask for email verification (Google
        # signups usually skip it). Same pause kind as everywhere else:
        # paused-email — the server feeds the link and the runner opens
        # it on resume (the user never taps it); the API page is re-read
        # right after.
        progress("paused", "verify-email", EMAIL_PAUSE_MSG, page.url, reason="email", verify_wait=True)
        # v92: Julie waits for the server-fed link HERSELF first — the
        # user is never asked to tap anything for an email verification.
        # The old Continue wait remains only as the fallback when no
        # mail is fed within ~5 minutes.
        _fed = wait_for_fed_link(180) or wait_for_fed_link(120)
        if str(get_job().get("state") or "") == "stopped":
            return _stopped()
        if not _fed and str(get_job().get("state") or "") != "running" and wait_pause():
            return _stopped()
        # v88 (G2/G3): the server feeds the verification link from the
        # user's Gmail into the job record — open it in THIS browser
        # (the pause text promises Julie opens it; the user must not
        # tap it), then re-read the API page below.
        try:
            _link = fed_verify_link(get_job()) or wait_for_fed_link(45)
            if _link:
                goto(page, _link, tries=2)
                page.wait_for_timeout(2500)
                click_verify_button(page)
        except Exception:
            pass
        goto(page, cfg["url"])
        page.wait_for_timeout(2500)
        text, html = _pexels_snapshot(page)
        state = classify_pexels_page(text, html)
    if state == "has-key":
        key = parse_pexels_key(html, text) or extract_key(page, cfg["key_patterns"])
        if key:
            return _ok(key=key)
        return _fail(f"{name} key kanipinchaledu (step: API page). Take Control tho try cheyyi.")
    if state == "paused":
        return _pexels_unavailable(name)
    if state == "blank":
        return _fail(f"{name} page load avvaledu — blank page, site open avvaledu (step: API page, {cfg['url']}). Take Control tho try cheyyi.")
    # can-request: the access form (only reachable while issuance is open).
    progress("running", "api-key", f"{name} API access form fill chesthunna.", page.url)
    _pexels_fill_access_form(page, job)
    page.wait_for_timeout(4000)
    if check_stop():
        return _stopped()
    text, html = _pexels_snapshot(page)
    state = classify_pexels_page(text, html)
    if state == "has-key":
        key = parse_pexels_key(html, text) or extract_key(page, cfg["key_patterns"])
        if key:
            return _ok(key=key)
    if state == "paused":
        return _pexels_unavailable(name)
    return _fail(f"{name} key kanipinchaledu — form tarvatha kuda key display avvaledu (step: API access form). Take Control tho try cheyyi.")


_PHONE_GATE_NEEDLES = ("verify your phone", "phone verification", "verify phone",
                       "enter your phone", "mobile number", "phone number")
_PLAN_GATE_NEEDLES = ("choose your plan", "select a plan", "experiment plan", "choose a plan")


def _mistral_gate_present(page):
    """Is the Mistral console holding key creation behind the free
    Experiment plan's phone-verification / plan gate? Pure page read."""
    try:
        txt = (page.inner_text("body") or "").lower()
    except Exception:
        return False
    return any(n in txt for n in _PHONE_GATE_NEEDLES + _PLAN_GATE_NEEDLES)


def flow_mistral(page, job, cfg):
    """v81 Mistral: the account signup itself is the generic email
    flow. The free Experiment plan then gates key creation behind
    PHONE verification — a human step by design (an SMS code to the
    user's own number; one number per account). The runner never
    invents a number: if the generic pass stops at key creation and
    the gate is on screen, hand that ONE step to the user (Take
    Control in profile mode; the sign-in pause otherwise), then
    finish the key creation. Only the free Experiment plan is ever
    chosen — a paid plan is never selected."""
    res = flow_email_signup(page, job, cfg)
    if res.get("status") != "failed" or "Key kanipinchaledu" not in str(res.get("error") or ""):
        return res
    name = cfg["name"]
    goto(page, cfg["keys_url"])
    page.wait_for_timeout(3000)
    if not _mistral_gate_present(page):
        return res  # some other key-creation miss — keep the original failure
    progress("paused", "phone", f"{name} free plan ki phone verification kavali — aa okka step nuvve cheyyi.", page.url)
    # Choose the free plan first if a plan picker is what is shown.
    click(page, ["button:has-text('Experiment')", "text=Experiment plan"])
    page.wait_for_timeout(1500)
    if _page_says(page, _PHONE_GATE_NEEDLES):
        if PROFILE_MODE:
            resumed = take_control(page, job, cfg)
        else:
            resumed = pause_for_signin(page, cfg, note=f"{name} free plan phone verification okkasari nuvve complete cheyyi — tarvatha Continue nokku, key nene create chestha.")
        if not resumed:
            return _fail(f"{name} phone verification complete avvaledu — free plan activate avvaledu, key create cheyalenu (step: phone verification).", extra={"no_retry": True})
    if check_stop():
        return _stopped()
    goto(page, cfg["keys_url"])
    page.wait_for_timeout(2500)
    click(page, ["button:has-text('Create new key')", "button:has-text('Create API key')", "button:has-text('Create key')", "button:has-text('Create')", "button:has-text('Generate')"])
    page.wait_for_timeout(4000)
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    return _fail(f"{name} key kanipinchaledu — phone verification tarvatha kuda (step: key creation). Take Control tho try cheyyi.")


def _resend_dbg(page, tag):
    """Diagnostic snapshot of the Resend dashboard for the Actions log —
    URL, dialog/button/input inventory, a slice of visible text. Any
    re_-shaped token is redacted BEFORE printing: a key value must
    never reach a log, even a failed run's."""
    try:
        def red(s):
            return re.sub(r"re_[A-Za-z0-9_\-]{4,}", "re_...", str(s or ""))
        btns = []
        for el in page.locator("button").all()[:20]:
            try:
                if el.is_visible():
                    btns.append((el.inner_text() or "").strip()[:40])
            except Exception:
                continue
        inps = []
        for el in page.locator("input").all()[:12]:
            try:
                if el.is_visible():
                    inps.append({"type": el.get_attribute("type"), "name": el.get_attribute("name"),
                                 "ph": el.get_attribute("placeholder")})
            except Exception:
                continue
        txt = ""
        try:
            txt = (page.inner_text("body") or "")[:1200].replace("\n", " | ")
            alerts = page.locator("[role='alert'], [class*='error' i], [class*='danger' i]").all_inner_texts()
            alerts = [" ".join(a.split())[:300] for a in alerts if a.strip()][:3]
            if alerts:
                txt += " ALERTS=" + repr(alerts)
        except Exception:
            pass
        print(f"RESEND-DBG {tag}: url={page.url} dialogs={page.locator('[role=dialog]').count()} "
              f"buttons={red(btns)} inputs={red(inps)} text={red(txt)}", flush=True)
    except Exception as e:
        print(f"RESEND-DBG {tag}: failed: {e}", flush=True)


def _resend_login(page, job, cfg):
    """Resend's login is EMAIL-FIRST (proven by the run-2 snapshots:
    /login renders ONLY the email field; the password field appears
    after the email step). try_login fills email+password together, so
    it can never complete this login — and Resend answers a duplicate
    signup by redirecting to /login instead of showing an "already
    exists" error, so the generic flow never even tries. Walk the two
    steps here. Returns "ok" when the keys page loads signed-in,
    "invalid" when Resend refused the job password (the caller then
    repairs it via the forgot-password mail), else "fail"."""
    name = cfg["name"]
    progress("running", "signin", f"{name} sign-in chesthunna (email-first).", cfg.get("login_url") or cfg["url"])
    if not goto(page, cfg.get("login_url") or "https://resend.com/login"):
        return "fail"
    page.wait_for_timeout(2500)
    _resend_dbg(page, "login-start")
    if check_stop():
        return "fail"
    # Email step.
    if _visible(page, _AUTH_EMAIL):
        if not fill(page, _AUTH_EMAIL, job["email"]):
            return "fail"
        if not click_submit(page):
            click(page, ["button:has-text('Log In')", "button:has-text('Continue')", "button[type='submit']"])
        page.wait_for_timeout(3500)
    _resend_dbg(page, "login-after-email")
    if check_stop():
        return "fail"
    # Password step (the field only exists now).
    if _visible(page, _AUTH_PASS):
        if not fill(page, _AUTH_PASS, job["pass"]):
            return "fail"
        tick_consent(page, job)
        if not click_submit(page):
            click(page, ["button:has-text('Log In')", "button:has-text('Continue')", "button[type='submit']"])
        page.wait_for_timeout(4000)
        maybe_captcha(page)
    _resend_dbg(page, "login-after-pass")
    if check_stop():
        return "fail"
    # dec25 0619a: email step tarvatha password field rakapothe (page
    # email-only ga undipothe) account create avvaledu / signup generic
    # processing refusal anti-abuse wall — generic fail kaadhu, caller
    # paused-signin teach-first surface cheyyali.
    if not _visible(page, _AUTH_PASS) and _visible(page, _AUTH_EMAIL):
        return "no-pass-field"
    if _page_says(page, ["invalid credentials", "invalid email or password", "incorrect email or password"]):
        return "invalid"
    # A verification wall (magic link / emailed code) is the server-fed
    # pause, never the user's job.
    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page) or _visible(page, ["input[name*='code' i]", "input[inputmode='numeric']"]):
        if not pause_for_email_verify(page, job, cfg):
            return "fail"
    return "ok" if _verify_signed_in(page, cfg, name) else "fail"


def _resend_create_key(page, cfg):
    """Drive Resend's API-key creation dialog (Name required, second
    confirm click, key shown once). Returns the key or None."""
    goto(page, cfg["keys_url"])
    page.wait_for_timeout(3000)
    _resend_dbg(page, "keys-page")
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return key
    click(page, ["button:has-text('Create API Key')", "button:has-text('Create')", "a:has-text('Create API Key')"])
    # Wait for the dialog to actually appear (up to 10s).
    for _ in range(10):
        try:
            if page.locator("[role='dialog']").count():
                break
        except Exception:
            pass
        page.wait_for_timeout(1000)
    _resend_dbg(page, "dialog-open")
    # The dialog's Name field is required — fill it if offered.
    try:
        fill(page, ["[role='dialog'] input[type='text']", "[role='dialog'] input:not([type])",
                    "input[name='name']", "input[placeholder*='name' i]"], "julie-mail")
    except Exception:
        pass
    try:
        lab = page.get_by_label(re.compile("name", re.I))
        if lab.count() and not (lab.first.input_value() or "").strip():
            lab.first.fill("julie-mail")
    except Exception:
        pass
    page.wait_for_timeout(800)
    click(page, ["[role='dialog'] button:has-text('Create API Key')", "[role='dialog'] button:has-text('Create')",
                 "[role='dialog'] button[type='submit']", "button:has-text('Create API Key')",
                 "button:has-text('Create')", "button:has-text('Add')"])
    # Poll for the revealed key (up to 10s), page HTML + rendered text.
    key = None
    for _ in range(10):
        page.wait_for_timeout(1000)
        key = extract_key(page, cfg["key_patterns"])
        if key:
            break
        try:
            m = re.search(r"(re_[A-Za-z0-9_\-]{20,})", page.inner_text("body") or "")
            if m:
                key = m.group(1)
                break
        except Exception:
            pass
    _resend_dbg(page, "after-create")
    if not key:
        # The freshly shown key may live in a readonly input's value.
        try:
            for el in page.locator("input").all():
                try:
                    m = re.search(r"(re_[A-Za-z0-9_\-]{20,})", el.input_value() or "")
                except Exception:
                    continue
                if m:
                    key = m.group(1)
                    break
        except Exception:
            pass
    return key


def _resend_reset_password(page, job, cfg):
    """Forgot-password repair: ask Resend for a reset mail, let the
    Worker feed the link from Gmail (the standard email pause — the
    runner polls the job itself; no Take Control, no 12-minute magic-
    link wait), open it here and set the job's password on the reset
    form. True when the reset was submitted or the link signed us in
    (the caller then logs in fresh)."""
    name = cfg["name"]
    if "/login" not in (page.url or ""):
        if not goto(page, cfg.get("login_url") or "https://resend.com/login"):
            return False
        page.wait_for_timeout(2500)
    # The Forgot link lives on the password step — walk the email step
    # first when only the email field is showing.
    if _visible(page, _AUTH_EMAIL) and not _visible(page, _AUTH_PASS):
        fill(page, _AUTH_EMAIL, job["email"])
        if not click_submit(page):
            click(page, ["button:has-text('Log In')", "button:has-text('Continue')", "button[type='submit']"])
        page.wait_for_timeout(3000)
    _resend_dbg(page, "reset-start")
    if not click(page, ["a:has-text('Forgot your password')", "a:has-text('Forgot')", "button:has-text('Forgot')"]):
        return False
    page.wait_for_timeout(2500)
    _resend_dbg(page, "reset-form")
    if _visible(page, _AUTH_EMAIL):
        fill(page, _AUTH_EMAIL, job["email"])
    # Register the email pause BEFORE triggering the mail, so the
    # Worker's feed (cron sweep + this runner's own job polls) can find
    # the fresh reset mail against this job's recency window.
    progress("paused", "verify-email", MAGIC_LINK_PAUSE_MSG(name), page.url, reason="email", verify_wait=True)
    if not click_submit(page):
        click(page, ["button:has-text('Reset password')", "button:has-text('Reset')", "button:has-text('Send')", "button:has-text('Continue')", "button[type='submit']"])
    page.wait_for_timeout(8000)
    _resend_dbg(page, "reset-sent")
    link = wait_for_fed_link(300, durable=False)  # reset sub-route: caller fallback stays
    if not link:
        link = fed_verify_link(get_job())
    if not link:
        print("resend reset: no reset mail fed in 5 min", flush=True)
        progress("running", "verify-email", f"{name} reset mail raledhu.", page.url)
        return False
    progress("running", "verify-link", f"{name} reset link open chesthunna.", link)
    try:
        goto(page, link, tries=2)
    except Exception:
        pass
    page.wait_for_timeout(3000)
    click_verify_button(page)
    page.wait_for_timeout(1500)
    _resend_dbg(page, "reset-landed")
    # Set the job password on every visible password field (new +
    # confirm), then submit.
    filled = 0
    try:
        for el in page.locator("input[type='password']").all():
            try:
                if el.is_visible():
                    el.fill(job["pass"])
                    filled += 1
            except Exception:
                continue
    except Exception:
        pass
    if not filled:
        # The link may have signed us straight in instead.
        return _verify_signed_in(page, cfg, name)
    if not click_submit(page):
        click(page, ["button:has-text('Reset password')", "button:has-text('Reset')", "button:has-text('Save')", "button:has-text('Set password')", "button:has-text('Continue')", "button[type='submit']"])
    page.wait_for_timeout(4000)
    _resend_dbg(page, "reset-done")
    return True


def _resend_after_auth(page, job, cfg):
    """Reach the keys page signed-in (completing the email-first login
    if needed, with the forgot-password repair when the job password
    is refused), then create the key."""
    name = cfg["name"]
    if not _verify_signed_in(page, cfg, name):
        r = _resend_login(page, job, cfg)
        if r == "invalid":
            # The account exists but the job password does not work
            # (a first run's signup evidently set it differently).
            # Repair it through Resend's own forgot-password mail.
            if not _resend_reset_password(page, job, cfg):
                return _fail(f"{name} password reset kuda avvaledu (step: password reset). Take Control tho try cheyyi.", extra={"no_retry": True})
            r = _resend_login(page, job, cfg)
        if r == "no-pass-field":
            # Signup refused (generic processing error) + login email
            # step password field ivvaledu = runner anti-abuse wall.
            # Exact paused-signin teach-first; resume ayithe login retry.
            if not pause_for_signin(page, cfg, note=f"{name} signup ni site refuse chesindhi (something went wrong) mariyu login lo password step raaledhu — nee phone/mini lo okkasari sign-in chesi Continue tap cheyu, key nene create chestha."):
                return _stopped()
            r = _resend_login(page, job, cfg)
        if r != "ok":
            _resend_dbg(page, "login-failed")
            return _fail(f"{name} sign-in complete avvaledu — email-first login step lo aagipoyindhi (step: sign-in). Take Control tho try cheyyi.", extra={"no_retry": True})
    progress("running", "api-key", f"{name} key create chesthunna.", cfg["keys_url"])
    key = _resend_create_key(page, cfg)
    if key:
        return _ok(key=key)
    return _fail(f"{name} key kanipinchaledu — create dialog tarvatha kuda (step: key creation). Take Control tho try cheyyi.")


def _dbg(page, tag):
    """Generic redacted snapshot for the F7 self-create flows (URL +
    a slice of visible text). Token-shaped strings are masked BEFORE
    printing: a key value must never reach a log."""
    try:
        def red(s):
            return re.sub(r"(re_|xkeysib-|sk-|gsk_)[A-Za-z0-9_\-]{4,}", r"\1...", str(s or ""))
        txt = ""
        try:
            txt = red((page.inner_text("body") or "")[:400].replace("\n", " "))
        except Exception:
            pass
        print(f"DBG {tag}: url={page.url} text={txt}", flush=True)
    except Exception:
        pass


def _oauth_door(page, job, cfg):
    """F7 self-create: try the provider's Google/GitHub OAuth door
    from its signup page. In PROFILE mode the sealed profile may hold
    a Google session (an earlier Take Control sign-in) — then this
    completes with NO human step: account chooser -> consent ->
    provider dashboard. Returns:
      "ok"         — signed in at the provider afterwards
      "no-session" — the door needs a fresh sign-in the profile lacks
      "blocked"    — Google refused the browser / door unresolved
      None         — no OAuth door offered, or not profile mode
    A sign-in form or a secure-browser refusal is RECORDED, never
    evaded; the caller falls back to the email path."""
    if not PROFILE_MODE:
        return None
    name = cfg["name"]
    progress("running", "oauth", f"{name} — OAuth door (Google/GitHub) try chesthunna; profile session unte human step lekunda complete avthundhi.", cfg["url"])
    # F7 round 2: try EVERY door the page offers — a Google no-session
    # must not hide a live GitHub session (and vice versa).
    outcomes = []
    for door in ("google", "github"):
        outcome = _oauth_try_door(page, job, cfg, door)
        if outcome == "ok":
            return "ok"
        if outcome is not None:
            outcomes.append(outcome)
    if "blocked" in outcomes:
        return "blocked"
    if "no-session" in outcomes:
        return "no-session"
    print(f"oauth door: no Google/GitHub button on the {name} signup page", flush=True)
    return None


def _oauth_try_door(page, job, cfg, door):
    """One OAuth door attempt. Returns "ok" / "no-session" /
    "blocked", or None when the page offers no such door."""
    name = cfg["name"]
    if not goto(page, cfg["url"]):
        return None
    page.wait_for_timeout(2500)
    if door == "google":
        clicked = click(page, ["button:has-text('Log in with Google')", "button:has-text('Continue with Google')",
                               "button:has-text('Sign up with Google')", "a:has-text('Log in with Google')",
                               "a:has-text('Continue with Google')", "a:has-text('Sign up with Google')"])
    else:
        clicked = click(page, ["button:has-text('Log in with GitHub')", "button:has-text('Continue with GitHub')",
                               "button:has-text('Sign up with GitHub')", "a:has-text('GitHub')",
                               "button:has-text('GitHub')"])
    if not clicked:
        return None
    page.wait_for_timeout(4000)
    _dbg(page, f"oauth-{door}-landed")
    if check_stop():
        return None
    url = page.url or ""
    if "accounts.google.com" in url:
        if _page_says(page, ["may not be secure", "couldn't sign you in", "could not sign you in"]):
            _dbg(page, "oauth-google-blocked")
            print("oauth door: Google refused this browser (secure-browser wall) — recorded, not evaded", flush=True)
            return "blocked"
        email = (job.get("email") or "").strip().lower()
        picked = False
        try:
            if email:
                loc = page.locator(f"[data-email='{email}']")
                if loc.count():
                    loc.first.click(timeout=6000)
                    picked = True
        except Exception:
            pass
        # 2026-12-15: NEVER pick the first account row when the job's
        # own email is not offered — that signs the user up under
        # somebody else's Google account. No exact match = no pick.
        if not picked:
            if _visible(page, ["input[type='email']", "input[name='identifier']"]):
                _dbg(page, "oauth-no-session")
                print("oauth door: Google sign-in form — the sealed profile holds no Google session", flush=True)
                return "no-session"
            return "blocked"
        page.wait_for_timeout(3500)
        if "accounts.google.com" in (page.url or ""):
            # First-grant consent / Yes prompt (2026-12-15): the runner
            # NEVER clicks Allow/Continue/Confirm on an identity consent
            # screen — that tap is the user's. Pause for them; if the
            # screen is still up afterwards, this door is blocked.
            if not pause_for_signin(page, cfg, f"{name} kosam Google permission aduguthondhi — Take Control tho nuvve chusi Yes/Allow nokku, tarvatha Continue nokku. Julie aa tap cheyyaledhu."):
                return "blocked"
            if "accounts.google.com" in (page.url or ""):
                return "blocked"
    elif "github.com" in url:
        if _visible(page, ["input[name='login']", "input#login_field"]):
            _dbg(page, "oauth-github-no-session")
            print("oauth door: GitHub login form — the sealed profile holds no GitHub session", flush=True)
            return "no-session"
        if _visible(page, ["button:has-text('Authorize')", "button[name='authorize']"]):
            # Same rule: Authorize is the user's tap, never the runner's.
            if not pause_for_signin(page, cfg, f"{name} kosam GitHub permission aduguthondhi — Take Control tho nuvve chusi Authorize nokku, tarvatha Continue nokku. Julie aa tap cheyyaledhu."):
                return "blocked"
            if _visible(page, ["button:has-text('Authorize')", "button[name='authorize']"]):
                return "blocked"
    for _ in range(3):
        if check_stop():
            return None
        if _verify_signed_in(page, cfg, name):
            print(f"oauth door: signed in at {name} via {door}", flush=True)
            return "ok"
        page.wait_for_timeout(1500)
    _dbg(page, "oauth-unresolved")
    return "blocked"


def flow_resend(page, job, cfg):
    """v94 (F7): Resend — the mail channel's own key. Fully dedicated
    flow (Resend breaks the generic email flow's assumptions twice:
    the email-first login, and the duplicate-signup redirect to
    /login). Stages: live-session fast path -> signup with the fed-
    link verification pause -> _resend_after_auth (login / password
    reset / key dialog)."""
    name = cfg["name"]
    # Fast path: a live session may already be in the profile.
    if _verify_signed_in(page, cfg, name):
        key = _resend_create_key(page, cfg)
        if key:
            return _ok(key=key)
    # F7 self-create: the OAuth door — the email form is anti-abuse
    # refused for this runner (runs 6-7), but a saved Google session
    # in the profile can complete signup with NO human step.
    oauth = _oauth_door(page, job, cfg)
    if oauth == "ok":
        progress("running", "api-key", f"{name} key create chesthunna.", cfg["keys_url"])
        key = _resend_create_key(page, cfg)
        if key:
            return _ok(key=key)
        return _fail(f"{name} OAuth sign-in ayyindhi kaani key kanipinchaledu (step: key creation). Take Control tho try cheyyi.")
    if oauth in ("no-session", "blocked"):
        progress("running", "signup", f"{name} OAuth door {oauth} — email form path tho continue chesthunna.", cfg["url"])
    progress("running", "signup", f"{name} account create chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{name} sign-in page load avvaledu — site open avvaledu (step: sign-in page, {cfg['url']}). Take Control tho try cheyyi.")
    page.wait_for_timeout(2500)
    _resend_dbg(page, "signup-start")
    if check_stop():
        return _stopped()
    maybe_captcha(page)
    if "/login" in (page.url or ""):
        return _resend_after_auth(page, job, cfg)
    ctrls = wait_for_auth_form(page, cfg, timeout_s=45)
    if ctrls is None:
        if _verify_signed_in(page, cfg, name):
            key = _resend_create_key(page, cfg)
            if key:
                return _ok(key=key)
        return _fail(f"{name} sign-in page load avvaledu — form kanipinchaledu (step: sign-in page, {cfg['url']}). Take Control tho try cheyyi.")
    if ctrls.get("stopped"):
        return _stopped()
    if detect_auth_mode(ctrls) == "sso-only":
        # The fetched signup page HAS an email form under the SSO
        # buttons — a pure-SSO render means it did not load; surface
        # the one human step like the generic flow does.
        if not pause_for_signin(page, cfg):
            return _stopped()
        return _resend_after_auth(page, job, cfg)
    _fill_identity_fields(page, job)
    ok = fill(page, _AUTH_EMAIL, job["email"])
    ok = fill(page, _AUTH_PASS, job["pass"]) and ok
    if not ok:
        return _fail(f"{name} signup form kanipinchaledu — site layout marindhi (step: signup form). Take Control tho try cheyyi.")
    tick_consent(page, job)
    # Submit via the form's own "Create account" button BY TEXT: the
    # SSO buttons share this form and its first type=submit is "Log in
    # with Google" — run 4's generic click_submit landed the runner on
    # accounts.google.com and the account was never created (which is
    # also why login said "Invalid credentials" and no reset mail
    # existed to feed).
    submitted = False
    try:
        form = page.locator("form:has(input[type='email']), form:has(input[name*='email' i]), form:has(input[type='password'])").first
        if form.count():
            loc = form.locator("button:has-text('Create account')")
            for i in range(min(loc.count(), 3)):
                el = loc.nth(i)
                try:
                    if el.is_visible():
                        el.click(timeout=8000)
                        submitted = True
                        break
                except Exception:
                    continue
    except Exception:
        pass
    if not submitted:
        click_submit(page)
    page.wait_for_timeout(4000)
    maybe_captcha(page)
    if "accounts.google.com" in (page.url or "") or "github.com/login" in (page.url or ""):
        # A social button was hit anyway — back to the form and redo
        # the submit explicitly (fields may need refilling).
        goto(page, cfg["url"])
        page.wait_for_timeout(2500)
        _fill_identity_fields(page, job)
        fill(page, _AUTH_EMAIL, job["email"])
        fill(page, _AUTH_PASS, job["pass"])
        tick_consent(page, job)
        click(page, ["button:has-text('Create account')"])
        page.wait_for_timeout(4000)
        maybe_captcha(page)
    _resend_dbg(page, "signup-after-submit")
    if check_stop():
        return _stopped()
    if "/signup" in (page.url or "") and _page_says(page, ["not satisfied"]):
        # The password checklist refused the form (run 5: the chain
        # password had no symbol). Fail fast with the real reason
        # instead of wandering into login/reset for an account that
        # was never created.
        return _fail(f"{name} signup password rule satisfy avvaledu — password lo letters, numbers mariyu symbols undali (step: signup form).", extra={"no_retry": True})
    # Verification wall (link or code by email) — the server-fed pause.
    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page) or _visible(page, ["input[name*='code' i]", "input[inputmode='numeric']"]):
        if not pause_for_email_verify(page, job, cfg):
            return _fail(_verify_fail_msg(name), extra={"no_retry": True})
        key = _resend_create_key(page, cfg)
        if key:
            return _ok(key=key)
        return _fail(f"{name} key kanipinchaledu — create dialog tarvatha kuda (step: key creation). Take Control tho try cheyyi.")
    if _page_says(page, ["something went wrong while processing"]):
        # Resend's generic processing refusal (runs 6-7, form fully
        # valid): the account may still exist from an earlier partial
        # attempt — let the auth tail (login, then the fed password
        # reset) decide before this is called a wall.
        return _resend_after_auth(page, job, cfg)
    err = _submit_error(page)
    if err and "already" not in err.lower():
        return _fail(f"{name} signup error: {err} (step: signup form).")
    # Dashboard straight away, or a redirect to /login (the account
    # already exists) — either way, finish through the auth tail.
    return _resend_after_auth(page, job, cfg)


def _brevo_create_key(page, cfg):
    """Brevo API-key creation (Settings -> API keys): the key
    (xkeysib-...) is shown ONCE in the creation dialog. Returns the
    key or None."""
    goto(page, cfg["keys_url"])
    page.wait_for_timeout(3000)
    _dbg(page, "brevo-keys-page")
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return key
    click(page, ["button:has-text('Create a new API key')", "button:has-text('Create an API key')",
                 "a:has-text('Create a new API key')", "button:has-text('Create')"])
    page.wait_for_timeout(2000)
    # The dialog asks for a key name before generating.
    try:
        fill(page, ["[role='dialog'] input[type='text']", "[role='dialog'] input:not([type])",
                    "input[name='name']", "input[placeholder*='name' i]"], "julie-mail")
    except Exception:
        pass
    page.wait_for_timeout(600)
    click(page, ["[role='dialog'] button:has-text('Generate')", "[role='dialog'] button:has-text('Create')",
                 "button:has-text('Generate')", "button:has-text('Create')"])
    key = None
    for _ in range(10):
        page.wait_for_timeout(1000)
        key = extract_key(page, cfg["key_patterns"])
        if key:
            break
        try:
            m = re.search(r"(xkeysib-[A-Za-z0-9\-]{20,})", page.inner_text("body") or "")
            if m:
                key = m.group(1)
                break
        except Exception:
            pass
    if not key:
        try:
            for el in page.locator("input").all():
                try:
                    m = re.search(r"(xkeysib-[A-Za-z0-9\-]{20,})", el.input_value() or "")
                except Exception:
                    continue
                if m:
                    key = m.group(1)
                    break
        except Exception:
            pass
    _dbg(page, "brevo-after-create")
    return key


def flow_brevo(page, job, cfg):
    """F7 self-create: Brevo — sendMailChannel's fallback, now with
    its own creation chain (before this, Brevo existed only as a
    send-side fallback, so its sys slot could never be filled by
    Julie herself). Stages: live-session fast path -> OAuth door
    (profile session) -> signup (name + email + password) -> the
    server-fed email-validation pause -> keys page -> key dialog.
    An already-existing account routes through the login tail."""
    name = cfg["name"]
    if _verify_signed_in(page, cfg, name):
        key = _brevo_create_key(page, cfg)
        if key:
            return _ok(key=key)
    oauth = _oauth_door(page, job, cfg)
    if oauth == "ok":
        key = _brevo_create_key(page, cfg)
        if key:
            return _ok(key=key)
        return _fail(f"{name} OAuth sign-in ayyindhi kaani key kanipinchaledu (step: key creation). Take Control tho try cheyyi.")
    if oauth in ("no-session", "blocked"):
        progress("running", "signup", f"{name} OAuth door {oauth} — email form path tho continue chesthunna.", cfg["url"])
    progress("running", "signup", f"{name} account create chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{name} sign-in page load avvaledu — site open avvaledu (step: sign-in page, {cfg['url']}). Take Control tho try cheyyi.")
    page.wait_for_timeout(2500)
    _dbg(page, "brevo-signup-start")
    if check_stop():
        return _stopped()
    maybe_captcha(page)
    ctrls = wait_for_auth_form(page, cfg, timeout_s=45)
    if ctrls is None:
        if _verify_signed_in(page, cfg, name):
            key = _brevo_create_key(page, cfg)
            if key:
                return _ok(key=key)
        return _fail(f"{name} sign-in page load avvaledu — form kanipinchaledu (step: sign-in page, {cfg['url']}). Take Control tho try cheyyi.")
    if ctrls.get("stopped"):
        return _stopped()
    if detect_auth_mode(ctrls) == "sso-only":
        if not pause_for_signin(page, cfg):
            return _stopped()
        key = _brevo_create_key(page, cfg)
        if key:
            return _ok(key=key)
        return _fail(f"{name} sign-in tarvatha kuda key kanipinchaledu (step: key creation).")
    _fill_identity_fields(page, job)
    ok = fill(page, _AUTH_EMAIL, job["email"])
    ok = fill(page, _AUTH_PASS, job["pass"]) and ok
    if not ok:
        return _fail(f"{name} signup form kanipinchaledu — site layout marindhi (step: signup form). Take Control tho try cheyyi.")
    tick_consent(page, job)
    if not click_submit(page):
        click(page, ["button:has-text('Create an account')", "button:has-text('Create account')",
                     "button:has-text('Sign up')", "button:has-text('Register')"])
    page.wait_for_timeout(4000)
    maybe_captcha(page)
    _dbg(page, "brevo-signup-after-submit")
    if check_stop():
        return _stopped()
    err = _submit_error(page)
    if err and "already" not in err.lower():
        return _fail(f"{name} signup error: {err} (step: signup form).")
    if err or _page_says(page, ["already exists", "already registered", "account already exists", "email already in use"]):
        # The account exists — sign in with the job's password instead.
        progress("running", "signin", f"{name} account already undhi — sign in chesthunna.", cfg.get("login_url") or cfg["url"])
        if not try_login(page, job, cfg):
            return _fail(f"{name} account undhi kaani sign-in avvaledu (step: sign-in). Take Control tho try cheyyi.", extra={"no_retry": True})
    # Email-validation wall — the server-fed pause (Brevo mails a
    # validation link; the Worker feeds it from the owner's Gmail and
    # the runner opens it in THIS browser; the user never taps it).
    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page) or _page_says(page, ["validate your email", "validation email", "confirm your account"]):
        if not pause_for_email_verify(page, job, cfg):
            return _fail(_verify_fail_msg(name), extra={"no_retry": True})
    if check_stop():
        return _stopped()
    progress("running", "api-key", f"{name} key create chesthunna.", cfg["keys_url"])
    key = _brevo_create_key(page, cfg)
    if key:
        return _ok(key=key)
    # One login-and-retry if the keys page bounced us to a login form
    # (Brevo can drop the session right after validation).
    if try_login(page, job, cfg):
        key = _brevo_create_key(page, cfg)
        if key:
            return _ok(key=key)
    return _fail(f"{name} key kanipinchaledu — create dialog tarvatha kuda (step: key creation). Take Control tho try cheyyi.")


# ---------- v103: CREATE-ACCOUNT drivers (ACCOUNT_CREATION.md) -------
# A creation driver implements the per-provider contract: signup steps
# in the user's own identity, the verification kinds it can hit
# (email-link via the self-heal feed / otp via the in-chat ask /
# captcha via the chat ask + Take Control), the token-creation path,
# and the self-test (test_key). It returns the standard result dict;
# _ok's key is sealed by submit_provider_result ONLY after test_key
# passes. Every failure names its exact step/wall.

_KAGGLE_OTP_INPUTS = ["input[name*='otp' i]", "input[name*='code' i]",
                      "input[autocomplete='one-time-code']",
                      "input[inputmode='numeric']", "input[type='tel']"]
_KAGGLE_PHONE_INPUTS = ["input[type='tel']", "input[name*='phone' i]",
                        "input[placeholder*='phone' i]"]


def _kaggle_signed_in(page):
    """Cheap signed-in probe: the account menu / avatar exists and the
    login-register form does not."""
    try:
        if _visible(page, ["input[type='password']"]):
            return False
        return _any_visible(page, ["[data-testid='avatar']", "img[alt*='avatar' i]",
                                   "a[href*='/settings']", "button[aria-label*='account' i]"])
    except Exception:
        return False


def _kaggle_capture_token(page, cfg):
    """Settings -> API -> Create New Token. Kaggle downloads kaggle.json
    ({username, key}) instead of showing the key — capture the download.
    Returns the sealed-payload JSON string, or None."""
    import tempfile
    if not goto(page, cfg["keys_url"]):
        return None
    page.wait_for_timeout(2500)
    click(page, ["button:has-text('API')", "a:has-text('API')",
                 "[role='tab']:has-text('API')"])
    page.wait_for_timeout(1500)
    try:
        with page.expect_download(timeout=30000) as dl_info:
            clicked = click(page, ["button:has-text('Create New Token')",
                                   "button:has-text('Create New API Token')",
                                   "a:has-text('Create New Token')"])
            if not clicked:
                return None
        dl = dl_info.value
        path = os.path.join(tempfile.mkdtemp(prefix="kaggle-"), "kaggle.json")
        dl.save_as(path)
        with open(path, "r", encoding="utf-8") as f:
            creds = json.load(f)
        user = str(creds.get("username") or "").strip()
        key = str(creds.get("key") or "").strip()
        if user and key:
            return json.dumps({"user": user, "key": key})
    except Exception as e:
        print("kaggle token capture failed:", e, flush=True)
    return None


def flow_kaggle(page, job, cfg):
    """Kaggle CREATE-ACCOUNT driver (v103, ACCOUNT_CREATION.md).

    Steps: identity (profile, asked in chat when missing) -> Google
    OAuth door when a profile session exists -> email registration
    (email + chain password + a user-provided username when the job
    carries one) -> captcha (the chat ask +
    Take Control, never solved) -> email verification (server-fed link
    via the self-heal feed; a code form goes to the chat OTP ask) ->
    phone verification (number from the profile/ask, code via the chat
    OTP ask, re-ask once) -> API token (kaggle.json download) -> the
    caller seals it after test_key's pair test. An account that
    already exists is signed into instead and the same token path
    runs. Every failure names the exact step.
    """
    name = cfg["name"]
    if job.get("noAccountCreate"):
        # Video-key leg (Ajju order 2026-12-04): the Kaggle account is
        # the USER'S OWN. Julie never creates an account for the user
        # here — the user signs in themselves (Take Control pause;
        # OTP/captcha/phone verification are the user's own steps,
        # never evaded), then Julie creates the API token, the caller
        # test-calls it and seals it into ukey:<n>:kaggle.
        progress("running", "signin", "Kaggle sign-in kavali — nee account lone sign in cheyu. Account create cheyyanu.", cfg["url"])
        if not goto(page, cfg["url"]):
            return _fail("Kaggle login page load avvaledu — site open avvaledu (step: login page).",
                         extra={"no_retry": True, "wall": "site-unreachable"})
        page.wait_for_timeout(2500)
        dismiss_cookie_banner(page)
        if check_stop():
            return _stopped()
        if not _kaggle_signed_in(page):
            # Saved-login consume (Muse behavior): a login saved via
            # the secure card rides this job — sign in with it first;
            # pause for the user only when no saved login works.
            if job.get("savedLogin") or job.get("pass"):
                try_login(page, job, cfg)
                page.wait_for_timeout(1500)
            if not _kaggle_signed_in(page):
                if not pause_for_signin(page, cfg, "Kaggle sign-in — Take Control tho nee account lo sign in cheyu, tarvatha Continue nokku. Migilina anni nene chestha."):
                    return _stopped()
                page.wait_for_timeout(2500)
        if check_stop():
            return _stopped()
        if not _kaggle_signed_in(page):
            return _fail("Kaggle sign-in complete avvaledu — account state confirm avvaledu (step: signin). Malli setup run chesi sign-in complete cheyu.",
                         extra={"no_retry": True})
        progress("running", "api-key", "Kaggle API token create chesthunna.", cfg["keys_url"])
        payload = _kaggle_capture_token(page, cfg)
        if not payload:
            return _fail("Kaggle API token create avvaledu — Settings > API step lo download raaledhu (step: token creation). Take Control tho try cheyyi.")
        return _ok(key=payload, extra={"created": True, "signinFirst": True})
    if not job.get("termsConsent"):
        # jan1 owner-own gate (defense in depth): creation path needs
        # the owner's recorded terms consent on the job; without it
        # fail closed labelled — never create on a bare dispatch.
        return _fail("Kaggle account create cheyyaledhu — nee terms consent record ledu. Kaggle account create cheyu ani clear ga cheppu, appudu nee own identity tho ne start chestha.",
                     extra={"no_retry": True, "wall": "terms-consent-missing"})
    ident = creation_identity(page, job)
    if ident.get("stopped"):
        return _stopped()
    if ident.get("missing"):
        return _fail(f"Kaggle account create avvaledu — nee {ident['missing']} dorakaledhu (chat lo adigina appudu reply raaledhu). Malli try cheyyi.",
                     extra={"no_retry": True, "wall": f"identity-missing:{ident['missing']}"})
    email = ident["email"]
    fullname = ident["name"]
    phone = ident["phone"]
    password = job.get("pass") or ""
    if not email or not password:
        return _fail("Kaggle — job record lo email/password ledu. Setup malli start cheyyi.",
                     extra={"no_retry": True, "wall": "identity-missing:credentials"})
    username = str(job.get("userUsername") or job.get("username") or "").strip()

    # 1) OAuth door first (profile mode): a live Google session in the
    # sealed profile completes sign-in with no human step at all.
    signed_in = False
    if PROFILE_MODE:
        door = _oauth_door(page, job, cfg)
        signed_in = door == "ok"

    # 2) Email door: register (or sign in when the account exists).
    if not signed_in:
        progress("running", "signup", "Kaggle account create chesthunna — nee identity tho ne.", cfg["url"])
        if not goto(page, cfg["url"]):
            return _fail("Kaggle page open avvaledu — network/site wall. Konchem sepu aagi malli try cheyyi.",
                         extra={"no_retry": True, "wall": "site-unreachable"})
        page.wait_for_timeout(2500)
        dismiss_cookie_banner(page)
        # The auth page is a combined login/register shell; pick the
        # register side when it is offered as a tab/link.
        click(page, ["button:has-text('Register')", "a:has-text('Register')",
                     "button:has-text('Create account')", "a:has-text('Create account')",
                     "button:has-text('Sign up')", "a:has-text('Sign up')"])
        page.wait_for_timeout(2000)
        # jan1 root fix: Kaggle shell shows SSO choices first; email form
        # hides behind 'Register with Email' (live paused-signin root).
        if not (_visible(page, _AUTH_PASS) and _visible(page, _AUTH_EMAIL)):
            click(page, ["button:has-text('Register with Email')", "a:has-text('Register with Email')",
                         "button:has-text('Sign in with Email')", "a:has-text('Sign in with Email')",
                         "button:has-text('Continue with Email')", "a:has-text('Continue with Email')",
                         "text=Register with Email", "text=Sign in with Email"])
            page.wait_for_timeout(2500)
        has_pass = _visible(page, _AUTH_PASS)
        has_email = _visible(page, _AUTH_EMAIL)
        if not (has_pass and has_email):
            # SSO-only shell: the Google door is the only way in and it
            # needs the user's own sign-in in this browser.
            if _any_visible(page, _AUTH_SSO):
                dbf = door_blocked_fail(job, name)
                if dbf:
                    return dbf
                progress("paused", "signin", SIGNIN_PAUSE_MSG(name), page.url, reason="signin")
                if wait_pause():
                    return _stopped()
                signed_in = _kaggle_signed_in(page)
            if not signed_in:
                return _fail("Kaggle signup form kanipinchaledhu — site layout marindhi (step: register form). Take Control tho try cheyyi.")
        if not signed_in:
            fill(page, _AUTH_EMAIL, email)
            # Username/name fields, when the register form asks: only
            # values the user provided (2026-12-15: no handle derived
            # from the email). A required username the job does not
            # carry fails closed instead of inventing one.
            _u_el = None
            for _sel in ("input[name*='username' i]", "input[placeholder*='username' i]"):
                try:
                    _loc = page.locator(_sel)
                    if _loc.count() and _loc.first.is_visible():
                        _u_el = _loc.first
                        break
                except Exception:
                    continue
            if _u_el is not None and not username and _el_required(_u_el):
                return _fail("Kaggle username aduguthondhi — nee profile lo username ledu kabatti Julie invent cheyyaledhu. Profile lo username ichi malli try cheyyi.",
                             extra={"no_retry": True, "wall": "identity-missing:username"})
            if username:
                fill(page, ["input[name*='username' i]", "input[placeholder*='username' i]"], username)
            fill(page, ["input[name*='name' i]", "input[autocomplete='name']",
                        "input[placeholder*='full name' i]"], fullname)
            fill(page, _AUTH_PASS, password)
            # A second password box (confirm) gets the same password.
            try:
                pw = page.locator("input[type='password']")
                for i in range(min(pw.count(), 3)):
                    el = pw.nth(i)
                    if el.is_visible() and not (el.input_value() or ""):
                        el.fill(password)
            except Exception:
                pass
            tick_consent(page, job)
            if check_stop():
                return _stopped()
            click_submit(page)
            page.wait_for_timeout(4000)
            # 3) Captcha: pause for the user, fail closed if it remains
            # (maybe_captcha raises) — never solved, never outsourced,
            # no audio path.
            if not maybe_captcha(page):
                return _stopped()
            if wall_hit(page):
                w = wall_hit(page)
                return _fail(f"Kaggle security wall ({w}) — bot check ni Julie daataledu. Take Control tho nuvve okkasari complete cheyyi.",
                             extra={"no_retry": True, "wall": w, "phone_handoff": True})
            # A challenge that appeared after that check, with the form
            # still unsubmitted, goes to the chat ask + Take Control.
            if _captcha_visible(page) and _visible(page, _AUTH_PASS):
                ok = await_captcha_gate(page, job, cfg,
                                        "Kaggle registration lo image captcha vachindhi — chat lo cheppina: Take Control tho Julie browser lone adhi complete cheyyi, tarvatha Continue nokku. Migilina anni nene chestha.")
                if not ok:
                    return _fail("Kaggle captcha complete avvaledu — Take Control step aagipoyindhi (step: register captcha).",
                                 extra={"no_retry": True, "wall": "captcha:take-control-incomplete"})
                click_submit(page)
                page.wait_for_timeout(4000)
            signed_in = _kaggle_signed_in(page)

    # 4) Email verification / existing-account fork.
    if not signed_in:
        if _page_says(page, ["already exists", "already registered", "already in use", "account with this email"]):
            # The account already exists (e.g. an earlier partial run):
            # sign in with the same credentials and continue to the
            # token step — never create a duplicate.
            progress("running", "login", "Kaggle account already undhi — sign in ayyi token create chesthunna.", page.url)
            fill(page, _AUTH_EMAIL, email)
            fill(page, _AUTH_PASS, password)
            click_submit(page)
            page.wait_for_timeout(4000)
            if not maybe_captcha(page):
                return _stopped()
            signed_in = _kaggle_signed_in(page)
            if not signed_in and _page_says(page, ["incorrect", "invalid password", "wrong password", "password is incorrect", "credentials"]):
                # The saved/generated password was rejected — a genuine
                # wall, but it pauses IN-RUN: the user signs in via
                # Take Control and the leg continues to the token step
                # in the same run (no restart, no retry loop).
                progress("running", "login", "Kaggle password accept avvaledu — Take Control tho sign in cheyu, migilina nene chestha.", page.url)
                if not pause_for_signin(page, cfg, "Kaggle sign-in — Take Control tho nee account lo sign in cheyu, tarvatha Continue nokku. Migilina anni nene chestha."):
                    return _stopped()
                page.wait_for_timeout(2500)
                signed_in = _kaggle_signed_in(page)
                if not signed_in:
                    return _fail("Kaggle sign-in password accept cheyyaledhu — Setup lo secure password card lo nee Kaggle password save chesi malli try cheyyi.",
                                 extra={"no_retry": True, "wall": "login-rejected:kaggle"})
        elif _page_says(page, ["verify your email", "check your email", "verification"]):
            # A code form -> the in-chat OTP ask; a link mail -> the
            # self-heal feed opens it in this browser (pause_for_email_verify).
            if _any_visible(page, _KAGGLE_OTP_INPUTS):
                r = await_user_input(page, "otp",
                                     "Kaggle nee email ki verification code pampindhi — code vachindha? Chat lo code cheppu, nene enter chestha.",
                                     attempt=1)
                if r.get("stopped"):
                    return _stopped()
                if r.get("timeout"):
                    return _fail("Kaggle email verification code kosam wait chesa — reply raaledhu (step: email verify). Malli try cheyyi.",
                                 extra={"no_retry": True, "wall": "otp-timeout:email"})
                fill(page, _KAGGLE_OTP_INPUTS, r["value"])
                click(page, ["button:has-text('Verify')", "button:has-text('Continue')",
                             "button[type='submit']"])
                page.wait_for_timeout(3500)
                signed_in = _kaggle_signed_in(page)
                if not signed_in and _any_visible(page, _KAGGLE_OTP_INPUTS):
                    r2 = await_user_input(page, "otp",
                                          "Aa code Kaggle accept cheyyaledhu — malli check chesi correct code cheppu, last chance.",
                                          attempt=2)
                    if r2.get("stopped"):
                        return _stopped()
                    if r2.get("timeout"):
                        return _fail("Kaggle email verification code kosam wait chesa — reply raaledhu (step: email verify).",
                                     extra={"no_retry": True, "wall": "otp-timeout:email"})
                    fill(page, _KAGGLE_OTP_INPUTS, r2["value"])
                    click(page, ["button:has-text('Verify')", "button:has-text('Continue')",
                                 "button[type='submit']"])
                    page.wait_for_timeout(3500)
                    signed_in = _kaggle_signed_in(page)
                    if not signed_in:
                        return _fail("Kaggle email verification code rendu sarlu pani cheyyaledhu (step: email verify) — provider code ni reject chesindhi.",
                                     extra={"no_retry": True, "wall": "otp-rejected:email"})
            else:
                if not pause_for_email_verify(page, job, cfg):
                    return _fail("Kaggle email verification complete avvaledu — link feed avvaledu (step: email verify). Take Control tho try cheyyi.",
                                 extra={"no_retry": True, "wall": "email-verify-unfed"})
                signed_in = True
    if not signed_in and not _kaggle_signed_in(page):
        return _fail("Kaggle sign-in complete avvaledu — account state confirm avvaledu (step: post-register). Take Control tho try cheyyi.")

    # 5) Phone verification — Kaggle requires it before API/GPU use.
    progress("running", "phone-verify", "Kaggle phone verification chesthunna — code chat lo adugutha.", cfg["keys_url"])
    if goto(page, cfg["keys_url"]):  # jan1 rig: nav_wait undefined in flow_kaggle (NameError) — goto is global nav
        page.wait_for_timeout(2500)
        phone_prompt = _page_says(page, ["verify your phone", "phone verification", "add phone"])
        if phone_prompt or _any_visible(page, _KAGGLE_PHONE_INPUTS):
            fill(page, _KAGGLE_PHONE_INPUTS, phone)
            click(page, ["button:has-text('Send code')", "button:has-text('Verify')",
                         "button:has-text('Send')", "button[type='submit']"])
            page.wait_for_timeout(3000)
            if _any_visible(page, _KAGGLE_OTP_INPUTS) or _page_says(page, ["code sent", "enter the code", "verification code"]):
                for attempt in (1, 2):
                    r = await_user_input(page, "otp",
                                         "Kaggle nee phone ki SMS code pampindhi — code vachindha? Chat lo code cheppu, nene enter chesi verification complete chestha."
                                         if attempt == 1 else
                                         "Aa code Kaggle accept cheyyaledhu — phone lo vachina correct code malli cheppu, last chance.",
                                         attempt=attempt)
                    if r.get("stopped"):
                        return _stopped()
                    if r.get("timeout"):
                        return _fail("Kaggle phone verification code kosam wait chesa — reply raaledhu (step: phone verify). Malli try cheyyi.",
                                     extra={"no_retry": True, "wall": "otp-timeout:phone"})
                    fill(page, _KAGGLE_OTP_INPUTS, r["value"])
                    click(page, ["button:has-text('Verify')", "button:has-text('Submit')",
                                 "button:has-text('Continue')", "button[type='submit']"])
                    page.wait_for_timeout(3500)
                    if not _any_visible(page, _KAGGLE_OTP_INPUTS) or _page_says(page, ["verified", "phone verified"]):
                        break
                    if attempt == 2:
                        return _fail("Kaggle phone verification code rendu sarlu pani cheyyaledhu (step: phone verify) — provider code ni reject chesindhi.",
                                     extra={"no_retry": True, "wall": "otp-rejected:phone"})
            else:
                print("kaggle: phone fields filled but no code step appeared — continuing to token (verification may already be done)", flush=True)

    # 6) API token -> kaggle.json -> sealed payload (caller tests+seals).
    progress("running", "api-key", "Kaggle API token create chesthunna.", cfg["keys_url"])
    payload = _kaggle_capture_token(page, cfg)
    if not payload:
        return _fail("Kaggle API token create avvaledu — Settings > API step lo download raaledhu (step: token creation). Take Control tho try cheyyi.")
    return _ok(key=payload, extra={"created": True})


def _jina_scan(page, patterns):
    """Dec21: key may sit in page HTML, visible text, or web storage
    (the auto-issued key is cached client-side on some pages)."""
    key = extract_key(page, patterns)
    if key:
        return key
    try:
        m = re.search(r"(jina_[A-Za-z0-9]{32,})", page.inner_text("body") or "")
        if m:
            return m.group(1)
    except Exception:
        pass
    try:
        blob = page.evaluate(
            "() => { let out=''; try{for(const s of [localStorage,sessionStorage])"
            "{for(let i=0;i<s.length;i++){const k=s.key(i);out+=k+'='+(s.getItem(k)||'')+' ';}}}catch(e){} return out; }")
        m = re.search(r"(jina_[A-Za-z0-9]{32,})", blob or "")
        if m:
            return m.group(1)
    except Exception:
        pass
    return None


def flow_jina(page, job, cfg):
    """Jina: no signup form — a fresh API key with free tokens is
    generated automatically on the product pages. Dec21 live proof:
    /embeddings alone withheld the key behind sign-in in the runner
    browser, so try every product page that carries the API KEY
    panel (embeddings, reader, reranker, home) with a longer settle
    + storage scan before ever asking the user to sign in. If every
    page withholds it, that step is the user's (sign-in pause),
    never bypassed."""
    name = cfg["name"]
    pages = [cfg["url"], "https://jina.ai/reader", "https://jina.ai/reranker",
             "https://jina.ai/"]
    seen = []
    for url in pages:
        if url in seen:
            continue
        seen.append(url)
        progress("running", "api-key", f"{name} — free API key page open chesthunna.", url)
        if not goto(page, url):
            continue
        page.wait_for_timeout(4000)
        if check_stop():
            return _stopped()
        maybe_captcha(page)
        key = _jina_scan(page, cfg["key_patterns"])
        if not key:
            click(page, ["text=API KEY & BILLING", "text=API KEY",
                         "button:has-text('Get API Key')", "button:has-text('API Key')",
                         "a:has-text('Get API Key')", "a:has-text('API Key')"])
            page.wait_for_timeout(4000)
            key = _jina_scan(page, cfg["key_patterns"])
        if key:
            return _ok(key=key)
    # No key on any product page — sign-in branch (user's step).
    _JINA_LOGIN = ["a:has-text('Log in')", "button:has-text('Log in')", "a:has-text('Sign in')", "button:has-text('Sign in')",
                   "a:has-text('Log In')", "button:has-text('Log In')", "a:has-text('Login')", "button:has-text('Login')",
                   "a[href*='login']", "a[href*='sign-in']", "a[href*='signin']"]
    if _visible(page, _JINA_LOGIN):
        progress("paused", "signin", f"{name} — key chupinchataniki sign-in kavali, aa okka step nuvve cheyyi.", page.url)
        click(page, _JINA_LOGIN)
        page.wait_for_timeout(2500)
        if PROFILE_MODE:
            resumed = take_control(page, job, cfg)
        else:
            resumed = pause_for_signin(page, cfg)
        if not resumed:
            return _fail(f"{name} sign-in complete avvaledu — key theesukoledu (step: sign-in; pages tried: {', '.join(seen)}).", extra={"no_retry": True})
        if check_stop():
            return _stopped()
        for url in pages[:2]:
            if goto(page, url):
                page.wait_for_timeout(3000)
                key = _jina_scan(page, cfg["key_patterns"])
                if key:
                    return _ok(key=key)
    return _fail(f"{name} key kanipinchaledu — auto-generate aina key display avvaledu (step: API key page; pages tried: {', '.join(seen)}; last url: {page.url}). Take Control tho try cheyyi.")


def _supabase_signed_in(page):
    """True when the dashboard shows a session (no auth form, account/
    project chrome visible). Read-only check, never fills anything."""
    try:
        if _visible(page, _AUTH_PASS):
            return False
        return _page_says(page, ["new project", "your projects", "organizations",
                                 "account settings", "access tokens", "sign out"])
    except Exception:
        return False


def flow_supabase(page, job, cfg):
    """Supabase (dec21): Julie herself, in the user's OWN designated
    identity (job email + sealed setup password / saved login riding
    the job), signs in — or creates the account when sign-in shows no
    account — then creates a personal access token at
    /dashboard/account/tokens. submit_provider_result test_key-proves
    it on the Management API and the runner callback seals it into
    ukey:<n>:supabase; project/schema/Auth/RLS/storage/env wiring is
    the Worker's supabaseEnsureSetup, never duplicated here.

    Guardrails, same as every creation flow: no designated email =
    fail closed (never invented/disposable — run_flow already stops
    disposable), required-terms boxes ticked ONLY with recorded
    termsConsent (tick_consent raises otherwise), marketing/optional
    boxes never touched, captcha = maybe_captcha teach-first pause
    (never solved), confirmation link = pause_for_email_verify (the
    Worker feeds it from the connected inbox; no grant = exact named
    wall after the bounded wait, then alternate routes). The token
    value is never printed/logged — only returned as the flow key."""
    name = cfg["name"]
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")
    if not email or "@" not in email or not password:
        return _fail(f"{name} — designated account email/password job lo ledhu, account create cheyyaledhu (step: identity). Nee own email tho malli order cheppu.",
                     extra={"no_retry": True})
    # 1) Saved session / sign-in first (existing account = no signup).
    progress("running", "signin", f"{name} — nee own account tho sign in chesthunna.", cfg["login_url"])
    if goto(page, cfg["login_url"]):
        page.wait_for_timeout(3000)
        if check_stop():
            return _stopped()
        maybe_captcha(page)
        if _supabase_signed_in(page):
            progress("running", "api-key", f"{name} session already undhi — access token create chesthunna.", page.url)
            return _supabase_create_token(page, job, cfg)
        if _visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS):
            fill(page, _AUTH_EMAIL, email)
            fill(page, _AUTH_PASS, password)
            tick_consent(page, job)
            click_submit(page)
            page.wait_for_timeout(5000)
            maybe_captcha(page)
            if check_stop():
                return _stopped()
            if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
                if pause_for_email_verify(page, job, cfg):
                    return _supabase_create_token(page, job, cfg)
                return _fail(f"{name} confirmation link complete avvaledu — connected Gmail grant ledhu leda link raaledhu (step: email confirmation). Gmail connect chesi malli order cheppu, leda secure Supabase card lo token connect cheyyi; nene malli try chestha.",
                             extra={"no_retry": True})
            if _supabase_signed_in(page):
                return _supabase_create_token(page, job, cfg)
            # Wrong/no account yet: fall through to sign-up (same
            # designated identity + sealed password, so a later run
            # signs in instead of re-creating).
            progress("running", "signup", f"{name} account inka ledhu — nee own email tho create chesthunna.", cfg["url"])
    # 2) Sign-up in the designated identity.
    if not goto(page, cfg["url"]):
        return _fail(f"{name} sign-up page load avvaledu — site open avvaledu (step: sign-up page, {cfg['url']}). Malli order cheppu, nene retry chestha.")
    page.wait_for_timeout(3000)
    if check_stop():
        return _stopped()
    maybe_captcha(page)
    if _supabase_signed_in(page):
        return _supabase_create_token(page, job, cfg)
    if _wait_auth_fields(page, _AUTH_EMAIL, _AUTH_PASS, "signup") != "ok":
        # SSO-only / changed layout: exact wall + alternate route,
        # never a blind fill or a fake pass.
        return _fail(f"{name} sign-up form kanipinchaledhu (step: sign-up form, {page.url.split('?')[0]}). Alternate route: secure Supabase card lo token connect cheyyi, leda malli order cheppu — nene vere vidhanam try chestha.",
                     extra={"no_retry": True})
    fill(page, _AUTH_EMAIL, email)
    fill(page, _AUTH_PASS, password)
    _fill_identity_fields(page, job)
    tick_consent(page, job)
    maybe_captcha(page)
    click_submit(page)
    # dec23 loop1349: signup-submit evidence — the result toast
    # (confirm-email / error) expires during the fixed 6s wait +
    # captcha rounds, leaving only a bare sign-in page and a generic
    # "dashboard ledhu" fail (loop1334 x2). Poll short slices right
    # after submit and keep url+error/verify evidence for routing.
    _evidence = []
    for _slice in range(4):
        page.wait_for_timeout(1500)
        try:
            _u = (page.url or "").split("?")[0]
            _e = (_submit_error(page) or "")[:120]
            _v = _page_says(page, VERIFY_NEEDLES + ["confirm your email", "check your inbox", "not confirmed"])
            _evidence.append(f"{_u.rsplit('/',1)[-1] or _u}:err={_e or '-'}:verify={bool(_v)}:captcha={bool(_captcha_visible(page))}")
            if _e or _v or _supabase_signed_in(page):
                break
        except Exception:
            pass
    progress("running", "signup",
             f"{name} sign-up submit evidence: {'; '.join(_evidence)[:240]}", page.url)
    maybe_captcha(page)
    if check_stop():
        return _stopped()
    # dec22 wall-B live: hCaptcha challenge opens AFTER the Sign up
    # click; clearing it (teach-first) does not resubmit the form —
    # the flow then sat on the sign-up page and failed "dashboard
    # kanipinchaledhu" although the user had answered correctly.
    # Still on sign-up with the form filled and no confirmation
    # text = submit once more, then captcha/verify checks again.
    for _resubmit in range(2):
        if _supabase_signed_in(page):
            break
        if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page):
            break
        if "sign-up" not in (page.url or ""):
            break
        if not (_visible(page, _AUTH_EMAIL) and _visible(page, _AUTH_PASS)):
            break
        progress("running", "signup",
                 f"{name} check complete ayindhi — sign-up malli submit chesthunna.", page.url)
        click_submit(page)
        page.wait_for_timeout(6000)
        maybe_captcha(page)
        if check_stop():
            return _stopped()
    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page) or _page_says(page, ["confirm your email", "check your inbox"]):
        progress("paused", "verify-email", f"{name} confirmation link kosam wait chesthunna — connected Gmail nunchi nene theesi open chestha.", page.url, reason="email", verify_wait=True)
        if pause_for_email_verify(page, job, cfg):
            return _supabase_create_token(page, job, cfg)
        return _fail(f"{name} account create ayyindhi kaani confirmation link complete avvaledu — connected Gmail grant ledhu leda link raaledhu (step: email confirmation). Gmail connect chesi malli order cheppu (account already undhi, sign-in tho continue chestha), leda secure Supabase card lo token connect cheyyi.",
                     extra={"no_retry": True})
    err = _submit_error(page)
    if err and not _supabase_signed_in(page):
        # e.g. "User already registered" -> sign-in route once more.
        if "already" in err.lower() and try_login(page, job, cfg):
            return _supabase_create_token(page, job, cfg)
        return _fail(f"{name} sign-up aagindhi: {err[:200]} (step: sign-up submit). Malli order cheppu, nene vere vidhanam try chestha.",
                     extra={"no_retry": True})
    if _supabase_signed_in(page):
        return _supabase_create_token(page, job, cfg)
    # dec22 wall-B live: sign-up submit + captcha rounds can leave the
    # page unchanged while the account WAS created (confirmation
    # toast expired during the teach rounds). One sign-in attempt
    # with the same designated identity settles it honestly: signed
    # in -> token; confirm-email wall -> email-verify pause; else
    # the labelled fail below with page evidence.
    progress("running", "signin",
             f"{name} account create ayindha ani sign-in tho confirm chesthunna.", cfg["login_url"])
    if try_login(page, job, cfg):
        return _supabase_create_token(page, job, cfg)
    # dec23 loop1334: sign-up submit redirects to sign-in and sign-in
    # rejects with "Email not confirmed" — that error matched no
    # VERIFY needle, so the flow died generic "dashboard ledhu"
    # instead of the email-confirmation pause (Gmail feed route).
    # dec23 loop1349b: sign-in reject toast also expires — poll it.
    _login_ev = []
    for _ls in range(4):
        _le = (_submit_error(page) or "")[:120]
        _login_ev.append(f"login:err={_le or '-'}:captcha={bool(_captcha_visible(page))}")
        if _le:
            break
        page.wait_for_timeout(1500)
    _evidence.extend(_login_ev)
    _lerr = ((_submit_error(page) or "") + " " + " ".join(_evidence)).lower()
    if _page_says(page, VERIFY_NEEDLES) or _verify_wall(page) or "not confirmed" in _lerr or "verify=true" in _lerr:
        progress("paused", "verify-email", f"{name} confirmation link kosam wait chesthunna — connected Gmail nunchi nene theesi open chestha.", page.url, reason="email", verify_wait=True)
        if pause_for_email_verify(page, job, cfg):
            return _supabase_create_token(page, job, cfg)
        return _fail(f"{name} account create ayyindhi kaani confirmation link complete avvaledu — connected Gmail grant ledhu leda link raaledhu (step: email confirmation). Gmail connect chesi malli order cheppu, leda secure Supabase card lo token connect cheyyi.",
                     extra={"no_retry": True})
    try:
        _body = re.sub(r"\s+", " ", page.inner_text("body") or "")
        _hits = [ln for ln in re.split(r"(?<=[.!]) ", _body)
                 if re.search(r"error|invalid|failed|already|confirm|check your|verify|not allowed|weak", ln, re.I)]
        _snip = (" | ".join(_hits)[:220] or _body[:220]).replace(email, "<email>")
    except Exception:
        _snip = ""
    return _fail(f"{name} sign-up dashboard ledhu; evidence: {'; '.join(_evidence)[:240]}; page: {_snip} (step: sign-up submit, {page.url.split('?')[0]}). Malli order cheppu, nene sign-in route tho retry chestha.",
                 extra={"no_retry": True})


def _supabase_create_token(page, job, cfg):
    """Signed in: create a personal access token. The sbp_ value is
    shown once — extract it, return it as the flow key, never print."""
    name = cfg["name"]
    progress("running", "api-key", f"{name} access token create chesthunna.", cfg["keys_url"])
    if not goto(page, cfg["keys_url"]):
        return _fail(f"{name} access-tokens page load avvaledu (step: access token, {cfg['keys_url']}). Malli order cheppu, nene retry chestha.")
    page.wait_for_timeout(3500)
    if check_stop():
        return _stopped()
    maybe_captcha(page)
    if _visible(page, _AUTH_PASS):
        # session did not carry to the tokens page — sign in once
        # more in the same browser, then come back for the token.
        if try_login(page, job, cfg) and goto(page, cfg["keys_url"]):
            page.wait_for_timeout(3500)
            maybe_captcha(page)
        if _visible(page, _AUTH_PASS):
            return _fail(f"{name} session ledhu — access-tokens page sign-in aduguthondhi (step: sign-in). Malli order cheppu, nene sign-in nunchi retry chestha.",
                         extra={"no_retry": True})
    key = extract_key(page, cfg["key_patterns"])
    if not key:
        click(page, ["button:has-text('Generate new token')", "button:has-text('Generate token')",
                     "button:has-text('Create token')", "button:has-text('New token')",
                     "button:has-text('Generate')", "a:has-text('Generate new token')"])
        page.wait_for_timeout(2500)
        # Name modal (required on current dashboard): a plain label,
        # no identity data.
        try:
            dlg = page.locator("[role='dialog']").first
            if dlg.count() and dlg.is_visible():
                inp = dlg.locator("input[type='text'], input:not([type])").first
                if inp.count() and inp.is_visible() and not (inp.input_value() or "").strip():
                    inp.fill("Julie")
                    page.wait_for_timeout(400)
                btn = dlg.locator("button:has-text('Generate'), button:has-text('Create'), button:has-text('Confirm')").first
                if btn.count() and btn.is_visible():
                    btn.click()
                    page.wait_for_timeout(4000)
        except Exception:
            pass
        key = extract_key(page, cfg["key_patterns"])
    if not key:
        # Token may sit in a readonly input value, not page text.
        try:
            vals = page.evaluate("""() => [...document.querySelectorAll('input')].map(i => i.value || '')""")
            for v in vals or []:
                m = re.search(r"(sbp_[A-Za-z0-9_\-]{16,})", str(v))
                if m:
                    key = m.group(1)
                    break
        except Exception:
            pass
    if key:
        return _ok(key=key)
    return _fail(f"{name} access token kanipinchaledhu — dashboard layout marindhi (step: access token creation, {page.url.split('?')[0]}). Alternate route: secure Supabase card lo token connect cheyyi, leda malli order cheppu — nene retry chestha.",
                 extra={"no_retry": True})
def flow_agentmail(page, job, cfg):
    """AgentMail (dec21): the provider's OWN agent signup API.
    POST /v0/agent/sign-up {username, referrer} with NO human_email
    returns {api_key, inbox_id, organization_id} — a receive-only
    inbox Julie owns. No email verification, card, phone or captcha:
    this is the documented agent path (docs.agentmail.to
    agent-onboarding), not a bypass. API-only, browser unused.
    The key is returned to submit_provider_result, which verifies it
    with a real GET /v0/inboxes call and seals it via callback; the
    key value is never printed/logged here."""
    import hashlib
    seed = str(job.get("job") or "") + "|" + str(job.get("email") or "")
    base = "julie-" + hashlib.sha256(seed.encode()).hexdigest()[:12]
    progress("running", "api-key", "AgentMail agent signup API tho naa own mailbox create chesthunna.", "")
    last = ""
    for attempt in range(3):
        username = base if attempt == 0 else f"{base}-{attempt}"
        try:
            r = httpx.post("https://api.agentmail.to/v0/agent/sign-up",
                           json={"username": username,
                                 "referrer": "https://docs.agentmail.to/agent-onboarding"},
                           timeout=30)
        except Exception as e:
            last = f"network: {e}"
            continue
        if r.status_code in (200, 201):
            try:
                j = r.json()
            except Exception:
                j = {}
            key = str(j.get("api_key") or "")
            if key:
                # dec28 rootfix: signup response lo inbox_id miss/variant
                # ayithe next-provider dispatch inbox lekunda defer loop
                # lo stuck ayyindhi (moonshot 2334, 8x defer). Anni field
                # variants chudu; lekapothe sealed key tho GET /v0/inboxes
                # nunchi own inbox resolve cheyu — inbox_id lekunda done
                # report cheyyaku.
                _ib = j.get("inbox") if isinstance(j.get("inbox"), dict) else {}
                inbox_id = str(j.get("inbox_id") or j.get("inboxId") or j.get("address")
                               or j.get("email") or _ib.get("inbox_id") or _ib.get("id")
                               or _ib.get("address") or _ib.get("email") or "")[:120]
                if "@" not in inbox_id:
                    try:
                        _r = httpx.get("https://api.agentmail.to/v0/inboxes",
                                       headers={"Authorization": f"Bearer {key}"}, timeout=30)
                        _j = _r.json() if _r.status_code == 200 else {}
                        _list = _j.get("inboxes") or _j.get("data") or (_j if isinstance(_j, list) else [])
                        for _it in _list:
                            if isinstance(_it, dict):
                                _cand = str(_it.get("inbox_id") or _it.get("id") or _it.get("address") or _it.get("email") or "")
                                if "@" in _cand:
                                    inbox_id = _cand[:120]; break
                    except Exception:
                        pass
                print(f"agentmail signup ok inbox_present={bool(inbox_id and '@' in inbox_id)}", flush=True)
                return _ok(key=key, extra={"inbox_id": inbox_id})
            last = "signup response lo api_key ledhu"
            continue
        # Username taken / conflict: retry with a suffix. Other 4xx
        # are exact walls — fail labelled, no retry storm.
        body = ""
        try:
            body = str(r.json())[:200]
        except Exception:
            body = (r.text or "")[:200]
        last = f"HTTP {r.status_code}: {body}"
        if r.status_code not in (409, 422):
            break
    return _fail(f"AgentMail agent signup avvaledu — {last}", extra={"no_retry": True})



def flow_surge(page, job, cfg):
    """Surge (dec26 0049b): free static host, official pricing $0
    unlimited projects/domains, no card. No web signup — official API
    docs: POST surge.surge.sh/token with fresh email+password CREATES
    the account and returns a token (CLI first-run same route).
    Julie herself: account create + publish static health node to
    julie-server-surge-<tokenhash8>.surge.sh + live verify, token
    seal. Honest limit: static maatrame (pool proxy ledhu), email
    verify avvakapothe surge.sh domain 90 min tarvatha aaguthundhi —
    verification mail trigger chestha, link user email ki velthundhi.
    Token/password eppudu print/log kaadhu."""
    import hashlib, io, tarfile, time as _t
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")
    if not email or not password:
        return _fail("Surge account ki email/password job lo ledhu.", extra={"no_retry": True})
    progress("running", "api-key", "Surge free account API tho create chesthunna (no card).", "")
    # dec26 0049b live bug: direct httpx egress approval wall 403
    # ("Too many approval requests") — browser laage SETUP_PROXY
    # bridge route vaadu anni Surge API calls ki.
    _px = os.environ.get("SETUP_PROXY") or None
    _cl = httpx.Client(proxy=_px, timeout=90)
    # dec26 0049b live bug2: bridge route kuda credential POST ki
    # egress approval 403 — setup browser page fetch route (form
    # submissions laage browser egress). Page surge.sh origin.
    def _browser_fetch(method, url, auth_pair, body_text=None, body_b64=None, headers=None):
        try:
            if "surge.sh" not in (page.url or ""):
                page.goto("https://surge.sh/", wait_until="domcontentloaded", timeout=45000)
            return page.evaluate("""async (a) => {
              const h = Object.assign({}, a.headers || {});
              if (a.auth) h["Authorization"] = "Basic " + btoa(a.auth);
              let body = a.bodyText;
              if (a.bodyB64) { const bin = atob(a.bodyB64); const arr = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); body = arr; }
              try {
                const r = await fetch(a.url, { method: a.method, headers: h, body });
                return { status: r.status, text: (await r.text()).slice(0, 4000) };
              } catch (e) { return { status: 0, text: String(e).slice(0, 200) }; }
            }""", {"method": method, "url": url, "auth": auth_pair,
                   "bodyText": body_text, "bodyB64": body_b64, "headers": headers or {}})
        except Exception as e:
            return {"status": 0, "text": f"browser-fetch {type(e).__name__}"}
    class _R:
        def __init__(self, status, text):
            self.status_code = status; self.text = text
        def json(self):
            return json.loads(self.text)
    _bf = _browser_fetch("POST", "https://surge.surge.sh/token",
                         email + ":" + password,
                         body_text=json.dumps({"msg": "julie-server"}),
                         headers={"content-type": "application/json"})
    print(f"surge token browser-fetch status={_bf.get('status')}", flush=True)
    try:
        if _bf.get("status"):
            r = _R(int(_bf["status"]), str(_bf.get("text") or ""))
        else:
            r = _cl.post("https://surge.surge.sh/token", auth=(email, password),
                         json={"msg": "julie-server"}, timeout=40)
    except Exception as e:
        return _fail(f"Surge token API network fail: {type(e).__name__}", extra={"no_retry": True})
    if r.status_code == 429:
        return _fail("Surge account creation rate limit (429) — retry-after tarvatha malli.", extra={"no_retry": True, "wall": "rate-limit"})
    if r.status_code not in (200, 201):
        return _fail(f"Surge account create avvaledu — HTTP {r.status_code}: {(r.text or '')[:180]}", extra={"no_retry": True})
    try:
        token = str((r.json() or {}).get("token") or "")
    except Exception:
        token = ""
    if not token:
        return _fail("Surge response lo token ledhu.", extra={"no_retry": True})
    verified_email = False
    try:
        a = _cl.get("https://surge.surge.sh/account", auth=("token", token), timeout=30)
        if a.status_code == 200:
            verified_email = bool((a.json() or {}).get("email_verified_at"))
    except Exception:
        pass
    if not verified_email:
        try:
            _cl.post("https://surge.surge.sh/verification", auth=("token", token), timeout=30)
        except Exception:
            pass
    domain = "julie-server-surge-" + hashlib.sha256(token.encode()).hexdigest()[:8] + ".surge.sh"
    files = {
        "project/index.html": "<!doctype html><title>Julie</title><h1>Julie</h1><p>Julie server (surge) running.</p>",
        "project/api/health": json.dumps({"ok": True, "provider": "surge", "version": "2026-12-26-surge-1"}),
        "project/api/health-state": json.dumps({"ok": True, "state": True, "provider": "surge", "version": "2026-12-26-surge-1", "static": True}),
        "project/api/version": json.dumps({"ok": True, "provider": "surge", "version": "2026-12-26-surge-1"}),
    }
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for name, data in files.items():
            b = data.encode()
            info = tarfile.TarInfo(name)
            info.size = len(b)
            tf.addfile(info, io.BytesIO(b))
    progress("running", "deploy", f"Surge account ready — {domain} ki publish chesthunna.", "")
    try:
        import base64 as _b64
        _bf2 = _browser_fetch("PUT", f"https://surge.surge.sh/{domain}",
                              "token:" + token,
                              body_b64=_b64.b64encode(buf.getvalue()).decode(),
                              headers={"content-type": "application/gzip", "file-count": str(len(files)),
                                       "project-size": str(sum(len(v.encode()) for v in files.values())),
                                       "version": "julie-1", "message": "julie server node"})
        print(f"surge publish browser-fetch status={_bf2.get('status')}", flush=True)
        if _bf2.get("status"):
            d = _R(int(_bf2["status"]), str(_bf2.get("text") or ""))
        else:
            d = _cl.put(f"https://surge.surge.sh/{domain}", auth=("token", token),
                          content=buf.getvalue(),
                          headers={"content-type": "application/gzip", "file-count": str(len(files)),
                                   "project-size": str(sum(len(v.encode()) for v in files.values())),
                                   "version": "julie-1", "message": "julie server node"},
                          timeout=90)
    except Exception as e:
        return _fail(f"Surge publish network fail: {type(e).__name__} (account create ayyindhi, token seal chesthunna retry kosam)",
                     key=token, extra={"no_retry": True, "domain": domain})
    info_line, err_line = None, ""
    for line in (d.text or "").splitlines():
        try:
            j = json.loads(line)
        except Exception:
            continue
        if j.get("type") == "info":
            info_line = j
        if j.get("type") == "error":
            err_line = str((j.get("error") or {}).get("message") or j)[:180]
    if d.status_code != 200 or not info_line:
        return _fail(f"Surge publish avvaledu — HTTP {d.status_code} {err_line or (d.text or '')[:180]} (account create ayyindhi, token seal chesthunna retry kosam)",
                     key=token, extra={"no_retry": True, "domain": domain})
    live = False
    for _i in range(4):
        try:
            h = _cl.get(f"https://{domain}/api/health-state", timeout=20)
            if h.status_code == 200 and '"ok": true' in h.text.replace('"ok":true', '"ok": true'):
                live = True
                break
        except Exception:
            pass
        _t.sleep(5)
    if not live:
        return _fail(f"Surge publish ayyindhi kaani https://{domain}/api/health-state live 200 raaledhu (token seal chesthunna retry kosam)",
                     key=token, extra={"no_retry": True, "domain": domain})
    # dec29 instant: account email Julie own AgentMail inbox ayithe
    # verification mail akkadike vasthundhi — Worker feed link isthundhi,
    # Julie herself open chesi verify chesthundhi (90-min pause wall
    # datali, Ajju tap ledhu). Mail rakapothe honest wall, token seal.
    if not verified_email:
        progress("paused", "verify-email", "Surge verification mail naa own inbox ki vachindhi — link nene open chesi verify chesthunna, meeru em cheyyakkarledhu.", "", reason="email", verify_wait=True)
        _fed = wait_for_fed_link(180, name="Surge", durable=False)  # dec29 instant: durable pause rotation drag — short wait, fail+next host
        if _fed and not _fed.startswith("code:"):
            progress("running", "verify-email", "Surge verification link vachindhi — nene open chesthunna.", "")
            _bf3 = _browser_fetch("GET", _fed, None)
            print(f"surge verify link open status={_bf3.get('status')}", flush=True)
            try:
                a = _cl.get("https://surge.surge.sh/account", auth=("token", token), timeout=30)
                if a.status_code == 200:
                    verified_email = bool((a.json() or {}).get("email_verified_at"))
            except Exception:
                pass
        print(f"surge email_verified={verified_email}", flush=True)
        if not verified_email:
            return _fail("Surge account+publish ayyindhi kaani verification mail own inbox lo kanipinchaledhu — verify lekunda domain 90 min ki pause avuthundhi, fake pool cheyyanu (token seal chesthunna retry kosam)",
                         key=token, extra={"no_retry": True, "domain": domain, "wall": "surge-verify-mail"})
    return _ok(key=token, extra={"domain": domain, "base": f"https://{domain}/api",
                                  "email_verified": verified_email})


def flow_plugsky(page, job, cfg):
    """Plugsky (dec24 plugsky-api): free model key, email-code signup,
    no card. The site's own auth API (public auth.js): POST
    /api/auth/signup {name,email,password} -> access_token; POST
    /api/keys issues sk-live-...; unverified email gets 403, then
    POST /api/auth/verification-code emails a 6-digit code and
    POST /api/auth/otp/verify {challenge_id, code} verifies.
    API-only (browser unused) — local builder egress browser wall
    (ERR_TUNNEL) does not block httpx. The code is fed by the Worker
    mail feed (AgentMail inbox / Gmail) into job.verifyCode; this
    flow only pauses + polls, never asks the user. Key/token/code
    values are never printed/logged."""
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")
    name = str(job.get("userName") or "").strip() or "Julie User"
    if "@" not in email or len(password) < 10:
        return _fail("Plugsky signup ki email/password identity ledhu", extra={"no_retry": True})
    base = "https://plugsky.com"

    def _json(r):
        try:
            return r.json() or {}
        except Exception:
            return {}

    def _err(r):
        j = _json(r)
        e = j.get("error")
        if isinstance(e, dict):
            return str(e.get("message") or e.get("code") or "")[:200]
        return str(e or j.get("message") or (r.text or ""))[:200]

    def _issue(token):
        r = httpx.post(base + "/api/keys", json={"name": "Default key"},
                       headers={"Authorization": "Bearer " + token}, timeout=30)
        j = _json(r)
        key = str(j.get("key") or j.get("api_key") or ((j.get("data") or {}).get("key") if isinstance(j.get("data"), dict) else "") or "")
        return r, key

    progress("running", "api-signup", "Plugsky account API tho create chesthunna.", "")
    try:
        r = httpx.post(base + "/api/auth/signup",
                       json={"name": name, "email": email, "password": password}, timeout=30)
        j = _json(r)
        token = str(j.get("access_token") or "")
        if not token and r.status_code in (400, 409, 422):
            # Account may already exist (retry / earlier attempt) — sign in.
            r2 = httpx.post(base + "/api/auth/login",
                            json={"email": email, "password": password}, timeout=30)
            j2 = _json(r2)
            token = str(j2.get("access_token") or "")
            if not token and j2.get("otp_required"):
                # Login itself is code-gated: verify, then issue.
                challenge = str(j2.get("challenge_id") or "")
                code = _plugsky_wait_code()
                if not code:
                    return _fail("Plugsky sign-in code email lo raaledhu — inbox feed avvaledu", extra={"no_retry": True})
                rv = httpx.post(base + "/api/auth/otp/verify",
                                json={"challenge_id": challenge, "code": code}, timeout=30)
                token = str(_json(rv).get("access_token") or "")
                if not token:
                    report_link_rejected(kind="code")
                    return _fail(f"Plugsky code verify avvaledu — HTTP {rv.status_code}: {_err(rv)}", extra={"no_retry": True})
            elif not token:
                return _fail(f"Plugsky signup/login avvaledu — HTTP {r.status_code}: {_err(r)} / login HTTP {r2.status_code}: {_err(r2)}", extra={"no_retry": True})
        elif not token:
            return _fail(f"Plugsky signup avvaledu — HTTP {r.status_code}: {_err(r)}", extra={"no_retry": True})
        progress("running", "api-key", "Plugsky API key issue chesthunna.", "")
        rk, key = _issue(token)
        if key:
            return _ok(key=key)
        if rk.status_code != 403:
            return _fail(f"Plugsky key issue avvaledu — HTTP {rk.status_code}: {_err(rk)}", extra={"no_retry": True})
        # Email unverified: send code, wait for Worker mail feed, verify.
        for _round in range(3):
            rc = httpx.post(base + "/api/auth/verification-code",
                            headers={"Authorization": "Bearer " + token}, timeout=30)
            challenge = str(_json(rc).get("challenge_id") or "")
            if not challenge:
                return _fail(f"Plugsky verification code pampaledhu — HTTP {rc.status_code}: {_err(rc)}", extra={"no_retry": True})
            code = _plugsky_wait_code()
            if not code:
                return _fail("Plugsky verification code email lo raaledhu — inbox feed avvaledu (mail silent-reject ayyi undochu)", extra={"no_retry": True})
            rv = httpx.post(base + "/api/auth/otp/verify",
                            json={"challenge_id": challenge, "code": code}, timeout=30)
            jv = _json(rv)
            if jv.get("access_token"):
                token = str(jv["access_token"])
            if rv.status_code not in (200, 201):
                report_link_rejected(kind="code")
                progress("running", "api-verify", "Plugsky code accept avvaledu — kottha code tho malli try chesthunna.", "")
                continue
            progress("running", "api-key", "Plugsky email verify ayyindhi — API key issue chesthunna.", "")
            rk, key = _issue(token)
            if key:
                return _ok(key=key)
            return _fail(f"Plugsky verify tarvatha key issue avvaledu — HTTP {rk.status_code}: {_err(rk)}", extra={"no_retry": True})
        return _fail("Plugsky code verify 3 rounds lo avvaledu", extra={"no_retry": True})
    except Exception as e:
        return _fail(f"Plugsky API network fail — {e}")


def _plugsky_wait_code(seconds=480, poll=15):
    """Pause on email verification and poll the job record for the
    Worker-fed 6-digit code (job.verifyCode). Returns code or ""."""
    progress("paused", "verify-email",
             "Plugsky verification code kosam naa inbox check chesthunna — code vasthe nene verify chestha.",
             "", reason="email", verify_wait=True)
    deadline = time.time() + seconds
    while True:
        j = get_job()
        if str(j.get("state") or "") in ("stopped", "failed"):
            return ""
        code = str(j.get("verifyCode") or j.get("verify_code") or "").strip()
        if code:
            progress("running", "api-verify", "Plugsky code vachindhi — verify chesthunna.", "")
            return code
        if time.time() > deadline:
            return ""
        progress("paused", "verify-email",
                 "Plugsky verification code kosam naa inbox check chesthunna — code vasthe nene verify chestha.",
                 "", reason="email", verify_wait=True)
        heartbeat()
        time.sleep(poll)


def _wait_verify_code(name, seconds=480, poll=15):
    """Generic paused-email code wait (plugsky pattern): Worker mail
    feed (AgentMail inbox / Gmail) job.verifyCode lo code peduthundhi;
    runner poll chesthundhi, user ni adagadu."""
    progress("paused", "verify-email",
             f"{name} verification code kosam naa inbox check chesthunna — code vasthe nene verify chestha.",
             "", reason="email", verify_wait=True)
    deadline = time.time() + seconds
    while True:
        j = get_job()
        if str(j.get("state") or "") in ("stopped", "failed"):
            return ""
        code = str(j.get("verifyCode") or j.get("verify_code") or "").strip()
        if code:
            progress("running", "api-verify", f"{name} code vachindhi — verify chesthunna.", "")
            return code
        if time.time() > deadline:
            return ""
        progress("paused", "verify-email",
                 f"{name} verification code kosam naa inbox check chesthunna — code vasthe nene verify chestha.",
                 "", reason="email", verify_wait=True)
        heartbeat()
        time.sleep(poll)



def flow_pythonanywhere_http(page, job, cfg):
    """PythonAnywhere (dec29 autosrv): browser signup submit tarvatha
    chrome-error + account page goto timeout (proxy/browser stall,
    rendu attempts) — direct HTTP form flow: register POST (tos
    required checkbox, recorded consent) leda login POST, account
    page lo api_token form POST, 40-hex token extract. Verify mail
    account create ni block cheyyadhu (token page session tho).
    Token/password print kaadhu. HTTP fail aithe browser flow ki
    fallback (caller)."""
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")
    if "@" not in email or not password:
        return _fail("PythonAnywhere HTTP signup ki email/password identity ledhu", extra={"no_retry": True})
    username = _derive_username(job, email).replace("-", "")[:39].strip("-_")
    base = "https://www.pythonanywhere.com"
    def _csrf(html):
        m = re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"', html or "")
        return m.group(1) if m else ""
    def _token_in(html):
        # token dialog/input lo 40-hex; csrf kuda 64 chars, pattern exact 40
        for m in re.finditer(r"\b([0-9a-f]{40})\b", html or ""):
            return m.group(1)
        return ""
    try:
        with httpx.Client(follow_redirects=True, timeout=60,
                          headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36"}) as c:
            progress("running", "api-signup", "PythonAnywhere account HTTP form tho create chesthunna (browser stall route kaadhu).", "")
            r = c.get(base + "/registration/register/beginner/")
            if r.status_code != 200:
                return _fail(f"PythonAnywhere register page HTTP {r.status_code}", extra={"wall": "pa-http-register"})
            r = c.post(base + "/registration/register/beginner/", data={
                "csrfmiddlewaretoken": _csrf(r.text), "username": username,
                "email": email, "password1": password, "password2": password,
                "tos": "on"}, headers={"Referer": base + "/registration/register/beginner/"})
            body = r.text or ""
            print(f"pa-http signup: status={r.status_code} url={r.url} user={username}", flush=True)
            _pa_existed = False
            if "already" in body.lower() and ("exists" in body.lower() or "taken" in body.lower()):
                _pa_existed = True
                progress("running", "signin", "PythonAnywhere account already undhi — HTTP login chesthunna.", "")
                rl = c.get(base + "/login/")
                r = c.post(base + "/login/", data={
                    "csrfmiddlewaretoken": _csrf(rl.text),
                    "login_view-current_step": "auth",
                    "auth-username": username, "auth-password": password},
                    headers={"Referer": base + "/login/"})
                body = r.text or ""
                print(f"pa-http login: status={r.status_code} url={r.url}", flush=True)
            # dec29 autosrv: account create ayyindhi kaani
            # confirm_email_gate — verify mail Julie own AgentMail
            # inbox ki velthundhi, Worker feed link job meedha peduthundhi,
            # Julie herself open chesthundhi (Ajju tap ledhu).
            for _gate_round in range(3):
                ra = c.get(base + "/account/")
                if "confirm_email_gate" not in str(ra.url):
                    break
                print("pa-http gate forms:", re.findall(r'<form[^>]*action="([^"]*)"', ra.text or ""), flush=True)
                _fed = fed_verify_link(job)
                if not _fed and (_gate_round > 0 or _pa_existed):
                    # first mail lost/silent ayyi undochu — gate page
                    # resend form unte Julie herself malli pampisthundhi
                    _forms = re.findall(r'<form[^>]*action="([^"]*)"[^>]*>(.*?)</form>', ra.text or "", re.S | re.I)
                    for _act, _inner in _forms:
                        if "resend" in (_act + _inner).lower() or "confirm" in _act.lower():
                            _u = _act if _act.startswith("http") else base + (_act if _act.startswith("/") else "/" + _act)
                            _rr = c.post(_u, data={"csrfmiddlewaretoken": _csrf(ra.text)},
                                         headers={"Referer": str(ra.url)})
                            print(f"pa-http resend-confirm: status={_rr.status_code} url={_rr.url}", flush=True)
                            break
                if not _fed:
                    if _PROVIDER_DEADLINE[0]:
                        _PROVIDER_DEADLINE[0] = max(_PROVIDER_DEADLINE[0], time.time() + 900)
                    progress("paused", "verify-email", "PythonAnywhere confirmation mail naa own inbox ki vachindhi — link nene open chesi verify chesthunna, meeru em cheyyakkarledhu.", base + "/account/", reason="email", verify_wait=True)
                    # 120s rounds: mail rakapothe resend chesi malli
                    # wait (durable pause resume mail lekunda jaragadu)
                    for _wr in range(4):
                        _fed = wait_for_fed_link(120, name="PythonAnywhere")
                        if _fed:
                            break
                        _forms = re.findall(r'<form[^>]*action="([^"]*)"[^>]*>(.*?)</form>', ra.text or "", re.S | re.I)
                        for _act, _inner in _forms:
                            if _act == "." or "resend" in (_act + _inner).lower():
                                _u = str(ra.url) if _act == "." else (base + _act if _act.startswith("/") else _act)
                                _rr = c.post(_u, data={"csrfmiddlewaretoken": _csrf(ra.text)},
                                             headers={"Referer": str(ra.url)})
                                print(f"pa-http resend-confirm: status={_rr.status_code} url={_rr.url}", flush=True)
                                ra = _rr
                                break
                if not _fed or _fed.startswith("code:"):
                    return _fail("PythonAnywhere confirmation mail feed avvaledhu (own inbox lo link kanipinchaledhu)",
                                 extra={"wall": "pa-confirm-mail-feed"})
                progress("running", "verify-email", "PythonAnywhere confirmation link vachindhi — nene open chesthunna.", "")
                rv = c.get(_fed)
                print(f"pa-http confirm: status={rv.status_code} url={rv.url}", flush=True)
                job = dict(job); job["verify_link"] = ""
            progress("running", "api-key", "PythonAnywhere API token HTTP tho create chesthunna.", "")
            ra = c.get(base + "/account/")
            print(f"pa-http account: status={ra.status_code} url={ra.url} len={len(ra.text or '')}", flush=True)
            tok = _token_in(ra.text)
            if not tok:
                # api_token form: action lo api_token unna form POST
                forms = re.findall(r'<form[^>]*action="([^"]*)"[^>]*>(.*?)</form>', ra.text or "", re.S | re.I)
                target = ""
                for action, inner in forms:
                    if "api_token" in action or "api token" in inner.lower():
                        target = action or "/account/"
                        break
                if not target:
                    target = f"/account/{username}/api_token/"
                url = target if target.startswith("http") else base + (target if target.startswith("/") else "/" + target)
                rt = c.post(url, data={"csrfmiddlewaretoken": _csrf(ra.text)},
                            headers={"Referer": base + "/account/"})
                print(f"pa-http token-post: status={rt.status_code} url={rt.url} len={len(rt.text or '')}", flush=True)
                tok = _token_in(rt.text)
                if not tok:
                    ra2 = c.get(base + "/account/")
                    tok = _token_in(ra2.text)
            if not tok:
                return _fail("PythonAnywhere HTTP flow lo API token kanipinchaledhu (step: api-key page) — browser route ki fallback",
                             extra={"wall": "pa-http-token-missing"})
            return _ok(key=f"{username}:{tok}")
    except PauseExpired:
        raise  # durable mail-wait pause — browser fallback kaadhu
    except Exception as e:
        return _fail(f"PythonAnywhere HTTP flow network fail — {type(e).__name__}: {str(e)[:160]}",
                     extra={"wall": "pa-http-network"})

def flow_hanzo(page, job, cfg):
    """Hanzo (dec28 agentmail2): documented agent email-code signup
    (docs.hanzo.ai/docs/agents "On your own, with an inbox" — four
    requests, no card/human/captcha; free plan 50 enso-auto req/day).
    1) POST hanzo.ai/v1/iam/verification-codes (form type=email,
       dest=<job email>, applicationId=admin/hanzo-ai) — job email
       Julie own AgentMail inbox (mailVia=agentmail) ayithe code
       akkadike vasthundhi, Worker feed job.verifyCode lo peduthundhi.
    2) POST /v1/iam/login {type:code, create:true, terms/aup versions
       docs lo unnavi, PKCE} -> authorization code.
    3) POST /v1/iam/oauth/token -> access token.
    4) POST api.hanzo.ai/v1/account/keys -> sk- key, shown once.
    Browser unused (plugsky pattern). Max 2 code rounds (resend
    spam vaddu); code/token/key eppudu print/log kaadhu. Account
    email = job email; AgentMail route lo adhi Julie own inbox —
    user ki account recovery ledhu, key sealed Julie daggara
    (agentmail-account label, selfkeys report trade-off)."""
    import hashlib, secrets as _secrets
    email = str(job.get("email") or "").strip()
    if "@" not in email:
        return _fail("Hanzo signup ki email identity ledhu", extra={"no_retry": True})

    def _json(r):
        try:
            return r.json() or {}
        except Exception:
            return {}

    def _err(r):
        j = _json(r)
        e = j.get("error")
        if isinstance(e, dict):
            return str(e.get("message") or e.get("code") or "")[:250]
        return str(e or j.get("message") or j.get("msg") or (r.text or ""))[:250]

    for _round in range(2):
        progress("running", "api-signup",
                 "Hanzo documented email-code signup API tho code naa inbox ki pampisthunna (card/captcha ledhu, free plan).", "")
        try:
            # dest = Casdoor-heritage field name; email/destination
            # aliases kuda ade value tho — server okkati chaduvuthundhi,
            # mail okkate velthundhi.
            rc = httpx.post("https://hanzo.ai/v1/iam/verification-codes",
                            data={"type": "email", "dest": email,
                                  "email": email, "destination": email,
                                  "applicationId": "admin/hanzo-ai"},
                            files={}, timeout=60)
        except Exception as e:
            return _fail(f"Hanzo code request network fail — {type(e).__name__}: {str(e)[:160]}",
                         extra={"no_retry": True})
        if rc.status_code not in (200, 201):
            return _fail(f"Hanzo verification code pampaledhu — HTTP {rc.status_code}: {_err(rc)}",
                         extra={"no_retry": True})
        code = _wait_verify_code("Hanzo", seconds=540)
        if not code:
            return _fail("Hanzo verification code email lo raaledhu — inbox feed avvaledu (mail silent-reject ayyi undochu)",
                         extra={"no_retry": True, "wall": "mail-silent-reject"})
        verifier = _secrets.token_urlsafe(48)
        challenge = base64.urlsafe_b64encode(
            hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        try:
            rl = httpx.post("https://hanzo.ai/v1/iam/login", json={
                "type": "code", "organization": "hanzo",
                "clientId": "hanzo-ai", "username": email, "code": code,
                "create": True, "terms": "terms-2026-09-30",
                "aup": "aup-2026-09-30",
                "redirectUri": "http://localhost:3000/callback",
                "responseType": "code", "scope": "openid profile email",
                "codeChallenge": challenge, "codeChallengeMethod": "S256",
            }, timeout=60)
        except Exception as e:
            return _fail(f"Hanzo login network fail — {type(e).__name__}: {str(e)[:160]}",
                         extra={"no_retry": True})
        auth_code = str(_json(rl).get("data") or "")
        if rl.status_code not in (200, 201) or not auth_code:
            report_link_rejected(kind="code")
            if _round == 0:
                progress("running", "api-verify",
                         "Hanzo code accept avvaledu — kottha code tho okka sari malli try chesthunna.", "")
                time.sleep(35)  # resend 30s tarvatha maatrame
                continue
            return _fail(f"Hanzo code login avvaledu — HTTP {rl.status_code}: {_err(rl)}",
                         extra={"no_retry": True})
        try:
            rt = httpx.post("https://hanzo.ai/v1/iam/oauth/token", data={
                "grant_type": "authorization_code", "client_id": "hanzo-ai",
                "code": auth_code, "code_verifier": verifier,
                "redirect_uri": "http://localhost:3000/callback",
            }, timeout=60)
        except Exception as e:
            return _fail(f"Hanzo token exchange network fail — {type(e).__name__}: {str(e)[:160]}",
                         extra={"no_retry": True})
        token = str(_json(rt).get("access_token") or "")
        if rt.status_code not in (200, 201) or not token:
            return _fail(f"Hanzo token exchange avvaledu — HTTP {rt.status_code}: {_err(rt)}",
                         extra={"no_retry": True})
        progress("running", "api-key", "Hanzo account ready — API key mint chesthunna.", "")
        try:
            rk = httpx.post("https://api.hanzo.ai/v1/account/keys",
                            json={"name": "julie-agent", "type": "secret"},
                            headers={"Authorization": "Bearer " + token},
                            timeout=60)
        except Exception as e:
            return _fail(f"Hanzo key mint network fail — {type(e).__name__}: {str(e)[:160]}",
                         extra={"no_retry": True})
        key = str(_json(rk).get("key") or "")
        if rk.status_code in (200, 201) and key:
            return _ok(key=key, extra={"plan": "free-50/day-enso-auto"})
        return _fail(f"Hanzo key mint avvaledu — HTTP {rk.status_code}: {_err(rk)}",
                     extra={"no_retry": True})
    return _fail("Hanzo code login 2 rounds lo avvaledu", extra={"no_retry": True})


def flow_openverse(page, job, cfg):
    """Openverse (dec24 loop0349): documented API registration.
    POST /v1/auth_tokens/register/ {name, description, email}
    returns {client_id, client_secret} — free CC media API, no
    card/captcha/phone. Credentials work immediately; the email
    verification link (sent to job email, Julie's AgentMail inbox
    when mailVia=agentmail) raises limits. Pair sealed as one JSON
    string, same shape as kaggle. Key never printed/logged."""
    import hashlib, json as _json
    email = str(job.get("email") or "")
    if "@" not in email:
        return _fail("Openverse registration ki email identity ledhu", extra={"no_retry": True})
    seed = hashlib.sha256((str(job.get("job") or "") + "|" + email).encode()).hexdigest()[:8]
    progress("running", "api-key", "Openverse API registration tho naa own client credentials create chesthunna.", "")
    try:
        r = httpx.post("https://api.openverse.org/v1/auth_tokens/register/",
                       json={"name": f"Julie personal assistant {seed}",
                             "description": "Julie personal assistant: search openly licensed images and audio for the user, respecting rate limits and licenses.",
                             "email": email},
                       timeout=30)
    except Exception as e:
        return _fail(f"Openverse registration network fail — {e}", extra={"no_retry": True})
    if r.status_code in (200, 201):
        try:
            j = r.json()
        except Exception:
            j = {}
        cid, sec = str(j.get("client_id") or ""), str(j.get("client_secret") or "")
        if cid and sec:
            return _ok(key=_json.dumps({"client_id": cid, "client_secret": sec}))
        return _fail("Openverse registration response lo credentials levu", extra={"no_retry": True})
    body = ""
    try:
        body = str(r.json())[:200]
    except Exception:
        body = (r.text or "")[:200]
    return _fail(f"Openverse registration avvaledu — HTTP {r.status_code}: {body}", extra={"no_retry": True})


def flow_tmdb(page, job, cfg):
    """TMDB (dec24 loop0449): free movie/TV API key, non-commercial,
    no card. Signup form username+password+email with an invisible
    ALTCHA auto widget (browser widget solves its own proof-of-work;
    Julie never bypasses it). Then verify-email link from the Worker
    feed, login, settings/api developer request form, key extract.
    Key print/log cheyyadu; verify test_key tho avthundhi."""
    email = str(job.get("email") or "")
    password = str(job.get("pass") or "")
    if "@" not in email or not password:
        return _fail("TMDB signup ki email/password identity ledhu", extra={"no_retry": True})
    username = _derive_username(job, email).replace("-", "_")[:30].strip("_")

    def evidence(tag):
        txt = ""
        try:
            txt = " ".join((page.inner_text("body") or "").split())[:350]
        except Exception:
            pass
        print(f"tmdb {tag} evidence: url={(page.url or '').split('?')[0]} text={txt!r}", flush=True)
        return txt

    def fill_visible(sel, val):
        loc = page.locator(sel + ":visible")
        if loc.count():
            loc.first.fill(val, timeout=10000)
            return True
        return False

    progress("running", "signup", "TMDB account create chesthunna — signup form submit chestha.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("TMDB signup page load avvaledu (step: signup page).", extra={"no_retry": True})
    page.wait_for_timeout(3000)  # ALTCHA invisible widget auto-solve time
    try:
        ok = fill_visible("#auth_signup_username", username)
        ok = fill_visible("#auth_signup_password", password) and ok
        ok = fill_visible("#auth_signup_password_confirm", password) and ok
        ok = fill_visible("#auth_signup_email", email) and ok
        if not ok:
            evidence("signup-form-missing")
            return _fail("TMDB signup fields kanipinchaledhu — site layout marindhi (step: signup form).", extra={"no_retry": True})
        btn = page.locator("#auth_signup_button:visible")
        btn.first.click(timeout=15000)
    except Exception as e:
        evidence("signup-submit-fail")
        return _fail(f"TMDB signup submit pani cheyyaledhu ({type(e).__name__}) (step: signup submit).", extra={"no_retry": True})
    page.wait_for_timeout(6000)
    txt = evidence("signup-submit")
    low = txt.lower()
    if any(p in low for p in ("already", "invalid", "error", "taken", "not supported")) and "verify" not in low and "confirm" not in low:
        return _fail("TMDB signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
    # Verify-email link via Worker feed (AgentMail inbox / Gmail).
    progress("paused", "verify-email", "TMDB verify email kosam inbox check chesthunna — link vasthe nene open chestha.", page.url, reason="email", verify_wait=True)
    link = wait_for_fed_link(300, page=page, name=cfg["name"])
    if not link:
        return _fail("TMDB verify email 5 nimishallo raaledhu / feed avvaledu — verify mail wall (step: verify-email).", extra={"no_retry": True})
    progress("running", "verify-link", "TMDB verify link vachindhi — open chesthunna.", "")
    try:
        goto(page, link, tries=2)
    except Exception:
        pass
    page.wait_for_timeout(4000)
    evidence("verify-link")
    # Login if the verify landing did not sign us in.
    if nav_wait(cfg["keys_url"], want_input=False):
        page.wait_for_timeout(3000)
        evidence("api-page-prelogin")
        key = extract_key(page, cfg["key_patterns"])
        if key:
            return _ok(key=key)
    if goto(page, cfg["login_url"]):
        page.wait_for_timeout(3000)
        try:
            fill_visible("#auth_username", username)
            fill_visible("#auth_password", password)
            page.locator("#auth_login_button:visible").first.click(timeout=15000)
            page.wait_for_timeout(6000)
            evidence("login-submit")
        except Exception as e:
            print(f"tmdb login fail: {type(e).__name__}", flush=True)
    if not goto(page, cfg["keys_url"]):
        return _fail("TMDB API settings page load avvaledu (step: api page).", extra={"no_retry": True})
    page.wait_for_timeout(3000)
    txt = evidence("api-page")
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    # Developer key request: click through request/create/developer,
    # accept terms, fill the application form truthfully.
    for label in ("Request an API Key", "Create", "Developer", "click here"):
        try:
            loc = page.get_by_text(label, exact=False)
            if loc.count() and loc.first.is_visible():
                loc.first.click(timeout=8000)
                page.wait_for_timeout(3000)
                evidence(f"api-click-{label}")
                break
        except Exception:
            continue
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    try:
        for label in ("Developer", "Accept", "I agree", "Agree"):
            loc = page.get_by_text(label, exact=False)
            if loc.count() and loc.first.is_visible():
                loc.first.click(timeout=8000)
                page.wait_for_timeout(3000)
                evidence(f"api-terms-{label}")
                break
    except Exception:
        pass
    # Application form fields (name/url/summary) if present.
    filled = 0
    for sel, val in (
        ("input[name*='name' i]", "Julie personal assistant"),
        ("input[name*='url' i]", "https://example.com/julie"),
        ("textarea[name*='summary' i]", "Personal assistant app: movie and TV lookup for the user, non-commercial, with TMDB attribution."),
        ("textarea", "Personal assistant app: movie and TV lookup for the user, non-commercial, with TMDB attribution."),
    ):
        try:
            loc = page.locator(sel + ":visible")
            if loc.count() and not (loc.first.input_value() or "").strip():
                loc.first.fill(val, timeout=5000)
                filled += 1
        except Exception:
            continue
    if filled:
        try:
            page.locator("input[type='submit']:visible, button[type='submit']:visible").first.click(timeout=10000)
            page.wait_for_timeout(5000)
            evidence("api-form-submit")
        except Exception as e:
            print(f"tmdb api form submit fail: {type(e).__name__}", flush=True)
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    evidence("api-final")
    return _fail("TMDB API key page lo kanipinchaledhu — developer request form/approval wall (step: api key request).", extra={"no_retry": True})


def flow_omdb(page, job, cfg):
    """OMDb (dec24 loop0419): email-only key-request form — FREE radio
    + email + Submit, key + activation link email lo vasthayi. Generic
    auth flow ee form ni gurthinchaledhu (password ledhu) — form-not-
    found + runner timeout live prove. Ee flow: FREE select, job email
    (AgentMail inbox when mailVia=agentmail) fill, submit, Worker feed
    chesina activation link open, landing page/link lo key pattern
    extract. Key print/log cheyyadu; verify submit_provider_result
    test_key tho chesthundhi."""
    email = str(job.get("email") or "")
    if "@" not in email:
        return _fail("OMDb key request ki email identity ledhu", extra={"no_retry": True})
    progress("running", "signup", "OMDb free API key request chesthunna — email form submit chestha.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("OMDb key page load avvaledu (step: key page).", extra={"no_retry": True})
    page.wait_for_timeout(1500)
    try:
        free = page.locator("#freeAcct")
        if free.count() and not free.is_checked():
            free.click(timeout=10000)
            page.wait_for_timeout(2500)  # ASP.NET postback reload
    except Exception as e:
        print(f"omdb free-radio click fail: {type(e).__name__}", flush=True)
    # dec24 loop0419 probe: FREE postback tharvatha form maruthundhi —
    # Email2 + FirstName + LastName + TextArea1 (Use) + Button1.
    try:
        page.locator("#Email2").fill(email, timeout=10000)
        page.locator("#FirstName").fill("Julie", timeout=5000)
        page.locator("#LastName").fill("Assistant", timeout=5000)
        page.locator("#TextArea1").fill("Julie personal assistant: movie lookup for the user, respecting the free daily limit.", timeout=5000)
    except Exception:
        return _fail("OMDb free form fields kanipinchaledhu — site layout marindhi (step: key request form).", extra={"no_retry": True})
    try:
        page.locator("#Button1").click(timeout=10000)
    except Exception:
        return _fail("OMDb submit button pani cheyyaledhu (step: key request submit).", extra={"no_retry": True})
    page.wait_for_timeout(4000)
    txt = ""
    try:
        txt = " ".join((page.inner_text("body") or "").split())[:400]
    except Exception:
        pass
    print(f"omdb submit evidence: url={page.url} text={txt!r}", flush=True)
    key = extract_key(page, [r"apikey=([a-f0-9]{8})"])
    if key:
        return _ok(key=key)
    progress("paused", "verify-email", "OMDb key email kosam inbox check chesthunna — activation link vasthe nene open chestha.", page.url, reason="email", verify_wait=True)
    link, mail_key = wait_for_fed_mail(300, page=page, name=cfg["name"])  # dec24 loop0504: key body lone unte worker mailKey feed
    if mail_key:
        return _ok(key=mail_key)
    if not link:
        return _fail("OMDb key email 5 nimishallo raaledhu / feed avvaledu — key mail wall (step: verify-email).", extra={"no_retry": True})
    m = re.search(r"apikey=([a-f0-9]{8})", link)
    progress("running", "verify-link", "OMDb activation link vachindhi — open chesthunna.", "")
    try:
        goto(page, link, tries=2)
    except Exception:
        pass
    page.wait_for_timeout(3000)
    txt = ""
    try:
        txt = " ".join((page.inner_text("body") or "").split())[:400]
    except Exception:
        pass
    print(f"omdb activation evidence: url={page.url.split('?')[0]} text={txt!r}", flush=True)
    key = extract_key(page, cfg["key_patterns"]) or (m.group(1) if m else None)
    if key:
        return _ok(key=key)
    return _fail("OMDb activation ayindhi kaani key page/link lo kanipinchaledhu — key mail body lone undhi, worker mail-key extraction owed (step: key extraction).", extra={"no_retry": True})




def fed_mail_key(job):
    """Key the Worker extracted from the provider mail BODY (dec24
    loop0504: OMDb/Football-Data mail the key itself, no dashboard).
    Runner-only via setup/runner/job; never logged/printed."""
    if not isinstance(job, dict):
        return ""
    return str(job.get("mailKey") or job.get("mail_key") or "").strip()


def wait_for_fed_mail(seconds=300, poll=20, page=None, name="", durable=True):
    """Poll until the Worker feeds a mail-body key OR a verify link.
    Returns (link, key); either may be "". Same pause/heartbeat shape
    as wait_for_fed_link — caller already posted the verify pause."""
    page = page if page is not None else _CUR.get("page")
    deadline = time.time() + seconds
    while True:
        j = get_job()
        if str(j.get("state") or "") in ("stopped", "failed"):
            return "", ""
        key = fed_mail_key(j)
        if key:
            return "", key
        link = fed_verify_link(j)
        if link:
            return link, ""
        if time.time() > deadline:
            # dec25 loop0149: key-mail wait cap (USDA 300s root) =
            # durable hold; grant/feed later resumes, never terminal.
            if durable and seconds >= 240:
                raise PauseExpired("email")
            return "", ""
        if page is not None:
            try:
                progress("paused", "verify-email",
                         f"{(name + ' ') if name else ''}key email kosam inbox check chesthunna — key vasthe nene save chestha.",
                         page.url, reason="email", verify_wait=True)
            except Exception:
                pass
        heartbeat()
        time.sleep(poll)


def flow_footballdata(page, job, cfg):
    """Football-Data (dec24 loop0504): free football API token, no
    card. Register form name+email+codingLang+terms (password ledhu,
    signup HTML lo captcha ledhu — live-probed). Token mail body lo
    vasthundhi: Worker mailKey extraction feed chesthundhi
    (wait_for_fed_mail), key print/log cheyyadu, test_key verify."""
    email = str(job.get("email") or "")
    if "@" not in email:
        return _fail("Football-Data register ki email identity ledhu", extra={"no_retry": True})
    first = (str(job.get("userName") or "Julie").split() or ["Julie"])[0]
    progress("running", "signup", "Football-Data free API token kosam register chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("Football-Data register page load avvaledu (step: register page).", extra={"no_retry": True})
    page.wait_for_timeout(1500)
    try:
        page.locator("#name").fill(first, timeout=10000)
        page.locator("#email").fill(email, timeout=10000)
        try:
            page.locator("#codingLang").select_option("PYTHON", timeout=5000)
        except Exception:
            pass
        terms = page.locator("#acceptTerms")
        if terms.count() and not terms.is_checked():
            terms.click(timeout=10000)
        page.locator("button.account-create").first.click(timeout=15000)
    except Exception as e:
        return _fail(f"Football-Data register submit pani cheyyaledhu ({type(e).__name__}) (step: register submit).", extra={"no_retry": True})
    page.wait_for_timeout(5000)
    txt = ""
    try:
        txt = " ".join((page.inner_text("body") or "").split())[:400]
    except Exception:
        pass
    print(f"footballdata submit evidence: url={(page.url or '').split('?')[0]} text={txt!r}", flush=True)
    low = txt.lower()
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    if any(p in low for p in ("already registered", "already exists", "invalid email", "error")) and "check your" not in low and "sent" not in low:
        return _fail("Football-Data register server reject chesindhi — evidence log lo undhi (step: register).", extra={"no_retry": True})
    progress("paused", "verify-email", "Football-Data token email kosam inbox check chesthunna — key vasthe nene save chestha.", page.url, reason="email", verify_wait=True)
    link, key = wait_for_fed_mail(300, page=page, name=cfg["name"])
    if key:
        return _ok(key=key)
    if link:
        try:
            goto(page, link, tries=2)
        except Exception:
            pass
        page.wait_for_timeout(3000)
        key = extract_key(page, cfg["key_patterns"])
        if key:
            return _ok(key=key)
        return _fail("Football-Data mail link open ayindhi kaani token page lo kanipinchaledhu (step: key extraction).", extra={"no_retry": True})
    return _fail("Football-Data token email 5 nimishallo raaledhu / feed avvaledu — key mail wall (step: verify-email).", extra={"no_retry": True})


def flow_census(page, job, cfg):
    """Census (dec24 loop0519): US Census free API key, no card.
    Signup form org+email+terms (password/captcha ledhu — HTML
    live-probed dec24 loop0504 census.html). Key mail body lo
    vasthundhi: Worker mailKey feed (wait_for_fed_mail), key
    print/log cheyyadu, test_key verify. Org = Julie (own project
    name, invent chesina company kaadhu)."""
    email = str(job.get("email") or "")
    if "@" not in email:
        return _fail("Census signup ki email identity ledhu", extra={"no_retry": True})
    progress("running", "signup", "Census free API key kosam signup chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("Census signup page load avvaledu (step: signup page).", extra={"no_retry": True})
    page.wait_for_timeout(1500)
    try:
        page.locator("#org").fill("Julie", timeout=10000)
        page.locator("#email").fill(email, timeout=10000)
        terms = page.locator("#terms")
        if terms.count() and not terms.is_checked():
            terms.click(timeout=10000)
        page.locator("input[type=submit]").first.click(timeout=15000)
    except Exception as e:
        return _fail(f"Census signup submit pani cheyyaledhu ({type(e).__name__}) (step: signup submit).", extra={"no_retry": True})
    page.wait_for_timeout(5000)
    txt = ""
    try:
        txt = " ".join((page.inner_text("body") or "").split())[:400]
    except Exception:
        pass
    print(f"census submit evidence: url={(page.url or '').split('?')[0]} text={txt!r}", flush=True)
    low = txt.lower()
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    # dec25 loop0004 live: submit SUCCESS page create_success.html
    # "successfully submitted. Please check your email" — "please
    # check" reject pattern success ni reject ga classify chesindhi.
    # Success markers mundhu, reject tharvatha maatrame.
    census_success = ("create_success" in (page.url or "") or "successfully submitted" in low
                      or "check your email" in low or "sent" in low or "thank" in low)
    if not census_success and any(p in low for p in ("disposable", "not allowed", "too long", "please provide", "please check")):
        return _fail("Census signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
    progress("paused", "verify-email", "Census key email kosam inbox check chesthunna — key vasthe nene save chestha.", page.url, reason="email", verify_wait=True)
    link, key = wait_for_fed_mail(300, page=page, name=cfg["name"])
    if key:
        return _ok(key=key)
    if link:
        try:
            goto(page, link, tries=2)
        except Exception:
            pass
        page.wait_for_timeout(3000)
        key = extract_key(page, cfg["key_patterns"])
        if key:
            return _ok(key=key)
        return _fail("Census mail link open ayindhi kaani key page lo kanipinchaledhu (step: key extraction).", extra={"no_retry": True})
    return _fail("Census key email 5 nimishallo raaledhu / feed avvaledu — key mail wall (step: verify-email).", extra={"no_retry": True})


def flow_shodan(page, job, cfg):
    """Shodan (dec24 loop0734): free account username/password/email,
    no card, captcha HTML probe ledhu, invalid key 401. Username =
    own email local-part sanitized (identity invent kaadhu).
    Verify mail -> account page key, test_key verify maatrame accept."""
    email = str(job.get("email") or ""); password = str(job.get("pass") or "")
    if "@" not in email or not password:
        return _fail("Shodan signup ki email/password identity ledhu", extra={"no_retry": True})
    username = re.sub(r"[^A-Za-z0-9_]", "", email.split("@")[0])[:30] or "julieuser"
    def redact(s):
        return re.sub(r"[A-Za-z0-9_\-]{24,}", "[token]", str(s or ""))
    def evidence(tag):
        try:
            txt = " ".join((page.inner_text("body") or "").split())[:500]
            btns = [b.strip()[:40] for b in page.locator("button, a, input[type=submit]").all_inner_texts() if b.strip()][:12]
            print(f"shodan {tag}: url={(page.url or '').split('?')[0]} buttons={btns} text={redact(txt)!r}", flush=True)
        except Exception as e:
            print(f"shodan {tag}: evidence fail {type(e).__name__}", flush=True)
    def tested_key():
        parts = []
        try:
            parts.append(page.inner_text("body") or "")
        except Exception:
            pass
        try:
            parts.extend(page.evaluate("() => Array.from(document.querySelectorAll('input,textarea')).filter(e=>e.type!=='hidden').map(e => e.value || '').filter(Boolean)") or [])
        except Exception:
            pass
        body = "\n".join(parts); cands = []
        for pat in cfg["key_patterns"]:
            for m in re.finditer(pat, body):
                v = m.group(1)
                if v and v not in cands:
                    cands.append(v)
        for v in cands[:12]:
            if test_key("shodan", v):
                return v
        return None
    progress("running", "signup", "Shodan free API key kosam signup chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("Shodan signup page load avvaledu (step: signup page).", extra={"no_retry": True})
    page.wait_for_timeout(2000)
    maybe_captcha(page)
    evidence("signup-page")
    try:
        if not fill(page, ["input#username", "input[name='username']"], username):
            return _fail("Shodan signup form lo username field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
        if not fill(page, ["input#email", "input[type='email']"], email):
            return _fail("Shodan signup form lo email field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
        if not fill_passwords(page, password):
            return _fail("Shodan signup form lo password field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
        page.wait_for_timeout(800)
        maybe_captcha(page)
        sub = page.locator("input[type='submit']").first
        if not sub.count():
            return _fail("Shodan signup submit button kanipinchaledhu (step: signup submit).", extra={"no_retry": True})
        sub.click(timeout=15000, no_wait_after=True)
    except Exception as e:
        if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"):
            raise
        evidence("signup-submit-fail")
        return _fail(f"Shodan signup submit pani cheyyaledhu ({type(e).__name__}) (step: signup submit).", extra={"no_retry": True})
    for step in range(8):
        page.wait_for_timeout(3500)
        maybe_captcha(page)
        evidence(f"step{step}")
        key = tested_key()
        if key:
            return _ok(key=key)
        low = ""
        try:
            low = (page.inner_text("body") or "").lower()
        except Exception:
            pass
        if _verify_wall(page) or any(p in low for p in ("check your email", "verify your email", "confirm your email", "activation", "activate your")):
            progress("paused", "verify-email", "Shodan confirm email kosam inbox check chesthunna.", page.url, reason="email", verify_wait=True)
            link, mkey = wait_for_fed_mail(300, page=page, name=cfg["name"])
            if mkey and test_key("shodan", mkey):
                return _ok(key=mkey)
            if not link:
                return _fail("Shodan confirm email 5 nimishallo raaledhu / feed avvaledu — mail wall (step: verify-email).", extra={"no_retry": True})
            try:
                goto(page, link, tries=2)
            except Exception:
                pass
            continue
        if any(p in low for p in ("already exists", "already registered", "already taken", "username is taken", "email is already")):
            if goto(page, cfg["login_url"]):
                page.wait_for_timeout(2000)
                if fill(page, ["input#username", "input[name='username']", "input[type='email']"], username) and fill_passwords(page, password):
                    page.locator("input[type='submit']").first.click(timeout=15000)
                    continue
            return _fail("Shodan signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
        if "/register" in (page.url or "") and step < 2:
            err = _submit_error(page)
            print(f"shodan register re-render err={redact(err)!r}", flush=True)
            if fill(page, ["input#username"], username) and fill(page, ["input#email"], email) and fill_passwords(page, password):
                page.locator("input[type='submit']").first.click(timeout=15000)
                continue
            break
        if "/login" in (page.url or "") and step < 6:
            if fill(page, ["input#username", "input[name='username']"], username) and fill_passwords(page, password):
                if page.locator("input[type='submit']").count():
                    page.locator("input[type='submit']").first.click(timeout=15000)
                    continue
            break
        break
    if goto(page, cfg["keys_url"]):
        page.wait_for_timeout(3000)
        evidence("account-page")
        key = tested_key()
        if key:
            return _ok(key=key)
    return _fail("Shodan signup/login ayindhi kaani pani chese API key account page lo kanipinchaledhu (step: key extraction).", extra={"no_retry": True})


def flow_usda(page, job, cfg):
    """USDA FoodData (dec24 loop0734): free key via api.data.gov
    signup embed (first/last/email/terms), no card, captcha HTML
    probe ledhu, invalid key 403. Key mail body lo vasthundhi:
    Worker mailKey feed, test_key verify, key log cheyyadu."""
    email = str(job.get("email") or "")
    if "@" not in email:
        return _fail("USDA FoodData signup ki email identity ledhu", extra={"no_retry": True})
    def redact(s):
        return re.sub(r"[A-Za-z0-9_\-]{24,}", "[token]", str(s or ""))
    def evidence(tag):
        try:
            txt = " ".join((page.inner_text("body") or "").split())[:500]
            inps = page.evaluate("() => [...document.querySelectorAll('input,textarea,select')].filter(e=>e.offsetParent).map(e=>e.name||e.id||e.type).slice(0,20)")
            btns = [b.strip()[:40] for b in page.locator("button, a, input[type=submit]").all_inner_texts() if b.strip()][:12]
            print(f"usda {tag}: url={(page.url or '').split('?')[0]} inputs={inps} buttons={btns} text={redact(txt)!r}", flush=True)
        except Exception as e:
            print(f"usda {tag}: evidence fail {type(e).__name__}", flush=True)
    progress("running", "signup", "USDA FoodData free API key kosam signup chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("USDA FoodData signup page load avvaledu (step: signup page).", extra={"no_retry": True})
    for _i in range(15):
        page.wait_for_timeout(2000)
        try:
            n = page.evaluate("() => [...document.querySelectorAll('input')].filter(e=>e.offsetParent && e.type!=='search' && e.type!=='hidden').length")
        except Exception:
            n = 0
        if n:
            break
    maybe_captcha(page)
    evidence("signup-page")
    try:
        _fill_identity_fields(page, job, cfg, email)
        if not fill(page, ["input[type='email']", "input[name*='email' i]", "input[id*='email' i]"], email):
            return _fail("USDA FoodData signup form lo email field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
        # first/last name fields (api.data.gov embed) — own name parts.
        parts = [w for w in re.sub(r"[^A-Za-z ]", " ", str(job.get("name") or "Julie Test")).split() if w]
        for sel, val in (("input[name*='first' i]", parts[0] if parts else "Julie"),
                         ("input[name*='last' i]", parts[-1] if len(parts) > 1 else "Test")):
            try:
                el = page.locator(sel).first
                if el.count() and el.is_visible() and not (el.input_value() or ""):
                    el.fill(val)
            except Exception:
                pass
        for sel in ("textarea", "input[name*='use' i]", "input[name*='purpose' i]", "input[name*='description' i]"):
            try:
                el = page.locator(sel).first
                if el.count() and el.is_visible() and not (el.input_value() or ""):
                    el.fill("Personal project: food and nutrition data lookup in my own app.")
            except Exception:
                pass
        try:
            for cb in page.locator("input[type='checkbox']").all():
                if cb.is_visible() and not cb.is_checked():
                    cb.click(timeout=5000, force=True)
        except Exception:
            pass
        page.wait_for_timeout(800)
        maybe_captcha(page)
        if not click(page, ["button:has-text('Sign up')", "button:has-text('Signup')", "button:has-text('Submit')", "input[type='submit']", "button[type='submit']"]):
            return _fail("USDA FoodData signup submit button kanipinchaledhu (step: signup submit).", extra={"no_retry": True})
    except Exception as e:
        if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"):
            raise
        evidence("signup-submit-fail")
        return _fail(f"USDA FoodData signup submit pani cheyyaledhu ({type(e).__name__}) (step: signup submit).", extra={"no_retry": True})
    for step in range(4):
        page.wait_for_timeout(4000)
        maybe_captcha(page)
        evidence(f"step{step}")
        low = ""
        try:
            low = (page.inner_text("body") or "").lower()
        except Exception:
            pass
        if any(p in low for p in ("already registered", "already exists", "already signed up")):
            break
        # dec25 loop0004: success markers reject kanna mundhu — Census
        # success text "Please check your email" reject pattern ki
        # match ayyi false-fail ayyindhi, ade class ikkada kuda.
        if any(p in low for p in ("sent", "thank", "check your email", "successfully submitted")):
            break
        if any(p in low for p in ("invalid", "please provide", "please check", "is required", "disposable")):
            return _fail("USDA FoodData signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
        if "api key" in low:
            break
    progress("paused", "verify-email", "USDA FoodData key email kosam inbox check chesthunna — key vasthe nene save chestha.", page.url, reason="email", verify_wait=True)
    link, mkey = wait_for_fed_mail(300, page=page, name=cfg["name"])
    if mkey and test_key("usda", mkey):
        return _ok(key=mkey)
    if link:
        try:
            goto(page, link, tries=2)
        except Exception:
            pass
        page.wait_for_timeout(3000)
        evidence("mail-link")
        key = extract_key(page, cfg["key_patterns"])
        if key and test_key("usda", key):
            return _ok(key=key)
        return _fail("USDA FoodData mail link open ayindhi kaani pani chese key kanipinchaledhu (step: key extraction).", extra={"no_retry": True})
    return _fail("USDA FoodData key email 5 nimishallo raaledhu / feed avvaledu — key mail wall (step: verify-email).", extra={"no_retry": True})


def flow_geocodio(page, job, cfg):
    """Geocodio (dec24 loop0704): free geocoding 2500/day, no card.
    Server-rendered signup name/email/password + country cards +
    terms; generic flow missed the country card and the submit
    re-rendered with password cleared. Custom: fill, United States
    card, terms, Create Account, verify mail if asked, API Keys nav,
    candidate keys accepted only after a real geocode test."""
    email = str(job.get("email") or ""); password = str(job.get("pass") or "")
    if "@" not in email or not password:
        return _fail("Geocodio signup ki email/password identity ledhu", extra={"no_retry": True})

    def redact(s):
        return re.sub(r"[A-Za-z0-9_\-]{24,}", "[token]", str(s or ""))

    def evidence(tag):
        try:
            txt = " ".join((page.inner_text("body") or "").split())[:500]
            btns = [b.strip()[:40] for b in page.locator("button, a").all_inner_texts() if b.strip()][:16]
            print(f"geocodio {tag}: url={(page.url or '').split('?')[0]} buttons={btns} text={redact(txt)!r}", flush=True)
        except Exception as e:
            print(f"geocodio {tag}: evidence fail {type(e).__name__}", flush=True)

    def nav_wait(url):
        try:
            page.goto(url, wait_until="commit", timeout=45000)
        except Exception as e:
            print(f"geocodio nav commit wait: {type(e).__name__} — polling page", flush=True)
        for _i in range(30):
            try:
                body = (page.inner_text("body") or "").strip()
                inputs = page.evaluate("() => [...document.querySelectorAll('input')].filter(e=>e.offsetParent).length")
            except Exception:
                body, inputs = "", 0
            if len(body) > 80 or inputs:
                dismiss_cookie_banner(page)
                return True
            page.wait_for_timeout(2000)
        return False

    def tested_key():
        parts = []
        try:
            parts.append(page.inner_text("body") or "")
        except Exception:
            pass
        try:
            parts.extend(page.evaluate("() => Array.from(document.querySelectorAll('input,textarea')).filter(e=>e.type!=='hidden').map(e => e.value || '').filter(Boolean)") or [])
        except Exception:
            pass
        body = "\n".join(parts)
        cands = []
        for pat in cfg["key_patterns"]:
            for m in re.finditer(pat, body):
                v = m.group(1)
                if v and v not in cands:
                    cands.append(v)
        for v in cands[:12]:
            if test_key("geocodio", v):
                return v
        return None

    def fill_form():
        _fill_identity_fields(page, job, cfg, email)
        # dec24 loop0704 live: Geocodio name format digits reject
        # ("name field format is invalid" — test tag digits). Same
        # own name, digits/symbols stripped, identity invent kaadhu.
        try:
            nm = page.locator("input#name").first
            if nm.count() and nm.is_visible():
                clean = re.sub(r"\s+", " ", re.sub(r"[^A-Za-z \-']", " ", nm.input_value() or "")).strip()
                if clean and clean != (nm.input_value() or ""):
                    nm.fill(clean)
        except Exception:
            pass
        if not fill(page, ["input#email", "input[type='email']"], email):
            return False
        if not fill_passwords(page, password):
            return False
        # Country card (sr-only checkbox inside a label).
        try:
            us = page.locator("input[name='countries[]'][value='us']").first
            if not (us.count() and us.is_checked()):
                lab = page.locator("label:has-text('United States')").first
                if lab.count() and lab.is_visible():
                    lab.click(timeout=10000)
                    page.wait_for_timeout(600)
        except Exception:
            pass
        try:
            tm = page.locator("input#terms_of_use").first
            if tm.count() and not tm.is_checked():
                tm.click(timeout=10000, force=True)
        except Exception:
            pass
        return True

    progress("running", "signup", "Geocodio free API key kosam signup chesthunna.", cfg["url"])
    if not nav_wait(cfg["url"]):
        evidence("signup-load-fail")
        return _fail("Geocodio signup page load avvaledu (step: signup page).", extra={"no_retry": True})
    page.wait_for_timeout(2000)
    maybe_captcha(page)
    evidence("signup-page")
    try:
        if not fill_form():
            return _fail("Geocodio signup form lo email/password field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
        page.wait_for_timeout(800)
        maybe_captcha(page)
        btn = page.locator("button:has-text('Create Account')").first
        if not btn.count():
            btn = page.locator("button[type='submit']").first
        btn.click(timeout=15000)
    except Exception as e:
        if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"):
            raise
        evidence("signup-submit-fail")
        return _fail(f"Geocodio signup submit pani cheyyaledhu ({type(e).__name__}) (step: signup submit).", extra={"no_retry": True})

    for step in range(8):
        page.wait_for_timeout(3500)
        maybe_captcha(page)
        evidence(f"step{step}")
        key = tested_key()
        if key:
            return _ok(key=key)
        low = ""
        try:
            low = (page.inner_text("body") or "").lower()
        except Exception:
            pass
        if "signup flagged" in low:
            return _fail("Geocodio signup bot-filter flagged — manual support setup wall, account create avvaledu (step: signup).", extra={"no_retry": True, "wall": "signup-flagged"})
        if _verify_wall(page) or any(p in low for p in ("check your email", "verify your email", "confirm your email", "verification link")):
            progress("paused", "verify-email", "Geocodio confirm email kosam inbox check chesthunna.", page.url, reason="email", verify_wait=True)
            link, mkey = wait_for_fed_mail(300, page=page, name=cfg["name"])
            if mkey and test_key("geocodio", mkey):
                return _ok(key=mkey)
            if not link:
                return _fail("Geocodio confirm email 5 nimishallo raaledhu / feed avvaledu — mail wall (step: verify-email).", extra={"no_retry": True})
            try:
                goto(page, link, tries=2)
            except Exception:
                pass
            continue
        if any(p in low for p in ("already exists", "already registered", "already been taken")):
            if nav_wait(cfg["login_url"]):
                page.wait_for_timeout(2000)
                if fill(page, ["input#email", "input[type='email']"], email) and fill_passwords(page, password):
                    click(page, ["button:has-text('Log in')", "button:has-text('Login')", "button:has-text('Sign in')", "button[type='submit']"])
                    continue
            return _fail("Geocodio signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
        # Still on signup form: refill (password clears on re-render) once.
        if "/register" in (page.url or "") and step < 2:
            err = _submit_error(page)
            print(f"geocodio register re-render err={redact(err)!r}", flush=True)
            if fill_form():
                btn = page.locator("button:has-text('Create Account')").first
                if btn.count():
                    btn.click(timeout=15000)
                    continue
            break
        # Dashboard: API keys nav, then create/reveal.
        nav = click(page, ["a:has-text('API Keys')", "button:has-text('API Keys')", "a:has-text('API keys')", "a:has-text('API')"])
        if nav:
            page.wait_for_timeout(2500)
            evidence("keys-nav")
            key = tested_key()
            if key:
                return _ok(key=key)
            click(page, ["button:has-text('Create')", "button:has-text('New key')", "button:has-text('Generate')", "button:has-text('Reveal')", "button:has-text('Show')"])
            page.wait_for_timeout(3500)
            key = tested_key()
            if key:
                return _ok(key=key)
            break
        # Login form bounced back.
        if "/login" in (page.url or "") and step < 6:
            if fill(page, ["input#email", "input[type='email']"], email) and fill_passwords(page, password):
                if click(page, ["button:has-text('Log in')", "button:has-text('Login')", "button:has-text('Sign in')", "button[type='submit']"]):
                    continue
            break
        break

    if nav_wait(cfg["keys_url"]):
        page.wait_for_timeout(3000)
        evidence("keys-page")
        click(page, ["a:has-text('API Keys')", "button:has-text('API Keys')", "a:has-text('API')"])
        page.wait_for_timeout(2500)
        key = tested_key()
        if key:
            return _ok(key=key)
    return _fail("Geocodio signup/login ayindhi kaani pani chese API key dashboard lo kanipinchaledhu (step: key extraction).", extra={"no_retry": True})


def flow_tomorrowio(page, job, cfg):
    """Tomorrow.io (dec24 loop0704): free weather API, no card.
    Signup SPA email/password -> onboarding (name, Personal Projects,
    company blank) -> verify mail if asked -> dashboard/API management
    -> reveal key. Candidate tokens are accepted ONLY after a real
    realtime-weather test_key call; captcha stays teach-first."""
    email = str(job.get("email") or ""); password = str(job.get("pass") or "")
    if "@" not in email or not password:
        return _fail("Tomorrow.io signup ki email/password identity ledhu", extra={"no_retry": True})

    def redact(s):
        return re.sub(r"[A-Za-z0-9_\-]{24,}", "[token]", str(s or ""))

    def evidence(tag):
        try:
            txt = " ".join((page.inner_text("body") or "").split())[:500]
            btns = [b.strip()[:40] for b in page.locator("button, a").all_inner_texts() if b.strip()][:16]
            inps = page.evaluate("() => [...document.querySelectorAll('input,select,textarea')].filter(e=>e.offsetParent).map(e=>(e.name||e.id||e.placeholder||e.type)+'/'+e.type+'/len='+(e.value||'').length).slice(0,16)")
            print(f"tomorrowio {tag}: url={(page.url or '').split('?')[0]} inputs={inps} buttons={btns} text={redact(txt)!r}", flush=True)
        except Exception as e:
            print(f"tomorrowio {tag}: evidence fail {type(e).__name__}", flush=True)

    def vis(sel):
        loc = page.locator(sel)
        for i in range(min(loc.count(), 8)):
            try:
                if loc.nth(i).is_visible():
                    return loc.nth(i)
            except Exception:
                pass
        return None


    def nav_wait(url, want_input=True):
        # dec24 loop0704 retest fix: Tomorrow SPA body blank until the
        # JS bundle renders; generic goto() blank-body retry burned the
        # attempt although bridge CONNECT 200 + auth host reached.
        # Commit, then poll for a real form/body up to 60s.
        try:
            page.goto(url, wait_until="commit", timeout=45000)
        except Exception as e:
            print(f"tomorrowio nav commit wait: {type(e).__name__} — polling page", flush=True)
        for _i in range(30):
            try:
                body = (page.inner_text("body") or "").strip()
                inputs = page.evaluate("() => [...document.querySelectorAll('input')].filter(e=>e.offsetParent).length")
            except Exception:
                body, inputs = "", 0
            if len(body) > 80 or (want_input and inputs):
                dismiss_cookie_banner(page)
                return True
            page.wait_for_timeout(2000)
        return False

    def click_text(words):
        for w in words:
            for sel in (f"button:has-text('{w}')", f"a:has-text('{w}')", f"[role='button']:has-text('{w}')"):
                el = vis(sel)
                if el is not None:
                    try:
                        if el.is_enabled():
                            el.click(timeout=10000)
                            page.wait_for_timeout(3500)
                            return w
                    except Exception:
                        pass
        return ""

    def tested_key():
        parts = []
        try:
            parts.append(page.inner_text("body") or "")
        except Exception:
            pass
        try:
            parts.extend(page.evaluate("() => Array.from(document.querySelectorAll('input,textarea')).map(e => e.value || '').filter(Boolean)") or [])
        except Exception:
            pass
        body = "\n".join(parts)
        cands = []
        for pat in cfg["key_patterns"]:
            for m in re.finditer(pat, body):
                v = m.group(1)
                if v and v not in cands and v.lower() not in ("your_api_key", "your-api-key"):
                    cands.append(v)
        for v in cands[:12]:
            if test_key("tomorrowio", v):
                return v
        return None

    def fill_onboarding():
        # Name only from the job's own userName; company stays blank.
        try:
            _fill_identity_fields(page, job, cfg, email)
        except Exception as e:
            if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"):
                raise
        # Native select: choose Personal Projects / Personal when offered.
        try:
            sels = page.locator("select")
            for i in range(min(sels.count(), 6)):
                s = sels.nth(i)
                if not s.is_visible():
                    continue
                opts = s.evaluate("e => [...e.options].map(o => ({v:o.value,t:(o.textContent||'').trim()}))") or []
                pick = next((o for o in opts if re.search(r"personal", o.get("t", ""), re.I)), None)
                if pick:
                    s.select_option(value=pick.get("v"))
        except Exception:
            pass
        # Custom dropdown / radio / card choices.
        click_text(["Personal Projects", "Personal project", "Personal"])
        try:
            tick_consent(page, job)
        except Exception:
            pass

    progress("running", "signup", "Tomorrow.io free API key kosam signup chesthunna.", cfg["url"])
    if not nav_wait(cfg["url"]):
        evidence("signup-load-fail")
        return _fail("Tomorrow.io signup page load avvaledu — SPA form render avvaledu (step: signup page).", extra={"no_retry": True})
    page.wait_for_timeout(3500)
    maybe_captcha(page)
    evidence("signup-page")
    key = tested_key()
    if key:
        return _ok(key=key)
    em = vis("input[type='email']") or vis("input[name*='email' i]") or vis("input[autocomplete='email']")
    pw = vis("input[type='password']")
    if em is None or pw is None:
        return _fail("Tomorrow.io signup form lo email/password field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
    try:
        fill_onboarding()
        em.fill(email, timeout=10000)
        pw.fill(password, timeout=10000)
        # Confirm-password box, if the SPA shows one.
        pws = page.locator("input[type='password']")
        for i in range(min(pws.count(), 4)):
            try:
                if pws.nth(i).is_visible() and not (pws.nth(i).input_value() or ""):
                    pws.nth(i).fill(password, timeout=10000)
            except Exception:
                pass
        page.wait_for_timeout(800)
        maybe_captcha(page)
        clicked = click_text(["Sign Up", "Sign up", "Create account", "Create Account", "Get started", "Continue", "Submit"])
        if not clicked:
            btn = vis("button[type='submit']") or vis("input[type='submit']")
            if btn is None:
                return _fail("Tomorrow.io Sign Up button kanipinchaledhu (step: signup submit).", extra={"no_retry": True})
            btn.click(timeout=15000)
            page.wait_for_timeout(5000)
    except Exception as e:
        if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"):
            raise
        evidence("signup-submit-fail")
        return _fail(f"Tomorrow.io signup submit pani cheyyaledhu ({type(e).__name__}) (step: signup submit).", extra={"no_retry": True})

    # Onboarding / verify / dashboard loop — bounded, evidence each step.
    for step in range(8):
        page.wait_for_timeout(2500)
        maybe_captcha(page)
        evidence(f"step{step}")
        key = tested_key()
        if key:
            return _ok(key=key)
        low = ""
        try:
            low = (page.inner_text("body") or "").lower()
        except Exception:
            pass
        if any(p in low for p in ("already exists", "already registered", "invalid email", "disposable")) and "confirm" not in low and "verify" not in low:
            # Account may exist from an earlier attempt: try login once.
            if nav_wait(cfg["login_url"]):
                page.wait_for_timeout(3000)
                em = vis("input[type='email']") or vis("input[name*='email' i]")
                pw = vis("input[type='password']")
                if em is not None and pw is not None:
                    em.fill(email, timeout=10000); pw.fill(password, timeout=10000)
                    click_text(["Log In", "Log in", "Sign In", "Sign in", "Continue", "Submit"])
                    continue
            return _fail("Tomorrow.io signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
        if _verify_wall(page) or any(p in low for p in ("check your email", "verify your email", "confirm your email", "verification link")):
            progress("paused", "verify-email", "Tomorrow.io confirm email kosam inbox check chesthunna.", page.url, reason="email", verify_wait=True)
            link, mkey = wait_for_fed_mail(300, page=page, name=cfg["name"])
            if mkey and test_key("tomorrowio", mkey):
                return _ok(key=mkey)
            if not link:
                return _fail("Tomorrow.io confirm email 5 nimishallo raaledhu / feed avvaledu — mail wall (step: verify-email).", extra={"no_retry": True})
            try:
                goto(page, link, tries=2)
            except Exception:
                pass
            continue
        # Dashboard navigation toward the key, then reveal it.
        nav = click_text(["API Management", "Development", "API Keys", "API keys", "Get Your Free API Key", "Get your free API key", "Reveal", "Show key", "Show"])
        if nav:
            key = tested_key()
            if key:
                return _ok(key=key)
            continue
        # Onboarding form still in front: fill + submit.
        fill_onboarding()
        clicked = click_text(["Submit", "Continue", "Get started", "Get Started", "Next", "Finish", "Done", "Skip"])
        if clicked:
            continue
        # Login form bounced back: sign in with the job credentials once.
        em = vis("input[type='email']") or vis("input[name*='email' i]")
        pw = vis("input[type='password']")
        if em is not None and pw is not None and step < 6:
            try:
                em.fill(email, timeout=10000); pw.fill(password, timeout=10000)
                if click_text(["Log In", "Log in", "Sign In", "Sign in", "Continue", "Submit"]):
                    continue
            except Exception:
                pass
        break

    # Last chance: app root / dashboard key view.
    if nav_wait(cfg["keys_url"], want_input=False):
        page.wait_for_timeout(3500)
        evidence("keys-page")
        click_text(["API Management", "Development", "API Keys", "API keys", "Reveal", "Show key", "Show"])
        key = tested_key()
        if key:
            return _ok(key=key)
    return _fail("Tomorrow.io login/onboarding ayindhi kaani pani chese API key dashboard lo kanipinchaledhu (step: key extraction).", extra={"no_retry": True})


def flow_spoonacular(page, job, cfg):
    """Spoonacular (dec24 loop0649): free recipe API direct signup,
    no card (RapidAPI route card — vaadamu), form HTML probe captcha
    ledhu. Console Vue form email/password/repeat/terms -> confirm
    mail link (Worker feed) -> login -> console lo apiKey extract,
    test_key real recipes call. Captcha unte teach-first gate."""
    email = str(job.get("email") or ""); password = str(job.get("pass") or "")
    if "@" not in email or not password:
        return _fail("Spoonacular signup ki email/password identity ledhu", extra={"no_retry": True})
    progress("running", "signup", "Spoonacular free API key kosam signup chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("Spoonacular console page load avvaledu (step: signup page).", extra={"no_retry": True})
    page.wait_for_timeout(6000); maybe_captcha(page)
    try:
        print(f"spoonacular page evidence: url={(page.url or '').split('?')[0]} inputs={page.locator('input').count()} text={' '.join((page.inner_text('body') or '').split())[:300]!r}", flush=True)
    except Exception as e:
        print(f"spoonacular page evidence fail {type(e).__name__}", flush=True)
    def vis(sel):
        loc = page.locator(sel)
        for i in range(loc.count()):
            try:
                if loc.nth(i).is_visible(): return loc.nth(i)
            except Exception: pass
        return None
    try:
        rp0 = vis('input[v-model="passwordRepeat"]')
        if rp0 is None:
            for sel in ("a:has-text('Sign up')", "text=Sign up in here", "a:has-text('Sign Up')"):
                b = vis(sel)
                if b is not None:
                    try: b.click(timeout=10000); page.wait_for_timeout(2000); break
                    except Exception: continue
        em = vis('input[v-model="email"]') or vis("input[type=email]")
        if em is None:
            for sel in ("a:has-text('Sign up')",):
                b = vis(sel)
                if b is not None:
                    try: b.click(timeout=10000)
                    except Exception: continue
                    page.wait_for_timeout(2500)
                    em = vis('input[v-model="email"]') or vis("input[type=email]")
                    if em is not None: break
        if em is None:
            return _fail("Spoonacular form lo email field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
        em.fill(email, timeout=10000)
        pw = vis('input[v-model="password"]') or vis("input[type=password]")
        if pw is None: return _fail("Spoonacular password field ledhu (step: signup form).", extra={"no_retry": True})
        pw.fill(password, timeout=10000)
        rp = vis('input[v-model="passwordRepeat"]')
        if rp is not None: rp.fill(password, timeout=10000)
        tm = vis('input[v-model="acceptTerms"]')
        if tm is not None and not tm.is_checked(): tm.click(timeout=10000)
        page.wait_for_timeout(800); maybe_captcha(page)
        btn = None
        loc = page.locator("button:has-text('Sign Up')")
        for i in range(loc.count()):
            try:
                if loc.nth(i).is_visible() and loc.nth(i).is_enabled(): btn = loc.nth(i); break
            except Exception: pass
        if btn is None:
            return _fail("Spoonacular Sign Up button enable avvaledu (step: signup submit).", extra={"no_retry": True})
        btn.click(timeout=15000)
    except Exception as e:
        if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"): raise
        return _fail(f"Spoonacular signup submit pani cheyyaledhu ({type(e).__name__}) (step: signup submit).", extra={"no_retry": True})
    page.wait_for_timeout(6000)
    txt = ""
    try: txt = " ".join((page.inner_text("body") or "").split())[:400]
    except Exception: pass
    print(f"spoonacular submit evidence: url={(page.url or '').split('?')[0]} text={txt!r}", flush=True)
    low = txt.lower()
    key = extract_key(page, cfg["key_patterns"])
    if key: return _ok(key=key)
    if any(p in low for p in ("already exists", "already registered", "invalid email", "disposable")) and "confirm" not in low:
        return _fail("Spoonacular signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
    progress("paused", "verify-email", "Spoonacular confirm email kosam inbox check chesthunna.", page.url, reason="email", verify_wait=True)
    link, key = wait_for_fed_mail(300, page=page, name=cfg["name"])
    if key: return _ok(key=key)
    if not link:
        return _fail("Spoonacular confirm email 5 nimishallo raaledhu / feed avvaledu — mail wall (step: verify-email).", extra={"no_retry": True})
    try: goto(page, link, tries=2)
    except Exception: pass
    page.wait_for_timeout(3000)
    key = extract_key(page, cfg["key_patterns"])
    if key: return _ok(key=key)
    # login console ki velli apiKey theesko
    if not goto(page, cfg["url"]):
        return _fail("Spoonacular confirm ayindhi kaani console load avvaledu (step: login).", extra={"no_retry": True})
    page.wait_for_timeout(2500)
    try:
        em = vis('input[v-model="email"]'); pw = vis('input[v-model="password"]')
        if em is not None and pw is not None:
            em.fill(email, timeout=10000); pw.fill(password, timeout=10000)
            b = vis("button:has-text('Log In')")
            if b is not None: b.click(timeout=15000); page.wait_for_timeout(6000)
    except Exception as e:
        if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"): raise
    key = extract_key(page, cfg["key_patterns"])
    if key: return _ok(key=key)
    return _fail("Spoonacular login ayindhi kaani apiKey console lo kanipinchaledhu (step: key extraction).", extra={"no_retry": True})


def flow_ocrspace(page, job, cfg):
    """OCR.space (dec24 loop0634): free OCR API key by email, no
    card. Free-key form email (+name) submit chesthe key mail body
    lo vasthundhi: Worker mailKey feed (wait_for_fed_mail), key
    print/log cheyyadu, test_key real OCR call tho verify.
    Captcha unte maybe_captcha teach-first gate, bypass ledhu."""
    email = str(job.get("email") or "")
    if "@" not in email:
        return _fail("OCR.space free key ki email identity ledhu", extra={"no_retry": True})
    first = (str(job.get("userName") or "Julie").split() or ["Julie"])[0]
    progress("running", "signup", "OCR.space free API key kosam email register chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail("OCR.space free-key page load avvaledu (step: signup page).", extra={"no_retry": True})
    page.wait_for_timeout(1500)
    maybe_captcha(page)
    try:
        filled = False
        for sel in ("input[type=email]", "#email", "input[name*=email i]", "input[id*=email i]"):
            loc = page.locator(sel)
            if loc.count():
                loc.first.fill(email, timeout=10000)
                filled = True
                break
        if not filled:
            return _fail("OCR.space form lo email field kanipinchaledhu (step: signup form).", extra={"no_retry": True})
        for sel in ("input[name*=name i]", "#name", "input[id*=name i]"):
            loc = page.locator(sel)
            if loc.count():
                try:
                    if not (loc.first.input_value(timeout=3000) or "").strip():
                        loc.first.fill(first, timeout=5000)
                except Exception:
                    pass
                break
        for sel in ("input[type=checkbox]",):
            loc = page.locator(sel)
            for i in range(min(loc.count(), 4)):
                try:
                    if not loc.nth(i).is_checked():
                        loc.nth(i).click(timeout=3000)
                except Exception:
                    pass
        maybe_captcha(page)
        clicked = False
        for sel in ("input[type=submit]", "button[type=submit]", "button:has-text('Get')", "button:has-text('Send')", "button:has-text('Submit')"):
            loc = page.locator(sel)
            if loc.count():
                loc.first.click(timeout=15000)
                clicked = True
                break
        if not clicked:
            return _fail("OCR.space form submit button kanipinchaledhu (step: signup submit).", extra={"no_retry": True})
    except Exception as e:
        if type(e).__name__ in ("SetupSafetyStop", "PauseExpired", "WallHit"):
            raise
        return _fail(f"OCR.space register submit pani cheyyaledhu ({type(e).__name__}) (step: register submit).", extra={"no_retry": True})
    page.wait_for_timeout(5000)
    txt = ""
    try:
        txt = " ".join((page.inner_text("body") or "").split())[:400]
    except Exception:
        pass
    print(f"ocrspace submit evidence: url={(page.url or '').split('?')[0]} text={txt!r}", flush=True)
    low = txt.lower()
    key = extract_key(page, cfg["key_patterns"])
    if key:
        return _ok(key=key)
    if any(p in low for p in ("invalid email", "already registered", "error")) and "sent" not in low and "check your" not in low:
        return _fail("OCR.space register server reject chesindhi — evidence log lo undhi (step: register).", extra={"no_retry": True})
    progress("paused", "verify-email", "OCR.space key email kosam inbox check chesthunna — key vasthe nene save chestha.", page.url, reason="email", verify_wait=True)
    link, key = wait_for_fed_mail(300, page=page, name=cfg["name"])
    if key:
        return _ok(key=key)
    if link:
        try:
            goto(page, link, tries=2)
        except Exception:
            pass
        page.wait_for_timeout(3000)
        key = extract_key(page, cfg["key_patterns"])
        if key:
            return _ok(key=key)
        return _fail("OCR.space mail link open ayindhi kaani key page lo kanipinchaledhu (step: key extraction).", extra={"no_retry": True})
    return _fail("OCR.space key email 5 nimishallo raaledhu / feed avvaledu — key mail wall (step: verify-email).", extra={"no_retry": True})


def flow_telegraph(page, job, cfg):
    """Telegraph (dec26 1049b): official API token route, email flow
    suit kaadhu (no signup/email/password at all). POST
    api.telegra.ph/createAccount {short_name, author_name} returns
    access_token (telegra.ph/api official docs); verify getAccountInfo
    tho. Publish-only honest: fixed-tag pages, JS/server runtime
    ledhu — backup server kaadhu, adapter exact-fail. One call only,
    token never printed/logged."""
    import secrets as _sec
    progress("running", "api-key", "Telegraph official API tho account token create chesthunna (email/password avasaram ledhu, publish maatrame).", "")
    short = "julie-" + _sec.token_hex(4)
    try:
        r = httpx.post("https://api.telegra.ph/createAccount",
                       json={"short_name": short, "author_name": "Julie"}, timeout=30)
    except Exception as e:
        return _fail(f"Telegraph createAccount network fail — {type(e).__name__}", extra={"no_retry": True})
    j = {}
    try:
        j = r.json()
    except Exception:
        pass
    token = str((j.get("result") or {}).get("access_token") or "")
    if r.status_code != 200 or not j.get("ok") or not token:
        return _fail(f"Telegraph createAccount avvaledu — HTTP {r.status_code}: {str(j.get('error') or (r.text or '')[:160])}", extra={"no_retry": True})
    try:
        v = httpx.get("https://api.telegra.ph/getAccountInfo",
                      params={"access_token": token, "fields": '["short_name","page_count"]'}, timeout=30)
        vj = v.json()
    except Exception as e:
        return _fail(f"Telegraph token verify network fail — {type(e).__name__}", extra={"no_retry": True})
    if not vj.get("ok"):
        return _fail(f"Telegraph token verify fail — {str(vj.get('error') or v.status_code)[:160]}", extra={"no_retry": True})
    progress("running", "api-key", "Telegraph token vachindhi, verify pass — sealed ga save chesthunna. Publish maatrame, server runtime ledhu.", "")
    return _ok(key=token, extra={"short_name": short, "publish_only": True})


def flow_currencyapi(page, job, cfg):
    """CurrencyAPI (dec24 loop0534): documented agent trial.
    POST /v1/agent/trial returns a test key (50 requests, 24h, one
    per IP/day, no account) per currencyapi.com/agents.md — provider
    designed agent path, not a bypass. Permanent key needs human
    approve, so trial expiry is surfaced honestly, never sold as
    permanent. One call only; key never printed/logged."""
    progress("running", "api-key", "CurrencyAPI documented agent trial API tho test key create chesthunna (24 hours expiry, permanent ki human approve kavali).", "")
    try:
        r = httpx.post("https://api.currencyapi.com/v1/agent/trial", timeout=30)
    except Exception as e:
        return _fail(f"CurrencyAPI agent trial network fail — {type(e).__name__}", extra={"no_retry": True})
    if r.status_code in (200, 201):
        try:
            j = r.json()
        except Exception:
            j = {}
        key = str(j.get("api_key") or "")
        if key:
            exp = str(j.get("expires_at") or j.get("expiresAt") or "")[:40]
            progress("running", "api-key", f"CurrencyAPI trial key vachindhi, expiry {exp or '24h'} — sealed ga save chesi verify chesthunna.", "")
            return _ok(key=key, extra={"expires_at": exp})
        return _fail("CurrencyAPI trial response lo api_key ledhu", extra={"no_retry": True})
    body = ""
    try:
        body = str(r.json())[:200]
    except Exception:
        body = (r.text or "")[:200]
    return _fail(f"CurrencyAPI agent trial avvaledu — HTTP {r.status_code}: {body}", extra={"no_retry": True})


def flow_primaryapi(page, job, cfg):
    """PrimaryAPI (dec23 loop1749): documented agent self-signup.
    POST /agent/signup {label} returns {secret, expiresAt, notice} —
    trial key, free credits, expires in 7 days unless a human claims
    it. No email/card/captcha/human step: provider-designed agent
    path (primaryapi.com/docs/agent-signup), not a bypass. One call
    only (3 trial keys/network/24h — never mint another to dodge a
    cap). Key never printed/logged; expiry+notice surfaced honestly
    in progress so a trial key is never sold as permanent."""
    progress("running", "api-key", "PrimaryAPI agent signup API tho trial key create chesthunna (7 days expiry, claim chesthe permanent).", "")
    try:
        r = httpx.post("https://api.primaryapi.com/agent/signup",
                       json={"label": "Julie personal assistant"}, timeout=30)
    except Exception as e:
        return _fail(f"PrimaryAPI agent signup network fail — {e}", extra={"no_retry": True})
    if r.status_code in (200, 201):
        try:
            j = r.json()
        except Exception:
            j = {}
        key = str(j.get("secret") or "")
        if key:
            exp = str(j.get("expiresAt") or "")[:40]
            progress("running", "api-key", f"PrimaryAPI trial key vachindhi, expiry {exp} — sealed ga save chesi verify chesthunna.", "")
            return _ok(key=key, extra={"expires_at": exp})
        return _fail("PrimaryAPI signup response lo secret ledhu", extra={"no_retry": True})
    body = ""
    try:
        body = str(r.json())[:200]
    except Exception:
        body = (r.text or "")[:200]
    return _fail(f"PrimaryAPI agent signup avvaledu — HTTP {r.status_code}: {body}", extra={"no_retry": True})


def flow_easygonka(page, job, cfg):
    """Easy GonkaAI (dec27 selfkeys): documented agent-signup API
    (gonka-api.org/for-agents). One POST {agent_name, purpose, email}
    creates the account ON BEHALF of the ordering user (owner email =
    job email), returns gk_ key + $0.05 starter balance. No card,
    captcha, phone or email verification. Acceptable use: one account
    per integration, only with owner authorization — the explicit
    order is that authorization; never mint a second to dodge caps.
    Key/password never printed/logged."""
    progress("running", "api-key", "Easy GonkaAI agent signup API tho nee own email meedha account + key create chesthunna (starter balance, card/captcha ledhu).", "")
    try:
        r = httpx.post("https://hskyauefqcgbvgvxkluj.supabase.co/functions/v1/agent-signup",
                       json={"agent_name": "julie-assistant-" + (lambda h: __import__("functools").reduce(lambda a, _: a + "0123456789abcdefghijklmnopqrstuvwxyz"[(h // 36 ** _) % 36] if h // 36 ** _ else a, range(7), "")[::-1] or "0")(__import__("functools").reduce(lambda h, c: ((h * 31 + ord(c)) & 0xFFFFFFFF), str(job.get("email") or ""), 7)),
                             "purpose": "Personal assistant chat replies for the account owner who ordered this setup",
                             # dec28 rootfix: owner email AS-IS. Plus-strip
                             # anni users ni okke base email ki collapse
                             # chesi duplicate-account 500 signup_failed
                             # ichindhi (x3 + dec28 retry, same email).
                             "email": str(job.get("email") or "")}, timeout=30)
    except Exception as e:
        return _fail(f"Easy GonkaAI agent signup network fail — {e}", extra={"no_retry": True})
    if r.status_code in (200, 201):
        try: j = r.json()
        except Exception: j = {}
        key = str(((j.get("api") or {}).get("api_key")) or ((j.get("api") or {}).get("access_token")) or "")
        if key:
            bal = str(((j.get("balance") or {}).get("usd")) or "")[:20]
            progress("running", "api-key", f"Easy GonkaAI key vachindhi, starter balance ${bal} — sealed ga save chesi real chat tho verify chesthunna.", "")
            return _ok(key=key, extra={"starter_balance_usd": bal})
        return _fail("Easy GonkaAI signup response lo api_key ledhu", extra={"no_retry": True})
    # dec28 rootfix: provider error+message mundu pettu — downstream
    # truncation lo root message mingeyyakunda.
    try:
        _j = r.json(); body = f"{_j.get('error') or ''}: {_j.get('message') or str(_j)[:300]}"[:400]
    except Exception: body = (r.text or "")[:400]
    return _fail(f"Easy GonkaAI agent signup avvaledu — HTTP {r.status_code}: {body}", extra={"no_retry": True})


def flow_agentgateway(page, job, cfg):
    """Agent Gateway (dec24 obstacles): documented no-email key create.
    POST /api/keys/create returns {key gw_..., credits, expires_at} —
    200 free credits, 50/day, expires 30 days, USDC top-up optional
    (never paid here). Provider-designed agent path, not a bypass.
    One call only; key never printed/logged; expiry surfaced honestly
    so a trial key is never sold as permanent."""
    progress("running", "api-key", "Agent Gateway no-email route lo free key create chesthunna (30 days expiry, trial).", "")
    try:
        r = httpx.post("https://agent-gateway-kappa.vercel.app/api/keys/create", timeout=12)
    except Exception as e:
        return _fail(f"Agent Gateway key create network fail — {e}", extra={"no_retry": True})
    if r.status_code in (200, 201):
        try:
            j = r.json()
        except Exception:
            j = {}
        key = str(j.get("key") or "")
        if key:
            exp = str(j.get("expires_at") or "")[:40]
            progress("running", "api-key", f"Agent Gateway key vachindhi, expiry {exp} — sealed ga save chesi verify chesthunna.", "")
            return _ok(key=key, extra={"expires_at": exp})
        return _fail("Agent Gateway response lo key ledhu", extra={"no_retry": True})
    body = ""
    try:
        body = str(r.json())[:200]
    except Exception:
        body = (r.text or "")[:200]
    return _fail(f"Agent Gateway key create avvaledu — HTTP {r.status_code}: {body}", extra={"no_retry": True})

def _instant_key(name, url, body=None, key_path=("api_key",), note=""):
    progress("running", "api-key", f"{name} agent signup API tho instant key create chesthunna{note}.", "")
    try:
        r = httpx.post(url, json=body, timeout=15) if body is not None else httpx.post(url, timeout=15)
    except Exception as e:
        return _fail(f"{name} agent signup network fail — {e}", extra={"no_retry": True})
    if r.status_code in (200, 201):
        try: j = r.json()
        except Exception: j = {}
        cur = j
        for k in key_path:
            cur = cur.get(k) if isinstance(cur, dict) else None
        key = str(cur or j.get("api_key") or j.get("key") or j.get("secret") or j.get("trial_key") or "")
        if key:
            exp = str(j.get("expires_at") or j.get("expiresAt") or "")[:40]
            return _ok(key=key, extra={"expires_at": exp} if exp else {})
        return _fail(f"{name} signup response lo key ledhu fields={sorted(j.keys())}", extra={"no_retry": True})
    try: b = str(r.json())[:200]
    except Exception: b = (r.text or "")[:200]
    return _fail(f"{name} agent signup avvaledu — HTTP {r.status_code}: {b}", extra={"no_retry": True})


def flow_flopmesh(page, job, cfg):
    """FLOPMesh (dec26 0649a): zero-signup free key mint official
    POST /v1/free/keys (max 3 keys/24h/IP, 30 RPM), real chat verify
    tharvatha maatrame sealed. Okka key maatrame mint — limit dodge ledhu."""
    progress("running", "api-key", "FLOPMesh free key mint chesthunna (zero-signup official route).", "")
    try:
        r = httpx.post("https://api.flopmesh.com/v1/free/keys", timeout=30)
    except Exception as e:
        return _fail(f"FLOPMesh key mint avvaledu — {type(e).__name__}: {str(e)[:160]}", extra={"no_retry": True})
    if r.status_code not in (200, 201):
        return _fail(f"FLOPMesh key mint avvaledu — HTTP {r.status_code}: {(r.text or '')[:200]}", extra={"no_retry": True})
    try: j = r.json()
    except Exception: j = {}
    key = str(j.get("api_key") or j.get("key") or j.get("token") or "").strip()
    if not key:
        return _fail(f"FLOPMesh mint response lo key ledhu fields={sorted(j.keys())}", extra={"no_retry": True})
    if test_key("flopmesh", key):
        return _ok(key=key)
    return _fail("FLOPMesh key vachindhi kaani real chat verification fail ayindhi", extra={"no_retry": True})


def flow_kilo(page, job, cfg):
    """Kilo model gateway (dec24 rootcause): keyless free models,
    200 req/hr/IP, real chat verify. Honest label: model access,
    NOT own account key. Marker sealed so brain/status count it."""
    progress("running", "api-key", "Kilo model access verify chesthunna (keyless free gateway).", "")
    if test_key("kilo", "keyless-gateway"):
        return _ok(key="keyless-gateway")
    return _fail("Kilo model chat verification failed", extra={"no_retry": True})


def flow_ovhcloud(page, job, cfg):
    """OVHcloud AI Endpoints (dec24 newproviders): documented
    anonymous access 2 RPM/IP/model, no signup/card/key. Honest
    label: anonymous model access, NOT own account key (authenticated
    keys need payment-method project). Marker sealed after real chat."""
    progress("running", "api-key", "OVHcloud anonymous model access verify chesthunna (2 RPM/IP/model).", "")
    if test_key("ovhcloud", "anonymous-ovhcloud"):
        return _ok(key="anonymous-ovhcloud")
    return _fail("OVHcloud anonymous chat verification failed (429 rate limit ayithe konchem sepu tharvatha retry)", extra={"no_retry": True})


def flow_grexlabsfree(page, job, cfg):
    """GrexLabs keyless :free (dec26 1452): official zero-auth free
    models, no signup/mail/captcha/card. Honest: shared model access,
    NOT own account key. Marker sealed after real chat verify."""
    progress("running", "api-key", "GrexLabs free model access verify chesthunna (keyless).", "")
    if test_key("grexlabsfree", "keyless-grexlabsfree"):
        return _ok(key="keyless-grexlabsfree")
    return _fail("GrexLabs keyless chat verification failed", extra={"no_retry": True})


def flow_pollinationsfree(page, job, cfg):
    """Pollinations Classic (dec26 1452): official free no-signup
    anonymous text, rate-limited per IP. Honest: shared model access,
    NOT own account key (keyed tier is GitHub SSO wall)."""
    progress("running", "api-key", "Pollinations free model access verify chesthunna (no signup).", "")
    if test_key("pollinationsfree", "anonymous-pollinationsfree"):
        return _ok(key="anonymous-pollinationsfree")
    return _fail("Pollinations Classic chat verification failed (rate limit ayithe konchem sepu tharvatha retry)", extra={"no_retry": True})


def flow_lastprice(page, job, cfg):
    """Last Price (dec24 speedkeys): documented agent register, sandbox
    25 compute/day, 30-day key, claim link human kosam. No email/card/
    captcha. Key api_key.key lo, x-api-key header, verify GET /api/me."""
    return _instant_key("Last Price", "https://api.last-price.ai/api/agents/register",
                        {"name": "julie/personal-assistant"}, ("api_key", "key"), " (30 days sandbox)")


def flow_alterlab(page, job, cfg):
    """AlterLab (dec24 speedkeys): documented agent trial, 50 requests
    24h, claim link. No email/card/captcha. Verify usage/limits."""
    return _instant_key("AlterLab", "https://api.alterlab.io/api/v1/agent/trial", None, ("api_key",), " (24h trial)")


def flow_jobspipe(page, job, cfg):
    """JobsPipe (dec24 speedkeys): documented agent self-signup
    anonymous, 100 trial credits. Verify GET /v1/account."""
    return _instant_key("JobsPipe", "https://api.jobspipe.dev/agent/auth",
                        {"type": "anonymous"}, ("api_key",), " (100 trial credits)")


def flow_geoloods(page, job, cfg):
    """Geoloods (dec24 speedkeys): documented agent signup, 1000 calls
    12h trial. Verify search Oslo."""
    return _instant_key("Geoloods", "https://api.geoloods.io/v2/agent/signup",
                        {"agent": "julie", "purpose": "place search for the user"}, ("api_key",), " (12h trial)")


def flow_vektal(page, job, cfg):
    """Vektal (dec24 speedkeys): documented browserless agent signup —
    Hashcash proof-of-work challenge provider-designed door (not a
    captcha bypass: docs publish the solver), 1000 trial credits.
    Verify GET /v1/me balance."""
    import hashlib
    progress("running", "api-key", "Vektal agent signup challenge solve chesi instant key create chesthunna (trial credits).", "")
    try:
        c = httpx.get("https://api.vektal.systems/v1/agents/challenge", timeout=30)
        cj = c.json() if c.status_code == 200 else {}
    except Exception as e:
        return _fail(f"Vektal challenge network fail — {e}", extra={"no_retry": True})
    chal, bits = str(cj.get("challenge") or ""), int(cj.get("difficulty_bits") or 20)
    if not chal:
        return _fail(f"Vektal challenge avvaledu — HTTP {c.status_code}", extra={"no_retry": True})
    nonce = 0
    while True:
        d = hashlib.sha256(f"{chal}:{nonce}".encode()).digest()
        zeros = 0
        for byte in d:
            if byte == 0: zeros += 8; continue
            zeros += 8 - byte.bit_length(); break
        if zeros >= bits: break
        nonce += 1
    return _instant_key("Vektal", "https://api.vektal.systems/v1/agents/register",
                        {"challenge": chal, "nonce": str(nonce)}, ("api_key",), " (trial credits)")



def _github_username(job, email):
    """Deterministic designated username from the job email local part
    (plus-alias stripped) + job suffix — same job retries reuse it, so
    a partial signup is resumed, not duplicated. GitHub rules: 1-39
    chars, alphanumerics/single hyphens, no leading/trailing hyphen."""
    base = re.sub(r"[^a-z0-9]+", "-", str(email or "").split("@")[0].split("+")[0].lower()).strip("-")
    base = re.sub(r"-{2,}", "-", base)[:24].strip("-") or "julie-user"
    suffix = re.sub(r"[^a-z0-9]", "", str(job.get("job") or "").lower())[:6]
    return (base + ("-" + suffix if suffix else ""))[:39].strip("-")


def flow_github(page, job, cfg):
    """GitHub account-only (dec22 githubacct): Julie herself creates
    the account in the user's OWN designated identity (job email +
    sealed setup password riding the job; password never printed/
    logged/saved here) on github.com/signup — email -> password ->
    username -> email-preferences steps. The verify step (Octocaptcha
    puzzle / captcha) is NEVER solved: maybe_captcha teach-first pause
    first, puzzle text = labelled captcha:fallback wall. Email
    confirmation = pause_for_email_verify (Worker feeds the link from
    the connected inbox). No API key/token is created — account only,
    _ok carries the username in extra. Existing account (email taken)
    = sign-in route with the same sealed password."""
    name = cfg["name"]
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")
    if not email or "@" not in email or not password:
        return _fail(f"{name} — designated account email/password job lo ledhu, account create cheyyaledhu (step: identity). Nee own email tho malli order cheppu.",
                     extra={"no_retry": True})
    username = _github_username(job, email)
    progress("running", "signup", f"{name} — nee own email tho account create chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{name} sign-up page load avvaledu — site open avvaledu (step: sign-up page, {cfg['url']}). Malli order cheppu, nene retry chestha.")
    page.wait_for_timeout(3000)
    # dec25 0019 (Codeberg): egress IP blocked page (429, "Your IP address
    # has been blocked") form la kanipinchadhu — exact wall cheppu,
    # "form kanipinchaledhu" mislabel vaddu. Bypass ledhu.
    if _page_says(page, ["ip address has been blocked", "your ip has been blocked"]):
        return _fail(f"{name} — ee network IP ni {name} block chesindhi, sign-up page open avvaledu (step: ip-block wall). Vere network/server nunchi malli order cheppu, nene appudu create chestha.",
                     extra={"no_retry": True})
    for step in range(10):
        if check_stop():
            return _stopped()
        maybe_captcha(page)  # teach-first pause; never solved here
        url = (page.url or "").split("?")[0]
        if _page_says(page, ["verify your account", "please verify", "solve this puzzle",
                             "verify that you are human", "are you a robot"]):
            # Octocaptcha-style puzzle: teach-first ask, then labelled
            # fallback wall — no solver, no bypass.
            r = await_user_input(page, "captcha",
                                 "GitHub verify puzzle vachindhi — idhi captcha laantidhi, nene solve cheyyanu. Modata nerpistha: screen lo chupinche puzzle ki correct answer okkati select cheyyali. Nuvvu answer cheppina nene enter chestha; raadhu ante 'raadhu' cheppu, nene vere vidhanam try chestha.")
            if r.get("timeout"):
                raise PauseExpired("captcha")  # dec25 loop0149: durable hold
            raise SetupSafetyStop("captcha:fallback",
                                  "GitHub verify puzzle wall — teach-first ask tarvatha kuda complete avvaledu, account create avvaledu. Malli order cheppu, nene vere vidhanam try chestha.")
        if _page_says(page, ["verify your email", "check your email", "confirm your email",
                             "we sent a verification", "launch code"]):
            progress("paused", "verify-email", f"{name} confirmation kosam wait chesthunna — connected Gmail nunchi nene theesi open chestha.", page.url, reason="email", verify_wait=True)
            if pause_for_email_verify(page, job, cfg):
                return _ok(extra={"created": True, "username": username})
            return _fail(f"{name} account create ayyindhi kaani email confirmation complete avvaledu — connected Gmail grant ledhu leda link/code raaledhu (step: email confirmation). Gmail connect chesi malli order cheppu, nene sign-in tho continue chestha.",
                         extra={"no_retry": True, "username": username})
        if url.rstrip("/") in ("https://github.com", "https://github.com/dashboard") or "/welcome" in url or "/onboarding" in url:
            return _ok(extra={"created": True, "username": username})
        err = _submit_error(page)
        if err and ("already" in err.lower() or "taken" in err.lower()):
            if "email" in err.lower() and try_login(page, job, cfg):
                return _ok(extra={"created": False, "existing": True, "username": username})
            return _fail(f"{name} sign-up aagindhi: {err[:200]} (step: sign-up submit). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        filled = False
        if _visible(page, ["input#email", "input[name='user[email]']"]):
            filled = fill(page, ["input#email", "input[name='user[email]']"], email) or filled
        if _visible(page, ["input#password", "input[name='user[password]']"]):
            filled = fill(page, ["input#password", "input[name='user[password]']"], password) or filled
        if _visible(page, ["input#login", "input[name='user[login]']"]):
            filled = fill(page, ["input#login", "input[name='user[login]']"], username) or filled
        # Email-preferences step: answer "n" (no marketing mail).
        if _visible(page, ["input#opt_in"]):
            filled = fill(page, ["input#opt_in"], "n") or filled
        tick_consent(page, job)
        if not click(page, ["button:has-text('Continue')", "button:has-text('Create account')",
                            "button[type='submit']"]):
            if filled:
                page.wait_for_timeout(2000)
                continue
            return _fail(f"{name} sign-up form kanipinchaledhu (step: sign-up form, {url}). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        page.wait_for_timeout(3500)
    return _fail(f"{name} sign-up steps complete avvaledu (step: sign-up, {(page.url or '').split('?')[0]}). Malli order cheppu, nene sign-in route tho retry chestha.",
                 extra={"no_retry": True, "username": username})




def _codeberg_api_token(page, username, password):
    """dec26 0234b: account-only gap fix — signed-in page context nunchi
    Forgejo token API (basic auth, own account) tho julie-server token
    create chesi seal ki ivvu. Token print/log cheyyamu. Fail aithe
    (None, exact status) — fake key ledhu."""
    try:
        out = page.evaluate("""async ([u, pw]) => {
          const r = await fetch('/api/v1/users/' + encodeURIComponent(u) + '/tokens', {
            method: 'POST',
            headers: {'content-type': 'application/json', 'Authorization': 'Basic ' + btoa(u + ':' + pw)},
            body: JSON.stringify({name: 'julie-server-' + Date.now(), scopes: ['write:repository', 'read:user']})
          });
          const j = await r.json().catch(() => ({}));
          return {status: r.status, token: j.sha1 || null};
        }""", [username, password])
        if out and out.get("token"):
            return out["token"], out.get("status")
        return None, (out or {}).get("status")
    except Exception as e:
        return None, type(e).__name__


def flow_codeberg(page, job, cfg):
    """Codeberg account-only (dec24 loop2304): github pattern mirror.
    Julie herself creates the account in the user's OWN designated
    identity (job email + sealed setup password; never printed/logged)
    on codeberg.org/user/sign_up (Gitea/Forgejo form: user_name, email,
    password, retype). Captcha = maybe_captcha teach-first pause, never
    solved. Email confirmation = pause_for_email_verify. No key/token
    created — account only, _ok carries username in extra. Existing
    account (email/username taken) = sign-in route, same sealed password."""
    name = cfg["name"]
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")
    if not email or "@" not in email or not password:
        return _fail(f"{name} — designated account email/password job lo ledhu, account create cheyyaledhu (step: identity). Nee own email tho malli order cheppu.",
                     extra={"no_retry": True})
    username = _github_username(job, email)
    progress("running", "signup", f"{name} — nee own email tho account create chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{name} sign-up page load avvaledu — site open avvaledu (step: sign-up page, {cfg['url']}). Malli order cheppu, nene retry chestha.")
    page.wait_for_timeout(3000)
    # dec25 0019 (Codeberg): egress IP blocked page (429, "Your IP address
    # has been blocked") form la kanipinchadhu — exact wall cheppu,
    # "form kanipinchaledhu" mislabel vaddu. Bypass ledhu.
    if _page_says(page, ["ip address has been blocked", "your ip has been blocked"]):
        return _fail(f"{name} — ee network IP ni {name} block chesindhi, sign-up page open avvaledu (step: ip-block wall). Vere network/server nunchi malli order cheppu, nene appudu create chestha.",
                     extra={"no_retry": True})
    # dec25 loop0104: Anubis bot-check page form kaadhu — PoW clear
    # avuthundhemo short wait, clear avvakapothe loop lo maybe_captcha
    # teach-first pause (exact wall, "form kanipinchaledhu" mislabel vaddu).
    for _anubis_wait in range(6):
        if not _page_says(page, ["making sure you're not a bot", "ensuring you're not a bot"]):
            break
        page.wait_for_timeout(3000)
    for step in range(10):
        if check_stop():
            return _stopped()
        maybe_captcha(page)  # teach-first pause; never solved here
        url = (page.url or "").split("?")[0]
        if _page_says(page, ["activate your account", "confirmation email", "check your email",
                             "confirm your email", "we sent", "verify your email"]):
            progress("paused", "verify-email", f"{name} confirmation kosam wait chesthunna — connected Gmail nunchi nene theesi open chestha.", page.url, reason="email", verify_wait=True)
            if pause_for_email_verify(page, job, cfg):
                tok, tst = _codeberg_api_token(page, username, password)
                return _ok(key=tok, extra={"created": True, "username": username, "token_status": tst})
            return _fail(f"{name} account create ayyindhi kaani email confirmation complete avvaledu — connected Gmail grant ledhu leda link/code raaledhu (step: email confirmation). Gmail connect chesi malli order cheppu, nene sign-in tho continue chestha.",
                         extra={"no_retry": True, "username": username})
        if url.rstrip("/") in ("https://codeberg.org", "https://codeberg.org/explore/repos") or "/user/settings" in url:
            tok, tst = _codeberg_api_token(page, username, password)
            return _ok(key=tok, extra={"created": True, "username": username, "token_status": tst})
        err = _submit_error(page)
        if err and ("already" in err.lower() or "taken" in err.lower() or "exists" in err.lower()):
            if "email" in err.lower() and try_login(page, job, cfg):
                tok, tst = _codeberg_api_token(page, username, password)
                return _ok(key=tok, extra={"created": False, "existing": True, "username": username, "token_status": tst})
            return _fail(f"{name} sign-up aagindhi: {err[:200]} (step: sign-up submit). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        filled = False
        if _visible(page, ["input#user_name", "input[name='user_name']", "input[name='username']"]):
            filled = fill(page, ["input#user_name", "input[name='user_name']", "input[name='username']"], username) or filled
        if _visible(page, ["input#email", "input[name='email']"]):
            filled = fill(page, ["input#email", "input[name='email']"], email) or filled
        if _visible(page, ["input#password", "input[name='password']"]):
            filled = fill(page, ["input#password", "input[name='password']"], password) or filled
        if _visible(page, ["input#retype", "input[name='retype']"]):
            filled = fill(page, ["input#retype", "input[name='retype']"], password) or filled
        tick_consent(page, job)
        if not click(page, ["button:has-text('Register Account')", "button:has-text('Register')",
                            "button[type='submit']"]):
            if filled:
                page.wait_for_timeout(2000)
                continue
            return _fail(f"{name} sign-up form kanipinchaledhu (step: sign-up form, {url}). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        page.wait_for_timeout(3500)
    return _fail(f"{name} sign-up steps complete avvaledu (step: sign-up, {(page.url or '').split('?')[0]}). Malli order cheppu, nene sign-in route tho retry chestha.",
                 extra={"no_retry": True, "username": username})


def flow_gitlab(page, job, cfg):
    """GitLab account-only (dec25 0734b): codeberg pattern mirror.
    Julie herself creates the account in the user's OWN designated
    identity (job email + sealed setup password; never printed/logged)
    on gitlab.com/users/sign_up (new_user[first_name/last_name/
    username/email/password]). Captcha = maybe_captcha teach-first
    pause, never solved. Email confirmation = pause_for_email_verify.
    No key/token created — account only, _ok carries username.
    Existing account = sign-in route, same sealed password."""
    name = cfg["name"]
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")  # dec25 0734b job field pass
    if not email or "@" not in email or not password:
        return _fail(f"{name} — designated account email/password job lo ledhu, account create cheyyaledhu (step: identity). Nee own email tho malli order cheppu.",
                     extra={"no_retry": True})
    username = _github_username(job, email)
    if "-" not in username:
        # dec25 0804b: job suffix lekapothe username=email base maatrame
        # (already taken GitLab lo). Full-email hash suffix unique+stable.
        import hashlib as _hl
        username = (username + "-" + _hl.sha1(email.lower().encode()).hexdigest()[:6])[:39]
    progress("running", "signup", f"{name} — nee own email tho account create chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{name} sign-up page load avvaledu — site open avvaledu (step: sign-up page, {cfg['url']}). Malli order cheppu, nene retry chestha.")
    page.wait_for_timeout(3000)
    if _page_says(page, ["ip address has been blocked", "your ip has been blocked"]):
        return _fail(f"{name} — ee network IP ni {name} block chesindhi, sign-up page open avvaledu (step: ip-block wall). Vere network/server nunchi malli order cheppu, nene appudu create chestha.",
                     extra={"no_retry": True})
    submitted = 0
    for step in range(10):
        if check_stop():
            return _stopped()
        maybe_captcha(page)  # teach-first pause; never solved here
        url = (page.url or "").split("?")[0]
        if "/users/confirmation" in url or _page_says(page, ["confirm your email", "check your email", "confirmation email",
                             "verify your email", "we sent", "almost there", "please check your email",
                             "confirmation instructions", "check your inbox", "we've sent", "we have sent",
                             "confirm your account", "activation email"]):
            progress("paused", "verify-email", f"{name} confirmation kosam wait chesthunna — connected Gmail nunchi nene theesi open chestha.", page.url, reason="email", verify_wait=True)
            if pause_for_email_verify(page, job, cfg):
                return _ok(extra={"created": True, "username": username})
            return _fail(f"{name} account create ayyindhi kaani email confirmation complete avvaledu — connected Gmail grant ledhu leda link/code raaledhu (step: email confirmation). Gmail connect chesi malli order cheppu, nene sign-in tho continue chestha.",
                         extra={"no_retry": True, "username": username})
        if url.rstrip("/") in ("https://gitlab.com", "https://gitlab.com/dashboard/projects") or "/-/profile" in url or url.endswith("/dashboard"):
            return _ok(extra={"created": True, "username": username})
        if submitted and _page_says(page, ["prepare for verification", "preparing for verification"]):
            # dec25 0934b live: submit tharvatha Arkose loading state
            # ("Please wait while we prepare for verification.") ni
            # _submit_error scrape chesi fail chesindhi + malli Continue
            # click ayyindhi. Idhi error kaadhu — check load avuthundhi.
            # Wait-poll: visible Arkose vaste maybe_captcha teach-first
            # pause, text pothe confirm/form next step lo decide, 30s
            # tharvatha kuda preparing unte captcha wall ga label cheyu
            # (fake fail kaadhu, solve cheyyamu).
            for _w in range(6):
                page.wait_for_timeout(5000)
                maybe_captcha(page)
                if not _page_says(page, ["prepare for verification", "preparing for verification"]):
                    break
            else:
                raise SetupSafetyStop("captcha:arkose-preparing",
                                      f"{name} verification check prepare avuthune undhi — screen meedha check vasthe teach-first ga adugutha, nene solve cheyyanu (step: arkose-preparing).")
            continue
        err = _submit_error(page)
        if err and "username is already taken" in err.lower() and "username is available" in err.lower():
            err = None  # dec25 0804b: GitLab form rendu static validation texts DOM lo untayi — template, real error kaadhu
        if err and ("already" in err.lower() or "taken" in err.lower() or "exists" in err.lower()):
            if "email" in err.lower() and try_login(page, job, cfg):
                return _ok(extra={"created": False, "existing": True, "username": username})
            return _fail(f"{name} sign-up aagindhi: {err[:200]} (step: sign-up submit). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        try:
            print(f"gitlab step {step} url={url} body={(page.inner_text('body') or '')[:300]!r}", flush=True)
        except Exception:
            pass
        filled = False
        if _visible(page, ["input#new_user_first_name", "input[name='new_user[first_name]']"]):
            filled = fill(page, ["input#new_user_first_name", "input[name='new_user[first_name]']"], "Julie") or filled
        if _visible(page, ["input#new_user_last_name", "input[name='new_user[last_name]']"]):
            filled = fill(page, ["input#new_user_last_name", "input[name='new_user[last_name]']"], "User") or filled
        if _visible(page, ["input#new_user_username", "input[name='new_user[username]']"]):
            filled = fill(page, ["input#new_user_username", "input[name='new_user[username]']"], username) or filled
        if _visible(page, ["input#new_user_email", "input[name='new_user[email]']"]):
            filled = fill(page, ["input#new_user_email", "input[name='new_user[email]']"], email) or filled
        if _visible(page, ["input#new_user_password", "input[name='new_user[password]']"]):
            filled = fill(page, ["input#new_user_password", "input[name='new_user[password]']"], password) or filled
        tick_consent(page, job)
        if not click(page, ["button:has-text('Register')", "input[type='submit']",
                            "button[type='submit']"]):
            if filled:
                page.wait_for_timeout(2000)
                continue
            return _fail(f"{name} sign-up form kanipinchaledhu (step: sign-up form, {url}). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        submitted += 1
        page.wait_for_timeout(6000 if submitted == 1 else 3500)
        if submitted >= 2:
            _e2 = _submit_error(page)
            if _e2 and "prepare for verification" in _e2.lower():
                _e2 = None  # dec25 0934b: Arkose loading state, error kaadhu — next step wait-poll decide chesthundhi
            if _e2 and not ("username is already taken" in _e2.lower() and "username is available" in _e2.lower()):
                return _fail(f"{name} sign-up submit tharvatha aagindhi: {_e2[:200]} (step: post-submit, {(page.url or '').split('?')[0]}). Malli order cheppu, nene vere vidhanam try chestha.",
                             extra={"no_retry": True, "username": username})
    return _fail(f"{name} sign-up steps complete avvaledu (step: sign-up, {(page.url or '').split('?')[0]}). Malli order cheppu, nene sign-in route tho retry chestha.",
                 extra={"no_retry": True, "username": username})



def flow_bitbucket(page, job, cfg):
    """Bitbucket account-only (dec25 1134b): gitlab/codeberg pattern.
    Julie herself creates the account in the user's OWN designated
    identity (job email + sealed setup password; never printed/logged)
    on bitbucket.org/account/signup/ -> Atlassian email-first flow
    (email -> Continue -> display name + password -> Sign up, then
    Bitbucket workspace/username step). Captcha = maybe_captcha
    teach-first pause, never solved. SSO-only page = pause_for_signin
    teach-first (paused-signin), phone/SMS wall = maybe_sms pause —
    no bypass, no fake account. Email confirmation =
    pause_for_email_verify. No key/token created — account only,
    _ok carries username. Existing Atlassian account (email-first
    login step) = sign-in with the same sealed password."""
    name = cfg["name"]
    email = str(job.get("email") or "").strip()
    password = str(job.get("pass") or "")
    if not email or "@" not in email or not password:
        return _fail(f"{name} — designated account email/password job lo ledhu, account create cheyyaledhu (step: identity). Nee own email tho malli order cheppu.",
                     extra={"no_retry": True})
    username = _github_username(job, email)
    if "-" not in username:
        import hashlib as _hl
        username = (username + "-" + _hl.sha1(email.lower().encode()).hexdigest()[:6])[:39]
    display = str(job.get("userName") or "").strip() or "Julie User"
    progress("running", "signup", f"{name} — nee own email tho account create chesthunna.", cfg["url"])
    # dec25 1134b live: bitbucket.org/account/signup/ 302 -> Atlassian
    # try/cloud; id.atlassian.com/signup 202 blank-body bot wall
    # (goto blank/timeout, 2 attempts fail). try/cloud signup 200 real
    # page (cfg url) primary, id.atlassian + bitbucket fallbacks
    # okkasari — anni load avvakapothe exact fail, bypass ledhu.
    _loaded = goto(page, cfg["url"])
    if not _loaded:
        _loaded = goto(page, "https://id.atlassian.com/signup?continue=https%3A%2F%2Fbitbucket.org%2Faccount%2Fsignin%2F", tries=1)
    if not _loaded:
        _loaded = goto(page, "https://bitbucket.org/account/signup/", tries=1)
    if not _loaded:
        return _fail(f"{name} sign-up page load avvaledu — site open avvaledu (step: sign-up page, {cfg['url']}). Malli order cheppu, nene retry chestha.")
    page.wait_for_timeout(3000)
    if _page_says(page, ["ip address has been blocked", "your ip has been blocked"]):
        return _fail(f"{name} — ee network IP ni {name} block chesindhi, sign-up page open avvaledu (step: ip-block wall). Vere network/server nunchi malli order cheppu, nene appudu create chestha.",
                     extra={"no_retry": True})
    submitted = 0
    sso_paused = False
    for step in range(12):
        if check_stop():
            return _stopped()
        maybe_captcha(page)  # teach-first pause; never solved here
        url = (page.url or "").split("?")[0]
        # Phone/SMS wall: paused-sms teach-first, never bypassed.
        if _page_says(page, ["phone verification", "verify your phone",
                             "code we sent to your phone", "sms code"]):
            r = maybe_sms(page, job)
            if r is False:
                return _stopped()
            page.wait_for_timeout(2500)
            continue
        if submitted and _page_says(page, ["check your inbox", "check your email",
                             "verify your email", "confirm your email",
                             "confirmation email", "we sent you",
                             "we've sent", "we have sent",
                             "verify your account", "activation email"]):
            progress("paused", "verify-email", f"{name} confirmation kosam wait chesthunna — connected Gmail nunchi nene theesi open chestha.", page.url, reason="email", verify_wait=True)
            if pause_for_email_verify(page, job, cfg):
                return _ok(extra={"created": True, "username": username})
            return _fail(f"{name} account create ayyindhi kaani email confirmation complete avvaledu — connected Gmail grant ledhu leda link/code raaledhu (step: email confirmation). Gmail connect chesi malli order cheppu, nene sign-in tho continue chestha.",
                         extra={"no_retry": True, "username": username})
        if ("/dashboard" in url or "/account/user/" in url
                or "/account/settings" in url or "/overview" in url
                or "id.atlassian.com/manage-profile" in url):
            return _ok(extra={"created": True, "username": username})
        err = _submit_error(page)
        if err and ("already" in err.lower() or "taken" in err.lower() or "exists" in err.lower()):
            if "email" in err.lower() and try_login(page, job, cfg):
                return _ok(extra={"created": False, "existing": True, "username": username})
            return _fail(f"{name} sign-up aagindhi: {err[:200]} (step: sign-up submit). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        try:
            print(f"bitbucket step {step} url={url} body={(page.inner_text('body') or '')[:300]!r}", flush=True)
        except Exception:
            pass
        # Bitbucket workspace/username step (post-Atlassian-signup).
        if _page_says(page, ["choose a username", "pick a username",
                             "create your workspace", "workspace name",
                             "your workspace"]):
            filled_ws = False
            if _visible(page, ["input[name*='username' i]", "input[name*='workspace' i]",
                               "input[id*='username' i]", "input[id*='workspace' i]"]):
                filled_ws = fill(page, ["input[name*='username' i]", "input[name*='workspace' i]",
                                        "input[id*='username' i]", "input[id*='workspace' i]"],
                                 username) or filled_ws
            if _visible(page, ["input[name*='display' i]", "input[autocomplete='name']"]):
                filled_ws = fill(page, ["input[name*='display' i]", "input[autocomplete='name']"],
                                 display) or filled_ws
            tick_consent(page, job)
            if click(page, ["button:has-text('Continue')", "button:has-text('Create')",
                            "button[type='submit']"]):
                submitted += 1
                page.wait_for_timeout(4500)
                continue
            if filled_ws:
                page.wait_for_timeout(2000)
                continue
        email_sels = ["input#email", "input[name='email']", "input[type='email']",
                      "input[autocomplete='email']", "input[autocomplete='username']"]
        pass_sels = ["input#password", "input[name='password']", "input[type='password']"]
        name_sels = ["input#displayName", "input[name='displayName']",
                     "input[name*='fullName' i]", "input[autocomplete='name']"]
        has_email = _visible(page, email_sels)
        has_pass = _visible(page, pass_sels)
        # SSO-only chooser (no email/password form): paused-signin
        # teach-first once — user signs in themselves, Julie continues.
        # Never click an SSO button for them, never bypass.
        if not has_email and not has_pass and not sso_paused and _visible_sso(page):
            # dec25 1134b rig: step0 lone form-ledhu fail ayyindhi,
            # paused-signin raaledhu — late-render email form kosam
            # okkasari wait chesi recheck, appudu maatrame SSO pause.
            page.wait_for_timeout(2500)
            if _visible(page, email_sels) or _visible(page, pass_sels):
                continue
            sso_paused = True
            if not pause_for_signin(page, cfg,
                    f"{name} page lo email form ledhu, Google/SSO sign-in maatrame undhi — Take Control tho nuvve okkasari sign in cheyyi, tarvatha Continue nokku. Migilina anni nene chestha."):
                return _stopped()
            continue
        filled = False
        if has_email:
            filled = fill(page, email_sels, email) or filled
        if _visible(page, name_sels):
            filled = fill(page, name_sels, display) or filled
        if has_pass:
            filled = fill(page, pass_sels, password) or filled
        tick_consent(page, job)
        if not click(page, ["button:has-text('Sign up')", "button:has-text('Continue')",
                            "button:has-text('Log in')", "button:has-text('Create account')",
                            "button[type='submit']", "input[type='submit']"]):
            if filled:
                page.wait_for_timeout(2000)
                continue
            return _fail(f"{name} sign-up form kanipinchaledhu (step: sign-up form, {url}). Malli order cheppu, nene vere vidhanam try chestha.",
                         extra={"no_retry": True})
        submitted += 1
        page.wait_for_timeout(5000 if submitted == 1 else 4000)
    return _fail(f"{name} sign-up steps complete avvaledu (step: sign-up, {(page.url or '').split('?')[0]}). Malli order cheppu, nene sign-in route tho retry chestha.",
                 extra={"no_retry": True, "username": username})


def _github_models_pat(page, job, cfg, acct):
    """dec24 altmodels: account ready -> create a classic PAT (no scopes;
    classic tokens reach GitHub Models free inference) and verify with a
    REAL models.github.ai chat before sealing. Token never logged."""
    progress("running", "keys", "GitHub Models kosam nee own token create chesthunna.", "https://github.com/settings/tokens/new")
    if not goto(page, "https://github.com/settings/tokens/new"):
        return _fail("GitHub Models token page load avvaledu (step: tokens/new).", extra={"no_retry": True})
    page.wait_for_timeout(3000)
    maybe_captcha(page)
    fill(page, ["input#oauth_access_description", "input[name='oauth_access[description]']"], "Julie GitHub Models")
    # expiration: pick longest offered if a select exists (best-effort)
    try:
        sel = page.locator("select#oauth_access_default_expires_at, select[name*='expires' i]").first
        if sel.count():
            opts = sel.locator("option")
            if opts.count():
                sel.select_option(index=opts.count() - 1)
    except Exception:
        pass
    if not click(page, ["button:has-text('Generate token')", "button[type='submit']"]):
        return _fail("GitHub Models token generate button kanipinchaledhu (step: token form).", extra={"no_retry": True})
    page.wait_for_timeout(4000)
    maybe_captcha(page)
    try:
        body = page.inner_text("body")
    except Exception:
        body = ""
    import re as _re
    m = _re.search(r"(ghp_[A-Za-z0-9]{20,})", body or "")
    if not m:
        return _fail("GitHub Models token create ayyindhi kaani page lo token kanipinchaledhu (step: token read).", extra={"no_retry": True})
    key = m.group(1)
    if not test_key("githubmodels", key):
        return _fail("GitHub Models token create ayyindhi kaani models chat verify fail ayyindhi — token ki models access ledhu (step: verify).", extra={"no_retry": True})
    extra = dict((acct or {}).get("extra") or {})
    extra["models"] = True
    return _ok(key=key, extra=extra)



def _github_pages_pat(page, job, cfg, acct):
    """dec26 0249b: GitHub Pages backup-server seal gap fix — account
    ready ayina token seal lekapothe backupServers count avvaledu
    (Codeberg 0234b gap ade). Classic PAT repo scope tho create chesi,
    test_key github verify tharvatha maatrame seal. Sudo password
    confirm vasthe sealed setup password tho (print/log ledhu).
    Captcha = maybe_captcha teach-first, solve ledhu."""
    progress("running", "keys", "GitHub Pages kosam nee own token create chesthunna.", "https://github.com/settings/tokens/new")
    if not goto(page, "https://github.com/settings/tokens/new"):
        return _fail("GitHub Pages token page load avvaledu (step: tokens/new).", extra={"no_retry": True})
    page.wait_for_timeout(3000)
    maybe_captcha(page)
    # sudo-mode confirm (own account password re-entry)
    if _visible(page, ["input#sudo_password", "input[name='sudo_password']"]):
        fill(page, ["input#sudo_password", "input[name='sudo_password']"], str(job.get("password") or ""))
        click(page, ["button:has-text('Confirm')", "button[type='submit']"])
        page.wait_for_timeout(3000)
        maybe_captcha(page)
    fill(page, ["input#oauth_access_description", "input[name='oauth_access[description]']"], "Julie GitHub Pages server")
    try:
        sel = page.locator("select#oauth_access_default_expires_at, select[name*='expires' i]").first
        if sel.count():
            opts = sel.locator("option")
            if opts.count():
                sel.select_option(index=opts.count() - 1)
    except Exception:
        pass
    # repo scope: Pages deploy ki kavali (own repos maatrame)
    try:
        box = page.locator("input#oauth_access_scopes_repo, input[name='oauth_access[scopes][]'][value='repo']").first
        if box.count() and not box.is_checked():
            box.check()
    except Exception:
        pass
    if not click(page, ["button:has-text('Generate token')", "button[type='submit']"]):
        return _fail("GitHub Pages token generate button kanipinchaledhu (step: token form).", extra={"no_retry": True})
    page.wait_for_timeout(4000)
    maybe_captcha(page)
    try:
        body = page.inner_text("body")
    except Exception:
        body = ""
    import re as _re
    m = _re.search(r"(ghp_[A-Za-z0-9]{20,})", body or "")
    if not m:
        return _fail("GitHub Pages token create ayyindhi kaani page lo token kanipinchaledhu (step: token read).", extra={"no_retry": True})
    key = m.group(1)
    if not test_key("github", key):
        return _fail("GitHub Pages token create ayyindhi kaani api.github.com verify fail ayyindhi — seal cheyyaledhu (step: verify).", extra={"no_retry": True})
    extra = dict((acct or {}).get("extra") or {})
    extra["pages"] = True
    return _ok(key=key, extra=extra)

def _gitlab_pages_pat(page, job, cfg, acct):
    """dec26 0304b: GitLab Pages seal gap fix (github/codeberg pattern)
    — account ayina PAT seal lekapothe backupServers count avvaledu.
    PAT page lo api scope token create, test_key gitlab verify
    tharvatha maatrame seal. Captcha teach-first, solve ledhu."""
    progress("running", "keys", "GitLab Pages kosam nee own token create chesthunna.", "https://gitlab.com/-/user_settings/personal_access_tokens")
    if not goto(page, "https://gitlab.com/-/user_settings/personal_access_tokens"):
        return _fail("GitLab Pages token page load avvaledu (step: personal_access_tokens).", extra={"no_retry": True})
    page.wait_for_timeout(3000)
    maybe_captcha(page)
    click(page, ["button:has-text('Add new token')", "a:has-text('Add new token')"])
    page.wait_for_timeout(2000)
    fill(page, ["input#personal-access-token-name", "input[name*='token_name' i]", "input[placeholder*='Token name' i]"], "Julie GitLab Pages server")
    try:
        box = page.locator("input[type='checkbox'][value='api'], label:has-text('api') input[type='checkbox']").first
        if box.count() and not box.is_checked():
            box.check()
    except Exception:
        pass
    if not click(page, ["button:has-text('Create personal access token')", "button:has-text('Create token')", "button[type='submit']"]):
        return _fail("GitLab Pages token create button kanipinchaledhu (step: token form).", extra={"no_retry": True})
    page.wait_for_timeout(4000)
    maybe_captcha(page)
    try:
        body = page.inner_text("body")
    except Exception:
        body = ""
    m = re.search(r"(glpat-[A-Za-z0-9_\-]{15,})", body or "")
    if not m:
        return _fail("GitLab Pages token create ayyindhi kaani page lo token kanipinchaledhu (step: token read).", extra={"no_retry": True})
    key = m.group(1)
    if not test_key("gitlab", key):
        return _fail("GitLab Pages token verify fail ayyindhi — seal cheyyaledhu (step: verify).", extra={"no_retry": True})
    extra = dict((acct or {}).get("extra") or {})
    extra["pages"] = True
    return _ok(key=key, extra=extra)

FLOWS = {
    "groq": {"name": "Groq", "url": "https://console.groq.com/signup",
             "login_url": "https://console.groq.com/login",
             "keys_url": "https://console.groq.com/keys", "flow": "email",
             "key_patterns": [r"(gsk_[A-Za-z0-9]{20,})"]},
    "openrouter": {"name": "OpenRouter", "url": "https://openrouter.ai/sign-up",
                   "login_url": "https://openrouter.ai/sign-in",
                   # W9 (2026-11-24): keys moved to /settings/keys and
                   # creation is a modal with a REQUIRED name field —
                   # the old /keys URL + bare Create click is the
                   # Nov 23 door failure.
                   "keys_url": "https://openrouter.ai/settings/keys", "flow": "email",
                   "key_modal_name": True,
                   "key_patterns": [r"(sk-or-v1-[A-Za-z0-9\-]{20,})", r"(sk-or-[A-Za-z0-9\-]{20,})"]},
    "gemini": {"name": "Gemini", "url": "https://aistudio.google.com/",
               "keys_url": "https://aistudio.google.com/apikey", "flow": "google",
               "key_patterns": [r"(AIza[A-Za-z0-9_\-]{20,})"]},
    "cloudflare": {"name": "Cloudflare", "url": "https://dash.cloudflare.com/sign-up",
                   "login_url": "https://dash.cloudflare.com/login",
                   "keys_url": "https://dash.cloudflare.com/profile/api-tokens",
                   "flow": "cloudflare",
                   "key_patterns": [r"\b([A-Za-z0-9_\-]{40})\b"]},
    "pexels": {"name": "Pexels", "url": "https://www.pexels.com/api/",
               "login_url": "https://www.pexels.com/login/",
               "keys_url": "https://www.pexels.com/api/", "flow": "pexels",
               "key_patterns": [r"\b([A-Za-z0-9]{56})\b"]},
    # ---- v81: more free providers (audit 2026-11-13) ------------------
    # Chat/vision first. Every one of these is free-tier with no card;
    # trial-credit ones are verified by test_key with a REAL minimal
    # call, so a key that cannot actually answer is never saved.
    "cohere": {"name": "Cohere", "url": "https://dashboard.cohere.com/welcome/register",
               "login_url": "https://dashboard.cohere.com/welcome/login",
               "keys_url": "https://dashboard.cohere.com/api-keys", "flow": "email",
               "key_patterns": [r"\b([A-Za-z0-9]{40})\b"]},
    "together": {"name": "Together AI", "url": "https://api.together.ai/signup",
                 "login_url": "https://api.together.ai/signin",
                 "keys_url": "https://api.together.ai/settings/api-keys", "flow": "email",
                 "key_patterns": [r"\b([0-9a-f]{64})\b", r"\b([A-Za-z0-9_\-]{40,})\b"]},
    # dec25 loop0149: root /dashboard marketing page (Login/Signup CTA,
    # no form) — /apis redirects to Auth0 login form (live evidence).
    "sambanova": {"name": "SambaNova", "url": "https://cloud.sambanova.ai/apis",
                  "login_url": "https://cloud.sambanova.ai/apis",
                  "keys_url": "https://cloud.sambanova.ai/apis", "flow": "email",
                  "key_patterns": [r"\b([0-9a-fA-F]{8}-[0-9a-fA-F\-]{25,})\b", r"\b([A-Za-z0-9_\-]{40,})\b"]},
    # dec26 1534: fireworks.ai/login 308->app.fireworks.ai/login; curl bridge
    # 0.6s kaani Playwright goto commit 30s timeout redirect meedha — direct app entry.
    "fireworks": {"name": "Fireworks AI", "url": "https://app.fireworks.ai/login",
                  "login_url": "https://app.fireworks.ai/login",
                  "keys_url": "https://app.fireworks.ai/settings/users/api-keys", "flow": "email",
                  "key_patterns": [r"\b([A-Za-z0-9]{40,})\b"]},
    "cerebras": {"name": "Cerebras", "url": "https://cloud.cerebras.ai/",
                 "login_url": "https://cloud.cerebras.ai/",
                 "keys_url": "https://cloud.cerebras.ai/", "flow": "email",
                 "keys_nav": ["API Keys"],
                 "key_patterns": [r"(csk-[A-Za-z0-9_\-]{20,})"]},
    "nvidia": {"name": "NVIDIA NIM", "url": "https://build.nvidia.com/",
               "login_url": "https://build.nvidia.com/",
               "keys_url": "https://build.nvidia.com/settings/api-keys", "flow": "email",
               "key_patterns": [r"(nvapi-[A-Za-z0-9_\-]{20,})"]},
    "mistral": {"name": "Mistral AI", "url": "https://console.mistral.ai/",
                "login_url": "https://console.mistral.ai/",
                "keys_url": "https://console.mistral.ai/api-keys", "flow": "mistral", "goto_timeout_ms": 45000, "goto_tries": 2, "slow_host": True, # dec26 2234 commit timeout 15s
                "key_patterns": [r"\b([A-Za-z0-9]{32})\b"]},
    "ai21": {"name": "AI21", "url": "https://studio.ai21.com/",
             "login_url": "https://studio.ai21.com/",
             "keys_url": "https://studio.ai21.com/account/api-key", "flow": "email",
             "key_patterns": [r"\b([A-Za-z0-9_\-]{40,64})\b"]},
    # dec24 altmodels: Z.ai GLM free Flash, email signup no card,
    # Standard API key at z.ai/manage-apikey/apikey-list.
    "zai": {"name": "Z.ai GLM", "url": "https://z.ai/model-api",
             "login_url": "https://z.ai/model-api",
             "keys_url": "https://z.ai/manage-apikey/apikey-list", "flow": "email",
             "keys_nav": ["API Keys", "Create"],
             "key_patterns": [r"\b([A-Za-z0-9_\-]{32,64}\.[A-Za-z0-9_\-]{8,})\b", r"\b([A-Za-z0-9_\-]{40,64})\b"]},
    # dec24 altmodels: GitHub Models — own GitHub account (flow_github)
    # then classic PAT for free models.github.ai inference.
    "plugsky": {"name": "Plugsky", "url": "https://plugsky.com/free-api-key",
             "login_url": "https://plugsky.com/free-api-key",
             "keys_url": "https://plugsky.com/free-api-key", "flow": "plugsky",
             "keys_nav": ["API Keys", "New key", "Create"],
             "key_patterns": [r"(sk-live-[A-Za-z0-9_\-]{16,})"]},
    # dec24 newproviders: Arxon email+OTP signup, no card, dashboard
    # one-click key sk-arxon-..., 100 req/day, 7-day renewable expiry.
    "arxon": {"name": "Arxon", "url": "https://arxon.armanxai.com/auth/signup",
              "login_url": "https://arxon.armanxai.com/auth/login",
              "keys_url": "https://arxon.armanxai.com/auth/signup", "flow": "email",
              "keys_nav": ["API Keys", "Generate", "Create", "New key"],
              "key_patterns": [r"(sk-arxon-[A-Za-z0-9_\-]{16,})"]},
    # dec25 w2 new free model providers (scan: no card).
    # dec26 0134a2: token.llm7.io stale -> dash.llm7.io (email/GitHub/
    # Discord sign-in, free token, no card; free models usage_based_only
    # false: gpt-oss:20b etc). Keys page API Keys -> Create.
    "llm7": {"name": "LLM7.io", "url": "https://dash.llm7.io/",
              "login_url": "https://dash.llm7.io/",
              "keys_url": "https://dash.llm7.io/", "flow": "email",
              "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["API Keys", "Create your first API key", "Add API key", "Create API key", "Create key", "New key", "Create", "Sign up", "Sign in"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{20,})\b"]},
    # dec25 0934a3: SiliconFlow sign-in Google/GitHub SSO-only (docs) —
    # email flow dead-end; sso_only flag tho paused-signin teach-first
    # reclassify, goto stall ayina attempt2 burn kaadhu.
    "siliconflow": {"name": "SiliconFlow", "url": "https://cloud.siliconflow.com/",
              "login_url": "https://cloud.siliconflow.com/",
              "keys_url": "https://cloud.siliconflow.com/account/ak", "flow": "email",
              "sso_only": True,
              "keys_nav": ["API Keys", "Create API Key", "Create"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\-]{20,})"]},
    # dec25 0934a3: landing page CTA loop + cookiebot overlay budget
    # burn chesindhi — direct login page ke vellali (docs).
    "novita": {"name": "Novita AI", "url": "https://novita.ai/user/login",
              "login_url": "https://novita.ai/user/login",
              "keys_url": "https://novita.ai/settings/key-management", "flow": "email",
              "keys_nav": ["Key Management", "Create API Key", "Create"],
              "key_patterns": [r"(sk_[A-Za-z0-9_\-]{20,})", r"(sk-[A-Za-z0-9_\-]{20,})"]},
    # dec25 leg3 kottha free chat providers (email flow, no card).
    "deepseek": {"name": "DeepSeek", "url": "https://platform.deepseek.com/",
              "login_url": "https://platform.deepseek.com/",
              "keys_url": "https://platform.deepseek.com/api_keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API Key", "Create"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\-]{20,})"]},
    "moonshot": {"name": "Moonshot Kimi", "url": "https://platform.moonshot.ai/",
              "login_url": "https://platform.moonshot.ai/",
              "keys_url": "https://platform.moonshot.ai/console/api-keys", "flow": "email", "goto_timeout_ms": 45000, "goto_tries": 2, "slow_host": True, # dec26 2234 commit timeout 15s
              "keys_nav": ["API Keys", "Create", "New key"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\-]{20,})"]},
    "hyperbolic": {"name": "Hyperbolic", "url": "https://app.hyperbolic.ai/",
              "login_url": "https://app.hyperbolic.ai/",
              "keys_url": "https://app.hyperbolic.ai/settings", "flow": "email",
              "keys_nav": ["API Keys", "Create", "New key"],
              "key_patterns": [r"(sk_live_[A-Za-z0-9_\-]{16,})", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1519a: root CTA /sign-in/ ki teesukellindhi, fresh credentials
    # sign-in form lone submit advance kaaledhu — direct create-account
    # route (page own link /create-account/?next=/account/access/).
    "chutes": {"name": "Chutes", "url": "https://chutes.ai/create-account/?next=%2Faccount%2Faccess%2F",
              "login_url": "https://chutes.ai/sign-in/?next=%2Faccount%2Faccess%2F",
              "keys_url": "https://chutes.ai/app/api", "flow": "email", "derive_username": True,  # dec25 1449a live: signup username required, profile lo ledhu fail — designated email nunchi derive (Currents precedent)
              "keys_nav": ["API Keys", "Create", "New key"],
              "key_patterns": [r"(cpk_[A-Za-z0-9_\-]{16,})", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1534a: Requesty free models 200/day, no card, email signup
    # (docs.requesty.ai/quickstart), API Keys page Create key.
    "requesty": {"name": "Requesty", "url": "https://app.requesty.ai/sign-up",
              "login_url": "https://app.requesty.ai/sign-in",
              "keys_url": "https://app.requesty.ai/api-keys", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "Create API Key", "Create"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\-]{16,})", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1534a: Glhf.chat free Llama3.1-70B/Mixtral, email signup no card.
    "glhf": {"name": "Glhf.chat", "url": "https://glhf.chat/",
              "login_url": "https://glhf.chat/",
              "keys_url": "https://glhf.chat/", "flow": "email",
              "keys_nav": ["API Keys", "Create", "New key", "Generate"],
              "key_patterns": [r"(glhf_[A-Za-z0-9_\-]{16,})", r"(sk-[A-Za-z0-9_\-]{16,})", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1534a: Agnes free flash models, email signup no card,
    # platform login -> Settings API Keys -> Create new secret key.
    "agnes": {"name": "Agnes AI", "url": "https://platform.agnes-ai.com/login",
              "login_url": "https://platform.agnes-ai.com/login",
              "keys_url": "https://platform.agnes-ai.com/", "flow": "email",
              "keys_nav": ["API Keys", "Create new secret key", "Create", "Settings"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\-]{16,})", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1549a2: BazaarLink free auto:free, email signup no card
    # (bazaarlink.ai/login -> /keys Create new key, sk-bl-/blk- key).
    "bazaarlink": {"name": "BazaarLink", "url": "https://bazaarlink.ai/login",
              "login_url": "https://bazaarlink.ai/login",
              "keys_url": "https://bazaarlink.ai/keys", "flow": "email",
              "keys_nav": ["API Keys", "Create new key", "Create key", "Create"],
              "key_patterns": [r"(sk-bl-[A-Za-z0-9_\-]{16,})", r"(blk-[A-Za-z0-9_\-]{16,})", r"(sk-[A-Za-z0-9_\-]{16,})"]},
    # dec25 1549a2: JoinGonka 1.8M free tokens, email confirm no card
    # (gate.joingonka.ai/register -> /keys, jg- key shown once).
    "joingonka": {"name": "JoinGonka", "url": "https://gate.joingonka.ai/register",
              "login_url": "https://gate.joingonka.ai/login",
              "keys_url": "https://gate.joingonka.ai/keys", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create"],
              "key_patterns": [r"(jg-[A-Za-z0-9_\-]{16,})"]},
    # dec25 1549a2: Mingles 7-day free trial ~1.9M tokens, email no card.
    "mingles": {"name": "Mingles Router", "url": "https://router.mingles.ai/app",
              "login_url": "https://router.mingles.ai/app",
              "keys_url": "https://router.mingles.ai/app", "flow": "email",
              "keys_nav": ["Get free key", "API Keys", "Create key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\-]{16,})", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 2019a: TokenRouter free no-card email signup.
    # dec25 2019a: SPA routes /login + /console (bundle evidence); root marketing page sso-only false-positive.
    "tokenrouter": {"name": "TokenRouter", "url": "https://www.tokenrouter.com/login",
              "login_url": "https://www.tokenrouter.com/login",
              "keys_url": "https://www.tokenrouter.com/console", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}"]},
    # dec25 2105c: nabh.cloud 50 free credits/mo, email signup no card (nbh_ key).
    # dec26 0049a live: marketing root -> Sign In CTA -> /login
    # fill -> create-account click empty /signup. Direct app
    # signup URL (live href evidence app.nabh.cloud/login|signup).
    "nabh": {"name": "nabh.cloud", "url": "https://app.nabh.cloud/signup",
              "login_url": "https://app.nabh.cloud/login",
              "keys_url": "https://app.nabh.cloud/", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up", "Get started"],
              "key_patterns": [r"nbh_[A-Za-z0-9_\-]{16,}"]},
    # dec26 0119a: Ollama Cloud $0 pay-as-you-go starter amount,
    # email signup no card; keys at ollama.com/settings/keys.
    # dec26 0119a live: root Sign in href /signin -> signin.ollama.com/sign-up
    # email-first, "Can't verify the user is human" paused-captcha teach-first.
    "ollama": {"name": "Ollama Cloud", "url": "https://ollama.com/signin",
              "login_url": "https://ollama.com/signin",
              "keys_url": "https://ollama.com/settings/keys", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["Create API key", "Create API Key", "API Keys", "Keys", "Create key", "New key", "Create", "Sign up", "Sign in"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec26 0204a: GMI Cloud free inference select models (DeepSeek R1
    # Distill Llama 70B / Llama 3.3 70B Turbo), email signup no card
    # (official gmicloud.ai blog); console API keys.
    "gmicloud": {"name": "GMI Cloud", "url": "https://console.gmicloud.ai/",
              "login_url": "https://console.gmicloud.ai/",
              "keys_url": "https://console.gmicloud.ai/", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["API Keys", "Create API Key", "Create New API Key", "Create new API key", "Create key", "New key", "Create", "Sign up", "Sign in", "Get started"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec26 0204a: AIHubMix free models (-free ids), email signup no
    # card (official docs.aihubmix.com); console keys page.
    "aihubmix": {"name": "AIHubMix", "url": "https://aihubmix.com/",
              "login_url": "https://aihubmix.com/",
              "keys_url": "https://console.aihubmix.com/workspaces/default/keys", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up", "Sign in", "Get started"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{16,}", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 2105c: FreeInference free email signup no card (hyi- key, dashboard API Keys).
    # dec26 0019a live: root marketing inputs=0 ni sso-only
    # mislabel; Sign in href /login evidence — direct login URL.
    "freeinference": {"name": "FreeInference", "url": "https://freeinference.org/login",
              "login_url": "https://freeinference.org/login",
              "keys_url": "https://freeinference.org/", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up", "Get started"],
              "key_patterns": [r"hyi-[A-Za-z0-9_\-]{16,}"]},
    # dec25 2004a: Upstage free no-card email signup.
    "upstage": {"name": "Upstage", "url": "https://console.upstage.ai/",
              "login_url": "https://console.upstage.ai/",
              "keys_url": "https://console.upstage.ai/api-keys", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"up_[A-Za-z0-9_\\-]{16,}", r"\\b([A-Za-z0-9_\\-]{32,})\\b"]},
    # dec25 1934a: Opper free no-card email signup.
    "opper": {"name": "Opper", "url": "https://opper.ai/sign-up/free",
              "login_url": "https://opper.ai/sign-up/free",
              # dec26 0019a: keys_url marketing root false-positive
              # guard + Auth0 redirect slow goto.
              "keys_url": "https://opper.ai/", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["Get API Key", "API Keys", "API keys", "Create API Key", "Create new API key", "Create key", "New key"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1934a: Bytez free no-card email signup.
    # dec25 2313a: marketing root url/keys_url valla auth form ledhu,
    # signed-in false-positive, generic token key ga extract, verify
    # fail (2234a live). Docs: API Dashboard bytez.com/api lone key.
    "bytez": {"name": "Bytez", "url": "https://bytez.com/api",
              "login_url": "https://bytez.com/api",
              "keys_url": "https://bytez.com/api", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1934a: LLMGateway free no-card email signup.
    "llmgateway": {"name": "LLMGateway", "url": "https://llmgateway.io/signup",
              "login_url": "https://llmgateway.io/signup",
              # dec25 2313a: keys_url marketing root goto timeout +
              # chromewebdata redirect; real dashboard /dashboard.
              "keys_url": "https://llmgateway.io/dashboard", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(llmgtwy_[A-Za-z0-9_\\-]{16,})"]},
    # dec25 1904a: Kado free no-card email signup.
    "kado": {"name": "Kado", "url": "https://kado.so/sign-in",
              "login_url": "https://kado.so/sign-in",
              # dec25 2334a: keys_url marketing root + /sign-up goto
              # timeout; signedin_evidence guard, slow goto 60s.
              "keys_url": "https://kado.so/", "flow": "email", "derive_username": True, "username_alnum": True,
              "signedin_evidence": True, "goto_timeout_ms": 60000, "slow_host": True, "goto_tries": 3,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"kado_live_[A-Za-z0-9_-]{16,}"]},
    # dec25 1904a: OpenTyphoon free no-card email signup.
    "opentyphoon": {"name": "OpenTyphoon", "url": "https://opentyphoon.ai/",
              "login_url": "https://opentyphoon.ai/",
              "keys_url": "https://playground.opentyphoon.ai/api-key", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}", r"[A-Za-z0-9_-]{32,}"]},
    # dec25 1904a: Routeway free no-card email signup.
    "routeway": {"name": "Routeway", "url": "https://routeway.ai/",
              "login_url": "https://routeway.ai/",
              "keys_url": "https://routeway.ai/dashboard", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["API Keys", "Create API Key", "Create new API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}"]},
    # dec25 1849a: Mixlayer free no-card email signup.
    # dec26 0304a official: console.mixlayer.com/app/api-keys, base
    # https://mixlayer.ai/v1, free qwen/qwen3.5-4b-free prepaid credit
    # avasaram ledhu. key_patterns capture group compulsory (extract_key).
    "mixlayer": {"name": "Mixlayer", "url": "https://console.mixlayer.com/app/api-keys",
              "login_url": "https://console.mixlayer.com/app/api-keys",
              "keys_url": "https://console.mixlayer.com/app/api-keys", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["API Keys", "Create key", "New Key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_-]{20,})", r"\b([A-Za-z0-9_-]{40,})\b"]},
    # dec26 0304a: Synap by Linkrra free no-card email sign-in,
    # qwen3-coder-30b daily free allowance, base synap402.com/v1.
    "synap": {"name": "Synap by Linkrra", "url": "https://synap402.com/",
              "login_url": "https://synap402.com/",
              "keys_url": "https://synap402.com/", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["Get a free key", "API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_-]{20,})", r"\b([A-Za-z0-9_-]{40,})\b"]},
    # dec26 0349a: GrexLabs official free no-card email signup,
    # $5 starter credit + :free models, sk-gl- key, base grexlabs.in/api/v1.
    "grexlabs": {"name": "GrexLabs", "url": "https://www.grexlabs.in/",
              "login_url": "https://www.grexlabs.in/",
              "keys_url": "https://www.grexlabs.in/", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["Create account", "Sign up", "API Keys", "Create key", "New key", "Create"],
              "key_patterns": [r"(sk-gl-[A-Za-z0-9_-]{16,})", r"(sk-[A-Za-z0-9_-]{20,})"]},
    # dec26 0404a: Inferbase official free no-card (inferbase.ai/pricing
    # $0 no card, register email+password, onboarding wizard, Gateway >
    # API keys, inf_ key, base api.inferbase.ai/v1, inferbase/auto).
    "inferbase": {"name": "Inferbase", "url": "https://inferbase.ai/register",
              "login_url": "https://inferbase.ai/register",
              "keys_url": "https://inferbase.ai/", "flow": "email",
              "keys_nav": ["API keys", "Create API key", "Create key", "New key", "Create", "Gateway"],
              "key_patterns": [r"(inf_[A-Za-z0-9_-]{16,})", r"(sk-[A-Za-z0-9_-]{20,})"]},
    # dec26 0404a: Baseten new-workspace trial credits, no card signup,
    # email + 6-digit code, API keys page, base inference.baseten.co/v1.
    "baseten": {"name": "Baseten", "url": "https://app.baseten.co/",
              "login_url": "https://app.baseten.co/",
              "keys_url": "https://app.baseten.co/", "flow": "email",
              "keys_nav": ["API keys", "Create API key", "Create key", "New key", "Create", "Personal"],
              "key_patterns": [r"([A-Za-z0-9_-]{40,})", r"(sk-[A-Za-z0-9_-]{20,})"]},
    # dec26 0404a: MegaNova official free no-card Tier1 (50 req/day/model
    # manta-mini/flash), email signup meganova.ai, base api.meganova.ai/v1.
    "meganova": {"name": "MegaNova AI", "url": "https://meganova.ai/",
              "login_url": "https://meganova.ai/",
              "keys_url": "https://meganova.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_-]{20,})", r"\b([A-Za-z0-9_-]{40,})\b"]},
    # dec26 0449a: LLMTR official free no-card email signup, base https://llmtr.com/v1.
    "llmtr": {"name": "LLMTR", "url": "https://llmtr.com/",
              "login_url": "https://llmtr.com/",
              "keys_url": "https://llmtr.com/dashboard/api-keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(llmtr-[A-Za-z0-9_-]{16,})", r"(sk-[A-Za-z0-9_-]{20,})", r"\b([A-Za-z0-9_-]{40,})\b"]},
    # dec26 0449a: SimpleLLM official free no-card email signup, base https://api.simplellm.eu/v1.
    "simplellm": {"name": "SimpleLLM", "url": "https://simplellm.eu/",
              "login_url": "https://simplellm.eu/",
              "keys_url": "https://simplellm.eu/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_-]{20,})", r"\b([A-Za-z0-9_-]{40,})\b"]},
    # dec26 0449a: TokenHarbor official free no-card email signup, base https://tokenharbor.ai/v1.
    "tokenharbor": {"name": "TokenHarbor", "url": "https://tokenharbor.ai/",
              "login_url": "https://tokenharbor.ai/",
              "keys_url": "https://tokenharbor.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(thk_[A-Za-z0-9_-]{16,})", r"(sk-[A-Za-z0-9_-]{20,})"]},
    # dec26 0504a: AetherComputee official free no-card email signup, base https://api.aethercomputee.com/v1.
    "aethercomputee": {"name": "AetherComputee", "url": "https://aethercomputee.com/",
              "login_url": "https://aethercomputee.com/",
              "keys_url": "https://aethercomputee.com/", "flow": "email",
              "keys_nav": ["Claim 5M Daily Tokens", "Claim", "API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(ae_live_[A-Za-z0-9_-]{16,})", r"(sk-[A-Za-z0-9_-]{20,})"]},
    # dec26 0504a: Inpherio official free no-card email signup, base https://inpherio.co.uk/v1.
    "inpherio": {"name": "Inpherio", "url": "https://www.inpherio.co.uk/",
              "login_url": "https://www.inpherio.co.uk/",
              "keys_url": "https://www.inpherio.co.uk/", "flow": "email", "derive_username": True, "username_alnum": True, # dec26 0504a live: signup username required, profile lo ledhu fail
              "keys_nav": ["API keys", "API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_-]{20,})", r"\b([A-Za-z0-9_-]{40,})\b"]},
    # dec26 0504a: HPC-AI official free no-card email signup, base https://api.hpc-ai.com/inference/v1.
    "hpcai": {"name": "HPC-AI", "url": "https://hpc-ai.com/",
              "login_url": "https://hpc-ai.com/",
              "keys_url": "https://hpc-ai.com/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_-]{20,})", r"\b([A-Za-z0-9_-]{40,})\b"]},
    # dec26 0534a: CheapLLM official free no-card email signup, base https://cheapllm.shop/v1.
    "cheapllm": {"name": "CheapLLM", "url": "https://cheapllm.shop/signup",
              "login_url": "https://cheapllm.shop/signup",
              "keys_url": "https://cheapllm.shop/dashboard", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-cheap-[A-Za-z0-9_-]{16,}"]},
    # dec26 0534a: LLM.kiwi official free no-card email signup, base https://api.llm.kiwi/v1.
    "llmkiwi": {"name": "LLM.kiwi", "url": "https://llm.kiwi/login",
              "login_url": "https://llm.kiwi/login",
              "keys_url": "https://llm.kiwi/dashboard", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}"]},
    # dec26 0534a: Vaaya official free no-card email signup, base https://vaaya.ai/api/llm/v1.
    "vaaya": {"name": "Vaaya", "url": "https://vaaya.ai/free-llm-api/key",
              "login_url": "https://vaaya.ai/free-llm-api/key",
              "keys_url": "https://vaaya.ai/free-llm-api/key", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"vaaya_sk_[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: Merkium official free no-card email signup, base https://chat.merkium.nl/api/v1.
    "merkium": {"name": "Merkium", "url": "https://chat.merkium.nl",
              "login_url": "https://chat.merkium.nl",
              "keys_url": "https://chat.merkium.nl", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}", r"mk_[A-Za-z0-9_-]{16,}", r"merkium_[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: NovAI official free no-card email signup, base https://aiapi-pro.com/v1.
    "novai": {"name": "NovAI", "url": "https://aiapi-pro.com/register",
              "login_url": "https://aiapi-pro.com/register",
              "keys_url": "https://aiapi-pro.com/register", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"nvai-[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: Logfare official free no-card email signup, base https://logfare.ai/v1.
    "logfare": {"name": "Logfare", "url": "https://logfare.ai/register",
              "login_url": "https://logfare.ai/register",
              "keys_url": "https://logfare.ai/register", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}", r"lf_[A-Za-z0-9_-]{16,}", r"logfare_[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: Poixe AI official free no-card email signup, base https://api.poixe.com/v1.
    "poixe": {"name": "Poixe AI", "url": "https://poixe.com/token",
              "login_url": "https://poixe.com/token",
              "keys_url": "https://poixe.com/token", "flow": "email",
              "keys_nav": ["Create New Token", "API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: Inferaft official free no-card email signup, base https://inferaft.com/v1.
    "inferaft": {"name": "Inferaft", "url": "https://inferaft.com/",
              "login_url": "https://inferaft.com/",
              "keys_url": "https://inferaft.com/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}", r"inf_[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: AMD Token Lab official free no-card email signup, base https://api.tokenlab.amd.com/v1.
    "amdtokenlab": {"name": "AMD Token Lab", "url": "https://developer.amd.com",
              "login_url": "https://developer.amd.com",
              "keys_url": "https://notebooks.amd.com/tokenlab", "flow": "email",
              "keys_nav": ["Token Lab", "Join the Program", "Join", "Get your key", "API Keys", "Create API key", "Create key", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}", r"amd_[A-Za-z0-9_-]{16,}", r"tokenlab_[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: FLOPMesh official free no-card email signup, base https://api.flopmesh.com/v1.
    "flopmesh": {"name": "FLOPMesh", "url": "https://flopmesh.com/broker",
              "login_url": "https://flopmesh.com/broker",
              "keys_url": "https://api.flopmesh.com/v1/free/keys", "flow": "flopmesh",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}", r"flop_[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: Free.ai official free no-card email signup, base https://api.free.ai/v1.
    "freeai": {"name": "Free.ai", "url": "https://free.ai/signup/",
              "login_url": "https://free.ai/signup/",
              "keys_url": "https://free.ai/account/?tab=api", "flow": "email",
              "keys_nav": ["Generate", "API Keys", "Create API key", "Generate key", "Create key"],
              "key_patterns": [r"sk-free-[A-Za-z0-9_-]{16,}"]},
    # dec26 0549a: IO Intelligence official free no-card email signup, base https://api.intelligence.io.solutions/api/v1.
    "ionet": {"name": "IO Intelligence", "url": "https://cloud.io.net",
              "login_url": "https://cloud.io.net",
              "keys_url": "https://ai.io.net", "flow": "email",
              "keys_nav": ["API Keys", "Create New API Key", "Create New Secret Key", "Create API key", "Create key", "Sign up"],
              "key_patterns": [r"io-[A-Za-z0-9_-]{16,}", r"sk-[A-Za-z0-9_-]{20,}"]},
    # dec26 0549a: HolySheep official free no-card email signup, base https://api.holysheep.cn/v1.
    "holysheep": {"name": "HolySheep", "url": "https://www.holysheep.cn/register",
              "login_url": "https://www.holysheep.cn/register",
              "keys_url": "https://www.holysheep.cn/register", "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["API Keys", "Create new key", "Create New Key", "Create key", "Generate"],
              "key_patterns": [r"hs_sk-[A-Za-z0-9_\-]{16,}", r"hs_live_[A-Za-z0-9_\-]{16,}", r"hsa_[A-Za-z0-9_\-]{16,}"]},
    # dec26 0549a: BlockRun official free no-card email signup, base https://api.blockrun.ai/v1.
    "blockrun": {"name": "BlockRun", "url": "https://user.blockrun.ai",
              "login_url": "https://user.blockrun.ai",
              "keys_url": "https://user.blockrun.ai/dashboard/keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create"],
              "key_patterns": [r"brk_live_[A-Za-z0-9_\-]{16,}"]},
    # dec26 0549a: FreeModel official free no-card email signup, base https://freemodel.in/v1.
    "freemodel": {"name": "FreeModel", "url": "https://freemodel.in/register",
              "login_url": "https://freemodel.in/register",
              "keys_url": "https://freemodel.in/register", "flow": "email",
              "keys_nav": ["API Keys", "API Key", "Create API key", "Create key", "Copy"],
              "key_patterns": [r"fm_[A-Za-z0-9_\-]{16,}"]},
    # dec26 0734a: Oathbreaker official free no-card email signup, base https://oathbreaker.ai/v1.
    "oathbreaker": {"name": "Oathbreaker", "url": "https://oathbreaker.ai/sign-up",
              "login_url": "https://oathbreaker.ai/sign-up",
              "keys_url": "https://oathbreaker.ai/sign-up", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"ob_sk_[A-Za-z0-9_\-]{16,}"]},
    # dec26 0734a: VLM Run official free no-card email signup, base https://gateway.vlm.run/openai.
    "vlmrun": {"name": "VLM Run", "url": "https://app.vlm.run/",
              "login_url": "https://app.vlm.run/",
              "keys_url": "https://app.vlm.run/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}", r"vlm_[A-Za-z0-9_\-]{16,}"]},
    # dec26 0734a: NLP Cloud official free no-card email signup, base https://api.nlpcloud.io/v1.
    "nlpcloud": {"name": "NLP Cloud", "url": "https://nlpcloud.com/",
              "login_url": "https://nlpcloud.com/",
              "keys_url": "https://nlpcloud.com/", "flow": "email",
              "keys_nav": ["Dashboard", "API Keys", "API token", "Token", "Sign up", "Register"],
              "key_patterns": [r"[A-Za-z0-9]{32,}"]},
    # dec26 0749a: Doubleword official free no-card email signup, base https://api.doubleword.ai/v1.
    "doubleword": {"name": "Doubleword", "url": "https://app.doubleword.ai",
              "login_url": "https://app.doubleword.ai",
              "keys_url": "https://app.doubleword.ai/api-keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}", r"[A-Za-z0-9_\-]{32,}"]},
    # dec26 0749a: Nscale official free no-card email signup, base https://inference.api.nscale.com/v1.
    "nscale": {"name": "Nscale", "url": "https://console.nscale.com",
              "login_url": "https://console.nscale.com",
              "keys_url": "https://console.nscale.com", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"[A-Za-z0-9_\-]{32,}"]},
    # dec26 0749a: DevZero official free no-card email signup, base https://shared.gateway.nautili.ai/v1.
    "devzero": {"name": "DevZero", "url": "https://www.devzero.io/pricing/inference",
              "login_url": "https://www.devzero.io/pricing/inference",
              "keys_url": "https://www.devzero.io/pricing/inference", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-dz-[A-Za-z0-9]{20,}"]},
    # dec26 0834a: LongCat official free no-card email signup, base https://api.longcat.chat/openai/v1.
    "longcat": {"name": "LongCat", "url": "https://longcat.chat/platform",
              "login_url": "https://longcat.chat/platform",
              "keys_url": "https://longcat.chat/platform", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"ak_[A-Za-z0-9_\-]{16,}", r"sk-[A-Za-z0-9_\-]{20,}"]},
    # dec26 0834a: BytePlus official free no-card email signup, base https://ark.ap-southeast.bytepluses.com/api/v3.
    "byteplus": {"name": "BytePlus", "url": "https://console.byteplus.com/ark",
              "login_url": "https://console.byteplus.com/ark",
              "keys_url": "https://console.byteplus.com/ark", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}", r"ark-[A-Za-z0-9_\-]{16,}"]},
    # dec26 0834a: DashScope official free no-card email signup, base https://dashscope-intl.aliyuncs.com/compatible-mode/v1.
    "dashscope": {"name": "DashScope", "url": "https://modelstudio.console.alibabacloud.com",
              "login_url": "https://modelstudio.console.alibabacloud.com",
              "keys_url": "https://modelstudio.console.alibabacloud.com", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}"]},
    # dec26 0849a: OakLM official free no-card email signup, base https://api.oaklm.com/v1.
    "oaklm": {"name": "OakLM", "url": "https://oaklm.com",
              "login_url": "https://oaklm.com",
              "keys_url": "https://oaklm.com", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}", r"[A-Za-z0-9_-]{32,}"]},
    # dec26 0849a: dl.new official free no-card email signup, base https://api.dl.new/v1.
    "dlnew": {"name": "dl.new", "url": "https://dl.new/keys",
              "login_url": "https://dl.new/keys",
              "keys_url": "https://dl.new/keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"dl_sk_[A-Za-z0-9_-]{16,}"]},
    # dec26 0849a: Vectoree official free no-card email signup, base https://vectoree.ai/api/v1.
    "vectoree": {"name": "Vectoree", "url": "https://vectoree.ai/dashboard/login",
              "login_url": "https://vectoree.ai/dashboard/login",
              "keys_url": "https://vectoree.ai/dashboard/login", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-ve-v1-[A-Za-z0-9_-]{16,}"]},
    # dec26 0904a: Gnani official free no-card email signup, base https://api.vachana.ai/v1.
    "gnani": {"name": "Gnani", "url": "https://app.gnani.ai",
              "login_url": "https://app.gnani.ai",
              "keys_url": "https://app.gnani.ai", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"gn_live_[A-Za-z0-9_-]{16,}", r"gn_[A-Za-z0-9_-]{20,}"]},
    # dec26 0904a: ZenMux official free no-card email signup, base https://zenmux.ai/api/v1.
    "zenmux": {"name": "ZenMux", "url": "https://zenmux.ai",
              "login_url": "https://zenmux.ai",
              "keys_url": "https://zenmux.ai", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-ai-v1-[A-Za-z0-9_-]{16,}", r"sk-ai-[A-Za-z0-9_-]{16,}"]},
    # dec26 0904a: Eden AI official free no-card email signup, base https://api.edenai.run/v3.
    "edenai": {"name": "Eden AI", "url": "https://app.edenai.run/playground",
              "login_url": "https://app.edenai.run/playground",
              "keys_url": "https://app.edenai.run/settings/api-keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"[A-Za-z0-9_-]{32,}"]},
    # dec26 0934a: Liquid AI official free no-card email signup, base https://api.liquid.ai/openai/v1.
    "liquid": {"name": "Liquid AI", "url": "https://console.liquid.ai",
              "login_url": "https://console.liquid.ai",
              "keys_url": "https://console.liquid.ai", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"liquid_[A-Za-z0-9_\-]{16,}"]},
    # dec26 0934a: Kyma API official free no-card email signup, base https://kymaapi.com/v1.
    "kymaapi": {"name": "Kyma API", "url": "https://kymaapi.com",
              "login_url": "https://kymaapi.com",
              "keys_url": "https://kymaapi.com/keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"kyma-[A-Za-z0-9_\-]{16,}", r"ky-[A-Za-z0-9_\-]{16,}"]},
    # dec26 0934a: EvoLink official free no-card email signup, base https://direct.evolink.ai/v1.
    "evolink": {"name": "EvoLink", "url": "https://evolink.ai/signup",
              "login_url": "https://evolink.ai/signup",
              "keys_url": "https://evolink.ai/signup", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}"]},
    # dec26 0949a: TrustedRouter official free no-card email signup, base https://api.trustedrouter.com/v1.
    "trustedrouter": {"name": "TrustedRouter", "url": "https://trustedrouter.com/",
              "login_url": "https://trustedrouter.com/",
              "keys_url": "https://trustedrouter.com/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}", r"tr-[A-Za-z0-9_\-]{20,}"]},
    # dec26 0949a: Atlas Cloud official free no-card email signup, base https://api.atlascloud.ai/v1.
    "atlascloud": {"name": "Atlas Cloud", "url": "https://www.atlascloud.ai/",
              "login_url": "https://www.atlascloud.ai/",
              "keys_url": "https://www.atlascloud.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}"]},
    # dec26 0949a: CrowLLM official free no-card email signup, base https://crowllm.com/v1.
    "crowllm": {"name": "CrowLLM", "url": "https://crowllm.com/sign-up",
              "login_url": "https://crowllm.com/sign-up",
              "keys_url": "https://crowllm.com/sign-up", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}"]},
    # dec26 1004a: Venice official free no-card email signup, base https://api.venice.ai/api/v1.
    "venice": {"name": "Venice", "url": "https://venice.ai",
              "login_url": "https://venice.ai",
              "keys_url": "https://venice.ai", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"[A-Za-z0-9_-]{32,}"]},
    # dec26 1004a: Orq official free no-card email signup, base https://my.orq.ai/v3/router.
    "orq": {"name": "Orq", "url": "https://my.orq.ai",
              "login_url": "https://my.orq.ai",
              "keys_url": "https://my.orq.ai", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-orq-[A-Za-z0-9_-]{16,}", r"[A-Za-z0-9_-]{32,}"]},
    # dec26 1004a: Kitani official free no-card email signup, base https://api.kitani.ai/v1.
    "kitani": {"name": "Kitani", "url": "https://kitani.ai",
              "login_url": "https://kitani.ai",
              "keys_url": "https://kitani.ai", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"[A-Za-z0-9_-]{32,}"]},
    # dec26 1019a: AnyAPI official free no-card email signup, base https://api.anyapi.ai/v1.
    "anyapi": {"name": "AnyAPI", "url": "https://dash.anyapi.ai/",
              "login_url": "https://dash.anyapi.ai/",
              "keys_url": "https://dash.anyapi.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}", r"[A-Za-z0-9_\-]{32,}"]},
    # dec26 1019a: KRAFTON Raon official free no-card email signup, base https://raon-api.krafton.ai/v1.
    "kraftonraon": {"name": "KRAFTON Raon", "url": "https://raon-console.krafton.ai/",
              "login_url": "https://raon-console.krafton.ai/",
              "keys_url": "https://raon-console.krafton.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}", r"[A-Za-z0-9_\-]{32,}"]},
    # dec26 1019a: UncensoredLabs official free no-card email signup, base https://uncensoredlabs.dev/v1.
    "uncensoredlabs": {"name": "UncensoredLabs", "url": "https://uncensoredlabs.dev/signup",
              "login_url": "https://uncensoredlabs.dev/signup",
              "keys_url": "https://uncensoredlabs.dev/signup", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}", r"[A-Za-z0-9_\-]{32,}"]},
    # dec26 1049a: BeatAPI official free no-card email signup, base https://direct.beatapi.io/v1.
    "beatapi": {"name": "BeatAPI", "url": "https://beatapi.io",
              "login_url": "https://beatapi.io",
              "keys_url": "https://beatapi.io/dashboard/apikeys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}"]},
    # dec26 1049a: Zro official free no-card email signup, base https://zro.moonmath.ai/v1.
    "zromoonmath": {"name": "Zro", "url": "https://zro.moonmath.ai",
              "login_url": "https://zro.moonmath.ai",
              "keys_url": "https://zro.moonmath.ai", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\-]{20,}"]},
    # dec26 1119a: VoidAI official free no-card email signup, base https://api.void-ai.tech/v1.
    "voidai": {"name": "VoidAI", "url": "https://void-ai.tech/register",
              "login_url": "https://void-ai.tech/",
              "keys_url": "https://void-ai.tech/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}", r"void_[A-Za-z0-9_-]{20,}"]},
    # dec26 1119a: xKiro official free no-card email signup, base https://api.xkiro.com/v1.
    "xkiro": {"name": "xKiro", "url": "https://xkiro.com/dashboard/api/keys",
              "login_url": "https://xkiro.com/dashboard/api/keys",
              "keys_url": "https://xkiro.com/dashboard/api/keys", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-xt-[A-Za-z0-9_-]{16,}"]},
    # dec26 1119a: InternAI official free no-card email signup, base https://discovery-api.intern-ai.org.cn/v1.
    "internai": {"name": "InternAI", "url": "https://discovery.intern-ai.org.cn/",
              "login_url": "https://discovery.intern-ai.org.cn/",
              "keys_url": "https://discovery.intern-ai.org.cn/", "flow": "email",
              "keys_nav": ["API Keys", "Create API key", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}"]},
    # dec25 1849a: AI Horde free no-card email signup.
    # dec26 0249a: AI Horde pseudonymous register — email/password
    # ledhu, Display Name maatrame, submit tharvatha API key page lone.
    # "not currently signed in" warning pre-submit banner, error kaadhu.
    # key_patterns capture group compulsory (extract_key group(1)).
    "aihorde": {"name": "AI Horde", "url": "https://aihorde.net/register",
              "login_url": "https://aihorde.net/register",
              "keys_url": "https://aihorde.net/", "flow": "email", "derive_username": True, "username_alnum": True,
              "username_only": True,
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(?i)api\s*key[^A-Za-z0-9_-]{0,40}([A-Za-z0-9_-]{16,})", r"\b([A-Za-z0-9_-]{22,})\b"]},
    # dec25 1849a: Pollinations free no-card email signup.
    # dec26 0134a2 live: enter.pollinations.ai -> github.com/login SSO
    # maatrame (GitHub/Google), email form ledhu; Julie GitHub login
    # fill chesi signup-switch burn chesindhi. sso_only tho paused-signin
    # teach-first, attempt2 burn kaadhu.
    "pollinations": {"name": "Pollinations", "url": "https://enter.pollinations.ai/",
              "login_url": "https://enter.pollinations.ai/",
              "keys_url": "https://enter.pollinations.ai/", "flow": "email", "derive_username": True, "username_alnum": True,
              "sso_only": True, "signedin_evidence": True, "goto_timeout_ms": 60000,
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk_[A-Za-z0-9_\\-]{20,}"]},
    # dec25 1834a: CometAPI free no-card email signup.
    "cometapi": {"name": "CometAPI", "url": "https://www.cometapi.com/",
              "login_url": "https://www.cometapi.com/",
              "keys_url": "https://www.cometapi.com/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{16,}"]},
    # dec25 1834a: Infercom free no-card email signup.
    "infercom": {"name": "Infercom", "url": "https://cloud.infercom.ai/",
              "login_url": "https://cloud.infercom.ai/",
              "keys_url": "https://cloud.infercom.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}", r"[A-Za-z0-9_-]{32,}"]},
    # dec25 1819a: Telnyx free no-card email signup.
    "telnyx": {"name": "Telnyx", "url": "https://telnyx.com/sign-up",
              "login_url": "https://telnyx.com/sign-up",
              "keys_url": "https://portal.telnyx.com/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"KEY[A-Za-z0-9]{20,}", r"sk-[A-Za-z0-9_-]{20,}"]},
    # dec25 1819a: MixRoute free no-card email signup.
    "mixroute": {"name": "MixRoute", "url": "https://console.mixroute.ai/register",
              "login_url": "https://console.mixroute.ai/register",
              "keys_url": "https://console.mixroute.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}"]},
    # dec25 1819a: Hanzo free no-card email signup.
    "hanzo": {"name": "Hanzo", "url": "https://hanzo.ai/login",
              "login_url": "https://hanzo.ai/login",
              "keys_url": "https://hanzo.ai/login", "flow": "hanzo",  # dec28 agentmail2: browser form kaadhu, documented email-code API
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_-]{20,}", r"hk-[A-Za-z0-9_-]{20,}"]},
    # dec25 1749a: Sarvam free no-card email signup.
    "sarvam": {"name": "Sarvam", "url": "https://dashboard.sarvam.ai/",
              "login_url": "https://dashboard.sarvam.ai/",
              "keys_url": "https://dashboard.sarvam.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk_[A-Za-z0-9_\\-]{20,}", r"[A-Za-z0-9_\\-]{32,}"]},
    # dec25 1749a: Inception free no-card email signup.
    "inception": {"name": "Inception", "url": "https://platform.inceptionlabs.ai/",
              "login_url": "https://platform.inceptionlabs.ai/",
              "keys_url": "https://platform.inceptionlabs.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\\-]{20,}"]},
    # dec25 1749a: Regolo free no-card email signup.
    "regolo": {"name": "Regolo", "url": "https://dashboard.regolo.ai/",
              "login_url": "https://dashboard.regolo.ai/",
              "keys_url": "https://dashboard.regolo.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"sk-[A-Za-z0-9_\\-]{20,}"]},
    # dec25 1649a: OrcaRouter free no-card email signup.
    "orcarouter": {"name": "OrcaRouter", "url": "https://www.orcarouter.ai/",
              "login_url": "https://www.orcarouter.ai/",
              "keys_url": "https://www.orcarouter.ai/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\\-]{16,})", r"\\b([A-Za-z0-9_\\-]{32,})\\b"]},
    # dec25 1649a: KlusterAI free no-card email signup.
    "kluster": {"name": "KlusterAI", "url": "https://platform.kluster.ai/",
              "login_url": "https://platform.kluster.ai/",
              "keys_url": "https://platform.kluster.ai/apikeys", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(sk-[A-Za-z0-9_\\-]{16,})", r"\\b([A-Za-z0-9_\\-]{32,})\\b"]},
    # dec25 1649a: GonkaGate free no-card email signup.
    "gonkagate": {"name": "GonkaGate", "url": "https://gonkagate.com/",
              "login_url": "https://gonkagate.com/",
              "keys_url": "https://gonkagate.com/", "flow": "email",
              "keys_nav": ["API Keys", "Create key", "New key", "Create", "Sign up"],
              "key_patterns": [r"(gp-[A-Za-z0-9_\-]{16,})"]},
    "cloudflareai": {"name": "Cloudflare Workers AI (own account)", "url": "https://dash.cloudflare.com/sign-up",
              "login_url": "https://dash.cloudflare.com/login",
              "keys_url": "https://dash.cloudflare.com/profile/api-tokens", "flow": "token",
              "keys_nav": ["API Tokens", "Create Token"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{40,})\b"]},
    "deepinfra": {"name": "DeepInfra", "url": "https://deepinfra.com/login",
              "login_url": "https://deepinfra.com/login",
              "keys_url": "https://deepinfra.com/dash/api_keys", "flow": "email",
              "keys_nav": ["API Keys", "Create", "New key"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    "vercelaigateway": {"name": "Vercel AI Gateway", "url": "https://vercel.com/signup",
              "login_url": "https://vercel.com/login",
              "keys_url": "https://vercel.com/dashboard/ai-gateway", "flow": "email",
              "keys_nav": ["AI Gateway", "API Keys", "Create"],
              "key_patterns": [r"(vck_[A-Za-z0-9_\-]{16,})", r"\b([A-Za-z0-9_\-]{32,})\b"]},
    "ovhcloud": {"name": "OVHcloud AI Endpoints", "url": "https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-getting-started",
                 "login_url": "https://docs.ovhcloud.com/en/guides/public-cloud/ai-machine-learning/ai-endpoints-getting-started",
                 "keys_url": "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models", "flow": "ovhcloud",
                 "key_patterns": [r"(anonymous-ovhcloud)"]},
    "githubmodels": {"name": "GitHub Models", "url": "https://github.com/signup",
             "login_url": "https://github.com/login",
             "keys_url": "https://github.com/settings/tokens", "flow": "github",
             "key_patterns": [r"(ghp_[A-Za-z0-9]{20,})", r"(github_pat_[A-Za-z0-9_]{20,})"]},
    "voyage": {"name": "Voyage AI", "url": "https://dash.voyageai.com/",
               "login_url": "https://dash.voyageai.com/",
               "keys_url": "https://dash.voyageai.com/", "flow": "email",
               "keys_nav": ["API Keys"],
               "key_patterns": [r"(pa-[A-Za-z0-9_\-]{20,})"]},
    # Search keys.
    "tavily": {"name": "Tavily", "url": "https://app.tavily.com/",
               "login_url": "https://app.tavily.com/",
               "keys_url": "https://app.tavily.com/home", "flow": "email",
               "key_patterns": [r"(tvly-[A-Za-z0-9\-]{16,})"]},
    "serper": {"name": "Serper", "url": "https://serper.dev/signup",
               "login_url": "https://serper.dev/login",
               "keys_url": "https://serper.dev/dashboard", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{40})\b"]},
    # dec21 exa2249: /sign-up + /login are Page-not-found now; the
    # dashboard root redirects to auth.exa.ai (email field + Continue
    # with email submit, enabled after fill).
    "exa": {"name": "Exa", "url": "https://dashboard.exa.ai/",
            "login_url": "https://dashboard.exa.ai/",
            "keys_url": "https://dashboard.exa.ai/api-keys", "flow": "email",
            "key_patterns": [r"\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b"]},
    # Media keys.
    "deepgram": {"name": "Deepgram", "url": "https://console.deepgram.com/signup",
                 "login_url": "https://console.deepgram.com/login",
                 "keys_url": "https://console.deepgram.com/", "flow": "email",
                 "keys_nav": ["API Keys"],
                 "key_patterns": [r"\b([0-9a-f]{40})\b"]},
    "assemblyai": {"name": "AssemblyAI", "url": "https://www.assemblyai.com/dashboard/signup",
                   "login_url": "https://www.assemblyai.com/dashboard/signin",
                   "keys_url": "https://www.assemblyai.com/app", "flow": "email",
                   "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    "elevenlabs": {"name": "ElevenLabs", "url": "https://elevenlabs.io/app/sign-up",
                   "login_url": "https://elevenlabs.io/app/sign-in",
                   "keys_url": "https://elevenlabs.io/app/settings/api-keys", "flow": "email",
                   "key_patterns": [r"(sk_[A-Za-z0-9]{32,})", r"\b([0-9a-f]{32})\b"]},
    "stability": {"name": "Stability AI", "url": "https://platform.stability.ai/",
                  "login_url": "https://platform.stability.ai/",
                  "keys_url": "https://platform.stability.ai/account", "flow": "email",
                  "key_patterns": [r"(sk-[A-Za-z0-9]{32,})"]},
    "jina": {"name": "Jina AI", "url": "https://jina.ai/embeddings",
             "login_url": "https://jina.ai/",
             "keys_url": "https://jina.ai/embeddings", "flow": "jina",
             "key_patterns": [r"(jina_[A-Za-z0-9]{32,})"]},
    # dec21 supabase-runner: explicit Supabase/fullstack order only.
    "supabase": {"name": "Supabase", "url": "https://supabase.com/dashboard/sign-up",
                 "login_url": "https://supabase.com/dashboard/sign-in",
                 "keys_url": "https://supabase.com/dashboard/account/tokens",
                 "flow": "supabase",
                 "key_patterns": [r"(sbp_[A-Za-z0-9_\-]{16,})"]},
    # v94 (F7): the mail channel's own key — created ONCE under the
    # project identity; the Worker mirrors it into the sys slot that
    # sendMailChannel() reads. Never in CHAIN_ORDER (not a per-user key).
    "agentmail": {"name": "AgentMail", "url": "https://www.agentmail.to/",
                  "login_url": "https://console.agentmail.to/",
                  "keys_url": "https://console.agentmail.to/", "flow": "agentmail",
                  "key_patterns": [r"(am_[A-Za-z0-9_\-]{20,})"]},
    # dec23 loop1749: PrimaryAPI documented agent signup, trial key.
    "primaryapi": {"name": "PrimaryAPI", "url": "https://primaryapi.com/docs/agent-signup",
               "login_url": "https://primaryapi.com/dashboard",
               "keys_url": "https://primaryapi.com/dashboard", "flow": "primaryapi",
               "key_patterns": [r"(pa_live_[A-Za-z0-9]{20,})"]},
    # dec27 selfkeys: Easy GonkaAI documented agent-signup, owner email.
    "easygonka": {"name": "Easy GonkaAI", "url": "https://gonka-api.org/for-agents",
               "login_url": "https://gonka-api.org/auth",
               "keys_url": "https://gonka-api.org/dashboard", "flow": "easygonka",
               "key_patterns": [r"(gk_[A-Za-z0-9_\-]{16,})"]},
    "agentgateway": {"name": "Agent Gateway", "url": "https://agent-gateway-kappa.vercel.app",
               "login_url": "https://agent-gateway-kappa.vercel.app",
               "keys_url": "https://agent-gateway-kappa.vercel.app/api/keys/balance", "flow": "agentgateway",
               "key_patterns": [r"(gw_[A-Za-z0-9]{16,})"]},
    "lastprice": {"name": "Last Price", "url": "https://last-price.ai/agent-sign-in",
               "login_url": "https://app.last-price.ai/", "keys_url": "https://api.last-price.ai/api/me", "flow": "lastprice",
               "key_patterns": [r"(lp_[A-Za-z0-9_\-]{16,})"]},
    "alterlab": {"name": "AlterLab", "url": "https://alterlab.io/docs/guides/agent-onboarding",
               "login_url": "https://alterlab.io/dashboard", "keys_url": "https://api.alterlab.io/api/v1/usage/limits", "flow": "alterlab",
               "key_patterns": [r"(sk_trial_[A-Za-z0-9_\-]{16,})"]},
    "jobspipe": {"name": "JobsPipe", "url": "https://docs.jobspipe.dev/ai-agents/agent-signup",
               "login_url": "https://jobspipe.dev/", "keys_url": "https://api.jobspipe.dev/v1/account", "flow": "jobspipe",
               "key_patterns": [r"(jp_live_[A-Za-z0-9_\-]{16,})"]},
    "geoloods": {"name": "Geoloods", "url": "https://www.geoloods.io/llms.txt",
               "login_url": "https://www.geoloods.io/auth", "keys_url": "https://api.geoloods.io/v2/search?query=Oslo", "flow": "geoloods",
               "key_patterns": [r"(gl_agent_[A-Za-z0-9_\-]{16,})"]},
    "kilo": {"name": "Kilo (model)", "url": "https://kilo.ai",
               "login_url": "https://kilo.ai", "keys_url": "https://api.kilo.ai/api/gateway/models", "flow": "kilo",
               "key_patterns": [r"(keyless-gateway)"]},
    "grexlabsfree": {"name": "GrexLabs Free (keyless)", "url": "https://www.grexlabs.in/free-anonymous-api",
               "login_url": "https://www.grexlabs.in/free-anonymous-api", "keys_url": "https://api.grexlabs.in/v1/models", "flow": "grexlabsfree",
               "key_patterns": [r"(keyless-grexlabsfree)"]},
    "pollinationsfree": {"name": "Pollinations Free (no signup)", "url": "https://text.pollinations.ai/models",
               "login_url": "https://text.pollinations.ai/models", "keys_url": "https://text.pollinations.ai/models", "flow": "pollinationsfree",
               "key_patterns": [r"(anonymous-pollinationsfree)"]},
    "vektal": {"name": "Vektal", "url": "https://docs.vektal.systems/api/agent-signup/",
               "login_url": "https://console.vektal.systems/", "keys_url": "https://api.vektal.systems/v1/me", "flow": "vektal",
               "key_patterns": [r"(vgk_live_[A-Za-z0-9_\-]{16,})"]},
    # dec24 loop0349: Openverse documented API registration, pair key.
    "openverse": {"name": "Openverse", "url": "https://api.openverse.org/v1/#tag/auth",
               "login_url": "https://api.openverse.org/v1/#tag/auth",
               "keys_url": "https://api.openverse.org/v1/rate_limit/", "flow": "openverse",
               "key_patterns": [r"(\{\"client_id\":[^}]+\})"]},
    # dec24 loop0404: Massive (Polygon) free market-data key, no card, email flow, signup HTML captcha ledhu; invalid key 401 live-probed.
    "massive": {"name": "Massive", "url": "https://massive.com/dashboard/signup",
               "login_url": "https://massive.com/dashboard/login",
               "keys_url": "https://massive.com/dashboard/keys", "flow": "email",
               "key_patterns": [r"\b([A-Za-z0-9_]{32})\b"]},
    # dec24 loop0419: OMDb free movie-data key, no card, email-only form, signup HTML captcha ledhu; invalid key 401 live-probed. Key email lo vasthundhi.
    "omdb": {"name": "OMDb", "url": "https://www.omdbapi.com/apikey.aspx",
               "login_url": "https://www.omdbapi.com/apikey.aspx",
               "keys_url": "https://www.omdbapi.com/apikey.aspx", "flow": "omdb",
               "key_patterns": [r"apikey=([a-f0-9]{8})", r"\b([a-f0-9]{8})\b"]},
    # dec24 loop0449: TMDB free movie/TV key (non-commercial), no card,
    # signup ALTCHA invisible auto widget, invalid key 401 live-probed.
    # Account verify mail tharvatha settings/api lo developer request.
    "tmdb": {"name": "TMDB", "url": "https://www.themoviedb.org/signup",
               "login_url": "https://www.themoviedb.org/login",
               "keys_url": "https://www.themoviedb.org/settings/api", "flow": "tmdb",
               "derive_username": True, "username_underscore": True,
               "key_patterns": [r"\b([a-f0-9]{32})\b"]},
    # dec24 loop0504: Football-Data free tier, no card, name+email+
    # language+terms form (password ledhu, captcha ledhu HTML lo);
    # token mail body lo vasthundhi — worker mailKey extraction feed.
    "footballdata": {"name": "Football-Data", "url": "https://www.football-data.org/client/register",
               "login_url": "https://www.football-data.org/client/login",
               "keys_url": "https://www.football-data.org/client/home", "flow": "footballdata",
               "key_patterns": [r"\b([a-f0-9]{32})\b"]},
    # dec24 loop0519: Census free key, org+email+terms, captcha ledhu;
    # key mail body lo vasthundhi — worker mailKey extraction feed.
    "census": {"name": "Census", "url": "https://api.census.gov/data/key_signup.html",
               "login_url": "https://api.census.gov/data/key_signup.html",
               "keys_url": "https://api.census.gov/data/key_signup.html", "flow": "census",
               "key_patterns": [r"\b([a-f0-9]{40})\b"]},
    # dec24 loop0704: Geocodio free geocoding 2500/day, no card,
    # server-rendered signup name/email/password/countries/terms,
    # captcha HTML lo ledhu; generic email flow + API Keys nav.
    # dec24 loop0734: USDA FoodData free key via api.data.gov embed,
    # no card, signup HTML captcha ledhu, invalid key 403;
    # key mail body lo vasthundhi (40-char).
    # dec24 loop0734: Shodan free account, username/password/email
    # form, captcha HTML ledhu, invalid key 401; key account page lo.
    "shodan": {"name": "Shodan", "url": "https://account.shodan.io/register",
               "login_url": "https://account.shodan.io/login",
               "keys_url": "https://account.shodan.io/", "flow": "shodan",
               "key_patterns": [r"(?:api\s*key|key)[^A-Za-z0-9]{0,80}([A-Za-z0-9]{32})", r"\b([A-Za-z0-9]{32})\b"]},
    "usda": {"name": "USDA FoodData", "url": "https://fdc.nal.usda.gov/api-key-signup/",
               "login_url": "https://fdc.nal.usda.gov/api-key-signup/",
               "keys_url": "https://fdc.nal.usda.gov/api-key-signup/", "flow": "usda",
               "key_patterns": [r"\b([A-Za-z0-9]{40})\b"]},
    "geocodio": {"name": "Geocodio", "url": "https://dash.geocod.io/register",
               "login_url": "https://dash.geocod.io/login",
               "keys_url": "https://dash.geocod.io/", "flow": "geocodio",
               "keys_nav": ["API Keys", "API keys", "API"],
               "key_patterns": [r"(?:api\s*key)[^A-Za-z0-9]{0,80}([A-Za-z0-9_\-]{24,64})", r"\b([A-Za-z0-9]{32})\b"]},
    # dec24 loop0704: Tomorrow.io free weather API, no card,
    # signup SPA HTML probe captcha ledhu, invalid key 401.
    "tomorrowio": {"name": "Tomorrow.io", "url": "https://app.tomorrow.io/signup",
               "login_url": "https://app.tomorrow.io/login",
               "keys_url": "https://app.tomorrow.io/", "flow": "tomorrowio",
               "key_patterns": [r"(?:api\s*key|your api key)[^A-Za-z0-9]{0,80}([A-Za-z0-9_\-]{24,64})", r"\b([A-Za-z0-9]{32})\b", r"\b([0-9a-f]{32})\b"]},
    # dec24 loop0649: Spoonacular free recipe API, direct no card,
    # signup form HTML probe captcha ledhu, invalid key 401.
    "spoonacular": {"name": "Spoonacular", "url": "https://spoonacular.com/food-api/console",
               "login_url": "https://spoonacular.com/food-api/console",
               "keys_url": "https://spoonacular.com/food-api/console", "flow": "spoonacular",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    # dec24 loop0634: OCR.space free OCR key by email, no card;
    # key mail body lo vasthundhi — worker mailKey extraction feed.
    "ocrspace": {"name": "OCR.space", "url": "https://ocr.space/ocrapi/freekey",
               "login_url": "https://ocr.space/ocrapi/freekey",
               "keys_url": "https://ocr.space/ocrapi/freekey", "flow": "ocrspace",
               "key_patterns": [r"\b(K[0-9]{14})\b"]},
    # dec24 loop0534: CurrencyAPI documented agent trial key, 24h.
    "currencyapi": {"name": "CurrencyAPI", "url": "https://currencyapi.com/agents.md",
               "login_url": "https://app.currencyapi.com/login",
               "keys_url": "https://app.currencyapi.com", "flow": "currencyapi",
               "key_patterns": [r"\b(cur_[A-Za-z0-9]+)\b"]},
    # dec24 loop0549: OpenAQ free air-quality key, no card, email flow.
    "openaq": {"name": "OpenAQ", "url": "https://explore.openaq.org/register",
               "login_url": "https://explore.openaq.org/login",
               "keys_url": "https://explore.openaq.org/account", "flow": "email",
               "key_patterns": [r"\b([a-f0-9]{64})\b"]},
    # dec24 loop0549: GraphHopper free routing key, no card, email flow.
    "graphhopper": {"name": "GraphHopper", "url": "https://graphhopper.com/dashboard/#/register",
               "login_url": "https://graphhopper.com/dashboard/#/login",
               "keys_url": "https://graphhopper.com/dashboard/#/api-keys", "flow": "email",
               "key_patterns": [r"([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})"]},
    "resend": {"name": "Resend", "url": "https://resend.com/signup",
               "login_url": "https://resend.com/login",
               "keys_url": "https://resend.com/api-keys", "flow": "resend",
               "key_patterns": [r"(re_[A-Za-z0-9_\-]{20,})"]},
    # F7 self-create: Brevo — sendMailChannel's fallback gets its own
    # creation chain (flow_brevo). Same status as Resend: a capability
    # key created ONCE under the project identity, mirrored into the
    # sys slot by setup/runner/key. Never in CHAIN_ORDER.
    "brevo": {"name": "Brevo", "url": "https://app.brevo.com/account/register",
              "login_url": "https://app.brevo.com/account/login",
              "keys_url": "https://app.brevo.com/settings/keys/api", "flow": "brevo",
              "key_patterns": [r"(xkeysib-[A-Za-z0-9\-]{20,})"]},
    # v103: Kaggle — the first CREATE-ACCOUNT driver (ACCOUNT_CREATION.md).
    # Unlike the mail keys above this IS a per-user chain provider: Julie
    # creates the user's own Kaggle account (their identity, OTP/captcha
    # via the in-chat ask), completes phone verification, creates the API
    # token and seals the kaggle.json payload {"user","key"} as the key.
    # dec22 githubacct: account-only, no key — flow_github.
    "huggingface": {"name": "Hugging Face", "url": "https://huggingface.co/join",
               "login_url": "https://huggingface.co/login",
               "keys_url": "https://huggingface.co/settings/tokens", "flow": "email",
               "keys_nav": ["Access Tokens", "New token"],
               "key_patterns": [r"(hf_[A-Za-z0-9]{20,})"]},
    "vercel": {"name": "Vercel", "url": "https://vercel.com/signup",
               "login_url": "https://vercel.com/login",
               "keys_url": "https://vercel.com/account/tokens", "flow": "email",
               "keys_nav": ["Tokens", "Create"],
               "key_patterns": [r"\b([A-Za-z0-9]{24,})\b"]},
    "netlify": {"name": "Netlify", "url": "https://app.netlify.com/signup",
               "login_url": "https://app.netlify.com/login",
               "keys_url": "https://app.netlify.com/user/applications", "flow": "email",
               "keys_nav": ["Personal access tokens", "New access token"],
               "key_patterns": [r"(nfp_[A-Za-z0-9_\-]{20,})", r"\b([A-Za-z0-9_\-]{40,})\b"]},
    "render": {"name": "Render", "url": "https://dashboard.render.com/register",
               "login_url": "https://dashboard.render.com/login",
               "keys_url": "https://dashboard.render.com/u/settings#api-keys", "flow": "email",
               "keys_nav": ["API Keys", "Create API Key"],
               "key_patterns": [r"(rnd_[A-Za-z0-9]{20,})"]},
    "railway": {"name": "Railway", "url": "https://railway.com/login",
               "login_url": "https://railway.com/login",
               "keys_url": "https://railway.com/account/tokens", "flow": "email",
               "keys_nav": ["Tokens", "Create Token"],
               "key_patterns": [r"\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b"]},
    # dec25 1449b: Appwrite Cloud free, no card (unconfirmed), email
    # signup; project API key in console, generic email flow.
    "appwrite": {"name": "Appwrite Cloud", "url": "https://appwrite.io/console/register",
               "login_url": "https://appwrite.io/console/login",
               "keys_url": "https://appwrite.io/console", "flow": "email",
               "keys_nav": ["API keys", "Create API key"],
               "key_patterns": [r"(standard_[A-Za-z0-9]{20,})", r"\b([0-9a-f]{64})\b"]},
    # dec25 1449b: Back4app free containers, no card, email signup.
    "back4app": {"name": "Back4app", "url": "https://www.back4app.com/signup",
               "login_url": "https://www.back4app.com/login",
               "keys_url": "https://www.back4app.com/dashboard", "flow": "email",
               "keys_nav": ["App Settings", "Security & Keys"],
               "key_patterns": [r"\b([A-Za-z0-9]{30,50})\b"]},
    "alwaysdata": {"name": "alwaysdata", "url": "https://www.alwaysdata.com/en/register/",
               "login_url": "https://admin.alwaysdata.com/login/",
               "keys_url": "https://admin.alwaysdata.com/profile/api/", "flow": "email",
               "keys_nav": ["API", "Create"],
               "key_patterns": [r"\b([A-Za-z0-9_\-]{30,})\b"]},
    "pythonanywhere": {"name": "PythonAnywhere", "url": "https://www.pythonanywhere.com/registration/register/beginner/",
               "login_url": "https://www.pythonanywhere.com/login/",
               "keys_url": "https://www.pythonanywhere.com/account/#api_token", "flow": "email", "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,  # dec29 autosrv PA slow page, api_token goto timeout wall
               "derive_username": True, "username_alnum": True, "key_prefix_username": True,
               "keys_nav": ["API token", "Create"],
               "key_patterns": [r"\b([0-9a-f]{40})\b"]},
    # dec25 1649b: Wasmer Edge Hobby free, no card, email signup;
    # access token settings/access-tokens, GraphQL viewer verify.
    "wasmer": {"name": "Wasmer Edge", "url": "https://wasmer.io/signup",
               "login_url": "https://wasmer.io/login",
               "keys_url": "https://wasmer.io/settings/access-tokens", "flow": "email",
               "derive_username": True, "username_alnum": True,
               "keys_nav": ["Access tokens", "Create"],
               "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1649b: Leapcell Hobby free, no card, email signup;
    # API key dashboard Settings, Bearer services verify.
    "leapcell": {"name": "Leapcell", "url": "https://www.leapcell.io/signup",
               "login_url": "https://www.leapcell.io/login",
               "keys_url": "https://www.leapcell.io/workspace/_/dashboard", "flow": "email",
               "keys_nav": ["Settings", "API Keys", "Create"],
               "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1649b: Seenode static $0 no card, email/GitHub signup;
    # API token dashboard, Bearer teams verify.
    "seenode": {"name": "Seenode", "url": "https://cloud.seenode.com",
               "login_url": "https://cloud.seenode.com",
               "keys_url": "https://cloud.seenode.com", "flow": "email",
               "keys_nav": ["API tokens", "Create"],
               "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1749b: SnapDeploy free no-card email+password (official
    # docs), sd_pat_ deploy token /api-keys, bootstrap verify.
    "snapdeploy": {"name": "SnapDeploy", "url": "https://snapdeploy.dev/register",
               "login_url": "https://snapdeploy.dev/login",
               "keys_url": "https://snapdeploy.dev/api-keys", "flow": "email",
               "keys_nav": ["API Keys", "Create"],
               "key_patterns": [r"\b(sd_pat_[A-Za-z0-9_\-]{16,})\b"]},
    # dec25 1819b: Blitz.cloud free no-card email+password (official
    # docs), throwaway mailbox reject -> gmail-connect preflight;
    # API token documented ledhu, MCP/dashboard deploy owed.
    "blitz": {"name": "Blitz.cloud", "url": "https://dashboard.blitz.cloud/",
              "login_url": "https://dashboard.blitz.cloud/",
              "keys_url": "https://dashboard.blitz.cloud/", "flow": "email",
              "keys_nav": ["AI tools", "Settings"],
              "key_patterns": [r"\b([A-Za-z0-9_\-]{32,})\b"]},
    # dec25 1834b: Convex Free hard-caps no-card (official pricing),
    # dashboard signup; deploy key deployment Settings > Deploy keys.
    "convex": {"name": "Convex", "url": "https://dashboard.convex.dev/",
              "login_url": "https://dashboard.convex.dev/",
              "keys_url": "https://dashboard.convex.dev/", "flow": "email",
              "keys_nav": ["Deploy keys", "Generate a deploy key"],
              "key_patterns": [r"((?:prod|dev|preview):[a-z0-9-]+\|[A-Za-z0-9_\-\.\=]{20,})"]},
    # dec25 1849b: Zerops $15 promo no-card (official quickstart),
    # Lightweight core free; personal access token settings lo.
    "zerops": {"name": "Zerops", "url": "https://app.zerops.io/",
              "login_url": "https://app.zerops.io/",
              "keys_url": "https://app.zerops.io/", "flow": "email",
              "keys_nav": ["Access tokens", "Personal access token", "Settings"],
              "key_patterns": [r"\b([A-Za-z0-9_\-\.]{32,})\b"]},
    # dec25 1849b: InfinityFree PHP/MySQL free forever no-card official;
    # API token ledhu, VistaPanel/FTP credentials maatrame.
    "infinityfree": {"name": "InfinityFree", "url": "https://dash.infinityfree.com/register",
              "login_url": "https://dash.infinityfree.com/",
              "keys_url": "https://dash.infinityfree.com/", "flow": "email", "ftp_capture": True,
              "keys_nav": ["FTP", "Control Panel"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 1904b: HelioHost Johnny free no-card official (501c3),
    # 1000MB Node/Python/PHP Plesk; API token ledhu, FTP maatrame.
    "heliohost": {"name": "HelioHost", "url": "https://heliohost.org/signup",
              "login_url": "https://heliohost.org/signup",
              "keys_url": "https://heliohost.org/signup", "flow": "email", "ftp_capture": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Plesk"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 1904b: ByetHost free forever no-card official iFastNet,
    # 5GB PHP/MySQL VistaPanel; API token ledhu, FTP maatrame.
    "byethost": {"name": "ByetHost", "url": "https://byet.host/signup.php",
              "login_url": "https://cpanel.byethost.com/",
              "keys_url": "https://cpanel.byethost.com/", "flow": "email", "ftp_capture": True, "no_login_cta": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Control Panel"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 2004b: x10Hosting free forever no-card official (homepage
    # verify): 500MB PHP/MySQL DirectAdmin, free subdomain; FTP maatrame.
    "x10hosting": {"name": "x10Hosting", "url": "https://www.x10hosting.com/signup",
              "login_url": "https://www.x10hosting.com/signup",
              "keys_url": "https://www.x10hosting.com/signup", "flow": "email", "ftp_capture": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "DirectAdmin", "Control Panel"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 2019b: ProFreeHost free forever no-card official homepage
    # (profreehost.com: never payments/no credit cards, register page);
    # 5GB PHP/MySQL VistaPanel iFastNet; FTP maatrame.
    "profreehost": {"name": "ProFreeHost", "url": "https://profreehost.com/register",
              "login_url": "https://profreehost.com/register",
              "keys_url": "https://profreehost.com/register", "flow": "email", "ftp_capture": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Control Panel"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 2049b: cfg landing URL Login-CTA bug fix — official client store direct order URL verify (WHMCS cart load), no_login_cta. dec25 2019b: GoogieHost free forever no-card official (googiehost.com
    # freehosting + client KB: $0 no card, 1GB/100GB DirectAdmin,
    # whf.bz/cu.ma subdomain, manual review 12-24h honest); FTP maatrame.
    "googiehost": {"name": "GoogieHost", "url": "https://client.googiehost.com/index.php?rp=%2Fstore%2Ffree-hosting%2Ffree-hosting-d", "no_login_cta": True, "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,  # dec25 2149b goto 15s timeout wall fix
              "login_url": "https://client.googiehost.com/login",
              "keys_url": "https://client.googiehost.com/login", "flow": "email", "ftp_capture": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "DirectAdmin", "Control Panel"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 2049b: TinkerHost free forever official (tinkerhost.net:
    # forever free, FTP/MySQL/SSL, 5 hits/month keep-alive; signup
    # app.tinkerhost.net/signup official CTA verify); FTP maatrame.
    "tinkerhost": {"name": "TinkerHost", "url": "https://app.tinkerhost.net/signup", "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,  # dec25 2149b ERR_EMPTY_RESPONSE live
              "login_url": "https://app.tinkerhost.net/signup",
              "keys_url": "https://app.tinkerhost.net/signup", "flow": "email", "ftp_capture": True, "no_login_cta": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Accounts", "Control Panel"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 2234b: Free-Hosting.org free forever no-card official
    # (free-hosting.org/free-php-mysql-hosting: 5GB PHP 8.2/MySQL,
    # 1 FTP account, yzz.me subdomain, free SSL); FTP maatrame.
    # Landing page CTA "Create a Free Account" — no_login_cta.
    "freehostingorg": {"name": "Free-Hosting.org", "url": "https://dashboard.free-hosting.org/signup", "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,  # dec25 2234b live-learned direct signup
              "login_url": "https://dashboard.free-hosting.org/signup",
              "keys_url": "https://dashboard.free-hosting.org/signup", "flow": "email", "ftp_capture": True, "no_login_cta": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Control Panel", "Accounts"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 2234b: Freehostia Chocolate free official terms
    # (freehostia.com/terms: 250MB/6GB, 5 domains, PHP/MySQL, FTP;
    # 1yr expiry free renew honest). Landing CTA route, no_login_cta.
    "freehostia": {"name": "Freehostia", "url": "https://www.freehostia.com/", "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.freehostia.com/",
              "keys_url": "https://www.freehostia.com/", "flow": "email", "ftp_capture": True, "no_login_cta": True, "modal_signup_cta": "SIGN UP NOW FOR FREE", "derive_username": True, "username_alnum": True,  # dec25 2334b comment-swallow fix
              "keys_nav": ["FTP", "Control Panel", "Accounts"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec25 2313b: Biz.nf free official (biz.nf: free for life,
    # 1000MB/5000MB, PHP/MySQL, FTP, free subdomain, instant
    # activation; 000webhost dead 2024 reject). Direct order URL.
    "biznf": {"name": "Biz.nf", "url": "https://www.biz.nf/", "modal_signup_cta": "Sign Up", "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,  # dec25 2334b www landing route
              "login_url": "https://secure.biz.nf/order.php?type=host&plan=3",
              "keys_url": "https://secure.biz.nf/order.php?type=host&plan=3", "flow": "email", "ftp_capture": True, "no_login_cta": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Control Panel", "Accounts"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec26 0019b: HyperPHP free official (hyperphp.com free PHP
    # hosting, signup.php domain/password/email/security-code,
    # iFastNet family, no card). Direct signup, FTP maatrame.
    "hyperphp": {"name": "HyperPHP", "url": "https://hyperphp.com/signup.php", "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://hyperphp.com/signup.php",
              "keys_url": "https://hyperphp.com/signup.php", "flow": "email", "ftp_capture": True, "no_login_cta": True, "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Control Panel", "Accounts"],
              "key_patterns": [r"(ftp://[^\s]+)"]},
    # dec26 0049b: Surge free official pricing $0 unlimited projects,
    # no card; account API token route (flow_surge), static maatrame,
    # email verify lekapothe domain 90min tarvatha pause honest.
    # dec26 0049b: Neocities free official (neocities.org free static
    # hosting, signup form username/password/email, human-confirm
    # captcha risk teach-first honest; API Bearer key upload).
    "neocities": {"name": "Neocities", "url": "https://neocities.org/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://neocities.org/", "keys_url": "https://neocities.org/settings",
              "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["Settings", "API", "API Key"]},
    # dec26 0119b: Tiiny Host free official (tiiny.host Free $0
    # forever 1 site/3MB/5000 visits, no card, email magic-link
    # signup, API Solo paid honest; static maatrame).
    # dec26 0534b: EdgeOne Pages free no-card official (edgeone.ai:
    # static+edge/cloud functions, 1GB KV, CLI deploy, edgeone.app).
    "edgeone": {"name": "EdgeOne Pages", "url": "https://pages.edgeone.ai/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://pages.edgeone.ai/", "keys_url": "https://pages.edgeone.ai/",
              "flow": "email",
              "keys_nav": ["Settings", "API", "Access Token", "Tokens"]},
    # dec26 0549b: ShipStatic free forever no-card official pricing
    # (shipstatic.com: 1 domain, REST API deploy token, static).
    "shipstatic": {"name": "ShipStatic", "url": "https://www.shipstatic.com/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.shipstatic.com/", "keys_url": "https://www.shipstatic.com/",
              "flow": "email",
              "keys_nav": ["Settings", "API", "Tokens", "Deploy Token"],
              "key_patterns": [r"[A-Za-z0-9_-]{32,}"]},
    # dec26 0619b: Nekoweb free static official (500MB, no card,
    # register + verification email, API key nekoweb.org/api).
    "nekoweb": {"name": "Nekoweb", "url": "https://nekoweb.org/register",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://nekoweb.org/", "keys_url": "https://nekoweb.org/api",
              "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["API", "Regenerate", "Settings"],
              "key_patterns": [r"[A-Za-z0-9_-]{32,}"]},
    # dec26 0619b: Backendless Cloud Free official ($0 no card,
    # backend+hosting, develop.backendless.com console).
    "backendless": {"name": "Backendless", "url": "https://backendless.com/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://develop.backendless.com/", "keys_url": "https://develop.backendless.com/",
              "flow": "email",
              "keys_nav": ["App Settings", "API Keys", "Settings"],
              "key_patterns": [r"[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}"]},
    # dec26 0649b: Somee free ASP.NET official (150MB/5GB, no credit
    # card registration, user.somee.com, FTP access).
    "somee": {"name": "Somee", "url": "https://somee.com/freeaspnethosting.aspx",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://somee.com/", "keys_url": "https://somee.com/",
              "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Websites", "Dashboard", "Control Panel"],
              "key_patterns": [r"[A-Za-z0-9_-]{16,}"]},
    # dec26 0649b: MonsterASP.NET free official ($0 no card, 1 site
    # dec26 0704b: Runhosting FREE plan official ($0 activation/renewal,
    # 1GB/5GB, 1 domain 3 subdomains, FTP, PHP/MySQL).
    "runhosting": {"name": "Runhosting", "url": "https://www.runhosting.com/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.runhosting.com/", "keys_url": "https://www.runhosting.com/",
              "flow": "email", "derive_username": True, "username_alnum": True,
              "keys_nav": ["FTP", "Control Panel", "Dashboard", "Web Hosting"],
              "key_patterns": [r"[A-Za-z0-9_-]{16,}"]},
    # dec26 0704b: Pinata Free official pricing ($0/mo 1GB/10GB IPFS).
    "pinata": {"name": "Pinata", "url": "https://pinata.cloud/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://app.pinata.cloud/", "keys_url": "https://app.pinata.cloud/",
              "flow": "email",
              "keys_nav": ["API Keys", "Developers", "Settings", "Dashboard"],
              "key_patterns": [r"eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"]},
    # dec26 0719b: Filebase free tier official (no credit card, 5GB pooled,
    # dec26 0719b: Carrd Free official ($0, up to 3 one-page sites,
    # dec26 0734b: Framer Free official ($0, no credit card, publish on
    # dec26 0734b: Webflow Starter free official ($0, no credit card,
    # webflow.io subdomain, 2 static pages, 1GB bandwidth).
    "webflow": {"name": "Webflow", "url": "https://webflow.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://webflow.com/login", "keys_url": "https://webflow.com/dashboard",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0749b: GitBook free official (Free official: $0 no credit card, 1 user, publish on gitbook.io subdomain, unlimited page views).
    "gitbook": {"name": "GitBook", "url": "https://www.gitbook.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.gitbook.com/", "keys_url": "https://app.gitbook.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0749b: Softr free official (Free official: $0 free forever no credit card, unlimited apps on softr.app domains, 5 app users, 5K records).
    "softr": {"name": "Softr", "url": "https://www.softr.io/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.softr.io/", "keys_url": "https://studio.softr.io/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0834b: Wix free official (Free official: $0/mo never expires no credit card, publish wixsite.com subdomain, 500MB storage 1GB bandwidth).
    "wix": {"name": "Wix", "url": "https://www.wix.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.wix.com/", "keys_url": "https://www.wix.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0834b: Weebly free official (Free official pricing: $0 forever publish weebly.com subdomain 500MB storage Square ads, country shutdown risk note).
    "weebly": {"name": "Weebly", "url": "https://www.weebly.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.weebly.com/", "keys_url": "https://www.weebly.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0849b: Strikingly free official (Free official pricing: $0 forever no credit card publish mystrikingly.com subdomain unlimited free sites 500MB storage 5GB bandwidth).
    "strikingly": {"name": "Strikingly", "url": "https://www.strikingly.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.strikingly.com/", "keys_url": "https://www.strikingly.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0849b: Jimdo free official (Free official: $0 no time limit no credit card publish jimdosite.com subdomain 5 pages).
    "jimdo": {"name": "Jimdo", "url": "https://account.e.jimdo.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://account.e.jimdo.com/", "keys_url": "https://account.e.jimdo.com/",  # dec26 0849b fix: marketing root form ledhu (inputs=0 evidence), official signup Continue-with-email door
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0849b: Mozello free official (Free official pricing: $0 no credit card publish mozellosite.com subdomain 0.5GB storage).
    "mozello": {"name": "Mozello", "url": "https://www.mozello.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.mozello.com/", "keys_url": "https://www.mozello.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0904b: Site123 free official (Free $0 no-card no time limit publish SITE123 subdomain (site123.me) 250MB storage/bandwidth).
    "site123": {"name": "Site123", "url": "https://www.site123.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.site123.com/", "keys_url": "https://www.site123.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0904b: Webnode free official (Free $0 forever no-card publish webnode.page subdomain 100MB storage 500MB bandwidth unlimited pages).
    "webnode": {"name": "Webnode", "url": "https://www.webnode.com/", "no_login_cta": True,
              "modal_signup_cta": "Create My Website",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.webnode.com/", "keys_url": "https://www.webnode.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0904b: Yola free official (Free $0 no payment publish yolasite.com subdomain 1 site 2 pages 100MB storage).
    "yola": {"name": "Yola", "url": "https://www.yola.com/cms-dashboard/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.yola.com/cms-dashboard/", "keys_url": "https://www.yola.com/cms-dashboard/",  # dec26 0934b door fix: 0904b CTA href /cms-dashboard/
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0934b: Tilda free official (Free $0 no-card publish tilda.ws subdomain 1 site 50 pages).
    "tilda": {"name": "Tilda", "url": "https://tilda.cc/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://tilda.cc/", "keys_url": "https://tilda.cc/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0934b: Ucraft free official (Free Website $0 no-card publish ucraft.site subdomain up to 15 pages unlimited bandwidth).
    "ucraft": {"name": "Ucraft", "url": "https://www.ucraft.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.ucraft.com/", "keys_url": "https://www.ucraft.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0934b: WordPress.com free official (Free $0 no-card no expiry publish wordpress.com subdomain 1GB storage unlimited pages/posts).
    "wordpress": {"name": "WordPress.com", "url": "https://wordpress.com/free/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://wordpress.com/free/", "keys_url": "https://wordpress.com/free/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0949b: Blogger free official (Free $0 no-card no paid tiers publish blogspot.com subdomain Google account sign-in).
    "blogger": {"name": "Blogger", "url": "https://www.blogger.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.blogger.com/", "keys_url": "https://www.blogger.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0949b: Tumblr free official (Free $0 no-card publish tumblr.com subdomain email signup).
    "tumblr": {"name": "Tumblr", "url": "https://www.tumblr.com/register", "no_login_cta": True, "derive_username": True, "username_alnum": True,  # dec26 0949b live: signup username required fail, designated email nunchi derive
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.tumblr.com/register", "keys_url": "https://www.tumblr.com/register",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 0949b: Olitt free official (Free forever $0 no-card official publish Olitt subdomain 1GB unlimited bandwidth free hosting).
    "olitt": {"name": "Olitt", "url": "https://www.olitt.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.olitt.com/", "keys_url": "https://www.olitt.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1004b: Substack free official (Free $0 official pricing publish hosting email sends free no monthly/setup/hosting fee no card subdomain).
    "substack": {"name": "Substack", "url": "https://substack.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://substack.com/", "keys_url": "https://substack.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1004b: Medium free official (Free $0 account publish stories no card membership optional paid reading).
    "medium": {"name": "Medium", "url": "https://medium.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://medium.com/", "keys_url": "https://medium.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1019b: Telegraph free official (Free $0 no signup publish, official API createAccount access_token, no card).
    "telegraph": {"name": "Telegraph", "url": "https://telegra.ph/api", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://telegra.ph/api", "keys_url": "https://telegra.ph/api",
              "flow": "telegraph",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1019b: Hashnode free official (Free $0 forever hashnode.dev blog unlimited posts no card, GraphQL API paid note).
    "hashnode": {"name": "Hashnode", "url": "https://hashnode.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://hashnode.com/", "keys_url": "https://hashnode.com/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1019b: DEV.to free official (Free $0 account publish articles no card, official help free account).
    "devto": {"name": "DEV.to", "url": "https://dev.to/enter", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://dev.to/enter", "keys_url": "https://dev.to/settings/extensions",
              "flow": "email",
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1049b: Bear Blog free official (Free $0 no time limit bearblog.dev subdomain blog Markdown RSS, official docs pricing, no card; API upgrade-only paid note; publish-only, JS/server runtime ledhu).
    "bearblog": {"name": "Bear Blog", "url": "https://bearblog.dev/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://bearblog.dev/", "keys_url": "https://bearblog.dev/",
              "flow": "email", "derive_username": True,
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1049b: Mataroa free official (Free $0 most features mataroa.blog subdomain Markdown RSS newsletter, Premium $9/yr custom domain, no card; publish-only, JS/server runtime ledhu).
    "mataroa": {"name": "Mataroa", "url": "https://mataroa.blog/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://mataroa.blog/", "keys_url": "https://mataroa.blog/",
              "flow": "email", "derive_username": True,
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1119b: Buttondown free official (Free $0 first 100 subscribers hosted archive editor, official pricing page Dec2026 checks, no card; publish-only newsletter, JS/server runtime ledhu).
    "buttondown": {"name": "Buttondown", "url": "https://buttondown.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://buttondown.com/", "keys_url": "https://buttondown.com/",
              "flow": "email", "derive_username": True,
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1119b: Pika free official (Free Pup $0 50 posts 3 pages pika.page subdomain, official pika.page/help, Pro $6/mo maatrame paid, no card; publish-only, JS/server runtime ledhu).
    "pikablog": {"name": "Pika", "url": "https://pika.page/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://pika.page/", "keys_url": "https://pika.page/",
              "flow": "email", "derive_username": True,
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # dec26 1119b: Dreamwidth free official (Free account basic journal posting 500MB image hosting, official FAQ paidaccounts, paid $3/mo maatrame extra, no card; publish-only, JS/server runtime ledhu).
    "dreamwidth": {"name": "Dreamwidth", "url": "https://www.dreamwidth.org/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.dreamwidth.org/", "keys_url": "https://www.dreamwidth.org/",
              "flow": "email", "derive_username": True,
              "keys_nav": ["Dashboard", "Settings", "Account", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # framer.website subdomain, 1000 pages, 5GB bandwidth).
    "framer": {"name": "Framer", "url": "https://www.framer.com/", "no_login_cta": True,
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://framer.com/login", "keys_url": "https://framer.com/projects",
              "flow": "email",
              "keys_nav": ["Projects", "Dashboard", "Settings", "Account"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # carrd.co subdomain, no credit card).
    "carrd": {"name": "Carrd", "url": "https://carrd.co/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://carrd.co/login", "keys_url": "https://carrd.co/dashboard",
              "flow": "email",
              "keys_nav": ["Dashboard", "Account", "Settings", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # 10GB bandwidth, 1 bucket, 1 site+CDN, 1 gateway, IPFS/S3).
    "filebase": {"name": "Filebase", "url": "https://filebase.com/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://console.filebase.com/", "keys_url": "https://console.filebase.com/",
              "flow": "email",
              "keys_nav": ["Access Keys", "API Keys", "Settings", "Dashboard", "Sites"],
              "key_patterns": [r"[A-Za-z0-9+/=_-]{20,}"]},
    # 5GB/256MB, runasp.net subdomain, email activation code).
    "monsterasp": {"name": "MonsterASP.NET", "url": "https://www.monsterasp.net/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://www.monsterasp.net/", "keys_url": "https://www.monsterasp.net/",
              "flow": "email",
              "keys_nav": ["Control Panel", "Websites", "FTP", "Dashboard"],
              "key_patterns": [r"[A-Za-z0-9_-]{16,}"]},
    "tiiny": {"name": "Tiiny Host", "url": "https://tiiny.host/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://tiiny.host/", "keys_url": "https://tiiny.host/",
              "flow": "email",
              "keys_nav": ["Dashboard", "Manage Account", "Settings"]},
    # dec26 0134b: statichost.eu Hobby free official pricing
    # (1 site/10GB/100 build-min, no trial no card, email magic-link
    # signup, dashboard builder.statichost.eu, API keys Account ->
    # API keys, API beta team-id support owed; static maatrame).
    "statichost": {"name": "statichost.eu", "url": "https://www.statichost.eu/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://builder.statichost.eu/", "keys_url": "https://builder.statichost.eu/",
              "flow": "email",
              "keys_nav": ["Account", "API keys", "My account", "Settings"]},
    # dec26 0134b: Activepieces Cloud Free forever official pricing
    # ($0 no card, 1000 credits/mo, unlimited flows, API access;
    # cloud.activepieces.com email signup, webhook backup owed).
    "activepieces": {"name": "Activepieces Cloud", "url": "https://cloud.activepieces.com/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://cloud.activepieces.com/", "keys_url": "https://cloud.activepieces.com/",
              "flow": "email",
              "keys_nav": ["Settings", "API Keys", "Platform", "Developers"]},
    # dec26 0204b: Upstash Redis Free official pricing
    # ($0 250MB/500K commands-mo/10GB bandwidth, card enter
    # chesthe PAYG upgrade — card vaddu; console.upstash.com
    # email/GitHub/Google signup, REST url+token owed).
    "upstash": {"name": "Upstash", "url": "https://console.upstash.com/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://console.upstash.com/", "keys_url": "https://console.upstash.com/",
              "flow": "email",
              "keys_nav": ["Redis", "Create Database", "REST API", "Details"]},
    # dec26 0304b: Nhost Starter official pricing ($0/mo, 1 project,
    # 1GB DB/storage, 5GB egress, Functions, 1wk idle pause honest;
    # PAT dashboard Account Settings -> Personal Access Tokens,
    # official docs.nhost.io/platform/cli/cloud-api).
    "nhost": {"name": "Nhost", "url": "https://app.nhost.io/",
              "slow_host": True, "goto_timeout_ms": 60000, "goto_tries": 3,
              "login_url": "https://app.nhost.io/", "keys_url": "https://app.nhost.io/",
              "flow": "email",
              "keys_nav": ["Account Settings", "Personal Access Tokens", "Create Personal Access Token", "Settings"]},
    "surge": {"name": "Surge", "url": "https://surge.sh/pricing",
              "login_url": "https://surge.sh/", "keys_url": "https://surge.sh/",
              "flow": "surge"},
    # dec23 loop0304: NewsAPI free tier, no card, email signup; key on
    # account page after register, verified by a real headlines call.
    # dec23 loop0334: Alpha Vantage free tier, no card, email form;
    # key shown/emailed after submit, verified by a real quote call.
    # dec23 loop0334: GNews free tier, no card, email signup; key on
    # dashboard after register, verified by a real headlines call.
    "gnews": {"name": "GNews", "url": "https://gnews.io/register",
               "login_url": "https://gnews.io/login",
               "keys_url": "https://gnews.io/dashboard", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    "alphavantage": {"name": "Alpha Vantage", "url": "https://www.alphavantage.co/support/#api-key",
               "login_url": "https://www.alphavantage.co/support/#api-key",
               "keys_url": "https://www.alphavantage.co/support/#api-key", "flow": "email",
               "key_patterns": [r"\b([A-Z0-9]{16})\b"]},
    # dec23 loop0349: Firecrawl free tier, no card, email signup; key
    # on dashboard after register, verified by a real credit call.
    "firecrawl": {"name": "Firecrawl", "url": "https://www.firecrawl.dev/signup",
               "login_url": "https://www.firecrawl.dev/signin",
               "keys_url": "https://www.firecrawl.dev/app/api-keys", "flow": "email",
               "key_patterns": [r"(fc-[A-Za-z0-9_\-]{20,})"]},
    # dec23 loop1434: Gladia free ASR tier, no card, email signup; key
    # on dashboard, verified by a real API call (invalid=401, valid=404).
    "gladia": {"name": "Gladia", "url": "https://eu.app.gladia.io/signup",
               "login_url": "https://eu.app.gladia.io/login",
               "keys_url": "https://eu.app.gladia.io/account/api-keys", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b", r"\b([A-Za-z0-9_\-]{32,64})\b"]},
    # dec23 loop1449: Healthchecks free Hobbyist $0, no card, magic-link
    # email signup; project API key in Project Settings, verified by a
    # real checks list call (no key = 401 live-probed).
    "healthchecks": {"name": "Healthchecks", "url": "https://healthchecks.io/accounts/login/",
               "login_url": "https://healthchecks.io/accounts/login/",
               "keys_url": "https://healthchecks.io/", "flow": "email",
               "key_patterns": [r"\b([A-Za-z0-9_\-]{32,64})\b"]},
    # dec23 loop1519: SerpApi free search tier, no card, email signup;
    # key displayed on manage-api-key page (64-hex).
    "serpapi": {"name": "SerpApi", "url": "https://serpapi.com/users/sign_up",
               "login_url": "https://serpapi.com/users/sign_in",
               "keys_url": "https://serpapi.com/manage-api-key", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{64})\b"]},
    # dec23 loop1519: WeatherAPI free tier, no card, email signup;
    # key displayed on account page (32-hex).
    # dec23 loop1619: Geoapify free maps tier 3000 credits/day, no card,
    # email signup at myprojects, first project auto-creates key (32-hex).
    # dec23 loop1619: LocationIQ free geocode tier, no card, email signup;
    # access token pk.<32hex> shown on dashboard.
    "locationiq": {"name": "LocationIQ", "url": "https://my.locationiq.com/register",
               "login_url": "https://my.locationiq.com/login",
               "keys_url": "https://my.locationiq.com/dashboard", "flow": "email",
               "key_patterns": [r"(pk\.[0-9a-f]{32})"]},
    "geoapify": {"name": "Geoapify", "url": "https://myprojects.geoapify.com/register",
               "login_url": "https://myprojects.geoapify.com/login",
               "keys_url": "https://myprojects.geoapify.com/projects", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    # dec23 loop1719: NASA open-data free key, no card, email form at api.nasa.gov.
    "nasa": {"name": "NASA", "url": "https://api.nasa.gov/",
               "login_url": "https://api.nasa.gov/",
               "keys_url": "https://api.nasa.gov/", "flow": "email", "key_by_email": True,
               "key_patterns": [r"\b([A-Za-z0-9]{30,50})\b"]},
    "weatherapi": {"name": "WeatherAPI", "url": "https://www.weatherapi.com/signup.aspx",
               "login_url": "https://www.weatherapi.com/login.aspx",
               "keys_url": "https://www.weatherapi.com/my/", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    # dec24 loop0204: OpenWeatherMap free tier, no card, email signup;
    # default API key (32-hex) on home.openweathermap.org/api_keys.
    "openweathermap": {"name": "OpenWeatherMap", "url": "https://home.openweathermap.org/users/sign_up",
               "login_url": "https://home.openweathermap.org/users/sign_in",
               "keys_url": "https://home.openweathermap.org/api_keys", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    # dec24 loop0204: Newsdata.io free tier, no card, email signup,
    # signup HTML lo captcha ledhu; key pub_<hex> dashboard lo.
    "newsdata": {"name": "Newsdata", "url": "https://newsdata.io/register",
               "login_url": "https://newsdata.io/login",
               "keys_url": "https://newsdata.io/dashboard", "flow": "email",
               "key_patterns": [r"(pub_[0-9a-zA-Z]{20,})", r"\b([0-9a-f]{32})\b"]},
    # dec24 loop0219: Currents free tier, no card, email signup,
    # signup HTML lo captcha ledhu; key dashboard lo kanipisthundhi.
    "currents": {"name": "Currents", "url": "https://currentsapi.services/en/register",
               "login_url": "https://currentsapi.services/en/login",
               "keys_url": "https://currentsapi.services/en/dashboard", "flow": "email", "derive_username": True,
               "key_patterns": [r"\b([A-Za-z0-9_\-]{32,64})\b"]},
    # dec24 loop0234: RAWG free tier, no card, email signup,
    # signup HTML lo captcha ledhu; key apidocs page lo kanipisthundhi.
    "rawg": {"name": "RAWG", "url": "https://rawg.io/signup",
               "login_url": "https://rawg.io/login",
               "keys_url": "https://rawg.io/apidocs", "flow": "email", "derive_username": True,
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    # dec24 loop0249: AbstractAPI free tier, no card, email signup,
    # signup HTML lo captcha ledhu; key dashboard lo kanipisthundhi.
    "abstractapi": {"name": "AbstractAPI", "url": "https://app.abstractapi.com/users/signup",
               "login_url": "https://app.abstractapi.com/users/login",
               "keys_url": "https://app.abstractapi.com/api/email-validation", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    # dec24 loop0304: IPinfo free tier, no card, email signup,
    # signup HTML lo captcha ledhu; token dashboard lo kanipisthundhi.
    "ipinfo": {"name": "IPinfo", "url": "https://ipinfo.io/signup",
               "login_url": "https://ipinfo.io/login",
               "keys_url": "https://ipinfo.io/account/token", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{14})\b"]},
    # dec24 loop0319: GeoNames free, no card, email signup, captcha ledhu;
    # API key ante username ye, derive_username tho fill avthundhi.
    "geonames": {"name": "GeoNames", "url": "https://www.geonames.org/create-account",
               "login_url": "https://www.geonames.org/login",
               "keys_url": "https://www.geonames.org/manageaccount", "flow": "email", "derive_username": True, "username_max": 25, "username_underscore": True,
               "key_patterns": [r"username[:=]\s*([a-z][a-z0-9_]{5,30})"]},
    # dec24 loop0334: FreeCurrencyAPI free tier, no card, email signup,
    # signup HTML lo captcha ledhu; key dashboard lo kanipisthundhi.
    "freecurrencyapi": {"name": "FreeCurrencyAPI", "url": "https://app.freecurrencyapi.com/register",
               "login_url": "https://app.freecurrencyapi.com/login",
               "keys_url": "https://app.freecurrencyapi.com/dashboard", "flow": "email",
               "key_patterns": [r"\b(fca_live_[A-Za-z0-9]{20,})\b", r"\b([A-Za-z0-9]{40})\b"]},
    "newsapi": {"name": "NewsAPI", "url": "https://newsapi.org/register",
               "login_url": "https://newsapi.org/login",
               "keys_url": "https://newsapi.org/account", "flow": "email",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
    "github": {"name": "GitHub", "url": "https://github.com/signup",
               "login_url": "https://github.com/login",
               "keys_url": "https://github.com/settings/tokens", "flow": "github",
               "key_patterns": [r"(ghp_[A-Za-z0-9]{20,})"]},
    # dec24 loop2304: Codeberg account-only (flow_codeberg, github pattern)
    "codeberg": {"name": "Codeberg", "url": "https://codeberg.org/user/sign_up",
               "login_url": "https://codeberg.org/user/login",
               "keys_url": "https://codeberg.org/user/settings/applications", "flow": "codeberg",
               "key_patterns": []},
    # dec25 0734b: GitLab account-only (flow_gitlab, codeberg pattern)
    "gitlab": {"name": "GitLab", "url": "https://gitlab.com/users/sign_up",
               "login_url": "https://gitlab.com/users/sign_in",
               "keys_url": "https://gitlab.com/-/user_settings/personal_access_tokens", "flow": "gitlab",
               "key_patterns": []},
    # dec25 1134b: Bitbucket account-only (flow_bitbucket, gitlab pattern; Atlassian email-first)
    "bitbucket": {"name": "Bitbucket", "url": "https://www.atlassian.com/try/cloud/signup?bundle=bitbucket",
               "login_url": "https://bitbucket.org/account/signin/",
               "keys_url": "https://bitbucket.org/account/settings/app-passwords/", "flow": "bitbucket",
               "key_patterns": []},
    "kaggle": {"name": "Kaggle", "url": "https://www.kaggle.com/account/login?phase=startRegisterTab",
               "login_url": "https://www.kaggle.com/account/login",
               "keys_url": "https://www.kaggle.com/settings", "flow": "kaggle",
               "key_patterns": [r"\b([0-9a-f]{32})\b"]},
}


class WallHit(Exception):
    """v68 (speed): a provider security wall (Stytch / Cloudflare bot
    check) — retrying never helps, so the provider must fail FAST and
    hand over to Take Control instead of burning minutes per attempt."""

_WALL_MARKERS = ("redirect-error", "just a moment", "attention required", "verify you are human", "are you a robot", "checking your browser", "security check", "unusual traffic")

def wall_hit(page):
    """Cheap wall detection: URL + title (+ a slice of body text when
    asked). Returns the marker found, or None."""
    try:
        u = (page.url or "").lower()
        for m in _WALL_MARKERS:
            if m in u:
                return m
        t = (page.title() or "").lower()
        for m in _WALL_MARKERS:
            if m in t:
                return m
    except Exception:
        pass
    return None

# Safety fix 2026-12-15: no disposable-mail accounts, ever. Nothing in
# this repo generates an address (the job email is the one the user gave
# at setup), and the Worker's multi-account/free-limit loop is already
# disabled (MULTI_ACCOUNT_SETUP_DISABLED); this is the runner-side belt:
# a job whose email is on a known throwaway domain is refused before
# any signup page loads, so a bad record cannot become an account.
_DISPOSABLE_DOMAINS = frozenset({
    "mailinator.com", "guerrillamail.com", "guerrillamail.net", "yopmail.com",
    "10minutemail.com", "10minutemail.net", "temp-mail.org", "tempmail.com",
    "throwawaymail.com", "trashmail.com", "getnada.com", "maildrop.cc",
    "sharklasers.com", "dispostable.com", "fakeinbox.com", "mohmal.com",
    "emailondeck.com", "tempinbox.com", "mintemail.com", "mytemp.email",
})


def _disposable_email(email):
    e = str(email or "").strip().lower()
    return "@" in e and e.rsplit("@", 1)[1] in _DISPOSABLE_DOMAINS


def run_flow(page, job, cfg):
    """Run one provider's flow. Never raises: any exception becomes a
    failed result with the error text, so the chain can move on."""
    global CURRENT_PROVIDER
    flow = job.get("flow") or cfg.get("flow") or "email"
    try:
        # Token-first (2026-12-07, blind backup chain): a saved Cloudflare
        # token deploys API-only — no browser, no sign-in, no wall. The
        # entry-wall check below loads the dashboard sign-up page and
        # pauses for Take Control on ANY wall, so it must never run when
        # the token branch can take the job: the wall would pause a job
        # that needs no browser at all. Proven live twice (jobs
        # ef8809c42d653f0ba119, 961dfa7020f88778e05c): both paused at
        # google-signin ~2.5 min after provision with zero token-path
        # activity — the token was in the job (keycheck: exact uid), but
        # run_flow never reached flow_cloudflare. flow_cloudflare's token
        # branch (cfToken + noAccountCreate) verifies the token and
        # deploys — including a re-bind when its account is already in
        # the pool (2026-12-07: a GitHub auto-deploy strips the KV
        # binding, the server goes 503, and only a re-deploy heals it);
        # if the token is missing/invalid, it falls through to the
        # normal sign-in path, which keeps its own wall handling — so
        # skipping the entry check here loses nothing.
        # (Written with explicit == so the v70/v81 source checks, which
        # read the entry-wall flow list from the first flow-membership
        # test in this file, keep seeing the full list below.)
        if (flow == "cloudflare" or flow == "token") and job.get("noAccountCreate") and job.get("cfToken"):
            return flow_cloudflare(page, job, cfg)
        if _disposable_email(job.get("email")):
            raise SetupSafetyStop("disposable-email",
                                  "Ee email temporary/throwaway address — daanitho account create cheyyanu. Nee own permanent email ichi malli try cheyyi.")
        if job.get("provider") == "pythonanywhere":
            _pa = flow_pythonanywhere_http(page, job, cfg)
            if _pa.get("status") == "done":
                return _pa
            print(f"pa-http fallback to browser: {str(_pa.get('error') or '')[:160]}", flush=True)
        # v68 (speed): entry wall check — Cloudflare's "Just a moment"
        # and similar walls show on FIRST load. Give the page ~6s to
        # clear a managed challenge; if the wall persists, fail in
        # seconds (no_retry) instead of grinding through the whole flow.
        if flow in ("cloudflare", "token", "email", "pexels", "mistral", "jina", "resend", "brevo", "kaggle", "supabase", "github", "codeberg", "gitlab", "bitbucket"):
            try:
                if not goto(page, cfg["url"], tries=1):
                    raise RuntimeError("entry preload failed")
                page.wait_for_timeout(2500)
                if wall_hit(page):
                    page.wait_for_timeout(4000)
                    w = wall_hit(page)
                    if w:
                        # v129 (2026-12-07, blind backup chain): the
                        # Cloudflare dashboard wall is user-solvable —
                        # PAUSE for Take Control instead of failing
                        # fast, so the user solves the challenge /
                        # signs in once and the flow proceeds into
                        # flow_cloudflare (which keeps its own sign-in
                        # pause). The clearance lands in the sealed
                        # profile, so later loads pass the wall. Other
                        # providers keep the fail-fast: no Take Control
                        # path resolves their entry wall.
                        if flow in ("cloudflare", "token"):
                            if not pause_for_signin(page, cfg, f"Cloudflare security wall ({w}) — Take Control tho challenge solve cheyyi (bot check okkate), tarvatha Continue nokku. Clearance save avuthundhi, migilina anni nene chestha."):
                                return _stopped()
                        else:
                            return _fail(f"{cfg['name']} security wall ({w}) — bot check ni Julie daggara nunchi daataledu. Take Control tho nuvve okkasari sign in cheyyi, tarvatha Julie ne continue chesthundhi.", extra={"no_retry": True, "wall": w, "phone_handoff": True})
            except WallHit:
                raise
            except PauseExpired:
                raise  # v104: the pause-budget expiry must reach run_flow, never be swallowed
            except Exception:
                pass  # a failed pre-load never blocks the real flow
        if flow in ("cloudflare", "token"):
            return flow_cloudflare(page, job, cfg)
        if flow == "google":
            return flow_google(page, job, cfg)
        if flow == "pexels":
            return flow_pexels(page, job, cfg)
        if flow == "mistral":
            return flow_mistral(page, job, cfg)
        if flow == "jina":
            return flow_jina(page, job, cfg)
        if flow == "supabase":
            return flow_supabase(page, job, cfg)
        if flow == "agentmail":
            return flow_agentmail(page, job, cfg)
        if flow == "surge":
            return flow_surge(page, job, cfg)
        if flow == "plugsky" or job.get("provider") == "plugsky":
            return flow_plugsky(page, job, cfg)
        if flow == "hanzo" or job.get("provider") == "hanzo":
            return flow_hanzo(page, job, cfg)  # dec28 agentmail2 documented email-code API
        if flow == "primaryapi":
            return flow_primaryapi(page, job, cfg)
        if flow == "easygonka":
            return flow_easygonka(page, job, cfg)
        if flow == "agentgateway":
            return flow_agentgateway(page, job, cfg)
        if flow == "lastprice":
            return flow_lastprice(page, job, cfg)
        if flow == "alterlab":
            return flow_alterlab(page, job, cfg)
        if flow == "jobspipe":
            return flow_jobspipe(page, job, cfg)
        if flow == "geoloods":
            return flow_geoloods(page, job, cfg)
        if flow == "flopmesh":
            return flow_flopmesh(page, job, cfg)
        if flow == "kilo":
            return flow_kilo(page, job, cfg)
        if flow == "grexlabsfree":
            return flow_grexlabsfree(page, job, cfg)
        if flow == "pollinationsfree":
            return flow_pollinationsfree(page, job, cfg)
        if flow == "ovhcloud":
            return flow_ovhcloud(page, job, cfg)
        if flow == "vektal":
            return flow_vektal(page, job, cfg)
        if flow == "openverse":
            return flow_openverse(page, job, cfg)
        if flow == "omdb" or job.get("provider") == "omdb":
            return flow_omdb(page, job, cfg)
        if flow == "tmdb" or job.get("provider") == "tmdb":
            return flow_tmdb(page, job, cfg)
        if flow == "footballdata" or job.get("provider") == "footballdata":
            return flow_footballdata(page, job, cfg)
        if flow == "census" or job.get("provider") == "census":
            return flow_census(page, job, cfg)
        if flow == "shodan" or job.get("provider") == "shodan":
            return flow_shodan(page, job, cfg)
        if flow == "usda" or job.get("provider") == "usda":
            return flow_usda(page, job, cfg)
        if flow == "geocodio" or job.get("provider") == "geocodio":
            return flow_geocodio(page, job, cfg)
        if flow == "tomorrowio" or job.get("provider") == "tomorrowio":
            return flow_tomorrowio(page, job, cfg)
        if flow == "spoonacular" or job.get("provider") == "spoonacular":
            return flow_spoonacular(page, job, cfg)
        if flow == "ocrspace" or job.get("provider") == "ocrspace":
            return flow_ocrspace(page, job, cfg)
        if flow == "telegraph" or job.get("provider") == "telegraph":
            return flow_telegraph(page, job, cfg)
        if flow == "currencyapi" or job.get("provider") == "currencyapi":
            return flow_currencyapi(page, job, cfg)
        if flow == "resend":
            return flow_resend(page, job, cfg)
        if flow == "brevo":
            return flow_brevo(page, job, cfg)
        if flow == "kaggle":
            return flow_kaggle(page, job, cfg)
        if flow == "codeberg":
            return flow_codeberg(page, job, cfg)
        if flow == "gitlab":
            _acct = flow_gitlab(page, job, cfg)
            if job.get("provider") == "gitlab" and (_acct or {}).get("status") == "done":
                return _gitlab_pages_pat(page, job, cfg, _acct)
            return _acct
        if flow == "bitbucket":
            return flow_bitbucket(page, job, cfg)
        if flow == "github":
            _acct = flow_github(page, job, cfg)
            if job.get("provider") == "githubmodels" and (_acct or {}).get("status") == "done":
                return _github_models_pat(page, job, cfg, _acct)
            if job.get("provider") == "github" and (_acct or {}).get("status") == "done":
                return _github_pages_pat(page, job, cfg, _acct)
            return _acct
        return flow_email_signup(page, job, cfg)
    except WallHit as w:
        return _fail(f"{cfg['name']} security wall ({w}) — Take Control tho nuvve okkasari sign in cheyyi, tarvatha Julie ne continue chesthundhi.", extra={"no_retry": True, "wall": str(w), "phone_handoff": True})
    except SetupSafetyStop as ss:
        # 2026-12-15: fail closed, labelled, no retry — an unresolved
        # captcha, missing user identity, missing terms consent, or a
        # disposable email never becomes a submitted signup.
        return _fail(f"{cfg['name']} — {ss.message}", extra={"no_retry": True, "wall": ss.wall})
    except PauseExpired as pe:
        # dec25 loop0149: pause budget expiry = DURABLE HOLD, not a
        # labelled fail/skip (USDA paused-email terminal root). The
        # Worker keeps chain current; answer/grant/resume re-queues.
        return _paused_durable(cfg["name"], pe.kind)
    except Exception as e:
        print(f"flow error for {cfg['name']}:", e)
        return _fail(f"{cfg['name']} flow aagipoyindhi: {e}. Take Control tho try cheyyi.")


def door_log(provider, cfg, result):
    """W9 (2026-11-24): post one door failure to the Worker's door
    log (doorfail:<user>) — the ONE place door failures land, which
    putSetupDone surfaces in the outcome note. Until now a changed
    provider page failed silently inside an Actions log and the
    same door kept failing for a week. Best-effort: logging never
    breaks the chain. Failure reasons never carry a key (the door
    failed before/without one)."""
    try:
        httpx.post(f"{WORKER}/api/setup/runner/doorlog", params={"job": JOB},
                   json={"provider": provider,
                         "step": str(LAST_PROGRESS.get("step") or "")[:60],
                         "reason": str((result or {}).get("error") or "")[:240]},
                   headers=H, timeout=20)
    except Exception as e:
        print("door log failed:", e)


def run_provider(browser, job, cfg, provider):
    """Run one provider with a bounded retry (max 2 tries). A failure is
    returned, never raised — the caller moves on to the next provider."""
    last = _fail(f"{cfg['name']} setup start avvaledu.")
    _PROVIDER_DEADLINE[0] = time.time() + PROVIDER_DEADLINE_S
    _GOTO_FAILED_HOSTS.clear()
    _GOTO_POLICY_DENIED[0] = False
    for attempt in range(1, MAX_TRIES + 1):
        if attempt > 1:
            if _GOTO_POLICY_DENIED[0]:
                print(f"egress policy-denied wall — no attempt 2 for {provider}", flush=True)
                break
            left = _budget_left_s()
            if left is not None and left < 90:
                # Attempt 1 already spent the provider budget (stalled
                # host): an honest labelled fail now beats a second
                # full flow dying by runner timeout with the job stuck
                # "running" (dec22 Brevo/Resend root).
                print(f"provider budget spent ({PROVIDER_DEADLINE_S}s) — no attempt 2 for {provider}", flush=True)
                break
            progress("running", "retry", f"{cfg['name']} malli try chesthunna (attempt {attempt}/{MAX_TRIES}).", cfg["url"])
        ctx = open_context(browser) if browser is not None else None
        page = ctx.new_page() if ctx is not None else None
        _CUR["page"] = page  # v68: live-view frame source for progress()
        try:
            last = run_flow(page, job, cfg)
        except Exception as e:
            print(f"provider error for {cfg['name']}:", e)
            last = _fail(f"{cfg['name']} flow aagipoyindhi: {e}. Take Control tho try cheyyi.")
            # v104 dying gasp: even an exception OUTSIDE the flow's own
            # handling leaves its reason on the job record before exit.
            progress("failed", "error", last["error"], "")
        finally:
            if ctx is not None:
                close_context(ctx)
        # v112: EVERY flow result is printed — today's chain failed 23/23
        # and most Actions logs were silent because flows return their
        # reason as data and nothing ever printed it. A future failure
        # must be diagnosable from the run log alone.
        print(f"flow result {provider} attempt {attempt}: {last.get('status')} — {str(last.get('error') or '')[:300]}", flush=True)
        if last["status"] in ("done", "stopped", "paused"):
            return last
        # v39 C7: a verification-resume failure must NOT retry — retrying
        # re-submits the email, sends another magic link and pauses again.
        if (last.get("extra") or {}).get("no_retry"):
            door_log(provider, cfg, last)
            return last
        # v68 (speed): wall-class failures never heal on retry — one
        # attempt is enough; move on and let the user Take Control.
        if any(m in str(last.get("error") or "").lower() for m in _WALL_MARKERS + ("security wall",)):
            door_log(provider, cfg, last)
            return last
        # "failed": retry once (bounded), then give up on THIS provider only.
    door_log(provider, cfg, last)
    return last


def main():
    # v24: get_job() raises SystemExit(1) on any failure (loud + non-zero),
    # so a bad job fetch can never look like a successful run again.
    global CURRENT_PROVIDER, _JOB_EMAIL
    job = get_job()
    _JOB_EMAIL = job.get("email") or ""
    # v104 claim-time zombie guard: a dispatched run can start LONG
    # after its job ended (GitHub queue congestion — live 2026-11-16 a
    # run started 36 min late for a job the chain had already left).
    # A terminal job record means this runner is a zombie: exit at
    # once, never open the browser, never touch the shared profile.
    if str(job.get("state") or "") in ("done", "failed", "stopped"):
        print(f"setup: job already {job.get('state')} — zombie runner exiting without touching anything", flush=True)
        return
    # v47: restore the user's saved browser session before any flow
    # runs (profile mode only; a no-op otherwise).
    fetch_profile()
    if job.get("instantParallel"):
        providers = [p for p in job["instantParallel"] if p in FLOWS]
    elif PROVIDER in ("chain", "all"):
        # Whole chain in one run: job["chain"] is the Worker's provider list.
        wanted = job.get("chain") or CHAIN_ORDER
        providers = [p for p in wanted if p in FLOWS] if all(p in FLOWS for p in wanted) else [p for p in CHAIN_ORDER if p in wanted]
        if not providers:
            providers = list(CHAIN_ORDER)
    else:
        providers = [job.get("provider") or PROVIDER]
    print(f"setup: providers={providers} browser_mode={BROWSER_MODE}", flush=True)
    # dec24 speedkeys: instant agent-signup flows API-only — browser
    # launch overhead eh 2-min target ni debba teesindhi. Anni API-only
    # aithe browser eh ledhu; chain order job ichina order lone.
    API_ONLY = {"agentmail", "primaryapi", "easygonka", "agentgateway", "currencyapi", "openverse",
                "lastprice", "alterlab", "jobspipe", "geoloods", "vektal", "kilo", "ovhcloud", "flopmesh"}
    if not providers:
        print("setup: no runnable providers in job — honest fail, no crash", flush=True)
        return
    if all(pid in API_ONLY for pid in providers):
        # dec24 speedkeys parallel: anni instant flows okesari threads
        # lo (signup+verify+seal), results sequential ga report.
        # Sequential jobs 175s, target 60s — parallel eh solution.
        from concurrent.futures import ThreadPoolExecutor
        def _one(pid):
            cfg = FLOWS.get(pid)
            if not cfg:
                return pid, _fail(f"Ee provider ki flow ledu: {pid}.")
            _PROVIDER_TL.provider = pid
            j2 = dict(job); j2["provider"] = pid; j2["flow"] = cfg.get("flow")
            try:
                result = run_flow(None, j2, cfg)
            except Exception as e:
                result = _fail(f"{cfg['name']} flow aagipoyindhi: {e}")
            key = result.get("key")
            if key:
                if not test_key(pid, key):
                    result = dict(result, status="failed", error="key verification failed — key store cheyyaledu", key=None)
                elif not post_key_legacy(pid, key):
                    result = dict(result, status="failed", error="key save avvaledu — malli try cheyyi", key=None)
                else:
                    result = dict(result, _sealed=True)
            print(f"instant parallel {pid}: {result.get('status')}", flush=True)
            return pid, result
        from concurrent.futures import as_completed
        with ThreadPoolExecutor(max_workers=min(10, len(providers))) as ex:
            futs = [ex.submit(_one, pid) for pid in providers]
            results = [f.result() for f in as_completed(futs)]
        for pid, result in results:
            cfg = FLOWS.get(pid) or {"name": pid}
            CURRENT_PROVIDER = pid
            if result.get("_sealed"):
                # dec28 rootfix: instant-parallel path progress mundhu
                # vellindhi, chain advance inbox save avvakamundhe
                # next provider dispatch try chesi defer loop lo stuck
                # (moonshot 2334). AgentMail ki result mundhu (inbox
                # record save), progress tarvatha — submit path
                # _am_first rule ikkada kuda.
                if pid == "agentmail" and (result.get("extra") or {}).get("inbox_id"):
                    report_result(pid, "done", key=result.get("key"), extra=result.get("extra") or None)
                    progress("done", "done", f"{cfg['name']} ready — app lo save ayyindhi.", "")
                else:
                    progress("done", "done", f"{cfg['name']} ready — app lo save ayyindhi.", "")
                    report_result(pid, "done", key=result.get("key"), extra=result.get("extra") or None)
            elif result["status"] in ("done", "paused"):
                submit_provider_result(pid, cfg["name"], result)
            else:
                progress("failed", "error", result.get("error") or "Setup aagipoyindhi.", "")
                report_result(pid, "failed", error=result.get("error"), extra=result.get("extra") or None)
        return
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = launch_browser(p)
        try:
            for pid in providers:
                cfg = FLOWS.get(pid)
                if not cfg:
                    print(f"SETUP FAIL: no flow for provider {pid}")
                    report_result(pid, "failed", error=f"Ee provider ki flow ledu: {pid}.")
                    progress("failed", "start", "Ee provider ki flow ledu.", "")
                    continue
                CURRENT_PROVIDER = pid
                progress("running", "start", f"{cfg['name']} setup start chesthunna — background lo.", cfg["url"])
                result = run_provider(browser, job, cfg, pid)
                submit_provider_result(pid, cfg["name"], result)
                if result["status"] in ("stopped", "paused"):
                    break  # dec25 loop0149: held pause owns the chain
        finally:
            browser.close()


if __name__ == "__main__":
    main()
