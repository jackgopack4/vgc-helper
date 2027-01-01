# Engine fixes from the replay test drive: handoff

Plan: `plans/engine-fixes.md`. Branch `engine-fixes`, from `7ab9f03`. Local commits only: nothing pushed or merged. Steps 0 to 7 are built. Every commit passed `npm test`, `npm run typecheck`, `npm run lint` and `npm run coverage:report`.

## Commits

| Step | Commit | What |
|---|---|---|
| 1 | `9f671f3` | An opposing Pokémon has the ability of the forme it is in (`turn/oppability.ts`) |
| 2 | `b776f46` | Armor Tail, Queenly Majesty, Friend Guard, Sweet Veil, Magic Bounce and Damp are read from the Pokémon that is there when the move lands |
| 3 | `08da939` | A priority move that the opponent level knows is blocked counts for nothing |
| 4 | `3378e9f` | Ally Switch has no target, so it is listed once |
| 6 | `6991d9a` | `teams` command: both open sheets |
| 6 | `d8d8977` | Engine average and KO chance beside each range; a switched-in Intimidate counts |
| 6 | `d31c456` | A KO range of zero is not printed |
| 6 | `08ca998` | The used item and the Mega forme's ability are named; `opp` for a species on both teams |
| 6 | `7995738` | Why an action is missing, why Throat Chop stops a move, "the replay is over" |
| 6 | `1f74907` | `--level worst`: the likely plays are weighed as `why` weighs them |
| 7 | `c94d12a` | Lens bundles |

## Tests

Each new test was run against the source before its commit and failed there, except those that pin behaviour that must not change: in `oppability.test.ts` 5 of 12 fail on the old source, in `blockedpriority.test.ts` 1 of 2. All of `occupant.test.ts` (6), `allyswitch-target.test.ts` (2) and `tools/cli/test/display.test.ts` fail on the old source.

Existing tests changed, each for intended behaviour:
- `turn/order.test.ts`: a closed-sheet Garchomp's Mega Levitate now counts only when it acts.
- `turn/latehazard.test.ts`: U-turn is aimed at the other foe, because a moving Garchomp Mega Evolves out of Rough Skin.
- `tools/cli/test/report.test.ts`: the turn 5 line now also says why Kingambit has no action.

## Step 5: measurements

51 replays, Apple M1 Pro. "Start" is `7ab9f03`. `8cb26ab` is before the Sitrus Berry change, which had not been measured: it moves winner top-1 from 17.6 to 17.3 and nothing else in this table.

| After | Winner top-1 / top-3 | Loser top-1 / top-3 | Beginner LL | Intermediate LL |
|---|---|---|---|---|
| `8cb26ab` | 17.6 / 37.4 | 22.1 / 41.8 | -3.11876 | -2.98646 |
| start | 17.3 / 37.4 | 22.1 / 41.8 | -3.11876 | -2.98646 |
| step 1 | 17.6 / 37.7 | 21.7 / 41.4 | -3.11876 | -2.98646 |
| step 2 | 17.6 / 37.7 | 21.7 / 41.4 | -3.11876 | -2.98646 |
| step 3 | 17.6 / 37.7 | 21.7 / 41.4 | -3.11876 | -2.98395 |
| step 4 | 17.6 / 37.7 | 21.7 / 41.4 | -3.12050 | -2.98596 |

Partial turns, before to after step 4: winner top-3 62.3 to 63.9 (top-1 39.3 throughout); loser top-1 32.4 to 35.2, top-3 53.5 to 59.2. Level top-1 (14.0% beginner, 16.3% intermediate, 670 turns) did not change.

### The stop rule was met

Over steps 1 to 4 the beginner log-likelihood fell by 0.0017 (-3.11876 to -3.12050). Winner top-3 rose 0.3. All of the fall is the 9 turns on which the opponent used Ally Switch:

| Level | Sum over those 9 turns | Sum over all other turns | Total |
|---|---|---|---|
| Beginner | -3.522 | +2.358 | -1.164 |
| Intermediate | -3.206 | +3.542 | +0.335 |

Before step 4 the move was listed once for each foe, so it had about double the chance, and the old score was helped by that fault. The planner accepted the result. Nothing was tuned.

### `advise` time

Apple M1 Pro, the four runs of `eval:replays` one after another with no other test or evaluation running. Lens Studio was open and used under half of one core, and the one-minute load was about 3 to 5.

| | Median | Maximum | Damage calcs, median / maximum |
|---|---|---|---|
| Branch start `7ab9f03`, two runs | 108 and 106 ms | 540 and 533 ms | 104 / 681 |
| Last code commit `c94d12a`, two runs | 104 and 104 ms | 526 and 532 ms | 104.5 / 822 |

The time did not change measurably. The highest count of damage calcs rose from 681 to 822.

### Fake Out (full policy, marginal chance, before to after)

| Case | Turns | Really used | Beginner | Intermediate |
|---|---|---|---|---|
| Nothing blocks it | 85 | 51.8% | 14.3 to 14.3 | 32.2 to 31.9 |
| Armor Tail or Queenly Majesty on my side | 11 | 0% | 13.3 to 13.3 | 10.6 to 2.5 |

Open turns with no Fake Out in the kept intermediate plays: 11 to 12. Turns with none kept at either level and used: 4, unchanged. "Before" equals the plan's numbers. The beginner level does not know abilities, by design.

### When a stone holder Mega Evolves

| Action | Mega Evolved | Stayed | Plan had |
|---|---|---|---|
| Any other move | 57 | 15 | 58 / 6 |
| Protect | 7 | 16 | 8 / 16 |
| Fake Out | 3 | 3 | 3 / 3 |

The table reads the replays only, so no code change affects it, and it does not change step 1, which is the user's rule.

Counting rule: each side of each replay once. An action is a chosen move by a Pokémon whose sheet item is a Mega Stone, while its side had no Mega Evolution before that turn. A side has used it after any action with the `mega` flag, or by a species named `-Mega`. An action by a species already named `-Mega` without the flag is skipped. Protect is Protect, Detect, Spiky Shield, Baneful Bunker, King's Shield, Burning Bulwark, Silk Trap or Obstruct.

"Stayed" with a move that is neither Protect nor Fake Out (the replay is `gen9championsvgc2026regmdbo3-` and the number):

| Replay | Side | Turn | Pokémon | Move |
|---|---|---|---|---|
| 2736801428 | p1 | 2 | Garchomp | Earth Power |
| 2736801428 | p1 | 3 | Garchomp | Earth Power |
| 2736801428 | p2 | 5 | Golisopod | Iron Head |
| 2736803956 | p1 | 3 | Metagross | Psychic Fangs |
| 2736807740 | p2 | 1 | Garchomp | Earth Power |
| 2736808922 | p2 | 2 | Tyranitar | Dragon Dance |
| 2736809190 | p2 | 6 | Raichu | Feint |
| 2736814864 | p2 | 2 | Swampert | Wave Crash |
| 2736817473 | p1 | 4 | Staraptor | Close Combat |
| 2736819071 | p2 | 4 | Staraptor | Tailwind |
| 2736830140 | p1 | 1 | Garchomp | Earth Power |
| 2736830140 | p1 | 2 | Garchomp | Earth Power |
| 2736830140 | p1 | 3 | Garchomp | Earth Power |
| 2736830140 | p1 | 4 | Garchomp | Power Gem |
| 2736830763 | p1 | 5 | Charizard | Heat Wave |

### `drive-1`: first choice and its value

| Turn | Before | After |
|---|---|---|
| 1 | Trick Room + Ancient Power (Mega) at Volcarona, +84.3 | same, +77.5 |
| 3 | Fake Out + Psychic at Volcarona, +6.7 | same, +5.7 |
| 4 | Flare Blitz + Psychic at Raichu, +33.3 | same, +33.8 |
| 7 | Hyper Voice + Fake Out at Incineroar, +25.6 | Hyper Voice + Fake Out at Raichu, +20.2 |
| 10 | Hyper Voice + Camerupt Protect, +49.2 | same, -3.0 |

Turn 10 (row 17): the choice is still first. Its value comes from two plays, 11.1% each, worth +126.9: Basculegion's Flip Turn or Wave Crash into Camerupt, with Raichu's Focus Blast into the protecting Camerupt, so both attacks miss Sylveon. The plays that knock Sylveon out first are worth -41 (14.2%, 14.2% and 10.3% among those shown). The next choices are worth -17.1 and -17.7, which is why a choice worth -3.0 stays ahead. The plan asks for no further change for this.

## Departures from the plan

- **Step 4, KO range of zero.** The plan leaves it out in `turn/job.ts`. That fails 103 stepped-search equality tests, because the frozen `reference-advise.ts` still writes it. The planner chose to hide it in the CLI only (`d31c456`). `job.ts` and the JSON are unchanged. No Lens script outside the bundles reads `koPct`.
- **`teams`** is a command of the CLI alone, as the plan asks, so `help` does not list it. The skill names it.
- **Range marker.** A range is marked "before other effects" when the engine's average is outside the sum of the hits (the low end scaled by accuracy, both ends capped at the HP left), or when it gives a KO chance that the hits cannot reach. A difference that stays inside that band is not marked.
- **`opp`** is added to names in the text output only. The JSON `parts.target` keeps the plain species.

## Not verified

- The Lens was not tried on a device or in Lens Studio. The bundles are built and the tests pass; the time on SPECS of the new ability reader was not measured.
- The changes to replay numbers are small, and no held-out set of fresh replays was run.
- Range lines still do not work out turn order, and with three or more hits on one holder only the first two are combined with Sitrus Berry.
- The chat skill was not tried again with a live session.

## Open

- Row 15 (an opposing Fake Out that the search never sees) and the Fake Out weight wait for the user, as the plan says.
- Row 6 (usage data for Reg M-D) is the dated item in `PROJECT-NOTES.md`.
