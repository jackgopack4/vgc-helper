# Fix: a replay goes on after Illusion ends

Cause C of `handoffs/evidence-contradictions.md`. It is the last replay of 252 that stops early (ending 7465204, turn 3, Zoroark-Hisui).

**Problem.** The log shows the disguise's name until the Illusion ends. Then a `replace` line names the real Pokémon, which the parser marks as unmodelled, and the next event fails with `NotActive`.

**Change.** In the parser, at `replace`, put the real Pokémon in that position. Work out first what the state should say about the disguise: it was never on the field, so it is not "brought", and the damage, moves and item seen belong to the real one. If the log allows it, use the real Pokémon from the start of that stay, for both sides. Otherwise correct the state at `replace`. Say in the handoff which you chose and why.

**Tests.** The replay runs to its last turn from both sides. The disguise is not counted as brought.

**Done:** all 252 logs fold with no error.
