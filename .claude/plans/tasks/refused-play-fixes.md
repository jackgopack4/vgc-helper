# Fix: two refusals and one message in the CLI

Faults E1 and E2 and the message without turns, from `handoffs/refused-plays.md`. One commit for each.

1. **Expanding Force at the last foe.** On Psychic Terrain it is listed as a spread move, and a log or a typed play names one foe. In `matchJoint` (`turn/actions.ts`), let an observed foe target match a listed `spreadFoes`. Test: that typed play, on Psychic Terrain, gets a rank.
2. **The wrong reason.** `whyNot` (`tools/cli/reasons.ts`) blames "attacking your own partner" for every refused target. Say it only when the target is the partner; otherwise give a true, general reason. Test both.
3. **A replay with no turns.** `over` in `tools/cli/session.ts` needs at least one turn, so a forfeit at team preview ends in "nobody is on the field". Treat it as over and name the winner. Test with a made-up log, marked as such.

Plays aimed at the partner (Screech, Throat Chop) stay a known limit.
