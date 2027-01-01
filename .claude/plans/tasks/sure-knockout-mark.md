# Fix: a "sure knockout" that the engine does not believe must say so

Bug N4 of `handoffs/bughunt-report-2.md`.

**Problem.** `143-204% (OHKO 100%) | engine: 100% avg, KO 0%` on a Focus Sash holder carries no mark. `differs` in `tools/cli/ranges.ts` compares averages with a margin of 1, and the Sash leaves 1%, so 99% counts as equal. 108 such lines in 100 replays on `main` at `b39e779` (batches 2 and 3).

**Change.** When the range reads as a sure or likely knockout and the engine's chance is clearly lower, the line gets "(range is before other effects: …)" with its cause, whatever the averages are. The causes exist already. Decide the threshold from the 108 lines: an accuracy below 100% is shown already and is no reason for a mark.

**Tests.** A Focus Sash holder at full HP; the same one at 99%, which has no mark; a plain sure knockout with no mark; a move with 90% accuracy with no mark.

**Done:** `bughunt` on the 120 logs reports no unmarked `range-vs-engine` line. If some remain, list them by cause.
