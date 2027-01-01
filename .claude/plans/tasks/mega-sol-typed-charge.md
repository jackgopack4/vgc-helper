# Fix: a typed Solar Beam by a Mega Sol holder must not stay "charging"

Found by reading the code in `charge-and-fire`; not tested.

**Problem.** `MoveUsed` in `state/reducer.ts` decides from the weather alone whether a two-turn move charges. With Mega Sol the move fires at once without sun. A replay corrects this from the log; typed input does not. `chargesNow` in `turn/resolve.ts` already looks at the attacker's own sun.

**Change.** First show the fault with a test. Then use one rule in both places, for Mega Sol and for Power Herb where the item is known. An opponent whose ability or item is not known charges as today.

**Done:** the test fails on the old source and passes now; replays give the same states as before.
