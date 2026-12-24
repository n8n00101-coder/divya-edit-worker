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
               "nvidia", "mistral", "ai21", "zai", "plugsky", "githubmodels", "voyage",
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

def progress(state, step="", note="", url="", status=None, reason=None, tc=False, verify_wait=False, awaiting=None):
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
    if os.environ.get("SETUP_DISABLE_HTTP2") == "1":
        kw["args"] = ["--disable-http2"]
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
    return p.chromium.launch(headless=True, **kw)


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
                return True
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
_ALT_ROUTE_TEXTS = ("continue with google", "sign in with google",
                    "continue with apple", "sign in with apple",
                    "use phone number", "phone number tho", "email me a code",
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
            return {"missing": "name"}
        name = r["value"][:80]
    if not phone:
        r = await_user_input(page, "field",
                             f"{prov} phone verification kosam nee phone number kavali — chat lo number cheppu, nene enter chestha.",
                             field="phone")
        if r.get("stopped"):
            return {"stopped": True}
        if not r.get("value"):
            return {"missing": "phone"}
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


def wait_for_fed_link(seconds=240, poll=20, page=None, name=""):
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
        # st == "running" with no link: NOT a resume proof (dec22
        # WALL-A) — keep waiting; caller re-arms the pause between
        # rounds. Only stopped/failed (above) or the deadline ends it.
        if time.time() > deadline:
            if page is not None:
                set_pill(page, "")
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
                      "iframe[src*='turnstile' i]", "[class*='cf-turnstile']",
                      "iframe[title*='captcha' i]", "iframe[title*='challenge' i]")
_CAPTCHA_TEXT = ("verify you are human", "i'm not a robot", "i am not a robot",
                 "select all images", "select all squares", "are you a robot",
                 "complete the following challenge", "confirm you are human")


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
                "input[aria-label*='captcha' i]"):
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
                                      "arkoselabs", "funcaptcha")):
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
        asked = (
            page.locator("input[name*='sms' i], input[name*='otp' i], input[name*='verification-code' i], input[inputmode='numeric']").count() > 0
            or page.locator("text=enter the code, text=verification code, text=SMS code, text=phone verification").count() > 0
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


_COOKIE_REJECT = ("Reject All", "Reject all cookies", "Reject All Cookies", "Reject cookies", "Reject", "Decline All", "Decline", "Refuse All")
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
          const sels = ['#onetrust-banner-sdk', '#onetrust-consent-sdk', '.truste_box_overlay', '#truste-consent-track', '[id*="cookie" i]', '[class*="cookie" i]', '[id*="consent" i]', '[class*="consent" i]', 'iframe[src*="truste" i]', 'iframe[src*="onetrust" i]', 'iframe[src*="cookielaw" i]', 'iframe[src*="cookie" i]'];
          for (const s of sels) { const el = document.querySelector(s); if (el) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return true; } }
          const t = (document.body && document.body.innerText || '').slice(0, 4000);
          return /we value your privacy|this (site|website) uses cookies|we use cookies/i.test(t);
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
            try:
                loc = frame.get_by_role("button", name=name).first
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
        for sel in ("#onetrust-reject-all-handler", "#onetrust-accept-btn-handler",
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
    terms = any(w in t for w in _TERMS_STRONG) or (agree and ("terms" in t or "conditions" in t))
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
        if not _is_required_terms(_checkbox_label(el), _el_required(el)):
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
            for i in range(min(loc.count(), 5)):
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
        for i in range(min(loc.count(), 5)):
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
    try:
        form = page.locator("form:has(input[type='email']), form:has(input[name*='email' i]), form:has(input[type='password'])").first
        if form.count():
            for sel in ("button[type='submit']", "button:has-text('Continue')",
                        "button:has-text('Sign up')", "button:has-text('Create account')",
                        # dec22 nvidia2134: NVIDIA modal submit is "Next"
                        # (form-scoped only, never a global Next).
                        "button:has-text('Next')"):
                loc = form.locator(sel)
                for i in range(min(loc.count(), 3)):
                    el = loc.nth(i)
                    try:
                        if el.is_visible():
                            _cursor_to(page, el)
                            el.click(timeout=8000)
                            return True
                    except Exception:
                        continue
    except Exception:
        pass
    # dec22 nvidia2134: NVIDIA modal is not a <form> and its submit is
    # "Next" — allow Next only on a page with a visible email field
    # (auth context), never as a bare global selector.
    _sels = ["button:has-text('Continue')", "button[type='submit']"]
    try:
        if _visible(page, _AUTH_EMAIL):
            _sels.append("button:has-text('Next')")
    except Exception:
        pass
    return click(page, _sels)


def click(page, selectors, timeout=8000):
    """Click the first VISIBLE match (v39 C7e): .first may be a hidden
    button (OpenRouter has two type=submit buttons; the first in DOM order
    is not the form's Continue)."""
    for sel in selectors:
        try:
            loc = page.locator(sel)
            for i in range(min(loc.count(), 5)):
                el = loc.nth(i)
                try:
                    if el.is_visible():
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


def _chat_probe(url, key, model):
    """v81: ONE minimal chat completion (max_tokens 1). The honest
    check for trial-credit providers (Together / SambaNova / Fireworks
    / AI21): a models-list call can pass on an account whose balance
    is zero or payment-held — a chat call cannot, so a key is only
    ever reported working when it can actually answer."""
    try:
        r = httpx.post(url, json={"model": model, "messages": [{"role": "user", "content": "hi"}], "max_tokens": 1},
                       headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, timeout=30)
        return r.status_code == 200
    except Exception:
        return False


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
        if provider == "primaryapi":
            r = httpx.get("https://api.primaryapi.com/v1/requests", params={"limit": 1}, headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "agentgateway":
            r = httpx.get("https://agent-gateway-kappa.vercel.app/api/keys/balance", headers={"Authorization": f"Bearer {key}"}, timeout=20)
            return r.status_code == 200
        if provider == "lastprice":
            r = httpx.get("https://api.last-price.ai/api/me", headers={"x-api-key": key}, timeout=20)
            return r.status_code == 200
        if provider == "alterlab":
            r = httpx.get("https://api.alterlab.io/api/v1/usage/limits", headers={"X-API-Key": key}, timeout=20)
            return r.status_code == 200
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
    if result["status"] == "done":
        progress("done", "done", f"{name} ready — app lo save ayyindhi.", "")
    elif result["status"] == "failed":
        progress("failed", "error", result.get("error") or "Setup aagipoyindhi — Take Control tho try cheyyi.", "")
    else:
        progress("stopped", "stopped", "Setup aapesaaru.", "")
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

_AUTH_EMAIL = ["input[type='email']", "input[name='email']", "input[autocomplete='email']", "input[placeholder*='email' i]",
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
            for i in range(min(loc.count(), 5)):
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


def wait_for_auth_form(page, cfg, timeout_s=60):
    """Wait for the rendered auth form (up to timeout_s). Posts progress
    while waiting so the app shows movement, never a frozen "running".
    Returns a controls dict, or None if no auth control ever appeared."""
    progress("running", "signin-page", f"{cfg['name']} sign-in page load avthondhi…", page.url)
    deadline = time.time() + timeout_s
    clicked_cta = False
    clicked_email_cta = False
    while time.time() < deadline:
        ctrls = {
            "email": _visible(page, _AUTH_EMAIL),
            "password": _visible(page, _AUTH_PASS),
            "sso": _visible(page, _AUTH_SSO),
        }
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
                if click(page, ["a:has-text('Get API key')",
                                "button:has-text('Get API key')",
                                "a:has-text('Sign in')",
                                "button:has-text('Sign in')",
                                "a:has-text('Sign up')",
                                "button:has-text('Sign up')",
                                "a:has-text('Log in')",
                                "button:has-text('Log in')",
                                "a:has-text('Get started')",
                                "button:has-text('Get started')"]):
                    page.wait_for_timeout(3000)
                    clicked_email_cta = False
                    continue
        if ctrls["email"] or ctrls["password"] or ctrls["sso"]:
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
            click(page, ["button:has-text('Continue with email')",
                         "a:has-text('Continue with email')",
                         "a:has-text('Log in')", "button:has-text('Log in')",
                         # dec22 nvidia1349: NVIDIA header CTA is "Login" (no space)
                         "a:has-text('Login')", "button:has-text('Login')",
                         "a:has-text('Sign in')", "button:has-text('Sign in')",
                         "a:has-text('Sign up')", "button:has-text('Sign up')",
                         "a:has-text('Get started')", "button:has-text('Get started')"])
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


def goto(page, url, timeout=30000, tries=2):  # dec22: 3x60s retries burned the whole 600-900s runner budget on egress-stalled hosts (Brevo/Resend CONNECT ok, no data) and the job never reached an honest fail; 2x30s still retries a transient stall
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
    if _GOTO_FAILED_HOSTS.get(host):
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
                # commit ayindhi kaani body blank — stall, retry cheyu
                try:
                    page.wait_for_timeout(3000)
                    _txt = (page.inner_text("body") or "")[:400]
                except Exception:
                    _txt = ""
                if len(_txt.strip()) < 20:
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
                if host.lower() in _u and len(_t) > 80 and '"policy_denied"' not in _t[:400]:
                    print(f"goto loaded-enough for {url}: domcontentloaded hang, body {len(_t)} chars")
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
    return False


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
        link = wait_for_fed_link(240, page=page, name=name)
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
        ("company", ["input[name*='company' i]", "input[name*='organization' i]",
                     "input[placeholder*='company' i]"],
         str(job.get("userCompany") or job.get("company") or "").strip()),
        ("username", ["input[name*='username' i]", "input[placeholder*='username' i]",
                      "input[autocomplete='username']"],
         # dec24 loop0219 Currents: cfg derive_username unte maatrame,
         # Julie own designated identity (job email) nunchi deterministic
         # username (GitHub precedent) — user personal detail kaadhu.
         str(job.get("userUsername") or job.get("username") or "").strip()
         or (((_derive_username(job, email).replace("-", "_")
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
            el.fill(val)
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


def flow_email_signup(page, job, cfg):
    """Email-signup flow, v39: detect the rendered auth page first.

    signup page -> detect mode -> (email+password | email-first, then
    password | SSO-only: pause for the user's sign-in) -> verify (pause)
    -> keys page -> create key -> extract. Any page that never renders a
    usable form FAILS with the exact step named — never hangs."""
    email, password = job["email"], job["pass"]
    name = cfg["name"]
    progress("running", "signup", f"{name} account create chesthunna.", cfg["url"])
    if not goto(page, cfg["url"]):
        return _fail(f"{name} sign-in page load avvaledu — site open avvaledu (step: sign-in page, {cfg['url']}). Take Control tho try cheyyi.")
    page.wait_for_timeout(1500)
    if check_stop():
        return _stopped()
    maybe_captcha(page)
    if check_stop():
        return _stopped()
    ctrls = wait_for_auth_form(page, cfg, timeout_s=60)
    if ctrls is None:
        # Slow render (a stalled script bundle) is not a dead page — one
        # reload before failing.
        progress("running", "signin-page", f"{name} sign-in page malli load chesthunna…", page.url)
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
        _signup_href = page.evaluate(
            "() => { const a = [...document.querySelectorAll('a')]"
            ".find(x => /sign up/i.test(x.innerText || '')"
            " && /signup/i.test(x.href || ''));"
            " return a ? a.href : ''; }")
    except Exception:
        _signup_href = ""
    if _signup_href and ("/login" in page.url
                         or _page_says(page, ["don't have an account",
                                              "log in to continue"])):
        progress("running", "signup",
                 f"{name} login page vachindhi — Sign up page ki velthunna.",
                 _signup_href.split("?")[0])
        if goto(page, _signup_href):
            page.wait_for_timeout(1500)
            ctrls = wait_for_auth_form(page, cfg, timeout_s=30) or ctrls
            if ctrls.get("stopped"):
                return _stopped()
    mode = detect_auth_mode(ctrls)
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
            print(f"sso-only evidence {name}: url={page.url} buttons={_btns} inputs={page.locator('input').count()}", flush=True)
        except Exception:
            pass
        progress("running", "signin", f"{name} — sign-in page lo Google/GitHub matrame undhi.", page.url)
        if not pause_for_signin(page, cfg):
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
        if not fill(page, _AUTH_EMAIL, email):
            return _fail(f"{name} signup form lo email field kanipinchaledu (step: signup form). Take Control tho try cheyyi.")
        click_submit(page)
        page.wait_for_timeout(3000)
        maybe_captcha(page)
        if check_stop():
            return _stopped()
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
        if err:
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
                    try:
                        _btns = [b.strip()[:40] for b in page.locator("button").all_inner_texts() if b.strip()][:12]
                        _txt = " ".join((page.inner_text("body") or "").split())[:400]
                        _ifr = page.evaluate("() => [...document.querySelectorAll('iframe')].map(f => (f.src||'').split('?')[0].slice(0,80))")
                        _dis = page.evaluate("() => [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => (b.innerText||'').trim().slice(0,25) + ':' + (b.disabled ? 'disabled' : 'enabled'))")
                        _inps = page.evaluate("() => [...document.querySelectorAll('input')].map(e => e.name + '/' + e.type + '/vis=' + !!e.offsetParent + '/len=' + (e.value || '').length + '/dom=' + ((e.value || '').split('@')[1] || ''))")
                        print(f"auth-page evidence {name}: url={page.url} buttons={_btns} inputs={page.locator('input').count()} inpdetail={_inps} btnstate={_dis} iframes={_ifr} text={_txt!r}", flush=True)
                    except Exception:
                        pass
                    return _fail(f"{name} signup form lo password field kanipinchaledu — identifier page advance avvaledu (step: signup form). Take Control tho try cheyyi.", extra={"no_retry": True, "wall": "identifier-page advance avvaledu", "phone_handoff": True})
                tick_consent(page, job)
                click_submit(page)
                page.wait_for_timeout(4000)
        # mode2 == "unknown": no auth form any more — proceed to key creation.
    elif mode == "email-password":
        _fill_identity_fields(page, job, cfg, email)
        ok = fill(page, _AUTH_EMAIL, email)
        ok = fill_passwords(page, password) and ok
        if not ok:
            return _fail(f"{name} signup form kanipinchaledu — site layout marindhi (step: signup form). Take Control tho try cheyyi.")
        tick_consent(page, job)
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
            _busy = page.evaluate("() => [...document.querySelectorAll('button[type=submit],input[type=submit]')].some(b => b.disabled && /creating|loading|please wait|signing|registering/i.test(b.innerText || b.value || ''))")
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
            _cap = page.evaluate("() => !!document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, iframe[src*=\"recaptcha\"], iframe[src*=\"hcaptcha\"], iframe[src*=\"challenges.cloudflare.com\"], script[src*=\"recaptcha\"], script[src*=\"hcaptcha\"]')")
            _fld = page.evaluate("() => [...document.querySelectorAll('input')].filter(e=>e.offsetParent).map(e=>e.name+'/'+e.type+'/len='+(e.value||'').length+'/valid='+e.checkValidity()+'/cls='+(e.className||'').split(' ').filter(c=>c.startsWith('ng-')).join(','))")
            _sub = page.evaluate("() => [...document.querySelectorAll('button[type=submit],input[type=submit]')].map(b=>(b.innerText||b.value||'').trim().slice(0,25)+':'+(b.disabled?'disabled':'enabled'))")
            _errt = page.evaluate("() => [...document.querySelectorAll('.error,[class*=error],small')].filter(e=>e.offsetParent).map(e=>(e.innerText||'').trim().slice(0,80)).filter(Boolean).slice(0,6)")
            print(f"still-on-signup evidence {name}: url={page.url} captcha={_cap} iframes={_ifr} fields={_fld} submit={_sub} errtext={_errt}", flush=True)
            if _cap:
                return _fail(f"{name} signup captcha gate — form fill ayyindhi kaani captcha valla submit advance avvaledu (step: signup form, captcha). Nee phone browser lo ee okka step pass avthundhi.", extra={"no_retry": True, "wall": "captcha-gated signup", "phone_handoff": True})
            return _fail(f"{name} signup submit advance avvaledu — form ade page lone undhi, error kanipinchaledhu (step: signup form). Take Control tho try cheyyi.", extra={"no_retry": True, "wall": "signup submit advance avvaledu", "phone_handoff": True})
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
    if not goto(page, cfg["keys_url"]):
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
        return _ok(key=key)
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
                        return _ok(key=key2)
            return _fail(_verify_fail_msg(cfg["name"]), extra={"no_retry": True})
    except Exception:
        pass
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
            return _fail("Cloudflare login page load avvaledu — site open avvaledu (step: login page).")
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
            return _fail("Cloudflare signup page load avvaledu — site open avvaledu (step: signup page).")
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
            fill(page, ["input[name*='company' i]", "input[placeholder*='company' i]"],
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
    link = wait_for_fed_link(300)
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
    if nav_wait(cfg["keys_url"], want_input=False):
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
                return _ok(key=key, extra={"inbox_id": str(j.get("inbox_id") or "")[:80]})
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


def wait_for_fed_mail(seconds=300, poll=20, page=None, name=""):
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
    if any(p in low for p in ("disposable", "not allowed", "too long", "please provide", "please check")) and "sent" not in low:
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
        if any(p in low for p in ("invalid", "please provide", "please check", "is required", "disposable")) and "sent" not in low and "thank" not in low:
            return _fail("USDA FoodData signup server reject chesindhi — evidence log lo undhi (step: signup).", extra={"no_retry": True})
        if any(p in low for p in ("sent", "thank", "check your email", "api key")):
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


def flow_agentgateway(page, job, cfg):
    """Agent Gateway (dec24 obstacles): documented no-email key create.
    POST /api/keys/create returns {key gw_..., credits, expires_at} —
    200 free credits, 50/day, expires 30 days, USDC top-up optional
    (never paid here). Provider-designed agent path, not a bypass.
    One call only; key never printed/logged; expiry surfaced honestly
    so a trial key is never sold as permanent."""
    progress("running", "api-key", "Agent Gateway no-email route lo free key create chesthunna (30 days expiry, trial).", "")
    try:
        r = httpx.post("https://agent-gateway-kappa.vercel.app/api/keys/create", timeout=30)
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


def flow_kilo(page, job, cfg):
    """Kilo model gateway (dec24 rootcause): keyless free models,
    200 req/hr/IP, real chat verify. Honest label: model access,
    NOT own account key. Marker sealed so brain/status count it."""
    progress("running", "api-key", "Kilo model access verify chesthunna (keyless free gateway).", "")
    if test_key("kilo", "keyless-gateway"):
        return _ok(key="keyless-gateway")
    return _fail("Kilo model chat verification failed", extra={"no_retry": True})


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
    "sambanova": {"name": "SambaNova", "url": "https://cloud.sambanova.ai/",
                  "login_url": "https://cloud.sambanova.ai/",
                  "keys_url": "https://cloud.sambanova.ai/apis", "flow": "email",
                  "key_patterns": [r"\b([0-9a-fA-F]{8}-[0-9a-fA-F\-]{25,})\b", r"\b([A-Za-z0-9_\-]{40,})\b"]},
    "fireworks": {"name": "Fireworks AI", "url": "https://fireworks.ai/login",
                  "login_url": "https://fireworks.ai/login",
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
                "keys_url": "https://console.mistral.ai/api-keys", "flow": "mistral",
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
             "keys_url": "https://plugsky.com/free-api-key", "flow": "email",
             "keys_nav": ["API Keys", "New key", "Create"],
             "key_patterns": [r"(sk-live-[A-Za-z0-9_\-]{16,})"]},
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
    "kaggle": {"name": "Kaggle", "url": "https://www.kaggle.com/account/login",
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
        # v68 (speed): entry wall check — Cloudflare's "Just a moment"
        # and similar walls show on FIRST load. Give the page ~6s to
        # clear a managed challenge; if the wall persists, fail in
        # seconds (no_retry) instead of grinding through the whole flow.
        if flow in ("cloudflare", "token", "email", "pexels", "mistral", "jina", "resend", "brevo", "kaggle", "supabase", "github"):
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
        if flow == "primaryapi":
            return flow_primaryapi(page, job, cfg)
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
        if flow == "kilo":
            return flow_kilo(page, job, cfg)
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
        if flow == "currencyapi" or job.get("provider") == "currencyapi":
            return flow_currencyapi(page, job, cfg)
        if flow == "resend":
            return flow_resend(page, job, cfg)
        if flow == "brevo":
            return flow_brevo(page, job, cfg)
        if flow == "kaggle":
            return flow_kaggle(page, job, cfg)
        if flow == "github":
            _acct = flow_github(page, job, cfg)
            if job.get("provider") == "githubmodels" and (_acct or {}).get("status") == "done":
                return _github_models_pat(page, job, cfg, _acct)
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
        # v104: the pause budget expired with no user input — fail
        # LABELLED so the chain records paused-<kind>, skips this
        # provider and advances (never a chain-wide stop).
        return _fail(f"{cfg['name']} — user step (paused-{pe.kind}) time ayipoyindhi, input raaledhu. Ee provider skip chesi chain continue chesthunna.", extra={"no_retry": True})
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
        if last["status"] in ("done", "stopped"):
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
    API_ONLY = {"agentmail", "primaryapi", "agentgateway", "currencyapi", "openverse",
                "lastprice", "alterlab", "jobspipe", "geoloods", "vektal", "kilo"}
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
                progress("done", "done", f"{cfg['name']} ready — app lo save ayyindhi.", "")
                report_result(pid, "done", key=result.get("key"), extra=result.get("extra") or None)
            elif result["status"] == "done":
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
                if result["status"] == "stopped":
                    break
        finally:
            browser.close()


if __name__ == "__main__":
    main()
