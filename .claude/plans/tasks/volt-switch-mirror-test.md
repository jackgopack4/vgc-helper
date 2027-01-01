# Test: Volt Switch at a species that both teams have

Bug N3 of `handoffs/bughunt-report-2.md`.

**Problem.** `what if Raichu Volt Switch opp Pelipper`, with a Pelipper on my bench too, was read as "Raichu switches to my Pelipper", without a word. `c392d05` should have fixed it, but the tests in `packages/vgc-core/test/commands/printed.test.ts` have no species on both sides.

**Add** tests where the same species is the opposing target and on my bench:
- with and without "opp", and in the printed form with an arrow;
- the printed pivot form, where my own copy of that species comes in;
- Ally Switch, and a plain "switch to Pelipper", which must stay a switch.

Run them against `22cb93e`, where the first must fail. If "Raichu Volt Switch Pelipper" without "opp" is unclear, say how it is read today. If a test fails on `main`, fix it in `commands/play.ts` as part of this task.

**Done:** the tests pass on `main`.
