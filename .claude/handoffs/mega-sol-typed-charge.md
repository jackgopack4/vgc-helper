# Handoff: a typed Solar Beam by a Mega Sol holder

Task: `plans/tasks/mega-sol-typed-charge.md`. Branch `mega-sol-typed-charge` from `copied-ability` (`491e19c`), local only.

## The fault
It existed. After a typed `Meganium used Solar Beam mega` with no sun, the Pokémon stayed charging and Protect was not legal next turn. Both sides.

## The change
One rule, `needsCharge` in `state/reducer.ts`, used by `MoveUsed` and by `chargesNow` in `turn/resolve.ts`. The search already handled Mega Sol (`fieldFor`), so its behaviour is unchanged.

- My Pokémon has Mega Sol only in its Mega forme, even if the set lists `Ability: Mega Sol`.
- An opponent has it after its Mega Evolution, or once the ability is said or shown. Otherwise it charges as before.
- `observe`, `advise` and `why` read the charge from the same state as the board, so there is nothing else to correct. Checked in a typed session.

## Power Herb
Nothing added. It is not in this format: Showdown `3d04c821` `data/mods/champions/items.ts` marks it `isNonstandard: "Past"`, and `lookupItem` finds none, so no item can be "known" to be it. `charge-and-fire` named it as a case its parser change covers; that is moot here, and one of its test cases is made up.

## Results
- `test/state/mega-sol-charge.test.ts`: 7 tests. The 4 where Solar Beam should fire fail on the old source.
- Replay states: identical over 252 logs (`fixtures`, 120 bug hunt), 504 views, 43690 states.
- Gates: `npm test` (146 files, 1629 tests), `npm run typecheck`, `npm run lint` and `npm run coverage:report` pass.

## Noticed, not changed (from reading the code)
`MoveUsed` reads the weather as set. It does not look at Cloud Nine or Air Lock, which `infer/field.ts` does for damage evidence.
