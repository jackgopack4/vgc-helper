# Fixes from the 20-replay bug hunt

Written 2027-01-01 against `engine-fixes` (`5f02d87`) plus the bug hunt commit `359227d` of `cli-chat`. Implementer: Sonnet. Needs both in the branch it starts from. B numbers are those of `handoffs/bughunt-report.md`.

## What was checked

`npm run bughunt` on the same 20 replays with `engine-fixes` in place: 386 findings became 183. B9, B10 and B12 are fixed. The rest:

| Bug | State |
|---|---|
| B1 | **Confirmed.** See step 1. |
| B2 | **Confirmed.** The log sends the Knock Off hit at 0 HP, then `-enditem`, then `faint`. The reducer refuses an item event for a Pokémon at 0 HP (`ActorFainted`). |
| B3 | **Confirmed, two causes** in `commands/play.ts`. The printed name drops `-Mega`, so Floette-Eternal prints as "Floette", which is in no name pool. And the pattern for "X switch to Y" also matches a move that ends in "Switch" with a target (`Regieleki Volt Switch opp Rillaboom`). |
| B4, B5, B6 | **Handled by marking.** All 80 mismatches left now say "range is before other effects": Sucker Punch into a target that does not attack 44, Encore 25, Focus Sash or a pivot that leaves first 11. That also accounts for the "not explained yet" range lines. Step 4 gives the reason in words. |
| B7 | **Confirmed.** In `tools/replay/parse.ts` the `[of]` of a heal is taken as the attacker. For Hospitality it is the holder. |
| B8 | **Confirmed.** `partsOf` in `turn/job.ts` gives a part the target's KO chance from the whole turn. |
| B11 | **Confirmed.** `actionLabel` uses the same arrow for a pivot's replacement as the output uses for a target. |

## Rules

As in `plans/engine-fixes.md`: `PROJECT-NOTES.md` in full, one commit for each step, a test that fails on the old source, never push or merge, no default changed, no weight tuned, ask when in doubt.

## Step 1. Choose the weighed opponent plays better (B1)

`topOf` in `turn/opponent.ts` keeps the `oppTopK` likeliest joint plays and scales them up to 1. A joint play is a pair, so an action that is fairly likely alone is often in no kept pair. The kept plays hold 68% of the chance on average.

Trial on 123 turns from the 51 saved replays (every sixth turn, both sides), Apple M1 Pro, five runs at once. The reference weighs 48 plays, which hold 99%. "Loss" is how much value, by the reference, the first choice gives up.

| Rule | Plays | Same first choice | Mean loss | Worst tenth, from | Median `advise` |
|---|---|---|---|---|---|
| Likeliest (today) | 8 | 77% | 1.54 | 4.8 | 123 ms |
| **Spread** | 8 | 81% | 0.59 | 1.7 | 128 ms |
| Half likeliest, half spread | 8 | 81% | 0.97 | 2.2 | 129 ms |
| Likeliest | 12 | 81% | 1.06 | 2.2 | 167 ms |
| Likeliest | 16 | 85% | 0.49 | 1.1 | 211 ms |
| Likeliest (today, device) | 6 | 72% | 2.22 | 10.8 | 99 ms |
| **Spread** | 6 | 76% | 1.23 | 4.4 | 105 ms |

**Build "spread"**, with the caps unchanged: sort the full list by key, which puts plays with the same first action together; walk it by cumulative chance; take the play at each of the `k` evenly spaced points `(j + 0.5) / k`; each pick counts for `1 / k`, and a play picked twice counts twice. Deterministic, and no extra cost except fewer shared calcs. When the list has `k` plays or fewer, keep it exact. Keep the output order: chance descending, then key.

Look at these before you settle it:
- **The first answer** uses `oppTopK: 2`. Compare both rules at 2 and keep the likeliest there if spread is worse.
- **A play at 30%** has 2 or 3 of the 8 points, so its weight is rounded to eighths. Try exact weight for plays above `1 / k` with the rest spread, and take it if the mean loss is lower.
- **Symmetry:** sorting by key favours the first slot's actions. Check that the second slot's marginals are as good.
- `likelyPlays` and `why` show the kept plays. They must show chances from the **full** list, or "their Fake Out 31%" would appear where the model says 11%. Say how many plays the value was worked out from.

The stepped search must equal the one-block search, and the frozen `tools/stepped/test/reference-advise.ts` may import `topOf` or hold its own copy. Look first. If equality with the frozen files cannot hold, **stop and ask**; do not edit them.

Measure: the table above with the final rule; `eval:replays` before and after; `bughunt`; `advise` time alone on the machine; the unit costs in `tools/stepped/units-measure.ts`. Stop and ask if winner top-3 falls by more than 1 point, if the mean loss is not at least a third lower at both 6 and 8, or if the median time rises by more than 10%.

## Step 2. Replays (B2, B7)

- The reducer accepts an item or ability fact about a Pokémon that has just fainted. It records the fact and changes nothing else. Moves and stat changes stay refused. Both replays (`…7378947`, `…7411234`) then run to the end.
- Hospitality belongs to the `[of]` Pokémon. Check in the other saved logs whether any other heal names its holder there.
- Look at `…7435376`, side p2, turn 1: Weather Ball from Mega Charizard Y in sun contradicts every candidate. Find the cause. Fix it only if it is in the parser or the evidence step and small; otherwise write down what you found.

## Step 3. `what if` takes what the app prints (B3)

Accept the printed name of a Pokémon wherever a name is read, for users, targets and switches, including one that loses a forme suffix, as long as it is not ambiguous on that side. A move of the Pokémon's own set wins over the "switch" pattern. Test: for each of the 20 replays' printed top five, and for a fixture set that the repository can hold, `what if` gives back the same joint. The bug hunt's `whatif-unreadable` must be 0.

## Step 4. Words (B4, B5, B6, B8, B11)

- Beside "range is before other effects", name the cause when it is one of: Focus Sash or Sturdy, Sucker Punch into a target that is not attacking, Encore, a target that leaves first.
- A pivot reads `Volt Switch → Heatran, then Farigiraf comes in`. If the frozen reference holds the label, change it only where the CLI prints it, as was done for the KO range.
- B8: same limit on `job.ts`. In the CLI, do not print a KO chance on a move that does no damage to its target.

## Step 5. Finish

All four gates, bundles in their own commit, the two lists in `test-drive-notes.md` and `bughunt-report.md` brought up to date, `handoffs/replay-fixes-handoff.md` and its row in `.claude/README.md`.

## Turn 10 of the first test drive (row 17)

Hyper Voice with Protect from a 1% Sylveon stays first when 48 opponent plays are weighed: +28.1, against +4.4 for the next choice. So it is not a fault of the cut. Today's value of -3.0 was too low because of it. Nothing to fix here; the model thinks the alternatives are worse.

## Left for later

- The Fake Out weight: waits for fresh replays and a fit (see `plans/engine-fixes.md`).
- A KO chance that is certain although the opponent's stats are not known: the bulk is assumed to be the worst case. This is a design choice for the user.
- The Flash Fire boost after absorbing a Fire move is not tracked.
