#!/usr/bin/env python3
"""Voice controller + mini-control loop for Julie (2026-12-18).

Patterns learned from studying open-source voice/screen agents
(see workspace/skydive-scan-dec18/REPORT.md), reimplemented here
for Julie's rules — no upstream code copied:

  listen -> clean transcript -> stop-word / instant grammar first
  (no model call for simple commands) -> planner writes ONE action
  per line -> every line passes the safety gate -> executor acts
  ONLY inside the mini display -> screen is re-read and the result
  verified before `done` is believed -> report honestly.

Julie rules baked in:
  - scope must be "mini"; any action aimed at the main screen is
    denied in code, not by prompt.
  - send / delete / pay / submit / OTP / password targets always
    ask the user first (one Allow); a low risk score never
    overrides that floor.
  - dangerous shell-like typed text is denied outright.
  - element actions (#N from the accessibility table) are refused
    when the element went stale (name/rect changed) or is disabled;
    smallest element under a point wins for naming a tap target.
  - same actions twice with no screen change = stuck; the loop
    warns once, then stops instead of tapping forever.
  - `done` is verified against the settled screen; unverified is
    reported as unverified, never as pass.
  - stop words work only as a whole utterance, so "stop the
    timer" stays a task. Romanized Telugu stop words included.

Stdlib only. The planner, screen reader and actor are injected
callables, so this rig-tests without a phone and wires to the
real mini helper / model later without changing the loop.
"""

import hashlib
import re
import unicodedata
from dataclasses import dataclass, field

MAX_TURNS = 12
MAX_TYPE_CHARS = 2000
MAX_WAIT_MS = 10000
MAX_OPEN_CHARS = 120

# ---------------------------------------------------------------- transcript
_TAGS = re.compile(r"\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪♫]+")


def clean_transcript(text):
    """Spoken words only; '' when the transcript is only noise tags."""
    words = _TAGS.sub(" ", text or "")
    if not any(unicodedata.category(ch)[0] in "LN" for ch in words):
        return ""
    return " ".join(words.split())


def _norm(text):
    s = unicodedata.normalize("NFD", (text or "").replace("’", "'").lower())
    s = "".join(
        " " if unicodedata.category(ch)[0] == "P" and ch not in "'-" else ch
        for ch in s
        if unicodedata.category(ch) != "Mn"
    )
    return " ".join(s.split()).strip(" '-")


_STOP = {
    "stop", "stop it", "stop now", "cancel", "cancel that", "abort",
    "halt", "never mind", "nevermind", "freeze", "wait",
    # Romanized Telugu (Ajju's register)
    "aapu", "aapey", "aagipo", "aagu", "vaddu", "chaalu", "inka vaddu",
    "aapeyandi", "stop chey", "stop cheyyi",
    # Hindi / Telugu script
    "रुको", "बंद करो", "ఆపు", "ఆగు", "వద్దు",
}


def is_stop(text):
    """True only when the WHOLE utterance is a stop word."""
    return _norm(clean_transcript(text)) in _STOP


# ------------------------------------------------------------------- actions
@dataclass
class Action:
    verb: str            # tap|type|swipe|scroll|back|wait|open|say|ask|done
    args: dict = field(default_factory=dict)
    raw: str = ""
    scope: str = "mini"  # anything else is denied by the gate


MUTATING = {"tap", "type", "swipe", "scroll", "back", "open"}
_STRING_VERBS = {"type", "open", "say", "ask", "done"}
_NUM = r"-?\d+(?:\.\d+)?"


def _unquote(s):
    s = s.strip()
    if len(s) >= 2 and s[0] == s[-1] and s[0] in "\"'":
        return s[1:-1].replace('\\"', '"').replace("\\n", "\n")
    return s


def parse_action(line, width=None, height=None, elements=None):
    """One planner line -> Action, ('rejected', reason), or None for prose.

    Grammar (mini verbs):
      tap X Y | tap #N        type "text" | type #N "text"
      swipe X1 Y1 X2 Y2       scroll up|down [pages]
      back                    wait MS
      open "App Name"         say "..." | ask "..." | done "summary"
    Lenient with bullets/numbering/backticks like real model output.
    """
    s = (line or "").strip().strip("`").strip()
    s = re.sub(r"^(?:[-*•>]+\s*|\d+[.)]\s+)", "", s)
    if not s or s.startswith("#") or s.startswith("//"):
        return None
    m = re.match(r"([A-Za-z_]+)\b(.*)$", s, re.S)
    if not m:
        return None
    verb, rest = m.group(1).lower(), m.group(2).strip()
    verb = {"click": "tap", "press": "tap", "write": "type",
            "finish": "done", "sleep": "wait"}.get(verb, verb)
    if verb not in MUTATING | _STRING_VERBS | {"wait"}:
        return None  # prose, not a command

    def bad(reason):
        return ("rejected", reason)

    def in_bounds(x, y):
        if width is None or height is None:
            return x >= 0 and y >= 0
        return 0 <= x < width and 0 <= y < height

    # element form: tap #N / type #N "text"
    em = re.match(r"#(\d{1,6})\b(.*)$", rest, re.S)
    if verb in ("tap", "type") and em:
        n, tail = int(em.group(1)), em.group(2).strip()
        if elements is None:
            return bad("no element table this turn; use coordinates")
        el = elements.get(n)
        if not isinstance(el, dict):
            return bad("no element #%d in the table" % n)
        if el.get("enabled") is False:
            return bad("element #%d is disabled" % n)
        args = {"el": n, "element": el}
        if verb == "type":
            text = _unquote(tail)
            if not text or len(text) > MAX_TYPE_CHARS:
                return bad("type #N needs quoted text (1-%d chars)" % MAX_TYPE_CHARS)
            args["text"] = text
        return Action(verb, args, s)

    if verb in _STRING_VERBS:
        text = _unquote(rest)
        if verb == "type" and (not text or len(text) > MAX_TYPE_CHARS):
            return bad("type needs text (1-%d chars)" % MAX_TYPE_CHARS)
        if verb == "open" and (not text.strip() or len(text) > MAX_OPEN_CHARS):
            return bad("open needs an app name")
        return Action(verb, {"text": text}, s)

    if verb == "back":
        return Action("back", {}, s)
    if verb == "scroll":
        sm = re.match(r"(up|down)(?:\s+(\d+(?:\.\d+)?))?$", rest, re.I)
        if not sm:
            return bad("scroll needs up|down [pages]")
        return Action("scroll", {"dir": sm.group(1).lower(),
                                 "pages": float(sm.group(2) or 1)}, s)
    if verb == "wait":
        if not re.fullmatch(r"\d+", rest):
            return bad("wait needs MS")
        ms = int(rest)
        if not 0 <= ms <= MAX_WAIT_MS:
            return bad("wait must be 0-%d ms" % MAX_WAIT_MS)
        return Action("wait", {"ms": ms}, s)

    nums = [t for t in re.split(r"[\s,]+", rest) if t]
    need = 2 if verb == "tap" else 4
    if len(nums) < need or not all(re.fullmatch(_NUM, t) for t in nums[:need]):
        return bad("%s needs %d numbers" % (verb, need))
    v = [round(float(t)) for t in nums[:need]]
    if verb == "tap":
        if not in_bounds(v[0], v[1]):
            return bad("tap outside mini screen")
        return Action("tap", {"x": v[0], "y": v[1]}, s)
    if not (in_bounds(v[0], v[1]) and in_bounds(v[2], v[3])):
        return bad("swipe point outside mini screen")
    return Action("swipe", {"x1": v[0], "y1": v[1], "x2": v[2], "y2": v[3]}, s)


# ------------------------------------------------------------- instant grammar
# Simple spoken commands matched BEFORE any model call: no network, no key,
# no waiting. Anything task-like returns None and goes to the planner.
_TASKY = re.compile(r"\b(and|then|into|with|for|about|after|before|until|"
                    r"which|if|mariyu|tarvatha|kosam)\b|[,;:!?]", re.I)
_POLITE = re.compile(r"^(?:please\s+|hey\s+julie[,\s]+|julie[,\s]+|"
                     r"can you\s+|could you\s+)+", re.I)


def instant_command(text, last_scroll=None):
    """Utterance -> list[Action] or None (planner's job)."""
    s = clean_transcript(text)
    s = _POLITE.sub("", s).rstrip(" .!").strip()
    s = re.sub(r",?\s+please$", "", s, flags=re.I).strip()
    low = s.lower()
    if not s or _TASKY.search(s):
        return None
    m = re.match(r"^(?:open|launch|start)\s+(?:the\s+)?([\w .'&+-]{1,60})$", low)
    if m and "settings and" not in low:
        return [Action("open", {"text": m.group(1).strip().title()},
                       'open "%s"' % m.group(1).strip())]
    m = re.match(r"^([\w ]+?)\s+(?:open chey|open cheyyi|theruvu|theravandi)$", low)
    if m:  # "youtube open chey"
        return [Action("open", {"text": m.group(1).strip().title()},
                       'open "%s"' % m.group(1).strip())]
    m = re.match(r"^scroll\s+(up|down)(?:\s+(\d+(?:\.\d+)?)\s*(?:pages?|screens?)?)?$", low)
    if m:
        return [Action("scroll", {"dir": m.group(1),
                                  "pages": float(m.group(2) or 1)}, s)]
    if re.match(r"^(?:kindha|kindaki|keezha)\s*(?:scroll)?\s*(?:chey|cheyyi)?$", low):
        return [Action("scroll", {"dir": "down", "pages": 1.0}, s)]
    if re.match(r"^(?:paina|paiki)\s*(?:scroll)?\s*(?:chey|cheyyi)?$", low):
        return [Action("scroll", {"dir": "up", "pages": 1.0}, s)]
    if low in ("back", "go back", "venakki", "venakki vellu", "back vellu"):
        return [Action("back", {}, s)]
    if low in ("again", "once more", "inkosari", "malli") and last_scroll:
        return [Action("scroll", dict(last_scroll), s)]
    return None


# ---------------------------------------------------------------- safety gate
_DENY_TEXT = re.compile(
    r"(rm\s+-[a-z]*r[a-z]*f|\bsudo\b|\bmkfs\b|\bdd\s+if=|"
    r"curl[^|]*\|\s*(ba|z)?sh|wget[^|]*\|\s*(ba|z)?sh)", re.I)
_RISKY_NAME = re.compile(
    r"\b(send|submit|delete|remove|pay|buy|purchase|confirm payment|"
    r"otp|password|pin|allow|install|uninstall|erase|format)\b", re.I)


def element_name(el):
    for k in ("title", "label", "placeholder", "id", "value"):
        v = (el or {}).get(k)
        if isinstance(v, str) and v.strip():
            return v.strip()
    return ""


def smallest_under(elements, x, y):
    """Smallest table element containing the point, or None."""
    hits = [(el["w"] * el["h"], n, el) for n, el in (elements or {}).items()
            if el.get("x", 0) <= x < el.get("x", 0) + el.get("w", 0)
            and el.get("y", 0) <= y < el.get("y", 0) + el.get("h", 0)]
    return min(hits, key=lambda h: (h[0], h[1]))[2] if hits else None


def gate(action, elements=None):
    """-> (verdict, reason): allow | confirm | deny. Checked before acting."""
    if action.scope != "mini":
        return "deny", "main screen is the user's alone; Julie acts only in mini"
    if action.verb == "type":
        text = action.args.get("text", "")
        if _DENY_TEXT.search(text):
            return "deny", "dangerous shell-like text"
        if "\n" in text or "\r" in text:
            return "confirm", "multiline text presses Enter and may send"
    target = ""
    if "element" in action.args:
        target = element_name(action.args["element"])
    elif action.verb == "tap" and "x" in action.args:
        el = smallest_under(elements, action.args["x"], action.args["y"])
        target = element_name(el) if el else ""
    if action.verb in ("tap", "type") and target and _RISKY_NAME.search(target):
        return "confirm", 'target is "%s" — ask the user first' % target[:60]
    return "allow", ""


def stale(element_then, element_now):
    """True when the element changed since the table was read: refuse."""
    if element_now is None:
        return True
    keys = ("title", "label", "x", "y", "w", "h", "enabled")
    return any(element_then.get(k) != element_now.get(k) for k in keys)


# ------------------------------------------------------------------- the loop
def screen_hash(state):
    """Stable hash of a screen-state dict/text for change detection."""
    if isinstance(state, (bytes, bytearray)):
        raw = bytes(state)
    else:
        raw = repr(sorted(state.items())) .encode() if isinstance(state, dict) \
            else str(state).encode()
    return hashlib.sha256(raw).hexdigest()[:16]


@dataclass
class LoopResult:
    status: str  # done|unverified|asked|stopped|stuck|max_turns|error
    summary: str = ""
    turns: int = 0
    actions: list = field(default_factory=list)   # confirmed lines + outcome
    said: list = field(default_factory=list)


class VoiceMiniLoop:
    """listen -> plan -> gate -> act in mini -> verify -> report.

    Injected callables:
      planner(task, screen, feedback) -> iterable of action lines
      read_screen() -> screen state (dict/text/bytes; hashed for change)
      act(action) -> None or error string   (mini helper; scope enforced)
      confirm(action, reason) -> bool       (user Allow; missing = no)
      verify(task, screen) -> bool|None     (done check; None = unknown)
      elements() -> {n: element dict} or None (accessibility table)
    """

    def __init__(self, planner, read_screen, act, confirm=None,
                 verify=None, elements=None, max_turns=MAX_TURNS):
        self.planner, self.read_screen, self.act = planner, read_screen, act
        self.confirm, self.verify, self.elements = confirm, verify, elements
        self.max_turns = max_turns
        self.interrupted = False
        self._last_scroll = None

    def interrupt(self):
        self.interrupted = True

    def run_utterance(self, text):
        """Voice entry: stop word and instant grammar before the planner."""
        clean = clean_transcript(text)
        if not clean:
            return LoopResult("error", "nothing heard")
        if is_stop(clean):
            self.interrupt()
            return LoopResult("stopped", "stop word heard")
        instant = instant_command(clean, self._last_scroll)
        if instant is not None:
            return self._run_actions(clean, instant, instant_mode=True)
        return self.run_task(clean)

    def _run_actions(self, task, actions, instant_mode=False):
        result = LoopResult("done", task, turns=1)
        table = self.elements() if self.elements else None
        for a in actions:
            outcome = self._dispatch(a, table, result)
            if outcome == "asked":
                result.status = "asked"
                return result
            if outcome == "stopped":
                result.status = "stopped"
                return result
        if instant_mode:
            result.summary = "instant: " + "; ".join(result.actions)
        return result

    def _dispatch(self, a, table, result):
        if self.interrupted:
            result.actions.append("%s (skipped: stopped)" % a.raw)
            return "stopped"
        verdict, reason = gate(a, table)
        if verdict == "deny":
            result.actions.append("%s (denied: %s)" % (a.raw, reason))
            return "denied"
        if verdict == "confirm":
            ok = False
            if self.confirm is not None:
                try:
                    ok = bool(self.confirm(a, reason))
                except Exception:
                    ok = False
            if not ok:
                result.actions.append("%s (not confirmed: %s)" % (a.raw, reason))
                return "asked"
        if "element" in a.args and self.elements:
            now = (self.elements() or {}).get(a.args["el"])
            if stale(a.args["element"], now):
                result.actions.append("%s (refused: stale target)" % a.raw)
                return "stale"
        err = None
        try:
            err = self.act(a)
        except Exception as exc:  # actor failure is feedback, not a crash
            err = "%s: %s" % (type(exc).__name__, exc)
        if a.verb == "scroll" and not err:
            self._last_scroll = dict(a.args)
        if a.verb in ("say", "ask"):
            result.said.append(a.args.get("text", ""))
        result.actions.append("%s (%s)" % (a.raw, "ok" if not err else "error: %s" % err))
        return "error" if err else "ok"

    def run_task(self, task):
        result = LoopResult("max_turns", "", turns=0)
        feedback = []
        prev_actions, repeat_streak = [], 0
        for turn in range(1, self.max_turns + 1):
            if self.interrupted:
                result.status, result.summary = "stopped", "user stopped"
                return result
            result.turns = turn
            screen = self.read_screen()
            before = screen_hash(screen)
            table = self.elements() if self.elements else None
            width = screen.get("width") if isinstance(screen, dict) else None
            height = screen.get("height") if isinstance(screen, dict) else None
            try:
                lines = list(self.planner(task, screen, list(feedback)))
            except Exception as exc:
                result.status = "error"
                result.summary = "planner failed: %s" % exc
                return result
            feedback = []
            turn_actions, done_summary, asked = [], None, False
            for line in lines:
                if done_summary is not None:
                    break  # lines after done never run
                parsed = parse_action(line, width, height, table)
                if parsed is None:
                    continue
                if isinstance(parsed, tuple):
                    feedback.append("rejected %r: %s" % (line, parsed[1]))
                    continue
                if parsed.verb in MUTATING:
                    turn_actions.append(parsed.raw)
                outcome = self._dispatch(parsed, table, result)
                if outcome == "asked":
                    asked = True
                    break
                if outcome == "stopped":
                    result.status, result.summary = "stopped", "user stopped"
                    return result
                if outcome in ("denied", "stale", "error"):
                    feedback.append(result.actions[-1] + " — do something different")
                if parsed.verb == "ask":
                    asked = True
                    break
                if parsed.verb == "done":
                    done_summary = parsed.args.get("text", "") or "done"
            if asked:
                result.status = "asked"
                result.summary = result.said[-1] if result.said else "needs user Allow"
                return result
            after = screen_hash(self.read_screen())
            moved = after != before
            if done_summary is not None:
                verdict = self.verify(task, self.read_screen()) if self.verify else None
                if verdict is True:
                    result.status, result.summary = "done", done_summary
                elif verdict is False:
                    feedback.append("done refused: screen does not show it yet; continue")
                    continue
                else:
                    result.status, result.summary = "unverified", done_summary
                return result
            # repeat / stuck guard: same mutating actions, no screen change
            if turn_actions and turn_actions == prev_actions and not moved:
                repeat_streak += 1
                if repeat_streak >= 2:
                    result.status = "stuck"
                    result.summary = "same actions, screen not changing: " + "; ".join(turn_actions)
                    return result
                feedback.append("same actions as last turn and screen did not "
                                "change; do something different or ask")
            elif turn_actions:
                repeat_streak = 0
            if turn_actions:
                prev_actions = turn_actions
            if not lines:
                feedback.append("no action lines; reply with actions only")
        result.summary = "turn limit reached without verified done"
        return result
