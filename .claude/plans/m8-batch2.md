# M8 batch 2 — S6b limit ranking, S7 weight fit

Base: `8d6ae8b` (HEAD = origin/main). 50 fixtures: 32 fit, 18 held out (`fixtures/replays/index.json`). Baseline in `PHASE1-RESULTS.md` (winner full-turn top-1 19.7%, top-3 37.0%; lead pair top-1 8.0%; stat-point sensitivity 15.3%).

## Setup on a fresh machine

- Clone `https://github.com/jackgopack4/vgc-helper` and check out `main`. Node 22 or later (developed on Node 24). Run `npm ci` at the repo root. `@smogon/calc` installs from the committed `vendor/smogon-calc-master.tgz`; game data is committed in `packages/vgc-core/data/`. Do not run `data:build`.
- Read first: `.claude/plans/m8-cli-replay-eval.md` (the M8 contract), `.claude/handoffs/M8-batch1-handoff.md`, `PHASE1-RESULTS.md`, `README.md`.
- Check the base: `npm test` (about 1158 tests), `npm run typecheck`, `npm run lint`, `npm run coverage:report` all clean.
- The S5 cache (`tools/cli/out/`, about 200 MB) is gitignored and not on this machine. Rebuild it first: `npm run eval:replays -- --run-id base-<machine> --machine "<machine>"` (no `--report`, so `PHASE1-RESULTS.md` keeps the recorded baseline). Check that its top-1/top-3 match the baseline in `PHASE1-RESULTS.md`; if they differ, stop and report.
- Timing numbers depend on the machine. Name the machine (CPU model) next to every timing.
- Paths like `~/specs/vgc helper/...` and `~/.claude/plans/...` in older documents refer to the original machine. Plans are in `.claude/plans/` and handoffs in `.claude/handoffs/` in the repo.

## Rules

Hard rules from `m8-cli-replay-eval.md` apply: core purity, never throw on game input, GAP_GATE 0.005 and gate rules unchanged, no fabricated logs, do not touch `~/specs/vgc helper/Default`. Never lower search caps to save time. One commit per step, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push. Gates before each commit: vitest, typecheck, lint, coverage:report.

Fitting code and the seeded PRNG live in `tools/`. The core changes only in S7e (defaults), and only for values that pass the rule in "Changing a default".

## S6b: `M8 S6b: rank the Handed-to-M8 limits`

Read the S5 per-turn records (or the cache); do not re-run `advise` unless a field is missing.
- For each tag in the S6 table of `m8-cli-replay-eval.md` (with the S6a tags as they now are), and for each untagged limit listed there: **exposure** = share of turns where a move or condition under that limit is in a legal action of either side or in an observed action. **Close-call exposure** = exposure and the top-2 EV gap < 5.
- Report per tag: turns exposed, close-call turns, share of all turns, and a 95% bootstrap interval over replays (seeded).
- Rank by close-call exposure. Below 1%: stays open. Above 3%: write a follow-up item with a proposed fix (one paragraph each). 1–3%: listed, no action.
- State in the output that this is an upper bound, not a measured top-1 change.
- Output: a "Limit ranking" section in `PHASE1-RESULTS.md` and in `.claude/plans/m8-results.md` (create it; it replaces `~/.claude/plans/m8-results.md` from the main plan).

## S7: fit the weights

Objective: log-likelihood of the real joint under softmax(EV / τ) over `ranked`. For a partial turn, the probability is the sum over joints that `matchJoint` accepts. Unmatched turns and `excludeFromFit` replays are left out; count them. Fit on the fit split; report fit and held-out for every number. Report both sides; the winner side is the headline.

Time one full pass before each group and record it with the machine name. If a group needs more than 10 minutes per pass, stop and ask.

### group 1 — `M8 S7b: fit the linear value weights`
- Parameters: `value.ko` (40), `stage` (as one scale on the current per-stat weights), `tailwind` (12), `trickRoom` (15), `status` (1), τ. `hp` and `field` stay 1.
- Use `rescore` on the S5 cache. Coordinate descent on a coarse grid (about 5–7 values per parameter, around the default, log-spaced for `ko`, `tailwind`, `trickRoom`), two or three sweeps.
- `rescore` keeps the joint set and the opponent mix fixed (see its doc comment). So confirm the best point with a full `advise` run on the held-out split, and report rescore-predicted vs full-run numbers side by side.

### group 2 — `M8 S7c: fit the level temperatures and prior`
- Parameters: beginner temperature (25), intermediate temperature (12), beginner:intermediate prior ratio.
- Objective: opponent-action likelihood from `observe` (`levels.history[].likelihood`), no `advise`.
- Also report: per-level log-likelihood and top-1 of `oppPolicy` against the real opponent actions, and the joint-term ablation (correction 15): per level, set `focusFire`, `overkill`, `doubleProtect` to 0 one at a time and report the change in likelihood and top-1.

### group 3 — `M8 S7d: fit hazard, item and status weights`
- Parameters: `itemLoss` 8, `hazardEntries` 1, `sashBreak` 15, `hazardActive` 0.3, `screen` 12, `screenHorizon` 3, `delayed` 0.8, `choiceLock` 10, `perish` 60, `perishSwitchCost` 10, `confusion` 8, `accDropEquiv` 0.75, `leechSeed` 14, `cure`. Use group 1's values for the linear weights.
- These need a full `advise` per trial. Fit only parameters whose exposure (share of turns where the weight changes any EV) is at least 2% of fit turns; mark the rest "needs more data". Report each parameter's exposure.
- `itemGoneMin`: check only that setting it to 0 changes no top-1 on the fit set.

### group 4 — `M8 S7e: fit the preview weights`
- Parameters: `oppWeights.usageBlend` 0.5, the five term weights, `leadWeight`, `backWeight`.
- Targets: the revealed bring (revealed-in-top over revealed) and the real lead pair (log-likelihood of the lead pair under a softmax over the preview ranking, plus top-1 and top-3).

### Extra measures (any S7 commit)
- `view: 'actual'` vs `view: 'worst'`, overall and per level.
- Stat-point sensitivity again with the fitted weights.

### Changing a default — `M8 S7f: apply fitted defaults`
- Change a default only when the held-out log-likelihood improves and held-out top-3 does not drop. With 18 held-out replays, also report the bootstrap interval of the held-out log-likelihood difference; if it includes 0, say so next to the change.
- Every changed default gets a before/after row in `PHASE1-RESULTS.md`. Run `npm run coverage:report` if any limit status changes.
- Re-run the full baseline after the change and report it next to the original.

## Handoff

`.claude/handoffs/M8-batch2-handoff.md` in the repo: commits, test counts, timings per group with machine name, fitted values vs defaults (fit and held-out), which defaults changed, the limit ranking top 5, the joint-term ablation, departures with reasons. Stop after S7f; S8 and S9 come from the planner.
