# Handoff: a replay goes on after Revival Blessing (bug N2)

Task: `plans/tasks/revival-blessing.md`. Branch `revival-blessing` from `65e55e0`, local only.

## Added
- Event `Revived {side, species, hpPct, hp?}`: the only way back for a fainted Pokémon. `HpChanged` for one is still `ActorFainted`.
- Command `<mon> revived 50` (or `77/155` on my side), both sides, undone by `undo`.
- The parser emits it for `-heal … [from] move: Revival Blessing`. New state field `SideState.revived`.

## What a faint changed, and what the revival does
Source: Showdown `3d04c821`, the ref `tools/replay/parse.ts` cites.

| Faint changed | On revival | Source |
|---|---|---|
| Fainted, HP 0 | Healthy, HP from the event (the game gives half) | `sim/battle.ts:2838-2853` |
| Status, boosts, volatiles | Stay cleared | `sim/battle.ts:2633` (`clearVolatile`), `:2850` |
| Count of fainted allies | Does **not** go down; a second faint adds again. `faintedCount` adds `revived` (Supreme Overlord, Last Respects) | `sim/battle.ts:2618` raises `totalFainted` and nothing lowers it; `data/moves.ts:10103`, `data/abilities.ts:4742` |
| Brought | Unchanged: still one of the four | A faint never removed it |
| Slot | Goes to the bench. If its own position is still empty, the game sends it straight in; the log then has a `switch` line | `sim/battle.ts:2840` |
| Mega | Stays Mega; the side has used its Mega | Champions `formeChange` (`data/mods/champions/scripts.ts`) sets no `formeRegression` for a Mega; `sim/battle-actions.ts:1962` stops a second one. None of 260 Mega faints in the logs reverts |
| Aegislash, Castform, Morpeko forme | Back to the base forme. Palafin is left as it was | `clearVolatile` sets the base species |
| Used or removed item | Stays used or removed | The faint and revival code restores no item |

Without a switch line, the state only says "not fainted, on the bench". In typed use, say `switch` if the game sends it straight in.

## Results
- 7404481 runs to turn 13 of 13, as p1 and p2. Over 252 logs (`fixtures`, 120 bug hunt) the only replay that still stops is 7465204 (Illusion).
- 12 new tests, all failing on the old source.
- Gates: `npm test` (144 files, 1609 tests), `npm run typecheck`, `npm run lint` and `npm run coverage:report` pass.

## The search today
It does not choose or foresee a revival. `legalActions` offers Revival Blessing as a status move with no effect, and with **foe** targets (`m:revivalblessing:f0`/`f1`) although the move targets its user. A fainted Pokémon stays out of the search until the revival is entered.

## Noticed, not changed
- The foe targets above (`turn/actions.ts`).
- `set <mon> hp 50` in `tools/cli/position.ts` also unfaints. It is a correction of the board, so it adds nothing to the fainted count.
