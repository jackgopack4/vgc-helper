# M8 S3b handoff

Plan: `~/.claude/plans/m8-s3b-fixes.md`. Repo: `~/specs/vgc helper/vgc-helper`.

## Commit

`d73b3cb` "M8 S3b: replay parser and core fixes from S0–S3 review", on `main`, base `b7f9796`. Not pushed.

## Gates at the commit

- `npx vitest run`: 1111 tests in 94 files pass (base: 1090 in 92).
- typecheck (core and tools), lint, coverage:report: clean. `COVERAGE.md` did not change.

## 12 public Reg M-D Bo3 logs

Same 12 ids as the S0–S3 review (`gen9championsvgc2026regmdbo3-27367` + 49146, 49310, 49754, 49868, 50109, 50250, 50461, 50527, 50795, 51073, 51262, 51431). Downloaded to a temp folder, then deleted.

| | Before (`b7f9796`) | After |
|---|---|---|
| Logs that fold in both views | 11 | 12 |
| Invalid events | 0 | 0 |
| Turn views: full / partial / none | 128 / 31 / 7 | 146 / 29 / 7 |
| `UnknownLine` | 8 | 0 |
| `AbilityMismatch` | 4 | 0 |
| `InferenceContradiction` | 1 | 4 |
| `ObservedActionUnmodeled` | 3 | 3 |
| Lines that keep a player name after anonymize | 31 | 0 |
| Logs whose events change after anonymize | 0 | 0 |

The "after" turn counts are higher partly because one log no longer stops at turn 5.

## Open: the 4 contradictions

All are in log 50795, turns 8 and 11, after the point where the old code stopped. Both turns have the same shape: Whimsicott uses Encore, then the target (Ceruledge) uses Protect. The likely cause is that the core's speed evidence reads the turn order with Protect's +4 priority, while Showdown keeps the priority of the move the target chose before Encore. This is a reading of the events, not a tested cause. It is not in the S3b plan and is not fixed.

## Departures from the plan

1. **F1b has no failing test.** The reducer already rejects a `SwitchedIn` whose `replaces` mon has fainted, so the case in the plan cannot happen. The guard in `turn/track.ts` is in, and its test also passes on the old code. All other new test groups fail on the old code.
2. **F4 also changes `infer/calcmon.ts`.** Open-sheet candidates carried the sheet ability (Flower Veil) into the Mega forme. That caused the contradiction. A Mega forme now always uses its own ability, for attack and defense. The mismatch warning is skipped only for a Mega forme with its own ability.
3. **F2, choice slots.** After a swap, the parser keys `observed` and `actions` by each mon's position at the start of the turn. Without this the partner's move overwrote the Ally Switch choice.
4. **F2, existing test.** `test/turn/allyswitch.test.ts` now starts odd-count cases with the pair in the other order, because earlier uses swap them.
5. **F3, more than the plan lists.** `||text` lines ("… is ready for game 2.") and `-hint` also get free-text replacement. A custom avatar (`#name`) is blanked.
6. **F7, fainted mons.** The parser emits no reveal for a fainted mon. Toxic Debris activates on the knock-out hit, and the core rejected that event, which stopped two logs.
7. **Parser bug fixed on the way.** A move aimed at the other side's mon with the same nickname lost its target (mirror species). Anonymizing made this common.
8. **Tests updated for planned behaviour:** locked move is now a choice (F8), Trace reveals both mons (F7), `TurnEnded` appears at `upkeep` (F1), no `url` and no nicknames (F3).

## Limits

- A player whose name equals a species or move name would have that field replaced by `p1` or `p2`.
- A Trace holder that later shows the copied ability will warn `AbilityMismatch`.

## Not part of this commit

The terrain fix (field-setter abilities and the `terrain` command) is still uncommitted in the worktree: `commands/parse.ts`, `state/reducer.ts`, `test/state/field-setters.test.ts`. It was stashed for S3b and restored after, with one merge in the `MoveUsed` case of `reducer.ts`. With it, 1117 tests pass and typecheck, lint and coverage:report are clean.
