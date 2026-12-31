# Handoff: device probe (2026-12-31)

For the planner, before `VgcTurnDriver.ts` is written. Plan: `.claude/plans/stepped-search.md`, steps 2.1, 2.2, 3.1 and 3.3. Branch `device-probe`. The product did not change.

## Short answers

| | question | answer |
| --- | --- | --- |
| A | Does the 100 ms frame wait go away when something is drawn or moves? | **Yes, as soon as something is drawn.** A static panel is enough. 107 ms becomes 22 ms (45 fps). Motion adds nothing. |
| B | First and full answer in steps? | First 1.7 to 2.4 s. Full 10.6 to 12.4 s (slow), 6.1 to 7.1 s (typical). Table below. |
| C | `observe` and preview units? | `observe` cold 181 to 407 ms, warm 35 to 75 ms. Preview units at most 47 ms. |
| D | Device answers equal to the cases bundle? | **16 of 16** (8 `first`, 8 `device`), at 100 ms per frame. |
| E | Glasses off? | **The Lens closes**, with `allowSuspend` false and true. Only `TurnOffEvent` fires. Saved data survives. |

## Runs

All device runs: wireless, unplugged. No throttle event was logged in the timing run.

| run | start | battery (%) | what | result |
| --- | --- | --- | --- | --- |
| timing 1 | 17:17:58 | 87 to 74 | all five phases, about 7.5 min | finished |
| off, `allowSuspend` false, 1 | 17:27:41 | 71 to 68 | off at about 17:29:04 | `TurnOffEvent` 17:29:27 (about 23 s) |
| off, `allowSuspend` true, 1 | 17:33:47 | 65 to 62 | off at about 17:35:07 | `TurnOffEvent` 17:35:21 (about 14 s) |
| off, `allowSuspend` true, 2 | 17:38:07 | 62 to 59 | off at about 17:39:09 | `TurnOffEvent` 17:39:29 (about 20 s) |

"Off at" is the time the user's message was handled. The glasses came off a few seconds earlier, so the delays are lower bounds.

There was one timing run. Its repeats agree closely, so a second was not asked for. Frame phases ran once each.

## A. Frame rate, no search (30 s each, 1 run)

| phase | frames | frame p50 / p95 / max (ms) | gap p50 / p95 / max (ms) |
| --- | --- | --- | --- |
| F0 nothing drawn | 310 | 107.4 / 108.5 / 110.1 | 107.3 / 108.5 / 109.9 |
| F1 static panel | 1347 | 22.3 / 22.3 / 22.7 | 22.2 / 23.2 / 25.6 |
| F2 text once a second | 1347 | 22.3 / 22.3 / 22.4 | 22.2 / 23.3 / 25.8 |
| F3 element moves each frame | 1347 | 22.3 / 22.3 / 33.4 | 22.2 / 23.5 / 31.5 |

"Gap" is the time from the end of one `UpdateEvent` of the probe to the start of the next.

The glasses-off runs agree: with a static panel, 45 frames in every second (bar a few beats) until `TurnOffEvent`.

So the phase 0 wait came from drawing nothing. Why the system waits then is still not known. The product always draws a UI while it works, so the driver does not have to handle it. An idle Lens with no UI would run at about 9 fps.

## B. Search in steps (F3 panel, 3 cold runs each)

Case 0 is slow (1239 units), case 4 is typical (727 units). "Cold" means the calc cache was cleared. The JS engine was not restarted.

| budget (ms) | case | first answer (s) | full answer (s) | unit time, sum (s) | frames to full | frame p50 / p99 / max (ms) | gap p50 / p99 (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 28 | 0 | 2.38 / 2.09 / 2.11 | 12.38 / 12.03 / 12.06 | 10.2 to 10.5 | 309 to 315 | 33.4 / 55.7 / 133.7 | 5.8 / 8.1 |
| 28 | 4 | 1.95 / 1.98 / 1.94 | 7.01 / 7.07 / 7.03 | 6.0 | 179 to 180 | 33.4 / 55.7 / 77.9 | 5.8 / 8.2 |
| 100 | 0 | 1.89 / 1.88 / 1.90 | 10.89 / 10.84 / 10.85 | 10.2 | 98 to 99 | 111.4 / 133.7 / 133.7 | 6.3 / 11.9 |
| 100 | 4 | 1.79 / 1.82 / 1.79 | 6.37 / 6.42 / 6.38 | 6.0 | 58 to 59 | 111.4 / 133.7 / 133.7 | 6.2 / 12.1 |
| 200 | 0 | 1.83 / 1.83 / 1.83 | 10.59 / 10.60 / 10.55 | 10.2 | 51 | 211.6 / 233.9 / 245.0 | 6.5 / 11.7 |
| 200 | 4 | 1.77 / 1.71 / 1.73 | 6.20 / 6.12 / 6.17 | 6.0 | 30 to 31 | 211.6 / 222.8 / 222.8 | 5.5 / 13.4 |

Time outside the search is about 6 ms a frame (the gap), close to the plan's assumed 5 ms.

Longest unit by job phase over the 18 runs (ms). The 132 ms `policy` unit was in the very first search run; the other 17 runs stayed at or under 29 ms.

| setup | policy | joints | firstPairs | firstAnswer | fullPairs | fullAnswer |
| --- | --- | --- | --- | --- | --- | --- |
| 4.9 | 132.4 | 11.5 | 66.1 | 34.5 | 32.4 | 42.2 |

So at a 28 ms budget a single unit can make a frame long. p99 frame time there is 55.7 ms.

At 100 ms per frame, the 8 cases (1 run each) gave a first answer in 1.3 to 2.3 s. Full answers: 9.5 to 11.4 s slow (cases 0 to 3), 5.0 to 6.4 s typical (cases 4 to 7).

### Step 3.3 targets

| target | 28 ms | 100 ms | 200 ms |
| --- | --- | --- | --- |
| First answer, slow: about 2 s, at most 3 s | met (case 0 only) | met (cases 0 to 3) | met (case 0 only) |
| Full answer, slow: at most 15 s | met (case 0 only) | met (cases 0 to 3) | met (case 0 only) |
| Full answer, typical: at most 8 s | met (case 4 only) | met (cases 4 to 7) | met (case 4 only) |
| Frame p50 at target, p99 at most 2 times it | met for a 33.3 ms target (p50 33.4, p99 55.7) | p99 within 2 times p50, but 9 fps | p99 within 2 times p50, but 5 fps |
| Top keys equal to Node | not measured | met, 16 of 16 | not measured |
| Preview: no frame over 2 times target, bar one unit | not measured | measured at this budget only | not measured |
| No stops in 3 sessions of 10 min | not measured | not measured | not measured |

The plan names one frame target, 30 fps. Only the 28 ms budget is near it. 100 and 200 ms give answers 1 to 2 s sooner and a UI at 9 and 5 fps.

## C. `observe` and team preview

`observe`, 3 cold and 3 warm each, one `MoveUsed` by an active opponent. All returned ok.

| case | event | cold (ms) | warm (ms) |
| --- | --- | --- | --- |
| 0 | Azumarill, Aqua Jet | 399 / 400 / 407 | 75 / 73 / 73 |
| 4 | Incineroar, Flare Blitz | 247 / 241 / 256 | 41 / 44 / 40 |
| 5 | Incineroar, Flare Blitz | 183 / 202 / 181 | 35 / 35 / 36 |

Team preview (`createSelectJob`, device profile, cold, 3 runs, 330 units, stepped at 100 ms per frame):

| run | setup (ms) | unit p50 / p99 / max (ms) | `rank` unit (ms) | sum (s) | wall (s) |
| --- | --- | --- | --- | --- | --- |
| 1 | 20.5 | 3.3 / 41.1 / 44.7 | 42.0 | 2.51 | 2.62 |
| 2 | 21.6 | 3.2 / 38.9 / 47.2 | 33.2 | 2.46 | 2.59 |
| 3 | 19.9 | 3.3 / 42.1 / 46.3 | 33.3 | 2.53 | 2.67 |

Ten longest units, as ms@index:

- Run 1: 44.7@88, 42.0@329, 41.6@220, 41.1@89, 39.9@15, 37.5@179, 36.8@50, 36.6@2, 35.5@206, 35.4@16
- Run 2: 47.2@88, 45.8@220, 39.4@89, 38.9@15, 37.2@179, 37.2@51, 37.0@50, 36.6@206, 34.9@2, 34.0@39
- Run 3: 46.3@88, 45.1@220, 43.0@89, 42.1@40, 41.6@15, 40.3@179, 36.8@16, 36.7@51, 35.7@46, 35.4@119

Index 329 is `rank`.

### Longer than the budget?

| | 28 ms | 100 ms | 200 ms |
| --- | --- | --- | --- |
| warm `observe` (35 to 75 ms) | yes, all three cases | no | no |
| cold `observe` (181 to 407 ms) | yes | yes | yes, cases 0 and 4; case 5 once |
| preview unit (max 47 ms) | yes | no | no |
| preview setup (20 to 22 ms, not a unit) | no | no | no |

At a 28 ms budget, the condition of plan step 2.1 point 3 (reuse the job's policy) holds. Step 2.2 point 4 (split `scoreAllOptions`) also holds on its wording: `rank` takes 33 to 42 ms. Both are small next to the estimates in the phase 2 handoff. Whether to do either is the planner's call.

## D. Answers

For each of the 8 turn cases, `provisional().ranked[0].key` equalled `expect.first` and `result().ranked[0].key` equalled `expect.device`. One run each, 100 ms per frame. The `SearchTruncated` warning was on the first answer of cases 0, 1, 2 and 7 only. No full answer had a warning. No core bug was seen.

## E. Glasses off

The probe listened for `OnPauseEvent`, `OnResumeEvent`, `TurnOffEvent`, `OnWillEnterSuspendedEvent`, `OnDidEnterSuspendedEvent`, `OnWillEnterForegroundEvent` and `OnDidEnterForegroundEvent`.

- In all 3 runs only `TurnOffEvent` fired. The scene activity phase was `Foreground` to the last heartbeat, and the frame rate did not drop first.
- The Lens did not survive in any run, with `allowSuspend` false (1 run) or true (2 runs). Each time a new start followed: the user had to open it again (not stated for `true` run 1).
- Saved data survived 3 of 3 times: a counter written each second and a string written in `TurnOffEvent`. The `willSuspend` value was never written.
- In one run the wireless link to Lens Studio dropped 30 s after the Lens closed.

**For the driver:** a battle does not survive the glasses coming off. If it must, save the battle state to the persistent store after each input and restore it at start. `TurnOffEvent` did run a write each time, but writing on each input does not depend on it. Not measured: the size limit for a `BattleState`, the cost of a write, and whether data survives a power cycle or a new push of a changed Lens.

**Not known about `allowSuspend: true`:** the value was set in the `.esproj` by hand with Lens Studio closed (no setting was found in Lens Studio or its Editor API). Nothing on the device or in the logs confirms that the sent Lens carried it. So "true does not help" rests on the project file. No error or side effect was seen.

## Departures

- Run in the project folder, not a worktree.
- The panel is UIKit (`BackPlate`, `Text`, a `RoundedRectangle` square), fixed to the camera at 110 cm. UIKit did not block. The square also shows, still, in F1 and F2.
- 8 s before the first phase, and 2 s discarded at the start of each frame phase.
- Answers, `observe` and preview ran with the moving square on screen. Preview units ran at 100 ms per frame.
- `observe`: 3 cold and 3 warm per case.
- After the timing run, the probe got a start time and the saved values on the panel, and the label moved down 1 cm.
- `allowSuspend` true ran 2 times, not 3. The user chose to skip the third.
- USB did not work: the Mac listed no USB device. The cause was not found. All runs were wireless.
- The timing run and `allowSuspend` true run 1 were started by the user with the Preview Lens button.
- `lens/README.md` says what the three scripts are.

## Also seen

- After the `allowSuspend` false run, the reopened Lens logged `TurnOffEvent` after 61 s. It was not a test run and the cause was not noted.

## State now

- `VgcProbe`, `VgcDiag` and `VgcCoreSmoke` scene objects are disabled. `MODE` is `'timing'`. `allowSuspend` is false.
- The project was not pushed after the last test, so the glasses hold the glasses-off build with `allowSuspend` true.
- Raw device logs are kept outside the repo.

## Gates

`npm test`, `npm run typecheck`, `npm run lint`, `npm run coverage:report` pass on Node 24 (121 files, 1354 tests). `packages/`, `tools/`, `fixtures/` and the bundles did not change.
