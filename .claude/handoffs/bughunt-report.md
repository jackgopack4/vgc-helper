# Automated bug hunt: 20 replays, 152 turns (2027-01-01)

20 new Reg M-D replays, sides alternating p1/p2. For each turn the sweep ran the advice, explained and typed back the top five, stepped with `next`, and compared the prediction with what the log shows happened. 386 raw findings, grouped below by cause. Row numbers in "Drive" refer to `test-drive-notes.md`.

## Run it again

```
npm run bughunt                 # the logs already fetched
npm run bughunt -- --fetch 20   # add 20 replays not seen before, then run all
```

Logs, `findings.md` and `findings.json` are in `tools/cli/out/bughunt/` (ignored by git). A finding is a lead, not a proven bug.

## After the fixes (2027-01-01, `replay-fixes`)

The same 20 replays. The engine fixes alone gave 183 findings; `replay-fixes` gives 110, over 155 turns instead of 152 because two replays now run to the end. The numbers under the next heading are from the first run, before both.

| Bug | State |
|---|---|
| B1 | Fixed: the search picks the opponent plays it weighs by slot (`topOf`). Moves given no weight went from 23 to 8, and under 1% from 2 to 1. |
| B2 | Fixed: an item or ability fact about a fainted Pokémon is recorded. |
| B3 | Fixed: `what if` takes the printed plays. 0 unreadable (58 with the engine fixes alone). |
| B4, B5, B6 | Marked. All 87 range conflicts say "range is before other effects", and 57 name the cause (Encore 28, Sucker Punch 15, Focus Sash 8, may leave first 6). |
| B7 | Fixed: Hospitality belongs to its holder. |
| B8 | Fixed in the CLI: no KO chance on a move that does no damage. The JSON and `turn/job.ts` still hold it. |
| B9, B10, B12 | Fixed by the engine fixes. |
| B11 | Fixed in the CLI: "Volt Switch → target, then X comes in". |
| Weather Ball contradiction | Fixed: a partner's Round moves out of speed order, so it is no speed evidence. |

Still there: 6 hits outside the assumed range, 4 moves with no effect on the visible target, 3 surprise knockouts and the Flash Fire parser warning.

## Bugs, most serious first

Replay numbers are the last seven digits of `gen9championsvgc2026regmdbo3-273…`.

| # | Bug | Evidence | Where | Drive |
|---|---|---|---|---|
| B1 | **Likely opponent plays are weighed as impossible.** Only the top 8 joint plays are kept and renormalized. They hold 38-77% of the probability. Protect at 19% alone, Fake Out at 16% and Parting Shot at 12% all read 0%. | 26 of 238 real opponent moves got under 1%. Whimsicott Protect t1 (7435394, 7436090); Rillaboom Fake Out (7381405 t5). | `oppTopK` in `turn/config.ts`, `topOf` in `turn/opponent.ts` | 2, 15, 17 |
| B2 | **A replay stops at a knockout by Knock Off.** The parser sends HP 0, then the item event, then the faint, and the state refuses an item event for a fainted Pokémon. `next` cannot go past it. | 7378947 t8, 7411234 t8: `Garchomp (opp) has fainted`. | `tools/replay/parse.ts` or the reducer | new |
| B3 | **`what if` refuses the plays the app prints.** "Ally Switch → X" is read as a switch, and "Floette" is not accepted for Floette-Eternal, as a user or a target. | 85 refusals in 9 replays. 7436090 p1 t3: `what if Ninetales Blizzard opp Floette`. | `commands/play.ts` | new |
| B4 | **Range lines say a sure knockout on a full-HP Focus Sash holder.** | 76 conflicts. | `tools/cli/ranges.ts` | new |
| B5 | **Range lines show Sucker Punch when the target is not attacking**, so it would fail. | 55 conflicts. 7393268 p1 t4. | `tools/cli/ranges.ts` | new |
| B6 | **Range lines ignore Encore** changing the target's move this turn. | 17 conflicts. 7385568 p2 t2. | `tools/cli/ranges.ts` | 3 |
| B7 | **Hospitality is credited to the healed Pokémon.** The `[of]` on that heal is the ability's holder. | `Staraptor is listed with Intimidate, not Hospitality` (7411234 t2, t4). | `tools/replay/parse.ts`, heal `[of]` | new |
| B8 | **A part's `KO n%` is the target's chance from both attacks**, so an immune Fake Out on Basculegion reads `(KO 50%)`. | 7395206 p2 t7, choice 3. | `turn/job.ts` | 5 |
| B9 | **Ally Switch is given a foe as target**, which lists one play twice and crowds out a third choice. | 12 duplicate top-five entries, 28 odd labels. 7435478 p2 t3. | `turn/actions.ts` | 10, 13 |
| B10 | **The board shows the base ability after a Mega**: `Raichu-Mega-Y … ability Lightning Rod`. | 7435478 p2 t3. | `tools/cli/board.ts` or state | 11 |
| B11 | A pivot label reads `Volt Switch → Heatran → Farigiraf`: switch-in and target look like a chain. | 7435376 p2 t2. | `turn` action labels | new |
| B12 | After the last turn, `why` says nobody is on the field. | 14 of 14 replays that reached the end. | `tools/cli/session.ts` | 18 |

## Design questions, not clear bugs

- **Knockout chances are certain when stats are unknown.** The opponent is assumed as bulky as possible, so a hit that just falls short reads 0% and then knocks out (7436090 p1 t9, 7442090 p2 t5). Real damage also lands above the shown range.
- **Top-five plays with a move that cannot affect the visible target**: Dire Claw into Kingambit, Fake Out into Basculegion. They may only make sense against a switch.

## Not explained yet

- About 20 range lines where the engine shows no damage to the target. One checked case was Encore (B6). The rest were not checked.
- `the evidence contradicts every candidate for Charizard` after a Mega-Y Weather Ball in sun (7435376 p2 t1). Not looked into.
- `UnmodeledVolatile: Flash Fire` from the parser: the boost after absorbing a Fire move is not tracked.
- 6 hits outside the allowed range. Replays hide stat points, so these are expected noise; Life Orb, Adaptability, Aerilate, terrain and Last Respects were each confirmed to apply in the calculation.

## Limits of the sweep

- It does not cover team preview, typed (non-replay) battles, `undo`/`fix`, the device profile or the Lens.
- It reads only the first 5 choices, and one side of each replay.
- Judgement calls such as row 17 ("this advice is silly") are not detected.
- Damage checks skip a turn once a stat, weather, form or faint change has happened, so most later hits go unchecked.
