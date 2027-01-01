# Fix: a base ability must not rule out the Mega

**The user's rule:** an ability shows when a Pokémon comes out, and it Mega Evolves after that.

**Problem.** On closed sheets a Mega candidate carries the Mega forme's ability (Salamence-Mega: Aerilate). When Salamence shows Intimidate on entry, `onAbilityRevealed` (`infer/evidence/reveal.ts`) removes every candidate whose ability is not Intimidate. That removes the Mega, which had 99% of the weight. The `keep` on `revealed.ability` in `infer/update.ts` does the same. Until the Mega Evolution is seen, the engine has the wrong item and damage and expects no Mega; then it rebuilds the candidates with low confidence. Staraptor (Mega 95%) acts alike.

**Change.** A candidate stays when the ability is its own, or when it is a Mega candidate (`forme !== baseForme`) whose base forme can have that ability. One helper, used in both places. Then look for other readers of a candidate's `ability` in `infer/` and `turn/` that make the same mistake. `turn/oppability.ts` already treats this right.

**Must stay true.** An ability that neither forme can have still removes the candidate. An ability of the Mega forme alone still points to the Mega. A revealed item that is not the stone still removes the Mega. Open sheets do not change at all.

**Tests.** Closed sheets, Salamence and Staraptor after Intimidate: the Mega keeps its share, the stone is still the likeliest item, and a damage range and the speed are those of a Mega candidate. One test for each "must stay true".

**Measured in a trial** (50 replays, opponent's sheets left out): candidates rebuilt 41 times before and 18 after, none for these two. Agreement with real plays stayed within noise, so do not expect it to rise.

**Done:** the tests pass, and `eval:replays` on open sheets gives the same numbers as before.
