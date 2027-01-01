# Single-task plans

Each file here is one task: one fix, one feature or one investigation. A session does one task at a time and keeps to one area of concern. It may take a follow-up in its own area, such as the fix for what it investigated; another concern goes to another session. The planner writes the plans and reviews the results. Written 2027-01-01 against `main` at `b39e779`.

## Rules for every task

- Read `.claude/PROJECT-NOTES.md` in full, then your task file. Do that task only. Report anything else you notice; do not fix it.
- Work on a new branch from `main` for each task, in your own worktree. Never push, never merge. Use the git email that is already configured.
- **Fix or feature:** one commit for the change and one for the handoff. Each behaviour change has a test that fails on the old source; check that it does. `npm test`, `npm run typecheck`, `npm run lint` and `npm run coverage:report` pass.
- **Investigation:** no product code changes. Throwaway edits are fine if they are not committed. The result is a report: cause, evidence (replay, turn, file and line), how often it happens, and the smallest fix you would suggest. "Not found" with what was ruled out is a good result.
- Write the result in `.claude/handoffs/<task>.md`, at most a page. Do not edit `.claude/README.md` or this file: several tasks run at once, and the planner adds the rows.
- Do not rebuild the Lens bundles, except in `bundles-and-scores`.
- Do not change a `TURN_CONFIG`, `PREVIEW_CONFIG` or `TURN_PROFILES` default, a weight, a search cap, `GAP_GATE` or the coverage gate rules. Do not edit the frozen files in `tools/stepped/test`, or any replay log. Do not run `data:build`. Never pass `--report PHASE1-RESULTS.md` to `eval:replays`.
- The repository is public: no home paths, personal data, device or account identifiers, secrets or internal URLs, and no GitHub @-mentions. Name the CPU next to a timing.
- Stop and ask the planner when the plan is wrong or unclear, or a product choice comes up.

Logs: 50 in `fixtures/replays`. The 120 bug hunt logs are ignored by git, in `tools/cli/out/bughunt/logs/batch-1` to `batch-3` of the main checkout. Copy them; do not change them, and do not fetch others.

## Status (2027-01-01)

Kept by the planner. Updated when a session finishes and when work is merged.

| Work | Plan | Status |
|---|---|---|
| Stepped search, steps 1 to 2.2 | `plans/stepped-search.md` | Done, merged |
| Device probe on SPECS | `plans/stepped-search.md` | Done, merged |
| Turn driver for the Lens (steps 3.1 and 3.3) | `plans/stepped-search.md` | Planned, on hold by the user |
| CLI for test drives | `plans/cli-chat.md` | Done, merged. Test drives go on |
| Engine fixes from the test drive | `plans/engine-fixes.md` | Done, reviewed, merged |
| Fixes from the first bug hunt | `plans/replay-fixes.md` | Done, reviewed, merged |
| Second bug hunt (100 replays) | `handoffs/bughunt-report-2.md` | Done, merged. Its bugs are tasks below |
| Voice input research | `plans/voice-input-research.md` | Done, merged. The user's decisions are in |
| License files for the calc package | upstream pull request | Open, waits for the maintainers |
| Fake Out weight, and weights for closed sheets | none yet | Needs fresh replays, which the user fetches |
| M9 walkthrough check | none yet | Plan not written |
| Usage data for Reg M-D | none yet | Look for the December 2026 statistics |

## Tasks

| Wave | Task | Kind | Area | Status | Main files |
|---|---|---|---|---|---|
| 1 | `mega-after-ability` | Fix | Engine | Done, reviewed, merged | `infer/evidence/reveal.ts`, `infer/update.ts` |
| 1 | `closed-sheets-mode` | Feature | CLI and tools | Done, reviewed, merged | `tools/replay/parse.ts` (one line), `tools/cli` |
| 1 | `charge-and-fire` | Fix | Replay parsing | Done, reviewed, merged | `tools/replay/parse.ts` (`-prepare`), `state/reducer.ts` |
| 1 | `evidence-contradictions` | Investigation | Engine | Done, reviewed, not merged | `infer/` |
| 1 | `reading-test-lens` | Feature | Voice | Built, reviewed, merged. Waits for the user and the glasses | `lens/` |
| 2 | `revival-blessing` | Fix | Replay parsing | Done, reviewed, not merged | `tools/replay/parse.ts` (`-heal`), `state/reducer.ts` |
| 2 | `copied-ability` | Fix | Replay parsing | Done, reviewed, not merged | `tools/replay/parse.ts` (abilities) |
| 2 | `sure-knockout-mark` | Fix | CLI and tools | Done, reviewed, not merged | `tools/cli/ranges.ts` |
| 2 | `volt-switch-mirror-test` | Test | CLI and tools | Done, reviewed, not merged | `test/commands`, perhaps `commands/play.ts` |
| 2 | `closed-sheets-warnings` | Investigation | Engine | Done, reviewed, not merged | needs `closed-sheets-mode` and `mega-after-ability` |
| 2 | `refused-plays` | Investigation | Engine | Done, reviewed, not merged | `turn/actions.ts`, `commands/` |
| 2 | `reading-test-scorer` | Feature | Voice | Built, reviewed, not merged | `tools/` (new); needs the log format of `reading-test-lens` |
| 2 | `mega-sol-typed-charge` | Fix | Replay parsing | In progress | `state/reducer.ts` (`MoveUsed`), `turn/resolve.ts` |
| 2 | `speed-order-moment` | Fix | Engine | Planned, waits for the user's go-ahead | `infer/evidence/speed.ts`, `infer/update.ts`, `infer/types.ts` |
| 2 | `guessed-stat-points` | Fix | Engine | Planned, after `speed-order-moment` | `infer/config.ts`, `infer/evidence`, `tools/cli` |
| 2 | `illusion-replace` | Fix | Replay parsing | Planned, waits for the user's go-ahead | `tools/replay/parse.ts` |
| 2 | `move-targets` | Fix | Engine | Planned, waits for the user's go-ahead | `turn/movedata.ts`, `turn/actions.ts` |
| 2 | `refused-play-fixes` | Fix | CLI and tools | Planned, waits for the user's go-ahead | `turn/actions.ts` (`matchJoint`), `tools/cli` |
| 2 | `field-ability-warning` | Fix | Engine | Planned, waits for the user's go-ahead | `state/reducer.ts` (`enterField`) |
| 2 | `reveals-without-usage-data` | Fix | Engine | Planned, waits for the user's go-ahead | `infer/evidence/reveal.ts` |
| 2 | `detect-as-protect` | Fix | Engine | Planned, waits for the user's go-ahead | `turn/levels.ts` |
| 3 | `bundles-and-scores` | Measurement | Measurement | Waits for wave 2 | after the others are merged |

One session for each area. Different areas can run at the same time; tasks of one area run one after another. The planner merges a wave before the next one starts.
