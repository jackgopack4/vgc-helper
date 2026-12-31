# M8 handoff: S0 to S3 done, S4 onward open

State at 2026-12-30. Branch `main`, pushed to `git@github.com:jackgopack4/vgc-helper.git`. Head `b7f9796`. Base before M8 work: `cfc2bc5`.

## Paths (quote them: the repo path has a space)

- Repo: `~/specs/vgc helper/vgc-helper` (`cd` into it on every shell call)
- Core package: `~/specs/vgc helper/vgc-helper/packages/vgc-core`
- Contract (read first, 499 lines): `~/.claude/plans/m8-cli-replay-eval.md`. Do not edit anything in `~/.claude/plans/`.
- Previous milestone plan: `~/.claude/plans/m7c-fixes-and-hazards.md`
- Lens Studio project (M9, do not touch): `~/specs/vgc helper/Default`
- Showdown source at the pinned ref, downloaded for citations (may be gone, re-download from raw.githubusercontent.com at ref `3d04c821e98f0eb57591433cd517e0a25963319e`): `/tmp/sd-3d04c82/`, `/tmp/sd-teams/teams.ts`

## Hard rules (from the brief)

- Core `packages/vgc-core/src`: no window, fetch, fs, process, timers, Date, performance, Math.random. `src/turn` also no console. Deterministic. Never throws on game input. Tools never throw on log input.
- Never fabricate replay logs. Parser tests use hand-written `synthetic-*.log` in `tools/replay/test/` only. Nothing goes in `fixtures/replays/` (empty, untracked) until S4. `tools/replay/fetch.ts` has never been run on the network.
- Do not change GAP_GATE (0.005), the coverage gate rules, usage weights, or any TURN_CONFIG or PREVIEW_CONFIG default.
- Every behavior change needs a test that fails on the old source. Gates after every commit: `npm test`, `npm run typecheck`, `npm run lint`, `npm run coverage:report`; test count must grow.
- One commit per step, subject `M8 Sn: ...`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (the user's explicit choice). No GitHub @-mentions anywhere.
- Stop and ask the user if: an advise call exceeds 250 ms cold (never lower search caps unasked), a Showdown source contradicts the plan, or a core API change beyond S0's list seems needed.
- Report timing from this machine only and name it: Apple M4 Max, 16 cores, 64 GB, Node v24.14.1.

## Commits

| hash | subject |
|---|---|
| `9c1c43d` | M8 S0: FormeChanged, HpChanged.from, replay source, purity lint, tools typecheck |
| `e602d9c` | M8 S1: command parser (parseCommand) in the core |
| `4828e49` | M8 S2: CLI REPL (tools/cli/index.ts) |
| `b7f9796` | M8 S3: replay log parser (tools/replay) with Decision 4 stat points and fetch/anonymize |

Gates at head: 1090 tests in 92 files, typecheck, lint and coverage:report clean.

## Files by step

All under `~/specs/vgc helper/vgc-helper/`.

**S0 (core event changes and lint)**
- `packages/vgc-core/src/events/index.ts`: `EventSource` gains `'replay'`; `HpChanged.from?`; new `FormeChanged`.
- `packages/vgc-core/src/events/validate.ts`: validates the above (`StatChanged.delta` must be a non-zero integer in -6..6).
- `packages/vgc-core/src/state/reducer.ts`: `FormeChanged` case; Disguise check ignores HP changes that have `from`.
- `packages/vgc-core/src/infer/evidence/damage.ts`: skips events with `from`.
- `packages/vgc-core/src/infer/config.ts`: `hpTolerance.replay = 0.5`.
- `eslint.config.mjs`, `package.json` (typecheck and lint cover `tools`), `tools/tsconfig.json`.
- `packages/vgc-core/test/infer/replay-events.test.ts`

**S1 (command parser)**
- `packages/vgc-core/src/commands/names.ts`, `parse.ts`, `index.ts`; `src/index.ts` exports it.
- `packages/vgc-core/test/commands/parse.test.ts` (includes a 2,000-string seeded fuzz).

**S2 (CLI)**
- `tools/cli/index.ts`: `parseArgs`, `turnOptions`, `createSession`. Run: `npm run cli -- [--profile cli|device] [--level beginner|intermediate|worst] [--view actual|worst] [--json] [--cold]`. Multi-line `team` or `oppsheet` pastes end with a line `end`; `quit` or `exit` leaves.
- `tools/cli/test/session.test.ts`
- Fixture used: `fixtures/pastes/valid-regmd.txt`.

**S3 (replay parser)**
- `tools/replay/parse.ts`: `parseReplay(log, {id?, spRule?})`, `parseHp`, `warningCounts`.
- `tools/replay/statpoints.ts`: `chooseStatPoints(species, nature, moves, 'usage'|'archetype')`, `archetypeFor`.
- `tools/replay/fetch.ts`: `anonymize`, `playerKey`, `assignSplit`, `fetchReplays`, `searchReplays`, `validId`. No CLI entry yet.
- Tests: `tools/replay/test/parse.test.ts`, `statpoints.test.ts`, `fetch.test.ts`
- Synthetic fragments: `tools/replay/test/synthetic-doubles.log` (full game, both views run through `observeAll`), `synthetic-effects.log` (field, side, volatile, item, boost rows), `synthetic-odd.log` (bad input, warnings).

## How the parser works (S3)

- Output: `{id, format, players, winner, sheets: {p1,p2}|null, preview, leads, turns, warnings}`. Each turn: `{n, events:{p1View,p2View}, actions:{p1,p2}, observed:{p1,p2}, unreliable}`. Turn 0 holds the lead switch-ins and the opponent preview/sheet events; `TurnEnded` is added at each `|turn|N` line to the turn that ends, none at the end of the log.
- Both views are built together. In `p1View`, p1 is `me` and p2 is `opp`; `p2View` is the reverse. Every event has `source:'replay'`, `confidence:1`.
- `sheets.pX.sets` is the full `PokemonSet[]` in showteam order, with stat points filled by Decision 4. That order is the team index used in `observed` switches and the order to pass to `initBattle({me})`. `sheets.pX.opp` is the same mons as `OpponentSheet[]`. `sheets.pX.choices` logs the stat-point choice per mon (`source`: `usage`, `archetype` or `archetype-fallback`).
- `observed.pX.complete` is `full` (every active slot at turn start has a choice), `partial` or `none`. A switch is a choice only before any move line this turn, before `|upkeep|`, and without a `[from]` tag. Any move with `[from]` is not a choice. `cant` records a reason and no event. A Protect-family move followed by `-fail` on the same mon gets `failed:true`.
- Showteam line: the packed team contains `|`, so the parser takes the rest of the line (this was a real bug caught by the tests).
- Verified protocol: `showteam` is the open team sheet (`sim/battle.ts:3249-3297`: name empty, evs null, nature kept for Champions). Other line formats are cited in comments in `parse.ts`.

## Departures from the plan text

1. `parseCommand` result has an extra `command` field.
2. `hpTolerance.replay = 0.5` added.
3. CLI additions: `--cold`, `quit`/`exit`, `end` to close pastes.
4. `actions` in the S3 output is raw per-slot records; `observed` is the `ObservedMine` form.
5. `-mega` emits no event; the forme comes from `detailschange`.
6. Any `[from]` on a move line means not a choice (plan listed only `lockedmove` and `move: X`). `twoturn` is emitted on `-prepare` only.
7. Weather `by` falls back to the last mover. For `-heal`, the revealed item or ability belongs to the healed mon (not `[of]`); for `-damage`, `[of]` is the holder.
8. Stat swings over 6 are split into several `StatChanged` events (validator limit).
9. Archetype choice by nature (Timid, Jolly, Hasty, Naive: fast; Brave, Quiet, Relaxed, Sassy or Trick Room set: trickroom; else bulky). Decision 4 did not specify this.

## Timing (S2 scripted session, cli profile, cold, M4 Max)

Advise calls: 141, 122, 104, 132, 120, 109 ms in the test run; 177 ms (turn 1) and 141 ms (preview) in a piped run. All at or under 250 ms.

## Known limits and open points

- Fetch does not scrub mon nicknames (Decision 7 does not cover them). **Open user decision before S4:** scrub nicknames in committed logs or not.
- Redirected moves (Follow Me, Rage Powder, Lightning Rod): the log shows the final target, so an observed target can differ from the chosen one. May appear as `unmatched` in S5.
- Unmodeled effects give warnings (accuracy/evasion boosts, Mud Sport, Safeguard, other `-start` kinds, `-mustrecharge` and other lines not in the ignore list). They are counted per code in `warningCounts`.
- Multi-hit moves emit one `HpChanged` per hit; how the damage evidence treats that is core behavior, not checked yet.
- Usage data is Reg M-C; new M-D species fall back to defaults (plan risk 5).
- An observed switch has `to` undefined (matches any switch) when the species is not in the team list; the parser also warns `UnknownTeamMember`.

## Remaining work (see the plan for full text)

- **S4:** replay fixtures. At least 10 real Reg M-D logs, target 30+, in `fixtures/replays/` plus `index.json` (70/30 split by sorted id, same player 3+ times stays on one side). Choose rows from search results (highest rating, at most 3 per player key), not by reading logs. Spread across Mega/no Mega, Trick Room, Tailwind, weather, both winners. Needs a `main` for `fetch.ts`. User decided: public search, anonymized logs committed. Do not run until the nickname question is answered.
- **S5:** evaluation harness (`npm run eval:replays` is wired to `tools/cli/eval-replays.ts`, which does not exist yet). Per replay, per side: `selectPreview` overlap, per turn `observeAll` (with `infer: {hpRounding: 'floor'}`) then `advise`, rank of the real joint via `matchJoint`, top-1 and top-3 for `full` turns, `partial` reported apart, `unmatched` with reason codes, level fit via `oppPolicy`. Compare both stat-point rules on 5 replays and report the top-1 change rate. Skip `unreliable` turns. Both rules are selectable through `parseReplay`'s `spRule`.
- Later steps in the plan after S5 (report, coverage gates): read the plan file.

## Quick start for a reviewer

```
cd "~/specs/vgc helper/vgc-helper"
git log --oneline cfc2bc5..HEAD
npm test && npm run typecheck && npm run lint && npm run coverage:report
npx vitest run tools/replay tools/cli
```
Review focus: `tools/replay/parse.ts` (line handlers vs. the S3 table, plan lines 277-302), observed-action rules, `tools/replay/fetch.ts` anonymization, S0 reducer and evidence changes.
