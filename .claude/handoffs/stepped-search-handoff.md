# Handoff: plan the stepped search for SPECS (2026-12-31)

You are the planner. Write a plan to `.claude/plans/stepped-search.md`. Do not implement it, commit or push.

## Goal

Turn advice on SPECS with no freeze, inside the game's 45 s move timer:

1. A first answer in about 2 s, from a small search, marked as provisional.
2. The full device search after that, which updates the answer. Aim for 10 to 15 s of wall time on a slow turn.
3. The user can act on the first answer at any time. New input cancels the running search.

Turn 1 may have some extra time (the send-out animations), but the search cannot start until the opponent's leads are entered.

The 45 s limit replaces the old 250 ms rule for the device. This is for home and personal play, not tournaments. The lens may be sold later.

## Measured on SPECS (Lens Studio 5.26, wireless push)

| step | time |
| --- | --- |
| load the core bundle | 0.8 s |
| team preview (`selectPreview`, device) | 2.4 s, one blocking call |
| `advise`, device profile, slow turn 1 | 10.2 s cold, 9.4 s warm |

| search (my joints x `oppTopK`) | cold | warm | pairs |
| --- | --- | --- | --- |
| 10 x 4 | 0.70 to 0.95 s | 0.44 to 0.48 s | 40 |
| 20 x 4 | 1.0 to 1.2 s | 0.82 to 0.83 s | 80 |
| 40 x 4 | 1.9 to 2.1 s | 1.5 to 1.7 s | 160 |
| 40 x 6 | 2.8 to 2.9 s | 2.3 to 2.5 s | 231 to 240 |

- Three positions, one cold call each. Warm means the damage calcs are cached.
- The device gave the same top move as Node where it was checked (the full runs).
- Lens Studio Preview on an M4 Max: device profile 2.2 to 5.8 s. Node: 36 ms median. Desktop times do not predict the device.

## Agreement of small searches (desktop, 50 replays, 720 turns)

Reference: the full `cli` profile search. Script: `.claude/handoffs/search-tiers.ts.txt` (bundle it with esbuild; args: repo root, output JSON).

| search | same top | turn 1 | in full top 3 | regret p90 / p99 | player top 1 / top 3 |
| --- | --- | --- | --- | --- | --- |
| 10 x 4 | 50% | 27% | 70% | 70.6 / 132.6 | 17% / 30% |
| 20 x 4 | 66% | 47% | 81% | 46.9 / 115.2 | 17% / 32% |
| 40 x 4 | 77% | 62% | 91% | 13.9 / 64.2 | 18% / 33% |
| 40 x 6 | 80% | 71% | 92% | 12.2 / 64.3 | 17% / 33% |
| device profile | 92% | 92% | 99% | 0.0 / 12.1 | 19% / 38% |
| cli profile | 100% | 100% | 100% | 0 | 20% / 39% |

Regret is the full search's EV of its own top move minus its EV of the small search's top move. "lean" caps (`maxCandidates` 2, `maxOppMoves` 3, `maxUnknownBench` 1) halved the calcs and lost 1 to 4 points of agreement; their device time was not measured (the Lens stopped first).

## Unexplained Lens stops (find the cause first)

- Run 1: the Lens stopped 8 s after the first full `advise` call started. The user thinks it crashed.
- Run 3: it stopped about 43 s after start, after 11 short jobs. The user did not close it.
- Run 2 ran many 10 s calls without a stop.
- The Lens Studio log gives only "Lens stopped". Memory, a long-frame watchdog and device sleep are guesses; none is tested.

## Design facts

- `advise` (`packages/vgc-core/src/turn/search.ts`) is synchronous. Order: inference init, candidate view, `DamageTable`, opponent policy per level, `legalJoints` sorted by `preScore`, then `resolvePair` for each (my joint, opponent joint), memoized.
- My joints are already in `preScore` order, so a partial search is usable. Pair outcomes do not depend on the opponent weights, so the full search can reuse the first answer's pairs.
- There is a floor of about 0.45 s per call with all calcs cached. The work before the pair loop must also be split.
- `resolve.ts` took about 45% of profiled time on desktop. No device trace exists yet (`ls-clad:specs-capture-device-trace`).
- Core rules: no timers, `Date`, `performance`, `window`, `process` or `Math.random` in `src`; deterministic; never throws on game input. The caller must own the time budget.
- Generators in the Lens runtime are not verified.

## Required in the plan

- A way to run the search in steps, with the final result identical to `advise` with the same options (test this on the replay positions).
- A time budget per frame and the expected wall time it gives.
- Cancel and restart when the battle state changes.
- Team preview without a 2.4 s freeze.
- A check of the Lens stops, and a device trace, before any speed work.
- Which measurements on the device decide that each step is done.
- Behaviour changes need a test that fails on old source. Gates: `npm test`, `npm run typecheck`, `npm run lint`, `npm run coverage:report`.
- Never write or edit a replay log by hand. Do not change `TURN_CONFIG` or `PREVIEW_CONFIG` defaults without asking.

## Current state

- Repo `~/specs/vgc helper/vgc-helper`, branch `main` at `b3ac1d6` = `origin/main`. The repo is public.
- Not committed: `PHASE1-RESULTS.md` (M4 Max results), `package.json` (`build:bundle`), `tools/build-bundle/`, this handoff and the script.
- `npm run build:bundle` writes `vgc-core.bundle.js` (1.2 MB) and `vgc-cases.bundle.js` into `~/specs/vgc helper/Default/Assets/Scripts/Core/`.
- The Lens project (`~/specs/vgc helper/Default`, not in git) has `VgcCoreSmoke.ts` there and a `VgcCoreSmoke` scene object. It draws nothing and only logs `[VGC]` lines. It is enabled, so it also runs in Preview.
- The Lens needs `require('./name.bundle.js')` with the `.js` extension.
- Push with `ls-clad:specs-push-to-device`; the user must wear the glasses.
- M9 in `.claude/plans/please-help-me-write-graceful-wave.md` and the "Handed to M9" list in `m8-results.md` are related.
