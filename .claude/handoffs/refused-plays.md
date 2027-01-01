# Investigation: real plays that the engine refuses

At `65e55e0`. No product code changed. Logs: bug hunt batches 2 and 3. Older commits were replayed from `git archive` copies. The refused turns come from the saved second-round run and from my run at `65e55e0`, each one side per log; the remaining sides were not swept.

## The three named cases: already fixed

All are bug N1 (`charge-and-fire`). Each is refused at `94b6cb2` and accepted from `382057e`, the merge of `b179ca2`. The state was wrong, not the rule: a move that had already fired left its user "charging", so only that move was offered, and the engine could not recommend these plays either.

| Replay, side, turn | Play | Now |
|---|---|---|
| 7461335 p2 t5 | Tsareena: Power Whip → Dondozo, Charizard: Protect (after a Solar Beam in sun) | rank 1 of 55 |
| 7434923 p1 t5 | Venusaur: switch to Sinistcha-Masterpiece, Archaludon: Snarl (not a forme name problem) | rank 17 of 63 |
| 7476374 p2 t5 | Archaludon: Protect, Pelipper: Tailwind: N1 confirmed | rank 7 of 16 |
| 7434923 p2 t4 | Basculegion: Last Respects, Archaludon: Aura Sphere | rank 22 of 78 |

## Still refused: four plays

| Replay, side, turn | Play | Check | Verdict |
|---|---|---|---|
| 7424617 p2 t5 | Expanding Force → opposing Sneasler | `turn/actions.ts`, `matchJoint` (`sameTarget`) | **fault, E1** |
| 7424617 p2 t1 | Shadow Sneak → partner | `legalActions`, no ally target | known limit |
| 7437815 p1 t2 | Screech → partner | same | known limit |
| 7416520 p2 t3 | Throat Chop → partner | same | known limit |

The three partner plays are never recommended.

**E1.** The rule is wrong; the state is right. On Psychic Terrain the engine lists Expanding Force as a spread move only. With one foe left the log has no `[spread]` tag, and the parser (`tools/replay/parse.ts`, `targetRef`, which does not look at the terrain) records a single foe. The two never match. The engine does recommend the move. The same refusal meets `what if … Expanding Force opp Sneasler`.
Smallest fix: in `matchJoint`, let an observed foe target match a listed `spreadFoes`. A true spread move is only ever listed that way, so nothing else changes. Test: that typed play, on Psychic Terrain, is ranked.

**E2.** The message is wrong too: `tools/cli/reasons.ts`, `whyNot`, answers every refused target with "does not consider attacking your own partner", also for a foe. Fix: say it only when the target is the partner.

## "nobody is on the field" after the last turn

7431547 and 7461843 have no turns at all (forfeit or inactivity at team preview). `tools/cli/session.ts`, `over`, needs `entries.length > 0`, so the earlier fix never applies. No play is affected. Fix: a replay with no turn 1 is over. Test: `why 1` on such a log names the winner.

## Other wrong targets

`targetClass` (`turn/movedata.ts`) treats every move missing from its hand lists as aimed at one foe. Among status moves in the usage data, these are not:

- the user: Minimize, Stockpile, Recycle, Baton Pass, Shed Tail, Curse (not from a Ghost)
- the user and partner: Howl
- the field or everyone: Perish Song, Chilly Reception

Each is offered once per foe, so the list holds twin plays and names a foe as the target. I did not check whether this changes a value, for example through that foe's Protect. Fix: add them to `SELF_MOVES` and `FIELD_MOVES`, and check Baton Pass, Shed Tail and Chilly Reception still switch. Howl needs its own look. Test: each is listed once. Revival Blessing is left to its own task.
