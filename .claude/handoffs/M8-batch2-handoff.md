# M8 batch 2 handoff

Branch `main`, base `9a249d2` (the plan commit on top of `8d6ae8b`). Nothing is pushed. Stopped after S7f; S8 and S9 are not started.

Machine for every timing here: **Apple M1 Pro**, Node 25.9.0.

## Commits

| commit | content | tests at commit |
| --- | --- | --- |
| `3a98128` | S6b limit ranking | 1163 |
| `dad3fda` | S7b linear value weights (fit only) | 1169 |
| `62cefc0` | S7c level temperatures and prior (fit only) | 1172 |
| `5ccb685` | S7d hazard, item and status weights (fit only) | 1175 |
| `bc2ce30` | S7e preview weights (fit only) | 1178 |
| `3d26ede` | S7f apply fitted defaults | 1178 |
| `cdab2fa` | handoff | 1178 |
| the next one | hold back `itemLoss` and `screen`; reruns | 1178 |

vitest, typecheck, lint and coverage:report passed before each commit.

## Base check

The base was clean (1158 tests). The rebuilt S5 cache (`base-m1pro`) reproduced every agreement number in `PHASE1-RESULTS.md`, including the per-replay rows. Only times differ.

## Check these first

1. **The applied set does not pass the change rule.** Level temperatures, prior and `cure` together raise held-out winner-side likelihood but drop turn top-3 from 36.1% to 35.2%. Each passes alone. Dropping `cure` leaves the temperatures and prior, which keep top-3 at 36.1%. Not decided yet.
2. **Winner top-1 fell** from 19.7% (57/289) to 18.0% (52/289) across all replays. Top-3 is unchanged at 37.0%.
3. **Some switches are no longer advised.** Flatter opponent temperatures: the `search.test.ts` S5 switch into a Ground immunity goes from 9.9 EV to -1.7 (posterior mode). The test now pins the old temperature.
4. **The preview ranking is close to uninformative** about leads: log-likelihood -2.70 against -2.708 for a uniform guess over 15 pairs.

## Timings

| group | one pass | rest |
| --- | --- | --- |
| 1 (rescore) | 0.55 s over 667 turns (load 2.2 s) | search 31 s; full held-out confirmation 35 s |
| 2 (`observe`) | 2.8 s | 9 passes for the grid |
| 3 (full `advise`) | 47 s over the fit split | 144 trials on 6 processes, 1597 s; rerun on default linear weights 235 s |
| 4 (preview) | 3.4 s over 100 sides | search 26 s |
| S7f check | | 8 runs, 571 s |
| extra measures | | 385 s |

No pass came near 10 minutes. Cold `advise` median / max: 95 / 642 ms before the change, 86 / 436 ms after.

## Fitted values against defaults

Mean log-likelihood on the winner side, fit then held out. Group 1's held-out figure for the fitted weights is from the rescore; the full run gives -3.1270.

| group | parameter: old default to fitted | fit: old / fitted | held out: old / fitted | applied |
| --- | --- | --- | --- | --- |
| 1 | `ko` 40 to 57, `stage` x1 to x3, `tailwind` 12 to 96, `trickRoom` 15 to 30, `status` 1 to 0.5 | -2.847 / -2.819 | -3.075 / -3.121 | none |
| 2 | beginner T 25 to 50, intermediate T 12 to 40, prior ratio 1 to 0.25 (opponent likelihood) | -3.231 / -3.135 | -2.988 / -2.837 | all |
| 3 (on default linear weights) | `itemLoss` 8 to 0, `screen` 12 to 96, `screenHorizon` 3 to 4, `delayed` 0.8 to 0.6, `perishSwitchCost` 10 to 5, `confusion` 8 to 128, `cure` x1 to x3 | -2.847 / -2.841 | -3.075 / -3.055 | `cure` (`itemLoss` and `screen`/`screenHorizon` held back by hand) |
| 4 | `usageBlend` 0.5 to 0, `exposure` 0.8 to 0, `speed` 0.4 to 3.2, `synergy` 0.4 to 0 (lead-pair likelihood) | -2.696 / -2.682 | -2.715 / -2.569 | none (lead top-3 drops) |

Applied together, on the held-out winner side: turn log-likelihood +0.062 [+0.015, +0.102], opponent log-likelihood +0.150 [+0.068, +0.233], top-3 36.1% to 35.2%. With `itemLoss` and `screen` as well (the first S7f commit) it was +0.068 and 36.1%.

Need more data: `hazardEntries`, `sashBreak`, `hazardActive`, `choiceLock` (0% of fit turns), `accDropEquiv` (0.8%), `leechSeed` (1.3%). `itemGoneMin` = 0 changes 0 of 392 fit top-1s on the default weights and 1 on the group 1 weights.

## Limit ranking, top 5

Upper bounds, from 720 advised turns (272 close calls).

| limit | close-call share of all turns |
| --- | --- |
| `lim:secondary-def-drop` | 26.4% |
| `lim:unknown-replacement` | 11.7% |
| pivot order 50/50 (untagged; counted by the same pivot moves) | 11.7% |
| Focus Sash with two hits (untagged) | 10.7% |
| `lim:encore-effect` | 8.2% |

Proposed fixes for every limit above 3% are in `PHASE1-RESULTS.md`.

## Joint-term ablation

Intermediate level, term set to 0, change in that level's log-likelihood (beginner's three terms are already 0).

| term | fit | held out |
| --- | --- | --- |
| `focusFire` | -0.006 | +0.013 |
| `overkill` | -0.036 | -0.060 |
| `doubleProtect` | +0.011 | +0.010 |

Only `overkill` clearly helps (both intervals exclude 0). Top-1 moves by under 1 point for all three.

## Extra measures

`view: 'actual'` and `view: 'worst'` are within about 0.03 in log-likelihood and 2 points in top-3, with no consistent winner. Stat-point sensitivity: 11.1% (8/72) on the applied defaults, 6.9% with every fitted value of groups 1 to 3.

## Departures

- **Change rule.** The plan does not say which side or which unit. I used the winner side, one unit per default (temperatures and prior together, `screen` with `screenHorizon`), and required the passing units to pass together. `confusion` was held back because its optimum is not bracketed.
- **Fit data.** Every fit uses both sides of the fit split, partial turns included.
- **τ** is chosen from 41 log-spaced values at every point, not as a coordinate.
- **Grids** were extended where an optimum sat on an edge (`stage`, `tailwind`, `speed`, `screen`, `confusion`, `cure`), so some have more than 7 values.
- **Group 3** ran on group 1's fitted weights, as planned, although they were not applied. It was also scored on the default linear weights, and S7f used those.
- **Group 4** maximizes the lead-pair likelihood only; the revealed bring is reported. `coverage` is held at 1, because the term weights are only fixed up to a common scale.
- **S6b.** `lim:status-this-turn` counts the paralysis moves too, which the registry calls `handled` though the limit's note covers them. The two-hit Sash exposure is any Sash on the field.
- **Ally Switch** (5.8%) is on the old open list, but the registry calls it `handled` and names no limit. It needs a review, not a fix.
- **Tests.** Assertions that hard-coded old weights now read `TURN_CONFIG` or pin the old value. One `track.test.ts` case passed only because both likelihoods sat under the floor; it now uses two unmodeled moves.
- **Held back.** `itemLoss` and `screen`/`screenHorizon` pass the rule as written; they were restored to 8, 12 and 3 at the user's request (commit after the first handoff).
- **Commits** carry the `Claude Opus 5.5` trailer as instructed, although this batch was run by Claude Sonnet 5.6. The author is the repo's GitHub noreply address, set per commit.

## Rerun

The cache and fit outputs are in `tools/cli/out/` (gitignored).

```bash
npm run eval:replays -- --run-id <id> --machine "<cpu>"
npx tsx tools/cli/limit-rank.ts --eval tools/cli/out/eval-<id>.json
npx tsx tools/fit/group1.ts --run-id <id> --machine "<cpu>"
```

`group2.ts`, `group3.ts`, `group4.ts`, `check.ts` and `extras.ts` take `--machine`. Run `group1.ts` before `group3.ts`, and `group2.ts` and `group3.ts` before `check.ts`. The held-back run is `check.ts --hold "itemLoss,screen and screenHorizon"` on `bc2ce30` with the newer `check.ts`. `group1.ts` needs a cache made with the old defaults to reproduce these numbers, and the other fits start from whatever `TURN_CONFIG` holds: check out `bc2ce30` to reproduce them.
