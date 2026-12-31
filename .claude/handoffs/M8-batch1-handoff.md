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
| `2c1cf22` | Fake Out is legal after a mid-turn switch-in | |
| `4a3444b` | Cotton Spore Speed drop is modelled | 1158 (102 files) |
| `7696438` | baseline run again | |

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
| winner, full turns, top-1 | 19.7% [15.4, 24.6] (57/289) |
| winner, full turns, top-3 | 37.0% [31.7, 42.2] (107/289) |
| loser, full turns, top-1 / top-3 | 20.9% / 39.4% |
| real lead pair top 1 / top 3 | 8.0% / 14.0% |
| level log-likelihood, beginner / intermediate | -3.181 / -3.102 |
| mean final posterior, beginner / intermediate | 0.432 / 0.568 |
| advise time, cold, median / max | 64 ms / 340 ms |
| double-Protect top-1 share | 5.0% |
| top-1 change with archetype stat points | 15.3% (11/72, 5 replays) |

Rerun: `npm run eval:replays -- --run-id <id> --report PHASE1-RESULTS.md --machine "<machine>"`.

## Fixed after the batch

- Fake Out was pruned on the turn after a mid-turn switch-in. A new `enteredMidTurn` flag stops that turn end from counting. `illegal-in-engine` turns went from 9 to 1; the one left is an attack on an ally, which the search excludes by default.
- Cotton Spore had no Speed drop. It is now in `TARGET_DROP` and tagged `lim:speed-drop-order`.

## Departures

- No fetch stop: S4 was already complete.
- Base is `3b7cb80`, not `f284a3a`. It also holds the crit and field-effect evidence fixes.
- One extra commit (`34a14a3`): the bug marked wrong turns as Mega choices and skewed the baseline.
- S6a also tags `scaryface`.
- `stickyweb` is not tagged (it affects entrants). `stringshot`, `toxicthread`, `syrupbomb` stay `gap`. Fake Tears is not tagged.
- `rescore` merges `stage` for each stat.
- S5 adds `BroughtRevealed` for the revealed own mons, clears the calc cache before each `advise`, and takes level likelihood from the pending policies in `observe`.
- S5 adds the flags `--dir`, `--out`, `--limit`, `--sensitivity`, `--report`, `--machine`, `--no-cache`.
- A partly observed turn matches any action in the hidden slot.
- The S6 copy of results to `~/.claude/plans/m8-results.md` is not done.
