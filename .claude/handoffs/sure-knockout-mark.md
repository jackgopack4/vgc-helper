# Handoff: the mark on a sure knockout (2027-01-01)

Branch `sure-knockout-mark` from `main` at `65e55e0`. Commits `b88add1` (bug hunt check) and `414479c` (the mark). Plan: `.claude/plans/tasks/sure-knockout-mark.md`, bug N4.

## The rule

A target's lines are marked when any hit reads as a knockout of at least 50% and the engine's chance is more than 25 points below that chance times the move's accuracy. It is added to the old test on averages, not in place of it. The Focus Sash cause is named as before.

Why these numbers, from the unmarked lines with a knockout chance on the 120 logs: 25 points takes in every certain knockout the engine gives at 75% or less, and an accurate line gets no mark for accuracy alone. A 10-point gap would also mark about 300 more targets with open sheets and 600 with closed. Those smaller gaps were not checked one by one.

## Also fixed

- A move that hits hard and misses sometimes was marked wrongly: the lowest expected average did not cap damage at the HP left.
- The bug hunt counted a range marked with a cause, `(range is before other effects: …)`, as unmarked. Its numbers since the causes were added were too high.

## Unmarked `range-vs-engine` lines, 120 logs (Apple M1 Pro)

| | before | after |
| --- | --- | --- |
| open sheets | 153 | 0 |
| closed sheets | 122 | 33 |

"Before" is `main` at `65e55e0` with the check corrected. Batches 2 and 3 with open sheets had 99 (the plan's 108 was at `b39e779`).

## The 33 that remain

All are a range starting at 0% beside an engine figure of 0%, none a knockout claim. Each is likely one possible ability or forme being immune, which was read from the ranges and not checked per case.

| line | count | replay |
| --- | --- | --- |
| Charizard Heat Wave → Ceruledge | 27 | 7471412 |
| Charizard Heat Wave → Chandelure | 3 | 7442295 |
| Sneasler Gunk Shot → Golisopod | 2 | 7477250 |
| opposing Primarina Hyper Voice → Dragapult | 1 | 7480941 |

## Checks

1602 tests, typecheck, lint and coverage report pass. Three of the new test cases fail on the old source; the cases for no mark at 99% and on a knockout the engine agrees with pass on both, as they should.

## Noticed, not fixed

- A range of `0-32%` with `engine: 0%` does not say that the target may be immune.
