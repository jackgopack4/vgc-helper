# Investigation: "the evidence contradicts every candidate"

At `65e55e0`, open sheets. Logs: the 120 bug hunt logs. No product code changed.

**Counts.** `bughunt` (one side of each replay) shows 12: batch-2 11, batch-3 1. Folding all 120 logs from both sides shows 28, in three causes. No open-sheet case needed a spread outside the opponent's candidates.

| Cause | Cases, both sides (in `bughunt`) | Kind |
|---|---|---|
| A. My stat points in a replay are a guess, used as exact | 21 (10) | replay only |
| B. A speed change between two moves is applied to the earlier one | 3 (2) | engine rule, live play too |
| C. The fold failed earlier in the replay | 4 (0) | replay only |

Case ids below are the last seven digits of the replay, side, turn.

**A. Guessed stat points.** A log carries no stat points; `tools/replay/statpoints.ts` picks a spread, and the evidence treats it as known.
- Speed, 19: 7385568 p1 9; 7440230 p2 4; 7400404 p1 9; 7414236 p1 7, 8; 7434923 p2 3; 7440794 p2 3, 6; 7453518 p1 5; 7462575 p1 3, 4 and p2 3, 4; 7468358 p2 3; 7478036 p1 2; 7480387 p2 1, 2; 7481315 p1 1; 7466344 p1 5. Example: the log has Charizard-Mega-Y before my Floette; Modest Charizard is at most 152, Floette is guessed at 154. In all 19, another legal Speed value for my Pokémon gives the logged order.
- Damage, 2: 7406050 p2 1, Hyper Voice took 24% of my Metagross, the engine says at most 21.9% (18.7 to 27.1 with no bulk points). 7436848 p1 1, Fake Out took 17% of my Incineroar, engine at most 14.4% (14.7 to 19.4 with none).
- Even without the message, a wrong guess pushes the opponent's candidate weights the wrong way. How often was not measured. It touches `eval:replays`, and so any weight fit.
- A live CLI game has my real spread, so it does not have this.

**B. The speed at the wrong moment.** `speedEvidence` compares an earlier move using the state at the later move.
- 7404075 p1 3: Annihilape's Bulk Up, then Pelipper's Tailwind, then Golisopod's Leech Life. Golisopod's doubled speed is used against Bulk Up.
- 7422465 p1 2 and p2 2: Garchomp's Draco Meteor, then Tailwind, then Gholdengo's Nasty Plot. No spread on either side fits.
- Reach: of 3446 pairs of opposing moves, Tailwind changed between the two in 190, a Speed stage in 40, paralysis in 16.

**C. Earlier fold error.** The turn-move list is never cleared, so later turns compare with old moves. `bughunt` stops at the error instead.
- 7404481 p1 9, p2 9: Revival Blessing (turn 8, "Scovillain has fainted"). Already the `revival-blessing` task.
- 7465204 p1 7, p2 7: Illusion (turn 3, `NotActive` for Zoroark-Hisui; the parser marks the `replace` line unmodeled).

**Smallest fixes.**
- B (first: it is wrong in live games). Keep, with each entry of `turn.moves`, the field and both movers as they were before that move, and compare with those. Priority stays from the turn start. Files: `infer/types.ts`, `infer/update.ts`, `infer/evidence/speed.ts`. Test: a slower foe moves, my third Pokémon sets Tailwind, my other one moves; no warning and no weight change against the order.
- A (before any new fit). Tell inference that my spread is guessed (an option set by replay folding). Speed: a candidate fits if any of my Speed values gives the order. Damage: widen over bulk, or skip hits on my side. Files: `infer/config.ts`, `infer/evidence/speed.ts` and `damage.ts`, `tools/cli/replay-common.ts`, `session.ts`. Test: the Charizard and Floette order with the option set gives no warning. It changes the eval numbers. A throwaway version for speed alone removed all 19 speed cases (and also hid 7404075).
- C. Revival Blessing as planned. For Illusion, make the parser switch the right Pokémon in at `replace`, or stop the replay there. Files: `tools/replay/parse.ts`, perhaps `state/reducer.ts`. Test: the Illusion turn folds with no error.

**Closed sheets** (`--sheets closed`, both sides): no new cause. It adds seven cases (7429715 p2 2, 6, 7; 7454033 p2 1; 7461335 p2 9; 7471774 p2 7; 7471412 p1 8), all consistent with A. Seen for `closed-sheets-warnings`: after "candidates rebuilt from the reveals", Regidrago and Tatsugiri fall back to the three default spreads with a neutral nature.

**Not checked.** No fix was built or tested beyond the throwaway above. B and C case counts are from these logs only.
