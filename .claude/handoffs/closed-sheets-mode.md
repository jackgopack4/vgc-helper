# Handoff: closed-sheet mode (2027-01-01)

Branch `closed-sheets-mode` from `main` at `5e19825`, commit `ec877f2`. Plan: `.claude/plans/tasks/closed-sheets-mode.md`.

## What was built

`--sheets open|closed`, default `open`, for `eval:replays`, `bughunt` and the CLI's `--replay`.

- `parseReplay` has a `sheets` option. Closed leaves out `OpponentSheetSeen` and changes no other event. Checked on all 50 fixtures.
- The evaluation's preview takes the opponent's six from team preview and gets no opposing sheet.
- A saved battle keeps `closed` in its replay reference, so it opens closed again. Older files stay open. `--sheets` without `--replay` is refused.
- `teams` shows an opposing Pokémon without a sheet with what was revealed, and "not revealed" for the rest. This also applies to typed battles with no `oppsheet`.
- The CLI, the evaluation report and `findings.md` name the mode. `bughunt` still reads the sheet to judge unmodelled opponent moves, and does not give it to the engine.

## Open and closed, 50 replays (Apple M1 Pro)

| | open | closed | planner's closed trial |
| --- | --- | --- | --- |
| winner top-1 / top-3, full turns (289) | 18.3 / 38.8% | 16.6 / 35.3% | 16.6 / 35.3% |
| loser top-1 / top-3, full turns (249) | 22.5 / 39.4% | 19.3 / 39.0% | 19.3 / 39.0% |
| real lead pair top 1 / top 3 | 8.0 / 14.0% | 8.0 / 13.0% | |
| exact bring of four (83 sides) | 18.1% | 14.5% | |
| intermediate level, mean log-likelihood | -2.986 | -3.060 | |

## Noticed, not fixed

Warnings that appear only, or mostly, with closed sheets (for `closed-sheets-warnings`):

| code | open | closed |
| --- | --- | --- |
| `fold:ObservedActionUnmodeled` | 1 | 85 |
| `fold:FieldMaybeSet` | 0 | 103 |
| `fold:InferenceReset` | 0 | 41 |

- The level scores use 648 turns closed against 670 open, so the two log-likelihoods are not over the same turns.
- `bughunt --sheets closed` was run on one replay in a test, not on the 120 logs.
- A log with no team preview lines would still take the species, not the sets, from the sheet. No fixture is like that.
- `replays:fetch`, `tools/fit` and `limit-rank` have no such option.
