# M5 — Opponent set inference: implementation plan

Parent plan: `~/.claude/plans/please-help-me-write-graceful-wave.md` (M5 section and "M5 planning handoff").
Repo: `~/specs/vgc helper/vgc-helper`, baseline HEAD `6d3d20d`, 118 tests passing. Opus wrote this plan. Sonnet implements it.

**Step 0 (on approval, before code):** copy this file to `~/.claude/plans/m5-opponent-inference.md`. In the parent plan, under "M5 planning handoff", add the line `Plan: ~/.claude/plans/m5-opponent-inference.md`.

## Context
M6 (team preview) and M7 (turn engine) need a probability distribution over each opponent Pokémon's set. The opponent's stat points are never known. In closed-sheet play, the item, ability and moves are also unknown. The usage data build is done (`packages/vgc-core/data/usage-regmc.json`), and `src/infer/` is empty. This milestone adds:
- a typed usage-data layer with a `bulkFor` helper;
- a per-mon candidate set, built from usage or from the open sheet;
- Bayesian updates from reveals, turn order and damage;
- query functions for M6 and M7.

## Facts found while planning (they shape the design)
- Usage names are ids, not display names (`sitrusberry`, `closecombat`). Resolve them with `canonicalName()` when you load the data. If a name does not resolve, emit an `UnknownEntity` warning and drop that entry.
- The top 6 spreads cover only a median of 59% of a species' spread usage (Incineroar's top spread is 4.8%). So the candidate set needs generic "residual" spreads, or speed inference will be overconfident.
- Mega formes are separate usage entries (82 of them, for example `Charizard`, `Charizard-Mega-Y`, `Charizard-Mega-X`). Preview shows the base species. Candidates must mix the base entry and its forme entries.
- In the calc's gen 0 data, some status moves have no `category` (Trick Room and Tailwind are `undefined`), and some moves are missing (`spore`). `movePriority` already handles missing priority values.
- Scarf share varies a lot by species (Staraptor 95%, most species 0%). 99 of 327 species list Scarf in their top 4 items. These item shares are conditional on the usage entry. Staraptor's 95% Scarf is the share among non-Mega Staraptor. Staraptor-Mega is a separate entry that holds the stone. In closed sheets the prior must mix both entries by their usage. It must never apply the base entry's item shares to the whole species.

## Game rules for items (user clarification, 2026-12-28)
- **Some items are never shown on screen.** Choice Scarf, Choice Band, Choice Specs, Assault Vest, Iron Ball and the type boosters give no message. Inference sees them only through evidence:
  - the mon is faster than expected, after field and stat effects are applied (Tailwind, Trick Room, stat stages, paralysis);
  - the mon hits harder than expected, or takes less damage than expected;
  - the mon's move pattern (a status move, or two different moves in one stint).
- **Some items show a message when they trigger:**
  - Life Orb (recoil);
  - Weakness Policy, Focus Sash, White Herb;
  - terrain seeds, Sitrus Berry and the resist berries.

  Leftovers and Rocky Helmet also show a message. These items arrive as `ItemRevealed` events. If the trigger condition happened and no reveal was reported, that is evidence against the item. Do not hard-eliminate on this evidence, because a voice or tap report can be missed.
- **Mega Evolution.** Only one Mega Evolution is allowed per battle, but more than one mon can hold a Mega Stone. Before the opponent Mega Evolves, any mon with a Mega entry can be a stone holder. After the opponent Mega Evolves one mon, the other stone holders keep the stone, but they stay in base forme for the rest of the battle.
- **Item clause.** Each opponent item is unique across their team. An item revealed on one mon removes that item from the other five.

## Design decisions (answers to the handoff questions)

### Where inference state lives (undo)
**Decision: inside `BattleState`, as an optional field `inference?: InferenceState`.** Only the new `infer/step.ts` writes it.
- `step(state, ev)` calls the existing `apply`, then `updateInference(before, after, ev)`, and returns `{...after, inference}`. `after.prev` is still `before`, and `before` carries the old inference. So `undo` restores inference for free and in O(1), with no replay.
- The reducer does not change. Its `{...next, prev}` spread carries `inference` through unchanged. If someone calls bare `apply`, the inference becomes stale. The doc comment on `apply` must say: "Battles with inference use `step`." M8 and M9 use `step`.
- Why not replay: replay recomputes every damage calc after each undo, and the calc cache (20 000 entries) can be cleared in between. That is slow, and the cost grows with match length.
- Put the type in `infer/types.ts`. `state/types.ts` imports it with `import type` only, so there is no runtime cycle.

### Q1. Candidate representation and selection
```ts
interface Candidate {
  key: string;            // stable id: forme|nature|sp|item|ability
  forme: string;          // usage entry forme (base or a Mega forme)
  baseForme: string;      // forme the calc uses until this mon Mega Evolves
  nature: string;
  sp: SpreadArr;          // hp atk def spa spd spe
  item?: string;          // canonical name
  ability?: string;
  w: number;              // normalized weight; weights of one mon sum to 1
  generic?: true;         // from a residual or fallback archetype
}
interface MonInference {
  species: string;        // team identity (preview name)
  mode: 'closed' | 'open' | 'default';
  candidates: Candidate[];
  revealedMoves: string[];
  stint: {movesSinceSwitch: string[]};   // for choice-lock evidence
  lowConfidence: boolean;
  flags: string[];        // 'NatureNotInUsage', 'NoUsageData', 'EvidenceContradictsAll', ...
}
interface InferenceState {
  opp: MonInference[];    // index-aligned with state.sides.opp.team
  turn: {n: number; moves: TurnMove[]};   // MoveUsed log of the current turn, for speed evidence
  megaUsed?: number;      // opp team index that Mega Evolved; undefined until it happens
  pending?: PendingHit;   // last damaging opponent move, waiting for HpChanged on my side
}
```
- **Moves are not part of a candidate.** A candidate is (forme, nature, spread, item, ability). Moves are a per-candidate probability vector computed from usage, conditioned on the candidate's item. This keeps K small (each candidate would otherwise need its own copy for each move combination).
- **Selection is deterministic enumeration, not random sampling.** No RNG and no seed are needed. That is simpler, and with K≈24 it covers the space better than sampling does.
  1. Sources: the preview species' usage entry, plus every usage entry whose `baseSpecies` is that species (Mega formes). Source weight ∝ the entry's `usage`. Each source keeps its own item, ability and spread shares. For example, the Staraptor prior is P(base) × 95% Scarf plus P(Mega) × stone. A Mega-source candidate always has `item` set to its stone. Its `forme` is the Mega forme, and it also has `baseForme`. The calc uses `baseForme` until the Mega Evolution is seen (see "Mega state" below).
  2. For each source, the spreads are: the top 6 with their shares, plus 3 generic archetypes (`genericSpreads`, below) that split the residual share (1 − Σ top 6) equally. Items are the top 4, renormalized. Abilities are the top 3, renormalized.
  3. Prior of a candidate = sourceW × spreadShare × itemShare × abilityShare (independent marginals). There is one soft sanity rule: Choice Scarf with a −Spe nature, or with Spe 0, gets ×0.1.
  4. Guarantee pass: every item and every ability with share ≥ 0.03, and every top 6 spread, appears at least once. Each one is paired with the best-prior values of the other fields. Then fill up to `maxCandidates` (24) in order of prior, breaking ties by `key`. Renormalize.
- **Generic archetypes** (`infer/generic.ts`): the attacking stat is Atk if base Atk ≥ base SpA, else SpA. Each archetype uses all 66 points:
  - fast: `[2, A32, 0, 0, 0, 32]`, Jolly or Timid;
  - bulky attacker: `[32, A32, 0, 0, 2, 0]`, Adamant or Modest;
  - Trick Room: `[32, A32, 2, 0, 0, 0]`, Brave or Quiet.

  With a fixed nature (open sheet), keep the nature and use the same three stat patterns.
- **The weak item–move link** is a rule table in `infer/rules.ts`. It is applied when per-candidate move probabilities are computed, and as evidence when moves are revealed:
  - Choice Band, Specs or Scarf: no Status-category moves (this includes Protect).
  - Assault Vest: no Status-category moves.
  - Use `moveCategory(name)`: the calc `category`, or `'Status'` when the category is missing and basePower is 0. If the move is missing from gen 0, warn and skip it.
- **Move probabilities per candidate:**
  - prior P(has m) = min(1, 4 × usage share);
  - moves the item forbids → 0;
  - revealed moves → 1;
  - rescale the unrevealed moves so the expected count is 4 (cap each at 1 and iterate twice).

  This depends only on the item, so cache it per (mon, item, revealed set). The mon-level value is the weighted sum over candidates.
- **Open sheet (`mode: 'open'`):** forme, item, ability and moves come from the sheet. Natures are the sheet nature. The spreads are the usage spreads with that nature, renormalized, plus the 3 generic archetypes for that nature, which take the residual. If no usage spread has that nature, use only the generic archetypes, set `lowConfidence`, and add the flag `NatureNotInUsage`. If the sheet has no nature, enumerate natures as in closed mode, with the item, ability and moves still fixed.
- **No usage data (`mode: 'default'`):**
  - moves: the 4 best by calc base power × STAB, with a coverage tie-break;
  - ability: the species' first ability; no item;
  - spreads: the 3 generic archetypes with a neutral nature (Hardy).
  - Set `lowConfidence` and add the flag `NoUsageData`. One deviation from the parent plan: use 3 spreads, not one neutral spread. A single spread would make "can it outspeed X" answers fully certain.

### Defense: `bulkFor` (data layer)
`src/data/usage.ts` is the only module that imports `usage-regmc.json`. It exports:
- `usageFor(species)`: canonicalized entries or `undefined`.
- `usageSources(previewSpecies)`: the base entry plus its forme entries, each with a weight.
- `bulkFor(species, nature: string | undefined, category: 'Physical' | 'Special'): {nature, statPoints, lowConfidence}`. Use `byNature[nature]` when the nature is given and present, else `any`. For a species with no usage data, use a synthetic worst case: `[32, 0, 32, 0, 2, 0]` Bold for physical or `[32, 0, 2, 0, 32, 0]` Calm for special, with `lowConfidence: true`. Never build a per-stat maximum. Assert that the total is ≤ 66 and each stat is ≤ 32.
- `infer/calcmon.ts`: `oppAttacker(state, idx, cand)` and `oppDefender(state, idx, category, cand?)` build `CalcMon`s.
  - Both add live HP%, status, boosts and `itemConsumed`.
  - **Mega state (calc species).** Use `state.form` when it is set. Otherwise use `cand.baseForme`. A stone holder is never calculated as its Mega forme before the Mega Evolution is reported. After another mon has Mega Evolved, a stone holder is always calculated in base forme.
  - The defender always uses `bulkFor` for nature and stat points. It takes item and ability from the reveal or sheet, else from the candidate.
  - Callers never pass raw candidate stat points to a defender. This is how the data layer makes the wrong choice hard.

### Q2 and Q3. Evidence and likelihoods
Every update multiplies weights by L^c, where c is the event's `confidence` (tempering). Then it applies the floor and renormalizes (see the next section). **Hard elimination** (remove the candidate) happens only when c ≥ `hardConfidence` (0.9) and the evidence is a direct conflict. Below 0.9, the conflicting candidates get ×(1 − c).

| Evidence (event pattern) | Updates | Likelihood |
|---|---|---|
| `ItemRevealed` (opp) | item | Conflicting item: eliminate. This also eliminates the stone holders when the revealed item is not their stone. Silent items (Choice, Assault Vest) can still arrive here from Frisk, Knock Off or Trick. Handle them the same way, but never wait for them. |
| `AbilityRevealed` (opp) | ability | Conflicting ability: eliminate. |
| `MoveUsed` reveal (opp) | item (through the rules) | A Status move eliminates Choice and Assault Vest candidates. Add the move to `revealedMoves`. |
| Two different moves in one stint (opp) | item | Eliminate Choice candidates. Reset on `SwitchedIn`. |
| Mega Evolution seen on opp mon A (`state.form` becomes a Mega forme) | forme, item (A and the rest of the team) | On A: eliminate the candidates whose forme differs. Set `megaUsed = A`. On the other opp mons: keep the stone-holder candidates, but set their calc forme to `baseForme` for good (they can no longer Mega Evolve). |
| An opp mon with stone-holder candidates acts for a full turn in base forme while `megaUsed` is unset | forme | Soft evidence, because players can delay Mega Evolution: stone-holder candidates ×`megaDelayLikelihood` (0.5) per turn. Apply this at `TurnEnded` only if the mon used a move that turn. |
| `ItemRevealed` on opp mon A (item clause) | item (the other five) | Eliminate that item from every other opp mon. Apply this after the reveal update on A. |
| Trigger without a reveal (table `SILENT_TRIGGERS` in `rules.ts`) | item | Use this only for items that show a message. A candidate whose item should have triggered, with no `ItemRevealed` before the next `MoveUsed` or `TurnEnded`, gets ×`missedRevealLikelihood` (0.15). Triggers:<br>• Life Orb: the mon dealt damage with a damaging move;<br>• Sitrus Berry: HP went from > 50% to ≤ 50% and the mon is still alive;<br>• resist berry: hit by a super-effective move of the berry's type;<br>• Weakness Policy: hit by a super-effective damaging move and survived;<br>• Focus Sash: KO'd from 100% by one hit;<br>• White Herb: a stat drop was reported;<br>• terrain seed: switched in, or terrain was set, while the matching terrain is active. |
| Turn order: opp mon X and my mon Y both use a move in the same turn, with equal priority | spread (Spe and nature), item (Scarf, Iron Ball), ability (speed abilities) | For each candidate, compute X's `effectiveSpeed` against Y's known speed. Use the field, Trick Room, Tailwind, boosts, paralysis and `itemConsumed` from the state before the later move. Consistent: 1. Exact tie: 0.5. Inconsistent: `orderEpsilon` (0.02). |
| Damage the opp deals to me: a damaging `MoveUsed` by X, then `HpChanged` on my target Y with a lower HP% | nature, Atk or SpA points, item (Band, Specs, Life Orb, type boosters), ability | For each candidate, `calcDamage(oppAttacker(cand), move, toMyCalcMon(Y @ hpBefore), field, {attackerSide: 'opp', targets})`. Convert the 16 rolls to HP%. L = (1 − 1/24) × (share of rolls within tolerance) + (1/24) × (share of crit rolls within tolerance), floored at 0.01. If Y ends at 0 HP, a roll matches when it is ≥ the HP Y had before. Tolerance = `hpTolerance[source]` + 4 × (1 − c) percentage points (see HP precision below). |
| Damage the opp takes: my damaging `MoveUsed` on X, then `HpChanged` on X | item and ability only (defensive: Assault Vest, Multiscale, Fur Coat, Fluffy, Filter, Thick Fat and similar) | One-sided, because the worst-case bulk is an upper bound on their bulk. For each distinct (item, ability), compute against `oppDefender`. If the observed drop is below the min roll − tolerance, L = 0.05; else L = 1. Never update the spread. |

Rules that apply to all evidence:
- **Pairing damage.** On an opponent's damaging `MoveUsed`, store `pending = {attackerIdx, move, targets, hpBefore, snapshot of attacker boosts/status/HP and field}`. A spread move (calc `target` is `allAdjacentFoes` or `allAdjacent`) has as targets all of my live actives, with `targets: 2` when both are alive. Each matching `HpChanged` on a pending target uses the evidence once. Clear `pending` on the next `MoveUsed` or on `TurnEnded`. My own attacks use the same pairing, mirrored.
- **Skip the evidence (no update, no warning)** when:
  - the target used Protect this turn;
  - HP went up, or did not change;
  - the move is multi-hit with a variable hit count;
  - the move was copied or called (the `MoveNotInSet` warning was raised);
  - or a calc input is unknown. A `CalcInputError` is caught and reported as the warning `EvidenceSkipped`.
- **HP precision by source.** `INFER_CONFIG.hpTolerance` is keyed by event `source`. Defaults: `cli` 1, `voice` 2, `tap` 2, `vision` 0.5. Phase 2+ computer vision will read the opponent's HP % from the screen. Research (2026-12-28, not yet confirmed in game): Pokémon Champions shows the opponent's HP as a whole percent, computed as `floor(100 × hp / maxHp)`, and shows at least 1% while the Pokémon is alive. This is different from Showdown's Gen 7–9 rule, which uses ceiling and caps at 99%. Sources: the unmerged Showdown PR #12048 and third-party docs. My own Pokémon's HP is shown as an exact number, not a percent.
  - User-confirmed endpoints: 1 HP shows 1%, and full HP shows 100%. Floor with a 1% minimum, ceiling capped at 99%, and round with a 1% minimum all fit these endpoints, so the rule between them is still unknown.
  - Default `hpRounding: 'unknown'`. `hpInterval(p, 'vision')` for the opponent is then (p − 1, p + 1), clipped to (0, 100), with 100 meaning exactly full. This interval contains every candidate rule. When the rule is confirmed, set `hpRounding` to `'floor'` ([p, p + 1)), `'ceil'` ((p − 1, p]) or `'round'` ([p − 0.5, p + 0.5)). The damage likelihood treats an observed value as this interval, not as a point.
  - How to confirm the rule: in a friend battle between two accounts, one side sees exact HP and the other sees the percent. Log two states, using the fraction part of 100 × hp / maxHp:
    - fraction .1–.4, for example 29/202 HP = 14.36%: floor and round show 14, and ceiling shows 15;
    - fraction .6–.9, for example 34/202 HP = 16.83%: round and ceiling show 17, and floor shows 16.

    One state of each kind identifies the rule.
  - Vision events for my own Pokémon carry exact HP. Add an optional `hp?: number` (HP points) to `HpChanged`, and use it when present.
  - The color changes in the HP bar at 20% and 50% can pin those exact thresholds. This is not used in M5. Keep the rule in one function, `hpInterval(pct, source)`. Exact opponent HP does not change the worst-case bulk decision: damage the opp takes still updates only defensive item and ability.
- **Turn order.** Compare only pairs where one mover is mine and one is the opponent's, with equal effective priority (use `movePriority`). Skip opponent-vs-opponent pairs; both speeds are unknown, so this is out of scope for M5. Use every earlier move from the other side this turn, not only the move just before.
- **Abilities and field effects are never assumed.** Inference reads boosts, weather, terrain and screens only from state. That state changes only on reported events. If no Intimidate `StatChanged` was reported, that is not evidence against an Intimidate candidate.
- Speed and damage evidence apply to `open` and `default` candidates too. In open mode only the spread varies, so those are the only fields that move.

### Collapse protection
- Floor: after a soft update, set wᵢ = max(wᵢ, `weightFloor` / n), with `weightFloor` = 0.01. Then renormalize. Hard eliminations remove the candidate and skip the floor.
- Contradiction:
  - Soft update: if the sum of unfloored products is < `collapseThreshold` (1e-6), do not apply the update. Add the flag `EvidenceContradictsAll` and return the warning `InferenceContradiction`.
  - Hard eliminations: if they would remove every candidate, rebuild the candidate set constrained by all reveals (in closed mode, drop the usage filters for the revealed field). Set `lowConfidence` and warn `InferenceReset`.
- Invariant, checked in tests after every update: each mon has ≥ 1 candidate, all weights are finite, and Σw = 1 ± 1e-9.

### Q4. Public API (`src/infer/index.ts`, re-exported from `src/index.ts`)
```ts
initInference(state: BattleState): {inference: InferenceState; warnings: Warning[]}
updateInference(before: BattleState, after: BattleState, ev: BattleEvent): {inference: InferenceState; warnings: Warning[]}
step(state: BattleState, ev: BattleEvent): ApplyResult            // apply + updateInference; lazy-inits when state.inference is missing
stepAll(state, events): same shape as applyAll

// Queries (pure, read state.inference; lazy-init when it is missing)
candidatesOf(state, oppIdx): readonly Candidate[]
moveProbs(state, oppIdx): Record<string, number>                 // P(has move), revealed moves = 1
itemProbs(state, oppIdx) / abilityProbs(state, oppIdx): Record<string, number>
expectedDamage(state, attacker: MonRef, move: string, defender: MonRef, opts?: {targets?: 1 | 2; hpPct?: number}):
  {meanPct: number; minPct: number; maxPct: number; koProb: number}   // mixture over candidates; dedupe calcs by CalcMon key
outspeedProb(state, oppIdx, versus: MonRef | {speed: number}, opts?: {oppMove?: string; myMove?: string}):
  {oppFirst: number; tie: number; oppSecond: number}              // includes priority and Trick Room
type MonRef = {side: SideId; idx: number}
```
- `expectedDamage` works in both directions. When the opponent attacks, the attacker is the mixture over candidates. When I attack, the defender uses `oppDefender` (worst-case bulk), and only the candidates' defensive item and ability vary. M6 calls it at preview, with everyone at 100% HP and not active. The function must not require the mon to be active.
- M7's level posterior uses `moveProbs` for move choice, `expectedDamage` and `outspeedProb`. It never reads stat points.
- Errors: inference functions never throw on game input. Unknown names, calc errors and contradictions become `Warning`s (same shape as `src/types.ts`). `step` returns the reducer's error unchanged when `apply` fails, and in that case it does not touch inference.
- Config: `INFER_CONFIG` in `infer/config.ts` holds `maxCandidates` 24, `hardConfidence` 0.9, `orderEpsilon` 0.02, `damageFloor` 0.01, `critRate` 1/24, `weightFloor` 0.01, `collapseThreshold` 1e-6, `guaranteeShare` 0.03, `scarfSlowPenalty` 0.1, `megaDelayLikelihood` 0.5, `missedRevealLikelihood` 0.15 and `hpTolerance` (per source). Functions take an optional `config` override, so Phase 2 can lower K.

## Files
New:
- `packages/vgc-core/src/data/usage.ts`: typed loader, id → canonical name, `usageFor`, `usageSources`, `bulkFor`. Move the `SpeciesUsage` and `BulkPick` types here from `tools/data-build/usage.ts`, and have the tool import them from core.
- `packages/vgc-core/src/infer/`:
  - `types.ts`, `config.ts`;
  - `generic.ts` (archetypes, default moves);
  - `rules.ts` (item–move rules, `moveCategory`);
  - `candidates.ts` (closed, open and default builders);
  - `calcmon.ts` (`oppAttacker` / `oppDefender`);
  - `evidence/{reveal,speed,damage}.ts`;
  - `normalize.ts` (temper, floor, renormalize, collapse);
  - `update.ts` (event dispatch, `pending` and turn log);
  - `step.ts`, `query.ts`, `index.ts`.
- `packages/vgc-core/test/infer/*.test.ts` and `packages/vgc-core/test/data-usage.test.ts`.
- `fixtures/inference/*.json` (see Tests).

Changed:
- `state/types.ts`: add `inference?: InferenceState` (`import type`).
- `state/reducer.ts`: add the doc comment only.
- `src/index.ts`: export `infer` and `data`.
- `tools/data-build/usage.ts`: import the types from core.

Reuse: `calcDamage`, `effectiveSpeed`, `movePriority`, `compareOrder` (`calc/`); `toMyCalcMon`, `toFieldState`, `activeMons` (`state/select.ts`); `findMon` (reducer); `canonicalName`, `lookupMove`, `lookupSpecies`, `gen` (`dex.ts`); `Stats.calcStat` (`@smogon/calc`).

## Implementation steps (commit after each; `npm test`, `npm run typecheck` and `npm run lint` must pass)
1. **Data layer.** Write `data/usage.ts` with canonicalization, `usageSources` with Mega formes, and `bulkFor`, plus its tests. Measure the bundle growth from importing the JSON with a one-off esbuild run, and record it in the commit message.
2. **Types, config, rules, generic archetypes.** Write `moveCategory` and its tests (Trick Room → Status, Close Combat → Physical, `spore` → `undefined` plus a warning).
3. **Candidate builders.** Build closed, open and default candidates, with the enumeration and the guarantee pass, then move probabilities. Write the tests for determinism, the weight sum, the K cap, and the Scarf guarantee.
4. **`normalize.ts`.** Write tempering, the floor, renormalization and collapse handling, with property-style tests (many random likelihood vectors from a fixed seed list → invariant holds).
5. **Reveal evidence and `update.ts` dispatch:**
   - `OpponentTeamSeen` and `OpponentSheetSeen`;
   - `ItemRevealed`, including the item clause across the team;
   - `AbilityRevealed`;
   - `MoveUsed`: the move reveal and the choice lock;
   - `SwitchedIn`: the stint reset, and the Mega Evolution with `megaUsed`;
   - `TurnEnded`: clear the turn log and `pending`, and apply the Mega delay evidence.

   Then add the `SILENT_TRIGGERS` missed-reveal checks. Write `step` / `stepAll` and the undo test.
6. **Speed evidence.** Use the turn log and the cross-side comparison. Cover Trick Room, Tailwind, paralysis, boosts, priority and ties. Add a per-candidate speed memo keyed on the CalcMon key and the field key.
7. **Damage evidence.** Write the `pending` pairing, the dealt-to-me likelihood with rolls, crits and the KO case, and the one-sided taken-by-opp update.
8. **Queries.** Write `candidatesOf`, `moveProbs`, `itemProbs`, `abilityProbs`, `expectedDamage` and `outspeedProb`.
9. **Fixtures and the replay-style test.** Add a timing test that logs the time of `step` for each event and the calc count (`calcStats`). The test is not a gate. The target is under 20 ms for each `step`, which leaves room inside M7's 250 ms.
10. **Update the parent plan.** In the M5 section, mark the work done. Note the final API names and any deviations.

## Tests and fixtures
Unit tests (`test/infer/`):
- `candidates.test.ts`:
  - closed mode gives ≤ 24 candidates, Σw = 1, and deep-equal output on two runs;
  - Charizard at preview includes Mega-Y and Mega-X formes;
  - a species with Scarf share between 0.03 and 0.3 has a Scarf candidate. Pick the species and pin its name in the test.
  - open mode: every candidate matches the sheet's item, ability and nature;
  - **nature fallback**: a sheet nature not in the usage spreads → generic-only, `lowConfidence`, flag `NatureNotInUsage`;
  - **no-usage fallback**: a legal species missing from usage → `mode: 'default'`, 3 spreads, flag `NoUsageData`.
- `reveal.test.ts`:
  - `ItemRevealed` eliminates the other items;
  - Protect eliminates Choice;
  - a status move eliminates Assault Vest;
  - two different moves in one stint eliminate Choice, and a switch resets this;
  - at confidence 0.5, a reveal only down-weights;
  - **Staraptor prior**: the total Scarf weight equals P(base entry) × the base Scarf share, within the tolerance from truncation. The test must fail if the base entry's 95% were applied to the whole species.
  - **Mega**: a Mega Evolution on mon A removes A's non-Mega candidates. On a second team member with a Mega entry, the stone holders stay, are calculated in base forme, and their `effectiveSpeed` uses base stats;
  - Mega delay: a turn in base forme with no Mega yet lowers the stone-holder weight by the factor 0.5;
  - item clause: Sitrus revealed on mon A removes Sitrus from the candidates of mon B;
  - missed reveal: a mon damages with a move and no Life Orb reveal follows → Life Orb ×0.15, not eliminated. Sitrus is not revealed after HP drops below half → Sitrus is down-weighted;
  - Choice Scarf never needs an `ItemRevealed` to rise (covered in `speed.test.ts`).
- `speed.test.ts`:
  - **Scarf rise**: compute speeds so that my mon is faster than X's fastest non-Scarf candidate but slower than X with Scarf. X moving first raises total Scarf weight above its prior. X moving second lowers it.
  - Trick Room flips the direction;
  - Tailwind on their side; paralysis; +1 Spe boost;
  - different priority → no change; an exact tie → ×0.5 behaviour.
- `damage.test.ts`:
  - observed HP% generated from an Adamant candidate's median roll raises Adamant over Jolly;
  - a crit-level drop does not eliminate the non-crit candidates;
  - target Protected → no change;
  - a KO case;
  - the opp taking less than the worst-case min raises the Assault Vest weight, and spreads are unchanged.
- `collapse.test.ts`: contradictory order evidence repeated 10 times → no NaN, Σw = 1, warning `InferenceContradiction`. Hard reveals that conflict with every candidate → `InferenceReset`.
- `undo.test.ts`: `step` 5 events, then `undo` 2 times → `state.inference` deep-equals the inference after 3 events.
- `query.test.ts`:
  - `expectedDamage.meanPct` equals the weighted mean of per-candidate calcs;
  - the three `outspeedProb` values sum to 1;
  - queries work at preview, before any `SwitchedIn`.
- `data-usage.test.ts`:
  - `bulkFor` uses `byNature` when the nature exists, else falls back to `any`;
  - a synthetic pick for a no-usage species;
  - every pick in the file is ≤ 32 per stat and ≤ 66 in total;
  - all usage names resolve or were warned.

Fixtures to create (`fixtures/inference/`), each `{opp: string[], sheets?: OpponentSheet[], events: BattleEvent[], expect: {...}}`:
- `closed-scarf-outspeed.json`: 2 turns. An opponent mon outspeeds my known Pokémon, then uses two different moves after a switch. Expect the top item to be Scarf after turn 1.
- `open-sheet-spreads.json`: an open sheet with a usage nature. Expect that damage evidence narrows the top spread share above 0.5.
- `mega-forme.json`: the opponent team has Charizard and a second species with a Mega entry. Charizard switches in as Charizard-Mega-Y. Expect only Mega-Y candidates on Charizard. On the second mon, expect stone holders that are calculated in base forme.
- `item-clause-silent.json`: a Sitrus reveal on one mon, then a Life Orb user attacks with no recoil report. Expect Sitrus gone from the other mons, and Life Orb down-weighted, not eliminated.
- `contradiction.json`: reports that conflict with each other. Expect the warnings and the invariant to hold.

The replay-style test (`test/infer/fixtures.test.ts`) loads each fixture, runs `stepAll` with the fixture paste `valid-regmd.txt` as my team, and checks `expect`.

## Verification
- `npm test`: the 118 existing tests plus the new inference suites pass. The upstream `it.fails` tests do not change.
- `npm run typecheck` and `npm run lint` are clean. No `fs`, `process` or timers appear in `src/infer` or `src/data`.
- The timing test log shows the time of `step` for each event and the calc counts. Record the numbers in the M5 commit message.
- Run the bundle size check once with esbuild (the M9 tooling does not exist yet): the core plus the usage JSON must be under 1.5 MB minified.

## Risks
- **Reg M-C priors and Reg M-D play.** The priors are from 2026-11 Reg M-C. New M-D species get `mode: 'default'`. Generic archetypes and the floor keep wrong priors recoverable. Re-run `data:build` when `stats/2026-12` is published.
- **Gaps in calc gen 0 move data.** A missing `category` gives a wrong Status classification, so the item–move rules can eliminate the wrong candidates. Use `moveCategory` everywhere, and add a test for each known gap. A missing move skips the evidence with a warning, and never eliminates candidates.
- **Weight collapse** from bad voice input or mechanics that are not modeled (Quick Claw, Stall, Quick Draw, an unreported Intimidate). Mitigations: tempering by confidence, `orderEpsilon`, the floor, and contradiction detection that refuses an update which conflicts with all candidates.
- **Mega timing.** Before a mon Mega Evolves, candidates use the base forme. On the turn it Mega Evolves, speed evidence uses the forme only after `state.form` is set. If the forme is reported late, the evidence can be wrong for one turn. The floor limits the damage. The usage data has no record of stone holders that never Mega Evolved, so their spread priors come from the Mega entry. That is an approximation.
- **Missed reports and silent-item evidence.** A missed `ItemRevealed` report looks the same as "this mon does not have the item". That is why missed-reveal evidence is soft (×0.15) and is tempered by confidence. Choice and Assault Vest inference depends entirely on speed, damage and move pattern, so a wrong damage roll tolerance can push weight toward Band or Specs. The crit term and the floor limit this.
- **Truncation to K.** Low-share combinations that were dropped cannot come back except through `InferenceReset`. The guarantee pass keeps every item, ability and spread with share ≥ 3%.
