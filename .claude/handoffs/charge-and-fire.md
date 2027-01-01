# Handoff: a two-turn move that fires at once (bug N1)

Task: `plans/tasks/charge-and-fire.md`. Branch `charge-and-fire` from `5e19825`, local only.

## The sign
`-prepare|ATTACKER|…` followed by `-anim|ATTACKER|…` before the next action means the move fired at once. In every log (`fixtures/replays`, `fixtures/replays-fresh`, the 120 bug hunt logs) `-prepare` comes three ways:

| Move | Fired at once (`-anim`) | Charged (no `-anim`) |
|---|---|---|
| Electro Shot | 21 | 2 |
| Solar Beam | 8 | 0 |
| Phantom Force | 0 | 7 |

## The change
Only `case '-prepare'` in `tools/replay/parse.ts`. When the move fired, it emits `twoturn` with `false` instead of the move's name. Sending `false`, not nothing, also clears a charge that `MoveUsed` set because the state shows no weather that explains the shot (Power Herb, Mega Sol). The reducer is unchanged.

## Results
- 120 bug hunt logs: a move fired at once 17 times in 8 logs. "Still charging after the turn it fired", counted for each side's view: 32 before, 0 after. With the 132 fixture logs too: 29 times in 15 logs, 52 before, 0 after. Replays that stop with an error: 4 before and after.
- Tests: `tools/replay/test/charge.test.ts` (10 synthetic cases, both sides). The 6 fired-at-once cases fail on the old parser. The 4 charging cases pass on both.
- Gates: `npm test` (139 files, 1577 tests), `npm run typecheck`, `npm run lint` and `npm run coverage:report` pass.

## A typed `Archaludon used Electro Shot` in rain
Not wrong: `MoveUsed` skips the charge when the state holds rain, and typed input sends no `twoturn` event. The fault came only from the parser's event.

## Noticed, not changed (from reading the code, not tested)
A typed move gets the charge rule from the weather alone. So a typed Solar Beam by a Mega Sol holder, without sun, would stay charging (`state/reducer.ts`, `MoveUsed`). `chargesNow` in `turn/resolve.ts` does look at the attacker's own sun.
