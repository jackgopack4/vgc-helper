# Handoff: Volt Switch at a species that both teams have (2027-01-01)

Branch `volt-switch-mirror-test` from `65e55e0`. Bug N3. Tests only: `packages/vgc-core/test/commands/mirror.test.ts`. `commands/play.ts` needed no change.

- All 10 cases pass on `main`. At `22cb93e`, 8 fail and the 2 plain switches pass.
- "Raichu Volt Switch Pelipper" without "opp" is read as the move at the opposing Pelipper, with nobody named to come in. In `targetOf`, a bare name on the opposing field is theirs first; "my Pelipper" is needed to mean mine.
- All 1607 tests, typecheck, lint and the coverage report pass.
