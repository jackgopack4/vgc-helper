# Feature: score the reading test

Design: sections 4 and "The reading test" of `plans/voice-input-research.md`. Needs the log format from the handoff of `reading-test-lens`.

**Build** in `tools/voice/`:
- `match.ts`: a pure, deterministic matcher. It takes a transcript and a small set of names, and gives the best ones with scores, by spelling and by a sound key (methods A and B). It accepts only with a minimum score and a margin over the second. It stays in `tools/` until the test shows that voice is used; then it moves to the core.
- `score.ts`: reads the log lines and gives, for each block and setting: raw matches, correct and accepted, **wrong and accepted**, asked with the truth in the top 3, missed, whole phrases right, and the delay to the final text. It sets them against the pass bars of the design, and scores once more against the whole dex.
- Real device logs stay out of git. Fixtures are made up and say so in their first line.

- **How bad each silent error is** (the user asked for this): say what it changes, which is the actor, move, target or number. For the phrases, run the engine on the true and the misheard turn, and report whether its first choice changes and by how much value. Count apart the failures that block entry: no result, repeated redo, a lost session.

**Tests.** Alike names (Protect / Detect, Tailwind / Taunt), a name split into several words, an empty transcript, an unknown name, the same result on every run, and a small log scored by hand.

**Done:** one command turns a device log into the table. Do not tune thresholds on made-up data; list them as settings to fit on block 1.
