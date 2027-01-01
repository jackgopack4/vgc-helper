# Investigation: "the evidence contradicts every candidate"

**Question.** On open sheets the engine knows the opponent's item, ability, moves and nature. Why does the observed damage or move order still contradict every candidate spread?

**Where it happens** (100 replays, `main` at `b39e779`, `bughunt` with the logs of `batch-2` and `batch-3`): Basculegion 3, Charizard 2, Heatran 2, and one each for Blaziken and Golisopod. Run it to get the replays and turns. The message comes from `infer/normalize.ts`.

**Find, for each case:** the event that caused it; whether it is damage or speed evidence; what the engine predicted and what the log shows; and which rule the engine has wrong or lacks. Sort the cases by cause.

**Ideas to check, none confirmed:** a boost that is not modelled (Flash Fire, a Mega's ability in the turn it evolves, Last Respects after a knockout in the same turn), an order that speed does not decide (After You, Quash, a Mega Evolution in the same turn), or a spread outside the candidates. One earlier case was a partner's Round, now fixed.

**Done:** a table of cases with cause and evidence, and for each cause the smallest fix, its files and a test that would show it. No fix.
