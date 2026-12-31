# M6 — Team preview selector: implementation plan

Parent plan: `~/.claude/plans/please-help-me-write-graceful-wave.md` (Core rules, Dependency graph, M3, M4, M5 result, M6).
Related: `~/.claude/plans/m5-opponent-inference.md`.
Repo: `~/specs/vgc helper/vgc-helper`, baseline HEAD `75e7ff5`, 274 tests passing, not pushed. Opus wrote this plan. Sonnet implements it.
Scope: `packages/vgc-core/src/preview/` and its tests only. Do not touch the Lens project (that is M9). Do not push.

**Step 0 (before code):** run `npm test` from the repo root and confirm 274 passing. If the count differs, stop and report.

## Context
Input: my 6 sets, the opponent's 6 species, and an optional open sheet. Output: the top 3 options `{bring4, lead2, back2, score, reason}`.
Method: build a 6x6 matchup matrix once with M5 queries, then score the 15 four-of-six sets x 6 lead pairs = 90 options from the matrix with no further calc calls.
All weights live in one config object. The score is linear in its terms, so M8 can fit the weights offline.

## Non-goals and deferred work (explicit)
Not in M6. Each line says who owns it or what triggers it.
1. **UI, voice, Lens code, bundling, Lens project changes.** M9 and Phase 2. M6 only supplies a resumable job (`PreviewJob`) that the Lens can schedule.
2. **Turn advice, level posterior, live speed control.** M7.
3. **CLI `preview` command, replay evaluation, weight fitting.** M8. M6 supplies `rankOptions` so M8 re-scores without calcs.
4. **On-device timing and the `device` profile numbers.** M9 measures; M6 ships a guess.
5. **Opponent Tailwind or Trick Room risk term** (Open question 4). Trigger: M8 replays show the preview misses against those teams.
6. **Redundancy, shared-weakness, lead-overlap and hole handling** (Open question 6). Trigger: M8 team-preview agreement is low, or the cases are seen in `reason` review.
7. **Prediction of which two the opponent leads.** M6 weights all six opponent mons by threat and usage links, and does not model their bring-4 choice.
8. **My own items beyond what the calc sees** (Focus Sash on a lead, Choice lock, Assault Vest) as a term.
9. **Special handling of fixed-damage and variable-power moves** (Seismic Toss, Super Fang, Last Respects, Rage Fist).
10. **A base-forme matrix for a second Mega holder.** M6 uses the `megaClash` penalty only.
11. **Opponent learnsets.** The move list comes from usage or `defaultMoves` (M5).
12. **Everything M5 lists as not modeled** (Illusion, Commander, Mimicry, Mold Breaker for opposing attackers) is inherited unchanged.
13. **Reg M-D usage data.** M6 reads the Reg M-C file. Re-run `data:build` when `stats/2026-12` exists, then re-check the W-6 and S-4 data guards.
14. **Rescaling absolute scores or showing an "outlook" label.** Only rank is the product (see the worst-case bias risk).
15. **Teammate share semantics** (joint or conditional). M6 uses an order-safe formula and does not resolve it.
16. **Changing any M5, M4 or M3 code.** If a step seems to need it, stop and report.

## Facts found while planning (verified in the repo on 2026-12-29)
- `expectedDamage` and `outspeedProb` work with no active mons and no `step` call. `outspeedProb` takes `opts.field`, so Trick Room (`{trickRoom: true}`) and my Tailwind (`{sides: {me: {tailwind: true}}}`) are one call each. Checked: Whimsicott vs Garchomp gives oppFirst 0.78 neutral, 0.00 with my Tailwind, 0.71 under Trick Room.
- `initInference(state, config)` takes a config. `initInference(state, {maxCandidates: K})` gives a smaller candidate set, and `expectedDamage` reads `state.inference` when present. So M6 needs **no change to M5 code**.
- Gen 0 move data cannot drive role detection:
  - `category` is empty for Tailwind, Trick Room, Wide Guard, Rage Powder and Quick Guard. Fake Out is `Physical`, bp 40.
  - **Spotlight and Bleakwind Storm are missing.**
  - `target` is set only on spread moves (`allAdjacentFoes`: Heat Wave, Rock Slide, Dazzling Gleam, Icy Wind. `allAdjacent`: Earthquake, Explosion). Single-target moves have `target` undefined.
  - So roles come from a move-id table in `preview/roles.ts`. Spread detection uses `target`.
- Items carry `megaStone` (`lookupItem('Charizardite Y').megaStone` is `{Charizard: 'Charizard-Mega-Y'}`). My paste lists the Mega species itself (`Charizard-Mega-Y @ Charizardite Y`).
- `calcDamage` keys: `monKey(attacker)|moveId|monKey(defender)|fieldKey|attackerSide|targets|crit|hits`. `MAX_CACHE` is 20 000 and the cache is cleared when full. One preview needs about 3 000 entries.
- **The cache gets 0 hits in one cold pass** (measured: `hits: 0`). It pays off on a repeat call: 629 of 629 hits, 4–7 ms for 102 queries. Section "Cost" is written around this.
- Measured cold cost on the laptop (cache cleared; the fixture paste vs `Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit`):
  - K=24: my side 102 `expectedDamage` calls = 629 computes; opponent side 96 calls = 3 006 computes; about 150 ms total (a first, noisy run showed about 600 ms; the process was warming up).
  - K=12: all 6x6 my-side moves plus the top 4 damaging opponent moves = 2 965 computes in 100–130 ms (4 runs).
  - K=8: 1 572 computes, about 77 ms. K=6: 1 245 computes, about 62 ms.
- 47 species have no usage entry (default mode, low confidence). Heatran is one. The usage JSON is Reg M-C.

## Design

### Q1. Module, exports, types
Directory `packages/vgc-core/src/preview/`. Re-export it from `src/index.ts` (`export * from './preview'`).

```ts
// preview/types.ts
export interface PreviewInput {
  me: PokemonSet[];                 // 4..6 sets, in the player's order. Indices in the output refer to this array.
  opp: string[];                    // 1..6 species (preview names). May be empty only when oppSheets is given.
  oppSheets?: OpponentSheet[];      // open sheet. Never has stat points.
}
export interface PreviewOptions {
  config?: PreviewConfigOverride;   // deep partial of PREVIEW_CONFIG
  infer?: Partial<InferConfig>;     // merged over { maxCandidates: PREVIEW_CONFIG.candidateCap }
  topN?: number;                    // default 3
  forms?: 'worst' | 'actual';       // passed to M5 queries. Default 'worst'.
  profile?: 'cli' | 'device';       // PREVIEW_PROFILES preset (candidateCap, oppMoves). Default 'cli'. Explicit config wins.
}
export type TermName = 'coverage' | 'exposure' | 'speed' | 'synergy' | 'megaClash';
export interface PreviewOption {
  bring4: number[];                 // 4 indices into input.me, ascending
  lead2: [number, number];          // ascending
  back2: [number, number];          // bring4 minus lead2, ascending
  score: number;
  reason: string;                   // one line, <= 160 chars
  terms: Record<TermName, number>;          // raw term values
  contributions: Record<TermName, number>;  // sign * weight * term
}
export interface PreviewResult {
  options: PreviewOption[];         // topN, best first. Empty when the input is unusable (see warnings).
  matrix: PreviewMatrix;
  warnings: Warning[];              // same shape as src/types.ts
  names: {me: string[]; opp: string[]};   // display names, index-aligned
  calcs: {computed: number; hits: number};  // calcStats() delta for this call
  optionsScored: number;            // 90 for a 6-mon team
}
```
Exports from `preview/index.ts`:
- `selectPreview(input, opts?): PreviewResult` — the one call M8 and M9 use.
- `buildPreviewMatrix(input, opts?): {matrix, warnings, names, calcs}` — step 3. Needs calc. It runs a `PreviewJob` to the end.
- `createPreviewJob(input, opts?): PreviewJob` — step 3. `job.run(maxCells): {done: boolean; cellsDone: number; cellsTotal: number}` computes the next `maxCells` matrix cells in index order and `job.result()` returns the matrix once `done`. Work units are one (my mon, opponent mon) cell each (36 for a 6v6, damage and speed together). The core has no clock, so the caller picks `maxCells` per frame from its own timing (M9 / Phase 2). Same output as `buildPreviewMatrix`, for any chunking (tested).
- `oppWeights(...)` and `usageAffinity(oppSpecies)` (step 3b).
- `rankOptions(matrix, config?, topN?): PreviewOption[]` — steps 4–6. **Pure data, no calc.** M8 weight tuning and tests call this.
- `PREVIEW_CONFIG`, `withPreviewConfig(override?)`, types `PreviewConfig`, `PreviewConfigOverride`.
- `moveRolesOf(set: PokemonSet): MoveRoles`, `ROLE_MOVES` (tables).
- Types `PreviewMatrix`, `DealtCell`, `TakenCell`, `SpeedCell`, `MoveRoles`.

Never throw on game input. Every failure becomes a `Warning`. Codes used: `UnknownEntity` (reuse the type from `src/types.ts`), `SheetIgnored`, `TeamTooSmall`, `TeamTruncated`, `NoOpponent`, `BadConfig`, `QueryFailed` (passed through from M5), `LowConfidence` (one per opponent mon with `lowConfidence`).

### Q1b. How the opponent's 6 species become an inference-compatible input
`preview/input.ts`, function `buildPreviewState(input, opts)`:
1. Validate `me`. Fewer than 4 sets: return `options: []` plus `TeamTooSmall`. More than 6: use the first 6 plus `TeamTruncated`. A set whose species is not in gen 0 (`canonicalName('species', ...)`): keep its slot, mark it `unusable`, warn `UnknownEntity`; its matrix row is zeros.
2. `state = initBattle({me, opp})` (resolves names through `canonicalName`). An opponent species that does not resolve: warn `UnknownEntity`, keep the slot, mark the opponent mon `unknown` (see matrix).
3. If `oppSheets` is given: `apply(state, {type: 'OpponentSheetSeen', sheets, source: 'cli', confidence: 1})`. If `opp` was empty the reducer builds the team from the sheets. If `apply` returns an error (for example `SheetSpeciesMismatch`): warn `SheetIgnored` with the reducer's message and continue in closed mode.
4. `const {inference, warnings} = initInference(state, {maxCandidates: PREVIEW_CONFIG.candidateCap, ...opts.infer})`, then `return {...state, inference}`.
   - This breaks the rule "only `step` writes `BattleState.inference`". It is safe here: the state is private to the call and is never returned. Put one comment in `input.ts` saying so.
   - M8 must not reuse this state for the battle. M8 builds its own battle state with `step`. The calc cache is shared anyway.
5. Collect `lowConfidence` and `flags` per opponent mon from `inference.opp[j]` for the matrix.

### Q2. The matrix
```ts
interface DealtCell {            // my mon i attacking opponent j
  best?: string;                 // move id with the highest pressure
  meanPct: number; koProb: number;
  pressure: number;              // 0..1, see below. After reliability and low-confidence shrink.
  moves: {move: string; meanPct: number; koProb: number; pressure: number}[];  // all counted moves, pressure desc, name asc
  spread: boolean;               // best move hits two targets
}
interface TakenCell {            // opponent j attacking my mon i
  best?: string;                 // the damaging move with the highest P(has) * pressure
  meanPct: number; koProb: number;
  pressure: number;              // E[max] over the opponent's top moves, see below
  moves: {move: string; p: number; meanPct: number; koProb: number; pressure: number}[];
}
interface SpeedCell { first: number; firstTW: number; firstTR: number }
// first = P(my mon moves before opponent j) = oppSecond + tie/2.
// firstTW: same with my Tailwind up. firstTR: same under Trick Room.
interface PreviewMatrix {
  n: {me: number; opp: number};
  dealt: DealtCell[][]; taken: TakenCell[][]; speed: SpeedCell[][];   // [myIdx][oppIdx]
  oppWeight: number[];            // w_j, sums to 1
  oppShrink: number[];            // 0 = trusted, up to 1 = neutral only
  oppFlags: string[][];           // from MonInference.flags, plus 'UnknownSpecies'
  roles: MoveRoles[];             // per my mon
  names: {me: string[]; opp: string[]};
}
```
**Which of my moves count.** A move counts when `moveCategory(move)` (M5, `infer/rules.ts`) is `Physical` or `Special` and its id is not in `MATRIX_EXCLUDED` and its reliability is above 0. `moveCategory` returns `undefined` for a move missing from gen 0: skip it and add the `UnknownEntity` warning once per move.
- `MATRIX_EXCLUDED` (first-turn-only and self-destructing moves; roles and synergy handle them): `fakeout, firstimpression, explosion, selfdestruct, mistyexplosion, focuspunch`. Fake Out is `Physical` in the calc, so without this exclusion it would be a "best move" in every cell.
- `MOVE_RELIABILITY` multiplies `pressure`: `suckerpunch 0.8`; recharge moves (`hyperbeam, gigaimpact, blastburn, frenzyplant, hydrocannon, roaroftime, rockwrecker, eternabeam, prismaticlaser`) 0.6; default 1. All in config.
- Protect, redirection, speed control, support and every other non-damaging move: **not** in `dealt`. Protect and the rest feed `roles` and the synergy and speed terms only.
- Fixed-damage and variable moves (Seismic Toss, Super Fang, Last Respects, Rage Fist) use whatever the calc returns. Do not special-case them. Note in the risks.
- Call `expectedDamage(state, {side:'me', idx:i}, move, {side:'opp', idx:j}, {forms})`. Default `targets` (2) stays: a spread move is rated against two foes, which is the real case.

**Opponent's moves.** For each opponent j, take `moveProbs(state, j)`, keep damaging moves not excluded, sort by P(has) desc then name asc, keep the first `oppMoves` (4). Call `expectedDamage` for each of my 6 mons i. Use E[max] over the moves (sorted by pressure desc, `p_k` capped at 1):
`taken.pressure = sum_k pressure_k * p_k * prod_{l<k}(1 - p_l)`.
On an open sheet the sheet moves have p = 1, so this is exactly the maximum.

**Pressure.** `pressure = reliability * (koBlend * koProb + (1 - koBlend) * min(1, meanPct / 100))`. `koBlend` 0.5. An OHKO scores 1. A 50% hit that never KOs scores 0.25.

**Speed.** For each (i, j): `outspeedProb(state, j, {side:'me', idx:i}, {forms})` for neutral, with `field: {sides: {me: {tailwind: true}}}` and with `field: {trickRoom: true}`. `first = oppSecond + tie / 2`. 108 calls, no damage calcs.

**Opponent weights `w_j` (hybrid: usage teammates plus threat, decided 2026-12-29).** The opponent brings 4 of 6 and shows 2 leads, which we do not know. Two signals say which of the six matter most. Both are normalized to sum to 1 over the opponent mons, then blended per mon. Module `preview/oppweights.ts`, a pure function over plain arrays.
- **Threat signal `t_j`.** `threat_j = mean of the top 2 taken[i][j].pressure over my mons i`. `t_j = (threat_j + threatFloor) / sum(threat + threatFloor)`, `threatFloor` 0.1. Always available, also for species with no usage data and for open sheets.
- **Usage-teammate signal `u_j`.** Pair affinity `aff(j,k)` = the larger of the two teammate shares between the usage entries of j and k. Resolve each preview species with `usageSources(species)` (base entry plus Mega formes), so `Charizard-Mega-Y` in a teammate list counts for the preview name `Charizard`. A missing pair is 0. `u_raw_j = affinityFloor + sum_{k != j} aff(j,k)`, `affinityFloor` 0.02. `u_j = u_raw_j / sum over mons that have data`. A mon has data when it has at least one link `aff > 0` to another opponent mon, in either direction (so Heatran, which has no entry of its own, can still have data if other entries list it). Mons without data get `u_j = 0` and are not counted in the sum.
- **Blend.** `alpha_j = usageBlend * (has data ? 1 : 0)`, `usageBlend` default 0.5. `raw_j = (1 - alpha_j) * t_j + alpha_j * u_j`. `w_j = raw_j / sum(raw)`. A mon with no usage links falls back to pure threat on its own; if no mon has links, the result equals the pure threat weights.
- Measured on the M5 test six (Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit): 9 of 15 pairs have teammate data. Each usage entry keeps only its top 6 teammates, so the signal is sparse, which is why the blend and the per-mon fallback exist.
- The teammate shares are close to symmetric (Garchomp to Charizard-Mega-Y 0.1058, back 0.1005; Garchomp to Kingambit 0.0772, back 0.0496) but their exact meaning (joint share or conditional share) is **not confirmed**. Taking the larger direction and normalizing makes the result the same under either reading. State that in a comment and do not assume more.
- Same Reg M-C staleness as every usage prior. The sheet does not change the teammate signal.
- Config: `oppWeights: {usageBlend: 0.5, threatFloor: 0.1, affinityFloor: 0.02}`. `usageBlend: 0` gives pure threat weights, `1` gives usage-first with threat only as the fallback.

**Closed vs open sheet, low-confidence species.**
- Open sheet: the candidates carry the sheet's item, ability, moves and nature, so there are fewer candidates, `moveProbs` is exact, and the matrix is sharper with no extra code. No shrink.
- Closed sheet with usage data: no shrink. The M5 prior already carries the uncertainty (E[max] over move probabilities and the candidate mixture).
- `lowConfidence` (flags `NoUsageData`, `NatureNotInUsage`, `EvidenceContradictsAll`, or mode `default`): after the cells are built, `pressure' = (1 - s) * pressure + s * neutral` for both `dealt` and `taken` in that opponent's column, with `s = lowConfShrink` (0.4) and `neutral = 0.35`. Reason: a default set is built from the four highest base-power moves, so it overstates the threat.
- An unknown species (does not resolve): `s = 1`, so the column is all `neutral`; `first` = 0.5; add a `UnknownEntity` warning. Do not call the queries for it.
- `oppShrink[j]` is stored so `reason` can add "(low confidence)".

### Q3. Score terms
Notation: B = bring4 set, L = lead pair {a, b}, J = all opponent mons, `w_j` as above, `dealt_ij = dealt[i][j].pressure`, `taken_ij = taken[i][j].pressure`, `first_ij = speed[i][j].first`. Lead mons weigh `leadWeight` (1.0), back mons `backWeight` (0.5). `clamp01` clamps to [0, 1].

`score = sum_k SIGN_k * weight_k * term_k`, with `SIGN = {coverage: +1, exposure: -1, speed: +1, synergy: +1, megaClash: -1}`. All configured weights are non-negative; the sign is fixed in code. A term that has no data is 0.

1. **coverage** [0, 1]. How well B answers their threats.
   `coverBring = sum_j w_j * max_{i in B} dealt_ij`
   `coverLead = sum_j w_j * max_{i in L} dealt_ij`
   `coverage = leadShare * coverLead + (1 - leadShare) * coverBring`, `leadShare` 0.5.
2. **exposure** [0, 1]. How hard their field hits my four. Sign negative.
   `expo_ij = taken_ij * (1 - firstStrikeDiscount * first_ij * dealt[i][j].koProb)` (`firstStrikeDiscount` 0.7: if I move first and KO, their hit matters less).
   `expo_i = sum_j w_j * expo_ij`
   `mean = sum_{i in B} m_i * expo_i / sum m_i`, `m_i` = leadWeight or backWeight
   `exposure = (1 - maxShare) * mean + maxShare * max_{i in L} expo_i`, `maxShare` 0.35 (a lead that gets OHKO'd on turn 1 is worse than an average).
3. **speed** [0, 1].
   `edge = mean_{i in L} sum_j w_j * first_ij`.
   Control credit, from the roles of the mons in B:
   - Tailwind setter s: `twGain = mean over i in B, i != s, of sum_j w_j * (firstTW_ij - first_ij)`. `twCredit = clamp01(2 * twGain) * (s in L ? 1 : leadFactor)` with `leadFactor` 0.5. Take the best setter.
   - Trick Room setter s: same with `firstTR`. If my team is fast, `trGain` is negative and the credit is 0.
   - Speed-drop moves (`icywind, electroweb, thunderwave, glare, bulldoze, rocktomb, lowsweep, mudshot, scaryface, cottonspore, toxicthread, stunspore, bleakwindstorm`): `slowCredit = min(slowCap, slowEach * users in B)`, `slowEach` 0.15, `slowCap` 0.3.
   - `ctrl = clamp01(max(twCredit, trCredit) + slowCredit)`. Tailwind and Trick Room cancel each other, so only the larger counts.
   `speed = clamp01(edgeShare * edge + (1 - edgeShare) * ctrl)`, `edgeShare` 0.5.
4. **synergy** [-1, 1]. Lead pair only. Roles come from `roles.ts`.
   `partnerValue(p) = clamp01(0.5 * sum_j w_j * dealt_pj + 0.5 * (p is a Tailwind, Trick Room or setup-move user ? 1 : 0))`.
   - `fo` (Fake Out): if one lead has Fake Out, `fo = partnerValue(other lead)`; if both have it, the larger; else 0.
   - `rd` (redirection: `followme, ragepowder, spotlight`): same shape, `rd = partnerValue(other lead)`.
   - `sp` (spread moves with Protect or immunity): for each lead x and its damaging spread moves (calc `target`):
     - `allAdjacentFoes` move: +1 once per lead (cap 2 in total).
     - `allAdjacent` move (it hits the ally): partner immune (type chart via `typeEffectiveness`, or an ability in `IMMUNITY_ABILITIES`, for example Levitate to Ground, Flash Fire to Fire) gives +1; else partner has a Protect-family move gives +0.5; else -1. Count only a move that is x's best move in some cell, so an unused Earthquake does not hurt.
     - `sp = clamp(sum / 2, -1, 1)`.
   `synergy = clamp(syn.fakeOut * fo + syn.redirect * rd + syn.spread * sp, -1, 1)`, defaults 0.4, 0.4, 0.3.
5. **megaClash** {0, 1, 2}. `max(0, holders in B - 1)`. A holder is a set whose item has a `megaStone` entry, or whose species matches `/-Mega(-[XYZ])?$/`. Only one Mega Evolution is allowed per battle, so the second holder is a plain mon with a dead item slot. Penalty, not exclusion: bringing both can still be right.

Default weights (all in `PREVIEW_CONFIG.weights`): `coverage 1.0, exposure 0.8, speed 0.4, synergy 0.4, megaClash 0.5`. They are starting values. M8 fits them offline.

Detecting speed control and synergy from the move lists (`preview/roles.ts`, tables keyed by move id from `toId`):
```ts
interface MoveRoles {
  fakeOut: boolean; redirect: boolean; tailwind: boolean; trickRoom: boolean; protect: boolean;
  wideGuard: boolean; helpingHand: boolean; setup: boolean; speedDrops: number; megaHolder: boolean;
  spreadFoes: string[]; spreadAll: string[];   // damaging moves whose calc target is allAdjacentFoes / allAdjacent
}
```
`ROLE_MOVES` tables: `fakeOut: fakeout`; `redirect: followme, ragepowder, spotlight`; `tailwind: tailwind`; `trickRoom: trickroom`; `protect: protect, detect, spikyshield, banefulbunker, kingsshield, silktrap, obstruct, burningbulwark`; `wideGuard: wideguard`; `setup: swordsdance, dragondance, nastyplot, calmmind, quiverdance, bulkup, shellsmash, bellydrum, coil, tidyup`; speed drops as above. Spotlight is missing from gen 0: match by id anyway, so a paste with Spotlight still gets the role. A move that is not in gen 0 at all still gets an `UnknownEntity` warning from M2's parser, not from M6.
Keep the Protect list local to `roles.ts`. Do not edit `state/reducer.ts`.

### Q4. Cost
Counts for a 6-mon team vs 6 opponents:
- My side: at most 6 x 6 x 4 = 144 `expectedDamage` calls (fixture: 102, because two moves per mon are not damaging).
- Opponent side: at most 6 x 6 x `oppMoves`(4) = 144 calls.
- Speed: 108 `outspeedProb` calls. Each is a loop over K candidates calling `effectiveSpeed`. It builds a calc `Pokemon` per call, so it is not free; **measure it in step 8**.
- Option scoring: 90 options, each a few hundred float operations over the stored matrix. **0 calc calls.** Under 5 ms.
- `calcDamage` computes: about 3 000 at K=12 (measured 2 965), against 3 635 at K=24. M6 sets `candidateCap` 12. `candidateCap` goes through `initInference`'s `maxCandidates`, so it needs no M5 change.

Budget: `selectPreview` cold-cache **p95 under 250 ms** (the CLI target for advice), median under 150 ms on the laptop. Also a **deterministic gate**: `calcStats().computed <= 3600` at the default config (time is logged, never asserted, as in M5's `timing.test.ts`). If step 8 measures the median above 150 ms, lower `candidateCap` to 8 first (halves the computes), then `oppMoves` to 3.

Cache keys and what reuses them:
- `calcDamage` key `monKey(attacker)|moveId|monKey(defender)|fieldKey|attackerSide|targets|crit|hits`.
- Within one cold pass: no hits. Each (attacker, move, defender) is asked once. The only sharing is inside `expectedDamage`, which groups candidates with equal `calcKey` before it calls the calc. For my attacks that collapses K candidates to about 4–7 distinct (item, ability) defenders, because `oppDefender` takes bulk from `bulkFor`, not from the candidate. That is why my side costs 3x less than the opponent's side.
- Second call with the same teams (re-rank after a config change that needs a new matrix, `forms` toggle back, UI refresh): 100% hits. Measured 4–7 ms.
- Weight changes need **no** second matrix: call `rankOptions(result.matrix, newConfig)`.
- M7 turn 1: the active pairs at 100% HP, neutral field, reuse the keys if M8 builds the battle inference with the same `maxCandidates`. If it does not, the candidate subsets differ and only some keys hit. Say this in the `selectPreview` doc comment.
- Eviction: the cache clears at 20 000 entries. One preview uses about 3 000. No risk in one call. A preview after a long match may hit the clear mid-call, which costs time but not correctness.

### On-device limits (checked 2026-12-29 with `QueryLensStudioKnowledgeBase`)
What the Lens Studio / Spectacles docs say:
- Target 60 FPS (a frame is about 16.7 ms). Below 60 FPS the docs call the Lens over budget.
- The performance overlay reports CPU as a percent of budget: under 100% is the target; 100–125% is thermally constrained (throttling, shorter runtime); over 125% likely triggers thermal standby or shutdown. The docs name "complex scripts with heavy computation" and "large dataset operations in JS/TS" as causes and advise precomputing and caching.
- Sizes: published Lens 25 MB; a Lens sent to Spectacles from Lens Studio 50 MB; persistent storage 125 MB. The 1.5 MB bundle budget is far inside these.
- The docs say the preview and emulators do not reflect device performance or thermal behavior. Validate on hardware.
What I did **not** find (absence in the docs, not proof):
- No documented milliseconds-per-call or per-frame script budget.
- No worker or background thread for Spectacles Lens scripts. Web Workers appear only in the Web Lens docs. Assume one JS thread: a long call stalls the frame.
- A doc page says Lens Studio runs ES2019 (another says ES6); `AGENTS.md` and `tsconfig.base.json` say ES2021, and core uses `?.` and `??`. Phase 0 ran the bundle in the Lens Studio preview. A device check belongs to M9.
What this means for M6:
- Laptop time does not predict device time. A laptop 100–130 ms call that is 3x slower on device is about 300–400 ms, a visible stall of roughly 20 frames, once per match when team preview opens. A one-off burst is not the sustained load the thermal zones describe, but it still hitches.
- Two levers, both in M6, both config or structure only:
  1. `PREVIEW_PROFILES`: `cli` = {candidateCap 12, oppMoves 4} (the default) and `device` = {candidateCap 6, oppMoves 3}. K=6 measured 1 245 computes against 2 965 at K=12 (oppMoves 3 cuts more; not measured). Select with `opts.profile`. The `device` numbers are a starting guess; M9 measures and sets them.
  2. `PreviewJob.run(maxCells)`: the Lens side spreads the 36 cells over several `UpdateEvent` frames. M6 supplies the resumable structure only.
- The 250 ms budget stays the CLI target. The on-device target is set in M9 from measured ms per cell, not guessed now.

### Q5. Determinism, tie-breaking, `reason`
- No `Math.random`, `Date`, `performance`, `process`, `fs` or timers in `src/preview`. Iterate in index order. Sort with explicit comparators on numbers and strings (`<` / `>` on ids, never `localeCompare`).
- Enumerate B in lexicographic order of `bring4`, then L in lexicographic order. Scores are computed with fixed summation order (index order). Compare scores after `Math.round(x * 1e9) / 1e9`.
- Order: score desc; then `exposure` term asc; then `coverage` term desc; then `bring4` lexicographic; then `lead2` lexicographic. Never rely on sort stability.
- Diversity: walk the sorted list and keep an option unless its `bring4` already has `maxPerBring4` (2) options. This stops the top 3 being one four with three lead pairs. If fewer than `topN` remain, fill from the skipped ones in order.
- `reason` (one line, built only for the final `topN` options, from the stored matrix, with a pure function `explain(option, matrix, config)`):
  1. Compute `contributions`. Take the positive terms with `contribution >= reasonMin` (0.05), sorted by contribution desc then term name asc. Keep at most 2.
  2. Each term has one clause builder with concrete entities:
     - coverage: the (i in L, j) pair with the largest `w_j * dealt_ij`: `"{mon}'s {move} KOs {opp} {ko}%"` when koProb >= 0.5, else `"{mon}'s {move} hits {opp} for {mean}%"`.
     - speed: `"Tailwind from {mon} lets {n} of 4 outspeed their threats"`, `"Trick Room from {mon}"`, or `"outspeeds {x}% of their threats"`.
     - synergy: the largest component: `"Fake Out + {partner}"`, `"{mon} redirects for {partner}"`, `"{mon}'s {move} is safe with {partner}"`.
  3. Risk clause when `exposure` contribution <= -`riskMin` (0.15): `"risk: {opp} hits {mon} for {pct}%"` (largest `w_j * taken_ij` over B).
  4. Join: `"Lead {A} + {B}: {clause1}; {clause2}; {risk}"`. Percentages are integers. Names come from the set species. If a clause names an opponent with `oppShrink > 0`, append `" (low confidence)"` once at the end. If longer than 160 chars, drop the last clause that is not the first, never cut mid-word. If no term qualifies, use `"Lead {A} + {B}: best overall score"`.
  5. Example target (same shape as the parent plan): `Lead Incineroar + Garchomp: Fake Out + Earthquake KOs their Raging Bolt lead 81%`.
- `score` is not rounded in the output. Tests use `toBeCloseTo`.

## Files
New (`packages/vgc-core/src/preview/`):
- `types.ts`, `config.ts` (`PREVIEW_CONFIG`, `PREVIEW_PROFILES`, `withPreviewConfig`), `roles.ts`, `input.ts`, `matrix.ts` (includes `PreviewJob`), `oppweights.ts`, `terms.ts` (the five term functions, pure over a matrix), `rank.ts` (enumeration, sort, diversity, `rankOptions`), `reason.ts`, `index.ts`.
- `packages/vgc-core/test/preview/*.test.ts` and `test/preview/helpers.ts`.
- `fixtures/preview/handcheck-matrix.json`, `fixtures/pastes/preview-trickroom.txt`, `fixtures/pastes/preview-twomega.txt`.

Changed: `src/index.ts` (one export line). Nothing else in `src/`.
Reuse: `initBattle`, `apply` (`state/`), `initInference`, `expectedDamage`, `outspeedProb`, `moveProbs`, `moveCategory`, `typeEffectiveness`, `candidatesOf` (`infer/`), `calcStats`, `resetCalcStats`, `clearCalcCache` (`calc/`), `canonicalName`, `lookupMove`, `lookupItem`, `lookupSpecies` (`dex.ts`), `toId` (`format/`), `usageFor`, `isLegalSpecies`.

## Implementation steps
Commit after each step. `npm test`, `npm run typecheck` and `npm run lint` must pass at each commit. The baseline is 274 tests, so the count only goes up. `src/preview` must contain no `fs`, `process`, timers, `Date`, `performance` or `Math.random`.

1. **Types, config, roles.**
   Files: `preview/{types,config,roles}.ts`, `preview/index.ts` (exports so far), `test/preview/roles.test.ts`, `test/preview/config.test.ts`.
   Tests: roles for the fixture paste (Whimsicott: tailwind, protect; Sneasler: fakeOut, protect; Charizard-Mega-Y: megaHolder; Kingambit: none); Spotlight gets `redirect` even though gen 0 lacks it; Rage Powder gets `redirect` although its category is empty; Tailwind and Trick Room get their roles although category is empty; `spreadFoes` holds Heat Wave and `spreadAll` holds Earthquake via calc `target`; `withPreviewConfig` merges a deep partial, returns the default object when given nothing, and for a negative or non-finite weight keeps the default and reports `BadConfig`.
   Commit: `M6 step 1: preview types, config and move roles`.

2. **Input and state builder.**
   Files: `preview/input.ts`, `test/preview/input.test.ts`.
   Tests: closed 6v6 builds a state with `inference.opp.length === 6` and candidates <= `candidateCap`; open sheet sets `state.sides.opp.team[j].sheet` and fixes item and ability on every candidate; sheet with a species not on the team gives `SheetIgnored` and closed mode; unknown opponent species gives `UnknownEntity` and a flagged slot; `opp: []` plus sheets builds the team; me with 3 sets gives `TeamTooSmall`; 7 sets gives `TeamTruncated`; the input arrays are deep-frozen in the test and not mutated; the returned state is not shared with a second call.
   Commit: `M6 step 2: preview input validation and opponent state`.

3. **Matrix.**
   Files: `preview/matrix.ts`, `test/preview/matrix.test.ts`.
   Do this first inside the step: write the matrix with no shrink and no E[max], run the K=12 benchmark from "Facts", and note the numbers in the commit message. Then add E[max], reliability, shrink and the three speed fields.
   Build it as a `PreviewJob` from the start (one work unit per cell, see exports); `buildPreviewMatrix` is `createPreviewJob` plus `run(Infinity)`. Use threat-only opponent weights here; step 3b replaces them.
   Tests: see "Tests and fixtures", cases M-1 to M-7 and J-1 to J-2.
   Commit: `M6 step 3: 6x6 matchup matrix (damage both ways, speed in 3 fields) as a resumable job`.

3b. **Hybrid opponent weights.**
   Files: `preview/oppweights.ts`, `test/preview/oppweights.test.ts`. Wire it into the matrix build. `PREVIEW_PROFILES` (see Cost) also lands here with its config test.
   Tests: cases W-1 to W-6.
   Commit: `M6 step 3b: opponent weights from usage teammates blended with threat`.

4. **Score terms.**
   Files: `preview/terms.ts`, `test/preview/terms.test.ts`.
   The functions take a plain `PreviewMatrix` and indices. They never call the calc. Tests build matrices by hand (helper `mkMatrix` in `test/preview/helpers.ts`), so every assertion is exact.
   Tests: cases T-1 to T-9.
   Commit: `M6 step 4: coverage, exposure, speed, synergy and megaClash terms`.

5. **Enumerate, rank, tie-break, diversity.**
   Files: `preview/rank.ts`, `test/preview/rank.test.ts`.
   `rankOptions(matrix, config?, topN?)`: 15 x 6 enumeration (generalised: C(n,4) x 6), sort per Q5, diversity, `topN`. Fill `reason` with a placeholder until step 6.
   Tests: cases R-1 to R-6.
   Commit: `M6 step 5: option enumeration, ranking and tie-breaks`.

6. **Reason strings.**
   Files: `preview/reason.ts`, `test/preview/reason.test.ts`.
   Tests: cases E-1 to E-6.
   Commit: `M6 step 6: one-line reasons from the largest score terms`.

7. **Public API and end-to-end fixtures.**
   Files: `preview/index.ts` (`selectPreview`), `src/index.ts`, `fixtures/preview/handcheck-matrix.json`, `fixtures/pastes/preview-{trickroom,twomega}.txt`, `test/preview/select.test.ts`.
   `selectPreview` = `buildPreviewState` + `buildPreviewMatrix` + `rankOptions`, with all warnings merged in a fixed order (input, then matrix, then rank) and `calcs` taken from a `calcStats()` delta. For the new pastes, pick species by probing: confirm each with `isLegalSpecies` and `parsePaste(...).errors.length === 0`, then pin the names in the tests (same method as M5). Candidate species for Trick Room: Hatterene (Trick Room), Torkoal, Farigiraf, Ursaluna; for a second Mega holder: Kangaskhan-Mega, Garchomp-Mega. Replace any that fail the check.
   Tests: cases S-1 to S-9.
   Commit: `M6 step 7: selectPreview and end-to-end preview fixtures`.

8. **Cost, determinism and never-throws.**
   Files: `test/preview/cost.test.ts`, `test/preview/determinism.test.ts`.
   Tests: cases C-1 to C-5. Record the timing numbers (cold median, p95 over 5 runs, warm, `outspeedProb` share) in the commit message. If the median is above 150 ms, apply the fallback from "Cost" and re-measure in the same commit.
   Commit: `M6 step 8: cost gate, determinism and never-throw tests`.

9. **Update the parent plan.**
   In `please-help-me-write-graceful-wave.md`, under M6: mark it done with the date, add an "M6 result" block (final API names, measured timings, test count, deviations, still-open items) in the style of the M5 result block. Leave "Dependency graph" as it is. Do not edit `m6-preview-selector.md`.
   Commit: none (plan files are outside the repo). If a `PHASE1-RESULTS.md` exists, add the timing line there and commit as `M6 step 9: record preview timings`.

## Tests and fixtures

Legend: **exact** = `toBe` / `toEqual` or `toBeCloseTo(x, 9)` on a value computed by hand from the inputs. **range** = bounds or an inequality. **order** = ranking or comparison only.

### Hand-checkable fixture (`fixtures/preview/handcheck-matrix.json`, used by steps 4, 5, 6)
A synthetic matrix with 4 of mine (A, B, C, D) and 2 opponents (j0, j1), so there is exactly one bring4 and 6 lead pairs. Values:
- `oppWeight = [0.5, 0.5]`.
- `dealt.pressure`: A `[1.0, 0]`, B `[0, 1.0]`, C `[0.5, 0.5]`, D `[0.25, 0.25]`. `koProb` = `pressure` in every cell.
- `taken.pressure`: A `[0.5, 0]`, B `[0, 0.5]`, C `[0.25, 0.25]`, D `[0.25, 0.25]`.
- `speed.first = 0.5`, `firstTW = firstTR = 0.5` in every cell. No roles on anyone, so speed and synergy are flat.
Hand results with default config (`leadShare` 0.5):
- `coverBring = 0.5*1 + 0.5*1 = 1`. Lead {A,B}: `coverLead = 1` so coverage 1.0. Lead {C,D}: `coverLead = 0.5*0.5 + 0.5*0.5 = 0.5` so coverage 0.75. Lead {A,C}: `0.5*1 + 0.5*0.5 = 0.75` so coverage 0.875.
- Exposure of A with `first = 0.5`, `koProb(A vs j0) = 1`: `expo_Aj0 = 0.5 * (1 - 0.7*0.5*1) = 0.325`; `expo_Aj1 = 0`; `expo_A = 0.1625`.
- Expected best lead: {A, B} (highest coverage; its exposure is equal to or below the others). Assert it exactly, then assert the full order of the 6 leads by score.

### Matrix (step 3), real calc
- M-1 (**exact**, shape): `dealt`, `taken` and `speed` are 6x6; each `pressure` is in [0, 1]; `oppWeight` sums to 1 (`toBeCloseTo(1, 9)`).
- M-2 (**exact**): `dealt[i][j].pressure` equals `reliability * (koBlend*koProb + (1-koBlend)*min(1, meanPct/100))` recomputed from a direct `expectedDamage` call for the same move.
- M-3 (**exact**): Fake Out and Protect never appear in `dealt[i][j].moves` (Sneasler in the fixture paste).
- M-4 (**exact**): `taken` E[max] equals the formula computed by hand from the cell's `moves` list (`p`, `pressure`), for one closed-sheet opponent.
- M-5 (**range**): `speed.firstTW >= first` for every cell (Tailwind only helps me); `firstTR` is not asserted per cell.
- M-6 (**order**): Mega worst case. For the opponent Charizard (preview name), `dealt` with `forms: 'worst'` is `<=` `dealt` with `forms: 'actual'` on the Mega-bulk side, and `taken` with `'worst'` is `>=` `'actual'`.
- M-7 (**exact**): a cell for an unknown species is all `neutral` and has `first = 0.5`; `calcStats().computed` did not grow for that column.

### Job (step 3)
- J-1 (**exact**) a job run in chunks of 1, 5 and 36 cells gives a `deep-equal` matrix to `buildPreviewMatrix`; `cellsDone` rises monotonically and `done` is true only at `cellsTotal`.
- J-2 (**exact**) `result()` before `done` returns `undefined` and does not throw; `run` after `done` is a no-op.

### Opponent weights (step 3b), pure arrays, all **exact** unless marked
- W-1 `usageBlend: 0` equals the pure threat formula `(threat + 0.1) / sum` (hand-computed in the test).
- W-2 an affinity matrix of all zeros (no data anywhere) equals the threat-only weights for any `usageBlend`.
- W-3 `sum(w) = 1` (`toBeCloseTo(1, 9)`) and every `w_j > 0`, for random-looking fixed inputs including a mon with no data.
- W-4 hand case, 3 mons, `usageBlend: 1`: `aff(0,1) = 0.1`, `aff(0,2) = 0.05`, `aff(1,2) = 0`, floor 0.02. `u_raw = [0.17, 0.12, 0.07]`, sum 0.36, `u = [0.4722.., 0.3333.., 0.1944..]`; with equal `t` the weights equal `u`.
- W-5 a mon with no links keeps its pure-threat share inside the blend (compare with the same input where it had links, **order** only).
- W-6 `usageAffinity` on the real usage data: `Garchomp` and `Kingambit` have `aff > 0` (`max(0.0772, 0.0496)` = 0.0772, **exact**), a pair with no entry in either direction is 0, and `Charizard` resolves through its Mega entry (`aff(Garchomp, Charizard) = 0.1058`, **exact**). A comment names the data month, so a refresh points here.

### Terms (step 4), synthetic matrices, all **exact**
- T-1 coverage on the handcheck matrix: 1.0, 0.75, 0.875 as above.
- T-2 exposure on the handcheck matrix for lead {A,B}: matches the formula (compute in the test from the cell values; assert `toBeCloseTo(.., 9)`); with `first = 0` and `koProb = 0` the discount is 0, so `expo_ij = taken_ij`.
- T-3 exposure: `maxShare = 0` gives the weighted mean; `maxShare = 1` gives the largest lead value.
- T-4 speed edge: `first = 1` everywhere gives `edge = 1`; `first = 0` gives 0.
- T-5 Tailwind credit: a setter in the lead with `firstTW - first = 0.25` for the other three mons and `w` uniform gives `twGain = 0.25`, `twCredit = 0.5`; setter in the back pair halves it (`leadFactor`).
- T-6 Trick Room credit: `firstTR - first = -0.3` gives credit 0, not negative. Tailwind and Trick Room together give the larger, not the sum.
- T-7 synergy: Fake Out lead with a partner whose `dealt` row averages 0.6 and who has no setter role gives `fo = 0.3`; with a Trick Room setter partner `fo = 0.5*0.6 + 0.5 = 0.8`. Redirection the same. `allAdjacent` move with a Flying partner (Ground immunity via the type chart): `sp = +0.5` (one +1 over 2). With a non-immune partner that has Protect: +0.25. Neither: -0.5.
- T-8 an `allAdjacent` move that is not any cell's best move does not count (no friendly-fire penalty for an unused Earthquake).
- T-9 megaClash: 0 holders gives 0, 1 gives 0, 2 gives 1, 3 gives 2. The holder test accepts both an item `megaStone` and a `-Mega` species name.

### Rank (step 5)
- R-1 (**exact**) 6 mons give 90 options scored (`optionsScored`); 5 mons give 5 x 6 = 30; 4 mons give 6.
- R-2 (**exact**) `back2` is `bring4` minus `lead2`, all arrays ascending.
- R-3 (**exact**) tie-break: a matrix where two options tie to 1e-9 returns the one with the lower `exposure`; if that ties too, the higher `coverage`; then the lexicographically smaller `bring4`. Build the tie by hand.
- R-4 (**exact**) diversity: `maxPerBring4 = 2` never returns three options with the same `bring4` when others exist; with `maxPerBring4 = 99` the plain top 3 returns.
- R-5 (**order**) **weight overrides**: all weights 0 except coverage gives the same order as sorting by the coverage term; same for exposure alone (ascending exposure); multiplying every weight by 3 keeps the order and multiplies every `score` by 3 (**exact**, `toBeCloseTo(.., 9)`).
- R-6 (**exact**) same matrix object ranked twice with the same config gives deep-equal output; `rankOptions` does not mutate the matrix (deep-freeze it in the test).

### Reason (step 6), all **exact** on strings built from the handcheck matrix with named mons
- E-1 shape: starts with `Lead A + B: `, one line, no newline, <= 160 chars.
- E-2 the first clause comes from the term with the largest positive contribution.
- E-3 a risk clause appears when the exposure contribution <= -0.15 and not when it is above.
- E-4 a clause that names an opponent with `oppShrink > 0` ends with ` (low confidence)`, once.
- E-5 no qualifying term gives `Lead A + B: best overall score`.
- E-6 a long clause list is cut by dropping whole clauses; the result never ends mid-word.

### End to end (step 7)
- S-1 **Known best lead** (**order**): the handcheck matrix through `rankOptions` returns lead {A,B} first, exactly. Plus a real-calc anchor: a team where two named mons are the only ones with a super-effective answer to the opponent's two biggest threats (pick by probing; pin the names). The top option's `bring4` includes both and its `lead2` is those two. Order only: the calc numbers are not hand-checked.
- S-2 **Trick Room team** (**order**): `preview-trickroom.txt` (a Trick Room setter plus four slow attackers) against a fast opponent six. Top option has the setter in `lead2`. Replacing Trick Room in the setter's moves by Protect lowers the `speed` term of the same option (**range**: strictly lower) and the setter drops out of the top lead.
- S-3 **Mega** (**exact** + **order**): `preview-twomega.txt`. Any option with both holders has `contributions.megaClash === -weights.megaClash` exactly. The top 3 do not contain both unless the config sets `megaClash: 0` (**order**).
- S-4 **No usage data** (**exact** + **range**): opponent six includes Heatran. First assert `usageFor('Heatran') === undefined` (so a data refresh fails here with a clear message). Then `oppFlags[j]` contains `NoUsageData`, `oppShrink[j] === lowConfShrink` (**exact**), `result.warnings` has a `LowConfidence` entry for it, and the column's `pressure` equals `(1-s)*raw + s*neutral` where `raw` is the same cell built with `lowConfShrink: 0` (**exact**, `toBeCloseTo(.., 9)`).
- S-5 **Open sheet** (**exact** + **range**): the same opponent six, once closed and once with a sheet for Garchomp (4 moves, item, ability, nature). With the sheet: `moveProbs` of Garchomp is 1 for its four moves, `taken[i][j].pressure` equals the maximum over its four `moves` entries (**exact**, because p = 1), the candidate count is `<=` the closed count (**range**), and there is no `LowConfidence` for it. A sheet with a nature not in the usage spreads sets the flag `NatureNotInUsage` and `oppShrink > 0`.
- S-6 **Bad sheet** (**exact**): a sheet naming a species that is not on `opp` gives `SheetIgnored` and the same options as the closed run (deep equal).
- S-7 **Weight overrides through the API** (**order**): `selectPreview(input, {config: {weights: {coverage: 0, exposure: 0, speed: 0, synergy: 1, megaClash: 0}}})` puts a lead with Fake Out or redirection first when the team has one; a negative weight reports `BadConfig` and uses the default.
- S-8 `forms: 'actual'` vs `'worst'` (**range**): the top option's `score` under `'actual'` is `>=` under `'worst'` (the worst case can only hurt me) for the fixture team.
- S-9 `topN: 1` and `topN: 5` return 1 and 5 options; the first is the same.

### Cost, determinism, never-throws (step 8)
- C-1 (**range**, deterministic gate) cold cache, default config, fixture team vs the 6 M5 opponents: `result.calcs.computed <= 3600`. Time is `console.log`ged only: cold, warm, and the `outspeedProb` share measured by timing the speed loop alone.
- C-2 (**exact**) a second `selectPreview` call with the same input has `calcs.computed === 0` and a deep-equal `options`.
- C-3 (**exact**) `rankOptions(result.matrix, otherConfig)` makes no calc call (`calcStats()` unchanged).
- C-4 (**exact**) determinism: two runs give deep-equal results, including after `clearCalcCache()` between them.
- C-5 never throws: `me: []`, 3 sets, 7 sets, unknown species on both sides, 7 opponents, an empty `opp` with no sheets (`NoOpponent`), duplicate sheet species, a set with no moves, a set whose only moves are status moves. Each returns a result and a warning. No assertion on the options beyond `options.length <= topN`.

## Risks
- **Reg M-C prior drift.** Opponent priors are M-C, so a new M-D species falls to default mode. M6 shrinks that column toward `neutral` and flags it in `reason`, so one unknown mon cannot dominate. Nothing to do until `stats/2026-12` is published; then re-run `data:build` and re-run the S-4 guard (it names Heatran on purpose, so it fails loudly if Heatran gains usage).
- **No learnsets.** The opponent's move list comes from usage or from `defaultMoves`, which scores the whole gen 0 attacking-move pool. A threat that is common in play but rare in usage can be missing. The top-`oppMoves` cut by P(has) makes it worse: a 4th move with p = 0.15 and huge damage is dropped. Mitigation: `oppMoves` is config. M8 replays show whether to raise it.
- **Worst-case bias makes every option look bad.** `forms: 'worst'` (Mega both ways), worst-case bulk on my attacks and the E[max] threat on theirs all push the same way. Ranking is relative, so the order survives, but the absolute `score` is low for every option and the `reason` risk clause fires on all of them. Mitigations: (1) `forms: 'actual'` option, (2) the risk clause only prints at `riskMin` and names one threat, (3) rank, not score, is the product. Do not rescale the score in M6.
- **The threat part of the opponent weights is circular.** `t_j` uses `taken`, and `exposure` uses `w_j * taken`. A scary mon is counted twice. Intended (scary mons matter more), and the usage part (`usageBlend` 0.5) halves it. Note it in `terms.ts`. The usage part is sparse (top 6 teammates per entry) and Reg M-C; the per-mon fallback keeps a mon with no links on threat weights.
- **Linear terms miss interactions** (two leads that cover each other's weakness, shared weaknesses across the four). Accepted for Phase 1. Open question 6.
- **Cache clear mid-preview** at 20 000 entries after a long match. Correct but slower. Not fixed in M6.
- **Role tables rot.** New Champions moves, abilities, or Spotlight appearing in gen 0 change nothing silently: the tables are by id and tested. A new redirect move needs one table line.
- **My own items are ignored**: Focus Sash on a lead, Choice lock, Assault Vest. Only the damage calc sees the item. Not modeled as a term.
- **Fixed-damage and variable-power moves** (Seismic Toss, Super Fang, Last Respects, Rage Fist) use the calc's number at a fresh state, which can be wrong. They are rare in the fixtures; note, do not special-case.

## Open questions (I could not decide; each has a recommendation)
1. **Indices or names in the output?** Recommend indices in `bring4` / `lead2` / `back2` (stable and cheap to test) plus `result.names`. M8 prints names.
2. **Opponent weights from threat, or from usage teammates?** **Resolved 2026-12-29: hybrid** (see Q2, `usageBlend` 0.5, per-mon threat fallback). Open part: the best `usageBlend`, to be fit with replay data in M8.
3. **`forms` default `worst` or `actual`?** Recommend `worst` (consistent with every M5 default and the rule "worst case for me"). Expose `actual` through `PreviewOptions`.
4. **Opponent Tailwind / Trick Room risk** (their setter flips my speed term). Recommend not scoring it in M6. `matrix.taken` already carries opponent `moves`; M7 handles live speed control. If wanted later, add `oppControl[j]` = `moveProbs` of `tailwind` / `trickroom` and a sixth term.
5. **`maxPerBring4` 2 or 1?** Recommend 2: the same four with a different lead is real advice. Revisit when the CLI prints it.
6. **Shared weaknesses, lead complementarity, and "holes".** The premise: the score is a sum of per-mon and per-pair terms, so it cannot see properties of the group. Three cases where that matters:
   - *Hole.* `coverage` is a weighted mean over opponent mons. A team that answers five threats well and has no answer to the sixth still scores about 0.8 on coverage. In play, one unanswered threat can lose the game. This is the most likely misranking.
   - *Shared weakness.* Four mons that are all weak to Ground, Ice or Fairy. `exposure` counts each mon against the opponent mons that actually threaten it, but it does not know the weakness is shared, so it does not price "one good opposing mon beats my whole four".
   - *Lead overlap.* Two leads that fear the same opposing spread move lose both at once. `exposure` averages the two mons, so losing both is priced the same as losing one of each of two different threats.
   Options:
   - **A. Defer (recommended).** Pros: no formula guessed without data; M8's team-preview agreement number shows whether the linear score misranks and which case causes it. Cons: M6 can rank a team with a hole high until then.
   - **B. Hole term now** (for example `hole = max_j w_j * (1 - cover_j)` over B, weight 0.5). Pros: cheap, one more linear term, fits the same offline regression. Cons: with threat-based weights it adds to the circular count, and the default weight is a guess.
   - **C. Hole diagnostic only**: return the list of opponent mons with `cover_j` below 0.2 in `PreviewOption` and add it to `reason` as a risk clause, with no effect on the score. Pros: shows the problem without changing the ranking. Cons: the user sees a warning that the ranking ignores.
   - **D. Full redundancy and overlap terms now.** Pros: closest to real play. Cons: type-level shared-weakness math and overlap penalties are the most guess-heavy part; no data to fit them.
   **Resolved 2026-12-29: A (defer).** Nothing is added to M6. It stays in "Non-goals" item 6, with the M8 trigger.
7. **One Mega per battle: penalty or hard rule?** Recommend penalty (`megaClash`). A team of two holders is legal and a player may pick by matchup.
8. **K for preview: 12, 24, or lower on device?** Checked against the Lens Studio docs (see "On-device limits"): no documented per-call budget, one JS thread, 60 FPS target, laptop time does not predict device time. Options:
   - **A. K=12 default plus a `device` profile (K=6, oppMoves 3) plus the resumable `PreviewJob` (recommended).** Pros: the CLI keeps good accuracy; the device has two levers; no code change after M9 measures, only config. Cons: two profiles to keep tested; the `device` numbers are a guess until M9.
   - **B. K=12 only.** Pros: simplest. Cons: if the device is 3x slower the first preview stalls about 20 frames and the only fix is another code change.
   - **C. K=24 (match M5).** Pros: more reuse of M7 cache keys, finer mixture. Cons: about 1.2x the computes of K=12 in the probe (3 635 vs 2 965) for a small accuracy gain; worst on device.
   - **D. Chunk across frames only, keep K=12.** Pros: no stall and no accuracy loss. Cons: total CPU is the same, and the Lens must implement the scheduling.
   Step 8 re-measures on the laptop. M9 sets the device profile from measured ms per cell.
   **Resolved 2026-12-29: A.** `PreviewJob` and the `device` profile are in M6 scope.
9. **Should `selectPreview` also return the battle state?** Recommend no. M8 builds the battle with `step`. Returning a state with a preview-only inference invites the stale-inference bug M5 warned about.

## Verification
- `npm test`: 274 existing tests plus the new `test/preview/*` suites pass. The upstream `it.fails` tests do not change.
- `npm run typecheck` and `npm run lint` are clean. No `fs`, `process`, timers, `Date`, `performance` or `Math.random` in `src/preview`.
- The step 8 commit message lists the cold median and p95, the warm time, `calcs.computed`, and the K used.
- Quick manual check once, outside the suite: run `selectPreview` on `fixtures/pastes/valid-regmd.txt` vs `Garchomp, Incineroar, Dragonite, Charizard, Staraptor, Kingambit` and read the three `reason` lines. They must name real mons and moves and make sense to a player.
