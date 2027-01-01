# Handoff: a base ability no longer rules out the Mega

Plan: `plans/tasks/mega-after-ability.md`. Branch `mega-after-ability`.

## Change

- New `infer/abilities.ts`. `abilityFits` keeps a candidate when the revealed ability is its own, or when it is a Mega candidate whose base forme can have it (`data/legal-abilities.json`, all slots). Used by `onAbilityRevealed` and `seedFromReveals`.
- The same mistake in other places, fixed:
  - `oppAttacker` and `oppDefender` gave a Mega candidate still in base forme the Mega's ability. Without a team sheet it now gets the revealed ability, else the base forme's most used one (`unevolvedAbility`). This also changes advice before anything is revealed.
  - A rebuild after a contradiction forced the revealed base ability onto the Mega entry. The Mega entry now keeps its own.
- `turn/oppability.ts` behaves as before; its `baseAbilities` and the Mega test moved to the new file.

## Checks

- `test/infer/mega-ability.test.ts`: 12 tests. On the old source 9 fail. The other 3 are the "must stay true" cases that already held (neither forme's ability, Mega-only ability, a non-stone item).
- Two older tests assumed the old rule and were updated. `reveal.test.ts`: after Rough Skin, Mega Garchomp stays (fails on the old source). `m7c-resolver.test.ts`: its "no Mega" case was a revealed Lightning Rod; it now removes the Mega candidates itself (passes on both sources).
- Open sheets, `eval:replays` on 50 replays (Apple M1 Pro), `main` against this branch: summary, sensitivity, parser warnings and every side record are the same, timings left out.
- Closed-sheet check (throwaway script: the sheet replaced by the team list, both sides): candidate sets rebuilt 41 times before and 17 after. None for Salamence, Staraptor, Floette-Eternal or Golisopod after. The plan's trial had 18.

## Not fixed

- `abilityProbs` (`infer/query.ts`) still reports a Mega candidate's Mega ability before it evolves. Only a frozen reference file in `tools/stepped/test` calls it.
- A rebuild with a revealed Mega Stone also builds base-forme candidates that hold the stone. This predates the change.
- The Lens bundles are not rebuilt (task rules).
