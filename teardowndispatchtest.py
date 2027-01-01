"""Local tests: python3 teardowndispatchtest.py (no network/quota)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engines.teardown_dispatch import (
    is_teardown_order, build_manifest, validate_manifest, parse_heroes)

# The exact Dec 30 order that fell through to generic create.
ORDER = ("Julie, naaku oka size comparison video create cheyu. Human, car, "
         "whale, Burj Khalifa sizes correct ga compare chesi chupinchu. "
         "Script, voice, captions, edit motham nuvve A to Z cheyu.")
assert is_teardown_order(ORDER), "size order must dispatch to teardown"
assert parse_heroes(ORDER) == ["human", "burj khalifa", "whale", "car"] or \
    set(parse_heroes(ORDER)) == {"human", "car", "whale", "burj khalifa"}

# Generic orders are NOT hijacked.
assert not is_teardown_order("oka funny reel video create cheyu")
assert not is_teardown_order("birthday video cheyu, music pettu")
assert is_teardown_order("TEARDOWN:on motor ela pani chesthundhi")
assert is_teardown_order("electric motor teardown video")
assert is_teardown_order("compare the sizes of a human and a whale")

# Fail closed: today's real legs (render queued, voice walled,
# assets/research owed) must block with exact reasons, no fake pass.
m = build_manifest(ORDER)
problems = validate_manifest(m)
joined = " | ".join(problems)
assert "render leg" in joined, problems
# Voice is SECONDARY (Ajju Dec31): never a hard blocker.
assert "voice leg" not in joined, problems
# Skillpack fills dims/checklist/refs/assets for known heroes.
assert "no verified" not in joined, problems

# GitHub render leg alone satisfies the render gate (proven Jan01).
m_gh = build_manifest("stirling engine video cheyu",
                      legs={"render_gh": True, "assets": True})
assert validate_manifest(m_gh) == [], validate_manifest(m_gh)
m_none = build_manifest("stirling engine video cheyu", legs={})
assert any("render leg" in p for p in validate_manifest(m_none))

# Pass path: all preconditions genuinely met -> no blockers.
m2 = build_manifest("size comparison human", legs={
    "render_kaggle": True, "voice": True, "assets": True, "research": True})
m2["heroes"][0]["checklist_items"] = 25
m2["heroes"][0]["reference_photos"] = 2
assert validate_manifest(m2) == [], validate_manifest(m2)

# Scope guard: >4 heroes splits, never thins detail.
m3 = build_manifest("size comparison human car whale burj khalifa house stadium")
assert any("split the sheet" in p for p in validate_manifest(m3))

print("teardown dispatch tests: ALL PASS")
print("Dec30 order blockers:", len(problems))
for p in problems:
    print(" -", p)
