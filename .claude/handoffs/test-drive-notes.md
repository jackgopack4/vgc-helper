# Replay test drive: problems found

Kept while the user steps through replays. Dig into the open ones after the drive. Add a row as each problem shows up.

Replay: `fixtures/replays/gen9championsvgc2026regmdbo3-2736801094.log`, as `p1`, saved as `drive-1` (private; its `report` holds the turn flags).

## Open

| # | Turn | Problem | What is known | To look at |
|---|---|---|---|---|
| 1 | all | A replay shows no moves, and not the opponent's six. | `state` prints items and abilities only. The teams were read by hand from the log's lines before the first turn. | A command that prints both open sheets. |
| 2 | 1 | The opponent model gives 7% to Fake Out aimed at a side with Armor Tail. | The move is blocked, so the play is wasted. The engine scores it as no damage. | `turn/opponent.ts`: how blocked priority moves are weighted. |
| 3 | 1 | Damage ranges ignore what happens earlier in the turn. | Ancient Power reads 98-117% while the average reads 72%, after Struggle Bug lowers Special Attack. A header line says so. Turn 6: a switch to Incineroar shows Wave Crash at 83-107% without its Intimidate, beside an engine knockout chance of 77%. | Whether the ranges can use the engine's own per-hit figures. |
| 4 | 1 | Two hits on one target get a combined range and no chance. | `tools/cli/ranges.ts` does not work out turn order. The engine's figure appears only as `KO n%` on the average line. | Print the engine's `koMe` next to the combined range. |
| 5 | 2 | The advice label says `(KO 0%)`. | `turn/job.ts` gives a KO range for every attack, zero included. | Leave it out when both ends are zero. |
| 6 | 1 | Usage data is for another regulation. | `data/usage-regmc.json` is M-C; the replay is M-D. Not checked: how much this moves the opponent model. | Whether M-D usage is available. |
| 7 | 3 | The board says `item used` without naming the item. | Seen on Incineroar after it switched in (White Herb). | `tools/cli/board.ts`. |
| 8 | 3 | **Engine:** Armor Tail keeps blocking priority after Farigiraf switches out, and (from reading the code) would not block when it switches in. | `what if` Fake Out plus Farigiraf to Camerupt: their Fake Out on Incineroar does nothing. With the ability removed it does 13%, and that play reads -9.7 instead of +7.5. The whole choice moves from -18.9 to -17.9. | `turn/resolve.ts`, the blocker check takes the actor that started in the slot. |
| 9 | 3 | Range lines ignore which of two Fake Outs moves first. | Only Fake Out against a non-Fake Out user is treated as flinching. | `tools/cli/ranges.ts`. |
| 10 | 4 | Ally Switch reads `Ally Switch → Incineroar (KO 0%)`, as if it were an attack on the partner. | Same family as row 5. | Labels in `turn/job.ts` and `tools/cli`. |
| 11 | 4 | **Engine:** the resolver ignores No Guard from a Mega forme, before and after the Mega. Zap Cannon still hits 50% of the time and Focus Blast 70%. | `opp Raichu mega y` changes nothing in the knockout chances (50% and 70%). It reads the candidate set's base ability. Likely true of other Mega abilities in `turn/resolve.ts`: not checked. Turn 7: Zap Cannon on a 54% Incineroar reads 48% KO; it could change which Fake Out target is first (EV 25.6 against 22.4). | Assume the opponent's Raichu will Mega Evolve into Y. The user's reason to stay un-Mega'd: keeping Lightning Rod against a threatening Electric attacker (Archaludon, Raichu, Regieleki). |
| 12 | 4 | A target whose name is on both teams reads the same either way: `Throat Chop → Incineroar`. | The player hit the opponent's Incineroar; the line could be read as their own. | Target labels in `tools/cli`: say `opp` when both teams have the name. |
| 13 | 6 | The top two choices are the same play: Moonblast with Ally Switch, listed once for each target. | `Ally Switch → Incineroar` and `→ Basculegion`, both EV -2.2. | `turn` legal actions, or merge them in the list. |
| 14 | 6 | Refusing Hyper Voice after Throat Chop says only `the engine does not allow it here`. | It is a sound move, so Throat Chop blocks it. | `whyNot` in `tools/cli/reasons.ts`: give the Throat Chop reason. |
| 15 | 7 | **Engine:** their Raichu's Fake Out is given no chance at all, on its first turn out. | None of the 14 weighed plays has it. It is on the open sheet and `turnsActive` is 0. From reading `turn/opponent.ts`, it likely scores too low to reach the kept plays. | The opponent model's Fake Out score and `oppTopK`. A faster Fake Out also stops mine. |
| 16 | 8 | `next` says only `you did: (nothing seen)` when an action was blocked. | Sylveon was fully paralyzed and Farigiraf fainted first; the log says so for Sylveon. | `tools/cli` replay output: say why each of my actions is missing. |
| 17 | 10 | The top choice needs a 1%, paralyzed Sylveon to move after two faster opponents. The user rejected it outright. | The opponent model gives real weight to plays that ignore the 1% Sylveon (11% each for Focus Blast into a protecting Camerupt). No Guard (row 11) adds to it. | How the opponent model weighs a certain knockout on a nearly fainted target. |
| 18 | end | After the last turn, `why` answers `nobody is on the field: "lead A, B"`. | It should say the replay is over. | `tools/cli/session.ts`. |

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

## Not verified after the Sitrus fix

- `eval:replays` was not run again.
- The Lens was not tried on a device or in Lens Studio.
- With three or more hits on one holder, only the first two are combined with the berry.
