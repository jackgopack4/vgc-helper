# Engine fixes from the replay test drive

Written 2027-01-01 against `9ac7fa0` (`cli-chat`). Implementer: Sonnet. Branch: `engine-fixes`, which starts at that commit. Row numbers are those of `handoffs/test-drive-notes.md`.

## Goal

Fix the confirmed faults that change the advice, one commit each, and measure them together on the saved replays. Then fix the display problems in `tools/cli`.

Not in this plan: any change to a `TURN_CONFIG`, `PREVIEW_CONFIG` or `TURN_PROFILES` default, and any weight fit. See "Fake Out weight" below.

## What was checked

| Row | Result |
|---|---|
| 11 | **Confirmed, and wider than No Guard.** `abilityProbs` (`infer/query.ts`) returns the candidate's `ability` whatever the forme. With an open sheet that is the base ability, so every ability of an opposing Mega forme is missed in `turn/`, before and after it Mega Evolves. With closed sheets it is the other way round: Mega candidates carry the Mega ability (Raichu: No Guard 74%, Electric Surge 25%, Lightning Rod 2%), even while the Pokémon is in its base forme, and even after the forme is known (`Raichu-Mega-Y` on the field still reads 25% Electric Surge). So a closed-sheet Salamence that switches in has Intimidate at 1%. |
| 8 | **Confirmed in both directions** with small positions. Sylveon takes 16.8% from Fake Out when Farigiraf switches in beside it (should be 0), and 0 when Farigiraf switches out (should be 16.8%). Cause: `landsCore` in `turn/resolve.ts` asks the Pokémon that started the turn in each slot, not the one that is there when the move lands. |
| 2 | **Confirmed.** `scoreMove` in `turn/opponent.ts` takes 50 off a blocked priority move but keeps its damage, its KO term and the whole Fake Out flinch bonus. |
| 15 | **Partly as described.** The Fake Out is in the full list, at 13% (beginner) and 10% (intermediate) on turn 7. Every joint play with it falls below the eight that `oppTopK` keeps, so the search never sees it. |
| 13 | **Confirmed.** `allyswitch` is in none of the move sets that `targetClass` reads, so it counts as a move aimed at one foe and is listed once for each foe. That also causes row 10. |
| 17 | Not traced. Measure it again after steps 1 to 4. |

### Fake Out in the saved replays

51 replays, both sides: each turn where an opposing Pokémon was on its first turn out, had Fake Out on its sheet, and its action was seen. Marginal chance in the full policy.

| Case | Turns | Really used | Beginner | Intermediate |
|---|---|---|---|---|
| Nothing blocks it | 85 | 52% | 14% | 32% |
| My side has Armor Tail or Queenly Majesty | 11 | 0% | 13% | 11% |

On 11 of the 85 turns the kept intermediate plays had no Fake Out at all; on 4 turns neither level kept one and it was used.

### When a stone holder Mega Evolves, in the same replays

Actions by a Pokémon that held a stone while its side still had its Mega Evolution, so a second stone holder on a team counts as "stayed".

| Action | Mega Evolved that turn | Stayed |
|---|---|---|
| Any other move | 58 | 6 |
| Protect | 8 | 16 |
| Fake Out | 3 | 3 |

## Rules

`.claude/PROJECT-NOTES.md` applies in full. In addition:
- One commit for each step, with tests that fail on the source before that commit. Run each new test file against the old source and say so in the handoff.
- Never push. Do not merge. Ask the planner if a step needs a default changed, or if the plan is wrong.
- Damage and speed already use the worst case over formes (`forms: 'worst'`). Leave that alone.
- Do not change `candidate.ability` or candidate keys: the evidence updates read them.

## Step 0. Baselines

Run `npm run eval:replays -- --run-id <name> --machine "<cpu>"` on `8cb26ab` (before the Sitrus Berry change) and on the branch start. The berry change was never compared. Use a separate git worktree for the old commit. Never pass `--report PHASE1-RESULTS.md`.

## Step 1. Abilities follow the forme (row 11)

Add one reader for an opponent's ability with two cases, and use it everywhere `turn/` calls `abilityProbs`:

- **Now** (on the field before Mega Evolution, or switching in): in a Mega forme, that forme's ability with certainty (`megaAbility`). Otherwise the revealed or sheet ability; otherwise, for a candidate whose `forme` is a Mega, the ability of its base forme from usage data, or the species' first ability if there is none.
- **Acting this turn**: if the Pokémon can still Mega Evolve (`megaPossible`) and uses a move, the Mega forme's ability for that share of the candidates. Two holders acting in one turn share the one Mega Evolution equally.

**Exception, from the user:** a Pokémon keeps its base ability when that ability draws a type (`DRAW_ABILITY`: Lightning Rod, Storm Drain) and one of my active Pokémon has a damaging move of that type. Assume the Mega Evolution in every other case, Protect and Fake Out included.

Callers to go through: `abilityBase`, `topAbility`, the Sturdy line, and the direct reads near lines 939, 998, 1530, 1556 and 1760 of `turn/resolve.ts`; `isGrounded` and `oppPositivePriorityProb` in `turn/order.ts`; `turn/actions.ts` (Shadow Tag, Commander); `turn/status.ts`; `turn/risk.ts`. Three places already special-case Mega candidates by reading `c.ability`: the field setters, the auras, and `megaIntimidate`. With an open sheet they miss too (Drought, Fairy Aura). Move them to the new reader.

Calls in `resolve.ts` that have the `Actor` must say whether the Pokémon acts. Calls for a Pokémon that switches in must use "now".

Tests, open and closed sheets each: Zap Cannon from Raichu with Raichunite Y lands always, before and after the Mega Evolution; my inaccurate move at it lands always; Lightning Rod still draws when I have an Electric attack, and does not otherwise; Charizard with Charizardite Y brings sun; Salamence that switches in has Intimidate; a known `Raichu-Mega-Y` has no Electric Surge.

## Step 2. Blockers follow the occupant (row 8)

In `landsCore`, read `PRIORITY_BLOCKERS` from the Pokémon in each slot when the move lands: the one that switched in, not the one that left. A switch happens before any Fake Out. An unknown replacement counts as no blocker. Go through the same pattern elsewhere and fix what is wrong: Damp (near line 2100), Sweet Veil (near 1136), Magic Bounce on a side (near 1921), Friend Guard (near 838, where a partner that switches in counts as none).

Tests: both positions in the table above, for my side and for theirs.

## Step 3. A blocked move is worth nothing to the opponent (row 2)

In `scoreMove`, when a level knows that a priority move is blocked, its damage, KO term and flinch bonus do not count, in proportion to `pPos`. Keep the penalty. On Psychic Terrain this is per target: a Flying target is still hit. The beginner level stays unaware of abilities, as designed.

Test: intermediate gives Fake Out less than 3% into Armor Tail where its other attacks do damage, and the chance with no blocker is unchanged to 1e-9.

## Step 4. Ally Switch has no target (rows 13, 10, 5)

Give Ally Switch the `self` class. Check what else changes: `attackers` in the resolver no longer holds it, the opponent lists it once, and the label loses its target and its `(KO 0%)`. In `turn/job.ts`, leave out a KO range when both ends are zero. The Lens shows these labels too.

Test: one legal action for Ally Switch, and the existing Ally Switch tests still pass.

## Step 5. Measure

1. `eval:replays` after each of steps 1 to 4, against the baselines: top-1 and top-3 for the winner's and the loser's side, log-likelihood for each level, median and highest `advise` time with the CPU named.
2. The two tables above again, after the last step.
3. `drive-1`, turns 1, 3, 4, 7 and 10: the first choice and its value before and after. For turn 10, list the opponent plays that carry the value of the first choice, and say why it still wins if it does. Read the battle only; it is private, and a handoff may quote the replay but not its flags or notes.

**Stop and ask** if, over steps 1 to 4 together, top-3 on the winner's side falls by more than 1 point or a level's log-likelihood falls. Do not tune anything to recover it.

## Step 6. Display fixes, in `tools/cli` only

One commit for each group:
- **Team sheets** (1): a `teams` command with both open sheets: item, ability and moves. Name it in the skill, so that nobody reads the log by hand.
- **Ranges** (3, 4, 9): do not work out turn order a second time. Beside each range print the engine's own average and KO chance for that Pokémon, and mark the range as "before other effects" where the two can differ. Count an Intimidate that switches in.
- **Names** (7, 12): name the used item; say `opp` when both teams have the species. Show the Mega forme's ability after Mega Evolution (`board.ts`, use `knownAbility`).
- **Messages** (14, 16, 18): the Throat Chop reason; why each of my actions is missing (fainted first, fully paralyzed, flinched); "the replay is over".
- **Level**: with `--level worst`, the "likely from the opponent" list must use the same weights as `why`.

## Step 7. Finish

All four gates, `npm run build:bundle` in its own commit, rows moved to "Fixed" in `test-drive-notes.md`, and a handoff `handoffs/engine-fixes-handoff.md` with a row in `.claude/README.md`.

## Fake Out weight: waits for the user

Steps 1 to 4 do not make an open Fake Out likelier. The saved replays say the model is well below real play (32% and 14% against 52%), and that is a matter of weights: `features.fakeOut` is 1 for intermediate and 0 for beginner. The proposal is a separate fit of `fakeOut` after this plan, on fresh replays that the user fetches, with the usual held-out check. Raising `oppTopK` instead would cost time on SPECS and would not correct the chance.

Row 6 (usage data for Reg M-D) is the dated item in `PROJECT-NOTES.md`.
