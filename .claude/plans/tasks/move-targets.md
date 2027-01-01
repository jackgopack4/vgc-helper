# Fix: moves without a foe as target are listed once

From `handoffs/revival-blessing.md` and `handoffs/refused-plays.md`.

**Problem.** `targetClass` (`turn/movedata.ts`) treats each move that is missing from its hand lists as aimed at one foe. So these are offered once per foe, and the advice names a foe as the target:
- the user: Revival Blessing, Minimize, Stockpile, Recycle, Baton Pass, Shed Tail, Curse (not from a Ghost);
- the user and partner: Howl;
- the field or everyone: Perish Song, Chilly Reception.

**Change.** Put each in the right list, from Showdown's `target` at the pinned ref. Curse depends on the user's type. Baton Pass, Shed Tail and Chilly Reception must still name who comes in. Revival Blessing is possible only when a Pokémon on that side has fainted. Check the whole status move list again, so that no other is missed.

**Check first and report:** does the fault change a value, for example because the foe named as target protects or holds Magic Bounce?

**Not in this task:** giving Revival Blessing a value in the search.

**Tests.** Each is listed once; the three pivots list one play for each Pokémon on the bench; Revival Blessing is missing when nobody has fainted. `observe` accepts the play from a replay (7404481, turn 8).

**Report:** `eval:replays` before and after, open and closed.
