# M8 S4 handoff (2026-12-31)

Repo: `~/specs/vgc helper/vgc-helper`, branch `main`. S4a to S4c are pushed. The evidence fix 3b7cb80 is pushed too. Plan: `~/.claude/plans/m8-s4.md`.

## Commits
- `dc239b4` Encore order fix (pushed before S4).
- `fa1f29d` S4a: two more Encore tests.
- `afe08ae` S4b: fetch CLI (`npm run replays:fetch`).
- `fbc331c` S4c: fixtures.

## State
- Gates pass: 1132 tests, typecheck, lint, coverage:report.
- The 12-log check after S4a: 0 `InferenceContradiction`.

## Fixtures (`fixtures/replays/`, 50 logs + index.json)
- Split: fit 32, holdout 18. Winner side: p1 25, p2 25.
- Logs with: Mega 48, Trick Room 12, Tailwind 15, weather 22.
- 410 turns, 0 unreliable. 100 folds (both views, `hpRounding: 'floor'`), 0 errors.
- Observed turns (per player): full 538, partial 132, none 150.
- No player name from the search rows appears in any log.

## Warning totals
- Parser: `UnknownLine` 3, `UnmodeledVolatile` 2.
- Fold: `InferenceContradiction` 13, `ObservedActionUnmodeled` 16.
- `3b7cb80` fixes crits, Cloud Nine, auras, Helping Hand and Gale Wings in inference: contradictions 13 to 4, tests 1138.
- The 4 left are turn orders against guessed stat points for "me" (logs do not carry them). The turn search was not checked for these five effects.

## Departures
- S4a: the plan's cause (`onOverrideAction` keeps the old order) holds for base Gen 9 only. The Champions mod calls `queue.changeAction`, which uses the new priority. The `dc239b4` fix skips only moves made before the Encore.
- S4b: also drops a log with no result line. `--count` counts written logs. `index.json` rows carry the source URL.
- The implementer ran the fetch (user request), with `--count 50` instead of 40, so that the fit split is at least 30.
