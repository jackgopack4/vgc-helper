# Fix: Revival Blessing is not aimed at a foe

Noticed in `handoffs/revival-blessing.md`.

**Problem.** `legalActions` (`turn/actions.ts`) offers Revival Blessing twice, aimed at each opposing Pokémon. The move targets its user. It should be one play, and only possible when a Pokémon of that side has fainted.

**Change.** One untargeted play. None when nobody on that side has fainted. Check whether other moves with a side or self target have the same fault, and list them.

**Not in this task:** giving the move a value in the search. That is a design question for the planner.

**Tests.** One play with a fainted ally, none without. `observe` accepts the play from a replay.

**Done:** the list of plays for the Revival Blessing user is right in the replay ending 7404481, turn 8.
