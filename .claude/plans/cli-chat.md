# CLI for test driving the advice through chat

Written 2026-12-31 against `d5323da`. Implementer: Sonnet. Branch: `cli-chat` from `main`.

## Goal

The user describes a battle in plain words in a Claude session. Claude turns the words into CLI commands, runs them, and explains the advice. The same commands work when typed by hand.

User decisions (2026-12-31):
- Chat goes through a Claude session. The CLI itself calls no AI and needs no API key.
- Three kinds of battle: the user's own live games, saved replays, and made-up positions.
- A simulated practice opponent is not part of this plan.

## What is wrong today (checked by running it)

1. **Effects are lost.** `Whimsicott used Tailwind` does not put Tailwind up, and no command can. The reducer stores only what it is told (`state/reducer.ts`, `FieldChanged`); the replay parser sends these events, the CLI does not. In `fixtures/cli/walkthrough.txt`, adding the missing Tailwind changes the top choice of turn 2 from Protect + Sucker Punch (Garchomp) to Protect + Low Kick (Incineroar).
2. **No command for:** status, stat stages, items, abilities, Tailwind, screens, hazards, Gravity and the other rooms, volatiles, critical hits, exact HP (`80/135`), the opponent's leads.
3. **One event per line.** `undo` steps back one event, so it takes two to undo `lead A, B`.
4. **No saved battle.** Each run starts empty. Claude runs one shell command at a time, so it cannot hold a battle.
5. **No help, no reasons.** `help`, `why` and what-if questions are unknown. The output does not show what the opponent is expected to do.
6. `state` does not show boosts, volatiles, items, screens or hazards.

## Rules

`.claude/PROJECT-NOTES.md` applies in full. In addition:
- The grammar stays in `packages/vgc-core/src/commands/` (pure, never throws), because voice will reuse it. Files, clock and session code stay in `tools/cli/`.
- No change to `turn/`, `infer/`, `preview/`, `state/` or any config default. If a step seems to need one, stop and ask.
- Every old command keeps working. Each behaviour change has a test that fails on the old source.
- Battles and teams that the user saves are private: git ignores them, and they never go into a fixture, commit or handoff.

## Step 1. Grammar and effects (core)

**New commands.** All take `my` / `opp` before a name, as today. Accept the forms shown and obvious word-order variants.

| Input | Event |
|---|---|
| `opp lead A, B` and `lead opp A, B` | two `SwitchedIn`, slots 0 and 1 |
| `Garchomp burned` / `is paralyzed` / `poisoned` / `badly poisoned` / `asleep` / `frozen` / `cured` | `StatusChanged` |
| `Incineroar atk -1`, `Incineroar -1 atk` (also attack, def, spa, spd, spe, speed) | `StatChanged` |
| `Incineroar item Sitrus Berry`, `... item Sitrus Berry used` | `ItemRevealed`, `consumed` |
| `Garchomp ability Rough Skin` | `AbilityRevealed` |
| `tailwind opp`, `reflect me off`, `light screen opp`, `aurora veil me` | `FieldChanged` with `side` |
| `spikes me 2`, `stealth rock opp`, `sticky web me off`, `toxic spikes opp 1` | `FieldChanged`; the side is the one whose Pokémon are hurt |
| `gravity on`, `magic room on`, `wonder room off` | `FieldChanged` |
| `Garchomp taunted`, `encored Earthquake`, `disabled Protect`, `confused`, `seeded`, `yawned`, `substitute`, `perish 3`, and `... off` | `VolatileChanged` |
| `my Kingambit hp 80/135` | `HpChanged` with `hp` and `hpPct`; my side only |
| `my Kingambit hp 40 crit`, `Garchomp hp 88 from sandstorm` | `HpChanged` with `crit` or `from` |
| `help`, `help <topic>` | a command, not an event |

**Several events in one line:** split on `;`. Commas stay list separators. Each part is parsed against the state after the part before it, so the splitting and folding belong to the session (step 2), with a pure helper in the core for the split.

**Effects that follow from a move.** New pure module `commands/effects.ts`: `impliedEvents(state, event)` returns `{events, reminders}`. `parseCommand` adds the events after the `MoveUsed`, and the echo names them: `Whimsicott (me) used Tailwind; my Tailwind up`.
- Add events only for effects that are certain when the move works: Tailwind, Trick Room, Reflect, Light Screen, Aurora Veil, weather and terrain moves (`FIELD_MOVE_EFFECT`), entry hazards (one more layer on the other side, up to the limit), Gravity, Magic Room, Wonder Room, and stat raises on the user from status moves, if an existing table in `turn/` gives them. Set `by` so item extensions work.
- Nothing for a move marked `failed`. Nothing when the effect is already up and the move would fail (Tailwind, screens, the same weather or terrain, Gravity), with a note. Aurora Veil only in snow.
- Everything that can be blocked, missed or changed by an ability or item is a **reminder**, never an event: Intimidate on entry, secondary effects, stat drops on a target, Encore, Taunt, status moves, Defog, Rapid Spin, Court Change, self drops of damaging moves. A reminder gives the exact command to type. At most one reminder line per event.
- Contrary or Simple known on the user: a reminder, not an event.

**Trap:** the reducer treats `trickroom` with `true` as a toggle, and the same holds for Magic Room and Wonder Room. So `used Trick Room` and then `trickroom on` would switch it off. `<room> on` while it is on must do nothing and say so. Repeating `tailwind me` must not restart its timer.

**Done when:** each table row has a test, each implied effect is tested up, already up, and failed, and the Tailwind case above gives the new top choice. Random text still never throws (extend the existing tests). `walkthrough.txt` still plays with only expected warnings; its advice changes, and the handoff says how.

## Step 2. Saved battles

`--battle <name>` loads the battle, or creates it, and saves after every accepted line. Input still comes from stdin, so Claude sends several lines in one call and needs no quoting for names such as King's Rock:

```bash
npm run -s cli -- --battle friday-1 <<'EOF'
Whimsicott used Tailwind; Garchomp used Dragon Claw on my Kingambit
my Kingambit hp 60
end turn
advise
EOF
```

**Format.** One JSON file per battle in `tools/cli/battles/` (git ignores it): a version, the options that change results (profile, level, view, HP rounding), the team, and a list of entries. An entry has the typed text and its events. The list is the truth: loading folds the events again with `observe`. A 10-turn replay has 131 events and folds in 52 ms (Apple M1 Pro), so no state is stored. Write to a temporary file, then rename. Names use letters, digits and `-` only. A damaged or newer-version file gives a clear error and is never overwritten.

**Session rules:**
- One line is one entry and applies whole or not at all. Today an error in the middle keeps the first events; change that.
- A rejected line stops the rest of a `--battle` batch. The output says which lines applied and which did not, and the exit code is 1. Without `--battle`, behaviour stays as today.
- `undo` removes the last entry. `undo 3` removes three.
- `log` lists entries with numbers and turns. `fix <n> <line>` replaces an entry and `drop <n>` removes one. Both fold again from the start. If a later entry then fails, change nothing and say which entry failed.
- A flag that differs from the saved option applies to that run only, and the output says so. This allows `--profile device` to show what the glasses would say.
- `--from <name>` copies a battle into a new one, for what-ifs. `--list` shows saved battles. Never delete a battle.
- `team <name>` loads `tools/cli/teams/<name>.txt` (git ignores the folder); `team save <name>` writes it. The pasted form keeps working.

**Board.** `state` shows turn, field with turns left, and for each Pokémon HP, status, boosts, volatiles, item and ability when known, moves seen, and slot. With `--battle`, the last output of a run is a board of at most 8 lines if anything changed.

**Done when:** tests show the same state and advice from one process and from one process per line, for the walkthrough and one replay; fix, drop and undo work across processes; a failed line leaves the file as it was. Tests use a temporary folder.

## Step 3. Made-up positions

`set` commands edit the board directly. They are entries like any other, so undo, fix and copying work.

- `set turn 4`, `set tailwind opp 2`, `set trick room 3`, `set weather sun 4`, `set reflect me 2`: value and turns left.
- `set my Kingambit hp 60`, `atk +2`, `burned`, `item none`, `fresh` (just came in, Fake Out works) or `settled` (has been in a turn).
- `set field my A, B vs opp C, D` puts four Pokémon on the field with no entry effects. Entry effects that the engine would otherwise apply, such as Drought, are listed as reminders.

An edit is not evidence. It must not change the guesses about the opponent's sets or skill level: fold it outside `observe`, keep `inference` as it is, and clear the pending turn. Implement it in `tools/cli/position.ts` as a pure function from state and edit to state. Reject impossible boards (over 4 brought, a fainted Pokémon active, HP outside 0 to 100).

**Done when:** a position built with `set` gives the same top 3 as the same position reached by events, for two cases where no opponent evidence differs; and an edit leaves `inference` and `levels.posterior` deep-equal.

## Step 4. Reasons and what-ifs

- `advise` also prints the two or three most likely opponent plays with their chance. In words: `Garchomp: Earthquake, Incineroar: Fake Out → Kingambit (31%)`. Use `opponent.byLevel` weighted as the engine weights it.
- `why` or `why 2`: for that option, the expected value, the opponent plays that matter most, and for each the damage given and taken, KO chances and value. Mark the worst one. Use `keepOutcomes`, `outcomes.pairs` and `valueOf`. Show numbers from the engine only; write no new scoring.
- `what if Whimsicott Tailwind, Kingambit Sucker Punch Garchomp`: that play's value, rank, and difference from the best, with the same detail as `why`. Parse it with the existing names and match it with `matchJoint`. An illegal play says why. A play that the caps skipped is searched again with higher caps for that call only, and the output says so.
- `--json` carries all of this.

**Done when:** the sum of chance times value over the opponent plays equals the printed value within 0.05 for the default mode, on three replay turns; `what if` on the top option gives rank 1 and the same value.

## Step 5. Replays

`--replay <id or file> --side p1|p2 --battle <name>` starts a battle from a saved replay. Use `parseReplay`, and the fold and `rankOf` from `eval-replays.ts`: move shared code out, do not copy it, and keep that tool's results the same.

- Start: load the team, sheets, the four brought and the leads. Then `advise`, `why` and `what if` work as usual.
- `next` shows what the player really did, its rank in the engine's list, and the opponent's real play. Then it folds the turn and shows the board and the advice for the new turn.
- `goto <turn>` moves forward without the advice in between. To go back, use `undo`.
- **No spoilers.** Nothing printed or saved in the battle file may show later turns or the winner before they are reached. Save the replay id and the turn reached; read the log again on load. The result shows at the end.
- Say so when a turn is marked unreliable or its actions were not fully seen.
- HP rounding is `floor` for replays, as in the evaluation.
- Typed lines after `goto` start a what-if: `next` is then refused, with a message to copy the battle first.

**Done when:** for two replays and both sides, the rank shown on every turn equals the one from `evaluateSide`, and a test finds no later move, species or winner in the output or the file.

## Step 6. Record, skill, documents

- **Flags:** `flag <text>` saves a comment with the turn, the board and the current top 3. `note <text>` saves a comment alone. `report` prints Markdown: per turn the top choice, what was really played and its rank, then the flags with their boards. This is how bad advice gets back to the planner.
- **Skill:** `.claude/skills/vgc-battle/SKILL.md`, used when the user wants to play, test or review a battle. It says how to run the CLI, one example for each kind of battle, and these rules:
  - Turn the user's words into commands. Show the board after each turn so that the user can correct it.
  - Never invent an event, HP number or target. Ask one short question when a missing fact could change the advice. Otherwise go on and say what is assumed.
  - Pass on reminders and warnings that matter. Fix mistakes with `fix`, not with an opposite event.
  - Give the top choice first, then the reason from `why`. Keep the engine's advice apart from Claude's own opinion, and label the opinion.
  - In a live game keep replies short: the turn timer is 45 s.
  - In a replay, never open the log file.
  - When the user disagrees with the advice, offer to `flag` it.
  - Never commit battles or teams.
- **Documents:** README commands, `help` text, a handoff with its row in `.claude/README.md`.
- **Bundles:** run `npm run build:bundle`, since the core changed. Turn answers in the cases bundle must not change; the core bundle stays under 1.5 MB.

**Done when:** a new Claude session in the repo, with only the skill, plays one made-up live turn, three replay turns and one made-up position, with no help from this plan. Record what went wrong and fix the skill or the messages.

## Checks for every step

`npm test`, `npm run typecheck`, `npm run lint`, `npm run coverage:report` on Node 24. One commit per step. A call with `--battle` and no `advise` should take under 1 s on an Apple M1 Pro; report the time.

## Not in this plan

A simulated opponent, AI calls in the CLI, fetching pastes or replays from the web, voice, the Lens, changes to the engine's choices. If the test drive shows bad advice, flag it; the planner decides.
