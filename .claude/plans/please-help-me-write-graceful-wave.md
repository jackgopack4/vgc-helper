# VGC Battle Helper — Phase 1 Plan: `vgc-core` + CLI (Track A)

## Context
Phase 0 proved the risky parts. `@smogon/calc` master (`ea00d90`) has a Champions engine (`Generations.get(0)`) and current Reg M-D data. It bundles to an ES2021 file and gives the same results in Node and in the Lens Studio preview. pokepast.es JSON works and `@pkmn/sets` parses it. See Addendum 1 of `~/.claude/plans/help-me-think-about-cozy-seahorse.md` and `vgc-helper/PHASE0-RESULTS.md`.

Phase 1 builds the decision engine as a plain TypeScript package. It is tested from the terminal and bundled into the lens. The output is a CLI that can step through a full match and give bring-4 and per-turn advice. A Lens smoke test must show that the same bundle loads and runs in the SPECS 27 preview, so that Phase 2 (lens MVP) only needs to add UI and voice.

Decisions for this phase:
- **Team sheets: support both modes.** The player's full paste is always available.
  - **Closed sheets:** there is no opponent sheet. Only the opponent's six species are known at preview. The usage prior and the Bayesian update infer everything else.
  - **Open sheets:** the core also gets an opponent sheet.
- **The opponent sheet is partial. It is not the same as the player's paste.** It gives species, ability, item, moves and nature. It does not give stat points (spreads). The core must model it as its own type, `OpponentSheet`. It must never reuse `PokemonSet` and fill in stat points as if they were known. Spreads stay inferred, and the nature narrows the spread candidates.
- **Evaluation: unit tests + replay fixtures.** Self-play with `@pkmn/sim` moves to Phase 5.
- Target format is VGC 2026 Reg M-D, Champions mechanics. Use Reg M-C usage stats until Smogon publishes M-D stats.
- Opus wrote this plan. Sonnet implements it.

Out of scope: UI, voice, the data hosting/sync (Phase 3), vision, and on-device CPU checks (Phase 2, on hardware). Also out of scope: trained models. If tuning is needed later, the opponent score is linear in its features, so fitting the weights from replays is a conditional-logit regression done offline. The result is a JSON weights file, with no runtime library. Lens Studio's ML Component takes ONNX and TFLite files (10 MB limit) if a larger model is ever needed.

## Repo layout (in `~/specs/vgc helper/vgc-helper/`)
```
vgc-helper/
  package.json             # npm workspaces; scripts: test, build:bundle, cli, data:build
  tsconfig.base.json       # strict, target es2021, lib es2021 only (no DOM, no Node in core)
  vendor/                  # existing: smogon-calc-master.tgz + .sha
  tools/update-calc.sh     # existing; change default DEST to packages/vgc-core
  packages/vgc-core/
    src/{format,parse,calc,events,state,infer,preview,turn}/  + index.ts
    data/                  # generated: legal list, trimmed usage priors (JSON)
    test/                  # vitest
  tools/cli/               # REPL harness (Node)
  tools/data-build/        # usage-stats trimmer + legal-list extractor (Node)
  tools/build-bundle/      # esbuild → Default/Assets/Scripts/Core/
  fixtures/{pastes,calc-cases,replays}/
```
Run `git init` at `vgc-helper/` and commit after each milestone. `vgc-helper` is not a git repo yet. Remove `spike/` in M0.

## Core rules
- `vgc-core` has no `window`, `fetch`, `fs`, `process` or timers. All I/O is passed in (paste text, data JSON, clock). Enforce with lib `es2021` and an ESLint `no-restricted-globals` rule.
- Use only gen 0 (Champions) data from the calc. If a species, item, ability or move is not in gen 0, report it as an `UnknownEntity` warning. Never drop it without a warning.
- All public functions are deterministic for a given input and RNG seed. This makes tests and replays repeatable.

## Dependency graph (added 2026-12-29)
```
M0 scaffold
 └─ M1 data + BattleEvent contract
     ├─ M2 PokePaste parser ───────────────┐
     ├─ M3 calc adapter (memoized) ──┐     │
     └─ M4 battle state tracker ─────┤     │
                                     ▼     │
                     M5 opponent inference │   DONE
                     (expectedDamage, outspeedProb, candidatesOf, moveProbs)
                         │                 │
          ┌──────────────┴───┐             │
          ▼                  ▼             │
   M6 preview selector   M7 turn engine ◄──┘
   (needs M2, M3, M5)    (needs M3, M4, M5)
          └────────┬─────────┘
                   ▼
        M8 CLI + replay eval (drives M6 and M7)
                   ▼
        M9 bundle + Lens smoke test
```
M6 and M7 are independent and can be planned and built in parallel. Critical path: M5, M7, M8, M9. The M2 and M3 edges are inferred from what each milestone consumes.

## Milestones

### M0 — Scaffold and spike cleanup
- Create the workspace, `tsconfig.base.json`, vitest, ESLint, and `git init`.
- Point `tools/update-calc.sh` at `packages/vgc-core`. Install `@smogon/calc` from `vendor/smogon-calc-master.tgz`, `@pkmn/sets`, and `esbuild`.
- Delete `vgc-helper/spike/`.
- Lens side (CLAD): use the `ls-clad:editor-api` skill and `ExecuteEditorCode` (or `scene-graphql`) to delete the disabled `VgcSpike` scene object. Then delete `Assets/Scripts/Spike/` and save the project.
- Done when `npm test` runs an empty suite and the Lens scene has no spike objects.

### M1 — Format data and the `BattleEvent` contract
- `format/`: Reg M-D rules (level 50, bring 6 pick 4, item clause, species clause, stat points max 32 per stat and a total cap). Load the legal list from `data/legal-mD.json`.
- `tools/data-build/legal-list`: extract the legal list from Showdown `data/mods/champions/formats-data.ts`, using the "VGC 2026 Reg M-D" ruleset in `config/formats.ts`. Check each entry resolves in calc gen 0, and print the ones that do not.
- `events/`: the shared `BattleEvent` union from the main plan (`OpponentTeamSeen`, `OpponentSheetSeen` (new, for open sheets; carries `OpponentSheet[]` with `species`, `ability`, `item`, `moves`, `nature`, and no stat points), `BroughtRevealed`, `SwitchedIn`, `MoveUsed`, `HpChanged`, `StatusChanged`, `StatChanged`, `ItemRevealed`, `AbilityRevealed`, `FieldChanged`, `Fainted`, `TurnEnded`). Every event has `source: 'cli'|'voice'|'vision'|'tap'` and `confidence: number`. Add a runtime validator.
- Done when the types compile and the validator tests pass.

### M2 — PokePaste parser
- `parse/paste.ts`: text → `PokemonSet[]` with `@pkmn/sets` (`Teams.importTeam`). Handle CRLF line endings.
- Validate against format and gen 0: stat points in 0–32 and under the total cap, a legal species, a known item/ability/move, 1–4 moves, and the item clause.
- Return `{sets, errors, warnings}`. Never throw on user input.
- `parse/pokepaste-url.ts`: a pure function that turns a URL or id into `https://pokepast.es/<id>/json`, and a parser for the `{author,title,notes,paste}` JSON. The CLI and the lens do the fetch.
- Fixtures: the Phase 0 paste `6f4bb9e6b5e99528` saved to `fixtures/pastes/`, plus hand-made bad pastes (EVs 252, an unknown move, a duplicate item).

### M3 — Calc adapter
- `calc/`: a thin layer over `@smogon/calc` gen 0. Input is core types (`PokemonSet` + `BattleState` side/field). Output is `{minPct, maxPct, koChance: {n, pct}, desc}`.
- Map all doubles modifiers from state: spread moves, weather, terrain, Reflect/Light Screen/Aurora Veil, Helping Hand, Friend Guard, Intimidate stages, Tailwind and Trick Room (for speed order), and burn.
- `calc/speed.ts`: effective speed and turn order with priority, Tailwind, Trick Room, paralysis, Choice Scarf and stat stages. Speed ties return both orders.
- Memoize by `(attackerKey, moveId, defenderKey, fieldKey)`. M6 depends on this cache.
- Tests: `fixtures/calc-cases/*.json`, with 20 or more cases recorded from the Showdown calc UI in Champions mode. Cover a spread move, weather, screens, Intimidate, crits and Tera (if it applies to Champions). Add a regression test for each open upstream bug (#877 Flash Fire, #861 Disguise, #860 Mimicry, #859 Fire Mane), marked `it.fails` until upstream fixes it.

### M4 — Battle state tracker
- `state/`: a reducer `apply(state, event) → state`, pure and immutable. It tracks:
  - both sides: the 6 in preview, the 4 brought, actives, HP%, status, stat stages, revealed moves/item/ability, fainted;
  - field: weather, terrain, Trick Room, Tailwind per side, screens per side, with turn counters that count down on `TurnEnded`.
- Undo comes from a history stack (`undo(state)`). Phase 2 needs this for voice corrections.
- If an event is not consistent with state (for example, a move from a fainted Pokémon), return the error, not a silent change.

### M5 — Opponent set inference — DONE 2026-12-28 (local commits, not pushed)
- `tools/data-build/usage`: download the Smogon chaos file `gen9championsvgc2026regmc-1500.json`. For each species, keep the top 8 moves, top 4 items, top 3 abilities, top 6 spreads and top 6 teammates. Write `data/usage-regmc.json`. Target size is under 300 KB gzipped. Record the source month in the file.
- `infer/`: for each opponent Pokémon, keep a weighted list of candidate sets.
  - **Closed sheet:** sample candidates (up to about 24) from the usage marginals, with a weak item–move link. Update on `MoveUsed`, `ItemRevealed` and `AbilityRevealed` (rule out what conflicts), on speed order (rule out spreads and Scarf), and on damage taken (likelihood from the calc range against the observed HP%).
  - **Open sheet (`OpponentSheetSeen`):** species, ability, item, moves and nature are fixed. Stat points are never on the sheet, so spreads stay candidates: take them from the usage spread list, keep only those with the sheet's nature, and update on speed and damage in the same way. Test that a sheet with a nature not in the usage spreads falls back to generic spreads for that nature (for example max speed/attack or max HP), with a low-confidence flag.
  - Fallback for a species with no usage data: one default set (best four moves by the calc's highest base power STAB plus coverage, a neutral spread), with a low-confidence flag.
- **Defense assumption (decided 2026-12-28, closed AND open sheets):** opponent stat points are never known, so damage the opponent takes is always calculated against a worst-case bulk spread. `data-build/usage` takes the spreads that cover 85% of a species' usage and picks two real spreads from them: the highest HP×Def (physical) and the highest HP×SpD (special), nature included. It stores them in `bulk.any`, and per nature in `bulk.byNature` for open sheets. Use the matching one by move category. Never take a per-stat maximum, because that gives 32/32/32, which is over the 66 cap. Candidates still drive speed and offense inference. Done in the data build; wiring into M3/M5 is open.
- Tests: rule out conflicting candidates, check that weights sum to 1, and check that a Scarf candidate rises after an unexpected outspeed.

#### M5 result (implemented in `packages/vgc-core/src/{data,infer}`; 249 tests, baseline was 118)
**Public API (exported from `vgc-core`):**
- Data: `usageFor`, `usageSources`, `usageSource`, `usageWarnings`, `bulkFor`, `isLegalSpread`, `spToRecord`.
- Update: `step(state, ev, config?)` and `stepAll` (only `step` writes `BattleState.inference`; `apply` is unchanged), `initInference`, `updateInference`.
- Build: `buildMonInference`, `candidateKey`, `genericSpreads`, `defaultMoves`, `candidateMoveProbs`, `monMoveProbs`.
- Math: `softUpdate`, `softUpdateTempered`, `conflictUpdate`, `invariantProblems`; evidence: `speedEvidence`, `damageEvidence`, `hpInterval`, `silentTriggers`, `typeEffectiveness`; calc views: `oppAttacker`, `oppDefender`.
- Config: `INFER_CONFIG`, `withConfig`.
- Queries (pure, work at preview): `candidatesOf`, `moveProbs`, `itemProbs`, `abilityProbs`, `expectedDamage(state, attacker, move, defender, opts?)` -> `{meanPct,minPct,maxPct,koProb,warnings}`, `outspeedProb(state, oppIdx, versus, opts?)` -> `{oppFirst,tie,oppSecond}`.
- Event change: `HpChanged.hp?` (exact HP points, validated >= 0), stored in `inference.myHp`.

**Changes from the plan:**
- `contradictionLikelihood` (0.05) added to the config: the planned "sum < 1e-6" contradiction test cannot fire because likelihoods are floored.
- `defaultMoves` scores the whole gen-0 attacking-move pool, because the calc has no learnsets.
- Open sheet with a known nature: matched usage spreads carry 1-R of the mass and the 3 generic archetypes carry R (R = max(0.1, 1 - sum of top 6)).
- Guessed moves (no usage data) get probability 0.5.
- `usageSources` finds Mega entries through the stone mapping (`UsageEntry.stone`).
- `hpInterval` = rounding-rule interval widened by `max(0, hpTolerance[source] - 0.5)`; a `ceil` rule exists. Default stays `'unknown'` (+-1).
- Usage data has no Assault Vest holder with real usage, so the opponent-takes-less damage test uses Dragonite Multiscale.
- Speed evidence: if every candidate calls the order impossible, the update is refused and the mon is flagged `EvidenceContradictsAll`.
- Bundle size grew from 559,490 B to 1,033,685 B (+474 KB), mostly the usage JSON.

**Follow-up (2026-12-28): worst-case formes.** Queries (`expectedDamage`, `outspeedProb`; option `forms: 'worst' | 'actual'`, default `'worst'`) try every forme the opponent could be in and keep the one worst for me: a candidate that can still Mega Evolve is calculated as base and as Mega (higher damage when it attacks, more bulk when it defends, whichever forme acts first on speed, so Trick Room favors a slower Mega); Aegislash attacks as Blade. Evidence updates never use this; they use the forme that acted. `data/formes.ts` adds `FORME_FAMILIES` (Aegislash, Palafin), `previewAlias`, `usageForme`, `formeAfterMove`, `formeAfterSwitchOut`. `lookupSpecies('Aegislash')` resolves to Aegislash-Shield; the reducer sets Blade on an attacking move and Shield on King's Shield when the event names only the preview name; leaving the field makes Palafin Hero and resets Aegislash. `oppAttacker`/`oppDefender` take an optional `form`.

**Species audit (2026-12-28, all 391 dex species and 327 usage entries):** forme families in `data/formes.ts` now cover Aegislash, Palafin, Mimikyu (Disguise: the first damaging hit sets `Mimikyu-Busted`, queries return a 1/8 chip plus a `DisguiseIntact` warning, damage evidence skips that hit), Morpeko (Hunger Switch flips each turn end; Aura Wheel is calculated in both formes) and Castform (Forecast follows the weather). `BattleState.lastAction` (last move this turn) links a hit to an HP drop. Cosmetic formes with the base species' stats and types (Vivillon, Squawkabilly, Maushold-Four, Polteageist-Antique, Sinistcha-Masterpiece, Toxtricity-Low-Key) use the base usage entry. Every Mega entry resolves to a preview (including Meowstic-F). Zoroark mons carry the flag `IllusionPossible`.

**Not modeled:** Illusion (evidence about the disguised team member is not corrected); Commander (Dondozo's +2 boosts arrive only as `StatChanged` events; neither Dondozo nor Tatsugiri has usage data); Mimicry (Stunfisk-Galar's type change); a Disguise bust is inferred from a hit followed by an HP drop, so a poison or weather tick right after an opposing damaging move can break it wrongly; Mold Breaker for opposing attackers. 47 species have no usage entry and use default mode (for example Heatran, Latias, Regirock, Tatsugiri, Dondozo).

**Still open:** real HP rounding (friend-battle test) is unconfirmed. The generic archetypes carry about 40% of the prior (kept on purpose). Palafin becomes Hero only on switch-out (a same-turn return needs a pivot and the other slot), which the reducer already follows from the events.

#### M5 planning handoff (written 2026-12-28, after M0–M4 and the roll array shipped; HEAD `6d3d20d`, repo `~/specs/vgc helper/vgc-helper`, public `jackgopack4/vgc-helper`)
Task for the planner: write a detailed, step-ordered M5 implementation plan (Sonnet implements). Save it as `~/.claude/plans/m5-opponent-inference.md` and link it here. Do not write code.

Plan: `~/.claude/plans/m5-opponent-inference.md` (written 2026-12-28).

**Already built, do not re-plan:**
- The `tools/data-build/usage` half of M5 is done. `packages/vgc-core/data/usage-regmc.json` has, per species: `usage`, `moves` (top 8), `items` (4), `abilities` (3), `teammates` (6), `spreads` (top 6, `[nature, [hp,atk,def,spa,spd,spe], share]`), and `bulk: {any: {phys, spec}, byNature}` (picks `{n, sp, hp, d}`, 85% coverage rule). Source month and priors are Reg M-C (stale until M-D stats exist). `infer/` is an empty dir.
- Calc: `calcDamage(attacker, move, defender, field, opts)` returns `{min, max, rolls[16], minPct, maxPct, koChance, defenderMaxHp}`. It is memoized. `effectiveSpeed`, `movePriority`, `compareOrder`, `possibleOrders` are in `calc/speed.ts`. `Stats.calcStat` is available from `@smogon/calc`.
- State: `BattleState`/`MonState` (see `state/types.ts`): `revealed {moves,item,itemConsumed,ability}`, `hpPct`, `boosts`, `status`, `sheet` (open sheet, no stat points), `turnsActive`. Reducer `apply/applyAll/undo`; selectors in `state/select.ts`.
- Events: `BattleEvent` union in `events/index.ts` (MoveUsed, HpChanged, ItemRevealed, AbilityRevealed, SwitchedIn, ...), each with `source` and `confidence`.

**Constraints the plan must respect:**
- Pure, deterministic, no I/O. Inference state must be immutable, keyed per opponent mon, and compatible with `undo` (either live inside `BattleState` or be rebuilt by replaying events; the plan must pick one and justify it).
- Defense is always the worst-case bulk pick (phys or spec by move category). Candidates drive only speed, offense (Atk/SpA, nature) and the item/ability/move sets. The data layer, not the caller, must make the wrong choice hard: add a `bulkFor(species, nature?, category)` helper.
- Opponent skill levels and the level posterior (M7) consume the candidate set. Decide the interface now: M7 needs per-candidate weights, expected-damage over candidates, and "can this mon outspeed X" probability.
- Closed sheet: candidates sampled from marginals (weak item-move link). Open sheet: species, ability, item, moves, nature fixed; only spreads vary. Rules for nature not in usage spreads and species with no usage data are in the bullets above.
- Switch-in abilities, Intimidate and weather setters do not fire automatically; events must report them. Inference must not assume they were applied.
- Budget: advice under 250 ms per turn in the CLI; candidates about 24 per mon; Lens bundle budget 1.5 MB minified (now about 0.55 MB, plus about 0.55 MB when the usage JSON is imported).

**Questions the plan must answer:**
1. Candidate representation and sampling (deterministic, seeded). How the weak item-move link is encoded.
2. Likelihood models: speed-order evidence (including Tailwind, Trick Room, Scarf, boosts, paralysis, priority), damage-taken evidence (use the 16 rolls and observed HP% with rounding tolerance, source `confidence`), conflicting-reveal elimination, and low-confidence events (down-weight, do not hard-eliminate).
3. Where the damage evidence gets the attacker's offense: opponent as attacker uses candidate offense, but my mon's defense is known; for my attacks on them, use worst-case bulk only. State which evidence is allowed to update which candidate fields.
4. The public API (`initInference`, `updateInference(state, event)`, queries M6/M7 use) and the error/warning behavior.
5. Test plan including the Scarf rise, weight-sum invariant, nature fallback, no-usage fallback, undo, and a replay-style fixture. List fixtures to create.
6. Risks: Reg M-C vs M-D prior drift, calc gen 0 move-data gaps (priority and status category), and weight collapse after contradictory evidence (floor and renormalize).

**Read first:** this file (Core rules, M3 to M7), `packages/vgc-core/src/{calc,state,events}`, `tools/data-build/usage.ts`, `packages/vgc-core/data/usage-regmc.json` (one species), main plan Addendum 1 `~/.claude/plans/help-me-think-about-cozy-seahorse.md`. Run `npm test` (118 passing) to confirm the baseline.

### M6 — Team preview selector (DONE 2026-12-29)
Plan: `~/.claude/plans/m6-preview-selector.md` (written 2026-12-29).
- `preview/`: input is my 6 sets and the opponent's 6 species (plus a sheet, if given). Output is the top 3 options, each as `{bring4, lead2, back2, score, reason}`.
- Matchup matrix: for each of my 6 against each of their 6, take the best expected damage % each way (over inferred candidates, from M3 cache) and the speed relation. Score each of the 15 four-of-six options × 6 lead pairs with: coverage of their threats, how exposed each mon is, speed control, and pair synergy (spread moves + Protect, redirection, Fake Out). Keep the weights in one config object so they can be tuned.
- `reason` is one line from the largest score terms, for example "Lead Incineroar + Garchomp: Fake Out + Earthquake KOs their Raging Bolt lead 81%".

#### M6 result (implemented in `packages/vgc-core/src/preview`; 367 tests, baseline was 274; commits `cba3829`..`faf5ce4`, not pushed)
- API (exported from `vgc-core`): `selectPreview(input, opts?)`, `buildPreviewMatrix`, `createPreviewJob` (resumable, one unit per cell), `rankOptions(matrix, config?, topN?)` (pure, no calc), `oppWeights`, `usageAffinity`, `explain`, `termsOf`, `moveRolesOf`, `PREVIEW_CONFIG`, `PREVIEW_PROFILES` (`cli`, `device`), `withPreviewConfig`. Output indices refer to `input.me`; names are in `result.names`.
- Timings (fixture team vs Garchomp/Incineroar/Dragonite/Charizard/Staraptor/Kingambit, K=12, oppMoves 4): cold median 103 ms, max 226 ms over 5 runs, warm 18 ms, `calcs.computed` 2936 (gate 3600), `outspeedProb` x108 = 2 ms. The `device` profile (K=6, oppMoves 3) computes fewer calcs; its numbers are a guess until M9 measures.
- Deviations from the plan: (1) `PreviewMatrix.immuneTo` was added (type chart plus ability immunity per my mon) so the spread-move synergy stays a pure function of the matrix; (2) `usageAffinity` reads a species through its most-used entry (otherwise a rare Mega entry overrode the base entry, and Garchomp-Kingambit would not be 0.0772); (3) `resolvePreviewConfig` handles `profile`; (4) shrink is applied to the cell `pressure` only, per-move entries keep raw values; (5) `reason` caps percentages at 100.
- Not done, by design: Open questions 4 and 6 (opponent Tailwind/Trick Room risk, holes and shared weaknesses), see the M6 plan "Non-goals". Bundle size was not re-measured (`build:bundle` is M9 work).
- Still open: `usageBlend` and all term weights are starting values for M8 to fit; the usage prior is Reg M-C; the `device` profile and the on-device budget need M9 measurement; teammate-share semantics unconfirmed.
- Manual check: the top reasons name real mons and moves (for example "Lead Basculegion + Regidrago: Regidrago's Dragon Energy KOs Garchomp 100%; Tailwind from Whimsicott lets 3 of 3 outspeed their threats").

### M7 — Turn decision engine (depth-1) — DONE
M7, M7b and M7c are all done (2026-12-30, 971 tests). M8 is next; its input list is "Handed to M8" in `m7c-fixes-and-hazards.md`.
Plan: `~/.claude/plans/m7-turn-engine.md` (written 2026-12-29).
Addendum: `~/.claude/plans/m7b-interaction-coverage.md` (written 2026-12-30): coverage registry and the interaction gaps.
Addendum 2: `~/.claude/plans/m7c-fixes-and-hazards.md` (written 2026-12-30): review fixes for M7b, an honest coverage gate, the missing move effects and entry hazards. The M7b claim "no `gap` at or above 0.005" below does not hold after the move-weight correction; see the M7b Corrections section.
- `turn/actions.ts`: list legal actions for each of my actives: move × valid target, Protect (with a lower chance if used last turn), switch to a bench mon, and the format's battle mechanic, if any. Joint actions are the product, minus illegal pairs.
- `turn/opponent.ts`: a heuristic opponent policy. Score each opponent joint action by expected damage and KO threat with the same calc. Keep the top K (start with K=8), with softmax weights. Include Protect and switch actions at a fixed base rate.
- **Opponent skill levels (decided 2026-12-28).** `turn/opponent.ts` is one scoring function. A `LevelConfig` sets which features it uses, its softmax temperature and its Protect/switch rates. Three presets:
  - `beginner`: scores moves by damage and type effectiveness against the current actives only. No voluntary switches. Ignores my bench, Megas, terrain and speed control. High temperature.
  - `intermediate`: adds awareness of my four from preview (for example it avoids Fake Out when I can bring a Psychic Terrain setter). Uses situational Protect and values speed control. Does not predict switch-ins. Medium temperature.
  - `advanced`: depth 2 or more. It predicts my action, switches out of a faster OHKO threat, picks moves that hit the likely switch-in, and models partner Protect on a switch. Needs a forward model `simulateTurn(state, myJoint, oppJoint)` that returns next states (HP, KOs, switches) and beam pruning to about 8 actions per side per ply. **Not in Phase 1.** Keep the `LevelConfig` fields for it, but do not implement it yet.
- **Level posterior.** Keep `P(level)` over the presets, starting from a configurable prior (default 0.4 / 0.4 / 0.2; M8 changed it to 0.16 / 0.64 / 0.2). After each observed opponent action, multiply each level's weight by the probability its policy gave that action, then renormalize. Advice is computed against the mixture of the level policies, weighted by the posterior. Allow overrides: a fixed level, and a `worstCase` mode that takes the minimum over levels. The CLI prints the posterior after each turn. If `advanced` is not implemented, its weight is zero and the other two are renormalized.
- `turn/search.ts`: depth-1 expectimax. For each of my joint actions, compute the expected value against the opponent distribution. Resolve speed order with M3. Use the calc cache, so damage is looked up, not recomputed. The value function is HP% difference + KO terms + field terms (Tailwind/TR turns), with weights in config.
- Output: the top 3 joint actions, each with per-active `{action, target, koPct range}`, an expected value, and one risk note (for example "Loses to Wide Guard", "Outsped if Scarf").
- Performance budget: under 250 ms per turn in Node on the laptop. Record the time in the Lens preview in M9. Log the number of calcs per turn.

#### M7 result (implemented in `packages/vgc-core/src/turn`; 566 tests, baseline was 367; commits `ecdaaab`..`80a9667`, not pushed)

> Update (2026-12-30): the M7b audit fixes, hazards and the remaining interaction work are in `~/.claude/plans/m7c-fixes-and-hazards.md` (see its Status section).
- Public API (from `vgc-core`): `advise(state, opts?)`, `observe(state, ev, opts?)`, `observeAll`, `legalActions`, `legalJoints`, `jointKey`, `actionLabel`, `matchJoint`, `oppPolicy`, `levelLikelihood`, `updatePosterior`, `effectiveLevels`, `describeLevels`, `TURN_CONFIG`, `TURN_PROFILES`, `withTurnConfig`. `DamageTable`, `resolvePair` and `valueOf` stay internal. `BattleState.levels?` holds the posterior; `undo` restores it.
- Timing (logged in `test/turn/timing.test.ts`, 4v4 fixture, cold / warm): cli 77 / 25 ms (639 calcs, 1014 pairs); cli with a Mega available 78 / 33 ms (1145 calcs, 1430 pairs); device 24 / 14 ms (255 calcs). `observe` of one turn: 16 ms. No scenario truncated. All are inside the 250 ms budget; the device number needs M9.
- Deviations from the plan: (1) Steps 1b and 1c were added (Mega forme state, Protect streak rules, Mega-holder preview rows). (2) `ObservedOpp` gained `target` and `unseen`, so observations match targets and unseen switch-ins. (3) The Step 6 opponent test compares beginner with `typeEff` 10 against `typeEff` 0 (a beginner versus intermediate comparison went the wrong way on that fixture). (4) The Protect-streak resolver tests moved from Step 1b to Steps 5 and 7. (5) S3 uses a lead pair where both foes are faster than my attacker; with a slower foe, Trick Room correctly lowers the EV. (6) The level floor is exact (floored levels set to the floor, others rescaled).
- Ability work after step 10 (steps 10b-10j; sources: Showdown `data/abilities.ts` and `data/mods/champions/abilities.ts` at the `legal-mD.json` ref; `data/legal-abilities.json` holds all slots for the 380 legal species; `test/turn/abilities.test.ts` marks each ability handled, partial or gap and fails if a table entry has no legal holder):
  - 10b/10c, `d0fbcfc`: Unseen Fist and Piercing Drill (Golurk-Mega, Excadrill-Mega) pass Protect, Wide Guard and Quick Guard at 1/4 damage. A Mega twin used the base forme's ability; fixed.
  - 10d, `6d518e5`: opponent Prankster and Gale Wings priority (`oppPositivePriorityProb`).
  - 10e, `21bdf4d`: Lightning Rod and Storm Drain redirection (either side, Stalwart and Snipe Shot ignore it), Good as Gold, No Guard, Prankster failing against Dark targets.
  - 10f, `1dd7709`: weather and terrain from switch-ins and Mega Evolution (both sides), Mega Sol.
  - 10g, `853239f`: Intimidate on switch-in and Mega. Mixed over the victim's ability (blockers, Mirror Armor, Guard Dog, Contrary, Defiant, Competitive). Needed an attacker stage-boost option in the damage query and table.
  - 10h, `10cca4b`: Shadow Tag removes switches (my legal actions and the opponent policy). Ghost types, Shed Shell and other Shadow Tag holders are exempt. Only a holder already in Mega forme traps.
  - 10i, `6214e2a`: Commander. A Tatsugiri beside Dondozo cannot act or switch and cannot be hit. Dondozo's +2 is not projected; real logs carry it as `StatChanged`.
  - 10j, `80a9667`: Hospitality heals the staying ally by up to 25% on switch-in (counted in `statusValue`).
  - Rule kept: never scan the gen 0 dex for ability coverage; its `abilities` field lists only some slots.
- Interactions: the M7 "not modelled" list is closed by M7b (`m7b-interaction-coverage.md`, commits A1-A13 on top of `80a9667`). The test-enforced registry and its weights are in `vgc-helper/COVERAGE.md`; no `gap` remains at or above weight 0.005. Entries above weight 0.01 that are still only `partial`: Sitrus Berry (heal between two hits), the Moonblast, Shadow Ball, Psychic and Earth Power stat drops (later-hit damage uses Attack and Special Attack drops only), Parting Shot and U-turn (order of two mons of one side is a 50/50 split). Last Respects power is fed to the calc (`calc/build.ts`, 50 + 50 per fainted ally); the earlier "not checked" note was wrong.
  - Deferred with a stated reason (below the gate): Toxic Debris (needs hazards in the state), Perish Song, Thermal Exchange, Trace, Mummy, Imposter, Final Gambit, Superfang, Fissure, Ally Switch and other entries marked `deferred` or `gap (auto)` in `COVERAGE.md`.
- Open gaps in the ability table: Magic Bounce, Friend Guard, Sturdy (partial), Commander (partial).
- Known weaknesses: depth 1 has no future value, so double Protect scores 0 and wins in positions where every attack trades badly (seen on the 4v4 fixture). The two-holder bring-4 ranks third with base rows (0.3145 against 0.3159 for the best); weights are not tuned.
- SPECS runtime check (ls-clad lens-api, 2026-12-29): target es2021 and the syntax in `src` are fine; no eval, Proxy or structuredClone. For M9: (1) calc cache keys use `JSON.stringify` on the hot path (rule JS/PF) and should become string concat; (2) `advise` is one blocking call (77 ms cold on laptop, device unmeasured), so run it from a deferred or chunked callback, not `onAwake`/`OnStartEvent` (`CC8`, `LC7`); (3) hot loops use `.map/.reduce/.flatMap` (rule `JS1`, MED).
- Settled by M8 (see `m8-results.md`). Was: still open for M8: fit KO weight 40 and the level temperatures from replays; compare `view: 'actual'` with `'worst'`; measure the independence approximation; `advanced` level is not implemented (prior 0.5/0.5/0).

### M8 — CLI harness and replay evaluation (DONE 2026-12-31)
Plans and results: `m8-cli-replay-eval.md`, `m8-batch3.md`, `m8-results.md` and `PHASE1-RESULTS.md`. Result: on 50 replays the engine's top 3 holds the winner's action on 37.4% of fully observed turns, and the data calls for an `advanced` level (switches under threat).
- Default changed: `beginner` temperature 25 to 50.
- Default changed: `intermediate` temperature 12 to 40.
- Default changed: level prior 0.4 / 0.4 / 0.2 to 0.16 / 0.64 / 0.2.

- `tools/cli`: a Node REPL. Commands use the grammar Phase 2 voice will reuse:
  - `team <pokepaste-url|file>`, `opp Regidrago, Primarina, ...`, `oppsheet <file>` (open sheets only; a partial sheet with species, ability, item, moves and nature; stat point lines are ignored with a warning). Without `oppsheet`, the session runs in closed-sheet mode.
  - `preview` → bring-4 advice; `brought <a>, <b>, ...`; `lead <a> <b>`
  - `advise` → turn advice; `<mon> used <move> on <target>`; `<mon> hp <n>%`; `<mon> fainted`; `switch <mon> in for <mon>`; `weather rain` / `trickroom on`; `end turn`; `undo`; `state`
  - Command text is parsed to `BattleEvent`s in `packages/vgc-core/src/commands/`. The parser is in the core so that the voice layer in Phase 2 can reuse it. Species and move names use fuzzy matching against gen 0 (edit distance), and the CLI echoes the parsed event.
- `fixtures/replays/`: 10 or more Showdown replay logs from Reg M-C/M-D (`.log` from `replay.pokemonshowdown.com/<id>.log`). Write a log parser to `BattleEvent`s (in `tools/`, not in the core).
- `npm run eval:replays`: at each turn, ask the engine for the winner's side. Report how often the winner's action is in the top 1 and the top 3, and the team-preview agreement. This is a baseline number, not a pass/fail gate. Also report the agreement for each level preset and the final level posterior per replay. Use them to set each preset's temperature and the default prior.

### M9 — Bundle and Lens smoke test (CLAD)
- Read "Handed to M9" in `m8-results.md` first.
- `tools/build-bundle`: esbuild `packages/vgc-core/src/index.ts` + data JSON → `Default/Assets/Scripts/Core/vgc-core.bundle.js` (ES2021, minified, CommonJS `module.exports`). Write a matching `vgc-core.d.ts` beside it. Record the bundle size and the calc SHA in a header comment.
- Load skills first, together in one message: `ls-clad:lens-studio-router`, `ls-clad:lens-api` (TS component patterns, `references/component-access-patterns.md`, and perf rule `LC4` on lazy `require()` for heavy modules) and `ls-clad:editor-api`.
- Confirm with `QueryLensStudioKnowledgeBase` that a TS component can `require('./Core/vgc-core.bundle')` for a CommonJS JS file in `Assets/`. If not, use the Phase 0 IIFE + `globalThis.vgcCore` pattern.
- Write `Assets/Scripts/Core/VgcCoreSmoke.ts` (a `BaseScriptComponent`). It lazily requires the bundle on `OnStartEvent`, parses the fixture paste text (in a string constant), runs `preview` against a fixed opponent six, applies two turns of events, runs `advise`, and `print`s `[VGC-CORE]` lines with timing.
- Attach it to a new scene object `VgcCoreSmoke` with `scene-graphql` or `ExecuteEditorCode`. Compile with `RecompileTypeScriptTool`. Run with `RunAndCollectLogsTool` and read the `[VGC-CORE]` lines.
- Done when the Lens output matches the CLI output for the same script, and the bundle is under 1.5 MB minified. Leave the smoke object in the scene but disabled. Phase 2 replaces it.

## Existing code to reuse
- `vgc-helper/tools/update-calc.sh`: calc rebuild and SHA record.
- `vgc-helper/spike/calc-spike.ts`: working gen 0 call pattern (`Generations.get(0 as any)`, `new Field({gameType: 'Doubles'})`). Copy before deleting the spike.
- `vgc-helper/spike/paste-check.cjs`: pokepast.es JSON fetch, `Teams.importTeam`, and the gen 0 lookup with id normalization (`toLowerCase().replace(/[^a-z0-9]/g,'')`).
- Phase 0 esbuild settings (ES2021, minified) for M9.

## Verification
- `npm test`: all vitest suites pass (parser, calc cases, state reducer, inference, preview, turn engine). Upstream-bug tests are expected to fail and are marked so.
- CLI walkthrough: `npm run cli`, load fixture paste, enter an opponent six, get bring-4, then play 5 or more turns from one replay by hand with `undo` used at least once. Advice prints in under 250 ms per turn.
- `npm run eval:replays` prints top-1/top-3 agreement for 10 or more replays. Record the baseline in `vgc-helper/PHASE1-RESULTS.md`.
- Lens: `RunAndCollectLogsTool` shows `[VGC-CORE]` output that matches the CLI for the smoke script, with no errors in the log. Record the preview timing in `PHASE1-RESULTS.md`.
- At the end, add Addendum 2 to the main plan with results and any changes for Phase 2.

## Risks
- **Search cost on device.** Memoized calcs keep depth-1 small, but SPECS CPU is unmeasured. Keep K and the candidate count as config, so Phase 2 can lower them after the on-device test.
- **Replay logs vs Champions.** Showdown M-C/M-D replays use the Champions mod, but log names can differ from calc ids. Unknown names must show up as parser warnings.
- **Usage priors are M-C, not M-D.** New M-D species fall back to the default set. Re-run `data:build` when `stats/2026-12` is published.
