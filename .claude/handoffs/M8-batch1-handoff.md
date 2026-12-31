# M8 batch 1 handoff (2026-12-31)

Repo: `~/specs/vgc helper/vgc-helper`, branch `main`. Nothing from this batch is pushed.

## Commits

| commit | content | tests at commit |
| --- | --- | --- |
| `fa1f29d`, `afe08ae`, `fbc331c` | S4a, S4b, S4c (done and pushed before this batch; 50 fixtures) | |
| `e42446b` | S6a limit tag fix | 1139 |
| `277ad5c` | S7a rescore export | 1144 |
| `34a14a3` | parser fix: Mega flag carried to a later turn (not in the batch) | |
| `083c5d3` | S5 eval:replays | 1154 (101 files) |

Typecheck, lint and coverage:report pass at the head. Coverage gate failures: 0.

## S6a tags, before and after

| moves | before | after |
| --- | --- | --- |
| moonblast, snarl, strugglebug, spiritbreak, mysticalfire, playrough, bittermalice, tropkick, breakingswipe, lunge, chillingwater, mistball, paleowave, skittersmack | `lim:secondary-def-drop` | handled |
| icywind (0.0150), electroweb (0.0027), rocktomb (0.0011), bulldoze, drumbeating, lowsweep, mudshot, pounce | `lim:secondary-def-drop` | `lim:speed-drop-order` |
| scaryface (0.0004) | handled | partial, `lim:speed-drop-order` |
| Def and SpD droppers (shadowball, psychic, earthpower, flashcannon, liquidation, crunch and others) | `lim:secondary-def-drop` | unchanged |

Partial and deferred entries: 134 to 121.

## `outcomes` size

716 kB of JSON for one turn (132 joints by 12 opponent joints, pivot scenario). The baseline cache for 100 sides is about 196 MB in `tools/cli/out/` (gitignored).

## S5 baseline (50 replays, 100 sides)

Full tables are in `PHASE1-RESULTS.md`.

| measure | value |
| --- | --- |
| winner, full turns, top-1 | 19.0% [14.8, 23.8] (55/289) |
| winner, full turns, top-3 | 36.0% [30.8, 41.0] (104/289) |
| loser, full turns, top-1 / top-3 | 20.9% / 39.0% |
| real lead pair top 1 / top 3 | 8.0% / 14.0% |
| level log-likelihood, beginner / intermediate | -3.157 / -3.087 |
| mean final posterior, beginner / intermediate | 0.435 / 0.565 |
| advise time, cold, median / max | 62 ms / 377 ms |
| double-Protect top-1 share | 5.1% |
| top-1 change with archetype stat points | 13.9% (10/72, 5 replays) |

Rerun: `npm run eval:replays -- --run-id <id> --report PHASE1-RESULTS.md --machine "<machine>"`.

## Open bug, not fixed

Fake Out is pruned on the turn after a mid-turn switch-in. `turnsActive` increases at `TurnEnded` for a mon that entered during that turn (switch or pivot), and `turn/actions.ts` drops first-turn moves when `turnsActive > 0`. The game allows Fake Out there. 8 of the 9 `illegal-in-engine` turns have this cause. The ninth is an attack on an ally, which the search excludes by default.

Fix it before S7 fits weights, then run S5 again.

## Departures

- No fetch stop: S4 was already complete.
- Base is `3b7cb80`, not `f284a3a`. It also holds the crit and field-effect evidence fixes.
- One extra commit (`34a14a3`): the bug marked wrong turns as Mega choices and skewed the baseline.
- S6a also tags `scaryface`.
- `cottonspore` stays `handled`, but its Speed drop seems not to be modelled. `stickyweb` is not tagged (it affects entrants). `stringshot`, `toxicthread`, `syrupbomb` stay `gap`. Fake Tears is not tagged.
- `rescore` merges `stage` for each stat.
- S5 adds `BroughtRevealed` for the revealed own mons, clears the calc cache before each `advise`, and takes level likelihood from the pending policies in `observe`.
- S5 adds the flags `--dir`, `--out`, `--limit`, `--sensitivity`, `--report`, `--machine`, `--no-cache`.
- A partly observed turn matches any action in the hidden slot.
- The S6 copy of results to `~/.claude/plans/m8-results.md` is not done.
