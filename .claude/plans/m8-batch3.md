# M8 batch 3: S8 the `advanced` decision, S9 results and handoff

Written 2026-12-31 for a fresh implementer session. This finishes M8. M9 is out of scope.

- Base: the commit that adds this plan, on top of `9ff7ce1`. 1178 tests in 107 files pass; typecheck, lint and coverage:report are clean.
- Contract: `m8-cli-replay-eval.md` (S8, S9, Verification). Where this plan is more specific, follow this plan.
- Paths written `~/.claude/plans/<name>` in older documents mean `.claude/plans/<name>` in this repo.

## Setup

1. Work in the clone that holds this file. Node 22 or later. Run `npm ci` if `node_modules` is missing. Do not run `data:build`.
2. Read `m8-cli-replay-eval.md` (S8, S9, Verification, User decisions), `../handoffs/M8-batch2-handoff.md`, `m8-results.md` and `PHASE1-RESULTS.md`.
3. Check the base: `npm test`, `npm run typecheck`, `npm run lint`, `npm run coverage:report`, then `git status` (clean). If anything fails, stop and report.
4. Get the CPU model for the timings: `sysctl -n machdep.cpu.brand_string` on a Mac.

`tools/cli/out/` is gitignored. On the original machine it holds `eval-fitted3-m1pro.json`, the run on the current defaults. S8 does not need it. S9 compares against it.

## Rules

- Do not push.
- Never write or edit a replay log by hand.
- Never lower the search caps.
- Do not change `GAP_GATE` (0.005) or the coverage gate rules.
- The core package has no `window`, `fetch`, `fs`, `process`, timers, `Date`, `performance` or `Math.random`, and `src/turn` has no `console`.
- Never throw on game input.
- Name the CPU model next to every timing.
- Run vitest, typecheck, lint and coverage:report before each commit.
- One commit per step.
- Do not touch `~/specs/vgc helper/Default`.
- End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (the contract's trailer). No GitHub @-mentions.

For this batch:

- **No change under `packages/vgc-core/src`.** S8 measures and S9 documents. If you find a core bug, write it into "Handed to M9" and do not fix it.
- **Do not change a default, and do not reopen `itemLoss`, `screen`/`screenHorizon` or `cure`.** The user decided to hold them back.
- **Never pass `--report PHASE1-RESULTS.md` to `eval:replays`.** That flag overwrites the whole file, including the S6b and S7 sections.

---

## S8: does `advanced` need a design?

Commit: `M8 S8: measure opponent switches and Protects`. M8 does not implement the level. The output is a verdict and, for one verdict only, a one-page design.

### Why the contract's wording needs a sharper test

The contract asks for a design if switches or Protects are "badly explained (a high `unmatched` share, or a low likelihood on switch turns)". A low likelihood on switch turns cannot decide it:

- Those turns are picked by their outcome. Any forecast of an 11% event scores low on the turns where the event happens, even a perfectly calibrated one.
- It is also low by construction: `beginner` has `switchRate: 0` and `intermediate` a flat 0.05.

So S8 separates three faults, because each has a different fix:

| fault | meaning | fix |
| --- | --- | --- |
| list | the action is not in the engine's list | enumeration |
| rate | switches or Protects are predicted too rarely or too often overall | refit `switchRate`, `protectBase`, `protectMax` |
| timing | they follow the position in a way the policy misses | state-dependent choice: the case for `advanced` |

Only a timing fault supports a design. The contract's two raw numbers are still reported.

### Which side

"Loser's side" is the S5 term: the runs where "me" lost. The opponent being predicted is then the game's **winner**, which is the player `advanced` is meant to describe. That is the **headline group**. In code: `r.winner !== side`. Report the other group too, but it does not decide.

Use all 50 replays, pooled, and also show the fit and held-out splits. The held-out headline group alone has only 25 switches and 32 Protects.

### Data

Known counts of observed opponent slots, from `eval-fitted3-m1pro.json`. The tracker and the parser agree on all of them. **Your counts must match; if not, stop and find out why.**

| group | switch | Protect | other move | total observed |
| --- | --- | --- | --- | --- |
| headline (opponent won) | 69 | 80 | 475 | 624 |
| other (opponent lost) | 58 | 97 | 384 | 539 |

"Protect" is `STALL_MOVES` (`turn/movedata`). Wide Guard and Quick Guard count as other moves.

What was known when the bars were set: these counts, how many slots are threatened, and the engine's mean forecasts in the headline group (4.2% for a switch, 19.5% for a Protect). So the overall rates can already be guessed: the engine expects too few switches and probably too many Protects. **Whether threatened mons behave differently from the forecast was not looked at.** The timing bars were set by simulation on made-up outcomes. **Do not change a bar after seeing a result.**

### Hidden actions: the trap in this measurement

A mon that faints before it acts has no observed action, and threatened mons are the ones that faint. If only observed slots count, threatened mons look as if they switch and Protect more than they do, and S8 finds timing that is not there. About 25 headline slots and 84 in the other group are like this.

Voluntary switches resolve before moves and Protect has very high priority, so a mon that fainted without acting had done neither. Classify every opponent slot that was live at the decision:

| what the log shows | for the switch test | for the Protect test |
| --- | --- | --- |
| observed action | by its kind | by its kind |
| hidden, `cant` for flinch, recharge or Disable | not a switch | not a Protect |
| hidden, any other `cant` (sleep, paralysis, freeze) | not a switch | left out |
| hidden, and the mon fainted this turn | not a switch | not a Protect |
| hidden, anything else (for example the game ended first) | left out | left out |

Apply the rows in order. The `cant` reason is in `ReplayTurn.actions[<opponent>]`: the record of that slot with `kind: 'cant'` (compare the reason case-insensitively). Count what is left out, by reason.

### Code

1. **`tools/fit/levels.ts`.** Give `levelTurns` an optional last argument, a callback that receives, for each turn that has a `pending` and is not unreliable: the parsed turn, `pending`, the state at the decision, and the state after the turn's events.
   - The decision state is the state just before the event that first created this turn's `pending`. It holds the posterior from earlier turns.
   - Call it **before** the check that skips turns with no scores. A turn whose only action is unlisted has no score and must still be counted.
   - Existing callers and their results must not change.
2. **`tools/fit/kinds.ts`**, pure functions plus a `main`: `npx tsx tools/fit/kinds.ts --machine "<cpu>" [--out tools/cli/out]`. It uses `loadFixtures()`, `OPTS`, `bootstrapMean` (`lib.ts`) and `report.ts`, and writes `fit/kinds.md` and `fit/kinds.json`. It needs no `advise`. Folding all replays takes about 3 s on an Apple M1 Pro.
3. **`tools/fit/test/kinds.test.ts`.**

**The engine's forecast.** For slot `s` and kind `k`:
`P(k) = Σ over levels w[l] · Σ over joints in pending.dists[l] whose action at s is of kind k of p`,
with `w = decision.levels?.posterior ?? effectiveLevels(cfg.prior, cfg)`. This is what the engine believed before the turn.

**Two yes/no tests: switch, and Protect.** A slot enters a test when `P(k) > 0`, so the option was open to it, and its class above is not "left out". Its outcome `y` is 1 if it did `k`, else 0. An observed `k` with `P(k) = 0` is a list fault, not a slot in the test.

**The feature.** One feature, fixed in advance: a slot is **threatened** when the best `koProb` of any damaging move of my live actives on that mon is at least 0.5.
- Compute it on `withTopCandidates(decision, cfg.search.candidateMass, cfg.search.maxCandidates)` with one `DamageTable` per turn. Mirror `threatKO` in `turn/opponent.ts`, which is not exported. Do not export it.
- Coverage is good: in the headline group about 252 of 550 slots with a switch open are threatened.
- Do not try other features or cut-offs. With this few events, a search over features would find one by chance.

**Two measures per test**, each with a 95% interval from resampling whole replays (2,000 samples, seeded, as in `lib.ts`):

1. **Rate error** = mean of `y − P(k)` over the slots in the test. Positive: the engine expects `k` too rarely.
2. **Timing contrast** = mean of `y − q` over threatened slots, minus the same mean over the other slots.
   - `q` is the engine's forecast with the rate error taken out: `q = sigmoid(logit(P(k)) + b)`, with one `b` per test, found by bisection so that the mean of `q` equals the mean of `y`. Clamp `P(k)` to [1e-6, 1 − 1e-6] first. Keep `b` fixed while resampling.
   - Without this step, a plain rate error would look like missed timing.
   - For Protect, use only slots with `protectStreak` 0 on the decision state, and find `b` on those slots. The rate error still uses every slot in the test. After a Protect, a second one is unlikely by rule, and the engine already knows that.
   - `bootstrapMean` handles one mean, so write a small helper that resamples replays and recomputes the difference of the two means.

A contrast of +0.08 means threatened mons do `k` 8 points more often than the engine's own pattern says, compared with the others.

### Bars and verdict

Decide from the headline group, for switch and Protect separately.

| finding | bar |
| --- | --- |
| list fault | over 10% of the observed actions of that kind are in no level's list (`observedInList`) |
| rate fault | rate error at least 0.03 in either direction, and its interval excludes 0 |

| timing contrast, checked in this order | verdict for that kind |
| --- | --- |
| at least 0.05, and its interval is above 0 | **design needed** |
| the interval's upper end is under 0.10 | **no design needed** |
| anything else | **undecided: needs more replays** |

The overall verdict is "design needed" if either kind says so, else "undecided" if either kind says so, else "no design needed". Write into `m8-results.md`: the design page for the first, the numbers and what to re-run for the second, one paragraph with the numbers for the third.

What the bars can detect, from 300 simulated data sets per row on the real headline slots, with made-up outcomes:

| made-up truth | design | no design | undecided |
| --- | --- | --- | --- |
| switches: threatened and not threatened alike | 2% | 95% | 3% |
| switches: threatened 1.5 times as often | 37% | 49% | 14% |
| switches: threatened 2 times as often | 82% | 10% | 8% |
| switches: threatened 2.5 times as often | 97% | 1% | 2% |
| Protect: the engine's timing is right | 2% | 82% | 16% |
| Protect: right, but the overall rate is far too high | 0% | 99% | 1% |
| Protect: threat matters 9 points more than the engine says | 81% | 1% | 18% |

So the test finds a doubling and can miss an effect of 1.5 times. State this next to the verdict. State too that only one feature was tested: "no design needed" means this signal was not found, not that opponents never plan ahead.

A rate fault or list fault does not call for `advanced`. Add these to "Handed to M9", whatever the verdict:
- Rate fault: propose fitting `switchRate`, `protectBase` and `protectMax` on fresh replays. Expect one for switches.
- List fault: list every unlisted action with its replay, turn and cause.
- A Protect contrast whose interval is all below 0: the engine overreacts to threats. Propose fitting `protectThreat`.

### Report

Add `## S8: opponent switches and Protects` to `PHASE1-RESULTS.md`, after the S7 extra measures:
1. The verdict in one sentence.
2. For each group and kind: slots in the test, events, unlisted actions, left-out slots by reason.
3. The real rate for threatened and other slots, with counts, next to the engine's mean `P(k)` and mean `q` there.
4. Rate error and timing contrast with intervals, for both groups, pooled and by split.
5. The contract's raw number: each level's mean joint log-likelihood on turns with a switch, turns with a Protect and no switch, and other turns, by group. Say that it does not decide, and why.

Put the verdict, and the design if there is one, in `m8-results.md` under `## S8: the advanced level`.

### The design page, only for "design needed"

At most one page. It must cover:
1. **The evidence:** which kind, the rates for threatened and other slots, the contrast with its interval.
2. **Stage 1, no search:** a threat term on `switchRate`, like `protectThreat` for Protect, or a change to `protectThreat`. It targets the measured contrast directly and is far cheaper than depth 2, so it goes first.
3. **Stage 2, depth 2:** the contract's `simulateTurn(state, myJoint, oppJoint)` forward model, `depth: 2` and `beamWidth: 8` from `TURN_CONFIG.levels.advanced`. Name what it adds over stage 1: predicting my action, hitting the likely switch-in, and a partner Protect on a switch.
4. **Cost:** an estimate in pair resolutions per `advise` against today's calc and pair counts, and the 250 ms budget.
5. **The test it must pass:** held-out opponent log-likelihood improves over stage 1 on replays that were not used here.

### Tests

- A slot that fainted unseen counts as "no" in both tests; `cant` for sleep counts in the switch test only; a slot cut off by the game's end is left out of both.
- An unlisted-only turn reaches the callback, and `levelTurns` returns the same turns with and without a callback.
- `P(k)` weights the levels by the posterior and sums to 1 over switch, Protect and the rest.
- After the shift, the mean of `q` equals the mean of `y`. When outcomes follow the forecast apart from a constant shift, the contrast is near 0 and there is a rate fault.
- The verdict function returns each of the three verdicts at the edges of the bars, and a rate fault alone does not change it.
- Two runs give the same output, apart from timings.

---

## S9: results and handoff

Commit: `M8 S9: results, walkthrough and handed-to-M9 list`. Do the checks first, because the documents quote them.

### 1. Final evaluation

```bash
npm run eval:replays -- --run-id final-<machine> --machine "<cpu>" --no-cache
```

Nothing in the core changes in this batch, so every agreement number must equal run `fitted3-m1pro`. If `tools/cli/out/eval-fitted3-m1pro.json` exists, save this as `cmp.mjs` outside the repo and run it on the two JSON files. It must print `same`:

```js
import {readFileSync} from 'node:fs';
const load = p => JSON.stringify(JSON.parse(readFileSync(p, 'utf8')), (k, v) => (['adviseMs', 'machine', 'runId'].includes(k) ? undefined : v));
const [a, b] = process.argv.slice(2).map(load);
console.log(a === b ? 'same' : 'DIFFERENT');
```

This was checked at `9ff7ce1` on an Apple M1 Pro: `same`. On another machine, compare with "Baseline after the change" in `PHASE1-RESULTS.md`. If anything differs, stop and report.

From the new JSON, also take the warning counts and the number of advised turns over 250 ms. On the Apple M1 Pro, run `fitted3-m1pro` had 31 of 720 (4.3%), with a maximum of 440 ms.

### 2. CLI walkthrough

The contract asks for the fixture paste, the opponent's six, the bring-4, 5 or more turns, one `undo`, and each cold `advise` at 250 ms or less.

Create `fixtures/cli/walkthrough.txt`: the line `team`, then the content of `fixtures/pastes/valid-regmd.txt`, a blank line, then the lines below. It is a made-up command script, not a replay log, and the evaluation never reads it.

```text
/end
opp Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit
preview
brought Whimsicott, Kingambit, Sneasler, Basculegion
lead Whimsicott, Kingambit
switch Garchomp in
switch Incineroar in
advise
Incineroar used Fake Out on my Kingambit
my Kingambit hp 90
Whimsicott used Tailwind
Garchomp used Dragon Claw on my Kingambit
my Kingambit hp 60
end turn
advise
Whimsicott used Moonblast on Garchomp
Garchomp hp 35
my Kingambit used Kowtow Cleave on Garchomp
Garchomp fainted
Incineroar used Flare Blitz on Whimsicott
Whimsicott hp 20
end turn
undo
end turn
switch Dragonite in
advise
Whimsicott used Protect
my Kingambit used Kowtow Cleave on Dragonite
Dragonite hp 40
Dragonite used Extreme Speed on my Kingambit
my Kingambit hp 45
end turn
advise
switch Sneasler in for Whimsicott
my Kingambit used Sucker Punch on Dragonite
Dragonite fainted
end turn
switch opp Charizard in
advise
Sneasler used Close Combat on Incineroar
Incineroar fainted
opp Charizard used Heat Wave
my Kingambit fainted
Sneasler hp 40
end turn
switch Basculegion in
advise
state
quit
```

Run it three times:

```bash
npm run -s cli -- --cold < fixtures/cli/walkthrough.txt
```

It passes when it shows three bring-4 options, six `advice for turn` blocks (turns 1 to 6), one `undone`, five or more `opponent level:` lines, and a final `state` at turn 6 with Sneasler and Basculegion on the field.

These `!` lines are expected: Regidrago has no EVs line; "the evidence contradicts every candidate" (the HP values are invented); one action "outside the modeled list" (Extreme Speed); and the Charizard Drought hint. Any other `!` line is a finding.

**The 250 ms check.** Record all six times from each run, with the CPU model.
- The contract's limit applies to the laptop it was written on. The `M8-S0-S3` handoff names it: an Apple M4 Max. There, a time over 250 ms fails the check: stop and report.
- On any other machine, record it and carry on. On an Apple M1 Pro the first `advise` took 228 to 232 ms and turn 5 took 243 and 272 ms, so expect a miss there. Report it as a miss on that machine.
- Never lower the caps to pass.

**By hand.** A piped run covers everything but the `vgc> ` prompt. To play it by hand, run `npm run cli -- --cold`, type `team`, paste the team, type `/end` on its own line, then type the commands. `end` alone means "end turn", and `quit` leaves. When a species is on both teams, say `my Kingambit` or `opp Kingambit`. Put these steps in the handoff for the user. Say in the handoff that the run was piped, unless you really typed it.

**Test.** In `tools/cli/test/session.test.ts`, feed the file through `createFeeder` and check: six advice blocks, one `undone`, turn 6 at the end, and no `!` line beyond the four expected kinds. Log times; do not assert them.

### 3. `PHASE1-RESULTS.md`

The file has the measured sections already. Do not rewrite or renumber them.

- **Add `## Summary` at the top**, 15 lines or fewer, current numbers only: the winner's top-1 and top-3 with intervals, the level numbers, the defaults that changed, the S8 verdict, the top three limits, timings with the CPU model, and one line that the results describe Showdown play with guessed stat points.
- State the weak results plainly in it: winner top-1 went from 19.7% to 17.6% while top-3 went from 37.0% to 37.4%, with overlapping intervals; and the preview ranking predicts the real lead pair no better than a uniform guess.
- **Retitle** `## Baseline (run ...)` to say it is the baseline **before** the fitted defaults, and point to "Baseline after the change".
- **Add `## Final verification`** at the end: a row for each item in the contract's Verification list with its result, the final run id, warning counts, turns over 250 ms, the walkthrough times, and the test count.
- Check that everything in the contract's S9 list is present: agreement with intervals, per-level numbers, timings, fitted values against defaults, limit ranking, warning counts, stat-point sensitivity.

### 4. `.claude/plans/m8-results.md`

The contract wants the same content as `PHASE1-RESULTS.md` here. Point to that file instead of copying its tables, and record this as a departure. Keep the limit ranking that is there. Add:

- **`## Decisions`:** the user's decisions (public Bo3 logs, anonymized and committed; the `rescore` export; holding back `itemLoss`, `screen`/`screenHorizon` and `cure`), the change rule S7f used, and S8's bars and verdict.
- **`## Departures`:** collected from the five M8 handoffs (`M8-S0-S3`, `M8-S3b`, `M8-S4`, `M8-batch1`, `M8-batch2`) and this batch. One line each, with its handoff. Include S8's reading of "badly explained", and that `team <file or URL>` was planned for the CLI but only a pasted team works.
- **`## Handed to M9`:** the list below.

### 5. Handed to M9

Check each item against the code before you write it. Drop one only if it is no longer true, and say so in the handoff. Add what S8 finds.

**For M9 itself (bundle and device)**
1. Cache keys use `JSON.stringify` on the hot path: `calc/damage.ts:18-19`, `infer/evidence/speed.ts:14` and `infer/query.ts:92`.
2. `advise` is one blocking call. Run it from a deferred or chunked callback.
3. Hot loops use `.map`, `.reduce` and `.flatMap`.
4. The `device` profile's caps are a guess and the on-device budget is not measured. On an Apple M1 Pro, 4.3% of cold replay turns already exceed 250 ms with the `cli` profile. Use the figure from the final run.
5. `npm run build:bundle` points to `tools/build-bundle/build.mjs`, which does not exist. The bundle size has not been measured since M7.
6. `fixtures/cli/walkthrough.txt` can be the script for "the Lens output matches the CLI output".
7. `npm ci` reports 6 vulnerabilities (3 moderate, 3 critical). Nobody has looked at them. Check whether any is in a package that ends up in the bundle.

**Engine follow-ups (not M9 work; for the next engine milestone)**
1. The eight limits above 3% close-call exposure, with the fixes proposed in `m8-results.md`. The figures are upper bounds, so measure the top-1 change before keeping a fix.
2. `ally-switch` needs a registry review, not a fix.
3. **The preview ranking does not predict leads:** log-likelihood −2.70, against −2.708 for a uniform guess over 15 pairs. The fit found no weights that pass the change rule, so the terms may need work, not only the weights.
4. **Flatter opponent temperatures changed the advice.** Some switches that answered a likely move are no longer advised. `search.test.ts` S5 pins the old beginner temperature (25) to keep testing that switch.
5. The fitted temperatures and prior help where the opponent lost (+0.150 held-out) and may hurt where the opponent won (−0.057, interval includes 0).
6. **Fetch fresh replays before any new fit.** The 18 held-out replays have been used for several decisions and no longer give an unbiased check. The user runs `replays:fetch`.
7. Weights that need more data: `hazardEntries`, `sashBreak`, `hazardActive`, `choiceLock`, `accDropEquiv`, `leechSeed`. `confusion` is not identified: its optimum was at the edge of the grid. The fitted values that were not applied are in the "Not applied" table of `PHASE1-RESULTS.md`; the held-back ones are a user decision, not a to-do.
8. `focusFire` and `doubleProtect` show no clear gain in the opponent model. `overkill` does.
9. Depth 1 has no future value. A double Protect is the top choice on 5.7% of turns.
10. Usage priors are Reg M-C. Re-run `data:build` when `stats/2026-12` is published, then repeat the evaluation.
11. The fitted values describe Showdown play, which may differ from the game.
12. The CLI's `team` takes pasted text only, not a file or a URL.

### 6. Other documents

- **Master plan** (`please-help-me-write-graceful-wave.md`):
  - Mark `### M8` as `(DONE <date>)`. Link this plan, `m8-results.md` and `PHASE1-RESULTS.md`, and add a one-line result.
  - Add one line for each changed default: beginner temperature 25 to 50; intermediate temperature 12 to 40; prior 0.4 / 0.4 / 0.2 to 0.16 / 0.64 / 0.2.
  - In M7, mark "default 0.4 / 0.4 / 0.2" and "Still open for M8" as settled by M8. Do not delete the history.
  - In M9, add one line that points to "Handed to M9". Change nothing else there.
- **`COVERAGE.md`:** run `npm run coverage:report`. No limit changes status in this batch, so there should be no diff and 0 gate failures. If there is a diff, find the cause before you commit it.
- **`README.md`:** add the piped walkthrough command under Commands.
- **`.claude/README.md`:** add a row for `plans/m8-results.md`.

### 7. Final verification

All must pass before the S9 commit:

- [ ] `npm test`, with more than 1178 tests; `npm run typecheck`; `npm run lint`
- [ ] `npm run coverage:report`: 0 gate failures, no unexplained diff
- [ ] The walkthrough passes, and its times are recorded against the 250 ms rule above
- [ ] The final evaluation covers 50 replays and matches `fitted3-m1pro`
- [ ] Each of the three changed defaults has a before-and-after row in `PHASE1-RESULTS.md`
- [ ] `git diff --stat <base> -- packages/vgc-core/src fixtures/replays` is empty

---

## Handoff

Write `.claude/handoffs/M8-batch3-handoff.md` in its own commit, `M8 batch 3 handoff`, so that it can name the other two. Then stop. Do not start M9 and do not push. It must report:

1. Commits, with the test count at each.
2. **The S8 verdict first:** the headline numbers for switch and Protect (rate error and timing contrast, with intervals), the unlisted share, and which bars were met.
3. Whether the slot counts matched the table in S8.
4. Whether the final evaluation matched `fitted3-m1pro`.
5. The walkthrough: piped or typed, all times, the CPU model, any time over 250 ms, any unexpected `!` line, and the steps for the user to play it by hand.
6. The final verification list with the result of each item. Say plainly what failed or was skipped.
7. The "Handed to M9" items that you added, changed or dropped.
8. Departures from this plan, with reasons.
9. Decisions that are the user's to make.
