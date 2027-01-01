import {canonicalName, gen, lookupItem, lookupSpecies} from '../dex';
import {toId} from '../format';
import {usageFor, usageSources, type SpreadArr, type UsageSource} from '../data/usage';
import type {OpponentSheet, Warning} from '../types';
import {formeCanHave} from './abilities';
import type {InferConfig} from './config';
import {defaultMoves, genericSpreads} from './generic';
import type {Candidate, MonInference} from './types';

/** Fields that reveals fix. Used to rebuild a set after a contradiction (InferenceReset). */
export interface Fixed {item?: string; ability?: string}

interface Combo {
  forme: string; baseForme: string; nature: string; sp: SpreadArr;
  item?: string; ability?: string;
  prior: number; generic: boolean; src: number;
}
interface SpreadOpt {nature: string; sp: SpreadArr; share: number; generic: boolean}

export const candidateKey = (c: {forme: string; nature: string; sp: readonly number[]; item?: string; ability?: string}): string =>
  [c.forme, c.nature, c.sp.join('/'), c.item ?? '', c.ability ?? ''].join('|');

const slowNature = (n: string): boolean => (gen.natures.get(toId(n) as any) as {minus?: string} | undefined)?.minus === 'spe';

function renorm(list: [string, number][]): [string, number][] {
  const t = list.reduce((a, [, w]) => a + w, 0);
  return t > 0 ? list.map(([k, w]) => [k, w / t]) : list;
}

/** Spreads of a usage entry: its top spreads plus three archetypes that split the unseen share. */
function spreadOptions(e: {species: string; spreads: {nature: string; sp: SpreadArr; share: number}[]}, cfg: InferConfig): SpreadOpt[] {
  const top = e.spreads.slice(0, cfg.topSpreads);
  const residual = Math.max(0, 1 - top.reduce((a, s) => a + s.share, 0));
  return [
    ...top.map(s => ({nature: s.nature, sp: s.sp, share: s.share, generic: false})),
    ...genericSpreads(e.species).map(g => ({nature: g.nature, sp: g.sp, share: residual / 3, generic: true})),
  ];
}

/** Closed sheet: combos for one usage source. Undefined when `fixed` rules the source out. */
function sourceCombos(src: UsageSource, srcIdx: number, preview: string, fixed: Fixed | undefined, cfg: InferConfig): {combos: Combo[]; required: Set<string>} | undefined {
  const e = src.entry;
  let items: [string | undefined, number][];
  if (e.isMega) {
    const stone = e.stone ?? e.items[0]?.[0];
    items = [[stone, 1]];
    if (fixed?.item !== undefined && toId(fixed.item) !== toId(stone ?? '')) return undefined;
  } else {
    const top = renorm(e.items.slice(0, cfg.topItems));
    items = top.length ? top : [[undefined, 1]];
  }
  if (fixed?.item !== undefined) items = [[fixed.item, 1]];
  let abilities: [string | undefined, number][] = renorm(e.abilities.slice(0, cfg.topAbilities));
  if (!abilities.length) abilities = [[undefined, 1]];
  // A Mega entry keeps its own ability when the fixed one is the base forme's, which it had before it Mega Evolved.
  const baseOnly = (a: string) => e.isMega && formeCanHave(preview, a) && !abilities.some(([x]) => toId(x ?? '') === toId(a));
  if (fixed?.ability !== undefined && !baseOnly(fixed.ability)) abilities = [[fixed.ability, 1]];

  const required = new Set<string>();
  for (const [i, w] of items) if (w >= cfg.guaranteeShare) required.add(`i:${i ?? ''}`);
  for (const [a, w] of abilities) if (w >= cfg.guaranteeShare) required.add(`a:${a ?? ''}`);
  const spreads = spreadOptions(e, cfg);
  for (const s of spreads) if (!s.generic) required.add(`s:${s.nature}|${s.sp.join('/')}`);

  const merged = new Map<string, Combo>();
  for (const s of spreads) {
    for (const [item, iw] of items) {
      for (const [ability, aw] of abilities) {
        let prior = src.weight * s.share * iw * aw;
        if (item && toId(item) === 'choicescarf' && (slowNature(s.nature) || s.sp[5] === 0)) prior *= cfg.scarfSlowPenalty;
        if (prior <= 0) continue;
        const c: Combo = {forme: e.species, baseForme: preview, nature: s.nature, sp: s.sp, item, ability, prior, generic: s.generic, src: srcIdx};
        const k = candidateKey(c);
        const prev = merged.get(k);
        if (prev) { prev.prior += prior; prev.generic = prev.generic && s.generic; } else merged.set(k, c);
      }
    }
  }
  return {combos: [...merged.values()], required};
}

const elementsOf = (c: Combo): string[] => [`i:${c.item ?? ''}`, `a:${c.ability ?? ''}`, `s:${c.nature}|${c.sp.join('/')}`];
const byPrior = (a: Combo, b: Combo): number => b.prior - a.prior || candidateKey(a).localeCompare(candidateKey(b));

/** Pick up to K combos: cover every required element first (greedy), then fill by prior. */
function select(all: Combo[], required: Set<string>[], cfg: InferConfig): Combo[] {
  const chosen = new Map<string, Combo>();
  required.forEach((req, srcIdx) => {
    const pool = all.filter(c => c.src === srcIdx).sort(byPrior);
    const todo = new Set(req);
    for (const c of chosen.values()) if (c.src === srcIdx) elementsOf(c).forEach(e => todo.delete(e));
    while (todo.size) {
      let best: Combo | undefined, bestN = 0;
      for (const c of pool) {
        if (chosen.has(candidateKey(c))) continue;
        const n = elementsOf(c).filter(e => todo.has(e)).length;
        if (n > bestN) { best = c; bestN = n; }
      }
      if (!best) break;
      chosen.set(candidateKey(best), best);
      elementsOf(best).forEach(e => todo.delete(e));
    }
  });
  let out = [...chosen.values()].sort(byPrior);
  if (out.length > cfg.maxCandidates) return out.slice(0, cfg.maxCandidates);
  for (const c of [...all].sort(byPrior)) {
    if (out.length >= cfg.maxCandidates) break;
    if (!chosen.has(candidateKey(c))) { chosen.set(candidateKey(c), c); out.push(c); }
  }
  out = out.sort(byPrior);
  return out;
}

function toCandidates(combos: Combo[]): Candidate[] {
  const total = combos.reduce((a, c) => a + c.prior, 0);
  return [...combos].sort(byPrior).map(c => {
    const cand: Candidate = {key: candidateKey(c), forme: c.forme, baseForme: c.baseForme, nature: c.nature, sp: c.sp, w: c.prior / total};
    if (c.item !== undefined) cand.item = c.item;
    if (c.ability !== undefined) cand.ability = c.ability;
    if (c.generic) cand.generic = true;
    return cand;
  });
}

const mkMon = (species: string, mode: MonInference['mode'], candidates: Candidate[], extra: Partial<MonInference> = {}): MonInference => ({
  species, mode, candidates, revealedMoves: [], stint: {movesSinceSwitch: []}, lowConfidence: false, flags: [], ...extra,
});

/** No usable usage data: three archetypes, a neutral nature, the species' first ability and no item. */
function buildDefault(preview: string, flags: string[], fixed: Fixed | undefined, cfg: InferConfig): MonInference {
  void cfg;
  const sp = lookupSpecies(preview) as {abilities?: Record<string, string>} | undefined;
  const ability = fixed?.ability ?? sp?.abilities?.['0'];
  const gens = genericSpreads(preview, 'Hardy');
  const cands = gens.map(g => {
    const c: Candidate = {key: '', forme: preview, baseForme: preview, nature: g.nature, sp: g.sp, w: 1 / gens.length, generic: true};
    if (fixed?.item !== undefined) c.item = fixed.item;
    if (ability !== undefined) c.ability = ability;
    c.key = candidateKey(c);
    return c;
  });
  return mkMon(preview, 'default', cands, {lowConfidence: true, flags: [...flags, sp ? 'NoUsageData' : 'UnknownSpecies'], guessMoves: defaultMoves(preview)});
}

function buildClosed(preview: string, fixed: Fixed | undefined, cfg: InferConfig): MonInference {
  const all: UsageSource[] = usageSources(preview);
  const parts = all.map((s, i) => sourceCombos(s, i, preview, fixed, cfg));
  const live = parts.filter((p): p is NonNullable<typeof p> => !!p);
  // Re-index: select() reads `src` as an index into `required`.
  const combos: Combo[] = [];
  const required: Set<string>[] = [];
  parts.forEach((p, i) => {
    if (!p) return;
    const idx = required.length;
    required.push(p.required);
    for (const c of p.combos) combos.push({...c, src: idx});
    void i;
  });
  if (!live.length) return buildDefault(preview, [], fixed, cfg);
  // Source weights shrink when a source was ruled out: renormalization in toCandidates restores the sum.
  return mkMon(preview, 'closed', toCandidates(select(combos, required, cfg)));
}

const canonNature = (n: string | undefined): string | undefined => {
  if (!n) return undefined;
  const x = gen.natures.get(toId(n) as any) as {name: string} | undefined;
  return x?.name;
};

function buildOpen(preview: string, sheet: OpponentSheet, cfg: InferConfig, warnings: Warning[]): MonInference {
  const item = sheet.item ? canonicalName('item', sheet.item) ?? sheet.item : undefined;
  const ability = sheet.ability ? canonicalName('ability', sheet.ability) ?? sheet.ability : undefined;
  if (sheet.item && !canonicalName('item', sheet.item)) warnings.push({code: 'UnknownEntity', kind: 'item', name: sheet.item, message: `sheet item "${sheet.item}" is not in Champions data`} as Warning);
  if (sheet.ability && !canonicalName('ability', sheet.ability)) warnings.push({code: 'UnknownEntity', kind: 'ability', name: sheet.ability, message: `sheet ability "${sheet.ability}" is not in Champions data`} as Warning);
  const sheetMoves = sheet.moves.map(m => {
    const c = canonicalName('move', m);
    if (!c) warnings.push({code: 'UnknownEntity', kind: 'move', name: m, message: `sheet move "${m}" is not in Champions data`} as Warning);
    return c ?? m;
  });
  const nature = canonNature(sheet.nature);
  if (sheet.nature && !nature) warnings.push({code: 'UnknownNature', message: `sheet nature "${sheet.nature}" is not a nature; treating it as unknown`});

  // A Mega Stone on the sheet means the Mega forme (once it Mega Evolves). Calc uses the base forme until then.
  const stoneMap = item ? (lookupItem(item) as {megaStone?: Record<string, string>} | undefined)?.megaStone : undefined;
  const megaForme = stoneMap ? Object.entries(stoneMap).find(([from]) => toId(from) === toId(preview))?.[1] : undefined;
  const forme = megaForme ? canonicalName('species', megaForme) ?? megaForme : preview;
  const entry = usageFor(forme) ?? usageFor(preview);

  const flags: string[] = [];
  let lowConfidence = false;
  let spreads: SpreadOpt[];
  if (!entry) {
    spreads = genericSpreads(forme, nature ?? 'Hardy').map(g => ({nature: g.nature, sp: g.sp, share: 1 / 3, generic: true}));
    flags.push(lookupSpecies(preview) ? 'NoUsageData' : 'UnknownSpecies');
    lowConfidence = true;
  } else if (nature) {
    const top = entry.spreads.slice(0, cfg.topSpreads);
    const matched = top.filter(s => s.nature === nature);
    const gens = genericSpreads(entry.species, nature);
    if (!matched.length) {
      spreads = gens.map(g => ({nature, sp: g.sp, share: 1 / 3, generic: true}));
      flags.push('NatureNotInUsage');
      lowConfidence = true;
    } else {
      const residual = Math.max(0.1, 1 - top.reduce((a, s) => a + s.share, 0));
      const msum = matched.reduce((a, s) => a + s.share, 0);
      spreads = [
        ...matched.map(s => ({nature, sp: s.sp, share: ((1 - residual) * s.share) / msum, generic: false})),
        ...gens.map(g => ({nature, sp: g.sp, share: residual / 3, generic: true})),
      ];
    }
  } else {
    spreads = spreadOptions(entry, cfg); // nature unknown: enumerate natures as in closed mode
  }

  const merged = new Map<string, Combo>();
  for (const s of spreads) {
    const c: Combo = {forme, baseForme: preview, nature: s.nature, sp: s.sp, item, ability: ability ?? lookupDefaultAbility(forme), prior: s.share, generic: s.generic, src: 0};
    if (ability === undefined && c.ability === undefined) delete c.ability;
    const k = candidateKey(c);
    const prev = merged.get(k);
    if (prev) { prev.prior += s.share; prev.generic = prev.generic && s.generic; } else merged.set(k, c);
  }
  const combos = [...merged.values()].filter(c => c.prior > 0).sort(byPrior).slice(0, cfg.maxCandidates);
  return mkMon(preview, 'open', toCandidates(combos), {sheetMoves, lowConfidence, flags});
}

/** A sheet without an ability still has the species' only ability when there is just one. */
function lookupDefaultAbility(species: string): string | undefined {
  const sp = lookupSpecies(species) as {abilities?: Record<string, string>} | undefined;
  const list = Object.values(sp?.abilities ?? {});
  return list.length === 1 ? list[0] : undefined;
}

/**
 * Build the candidate set for one opponent Pokémon. Deterministic: no sampling, ties break on the key.
 * `sheet` makes it an open-sheet mon; `fixed` pins item or ability (after a reset).
 */
export function buildMonInference(species: string, sheet: OpponentSheet | undefined, cfg: InferConfig, fixed?: Fixed): {mon: MonInference; warnings: Warning[]} {
  const warnings: Warning[] = [];
  const preview = canonicalName('species', species) ?? species;
  if (!canonicalName('species', species)) warnings.push({code: 'UnknownEntity', kind: 'species', name: species, message: `species "${species}" is not in Champions data`} as Warning);
  const built = sheet ? buildOpen(preview, sheet, cfg, warnings) : buildClosed(preview, fixed, cfg);
  // Illusion: a Zoroark can pass for another team member until it is hit, so evidence about that member may really be about the Zoroark.
  const mon = /^zoroark/i.test(preview) && !built.flags.includes('IllusionPossible') ? {...built, flags: [...built.flags, 'IllusionPossible']} : built;
  return {mon, warnings};
}
