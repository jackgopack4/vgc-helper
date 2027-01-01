# Fix: a two-turn move that fires at once must not stay "charging"

Bug N1 of `handoffs/bughunt-report-2.md`; 8 of 100 replays.

**Problem.** In rain, Electro Shot logs `-prepare`, the boost, and `-anim` with the hit, all in one turn. `MoveUsed` in `state/reducer.ts` rightly skips the charge. Then `case '-prepare'` in `tools/replay/parse.ts` emits `VolatileChanged … twoturn`, which sets it. Next turn the Pokémon is locked into the move: Protect is refused, and a sure knockout is predicted from a shot that is not coming. It applies to both sides.

**Example.** Replay ending 7476374, side p2, turn 5: `Archaludon … charging Electro Shot`, and `what if Archaludon Protect` is refused although it was played.

**Change.** Find out first whether `-anim` after `-prepare` in the same turn is the reliable sign of firing at once (check all the logs), and use the log's own sign, not a list of weather rules, in the parser. Keep the reducer's handling for typed events as it is. Say whether a typed `Archaludon used Electro Shot` in rain was ever wrong.

**Tests.** Electro Shot in rain: no charge, and Protect is legal next turn. Electro Shot without rain: charges, then strikes, as today. Solar Beam in sun. A test for the opponent's side.

**Done:** over the 120 logs, no Pokémon is charging on the turn after it fired.
