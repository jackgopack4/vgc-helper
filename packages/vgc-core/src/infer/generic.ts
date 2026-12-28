import {gen, lookupSpecies} from '../dex';
import {toId} from '../format';
import type {SpreadArr} from '../data/usage';

export type Archetype = 'fast' | 'bulky' | 'trickroom';
export interface GenericSpread {tag: Archetype; nature: string; sp: SpreadArr}

type Phys = 'atk' | 'spa';

/** The stat the species attacks with: Atk if its base Atk is at least its base SpA. */
export function attackingStat(species: string): Phys {
  const s = lookupSpecies(species) as {baseStats: {atk: number; spa: number}} | undefined;
  return !s || s.baseStats.atk >= s.baseStats.spa ? 'atk' : 'spa';
}

const NATURES: Record<Archetype, Record<Phys, string>> = {
  fast: {atk: 'Jolly', spa: 'Timid'},
  bulky: {atk: 'Adamant', spa: 'Modest'},
  trickroom: {atk: 'Brave', spa: 'Quiet'},
};

/**
 * Three archetypes that each spend all 66 points. They cover the part of a species' spread usage
 * that the top six spreads miss. With `nature` given (open sheet) the nature stays and only the
 * stat points differ.
 */
export function genericSpreads(species: string, nature?: string): GenericSpread[] {
  const a = attackingStat(species);
  const put = (hp: number, atkPts: number, def: number, spd: number, spe: number): SpreadArr => {
    const sp: SpreadArr = [hp, 0, def, 0, spd, spe];
    sp[a === 'atk' ? 1 : 3] = atkPts;
    return sp;
  };
  const tags: Archetype[] = ['fast', 'bulky', 'trickroom'];
  const sps: Record<Archetype, SpreadArr> = {
    fast: put(2, 32, 0, 0, 32),
    bulky: put(32, 32, 0, 2, 0),
    trickroom: put(32, 32, 2, 0, 0),
  };
  return tags.map(tag => ({tag, nature: nature ?? NATURES[tag][a], sp: sps[tag]}));
}

/** Moves with a drawback or a one-use cost; a guessed set never includes them. */
const AVOID = new Set([
  'explosion', 'selfdestruct', 'mistyexplosion', 'finalgambit', 'memento', 'steelbeam', 'mindblown', 'chloroblast',
  'hyperbeam', 'gigaimpact', 'blastburn', 'frenzyplant', 'hydrocannon', 'rockwrecker', 'roaroftime', 'prismaticlaser',
  'eternabeam', 'meteorassault', 'lastresort', 'doomdesire', 'futuresight', 'focuspunch', 'dreameater', 'uproar',
  'outrage', 'thrash', 'petaldance', 'fling', 'beakblast', 'shelltrap', 'belch', 'steelroller', 'burnup', 'doubleshock',
]);

/**
 * Four attacking moves for a species with no usage data. The calc data has no learnsets, so the pool
 * is every attacking move in Champions data: the best by base power times STAB in the species'
 * better attacking category, one per type first (coverage), then the rest by score. Deterministic.
 */
export function defaultMoves(species: string): string[] {
  const s = lookupSpecies(species) as {types: string[]} | undefined;
  if (!s) return [];
  const cat = attackingStat(species) === 'atk' ? 'Physical' : 'Special';
  const scored: {name: string; type: string; score: number}[] = [];
  for (const m of gen.moves as Iterable<{name: string; type: string; category?: string; basePower?: number; target?: string}>) {
    if (m.category !== cat || !m.basePower || m.basePower < 40 || AVOID.has(toId(m.name))) continue;
    const spread = m.target === 'allAdjacent' || m.target === 'allAdjacentFoes' ? 0.75 : 1;
    scored.push({name: m.name, type: m.type, score: m.basePower * (s.types.includes(m.type) ? 1.5 : 1) * spread});
  }
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const picked: typeof scored = [];
  const types = new Set<string>();
  for (const m of scored) if (picked.length < 4 && !types.has(m.type)) { picked.push(m); types.add(m.type); }
  for (const m of scored) if (picked.length < 4 && !picked.includes(m)) picked.push(m);
  return picked.map(m => m.name);
}
