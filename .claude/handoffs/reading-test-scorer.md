# Handoff: reading test scorer

Plan: `plans/tasks/reading-test-scorer.md`. Branch `reading-test-scorer`.

## State

Built in `tools/voice/`. **Only made-up logs have been scored.** No real transcript exists yet.

```bash
npx tsx tools/voice/score.ts <device log>
```

Add `--no-engine` to skip the turn comparison. A Lens Studio log file works as it is. Keep real logs and the output out of git (`tools/voice/.gitignore` ignores `*.log`).

- `match.ts` (spelling and sound key), `phrase.ts` (splits a transcript into slots), `log.ts`, `severity.ts` (engine on true and misheard turn), `score.ts` (tables).
- `reading-list.ts` is imported from `lens/` as it is.

## Settings to fit on block 1

- `minScore` 0.6 and `margin` 0.1 (`MATCH_SETTINGS` in `match.ts`). Guesses. The margin also decides when a name outside the set is offered.
- Block 3 chooses between the speech settings. Learned aliases (method F) are not built.

## Choices to check

- A name read alone has no turn, so its set is every listed name of its kind (30 species, about 40 moves). That is harder than a real turn.
- A name outside the set that matches better by the margin is offered and never taken (design point 5). Without this, "Earth Power" was taken as "Earthquake" from clean text.
- Three move slots of the phrases are outside their set (Ally Switch, Earth Power, Dragon Energy), so they can only be asked about. The output counts them.
- The first attempt is scored. Preview sessions (`editor`) are dropped along with simulated ones.
- The hint is removed from a result only when the whole list comes first. Four words of it in a row are counted as an echo and left in.
- Delay is taken from partial results. A reading with none has no delay.
- Each silent error is run alone. A wrong keyword or an added slot is not run.

## Found in the reading list, not changed

Two phrases do not match their replay turn, because Ally Switch swapped positions: `ph-2736801094-t2-5` names Incineroar as the target (the replay hits Farigiraf), and `ph-2736801094-t2-8` gives Farigiraf the White Herb (it is Incineroar's). The reading itself is unaffected. The engine comparison has no event for some errors in these two and says so. A fix would need a new `LIST_VERSION`, best before the first real run.
