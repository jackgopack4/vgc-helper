# M8 batch 3 handoff (2026-12-31)

M8 is done. Nothing is pushed. M9 is not started.

Branch `main`, base `56842ed`. Machine for every timing: **Apple M1 Pro**, Node 25.9.0.

## Commits

| commit | content | tests at commit |
| --- | --- | --- |
| `3205003` | S8: measure opponent switches and Protects | 1193 |
| `ab2a790` | S9: results, walkthrough and handed-to-M9 list | 1194 |
| the next one | this handoff | 1194 |

vitest, typecheck, lint and coverage:report passed before each commit. The base check gave 1178 tests and a clean tree.

## S8 verdict: design needed

Headline group (opponent won), pooled over 50 replays.

| | switch | Protect |
| --- | --- | --- |
| rate error | +0.084 [+0.054, +0.113] | -0.043 [-0.076, -0.010] |
| timing contrast | +0.071 [+0.030, +0.112] | -0.149 [-0.212, -0.086] |
| unlisted share | 0 of 69 | 0 of 80 |
| list fault bar | not met | not met |
| rate fault bar | **met** (too rare) | **met** (too often) |
| timing verdict | **design needed** | no design needed |

- Threatened mons switched on 16.7% of slots (42/251), others on 9.1% (27/296). The engine expects about 4% for both.
- Fit split +0.071, held out +0.068. Where the opponent lost the contrast is +0.010 [-0.051, +0.063].
- The bars detect a doubling and can miss an effect of 1.5 times. One feature was tested.
- No bar, feature or cut-off was changed after the first run.
- The design page is in `plans/m8-results.md`: a switch threat term first (no search), then depth 2. `advanced` is not implemented.

## Checks

- **Slot counts matched the table in the plan:** headline 69 / 80 / 475 (624), other 58 / 97 / 384 (539).
- All 127 observed switches happened before any move of their turn, so none was forced.
- Hidden slots of mons that fainted unseen: 25 headline, 82 other. They count as "no". The plan's "84 in the other group" is these plus 2 cut off by the game's end.
- **The final evaluation matched `fitted3-m1pro`** (`cmp.mjs` printed `same`). Run `final-m1pro`: 88 ms median, 428 ms maximum, 29 of 720 turns over 250 ms.

## Walkthrough

Run **piped**, three times. It was not typed by hand. All structural checks passed, and there was no unexpected `!` line.

| run | advise times, turns 1 to 6 (ms) |
| --- | --- |
| 1 | 244, 205, 200, 156, **290**, 46 |
| 2 | 250, 204, 192, 162, 227, 52 |
| 3 | 242, 201, 197, 172, 242, 48 |

One time is over 250 ms (run 1, turn 5). This is a miss on the Apple M1 Pro. The pass/fail limit applies to an Apple M4 Max, which was not measured. Load average was 5 to 6 during the runs.

To play it by hand:

1. Run this.

```bash
npm run cli -- --cold
```

2. Type `team`, paste the team from `fixtures/cli/walkthrough.txt`, then type `/end` on its own line.
3. Type the lines that follow `/end` in that file, one at a time. `end` alone means "end turn", and `quit` leaves. When a species is on both teams, say `my Kingambit` or `opp Kingambit`.

## Final verification

| item | result |
| --- | --- |
| `npm test` (more than 1178), typecheck, lint | pass, 1194 tests |
| `coverage:report` | 0 gate failures, no diff |
| walkthrough passes, times recorded against the 250 ms rule | passes; one time over on the M1 Pro |
| final evaluation covers 50 replays and matches `fitted3-m1pro` | pass |
| a before-and-after row for each changed default | pass |
| `git diff 56842ed -- packages/vgc-core/src fixtures/replays` is empty | pass |

Skipped: the 250 ms check on an Apple M4 Max, and typing the walkthrough by hand.

## Handed to M9

- **Dropped:** none.
- **Changed:** the device item now quotes the final run (29 of 720 turns, maximum 428 ms).
- **Added (items 13 to 18 of the engine follow-ups):** `advanced` stage 1; the two rate faults; `protectThreat`; two core bugs; the missing ally attacks.
- **Core bugs found, not fixed:**
  - `obsMatches` (`turn/levels.ts`) reads a spread move that names one target as unlisted. 11 of 13 unlisted actions.
  - `targetOf` (`turn/track.ts`) reads an opponent's move on its partner as a move on mine when both teams have the species.
- **Not verified:** "the bundle size has not been measured since M7" is taken from the plan.

## Departures from the batch 3 plan

- Each split fits its own shift `b` for the timing contrast. The plan says one per test and does not mention splits.
- The S8 report adds an "option closed" column, lists the unlisted actions although there is no list fault, and records the forced-switch check.
- The walkthrough test leaves out the final `quit` line, as `main` does.
- In the master plan, "Still open for M8" now reads "Settled by M8".
- Commits carry the `Claude Opus 5.5` trailer as instructed; this batch was run by Claude Sonnet 5.6. The author is the repo's GitHub noreply address, set per commit.

## Decisions for you

1. Push the three commits?
2. Run the walkthrough on an Apple M4 Max, where the 250 ms limit applies, or accept the M1 Pro figures?
3. Schedule `advanced` stage 1? It needs fresh replays first, from `replays:fetch`.
4. Fix the two core bugs before M9, or with the next engine milestone? Fixing them changes opponent likelihoods, so the evaluation would need to be repeated.
