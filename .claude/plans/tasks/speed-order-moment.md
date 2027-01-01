# Fix: judge the move order by the speeds at that moment

Cause B of `handoffs/evidence-contradictions.md`. It affects live games.

**Problem.** `speedEvidence` (`infer/evidence/speed.ts`) compares an earlier move with the latest one, but takes the field and both Pokémon from the state just before the latest move. When Tailwind, a Speed stage or paralysis came between the two, the wrong speeds are used. The engine then drops right candidates, or says that the evidence contradicts all of them.

**Change.** With each entry of `turn.moves`, keep what the comparison needs from the state before that move: the field and the speed of both sides' active Pokémon, or the state itself if that is simpler. Compare each earlier move with the state from before it. Priority stays as it is, from the start of the turn. Inference state is saved and restored: an old save without the new data must load and skip the comparison, not throw.

**Tests.** My slower foe moves, then Tailwind goes up on my side, then my other Pokémon moves: no warning, and no weight change against the order. The same for a Speed drop and for paralysis. A case with no change between the moves gives the same weights as before.

**Report:** `eval:replays` before and after, open and closed, and the number of contradictions on the 120 logs (28 before, over both sides).

**Done:** the three cases in the report no longer warn.
