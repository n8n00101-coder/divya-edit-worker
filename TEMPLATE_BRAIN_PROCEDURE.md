# Template edit brain — procedure (2026-12-21)

Ajju order: ALL motion-graphics templates into Julie's edit brain.

## Where things live
- Registry/selection: `template_registry.py` (+ `kanika_features.py`
  58 rows, committed — was untracked/lost before).
- Engines: `engines/` — motion_sites(+v2), present5 pres1-5 +
  present5_common, swiss_shadow + styles5_common, layout_variants
  (styles5c shapes = layout variants ONLY, never styles), whitestair,
  paper_templates, vox_edit, clean_intro, retro_archival_edit,
  kanika_* (7), alia_voice (runner-native te_alia), present_concepts
  (generic beat adapter rendering every concept's signature scene).
- Prompt Motion: `cfworker/prompt_motion.mjs` + registry entry.
- Worker: TEMPLATE_BRAIN_RULE in prompt, templatesOn() stamp
  `TEMPLATES:on CONCEPT:<picked> LASTCONCEPT:<prev>` in startCreate,
  heldOrderHit() chat refusal (app + WA), R40 bypass for template
  orders (default short).
- Runner: template_job leg on TEMPLATES:on — held re-check, concept
  from stamp/registry, Kanika per-beat picks, casual script (groq,
  deterministic fallback), Alia synth, concept render, upload with
  concept/picks note. Runner code must ALSO land on `main`
  (edit.yml dispatches ref=main).

## Laws
- Concept first, then per-beat features; never repeat last concept;
  shape change ≠ style change.
- Captions max 3-5 words, small, empty space, animated
  (compliance cap wmax=5, doc long (3,5), concept pill ≤4).
- Casual script, never formal/book-like.
- Alia te_alia 1.2 TE / 1.1 EN, loudnorm -16, never substitute.
- HELD NEVER: watermark remover, clothes remover, paid-template
  copy, TransitionHook clip reuse — refused in chat, registry pick,
  and runner. Patterns only, original code/assets.
- Stamp-with-no-consumer is the Dec-19 failure: every stamp must
  have a runner consumer + rig + order-only proof.

## Mistakes to not repeat
- Kanika registry built untracked in a side worktree → lost in
  merges, stamp nobody read. Commit immediately, land on main.
- Registry-only merge without engines = same failure.
- Worker additions stay <50KB summaries; engines runner-side only.
