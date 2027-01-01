# Fixes from the 20-replay bug hunt: handoff

Plan: `plans/replay-fixes.md`. Branch `replay-fixes`, from `22cb93e`. Local commits only: nothing pushed or merged. Steps 1 to 5 are built. Every commit passed `npm test`, `npm run typecheck`, `npm run lint` and `npm run coverage:report`.

## Commits

| Step | Commit | What |
|---|---|---|
| 2 | `fe0eb43` | Knock Off knockouts replay; Hospitality goes to its holder; a partner's Round is no speed evidence |
| 3 | `c392d05` | `what if` takes every play the app prints |
| 4 | `d7eee91` | Causes beside a differing range; a pivot in words; no KO chance on a move with no damage |
| 1 | `4c87eaf` | The search picks the opponent plays it weighs by slot ("balanced"); `likely` and `why` show full chances |
| 5 | `9e497f2` | Lens bundles, core `4c87eaf` |
| 5 | this commit | This handoff and the two bug lists |

Steps 2 to 4 were committed before step 1, while the step 1 question was open. The planner accepted that.

## Departures from the plan

1. **"Balanced" instead of "spread"** (agreed with the planner). `k` times, take the play whose two actions have the most of their own chance still uncovered (each counted up to 1/k), then take 1/k off both; a tie goes to the likelier play; each pick weighs 1/k. No constant is tuned, and both slots are treated alike. Spread failed the stop rule on the holdout and did worse than the old rule there, and its second slot matched the full list worse than the old rule did. The rule is used at every cap, the first answer included.
2. **The rule was found by comparing on the same replays it is reported on.** The 20 bug hunt replays are the check that it was not fitted to the saved ones.
3. **"An action at 1/k or more is always kept" has one exception**, accepted by the planner: see Known limits.
4. **Step 4 is in the CLI only.** The frozen `reference-advise.ts` holds its own `partsOf`, so `turn/job.ts` still gives a part the KO chance of the whole turn, and the JSON and the Lens show it. The pivot wording is also CLI only; `actionLabel` is unchanged.
5. **A printed part ("Name: Move") without "(Mega)" now means no Mega** in `what if`. A typed part without a colon still matches either.
6. Step 2 added an `outOfOrder` field to the `MoveUsed` event for Round. After You and Quash also change the order and are not handled.
7. Range causes are shown only when the range already differs. "May leave first" does not work out who moves first.

## Step 1: which plays are weighed

Reference: the likeliest 48 plays with `maxPairs` raised (they hold 99.4 to 99.6% of the chance). "Loss" is how much value, by the reference, the first choice gives up. "TV" is how far each slot's action chances are from the full list's (slot 1 / slot 2; lower is better). The comparison script scores every rule from one matrix of all plays, and was not kept.

The replay set is 50 logs in `fixtures/replays` and 120 turns at every sixth (the plan's 51 and 123 may be a miscount). The **holdout** is the 20 bug hunt logs, 52 turns at every sixth. Every turn was run too, because 52 turns are few: the step 2 fixes let two holdout replays run further, which changes which turns are every sixth, and moved the old rule's holdout loss at 8 from 1.87 to 0.88.

Every turn:

| Set (turns), cap | Rule | Same first choice | Mean loss | Worst tenth, from | TV |
|---|---|---|---|---|---|
| Saved (720), 8 | likeliest (old) | 80% | 1.53 | 5.1 | .181 / .180 |
| | spread | 83% | 1.06 | 2.6 | .123 / .227 |
| | **balanced** | 87% | 0.55 | 0.7 | .102 / .099 |
| Saved, 6 | likeliest | 78% | 2.11 | 7.4 | .220 / .219 |
| | spread | 78% | 1.50 | 5.5 | .169 / .275 |
| | **balanced** | 86% | 0.69 | 2.0 | .143 / .137 |
| Saved, first answer (60 joints, 2 plays, 120 pairs) | likeliest | 64% | 5.68 | 21.1 | .445 / .425 |
| | spread | 61% | 6.94 | 24.6 | .428 / .510 |
| | **balanced** | 68% | 4.24 | 14.1 | .376 / .363 |
| **Holdout** (310), 8 | likeliest | 87% | 0.96 | 1.3 | .176 / .174 |
| | spread | 83% | 1.22 | 4.4 | .121 / .221 |
| | **balanced** | 88% | 0.58 | 0.8 | .101 / .099 |
| **Holdout**, 6 | likeliest | 81% | 1.62 | 4.4 | .210 / .214 |
| | spread | 77% | 2.27 | 6.4 | .167 / .277 |
| | **balanced** | 85% | 0.67 | 1.0 | .143 / .138 |
| **Holdout**, first answer | likeliest | 62% | 6.72 | 24.8 | .428 / .422 |
| | spread | 61% | 7.94 | 32.4 | .415 / .522 |
| | **balanced** | 65% | 4.00 | 16.6 | .368 / .359 |

Every sixth turn (the plan's method):

| Set (turns), cap | Rule | Same first choice | Mean loss | Worst tenth, from |
|---|---|---|---|---|
| Saved (120), 8 | likeliest / spread / **balanced** | 75 / 83 / 89% | 2.04 / 0.78 / **0.41** | 6.9 / 2.2 / 0.6 |
| Saved, 6 | | 74 / 73 / 87% | 2.91 / 1.87 / **0.45** | 11.8 / 6.1 / 1.0 |
| Saved, first answer | | 56 / 62 / 62% | 7.38 / 5.73 / **4.80** | 26.1 / 19.8 / 15.4 |
| **Holdout** (52), 8 | | 90 / 73 / 88% | 0.88 / 1.54 / **0.39** | 0.0 / 6.1 / 0.1 |
| **Holdout**, 6 | | 81 / 77 / 79% | 1.77 / 2.40 / **0.76** | 4.8 / 7.9 / 2.2 |
| **Holdout**, first answer | | 62 / 60 / 62% | 5.93 / 7.06 / **4.15** | 17.4 / 24.7 / 17.2 |

Stop rules, all met: mean loss at least a third lower at 6 and 8 on both sets; winner top-3 did not fall; median `advise` time did not rise by 10%.

### `eval:replays` (50 logs, both sides)

| | Winner top-1 / top-3 | Loser top-1 / top-3 | Beginner LL | Intermediate LL |
|---|---|---|---|---|
| Before (`22cb93e`) and after steps 2 to 4 | 17.6 / 37.7 | 21.7 / 41.4 | -3.121 | -2.986 |
| After step 1 | 18.3 / 38.8 | 22.5 / **39.4** | -3.121 | -2.986 |

The loser's top-3 fell by 2 points on fully seen turns (103 to 98 of 249). The plan's stop rule is on the winner's. Partial turns: winner top-3 63.9 to 62.3, loser 59.2 to 60.6.

### `advise` time and cost

Apple M1 Pro, nothing else of this work running; Lens Studio was open and used under one core. Cold calc cache, all 720 decision states of the saved replays, two runs of each, old and new in turn.

| Profile | Median ms, old → new | Maximum ms | Damage calcs, median / maximum | Distinct plays kept per level, median | Distinct plays over both levels, median / maximum |
|---|---|---|---|---|---|
| `cli` (cap 8) | 103 → 100 to 102 | 536-582 → 531-539 | 105 / 822 → 110 / 918 | 8 → 6 | 10 / 16 → 10 / 16 |
| `device` (cap 6) | 82 → 86 | 290-299 → 317-320 | 100 / 608 → 105 / 680 | 6 → 5 | 8 / 12 → 9 / 12 |

No search was truncated.

### Unit costs (`tools/stepped/units.ts`)

160 states, device profile with a first answer, Node 24 `--jitless`, Apple M1 Pro, one run each (load average 5.6 to 7.3 at the start).

| | Old | New |
|---|---|---|
| "sort and pair plan" unit, where the picking runs, p50 / max ms | 0.41 / 1.01 | 0.73 / 1.72 |
| Longest unit without pairs, ms | 213 (one table call), next 55 | 19 (a table call) |
| Units in `fullPairs` | 48,341 | 54,214 |
| Time to the first answer, p50 | 102 ms | 104 ms |
| Time to the full answer, stepped, p50 | 274 ms | 295 ms |
| Job with `step(Infinity)`, no first answer, p50 | 270 ms | 280 ms |

The picking adds no long unit. **With a first answer, the full answer takes about 8% longer**: the first answer's two plays are no longer always among the full search's, so fewer of its pairs are reused. The old long table calls did not come back in the new run; that is likely noise, not a gain.

## Other steps

- **Step 2.** Both replays (`…7378947`, `…7411234`) run to the end. Only Hospitality names a holder in `[of]` on a heal in the saved logs. The `…7435376` contradiction was the Round order described above.
- **Step 3.** 0 unreadable plays in the 20 replays. `tools/cli/test/printed.test.ts` does the same for 8 saved replays.
- **Bug hunt.** 183 findings on `22cb93e`, 110 now (`bughunt-report.md`).
- **Test drive row 15** (Raichu's Fake Out given no chance) is fixed. Row 17 stays open.

## Tests

Each new test was run against the source before its change and failed there, except these, which pin behaviour that must not change: in `commands/printed.test.ts` "still reads a switch"; in the new `topOf` block of `turn/opponent.test.ts` "are the whole list, unchanged" (the block's other four fail on the old source), and "topOf is what oppPolicy weighs".

Existing tests changed, each for intended behaviour:
- `turn/opponent.test.ts`: the weighed list is no longer the head of the full list.
- `tools/cli/test/display.test.ts`: `--level worst` compares with the full list of the worst level.
- `tools/cli/test/reasons.test.ts`: `analyze` takes the turn options.

## Known limits

- **An action at 1/k or more can be missed** because both slots cannot switch to the same Pokémon, so that pair is not in the list. It holds wherever every pair exists. **0 violations in 23,040 real lists** (every decision state of the saved replays, both levels, `cli` and `device`, k 1, 2, 3, 4, 6, 8, 12, 16; a one-off sweep that is not in the suite). `turn/opponent.test.ts` pins a made-up list that shows it; the suite's real lists are those of one scenario, at both levels.

## Not verified

- The Lens was not tried on a device or in Lens Studio. The bundles were rebuilt; no timing was taken on SPECS.
- The loss numbers are measured by the engine's own values with 48 plays, not by what happened.
- The "may leave first" and Sturdy causes have no test against a real replay.
