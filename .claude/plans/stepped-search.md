# Plan: stepped search on SPECS

Status: plan only. Base: `main` at `5ef214b`. Source brief: `.claude/handoffs/stepped-search-handoff.md`.

## Goal

Turn advice on SPECS with no freeze, inside the 45 s move timer:

1. A first answer in about 2 s, marked as provisional.
2. The full device answer after that. It replaces the first answer. Target: 10 to 15 s wall time on a slow turn.
3. New battle input cancels the running search and starts a new one.

The core stays pure: no clock, no timers. The caller owns the time budget.

## Phase order

| Phase | What | Where | Gate to the next phase |
|---|---|---|---|
| 0 | Explain the Lens stops. Capture a device trace. | Lens (local, user wears the glasses) | A cause is found, or the stop rule in 0.4 fires. Then use section "If the cause is not found". |
| 1 | Stepped search in the core. `advise` becomes a driver of the job. | `packages/vgc-core`, desktop | Equality tests pass for all step sizes on the replay positions. All gates pass. |
| 2 | `observe` and team preview without long blocks. | `packages/vgc-core`, desktop, then device check | Equality tests pass. Device: no single step over the budget at p99, except a single pair (see Risks). |
| 3 | Lens driver. | Lens project (`lens/`), `tools/build-bundle` | Device acceptance numbers in step 3.3. |
| 4 | Speed work, only if phase 3 numbers miss the targets. | core, from the device trace | The missed target is met. |

Phase 1 and 2 need no device. They can start while phase 0 waits for the user.

## What was verified (desktop, Node 22, this repo at `5ef214b`)

Verified in the code:

- My joints are sorted by `preScore` before the pair loop (`turn/search.ts:107-111`).
- `infoByKey` is filled from `pol.info`, which has every joint, and the first used level wins (`search.ts:99-104`, `opponent.ts:311-313`). So a pair outcome does not depend on `oppTopK`. A small search shares pairs with the full search only when all other caps are equal (`maxCandidates`, `maxOppMoves`, `maxUnknownBench`, `candidateMass`, `minOppMoveProb`).
- `oppPolicy().full` is the same for any `oppTopK`. `top` is `full.slice(0, k)` renormalized (`opponent.ts:307-313`). One policy pass gives the small and the full distributions.
- The pair cap counts pairs not in the memo (`search.ts:127-133`). The union of the levels' top K is often larger than `oppTopK`. So `maxPairs = maxMyJoints * oppTopK` truncates. This confirms finding 1. I did not rerun the tier table.
- Caches in `resolvePair`, `DamageTable`, `orderCtx`, the calc cache (`calc/damage.ts`, cleared at 20000 entries) and the inference memos are keyed by their full inputs. I found no other mutable module state on the search path.
- `riskNote` calls `resolvePair` again with a changed state, and calls `outspeedProb` and `expectedDamage` (`risk.ts:69-83, 134-135`).
- `observe` calls `oppPolicy(base, l, cfg)` for every implemented level, with a new `DamageTable`, on the first action event of a turn (`track.ts:102-105`). It resolves its own config from its options. With other options than the search (for example no `profile`), its candidate view differs (`maxCandidates` 8 against 6), so its damage calcs do not hit the cache the search filled.
- `createPreviewJob` exists and is exported. It splits work by cell. Setup, `finish()` and `rankWith` run whole (`preview/matrix.ts`, `preview/select.ts`).
- ESLint already blocks `Date`, `performance`, timers, `process`, `window`, `fetch`, `require` and `Math.random` in `packages/vgc-core/src`, and `console` in `src/turn` (`eslint.config.mjs`).

Measured with scratch scripts (outside the repo), device profile, 12 replays (160 decision states, 154 `observe` policy calls):

| step | Node with JIT (ms) | `node --jitless` (ms) |
|---|---|---|
| one `resolvePair`, cold calcs | p50 0.18, p99 1.1, max 7.7 | p50 0.68, p99 2.3, max 6.9 |
| one `resolvePair`, warm calcs | p50 0.15, p99 0.7, max 3.0 | p50 0.64, p99 1.2, max 2.6 |
| `oppPolicy`, both levels, shared table | p50 4.3, max 28 | p50 15, max 33 |
| `oppPolicy`, one level, cold | - | p50 12, max 21 |
| view + table + `orderCtx` | < 0.1 | < 0.1 |
| `legalJoints` (no `preScore`) | 0.07 | 0.14 |
| `riskNote`, one recommendation | - | p50 0.05, p90 1.9, max 5.1 |
| `advise`, cold | p50 79, max 191 | p50 315, max 655 |
| `observe` on the first action, cold calcs | p50 4.4, max 9.5 | p50 13, max 53 |
| `observe` on the first action, warm calcs | p50 1.0 | p50 2.0 |
| preview: one cell | - | p50 3.2, p90 7.7, max 29 |
| preview: `createPreviewJob` setup | - | p50 0.4, max 1.0 |
| preview: `rankWith` | - | p50 1.9, max 3.3 |
| `selectPreview`, cold | - | p50 168, max 221 |
| one `DamageTable.opp` call, cold | - | p50 0.50, p99 3.5, max 5.0 |
| one `DamageTable.mine` call, cold | - | p50 0.21, p99 0.67, max 9.0 |
| `oppPolicy`, one level, all table entries already filled | - | p50 0.26, p99 1.1, max 1.1 |
| `moveProbs`, one mon | - | p50 0.03, max 0.16 |

The user measured up to 22 ms per opponent slot in `oppPolicy` (jitless). So one slot is too large for one unit. Almost all policy time is cold table calls: with the table filled, a whole level costs at most 1.1 ms.

Also checked:

- 40 positions, 9896 pairs: the pair outcomes are deep-equal when the pairs run in reverse order and the levels run in reverse order.
- 40 positions: `oppPolicy` with the shared search table gives the same `full` as `oppPolicy` alone (the call `observe` makes).
- No duplicate joint keys from `legalJoints` on 40 positions. The plan still handles duplicates (step 1.2).

Device to jitless ratio (estimate): device `advise` and `selectPreview` times divided by jitless times give 14 to 24. One pair: about 9.5 ms on the device against 0.66 ms jitless, about 15. Use 15 to 25 to guess device cost from jitless numbers. Consequences:

- `oppPolicy` for the first level is about 0.2 to 0.5 s on the device. It must be split below one slot, by move and target (step 1.2). The handoff did not list it.
- One pair can be about 100 ms on the device at the tail.
- One preview cell can be about 0.4 s on the device. Cells must be split.
- `observe` after a search is cheap (warm calcs, about 30 to 50 ms on the device). Cold, it can be about 0.2 to 1 s.

Not verified: any device number not in the brief, the `resolve.ts` share of time, whether the Lens runtime has a JIT, generators in the Lens runtime, the memory use of the bundle on the device.

## Phase 0: explain the Lens stops (local steps, user wears the glasses)

### 0.1 Diagnostic Lens script

Add a script `VgcDiag.ts` to the Lens project (`lens/`). It does not draw. It logs one line per event with the prefix `[DIAG]`:

- Heartbeat once per second: `[DIAG] hb seq=<n> t=<getRealTimeNanos in ms> dt=<getDeltaTime in ms> maxdt=<max dt since last hb> cond=<condition> mem=<MB held by condition C4>`.
- `OnPauseEvent`, `OnResumeEvent`, `TurnOffEvent`.
- `SnapOS.onThrottleStateChanged`: mode and frame-factor cap.
- `deviceInfoSystem.getBatteryState()` at start and on `onBatteryStateChanged`.
- Start and end of each work block, with its duration.

The time of a stop is the last heartbeat, within 1 s. The user notes the wall-clock time of each push, of taking the glasses off, and of each editor action.

The condition is a constant at the top of the script. Change it and push for each run.

### 0.2 Condition matrix

| Id | Condition | Work per frame | Worn |
|---|---|---|---|
| R3 | Repeat of run 3: `advise` with the four tiers of the brief (10x4, 20x4, 40x4, 40x6, with the other device caps) on the three positions of run 3 (cases 0, 4 and 5). Each job clears the calc cache and makes one cold and one warm call in the same frame, as run 3 did. 10 frames free between jobs, in a loop. Run 3 stopped about 0.8 s after a job ended, so probably early in the next job | 1.1 to 5.5 s block | yes |
| R3s | Same timing as R3 with CPU spin in place of `advise` (same block lengths, same 10-frame gaps) | 1.1 to 5.5 s block | yes |
| C0 | Idle: heartbeat only | none | yes |
| C1 | Idle on the table | none | no: take off after 1 min, leave 5 min |
| C2 | One long block, repeated: CPU spin for 10 s (loop on `getRealTimeNanos`), then 1 frame free | 10 s block | yes |
| C3 | Same total CPU in small steps: spin 20 ms per frame | 20 ms | yes |
| C4 | Memory growth with little CPU: keep 5 MB more arrays every 10 s, up to 300 MB or a stop | < 2 ms | yes |
| C5 | Real work, long blocks: `advise` device profile on the slow turn-1 case from `vgc-cases.bundle.js`, back to back | about 10 s | yes |
| C6 | The condition that stopped, wired against wireless | as that condition | yes |

Run each condition for 5 min or until a stop (C4: 10 min). Do 3 runs of each. Do not push during a run. Run C6 only for a condition that stopped.

Order, cheapest explanation first:

1. R3 (run 3 was 43 s, so 5 min runs are enough to see it).
2. C1 (glasses off).
3. If R3 or C1 matches a row in 0.3 with the stop rule in 0.4, stop here. Run only the contrast that row needs (R3 stopped: run R3s; C1 stopped: run C0).
4. Else run C0, C2, C3, C4, C5, in that order.

Device time: at least 90 min, most of it with the glasses on. The full matrix (R3, R3s, C0 to C5, 3 runs each) is about 2 h 15 min.

### 0.3 What each cause shows

| Cause | Expected log |
|---|---|
| Device standby or wear sensor | Stops in C1 soon after removal. System UI logs "suspend closes the card". `OnPauseEvent` or `TurnOffEvent` may come first. Not tied to load. |
| Real search work (memory, GC or a fault in the core) | Stops in R3, not in R3s. The stop comes during or just after an `advise` call. |
| Medium blocks with short gaps | Stops in R3 and R3s, not in C3. |
| Long-frame watchdog | Stops in C2 and C5, not in C3. The last heartbeat is just before a block starts. The stop comes at a similar time into a block. |
| Thermal or power throttle | Throttle mode goes to Medium or High before the stop. Stops in C2 and C3 after a similar total CPU time. |
| Memory limit | Stops in C4 at a similar `mem` value each run. Not in C3. If C5 stops and C2 does not, memory or GC in real work is likely. |
| Graphics fault | "no bound graphics context" errors before the last heartbeat, in any condition, also C0. Note: in run 1 these errors came about 80 ms after the stop, together with "suspend closes the card". That pattern (errors just after the stop) is a sign of a device suspend (first row), not of a graphics fault as the cause. |
| New push or editor action | The stop is within about 2 s of a push or editor action that the user noted. |
| Wireless link | Stops only in the wireless run of C6. The editor log shows a disconnect. |

### 0.4 Stop rule

- A cause is found when one condition stops in at least 2 of 3 runs and its contrast condition (R3 against R3s, R3s against C3, C2 against C3, C4 against C3, C1 against C0) does not stop in 3 runs. Confirm with 2 more runs of each.
- Stop phase 0 when all conditions have 3 runs and no condition stops in 2 of 3, or after 2.5 h of device time. Record "cause unknown" with the logs and go to "If the cause is not found".

### 0.5 Device trace

In the same session, capture a `.pftrace` over the editor's connection while the Lens already runs, during C5 and then during C3. Do not capture with a relaunch: it can miss the start. Record: share of time in `resolve`, calc and GC; frame times; any long GC pause. Keep the trace for phase 4.

Done when: the cause is named or recorded as unknown, the logs are saved, and one trace exists.

## Phase 1: stepped search in the core

### 1.1 API

New file `packages/vgc-core/src/turn/job.ts`. Export it from `turn/index.ts` and `src/index.ts`.

```ts
/** Caps that may differ for the first answer. Other caps must equal the full search so pairs are shared. */
export interface FirstCaps {maxMyJoints?: number; oppTopK?: number; maxPairs?: number}

export interface TurnJobOptions extends TurnOptions {
  /** Absent: no provisional answer; the job gives only the full result. */
  first?: FirstCaps;
}

export type TurnJobPhase = 'setup' | 'policy' | 'joints' | 'firstPairs' | 'firstAnswer' | 'fullPairs' | 'fullAnswer' | 'done';

export interface TurnJobProgress {
  phase: TurnJobPhase;
  /** Units run so far. */
  units: number;
  provisionalReady: boolean;
  done: boolean;
  /** Known after `joints`; 0 before. Unique pairs of the full search. */
  pairsTotal: number;
  pairsDone: number;
}

export interface TurnJob {
  /** The input state, by reference. A shown answer is stale when the current state is a different object. */
  readonly state: BattleState;
  /** Run at most `maxUnits` units. `Infinity` runs to the end. NaN, negative or 0 runs nothing. Never throws. */
  step(maxUnits: number): TurnJobProgress;
  progress(): TurnJobProgress;
  /** The first answer, with `provisional: true`, or undefined before it is ready or when `first` is absent. */
  provisional(): SearchResult | undefined;
  /** The full answer, or undefined before `done`. */
  result(): SearchResult | undefined;
}

export function createTurnJob(state: BattleState, opts?: TurnJobOptions): TurnJob;
```

Add `provisional?: true` to `SearchResult` in `turn/types.ts`.

Use an explicit state machine (phase plus cursor indices). Do not use generators.

`createTurnJob` does no work. All work is in `step`.

### 1.2 Units, in order

| Phase | One unit is |
|---|---|
| setup | Resolve both configs, the live check, `initInference` when the state has none, view, table, `orderCtx`, weights, used levels. One unit. |
| policy | For each used level: first the prefetch tasks of that level, one table call per unit (see "Prefetch" below). Then `oppPolicy` for that level as one unit. With the table filled it makes no cold calc (measured max 1.1 ms jitless). |
| joints | `legalJoints` (one unit). The `preScore` prefetch tasks, one table call per unit. `preScore` of all joints, in chunks of 20 joints per unit. Sort, then the cap simulation (one unit). |
| firstPairs | One `resolvePair` that is not yet in the memo. |
| firstAnswer | Aggregate and sort the first search (one unit). Per top recommendation: parts and mix (one unit), then one unit per `riskNote` rule, then one unit to pick the note. |
| fullPairs | One `resolvePair` that is not yet in the memo. |
| fullAnswer | As `firstAnswer`, for the full search. Then one unit to build the result. |

Prefetch: cold damage calcs are the real cost. One table call runs one calc for each distinct opponent candidate and forme (`expectedDamage` in `infer/query.ts`). So each move-and-target damage query is its own unit, and the step that reads the results runs after them with all table entries filled. Add to `opponent.ts`:

```ts
/** Every DamageTable call `oppPolicy(view, level, cfg, table)` makes: per opponent mon, per move, per target (and the Mega form of my mon), plus the `threatKO` and `flinchValue` queries. */
export function policyPrefetch(view: BattleState, level: Level, cfg: TurnConfig, table: DamageTable): PrefetchTask[];
export type PrefetchTask = {kind: 'opp' | 'mine' | 'oppAlly'; args: unknown[]};
export function runPrefetch(table: DamageTable, t: PrefetchTask): void;
```

Write the enumeration next to the code it mirrors (`listActions`, `hitOn`, `threatKO`, `flinchValue`), with the same options, so the table keys match. Do the same for `preScore` (`preScorePrefetch` in `job.ts`). A missed or extra task changes only speed, never a result: the table memo is keyed by its inputs. A test checks that nothing is missed (see "Tests").

`riskNote` rules: split `risk.ts` into the eight rule functions (Wide Guard, Outsped if Scarf, Protect fails, Redirected, KO'd first, Fake Out blocked, Feint, Crit risk), each returning its notes, plus `pickNote(notes)`. `riskNote` calls them in order, so there is one implementation. The Protect-fails rule runs a `resolvePair`, so count it as a pair unit in the checks.

Cap simulation: decide the evaluated joints of each search before any pair runs. For each search, run the same loop as `advise` (`search.ts:127-137`) on keys only, with its own set of pair keys, its own `maxPairs`, `maxMyJoints` and union of top-K keys. Then the order in which the pairs run cannot change which joints are evaluated. This also handles duplicate joint keys exactly as `advise` does: a second joint with the same key needs 0 new pairs and is evaluated again.

The first search uses the first `maxMyJoints` of the same `preScore` order, the union of each level's `full.slice(0, first.oppTopK)`, and `top` renormalized from that slice. The pairs of the first search are run first. The full search then runs only the pairs not in the memo.

When `first` contains a key outside `FirstCaps`, or a cap is not a non-negative finite number, ignore it and add a `BadConfig` warning to both results. Do not throw.

`stats`: `pairs` counts the unique pair keys of that search. `calcCalls` and `calcComputed` add per-step deltas of `calcStats()`, as `createPreviewJob` does. `tableEntries` reads the shared table. The equality tests leave out `calcCalls`, `calcComputed` and `tableEntries`.

### 1.3 `advise` as a driver

```ts
export function advise(state: BattleState, opts: TurnOptions = {}): SearchResult {
  const job = createTurnJob(state, opts);
  job.step(Infinity);
  return job.result()!;
}
```

No `first`, so no provisional work. `keepOutcomes` works as before.

### 1.4 How the caller controls time

The caller loops on its own clock:

```ts
const t0 = now();
let p = job.progress();
while (!p.done && now() - t0 < budgetMs) p = job.step(1);
if (p.provisionalReady && !shownProvisional) show(job.provisional());
if (p.done) show(job.result());
```

A unit cannot be interrupted. A frame can run over the budget by one unit (a pair is about 10 ms on the device, up to about 100 ms at the tail).

### 1.5 Cancel, restart, stale

- New battle input gives a new state object. The caller drops the old job and calls `createTurnJob(newState, opts)`. The core needs no cancel call: a job holds no global state.
- The calc cache is global and kept. The new job starts with warm calcs for any repeated calc.
- A shown answer is stale when `job.state !== currentState`. The Lens hides or greys a stale answer until the new job gives its first answer.
- Undo gives back an older state object. The caller may keep the last finished result per state object and show it again. This is optional.

### 1.6 Files and done check

| File | Change |
|---|---|
| `turn/opponent.ts` | Add `policyPrefetch` and `runPrefetch`. Add `topOf(full, k)` for the slice and renormalize, and use it in `oppPolicy`. `oppPolicy` itself does not change. |
| `turn/risk.ts` | Split into rule functions and `pickNote`. `riskNote` calls them. |
| `turn/job.ts` | New. The state machine. Move the bodies of `preScore`, `weightsFor`, `targetText` and the recommendation build here, or into a shared module both use. |
| `turn/search.ts` | `advise` becomes the driver. |
| `turn/types.ts` | `SearchResult.provisional?`. Job types. |
| `turn/index.ts`, `src/index.ts` | Exports. |

Done when (desktop): all tests in section "Tests" pass; `npm test`, `npm run typecheck`, `npm run lint` and `npm run coverage:report` pass; with `node --jitless` on the 160 states above, for each phase other than pairs: p99 at most 2 times the pair p99 (about 4.6 ms) and max at most the pair max (about 7 ms). List any table call above the limit (one `DamageTable.mine` call measured 9.0 ms). If the device check shows that such calls make long frames, split them: one unit per candidate and forme, which only fills the calc cache. Report the unit cost table (p50, p99, max per phase) in `PHASE1-RESULTS.md`.

## Phase 2: `observe` and team preview

### 2.1 `observe`

0. The Lens passes `observe` the same options as the job (`profile: 'device'`, the same `infer` options). Else the views differ and some calcs from the search are not reused. Checked on the 720 replay turns: `observe` with the `device` profile gives the same top move on every turn, and the level posterior moves by at most 0.001.
1. Device check first (local step): log the time of each `observe` call in the Lens on the case positions, after a search (warm) and on a fresh start (cold).
2. If every warm call is below the frame budget, do nothing more. The Lens calls `observe` after the search, so the calcs are warm.
3. If not, reuse the job's policy. The job keeps `full` per used level from its policy phase. Add an optional `TurnOptions.oppDists?: {state: BattleState; config: TurnConfig; dists: Partial<Record<Level, OppJointProb[]>>}`. `observe` uses it only when `oppDists.state === base`, the resolved config is deep-equal, and it has every implemented level. Else it computes as now. Add `TurnJob.oppDists()` that returns this after the policy phase.

Test (only if step 3 is done): on the replay `observe` calls, `observe` with a hint from a job gives a deep-equal result to `observe` without it. A hint with marked dists for the same state shows in `levels.pending.dists` (fails on old source). A hint for another state object is ignored.

### 2.2 Team preview

1. Split a cell into sub-units in `createPreviewJob`: one unit per my move (dealt), one per opponent move (taken), one for speed (three `outspeedProb` calls), one to close the cell. Add `step(maxUnits)` with these units. Keep `run(maxCells)` with its old meaning, built on the sub-units.
2. `finish()` is one unit.
3. Add `createSelectJob(input, opts)` in `preview/select.ts`: the matrix job, then `rankWith` as one unit. `selectPreview` becomes a driver of it (`step(Infinity)`).
4. Device check (local step): log the cost of each unit on the case preview. If `rankWith` is above the budget, split `scoreAllOptions` by bring-4 group.

Tests: on the replay preview inputs (50 replays, two sides each, those with open sheets), `createSelectJob` with step sizes 1, 7 and `Infinity` gives the same options, matrix and warnings as a frozen copy of today's `selectPreview` (see "Tests"). `run(maxCells)` still gives the same `JobProgress` sequence as today for `maxCells` 1 and 5.

### 2.3 Bundle load

The 0.8 s `require` is one block and cannot be stepped. Do it at Lens start, before team entry, behind a loading screen. Do not split the bundle in this plan. If phase 0 ties a stop to the load, measure a separate data bundle in phase 4.

### 2.4 `initInference`

It is a setup unit of the job (step 1.2). All 720 replay states already have inference, so the replay tests do not cover it. Add one test with a state that has no inference.

Done when (desktop): the tests pass and all gates pass. Device: one cold `observe` and each preview unit are logged; the numbers go into `PHASE1-RESULTS.md`.

## Phase 3: Lens driver (local steps)

### 3.1 Driver

In the Lens project (`lens/`), a script `VgcTurnDriver.ts`:

- On each `UpdateEvent`: if a job runs, loop `job.step(1)` until `getRealTimeNanos` shows the frame budget used or the job is done.
- When `provisionalReady` first becomes true, show the provisional answer with a "quick" mark.
- When `done`, replace it with the full answer and remove the mark.
- On new battle input: drop the job, mark the shown answer stale, create a new job.
- Call `observe` with the same options as the job (`profile: 'device'`, same `infer` options).
- Pass `first: {maxMyJoints: 60, oppTopK: 2, maxPairs: 120}` (open question 2). The first answer then has a `SearchTruncated` warning by design. Do not show it as an error.
- Use the same pattern for team preview with `createSelectJob`.
- Keep the phase 0 heartbeat in debug builds.

### 3.2 Cases bundle

In `tools/build-bundle/build.ts`, add the expected first-answer top key (`advise` with the first caps) to each case, next to `cli` and `device`. The Lens checks both keys.

### 3.3 Device acceptance (local, user wears the glasses)

On the 8 case positions (4 slow turn-1, 4 typical), 3 cold runs each, with the chosen frame budget:

| Measure | Target |
|---|---|
| First answer wall time, slow turns | about 2 s, at most 3 s |
| Full answer wall time, slow turns | at most 15 s |
| Full answer wall time, typical turns | at most 8 s |
| Frame time while searching, from `getDeltaTime` | p50 at the target frame time; p99 at most 2 times it |
| Top keys | equal to the Node keys in the cases bundle, for `first` and `device` |
| Preview | no frame over 2 times the target frame time, except a single unit at the tail |
| Stops | none in 3 sessions of 10 min with real use |

## Frame budget table

Assumptions, all to be measured in phase 3:

- R = time the Lens needs per frame outside the search (render, scripts). Assumed 5 ms.
- Budget B = frame period - R. Duty = B / frame period. Wall time = compute / duty.
- Compute, cold, device, from the brief: full device profile 10.2 s on a slow turn, 5.0 s on a typical turn.
- First answer, tier 60x2 with a 120-pair cap (see open question 2). The cap fixes the pair count at 120 or less. Estimated from the measured tier times (80 pairs 1.0 to 1.2 s cold, 160 pairs 1.9 to 2.1 s cold): about 1.5 s, up to about 1.7 s.
- Pairs of the first answer are reused, so the full answer needs little extra compute.

| Target fps | Period (ms) | B (ms) | Duty | First answer, typical / max (s) | Full, slow turn (s) | Full, typical turn (s) |
|---|---|---|---|---|---|---|
| 60 | 16.7 | 11.7 | 0.70 | 1.5/0.70 = 2.1 / 1.7/0.70 = 2.4 | 10.2/0.70 = 14.6 | 5.0/0.70 = 7.1 |
| 45 | 22.2 | 17.2 | 0.77 | 1.9 / 2.2 | 13.2 | 6.5 |
| 30 | 33.3 | 28.3 | 0.85 | 1.8 / 2.0 | 12.0 | 5.9 |
| 20 | 50.0 | 45.0 | 0.90 | 1.7 / 1.9 | 11.3 | 5.6 |

At 60 fps, B (11.7 ms) is about one pair (about 10 ms mean). Frames with a tail pair run long, so the real frame rate is lower than 60. At 30 fps, B holds about 3 pairs.

Recommendation: 30 fps while a search runs (open question 1).

## Tests

All new tests must fail on the old source. Tests that use `createTurnJob` or `createSelectJob` fail on import before the change.

Reference: copy today's `advise` (with `preScore`, `weightsFor`, `targetText`) to `tools/stepped/test/reference-advise.ts`, and today's `selectPreview` to `tools/stepped/test/reference-preview.ts`. Do not change these copies. They are the frozen old behaviour.

Shared helper `tools/stepped/test/positions.ts`: fold each replay in `fixtures/replays` as `evaluateSide` does (`observe`, `infer.hpRounding: 'floor'`), and give the 720 decision states. Do not write or edit a replay log.

| File | What it checks |
|---|---|
| `tools/stepped/test/equal-<k>.test.ts`, k = 0..5 | For the positions with replay index mod 6 = k, device profile: `createTurnJob` with step sizes 1, 7 and `Infinity` gives a result equal to the reference (all fields except `calcCalls`, `calcComputed`, `tableEntries`). `advise` gives the same. `keepOutcomes` gives equal `outcomes`. Every 10th position: the same with the `cli` profile. |
| `tools/stepped/test/first-<k>.test.ts`, k = 0..1 | With `first` set: `provisional()` equals the reference called with the first caps, plus `provisional: true`. The full result still equals the reference with the full options. `provisionalReady` is true before `done`. |
| `packages/vgc-core/test/turn/job.test.ts` | Cancel and restart: run job A for some units, create job B on another state, finish B; B equals `advise(stateB)`. Then finish A; A equals `advise(stateA)`. Two jobs stepped in turn give the same results as alone. `step(0)`, `step(-1)`, `step(NaN)` run nothing. A state with no live mon gives the `NoDecision` result in one step. A state with no inference runs `initInference`. Bad `first` keys give `BadConfig` and no throw. A forced truncation case (`maxPairs` small) gives the same `SearchTruncated` warning and evaluated joints as the reference for every step size. |
| `packages/vgc-core/test/turn/opponent.test.ts` | `topOf(full, k)` equals `oppPolicy` with `oppTopK = k`. On scenario states (Mega holder, Fake Out, spread move, Encore, charged move): after `runPrefetch` of every `policyPrefetch` task, `oppPolicy` with that table adds no table entry. |
| `tools/stepped/test/prefetch.test.ts` | On the 720 replay states: after all policy prefetch tasks, `oppPolicy` for each used level adds no table entry; after all `preScorePrefetch` tasks, `preScore` of all joints adds no table entry. |
| `packages/vgc-core/test/turn/risk.test.ts` | `pickNote` of the rule functions equals `riskNote` on the existing risk scenarios. |
| `tools/stepped/test/preview.test.ts` | Preview equality as in step 2.2. |
| `packages/vgc-core/test/preview/matrix.test.ts` | Sub-unit `step` and `run` give the same matrix. |

Keep the six `equal-*` files and two `first-*` files apart so vitest runs them in parallel. Estimate: about 5 search runs per position at about 80 ms (device profile, JIT), so about 5 min of CPU in total, about 1 min per file. If a file takes over 2 min, add shards.

Gates for every phase in the core: `npm test`, `npm run typecheck`, `npm run lint`, `npm run coverage:report`.

## If the cause of the stops is not found

1. Do phases 1 and 2. They remove all long blocks, which is the only suspect the code controls.
2. In phase 3, use a lower duty first: 30 fps with B = 20 ms. Keep the heartbeat.
3. Bound memory: the job holds only one position; drop old jobs; the calc cache stays capped at 20000 entries.
4. Repeat the C0, C3 and C5 runs from phase 0 with the real driver, 3 runs of 10 min. If stops still come with no pattern, give the user the logs and the trace, and treat the stops as a platform issue outside this plan.

## Phase 4: speed work (only if needed)

Start only when a target in step 3.3 is missed. Use the phase 0 trace and a new trace of the driver.

- One pair over 2 times the frame budget at p99: profile `resolvePair` on the slow positions under `node --jitless` and on the trace. Split it only if the trace shows a clear seam.
- First answer over 3 s: use a smaller first tier (fewer pairs) and confirm agreement with `search-tiers.ts.txt`.
- Full answer over 15 s: report it to the user as a question. Do not change `TURN_PROFILES` or `TURN_CONFIG` without the user.

Each change needs the equality tests to stay green.

## Risks

- One pair is the smallest unit. On the device it is about 10 ms mean and may reach about 100 ms. Frames can run long. Mitigation: 30 fps target; phase 4.
- Device costs in this plan are scaled from `node --jitless` (ratio 15 to 25). They can be wrong. The phase 3 numbers decide.
- The cause of the stops may stay unknown. See the section above.
- The Lens runtime may differ from Node in number formatting or sort stability. The cases bundle checks top keys on the device.
- The global calc cache clears at 20000 entries. This changes speed only, not results.
- `riskNote` runs extra `resolvePair` calls that are not memoized. Each rule is its own unit; the Protect-fails rule costs about one pair.
- The prefetch lists copy the query logic of `oppPolicy` and `preScore`. If that logic changes and the list does not, results stay correct but units get slow. The prefetch tests catch this on the replay states.
- One cold table call is a unit (measured up to 9.0 ms jitless, perhaps 0.1 to 0.2 s on the device). It holds several calcs, so it can be split by candidate and forme if the device needs it. A single calc cannot be split without changing the calc library.

## Out of scope

- Changes to `TURN_CONFIG`, `PREVIEW_CONFIG` or `TURN_PROFILES` defaults (ask the user first).
- `GAP_GATE` and the coverage gate rules.
- The `advanced` level, depth 2 search.
- Partial full answers shown between the first and the full answer.
- Splitting the bundle.
- Any external hosting.

## Open questions (the plan uses the recommendation)

**Settled 2026-12-31, after the device probe** (`handoffs/device-probe-handoff.md`): 1 is 30 fps with B = 28 ms; 2 and 3 as recommended; 5 is not needed, because a warm `observe` is one pause of 35 to 75 ms. Added to step 3.1: the driver saves the battle after every input and restores it at start, because the Lens closes when the glasses come off.

1. Frame rate while a search runs. Recommendation: 30 fps (B about 28 ms, or 20 ms if the stops stay unexplained). 60 fps gives about the same wall times, but frames run long whenever a pair is slow.
2. First-answer tier. Recommendation: device caps with `maxMyJoints` 60, `oppTopK` 2, `maxPairs` 120 (user's desktop run: 73% same top move as cli, 67% on turn 1; fixed limit of 120 pairs). Pass it as `first` from the Lens. It is not a default change. Alternative: 30x3 with no pair cap (74%, 66% on turn 1, regret p90 16.0), but it can reach 180 pairs, about 2.5 to 3.0 s.
3. How to show the provisional answer. Recommendation: a small "quick" mark; replace it in place with the full answer; show a short cue only when the top move changes.
4. A wall-time limit for the full search. Recommendation: none in the core. A slow turn is about 12 s at 30 fps, well inside 45 s. The user can act on the first answer at any time.
5. `observe` reuse of the search policy. Recommendation: only if the device check in step 2.1 shows a warm `observe` above the frame budget.
6. Bundle load. Recommendation: at Lens start behind a loading screen; no bundle split now.
