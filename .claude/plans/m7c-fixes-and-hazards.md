# M7c: review fixes, honest coverage gate, missing move effects, entry hazards

**DONE (2026-12-30, after C12).** See "Status (after C12)" at the end of this file.

Repo: `~/specs/vgc helper/vgc-helper`, baseline HEAD `a90fdf4` (M7b A13), 712 tests passing, typecheck and lint clean, not pushed. Opus wrote this plan on 2026-12-30 from a three-reviewer audit of M7 and M7b. Sonnet implements it. Do not push. Make one commit per step.

Parent plans:
- `~/.claude/plans/m7-turn-engine.md` (M7);
- `~/.claude/plans/m7b-interaction-coverage.md` (M7b). Its "Corrections" section lists the M7b defects; this plan holds the work.

Rules carried over from M7 and M7b:
- In `packages/vgc-core/src`: no `window`, `fetch`, `fs`, `process` or timers.
- Deterministic. Never throw on game input.
- At runtime, use gen 0 calc data plus the committed `data/*.json` files only.
- Do not touch the Lens project (that is M9).
- Every new weight goes in `TURN_CONFIG` with a default and the comment "M8 fits this".
- Every test the registry points to carries a literal `cov:<id>` tag in its title.
- For mechanics, the Champions mod at the pinned ref comes first. Showdown base comes second.

## Goal

1. Fix the defects the review confirmed, in the data, the resolver and the reducer (C1, C3, C4).
2. Make the coverage gate honest:
   - correct move weights;
   - a `partial` that values nothing counts as a gap;
   - `deferred` needs a recorded user decision;
   - the completeness test can fail (C2).
3. Model the move effects M7b A11 left out. With corrected weights, these are at or above the gate (C5–C7).
4. Add entry hazards to the state, the resolver and the value function (C8). This is a user decision (2026-12-30), whatever the weights say: hazards break Focus Sash and Sturdy, and Sash is the most-carried item (0.106).

## Facts (checked 2026-12-30 at `a90fdf4`)

**Data and weights**
- **Flags are wiped in the extracted data.**
  - Where: `tools/extract-sim-data.ts:155-161` (`overlay`) does `{...base, ...over}`.
  - Cause: `parseMove` and `parseAbility` always return `flags: []`, so every Champions `inherit: true` override drops the base flags.
  - Effect: 330 of 953 moves in `data/sim-mechanics.json` have `flags: []`. Moonblast, Tackle and Flame Wheel lose `protect`, `contact` and `defrost`. Ice Beam is intact.
- **Move weights are slot shares.**
  - `tools/data-build/usage.ts:25-29` normalises each species' move list to sum 1 over its 4 slots. Sneasler: Close Combat 0.249; the top 8 moves sum to 0.97.
  - `weights.ts` therefore gives about 1/4 of the carry rate for moves. Items and abilities are one per mon and are correct.
  - Corrected move weight: `Σ_s usage_s × min(1, 4 × share_{s,e}) / Σ_s usage_s`.
  - After the correction, 189 entities are at or above 0.005 (114 of them moves), against 130 before.
- **The accuracy table is wrong.**
  - `turn/movedata.ts:55` `ACCURACY` is hand-written. `accuracyOf` defaults to 1.
  - It disagrees with `sim-mechanics.json` for 134 moves. Missing, and so 100%: Draco Meteor 90, Blizzard 70, Rock Tomb 95, Make It Rain 95, Dragon Tail 90, Poltergeist 90, High Horsepower 95, Fly 95.
  - Rock Slide is 0.90. The M7b Status records the decision "Rock Slide is 95% accuracy", and the data says 95.
  - Weather accuracy is not modelled: Thunder and Hurricane always miss 30% of the time; Blizzard misses in snow.

**Resolver**
- **Sash and Sturdy are missing from the KO-before-acting check.** `resolve.ts:750-767` (`koBeforeOf`) does not apply the Sash or Sturdy gate. The gate is applied only to the totals at `:814`. Probe: a full-HP Focus Sash Gardevoir against Garchomp Earthquake has `koMe` 0, but `koBefore` stays 0.0687, so its P(acts) is cut. `items.test.ts:22-31` asserts only `koMe`.
- **Powder moves ignore immunity.** Grass types and Overcoat are not immune to them: `POWDER_IMMUNE` is used only for the Rage Powder redirect (`resolve.ts:408`), and `STATUS_IMMUNE.sleep` is `[]`. Sleep Powder scores the same against Rillaboom as against Incineroar.

**Reducer**
- **The Toxic counter survives a switch** (`reducer.ts:38`). Showdown's `tox.onSwitchIn` resets the stage.
- **`knownItem` ignores the opponent sheet item** (`reducer.ts:15-18`). It reads only `revealed.item`, although `ItemRevealed` treats `sheet.item` as known.

**Coverage registry**
- **The gate is narrow.**
  - It fails only on `cover === 'gap'`.
  - 48 entries were moved to `deferred` (`M8+`, "weight below the 0.005 gate") with no user decision.
  - Setup moves, recovery moves and screens are `partial` with the note "the effect is not valued".
  - `compose()` (`test/turn/coverage/build.ts`) fills any missing id with an auto entry, so the completeness test cannot fail.
- **Gated entries that are `gap`, `deferred` or value nothing, by corrected weight:**
  - Encore 0.031 (not applied within the turn);
  - Calm Mind 0.030; Nasty Plot 0.025; Swords Dance 0.023;
  - Perish Song 0.013;
  - Aurora Veil 0.012; Light Screen 0.011;
  - Dragon Dance 0.011; Imprison 0.010; Roost 0.010;
  - Reflect 0.009; Spiky Shield 0.009 (no contact damage);
  - Coaching 0.007; Quiver Dance 0.007; Coil 0.007;
  - Life Dew 0.007;
  - Bulk Up 0.006; Recover 0.005; Strength Sap 0.005;
  - Trick 0.005.
- **Partial with a limit stated:**
  - Hurricane 0.029: the 30% confusion is ignored, and the note says "below 30%", which is wrong;
  - Sitrus Berry 0.085: no two-hit shift;
  - Expanding Force 0.040: no spread on Psychic Terrain, filed as `calc(auto)`;
  - Throat Chop 0.022: no next-turn sound block.
- **Notes that may be stale:** "status effect itself is not applied (no P(acts) change)" on Sleep Powder, Hypnosis, Will-O-Wisp and Encore. A4 added status-aware P(acts), so check each.

**Hazards**
- No hazard exists in `SideFieldState` or `FieldKind`.
- Stealth Rock, Spikes, Toxic Spikes, Sticky Web, Rapid Spin, Defog, Court Change, Mortal Spin, Tidy Up, Ceaseless Edge, Stone Axe and Air Balloon are all in gen 0.
- Heavy-Duty Boots is not in gen 0.
- Usage weights for hazard moves are about 0 or unmeasured. The usage file keeps only the top 8 moves per species, so hazard moves are undercounted.
- Toxic Debris is 0.0050, `deferred`.

**Not confirmed**
- Spore, Lovely Kiss, Spotlight, Obstruct, Silk Trap and Burning Bulwark are missing from gen 0. The M7b reviewer found no legal species using them (weight 0).
- Silk Trap and Burning Bulwark are `Past` in the Champions mod.

## Steps

### C0. Baseline and Champions mechanics check (no code change; record in this file)

1. Record the test count and the cold and warm `advise` ms (cli and device profiles, same scenarios as M7b A13).
2. Read the Champions mod at the pinned ref (`legal-mD.json` `ref`; `data/mods/champions/` in `smogon/pokemon-showdown`) and Showdown base. Record each answer here, with the file and line it comes from:
   - Accuracy:
     - Rock Slide accuracy;
     - Thunder, Hurricane and Blizzard weather accuracy.
   - Status and volatiles:
     - the Toxic stage reset on switch-in;
     - freeze duration and thaw;
     - Taunt duration, and whether it gains a turn when the target already moved;
     - Encore duration.
   - Powder and immunities:
     - powder immunity: Grass, Overcoat, Safety Goggles (`Past`);
     - which Champions legal species can learn Spore, Lovely Kiss and Spotlight.
   - Hazards:
     - Stealth Rock, Spikes, Toxic Spikes and Sticky Web: damage, layers, grounding, and Toxic Spikes absorption;
     - Rapid Spin, Mortal Spin, Defog, Tidy Up and Court Change: what each clears or swaps, and Defog's effect on screens and terrain;
     - Ceaseless Edge, Stone Axe and Toxic Debris: when each sets its hazard;
     - whether any item blocks hazards in Champions (Heavy-Duty Boots is not in gen 0).
3. **Stop and report** if any answer differs from what C1–C8 assume. Update this plan before C1.

No commit.

### C1. Data fixes: flags, accuracy, hand-table checks

- **Flags.**
  - `overlay` keeps each base field unless the override declares it. Track which keys the override body sets, and override only those. `flags` is overridden only when the body has a `flags:` block.
  - Apply the same fix to every field that the parsers always set.
  - Regenerate `data/sim-mechanics.json` and commit it.
  - Tests:
    - Moonblast has `protect` and `mirror`;
    - Tackle has `contact`;
    - Flame Wheel has `defrost`;
    - no move with a base entry ends with fewer flags than its base unless the Champions body has a `flags:` block. This is a generic loop over every overridden move.
- **Accuracy from data.**
  - Delete the hand `ACCURACY` table.
  - Build a runtime `ACCURACY` table from `sim-mechanics.json`. Champions values come first.
  - Generate it into a small committed TS module (`turn/accuracy.gen.ts`), written by `npm run extract:sim`, so `src` stays free of the 950-entry JSON at runtime. Keep the `accuracyOf(move, field?)` signature.
  - `true` accuracy, and No Guard, return 1.
  - Weather:
    - Thunder and Hurricane: 1 in rain, 0.5 in sun;
    - Blizzard: 1 in snow;
    - Utility Umbrella if it is legal (C0).
  - Tests:
    - every legal move's accuracy equals the data, in a loop;
    - Rock Slide equals the C0 value;
    - the three weather cases are exact.
  - Move the `cov:accuracy` registry entries onto the generated table.
- **Hand tables checked against data.**
  - Add tests for `SELF_SWITCH`, `FORCE_SWITCH`, `RECOIL`, `DRAIN` and `SELF_STAGE` against `sim-mechanics.json`, in the same form as the existing `REFLECTABLE` test.
  - Add Revival Blessing to `SELF_SWITCH`, or record why it is excluded.
  - After the flag fix, rerun `REFLECTABLE`, `BREAKABLE_READ`, `SECONDARY`, `BREAKS_PROTECT` and `SCREEN_BREAKERS`, and fix any new mismatch.

Commit: `M7c C1: keep base flags under Champions overrides, accuracy from data, hand-table checks`.

### C2. Honest coverage gate

- **Weights.**
  - `weights('move')` uses `min(1, 4 × share)` per species (Facts).
  - Rewrite the doc comment, and the header line in `buildReport`, to state the definition for each kind.
  - Test: Sneasler Close Combat carry ≈ 0.996 × Sneasler usage share. The move weights sum to about 4 × 0.86.
- **`partial` must value something.**
  - New rule in `coverage.test.ts`: a `partial` entry needs a `where` that names a real export and a `test` tag that exists, and its note must state the limit.
  - A gated `partial` whose note says the effect "is not valued" or "is not applied" fails the gate.
  - Fix the stale status-move notes (Facts) to say what is applied now.
- **`deferred` needs a decision.**
  - Add `Entry.agreed?: string` (date and source, for example `2026-12-30 user: hazards later`).
  - A `deferred` entry without `agreed` counts as `gap` in the gate.
  - Revert the 48 boilerplate `deferred` entries to `gap`, keeping their notes. Their milestone moves to the C-step that closes them, or `M8+` with a note.
- **Completeness can fail.**
  - Commit `test/turn/coverage/auto-ids.json`: the sorted ids per kind that are allowed to be auto entries today.
  - `compose()` still fills them in. A test fails when an id is auto-filled but not in that file, so a new calc name breaks the build until someone adds an entry.
- **Shared tags.**
  - For every gated entry whose `test` tag is shared by more than one entry, at least one test with that tag must name the entity's id in its title or in a `covers: [...]` list read by the tag test.
  - Add the missing per-entity cases:
    - Grassy Surge, Electric Surge, Drizzle, Sand Stream and Snow Warning (field setter);
    - Competitive (Intimidate response);
    - Storm Drain (draw);
    - Iron Ball (speed item);
    - Chlorophyll, Sand Rush, Slush Rush and Surge Surfer (speed abilities).
- **D3 differs-from-classifier.** This becomes a real assertion: every hand entry whose cover differs from the classifier has a note of at least 20 characters.
- The gate test is `it.fails` from here until C9.
- Regenerate `COVERAGE.md`.

Commit: `M7c C2: carry-rate move weights, partial and deferred rules, failing completeness test`.

### C3. Resolver fixes

1. **Sash and Sturdy before acting.**
   - `koBeforeOf` applies the same gate as the totals: a single hit (`hits.length === 1`, not multi-hit), the holder at 100% HP, and `sashP` for the holder.
   - Factor the gate into one helper that both call sites use.
   - Tests:
     - for a full-HP Sash holder against one OHKO hit, `koBefore` is exactly 0 and P(acts) is unchanged;
     - for a spread hit plus a single hit, the gate does not apply;
     - the opponent Sash case weights by `itemProbs`.
2. **Powder.**
   - Moves with the `powder` flag (from data after C1) fail against Grass types, Overcoat, and Safety Goggles if C0 finds it legal. This covers Sleep Powder, Stun Spore, Spore if added, and Rage Powder (already handled). Pollen Puff is not a powder move.
   - Apply this in `landsCore` and in the status-value loop.
   - Tests: Sleep Powder into Rillaboom gives status value 0, and into Incineroar it is unchanged.
3. **Guards and flinch.**
   - Wide Guard and Quick Guard (+3) count as working only if their user acts. Weight by the user's P(acts), which includes Fake Out flinch from a faster +3 user.
   - Test: Fake Out from a faster foe into the guard user.
4. **Opponent spread moves hit their own ally.** Earthquake, Surf and Discharge from side `opp` add the ally hit to the opponent's outcome, the same as for `me` (`resolve.ts:389`).
   - Test: an opponent Earthquake damages its non-immune partner.
5. **Protect fails when last.**
   - When every other live actor this turn switches or passes, a Protect-family move from the last actor scores as failed.
   - This uses the same rule as the reducer's `TurnEnded` check.
6. **Upper Hand.** It flinches and lands only if the target uses a priority move this turn. Weight by the target's P(priority move).
7. **Icy Wind and Electroweb speed value.**
   - Weight by `(1 − koProb)` of the target and by `secChance`.
   - Zero for stat-drop immunity: Clear Body, White Smoke, Full Metal Body, Mirror Armor (reflect), Clear Amulet (if legal), and Shield Dust for the secondary.
8. **Throat Chop and Shield Dust.** The in-turn sound block respects Shield Dust.
   - Parting Shot: no switch when both drops fail, except against Mirror Armor (M7b rule).
   - Test both.
9. **Leech Seed heal goes to the seeder's slot**, not `live(other)[0]`.
10. **Sandstorm chip respects Safety Goggles**, if it is legal (C0). Otherwise remove the dead branch.
11. **Forced switch.**
    - Roar, Dragon Tail and Red Card on my side average later hits over my legal bench. This is uniform: the game picks at random.
    - Eject Button on my side: the replacement is my choice. Score it as the best bench mon by the existing switch pre-score, and state that in the note.
12. **Opponent Mega Intimidate.**
    - Weight the Mega-turn drop by P(Mega this turn) from the M5 `megaPossible` posterior and by the Intimidate candidate mass. This replaces the 0.5 threshold at `resolve.ts:561-565`.
    - Add a test.

Commit: `M7c C3: Sash and Sturdy before acting, powder immunity, guard flinch, opponent ally hits and resolver fixes`.

### C4. Reducer, events and inference fixes

1. **Toxic reset.**
   - `afterLeaving` keeps only `sleepTurns`, and `freezeTurns` if C0 says the freeze counter persists.
   - `toxicTurns` goes back to 0 on switch-in while the status stays `tox`.
   - Tests: switch out and back in, and the next chip is 1/16.
2. **Known item.** `knownItem` uses `revealed.item ?? sheet.item` for the opponent and `set.item` for me.
   - Test: an OTS Damp Rock on the setter gives an 8-turn rain.
3. **Extension by setter only.**
   - Store `setBy?: {side, species}` on the weather, terrain and screen timers.
   - `ItemRevealed` extends a field only when the revealed mon is its `setBy`, in the turn it was set.
   - A field with no `by` never extends on reveal.
   - At `FieldChanged`, without `by`, count only the acting side's active holders (screens: the screen's side), not both sides.
   - Replace the test "without a named setter any active holder of the Rock counts".
4. **Rooms toggle.**
   - `FieldChanged` `trickroom`, `magicroom` or `wonderroom` with `true` while the room is up turns the room off.
   - Gravity with `true` while it is up is a no-op, with a validation warning.
   - Document this in the event comment. Tests for each.
5. **Magic Room and speed.** `effectiveSpeed` ignores the item under `field.magicRoom`.
   - This covers speed inference: `infer/evidence/speed.ts` must not eliminate a Scarf candidate under Magic Room.
   - Tests for both. Remove the "Choice Scarf speed is not removed by Magic Room" limit from the M7b Status.
6. ~~Aura Break on any active mon.~~ Dropped (user, 2026-12-30): no legal holder in Champions, and the Champions calc ignores `isAuraBreak`.
7. **Opponent with no legal move.**
   - When the Encore, Taunt and Disable filters leave `probs` empty, the opponent uses Struggle. Use a 50 BP typeless physical calc, or zero damage if the calc lacks it.
   - When it also cannot switch, `infos` keeps one pass option, so the search never sees an empty list.
   - Tests for both.
8. **Taunt duration.** If C0 confirms it, Taunt gains one turn when the target had already moved before the Taunt that turn. The reducer reads the turn's `MoveUsed` order.
9. **Unknown `by` species.** `validateEvent` warns when `FieldChanged.by` names a species not on that side's team.
10. **Case-safe comparison.** `infer/query.ts:190,197` compares with `toId`.
11. **Test cleanup.**
    - Remove `void run;` and the unused import from `fieldtimers.test.ts`.
    - Fix the sleep-turns note (Champions `[2,3,3]`, not "1 to 2 turns").
    - The pivot test at `pivot.test.ts:38-45` asserts the switch-specific value, not `not.toBeCloseTo`.
    - The "Tailwind with 1 turn left" test tests Tailwind.

Commit: `M7c C4: Toxic reset, sheet items, setter-only extensions, room toggles, Magic Room speed and reducer fixes`.

### C5. Self, side and partner effects: setup, recovery, screens, Coaching

All values are depth 1, through the M7b D4 terms (`stages`, `eot`, HP).

- **Setup moves.** These add `stages` to the user when the move is used. Weight by the user's P(acts), and by 1 − P(KO before acting) (already in P(acts)). The stage value is from M7b D4.3.
  - Calm Mind, Nasty Plot, Swords Dance, Dragon Dance, Quiver Dance, Coil, Bulk Up;
  - plus every self-boost move in `sim-mechanics.json` with a `boosts` block and `target: self`, from a generic table checked against data.
  - Contrary inverts the boosts. Simple is not legal (C0).
- **Coaching.** +1 Atk and Def to the partner, and to the user if the partner is absent. Not blocked by Protect.
- **Recovery** (HP added to `eot`, or immediately, in move order):
  - Recover, Roost, Slack Off, Soft-Boiled, Moonlight, Synthesis, Morning Sun (weather-dependent: 2/3 in sun; 1/4 in rain, sand or snow);
  - Life Dew: 1/4 to the user and the partner;
  - Strength Sap: heals by the target's Attack stat at its stage, then −1 Atk; it fails if the target's Atk is at −6; Liquid Ooze reverses it; use the calc stat;
  - Pollen Puff on the ally;
  - Wish: half the user's max HP, at the end of next turn, to whoever is in the slot. This is depth 1, so value it at `ValueWeights.delayed` × the heal (default 0.8).
  - Heal Block has no legal learner (C0), so mark it `inert`.
- **Screens.**
  - **This turn:** a screen set this turn halves later hits this turn on its side, under the doubles screen modifier (0.667 in doubles via the calc flag). It applies to hits from actors after the setter. Mix with and without, weighted by P(setter acts before X).
  - **Value:** `ValueWeights.screen` × the expected incoming damage to the side over the screen's remaining turns.
    - Use the current turn's opponent policy damage as the per-turn estimate, × min(remaining turns, `screenHorizon`).
    - `screenHorizon` defaults to 3. The default is 0.5 per HP point saved; M8 fits it.
  - Aurora Veil only works in snow (`sim-mechanics.json` or C0). Light Clay extends to 8 (already in the reducer).
  - A screen already up scores 0: Showdown fails the move while the screen is active (confirm in C0).
  - Screen breakers already remove screens (M7b). Their value now includes the removed screen value.
- **Registry.** Each of these becomes `handled` with its own `cov:` tag.

Tests, exact where they can be computed by hand:
- Swords Dance stage value;
- Life Dew on both mons;
- Strength Sap against a +1 Attack target;
- a screen set by a faster setter halves a slower foe's hit within the turn;
- Aurora Veil fails outside snow;
- one `advise`-level case where a free Nasty Plot turn becomes the top choice.

Commit: `M7c C5: setup, recovery, screens and Coaching values`.

### C6. Restrictions and in-turn move effects

- **Encore within the turn.**
  - A faster Encore locks a target that already has a `lastMove` into that move this turn. That move replaces the target's chosen action (weight by P(Encore lands first)).
  - The volatile then lasts 3 turns, or 4 if the target already moved this turn (C0: `data/moves.ts:4741,4756-4757`). That is the same +1 rule as Taunt, which C4 added. Reuse its turn-order check.
  - For the opponent target, the policy's action is replaced. For my target, it matters only for value (my action is my choice), so value it by the Encore-locked action's outcome.
- **Throat Chop next turn.**
  - Add a `throatChop` volatile (2 turns).
  - In `legalActions`, my mon has no sound moves. The opponent policy drops them.
- **Imprison.**
  - Add an `imprison` volatile on the user.
  - While it is set, foes cannot use moves the user knows: my known moves, or the opponent's revealed moves and top candidate moves weighted by probability.
- **Torment.** Add a `torment` volatile. While it is set, the target cannot repeat `lastMove`.
- **Trick and Switcheroo.**
  - Swap items in the state on the event (`ItemRevealed` for both, plus a new `MoveUsed` handling).
  - Value: the target's item loss (`itemLoss`), plus the user's gain or loss, plus a Choice lock on the target (`ValueWeights.choiceLock`, default 10 HP points).
  - It fails against Sticky Hold (Klutz does not block it). It also fails if either mon holds a Mega Stone (data).
- **Perish Song.**
  - Value per mon given a count of 3: −`ValueWeights.perish` × P(it cannot switch out before the count ends). A trapped mon counts fully. Otherwise use `perishSwitchCost`, the value of one forced switch.
  - Soundproof is immune. The reducer already tracks the count (M7b).
- **Spiky Shield.** 1/8 max HP to a contact attacker that it blocked. Weight by P(attacker hits it) and contact (data flags after C1).
- **Expanding Force.** On Psychic Terrain with a grounded user, it targets both foes at 1.5× power, with the spread reduction applied by the calc. Use the spread target class in `targetClass`, and pass `isSpread`.
- **Hurricane.**
  - Its 30% confusion becomes a status-value secondary through the confusion volatile, weighted like the other secondaries.
  - Fix the classifier: `>= MINOR_CHANCE` is "modelled", so exactly 30% counts.
- **Ancient Power and other 10% omniboosts.** Keep them `partial`, with the note "10% secondary not valued", as an honest limit.
- **Registry.** Give each a tag.

Tests:
- Encore lock replaces a slower foe's Protect;
- Throat Chop blocks Hyper Voice next turn;
- Imprison removes a shared Protect from the opponent policy;
- Trick a Choice Scarf onto Trick Room setter;
- Perish Song on a Shadow Tag-trapped foe;
- Spiky Shield chip;
- Expanding Force spread on terrain, single off terrain;
- Hurricane confusion value.

Commit: `M7c C6: Encore, Throat Chop, Imprison, Torment, Trick, Perish Song, Spiky Shield, Expanding Force`.

### C7. Remaining M7b A11 and A7 items

- **Substitute.** Add a `substitute` volatile with the sub's HP (1/4 max HP).
  - It blocks status moves and secondaries from foes, and takes damage instead of the mon until it breaks.
  - Sound moves and Infiltrator bypass it.
  - The move costs 1/4 HP; value it as HP plus the status block.
- **Ally Switch.**
  - +2 priority. It swaps my slots before later moves, so hits aimed at slot 0 go to slot 1 and the other way round. Use `Actor.leaves`-style redirection.
  - Consecutive use succeeds with chance 1/3, then 1/9, and so on (C0: `data/moves.ts:337,343-345`). Use the Protect-streak pattern, as its own counter.
- **Semi-invulnerable turns** (Fly, Dig, Dive, Phantom Force, Shadow Force if legal, Bounce):
  - The user cannot be hit this turn after it moves (except by No Guard, Thunder or Hurricane vs Fly and Bounce, Earthquake vs Dig at 2×, Surf vs Dive at 2×).
  - The attack lands next turn. Value it at `ValueWeights.delayed` × its damage.
  - Phantom Force goes through Protect next turn.
  - The `twoTurn` volatile locks next turn's action.
- **Sacrifice moves** (Memento, Healing Wish, Final Gambit, Explosion, Self-Destruct, Misty Explosion):
  - The user faints. Value its loss with the existing faint term.
  - Plus the effect: Memento −2 Atk and SpA to the target; Healing Wish heals the replacement in full and cures its status; Final Gambit deals damage equal to the user's HP; Explosion is calc damage.
- **Counter moves** (Counter, Mirror Coat, Metal Burst, Comeuppance):
  - Damage = 2× (1.5× for Metal Burst and Comeuppance) the damage taken this turn from the matching category, before the user moves.
  - They fail if nothing hit. Weight by P(a foe hit it first) and that hit's expected damage.
- **Sitrus between two hits (M7b D4.5).** Use `thresholdHit` per hit. A Sitrus that triggers after the first of two hits shifts the second hit's KO interval up by 25%. The registry note loses its limit.
- **Commander projection.** The turn Tatsugiri enters next to Dondozo (or Dondozo enters next to Tatsugiri), Dondozo's later hits this turn use +2 in every stat.
- **Ability changers.** Trace, Mummy, Lingering Aroma, Wandering Spirit, Skill Swap, Entrainment and Gastro Acid change the ability that later rules read this turn. Legal ones only (C0).
- **Life Orb and Rocky Helmet chip to Sash.** An attacker that took recoil or Rocky Helmet damage this turn is not at full HP for a later hit this turn. Check that `hp >= 100` reads the in-turn HP, not the state's HP.

- **Carried over from C3 and C4:**
  - Eject Button on my side picks the best bench mon. Add a switch scorer: the value of each bench mon entering against the current opponent pair, from the damage table, reusing the switch-option scoring in `search.ts`. State the method in the note.
  - The random-bench mix uses each bench mon's own HP, items and residuals.
  - Lightning Rod and Storm Drain ally draw works for the opponent side, weighted by `abilityProbs`.

Commit: `M7c C7: Substitute, Ally Switch, two-turn moves, sacrifice and counter moves, Sitrus shift, Commander and ability changers`.

### C8. Entry hazards

**State and events**
- `SideFieldState.hazards?: {stealthRock?: true; spikes?: 1 | 2 | 3; toxicSpikes?: 1 | 2; stickyWeb?: true}`. A hazard is stored on the side whose mons it hurts.
- `FieldKind` gains `stealthrock`, `spikes`, `toxicspikes` and `stickyweb`:
  - `side` is required;
  - `value` is a boolean (Stealth Rock, Sticky Web) or a layer count, 0 to clear (Spikes 0–3, Toxic Spikes 0–2).
- Hazards have no timer.
- The producer emits `FieldChanged` for every set, clear, absorb, Defog, Rapid Spin, Mortal Spin, Tidy Up and Court Change. The reducer stores what it is told. That matches screens and rooms today.
- The reducer does not apply entry damage itself: the `HpChanged` that follows a switch-in carries it. Do not count it twice.
- Validation: the layer range, and the side is required.
- `toFieldState` passes hazards through for the resolver. The calc has no hazard fields; only the resolver uses them.

**Entry effect in the resolver (`turn/hazards.ts`)**
- `entryEffect(mon, sideHazards, field)` returns `{hpPct, status?, stages?}` for a mon entering this turn.
- Stealth Rock hits grounded and airborne mons alike (C0). It does 1/8 × Rock effectiveness against the mon's current types, as a percentage of max HP: Charizard 50%, Mega Charizard Y 50%, Garchomp 6.25%.
- Spikes do 1/8, 1/6 or 1/4 by layer, to grounded mons only.
- Toxic Spikes:
  - poison with 1 layer, toxic with 2, to grounded mons;
  - Poison and Steel types are immune;
  - a grounded Poison type absorbs them, which clears the hazard. That is a value term, not a state change at depth 1.
  - Misty Terrain, an existing status, Safeguard, Immunity and Purifying Salt block the status where legal (C0).
- Sticky Web gives −1 Speed to grounded mons. Defiant, Competitive, Contrary, Clear Body and Mirror Armor respond through the M7b Intimidate-response table, extended to Speed.
- **Grounded** means: not Flying type, not Levitate, not Air Balloon. Gravity grounds everyone.
- Magic Guard (legal, C0) ignores hazard damage. Toxic Spikes poison and Sticky Web still apply, and Magic Guard blocks the poison chip later.
- Mega Evolution happens after entry, so use the entering forme's types and ability.
- **Where it applies:** every in-turn entry, which is:
  - my switch actions;
  - my pivot (`then`) replacements;
  - my forced replacements (C3.11);
  - the opponent's switch and pivot replacements (uniform over its legal bench, or the unseen-species mean);
  - Eject Button and Red Card replacements.
- **Effect on later hits:**
  - the entering mon's HP for later hits this turn is 100 − entry damage, so Focus Sash, Sturdy and Multiscale do not apply (pass `curHP` to the calc, and the Sash gate reads it);
  - poison and toxic apply from entry;
  - Sticky Web's Speed drop changes the order for later turns only (it enters after the order is set), which feeds the next-turn speed term from M7b A8.
- Air Balloon pops on the first hit (`itemConsumed`), and the mon is grounded after that. This only matters next turn.

**Value**
- New term `hazardValue(side)`, the expected future cost to that side:
  - for each live bench mon (known species, or the unseen mean for the opponent): the entry damage in HP points × `ValueWeights.hazardEntries` (default 1.0, the expected number of future entries per bench mon; M8 fits it);
  - plus a Sash-break bonus: P(that mon holds Focus Sash), from `itemProbs` for the opponent and the set for me, × `ValueWeights.sashBreak` (default 15 HP points);
  - plus Toxic Spikes status value at the M7b status weight.
  - Live actives count at `ValueWeights.hazardActive` (default 0.3) for a later switch-out and back in.
- `valueOf` adds `hazardValue(opp) − hazardValue(me)` for the state after the turn.
- **Moves that set or clear:** each produces the hazard delta in the outcome, weighted by P(the move lands), and it is reflected by Magic Bounce. All hazard moves are in `REFLECTABLE`; check against data after C1.
  - Stealth Rock, Spikes (+1 layer, max 3), Toxic Spikes (+1, max 2), Sticky Web;
  - Ceaseless Edge: +1 Spikes on hit;
  - Stone Axe: Stealth Rock on hit;
  - Toxic Debris: +1 Toxic Spikes on the attacker's side when a physical hit lands on the holder; weight by `abilityProbs`;
  - Rapid Spin and Mortal Spin: clear the user's side; Rapid Spin gives +1 Speed and Mortal Spin poisons;
  - Defog: clears hazards on both sides, the target side's Reflect, Light Screen, Aurora Veil, Safeguard and Mist, and the terrain. It also gives the target −1 evasion, which is not valued (C0: `data/moves.ts:3450-3478`);
  - Tidy Up: clears both sides, and gives +1 Atk and Speed;
  - Court Change: swaps all side conditions (hazards, screens, tailwind).
- **Opponent policy:** no change. Hazard moves already appear as candidates and now carry value.

**Registry and tests**
- Each hazard move, Toxic Debris, Air Balloon and the grounding abilities become `handled`, with `agreed: '2026-12-30 user: hazards are important (Sash break)'` noted on the hazard entries, even with weight below the gate.
- Exact tests:
  - Stealth Rock entry damage against Charizard (50%), Garchomp (6.25%) and a Steel type (3.125%);
  - Spikes at 1, 2 and 3 layers;
  - Flying, Levitate and Air Balloon immunity, with Gravity removing it;
  - Toxic Spikes absorbed by a grounded Poison type;
  - Sticky Web against Defiant;
  - Magic Guard.
- Resolver tests:
  - a Focus Sash mon switching into Stealth Rock is OHKO'd by a slower hit (the gate reads 87.5);
  - a pivot replacement takes entry damage;
  - an opponent switch into Spikes gives a different damage row.
- Value tests:
  - setting Stealth Rock against a team with two Sash candidates is worth more than against none;
  - Defog removes my screens as a cost.
- One `advise`-level case: against an opposing bench with Focus Sash candidates and no immediate KO, Stealth Rock becomes the top choice for my setter.
- Events and reducer tests:
  - set, layer, clear, Court Change swap;
  - snapshots without `hazards` still load.

Commit: `M7c C8: entry hazards in the state, the resolver and the value function`.

### C9. Gate, report, timing, plan updates

- The gate test becomes a normal test. It requires all three:
  - no `gap` at or above `GAP_GATE` (corrected weights);
  - no gated `partial` that values nothing;
  - no `deferred` without `agreed`.
- Regenerate `COVERAGE.md`.
- Timing: rerun the M7b A13 scenarios plus a hazard scenario. Record cold and warm ms and calc counts against C0. The 250 ms cold target on the `cli` profile is still a logged target.
  - If it is over, first cache `entryEffect` per (species, hazards, field), then report. Do not lower the caps again without asking the user.
- Test cleanup carried over from C4: the "Tailwind with 1 turn left" test tests Tailwind.
- Plan updates. These are not a repo commit:
  - append a Status section to this file (commits, counts, decisions, known limits);
  - mark each item in the M7b Corrections section as closed, with its C-step commit;
  - in the parent M7 plan's result block, point to this file.

Commit: `M7c C9: honest gate on, report and timing`.

## Progress after C0–C4 (2026-12-30)

C0 and C1–C4 are done. They are five local commits on top of `a90fdf4`, not pushed:
- `f3f85a8` C1;
- `322b276` C3a;
- `c5fd9fa` C3b;
- `47500de` C4.

The results:
- 759 tests pass; typecheck and lint are clean.
- cli cold is now 104–136 ms (was 183–255 ms), and cli warm 78–97 ms.
- Device cold is 73–82 ms.
- Calcs: 413, 481 and 449.

**Departures from the plan text** (the implementer's report):
- **Dropped.** Aura Break (C4.6) was dropped, at the user's decision.
- **Not done in C1–C4:**
  - **Eject Button choice.** Eject Button on my side still sends in `bench[0]`. The "switch pre-score" named in C3.11 does not exist: `preScore` scores moves only. It moves to C7.
  - **Tailwind test.** The "Tailwind with 1 turn left" test still tests Trick Room. It moves to C9.
- **Implemented differently:**
  - Protect-when-last does not change damage. It is exposed as `flags.protectFailsLast`.
  - The `FieldChanged.by` unknown-species warning lives in the reducer, because `validateEvent` has no state.
  - The Leech Seed seeder is inferred from `lastAction`.
- **Plan text that was wrong:**
  - the C1 data-table tests already passed on the old data, so they are guards, not regression tests;
  - the flag wipe had hidden 21 missing reflectable moves and the Freeze-Dry secondary, which C1 fixed;
  - `powder` and Spore are not in gen 0, and Safety Goggles is `Past`.

**New defects, assigned to C7:**
- Lightning Rod and Storm Drain draw for an ally works only on my side, in the `hitsOf` draw code. It must work for the opponent too, weighted by `abilityProbs`.
- The random-bench mix (forced switch) uses the first bench mon's HP, items and residuals. It must use each bench mon's own row.

**Order for the rest** (recommended 2026-12-30): C2, then C8 (hazards, a user priority), then C5, C6, C7 and C9.
- C8 does not depend on C5–C7.
- Until C5 lands, Defog's and Court Change's screen effects use the existing screen-breaker value.
- Keep the C-numbers in the commit subjects.

### C0 answers

Copied from the implementer's `/tmp/m7c-c0-answers.md`. Paths are Showdown paths at the pinned ref.

Baseline a90fdf4: 712 tests, npm test 19.8 s wall.

| Q | Answer | Source |
|---|---|---|
| Rock Slide accuracy | 95 (base 90); flinch 20% | data/mods/champions/moves.ts:836-843 (accuracy :838); base data/moves.ts:15244-15246 |
| Thunder | 70; rain/primordial sea = always hit; sun/desolate = 50 | data/moves.ts:19445-19462 (no Champions override) |
| Hurricane | 70; rain = always; sun = 50 | data/moves.ts:9032-9049 |
| Blizzard | 70; hail/snowscape = always hit | data/moves.ts:1491-1501 |
| Toxic stage on switch-in | resets to 0 (status stays tox) | data/conditions.ts:151-153; no Champions override |
| Freeze | Champions: counter starts 3, decrements each move attempt, thaws at <=0 or 1/4 chance (so forced thaw on 3rd attempt); defrost moves bypass. Base was 1/5. Counter lives in statusState so it persists across switches | data/mods/champions/conditions.ts:31-56 (:43, :48-49); sim/pokemon.ts:170-181, :1530 (clearVolatile does not touch statusState) |
| Sleep | Champions sample [2,3,3]; paralysis full-para 1/8 | data/mods/champions/conditions.ts:11-30 (:23), :2-10 |
| Taunt | duration 3; +1 when target is active this turn and has already moved (`activeTurns && !queue.willMove`) | data/moves.ts:18981-18995 (:18992, :18994-18995); no Champions override |
| Encore | duration 3; +1 if target already moved | data/moves.ts:4730-4758 (:4741, :4756-4757) |
| Powder immunity | Grass (typechart powder:3), Overcoat (onImmunity + onTryHit); Safety Goggles is Past | data/typechart.ts:227-229; data/abilities.ts:3108-3119; sim/battle-actions.ts:735; champions/items.ts:802-805 |
| Spore / Lovely Kiss / Spotlight learners | none among legal species in the Champions learnsets | data/mods/champions/learnsets.ts (scan of legal-mD species) |
| Stealth Rock | no grounding needed; maxhp * 2^typeMod / 8 | data/moves.ts:17821-17846 (:17836-17839) |
| Spikes | grounded only; 3 layers max; 1/8, 1/6, 1/4 | data/moves.ts:17507-17538 |
| Toxic Spikes | grounded only; 2 layers max; 1 layer psn, 2 tox; grounded Poison absorbs (clears); Steel immune | data/moves.ts:19756-19790 |
| Sticky Web | grounded only; -1 Spe through boost(), so Defiant/Competitive/Contrary/Clear Body/Mirror Armor respond | data/moves.ts:17942-17965 |
| Rapid Spin / Mortal Spin | clear user's own side: spikes, toxicspikes, stealthrock, stickyweb (+Leech Seed, trap); +1 Spe / poison on hit | data/moves.ts:14699-14745, 12324-12370 |
| Defog | -1 evasion on target; removes target side's reflect, lightscreen, auroraveil, safeguard, mist + all hazards; removes hazards on own side; clears terrain | data/moves.ts:3450-3478 (:3453-3454, :3477) |
| Tidy Up | clears hazards on both sides, +1 Atk +1 Spe | data/moves.ts:19632-19660 |
| Court Change | swaps mist, light screen, reflect, spikes, safeguard, tailwind, toxic spikes, stealth rock, pledges, sticky web, aurora veil, lucky chant | data/moves.ts:3035-3060 |
| Ceaseless Edge / Stone Axe | on hit (not Sheer Force) add 1 Spikes layer / Stealth Rock to the foe side | data/moves.ts:2223-2246, 18076-18100 |
| Toxic Debris | on a Physical hit to the holder adds Toxic Spikes to the attacker's side while layers < 2 | data/abilities.ts:5115-5123 |
| Items blocking hazards | Heavy-Duty Boots is Past; no legal item blocks hazards. Air Balloon is legal (no Past entry) | champions/items.ts:434-437 |
| Utility Umbrella | Past, not legal | champions/items.ts:974-977 |
| Safety Goggles | Past | champions/items.ts:802-805 |
| Clear Amulet | Past | champions/items.ts:150-153 |
| Covert Cloak | Past | champions/items.ts:166-169 |
| Magic Guard | legal | data/legal-abilities.json (species scan) |
| Simple | not legal. Aura Break and Full Metal Body also have no legal holder | data/legal-abilities.json |
| Heal Block | exists in base; no legal learner in Champions learnsets | data/moves.ts:8279-8300; champions/learnsets.ts |
| Ally Switch | 25 legal learners; consecutive use succeeds 1/3 then 1/9, 1/27... (counter 3, x3) | data/moves.ts:302-357 (:337, :343-345) |
| Aurora Veil | fails unless hail/snowscape | data/moves.ts:840-841 |

## Test conventions

- Same as M7b: a `cov:<id>` tag in titles; a resolver-level test on a hand-built pair for each rule; exact values where they can be computed by hand.
- Every C3 and C4 fix gets a regression test that fails on `a90fdf4`. Run it once before the fix and say so in the commit message.

## Risks

- **New value terms swamp HP and KO terms.** This affects screen, `hazardEntries`, `sashBreak`, `choiceLock`, `perish` and `delayed`. Mitigation: each default is set so that one typical effect is worth less than a 20% HP hit. State the reason in a comment. M8 fits them.
- **Accuracy from data changes many tests.** The C1 accuracy change moves damage expectations in existing tests. Update them in C1 with the reason, and do not loosen assertions.
- **Timing.**
  - Encore replacement, Ally Switch redirection and per-hit Sitrus add work to the resolver.
  - Entry effects add one calc call per entering species and hazard state.
  - Mitigation: cache, and measure in C9.
- **Producers must emit hazard events.** The CLI must accept them now. Vision and voice input is M9. Until then, a missed hazard event means no hazard in the state, which is the current behavior.

## Verification

- `npm test`, `npm run typecheck` and `npm run lint` are clean after every commit.
- Commits C1–C9 sit on top of `a90fdf4`; C0 is not a commit.
- `npm run coverage:report` writes `COVERAGE.md` with no gate failure.
- Every Fact above that names a defect has a test that fails on `a90fdf4` and passes at C9.


## Status (2026-12-30, after C9)

C0 to C4 were pushed. Six commits are local and not pushed: C2, C8, C5, C6, C7 and C9.

| step | commit |
|---|---|
| C1 | `f3f85a8` |
| C3a / C3b | `322b276` / `c5fd9fa` |
| C4 | `47500de` |
| C2 | `4da774d` |
| C8 | `bb74238` |
| C5 | `2d4a1f6` |
| C6 | `0a4134c` |
| C7 | `826ee95` |
| C9 | `b588e0c` |

Results: 899 tests; typecheck and lint clean; gate failures 0; the gate test is a normal test since C6. cli cold 148-174 ms and device cold 80-152 ms in the C9 run, with a hazard scenario at 148-160 ms cli cold. `entryEffect` needed no cache.

**Decisions:** Aura Break dropped (no legal holder). Muddy Water closed in C6 by an accuracy-equivalent weight (`value.accDropEquiv` 0.75). Final Gambit and the counter moves take both max HPs as equal.

**Known limits (C7 left open):**
- no `twoTurn` volatile and no semi-invulnerable turns (Fly, Dig, Dive, Bounce, Phantom Force are still hittable on the charge turn);
- no Commander +2 projection;
- Sash and Sturdy read the state HP, not the in-turn HP, after Life Orb or Rocky Helmet chip;
- Eject Button still sends in the first bench mon; the random-bench mix ignores each bench mon's own HP and items;
- Lightning Rod and Storm Drain do not draw for the opponent's own ally;
- ability changers affect only later in-turn reads, not the calc damage; Trace on entry copies nothing; Doodle copies to the user only;
- Substitute does not block contact effects of the holder.

## Status (2026-12-30, after C10)

Three commits are local and not pushed: C10a `15c935d`, C10b `4b61da1`, C10c `fcd9f6b`. Results: 924 tests; typecheck and lint clean; cli cold 196-219 ms (cap 250).

**Closed from the C7 list:** two-turn moves and semi-invulnerability (C10b); Commander +2, Sash and Sturdy on in-turn HP, opponent Lightning Rod and Storm Drain draw (C10a); Eject Button choice on my side and the random-bench mix (C10c). Toxic, Leech Seed, Charm, Fake Tears and Scary Face are now valued (C10c).

**Decisions:** Power Herb is not a Champions item (`lookupItem` finds none), so the charge turn never lands early. The Eject Button choice is the bench mon with the most HP left after hazards, a stand-in for a look-ahead. Leech Seed weight `value.leechSeed` is 14; M8 fits it.

**Known limits:**
- the random-bench mix keeps the averaged damage and KO chance and reads items, abilities, HP and status per mon only in the end-of-turn pass;
- a charge turn does not read next turn's Protect or speed; a charging mon's own Protect is not blocked on the strike turn;
- Toxic ignores Corrosion and the Poison-type never-miss rule; Charm, Fake Tears and Scary Face ignore Substitute;
- the C5, C6, C8 and C9 limits listed earlier still stand.

## Status (2026-12-30, after C11)

Commits (local, not pushed): C11a `7553138`, C11b `18e31f3`. Suite: 945 tests, 81 files. Typecheck, lint and coverage:report clean. Cold advise (cli) 175-200 ms; pivot isolated about 205 ms.

Closed in C11:
- C5/C6: Growth in sun, Belly Drum, Clangorous Soul, Rest, Charm/Strength Sap/Parting Shot/Memento later-hit drops.
- C8: weather, terrain and Defog changes mid-turn (first-order mix); hazards laid earlier in the turn; Court Change Tailwind swap; Toxic Spikes absorbed.
- C9: Trick moves Choice Scarf/Band/Specs stages.

Simplifications kept: weather and terrain moves have no long-term value; one field change per hit is mixed; Solar Beam charge ignores mid-turn sun; Defog evasion drop not valued.

Still open: Roost loses Flying type; Encore lock; Imprison and Perish trap; Air Balloon pop; screen value is flat; Charge boost; evasion moves; Substitute vs stat drops; Toxic with Corrosion; C10 random-bench averaging and Eject heuristic; Final Gambit and counters, Healing Wish, Damp, Substitute and contact, ability changers, Trace and Doodle, Ally Switch.

## C12: last round, then close M7 (planned 2026-12-30, after C11)

C11 was pushed by the user (`origin/main` = `18e31f3`). C12 is the last M7c step. After C12, M7 is closed and the remaining limits go to M8, where replay evaluation ranks them. Do not take more limits from the "Still open" list than C12 names.

Order: C12a, C12b, C12c, C12d, C12e, C12f. One commit per sub-step, subject "M7c C12x: ...".

### C12a: registry notes match the code

Found in review (2026-12-30) — these notes state limits the code already removed:
- `items.ts` `sitrusberry` (weight 0.085, the top partial): note says a heal between two hits is not modelled; `resolve.ts:1232` does it (C7). Make it `handled`, or `partial` with only the limits that remain.
- `moves.ts` `substitute`: note says "not modelled"; `resolve.ts:422` models it (C7). State the real limits (contact effects of the holder, stat drops through it — see the C10/C11 lists).
- `conditions.ts` `reflect`, `lightScreen`, `auroraVeil`: note says setting is "valued at 0"; C5 values it (`value.screen` 12, `screenHorizon` 3). Say "flat value" instead.

Then:
1. Read every `partial` and `handled` note at weight 0.001 or above against the code. Fix each stale note. List each change in the commit message.
2. Limit tests, so a note cannot go stale again. Each gated `partial` entry (weight ≥ 0.005) names a `limit` tag in its entry; a test with that literal tag (`lim:<id>`) asserts the stated limit still holds (for example, Roost: a Ground hit after Roost still does 0 damage). Entries that share a note may share one limit test. When a later fix removes the limit, that test fails and forces the note change. Add the rule to `coverage.test.ts`: a gated `partial` without a `limit` tag that exists in the tests fails.

### C12b: a status that lands this turn changes the slower target's turn

Defect: `tryOf` and `actsGiven` (`resolve.ts:722-726`) read the status at the start of the turn only. A faster Sleep Powder (0.009) or Hypnosis (0.0075) does not stop the slower target's action; Thunder Wave's full paralysis and Will-O-Wisp's burn do not touch the slower target's action or damage this turn.

1. For each actor A, compute P(A got status s before it acts) from the status moves aimed at it: `before(X, A) × acts(X) × P(lands)` (accuracy, Protect, Substitute, Magic Bounce, already statused, and the immunities: Grass and Overcoat vs powder, Electric vs paralysis, Ground vs Thunder Wave, Fire vs burn, Poison and Steel vs poison, Insomnia, Vital Spirit, Sweet Veil, Purifying Salt, Electric and Misty Terrain for grounded targets, Safeguard). Lum Berry cures at once (Chesto for sleep), so a holder is not affected. Include secondary statuses from faster attacks (Nuzzle 100%, the 30% ones) only if `secondary.ts` already gives their chance.
2. Put it inside the two-pass P(acts) loop:
   - sleep: `tryOf × (1 − P(slept before))`. Champions sleep samples [2,3,3] (C0), so it never wakes the same turn;
   - paralysis: `actsGiven × (1 − 1/8 × P(par before))`. Check in the Champions mod (C0 style, cite file and line) whether speed is recomputed mid-turn. If it is, reuse the A8 in-turn speed-change path for the halved speed; if not, say so in the note;
   - burn: a slower physical attacker's damage × (1 − 0.5 × P(burned before)), not for special moves and not for Facade. Guts stays not modelled (note it).
3. The later-turn status value stays as it is. The this-turn effect flows only through damage, KO and P(acts) — do not add it to `statusValue` too.
4. Tests (each must fail on the old source): faster Sleep Powder cuts the slower foe's damage to about 25% (75% accuracy); a slower Sleep Powder changes nothing; a Grass target, an Overcoat target, a Lum Berry holder and a target on Electric Terrain are not affected; faster Thunder Wave gives the 1/8 loss; faster Will-O-Wisp halves a slower physical hit and leaves a special hit alone.

### C12c: Knock Off before a later hit

Defect: Knock Off (0.021) removes the item only for the long-term value (`resolve.ts:1494`). A later hit on the same target this turn still sees the item, so "Knock Off the Sash, then the partner KOs" is not seen.

1. P(item gone before hit Y) = `before(K, Y) × acts(K) × P(Knock Off lands and the target survives) × P(item removable)`. Not removable: Sticky Hold, a Substitute, and items whose data has `onTakeItem` false (Mega Stones). Cite the Champions file.
2. Apply it to later hits on that target as a first-order mix, like the C11 field-change mix:
   - Focus Sash: `sashP × (1 − P(gone))`;
   - Sitrus Berry: the heal weight × (1 − P(gone));
   - Assault Vest, Eviolite, resist berries, Air Balloon: one extra calc for the hit with the item removed, mixed by P(gone). Cache it by (attacker, move, target, item removed). Skip the extra calc when P(gone) < 0.02.
3. Tests: Knock Off then a partner hit that KOs through a Sash only without the item; a slower Knock Off changes nothing; Sticky Hold blocks it; Assault Vest removed raises the special hit's damage.

### C12d: Encore replaces the move — add the replaced move's effect

Defect: when Encore (0.031) makes a slower target repeat its last move, the chosen action is lost but the repeated move does nothing.

1. Repeated attack: add its hit at the slot it last targeted if it is still a valid target, else 50/50 over the foe slots. Use the existing hit path, with its accuracy and P(acts).
2. Repeated self move (setup, Protect, recovery): use the existing `selffx` path. Protect repeated after Protect uses the 1/3 chain from the memory rule.
3. Repeated field move (Trick Room, Tailwind) and anything else: no effect; say so in the note.
4. Tests: Encore on a target that last used Protect and now chose an attack — the attack's damage is gone and nothing is added; Encore on a target whose last move was an attack — that attack lands at its old target; Encore on a setup move — the stage is added.

### C12e: Roost removes the Flying type for the turn

Defect: Roost (0.010) heals but the Flying type stays, so a Ground hit after Roost still does 0.

1. After the Roost user acts (and Roost succeeds: not at full HP — check the Champions `onTry`/heal fail rule and cite it), hits on it that turn use its types without Flying (pure Flying becomes Normal, per the data). Mix by `before(R, Y) × acts(R) × P(Roost succeeds)` with one extra calc, cached like C12c.
2. Air Balloon and Levitate still give Ground immunity.
3. Tests: Ground hit after Roost hits; Ground hit before Roost does not; full-HP Roost keeps Flying; a Roost user with Air Balloon stays immune.

### C12f: close M7

1. Timing after each sub-step: cold advise on the cli profile ≤ 250 ms. If over, cache first (C9); never lower the search caps without asking. Report the numbers.
2. Regenerate COVERAGE.md. Gate failures 0.
3. Append a "Status (after C12)" section: commits, test count, timing, decisions, and a "Handed to M8" list — every limit left open, with its weight. M8 replay evaluation ranks these by how often they change the chosen action.
4. Mark M7c done in this file, in `m7b-interaction-coverage.md` (Corrections all closed) and in `please-help-me-write-graceful-wave.md` (M7 done; M8 next).

## Status (after C12)

Date 2026-12-30. M7c is done. Commits (local, not pushed; `origin/main` is `18e31f3`): C12a `a6e382e`, C12b `977f080`, C12c `7b1818a`, C12d `1a0bc4f`, C12e `cfc2bc5`, C12f (this section and the COVERAGE.md regeneration).

Results: 971 tests; typecheck, lint and coverage:report clean; gate failures 0. Cold advise on the cli profile 180-187 ms (no step went over 250 ms); warm 112-148 ms. Device cold 93-134 ms, warm 69-125 ms. Closing COVERAGE.md counts: ability 46/67/8/96/11/0, item 43/113/2/19/1/0, move 118/176/108/133/0/0, condition 0/27/9/2/0/0, species 0/92/7/10/0/0 (calc/handled/partial/gap/inert/deferred).

Closed in C12:
- C12a: stale notes fixed; every gated partial names a `lim:` tag with a test (rule in `coverage.test.ts`).
- C12b: a faster sleep, paralysis or burn changes the slower target's damage and P(acts) this turn.
- C12c: Knock Off before a later hit (Assault Vest, Eviolite, resist berries, Air Balloon, Sitrus). Mega Stones, Sticky Hold and a Substitute stop it.
- C12d: Encore adds the repeated move (new `MonState.lastTarget`).
- C12e: Roost removes Flying for the turn; roost is `handled`.

Decisions and departures from the plan text:
- C12b: no reusable "A8 in-turn speed-change path" existed. The Champions mod does re-sort speed after every action (`sim_battle.ts:2995-3001`), so paralysis changes the order mid-turn; only P(acts) and burn damage were done.
- C12b: the cov:intimidate Mega mix test is within 0.01, not 1e-6, because P(par before) now moves with the candidate.
- C12c: the Sash term is not added (Knock Off's own hit breaks full HP; the resolver applies a Sash only to single hits). Mega Stones are the only legal `onTakeItem` items (from `sim-mechanics.json`). New weight `value.itemGoneMin` 0.02 (M8 fits this).
- C12d: the repeated move runs as an extra `resolvePair` with every other actor passing, added with weight P(Encore lands first). Order against other actors is ignored.
- C12e: the calc clones with a deep array merge, so a one-type override needs a neutral `???` second type; `monKey` now includes `roosted`.

Handed to M8 (open limits; weights from COVERAGE.md; M8 ranks them by how often they change the chosen action):
- Parting Shot 0.0541, U-turn 0.0298, Flip Turn 0.0118, Volt Switch 0.0114 (`lim:unknown-replacement`): a foe's replacement is an unknown mon, so no bench item, ability or Sash is read.
- Shadow Ball 0.0577, Moonblast 0.0565, Psychic 0.0469, Earth Power 0.0429, Focus Blast 0.0250, Flash Cannon 0.0175, Snarl 0.0172, Icy Wind 0.0150, Liquidation 0.0099, Struggle Bug 0.0073, Spirit Break 0.0066, Mystical Fire 0.0050 (`lim:secondary-def-drop`): a Defense or Special Defense drop does not change a later hit.
- Encore 0.0312 (`lim:encore-effect`): a repeated Protect does not block this turn's later hits; order against other actors ignored.
- Knock Off 0.0214 (`lim:knock-off-later-hit`): a Rocky Helmet or other on-hit item effect still applies to a later hit after the item is gone.
- Ancient Power 0.0138 (`lim:ancient-power-boost`): the 10% all-stat boost is ignored.
- Sleep Powder 0.0093, Will-O-Wisp 0.0084, Hypnosis 0.0075 and the other status moves (`lim:status-this-turn`): paralysis does not reorder the rest of the turn (needs a status override in `outspeedProb`, `src/infer`); Guts is not boosted; Safeguard is not read.
- Psychic Fangs 0.0077, Brick Break 0.0007, Raging Bull 0.0002 (`lim:screen-breaker-later`): later hits still meet the screen.
- Yawn 0.0064 (`lim:yawn-flat`): the same flat value whatever the target's HP.
- Below the gate, still open: Imprison and Perish trap, Air Balloon pop, flat screen value, Charge boost, evasion moves, Substitute vs stat drops, Toxic 0.0032 with Corrosion, random-bench averaging and the Eject heuristic (Eject Button 0.0024), Final Gambit 0.0016 and counters (Mirror Coat 0.0002, Metal Burst 0), Healing Wish and Counter (unmeasured), Damp 0.0001, Trace 0.0029 and Doodle (unmeasured), Ally Switch, Substitute 0.0022 and contact, Focus Sash after Knock Off, the C5, C6, C8 and C9 limits listed earlier.
