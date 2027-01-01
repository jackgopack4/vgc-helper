# Fix: no "may have" warning for an ability the Pokémon cannot have yet

Fault F3 of `handoffs/closed-sheets-warnings.md`: 81 of 222 warnings on closed sheets.

**Problem.** When an opposing Pokémon comes in, `enterField` (`state/reducer.ts`) reads the field abilities from usage data, where Mega entries carry the Mega's ability. So a Charizard in base forme is said to perhaps have Drought.

**Change.** Skip the abilities that only the Mega forme has while the Pokémon is in base forme; `infer/abilities.ts` has the rule. Also skip the warning when that field is already up. The Mega Evolution itself must still set or ask about the field as today.

**Decided by the user (2027-01-01):** a field ability that is at least 95% likely by usage is assumed: set the field and say so in a notice, with the words that undo it. Below 95%, ask as today. Make this its own commit, after the fix above, so that it can be taken out alone. An ability shown later that differs must win, and the assumed field must go if it was never confirmed. Report `eval:replays` closed before and after; open must not change.

**Tests.** Charizard, Raichu and Froslass come in on closed sheets: no warning. Pelipper sets rain with a notice; Aurorus (51%) still asks. Each still acts when it Mega Evolves.

**Done:** the 81 are gone on the 120 logs, and the 141 true ones set the field or ask.
