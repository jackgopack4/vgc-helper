# Investigation: what goes wrong on closed sheets

Start after `closed-sheets-mode` and `mega-after-ability` are merged.

**Question.** With sheets hidden, 50 replays gave these warnings. Which of them are faults?

| Warning | Open | Closed |
|---|---|---|
| Opponent action outside the modelled list | 1 | 85 |
| "May have \<field ability\>: if it did, say …" | 0 | 103 |
| Candidates rebuilt (after the Mega fix) | 0 | 18 |

**Find:**
1. **Actions outside the list.** How many were a move the engine gives that species no chance of? How many had been **revealed earlier** in the battle? Those are faults: a revealed move must always be possible. How many are switches or Protect?
2. **"May have".** How often did the field follow in the log, and how often not? Split by the ability's usage share. The user decides whether a nearly certain one is assumed, so give the numbers for 90%, 95% and 99%.
3. **Rebuilds.** In the trial, ten of the 18 were for species with "default" candidates and no item (Regidrago, Dondozo, Tatsugiri, Latios, Latias). Should a first revealed item count as a contradiction there? The others were items outside the usual list (Whimsicott with Rocky Helmet), where a rebuild looks right.
4. **Bug hunt on closed sheets** (120 logs): which findings are new against the open run?

**Done:** numbers for each point, the faults apart from the expected, and the smallest fix for each fault. No fix.
