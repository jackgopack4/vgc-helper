# Investigation: what goes wrong on closed sheets

At `65e55e0`. No product code changed. Logs: the 120 bug hunt logs, folded from both sides (2572 opponent actions); the 50 fixtures in brackets. The open team sheet in each log is the truth used to judge.

| Warning, closed | 120 logs | (50) | open, 120 logs |
|---|---|---|---|
| Opponent action outside the modelled list | 202 | (81) | 7 |
| "May have <field ability>" | 222 | (103) | 0 |
| Candidates rebuilt | 50 | (17) | 0 |

## 1. Actions outside the list

All 202 are moves; none is a switch. 26 are Protect, Detect or a guard.

| Why | Count | Verdict |
|---|---|---|
| Species with no usage data: four guessed moves | 101 | **fault F1** |
| Move not among the 8 usage moves of the species | 52 | expected |
| Below the top 5 moves the policy keeps | 28 | expected (search cap) |
| Chance under 0.10 | 14 | expected (cut-off) |
| Protect or Detect, where only the other was listed | 4 | **fault F2** |
| Aimed at their own partner | 2 | known limit, same on open |
| Golurk's Stone Edge, in usage, given 0 | 1 | not explained |

- The engine gave the species no chance of the move in 154 cases (101 + 52 + 1).
- **Revealed earlier: 1** (1 in the 50), a Draining Kiss aimed at a partner. The move was listed, at foes only. No revealed move was missing from the list.

## 2. "May have"

| | 120 logs | (50) |
|---|---|---|
| Had the ability, and the log then set the field | 113 | (58) |
| Had it, the same field was already up | 28 | (13) |
| A Mega Stone holder in base forme, which cannot have it | 81 (**fault F3**) | (32) |

So every warning for a Pokémon that could have the ability was right. The 81: Raichu 43, Charizard 27, Froslass 11; only the Mega forme has the ability.

If a nearly certain ability were assumed:

| Threshold | By the engine's share: assumed, wrong | By raw usage share: assumed, wrong |
|---|---|---|
| 90% | 141, 0 | 141, 0 |
| 95% | 141, 0 | 141, 0 |
| 99% | 141, 0 | 125, 0 (the 16 Ninetales-Alola, 98.9%, stay warnings) |

- The engine's share is over its candidates (99.4% to 100% here).
- These logs hold no doubtful case. In the usage data the lower ones are Aurorus 51%, Pincurchin 93%, Abomasnow and Vanilluxe 98.6%, Ninetales-Alola 98.9%.

## 3. Rebuilds

| | 120 logs | (50) | Verdict |
|---|---|---|---|
| Species with no usage data: first item (20), Tatsugiri's Mega and Mega ability (4) | 24 | (11) | **fault F4** |
| Item outside the usual list, matching the sheet | 25 | (6) | expected |
| Gardevoir's Trace copy read as its own ability | 1 | (0) | fault, `copied-ability` task |

- Regidrago (7), Regieleki (6), Heatran (3), Dondozo (2), Tatsugiri (4), Terrakion, Regirock. In the 50 also Latias and Latios, on Mega Evolving.
- A first item should not contradict: these candidates have no item because it is unknown.
- Correction to `evidence-contradictions.md`: the rebuild does not make Regidrago or Tatsugiri default. They were already, with three neutral spreads. The rebuild only resets the spread weights.

## 4. Bug hunt, closed against open

651 findings open, 915 closed; no new kind. 495 closed findings have no open one with the same check, replay, side and turn: fold warnings 194 and unmodelled moves 130 (points 1 to 3), range against engine 114 (a class open has too, 428 open, 349 closed), damage outside the range 22, other 35. Of the 22, five involve a species with no data; the rest look like unknown items and were not checked one by one.

## Smallest fixes

- **F1.** The engine scores and warns about moves the species cannot learn (Gigaton Hammer on Regieleki, Light of Ruin on Heatran), because the calc data has no learnsets (`infer/generic.ts`, `defaultMoves`). Fix: a learnset list for the species without usage data, made like `legal-abilities.json`, and filter by it. Needs a data step, so a decision. Test: every guessed move is in the species' list.
- **F2.** `turn/opponent.ts` lists only the likeliest of Protect, Detect and the other stall moves (the guards are listed apart). Fix: in `turn/levels.ts`, `obsMatches`, treat Protect and Detect as the same action. Test: a Detect where Protect is listed is not "outside the list".
- **F3.** `state/reducer.ts`, `enterField`: skip Mega usage entries for a Pokémon in base forme (and skip the warning when that field is already up). Test: closed Charizard switching in raises nothing.
- **F4.** `infer/evidence/reveal.ts`: for a `default` candidate set, write the revealed item, ability or forme into the candidates instead of treating it as a conflict. Test: Regieleki's first item raises no rebuild and keeps the spread weights.

F3 first (smallest, and 81 of 222 warnings), then F4, then F1.
