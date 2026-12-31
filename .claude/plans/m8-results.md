# M8 results

This file replaces `~/.claude/plans/m8-results.md` from `m8-cli-replay-eval.md`. The measured tables also sit in `PHASE1-RESULTS.md` at the repo root.

## Limit ranking (S6b)

Run `base-m1pro`: 720 advised turns, both sides; 272 are close calls (top-2 EV gap under 5).
Exposure counts a turn where the limited move is in a legal action of either side or was observed, or (for items and abilities)
a holder is on the field. **This is an upper bound on how often a limit could change the top choice, not a measured top-1 change.**
Intervals are 95% seeded bootstrap over replays.

| limit | turns exposed | close-call turns | share of all turns | close-call share of all turns | verdict |
| --- | --- | --- | --- | --- | --- |
| lim:secondary-def-drop | 492 | 190 | 68.3% [58.3%, 78.0%] | 26.4% [21.2%, 31.4%] | follow-up |
| lim:unknown-replacement | 228 | 84 | 31.7% [21.2%, 42.9%] | 11.7% [7.0%, 16.9%] | follow-up |
| pivot-order-50-50 | 228 | 84 | 31.7% [21.2%, 42.9%] | 11.7% [7.0%, 16.9%] | follow-up |
| sash-two-hits | 234 | 77 | 32.5% [23.8%, 41.9%] | 10.7% [7.0%, 15.1%] | follow-up |
| lim:encore-effect | 140 | 59 | 19.4% [10.2%, 29.7%] | 8.2% [3.8%, 13.5%] | follow-up |
| ally-switch | 98 | 42 | 13.6% [5.4%, 22.2%] | 5.8% [1.9%, 10.0%] | follow-up |
| lim:speed-drop-order | 94 | 34 | 13.1% [6.7%, 20.6%] | 4.7% [2.2%, 7.8%] | follow-up |
| imprison-perish-trap | 70 | 33 | 9.7% [3.1%, 17.9%] | 4.6% [1.5%, 8.3%] | follow-up |
| flat-screen-value | 46 | 16 | 6.4% [2.1%, 12.1%] | 2.2% [0.7%, 4.4%] | listed |
| lim:status-this-turn | 49 | 13 | 6.8% [1.9%, 13.1%] | 1.8% [0.5%, 3.5%] | listed |
| lim:knock-off-later-hit | 52 | 12 | 7.2% [1.1%, 15.7%] | 1.7% [0.0%, 4.1%] | listed |
| substitute | 28 | 12 | 3.9% [0.3%, 8.6%] | 1.7% [0.3%, 3.6%] | listed |
| lim:yawn-flat | 22 | 10 | 3.1% [0.0%, 7.7%] | 1.4% [0.0%, 3.6%] | listed |
| lim:ancient-power-boost | 16 | 9 | 2.2% [0.0%, 5.1%] | 1.3% [0.0%, 2.9%] | listed |
| random-bench-and-eject | 18 | 7 | 2.5% [0.0%, 6.9%] | 1.0% [0.0%, 2.6%] | stays open |
| sash-after-knock-off | 14 | 4 | 1.9% [0.0%, 5.4%] | 0.6% [0.0%, 1.6%] | stays open |
| lim:screen-breaker-later | 12 | 3 | 1.7% [0.0%, 4.4%] | 0.4% [0.0%, 1.2%] | stays open |
| long-term-weather-terrain | 6 | 1 | 0.8% [0.0%, 2.6%] | 0.1% [0.0%, 0.4%] | stays open |
| air-balloon-pop | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| charge-boost | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| damp | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| evasion-moves | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| final-gambit-and-counters | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| healing-wish | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| toxic-corrosion | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| trace-doodle | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |

### Follow-up items (close-call share above 3%)

**`lim:secondary-def-drop` (26.4%).** Give a landed Defense or Special Defense drop to the hits that come after it in the same turn. `resolvePair` already mixes a status that lands early into the slower actor's damage; do the same for a drop: for each later hit on the target of the same category, take a second calc with the target's stage lowered and mix it by P(the dropper moves first) × P(lands) × chance. The secondaries involved are mostly 10–20% (Liquidation 20%, Shadow Ball and Flash Cannon 20% and 10%, Psychic and Earth Power 10%), so the change in value per turn is small and this exposure overstates it by the most. Measure the top-1 change on the replays before keeping the extra calc.

**`lim:unknown-replacement` (11.7%).** When a foe pivots, read the replacement as a mix over its unseen or benched mons instead of an unknown mon, weighted as the opponent policy weights a switch. Run the later hits against each (at most `maxUnknownBench`), so bench items, abilities and Focus Sash are seen. This costs one extra calc per later hit per bench mon.

**`pivot-order-50-50` (11.7%).** The exposed turns are the same as for `lim:unknown-replacement`, because the tool counts both by the pivot moves. It matters only when both mons of one side act around a pivot, which is rarer than this figure. Proposed fix: order the two by the same speed probability the resolver uses across sides, in place of the 50/50 split.

**`sash-two-hits` (10.7%).** `resolvePair` applies Focus Sash and Sturdy only when a single one-hit move can reach the mon. With two attackers on a full-HP holder, the first hit that lands cannot faint it. Proposed fix: with probability `sashP`, set the KO chance to P(two hits land) × P(the second faints a 1 HP mon), and keep the present formula for the rest. No extra calc is needed. The exposure is any Focus Sash on the field, so the true share of double hits on the holder is lower.

**`lim:encore-effect` (8.2%).** When Encore lands first and the repeated move is a Protect-family move that succeeds, block the later single-target and spread hits on that mon in the main resolve, not only in the extra run with the other actors passing. Resolve the two branches (Encore first or not) as separate pairs and mix them; this also reads the order against the other actors.

**`ally-switch` (5.8%).** The C12 list names Ally Switch without saying what is missing, and the registry now calls it `handled` (`moves.ts`, resolver `viaAllySwitch`). Proposed action: review it against `data/moves.ts`, then either write the remaining limit in the registry with a `lim:` test or drop it from the open list. No resolver change is proposed until then.

**`lim:speed-drop-order` (4.7%).** The Champions mod re-sorts after each action, so a Speed drop or paralysis that lands early can move a later actor. Proposed fix: let `outspeedProb` take a stage or status override, and for actors behind a Speed dropper mix the order with and without the drop by P(it lands first). The same override closes the paralysis half of `lim:status-this-turn`.

**`imprison-perish-trap` (4.6%).** Imprison is modelled. The open part is that Perish Song counts only Shadow Tag and an empty bench as trapped. Proposed fix: also read Arena Trap (grounded mons) and Magnet Pull (Steel types) in the trapped test. Most exposed turns have neither ability, so the real share is far lower than this figure.

Rebuild: `npx tsx tools/cli/limit-rank.ts --eval tools/cli/out/eval-<id>.json`.

## S7 weight fit

The fit tables, the changed defaults and the reruns are in `PHASE1-RESULTS.md`; the summary is in `.claude/handoffs/M8-batch2-handoff.md`.

## S8: the advanced level

Verdict: **design needed**, from switches. Numbers and method are in `PHASE1-RESULTS.md` under "S8". `advanced` is not implemented.

### Design

**1. Evidence (switches, opponent won, pooled).** Threatened mons switched on 16.7% of slots (42/251), other mons on 9.1% (27/296). The engine expects 4.3% and 4.1%: its switch rate has no threat term. Timing contrast +0.071 [+0.030, +0.112]; fit +0.071, held out +0.068. Where the opponent lost it is +0.010 [-0.051, +0.063]. **Correction:** on 82 fresh replays the effect appears in both groups (+0.055 where the opponent won, +0.107 where it lost), so it is not only something winners do. The bars detect a doubling and can miss 1.5 times, and one feature was tested.

**2. Stage 1, no search.** Do this first.
- Add `features.switchThreat` to `LevelConfig`, and in `slotPolicy` (`turn/opponent.ts`) use `pSwitch = min(switchMax, switchRate + switchThreat * threatKO(x, idx))`. `threatKO` is already computed for Protect and the `DamageTable` memoizes it, so this adds no calcs for a mon that has Protect.
- Fit `switchRate`, `switchThreat`, `protectBase`, `protectMax` and `protectThreat` together. Both kinds are off in their overall rate, and the engine overreacts to threats on Protect (34.9% expected against 20.3% seen).
- Keep `protectMax + switchMax` under 1, so that moves keep a share.
- No value is proposed from these 50 replays: they were used to find the effect. Fit on fresh ones.

**3. Stage 2, depth 2.** `simulateTurn(state, myJoint, oppJoint)` as a forward model, with `depth: 2` and `beamWidth: 8` from `TURN_CONFIG.levels.advanced`. Over stage 1 it adds: predicting my action, hitting the likely switch-in, and a partner Protect on a switch.

**4. Cost.** Today, on an Apple M1 Pro: 89 ms median and 440 ms maximum per cold `advise` over the 720 replay turns, with 104 damage calcs median (681 maximum) and 31 turns over 250 ms. A sample of 140 turns had 528 pairs median (1,704 maximum). A full beam (8 of my joints times 8 of theirs, each child searched as 8 by 8) adds 4,096 pair resolutions, about 8 times today's median, and up to 64 new damage tables. A linear guess is several hundred ms more, well over the 250 ms budget. A 3 by 3 first ply adds 576 pairs, about one more search. The calcs per child are the unknown. Measure them before building depth 2, and do not lower the search caps to pay for it.

**5. Test it must pass.** Held-out opponent log-likelihood improves over stage 1 on replays that were not used here.

## Decisions

User decisions:
- Replay logs are public Bo3 logs, anonymized and committed in `fixtures/replays/`.
- S7 added a pure `rescore` export to the core.
- `itemLoss`, `screen`/`screenHorizon` and `cure` were fitted and then held back.

The change rule S7f used: one unit per default (temperatures and prior together, `screen` with `screenHorizon`). A weight whose optimum is not bracketed is not applied. A unit is applied when, on the held-out winner side, the log-likelihood it was fitted on improves and top-3 does not drop, and the passing units must pass together.

S8 bars, fixed before the first run, decided on the opponent who won: a list fault is over 10% of observed actions unlisted; a rate fault is a rate error of 0.03 or more with an interval excluding 0; a timing contrast of 0.05 or more with an interval above 0 means "design needed"; otherwise an upper end under 0.10 means "no design needed", and anything else is "undecided". **Verdict: design needed** (above).

## Departures

The measured tables are not copied here: they are in `PHASE1-RESULTS.md`. The contract asked for the same content in both files.

- `parseCommand` returns an extra `command` field. (`M8-S0-S3`)
- `hpTolerance.replay = 0.5` was added. (`M8-S0-S3`)
- The CLI also has `--cold`, `quit`/`exit`, and `/end` to close a paste. (`M8-S0-S3`)
- The parser's `actions` are raw per-slot records, and `observed` is the `ObservedMine` form. (`M8-S0-S3`)
- `-mega` emits no event; the forme comes from `detailschange`. (`M8-S0-S3`)
- Any `[from]` on a move line means it was not a choice. `twoturn` is emitted on `-prepare` only. (`M8-S0-S3`)
- A weather's source falls back to the last mover, and a `-heal` item or ability belongs to the healed mon. (`M8-S0-S3`)
- Stat changes over 6 stages are split into several events. (`M8-S0-S3`)
- Stat-point archetypes are chosen by nature. The contract did not say how. (`M8-S0-S3`)
- The F1b fix has no failing test: the reducer already rejects the case. (`M8-S3b`)
- F4 also changed `infer/calcmon.ts`, so that a Mega forme uses its own ability. (`M8-S3b`)
- After a slot swap the parser keys actions by each mon's position at the start of the turn. (`M8-S3b`)
- An Ally Switch test starts in the other order. (`M8-S3b`)
- The parser also replaces free text in `||` and `-hint` lines and blanks custom avatars. (`M8-S3b`)
- The parser emits no reveal for a fainted mon. (`M8-S3b`)
- A lost target for mirror species was fixed in the parser. (`M8-S3b`)
- Tests were updated for planned behaviour changes. (`M8-S3b`)
- The Encore order fix applies to moves not made before the Encore; the planned cause holds only for base Gen 9. (`M8-S4`)
- The fetch tool also drops a log with no result line, and `--count` counts written logs. (`M8-S4`)
- The implementer ran the fetch, at the user's request, with 50 replays instead of 40. (`M8-S4`)
- No fetch stop, and the base also holds the crit and field-effect evidence fixes. (`M8-batch1`)
- One extra commit fixed turns wrongly marked as Mega choices. (`M8-batch1`)
- S6a also tags `scaryface`, and does not tag `stickyweb` or Fake Tears. (`M8-batch1`)
- `rescore` merges `stage` for each stat. (`M8-batch1`)
- S5 adds `BroughtRevealed`, clears the calc cache before each `advise`, and takes level likelihood from the pending policies. (`M8-batch1`)
- S5 has extra flags, and a partly observed turn matches any action in the hidden slot. (`M8-batch1`)
- The change rule's side and unit were the implementer's choice (see Decisions). (`M8-batch2`)
- Every fit uses both sides of the fit split, partial turns included, and τ comes from 41 fixed values. (`M8-batch2`)
- Grids were extended where an optimum sat on an edge. (`M8-batch2`)
- Group 3 ran on group 1's fitted weights, which were not applied, and was also scored on the defaults. (`M8-batch2`)
- Group 4 maximizes the lead-pair likelihood only, with `coverage` held at 1. (`M8-batch2`)
- `lim:status-this-turn` also counts the paralysis moves, and Sash exposure is any Sash on the field. (`M8-batch2`)
- Tests that hard-coded old weights read `TURN_CONFIG` or pin the old value. (`M8-batch2`)
- S8 reads the contract's "badly explained" as three faults (list, rate, timing), because a low likelihood on switch turns cannot decide. (`M8-batch3`)
- S8 fits its own shift for each split's timing contrast. (`M8-batch3`)
- `team <file or URL>` was planned for the CLI; only a pasted team works. (`M8-batch3`)
- The commits of batches 2 and 3 carry the `Claude Opus 5.5` trailer as instructed, whichever model ran them. (`M8-batch2`, `M8-batch3`)

## Handed to M9

Each item was checked against the code on 2026-12-31. "Added by S8" marks the new ones.

### For M9 itself (bundle and device)

1. Cache keys use `JSON.stringify` on the hot path: `calc/damage.ts:18-19`, `infer/evidence/speed.ts:14` and `infer/query.ts:92`.
2. `advise` is one blocking call. Run it from a deferred or chunked callback.
3. Hot loops use `.map`, `.reduce` and `.flatMap`.
4. The `device` profile's caps are a guess and the on-device budget is not measured. On an Apple M1 Pro, 29 of 720 cold replay turns (4.0%, maximum 428 ms) already exceed 250 ms with the `cli` profile.
5. `npm run build:bundle` points to `tools/build-bundle/build.mjs`, which does not exist. The bundle size has not been measured since M7.
6. `fixtures/cli/walkthrough.txt` can be the script for "the Lens output matches the CLI output".
7. `npm audit` reports 6 vulnerabilities (3 moderate, 3 critical). Nobody has looked at them. Check whether any is in a package that ends up in the bundle.

### Engine follow-ups (not M9 work; for the next engine milestone)

1. The eight limits above 3% close-call exposure, with the fixes proposed in `PHASE1-RESULTS.md`. The figures are upper bounds, so measure the top-1 change before keeping a fix.
2. `ally-switch` needs a registry review, not a fix.
3. **The preview ranking does not predict leads:** log-likelihood -2.70, against -2.708 for a uniform guess over 15 pairs. The fit found no weights that pass the change rule, so the terms may need work, not only the weights.
4. **Flatter opponent temperatures changed the advice.** Some switches that answered a likely move are no longer advised. `search.test.ts` S5 pins the old beginner temperature (25) to keep testing that switch.
5. The fitted temperatures and prior help where the opponent lost (+0.150 held-out) and may hurt where the opponent won (-0.057, interval includes 0).
6. **Fetch fresh replays before any new fit.** The 18 held-out replays have been used for several decisions and no longer give an unbiased check. The user runs `replays:fetch`.
7. Weights that need more data: `hazardEntries`, `sashBreak`, `hazardActive`, `choiceLock`, `accDropEquiv`, `leechSeed`. `confusion` is not identified: its optimum was at the edge of the grid. The fitted values that were not applied are in the "Not applied" table of `PHASE1-RESULTS.md`; the held-back ones are a user decision, not a to-do.
8. `focusFire` and `doubleProtect` show no clear gain in the opponent model. `overkill` does.
9. Depth 1 has no future value. A double Protect is the top choice on 5.7% of turns.
10. Usage priors are Reg M-C. Re-run `data:build` when `stats/2026-12` is published, then repeat the evaluation.
11. The fitted values describe Showdown play, which may differ from the game.
12. The CLI's `team` takes pasted text only, not a file or a URL.
13. Added by S8. **Build `advanced`, stage 1 first:** a threat term on the switch rate, as designed under "S8" above. Built after M8 and **off** (`features.switchThreat` 0 in every preset): `tools/fit/switch.ts` holds the rule for turning it on. Fitted on 82 fresh replays it missed that rule (+0.0217 [-0.0021, +0.0397]) and lowered top-3 agreement; see "Switch threat term" in `PHASE1-RESULTS.md`. To try again: widen the grid (three values are on its edges) and judge on replays fetched later.
14. Added by S8. **Both rates are off where the opponent won:** switches are expected too rarely (+0.084) and Protects too often (-0.043). Fit `switchRate`, `protectBase` and `protectMax` on fresh replays.
15. Added by S8. **The engine overreacts to threats on Protect** (contrast -0.149, interval all below 0). Fit `protectThreat`.
16. Added by S8, **fixed after M8**. Was: a spread move that names one target is read as unlisted.** `obsMatches` (`turn/levels.ts`) requires the listed action's target kind to equal the observed `foe`, so it never matches a `spreadFoes` action, although its comment says spread moves match by name. 11 of the 13 unlisted actions. They give no level evidence.
17. Added by S8, **fixed after M8** (`MoveUsed.targetAlly`). Was: with the same species on both teams, an opponent's move on its partner is read as a move on mine. `targetOf` (`turn/track.ts`) looks in my team first. 1 case.
18. Added by S8. A deliberate attack on its own partner is not enumerated (`allowAllyAttacks: false`). 1 case.
