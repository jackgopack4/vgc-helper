# Handoff: stepped search, phase 1

Plan: `.claude/plans/stepped-search.md`, "Phase 1". Phases 0, 2, 3 and 4 were not touched.

## Result

`createTurnJob(state, opts)` runs the turn search in units. `advise` is that job run to the end. With `opts.first` the job also gives a provisional answer from a smaller search, and the full search reuses its pairs.

On the 720 replay positions, step sizes 1, 7 and `Infinity` give the same result as the old `advise` (except `stats.calcCalls`, `calcComputed` and `tableEntries`): device profile on every position, cli profile on every tenth position of each replay. The first answer equals the old `advise` run with the first caps.

## Commits

| commit | what |
| --- | --- |
| `ea02e29` | frozen copies of `advise` and `riskNote`, positions helper |
| `5ea1b5a` | `topOf`, `policyPrefetch`, `runPrefetch` |
| `29b656e` | `riskNote` split into eight rules and `pickNote` |
| `3d2569c` | `turn/job.ts`; `advise` drives it |
| `ac59caa` | equality, first-answer, cancel and restart, prefetch tests |
| `0a697ae` | `tools/stepped/units.ts` and the unit costs |

This file and the README row are one more commit.

## Gates

| gate | before (`34fdbca`) | after |
| --- | --- | --- |
| `npm test` | 109 files, 1203 tests | 120 files, 1341 tests, all pass |
| `npm run typecheck` | pass | pass |
| `npm run lint` | pass | pass |
| `npm run coverage:report` | pass | pass |

The test run went from about 40 s to about 94 s (Apple M1 Pro). The six `equal-*` and two `first-*` files take 55 to 75 s each and run in parallel.

The core still bundles with esbuild for ES2021 (1203 KiB minified). `build:bundle` was not run.

## Unit costs

Full tables are in `PHASE1-RESULTS.md`, "Stepped search, phase 1". `node --jitless`, Apple M1 Pro, 160 states:

| phase | p50 ms | p99 ms | max ms |
| --- | --- | --- | --- |
| setup | 0.03 | 0.05 | 0.23 |
| policy | 0.26 | 3.33 | 19.52 |
| joints | 0.03 | 0.72 | 7.45 |
| firstPairs | 0.70 | 2.93 | 12.29 |
| firstAnswer | 0.00 | 2.01 | 9.65 |
| fullPairs | 0.62 | 1.55 | 21.80 |
| fullAnswer | 0.00 | 2.31 | 7.83 |

**The "Done when" limit of step 1.6.** Against the pair numbers of the same run (p99 1.87 ms, so 3.74 ms; max 21.8 ms) every phase passes. Against the plan's own figure for the pair max (about 7 ms), 10 units are over, the same ones in three runs:

- 7 table calls in `policy`, 7.4 to 19.5 ms. The largest is one `DamageTable.opp` call of 5 calcs.
- 2 Crit risk rules, 9.7 and 7.8 ms.
- 1 table call in `joints`, 7.5 ms.

Splitting a table call by candidate and forme is left to the device check, as the plan says.

## Departures from the plan

None changes a result of the search.

1. `risk.ts` is frozen too (`reference-risk.ts`). Without it the equality tests would run the new risk rules on both sides.
2. `policyPrefetch` does not list the queries in a second place. It runs `listActions`, `threatKO` and `flinchValue` against a table that records calls (`recordingTable`). `preScorePrefetch` does the same with `preScore`, one action at a time.
3. Listing the calls of a level, or of the joints, is its own unit. So is building the provisional result.
4. The job types are in `turn/types.ts`. `job.ts` also exports `preScore` and `preScorePrefetch`, for the prefetch test.
5. `advise` drops a `first` key from its options, so it never does provisional work.
6. With `NoDecision`, `provisional()` stays undefined: the result is final after one step.
7. The sharded tests share `tools/stepped/test/shards.ts`, and `job.test.ts` imports the frozen `advise` from `tools`.

## What phase 2 needs

- Copy `selectPreview` to `tools/stepped/test/reference-preview.ts` **before** changing `preview/select.ts`.
- Still to write: sub-units and `step` in `createPreviewJob`, `createSelectJob`, `tools/stepped/test/preview.test.ts`, the `matrix.test.ts` change.
- `observe`: the device check of step 2.1 comes first. `TurnJob.oppDists()` was not added. The job keeps the full distribution of each level it uses; in a fixed mode that is one level, so `observe` would have to compute the others.
- The positions helper `tools/stepped/test/positions.ts` can be reused.

## For phase 3

- With first caps set, the provisional answer has a `SearchTruncated` warning by design.
- Mark the answer on screen as stale when `job.state` is not the current state.
- `progress().pairsDone` and `pairsTotal` count pairs of the full search only.
- Step 3.2 (the expected first-answer key in the cases bundle) is not done.
- **Risk for the 3 s target.** Before the first pair, the job runs the policy of both levels and the joint order for the full caps (about 17 ms of `--jitless` time, mean). The first answer took 102 ms at p50 and 185 ms at most. At the plan's device ratio of 15 to 25 that is about 1.5 to 2.6 s, and up to 4.6 s. This is an estimate from replay states that are not the slow cases; the device check decides.
