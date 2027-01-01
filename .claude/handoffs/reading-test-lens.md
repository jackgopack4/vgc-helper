# Handoff: reading test Lens

Plan: `plans/tasks/reading-test-lens.md`. Branch `reading-test-lens`.

## State

Scripts in `lens/Assets/Scripts/Test/`, and one disabled scene object, `VgcReadingTest` (scene diff: 32 added lines). **Real speech not tried, not pushed.** Enable the object to run it.

Checked in Lens Studio 5.26 Preview with made-up results: prompts advance, log lines are complete, a restart logs the open prompt as `lost` and asks it again, "Send log" resends every line, `own-team.js` adds names when present, and every button in a block took a simulated pinch from either hand. One right-hand "Next" pinch left no record; two retries did.

Not checked: `AsrModule`, `textBefore`, real hands and pinch accuracy, the store on the glasses, and how long a printed line may be.

Noticed in Preview:

- Without `own-team.js`, Lens Studio logs `Failed to resolve dependency ./own-team` at each load. It is harmless. A path built at run time avoids it but then never loads the file.
- The back plate's near-field zone reaches in front of the buttons: the preview pinch tool calls them obstructed by name, though pinches at their position work. Try a close-up pinch on the glasses.
- `Text.worldSpaceRect` is reported deprecated.
- Opening the project and using the preview tools added untracked `lens/Plugins/` (a Lens Studio plugin) and ignored packages. None of it is committed.

`AsrModule` facts, checked in Lens Studio's documentation search: nothing contradicts the research. A new transcription starts in the same session after a final result, a second `startTranscribing` cancels the first, and `stopTranscribing` discards it. That search does not list `textBefore` or `language`; the installed 5.26 declarations have both. They say speech is transcribed as an edit of `textBefore`, so in `hint` the scorer should check whether results repeat the names. The API is marked wearable only, so expect no real speech in Preview.

## Log format

Each line is `[VRT] ` + one JSON object. All have `v` (1), `sid` (launch time, ms), `at` (ms since 1970) and `type`.

- `session`, once per launch: `editor`, `simulated`, `list` (`LIST_VERSION`), `ownPrompts`.
- `reading`, one for each time a prompt leaves the screen: `block` (1 muted, 2 sound, 3 settings), `run`, `index`, `attempt`, `id`, `kind`, `text`, `setting` (`base`, `silence500`, `highspeed`, `hint`), `mode`, `silenceMs`, `language`, `hint`, `end`, `asrStartMs`, `totalMs`, `results` [`{ms, isFinal, text}`], `errors` [`{ms, code}`].

`ms` counts from when the prompt appeared. `asrStartMs` is null when the speech session was already running. `end`: `auto` (final result, then 1.5 s quiet), `next` (pinch), `skip`, `redo`, `menu`, `lost`. A `lost` record has only `block`, `run`, `index`, `attempt`, `id`, `setting`, `lostSid`, and empty `results` and `errors`: the Lens closed with that prompt open.

Ground truth is not in the log. Join `id` with `reading-list.ts`, which has each prompt's `slots` and, for phrases, the candidate `species` and `moves`.

## For the scorer

- Score the first attempt. A `redo` is meant for a misread, but it cannot be told from a retry after a bad result.
- `next`, `menu` or `auto` with no final result, and `lost`, count as failures. Leave `menu` with no results out: the wearer only left.
- Drop records whose `sid` belongs to a session with `simulated: true`.
- "Send log" prints every stored line again, so drop duplicates (`sid`, `block`, `run`, `index`, `attempt`).

## Departures from the design

- Phrases come from 5 turns (turn 2 of the first 5 logs by name), not about 6. They have no mega or status phrase.
- No fourth block for other people talking.
- The speech session keeps running between prompts. It restarts after an error, redo, skip, a sentence still open, or a change of setting. In `hint` it restarts at every prompt, since `textBefore` changes.
- A fifth button on the start screen, "Send log", resends the stored lines.
- "Redo" before anything is heard goes back to the line before.
