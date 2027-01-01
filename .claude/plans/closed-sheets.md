# Closed team sheets, and the bugs of the second bug hunt

Written 2027-01-01 against `main` at `b39e779`. Implementer: Sonnet. Bug numbers N1 to N5 are those of `handoffs/bughunt-report-2.md`.

The in-game ladder uses closed sheets. Every replay score, test drive and bug hunt so far gave the engine the opponent's open sheet.

## What was checked

A throwaway switch in `tools/replay/parse.ts` left out the `OpponentSheetSeen` event. The same replays were then run with and without sheets.

| `eval:replays`, 50 logs | Open | Closed |
|---|---|---|
| Winner top-1 / top-3, full turns | 18.3 / 38.8% | 16.6 / 35.3% |
| Loser top-1 / top-3, full turns | 22.5 / 39.4% | 19.3 / 39.0% |
| Intermediate log-likelihood (turns scored) | -2.986 (670) | -3.060 (648) |
| "Candidates rebuilt" warnings | 0 | 41 |
| "May have \<field ability\>" warnings | 0 | 103 |
| Opponent action outside the modelled list | 1 | 85 |

So the engine works on closed sheets and loses a few points. The intervals overlap. It is no measure of advice quality: it counts agreement with what people played.

| Bug | State |
|---|---|
| **C1. Seeing a base ability rules out the Mega** | **New, confirmed.** See step 1. |
| N1 stuck "charging" | **Confirmed.** The log has `-prepare` and then `-anim` in one turn. The reducer skips the charge in rain, then the `-prepare` event sets it. |
| N2 Revival Blessing | **Confirmed.** `-heal` on a fainted Pokémon becomes `HpChanged`, which the reducer refuses. |
| N3 Volt Switch read as a switch | Fixed by `c392d05` by reading the code. Needs its own test. |
| N4 Focus Sash "sure knockout" not marked | **Confirmed on `main`:** 108 lines over the 100 replays. `differs` in `tools/cli/ranges.ts` compares averages, and 99% is within its margin of 1. |
| N5 Trace | **Confirmed.** The `-ability … [from] ability: Trace` line is read well. A later line that shows the copied ability (`-ability\|p2b: Gardevoir\|Lightning Rod\|boost`) is then taken as the Pokémon's own. |

## Rules

As in `plans/engine-fixes.md` and `plans/replay-fixes.md`: `PROJECT-NOTES.md` in full, one commit for each step, a test that fails on the old source, never push or merge, no default changed, no weight tuned, frozen files untouched, ask when in doubt.

## Step 1. A base ability does not rule out the Mega (C1)

**The user's rule:** an ability shows when the Pokémon comes out, and it Mega Evolves after that.

A Mega candidate carries the Mega forme's ability (Salamence-Mega: Aerilate). `onAbilityRevealed` in `infer/evidence/reveal.ts` removes every candidate with another ability, and so does the `keep` on `revealed.ability` in `infer/update.ts`. On closed sheets Mega Salamence has 99% of the weight, and Intimidate on entry removes it. The engine then expects no Mega, and has the wrong item and damage until the Mega Evolution happens and the candidates are rebuilt with low confidence. Staraptor (95%) and others act alike.

Keep a candidate when the ability is its own, **or** when it is a Mega candidate whose base forme can have that ability. Do it in one helper that both places use. Check the other readers of a candidate's `ability` (`grep` in `infer/` and `turn/`) for the same mistake, and the reverse: an ability that only the Mega forme has must still point to the Mega. An item reveal that is not the stone still removes the Mega.

A trial of this rule cut the rebuilds from 41 to 18 (none left for Salamence or Staraptor). Agreement stayed within noise: winner top-3 34.9%, loser 39.8%, intermediate -3.062. The gain is right Mega, item and damage before the evolution. Test that directly: for a Mega Salamence and a Mega Staraptor that showed Intimidate, the Mega's chance, the predicted speed and a damage range.

## Step 2. Closed sheets in the tools

- `--sheets open|closed` for `eval:replays`, `bughunt` and the CLI's replay loading, default `open`. Closed leaves out `OpponentSheetSeen` only; my own side keeps its sheet. The opponent's team is the preview's: check that no forme or set known only from the sheet leaks into it, and test that.
- `teams` must not show what has not been revealed. Say "not revealed" instead.
- State in the output of each tool which mode ran.

Then run the bug hunt closed on all the logs, and look into:
- **The 18 rebuilds left.** Ten come from species that use default candidates with no item; find out whether a revealed item should rebuild at all there. The others are items outside the usual list, where a rebuild is right.
- **The 85 opponent actions outside the list.** Say how many are moves outside the modelled moves of that Pokémon, and how many of those had been revealed earlier. A revealed move must always be in the list.
- **The 103 "may have" warnings.** In a replay the field line follows, so count only those where it does not. Do not assume a field: whether to assume one that is nearly certain is the user's choice. Give the numbers for it.

## Step 3. N1, N2, N5 and the N3 test

- **N1:** a move that strikes in the turn it is prepared leaves no charge. Cover rain with Electro Shot, sun with Solar Beam, and Power Herb if it is legal. Without them, the charge stays as now. Test `legalJoints`, the opponent's policy and the damage on the following turn.
- **N2:** the Pokémon is back at the HP in the log, on the bench, with its status cleared. Add what the event schema needs in the smallest way, and a text command for it. The `brought` count and the end of the battle must be right. The search does not need to model the move itself: say so in the handoff.
- **N5:** the parser remembers that a Pokémon's ability is copied until it leaves the field, and reveals nothing more from it. Check Skill Swap and Role Play for the same. Whether the engine uses the copied ability (Lightning Rod on Gardevoir) is separate: say what it does today, and do not build it here.
- **N3:** a test with the same species on both sides (`Raichu Volt Switch opp Pelipper`, with a Pelipper on my bench).

## Step 4. N4

A range that reads as a sure knockout while the engine gives no knockout always gets the mark and its reason, whatever the averages are. The bug hunt must show no unmarked line on the 120 logs, open or closed.

## Step 5. Causes to find

Fix only what is small and clear; otherwise write down the cause.
- "The evidence contradicts every candidate": Basculegion, Heatran, Charizard, Blaziken and Golisopod on the open run.
- Real plays that the engine refuses: `Tsareena: Power Whip → Dondozo | Charizard: Protect`, and a switch to Sinistcha-Masterpiece, which may be a forme name.
- `why` after the last turn still gives the wrong message (2 cases).

## Step 6. Finish

All four gates; `eval:replays` open and closed, before and after; `bughunt` on the 120 logs, open and closed; `advise` time on closed sheets with the `cli` and `device` profiles, naming the CPU, because closed sheets mean more candidates; bundles in their own commit; `handoffs/closed-sheets-handoff.md` and its README row. Stop and ask if an open-sheet score falls by more than 1 point.

## Left for later

- Flash Fire's boost, accuracy drops, recharge turns and Illusion are not modelled.
- Weights fitted for closed sheets: they need fresh replays, which are all open-sheet, with the sheets hidden. The user decides.
