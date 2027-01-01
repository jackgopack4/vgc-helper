# Fix: do not learn from my guessed stat points in a replay

Cause A of `handoffs/evidence-contradictions.md`. Replays only: in a typed battle my spread is known. Start after `speed-order-moment`.

**Problem.** A log has no stat points. `tools/replay/statpoints.ts` guesses mine, and inference treats the guess as exact. That gives 21 of the 28 contradictions, and it can push the opponent's candidate weights the wrong way without a message. It touches every score from `eval:replays`.

**Change.** An inference option, off by default, that says my spread is a guess. The replay tools set it.
- Speed: a candidate fits if any legal Speed value of my Pokémon gives the order.
- Damage: for hits on my Pokémon, allow the range from no bulk points to full bulk points. For hits by my Pokémon, allow the range of my attack in the same way.

**Tests.** The Charizard and Floette order with the option set gives no warning and no weight change; without it, the weights are as before. One damage case in each direction.

**Report:** contradictions before and after, and `eval:replays` before and after, open and closed. The scores will move; say how much evidence is lost. Do not fit weights.

**Done:** none of the 21 cases warns with the option, and a typed battle is unchanged.
