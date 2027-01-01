# Plans and handoffs

Planning documents for the VGC Battle Helper, kept here for reference. Plans live in `plans/`, implementer handoffs in `handoffs/`. Paths written as `~/.claude/plans/<name>` in older documents refer to `plans/<name>` here.

`PROJECT-NOTES.md` holds the working rules, decisions, confirmed game facts, known traps and open questions. Read it first.

## Plans

| File | What it is |
|---|---|
| `plans/help-me-think-about-cozy-seahorse.md` | Component plan for the Specs Lens (overall product) |
| `plans/please-help-me-write-graceful-wave.md` | Phase 1 master plan: `vgc-core` and CLI, milestones M1–M9 |
| `plans/milestone-graph.svg` | Milestone dependency graph |
| `plans/m5-opponent-inference.md` | M5: opponent set inference |
| `plans/m6-preview-selector.md` | M6: team preview selector |
| `plans/m7-turn-engine.md` | M7: turn engine |
| `plans/m7b-interaction-coverage.md` | M7b: interaction coverage |
| `plans/m7c-fixes-and-hazards.md` | M7c: fixes and hazards |
| `plans/m7c-handoff-fixes.md` | M7c: handoff fixes |
| `plans/m8-cli-replay-eval.md` | M8: CLI harness and replay evaluation (main contract) |
| `plans/m8-s3b-fixes.md` | M8 S3b: fixes from the S0–S3 review |
| `plans/m8-s4.md` | M8 S4: Encore order fix, fetch CLI, fixtures |
| `plans/m8-batch1.md` | M8 batch 1: S6a, S7a, S5 |
| `plans/m8-batch2.md` | M8 batch 2: S6b limit ranking, S7 weight fit |
| `plans/m8-batch3.md` | M8 batch 3: S8 `advanced` decision, S9 results and handoff |
| `plans/m8-results.md` | M8 results: limit ranking, decisions, departures, handed to M9 |
| `plans/stepped-search.md` | Stepped search on SPECS: Lens stop checks, step API, Lens driver |
| `plans/cli-chat.md` | CLI for test driving the advice through a Claude session: full command set, saved battles, positions, reasons, replays |
| `plans/engine-fixes.md` | Engine faults found in the replay test drive (Mega abilities, Armor Tail, blocked Fake Out, Ally Switch), then the CLI display fixes |
| `plans/replay-fixes.md` | Fixes from the 20-replay bug hunt: which opponent plays the search weighs, replay parsing, `what if`, wording |
| `plans/tasks/README.md` | **Status of all current work**, and the single-task plans: the rules for every task, the list and the order. One file for each fix, feature or investigation |
| `plans/voice-input-research.md` | Voice input for the Lens: speech options on SPECS, name matching, spoken grammar, fallbacks, and the design of the reading test |
| `handoffs/stepped-search-phase1-handoff.md` | Stepped search phase 1: the turn job, unit costs, departures, what phase 2 needs |
| `handoffs/stepped-search-phase2-handoff.md` | Stepped search step 2.2: the team preview job, unit costs, what the device check looks at |
| `handoffs/cli-chat-handoff.md` | CLI through chat: what was built, the command list, advice changes, timings, departures, the trial of the skill |
| `handoffs/engine-fixes-handoff.md` | Engine and CLI display fixes from the test drive: replay numbers before and after, departures, what is not verified |
| `handoffs/test-drive-notes.md` | Replay test drive through chat: open and fixed problems |
| `handoffs/device-probe-handoff.md` | Device probe: frame rate with a UI, stepped search times on SPECS, `observe` and preview units, what happens with the glasses off |
| `handoffs/bughunt-report.md` | Automated bug hunt over 20 replays (`npm run bughunt`): bugs by cause |
| `handoffs/replay-fixes-handoff.md` | Fixes from the bug hunt: the opponent plays the search weighs, replay parsing, `what if`, wording; numbers before and after, departures, what is not verified |
| `handoffs/bughunt-report-2.md` | Second round over 100 replays: new bugs and which known ones recur |
| `handoffs/mega-after-ability.md` | A base forme's ability no longer rules out the Mega on closed sheets |
| `handoffs/charge-and-fire.md` | Two-turn moves that fire at once no longer stay charging |
| `handoffs/closed-sheets-mode.md` | `--sheets closed` for the replay tools, with open and closed scores |
| `handoffs/reading-test-lens.md` | The voice reading test Lens: state, log format, notes for the scorer |
| `handoffs/revival-blessing.md` | The `Revived` event and command; what a revival changes |
| `handoffs/copied-ability.md` | A copied or swapped ability is not read as the Pokémon's own |
| `handoffs/mega-sol-typed-charge.md` | One rule for when a two-turn move charges |
| `handoffs/sure-knockout-mark.md` | When a knockout range gets the "before other effects" mark |
| `handoffs/volt-switch-mirror-test.md` | Tests for Volt Switch at a species that both teams have |
| `handoffs/reading-test-scorer.md` | The scorer for the voice reading test, and what to fit on real speech |
| `handoffs/evidence-contradictions.md` | Investigation: why evidence rules out every candidate |
| `handoffs/closed-sheets-warnings.md` | Investigation: which closed-sheet warnings are faults |
| `handoffs/refused-plays.md` | Investigation: real plays that the engine refused |

## Handoffs

Implementer reports, one per step or batch, in `handoffs/`.

`handoffs/upstream-calc-packaging-handoff.md` is different: a brief for a new session, for a pull request to `smogon/damage-calc`.

`handoffs/stepped-search-handoff.md` is a brief for a planner session: a search that runs in steps on SPECS. `handoffs/search-tiers.ts.txt` is its comparison script.

`handoffs/stepped-search-phase0-handoff.md` is the phase 0 report: the cause of the Lens stops, and the device traces.
