# Measurement: bundles and scores after a wave

Run when the planner says that a wave is merged into `main`.

1. Rebuild both Lens bundles, in a commit of their own. `vgc-cases` must agree with the core.
2. `eval:replays`, open and closed, against the numbers before the wave.
3. `bughunt` on the 120 logs, open and closed: findings by check, before and after.
4. `advise` time, `cli` and `device` profiles, open and closed, with nothing else running. Name the CPU. Closed sheets mean more candidates and may be slower.

**Stop and ask** if an open-sheet top-3 falls by more than 1 point, or a median time rises by more than 10%.

**Done:** one table for each point in the handoff, and the bundles committed.
