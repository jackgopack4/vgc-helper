# Handoff: stepped search, phase 2 (step 2.2, desktop)

Plan: `.claude/plans/stepped-search.md`, step 2.2 (team preview without long blocks). Not done: step 2.1 (`observe`, waits for its device check), the device check of step 2.2, and phases 0, 3 and 4.

## Result

`createSelectJob(input, opts)` runs the team preview in units. `selectPreview` is that job run to the end.

| unit | what |
| --- | --- |
| my move | one `expectedDamage` call: one of my moves against one opponent |
| opponent move | one `expectedDamage` call: one likely opponent move against one of my mons |
| speed | the three `outspeedProb` calls of a cell |
| close | sort the moves of a cell and write it |
| finish | shrink, opponent weights, immunities; the matrix is ready |
| rank | `rankWith` |

A cell with an unusable set or an unknown species is one unit. A preview of the replay fixtures is 318 units at p50, 364 at most.

```ts
const job = createSelectJob(input, {profile: 'device'});
while (!job.step(1).done && now() - t0 < budgetMs);
```

- `step(maxUnits)` returns `{done, cellsDone, cellsTotal}`. `done` means `result()` is ready. The cell counts can be used for a progress bar.
- `step` runs nothing for 0, a negative count or NaN, as `TurnJob.step` does.
- `createPreviewJob` has the same `step`. Its `run(maxCells)` keeps its old meaning, with its old handling of NaN (runs to the end).
- `createSelectJob` itself is not a unit: it reads the input and builds the battle state, as `createPreviewJob` already did.

On the 100 team previews of the 50 replays (all have open sheets), step sizes 1, 7 and `Infinity` give the same options, matrix, warnings, names and option count as the old `selectPreview`, with the `cli` and the `device` profile. `run(1)` and `run(5)` give the same progress answers as before.

## Commits

| commit | what |
| --- | --- |
| `f3c1139` | frozen copies of `matrix.ts` and `select.ts` |
| `8b91342` | sub-units and `step`, `createSelectJob`, tests |

This file and its row in `.claude/README.md` are one more commit.

## Gates

| gate | before (`f7a9fa2`) | after |
| --- | --- | --- |
| `npm test` | 120 files, 1341 tests | 121 files, 1354 tests, all pass |
| `npm run typecheck` | pass | pass |
| `npm run lint` | pass | pass |
| `npm run coverage:report` | pass | pass, `COVERAGE.md` unchanged |

The "before" test counts are from the phase 1 handoff. `preview.test.ts` takes about 18 s alone. `build:bundle` was not run.

A bug put into the new matrix code on purpose made the equality test fail. The file was then restored.

## Unit costs on desktop

`node --jitless` (Node 25.9, Apple M1 Pro), `device` profile, 100 previews, calc cache cleared before each. Measured with a throwaway script outside the repo. The table is the third of three runs; their p50 and p99 agree. Times in ms:

| unit | n | p50 | p99 | max |
| --- | --- | --- | --- | --- |
| setup (`createSelectJob`, not a unit) | 100 | 0.54 | 11.3 | 11.3 |
| my move | 10824 | 0.27 | 1.10 | 12.2 |
| opponent move | 10520 | 1.16 | 5.77 | 20.4 |
| speed | 4440 | 0.08 | 0.28 | 0.95 |
| close | 4440 | 0.01 | 0.01 | 0.53 |
| finish | 100 | 0.32 | 1.06 | 1.06 |
| rank | 100 | 2.81 | 4.44 | 4.44 |
| whole preview | 100 | 188 | 244 | 244 |

## For the device check (step 2.2, point 4)

Log the cost of each unit on the case preview. The device numbers below are estimates from the plan's device ratio of 15 to 25, not measurements:

- **`rank`** is about 40 to 70 ms at p50, above a 28 ms frame budget. If the device confirms it, split `scoreAllOptions` by bring-4 group, as the plan says.
- **Opponent-move units** are about 90 to 145 ms at p99, and the largest about 0.3 to 0.5 s. One unit holds one calc per candidate and forme. It can be split the same way as the table calls of the turn job (phase 1 handoff, "Unit costs").
- **Setup** is small at p50, but its largest value here is about 0.2 to 0.3 s. It can sit behind the same loading screen as the bundle load.

## Departures from the plan

None changes a result.

1. `matrix.ts` is frozen too (`reference-matrix.ts`). `select.ts` is only a few lines, so without this the equality test would run the new matrix code on both sides.
2. The test compares `calcs.computed + calcs.hits`, the number of calc calls. The split between the two depends on what is in the shared cache.
3. The test runs both profiles; the plan does not name one.
4. `createSelectJob` reads the options when it is made, not after the matrix is built.
5. `previewInputs()` is in `tools/stepped/test/positions.ts`. It builds each input as `previewRecord` in `tools/cli/eval-replays.ts` does.
