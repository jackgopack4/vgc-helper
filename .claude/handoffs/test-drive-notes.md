# Replay test drive: problems found

Kept while the user steps through replays. Dig into the open ones after the drive. Add a row as each problem shows up.

Replay: `fixtures/replays/gen9championsvgc2026regmdbo3-2736801094.log`, as `p1`, saved as `drive-1` (private; its `report` holds the turn flags).

## Open

| # | Turn | Problem | What is known | To look at |
|---|---|---|---|---|
| 6 | 1 | Usage data is for another regulation. | `data/usage-regmc.json` is M-C; the replay is M-D. Not checked: how much this moves the opponent model. | Whether M-D usage is available. |
| 15 | 7 | **Engine:** their Raichu's Fake Out is given no chance at all, on its first turn out. | None of the 14 weighed plays has it. It is on the open sheet and `turnsActive` is 0. From reading `turn/opponent.ts`, it likely scores too low to reach the kept plays. | The opponent model's Fake Out score and `oppTopK`. A faster Fake Out also stops mine. |
| 17 | 10 | The top choice needs a 1%, paralyzed Sylveon to move after two faster opponents. The user rejected it outright. | The opponent model gives real weight to plays that ignore the 1% Sylveon (11% each for Focus Blast into a protecting Camerupt). No Guard (row 11) adds to it. | How the opponent model weighs a certain knockout on a nearly fainted target. |

## Fixed during the drive

| Turn | Problem | Commit |
|---|---|---|
| 1 | `why` showed only average damage, with no range or knockout chance. | `2db44f0` |
| 1 | Sitrus Berry healed between two hits whatever the order, so a real knockout read 0%. It was also ignored in the chance of being knocked out before moving. | `a816058`, bundles `6e80af0` |
| 1 | The new ranges showed damage from a priority move that Armor Tail blocks. | `2db44f0` |
| 2 | The new ranges showed damage through Protect and Wide Guard. | `41b8ba5` |
| 3 | Range lines added the damage of a Pokémon that a Fake Out flinches, and warned of a knockout that could not happen. | `87a726f` |
| 4 | Range lines gave a knockout chance without the move's accuracy (Zap Cannon read as 95%, and hits half the time). | `1f351c5` |
| 4 | Range lines gave a miss chance that No Guard removes after the Mega. | `14c44b7` |
| 6 | Range lines ignored Ally Switch (and Follow Me, Rage Powder), showing hits on the wrong Pokémon. | `d5f5f3e` |

## Fixed after the drive

Row numbers are those of the open list as it was. See `engine-fixes-handoff.md`.

| # | Turn | Problem | Commit |
|---|---|---|---|
| 1 | all | A replay showed no moves, and not the opponent's six. `teams` prints both open sheets. | `6991d9a` |
| 2 | 1 | The opponent model gave weight to Fake Out aimed at a side with Armor Tail. | `08da939` |
| 3 | 1 | Damage ranges ignored what happens earlier in the turn. Each range now has the engine's average and KO chance beside it, and a switched-in Intimidate counts. | `d8d8977` |
| 4 | 1 | Two hits on one target had no chance. The engine's figure is now beside each range. | `d8d8977` |
| 5 | 2 | The advice label said `(KO 0%)` (hidden in the CLI; the JSON keeps it). | `d31c456` |
| 7 | 3 | The board said `item used` without naming the item. | `08ca998` |
| 8 | 3 | **Engine:** Armor Tail and the other side-wide abilities were read from the Pokémon that started in the slot. | `b776f46` |
| 9 | 3 | Range lines ignored which of two Fake Outs moves first. The range line still does not work out turn order; the engine's figure beside it does, and marks the range. | `d8d8977` |
| 10 | 4 | Ally Switch read as an attack on the partner. | `3378e9f` |
| 11 | 4 | **Engine:** the opposing Pokémon did not get the ability of its Mega forme (No Guard). | `9f671f3` |
| 12 | 4 | A target whose name is on both teams read the same either way. | `08ca998` |
| 13 | 6 | Ally Switch was listed once for each target. | `3378e9f` |
| 14 | 6 | Refusing Hyper Voice after Throat Chop gave no reason. | `7995738` |
| 16 | 8 | `next` said only `(nothing seen)` when an action was blocked. | `7995738` |
| 18 | end | After the last turn, `why` said nobody was on the field. | `7995738` |
| | | With `--level worst`, the likely opponent plays were not weighed as `why` weighs them. | `1f74907` |

## Not verified

- The Lens was not tried on a device or in Lens Studio.
- With three or more hits on one holder, only the first two are combined with the Sitrus Berry.
