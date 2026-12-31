# VGC Battle Helper for Specs — Component Plan

## Context
Build a Specs lens that advises a player through a VGC (Pokémon Champions format) match:
team entry → bring-4 pick → per-turn attack/switch/target advice. The project dir is a blank
Lens Studio template (`Assets/Scene.scene` only), so everything below is new.

Decisions from the user:
- Screen: TV/monitor first, handheld later.
- Compute: hybrid. Calc and data on-device; cloud vision for hard recognition.
- Team input: pokepast.es URL, entered before the battle.
- Staged MVP. Manual confirmation by voice first ("I am facing Regidrago, Primarina, …").
- Per-turn manual confirmation of revealed opponent moves (closed team sheets).
- Build and test the decision logic separately from the lens, in parallel with vision.

Note: official tournaments ban outside assistance. Target practice and ladder review.

## Architecture: three tracks, one shared core

```
 [Track A: vgc-core (pure TS, no Lens deps)] ──bundled──▶ [Track B: Specs lens shell]
                    ▲                                              ▲
            [Data pipeline + sync]                   [Track C: vision recognition]
```

### Track A — `vgc-core` engine (build first, test from terminal)
A plain TypeScript package. It runs in Node for tests/CLI and is bundled (esbuild → single
ES2021 file) into `Assets/` for the lens. No `window`, `fetch`, or Node APIs inside core;
I/O is injected.

1. **Data model** — species, moves, items, abilities, learnsets, format rules (Champions
   regulation, legal list, item clause, level 50, bring 6 pick 4).
2. **PokePaste parser** — text → `PokemonSet` (species, item, ability, nature/spread, tera
   or format-equivalent mechanic, 4 moves). Reuse `@pkmn/sets` if it fits.
3. **Damage calculator** — adapter over `@smogon/calc` (MIT, TS). Doubles spread modifier,
   weather, terrain, screens, Helping Hand, Friend Guard, Intimidate, etc. Must confirm
   Champions mechanics are supported; patch a fork if they differ from Gen 9.
4. **Opponent set inference** — prior from usage stats (top items/abilities/spreads/moves per
   species); Bayesian update from revealed moves, items, abilities, damage taken, and speed
   order. Output: a weighted list of candidate sets per opponent.
5. **Battle state tracker** — HP% both sides, status, stat stages, field (weather, terrain,
   Trick Room, Tailwind, screens with turn counters), which 4 the opponent brought, revealed info.
6. **Team preview selector** — scores each 4-of-6 (15 combos) × lead pair against the
   opponent's 6 using matchup matrix (calc ranges, speed tiers, type coverage, threat lists).
   Output: bring 4 + lead 2 + back 2, with a one-line reason.
7. **Turn decision engine** — enumerate joint actions for your 2 actives (move × target,
   Protect, switch, mechanic). Model opponent action distribution (heuristic policy from
   inferred sets). Start with depth-1 expectimax using calc KO probabilities and speed order;
   upgrade to shallow search / MCTS later. Output: top 2–3 recommendations with KO %, risk notes.
8. **CLI harness** — REPL: load paste URL, type opponent team, step turns, enter reveals,
   print advice. Same command grammar as the voice input.
9. **Evaluation** — unit tests vs Showdown calc outputs; replay fixtures (parse Showdown
   logs, ask the engine at each turn, compare to winner's action); self-play via
   `@pkmn/sim` against simple bots.

### Data pipeline + sync
- Offline build script produces a versioned **data bundle** (JSON, compressed): dex data,
  format rules, monthly usage stats for the Champions format.
- Host on Snap-approved infra (Snap Cloud storage per `specs-snap-cloud` skill); no
  external hosting.
- Lens ships with a baseline bundle in `Assets/`, caches the newest in persistent storage,
  and checks a version manifest on launch (InternetModule). Full offline play from cache.

### Track B — Specs lens shell
1. **Setup flow (pre-battle)** — enter pokepast.es URL (AR keyboard or QR); fetch
   `pokepast.es/<id>/json`, parse, show team card for confirmation; store locally.
2. **Voice input** — ASR module (`specs-asr`). Grammar for: opponent team, opponent's
   brought/lead mons, "X used Y on Z", HP corrections, field changes. Fuzzy match species
   and move names against the dex (phonetic + edit distance); always echo for confirm.
3. **Game state machine** — Setup → Team Preview → Turn N (await reveals → advise →
   await outcome) → Game end. Undo for every confirmation.
4. **UI** — UIKit panels: setup card, bring-4 card, per-turn card (per active: action,
   target, KO % range, one-line reason), confirm/correct chips. Head-locked or anchored
   beside the TV.
5. **Core bridge** — loads bundled `vgc-core`, feeds it state, renders its output.

### Track C — Vision recognition (parallel, staged)
1. **Screen localization** — find the TV quad in the camera frame (`specs-camera`), compute
   homography, rectify to a canonical game-screen image.
2. **Screen classifier** — which game screen: team preview, move select, battle text, end.
3. **Team preview reader** — 6 opponent sprites/icons → species. Start with a cloud vision
   model (`specs-ai-remote-service`) on a single keyframe; later an on-device SnapML
   classifier trained on Champions menu icons.
4. **Battle HUD + text reader** — OCR of names, HP bars/%, and the battle log ("The
   opposing Rillaboom used Fake Out!"). This can auto-fill revealed moves.
5. **Confidence gating** — each result carries a score; below threshold → voice/tap
   confirmation. Vision output uses the same event schema as voice input.
6. **Handheld support (later)** — glare, small screen, motion; retrain/tune models.

## Shared contract (lets tracks proceed in parallel)
A single `BattleEvent` schema (`OpponentTeamSeen`, `BroughtRevealed`, `MoveUsed`,
`HpChanged`, `FieldChanged`, `Fainted`, `SwitchedIn`) with `source: voice|vision|cli|tap`
and `confidence`. Core consumes only events. CLI, voice, and vision are all producers.

## Phases
0. **Foundations spike** — prove `@smogon/calc` bundles and runs inside a Lens TS
   script; confirm Champions mechanics/data source; confirm pokepast.es JSON fetch and ASR
   work on Specs.
1. **Core + CLI** (Track A) — parser, calc adapter, state, bring-4, depth-1 turn advice.
2. **Lens MVP** (Track B) — paste setup, voice confirmation, turn cards, local data bundle.
3. **Data sync** — versioned bundle and update check.
4. **Vision v1** (Track C) — TV localization, team preview via cloud model, battle-log OCR.
5. **Vision v2** — on-device models, handheld screens, smarter search in core.

## Proposed layout
```
vgc-helper/
  packages/vgc-core/      # Track A, Node + bundle target
  tools/cli/              # REPL harness
  tools/data-build/       # data bundle builder
  lens/                   # this Lens Studio project (vgc-helper-lens.esproj)
    Assets/Scripts/Core/vgc-core.bundle.js
    Assets/Scripts/{Setup,Voice,Turn,Vision}/...
```

## Risks to confirm early
- Champions mechanics/data may differ from Gen 9 Showdown data (stat system, battle
  mechanic, legal list). Calc accuracy depends on this.
- Usage stats for the Champions format: source and licence.
- Bundle size and CPU cost of calc + search on Specs.
- Cloud vision latency per turn; VGC turn timers are short.

## Verification
- Track A: `vitest` unit tests vs known Showdown calc numbers; replay-fixture accuracy
  score; CLI walkthrough of a full recorded match.
- Track B: LEAF scenarios driving setup → voice confirm → turn card in Lens Studio preview;
  push to device and run a real match with manual input.
- Track C: labelled frame set from recorded TV footage; precision/recall per reader;
  end-to-end match with vision + confirm fallback.

---

# Addendum 1 — Phase 0 outcome (2026-12-28)

Status: Phase 0 done except on-device checks. Detail and evidence: `~/specs/vgc helper/vgc-helper/PHASE0-RESULTS.md`.

## Environment
- Lens project is set up for SPECS 27: Spectacles target, camera with DeviceTracking World, preview on `SPECS 27` stereo, UIKit 4.0.1 with InteractionKit 4.0 (4 packages).
- Build with the `ls-clad` specs skills. Blender is not installed; this plan does not need it.
- Spike code is in `vgc-helper/spike/` and `Default/Assets/Scripts/Spike/`. Scene object `VgcSpike` is disabled. Delete both when Phase 1 starts.

## Results against the Phase 0 checklist
| Check | Result |
|---|---|
| `@smogon/calc` bundles and runs in a Lens script | Pass. esbuild ES2021 IIFE, 943 KB (516 KB minified). Same damage range in Node and in the Lens Studio preview. |
| Champions mechanics supported | Pass. The calc has a Champions engine, selected with `Generations.get(0)`. |
| Champions data current | Pass on master only. npm 0.12.0 (2026-09-18) lacks Regidrago and Choice Band. |
| pokepast.es JSON | Pass. `/<id>/json` returns `{author, title, notes, paste}`. `@pkmn/sets` parses a real 6-Pokémon paste. |
| Lens fetch and ASR | Pass for fetch (200) and for starting a session in the preview. ASR accuracy is untested. |
| Usage stats source | Smogon `stats/<month>/chaos/gen9championsvgc2026regmc-1500.json`. No Reg M-D stats yet. |

## Decisions that change the plan
1. **Calc source.** Track `smogon/damage-calc` master, not npm. `tools/update-calc.sh` builds it and records the commit in `vendor/smogon-calc-master.sha`. Built at `ea00d90`: 391 species, 178 items, 536 moves, 231 abilities.
2. **Target format.** VGC 2026 Regulation M-D (started 2026-12-02), Champions mod. Showdown's `data/mods/champions` is a cross-check source, not the calc's data source.
3. **Stat points.** Paste `EVs:` lines are Champions stat points, max 32 per stat. Gen 0 reads them 1:1. The parser must reject values over 32.
4. **Update split.** The calc and its dex data are compiled into the lens, so new species, moves or mechanics need a rebuilt lens. Legal list, usage stats and set priors ship in the data bundle (Data pipeline section) and update without a new lens.
5. **Usage stats are too big.** The Reg M-C 1500 file is about 5.7 MB gzipped. `tools/data-build` must trim it to the top moves, items, abilities and spreads per species.
6. **Interim stats.** Use Reg M-C stats until Smogon publishes M-D. Check `stats/2026-12` in early January 2027.
7. **Project layout.** Keep `packages/vgc-core`, `tools/` and `vendor/` in `~/specs/vgc helper/vgc-helper/`, beside the lens project. Bundle `vgc-core` into `Assets/Scripts/Core/`. Lens Studio only reads `Assets/`.

## Open items
- **Team sheets.** Showdown's M-D format uses Open Team Sheets. The plan assumes closed. Confirm what the in-game ladder uses. Open sheets would remove most per-turn reveal entry and change Track B and Track C scope.
- **Open upstream calc bugs** (as of 2026-12-28) that can affect accuracy: Flash Fire (#877, fix in #878), Disguise (#861), Mimicry (#860), Fire Mane (#859). Re-check on each calc update.
- **On-device checks** still needed on a SPECS 27: calc CPU time, and ASR accuracy for species and move names.
- **Voice commands.** The `specs-asr` skill warns that keyword and command recognition is unreliable. Design the voice grammar with a pinch or tap fallback from the start.

## Process change
Plan each phase just before building it. Opus writes the per-phase plan, Sonnet implements. Next: the Phase 1 plan, informed by this addendum.
