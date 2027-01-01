# Fix: a copied ability is not the Pokémon's own

Bug N5 of `handoffs/bughunt-report-2.md`.

**Problem.** Gardevoir copies Lightning Rod with Trace. That line is read well. Later the log shows the copied ability at work (`-ability|p2b: Gardevoir|Lightning Rod|boost`), and `tools/replay/parse.ts` reports it as Gardevoir's own. On closed sheets that would also give the engine a wrong set.

**Change.** In the parser, remember that a Pokémon's ability is copied or swapped until it leaves the field or faints, and reveal nothing from it in that time. Cover every line that reveals an ability (`-ability`, `-activate`, `-immune`, `-block`, `[from] ability:` on damage, heals and boosts). Cover Trace, Skill Swap, Role Play and Doodle, as far as they are legal in this format.

**Also report, without changing it:** does the engine use the copied ability? For example, does it still aim an Electric move at a Gardevoir that holds Lightning Rod?

**Tests.** Trace then the copied ability at work: the revealed ability is Trace. After a switch out and in, reveals count again. Each other way of copying that is legal.

**Done:** the example (replay ending 7402845, side p1, turn 2) gives no "is listed with Trace" warning.
