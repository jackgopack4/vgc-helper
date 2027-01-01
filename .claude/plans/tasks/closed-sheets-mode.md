# Feature: run the replay tools with the opponent's sheet hidden

**Why.** The in-game ladder uses closed sheets. Every replay has open ones, and the tools always hand them to the engine.

**Build.** `--sheets open|closed`, default `open`, for `eval:replays`, `bughunt` and the CLI's replay loading.
- Closed leaves out the `OpponentSheetSeen` event (`tools/replay/parse.ts`, about line 214), through an option of `parseReplay`. My own side keeps its sheet, because I know my team.
- The opponent's species then come from team preview. Check that nothing known only from the sheet leaks through: formes, items, and the sets that the tools read straight from `r.sheets`.
- `bughunt` uses the sheet to judge some findings. It may still do so, but must not give it to the engine.
- `teams` shows "not revealed" for what has not been shown.
- Each tool's output names the mode. A saved battle keeps its mode when it is opened again.

**Tests.** With `closed`, no event before the first turn names an opposing item, ability or move. `open` gives the same events as today. `teams` on a closed battle.

**Check against the planner's trial** (50 replays, closed, `main` at `b39e779`): winner top-1 / top-3 16.6 / 35.3%, loser 19.3 / 39.0%. Yours should match, or explain the difference.

**Done:** the three tools take the flag, and the handoff has the open and closed numbers side by side.
