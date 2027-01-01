# Fix: no "may have" warning for an ability the Pokémon cannot have yet

Fault F3 of `handoffs/closed-sheets-warnings.md`: 81 of 222 warnings on closed sheets.

**Problem.** When an opposing Pokémon comes in, `enterField` (`state/reducer.ts`) reads the field abilities from usage data, where Mega entries carry the Mega's ability. So a Charizard in base forme is said to perhaps have Drought.

**Change.** Skip the abilities that only the Mega forme has while the Pokémon is in base forme; `infer/abilities.ts` has the rule. Also skip the warning when that field is already up. The Mega Evolution itself must still set or ask about the field as today.

**Open, the user decides:** whether an ability that is nearly certain (95% by usage) is assumed, and the field set, in place of a question. Build this part only if the task message says so.

**Tests.** Charizard, Raichu and Froslass come in on closed sheets: no warning. Ninetales-Alola still warns. Each still acts when it Mega Evolves.

**Done:** the 81 are gone on the 120 logs, and the 141 true ones are unchanged.
