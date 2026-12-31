# M8 results

This file replaces `~/.claude/plans/m8-results.md` from `m8-cli-replay-eval.md`. The measured tables also sit in `PHASE1-RESULTS.md` at the repo root.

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

The fit tables, the changed defaults and the reruns are in `PHASE1-RESULTS.md`; the summary is in `.claude/handoffs/M8-batch2-handoff.md`.

## S8: the advanced level

Verdict: **design needed**, from switches. Numbers and method are in `PHASE1-RESULTS.md` under "S8". `advanced` is not implemented.

### Design

**1. Evidence (switches, opponent won, pooled).** Threatened mons switched on 16.7% of slots (42/251), other mons on 9.1% (27/296). The engine expects 4.3% and 4.1%: its switch rate has no threat term. Timing contrast +0.071 [+0.030, +0.112]; fit +0.071, held out +0.068. Where the opponent lost it is +0.010 [-0.051, +0.063], so this is something winners do. The bars detect a doubling and can miss 1.5 times, and one feature was tested.

**2. Stage 1, no search.** Do this first.
- Add `features.switchThreat` to `LevelConfig`, and in `slotPolicy` (`turn/opponent.ts`) use `pSwitch = min(switchMax, switchRate + switchThreat * threatKO(x, idx))`. `threatKO` is already computed for Protect and the `DamageTable` memoizes it, so this adds no calcs for a mon that has Protect.
- Fit `switchRate`, `switchThreat`, `protectBase`, `protectMax` and `protectThreat` together. Both kinds are off in their overall rate, and the engine overreacts to threats on Protect (34.9% expected against 20.3% seen).
- Keep `protectMax + switchMax` under 1, so that moves keep a share.
- No value is proposed from these 50 replays: they were used to find the effect. Fit on fresh ones.

**3. Stage 2, depth 2.** `simulateTurn(state, myJoint, oppJoint)` as a forward model, with `depth: 2` and `beamWidth: 8` from `TURN_CONFIG.levels.advanced`. Over stage 1 it adds: predicting my action, hitting the likely switch-in, and a partner Protect on a switch.

**4. Cost.** Today, on an Apple M1 Pro: 89 ms median and 440 ms maximum per cold `advise` over the 720 replay turns, with 104 damage calcs median (681 maximum) and 31 turns over 250 ms. A sample of 140 turns had 528 pairs median (1,704 maximum). A full beam (8 of my joints times 8 of theirs, each child searched as 8 by 8) adds 4,096 pair resolutions, about 8 times today's median, and up to 64 new damage tables. A linear guess is several hundred ms more, well over the 250 ms budget. A 3 by 3 first ply adds 576 pairs, about one more search. The calcs per child are the unknown. Measure them before building depth 2, and do not lower the search caps to pay for it.

**5. Test it must pass.** Held-out opponent log-likelihood improves over stage 1 on replays that were not used here.
