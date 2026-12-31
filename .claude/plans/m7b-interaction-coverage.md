# M7b — Interaction coverage (addendum to M7)

Repo: `~/specs/vgc helper/vgc-helper`, baseline HEAD `80a9667` (M7 step 10j), 566 tests passing, not pushed. Opus wrote this plan (2026-12-30). Sonnet implements it. Do not push. One commit per step.

Parent plans: `~/.claude/plans/m7-turn-engine.md` (M7, done) and `~/.claude/plans/please-help-me-write-graceful-wave.md` (the M7 result block has the "not modelled" list this addendum starts from).

Rules carried over from M7: no `window`, `fetch`, `fs`, `process` or timers in `packages/vgc-core/src`; deterministic; never throw on game input; gen 0 calc data only at runtime; the Lens project is not touched (that is M9). Every new weight goes in `TURN_CONFIG` with a default and a comment "M8 fits this".

## Corrections (review of 2026-12-30, after A13)

**All closed by M7c (C0-C12, 2026-12-30).** The limits that remain are listed in "Handed to M8" in `m7c-fixes-and-hazards.md`.

An independent three-reviewer audit of `9915ba0..a90fdf4` found the defects below. The work to fix each one is specified in `~/.claude/plans/m7c-fixes-and-hazards.md`. Do not fix them under this plan. The C-step that closes each one is named in brackets.

1. **The weight definition in this plan is wrong for moves** [C2]. **CLOSED in `4da774d` (C2).**
   - Move shares in `usage-regmc.json` are per move slot and sum to 1 over 4 slots. The formula below gives about 1/4 of the carry rate for moves.
   - Corrected: `Σ_s usage_s × min(1, 4 × share) / Σ_s usage_s`. Items and abilities are unchanged.
   - Effect: the measured examples and counts in Facts and Open question 1 are low for moves (Parting Shot 0.054, not 0.014; U-turn 0.030, not 0.007). After the correction, 189 entities are at or above 0.005, 114 of them moves.
2. **The gate passed by reclassification** [C2, C5–C7]. **CLOSED (C2 `4da774d`, C5 `2d4a1f6`, C6 `0a4134c`, C7 `826ee95`); gate failures 0.**
   - Setup moves, recovery moves and screens are `partial` with "the effect is not valued".
   - 48 entries are `deferred` with no user decision.
   - The completeness test cannot fail, because `compose()` auto-fills missing ids.
   - With corrected weights, these are gated and unmodelled:
     - Encore and Perish Song;
     - setup moves: Calm Mind, Nasty Plot, Swords Dance, Dragon Dance, Quiver Dance, Coil, Bulk Up;
     - screens: Aurora Veil, Light Screen, Reflect;
     - Imprison and Coaching;
     - recovery: Roost, Recover, Life Dew, Strength Sap;
     - Spiky Shield contact damage and Trick.
3. **A11 items with no code** [C6, C7]: **PARTLY CLOSED.** Done in C6 `0a4134c` and C7 `826ee95`: Expanding Force, Throat Chop, Encore, Substitute, Ally Switch, Torment, sacrifice and counter moves, Sitrus two-hit shift, ability changers (later in-turn reads only), Mega Intimidate (C3b). **Still open:** semi-invulnerable turns, Commander +2.
   - Expanding Force spread;
   - Throat Chop next-turn sound block;
   - Encore within the turn;
   - Substitute, Ally Switch, Torment;
   - semi-invulnerable turns;
   - sacrifice and counter moves;
   - Sitrus two-hit shift (D4.5);
   - Commander +2;
   - ability changers;
   - opponent Mega Intimidate weighted by P(Mega).
4. **The extract script wipes flags** [C1]. **CLOSED in `f3f85a8` (C1).** `tools/extract-sim-data.ts` `overlay` replaces base `flags` with `[]` on every Champions override. 330 of 953 moves are affected. The D2 hand-table checks ran against corrupted data.
5. **Accuracy is a hand table, not data** [C1]. **CLOSED in `f3f85a8` (C1).** 134 moves differ from `sim-mechanics.json`. Rock Slide is still 0.90, against the recorded 95% decision. Weather accuracy is not modelled. Only 5 of the D2 hand tables are checked against data.
6. **Resolver bugs** [C3]: **CLOSED in `322b276` (C3a) and `c5fd9fa` (C3b).** Open follow-up: the random-bench mix does not use each bench mon's own HP, items and residuals; Eject Button still sends in the first bench mon.
   - Sash and Sturdy are missing from `koBeforeOf`, so P(acts) is wrong;
   - powder moves ignore Grass and Overcoat;
   - Wide and Quick Guard ignore flinch;
   - opponent spread moves never hit their ally;
   - Protect-when-last is missing from the resolver;
   - Upper Hand counts as an unconditional flinch;
   - Icy Wind speed value is not weighted by KO or immunity;
   - the Leech Seed heal goes to the wrong slot;
   - Throat Chop ignores Shield Dust;
   - forced switches always send in `bench[0]`.
7. **Reducer and inference bugs** [C4]: **CLOSED in `47500de` (C4).**
   - the Toxic counter survives a switch;
   - `knownItem` ignores the opponent sheet item;
   - a Rock revealed on any mon extends any field;
   - re-using a room does not turn it off;
   - Magic Room is ignored in speed and in speed inference (a Scarf candidate can be wrongly eliminated);
   - ~~Aura Break on a third mon is not wired~~ (dropped: no legal holder in Champions);
   - the opponent can be left with no move.
8. **Entry hazards are absent from the state** [C8]. **CLOSED in `bb74238` (C8).** User decision (2026-12-30): hazards are important, because they break Focus Sash and Sturdy. Hazard-move weights are undercounted, since the usage data keeps only the top 8 moves.

## Goal

1. Close every gap on the M7 "not modelled" list (pivots, items, abilities, moves, field effects).
2. Build a test-enforced **coverage registry** that lists every legal ability, every gen 0 item, every gen 0 move, every status, weather, terrain, field and side condition, and every legal species with a forme or entry mechanic. Each entry has a classification and a usage weight. A test fails when an entity has no entry, so nothing new can be missed silently.
3. Close every gap the registry finds with usage weight ≥ `GAP_GATE` (0.005: carried by at least 0.5% of Pokémon; see Weights below, and Correction 1 for moves). Gaps below the gate, and unmeasured gaps (weight 0), stay in the registry as `gap` and are listed in the report; the A3 stop reviews them.

The M7 status note said to do these only if M8's replay evaluation shows they change the top choice. The user overrode that on 2026-12-30: do them now. M8's evaluation will still measure them.

## Facts found while planning (2026-12-30)

- **Some items on the review list are already covered.**
  - Last Respects power is fed: `calc/build.ts:64` sets base power to 50 + 50·n, and the resolver and `table.ts:101` pass `alliesFainted`. The parent plan's "not checked" note on it is wrong.
  - The calc applies Life Orb's damage boost, resist berries (Shuca halves Earthquake) and Multiscale at full HP. The calc does not apply Focus Sash (expected; the resolver must) and does not report Life Orb recoil as damage to the attacker.
  - Focus Sash and Sturdy survival exist (`sashP`, `resolve.ts:183`; used at `resolve.ts:472`), but only when exactly one hit lands. Sash and Sturdy only ever work at full HP, so "beyond full HP" is not a real gap. The real gaps: multi-hit moves break Sash and Sturdy; Mold Breaker ignores Sturdy. **Bug:** `resolve.ts:185` returns 0 when `revealed.itemConsumed`, which is right for Sash but also removes Sturdy, an ability. A Sturdy mon that ate a berry loses its survival.
- **Status conditions do not affect P(acts).** The resolver's `acts` counts only flinch and KO-before. Sleep, freeze, full paralysis and confusion are ignored. An asleep opponent is scored as attacking.
- **No volatile state.** `MonState` has no Taunt, Encore, confusion, Substitute, Perish count, Leech Seed, sleep counter or Disable. There is no event for them. Taunt and Encore can only be valued as status, not applied.
- **Speed is static within a turn.** `before(X, A)` uses start-of-turn speed. Gen 9 updates speed after every action. Unburden is already applied once `itemConsumed` is set (`calc/speed.ts:31`). The gaps: a terrain seed used on entry (Sneasler: 0.345 usage, Unburden 0.872, seeds 0.33) is not marked consumed, and the opponent's unknown item is not mixed into its Unburden speed.
- **Screens.** `toFieldState` already passes Reflect, Light Screen and Aurora Veil to the calc when they are up. Setting a screen is valued at 0.
- **Field timers** store `turnsLeft` (`state/types.ts:43`) with hard-coded `DURATION` (`reducer.ts:11`: tailwind 4, the rest 5). There is no extending-item path.
- **There is no timing gate.** `test/turn/timing.test.ts` logs times and asserts only that warm equals cold. The 250 ms cold `advise` figure is a logged target (M7 plan: "No time gate").
- **Gen 0 calc move data carries some flags**: `contact`, `sound`, `bullet`, `punch`, `multihit`, `drain`, `recoil`, `priority`, `target`, `breaksProtect`, and `secondaries: true` with no detail. It has no `reflectable`, `selfSwitch`, `forceSwitch`, `heal` or secondary details. Gen 0 items are only `{id, name}` plus `megaStone`; abilities have no hooks.
- `legal-mD.json` has 88 species named `*-Mega*` (including Absol-Mega-Z), not 85.
- **Snow does no chip damage in Gen 9.** The review lists "snow chip". Check the Champions mod in A1; if it matches Gen 9, only Sandstorm chips.
- **Usage data is truncated.** `usage-regmc.json` keeps the top 8 moves, top 4 items and top 3 abilities per species (327 species, month 2026-11). An entity outside those lists gets weight 0 and the label "unmeasured".
- **Weights.** `weight(e) = Σ_s usage_s × share_{s,e} / Σ_s usage_s`. Σ usage is 6.009 (six per team), so for items and abilities the weight is the share of all Pokémon that carry the entity. **Wrong for moves** (Correction 1): move shares are per slot, so move weights need `min(1, 4 × share)`. Measured: Focus Sash 0.106, Sitrus 0.085, Leftovers 0.059, Unburden 0.051, Rocky Helmet 0.022, Parting Shot 0.014, U-turn 0.007, Magic Bounce 0.005, Taunt 0.001. Entities at or above 0.05: 8; 0.01: 75; 0.005: 130.
- Universe sizes: 380 legal species, 228 legal abilities (`data/legal-abilities.json`), 178 gen 0 items, 536 gen 0 moves.

## Design

### D1. Coverage registry

Location: `packages/vgc-core/test/turn/coverage/` (test-only; nothing ships in the bundle).

```ts
type Cover =
  | 'calc'      // damage-only, and @smogon/calc applies it (a probe test proves it for weight > 0)
  | 'handled'   // the turn engine models it; `where` names the table or function and `test` names a test
  | 'partial'   // modelled with a stated limit
  | 'gap'       // has a turn effect, not modelled
  | 'inert'     // no effect in a depth-1 doubles turn (Run Away, Pickup, Honey Gather, Illuminate)
  | 'deferred'; // a gap the user agreed to leave; needs `milestone` and `reason`
interface Entry { cover: Cover; note: string; where?: string; test?: string; milestone?: string; reason?: string }
```

Files: `abilities.ts`, `items.ts`, `moves.ts`, `conditions.ts` (statuses, volatiles, weather, terrains, field and side conditions), `species.ts` (forme and entry mechanics), `weights.ts` (usage weights), `report.ts`. The current `TURN_FLOW` table in `test/turn/abilities.test.ts` moves into `abilities.ts`; its tests keep passing.

**Category checklist for the hand pass (A2).** Each category must have its members classified with a note, not left to the classifier: pivots and forced switches; self-KO and sacrifice moves (Explosion, Self-Destruct, Memento, Final Gambit, Healing Wish, Lunar Dance); counter moves (Counter, Mirror Coat, Metal Burst); Destiny Bond, Endure, Disable, Torment, Imprison; ability changers (Skill Swap, Trace, Mummy, Wandering Spirit, Gastro Acid, Neutralizing Gas); semi-invulnerable turns (Fly, Dig, Dive, Bounce, Phantom Force: in `CHARGE_MOVES`, but not the untargetable state); priority changers (Quick Claw, Custap Berry, Quick Draw, Prankster, Gale Wings, Triage); status-dependent abilities (Guts, Quick Feet, Poison Heal, Marvel Scale); disguise abilities (Illusion, Imposter); protection items (Covert Cloak, Safety Goggles, Protective Pads, Ability Shield: some are in `MISSING_IN_GEN0`); boost-trigger items (Throat Spray, Weakness Policy, Room Service, Shell Bell); restrictions on my own actions (Choice lock, Assault Vest, Taunt, Encore, Disable, Torment, Imprison, Throat Chop); Protect variants with side effects; spread-move damage (the calc's 0.75); Tera (`teraType` exists at `state/select.ts:71`: confirm Champions has no Tera and mark it `inert`, or `gap`).

Tests (`coverage.test.ts`):
- **Completeness (exact):** every legal ability, gen 0 item and gen 0 move has exactly one entry; every name in `MISSING_IN_GEN0` has none. Conditions: `brn par psn tox slp frz`, the volatiles in D4, `Sun Rain Sand Snow`, the four terrains, `trickRoom gravity magicRoom wonderRoom`, `tailwind reflect lightScreen auroraVeil safeguard wideGuard quickGuard`.
- **Honesty:** every `handled` entry's `where` names an export that exists (checked by importing the module), and its `test` is a tag `cov:<id>`. Each referenced test has the literal text `cov:<id>` in its title (`it('cov:sitrus Sitrus heals below half', ...)`); the honesty test reads the test files as text and finds the tag, so dynamic titles elsewhere do not matter. Every name in a `movedata.ts` table has a `handled` or `partial` entry.
- **Calc probes:** every `calc` entry with weight > 0 has a probe. The probe calculates with and without the entity and expects a different result, or matches the calc's `desc()` text. A failing probe means the entry is wrong, not the calc.
- **Gate:** no `gap` entry has weight ≥ `GAP_GATE` (0.005). This test is `it.fails` until step A13, then becomes a normal test.
- **Unmeasured:** every entity with weight 0 still needs an entry. The report lists unmeasured `gap` entries in their own section, so the gate's blind spot is visible.
- The report test logs the top 30 `gap` and `partial` entries by weight (it does not fail).

`tools/coverage-report.ts` (`npm run coverage:report`, a new script in the root `package.json`) writes `COVERAGE.md` at the repo root: counts by class and cover, and every non-`calc`, non-`inert` entry sorted by weight. Commit the file at each step that changes the registry.

### D2. Mechanics data from Showdown

The gen 0 calc data lacks some move flags, all secondary details and all item and ability effects, so classification would be guesswork. A one-time tool extracts them.

- `tools/extract-sim-data.ts` reads Showdown at the `ref` in `data/legal-mD.json` (the same source `legal-abilities.json` used): `data/moves.ts`, `data/items.ts`, `data/abilities.ts`, `data/conditions.ts`, and every file in `data/mods/champions/`. The Champions mod overrides the base data.
- Output: `packages/vgc-core/data/sim-mechanics.json`, keyed by id, with only these fields:
  - moves: `flags` (contact, sound, powder, bullet, punch, reflectable, protect), `priority`, `target`, `selfSwitch`, `forceSwitch`, `secondary(ies)` (chance, status, boosts, volatileStatus), `self.boosts`, `boosts`, `status`, `volatileStatus`, `sideCondition`, `weather`, `terrain`, `pseudoWeather`, `heal`, `drain`, `recoil`, `multihit`, `breaksProtect`, `ohko`, `accuracy`;
  - items: the event hooks it defines (names only: `onResidual`, `onDamagingHit`, `onAfterBoost`, `onUpdate`, `onEat`, `onStart`…), plus `isBerry`, `fling`, `megaStone`, `boosts`;
  - abilities: hook names, plus `flags` (`breakable`, `cantsuppress`);
  - conditions: the Champions values for paralysis chance, sleep turns, freeze thaw chance, confusion self-hit chance, burn and poison chip.
- Store `ref` and `source` in the file. A test checks that `ref` equals `legal-mD.json`'s `ref`.
- The runtime does not import this file; tests and the registry use it. **Runtime rules read the gen 0 calc flags where they exist** (contact, sound, multihit, drain, recoil, priority, target). Everything else a rule needs at runtime goes into a hand table in `turn/movedata.ts` in the step that adds the rule: `SELF_SWITCH`, `FORCE_SWITCH`, `REFLECTABLE`, `HEAL_MOVES`, `SECONDARY_DROPS`, `ITEM_EFFECTS`, `ABILITY_EFFECTS` and the like. A test checks each hand table against `sim-mechanics.json`, so a table cannot drift from Showdown.
- **Champions mod first, for numbers and for behavior.** Where this plan states a mechanic (paralysis 25%, sleep 1–3 turns, confusion 1/3, burn 1/16, Sitrus 1/4, Leftovers 1/16, snow chip, Parting Shot when the drop fails, Sitrus between strikes of a multi-hit move, Eject Pack's triggers, Red Card with no bench mon, Emergency Exit and Wimp Out when the hit KOs), read the Champions mod and then the base data. Use what they say, cite the file in the test, and record any difference from this plan in the commit message.

### D3. Auto-classifier

`test/turn/coverage/classify.ts` gives each entity a **suggested** cover from `sim-mechanics.json`:
- a move with base power, no secondary, no self effect, no switch, no heal, drain or recoil, and no special flag → `calc`;
- a status move with no target effect the engine knows → `gap`;
- an item or ability with only damage hooks (`onBasePower`, `onModifyAtk`, `onModifyDamage`, `onSourceModifyDamage`, `onEffectiveness`) → `calc`;
- one with only out-of-battle or singles-irrelevant hooks → `inert`;
- anything else → `gap`.

The registry files are written from the suggestion and then corrected by hand. A test lists every entry whose hand cover differs from the suggestion and requires a `note` on it. The goal is that a reviewer can see every judgment call.

### D4. Engine infrastructure needed by the fixes

Build these first (A4–A6); later steps use them.

1. **Volatile state.** Add `MonState.volatiles?: {taunt?: number; encore?: {move: string; turns: number}; confusion?: boolean; substitute?: number; perish?: number; leechSeed?: boolean; sleepTurns?: number; disable?: string; yawn?: boolean}`. Add event `VolatileChanged {side, species, volatile, value}` with validation. The reducer counts turns down at `TurnEnded` and clears volatiles on switch-out (Perish keeps counting while the mon stays in).
2. **P(acts) from status.** `acts` multiplies in `pAct(mon)`: asleep → 0 while `sleepTurns` remains (opponent: the expected chance it wakes this turn, from the Champions sleep rule); frozen → thaw chance; paralysis → 1 − full-paralysis chance; confusion → 1 − self-hit chance (a self-hit deals the calc's confusion damage to itself; add it to `taken`/`dealt` with sign). Electric and Misty Terrain stop sleep on grounded mons; `STATUS_VALUE` for sleep checks that.
3. **Stat-stage value.** New `PairOutcome.stages: Record<SideId, [StageDelta, StageDelta]>` and `ValueWeights.stage` (HP-points per stage, per stat; defaults atk 6, spa 6, def 4, spd 4, spe 5; negative stages count the same with the opposite sign). Used by Parting Shot, Snarl, Coaching, Moxie, Beast Boost, Speed Boost, Weak Armor, Stamina, Rattled, setup moves, White Herb and Eject Pack. `stages` is an optional field, so existing `PairOutcome` literals in tests stay valid; `valueOf` treats a missing field as zero. The same applies to `eot` (D4.4). Stage changes from moves that act before a later attacker also change that attacker's damage this turn (the same mix pattern as Intimidate, `resolve.ts:385`).
4. **End-of-turn phase.** New `PairOutcome.eot: Record<SideId, [number, number]>` (HP% change, positive is healing). Value adds `w.hp × (eot.me − eot.opp)`. Effects in Showdown residual order: weather chip, Grassy heal, Leftovers and Black Sludge, Leech Seed, burn, poison and toxic, Perish. Each applies only if the mon is still in and not KO'd (weight by 1 − KO probability). Magic Guard removes chip.
5. **HP thresholds inside the turn.** A helper `thresholdHit(hp, hits, at)` gives P(the mon falls to ≤ `at`% and is not KO'd) from the same hit intervals `sumUniformTail` uses. Sitrus Berry, Berry-triggered Unburden, Emergency Exit and Wimp Out use it. For the two-hit KO case, a Sitrus that triggers between hits adds 25% to the HP the second hit must take (shift the second interval).
7. **Switch-out effects.** A mon that switches out (a switch action, a pivot, an Eject item) adds its switch-out heal to `eot` for its side: Regenerator 1/3 of max HP (capped at 100%), and Natural Cure removes its status (status value with the opposite sign). This is how a switch action gets value from Regenerator.
6. **Occupant change inside the turn.** `Actor.leaves?: {after: Actor; to: number | 'unknown'}`. A hit on that slot from an actor that moves after the leaver goes to the replacement, scored with the replacement's damage row. The weight is P(the hitter acts after the leaver). The replacement's switch-in abilities (Intimidate, weather, terrain, Hospitality) apply from that point, through the existing switch-in code, weighted the same way. The leaver takes no damage after it leaves. My replacement is part of my action (D5); the opponent's is uniform over its legal bench, or `unknown` with the existing unseen-species mean.

### D5. Pivot actions in my joint actions

- New action kind `{kind: 'move'; move; target; then?: number}` for `selfSwitch` moves (U-turn, Volt Switch, Flip Turn, Parting Shot, Chilly Reception, Shed Tail, Baton Pass). `legalActions` emits one entry per legal bench mon; `actionLabel` reads "U-turn → Incineroar". With no legal bench mon, it emits the move with no `then`.
- `jointKey` and `matchJoint` include `then`. An observed opponent pivot with an unknown replacement matches any `then`.
- Cost: a pivot with 2 bench mons replaces one option with 2 (one per target, per bench mon), on top of the existing switch options. The existing pre-score and `maxMyJoints` cap keep the pair count bounded. Cold `advise` has a logged target of 250 ms on the laptop (`cli` profile); A9 and A13 report it, and an overrun triggers the M7 fallback, not a test failure.
- The pivot does not happen when the move fails: into Protect (U-turn and Parting Shot into Protect do not switch), the user flinched or KO'd first, or Parting Shot fails to drop either stat. Expected Showdown behavior, to confirm in the Champions mod and base `partingshot`: Good as Gold (move fails), Magic Bounce (reflected), Clear Body, White Smoke and a target at −6 in both stats (no drop, so no switch); Mirror Armor (the drop is reflected, and the user still switches).

## Steps

0. **Baseline.** At `80a9667`: `npm test` (566 passing), `npm run typecheck`, `npm run lint`. Run the timing test and keep the numbers. Do not commit.

**Phase 1 — audit (finds problems; changes no engine behavior)**

A1. **Extract Showdown mechanics.** `tools/extract-sim-data.ts`, `data/sim-mechanics.json`, `test/turn/coverage/simdata.test.ts` (ref matches; every gen 0 move and item and every legal ability is present, or is in `MISSING_IN_GEN0`). Fetch with the tool's own Node `fetch` from `raw.githubusercontent.com/smogon/pokemon-showdown/<ref>/...` (public source; the earlier `legal-abilities.json` used the same). Commit: `M7b A1: Showdown mechanics data at the legal-mD ref`.

A2. **Registry, classifier, weights, report.** D1 and D3 in full. Move `TURN_FLOW`. Write every entry from the classifier, then correct by hand: go entity by entity, in weight order, and read the Showdown hook code for anything the classifier marked `gap` or that has weight > 0. Expect about 940 entries. Work through the category checklist in D1. Add the `coverage:report` script to the root `package.json`. The gate test is `it.fails`. Commit `COVERAGE.md`. Commit: `M7b A2: coverage registry for abilities, items, moves, conditions and species`.

A3. **Calc probes and species loop.**
   - Probes for every `calc` entry with weight > 0 (D1). Where a probe fails, the entry becomes `gap` with a note.
   - Species loop: for each of the 380 legal species, check that every ability (legal slots), every usage move and every usage item has an entry, and that the species is in `species.ts` if it has a forme change, an entry effect or a signature mechanic. Known list to start from: the 88 `*-Mega*` species in `legal-mD.json` (including Absol-Mega-Z), Aegislash, Morpeko, Mimikyu, Castform, Tatsugiri and Dondozo, Basculegion, Indeedee, Palafin, Rotom formes, Ogerpon. Add whatever the loop finds; drop any that are not legal.
   - **Stop and report** after this step: post the top 30 `gap` entries by weight, every gap with weight ≥ `GAP_GATE` that steps A4–A12 do not already cover, and the unmeasured `gap` entries in the D1 checklist categories. The user decides whether each new one becomes a step here or `deferred`. Update this plan with the decision before A4.
   - Commit: `M7b A3: calc probes and the legal-species loop` (`2cf824c`).
   - **A3 decision (user, 2026-12-30):** every gap at or above the gate joins a step (see the added lines in A5, A10, A11). Rock Slide is 20% flinch at 95% accuracy in the Champions mod (data confirms). Entities that are absent from Champions were removed from A7, A9, A10 and A11. Speed abilities in `calc/speed.ts` are trimmed from A8.

**Phase 2 — infrastructure (D4)**

A4. **Volatile state and status-aware P(acts).** D4.1 and D4.2. Files: `events/index.ts`, `events/validate.ts`, `state/types.ts`, `state/reducer.ts`, `turn/resolve.ts`. Also `turn/actions.ts` and `turn/opponent.ts`: Taunt removes status moves, Encore locks to the encored move, Disable removes the disabled move, for my legal actions and for the opponent policy (Choice lock and Assault Vest already filter at `actions.ts:36` and `:94`). Tests (**exact**): an asleep opponent with 2 sleep turns left deals 0; a paralysed mon acts with the Champions chance; a confused mon's self-hit is counted; volatiles clear on switch-out; Perish counts down; a Taunted mon of mine has no status-move actions. Fix the Sturdy bug: `sashP` (`resolve.ts:185`) skips only the Sash part when the item is consumed and keeps Sturdy (test: a Sturdy mon with a consumed berry survives at full HP). Commit: `M7b A4: volatile state, status-aware P(acts), action restrictions, Sturdy after item use`.

A5. **Stage value and end-of-turn phase.** D4.3, D4.4 and D4.7. Files: `turn/resolve.ts`, `turn/value.ts`, `turn/types.ts`, `turn/config.ts`, `turn/movedata.ts` (`EOT_ITEMS`, `CHIP_IMMUNE`, `SECONDARY_DROPS`), `turn/risk.ts` and `turn/search.ts` if they read `PairOutcome` fields. Regenerator and Natural Cure on switch-out are in this step. Also in this step (A3 decision): self stage drops from the move table (Close Combat, Draco Meteor, Overheat, Make It Rain, Armor Cannon, Leaf Storm and similar: value the −stages, and Clear Body, White Smoke and Contrary respond), recoil moves (Flare Blitz, Wood Hammer, Wave Crash, Brave Bird, Volt Tackle, Head Smash, Double-Edge; Rock Head and Magic Guard cancel), drain moves (Matcha Gotcha, Leech Life, Giga Drain, Draining Kiss). Effects in this step: Leftovers, Grassy Terrain heal, Sandstorm chip (and Snow if the Champions mod chips), burn, poison, toxic, Leech Seed, Life Orb recoil (10% per attack that lands; `eot` is the wrong slot for it, so add it to `taken`/`dealt` at the time of the hit), recoil and drain from the calc result. Tests (**exact** on a hand outcome; **order** in a scenario: Leftovers raises the value of staying in). Commit: `M7b A5: stage value and end-of-turn HP effects`.

A6. **HP thresholds and occupant change.** D4.5 and D4.6, with no new actions yet. Tests: `thresholdHit` against brute force over the damage rolls (**exact** within 1e-9); a hand-built `leaves` actor redirects later hits to the replacement and applies the replacement's Intimidate to later attackers only. Commit: `M7b A6: HP-threshold helper and mid-turn occupant change`.

**Phase 3 — the gaps (in usage-weight order)**

A7. **Items, tier 1.** Focus Sash (multi-hit moves break it; spread plus single counts as two hits, already), Sitrus Berry (D4.5), White Herb (removes negative stages after the move or Intimidate that caused them: Close Combat, Draco Meteor, Overheat, Intimidate), Mental Herb (cures Taunt and Encore once), Rocky Helmet (1/6 to a contact attacker), Weakness Policy, Lum and Chesto Berry (cure on status), terrain seeds (+1 Def or SpD on terrain at entry, and they trigger Unburden). For the opponent, every item effect is weighted by `itemProbs`. Tests: one **exact** case per item. Commit: `M7b A7: tier-1 item effects`.

A8. **Speed changes.** Unburden (`calc/speed.ts:31` already doubles speed once `itemConsumed` is set; add: a terrain seed on entry marks the item consumed; the opponent's Unburden speed mixes over P(item consumed) from `itemProbs`; a Sitrus or White Herb used this turn speeds up only the holder's later actions, which at depth 1 is none, so count it as stage value for next turn), Speed Boost (+1 at end of turn, stage value), Rattled (+1 Speed when hit by Bug, Dark or Ghost, or Intimidated: widen `INTIMIDATE_RESPONSE`'s type to `{atk: number; spa?: number; spe?: number}` and add Rattled), Weak Armor, Stamina, the weather speed abilities (already in `calc/speed.ts`; only the in-turn weather change is new) (check that `outspeedProb` uses the post-switch-in field the resolver already computes in step 10f). Tests: Sneasler with a Psychic Seed on Psychic Terrain outspeeds a mon it lost to before (**order**). Commit: `M7b A8: in-turn and next-turn speed changes`.

A9. **Pivots and forced switches.** D5. Moves: U-turn, Volt Switch, Flip Turn, Parting Shot (−1 Atk and SpA on the target, a stage change applied to that target's later attack this turn), Chilly Reception (Snow, then switch), Shed Tail, Baton Pass. Items and abilities: Eject Button (holder hit → switches out), Red Card (attacker forced out, random bench), Emergency Exit and Wimp Out (D4.5 at 50%). Forced switches: Roar, Whirlwind, Dragon Tail, Circle Throw. Opponent pivot moves come from `moveProbs` as usual; their replacement follows D4.6. Tests:
   - my U-turn before a KO-threat attack moves the damage to the replacement (**exact** on a hand outcome);
   - Parting Shot into Good as Gold neither drops nor switches; into Protect it does not switch;
   - Eject Button on a hit opponent brings the expected bench mon's Intimidate to my later attacker;
   - joint count with pivots stays under `maxMyJoints`, and cold `advise` is logged against the 250 ms target.
   Hand tables: `SELF_SWITCH`, `FORCE_SWITCH`.
   Commit: `M7b A9: pivot moves, Eject items, forced switches`.

A10. **Abilities.** Magic Bounce (reflectable status moves go back to the user's side: Taunt, Encore, Thunder Wave, Spore, Parting Shot, Will-O-Wisp, Yawn), Friend Guard (set the calc's Friend Guard flag on the partner's side; for the opponent, weight by `abilityProbs`), Mold Breaker (ignores `breakable` abilities: Good as Gold, Lightning Rod, Storm Drain draws, Armor Tail, Queenly Majesty, Sturdy, Inner Focus, Magic Bounce, Friend Guard; damage abilities are already handled by the calc), Moxie (stage value on a KO, weighted by the KO probability), Rough Skin (1/8 to a contact attacker), Flame Body, Static, Poison Point and Effect Spore (30% status on contact, as status value), Regenerator and Natural Cure (done in A5 via D4.7; add their registry tests here), Soundproof (sound moves fail; probe the calc first), opponent Mega Intimidate candidates (a non-Mega opponent whose Mega forme has Intimidate: count the Mega-turn drop with P(Mega this turn)), Commander projection (Dondozo gets +2 in every stat the turn Tatsugiri enters next to it). Also the ability changers (Trace, Mummy, Wandering Spirit, Gastro Acid: they change which ability the later rules read) and any ability A3 adds. Also (A3 decision): Armor Tail and Queenly Majesty must cancel the blocked priority move's damage, not only the Fake Out flinch (today the resolver still counts it); Fairy Aura and Dark Aura (probe the calc first; if it already applies them, reclassify as `calc`). Hand table: `REFLECTABLE` for Magic Bounce. Tests: one per ability, **exact** where the outcome is hand-computable. Commit: `M7b A10: turn-effect abilities`.

A11. **Moves.**
   - In-turn: Taunt and Encore applied before the target acts cancel its status move or lock it into its last move (P by order); Throat Chop stops sound moves; Snarl, Struggle Bug, Lunge, Trop Kick, Breaking Swipe, Icy Wind (already speed) and similar secondary drops change later damage this turn (D4.3); Knock Off removes the item (value = the item's worth, at depth 1 the end-of-turn and berry effects it denies); Brick Break and Psychic Fangs remove screens before the hit; Grassy Glide has +1 priority on Grassy Terrain (`movePriority` must read the terrain the resolver computed); Expanding Force becomes a spread move on Psychic Terrain (check that the calc handles power and the resolver handles targets); Feint breaks Protect and the guards (it replaces the `FeintRisk` note's guess with a real rule); Spiky Shield, Baneful Bunker and King's Shield punish contact; Ally Switch swaps slots (P by order; single-target moves after it hit the other mon).
   - Value only (depth 1): screens set this turn reduce later hits this turn (set the calc flag for hits after the setter) and add `ValueWeights.screen` × the expected incoming damage of one turn; Perish Song (value per mon that will faint, weighted by whether it can switch: trapped mons count fully); Coaching and setup moves (D4.3); recovery moves (Recover, Roost, Slack Off, Wish next turn, Pollen Puff on the ally, Life Dew) as HP; Yawn (sleep next turn as status value); Substitute (blocks status and most damage up to its HP; value as HP).
   - Restrictions on my own actions from moves: Throat Chop (no sound moves next turn), Imprison, Torment.
   - Sacrifice and counter moves: Explosion and Self-Destruct (the user faints: count it in `koMe`/`koOpp`), Memento (−2 Atk and SpA on the target, user faints), Final Gambit, Healing Wish (value of the full heal for the replacement), Counter, Mirror Coat and Metal Burst (damage from the hits the user takes before it acts), Destiny Bond.
   - Semi-invulnerable turn: a mon using Fly, Dig, Dive, Bounce or Phantom Force on its first turn cannot be hit by later moves this turn (Earthquake hits Dig, Surf hits Dive, Feint and protection-breakers per Showdown).
   - Secondary effects (A3 decision): flinch secondaries (Rock Slide and Iron Head at 20%, Bite and similar: P(target flinches) by order, and Inner Focus and Shield Dust respond), Zap Cannon (100% paralysis at 50% accuracy: status value times P(hit)), Dire Claw (30% poison, paralysis or sleep), Dark Pulse and Snarl-type chances, `MINOR_CHANCE` stays 30 for non-flinch effects. Tests per move family. Commit: `M7b A11: in-turn move effects and depth-1 values`.

A12. **Weather, terrain and field timers.** The state has `turnsLeft` with hard-coded `DURATION` (`reducer.ts:11`). Add the extending items: Heat Rock, Damp Rock, Smooth Rock, Icy Rock (weather 8 turns), Terrain Extender (terrain 8), Light Clay (screens 8), where they are in gen 0 (else `MISSING_IN_GEN0`): the reducer reads the setter's known or revealed item when the field starts. Value of a field that ends this turn is 0 next turn: the speed-control and weather terms use `turnsLeft`. Gravity (grounds everything: removes Levitate and Flying immunity for the calc and the Psychic Terrain check), Magic Room (items off) and Wonder Room (Def and SpD swap): the calc's `Field` has `isGravity`, `isMagicRoom` and `isWonderRoom`, but `calc/build.ts` passes only Friend Guard (`build.ts:75`). Add them to `FieldState`, `toFieldState` and `calc/build.ts`, with probes. Files add `state/select.ts`, `state/reducer.ts`, `calc/build.ts`, `calc/types.ts`. Tests: a Tailwind with 1 turn left is worth less than a new one (**order**). Commit: `M7b A12: field timers, Gravity, Magic Room and Wonder Room`.

A13. **Gate and report.** Turn the gate test into a normal test: no `gap` with weight ≥ `GAP_GATE`. Regenerate `COVERAGE.md`. Rerun the timing test; record cold and warm ms and calc counts against the step 0 numbers. If cold `advise` is over the 250 ms target, apply the M7 fallback (lower `cli` `maxCandidates` to 8 and `maxOppMoves` to 5) and record it. Commit: `M7b A13: coverage gate on, report and timing`.

A14. **Plan updates** (not a repo commit; Verification counts commits A1–A13 only). In the parent plan's M7 result block, replace the "not modelled" list with a pointer to `COVERAGE.md` and the remaining `gap` and `deferred` entries above weight 0.01. Correct the Last Respects note. Append a "Status" section to this file.

## Tests: conventions

- **Exact** = equality or an exact count. **Order** = only a ranking or inequality. As in M7.
- Every test the registry points to carries a literal `cov:<id>` tag in its title (D1). Each rule gets a resolver-level test on a hand-built pair (`resolvePair` by path) and, for the high-weight ones (Sash, Sitrus, Unburden, pivots), one `advise`-level scenario that shows the top choice changes.
- Every new test that depends on a Champions-specific value cites the Showdown file and ref in a comment.

## Risks

- **Pair count from pivots.** Mitigation: pre-score and `maxMyJoints`; the timing test after A9 and A13.
- **The value scale grows.** Stage, screen and end-of-turn terms add new weights with guessed defaults. They can swamp HP and KO terms. Mitigation: each default is set so one typical effect is worth less than a 20% HP hit; M8 fits them. Record each default's reason in a comment.
- **Probability independence.** P(acts), thresholds and occupant change multiply probabilities that are not independent. Same approximation as M7; M8 measures it.
- **Registry drift.** When the data month or the calc changes, entries can go stale. The completeness and probe tests catch new names and calc changes; the report shows weight changes.
- **Scope.** About 940 registry entries and more than 80 rules. If A3 finds many more gaps above the gate, stop and ask the user before growing Phase 3.
- **Hand tables drift from Showdown.** Each runtime hand table has a test against `sim-mechanics.json` (D2).

## Open questions for the user

1. `GAP_GATE` = 0.005 (130 measured entities at or above it; Parting Shot and U-turn are above, Magic Bounce at 0.0049 just below, though A10 covers it anyway). Raise it to 0.01 (75 entities) for less work?
2. Should Phase 3 wait for M8's replay evaluation (to measure which gaps change the top choice), or run now as decided? This plan runs it now.

## Verification

- `npm test`: the 566 existing tests and the new suites pass; the gate test is a normal passing test after A13.
- `npm run typecheck` and `npm run lint` are clean. The `grep` for `fs|process|setTimeout|setInterval|Date.now|performance|console` in `packages/vgc-core/src/turn` finds nothing.
- `npm run coverage:report` writes `COVERAGE.md` with no `gap` at or above the gate.
- Cold `advise` logged against step 0, with the 250 ms target on the laptop (`cli` profile). An overrun is reported with the fallback applied; it is not a test failure.
- `git log` shows one commit per step (A1–A13) on top of `80a9667`. Nothing is pushed.

## Status (2026-12-30)

All steps A1-A13 are committed locally in `vgc-helper` on top of `80a9667`. Nothing is pushed and no PR is open.

| step | commit |
|---|---|
| A1 Showdown mechanics data | `9915ba0` |
| A2 coverage registry | `26b5985` |
| A3 calc probes, species loop | `2cf824c` |
| A4 volatile state, status-aware P(acts) | `fa6fccb` |
| A5 stage value, end-of-turn effects | `bc89822` |
| A6 HP thresholds, occupant change | `c72a823` |
| A7 items | `861a48d` |
| A8 speed changes | `cbae54f` |
| A9 pivots, forced switches | `085dfbc` |
| A10 abilities | `6d2b20b` |
| A11 moves | `6ff47d4` |
| A12 field timers, Gravity, Magic Room, Wonder Room | `8c436bc` |
| A13 gate on, report, timing | `a90fdf4` |

- Registry and weights: `COVERAGE.md` (`npm run coverage:report`). The gate test passes: no `gap` at or above 0.005. 712 tests pass; typecheck and lint are clean.
- Timing (cli profile, cold advise, target 250 ms, logged): before the fallback 363 ms (no Mega) and 466 ms (Mega available). The M7 fallback is applied: cli `maxCandidates` 12 -> 8 and `maxOppMoves` 6 -> 5 (also the `TURN_CONFIG.search` defaults). After: cold 183-255 ms, 167-195 ms, Trick Room 80-84 ms; warm 102-203 ms; calcs 405 / 481 / 441. Device profile cold 68-79 ms. A pivot-heavy team is 230-346 ms cold. Run-to-run noise is large.
- Decisions: Rock Slide is 20% flinch at 95% accuracy. Entities absent from Champions regulation M-D were dropped from the registry (Covert Cloak is one). Toxic Debris is deferred: it needs hazards in the state, and its weight (0.0050) is just under the gate.
- Known limits (all stated in the registry notes): the order of two mons of one side is a 50/50 split; a pivot chance ignores being KO'd before the move; my replacement after a forced exit is the first legal bench mon, the opponent's is unknown; Magic Bounce covers only moves in `STATUS_VALUE`; Sitrus between two hits is not re-evaluated; Choice Scarf speed is not removed by Magic Room; Encore is not applied inside the turn; an item revealed more than one turn after a field started cannot lengthen it.
- New weights live in `TURN_CONFIG` with the comment that M8 fits them (`stage`, `cure`, `itemLoss`).
- Not done here: the Lens project in `Default/` (M9).
