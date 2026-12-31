# M8 batch 1 — S6a, S7a, S5 (after S4a and S4b)

Order: S4a → S4b (both in `~/.claude/plans/m8-s4.md`) → S6a → S7a → S5. One implementer, one commit per step, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push. Hard rules from `~/.claude/plans/m8-cli-replay-eval.md` apply (core purity, no throw on game input, GAP_GATE 0.005 and gate rules unchanged, no fabricated logs, do not touch `~/specs/vgc helper/Default`). Gates before each commit: vitest, typecheck (core + tools), lint, coverage:report.

S4c (fixture commit) happens when the user has run the fetch. S5 can be built before that; its "done" run needs the fixtures.

## S6a: `M8 S6a: limit tag fix (correction 21)`

Registry and notes only, in `packages/vgc-core/test/turn/coverage/moves.ts` and `test/turn/limits.test.ts`. No engine change.
- `lim:secondary-def-drop` keeps only Shadow Ball, Psychic, Earth Power, Focus Blast, Flash Cannon, Liquidation (total ≈ 0.200) and any other move whose secondary drops Def or SpD. Check each candidate against Showdown data at ref 3d04c82 (`data/moves.ts` `secondary.boosts`).
- A move whose only secondary drops Atk or SpA becomes `handled` (the resolver already applies those).
- New tag `lim:speed-drop-order`: Icy Wind (0.0150) and every other move whose secondary or primary effect drops the target's Speed. Note: "a Speed drop does not reorder this turn". Add its test in `limits.test.ts`.
- Regenerate `COVERAGE.md`. Gate failures stay 0.

## S7a: `M8 S7a: rescore export (user decision 3)`

Core, `src/turn/`. Pure, no throw.
- `advise(state, {keepOutcomes: true})` adds `result.outcomes` (opaque to callers): the evaluated joints in order, the opponent keys, the per-level opponent distributions, the level weights, the mode, and the `PairOutcome` for each evaluated (joint, opponent key) pair. Without the flag the result is unchanged (same object shape as today).
- `rescore(result, w: Partial<Pick<ValueWeights, 'ko' | 'stage' | 'tailwind' | 'trickRoom' | 'status'>>)` returns `{ranked, warnings}`: merge `w` over the weights used, recompute `valueOf` for every kept pair, recompute `byLevel` and `ev` the same way `advise` does (worstCase min, else weighted sum), sort with the same tie-break. Unknown keys warn `RescoreUnknownWeight`; a result without outcomes warns `RescoreNoOutcomes` and returns the old `ranked`.
- Known approximation, to state in the doc comment and in S7: `rescore` holds two things fixed that a full `advise` would change. (1) The joint set: `preScore` uses `value.ko` to prune to `maxMyJoints`. (2) The opponent distribution: `oppPolicy` uses `tailwind` and `trickRoom` through `speedValue`. S7 must therefore confirm the chosen weights with a full `advise` run on the held-out set before changing a default.
- Tests: default weights give the same `ranked` as `advise` within 1e-9 (keys and order); a raised `ko` reorders a synthetic case where a KO joint was second; unknown key warns; no throw on a result without outcomes. Measure the memory size of `outcomes` on the pivots scenario and report it in the handoff.

## S5: `M8 S5: eval:replays`

As written in the M8 plan, section S5. Additions:
- Use `parseReplay` output as is. Per turn: fold the events up to the turn start with `observeAll` and `infer: {hpRounding: 'floor'}`, call `advise` with `keepOutcomes: true`, and write each turn's `outcomes` to a cache file under `tools/cli/out/cache/<run-id>/` (gitignored) for S7 and S6b.
- Per-turn record in the JSON: replay id, side, turn, completeness (full / partial / none), real joint, rank by `matchJoint` or `unmatched` with a reason code, top-2 EV gap, the legal-action move ids of both sides (S6b needs them for exposure), observed opponent actions, and per-level opponent likelihood.
- A replay with more than 5% unreliable turns is reported and flagged `excludeFromFit`.
- Run id comes from `--run-id`; the clock is read only for timings.
- Before fixtures exist, test on synthetic sequences. When `fixtures/replays/` has logs, run on all of them and write the baseline section of `PHASE1-RESULTS.md` (top-1/top-3 with seeded bootstrap 95% intervals, preview numbers, per-level numbers, posterior, timings, warnings, stat-point sensitivity on 5 replays, double-Protect top-1 share).
- Add `.gitignore` entries for `tools/cli/out/`.

## Handoff

`~/specs/vgc helper/M8-batch1-handoff.md`: commits, test counts, S6a tag table before and after, `outcomes` memory size, S5 baseline numbers (or "pending fixtures"), departures with reasons.
