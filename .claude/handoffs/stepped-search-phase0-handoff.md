# Handoff: stepped search phase 0, Lens stops and device trace (2026-12-31)

Plan: `.claude/plans/stepped-search.md`, phase 0.

## Result

**Cause: taking the glasses off closes the Lens, also when the Lens is idle.** The stop rule (0.4) is met.

- C1 (idle, glasses taken off): stopped in 5 of 5 runs.
- C0 (idle, worn): stopped in 0 of 5 runs.
- R3 (repeat of the old run 3, worn): stopped in 0 of 3 runs.

The load did not cause a stop in the runs done. This covers the C1 cause only. C2, C4, C6 and R3s did not run on the device, so a long-frame watchdog, a memory limit and a plugged-in difference are not tested. C5 ran about 101 s and C3 about 50 s without a stop, one run each, for the trace.

## Runs

All runs: wireless push, unplugged, the "Auto Wake" power setting on. Times are local wall clock at push start.

| Run | Push start | Worn | Observed | Result | Battery (%) |
|---|---|---|---|---|---|
| R3 1 | 13:30:30 | yes | 314 s | no stop | 100 to 95 |
| R3 2 | 13:36:33 | yes | 313 s | no stop | 95 to 86 |
| R3 3 | 13:42:30 | yes | 314 s | no stop | 86 to 75 |
| C1 1 | 13:49:19 | off at 13:51 (minute only) | 106 s | stopped 13:51:30 | 75 to 71 |
| C1 2 | 13:55:17 | off at 13:56:45 | 89 s | stopped 13:57:08 (23 s after) | 68 to 64 |
| C1 3 | 13:58:54 | off after 14:00:30 (time not noted) | 123 s | stopped 14:01:22 | 64 to 62 |
| C0 1 | 14:03:48 | yes | 315 s | no stop | 58 to 48 |
| C0 2 | 14:09:39 | yes | 315 s | no stop | 48 to 37 |
| C0 3 | 14:15:28 | yes | 313 s | no stop | 37 to 31 |
| C0 4 | 15:01:04 | yes | 317 s | no stop | 98 to 92 |
| C0 5 | 15:06:55 | yes | 315 s | no stop | 89 to 82 |
| C1 4 | 15:15:53 | off at about 15:20:49 | 300 s | stopped 15:21:18 (about 29 s after) | 75 to 65 |
| C1 5 | 15:22:10 | off at about 15:24:34 | 148 s | stopped 15:24:56 (about 22 s after) | 65 to 59 |
| C5 trace | 15:25:47 | yes | 101 s | no stop, 10 searches | 59 to about 56 |
| C3 trace | 15:27:35 | yes | about 50 s when last read | no stop | about 56 at start |

"Observed" is Lens run time in the log. A run with no stop ended when the next push replaced the Lens. A replaced Lens also logs `TurnOffEvent`.

## Evidence

- In each C1 run the heartbeat ended and `TurnOffEvent` fired after the glasses came off. The user heard the power-off sound in the runs where they listened.
- No run logged `OnPauseEvent` or a throttle change.
- C1 4 was worn for about 4.5 min with no stop. The stop came after removal, not after a fixed run time.
- This session's logs have no System UI lines ("suspend closes the card", "no bound graphics context"). The capture used does not include them.

## Earlier stops

- Old run 1: its System UI log had "suspend closes the card". This agrees with a device suspend. The logs do not show why the device suspended.
- Old run 3: **not proven.** The user recalls, but is not certain, that they took the glasses off, plugged in, and set them on a table.

## Device traces

Two traces of 30 s, captured while the Lens ran. They are kept with the raw logs, outside the repo.

### C5: `advise`, device profile, slow turn 1, back to back

- Search times in the log: 8.0 s for the first call, then 9.8 to 10.3 s.
- One frame lasts the whole search (one traced frame: 10.3 s). The script thread was busy 22.3 of 22.5 s.
- GC: 198 young-generation slices, 2.5 s in total (about 11%, an upper bound because function slices nest inside them). 115 were over 10 ms. One was over 50 ms (165 ms). No old-generation slice was seen.
- Three watchdog stall markers were present. The Lens did not stop.

Sampled self time by source file:

| Source | Share |
|---|---|
| `turn/resolve.ts` | 90.9% |
| `calc/damage.ts` | 3.3% |
| `turn/search.ts` | 2.0% |
| `@smogon/calc` | 1.4% |
| `turn/opponent.ts` | 0.7% |

The desktop profile gave about 45% for `resolve.ts`. The top lines on the device are `resolve.ts:1328` (16%) and `:1255` (13%).

**Use these shares with care.** The sampled call tree has impossible nesting: 46% of core self time sits under regular expression, string replace or GC frames. The line attribution can be wrong. Confirm it with a second trace or a targeted timing before phase 4 changes code.

Names were mapped with a source map from a rebuild that is byte-identical to the deployed bundle.

### C3: 20 ms CPU spin per frame

- The spin is about 93% of script self time and InteractionKit update about 5%.
- 235 render frames in 29 s (about 8 per second). Render work: average 26.5 ms, maximum 31.1 ms.
- No long GC.

## For phase 3

- With the glasses worn and the Lens idle, frames came about every 106 ms (about 9 per second). With 20 ms of spin per frame, about every 126 ms. **Cause unknown.** The diagnostic Lens draws nothing, which can be the reason. Measure this with the real UI before you use the frame budget table in the plan: the table assumes 30 to 60 frames per second.
- One `advise` call of 10 s did not stop a worn Lens in the C5 run.
- Taking the glasses off ends the Lens. A search job and the battle state do not survive it unless the driver saves the state.

## What changed in the Lens project (not in git)

- A copy of `Assets` and the project file was made outside the project first.
- New script `Assets/Scripts/Core/VgcDiag.ts`: heartbeat, lifecycle, throttle and battery logs, and the conditions R3, R3s and C0 to C5. The condition is the `COND` constant. It is now `C0` (idle).
- New scene object `VgcDiag` with that script.
- Scene object `VgcCoreSmoke` is now disabled. Enable it, and disable `VgcDiag`, to get the old smoke test back.
- The project is not pushed again after the last edit, so the device can still hold the C3 build.

`packages/vgc-core` did not change.
