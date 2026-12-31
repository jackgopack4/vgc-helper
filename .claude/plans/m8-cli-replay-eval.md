# M8: CLI harness and replay evaluation (final plan)

Written 2026-12-30. This plan replaces an unverified draft, and the draft's claims were checked against the code before this was written. Parent: `please-help-me-write-graceful-wave.md`, section "M8" (line 221). Inputs: the "Handed to M8" list in `m7c-fixes-and-hazards.md` (line 701), and the repo.

- Repo: `~/specs/vgc helper/vgc-helper`. The path has a space, so quote it and `cd` into it on each call. Vitest runs from the repo root.
- Base: `cfc2bc5` (M7c C12e). That commit is `HEAD` and `origin/main`, and the working tree is clean. 971 tests in 86 files pass.
- M7c C12f has no commit. Its plan text is in the plans folder, and C12e already holds the COVERAGE.md regeneration.

## Goal

1. Make the engine usable by hand through a CLI.
2. Measure it on real Showdown replays.
3. Use the numbers to fit the weights that M6 and M7 left at their starting values, and to rank the open limits.

The evaluation is a baseline report, not a pass/fail gate.

## Hard rules

**Core purity (`packages/vgc-core/src`):**
- The core uses no `window`, `fetch`, `fs`, `process`, timers, `Date`, `performance` or `Math.random`.
- `src/turn` also uses no `console`.
- The core is deterministic.
- The core never throws on game input. It returns warnings.

**Where code goes:**
- Code that reads files, the network or the clock lives in `tools/`.
- The command parser (text to `BattleEvent`) is pure and lives in the core, so the Phase 2 voice layer can reuse it.
- The replay-log parser lives in `tools/replay/`.
- The tools never throw on log input either. An unknown line becomes a counted warning.

**Gates:**
- Do not change `GAP_GATE` (0.005), the coverage gate rules or the usage weights.
- Aura Break stays dropped.

**Replay logs:**
- Never fabricate replay logs. Only real downloaded logs go in `fixtures/replays/`.
- A hand-written log fragment is allowed only as a parser unit-test input. Its name must say it is synthetic, it goes in `tools/replay/test/`, and the evaluation never counts it.
- Downloaded logs are untrusted data: read them only, never run them, and parse them defensively.

**Fitted values:**
- A fitted value changes a `TURN_CONFIG` or `PREVIEW_CONFIG` default only after the held-out check in S7 passes.
- Record every change with its before and after numbers.

**Projects, hosting and memory:**
- Do not touch `~/specs/vgc helper/Default`. That is the Lens project, and it belongs to M9.
- No external hosting.
- No secrets or PII in agent memory.
- Fetching public replays by hand with a tool is allowed. The evaluation itself never uses the network.

**Commits:**
- One commit per step, with subjects `M8 S0` … `M8 S9`.
- End each message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Do not push. The user pushes.
- No GitHub @-mentions in any message.

**Clean runs:** after every commit, these must all pass:
- `npm test`
- `npm run typecheck`
- `npm run lint`
- `npm run coverage:report`

## Corrections to the draft

1. **The opponent's sheet and stat points.**
   - Reg M-D Bo3 is "Force Open Team Sheets". The Bo1 format is "Open Team Sheets", where both players must accept (`config/formats.ts:72-83` at ref `3d04c82`).
   - When sheets are open, the log has a public `|showteam|` line for each side. It holds species, item, ability, moves, nature, gender and level, but no stat points (`sim/battle.ts:3259-3297`: `evs: null`).
   - The draft did not see that "me" (the winner) needs a full `PokemonSet`: `initBattle({me: PokemonSet[]})` needs `statPoints`.
   - Fix: S3 fills the stat points by a stated rule (see Decisions). Logs without `|showteam|` are used for preview and lead scoring only.
2. **HP format.**
   - The Champions mod reports HP as `floor(100·hp/maxhp) || 1`, written `N/100` (`sim/pokemon.ts:2083-2097`).
   - At 20% the value gets a `y` or `r` suffix, and at 50% a `g` or `y` suffix. These say which side of the line the true value is on.
   - The parser must strip the suffix, and the evaluation must run inference with `hpRounding: 'floor'`.
   - This rule describes Showdown logs only. The in-game rounding stays `'unknown'` (see the memory note on HP rounding).
3. **The real bring-4.**
   - A replay shows only the mons that entered the field. A mon that never switched in is invisible.
   - So exact bring-4 agreement is measurable only when all 4 were revealed.
   - Report the overlap over the revealed mons, and the exact-match rate on the fully revealed subset only.
4. **Turns where an action was not seen.**
   - `matchJoint` treats an `undefined` slot as "match any", so turns with a hidden action would inflate top-1.
   - An action is hidden when the mon could not act (`|cant|`, for sleep, paralysis or flinch), when it fainted before moving, or when it switched in after a faint.
   - Count turns as fully observed, partly observed or not observed. The headline uses fully observed turns only.
5. **Log lines the draft missed.**
   - The draft's S3 list misses lines that the reducer needs: `-start`, `-end`, `-curestatus`, `-sideend`, `-fieldend`, `-setboost`, `-clearboost`, `-clearallboost`, `-clearnegativeboost`, `-invertboost`, `-sethp`, `-prepare`, `-fail`, `cant` and `replace`.
   - The full map is in S3.
6. **Mega Evolution is not in the event list.**
   - The reducer sets a forme only from `SwitchedIn` or `MoveUsed` (`withForm`, `state/reducer.ts:119`, called at lines 257 and 296).
   - So a Mega Evolution followed by a flinch or a faint before moving is lost.
   - S0 adds a `FormeChanged` event.
7. **Damage from other sources is read as a hit.**
   - `damageEvidence` (`infer/evidence/damage.ts:44`) takes the first HP drop per target after a damaging `MoveUsed` as that move's damage.
   - If the move missed, a later residual drop (weather, Leech Seed, hazards) is read as move damage.
   - S0 adds `HpChanged.from`, and the evidence code skips events that carry it.
8. **There is no replay event source.** `EventSource` is `'cli' | 'voice' | 'vision' | 'tap'`. S0 adds `'replay'`.
9. **CLI flags.**
   - `TurnOptions` has only `profile`, `config` and `infer`. It has no `level` or `view` field.
   - The flags map to config overrides instead:
     - `--level <l>` sets `config.mode = {kind: 'fixed', level}`.
     - `--level worst` sets `config.mode = {kind: 'worstCase'}`.
     - `--view` sets `config.view`.
10. **The purity rules have no lint check.**
    - ESLint blocks `window`, `document`, `fetch`, `process`, `setTimeout`, `setInterval`, `require`, `Buffer` and node imports.
    - It does not block `Date`, `performance`, `Math.random`, `console`, `queueMicrotask` or `setImmediate`.
    - The source has no uses of these today, so S0 can add the rules at no cost.
11. **The tools are not typechecked or linted.** `typecheck` covers `packages/vgc-core` only, and `lint` covers `packages/vgc-core/src` only. S0 adds a tools tsconfig.
12. **PREVIEW_CONFIG terms.**
    - The term weights are coverage 1.0, exposure 0.8, speed 0.4, synergy 0.4 and megaClash 0.5. The draft missed megaClash.
    - `leadWeight` (1) and `backWeight` (0.5) are also fit candidates.
13. **Two different KO weights.**
    - "KO weight 40" is `value.ko`, the weight in my EV.
    - The level feature weights `features.ko` (beginner 20, intermediate 40) are separate opponent-policy weights.
    - `value.hp` = 1 stays fixed as the EV scale anchor.
14. **The prior.**
    - The stored prior is 0.4 / 0.4 / 0.2. `effectiveLevels` renormalizes over the implemented levels, which gives 0.5 / 0.5 in use.
    - Fit the beginner-to-intermediate ratio. Leave `advanced` as stored, because it is not implemented.
15. **The independence approximation has no code.**
    - No code step is named that. `oppPolicy` builds a joint distribution with `jointTerm` (focus fire, overkill, double Protect).
    - S7 measures what those joint terms add instead (see S7).
16. **Limit ablation has no switch.**
    - None of the 8 `lim:` tags has a config switch.
    - The S6 measure is "close-call exposure", which is an upper bound on how often a limit changes the top-1. It does not measure the change itself.
17. **Format and legal list.**
    - At the pinned ref, only Reg M-D exists. The legal list is `legal-mD.json`.
    - Use M-D logs only, either `gen9championsvgc2026regmdbo3` (preferred, because its sheets are always open) or `gen9championsvgc2026regmd`.
    - M-C logs use another legal list.
18. **Packed team format.** `@pkmn/sets` has `Teams.unpackTeam` (it is already a dependency), so the parser can read `|showteam|` without a custom unpacker.
19. **The "empty" folders are not in git.**
    - `tools/cli/`, `tools/build-bundle/`, `src/commands/` and `fixtures/replays/` exist only on this machine, empty and untracked (`git ls-files` lists nothing there).
    - A fresh clone has none of them. Each step creates the folder it needs.
    - `build:bundle` (`tools/build-bundle/build.mjs`) also points at a missing file. That is M9's job.
    - Found by the cloud-agent review.
20. **The 250 ms budget depends on the machine.**
    - Measured on this laptop on 2026-12-30 (`timing.test.ts`), cli profile: 115-182 ms cold and 90-147 ms warm; the pivots scenario was 216 ms cold.
    - A cloud container measured 549-1289 ms cold on the same commit.
    - The timing tests log only; they are not a gate. The 250 ms check applies to this laptop only, and every timing number must name the machine.
21. **`lim:secondary-def-drop` counts too many moves.**
    - The tag comes from a blanket rule at `test/turn/coverage/moves.ts:31`: any move whose only secondary effect is a stat drop is marked `partial`, whatever the stat.
    - The limit is that a Defense or Special Defense drop does not make later hits stronger. It applies only to Shadow Ball 0.0577, Psychic 0.0469, Earth Power 0.0429, Focus Blast 0.0250, Flash Cannon 0.0175 and Liquidation 0.0099, about 0.200 in total.
    - Moonblast, Snarl, Struggle Bug, Spirit Break and Mystical Fire drop Special Attack. That drop is already modelled: the note at line 31 says "Attack and Special Attack drops weaken its later hits".
    - Icy Wind drops Speed, so its real limit is that this turn's order does not change.
    - S6 fixes the tags before ranking. Found by the cloud-agent review and checked here.
22. **Only some weights can be re-scored without re-running the search.**
    - `valueOf` (`turn/value.ts:15-19`) is linear in `hp`, `stage`, `ko`, `field`×(`tailwind`, `trickRoom`) and `status`.
    - Every other weight is applied inside `resolvePair` (`resolve.ts`, `movedata.ts`): `itemLoss`, `cure`, `confusion`, `delayed`, `leechSeed`, `accDropEquiv`, the hazard and screen weights, `choiceLock` and `perish`. Every trial value of these needs a full `advise` run.
    - `field` must stay at 1, because it multiplies `tailwind` and `trickRoom`.
    - The level temperatures and the prior use the opponent-action likelihood, which `observe` already records in `levels.history[].likelihood`.
    - Found by the cloud-agent review and checked here.

All of these draft claims are confirmed:
- The API names exist and are exported from `vgc-core`: `advise`, `observe`, `observeAll`, `legalActions`, `legalJoints`, `jointKey`, `actionLabel`, `matchJoint`, `oppPolicy`, `levelLikelihood`, `updatePosterior`, `effectiveLevels`, `describeLevels`, `TURN_CONFIG`, `TURN_PROFILES`, `withTurnConfig`, `selectPreview`, `PREVIEW_CONFIG`, `withPreviewConfig`, `initBattle`, `apply`, `applyAll` and `undo`.
- `tools/cli/`, `tools/build-bundle/`, `src/commands/` and `fixtures/replays/` are empty on this machine and are not in git (correction 19).
- The scripts `cli` and `eval:replays` exist, but the files behind them do not.
- `tools/replay/` does not exist.
- Every fit parameter named below is in `TURN_CONFIG` or `PREVIEW_CONFIG`.
- The 8 `lim:` tags match `test/turn/limits.test.ts`.
- Vitest already includes `tools/**/test/**/*.test.ts`.

## Decisions (answers to the draft's open questions, where the code gives one)

1. **Where the logs come from.** The user decided this on 2026-12-30: public Reg M-D replays, fetched by `tools/replay/fetch.ts`, which the user runs by hand.
   - Checked on 2026-12-30: `https://replay.pokemonshowdown.com/search.json?format=gen9championsvgc2026regmdbo3` returned 51 rows, each with `id`, `rating` and `uploadtime`. The `gen9championsvgc2026regmd` search also returned 51 rows.
   - Older pages: `&before=<uploadtime>`. S4 checks this before relying on it.
   - Each log is at `https://replay.pokemonshowdown.com/<id>.log`.
   - One Bo3 log checked: it has `|showteam|` for both sides (no stat points), HP as `N/100`, and `detailschange` with `-mega`.
2. **Whether the opponent's sheet is in the logs.**
   - Yes, for Bo3: the format forces open sheets.
   - For Bo1, only when both players accepted.
   - Stat points are never in the logs.
   - So the opponent side runs in open-sheet mode (`OpponentSheetSeen`), and its stat points come from inference as usual.
3. **Which side to evaluate.**
   - Evaluate both sides. Each replay is run twice, once with each player as "me".
   - The headline is the winner's side, and the loser's side is reported too.
   - The opponent's real actions in each run feed the level fit.
4. **Stat points for "me".**
   - Use the species' top usage spread whose nature matches the nature in `|showteam|`.
   - Else use the `genericSpreads` archetype for the species.
   - Log the choice for each mon.
   - S5 checks how sensitive the results are to this choice on 5 replays, by running both rules and reporting the top-1 change rate.
5. **HP rounding in the evaluation.** `infer.hpRounding = 'floor'`, because that is Showdown's rule. This does not change the default.
6. **The split.**
   - 70% fit and 30% held out, by sorted replay id. Record the split in `index.json`.
   - If one player appears in 3 or more replays, put all of that player's replays on the same side of the split.
7. **Anonymizing the logs.** Before a log is committed:
   - Replace the player names with `p1` and `p2`.
   - Drop the chat and lobby lines (`|c|`, `|j|`, `|l|`, `|raw|`, `|html|`, `|uhtml|`, `|inactive|`).
   - Keep a 12-character sha256 player key in `index.json`, for the split only.

## Steps

### S0: Guardrails and small additions to the core

- **New event `FormeChanged`.** Fields: `{type: 'FormeChanged'; side; species; forme}`.
  - The reducer handles it with `withForm`.
  - The inference picks up a Mega already, because it compares formes before and after (`infer/update.ts:107`).
  - Add it to the validator.
- **New field `HpChanged.from?: string`.** It holds the cause when the HP change did not come from a move hit.
  - `damageEvidence` skips events that carry it.
  - The reducer's Disguise check skips them too.
- **New source.** Add `'replay'` to `EventSource` and to the validator.
- **Lint.**
  - Block `Date`, `performance`, `queueMicrotask` and `setImmediate` (`no-restricted-globals`).
  - Block `Math.random` (`no-restricted-properties`).
  - Block `console` in `src/turn/**` (`no-console`).
- **Tools typecheck.**
  - Add `tools/tsconfig.json`, extending the base, with `types: ["node"]`.
  - Make `npm run typecheck` check both the core and the tools.
  - Lint the tools with the recommended rules only, without the core restrictions.
- **Tests.** Each new piece of behavior needs a test that fails on the old source:
  - A `FormeChanged` Mega with no move still makes the mon a Mega.
  - A `from` drop after a miss gives no damage evidence.
  - The validator accepts `'replay'` and rejects a bad `FormeChanged`.

Done when all four clean runs pass and the test count is above 971.

### S1: Command parser (core, `src/commands/`)

The API is `parseCommand(text, state): {events: BattleEvent[]; action?: ObservedMine; warnings: Warning[]; echo: string}`. It is pure and never throws.

The grammar comes from the master plan:

| group | commands |
|---|---|
| setup | `team <text>` (the CLI resolves a URL or file to text), `opp A, B, …`, `oppsheet <text>` (stat-point lines are dropped with a warning; without `oppsheet` the session is in closed-sheet mode) |
| flow | `preview`, `brought a, b, …`, `lead a b`, `advise` |
| events | `<mon> used <move> on <target>`, `<mon> hp <n>%`, `<mon> fainted`, `switch <mon> in for <mon>`, `<mon> mega` (gives `FormeChanged`), `weather rain`, `trickroom on`, `end turn`, `undo`, `state` |

- **Names.**
  - Use `canonicalName` first.
  - Then use edit distance over the gen 0 species and moves. Limit the search to the legal list for species.
  - Use an alias table for `Mega X`, `X-Mega` and forme names.
  - When two matches are close, return a warning that names both. Never pick one silently.
  - The echo line shows the parsed event.
- **Tests:**
  - One test per command form.
  - One test per name failure mode: typo, ambiguous and unknown.
  - Every event the parser produces passes `validateEvent`.
  - A fuzz test runs 2,000 seeded random strings. Any throw fails it. The PRNG is in the test, not in `src`.

### S2: CLI REPL (`tools/cli/index.ts`)

- **State.** The REPL keeps one `BattleState`. It uses `observe` for events, so the level posterior is tracked.
- **Output:**
  - The bring-4 top 3, with the `reason` line.
  - The turn advice top 3: action, target, KO% range, EV and the risk note.
  - The level posterior after each `end turn`.
  - The calc count and the elapsed time. Time it with `process.hrtime` in the tool.
- **Flags:**
  - `--profile cli|device`
  - `--level beginner|intermediate|worst` and `--view actual|worst`. These map as in correction 9.
  - `--json`, for machine output.
- **Tests.** A test pipes a script into the REPL and checks key lines. It uses no snapshots. Timing is logged, not asserted.

Done when a scripted session:
- loads the fixture paste and the opponent's six;
- picks a bring-4;
- plays 5 or more turns;
- uses `undo` once;
- logs each `advise` at 250 ms or less (cli profile, cold).

### S3: Replay log parser (`tools/replay/`)

The input is the text of a Showdown `.log`. The output for each replay is:

```
{id, format, players, winner,
 sheets: {p1, p2} | null,
 preview: {p1, p2},
 leads,
 turns: [{n, events: {p1View, p2View}, actions: {p1, p2}, observed: {p1, p2}}],
 warnings}
```

- The parser builds the event stream twice, once from each player's view, so each view has its own `me` and `opp`.
- Every event carries `source: 'replay'` and `confidence: 1`.
- Names are normalized with `toLowerCase().replace(/[^a-z0-9]/g, '')` and resolved by `canonicalName`. An unknown name gives a warning with the line number.
- The parser maps nicknames to species from the `|switch|` details.

The map from log lines to events:

| log line | event or handling |
|---|---|
| `poke` | the preview six: `OpponentTeamSeen` for the opponent; the "me" team comes from `showteam` |
| `showteam` | "me": `PokemonSet[]` with stat points from Decision 4; opponent: `OpponentSheetSeen` |
| `switch`, `drag` | `SwitchedIn` (slot from `a`/`b`, `replaces` = the mon that was in the slot), then `HpChanged` and `StatusChanged` from the HP field when the mon is not full or has a status |
| `move` | `MoveUsed`, with the target species from the target ident. `[spread]` means no single target. `[from]lockedmove` and `[from]move: X` (a called or forced move) are not choices: give no observed action. `[still]` and `-prepare` give `twoturn`. The parser holds the move until the next main line, so a `-fail` right after a Protect-family move sets `failed: true` |
| `cant` | no event; the slot's action is not observed, and the reason is recorded |
| `-damage`, `-heal`, `-sethp` | `HpChanged`, with HP from `N/100[y/r/g]` and `from` set when `[from]` is present. `[from] item: X` also gives `ItemRevealed`, and `[from] ability: X` also gives `AbilityRevealed` (owner from `[of]` when given) |
| `faint` | `Fainted` |
| `-status`, `-curestatus` | `StatusChanged` (null when cured). `-cureteam` gives a warning and cures the listed side |
| `-boost`, `-unboost` | `StatChanged`. `accuracy` and `evasion` give a warning, because `StatChanged` has no field for them |
| `-setboost`, `-clearboost`, `-clearallboost`, `-clearnegativeboost`, `-clearpositiveboost`, `-invertboost`, `-copyboost`, `-swapboost` | `StatChanged` deltas, computed from the parser's own copy of each mon's boosts |
| `-weather` | `FieldChanged weather`. `none` clears it, and `[upkeep]` changes nothing. `by` comes from `[of]` or from the mon whose switch-in or Mega came just before |
| `-fieldstart`, `-fieldend` | terrain, Trick Room, Gravity, Magic Room, Wonder Room |
| `-sidestart`, `-sideend` | Tailwind, Reflect, Light Screen, Aurora Veil, Stealth Rock, Spikes (the parser counts layers), Toxic Spikes, Sticky Web. Hazards go on the side whose mons they hurt |
| `-start`, `-end` | `VolatileChanged`: taunt, encore (the move = the target's last move, from the parser's record), disable (the move from the line), confusion, substitute, perish 0-3, leech seed, yawn, imprison, torment, throat chop. Any other kind gives a warning |
| `-item`, `-enditem` | `ItemRevealed`. `[from] move: Trick` or `Switcheroo` sets `swapped`. `-enditem` sets `consumed` (this covers eaten berries, Knock Off and popped balloons) |
| `-ability` | `AbilityRevealed` |
| `detailschange`, `-mega`, `-formechange` | `FormeChanged`. `-mega` also sets `mega: true` on the slot's observed action |
| `turn` | `TurnEnded` for every `turn` after turn 1. The residual changes before it carry `from` |
| `win`, `tie` | the result |
| `replace`, `-transform` | a warning; the turn is marked unreliable and is skipped in scoring |

These lines are ignored: `c`, `j`, `l`, `raw`, `html`, `uhtml`, `inactive`, `t:`, `gametype`, `gen`, `tier`, `rule`, `clearpoke`, `teampreview`, `start`, `upkeep`, `-crit`, `-supereffective`, `-resisted`, `-immune`, `-miss`, `-hitcount`, `-notarget`, `-anim`, `-hint`, `-message`, `-center`, `-activate`, `-singleturn`, `player` (only the slot is kept), `rated`, `teamsize` and `bigerror`.

**Observed actions** (`ObservedMine` from each view):
- A move has a `TargetRef` and the `mega` flag.
- A switch has `to` = the team index. A switch counts as a choice only when it happens before the move lines, not as a refill after a faint.
- The parser records how complete each turn is: `full`, `partial` or `none`.

**Tests** (synthetic fragments in `tools/replay/test/`, each named `synthetic-*.log`):
- one test per row of the table;
- HP suffix parsing;
- nickname mapping;
- a Protect that fails;
- a refill after a faint is not an action;
- unknown lines give warnings;
- every event passes `validateEvent`;
- a full fragment runs through `observeAll` with no error.

### S4: Replay fixtures

The user decided on 2026-12-30: public search, and the anonymized logs are committed to the repo.

- **What to collect.**
  - Choose replays from the search rows, not by reading the logs. Prefer the highest `rating`, drop rows with no rating, and take at most 3 games from one player key.
  - At least 10 real Reg M-D logs in `fixtures/replays/`. Bo3 is preferred, and 30 or more is the target.
  - Spread the set across: with and without Mega, Trick Room, Tailwind, a weather team, and both possible winning sides.
- **The fetch tool.** `tools/replay/fetch.ts` takes a list of replay ids or a search query.
  - It fetches `https://replay.pokemonshowdown.com/<id>.log`.
  - It anonymizes the log (Decision 7).
  - It writes the `.log` file and an `index.json` row: id, format, date, rating if shown, source URL, player keys, split, and whether `showteam` is present.
  - The user runs it by hand.
- **If the logs cannot be fetched**, stop and ask the user for logs. Never write logs by hand.

### S5: `npm run eval:replays` (`tools/cli/eval-replays.ts`)

Each replay is run from each side.

- **Preview:**
  - Run `selectPreview` on the side's six and the opponent's six.
  - Report the overlap between the top option and the revealed bring, as revealed-in-top over revealed.
  - Report the exact match on fully revealed brings.
  - Report whether the real lead pair is the top 1, or in the top 3.
- **Each turn:**
  - Fold the events up to the start of the turn with `observeAll`, using `infer: {hpRounding: 'floor'}`.
  - Call `advise`.
  - Find the rank of the real joint in `ranked` by `matchJoint`.
  - Report top-1 and top-3 for `full` turns. Report `partial` turns separately.
  - A turn whose real action is not in the engine's list is `unmatched`, with a reason code (for example `illegal-in-engine` or `unknown-move`).
- **Levels:**
  - For each level, run `oppPolicy(state, level)` against the opponent's real actions. Report the log-likelihood and the top-1.
  - Report the final posterior for each replay, from `state.levels`.
- **Robustness:**
  - Report the stat-point sensitivity from Decision 4.
  - Report the share of turns whose top-1 is a double Protect.
- **Output:**
  - A table for each replay and a summary.
  - The summary gives 95% bootstrap intervals for top-1 and top-3. The bootstrap is seeded and resamples replays.
  - `advise` time (median and max) and the calc counts.
  - The parser warnings for each replay.
  - A JSON file at `tools/cli/out/eval-<id-of-run>.json`. The tool may read the clock, but the file name comes from a run id passed in, so runs can be reproduced.

Done when:
- the evaluation runs on all fixtures with no crash;
- the warnings are counted;
- the baseline is in `PHASE1-RESULTS.md` at the repo root.

### S6: Rank the "Handed to M8" limits

First, fix the tags (correction 21). This changes registry entries and notes only. The gate rules and `GAP_GATE` do not change.
- `lim:secondary-def-drop` keeps only the moves whose secondary effect drops Defense or Special Defense.
- A move whose only secondary effect drops Attack or Special Attack becomes `handled`.
- Speed droppers get a new tag, `lim:speed-drop-order` (Icy Wind 0.0150 and the others), with its own test in `limits.test.ts`.
- Regenerate COVERAGE.md. The gate failures must stay at 0.

Then, for each limit, measure over all turns:
- **exposure:** the limited move or condition is in a legal action of either side, or in an observed action.
- **close-call exposure:** exposure, and the top-2 EV gap is under 5 (one eighth of `value.ko`).

Rank the limits by close-call exposure.
- Below 1% of turns, the limit stays open.
- Above 3%, it becomes a follow-up item with a proposed fix.

This measure is an upper bound, not a measured top-1 change (correction 16).

| tag | entries and weights |
|---|---|
| `lim:unknown-replacement` | Parting Shot 0.0541, U-turn 0.0298, Flip Turn 0.0118, Volt Switch 0.0114 |
| `lim:secondary-def-drop` | Shadow Ball 0.0577, Psychic 0.0469, Earth Power 0.0429, Focus Blast 0.0250, Flash Cannon 0.0175, Liquidation 0.0099 (after the tag fix) |
| `lim:speed-drop-order` (new) | Icy Wind 0.0150 and the other Speed droppers: a Speed drop does not change this turn's order |
| `lim:encore-effect` | Encore 0.0312: a repeated Protect does not block this turn's later hits; the order against other actors is ignored |
| `lim:knock-off-later-hit` | Knock Off 0.0214: Rocky Helmet and other on-hit item effects still apply after the item is gone |
| `lim:ancient-power-boost` | Ancient Power 0.0138 |
| `lim:status-this-turn` | Sleep Powder 0.0093, Will-O-Wisp 0.0084, Hypnosis 0.0075 and the other status moves: paralysis does not reorder the rest of the turn (the Champions mod re-sorts after each action, `sim_battle.ts:2995-3001`); Guts is not boosted; Safeguard is not read |
| `lim:screen-breaker-later` | Psychic Fangs 0.0077, Brick Break 0.0007, Raging Bull 0.0002 |
| `lim:yawn-flat` | Yawn 0.0064 |

Limits with no tag are listed for exposure only:
- The order of two mons on one side under Parting Shot or U-turn (a 50/50 split).
- The resolver applies a Focus Sash only to single hits. This comes from the C12c report and was not checked again here.
- The entries below the gate in the C12 status list.

The output goes into `PHASE1-RESULTS.md` and `~/.claude/plans/m8-results.md`.

### S7: Fit the weights

- **Objective.**
  - Maximize the log-likelihood of the real action under a softmax over `ranked` EV.
  - The softmax temperature τ is fitted too.
  - `value.hp` = 1 stays fixed as the scale.
- **Method.** Fit on the fit set, and report both the fit set and the held-out set. Use a coarse grid or coordinate descent. The seeded PRNG lives in `tools/`.
- **Fit groups, in this order. Each pass fits 15 parameters or fewer.**
  1. The linear weights (correction 22): `value.ko` (40), `stage`, `tailwind` (12), `trickRoom` (15), `status` (1) and τ. `hp` and `field` stay at 1. These weights can be re-scored from cached pair outcomes, but the outcomes are internal (user decision 3).
  2. The level temperatures (beginner 25, intermediate 12) and the beginner-to-intermediate prior ratio. The objective is the opponent-action likelihood, which `observe` records in `levels.history[].likelihood`. This needs no `advise` call.
  3. Hazards and items: `itemLoss` 8, `hazardEntries` 1, `sashBreak` 15, `hazardActive` 0.3, `screen` 12, `screenHorizon` 3, `delayed` 0.8, `choiceLock` 10, `perish` 60, `perishSwitchCost` 10, `confusion` 8, `accDropEquiv` 0.75, `leechSeed` 14, `stage` and `cure`.
  4. Preview: `oppWeights.usageBlend` 0.5, the five term weights, `leadWeight` and `backWeight`. The targets are the revealed bring and the leads.
- **`itemGoneMin`** (0.02) is a speed cut-off, not a weight. Check only that the results do not change when it is 0.
- **Extra measures:**
  - Compare `view: 'actual'` with `view: 'worst'`, overall and per level.
  - Joint terms (correction 15): for each level, set `focusFire`, `overkill` and `doubleProtect` to 0. Report the change in likelihood and in top-1 on the opponent's actions.
- **Overfit guard.**
  - With fewer than 30 replays, fit only `value.ko`, τ, the level temperatures and `usageBlend`.
  - Mark everything else "needs more data".
- **Changing a default.**
  - Change it only when the held-out log-likelihood improves and the held-out top-3 does not drop.
  - Otherwise keep the default and record the result.
- **Cost.** The value weights do not change the damage table, but the table is internal.
  - Time one full pass first.
  - If one pass takes more than 10 minutes, stop and ask before exporting a re-scoring hook from the core.
  - Never lower the search caps to save time.

### S8: The `advanced` level

Do not implement it in M8. Decide from the data.

If the opponent's switches or Protects on the loser's side are badly explained (a high `unmatched` share, or a low likelihood on switch turns), write a one-page design into `m8-results.md`:
- depth 2;
- the `simulateTurn` forward model;
- the `depth: 2` and `beamWidth: 8` already in `TURN_CONFIG.levels.advanced`.

### S9: Results and handoff

- **`PHASE1-RESULTS.md`** at the repo root. It holds:
  - the baseline agreement with intervals;
  - the per-level numbers;
  - the timings;
  - the fitted values against the defaults;
  - the limit ranking;
  - the warning counts;
  - the stat-point sensitivity.
- **`~/.claude/plans/m8-results.md`**. It holds the same content, plus:
  - the decisions and every departure from this plan;
  - a "Handed to M9" list:
    - calc-cache keys use `JSON.stringify` on the hot path;
    - `advise` is one blocking call;
    - hot loops use `.map`, `.reduce` and `.flatMap`;
    - the `device` profile and the on-device budget are not measured.
- **Master plan.** Mark M8 done, add a one-line result summary, and add one line for each changed default.
- **COVERAGE.md.** Run `npm run coverage:report` if a limit changes status.

## Step order and dependencies

S0 → S1 → S2, and S0 → S3 → S5 → S6 and S7 → S8 → S9.

- S4 has no blocker now. The user can run the fetch tool once S3 lands.
- S3 can be built and tested on synthetic fragments without S4.
- S6 and S7 can run in either order, but S7's held-out check must come after the S5 baseline.

## Risks, ranked

1. **Stat points for "me" are guessed.** Damage rolls, KO% and EV move with the spread. This is the largest source of noise in the turn agreement. Measure it (Decision 4) and report it.
2. **Too few or skewed logs.** With fewer than 30 replays, the intervals are wide and a fit can overfit. The overfit guard and the bootstrap intervals cover this, and the player-grouped split limits leakage. Do not call a difference real if its intervals overlap.
3. **Hidden actions and parser gaps bias the agreement.** Separate the `full`, `partial` and `unmatched` counts. The parser warnings are counted for each replay, and a replay with more than 5% unreliable turns is reported but left out of the fit.
4. **Fit cost.** About 30 replays × 2 sides × about 8 turns × about 185 ms is about 90 s per grid point, cold, on this laptop. A container like the cloud agent's is 3-7 times slower.
   - Group 1 is cheap only with the re-scoring export (user decision 3).
   - Group 3 needs a full run for every trial value.
   - Time a pass first, and ask before any change to the core's API.
5. **Usage priors are Reg M-C, not M-D.** New M-D species fall back to the default set, which affects both the inference and Decision 4. Re-run `data:build` when `stats/2026-12` is published, and record which usage file each run used.
6. **Depth 1 has no future value.** Double Protect can win positions where every attack trades badly. Report the share of turns with a double-Protect top-1.
7. **Showdown and the game differ.** Showdown's HP floor and mechanics may not match the game. The fitted values describe Showdown play, so record that in the results.
8. **The SPECS CPU is not measured.** The search caps stay in config, and M9 measures the device.

## Verification (all must pass before the final commit)

- `npm test`, `npm run typecheck` (core and tools) and `npm run lint` are clean from the repo root, with more than 971 tests.
- `npm run coverage:report` is clean, with 0 gate failures.
- The `npm run cli` walkthrough works: the fixture paste, the opponent's six, the bring-4, 5 or more turns and one `undo`. Each `advise` takes 250 ms or less (cli profile, cold).
- `npm run eval:replays` runs on 10 or more real replays. It prints top-1 and top-3 with intervals, the per-level numbers, the posterior and the warning counts.
- Every changed default has a before-and-after row in `PHASE1-RESULTS.md`.

## User decisions (2026-12-30)

1. Logs: public Reg M-D search, fetched by `tools/replay/fetch.ts`, which the user runs by hand. Bo3 is preferred. No logs are fabricated.
2. The anonymized logs are committed to `fixtures/replays/` for now.
3. S7 adds a pure re-scoring export to the core.
   - `advise(state, {keepOutcomes: true})` keeps the pair outcomes.
   - `rescore(result, valueWeights)` re-ranks the result with new linear weights. It accepts only `ko`, `stage`, `tailwind`, `trickRoom` and `status`, and returns a warning for any other key.
   - `rescore` is pure and never throws.
   - A test checks that `rescore` with the default weights gives the same `ranked` as `advise`, to within 1e-9.
   - It goes in its own commit at the start of S7.
