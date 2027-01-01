# Handoff: CLI for test driving the advice through chat

Plan: `.claude/plans/cli-chat.md`, steps 1 to 6. Branch `cli-chat` from local `main`. Not pushed.

## Result

A battle can be typed, saved, edited, explained, replayed and reviewed through `npm run cli`, and a Claude session can run it with `.claude/skills/vgc-battle/SKILL.md`. Nothing changed in `turn/`, `infer/`, `preview/`, `state/` or any config default.

| commit | what |
| --- | --- |
| `d62fa2f` | step 1: grammar and move effects (core) |
| `8a0a9bf` | step 2: saved battles |
| `8bab31f` | step 3: `set` for made-up positions |
| `67ad124` | step 4: likely opponent plays, `why`, `what if` |
| `130badb` | step 5: battles from replays |
| `a6dafec` | step 6: flags, notes, report, skill, fixes from the trial |
| `24277ac` | Lens bundles rebuilt |

This file and its row in `.claude/README.md` are one more commit.

## Commands

| command | does |
| --- | --- |
| `team` (paste, `/end`), `team <name>`, `team save <name>` | my six |
| `opp A, ...`, `oppsheet` (paste, `/end`), `brought`, `lead`, `opp lead` | set up |
| `A used Move on B`, `A hp 45` / `80/135` / `crit` / `from x`, `A fainted`, `switch B in for A`, `A mega`, `end turn` | a turn |
| `A burned`, `A atk -1`, `A item X [used]`, `A ability X`, `A taunted` (and other volatiles, `off`) | status |
| `weather`, `terrain`, `trickroom`, `gravity`, `magic room`, `wonder room`, `tailwind`, screens, hazards | field |
| `set turn`, `set <field> <turns>`, `set A hp/stat/status/item/fresh/settled`, `set field A, B vs C, D` | made-up positions |
| `preview`, `advise`, `state`, `log`, `help [topic]` | show |
| `why [n]`, `what if <my two actions>` | reasons |
| `next`, `goto <turn>` | replays |
| `undo [n]`, `fix <n> <line>`, `drop <n>` | correct |
| `flag [turn n] <text>`, `note [turn n] <text>`, `report` | review |

Several events may share a line with `;`. Flags: `--battle`, `--from`, `--list`, `--replay <id or file> --side p1|p2`, `--profile`, `--level`, `--view`, `--hp-rounding`, `--json`, `--cold`.

## Walkthrough advice

Typing Tailwind now puts it up, and some other effects and drops follow. First choice on each turn, `main` against this branch:

| turn | before | after |
| --- | --- | --- |
| 1 | Protect + Low Kick (Incineroar), -9.2 | the same |
| 2 | Protect + Sucker Punch (Garchomp), -16.2 | Protect + Low Kick (Incineroar), -11.9 |
| 3 | Protect + switch to Basculegion, -31.1 | the same, -31.2 |
| 4 | Moonblast (Dragonite) + switch to Basculegion, -23.2 | Moonblast (Dragonite) + Low Kick (Incineroar), -19.0 |
| 5, 6 | | the same |

The "evidence contradicts every candidate for Incineroar" warning before the turn 3 advice is gone. Reminders are now printed.

## Timings (Apple M1 Pro, Node 24)

- A `--battle` call with `state` and no `advise`, through `npm run`: 0.42 to 0.46 s for the walkthrough's start, and about the same for a replay at turn 9.
- `advise` on the walkthrough, cold: 45 to 240 ms a turn.
- Core bundle: 1,263,223 bytes (limit 1.5 MB). The answers in the cases bundle did not change.

## Departures and choices

- **Bug fixed:** `lead`, `switch` or a move by my Mega holder (listed under the Mega name) made it already Mega. It now comes in un-evolved.
- `weather` or `terrain` that is already up does nothing, so its timer is not restarted.
- `spikes me` and `toxic spikes opp` without a number add one layer.
- `fix` and `drop` read the later entries' text again, not their stored events, so implied effects stay right. A line that did nothing is not an entry.
- A line with `;` that fails shows only why. `team`, `undo`, `fix`, `drop`, `next` and `goto` must stand alone.
- `undo n` with fewer than n entries is refused. `team save` does not overwrite a different team.
- `flag turn n` and `note turn n` are new: after `next`, a plain `flag` is about the new turn.
- `what if` without a target picks the best matching play and says how many matched.
- Step 6 is two commits, so that the bundle header names a commit that holds the core change.

## Trial of the skill

A fresh agent with the skill, the CLI output and one paste played a live battle (preview and two turns), three replay turns and a made-up position, from scripted user messages.

| found | done |
| --- | --- |
| The Intimidate reminder told a Defiant holder to lower its Attack | stat drop reminders follow Defiant, Competitive, Contrary, Simple and blocking abilities |
| A turn already played could be flagged only after `undo` | `flag turn n` |
| "mega" was rejected in `what if` before a target | it may stand anywhere after the Pokémon, also as `(Mega)` |
| Equal KO ranges, an unlabelled risk number, "Mega Charizard-Mega-Y" | reworded |
| The skill lacked a spread move, `my`/`opp`, fainted and Mega in positions, team reuse, a meaning for "strayed furthest" | added |

The fixes have tests, and the skill's live example was run again. No second fresh agent has played with the fixed skill.

## Known gaps

- A saved battle that no longer folds after a core change refuses to load. There is no repair command.
- `set` has no hazards. `set ... item` changes the board only: it is not evidence about the opponent's set.
- A name on both teams needs `my` or `opp`, also when only one of the two is on the field.
- Reminders do not look at Clear Amulet or Rattled, and move drops do not follow Mirror Armor.
- From the trial, not changed: a replay's "they did" line is in log order and can read oddly after a pivot move; nothing says which of my Pokémon replaced a fainted one; the preview score and EV have no stated scale in the output.

## After the handoff: changes from the user's test drive

- `2db44f0`: `why` and `what if` show each hit's damage range and knockout chance (`tools/cli/ranges.ts`).
- `a816058`, an engine change the user approved: Sitrus Berry between two hits now heals only after the hit that lands first, and it counts in the chance of being knocked out before moving. On turn 1 of the first replay the top choice is the same, with EV 86.9 to 84.3.
- `6e80af0`: Lens bundles rebuilt.
- Not done: `eval:replays` was not run again, and the Lens was not tried on a device or in Lens Studio.
