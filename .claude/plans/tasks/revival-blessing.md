# Fix: a replay must go on after Revival Blessing

Bug N2 of `handoffs/bughunt-report-2.md`.

**Problem.** The log heals a fainted Pokémon (`-heal|p2: Scovillain|50/100y|[from] move: Revival Blessing`, with no slot letter). The parser emits `HpChanged`, and the reducer refuses every event for a fainted Pokémon, so the replay stops. Example: the replay ending 7404481, side p1, turn 8.

**Change.** The Pokémon is back on the bench with the HP of the log and no status, boosts or volatiles. Extend the event schema in the smallest way that makes the revival explicit: an ordinary HP event for a fainted Pokémon must stay an error, because it catches typing mistakes. Add a text command for it ("Scovillain revived 50"), for both sides, and undo.

**Out of scope.** The search does not have to choose or foresee Revival Blessing. Say in the handoff what it does with the move today.

**Tests.** The state after a revival on each side; the revived Pokémon is a legal switch; the number brought stays at 4 and the battle does not end early; an ordinary heal of a fainted Pokémon is still refused; the command and its undo.

**Done:** the example runs to the end.
