# Automated bug hunt, second round: 100 replays, 677 turns (2027-01-01)

100 Reg M-D replays not in the first round, sides alternating p1/p2, run on `main` at `22cb93e`. 592 raw findings. The same logs were also run through the fixes in progress on `replay-fixes` at `c392d05`. A finding is a lead, not a proven bug. Replay numbers are the last seven digits of `gen9championsvgc2026regmdbo3-273…`.

Logs are in `tools/cli/out/bughunt/logs/batch-2` and `batch-3`, results in `tools/cli/out/bughunt/run2/` (all ignored by git).

## New bugs, most serious first

| # | Bug | Evidence | Where |
|---|---|---|---|
| N1 | **A two-turn move that fires at once stays "charging".** In rain Electro Shot logs `-prepare` then `-anim` in the same turn. The reducer rightly skips the charge on the move, then the parser's `-prepare` event sets it. The next turn the engine locks the Pokémon into the move: Protect is refused, and once the rain ends it predicts a sure knockout from a shot that is still charging. It applies to the opponent's choices too. | Same-turn fire in 8 of the 100 replays, 17 times. 7476374 p2 t5: `Archaludon 100% spa +1 charging Electro Shot`, and `what if Archaludon Protect, …` is refused though it was played. 7453518 p2 t6: KO 100% given, target survived. | `tools/replay/parse.ts`, `case '-prepare'` |
| N2 | **A replay stops at Revival Blessing.** The heal targets a fainted Pokémon and the state refuses it. | 7404481 p1 t8: `Scovillain (opp) has fainted`. Still fails at `c392d05`. | reducer or `parse.ts` |
| N3 | **`what if` can answer about a different play without saying so.** `X Volt Switch opp Y`, where my team also has a Y, is read as X switching to my Y. Same cause as B3, but B3 was reported as a refusal. | 7476374 p2 t2: asked for a Volt Switch on the opposing Pelipper, answered `Raichu: Switch to Pelipper`, EV -51.1 against +92.9. Not seen at `c392d05`. | `commands/play.ts` |
| N4 | **A `sure knockout` range on a Focus Sash holder is not marked.** The Sash leaves 1 HP, the engine's average rounds to 100% and KO 0%, and the marking does not see a difference. | 77 lines on `main`. `c392d05` predates the later commit that names the cause; not rechecked after it. | `tools/cli/ranges.ts`, `differs` |
| N5 | **Trace's copied ability is credited as the Pokémon's own.** | 7402845 p1 t2: `Gardevoir is listed with Trace, not Lightning Rod`. Still at `c392d05`. | `tools/replay/parse.ts` |

## Known bugs, seen again

- **B1** (likely plays weighed as impossible): 84 real opponent moves at 0% and 13 under 1%, in 53 replays. Protect 24 times, Tailwind 15.
- **B2, B7** (Knock Off knockout, Hospitality): gone at `c392d05` on these logs.
- **B3** (`what if` refusals): 221 refusals and 7 illegal readings on `main`, none at `c392d05`.
- **B12** and the design questions of the first report also recur.

## Not explained yet

- `the evidence contradicts every candidate for X`: 14 turns, on Basculegion, Heatran, Golurk and others.
- Three range lines that disagree with the engine and are not Focus Sash: 7410756 p1 t8, 7441101 p1 t3, 7466344 p2 t3.
- Surprise knockouts (8 at 0%) and two of the missed ones (4 at 100%) were not checked one by one.
- Refused real plays besides N1: Expanding Force aimed at one target, Shadow Sneak or Screech on a partner. Attacking a partner is a documented limit.

## Not supported, now seen in replays

Illusion (7465204 stops at turn 3), accuracy drops, Flash Fire's boost, `-mustrecharge`, `-singlemove`.

## Harness faults fixed in this round

- `--fetch` did not see logs in earlier batch folders, so 12 of the first 20 were fetched again. They were replaced before the run.
- The range check counted lines that the CLI already marks "range is before other effects".
