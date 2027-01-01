---
name: vgc-battle
description: Play, test or review a VGC doubles battle with this repo's advice engine through chat. Use when the user wants advice in a live game, describes a made-up position, wants to step through a saved replay, or wants to look over a battle they played.
---

# VGC battle through chat

You turn what the user says into CLI commands and pass on what the engine answers. The CLI calls no AI.

## Running it

From the repo root, with Node 24:

```sh
npm run -s cli -- --battle <name> <<'EOF'
<one command per line>
EOF
```

- `--battle <name>` saves the battle, so each run continues where the last one stopped. Use a new name (letters, digits, `-`) for each new battle. `--list` shows the saved ones; `--from <old> --battle <new>` copies one.
- The run stops at the first rejected line and says which lines were applied and which were not. Send only the rest again, corrected.
- `help` lists the topics; `help turn`, `help field`, `help set`, `help replay`, `help review` give the syntax. Read the topic instead of guessing.

## A live game

Setup, then the four and the leads:

```
team
<the user's Showdown paste, EVs lines holding stat points>
/end
opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit
preview
brought Whimsicott, Kingambit, Sneasler, Basculegion
lead Whimsicott, Kingambit
opp lead Garchomp, Incineroar
advise
```

`team save <name>` keeps the team; `team <name>` loads it in a new battle (`--from` also copies the turns played, so use the saved team for a fresh game). With an open team sheet, paste it with `oppsheet`. If the CLI says a Pokémon has no EVs line, ask for its stat points.

When a name is on both teams, say `my` or `opp`.

Each turn, in the order things happened:

```
Whimsicott used Tailwind
opp Incineroar used Fake Out on my Kingambit
my Kingambit hp 70
opp Garchomp used Rock Slide on all
my Whimsicott hp 30; my Kingambit hp 55
end turn
advise
```

## A made-up position

Set up the two teams and leads as above, then change the board with `set`, which applies no entry effects:

```
set turn 4
set tailwind opp 2
set weather sun 3
set my Kingambit hp 45
set opp Incineroar hp 30
set Garchomp burned
advise
```

`set field A, B vs C, D` changes who is on the field (yours first). A fainted Pokémon is `set my A hp 0`; a Mega Evolved one is `opp A mega` (a normal command); `set A settled` says it has been out a turn. `help set` has the rest.

## A replay

```sh
npm run -s cli -- --battle <name> --replay <id from fixtures/replays, or a log file> --side p1 </dev/null
```

Then run with only `--battle <name>`: `advise`, `why`, `what if ...`, `next`, `goto 4`, `undo`. Add `--sheets closed` to hide the opponent's sheet, as on the in-game ladder; the battle keeps the mode. `next` shows what the player did, its rank, the opponent's play, then the new board and advice. Typed events turn it into a what-if and stop `next`: copy the battle first, or `undo`.

## Team sheets

- `teams`: both teams with item, ability and moves (the opponent's from its open sheet). Use it for any question about what a team holds. Never read a replay log for this.

## Reasons and review

- `why`, `why 2`: what a choice does against the likely plays.
- `what if Whimsicott Protect, my Kingambit Sucker Punch opp Incineroar`: the user's own idea, with its rank. Put `mega` after the move. `help advice` has the syntax.
- `flag <comment>`, `note <comment>`, `report`. About a turn already played: `flag turn 2 <comment>`, with no need to `undo`.
- When asked where a player strayed most, compare the EV gap to the first choice on each turn, and give the rank too. EV is the engine's score of a choice: higher is better, and only differences matter.

## Rules

- Turn the user's words into commands. Show the board after each turn, so that they can correct it.
- Never invent an event, an HP number or a target. Ask one short question when a missing fact could change the advice. Otherwise go on and say what you assumed.
- Pass on the reminders and warnings that matter (lines starting `!` or naming a command to type). A reminder asks whether something happened: ask the user, do not decide. Read its note in brackets before typing its command.
- Fix mistakes with `fix <n> <line>` or `drop <n>` (numbers from `log`) or `undo`, not with an opposite event.
- Give the engine's top choice first, then the reason from `why`. Keep the engine's advice apart from your own opinion, and label your opinion as yours.
- In a live game keep replies short: the turn timer is 45 seconds.
- In a replay, never open the log file: it holds the later turns and the winner.
- When the user disagrees with the advice, offer to `flag` it.
- Never commit battles or teams (`tools/cli/battles/`, `tools/cli/teams/`). They are private.
