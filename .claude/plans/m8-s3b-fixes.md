# M8 S3b — fixes from the S0–S3 review

Base: `b7f9796` (HEAD = origin/main, 1090 tests in 92 files). One commit, subject `M8 S3b: replay parser and core fixes from S0–S3 review`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push. Run S4 only after this lands.

Hard rules from the M8 plan still apply: the core has no window, fetch, fs, process, timers, Date, performance or Math.random; src/turn has no console; never throw on game input; do not change GAP_GATE (0.005) or the coverage gate rules; never fabricate replay logs (tests use hand-written minimal line sequences, marked as synthetic, never presented as real replays); do not touch `~/specs/vgc helper/Default`.

User decisions (2026-12-30): core changes F2 and F4 are approved. Nicknames are scrubbed. `index.json` drops the `url` field and keeps `id`.

## Must fix

### F1. TurnEnded at `|upkeep|`, not at `|turn|` (`tools/replay/parse.ts`)
Showdown order at the end of a turn: residuals, `|upkeep|`, then faint refills (`switch` lines), then `|turn|N+1`. Today TurnEnded is emitted at `|turn|`, so a refill is folded before the turn ends. Effects: the refill gets `turnsActive` 1 on its first decision (Fake Out wrongly illegal), a field it sets (Drought, Electric Surge) ticks one turn early, and the core level tracker can record the refill as a switch choice.
- Emit TurnEnded when `upkeep` is read (only when `cur.n >= 1`). Set a flag on the turn.
- At `turn`, emit TurnEnded only when the closing turn had no `upkeep`. Keep `closeTurn`/`startTurn` at `turn`.
- Refill events then fall between TurnEnded and the next `turn`. They stay in the closing turn's `actions` with `choice: false` (current behaviour), but their events fold after TurnEnded.
- Tests: refill after a KO has `turnsActive === 0` at the next decision and Fake Out is legal; Drought from a refill keeps full duration; a turn with no `upkeep` (game ends mid-turn) still ends cleanly.

### F1b. Core `record` ignores refills (`packages/vgc-core/src/turn/track.ts`)
`record` logs a `SwitchedIn` whose `replaces` mon has fainted as the opponent's switch choice when that slot has no observation yet (mon KO'd before it moved). The CLI can enter a refill before end of turn, so fix this in the core too.
- In `record`, skip a `SwitchedIn` when `state.sides.opp.team[from].fainted`.
- Test: KO before acting, refill entered before TurnEnded, history shows no observation for that slot and no `ObservedActionUnmodeled`.

### F2. Ally Switch swaps the slots (approved core change)
Showdown at the pinned ref (`data/moves.ts` allyswitch): success writes `|swap|POKEMON|POSITION|[from] move: Ally Switch` right after the `move` line; failure writes `|-fail|POKEMON|move: Ally Switch` (partner absent or fainted) or the move fails at prepare-hit when the 1/3^n streak roll fails. A failed streak roll deletes the volatile, so the next use is a full-chance use again.
- Core reducer, `MoveUsed` case (`state/reducer.ts` ~L292): when the move is Ally Switch and `ev.failed !== true`, swap the `slot` values of the user and its active partner, and swap the two entries of `side.actives`. No partner or a fainted partner: no swap, no throw (warn `AllySwitchNoPartner`). When `ev.failed === true`, set `allySwitchStreak` to 0 instead of incrementing.
- Check every reader of `actives`/`slot` that caches a slot index across the swap: `lastTarget`, `volatiles.charging.target`, the turn tracker's `pending.actives`. Charging target refers to the foe slot, so it does not change; the opponent's `charging.target` aimed at our swapped slot keeps the slot (correct: Showdown targets by position).
- Parser: buffer the Ally Switch `MoveUsed`. On the next `swap` line emit it with no `failed`; on `-fail` emit it with `failed: true`; on any other line emit it with `failed: true` and warn `AllySwitchUnresolved`. On `swap`, swap `slotMon[player][0]` and `[1]`.
- Add `swap` to the handled lines.
- Tests: core swap of actives and slots; failed Ally Switch leaves slots and resets streak; parser sequence `move Ally Switch` + `swap` then `switch p1b` gives `replaces` = the mon now in slot b; the real-log failure case (NotActive on turn 5) reproduced with a synthetic minimal sequence.

### F3. Anonymize every line (`tools/replay/fetch.ts`)
Side idents in `-sidestart|p2: <name>|…` and `-sideend` keep the real name today.
- Replace the name in every kept line, not only `player`, `win`, `-message`. Match by field: a field equal to the name becomes `pN`; a field `pN: <name>` becomes `pN: pN`. Keep the substring replace for `-message` free text only.
- Scrub nicknames. Build a map from each ident nick to its species from `switch`/`drag`/`replace` DETAILS. Rewrite idents `pNx: <nick>` to `pNx: <species>`. In `showteam`, set each packed set's name field to empty. Species Clause keeps species unique per side, so the parser still resolves every mon.
- Drop `url` from `IndexRow` and `index.json`; keep `id`.
- Tests: synthetic log with name in player, win, -message, -sidestart, -sideend and a nickname in switch, move, -damage, showteam; output contains neither the name nor the nickname; `parseReplay` on the output gives the same events as on the input.

### F4. A Mega's own ability is not a mismatch (approved core fix, `state/reducer.ts` AbilityRevealed ~L398)
After Floette Mega Evolves, `-ability|…|Fairy Aura` warns `AbilityMismatch` against the sheet's Flower Veil, and inference then hits `InferenceContradiction` for Floette-Eternal.
- Accept the revealed ability when it is a legal ability of the mon's current forme (`legal-abilities.json` lists Floette-Mega with Fairy Aura). Do not overwrite `set.ability`/`sheet.ability`; store the forme ability as the current ability so damage calcs use it.
- Trace the contradiction path with a synthetic Floette Mega sequence and fix it at the source, not by silencing the warning.
- Test: Mega Floette reveal gives no AbilityMismatch and no InferenceContradiction; a true mismatch (non-Mega, wrong ability) still warns.

## Should fix (same commit)
- F5. Handle or ignore `-block` (Flower Veil, `[of]` owner gives an ability reveal) and `-fieldactivate` (Perish Song: ignore, the move event already covers it). These caused all 8 `UnknownLine` warnings.
- F6. `-fieldstart` sets `by` from `[of]`, same as the weather code, so Terrain Extender applies on replays.
- F7. Ability reveals from `-ability … [from] ability: Trace`, `-immune … [from] ability:`, `-activate … ability:` and `-block` emit `AbilityRevealed` for the right mon.
- F8. A forced move (`[from]lockedmove`, second turn of a two-turn move) does not mark the turn partial: the engine allows only that move, so record it as the slot's choice.

## Nits
- CLI paste terminator: rename `end` to `/end` so it does not collide with the `end` command (end turn).

## Gates
`npx vitest run`, typecheck (core + tools), lint, coverage:report all clean. Then re-run the 12-log check locally (logs in a temp folder, not committed): 0 invalid events, 12/12 fold in both views, 0 `UnknownLine`, 0 `AbilityMismatch` from Megas. Report the new full/partial/none turn counts in the handoff.

## Handoff
Write `~/specs/vgc helper/M8-S3b-handoff.md`: commit, test count, the 12-log numbers before and after, any departure from this plan with the reason.
