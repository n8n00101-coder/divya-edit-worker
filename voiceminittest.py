#!/usr/bin/env python3
"""voiceminittest.py — rig for voice_mini.py (2026-12-18).

Fake planner/screen/actor; no phone, no model, no network.
Rig pass is NOT live voice or real-phone mini proof.
"""
import voice_mini as vm

PASS = FAIL = 0


def check(name, cond):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("PASS", name)
    else:
        FAIL += 1
        print("FAIL", name)


# transcript + stop words
check("noise tags dropped", vm.clean_transcript("[BLANK_AUDIO] (coughs)") == "")
check("words kept", vm.clean_transcript("♪ open youtube ♪") == "open youtube")
check("stop whole utterance", vm.is_stop("Stop!") and vm.is_stop("aapey"))
check("stop-the-timer is a task", not vm.is_stop("stop the timer"))

# instant grammar (no model)
a = vm.instant_command("Julie, open YouTube please")
check("instant open", a and a[0].verb == "open" and a[0].args["text"] == "Youtube")
a = vm.instant_command("youtube open chey")
check("instant open telugu", a and a[0].verb == "open")
a = vm.instant_command("scroll down 2 pages")
check("instant scroll", a and a[0].args == {"dir": "down", "pages": 2.0})
check("tasky phrase goes to planner",
      vm.instant_command("open settings and turn on dark mode") is None)
check("back telugu", vm.instant_command("venakki vellu")[0].verb == "back")

# parser
check("tap xy", vm.parse_action("tap 100 200", 400, 800).args == {"x": 100, "y": 200})
check("tap outside rejected", isinstance(vm.parse_action("tap 999 200", 400, 800), tuple))
check("prose ignored", vm.parse_action("Now I will look at the screen") is None)
check("type quoted", vm.parse_action('type "telugu folk latest"').args["text"]
      == "telugu folk latest")
table = {1: {"title": "Search", "x": 0, "y": 0, "w": 100, "h": 50, "enabled": True},
         2: {"title": "Send", "x": 10, "y": 10, "w": 40, "h": 20, "enabled": True},
         3: {"title": "Off", "x": 0, "y": 60, "w": 50, "h": 20, "enabled": False}}
check("tap #N", vm.parse_action("tap #1", elements=table).args["el"] == 1)
check("disabled #N rejected", isinstance(vm.parse_action("tap #3", elements=table), tuple))
check("no table #N rejected", isinstance(vm.parse_action("tap #1"), tuple))
check("wait cap", isinstance(vm.parse_action("wait 99999"), tuple))

# safety gate
check("main scope denied",
      vm.gate(vm.Action("tap", {"x": 1, "y": 1}, "tap 1 1", scope="main"))[0] == "deny")
check("send element confirms",
      vm.gate(vm.parse_action("tap #2", elements=table), table)[0] == "confirm")
check("smallest under point names tap",
      vm.element_name(vm.smallest_under(table, 20, 15)) == "Send")
check("pixel tap on Send confirms",
      vm.gate(vm.parse_action("tap 20 15", 400, 800), table)[0] == "confirm")
check("shell text denied",
      vm.gate(vm.parse_action('type "sudo rm -rf /"'))[0] == "deny")
check("multiline confirms",
      vm.gate(vm.parse_action('type "hi\\nthere"'))[0] == "confirm")
check("stale element", vm.stale(table[1], dict(table[1], x=5))
      and not vm.stale(table[1], dict(table[1])))


# loop: fake mini screen that reacts to actions
def make_loop(planner, confirm=None, verify=None, elements=None):
    state = {"screen": {"width": 400, "height": 800, "app": "home", "n": 0},
              "acted": []}

    def act(a):
        state["acted"].append(a.raw)
        state["screen"]["n"] += 1
        if a.verb == "open":
            state["screen"]["app"] = a.args["text"]
        return None

    loop = vm.VoiceMiniLoop(planner, lambda: dict(state["screen"]), act,
                            confirm=confirm, verify=verify, elements=elements)
    return loop, state


# happy path: open -> tap -> done verified
turns = iter([['open "YouTube"'], ["tap 100 200"], ['done "video playing"']])
loop, st = make_loop(lambda t, s, f: next(turns), verify=lambda t, s: True)
r = loop.run_task("youtube lo telugu folk latest search chesi play chey")
check("loop done verified", r.status == "done" and len(st["acted"]) == 3)

# done not believed without verify
turns = iter([['done "played"']])
loop, _ = make_loop(lambda t, s, f: next(turns))
check("done unverified honest", loop.run_task("play").status == "unverified")

# verify false -> keeps going, then passes
turns = iter([['done "played"'], ["tap 10 10"], ['done "played"']])
verdicts = iter([False, True])
loop, _ = make_loop(lambda t, s, f: next(turns), verify=lambda t, s: next(verdicts))
check("done refused then done", loop.run_task("play").status == "done")

# risky tap asks; no confirm callback = no action
turns = iter([["tap #2"]])
loop, st = make_loop(lambda t, s, f: next(turns), elements=lambda: table)
r = loop.run_task("send it")
check("risky asks, nothing acted", r.status == "asked" and st["acted"] == [])

# confirmed risky tap acts
turns = iter([["tap #2"], ['done "sent"']])
loop, st = make_loop(lambda t, s, f: next(turns), confirm=lambda a, why: True,
                     verify=lambda t, s: True, elements=lambda: table)
check("confirmed acts", loop.run_task("send it").status == "done")

# stuck guard: same tap, screen never changes
def frozen_act_loop():
    state = {"screen": {"width": 400, "height": 800, "app": "x"}}
    return vm.VoiceMiniLoop(lambda t, s, f: ["tap 100 200"],
                            lambda: dict(state["screen"]), lambda a: None)
check("stuck detected", frozen_act_loop().run_task("tap forever").status == "stuck")

# voice entry: stop + instant, planner untouched
loop, st = make_loop(lambda t, s, f: (_ for _ in ()).throw(AssertionError))
check("voice stop", loop.run_utterance("aapey").status == "stopped")
loop, st = make_loop(lambda t, s, f: (_ for _ in ()).throw(AssertionError))
r = loop.run_utterance("open youtube")
check("voice instant no planner", r.status == "done" and st["screen"]["app"] == "Youtube")

print("\n%d PASS %d FAIL" % (PASS, FAIL))
raise SystemExit(1 if FAIL else 0)
