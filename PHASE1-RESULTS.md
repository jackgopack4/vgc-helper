# Phase 1 replay evaluation

## Baseline (run `baseline-2026-12-31`)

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
