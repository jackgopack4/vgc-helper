# Phase 0 spike results

Run 2026-12-28 in Lens Studio 5.26, SPECS 27 preview (desktop). Spike code: `spike/`. Lens-side copies: `Default/Assets/Scripts/Spike/` (delete after Phase 1 starts). Scene object `VgcSpike` is disabled.

| Check | Result | Evidence |
|---|---|---|
| `@smogon/calc` bundles for Lens | PASS | esbuild, ES2021 IIFE, 943 KB unminified, 516 KB minified |
| Calc runs in Lens | PASS | Garchomp Earthquake vs Incineroar: 300-354 (71-83.8%), same as Node |
| Champions mechanics in calc | PASS | calc 0.12.0 ships `mechanics/champions.ts`; `Generations.get(0)` is Champions |
| Champions data in calc | PARTIAL | 359 species, 166 items, 526 moves. No `Regidrago` and no `Choice Band` in gen 0 |
| Usage stats source | PASS | Smogon `stats/<month>/chaos/gen9championsvgc2026regmc-1500.json` (also `regmcbo3`) |
| pokepast.es reachable | PASS | Lens `InternetModule.fetch` returned 200 for the home page |
| ASR starts | PASS | Session started, no start error. Recognition quality untested |

## Findings that change Phase 1

1. **Stats file is too big.** The 1500-rated VGC file is about 5.7 MB gzipped. The data pipeline must trim it to the top moves, items, abilities and spreads per species.
2. **Gen 0 is the data source of truth.** Do not mix Gen 9 Showdown data. A set with an item or species missing from gen 0 must be flagged, not silently dropped. Confirm whether `Regidrago` is genuinely absent from the Champions roster.
3. **Stat system is unconfirmed.** A default level 50 Garchomp has HP 183 with 0 EVs and a 31 IV, which is the standard formula. Champions uses its own stat points. Check how the calc takes them before parsing PokePaste spreads.
4. **PokePaste JSON not confirmed.** `/<id>/json` returned 404 for a made-up id, as expected. Test with a real paste id.

## PokePaste check (paste 6f4bb9e6b5e99528, run in Node)

- `https://pokepast.es/<id>/json` returns 200 with `{author, title, notes, paste}`. `paste` is Showdown text with CRLF line endings.
- `@pkmn/sets` parses all 6 sets.
- Paste `EVs:` lines are Champions stat points (max 32 per stat), not 0-252. Gen 0 in the calc reads them 1:1 (Kingambit HP 175 at 0, 207 at 32). A value of 252 gives nonsense, so the parser must validate the range.
- 5 of 6 sets match gen 0 data. `Regidrago`, its ability `Dragon's Maw` and its move `Dragon Energy` are missing, and that paste set has no EVs line.
- This resolves findings 3 and 4 above.

## Reg M-D (target format, confirmed by user 2026-12-28)

- Regidrago is legal. `@smogon/calc` 0.12.0 (npm latest, published 2026-09-18) predates it, so gen 0 data lags the format. No newer release exists.
- Pokemon Showdown master has the data: `data/mods/champions/{formats-data,learnsets,abilities,moves,items}.ts` (Regidrago is listed OU/DOU there). It also defines "VGC 2026 Reg M-D" with `Flat Rules` and `Open Team Sheets` (config/formats.ts).
- Smogon usage stats for Nov 2026 exist only for Reg M-C (`gen9championsvgc2026regmc`). No M-D stats are published yet. Check `stats/2026-12` once it appears (early Jan 2027).
- **Decision (user, 2026-12-28): track `smogon/damage-calc` master, not npm.** `tools/update-calc.sh` clones master, builds it, installs it as `vendor/smogon-calc-master.tgz` and records the commit in `vendor/smogon-calc-master.sha`. Built at `ea00d90`.
- Verified on master `ea00d90`: gen 0 has 391 species, 178 items, 536 moves, 231 abilities. Regidrago, Dragon's Maw, Dragon Energy and Choice Band all resolve, and all 6 sets in the test paste match. The Lens bundle runs the same in the preview. This supersedes the "5 of 6 match" result above, which was on npm 0.12.0.
- Showdown's champions mod is not needed for the calc. Keep it as a cross-check source for learnsets and formats.
- Open: Showdown uses open team sheets for M-D. The plan assumed closed sheets. Confirm which the in-game ladder uses; open sheets would remove most of the per-turn reveal entry.

## Not yet tested (needs a device or a person)

- Calc CPU time on SPECS hardware. The desktop preview reports 0 ms for one calc.
- ASR accuracy for species and move names, spoken, on device.
- A real PokePaste id through fetch and parse.
