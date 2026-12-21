"""Template-order casual script stage (tastefix Dec 21).

Root defect fixed: template_job wrapped the film-grade groq_chat
(keys x 3 models, 90s/call, 5/15/45s backoff x4 sweeps) in a 45s
cap, so any 429/slow first model guaranteed the deterministic
generic fallback -- and that fallback was delivered as success
("Idhi boring ga undhi", Ajju). Here: fast model first, small
max_tokens, per-call 20s timeout, key rotation, repair re-prompt
naming the defect, topic-specificity gate, and NO fallback lines:
total failure raises ScriptFailed so the job fails honestly
instead of shipping a boring generic video.
"""
import json
import os
import re
import time


# Fast-first: a 6-line JSON script does not need the 120b reasoner.
MODELS = ["openai/gpt-oss-20b", "openai/gpt-oss-120b",
          "moonshotai/kimi-k2-instruct-0905"]
CALL_TIMEOUT_S = 20
BUDGET_S = 170          # whole stage ceiling, well inside job budget
GENERIC = ("simple ga cheptha", "chaala use avthundhi",
           "time kuda save avthundhi", "try chesi chudu",
           "nachithe share cheyyi", "gurinchi telusa")
STOP = set("gurinchi oka video cheyu cheyyi motion graphics short "
           "alia voice tho nuvve select chesi the and for with".split())


class ScriptFailed(RuntimeError):
    pass


def topic_keywords(topic, user_prompt=""):
    words = re.findall(r"[a-z0-9]{3,}", (topic + " " + user_prompt).lower())
    return [w for w in dict.fromkeys(words) if w not in STOP][:6]


def validate(title, lines, topic, user_prompt=""):
    """Return list of defects; empty = topic-specific casual script."""
    defects = []
    if not title or len(title.split()) > 5:
        defects.append("title missing/too long")
    if len(lines) < 5:
        defects.append(f"only {len(lines)} lines, need 6")
    caps = [str(x.get("caption", "")).strip() for x in lines]
    for c in caps:
        if not (2 <= len(c.split()) <= 7):
            defects.append(f"line not 2-7 words: {c!r}")
        if any(g in c.lower() for g in GENERIC):
            defects.append(f"generic filler line: {c!r}")
    if any(not str(x.get("tts", "")).strip() for x in lines):
        defects.append("tts missing on a line")
    kws = topic_keywords(topic, user_prompt)
    if kws:
        hits = sum(1 for c in caps if any(k in c.lower() for k in kws))
        hook_hit = caps and any(k in caps[0].lower() for k in kws)
        concrete = any(re.search(r"\d", c) for c in caps)
        if hits < 2 and not (hook_hit and concrete):
            defects.append(
                f"topic words {kws} in only {hits} lines; hook + at "
                "least 2 lines must name the topic/concrete detail")
    return defects


def _parse(out):
    m = re.search(r"\{.*\}", out or "", re.S)
    data = json.loads(m.group(0))
    title = str(data["title"]).strip()[:40]
    lines = [{"caption": str(x["caption"]).strip()[:80],
              "tts": str(x["tts"]).strip()[:140]}
             for x in data["lines"]][:7]
    return title, lines


def _messages(topic, user_prompt, repair=""):
    sys_p = (
        "You write SHORT casual Romanized-Telugu motion-graphics scripts, "
        "like talking to a close friend — NEVER formal/book-like, never "
        "generic filler. Every line must be about THIS topic: name it, "
        "give one concrete example or number, one surprising hook first. "
        "Basic English words mixed naturally, numbers in English. "
        "Reply ONLY JSON: {\"title\": \"2-4 word title\", \"lines\": "
        "[{\"caption\": \"romanized telugu max 6 words\", \"tts\": "
        "\"same line in Telugu script\"}]} exactly 6 lines: hook, "
        "4 value beats, friendly CTA last.")
    user = f"Topic: {topic}\nOrder: {user_prompt[:400]}"
    if repair:
        user += ("\nPrevious attempt REJECTED: " + repair +
                 "\nRewrite fully topic-specific, no generic lines.")
    return [{"role": "system", "content": sys_p},
            {"role": "user", "content": user}]


def _call(key, model, messages):
    import httpx  # runner installs it; lazy so rig imports clean
    body = {"model": model, "messages": messages,
            "temperature": 0.9, "max_tokens": 700}
    if model.startswith("openai/gpt-oss"):
        body["reasoning_effort"] = "low"
    r = httpx.post("https://api.groq.com/openai/v1/chat/completions",
                   json=body, headers={"Authorization": f"Bearer {key}"},
                   timeout=CALL_TIMEOUT_S)
    if r.status_code != 200:
        raise RuntimeError(f"{model} HTTP {r.status_code}")
    out = r.json()["choices"][0]["message"]["content"] or ""
    if not out.strip():
        raise RuntimeError(f"{model} empty")
    return out


def write_script(topic, user_prompt="", keys=None, call=None,
                 sleep=time.sleep, budget_s=BUDGET_S):
    """Returns (title, lines) topic-specific, or raises ScriptFailed.
    call(key, model, messages)->text is injectable for rig tests."""
    keys = keys if keys is not None else [
        k.strip() for k in os.environ.get("GROQ_KEY", "").split(",")
        if k.strip()]
    if not keys:
        raise ScriptFailed("GROQ_KEY ledu job payload lo")
    call = call or _call
    deadline = time.monotonic() + budget_s
    repair, last = "", ""
    attempt = 0
    # 3 rounds: normal, repair-prompt, repair-prompt; rotate key+model
    # each attempt so one rate-limited key/model never stalls the stage.
    while attempt < 9 and time.monotonic() < deadline:
        key = keys[attempt % len(keys)]
        model = MODELS[attempt % len(MODELS)]
        try:
            title, lines = _parse(call(key, model,
                                       _messages(topic, user_prompt, repair)))
            defects = validate(title, lines, topic, user_prompt)
            if not defects:
                print(f"template script ok attempt={attempt} model={model}",
                      flush=True)
                return title, lines
            repair = "; ".join(defects)[:300]
            last = "validation: " + repair
            print("template script rejected:", last, flush=True)
        except Exception as e:  # 429/5xx/timeout/parse: next key+model
            last = str(e)[:160]
            print(f"template script attempt {attempt} {model}: {last}",
                  flush=True)
        attempt += 1
        if attempt % 3 == 0 and attempt < 9:
            sleep(4 if attempt == 3 else 10)
    raise ScriptFailed(f"script brain fail ({last})")
