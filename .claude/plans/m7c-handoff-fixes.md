# Handoff: M7b review fixes (M7c C0, C1, C3, C4)

**For:** the M7b implementer (Sonnet).

**Status:** written 2026-12-30 by Opus. The rest of M7c (C2, C5–C9) is still being drafted. Do only the steps in this file.

**Repo:** `~/specs/vgc helper/vgc-helper`. Baseline HEAD `a90fdf4` (M7b A13), 712 tests, typecheck and lint clean.

## Rules

- Do not push.
- Make one commit per step.
- End each commit message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Follow the repo's existing message style (`M7c C<n>: ...`).
- All M7 and M7b rules still apply:
  - in `packages/vgc-core/src`: no `window`, `fetch`, `fs`, `process` or timers;
  - deterministic;
  - never throw on game input;
  - at runtime, gen 0 calc data plus committed `data/*.json` only;
  - do not touch the Lens project in `~/specs/vgc helper/Default`;
  - new weights go in `TURN_CONFIG` with "M8 fits this";
  - registry tests carry a literal `cov:<id>` tag in their titles.
- **Do not edit any file in `~/.claude/plans/`.** Report back in your final message instead (format at the end). The plans are being edited in parallel.
- **Do not change the coverage registry's gate rules, the weights or `GAP_GATE`.** That is C2, still being drafted.
  - You may change individual registry entries (cover, note, tag) when your fix changes what is modelled.
  - Regenerate `COVERAGE.md` in any commit that changes the registry.
- Every fix gets a regression test that fails on `a90fdf4`. Run the test before the fix, and say in the commit message that it failed first.
- Do not loosen existing assertions. If a fix changes an expected value, update it, and give the reason in the commit message.

## Where the details are

`~/.claude/plans/m7c-fixes-and-hazards.md` is authoritative for steps C0, C1, C3 and C4: its Facts section and the step text. Read it first. The review findings below are the evidence. They are summarised here so you have the full report in one place.

## Review report (2026-12-30): what is wrong at `a90fdf4`

Three reviewers did the audit read-only. I confirmed the items marked ✔ in the code myself.

### Data
- ✔ **The flags overlay wipes flags.** `tools/extract-sim-data.ts:155-161` `overlay` does `{...base, ...over}`, and the parsers always return `flags: []`. Every Champions `inherit: true` override loses its base flags. In `data/sim-mechanics.json`, 330 of 953 moves have `flags: []`. Moonblast, Tackle and Flame Wheel are empty, while Ice Beam is intact. As a result, the D2 hand-table checks against the data are unreliable.
- ✔ **The accuracy table is hand-written.** `turn/movedata.ts:55` `ACCURACY` defaults to 1, and 134 moves differ from the data.
  - Missing, and so 100%: Draco Meteor 90, Blizzard 70, Rock Tomb 95, Make It Rain 95, Dragon Tail 90, Poltergeist 90, High Horsepower 95, Fly 95.
  - Rock Slide is 0.90. The M7b Status says the decision was 95, and the data says 95.
  - There is no weather accuracy. Thunder and Hurricane are 100% in rain and 50% in sun. Blizzard is 100% in snow.
  - `coverage.test.ts:99-107` checks only that keys exist.
- **Some hand tables are not checked against the data.** `SELF_SWITCH`, `FORCE_SWITCH`, `RECOIL`, `DRAIN` and `SELF_STAGE` have no data test. Revival Blessing is a `selfSwitch` move in the data but is missing from `SELF_SWITCH`.

### Resolver (`packages/vgc-core/src/turn/resolve.ts`)
1. ✔ **Sash and Sturdy are missing from `koBeforeOf`** (`:750-767`). The gate is applied only in the totals (`:814`).
   - Probe: a full-HP Focus Sash Gardevoir against Garchomp Earthquake. `koMe` is 0, but `koBefore.me[0]` is 0.0687, so its P(acts) is cut. The same overstatement hits my attackers against Sash foes.
   - `items.test.ts:22-31` asserts only `koMe`.
2. **Powder moves ignore immunity.** Grass types and Overcoat are not immune to them. `POWDER_IMMUNE` is used only for the Rage Powder redirect (`:408`), and `STATUS_IMMUNE.sleep` is `[]`. Sleep Powder gives status value 18.75 against Rillaboom, the same as against Incineroar. Fix it in `landsCore` (`:309-358`) and in the status-value loop (`:882-907`).
3. **Wide Guard and Quick Guard (+3)** use only `notStopped(g)` (`:343-350`). A faster Fake Out flinches the guard user, but the guard still counts as working.
4. **Opponent spread moves never hit their own ally** (`:389` adds the ally hit only for `X.side === 'me'`).
5. **Protect-fails-when-last** is in the reducer only (`reducer.ts:443-449`). The resolver credits a Protect that cannot work when every other actor switches or passes.
6. **Upper Hand** is an unconditional 100% flinch (`secondary.ts:170`, `:492`). It should flinch only when the target uses a priority move.
7. **Icy Wind and Electroweb speed value** (`:875-880`) is not weighted by `(1 − koProb)` or `secChance`, and ignores stat-drop immunity (Clear Body family, Mirror Armor, Shield Dust).
8. **The Leech Seed heal** always goes to `live(other)[0]` (`:1146`).
9. **Throat Chop's in-turn sound block** ignores Shield Dust (`:713-722`). Parting Shot still switches when both drops fail; it should not, except against Mirror Armor.
10. **Sandstorm chip** ignores Safety Goggles (`:1132`). Safety Goggles is `Past` in the Champions mod, so the branch is probably dead. Confirm in C0.
11. **Forced switches** (Roar, Dragon Tail, Red Card) on my side always send in `bench[0]` (`replacementFor`, `:682-686`). They should average over my bench. Eject Button on my side is my choice: score it as the best bench mon.
12. **Opponent Mega Intimidate** (`:561-565`) uses a 0.5 mass threshold. It should be weighted by P(Mega this turn) × Intimidate mass. No test covers it.

### Reducer, events, inference
1. ✔ **The Toxic counter survives a switch** (`reducer.ts:38`, `afterLeaving`). Showdown resets the stage on switch-in. `volatile.test.ts` never covers this.
2. **`knownItem` ignores the opponent sheet item** (`reducer.ts:15-18`). It reads only `revealed.item`. An OTS Damp Rock on the rain setter gives 5 turns instead of 8. The same gap affects Light Clay and Terrain Extender.
3. **A Rock revealed on the wrong mon extends the field.**
   - `holds()` without `by` counts active holders on both sides.
   - The `ItemRevealed` path (`:340-355`) extends any field at `turnsLeft === base` without checking the setter. A Damp Rock revealed on the other side's mon extends my rain.
   - The test "without a named setter any active holder of the Rock counts" locks this in.
4. **Re-using a room does not turn it off.** `FieldChanged` `true` on an active Trick Room, Magic Room or Wonder Room resets it to 5 turns (`:392-415`). In-game, re-use turns the room off, and a second Gravity fails.
5. **Magic Room is ignored for speed.** `calc/speed.ts` `effectiveSpeed` still applies Choice Scarf and Iron Ball. Through `infer/evidence/speed.ts:13-56`, a real Scarf holder seen moving slowly under Magic Room is wrongly eliminated.
6. **(Dropped by the user: no legal holder in Champions.) Aura Break on a third mon is not wired.** `calc/build.ts:84-85` sets the Fairy and Dark Aura flags but never `isAuraBreak`.
7. **The opponent can be left with no move.** `opponent.ts:114-122`: Encore lock followed by the Taunt or Disable filter can leave `probs` empty. There is no Struggle and no pass fallback.
8. **Taunt duration.** `reducer.ts:312` always starts at 3. Showdown adds 1 when the target already moved that turn (confirm in C0).
9. **Nits:**
   - `query.ts:190,197` uses a case-sensitive item compare;
   - `validate.ts` does not warn when `FieldChanged.by` names a species not on the team;
   - `fieldtimers.test.ts` has `void run;` with an unused import;
   - the "Tailwind with 1 turn left" test actually tests Trick Room;
   - `pivot.test.ts:38-45` uses `not.toBeCloseTo`, which passes on any change;
   - the sleep note says "1 to 2 turns", but the Champions value is `[2,3,3]`.

### Out of scope for you (it waits for the M7c draft)
- Move-weight correction (×4 slot share), the gate rules, the `deferred` and `agreed` field, and the completeness test (C2).
- Setup, recovery, screens, Coaching, Encore within the turn, Throat Chop next turn, Imprison, Torment, Trick, Perish Song, Spiky Shield, Expanding Force, Hurricane confusion (C5, C6).
- Substitute, Ally Switch, two-turn moves, sacrifice and counter moves, the Sitrus shift, Commander and ability changers (C7).
- Entry hazards (C8). Do not add hazard state or events.

## Work order

1. **C0. Champions mechanics check.** No commit.
   - Read the Champions mod at the `legal-mD.json` `ref`, and Showdown base.
   - Answer every question in the M7c plan's C0 list. Include the hazard questions: the answers are needed for C8 even though you do not build it.
   - Give the file and line for each answer.
   - **Stop and report** before C1 only if an answer contradicts a fix in C1, C3 or C4. Otherwise continue, and include the answers in your final report.
2. **C1.** Flags overlay fix and regenerated `sim-mechanics.json`; accuracy from the data, through the generated `turn/accuracy.gen.ts`, with weather accuracy; hand-table data tests and Revival Blessing; then rerun the existing data checks.
   - Expect existing damage and expectation tests to move because of the accuracy change. Update them with the reason.
3. **C3.** Resolver fixes 1–12 above, as specified in the M7c plan's C3. One commit. If the diff gets too large to review, split it into C3a (Sash/Sturdy, powder, guards, ally hit, Protect-last) and C3b (the rest).
4. **C4.** Reducer, events and inference fixes 1–9 above, as specified in the M7c plan's C4. For the setter-only extension, add `setBy` to the timers. State snapshots without it must still load.
5. **Timing.** After C4, rerun the M7b A13 timing scenarios and record cold and warm ms (cli and device). Do not change the search caps.

## Done when

- C1, C3 and C4 are committed on top of `a90fdf4`.
- `npm test`, `npm run typecheck` and `npm run lint` are clean after each commit.
- Each listed defect has a regression test that failed on `a90fdf4`.
- `COVERAGE.md` is regenerated, and the existing gate test still passes. If a fix turns an entry into `gap` above the gate under the current weights, stop and report.

## Final report format (your last message)

- Commits: hash and subject for each.
- The C0 answers table: question, answer, source file and line.
- For each defect above: fixed (with its test name), or not fixed and why.
- Any new defect you found. Do not fix it unless it is in scope.
- Test count, and timing before and after.
- Anything in the M7c plan's C0–C4 text that turned out to be wrong.
