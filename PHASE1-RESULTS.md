# Phase 1 replay evaluation

## Summary

Current numbers: run `fixed-m1pro`, 50 replays, 100 sides, 95% intervals. The winning player's turns are the headline.

- Fully observed turns: top-1 17.6% [13.6%, 22.1%] (51/289), top-3 37.4% [31.8%, 42.9%] (108/289).
- Weak: the fitted defaults moved top-1 from 19.7% to 17.6% and top-3 from 37.0% to 37.4%, with overlapping intervals.
- Weak: the preview ranking predicts the real lead pair no better than a uniform guess (log-likelihood -2.70 against -2.708).
- Opponent levels, mean log-likelihood and top-1: beginner -3.119 and 14.0%, intermediate -2.986 and 16.3%. Mean final posterior 0.20 and 0.80.
- Defaults changed: beginner temperature 25 to 50, intermediate 12 to 40, prior 0.4 / 0.4 / 0.2 to 0.16 / 0.64 / 0.2.
- `advanced`: a design is needed. Threatened mons switch more than the engine expects (+0.071 [+0.030, +0.112]; seen again on 82 fresh replays). Not implemented; its first stage is built, fitted and left off.
- Top limits by share of turns that are close calls with the limit in play (upper bounds): later-hit Defense drops 26.4%, unknown replacement 11.7%, pivot order 11.7%.
- Cold `advise` on an Apple M1 Pro: 86 ms median, 464 ms maximum, 29 of 720 turns over 250 ms.
- These results describe Showdown play, with guessed stat points for "me".

## Baseline before the fitted defaults (run `baseline-2026-12-31`)

This is the engine before S7f changed the level temperatures and prior. For the current numbers see "Baseline after the change".

50 replays, 100 sides. Machine: Apple M4 Max, Node 24.14.1. Stat points for "me" are guessed. Intervals are 95% seeded bootstrap over replays.

### Turn agreement

| side | turns | top-1 | top-3 |
| --- | --- | --- | --- |
| winner | full | 19.7% [15.4%, 24.6%] (57/289) | 37.0% [31.7%, 42.2%] (107/289) |
| winner | partial | 36.1% [24.6%, 49.0%] (22/61) | 63.9% [50.9%, 77.0%] (39/61) |
| loser | full | 20.9% [15.2%, 26.7%] (52/249) | 39.4% [32.0%, 46.2%] (98/249) |
| loser | partial | 42.3% [31.1%, 52.6%] (30/71) | 60.6% [49.4%, 71.2%] (43/71) |

The winner's fully observed turns are the headline. A partly observed turn matches any action in the hidden slot, so its rate is high by construction.

| side | turn counts |
| --- | --- |
| winner | full 289, none 10, partial 61, skipped:no-action 10, unmatched:illegal-in-engine 1, unmatched:pruned 1 |
| loser | full 249, none 40, partial 71, skipped:no-action 40, unmatched:pruned 1 |

### Preview

| measure | value |
| --- | --- |
| revealed bring held by the top option (mean) | 73.2% |
| exact bring of four, fully revealed sides | 18.1% [10.8%, 26.5%] (15/83) |
| real lead pair is top 1 | 8.0% [3.0%, 13.0%] (8/100) |
| real lead pair is in the top 3 | 14.0% [8.0%, 21.0%] (14/100) |

### Opponent levels

| level | turns | mean log-likelihood | top-1 | mean final posterior |
| --- | --- | --- | --- | --- |
| beginner | 665 | -3.181 | 14.0% | 0.432 |
| intermediate | 665 | -3.102 | 16.2% | 0.568 |

### Cost and robustness

| measure | value |
| --- | --- |
| advise time, cold (median / max) | 64 ms / 340 ms |
| damage calcs (median / max) | 111 / 624 |
| truncated searches | 0 |
| turns whose top-1 is a double Protect | 5.0% |
| top-1 change with archetype stat points | 15.3% (11/72, 5 replays) |
| replays left out of the fit (>5% unreliable turns) | none |
| fold errors | none |

### Warnings

| code | count |
| --- | --- |
| fold:InferenceContradiction | 4 |
| fold:ObservedActionUnmodeled | 9 |
| parser:UnknownLine | 3 |
| parser:UnmodeledVolatile | 2 |

### Per replay (fully observed turns)

| replay | side | result | turns | full | top-1 | top-3 | fold warnings |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2736801094 | p1 | lost | 10 | 8 | 0 | 1 |  |
| 2736801094 | p2 | won | 10 | 9 | 1 | 5 | ObservedActionUnmodeled 1 |
| 2736801428 | p1 | lost | 8 | 7 | 3 | 5 |  |
| 2736801428 | p2 | won | 8 | 5 | 0 | 3 |  |
| 2736802725 | p1 | lost | 6 | 5 | 0 | 3 |  |
| 2736802725 | p2 | won | 6 | 4 | 2 | 2 |  |
| 2736802994 | p1 | won | 7 | 7 | 4 | 4 |  |
| 2736802994 | p2 | lost | 7 | 6 | 0 | 1 | InferenceContradiction 1 |
| 2736803956 | p1 | lost | 5 | 2 | 0 | 0 |  |
| 2736803956 | p2 | won | 5 | 4 | 2 | 2 |  |
| 2736804664 | p1 | won | 7 | 5 | 3 | 3 |  |
| 2736804664 | p2 | lost | 7 | 5 | 0 | 0 |  |
| 2736805115 | p1 | lost | 3 | 1 | 1 | 1 |  |
| 2736805115 | p2 | won | 3 | 3 | 0 | 1 |  |
| 2736805568 | p1 | lost | 9 | 5 | 1 | 2 |  |
| 2736805568 | p2 | won | 9 | 7 | 3 | 3 |  |
| 2736806628 | p1 | lost | 8 | 7 | 2 | 3 |  |
| 2736806628 | p2 | won | 8 | 8 | 2 | 4 |  |
| 2736807709 | p1 | lost | 7 | 5 | 0 | 1 |  |
| 2736807709 | p2 | won | 7 | 7 | 1 | 3 |  |
| 2736807740 | p1 | lost | 3 | 3 | 0 | 2 |  |
| 2736807740 | p2 | won | 3 | 2 | 0 | 2 |  |
| 2736808922 | p1 | lost | 7 | 4 | 0 | 0 |  |
| 2736808922 | p2 | won | 7 | 6 | 1 | 2 |  |
| 2736809190 | p1 | lost | 8 | 7 | 0 | 1 |  |
| 2736809190 | p2 | won | 8 | 4 | 0 | 0 |  |
| 2736809336 | p1 | lost | 6 | 3 | 1 | 1 |  |
| 2736809336 | p2 | won | 6 | 5 | 0 | 2 |  |
| 2736810540 | p1 | won | 3 | 3 | 0 | 1 |  |
| 2736810540 | p2 | lost | 3 | 1 | 0 | 0 |  |
| 2736813206 | p1 | won | 6 | 4 | 1 | 2 |  |
| 2736813206 | p2 | lost | 6 | 4 | 1 | 1 |  |
| 2736814864 | p1 | won | 6 | 5 | 2 | 2 |  |
| 2736814864 | p2 | lost | 6 | 3 | 0 | 0 | InferenceContradiction 1 |
| 2736815677 | p1 | won | 7 | 6 | 1 | 3 |  |
| 2736815677 | p2 | lost | 7 | 3 | 0 | 1 |  |
| 2736816123 | p1 | lost | 2 | 0 | 0 | 0 |  |
| 2736816123 | p2 | won | 2 | 1 | 0 | 0 |  |
| 2736817473 | p1 | won | 12 | 11 | 3 | 6 |  |
| 2736817473 | p2 | lost | 12 | 11 | 4 | 4 |  |
| 2736818145 | p1 | won | 1 | 1 | 0 | 0 |  |
| 2736818145 | p2 | lost | 1 | 1 | 0 | 0 |  |
| 2736819071 | p1 | won | 11 | 10 | 1 | 2 | ObservedActionUnmodeled 1 |
| 2736819071 | p2 | lost | 11 | 9 | 1 | 4 | ObservedActionUnmodeled 2 |
| 2736819374 | p1 | won | 10 | 7 | 2 | 3 |  |
| 2736819374 | p2 | lost | 10 | 6 | 2 | 2 |  |
| 2736819475 | p1 | lost | 2 | 0 | 0 | 0 |  |
| 2736819475 | p2 | won | 2 | 2 | 0 | 0 |  |
| 2736819525 | p1 | lost | 9 | 5 | 1 | 1 |  |
| 2736819525 | p2 | won | 9 | 8 | 0 | 1 |  |
| 2736819759 | p1 | lost | 6 | 5 | 1 | 1 |  |
| 2736819759 | p2 | won | 6 | 4 | 0 | 0 | InferenceContradiction 1 |
| 2736820305 | p1 | won | 11 | 5 | 0 | 0 |  |
| 2736820305 | p2 | lost | 11 | 9 | 4 | 6 |  |
| 2736822535 | p1 | won | 10 | 8 | 1 | 3 |  |
| 2736822535 | p2 | lost | 10 | 8 | 4 | 4 | ObservedActionUnmodeled 3 |
| 2736822627 | p1 | lost | 5 | 1 | 0 | 0 |  |
| 2736822627 | p2 | won | 5 | 5 | 1 | 2 |  |
| 2736823541 | p1 | won | 7 | 4 | 1 | 2 |  |
| 2736823541 | p2 | lost | 7 | 6 | 4 | 5 |  |
| 2736825233 | p1 | won | 10 | 10 | 2 | 4 |  |
| 2736825233 | p2 | lost | 10 | 9 | 1 | 4 |  |
| 2736825659 | p1 | lost | 9 | 9 | 2 | 7 |  |
| 2736825659 | p2 | won | 9 | 8 | 2 | 2 |  |
| 2736826554 | p1 | won | 5 | 5 | 1 | 1 |  |
| 2736826554 | p2 | lost | 5 | 2 | 1 | 1 | InferenceContradiction 1 |
| 2736826645 | p1 | lost | 6 | 3 | 1 | 2 |  |
| 2736826645 | p2 | won | 6 | 5 | 1 | 3 |  |
| 2736826998 | p1 | won | 8 | 4 | 3 | 3 |  |
| 2736826998 | p2 | lost | 8 | 6 | 1 | 3 |  |
| 2736827105 | p1 | won | 11 | 10 | 0 | 2 |  |
| 2736827105 | p2 | lost | 11 | 4 | 0 | 1 |  |
| 2736827581 | p1 | won | 9 | 8 | 2 | 3 |  |
| 2736827581 | p2 | lost | 9 | 4 | 2 | 2 |  |
| 2736827708 | p1 | lost | 7 | 6 | 2 | 3 |  |
| 2736827708 | p2 | won | 7 | 4 | 0 | 0 |  |
| 2736828013 | p1 | won | 6 | 3 | 0 | 1 |  |
| 2736828013 | p2 | lost | 6 | 4 | 0 | 0 |  |
| 2736829082 | p1 | won | 7 | 5 | 3 | 3 |  |
| 2736829082 | p2 | lost | 7 | 2 | 0 | 1 |  |
| 2736829457 | p1 | lost | 7 | 3 | 0 | 0 | ObservedActionUnmodeled 1 |
| 2736829457 | p2 | won | 7 | 6 | 1 | 3 |  |
| 2736830140 | p1 | won | 10 | 7 | 1 | 1 |  |
| 2736830140 | p2 | lost | 10 | 9 | 4 | 6 |  |
| 2736830238 | p1 | lost | 12 | 9 | 1 | 5 |  |
| 2736830238 | p2 | won | 12 | 11 | 2 | 5 | ObservedActionUnmodeled 1 |
| 2736830763 | p1 | won | 6 | 6 | 0 | 0 |  |
| 2736830763 | p2 | lost | 6 | 4 | 0 | 1 |  |
| 2736831439 | p1 | lost | 7 | 5 | 0 | 1 |  |
| 2736831439 | p2 | won | 7 | 6 | 1 | 1 |  |
| 2736831954 | p1 | won | 5 | 4 | 1 | 1 |  |
| 2736831954 | p2 | lost | 5 | 4 | 0 | 1 |  |
| 2736832196 | p1 | won | 10 | 9 | 2 | 5 |  |
| 2736832196 | p2 | lost | 10 | 7 | 1 | 2 |  |
| 2736832900 | p1 | won | 8 | 5 | 0 | 0 |  |
| 2736832900 | p2 | lost | 8 | 6 | 3 | 4 |  |
| 2736833077 | p1 | lost | 5 | 4 | 1 | 1 |  |
| 2736833077 | p2 | won | 5 | 4 | 0 | 2 |  |
| 2736835399 | p1 | lost | 10 | 9 | 2 | 3 |  |
| 2736835399 | p2 | won | 10 | 9 | 3 | 4 |  |

## Limit ranking (S6b)

Run `base-m1pro`: 720 advised turns, both sides; 272 are close calls (top-2 EV gap under 5).
Exposure counts a turn where the limited move is in a legal action of either side or was observed, or (for items and abilities)
a holder is on the field. **This is an upper bound on how often a limit could change the top choice, not a measured top-1 change.**
Intervals are 95% seeded bootstrap over replays.

| limit | turns exposed | close-call turns | share of all turns | close-call share of all turns | verdict |
| --- | --- | --- | --- | --- | --- |
| lim:secondary-def-drop | 492 | 190 | 68.3% [58.3%, 78.0%] | 26.4% [21.2%, 31.4%] | follow-up |
| lim:unknown-replacement | 228 | 84 | 31.7% [21.2%, 42.9%] | 11.7% [7.0%, 16.9%] | follow-up |
| pivot-order-50-50 | 228 | 84 | 31.7% [21.2%, 42.9%] | 11.7% [7.0%, 16.9%] | follow-up |
| sash-two-hits | 234 | 77 | 32.5% [23.8%, 41.9%] | 10.7% [7.0%, 15.1%] | follow-up |
| lim:encore-effect | 140 | 59 | 19.4% [10.2%, 29.7%] | 8.2% [3.8%, 13.5%] | follow-up |
| ally-switch | 98 | 42 | 13.6% [5.4%, 22.2%] | 5.8% [1.9%, 10.0%] | follow-up |
| lim:speed-drop-order | 94 | 34 | 13.1% [6.7%, 20.6%] | 4.7% [2.2%, 7.8%] | follow-up |
| imprison-perish-trap | 70 | 33 | 9.7% [3.1%, 17.9%] | 4.6% [1.5%, 8.3%] | follow-up |
| flat-screen-value | 46 | 16 | 6.4% [2.1%, 12.1%] | 2.2% [0.7%, 4.4%] | listed |
| lim:status-this-turn | 49 | 13 | 6.8% [1.9%, 13.1%] | 1.8% [0.5%, 3.5%] | listed |
| lim:knock-off-later-hit | 52 | 12 | 7.2% [1.1%, 15.7%] | 1.7% [0.0%, 4.1%] | listed |
| substitute | 28 | 12 | 3.9% [0.3%, 8.6%] | 1.7% [0.3%, 3.6%] | listed |
| lim:yawn-flat | 22 | 10 | 3.1% [0.0%, 7.7%] | 1.4% [0.0%, 3.6%] | listed |
| lim:ancient-power-boost | 16 | 9 | 2.2% [0.0%, 5.1%] | 1.3% [0.0%, 2.9%] | listed |
| random-bench-and-eject | 18 | 7 | 2.5% [0.0%, 6.9%] | 1.0% [0.0%, 2.6%] | stays open |
| sash-after-knock-off | 14 | 4 | 1.9% [0.0%, 5.4%] | 0.6% [0.0%, 1.6%] | stays open |
| lim:screen-breaker-later | 12 | 3 | 1.7% [0.0%, 4.4%] | 0.4% [0.0%, 1.2%] | stays open |
| long-term-weather-terrain | 6 | 1 | 0.8% [0.0%, 2.6%] | 0.1% [0.0%, 0.4%] | stays open |
| air-balloon-pop | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| charge-boost | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| damp | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| evasion-moves | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| final-gambit-and-counters | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| healing-wish | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| toxic-corrosion | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |
| trace-doodle | 0 | 0 | 0.0% [0.0%, 0.0%] | 0.0% [0.0%, 0.0%] | stays open |

### Follow-up items (close-call share above 3%)

**`lim:secondary-def-drop` (26.4%).** Give a landed Defense or Special Defense drop to the hits that come after it in the same turn. `resolvePair` already mixes a status that lands early into the slower actor's damage; do the same for a drop: for each later hit on the target of the same category, take a second calc with the target's stage lowered and mix it by P(the dropper moves first) × P(lands) × chance. The secondaries involved are mostly 10–20% (Liquidation 20%, Shadow Ball and Flash Cannon 20% and 10%, Psychic and Earth Power 10%), so the change in value per turn is small and this exposure overstates it by the most. Measure the top-1 change on the replays before keeping the extra calc.

**`lim:unknown-replacement` (11.7%).** When a foe pivots, read the replacement as a mix over its unseen or benched mons instead of an unknown mon, weighted as the opponent policy weights a switch. Run the later hits against each (at most `maxUnknownBench`), so bench items, abilities and Focus Sash are seen. This costs one extra calc per later hit per bench mon.

**`pivot-order-50-50` (11.7%).** The exposed turns are the same as for `lim:unknown-replacement`, because the tool counts both by the pivot moves. It matters only when both mons of one side act around a pivot, which is rarer than this figure. Proposed fix: order the two by the same speed probability the resolver uses across sides, in place of the 50/50 split.

**`sash-two-hits` (10.7%).** `resolvePair` applies Focus Sash and Sturdy only when a single one-hit move can reach the mon. With two attackers on a full-HP holder, the first hit that lands cannot faint it. Proposed fix: with probability `sashP`, set the KO chance to P(two hits land) × P(the second faints a 1 HP mon), and keep the present formula for the rest. No extra calc is needed. The exposure is any Focus Sash on the field, so the true share of double hits on the holder is lower.

**`lim:encore-effect` (8.2%).** When Encore lands first and the repeated move is a Protect-family move that succeeds, block the later single-target and spread hits on that mon in the main resolve, not only in the extra run with the other actors passing. Resolve the two branches (Encore first or not) as separate pairs and mix them; this also reads the order against the other actors.

**`ally-switch` (5.8%).** The C12 list names Ally Switch without saying what is missing, and the registry now calls it `handled` (`moves.ts`, resolver `viaAllySwitch`). Proposed action: review it against `data/moves.ts`, then either write the remaining limit in the registry with a `lim:` test or drop it from the open list. No resolver change is proposed until then.

**`lim:speed-drop-order` (4.7%).** The Champions mod re-sorts after each action, so a Speed drop or paralysis that lands early can move a later actor. Proposed fix: let `outspeedProb` take a stage or status override, and for actors behind a Speed dropper mix the order with and without the drop by P(it lands first). The same override closes the paralysis half of `lim:status-this-turn`.

**`imprison-perish-trap` (4.6%).** Imprison is modelled. The open part is that Perish Song counts only Shadow Tag and an empty bench as trapped. Proposed fix: also read Arena Trap (grounded mons) and Magnet Pull (Steel types) in the trapped test. Most exposed turns have neither ability, so the real share is far lower than this figure.

Rebuild: `npx tsx tools/cli/limit-rank.ts --eval tools/cli/out/eval-<id>.json`.

## S7 weight fit

Objective: log-likelihood of the real joint under softmax(EV / τ) over `ranked`, maximized on the fit split (32 replays, both sides); 18 replays are held out. A partial turn counts every joint it matches. Top-1 and top-3 are over fully observed turns. The winner side is the headline.

### Group 1: linear value weights (`npx tsx tools/fit/group1.ts`)

Cache of run `base-m1pro`, 667 turns (both sides); left out: 3 unmatched, 50 with no observed action.
Machine: Apple M1 Pro. Load 2.2 s; one rescore pass 0.55 s; search 31 s (2 sweeps).

| parameter | default | fitted | grid |
| --- | --- | --- | --- |
| ko | 40 | 57 | 10, 20, 28, 40, 57, 80, 120 |
| stage (scale on the per-stat weights) | 1 | 3 | 0, 0.25, 0.5, 1, 1.5, 2, 3, 4.5, 6, 9 |
| tailwind | 12 | 96 | 3, 6, 12, 24, 48, 96, 192 |
| trickRoom | 15 | 30 | 4, 7.5, 15, 30, 60 |
| status | 1 | 0.5 | 0, 0.25, 0.5, 1, 2, 4 |
| τ (fitted on the fit split) | 44.8 | 50.2 | 41 values, 2 to 200 |

Rescored (the joint set and the opponent mix are those of the default run):

| weights | split | side | turns | mean log-likelihood | top-1 | top-3 |
| --- | --- | --- | --- | --- | --- | --- |
| default | fit | winner | 206 | -2.8471 | 21.8% | 38.2% |
| default | fit | loser | 186 | -2.9925 | 19.3% | 34.7% |
| default | held | winner | 142 | -3.0752 | 17.2% | 36.1% |
| default | held | loser | 133 | -2.6591 | 23.5% | 46.9% |
| fitted | fit | winner | 206 | -2.8191 | 21.2% | 39.4% |
| fitted | fit | loser | 186 | -2.9785 | 20.0% | 36.0% |
| fitted | held | winner | 142 | -3.1208 | 18.0% | 34.4% |
| fitted | held | loser | 133 | -2.6444 | 23.5% | 42.9% |

| held-out side | change in mean log-likelihood [95% bootstrap over replays] |
| --- | --- |
| winner | -0.0456 [-0.1798, +0.0709] |
| loser | +0.0147 [-0.0841, +0.0985] |
| both | -0.0164 [-0.1139, +0.0650] |

| parameter | value: fit mean log-likelihood |
| --- | --- |
| ko | 10: -2.9345, 20: -2.9151, 28: -2.9045, 40: -2.8968, 57: -2.8947, 80: -2.9006, 120: -2.9183 |
| stage | 0: -2.9104, 0.25: -2.9076, 0.5: -2.9051, 1: -2.9008, 1.5: -2.8976, 2: -2.8955, 3: -2.8947, 4.5: -2.9023, 6: -2.9205, 9: -2.9781 |
| tailwind | 3: -2.9076, 6: -2.9066, 12: -2.9048, 24: -2.9015, 48: -2.8963, 96: -2.8947, 192: -2.9235 |
| trickRoom | 4: -2.9042, 7.5: -2.9022, 15: -2.8985, 30: -2.8947, 60: -2.9037 |
| status | 0: -2.8990, 0.25: -2.8964, 0.5: -2.8947, 1: -2.8949, 2: -2.9134, 4: -2.9893 |

Full `advise` run on the held-out split with the fitted weights (35 s on Apple M1 Pro), next to the rescore prediction. τ is the fit-split τ.
Left out of the full run: 1 unmatched, 12 with no observed action.

| weights | split | side | turns | mean log-likelihood | top-1 | top-3 |
| --- | --- | --- | --- | --- | --- | --- |
| rescore prediction | held | winner | 142 | -3.1208 | 18.0% | 34.4% |
| rescore prediction | held | loser | 133 | -2.6444 | 23.5% | 42.9% |
| full run | held | winner | 142 | -3.1270 | 16.4% | 33.6% |
| full run | held | loser | 133 | -2.6541 | 22.4% | 42.9% |

Full run against the default on the same turns: -0.0243 [-0.1252, +0.0637] (both sides), -0.0518 [-0.2004, +0.0784] (winner).

Result: the fit-split likelihood improves but the held-out winner-side likelihood and top-3 drop, so no group 1 default changes. `stage` and `tailwind` optima are far from the defaults on a flat objective (see the last table).

### Group 2: level temperatures and prior (`npx tsx tools/fit/group2.ts`)

Objective: log-likelihood of the opponent's real action, each turn predicted with the posterior from the turns before it. The fit is a full grid over the three parameters.

665 opponent turns with evidence (both sides). Machine: Apple M1 Pro. One observe pass 2.8 s; 9 passes for the temperature grid.

| parameter | default | fitted | grid |
| --- | --- | --- | --- |
| beginner temperature | 25 | 50 | 8, 12, 18, 25, 36, 50, 75, 110, 160 |
| intermediate temperature | 12 | 40 | 4, 6, 9, 12, 18, 27, 40, 60, 90 |
| prior ratio beginner:intermediate | 1 | 0.25 | 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8 |

Fit objective (mean log-likelihood of the posterior-weighted mixture): default -3.1109, fitted -3.0246.

| weights | split | side | turns | beginner LL | beginner top-1 | intermediate LL | intermediate top-1 | mixture LL |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| default | fit | winner | 187 | -3.3687 | 10.2% | -3.3363 | 11.2% | -3.2307 |
| default | fit | loser | 206 | -3.0915 | 18.4% | -3.0830 | 18.9% | -3.0022 |
| default | held | winner | 131 | -3.1766 | 9.2% | -2.9739 | 17.6% | -2.9875 |
| default | held | loser | 141 | -3.0649 | 17.0% | -2.9388 | 17.7% | -2.9335 |
| fitted | fit | winner | 187 | -3.2741 | 10.2% | -3.1456 | 11.8% | -3.1349 |
| fitted | fit | loser | 206 | -3.0416 | 18.4% | -2.9316 | 19.9% | -2.9245 |
| fitted | held | winner | 131 | -3.0944 | 9.2% | -2.8246 | 18.3% | -2.8372 |
| fitted | held | loser | 141 | -3.0615 | 17.0% | -3.0048 | 16.3% | -2.9901 |

| held-out side | change in mixture log-likelihood [95% bootstrap over replays] |
| --- | --- |
| winner | +0.1503 [+0.0681, +0.2333] |
| loser | -0.0566 [-0.1369, +0.0280] |
| both | +0.0431 [-0.0101, +0.0951] |

Mean final posterior (beginner / intermediate): default 0.432 / 0.568, fitted 0.197 / 0.803.

#### Joint-term ablation (correction 15)

Each term set to 0 one at a time at the default temperatures; the change is that level's own likelihood and top-1, both sides.

| level | term | default weight | split | change in log-likelihood | change in top-1 |
| --- | --- | --- | --- | --- | --- |
| beginner | focusFire | 0 | all | already 0: no change |  |
| beginner | overkill | 0 | all | already 0: no change |  |
| beginner | doubleProtect | 0 | all | already 0: no change |  |
| intermediate | focusFire | 15 | fit | -0.0056 [-0.0237, +0.0109] | -0.3 points |
| intermediate | focusFire | 15 | held | +0.0134 [-0.0120, +0.0373] | +0.7 points |
| intermediate | overkill | 10 | fit | -0.0361 [-0.0521, -0.0199] | +0.3 points |
| intermediate | overkill | 10 | held | -0.0602 [-0.0818, -0.0346] | -0.7 points |
| intermediate | doubleProtect | 20 | fit | +0.0112 [-0.0027, +0.0254] | +0.3 points |
| intermediate | doubleProtect | 20 | held | +0.0104 [-0.0099, +0.0346] | -0.4 points |

### Group 3: hazard, item and status weights (`npx tsx tools/fit/group3.ts`, after group 1)

Machine: Apple M1 Pro. One full pass over the fit split (cold, one process): 47 s. Exposure, search and checks: 144 distinct trials on 6 worker processes, 1597 s. 3 sweeps. Rerun on the default linear weights: 235 s.

| parameter | exposure (fit turns where it changes any EV) | default | fitted | grid |
| --- | --- | --- | --- | --- |
| itemLoss | 6.4% | 8 | 0 | 0, 2, 4, 8, 16, 32 |
| hazardEntries | 0.0% | 1 | needs more data | 0, 0.5, 1, 1.5, 2, 3 |
| sashBreak | 0.0% | 15 | needs more data | 0, 3.75, 7.5, 15, 30, 60 |
| hazardActive | 0.0% | 0.3 | needs more data | 0, 0.15, 0.3, 0.6, 1 |
| screen | 4.3% | 12 | 96 | 0, 3, 6, 12, 24, 48, 96, 192 |
| screenHorizon | 4.3% | 3 | 4 | 1, 2, 3, 4, 5 |
| delayed | 7.7% | 0.8 | 0.6 | 0, 0.4, 0.6, 0.8, 1 |
| choiceLock | 0.0% | 10 | needs more data | 0, 2.5, 5, 10, 20, 40 |
| perish | 4.6% | 60 | 60 | 0, 15, 30, 60, 90, 120 |
| perishSwitchCost | 8.9% | 10 | 5 | 0, 2.5, 5, 10, 20, 40 |
| confusion | 6.1% | 8 | 128 | 0, 2, 4, 8, 16, 32, 64, 128 |
| accDropEquiv | 0.8% | 0.75 | needs more data | 0, 0.25, 0.5, 0.75, 1, 1.5 |
| leechSeed | 1.3% | 14 | needs more data | 0, 3.5, 7, 14, 28, 56 |
| cure (scale on the per-status weights) | 79.1% | 1 | 3 | 0, 0.25, 0.5, 1, 2, 3, 4.5, 6, 9 |

| weights | split | side | turns | mean log-likelihood | top-1 | top-3 | τ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| group 3 defaults on group 1 weights | fit | winner | 206 | -2.8198 | 20.6% | 38.8% | 50.2 |
| group 3 defaults on group 1 weights | fit | loser | 186 | -2.9744 | 20.0% | 36.7% | 50.2 |
| group 3 defaults on group 1 weights | held | winner | 142 | -3.1270 | 16.4% | 33.6% | 50.2 |
| group 3 defaults on group 1 weights | held | loser | 133 | -2.6541 | 22.4% | 42.9% | 50.2 |
| group 3 fitted on group 1 weights | fit | winner | 206 | -2.8164 | 20.0% | 38.2% | 50.2 |
| group 3 fitted on group 1 weights | fit | loser | 186 | -2.9666 | 20.0% | 36.0% | 50.2 |
| group 3 fitted on group 1 weights | held | winner | 142 | -3.1147 | 15.6% | 33.6% | 50.2 |
| group 3 fitted on group 1 weights | held | loser | 133 | -2.6590 | 22.4% | 42.9% | 50.2 |
| all defaults | fit | winner | 206 | -2.8471 | 21.8% | 38.2% | 44.8 |
| all defaults | fit | loser | 186 | -2.9925 | 19.3% | 34.7% | 44.8 |
| all defaults | held | winner | 142 | -3.0752 | 17.2% | 36.1% | 44.8 |
| all defaults | held | loser | 133 | -2.6591 | 23.5% | 46.9% | 44.8 |
| group 3 fitted on default linear weights | fit | winner | 206 | -2.8412 | 21.8% | 38.2% | 44.8 |
| group 3 fitted on default linear weights | fit | loser | 186 | -2.9925 | 18.7% | 36.0% | 44.8 |
| group 3 fitted on default linear weights | held | winner | 142 | -3.0554 | 16.4% | 36.9% | 44.8 |
| group 3 fitted on default linear weights | held | loser | 133 | -2.6634 | 23.5% | 44.9% | 44.8 |

| held-out comparison | side | change in mean log-likelihood [95% bootstrap over replays] |
| --- | --- | --- |
| fitted vs default, on group 1 weights | winner | +0.0123 [-0.0002, +0.0331] |
| fitted vs default, on group 1 weights | loser | -0.0048 [-0.0206, +0.0039] |
| fitted vs default, on group 1 weights | both | +0.0040 [-0.0065, +0.0154] |
| fitted vs default, on default linear weights | winner | +0.0198 [+0.0011, +0.0456] |
| fitted vs default, on default linear weights | loser | -0.0043 [-0.0199, +0.0075] |
| fitted vs default, on default linear weights | both | +0.0081 [-0.0039, +0.0220] |

`itemGoneMin` set to 0 changes the top-1 of 1 of 392 fit turns on the group 1 weights and of 0 of 392 on the default weights.

Notes:

- No fixture turn offers a hazard or a Choice lock that changes an EV, so `hazardEntries`, `sashBreak`, `hazardActive` and `choiceLock` need more data.
- `confusion` is still rising at 128, the top of its grid: its optimum is not bracketed on the fit split, and the gain from 8 is under 0.001. Treat it as not identified.
- The fit-split gains are small (under 0.007 in mean log-likelihood for all of group 3 together).

### Group 4: preview weights (`npx tsx tools/fit/group4.ts`)

Objective: log-likelihood of the real lead pair under softmax(option score / τ) over every option (all bring-4s and lead pairs). The revealed bring is reported, not fitted. `coverage` is held at 1, because the term weights and τ are only fixed up to a common scale.

100 sides. Machine: Apple M1 Pro. One full pass (matrices and ranking) 3.4 s; search 26 s, 3 sweeps.

| parameter | default | fitted | grid |
| --- | --- | --- | --- |
| usageBlend | 0.5 | 0 | 0, 0.25, 0.5, 0.75, 1 |
| exposure | 0.8 | 0 | 0, 0.2, 0.4, 0.8, 1.6, 3.2 |
| speed | 0.4 | 3.2 | 0, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4, 12.8 |
| synergy | 0.4 | 0 | 0, 0.2, 0.4, 0.8, 1.6, 3.2 |
| megaClash | 0.5 | 0.5 | 0, 0.25, 0.5, 1, 2 |
| leadWeight | 1 | 1 | 0, 0.5, 1, 2, 4 |
| backWeight | 0.5 | 0.5 | 0, 0.25, 0.5, 1, 2 |
| τ (fitted on the fit split) | 1.00 | 1.00 | 61 values, 0.02 to 20 |

| weights | split | side | sides | lead-pair log-likelihood | lead top-1 | lead top-3 | revealed bring in top option |
| --- | --- | --- | --- | --- | --- | --- | --- |
| default | fit | winner | 32 | -2.6956 | 9.4% | 12.5% | 69.8% |
| default | fit | loser | 32 | -2.7104 | 6.3% | 12.5% | 72.4% |
| default | fit | both | 64 | -2.7030 | 7.8% | 12.5% | 71.1% |
| default | held | winner | 18 | -2.7145 | 11.1% | 22.2% | 77.3% |
| default | held | loser | 18 | -2.7061 | 5.6% | 11.1% | 76.4% |
| default | held | both | 36 | -2.7103 | 8.3% | 16.7% | 76.9% |
| fitted | fit | winner | 32 | -2.6822 | 12.5% | 12.5% | 73.4% |
| fitted | fit | loser | 32 | -2.5545 | 15.6% | 25.0% | 73.2% |
| fitted | fit | both | 64 | -2.6183 | 14.1% | 18.8% | 73.3% |
| fitted | held | winner | 18 | -2.5685 | 5.6% | 16.7% | 80.6% |
| fitted | held | loser | 18 | -2.6330 | 11.1% | 22.2% | 76.4% |
| fitted | held | both | 36 | -2.6007 | 8.3% | 19.4% | 78.5% |

| held-out side | change in lead-pair log-likelihood [95%] | change in bring overlap, points [95%] |
| --- | --- | --- |
| winner | +0.1460 [-0.0911, +0.3829] | +3.2 [-8.3, +14.4] |
| loser | +0.0731 [-0.1878, +0.3399] | +0.0 [-11.1, +9.7] |
| both | +0.1096 [-0.0367, +0.2560] | +1.6 [-5.6, +8.6] |

A uniform choice among the 15 lead pairs of six has log-likelihood -2.7081.

Result: held-out likelihood improves on both sides (each interval includes 0), but the winner side's held-out lead top-3 drops (4 of 18 to 3 of 18), so no preview default changes. The default preview ranking puts the real lead pair no better than a uniform guess.

## S7f: defaults changed (`npx tsx tools/fit/check.ts`)

Rule, fixed before the held-out numbers were read:

- One unit per default. The jointly fitted temperatures and prior are one unit, and so are `screen` with `screenHorizon`.
- A weight whose optimum is not bracketed on the fit split is not applied (`confusion`).
- A unit is applied when, on the held-out winner side, the log-likelihood it was fitted on improves and top-3 does not drop.
- The units that pass must also pass together.

Held-out split, full runs. Machine: Apple M1 Pro. 8 runs in 569 s. τ is fitted on the fit split for each.

| weights | side | turn log-likelihood | top-1 | top-3 | opponent log-likelihood |
| --- | --- | --- | --- | --- | --- |
| defaults | winner | -3.0752 | 17.2% | 36.1% | -2.9875 |
| defaults | loser | -2.6591 | 23.5% | 46.9% | -2.9335 |
| defaults | both | -2.8740 | 20.0% | 40.9% | -2.9595 |
| level temperatures and prior | winner | -3.0237 | 17.2% | 36.1% | -2.8372 |
| level temperatures and prior | loser | -2.6641 | 22.4% | 48.0% | -2.9901 |
| level temperatures and prior | both | -2.8498 | 19.5% | 41.4% | -2.9165 |
| itemLoss | winner | -3.0751 | 17.2% | 36.1% | -2.9875 |
| itemLoss | loser | -2.6600 | 23.5% | 46.9% | -2.9335 |
| itemLoss | both | -2.8743 | 20.0% | 40.9% | -2.9595 |
| screen and screenHorizon | winner | -3.0693 | 17.2% | 36.1% | -2.9875 |
| screen and screenHorizon | loser | -2.6667 | 23.5% | 46.9% | -2.9335 |
| screen and screenHorizon | both | -2.8746 | 20.0% | 40.9% | -2.9595 |
| delayed | winner | -3.0752 | 17.2% | 36.1% | -2.9875 |
| delayed | loser | -2.6591 | 23.5% | 46.9% | -2.9335 |
| delayed | both | -2.8740 | 20.0% | 40.9% | -2.9595 |
| perishSwitchCost | winner | -3.0752 | 17.2% | 36.1% | -2.9875 |
| perishSwitchCost | loser | -2.6591 | 23.5% | 46.9% | -2.9335 |
| perishSwitchCost | both | -2.8740 | 20.0% | 40.9% | -2.9595 |
| cure | winner | -3.0638 | 16.4% | 36.9% | -2.9875 |
| cure | loser | -2.6542 | 23.5% | 45.9% | -2.9335 |
| cure | both | -2.8657 | 19.5% | 40.9% | -2.9595 |
| together | winner | -3.0137 | 17.2% | 35.2% | -2.8372 |
| together | loser | -2.6586 | 22.4% | 45.9% | -2.9901 |
| together | both | -2.8420 | 19.5% | 40.0% | -2.9165 |

| weights against the defaults | side | change in turn log-likelihood [95%] | change in opponent log-likelihood [95%] |
| --- | --- | --- | --- |
| level temperatures and prior | winner | +0.0515 [+0.0085, +0.0893] | +0.1503 [+0.0681, +0.2333] |
| level temperatures and prior | loser | -0.0050 [-0.0424, +0.0361] | -0.0566 [-0.1369, +0.0280] |
| level temperatures and prior | both | +0.0242 [-0.0047, +0.0497] | +0.0431 [-0.0101, +0.0951] |
| itemLoss | winner | +0.0001 [-0.0004, +0.0007] | +0.0000 [+0.0000, +0.0000] |
| itemLoss | loser | -0.0008 [-0.0025, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| itemLoss | both | -0.0004 [-0.0013, +0.0003] | +0.0000 [+0.0000, +0.0000] |
| screen and screenHorizon | winner | +0.0059 [-0.0068, +0.0273] | +0.0000 [+0.0000, +0.0000] |
| screen and screenHorizon | loser | -0.0076 [-0.0262, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| screen and screenHorizon | both | -0.0006 [-0.0125, +0.0123] | +0.0000 [+0.0000, +0.0000] |
| delayed | winner | +0.0000 [+0.0000, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| delayed | loser | +0.0000 [+0.0000, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| delayed | both | +0.0000 [+0.0000, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| perishSwitchCost | winner | +0.0000 [+0.0000, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| perishSwitchCost | loser | +0.0000 [+0.0000, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| perishSwitchCost | both | +0.0000 [+0.0000, +0.0000] | +0.0000 [+0.0000, +0.0000] |
| cure | winner | +0.0114 [+0.0024, +0.0231] | +0.0000 [+0.0000, +0.0000] |
| cure | loser | +0.0050 [-0.0003, +0.0116] | +0.0000 [+0.0000, +0.0000] |
| cure | both | +0.0083 [+0.0037, +0.0139] | +0.0000 [+0.0000, +0.0000] |
| together | winner | +0.0615 [+0.0149, +0.1017] | +0.1503 [+0.0681, +0.2333] |
| together | loser | +0.0005 [-0.0396, +0.0463] | -0.0566 [-0.1369, +0.0280] |
| together | both | +0.0320 [+0.0022, +0.0585] | +0.0431 [-0.0101, +0.0951] |

Passing units: level temperatures and prior, itemLoss, screen and screenHorizon, cure. All four passed together (turn log-likelihood +0.0678 [+0.0210, +0.1123], top-3 36.1%), and were applied at first.

`itemLoss` and `screen`/`screenHorizon` were then held back by hand: both intervals include 0 and both changes are negative with the two sides pooled. The tables above are the rerun with `--hold`, on the old defaults.

`itemLoss` and `screen` out, the level temperatures, prior and `cure` together did not pass: the held-out winner side's turn (+0.0615) and opponent (+0.1503) log-likelihood improved, but turn top-3 fell from 36.1% to 35.2%. So `cure` was held back too.

**Applied: the level temperatures and prior only.** Their row above is the check for the applied set: held-out winner-side turn log-likelihood +0.0515 [+0.0085, +0.0893], opponent +0.1503 [+0.0681, +0.2333], top-3 36.1% before and after.

### Before and after

The interval is the held-out winner-side change for the unit alone, in the log-likelihood it was fitted on.

| default | before | after | held-out change [95%] | note |
| --- | --- | --- | --- | --- |
| `levels.beginner.temperature` | 25 | 50 | +0.1503 [+0.0681, +0.2333] (with the next two) | loser side -0.0566, interval includes 0 |
| `levels.intermediate.temperature` | 12 | 40 | as above | |
| `prior` (beginner / intermediate / advanced) | 0.4 / 0.4 / 0.2 | 0.16 / 0.64 / 0.2 | as above | in use 0.2 / 0.8 |

Not applied:

| value | fitted | why |
| --- | --- | --- |
| group 1: `ko` 40, `stage` x1, `tailwind` 12, `trickRoom` 15, `status` 1 | 57, x3, 96, 30, 0.5 | held-out winner-side likelihood and top-3 drop |
| `value.itemLoss` 8 | 0 | held back by hand: +0.0001 [-0.0004, +0.0007], negative with both sides pooled |
| `value.screen` 12, `value.screenHorizon` 3 | 96, 4 | held back by hand: +0.0059 [-0.0068, +0.0273], negative pooled, 4% of turns |
| `value.cure` 15/10/8/12/25/25 | 45/30/24/36/75/75 | held back by hand: passes alone (+0.0114), but with the temperatures and prior top-3 falls |
| `delayed` 0.8, `perishSwitchCost` 10 | 0.6, 5 | no held-out change |
| `confusion` 8 | 128 | not bracketed on the fit split |
| `perish` 60 | 60 | unchanged by the fit |
| `hazardEntries`, `sashBreak`, `hazardActive`, `choiceLock`, `accDropEquiv`, `leechSeed` | | need more data (under 2% of fit turns) |
| preview weights (`usageBlend` 0.5, `exposure` 0.8, `speed` 0.4, `synergy` 0.4) | 0, 0, 3.2, 0 | held-out winner-side lead top-3 drops |

One behaviour change to know about: at the fitted temperatures the opponent is predicted more evenly, so some switches that answered a likely move are no longer advised. In the `search.test.ts` S5 position (Kingambit at 10% facing Garchomp), switching to Charizard falls from 9.9 EV, close behind double Protect, to -1.7 in posterior mode. That test now pins the old temperature.

### Baseline after the change

Run `fitted3-m1pro`, Apple M1 Pro. The original run is the Baseline section above (run `baseline-2026-12-31`, Apple M4 Max); the same code on the Apple M1 Pro (run `base-m1pro`) reproduced its agreement numbers exactly.

| measure | original | after |
| --- | --- | --- |
| winner, full turns, top-1 | 19.7% [15.4, 24.6] (57/289) | 17.6% [13.6, 22.1] (51/289) |
| winner, full turns, top-3 | 37.0% [31.7, 42.2] (107/289) | 37.4% [31.8, 42.9] (108/289) |
| loser, full turns, top-1 | 20.9% (52/249) | 22.1% (55/249) |
| loser, full turns, top-3 | 39.4% (98/249) | 41.8% (104/249) |
| winner, partial turns, top-1 / top-3 | 36.1% / 63.9% | 39.3% / 62.3% |
| loser, partial turns, top-1 / top-3 | 42.3% / 60.6% | 32.4% / 53.5% |
| real lead pair top 1 / top 3 | 8.0% / 14.0% | 8.0% / 14.0% |
| level log-likelihood, beginner / intermediate | -3.181 / -3.102 | -3.122 / -2.986 |
| mean final posterior, beginner / intermediate | 0.432 / 0.568 | 0.197 / 0.803 |
| turns whose top-1 is a double Protect | 5.0% | 5.7% |
| top-1 change with archetype stat points | 15.3% (11/72) | 9.7% (7/72) |
| advise time, cold, median / max | 64 / 340 ms (Apple M4 Max); 95 / 642 ms (Apple M1 Pro) | 89 / 440 ms (Apple M1 Pro) |

## S7 extra measures (`npx tsx tools/fit/extras.ts`, on the new defaults)

Machine: Apple M1 Pro. 393 s. τ is fitted on the fit split for each row group.

`view: 'actual'` against `view: 'worst'`, turn advice:

| level | view | split | side | turns | turn log-likelihood | top-1 | top-3 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| posterior (overall) | worst | fit | winner | 206 | -2.8288 | 18.2% | 38.8% |
| posterior (overall) | worst | fit | loser | 186 | -2.9971 | 22.0% | 38.0% |
| posterior (overall) | worst | held | winner | 142 | -3.0237 | 17.2% | 36.1% |
| posterior (overall) | worst | held | loser | 133 | -2.6641 | 22.4% | 48.0% |
| posterior (overall) | actual | fit | winner | 206 | -2.8437 | 17.6% | 36.4% |
| posterior (overall) | actual | fit | loser | 186 | -3.0181 | 23.3% | 38.7% |
| posterior (overall) | actual | held | winner | 142 | -2.9971 | 16.4% | 36.9% |
| posterior (overall) | actual | held | loser | 133 | -2.6620 | 21.4% | 48.0% |
| beginner | worst | fit | winner | 206 | -2.8700 | 20.6% | 38.2% |
| beginner | worst | fit | loser | 186 | -3.0078 | 21.3% | 36.0% |
| beginner | worst | held | winner | 142 | -3.0108 | 19.7% | 35.2% |
| beginner | worst | held | loser | 133 | -2.6943 | 23.5% | 46.9% |
| beginner | actual | fit | winner | 206 | -2.8790 | 21.2% | 38.2% |
| beginner | actual | fit | loser | 186 | -3.0305 | 22.0% | 38.0% |
| beginner | actual | held | winner | 142 | -2.9791 | 18.9% | 36.1% |
| beginner | actual | held | loser | 133 | -2.7187 | 23.5% | 46.9% |
| intermediate | worst | fit | winner | 206 | -2.8437 | 18.2% | 38.8% |
| intermediate | worst | fit | loser | 186 | -3.0117 | 20.7% | 37.3% |
| intermediate | worst | held | winner | 142 | -3.0401 | 15.6% | 34.4% |
| intermediate | worst | held | loser | 133 | -2.6739 | 22.4% | 44.9% |
| intermediate | actual | fit | winner | 206 | -2.8599 | 17.6% | 35.8% |
| intermediate | actual | fit | loser | 186 | -3.0311 | 21.3% | 38.7% |
| intermediate | actual | held | winner | 142 | -3.0186 | 15.6% | 36.1% |
| intermediate | actual | held | loser | 133 | -2.6651 | 21.4% | 45.9% |

Opponent actions, both sides:

| view | level | split | log-likelihood | top-1 |
| --- | --- | --- | --- | --- |
| worst | beginner | fit | -3.1522 | 14.5% |
| worst | beginner | held | -3.0774 | 13.2% |
| worst | intermediate | fit | -3.0335 | 16.0% |
| worst | intermediate | held | -2.9180 | 17.3% |
| actual | beginner | fit | -3.1517 | 14.2% |
| actual | beginner | held | -3.0794 | 13.2% |
| actual | intermediate | fit | -3.0208 | 16.3% |
| actual | intermediate | held | -2.9154 | 18.4% |

Top-1 change with archetype stat points:

| weights | change |
| --- | --- |
| current defaults | 9.7% (7/72, 5 replays) |
| every fitted value of groups 1 to 3 | 6.9% (5/72, 5 replays) |

## S8: opponent switches and Protects (`npx tsx tools/fit/kinds.ts`)

**Verdict: a design for `advanced` is needed, because of switches.** When the opponent won, its threatened mons switched 7 points more often than the engine's own pattern allows for (timing contrast +0.071 [+0.030, +0.112]). Protect needs no design. The bars detect a doubling and can miss an effect of 1.5 times, and only one feature was tested.

50 replays, 100 sides, `observe` folds only, 3.0 s on an Apple M1 Pro. The bars are in `.claude/plans/m8-batch3.md` and were fixed before the first run. The headline group is the runs where "me" lost, so the opponent being predicted won. A mon is "threatened" when the best KO probability of my live actives' damaging moves on it is at least 0.5.

| finding (headline group, pooled) | switch | Protect |
| --- | --- | --- |
| list fault (over 10% of observed actions unlisted) | no: 0 of 69 | no: 0 of 80 |
| rate fault (at least 0.03, interval excluding 0) | **yes**: +0.084 [+0.054, +0.113], too rare | **yes**: -0.043 [-0.076, -0.010], too often |
| timing contrast | +0.071 [+0.030, +0.112] | -0.149 [-0.212, -0.086] |
| timing verdict | **design needed** | no design needed |

- The switch contrast appears where the opponent won, in both splits (fit +0.071, held out +0.068). Where the opponent lost it is +0.010 [-0.051, +0.063].
- The Protect contrast is below 0 with its whole interval: threatened mons do Protect more than others (20.3% against 14.0%), but the engine expects a far larger gap (34.9% against 9.4%).
- All 127 observed switches happened before any move of their turn, so none was forced by an item or a move.

### Observed slots

| group | switch | Protect | other move | total |
| --- | --- | --- | --- | --- |
| headline (opponent won) | 69 | 80 | 475 | 624 |
| other (opponent lost) | 58 | 97 | 384 | 539 |

The counts match the plan's table.

### Slots in each test

| group | kind | slots | events | unlisted / observed | option closed | left out |
| --- | --- | --- | --- | --- | --- | --- |
| headline (opponent won) | switch | 547 | 69 | 0 / 69 | 125 | hidden, did not faint 15 |
| headline (opponent won) | Protect | 533 | 80 | 0 / 80 | 134 | cant: frz 2, cant: slp 3, hidden, did not faint 15 |
| other (opponent lost) | switch | 437 | 58 | 0 / 58 | 211 | hidden, did not faint 2 |
| other (opponent lost) | Protect | 480 | 97 | 0 / 97 | 160 | cant: par 5, cant: slp 3, hidden, did not faint 2 |

"Option closed": the engine gave the action no chance (no bench, or no Protect) and the mon did not do it.

### Threatened against other slots

Protect counts only slots with no Protect the turn before. `q` is the forecast with the rate error taken out.

| group | kind | slots | real rate | engine mean P | mean q |
| --- | --- | --- | --- | --- | --- |
| headline (opponent won) | switch, threatened | 251 | 16.7% (42/251) | 4.3% | 12.9% |
| headline (opponent won) | switch, other | 296 | 9.1% (27/296) | 4.1% | 12.4% |
| headline (opponent won) | Protect, threatened | 207 | 20.3% (42/207) | 34.9% | 28.4% |
| headline (opponent won) | Protect, other | 250 | 14.0% (35/250) | 9.4% | 7.3% |
| other (opponent lost) | switch, threatened | 200 | 14.0% (28/200) | 4.3% | 13.5% |
| other (opponent lost) | switch, other | 237 | 12.7% (30/237) | 4.2% | 13.1% |
| other (opponent lost) | Protect, threatened | 191 | 26.2% (50/191) | 35.0% | 36.0% |
| other (opponent lost) | Protect, other | 202 | 18.3% (37/202) | 8.7% | 9.1% |

### Rate error and timing contrast

Rate error is the mean of outcome minus forecast. The timing contrast is the mean of outcome minus `q` on threatened slots, minus the same on the others. Each split fits its own shift for `q`. Intervals are 95%, from 2,000 resamples of whole replays.

| group | split | kind | rate error | timing contrast |
| --- | --- | --- | --- | --- |
| headline (opponent won) | pooled | switch | +0.084 [+0.054, +0.113] | +0.071 [+0.030, +0.112] |
| headline (opponent won) | pooled | Protect | -0.043 [-0.076, -0.010] | -0.149 [-0.212, -0.086] |
| headline (opponent won) | fit | switch | +0.098 [+0.059, +0.141] | +0.071 [+0.008, +0.128] |
| headline (opponent won) | fit | Protect | -0.035 [-0.077, +0.013] | -0.115 [-0.180, -0.051] |
| headline (opponent won) | held out | switch | +0.064 [+0.020, +0.106] | +0.068 [+0.006, +0.115] |
| headline (opponent won) | held out | Protect | -0.056 [-0.106, -0.002] | -0.197 [-0.320, -0.082] |
| other (opponent lost) | pooled | switch | +0.090 [+0.066, +0.116] | +0.010 [-0.051, +0.063] |
| other (opponent lost) | pooled | Protect | +0.010 [-0.029, +0.050] | -0.190 [-0.283, -0.103] |
| other (opponent lost) | fit | switch | +0.114 [+0.082, +0.147] | -0.014 [-0.099, +0.058] |
| other (opponent lost) | fit | Protect | -0.032 [-0.068, +0.010] | -0.158 [-0.281, -0.040] |
| other (opponent lost) | held out | switch | +0.053 [+0.018, +0.087] | +0.037 [-0.040, +0.122] |
| other (opponent lost) | held out | Protect | +0.060 [-0.005, +0.128] | -0.229 [-0.381, -0.098] |

### Level log-likelihood by kind of turn

| group | turns with | level | turns | mean joint log-likelihood |
| --- | --- | --- | --- | --- |
| headline (opponent won) | a switch | beginner | 67 | -4.605 |
| headline (opponent won) | a switch | intermediate | 67 | -4.214 |
| headline (opponent won) | a Protect, no switch | beginner | 51 | -3.525 |
| headline (opponent won) | a Protect, no switch | intermediate | 51 | -2.825 |
| headline (opponent won) | neither | beginner | 229 | -2.489 |
| headline (opponent won) | neither | intermediate | 229 | -2.625 |
| other (opponent lost) | a switch | beginner | 57 | -4.605 |
| other (opponent lost) | a switch | intermediate | 57 | -4.283 |
| other (opponent lost) | a Protect, no switch | beginner | 83 | -3.423 |
| other (opponent lost) | a Protect, no switch | intermediate | 83 | -2.596 |
| other (opponent lost) | neither | beginner | 178 | -2.646 |
| other (opponent lost) | neither | intermediate | 178 | -2.802 |

This is the contract's raw number. It does not decide: turns picked by their outcome score low for any forecast of a rare event, and `beginner` (`switchRate` 0) and `intermediate` (a flat 0.05) are low on switch turns by construction.

### Unlisted actions

None is a switch or a Protect, so no list fault. All 13 are other moves.

| replay | side | turn | mon | action | cause |
| --- | --- | --- | --- | --- | --- |
| gen9championsvgc2026regmdbo3-2736801094 | p2 | 3 | Farigiraf | Helping Hand | both teams have the target species, so the partner is read as my mon |
| gen9championsvgc2026regmdbo3-2736809190 | p1 | 8 | Tatsugiri-Droopy | Muddy Water | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736819071 | p1 | 7 | Excadrill | Rock Slide | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736819071 | p2 | 10 | Salamence | Hyper Voice | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736819071 | p2 | 10 | Excadrill | High Horsepower | a deliberate attack on its own partner, which is not enumerated |
| gen9championsvgc2026regmdbo3-2736819071 | p2 | 11 | Salamence | Hyper Voice | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736822535 | p2 | 7 | Excadrill | Rock Slide | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736822535 | p2 | 9 | Excadrill | Rock Slide | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736822535 | p2 | 9 | Tyranitar | Rock Slide | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736822535 | p2 | 10 | Tyranitar | Rock Slide | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736829457 | p1 | 5 | Froslass | Blizzard | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736830238 | p2 | 11 | Tyranitar | Rock Slide | a spread move; the log names one target, and the listed spread action does not match it |
| gen9championsvgc2026regmdbo3-2736830238 | p2 | 12 | Tyranitar | Rock Slide | a spread move; the log names one target, and the listed spread action does not match it |

## Final verification

Base `56842ed`. Machine: Apple M1 Pro, Node 25.9.0. Final run `final-m1pro` (`--no-cache`).

| check | result |
| --- | --- |
| `npm test`, more than 971 tests (this batch: more than 1178) | pass, 1194 tests in 108 files |
| `npm run typecheck`, `npm run lint` | clean |
| `npm run coverage:report` | 0 gate failures, no diff to `COVERAGE.md` |
| CLI walkthrough (`fixtures/cli/walkthrough.txt`, piped, three runs) | plays: 3 bring-4 options, advice for turns 1 to 6, one undo, only the four expected kinds of warning |
| each cold `advise` at 250 ms or less | **one of 18 over** on this machine (290 ms). The limit applies to an Apple M4 Max, which was not measured in this batch |
| `eval:replays` on 10 or more replays | 50 replays; every number except timings is identical to run `fitted3-m1pro` |
| a before-and-after row for each changed default | yes, under "Before and after" |
| no change under `packages/vgc-core/src` or `fixtures/replays` | yes, the diff from the base is empty |

Walkthrough advise times, cold, cli profile, Apple M1 Pro (load average 5 to 6 while they ran):

| run | turn 1 | turn 2 | turn 3 | turn 4 | turn 5 | turn 6 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 244 | 205 | 200 | 156 | **290** | 46 |
| 2 | 250 | 204 | 192 | 162 | 227 | 52 |
| 3 | 242 | 201 | 197 | 172 | 242 | 48 |

Final run: cold `advise` 88 ms median, 428 ms maximum, 29 of 720 turns (4.0%) over 250 ms; damage calcs 104 median, 681 maximum; no truncated search; no fold errors.

| warning | count |
| --- | --- |
| `fold:InferenceContradiction` | 4 |
| `fold:ObservedActionUnmodeled` | 9 |
| `parser:UnknownLine` | 3 |
| `parser:UnmodeledVolatile` | 2 |

S8 counts 13 unlisted actions against these 9 warnings. The other 4 are on a game's last turn, which has no `TurnEnded` and so raises no warning.

## After M8: two level-evidence fixes (run `fixed-m1pro`)

S8 found two cases where a real opponent action was read as unmodeled or wrong. Both are fixed:

- A spread move that reached one mon is logged with that target. It did not match the listed spread action.
- With the same species on both teams, a move on the partner was read as a move on the other side. `MoveUsed` now says so with `targetAlly`.

Apple M1 Pro, against run `final-m1pro`:

| measure | before | after |
| --- | --- | --- |
| turn agreement, every group | | identical |
| engine's first choice | | changed on 0 of 720 turns |
| `fold:ObservedActionUnmodeled` | 9 | 1 (a deliberate attack on a partner) |
| turns with level evidence | 665 | 670 |
| level log-likelihood, beginner / intermediate | -3.122 / -2.986 | -3.119 / -2.986 (not the same set of turns) |
| level top-1, beginner / intermediate | 14.0% / 16.5% | 14.0% / 16.3% |
| mean final posterior, beginner / intermediate | 0.197 / 0.803 | 0.197 / 0.803 |

The S8 verdict is unchanged. Its tables above are from before the fixes; rerun, they differ only in the unlisted actions (13 to 1) and in third decimals. The temperatures and prior were fitted before the fixes and were not fitted again.

## Switch threat term on fresh replays (`npx tsx tools/fit/switch.ts`)

**Not turned on.** It missed the rule fixed before the replays were fetched: the held-out gain over the same fit without the term is +0.0217 [-0.0021, +0.0397], and the interval must be above 0. The fitted values also lower agreement with real moves.

Replays: `fixtures/replays-fresh/`, 82 logs fetched on 2026-12-31 (57 fit, 25 held out), none among the 50. Median rating 1147, against 1201 for the 50. 10 have a player who is also in the 50. 366 s on an Apple M1 Pro.

### Values (`intermediate`)

|  | switchRate | switchThreat | protectBase | protectMax | protectThreat |
| --- | --- | --- | --- | --- | --- |
| defaults | 0.05 | 0 | 0.08 | 0.6 | 0.35 |
| fit without term | 0.16 | 0 | 0.16 | 0.3 | 0.2 |
| fit with term | 0.12 | 0.18 | 0.16 | 0.3 | 0.2 |

`switchThreat` (0.18) and `protectBase` (0.16) are at the top of the grid and `protectMax` (0.3) at the bottom, so the best values are not bracketed. The grid was not widened after the held-out numbers were read.

### Opponent log-likelihood

| values | split | turns | mean |
| --- | --- | --- | --- |
| defaults | fit | 728 | -2.9795 |
| defaults | held | 334 | -3.0783 |
| fit without term | fit | 728 | -2.9197 |
| fit without term | held | 334 | -3.0573 |
| fit with term | fit | 728 | -2.9069 |
| fit with term | held | 334 | -3.0356 |

| held-out change [95%] | group | mean |
| --- | --- | --- |
| fit with term minus fit without term | both | +0.0217 [-0.0021, +0.0397] |
| fit with term minus fit without term | headline | +0.0139 [-0.0124, +0.0387] |
| fit with term minus fit without term | other | +0.0299 [-0.0028, +0.0576] |
| fit with term minus defaults | both | +0.0427 [-0.0031, +0.0899] |
| fit with term minus defaults | headline | +0.0316 [-0.0206, +0.0846] |
| fit with term minus defaults | other | +0.0542 [-0.0199, +0.1298] |
| fit without term minus defaults | both | +0.0210 [-0.0184, +0.0618] |
| fit without term minus defaults | headline | +0.0177 [-0.0263, +0.0647] |
| fit without term minus defaults | other | +0.0243 [-0.0443, +0.0937] |

### What the values would do to the advice

Full turns, top-1 and top-3. "Changed" counts turns whose first choice differs from the defaults'.

| replays | values | winner top-1 | winner top-3 | loser top-1 | loser top-3 | changed |
| --- | --- | --- | --- | --- | --- | --- |
| 25 held out | defaults | 19.4% | 38.2% | 18.9% | 40.2% | 0 of 354 |
| 25 held out | fit without term | 18.1% | 36.1% | 21.3% | 38.6% | 50 of 354 |
| 25 held out | fit with term | 16.7% | 34.7% | 19.7% | 34.6% | 65 of 354 |
| the 50 | defaults | 17.6% | 37.4% | 22.1% | 41.8% | 0 of 720 |
| the 50 | fit without term | 17.6% | 36.3% | 20.9% | 41.8% | 125 of 720 |
| the 50 | fit with term | 19.0% | 35.6% | 20.5% | 39.0% | 165 of 720 |

### S8 again, on all 82 fresh replays at the defaults

Verdict there: design needed.

| group | kind | rate error | timing contrast |
| --- | --- | --- | --- |
| headline | switch | +0.0756 [+0.0558, +0.0957] | +0.0552 [+0.0108, +0.0988] |
| headline | protect | -0.0284 [-0.0546, +0.0014] | -0.1431 [-0.2102, -0.0698] |
| other | switch | +0.1074 [+0.0840, +0.1328] | +0.1068 [+0.0583, +0.1569] |
| other | protect | -0.0259 [-0.0599, +0.0065] | -0.1486 [-0.2102, -0.0852] |

The switch effect shows up again, so it is not a fluke of the first 50. It now appears in **both** groups, and more strongly where the opponent lost. S8's reading that only winners do it does not hold.

With the fitted values, on the 25 held-out replays, the switch contrast falls to -0.006 [-0.076, +0.065] (opponent won) and -0.042 [-0.123, +0.033] (opponent lost): the term accounts for the effect.

## Performance on Apple M4 Max (2026-12-31)

Code at `b3ac1d6`, Node 24.14.1. A virtual machine and Lens Studio were using CPU (load average 7 to 13), so times are probably a little high. No SPECS hardware was measured.

| check | result |
| --- | --- |
| CLI walkthrough, piped, `--cold`, three runs | advice for turns 1 to 6: 31 to 174 ms. All 18 at 250 ms or less |
| `eval:replays --no-cache` (run `final-m4max-nocache`) | cold `advise` 65 ms median, 310 ms maximum, 4 of 720 turns over 250 ms; damage calcs 104 median, 681 maximum; no truncated search; no fold errors |
| agreement, winner and loser, full turns | same as the current numbers (51/289, 108/289, 55/249, 104/249) |
| timing tests | pass; slowest cold call 214 ms (team of pivot moves); preview cold 103 ms median, 148 ms maximum |
| core bundle (`esbuild`, ES2021 IIFE) | 1967 KB, minified 1227 KB, gzip 295 KB |

The 250 ms walkthrough check that batch 3 skipped is now done. The walkthrough was not typed by hand.

### Cause of the slow turns

All 4 turns over 250 ms are turn 1. The cost is the search size (1704 to 2240 action pairs), not the damage calcs: a warm call is almost as slow as a cold one. About 45% of profiled time is in `turn/resolve.ts`.

The `tsx` dev runner adds time. The six turn-1 positions repeated 15 times each (median, cli profile, cold):

| build | 6 turns |
| --- | --- |
| `tsx` | 137 to 263 ms |
| `esbuild` bundle | 106 to 195 ms (device profile: 62 to 103 ms) |
| bundle, `node --jitless` | 609 to 1154 ms (device profile: 362 to 620 ms) |

Whether the SPECS runtime compiles JavaScript just in time is not known. Measure on the device.

## Stepped search, phase 1: unit costs (2026-12-31)

`createTurnJob` in `turn/job.ts`; `advise` is now that job run to the end. Measured with `npx tsx tools/stepped/units.ts`: the 160 decision states of the first 12 replays, device profile, first caps 60x2 with 120 pairs, calc cache cleared before each job. Node 25.9.0 `--jitless` on an Apple M1 Pro, load average 2.7. No SPECS hardware was measured.

| phase | units | p50 ms | p99 ms | max ms |
| --- | --- | --- | --- | --- |
| setup | 160 | 0.03 | 0.05 | 0.23 |
| policy | 4565 | 0.26 | 3.33 | 19.52 |
| joints | 2582 | 0.03 | 0.72 | 7.45 |
| firstPairs | 15229 | 0.70 | 2.93 | 12.29 |
| firstAnswer | 4613 | 0.00 | 2.01 | 9.65 |
| fullPairs | 49540 | 0.62 | 1.55 | 21.80 |
| fullAnswer | 4613 | 0.00 | 2.31 | 7.83 |
| Protect fails rule (counted as a pair unit) | 954 | 0.00 | 0.49 | 0.68 |

| all pairs together | units | p50 ms | p99 ms | max ms |
| --- | --- | --- | --- | --- |
| pair | 64769 | 0.63 | 1.87 | 21.80 |

"Done when" (plan step 1.6), for each phase other than the pairs: p99 at most 2 times the pair p99, and max at most the pair max. With the pair numbers of this run (p99 1.87 ms, max 21.8 ms) the limits are 3.74 and 21.8 ms, and **every phase is within both**. The Protect-fails rule runs a `resolvePair`, so it counts as a pair unit.

The plan gave the pair max as about 7 ms, from its own run. Against that figure, 10 of the units without pairs are over. These 10 were over it in all three runs that listed them, at the same positions:

| unit | ms | position |
| --- | --- | --- |
| policy: one table call (`DamageTable.opp`, several damage calcs) | 19.5, 10.6, 10.3, 9.8, 8.9, 7.7, 7.4 | replays 2736805115, 2736804664, 2736802725 |
| answer: Crit risk rule | 9.7, 7.8 | 2736802725 p2 t1, 2736803956 p1 t1 |
| joints: one table call | 7.5 | 2736805115 p2 t1 |

The largest is Sucker Punch from Kangaskhan-Mega into Archaludon: one call, 5 calcs, 18.8 ms on every repeat. Splitting by candidate and forme (plan step 1.6) would bring it to about 4 ms. It was not done: the plan leaves that to the device check.

By kind of unit, two are over 3.74 ms at p99: the Crit risk rule (4.59) and the ranking unit of an answer (3.93).

| unit (without the pairs) | units | p50 ms | p99 ms | max ms |
| --- | --- | --- | --- | --- |
| setup: setup | 160 | 0.03 | 0.05 | 0.23 |
| policy: list table calls | 320 | 0.10 | 0.20 | 0.27 |
| policy: table call | 3925 | 0.28 | 3.54 | 19.52 |
| policy: oppPolicy | 320 | 0.35 | 0.65 | 0.98 |
| joints: legalJoints | 160 | 0.13 | 0.27 | 0.35 |
| joints: list table calls | 160 | 0.05 | 0.09 | 0.10 |
| joints: table call | 1588 | 0.01 | 1.00 | 7.45 |
| joints: preScore x20 | 514 | 0.11 | 0.20 | 0.27 |
| joints: sort and pair plan | 160 | 0.31 | 0.67 | 0.72 |
| answer: rank | 320 | 0.61 | 3.93 | 4.25 |
| answer: parts | 954 | 0.03 | 0.08 | 0.56 |
| answer: rule: Wide Guard | 954 | 0.00 | 0.05 | 0.07 |
| answer: rule: Outsped if Scarf | 954 | 0.00 | 0.14 | 0.74 |
| answer: rule: Protect fails | 954 | 0.00 | 0.49 | 0.68 |
| answer: rule: Redirected | 954 | 0.01 | 0.03 | 0.09 |
| answer: rule: KO'd first | 954 | 0.00 | 0.02 | 0.66 |
| answer: rule: Fake Out blocked | 954 | 0.00 | 0.01 | 0.05 |
| answer: rule: Feint | 954 | 0.00 | 0.05 | 0.08 |
| answer: rule: Crit risk | 954 | 0.00 | 4.59 | 9.65 |
| answer: pick | 954 | 0.00 | 0.01 | 0.03 |
| answer: build | 320 | 0.01 | 0.08 | 0.13 |

### Time under `--jitless`

| | p50 ms | max ms |
| --- | --- | --- |
| to the first answer | 102 | 185 |
| to the full answer, one unit at a time | 281 | 762 |
| `advise` as a job, `step(Infinity)` | 277 | 752 |
| `advise` before the change | 279 | 749 |

The job adds no measurable cost. Mean per state: policy 15 ms, joint order 1.8 ms, first pairs 74 ms, full pairs 200 ms, each answer about 2 ms. So about 17 ms (policy and joint order, for the full caps) comes before the first pair.
