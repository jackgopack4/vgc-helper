# Handoff: a copied ability is not the Pokémon's own (bug N5)

Task: `plans/tasks/copied-ability.md`. Branch `copied-ability` from `revival-blessing` (`e05a1a8`), local only. Only `tools/replay/parse.ts` and a new test file changed.

## The change
A Pokémon whose ability was copied or swapped is marked, and no ability is revealed from it until it switches in again or changes forme for good (`detailschange`: a Mega Evolution gives the Mega's ability). Items still show.

## What is legal here
Holders from `packages/vgc-core/data/legal-abilities.json` with `legal-mD.json`. The repo has no learnsets, so moves come from Showdown `3d04c821`, `data/mods/champions/learnsets.ts`, counted over the legal species. Line formats: `sim/pokemon.ts` `setAbility`, `sim/battle.ts` `skillSwap`.

| Way | Legal users | Log line | Marked |
|---|---|---|---|
| Trace, Receiver | Gardevoir and 3 Megas; Passimian | `-ability … [from] ability:` | holder |
| Skill Swap (47), Wandering Spirit (Runerigus) | | `-activate … Skill Swap` | both |
| Role Play (8), Doodle (1), Entrainment (10), Simple Beam (5), Worry Seed (11) | | `-ability … [from] move:` | the one named |
| Mummy | Cofagrigus | `-activate\|holder\|ability: Mummy\|attacker` | attacker |
| Transform, Imposter | Ditto | `-transform` (still unmodeled) | Ditto |

Only Trace occurs in the logs; the other cases are tested with synthetic lines. A switch out restores the ability (`sim/pokemon.ts` `clearVolatile`).

## Results
- "is listed with" ability warnings over 252 logs (`fixtures`, 120 bug hunt): 2 before (7402845 turn 2, both sides), 0 after.
- `tools/replay/test/copied-ability.test.ts`: 13 tests. 10 fail on the old parser.
- Gates: `npm test` (145 files, 1622 tests), `npm run typecheck`, `npm run lint` and `npm run coverage:report` pass.

## Does the engine use the copied ability? No
The state has no place for one: the engine takes the listed or revealed own ability. Checked with `expectedDamage`, Raichu's Thunderbolt into a Gardevoir that traced Lightning Rod does 25%, so the engine still aims Electric moves at it. The old parser gave 0% once the copied ability had shown, but only by taking it for Gardevoir's own, and it kept that after a switch out. Using a copied ability needs engine code (a current ability that ends on leaving the field).

## Noticed, not changed
- A Mummy line also names the attacker's old ability (`[ability] …`), and Skill Swap names both old ones. These are true reveals that the parser does not use.
