# M7 — Turn decision engine (depth 1): implementation plan

Parent plan: `~/.claude/plans/please-help-me-write-graceful-wave.md` (Core rules, Dependency graph, M3, M4, M5 result, M7).
Repo: `~/specs/vgc helper/vgc-helper`, baseline HEAD `faf5ce4` (M6 step 8; M6 commits are on top of `75e7ff5`), 367 tests passing, not pushed. Opus wrote this plan. Sonnet implements it. Do not push.

The skill-level design in the parent plan's M7 section is decided: one scoring function, a `LevelConfig`, presets `beginner`/`intermediate`/`advanced` (advanced not implemented), a level posterior with prior 0.4/0.4/0.2, fixed-level and `worstCase` overrides. This plan does not change it.

## What M6 deferred to M7 (checked against `~/.claude/plans/m6-preview-selector.md`, 2026-12-29)
- Non-goal 2, "turn advice, level posterior, live speed control": all of M7.
- Open question 4, "opponent Tailwind or Trick Room risk", says "M7 handles live speed control". Covered by the `speedControl` feature (Q3) and by opponent setters counting with the opposite sign in `fieldDelta` (Q6).
- Non-goal 8, my own items beyond the calc: Choice lock and Assault Vest are legality rules (Q2); Focus Sash and Sturdy are resolver rules (Q5).
- Non-goal 9, fixed-damage and variable-power moves (no owner in M6): the calc handles Seismic Toss and Super Fang. Calc 0.12.0 reads `alliesFainted` only for Supreme Overlord, not for Last Respects (45–54% with 0–3 fainted allies). Step 2 passes `alliesFainted` for Supreme Overlord (fixture Kingambit) and models Last Respects with a base-power override of 50 + 50·n in `makeMove` (fixture Basculegion). Rage Fist stays unmodeled: the calc has no hit counter.
- Non-goal 10, a base-forme matrix for a second Mega holder: M6 used only the flat `megaClash` penalty. **Moved into M7 as Step 1c** (decided 2026-12-29): in a bring-4 with two or more of my holders, the preview scores only the best one as a Mega and the others in base forme. In battle, Step 1 keeps a holder in base forme until it Mega Evolves, and `megaUsed` removes the `mega` twins (test in Step 4). The opponent side needs no change: each opponent candidate carries one Mega forme (X/Y weighted by usage) and `megaPossible` allows any holder until one Mega Evolves.
- Cache note: M6 builds its preview inference with `maxCandidates` 12; M7 truncates M5's K=24 inference with `withTopCandidates`. Shared candidates give calc cache hits on turn 1; the rest do not. Expected, not a bug.
- Not for M7: opponent lead prediction (7), on-device timing (4, M9), weight fitting (3, M8), redundancy and hole terms (6, M8 trigger), Reg M-D data (13).

## Facts found while planning (they shape the design)
- **Calc cost (measured 2026-12-29, laptop, `tsx`):** an uncached `calcDamage` takes about 42 µs; a cached one takes about 1.6 µs. 2,500 uncached calcs cost about 105 ms. The budget plan below targets at most about 2,500 uncached calcs on a cold turn.
- **Gen 0 move data has `target` only on spread moves.** 25 moves are `allAdjacentFoes` (Heat Wave, Rock Slide, Icy Wind), 16 are `allAdjacent` (Earthquake). Every other move, including Protect, Helping Hand, Tailwind, Trick Room, Follow Me and Pollen Puff, has no `target`. Target classes for non-spread moves must come from a hand table.
- **Gen 0 move data has no `accuracy`.** Accuracy needs a hand table too.
- Names missing from gen 0 (checked 2026-12-29). Moves: Spore, Spotlight, Silk Trap, Obstruct, Burning Bulwark, Lovely Kiss. Abilities: Dazzling, Propeller Tail. Items: Covert Cloak, Safety Goggles, Power Herb. Piercing Drill **is** in gen 0 as an ability. Rules that depend only on a missing ability or item are dead in this format and are not written.
- Some moves have no `category` (Rage Powder, Wide Guard, Quick Guard, Trick Room, Tailwind). Use `moveCategory` from `infer/rules.ts` everywhere.
- **Protect rules (user-confirmed 2026-12-29):**
  - Consecutive Protect succeeds 100%, then 1/3, then 1/9, and so on (`1/3^streak`).
  - The streak resets to 0 when Protect fails for any reason. It fails on a failed roll, or automatically when its user is the last Pokémon to act in the turn. It does not fail just because no opponent attacked it (user-confirmed 2026-12-29).
  - Wide Guard and Quick Guard can be used on consecutive turns without a failure chance: the streak never lowers their own success. But a guard that works still advances the streak, so a Protect-family move on the next turn has 1/3 the chance (user-confirmed 2026-12-29, citing Pokémon Database). Like Protect, Wide Guard and Quick Guard fail automatically when their user is the last Pokémon to act in the turn (user-confirmed 2026-12-29). Both have +3 priority, so a faster +3 move (Fake Out) still acts before them.
  - Moves that break protection (Feint) remove the guard. Unseen Fist bypasses Protect and the guards for contact moves. Piercing Drill bypasses Quick Guard.
- Mega Stones carry `megaStone: {Charizard: 'Charizard-Mega-Y'}` (85 stones). Mega formes carry their own ability (`Charizard-Mega-Y` → Drought).
- **My Mega set is calculated as a Mega before it evolves.** The fixture paste lists `Charizard-Mega-Y @ Charizardite Y`. `initBattle` stores `species: 'Charizard-Mega-Y'` with no `form`, and `toMyCalcMon` uses `mon.form ?? set.species`, so my Charizard has Mega stats from turn 1. M5 speed evidence against my Charizard is wrong for the same reason. Step 1 fixes this. The paste also lists the Mega's ability, so before the Mega my Kangaskhan would be calculated with Parental Bond; Step 1 also uses the base forme's first ability until the Mega.
- **A Mega can revert on re-entry.** For the opponent, `species` is `Charizard` and `form` is the Mega. A later `SwitchedIn` that names `Charizard` makes `withForm` return `{form: undefined}`, so the Mega is lost. Step 1 fixes this too.
- `MonState` already has `protectStreak`, `usedProtectThisTurn`, `turnsActive` and `lastMove`. The reducer increments `protectStreak` at `TurnEnded` whenever a Protect-family move was used. It does not reset the streak when Protect fails, and it counts Wide Guard and Quick Guard. Both are wrong under the confirmed rules below. Step 1b fixes them.
- `expectedDamage` cannot calculate my mon in another forme, and it rejects same-side pairs. Step 2 adds a `myForm` option. My spread moves that hit my own partner (Earthquake) use `calcDamage` directly, because both sets are known.

## Design decisions (answers to the nine questions)

### Q1. Types, files and exports
New directory `packages/vgc-core/src/turn/`:

| File | Contents |
|---|---|
| `types.ts` | `Level`, `Action`, `JointAction`, `TargetRef`, `OppAction`, `OppJoint`, `LevelConfig`, `Posterior`, `LevelTracker`, `Recommendation`, `RiskNote`, `SearchResult`, `TurnWarning`, `ObservedOpp` |
| `config.ts` | `TURN_CONFIG`, `withTurnConfig(partial)` (deep merge, rejects negative or non-finite numbers with a `BadConfig` warning and keeps the default) |
| `movedata.ts` | hand tables: target class, accuracy, charge moves, redirection, guards, status-move values, Mega weather setters, priority-blocking abilities |
| `actions.ts` | `legalActions(state, slot)`, `legalJoints(state, cfg)`, `jointKey(j)`, `actionLabel(state, a)` |
| `table.ts` | `DamageTable`: per-call lazy memo over `expectedDamage` and `calcDamage` |
| `order.ts` | pairwise order probabilities, Protect success, grounded check, `sumUniformTail` |
| `opponent.ts` | `scoreOppJoint`, `oppPolicy(state, level, cfg, table)`, `topK` |
| `resolve.ts` | `resolvePair(ctx, my, opp)` → `PairOutcome` |
| `value.ts` | `valueOf(outcome, cfg.value)` |
| `risk.ts` | `riskNote(ctx, rec)` |
| `search.ts` | `advise(state, opts)` → `SearchResult` |
| `levels.ts` | `levelLikelihood`, `updatePosterior`, `effectiveLevels`, `describeLevels` |
| `track.ts` | `observe(state, ev, opts)`, `observeAll` |
| `view.ts` | `withTopCandidates(state, mass, max)` (Step 2) |
| `index.ts` | re-exports |

```ts
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Slot = 0 | 1;                                    // reuse state/types Slot

/** Where a move goes. Foe and ally slots are field slots, not team indices. */
export type TargetRef =
  | {kind: 'foe'; slot: Slot}
  | {kind: 'ally'}                       // my partner (Helping Hand, Pollen Puff heal)
  | {kind: 'spreadFoes'}                 // allAdjacentFoes
  | {kind: 'spreadAll'}                  // allAdjacent: also hits my partner
  | {kind: 'self'} | {kind: 'side'} | {kind: 'field'};

export type Action =
  | {kind: 'move'; slot: Slot; move: string; target: TargetRef; mega?: true}
  | {kind: 'switch'; slot: Slot; to: number}            // my team index
  | {kind: 'pass'; slot: Slot};                         // empty slot

export interface JointAction {actions: [Action, Action]; key: string}

/** Opponent action. `to: 'unknown'` is a switch to a brought mon not yet seen. */
export type OppAction =
  | {kind: 'move'; slot: Slot; idx: number; move: string; target: TargetRef}
  | {kind: 'switch'; slot: Slot; idx: number; to: number | 'unknown'}
  | {kind: 'pass'; slot: Slot};
export interface OppJoint {actions: [OppAction, OppAction]; key: string}
export interface OppJointProb {joint: OppJoint; p: number}

export interface LevelConfig {
  implemented: boolean;
  /** Softmax temperature in score units (HP% points). */
  temperature: number;
  /** P(Protect) per mon before situational terms, times P(has a Protect move). */
  protectBase: number;
  /** Cap on P(Protect) per mon. */
  protectMax: number;
  /** P(voluntary switch) per mon when a bench mon exists. 0 = never. */
  switchRate: number;
  features: {
    damage: number;          // per HP% of expected damage, capped at the target's HP
    ko: number;              // per unit of KO probability
    typeEff: number;         // per log2(type effectiveness) of the move on the target
    protectThreat: number;   // adds protectThreat * (my best KO prob on this mon) to P(Protect)
    speedControl: number;    // multiplies the speed-control value of Tailwind, Trick Room, Icy Wind, Electroweb, Thunder Wave
    fakeOut: number;         // multiplies the flinch value of Fake Out (0: Fake Out is only its damage)
    statusBase: number;      // flat score of a status move with no other feature
    focusFire: number;       // joint: bonus when both hit one target and only the pair KOs
    overkill: number;        // joint: penalty when both hit one target and one alone KOs
    doubleProtect: number;   // joint: penalty when both Protect
  };
  /** What the policy can see. */
  aware: {myMega: boolean; terrain: boolean; abilities: boolean};
  /** Advanced only. Kept for Phase 2+, not read in Phase 1. */
  depth?: number; beamWidth?: number; predictSwitchIns?: boolean; partnerProtectOnSwitch?: boolean;
}

export type Posterior = Record<Level, number>;
export type LevelMode = {kind: 'posterior'} | {kind: 'fixed'; level: Level} | {kind: 'worstCase'};

export interface TurnConfig {
  levels: Record<Level, LevelConfig>;
  prior: Posterior;                       // 0.4 / 0.4 / 0.2
  mode: LevelMode;
  posterior: {likelihoodFloor: number; levelFloor: number};
  value: ValueWeights;                    // see Q6
  search: SearchCaps;                     // see Q7
  view: 'worst' | 'actual';               // passed to expectedDamage/outspeedProb `forms`; default 'worst'
}
```
`Recommendation`, `SearchResult` and `LevelTracker` are in Q4–Q6. `src/index.ts` adds `export * from './turn'`. `turn/index.ts` exports: the types, `TURN_CONFIG`, `withTurnConfig`, `TURN_PROFILES`, `legalActions`, `legalJoints`, `jointKey`, `actionLabel`, `matchJoint`, `oppPolicy`, `levelLikelihood`, `updatePosterior`, `effectiveLevels`, `describeLevels`, `advise`, `observe`, `observeAll`. `DamageTable`, `resolvePair` and `valueOf` stay internal (tests import them by path).

Dependency direction: `turn/` imports from `calc/`, `state/`, `infer/`, `data/`. Nothing outside `turn/` imports `turn/` at runtime. `state/types.ts` imports `LevelTracker` with `import type` only (same pattern as `inference`).

### Q2. Legal action generation (`actions.ts`)
Per my active in slot `s` (from `state.sides.me.actives`):
- **Empty or fainted slot:** `[{kind: 'pass', slot}]`.
- **Moves:** the set's moves (`mon.set.moves`).
  - Choice lock: if the item is a Choice item, not consumed, and `lastMove` is set (it resets on switch-out), only `lastMove` is legal.
  - Assault Vest: no Status-category moves (the game blocks them).
  - A move missing from gen 0: skip it with an `UnknownEntity` warning.
  - Fake Out and First Impression when `turnsActive > 0`: skip (they always fail). Config `search.pruneFailing` (default true).
- **Targets** from `targetClass(move)` in `movedata.ts`:
  1. calc `target` `allAdjacentFoes` → `spreadFoes`; `allAdjacent` → `spreadAll`.
  2. Table `SELF_MOVES` (Protect family, Endure, Follow Me, Rage Powder, Swords Dance, Nasty Plot, Calm Mind, Bulk Up, Dragon Dance, Substitute, Belly Drum, ...) → `self`.
  3. `SIDE_MOVES` (Tailwind, Wide Guard, Quick Guard, Reflect, Light Screen, Aurora Veil) → `side`.
  4. `FIELD_MOVES` (Trick Room, Rain Dance, Sunny Day, Sandstorm, Snowscape, the four terrains, Gravity) → `field`.
  5. `ALLY_ONLY` (Helping Hand, Aromatic Mist, Coaching) → `ally`.
  6. Everything else → one action per occupied foe slot. `ALLY_OPTIONAL` (Pollen Puff, Heal Pulse, Beat Up, Skill Swap, Decorate, Instruct) also gets an `ally` target.
  7. `ally` targets need a live partner. Foe targets need an occupied foe slot.
  8. Damaging moves never target my ally (config `search.allowAllyAttacks`, default false).
- **Protect:** a Protect-family move is legal when it is in the set. It is never removed for `protectStreak > 0`. Its success chance is `1 / 3^protectStreak` (Q5), so a repeated Protect loses value instead of legality.
  - The Protect family for the streak is Protect, Detect, Spiky Shield, Baneful Bunker, King's Shield and Endure. Silk Trap, Obstruct and Burning Bulwark are not in gen 0; they stay off the list and are in `MISSING_IN_GEN0.moves`. Wide Guard and Quick Guard never lose success chance from the streak, but a guard that works raises the streak by 1, the same as a Protect that works.
  - State needed: `protectStreak` and `usedProtectThisTurn` (already in `MonState`), plus the failure handling from Step 1b, so the streak resets after a failed Protect.
- **Mega (the only Champions format mechanic: no Tera, no Dynamax):** each damaging or status move action gets a twin with `mega: true` when all of these hold:
  - the set's item is a Mega Stone and `megaStone[baseSpecies]` names a forme;
  - the mon is in base forme now;
  - no mon on my side has Mega Evolved this battle (`megaUsed(state, 'me')`, Step 1);
  - the item is not consumed.

  A switch never carries `mega`.
- **Switches:** one action per my team mon with `brought && !fainted && !active`. A switch is legal even when the active is choice-locked.

**Joint actions** = product of slot 0 and slot 1 lists, minus:
- two switches to the same team index;
- two `mega: true` actions;
- a `pass` paired with a `pass` when either slot has a live mon (cannot happen by construction; assert it).

`jointKey`: `s0|s1`, where each part is `m:<moveId>:<target>[:M]`, `s:<teamIdx>` or `p`. Target codes: `f0`, `f1`, `a`, `sf`, `sa`, `self`, `side`, `field`. Keys are stable and sortable. They are the tie-break everywhere.

### Q3. Opponent action model (`opponent.ts`)
**Per opponent active (slot s, team index i), the action list:**
- **Moves:** from `moveProbs(state, i)` (P(has move), sum about 4).
  - Keep moves with p ≥ `search.minOppMoveProb` (0.10) and every revealed move.
  - Sort by p, then by name, and cut to `search.maxOppMoves` (6).
  - Targets: as in Q2, against my occupied slots. Opponents get no ally-target attacks; `ALLY_ONLY` moves are kept.
  - Fake Out only when the opponent's `turnsActive === 0`.
  - The opponent's Mega is not an action. Damage uses `view: 'worst'`, which already calculates a stone holder as the Mega when that is worse for me (M5 behavior).
- **Protect:** one action if any Protect-family move has P(has) > 0.
- **Switches:** one per brought, unfainted, non-active opponent mon. While fewer than 4 opponent mons are brought, add `to: 'unknown'` once (twice if 2 or more unseen species remain).

**Per-mon policy for level L** (`LevelConfig` = `c`):
1. `hasProtect` = max P(has) over the Protect-family moves.
2. `pProtect`:
   - beginner: `c.protectBase`;
   - intermediate: `min(c.protectMax, c.protectBase + c.features.protectThreat · threatKO)`, where `threatKO` = the highest `koProb` of any of my active's attacks on this mon (from the table, after the Q5 Protect and redirection rules are ignored).

   Then multiply by `hasProtect` and by `1/3^protectStreak`.
3. `pSwitch` = `c.switchRate` if a switch action exists, else 0. Split it equally over the switch actions.
4. Moves share the rest, `1 − pProtect − pSwitch`. Use `p(a) ∝ P(has m) · exp(score(a) / c.temperature)` over the move actions.

**Score of a move action** (all terms in HP% points; `f` = `c.features`):
- Damaging move on target t:
  - `f.damage · min(meanPct, hpPct_t)`, summed over targets for a spread move;
  - `+ f.ko · koProb`;
  - `+ f.typeEff · log2(eff)`, where `eff` = `typeEffectiveness(moveType, targetTypes)`, and a log2 of 0 counts as −3.

  Damage comes from the `DamageTable` with `view` forms. `aware.myMega`: when false, my mon is calculated in its current forme; when true and my mon can Mega Evolve this turn, use the worse of base and Mega for the opponent (lower damage, which is my Mega's extra bulk).
- `aware.terrain` and `aware.abilities` (intermediate): a priority move into a grounded target in Psychic Terrain scores −`f.damage`·50 (it fails). The same applies to Fake Out into Inner Focus, or into a target whose side has Armor Tail or Queenly Majesty (my abilities are known). Beginner sees neither: it scores those moves as if they work.
- Fake Out: damage terms + `f.fakeOut · flinchValue`, where `flinchValue` = the best expected damage of the target's own attacks into the opponent side (from the table).
- Speed control (Tailwind, Trick Room, Icy Wind, Electroweb, Thunder Wave, from `SPEED_CONTROL` in `movedata.ts`): `f.speedControl · speedControlValue` (Q6, computed from the opponent's side). Beginner has `speedControl: 0`, so these moves get only `statusBase`.
- Other status moves: `f.statusBase + statusValue(move)` (Q6 table).

**Joint policy:**
- `π(j) ∝ p0(a0) · p1(a1) · exp(joint(j) / c.temperature)`, renormalized over all pairs.
- `joint(j)`:
  - `+ f.focusFire · P(KO | both hit t)` when both hit one target and neither alone has `koProb ≥ 0.5` (P from `sumUniformTail`, Q5);
  - `− f.overkill` when both hit one target and one alone has `koProb ≥ 0.9`;
  - `− f.doubleProtect` when both Protect.

  Remove pairs that switch to the same team index.
- `oppPolicy` returns the full sorted list (`p` desc, then key asc) and a top-K view: the first `search.oppTopK` (8) entries, renormalized. The full list is for the posterior. The top-K list is for the search.

**Calc view of an opponent attacker:** the table calls `expectedDamage(stateView, {side: 'opp', idx}, move, {side: 'me', idx: target}, {forms: cfg.view, targets, field})`. Internally that is `oppAttacker(state, idx, cand, form)` per candidate, so candidate offense (nature, Atk/SpA points, item, ability) drives the mixture. `stateView` = `withTopCandidates(state, search.candidateMass, search.maxCandidates)` (Step 2), so search cost is bounded no matter how many candidates M5 keeps.

**Presets (`TURN_CONFIG.levels`):**

| field | beginner | intermediate | advanced (not implemented) |
|---|---|---|---|
| implemented | true | true | false |
| temperature | 25 | 12 | 8 |
| protectBase / protectMax | 0.10 / 0.10 | 0.08 / 0.60 | 0.08 / 0.70 |
| switchRate | 0 | 0.05 | 0.10 |
| damage / ko / typeEff | 1 / 20 / 10 | 1 / 40 / 0 | 1 / 40 / 0 |
| protectThreat | 0 | 0.35 | 0.5 |
| speedControl / fakeOut / statusBase | 0 / 0 / 10 | 1 / 1 / 8 | 1 / 1 / 8 |
| focusFire / overkill / doubleProtect | 0 / 0 / 0 | 15 / 10 / 20 | 15 / 10 / 20 |
| aware myMega / terrain / abilities | no / no / no | yes / yes / yes | yes / yes / yes |
| depth / beamWidth / predictSwitchIns | – | – | 2 / 8 / true |

These are starting values. M8 tunes the temperatures and the prior from replays.

### Q4. Level posterior (`levels.ts`, `track.ts`)
**Where it lives:** in `BattleState`, as `levels?: LevelTracker`, written only by `observe` (`turn/track.ts`). `observe(state, ev, opts)` = `infer.step` then the level update. It is the same pattern as M5 `inference`: `after.prev` is `before`, so `undo` restores the posterior in O(1) with no replay. The reducer is not changed. Doc comment on `step`: "Battles with turn advice use `observe`." M8 and M9 call `observe`.

```ts
type ObservedOpp = {kind: 'move'; move: string; targetIdx?: number} | {kind: 'switch'; to: number}
interface LevelTracker {
  posterior: Posterior;                   // implemented levels only carry weight
  pending?: {
    turn: number;
    /** Opponent slot → team index at the decision point. */
    actives: [number | null, number | null];
    /** Full (untruncated) joint policy per implemented level, computed on the decision state. */
    dists: Partial<Record<Level, OppJointProb[]>>;
    obs: [ObservedOpp | undefined, ObservedOpp | undefined];
    conf: number;                          // min confidence of the events that filled obs
    unmodeled: number;                     // slots whose action was outside the enumerated list
  };
  history: {turn: number; likelihood: Partial<Record<Level, number>>; posterior: Posterior; unmodeled: number}[];
}
```

**Decision point.** The first *action event* of a turn is a `MoveUsed` from either side, or a `SwitchedIn` with `replaces` where the replaced mon is alive and has not moved this turn. When it arrives and `pending?.turn !== state.turn`, compute `oppPolicy(before, L)` for each implemented level on the state *before* that event. Store the full lists in `pending.dists`. Lead switch-ins, forced replacements (no `replaces`), and switch-in ability events (`StatChanged` for Intimidate, `FieldChanged` for weather) come before it. That matches what the opponent saw when it chose.

**Recording observations:**
- Opponent `MoveUsed` by a mon that was active at the decision point and has no observation yet: `obs[slot] = {kind: 'move', move, targetIdx}`. `targetIdx` is resolved from `ev.target` by `findMon`. It is undefined when `ev.target` is missing or does not resolve.
- Opponent `SwitchedIn` with `replaces` X, where X was active at the decision point, has no observation, and has not moved: `obs[slot of X] = {kind: 'switch', to}`. A switch after X moved is a pivot (U-turn) and is ignored.
- Later moves by the same mon (Dancer, Instruct) are ignored.
- A slot with no observation (flinched, asleep, fainted first) stays unobserved and is marginalized.

**Likelihood at `TurnEnded`** (when `pending` exists):
1. For each observed slot, check that the observed action is in that slot's enumerated action list at the decision point.
   - Move: the move name matches, and the target matches when `targetIdx` is known. A spread move matches by name only.
   - Switch: the team index matches; an `unknown` placeholder matches any switch to a mon that was not yet seen at the decision point.

   If it is not in the list (for example, a move revealed for the first time that was below `minOppMoveProb`), treat the slot as unobserved for every level. Add `unmodeled += 1` and warn `ObservedActionUnmodeled`. Every level loses the same information, so the update stays fair.
2. `L_level` = Σ π_level(j) over the joints in the **full** list that agree with every observed slot. Top-K pruning never touches the likelihood, so an action outside the top K still gets its real, small probability.
3. Floor: `L' = max(L, posterior.likelihoodFloor)` (default 0.01).
4. Temper by confidence: `L'' = L'^conf`.
5. `post'(level) ∝ post(level) · L''(level)` over implemented levels. Then floor each at `posterior.levelFloor` (0.02) and renormalize.
6. Push the history entry and clear `pending`.

**Advanced with weight 0.** `effectiveLevels(prior or posterior, cfg)`: levels with `implemented: false` get 0, and the rest are renormalized. Default prior 0.4/0.4/0.2 becomes 0.5/0.5/0 in Phase 1. The stored `prior` keeps 0.2, so Phase 2+ needs no config change.

**Mode:**
- `posterior`: the search mixes levels by the posterior.
- `fixed`: one-hot on that level. The tracker still updates, for printing.
- `worstCase`: EV per level, then take the minimum over implemented levels (Q6).

**CLI print (M8):** `describeLevels(state.levels, cfg)` returns one line, for example `opponent level: beginner 0.62 · intermediate 0.38 · advanced n/a (2 turns observed, 1 unmodeled)`. It is pure and has a fixed format.

**Lazy init.** If `state.levels` is missing, `observe` creates it from `cfg.prior` (after `effectiveLevels`). `advise` reads `state.levels?.posterior ?? effectiveLevels(cfg.prior)`.

### Q5. Turn resolver for depth 1 (`order.ts`, `resolve.ts`)
`resolvePair(ctx, my, opp)` returns the expected outcome of one (my joint, opponent joint) pair. `ctx` holds the state view, the field, the `DamageTable`, the order cache and the config. The model uses independent pairwise events, not a full simulation.

**Order.** For each attack, the probability that it acts before each actor on the other side:
- Opponent mon i against my mon j: `outspeedProb(view, i, {side: 'me', idx: j}, {oppMove, myMove, field, forms: cfg.view, myForm})`. `before = oppFirst + 0.5 · tie`. This covers priority (via `movePriority`, including Prankster, Gale Wings and Grassy Glide), Trick Room, Tailwind, paralysis, boosts, Scarf candidates and Mega formes. Cache by (i, j, oppMove priority, myMove priority, myForm).
- My mon against my mon: `effectiveSpeed` and `movePriority`, deterministic. It only matters for overkill and is not used in the order.
- Opponent against opponent: not used.
- **My Mega this turn:** speed uses the Mega forme (`myForm`). This assumes Gen 7+ rules, where the new speed applies on the turn of the Mega. If my Mega forme has a weather ability (`MEGA_WEATHER`: Drought, Drizzle, Sand Stream, Snow Warning), the field for every move this turn has that weather. The opponent's unrevealed Mega never changes the field (M5 does not assume weather setters).

**Damage that lands.** For attack a (attacker A, move m, target T), the expected damage dealt is:

`E = P(A acts) · P(not blocked) · acc(m) · min(meanPct, hpPct_T)`

- `acc(m)` comes from `ACCURACY` in `movedata.ts` (missing = 1).
- Spread moves sum over their targets. `targets: 2` is used while both foe slots are occupied at turn start; a protected target still counts (the game keeps the spread reduction).

**`P(A acts)`** = (1 − P(flinched by Fake Out)) × Π over opposing attacks X that target A: (1 − P(X acts before A) · P(X alone KOs A)). When two opposing attacks hit A and both act before it, use the combined KO term: `P(KO by both) = sumUniformTail(hp_A, [lo1, hi1], [lo2, hi2])`. Each hit is modeled as uniform on its `[minPct, maxPct]`, scaled so its mean matches `meanPct`. It is a closed-form trapezoid tail, and the same helper serves the value function and the opponent's `focusFire` term.

**Blocks and redirection, in this order:**
1. **Switches** resolve first. An attack into a slot whose mon switches out hits the incoming mon:
   - my incoming: a table entry against my bench index;
   - their known incoming: their team index;
   - their `unknown` incoming: the uniform mean over up to `search.maxUnknownBench` (3) unseen species. Unseen species are taken in preview order. Each is calculated with its full candidate mixture (`expectedDamage` works at preview).

   The mon that switched out takes no damage and does not act.
2. **Protect** (priority +4): every move into the protecting mon, including its share of a spread move, deals 0 with probability `1/3^protectStreak`.
   - Wide Guard (+3) blocks spread moves into its side every turn it is used, unless its user acts last (then nothing acts after it, so there is nothing to block).
   - Quick Guard (+3) blocks priority > 0 moves into its side. It needs an action after it: it applies with P(some opposing actor moves after the guard user). An opposing +3 move (Fake Out) that is faster gets in before it and is not blocked (P from `beforeProb`).
   - Unseen Fist (`BYPASS_PROTECT`) ignores Protect, Wide Guard and Quick Guard on contact moves. Piercing Drill (an ability in gen 0) ignores Quick Guard. For opponents the probability comes from `abilityProbs`. `MISSING_IN_GEN0` lists missing moves, abilities and items separately; table entries for them are skipped with a warning.
   - Feint and other moves that break protection are not modeled. The `FeintRisk` note covers them.
3. **Redirection** (Follow Me, Rage Powder, in `REDIRECT`): a single-target move from the other side, aimed at the redirector's partner, goes to the redirector instead. Exceptions:
   - spread moves;
   - an attacker with Stalwart, or the move Snipe Shot;
   - Rage Powder against a Grass-type attacker or Overcoat (P from `abilityProbs` for opponents).

   Redirection applies with P(redirector acts before the attacker) (priority +2). It fails if the redirector is flinched or switches.
4. **Psychic Terrain:** a priority > 0 move into a grounded target fails. Grounded = not Flying, not Levitate, no Air Balloon (P from the candidates for opponents).
5. **Fake Out:** only when the user's `turnsActive === 0`, and it acts before its target. Flinch probability = P(lands) × (1 − P(Inner Focus on the target)) × (no Armor Tail or Queenly Majesty on the target's side). A flinched mon deals nothing.
6. **Sucker Punch:** succeeds only if its target's action is a damaging move and the target acts after it. Otherwise it deals 0.
7. **Helping Hand:** the partner's moves use `sides[side].helpingHand = true` (a separate table entry). It applies with P(the helper acts), which is about 1 at priority +5.
8. **Charge moves** (`CHARGE_MOVES`: Solar Beam and Solar Blade unless the field is Sun; Meteor Beam always; Electro Shot unless Rain): 0 damage this turn.
9. **Focus Sash and Sturdy:** a target at 100% HP survives a single-hit KO at 1 HP with probability P(Focus Sash or Sturdy). This uses `itemProbs`/`abilityProbs` for opponents and the known set for my mons. It applies only when exactly one attack targets that mon.
10. **Disguise** is already in `expectedDamage` (1/8 chip).
11. **My `spreadAll` move** (Earthquake) also hits my partner. Use `calcDamage(toMyCalcMon(A), m, toMyCalcMon(partner), field, {attackerSide: 'me', targets: 2})`. It counts as damage taken. The partner takes nothing if it Protects, and immunity comes from the calc. The opponent's `spreadAll` damage to its own partner is not simulated.

**`PairOutcome`:**
- `dealt[slot]` and `taken[slot]`: expected HP%, capped at the target's HP;
- `koOpp[slot]` and `koMe[slot]`: KO probabilities, after acts, blocks and Sash;
- `fieldDelta`: Tailwind and Trick Room set or removed, times P(the setter acts);
- `statusValue`: from status moves that act;
- `flags`: the facts the risk notes need (for example `spreadBlockedByWideGuard`, `koNeedsOutspeed`, `redirected`).

**Deliberately not simulated:**
- secondary effects (burn, paralysis, flinch chances, stat drops, except the speed-control value);
- critical hits (risk note only);
- speed changes inside the turn (Gen 8+ dynamic speed after Tailwind, Icy Wind or Trick Room this turn);
- end-of-turn effects (weather chip, Leftovers, Grassy Terrain healing, poison, burn);
- recoil and Life Orb self-damage;
- switch-in abilities of incoming mons (Intimidate, weather), except my own Mega's weather;
- Encore, Taunt, Disable, Imprison, Ally Switch, Instruct, Perish Song;
- abilities that redirect or absorb moves (Lightning Rod, Storm Drain, Water Absorb, Flash Fire);
- the opponent's spread damage to its own partner;
- Rage Fist and other moves whose power depends on how often the user was hit (the calc has no counter). Last Respects is simulated with a base-power override and Supreme Overlord through `alliesFainted` (Step 2);
- more than one turn.

### Q6. Value function and config (`value.ts`)
`V(my, opp) = w.hp · (Σ dealt − Σ taken) + w.ko · (Σ koOpp − Σ koMe) + w.field · fieldDelta + w.status · statusValue`

- Sign: positive is good for me. Units: HP% points, so a full KO of a full-HP mon from `dealt` alone is 100.
- **Comparable HP and KO terms:** `dealt` already includes the HP a KO removes. `w.ko` is the extra worth of removing a mon's future actions, in HP% points. Default `w.hp = 1`, `w.ko = 40`. So a KO of a mon at 30% is worth 30 + 40 = 70, and 70% chip damage on a full-HP mon is worth 70. M8 tunes the KO weight.
- `fieldDelta`: Tailwind set by my side (when not already up) = `w.tailwind · gain`. `gain` = Σ over (my active, opp active) pairs of (P(opp first now) − P(opp first with Tailwind on my side)). Use 4 `outspeedProb` calls with a modified field. Trick Room uses the same formula with `trickRoom` toggled (using Trick Room while it is up removes it). Opponent setters count with the opposite sign. Defaults: `w.field = 1`, `w.tailwind = 12` and `w.trickRoom = 15` per unit of gain (one turn of speed control ≈ 3–4 HP% per flipped matchup, times about 3–4 turns). The same `gain` feeds the opponent's `speedControl` score.
- `statusValue` (`STATUS_VALUE` in `movedata.ts`, in HP% points, applied only when the target has no status and is not immune by type):
  - Will-O-Wisp vs a physical attacker: 15;
  - Thunder Wave and Nuzzle: 10;
  - sleep moves: 25;
  - Encore (target moved last turn): 8;
  - Taunt: 5;
  - Icy Wind and Electroweb: their speed gain is added to `fieldDelta`.

  Default `w.status = 1`.
- **Expectimax:** `EV_L(my) = Σ_{j ∈ topK_L} π_L(j) · V(my, j)`.
  - `posterior` mode: `EV = Σ_L post(L) · EV_L`.
  - `fixed` mode: `EV_level`.
  - `worstCase` mode: `min_L EV_L` over implemented levels.

  Each `Recommendation` carries `evByLevel`.

`ValueWeights` defaults: `{hp: 1, ko: 40, field: 1, tailwind: 12, trickRoom: 15, status: 1}`.

**Recommendation output:**
```ts
interface RecommendationPart {
  slot: Slot; species: string; action: Action; label: string;        // "Heat Wave (Mega)", "Switch to Kingambit", "Protect"
  target?: string;                                                    // species, or 'both foes'
  dmgPct?: [number, number];                                          // min-max over the mixture, from the table
  koPct?: [number, number];                                           // [after blocks and order, if it lands]
}
interface Recommendation {joint: JointAction; key: string; ev: number; evByLevel: Partial<Record<Level, number>>; parts: [RecommendationPart, RecommendationPart]; risk?: RiskNote}
interface RiskNote {code: string; text: string; evLoss: number}
```
- `koPct` low end: P(KO) averaged over the opponent mixture after Protect, redirection, order and flinch.
- `koPct` high end: the table's `koProb` if the hit lands.
- Each is rounded to whole percent.

**Risk note (`risk.ts`, one per recommendation).** For each rule that fires, estimate `evLoss` = P(event) × the value lost when it happens. Use the resolver with the event forced versus the base outcome, on the top opponent joint of the mixture. Show the rule with the largest `evLoss`; ties go in rule order.
1. `WideGuard`: a spread move in my joint and an opponent active with P(has Wide Guard) ≥ 0.15 → "Loses to Wide Guard (Indeedee-F 40%)".
2. `OutspedIfScarf`: a KO in my joint that needs me to move first, and the opponent's `oppFirst` comes mostly from Choice Scarf candidates (Scarf share of `oppFirst` ≥ 0.5, `oppFirst` in [0.05, 0.6]) → "Outsped if Scarf (Garchomp 22%)".
3. `ProtectFail`: my Protect with `protectStreak ≥ 1` → "Protect fails 67% (used last turn)". A failed Protect resets the streak, so the note says so: "Protect fails 67%; a fail resets the chance".
4. `Redirected`: an opponent redirector with P(Follow Me or Rage Powder in its top-K action) ≥ 0.15 → "Redirected by Follow Me (Indeedee-F 35%)".
5. `KOdFirst`: one of my attackers with P(KO'd before moving) ≥ 0.25 → "Sneasler KO'd before moving 38%".
6. `FakeOutBlocked`: my Fake Out into a target with P(Inner Focus) ≥ 0.15, or into Psychic Terrain.
7. `FeintRisk`: my Protect or guard, and an opponent active with P(has Feint) ≥ 0.15 → "Feint breaks Protect (Incineroar 20%)".
8. `CritRisk`: my mon survives the top opponent joint by under 10% HP, and a crit (`isCrit: true` calc, 1/24 rate) would KO → "A crit KOs Whimsicott".

### Q7. Performance (`search.ts`, `table.ts`)
**Counts per turn** (fixture team, both sides at 2 actives):
- My joint actions: about 8 for Whimsicott × 13 for Charizard with Mega twins ≈ 100. Cap `search.maxMyJoints` 160.
- Opponent joints: about 225 per level before pruning. The top 8 per level gives at most 16 distinct joints after the union.
- Pairs: ≤ 160 × 16 = 2,560. Cap `search.maxPairs` 4,000.

**Calc calls go through one `DamageTable` per `advise` call, not one per pair.** A table entry is keyed by `att(side:idx:form)|moveId|def(side:idx)|targets|hh|fieldKey`.
- `targets` is 2 only for spread moves while both slots are occupied. Single-target moves always use 1, so `calcDamage` keys are not duplicated.
- `hh` is Helping Hand.

Entries are filled lazily on first use. Estimated upper bounds for a cold turn:
- opponent attacks: 2 attackers × ≤6 moves × 2 targets (+ my 2 bench mons, only when a switch survives) ≈ 24–48 `expectedDamage` calls. Each takes ≤12 candidates (`withTopCandidates`) × 1–2 formes → ≤1,150 calcs.
- my attacks: 2 × ≤4 moves × 2 targets × 2 (Mega) ≈ 32 calls. The defender varies only by item and ability (worst-case bulk) → about 4 distinct defenders × 2 formes → ≤260 calcs.
- outspeed: ≤ 2 × 2 × a few priority classes, with no calcs (`speedOf` memo).
- **Total ≤ about 2,500 calcs, about 105 ms cold.** A warm repeat (same state, or `observe` right after `advise`) hits the calc cache at about 1.6 µs per call.

**Reuse:**
- The opponent policy (both levels), the order cache and the resolver read the same table.
- `observe`'s decision-point policy re-runs on the same state as the last `advise`, so its calcs are cache hits.
- Across turns, `calcDamage` keys include `hpPct` and `boosts`, so a mon whose HP and boosts did not change reuses its entries.
- The 20,000-entry calc cache holds several turns of tables.

**Deterministic budget (no clock in the core):**
1. Rank my joints by a cheap pre-score: the sum over parts of the best `V` against the most likely opponent joint of the mixture. Then sort by pre-score desc, then key asc, and keep `maxMyJoints`.
2. Evaluate pairs in that order (my joints outer, opponent joints in `p` desc inner) until `maxPairs`. If the cap is hit inside a joint, drop that joint's partial EV. `stats.truncated = true` and warning `SearchTruncated`.
3. Candidates per opponent mon: `withTopCandidates(state, candidateMass 0.95, maxCandidates 12)`.
4. Opponent moves: `minOppMoveProb` 0.10, `maxOppMoves` 6. Opponent joints: `oppTopK` 8.

All caps are in `TURN_CONFIG.search`. **Profiles** (decided 2026-12-29, same pattern as M6's `PREVIEW_PROFILES`): `TURN_PROFILES` in `turn/config.ts`:

| cap | `cli` (default) | `device` |
|---|---|---|
| maxCandidates | 12 | 6 |
| maxOppMoves | 6 | 4 |
| oppTopK | 8 | 6 |
| maxMyJoints | 160 | 100 |
| maxPairs | 4000 | 1500 |
| maxUnknownBench | 3 | 2 |

`advise` and `observe` take `profile?: 'cli' | 'device'` (default `'cli'`). The profile's caps are merged first, then the explicit `config` on top, so an explicit value always wins. The `device` numbers are a guess until M9 measures ms per turn on the device; M9 changes only this table.

`SearchCaps` defaults: `{maxMyJoints: 160, maxPairs: 4000, oppTopK: 8, maxOppMoves: 6, minOppMoveProb: 0.10, candidateMass: 0.95, maxCandidates: 12, maxUnknownBench: 3, pruneFailing: true, allowAllyAttacks: false}`.

**Logging.** `SearchResult.stats = {myJoints, oppJoints, pairs, truncated, tableEntries, calcCalls, calcComputed}`. The calc numbers are deltas of `calcStats()` across the call. `calcCalls` is deterministic for an input. `calcComputed` depends on the cache, so the determinism test excludes it. The core does not print. The timing test and the M8 CLI print the stats.

**Timing test** (`test/turn/timing.test.ts`): run `advise` on each scenario fixture, cold (`clearCalcCache()`) and warm. Log ms, `calcCalls`, `calcComputed`, `pairs` and `truncated` with `console.log`. Assert only that the numbers are finite. No time gate. Target: cold < 250 ms, warm < 50 ms. Record the numbers in the step commit message.

```ts
interface SearchResult {
  top: Recommendation[];                                 // ≤ 3, ev desc then key asc
  ranked: {key: string; ev: number}[];                   // every evaluated joint (for M8 rank lookups)
  opponent: {posterior: Posterior; mode: LevelMode; byLevel: Partial<Record<Level, OppJointProb[]>>};   // top-K per level
  stats: {myJoints: number; oppJoints: number; pairs: number; truncated: boolean; tableEntries: number; calcCalls: number; calcComputed: number};
  warnings: TurnWarning[];
}
advise(state: BattleState, opts?: {profile?: 'cli' | 'device'; config?: DeepPartial<TurnConfig>; infer?: Partial<InferConfig>}): SearchResult
```
`advise` never throws on game input. With no live mon on my side, or no opponent active, it returns `top: []` and the warning `NoDecision`.

### Q8. Tests and fixtures
Test files go in `packages/vgc-core/test/turn/`. Fixtures are built in code from `test/infer/helpers.ts` (`mySets`, `mkSet`, `run`, `ev`), with a new `test/turn/helpers.ts` that adds `scenario(opp, events, opts)`. Pick concrete species and moves by probing (`lookupSpecies`, `lookupMove`, `usageFor`), then pin the names in the test, as M5 and M6 did. A JSON fixture is not needed. **Exact** = equality or an exact count. **Order** = only a ranking or inequality.

- `actions.test.ts`:
  - **exact**: target codes per class (Heat Wave → `sf`, Earthquake → `sa`, Tailwind → `side`, Trick Room → `field`, Helping Hand → `a`, Moonblast → `f0`/`f1`, Protect → `self`);
  - **exact**: a one-foe field gives one foe target; a fainted partner removes `ally` targets;
  - **exact**: no joint has two Megas or two switches to one index (two stone holders built with `mkSet`);
  - **exact**: after my Mega (form set), no `mega` twins on any mon, including a second stone holder, which stays in base forme; Choice lock → one move; Assault Vest → no status moves; Fake Out pruned at `turnsActive > 0`;
  - **exact**: `jointKey` is stable across two runs.
- `order.test.ts`:
  - **exact**: `sumUniformTail` against hand values (degenerate intervals, symmetric case = 0.5);
  - **exact**: Protect success `[1, 1/3, 1/9]` for streak 0, 1, 2;
  - **exact**: Quick Guard with no opposing actor after it blocks nothing; Unseen Fist contact move ignores Protect;
  - **exact**: Trick Room flips `before` for a pair with no tie and no priority (`before_TR = 1 − before`).
- `opponent.test.ts`:
  - **exact**: Σ π = 1 over the full list; top-K has ≤ 8 entries and Σ = 1; beginner `pSwitch = 0`;
  - **order**: beginner prefers the super-effective move more than intermediate does (higher P);
  - **order**: intermediate's P(Protect) rises when my KO threat on the mon rises;
  - **order**: intermediate puts lower P on Fake Out into Psychic Terrain than beginner does;
  - **exact**: two runs give deep-equal output.
- `resolve.test.ts` (hand-built pairs):
  - **exact**: an attack into a Protecting mon at streak 0 deals 0;
  - **exact**: a switch makes my attack hit the incoming mon with the table value;
  - **exact**: Wide Guard zeroes my spread move;
  - **order**: Follow Me moves damage from the partner to the redirector, and Snipe Shot ignores it;
  - **exact**: a flinched mon deals 0 when Fake Out has P(lands) = 1;
  - **exact**: Sucker Punch into Protect or a status move deals 0;
  - **exact**: Solar Beam without sun deals 0;
  - **order**: a faster KO lowers the KO'd mon's `dealt`.
- `levels.test.ts`:
  - **exact**: `effectiveLevels({0.4, 0.4, 0.2})` = 0.5/0.5/0;
  - **exact**: an unmodeled observation leaves the posterior unchanged;
  - **exact**: the floors hold; the sum is 1 ± 1e-9;
  - **exact**: a 0-confidence observation changes nothing;
  - **exact**: fixed mode gives a one-hot mixture.
- `search.test.ts` and scenarios:
  - **S1 forced KO.** My Sneasler and Kingambit (fixture paste) against two opponents at low HP, picked so that each of my attacks KOs either target with `koProb` = 1 and no opponent priority or Protect is likely.
    - **exact**: the top joint has two damaging moves on different foe slots, and each part's `koPct` high end is 100.
    - **order**: EV(top) > EV of any joint with a Protect.
  - **S2 Protect bait.** My mon A at low HP, outsped by both opponents, each of which OHKOs it; partner B threatens a KO.
    - **order**: with `fixed: intermediate`, the top joint has A Protect and B attack.
    - **order**: the same position with A's `protectStreak = 1` ranks that joint lower than with streak 0, and its risk note is `ProtectFail`.
  - **S3 Trick Room.** Field Trick Room with 3 turns left. My slow attacker against a fast opponent that it 2HKOs from 50%.
    - **order**: EV of attacking that opponent is higher with Trick Room than without.
    - **exact**: the resolver's `before` values flip.
  - **S4 Mega.** My Charizard in base forme with Charizardite Y, Mega unused.
    - **exact**: legal actions include `mega` twins.
    - **order**: EV(Heat Wave Mega) > EV(Heat Wave), and the field for Charizard's move shows Sun (Drought).
    - **exact**: after a `MoveUsed` naming `Charizard-Mega-Y`, no twins remain on any of my mons.
  - **S5 switch-in.** My active A faces an opponent attack that is super-effective and KOs it (koProb ≥ 0.9); my bench mon C is immune to that move type.
    - **order**: the switch A→C ranks above every joint where A stays in and attacks, when A cannot KO first.
  - **S6 posterior.** Three turns of observed opponent actions through `observe`:
    - (a) beginner-like: the highest raw-damage, super-effective move every turn, no Protect, Fake Out into Psychic Terrain;
    - (b) intermediate-like: the threatened mon Protects, both focus-fire a KO, Tailwind when slower.

    **order**: posterior(beginner) > 0.5 after (a), posterior(intermediate) > 0.5 after (b).
    **exact**: `undo` twice restores `state.levels` deep-equal to the earlier state.
    **exact**: `describeLevels` matches the format string.
  - **S7 determinism.** **exact**: `advise` twice, and again after `clearCalcCache()`, gives deep-equal results with `stats.calcComputed` removed.
  - **S8 budget cap.** **exact**: with `maxPairs: 50`, `stats.pairs ≤ 50`, `truncated` is true, the result is still deterministic, and `SearchTruncated` is warned. With the default caps on S1, `truncated` is false.
  - **S9 `worstCase` mode.** **order**: the EV of every joint is ≤ its EV in `posterior` mode.
- `timing.test.ts`: logs per scenario as in Q7, for both profiles. Not a gate.

### Q9. Risks, open questions and what M8 needs
**Risks:**
- **Independence approximation.** Pairwise order and per-attack KO events are treated as independent, and combined damage uses a uniform approximation over `[minPct, maxPct]`. Rankings can be wrong in close positions. The scenario tests check the clear cases only. M8 measures the real effect.
- **Double worst case.** The policy and the resolver both use `view: 'worst'` (opponent Megas both ways, worst-case bulk). EVs come out pessimistic. Rank, not absolute EV, is the product. `view: 'actual'` exists for comparison in M8.
- **Opponent policy on the candidate mixture.** The real opponent knows its own set and chooses for it, but the policy scores against the mixture. This is acceptable at depth 1.
- **Hand tables** (targets, accuracy, charge moves, status values) can drift from Champions. Every key must resolve in gen 0, or it is listed in a `MISSING_IN_GEN0` set that the test checks.
- **Switch classification.** Eject Button, Red Card and Emergency Exit switches before the mon moves look like voluntary switches. They are rare, and the likelihood floor and the confidence tempering limit the damage.
- **Status-move values are crude.** The engine will under-recommend support moves. M8's agreement numbers will show it.
- **Step 1 changes my Mega's speed in M5 evidence.** That is a correction. Check the M5 speed tests and the M6 plan (it reads `set.species` for `megaClash`, so it is not affected).

**Open questions (each with a recommendation):**
1. *Protect chance in Champions.* Confirmed by the user (Facts section). Also confirmed: a guard used last turn lowers the next Protect's chance (it advances the streak) but never its own. No open part remains.
2. *Accuracy values.* Gen 0 has none. Recommend a Showdown-derived table for the 60 most-used moves with accuracy < 100. Treat it as data, and flag it in `PHASE1-RESULTS.md` until Champions values are checked.
3. *Should the opponent Mega be an action?* Recommend no for Phase 1. `view: 'worst'` covers the danger. M8 can count how often replays show a delayed Mega before revisiting this.
4. *Opponent switch targets when the back is unseen.* Recommend the `unknown` placeholder with ≤3 unseen species, as above. Revisit if M8 shows the switch mass matters.
5. *KO weight 40 and the temperatures.* Recommend shipping the defaults and letting M8 fit them (KO weight by top-1 agreement, temperatures by log-likelihood of observed opponent actions per level).
6. *Where `observe` lives.* Recommend `turn/track.ts` (not `infer/step.ts`), so `infer/` never imports `turn/`.

**What M8's replay evaluation reads from the result:**
- `SearchResult.ranked` and `jointKey`, to find the rank of the winner's actual joint (top-1/top-3). M7 also exports `matchJoint(observed, joint)`, which compares a partly observed joint: missing targets match any target, and an unobserved slot matches anything.
- `SearchResult.opponent.byLevel`, and `oppPolicy(state, level)` for the full list, to compute per-level agreement and per-level log-likelihood of the opponent's real actions.
- `state.levels.history` for the posterior per turn and the final posterior per replay.
- `stats` for calc counts, pairs and truncation per turn.

## Implementation steps
Commit after each step (1, 1b, 2–10). `npm test`, `npm run typecheck` and `npm run lint` must pass. No `fs`, `process`, timers or `console` in `src/turn`. Do not push. Do not touch the Lens project.

0. **Baseline.** Run `npm test` (367 passing at `faf5ce4`), `npm run typecheck` and `npm run lint` from the repo root. Do not commit.

1. **My Mega starts in base forme; a Mega never reverts.**
   - Files: `state/reducer.ts`, `state/select.ts`, `preview/input.ts`, `test/state.test.ts`, `test/preview/*.test.ts` (one new case), a new `test/turn/mega-state.test.ts`.
   - `initBattle`: for my set whose species is a Mega forme and whose item is the matching stone (`lookupItem(item).megaStone[baseSpecies] === species`), set `form` to the base species. `species` stays as the paste lists it, so `findMon` and M6 are unchanged.
   - `withForm`: once `m.form ?? m.species` is a Mega forme, never return a non-Mega `form`. For my side, an event naming the Mega forme sets `form: undefined` (back to `species`, the Mega).
   - Add selectors `isMegaForme(name)`, `currentForme(mon)` and `megaUsed(state, side)` (any team mon whose current forme is a Mega).
   - `toMyCalcMon` keeps `mon.form ?? set.species` for species. Ability: while my mon is not in a Mega forme and the set's species is a Mega forme, use the base forme's first ability (base Kangaskhan → Early Bird, not Parental Bond); after the Mega, use the set's ability.
   - **M6 output must not change in this step.** The preview keeps scoring Mega holders as Megas (user-confirmed 2026-12-29). Step 1c changes it only for bring-4s with two or more holders. `buildPreviewState` in `preview/input.ts` clears `form` on my Mega-holder sets after `initBattle`. Without this, Charizard drops out of the third-ranked bring-4 and the top-3 scores shift, while all tests still pass.
   - Tests:
     - my Charizard has base stats before the Mega event and Mega stats after;
     - opponent Charizard keeps the Mega after switching out and back in under the name `Charizard`;
     - `megaUsed` for both sides;
     - my Mega Kangaskhan set has Early Bird before the Mega and Parental Bond after;
     - **exact**: `selectPreview` on the fixture gives the same top-3 bring-4s and scores as at `faf5ce4` (pin the values from the baseline run);
     - update the existing `state.test.ts` line that expects the paste's Mega species (it still holds for `species`; add a `form` check).
   - Rerun the M5 suites and fix any expectation that relied on the old Mega stats, with a comment.
   - Commit: `M7 step 1: my Mega sets start in base forme; Megas never revert`.

1b. **Protect streak follows the confirmed rules.**
   - Files: `events/index.ts`, `events/validate.ts`, `state/reducer.ts`, `test/state.test.ts`, `test/events.test.ts`.
   - Add `failed?: boolean` to `MoveUsed`. The validator accepts it as optional.
   - Split the reducer's `PROTECT_MOVES`: `STALL_MOVES` (the Protect family in Q2, incl. Endure) drive `protectStreak`; `GUARD_MOVES` (Wide Guard, Quick Guard) also advance the streak when they work, but their own success never depends on it. Both lists feed the streak; only `STALL_MOVES` read it for their success chance. A Wide Guard or Quick Guard whose user acts last fails and resets the streak, like a failed Protect. The same last-to-act check applies to both lists.
   - Add `protectFailed?: boolean` to `MonState` for the current turn. Set it on a `MoveUsed` of a stall move with `failed: true`. At `TurnEnded`, also set it when no `MoveUsed` from any other Pokémon, on either side, came after the Protect this turn (the user acted last). Use `state.lastAction` (set by every `MoveUsed`, cleared at `TurnEnded`): the user acted last when `lastAction` is that mon at `TurnEnded`. No new counter. An opposing status move or my partner's move after the Protect counts as acting after it.
   - At `TurnEnded`: streak + 1 when a stall or guard move was used and did not fail; 0 otherwise. Clear `protectFailed`.
   - Tests (**exact**): three successful Protects give streak 1, 2, 3; a `failed: true` Protect gives 0; a Protect followed only by my partner's move gives streak 1 (someone acted after it); a Protect that is the last move of the turn gives 0; Wide Guard on two turns gives streak 1, then 2, and the resolver still treats both Wide Guards as certain; Wide Guard then Protect gives that Protect success chance 1/3; a Wide Guard or a Quick Guard that is the last move of the turn gives 0.
   - Commit: `M7 step 1b: Protect streak resets on failure; guards advance it but ignore it`.

1c. **Preview: one Mega per bring-4 (M6 follow-up).**
   - Files: `preview/types.ts`, `preview/input.ts`, `preview/matrix.ts`, `preview/terms.ts`, `preview/rank.ts`, `preview/reason.ts`, `test/preview/{matrix,terms,rank,select,cost}.test.ts`.
   - Rule (user-confirmed 2026-12-29): only one Mega per battle, and many teams with two holders bring one. A holder that does not Mega Evolve is a base-forme mon whose item slot is spent on a stone (some, like Charizard, are rarely brought that way). The player picks which holder Mega Evolves, so the preview takes the best choice.
   - **Base rows.** When my team has two or more holders (`roles[i].megaHolder`), `PreviewState` also keeps `baseState`: the `initBattle` state as Step 1 leaves it (holders in base forme, base-forme first ability). The matrix job computes `dealt`, `taken`, `speed` and `immuneTo` for each holder against each opponent on `baseState`, after the normal cells (so `run(maxCells)` stays resumable; `cellsTotal` includes them). Store them in `PreviewMatrix.base?: {[myIdx: number]: {dealt: DealtCell[]; taken: TakenCell[]; speed: SpeedCell[]; immuneTo: string[]}}`. With zero or one holder, `base` is absent and no extra calc runs, so the fixture and the C-1 compute gate are unchanged.
   - **View.** `withBase(m, idxs)` in `terms.ts` returns a shallow copy of the matrix with the rows for `idxs` swapped for their base rows. It copies row references only.
   - **Scoring.** For a bring-4 `B` and lead `L`, let `H` be the holders in `B`. If `|H| ≤ 1` or `m.base` is absent, score as today. Otherwise score each `h` in `H` on `withBase(m, H \ {h})` and keep the best (ties: lowest index). Each `(B, L)` still gives exactly one option, so `diversify` and the option count do not change.
   - **megaClash.** When base rows were used, the dead-item cost is already in the rows, so the term is 0 for that option. When `m.base` is absent (one holder, or a caller that built the matrix without base rows), the term works as before. `megaClash(m, B)` returns 0 when `m.base` covers every holder in `B`.
   - `PreviewOption` gains `mega?: number`: the index of the holder that Mega Evolves, or `undefined` when `B` has no holder. With one holder, it is that holder. The reason line names it only when `|H| ≥ 2` ("Mega Garchomp, Kangaskhan stays base"), still within 160 chars.
   - Re-ranking with another config (`rankOptions(matrix, config)`) still makes no calc call: base rows are in the matrix.
   - Tests:
     - **exact**: the main fixture (one holder) gives the same options, scores and `calcs.computed` as after Step 1; `matrix.base` is undefined;
     - **exact**: `preview-twomega` builds base rows for indices 0 and 1, `cellsTotal` = 6·6 + 2·6, and a resumed job (`run(10)` repeatedly) gives the same matrix as one `run(Infinity)`;
     - **order**: a base-forme Kangaskhan row has lower `dealt` pressure against at least one opponent than its Mega row;
     - **exact**: every two-holder option has `contributions.megaClash === -0` and `mega` in `{0, 1}`, and its score equals the larger of the two `withBase` scores;
     - update S-3: the flat `megaClash` check now applies only to a matrix built without base rows (strip `base` from the matrix and re-rank). Keep the order check that the top 3 do not contain both holders. If it fails with base rows, report the options and scores; do not tune weights to make it pass;
     - C-1: log the two-holder `computed` next to the fixture's. The gate (≤ 3600) applies to the fixture only.
   - Commit: `M7 step 1c: preview scores one Mega per bring-4 with base rows for the other holders`.

2. **Query hooks for the search.**
   - Files: `infer/query.ts`, `state/select.ts`, `calc/damage.ts`, `calc/build.ts`, `turn/view.ts` (new), `test/turn/view.test.ts`.
   - Add `myForm?: string` to `QueryOpts` and `OutspeedOpts`: it replaces my mon's species in `toMyCalcMon`'s output.
   - Add `alliesFainted?: number` to `CalcMon`, to `monKey` in `calc/damage.ts`, and to `makePokemon` (the calc's `Pokemon` option). The calc uses it only for Supreme Overlord.
   - Last Respects: `makeMove` sets base power to 50 + 50·`alliesFainted` (cap 3 per the 4-mon team; the calc gives 50 for any n). Include it in the move part of the cache key.
   - `toMyCalcMon(mon)` sees one mon and cannot count fainted allies. Change it to `toMyCalcMon(mon, ctx?: {alliesFainted?: number})` and add `faintedCount(state, side)` in `state/select.ts`. Callers that have the state (`infer/query.ts`, the resolver) pass it; `infer/update.ts` and `infer/evidence/*` pass it where the state is in scope. `oppAttacker` sets it from the state.
   - Tests: Last Respects damage with one fainted ally is about double that with none; Supreme Overlord Kingambit damage rises with one fainted ally; the cache keys differ.
   - Add `turn/view.ts` `withTopCandidates(state, mass, max)`: a shallow copy of the state whose `inference.opp[i].candidates` keep the heaviest candidates until the cumulative weight is ≥ `mass` (at most `max`, at least 1), renormalized. Ties break by key. The input is never mutated.
   - Tests:
     - `myForm: 'Charizard-Mega-Y'` raises Heat Wave damage over base;
     - outspeed uses the Mega speed;
     - `withTopCandidates` gives weights that sum to 1, keeps the order, and leaves the input deep-equal.
   - Commit: `M7 step 2: myForm, fainted-ally damage and candidate truncation view`.

3. **Types, config and move tables.**
   - Files: `turn/types.ts`, `turn/config.ts`, `turn/movedata.ts`, `test/turn/movedata.test.ts`, `test/turn/config.test.ts`.
   - Write the tables from Q2, Q5 and Q6: `SELF_MOVES`, `SIDE_MOVES`, `FIELD_MOVES`, `ALLY_ONLY`, `ALLY_OPTIONAL`, `REDIRECT`, `GUARDS`, `SPEED_CONTROL`, `CHARGE_MOVES`, `ACCURACY`, `STATUS_VALUE`, `MEGA_WEATHER`, `FLINCH_IMMUNE` (Inner Focus), `PRIORITY_BLOCKERS` (Armor Tail, Queenly Majesty), `REDIRECT_IMMUNE` (Stalwart, Snipe Shot), `POWDER_IMMUNE` (Overcoat, Grass type), `MISSING_IN_GEN0` (`{moves, abilities, items}`, the lists in Facts), and `targetClass(move)`.
   - Write `TURN_CONFIG` with the preset table from Q3, and `withTurnConfig` (deep merge, `BadConfig` on bad numbers).
   - Tests:
     - every table key resolves in gen 0 or is in the matching `MISSING_IN_GEN0` list, and every `MISSING_IN_GEN0` name really is absent (so the list stays honest when the data changes);
     - `targetClass` for the sample moves in Q8;
     - `withTurnConfig` merges a deep partial and rejects a negative weight.
     - **exact**: `TURN_PROFILES.device` caps are applied with `profile: 'device'`; an explicit `config.search.maxPairs` beats the profile; no profile gives the `cli` caps.
   - Commit: `M7 step 3: turn types, config presets, cli/device profiles and move tables`.

4. **Legal actions.**
   - Files: `turn/actions.ts`, `test/turn/actions.test.ts`.
   - Write `legalActions`, `legalJoints`, `jointKey`, `actionLabel`, `matchJoint`.
   - Tests: the `actions.test.ts` list in Q8.
   - Commit: `M7 step 4: legal actions and joint actions`.

5. **Damage table and order.**
   - Files: `turn/table.ts`, `turn/order.ts`, `test/turn/table.test.ts`, `test/turn/order.test.ts`.
   - `DamageTable` methods:
     - `opp(i, move, myIdx, {targets, hh, field})` → `DamageSummary`;
     - `mine(j, move, oppIdx | 'unknown', {targets, hh, field, mega})`;
     - `ally(j, move, partner)`;
     - `entries` count.
   - `order.ts`: `beforeProb(ctx, oppIdx, myIdx, oppMove, myMove, myForm)` (cached), `protectSuccess(streak)`, `isGrounded(state, ref)`, `sumUniformTail(hp, a, b)`.
   - Tests:
     - table values equal direct `expectedDamage` calls;
     - a second lookup adds no `calcStats().calls`;
     - the `unknown` incoming mon is the mean over unseen species;
     - the `order.test.ts` list in Q8.
   - Commit: `M7 step 5: per-turn damage table and order helpers`.

6. **Opponent policy.**
   - Files: `turn/opponent.ts`, `test/turn/opponent.test.ts`.
   - Write the per-mon actions, `pProtect` and `pSwitch`, the move softmax, the joint terms, the full list and the top-K list.
   - Tests: the `opponent.test.ts` list in Q8.
   - Commit: `M7 step 6: opponent policy with beginner and intermediate presets`.

7. **Resolver and value.**
   - Files: `turn/resolve.ts`, `turn/value.ts`, `test/turn/resolve.test.ts`.
   - Write the Q5 rules in the stated order, `PairOutcome`, and `valueOf` with the speed-control `gain`.
   - Tests: the `resolve.test.ts` list in Q8, plus `valueOf` on a hand outcome (**exact**).
   - Commit: `M7 step 7: depth-1 pair resolver and value function`.

8. **Search, recommendations and risk notes.**
   - Files: `turn/search.ts`, `turn/risk.ts`, `turn/index.ts`, `src/index.ts`, `test/turn/search.test.ts`, `test/turn/helpers.ts`.
   - Write `advise`: the view, the table, the policies per implemented level, the pre-score, pair evaluation under the caps, the mixture by mode, the top 3 with `parts`, `koPct` and `risk`, `ranked`, and `stats`.
   - Tests: S1, S2, S3, S4, S5, S7, S8 and S9 from Q8.
   - Commit: `M7 step 8: depth-1 expectimax search and advice output`.

9. **Level posterior and `observe`.**
   - Files: `turn/levels.ts`, `turn/track.ts`, `state/types.ts` (`levels?: LevelTracker`, `import type`), `infer/step.ts` (doc comment only), `test/turn/levels.test.ts`, `test/turn/track.test.ts`.
   - Write the decision point, the observations, the likelihood with the floors and tempering, `effectiveLevels`, `describeLevels`, `observe` and `observeAll`.
   - Tests: the `levels.test.ts` list and S6.
   - Commit: `M7 step 9: opponent level posterior and observe()`.

10. **Timing test.**
    - Files: `test/turn/timing.test.ts`.
    - Log cold and warm ms, calcs, pairs and truncation per scenario. Not a gate.
    - Put the numbers in the commit message.
    - Commit: `M7 step 10: logged timing for advise() and observe()`.

11. **Parent plan update.** Not a repo commit.
    - In `~/.claude/plans/please-help-me-write-graceful-wave.md`, under M7, add `#### M7 result` with the public API, the deviations from this plan, the measured timing and calc counts, and the open questions still open.
    - Mark M7 done in the heading.

## Verification
- `npm test`: the 367 existing tests and the new `test/turn` suites pass. The upstream `it.fails` tests do not change.
- `npm run typecheck` and `npm run lint` are clean. `grep -rE "\b(fs|process|setTimeout|setInterval|Date\.now|performance|console)\b" packages/vgc-core/src/turn` finds nothing.
- The timing log shows cold `advise` under 250 ms and the calc count for each scenario. If cold time is over 250 ms, lower the `cli` `maxCandidates` to 8 and `maxOppMoves` to 5 first, and record that. The timing test also logs the `device` profile per scenario, with its calc count relative to `cli`, for M9.
- `git log` shows one commit per step (1, 1b, 1c, 2–10) on top of `faf5ce4`. Nothing is pushed.

## Status (2026-12-30)
Steps 1 to 11 are done. HEAD is `80a9667` in `~/specs/vgc helper/vgc-helper`; 566 tests pass; typecheck and lint are clean; nothing is pushed.

Added after the original step list (the plan had no ability work; the user brought it into scope):
- 10b/10c Unseen Fist and Piercing Drill at 1/4 damage through Protect, Wide Guard and Quick Guard (`d0fbcfc`).
- `data/legal-abilities.json` and `test/turn/abilities.test.ts` (`21f0a73`). The gen 0 dex lists only some ability slots, so the data comes from Showdown `pokedex.ts` at the `legal-mD.json` ref.
- 10d opponent Prankster and Gale Wings priority (`6d518e5`).
- 10e Lightning Rod, Storm Drain, Good as Gold, No Guard, Prankster against Dark (`21bdf4d`).
- 10f switch-in and Mega weather and terrain, Mega Sol (`1dd7709`).
- 10g Intimidate and the victim-ability responses (`853239f`).
- 10h Shadow Tag trapping (`10cca4b`).
- 10i Commander (`6214e2a`).
- 10j Hospitality (`80a9667`).

Still open (full list with usage weights is in the M7 result block of the parent plan): pivot moves (Parting Shot, U-turn, Volt Switch, Flip Turn), Eject items, Focus Sash, Sitrus Berry, Leftovers and other item effects, Unburden speed, Magic Bounce, Friend Guard, Sturdy beyond full HP, Mold Breaker, contact-punishing abilities, KO-triggered boosts, Dondozo +2 projection, opponent Mega Intimidate candidates. Do these in M8 only if the replay evaluation shows they change the top choice; otherwise leave them.
